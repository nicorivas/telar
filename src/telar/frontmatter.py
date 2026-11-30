"""Leer y escribir las líneas sueltas del frontmatter de un documento (`clave: valor`), y nada más del archivo.

    from telar import frontmatter
    frontmatter.valores(texto)                                   # {"estado": "en curso", "tags": None, …}
    nuevo, antes = frontmatter.con_valores(texto, [("estado", "en pausa"), ("estado_desde", "2026-11-26")])
    nuevo, antes = frontmatter.con_celda(texto, "Estado", "Activo")   # la fila «| Estado | … |» de su tabla

Escribir cambia la línea de cada clave y deja el resto del archivo byte a byte como estaba: los comentarios (también el
del final de la línea que cambia), el orden de los campos, las comillas de cada valor (un valor nuevo va sin comillas
solo si YAML lo lee como el mismo texto), los finales de línea (CRLF) y la marca BOM. Una clave que falta se agrega
junto a la de antes en la lista (`estado_desde` tras `estado`), o al final del frontmatter; un documento sin
frontmatter recibe uno arriba. Lo que no es un valor de una línea (un bloque `|`, una lista, un mapa) no se toca:
`ErrorDeFrontmatter`. Son funciones puras: no leen ni escriben archivos (eso, con versión y candado, telar.campos).

Lo usan el estado de una iniciativa (telar.iniciativas) y los campos editables (telar.campos).
"""

from __future__ import annotations

import re

__all__ = ["ErrorDeFrontmatter", "valores", "con_valores", "con_celda", "celda", "reemplazar_linea", "escrito"]


class ErrorDeFrontmatter(ValueError):
    """El frontmatter (o la tabla) no deja escribir ese valor sin cambiar lo que dice otra cosa."""


#: una línea `clave: valor` de primer nivel (sin sangría), como la lee telar.ordenes.proyectos.frontmatter_de
_CLAVE = re.compile(r"^([A-Za-z_][\w-]*)[ \t]*:")
#: lo que en YAML no puede ir sin comillas al comienzo de un valor
_INICIO_RARO = set("-?:,[]{}#&*!|>'\"%@`")
#: palabras que YAML no lee como texto
_NO_TEXTO = {"true", "false", "yes", "no", "on", "off", "null", "~", "y", "n"}
#: el comienzo de un valor que no es de una línea (sin comillas)
_BLOQUE = ("|", ">", "[", "{", "&", "*", "!")


def _final(linea: str) -> tuple[str, str]:
    """(la línea sin su final, el final: `\\r\\n`, `\\n` o "")."""
    if linea.endswith("\r\n"):
        return linea[:-2], "\r\n"
    if linea.endswith("\n"):
        return linea[:-1], "\n"
    return linea, ""


def _partir_valor(resto: str) -> tuple[str, str, str]:
    """Lo que sigue a `clave:` y sus espacios: (el valor como está escrito, sus comillas — `"`, `'` o "" —, lo que va
    después: espacios y el comentario). Un valor entre comillas termina en su comilla de cierre; uno sin comillas, en
    el primer « #». Sin valor y con un comentario («estado:   # falta»), el valor es "" y el comentario va después."""
    if resto.startswith("#"):
        return "", "", " " + resto
    if resto[:1] in ('"', "'"):
        q = resto[0]
        i = 1
        while i < len(resto):
            if q == '"' and resto[i] == "\\":
                i += 2
                continue
            if resto[i] == q:
                if q == "'" and resto[i + 1:i + 2] == "'":
                    i += 2
                    continue
                return resto[: i + 1], q, resto[i + 1:]
            i += 1
        return resto, "", ""  # sin cerrar: se trata como sin comillas, entero
    m = re.search(r"[ \t]+#", resto)
    valor = resto[: m.start()] if m else resto
    sin_espacio = valor.rstrip(" \t")
    return sin_espacio, "", resto[len(sin_espacio):]


def _sin_comillas(valor: str, q: str) -> str:
    if not q:
        return valor.strip()
    dentro = valor[1:-1]
    return dentro.replace("''", "'") if q == "'" else dentro.replace('\\"', '"').replace("\\\\", "\\")


def _necesita_comillas(v: str) -> bool:
    if not v or v != v.strip() or v[0] in _INICIO_RARO or v.lower() in _NO_TEXTO:
        return True
    if ": " in v or " #" in v or v.endswith(":") or "\t" in v:
        return True
    return bool(re.fullmatch(r"[-+]?(\d[\d_]*)?\.?\d+([eE][-+]?\d+)?", v))


