"""`telar tarea` — la ficha de una tarea de un proveedor, y sus acciones. **Alias** de `telar objeto` (docs/contratos.md):
entrega lo mismo de siempre y avisa, en una línea, por stderr, qué orden lo reemplaza.

    telar objeto tarea:T203                                          la tarea entera, con las acciones de su tipo
    telar objeto tarea:T203 ficha                                    la ficha que arma su proveedor
    telar objeto tarea:T203 ficha --params '{"rol": "hecha"}'        correr una acción de la ficha
    telar objeto tarea:L3 ficha --params '{"proveedor": "lecturas"}' la de otra fuente con `detalle`

Entre máquinas hay un pedido del bus que se llama igual (`tarea`, telar.pedidos), y no pasa por esta orden. Lo de siempre:

    telar tarea T203 --proveedor tareas --json          la ficha: una página con acciones
    telar tarea T203 --proveedor tareas --accion 0      corre la primera acción
    telar tarea T203 --proveedor tareas --accion 2 --texto "sigue viva"

Un clic en una tarea no tiene por qué abrir un agente: casi siempre basta leerla y decidir.
Si el proveedor declara `detalle` (`[proveedores.<n>] detalle = ["…", "--ver", "{id}"]`),
telar corre ese comando, que imprime la misma página que una sección (docs/contratos.md)
más una lista de `acciones`: correr un comando, llevar la tarea a su hilo o abrir un
enlace. La acción se elige por su número: el comando lo vuelve a dar el proveedor, nunca
quien pide, así que desde el dashboard solo se puede correr lo que el proveedor ofreció.
Un `{texto}` en el comando se reemplaza por lo que se escribió (`--texto`), y un `{conexiones}`, por las relaciones
elegidas para el grafo (`--conexiones`, en JSON: de las que la ficha propone o de las notas que nombra su texto, estas
con tipo y porqué; sin elegidas, `[]`).

Una acción con `mensaje` abre además, después de su comando, un hilo nuevo con el agente y
ese primer prompt (`nombre_hilo` es su nombre): marcar hecha y procesar las secuelas de
inmediato, por ejemplo. Un `{texto}` en el mensaje también se reemplaza. Con `al_hilo: true`, el
mensaje no abre un hilo nuevo: va al hilo donde se trabaja la tarea, como `telar mensaje tarea:…` (el de
su proyecto, retomándolo si duerme; sin proyecto, el agente de `[agentes] sin_proyecto`).
"""

from __future__ import annotations

from telar import pedidos
from telar.ordenes import _comun
from telar.servicios.tareas import detalle_de  # noqa: F401 - quien lo importaba de aquí

AYUDA = "Alias de telar objeto tarea:… ficha (la ficha que arma su proveedor, y correr una de sus acciones)."


def _lo_nuevo(o) -> str:
    """La orden que hace hoy lo mismo."""
    import json

    params = {**({"proveedor": o.proveedor} if o.proveedor != "tareas" else {}),
              **({"accion": o.accion} if o.accion is not None and not o.rol else {}), **({"rol": o.rol} if o.rol else {}),
              **({"texto": "…"} if o.texto else {}), **({"hilo": o.hilo} if o.hilo else {}),
              **({"conexiones": ["…"]} if o.conexiones is not None else {})}
    return f"telar objeto tarea:{o.id} ficha" + (f" --params '{json.dumps(params, ensure_ascii=False)}'" if params else "")


def main(argv: list[str], ctx) -> int:
    return pedidos.tarea(argv, ctx, ayuda=AYUDA, epilogo=__doc__,
                         avisar=lambda o: _comun.alias("telar tarea", _lo_nuevo(o)))
