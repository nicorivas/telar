"""Lo que toda prueba necesita antes de importar telar.

Tres cosas: que `src/` esté en el camino aunque nadie haya instalado el paquete
(para poder correr las pruebas en un clon recién bajado), que las variables
`TELAR_*` del que corre las pruebas no se cuelen adentro — una configuración
heredada del entorno es la forma más silenciosa de que una prueba mienta —, y que
ninguna prueba alcance lo vivo de quien las corre (`aislar_sesion`, abajo).
"""

from __future__ import annotations

import atexit
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
EJEMPLO = RAIZ / "ejemplo"

if str(RAIZ / "src") not in sys.path:
    sys.path.insert(0, str(RAIZ / "src"))


# ── La red de seguridad de la sesión ──────────────────────────────────────────────────────────────────────────────
#
# Cada hilo corre las pruebas desde su panel, con el entorno de su sesión: `TMUX` y `TMUX_PANE` (el servidor de tmux
# de la persona y el panel del hilo), `TELAR_HILO` (el hilo), y la configuración y el estado de telar de la persona
# en su lugar de siempre. Una prueba que se olvide de aislarse los alcanza: un `tmux kill-server` sin `-S` sigue a
# `TMUX` antes que a `TMUX_TMPDIR` y mató el tmux de la persona con todos sus hilos; un pytest de una copia vieja,
# corrido con `TELAR_HILO` de un hijo, le cerró la ventana y telar lo archivó (18-nov-2026). Por eso, antes de que se
# importe una sola prueba, el proceso de las pruebas pierde esas marcas y todo lo que telar lee del entorno apunta a
# una carpeta temporal de la sesión, que se borra al salir. Corre al importar este módulo: desde `conftest.py` con
# pytest, y desde la primera prueba que lo importe con `unittest`. Cada prueba sigue aislándose sola (un `TMUX_TMPDIR`
# propio, `Prueba`); esto es lo que queda debajo para la que no lo haga.

#: Las que apuntan a lo vivo de quien corre las pruebas y se quitan, además de las `TELAR_*`, de otro multiplexor
#: (`ZELLIJ_*`) y de la sesión de Claude Code que las lanzó (`telar.entorno`): su servidor de tmux y su panel, la
#: configuración de su Claude Code, y dónde guarda su historia y su configuración la shell que abre un panel de prueba.
VIVAS = ("TMUX", "TMUX_PANE", "CLAUDE_CONFIG_DIR", "HISTFILE", "ZDOTDIR", "GIT_CONFIG_GLOBAL")

#: Las `TELAR_*` que no son de la persona sino de las pruebas: dicen cuáles corren (y se leen al importar). Pasan.
DE_LAS_PRUEBAS = ("TELAR_NATS_SERVER",)

#: Dónde telar busca la configuración, el estado, los módulos instalados y lo cacheado de la persona si nadie dice otra
#: cosa (`~/.config/telar`, `~/.local/state/telar`, `~/.local/share/telar`, `~/.cache/telar`): en la sesión, carpetas
#: temporales suyas. Y el hogar entero (`HOME`): lo que va a `~` sin pasar por estas (la historia de la shell de un
#: panel de prueba, `~/.claude`) tampoco llega al de la persona.
XDG = {"XDG_CONFIG_HOME": "config", "XDG_STATE_HOME": "estado", "XDG_DATA_HOME": "datos", "XDG_CACHE_HOME": "cache"}

#: La carpeta temporal de esta sesión de pruebas (la pone `aislar_sesion`). Con pytest-xdist, cada proceso que corre
#: pruebas tiene la suya dentro de la del que los reparte (`gw0`, `gw1`…): su estado, su hogar y su tmux, aparte.
SESION: Path | None = None
PREFIJO = "telar-pruebas-"

