"""Que toda tarea que tiene un agente la revise su agente al menos una vez al día: cuántas faltan, y la tanda que toca ahora.

    from telar import barrido
    barrido.panel(ctx)             # por cada dueño, cuántas se revisaron hoy y cuántas faltan; y las tareas
    barrido.cobertura(ctx)         # solo cuántas lleva cada dueño: lo que se le estampa a cada pasada de pulso (telar.pasadas)
    barrido.tanda(ctx, "Norte")    # la próxima tanda de ese dueño: sus tareas quedan reservadas
    barrido.cerrar(ctx, "b-3f9a1c")   # se terminó: un commit por repositorio, y cuáles quedaron sin desenlace

**El criterio es la cobertura, no la urgencia.** Una pasada que parte por las vencidas y las urgentes ve siempre las mismas. Aquí
se cuenta lo que falta hoy y se reparte entre los turnos que quedan hoy, que salen del periódico de ese dueño (el que manda
`/barrido <dueño>`, telar.periodicos): `cupo`. Al último turno están todas. La urgencia solo ordena dentro de la tanda.

**Qué cuenta como revisada**: la línea `[revision]` que deja la acción `revisar` de la tarea, con su desenlace
(telar.tipos.tarea). El estado de una revisión no se guarda en otra parte: sale de la historia de cada tarea.

**Cuáles son**: las abiertas que hoy puede mover un agente (`quien_la_tiene`, telar.servicios.tipos), por su dueño, también las que
esperan su día (`desde`). Las que hoy terminaron en una decisión ya las tiene la persona, y cuentan entre las revisadas de su dueño.

**Lo que sí se guarda** (`<estado>/barrido.json`) son las tandas abiertas: qué tareas tomó cada una, hasta cuándo, y los archivos
que cambiaron sus revisiones. Una tarea reservada no la toma otra tanda. Las revisiones de una tanda no se commitean una por una
(`apartar`): van juntas al cerrarla, en un commit por repositorio. La que nadie cerró vence, y la recoge la siguiente.

**Dónde corre**: en la máquina donde vive la carpeta única (`[tipos.tarea]`), con las tareas de proyecto de su copia; desde otra se le
pide por el bus (telar.pedidos). Es donde conviene que esté el periódico.
"""

from __future__ import annotations

import fcntl
import json
import logging
import math
import os
import re
import secrets
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path

from telar.servicios import ErrorDeServicio

log = logging.getLogger("telar.barrido")

#: lo que manda el periódico de un dueño: «/barrido Norte»
MENSAJE = re.compile(r"/barrido\s+(\S.*)")
#: lo menos que toma una tanda (si hay tantas) y lo más que revisa bien un agente en un turno
MINIMO, MAXIMO = 5, 40
#: cuánto vale una reserva: menos que lo que va de un turno al otro, para que la que se cayó no atrase a la siguiente
VENCE = timedelta(minutes=90)
#: cuántos turnos se miran en un día, por si un horario los pide cada minuto
TOPE_TURNOS = 200


# ── las tandas abiertas ──

def _leer(ruta: Path) -> dict:
    try:
        datos = json.loads(ruta.read_text(encoding="utf-8"))
        tandas = datos.get("tandas") if isinstance(datos, dict) else None
        return tandas if isinstance(tandas, dict) else {}
    except (OSError, ValueError):
        return {}


@contextmanager
def _tandas(config):
    """Las tandas abiertas, de a uno (entre procesos): lo que cambie en el diccionario queda escrito al salir."""
    ruta = Path(config.estado) / "barrido.json"
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta.with_name(".barrido.lock"), "w") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        tandas = _leer(ruta)
        antes = json.dumps(tandas, sort_keys=True)
        yield tandas
        if json.dumps(tandas, sort_keys=True) != antes:
            tmp = ruta.with_name(".barrido.json.tmp")
            tmp.write_text(json.dumps({"tandas": tandas}, ensure_ascii=False, indent=1), encoding="utf-8")
            os.replace(tmp, ruta)


def _viva(t: dict, ahora: datetime) -> bool:
    return str(t.get("vence") or "") > ahora.isoformat(timespec="seconds")


