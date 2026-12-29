"""Las tareas de la persona en esta máquina, comparadas con las que ven sus otras máquinas.

Cada máquina lee las tareas de su copia de los repositorios. Si una va atrás, le faltan tareas de la persona (telar.mias), o
las tiene como eran antes, sin el impedimento que las hace suyas, y nada en la lista lo dice. Esto lo encuentra: le pide a cada
una de las otras en línea cuáles son las suyas y dice cuáles no están aquí y por qué. Lo usa `telar doctor`.

    aqui(ctx)            las de la persona en esta máquina, y lo que no se pudo leer
    para_otra(ctx, p)    lo que contesta el nodo al pedido `tareas-mias`
    de_otras(ctx)        lo que contestan las otras en línea
    faltan(ctx, a, b)    las de `b` que no están en `a`, las urgentes primero, y por qué
    atrasados(config)    los repositorios con tareas que van atrás del suyo de arriba

Se pide al preguntar, y no va en la foto que cada máquina publica cada 30 s (telar.espejo): contarlas es recorrerlas todas.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

__all__ = ["aqui", "para_otra", "de_otras", "faltan", "atrasados", "VERBO"]

#: el pedido por el bus, y cuánto se espera a cada máquina (segundos): si las tareas de allá viven en otra, ella también pide
VERBO = "tareas-mias"
ESPERA = 20


def aqui(ctx) -> tuple[list[dict], list[str]]:
    """Las de la persona en esta máquina, {id, titulo, repo, mundo, prioridad, urgente, aparte}, y lo que no se pudo leer. `aparte`:
    la pospuesta y la de «algún día», que son suyas pero todavía no piden nada."""
    from telar import mias
    from telar.servicios import ErrorDeServicio
    from telar.servicios import tipos as servicio

    if not servicio.hay(ctx):
        return [], []
    try:
        r = servicio.lista(ctx, "tarea", mias=True)
    except ErrorDeServicio as e:
        return [], [str(e)]
    return [{"id": t.id, "titulo": t.titulo, "repo": t.repo, "mundo": t.mundo, "prioridad": t.prioridad,
             "urgente": t.estado != "algun-dia" and mias.es_urgente({"mia": True, "prioridad": t.prioridad, "decision": t.decision_que_espera}),
             "aparte": not t.mia}
            for t in r.tareas], [f"{k}: {v}" for k, v in r.fallas.items()]


def para_otra(ctx, _pedido: dict) -> dict:
    from telar import mias

    suyas, fallas = aqui(ctx)
    # `mias`, como la entiende un telar de antes: sin las que están aparte. `nombres`: si allá se llama distinto, no son las mismas
    return {"ok": True, "mias": [t for t in suyas if not t["aparte"]], "aparte": [t for t in suyas if t["aparte"]],
            "nombres": mias.nombres(ctx.config), "fallas": fallas}


def de_otras(ctx) -> dict[str, dict]:
    """Máquina → lo que contestó (`ok`, `mias`, `fallas`, o `error`), de las otras en línea."""
    from telar import bus as mod_bus
    from telar import repos_al_dia

    def pedir(m: str) -> tuple[str, dict]:
        try:
            r = mod_bus.pedir(ctx.config, m, VERBO, {}, espera=ESPERA)
        except Exception as e:  # noqa: BLE001 - una que no contesta no tumba las demás
            r = {"ok": False, "error": str(e)}
        return m, r if isinstance(r, dict) else {"ok": False, "error": "no se entiende lo que contestó"}

    otras = repos_al_dia._otras(ctx.config)
    if not otras:
        return {}
    with ThreadPoolExecutor(max_workers=min(4, len(otras))) as ex:
        return dict(ex.map(pedir, otras))


def atrasados(config) -> dict[str, dict]:
    """Los repositorios con tareas que van atrás del suyo de arriba, según lo último que se bajó (sin red): su nombre →
    `telar.repos_al_dia.de_uno`. Se mira aunque `[al_dia]` esté apagado."""
    from telar import repos_al_dia

    con = repos_al_dia.con_tareas(config)
    salida = {}
    for nombre, ruta in repos_al_dia.repositorios(config):
        if Path(ruta).resolve() in con and (d := repos_al_dia.de_uno(config, nombre, ruta))["atras"]:
            salida[nombre] = d
    return salida


def faltan(ctx, de_aqui: list[dict], de_alla: list[dict], atras: dict[str, dict] | None = None) -> list[dict]:
    """Las de `de_alla` que no están en `de_aqui`, cada una con `por`: por qué aquí no es de la persona."""
    hay = {t["id"] for t in de_aqui}
    lista = [t for t in de_alla if isinstance(t, dict) and t.get("id") and t["id"] not in hay]
    if not lista:
        return []
    from telar.servicios import ErrorDeServicio
    from telar.servicios import tipos as servicio

    atras = atrasados(ctx.config) if atras is None else atras
    try:
        todas = {t.id: t for t in servicio.lista(ctx, "tarea", todas=True).tareas}
    except ErrorDeServicio:
        todas = {}
    salida = [{**t, "por": _por_que(todas.get(t["id"]), str(t.get("repo") or ""), atras)} for t in lista]
    return sorted(salida, key=lambda t: (not t.get("urgente"), t["prioridad"] if isinstance(t.get("prioridad"), int) else 9, t["id"]))


def _por_que(t, repo: str, atras: dict[str, dict]) -> str:
    if t is None:
        por = "no está en esta copia"
    elif t.cerrada_ya:
        por = "aquí está cerrada"
    elif t.por_aparecer(date.today()):
        por = f"aquí está pospuesta hasta el {t.desde}"
    elif t.estado == "activa" and not t.impedimento:
        por = "aquí no dice su impedimento"
    elif t.estado == "espera":
        por = "aquí espera otra cosa"
    else:
        por = "aquí la tiene otro"
    d = atras.get((t.repo if t is not None else "") or repo)
    return f"{por}, y {d['nombre']} va {d['atras']} atrás" if d else por
