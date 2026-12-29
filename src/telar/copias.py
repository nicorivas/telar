"""La copia de la conversación de un hilo de proyecto, para retomarlo aunque su agente ya la haya borrado.

Claude Code borra las conversaciones que nadie toca en 30 días (`cleanupPeriodDays`, de fábrica). Un hilo archivado que
nadie abre en un mes se quedaba sin la suya: retomarlo abría una nueva. Por eso, cuando se archiva un hilo que puede ser
el de su unidad (telar.hilo_unidad), a mano o solo (telar.archivar), telar guarda aquí una copia comprimida de cada una
de sus conversaciones que siga en disco, y la devuelve a su lugar al retomarlo si ya no está.

    <estado>/conversaciones/<id>.tar.gz    la conversación y lo que vive junto a ella (resultados guardados, subagentes),
                                           con la ruta que tiene desde la carpeta de conversaciones del agente
    <estado>/conversaciones/<id>.json      cuándo se guardó, de qué hilo, cuánto pesa, y el largo de cada archivo

Dónde guarda cada agente lo suyo lo dice su adaptador (`carpeta_conversaciones`, `archivos_de`): uno que no lo dice no
tiene copia. Van con el id de la conversación y no con el nombre del hilo: renombrarlo no las pierde.

**A diferencia de casi todo el estado, no se rehacen**: pasados los 30 días son lo único que queda de esa conversación.
telar no las borra nunca; al volver a archivar el hilo, la copia nueva reemplaza a la vieja. Solo las lee la cuenta de la
persona (la carpeta es 0700 y los archivos, 0600), como las de Claude Code.

    copias.guardar(config, agente, sid, hilo="Faro")   # {bytes, comprimida, …}, o None si no está en disco
    copias.del_hilo(config, est, "Faro")               # las de todas sus conversaciones
    copias.devolver(config, agente, sid)               # la ruta del archivo devuelto a su lugar, o None
"""

from __future__ import annotations

import contextlib
import json
import os
import re
import shutil
import tarfile
import tempfile
import uuid
import zlib
from datetime import datetime
from pathlib import Path, PurePosixPath

#: un id que sirve de nombre de archivo
SID = re.compile(r"^[0-9A-Za-z_-]{1,64}$")
#: cuánto se comprime (1 a 9): con más que esto se tarda el doble y se gana un 1 o 2 %
NIVEL = 6
#: lo que falla al leer una copia cortada o dañada
DANADA = (OSError, tarfile.TarError, EOFError, zlib.error, ValueError)


class ErrorDeCopia(OSError):
    """No se pudo guardar. El mensaje es para la persona."""


def carpeta(config) -> Path:
    return Path(config.estado) / "conversaciones"


def ruta(config, sid: str) -> Path:
    return carpeta(config) / f"{sid}.tar.gz"


def hay(config, sid: str) -> bool:
    """Si hay una copia de esa conversación en esta máquina."""
    if not SID.match(sid or "") or not getattr(config, "estado", None):
        return False
    try:
        return ruta(config, sid).is_file()
    except OSError:
        return False


