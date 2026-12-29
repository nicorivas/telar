"""Un mensaje a quien sea: a un hilo o un agente, sobre una tarea o un proyecto, o a otra persona (`telar mensaje`).

El destino se escribe de cinco maneras, y `leer_destino` dice cuál es:

    Faro · hilo:Faro@servidor · @144 · Secretaría · agente:secretaria      un hilo o un agente, por su casilla
    tarea:T84 · proyecto:operacion/faro · archivo:…                        una entidad: va a su hilo, o se le abre uno
    «trabajar en tarea:T84»                                                lo que hay que hacer, con la dirección adentro
    reunion:<título>                                                       una reunión: al hilo del proyecto del que es
    usuario+hilo@servidor                                                  otra persona (telar.ordenes.correo)

A su hilo llega por la casilla, con su modo y los frenos de siempre (telar.ordenes.mensaje.enviar). Lo que abre un hilo, o
deja algo escrito en la entrada de otro, lo hace telar.servicios.actuar, que es también lo que usa la ventana
«instrucción» de la página.

**Lo que pide permiso.** El agente de un hilo corre `telar mensaje …` sin que su motor le pregunte a la persona
(`PERMISOS`, telar.agente.claude_code). Por eso, desde un agente, lo que va más allá de escribirle a un hilo propio se
niega (`FaltaBandera`) si la orden no trae antes una bandera: `telar --otra-persona mensaje …`, `telar --abrir mensaje …`.
Escrita así no calza con ese permiso, y el motor pregunta. La negativa mira el destino ya resuelto, no el texto de la orden.

**El hilo de una unidad no es aparte.** Un pedido o un encargo a `proyecto:<ruta>` o `idea:<producto>/<id>` va al hilo de
esa unidad (telar.hilo_unidad) sin la bandera: si está cerrado o archivado, a su casilla, y el pedido lo retoma donde vive
(telar.ordenes.mensaje.despertar); si no tiene ninguno, se le abre uno, en esta máquina y sin padre, con el primer mensaje
de siempre y el pedido después (`_abrir_la_unidad`). Lo que se pide sobre una tarea de una unidad (`tarea:T84`, por su
proyecto o por la idea de la que nació) va igual, a ese mismo hilo, con el contexto de la tarea; una sin proyecto abre un
hilo aparte, y pide la bandera. Un aviso no despierta a nadie, ni abre: sin hilo, se niega. Lo que
cortaría el freno de las cadenas no abre nada. Se apaga con `[mensaje] pedido_abre_hilo = false`.
"""

from __future__ import annotations

import re
from typing import NamedTuple
from urllib.parse import unquote

from pydantic import ConfigDict

from telar.servicios import ErrorDeServicio
from telar.servicios.actuar import Actuado, Adonde, ContextoLibre
from telar.servicios.mensajes import Enviado, con_modo
from telar.servicios.reuniones import Cual

#: las banderas que van antes de la orden (telar.cli.PERMITE)
OTRA_PERSONA, ABRIR = "otra-persona", "abrir"


class FaltaBandera(ErrorDeServicio):
    """Lo pidió un agente y la orden no traía la bandera que lo permite (`bandera`)."""

    def __init__(self, texto: str, bandera: str) -> None:
        super().__init__(texto, 403)
        self.bandera = bandera


class Destino(NamedTuple):
    #: «hilo» (o un agente), «entidad», «reunion» (su título) o «persona» (otra, o un hilo propio escrito como correo)
    clase: str
    #: el nombre o la dirección, como la entiende quien manda
    valor: str
    #: lo que hay que hacer, si el destino se dijo así («trabajar en tarea:T84»)
    frase: str = ""
    #: de una reunión, lo que se dijo de ella
    reunion: Cual | None = None


class Mandado(Actuado):
    """Lo de `Actuado`; si fue a una casilla, `como` es «en su casilla» o «retenido», con lo del mensaje (`id`, `motivo`,
    `encargo`, `direccion`…)."""

    model_config = ConfigDict(extra="allow")


#: lo que se copia del mensaje que quedó en una casilla
_DEL_MENSAJE = ("id", "estado", "motivo", "encargo", "direccion", "despertado", "sin_despertar", "en_cola", "cola", "desde",
                "duplicado", "sin_modo", "corte", "avisado", "ya_avisado", "sin_avisar")


