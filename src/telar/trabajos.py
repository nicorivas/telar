"""Qué hilo está trabajando cada tarea: lo que su fila dice en todas las listas.

    anotar(ctx, "tarea:T84", "Faro", maquina="")   al mandarle algo sobre una tarea (telar.servicios.actuar._anotar)
    de_cada(ctx, filas)                            {"tarea:T84": {hilo, maquina, direccion, cuando, estado, por, desde, agente}}
    pasada(ctx, filas)                             el paso del nodo: lo que terminó y ya se vio se olvida
    cerrar(config, "tarea:T84")                    la tarea se cerró

**Lo que se guarda** es poco: a qué hilo se le mandó cada tarea, en qué máquina vive y cuándo (`trabajos.json`, por la
dirección de la tarea; el último gana). **El estado no se guarda**: sale, cada vez, de la bandeja de ese hilo
(telar.bandeja), así que la fila de la tarea y la del hilo nunca se contradicen.

    mandada    se le mandó, y su agente todavía no parte
    trabaja    el hilo trabaja
    espera     el hilo se detuvo a pedirle algo a la persona (`por`: permiso, pregunta, decision…)
    termino    terminó, y la persona no ha visto su respuesta: «terminó: revisa»
    fuera      su máquina está fuera de línea: no se sabe

Cuando la persona vio la respuesta y el hilo quedó quieto, la fila deja de decirlo, y se olvida (`fin`) para que no vuelva
a decirlo si después el hilo trabaja en otra cosa. También se olvida si el hilo se archiva o si la tarea se cierra.

**Entre máquinas.** Lo anotado viaja en la foto de cada una (telar.espejo, `trabajos`), también lo olvidado, y quien lee
junta los de todas (`juntos`): de cada tarea gana lo mandado más tarde y, de lo mismo, lo que ya tiene `fin`.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta

MANDADA, TRABAJA, ESPERA, TERMINO, FUERA = "mandada", "trabaja", "espera", "termino", "fuera"
ESTADOS = (MANDADA, TRABAJA, ESPERA, TERMINO, FUERA)
#: lo que se guarda de cada una, y viaja
CAMPOS = ("hilo", "maquina", "cuando", "fin")
#: cuánto lleva quieto y visto un hilo antes de olvidarlo: al terminar un turno puede estar por recibir lo que se le mandó
#: mientras trabajaba, y entre una cosa y la otra se ve quieto
GRACIA = timedelta(seconds=60)
#: de un hilo que no se encuentra en ninguna parte (recién abierto en otra máquina, su foto todavía no llega), cuánto se espera
SIN_HILO = timedelta(days=1)
#: lo olvidado se guarda esto, para que la foto vieja de otra máquina no lo traiga de vuelta; pasado eso, tampoco vale lo de
#: una foto
VALE = timedelta(days=30)
#: lo más que viaja en una foto (lo más nuevo)
MAXIMO = 300

#: lo leído de cada foto, por su archivo: (su fecha y tamaño, sus trabajos). La lista de hilos se pide cada pocos segundos
_FOTOS: dict[str, tuple[tuple[int, int], dict[str, dict]]] = {}


# ── lo guardado ──────────────────────────────────────────────────────────────

def _fecha(valor) -> datetime | None:
    """Una hora, como hora local sin zona (la del estado no la lleva; la que viaja, sí)."""
    try:
        d = datetime.fromisoformat(str(valor or ""))
    except ValueError:
        return None
    return d.astimezone().replace(tzinfo=None) if d.tzinfo else d


def limpios(datos) -> dict[str, dict]:
    """Lo guardado, o lo que llegó en una foto: solo lo que se entiende, en texto y corto."""
    salida: dict[str, dict] = {}
    for tarea, t in list(datos.items())[:MAXIMO * 2] if isinstance(datos, dict) else ():
        if (isinstance(tarea, str) and tarea.startswith("tarea:") and len(tarea) <= 400 and isinstance(t, dict)
                and isinstance(t.get("hilo"), str) and t["hilo"] and _fecha(t.get("cuando"))):
            salida[tarea] = {k: t[k][:200] if isinstance(t.get(k), str) else "" for k in CAMPOS}
    return salida


def _orden(t: dict) -> tuple:
    return _fecha(t["cuando"]) or datetime.min, bool(t.get("fin"))


def _de_las_fotos(config) -> list[dict[str, dict]]:
    from telar import espejo

    salida = []
    for ruta in sorted(espejo.carpeta(config).glob("*.json")):
        try:
            st = ruta.stat()
            marca = (st.st_mtime_ns, st.st_size)
            guardado = _FOTOS.get(str(ruta))
            if guardado is None or guardado[0] != marca:
                datos = json.loads(ruta.read_text(encoding="utf-8"))
                guardado = _FOTOS[str(ruta)] = (marca, limpios(datos.get("trabajos") if isinstance(datos, dict) else None))
            salida.append(guardado[1])
        except (OSError, ValueError):
            continue  # una foto que no se lee no quita lo de las demás
    return salida


def juntos(config, est, ahora: datetime | None = None) -> dict[str, dict]:
    """tarea → lo último que se mandó de ella, desde cualquier máquina; con lo olvidado (`fin`)."""
    desde = (ahora or datetime.now()) - VALE
    salida = limpios(est.trabajos())
    for t in salida.values():
        t["hilo"] = est.nombre_actual(t["hilo"])
    for foto in _de_las_fotos(config):
        for tarea, t in foto.items():
            if (_fecha(t["cuando"]) or desde) > desde and (tarea not in salida or _orden(t) > _orden(salida[tarea])):
                salida[tarea] = dict(t)
    return salida


def para_la_foto(est) -> dict[str, dict]:
    """Lo de aquí, para la foto de esta máquina: lo más nuevo."""
    suyos = sorted(limpios(est.trabajos()).items(), key=lambda x: _orden(x[1]), reverse=True)[:MAXIMO]
    return {tarea: {k: v for k, v in t.items() if v} for tarea, t in suyos}


def anotar(ctx, tarea: str, hilo: str, maquina: str = "", cuando: datetime | None = None) -> None:
    """A `hilo` se le mandó algo sobre `tarea`. `maquina`, donde vive; sin decirla, la que se sepa de él."""
    from telar import bus as mod_bus
    from telar import estado as mod_estado

    tarea = tarea.partition("@")[0]
    # una casilla sin id se nombra por su lugar en el documento (`tarea:faro:2`), que se corre: mañana sería otra
    if not tarea.startswith("tarea:") or tarea.rpartition(":")[2].isdigit() or not hilo:
        return
    est = mod_estado.abrir(ctx.config)
    maquina = maquina or str((est.ajenos().get(hilo) or {}).get("maquina") or "") or mod_bus.maquina(ctx.config)
    cuando = (cuando or datetime.now()).astimezone().isoformat(timespec="seconds")
    est.poner_trabajos({tarea: {"hilo": hilo, "maquina": maquina, "cuando": cuando}})


def cerrar(config, tarea: str) -> None:
    """La tarea se cerró: lo que se le mandó a un hilo ya no se dice, tampoco si se reabre."""
    from telar import estado as mod_estado

    est = mod_estado.abrir(config)
    t = juntos(config, est).get(tarea)
    if t and not t["fin"]:
        est.poner_trabajos({tarea: {**t, "fin": _ya()}})


def _ya(ahora: datetime | None = None) -> str:
    return (ahora or datetime.now()).astimezone().isoformat(timespec="seconds")


# ── el estado, de la bandeja de su hilo ──────────────────────────────────────

def estado_de(t: dict, fila: dict | None) -> tuple[str, list[str]]:
    """(el estado, por qué espera) de una tarea mandada `t`, con la fila de su hilo, que trae su `bandeja`; None si no se
    encuentra. "" si ya se vio, o si el hilo se archivó: no se dice nada."""
    if fila is None:
        return MANDADA, []
    if fila.get("archivado"):
        return "", []
    b = fila.get("bandeja") or {}
    por = [x for x in b.get("por") or ()]
    pide = [x for x in por if x not in ("respuesta", "escrito")]
    if pide:
        return ESPERA, pide
    if fila.get("alcanzable") is False:
        return FUERA, []
    # algo a medio escribir en su ventana no lo detiene
    if b.get("estado") == "trabaja" or por == ["escrito"] and fila.get("atencion") == "trabajando":
        return TRABAJA, []
    # lo que hizo antes de que se le mandara es de otra cosa
    desde, cuando = _fecha(fila.get("atencion_desde")), _fecha(t["cuando"])
    if desde is None or cuando is None or desde < cuando:
        return MANDADA, []
    if "respuesta" in por:
        return TERMINO, []
    return (ESPERA, por) if por else ("", [])


def texto(t: dict | None) -> str:
    """Lo que dice la fila de una tarea, en palabras; las mismas de la página (componentes/trabajo.ts). "" si nadie la tiene."""
    if not t:
        return ""
    hilo = t["hilo"]
    return {TRABAJA: f"en curso en {hilo}", ESPERA: f"{hilo} te espera", TERMINO: f"terminó: revisa · {hilo}",
            FUERA: f"{hilo}, sin conexión"}.get(t["estado"], f"en camino a {hilo}")


def _elegir(t: dict, filas: list[dict]) -> dict | None:
    """La fila del hilo de `t` entre las que se llaman como él: la de su máquina; si se mudó, la que haya, viva antes."""
    return min(filas, key=lambda f: (bool(f.get("archivado")), f.get("maquina") != t["maquina"]), default=None)


def _de_otras(ctx) -> list[dict]:
    """Los hilos de las otras máquinas, con su bandeja y su máquina, de sus fotos; sus archivados, marcados."""
    from telar import alcance, bandeja, espejo

    fotos = espejo.leer_todos(ctx.config)
    al_dia = alcance.al_dia(ctx.config)
    fuera = {f.get("nombre") for f in fotos if al_dia and not f.get("en_linea")}
    bandeja.poner_en_fotos(ctx, fotos, fuera)
    salida = []
    for f in fotos:
        de = {"maquina": f.get("nombre"), **({"alcanzable": False} if f.get("nombre") in fuera else {})}
        salida += [{**h, **de} for h in f["hilos"] if not h.get("remoto")]
        salida += [{**h, **de, "archivado": True} for h in f.get("archivados") or () if isinstance(h, dict)]
    return salida


def _resueltos(ctx, est, filas: list[dict]) -> list[tuple[str, dict, dict | None, str, list[str]]]:
    """(tarea, lo mandado, la fila de su hilo, su estado, por qué espera) de cada una sin olvidar. Las fotos se abren solo
    si algún hilo no está entre los de aquí."""
    abiertos = {k: t for k, t in juntos(ctx.config, est).items() if not t["fin"]}
    if not abiertos:
        return []
    por_nombre: dict[str, list[dict]] = {}
    for f in filas:
        por_nombre.setdefault(str(f.get("nombre")), []).append(f)
    if any(_elegir(t, por_nombre.get(t["hilo"], [])) is None or t["maquina"] != por_nombre[t["hilo"]][0].get("maquina")
           for t in abiertos.values()):
        for f in _de_otras(ctx):
            por_nombre.setdefault(str(f.get("nombre")), []).append(f)
    salida = []
    for tarea, t in abiertos.items():
        fila = _elegir(t, por_nombre.get(t["hilo"], []))
        salida.append((tarea, t, fila, *estado_de(t, fila)))
    return salida


def de_cada(ctx, est, filas: list[dict]) -> dict[str, dict]:
    """tarea → {hilo, maquina, direccion, cuando, estado, por, desde, agente} de las que un hilo tiene en sus manos. `filas`: los
    hilos de aquí, archivados incluidos, con su `maquina` y su `bandeja` (`telar hilos --json`)."""
    from telar import bus as mod_bus
    from telar.direcciones import direccion_de

    aqui = mod_bus.maquina(ctx.config)
    salida = {}
    for tarea, t, fila, estado, por in _resueltos(ctx, est, filas):
        if not estado:
            continue
        maquina = str((fila or {}).get("maquina") or t["maquina"])
        maquina = "" if maquina == aqui else maquina
        salida[tarea] = {"hilo": t["hilo"], "maquina": maquina, "direccion": direccion_de("hilo", t["hilo"], maquina),
                         "cuando": t["cuando"], "estado": estado, "por": por,
                         "desde": str((fila or {}).get("atencion_desde") or ""),
                         "agente": str((fila or {}).get("agente") or "")}
    return salida


def pasada(ctx, est, filas: list[dict], ahora: datetime | None = None) -> list[str]:
    """Olvida (`fin`) lo que terminó y ya se vio, y lo de un hilo archivado o que no aparece; bota lo olvidado hace
    `VALE`. Devuelve las tareas que se olvidaron."""
    ahora = ahora or datetime.now()
    olvidar = {}
    for tarea, t, fila, estado, _ in _resueltos(ctx, est, filas):
        if fila is None:
            termino = ahora - (_fecha(t["cuando"]) or ahora) > SIN_HILO
        else:
            termino = not estado and (bool(fila.get("archivado"))
                                      or ahora - (_fecha(fila.get("atencion_desde")) or ahora) > GRACIA)
        if termino:
            olvidar[tarea] = {**t, "fin": _ya(ahora)}
    viejos = [k for k, t in limpios(est.trabajos()).items() if t["fin"] and ahora - (_fecha(t["cuando"]) or ahora) > VALE]
    if olvidar or viejos:
        est.poner_trabajos(olvidar, quitar=viejos)
    return sorted(olvidar)
