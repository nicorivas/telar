"""Leer un documento como lo declara el perfil, y devolver una `Ficha`.

El perfil dice qué secciones tiene un documento y de qué tipo es cada una; aquí se
cumple esa declaración sobre el texto real. Nada de esto sabe qué es un proyecto:
recibe un `Arquetipo` y un archivo, y devuelve `telar.modelo.Ficha`.

Dos formas de encontrar una sección:

  * **anclada** — la sección declara `encabezado`, una expresión regular contra la
    línea del encabezado. El cuerpo llega hasta el siguiente encabezado de nivel
    igual o mayor (`## Estado` termina en el siguiente `##` o `#`, y se queda con
    sus `###`).
  * **sin anclar** — la sección no declara `encabezado`: se busca en todo el
    documento lo primero que calce con el tipo. Es lo que hace posible la
    convención mínima, que no sabe cómo se llaman las secciones de nadie.

El front matter YAML (`---` … `---` al principio) se descuenta antes de leer: si
no, el primer párrafo de cualquier documento sería su metadata. De él se lee una sola
cosa, `responsable: Nombre Apellido`: quién lleva la unidad. Una casilla que no dice de
quién es (ni `@Nombre Apellido:` al comienzo ni `@owner(…)`) es de ese responsable, y lo
dice (`Pendiente.dueno_de = "documento"`); la marca de la línea manda sobre lo heredado.
"""

from __future__ import annotations

import re
from dataclasses import replace
from datetime import datetime
from pathlib import Path
from typing import NamedTuple

from telar.modelo import Ficha, Pendiente
from telar.perfil import Arquetipo, Perfil, Seccion

__all__ = [
    "leer",
    "parsear",
    "marcas",
    "responsable_de",
    "heredar",
    "limpiar",
    "sin_escapes",
    "indice",
    "ubicar",
    "ficha_de",
    "tablas_de_campos",
    "TablaDeCampos",
]

_ENCABEZADO = re.compile(r"^(#{1,6})\s+(.*)$")
_VINETA = re.compile(r"^\s*[-*+]\s+(?:\[([ xX>~])\]\s*)?(.*)$")
_FILA = re.compile(r"^\s*\|(.+)\|\s*$")
_SEPARADOR = re.compile(r"^[\s|:-]+$")
_FRONT = re.compile(r"\A---\n.*?\n---\n", re.S)
#: el id estable de una casilla, en un comentario al final de su línea: `<!-- id: c-1a2b3c -->` (telar.vinetas
#: lo pone la primera vez que escribe la casilla; el proveedor `markdown` y telar.tipos.tarea leen el mismo).
#: Solo cuenta el que cierra la línea: uno en medio es texto (una nota, un ejemplo), y se lee con `id_en`
ID_CASILLA = re.compile(r"<!--\s*id:\s*([^\s<>]+?)\s*-->(?=\s*$)", re.I)


def id_en(texto: str) -> re.Match | None:
    """El `<!-- id: … -->` que cierra el texto de una casilla, o None. Uno dentro de un `código` (una casilla
    que habla de la sintaxis) no es su id: el comentario no se ve como comentario ahí, se ve como texto."""
    m = ID_CASILLA.search(texto)
    if m is None or texto[:m.start()].count("`") % 2:
        return None
    return m


#: un enlace markdown: `[texto](url)`, con la url que puede traer un nivel de paréntesis adentro
#: («…/Faro_(empresa)»): cortar en el primer «)» dejaba el resto colgando
_ENLACE = re.compile(r"\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)")


def limpiar(texto: str) -> str:
    """Saca el adorno de markdown que estorba para leer: negritas, enlaces, comentarios. Un `*` o un `_` escapado
    (`\\*`) es el signo y no un adorno: no abre ni cierra una cursiva, y no se corta al final."""
    texto = re.sub(r"<!--.*?-->", "", texto, flags=re.S)
    texto = _ENLACE.sub(r"\1", texto)
    texto = re.sub(r"(?<!\\)\*\*(.+?)(?<!\\)\*\*", r"\1", texto)
    texto = re.sub(r"(?<![\w\\])[_*](\S.*?\S)(?<!\\)[_*](?!\w)", r"\1", texto)
    texto = re.sub(r"^[\s`*_>]+", "", texto).rstrip()
    return re.sub(r"(?<!\\)[\s`*_>]+$", "", texto)


