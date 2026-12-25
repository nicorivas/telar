"""`telar bloque` — lo que muestra una pestaña que llena un comando. **Alias** de `telar vista` (docs/contratos.md): entrega
lo mismo de siempre y avisa, en una línea, por stderr, qué orden lo reemplaza.

    telar vista --aparece pestana                       la lista
    telar vista correo --json                           su página
    telar vista correo --item 1a0d9 --json              el detalle de una fila
    telar vista correo --abrir "/correo 1a0d9"          un hilo para una fila
"""

from __future__ import annotations


def main(argv: list[str], ctx) -> int:
    from telar.ordenes import vista

    return vista.como_antes("bloque", "pestana", argv, ctx, __doc__)
