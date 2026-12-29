"""Lo que cambió en una unidad desde que se dejó su hilo: la nota corta con que se lo retoma.

Retomar el hilo de un proyecto a los diez días devuelve la conversación tal cual, y su agente cree que nada se movió: no
sabe de la tarea que se cerró desde otro lado ni de los commits de los demás. Si llevaba más de `[hilos] novedades_tras`
quieto (un día de fábrica; 0 es nunca), telar lo retoma con una nota de primer mensaje: las tareas de su unidad que se
abrieron o se cerraron desde su última actividad, y los commits de su carpeta. La arma telar de lo que está escrito, sin
agente. Si no cambió nada, no se escribe nada. Con un pedido, van los dos en el mismo mensaje.

- **Desde cuándo**: su última actividad, lo más nuevo entre lo último que se le pidió y lo último escrito en su conversación.
- **Las tareas**: las de tipo `tarea` de su unidad, y no de una más honda. De una tarea recién creada solo consta el día:
  la que se abrió el mismo día en que se dejó el hilo no se cuenta, porque pudo ser antes (la pudo abrir él mismo).
- **Los commits**: los que tocan su carpeta (asunto y hash). Donde las tareas viven junto a lo suyo, no los que solo tocan
  `tareas/`: es telar anotando lo que las tareas de arriba ya dicen.
- **El pedido va después**, salvo que empiece con «/»: una orden del agente solo vale al comienzo del mensaje, así que
  entonces va primero y la nota debajo.

No la recibe uno que duerme (abrirlo es ir a su ventana, y despertarlo no le dice nada), ni los que se reabren de una vez
(`telar hilo caidos`, `telar tejer`).

    from telar import novedades
    novedades.con_nota(ctx, tel, hilo, "revisa el plano")   # el primer mensaje: la nota, si hay algo, y el pedido
"""

from __future__ import annotations

import threading
import time
from datetime import datetime
from pathlib import Path

#: cuántas tareas (de cada clase) y cuántos commits se nombran; de los demás, cuántos son
TOPE = 8
#: hasta cuántos commits se cuentan
CONTAR = 200
#: cuánto se espera a las tareas si viven en otra máquina, y a git: abrir un hilo no se cuelga por la nota
PLAZO = 8.0


def con_nota(ctx, tel, hilo, texto: str = "") -> str:
    """El primer mensaje de `hilo` (vestido, sin ventana) al retomarlo: la nota de lo que cambió, si corresponde, y
    `texto`. Nunca falla: la nota es un extra, y sin ella el hilo se retoma igual."""
    try:
        nota = de_hilo(ctx, tel, hilo)
    except Exception:  # noqa: BLE001 - sin poder armarla, se retoma como siempre
        nota = ""
    if not nota:
        return texto
    if not texto.strip():
        return f"{nota}\n\nEs información, no un pedido: no hagas nada con esto hasta que te pidan algo."
    nota += "\n\nEsto es información; el pedido es el que va " + ("arriba." if texto.lstrip().startswith("/") else "abajo.")
    return f"{texto}\n\n{nota}" if texto.lstrip().startswith("/") else f"{nota}\n\n{texto}"


def de_hilo(ctx, tel, hilo, ahora: float | None = None) -> str:
    """La nota de `hilo`, o "" si no es el de una unidad, si no lleva quieto lo que dice `novedades_tras` o si no cambió
    nada."""
    from telar import hilo_unidad, lectura

    ahora = ahora if ahora is not None else time.time()
    tras = ctx.config.hilos.novedades_tras
    if tras <= 0 or hilo.remoto or not hilo_unidad.puede(tel, hilo):
        return ""
    desde = ultima_actividad(ctx.config, tel.estado, hilo.nombre)
    if desde is None or ahora - desde < tras:
        return ""
    unidades = lectura.indice(ctx.perfil, ctx.config.raiz)
    ruta = tel.estado.vinculos().get(hilo.nombre, "").strip("/")
    return nota(ctx, ruta, unidades, desde) if hilo_unidad.es_unidad(ctx.config, ruta, unidades) else ""


def ultima_actividad(config, est, hilo: str) -> float | None:
    """Cuándo se dejó (época); None si no se sabe o si no tiene conversación que retomar. Abrirlo o archivarlo no cuenta:
    no le dijo nada a su agente. Si su agente ya borró su conversación y no consta otra cosa, cuándo se guardó la copia."""
    from telar import copias, dormir

    agente = copias.del_agente(config)
    if agente is None:
        return None
    marcas = [dormir._epoca(est.actividades().get(hilo))]
    guardada = None
    tiene = False
    for sid in est.sesiones().get(hilo, ()):
        if (archivo := agente.archivo_de(sid)) is not None:
            marcas.append(dormir.ultima_escritura(archivo))
            tiene = True
            break
        if copias.hay(config, sid):
            try:
                guardada = dormir._epoca(datetime.fromisoformat(str(copias.ficha(config, sid).get("guardada") or "")))
            except ValueError:
                guardada = None
            tiene = True
            break
    if not tiene:
        return None
    return max((m for m in marcas if m is not None), default=guardada)