#: lo que markdown escapa con una barra: la puntuación ASCII (CommonMark). `# 01\. Reconocimiento` lleva la barra
#: para que el número no abra una lista; se lee «01. Reconocimiento»
_ESCAPE = re.compile(r"\\([!\"#$%&'()*+,\-./:;<=>?@\[\\\]^_`{|}~])")
#: un `código` en la línea: adentro la barra es texto
_CODIGO = re.compile(r"(?<!\\)(`+)(?!`).*?(?<!`)\1(?!`)")


def sin_escapes(texto: str) -> str:
    """El texto como se lee, sin las barras con que markdown escapa la puntuación: `01\\. Reconocimiento` es
    «01. Reconocimiento» y `\\#3`, «#3». Se quedan las de un `código` y las que no escapan nada (`C:\\Users`).
    Es para el título de un documento, el nombre de una unidad en todas las vistas."""
    salida, desde = [], 0
    for m in _CODIGO.finditer(texto):
        salida += [_ESCAPE.sub(r"\1", texto[desde:m.start()]), m.group(0)]
        desde = m.end()
    salida.append(_ESCAPE.sub(r"\1", texto[desde:]))
    return "".join(salida)


# ── partir el documento ─────────────────────────────────────────────────────────

def _sin_front(texto: str) -> str:
    return _FRONT.sub("", texto, count=1)


#: `responsable: Ana Pérez` en el front matter (una línea, sin sangría: un valor anidado no es este)
_RESPONSABLE = re.compile(r"^responsable[ \t]*:[ \t]*(.*?)[ \t]*$", re.M)


def responsable_de(texto: str) -> str:
    """El `responsable:` del front matter del documento, o "" si no lo dice. Las comillas y una `@` delante
    («@Ana Pérez») no son parte del nombre."""
    m = _FRONT.match(texto)
    r = _RESPONSABLE.search(m.group(0)) if m else None
    if r is None:
        return ""
    return r.group(1).strip().strip("\"'").strip().lstrip("@").strip()


def heredar(pendientes: tuple[Pendiente, ...], responsable: str) -> tuple[Pendiente, ...]:
    """Los pendientes con el responsable del documento en los que no dicen quién (`dueno_de = "documento"`). Los
    que lo dicen, como estaban: la marca de la línea manda."""
    if not responsable:
        return pendientes
    return tuple(p if p.dueno else replace(p, dueno=responsable, dueno_de="documento") for p in pendientes)


class _Linea(str):
    """Una línea del documento que sabe, si es una casilla, cuál es entre las que dicen lo mismo: la `cual`-ésima
    de `de` (desde 1, en el orden del documento). Las secciones se reparten las líneas (y una sección se queda
    con sus subsecciones, así que la misma línea puede estar en dos), y sin esto dos casillas iguales sin id
    serían una sola: no se sabría a cuál escribirle (telar.vinetas.buscar)."""

    cual: int = 0
    de: int = 0
    #: su número en el documento entero (desde 0, contando el front matter, como las cuenta telar.frontmatter); -1 si
    #: no se sabe
    n: int = -1


def _numeradas(texto: str) -> list[_Linea]:
    """Las líneas del documento sin su front matter, como `_sin_front(texto).splitlines()`, cada una con su número en
    el documento entero (`n`): el de su línea partida por «\\n», que es como cuenta las líneas telar.frontmatter. Así
    lo que lee la ficha se puede escribir en el mismo lugar (`tablas_de_campos`)."""
    front = _FRONT.match(texto)
    desde = front.group(0).count("\n") if front else 0
    cuerpo = texto[front.end():] if front else texto
    crudas = cuerpo.split("\n")
    if crudas and crudas[-1] == "":
        crudas.pop()  # el salto del final no abre una línea (splitlines tampoco)
    salida: list[_Linea] = []
    for n, cruda in enumerate(crudas, desde):
        for pedazo in cruda.splitlines() or [""]:
            linea = _Linea(pedazo)
            linea.n = n
            salida.append(linea)
    return salida