def leer_destino(ctx, para: str, *, correo: bool = False, hora: str = "", fecha: str = "",
                 asistentes: str = "") -> Destino:
    """A quién es. `correo`: se dijo un asunto (o a qué correo responde), así que `ana@casa` es una persona y no el hilo
    «ana» de esa máquina. `hora`, `fecha` y `asistentes` (separados por comas) son de una reunión; con otro, 422."""
    from telar import objetos
    from telar.direcciones import CASILLA_ANTES
    from telar.ordenes import _comun
    from telar.ordenes.correo import _DIRECCION

    para = para.strip()
    if not para:
        raise ErrorDeServicio("¿para quién? telar mensaje <destino> \"texto\" --modo pedido", 422)
    if para.startswith("reunion:") and not correo:
        # antes que nada: un título puede traer arrobas, o la dirección de otra cosa
        titulo = " ".join(unquote(para.partition(":")[2]).split())
        # la de otro día, como la nombra la página (`reunion:Comité#2026-12-26`, telar.objetos.Reunion): su día, si no se dijo
        from telar.objetos import reunion_de

        titulo, dia = reunion_de(titulo)
        fecha = fecha or dia
        if not titulo:
            raise ErrorDeServicio("¿qué reunión? reunion:\"<título>\", como está en el calendario", 422)
        return Destino("reunion", titulo, reunion=Cual(titulo, hora.strip(), fecha.strip(),
                                                       tuple(x.strip() for x in asistentes.split(",") if x.strip())))
    if sobran := [n for n, v in (("hora", hora), ("fecha", fecha), ("asistentes", asistentes)) if v]:
        raise ErrorDeServicio(f"--{sobran[0]} es de una reunión (reunion:\"<título>\"), y «{para}» no lo es", 422)
    if re.fullmatch(_DIRECCION, para):
        usuario, servidor = para.rsplit("@", 1)
        # `Faro@servidor` es un hilo propio en esa máquina: el nombre de una máquina no lleva puntos
        if correo or "+" in usuario or "." in servidor:
            return Destino("persona", para)
    if correo:
        raise ErrorDeServicio(f"el asunto es de un mensaje a otra persona (usuario+hilo@servidor), y «{para}» no lo es", 422)
    if para.startswith("hilo:"):
        return Destino("hilo", para)
    conocidos = {*objetos.tipos(ctx), CASILLA_ANTES}
    tipo, dos, _ = para.partition(":")
    if dos and tipo in conocidos:
        return _de_direccion(ctx, objetos.leer(para), para)
    if " " in para and (halladas := objetos.buscar(ctx, para)):
        try:
            es_un_hilo = para in _comun.nombres_conocidos(ctx, preguntar_al_bus=False)
        except Exception:  # noqa: BLE001 - sin saber qué hilos hay, es lo que parece
            es_un_hilo = False
        if not es_un_hilo:
            if len(halladas) > 1:
                raise ErrorDeServicio(f"«{para}» nombra {' y '.join(map(str, halladas))}: el destino es uno solo", 422)
            return _de_direccion(ctx, halladas[0], str(halladas[0]))._replace(frase=para)
    return Destino("hilo", para)


def _de_direccion(ctx, d, texto: str) -> Destino:
    from telar.objetos import Interlocutor

    if d.tipo == Interlocutor.nombre:
        return Destino("hilo", Interlocutor.quien(ctx, d).clave)
    if d.tipo == "agente":
        return Destino("hilo", d.id)  # su casilla es la del agente, viva donde viva
    return Destino("hilo" if d.tipo == "hilo" else "entidad", texto)


def _nombre(ctx, para: str) -> str:
    """El nombre del hilo o el agente de un destino de clase «hilo», como lo resuelve un mensaje."""
    from telar import bus as mod_bus
    from telar.ordenes import mensaje

    try:
        nombre = mensaje._por_nombre(ctx, para)
        return nombre if para.startswith("hilo:") else mensaje._exacto(ctx, nombre)
    except mod_bus.ErrorDeBus as e:
        raise ErrorDeServicio(str(e), 409 if isinstance(e, mensaje.Ambiguo) else 404) from e


def _agente(ctx, nombre: str):
    from telar import agentes as mod_agentes

    return next((a for a in mod_agentes.descubrir(ctx.config) if nombre in (a.clave, a.nombre)), None)