#: Dónde queda dicha esa carpeta, para lo que viene después en el mismo proceso (este archivo importado con otro nombre,
#: `pruebas.comun`) o en uno que una prueba lance: la misma sesión, no otra. No empieza con `TELAR_`: `Prueba` las saca.
MARCA = "PRUEBAS_TELAR_SESION"

#: El hilo de telar desde el que se corrieron las pruebas, antes de sacarlo del entorno: solo para decir quién tiene
#: un turno (`turno`).
HILO_DE_AFUERA = ""


def _sesion_heredada() -> Path | None:
    """La sesión que dejó dicha quien lanzó este proceso, si es una de estas (y no una ruta cualquiera)."""
    valor = os.environ.get(MARCA, "")
    p = Path(valor)
    if valor and p.is_dir() and (p.name.startswith(PREFIJO) or p.parent.name.startswith(PREFIJO)):
        return p.resolve()
    return None


def aislar_sesion() -> Path:
    """Saca del entorno de este proceso lo que apunta a lo vivo de quien corre las pruebas, y deja el hogar, la
    configuración, el estado y el servidor de tmux en una carpeta temporal de la sesión. Devuelve esa carpeta. La crea
    la primera vez y, al salir, mata los servidores de tmux que alguna prueba haya levantado ahí (con `-S`: los suyos y
    ningún otro) y la borra; lo que viene después (otro nombre del módulo, un proceso hijo) usa la misma, y cada
    proceso de pytest-xdist, una suya adentro."""
    global SESION, HILO_DE_AFUERA
    if SESION is not None:
        return SESION
    heredada = _sesion_heredada()
    trabajador = os.environ.get("PYTEST_XDIST_WORKER", "")
    HILO_DE_AFUERA = os.environ.get("TELAR_HILO", "")
    gitconfig = _identidad_git() if heredada is None else ""  # antes de tocar nada: se lee donde la persona la tenga
    for clave in [*VIVAS, *(k for k in os.environ if k.startswith("TELAR_") and k not in DE_LAS_PRUEBAS)]:
        os.environ.pop(clave, None)
    if heredada is None:
        SESION = Path(tempfile.mkdtemp(prefix=PREFIJO)).resolve()
        atexit.register(_cerrar_sesion, SESION)
    elif trabajador and heredada.name.startswith(PREFIJO):
        SESION = heredada / trabajador  # el que reparte la borra al terminar, con su tmux
        SESION.mkdir(exist_ok=True)
        if (heredada / "casa" / ".gitconfig").is_file():
            gitconfig = (heredada / "casa" / ".gitconfig").read_text(encoding="utf-8")
    else:
        SESION = heredada
    for variable, carpeta in XDG.items():
        (SESION / carpeta).mkdir(exist_ok=True)
        os.environ[variable] = str(SESION / carpeta)
    (SESION / "tmux").mkdir(mode=0o700, exist_ok=True)
    os.environ["TMUX_TMPDIR"] = str(SESION / "tmux")
    casa = SESION / "casa"
    casa.mkdir(exist_ok=True)
    if gitconfig:
        (casa / ".gitconfig").write_text(gitconfig, encoding="utf-8")
    os.environ["HOME"] = str(casa)
    os.environ[MARCA] = str(SESION)
    # Lo que hacen las pruebas lo hace la persona, salvo la que diga otra cosa: sin terminal (pytest, el CI), telar lo tomaría
    # por un agente y le exigiría la razón de cada cierre (telar.cambios.es_persona)
    os.environ["TELAR_CAMBIO_QUIEN"] = "persona"
    # Las de la sesión de Claude Code y de otro multiplexor, con la lista de telar (que es la que se mantiene al día).
    # Se importa después de lo de arriba: nada de telar alcanza a leer el entorno de la persona.
    from telar import entorno
    for clave in [k for k in os.environ if k in entorno.QUITAR or entorno.ID_DE_SESION.fullmatch(k)]:
        del os.environ[clave]
    aislar_maquina()
    aislar_servicios()
    return SESION