def _con_lugar(lineas: list[str]) -> list[str]:
    """Las líneas, con `cual` y `de` en las que son casillas (`_Linea`); el resto, tal cual."""
    por_texto: dict[str, list[_Linea]] = {}
    salida: list[str] = []
    for linea in lineas:
        m = _VINETA.match(linea)
        valor = marcas(limpiar(m.group(2)))[0] if m and m.group(1) is not None else ""
        if not valor:
            salida.append(linea)
            continue
        propia = linea if isinstance(linea, _Linea) else _Linea(linea)
        por_texto.setdefault(valor, []).append(propia)
        salida.append(propia)
    for iguales in por_texto.values():
        for i, propia in enumerate(iguales, 1):
            propia.cual, propia.de = i, len(iguales)
    return salida


def _bloques(lineas: list[str]) -> list[tuple[int, str, list[str]]]:
    """(nivel, línea del encabezado, cuerpo) por cada sección, más el preámbulo.

    El preámbulo —lo que va antes del primer encabezado— es un bloque de nivel 0 con
    encabezado vacío. El cuerpo de un encabezado llega hasta el siguiente de nivel
    igual o mayor, así que una sección se queda con sus subsecciones.
    """
    bloques: list[tuple[int, str, list[str]]] = []
    nivel, encabezado, cuerpo = 0, "", []
    for linea in lineas:
        m = _ENCABEZADO.match(linea)
        if m:
            bloques.append((nivel, encabezado, cuerpo))
            nivel, encabezado, cuerpo = len(m.group(1)), linea, []
            continue
        cuerpo.append(linea)
    bloques.append((nivel, encabezado, cuerpo))

    # el cuerpo de cada bloque absorbe los bloques de nivel mayor que le siguen
    salida: list[tuple[int, str, list[str]]] = []
    for i, (niv, enc, cue) in enumerate(bloques):
        completo = list(cue)
        for niv2, enc2, cue2 in bloques[i + 1:]:
            if niv2 <= niv or niv == 0:
                break
            completo.append(enc2)
            completo.extend(cue2)
        salida.append((niv, enc, completo))
    return salida


# ── extraer cada tipo ───────────────────────────────────────────────────────────

_RAYA = re.compile(r"^\s*([-*_])(?:\s*\1){2,}\s*$")


def _es_texto(linea: str) -> bool:
    """¿Es una línea de prosa? Una viñeta es `-`, `*` o `+` seguido de espacio: `**Vendido.**`
    abre en negrita y es texto (descartarla dejaba vacío el `## Estado` que abre así)."""
    t = linea.strip()
    if not t or _VINETA.match(t) or _RAYA.match(t):
        return False
    return not t.startswith(("|", ">", "#", "<!--", "```"))


def _prosa(cuerpo: list[str]):
    """Las líneas del cuerpo, cada una con si es prosa. La continuación sangrada de una viñeta
    es parte de la viñeta, no un párrafo: no cuenta como texto."""
    en_vineta = False
    for linea in cuerpo:
        if _VINETA.match(linea):
            en_vineta = True
            yield linea, False
            continue
        if en_vineta and linea.strip() and linea[:1] in (" ", "\t"):
            yield linea, False
            continue
        if linea.strip():
            en_vineta = False
        yield linea, _es_texto(linea)


def _linea(cuerpo: list[str]) -> str:
    for linea, texto in _prosa(cuerpo):
        if texto:
            return limpiar(linea)
    return ""


def _parrafo(cuerpo: list[str]) -> str:
    juntas: list[str] = []
    for linea, texto in _prosa(cuerpo):
        if texto:
            juntas.append(linea.strip())
        elif juntas:
            break
    return limpiar(" ".join(juntas))


def _texto(cuerpo: list[str]) -> str:
    return "\n".join(cuerpo).strip()


def _lista(cuerpo: list[str], maximo: int) -> tuple[str, ...]:
    salida = []
    for linea in cuerpo:
        m = _VINETA.match(linea)
        if m:
            valor = limpiar(m.group(2))
            if valor:
                salida.append(valor)
    return tuple(salida[:maximo] if maximo else salida)


