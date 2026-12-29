"""Lo que una máquina le entrega a otra por el bus: un aviso en pantalla, un archivo en su carpeta de
entrada y un documento abierto en su navegador. Reemplaza a los verbos `notificar` y `archivo` de la puerta
(telar.enlace), que iban por ssh.

    telar aviso "terminó" --titulo telar          a las otras máquinas en línea (o a una: --a laptop)
    telar archivo foto.png --a laptop             a la carpeta de entrada de esa máquina
    telar abrir informe.html                      en el navegador de la persona: aquí si hay escritorio, si no en
                                                  las otras máquinas en línea que lo tengan (o en una: --en laptop)

Abrir no manda una dirección cualquiera: manda la ruta del archivo, y la máquina que lo abre arma la dirección de su
propia página (`/ver?ruta=…`, el visor de ese archivo a todo el ancho, con sus comentarios). Lo que otra máquina pide
nunca abre otra cosa que esa página.

Lo que llega es dato de otra máquina: el nombre del archivo se limpia y nunca escapa de la carpeta de
entrada, un archivo nunca pisa a otro, los tamaños tienen tope, y el texto de un aviso va al programa
que lo muestra por variables de entorno, no dentro de su guion.
"""

from __future__ import annotations

import base64
import os
import re
import shutil
import subprocess
import sys
import time
import uuid
from pathlib import Path

#: un aviso, en caracteres
MAX_AVISO = 500
#: un archivo por el bus, en bytes: un mensaje de NATS lleva hasta 1 MB, y en base64 el archivo crece un tercio
MAX_ARCHIVO = 700 * 1024            # lo que cabe en un mensaje del bus: el tamaño de un trozo
MAX_TOTAL = 25 * 1024 * 1024        # un archivo entero, mandado en trozos


class ErrorDeEntrega(Exception):
    """Lo que llegó no se puede entregar. El mensaje es lo que se le dice a quien lo mandó."""


def nombre_de_archivo(crudo: str) -> str:
    """El nombre que puede tener un archivo que llega: sin carpetas, sin puntos delante, sin rarezas."""
    base = os.path.basename(crudo.replace("\\", "/"))
    limpio = re.sub(r"[^A-Za-z0-9._ -]+", "_", base).strip(" .")[:100]
    return limpio or "archivo"


def carpeta_de_entrada(config) -> Path:
    """`[bus] entrada` (o, de antes, `[enlace] entrada`); por defecto `~/telar-entrada`."""
    return Path(getattr(config.bus, "entrada", "") or getattr(config.puerta, "entrada", "") or "~/telar-entrada").expanduser()


def guardar_archivo(config, nombre: str, datos: bytes, *, tope: int | None = None) -> Path:
    """Deja el archivo en la carpeta de entrada. Nunca pisa uno que ya esté: agrega -1, -2…"""
    tope = tope or MAX_ARCHIVO
    if len(datos) > tope:
        raise ErrorDeEntrega(f"el archivo pesa más de {tope // 1024} KB")
    if not datos:
        raise ErrorDeEntrega("el archivo llegó vacío")
    carpeta = carpeta_de_entrada(config)
    carpeta.mkdir(parents=True, exist_ok=True, mode=0o700)
    limpio = nombre_de_archivo(nombre)
    raiz, punto, ext = limpio.rpartition(".")
    base, sufijo = (raiz, punto + ext) if raiz else (limpio, "")
    for n in range(0, 1000):
        destino = carpeta / (limpio if n == 0 else f"{base}-{n}{sufijo}")
        try:
            fd = os.open(destino, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)  # EXCL: si ya está, no lo toca
        except FileExistsError:
            continue
        with os.fdopen(fd, "wb") as f:
            f.write(datos)
        return destino
    raise ErrorDeEntrega("no encontré un nombre libre para ese archivo")