def maquina() -> Path:
    """Dónde la sesión pone lo que telar lee de la máquina fuera del hogar (`/etc/telar`, `/run/telar`,
    `/opt/telar-puerta`, `/var/spool/telar-alojar`): una carpeta que no existe. Lo que la prueba quiera tener ahí lo
    crea ella, o parcha encima."""
    return (SESION or aislar_sesion()) / "maquina"


def aislar_maquina() -> None:
    """Lo de la máquina que telar lee por una ruta fija, apuntado a `maquina()`: en el servidor existen (la puerta en
    `/etc/telar/puerta.toml`, los alojados, las personas) y las pruebas que suponían una máquina sin puerta fallaban
    allá y no en el laptop (39, el 26-nov-2026). Así corren igual en las dos."""
    from telar import persona, puerta

    m = maquina()
    puerta.CONFIG = m / "etc" / "puerta.toml"
    puerta.INSTALADA = m / "opt" / "telar-puerta"
    puerta.ALOJADOS = m / "etc" / "alojados.d"
    puerta.SOCKETS = m / "run"
    persona.DIRECTORIO = m / "etc" / "personas.d"


#: Los programas que cambian o consultan servicios, el reloj o la sesión de la máquina. Ninguna prueba los corre de
#: verdad: la que llega a uno lleva su doble (un parche de quien lo llama, o uno suyo antes en el `PATH`).
REALES = ("systemctl", "systemd-run", "loginctl", "launchctl", "crontab")


def aislar_servicios() -> None:
    """Que ninguna prueba alcance los servicios de la máquina. La suite corre en el servidor con la cuenta que tiene
    ahí el bus y telar serve: el `systemctl --user reload telar-bus` de cambiar un rol, sin doble en 79 pruebas,
    recargó el bus de verdad en cada corrida y cortó los mensajes de todos los hilos (16-dic-2026). Son tres capas; lo
    que cae en las dos primeras queda en `intentos()` y hace fallar a la prueba (`_revisar_cada_prueba`):

    - antes de todo en el `PATH`, un doble de cada uno de `REALES` que no hace nada y sale con error;
    - el que una prueba corra por su ruta o con otro `PATH` se corta antes de lanzarlo (`_vigilar`);
    - `XDG_RUNTIME_DIR` y el bus de D-Bus no son los de la persona: ni lo que se lance sin pasar por Python, con el
      `PATH` de una shell de entrada, encuentra su systemd."""
    sesion = SESION or aislar_sesion()
    dobles = sesion / "dobles"
    dobles.mkdir(exist_ok=True)
    registro = shlex.quote(str(sesion / "intentos"))
    for nombre in REALES:
        doble = dobles / nombre
        doble.write_text(f"""#!/bin/sh
printf '%s\\n' "{nombre} $* · ${{PYTEST_CURRENT_TEST:-}}" >> {registro}
echo "{nombre}: en las pruebas no se corre de verdad" >&2
exit 97
""", encoding="utf-8")
        doble.chmod(0o755)
    camino = [c for c in os.environ.get("PATH", os.defpath).split(os.pathsep) if Path(c).name != "dobles"]
    os.environ["PATH"] = os.pathsep.join([str(dobles), *camino])
    (sesion / "run").mkdir(mode=0o700, exist_ok=True)
    os.environ["XDG_RUNTIME_DIR"] = str(sesion / "run")
    os.environ.pop("DBUS_SESSION_BUS_ADDRESS", None)
    if not getattr(sys, "_telar_vigilado", False):  # uno por proceso: un gancho de auditoría no se quita
        sys._telar_vigilado = True
        sys.addaudithook(_vigilar)


