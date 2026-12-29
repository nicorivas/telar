"""`telar vincular` — asociar un hilo a una carpeta del repositorio.

Es el atajo de `telar hilo vincular`, y existe porque es lo primero que se hace
con un hilo y lo que más se repite:

    telar vincular proyectos/faro          este hilo
    telar vincular proyectos/faro --hilo 3 otro
    telar vincular --propuesto             este hilo, a la carpeta que telar le propone (telar.vinculo_solo)

Vincular no mueve ni escribe nada en el repositorio: telar anota, en su propio
estado, que ese hilo es esa carpeta.
"""

from __future__ import annotations

from telar.ordenes import _comun, hilo as orden_hilo

AYUDA = "Asociar un hilo a una carpeta del repositorio."


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("vincular", AYUDA)
    p.add_argument("ruta", nargs="?", default="", help="carpeta, relativa a la raíz (por defecto, esta)")
    p.add_argument("--propuesto", action="store_true", help="a la que telar le propone")
    p.add_argument("--hilo", default="", help="cuál vincular (por defecto, este)")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    resto = ["vincular", *([o.ruta] if o.ruta else [] if o.propuesto else ["."]), *(["--propuesto"] if o.propuesto else [])] + (["--hilo", o.hilo] if o.hilo else [])
    return orden_hilo.main(resto, ctx)
