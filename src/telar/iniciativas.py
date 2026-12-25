"""El estado de las iniciativas (el trabajo propio, sin cliente: las unidades que un modo llama `iniciativas`), con el
vocabulario que declara `[iniciativas]` de la configuración, y cambiarlo en su ficha.

    from telar import iniciativas
    iniciativas.canonico(config.iniciativas, "Activo")       # ("en curso", True): un sinónimo vale como el suyo
    iniciativas.fuente(config.iniciativas, frontmatter)      # la fuente que manda su estado («Sheet»), o ""
    iniciativas.escribir_estado(documento, "en pausa", "2026-11-18")

El vocabulario es cerrado: cambiar el estado desde telar escribe uno de `estados`. Lo que ya está escrito puede ser un
sinónimo (`sinonimos`: «activo» vale como «en curso»), que se muestra y se cuenta como el suyo sin reescribir el
archivo, o algo que no está en el vocabulario, que se muestra tal cual, marcado. Una ficha dice de dónde sale su estado
con `estado_fuente:` (`sheet`: una planilla que la sincroniza); esas no se cambian aquí, las manda la otra fuente, y
`fuentes` solo dice cómo se nombra cada una. Una ficha también puede decir por qué está en su estado (`estado_nota:`).

Escribir toca dos líneas del frontmatter de la ficha, `estado:` y `estado_desde:` (la fecha del cambio), y nada más
(`estado_nota:` y `estado_fuente:` quedan como estaban):
el resto del archivo queda byte a byte como estaba (los comentarios, el orden de los campos, las comillas de cada
valor, los finales de línea). Si no tiene esas líneas, se agregan al final del frontmatter (o tras `estado:`); si no
tiene frontmatter, se le pone uno arriba con las dos. Se escribe como `telar.vinetas` (a un temporal y se renombra; un
archivo de solo lectura no se toca) y sin commitear: el repositorio de la ficha tiene su propio flujo.
"""

from __future__ import annotations

import re
import unicodedata
from pathlib import Path

#: las clases de estado, que dicen cómo se dibuja cada uno (el círculo y su color, en la página): las de una iniciativa
#: de punta a punta. Un estado del vocabulario es de la que declare `clases`, o de la que se deduce de su nombre
#: (`clase_de`); si no se deduce, de ninguna, y se dibuja neutro.
CLASES = ("idea", "preparacion", "curso", "pausa", "terminada", "descartada")


class ErrorDeEstado(Exception):
    """El estado no se puede escribir en esa ficha (su frontmatter no lo deja, o el archivo no se puede tocar)."""


def normalizar(texto: str) -> str:
    """Para comparar: sin tildes ni mayúsculas, y los espacios de más en uno («En  Curso» = «en curso»). La misma regla
    que `normalizar` de la página (estilo.ts), más los espacios."""
    sin = "".join(c for c in unicodedata.normalize("NFD", str(texto)) if not 0x300 <= ord(c) <= 0x36F)
    return " ".join(sin.lower().split())


def canonico(ini, escrito: str) -> tuple[str, bool]:
    """(cómo se muestra y se cuenta, si es del vocabulario). Uno del vocabulario, con la forma de la configuración; un
    sinónimo, el suyo; lo demás, tal cual (y False). Sin vocabulario, todo tal cual y True: no hay de qué estar fuera."""
    t = str(escrito or "").strip()
    if not t or not ini.estados:
        return t, True
    n = normalizar(t)
    for e in ini.estados:
        if normalizar(e) == n:
            return e, True
    for de, a in ini.sinonimos:
        if normalizar(de) == n:
            return a, True
    return t, False


def del_vocabulario(ini, pedido: str) -> str | None:
    """El estado del vocabulario que se pidió (o el de un sinónimo), con la forma de la configuración; None si no es."""
    valor, dentro = canonico(ini, pedido)
    return valor if dentro and valor and ini.estados else None


def fuente(ini, frontmatter: dict) -> str:
    """La fuente externa que manda el estado de una iniciativa: su `estado_fuente`, con el nombre que le da `fuentes`
    («sheet» → «Sheet»; uno que `fuentes` no nombra, tal cual). "" si no dice: su estado se cambia aquí."""
    escrito = str(frontmatter.get("estado_fuente", "") or "").strip()
    if not escrito:
        return ""
    n = normalizar(escrito)
    return next((nombre for de, nombre in ini.fuentes if normalizar(de) == n), escrito)


def arquetipos(config) -> set[str]:
    """Los arquetipos que algún modo llama iniciativas (`iniciativas` de `[modos.<n>]`, con lo heredado), en minúsculas: la
    forma de antes, que vale si no hay tipos declarados (telar.listas.es_iniciativa)."""
    from telar import modos

    salida: set[str] = set()
    for m in modos.todos(config):
        salida.update(x.strip().lower() for x in str(m["valores"].get("iniciativas", "") or "").split(",") if x.strip())
    return salida


def para_la_pagina(ini) -> dict:
    """Lo que la página necesita para mostrar y cambiar los estados (`GET /proyectos`, `iniciativas`)."""
    return {
        "estados": list(ini.estados),
        "sinonimos": dict(ini.sinonimos),
        "clases": dict(ini.clases),
        "fuentes": dict(ini.fuentes),
    }


# ── escribir en la ficha ───────────────────────────────────────────────────────────────────────────────────────────


def con_estado(texto: str, estado: str, desde: str) -> tuple[str, str]:
    """El texto de una ficha con `estado:` y `estado_desde:` cambiados (o agregados), y el estado que decía antes ("" si
    no decía). Pura: no lee ni escribe (telar.frontmatter.con_valores). ErrorDeEstado si su frontmatter no deja
    escribirlo."""
    from telar import frontmatter

    try:
        nuevo, antes = frontmatter.con_valores(texto, [("estado", estado), ("estado_desde", desde)])
    except frontmatter.ErrorDeFrontmatter as e:
        raise ErrorDeEstado(str(e)) from e
    return nuevo, antes["estado"]


def escribir_estado(documento: Path, estado: str, desde: str) -> str:
    """Escribe `estado:` y `estado_desde:` en el frontmatter de `documento` (`con_estado`), sin commitear. El estado que
    decía antes. Si no cambia nada, no se escribe. ErrorDeEstado si no se puede (el frontmatter, la codificación);
    PermissionError si el archivo es de solo lectura."""
    from telar import vinetas

    documento = documento.resolve()  # un enlace se escribe en su destino
    with vinetas._ESCRIBIENDO:
        try:
            contenido = vinetas._leer(documento)
        except vinetas.ErrorDeVineta as e:
            raise ErrorDeEstado(str(e)) from e
        nuevo, antes = con_estado(contenido, estado, desde)
        if nuevo != contenido:
            vinetas._guardar(documento, nuevo)
    return antes
