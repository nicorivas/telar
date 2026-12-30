"""Mudar el socket de tmux fuera de /tmp: `telar tmux mudar-socket`.

tmux habla con su servidor por un socket, que de fábrica vive en /tmp (`/tmp/tmux-<uid>/default`). La limpieza de /tmp
(macOS, `tmp_cleaner`: tres días sin tocarse; systemd-tmpfiles, treinta) se lo lleva con el servidor vivo, y telar deja
de verlo (telar.mux.tmux, «vivo, muerto o no lo veo»). Un socket propio (`[tmux] carpeta`, de fábrica
`~/.local/state/telar/tmux`) quita la causa, y de paso separa a telar del tmux de siempre: un `tmux kill-server` ajeno ya
no lo alcanza.

Cambiar de socket es reiniciar tmux: el servidor viejo no se muda, y cada panel guarda la ruta del suyo en `$TMUX`. Por
eso la mudanza es una orden aparte, que corre fuera de tmux (un trabajo de launchd o de systemd, a una hora acordada),
y en cada máquina hace, en orden:

1. **Anota** cada ventana de la sesión del telar, en su orden, con lo que corre: un agente despierto (y su
   conversación), uno dormido (telar.dormir: su programa que espera y su registro), la ventana de un hilo de otra máquina
   (su dirección allá) o una shell. Lo deja en `<estado>/mudar-socket/foto-<hora>.json`, por si algo se corta.
2. **Detiene** `telar serve` (y `telar nodo`, si corre aparte), para que nadie vea la sesión a medias.
3. **Activa** el socket propio: `[tmux] carpeta` en la configuración y una línea marcada
   (`export TMUX_TMPDIR=…  # telar: socket propio de tmux`) en los archivos de la shell, para que un `tmux` a secas y
   los guiones que la otra máquina corre aquí por ssh (`bash -lc`) vayan al mismo.
4. **Mata el servidor viejo por su ruta** (`tmux -S <viejo> kill-server`), y ningún otro proceso; espera a que se vaya
   él y los agentes que corrían en sus paneles. Si no se va, deshace la activación y no revive nada (serían dos).
5. **Revive** en el socket nuevo, en el mismo orden y con los mismos nombres: el despierto retoma su conversación
   (`telar.agente.lanzar.para_hilo`, como `telar hilo retomar`; al que estaba trabajando se le dice que siga), el
   dormido vuelve dormido (su programa que espera, con su registro al día: no se abre su agente), la ventana de un hilo
   de otra máquina vuelve a mirarlo si allá sigue vivo, y una shell vuelve a ser una shell en su carpeta. Deja un enlace
   del socket viejo al nuevo, para las terminales que ya estaban abiertas sin `TMUX_TMPDIR`.
6. **Arranca** de nuevo lo que detuvo.
7. **Informa** qué revivió, qué no y por qué (`<estado>/mudar-socket/informe-<hora>.md`), y con `--avisar <hilo>` se lo
   manda a ese hilo (`telar mensaje`).

Con `--seco`, dice todo lo que haría sin tocar nada: solo lee tmux, el estado de telar y los archivos. Lo que escribiría
(la configuración y los archivos de la shell) lo arma y lo revisa como la escritura de verdad, y dice si se podría.
"""

from __future__ import annotations

import json
import os
import shlex
import subprocess
import sys
import time
from dataclasses import asdict, dataclass, field
from datetime import datetime
from pathlib import Path

from telar.mux import tmux as mod_tmux

#: la marca de la línea que la mudanza agrega a los archivos de la shell: así se la encuentra para quitarla
MARCA_RC = "# telar: socket propio de tmux"
#: cuánto se espera (segundos) a que el servidor viejo y los agentes de sus paneles se vayan
ESPERA_MUERTE = 20.0
#: el largo máximo de la ruta de un socket de Unix (104 en macOS, 108 en Linux), con margen
LARGO_SOCKET = 100
#: lo que se le dice a un agente que estaba trabajando cuando se reinició tmux
SIGUE = ("(telar) tmux se reinició a las {hora} para mudar su socket fuera de /tmp, y esta conversación se retomó. "
         "Estabas trabajando: si quedaste a mitad de algo, retómalo.")


class ErrorDeMudanza(Exception):
    """La mudanza no puede seguir (antes de tocar nada, o deshecha)."""


# ── la línea de la shell ──────────────────────────────────────────────────────

def _con_home(ruta: str, hogar: Path) -> str:
    """La ruta con `$HOME` delante si está dentro del hogar: la línea sirve igual si el hogar se mueve."""
    try:
        return "$HOME/" + Path(ruta).relative_to(hogar).as_posix()
    except ValueError:
        return ruta


def linea_rc(carpeta: str, hogar: Path) -> str:
    """La línea que deja `TMUX_TMPDIR` en la shell, con su marca."""
    valor = _con_home(os.path.expanduser(carpeta), hogar)
    return f'export TMUX_TMPDIR="{valor}"  {MARCA_RC} (telar tmux mudar-socket)'


def shell_de_login() -> str:
    """La shell de la persona: `$SHELL`, o la de su cuenta si no está (un trabajo de launchd puede no tenerla)."""
    if os.environ.get("SHELL"):
        return os.environ["SHELL"]
    try:
        import pwd

        return pwd.getpwuid(os.getuid()).pw_shell or ""
    except (ImportError, KeyError):
        return ""


def archivos_rc(hogar: Path, shell: str = "") -> list[Path]:
    """Dónde va la línea: el archivo que lee bash de login (el primero que haya de ~/.bash_profile, ~/.bash_login y
    ~/.profile; si no hay ninguno, ~/.profile), que es lo que corren los guiones de la otra máquina (`bash -lc`), mosh y
    ssh; ~/.bashrc si existe (la bash interactiva que no es de login); y ~/.zshenv si la shell de la persona es zsh (lo
    lee toda zsh, interactiva o no)."""
    login = next((hogar / n for n in (".bash_profile", ".bash_login", ".profile") if (hogar / n).exists()),
                 hogar / ".profile")
    salida = [login]
    if (hogar / ".bashrc").exists():
        salida.append(hogar / ".bashrc")
    if Path(shell or shell_de_login()).name == "zsh":
        salida.append(hogar / ".zshenv")
    return list(dict.fromkeys(salida))


def _escribir(ruta: Path, texto: str) -> None:
    """Escribe a través de un enlace (unos dotfiles enlazados siguen enlazados), con los permisos que tenía."""
    real = ruta.resolve() if ruta.is_symlink() else ruta
    modo = real.stat().st_mode & 0o777 if real.exists() else 0o644
    temporal = real.with_name(real.name + ".telar-nuevo")
    temporal.write_text(texto, encoding="utf-8")
    os.chmod(temporal, modo)
    os.replace(temporal, real)


