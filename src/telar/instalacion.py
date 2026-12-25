"""Lo que `telar instalar` escribe fuera de telar: el servicio de `telar serve` y un `[bus]` en la configuración.

Puro salvo `escribir_si_cambia`: arma el texto del servicio (systemd de usuario en Linux, launchd en macOS)
para esta máquina, con la ruta real de telar y un PATH que alcance a tmux y al agente. Las plantillas de
`servidor/` son el mismo texto, para quien lo instale a mano.
"""

from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path
from xml.sax.saxutils import escape

ETIQUETA = "com.telar.serve"
#: lo que tiene que ver un servicio para que telar, tmux y el agente corran (un servicio no hereda tu PATH)
PROGRAMAS = ("telar", "tmux", "claude", "git", "node", "tailscale")
BASICOS = ("/usr/local/bin", "/usr/bin", "/bin")


def ejecutable() -> str:
    """Con qué se llama a telar: el que está en el PATH, o el que corre ahora."""
    return shutil.which("telar") or str(Path(sys.argv[0]).resolve())


def ruta_path(buscar=shutil.which) -> str:
    """Las carpetas de los programas que telar necesita, en orden, sin repetir, más las de siempre."""
    carpetas: list[str] = []
    for prog in PROGRAMAS:
        r = buscar(prog)
        if r:
            carpetas.append(str(Path(r).parent))
    # donde los instalan uv y el instalador de Claude Code, aunque quien corre `telar instalar` no los tenga en su PATH
    # (por ssh, sin el .profile): sin ellas el servicio no encuentra `claude` y un hilo no se abre («no pude abrir el
    # hilo»), que le pasó a un telar alojado en un servidor
    for carpeta in (Path.home() / ".local" / "bin", Path(sys.argv[0]).resolve().parent if sys.argv and sys.argv[0] else None):
        if carpeta is not None and carpeta.is_dir():
            carpetas.append(str(carpeta))
    if sys.platform == "darwin":
        carpetas.append("/opt/homebrew/bin")
    carpetas += BASICOS
    return ":".join(dict.fromkeys(carpetas))


#: si un https delante de la página (`tailscale serve`) tiene que entrarle por 127.0.0.1. En macOS, la extensión de Tailscale
#: no alcanza la IP de Tailscale de su propia máquina: el proxy conectaba y no contestaba nunca (21-dic-2026, 1.102.4); a
#: localhost sí llega. En Linux llega a la IP, y no se abre nada más: en un servidor hay cuentas de otras personas
HTTPS_POR_LOCALHOST = sys.platform == "darwin"


def detras_del_https(puerto: int) -> str:
    """A qué dirección de esta máquina le pasa los pedidos el https de delante (`tailscale serve … <esto>`)."""
    from telar.ordenes.instalar import direccion_pagina

    return f"http://127.0.0.1:{puerto}" if HTTPS_POR_LOCALHOST else direccion_pagina(puerto)[0]


def argumentos(*, web: bool = True, nodo: bool = False, equipo: bool = False, web_puerto: int = 0,
               web_socket: str = "", web_url: str = "") -> list[str]:
    """Los de `telar serve`. `web_url` es la dirección por la que se entra a la página, si no es la de su puerto. Con
    `web_socket`, la de la puerta de un servidor con alojados (telar.puerta): la página va solo por ese socket, sin
    puerto propio en la red. Sola, la de un https delante (`tailscale serve`), que le pasa los pedidos a su puerto
    (`detras_del_https`)."""
    a = ["serve"]
    if equipo:
        a.append("--equipo")
    if nodo:
        a.append("--nodo")
    if web and not (web_socket and web_url):
        a.append("--web")
        if web_puerto:
            a += ["--web-puerto", str(web_puerto)]
    if web_socket:
        a += ["--web-socket", web_socket]
    if web_url:
        a += ["--web-url", web_url]
    return a


def unidad_systemd(telar: str, args: list[str], path: str, *, esperar_tailscale: bool) -> str:
    espera = ""
    if esperar_tailscale:
        # la página escucha en la IP de Tailscale, que tarda unos segundos en existir al encender
        espera = ("ExecStartPre=/bin/sh -c 'for i in $(seq 1 60); do tailscale ip -4 >/dev/null 2>&1 && exit 0; "
                  "sleep 2; done; echo \"tailscale no tiene IP todavía\" >&2; exit 1'\n")
    return f"""\
# La escribió `telar instalar`; se puede volver a correr sin romper nada.
# Ver cómo va:  systemctl --user status telar-serve   ·   journalctl --user -u telar-serve -f

[Unit]
Description=telar serve: la API, la página y el nodo del bus de esta máquina
Documentation=https://github.com/nicorivas/telar
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
Environment=PATH={path}
Environment=PYTHONUNBUFFERED=1
{espera}ExecStart={telar} {" ".join(args)}
# al pararlo, solo el proceso principal: los hilos que abrió (el servidor tmux, si lo levantó él) viven en su grupo
KillMode=process
Restart=always
RestartSec=5
NoNewPrivileges=yes

[Install]
WantedBy=default.target
"""


