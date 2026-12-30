"""La bandeja: qué hilos esperan a la persona, cuáles trabajan y cuáles están quietos. Lo que la barra deja a la vista.

    de_uno(hilo)                 {"estado": "espera", "por": ["respuesta"]}, de un hilo como lo da `telar hilos --json`
    poner(ctx, hilos)            le suma `bandeja` a cada uno de la lista de aquí
    poner_en_fotos(ctx, fotos)   y a los de las otras máquinas
    mirar(config, tel)           el paso del nodo: quién tiene algo escrito sin mandar en su ventana

La lista de hilos de la barra es una bandeja y no un directorio (docs/principios.md, «Lo que se ve»): deja a la vista lo
que espera a la persona, lo que trabaja y lo que tuvo actividad hace poco, y pliega los quietos detrás de un contador. Qué
es cada cosa se decide aquí, una vez, para que la página, `telar hilos --json` y la foto de cada máquina digan lo mismo. No
hay otra fuente: se junta lo que telar ya sabe de cada hilo.

**Espera** (`espera`), y por qué (`por`, uno o varios):

    respuesta   terminó y la persona no lo ha visto (`sin_ver`). Uno efímero no: se cierra solo, y nadie tiene que leerlo
    permiso, pregunta, confiar, espera
                su agente se detuvo a pedirle algo (la atención `espera`; `espera`, si no se sabe qué)
    decision    planteó una decisión que sigue abierta, y la persona no la dejó para después. Van con ella, en
                `decisiones`, lo poco que la fila y la barra de la derecha dicen de cada una: [{direccion, titulo, sobre,
                vence}], de la que vence antes a la que no vence (hasta `MAX_DECISIONES`)
    escrito     hay algo escrito y sin mandar en su ventana

**Trabaja** (`trabaja`): corre algo y no espera nada. **Quieto** (`quieto`): lo demás, también el que duerme sin nada
pendiente.

**Hasta cuándo sigue a la vista** (`hasta`, una hora con su zona): un hilo con el que se está trabajando no está quieto
porque su agente haya terminado. Se pliega cuando pasan `[hilos] quieto_tras` (30 min de fábrica; 0 es plegarlo al tiro)
desde lo último que pasó en él: el último prompt que se le mandó (`actividad`) o el último cambio de la atención de su
agente (`atencion_desde`). Mirarlo no cuenta. Va mientras no haya pasado, en uno `quieto` y en uno que espera (la página
sabe antes que telar que una respuesta se vio, y entonces es lo que rige); el `estado` no cambia. Es una hora y no un sí o
un no para que quien la lee lo pliegue a su hora sin volver a preguntar. La pone la máquina del hilo, con su ajuste.

El de una máquina fuera de línea no espera ni trabaja: su atención es la de antes de irse. Una decisión suya sí vale: se
contesta igual, y le llega cuando vuelva. Su `hasta` también: es una hora, y se cumple igual.
"""

from __future__ import annotations

import re
import time
from datetime import date, datetime, timedelta

ESPERA, TRABAJA, QUIETO = "espera", "trabaja", "quieto"
ESTADOS = (ESPERA, TRABAJA, QUIETO)
#: por qué espera, en el orden en que se dicen
POR = ("permiso", "pregunta", "confiar", "espera", "decision", "respuesta", "escrito")
#: lo que de un hilo de otra máquina solo sabe ella
DE_ALLA = ("decision", "escrito")

#: cuántas decisiones de un hilo viajan con su `bandeja`
MAX_DECISIONES = 12
#: lo que viaja de cada una
CAMPOS_DECISION = ("direccion", "titulo", "sobre", "vence")

#: las decisiones se leen de sus archivos, y la página pregunta cada pocos segundos: valen esto (segundos), o hasta que
#: telar escriba una
_VALE = 20.0
_LEIDAS: dict[str, tuple[float, object, list]] = {}


# ── decidir ──────────────────────────────────────────────────────────────────

def de_uno(h: dict, ademas=(), decisiones=(), *, tras: float = 0.0, ahora: datetime | None = None) -> dict:
    """Dónde va un hilo y por qué. `h`: como lo dan `telar hilos --json` o la foto de su máquina; `ademas`: lo que no
    está en él (`decision`, `escrito`); `decisiones`: las que planteó (`resumen`), que van si espera por eso; `tras`: los
    segundos sin actividad tras los que se pliega (`[hilos] quieto_tras`)."""
    por = {x for x in ademas if x in POR}
    fuera = h.get("alcanzable") is False
    atencion, vivo = h.get("atencion"), bool(h.get("vivo"))
    if fuera:
        por &= {"decision"}
    else:
        if atencion == "espera" and vivo:
            clase = str((h.get("espera") or {}).get("clase") or "")
            por.add(clase if clase in ("permiso", "pregunta", "confiar") else "espera")
        if h.get("sin_ver") is True and not h.get("efimero"):
            por.add("respuesta")
    if h.get("archivado"):
        por.clear()
    if por:
        estado = ESPERA
    elif not fuera and vivo and not h.get("dormido") and (atencion == "trabajando" or h.get("operando")):
        estado = TRABAJA
    else:
        estado = QUIETO
    b = _con_decisiones({"estado": estado, "por": [x for x in POR if x in por]}, decisiones)
    return b if h.get("archivado") else _con_hasta(b, _hasta(h, tras, ahora), ahora=ahora)


