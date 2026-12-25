"""Los mensajes entre hilos que pasaron por el bus, de todas las máquinas (telar.bus.registro).

Lo usan `telar mensaje` (enviar, `--registro`, `--soltar`, `--descartar`) y `GET /mensajes`, `POST /mensajes`,
`POST /mensajes/{id}/soltar`, `POST /mensajes/{id}/descartar`.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field

from telar.servicios import ErrorDeServicio


class Mensajes(BaseModel):
    mensajes: list[dict] = Field(default_factory=list)


def registro(ctx, n: int = 40, *, retenidos: bool = False) -> Mensajes:
    """Los últimos `n` del registro. Con `retenidos`, los que nadie soltó ni descartó, en la misma ventana que `--soltar`;
    el que ya no detiene nada (quien lo mandó le volvió a escribir al mismo, y salió) dice `retomada`."""
    from telar import bus as mod_bus
    from telar import cadenas
    from telar.ordenes.mensaje import VENTANA_RETENIDOS
    from telar.ordenes.mensaje import retenidos as solo_retenidos

    try:
        if not retenidos:
            return Mensajes(mensajes=mod_bus.registro(ctx.config, n))
        # por partes: la franja de la página los pide cada minuto y medio, y del bus viene solo lo nuevo
        lista = mod_bus.registro_al_dia(ctx.config, max(n, VENTANA_RETENIDOS))
    except mod_bus.ErrorDeBus as e:
        raise ErrorDeServicio(str(e), 502) from e
    return Mensajes(mensajes=[{**m, **({"retomada": True} if cadenas.retomada(m, lista) else {})} for m in solo_retenidos(lista)])


class Enviado(BaseModel):
    """El mensaje como quedó: con su `id`, y `estado` «retenido» y su `motivo` si no se entregó. Uno que no dijo su modo
    trae además `sin_modo`, el aviso."""

    model_config = ConfigDict(extra="allow")


#: cómo se dice el modo de un mensaje, en el aviso y en la negativa
LOS_MODOS = "aviso (para que lo sepa: no lo despierta), pedido (le pide algo) o encargo (con un resultado)"


def con_modo(ctx, modo: str, *, tipo: str = "mensaje") -> tuple[str, str]:
    """(el modo con que va, el aviso si no lo dijo). Un mensaje entre hilos dice su modo: telar no adivina. Uno que no lo
    dice va como `pedido` y se avisa, o se niega (422), según `[mensaje] sin_modo`. Lo que escribe la persona desde
    otra parte (`tipo` «persona») es un pedido sin tener que decirlo."""
    if modo:
        return modo, ""
    if tipo == "persona":
        return "pedido", ""
    if getattr(ctx.config, "mensaje_sin_modo", "avisar") == "negar":
        raise ErrorDeServicio(f"un mensaje dice su modo, y este no lo dice: no lo mandé. --modo {LOS_MODOS}", 422)
    return "pedido", f"un mensaje dice su modo: --modo {LOS_MODOS}. Este fue como pedido; más adelante se va a negar"


def enviar(ctx, para: str, texto: str, *, tipo: str = "mensaje", de: str = "", modo: str = "",
           plazo: str = "") -> Enviado:
    """Un mensaje para un hilo o un agente, por el bus. `de` vacío: el hilo de quien escribe o la persona.
    `modo`: aviso, pedido o encargo, que trae `encargo` y su `direccion`; sin él, lo que diga `con_modo`."""
    from telar import bus as mod_bus
    from telar import casilla
    from telar import encargo
    from telar.ordenes.mensaje import enviar as mandar

    if not para.strip():
        raise ErrorDeServicio("¿para quién? telar mensaje <hilo> \"texto\" --modo pedido", 422)
    if modo == "consulta":
        raise ErrorDeServicio("una consulta no se manda: en qué anda un hilo lo dicen telar ficha <hilo> y "
                              "telar hilo leer <hilo> (GET /ficha?hilo=…, GET /hilos/leer?hilo=…)", 422)
    if not texto.strip():
        raise ErrorDeServicio("¿qué le digo? el texto está vacío", 422)
    modo, sin_modo = con_modo(ctx, modo, tipo=tipo)
    # el modo y el plazo se validan aquí: lo que pide quien manda es un 422; un ValueError de más adentro, un 500
    if modo not in casilla.MODOS:
        raise ErrorDeServicio(f"el modo «{modo}» no se manda: {', '.join(casilla.MODOS)}", 422)
    if plazo and modo != "encargo":
        raise ErrorDeServicio("el plazo es de un encargo: --modo encargo --plazo …", 422)
    try:
        plazo = encargo.plazo_valido(plazo)
    except ValueError as e:
        raise ErrorDeServicio(str(e), 422) from e
    try:
        # el modo, solo si no es el de siempre: un pedido se manda exactamente como antes
        extra = {k: v for k, v in (("modo", modo), ("plazo", plazo)) if v and v != "pedido"}
        r = mandar(ctx, para, texto, tipo=tipo, de=de, **extra)
        return Enviado(**r, **({"sin_modo": sin_modo} if sin_modo else {}))
    except mod_bus.ErrorDeBus as e:
        from telar.ordenes.mensaje import Ambiguo, NoHayHilo

        codigo = 404 if isinstance(e, NoHayHilo) else 409 if isinstance(e, Ambiguo) else 502
        raise ErrorDeServicio(str(e), codigo) from e


class Consulta(BaseModel):
    """`--modo consulta`, retirado: el hilo como objeto (`hilo:<nombre>`, telar.objetos) y lo último de su
    conversación (`telar hilo leer`), o `problema` si eso no se pudo leer. No le llega nada al hilo. Responde lo
    mismo que antes para quien ya lo llama; lo nuevo usa `telar ficha` y `telar hilo leer`."""

    modo: str = "consulta"
    para: str
    objeto: dict
    ultimos: dict | None = None
    problema: str = ""


#: cuántos turnos trae una consulta
TURNOS_CONSULTA = 3


def consultar(ctx, para: str) -> Consulta:
    """En qué anda un hilo (o el de un agente, por su carpeta o su nombre), sin entrar a su conversación: lo que
    hacen `telar ficha` y `telar hilo leer`, juntos. Retirado (`--modo consulta`, `GET /mensajes/consulta`): queda
    para quien ya lo llama."""
    from telar import agentes as mod_agentes
    from telar import bus as mod_bus
    from telar import objetos
    from telar.ordenes.mensaje import _por_nombre
    from telar.servicios import historias

    if not para.strip():
        raise ErrorDeServicio("¿de quién? telar mensaje <hilo> --modo consulta", 422)
    try:
        nombre = _por_nombre(ctx, para.strip())
    except mod_bus.ErrorDeBus as e:
        raise ErrorDeServicio(str(e), 404) from e
    agente = next((a for a in mod_agentes.descubrir(ctx.config) if nombre in (a.clave, a.nombre)), None)
    nombre = agente.nombre if agente is not None else nombre
    objeto = objetos.ver(ctx, objetos.direccion_de("hilo", nombre))
    ultimos, problema = None, ""
    try:
        ultimos = historias.leer(ctx, objeto.id, ultimos=TURNOS_CONSULTA, maquina=objeto.maquina).model_dump(mode="json")
    except ErrorDeServicio as e:
        problema = str(e)
    return Consulta(para=objeto.id, objeto=objeto.model_dump(mode="json"), ultimos=ultimos, problema=problema)


def solo_la_persona(mid: str, por: str | None) -> None:
    """403 si quien decide un retenido no es la persona. Si un agente pudiera reanudar su propia cadena no habría freno:
    ni el que lo mandó ni otro lo pueden soltar ni descartar. `por` lo fija telar (objetos.quien_contesta, o la API), no quien llama; sin él,
    el de este proceso."""
    from telar.objetos import quien_contesta

    por = por or quien_contesta()
    if por != "persona":
        raise ErrorDeServicio(f"un mensaje retenido lo suelta o lo descarta tu persona, y esto lo pide {por}: no lo hice. "
                              f"Le aparece como aviso en la página, y lo hace ahí o en su terminal: telar contestar "
                              f"mensaje:{mid} soltar. Con un avance comprobable, un mensaje nuevo sale solo", 403)


def soltar(ctx, mid: str, *, por: str | None = None) -> Enviado:
    """Manda un mensaje retenido: lo decide la persona (`solo_la_persona`)."""
    from telar import bus as mod_bus
    from telar.ordenes.mensaje import soltar as mandar

    solo_la_persona(mid, por)
    try:
        return Enviado(**mandar(ctx, mid))
    except mod_bus.ErrorDeBus as e:
        raise ErrorDeServicio(str(e), 404 if "no hay un mensaje retenido" in str(e) else 502) from e


def descartar(ctx, mid: str, quien: str = "", *, por: str | None = None) -> Enviado:
    """Que un mensaje retenido no salga: lo decide la persona (`solo_la_persona`). Queda en el registro como descartado (quién y cuándo),
    y a quien lo mandó le llega un aviso (`aviso`, su id; o `sin_aviso`, por qué no salió). 404 si no hay un retenido
    con ese id (no está, o ya se soltó o se descartó); 502 si el bus no responde."""
    from telar import bus as mod_bus
    from telar.ordenes.mensaje import descartar as quitar

    solo_la_persona(mid, por)
    try:
        return Enviado(**quitar(ctx, mid, quien=quien))
    except mod_bus.ErrorDeBus as e:
        raise ErrorDeServicio(str(e), 404 if "no hay un mensaje retenido" in str(e) else 502) from e
