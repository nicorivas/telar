"""Hilos efímeros: los que se cierran solos cuando terminaron su trabajo.

El hilo que abre un periódico para una tarea de una vez (tres veces al día, con el mismo prompt) se quedaba en la
barra, despierto o dormido: ocupaba memoria (Claude Code, unos 300 MB) y decía «terminó» a una persona que no tenía
nada que mirar en él. `max_abiertos` solo evitaba que se abriera otro. Un hilo **efímero** se cierra solo y queda
archivado: su conversación se retoma desde el archivo, como la de cualquier archivado.

**Quién es efímero.** El que se declaró así al abrirlo: `efimero = true` en un periódico o un disparador (de reloj o de
cambio) que abre un hilo, `telar hilo hijo --efimero`, o `telar hilo efimero` sobre uno abierto (`telar hilo efimero
no` lo deja de ser). Lo anotado vive en `efimeros.json` del estado, por hilo: {desde, por, arranco, cerrado, deja}.

**Deja de serlo** cuando la persona le escribe: un prompt que no es el primero (el encargo con que se abrió) ni el
«↯ mensaje nuevo» de otro hilo (`al_prompt`, desde el gancho de la casilla). Una conversación que la persona siguió ya
le importa. Mirarlo no: lo protege mientras se lo mira, y nada más.

**Cuándo se cierra** (`por_que_no`, la primera regla que no se cumple lo dice): terminó su turno (`termino`) y lleva
`TRAS` quieto (su última señal de vida, como al dormir: su atención, su último prompt, su último foco, lo último escrito
en su conversación); nadie lo mira; no espera a nadie ni nada corre en él (una tarea de fondo, un `/loop`, texto sin
enviar, una pregunta en su pantalla); y no queda nada pendiente (`pendiente`): mensajes en su casilla, un encargo que
recibió sin cerrar o uno que mandó sin respuesta, notas de la persona sin mandar o de un agente sin ver.

**Cómo muere** (`cerrar_uno`): se archiva, se anota cuándo se cerró solo y se cierra su ventana, con su agente. Sin
avisos: ni a la persona ni a su padre. Lo hace el nodo, cada 30 s, en el mismo paso que duerme a los quietos
(telar.dormir.mirar), antes de dormir: un efímero que terminó no se duerme, se cierra.

    from telar import efimeros
    efimeros.anotar(est, "✉ correo 12/04 09:00", por="periódico correo", con_encargo=True)
    efimeros.mirar(config, tel)                     # el paso del nodo: lo que cerró, una línea por hilo
"""

from __future__ import annotations

import json
import time
from datetime import datetime
from pathlib import Path

#: cuánto tiene que llevar quieto, después de terminar su turno, para cerrarse (segundos): lo que tardan los ganchos del
#: final del turno (la casilla, el aviso al padre, la nota que sale al terminar) y lo que tarda en llegar una respuesta
#: inmediata. Lo cuenta su última señal de vida, así que mirarlo también lo atrasa
TRAS = 120

#: el comienzo del prompt con que el nodo avisa que llegó algo a la casilla (telar.casilla.AVISO): no es la persona
_AVISO = "↯ mensaje nuevo"  # el mismo que telar.casilla.AVISO: una prueba lo cuida


# ── lo anotado ───────────────────────────────────────────────────────────────

def _ahora() -> str:
    return datetime.now().isoformat(timespec="seconds")


def anotar(est, hilo: str, *, por: str = "", con_encargo: bool = False) -> None:
    """`hilo` es efímero desde ahora. `por`: quién lo declaró (el periódico, el hilo que lo abrió, «a mano»).
    `con_encargo`: se abre con un primer prompt (el encargo), que no cuenta como de la persona. Se anota antes de abrir
    su ventana: su primer prompt puede llegar al gancho antes de que quien lo abre termine."""
    registro = {"desde": _ahora(), "por": por, "arranco": not con_encargo}
    est._actualizar("efimeros", lambda d: d.__setitem__(hilo, registro), {})


def olvidar(est, hilo: str) -> None:
    if hilo in todos(est):  # sin escribir el archivo si no hay nada que olvidar: cada hijo nuevo pasa por aquí
        est._actualizar("efimeros", lambda d: d.pop(hilo, None), {})


def todos(est) -> dict[str, dict]:
    """hilo → lo anotado, los que lo son y los que lo fueron (con `deja`)."""
    try:
        d = est._leer("efimeros", {})
    except Exception:  # noqa: BLE001 - sin poder leerlo, nadie es efímero
        return {}
    return {h: r for h, r in d.items() if isinstance(h, str) and isinstance(r, dict)} if isinstance(d, dict) else {}


