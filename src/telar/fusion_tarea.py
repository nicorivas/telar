"""Fusionar el archivo de una tarea que cambió en dos máquinas a la vez: el driver de git `telar-tarea`.

El repositorio lo declara en su `.gitattributes`, para los archivos de tarea (docs/perfil.md):

    **/tareas/*-????.md merge=telar-tarea

Se define y se corre como el del índice (telar.fusion_indice): telar lo pone con `-c` en cada rebase y cada merge que hace
(telar.git._drivers), y quien quiera que lo use también su `git pull` lo define a mano, con `git config
merge.telar-tarea.driver "telar tareas fusionar %O %A %B %L %P %S %X %Y"`. Sin definir, git fusiona como siempre.

Para git, dos cambios en líneas vecinas chocan. En una tarea casi siempre lo son: la historia crece por el final, y cerrarla
toca varias líneas del encabezado. Este la fusiona por partes, cada una contra la base:

- **el encabezado, clave por clave**: si un solo lado la cambió, la agregó o la quitó, gana ese lado. `dueño` y `dueno` son
  la misma. Lo que no es `clave: valor` (un comentario) cuenta entero, como si fuera su propia clave. De `revisada`,
  cambiada en los dos, queda la fecha más nueva: es la última revisión, y las dos líneas están en la historia;
- **la historia** (la última sección «Historia», hasta el título siguiente): la unión de las líneas de los dos lados, sin
  repetir, por fecha y hora; si empatan, primero las de `%A` (en un rebase, lo que ya está arriba). Una línea de la base que
  un lado quitó o corrigió no vuelve. Ningún lado se reordena: una línea sin fecha, sin hora o fuera de orden va después de
  la que tenía antes;
- **el resto del cuerpo**: la fusión de siempre, con `git merge-file`.

Si los dos lados cambiaron distinto la misma clave, o el resto del cuerpo choca, sale con 1 y queda el choque de siempre: nunca
una tarea a medias. Lo mismo con un archivo que no se entiende (sin encabezado, o con finales de línea mezclados), que se
fusiona como texto. Si git fusiona sin choque, el resultado es el de git, byte a byte, salvo que su encabezado no diga lo que
sale de fusionarlo por claves: la misma clave agregada en dos lugares quedaría repetida sin que nadie lo diga.
"""

from __future__ import annotations

import re
import sys
import tempfile
import unicodedata
from bisect import bisect_right
from pathlib import Path
from typing import NamedTuple

from telar import fusion_indice

__all__ = ["fusionar", "main", "orden", "DRIVER"]

#: el nombre del driver, el de `merge=telar-tarea` en `.gitattributes`
DRIVER = "telar-tarea"

_CLAVE = re.compile(r"([^\W\d][\w-]*)[ \t]*:(.*)", re.S)
_HISTORIA = re.compile(r"## Historia\s*")
_TITULO = re.compile(r"#{1,6}\s")
_DIA = re.compile(r"\d{4}-\d{2}-\d{2}")
_FECHA = re.compile(r"- (\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?(?!\S)")


class _Choque(Exception):
    """Los dos lados cambiaron lo mismo de dos formas."""


class _Parte(NamedTuple):
    """Un pedazo con sus líneas: una clave del encabezado o una entrada de la historia. `dice` es lo que se compara."""

    dice: str
    lineas: list[str]


class _Tarea(NamedTuple):
    bom: str
    fin: str                                 # el final de línea: "\r\n", "\n", o "" si no tiene ninguno
    claves: dict[tuple[str, int], _Parte]    # (la clave, cuál de sus repeticiones) → su línea y las que le siguen
    cuerpo: str                              # todo lo de abajo, sin las líneas de la historia (su título queda)
    historia: list[_Parte]
    cola: list[str]                          # las líneas en blanco con que termina la historia


def orden(python: str = "") -> str:
    """El comando del driver (telar.fusion_indice.orden)."""
    return fusion_indice.orden(python, "telar.fusion_tarea")


