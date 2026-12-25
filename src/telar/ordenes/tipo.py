"""`telar tipo` — los objetos de un tipo (las tareas). **Alias** de `telar objeto` (docs/contratos.md): entrega lo mismo
de siempre y avisa, en una línea, por stderr, qué orden lo reemplaza.

    telar objeto tarea: [--todas] [--mundo trabajo]     lista
    telar objeto tarea:T84                              ver
    telar objeto tarea: crear --params '{"titulo": …}'  crear
    telar objeto tarea:T84 completar --params '{…}'     una acción
    telar objeto tarea:T84 borrar                       borrar

Entre máquinas hay un pedido del bus que se llama igual (`tipo`, telar.pedidos), y no pasa por esta orden.
Lo de siempre:

    telar tipo tarea lista [--todas] [--json]           las abiertas (con --todas, también las cerradas)
    telar tipo tarea lista --mundo trabajo              solo las de un mundo de [mundos] (se repite; sin-clasificar)
    telar tipo tarea ver T84 [--json]                   una, con su versión
    telar tipo tarea crear --params '{"titulo": "Llamar a Ana", "vence": "2026-10-30"}'
    telar tipo tarea completar T84 --params '{"nota": "prueba: el commit a1b2c3d"}' [--version V]
    telar tipo tarea reagendar T84 --params '{"fecha": "+7d"}'
    telar tipo tarea borrar T84 [--version V]
    telar tipo tarea contestar T84 --params '{"opcion": "cerrar"}'   la decisión, como telar contestar tarea:T84

Las acciones son las del tipo (telar.tipos.tarea.ACCIONES: completar, cerrar, reabrir, algun_dia,
esperar, posponer, reagendar, asignar, anotar, pasar, responder, editar, secuela, conectar) y sus parámetros van
como JSON en `--params`. Con `--version` (la que dio `ver`), la acción solo se hace si el objeto no
cambió desde entonces.

Una sola máquina escribe los archivos (`[tipos.tarea] carpeta`); en las demás (`[tipos.tarea] en`), esta
orden se le pide a ella por el bus. Quien escribe commitea y sube el archivo. Con `--json`, la salida es
el objeto y su versión; si no se pudo, `{"error": …, "codigo": …}` (409: cambió o no se puede; 404: no
existe; 422: el pedido no sirve).
"""

from __future__ import annotations

from telar import pedidos
from telar.ordenes import _comun

AYUDA = "Alias de telar objeto tarea: (los objetos de un tipo: leerlos, crearlos y aplicarles sus acciones)."


def _lo_nuevo(o) -> str:
    """La orden que hace hoy lo mismo."""
    params = " --params '{…}'" if o.params != "{}" else ""
    if o.verbo == "lista":
        # la lista de antes eran solo las de archivo
        return " ".join([f"telar objeto {o.tipo}: --lugar archivo", *(["--enteras"] if o.json else []),
                         *(["--todas"] if o.todas else []),
                         *(f"--mundo {m}" for m in o.mundo)])
    if o.verbo == "crear":
        return f"telar objeto {o.tipo}: crear{params}"
    if o.verbo in ("contestar", "responder"):
        return f"telar contestar {o.tipo}:{o.id or '<id>'} [opción] --texto …"
    return f"telar objeto {o.tipo}:{o.id or '<id>'}" + ("" if o.verbo == "ver" else f" {o.verbo}{params}")


def main(argv: list[str], ctx) -> int:
    return pedidos.tipo(argv, ctx, ayuda=AYUDA, epilogo=__doc__,
                        avisar=lambda o: _comun.alias(f"telar tipo {o.tipo} {o.verbo}", _lo_nuevo(o)))
