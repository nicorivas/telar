"""La carpeta de un hilo y uno de sus archivos (su documento, si no se pide otro), para leerlos en la página:
lo que en VS Code son la ficha y la vista de carpeta. Solo lee.

Nada fuera de la carpeta del hilo (tampoco por un enlace simbólico que apunte afuera), nada oculto ni
`node_modules`. Un `.md` va como markdown (la página lo convierte), entero hasta TOPE_MOSTRAR (y más grande, su
comienzo); el resto, como texto; un `.html`, sin su texto (la página lo pide entero a `/archivos/ver`); un binario no
se muestra: se baja.

Sin hilo, un archivo o una carpeta de esta máquina (telar.servicios.archivos): cualquiera, salvo lo secreto. Si cae
en una carpeta conocida (`base_de`: la raíz del repositorio, uno de `[repos]`, la carpeta de un hilo de esta máquina,
una carpeta de telar como la de entrada), se recorre sin salir de ella; si no, desde la carpeta donde está, hacia
arriba también, y se lee sin poder guardarse. Las rutas vuelven como se pueden volver a pedir: las de la raíz,
relativas a ella; las de otra carpeta, enteras (con `~` si están en la carpeta personal). Lo que no se muestra (un
binario, uno grande) trae `descarga`, su ruta, para bajarlo (`GET /archivos/bajar`).

Con «máquina:» delante («servidor:docs/x.md»), el de otra máquina: su nodo lo arma con sus propios límites
(`archivo-leer` con `documento`, por el bus) y sus rutas vuelven con la máquina delante, para seguir recorriendo
allá. Un nodo de antes contesta solo el archivo, y se muestra solo.

**Si no está donde se pidió**, se busca en las otras máquinas de la persona (las que no se sabe que están fuera de
línea), primero en esta (la de la página) y después en las demás: un agente de una máquina escribe a menudo la ruta
de un archivo que está en otra (lo que dejó con `telar archivo` en la entrada de allá). Se abre donde esté, y lo dice
(`hallado_en`, y «· en laptop» en el título).

**Lo que no se pudo** trae `falla` (además de `error`, la frase): qué pasó (`caso`: `no-existe`, `secreto`,
`no-contesta`, `no-se-lee`), la ruta como se pidió, dónde se buscó y la carpeta más cercana que sí está, para que la
página ofrezca lo que se puede hacer.

Un `.md` que se muestra entero trae su `version` (el sha256 de sus bytes, telar.servicios.archivos.version_de), la que
manda el visor al guardarlo (`PUT /archivos/md`), y `solo_lectura`: por qué no se puede guardar desde la página ("" si
se puede): fuera de la raíz, un UTF-8 que no es, o una máquina con un telar de antes.

Lo usa `GET /hilos/documento` de la API (las vistas `doc:<hilo>` y `arch:<ruta>` de la página).
"""

from __future__ import annotations

import os
import re
from pathlib import Path

from pydantic import BaseModel

#: el .md o el texto más grande que se muestra entero (y se edita y se comenta). Medido el 7-dic-2026 en el visor, con
#: el laptop cargado: uno de 5 MB tarda 1,4 s (la página se detiene 0,6 s); uno de 25 MB, 6,6 s (3,5 s detenida), y
#: después se desplaza sin trabas. Más grande, crece igual: se muestra su comienzo (COMIENZO), sin editar
TOPE_MOSTRAR = 32 * 1024 * 1024
#: de uno más grande que TOPE_MOSTRAR, cuánto se muestra (hasta la última línea entera): rápido, menos de un segundo
COMIENZO = 4 * 1024 * 1024
#: lo que pesa un .md o un texto que va entero en la respuesta a otra máquina (`de_aqui` con `de_otra`): uno más
#: grande lo trae por trozos quien lo pidió, porque una respuesta del bus lleva hasta 1 MB
EN_LINEA = 512 * 1024
#: cuánto del comienzo se mira para saber si es un binario (un 0 en esos bytes, como git)
OLFATO = 8000


