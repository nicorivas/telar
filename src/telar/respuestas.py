"""Los comentarios de la persona sobre las respuestas de un agente: los marca en la lectura de un hilo (⌥L) como marca un
documento, y le llegan al agente con su próximo mensaje, sin que telar teclee nada.

**Qué es una respuesta.** La de la lectura: en un turno (lo que escribió la persona y lo que hizo el agente hasta el
mensaje siguiente), lo que el agente escribió después de su último llamado a una herramienta, sus textos unidos por una
línea en blanco (si todavía no escribió nada después, lo último que dijo). La página dibuja eso mismo
(web/lectura.ts) y aquí se ancla contra eso mismo.

**Su identidad.** Cada mensaje de la conversación trae `id` (telar.conversacion.con_ids: el uuid de su registro en
Claude Code; con el mod, que no lo guarda, uno sacado de su texto). La de una respuesta es el `id` de su primer mensaje,
y además su **huella**: el hash de sus primeros caracteres, que es la misma se lea del registro o del mod. Un comentario
guarda las dos, más el comienzo de la respuesta y de lo que se le preguntó. Al leerlo se lo reubica (`hallar`): por el
id, por la huella y, si las dos fallan (la respuesta se siguió escribiendo), por su cita, buscada en cada respuesta con
la certeza de telar.anclaje (exacto, contexto o normalizado). Como un comentario de un archivo, el ancla es la cita, no
la posición.

**Dónde se guardan.** En la máquina del hilo (donde corre su gancho), fuera del repositorio, en `<datos>/respuestas/`
(`$XDG_DATA_HOME/telar/respuestas`, o `~/.local/share/telar/respuestas`): un archivo por conversación,
`.<conversación>.marginalia.json`, en el formato de los comentarios de un archivo (telar.comentarios: sus hilos, su
ancla, sus comentarios), más lo que dice de qué hilo es (`hilo`) y, en cada hilo, de qué respuesta (`respuesta`) y si
se entregó (`entregado`). No en el estado (`~/.local/state/telar`), que es derivado y se puede borrar sin perder nada:
un comentario sin entregar es de la persona, y lo que escribió no se deriva de nada. Lo entregado de una conversación
ya está en ella: el archivo se borra a los `VIDA` días de su último cambio si no le queda nada por entregar.

**Entregarlos** (`entregar`, desde el gancho `UserPromptSubmit`, telar.casilla.para_gancho): con un mensaje de la
persona (`de_la_persona`: no el «↯» de la casilla ni lo que teclea telar, como el aviso de un relevo), los que no se
entregaron, de cualquier conversación del hilo, van como contexto de ese mensaje (`como_texto`). Como un mensaje de la
casilla, quedan **en camino** hasta que la conversación muestre su cabecera (`revisar`, con telar.casilla.visto): si
Claude Code mata al gancho, vuelven a esperar y salen con el mensaje siguiente, marcados «otra vez». Entregado, un
comentario queda resuelto, con la fecha, y no se manda de nuevo. Nunca con `Stop`: un comentario espera a la persona.

**Una conversación que se limpió** (/relevo, /clear): sus comentarios siguen siendo del hilo (el archivo dice cuál) y
los que no se entregaron van con el próximo mensaje de la conversación nueva, que no tiene esa respuesta: por eso cada
uno lleva su cita con lo que la rodeaba. Una compactación no cambia la conversación: siguen en su lugar.

Lo usan la API (telar.servicios.respuestas: `GET|POST /hilos/comentarios`), el gancho de la casilla y
`telar hilo comentarios`.
"""

from __future__ import annotations

import contextlib
import hashlib
import json
import os
import re
import time
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from telar import anclaje

#: el sufijo de los archivos de comentarios (el de telar.comentarios, que no se importa aquí: el gancho corre en cada
#: mensaje y ese módulo trae lo que no necesita si no hay comentarios)
SUFIJO = ".marginalia.json"


def _mc():
    """telar.comentarios, al usarlo (lee, escribe y ubica en el formato de los comentarios de un archivo)."""
    from telar import comentarios

    return comentarios