def mostrar_aviso(titulo: str, texto: str) -> dict:
    """Un aviso en la pantalla de esta máquina (macOS: osascript; Linux: notify-send)."""
    texto = texto.strip()[:MAX_AVISO]
    if not texto:
        raise ErrorDeEntrega("no hay texto que mostrar")
    titulo = (titulo or "telar")[:60]
    # el texto va por variables de entorno, no dentro del guion: no hay nada que escapar
    entorno = {**os.environ, "TELAR_TEXTO": texto, "TELAR_TITULO": titulo}
    if sys.platform == "darwin" and shutil.which("osascript"):
        orden = ["osascript", "-e", 'display notification (system attribute "TELAR_TEXTO") '
                 'with title (system attribute "TELAR_TITULO")']
    elif shutil.which("notify-send"):
        orden = ["notify-send", "--", titulo, texto]
    else:
        raise ErrorDeEntrega("esta máquina no sabe mostrar avisos")
    r = subprocess.run(orden, env=entorno, capture_output=True, text=True, timeout=10)
    if r.returncode != 0:
        raise ErrorDeEntrega(f"el aviso no salió: {(r.stderr or '').strip()[-200:]}")
    return {"titulo": titulo, "caracteres": len(texto)}


# ── abrir un documento en el navegador de la persona ──

def escritorio() -> bool:
    """Si esta máquina tiene dónde mostrar un navegador: macOS, o un Linux con pantalla (no un servidor por ssh)."""
    if sys.platform == "darwin":
        return bool(shutil.which("open"))
    return bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")) and bool(shutil.which("xdg-open"))


def _salud() -> dict:
    """Lo que dice el `telar serve` de aquí en `/salud`, por su socket; {} si no contesta."""
    import http.client
    import json
    import socket

    from telar import api

    class _PorSocket(http.client.HTTPConnection):
        def connect(self):
            self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            self.sock.settimeout(3)
            self.sock.connect(str(api.socket_por_defecto()))

    try:
        c = _PorSocket("telar", timeout=3)
        c.request("GET", "/salud")
        r = c.getresponse()
        salud = json.loads(r.read() or b"{}") if r.status == 200 else {}
        return salud if isinstance(salud, dict) else {}
    except (OSError, ValueError, http.client.HTTPException):
        return {}


def entrada_de_aqui() -> str:
    """La dirección por la que la persona entra a la página de esta máquina desde cualquiera de las suyas, para un enlace
    que se le da: la puerta, en un servidor que tiene una (`entrada` de `/salud` o, si `telar serve` no contesta, la de su
    servicio); si no, `pagina_de_aqui`."""
    from telar import instalacion, puerta

    salud = _salud()
    if salud:
        return str(salud.get("entrada") or "").rstrip("/") or pagina_de_aqui(salud)
    como = instalacion.pagina_del_servicio()
    return como.get("web_url", "").rstrip("/") or puerta.entrada(como.get("web_socket", "")) or pagina_de_aqui(salud)


def pagina_de_aqui(salud: dict | None = None) -> str:
    """La dirección de la página de esta máquina para abrirla en su propio navegador: la que dice el `telar serve` que
    corre (`salud`, su `/salud`; `web_url` antes que la de su puerto), o la de costumbre (la de su servicio, o la IP de
    Tailscale en el puerto de siempre). No la de la puerta, que no deja entrar desde el servidor mismo: para un enlace,
    `entrada_de_aqui`."""
    salud = _salud() if salud is None else salud
    web = str(salud.get("web_url") or salud.get("web") or "")
    if web:
        return web.rstrip("/")
    from telar import instalacion
    from telar.ordenes.instalar import direccion_pagina

    return direccion_pagina(url=instalacion.pagina_del_servicio().get("web_url", ""))[0]


def direccion_ver(base: str, ruta: str) -> str:
    """La dirección del visor de `ruta` (a todo el ancho) en la página `base`."""
    from urllib.parse import quote

    return f"{base.rstrip('/')}/ver?ruta={quote(ruta, safe='/:~')}"