def _sin_marca(texto: str) -> tuple[str, bool]:
    """El texto sin las líneas marcadas (ni el renglón en blanco que `poner_rc` deja antes de la suya)."""
    quedan: list[str] = []
    habia = False
    for r in texto.splitlines(keepends=True):
        if MARCA_RC in r:
            habia = True
            if quedan and not quedan[-1].strip():
                quedan.pop()
            continue
        quedan.append(r)
    return "".join(quedan), habia


def _con_linea(antes: str, linea: str) -> str:
    """El texto de un archivo de la shell con `linea` al final, en vez de la marcada que tuviera."""
    sin, _ = _sin_marca(antes)
    return (sin if not sin or sin.endswith("\n") else sin + "\n") + ("\n" if sin.strip() else "") + linea + "\n"


def poner_rc(archivos: list[Path], linea: str) -> list[Path]:
    """Deja `linea` al final de cada archivo (una sola vez: la marcada de antes se reemplaza). Los que cambió."""
    cambiados = []
    for ruta in archivos:
        antes = ruta.read_text(encoding="utf-8") if ruta.exists() else ""
        nuevo = _con_linea(antes, linea)
        if nuevo != antes:
            _escribir(ruta, nuevo)
            cambiados.append(ruta)
    return cambiados


def ensayar_rc(ruta: Path, linea: str) -> str:
    """Lo que haría `poner_rc` en ese archivo, sin escribir: «ya la tiene», «la agrega», «la cambia» o «la agrega
    (archivo nuevo)», y si no se podría, «✗ no se podría escribir: …» (como lo escribe `_escribir`: a través del
    enlace, con un temporal al lado)."""
    from telar import config as mod_config

    real = ruta.resolve() if ruta.is_symlink() else ruta
    try:
        antes = ruta.read_text(encoding="utf-8") if ruta.exists() else ""
    except (OSError, UnicodeDecodeError) as e:
        return f"✗ no se podría escribir: no se lee ({e})"
    if _con_linea(antes, linea) == antes:
        return "ya la tiene"
    if not real.parent.is_dir():
        return f"✗ no se podría escribir: no existe {real.parent}"
    por_que = mod_config.por_que_no_se_escribe(real)
    if por_que:
        return f"✗ no se podría escribir: {por_que}"
    if not ruta.exists():
        return "la agrega (archivo nuevo)"
    return "la cambia" if _sin_marca(antes)[1] else "la agrega"


def quitar_rc(archivos: list[Path]) -> list[Path]:
    """Quita la línea marcada de cada archivo. Los que cambió."""
    cambiados = []
    for ruta in archivos:
        if not ruta.exists():
            continue
        sin, habia = _sin_marca(ruta.read_text(encoding="utf-8"))
        if habia:
            _escribir(ruta, sin)
            cambiados.append(ruta)
    return cambiados


def en_rc(ruta: Path) -> str:
    """La línea marcada de ese archivo, o ""."""
    try:
        return next((r.strip() for r in ruta.read_text(encoding="utf-8").splitlines() if MARCA_RC in r), "")
    except OSError:
        return ""


def tmpdir_de_shells(hogar: Path | None = None, shell: str = "") -> list[tuple[str, str | None]]:
    """El `TMUX_TMPDIR` que tiene una shell recién abierta de la persona: bash de login (la de los guiones de la otra
    máquina, `bash -lc`) y, si es otra, la suya de login (`$SHELL -lc`). (cuál, valor), con None si no se pudo
    correr. Sin el `TMUX_TMPDIR` de este proceso: se ve lo que ponen sus archivos."""
    hogar = hogar or Path.home()
    shell = shell or shell_de_login() or "/bin/sh"
    base = {k: os.environ[k] for k in ("USER", "LOGNAME", "LANG", "PATH") if k in os.environ}
    base.update(HOME=str(hogar), SHELL=shell, TERM="dumb")
    pedidos = [("bash -lc", ["bash", "-lc", 'printf "\\n__TMPDIR__%s__\\n" "${TMUX_TMPDIR-}"'])]
    if Path(shell).name != "bash":
        # de login y no interactiva: lee lo de login (en zsh, ~/.zshenv y ~/.zprofile), sin correr lo interactivo
        pedidos.append((f"{Path(shell).name} -lc", [shell, "-lc", 'printf "\\n__TMPDIR__%s__\\n" "${TMUX_TMPDIR-}"']))
    salida: list[tuple[str, str | None]] = []
    for cual, orden in pedidos:
        try:
            r = subprocess.run(orden, capture_output=True, text=True, timeout=20, stdin=subprocess.DEVNULL, env=base,
                               errors="replace")
        except (OSError, subprocess.SubprocessError):
            salida.append((cual, None))
            continue
        inicio = r.stdout.rfind("__TMPDIR__")
        fin = r.stdout.find("__\n", inicio + 10) if inicio >= 0 else -1
        salida.append((cual, r.stdout[inicio + 10:fin] if inicio >= 0 and fin >= 0 else None))
    return salida


def misma_carpeta(a: str, b: str) -> bool:
    if not a or not b:
        return not a and not b
    return os.path.realpath(os.path.expanduser(a)) == os.path.realpath(os.path.expanduser(b))


# ── los servicios de telar ────────────────────────────────────────────────────

@dataclass
class Servicio:
    """Un servicio de telar de esta máquina que habla con tmux: `telar serve` (y `telar nodo`, si corre aparte)."""

    sistema: str  # "launchd" o "systemd"
    nombre: str  # la etiqueta de launchd o la unidad de systemd
    archivo: str

    def _dominio(self) -> str:
        return f"gui/{os.getuid()}"

    def activo(self) -> bool:
        if self.sistema == "launchd":
            r = _correr(["launchctl", "print", f"{self._dominio()}/{self.nombre}"])
            return r is not None and r.returncode == 0
        r = _correr(["systemctl", "--user", "is-active", self.nombre])
        return r is not None and r.stdout.strip() == "active"

    def orden_detener(self) -> list[str]:
        if self.sistema == "launchd":
            return ["launchctl", "bootout", f"{self._dominio()}/{self.nombre}"]
        return ["systemctl", "--user", "stop", self.nombre]

    def orden_arrancar(self) -> list[str]:
        if self.sistema == "launchd":
            return ["launchctl", "bootstrap", self._dominio(), self.archivo]
        return ["systemctl", "--user", "start", self.nombre]