def _lineas(texto: str) -> list[str]:
    """Las líneas con su `\\n`. No `splitlines`, que corta también en otros signos (U+2028)."""
    return re.findall(r"[^\n]*\n|[^\n]+", texto)


def _tres(base, nuestro, suyo):
    """Lo que queda de un valor en tres vías; _Choque si cada lado lo cambió a su manera."""
    if nuestro == suyo or suyo == base:
        return nuestro
    if nuestro == base:
        return suyo
    raise _Choque


# ── leer ──

def _leer(crudo: bytes) -> _Tarea | None:
    """Las partes de una tarea; None si no tiene encabezado o mezcla finales de línea. Un archivo vacío (la base de uno que
    nació en los dos lados) es una tarea sin nada."""
    texto = crudo.decode("utf-8", "surrogateescape")
    if not texto:
        return _Tarea("", "", {}, "", [], [])
    bom = "\ufeff" if texto.startswith("\ufeff") else ""
    texto = texto[len(bom):]
    crlf, saltos = texto.count("\r\n"), texto.count("\n")
    if crlf not in (0, saltos):
        return None
    lineas = _lineas(texto.replace("\r\n", "\n"))
    if not lineas or lineas[0].strip() != "---":
        return None
    cierre = next((i for i in range(1, len(lineas)) if lineas[i].strip() == "---"), None)
    if cierre is None:
        return None
    cuerpo, historia, cola = _sin_historia(lineas[cierre + 1:])
    return _Tarea(bom, "\r\n" if crlf else "\n", _claves(lineas[1:cierre]), cuerpo, historia, cola)


def _claves(lineas: list[str]) -> dict[tuple[str, int], _Parte]:
    sueltas: list[tuple[str, str, list[str]]] = []
    for linea in lineas:
        if (m := _CLAVE.fullmatch(linea)):
            # sin tildes ni ñ: `dueño`, `dueno` y la ñ escrita en dos signos son la misma clave
            nombre = "".join(c for c in unicodedata.normalize("NFD", m.group(1)) if not unicodedata.combining(c))
            sueltas.append((nombre, m.group(2).strip(), [linea]))
        elif sueltas and sueltas[-1][0] and linea[:1] in (" ", "\t", "-"):
            nombre, dice, suyas = sueltas[-1]  # el valor sigue en la línea de abajo (una lista)
            sueltas[-1] = (nombre, f"{dice}\n{linea.rstrip()}", [*suyas, linea])
        else:
            sueltas.append(("", linea.strip(), [linea]))
    salida: dict[tuple[str, int], _Parte] = {}
    for nombre, dice, suyas in sueltas:
        nombre = nombre or f"\n{dice}"  # lo que no es una clave: su texto, que no se confunde con una
        cual = sum(1 for otro, _ in salida if otro == nombre)
        salida[(nombre, cual)] = _Parte(dice, suyas)
    return salida


def _donde(lineas: list[str]) -> int | None:
    """La línea del título de la historia (la última sección que se llama así, la que lee telar.tipos.tarea)."""
    return next((i for i in range(len(lineas) - 1, -1, -1) if _HISTORIA.fullmatch(lineas[i])), None)


def _sin_historia(lineas: list[str]) -> tuple[str, list[_Parte], list[str]]:
    """(el cuerpo sin las líneas de la historia, sus entradas, las líneas en blanco con que termina)."""
    titulo = _donde(lineas)
    if titulo is None:
        return "".join(lineas), [], []
    fin = next((i for i in range(titulo + 1, len(lineas)) if _TITULO.match(lineas[i])), len(lineas))
    ultima = fin
    while ultima > titulo + 1 and not lineas[ultima - 1].strip():
        ultima -= 1
    entradas: list[list[str]] = []
    for linea in lineas[titulo + 1:ultima]:
        if linea.startswith("- ") or not entradas:
            entradas.append([linea])
        else:
            entradas[-1].append(linea)  # sigue la de arriba
    partes = [_Parte("\n".join(x.rstrip() for x in e).strip(), e) for e in entradas]
    return "".join([*lineas[:titulo + 1], *lineas[fin:]]), partes, lineas[ultima:fin]