class Entrada(BaseModel):
    nombre: str
    ruta: str


class Falla(BaseModel):
    """Lo que no se pudo leer, para que la página lo diga bien y ofrezca qué hacer."""

    #: `no-existe` (no está, en ninguna de las máquinas donde se buscó), `secreto` (una llave, o lo que veta
    #: `[bus] no_leer` a otra máquina), `no-contesta` (su máquina no responde) o `no-se-lee` (otra cosa: un permiso)
    caso: str
    #: la ruta, como se pidió (con «máquina:» si es de otra)
    ruta: str = ""
    #: la máquina donde se pidió ("" esta)
    maquina: str = ""
    #: las otras máquinas donde también se buscó, sin hallarlo
    buscado: list[str] = []
    #: la carpeta más cercana que sí está, como se vuelve a pedir (con «máquina:» si es de otra); "" si ninguna
    carpeta: str = ""


class Generado(BaseModel):
    """Las líneas [desde, hasta) de un .md, desde 0, que escribe un programa, y por qué no se editan."""

    desde: int
    hasta: int
    porque: str


class Documento(BaseModel):
    hilo: str
    titulo: str
    error: str = ""
    carpeta: str = "."
    archivo: str = ""
    #: la carpeta de arriba, relativa a la del hilo; None si ya es la del hilo
    subir: str | None = None
    archivos: list[Entrada] = []
    markdown: str = ""
    texto: str = ""
    #: la ruta del archivo elegido cuando no se muestra entero (un binario, el resto de uno muy grande): para bajarlo
    #: (`GET /archivos/bajar`; con «máquina:» delante si es de otra)
    descarga: str = ""
    #: si es una imagen que la página muestra (.png, .jpg, .gif, .webp): su ruta, para pedirla a `GET /archivos/bajar` con
    #: `ver`
    imagen: str = ""
    #: lo que pesa el archivo elegido, en bytes (0 si es una carpeta o no se pudo leer)
    bytes: int = 0
    #: entre nodos: el contenido no vino en la respuesta (no cabe en el bus), y quien lo pidió lo trae por trozos
    por_trozos: bool = False
    #: lo que hay que saber de lo que se muestra (que se cortó)
    aviso: str = ""
    #: la máquina donde está, si no es esta
    maquina: str = ""
    #: un .md que se muestra entero: la versión de lo que se leyó (el sha256 de sus bytes), para guardarlo sin pisar
    #: un cambio de afuera; y por qué no se guarda desde la página ("" si se puede)
    version: str = ""
    solo_lectura: str = ""
    #: con `version`: los tramos que escribe un programa (telar.generados), que no se ofrecen para editar en el lugar. None
    #: si no se sabe: un nodo de antes, que tampoco sabe guardar un fragmento
    generados: list[Generado] | None = None
    #: si no estaba donde se pidió y se halló en otra máquina: cuál (también si es esta)
    hallado_en: str = ""
    #: lo que no se pudo, con qué hacer (`error` es la frase)
    falla: Falla | None = None


#: «máquina:» delante de una ruta, como la entiende `archivos.leer_en`
MAQUINA = re.compile(r"([A-Za-z0-9][\w-]*):(?!//)(.+)", re.S)


def _dentro(p: Path, base: Path) -> bool:
    return p == base or base in p.parents