#: cuánto del comienzo de una respuesta hace su huella
HUELLA = 300
#: cuánto se guarda del comienzo de la respuesta y de lo que se le preguntó, para decir cuál es
INICIO = 120
#: cuántos días se guarda una conversación con todo entregado, desde su último cambio
VIDA = 30
#: las certezas con que la cita reubica un comentario en otra respuesta (las demás son apuestas)
CIERTAS = ("exacto", "contexto", "normalizado")
#: lo que telar teclea en una conversación (no es la persona): el «↯» de la casilla y los avisos de telar
DE_TELAR = ("↯", "[telar]")
#: las órdenes de Claude Code que no son un mensaje (limpiar, compactar) y el /relevo, que limpia
NO_SON_MENSAJE = re.compile(r"^/(?:relevo|clear|compact)(?:\s|$)")
#: la cabecera de una entrega: con su id, la conversación muestra que entró (telar.casilla.visto la busca)
CABECERA = "[comentarios de tu persona sobre tus respuestas, {cuando}, id {id}{otra_vez}]"
SID = re.compile(r"^[A-Za-z0-9-]{8,64}$")
#: cuánto de lo que rodea la cita guarda la página (`antes` y `despues`, web/comentarios.ts)
CONTEXTO = 48


class ErrorDeRespuestas(Exception):
    """Lo que no se puede hacer, con su código HTTP (404: no hay esa respuesta o ese comentario; 409: ya se entregó, o
    lo seleccionado no está; 422: el pedido no sirve)."""

    def __init__(self, mensaje: str, codigo: int = 422):
        super().__init__(mensaje)
        self.codigo = codigo


# ── las respuestas de una conversación ─────────────────────────────────────────────────────────────────────────────


@dataclass
class Respuesta:
    """Una respuesta del agente: su id (el de su primer mensaje), su huella, su texto, lo que le preguntaron, su hora
    (si se sabe) y su número en la conversación (desde 1)."""

    id: str
    huella: str
    texto: str
    pregunta: str = ""
    hora: str = ""
    numero: int = 0


def huella(texto: str) -> str:
    """El hash del comienzo de una respuesta, con los blancos colapsados: la reconoce se lea de donde se lea."""
    return hashlib.sha1(" ".join(texto.split())[:HUELLA].encode()).hexdigest()[:16]


def recorte(texto: str, n: int = INICIO) -> str:
    plano = " ".join((texto or "").split())
    return plano if len(plano) <= n else plano[: n - 1].rstrip() + "…"


def respuestas(mensajes: list[dict]) -> list[Respuesta]:
    """Las respuestas de una conversación, en orden, como las lee la página (web/lectura.ts): por cada turno con algo
    del agente, lo que escribió después de su último llamado a una herramienta (o lo último que dijo)."""
    from telar.historia import finales, turnos

    salida: list[Respuesta] = []
    for t in turnos(mensajes):
        final = [t[i] for i in finales(t)]
        if not final:
            continue
        texto = "\n\n".join(str(m["texto"]) for m in final)
        # lo que preguntó la persona: no un aviso del arnés que entró como suyo (`arnes`, telar.agente.claude_code)
        pregunta = "\n\n".join(str(m.get("texto") or "") for m in t
                                if m.get("quien") == "usuario" and not m.get("arnes")).strip()
        salida.append(Respuesta(id=str(final[0].get("id") or ""), huella=huella(texto), texto=texto, pregunta=pregunta,
                                hora=str(final[0].get("hora") or ""), numero=len(salida) + 1))
    return salida


def hallar(crudo: dict, candidatas: list[Respuesta]) -> Respuesta | None:
    """La respuesta de hoy de un comentario: la de su id, la de su huella o, si las dos cambiaron, aquella donde su cita
    está con certeza (entre varias, la que empieza como la que se comentó; si no, la última). None si no está."""
    r = crudo.get("respuesta") if isinstance(crudo.get("respuesta"), dict) else {}
    if r.get("id"):
        for x in candidatas:
            if x.id == r["id"]:
                return x
    if r.get("huella"):
        for x in candidatas:
            if x.huella == r["huella"]:
                return x
    con_cita = []
    for x in candidatas:
        res = anclaje.resolver(x.texto, _mc().ancla_de(x.texto, crudo.get("ancla")))
        if res is not None and res.metodo in CIERTAS:
            con_cita.append(x)
    if not con_cita:
        return None
    inicio = " ".join(str(r.get("inicio") or "").rstrip("…").split())[:60]
    parecidas = [x for x in con_cita if inicio and " ".join(x.texto.split()).startswith(inicio)]
    return (parecidas or con_cita)[-1]