def ficha(config, sid: str) -> dict:
    """Lo anotado al guardarla: {hilo, guardada, bytes, comprimida, archivos: {ruta: largo}}; {} si no hay."""
    if not SID.match(sid or ""):
        return {}
    try:
        d = json.loads((carpeta(config) / f"{sid}.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return d if isinstance(d, dict) else {}


def _archivos(agente, sid: str) -> list[tuple[str, Path, int]]:
    """Los archivos de la conversación que están en disco: (ruta desde la carpeta de conversaciones del agente, ruta aquí,
    largo), la conversación primero. [] si no está, o si el agente no dice dónde guarda las suyas."""
    base = getattr(agente, "carpeta_conversaciones", lambda: None)()
    if base is None or not SID.match(sid or ""):
        return []
    salida = []
    for p in agente.archivos_de(sid):
        try:
            salida.append((p.relative_to(base).as_posix(), p, p.stat().st_size))
        except (OSError, ValueError):
            if not salida:
                return []  # sin la conversación misma, nada
    return salida


def al_dia(config, agente, sid: str) -> bool:
    """Si la copia tiene todo lo que hay en disco. Se comparan los largos y no las fechas: a una conversación solo se le
    agregan líneas (telar.replica), y Claude Code le toca la fecha cada tanto sin escribir nada."""
    if not hay(config, sid):
        return False
    guardados = ficha(config, sid).get("archivos")
    return isinstance(guardados, dict) and all(guardados.get(rel) == largo for rel, _, largo in _archivos(agente, sid))


def guardar(config, agente, sid: str, *, hilo: str = "") -> dict | None:
    """Guarda la copia de esa conversación y devuelve su ficha; None si no está en disco (la copia de antes, si hay, se
    queda). Si la que hay está al día, no la vuelve a escribir. Se relee entera antes de darla por buena: más tarde será
    lo único que quede. ErrorDeCopia si no se pudo."""
    archivos = _archivos(agente, sid)
    if not archivos:
        return None
    if al_dia(config, agente, sid):
        return ficha(config, sid)
    destino = ruta(config, sid)
    temporal = destino.with_name(f".{sid}-{uuid.uuid4().hex[:8]}.tmp")
    try:
        destino.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        with open(os.open(temporal, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as f:
            with tarfile.open(fileobj=f, mode="w:gz", compresslevel=NIVEL) as tar:
                for rel, p, largo in archivos:
                    entrada = tarfile.TarInfo(rel)
                    # lo que se escriba mientras se copia queda afuera: el largo es el de cuando se miró
                    entrada.size, entrada.mtime, entrada.mode = largo, int(p.stat().st_mtime), 0o600
                    with open(p, "rb") as origen:
                        tar.addfile(entrada, origen)
            f.flush()
            os.fsync(f.fileno())
        leidos = _leer_entera(temporal)
        if leidos != {rel: largo for rel, _, largo in archivos}:
            raise ErrorDeCopia("al releerla no trae lo mismo")
        datos = {"hilo": hilo, "guardada": datetime.now().isoformat(timespec="seconds"),
                 "bytes": sum(largo for _, _, largo in archivos), "comprimida": temporal.stat().st_size, "archivos": leidos}
        os.replace(temporal, destino)
        _escribir(destino.with_name(f"{sid}.json"), json.dumps(datos, ensure_ascii=False))
    except DANADA as e:
        raise ErrorDeCopia(f"no pude guardar la copia de la conversación {sid[:8]}: {e}") from e
    finally:
        with contextlib.suppress(OSError):
            temporal.unlink(missing_ok=True)
    return datos


def _leer_entera(copia: Path) -> dict[str, int]:
    """{ruta: largo} de lo que trae la copia, leyendo cada byte (gzip lleva su propia suma)."""
    salida = {}
    with tarfile.open(copia, "r:gz") as tar:
        for m in tar:
            f = tar.extractfile(m)
            largo = 0
            while f is not None and (b := f.read(1 << 20)):
                largo += len(b)
            salida[m.name] = largo
    return salida


def _escribir(destino: Path, texto: str) -> None:
    temporal = destino.with_name(f".{destino.name}-{uuid.uuid4().hex[:8]}.tmp")
    try:
        with open(os.open(temporal, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as f:
            f.write(texto)
        os.replace(temporal, destino)
    finally:
        temporal.unlink(missing_ok=True)


def del_agente(config):
    """El adaptador del agente configurado, o None si no hay."""
    from telar import agente as mod_agente

    nombre = getattr(getattr(config, "agente", None), "nombre", "")
    if not nombre:
        return None
    try:
        return mod_agente.obtener(nombre, config)
    except Exception:  # noqa: BLE001 - sin agente no hay conversaciones que guardar
        return None


def del_hilo(config, est, hilo: str) -> list[dict]:
    """Guarda las conversaciones del hilo que siguen en disco (la de ahora y las anteriores anotadas). Devuelve la ficha
    de cada una. ErrorDeCopia si alguna no se pudo."""
    agente = del_agente(config)
    if agente is None:
        return []
    return [d for sid in est.sesiones().get(hilo, ()) if (d := guardar(config, agente, sid, hilo=hilo)) is not None]


def falta(config, agente, sesiones) -> str:
    """Por qué el hilo de esas conversaciones no se podría retomar entero desde sus copias; "" si todas las que siguen en
    disco están guardadas y al día, y hay al menos una."""
    guardadas = 0
    for sid in sesiones:
        if _archivos(agente, sid):
            if not al_dia(config, agente, sid):
                return f"su conversación {sid[:8]} no tiene una copia al día"
            guardadas += 1
        elif hay(config, sid):
            guardadas += 1
    return "" if guardadas else "no hay copia de su conversación"


def _segura(nombre: str, base: Path) -> Path | None:
    """Dónde va un archivo de la copia; None si se saldría de la carpeta de conversaciones."""
    p = PurePosixPath(nombre)
    if p.is_absolute() or not p.parts or any(x in ("", ".", "..") for x in p.parts):
        return None
    return base.joinpath(*p.parts)


def devolver(config, agente, sid: str) -> Path | None:
    """Devuelve la conversación a donde su agente la busca, desde su copia, y dice su ruta. None si no hay copia, si no se
    dejó leer o si el agente no dice dónde guarda las suyas. No pisa nada de lo que haya.

    Queda con la fecha de ahora, no con la que tenía: Claude Code borra por la fecha, y con la vieja se la llevaría al
    arrancar, justo cuando se la retoma. Primero se saca todo aparte y la conversación entra al final: si algo falla a la
    mitad, no queda una a medias que parezca entera."""
    base = getattr(agente, "carpeta_conversaciones", lambda: None)()
    if base is None or not hay(config, sid):
        return None
    listos: list[tuple[Path, Path]] = []
    try:
        with tarfile.open(ruta(config, sid), "r:gz") as tar:
            for m in tar:
                destino = _segura(m.name, base)
                if not m.isfile() or destino is None or destino.exists():
                    continue
                destino.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                temporal = destino.with_name(f".telar-{uuid.uuid4().hex[:8]}.tmp")
                listos.append((temporal, destino))
                with open(os.open(temporal, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as f:
                    shutil.copyfileobj(tar.extractfile(m), f, 1 << 20)
        for temporal, destino in reversed(listos):  # la conversación es la primera de la copia: aquí, la última
            os.replace(temporal, destino)
    except DANADA:
        return None
    finally:
        for temporal, _ in listos:
            with contextlib.suppress(OSError):
                temporal.unlink(missing_ok=True)
    return agente.archivo_de(sid)


@contextlib.contextmanager
def abierta(config, sid: str):
    """La conversación de la copia (su archivo principal) en un archivo temporal, para leerla sin devolverla a su lugar.
    Levanta uno de DANADA si no se puede."""
    with tempfile.TemporaryDirectory(prefix="telar-copia-") as tmp:
        with tarfile.open(ruta(config, sid), "r:gz") as tar:
            m = tar.next()
            f = tar.extractfile(m) if m is not None else None
            if f is None:
                raise ValueError("la copia está vacía")
            archivo = Path(tmp) / "conversacion"
            with open(archivo, "wb") as salida:
                shutil.copyfileobj(f, salida, 1 << 20)
        yield archivo