#: una marca entre paréntesis en una viñeta: `@owner(Ana Pérez)`, `@deadline(2026-10-14)`, `@prioridad(P1)`
_MARCA = re.compile(r"\s*(?:->|→)?\s*@(owner|due[nñ]o|responsable|para|deadline|vence|desde|prioridad|priority)\(([^)]*)\)", re.I)
#: quién al comienzo, como lo escribe la gente: «@Ana Pérez: revisar el NDA» (nombres con mayúscula)
_QUIEN = re.compile(r"^@([A-ZÁÉÍÓÚÑ][\w.'-]*(?:\s+[A-ZÁÉÍÓÚÑ][\w.'-]*){0,3})\s*:\s+")


def marcas(texto: str) -> tuple[str, str, str]:
    """(texto sin marcas, responsable, fecha límite) de una viñeta.

    El responsable sale de `@owner(…)` en cualquier parte o de `@Nombre Apellido:` al comienzo; la
    fecha, de `@deadline(AAAA-MM-DD)`. `@para(…)` también dice quién («-> @para(Ana)»). Las marcas no
    se muestran (tampoco `@prioridad(…)` ni `@desde(…)`), ni la flecha que las anuncia: el texto
    queda como lo leería una persona."""
    dueno, vence = "", ""
    for clave, valor in _MARCA.findall(texto):
        clave, valor = clave.lower(), valor.strip()
        if clave in ("owner", "dueño", "dueno", "responsable", "para") and valor:
            dueno = dueno or valor
        elif clave in ("deadline", "vence") and re.fullmatch(r"\d{4}-\d{2}-\d{2}", valor):
            vence = vence or valor
    texto = _MARCA.sub("", texto).strip()
    m = _QUIEN.match(texto)
    if m:
        dueno = dueno or m.group(1)
        texto = texto[m.end():].strip()
    return texto, dueno, vence


def _casillas(cuerpo: list[str], maximo: int, origen: str) -> tuple[Pendiente, ...]:
    salida = []
    for linea in cuerpo:
        m = _VINETA.match(linea)
        if not m or m.group(1) is None:
            continue
        marca = m.group(1).lower()
        valor, dueno, vence = marcas(limpiar(m.group(2)))
        if not valor:
            continue
        ident = id_en(m.group(2))
        salida.append(
            Pendiente(
                texto=valor,
                hecho=marca == "x",
                en_curso=marca == ">",
                origen=origen,
                dueno=dueno,
                dueno_de="linea" if dueno else "",
                vence=vence,
                id_casilla=ident.group(1) if ident else "",
                cual=getattr(linea, "cual", 0),
                de=getattr(linea, "de", 0),
            )
        )
    if not maximo:
        return tuple(salida)
    # el tope cuenta lo abierto: los hechos no ocupan lugar (con tres hechos arriba, un tope de 6 dejaba
    # fuera casi todo lo pendiente), pero se quedan, para que la referencia `faro:n` no cambie de dueño
    abiertos, recortada = 0, []
    for p in salida:
        if not p.hecho:
            if abiertos >= maximo:
                continue
            abiertos += 1
        recortada.append(p)
    return tuple(recortada)


def _tabla(cuerpo: list[str], maximo: int) -> dict[str, str]:
    return _tabla_y_lugar(cuerpo, maximo)[0]


def _tabla_y_lugar(cuerpo: list[str], maximo: int) -> tuple[dict[str, str], tuple[int, int] | None]:
    """(la primera tabla del cuerpo, fila → celda de al lado; dónde está en el documento: (su primera línea, la que
    sigue a la última), con los números de `_numeradas`, o None si no hay tabla o no se sabe)."""
    filas: list[list[str]] = []
    vistas: list[str] = []
    for linea in cuerpo:
        m = _FILA.match(linea)
        if not m:
            if filas:
                break  # la tabla terminó; otra tabla más abajo no es esta
            continue
        vistas.append(linea)
        if _SEPARADOR.match(linea):
            continue
        celdas = [limpiar(c) for c in m.group(1).split("|")]
        if len(celdas) >= 2 and celdas[0]:
            filas.append(celdas)
    if len(filas) > 1:
        # la primera fila es cabecera solo si la de abajo era el separador `|---|---|`
        indices = [i for i, l in enumerate(cuerpo) if _FILA.match(l)]
        if len(indices) > 1 and _SEPARADOR.match(cuerpo[indices[1]]):
            filas = filas[1:]
    if maximo:
        filas = filas[:maximo]
    numeros = [getattr(x, "n", -1) for x in vistas]
    lugar = (numeros[0], numeros[-1] + 1) if filas and min(numeros) >= 0 else None
    return {f[0]: f[1] for f in filas}, lugar