def documento(ctx, hilo: str = "", archivo: str = "") -> Documento:
    if not hilo:
        if m := MAQUINA.match(archivo):
            pedida, ruta = m.group(1), m.group(2)
            d = _en_otra(ctx, pedida, ruta)
        else:
            pedida, ruta = "", archivo
            d = de_aqui(ctx, archivo)
        if d.falla is not None and d.falla.caso == "no-existe":
            return _buscar_en_otras(ctx, ruta, pedida, d)
        return d
    from telar.servicios import ErrorDeServicio
    from telar.servicios import fichas

    try:
        h = fichas.ficha(ctx, hilo).hilo
    except ErrorDeServicio as e:
        return _fallo(hilo, "no-se-lee", str(e), hilo=hilo)
    ficha = h.get("ficha") or {}
    titulo = ficha.get("titulo") or hilo
    ruta = h.get("ruta") or ""
    if not h.get("vinculado") or not ruta or not os.path.isdir(ruta):
        return _fallo(titulo, "no-se-lee", f"«{hilo}» no tiene una carpeta en esta máquina", hilo=hilo)
    base = Path(ruta).resolve()
    if archivo:
        elegido = (base / archivo).resolve()
        if not _dentro(elegido, base):
            # sale de la carpeta del hilo (`../`, un enlace que apunta afuera): como cualquier archivo de la máquina
            return de_aqui(ctx, str(elegido))
    elif ficha.get("documento"):
        elegido = Path(ficha["documento"]).resolve()
    else:
        elegido = None
    return _editable(ctx, _leer(hilo, titulo, base, elegido), elegido)


def _fallo(titulo: str, caso: str, error: str, *, hilo: str = "", ruta: str = "", carpeta: str = "",
           maquina: str = "") -> Documento:
    """Un documento que no se pudo: la frase en `error`, y en `falla` lo que la página necesita para decirlo bien."""
    return Documento(hilo=hilo, titulo=titulo, error=error, maquina=maquina,
                     falla=Falla(caso=caso, ruta=ruta, carpeta=carpeta, maquina=maquina))


def _cercana(p: Path, base: Path | None) -> Path | None:
    """La carpeta más cercana a `p` (que no está) que sí está: dentro de `base`, si la hay."""
    for a in p.parents:
        if base is not None and not _dentro(a, base):
            return None
        if a.is_dir():
            return a
    return None


def _no_esta(p: Path, cerca: Path | None, dicha: str) -> str:
    """Por qué no está `p`, dicho con la carpeta más cercana que sí (`cerca`, dicha como se vuelve a pedir)."""
    if cerca is None:
        return "no existe en esta máquina"
    donde = dicha if dicha not in ("", ".") else "la raíz"
    if cerca == p.parent:
        return f"{donde} no tiene un archivo con ese nombre"
    falta = p.relative_to(cerca).parts[0]
    return f"{donde} no tiene {falta}/"


def de_aqui(ctx, archivo: str, *, de_otra: bool = False) -> Documento:
    """Un archivo o una carpeta de esta máquina (`archivo`: absoluto, con `~` o relativo a la raíz), con los de al
    lado: cualquiera, salvo lo secreto (y, si lo pide otra máquina, lo que veta `[bus] no_leer`). En una carpeta
    conocida (`archivos.base_de`), sin salir de ella; si no, desde la carpeta donde está, y hacia arriba."""
    from telar.servicios import archivos

    raiz = Path(ctx.config.raiz).expanduser().resolve()
    p = Path(archivo).expanduser() if archivo else raiz
    # resolve() sigue los enlaces: uno que apunta a una llave es la llave
    elegido = (p if p.is_absolute() else raiz / p).resolve()
    como = (lambda x: os.path.relpath(x, raiz)) if _dentro(elegido, raiz) else _nombrar
    nombre = elegido.name or archivo or "/"
    if razon := archivos.secreto(ctx, elegido):
        return _fallo(nombre, "secreto", razon, ruta=como(elegido))
    if de_otra and archivos.vetado(ctx, elegido):
        return _fallo(nombre, "secreto", "no se lee desde otra máquina ([bus] no_leer)", ruta=como(elegido))
    base = archivos.base_de(ctx, elegido)
    # a otra máquina, el contenido va en la respuesta solo si cabe en el bus: si no, lo trae ella por trozos
    en_linea = EN_LINEA if de_otra else None
    if not elegido.exists():
        cerca = _cercana(elegido, None)
        cerca = cerca if cerca is not None and not archivos.secreto(ctx, cerca) else None
        dicha = (os.path.relpath(cerca, raiz) if _dentro(cerca, raiz) else _nombrar(cerca)) if cerca else ""
        return _fallo(nombre, "no-existe", _no_esta(elegido, cerca, dicha), ruta=como(elegido), carpeta=dicha)
    if base is None:
        # fuera de lo conocido: se lee igual, y se recorre desde su carpeta (y hacia arriba); no se guarda
        carpeta = elegido if elegido.is_dir() else elegido.parent
        doc = _leer("", nombre, carpeta, elegido, _nombrar, en_linea)
        if carpeta.parent != carpeta and not archivos.secreto(ctx, carpeta.parent):
            doc.subir = _nombrar(carpeta.parent)
        return _editable(ctx, doc, elegido)
    nombre_de = (lambda x: os.path.relpath(x, raiz)) if base == raiz else _nombrar
    titulo = os.path.relpath(elegido, base) if elegido != base else base.name
    return _editable(ctx, _leer("", titulo if base == raiz or elegido == base else f"{base.name}/{titulo}", base, elegido,
                                nombre_de, en_linea), elegido)