def apartar(config, id: str, archivos) -> bool:
    """Si esa tarea la tomó una tanda abierta: sus archivos quedan para el commit de la tanda, y True. False si no: quien la revisó
    los commitea, como cualquier acción."""
    if not (Path(config.estado) / "barrido.json").exists():
        return False
    with _tandas(config) as tandas:
        suya = next((t for t in tandas.values() if id in t["tareas"]), None)
        if suya is not None:
            suya["archivos"] = list(dict.fromkeys([*suya["archivos"], *map(str, archivos)]))
        return suya is not None


def _commitear(ctx, t: dict) -> int:
    """Un commit por repositorio con lo que cambiaron las revisiones de una tanda. Cuántos."""
    from telar import git
    from telar.campos import _subir_en
    from telar.servicios import tipos as st

    por_repo: dict[Path, list[Path]] = {}
    for archivo in map(Path, t["archivos"]):
        # uno que se mudó o se borró mientras tanto ya lo commiteó quien lo hizo, y nombrarlo haría fallar a los demás
        if archivo.is_file() and (repo := git.repositorio(archivo)) is not None:
            por_repo.setdefault(repo, []).append(archivo)
    for archivos in por_repo.values():
        n = sum(a.name != "README.md" for a in archivos)
        st.subir(archivos[0], f"tareas: barrido de {t['dueno']}, {n} revisada{'' if n == 1 else 's'}", mas=tuple(archivos[1:]),
                 local=not _subir_en(ctx.config, archivos[0]))
    return len(por_repo)


# ── de quién es cada una, y cuántas faltan ──

def _nombre(config, dueno: str) -> str:
    """Cómo se llama un dueño: el nombre del agente residente, si es uno, dicho por su nombre o por su carpeta."""
    from telar import agentes

    a = agentes.buscar(config, dueno) if dueno.strip() else None
    return a.nombre if a is not None else dueno.strip()


class _Dia:
    """Las tareas del barrido leídas una vez: las filas de las que cuentan hoy, y quién es cada dueño."""

    def __init__(self, ctx, ahora: datetime) -> None:
        from telar.servicios import tipos as st

        self.ctx, self.ahora, self.hoy = ctx, ahora, ahora.date().isoformat()
        self._nombres: dict[str, str] = {}
        tiene, leidas = st.quien_la_tiene(ctx), st.lista(ctx)
        self.fallas = [f"{k}: {v}" for k, v in leidas.fallas.items()]
        self.filas = []
        for t in leidas.tareas:
            suya, r = tiene(t) == "agente", t.revision
            hoy = st.revisada(t, self.hoy)
            # la que hoy terminó en una decisión ya la tiene la persona: sigue contando entre las revisadas de su agente
            if suya or (hoy and r.desenlace == "decision" and st.es_agente(ctx, t.dueno)):
                self.filas.append(self._fila(t, hoy))

    def nombre(self, dueno: str) -> str:
        """El dueño como se llama (`_nombre`), mirado una vez; el que no es un residente, como se leyó primero («norte» y «Norte»
        son el mismo)."""
        if dueno not in self._nombres:
            nombre = _nombre(self.ctx.config, dueno)
            self._nombres[dueno] = next((n for n in self._nombres.values() if n.lower() == nombre.lower()), nombre)
        return self._nombres[dueno]

    def _fila(self, t, revisada: bool) -> dict:
        from telar.mias import URGENTE

        return {"direccion": t.direccion, "id": t.id, "titulo": t.titulo, "dueno": self.nombre(t.dueno), "estado": t.estado,
                "prioridad": t.prioridad, "vence": t.vence, "desde": t.desde, "sobre": t.sobre, "creada": t.creada, "mundo": t.mundo,
                "revisada_hoy": revisada, "revision": t.revision.model_dump() if t.revision else None, "pregunta": t.pregunta,
                "por": "pregunta" if t.pregunta else "urgente" if t.prioridad <= URGENTE else
                       "vencida" if t.vence and t.vence < self.hoy else ""}

    def faltan(self, dueno: str) -> list[dict]:
        """Las suyas sin revisar hoy, en el orden en que se toman: las que tienen una pregunta en una nota, las urgentes y las
        vencidas, y las demás; en cada grupo, primero la que hace más que no se revisa (nunca, antes que todas)."""
        def lugar(f: dict) -> tuple:
            return ({"pregunta": 0, "": 2}.get(f["por"], 1), *_antiguedad(f))

        return sorted((f for f in self.filas if f["dueno"] == dueno and not f["revisada_hoy"]), key=lugar)


def _antiguedad(f: dict) -> tuple:
    """La que hace más que no se revisa, primero; entre las que nunca, la más vieja."""
    return ((f["revision"] or {}).get("cuando", ""), f["creada"], f["id"])


