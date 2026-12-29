"""Cambiar un fragmento de un .md (un párrafo, un título, un ítem, un bloque de código o una celda de una tabla) y nada más:
el resto del texto queda igual, byte a byte. Sin disco: lo escribe telar.servicios.archivos (`escribir_fragmento`).

Un fragmento es un tramo del texto que la persona abrió (`base`), de una de dos clases:

    bloque   líneas enteras, sin el salto de la última
    celda    lo que hay entre dos `|` de una fila, sin los espacios que lo rodean

**Si el archivo cambió desde que se abrió**, `ubicar` busca el fragmento en el texto de ahora comparando los dos línea por
línea (difflib), y no buscando su texto: un ítem igual a otro no se confunde con él. Si sus líneas siguen iguales, se cambia
donde están hoy. Una celda sigue igual si su fila es la misma o si en su fila cambió otra celda y queda alguna igual además
de ella. Si el fragmento cambió, no se escribe nada (`Cambiado`): lleva lo que dice ahora ese lugar (`afuera`) y dónde está,
para que la persona elija. Si ese lugar no se puede afirmar, `inicio` es None: se muestra lo que hay, y no se ofrece pisarlo.

    celdas(linea)                                     los tramos [inicio, fin) de las celdas de una fila
    poner(base, actual, inicio, fin, clase, texto)    Puesto(texto, inicio, fin, movido), o Cambiado
"""

from __future__ import annotations

import difflib
import re
from bisect import bisect_right
from dataclasses import dataclass

__all__ = ["CLASES", "Cambiado", "ErrorDeFragmento", "Puesto", "celdas", "poner", "ubicar"]

CLASES = ("bloque", "celda")
#: bajo este parecido, una línea de ahora no se da por la de antes
PARECIDO = 0.5

_ITEM_O_FILA = re.compile(r"\s*(?:>\s*)*(?:[-*+]\s|\d{1,9}[.)]\s|\|)")


class ErrorDeFragmento(ValueError):
    """Lo pedido no es un fragmento, o lo escrito no cabe en él. El mensaje es para la persona."""


class Cambiado(Exception):
    """El fragmento ya no es el que se abrió. `afuera`, lo que dice ahora; `inicio` y `fin`, su tramo en el texto de ahora
    (None: no se sabe cuál es)."""

    def __init__(self, afuera: str, inicio: int | None = None, fin: int | None = None) -> None:
        super().__init__("el fragmento cambió")
        self.afuera, self.inicio, self.fin = afuera, inicio, fin


@dataclass(frozen=True)
class Puesto:
    texto: str
    #: el tramo que se reemplazó, en el texto de ahora
    inicio: int
    fin: int
    #: si el archivo había cambiado, y el fragmento se puso sobre lo nuevo
    movido: bool = False


# ── las celdas de una fila ─────────────────────────────────────────────────────────────────────────────────────────

_PREFIJO = re.compile(r"[ \t]*(?:>[ \t]*)*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+(?=\|))?")


def celdas(linea: str) -> list[tuple[int, int]]:
    """Los tramos [inicio, fin) de las celdas de una fila de una tabla, sin los espacios de los lados; una vacía, sin ancho,
    después de su primer espacio. Como las parte markdown-it: un `\\|` no separa, ni dentro de código (la página hace lo
    mismo: web/fuente.ts, `celdas`)."""
    largo = len(linea.rstrip("\r\n"))
    i = _PREFIJO.match(linea, 0, largo).end()
    cortes = [k for k in range(i, largo) if linea[k] == "|" and (k == 0 or linea[k - 1] != "\\")]
    bordes = [i - 1, *cortes, largo]
    if cortes and cortes[0] == i:
        bordes = bordes[1:]
    if cortes and not linea[cortes[-1] + 1:largo].strip():
        bordes = bordes[:-1]
    salida = []
    for a, b in zip(bordes, bordes[1:]):
        dentro = linea[a + 1:b]
        if not dentro.strip():
            p = a + 1 + (1 if dentro else 0)
            salida.append((p, p))
        else:
            salida.append((a + 1 + len(dentro) - len(dentro.lstrip()), b - (len(dentro) - len(dentro.rstrip()))))
    return salida