#: cómo trata macOS al servicio. Sin decirlo, launchd le frena el disco (`man launchd.plist`, ProcessType: «throttling its
#: CPU usage and I/O bandwidth»): con las carpetas fuera del caché, 33 ms cada una contra 0,4 de un proceso de la terminal, y
#: `/proyectos`, que recorre todas las de las unidades, tardaba más de 40 s (19-dic-2026; caliente, 1,2). El servicio
#: contesta lo que la persona mira: va como una aplicación. Desde el proceso no se levanta (setiopolicy_np no lo cambia)
TIPO_LAUNCHD = "Interactive"


def plist_launchd(telar: str, args: list[str], path: str, log: str) -> str:
    programa = "".join(f"<string>{escape(a)}</string>" for a in [telar, *args])
    return f"""\
<?xml version="1.0" encoding="UTF-8"?>
<!-- La escribió `telar instalar`; se puede volver a correr sin romper nada. Ver cómo va: tail -f {escape(log)} -->
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>{ETIQUETA}</string>
  <key>ProgramArguments</key>
  <array>{programa}</array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>{escape(path)}</string>
    <key>PYTHONUNBUFFERED</key><string>1</string>
    <key>LANG</key><string>en_US.UTF-8</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ProcessType</key><string>{TIPO_LAUNCHD}</string>
  <key>StandardOutPath</key><string>{escape(log)}</string>
  <key>StandardErrorPath</key><string>{escape(log)}</string>
</dict>
</plist>
"""


def ruta_servicio() -> Path:
    if sys.platform == "darwin":
        return Path.home() / "Library" / "LaunchAgents" / f"{ETIQUETA}.plist"
    base = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
    return base / "systemd" / "user" / "telar-serve.service"


def pagina_actual(texto: str) -> dict[str, str]:
    """Cómo sirve su página el servicio que ya está escrito (su `ExecStart`, o los `<string>` del plist): `web_socket`,
    `web_url` y `web_puerto`, los que tenga. Volver a correr `telar instalar` sin esas banderas no las pierde: un telar
    alojado detrás de la puerta de un servidor (telar.puerta) no puede pasar a escuchar en un puerto propio, que es el
    de la página de la persona dueña del servidor."""
    import re

    palabras = re.findall(r"<string>([^<]*)</string>", texto) if "<plist" in texto else \
        next((l.split("=", 1)[1].split() for l in texto.splitlines() if l.startswith("ExecStart=")), [])
    salida = {}
    for bandera, clave in (("--web-socket", "web_socket"), ("--web-url", "web_url"), ("--web-puerto", "web_puerto")):
        if bandera in palabras and palabras.index(bandera) + 1 < len(palabras):
            salida[clave] = palabras[palabras.index(bandera) + 1].strip("'\"")
    return salida


def pagina_del_servicio() -> dict[str, str]:
    """Lo de `pagina_actual` del servicio de esta máquina; vacío si no hay."""
    try:
        return pagina_actual(ruta_servicio().read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError):
        return {}


def servicio(*, nodo: bool, equipo: bool, telar: str = "", path: str = "", web_puerto: int = 0,
             web_socket: str = "", web_url: str = "") -> tuple[Path, str]:
    """(dónde, qué) del servicio de esta máquina. `web_puerto`: el de la página, si no es el de siempre.
    `web_socket` y `web_url`: la página detrás de una puerta, o con un https delante (`argumentos`)."""
    telar = telar or ejecutable()
    path = path or ruta_path()
    args = argumentos(nodo=nodo, equipo=equipo, web_puerto=web_puerto, web_socket=web_socket, web_url=web_url)
    if sys.platform == "darwin":
        log = str(Path.home() / "Library" / "Logs" / "telar-serve.log")
        return ruta_servicio(), plist_launchd(telar, args, path, log)
    return ruta_servicio(), unidad_systemd(telar, args, path, esperar_tailscale=bool(shutil.which("tailscale")))


def bloque_bus(url: str, token: str, persona: str = "", administra: str = "") -> str:
    lineas = ["", "# el bus entre tus máquinas (lo escribió `telar instalar --bus`)", "[bus]", f'url = "{url}"',
              f'token = "{token}"']
    if persona:
        lineas.append(f'persona = "{persona}"')
    if administra and administra != persona:
        lineas.append(f'administra = "{administra}"')
    return "\n".join(lineas) + "\n"


def escribir_si_cambia(ruta: Path, texto: str) -> bool:
    """Escribe si no existe o si cambió. True si escribió."""
    if ruta.exists() and ruta.read_text(encoding="utf-8") == texto:
        return False
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_suffix(ruta.suffix + ".tmp")
    tmp.write_text(texto, encoding="utf-8")
    os.replace(tmp, ruta)
    return True