# ── dónde se guardan ───────────────────────────────────────────────────────────────────────────────────────────────


def carpeta() -> Path:
    """`$XDG_DATA_HOME/telar/respuestas` (o `~/.local/share/telar/respuestas`): lo de la persona, no lo derivado."""
    base = os.environ.get("XDG_DATA_HOME")
    return (Path(base) if base else Path.home() / ".local" / "share") / "telar" / "respuestas"


def _documento(sid: str) -> Path:
    """El «documento» de una conversación: no existe; su archivo de comentarios es `.<sid>.marginalia.json` a su lado
    (telar.comentarios.lateral), y así se lee, se escribe y se turna como el de cualquier archivo."""
    if not SID.match(sid or ""):
        raise ErrorDeRespuestas("ese no es un id de conversación", 422)
    return carpeta() / sid


def archivo(sid: str) -> Path:
    """`<carpeta>/.<sid>.marginalia.json` (telar.comentarios.lateral del documento de la conversación)."""
    return _documento(sid).parent / f".{sid}{SUFIJO}"


def _leer(sid: str, hilo: str = "") -> dict:
    try:
        datos = _mc().leer(_documento(sid))
    except _mc().ErrorDeComentarios as e:
        raise ErrorDeRespuestas(str(e), e.codigo) from e
    datos["archivo"] = sid
    datos.setdefault("conversacion", sid)
    if hilo:
        datos["hilo"] = hilo
    return datos


def _escribir(sid: str, datos: dict) -> None:
    carpeta().mkdir(parents=True, exist_ok=True)
    _mc().escribir(_documento(sid), datos)


def conversaciones(hilo: str, sesiones=()) -> list[str]:
    """Las conversaciones con comentarios de un hilo: las que su archivo dice que son de él, y las suyas (`sesiones`)
    que tengan, de la más vieja a la más nueva (por el último cambio de su archivo)."""
    d = carpeta()
    if not d.is_dir():
        return []
    halladas: list[tuple[float, str]] = []
    for f in d.glob(f".*{SUFIJO}"):
        sid = f.name[1:-len(SUFIJO)]
        if not SID.match(sid):
            continue
        try:
            datos = json.loads(f.read_text(encoding="utf-8"))
            mtime = f.stat().st_mtime
        except (OSError, ValueError):
            continue
        if not isinstance(datos, dict):
            continue
        if datos.get("hilo") == hilo or sid in sesiones:
            halladas.append((mtime, sid))
    return [sid for _, sid in sorted(halladas)]


def mudar(hilo_viejo: str, hilo_nuevo: str) -> int:
    """Un hilo que se renombró: sus conversaciones comentadas dicen el nombre nuevo. Devuelve cuántas."""
    n = 0
    for sid in conversaciones(hilo_viejo):
        with _mc()._turno(_documento(sid)):
            datos = _leer(sid)
            if datos.get("hilo") == hilo_viejo:
                datos["hilo"] = hilo_nuevo
                _escribir(sid, datos)
                n += 1
    return n


def _podar(sid: str, datos: dict) -> bool:
    """Una conversación sin nada por entregar y sin cambios en `VIDA` días se borra (lo entregado está en ella)."""
    if any(_pendiente(h) or _en_camino(h) for h in datos.get("hilos") or [] if isinstance(h, dict)):
        return False
    try:
        viejo = time.time() - archivo(sid).stat().st_mtime > VIDA * 86400
    except OSError:
        return False
    if viejo:
        with contextlib.suppress(OSError):
            archivo(sid).unlink()
    return viejo


# ── leerlos ────────────────────────────────────────────────────────────────────────────────────────────────────────


def _en_camino(h: dict) -> bool:
    e = h.get("entrega")
    return isinstance(e, dict) and bool(e.get("id"))


def _pendiente(h: dict) -> bool:
    """Sin entregar ni en camino."""
    return h.get("estado", "abierto") == "abierto" and not h.get("entregado") and not _en_camino(h)


def _id_publico(sid: str, hid: str) -> str:
    """El id de un comentario fuera de su archivo: `<conversación>:<h1>` (cada archivo cuenta los suyos desde h1)."""
    return f"{sid}:{hid}"


