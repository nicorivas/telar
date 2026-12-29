"""De quién es una tarea que no lo dice: del responsable de su unidad, si el perfil lo declara (`de_sus_tareas`, docs/perfil.md,
«Lo que heredan sus tareas»).

    h = herencia.DeSuUnidad(ctx)          # una por lista: cada documento se lee a lo más una vez
    h.de("negocios/faro")                 # Suya(unidad, arquetipo, responsable, conflicto), o None
    h.heredado("negocios/faro/tareas", dueno="", quien="persona")    # «Ana Pérez», o ""

Se calcula al leer y no se escribe en la tarea: si el responsable cambia, sus tareas cambian con él. Lo hereda solo la que no
dice su `dueno` (`la_hereda`). El responsable es el que rige (telar.capas): lo dicho a mano o, si no, lo que dicen sus capas.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

__all__ = ["Suya", "DeSuUnidad", "la_hereda", "con_dueno"]


@dataclass(frozen=True)
class Suya:
    """Lo que la unidad de una tarea dice de quién la lleva."""

    unidad: str
    #: cómo se llama esa forma de unidad en el perfil («negocio»)
    arquetipo: str
    responsable: str
    #: si lo dicho a mano difiere de su otra fuente, y nadie lo ha resuelto (telar.capas)
    conflicto: bool = False

    def difiere(self, dueno: str) -> bool:
        """Si ese dueño es otro. «Ana» y «Ana Pérez» son la misma."""
        from telar.servicios.tipos import _misma

        return bool(dueno.strip()) and not _misma(dueno, self.responsable)


def la_hereda(*, dueno: str, quien: str, espera: str = "", impedimento: str = "", repo: str = "") -> bool:
    """Si una tarea toma el responsable de su unidad: no dice su `dueno`, y no la tiene un agente ni un tercero. En la carpeta
    única (sin `repo`), una con impedimento es de la persona de la instalación aunque no lo diga (telar.mias)."""
    from telar.tipos import tarea as tipo

    if dueno.strip() or quien in ("agente", "tercero") or (impedimento.strip() and not repo):
        return False
    espera = espera.strip().lstrip("@")
    return bool(quien) or not espera or espera.startswith("tarea:") or tipo.es_decision(espera)


def con_dueno(t, heredado: str):
    """La tarea como si dijera ese dueño, para mirar si su fila es válida (telar.tipos.validar). La misma, si no la tiene una
    persona, si ya lo dice o si no hereda ninguno."""
    return t.model_copy(update={"dueno": heredado}) if heredado and t.quien_la_tiene == "persona" and not t.dueno.strip() else t


class DeSuUnidad:
    """Lo de las unidades de unas tareas. Sin un campo `de_sus_tareas` en el perfil no lee nada."""

    def __init__(self, ctx) -> None:
        self.ctx = ctx
        arquetipos = getattr(getattr(ctx, "perfil", None), "arquetipos", ())
        self.hay = any(c.de_sus_tareas for a in arquetipos for c in a.campos)
        self._vistas: dict[str, Suya | None] = {}

    def de(self, carpeta: str) -> Suya | None:
        """Lo de la unidad que contiene esa carpeta (desde la raíz de telar): la más cercana hacia arriba. None si no está en
        ninguna, o si la suya no tiene responsable que heredar."""
        if not self.hay or not carpeta:
            return None
        if carpeta not in self._vistas:
            from telar.servicios import tipos

            unidad = tipos._proyecto_de(self.ctx, carpeta)
            if unidad not in self._vistas:
                self._vistas[unidad] = self._leer(unidad) if unidad else None
            self._vistas[carpeta] = self._vistas[unidad]
        return self._vistas[carpeta]

    def _leer(self, unidad: str) -> Suya | None:
        from telar import capas
        from telar.servicios import tipos

        arquetipo, documento = tipos.unidades(self.ctx).get(unidad, (None, None))
        if arquetipo is None or (dice := capas.de_sus_tareas(self.ctx, arquetipo, Path(documento))) is None:
            return None
        return Suya(unidad, arquetipo.nombre, *dice)

    def heredado(self, carpeta: str, **tarea: str) -> str:
        """El responsable que esa tarea toma de su unidad (`tarea`: lo de `la_hereda`); "" si no toma ninguno."""
        if not self.hay or not la_hereda(**tarea):
            return ""
        return s.responsable if (s := self.de(carpeta)) is not None else ""