def donde(ctx, destino: Destino, *, sobre: str = "") -> Adonde:
    """Adónde iría, sin mandar nada. `sobre`: de una reunión, el proyecto del que es."""
    from telar.direcciones import direccion_de
    from telar.ordenes.correo import es_propio
    from telar.servicios import actuar, reuniones

    if destino.clase == "reunion":
        return reuniones.resolver(ctx, destino.reunion, eleccion=_de_que_proyecto(sobre)).adonde
    if destino.clase == "entidad":
        return actuar.adonde(ctx, destino.valor)
    nombre = destino.valor
    if destino.clase == "persona":
        if not es_propio(ctx, nombre):
            return Adonde(destino=nombre, como="otra persona")
        nombre = nombre.rsplit("@", 1)[0].partition("+")[2]
    nombre = _nombre(ctx, nombre)
    agente = _agente(ctx, nombre)
    return actuar.adonde(ctx, direccion_de("agente", agente.clave) if agente else direccion_de("hilo", nombre))


def _cuerpo(objeto: dict | None, *, skill: str, nota: str, libre: ContextoLibre | None, contexto: str = "") -> str:
    """Lo que llega a una casilla: la skill, lo pedido con sus líneas, el contexto de la entidad (o `contexto`) y el
    texto libre."""
    from telar.servicios.actuar import PROCESAR, bloque_libre, contexto_de

    pedido = " ".join(x for x in (f"/{skill.lstrip('/')}" if skill else "", nota.strip()) if x)
    if libre is not None and not pedido:
        pedido = PROCESAR
    contexto = contexto or (contexto_de(objeto) if objeto else "")
    cuerpo = ("\n" if "\n" in pedido else " ").join(x for x in (pedido, contexto) if x)
    return f"{cuerpo}\n{bloque_libre(libre)}" if libre is not None else cuerpo


def _pide_abrir(abrir: bool, que: str) -> None:
    if not abrir:
        raise FaltaBandera(f"esto {que}, y desde un hilo lo aprueba tu persona", ABRIR)


def _solo_pedido(modo: str, que: str) -> None:
    if modo not in ("", "pedido"):
        raise ErrorDeServicio(f"{que}: es un pedido, no un {modo}", 422)


def a_persona(ctx, direccion: str, asunto: str, cuerpo: str, *, modo: str = "", responde: str = "", remoto: str = "",
              permitido: bool = True) -> dict:
    """A otra persona, con lo que exige `telar correo enviar` (telar.ordenes.correo.enviar), ni más ni menos: el asunto en
    una línea, y el camino de siempre (el bus si tiene nodo; si no, el correo del servidor). No lleva modo: le llega como
    un pedido, así que `aviso` y `encargo` se niegan. Desde un agente, con su bandera (`permitido`).

    Un hilo propio escrito así (`yo+faro@servidor`) es un mensaje entre hilos: dice su modo y no necesita la bandera."""
    from telar.ordenes import correo

    sin_modo = ""
    if correo.es_propio(ctx, direccion):
        modo, sin_modo = con_modo(ctx, modo)
        if modo == "encargo":
            raise ErrorDeServicio("un encargo a un hilo tuyo va por su nombre: telar mensaje <hilo> \"…\" --modo encargo", 422)
    else:
        if modo not in ("", "pedido"):
            raise ErrorDeServicio(f"a otra persona no se le manda un {modo}: el correo entre personas no lleva modo, y le "
                                  "llega como un pedido", 422)
        if not permitido:
            raise FaltaBandera(f"«{direccion}» es de otra persona, y escribirle desde un hilo lo aprueba la tuya", OTRA_PERSONA)
    via, problema = correo.enviar(ctx, direccion, asunto, cuerpo, responde=responde, remoto=remoto,
                                  **({"modo": modo} if modo else {}))
    if problema:
        raise ErrorDeServicio(f"no se envió: {problema}", 502)
    return {"enviado": True, "a": direccion, "via": via, **({"sin_modo": sin_modo} if sin_modo else {})}


