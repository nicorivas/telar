"""Lo que pasó y nadie cerró: una fecha de `telar fechas` cuyo día ya pasó, sin un hecho que la cierre.

    from telar import sin_cerrar
    sin_cerrar.marcar(fechas, cierran=sin_cerrar.tareas_que_cierran(config), terminadas={"proyectos/faro"})

Una sesión de la semana pasada que su cronograma todavía dice «pendiente» puede no haberse hecho, o haberse hecho sin que
nadie lo anotara. telar no sabe cuál de las dos, y no lo adivina: la marca (`sin_cerrar: true`), y la cierra quien
corresponde, donde vive (la fila de su documento, su gestor de proyectos). Vale para una actividad, un hito, una sesión, una
entrega o un evento, desde el día siguiente a su `fin`. La cierra uno de estos hechos:

- **su fuente lo dice**: su `estado` es `hecho` o `cancelado`;
- **una tarea hecha que trata de ella**: su `sobre` la nombra (`fecha:<id>`, o el `id` tal cual si ya es un identificador con
  tipo, `pmo:98:hito:2`), y se cerró ese día o después. Una que se cerró antes la preparó: no dice que haya ocurrido. Una
  caduca o descartada tampoco. Cuál fue queda en `cerrada_por`;
- **su proyecto terminó**: su estado propio lo cierra (telar.estado_propio), o todos sus plazos están hechos o cancelados.

Un `plazo` y una `tarea` no se marcan: ya dicen que vencieron, cada uno a su manera.

Las tareas que se miran son las de esta máquina: las que viven junto a lo suyo, y las de la carpeta única si vive aquí. En
otra, habría que traer por el bus todas las cerradas en cada lectura de fechas.
"""

from __future__ import annotations

from datetime import date

__all__ = ["CLASES", "referencia", "tareas_de_aqui", "tareas_que_cierran", "terminadas", "marcar"]

#: las clases que quedan sin cerrar
CLASES = frozenset({"actividad", "hito", "sesion", "entrega", "evento"})
_CERRADA = frozenset({"hecho", "cancelado"})


def referencia(texto: str) -> str:
    """El id de la fecha que nombra una referencia de `sobre`: `fecha:<id>` → `<id>`; lo demás, tal cual."""
    return texto.strip().removeprefix("fecha:")


def tareas_de_aqui(config) -> list:
    """Las tareas de esta máquina que nombran algo en su `sobre`, abiertas y cerradas: las que viven junto a lo suyo, y las de
    la carpeta única si vive aquí."""
    from telar import tareas_de_carpeta
    from telar.tipos import tarea as tipo
    from telar.tipos.indice import compartido

    suyas = [t for _, t, _ in tareas_de_carpeta.leer(config, todas=True)[0] if t.sobre]
    unica = next((x for x in getattr(config, "tipos", ()) if x.clave == "tarea" and x.carpeta), None)
    if unica is not None:
        suyas += [t for t, _ in compartido(unica.carpeta, tipo.ARCHIVO).consultar(lambda t: bool(t.sobre))]
    return suyas


def tareas_que_cierran(config) -> dict[str, list[tuple[str, str]]]:
    """Lo que nombran las tareas hechas de esta máquina: el id de una fecha → [(cuándo se cerró, la dirección de la tarea)]."""
    from telar import tareas_de_carpeta
    from telar.direcciones import direccion_de

    salida: dict[str, list[tuple[str, str]]] = {}
    for t in tareas_de_aqui(config):
        if t.estado == "hecha" and t.cerrada:
            for x in t.sobre:
                if not tareas_de_carpeta.es_ruta(x):
                    salida.setdefault(referencia(x), []).append((t.cerrada, direccion_de("tarea", t.id)))
    return salida


def terminadas(fechas: list[dict], unidades: dict) -> set[str]:
    """Las unidades que terminaron: por su estado propio, o porque tienen plazo y ninguno sigue abierto."""
    from telar import estado_propio

    salida = {ruta for ruta, (estado, _, _) in estado_propio.propios_de(unidades).items() if estado_propio.cerrado(estado)}
    plazos: dict[str, bool] = {}
    for f in fechas:
        if f.get("clase") == "plazo" and f.get("proyecto"):
            plazos[f["proyecto"]] = plazos.get(f["proyecto"], True) and f.get("estado") in _CERRADA
    return salida | {ruta for ruta, todos in plazos.items() if todos}


def marcar(fechas: list[dict], *, cierran: dict[str, list[tuple[str, str]]], terminadas: set[str] = frozenset(),
           hoy: date | None = None) -> list[dict]:
    """Las fechas (como JSON) con `sin_cerrar`, y con `cerrada_por` la que cerró una tarea y su fuente no."""
    dia = (hoy or date.today()).isoformat()
    salida = []
    for f in fechas:
        abierta = (f.get("clase") in CLASES and f["fin"] < dia and f.get("estado") not in _CERRADA
                   and f.get("proyecto") not in terminadas)
        por = next((tarea for cuando, tarea in sorted(cierran.get(f["id"], ())) if cuando >= f["fin"]), "") if abierta else ""
        salida.append({**f, "sin_cerrar": abierta and not por, **({"cerrada_por": por} if por else {})})
    return salida
