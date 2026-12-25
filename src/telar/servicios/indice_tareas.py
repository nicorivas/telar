"""`telar tareas indice` — poner al día el índice de las tareas en el README de cada carpeta, desde sus archivos.

El índice (la sección `## Pendientes`) lo escribe telar de a una línea, la de la tarea que cambia (telar.tareas_de_carpeta).
Esto lo rehace entero (`tareas_de_carpeta.regenerar`): cuando lo editó una persona, cuando dos copias lo escribieron a la
vez y git chocó, o para revisarlo. Un choque de git que cae solo dentro del bloque se resuelve; si hay un rebase o un merge
a medias, solo se escribe el README y se dice qué sigue. Si no, se commitea como cualquier escritura de tareas (en un
repositorio de equipo, sin subir). Un README sin el bloque no se toca.
"""

from __future__ import annotations

from pydantic import BaseModel, Field

from telar import tareas_de_carpeta as mod

__all__ = ["Indice", "Indices", "regenerar"]


class Indice(BaseModel):
    """Lo que pasó con el índice de un README. `estado`: al-dia, reescrito, sin-bloque, sin-readme, choque-fuera
    (hay choques de git fuera del bloque: no se tocó) o fallo (`detalle`)."""

    archivo: str
    estado: str
    agregadas: list[str] = Field(default_factory=list)
    quitadas: list[str] = Field(default_factory=list)
    reescritas: list[str] = Field(default_factory=list)
    desconocidas: list[str] = Field(default_factory=list)
    choques: str = ""
    #: si el repositorio está a medias de un rebase o un merge: lo que falta hacer
    sigue: str = ""
    detalle: str = ""


class Indices(BaseModel):
    carpetas: list[str] = Field(default_factory=list)
    indices: list[Indice] = Field(default_factory=list)


def regenerar(ctx, carpeta: str = "") -> Indices:
    """Rehace el índice de cada carpeta de tareas que hay en `carpeta` (sin decirla, todas las que se declaran)."""
    from telar import vinetas
    from telar.campos import _subir_en
    from telar.repos_al_dia import a_medias
    from telar.servicios import tipos as st
    from telar.servicios.validar_tareas import _elegidos

    lugares = _elegidos(ctx, carpeta)
    r = Indices(carpetas=[st._desde_la_raiz(ctx.config, x.ruta) for x in lugares])
    vistos: set = set()
    for lugar in lugares:
        if lugar.leeme in vistos:
            continue
        vistos.add(lugar.leeme)
        archivo = st._desde_la_raiz(ctx.config, lugar.leeme)
        if not lugar.leeme.is_file():
            r.indices.append(Indice(archivo=archivo, estado="sin-readme"))
            continue
        ind = mod.indice(ctx.config, lugar)
        tareas = {t.id: t for t, _ in ind.consultar()}
        try:
            with vinetas._ESCRIBIENDO:
                documento = lugar.leeme.resolve()
                texto = vinetas._leer(documento)
                hecho = mod.regenerar(texto, lugar, tareas, set(ind.fallas))
                if hecho.texto != texto:
                    vinetas._guardar(documento, hecho.texto)
        except (OSError, vinetas.ErrorDeVineta) as e:
            r.indices.append(Indice(archivo=archivo, estado="fallo", detalle=str(e)))
            continue
        x = Indice(archivo=archivo, estado="al-dia", agregadas=hecho.agregadas, quitadas=hecho.quitadas,
                   reescritas=hecho.reescritas, desconocidas=hecho.desconocidas, choques=hecho.choques)
        if hecho.choques == "fuera":
            x.estado, x.detalle = "choque-fuera", "tiene choques de git fuera del índice: resuélvelos a mano, y vuelve a correrlo"
        elif not hecho.tiene_bloque:
            x.estado = "sin-bloque"
        elif hecho.texto != texto:
            x.estado = "reescrito"
            que = a_medias(lugar.raiz)
            if que:
                sigue = "git rebase --continue" if "rebase" in que else "git commit"
                x.sigue = f"está a medias de {que}: git add {lugar.leeme.relative_to(lugar.raiz)} y {sigue}"
            else:
                relativa = lugar.relativa or lugar.repo
                st.subir(lugar.leeme, f"tareas: el índice de {relativa}", local=not _subir_en(ctx.config, lugar.leeme))
        r.indices.append(x)
    return r