# ── los turnos y el cupo ──

def turnos(config, dueno: str, ahora: datetime) -> dict:
    """Los turnos que le quedan hoy a ese dueño después de `ahora`, según su periódico: `quedan`, `proximo` (el primero que viene,
    aunque sea mañana) y `periodico` (su nombre; "" si no hay ninguno que corra aquí). «Hoy» es el día de esta máquina."""
    from telar import periodicos

    nada = {"periodico": "", "quedan": 0, "proximo": "", "falla": ""}
    if not dueno or not periodicos.corren_aqui(config):
        return nada
    try:
        a = periodicos.completo(periodicos.leer(periodicos.ruta(getattr(config, "origen", None))), config)
        suyos = [p for p in a.procesos if p.activo and p.cuando and (m := MENSAJE.fullmatch(p.mensaje.strip()))
                 and _nombre(config, m.group(1)).lower() == dueno.lower()]
        horas: set[datetime] = set()
        for p in suyos:
            t = ahora.astimezone()
            for _ in range(TOPE_TURNOS):
                if (t := periodicos.proxima(p, a.zona, t)) is None:
                    break
                horas.add(t.astimezone().replace(tzinfo=None))
                if t.astimezone().date() > ahora.date():
                    break
    except periodicos.ErrorDePeriodicos as e:
        return {**nada, "falla": str(e)}
    return {"periodico": ", ".join(p.nombre for p in suyos), "quedan": sum(h.date() == ahora.date() for h in horas),
            "proximo": min(horas).isoformat(timespec="minutes") if horas else "", "falla": ""}


def cupo(faltan: int, turnos: int) -> int:
    """Cuántas toma una tanda para que al último turno del día estén todas: lo que falta entre los turnos que quedan (contando este),
    ni tan pocas que no valga abrir un hilo ni más de las que se revisan bien."""
    return min(faltan, max(MINIMO, min(MAXIMO, math.ceil(faltan / max(1, turnos)))))


# ── en la máquina donde viven ──

def panel_aqui(ctx, ahora: datetime | None = None) -> dict:
    ahora = ahora or datetime.now()
    dia = _Dia(ctx, ahora)
    with _tandas(ctx.config) as tandas:
        reservadas = {id for t in tandas.values() if _viva(t, ahora) for id in t["tareas"]}
    duenos = []
    for nombre in sorted({f["dueno"] for f in dia.filas}, key=lambda x: (not x, x.lower())):
        suyas = [f for f in dia.filas if f["dueno"] == nombre]
        hechas = [f["revision"]["desenlace"] for f in suyas if f["revisada_hoy"]]
        duenos.append({"dueno": nombre, "tareas": len(suyas), "revisadas": len(hechas), "faltan": len(suyas) - len(hechas),
                       "avanzaron": hechas.count("avanzo"), "nada": hechas.count("nada"), "decisiones": hechas.count("decision"),
                       "preguntan": sum(bool(f["pregunta"]) for f in suyas if not f["revisada_hoy"]),
                       "en_curso": sum(f["id"] in reservadas for f in suyas if not f["revisada_hoy"]),
                       "turnos": turnos(ctx.config, nombre, ahora)})
    return {"hoy": dia.hoy, "ahora": ahora.isoformat(timespec="minutes"), "duenos": duenos,
            "tareas": [{**f, "en_curso": f["id"] in reservadas} for f in sorted(dia.filas, key=_antiguedad)], "fallas": dia.fallas}