def _hora(x) -> datetime | None:
    """Una hora ISO, con su zona (sin decirla, la de esta máquina); None si no se entiende."""
    try:
        return datetime.fromisoformat(x).astimezone() if isinstance(x, str) and x else None
    except (ValueError, OverflowError, OSError):
        return None


def _hasta(h: dict, tras: float, ahora: datetime | None = None) -> str:
    """Hasta cuándo sigue a la vista por lo último que pasó en él; "" si no se sabe o `tras` es 0. Una hora que todavía no
    llega no cuenta: la anotó otra máquina, sin su zona, y la suya la dice su foto."""
    if tras <= 0:
        return ""
    tope = (ahora or datetime.now()).astimezone() + timedelta(minutes=1)
    cuando = [t for t in (_hora(h.get("actividad")), _hora(h.get("atencion_desde"))) if t and t <= tope]
    return (max(cuando) + timedelta(seconds=tras)).isoformat(timespec="seconds") if cuando else ""


def _con_hasta(b: dict, *hastas, ahora: datetime | None = None) -> dict:
    """La bandeja con el `hasta` más tardío de esos, si no ha pasado; uno que trabaja no lo lleva: está a la vista por eso."""
    horas = [t for t in map(_hora, hastas) if t and t > (ahora or datetime.now()).astimezone()]
    b.pop("hasta", None)
    if horas and b["estado"] != TRABAJA:
        b["hasta"] = max(horas).isoformat(timespec="seconds")
    return b


def _con_decisiones(b: dict, decisiones) -> dict:
    """La bandeja con sus decisiones, si espera por una y se saben; sin ellas (un telar de antes), solo `por`."""
    if "decision" in b["por"] and decisiones:
        b["decisiones"] = ordenar(decisiones)
    return b


def ordenar(decisiones) -> list[dict]:
    """Sin repetir (por su dirección), de la que vence antes a la que no vence, hasta `MAX_DECISIONES`."""
    unicas = {d["direccion"]: d for d in decisiones}
    return sorted(unicas.values(), key=lambda d: (not d["vence"], d["vence"], d["titulo"]))[:MAX_DECISIONES]


def limpia(d) -> dict | None:
    """Una `bandeja` como llega por la red; None si no se entiende. Sus `decisiones`, solo las que se leen bien."""
    if not isinstance(d, dict) or d.get("estado") not in ESTADOS or not isinstance(d.get("por"), list):
        return None
    por = [x for x in POR if x in d["por"]]
    if bool(por) != (d["estado"] == ESPERA):
        return None
    return _con_hasta(_con_decisiones({"estado": d["estado"], "por": por}, limpias(d.get("decisiones"))), d.get("hasta"))


def limpias(lista) -> list[dict]:
    """Las decisiones de una bandeja que llegó por la red: las que traen dirección y título, en texto y cortas."""
    if not isinstance(lista, list):
        return []
    salida = []
    for d in lista[:MAX_DECISIONES]:
        if isinstance(d, dict) and all(isinstance(d.get(k, ""), str) for k in CAMPOS_DECISION) and d.get("direccion") and d.get("titulo"):
            salida.append({k: d.get(k, "")[:300] for k in CAMPOS_DECISION})
    return salida


# ── lo que no está en el hilo ────────────────────────────────────────────────

def _abiertas(ctx) -> list:
    """Las decisiones que esperan a la persona, sin las que dejó para después."""
    from telar import cambios, despues
    from telar.decisiones import acciones, repos, vista

    clave, hasta = str(ctx.config.raiz), cambios.ultimo(ctx.config, acciones.COLECCION)
    cuando, de, leidas = _LEIDAS.get(clave, (0.0, None, []))
    if de != hasta or time.monotonic() - cuando > _VALE:
        leidas = [x for x in vista.todas(ctx.config) if x.p.estado == "abierta"]
        _LEIDAS[clave] = (time.monotonic(), hasta, leidas)
    if not leidas:
        return []
    hoy, yo, luego = date.today(), repos.yo(ctx.config), despues.leer_local(ctx.config)
    return [x for x in leidas if vista.se_contesta(x, hoy) and vista.la_contesta(x, yo)
            and despues.llave(x.direccion, x.p.version) not in luego]


