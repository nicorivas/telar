"""Las decisiones que planteó una pasada (`decisiones`, telar.pasadas): cuáles son y cómo está cada una ahora.

En el registro van solo sus direcciones (`pregunta:<repo>/<id>`). Lo que dice cada una vive en su archivo
(telar.decisiones) y cambia después de la pasada: la persona la contesta, quien la planteó la retira, vence. Por eso se
lee al mostrarla y no se copia al agregarla.

- **Cuáles** (`de_la_pasada`): las que planteó quien corre la pasada entre que empezó y terminó. Es un hecho de su
  historia (`[creada] agente:x`, con la hora), así que telar las encuentra solo al agregarla; las que la pasada declara
  se suman. Quien la corre es el agente de su hilo o el hilo, y se firma de cualquiera de las dos maneras.
- **Cómo está** (`leer`): el asunto, por qué es de la persona, su tarea, hasta cuándo, si todavía la espera y, si no,
  cómo se cerró. La que no se encuentra queda con su dirección y nada más.
"""

from __future__ import annotations

import re
from datetime import datetime

TIPO = "pregunta:"
#: una línea de la historia de una decisión que dice que se planteó, cuándo y quién
_PLANTEADA = re.compile(r"(\d{4}-\d{2}-\d{2})[ T](\d{1,2}:\d{2}) \[(?:creada|replanteada)\] ((?:hilo|agente):.+)$")


def _minuto(texto: object) -> datetime | None:
    """Una hora ISO al minuto, en la de esta máquina: la historia de una decisión no dice los segundos."""
    try:
        d = datetime.fromisoformat(str(texto))
    except ValueError:
        return None
    if d.tzinfo is not None:
        d = d.astimezone().replace(tzinfo=None)
    return d.replace(second=0, microsecond=0)


def firmas(config, quien: str) -> set[str]:
    """Con qué nombres firma `quien` (`agente:gestion`, `hilo:Faro`): un agente, también con los de sus hilos; un hilo de
    un agente, también con el del agente."""
    from telar import agentes

    tipo, _, nombre = quien.partition(":")
    if tipo not in ("agente", "hilo") or not nombre:
        return set()
    try:
        a = agentes.buscar(config, nombre) if tipo == "agente" else agentes.del_hilo(config, nombre)
    except Exception:  # noqa: BLE001 - sin poder leer los agentes, la firma tal cual
        a = None
    return {quien} if a is None else {quien, f"agente:{a.clave}", f"hilo:{a.nombre}", *(f"hilo:{h}" for h in a.hilos)}


def _firma(resto: str, suyas: set[str]) -> bool:
    """Si lo que sigue a `[creada]` es una de esas firmas (en `[replanteada]` viene además «: hasta el …»)."""
    return any(resto == f or resto.startswith(f"{f}: ") for f in suyas)


def de_la_pasada(config, pasada: dict, quien: str) -> list[str]:
    """Las direcciones de las decisiones que planteó `quien` mientras corría la pasada (de su `id` a su `termino`, los dos
    minutos incluidos), en el orden en que las planteó."""
    from telar.decisiones import vista

    desde, hasta = _minuto(pasada.get("id")), _minuto(pasada.get("termino"))
    suyas = firmas(config, quien)
    if desde is None or hasta is None or not suyas:
        return []
    salida = []
    for x in vista.todas(config):
        for linea in x.p.historia:
            m = _PLANTEADA.match(linea.strip())
            if m and _firma(m.group(3), suyas) and desde <= (cuando := _minuto(f"{m.group(1)}T{m.group(2).zfill(5)}")) <= hasta:
                salida.append((cuando, x.direccion))
                break
    return [d for _, d in sorted(salida)]