def _valor(seccion: Seccion, cuerpo: list[str], captura: str | None):
    if seccion.tipo == "linea":
        return limpiar(captura) if captura else _linea(cuerpo)
    if seccion.tipo == "parrafo":
        return _parrafo(cuerpo)
    if seccion.tipo == "texto":
        return _texto(cuerpo)
    if seccion.tipo == "lista":
        return _lista(cuerpo, seccion.maximo)
    if seccion.tipo == "casillas":
        return _casillas(cuerpo, seccion.maximo, seccion.nombre)
    if seccion.tipo == "tabla":
        return _tabla(cuerpo, seccion.maximo)
    return _texto(cuerpo)  # pragma: no cover - `perfil` no deja llegar otro tipo


def _vacio(valor) -> bool:
    return valor in ("", (), {}, None)


def _buscar(seccion: Seccion, bloques: list[tuple[int, str, list[str]]]):
    """El valor de una sección: anclada por su encabezado, o lo primero que calce."""
    if seccion.tipo == "tabla":
        return _buscar_tabla(seccion, bloques)[0]
    patron = seccion.patron
    if patron is not None:
        for _, encabezado, cuerpo in bloques:
            m = patron.search(encabezado) if encabezado else None
            if m:
                captura = m.group(1) if m.re.groups else None
                return _valor(seccion, cuerpo, captura)
        return None

    # sin anclar: el documento entero para `texto`, y si no, lo primero que calce
    if seccion.tipo == "texto":
        todo = [l for _, enc, cue in bloques for l in ([enc] if enc else []) + cue]
        return _valor(seccion, todo, None)
    for _, encabezado, cuerpo in bloques:
        if seccion.tipo == "linea" and encabezado:
            m = _ENCABEZADO.match(encabezado)
            return limpiar(m.group(2)) if m else ""
        valor = _valor(seccion, cuerpo, None)
        if not _vacio(valor):
            return valor
    return None


def _buscar_tabla(seccion: Seccion, bloques) -> tuple[dict[str, str] | None, tuple[int, int] | None]:
    """El valor de una sección `tabla` y dónde está su tabla en el documento (`_tabla_y_lugar`): la primera tabla bajo
    su encabezado, o, sin encabezado, la primera tabla con filas del documento. (None, None) si no la encuentra."""
    patron = seccion.patron
    if patron is not None:
        for _, encabezado, cuerpo in bloques:
            if encabezado and patron.search(encabezado):
                return _tabla_y_lugar(cuerpo, seccion.maximo)
        return None, None
    for _, _, cuerpo in bloques:
        valor, lugar = _tabla_y_lugar(cuerpo, seccion.maximo)
        if valor:
            return valor, lugar
    return None, None


class TablaDeCampos(NamedTuple):
    """La tabla de una sección `tabla` en un documento (`tablas_de_campos`)."""

    #: el nombre de la sección («info»)
    seccion: str
    #: su `encabezado`, la expresión que la ancla; None si no está anclada (es la primera tabla del documento)
    encabezado: str | None
    #: dónde está su tabla: (su primera línea, la que sigue a la última), contando las líneas del documento entero desde
    #: 0, como telar.frontmatter; None si el documento no la tiene
    lugar: tuple[int, int] | None


def tablas_de_campos(texto: str, arquetipo: Arquetipo) -> list[TablaDeCampos]:
    """Las tablas de donde la ficha lee los campos de un documento (`{campo:X}`): una por cada sección `tabla` de su
    arquetipo, en su orden, la tenga o no el documento. [] si el arquetipo no declara ninguna sección `tabla`.

    Es la regla única de `{campo:X}`: la fila X de estas tablas, y de ninguna otra. La usan la ficha (`parsear`, de
    donde salen los campos de `telar proyectos`) y el editor de campos (telar.campos, al leer, escribir y agregar la
    fila que falta), así que no pueden decir cosas distintas."""
    secciones = [s for s in arquetipo.secciones if s.tipo == "tabla"]
    if not secciones:
        return []
    bloques = _bloques(_con_lugar(_numeradas(texto)))
    return [TablaDeCampos(s.nombre, s.encabezado, _buscar_tabla(s, bloques)[1]) for s in secciones]