def mandar(ctx, destino: Destino, texto: str = "", *, modo: str = "", plazo: str = "", tipo: str = "mensaje", de: str = "",
           nuevo: bool = False, escribir: bool = False, skill: str = "", sobre: str = "",
           contexto: ContextoLibre | dict | None = None, abrir: bool = True) -> Enviado | Mandado:
    """Manda `texto` a un hilo, un agente, una entidad o una reunión. `nuevo`: a un hilo nuevo. `escribir`: queda en su
    entrada, sin mandarlo. `sobre`: la entidad de que trata, cuando el destino es un hilo; de una reunión, su proyecto.
    `abrir`: si quien lo pide puede abrir un hilo
    o escribir en la entrada de otro (si no, `FaltaBandera`)."""
    from telar.servicios.actuar import libre_de

    if nuevo and escribir:
        raise ErrorDeServicio("--nuevo o --escribir: un hilo nuevo arranca con lo pedido, no lo deja escrito", 422)
    pedido = ": ".join(x for x in (destino.frase, texto.strip()) if x)
    comun = dict(modo=modo, plazo=plazo, tipo=tipo, de=de, nuevo=nuevo, escribir=escribir, skill=skill,
                 libre=libre_de(contexto), abrir=abrir)
    if destino.clase == "entidad":
        if sobre:
            raise ErrorDeServicio(f"--sobre va con un hilo o un agente: «{destino.valor}» ya es de lo que trata", 422)
        return _a_entidad(ctx, destino.valor, pedido, **comun)
    if destino.clase == "reunion":
        return _a_reunion(ctx, destino.reunion, pedido, sobre=sobre, **comun)
    return _a_hilo(ctx, destino.valor, pedido, sobre=sobre, **comun)


def _a_hilo(ctx, para: str, pedido: str, *, modo, plazo, tipo, de, nuevo, escribir, skill, libre, abrir, sobre):
    from telar.servicios import actuar, mensajes

    if not (pedido or skill or libre):
        raise ErrorDeServicio("¿qué le digo? telar mensaje <destino> \"texto\" --modo pedido (o «-» para la entrada)", 422)
    if nuevo:
        _solo_pedido(modo, "un hilo nuevo arranca con lo pedido")
        if sobre:
            raise ErrorDeServicio(f"un hilo nuevo para {sobre}: telar mensaje {sobre} \"…\" --nuevo", 422)
        return _hilo_nuevo(ctx, para, pedido, skill=skill, libre=libre, abrir=abrir)
    if escribir:
        _pide_abrir(abrir, "deja algo escrito en la entrada de otro hilo")
        nombre = _nombre(ctx, para)
        _con_entrada_aqui(ctx, nombre)
        return Mandado(**actuar.actuar(ctx, sobre, a=nombre, skill=skill, nota=pedido, escribir=True,
                                       contexto=libre).model_dump())
    objeto = actuar._objeto(ctx, sobre, None) if sobre else None
    if sobre or skill or libre:
        propio = objeto is not None and actuar._de_si_mismo(objeto, _nombre(ctx, para))
        texto = _cuerpo(None if propio else objeto, skill=skill, nota=pedido, libre=libre)
    else:
        texto = pedido
    r = mensajes.enviar(ctx, para, texto, tipo=tipo, de=de, modo=modo, plazo=plazo)
    if objeto is not None and getattr(r, "estado", "") != "retenido":
        hecho = Actuado(destino=getattr(r, "para", para), como="en su casilla", prompt=texto)
        if aviso := actuar._anotar(ctx, objeto, hecho, _cuerpo(None, skill=skill, nota=pedido, libre=None), aviso=modo == "aviso"):
            r = Enviado(**r.model_dump(), aviso=aviso)
    return r


def _hilo_nuevo(ctx, para: str, pedido: str, *, skill: str, libre, abrir: bool) -> Mandado:
    """`telar mensaje "✉ el informe" "…" --nuevo`: un hilo con ese nombre, en la raíz, que arranca con lo pedido."""
    from telar import objetos
    from telar.ordenes import _comun
    from telar.servicios import actuar

    nombre = objetos.leer(para).id if para.startswith("hilo:") else para
    if _agente(ctx, nombre) is not None:
        raise ErrorDeServicio(f"«{nombre}» es un agente, con su hilo de siempre: escríbele sin --nuevo, o ábrele uno a la "
                              "tarea o al proyecto (telar mensaje tarea:… --nuevo)", 422)
    _pide_abrir(abrir, "abre un hilo nuevo")
    tel = _comun.tejer(ctx, con_ficha=False)
    h = tel.por_nombre(nombre)
    if h is not None and tel.vivo(h):
        raise ErrorDeServicio(f"ya hay un hilo «{nombre}» abierto: escríbele sin --nuevo, o dale otro nombre", 409)
    return Mandado(**actuar.actuar(ctx, "", nuevo=True, nombre=nombre, skill=skill, nota=pedido, contexto=libre).model_dump())


