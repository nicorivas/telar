"""Fusionar el índice de tareas de un README sin choque: el driver de git `telar-indice`.

El repositorio lo declara en su `.gitattributes`, para los README de las carpetas con tareas (docs/perfil.md):

    README.md merge=telar-indice

Quien no tiene el driver definido fusiona como siempre, con el choque de texto de git. telar lo define en cada rebase
que hace (telar.git._integrar), con `-c` y sin escribir en la configuración de nadie:

    PYTHONPATH=<donde está telar> <el python de telar> -m telar.fusion_indice %O %A %B %L %P %S %X %Y

Quien quiera que lo use también su `git pull` lo define a mano, con la orden de telar:
`git config merge.telar-indice.driver "telar tareas indice --fusionar %O %A %B %L %P %S %X %Y"`.

Qué hace:

- fusiona con `git merge-file` (el mismo algoritmo que git): sin choque, el resultado es el de git, byte a byte;
- con choque, deja primero en `%A` el choque de siempre, con sus marcas, y después mira cada trozo en choque. Resuelve el
  que cae entero dentro de la sección «Pendientes», sin tocar ningún título, y cuyas líneas, en los tres lados, son líneas
  del índice (una viñeta con un enlace a `<carpeta>/<id>.md`) o están en blanco. Fusiona los ids como conjuntos, en tres
  vías: queda lo que agregó cualquiera de los dos lados, sale lo que sacó cualquiera (una tarea cerrada), y una línea que
  cambió en un solo lado queda como allí. Las líneas de `%A` quedan como están, y las nuevas de `%B` entran en su lugar
  por id si el índice de `%A` está ordenado por id, como lo escribe telar; si no lo está, van después de las de `%A` (en
  un rebase, `%A` es lo que ya está arriba y `%B` lo que se reaplica);
- si todos los trozos se resuelven, escribe el resultado y sale con 0. Si uno no (una línea escrita a mano, un título, la
  misma tarea cambiada distinto en los dos lados), sale con 1 y queda el choque de siempre: nunca un README a medias. Lo
  mismo si algo falla.

No regenera el índice desde los archivos de tarea: a mitad de un rebase el árbol no tiene todavía los del otro lado. Eso
lo hace `telar tareas indice`, después.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

__all__ = ["fusionar", "resolver", "main", "DRIVER"]

#: el nombre del driver, el de `merge=telar-indice` en `.gitattributes`
DRIVER = "telar-indice"

_SECCION = re.compile(r"^(#{1,6})\s+Pendientes\s*$", re.I)
_TITULO = re.compile(r"^(#{1,6})\s")
_VINETA = re.compile(r"^\s*[-*+]\s")
_ENLACE = re.compile(r"\]\((?:\./)?[^/()\s#]+/([^/()\s#]+)\.md(?:#[^)]*)?\)")
_CERCA = ("```", "~~~")


def orden(python: str = "", modulo: str = "telar.fusion_indice") -> str:
    """El comando del driver (o el de otro `modulo` que se corre igual: telar.fusion_tarea), con el intérprete de telar (el que corre esto, si no se dice) y sus rutas citadas. Lleva dónde
    está el paquete en `PYTHONPATH`: git corre el driver desde la raíz del repositorio, y así lo encuentra también un telar
    que no está instalado (el de una copia de trabajo)."""
    import shlex

    paquete = shlex.quote(str(Path(__file__).resolve().parent.parent))
    return (f"PYTHONPATH={paquete}${{PYTHONPATH:+:$PYTHONPATH}} {shlex.quote(python or sys.executable)} "
            f"-m {modulo} %O %A %B %L %P %S %X %Y")


def _id(linea: str) -> str | None:
    """El id que enlaza una línea del índice; "" si está en blanco; None si es otra cosa."""
    texto = linea.rstrip("\r\n")
    if not texto.strip():
        return ""
    if not _VINETA.match(texto):
        return None
    ids = _ENLACE.findall(texto)
    return ids[0] if len(ids) == 1 else None


def ordenado(texto: str) -> bool:
    """Si las líneas del índice («Pendientes») de un README van ordenadas por id. Lo escrito a mano sin enlace no cuenta."""
    ids, en_seccion, nivel, codigo = [], False, 0, False
    for linea in texto.splitlines():
        if linea.lstrip().startswith(_CERCA):
            codigo = not codigo
            continue
        if codigo:
            continue
        if (m := _SECCION.match(linea)):
            en_seccion, nivel = True, len(m.group(1))
        elif en_seccion and (m := _TITULO.match(linea)) and len(m.group(1)) <= nivel:
            en_seccion = False
        elif en_seccion and (id := _id(linea)):
            ids.append(id)
    return ids == sorted(ids)


def _unir(nuestro: list[str], base: list[str], suyo: list[str], por_id: bool = False) -> list[str] | None:
    """Un trozo en choque, resuelto como conjuntos de ids en tres vías; None si no se puede sin adivinar. `por_id`: las
    nuevas de `suyo` entran en su lugar por id (antes de la primera de `nuestro` con un id mayor); si no, al final."""
    lados = []
    for lado in (base, nuestro, suyo):
        ids: dict[str, str] = {}
        for linea in lado:
            id = _id(linea)
            if id is None or (id and id in ids):
                return None  # otra cosa que una línea del índice, o la misma tarea dos veces
            if id:
                ids[id] = linea.rstrip("\r\n")
        lados.append(ids)
    b, n, s = lados
    salida: list[str] = []
    for linea in nuestro:
        id = _id(linea)
        if id and id in b and id not in s:  # allá la sacaron
            if n[id] != b[id]:
                return None  # y aquí la cambiaron
            continue
        if id and id in s and s[id] != n[id]:
            if n[id] == b.get(id):
                linea = s[id] + linea[len(linea.rstrip("\r\n")):]  # solo allá cambió
            elif s[id] != b.get(id):
                return None  # cambió distinto en los dos lados
        salida.append(linea)
    for id in s:
        if id in b and id not in n and s[id] != b[id]:
            return None  # aquí la sacaron, y allá la cambiaron
    fin = next((x[len(x.rstrip("\r\n")):] for x in [*nuestro, *suyo, *base] if x.endswith("\n")), "\n")
    nuevas = [x if x.endswith("\n") else x + fin for x in suyo if (id := _id(x)) and id not in n and id not in b]
    if por_id:
        for nueva in sorted(nuevas, key=_id):
            mayor = next((i for i, x in enumerate(salida) if (otro := _id(x)) and otro > _id(nueva)), None)
            if mayor is not None:
                salida.insert(mayor, nueva)
            else:
                _al_final(salida, [nueva], fin)
        return salida
    _al_final(salida, nuevas, fin)
    return salida


def _al_final(salida: list[str], nuevas: list[str], fin: str) -> None:
    """Las nuevas, después de la última línea que no está en blanco."""
    donde = len(salida)
    while donde and not salida[donde - 1].strip():
        donde -= 1
    if nuevas and donde and not salida[donde - 1].endswith("\n"):
        salida[donde - 1] += fin
    salida[donde:donde] = nuevas


def _marca(linea: str, signo: str, n: int) -> bool:
    texto = linea.rstrip("\r\n")
    return texto.startswith(signo * n) and (len(texto) == n or texto[n] == " ")


def resolver(diff3: str, marcas: int = 7, por_id: bool = False) -> str | None:
    """La salida de `git merge-file --diff3` con los trozos en choque resueltos; None si alguno no se puede. `por_id`: el
    índice de «nuestro» está ordenado, y las líneas nuevas del otro lado entran en su lugar (`_unir`)."""
    lineas = diff3.splitlines(keepends=True)
    salida: list[str] = []
    en_seccion, nivel, codigo, i = False, 0, False, 0
    while i < len(lineas):
        linea = lineas[i]
        if not _marca(linea, "<", marcas):
            texto = linea.rstrip("\r\n")
            if texto.lstrip().startswith(_CERCA):
                codigo = not codigo
            elif not codigo:
                if (m := _SECCION.match(texto)):
                    en_seccion, nivel = True, len(m.group(1))
                elif en_seccion and (m := _TITULO.match(texto)) and len(m.group(1)) <= nivel:
                    en_seccion = False
            salida.append(linea)
            i += 1
            continue
        lados: list[list[str]] = [[], [], []]  # nuestro, base, suyo
        cual, i = 0, i + 1
        while i < len(lineas) and not _marca(lineas[i], ">", marcas):
            if cual == 0 and _marca(lineas[i], "|", marcas):
                cual = 1
            elif cual in (0, 1) and _marca(lineas[i], "=", marcas):
                cual = 2
            else:
                lados[cual].append(lineas[i])
            i += 1
        if i >= len(lineas) or cual != 2 or not en_seccion or codigo:
            return None  # un trozo sin cerrar, sin su base, o fuera de «Pendientes»
        unido = _unir(lados[0], lados[1], lados[2], por_id)
        if unido is None:
            return None
        salida += unido
        i += 1
    return "".join(salida)


def _merge_file(nuestro: Path, base: Path, suyo: Path, marcas: int, etiquetas: tuple[str, str, str],
                diff3: bool = False) -> tuple[bytes, int]:
    orden_ = ["git", "merge-file", "-p", f"--marker-size={marcas}", *(["--diff3"] if diff3 else []),
              "-L", etiquetas[0], "-L", etiquetas[1], "-L", etiquetas[2], str(nuestro), str(base), str(suyo)]
    r = subprocess.run(orden_, capture_output=True, timeout=60)
    return r.stdout, r.returncode


def fusionar(base: Path, nuestro: Path, suyo: Path, *, marcas: int = 7, ruta: str = "README.md",
             etiquetas: tuple[str, str, str] | None = None) -> tuple[bytes, bool] | None:
    """(el resultado, si quedó sin choque) de fusionar las tres versiones; None si ni git pudo fusionar. Sin choque, lo de
    git; con choque, el índice resuelto si se pudo, y si no, el choque de siempre."""
    etiquetas = etiquetas or (ruta, ruta, ruta)  # nuestro, base, suyo
    comun, codigo = _merge_file(nuestro, base, suyo, marcas, etiquetas)
    if codigo == 0:
        return comun, True
    if codigo < 0 or codigo > 127:
        return None
    try:
        con_base, codigo = _merge_file(nuestro, base, suyo, marcas, etiquetas, diff3=True)
        if 0 < codigo <= 127:
            por_id = ordenado(nuestro.read_bytes().decode("utf-8", "surrogateescape"))
            resuelto = resolver(con_base.decode("utf-8", "surrogateescape"), marcas, por_id)
            if resuelto is not None:
                return resuelto.encode("utf-8", "surrogateescape"), True
    except Exception as e:  # noqa: BLE001 - lo que no se pudo resolver queda como choque
        print(f"telar-indice: {ruta}: no pude resolver el índice ({type(e).__name__}: {e})", file=sys.stderr)
    return comun, False


def _escribir(ruta: Path, contenido: bytes) -> None:
    """Escribe de una vez: o queda lo de antes, o lo nuevo entero."""
    fd, tmp = tempfile.mkstemp(dir=ruta.parent, prefix=".telar-fusion-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(contenido)
        os.replace(tmp, ruta)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def main(argv: list[str]) -> int:
    return correr(argv, fusionar, DRIVER, "telar.fusion_indice", "README.md")


def correr(argv: list[str], fusionar, driver: str, modulo: str, sin_ruta: str) -> int:
    """Lo que git le pide a un driver, `%O %A %B [%L [%P [%S %X %Y]]]`, con ese `fusionar`: deja el resultado en `%A`; 0 si
    quedó sin choque, 1 si no. `sin_ruta`: cómo se llama el archivo si git no dice `%P`."""
    if len(argv) < 3:
        print(f"uso: python -m {modulo} %O %A %B %L %P %S %X %Y", file=sys.stderr)
        return 2
    base, nuestro, suyo = (Path(x) for x in argv[:3])
    try:
        marcas = int(argv[3]) if len(argv) > 3 and argv[3].isdigit() and int(argv[3]) > 0 else 7
    except ValueError:
        marcas = 7
    ruta = argv[4] if len(argv) > 4 and argv[4] != "%P" else sin_ruta
    dichas = argv[5:8]
    # un git de antes de 2.44 no reemplaza %S %X %Y: se usa la ruta
    etiquetas = tuple(x if x and x not in ("%S", "%X", "%Y") else ruta for x in (*dichas, "", "", "")[:3])
    etiquetas = (etiquetas[1], etiquetas[0], etiquetas[2])  # %S es la base, %X la nuestra: merge-file pide nuestra, base, suya
    try:
        r = fusionar(base, nuestro, suyo, marcas=marcas, ruta=ruta, etiquetas=etiquetas)
    except Exception as e:  # noqa: BLE001 - sin poder fusionar, %A queda como estaba y git lo da por choque
        print(f"{driver}: {ruta}: {type(e).__name__}: {e}", file=sys.stderr)
        return 1
    if r is None:
        print(f"{driver}: {ruta}: git merge-file no pudo fusionarlo", file=sys.stderr)
        return 1
    contenido, limpio = r
    try:
        _escribir(nuestro, contenido)
    except OSError as e:
        print(f"{driver}: {ruta}: no pude escribir el resultado: {e}", file=sys.stderr)
        return 1
    return 0 if limpio else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