def es(registro: dict | None) -> bool:
    """¿Lo anotado dice que es efímero hoy? (no si dejó de serlo)"""
    return bool(registro) and not registro.get("deja")


def dejar(est, hilo: str, porque: str) -> bool:
    """`hilo` deja de ser efímero, con el motivo: lo dice `telar hilo dormir --seco`. Devuelve si lo era."""
    hecho = []

    def cambio(d):
        r = d.get(hilo)
        if isinstance(r, dict) and not r.get("deja"):
            r["deja"] = {"cuando": _ahora(), "porque": porque}
            hecho.append(True)

    est._actualizar("efimeros", cambio, {})
    return bool(hecho)


def al_prompt(config, hilo: str, prompt: str) -> str:
    """Lo que hace el gancho de la casilla con cada prompt (UserPromptSubmit): el primero de un efímero que se abrió con
    encargo es ese encargo; el «↯» es otro hilo; cualquier otro es la persona, y el hilo deja de ser efímero. Devuelve
    lo que pasó ("" si nada)."""
    from telar import estado as mod_estado

    texto = (prompt or "").strip()
    if not texto or texto.startswith(_AVISO):
        return ""
    est = mod_estado.abrir(config)
    r = todos(est).get(hilo)
    if not es(r):
        return ""
    if not r.get("arranco"):
        est._actualizar("efimeros", lambda d: isinstance(d.get(hilo), dict) and d[hilo].__setitem__("arranco", True), {})
        return "arrancó"
    dejar(est, hilo, "la persona le escribió")
    return "dejó de ser efímero"


def json_efimero(registro: dict | None, archivado: bool = False) -> dict | None:
    """Lo que dice `telar hilos --json` de un efímero: {desde, por, cerrado}. `cerrado`: cuándo se cerró solo, si está
    en el archivo por eso ("" si sigue abierto: también el que se cerró y se retomó). null si no lo es o dejó de
    serlo."""
    if not es(registro):
        return None
    return {"desde": str(registro.get("desde") or ""), "por": str(registro.get("por") or ""),
            "cerrado": str(registro.get("cerrado") or "") if archivado else ""}


# ── qué queda pendiente ──────────────────────────────────────────────────────

def _enviados_sin_respuesta(config, hilo: str, desde: str, casilla_textos: list[str]) -> int:
    """Los encargos que mandó `hilo` desde que es efímero y cuya respuesta no ha llegado: ni cerrados aquí (si el
    encargo vive en esta máquina) ni nombrados en un mensaje de su casilla (el aviso de cierre dice `encargo:<id>`)."""
    from telar import encargo as mod_encargo

    carpeta = Path(config.estado) / "encargos" / "enviados"
    cuantos = 0
    for f in sorted(carpeta.glob("e-*.json")) if carpeta.is_dir() else []:
        try:
            nota = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(nota, dict) or nota.get("de") != hilo or nota.get("descartado"):
            continue
        if str(nota.get("creado") or "") < desde:
            continue
        eid = str(nota.get("id") or f.stem)
        aqui = mod_encargo.leer(config, eid)
        if aqui is not None and aqui.get("estado") in mod_encargo.CERRADOS:
            continue
        if any(f"encargo:{eid}" in t for t in casilla_textos):
            continue
        cuantos += 1
    return cuantos


def pendiente(config, est, hilo: str, registro: dict) -> str:
    """Lo que `hilo` tiene pendiente y la persona pudo querer ver; "" si nada. Lo primero que se encuentra."""
    from telar import casilla
    from telar import encargo as mod_encargo

    try:
        en_casilla = [*casilla.pendientes(config, hilo), *casilla.en_camino(config, hilo)]
    except OSError:
        return "su casilla no se pudo leer"
    if en_casilla:
        return f"{len(en_casilla)} mensaje(s) en su casilla"
    try:
        recibidos = mod_encargo.de_hilo(config, hilo, abiertos=True)
    except OSError:
        return "sus encargos no se pudieron leer"
    if recibidos:
        return f"un encargo sin cerrar (encargo:{recibidos[0].get('id', '')})"
    entregados = casilla.carpeta(config, hilo) / "entregados"
    textos = []
    for f in entregados.glob("*.json") if entregados.is_dir() else []:
        try:
            textos.append(str(json.loads(f.read_text(encoding="utf-8")).get("texto") or ""))
        except (OSError, ValueError, AttributeError):
            continue
    try:
        enviados = _enviados_sin_respuesta(config, hilo, str(registro.get("desde") or ""), textos)
    except OSError:
        return "sus encargos no se pudieron leer"
    if enviados:
        return f"{enviados} encargo(s) que mandó sin respuesta"
    notas = est.notas(hilo)
    de_la_persona = [n for n in notas if n.get("autor") == "persona" and not n.get("mandada")]
    if de_la_persona:
        return f"{len(de_la_persona)} nota(s) de la persona sin mandar"
    sin_ver = [n for n in notas if n.get("nueva") and not n.get("mandada")]
    if sin_ver:
        return f"{len(sin_ver)} nota(s) para la persona sin ver"
    return ""