def resumen(x) -> dict:
    """Lo que viaja de una decisión con la bandeja de su hilo: su dirección, su título, de qué trata (`sobre`, una dirección
    que se abre; "" si no dice) y cuándo vence (ISO; "" si no vence)."""
    from telar.decisiones import archivo as A
    from telar.decisiones import vista

    return {"direccion": x.direccion, "titulo": x.p.campos.get("asunto") or x.p.ruta.stem, "sobre": vista.sobre(x),
            "vence": A.vence_iso(x.p.campos.get("vence", "")) or ""}


def decisiones(ctx) -> dict[str, list[dict]]:
    """hilo → las decisiones que planteó y siguen esperando (`resumen`); las de un agente residente, en su hilo de
    siempre."""
    from telar import agentes
    from telar.decisiones import vista

    salida: dict[str, list[dict]] = {}
    de_agente: dict[str, list[dict]] = {}
    for x in _abiertas(ctx):
        de = x.p.campos.get("de", "").strip()
        a = vista.destino(de)
        if de.startswith("agente:"):
            de_agente.setdefault(a.partition("@")[0], []).append(resumen(x))
        elif a:
            salida.setdefault(_nombre(a), []).append(resumen(x))
    if de_agente:
        for a in agentes.descubrir(ctx.config):
            if a.clave in de_agente:
                salida.setdefault(a.nombre, []).extend(de_agente[a.clave])
    return {h: ordenar(xs) for h, xs in salida.items()}


def con_decision(ctx) -> set[str]:
    """Los hilos que plantearon una decisión que sigue esperando; la de un agente residente, en su hilo de siempre."""
    return set(decisiones(ctx))


def _nombre(de: str) -> str:
    """El nombre de un hilo, de `hilo:Un%20hilo@maquina` o de su nombre a secas."""
    from urllib.parse import unquote

    if not de.startswith("hilo:"):
        return de
    return unquote(de[len("hilo:"):].partition("@")[0])


def con_escrito(est) -> set[str]:
    """Los hilos de aquí con algo escrito y sin mandar, según la última vuelta del nodo (`mirar`). Si después se le
    pidió algo a su agente, eso ya salió."""
    pedido = est.actividades()
    return {h for h, desde in est.escritos().items() if h not in pedido or pedido[h] <= desde}


class Ademas(dict):
    """hilo → lo que espera de la persona y no está en su fila (`de_mas`), y en `decisiones` las que planteó cada uno.
    `tras`: el `[hilos] quieto_tras` de esta máquina."""

    decisiones: dict[str, list[dict]]
    tras: float = 0.0


def de_mas(ctx, est=None) -> Ademas:
    """hilo → lo que espera de la persona y no está en su fila: `decision` y, con el estado de aquí, `escrito`. Las
    decisiones de cada uno, en `.decisiones`."""
    try:
        decision = decisiones(ctx)
    except Exception:  # noqa: BLE001 - unas decisiones que no se leen no dejan sin lista
        decision = {}
    escrito = con_escrito(est) if est is not None else set()
    salida = Ademas({h: {*(("decision",) if h in decision else ()), *(("escrito",) if h in escrito else ())}
                     for h in {*decision} | escrito})
    salida.decisiones = decision
    salida.tras = ctx.config.hilos.quieto_tras
    return salida


def suyas(ademas, hilo: str) -> list[dict]:
    """Las decisiones de un hilo en lo que dio `de_mas` (un dict a secas, de una prueba o de antes, no las trae)."""
    return list((getattr(ademas, "decisiones", None) or {}).get(hilo, ()))


# ── en las listas ────────────────────────────────────────────────────────────

def poner(ctx, hilos: list[dict], est) -> None:
    """`bandeja` en cada hilo de la lista de esta máquina. De la ventana de aquí de uno que vive en otra, lo escrito y
    lo que planteó los dice también la foto de allá, y hasta cuándo sigue a la vista."""
    aqui, alla = de_mas(ctx, est), _de_las_fotos(ctx, hilos)
    for h in hilos:
        n = str(h.get("nombre"))
        de_alla = alla.get(n) or {}
        b = de_uno(h, {*aqui.get(n, ()), *de_alla.get("por", ())},
                   [*suyas(aqui, n), *limpias(de_alla.get("decisiones"))], tras=aqui.tras)
        h["bandeja"] = _con_hasta(b, b.get("hasta"), de_alla.get("hasta")) if de_alla else b


