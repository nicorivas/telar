"""Los comentarios de la persona sobre las respuestas del agente de un hilo (telar.respuestas; docs/contratos.md, «Los
comentarios sobre las respuestas»): verlos ubicados en sus respuestas, comentar, editar y borrar.

Viven en la máquina del hilo, donde corre su gancho: de otra, se le piden a su nodo por el bus (el verbo
`hilo-comentarios`, con la `accion`), como las notas del hilo. Un hilo pedido sin máquina que no corre aquí se busca en
el espejo, como su conversación (telar.servicios.historias.maquina_del_hilo). Un telar de allá que no lo conoce lo dice. Lo que otra
máquina no puede leer (`[bus] no_leer`) tampoco se comenta desde ella.

Lo usan `GET|POST /hilos/comentarios` (la lectura de la página y la hoja «comentarios» de la barra de un hilo,
web/respuestas.ts) y `telar hilo comentarios`.
"""

from __future__ import annotations

from pydantic import BaseModel, Field

from telar.servicios import ErrorDeServicio
from telar.servicios.comentarios import Hilo as HiloArchivo

#: cuánto se espera a la otra máquina
ESPERA = 30
#: el verbo del bus
VERBO = "hilo-comentarios"
ACCIONES = ("comentar", "editar", "borrar")


class DeRespuesta(BaseModel):
    """De qué respuesta es un comentario: su id (el de hoy, si se la halló), su comienzo y lo que se le preguntó, su
    hora, su número en su conversación y cuántas tiene (0 si no se la halló), si se la halló y si es de la conversación
    de ahora (None si no se sabe cuál es)."""

    id: str = ""
    inicio: str = ""
    pregunta: str = ""
    hora: str = ""
    numero: int = 0
    total: int = 0
    hallada: bool = False
    #: None si no se sabe cuál es la conversación de ahora (el hilo no tiene una aquí)
    actual: bool | None = False


class Comentario(HiloArchivo):
    """Un comentario sobre una respuesta: lo de uno de un archivo (su cita, su ancla en el texto de su respuesta, lo
    escrito), su id `<conversación>:h1`, su respuesta, su conversación y si se entregó (`entregado`, cuándo; o
    `en_camino`, impreso por el gancho y sin verse todavía en la conversación). `estado`: `abierto` mientras no se
    entregó, `resuelto` ya entregado."""

    conversacion: str = ""
    respuesta: DeRespuesta = Field(default_factory=DeRespuesta)
    entregado: str = ""
    en_camino: bool = False


class Comentarios(BaseModel):
    """Los comentarios de un hilo. `conversacion`: la de ahora. `autor`: con qué nombre firma la persona. `gancho`: si
    su agente los recibe con el próximo mensaje de la persona (si no, los lee con `telar hilo comentarios --leer`).
    `hecho`: el comentario que se acaba de crear o cambiar."""

    hilo: str
    maquina: str = ""
    conversacion: str = ""
    autor: str = ""
    gancho: bool = False
    hilos: list[Comentario] = Field(default_factory=list)
    hecho: str = ""


class Pedido(BaseModel):
    """Lo que se les hace (`POST /hilos/comentarios`, el verbo del bus): comentar un tramo de una respuesta (`respuesta`,
    su id en `telar hilo leer`, de la conversación `conversacion`; el tramo en unidades UTF-16 sobre su texto y lo que
    se vio ahí), o editar o borrar uno (`id`)."""

    hilo: str
    accion: str
    maquina: str = ""
    id: str = ""
    conversacion: str = ""
    respuesta: str = ""
    texto: str = ""
    inicio: int = 0
    fin: int = 0
    cita: str | None = None
    antes: str = ""
    despues: str = ""


def _de_otra(ctx, maquina: str) -> bool:
    from telar import bus as mod_bus

    return bool(maquina) and mod_bus.hay_bus(ctx.config) and maquina != mod_bus.maquina(ctx.config)


def _pedir(ctx, maquina: str, pedido: dict) -> Comentarios:
    from telar import bus as mod_bus

    r = mod_bus.pedir(ctx.config, maquina, VERBO, pedido, espera=ESPERA)
    if not r.get("ok"):
        error = r.get("error") or f"{maquina} no respondió"
        if r.get("sin_servicio") or r.get("viejo"):
            error = (f"{maquina} tiene un telar de antes, que no sabe de comentarios sobre las respuestas: actualízalo "
                     f"allá para comentar ahí ({error})")
        raise ErrorDeServicio(error, int(r.get("codigo") or 502))
    return Comentarios(**{**r["comentarios"], "maquina": maquina})


def _donde(ctx, hilo: str, maquina: str, de_otra: bool):
    """(la máquina a la que pedirlos, el telar de aquí): la dicha, o, sin ella, la del hilo si no corre aquí (lo que pide
    otra máquina por el bus es siempre de aquí)."""
    from telar.ordenes import _comun
    from telar.servicios.historias import maquina_del_hilo

    if maquina or de_otra or not hilo:
        return maquina, None
    tel = _comun.tejer(ctx, con_ficha=False)
    return maquina_del_hilo(ctx, tel, hilo), tel


def _hilo(ctx, nombre: str, *, de_otra: bool = False, tel=None):
    """(telar, hilo) de aquí; de otra máquina (`de_otra`), solo uno que se pueda leer desde afuera."""
    from telar import historia
    from telar.ordenes import _comun

    tel = tel or _comun.tejer(ctx, con_ficha=False)
    if nombre:
        h, problema = _comun.resolver(tel, nombre)
        if h is None:
            raise ErrorDeServicio(problema, 404)
    else:
        h = _comun.hilo_actual(tel)
        if h is None:
            raise ErrorDeServicio("¿de qué hilo? fuera de un hilo, di cuál", 404)
    if de_otra and historia.vetado(historia.no_leer(ctx.config), h.nombre, tel.estado.vinculos().get(h.nombre, "")):
        raise ErrorDeServicio(f"aquí no hay un hilo «{nombre}» que se pueda leer", 404)
    return tel, h


