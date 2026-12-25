"""Lo último de un hilo, para leerlo como conversación, sin moverle nada: ni foco, ni atención, ni estado
(telar.historia). De otra máquina, lo lee su nodo y responde por el bus.

Un hilo pedido sin máquina que no corre aquí (la página lo pidió antes de saber dónde vive, o aquí solo está la ventana
que mira al de allá) se busca en el espejo y se lee de la máquina que lo tiene (`maquina_del_hilo`): leído aquí, sería
el texto de una pantalla («panel») y no su conversación.

Lo usan `telar hilo leer --json` y `GET /hilos/leer`; el panel, para el teléfono. Y contestar lo que el agente pregunta
con opciones (`POST /hilos/responder`), aquí o en la máquina del hilo.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict

from telar.servicios import ErrorDeServicio


class Historia(BaseModel):
    """`{hilo, turnos: [[{quien, texto}…]…], …}` (docs/contratos.md, «telar hilo leer»), y `maquina` si es de otra."""

    model_config = ConfigDict(extra="allow")


def leer(ctx, hilo: str = "", *, ultimos: int = 0, maquina: str = "", enteras: bool = False) -> Historia:
    """Lo último de un hilo. `enteras`: sin cortar sus respuestas (la página las comenta: telar.historia.recortar). Un
    telar de otra máquina que no lo conoce las manda cortadas."""
    from telar import bus as mod_bus
    from telar import historia
    from telar.ordenes import _comun

    ultimos = ultimos or historia.POR_DEFECTO
    tel = None
    if not maquina and hilo:
        tel = _comun.tejer(ctx, con_ficha=False)
        maquina = maquina_del_hilo(ctx, tel, hilo)
    if maquina and mod_bus.hay_bus(ctx.config) and maquina != mod_bus.maquina(ctx.config):
        if not hilo:
            raise ErrorDeServicio("¿qué hilo de esa máquina? telar hilo leer «Faro» --maquina laptop", 422)
        # `enteras`, solo si se pide: lo de siempre va igual que antes (un nodo de antes lo ignora)
        pedido = {"hilo": hilo, "ultimos": ultimos, **({"enteras": True} if enteras else {})}
        r = mod_bus.pedir(ctx.config, maquina, "leer", pedido,
                         espera=30)
        if not r.get("ok"):
            raise ErrorDeServicio(r.get("error", f"{maquina} no respondió"), 502)
        return Historia(**{**r["historia"], "maquina": maquina})
    tel = tel or _comun.tejer(ctx, con_ficha=False)
    if hilo:
        h, problema = _comun.resolver(tel, hilo)
        if h is None:
            raise ErrorDeServicio(problema, 404)
    else:
        h = _comun.hilo_actual(tel)
        if h is None:
            raise ErrorDeServicio("¿qué hilo? fuera de un hilo, di cuál: telar hilo leer <hilo>", 404)
    if not 1 <= ultimos <= historia.MAX_TURNOS:
        raise ErrorDeServicio(f"--ultimos va de 1 a {historia.MAX_TURNOS}", 422)
    try:
        return Historia(**historia.leer(ctx, tel, h, ultimos, enteras))
    except historia.ErrorDeHistoria as e:
        raise ErrorDeServicio(str(e), 502) from e


def maquina_del_hilo(ctx, tel, nombre: str) -> str:
    """De qué máquina leer un hilo que se pidió sin ella: "" (esta) si aquí corre uno con ese nombre; si no (no está, o
    lo de aquí es la ventana que mira a uno de otra parte, `remoto`), la que lo tiene según su foto en el espejo
    (telar.espejo), las que están en línea primero. "" si ninguna lo tiene: se lee aquí, como siempre."""
    from telar import bus as mod_bus
    from telar import espejo

    if not nombre or not mod_bus.hay_bus(ctx.config):
        return ""
    aqui = [h for h in tel.hilos if h.nombre == nombre or h.id == nombre]
    if any(not h.remoto for h in aqui):
        return ""
    yo = mod_bus.maquina(ctx.config)
    fotos = [f for f in espejo.leer_todos(ctx.config) if not f.get("error") and f.get("nombre") != yo]
    for f in sorted(fotos, key=lambda f: not f.get("en_linea")):
        if any(isinstance(x, dict) and x.get("nombre") == nombre for x in f.get("hilos") or []):
            return str(f["nombre"])
    return ""


class Respondido(BaseModel):
    """`{ok, tomada, por}`: si el diálogo del agente se cerró con esta respuesta, o con otra («terminal»)."""

    model_config = ConfigDict(extra="allow")


def responder(ctx, hilo: str, id: str, respuestas: dict, *, maquina: str = "") -> Respondido:
    """Contestar la pregunta abierta de un hilo (telar.historia.responder). De otra máquina, se lo pide a su nodo por el
    bus: el mod de allá la entrega."""
    from telar import bus as mod_bus
    from telar import historia
    from telar.ordenes import _comun

    if not hilo or not id:
        raise ErrorDeServicio("¿qué hilo y qué pregunta?", 422)
    if maquina and mod_bus.hay_bus(ctx.config) and maquina != mod_bus.maquina(ctx.config):
        r = mod_bus.pedir(ctx.config, maquina, "responder", {"hilo": hilo, "id": id, "respuestas": respuestas}, espera=20)
        if not r.get("ok"):
            raise ErrorDeServicio(r.get("error", f"{maquina} no respondió"), int(r.get("codigo") or 502))
        return Respondido(**{k: v for k, v in r.items() if k != "codigo"})
    tel = _comun.tejer(ctx, con_ficha=False)
    h, problema = _comun.resolver(tel, hilo)
    if h is None:
        raise ErrorDeServicio(problema, 404)
    try:
        return Respondido(**historia.responder(ctx.config, h.nombre, id, respuestas))
    except historia.ErrorDeRespuesta as e:
        raise ErrorDeServicio(str(e), e.codigo) from e
