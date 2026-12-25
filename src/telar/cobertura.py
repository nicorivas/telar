"""Si lo que viene tiene quién lo prepare: los hitos de los próximos días de cada proyecto, cada uno con la tarea que lo
prepara o sin ella.

    from telar import cobertura
    cobertura.marcar(fechas, cobertura.tareas_que_preparan(config))     # `preparada_por` en las que tienen
    cobertura.vienen(fechas)                                            # {"proyectos/faro": [{…}, …]}

Un hito, una sesión, una entrega o un evento de `telar fechas` pide casi siempre algo antes de su día. La tarea que lo hace
es de `clase: cadencia` y lo nombra en su `sobre` (`fecha:<id>`, como la que lo cierra: telar.sin_cerrar). Sin ninguna, telar
no sabe si no hace falta prepararlo o si nadie lo pensó, y no lo adivina: lo dice.

Prepara la que está abierta (también si todavía no se muestra) y la que se hizo; una caduca o descartada, no. Las tareas que
se miran son las de esta máquina, como en telar.sin_cerrar; la página suma las que lee de otra (`prepara`, en su fila).
"""

from __future__ import annotations

from datetime import date, timedelta

from telar.se_acerca import nombradas
from telar.sin_cerrar import tareas_de_aqui

__all__ = ["CLASES", "DIAS", "que_prepara", "tareas_que_preparan", "marcar", "vienen"]

#: lo que se prepara: lo que ocurre en un día. Una actividad dura, y un plazo es el fin del proyecto mismo
CLASES = frozenset({"hito", "sesion", "entrega", "evento"})
#: hasta cuántos días adelante se mira
DIAS = 14


def que_prepara(t) -> list[str]:
    """Los ids de las fechas que prepara una tarea: lo que nombra el `sobre` de una de cadencia y no es una ruta ni una URL."""
    return [] if t.clase != "cadencia" or t.estado in ("caduca", "descartada") else nombradas(t)


def tareas_que_preparan(config) -> dict[str, str]:
    """El id de una fecha → la dirección de la tarea que la prepara; con varias, una abierta antes que una hecha."""
    from telar.direcciones import direccion_de

    salida: dict[str, str] = {}
    for t in sorted(tareas_de_aqui(config), key=lambda t: (t.estado == "hecha", t.id)):
        for id in que_prepara(t):
            salida.setdefault(id, direccion_de("tarea", t.id))
    return salida


def marcar(fechas: list[dict], preparan: dict[str, str]) -> list[dict]:
    """Las fechas (como JSON), con `preparada_por` las que una tarea prepara."""
    return [{**f, "preparada_por": preparan[f["id"]]} if f.get("clase") in CLASES and f["id"] in preparan else f for f in fechas]


def vienen(fechas: list[dict], *, hoy: date | None = None) -> dict[str, list[dict]]:
    """Lo que viene en cada proyecto, de hoy a `DIAS` días más, sin lo hecho ni lo cancelado: ruta → [la fecha], en orden."""
    desde = hoy or date.today()
    hasta = (desde + timedelta(days=DIAS)).isoformat()
    salida: dict[str, list[dict]] = {}
    for f in sorted(fechas, key=lambda f: (f["inicio"], f.get("hora") or "99", f["id"])):
        if f.get("proyecto") and f.get("clase") in CLASES and f.get("estado") not in ("hecho", "cancelado") \
                and desde.isoformat() <= f["inicio"] <= hasta:
            salida.setdefault(f["proyecto"], []).append(f)
    return salida