# ── la ficha ────────────────────────────────────────────────────────────────────

def parsear(
    texto: str,
    arquetipo: Arquetipo,
    *,
    documento: Path | None = None,
    leida: datetime | None = None,
) -> Ficha:
    """Arma la `Ficha` de un texto según las secciones que declara el arquetipo."""
    bloques = _bloques(_con_lugar(_numeradas(texto)))

    titulo, estado = "", ""
    pendientes: tuple[Pendiente, ...] = ()
    secciones: dict[str, object] = {}
    faltan: list[str] = []

    for seccion in arquetipo.secciones:
        valor = _buscar(seccion, bloques)
        if valor is None or _vacio(valor):
            if seccion.requerida:
                faltan.append(seccion.nombre)
            if valor is None:
                continue
        if seccion.nombre == "titulo":
            titulo = sin_escapes(valor if isinstance(valor, str) else str(valor))
        elif seccion.nombre == "estado":
            estado = valor if isinstance(valor, str) else str(valor)
        elif seccion.nombre == "pendientes":
            pendientes = heredar(_como_pendientes(valor, seccion.nombre), responsable_de(texto))
        else:
            secciones[seccion.nombre] = valor

    nota = ""
    if faltan:
        nota = "falta la sección requerida: " + ", ".join(faltan)
    elif not arquetipo.secciones:
        nota = f"el arquetipo «{arquetipo.nombre}» no declara secciones"

    return Ficha(
        documento=documento,
        titulo=titulo,
        estado=estado,
        pendientes=pendientes,
        secciones=secciones,
        leida=leida or datetime.now(),
        nota=nota,
    )


def _como_pendientes(valor, origen: str) -> tuple[Pendiente, ...]:
    """`pendientes` puede declararse `casillas` (lo normal) o `lista`; ambas sirven."""
    if isinstance(valor, tuple) and all(isinstance(v, Pendiente) for v in valor):
        return valor
    if isinstance(valor, (tuple, list)):
        return tuple(Pendiente(texto=str(v), origen=origen) for v in valor)
    if isinstance(valor, str) and valor:
        return (Pendiente(texto=valor, origen=origen),)
    return ()


def leer(documento: Path, arquetipo: Arquetipo) -> Ficha:
    """La ficha de un documento. Si no se puede leer, una ficha vacía que dice por qué."""
    documento = Path(documento)
    if not documento.is_file():
        return Ficha(documento=documento, nota=f"no existe {documento}")
    try:
        texto = documento.read_text(encoding="utf-8", errors="replace")
    except OSError as e:
        return Ficha(documento=documento, nota=f"no se pudo leer: {e}")
    return parsear(texto, arquetipo, documento=documento)


# ── de una ruta a su arquetipo ──────────────────────────────────────────────────

def indice(perfil: Perfil, raiz: Path) -> dict[str, tuple[Arquetipo, Path]]:
    """Las unidades de trabajo del repositorio: ruta relativa → (arquetipo, documento).

    La clave es lo que se vincula a un hilo: la carpeta, en los arquetipos por
    carpeta; el archivo mismo, en los demás. Resolver el glob cuesta, así que quien
    necesite esto varias veces lo pide una y lo guarda.
    """
    raiz = Path(raiz)
    salida: dict[str, tuple[Arquetipo, Path]] = {}
    for arquetipo in perfil.arquetipos:
        for documento in arquetipo.documentos(raiz):
            unidad = arquetipo.carpeta_de(documento) if arquetipo.por_carpeta else documento
            try:
                clave = unidad.relative_to(raiz).as_posix()
            except ValueError:  # pragma: no cover - el glob no sale de la raíz
                continue
            salida.setdefault(clave, (arquetipo, documento))
    return salida


