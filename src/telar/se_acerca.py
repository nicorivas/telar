"""La prioridad que sube sola: la de una tarea que cuelga de una fecha, a medida que esa fecha se acerca.

    from telar import se_acerca
    se_acerca.que_nombra(tarea)                 # ["proyectos/faro/README.md#f-1a2b3c"], o [] si su prioridad está escrita
    se_acerca.subir(filas, fechas, hoy)         # `prioridad` y `sube` en las filas que nombran una cercana

Una tarea nombra en su `sobre` el evento del que cuelga (`fecha:<id>`, el `id` de `telar fechas`). Si nadie le puso una
prioridad, la suya sale de cuánto falta (`CURVA`):

    faltan más de 7 días    P2, la de siempre
    de 7 a 2 días           P1
    mañana u hoy            P0
    ya pasó                 P2: no hay nada que alcanzar

Con varias fechas cuenta la más próxima. La prioridad escrita manda, la haya puesto la persona o un agente (`escrita`): telar
no le discute a quien la pensó. Se calcula al leer y no se escribe en el archivo: mover la fecha la cambia sola, y quien la
muestra dice por qué (`sube.por`: «sesión en 3 días»).
"""

from __future__ import annotations

from datetime import date

from telar.sin_cerrar import referencia

__all__ = ["CURVA", "DE_FABRICA", "escrita", "que_nombra", "prioridad_a", "falta", "subir"]

#: hasta cuántos días antes, y qué prioridad tiene desde ahí (P0 es la más alta)
CURVA = ((1, 0), (7, 1))
#: la prioridad de la que nadie dijo una: la que un archivo trae al nacer (telar.tipos.tarea)
DE_FABRICA = 2

#: cómo se nombra la clase de una fecha
CLASES = {"sesion": "sesión"}


def escrita(t) -> bool:
    """Si alguien le puso prioridad a esta tarea. El archivo dice siempre una, y al nacer es P2: es de alguien la que no es P2,
    y la P2 que quedó por un cambio de prioridad (lo dice su historia)."""
    return t.prioridad != DE_FABRICA or any(c.tipo == "edita" and "prioridad" in c.texto.split(", ") for c in t.historia)


def nombradas(t) -> list[str]:
    """Los ids de lo que nombra su `sobre` y no es una ruta ni una URL: si alguno es una fecha, lo dice `telar fechas`."""
    from telar.tareas_de_carpeta import es_ruta

    return [referencia(x) for x in t.sobre if not es_ruta(x) and "://" not in x]


def que_nombra(t) -> list[str]:
    """Con qué puede subir una tarea: lo que nombra, si está abierta y nadie le escribió la prioridad."""
    return [] if t.cerrada_ya or escrita(t) else nombradas(t)


def prioridad_a(dias: int) -> int:
    """La prioridad de la que cuelga de algo que ocurre en `dias` días."""
    return next((p for hasta, p in CURVA if 0 <= dias <= hasta), DE_FABRICA)


def falta(clase: str, dias: int) -> str:
    """«sesión en 3 días», «hito mañana», «entrega hoy»."""
    return f"{CLASES.get(clase, clase)} {'hoy' if dias == 0 else 'mañana' if dias == 1 else f'en {dias} días'}"


def subir(filas: list[dict], fechas: list[dict], hoy: date) -> None:
    """Le pone a cada fila con `sube_con` (ids de fechas, y se lo lleva) la prioridad de la más próxima, y en `sube` por qué. La
    que no cambia queda igual. Un `plazo` ocurre el día en que termina; lo demás, el día en que empieza."""
    de = {f["id"]: f for f in fechas if f.get("clase") != "tarea" and f.get("estado") not in ("hecho", "cancelado")}
    for fila in filas:
        candidatas = []
        for f in (de[id] for id in fila.pop("sube_con", ()) if id in de):
            dia = f["fin"] if f.get("clase") == "plazo" else f["inicio"]
            dias = (date.fromisoformat(dia) - hoy).days
            if dias >= 0:
                candidatas.append((dias, f["id"], dia, f))
        if not candidatas:
            continue
        dias, id, dia, f = min(candidatas, key=lambda x: x[:2])
        if (p := prioridad_a(dias)) < DE_FABRICA:
            fila.update(prioridad=p, destacada=fila.get("destacada") or p == 0,
                        sube={"por": falta(f["clase"], dias), "fecha": id, "dia": dia, "titulo": f.get("titulo") or ""})
