"""`telar resultado` — lo que una skill dejó un día, de la máquina donde vive. **Alias** de `telar vista` (docs/contratos.md):
entrega lo mismo de siempre y avisa, en una línea, por stderr, qué orden lo reemplaza.

    telar vista --aparece dia                           la lista
    telar vista plan 2026-10-06 --json                  lo de ese día (sin día, hoy)
    telar vista plan 2026-10-06 --comentar < texto      un comentario sobre ese día
    telar vista pulso --agregar < pasada.json           una pasada; --desde, --sin-ver, --visto y --mundo, como siempre
"""

from __future__ import annotations


def main(argv: list[str], ctx) -> int:
    from telar.ordenes import vista

    return vista.como_antes("resultado", "dia", argv, ctx, __doc__)