# ── fusionar cada parte ──

def _unir_claves(base: dict, nuestro: dict, suyo: dict) -> dict[tuple[str, int], _Parte]:
    """El encabezado fusionado, en el orden de `nuestro`; una clave que trae `suyo` va después de la que tenía antes allá."""
    def dice(lado: dict, clave) -> str | None:
        return lado[clave].dice if clave in lado else None

    def tres(clave) -> str | None:
        lados = [dice(lado, clave) for lado in (base, nuestro, suyo)]
        try:
            return _tres(*lados)
        except _Choque:
            if clave[0] != "revisada" or not all(_DIA.fullmatch(x or "") for x in lados[1:]):
                raise
            return max(lados[1:])

    queda = {c: tres(c) for c in {**nuestro, **suyo}}
    salida = [c for c in nuestro if queda[c] is not None]
    las_suyas = list(suyo)
    for i, clave in enumerate(las_suyas):
        if clave in nuestro or queda[clave] is None:
            continue
        previa = next((c for c in reversed(las_suyas[:i]) if c in salida), None)
        lugar = salida.index(previa) + 1 if previa is not None else 0
        while lugar < len(salida) and salida[lugar] not in suyo:
            lugar += 1  # las que agregó `nuestro` en el mismo lugar, primero
        salida.insert(lugar, clave)
    return {c: nuestro[c] if c in nuestro and nuestro[c].dice == queda[c] else suyo[c] for c in salida}


def _momentos(historia: list[_Parte]) -> list[tuple[str, str]]:
    """El momento de cada entrada, nunca anterior al de la de arriba: así, ordenar por él no mueve ninguna de su lado."""
    salida, ultimo = [], ("", "")
    for parte in historia:
        if (m := _FECHA.match(parte.dice)):
            ultimo = max(ultimo, (m.group(1), m.group(2) or ""))
        salida.append(ultimo)
    return salida


def _unir_historia(base: list[_Parte], nuestro: list[_Parte], suyo: list[_Parte]) -> list[_Parte]:
    b, n, s = ({p.dice for p in lado} for lado in (base, nuestro, suyo))
    quedan = [(m, p) for m, p in zip(_momentos(nuestro), nuestro) if p.dice in s or p.dice not in b]
    momentos, salida = [m for m, _ in quedan], [p for _, p in quedan]
    for momento, parte in zip(_momentos(suyo), suyo):
        if parte.dice not in b and parte.dice not in n:
            i = bisect_right(momentos, momento)
            momentos.insert(i, momento)
            salida.insert(i, parte)
    return salida


def _unir_cuerpo(base: str, nuestro: str, suyo: str) -> str:
    if nuestro == suyo or suyo == base:
        return nuestro
    if nuestro == base:
        return suyo
    with tempfile.TemporaryDirectory(prefix="telar-tarea-") as d:
        rutas = []
        for nombre, texto in (("nuestro", nuestro), ("base", base), ("suyo", suyo)):
            rutas.append(Path(d) / nombre)
            rutas[-1].write_bytes(texto.encode("utf-8", "surrogateescape"))
        hecho, codigo = fusion_indice._merge_file(*rutas, 7, ("", "", ""))
    if codigo != 0:
        raise _Choque
    return hecho.decode("utf-8", "surrogateescape")


def _unir(b: _Tarea, n: _Tarea, s: _Tarea, claves: dict) -> str:
    """La tarea entera, con el encabezado ya fusionado; _Choque si el cuerpo no se puede."""
    cuerpo = _lineas(_unir_cuerpo(b.cuerpo, n.cuerpo, s.cuerpo))
    historia = _unir_historia(b.historia, n.historia, s.historia)
    titulo = _donde(cuerpo)
    if sum(1 for x in cuerpo if _HISTORIA.fullmatch(x)) > max(
            sum(1 for x in _lineas(lado.cuerpo) if _HISTORIA.fullmatch(x)) for lado in (n, s)):
        raise _Choque  # cada lado abrió la suya en otro lugar
    if titulo is None:
        if historia:
            raise _Choque  # un lado quitó la sección en que el otro escribió
    else:
        cola = n.cola if _donde(_lineas(n.cuerpo)) is not None else s.cola
        cuerpo[titulo + 1:titulo + 1] = [x for p in historia for x in p.lineas] + cola
    # solo la última línea de un archivo puede venir sin su salto, y aquí puede haber quedado en medio
    lineas = [x if x.endswith("\n") else x + "\n" for x in ["---", *(x for p in claves.values() for x in p.lineas), "---", *cuerpo]]
    return "".join(lineas)


