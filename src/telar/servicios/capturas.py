"""Las capturas que un agente le muestra a su persona (`telar mostrar`): un grupo de imágenes con su título y un pie
cada una, con dirección propia (`capturas:<id>`), que la página abre con un clic (pagina/src/web/capturas.ts).

**Dónde viven.** En `$XDG_DATA_HOME/telar/capturas/<id>/` (de fábrica `~/.local/share/telar/capturas/`), fuera de todo
repositorio y del temporal, que se borra al reiniciar: `manifiesto.json` y las imágenes copiadas (`001.png`, `002.jpg`…).
Pueden llevar datos de la persona: la carpeta es solo suya (0700) y la página las sirve detrás de su llave.

**Entre máquinas.** Al crearlas viajan a la máquina que no se apaga (`destino`: `[capturas] en`, si no `[periodicos] en`),
para que se vean aunque esta se duerma. Van de máquina a máquina de la misma persona, por el bus, en trozos
(`capturas-escribir`): allá se juntan aparte (`.llegando`) y aparecen de una vez, completas y comprobadas (su sha256), o no
aparecen. Lo que ya había llegado no se manda de nuevo. Al revés, la página que abre unas que no tiene se las pide a las
otras máquinas en línea (`capturas-leer`) y se queda con la copia.

**Se borran solas** (`limpiar`): a los `[capturas] dias` (30), y las más viejas si entre todas pasan de `tope_mb` (500).
Es un temporal con fecha: no se pregunta.
"""

from __future__ import annotations

import base64
import binascii
import contextlib
import hashlib
import json
import os
import re
import secrets
import shutil
import struct
import time
from datetime import datetime
from pathlib import Path

from pydantic import BaseModel, Field, ValidationError

from telar.servicios import ErrorDeServicio

#: una imagen y un grupo de ellas, en bytes; y cuántas van en uno
MAX_IMAGEN = 20 * 1024 * 1024
MAX_GRUPO = 150 * 1024 * 1024
MAX_IMAGENES = 100
MAX_TITULO, MAX_PIE = 200, 1000
#: lo que va en un mensaje del bus (el de telar.entrega: en base64 crece un tercio, y el mensaje lleva hasta 1 MB)
TROZO = 700 * 1024
#: cuánto se espera a la otra máquina: para empezar (si no contesta, quedan solo aquí) y por cada trozo
ESPERA, ESPERA_TROZO = 15, 30
#: lo que quedó a medio llegar se bota pasado esto (segundos)
ABANDONADO = 24 * 3600
#: el tipo de una imagen, por su contenido: la extensión con que se guarda y con qué se sirve. Un .svg no: puede traer
#: programa adentro
TIPOS = {".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp"}
ID = re.compile(r"\d{8}-[0-9a-f]{6}")
MANIFIESTO = "manifiesto.json"
LLEGANDO = ".llegando"


class Imagen(BaseModel):
    pie: str = Field("", max_length=MAX_PIE)
    #: el nombre del archivo que se mostró, para decir algo de una sin pie
    nombre: str = Field("", max_length=200)
    tipo: str
    ancho: int = Field(0, ge=0)
    alto: int = Field(0, ge=0)
    bytes: int = Field(gt=0, le=MAX_IMAGEN)
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")


class Capturas(BaseModel):
    id: str
    titulo: str = Field("", max_length=MAX_TITULO)
    #: cuándo se mostraron (ISO, con zona): de ahí se cuentan los días
    cuando: str
    hilo: str = Field("", max_length=300)
    #: la máquina donde se hicieron, y las demás donde se sabe que están
    maquina: str = Field("", max_length=100)
    en: list[str] = Field(default_factory=list, max_length=20)
    imagenes: list[Imagen] = Field(min_length=1, max_length=MAX_IMAGENES)


