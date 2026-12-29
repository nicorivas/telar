"""`telar mostrar` — mostrarle capturas a la persona: con un clic, en la página, en cualquiera de sus máquinas.

    telar mostrar antes.png despues.png --titulo "La barra nueva" --pie "Antes" --pie "Después: una sola fila"
    telar mostrar capturas/*.png --titulo "Los siete modos" --pies pies.txt     un pie por línea, en el mismo orden
    telar mostrar foto.png --json

Escribe, en su propia línea, la dirección completa que las abre: esa es la que se le pasa a la persona. Una ruta del
temporal no le sirve: no la puede abrir desde el teléfono ni desde otra máquina, y se borra al reiniciar.

Cada imagen se copia (la original se puede borrar) y lleva su pie: di qué se ve en ella, no cómo se llama el archivo. Todas
juntas tienen dirección propia, `capturas:<id>`, que la página abre y `telar objeto` lee. Viajan solas a la máquina que no se
apaga (`[capturas] en`; si no, `[periodicos] en`), y se ven desde ahí aunque esta se duerma; si no contesta, quedan aquí, y la
orden lo dice. Se borran solas a los 30 días (`[capturas] dias`). `telar objeto capturas:` las lista, y `telar objeto
capturas:<id> borrar` las borra antes.

Se ven detrás de la llave de la página, y nunca entran a un repositorio.
"""

from __future__ import annotations

import sys
from pathlib import Path

from telar.ordenes import _comun

AYUDA = "Mostrarle capturas a la persona: una dirección que las abre con un clic, en cualquiera de sus máquinas."


def _hilo(ctx) -> str:
    """El hilo desde donde se muestran, si se sabe (`$TELAR_HILO`, no el foco)."""
    import os

    nombre = os.environ.get(_comun.VARIABLE_HILO, "").strip()
    if not nombre:
        return ""
    try:
        from telar import estado as mod_estado

        return mod_estado.abrir(ctx.config).nombre_actual(nombre)
    except Exception:  # noqa: BLE001 - sin poder leer el estado, el nombre que dice la variable
        return nombre


def main(argv: list[str], ctx) -> int:
    from telar.servicios import ErrorDeServicio, capturas

    p = _comun.analizador("mostrar", AYUDA)
    p.epilog = __doc__
    p.add_argument("imagenes", nargs="+", metavar="imagen", help=".png, .jpg, .gif o .webp")
    p.add_argument("--titulo", default="", help="qué se muestra, en una línea")
    pies = p.add_mutually_exclusive_group()
    pies.add_argument("--pie", action="append", default=[], metavar="TEXTO",
                      help="qué se ve en cada imagen: se repite, en el orden de las imágenes")
    pies.add_argument("--pies", default="", metavar="ARCHIVO", help="lo mismo, de un archivo («-»: de la entrada): un pie por línea")
    p.add_argument("--json", action="store_true")
    # mezclado: las opciones pueden ir entre las imágenes (`a.png --pie "…" b.png --pie "…"`)
    o, codigo = _comun.parsear(p, argv, mezclado=True)
    if o is None:
        return codigo
    textos = o.pie
    if o.pies:
        try:
            crudo = sys.stdin.read() if o.pies == "-" else Path(o.pies).expanduser().read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as e:
            return _comun.queja(f"no se pudo leer {o.pies}: {getattr(e, 'strerror', '') or e}")
        textos = crudo.rstrip("\n").split("\n") if crudo.strip() else []
    try:
        r = capturas.mostrar(ctx.config, [Path(x).expanduser() for x in o.imagenes], o.titulo, textos, hilo=_hilo(ctx))
    except ErrorDeServicio as e:
        return _comun.queja(str(e))
    except OSError as e:
        return _comun.queja(f"no se pudieron guardar: {e.strerror or e}")
    if o.json:
        return _comun.escribir_json(r)
    n = r["imagenes"]
    print(f"{r['titulo'] + ' · ' if r['titulo'] else ''}{n} captura{'' if n == 1 else 's'} · {r['direccion']}")
    print(r["url"] or _comun.tenue(f"la página no tiene una dirección que dar: ábrelas en ella con {r['direccion']}"))
    if r["aviso"]:
        print(_comun.tenue(r["aviso"]))
    if len([x for x in textos if x.strip()]) < n:
        print(_comun.tenue("hay imágenes sin pie: la persona solo ve el nombre del archivo (--pie, uno por imagen)"))
    return 0
