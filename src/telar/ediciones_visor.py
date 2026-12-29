"""Lo que pasa después de que la persona guarda un .md en el visor (telar.servicios.archivos: el archivo entero o un
fragmento): queda en un commit de ese archivo solo, y el hilo dueño del documento se entera, para no deshacerlo.

**El commit** (`guardado`): «visor: <ruta en el repositorio>: editado por la persona», al tiro y en otro hilo del proceso, con
la subida de los demás commits de la página (telar.campos, `commit_de`: el de la raíz se sube; en un repositorio de
`[al_dia] traer`, la vuelta que junta y sube). Si el archivo ya tenía cambios sin commitear que no son de aquí (un agente a
medio trabajo), no se commitea: mezclaría los dos en un commit que dice que es de la persona. Se guarda igual, y se dice.

**El dueño** (`dueno`), el primero que haya de estos tres; si no hay ninguno, no se avisa a nadie:

    1. el último hilo que commiteó ese archivo con `telar commit` (`hilo` en <estado>/commits.log): el que lo escribió
    2. el agente residente en cuya carpeta está
    3. el hilo de la unidad (el proyecto) que lo contiene, que es a quien se le habla de ella (telar.hilo_unidad)

No cuentan los archivados ni los efímeros: hicieron su encargo y se fueron. **El aviso** es un mensaje de modo `aviso` (no
despierta a nadie: lo lee cuando le toque) con el diff de lo que cambió la persona, y solo eso. Lo guardado seguido se junta:
sale uno por archivo, a los `ESPERA` segundos sin guardar otra vez, o a los `TOPE` del primero.

En otra máquina, todo esto pasa allá: su nodo escribe, commitea y avisa.
"""

from __future__ import annotations

import atexit
import difflib
import hashlib
import subprocess
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path

__all__ = ["avisar_ya", "dueno", "guardado"]

ESPERA = 30.0
TOPE = 180.0
#: cuánto del diff va en el aviso, en líneas y en caracteres
LINEAS = 80
LARGO = 6000


# ── el commit ──────────────────────────────────────────────────────────────────────────────────────────────────────

#: archivo → el sha256 de lo último que se escribió aquí y se mandó a commitear: puede no estar todavía en HEAD
_nuestros: dict[str, str] = {}


def _huella(datos: bytes) -> str:
    return hashlib.sha256(datos).hexdigest()


def _de_otro(repo: Path, relativa: str, archivo: Path, antes: bytes) -> bool:
    """Si `antes`, lo que decía el archivo al guardar, tenía cambios sin commitear que no se hicieron aquí."""
    from telar import campos

    if _nuestros.get(str(archivo)) == _huella(antes) or str(archivo) in campos.esperando():
        return False
    # por los filtros de git (`core.autocrlf`): se compara lo que git guardaría
    r = subprocess.run(["git", "-C", str(repo), "hash-object", "--stdin", "--path", relativa], input=antes,
                       capture_output=True, timeout=10)
    h = subprocess.run(["git", "-C", str(repo), "rev-parse", "--verify", "-q", f"HEAD:{relativa}"], capture_output=True, timeout=10)
    return h.returncode != 0 or r.stdout.strip() != h.stdout.strip()


def guardado(ctx, archivo: Path, antes: bytes, nuevo: bytes) -> str:
    """Lo que sigue a guardar `archivo` (ya escrito): su commit, y el aviso a su dueño. Devuelve lo que la persona tiene que
    saber del commit, o "" si va como siempre. Nunca lanza: lo guardado, guardado está."""
    if antes == nuevo:
        return ""
    try:
        _juntar(ctx, archivo, antes, nuevo)
    except Exception:  # noqa: BLE001 - un aviso que no sale no tumba un guardado
        pass
    try:
        return _commitear(ctx.config, archivo, antes, nuevo)
    except Exception as e:  # noqa: BLE001
        return f"guardado, sin commitear: {type(e).__name__}: {e}"


def _commitear(config, archivo: Path, antes: bytes, nuevo: bytes) -> str:
    from telar import campos, git

    repo = git.repositorio(archivo)
    if repo is None:
        return "guardado, sin commit: no está en un repositorio de git"
    if git.ignorado(repo, archivo):
        return "guardado, sin commit: git ignora este archivo"
    relativa = archivo.resolve().relative_to(repo.resolve()).as_posix()
    if _de_otro(repo, relativa, archivo, antes):
        _nuestros.pop(str(archivo), None)
        return "guardado, sin commitear: el archivo ya tenía cambios sin commitear de otro, y no los mezclo con los tuyos"
    _nuestros[str(archivo)] = _huella(nuevo)
    campos.commit_de(config, archivo, antes.decode("utf-8", "replace"), nuevo.decode("utf-8", "replace"),
                     lambda _: f"visor: {relativa}: editado por la persona", espera=0)
    return ""


# ── el dueño ───────────────────────────────────────────────────────────────────────────────────────────────────────


def _ultimo_que_lo_commiteo(config, archivo: Path) -> str:
    """El último hilo que commiteó ese archivo con `telar commit`; "" si no se sabe."""
    from telar import git

    real = archivo.resolve()
    for d in reversed(git._registro(Path(config.estado), '"hilo"')):
        if not d.get("hilo") or d.get("automatico") or not d.get("commit"):
            continue
        if any((Path(d["repo"]) / r).resolve() == real for r in d["rutas"] if isinstance(r, str)):
            return str(d["hilo"])
    return ""


