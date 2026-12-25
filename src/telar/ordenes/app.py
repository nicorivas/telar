"""`telar app` — lo que se abre en el panel y no es un hilo (un juego, un jardín). **Alias** de `telar vista`
(docs/contratos.md): entrega lo mismo de siempre y avisa, en una línea, por stderr, qué orden lo reemplaza.

    telar vista --aparece apps                          la lista
    telar vista juego --json                            su página
"""

from __future__ import annotations


def main(argv: list[str], ctx) -> int:
    from telar.ordenes import vista

    return vista.como_antes("app", "apps", argv, ctx, __doc__)
