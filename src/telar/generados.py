"""Los tramos de un .md que escribe un programa, y no la persona: un cambio a mano ahí se pierde la próxima vez que se
regeneran. El visor no los ofrece para editar (telar.fragmento) y dice por qué.

Se reconocen por las marcas que dejan los generadores, en un comentario HTML solo en su línea, fuera de un bloque de código:

    <!-- INDICE:auto … -->  …  <!-- /INDICE -->        un nombre con `:auto`, hasta su cierre (`/INDICE` o `/INDICE:auto`)
    <!-- DATOS:START -->  …  <!-- DATOS:END -->        un nombre entre `:START` y `:END`
    <!-- AUTO-GENERADO por … -->                       desde ahí hasta el final de su sección; lo mismo uno que dice «no
                                                       editar» o «no se edita». Antes del primer título, el archivo entero
    ## Referido por                                    la sección entera, con su título

Una marca que abre y no cierra vale hasta el final de su sección. Las líneas se cuentan desde 0, partidas en `\\n`, como las
cuenta la página (web/fuente.ts).

    regiones(texto)              las que hay, en orden: [Region(desde, hasta, porque)], sin incluir `hasta`
    toca(regiones, desde, hasta)  la primera que toca esas líneas, o None
"""

from __future__ import annotations

import re
from dataclasses import dataclass

__all__ = ["Region", "regiones", "toca"]

_COMENTARIO = re.compile(r"^\s*(?:>\s*)*<!--(.*)$")
_AUTO = re.compile(r"^\s*([\w-]+):auto\b", re.I)
_START = re.compile(r"^\s*([\w-]+):START\b")
_NO_EDITAR = re.compile(r"\bAUTO-GENERAD[OA]\b|\bno\s+(?:se\s+)?edit(?:ar|a|e)\b", re.I)
_TITULO = re.compile(r"^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$")
_CERCO = re.compile(r"^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s+)*(`{3,}|~{3,})(.*)$")
_REFERIDO = re.compile(r"^referido por\b", re.I)


@dataclass(frozen=True)
class Region:
    """Las líneas [desde, hasta) que escribe un programa, y por qué no se editan, dicho para la persona."""

    desde: int
    hasta: int
    porque: str


def _porque(que: str) -> str:
    return f"lo escribe un programa ({que}): un cambio a mano se perdería cuando lo vuelva a generar"


def regiones(texto: str) -> list[Region]:
    lineas = [l.rstrip("\r") for l in texto.split("\n")]
    n = len(lineas)
    # el frontmatter no tiene títulos ni marcas (un `# nota` de YAML no es un título)
    primera = 0
    if lineas[0].strip() in ("---", "+++"):
        cierre = next((i for i in range(1, n) if lineas[i].strip() == lineas[0].strip()), None)
        primera = cierre + 1 if cierre is not None else 0
    codigo = [False] * n
    cerco = ""
    for i in range(primera, n):
        m = _CERCO.match(lineas[i])
        if cerco:
            codigo[i] = True
            if m and m.group(1)[0] == cerco[0] and len(m.group(1)) >= len(cerco) and not m.group(2).strip():
                cerco = ""
        elif m and not (m.group(1)[0] == "`" and "`" in m.group(2)):
            cerco, codigo[i] = m.group(1), True
    titulos = [(i, len(m.group(1)), (m.group(2) or "").strip()) for i in range(primera, n)
               if not codigo[i] and (m := _TITULO.match(lineas[i]))]

    def fin_de_seccion(i: int) -> int:
        """Dónde termina la sección en que está la línea `i`: el siguiente título de su nivel o de uno más alto."""
        nivel = next((k for j, k, _ in reversed(titulos) if j <= i), 0)
        return next((j for j, k, _ in titulos if j > i and k <= nivel), n) if nivel else n

    def cierre_de(i: int, patron: re.Pattern) -> int:
        """La línea después de la que cierra lo que abre `i`; sin cierre, el final de su sección."""
        j = next((j for j in range(i, n) if not codigo[j] and patron.search(lineas[j])), None)
        return j + 1 if j is not None else fin_de_seccion(i)

    salida: list[Region] = []
    i = primera
    while i < n:
        hasta = 0
        if codigo[i]:
            i += 1
            continue
        if (m := _TITULO.match(lineas[i])) and _REFERIDO.match((m.group(2) or "").strip()):
            hasta, que = fin_de_seccion(i), (m.group(2) or "").strip()
        elif c := _COMENTARIO.match(lineas[i]):
            dice = c.group(1)
            if m := _AUTO.match(dice):
                que = f"{m.group(1)}:auto"
                hasta = cierre_de(i, re.compile(rf"<!--\s*/\s*{re.escape(m.group(1))}\b", re.I))
            elif m := _START.match(dice):
                que = m.group(1)
                hasta = cierre_de(i, re.compile(rf"<!--\s*{re.escape(que)}:END\b"))
            elif _NO_EDITAR.search(dice):
                que = " ".join(dice.split("-->")[0].split())
                que = que if len(que) <= 90 else que[:89].rstrip() + "…"
                hasta = fin_de_seccion(i)
        if not hasta:
            i += 1
            continue
        # antes del primer título, y sin cierre propio: habla del archivo entero
        salida.append(Region(i, max(hasta, i + 1), _porque(que)))
        i = max(hasta, i + 1)
    return salida


def toca(hay: list[Region], desde: int, hasta: int) -> Region | None:
    """La primera región que toca las líneas [desde, hasta); sin ancho (un lugar entre dos líneas), la que lo encierra."""
    if desde >= hasta:
        return next((r for r in hay if r.desde < desde < r.hasta), None)
    return next((r for r in hay if r.desde < hasta and desde < r.hasta), None)