# ── dónde está hoy ─────────────────────────────────────────────────────────────────────────────────────────────────


def _inicios(lineas: list[str]) -> list[int]:
    """Dónde empieza cada línea en el texto, y uno más: donde empezaría la siguiente."""
    r = [0]
    for l in lineas:
        r.append(r[-1] + len(l) + 1)
    return r


def _tramo(lineas: list[str], ini: list[int], a: int, b: int) -> tuple[int, int]:
    """El tramo de las líneas [a, b), sin el salto de la última; sin ancho si no hay ninguna."""
    if a >= b:
        p = min(ini[a], ini[-1] - 1)
        return p, p
    ultima = lineas[b - 1]
    return ini[a], ini[b - 1] + len(ultima) - (1 if ultima.endswith("\r") else 0)


def _bloques(a: list[str], b: list[str]) -> list[tuple[str, int, int, int, int]]:
    """Los `opcodes` de difflib entre dos listas de líneas, con lo igual del comienzo y del final ya apartado."""
    p = 0
    while p < min(len(a), len(b)) and a[p] == b[p]:
        p += 1
    s = 0
    while s < min(len(a), len(b)) - p and a[-1 - s] == b[-1 - s]:
        s += 1
    medio = difflib.SequenceMatcher(None, a[p:len(a) - s], b[p:len(b) - s], autojunk=False).get_opcodes()
    salida = [("equal", 0, p, 0, p)] if p else []
    salida += [(q, i1 + p, i2 + p, j1 + p, j2 + p) for q, i1, i2, j1, j2 in medio]
    if s:
        salida.append(("equal", len(a) - s, len(a), len(b) - s, len(b)))
    return salida


def _lineas_de_hoy(a: list[str], b: list[str], la: int, lb: int) -> tuple[bool, tuple[int, int] | None, tuple[int, int]]:
    """De las líneas [la, lb) de `a`: si siguen iguales en `b`, cuáles son en `b` (None si no se puede afirmar) y las del
    cambio que las toca (lo que se muestra cuando no se sabe)."""
    tocan = [o for o in _bloques(a, b) if o[1] < lb and la < o[2]]
    q, i1, _, j1, _ = tocan[0]
    if len(tocan) == 1 and q == "equal":
        return True, (j1 + la - i1, j1 + lb - i1), (j1 + la - i1, j1 + lb - i1)
    # lo que las toca, junto: de una parte igual, solo lo que es del fragmento
    a1, b1 = (la, j1 + la - i1) if q == "equal" else (i1, j1)
    q, i1, i2, j1, j2 = tocan[-1]
    a2, b2 = (lb, j1 + lb - i1) if q == "equal" else (i2, j2)
    if (a1, a2) == (la, lb):
        return False, (b1, b2), (b1, b2)
    if b1 == b2:  # lo borraron, con lo que lo rodeaba: el lugar donde estaba
        return False, (b1, b1), (b1, b1)
    if a2 - a1 == b2 - b1:
        r = (b1 + la - a1, b1 + lb - a1)
        return a[la:lb] == b[r[0]:r[1]], r, r
    # el cambio abarca más que el fragmento, y sin las mismas líneas: la más parecida, si de verdad se parece
    antes, largo, mejor, donde = "\n".join(a[la:lb]), lb - la, PARECIDO, None
    for j in range(b1, b2 - largo + 1):
        r = difflib.SequenceMatcher(None, antes, "\n".join(b[j:j + largo]), autojunk=False).ratio()
        if r > mejor:
            mejor, donde = r, (j, j + largo)
    return False, donde, (b1, b2)


def _comprobar(texto: str, inicio: int, fin: int, clase: str) -> None:
    if clase not in CLASES:
        raise ErrorDeFragmento(f"un fragmento es {' o '.join(CLASES)}, no «{clase}»")
    if not 0 <= inicio <= fin <= len(texto):
        raise ErrorDeFragmento("ese tramo no está en el texto que se abrió")
    if clase == "bloque":
        empieza = inicio == 0 or texto[inicio - 1] == "\n" or inicio == fin == len(texto)
        termina = inicio == fin or fin == len(texto) or texto.startswith(("\n", "\r\n"), fin)
        if not (empieza and termina):
            raise ErrorDeFragmento("un bloque son líneas enteras")
        return
    a = texto.rfind("\n", 0, inicio) + 1
    b = texto.find("\n", a)
    if (inicio - a, fin - a) not in celdas(texto[a:b if b >= 0 else len(texto)]):
        raise ErrorDeFragmento("ese tramo no es una celda")