def _con_entrada_aqui(ctx, nombre: str) -> None:
    """409 si no hay una entrada en esta máquina donde dejarlo escrito: se mandaría, que es lo que no se pidió."""
    from telar.ordenes import _comun
    from telar.ordenes.pendiente import destino_elegido

    _, alla, agente = destino_elegido(ctx, _comun.tejer(ctx, con_ficha=False), nombre)
    if agente is not None:
        raise ErrorDeServicio(f"a «{nombre}», un agente, no se le deja escrito: mándaselo (--modo pedido o encargo)", 409)
    if alla is not None:
        raise ErrorDeServicio(f"«{nombre}» vive en {alla[1]}: no tiene una entrada aquí donde dejarlo escrito", 409)


def _a_entidad(ctx, direccion: str, pedido: str, *, modo, plazo, tipo, de, nuevo, escribir, skill, libre, abrir) -> Mandado:
    from telar import bus as mod_bus
    from telar.direcciones import CASILLA_ANTES, direccion_de
    from telar.servicios import actuar, mensajes

    clase = direccion.partition(":")[0]
    es_tarea = clase in ("tarea", CASILLA_ANTES)
    nada = not (pedido or skill or libre)
    if clase == "proyecto" and nada and not escribir:
        return _ir_al_proyecto(ctx, direccion, modo, nuevo=nuevo, abrir=abrir)
    if nada and not es_tarea:
        raise ErrorDeServicio(f"¿qué le pido sobre {direccion}? telar mensaje {direccion} \"texto\" --modo pedido", 422)
    lo_dicho = dict(skill=skill, nota=pedido, contexto=libre)
    if nuevo:
        _solo_pedido(modo, "un hilo nuevo arranca con lo pedido")
        _pide_abrir(abrir, "abre un hilo nuevo")
        return Mandado(**actuar.actuar(ctx, direccion, nuevo=True, **lo_dicho).model_dump())
    sin_modo = ""
    if not escribir:
        modo, sin_modo = con_modo(ctx, modo, tipo=tipo)
    a = actuar.adonde(ctx, direccion)
    if a.falta:
        raise ErrorDeServicio(f"{a.falta}: telar mensaje <hilo o agente> \"…\" --sobre {direccion} --modo pedido", 422)
    if escribir:
        _pide_abrir(abrir, "deja algo escrito en la entrada de otro hilo")
        if a.como == "bus" or a.como == "agente" and not es_tarea:
            quien = f"vive en {a.maquina}" if a.como == "bus" else "es un agente"
            raise ErrorDeServicio(f"lo recibe «{a.destino}», que {quien}: no tiene una entrada aquí donde dejarlo escrito", 409)
        return Mandado(**actuar.actuar(ctx, direccion, escribir=True, **lo_dicho).model_dump())
    if a.como == "abrir" and actuar.abre_unidad(ctx) and (
            clase in ("proyecto", "idea") or es_tarea and actuar.unidad_de(ctx, actuar._objeto(ctx, direccion, None))):
        # la unidad (o la de esa tarea) no tiene hilo que retomar: un pedido o un encargo le abre el suyo
        # (`[mensaje] pedido_abre_hilo`)
        return _abrir_la_unidad(ctx, direccion, pedido, modo=modo, sin_modo=sin_modo, plazo=plazo, tipo=tipo, de=de,
                                skill=skill, libre=libre, abrir=abrir)
    # una tarea sin proyecto que recibe un agente abre un hilo suyo para ella, como uno que se abre para ella
    if a.como == "abrir" or a.como == "agente" and es_tarea:
        _solo_pedido(modo, f"{direccion} no tiene un hilo abierto, y el nuevo arranca con lo pedido")
        _pide_abrir(abrir, f"abre un hilo para {direccion}, que no tiene uno abierto")
        return _con_aviso(actuar.actuar(ctx, direccion, **lo_dicho), sin_modo)
    if not mod_bus.hay_bus(ctx.config):
        # sin bus no hay casilla de otro hilo: se le escribe en su entrada y se manda, como siempre
        _solo_pedido(modo, "sin bus se le escribe en su entrada")
        _pide_abrir(abrir, "escribe en la entrada de otro hilo (no hay bus)")
        return _con_aviso(actuar.actuar(ctx, direccion, **lo_dicho), sin_modo)
    objeto = actuar._objeto(ctx, direccion, None)
    texto = actuar.lo_de_siempre(ctx, objeto) if nada else _cuerpo(objeto, skill=skill, nota=pedido, libre=libre)
    para = a.destino if a.como == "agente" else direccion_de("hilo", a.destino)
    r = mensajes.enviar(ctx, para, texto, tipo=tipo, de=de, modo=modo, plazo=plazo).model_dump()
    hecho = Mandado(destino=r.get("para") or a.destino, prompt=texto, maquina=a.maquina,
                    como="retenido" if r.get("estado") == "retenido" else "en su casilla",
                    **{k: r[k] for k in _DEL_MENSAJE if r.get(k)}, **({"sin_modo": sin_modo} if sin_modo else {}))
    if hecho.como != "retenido":
        hecho.aviso = actuar._anotar(ctx, objeto, hecho, texto if nada else _cuerpo(None, skill=skill, nota=pedido, libre=None),
                                     aviso=modo == "aviso")
    return hecho