def nota(ctx, ruta: str, unidades, desde: float) -> str:
    """Lo que cambió en la unidad `ruta` desde `desde` (época); "" si nada."""
    from telar.ordenes.proyectos import corta

    abiertas, cerradas, falla = _tareas_a_tiempo(ctx, ruta, unidades, desde)
    hechos = commits(ctx, ruta, desde)
    lineas = []
    for que, lista in (("Tareas que se abrieron", [corta(t.id, t.titulo) for t in abiertas]),
                       ("Tareas que se cerraron", [corta(t.id, t.titulo) for t in cerradas]),
                       ("Commits en su carpeta", hechos)):
        if lista:
            mas = len(lista) - TOPE
            cuantos = f"{mas}" if len(lista) < CONTAR else f"más de {mas - 1}"
            lineas.append(f"- {que}: " + "; ".join(lista[:TOPE]) + (f"; y {cuantos} más" if mas > 0 else "") + ".")
    if not lineas:
        return ""
    if falla:
        lineas.append("- Sus tareas no se pudieron leer: puede haber cambios que no salen aquí.")
    return (f"[telar] Lo que cambió en {ruta} desde la última actividad de esta conversación "
            f"({datetime.fromtimestamp(desde):%d/%m/%Y %H:%M}):\n" + "\n".join(lineas))


# ── las tareas ───────────────────────────────────────────────────────────────

def _tareas_a_tiempo(ctx, ruta: str, unidades, desde: float) -> tuple[list, list, bool]:
    """(las que se abrieron, las que se cerraron, si no se pudieron leer), esperando a lo más PLAZO."""
    salida: list = []

    def leer():
        try:
            salida.append(tareas(ctx, ruta, unidades, desde))
        except Exception:  # noqa: BLE001 - sin poder leerlas, la nota lo dice
            pass

    hilo = threading.Thread(target=leer, daemon=True)
    hilo.start()
    hilo.join(PLAZO)
    return (*salida[0], False) if salida else ([], [], True)


def tareas(ctx, ruta: str, unidades, desde: float) -> tuple[list, list]:
    """(las que se abrieron o reabrieron, las que se cerraron) en esa unidad después de `desde`, por fecha. Una que se
    abrió y se cerró va solo entre las cerradas. Las de una idea son las que nacieron de ella."""
    from telar import productos
    from telar.fechas import unidad_de
    from telar.servicios import tipos

    if not tipos.hay(ctx):
        return [], []
    suya = None if ruta in unidades else productos.de_archivo(ctx.config, ruta)
    idea = "idea:" + "/".join(suya) if suya else ""
    abiertas, cerradas = [], []
    for t in tipos.lista(ctx, "tarea", todas=True).tareas:
        if t.origen != idea if idea else (not t.proyecto or unidad_de(t.proyecto.strip("/"), unidades) != ruta):
            continue
        if t.cerrada_ya:
            cuando = max((m for c in t.historia if c.fecha == t.cerrada and (m := _momento(c.fecha, c.hora))),
                         default=_momento(t.cerrada))
            destino = cerradas
        else:
            cuando = max(_momento(t.creada), *(_momento(c.fecha, c.hora) for c in t.historia
                                               if c.tipo == "mover" and c.texto.startswith("reabierta")), 0.0)
            destino = abiertas
        if cuando > desde:
            destino.append((cuando, t))
    return tuple([t for _, t in sorted(x, key=lambda p: (p[0], p[1].id))] for x in (abiertas, cerradas))


def _momento(fecha: str, hora: str = "") -> float:
    """Una fecha (y hora) de una tarea en época; sin hora, el comienzo del día: así, la del mismo día en que se dejó el
    hilo cuenta como de antes. 0 si no se lee."""
    try:
        return datetime.fromisoformat(f"{fecha}T{hora}" if hora else fecha).timestamp()
    except (TypeError, ValueError):
        return 0.0


# ── los commits ──────────────────────────────────────────────────────────────

def commits(ctx, ruta: str, desde: float) -> list[str]:
    """«hash asunto» de los commits que tocan la unidad después de `desde`, el más nuevo primero (hasta CONTAR). [] si no
    está en un repositorio, o si git no contestó."""
    from telar import tareas_de_carpeta
    from telar.git import _git

    lugar = Path(ctx.config.raiz) / ruta
    carpeta, que = (lugar, ".") if lugar.is_dir() else (lugar.parent, lugar.name)
    if not carpeta.is_dir():
        return []
    fuera = [":(exclude)tareas"] if tareas_de_carpeta.declaraciones(ctx.config)[0] else []
    r = _git(carpeta, "log", "--no-merges", f"--since=@{int(desde) + 1}", f"-n{CONTAR}", "--format=%h%x09%s", "--", que, *fuera,
             timeout=PLAZO)
    if r.returncode != 0:
        return []
    from telar.ordenes.proyectos import corta

    return [corta(h, asunto) for h, _, asunto in (x.partition("\t") for x in r.stdout.splitlines()) if h]