def leer(ctx, direcciones: set[str]) -> dict[str, dict]:
    """{dirección: cómo está ahora} de esas decisiones, de los repositorios de esta máquina; las que no están, fuera.

    `titulo` (el asunto), `motivos` ([{id, texto}]), `tarea` y `tarea_titulo`, `de`, `vence`, `espera` (si la persona
    todavía la puede contestar), `cierre` si ya no ({como, por, de_ella, cuando, dicho}: el de `telar decisiones
    cerradas`) y `pasos`, cuántas líneas lleva su historia: entre dos copias, la que tiene más es la de ahora."""
    from telar.decisiones import archivo, vista
    from telar.tipos.tarea import TERMINALES

    if not direcciones:
        return {}
    suyas = [x for x in vista.todas(ctx.config) if x.direccion in direcciones]
    hoy = datetime.now()
    tareas = _tareas(ctx, {vista.tarea(x) for x in suyas} - {""})
    salida = {}
    for x in suyas:
        tarea = vista.tarea(x)
        titulo, estado = tareas.get(tarea, ("", ""))
        cierre = vista.cierre(x, hoy)
        if cierre is None and estado in TERMINALES:
            # nadie la retira todavía, pero ya no espera a nadie: la próxima pasada de telar la retira por esto
            cierre = {"como": "retirada", "por": "telar", "de_ella": False, "cuando": None, "dicho": f"se cerró {tarea}"}
        salida[x.direccion] = {
            "id": x.direccion, "titulo": x.p.campos.get("asunto") or x.p.ruta.stem, "motivos": vista.motivos(x),
            "tarea": tarea, "tarea_titulo": titulo, "de": x.p.campos.get("de", ""), "urgencia": archivo.normal(x.p.campos.get("urgencia", "")),
            "vence": archivo.vence_iso(x.p.campos.get("vence", "")), "espera": cierre is None, "pasos": len(x.p.historia),
            **({"cierre": {**cierre, "dicho": " ".join(cierre["dicho"].split())[:300],
                           "cuando": cierre["cuando"].isoformat(timespec="minutes") if cierre["cuando"] else ""}} if cierre else {}),
        }
    return salida


def _tareas(ctx, direcciones: set[str]) -> dict[str, tuple[str, str]]:
    """{dirección: (título, estado)} de esas tareas; las que no se pudieron leer, fuera."""
    from telar.servicios import tipos

    if not direcciones:
        return {}
    try:
        return {t.direccion: (t.titulo, t.estado) for t in tipos.lista(ctx, "tarea", todas=True).tareas if t.direccion in direcciones}
    except Exception:  # noqa: BLE001 - sin su tarea a mano, la fila dice su dirección
        return {}


def _de(p: dict) -> list:
    return p["decisiones"] if isinstance(p.get("decisiones"), list) else []


def _direccion(d: object) -> str:
    return d if isinstance(d, str) else str(d.get("id") or "") if isinstance(d, dict) else ""


def resolver(ctx, pasadas: list[dict]) -> list[dict]:
    """Esas pasadas con cada decisión como está ahora (`leer`) en vez de su dirección. Sirve también sobre lo que ya
    resolvió otra máquina: donde vive el registro puede no haber llegado todavía lo que la persona contestó en esta, así
    que de las dos copias queda la que tiene más historia, con el mundo que ya tenía."""
    direcciones = {_direccion(d) for p in pasadas for d in _de(p)} - {""}
    if not direcciones:
        return pasadas
    try:
        ahora = leer(ctx, direcciones)
    except Exception:  # noqa: BLE001 - sin poder leer las decisiones, lo hecho se muestra igual, con sus direcciones
        ahora = {}

    def una(d: object) -> dict:
        antes = dict(d) if isinstance(d, dict) else {"id": _direccion(d)}
        nueva = ahora.get(antes["id"])
        if nueva is None or nueva["pasos"] < antes.get("pasos", 0):
            return antes
        return {**nueva, **({"mundo": antes["mundo"]} if "mundo" in antes else {})}

    return [{**p, "decisiones": [una(d) for d in _de(p) if _direccion(d)]} if _de(p) else p for p in pasadas]


def completar(config, esquema: str, pasada: object) -> object:
    """Una pasada que se va a agregar, con lo que telar sabe de ella: quién la corre (`quien`, si no lo dice: el agente o el
    hilo de este proceso, a quien se le pide deshacer algo) y las decisiones que planteó mientras corría. Lo que no es una
    pasada entera de pulso queda tal cual (que lo diga `pasadas.validar`), y una en seco no planteó nada."""
    from telar import notas_hilo
    from telar.pasadas import CON_PARTES, SUELTO

    if esquema not in CON_PARTES or not isinstance(pasada, dict) or pasada.get("modo") == SUELTO:
        return pasada
    v = dict(pasada)
    aqui = notas_hilo.autor_de_aqui(config)
    if "quien" not in v and aqui != "persona":
        v["quien"] = aqui
    declaradas = v.get("decisiones", [])
    if v.get("seco") or not isinstance(declaradas, list) or not isinstance(v.get("quien"), str):
        return v
    try:
        suyas = de_la_pasada(config, v, v["quien"])
    except Exception:  # noqa: BLE001 - es una ayuda: sin ella quedan las que declaró
        suyas = []
    if nuevas := [d for d in suyas if d not in declaradas]:
        v["decisiones"] = [*declaradas, *nuevas]
    return v
