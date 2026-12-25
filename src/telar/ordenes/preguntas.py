"""`telar preguntas` — el nombre de antes de `telar decisiones` (el módulo de preguntas, que telar absorbió): avisa y
hace lo mismo, con los mismos verbos."""

from __future__ import annotations

from telar.ordenes import _comun, decisiones

AYUDA = "El nombre de antes de telar decisiones."


def main(argv: list[str], ctx) -> int:
    from telar.decisiones import MODULO_DE_ANTES

    # el periódico del módulo de antes corre `telar preguntas caducar`: sin nadie que lea el aviso
    if argv[:1] != ["caducar"] and argv[:1] not in (["contestar"], ["responder"], ["esperando"], ["objetos"]):
        _comun.alias(f"telar {MODULO_DE_ANTES}" + (f" {argv[0]}" if argv else ""), "telar decisiones" + (f" {argv[0]}" if argv else ""))
    return decisiones.main(argv, ctx, nombre=MODULO_DE_ANTES)