def _editable(ctx, doc: Documento, elegido: Path | None) -> Documento:
    """Si el .md que muestra `doc` se puede guardar desde la página (telar.servicios.archivos, `no_editable`): si no, por
    qué, en `solo_lectura`."""
    from telar.servicios import archivos

    md = doc.version or (doc.por_trozos and elegido is not None and elegido.suffix.lower() == ".md")
    if md and not doc.solo_lectura and elegido is not None and not doc.error and getattr(ctx, "config", None):
        doc.solo_lectura = archivos.no_editable(ctx, elegido)
    return doc


def _nombrar(p: Path) -> str:
    """Una ruta fuera de la raíz, como se vuelve a pedir: entera, con `~` si está en la carpeta personal."""
    casa = Path.home().resolve()
    return "~/" + os.path.relpath(p, casa) if casa in p.parents else str(p)


#: cuánto se espera a otra máquina: al leer lo que se pidió, y al buscar en ella lo que no estaba donde se pidió
ESPERA = 20
ESPERA_BUSCAR = 8


def _en_otra(ctx, maquina: str, ruta: str, espera: float = ESPERA) -> Documento:
    """El documento de otra máquina: lo arma su nodo (`archivo-leer` con `documento`), y sus rutas vuelven con la
    máquina delante. Sin bus, o si es esta, aquí."""
    from telar import bus as mod_bus

    if not mod_bus.hay_bus(ctx.config) or maquina == mod_bus.maquina(ctx.config):
        return de_aqui(ctx, ruta)
    en = f"{maquina}:"
    titulo = f"{ruta.rstrip('/').rsplit('/', 1)[-1] or ruta} · en {maquina}"
    r = mod_bus.pedir(ctx.config, maquina, "archivo-leer", {"ruta": ruta, "documento": True}, espera=espera)
    if not r.get("ok"):
        # sin código, el bus: la máquina no contestó (fuera de línea, sin su nodo, un telar que no atiende el verbo)
        codigo = r.get("codigo")
        caso = "no-contesta" if codigo is None else "no-existe" if codigo == 404 else "secreto" if codigo == 403 else "no-se-lee"
        return _fallo(titulo, caso, r.get("error") or f"{maquina} no pudo leer {ruta}", ruta=en + ruta, maquina=maquina)
    if isinstance(r.get("documento"), dict):
        d = Documento.model_validate(r["documento"])
        if "bytes" not in r["documento"] and d.archivo.lower().endswith((".html", ".htm")):
            # un nodo de antes manda el .html en el documento, o «no se muestra» si es grande: el visor lo pide igual a
            # /archivos/ver, que lo trae o dice por qué no
            d = d.model_copy(update={"texto": "", "descarga": ""})
        if d.por_trozos:
            d = _traer_contenido(ctx, maquina, ruta, d)
        con = lambda x: en + x if x and not x.startswith(en) else x  # noqa: E731
        viejo = f"{maquina} tiene un telar de antes, que no sabe guardar: desde aquí solo se lee"
        falla = d.falla.model_copy(update={"ruta": con(d.falla.ruta or ruta), "carpeta": con(d.falla.carpeta),
                                           "maquina": maquina}) if d.falla is not None else None
        if falla is None and (d.error or d.texto == "no existe"):
            # un nodo de antes: sin `falla`, solo la frase (y uno que no está, como su texto)
            falla = Falla(caso="no-se-lee" if d.error else "no-existe", ruta=en + ruta, maquina=maquina)
            d = d.model_copy(update={"error": d.error or "no existe", "texto": ""})
        return d.model_copy(update={
            "titulo": f"{d.titulo} · en {maquina}", "maquina": maquina, "hilo": "", "falla": falla,
            "solo_lectura": d.solo_lectura or (viejo if d.markdown and not d.version else ""),
            "archivo": con(d.archivo), "subir": con(d.subir) if d.subir is not None else None,
            "archivos": [Entrada(nombre=a.nombre, ruta=con(a.ruta)) for a in d.archivos],
            # se baja desde aquí (`GET /archivos/bajar`), que lo trae de allá por trozos
            "descarga": con(d.descarga), "imagen": con(d.imagen)})
    # un nodo de antes: solo el archivo
    a = r.get("archivo") or {}
    ruta_alla = str(a.get("ruta") or ruta)
    texto = str(a.get("texto") or "")
    es_md = ruta_alla.lower().endswith((".md", ".markdown"))
    return Documento(hilo="", titulo=f"{ruta_alla.rsplit('/', 1)[-1]} · en {maquina}", archivos=[], carpeta="",
                     archivo=en + ruta_alla, markdown=texto if es_md else "", texto="" if es_md else texto,
                     aviso="el archivo es más largo: se muestra hasta donde alcanza" if a.get("recortado") else "",
                     maquina=maquina,
                     solo_lectura=f"{maquina} tiene un telar de antes, que no sabe guardar: desde aquí solo se lee" if es_md
                     else "")