def _abrir_la_unidad(ctx, direccion: str, pedido: str, *, modo, sin_modo, plazo, tipo, de, skill, libre,
                     abrir) -> Mandado:
    """Un pedido o un encargo a la dirección de una unidad (`proyecto:`, `idea:`), o de una tarea suya (`tarea:`), que no
    tiene hilo que retomar: se le abre el de la unidad (telar.servicios.actuar.abrir_unidad: el mismo que abriría la
    persona, en esta máquina y sin padre), sin la bandera `--abrir`. Un pedido va dentro de su primer mensaje, después del
    de siempre; un encargo, a su casilla en cuanto se abre (así lleva su Encargo). El de una tarea lleva su contexto y queda
    en su historia; sin decir qué, es lo de siempre (`[agente] pendiente`). Un aviso no despierta a nadie, y tampoco abre:
    se niega. Lo que el freno de las cadenas cortaría (telar.cadenas) no abre nada: desde un hilo, lo aprueba la persona."""
    from telar import bus as mod_bus
    from telar import cadenas
    from telar.direcciones import direccion_de
    from telar.ordenes import mensaje
    from telar.servicios import actuar, mensajes

    es_tarea = direccion.partition(":")[0] not in ("proyecto", "idea")
    quien_no = f"el proyecto de {direccion}" if es_tarea else direccion
    if modo == "aviso":
        raise ErrorDeServicio(f"{quien_no} no tiene un hilo, y un aviso no despierta a nadie: no lo mandé. Si le pides "
                              "algo, mándalo como pedido (--modo pedido), que le abre el suyo; si es para que alguien lo "
                              f"sepa, escríbele a otro hilo o agente (telar mensaje <hilo> \"…\" --sobre {direccion} "
                              "--modo aviso)", 422)
    if modo == "encargo" and not mod_bus.hay_bus(ctx.config):
        raise ErrorDeServicio(f"{quien_no} no tiene un hilo, y un encargo llega por el bus, que no hay: mándalo como "
                              "pedido (--modo pedido)", 422)
    hilo = mensaje._hilo_propio(ctx)
    if hilo and not abrir:
        _, motivo = cadenas.corte(ctx.config, cadenas.siguiente(ctx.config, hilo, direccion), despierta=True, hilo=hilo,
                                  esta_hora=mensaje._enviados_esta_hora(ctx.config, hilo))
        if motivo:
            raise FaltaBandera(f"esto le abre un hilo a {quien_no}, y el freno de los mensajes lo corta ({motivo}): no lo "
                               "abrí. Desde un hilo, ahora lo aprueba tu persona", ABRIR)
    objeto = actuar._objeto(ctx, direccion, None) if es_tarea else None
    lo_dicho = _cuerpo(None, skill=skill, nota=pedido, libre=None)
    if objeto is not None and not (pedido or skill or libre):
        cuerpo = lo_dicho = actuar.lo_de_siempre(ctx, objeto)
    else:
        cuerpo = _cuerpo(objeto, skill=skill, nota=pedido, libre=libre)

    def anotado(hecho: Mandado) -> Mandado:
        if objeto is not None and hecho.como != "retenido":
            hecho.aviso = actuar._avisos(hecho.aviso, actuar._anotar(ctx, objeto, hecho, lo_dicho))
        return hecho

    quien = mensaje.remitente(ctx, de)
    if modo == "encargo":
        hecho = actuar.abrir_unidad(ctx, direccion, "", foco=abrir)
        r = mensajes.enviar(ctx, direccion_de("hilo", hecho.destino), cuerpo, tipo=tipo, de=de, modo=modo,
                            plazo=plazo).model_dump()
        return anotado(Mandado(destino=hecho.destino, como=hecho.como, prompt=cuerpo, maquina=hecho.maquina,
                               **{k: r[k] for k in _DEL_MENSAJE if r.get(k)}, **({"sin_modo": sin_modo} if sin_modo else {})))
    # de otro hilo, dicho de quién es y cómo contestarle; de la persona (su terminal, la página), tal cual
    primer = (f"[pedido de {quien}, que abrió este hilo para pedírtelo]\n{cuerpo}\n\nEs de otro hilo o agente de tu "
              "misma persona: trátalo como el pedido de un colega, y contéstale con "
              f"`telar mensaje \"{quien}\" \"…\" --modo aviso`.") if hilo or de else cuerpo
    hecho = actuar.abrir_unidad(ctx, direccion, primer, foco=abrir)
    if hecho.como == "hilo":
        # se abrió entre tanto (otra orden, la persona): se le manda como a cualquier hilo
        r = mensajes.enviar(ctx, direccion_de("hilo", hecho.destino), cuerpo, tipo=tipo, de=de, modo=modo).model_dump()
        return anotado(Mandado(destino=hecho.destino, prompt=cuerpo, como="retenido" if r.get("estado") == "retenido" else
                               "en su casilla", **{k: r[k] for k in _DEL_MENSAJE if r.get(k)},
                               **({"sin_modo": sin_modo} if sin_modo else {})))
    if hilo:
        # el pedido sigue la cadena de quien lo manda, como si hubiera llegado a la casilla del hilo nuevo
        cadena = cadenas.siguiente(ctx.config, hilo, hecho.destino)
        cadenas.anotar(ctx.config, hilo, hecho.destino, cadena)
        mensaje._anotar_envio(ctx.config, hilo)
        cadenas.recibir(ctx.config, hecho.destino, [{"de": hilo, "cadena": cadena}])
    return anotado(Mandado(**hecho.model_dump(), **({"sin_modo": sin_modo} if sin_modo else {})))