def _correr(orden: list[str], tope: float = 60) -> subprocess.CompletedProcess | None:
    try:
        return subprocess.run(orden, capture_output=True, text=True, timeout=tope, errors="replace")
    except (OSError, subprocess.SubprocessError):
        return None


def servicios(hogar: Path | None = None) -> list[Servicio]:
    """Los servicios de telar instalados en esta máquina para la persona de `hogar`: los que `telar instalar` deja
    (launchd en macOS, systemd de usuario en Linux). Se buscan por su archivo en el hogar: en un hogar de prueba no hay
    ninguno, y la mudanza no toca los de verdad."""
    hogar = hogar or Path.home()
    salida = []
    if sys.platform == "darwin":
        for etiqueta in ("com.telar.serve", "com.telar.nodo"):
            plist = hogar / "Library" / "LaunchAgents" / f"{etiqueta}.plist"
            if plist.is_file():
                salida.append(Servicio("launchd", etiqueta, str(plist)))
    else:
        base = Path(os.environ.get("XDG_CONFIG_HOME") or hogar / ".config") / "systemd" / "user"
        if not str(base).startswith(str(hogar)):
            base = hogar / ".config" / "systemd" / "user"
        for unidad in ("telar-serve.service", "telar-nodo.service"):
            if (base / unidad).is_file():
                salida.append(Servicio("systemd", unidad.removesuffix(".service"), str(base / unidad)))
    return salida


# ── la foto: lo que hay antes ─────────────────────────────────────────────────

@dataclass
class Ventana:
    """Una ventana de la sesión del telar, como estaba."""

    posicion: int
    nombre: str
    #: despierto (corre su agente), dormido (su programa que espera), remoto (mira un hilo de otra máquina),
    #: viaja (se está yendo a otra máquina: lo conduce la mudanza de hilos), shell (lo demás)
    tipo: str
    id: str = ""
    activa: bool = False
    carpeta: str = ""
    conversacion: str = ""
    #: el registro de su sueño (`dormidos.json`), si dormía
    registro: dict = field(default_factory=dict)
    #: la máquina de [remotos] y la dirección allá («@338/marca»), si mira un hilo de otra máquina
    remoto: str = ""
    direccion: str = ""
    atencion: str = ""
    paneles: int = 1
    pid_agente: int = 0
    nota: str = ""


@dataclass
class Foto:
    socket_viejo: str
    socket_nuevo: str
    carpeta_nueva: str
    sesion: str
    cuando: str
    servidores_viejos: list[int] = field(default_factory=list)
    ventanas: list[Ventana] = field(default_factory=list)
    #: las otras sesiones del servidor viejo (no las que miran una ventana del telar): (nombre, ventanas); no se reviven
    otras: list[list] = field(default_factory=list)
    #: el entorno global del servidor viejo (lo que no es una marca), para el nuevo
    entorno: dict = field(default_factory=dict)

    def a_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def de_dict(cls, d: dict) -> Foto:
        ventanas = [Ventana(**v) for v in d.get("ventanas") or []]
        return cls(**{**d, "ventanas": ventanas})


def _agente_y_programa(config):
    from telar import dormir

    agente = dormir._agente(config)
    if agente is None:
        return None, ""
    return agente, getattr(agente, "binario", "") or config.agente.nombre


def anotar(config, viejo: Path, nueva: str) -> Foto:
    """Lo que hay en el servidor de tmux de `viejo`, ventana por ventana, y lo que telar sabe de cada una. Solo lee:
    tmux (con -S), la tabla de procesos y el estado de telar."""
    from telar import dormir
    from telar import estado as mod_estado
    from telar.mux.base import Ciego
    from telar.mux.tmux import Tmux

    mod_tmux.fijar_socket(viejo)
    mux = Tmux(config)
    foto = Foto(socket_viejo=str(viejo), socket_nuevo=str(mod_tmux.socket_de(nueva)), carpeta_nueva=nueva,
                sesion=config.sesion, cuando=datetime.now().isoformat(timespec="seconds"),
                servidores_viejos=mod_tmux.servidores(viejo) or [])
    try:
        if not mux.viva():
            return foto
        tabs = sorted(mux.tabs(), key=lambda t: t.posicion)
        panes = mux.panes()
    except Ciego as e:
        raise ErrorDeMudanza(f"no veo el tmux de {viejo}: {e}") from e
    est = mod_estado.abrir(config)
    dormidos, remotos, sesiones = est.dormidos(), est.remotos(), est.sesiones()
    paneles, atenciones = est.paneles(), est.atenciones()
    tabla = dormir.procesos()
    _, programa = _agente_y_programa(config)
    por_tab: dict[str, list] = {}
    for p in panes:
        if not getattr(p, "terminado", False):
            por_tab.setdefault(str(p.tab), []).append(p)
    for tab in tabs:
        mios = por_tab.get(str(tab.id), [])
        panel = mios[0] if mios else None
        pid = getattr(panel, "pid", None) if panel is not None else None
        v = Ventana(posicion=tab.posicion, nombre=tab.nombre, tipo="shell", id=tab.id, activa=tab.activo,
                    carpeta=str(panel.ruta) if panel is not None and panel.ruta else "", paneles=len(mios),
                    atencion=atenciones.get(tab.nombre, (None, None))[0].value if tab.nombre in atenciones else "")
        sueno = dormir.sueno_del_panel(tabla.get(pid or -1))
        agente = dormir.agente_del_panel(tabla, pid, programa) if programa and pid else None
        if tab.remoto:
            anotado = remotos.get(tab.nombre) or {}
            v.tipo, v.remoto = "remoto", (tab.remoto if tab.remoto != "?" else anotado.get("remoto", ""))
            v.direccion = anotado.get("sesion", "")
            if not v.remoto or not v.direccion:
                v.nota = "mira otra máquina, pero telar no tiene anotada su dirección allá"
        elif dormir.es_dormido(tabla, pid) or (tab.nombre in dormidos and agente is None):
            # el panel que espera es la prueba de que duerme; anotado dormido y con su agente corriendo, está despierto
            # (como lo ve `dormir.ordenar`)
            registro = dict(dormidos.get(tab.nombre) or {})
            if not registro and sueno is not None:
                registro = {"desde": sueno["desde"], "porque": sueno["porque"], "reanotado": True,
                            "conversacion": (sesiones.get(tab.nombre) or ("",))[0]}
            if registro:
                v.tipo, v.registro = ("viaja" if registro.get("cede") else "dormido"), registro
                v.conversacion = str(registro.get("conversacion") or (sesiones.get(tab.nombre) or ("",))[0])
        if v.tipo == "shell" and agente is not None:
            v.tipo, v.pid_agente = "despierto", agente.pid
            v.conversacion = (paneles.get(str(panel.id)) if panel is not None else "") or \
                (sesiones.get(tab.nombre) or ("",))[0]
        if len(mios) > 1:
            v.nota = (v.nota + "; " if v.nota else "") + f"tenía {len(mios)} paneles: vuelve solo el primero"
        foto.ventanas.append(v)
    foto.otras = _otras_sesiones(config.sesion)
    foto.entorno = _entorno_global()
    return foto