def carpeta() -> Path:
    """`$XDG_DATA_HOME/telar/capturas` (o `~/.local/share/telar/capturas`)."""
    base = os.environ.get("XDG_DATA_HOME")
    return (Path(base) if base else Path.home() / ".local" / "share") / "telar" / "capturas"


def _de(id: str) -> Path:
    if not ID.fullmatch(id or ""):
        raise ErrorDeServicio(f"«{id}» no es el id de unas capturas: se escribe capturas:<AAAAMMDD>-<seis letras>", 422)
    return carpeta() / id


def _asegurar(c: Path) -> Path:
    c.mkdir(parents=True, exist_ok=True, mode=0o700)
    return c


def _escribir(p: Path, datos: bytes) -> None:
    """El archivo entero o el de antes, y solo de la persona (0600)."""
    nuevo = p.with_name(f".{p.name}.{secrets.token_hex(4)}")
    fd = os.open(nuevo, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(datos)
        os.replace(nuevo, p)
    except BaseException:
        nuevo.unlink(missing_ok=True)
        raise


def _anotar(c: Path, g: Capturas) -> None:
    _escribir(c / MANIFIESTO, json.dumps(g.model_dump(), ensure_ascii=False, indent=1).encode())


def archivo_de(g: Capturas, n: int) -> str:
    """El nombre con que se guarda la imagen `n` (desde 1): nunca el que traía."""
    return f"{n:03d}{g.imagenes[n - 1].tipo}"


# ── qué es una imagen ──


def tipo_de(datos: bytes) -> str:
    """La extensión de una imagen por sus primeros bytes, o "" si no es una de las que muestra la página."""
    if datos.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if datos.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if datos[:6] in (b"GIF87a", b"GIF89a"):
        return ".gif"
    if datos[:4] == b"RIFF" and datos[8:12] == b"WEBP":
        return ".webp"
    return ""


def medidas(datos: bytes) -> tuple[int, int]:
    """El ancho y el alto de la imagen, en píxeles, de su cabecera: la página le guarda el lugar antes de que llegue.
    (0, 0) si no se entienden: se muestra igual."""
    try:
        tipo = tipo_de(datos)
        if tipo == ".png":
            return struct.unpack(">II", datos[16:24])
        if tipo == ".gif":
            return struct.unpack("<HH", datos[6:10])
        if tipo == ".webp":
            clase = datos[12:16]
            if clase == b"VP8X":
                return int.from_bytes(datos[24:27], "little") + 1, int.from_bytes(datos[27:30], "little") + 1
            if clase == b"VP8L":
                b = int.from_bytes(datos[21:25], "little")
                return (b & 0x3FFF) + 1, (b >> 14 & 0x3FFF) + 1
            ancho, alto = struct.unpack("<HH", datos[26:30])
            return ancho & 0x3FFF, alto & 0x3FFF
        i = 2  # .jpg: de marca en marca hasta la que dice el tamaño (SOFn)
        while tipo == ".jpg" and i + 9 <= len(datos) and datos[i] == 0xFF:
            marca = datos[i + 1]
            if marca == 0xFF:
                i += 1  # relleno
            elif 0xC0 <= marca <= 0xCF and marca not in (0xC4, 0xC8, 0xCC):
                alto, ancho = struct.unpack(">HH", datos[i + 5:i + 9])
                return ancho, alto
            else:
                i += 2 + struct.unpack(">H", datos[i + 2:i + 4])[0]
    except struct.error:
        pass
    return 0, 0


# ── guardarlas, leerlas, borrarlas ──


def guardar(config, imagenes: list[Path], titulo: str = "", pies: list[str] | None = None, *, hilo: str = "",
            maquina: str = "") -> Capturas:
    """Copia las imágenes y arma el grupo. Todo o nada: si una no sirve, no queda nada."""
    pies = [p.strip() for p in pies or []]
    if not imagenes:
        raise ErrorDeServicio("¿qué imágenes? telar mostrar <imagen…>", 422)
    if len(imagenes) > MAX_IMAGENES:
        raise ErrorDeServicio(f"son {len(imagenes)} imágenes: van hasta {MAX_IMAGENES} de una vez", 422)
    if len(pies) > len(imagenes):
        raise ErrorDeServicio(f"hay {len(pies)} pies para {len(imagenes)} imágenes: va uno por imagen, en el mismo orden", 422)
    if largo := next((p for p in pies if len(p) > MAX_PIE), ""):
        raise ErrorDeServicio(f"un pie va hasta {MAX_PIE} caracteres, y el que empieza «{largo[:40]}…» tiene {len(largo)}", 422)
    if len(titulo.strip()) > MAX_TITULO:
        raise ErrorDeServicio(f"el título va hasta {MAX_TITULO} caracteres", 422)
    ahora = datetime.now().astimezone()
    raiz = _asegurar(carpeta())
    ident = f"{ahora:%Y%m%d}-{secrets.token_hex(3)}"
    aparte = _asegurar(raiz / LLEGANDO) / f"{ident}.{secrets.token_hex(4)}"
    aparte.mkdir(mode=0o700)
    try:
        lista, total = [], 0
        for n, ruta in enumerate(imagenes, 1):
            try:
                datos = _leer_imagen(ruta)
            except OSError as e:
                raise ErrorDeServicio(f"no se pudo leer {ruta}: {e.strerror or e}", 404) from e
            tipo = tipo_de(datos)
            if not tipo:
                raise ErrorDeServicio(f"{ruta} no es una imagen que la página muestre: .png, .jpg, .gif o .webp", 422)
            total += len(datos)
            if total > MAX_GRUPO:
                raise ErrorDeServicio(f"entre todas pesan más de {MAX_GRUPO // 1024 // 1024} MB: muéstralas en dos veces", 413)
            ancho, alto = medidas(datos)
            lista.append(Imagen(pie=pies[n - 1] if n <= len(pies) else "", nombre=ruta.name[:200], tipo=tipo, ancho=ancho,
                                alto=alto, bytes=len(datos), sha256=hashlib.sha256(datos).hexdigest()))
            _escribir(aparte / f"{n:03d}{tipo}", datos)
        g = Capturas(id=ident, titulo=titulo.strip(), cuando=ahora.isoformat(timespec="seconds"), hilo=hilo[:300],
                     maquina=maquina, imagenes=lista)
        _anotar(aparte, g)
        os.rename(aparte, raiz / ident)
    finally:
        shutil.rmtree(aparte, ignore_errors=True)
    limpiar(config, salvo=ident)
    return g


def _leer_imagen(ruta: Path) -> bytes:
    with open(ruta, "rb") as f:
        datos = f.read(MAX_IMAGEN + 1)
    if len(datos) > MAX_IMAGEN:
        raise ErrorDeServicio(f"{ruta} pesa más de {MAX_IMAGEN // 1024 // 1024} MB", 413)
    return datos


def leer(id: str) -> Capturas | None:
    """Las de esta máquina; None si no están (o su manifiesto no se entiende)."""
    try:
        g = _validar(json.loads((_de(id) / MANIFIESTO).read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return None
    return g if g.id == id else None


def _validar(crudo) -> Capturas:
    """El manifiesto, si cumple su forma: el de otra máquina es un dato de afuera. ValueError si no."""
    g = Capturas.model_validate(crudo)  # ValidationError es un ValueError
    if not ID.fullmatch(g.id) or any(i.tipo not in TIPOS for i in g.imagenes) or sum(i.bytes for i in g.imagenes) > MAX_GRUPO:
        raise ValueError("el manifiesto no es de unas capturas")
    datetime.fromisoformat(g.cuando)
    return g


def lista() -> list[Capturas]:
    """Todas las de esta máquina, las últimas primero."""
    try:
        nombres = [e.name for e in os.scandir(carpeta()) if ID.fullmatch(e.name)]
    except OSError:
        return []
    return sorted((g for g in map(leer, nombres) if g is not None), key=lambda g: _instante(g.cuando), reverse=True)


def _instante(cuando: str) -> float:
    return datetime.fromisoformat(cuando).timestamp()


def imagen(id: str, n: int) -> tuple[Path, str]:
    """El archivo de la imagen `n` (desde 1) y con qué tipo se sirve."""
    g = leer(id)
    if g is None or not 1 <= n <= len(g.imagenes):
        raise ErrorDeServicio(f"no está la imagen {n} de capturas:{id}", 404)
    p = carpeta() / id / archivo_de(g, n)
    if not p.is_file():
        raise ErrorDeServicio(f"no está la imagen {n} de capturas:{id}", 404)
    return p, TIPOS[g.imagenes[n - 1].tipo]


def _botar(id: str) -> bool:
    """Las saca de esta máquina, de una vez: se corren de su lugar y después se borran. False si no estaban."""
    de, aparte = _de(id), _asegurar(carpeta() / LLEGANDO) / f"{id}.{secrets.token_hex(4)}"
    try:
        os.rename(de, aparte)
    except FileNotFoundError:
        return False
    shutil.rmtree(aparte, ignore_errors=True)
    return True


def borrar(config, id: str) -> dict[str, str]:
    """Las borra aquí y en las otras máquinas donde se sabe que están: {máquina: "" o por qué no se pudo}."""
    from telar import bus as mod_bus

    g = leer(id)
    if g is None:
        raise ErrorDeServicio(f"capturas:{id} no está en esta máquina", 404)
    yo = mod_bus.maquina(config)
    salida = {}
    for m in sorted({g.maquina, *g.en} - {yo, ""}):
        r = mod_bus.pedir(config, m, "capturas-escribir", {"paso": "borrar", "id": id}, espera=ESPERA)
        salida[m] = "" if r.get("ok") else str(r.get("error") or "no respondió")
    _botar(id)
    return {yo: "", **salida}


def limpiar(config, *, salvo: str = "", ahora: float | None = None) -> list[str]:
    """Borra las que pasaron de `[capturas] dias` y, si las que quedan pesan más de `tope_mb`, las más viejas hasta que
    quepan (0: sin ese límite). `salvo`: las recién hechas, que no se borran aunque ellas solas pasen del tope. Da los ids."""
    ahora = ahora or time.time()
    c = config.capturas
    idas: list[str] = []
    quedan: list[tuple[float, int, str]] = []
    try:
        entradas = [e for e in os.scandir(carpeta()) if ID.fullmatch(e.name)]
    except OSError:
        return []
    for e in entradas:
        with contextlib.suppress(OSError):  # otra limpieza a la vez ya la borró
            g = leer(e.name)
            # sin un manifiesto que se entienda, cuenta desde que llegó
            nacio = _instante(g.cuando) if g else e.stat().st_mtime
            peso = sum(f.stat().st_size for f in os.scandir(e.path))
            if e.name != salvo and c.dias and ahora - nacio > c.dias * 86400:
                idas.append(e.name)
            else:
                quedan.append((nacio, peso, e.name))
    total = sum(p for _, p, _ in quedan)
    for _, peso, ident in sorted(quedan):
        if not c.tope_mb or total <= c.tope_mb * 1024 * 1024:
            break
        if ident != salvo:
            idas.append(ident)
            total -= peso
    for ident in idas:
        _botar(ident)
    with contextlib.suppress(OSError):
        for e in os.scandir(carpeta() / LLEGANDO):
            if ahora - e.stat().st_mtime > ABANDONADO:
                shutil.rmtree(e.path, ignore_errors=True)
    return idas


# ── entre máquinas ──


def destino(config) -> str:
    """La máquina adonde viajan al crearse: `[capturas] en`; si no, donde corren los periódicos (`[periodicos] en`), que
    es la que no se apaga. "" si es esta, si no hay, o si no hay bus."""
    from telar import bus as mod_bus

    m = config.capturas.en or getattr(config, "periodicos_en", "")
    return m if m and mod_bus.hay_bus(config) and m != mod_bus.maquina(config) else ""


def _error(r: dict, maquina: str) -> str:
    return str(r.get("error") or f"{maquina} no respondió")


def llevar(config, id: str, maquina: str = "") -> str:
    """Copia las de esta máquina a otra (sin decirla, la de `destino`). "" si quedaron allá completas; si no, por qué."""
    from telar import bus as mod_bus

    a = maquina or destino(config)
    if not a:
        return "no hay otra máquina adonde llevarlas ([capturas] en, o [periodicos] en, y [bus])"
    g = leer(id)
    if g is None:
        raise ErrorDeServicio(f"capturas:{id} no está en esta máquina", 404)

    def pedir(datos: dict, espera: float) -> dict:
        return mod_bus.pedir(config, a, "capturas-escribir", {"id": id, **datos}, espera=espera)

    r = pedir({"paso": "empezar", "manifiesto": g.model_dump()}, ESPERA)
    if not r.get("ok"):
        return _error(r, a)
    if not r.get("estaban"):
        for n in range(1, len(g.imagenes) + 1):
            tiene = int((r.get("tiene") or {}).get(str(n), 0))
            with open(carpeta() / id / archivo_de(g, n), "rb") as f:
                f.seek(tiene)
                while datos := f.read(TROZO):
                    t = pedir({"paso": "trozo", "n": n, "desde": tiene, "datos": base64.b64encode(datos).decode("ascii")},
                              ESPERA_TROZO)
                    if not t.get("ok"):
                        return _error(t, a)
                    tiene += len(datos)
        r = pedir({"paso": "terminar"}, ESPERA_TROZO)
        if not r.get("ok"):
            return _error(r, a)
    if a not in g.en:
        _anotar(carpeta() / id, g.model_copy(update={"en": [*g.en, a]}))
    return ""


def recibir(config, p: dict) -> dict:
    """Lo que otra máquina de la persona escribe aquí (`capturas-escribir`), por pasos: `empezar` (con el manifiesto: dice
    cuánto hay ya de cada imagen), `trozo`, `terminar` (comprueba y las pone en su lugar) y `borrar`."""
    try:
        id, paso = str(p.get("id", "")), p.get("paso")
        final, aparte = _de(id), carpeta() / LLEGANDO / id
        if paso == "borrar":
            return {"ok": True, "estaban": _botar(id)}
        if paso == "empezar":
            g = _validar(p.get("manifiesto"))
            if g.id != id:
                raise ErrorDeServicio("el manifiesto es de otras capturas", 422)
            if leer(id) is not None:
                return {"ok": True, "estaban": True}
            _asegurar(aparte)
            _anotar(aparte, g)
            return {"ok": True, "tiene": {str(n): _pesa(aparte / archivo_de(g, n)) for n in range(1, len(g.imagenes) + 1)}}
        if final.is_dir() and not aparte.is_dir():
            return {"ok": True, "estaban": True}  # se repitió el último paso
        g = _validar(json.loads((aparte / MANIFIESTO).read_text(encoding="utf-8")))
        if paso == "trozo":
            _sumar(aparte, g, int(p.get("n", 0)), int(p.get("desde", -1)), base64.b64decode(str(p.get("datos", "")), validate=True))
            return {"ok": True}
        if paso == "terminar":
            _instalar(aparte, g)
            limpiar(config, salvo=id)
            return {"ok": True}
        return {"ok": False, "codigo": 422, "error": f"«{paso}» no es un paso: empezar, trozo, terminar o borrar"}
    except ErrorDeServicio as e:
        return {"ok": False, "codigo": e.codigo, "error": str(e)}
    except FileNotFoundError:
        return {"ok": False, "codigo": 409, "error": "esas capturas no se empezaron a mandar: van desde el principio"}
    except (ValidationError, ValueError, TypeError, binascii.Error) as e:
        return {"ok": False, "codigo": 422, "error": f"lo que llegó no se entiende: {type(e).__name__}"}
    except OSError as e:
        return {"ok": False, "error": f"no se pudieron guardar: {e.strerror or e}"}


def _pesa(p: Path) -> int:
    try:
        return p.stat().st_size
    except OSError:
        return 0


def _sumar(aparte: Path, g: Capturas, n: int, desde: int, datos: bytes) -> None:
    """Un trozo de la imagen `n`, en su lugar: ni salta ni pasa de lo que dice el manifiesto."""
    if not 1 <= n <= len(g.imagenes):
        raise ErrorDeServicio(f"no hay una imagen {n}", 422)
    p = aparte / archivo_de(g, n)
    if not 0 <= desde <= _pesa(p) or not datos or desde + len(datos) > g.imagenes[n - 1].bytes:
        raise ErrorDeServicio("ese trozo no calza con lo que ya llegó", 409)
    fd = os.open(p, os.O_WRONLY | os.O_CREAT, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.seek(desde)
        f.write(datos)


def _instalar(aparte: Path, g: Capturas) -> None:
    """Lo que llegó, comprobado, a su lugar. Una imagen que no es la que dice el manifiesto se bota (para que se mande de
    nuevo) y no aparece nada."""
    for n, i in enumerate(g.imagenes, 1):
        p = aparte / archivo_de(g, n)
        datos = p.read_bytes() if p.is_file() else b""
        if hashlib.sha256(datos).hexdigest() != i.sha256 or tipo_de(datos) != i.tipo:
            p.unlink(missing_ok=True)
            raise ErrorDeServicio(f"la imagen {n} no llegó completa", 409)
    try:
        os.rename(aparte, carpeta() / g.id)
    except OSError:
        if leer(g.id) is None:
            raise
        shutil.rmtree(aparte, ignore_errors=True)  # llegaron por otro lado mientras tanto


def para_otra(p: dict) -> dict:
    """Las de esta máquina, para otra de la persona (`capturas-leer`): el manifiesto o, con `n` y `desde`, un trozo de una
    imagen."""
    try:
        id = str(p.get("id", ""))
        g = leer(id)
        if g is None:
            return {"ok": False, "codigo": 404, "error": f"capturas:{id} no está aquí"}
        if "n" not in p:
            return {"ok": True, "manifiesto": g.model_dump()}
        with open(imagen(id, int(p["n"]))[0], "rb") as f:
            f.seek(max(0, int(p.get("desde", 0))))
            return {"ok": True, "datos": base64.b64encode(f.read(TROZO)).decode("ascii")}
    except ErrorDeServicio as e:
        return {"ok": False, "codigo": e.codigo, "error": str(e)}
    except (OSError, ValueError, TypeError) as e:
        return {"ok": False, "error": f"no se pudo leer: {type(e).__name__}"}


def abrir(config, id: str) -> Capturas:
    """Las de esta máquina o, si no están, las de otra en línea, que quedan copiadas aquí. 404 si no están en ninguna que
    conteste, con lo que se sabe de por qué."""
    from telar import bus as mod_bus
    from telar import espejo

    g = leer(id)
    if g is not None:
        return g
    en_linea, fuera = [], []
    if mod_bus.hay_bus(config):
        yo = mod_bus.maquina(config)
        for f in espejo.leer_todos(config):
            if f.get("nombre") and f["nombre"] != yo:
                (en_linea if f.get("en_linea") else fuera).append(f["nombre"])
    fallas = []
    for m in en_linea:
        r = mod_bus.pedir(config, m, "capturas-leer", {"id": id}, espera=ESPERA)
        if not r.get("ok"):
            if r.get("codigo") != 404:
                fallas.append(_error(r, m))
            continue
        try:
            return _traer(config, m, id, r.get("manifiesto"))
        except (ErrorDeServicio, ValueError, OSError) as e:
            fallas.append(f"{m} las tiene, pero no llegaron: {e}")
    dias = config.capturas.dias
    donde = f"ni en {', '.join(en_linea)}" if en_linea else ""
    raise ErrorDeServicio(" ".join(x for x in (
        f"capturas:{id} no está en esta máquina", donde,
        f"({'; '.join(fallas)})" if fallas else "",
        f"· fuera de línea: {', '.join(fuera)}, que puede tenerlas" if fuera else "",
        f"· se borran solas a los {dias} días" if dias else "") if x), 404)


def _traer(config, maquina: str, id: str, manifiesto) -> Capturas:
    from telar import bus as mod_bus

    g = _validar(manifiesto)
    if g.id != id:
        raise ValueError("mandó otras capturas")
    g = g.model_copy(update={"en": sorted({*g.en, maquina} - {g.maquina, mod_bus.maquina(config)})})
    aparte = _asegurar(_asegurar(carpeta()) / LLEGANDO) / f"{id}.{secrets.token_hex(4)}"
    aparte.mkdir(mode=0o700)
    try:
        for n, i in enumerate(g.imagenes, 1):
            tiene = 0
            while tiene < i.bytes:
                r = mod_bus.pedir(config, maquina, "capturas-leer", {"id": id, "n": n, "desde": tiene}, espera=ESPERA_TROZO)
                if not r.get("ok"):
                    raise ErrorDeServicio(_error(r, maquina), 502)
                datos = base64.b64decode(str(r.get("datos", "")), validate=True)
                _sumar(aparte, g, n, tiene, datos)
                tiene += len(datos)
        _anotar(aparte, g)
        _instalar(aparte, g)
    finally:
        shutil.rmtree(aparte, ignore_errors=True)
    limpiar(config, salvo=id)
    return leer(id) or g


# ── mostrarlas ──


def enlace(config, id: str, maquina: str = "") -> str:
    """La dirección completa que las abre: en la página de `maquina` o, sin ella, en la de aquí. "" si esa no sirve una.
    Es por donde entra la persona (la puerta, en un servidor que tiene una), que es donde su navegador tiene su sesión. La
    de otra es la que dijo en su última foto, aunque no sea reciente: acaba de recibirlas, así que está."""
    from telar import entrega, espejo

    base = espejo.entrada_de(config, maquina) if maquina else entrega.entrada_de_aqui()
    return f"{base.rstrip('/')}/?abrir=capturas:{id}" if base else ""


def mostrar(config, imagenes: list[Path], titulo: str = "", pies: list[str] | None = None, *, hilo: str = "") -> dict:
    """Lo de `telar mostrar`: las guarda, las lleva a la máquina que no se apaga y da con qué se abren. `aviso`: lo que la
    persona tiene que saber del enlace (que solo sirve con esta máquina despierta, y por qué)."""
    from telar import bus as mod_bus

    g = guardar(config, imagenes, titulo, pies, hilo=hilo, maquina=mod_bus.maquina(config))
    a, url, aviso = destino(config), "", ""
    if a:
        falla = llevar(config, g.id, a)
        url = "" if falla else enlace(config, g.id, a)
        if falla:
            aviso = (f"quedaron solo en esta máquina, y se ven mientras esté despierta: {falla}. Para llevarlas después: "
                     f"telar objeto capturas:{g.id} llevar")
        elif not url:
            aviso = f"también están en {a}, pero no dice dónde está su página: el enlace es el de esta máquina"
    return {"direccion": f"capturas:{g.id}", "id": g.id, "titulo": g.titulo, "imagenes": len(g.imagenes),
            "url": url or enlace(config, g.id), "maquina": a if url else g.maquina, "aviso": aviso}
