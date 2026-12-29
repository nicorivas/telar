"""La lista de tareas de la persona: una sola, con el mismo orden y la misma cuenta en cada vista.

    from telar import lista_tareas as lista
    filas = lista.ordenar(filas, dia)             # lo mío: las urgentes, las vencidas, las de hoy y el resto por importancia
    vistas, resto = lista.cortar(filas, 8, dia)   # las que caben; una urgente suya nunca queda en el resto
    lista.dice(resto, dia)                        # «4 pospuestas, 8 sin fecha»

La regla es de docs/principios.md: **una tarea abierta de la persona no desaparece de una lista por ninguna razón que no pueda
ver en su fila**. Quien arma una lista pasa por aquí: lo que no cabe se cuenta con `dice`, y no hay otra forma de cortar. La página
hace lo mismo con lo mismo (pagina/src/vistas/dashboard/dia.ts: `todasDe`, `cortar`, `diceResto`), y `telar doctor` compara lo que lista cada
vista con el total.

Una fila es la de docs/contratos.md («Una fila de tarea»). Es de la persona si hoy lo es (`mia`, telar.mias) o si lo será cuando deje de
estar aparte (`sera_mia`): pospuesta, en «algún día», o cerrada por deducción sin que nadie lo confirme.
"""

from __future__ import annotations

import datetime as dt
from typing import Iterable

from telar.mias import es_urgente
from telar.tipos.tarea import es_despues

__all__ = ["es_suya", "ordenar", "cortar", "dice", "apartar", "en_algun_dia"]


def es_suya(fila: dict) -> bool:
    return bool(fila.get("mia") or fila.get("sera_mia"))


def _dias(fila: dict, dia: dt.date) -> int | None:
    try:
        return (dt.date.fromisoformat(str(fila.get("cuando") or "")[:10]) - dia).days
    except ValueError:
        return None


def _pospuesta(fila: dict, dia: dt.date) -> bool:
    return es_despues(str(fila.get("aparece") or ""), dia)


def ordenar(filas: Iterable[dict], dia: dt.date) -> list[dict]:
    """En el orden de lo mío: las urgentes de la persona, las vencidas (la más vencida primero), las de hoy y las demás, por
    prioridad y después por la que vence antes. La que no dice su prioridad cuenta como P2; la que no vence, al final de la suya."""
    def lugar(f: dict) -> tuple:
        p, d = f.get("prioridad"), _dias(f, dia)
        p = p if isinstance(p, int) else 2
        plazo = d if d is not None else 10**6
        if es_urgente(f):
            return (0, p, plazo)
        if f.get("cierre") or d is None or d > 0:
            return (3, p, plazo)
        return (1, d, p) if d < 0 else (2, 0, p)

    return sorted(filas, key=lugar)


def cortar(filas: list[dict], tope: int, dia: dt.date) -> tuple[list[dict], list[dict]]:
    """(las primeras `tope`, en el orden en que vienen, y todas las urgentes de la persona; las que no caben, para decirlas con
    `dice`). Con `tope` 0, todas."""
    if tope <= 0 or len(filas) <= tope:
        return list(filas), []
    urgentes = sum(map(es_urgente, filas))
    quedan = max(tope - urgentes, 0)
    vistas, resto = [], []
    for f in filas:
        if es_urgente(f):
            vistas.append(f)
        elif quedan:
            quedan -= 1
            vistas.append(f)
        else:
            resto.append(f)
    return vistas, resto


#: qué dice de una fila que no cabe, la primera que calza: (una, varias)
_RAZONES = (
    ("pospuesta", "pospuestas", lambda f, dia: _pospuesta(f, dia)),
    ("cierre por confirmar", "cierres por confirmar", lambda f, dia: bool(f.get("cierre"))),
    ("fuera de formato", "fuera de formato", lambda f, dia: bool(f.get("fuera_de_formato"))),
    ("vencida", "vencidas", lambda f, dia: (_dias(f, dia) or 0) < 0),
    ("sin fecha", "sin fecha", lambda f, dia: _dias(f, dia) is None),
    ("con fecha", "con fecha", lambda f, dia: True),
)


def dice(resto: Iterable[dict], dia: dt.date) -> str:
    """De qué son las que no caben, cada una en una sola razón: «4 pospuestas, 8 sin fecha»; "" si no falta ninguna."""
    cuenta = [0] * len(_RAZONES)
    for f in resto:
        cuenta[next(i for i, (_, _, es) in enumerate(_RAZONES) if es(f, dia))] += 1
    return ", ".join(f"{n} {una if n == 1 else varias}" for n, (una, varias, _) in zip(cuenta, _RAZONES) if n)


def apartar(filas: list[dict], dia: dt.date) -> tuple[list[dict], list[dict], list[dict], list[dict]]:
    """(las que piden atención ese día, las pospuestas, las cerradas por deducción, las de algún día): cómo viajan en `GET /hoy`."""
    piden, pospuestas, cierres, algun_dia = [], [], [], []
    for f in filas:
        (cierres if f.get("cierre") else algun_dia if f.get("algun_dia") else pospuestas if _pospuesta(f, dia) else piden).append(f)
    return piden, pospuestas, cierres, algun_dia


def en_algun_dia(n: int) -> str:
    """El pie de una lista: «4 para algún día»."""
    return f"{n} para algún día"