def ubicar(
    perfil: Perfil,
    raiz: Path,
    ruta: str | Path,
    *,
    mapa: dict[str, tuple[Arquetipo, Path]] | None = None,
) -> tuple[Arquetipo | None, Path | None]:
    """Qué arquetipo le toca a una ruta del repositorio, y cuál es su documento.

    Acepta la ruta relativa a la raíz o absoluta. Si la ruta no es ninguna unidad
    declarada, devuelve `(None, None)`: el hilo está vinculado a una carpeta que el
    perfil no reconoce, y eso hay que decirlo, no adivinarlo.
    """
    if not ruta:
        return None, None
    mapa = indice(perfil, raiz) if mapa is None else mapa
    camino = Path(ruta)
    claves = [camino.as_posix().strip("/")]
    try:
        # una ruta puede venir ya unida a la raíz, y la raíz puede ser relativa
        claves.append(camino.resolve().relative_to(Path(raiz).resolve()).as_posix())
    except (ValueError, OSError):
        pass
    for clave in claves:
        if clave in mapa:
            return mapa[clave]
    return None, None


def ficha_de(
    perfil: Perfil,
    raiz: Path,
    ruta: str | Path,
    *,
    mapa: dict[str, tuple[Arquetipo, Path]] | None = None,
) -> tuple[Arquetipo | None, Ficha | None]:
    """El arquetipo y la ficha de una ruta vinculada. `(None, None)` si no es una unidad."""
    arquetipo, documento = ubicar(perfil, raiz, ruta, mapa=mapa)
    if arquetipo is None or documento is None:
        return None, None
    return arquetipo, leer(documento, arquetipo)


# ── el nombre en pantalla ──────────────────────────────────────────────────────────

_MARCADOR = re.compile(r"\{([^{}]+)\}")
_SEPARADORES = "·—–-|:/"


def etiqueta(plantilla: str, ficha, internos=()) -> str:
    """El nombre para mostrar de una unidad, según la `etiqueta` de su arquetipo.

    `{titulo}` es el título de la ficha y `{campo:Cliente}` una fila de su tabla de
    campos. Cinco reglas, cada una contra un nombre feo que salía:

    - Un enlace markdown `[texto](url)` se lee como su texto.
    - De un campo queda solo el nombre: sin paréntesis (enteros, con lo que lleven adentro, y
      uno sin cerrar hasta el final) y cortado en la primera raya, coma o
      punto y coma. «Aguas del Valle (sanitaria; Puerto Sur…)» es «Aguas del Valle».
    - Si un valor ya está dentro de otro, no se repite: con el título «Molino — Campaña
      de Ideas», el cliente «Molino» sobra.
    - Un campo que nombra a la casa misma (uno de `internos`, los del perfil) no se pone: en
      lo interno, «{campo:Cliente} · {titulo}» es solo el título. Si el título también la
      nombra («Plan anual — Taller»), se le saca, salvo que no quede nada.
    - Un marcador vacío se lleva su separador: sin cliente, «{campo:Cliente} · {titulo}»
      es solo el título.

    Sin plantilla, el título. Si al final no queda nada, "" (quien dibuja usa el nombre
    del hilo).
    """
    if ficha is None:
        return ""
    titulo = (getattr(ficha, "titulo", "") or "").strip()
    if not plantilla:
        return titulo
    campos = (getattr(ficha, "secciones", {}) or {}).get("campos") or {}
    casa = {x.casefold() for x in internos}
    de_la_casa: list[str] = []

    def valor(marcador: str) -> str:
        marcador = marcador.strip()
        if marcador == "titulo":
            return titulo
        if marcador.startswith("campo:"):
            crudo = str(campos.get(marcador[len("campo:"):].strip(), "") or "")
            sin_parentesis = _sin_parentesis(_sin_enlaces(crudo))
            # un campo trae a veces su explicación pegada: «Molino, Gerencia de…»,
            # «Minera del Norte — grupo minero». El nombre es lo de antes.
            nombre = re.split(r"\s+[—–]\s+|;|,", sin_parentesis)[0].strip()
            if nombre.casefold() in casa:
                de_la_casa.append(nombre)
                return ""
            return nombre
        return ""

    marcadores = _MARCADOR.findall(plantilla)
    valores = {m: valor(m) for m in marcadores}
    # el cliente (un campo) va donde dice la plantilla, y se saca del título si ya venía ahí:
    # «Reportes con IA — Faro Sur» con cliente «Faro Sur» es
    # «Faro Sur · Reportes con IA», no el título solo con el cliente al final
    campos_puestos = [v for m, v in valores.items() if m.startswith("campo:") and v]
    if "titulo" in valores and campos_puestos:
        valores["titulo"] = _sin_menciones(valores["titulo"], campos_puestos)
    if valores.get("titulo") and de_la_casa:
        # la casa no va delante, y tampoco repetida en el título; pero un título que es solo ella se queda
        valores["titulo"] = _sin_menciones(valores["titulo"], de_la_casa) or valores["titulo"]
    texto = _MARCADOR.sub(lambda mm: valores.get(mm.group(1), ""), plantilla)
    # los separadores que quedaron huérfanos al vaciarse un marcador
    sep = re.escape(_SEPARADORES)
    texto = re.sub(rf"^[\s{sep}]+|[\s{sep}]+$", "", texto)
    texto = re.sub(rf"\s+([{sep}])(?:\s*[{sep}])+\s+", r" \1 ", texto)
    return re.sub(r"\s{2,}", " ", texto).strip()