def partir_id(id_: str) -> tuple[str, str]:
    sid, _, hid = (id_ or "").rpartition(":")
    if not sid or not hid:
        raise ErrorDeRespuestas(f"«{id_}» no es el id de un comentario (<conversación>:h1)", 422)
    return sid, hid


def ubicar(sid: str, crudo: dict, candidatas: list[Respuesta] | None, actual: str) -> dict:
    """Un comentario con dónde está hoy: como uno de un archivo (telar.comentarios.ubicado, sobre el texto de su
    respuesta), con su id público y lo de su respuesta (`respuesta`: `id`, `inicio`, `pregunta`, `hora`, `numero` y
    `total` si se la halló, `hallada`, `actual` si es de la conversación de ahora), `conversacion`, `entregado` y
    `en_camino`. `candidatas`: las respuestas de su conversación, si se pudieron leer (None: no se sabe dónde está)."""
    r = hallar(crudo, candidatas) if candidatas else None
    u = _mc().ubicado(r.texto if r else "", crudo)
    guardada = crudo.get("respuesta") if isinstance(crudo.get("respuesta"), dict) else {}
    if r is None:
        u.update(anclado=False, metodo=None, confianza=None, linea=None, linea_fin=None, inicio=None, fin=None, actual=None)
    u["id"] = _id_publico(sid, u["id"])
    u["conversacion"] = sid
    u["respuesta"] = {
        "id": r.id if r else str(guardada.get("id") or ""),
        "inicio": recorte(r.texto) if r else str(guardada.get("inicio") or ""),
        "pregunta": recorte(r.pregunta) if r else str(guardada.get("pregunta") or ""),
        "hora": (r.hora if r else "") or str(guardada.get("hora") or ""),
        "numero": r.numero if r else 0, "total": len(candidatas or []) if r else 0,
        "hallada": r is not None, "actual": (sid == actual) if actual else None,
    }
    u["entregado"] = str(crudo.get("entregado") or "")
    u["en_camino"] = _en_camino(crudo)
    if u["entregado"] or u["en_camino"]:
        u["estado"] = "resuelto" if u["entregado"] else "abierto"
    return u


def de_hilo(hilo: str, *, sesiones=(), actual: str = "", mensajes_de=None) -> list[dict]:
    """Los comentarios de un hilo, de todas sus conversaciones, ubicados: los de las conversaciones viejas primero; en
    una, por su respuesta y su lugar en ella; los que no se hallan, al final de la suya. `actual`: la conversación de
    ahora; `mensajes_de(sid)`: los mensajes de una conversación (None si no se pueden leer)."""
    salida: list[dict] = []
    for sid in conversaciones(hilo, sesiones):
        try:
            datos = _leer(sid)
        except ErrorDeRespuestas:
            continue
        if _podar(sid, datos):
            continue
        crudos = [h for h in datos.get("hilos") or [] if isinstance(h, dict)]
        if not crudos:
            continue
        mensajes = mensajes_de(sid) if mensajes_de else None
        candidatas = respuestas(mensajes) if mensajes is not None else None
        hilos = [ubicar(sid, h, candidatas, actual) for h in crudos]
        hilos.sort(key=lambda u: (u["respuesta"]["numero"] or float("inf"),
                                  u["inicio"] if u["inicio"] is not None else float("inf"), u["creado"]))
        salida.extend(hilos)
    return salida


# ── cambiarlos ─────────────────────────────────────────────────────────────────────────────────────────────────────