def _traer_contenido(ctx, maquina: str, ruta: str, d: Documento) -> Documento:
    """El .md o el texto de otra máquina que no cupo en su respuesta (`por_trozos`), traído por trozos
    (telar.servicios.archivos, `traer`) y puesto como si se hubiera leído aquí (`poner_contenido`): su versión es la
    de sus bytes, la misma que calcula allá quien lo guarda. Lo que no llega queda como una falla que dice por qué."""
    import tempfile

    from telar.servicios import ErrorDeServicio, archivos

    try:
        with tempfile.TemporaryFile() as f:
            _, total = archivos.traer(ctx, maquina, ruta, f, hasta=a_leer(d.bytes) if d.bytes else None)
            crudo = f.read()
    except ErrorDeServicio as e:
        return d.model_copy(update={"error": str(e), "por_trozos": False, "falla": Falla(
            caso=archivos.caso_de(e.codigo), ruta=d.archivo or ruta, carpeta=d.carpeta)})
    solo_lectura, sabe = d.solo_lectura, d.generados is not None
    d = d.model_copy(update={"por_trozos": False, "bytes": total, "solo_lectura": ""})
    poner_contenido(d, d.archivo or ruta, crudo, total)
    if not sabe:  # lo que dice si allá se guarda un fragmento es su nodo, no lo que se calculó aquí
        d.generados = None
    if d.markdown and not d.solo_lectura:
        # guardar va al nodo de allá en un solo pedido (`archivo-escribir`), y un pedido del bus lleva hasta 1 MB
        d.solo_lectura = solo_lectura or (f"pesa {archivos.mb(total)}: por el bus se guarda hasta "
                                          f"{archivos.mb(EN_LINEA)}; edítalo en {maquina}")
    if d.aviso:
        d.descarga = ruta
    return d