def _sin_enlaces(texto: str) -> str:
    """Cada enlace markdown queda como su texto: «[Faro](https://faro.cl)» es «Faro»."""
    return _ENLACE.sub(lambda m: m.group(1), texto)


def _sin_parentesis(texto: str) -> str:
    """El texto sin lo que va entre paréntesis, contando la anidación: «X (grupo (Y)) Z» es
    «X Z». Un paréntesis que no se cierra se lleva todo lo que sigue, y uno que cierra sin
    abrir se deja. Se come el espacio de antes de cada paréntesis."""
    partes: list[str] = []
    hondo = 0
    for letra in texto:
        if letra == "(":
            if hondo == 0:
                while partes and partes[-1].isspace():
                    partes.pop()
            hondo += 1
        elif letra == ")" and hondo:
            hondo -= 1
        elif hondo == 0:
            partes.append(letra)
    return "".join(partes)


def _sin_menciones(titulo: str, nombres: list[str]) -> str:
    """El título sin el trozo que nombra a alguien que ya va aparte: un tramo entre rayas o
    puntos medios («… — Banco Faro»), un «X:» al comienzo, o un «para X» o «, X» al final. Se compara sin tildes ni
    mayúsculas y por palabras enteras: el tramo tiene que ser el nombre o una forma más corta
    de él («Banco Faro» de «Banco Faro Chile»); un tramo que solo lo contiene («Faro
    de IA» con el cliente «Faro») es parte del título y se queda. Si el título era solo el
    cliente, queda vacío: la etiqueta dice el cliente una vez."""
    def mismo(tramo: str, nombre: str) -> bool:
        # sin lo que va entre paréntesis: «Faro (vía un tercero)» nombra a Faro
        pt, pn = _plano(_sin_parentesis(_sin_enlaces(tramo))).strip(), _plano(nombre).strip()
        return len(pt) >= 3 and re.search(rf"\b{re.escape(pt)}\b", pn) is not None

    # «Faro: Jornadas…», «Faro, sistema de…» — el cliente antes de dos puntos o coma
    m = re.match(r"^([^:,]{2,40})[:,]\s+(.+)$", titulo)
    if m and any(mismo(m.group(1), n) for n in nombres):
        titulo = m.group(2)
    tramos = re.split(r"\s+[—–·|]\s+|\s+-\s+", titulo)
    quedan = [t for t in tramos if not any(mismo(t, n) for n in nombres)]
    if not quedan:
        return ""   # el título era solo el cliente: la etiqueta lo dice una vez
    if len(quedan) < len(tramos):
        titulo = " — ".join(quedan)
    # «… para Faro», «Alianza con X», «…, Faro» — el cliente al final, sin raya
    m = re.match(r"^(.*\S)(?:\s+(?:para|de|en|con)|,)\s+(.+)$", titulo)
    if m and any(mismo(m.group(2), n) for n in nombres):
        titulo = m.group(1)
    return titulo.strip()


def _plano(texto: str) -> str:
    import unicodedata

    return unicodedata.normalize("NFD", texto).encode("ascii", "ignore").decode().lower()

