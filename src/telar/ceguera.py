"""Cuando telar no ve a su multiplexor: el aviso de la franja de la página.

tmux puede seguir vivo, con todas sus ventanas, y no dejarse ver: la limpieza de /tmp se lleva su socket
(telar.mux.tmux, «vivo, muerto o no lo veo»). telar se lo pide de vuelta solo (SIGUSR1); si no alcanza, no crea ni
borra nada mientras no lo vea (`telar.mux.base.Ciego`), y eso hay que decírselo a la persona: si no, telar parece
callado sin razón. El nodo lo anota aquí en cada vuelta en que no lo ve, y lo da por visto de nuevo en la primera en
que sí.

Es un archivo de aviso como los de `[avisos.<clave>]` (telar.avisos), que telar escribe sin que nadie lo declare:
`<estado>/avisos/tmux.json`, con su informe al lado (`tmux.md`). Dice `mal` mientras no lo ve, con una línea
(«tmux · no veo laptop desde las 08:42») y un id que no cambia mientras sea la misma vez (`tmux-ciego-<desde>`), para
que la persona lo pueda esconder; y `ok` cuando lo vuelve a ver, que lo saca de la franja y olvida lo visto. La página
de las otras máquinas también lo muestra: lo pide al nodo de esta por el bus (`avisos-archivo`, `propios`).

    from telar import ceguera
    ceguera.anotar(config, "no veo tmux: …", "laptop")   # "" si ya se sabía; si no, la línea nueva
    ceguera.vuelve(config)                                # desde cuándo no lo veía, o "" si lo veía
"""

from __future__ import annotations

import json
import os
import tempfile
from datetime import datetime
from pathlib import Path

#: la clave del aviso (la de `[avisos.<clave>]`, aunque no se declare)
CLAVE = "tmux"
#: el prefijo del id del problema: con la hora en que dejó de verlo, que no cambia mientras sea la misma vez
PROBLEMA = "tmux-ciego-"
#: cada cuánto se reescribe el archivo mientras no se ve (segundos): el aviso más viejo que una hora no se dice
#: (telar.avisos.VIEJO)
REFRESCO = 5 * 60

MESES = ("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")


def aviso_archivo(config) -> Path:
    """El archivo de aviso (telar.avisos lo lee sin que se declare)."""
    return Path(config.estado) / "avisos" / "tmux.json"


def _escribir(ruta: Path, texto: str) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=ruta.parent, prefix=f".{ruta.name}.")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(texto)
        os.replace(tmp, ruta)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _leer(config) -> dict:
    try:
        datos = json.loads(aviso_archivo(config).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return datos if isinstance(datos, dict) else {}


def desde(config) -> str:
    """Desde cuándo no se ve (ISO, la hora local), según el archivo; "" si se ve (o nunca se dejó de ver)."""
    datos = _leer(config)
    if datos.get("nivel") != "mal":
        return ""
    for p in datos.get("problemas") or []:
        if isinstance(p, str) and p.startswith(PROBLEMA):
            return p[len(PROBLEMA):]
    return ""


def cuando(iso: str, ahora: datetime | None = None) -> str:
    """«las 08:42» si es de hoy; «el 4-dic a las 08:42» si no."""
    try:
        d = datetime.fromisoformat(iso)
    except ValueError:
        return iso
    ahora = ahora or datetime.now()
    if d.date() == ahora.date():
        return f"las {d:%H:%M}"
    return f"el {d.day}-{MESES[d.month - 1]} a las {d:%H:%M}"


def linea(maquina: str, desde_iso: str, ahora: datetime | None = None) -> str:
    """La línea de la franja: «tmux · no veo laptop desde las 08:42»."""
    quien = maquina or "su servidor"
    return f"tmux · no veo {quien} desde {cuando(desde_iso, ahora)}"


def anotar(config, porque: str, maquina: str = "", ahora: datetime | None = None) -> str:
    """No se ve: el aviso dice `mal`, con su línea, su informe y el id de esta vez (que empezó ahora, o cuando dice el
    archivo si ya decía `mal`). Se reescribe si empieza ahora, si cambió el porqué o cada REFRESCO. Devuelve la línea si
    empezó ahora; "" si ya se sabía."""
    ahora = ahora or datetime.now()
    previo = _leer(config)
    empezo = desde(config)
    nuevo = not empezo
    empezo = empezo or ahora.isoformat(timespec="seconds")
    try:
        escrito = datetime.fromisoformat(str(previo.get("fecha") or "")).timestamp()
    except ValueError:
        escrito = 0.0
    porque = " ".join(str(porque or "").split())[:1000]
    if not nuevo and previo.get("porque") == porque and ahora.timestamp() - escrito < REFRESCO:
        return ""
    ruta = aviso_archivo(config)
    informe = ruta.with_name("tmux.md")
    _escribir(informe, "\n".join([
        "# telar no ve a tmux",
        "",
        f"Desde {cuando(empezo, ahora)}{f', en {maquina}' if maquina else ''}. Lo último que dijo:",
        "",
        f"> {porque or 'no contestó'}",
        "",
        "tmux sigue corriendo, con sus ventanas, pero telar no puede hablarle: casi siempre es que la limpieza de `/tmp` "
        "se llevó el archivo de su socket. Cuando encuentra a su servidor, telar le pide que lo rehaga (`kill -USR1`); "
        "lo de arriba dice por qué esta vez no alcanzó.",
        "",
        "Mientras no lo vea, telar no crea ni borra nada: no abre hilos (sería un segundo tmux que deja aislados a los "
        "de ahora), no olvida cuáles duermen y no avisa a las otras máquinas que algún hilo murió. Los hilos siguen "
        "trabajando en sus ventanas; lo que falta es verlos desde telar.",
        "",
        "Qué hacer: `ps -axo pid,args | grep tmux` muestra el servidor; `kill -USR1 <pid>` le pide el socket de "
        "vuelta, y `tmux ls` dice si volvió. Este aviso se va solo en cuanto telar lo vuelve a ver.",
        "",
    ]))
    _escribir(ruta, json.dumps({
        "nivel": "mal", "linea": linea(maquina, empezo, ahora), "fecha": ahora.isoformat(timespec="seconds"),
        "informe": str(informe), "problemas": [PROBLEMA + empezo], "porque": porque,
    }, ensure_ascii=False))
    return linea(maquina, empezo, ahora) if nuevo else ""


def vuelve(config, ahora: datetime | None = None) -> str:
    """Se ve de nuevo: el aviso dice `ok` (sale de la franja, y lo visto se olvida). Devuelve desde cuándo no se veía
    (ISO), o "" si el archivo no decía `mal` (y entonces no se toca)."""
    empezo = desde(config)
    if not empezo:
        return ""
    ahora = ahora or datetime.now()
    _escribir(aviso_archivo(config), json.dumps({"nivel": "ok", "linea": "", "fecha": ahora.isoformat(timespec="seconds"),
                                                 "problemas": []}))
    return empezo