def abrir_aqui(config, ruta: str, maquina: str = "") -> dict:
    """Abre en el navegador de esta máquina el visor de `ruta`, un archivo de `maquina` (esta, si no se dice): la
    página de aquí lo lee por el bus si es de otra. {url}."""
    from telar import bus as mod_bus

    if not escritorio():
        raise ErrorDeEntrega("esta máquina no tiene escritorio donde abrir un navegador")
    try:
        yo = mod_bus.maquina(config)
    except Exception:  # noqa: BLE001 - sin [bus]: la de aquí
        yo = ""
    url = direccion_ver(pagina_de_aqui(), ruta if not maquina or maquina == yo else f"{maquina}:{ruta}")
    orden = ["open", url] if sys.platform == "darwin" else ["xdg-open", url]
    r = subprocess.run(orden, capture_output=True, text=True, timeout=15)
    if r.returncode != 0:
        raise ErrorDeEntrega(f"el navegador no abrió: {(r.stderr or '').strip()[-200:]}")
    return {"url": url}


def abrir(config, ruta: str, maquina: str = "", *, en: str = "") -> dict:
    """Abre el visor de `ruta` (un archivo de `maquina`; esta, si no se dice) en el navegador de la persona: en la
    máquina `en`; si no se dice, aquí si hay escritorio, y si no en las otras máquinas en línea (las que no tienen
    escritorio lo dicen y no abren nada). {máquina: {"url": …} o {"error": …}}."""
    from telar import bus as mod_bus

    hay_bus = mod_bus.hay_bus(config)
    yo = mod_bus.maquina(config) if hay_bus else ""
    if en and en != yo or not en and not escritorio():
        if not hay_bus:
            raise ErrorDeEntrega("esta máquina no tiene escritorio, y sin bus no hay otra donde abrirlo: [bus] url en la "
                                 "configuración")
        destinos = [en] if en else _otras_en_linea(config)
        if not destinos:
            raise ErrorDeEntrega("esta máquina no tiene escritorio y no hay otra en línea donde abrirlo")
        salida = {}
        for m in destinos:
            r = mod_bus.pedir(config, m, "abrir", {"ruta": ruta, "maquina": maquina or yo}, espera=20)
            salida[m] = {"url": r.get("url", "")} if r.get("ok") else {"error": r.get("error", "no respondió")}
        return salida
    try:
        return {yo or "aquí": abrir_aqui(config, ruta, maquina)}
    except (OSError, subprocess.TimeoutExpired) as e:
        raise ErrorDeEntrega(str(e)) from e


def recibir_abrir(config, p: dict) -> dict:
    """Lo que hace el nodo cuando otra máquina le pide abrir un documento: el visor de esa ruta en su propia página,
    nunca otra dirección."""
    ruta, maquina = str(p.get("ruta") or ""), str(p.get("maquina") or "")
    if not ruta or "\x00" in ruta or len(ruta) > 4096:
        return {"ok": False, "error": "¿qué archivo?"}
    try:
        return {"ok": True, **abrir_aqui(config, ruta, maquina)}
    except (ErrorDeEntrega, OSError, subprocess.TimeoutExpired) as e:
        return {"ok": False, "error": str(e)}


# ── del lado de quien manda ──

def _otras_en_linea(config) -> list[str]:
    """Las otras máquinas de esta persona que publicaron su foto y siguen en línea."""
    from telar import bus as mod_bus
    from telar import espejo

    yo = mod_bus.maquina(config)
    return [f["nombre"] for f in espejo.leer_todos(config) if f.get("en_linea") and f.get("nombre") != yo]


def aviso(config, texto: str, *, titulo: str = "telar", a: str = "") -> dict:
    """El aviso en la máquina `a`, o en todas las otras que están en línea. {máquina: "" o el error}."""
    from telar import bus as mod_bus

    if not mod_bus.hay_bus(config):
        raise ErrorDeEntrega("sin bus no hay a quién avisar: [bus] url en la configuración")
    destinos = [a] if a else _otras_en_linea(config)
    salida = {}
    for m in destinos:
        r = mod_bus.pedir(config, m, "aviso", {"titulo": titulo, "texto": texto[:MAX_AVISO]}, espera=15)
        salida[m] = "" if r.get("ok") else r.get("error", "no respondió")
    return salida


