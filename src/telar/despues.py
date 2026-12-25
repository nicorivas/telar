"""Lo que la persona dejó para después: «ahora no» en una tarjeta de Táctica (o en «Contestar»).

    from telar import despues
    despues.poner(ctx, "tarea:T84", "v7")      # {"ok": True, "hasta": "2026-12-04T06:00:00-03:00", "desde": "aquí"}
    despues.quitar(ctx, "tarea:T84")           # vuelve a Táctica ya

No contesta nada: la propuesta sigue pendiente, la tarea no cambia y al agente no le llega nada. Solo saca la espera de
Táctica hasta mañana a primera hora (`HORA`), o hasta antes si la propuesta cambia: lo que se guarda es la dirección con
la versión que se vio (`llave`), así que un avance nuevo del agente (o cualquier cambio de la tarea, que cambia su
versión) la trae de vuelta.

Se guarda en el estado de la máquina donde vive la espera (`<estado>/para-despues.json`): la de una tarea, donde viven
las tareas (`[tipos.tarea] en`); la de otra, la que dice su dirección (`…@maquina`) o su `maquina`. Así vale igual en el
laptop y en el teléfono. La de otra máquina se marca y se lee allá por el bus (`para-despues`), como lo visto de los
avisos (telar.avisos). `telar esperas` dice de cada espera hasta cuándo está para después (`despues`, `marcar`); la
página no la muestra en sus vías, sino al final, en «N para después», con «volver a táctica».
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timedelta
from pathlib import Path

from telar.servicios import ErrorDeServicio

#: el archivo, en el estado de la máquina: {llave: {direccion, version, hasta, cuando}}
ARCHIVO = "para-despues.json"
#: «mañana a primera hora»: a esta hora de la máquina que lo guarda
HORA = 6
#: cuánto se espera a otra máquina (segundos)
ESPERA = 10

_MAQUINA = re.compile(r"@([\w-]+)$")


def sin_maquina(direccion: str) -> str:
    """La dirección como la ve la máquina donde vive: sin `@maquina` al final."""
    return _MAQUINA.sub("", str(direccion or "").strip())


def llave(direccion: str, version: str) -> str:
    """Cómo se guarda: la dirección (sin máquina) y la versión que se vio. Otra versión es otra llave: vuelve."""
    return f"{sin_maquina(direccion)}|{version or ''}"


def hasta_manana(ahora: datetime | None = None) -> datetime:
    """Mañana a primera hora (`HORA`): la próxima vez que den las seis, con al menos una hora por delante (a la una de la
    madrugada es hoy a las seis; a las cinco y media, mañana)."""
    ahora = (ahora or datetime.now()).astimezone()
    hasta = ahora.replace(hour=HORA, minute=0, second=0, microsecond=0)
    while hasta <= ahora + timedelta(hours=1):
        hasta += timedelta(days=1)
    return hasta


def _ruta(config) -> Path:
    return Path(config.estado) / ARCHIVO


def _vigente(d, ahora: datetime) -> bool:
    if not isinstance(d, dict):
        return False
    try:
        return datetime.fromisoformat(str(d.get("hasta", ""))).astimezone() > ahora
    except ValueError:
        return False


def leer_local(config, ahora: datetime | None = None) -> dict:
    """Lo que está para después en esta máquina, sin lo vencido: {llave: {direccion, version, hasta, cuando}}. Sin carpeta
    de estado, nada."""
    if not getattr(config, "estado", None):
        return {}
    ahora = (ahora or datetime.now()).astimezone()
    try:
        datos = json.loads(_ruta(config).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return {k: v for k, v in datos.items() if _vigente(v, ahora)} if isinstance(datos, dict) else {}


def _cambiar(config, cambio, ahora: datetime) -> dict:
    """Leer, cambiar (`cambio` recibe el dict sin lo vencido) y escribir entero, con candado: la API y el nodo lo tocan a la
    vez. Lo vencido se va al escribir."""
    from telar import cambios
    from telar.estado import _candado
    from telar.pasadas import _escribir

    ruta = _ruta(config)
    with _candado(ruta.with_name(f".{ARCHIVO}.lock")):
        datos = leer_local(config, ahora)
        antes = dict(datos)
        cambio(datos)
        _escribir(ruta, datos)
    tocadas = cambios.tocadas(antes, datos)
    cambios.anotar_varios(config, "esperas", [((datos.get(k) or antes.get(k) or {}).get("direccion", ""), "despues") for k in tocadas])
    return datos


def poner_local(config, direccion: str, version: str, ahora: datetime | None = None) -> dict:
    """Dejar para después, aquí, la espera `direccion` en su versión `version`. Siempre `{"ok": …}`, con `hasta`."""
    d = sin_maquina(direccion)
    if not d or ":" not in d:
        return {"ok": False, "error": f"«{str(direccion)[:80]}» no es la dirección de algo que espera"}
    ahora = (ahora or datetime.now()).astimezone()
    hasta = hasta_manana(ahora).isoformat(timespec="seconds")
    entrada = {"direccion": d, "version": str(version or ""), "hasta": hasta, "cuando": ahora.isoformat(timespec="seconds")}
    _cambiar(config, lambda v: v.update({llave(d, version): entrada}), ahora)
    return {"ok": True, "hasta": hasta}


def quitar_local(config, direccion: str, ahora: datetime | None = None) -> dict:
    """Que vuelva a Táctica ya: se olvida la espera `direccion`, en todas sus versiones. `quitadas`: cuántas había."""
    d = sin_maquina(direccion)
    ahora = (ahora or datetime.now()).astimezone()
    quitadas = []

    def cambio(v: dict) -> None:
        for k in [k for k, x in v.items() if x.get("direccion") == d]:
            quitadas.append(v.pop(k))

    _cambiar(config, cambio, ahora)
    return {"ok": True, "quitadas": len(quitadas)}


def para_otra(config, pedido: dict) -> dict:
    """Lo que responde el nodo a `para-despues`, que pide la página de otra máquina: `leer` (lo de aquí), `poner` o
    `quitar` una espera de aquí."""
    que = str(pedido.get("accion") or "leer")
    if que == "leer":
        return {"ok": True, "despues": leer_local(config)}
    if que == "poner":
        return poner_local(config, str(pedido.get("direccion") or ""), str(pedido.get("version") or ""))
    if que == "quitar":
        return quitar_local(config, str(pedido.get("direccion") or ""))
    return {"ok": False, "error": f"no sé «{que[:20]}»: leer, poner o quitar"}


# ── en qué máquina ──────────────────────────────────────────────────────────

def _aqui(config) -> str:
    from telar import bus as mod_bus

    return mod_bus.maquina(config) if mod_bus.hay_bus(config) else ""


def de_tareas(ctx) -> str:
    """Dónde viven las tareas, si es otra máquina con bus; "" si aquí (o si no hay tareas)."""
    from telar.servicios import tipos as servicio

    declarado = next((t for t in getattr(ctx.config, "tipos", ()) if getattr(t, "clave", "") == "tarea"), None)
    return servicio._alla(ctx, declarado) if declarado is not None else ""


def donde(ctx, direccion: str, maquina: str = "") -> str:
    """La máquina donde vive una espera, si es otra; "" si aquí. Una tarea con su archivo, donde viven las tareas; lo
    demás, la que dice su dirección (`…@maquina`) o su `maquina`."""
    from telar import tareas_de_carpeta
    from telar.direcciones import de_archivo

    if de_archivo(sin_maquina(direccion)):
        # la que vive junto a lo suyo está en la copia de aquí (telar.tareas_de_carpeta), viva donde viva la carpeta única
        id = sin_maquina(direccion).partition(":")[2]
        return "" if tareas_de_carpeta.buscar(ctx.config, id) else de_tareas(ctx)
    m = _MAQUINA.search(str(direccion or ""))
    otra = m.group(1) if m else (maquina or "")
    return "" if not otra or otra == _aqui(ctx.config) else otra


def _por_bus(ctx, maquina: str, pedido: dict) -> dict:
    from telar import bus as mod_bus

    if not mod_bus.hay_bus(ctx.config):
        return {"ok": False, "error": f"vive en {maquina} y no hay bus"}
    try:
        r = mod_bus.pedir(ctx.config, maquina, "para-despues", pedido, espera=ESPERA)
    except Exception as e:  # noqa: BLE001 - se dice, no se cae
        return {"ok": False, "error": str(e)}
    if not isinstance(r, dict) or not r.get("ok"):
        return {"ok": False, "error": str((r or {}).get("error") or f"{maquina} no contestó")}
    return r


def leer(ctx, maquina: str = "") -> dict:
    """Lo que está para después en `maquina` ("" aquí). Si no se puede leer, ErrorDeServicio."""
    if not maquina:
        return leer_local(ctx.config)
    r = _por_bus(ctx, maquina, {"accion": "leer"})
    if not r.get("ok"):
        raise ErrorDeServicio(f"{maquina}: {r.get('error')}", 502)
    datos = r.get("despues")
    return datos if isinstance(datos, dict) else {}


def poner(ctx, direccion: str, version: str, maquina: str = "") -> dict:
    """«ahora no»: dejar para después la espera `direccion` como se vio (`version`), en la máquina donde vive."""
    m = donde(ctx, direccion, maquina)
    if not m:
        return {**poner_local(ctx.config, direccion, version), "desde": "aquí"}
    return {**_por_bus(ctx, m, {"accion": "poner", "direccion": sin_maquina(direccion), "version": version}), "desde": m}


def quitar(ctx, direccion: str, maquina: str = "") -> dict:
    """«volver a táctica»: que la espera `direccion` vuelva ya, en la máquina donde vive."""
    m = donde(ctx, direccion, maquina)
    if not m:
        return {**quitar_local(ctx.config, direccion), "desde": "aquí"}
    return {**_por_bus(ctx, m, {"accion": "quitar", "direccion": sin_maquina(direccion)}), "desde": m}


def marcar(ctx, esperas: list, leidas: dict | None = None) -> dict[str, str]:
    """Poner en cada espera hasta cuándo está para después (`despues`), si lo está en la versión que trae. `leidas`: lo ya
    leído de alguna máquina (máquina → lo suyo, o la excepción que dio). Lee lo de las demás que hagan falta; las que
    no se pudieron leer van en lo que devuelve (máquina → por qué), y lo suyo sale como si no estuviera para después."""
    leidas = dict(leidas or {})
    fallas: dict[str, str] = {}
    for e in esperas:
        m = donde(ctx, e.direccion, e.maquina)
        if m not in leidas:
            try:
                leidas[m] = leer(ctx, m)
            except Exception as ex:  # noqa: BLE001 - lo de esa máquina sale como si no
                leidas[m] = ex
        datos = leidas[m]
        if isinstance(datos, Exception):
            fallas[m or "aquí"] = str(datos)
            continue
        version = (e.campos or {}).get("version", "")
        d = datos.get(llave(e.direccion, version if isinstance(version, str) else str(version)))
        if isinstance(d, dict) and d.get("hasta"):
            e.despues = str(d["hasta"])
    return fallas
