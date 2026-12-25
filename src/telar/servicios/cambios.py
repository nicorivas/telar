"""Qué cambió, para la página y para quien pregunte: lo de telar.cambios, con su forma (docs/contratos.md, «Los cambios»).

    from telar.servicios import cambios
    cambios.numeros(ctx)                                   # hasta dónde va cada colección
    cambios.desde(ctx, "tareas", 810, con_filas=True)      # lo nuevo, y cómo quedaron esas filas del día

Lo usa `GET /cambios` (telar.api).
"""

from __future__ import annotations

import datetime as dt

from pydantic import BaseModel, Field

from telar import cambios as mod
from telar.servicios import ErrorDeServicio
from telar.servicios.hoy import Fila

__all__ = ["Numeros", "Cambio", "Cambios", "numeros", "desde"]

#: las colecciones de las que se sabe dar las filas cambiadas
CON_FILAS = ("tareas",)


class Numero(BaseModel):
    n: int
    serie: str


class Numeros(BaseModel):
    """Hasta dónde va cada colección: `tareas`, y `tareas@puerto` lo que se sabe de otra máquina."""

    numeros: dict[str, Numero]


class Cambio(BaseModel):
    n: int
    #: qué cambió (`tarea:T84`); vacía, no se sabe: hay que releer la colección
    direccion: str = ""
    #: qué le pasó, en una palabra
    que: str = ""
    #: quién: `persona`, `hilo:<X>`, `telar`; vacío si no lo dijo
    quien: str = ""
    cuando: str = ""


class Cambios(BaseModel):
    coleccion: str
    #: de qué máquina son los números; vacía, de esta
    maquina: str = ""
    serie: str = ""
    desde: int
    #: hasta dónde llega lo que va aquí: lo próximo se pide desde este número, con esta serie
    hasta: int
    #: no se puede decir qué falta: releer la colección entera, una vez
    todo: bool = False
    motivo: str = ""
    cambios: list[Cambio] = Field(default_factory=list)
    #: con `con=filas`: las filas del día de lo que cambió. La que cambió y no está, ya no es del día
    filas: list[Fila] | None = None
    #: si cambió una casilla de un documento, todas las del día; null si ninguna
    casillas: list[Fila] | None = None


def numeros(ctx) -> Numeros:
    return Numeros(numeros={c: Numero(n=m.n, serie=m.serie) for c, m in mod.numeros(ctx.config).items()})


def desde(ctx, coleccion: str, n: int, *, serie: str = "", maquina: str = "", con_filas: bool = False,
          dia: dt.date | None = None) -> Cambios:
    if con_filas and coleccion not in CON_FILAS:
        raise ErrorDeServicio(f"de «{coleccion}» no hay filas: {', '.join(CON_FILAS)}", 422)
    try:
        r = mod.desde(ctx.config, coleccion, n, serie=serie, maquina=maquina)
    except mod.ErrorDeCambios as e:
        raise ErrorDeServicio(str(e), 422) from e
    salida = Cambios(coleccion=coleccion, maquina=maquina, serie=r.serie, desde=n, hasta=r.hasta, todo=r.todo, motivo=r.motivo,
                     cambios=[Cambio(**{k: v for k, v in c.items() if k != "serie"}) for c in r.cambios])
    if not con_filas:
        return salida
    salida.filas = salida.casillas = None
    if salida.todo:
        return salida
    direcciones = {c.direccion for c in salida.cambios}
    if "" in direcciones:
        salida.todo, salida.motivo = True, "algo cambió y no se dijo qué"
        return salida
    if not direcciones:
        salida.filas = []
        return salida
    from telar.servicios import hoy

    filas, casillas, falla = hoy.filas_de(ctx, direcciones, dia)
    if falla:
        salida.todo, salida.motivo = True, falla
        return salida
    salida.filas = [Fila(**f) for f in filas]
    salida.casillas = [Fila(**f) for f in casillas] if casillas is not None else None
    return salida