def _vigilar(evento: str, datos: tuple) -> None:
    """Corta el lanzamiento de uno de `REALES` que no sea un doble: los dobles viven en carpetas temporales."""
    if evento not in ("subprocess.Popen", "os.posix_spawn", "os.exec"):
        return
    if evento == "subprocess.Popen":
        programa, args, _, entorno = datos
    else:
        programa, args, entorno = datos
    programa = os.fsdecode(programa)
    if Path(programa).name not in REALES:
        return
    donde = programa if os.sep in programa else shutil.which(programa, path=(entorno or os.environ).get("PATH"))
    if donde is None or _es_temporal(Path(donde)):
        return
    orden = args if isinstance(args, (str, bytes)) else " ".join(os.fsdecode(a) for a in args)
    with open(SESION / "intentos", "a", encoding="utf-8") as f:
        f.write(f"{os.fsdecode(orden)} · {os.environ.get('PYTEST_CURRENT_TEST', '')}\n")
    raise PermissionError(f"{programa}: en las pruebas no se corre de verdad")


def _es_temporal(ruta: Path) -> bool:
    ruta = ruta.resolve()
    return any(ruta.is_relative_to(Path(t).resolve()) for t in (SESION, tempfile.gettempdir(), "/tmp"))


def intentos() -> list[str]:
    """Lo que las pruebas de este proceso quisieron correr de `REALES` desde la última vez que se preguntó."""
    try:
        registro = SESION / "intentos"
        lineas = registro.read_text(encoding="utf-8").splitlines()
        registro.unlink()
    except FileNotFoundError:
        return []
    return lineas


def reproche(quiso: list[str]) -> str:
    return "quiso correr servicios de verdad; ponle un doble a quien los llama:\n  " + "\n  ".join(quiso)


def _revisar_cada_prueba() -> None:
    """Toda prueba, herede o no de `Prueba` y la corra pytest o `unittest` (el CI), falla si quiso correr uno de
    `REALES`. Se mira al final de su limpieza: lo primero que se agrega a `addCleanup` corre de último."""
    correr = unittest.TestCase.run
    if getattr(correr, "revisa_servicios", False):  # este archivo, importado con otro nombre
        return

    def run(self, result=None):
        self.addCleanup(_ninguno, self)
        return correr(self, result)

    run.revisa_servicios = True
    unittest.TestCase.run = run


def _ninguno(prueba: unittest.TestCase) -> None:
    if quiso := intentos():
        prueba.fail(reproche(quiso))


def _identidad_git() -> str:
    """El nombre y el correo de git de quien corre las pruebas, como `.gitconfig` para el hogar de la sesión: las que
    commitean en un repositorio temporal sin decir quién siguen pudiendo, y un `git config --global` de una prueba
    escribe ahí, no en el de la persona. Lo demás de su configuración de git no pasa."""
    lineas = []
    for clave in ("user.name", "user.email"):
        try:
            r = subprocess.run(["git", "config", "--global", "--get", clave], capture_output=True, text=True)
        except OSError:  # sin git
            return ""
        if r.returncode == 0 and r.stdout.strip():
            lineas.append(f"\t{clave.split('.')[1]} = {r.stdout.strip()}")
    return "[user]\n" + "\n".join(lineas) + "\n" if lineas else ""


def _cerrar_sesion(carpeta: Path) -> None:
    for tmux in [carpeta / "tmux", *carpeta.glob("*/tmux")]:  # el suyo y el de cada proceso de pytest-xdist
        matar_tmux(tmux)
    shutil.rmtree(carpeta, ignore_errors=True)


# ── El turno de la suite completa ─────────────────────────────────────────────────────────────────────────────────
#
# Varios hilos corren la suite a la vez (un padre y sus hijos, cada uno en su worktree) y, con la máquina cargada, 70 s
# se vuelven varios minutos y las pruebas con relojes fallan. Como mucho `TURNOS` suites completas a la vez en la
# máquina: la siguiente espera, y dice que espera y a quién (`conftest.py` lo pide con pytest; un archivo suelto no).

TURNOS = 2
#: En /tmp y no en el hogar: de todas las cuentas de la máquina (en el servidor, las de cada persona alojada).
CARPETA_TURNOS = Path("/tmp")