# ── decidir ──────────────────────────────────────────────────────────────────

def _minutos(segundos: float) -> str:
    return f"{segundos:.0f} s" if segundos < 120 else f"{segundos / 60:.0f} min"


def por_que_no(o, registro: dict | None, pendiente_: str | None, ahora: float | None = None) -> str:
    """Por qué el efímero de la observación `o` (telar.dormir.Observacion) no se cierra ahora; "" si se cierra. Las
    reglas, en orden. `pendiente_`: lo de `pendiente` (None si no se miró: no se cierra)."""
    from telar import dormir
    from telar.modelo import Atencion

    ahora = ahora if ahora is not None else time.time()
    if not registro:
        return "no es efímero"
    if registro.get("deja"):
        deja = registro["deja"] if isinstance(registro["deja"], dict) else {}
        hora = str(deja.get("cuando") or "")[11:16]
        return f"dejó de ser efímero: {deja.get('porque') or 'se pidió'}" + (f" ({hora})" if hora else "")
    if o.remoto:
        return "vive en otra máquina (lo cierra la suya)"
    if o.archivado:
        return "archivado"
    if o.dormido:
        return "duerme: se cierra cuando despierte y termine"
    if o.paneles != 1:
        return f"su ventana tiene {o.paneles} paneles" if o.paneles else "sin panel"
    if o.agente is None:
        return "su panel no corre su agente"
    if not o.conversacion:
        return "sin conversación anotada: no se podría retomar"
    if o.atencion == Atencion.TRABAJANDO:
        return "trabajando"
    if o.atencion == Atencion.ESPERA:
        return "te espera (preguntó algo)"
    if o.atencion != Atencion.TERMINO:
        return "no ha terminado su turno"
    if o.vista:
        return f"a la vista: {o.vista}"
    desde = dormir.quieto_desde(o, ahora)
    if desde is None:
        return "no se sabe desde cuándo está quieto"
    if ahora - desde < TRAS:
        return f"quieto hace {_minutos(max(0.0, ahora - desde))} (se cierra tras {_minutos(TRAS)})"
    # `caffeinate` no: Claude Code lo deja hasta 5 min después de terminar, y terminó (su atención lo dice)
    fondo = [h for h in o.hijos if h in dormir.SHELLS]
    if fondo:
        return f"algo corre en segundo plano ({', '.join(sorted(set(fondo)))})"
    p = o.pantalla
    if p is None:
        return "su pantalla no se pudo leer"
    if p.get("trabajando"):
        return "trabajando (lo dice su pantalla)"
    if p.get("pregunta") or not p.get("caja"):
        return "una pregunta o algo que no es la caja de escribir en su pantalla"
    if p.get("escrito"):
        return "tiene texto escrito sin enviar"
    if p.get("fondo"):
        return f"en segundo plano: {p['fondo']}"
    if o.programado is None:
        return "su conversación no se pudo leer"
    if o.programado:
        return o.programado
    if o.rotando:
        return "rotando su conversación"
    if pendiente_ is None:
        return "no se pudo mirar lo que tiene pendiente"
    return pendiente_


def _barato(o, registro: dict | None, ahora: float) -> bool:
    """Lo que se mira sin leer su pantalla ni su casilla: si vale la pena mirar lo caro."""
    from telar import dormir
    from telar.modelo import Atencion

    if not es(registro) or o.remoto or o.archivado or o.dormido or o.vista or o.atencion != Atencion.TERMINO:
        return False
    desde = dormir.quieto_desde(o, ahora)
    return desde is not None and ahora - desde >= TRAS


# ── morir ────────────────────────────────────────────────────────────────────