def comentar(hilo: str, sid: str, mensajes: list[dict], respuesta: str, inicio: int, fin: int, cuerpo: str, autor: str,
             *, cita: str | None = None, antes: str = "", despues: str = "") -> dict:
    """Un comentario nuevo sobre el tramo [`inicio`, `fin`) (en unidades UTF-16) de la respuesta `respuesta` (su id)
    de la conversación `sid` del hilo, con lo que se vio ahí (`cita`, `antes`, `despues`). Devuelve el crudo."""
    cuerpo = (cuerpo or "").strip()
    if not cuerpo:
        raise ErrorDeRespuestas("¿qué dice el comentario? Va vacío", 422)
    r = next((x for x in respuestas(mensajes) if x.id == respuesta), None)
    if r is None:
        raise ErrorDeRespuestas("esa respuesta ya no está en la conversación: vuelve a abrir la lectura", 404)
    hallado = _mc()._tramo(r.texto, inicio, fin, cita, antes, despues)
    if hallado is None:
        raise ErrorDeRespuestas("lo seleccionado ya no está en esa respuesta (se siguió escribiendo): vuelve a "
                                "seleccionarlo", 409)
    i, f = anclaje.recortar_blancos(r.texto, *hallado)
    if f <= i:
        raise ErrorDeRespuestas("no hay texto en lo seleccionado", 422)
    with _mc()._turno(_documento(sid)):
        datos = _leer(sid, hilo)
        ancla = _mc()._ancla_para_archivo(r.texto, anclaje.derivar(r.texto, i, f))
        ahora = _mc().ahora()
        nuevo = {"id": _mc()._siguiente("h", (h.get("id") for h in datos["hilos"] if isinstance(h, dict))),
                 "estado": "abierto", "ancla": ancla, "creado": ahora,
                 "comentarios": [{"id": "c1", "autor": autor, "cuerpo": cuerpo, "fecha": ahora}],
                 "respuesta": {"id": r.id, "huella": r.huella, "inicio": recorte(r.texto),
                               "pregunta": recorte(r.pregunta), "hora": r.hora}}
        datos["hilos"].append(nuevo)
        _escribir(sid, datos)
    return {**nuevo, "id": _id_publico(sid, nuevo["id"])}


def _cambiar(id_: str, cambio) -> None:
    sid, hid = partir_id(id_)
    with _mc()._turno(_documento(sid)):
        datos = _leer(sid)
        h = next((x for x in datos["hilos"] if isinstance(x, dict) and x.get("id") == hid), None)
        if h is None:
            raise ErrorDeRespuestas(f"no hay un comentario {id_}", 404)
        cambio(datos, h)
        _escribir(sid, datos)


def editar(id_: str, cuerpo: str) -> None:
    """Cambia lo que dice un comentario que todavía no se entregó (lo entregado ya lo leyó el agente)."""
    cuerpo = (cuerpo or "").strip()
    if not cuerpo:
        raise ErrorDeRespuestas("el comentario quedaría vacío: para quitarlo, bórralo", 422)

    def hacer(d, h):
        if not _pendiente(h):
            raise ErrorDeRespuestas("ya se le entregó al agente: lo que cambies no le llega. Escríbeselo en la "
                                    "conversación", 409)
        primero = next((c for c in h.get("comentarios") or [] if isinstance(c, dict)), None)
        if primero is None:
            h["comentarios"] = [{"id": "c1", "autor": "", "cuerpo": cuerpo, "fecha": _mc().ahora()}]
        else:
            primero["cuerpo"] = cuerpo

    _cambiar(id_, hacer)


def borrar(id_: str) -> None:
    """Saca un comentario de la lista (uno entregado también: el agente ya lo tiene, y la lista deja de mostrarlo)."""
    _cambiar(id_, lambda d, h: d["hilos"].remove(h))


# ── entregarlos al agente ──────────────────────────────────────────────────────────────────────────────────────────


def de_la_persona(prompt: str) -> bool:
    """¿Es un mensaje de la persona? No lo que teclea telar (el «↯» de la casilla, sus avisos «[telar] …», como el de un
    relevo), ni limpiar o compactar la conversación."""
    texto = (prompt or "").strip()
    return bool(texto) and not texto.startswith(DE_TELAR) and not NO_SON_MENSAJE.match(texto)