def turno(avisar=None, *, ranuras: int = TURNOS, carpeta: Path = CARPETA_TURNOS, cada: float = 1.0) -> int | None:
    """Espera un turno para correr la suite completa: uno de los `ranuras` archivos `telar-pruebas.turno.N` de
    `carpeta`, tomado con `flock`. Devuelve el descriptor que lo tiene: el turno se suelta al cerrarlo o cuando el
    proceso termina, aunque muera. Si tiene que esperar, `avisar(texto)` dice a quién, y otra vez cuando le toca. None
    si no hay dónde tomar turnos (y entonces no espera)."""
    import fcntl
    import time

    fds = []
    for n in range(ranuras):
        ruta = Path(carpeta) / f"telar-pruebas.turno.{n}"
        try:  # sin seguir enlaces: en /tmp, un enlace puesto ahí haría escribir en otro archivo
            fd = os.open(ruta, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o666)
            try:
                os.fchmod(fd, 0o666)  # que otra cuenta de la máquina pueda escribir quién lo tiene (si es mío)
            except OSError:
                pass
        except PermissionError:
            try:
                fd = os.open(ruta, os.O_RDONLY | os.O_NOFOLLOW)  # de otra cuenta: para flock basta leerlo
            except OSError:
                continue
        except OSError:
            continue
        fds.append(fd)
    if not fds:
        return None
    desde, avisado = time.monotonic(), False
    try:
        while True:
            for fd in fds:
                try:
                    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    continue
                for otro in fds:
                    if otro != fd:
                        os.close(otro)
                _anotar_turno(fd)
                if avisado and avisar:
                    avisar(f"pruebas: me tocó, tras {round(time.monotonic() - desde)} s")
                return fd
            if not avisado and avisar:
                quienes = "; ".join(q for q in map(_quien_tiene, fds) if q) or "no dicen quiénes"
                avisar(f"pruebas: ya corren {len(fds)} suites completas en esta máquina ({quienes}); "
                       f"espero turno (como mucho {len(fds)} a la vez)…")
                avisado = True
            time.sleep(cada)
    except BaseException:
        for fd in fds:
            try:
                os.close(fd)
            except OSError:
                pass
        raise


def _anotar_turno(fd: int) -> None:
    hilo = f"hilo {HILO_DE_AFUERA}, " if HILO_DE_AFUERA else ""
    texto = f"pid {os.getpid()}, {hilo}en {os.getcwd()}"
    try:
        os.ftruncate(fd, 0)
        os.pwrite(fd, texto.encode(), 0)
    except OSError:  # de otra cuenta, abierto solo para leer: el turno vale igual
        pass


def _quien_tiene(fd: int) -> str:
    try:
        return os.pread(fd, 400, 0).decode("utf-8", "replace").strip()
    except OSError:
        return ""


aislar_sesion()
_revisar_cada_prueba()


try:
    import fastapi  # noqa: F401
    HAY_FASTAPI = True
except ImportError:  # sin el extra «serve»: las pruebas de la API y de la página se saltan
    HAY_FASTAPI = False