def escrito(v: str, q: str = "") -> str:
    """El valor escrito con esas comillas; sin comillas, solo si YAML lo lee como el mismo texto (si no, dobles)."""
    if q == "'":
        return "'" + v.replace("'", "''") + "'"
    if q == '"' or _necesita_comillas(v):
        return '"' + v.replace("\\", "\\\\").replace('"', '\\"') + '"'
    return v


def reemplazar_linea(linea: str, valor: str, clave: str) -> tuple[str, str]:
    """La línea `clave: …` con otro valor, y el que tenía. Queda como estaba lo demás: cómo se escribió la clave y
    sus espacios, las comillas del valor, el comentario del final y el final de línea. ErrorDeFrontmatter si su valor
    no es de una línea (un bloque `|`, una lista o un mapa)."""
    cuerpo, fin = _final(linea)
    m = re.match(rf"^({re.escape(clave)}[ \t]*:[ \t]*)(.*)$", cuerpo)
    if not m:
        raise ErrorDeFrontmatter(f"{clave}: no es una línea «{clave}: valor»")
    prefijo, resto = m.groups()
    valor_escrito, q, despues = _partir_valor(resto)
    if not q and valor_escrito[:1] in _BLOQUE:
        raise ErrorDeFrontmatter(f"`{clave}:` de su frontmatter no es un valor de una línea ({valor_escrito[:20]}…): no lo toco")
    if not prefijo.endswith((" ", "\t")):
        prefijo += " "
    return prefijo + escrito(valor, q) + despues + fin, _sin_comillas(valor_escrito, q)


def _lineas(texto: str) -> tuple[str, list[str]]:
    """(la marca BOM, las líneas con su final)."""
    bom = "﻿" if texto.startswith("﻿") else ""
    partes = texto[len(bom):].split("\n")
    return bom, [p + "\n" for p in partes[:-1]] + ([partes[-1]] if partes[-1] else [])


def _cierre(lineas: list[str]) -> int | None:
    """La línea del `---` que cierra el frontmatter; None si no tiene. ErrorDeFrontmatter si abre y no cierra."""
    if not lineas or _final(lineas[0])[0].rstrip(" \t") != "---":
        return None
    cierre = next((i for i in range(1, len(lineas)) if _final(lineas[i])[0].rstrip(" \t") == "---"), None)
    if cierre is None:
        raise ErrorDeFrontmatter("su frontmatter no se cierra (falta el `---` de abajo): no lo toco")
    return cierre


def _de_una_linea(lineas: list[str], i: int, cierre: int) -> bool:
    """Si la clave de la línea `i` tiene un valor de una línea: no uno vacío con líneas con sangría debajo (una lista o
    un mapa), ni un bloque."""
    m = _CLAVE.match(lineas[i])
    resto = _final(lineas[i])[0][m.end():].lstrip(" \t")
    valor, q, _ = _partir_valor(resto)
    if not q and valor[:1] in _BLOQUE:
        return False
    siguiente = lineas[i + 1] if i + 1 < cierre else ""
    return bool(valor or q) or siguiente[:1] not in (" ", "\t", "-")


def valores(texto: str) -> dict[str, str | None]:
    """Las claves de primer nivel del frontmatter, en su orden, con su valor como texto (sin comillas ni el comentario
    del final); None si no es de una línea (una lista, un mapa, un bloque). {} sin frontmatter o si no se cierra."""
    _, lineas = _lineas(texto)
    try:
        cierre = _cierre(lineas)
    except ErrorDeFrontmatter:
        return {}
    if cierre is None:
        return {}
    salida: dict[str, str | None] = {}
    for i in range(1, cierre):
        m = _CLAVE.match(lineas[i])
        if not m or m.group(1) in salida:
            continue
        if not _de_una_linea(lineas, i, cierre):
            salida[m.group(1)] = None
            continue
        valor, q, _ = _partir_valor(_final(lineas[i])[0][m.end():].lstrip(" \t"))
        salida[m.group(1)] = _sin_comillas(valor, q)
    return salida