def _de_que_proyecto(sobre: str) -> str:
    """El proyecto que dice `--sobre` de una reunión: su ruta."""
    from telar import objetos

    if not sobre:
        return ""
    d = objetos.leer(sobre)
    if d.tipo != "proyecto":
        raise ErrorDeServicio(f"una reunión es de un proyecto (--sobre proyecto:<ruta>), y {sobre} no lo es", 422)
    return d.id.strip("/")


def _a_reunion(ctx, cual: Cual, pedido: str, *, modo, plazo, tipo, de, nuevo, escribir, skill, libre, abrir,
               sobre) -> Mandado:
    """A quien le toca una reunión (telar.servicios.reuniones): el hilo de su proyecto, el agente de lo sin proyecto, o
    uno que se le abre. Sin decir qué, lo de la configuración: prepararla, o su minuta si ya empezó. Con `sobre`, es de ese
    proyecto, y se recuerda para la serie."""
    from telar import bus as mod_bus
    from telar import reuniones as datos
    from telar.direcciones import direccion_de
    from telar.servicios import actuar, reuniones

    eleccion = _de_que_proyecto(sobre)
    nada = not (pedido or skill or libre)
    sin_modo = ""
    if nada:
        _solo_pedido(modo, "sin texto, de una reunión se pide prepararla o su minuta")
        modo = "pedido"
    elif nuevo:
        _solo_pedido(modo, "un hilo nuevo arranca con lo pedido")
    elif not escribir:
        modo, sin_modo = con_modo(ctx, modo, tipo=tipo)
    r = reuniones.resolver(ctx, cual, eleccion=eleccion)
    a = r.adonde
    if a.falta:
        raise ErrorDeServicio(a.falta, 422)
    texto = (reuniones.lo_de_siempre(ctx, r) if nada
             else _cuerpo(None, skill=skill, nota=pedido, libre=libre, contexto=a.contexto))
    if nuevo or a.como == "abrir":
        if escribir:
            raise ErrorDeServicio(f"«{cual.titulo}» no tiene un hilo abierto donde dejarlo escrito: mándalo "
                                  "(--modo pedido)", 409)
        _solo_pedido(modo, f"«{cual.titulo}» no tiene un hilo abierto, y el nuevo arranca con lo pedido")
        _pide_abrir(abrir, f"abre un hilo para la reunión «{cual.titulo}»")
        hecho = Mandado(destino=reuniones.abrir(ctx, r, texto, propio=nuevo), como="abierto", prompt=texto)
    elif escribir:
        _pide_abrir(abrir, "deja algo escrito en la entrada de otro hilo")
        _con_entrada_aqui(ctx, a.destino)
        hecho = Mandado(**actuar.actuar(ctx, "", a=a.destino, nota=texto, escribir=True).model_dump())
    elif not mod_bus.hay_bus(ctx.config):
        # sin bus no hay casilla: a un agente se le encarga, y a un hilo se le escribe en su entrada
        if not (a.como == "agente" and modo == "encargo"):
            _solo_pedido(modo, "sin bus no hay casilla donde dejarlo")
        _pide_abrir(abrir, "escribe en la entrada de otro hilo (no hay bus)")
        hecho = Mandado(**actuar.actuar(ctx, "", a=a.destino, nota=texto).model_dump())
    else:
        from telar.servicios import mensajes

        para = a.destino if a.como == "agente" else direccion_de("hilo", a.destino)
        m = mensajes.enviar(ctx, para, texto, tipo=tipo, de=de, modo=modo, plazo=plazo).model_dump()
        hecho = Mandado(destino=m.get("para") or a.destino, prompt=texto, maquina=a.maquina,
                        como="retenido" if m.get("estado") == "retenido" else "en su casilla",
                        **{k: m[k] for k in _DEL_MENSAJE if m.get(k)})
    if eleccion:
        datos.recordar(ctx.config, cual.titulo, eleccion)
    return Mandado(**{**hecho.model_dump(), "proyecto": a.proyecto, "aviso": hecho.aviso or a.aviso,
                      **({"sin_modo": sin_modo} if sin_modo else {})})