def tanda_aqui(ctx, dueno: str, ahora: datetime | None = None) -> dict:
    ahora = ahora or datetime.now()
    if not dueno.strip():
        raise ErrorDeServicio("¿la tanda de quién? telar barrido tanda --dueno <agente>", 422)
    dia = _Dia(ctx, ahora)
    nombre, avisos = dia.nombre(dueno), list(dia.fallas)
    with _tandas(ctx.config) as tandas:
        # las que nadie cerró: sus revisiones están escritas, y falta su commit
        vencidas = [tandas.pop(k) for k in [k for k, t in tandas.items() if not _viva(t, ahora)]]
        reservadas = {id for t in tandas.values() for id in t["tareas"]}
        faltan = [f for f in dia.faltan(nombre) if f["id"] not in reservadas]
        t = turnos(ctx.config, nombre, ahora)
        suyas = faltan[:cupo(len(faltan), t["quedan"] + 1)]
        clave = f"b-{secrets.token_hex(3)}" if suyas else ""
        vence = (ahora + VENCE).isoformat(timespec="seconds")
        if suyas:
            tandas[clave] = {"dueno": nombre, "vence": vence, "tareas": [f["id"] for f in suyas], "archivos": []}
    for v in vencidas:
        _commitear(ctx, v)
        avisos.append(f"la tanda anterior de {v['dueno']} venció sin cerrarse: se commiteó lo que alcanzó a revisar")
    if t["falla"]:
        avisos.append(f"no pude leer los periódicos, y se toma como el último turno del día: {t['falla']}")
    elif not t["periodico"]:
        avisos.append(f"ningún periódico de esta máquina manda «/barrido {nombre}»: se toma como el último turno del día")
    if len(faltan) > MAXIMO * (t["quedan"] + 1):
        avisos.append(f"hoy no se alcanzan todas: faltan {len(faltan)}, y quedan {t['quedan'] + 1} turnos de a {MAXIMO} a lo más")
    return {"tanda": clave, "dueno": nombre, "vence": vence if suyas else "", "tareas": suyas, "faltan": len(faltan),
            "quedan": len(faltan) - len(suyas), "turnos": t, "avisos": avisos}


def cerrar_aqui(ctx, clave: str, ahora: datetime | None = None) -> dict:
    from telar.servicios import tipos as st

    ahora = ahora or datetime.now()
    with _tandas(ctx.config) as tandas:
        t = tandas.pop(clave.strip(), None)
        otras = ", ".join(tandas)
    if t is None:
        raise ErrorDeServicio(f"no hay una tanda abierta «{clave.strip()}»: ya se cerró, o venció y la recogió otra"
                              + (f". Abiertas: {otras}" if otras else ""), 404)
    commits = _commitear(ctx, t)
    # una cerrada o que ya no está no quedó sin desenlace
    hoy, abiertas = ahora.date().isoformat(), {x.id: x for x in st.lista(ctx).tareas}
    sin = [abiertas[id] for id in t["tareas"] if id in abiertas and not st.revisada(abiertas[id], hoy)]
    return {"tanda": clave.strip(), "dueno": t["dueno"], "tareas": len(t["tareas"]), "revisadas": len(t["tareas"]) - len(sin),
            "sin_desenlace": [{"direccion": x.direccion, "titulo": x.titulo} for x in sin], "commits": commits}


# ── desde cualquiera ──

def _en(ctx) -> str:
    """La máquina donde viven las tareas, si es otra; "" si es esta."""
    from telar.servicios import tipos as st

    d = st._declarado(ctx)
    return st._alla(ctx, d) if d is not None else ""


def _donde_viven(ctx, verbo: str, id: str, aqui, *, espera: float | None = None):
    from telar.servicios import tipos as st

    return st._pedir_alla(ctx, en, ["barrido", verbo, *([id] if id else [])], espera=espera) if (en := _en(ctx)) else aqui()


def panel(ctx, *, espera: float | None = None) -> dict:
    """Las revisiones de hoy, por dueño, y sus tareas, desde la que hace más que no se revisa. `espera`: cuánto, si se le piden a
    otra máquina."""
    return _donde_viven(ctx, "lista", "", lambda: panel_aqui(ctx), espera=espera)


def cobertura(ctx, *, espera: float | None = None) -> dict:
    """Cuántas de sus tareas revisó hoy cada dueño, en este momento: `hoy`, `duenos` (`dueno`, `revisadas`, `tareas`) y, si algo no
    se pudo leer, `fallas`. Es la cuenta de `panel`, sin las tareas."""
    p = panel(ctx, espera=espera)
    return {"hoy": p["hoy"], "duenos": [{k: d[k] for k in ("dueno", "revisadas", "tareas")} for d in p["duenos"]],
            **({"fallas": p["fallas"]} if p["fallas"] else {})}


def tanda(ctx, dueno: str) -> dict:
    """La próxima tanda de ese dueño, reservada."""
    return _donde_viven(ctx, "tanda", dueno.strip(), lambda: tanda_aqui(ctx, dueno))


def cerrar(ctx, clave: str) -> dict:
    """Cierra una tanda: commitea sus revisiones, y suelta las que quedaron sin un desenlace."""
    return _donde_viven(ctx, "cerrar", clave.strip(), lambda: cerrar_aqui(ctx, clave))