def cerrar_uno(config, tel, hilo: str, *, tabla=None, vistos=None, ahora: float | None = None) -> str:
    """Cierra el efímero `hilo` si las reglas lo dejan: lo mira todo de nuevo bajo el candado de dormir (el nodo que
    duerme y la página que despierta no se cruzan con él), lo archiva, anota cuándo se cerró solo y cierra su ventana.
    Sin avisos. Devuelve lo que pasó, en una línea; RuntimeError con el motivo si no se cierra."""
    from telar import dormir
    from telar import estado as mod_estado

    ahora = ahora if ahora is not None else time.time()
    est = mod_estado.abrir(config)
    with dormir.candado(config):
        obs = dormir.observar(config, tel, ahora, tabla=tabla, solo=hilo, vistos=vistos, completo=True)
        if not obs:
            raise RuntimeError(f"«{hilo}» no tiene ventana viva en esta máquina")
        o = obs[0]
        registro = todos(est).get(hilo)
        try:
            falta = pendiente(config, est, hilo, registro or {})
        except Exception:  # noqa: BLE001 - lo que no se pudo mirar, protege
            falta = None
        motivo = por_que_no(o, registro, falta, ahora)
        if motivo:
            raise RuntimeError(f"«{hilo}» no se cierra: {motivo}")
        cuando = _ahora()
        est.archivar(hilo)
        est._actualizar("efimeros", lambda d: isinstance(d.get(hilo), dict) and d[hilo].__setitem__("cerrado", cuando), {})
        try:
            tel.mux.cerrar(o.id)
        except Exception as e:  # noqa: BLE001
            est.desarchivar(hilo)
            est._actualizar("efimeros", lambda d: isinstance(d.get(hilo), dict) and d[hilo].pop("cerrado", None), {})
            raise RuntimeError(f"no pude cerrar a «{hilo}»: {e}") from e
    quieto = dormir.quieto_desde(o, ahora)
    hace = f" tras {_minutos(ahora - quieto)} quieto" if quieto else ""
    return f"«{hilo}» era efímero y terminó{hace}: se cerró y quedó archivado (conversación {o.conversacion[:8]})"


def mirar(config, tel, ahora: float | None = None, *, tabla=None, vistos=None) -> list[str]:
    """El paso del nodo, cada 30 s: cierra los efímeros de aquí que terminaron y que nada protege. Devuelve lo que
    pasó, una línea por hilo (para su registro); de los que no se cierran no dice nada."""
    from telar import dormir

    ahora = ahora if ahora is not None else time.time()
    est = getattr(tel, "estado", None)
    if est is None or getattr(tel, "mux", None) is None or getattr(tel, "ciego", ""):
        return []
    try:
        archivados = est.archivados()
    except Exception:  # noqa: BLE001 - sin poder leerlo, no se cierra nada
        return []
    # los que ya se cerraron (archivados) no se miran: cada 30 s, solo lo que puede cerrarse
    anotados = {h: r for h, r in todos(est).items() if es(r) and h not in archivados}
    if not anotados:
        return []
    cambios = []
    for o in dormir.observar(config, tel, ahora, tabla=dormir.procesos() if tabla is None else tabla,
                             vistos=dormir.a_la_vista(config, tel, ahora) if vistos is None else vistos):
        if o.nombre not in anotados or not _barato(o, anotados[o.nombre], ahora):
            continue
        try:
            # bajo el candado lo mira todo de nuevo: lo que se le pase, solo si se le pasó aquí (las pruebas)
            cambios.append(cerrar_uno(config, tel, o.nombre, tabla=tabla, vistos=vistos, ahora=ahora))
        except RuntimeError:
            continue  # lo que lo protege lo dice `telar hilo dormir --seco`; el registro no se llena cada 30 s
    return cambios


def explicar(config, tel, ahora: float | None = None, *, observaciones=None) -> dict[str, dict]:
    """hilo → {cerraria, motivo} de cada efímero vivo de aquí (lo que dice `telar hilo dormir --seco`)."""
    from telar import dormir

    ahora = ahora if ahora is not None else time.time()
    est = getattr(tel, "estado", None)
    if est is None:
        return {}
    anotados = todos(est)
    salida = {}
    obs = observaciones if observaciones is not None else dormir.observar(config, tel, ahora, completo=True)
    for o in obs:
        registro = anotados.get(o.nombre)
        if not registro:
            continue
        try:
            falta = pendiente(config, est, o.nombre, registro) if es(registro) else ""
        except Exception:  # noqa: BLE001
            falta = None
        motivo = por_que_no(o, registro, falta, ahora)
        salida[o.nombre] = {"cerraria": not motivo, "motivo": motivo}
    return salida