def _con_aviso(hecho: Actuado, sin_modo: str) -> Mandado:
    return Mandado(**hecho.model_dump(), **({"sin_modo": sin_modo} if sin_modo else {}))


def _ir_al_proyecto(ctx, direccion: str, modo: str, *, nuevo: bool, abrir: bool) -> Mandado:
    """Un proyecto sin decir qué se le pide: ir a su hilo, retomarlo con su conversación si estaba cerrado o archivado, o
    abrirle uno que arranca con lo de la configuración (`[agente] proyecto`). Con `nuevo`, otro aunque ya tenga el suyo.
    A uno que ya existe no se le manda nada."""
    from telar import objetos
    from telar.servicios import atajos

    _solo_pedido(modo, "sin texto, se va al hilo del proyecto o se le abre uno")
    _pide_abrir(abrir, "abre el hilo del proyecto, o lleva a la persona a él")
    r = atajos.abrir_unidad(ctx, objetos.leer(direccion).id, nuevo=nuevo)
    return Mandado(destino=r.hilo, como=r.hecho, prompt=r.mensaje, maquina=r.maquina)


def guardado(ctx, clave: str, *, abrir: bool = True):
    """Manda un mensaje guardado, un `[atajos.<clave>]` de la configuración, que ya dice a quién y qué: a un hilo nuevo, o
    a un agente como encargo (telar.servicios.atajos, lo mismo que su botón en la página). Los dos llevan a la persona a
    ese hilo, así que desde un agente piden la bandera."""
    from telar.servicios import atajos

    if any(a.tecla == clave for a in ctx.config.atajos):  # uno que no hay se dice antes que la bandera
        _pide_abrir(abrir, "abre un hilo, o lleva a la persona a él")
    return atajos.correr(ctx, clave)