def _lector(ctx, hilo):
    """(la conversación de ahora, `mensajes_de(sid)`): la que lee la lectura (telar.historia.conversacion_de) y, de
    las otras del hilo, la del registro del agente si está en esta máquina."""
    from telar import conversacion, historia

    try:
        actual, mensajes, _ = historia.conversacion_de(ctx.config, hilo)
    except conversacion.ErrorDeConversacion:
        actual, mensajes = "", None

    def mensajes_de(sid: str):
        if sid == actual:
            return mensajes
        try:
            return conversacion.con_ids(conversacion.leer(ctx.config, sid)[0])
        except Exception:  # noqa: BLE001 - una conversación que ya no está aquí: sus comentarios, sin ubicar
            return None

    return actual, mensajes_de


def _gancho(ctx) -> bool:
    from telar.ordenes.agente import _construir

    try:
        return bool(_construir(ctx.config.agente.nombre, ctx.config).con_el_mensaje())
    except Exception:  # noqa: BLE001 - sin agente que construir, sin gancho
        return False


def _autor(ctx) -> str:
    from telar.servicios.comentarios import autor

    return autor(ctx.config.raiz, ctx.config)


def _vista(ctx, hilo, hecho: str = "") -> Comentarios:
    from telar import respuestas

    actual, mensajes_de = _lector(ctx, hilo)
    hilos = respuestas.de_hilo(hilo.nombre, sesiones=tuple(hilo.sesiones), actual=actual, mensajes_de=mensajes_de)
    return Comentarios(hilo=hilo.nombre, conversacion=actual, autor=_autor(ctx), gancho=_gancho(ctx),
                       hilos=[Comentario.model_validate(h) for h in hilos], hecho=hecho)


def ver(ctx, hilo: str = "", *, maquina: str = "", de_otra: bool = False) -> Comentarios:
    """Los comentarios de un hilo, de todas sus conversaciones, ubicados en sus respuestas."""
    maquina, tel = _donde(ctx, hilo, maquina, de_otra)
    if _de_otra(ctx, maquina):
        return _pedir(ctx, maquina, {"accion": "ver", "hilo": hilo})
    _, h = _hilo(ctx, hilo, de_otra=de_otra, tel=tel)
    return _vista(ctx, h)


def hacer(ctx, pedido: Pedido, *, de_otra: bool = False) -> Comentarios:
    """Comentar, editar o borrar, y cómo quedaron los del hilo."""
    from telar import respuestas

    if pedido.accion not in ACCIONES:
        raise ErrorDeServicio(f"no sé «{pedido.accion}»: {', '.join(ACCIONES)}", 422)
    maquina, tel = _donde(ctx, pedido.hilo, pedido.maquina, de_otra)
    if _de_otra(ctx, maquina):
        return _pedir(ctx, maquina, {**pedido.model_dump(), "maquina": ""})
    _, h = _hilo(ctx, pedido.hilo, de_otra=de_otra, tel=tel)
    try:
        if pedido.accion == "comentar":
            actual, mensajes_de = _lector(ctx, h)
            sid = pedido.conversacion or actual
            mensajes = mensajes_de(sid) if sid else None
            if mensajes is None:
                raise ErrorDeServicio("no encuentro esa conversación del hilo en esta máquina: vuelve a abrir la lectura", 404)
            nuevo = respuestas.comentar(h.nombre, sid, mensajes, pedido.respuesta, pedido.inicio, pedido.fin, pedido.texto,
                                        _autor(ctx), cita=pedido.cita, antes=pedido.antes, despues=pedido.despues)
            hecho = nuevo["id"]
        elif pedido.accion == "editar":
            respuestas.editar(pedido.id, pedido.texto)
            hecho = pedido.id
        else:
            respuestas.borrar(pedido.id)
            hecho = ""
    except respuestas.ErrorDeRespuestas as e:
        raise ErrorDeServicio(str(e), e.codigo) from e
    return _vista(ctx, h, hecho)


def leer(ctx, hilo: str = "") -> tuple[str, str]:
    """(el hilo, lo que le llegaría al agente) con los que no se entregaron, y dados por entregados: para un agente sin
    el gancho (`telar hilo comentarios --leer`)."""
    from telar import respuestas

    _, h = _hilo(ctx, hilo)
    actual, mensajes_de = _lector(ctx, h)
    return h.nombre, respuestas.leer_y_entregar(h.nombre, actual=actual, mensajes_de=mensajes_de)


def para_otra(ctx, datos: dict) -> dict:
    """Lo que responde el nodo al verbo `hilo-comentarios` de otra máquina: los comentarios del hilo, o el error."""
    try:
        if datos.get("accion") == "ver":
            c = ver(ctx, str(datos.get("hilo") or ""), de_otra=True)
        else:
            c = hacer(ctx, Pedido.model_validate({**datos, "maquina": ""}), de_otra=True)
        return {"ok": True, "comentarios": c.model_dump(mode="json")}
    except ErrorDeServicio as e:
        return {"ok": False, "error": str(e), "codigo": e.codigo}
    except ValueError as e:
        return {"ok": False, "error": f"el pedido no sirve: {e}", "codigo": 422}