def _buscar_en_otras(ctx, ruta: str, pedida: str, d: Documento) -> Documento:
    """`ruta` no está en la máquina `pedida` ("" esta): se busca en esta (si no era ella) y en las otras de la persona
    que no se sabe que están fuera de línea (telar.alcance), y se abre donde esté, diciéndolo. Si no está en ninguna,
    `d` (su falla dice dónde se buscó). Sin bus, `d`."""
    from telar import bus as mod_bus

    if not mod_bus.hay_bus(ctx.config):
        return d
    aqui = mod_bus.maquina(ctx.config)
    pedida = pedida or aqui
    try:
        from telar import alcance

        otras = sorted(m for m, a in alcance.todas(ctx.config).items() if m != aqui and not a.fuera)
    except Exception:  # noqa: BLE001 - sin poder leer las fotos, solo esta
        otras = []
    buscado: list[str] = []
    for m in [aqui, *otras]:
        if m == pedida:
            continue
        h = de_aqui(ctx, ruta) if m == aqui else _en_otra(ctx, m, ruta, espera=ESPERA_BUSCAR)
        if h.falla is None and not h.error:
            titulo = h.titulo if m != aqui else f"{h.titulo} · en {aqui}"
            return h.model_copy(update={"hallado_en": m, "titulo": titulo,
                                        "aviso": "; ".join(x for x in (f"no está en {pedida}: este es el de {m}", h.aviso) if x)})
        if h.falla is not None and h.falla.caso == "secreto":
            return h.model_copy(update={"hallado_en": m})
        if h.falla is not None and h.falla.caso == "no-existe":
            buscado.append(m)
    if not buscado or d.falla is None:
        return d
    return d.model_copy(update={"error": f"no existe en {pedida} ni en {', '.join(buscado)}",
                                "falla": d.falla.model_copy(update={"buscado": buscado})})


def _leer(hilo: str, titulo: str, base: Path, elegido: Path | None, nombre=None,
          en_linea: int | None = None) -> Documento:
    """La carpeta y el archivo elegido, sin salir de `base`. `nombre`: cómo se dice cada ruta (por defecto,
    relativa a `base`); `en_linea`, como en `_contenido`."""
    nombre = nombre or (lambda x: os.path.relpath(x, base))
    # resolve() ya siguió los enlaces: si apunta afuera, se nota aquí
    if elegido is not None and not _dentro(elegido, base):
        return _fallo(titulo, "no-se-lee", "ese archivo no es de la carpeta del hilo" if hilo
                      else "ese archivo está fuera de la carpeta que se recorre", hilo=hilo)
    if elegido is not None and not elegido.exists():
        cerca = _cercana(elegido, base)
        dicha = nombre(cerca) if cerca is not None else ""
        return _fallo(titulo, "no-existe", _no_esta(elegido, cerca, dicha), hilo=hilo, ruta=nombre(elegido), carpeta=dicha)
    es_carpeta = elegido is not None and elegido.is_dir()
    carpeta = elegido if es_carpeta else elegido.parent if elegido is not None else base
    try:
        entradas = [e for e in os.scandir(carpeta) if not e.name.startswith(".") and e.name != "node_modules"]
    except OSError:
        entradas = []
    entradas.sort(key=lambda e: (not e.is_dir(), e.name.lower()))
    archivos = [Entrada(nombre=e.name + ("/" if e.is_dir() else ""), ruta=nombre(Path(e.path))) for e in entradas]
    doc = Documento(hilo=hilo, titulo=titulo, carpeta=nombre(carpeta), archivos=archivos,
                    subir=(nombre(carpeta.parent) if carpeta != base else None))
    if elegido is None or es_carpeta:
        return doc
    _contenido(doc, elegido, nombre(elegido), en_linea)
    return doc