def _de_las_fotos(ctx, hilos: list[dict]) -> dict[str, dict]:
    """hilo → lo que su foto dice de él y solo se sabe allá: `por` (lo de `DE_ALLA`), sus `decisiones` y su `hasta`."""
    de_otra = {str(h["nombre"]): h["remoto"] for h in hilos if h.get("remoto") and h["remoto"] != "?"}
    if not de_otra:
        return {}
    from telar import espejo

    return {h["nombre"]: {"por": [x for x in (h.get("bandeja") or {}).get("por", ()) if x in DE_ALLA],
                          "decisiones": (h.get("bandeja") or {}).get("decisiones") or [],
                          "hasta": (h.get("bandeja") or {}).get("hasta")}
            for f in espejo.leer_todos(ctx.config) for h in f.get("hilos") or ()
            if isinstance(h, dict) and de_otra.get(h.get("nombre")) == f.get("nombre")}


def poner_en_fotos(ctx, fotos: list[dict], fuera: set[str]) -> None:
    """`bandeja` en cada hilo de las fotos de las otras máquinas: la que mandó la suya, más las decisiones que se saben
    aquí. Se calcula con lo demás de su fila si no la mandó (un telar de antes) o si está fuera de línea (`fuera`).
    Hasta cuándo sigue a la vista lo dice solo la suya: sus horas van sin zona, y el ajuste es el de allá."""
    aqui = de_mas(ctx)
    for f in fotos:
        ida = f.get("nombre") in fuera
        f["hilos"] = [dict(h) for h in f.get("hilos") or () if isinstance(h, dict)]
        for h in f["hilos"]:
            suya = h.get("bandeja") or {"estado": "", "por": []}
            nombre = h.get("nombre")
            por = {*suya["por"], *aqui.get(nombre, ())}
            dec = [*limpias(suya.get("decisiones")), *suyas(aqui, nombre)]
            if ida or not suya["estado"]:
                b = de_uno({**h, **({"alcanzable": False} if ida else {})}, por & set(DE_ALLA), dec)
            elif por:
                b = _con_decisiones({"estado": ESPERA, "por": [x for x in POR if x in por]}, dec)
            else:
                b = dict(suya)
            h["bandeja"] = _con_hasta(b, suya.get("hasta"))


# ── lo escrito sin mandar: el paso del nodo ──────────────────────────────────

def _escrito(texto: str | None, dormido: bool) -> bool:
    """Si en esa pantalla hay algo escrito y sin mandar: en la caja del agente o, si duerme, tras lo que dice el programa
    que lo espera. Una pantalla que no se reconoce no tiene nada."""
    from telar import archivar, dormir

    if not texto:
        return False
    if not dormido:
        return bool(dormir.leer_pantalla(texto)["escrito"])
    junto = re.sub(r"\s", "", "".join(dormir._plano(x) for x in texto.splitlines()))
    fin = max((i + len(x) for x in archivar.ESPERANDO if (i := junto.rfind(x)) >= 0), default=-1)
    return 0 <= fin < len(junto)


def mirar(config, tel, ahora: datetime | None = None) -> list[str]:
    """Anota qué hilos de aquí tienen algo escrito y sin mandar en su ventana (`escritos.json`: hilo → desde cuándo), y
    olvida los que ya no. Devuelve los que cambiaron. Una pantalla que no se pudo leer deja lo anotado como está."""
    from telar import dormir

    est, mux = getattr(tel, "estado", None), getattr(tel, "mux", None)
    if est is None or mux is None or getattr(tel, "ciego", ""):
        return []
    try:
        panes = [p for p in mux.panes() if not getattr(p, "flotante", False) and not getattr(p, "terminado", False)]
    except Exception:  # noqa: BLE001 - sin paneles que mirar no se sabe nada nuevo
        return []
    por_tab: dict[str, list] = {}
    for p in panes:
        por_tab.setdefault(str(p.tab), []).append(p)
    antes, pedido, dormidos = est.escritos(), est.actividades(), est.dormidos()
    ahora = (ahora or datetime.now()).replace(microsecond=0)
    hay: dict[str, datetime] = {}
    for h in tel.hilos:
        if h.remoto or not tel.vivo(h):
            continue
        for p in por_tab.get(str(h.id), []):
            try:
                texto = dormir._capturar(mux, str(p.id))
            except Exception:  # noqa: BLE001 - un panel que no se deja leer
                if h.nombre in antes:
                    hay[h.nombre] = antes[h.nombre]
                continue
            if _escrito(texto, h.nombre in dormidos):
                desde = antes.get(h.nombre)
                # si entre medio se le pidió algo, lo de antes ya salió y esto es otra cosa
                hay[h.nombre] = desde if desde and not (h.nombre in pedido and pedido[h.nombre] > desde) else ahora
                break
    if hay == antes:
        return []
    est.anotar_escritos(hay)
    return sorted({*hay} ^ {*antes})
