"""Lo que le pasa a una decisión: plantearla, corregir su material, contestarla, anotar lo que la persona dijo conversando, retirarla,
replantearla, comentarla y que venza.

Cada cambio escribe el archivo (solo las líneas que cambian, con la versión que se leyó: si cambió, 409) y lo sube con
`telar commit`, en un proceso aparte. Una decisión cuelga de una tarea (`sobre: tarea:…`), y cada cambio queda también en
ella (`_en_la_tarea`): mientras se espera, la tarea espera esa decisión; al contestarla, la respuesta queda en su historia
y la tarea sigue. Las de antes, sin tarea, no tocan ninguna.

Contestar corre además el efecto, que sale de una lista cerrada:

1. el mensaje a quien la planteó (`de`), siempre, que lo despierta;
2. si la opción elegida nombra entre comillas invertidas una acción de un tipo de fábrica (`tarea:T84 completar`), esa
   acción, sin parámetros. Es lo que la persona vio escrito al elegir. Un comando escrito en el archivo no se corre;
3. si ella marcó «registrar», un pedido a quien lleva el registro (`[decisiones] registrar`), con la decisión y la respuesta.

`anotar` no corre nada de eso: es lo que un agente dice que ella dijo, y con eso no se aprueba nada.

**El mismo repositorio en dos máquinas.** El archivo en git es la verdad, y lo que manda es lo de arriba. Antes de
escribir una respuesta se trae lo de arriba (`git fetch`, sin tocar el árbol) y, si alguien cambió ese archivo allá, no se
escribe: 409. Queda una carrera de segundos (contestar en las dos a la vez): `telar commit` no puede integrar, deja el
commit local y lo dice en su registro, como con una tarea.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

from telar import cambios
from telar.servicios import ErrorDeServicio

from . import archivo as A
from . import contexto as C
from . import entregable
from . import repos as R
from . import vista as V

#: cuánto se espera a git: quien contesta en la página espera esto
ESPERA_ARRIBA = 8
ESPERA_COMMIT = 120
#: la colección donde se numera lo que cambia (telar.cambios)
COLECCION = "preguntas"


def _ahora() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M")


def _correr(argv: list, *, cwd=None, espera: float = 10) -> tuple:
    """(código, salida, error) de un programa, sin shell. Código -1 si no respondió a tiempo o no se pudo correr."""
    try:
        r = subprocess.run(argv, cwd=cwd, capture_output=True, text=True, timeout=espera, stdin=subprocess.DEVNULL,
                           env={**os.environ, "GIT_TERMINAL_PROMPT": "0"})
    except subprocess.TimeoutExpired:
        return -1, "", f"no respondió en {espera:g} s"
    except OSError as e:
        return -1, "", str(e)
    return r.returncode, r.stdout, r.stderr


def _ultima(texto: str) -> str:
    return (texto.strip().splitlines() or [""])[-1][:300]


# ── git ─────────────────────────────────────────────────────────────────────────────

def _en_git(repo: Path) -> bool:
    c, s, _ = _correr(["git", "-C", str(repo), "rev-parse", "--is-inside-work-tree"], espera=5)
    return c == 0 and s.strip() == "true"


def cambio_arriba(repo: Path, ruta: Path) -> tuple:
    """(cambió, nota): si el archivo cambió arriba desde lo que tiene esta copia. Trae lo de arriba (`git fetch`, que
    no toca el árbol); sin rama de arriba, o sin red, no se sabe: (False, por qué)."""
    def g(*a, espera=5):
        return _correr(["git", "-C", str(repo), *a], espera=espera)

    c, arriba, _ = g("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}")
    if c != 0 or not arriba.strip():
        return False, ""
    c, _, err = g("fetch", "-q", arriba.strip().split("/", 1)[0], espera=ESPERA_ARRIBA)
    if c != 0:
        return False, f"no pude mirar arriba ({_ultima(err) or 'git fetch'}): se contestó con lo de esta copia"
    c, base, _ = g("merge-base", "HEAD", "@{u}")
    if c != 0 or not base.strip():
        return False, ""
    c, _, _ = g("diff", "--quiet", base.strip(), "@{u}", "--", os.path.relpath(ruta, repo))
    return c == 1, ""


def subir(repo: Path, rutas: list, mensaje: str, *, esperar: bool = False, local: bool = False) -> dict:
    """Commitea esas rutas y las sube (`telar commit`; con `local`, solo commitea). Sin esperar, en un proceso aparte que sobrevive a quien llamó,
    como las tareas (telar.servicios.tipos.subir): quien contesta no espera el push."""
    if not _en_git(repo):
        return {"estado": "sin git", "detalle": "el repositorio no es de git: el archivo quedó escrito, sin commit"}
    from telar import solo_aqui

    marca = solo_aqui.marca()
    argv = [sys.executable, "-m", "telar", "commit", "--automatico", "-m", mensaje, *(["--json"] if esperar else []),
            *(["--marca", marca] if marca else []),
            *(["--local"] if local else []), "--",
            *[str(r) for r in rutas]]
    if not esperar:
        try:
            subprocess.Popen(argv, cwd=str(repo), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                             stderr=subprocess.DEVNULL, start_new_session=True)
        except OSError as e:
            return {"estado": "fallo", "detalle": str(e)}
        return {"estado": "en curso", "detalle": "telar commit, aparte: commitea este archivo y lo sube"}
    c, s, e = _correr(argv, cwd=str(repo), espera=ESPERA_COMMIT)
    try:
        d = json.loads(_ultima(s))
    except ValueError:
        d = {"estado": "fallo" if c else "commiteado", "detalle": _ultima(e or s)}
    return {**(d if isinstance(d, dict) else {}), "codigo": c}


# ── el efecto y los avisos ──────────────────────────────────────────────────────────

def correr_accion(ctx, accion: str) -> dict:
    """La acción de fábrica de una opción (`tarea:T84 completar`), sin parámetros. Solo se llama con lo que
    `archivo._accion_de` reconoció entero y de fábrica."""
    from telar import objetos

    direccion, _, verbo = accion.partition(" ")
    if direccion.split(":", 1)[0] not in A.DE_FABRICA or not verbo:
        return {"accion": accion, "ok": False, "error": "no es una acción de fábrica"}
    try:
        objetos.hacer(ctx, direccion, verbo)
    except ErrorDeServicio as e:
        return {"accion": accion, "ok": False, "error": str(e)}
    except Exception as e:  # noqa: BLE001 - la respuesta ya está escrita: lo que falló se dice, no la deshace
        return {"accion": accion, "ok": False, "error": f"{type(e).__name__}: {e}"}
    return {"accion": accion, "ok": True}


def avisar(ctx, de: str, texto: str, modo: str = "pedido") -> dict:
    """El mensaje a quien la planteó: `pedido` lo despierta, `aviso` no."""
    from telar.servicios import mensajes

    a = V.destino(de)
    if not a:
        return {"ok": False, "a": de, "error": f"«{de}» no dice a quién escribirle (agente:… o hilo:…)"}
    try:
        r = mensajes.enviar(ctx, a, texto, modo=modo)
    except ErrorDeServicio as e:
        return {"ok": False, "a": a, "error": str(e)}
    except Exception as e:  # noqa: BLE001 - lo mismo: el archivo ya dice lo que pasó
        return {"ok": False, "a": a, "error": f"{type(e).__name__}: {e}"}
    if getattr(r, "estado", "") == "retenido":
        return {"ok": False, "a": a, "error": "retenido por el freno de mensajes: sale si la persona lo suelta"}
    return {"ok": True, "a": a}


def _en_la_tarea(ctx, x: V.Leida, accion: str, params: dict, hoy=None) -> str:
    """Lo que pasó, también en la historia de su tarea; y a cuál decisión sigue esperando, si le quedan otras. Da por
    qué no se pudo, o "" (también si es de las de antes, sin tarea). Lo de la decisión ya está escrito: no se deshace."""
    from telar import objetos
    from telar.servicios import tipos

    if not (tarea := V.tarea(x)):
        return ""
    if accion != "plantear":
        otras = [y for y in V.ordenar(V.todas(ctx.config)) if V.tarea(y) == tarea and y.id != x.id
                 and V.se_contesta(y, hoy or date.today())]
        params = {**params, "sigue": otras[0].direccion if otras else ""}
    try:
        tipos.aplicar(ctx, tarea.removeprefix("tarea:"), accion, {"decision": x.direccion, **params})
    except ErrorDeServicio as e:
        return str(e)
    except Exception as e:  # noqa: BLE001
        return f"{type(e).__name__}: {e}"
    finally:
        objetos.Tarea._reciente = {}
    return ""


# ── contestar ───────────────────────────────────────────────────────────────────────

def _no_se_contesta(x: V.Leida, hoy) -> None:
    if x.p.estado != "abierta":
        raise ErrorDeServicio(f"{x.direccion} está {x.p.estado}: ya no se contesta", 409)
    if V.vencida(x.p, hoy):
        raise ErrorDeServicio(f"{x.direccion} venció el {x.p.campos.get('vence')}: ya no se contesta (no se elige sola: "
                              "quien la planteó la retira o la vuelve a plantear)", 409)


def _misma_version(x: V.Leida, version: str) -> None:
    if version and version != x.p.version:
        raise ErrorDeServicio(f"{x.direccion} cambió desde que se leyó: vuelve a leerla", 409)


def _escribir(ctx, x: V.Leida, texto: str, version: str, que: str) -> str:
    try:
        nueva = A.escribir(x.p.ruta, texto, version)
    except A.ErrorDeVersion:
        raise ErrorDeServicio(f"{x.direccion} cambió desde que se leyó: vuelve a leerla", 409) from None
    cambios.anotar(ctx.config, COLECCION, x.direccion, que)
    return nueva


def _mensaje_respuesta(x: V.Leida, quien: str, op, texto: str, efecto: dict | None, vistos: dict | None = None) -> str:
    lineas = [f"{quien or 'La persona'} contestó {x.direccion} («{x.p.campos.get('asunto', '')}»)"
              + (f", de {V.tarea(x)}." if V.tarea(x) else ".")]
    if op is not None:
        lineas.append(f"Eligió «{op.id}»: {op.texto}")
    if texto:
        lineas.append(("Y agregó: " if op is not None else "No eligió una opción; escribió: ") + texto)
    if efecto is not None:
        lineas.append(f"Al elegirla, telar corrió `{efecto['accion']}`: "
                      + ("hecho." if efecto["ok"] else f"falló ({efecto.get('error', '')}). Hazlo tú, si sigue en pie."))
    # lo que corrigió ella misma: para que se use eso, y no lo que el agente recuerda haber escrito
    corregidos = V.editados(x.p)
    if corregidos:
        lineas.append(f"Antes corrigió a mano el material ({', '.join(corregidos)}): usa lo que dice hoy, tal cual; no lo rehagas "
                      "con lo que escribiste tú.")
    if vistos:
        lineas.append("Lo que tenía a la vista al contestar: " + ", ".join(vistos)
                      + ". Si cambia desde ahora, ya no es lo que aprobó.")
    lineas.append(f"Lo que sigue es tuyo: hacer lo elegido. La decisión: `telar objeto {x.direccion}`.")
    return "\n".join(lineas)


def _la_opcion(x: V.Leida, opcion: str):
    """La opción con ese id o con ese texto (sin importar mayúsculas). 422, con las que hay, si ninguna."""
    iguales = [o for o in x.p.opciones if o.texto.casefold() == opcion.casefold()]
    op = x.p.opcion(opcion) or (iguales[0] if len(iguales) == 1 else None)
    if op is None:
        raise ErrorDeServicio(f"{x.direccion} no tiene la opción «{opcion}»: "
                              f"{', '.join(o.id for o in x.p.opciones) or 'ninguna'}", 422)
    return op


def _sin_cambio_arriba(x: V.Leida) -> str:
    """409 si el archivo cambió en otra copia; si no se pudo mirar, por qué."""
    cambio, nota = cambio_arriba(x.repo.base, x.p.ruta)
    if cambio:
        raise ErrorDeServicio(f"{x.direccion} cambió en otra copia del repositorio (arriba): trae lo de arriba y vuelve a "
                              "leerla", 409)
    return nota


def _al_registro(ctx, x: V.Leida, quien: str, op, texto: str) -> dict:
    """El pedido a quien lleva el registro de decisiones, porque la persona marcó «registrar»: qué se decidió, con qué
    palabras y de qué tarea. telar no crea la entrada: la crea él."""
    dicho = f"«{op.texto}» (`{op.id}`)" + (f", y agregó: {texto}" if texto else "") if op is not None else f"con sus palabras: {texto}"
    return avisar(ctx, ctx.config.decisiones_registrar, "\n".join([
        f"{quien or 'La persona'} decidió algo que quiere en el registro de decisiones: {x.direccion} («{x.p.campos.get('asunto', '')}»)"
        + (f", de {V.tarea(x)}." if V.tarea(x) else "."),
        f"Lo que decidió: {dicho}.",
        f"Crea la entrada en el registro. El contexto, las opciones que había y el material: `telar objeto {x.direccion}`."]))


def contestar(ctx, x: V.Leida, opcion: str = "", texto: str = "", version: str = "", por: str = "persona", *,
              registrar: bool = False, vistos: dict | None = None, hoy=None) -> dict:
    """La respuesta: `opcion` es el id de una de sus opciones o su texto (sin importar mayúsculas); `texto`, unas palabras,
    solas o junto a la opción. `por` lo fija telar: `persona`, o `hilo:<X>` si contesta un agente, que solo la contesta si
    la decisión lo nombra en `responde` (403 si no). `registrar`, lo que la persona marcó para que además quede en el registro
    de decisiones: le llega un pedido a `[decisiones] registrar`, y solo ella puede pedirlo. `vistos`: la versión de cada
    entregable del material que ella tenía a la vista ({dirección: versión}); si alguno cambió, 409, y si no, queda en
    `vistas`: es lo que aprobó (telar.decisiones.entregable).

    Marca la casilla y escribe `estado`, `respuesta`, `respondio` y `respondida`, el texto en `## Respuesta` y una línea en
    su historia. Después la pone en la historia de la tarea, corre el efecto, despierta a quien la planteó y la sube."""
    hoy = hoy or date.today()
    opcion, texto = (opcion or "").strip(), (texto or "").strip()
    quien = por if por.startswith("hilo:") else R.yo(ctx.config)
    _misma_version(x, version)
    _no_se_contesta(x, hoy)
    if not V.la_contesta(x, quien):
        raise ErrorDeServicio(f"{x.direccion} la contesta la persona, no un agente ({quien}): telar esperas se la muestra"
                              if quien.startswith("hilo:") else
                              f"{x.direccion} la contesta {', '.join(V.responde(x))}; desde aquí eres «{quien}»", 403)
    if not opcion and not texto:
        raise ErrorDeServicio("elige una opción, o escribe la respuesta", 422)
    if registrar and quien.startswith("hilo:"):
        raise ErrorDeServicio(f"qué va al registro de decisiones lo dice la persona, no un agente ({quien})", 403)
    if registrar and not ctx.config.decisiones_registrar:
        raise ErrorDeServicio("la configuración no dice a quién se le pide registrar una decisión ([decisiones] registrar)", 422)
    op = _la_opcion(x, opcion) if opcion else None
    if vistos is not None and not isinstance(vistos, dict):
        raise ErrorDeServicio("vistos es {dirección del material: la versión que se vio}", 422)
    nota_arriba = _sin_cambio_arriba(x)
    vistos, sin_mirar = entregable.comprobar(ctx, x, vistos or {}) if not quien.startswith("hilo:") else ({}, [])
    ahora, elegida = _ahora(), op.id if op else A.OTRA
    # la casilla primero: su línea es la del archivo leído, antes de que el encabezado crezca
    t = A.marcar(x.p.texto, op.linea) if op is not None else x.p.texto
    t = A.con_campos(t, {"estado": "respondida", "respuesta": elegida, "respondio": quien or "?", "respondida": ahora,
                          **({"vistas": entregable.escritas(vistos)} if vistos else {})})
    t = A.con_seccion(t, "Respuesta", "\n\n".join(c for c in ((f"Elegida: {op.texto} (`{op.id}`)." if op else ""), texto) if c))
    t = A.con_historia(t, f"{ahora} [respondida] {quien or '?'}: {elegida}")
    version_nueva = _escribir(ctx, x, t, x.p.version, "contestar")
    dicho = f"{quien or 'la persona'} " + (f"eligió «{op.texto}»" + (f": {texto}" if texto else "") if op else f"contestó: {texto}")
    sin_tarea = _en_la_tarea(ctx, x, "decidida", {"respuesta": dicho}, hoy)
    efecto = correr_accion(ctx, op.accion) if op is not None and op.accion else None
    aviso = avisar(ctx, x.p.campos.get("de", ""), _mensaje_respuesta(x, quien, op, texto, efecto, vistos))
    extra = [f"{ahora} [sin comprobar] {n}" for n in sin_mirar]
    if sin_tarea:
        extra.append(f"{ahora} [sin tarea] {V.tarea(x)} no lo anotó: {sin_tarea}")
    if efecto is not None:
        extra.append(f"{ahora} [efecto] `{efecto['accion']}`: " + ("hecho" if efecto["ok"] else f"falló ({efecto['error']})"))
    if not aviso["ok"]:
        extra.append(f"{ahora} [sin aviso] {aviso['error']}")
    registro = _al_registro(ctx, x, quien, op, texto) if registrar else None
    if registro is not None:
        extra.append(f"{ahora} [registrar] " + (f"pedido a {registro['a']}" if registro["ok"] else f"no salió: {registro['error']}"))
    if extra:
        try:
            version_nueva = A.escribir(x.p.ruta, A.con_historia(t, *[" ".join(e.split()) for e in extra]), version_nueva)
        except A.ErrorDeVersion:
            pass  # alguien la tocó en este instante: lo del efecto queda en la respuesta y no en la historia
    commit = subir(x.repo.base, [x.p.ruta], f"decisiones: {x.id} respondida ({elegida})")
    dice = (f"contestada: le llega a {aviso['a']}" if aviso["ok"] else
            f"contestada; el aviso a {aviso.get('a') or 'quien la planteó'} no salió ({aviso.get('error', '')})")
    if sin_tarea:
        dice += f"; {V.tarea(x)} no lo anotó ({sin_tarea})"
    if efecto:
        dice += f"; {efecto['accion']}: " + ("hecho" if efecto["ok"] else f"falló ({efecto.get('error', '')})")
    if registro is not None:
        dice += f"; {registro['a']} la registra" if registro["ok"] else f"; el pedido de registrarla no salió ({registro['error']})"
    return {"direccion": x.direccion, "estado": "respondida", "respuesta": elegida, "opcion": op.id if op else "", "respondio": quien, "tarea": V.tarea(x),
            "efecto": efecto, "aviso": aviso, "commit": commit, "version": version_nueva, "dice": dice[:300],
            "a": aviso.get("a", ""), **({"registro": registro} if registro is not None else {}),
            **({"nota": "; ".join(n for n in (nota_arriba, *sin_mirar) if n)} if nota_arriba or sin_mirar else {})}


# ── corregir el material ────────────────────────────────────────────────────────────

def editar(ctx, x: V.Leida, material: str = "", campos: dict | None = None, version_material: str = "", version: str = "", *,
           por: str = "persona", hoy=None) -> dict:
    """La persona corrige un entregable del material (un borrador de correo, un texto), sin contestar todavía: `campos`, lo que
    cambió o todo ({clave: valor}), sobre `version_material`, la que abrió. Queda guardado donde vive, y la decisión apunta a
    lo de ahora aunque su dirección haya cambiado, con su línea `[editada]`. Solo la persona (403), y solo lo que es material
    de una decisión que espera. Da {direccion, material: {direccion, version}, antes, version, …}."""
    from telar import objetos

    hoy = hoy or date.today()
    if por.startswith("hilo:"):
        raise ErrorDeServicio(f"el material de {x.direccion} lo corrige la persona, no un agente ({por}): si hay que cambiarlo, "
                              "retírala, rehazlo y plantea otra", 403)
    quien = R.yo(ctx.config)
    _misma_version(x, version)
    _no_se_contesta(x, hoy)
    if not V.la_contesta(x, quien):
        raise ErrorDeServicio(f"{x.direccion} la contesta {', '.join(V.responde(x))}; desde aquí eres «{quien}»", 403)
    if not any(m["direccion"] == material for m in x.p.material):
        raise ErrorDeServicio(f"{material or '(nada)'} no es material de {x.direccion}: {', '.join(m['direccion'] for m in x.p.material)}", 404)
    if not isinstance(campos, dict) or not campos or not all(isinstance(v, str) for v in campos.values()):
        raise ErrorDeServicio("campos es lo que se corrige: {\"asunto\": \"…\"}", 422)
    if not version_material:
        raise ErrorDeServicio("¿sobre qué versión? (version_material: sin ella se podría pisar un cambio)", 422)
    nota_arriba = _sin_cambio_arriba(x)
    r = objetos.editar(ctx, material, campos, version_material, por=por)
    # desde aquí el entregable ya está guardado: la decisión tiene que apuntar a él, aunque alguien la toque en este instante
    linea = (f"{_ahora()} [editada] {quien or 'persona'}, a mano: {', '.join(A.slug(k) for k in campos)} de {r.direccion}"
             + (f" (antes, {material})" if r.direccion != material else ""))
    y, v = x, ""
    for _ in range(entregable.INTENTOS):
        if not any(m["direccion"] == material for m in y.p.material):
            break
        try:
            v = A.escribir(y.p.ruta, A.con_historia(A.con_material(y.p.texto, material, r.direccion), linea), y.p.version)
            break
        except A.ErrorDeVersion:
            y = V.Leida(x.repo, A.leer(x.p.ruta), x.prefijo, x.raiz)
    if not v:
        raise ErrorDeServicio(f"lo que corregiste quedó guardado ({r.direccion}), pero {x.direccion} cambió en este instante y no "
                              "apunta a eso: no la contestes así", 409)
    cambios.anotar(ctx.config, COLECCION, x.direccion, "editar")
    sin_commit = entregable.subir_archivo(ctx, x, r.direccion, subir) if objetos.leer(r.direccion).tipo == "archivo" else ""
    commit = subir(x.repo.base, [x.p.ruta], f"decisiones: {x.id}, material editado")
    if y is not x:
        raise ErrorDeServicio(f"lo que corregiste quedó guardado, y {x.direccion} apunta a eso, pero ella cambió mientras la "
                              "mirabas: vuelve a leerla antes de contestar", 409)
    notas = [n for n in (nota_arriba, r.nota, sin_commit) if n]
    return {"direccion": x.direccion, "material": {"direccion": r.direccion, "version": r.version}, "antes": material,
            "commit": commit, "version": v, "dice": "guardado: es lo que se entrega", **({"nota": "; ".join(notas)} if notas else {})}


def anotar(ctx, x: V.Leida, opcion: str = "", cita: str = "", version: str = "", *, por: str = "", hoy=None) -> dict:
    """Lo que la persona ya eligió conversando con un agente, para que la elección no se pierda: la opción y sus palabras
    (`cita`). La anota el agente (`por`, que fija telar), y queda `anotada`, en su nombre: nunca es la respuesta de ella.
    Registra y cierra; no corre la acción que nombre la opción ni aprueba nada. También una que venció: lo que ella dijo
    sigue siendo lo que dijo. Si fue ambigua, el agente le pregunta; si se resolvió de otra forma, la retira."""
    hoy = hoy or date.today()
    por, opcion, cita = por or cambios.quien(), (opcion or "").strip(), " ".join((cita or "").split())
    if not por.startswith("hilo:"):
        raise ErrorDeServicio(f"anotar es de un agente, con lo que la persona le dijo. Tú la contestas: telar contestar {x.direccion}", 403)
    _misma_version(x, version)
    if x.p.estado not in ("abierta", "caducada"):
        raise ErrorDeServicio(f"{x.direccion} está {x.p.estado}: no hay nada que anotar", 409)
    if not V.la_contesta(x, R.yo(ctx.config)):
        raise ErrorDeServicio(f"{x.direccion} la contesta {', '.join(V.responde(x))}, no la persona con la que conversas aquí", 403)
    if not opcion:
        raise ErrorDeServicio("¿qué opción eligió? Si no es claro, pregúntale en la conversación; si se resolvió de otra forma, "
                              f"retírala: telar decisiones retirar {x.id} --motivo \"…\"", 422)
    op = _la_opcion(x, opcion)
    if not cita:
        raise ErrorDeServicio("falta la cita: lo que dijo, con sus palabras (--cita \"…\")", 422)
    nota_arriba = _sin_cambio_arriba(x)
    ahora = _ahora()
    t = A.con_campos(A.marcar(x.p.texto, op.linea), {"estado": "anotada", "respuesta": op.id, "anoto": por, "anotada": ahora})
    t = A.con_seccion(t, "Respuesta", f"Elegida en la conversación: {op.texto} (`{op.id}`). La anotó {por}.\n\n> {cita}")
    t = A.con_historia(t, f"{ahora} [anotada] {por}: {op.id}, en la conversación: «{cita}»")
    v = _escribir(ctx, x, t, x.p.version, "anotar")
    sin_tarea = _en_la_tarea(ctx, x, "anotada", {"dicho": f"en la conversación eligió «{op.texto}»: «{cita}» (lo anotó {por})"}, hoy)
    # a otro que la planteó le falta la respuesta para seguir: lo despierta. Quien la anotó ya la tiene
    aviso = None if _es_el(por, x) else avisar(ctx, x.p.campos.get("de", ""), "\n".join([
        f"Tu persona contestó {x.direccion} («{x.p.campos.get('asunto', '')}») conversando con {por}, que la anotó: «{op.id}»: {op.texto}",
        f"Lo que dijo: «{cita}».",
        "Lo que sigue es tuyo. Es lo que dijo conversando, no una aprobación: lo que salga al mundo lo aprueba ella."]))
    commit = subir(x.repo.base, [x.p.ruta], f"decisiones: {x.id} anotada ({op.id})")
    notas = [n for n in (nota_arriba, f"{V.tarea(x)} no lo anotó: {sin_tarea}" if sin_tarea else "",
                         f"la opción nombra `{op.accion}`: no se corrió (corre solo si la contesta la persona); si corresponde, hazla tú"
                         if op.accion else "",
                         f"el aviso a {aviso.get('a') or 'quien la planteó'} no salió: {aviso['error']}" if aviso and not aviso["ok"] else "") if n]
    return {"direccion": x.direccion, "estado": "anotada", "opcion": op.id, "anoto": por, "cita": cita, "tarea": V.tarea(x),
            "aviso": aviso, "commit": commit, "version": v, "dice": f"anotada: «{op.texto}», contestada en la conversación",
            **({"nota": "; ".join(notas)} if notas else {})}


# ── retirar, replantear, comentar ───────────────────────────────────────────────────

def _es_el(quien: str, x: V.Leida) -> bool:
    """Si `quien` es quien la planteó (`hilo:Gestión` es `agente:gestion`: el hilo de un agente lleva su nombre)."""
    de = x.p.campos.get("de", "").strip()
    return bool(de) and A.slug(quien.split(":", 1)[-1]) == A.slug(de.split(":", 1)[-1])


def retirar(ctx, x: V.Leida, motivo: str = "", version: str = "", *, por: str = "", en_la_tarea: bool = True) -> dict:
    """Ya no hace falta, también una que venció. Sin efecto. La retira quien la planteó, o la persona («ya no aplica»): la
    resolvió conversando, o el asunto cambió. Queda quién (`retiro`) y por qué, en ella y en la historia de su tarea; a
    quien la planteó, si no fue él, le llega un aviso que no lo despierta. No es feedback de cómo la planteó: no va al
    documento de criterios. `en_la_tarea=False`: la retira el cierre de su tarea, que ya lo dice y avisa."""
    por = por or cambios.quien()
    de_ella = V.es_persona(por)
    if de_ella:
        por = R.yo(ctx.config) or "persona"
    _misma_version(x, version)
    if x.p.estado not in ("abierta", "caducada"):
        raise ErrorDeServicio(f"{x.direccion} está {x.p.estado}: no se retira", 409)
    ahora, motivo = _ahora(), " ".join(motivo.split()) or (V.YA_NO_APLICA[1] if de_ella else "")
    abierta = x.p.estado == "abierta"
    t = A.con_campos(x.p.texto, {"estado": "retirada", "retirada": ahora, "retiro": por or "?"})
    t = A.con_historia(t, f"{ahora} [retirada] {por or '?'}" + (f": {motivo}" if motivo else ""))
    v = _escribir(ctx, x, t, x.p.version, "retirar")
    sin_tarea = _en_la_tarea(ctx, x, "sin_decision", {"porque": "retirada" + (f" por {por}" if de_ella else "")
                                                      + (f": {motivo}" if motivo else "")}) if en_la_tarea and abierta else ""
    aviso = None
    if en_la_tarea and not _es_el(por, x) and x.p.campos.get("de", "").strip():
        aviso = avisar(ctx, x.p.campos["de"], f"{por} retiró {x.direccion} («{x.p.campos.get('asunto', '')}»)"
                       + (f": {motivo}" if motivo else "") + ". No se eligió ninguna de sus opciones, y no hace falta que la "
                       "cierres" + (": lo que te haya dicho sobre eso está en la conversación." if de_ella else "."), modo="aviso")
    commit = subir(x.repo.base, [x.p.ruta], f"decisiones: {x.id} retirada")
    notas = [f"{V.tarea(x)} no lo anotó: {sin_tarea}"] if sin_tarea else []
    if aviso and not aviso["ok"]:
        notas.append(f"el aviso a {aviso.get('a') or 'quien la planteó'} no salió: {aviso['error']}")
    return {"direccion": x.direccion, "estado": "retirada", "retiro": por, "motivo": motivo, "aviso": aviso, "commit": commit,
            "version": v, "dice": "retirada" + (f": {motivo}" if motivo else "")
            + (f"; {aviso['a']} lo sabe" if aviso and aviso["ok"] else ""), **({"nota": "; ".join(notas)} if notas else {})}


def retirar_de_tarea(ctx, tarea: str, como: str = "", *, quien: str = "") -> list:
    """Una tarea que se cerró: sus decisiones abiertas ya no hacen falta. Las retira y avisa, sin despertarlo, a quien
    planteó cada una (salvo que la haya cerrado él). Da sus direcciones."""
    quien = quien or cambios.quien()
    hechas = []
    for x in V.todas(ctx.config):
        if x.p.estado != "abierta" or V.tarea(x) != tarea:
            continue
        try:
            retirar(ctx, x, f"se cerró {tarea}" + (f" ({como})" if como else ""), por=quien, en_la_tarea=False)
        except (ErrorDeServicio, OSError):
            continue  # la tocaron en este instante: la próxima pasada (`caducar`) la retira
        hechas.append(x.direccion)
        if x.p.campos.get("de", "").strip() != quien:
            avisar(ctx, x.p.campos.get("de", ""), f"{x.direccion} («{x.p.campos.get('asunto', '')}») se retiró sola: se cerró "
                   f"{tarea}" + (f" ({como})" if como else "") + ".", modo="aviso")
    return hechas


def _hasta(vence: str, dias, hoy) -> str:
    """Hasta cuándo se contesta: lo que se dijo (422 si no es una fecha, o si ya pasó), o en `dias` días."""
    if str(vence or "").strip():
        m = A.momento_vence(vence)
        if m is None:
            raise ErrorDeServicio(f"«{vence}» no es una fecha (AAAA-MM-DD, o AAAA-MM-DDTHH:MM)", 422)
        if m < V.momento(hoy):
            raise ErrorDeServicio(f"«{vence}» ya pasó", 422)
        return m.date().isoformat() if len(str(vence).strip()) == 10 else m.strftime("%Y-%m-%d %H:%M")
    try:
        n = int(str(dias or V.DIAS))
    except ValueError:
        raise ErrorDeServicio(f"dias: «{dias}» no es un número", 422) from None
    dia = hoy.date() if isinstance(hoy, datetime) else hoy
    return (dia + timedelta(days=n)).isoformat()


def replantear(ctx, x: V.Leida, vence: str = "", dias="", motivo: str = "", version: str = "", *, por: str = "",
               hoy=None) -> dict:
    """Volver a plantearla tal cual, con otra fecha: una que venció y todavía hace falta, o una por vencer."""
    hoy = hoy or date.today()
    por = por or cambios.quien()
    _misma_version(x, version)
    if x.p.estado not in ("abierta", "caducada"):
        raise ErrorDeServicio(f"{x.direccion} está {x.p.estado}: no se replantea; plantea una nueva", 409)
    vence, ahora, motivo = _hasta(vence, dias, hoy), _ahora(), " ".join(motivo.split())
    if V.tarea(x):
        la_tarea(ctx, V.tarea(x))
    t = A.con_campos(x.p.texto, {"estado": "abierta", "vence": vence})
    t = A.con_historia(t, f"{ahora} [replanteada] {por or '?'}: hasta el {vence}" + (f" ({motivo})" if motivo else ""))
    v = _escribir(ctx, x, t, x.p.version, "replantear")
    sin_tarea = _en_la_tarea(ctx, x, "plantear", {"asunto": x.p.campos.get("asunto", "")}) if x.p.estado == "caducada" else ""
    commit = subir(x.repo.base, [x.p.ruta], f"decisiones: {x.id} replanteada")
    return {"direccion": x.direccion, "estado": "abierta", "vence": vence, "commit": commit, "version": v,
            **({"nota": f"{V.tarea(x)} no lo anotó: {sin_tarea}"} if sin_tarea else {})}


def feedback(ctx, x: V.Leida, que: str = "", texto: str = "", version: str = "", *, por: str = "persona") -> dict:
    """Lo que la persona dice de cómo se la plantearon, contestada o no: queda en la historia de la decisión, en el
    documento de criterios (telar.decisiones.criterios) y en un aviso a quien la planteó, que no lo despierta. No la
    contesta. Solo la persona (403)."""
    from . import criterios

    if por.startswith("hilo:"):
        raise ErrorDeServicio(f"el feedback de {x.direccion} es de la persona, no de un agente ({por})", 403)
    que = criterios.pedir(que, texto, V.FEEDBACK)
    _misma_version(x, version)
    dicho = criterios.frase(que, texto)
    v = _escribir(ctx, x, A.con_historia(x.p.texto, f"{_ahora()} [feedback] {R.yo(ctx.config) or 'persona'}: {dicho}"),
                  x.p.version, "feedback")
    commit = subir(x.repo.base, [x.p.ruta], f"decisiones: feedback de {x.id}")
    de = x.p.campos.get("de", "").strip()
    try:
        en = criterios.anotar(ctx, que, texto, sobre=x.direccion, titulo=x.p.campos.get("asunto", ""), agente=de)
    except (ErrorDeServicio, OSError) as e:
        en = {"nota": f"no quedó en el documento de criterios: {e}"}
    avisar(ctx, de, f"Feedback de tu persona sobre {x.direccion} («{x.p.campos.get('asunto', '')}»): {dicho}. Tenlo en cuenta "
           "en la próxima.", modo="aviso")
    return {"direccion": x.direccion, "feedback": dicho, "criterios": en.get("archivo", ""), "commit": commit, "version": v,
            "dice": "anotado: " + dicho, **({"nota": en["nota"]} if en.get("nota") else {})}


# ── que venza ───────────────────────────────────────────────────────────────────────

def caducar(ctx, *, hoy=None, seco: bool = False) -> dict:
    """La pasada (el periódico `decisiones`): las abiertas que vencieron pasan a `caducada`, sin elegir nada, y a quien
    planteó cada una le llega un mensaje que lo despierta, para que la retire o la vuelva a plantear; las abiertas cuya
    tarea se cerró en otra máquina se retiran. Se commitean juntas, por repositorio."""
    hoy = hoy or date.today()
    fallas: list = []
    lista = V.todas(ctx.config, fallas)
    vencidas = [x for x in lista if V.vencida(x.p, hoy)]
    salida = {"hoy": hoy.isoformat(), "caducadas": [], "retiradas": [], "commits": [], "avisos": [], "fallas": []}
    if seco:
        salida["caducadas"] = [x.direccion for x in vencidas]
        return salida
    for tarea, como in cerradas(ctx, {V.tarea(x) for x in lista if V.se_contesta(x, hoy)} - {""}).items():
        salida["retiradas"] += retirar_de_tarea(ctx, tarea, como, quien="telar")
    ahora = _ahora()
    por_repo: dict = {}
    hechas = []
    for x in vencidas:
        t = A.con_campos(x.p.texto, {"estado": "caducada", "caducada": ahora})
        t = A.con_historia(t, f"{ahora} [caducada] venció el {x.p.campos.get('vence')} sin respuesta: no se eligió nada")
        try:
            _escribir(ctx, x, t, x.p.version, "caducar")
        except (ErrorDeServicio, OSError) as e:
            salida["fallas"].append(f"{x.direccion}: no la pude escribir ({e})")
            continue
        hechas.append(x)
        salida["caducadas"].append(x.direccion)
        # un commit por donde viven: su repositorio, o la raíz para las de los que no declaran
        nombres, rutas, _ = por_repo.setdefault(R.llave(x.repo.base), ({}, [], x.repo.base))
        nombres[x.repo.nombre] = True
        rutas.append(x.p.ruta)
    for nombres, rutas, base in por_repo.values():
        n, quienes = len(rutas), ", ".join(nombres)
        c = subir(base, rutas, f"decisiones: {'vence' if n == 1 else 'vencen'} {n} en {quienes}", esperar=True)
        salida["commits"].append({"repo": quienes, **c})
    for x in hechas:
        if nota := _en_la_tarea(ctx, x, "sin_decision", {"porque": "venció sin respuesta"}, hoy):
            salida["fallas"].append(f"{V.tarea(x)} no anotó que {x.direccion} venció: {nota}")
        texto = (f"{x.direccion} («{x.p.campos.get('asunto', '')}») venció sin respuesta el {x.p.campos.get('vence')}. No se "
                 "eligió nada. Es tuyo decidir qué sigue: si todavía hace falta, vuelve a plantearla (`telar decisiones "
                 f"replantear {x.id} --dias {V.DIAS}`); si ya no, retírala (`telar decisiones retirar {x.id} --motivo \"…\"`).")
        salida["avisos"].append({"direccion": x.direccion, **avisar(ctx, x.p.campos.get("de", ""), texto)})
    return salida


def cerradas(ctx, tareas: set) -> dict:
    """De esas tareas (`tarea:T84`), las que ya se cerraron: {dirección: cómo}. Las que no se pudieron leer no están: no
    se sabe, y no se retira nada por eso."""
    from telar.servicios import tipos
    from telar.tipos.tarea import TERMINALES

    if not tareas:
        return {}
    try:
        lista = tipos.lista(ctx, "tarea", todas=True).tareas
    except Exception:  # noqa: BLE001
        return {}
    return {t.direccion: t.estado for t in lista if t.direccion in tareas and t.estado in TERMINALES}


# ── plantear ────────────────────────────────────────────────────────────────────────

def la_tarea(ctx, direccion: str):
    """La tarea de la que cuelga: una de archivo, abierta. 422 si no sirve; 409 si está cerrada."""
    from telar import objetos
    from telar.servicios import tipos
    from telar.tipos.tarea import TERMINALES

    d = objetos.leer(direccion)
    if d.tipo != "tarea":
        raise ErrorDeServicio(f"una decisión cuelga de una tarea, no de «{direccion}»: --sobre tarea:<id>", 422)
    if objetos.es_casilla(d):
        raise ErrorDeServicio(f"«{direccion}» es una casilla de un documento: no guarda la historia de una decisión. Crea la "
                              f"tarea del trabajo: {C.crear_tarea('')}", 422)
    try:
        t = tipos.obtener(ctx, d.id)
    except ErrorDeServicio as e:
        raise ErrorDeServicio(f"{direccion}: {e}", 422 if e.codigo == 404 else e.codigo) from e
    if t.estado in TERMINALES:
        raise ErrorDeServicio(f"{t.direccion} está cerrada ({t.estado}): reábrela, o cuelga la decisión de la que sigue", 409)
    return t


def _de_un_agente(ctx, t) -> bool:
    """Si quien corre esto es un agente, y la tarea la tiene hoy un agente."""
    from telar import objetos
    from telar.servicios import tipos

    return objetos.quien_contesta().startswith("hilo:") and tipos.quien_la_tiene(ctx)(t) == "agente"


def opcion_de(valor) -> dict:
    """Una opción como se escribe en la orden: `b*!: texto | qué cambia` → {id, texto, cambia, recomendada, irreversible}. El
    `*`, la recomendada; el `!`, que no se puede deshacer; sin id, el del texto. También un dict con esas claves."""
    if isinstance(valor, dict):
        t = str(valor.get("texto") or valor.get("id") or "").strip()
        return {"id": str(valor.get("id") or A.slug(t)).strip(), "texto": " ".join(t.split()),
                "cambia": " ".join(str(valor.get("cambia") or "").split()),
                "recomendada": valor.get("recomendada") is True, "irreversible": valor.get("irreversible") is True}
    m = re.fullmatch(r"\s*(?P<id>[^\s:|]+?)(?P<marcas>[*!]{0,2}):\s+(?P<resto>.+)", str(valor), re.DOTALL)
    resto, marcas, ident = (m.group("resto"), m.group("marcas"), m.group("id")) if m else (str(valor), "", "")
    texto, _, cambia = resto.partition(" | ")
    texto = " ".join(texto.split())
    return {"id": ident or A.slug(texto), "texto": texto, "cambia": " ".join(cambia.split()), "recomendada": "*" in marcas,
            "irreversible": "!" in marcas}


def lugar(ctx, repo: str = "", carpeta: Path | None = None) -> tuple:
    """Dónde va una nueva: (el repositorio, todos). `repo` (su nombre en [repos], o una ruta) o el de `carpeta` (donde se
    trabaja); sin ninguno, la raíz. Un repositorio que no declara dónde también sirve: van a la raíz (repos.prestado)."""
    todos = R.repos(ctx.config)
    R.con_preguntas(todos, [])
    if repo:
        if r := next((t for t in todos if t.nombre == repo), None):
            return r, todos
        carpeta = Path(repo).expanduser()
        if not carpeta.is_dir():
            raise ErrorDeServicio(f"no hay un repositorio «{repo}»: {', '.join(t.nombre for t in todos)}, o su ruta", 422)
    if carpeta is None:
        return todos[0], todos
    nombre, ruta = R.del_lugar(carpeta, todos)
    if not nombre:
        return todos[0], todos
    return next((t for t in todos if R.llave(t.ruta) == R.llave(ruta)), None) or R.Repo(nombre, ruta), todos


def nueva(ctx, *, asunto: str, de: str, opciones: list, sobre: str = "", motivos="", que_pasa: str = "", por_que: str = "",
          detalle: str = "", material=(), recomendada: str = "", urgencia: str = "media", vence: str = "", dura: str = "", dias=V.DIAS,
          toca: str = "", destraba: str = "", responde: str = "", nombre: str = "", repo: str = "",
          carpeta: Path | None = None, hoy=None, commit: bool = True) -> dict:
    """La plantea: escribe su archivo en la carpeta de quien pregunta (la de un glob que calza con su nombre, como
    `agentes/<agente>/preguntas`; si no, la primera fija; si el repositorio no le da ninguna, en la raíz de la persona),
    deja la tarea esperándola y la sube, aparte. `opciones`: como las lee `opcion_de`. `dura`: una fecha de afuera que no se
    mueve; sin otro `vence`, se contesta hasta ella. 422 si le falta contexto."""
    hoy = hoy or date.today()
    dia = hoy.date() if isinstance(hoy, datetime) else hoy
    asunto, de = " ".join(asunto.split()), de.strip()
    if not asunto:
        raise ErrorDeServicio("falta el asunto: lo que se decide, en una línea", 422)
    if not de:
        raise ErrorDeServicio("¿quién la plantea? --de hilo:<tú> (o agente:<nombre>): a quien despierta la respuesta (en la "
                              "terminal de un hilo, sale solo)", 422)
    if not V.destino(de):
        raise ErrorDeServicio(f"«{de}» no dice a quién avisar: agente:<nombre> o hilo:<nombre>", 422)
    ops = [opcion_de(o) for o in opciones]
    ids = [o["id"] for o in ops]
    if malos := [i for i in ids if not A._ID.fullmatch(i)]:
        raise ErrorDeServicio(f"ids que no sirven (letras, números, - y _): {', '.join(malos)}", 422)
    if len(set(ids)) != len(ids):
        raise ErrorDeServicio("dos opciones con el mismo id", 422)
    marcadas = [o["id"] for o in ops if o["recomendada"]]
    if len(marcadas) > 1:
        raise ErrorDeServicio(f"una sola recomendada: el * está en {', '.join(marcadas)}", 422)
    recomendada = recomendada.strip() or (marcadas[0] if marcadas else "")
    if recomendada and recomendada not in ids:
        raise ErrorDeServicio(f"la recomendada, «{recomendada}», no es una de las opciones: {', '.join(ids)}", 422)
    urgencia = A.normal(urgencia or "media")
    if urgencia not in A.URGENCIAS:
        raise ErrorDeServicio(f"la urgencia es {', '.join(A.URGENCIAS)}", 422)
    destraba = " ".join(destraba.split())
    if len(destraba) > 200:
        raise ErrorDeServicio("lo que destraba va en una frase, hasta 200 caracteres", 422)
    dura = _hasta(dura, dias, hoy)[:10] if str(dura or "").strip() else ""
    vence = _hasta(vence or dura, dias, hoy)
    raiz = Path(ctx.config.raiz).expanduser()
    motivos = C.motivos(motivos)
    mirar = C.material(material, Path(carpeta or raiz), raiz)
    sobre = sobre.strip()
    C.exigir(tarea=sobre, motivos=motivos, que_pasa=que_pasa, opciones=ops, recomendada=recomendada, por_que=por_que,
             material=mirar, quien=V.destino(de).removeprefix("hilo:"))
    t = la_tarea(ctx, sobre)
    sobre = t.direccion
    # un agente que la plantea sobre una tarea que tiene un agente ya la revisó: queda dicho, sin otra orden (telar.barrido)
    revisa = _de_un_agente(ctx, t)

    donde, todos = lugar(ctx, repo, carpeta)
    en = None if donde.prestada else R.carpeta_para(donde, de)
    guardada = donde
    if en is None:
        guardada = donde if donde.prestada else R.prestado(donde.nombre, donde.ruta, todos)
        en = guardada.base / guardada.carpetas[0]
    base = A.slug(nombre) if nombre else f"{dia.isoformat()}-{A.slug(asunto)[:48].rstrip('-')}"
    ruta, n = en / f"{base}.md", 2
    while ruta.exists():
        ruta, n = en / f"{base}-{n}.md", n + 1
    de_repo = guardada.prestada and R.llave(guardada.ruta) != R.llave(guardada.base)
    cabeza = {"de": de, "asunto": asunto, "estado": "abierta", "sobre": sobre, "motivos": ", ".join(motivos),
              "urgencia": urgencia, "responde": responde.strip(), "vence": vence, "dura": dura, "toca": toca.strip(),
              "recomendada": recomendada, "destraba": destraba, "repo": str(guardada.ruta) if de_repo else ""}
    partes = ["---", *[f"{k}: {A._valor_escrito(v)}" for k, v in cabeza.items() if v], "---"]
    for titulo, cuerpo in (("Resumen", que_pasa), ("Por qué", por_que), ("Detalle", detalle)):
        if cuerpo.strip():
            # un «## » adentro sería otra sección del archivo
            partes += [f"## {titulo}", re.sub(r"(?m)^## ", "### ", cuerpo.strip()), ""]
    partes.append("## Opciones")
    for o in ops:
        partes += [f"- [ ] {o['texto']} <!-- id: {o['id']} -->",
                   f"  - cambia{', y no se deshace' if o['irreversible'] else ''}: {o['cambia']}"]
    partes += ["", "## Material", *[f"- {d}" + (f" · {t}" if t else "") for d, t in mirar], "",
               "## Historia", f"- {_ahora()} [creada] {de}", ""]
    texto = "\n".join(partes)
    A.leer_texto(ruta, texto)  # que se lea como se escribió
    en.mkdir(parents=True, exist_ok=True)
    ruta.write_text(texto, encoding="utf-8")
    x = next((y for y in V.todas(ctx.config) if R.llave(y.p.ruta) == R.llave(ruta)), None) \
        or V.Leida(guardada, A.leer(ruta), raiz=raiz)
    if sin_tarea := _en_la_tarea(ctx, x, "plantear", {"asunto": asunto, **({"revisa": True} if revisa else {})}):
        ruta.unlink(missing_ok=True)  # recién escrito, sin commit: una decisión suelta no se deja
        raise ErrorDeServicio(f"no pude dejar {sobre} esperándola, así que no la planteé: {sin_tarea}", 502)
    cambios.anotar(ctx.config, COLECCION, x.direccion, "crear")
    c = subir(guardada.base, [ruta], f"decisiones: nueva, {x.id}") if commit else {"estado": "sin commit"}
    return {"direccion": x.direccion, "tarea": sobre, "archivo": str(ruta), "vence": vence, "commit": c,
            **({"guardada": "en la raíz: el repositorio no le da carpeta"} if guardada.prestada else {})}
