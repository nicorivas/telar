"""Si lo que la persona hizo en la página quedó solo en esta máquina, dicho a tiempo.

Una acción de la página (contestar o retirar una decisión, completar, posponer o asignar una tarea, comentar, cambiar un
campo) escribe su archivo y contesta al tiro; el commit y la subida van aparte y tardan segundos. Si no suben, la acción
parecía hecha y las otras máquinas no la veían. Cada uno de esos commits lleva una **marca**:

- la API abre un pedido con `juntar()`; quien lanza un commit adentro pide la suya con `marca()` y se la pasa (`telar commit
  --marca`, `telar.temas.subir(marcas=…)`). Fuera de un pedido de la página, `marca()` da "" y nada cambia;
- las marcas del pedido salen en la cabecera `X-Telar-Commits` de su respuesta;
- al terminar, el commit deja sus marcas en su línea de `<estado>/commits.log` (telar.git.anotar), y la página pregunta por
  ellas (`GET /commits?marcas=…`, `como_quedaron`) y lo dice donde confirma las acciones (web/solo-aqui.ts).

Lo que dura (qué sigue sin subir, desde cuándo y por qué) lo dice `telar doctor` (telar.git.sin_subir).
"""

from __future__ import annotations

import contextlib
import contextvars
import re
import secrets
from pathlib import Path

__all__ = ["CABECERA", "MARCA", "juntar", "marca", "como_quedaron"]

CABECERA = "X-Telar-Commits"
#: cómo es una marca
MARCA = re.compile(r"[0-9a-f]{12}")
#: por cuántas se contesta de una vez
TOPE = 50

_MARCAS: contextvars.ContextVar[list[str] | None] = contextvars.ContextVar("telar_marcas_de_commits", default=None)


@contextlib.contextmanager
def juntar():
    """Las marcas de los commits que se lancen adentro, en la lista que entrega (también desde el hilo donde corre la ruta:
    hereda este contexto)."""
    lista: list[str] = []
    ficha = _MARCAS.set(lista)
    try:
        yield lista
    finally:
        _MARCAS.reset(ficha)


def marca() -> str:
    """Una marca para el commit que se va a lanzar, si lo pidió la página; si no, ""."""
    lista = _MARCAS.get()
    if lista is None:
        return ""
    lista.append(secrets.token_hex(6))
    return lista[-1]


def como_quedaron(config, marcas: list[str]) -> dict[str, dict]:
    """Los commits de esas marcas que ya terminaron: {marca: {estado, subido, solo_aqui, que, motivo, repo,
    una_vez}}. La que falta sigue en curso. `solo_aqui`: quedó en esta máquina y las otras no lo van a ver; no lo es uno sin cambios (otro commit se los
    llevó), ni el de una carpeta sin git o un repositorio sin remoto, donde no hay adónde subir. `una_vez`: no falló nada, telar
    no sube al tiro en `repo` (uno de equipo), y decirlo en cada acción cansa: la página lo dice una vez por visita."""
    from telar import git, repos_al_dia

    pedidas = [m for m in marcas if MARCA.fullmatch(m)][:TOPE]
    salida = {}
    for m, d in git.de_marcas(Path(config.estado), pedidas).items():
        solo = not d.get("subido") and d["estado"] != "nada" and bool(d["repo"]) and git.tiene_remoto(Path(d["repo"]))
        que = str(d.get("mensaje") or "")
        # «tareas: T84 completar» → «T84 completar»: de qué clase es ya se ve
        una_vez = solo and d["estado"] == "commiteado" and not d.get("detalle")
        motivo = git.motivo_corto(d) if solo else ""
        if una_vez and (junta := repos_al_dia.por_juntar(config, Path(d["repo"]))):
            motivo = junta[1]
        salida[m] = {"estado": d["estado"], "subido": bool(d.get("subido")), "solo_aqui": solo,
                     "que": (que.partition(": ")[2] or que)[:120], "motivo": motivo,
                     "repo": Path(d["repo"]).name if d["repo"] else "", "una_vez": una_vez}
    return salida