def revisar(hilo: str) -> dict[str, list[str]]:
    """Lo que está en camino, contra su conversación (como telar.casilla.revisar): lo que se ve entrar queda entregado;
    lo que el gancho que lo llevaba ya no puede entregar vuelve a esperar al próximo mensaje de la persona."""
    from telar import casilla

    salida: dict[str, list[str]] = {"entraron": [], "volvieron": [], "sin_confirmar": []}
    ahora = time.time()
    for sid in conversaciones(hilo):
        with _mc()._turno(_documento(sid)):
            try:
                datos = _leer(sid)
            except ErrorDeRespuestas:
                continue
            cambio = False
            for h in datos["hilos"]:
                if not isinstance(h, dict) or not _en_camino(h):
                    continue
                e = h["entrega"]
                pid = _id_publico(sid, str(h.get("id")))
                if e.get("conversacion") and casilla.visto(str(e["conversacion"]), int(e.get("desde") or 0), str(e["id"])):
                    h.update(estado="resuelto", entregado=_mc().ahora())
                    h.pop("entrega", None)
                    salida["entraron"].append(pid)
                    cambio = True
                    continue
                edad = ahora - float(e.get("hora") or 0)
                perdido = edad >= casilla.SIN_DUENO or (edad >= casilla.GRACIA and not casilla._vivo(int(e.get("pid") or 0)))
                if not perdido:
                    continue
                intentos = int(e.get("intentos") or 1)
                if intentos >= casilla.MAX_INTENTOS:
                    h.update(estado="resuelto", entregado=_mc().ahora(), sin_confirmar=True)
                    h.pop("entrega", None)
                    salida["sin_confirmar"].append(pid)
                else:
                    h["entrega"] = {"intentos": intentos}
                    salida["volvieron"].append(pid)
                cambio = True
            if cambio:
                _escribir(sid, datos)
    return salida


def _cual(u: dict) -> str:
    """De qué respuesta es un comentario, como se le dice al agente."""
    r = u["respuesta"]
    empieza = f"empieza «{r['inicio']}»" if r.get("inicio") else ""
    a = f"a «{r['pregunta']}»" if r.get("pregunta") else ""
    detalle = "; ".join(x for x in (a, empieza) if x)
    if r.get("actual") is None:
        # no se sabe cuál es la conversación de ahora (el gancho no la dijo): sin afirmar de cuál es
        return f"En una respuesta tuya{f' ({detalle})' if detalle else ''}"
    if not r.get("actual"):
        return (f"En una respuesta tuya de una conversación anterior de este hilo (antes de un /relevo o un /clear: ya "
                f"no la tienes{'; ' + detalle if detalle else ''})")
    if not r.get("hallada") or not r.get("total"):
        return f"En una respuesta tuya de esta conversación{f' ({detalle})' if detalle else ''}"
    atras = r["total"] - r["numero"]
    cual = {0: "tu última respuesta", 1: "tu penúltima respuesta", 2: "tu antepenúltima respuesta"}.get(
        atras, f"tu respuesta número {r['numero']} de esta conversación (hace {atras + 1})")
    return f"En {cual}{f' ({detalle})' if detalle else ''}"


def _contexto(u: dict) -> str:
    """La cita con lo que la rodeaba, en una línea: «…antes ⟦cita⟧ después…»."""
    plano = lambda s: " ".join((s or "").split())  # noqa: E731
    crudo_antes, crudo_despues = u.get("antes") or "", u.get("despues") or ""
    antes, despues = plano(crudo_antes), plano(crudo_despues)
    # lo que rodeaba se guardó cortado a 48 caracteres: sin la palabra que quedó a medias en el corte
    if len(crudo_antes) >= CONTEXTO and " " in antes:
        antes = antes.split(" ", 1)[1]
    if len(crudo_despues) >= CONTEXTO and " " in despues:
        despues = despues.rsplit(" ", 1)[0]
    return (f"«{'…' if antes else ''}{antes}{' ' if antes else ''}⟦{plano(u.get('cita'))}⟧"
            f"{' ' if despues else ''}{despues}{'…' if despues else ''}»")


def como_texto(comentarios: list[dict], id_entrega: str, otra_vez: bool = False) -> str:
    """Lo que recibe el agente: una línea que dice qué son, y cada comentario con su respuesta, su cita en contexto y lo
    que escribió la persona."""
    cuando = datetime.now().strftime("%Y-%m-%d %H:%M")
    cabeza = CABECERA.format(cuando=cuando, id=id_entrega, otra_vez=", otra vez" if otra_vez else "")
    explica = ("Tu persona leyó tus respuestas en telar y marcó tramos de ellas con comentarios, como quien comenta un "
               "documento. Cada uno dice de qué respuesta tuya es, el tramo que marcó (entre ⟦ ⟧, con lo que lo "
               "rodeaba) y lo que escribió. Vienen con su mensaje de ahora: tenlos en cuenta al contestarlo; no hace "
               "falta que los respondas uno por uno si su mensaje no lo pide.")
    if otra_vez:
        explica += (" Lo marcado «otra vez» ya se te entregó y quizás no te llegó: si ya lo tienes en esta "
                    "conversación, con el mismo id, no lo vuelvas a contestar.")
    partes = [cabeza, explica]
    for n, u in enumerate(comentarios, 1):
        cuerpo = "\n".join(c["cuerpo"].strip() for c in u.get("comentarios") or [] if c.get("cuerpo", "").strip())
        partes.append(f"{n}. {_cual(u)}:\n   {_contexto(u)}\n   Comentario: {cuerpo}")
    return "\n\n".join(partes)