class Prueba(unittest.TestCase):
    """Caso base: el entorno queda limpio de `TELAR_*` mientras dure la prueba."""

    def setUp(self) -> None:
        super().setUp()
        entorno = {k: v for k, v in os.environ.items() if k.startswith("TELAR_")}
        for clave in entorno:
            del os.environ[clave]
        os.environ["TELAR_CAMBIO_QUIEN"] = "persona"  # como en la sesión: la que hace de un agente pone su TELAR_HILO
        # Un HOME de verdad haría que `cargar()` leyera la config del que corre las
        # pruebas. Se apunta a una ruta que no existe y listo.
        hogar = os.environ.get("XDG_CONFIG_HOME")
        os.environ["XDG_CONFIG_HOME"] = str(RAIZ / "pruebas" / "no-existe")
        # Se vuelve con `addCleanup`, no en `tearDown`: corre aunque la prueba se salte o falle en su `setUp` (sin eso,
        # `XDG_CONFIG_HOME` quedaba en `no-existe` para las que venían después), y en orden si `setUp` corre dos veces.
        self.addCleanup(self._volver, entorno, hogar)
        # Crear o cambiar una tarea commitea su archivo en un proceso aparte que sobrevive a quien llamó
        # (telar.servicios.tipos.subir): en una prueba, ese `telar commit` seguía escribiendo `<estado>/commits.log`
        # en su carpeta temporal mientras se borraba, y la limpieza fallaba con «Directory not empty» (CI de la
        # 0.15.0, 25-nov-2026). Aquí no se lanza; la prueba que quiera mirarlo lo parcha por encima.
        sube = mock.patch("telar.servicios.tipos.subir")
        sube.start()
        self.addCleanup(sube.stop)

    @staticmethod
    def _volver(entorno: dict[str, str], hogar: str | None) -> None:
        for clave in [k for k in os.environ if k.startswith("TELAR_")]:
            del os.environ[clave]
        os.environ.update(entorno)
        if hogar is None:
            os.environ.pop("XDG_CONFIG_HOME", None)
        else:
            os.environ["XDG_CONFIG_HOME"] = hogar


def socket_tmux(carpeta) -> str:
    """El socket del servidor de tmux de una prueba cuyo `TMUX_TMPDIR` es `carpeta`. Deja hecha su carpeta, como la
    haría tmux (solo de quien corre: si no, tmux no la usa), para levantar el servidor con `-S`."""
    donde = Path(carpeta) / f"tmux-{os.getuid()}"
    donde.mkdir(mode=0o700, exist_ok=True)
    return str(donde / "default")


def matar_tmux(carpeta) -> None:
    """Mata el servidor de tmux de la prueba (el de `carpeta`, su `TMUX_TMPDIR`) y solo ese: con el socket explícito
    (`-S`), no por el entorno. Un `tmux kill-server` a secas sigue a `TMUX` antes que a `TMUX_TMPDIR`, y con `TMUX`
    puesto (las pruebas corridas desde un hilo) mata el servidor de la persona con todos sus hilos (18-nov-2026)."""
    subprocess.run(["tmux", "-S", socket_tmux(carpeta), "kill-server"], capture_output=True)


class KvDeMentira:
    """El almacén del estado del bus, en memoria, con revisiones: lo que lee y escribe condicionado telar.dueno
    (`get`, `create`, `update`, `put`, `delete`). Cada escritura queda en `puestos`."""

    class KeyNotFoundError(Exception):
        pass

    class KeyWrongLastSequenceError(Exception):
        pass

    def __init__(self, entradas: dict | None = None):
        import json as _json

        self._json = _json
        self.n = 0
        self.actual: dict = {}
        self.puestos: list = []
        for k, d in (entradas or {}).items():
            self.n += 1
            self.actual[k] = (self.n, d)

    async def get(self, k):
        from types import SimpleNamespace

        if k not in self.actual:
            raise self.KeyNotFoundError(k)
        rev, d = self.actual[k]
        return SimpleNamespace(key=k, value=self._json.dumps(d, ensure_ascii=False).encode(), revision=rev)

    async def create(self, k, v):
        if k in self.actual:
            raise self.KeyWrongLastSequenceError(k)
        return self._poner(k, v)

    async def update(self, k, v, last):
        if self.actual.get(k, (0, None))[0] != last:
            raise self.KeyWrongLastSequenceError(k)
        return self._poner(k, v)

    async def put(self, k, v):
        return self._poner(k, v)

    async def delete(self, k):
        self.actual.pop(k, None)

    def _poner(self, k, v) -> int:
        self.n += 1
        d = self._json.loads(v)
        self.actual[k] = (self.n, d)
        self.puestos.append((k, d))
        return self.n

    def valor(self, k) -> dict | None:
        return self.actual.get(k, (0, None))[1]