def _con_su_final(texto: str, b: _Tarea, n: _Tarea, s: _Tarea, saltos: tuple[bool, bool, bool]) -> bytes:
    """El texto con la marca BOM, el final de línea y el salto del final que quedan de los tres lados."""
    if not _tres(*saltos):
        texto = texto.removesuffix("\n")
    # la base de una que nació en los dos lados no dice con qué termina una línea: manda lo nuestro
    fin = _tres(b.fin, n.fin, s.fin) if b.fin else n.fin
    return (_tres(b.bom, n.bom, s.bom) + texto.replace("\n", fin)).encode("utf-8", "surrogateescape")


def _con_encabezado(comun: bytes, partes: list[tuple[str, dict]]) -> bytes:
    """Lo que fusionó git, con otro encabezado: las claves de cada una de `partes`, y antes de cada una su línea (una marca de
    choque, o "")."""
    texto = comun.decode("utf-8", "surrogateescape")
    fin = "\r\n" if "\r\n" in texto else "\n"
    lineas = _lineas(texto)
    cierre = next(i for i in range(1, len(lineas)) if lineas[i].strip() == "---")
    dentro = [x for marca, claves in partes for x in ([f"{marca}\n"] if marca else []) + [x for p in claves.values() for x in p.lineas]]
    return "".join([lineas[0], *(x.replace("\n", fin) for x in dentro), *lineas[cierre:]]).encode("utf-8", "surrogateescape")


def fusionar(base: Path, nuestro: Path, suyo: Path, *, marcas: int = 7, ruta: str = "tarea.md",
             etiquetas: tuple[str, str, str] | None = None) -> tuple[bytes, bool] | None:
    """(el resultado, si quedó sin choque) de fusionar las tres versiones; None si ni git pudo fusionar."""
    etiquetas = etiquetas or (ruta, ruta, ruta)  # nuestro, base, suyo
    comun, codigo = fusion_indice._merge_file(nuestro, base, suyo, marcas, etiquetas)
    if codigo < 0 or codigo > 127:
        return None
    limpio = codigo == 0
    crudos = [x.read_bytes() for x in (base, nuestro, suyo)]
    b, n, s = (_leer(x) for x in crudos)
    if b is None or n is None or s is None or not n.fin or not s.fin:
        return comun, limpio
    # sin choque para git, manda lo de git: solo se le mira el encabezado
    de_git = _leer(comun) if limpio else None
    if limpio and de_git is None:
        return comun, True
    try:
        claves = _unir_claves(b.claves, n.claves, s.claves)
    except _Choque:
        if limpio:  # git no lo vio: sin marcas, nadie sabría cuál es el choque
            comun = _con_encabezado(comun, [(f"{'<' * marcas} {etiquetas[0]}", n.claves), ("=" * marcas, s.claves),
                                            (f"{'>' * marcas} {etiquetas[2]}", {})])
        return comun, False
    if de_git is not None:
        igual = {c: p.dice for c, p in de_git.claves.items()} == {c: p.dice for c, p in claves.items()}
        return (comun if igual else _con_encabezado(comun, [("", claves)])), True
    try:
        return _con_su_final(_unir(b, n, s, claves), b, n, s, tuple(x.endswith(b"\n") for x in crudos)), True
    except _Choque:
        return comun, False


def main(argv: list[str]) -> int:
    return fusion_indice.correr(argv, fusionar, DRIVER, "telar.fusion_tarea", "tarea.md")


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