def _otras_sesiones(principal: str) -> list[list]:
    """Las sesiones del servidor que no son la del telar ni una que mira una ventana suya: (nombre, ventanas)."""
    from telar import movil

    sep = mod_tmux.SEP
    r = mod_tmux.correr(["list-sessions", "-F", sep.join(["#{session_name}", "#{session_windows}", "#{session_group}"])])
    salida = []
    for renglon in mod_tmux._descamuflar(r.stdout).splitlines() if r.returncode == 0 else []:
        partes = renglon.split(sep)
        if len(partes) != 3 or partes[0] == principal or partes[2] == principal \
                or partes[0].startswith((movil.PREFIJO, movil.PREFIJO_VER)):
            continue
        salida.append([partes[0], int(partes[1]) if partes[1].isdigit() else 0])
    return salida


def _entorno_global() -> dict:
    """El entorno global del servidor (`show-environment -g`), sin lo que un panel no hereda ni lo de tmux."""
    from telar import entorno as mod_entorno

    r = mod_tmux.correr(["show-environment", "-g"])
    salida = {}
    for renglon in r.stdout.splitlines() if r.returncode == 0 else []:
        nombre, igual, valor = renglon.partition("=")
        if igual and nombre not in ("TMUX", "TMUX_PANE", "TMUX_TMPDIR") and mod_entorno.heredable(nombre, valor):
            salida[nombre] = valor
    return salida


def _cuando(texto: str) -> str:
    """«13:31» si es de hoy; si no, «03/12 15:18»."""
    try:
        fecha = datetime.fromisoformat(str(texto))
    except ValueError:
        return "?"
    return f"{fecha:%H:%M}" if fecha.date() == datetime.now().date() else f"{fecha:%d/%m %H:%M}"


def describir(v: Ventana) -> str:
    """Cómo era una ventana, en palabras."""
    if v.tipo == "despierto":
        return f"despierto, conversación {v.conversacion[:8] or '(sin anotar)'}" + (
            f", {v.atencion}" if v.atencion and v.atencion != "ninguna" else "")
    if v.tipo == "dormido":
        return f"dormido desde {_cuando(v.registro.get('desde', ''))} (conversación {v.conversacion[:8] or '?'})"
    if v.tipo == "viaja":
        return f"se está yendo a {v.registro.get('cede')}"
    if v.tipo == "remoto":
        return f"mira «{v.nombre}» en {v.remoto or '?'} ({v.direccion or 'sin dirección'})"
    return f"shell en {v.carpeta or '?'}"


# ── revivir ───────────────────────────────────────────────────────────────────

@dataclass
class Resultado:
    nombre: str
    antes: str
    hecho: str = ""
    bien: bool = True


def _remoto_de(config, nombre: str):
    return next((r for r in config.remotos if r.nombre == nombre), None)


def revivir(config, foto: Foto, *, avisar_trabajando: bool = True, ver_remoto=None) -> list[Resultado]:
    """Levanta la sesión del telar en el socket de este proceso (ya fijado al nuevo) con las ventanas de `foto`, en su
    orden. Cada una, como estaba (ver el comienzo del módulo); la que ya está (por nombre) no se repite. `ver_remoto`
    (dirección → vive o no, None si no se sabe) es para las pruebas: de fábrica, `telar.remoto.vive` por ssh."""
    from telar import dormir
    from telar import estado as mod_estado
    from telar import remoto as mod_remoto
    from telar.agente import lanzar
    from telar.mux.tmux import Tmux

    mux = Tmux(config)
    est = mod_estado.abrir(config)
    hora = datetime.now().strftime("%H:%M")
    resultados: list[Resultado] = []
    ya = {t.nombre for t in mux.tabs()} if mux.viva() else set()
    tejida = bool(ya)
    activa = ""
    for v in foto.ventanas:
        r = Resultado(v.nombre, describir(v))
        resultados.append(r)
        if v.nombre in ya:
            r.hecho = "ya estaba en el socket nuevo: no la repito"
            continue
        carpeta = Path(v.carpeta) if v.carpeta and Path(v.carpeta).is_dir() else None
        try:
            if v.tipo == "despierto":
                if v.conversacion and (est.sesiones().get(v.nombre) or ("",))[0] != v.conversacion:
                    # la que corría en su panel va primero: es la que se retoma
                    est.anotar_sesion(v.nombre, v.conversacion, revivir=False)
                mensaje = SIGUE.format(hora=hora) if avisar_trabajando and v.atencion == "trabajando" else ""
                lanz = lanzar.para_hilo(config, v.nombre, dormir._carpeta_hilo(config, est, v.nombre), mensaje)
                if lanz is None:
                    tab = mux.crear_tab(v.nombre, ruta=carpeta, foco=False)
                    r.hecho, r.bien = "sin agente configurado: queda una shell", False
                else:
                    tab = mux.crear_tab(v.nombre, ruta=lanz.carpeta, comando=lanz.comando, foco=False)
                    lanzar.anotar(config, v.nombre, lanz, mux)
                    que = (f"retoma su conversación {lanz.retoma[:8]}" if lanz.retoma else
                           f"su conversación no tenía archivo: abre una nueva ({(lanz.nueva or '')[:8]})")
                    r.hecho = "despierto, " + que + (", y se le dijo que siga" if mensaje else "")
                    r.bien = bool(lanz.retoma) or not v.conversacion
            elif v.tipo == "dormido":
                reg = v.registro
                try:
                    desde = datetime.fromisoformat(str(reg.get("desde") or ""))
                except ValueError:
                    desde = None
                orden = dormir.programa(v.nombre, desde=desde, conversacion=v.conversacion,
                                        tras=float(reg.get("tras") or 0), pedido=bool(reg.get("pedido")))
                carpeta_hilo = dormir._carpeta_hilo(config, est, v.nombre)
                try:
                    donde = lanzar.carpeta(config, carpeta_hilo) or carpeta
                except Exception:  # noqa: BLE001 - sin carpeta, la de antes
                    donde = carpeta
                with dormir.candado(config):
                    tab = mux.crear_tab(v.nombre, ruta=donde, comando=orden, foco=False)
                    panel = next(iter(mux.panes(tab.id)), None)
                    est.anotar_dormido(v.nombre, {**reg, "panel": str(getattr(panel, "id", "") or ""), "ventana": tab.id})
                r.hecho = "dormido, con su programa que espera (su agente no se abrió)"
            elif v.tipo == "remoto":
                remoto = _remoto_de(config, v.remoto)
                if remoto is None or not v.direccion:
                    r.hecho, r.bien = "no la reabro: no sé qué mirar allá" + (f" ({v.nota})" if v.nota else ""), False
                    continue
                vive = (ver_remoto or (lambda d: mod_remoto.vive(remoto, d)))(v.direccion)
                if not vive:
                    r.hecho = ("allá ya no está en esa dirección: la trae el nodo cuando el de allá publique la nueva"
                               if vive is False else "no pude preguntar allá si sigue: la trae el nodo cuando conteste")
                    r.bien = False
                    continue
                tab = mux.crear_tab(v.nombre, comando=mod_remoto.comando(remoto, v.direccion, v.nombre), foco=False)
                mux.marcar_remoto(tab.id, remoto.nombre)
                est.anotar_remoto(v.nombre, remoto.nombre, v.direccion)
                r.hecho = f"vuelve a mirarlo en {remoto.nombre}"
            elif v.tipo == "viaja":
                r.hecho, r.bien = "no la revivo: se estaba yendo a otra máquina, y eso lo conduce la mudanza de hilos", False
                continue
            else:
                tab = mux.crear_tab(v.nombre, ruta=carpeta, foco=False)
                r.hecho = "una shell en su carpeta"
        except Exception as e:  # noqa: BLE001 - una ventana que no se pudo no detiene a las demás
            r.hecho, r.bien = f"no pude: {e}", False
            continue
        ya.add(v.nombre)
        if v.activa:
            activa = tab.id
        if not tejida:
            tejida = True
            mux.tejer()  # su entorno global limpio y los ganchos del foco (la sesión ya existe)
    if activa:
        mod_tmux.correr(["select-window", "-t", f"={config.sesion}:{activa}"])
    if tejida:
        mux.tejer()
    return resultados


