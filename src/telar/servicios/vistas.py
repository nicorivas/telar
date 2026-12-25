"""Las vistas que hay (`[vistas.<clave>]` en la configuración y las de los módulos, telar.vistas): cuáles son, dónde aparece
cada una y de qué módulo es. Lo que muestra una lo dan telar.servicios.bloques (una pestaña), .paginas (una app, un grupo
de hilos) y .resultados (lo de un día).

    from telar.servicios import vistas
    vistas.todas(ctx)                       # Vistas(vistas=[UnaVista(clave="correo", aparece="pestana", …), …])
    vistas.lugares(ctx.config, "correo")    # ["pestana"]: más de uno si dos vistas se llaman igual

Lo usa `telar vista` (telar.ordenes.vista).
"""

from __future__ import annotations

from pydantic import BaseModel, Field

__all__ = ["UnaVista", "Vistas", "EN_LUGAR", "todas", "lugares"]

#: dónde aparece → la lista de la configuración con lo de ese lugar
EN_LUGAR = {"pestana": "bloques", "apps": "apps", "hilos": "secciones", "dia": "resultados", "decisiones": "franjas"}


class UnaVista(BaseModel):
    """`aparece`: pestana, apps, hilos, dia o decisiones. `fuente`: comando, archivo, url o carpeta; "" un grupo de hilos sin página.
    `modulo`: el que la trae, "" si está en la configuración. `en`: la máquina donde vive lo de un día; "" es esta.
    `hilos`: los que agrupa, en un grupo."""

    clave: str
    nombre: str
    aparece: str
    fuente: str = ""
    modulo: str = ""
    descripcion: str = ""
    en: str = ""
    hilos: list[str] = Field(default_factory=list)


class Vistas(BaseModel):
    vistas: list[UnaVista] = Field(default_factory=list)


def lugares(config, clave: str) -> list[str]:
    """Los lugares donde hay una vista con esa clave."""
    return [a for a, lista in EN_LUGAR.items() if any(x.clave == clave for x in getattr(config, lista, ()))]


def todas(ctx, aparece: str = "") -> Vistas:
    """Todas, por lugar y en su orden; con `aparece`, solo las de ese."""
    de_modulo = {(v.aparece, v.clave): v.modulo for v in getattr(ctx.config, "vistas", ())}
    salida = []
    for a, lista in EN_LUGAR.items():
        if aparece and a != aparece:
            continue
        for x in getattr(ctx.config, lista, ()):
            fuente = ({"pagina": "comando"}.get(x.fuente, x.fuente) if a == "apps" else "carpeta" if a == "dia"
                      else "comando" if a in ("pestana", "decisiones") or x.home else "")
            salida.append(UnaVista(clave=x.clave, nombre=x.nombre or x.clave, aparece=a, fuente=fuente,
                                   modulo=de_modulo.get((a, x.clave), ""), descripcion=getattr(x, "descripcion", ""),
                                   en=getattr(x, "en", ""), hilos=list(getattr(x, "hilos", ()))))
    return Vistas(vistas=salida)
