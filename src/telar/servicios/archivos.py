"""Leer y escribir archivos de esta máquina desde la página (el dashboard en el navegador), con límites.

En VS Code el dashboard lee el disco directo (el README de un proyecto, la
preparación de una reunión, la página y la memoria de un lienzo). En el navegador no hay disco: lo pide aquí.

- **Leer**: cualquier archivo de esta máquina, salvo lo secreto (`secreto`). Un clic en una ruta ya es la decisión
  de la persona, y la página ya le da una terminal: negar la lectura no protegería casi nada y molestaría siempre.
  Lo secreto no se lee nunca, ni bajo la raíz: las llaves y credenciales de la carpeta personal (`~/.ssh`,
  `~/.gnupg`, `~/.aws`…), los archivos que por su nombre son llaves (`.env`, `id_ed25519`, `*.pem`…) y las de
  telar (la llave de la página, el token del bus). Lo que pide **otra máquina** por el bus (`leer_para_otra`)
  tampoco puede leer lo que veta `[bus] no_leer` (los hilos que otra máquina no lee, y sus archivos).
  Leer no es recorrer: el visor recorre sin salirse una carpeta conocida (`base_de`: la raíz del repositorio
  (`[telar] raiz`), uno de `[repos]`, la carpeta de un hilo de esta máquina, o una carpeta de telar, como la de
  entrada), y de lo demás, la carpeta donde está. `leer` (un README, la memoria de un lienzo), hasta 2 MB; lo que
  el visor muestra o se baja entero no tiene tope: `abrir_entero`, y de otra máquina, `traer`, por trozos del bus.
- **Buscar**: los `.md` de una carpeta de la raíz, hasta tres niveles (sin ocultos, `node_modules` ni
  `assets`), con su fecha: para encontrar la preparación o la minuta más reciente de una reunión.
- **Escribir**: la memoria de un lienzo, un `.json` válido bajo la raíz, declarado como `memoria` de
  una app o nombrado por una página entregada, hasta 4 MB, de una vez (temporal y rename).
- **Editar un .md** (`escribir_md`, el visor de la página en modo editar): un `.md` que ya existe bajo la raíz,
  nada fuera de ella (ni un repo de `[repos]`, ni la carpeta de un hilo que no cae en la raíz), hasta lo que el
  visor muestra entero (telar.servicios.documentos, `TOPE_MOSTRAR`), en UTF-8. Lleva la `version` de lo que se abrió (`version_de`: el sha256 de sus bytes, la que da el visor al leerlo):
  si el archivo cambió en el disco desde entonces (un agente, otro editor), se niega con 409 y no lo toca. Se
  escribe en su lugar (el mismo archivo, el mismo inodo, sin temporal ni rename), con un candado (`flock`) entre
  comparar y escribir: quien lo vigila (un servidor de desarrollo, un editor) ve un cambio del archivo de siempre.
  Lo que guarda la persona en el visor (`visor`) queda en un commit de ese archivo solo, y el hilo dueño del documento
  recibe un aviso (telar.ediciones_visor). En otra máquina, su nodo, por el bus (`archivo-escribir`), con sus límites.
- **Cambiar un fragmento** (`escribir_fragmento`): lo mismo, pero solo un párrafo, un título, un ítem, un bloque de código
  o una celda (telar.fragmento): el resto queda byte a byte. Si el archivo cambió desde que se abrió y el fragmento
  no, se pone sobre lo nuevo; si el fragmento también cambió, 409 con lo que dice ahora. Lo que escribe un programa
  (telar.generados) no se cambia: 403. En otra máquina, `archivo-fragmento`.

- **En otra máquina**: `leer_en` con `maquina` se lo pide al nodo de esa máquina por el bus, que lo lee con
  sus propios límites (su raíz, sus repos, sus apps): el visor de la página abre `servidor:docs/x.md` sin
  copiarlo antes.
- **Dejar en la entrada**: lo que se arrastra a la terminal de un hilo (web/terminal.ts) y el hilo no puede
  leer donde está. Va a la carpeta de entrada de la máquina del hilo: aquí, la de `[bus] entrada` (por
  defecto `~/telar-entrada`); en otra, su entrada. Son los bytes que sube la página (`desde_bytes`), o un
  archivo de esta máquina nombrado por su ruta (`desde_ruta`), que a un hilo de otra máquina se le lleva por
  el bus (`telar archivo`, hasta 25 MB: llega a cualquier máquina de la persona) o, si no hay bus o es más
  grande, por ssh (`imagen.subir`, con el `destino` de `[remotos]`). Del nombre
  queda solo el último tramo, sin separadores ni caracteres de control; si ya hay uno igual, `-2`, `-3`…:
  nunca se pisa nada. Hasta 200 MB.

Escribir sigue siendo solo bajo la raíz (salvo la memoria de un lienzo que declara una app).

Lo usan `GET /archivos`, `GET /archivos/md`, `PUT /archivos`, `PUT /archivos/md` y `POST /archivos/entrada` de la API; detrás de la
llave de la página (y las escrituras, del mismo origen).
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import tempfile
from pathlib import Path
from typing import BinaryIO

from pydantic import BaseModel

from telar import cambios
from telar.servicios import ErrorDeServicio

TOPE_LEER = 2 * 1024 * 1024
TOPE_ESCRIBIR = 4_000_000
TOPE_ENTRADA = 200 * 1024 * 1024
#: el nombre más largo que se deja en la entrada, en bytes (los sistemas de archivos aceptan 255)
LARGO_NOMBRE = 200
NO_ENTRAR = {"node_modules", "assets"}

#: los lienzos (página y memoria) que nombraron las páginas que entregó esta API: se pueden leer, y su
#: memoria escribir, aunque estén fuera de la raíz. Lo que telar mismo entregó, nada que pida la página.
_de_paginas: dict[str, set[Path]] = {"archivo": set(), "memoria": set()}


def anotar_lienzos(pagina):
    """Recuerda los lienzos de una página que la API va a entregar; la devuelve tal cual."""
    for b in getattr(pagina, "bloques", None) or []:
        lienzo = b.get("lienzo") if isinstance(b, dict) else None
        if not isinstance(lienzo, dict):
            continue
        for campo in ("archivo", "memoria"):
            v = lienzo.get(campo)
            if isinstance(v, str) and v:
                _de_paginas[campo].add(Path(v).expanduser().resolve())
    return pagina


class Archivo(BaseModel):
    ruta: str
    texto: str
    mtime: float
    recortado: bool = False


    maquina: str = ""  # dónde se leyó, si fue en otra máquina


class Hallado(BaseModel):
    ruta: str
    mtime: float


class Hallados(BaseModel):
    archivos: list[Hallado]


class Escrito(BaseModel):
    ruta: str
    bytes: int


class EscritoMd(BaseModel):
    """Un .md guardado desde el visor: dónde, cuánto, y la versión que tiene ahora (la que manda el próximo guardado)."""

    ruta: str
    bytes: int
    version: str
    maquina: str = ""  # dónde se escribió, si fue en otra máquina
    aviso: str = ""  # lo que la persona tiene que saber de su commit (que no lo hubo, y por qué); "" si quedó en uno
    movido: bool = False  # un fragmento: el archivo había cambiado desde que se abrió, y se puso sobre lo nuevo


def _raiz(ctx) -> Path:
    return Path(ctx.config.raiz).expanduser().resolve()


def _de_apps(ctx, campo: str) -> set[Path]:
    salida = set()
    for a in getattr(ctx.config, "apps", ()):
        v = getattr(a, campo, "")
        if v:
            salida.add(Path(v).expanduser().resolve())
    return salida | _de_paginas[campo]


def _resolver(ctx, ruta: str) -> Path:
    if not ruta or "\x00" in ruta:
        raise ErrorDeServicio("¿qué archivo?", 422)
    p = Path(ruta).expanduser()
    if not p.is_absolute():
        p = _raiz(ctx) / p
    return p.resolve()


def _bajo_raiz(ctx, p: Path) -> bool:
    try:
        p.relative_to(_raiz(ctx))
        return True
    except ValueError:
        return False


def _dentro(p: Path, base: Path) -> bool:
    return p == base or base in p.parents


def _de_repos(ctx) -> list[Path]:
    from telar.perfil import carpeta_de_repo

    return [carpeta_de_repo(ctx.config, r) for r in getattr(ctx.config, "repos", ()) or ()]


def carpetas_de_hilos(ctx) -> list[Path]:
    """Las carpetas de los hilos de esta máquina que telar conoce, resueltas: la de cada vínculo y el worktree de
    cada hijo con rama (telar.ramas). Las de un hilo de otra máquina no: esa ruta es de allá. Tampoco una que
    abarca demasiado (la raíz del disco, la carpeta personal o una de más arriba): con ella se leería todo, las
    credenciales también."""
    config = ctx.config
    if not getattr(config, "estado", None):
        return []
    from telar import estado as mod_estado

    try:
        est = mod_estado.abrir(config)
        crudas = [*est.vinculos_de_aqui().values(), *(str(v.get("ruta") or "") for v in est.ramas().values())]
    except (mod_estado.ErrorDeEstado, OSError):
        return []
    raiz, casa = _raiz(ctx), Path.home().resolve()
    salida: list[Path] = []
    for c in crudas:
        if not c:
            continue
        p = Path(c).expanduser()
        p = (p if p.is_absolute() else raiz / p).resolve()
        if p != casa and p not in casa.parents and p not in salida:
            salida.append(p)
    return salida


def carpetas_de_telar(ctx) -> list[Path]:
    """Las carpetas que llena telar mismo, resueltas: la de entrada (`[bus] entrada`, por defecto `~/telar-entrada`:
    lo que llega por `telar archivo` y lo que se arrastra a un hilo) y `~/telar-entrada`, donde deja lo suyo la copia
    por ssh (`telar imagen`) aunque la entrada de la máquina sea otra. Se leen y se recorren siempre."""
    from telar.entrega import carpeta_de_entrada

    casa = Path.home().resolve()
    salida: list[Path] = []
    try:
        entrada = carpeta_de_entrada(ctx.config)
    except AttributeError:  # una configuración sin `[bus]` ni `[enlace]` (una prueba): la de fábrica
        entrada = Path("~/telar-entrada").expanduser()
    for c in (entrada, Path("~/telar-entrada").expanduser()):
        try:
            p = c.resolve()
        except (OSError, RuntimeError):
            continue
        if p != casa and p not in casa.parents and p not in salida:
            salida.append(p)
    return salida


def base_de(ctx, p: Path) -> Path | None:
    """La carpeta conocida que contiene `p` (ya resuelta), la que el visor recorre sin salirse y donde se comenta: la
    raíz; si no, uno de `[repos]`; si no, la carpeta de un hilo de aquí (`carpetas_de_hilos`); si no, una de telar
    (`carpetas_de_telar`). De varias, la más amplia. None si ninguna: se lee igual (salvo lo secreto), pero escribir
    sigue siendo solo bajo la raíz."""
    grupos = (lambda: [_raiz(ctx)], lambda: _de_repos(ctx), lambda: carpetas_de_hilos(ctx), lambda: carpetas_de_telar(ctx))
    for grupo in grupos:
        if dentro := [b for b in grupo() if _dentro(p, b)]:
            return min(dentro, key=lambda b: len(b.parts))
    return None


# ── lo secreto: lo que la página no lee nunca ───────────────────────────────────────────────────────────────────

#: las carpetas y archivos de la carpeta personal que guardan llaves y credenciales: no se leen, ni lo de adentro
SECRETO_EN_CASA = (".ssh", ".gnupg", ".aws", ".azure", ".kube", ".docker", ".password-store", ".netrc", ".pgpass",
                   ".git-credentials", ".npmrc", ".pypirc", ".config/gh", ".config/gcloud", ".config/op",
                   ".local/share/keyrings", "Library/Keychains", ".claude/.credentials.json")
#: los archivos que por su nombre son una llave, estén donde estén
NOMBRES_SECRETOS = frozenset({".env", ".netrc", ".pgpass", ".git-credentials", "id_rsa", "id_dsa", "id_ecdsa",
                              "id_ed25519", "credentials.json", "token.json"})
#: y por su extensión (`.llave` y `.token`: las de telar, la llave de la página y el token del bus)
SUFIJOS_SECRETOS = (".pem", ".p12", ".pfx", ".jks", ".keystore", ".llave", ".token")
#: un `.env.algo` es secreto, salvo los de muestra
ENV_DE_MUESTRA = (".example", ".sample", ".template", ".dist")


def _llaves_de_telar(ctx) -> set[Path]:
    """Las llaves de telar de esta máquina, resueltas: la de la página y el archivo del token del bus."""
    salida = set()
    try:
        from telar.api_web import ruta_llave

        salida.add(ruta_llave().resolve())
    except Exception:  # noqa: BLE001 - sin la página instalada, no hay su llave
        pass
    token = getattr(getattr(ctx.config, "bus", None), "token", "")
    if token:
        try:
            salida.add(Path(token).expanduser().resolve())
        except (OSError, RuntimeError):
            pass
    return salida


def secreto(ctx, p: Path) -> str:
    """Por qué `p` (ya resuelta: un enlace que apunta a una llave cuenta como la llave) es secreto, dicho para la
    persona; "" si no lo es. Vale en cualquier parte, también bajo la raíz."""
    casa = Path.home().resolve()
    try:
        partes = p.relative_to(casa).parts
    except ValueError:
        partes = ()
    for s in SECRETO_EN_CASA:
        tramos = tuple(s.split("/"))
        if partes[:len(tramos)] == tramos:
            return f"~/{s} guarda llaves y credenciales: no se lee desde la página"
    n = p.name
    if n in NOMBRES_SECRETOS or n.lower().endswith(SUFIJOS_SECRETOS) or (
            n.startswith(".env.") and not n.lower().endswith(ENV_DE_MUESTRA)):
        return f"{n} es una llave, por su nombre: no se lee desde la página"
    if p in _llaves_de_telar(ctx):
        return "es una llave de telar: no se lee desde la página"
    return ""


def historia_no_leer(ctx) -> tuple[str, ...]:
    """Los patrones de `[bus] no_leer` (y, de antes, `[enlace] no_leer`: telar.historia.no_leer)."""
    c = ctx.config
    return tuple(dict.fromkeys([*getattr(getattr(c, "bus", None), "no_leer", ()),
                                *getattr(getattr(c, "puerta", None), "no_leer", ())]))


def vetado(ctx, p: Path) -> bool:
    """Si otra máquina no puede leer `p` (ya resuelta): lo veta `[bus] no_leer`, con los mismos patrones que vetan un
    hilo (telar.historia.vetado), contra su ruta desde la raíz y contra la entera."""
    from telar import historia

    patrones = historia_no_leer(ctx)
    if not patrones:
        return False
    raiz = _raiz(ctx)
    formas = [str(p)]
    if _dentro(p, raiz):
        formas.insert(0, os.path.relpath(p, raiz))
    return any(historia.vetado(patrones, "", f) for f in formas)


def legible(ctx, p: Path) -> bool:
    """Si la página puede leer `p` (ya resuelta): todo, salvo lo secreto."""
    return not secreto(ctx, p)


def _legible_o_error(ctx, p: Path, ruta: str, de_otra: bool) -> None:
    """Se niega con 403 si `p` es secreto o, pedido por otra máquina, lo veta `[bus] no_leer`."""
    if razon := secreto(ctx, p):
        raise ErrorDeServicio(f"{ruta}: {razon}", 403)
    if de_otra and vetado(ctx, p):
        raise ErrorDeServicio(f"{ruta}: no se lee desde otra máquina ([bus] no_leer)", 403)


def leer(ctx, ruta: str, *, de_otra: bool = False) -> Archivo:
    p = _resolver(ctx, ruta)
    _legible_o_error(ctx, p, ruta, de_otra)
    if not p.is_file():
        raise ErrorDeServicio(f"no hay {ruta}", 404)
    try:
        with open(p, "rb") as f:
            datos = f.read(TOPE_LEER + 1)
    except PermissionError as e:
        raise ErrorDeServicio(f"{ruta}: no tengo permiso para leerlo", 403) from e
    return Archivo(ruta=str(p), texto=datos[:TOPE_LEER].decode("utf-8", "replace"), mtime=p.stat().st_mtime,
                   recortado=len(datos) > TOPE_LEER)


def leer_en(ctx, ruta: str, maquina: str = "") -> Archivo:
    """`leer`, en esta máquina o en `maquina` (por el bus, a su nodo). Una ruta `máquina:ruta` también vale."""
    from telar import bus as mod_bus

    if not maquina and (m := re.match(r"([A-Za-z0-9][\w-]*):(?!//)(.+)", ruta)):
        maquina, ruta = m.group(1), m.group(2)
    if not maquina or not mod_bus.hay_bus(ctx.config) or maquina == mod_bus.maquina(ctx.config):
        return leer(ctx, ruta)
    r = mod_bus.pedir(ctx.config, maquina, "archivo-leer", {"ruta": ruta}, espera=20)
    if not r.get("ok"):
        raise ErrorDeServicio(r.get("error") or f"{maquina} no pudo leer {ruta}", int(r.get("codigo") or 502))
    return Archivo(**{**r["archivo"], "maquina": maquina})


def leer_para_otra(ctx, pedido: dict) -> dict:
    """Lo que responde el nodo a `archivo-leer`: el archivo, o el error con su código. Con `documento`, lo que
    muestra el visor (telar.servicios.documentos): el archivo o la carpeta, con los archivos de al lado. Un nodo
    de antes no lo conoce y contesta solo el archivo: quien pide se las arregla con eso. Con `resolver`, dónde está
    un archivo que nombró un agente (telar.servicios.resolver). Lo pide otra máquina: lo que veta `[bus] no_leer`
    no se le da."""
    if isinstance(pedido.get("resolver"), dict):
        from telar.servicios import resolver

        return resolver.para_otra(ctx, pedido["resolver"])
    if pedido.get("documento"):
        from telar.servicios import documentos

        return {"ok": True, "documento": documentos.de_aqui(ctx, str(pedido.get("ruta", "")), de_otra=True).model_dump()}
    try:
        if isinstance(pedido.get("trozo"), dict):
            desde = pedido["trozo"].get("desde", 0)
            if not isinstance(desde, int) or desde < 0:
                raise ErrorDeServicio("¿desde dónde?", 422)
            return {"ok": True, "trozo": trozo(ctx, str(pedido.get("ruta", "")), desde, de_otra=True,
                                               dentro=str(pedido["trozo"].get("dentro") or ""))}
        return {"ok": True, "archivo": leer(ctx, str(pedido.get("ruta", "")), de_otra=True).model_dump()}
    except ErrorDeServicio as e:
        return {"ok": False, "error": str(e), "codigo": e.codigo}


# ── un archivo entero, de aquí o de otra máquina por trozos: lo que no cabe en una respuesta del bus ──────────────

#: un trozo, en bytes del archivo: en base64 crece un tercio (683 KB), y una respuesta del bus lleva hasta 1 MB
TROZO = 512 * 1024
#: cuántos trozos se piden a la vez. Medido el 7-dic-2026 entre el laptop y el servidor: uno solo de 490 KB tarda
#: 250 ms; ocho a la vez, 1 s (125 ms cada uno). Más no rinde: el límite es la red, no la espera
EN_VUELO = 4
#: lo más que se trae de otra máquina para mostrarlo o bajarlo: a los ~4 MB/s medidos, casi un minuto
TOPE_TRAER = 200 * 1024 * 1024


def mb(n: int) -> str:
    """Un tamaño, como se le dice a la persona: «24,1 MB» (o «320 KB» si no llega a uno)."""
    return f"{round(n / 1024)} KB" if n < 1024 * 1024 else f"{n / 1_048_576:.1f}".replace(".", ",") + " MB"


def trozo(ctx, ruta: str, desde: int, *, de_otra: bool = False, dentro: str = "") -> dict:
    """Un trozo de un archivo de aquí (hasta TROZO bytes desde `desde`), con lo que pesa entero y su fecha, para que
    otra máquina lo junte (`traer`). Con los mismos límites que `leer`; con `dentro`, además, solo lo que cae en esa
    carpeta (lo que pide un .html dibujado allá: `alcance_html`). Va comprimido con zlib si así pesa menos (un .md, un
    texto); un .html con imágenes en base64, no. De un .html, también su `alcance`."""
    import base64
    import zlib

    p = _resolver(ctx, ruta)
    _legible_o_error(ctx, p, ruta, de_otra)
    if dentro and not _dentro(p, Path(dentro).expanduser().resolve()):
        raise ErrorDeServicio(f"{ruta}: fuera de la carpeta del .html", 403)
    if not p.is_file():
        raise ErrorDeServicio(f"no hay {ruta}", 404)
    try:
        with open(p, "rb") as f:
            st = os.fstat(f.fileno())
            # más allá del final no hay nada que leer (y Linux no deja saltar tan lejos: EINVAL)
            datos = b""
            if desde < st.st_size:
                f.seek(desde)
                datos = f.read(TROZO)
    except PermissionError as e:
        raise ErrorDeServicio(f"{ruta}: no tengo permiso para leerlo", 403) from e
    apretados = zlib.compress(datos, 6)
    con_zlib = len(apretados) < len(datos) * 0.9
    r = {"ruta": str(p), "bytes": st.st_size, "mtime": st.st_mtime, "desde": desde, "zlib": con_zlib,
         "datos": base64.b64encode(apretados if con_zlib else datos).decode("ascii")}
    if p.suffix.lower() in (".html", ".htm"):
        r["alcance"] = str(alcance_html(ctx, p))
    return r


def alcance_html(ctx, p: Path) -> Path:
    """Lo que un .html dibujado (`p`, ya resuelto) puede cargar a su lado (sus imágenes, su CSS, su JS: lo que nombra
    con rutas relativas): su carpeta, con lo de adentro, y la de arriba, para un `../assets/` de unas láminas. La de
    arriba no si es la raíz de una carpeta conocida (`base_de`: la raíz, un repo, la carpeta de un hilo), la casa o
    `/`: ahí, solo su carpeta. Lo secreto y lo que veta `[bus] no_leer` no se sirven nunca (telar.api,
    `/archivos/carpeta`)."""
    carpeta = p.parent
    arriba = carpeta.parent
    casa = Path.home().resolve()
    base = base_de(ctx, p)
    if arriba == carpeta or arriba == casa or arriba in casa.parents or (base is not None and not _dentro(arriba, base)) \
            or arriba == base or secreto(ctx, arriba):
        return carpeta
    return arriba


def error_del_bus(maquina: str, ruta: str, r: dict) -> ErrorDeServicio:
    """Lo que contestó (o no) el nodo de otra máquina a un pedido que no se pudo, como un error con su código: el que
    dio allá (404, 403…); 504 si no contestó (apagada, sin su nodo); 501 si su telar es de antes y no conoce el
    pedido. `caso_de` lo dice como lo dice el visor."""
    if r.get("codigo"):
        return ErrorDeServicio(r.get("error") or f"{maquina} no pudo leer {ruta}", int(r["codigo"]))
    if r.get("viejo") or r.get("sin_servicio"):
        return ErrorDeServicio(r.get("error") or f"{maquina} tiene un telar de antes", 501)
    return ErrorDeServicio(r.get("error") or f"{maquina} no contestó", 504)


def caso_de(codigo: int) -> str:
    """El caso de una falla del visor (telar.servicios.documentos, `Falla`) que corresponde a un código de error."""
    return {404: "no-existe", 403: "secreto", 504: "no-contesta"}.get(codigo, "no-se-lee")


def traer(ctx, maquina: str, ruta: str, destino: BinaryIO, *, tope: int = TOPE_TRAER, dentro: str = "",
          hasta: int | None = None) -> tuple[str, int]:
    """Un archivo entero de `maquina` (o, con `hasta`, sus primeros bytes, de a trozos enteros), por trozos del bus
    (`archivo-leer` con `trozo`, EN_VUELO a la vez), escrito en `destino` (que tiene que poder saltar: un temporal).
    Devuelve (su ruta allá, lo que pesa entero). Se niega (413) a traer más de `tope`, y (409) si cambió mientras
    llegaba. Con `dentro`, solo lo de esa carpeta (`trozo`). Un nodo de antes no conoce los trozos y contesta el
    archivo hasta 2 MB: eso, si cabe; si no, 501, y que se actualice."""
    import base64
    import zlib
    from concurrent.futures import ThreadPoolExecutor

    from telar import bus as mod_bus

    def pedir(desde: int) -> tuple[dict, bytes]:
        pedido = {"desde": desde, **({"dentro": dentro} if dentro else {})}
        r = mod_bus.pedir(ctx.config, maquina, "archivo-leer", {"ruta": ruta, "trozo": pedido}, espera=30)
        if not r.get("ok"):
            raise error_del_bus(maquina, ruta, r)
        t = r.get("trozo")
        if not isinstance(t, dict):
            a = r.get("archivo") or {}
            if desde or a.get("recortado") or dentro:
                raise ErrorDeServicio(f"{maquina} tiene un telar de antes, que trae hasta 2 MB: actualízalo allá "
                                      "(telar desplegar) para verlo entero", 501)
            # un nodo de antes, y cabe: lo que contestó (su texto, como lo leyó allá)
            texto = str(a.get("texto") or "").encode("utf-8")
            return {"ruta": a.get("ruta") or ruta, "bytes": len(texto), "mtime": a.get("mtime"), "viejo": True}, texto
        datos = base64.b64decode(str(t.get("datos") or ""))
        return t, zlib.decompress(datos) if t.get("zlib") else datos

    primero, datos = pedir(0)
    total, fecha = int(primero.get("bytes") or 0), primero.get("mtime")
    if min(total, hasta or total) > tope:
        raise ErrorDeServicio(f"pesa {mb(total)}: de otra máquina se trae hasta {mb(tope)}; bájalo allá", 413)
    destino.seek(0)
    destino.write(datos)
    desdes = range(0) if primero.get("viejo") else range(TROZO, min(total, hasta or total), TROZO)
    with ThreadPoolExecutor(EN_VUELO) as ex:
        try:
            for desde, (t, d) in zip(desdes, ex.map(pedir, desdes)):
                if int(t.get("bytes") or 0) != total or t.get("mtime") != fecha:
                    raise ErrorDeServicio(f"{ruta} cambió en {maquina} mientras llegaba: vuelve a abrirlo", 409)
                destino.seek(desde)
                destino.write(d)
        except BaseException:
            ex.shutdown(wait=False, cancel_futures=True)
            raise
    destino.truncate(min(total, hasta or total))
    destino.seek(0)
    return str(primero.get("ruta") or ruta), total


def donde_html(ctx, ruta: str, maquina: str = "") -> tuple[str, str, str]:
    """Dónde está un .html, para dibujarlo con lo que carga a su lado: (su máquina, "" si es esta; su ruta entera allá;
    lo que puede cargar, `alcance_html`). De otra máquina se le pregunta a su nodo sin traer nada (un trozo desde
    más allá del final). Un nodo de antes no lo sabe: ("", "", "") con su máquina, y se dibuja sin lo de al lado."""
    alla, ruta = de_que_maquina(ctx, ruta, maquina)
    if not alla:
        p = _resolver(ctx, ruta)
        _legible_o_error(ctx, p, ruta, False)
        if not p.is_file():
            raise ErrorDeServicio(f"no hay {ruta}", 404)
        return "", str(p), str(alcance_html(ctx, p))
    from telar import bus as mod_bus

    r = mod_bus.pedir(ctx.config, alla, "archivo-leer", {"ruta": ruta, "trozo": {"desde": 1 << 62}}, espera=20)
    if not r.get("ok"):
        raise error_del_bus(alla, ruta, r)
    t = r.get("trozo")
    if not isinstance(t, dict) or not t.get("alcance"):
        return alla, "", ""
    return alla, str(t.get("ruta") or ruta), str(t["alcance"])


def de_que_maquina(ctx, ruta: str, maquina: str = "") -> tuple[str, str]:
    """(la otra máquina, la ruta allá) de `ruta` (con «máquina:» delante, o `maquina`); ("", ruta) si es de esta: sin
    máquina, sin bus o la de aquí."""
    from telar import bus as mod_bus

    if not maquina and (m := re.match(r"([A-Za-z0-9][\w-]*):(?!//)(.+)", ruta)):
        maquina, ruta = m.group(1), m.group(2)
    if not maquina or not mod_bus.hay_bus(ctx.config) or maquina == mod_bus.maquina(ctx.config):
        return "", ruta
    return maquina, ruta


def abrir_entero(ctx, ruta: str, maquina: str = "", *, dentro: str = "") -> tuple[BinaryIO, str]:
    """El archivo `ruta` entero, para mandarlo tal cual (un .html dibujado, lo que se baja): de aquí, abierto; de otra
    máquina (`maquina`, o «máquina:» delante), traído por trozos (`traer`) a un temporal. Devuelve (el archivo abierto,
    que cierra quien lo usa; su ruta, en su máquina). Los mismos límites que `leer`, sin tope aquí. Con `dentro` (lo
    que carga un .html dibujado: `alcance_html`), solo lo de esa carpeta, y tampoco lo que veta `[bus] no_leer`."""
    maquina, ruta = de_que_maquina(ctx, ruta, maquina)
    if not maquina:
        p = _resolver(ctx, ruta)
        _legible_o_error(ctx, p, ruta, bool(dentro))
        if dentro and not _dentro(p, Path(dentro).expanduser().resolve()):
            raise ErrorDeServicio(f"{ruta}: fuera de la carpeta del .html", 403)
        if not p.is_file():
            raise ErrorDeServicio(f"no hay {ruta}", 404)
        try:
            return open(p, "rb"), str(p)
        except PermissionError as e:
            raise ErrorDeServicio(f"{ruta}: no tengo permiso para leerlo", 403) from e
    f = tempfile.TemporaryFile()
    try:
        alla, _ = traer(ctx, maquina, ruta, f, dentro=dentro)
    except BaseException:
        f.close()
        raise
    return f, alla


def para_bajar(ctx, ruta: str) -> Path:
    """Un archivo para bajarlo entero (lo que la página no muestra: un binario, uno grande): los mismos límites
    que `leer` (todo, salvo lo secreto), sin tope de tamaño."""
    p = _resolver(ctx, ruta)
    _legible_o_error(ctx, p, ruta, False)
    if not p.is_file():
        raise ErrorDeServicio(f"no hay {ruta}", 404)
    return p


def buscar_md(ctx, carpeta: str, hondo: int = 3) -> Hallados:
    base = _resolver(ctx, carpeta)
    if not _bajo_raiz(ctx, base):
        raise ErrorDeServicio(f"{carpeta}: fuera de la raíz", 403)
    hallados: list[Hallado] = []

    def recorrer(d: Path, nivel: int) -> None:
        try:
            entradas = list(os.scandir(d))
        except OSError:
            return
        for e in entradas:
            if e.name.startswith(".") or e.name in NO_ENTRAR:
                continue
            if e.is_dir(follow_symlinks=False) and nivel < hondo:
                recorrer(Path(e.path), nivel + 1)
            elif e.is_file() and e.name.endswith(".md"):
                try:
                    hallados.append(Hallado(ruta=e.path, mtime=e.stat().st_mtime))
                except OSError:
                    pass

    recorrer(base, 0)
    return Hallados(archivos=hallados)


def escribir(ctx, ruta: str, texto: str) -> Escrito:
    p = _resolver(ctx, ruta)
    if p.suffix != ".json" or not (_bajo_raiz(ctx, p) or p in _de_apps(ctx, "memoria")):
        raise ErrorDeServicio(f"{ruta}: solo se escribe la memoria de un lienzo (un .json de la raíz o de una app)", 403)
    if len(texto) > TOPE_ESCRIBIR:
        raise ErrorDeServicio("pasa de 4 MB", 413)
    try:
        json.loads(texto)
    except ValueError as e:
        raise ErrorDeServicio("no es JSON", 422) from e
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_name(f".{p.name}.{os.getpid()}.tmp")
    tmp.write_text(texto, encoding="utf-8")
    os.replace(tmp, p)
    cambios.anotar(ctx.config, "archivos", f"archivo:{p}", "escribir")
    return Escrito(ruta=str(p), bytes=len(texto.encode("utf-8")))



# ── editar un .md: el visor de la página en modo editar ──────────────────────────────────────────────────────────

#: lo que se edita desde la página
EDITABLES = (".md",)


def version_de(datos: bytes) -> str:
    """La versión de un archivo, la que el visor recuerda al abrirlo y manda al guardar: el sha256 de sus bytes. No
    depende del reloj ni de la máquina, y dos guardados en el mismo segundo no se confunden."""
    return hashlib.sha256(datos).hexdigest()


def no_editable(ctx, p: Path) -> str:
    """Por qué el visor no puede guardar `p` (ya resuelto), dicho para la persona; "" si puede."""
    if p.suffix.lower() not in EDITABLES:
        return "solo se editan los .md"
    if not _bajo_raiz(ctx, p):
        return "está fuera de la raíz del repositorio: aquí solo se lee"
    return ""


def escribir_md(ctx, ruta: str, texto: str, version: str, *, visor: bool = False) -> EscritoMd:
    """Guarda `texto` en el .md `ruta` (de la raíz, o absoluto), si sigue siendo el de `version`. 409 si cambió. `visor`: lo
    guardó la persona, y va con su commit y el aviso a su dueño (telar.ediciones_visor)."""
    p = _resolver(ctx, ruta)
    if razon := no_editable(ctx, p):
        raise ErrorDeServicio(f"{ruta}: {razon}", 403)
    return guardar_texto(ctx, p, ruta, texto, version, visor=visor)


def guardar_texto(ctx, p: Path, ruta: str, texto: str, version: str, *, visor: bool = False) -> EscritoMd:
    """Escribe `texto` en `p` (ya resuelto, y ya visto que se puede editar: `no_editable`, o el entregable de una decisión)
    si sigue siendo el de `version`. 409 si cambió, sin tocarlo. `ruta`: cómo lo nombró quien lo pide."""
    if not version:
        raise ErrorDeServicio("¿qué versión se abrió? (sin ella se podría pisar un cambio de afuera)", 422)

    def hacer(actual: bytes) -> bytes:
        if version_de(actual) != version:
            raise ErrorDeServicio(f"{ruta} cambió en el disco desde que se abrió (un agente u otro editor): no se "
                                  "guardó, para no pisar ese cambio", 409)
        return texto.encode("utf-8")

    return _en_su_lugar(ctx, p, ruta, hacer, visor=visor, cabe=len(texto.encode("utf-8")))


def _en_su_lugar(ctx, p: Path, ruta: str, hacer, *, visor: bool, cabe: int = 0) -> EscritoMd:
    """Cambia `p` por `hacer(lo que dice ahora)`, con un candado entre leerlo y escribirlo; si `hacer` lanza, no se toca.
    `cabe`: el largo de lo que se va a escribir, si ya se sabe."""
    from telar.servicios.documentos import TOPE_MOSTRAR

    if razon := secreto(ctx, p):
        raise ErrorDeServicio(f"{ruta}: {razon}", 403)

    def revisar(largo: int) -> None:
        # lo que el visor muestra entero es lo que se edita: lo más grande, que muestra solo su comienzo, no llega aquí
        if largo > TOPE_MOSTRAR:
            raise ErrorDeServicio(f"pasa de {mb(TOPE_MOSTRAR)}: no se guarda desde aquí", 413)

    revisar(cabe)
    if not p.is_file():
        raise ErrorDeServicio(f"{ruta} ya no está: alguien lo movió o lo borró desde que se abrió", 409)
    import fcntl

    try:
        # en su lugar: el mismo archivo (su inodo, sus permisos, sus enlaces duros), no uno nuevo en su nombre
        with open(p, "r+b") as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            antes = f.read()
            datos = hacer(antes)
            revisar(len(datos))
            f.seek(0)
            f.write(datos)
            f.truncate()
            f.flush()
            os.fsync(f.fileno())
    except PermissionError as e:
        raise ErrorDeServicio(f"{ruta}: no tengo permiso para escribirlo", 403) from e
    cambios.anotar(ctx.config, "archivos", f"archivo:{p}", "escribir")
    aviso = ""
    if visor:
        from telar import ediciones_visor

        aviso = ediciones_visor.guardado(ctx, p, antes, datos)
    return EscritoMd(ruta=str(p), bytes=len(datos), version=version_de(datos), aviso=aviso)


class Fragmento(BaseModel):
    """Un cambio de la persona en un fragmento de un .md (telar.fragmento)."""

    ruta: str
    #: el texto entero que se abrió, y su versión: contra él se ubica el fragmento si el archivo cambió
    base: str
    version: str
    #: el tramo en `base`, en unidades UTF-16 (las de un string de JavaScript), y su clase: bloque o celda
    inicio: int
    fin: int
    clase: str = "bloque"
    #: lo que queda en su lugar
    texto: str


def escribir_fragmento(ctx, f: Fragmento, *, visor: bool = False) -> EscritoMd:
    """Cambia un fragmento del .md `f.ruta` y deja el resto byte a byte. Si el archivo cambió desde que se abrió pero el
    fragmento no, se pone sobre lo nuevo (`movido`). Si el fragmento también cambió, 409 y no se toca: en `datos`, `afuera` (lo
    que dice ahora), `actual` y `version` (el archivo entero, para volver a mandarlo eligiendo) e `inicio` y `fin` (dónde
    está ahora; None si no se sabe). 403 si es de lo que escribe un programa."""
    from telar import generados
    from telar.anclaje import a_utf16, de_utf16
    from telar.fragmento import Cambiado, ErrorDeFragmento, poner

    p = _resolver(ctx, f.ruta)
    if razon := no_editable(ctx, p):
        raise ErrorDeServicio(f"{f.ruta}: {razon}", 403)
    if version_de(f.base.encode("utf-8")) != f.version:
        raise ErrorDeServicio("el texto que se abrió no es el de esa versión: vuelve a abrir el archivo", 422)
    inicio, fin = de_utf16(f.base, f.inicio), de_utf16(f.base, f.fin)
    movido = False

    def generado(texto: str, i: int, j: int) -> None:
        a = texto.count("\n", 0, i)
        b = a if i == j and f.clase == "bloque" else texto.count("\n", 0, max(i, j - 1)) + 1
        if r := generados.toca(generados.regiones(texto), a, b):
            raise ErrorDeServicio(f"eso no se edita aquí: {r.porque}", 403)

    def hacer(crudo: bytes) -> bytes:
        nonlocal movido
        try:
            actual = crudo.decode("utf-8")
        except UnicodeDecodeError as e:
            raise ErrorDeServicio(f"{f.ruta} ya no es UTF-8 válido: cambiarlo desde aquí tocaría lo que no se pudo leer", 409) from e
        try:
            puesto = poner(f.base, actual, inicio, fin, f.clase, f.texto)
        except ErrorDeFragmento as e:
            raise ErrorDeServicio(str(e), 422) from e
        except Cambiado as c:
            generado(f.base, inicio, fin)
            donde = {"inicio": None, "fin": None} if c.inicio is None else \
                {"inicio": a_utf16(actual, c.inicio), "fin": a_utf16(actual, c.fin)}
            raise ErrorDeServicio(f"{f.ruta}: ese fragmento cambió en el disco desde que lo abriste: no se guardó, para no "
                                  "pisar ese cambio", 409,
                                  {"afuera": c.afuera, "actual": actual, "version": version_de(crudo), **donde}) from c
        generado(actual, puesto.inicio, puesto.fin)
        movido = puesto.movido
        return puesto.texto.encode("utf-8")

    e = _en_su_lugar(ctx, p, f.ruta, hacer, visor=visor)
    return e.model_copy(update={"movido": movido})


def _donde(ctx, ruta: str, maquina: str = "") -> tuple[str, str]:
    """(la máquina, "" si es esta; la ruta allá) de una ruta que puede venir como `máquina:ruta`."""
    from telar import bus as mod_bus

    if not maquina and (m := re.match(r"([A-Za-z0-9][\w-]*):(?!//)(.+)", ruta)):
        maquina, ruta = m.group(1), m.group(2)
    if not maquina or not mod_bus.hay_bus(ctx.config) or maquina == mod_bus.maquina(ctx.config):
        return "", ruta
    return maquina, ruta


def _guardar_alla(ctx, maquina: str, verbo: str, pedido: dict) -> EscritoMd:
    """Lo que se guarda en otra máquina, por el bus, a su nodo. Uno con un telar de antes no lo atiende, y se dice así."""
    from telar import bus as mod_bus

    r = mod_bus.pedir(ctx.config, maquina, verbo, pedido, espera=20)
    if not r.get("ok"):
        error = r.get("error") or f"{maquina} no pudo guardar {pedido['ruta']}"
        if r.get("sin_servicio") or r.get("viejo"):
            error = f"{maquina} tiene un telar de antes, que no sabe guardar: actualízalo allá para editar ahí ({error})"
        raise ErrorDeServicio(error, int(r.get("codigo") or 502), r.get("datos") or None)
    return EscritoMd(**{**r["escrito"], "maquina": maquina})


def escribir_md_en(ctx, ruta: str, texto: str, version: str, maquina: str = "", *, visor: bool = False) -> EscritoMd:
    """`escribir_md`, aquí o en `maquina` (por el bus, a su nodo: `archivo-escribir`). Una ruta `máquina:ruta` también
    vale."""
    maquina, ruta = _donde(ctx, ruta, maquina)
    if not maquina:
        return escribir_md(ctx, ruta, texto, version, visor=visor)
    return _guardar_alla(ctx, maquina, "archivo-escribir",
                         {"ruta": ruta, "texto": texto, "version": version, **({"visor": True} if visor else {})})


def escribir_fragmento_en(ctx, f: Fragmento, *, visor: bool = False) -> EscritoMd:
    """`escribir_fragmento`, aquí o en la máquina de `máquina:ruta` (por el bus, a su nodo: `archivo-fragmento`)."""
    maquina, ruta = _donde(ctx, f.ruta)
    f = f.model_copy(update={"ruta": ruta})
    if not maquina:
        return escribir_fragmento(ctx, f, visor=visor)
    return _guardar_alla(ctx, maquina, "archivo-fragmento", {**f.model_dump(), **({"visor": True} if visor else {})})


def escribir_para_otra(ctx, pedido: dict, *, fragmento: bool = False) -> dict:
    """Lo que responde el nodo a `archivo-escribir` y, con `fragmento`, a `archivo-fragmento`: lo guardado, o el error con
    su código (409 si cambió) y sus datos."""
    from pydantic import ValidationError

    try:
        ruta, visor = str(pedido.get("ruta", "")), pedido.get("visor") is True
        if ruta and "\x00" not in ruta and vetado(ctx, _resolver(ctx, ruta)):
            raise ErrorDeServicio(f"{ruta}: no se escribe desde otra máquina ([bus] no_leer)", 403)
        if fragmento:
            try:
                f = Fragmento.model_validate(pedido)
            except ValidationError as e:
                raise ErrorDeServicio(f"el pedido no se entiende: {e.error_count()} campos mal", 422) from e
            e = escribir_fragmento(ctx, f, visor=visor)
        else:
            e = escribir_md(ctx, ruta, str(pedido.get("texto", "")), str(pedido.get("version", "")), visor=visor)
        return {"ok": True, "escrito": e.model_dump()}
    except ErrorDeServicio as e:
        return {"ok": False, "error": str(e), "codigo": e.codigo, **({"datos": e.datos} if e.datos else {})}

# ── dejar en la entrada: lo que se arrastra a un hilo, en ~/telar-entrada/ de su máquina ─────────────────────


class Entrada(BaseModel):
    """Dónde quedó lo que se dejó en la entrada: su ruta en la máquina del hilo ('' es esta)."""

    ruta: str
    maquina: str = ""
    bytes: int


def nombre_seguro(nombre: str) -> str:
    """El nombre de un archivo para dejarlo en la entrada: solo su último tramo (sin `/` ni `\\`), sin
    caracteres de control y no más largo que LARGO_NOMBRE bytes (se corta el nombre, no la extensión). Uno
    vacío, `.` o `..` no sirve."""
    n = (nombre or "").replace("\\", "/").rsplit("/", 1)[-1]
    n = "".join(c for c in n if c.isprintable()).strip()
    if n in ("", ".", ".."):
        raise ErrorDeServicio(f"«{nombre}» no sirve como nombre de archivo", 422)
    if len(n.encode("utf-8")) > LARGO_NOMBRE:
        p = Path(n)
        sufijo = p.suffix if len(p.suffix.encode("utf-8")) < 20 else ""
        tronco = (p.stem if sufijo else n).encode("utf-8")[: LARGO_NOMBRE - len(sufijo.encode("utf-8"))]
        n = tronco.decode("utf-8", "ignore") + sufijo
    return n


def _dejar(tmp: Path, carpeta: Path, nombre: str) -> Path:
    """Pone `tmp` en `carpeta` como `nombre`, o con su sufijo (-2, -3…) si ya hay uno: el mismo criterio que
    `imagen.subir` allá. Con un enlace duro, que falla si el nombre está tomado: elegir y escribir es una sola
    operación, y dos a la vez no se pisan."""
    from telar.ordenes.imagen import con_sufijo

    for n in range(1, 1000):
        destino = carpeta / (nombre if n == 1 else con_sufijo(nombre, n))
        try:
            os.link(tmp, destino)
        except FileExistsError:
            continue
        os.unlink(tmp)
        return destino
    raise ErrorDeServicio(f"no hay un nombre libre para {nombre} en {carpeta}", 409)


def _remoto(ctx, maquina: str):
    """La máquina del hilo: None si es esta; si es otra, `(su [remotos] o None, si hay bus)`: por el bus se le
    llega a cualquier máquina de la persona (`telar archivo`), por ssh solo a una de `[remotos]`."""
    from telar import bus as mod_bus

    if not maquina or maquina == mod_bus.maquina(ctx.config):
        return None
    r = next((r for r in getattr(ctx.config, "remotos", ()) or () if r.nombre == maquina), None)
    hay_bus = mod_bus.hay_bus(ctx.config)
    if r is None and not hay_bus:
        raise ErrorDeServicio(f"{maquina}: sin bus y sin [remotos] para ella, no sé cómo llevarle el archivo", 404)
    return (maquina, r, hay_bus, ctx.config)


def _espera(bytes_: int) -> float:
    """Cuánto puede tardar la copia por ssh: un minuto, y más si es grande (a 512 KB/s, una red lenta)."""
    return max(60.0, bytes_ / (512 * 1024))


def _a_otra(destino, origen: Path, nombre: str, bytes_: int) -> Entrada:
    """A la entrada de la otra máquina: por el bus si lo hay y cabe (`telar archivo`, hasta 25 MB), si no por ssh
    a su `[remotos]` (`imagen.subir`)."""
    from telar import entrega

    maquina, remoto, hay_bus, config = destino
    if hay_bus and bytes_ <= entrega.MAX_TOTAL:
        try:
            r = entrega.archivo(config, origen, a=maquina, nombre=nombre)
            return Entrada(ruta=str(r.get("ruta", "")), maquina=maquina, bytes=int(r.get("bytes", bytes_)))
        except entrega.ErrorDeEntrega as e:
            if remoto is None:
                raise ErrorDeServicio(f"no se copió a {maquina} por el bus: {e}", 502) from e
    if remoto is None:
        raise ErrorDeServicio(f"{nombre} pasa de {entrega.MAX_TOTAL // (1024 * 1024)} MB, lo más que lleva el bus, y "
                              f"{maquina} no está en [remotos] para copiarlo por ssh", 413)
    from telar.ordenes import imagen

    ruta, problema = imagen.subir(remoto, origen, nombre, espera=_espera(bytes_))
    if problema:
        raise ErrorDeServicio(f"no se copió a {maquina}: {problema}", 502)
    return Entrada(ruta=ruta, maquina=maquina, bytes=bytes_)


def desde_bytes(ctx, maquina: str, nombre: str, datos: BinaryIO) -> Entrada:
    """Lo que sube la página (un archivo soltado sin su ruta), en la entrada de la máquina del hilo. En esta, se
    escribe de una vez (un temporal, que después toma su nombre); en otra, se junta en un temporal y se copia
    por ssh."""
    from telar.entrega import carpeta_de_entrada

    nombre = nombre_seguro(nombre)
    remoto = _remoto(ctx, maquina)
    # aquí, la entrada de esta máquina (`[bus] entrada`, por defecto ~/telar-entrada); el temporal, a su lado,
    # para que el enlace del final no cruce de disco
    carpeta = carpeta_de_entrada(ctx.config) if remoto is None else Path(tempfile.gettempdir())
    carpeta.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd, tmp = tempfile.mkstemp(prefix=".telar-entrada-", suffix=".tmp", dir=carpeta)
    try:
        total = 0
        with os.fdopen(fd, "wb") as f:
            while trozo := datos.read(1024 * 1024):
                total += len(trozo)
                if total > TOPE_ENTRADA:
                    raise ErrorDeServicio(f"{nombre} pasa de {TOPE_ENTRADA // (1024 * 1024)} MB", 413)
                f.write(trozo)
        if remoto is not None:
            return _a_otra(remoto, Path(tmp), nombre, total)
        return Entrada(ruta=str(_dejar(Path(tmp), carpeta, nombre)), bytes=total)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def desde_ruta(ctx, maquina: str, ruta: str) -> Entrada:
    """Un archivo de esta máquina, nombrado por su ruta (el arrastre la trajo), copiado a la entrada de la
    máquina del hilo. Para un hilo de esta máquina no hace falta: la página escribe la ruta tal cual."""
    if not ruta or "\x00" in ruta:
        raise ErrorDeServicio("¿qué archivo?", 422)
    p = Path(ruta).expanduser()
    if not p.is_absolute():
        raise ErrorDeServicio(f"{ruta}: hace falta la ruta entera", 422)
    p = p.resolve()
    if not p.is_file():
        raise ErrorDeServicio(f"{ruta}: no es un archivo de esta máquina", 404)
    if not os.access(p, os.R_OK):
        raise ErrorDeServicio(f"{ruta}: no se puede leer", 403)
    bytes_ = p.stat().st_size
    if bytes_ > TOPE_ENTRADA:
        raise ErrorDeServicio(f"{p.name} pasa de {TOPE_ENTRADA // (1024 * 1024)} MB", 413)
    remoto = _remoto(ctx, maquina)
    if remoto is None:
        # el hilo es de aquí: ya lo puede leer donde está (la página no lo pide, pero si alguien lo pide, se dice)
        return Entrada(ruta=str(p), bytes=bytes_)
    # con el nombre que se arrastró (si era un enlace simbólico, el suyo y no el de su destino)
    return _a_otra(remoto, p, nombre_seguro(Path(ruta).name), bytes_)