def archivo(config, ruta: Path, *, a: str, nombre: str = "") -> dict:
    """El archivo en la carpeta de entrada de la máquina `a`: {ruta, bytes} allá, y `direccion`, la ruta con la máquina
    delante (`laptop:~/telar-entrada/x.html`, con `~` si la de allá lo dice): la que hay que escribir para nombrarlo, porque
    la ruta sola, escrita aquí, se busca aquí."""
    from telar import bus as mod_bus

    datos = Path(ruta).expanduser().read_bytes()
    if len(datos) > MAX_TOTAL:
        raise ErrorDeEntrega(f"por el bus va hasta {MAX_TOTAL // 1024 // 1024} MB; para más, git o el panel")
    nombre = nombre or Path(ruta).name
    trozos = [datos[i:i + MAX_ARCHIVO] for i in range(0, len(datos), MAX_ARCHIVO)] or [b""]
    carga = {"nombre": nombre}
    if len(trozos) > 1:
        carga.update(id=uuid.uuid4().hex, total=len(trozos), bytes=len(datos))
    r: dict = {}
    for n, t in enumerate(trozos):
        r = mod_bus.pedir(config, a, "archivo", {**carga, "parte": n, "datos": base64.b64encode(t).decode("ascii")}, espera=30)
        if not r.get("ok"):
            raise ErrorDeEntrega(f"{a}: {r.get('error', 'no respondió')}")
    alla = r.get("ruta", "")
    return {"ruta": alla, "bytes": len(datos), "direccion": f"{a}:{r.get('corta') or alla}" if alla else ""}


# ── del lado de quien recibe (lo que responde el nodo) ──

def recibir_aviso(p: dict) -> dict:
    try:
        return {"ok": True, **mostrar_aviso(str(p.get("titulo", "telar")), str(p.get("texto", "")))}
    except (ErrorDeEntrega, OSError, subprocess.TimeoutExpired) as e:
        return {"ok": False, "error": str(e)}


def _parcial(config, p: dict, trozo: bytes) -> bytes | None:
    """Junta los trozos de un archivo grande; devuelve el archivo entero con el último, y None antes."""
    ident = str(p.get("id", ""))
    if not re.fullmatch(r"[0-9a-f]{32}", ident):
        raise ErrorDeEntrega("trozo sin identificador válido")
    parte, total = int(p.get("parte", 0)), int(p.get("total", 1))
    if not 0 <= parte < total or total * MAX_ARCHIVO > MAX_TOTAL + MAX_ARCHIVO:
        raise ErrorDeEntrega("trozo fuera de rango")
    carpeta = carpeta_de_entrada(config) / ".parciales"
    carpeta.mkdir(parents=True, exist_ok=True, mode=0o700)
    ahora = time.time()
    for viejo in carpeta.glob("*.parte"):  # lo abandonado hace más de una hora
        if ahora - viejo.stat().st_mtime > 3600:
            viejo.unlink(missing_ok=True)
    archivo_parcial = carpeta / f"{ident}.parte"
    if parte == 0:
        archivo_parcial.write_bytes(b"")
    elif not archivo_parcial.exists() or archivo_parcial.stat().st_size != parte * MAX_ARCHIVO:
        raise ErrorDeEntrega("faltó un trozo anterior; se manda de nuevo")
    with open(archivo_parcial, "ab") as f:
        f.write(trozo)
    if parte < total - 1:
        return None
    datos = archivo_parcial.read_bytes()
    archivo_parcial.unlink(missing_ok=True)
    return datos


def recibir_archivo(config, p: dict) -> dict:
    try:
        datos = base64.b64decode(str(p.get("datos", "")), validate=True)
        if p.get("id"):
            datos = _parcial(config, p, datos)
            if datos is None:
                return {"ok": True, "parcial": True}
        destino = guardar_archivo(config, str(p.get("nombre", "archivo")), datos, tope=MAX_TOTAL)
    except (ErrorDeEntrega, ValueError, OSError) as e:
        return {"ok": False, "error": str(e)}
    casa = Path.home().resolve()
    corta = "~/" + str(destino.resolve().relative_to(casa)) if casa in destino.resolve().parents else str(destino)
    return {"ok": True, "ruta": str(destino), "corta": corta, "bytes": len(datos)}
