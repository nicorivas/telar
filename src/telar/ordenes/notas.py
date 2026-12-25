"""`telar notas` — las notas de un hilo, en orden, con quién las dejó y cuándo (telar.ordenes.nota: lo mismo que `telar
nota`, para leerlas)."""

from __future__ import annotations

from telar.ordenes import nota

AYUDA = nota.AYUDA_NOTAS


def main(argv: list[str], ctx) -> int:
    return nota.main(argv, ctx, lista=True)