def con_valores(texto: str, cambios) -> tuple[str, dict[str, str]]:
    """El texto con esas claves del frontmatter cambiadas (o agregadas), y lo que decía cada una antes ("" si no
    estaba). `cambios`: [(clave, valor)] o un dict, en orden: una clave que falta va justo después de la anterior de la
    lista que esté (o justo antes de la siguiente), y si no, al final del frontmatter. Un valor "" de una clave que no
    está no la agrega. Pura: no lee ni escribe. ErrorDeFrontmatter si su frontmatter no deja escribirlas."""
    pares = list(cambios.items()) if isinstance(cambios, dict) else list(cambios)
    bom, lineas = _lineas(texto)
    fin = "\r\n" if lineas and lineas[0].endswith("\r\n") else "\n"
    cierre = _cierre(lineas)
    antes: dict[str, str] = {clave: "" for clave, _ in pares}
    if cierre is None:
        nuevas = [f"{clave}: {escrito(valor)}{fin}" for clave, valor in pares if valor != ""]
        if not nuevas:
            return texto, antes
        return bom + f"---{fin}" + "".join(nuevas) + f"---{fin}" + texto[len(bom):], antes

    def buscar(clave: str) -> int | None:
        for i in range(1, cierre):
            m = _CLAVE.match(lineas[i])
            if m and m.group(1) == clave:
                if not _de_una_linea(lineas, i, cierre):
                    raise ErrorDeFrontmatter(f"`{clave}:` de su frontmatter no es un valor de una línea: no lo toco")
                return i
        return None

    donde = {clave: buscar(clave) for clave, _ in pares}
    for clave, valor in pares:
        if donde[clave] is not None:
            lineas[donde[clave]], antes[clave] = reemplazar_linea(lineas[donde[clave]], valor, clave)
    for k, (clave, valor) in enumerate(pares):
        if donde[clave] is not None or valor == "":
            continue
        nueva = f"{clave}: {escrito(valor)}{fin}"
        previa = next((donde[c] for c, _ in reversed(pares[:k]) if donde[c] is not None), None)
        siguiente = next((donde[c] for c, _ in pares[k + 1:] if donde[c] is not None), None)
        i = previa + 1 if previa is not None else siguiente if siguiente is not None else cierre
        lineas.insert(i, nueva)
        donde = {c: (j + 1 if j is not None and j >= i else j) for c, j in donde.items()}
        donde[clave] = i
        cierre += 1
    return bom + "".join(lineas), antes


# ── la tabla de campos («| Estado | Activo |») ───────────────────────────────────────────────────────────────────────

def _norma(texto: str) -> str:
    from telar.iniciativas import normalizar

    return normalizar(texto.replace("*", "").replace("_", " "))


def _filas(lineas: list[str], clave: str) -> list[int]:
    """Las líneas de tabla cuya primera celda es `clave` (sin negritas, tildes ni mayúsculas), fuera de un bloque de
    código."""
    n, salida, en_codigo = _norma(clave), [], False
    for i, linea in enumerate(lineas):
        cuerpo = _final(linea)[0]
        if cuerpo.lstrip().startswith(("```", "~~~")):
            en_codigo = not en_codigo
            continue
        if en_codigo or not cuerpo.lstrip().startswith("|"):
            continue
        partes = cuerpo.split("|")
        if len(partes) >= 4 and _norma(partes[1]) == n:
            salida.append(i)
    return salida


def celda(texto: str, clave: str) -> str | None:
    """Lo que dice la celda de al lado de `clave` en la tabla de campos del documento («| Estado | Activo |» → «Activo»),
    sin los espacios de los bordes; None si no hay una fila así, o si hay más de una."""
    _, lineas = _lineas(texto)
    filas = _filas(lineas, clave)
    if len(filas) != 1:
        return None
    return _final(lineas[filas[0]])[0].split("|")[2].strip()


def con_celda(texto: str, clave: str, valor: str) -> tuple[str, str]:
    """El texto con la celda de al lado de `clave` (la fila «| clave | … |» de su tabla de campos) cambiada, y lo que
    decía. Solo esa celda: sus espacios de los bordes, las otras celdas y el resto del documento quedan como estaban.
    ErrorDeFrontmatter si no hay una sola fila así, o si el valor rompería la tabla (un `|`, un salto de línea)."""
    if "|" in valor or "\n" in valor or "\r" in valor:
        raise ErrorDeFrontmatter("una celda de una tabla no lleva «|» ni saltos de línea")
    bom, lineas = _lineas(texto)
    filas = _filas(lineas, clave)
    if not filas:
        raise ErrorDeFrontmatter(f"no tiene una fila «| {clave} | … |» en su tabla de campos")
    if len(filas) > 1:
        raise ErrorDeFrontmatter(f"tiene {len(filas)} filas «| {clave} | … |»: no sé cuál es")
    i = filas[0]
    cuerpo, fin = _final(lineas[i])
    partes = cuerpo.split("|")
    vieja = partes[2]
    izquierda = vieja[: len(vieja) - len(vieja.lstrip())] or " "
    derecha = vieja[len(vieja.rstrip()):] or " "
    partes[2] = izquierda + valor + derecha
    lineas[i] = "|".join(partes) + fin
    return bom + "".join(lineas), vieja.strip()