def _contenido(doc: Documento, elegido: Path, como: str, en_linea: int | None = None) -> None:
    """Pone en `doc` el archivo elegido (`como`: su ruta, como se dice): su texto o su markdown, o, si no se
    muestra, por qué y `descarga`. Si no se pudo leer, `error` y `falla`.

    Un .html no se lee: el visor lo dibuja en un iframe que lo pide entero a `GET /archivos/ver`. Una imagen (por su
    contenido, no por su nombre) tampoco: `imagen` dice cuál pedir. Un binario (un 0 en
    sus primeros bytes) no se muestra: `falla` con el caso `binario`, y `descarga`. Un .md o un texto, entero hasta
    TOPE_MOSTRAR; más grande, su comienzo (COMIENZO), sin guardarse, y `aviso` dice cuánto se ve. Con `en_linea` (lo que pide otra
    máquina: lo que cabe en una respuesta del bus), uno más grande va sin su contenido (`por_trozos`): quien lo pidió
    lo trae por trozos (`_en_otra`)."""
    from telar.dibujado import es_html
    from telar.servicios import capturas

    doc.archivo = como
    try:
        with open(elegido, "rb") as f:
            tamano = os.fstat(f.fileno()).st_size
            cabeza = f.read(OLFATO) if not es_html(elegido.name) else b""
    except FileNotFoundError:
        doc.error, doc.falla = "no existe", Falla(caso="no-existe", ruta=como, carpeta=doc.carpeta)
        return
    except OSError as e:
        doc.error = "no tengo permiso para leerlo" if isinstance(e, PermissionError) else f"no se pudo leer: {e.strerror or e}"
        doc.falla = Falla(caso="no-se-lee", ruta=como, carpeta=doc.carpeta)
        return
    doc.bytes = tamano
    if es_html(elegido.name):
        return
    if capturas.tipo_de(cabeza):
        doc.imagen = str(elegido)
        return
    if b"\0" in cabeza:
        doc.error = "es un archivo binario: no se muestra aquí"
        doc.falla = Falla(caso="binario", ruta=como, carpeta=doc.carpeta)
        doc.descarga = str(elegido)
        return
    if en_linea is not None and tamano > en_linea:
        doc.por_trozos = True
        if elegido.suffix.lower() == ".md":
            doc.generados = []  # este nodo sabe: cuáles son lo dice quien lo trae, con el texto entero
        return
    try:
        with open(elegido, "rb") as f:
            crudo = f.read(a_leer(tamano))
    except OSError as e:
        doc.error, doc.falla = f"no se pudo leer: {e.strerror or e}", Falla(caso="no-se-lee", ruta=como, carpeta=doc.carpeta)
        return
    poner_contenido(doc, elegido.name, crudo, tamano)
    if doc.aviso:
        doc.descarga = str(elegido)


def a_leer(tamano: int) -> int:
    """Cuánto se lee de un .md o un texto de `tamano` bytes para mostrarlo: entero hasta TOPE_MOSTRAR; si no, su
    comienzo (COMIENZO)."""
    return tamano if tamano <= TOPE_MOSTRAR else COMIENZO


def poner_contenido(doc: Documento, nombre: str, crudo: bytes, tamano: int) -> None:
    """El .md o el texto `crudo` (de `tamano` bytes en su archivo), en `doc`: entero hasta TOPE_MOSTRAR, y si no, su
    comienzo hasta la última línea entera, sin guardarse, con un `aviso` que dice cuánto se ve."""
    from telar import generados
    from telar.servicios import archivos

    entero = tamano <= TOPE_MOSTRAR
    if not entero:
        crudo = crudo[:COMIENZO]
        crudo = crudo[: crudo.rfind(b"\n") + 1] or crudo
        doc.aviso = (f"pesa {archivos.mb(tamano)}: se muestran los primeros {archivos.mb(len(crudo))}, sin editar; "
                     "el resto, al bajarlo")
    if nombre.lower().endswith(".md"):
        doc.markdown = crudo.decode("utf-8", "replace")
        if not entero:
            doc.solo_lectura = f"pesa {archivos.mb(tamano)}: aquí se ve solo su comienzo, y guardarlo lo cortaría"
            return
        doc.version = archivos.version_de(crudo)
        doc.generados = [Generado(desde=r.desde, hasta=r.hasta, porque=r.porque) for r in generados.regiones(doc.markdown)]
        try:
            crudo.decode("utf-8")
        except UnicodeDecodeError:
            # lo que se muestra no es lo que hay: guardarlo cambiaría los bytes que no se leyeron
            doc.solo_lectura = "no es UTF-8 válido: guardarlo desde aquí cambiaría lo que no se pudo leer"
    else:
        doc.texto = crudo.decode("utf-8", "replace")