# ── la mudanza ────────────────────────────────────────────────────────────────

@dataclass
class Informe:
    seco: bool
    lineas: list[str] = field(default_factory=list)
    bien: bool = True
    resultados: list[Resultado] = field(default_factory=list)
    archivo: str = ""

    def __call__(self, texto: str = "") -> None:
        self.lineas.append(texto)
        print(texto, flush=True)

    def falla(self, texto: str) -> None:
        self.bien = False
        self(f"✗ {texto}")

    @property
    def texto(self) -> str:
        return "\n".join(self.lineas)


def _ancestros() -> set[int]:
    salida, pid = set(), os.getpid()
    tabla = {}
    try:
        from telar import dormir

        tabla = dormir.procesos()
    except Exception:  # noqa: BLE001
        pass
    while pid and pid not in salida and pid in tabla:
        salida.add(pid)
        pid = tabla[pid].ppid
    return salida


def _adentro_del_viejo(viejo: Path) -> str:
    """Por qué este proceso moriría con el servidor viejo ("" si no): corre en uno de sus paneles."""
    dentro = os.environ.get("TMUX", "").split(",")[0]
    if dentro and mod_tmux.misma_ruta(dentro, viejo):
        return f"corro adentro del tmux que voy a matar ($TMUX = {dentro})"
    r = mod_tmux.correr(["list-panes", "-a", "-F", "#{pane_pid}"])
    pids = {int(x) for x in r.stdout.split() if x.isdigit()} if r.returncode == 0 else set()
    if pids & _ancestros():
        return "corro en un panel del tmux que voy a matar (aunque sin $TMUX)"
    return ""


def _unidad_que_me_mata() -> str:
    """En Linux, si corro como unidad de systemd que al terminar mata lo que dejó (su KillMode no es `process`): el tmux
    nuevo nacería en su grupo y moriría conmigo. "" si no."""
    if sys.platform == "darwin" or not os.environ.get("INVOCATION_ID"):
        return ""
    try:
        grupo = Path("/proc/self/cgroup").read_text().strip().splitlines()[-1].rsplit("/", 1)[-1]
    except (OSError, IndexError):
        return ""
    if not grupo.endswith(".service"):
        return ""
    r = _correr(["systemctl", "--user", "show", "-p", "KillMode", "--value", grupo])
    modo = r.stdout.strip() if r is not None and r.returncode == 0 else ""
    if modo and modo not in ("process", "none"):
        return (f"corro en la unidad {grupo} con KillMode={modo}: al terminar mataría al tmux nuevo y a todos los "
                "hilos. Prográmalo con -p KillMode=process")
    return ""