def ubicar(base: str, actual: str, inicio: int, fin: int, clase: str) -> tuple[int, int]:
    """El tramo que ocupa hoy, en `actual`, el fragmento [inicio, fin) de `base`. `Cambiado` si ya no dice lo mismo."""
    _comprobar(base, inicio, fin, clase)
    if base == actual:
        return inicio, fin
    a, b = base.split("\n"), actual.split("\n")
    ia, ib = _inicios(a), _inicios(b)
    la = bisect_right(ia, inicio) - 1
    lb = max(la + 1, bisect_right(ia, max(inicio, fin - 1)))
    igual, r, cambio = _lineas_de_hoy(a, b, la, lb)
    if igual:
        corre = ib[r[0]] - ia[la]
        return inicio + corre, fin + corre
    if clase == "bloque":
        i, f = _tramo(b, ib, *(r or cambio))
        raise Cambiado(actual[i:f], *((i, f) if r is not None else (None, None)))
    # una celda: su fila cambió. La misma columna, si la fila tiene las mismas
    if r is not None and r[1] - r[0] == 1:
        fila_a, fila_b = a[la], b[r[0]]
        ca, cb = celdas(fila_a), celdas(fila_b)
        if len(ca) == len(cb):
            k = ca.index((inicio - ia[la], fin - ia[la]))
            dice = [(fila_a[x:y], fila_b[z:w]) for (x, y), (z, w) in zip(ca, cb)]
            i, f = ib[r[0]] + cb[k][0], ib[r[0]] + cb[k][1]
            if dice[k][0] == dice[k][1] and any(x == y and x for j, (x, y) in enumerate(dice) if j != k):
                return i, f
            raise Cambiado(actual[i:f], i, f)
    i, f = _tramo(b, ib, *(r or cambio))
    raise Cambiado(actual[i:f])


# ── ponerlo ────────────────────────────────────────────────────────────────────────────────────────────────────────


def _para_celda(texto: str) -> str:
    texto = texto.strip()
    if "\n" in texto:
        raise ErrorDeFragmento("una celda va en una sola línea")
    if re.search(r"(?<!\\)\|", texto):
        raise ErrorDeFragmento("un | dentro de una celda se escribe \\|: si no, parte la fila")
    return texto


def poner(base: str, actual: str, inicio: int, fin: int, clase: str, texto: str) -> Puesto:
    """`actual` con `texto` en el lugar del fragmento [inicio, fin) de `base`. `Cambiado` si el fragmento ya no es el que se
    abrió; `ErrorDeFragmento` si no es uno, o si lo escrito no cabe en él. Los saltos de `texto` quedan como los del archivo.
    Un bloque vacío se borra con su línea; uno sin ancho (borrado afuera, y la persona pone el suyo) entra como líneas
    nuevas."""
    texto = texto.replace("\r\n", "\n").replace("\r", "\n")
    texto = _para_celda(texto) if clase == "celda" else texto.rstrip("\n")
    i, f = ubicar(base, actual, inicio, fin, clase)
    movido = base != actual
    salto = "\r\n" if "\r\n" in actual else "\n"
    nuevo = texto.replace("\n", salto)
    if clase == "bloque" and i == f and nuevo:
        # entre dos líneas (o al final): líneas nuevas, con una en blanco a cada lado si no son de una lista o una tabla
        aire = "" if _ITEM_O_FILA.match(nuevo) else salto
        antes = salto if i and actual[i - 1] != "\n" else ""
        if aire and i and not re.search(r"(?:\A|\n)\r?\n\Z", actual[:i] + antes):
            antes += aire
        sigue = actual[i:].split("\n", 1)[0].strip()
        nuevo = antes + nuevo + salto + (aire if sigue else "")
    elif clase == "bloque" and not texto and f > i:
        resto = re.match(r"\r?\n", actual[f:])
        f += resto.end() if resto else 0
    return Puesto(actual[:i] + nuevo + actual[f:], i, f, movido)