def entregar(hilo: str, conversacion: str = "", *, actual: str = "", mensajes_de=None) -> str:
    """Lo que el gancho le agrega al mensaje de la persona: los comentarios del hilo que no se entregaron, en texto, o
    "" si no hay. `conversacion`: el registro de la conversación (el `transcript_path` del gancho); con él quedan en
    camino hasta verlos entrar (`revisar`), sin él se dan por entregados. `actual`: la conversación de ahora, y
    `mensajes_de(sid)`, sus mensajes: para decir cuál de sus respuestas es."""
    from telar import casilla

    revisar(hilo)
    sids = conversaciones(hilo)
    if not sids:
        return ""
    llevados: list[tuple[str, dict, dict]] = []   # (conversación, crudo, ubicado)
    for sid in sids:
        try:
            datos = _leer(sid)
        except ErrorDeRespuestas:
            continue
        crudos = [h for h in datos["hilos"] if isinstance(h, dict) and _pendiente(h)]
        if not crudos:
            continue
        mensajes = mensajes_de(sid) if mensajes_de and sid == actual else None
        candidatas = respuestas(mensajes) if mensajes is not None else None
        for h in crudos:
            llevados.append((sid, h, ubicar(sid, h, candidatas, actual)))
    if not llevados:
        return ""
    llevados.sort(key=lambda x: (x[0] != actual, x[2]["respuesta"]["numero"] or 0,
                                 x[2]["inicio"] if x[2]["inicio"] is not None else 0, x[2]["creado"]))
    id_entrega = f"cr-{casilla.nuevo_id()}"
    otra_vez = any(isinstance(h.get("entrega"), dict) and h["entrega"].get("intentos") for _, h, _ in llevados)
    texto = como_texto([u for _, _, u in llevados], id_entrega, otra_vez)
    hay_registro = bool(conversacion) and os.path.isfile(conversacion)
    try:
        desde = os.path.getsize(conversacion) if hay_registro else 0
    except OSError:
        desde = 0
    tomados: set[str] = set()
    for sid in dict.fromkeys(s for s, _, _ in llevados):
        mios = {str(h.get("id")) for s, h, _ in llevados if s == sid}
        with _mc()._turno(_documento(sid)):
            datos = _leer(sid)
            for h in datos["hilos"]:
                # tomado bajo el candado: si otro gancho se lo llevó entretanto, ya no está pendiente y no se imprime
                if not isinstance(h, dict) or str(h.get("id")) not in mios or not _pendiente(h):
                    continue
                intentos = int((h.get("entrega") or {}).get("intentos") or 0) + 1
                if hay_registro:
                    h["entrega"] = {"id": id_entrega, "hora": time.time(), "pid": os.getpid(), "conversacion": conversacion,
                                    "desde": desde, "intentos": intentos}
                else:
                    h.update(estado="resuelto", entregado=_mc().ahora())
                    h.pop("entrega", None)
                tomados.add(_id_publico(sid, str(h.get("id"))))
            _escribir(sid, datos)
    if len(tomados) < len(llevados):
        quedan = [u for _, _, u in llevados if u["id"] in tomados]
        if not quedan:
            return ""
        texto = como_texto(quedan, id_entrega, otra_vez)
    return texto


def leer_y_entregar(hilo: str, *, actual: str = "", mensajes_de=None) -> str:
    """Para un agente sin el gancho (`telar hilo comentarios --leer`): los que no se entregaron, en texto, y dados por
    entregados (los vio en la salida de la orden)."""
    return entregar(hilo, "", actual=actual, mensajes_de=mensajes_de)