def dueno(ctx, archivo: Path) -> tuple[str, str]:
    """(para quién, por qué) es el aviso de que la persona editó `archivo`; ("", "") si no hay un dueño claro."""
    from telar import agentes, efimeros, hilo_proyecto, hilo_unidad
    from telar import estado as mod_estado
    from telar.ordenes import _comun

    est = mod_estado.abrir(ctx.config)
    tel = _comun.tejer(ctx, con_ficha=False)
    if ultimo := _ultimo_que_lo_commiteo(ctx.config, archivo):
        ultimo = est.nombre_actual(ultimo)
        pasajeros = efimeros.todos(est)
        if any(h.nombre == ultimo and not h.archivado and not efimeros.es(pasajeros.get(ultimo)) for h in tel.hilos):
            return f"hilo:{ultimo}", "eres el último hilo que commiteó este archivo"
    real = archivo.resolve()
    for a in agentes.descubrir(ctx.config):
        if a.residente and a.carpeta.resolve() in real.parents:
            return a.nombre, "está en tu carpeta"
    if unidad := hilo_proyecto.de_ruta(ctx, est)(archivo):
        suyo = hilo_unidad.elegir(ctx, tel, unidad)
        if suyo is not None:
            return f"hilo:{suyo.hilo}" + (f"@{suyo.maquina}" if suyo.maquina else ""), f"eres el hilo de {unidad}"
    return "", ""


# ── el aviso ───────────────────────────────────────────────────────────────────────────────────────────────────────


@dataclass
class _Tanda:
    """Lo que la persona guardó seguido en un archivo: cada par (antes, después), sin lo que otro cambió entre medio."""

    ctx: object
    archivo: Path
    pares: list[tuple[str, str]] = field(default_factory=list)
    empezo: float = field(default_factory=time.monotonic)
    reloj: threading.Timer | None = None


_tandas: dict[str, _Tanda] = {}
_candado = threading.Lock()
_al_salir = False


def _juntar(ctx, archivo: Path, antes: bytes, nuevo: bytes) -> None:
    global _al_salir
    a, b = antes.decode("utf-8", "replace"), nuevo.decode("utf-8", "replace")
    with _candado:
        t = _tandas.setdefault(str(archivo), _Tanda(ctx, archivo))
        if t.pares and t.pares[-1][1] == a:
            t.pares[-1] = (t.pares[-1][0], b)
        else:
            t.pares.append((a, b))
        if t.reloj is not None:
            t.reloj.cancel()
        t.reloj = threading.Timer(max(0.0, min(ESPERA, t.empezo + TOPE - time.monotonic())), _cumplir, (str(archivo), t))
        t.reloj.daemon = True
        t.reloj.start()
        if not _al_salir:
            atexit.register(avisar_ya)
            _al_salir = True


def _cumplir(clave: str, t: _Tanda) -> None:
    with _candado:
        if _tandas.get(clave) is not t:
            return
        _tandas.pop(clave)
    _avisar(t)


def avisar_ya() -> None:
    """Los avisos que esperan, ahora: al salir el proceso, y en las pruebas."""
    with _candado:
        lista = list(_tandas.values())
        _tandas.clear()
    for t in lista:
        if t.reloj is not None:
            t.reloj.cancel()
        _avisar(t)


def _diff(pares: list[tuple[str, str]]) -> str:
    lineas: list[str] = []
    for a, b in pares:
        lineas += list(difflib.unified_diff(a.splitlines(), b.splitlines(), lineterm="", n=1))[2:]
    texto = "\n".join(lineas[:LINEAS])[:LARGO]
    return texto + ("\n… (sigue: míralo en el archivo)" if texto != "\n".join(lineas) else "")


def _texto(config, archivo: Path, diff: str, porque: str) -> str:
    try:
        ruta = archivo.resolve().relative_to(Path(config.raiz).expanduser().resolve()).as_posix()
    except ValueError:
        ruta = str(archivo)
    # el cerco, más largo que cualquiera que traiga el diff
    cerco = "`" * max(3, 1 + max((len(l) - len(l.lstrip("`")) for l in (x[1:].lstrip() for x in diff.splitlines())), default=0))
    return (f"Tu persona editó {ruta} en el visor. Es su versión: no la deshagas ni la reescribas, y vuelve a leer el archivo "
            "antes de cambiarlo. Si el cambio dice algo de cómo quiere que escribas, tómalo en cuenta desde ahora. No hay que "
            f"contestar.\n\n{cerco}diff\n{diff}\n{cerco}\n\n(Te llega porque {porque}.)")


def _avisar(t: _Tanda) -> None:
    """Manda el aviso, si hay a quién. Sin bus, sin dueño o si lo editado volvió a como estaba, nada."""
    from telar import bus
    from telar.servicios import mensajes

    pares = [(a, b) for a, b in t.pares if a != b]
    try:
        if not pares or not bus.hay_bus(t.ctx.config):
            return
        para, porque = dueno(t.ctx, t.archivo)
        if para:
            mensajes.enviar(t.ctx, para, _texto(t.ctx.config, t.archivo, _diff(pares), porque), de="telar", modo="aviso")
    except Exception:  # noqa: BLE001 - corre en un reloj, sin nadie que lo escuche: lo editado ya está guardado
        pass