def _vivo(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def _esperar(condicion, tope: float) -> bool:
    limite = time.monotonic() + tope
    while time.monotonic() < limite:
        if condicion():
            return True
        time.sleep(0.2)
    return condicion()


def _guardar(config, nombre: str, texto: str) -> Path:
    carpeta = Path(config.estado) / "mudar-socket"
    carpeta.mkdir(parents=True, exist_ok=True)
    ruta = carpeta / nombre
    ruta.write_text(texto, encoding="utf-8")
    return ruta


def mudar(config, *, carpeta: str = mod_tmux.CARPETA_PROPIA, viejo: Path | None = None, seco: bool = False,
          con_servicios: bool = True, avisar: str = "", hasta: datetime | None = None, hogar: Path | None = None,
          foto_guardada: Foto | None = None, ver_remoto=None) -> Informe:
    """La mudanza entera, en esta máquina (ver el comienzo del módulo). Con `seco`, solo dice lo que haría. Con
    `foto_guardada` (la de una mudanza que se cortó después de matar al viejo), solo revive. Salga como salga (también
    si no hizo nada, o falló a mitad), deja el informe y, con `avisar`, se lo manda a ese hilo: quien la programó tiene
    que saber qué pasó."""
    inf = Informe(seco=seco)
    ahora = datetime.now()
    try:
        _mudar(inf, config, ahora=ahora, carpeta=carpeta, viejo=viejo, seco=seco, con_servicios=con_servicios,
               hasta=hasta, hogar=hogar or Path.home(), foto_guardada=foto_guardada, ver_remoto=ver_remoto)
    except Exception as e:  # noqa: BLE001 - lo inesperado también va al informe
        inf.falla(f"se cortó: {type(e).__name__}: {e}")
    if seco:
        inf("\n(--seco: no se tocó nada)")
        return inf
    sin = [r for r in inf.resultados if not r.bien]
    if inf.resultados:
        inf(f"\n## Resumen\n{len(inf.resultados) - len(sin)} de {len(inf.resultados)} ventanas como estaban."
            + (f" Sin revivir o distintas: {', '.join('«' + r.nombre + '»' for r in sin)}." if sin else ""))
        inf("En las terminales que ya estaban abiertas, `exec $SHELL -l` (o una nueva) antes de `tmux attach`: así "
            "toman TMUX_TMPDIR. Revisa con `telar doctor`.")
    elif not inf.bien:
        inf("\n## Resumen\nNo revivió nada: lo de arriba dice por qué y en qué quedó.")
    try:
        ruta = _guardar(config, f"informe-{ahora:%Y%m%d-%H%M%S}.md", inf.texto + "\n")
        inf.archivo = str(ruta)
        print(f"(el informe quedó en {ruta})", flush=True)
    except OSError as e:
        print(f"(no pude guardar el informe: {e})", flush=True)
    if avisar:
        _avisar(inf, avisar)
    return inf


def _mudar(inf: Informe, config, *, ahora: datetime, carpeta: str, viejo: Path | None, seco: bool,
           con_servicios: bool, hasta: datetime | None, hogar: Path, foto_guardada: Foto | None, ver_remoto) -> None:
    marca = ahora.strftime("%Y%m%d-%H%M%S")
    nueva = os.path.realpath(os.path.expanduser(carpeta))
    nuevo = mod_tmux.socket_de(nueva)
    # el que telar usa ahora: el de la configuración, o el de la regla de tmux
    viejo = Path(viejo) if viejo else mod_tmux.ruta_socket()
    configurada = config.tmux_carpeta
    inf(f"# telar tmux mudar-socket{' --seco' if seco else ''} · {ahora:%Y-%m-%d %H:%M:%S}")
    inf(f"sesión «{config.sesion}» · socket viejo {viejo} → nuevo {nuevo}")
    if config.multiplexor != "tmux":
        inf.falla("el multiplexor no es tmux: no hay socket que mudar")
        return
    if hasta is not None and ahora > hasta:
        inf.falla(f"ya pasó la hora tope ({hasta:%Y-%m-%d %H:%M}): no hago nada (el reinicio era para antes)")
        return
    if len(str(nuevo).encode()) > LARGO_SOCKET:
        inf.falla(f"la ruta del socket nuevo es muy larga para un socket ({len(str(nuevo))} bytes): elige otra --carpeta")
        return
    if mod_tmux.misma_ruta(viejo, nuevo):
        if configurada and misma_carpeta(configurada, nueva):
            inf("ya está mudado: la configuración dice esta carpeta y el socket viejo es el nuevo. Nada que hacer.")
        else:
            inf.falla("el socket viejo y el nuevo son el mismo: nada que mudar (¿--desde?)")
        return
    if configurada and misma_carpeta(configurada, nueva) and not mod_tmux.servidores(viejo) and foto_guardada is None:
        inf(f"ya está mudado: [tmux] carpeta = {configurada} y no hay servidor en {viejo}. Nada que hacer.")
        return

    # 1. la foto
    if foto_guardada is not None:
        foto = foto_guardada
        inf(f"\n## 1. La foto: la guardada de {foto.cuando} ({len(foto.ventanas)} ventanas)")
        if mod_tmux.servidores(viejo):
            inf.falla(f"el servidor viejo sigue vivo en {viejo}: revivir desde la foto haría dos copias de cada hilo")
            return
    else:
        try:
            foto = anotar(config, viejo, nueva)
        except ErrorDeMudanza as e:
            inf.falla(str(e))
            return
        pids = foto.servidores_viejos
        inf(f"\n## 1. Lo que hay en {viejo}")
        inf(f"servidor viejo: {', '.join(f'pid {p}' for p in pids) if pids else 'ninguno'}")
        if pids and len(pids) > 1:
            inf.falla(f"hay {len(pids)} servidores atados a {viejo}: no adivino cuál matar")
            return
        for v in foto.ventanas:
            inf(f"- {v.posicion}: «{v.nombre}» — {describir(v)}" + (f" ({v.nota})" if v.nota else ""))
        if not foto.ventanas:
            inf("(la sesión no está viva: no hay ventanas que revivir)")
        for nombre, n in foto.otras:
            inf(f"- otra sesión, «{nombre}» ({n} ventana{'s' if n != 1 else ''}): no es del telar; muere y no se revive")
        if not seco:
            ruta = _guardar(config, f"foto-{marca}.json", json.dumps(foto.a_dict(), ensure_ascii=False, indent=1))
            inf(f"(la foto quedó en {ruta}: `telar tmux mudar-socket --revivir {ruta}` revive desde ella)")

    # lo que impide seguir, antes de tocar nada
    problema = _unidad_que_me_mata() or (_adentro_del_viejo(viejo) if foto_guardada is None else "")
    if problema:
        if seco:
            inf(f"\nojo: {problema}. Así no lo corras: va desde launchd o systemd (docs/configuracion.md, [tmux])")
        else:
            inf.falla(problema)
            return
    if mod_tmux.servidores(nuevo):
        inf(f"\nya hay un servidor en {nuevo}: reviviré ahí lo que falte, sin repetir ventanas")

    # 2. los servicios
    lista = [s for s in servicios(hogar) if s.activo()] if con_servicios else []
    inf("\n## 2. Detener los servicios de telar")
    if not lista:
        inf("ninguno corriendo" + ("" if con_servicios else " (--sin-servicios)"))
    detenidos: list[Servicio] = []
    try:
        for s in lista:
            inf(f"- {shlex.join(s.orden_detener())}")
            if seco:
                continue
            r = _correr(s.orden_detener())
            if not _esperar(lambda s=s: not s.activo(), 15):
                inf.falla(f"no pude detener {s.nombre}: {(r.stderr if r else '').strip()[-200:]}")
                return
            detenidos.append(s)
        _activar_matar_revivir(inf, config, foto, seco=seco, viejo=viejo, nueva=nueva, nuevo=nuevo, hogar=hogar,
                               de_foto=foto_guardada is not None, ver_remoto=ver_remoto)
    finally:
        # 6. lo que se detuvo vuelve a correr, salga como salga lo de arriba
        inf("\n## 6. Arrancar los servicios")
        if not lista:
            inf("ninguno que arrancar")
        for s in (lista if seco else detenidos):
            inf(f"- {shlex.join(s.orden_arrancar())}")
            if not seco:
                _arrancar(inf, s)


def _activar_matar_revivir(inf: Informe, config, foto: Foto, *, seco: bool, viejo: Path, nueva: str, nuevo: Path,
                           hogar: Path, de_foto: bool, ver_remoto) -> None:
    """Los pasos 3 a 5 de la mudanza (ver el comienzo del módulo), con los servicios ya detenidos."""
    from telar import config as mod_config

    # 3. activar
    archivos = archivos_rc(hogar)
    linea = linea_rc(nueva, hogar)
    inf("\n## 3. Activar el socket propio")
    inf(f"- configuración ({config.origen or mod_config.ruta_config()}): [tmux] carpeta = {_con_tilde(nueva, hogar)}")
    if seco:  # el ensayo arma lo que escribiría y lo pasa por la misma revisión: dice si se podría
        _, por_que = mod_config.ensayar_clave("tmux", "carpeta", _con_tilde(nueva, hogar), config.origen)
        if por_que:
            inf.falla(f"no se podría escribir la configuración: {por_que}")
        else:
            inf("  se puede escribir: el resultado se lee")
    for a in archivos:
        inf(f"- {a}: {linea}")
        if seco:
            haria = ensayar_rc(a, linea)
            if haria.startswith("✗"):
                inf.falla(f"{a}: {haria[2:]}")
            else:
                inf(f"  {haria}")
    if not seco:
        try:
            mod_config.escribir_clave("tmux", "carpeta", _con_tilde(nueva, hogar), config.origen)
            poner_rc(archivos, linea)
            mod_tmux.socket_de(nueva).parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            Path(nueva).chmod(0o700)
        except Exception as e:  # noqa: BLE001
            inf.falla(f"no pude activarlo: {e}")
            _deshacer(inf, config, archivos)
            return

    # 4. matar el viejo
    inf("\n## 4. Matar el servidor viejo, por su ruta")
    pids = [] if de_foto else list(foto.servidores_viejos)
    agentes = [v.pid_agente for v in foto.ventanas if v.pid_agente]
    if not pids:
        inf("no hay servidor en el socket viejo: nada que matar")
    else:
        inf(f"- tmux -S {viejo} kill-server   (pid {pids[0]}; ningún otro proceso)")
        if not seco:
            mod_tmux.fijar_socket(viejo)
            try:
                mod_tmux.correr(["kill-server"])
            except Exception as e:  # noqa: BLE001 - lo que sigue mira si se fue
                inf(f"  (tmux dijo: {e})")
            if not _esperar(lambda: not any(_vivo(p) for p in pids), ESPERA_MUERTE):
                inf.falla(f"el servidor viejo (pid {pids[0]}) sigue vivo: deshago la activación y no revivo nada "
                          "(serían dos copias de cada hilo)")
                _deshacer(inf, config, archivos)
                return
            inf(f"  se fue (pid {pids[0]})")
            if agentes and not _esperar(lambda: not any(_vivo(p) for p in agentes), ESPERA_MUERTE):
                quedan = [p for p in agentes if _vivo(p)]
                inf(f"  ojo: siguen vivos agentes de sus paneles (pids {', '.join(map(str, quedan))}): esos no se "
                    "retoman, para no tener dos en la misma conversación")
                for v in foto.ventanas:
                    if v.pid_agente in quedan:
                        v.tipo, v.nota = "shell", f"su agente de antes (pid {v.pid_agente}) seguía vivo"
    # el enlace del socket viejo al nuevo: las terminales que ya estaban abiertas (sin TMUX_TMPDIR) llegan al nuevo
    if mod_tmux.misma_ruta(viejo, mod_tmux.socket_de_siempre()):
        inf(f"- enlace {viejo} → {nuevo}, para las terminales abiertas de antes")
        if not seco:
            _enlazar(inf, viejo, nuevo)

    # 5. revivir
    inf(f"\n## 5. Revivir en {nuevo}")
    if seco:
        for v in foto.ventanas:
            inf(f"- «{v.nombre}»: {_haria(v)}")
        return
    mod_tmux.fijar_carpeta(nueva, forzar=True)
    for k, valor in foto.entorno.items():
        os.environ.setdefault(k, valor)  # el servidor nuevo nace con el entorno del viejo (lo que no sea marca)
    try:
        inf.resultados = revivir(config, foto, ver_remoto=ver_remoto)
    except Exception as e:  # noqa: BLE001
        inf.falla(f"no pude levantar la sesión: {e}")
    for r in inf.resultados:
        inf(f"{'✓' if r.bien else '·'} «{r.nombre}» ({r.antes}): {r.hecho}")


def _haria(v: Ventana) -> str:
    if v.tipo == "despierto":
        return ("retoma su conversación " + v.conversacion[:8] if v.conversacion else "abre su agente (sin conversación "
                "anotada: una nueva)") + (", y se le dice que siga" if v.atencion == "trabajando" else "")
    if v.tipo == "dormido":
        return "vuelve dormida: su programa que espera, sin abrir su agente"
    if v.tipo == "remoto":
        return f"vuelve a mirarlo en {v.remoto} si allá sigue en {v.direccion}" if v.direccion else "no se reabre: sin dirección"
    if v.tipo == "viaja":
        return "no se revive: se está yendo a otra máquina"
    return f"una shell en {v.carpeta or 'la raíz'}"


def _con_tilde(ruta: str, hogar: Path) -> str:
    try:
        return "~/" + Path(ruta).relative_to(hogar).as_posix()
    except ValueError:
        return ruta


def _enlazar(inf: Informe, viejo: Path, nuevo: Path) -> None:
    """Deja en el socket viejo un enlace al nuevo: un `tmux` a secas de una terminal abierta antes (sin `TMUX_TMPDIR`)
    llega al servidor nuevo en vez de levantar otro. No pisa un socket donde alguien escucha."""
    try:
        if viejo.is_symlink() or viejo.exists():
            if not viejo.is_symlink() and (mod_tmux.servidores(viejo) or mod_tmux._escucha(str(viejo))):
                inf("  (en el socket viejo escucha alguien: no lo piso)")
                return
            viejo.unlink()
        viejo.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        viejo.symlink_to(nuevo)
    except OSError as e:
        inf(f"  (no pude dejar el enlace: {e})")


def _arrancar(inf: Informe, s: Servicio) -> None:
    r = _correr(s.orden_arrancar())
    if _esperar(s.activo, 20):
        inf(f"  {s.nombre} corre")
        return
    inf.falla(f"{s.nombre} no arrancó: {(r.stderr if r else '').strip()[-200:]} — a mano: {shlex.join(s.orden_arrancar())}")


def _deshacer(inf: Informe, config, archivos: list[Path]) -> None:
    """Vuelve a como estaba antes de activar: sin la clave ni las líneas (los servicios los arranca `_mudar`)."""
    from telar import config as mod_config

    try:
        mod_config.escribir_clave("tmux", "carpeta", config.tmux_carpeta or None, config.origen)
    except Exception as e:  # noqa: BLE001
        inf(f"  (no pude quitar [tmux] carpeta: {e}; quítala a mano)")
    quitar_rc(archivos)
    mod_tmux.fijar_carpeta(None, forzar=True)
    inf("  deshecho: la configuración y la shell como estaban")


def _avisar(inf: Informe, hilo: str) -> None:
    from telar.agente.base import ejecutable_telar

    estado = "salió bien" if inf.bien and all(r.bien for r in inf.resultados) else "terminó con cosas que revisar"
    texto = f"Mudanza del socket de tmux en esta máquina: {estado}. El informe entero, en {inf.archivo}.\n\n" + inf.texto
    try:
        r = subprocess.run([*ejecutable_telar(), "mensaje", hilo, "-", "--de", "telar tmux mudar-socket"],
                           input=texto, capture_output=True, text=True, timeout=120)
    except (OSError, subprocess.SubprocessError) as e:
        print(f"(no pude avisarle a «{hilo}»: {e})", flush=True)
        return
    print(f"(avisé a «{hilo}»)" if r.returncode == 0 else f"(no pude avisarle a «{hilo}»: {r.stderr.strip()[-200:]})",
          flush=True)


# ── programarla ───────────────────────────────────────────────────────────────

def path_del_servicio(hogar: Path) -> str:
    """El PATH con que corre `telar serve` aquí (el de su plist o su unidad): es el que tienen los hilos que abre, y el
    que les toca a los que la mudanza revive. "" si no hay servicio o no lo dice."""
    for s in servicios(hogar):
        if s.nombre not in ("com.telar.serve", "telar-serve"):
            continue
        try:
            if s.sistema == "launchd":
                import plistlib

                with open(s.archivo, "rb") as f:
                    return str((plistlib.load(f).get("EnvironmentVariables") or {}).get("PATH") or "")
            for renglon in Path(s.archivo).read_text(encoding="utf-8").splitlines():
                if renglon.strip().startswith("Environment=PATH="):
                    return renglon.strip().removeprefix("Environment=PATH=").strip('"')
        except (OSError, ValueError):
            return ""
    return ""


ETIQUETA_TRABAJO = "com.telar.mudar-socket"
UNIDAD_TRABAJO = "telar-mudar-socket"


def como_programar(cuando: datetime, hasta: datetime, avisar: str = "", carpeta: str = mod_tmux.CARPETA_PROPIA,
                   hogar: Path | None = None) -> dict:
    """Las órdenes exactas para programar la mudanza en esta máquina, a la hora `cuando`, fuera de tmux, y para
    desprogramarla. No corre nada: {programar, desprogramar, ver, registro, plist?}."""
    from telar import instalacion

    hogar = hogar or Path.home()
    telar = instalacion.ejecutable()
    args = [telar, "tmux", "mudar-socket", "--hasta", hasta.strftime("%Y-%m-%dT%H:%M")]
    if carpeta != mod_tmux.CARPETA_PROPIA:
        args += ["--carpeta", carpeta]
    if avisar:
        args += ["--avisar", avisar]
    path = path_del_servicio(hogar) or instalacion.ruta_path()
    if sys.platform == "darwin":
        plist = hogar / "Library" / "LaunchAgents" / f"{ETIQUETA_TRABAJO}.plist"
        log = hogar / "Library" / "Logs" / "telar-mudar-socket.log"
        from xml.sax.saxutils import escape

        texto = (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n'
            '<plist version="1.0">\n<dict>\n'
            f'  <key>Label</key><string>{ETIQUETA_TRABAJO}</string>\n'
            '  <key>ProgramArguments</key>\n  <array>'
            + "".join(f"<string>{escape(a)}</string>" for a in args) + "</array>\n"
            '  <key>StartCalendarInterval</key>\n  <dict>'
            f'<key>Month</key><integer>{cuando.month}</integer><key>Day</key><integer>{cuando.day}</integer>'
            f'<key>Hour</key><integer>{cuando.hour}</integer><key>Minute</key><integer>{cuando.minute}</integer>'
            '</dict>\n'
            '  <key>EnvironmentVariables</key>\n  <dict>'
            f'<key>PATH</key><string>{escape(path)}</string><key>LANG</key><string>en_US.UTF-8</string>'
            '<key>PYTHONUNBUFFERED</key><string>1</string></dict>\n'
            '  <key>AbandonProcessGroup</key><true/>\n'
            f'  <key>StandardOutPath</key><string>{escape(str(log))}</string>\n'
            f'  <key>StandardErrorPath</key><string>{escape(str(log))}</string>\n'
            '</dict>\n</plist>\n')
        dominio = f"gui/{os.getuid()}"
        return {
            "sistema": "launchd", "plist": str(plist), "texto_plist": texto, "registro": str(log),
            "programar_cargar": f"launchctl bootstrap {dominio} {shlex.quote(str(plist))}",
            "desprogramar": f"launchctl bootout {dominio}/{ETIQUETA_TRABAJO}; rm -f {shlex.quote(str(plist))}",
            "ver": f"launchctl print {dominio}/{ETIQUETA_TRABAJO} | grep -E 'state|runs|last exit'; "
                   f"tail -f {shlex.quote(str(log))}",
        }
    unidad = UNIDAD_TRABAJO
    programar = ["systemd-run", "--user", f"--unit={unidad}", f"--on-calendar={cuando:%Y-%m-%d %H:%M:00}",
                 "--timer-property=AccuracySec=1s", "-p", "KillMode=process", "-p", "Type=exec",
                 f"--setenv=PATH={path}", "--setenv=LANG=C.UTF-8", "--setenv=PYTHONUNBUFFERED=1", *args]
    return {
        "sistema": "systemd", "registro": f"journalctl --user -u {unidad}",
        "programar": shlex.join(programar),
        "desprogramar": f"systemctl --user stop {unidad}.timer; systemctl --user reset-failed {unidad}.service {unidad}.timer 2>/dev/null; true",
        "ver": f"systemctl --user list-timers {unidad}.timer; journalctl --user -u {unidad} -f",
    }
