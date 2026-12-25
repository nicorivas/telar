"""`telar abrir` — mostrarle un documento a la persona: en su navegador, en una pestaña propia, con sus comentarios.

    telar abrir informe.html                el visor de ese archivo (`/ver?ruta=…`), a todo el ancho
    telar abrir servidor:docs/plan.html     uno de otra máquina (la página de aquí lo lee por el bus)
    telar abrir plan.md --en laptop         en el navegador de esa máquina

Es lo que se usa en vez de `open file://…`: así el .html (una gantt, un gráfico) se ve dibujado igual, y la persona
puede seleccionar texto y comentarlo, como un .md (`telar comentarios` los lee después). Se abre aquí si esta máquina
tiene escritorio; si no (un servidor por ssh), en las otras máquinas en línea que lo tengan. Un archivo fuera de la raíz,
de los repos y de las carpetas de los hilos se ve, pero no se comenta.
"""

from __future__ import annotations

from pathlib import Path

from telar.ordenes import _comun

AYUDA = "Mostrarle un documento a la persona: en su navegador, con sus comentarios (en vez de open file://)."


def main(argv: list[str], ctx) -> int:
    from telar import entrega
    from telar.servicios import comentarios as servicio_comentarios

    p = _comun.analizador("abrir", AYUDA)
    p.epilog = __doc__
    p.add_argument("ruta", help="el archivo (relativo a aquí, o «máquina:ruta» si es de otra)")
    p.add_argument("--en", default="", metavar="MAQUINA", help="en el navegador de esa máquina")
    p.add_argument("--json", action="store_true")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    maquina, ruta = servicio_comentarios.partir(o.ruta)
    aviso = ""
    if not maquina:
        archivo = Path(ruta).expanduser()
        archivo = (archivo if archivo.is_absolute() else Path.cwd() / archivo).resolve()
        if not archivo.is_file():
            return _comun.queja(f"no hay {o.ruta}")
        ruta = str(archivo)
        try:
            servicio_comentarios.de_aqui(ctx, ruta)
        except Exception as e:  # noqa: BLE001 - se ve igual; solo se dice que no se comenta
            aviso = f"se ve, pero no se comenta: {e}"
    try:
        r = entrega.abrir(ctx.config, ruta, maquina, en=o.en)
    except entrega.ErrorDeEntrega as e:
        return _comun.queja(str(e))
    if o.json:
        return _comun.escribir_json({"maquinas": r, "aviso": aviso})
    abiertas = 0
    for m, x in r.items():
        if x.get("error"):
            print(_comun.tenue(f"{m}: {x['error']}"))
        else:
            abiertas += 1
            print(f"abierto en {m}: {x['url']}")
    if aviso:
        print(_comun.tenue(aviso))
    return 0 if abiertas else 1
