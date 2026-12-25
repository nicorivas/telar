"""`telar seccion` — la página de un grupo de la lista de hilos, o la de un agente. **Alias** de `telar vista`
(docs/contratos.md): entrega lo mismo de siempre y avisa, en una línea, por stderr, qué orden lo reemplaza.

    telar vista --aparece hilos                         la lista
    telar vista diario --json                           su página
    telar vista agente:vigia --json                     la de un agente residente
"""

from __future__ import annotations


def main(argv: list[str], ctx) -> int:
    from telar.ordenes import vista

    return vista.como_antes("seccion", "hilos", argv, ctx, __doc__)
