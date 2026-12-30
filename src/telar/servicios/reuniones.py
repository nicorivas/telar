"""Una reunión como destino: de qué proyecto es, a qué hilo le toca y qué se le dice (`telar mensaje reunion:<título>`).

    from telar.servicios import reuniones
    r = reuniones.resolver(ctx, Cual("Comité", hora="15:30"))     de qué proyecto es y adónde iría, sin tocar nada
    reuniones.abrir(ctx, r, texto)                                el hilo que le falta, que arranca con eso
    reuniones.preparar(ctx, "Comité", "15:30", preguntar=True)    lo que hace la página al hacer clic en ella

De qué proyecto es lo dice, en este orden: quien manda, lo que la persona eligió antes para esa serie, o lo que se deduce
del título y los invitados si es claro (telar.reuniones). Si no es claro, no se adivina: la recibe el agente de lo sin
proyecto (`[agentes] sin_proyecto`) o, si no hay, un hilo propio «◷ HH:MM título».

Lo que no se dijo de la reunión (la hora, los invitados, la videollamada) sale del calendario, si está ahí ese día.

`preparar` es lo de `POST /reunion` y de `telar reunion`, el alias: teclea en el hilo y lleva a la persona a él. Lo de
`telar mensaje` llega por la casilla, con su modo (telar.servicios.mandar).
"""

from __future__ import annotations

import datetime as dt
import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from typing import NamedTuple

from telar import reuniones as datos
from telar.servicios import ErrorDeServicio
from telar.servicios.actuar import Adonde

#: la marca con que se reconoce el hilo de una reunión, y el de su minuta
MARCA = "◷"
MARCA_DESPUES = "✎"

#: palabras de título de reunión que no dicen de qué proyecto se trata
VACIAS = frozenset("""
    reunion coordinacion interna interno semanal sesion daily llamada revision seguimiento
    equipo taller actividad recordatorio kickoff presentacion cierre inicio proyecto proyectos
    internos reuniones importante vamos trabajo con para
    sobre entre desde hasta como the and with meeting sync weekly call
""".split())


class Cual(NamedTuple):
    """Una reunión, como la nombra quien manda: su título y, si los dijo, el día, la hora y los invitados."""

    titulo: str
    hora: str = ""
    #: AAAA-MM-DD; vacío, hoy
    fecha: str = ""
    asistentes: tuple[str, ...] = ()


class AdondeReunion(Adonde):
    """Lo de `Adonde`, y lo que se sabe de la reunión."""

    #: el proyecto del que es, si está claro o se recordó; vacío si no se sabe
    proyecto: str = ""
    #: salió de lo que la persona eligió antes para esta serie
    recordado: bool = False
    #: los proyectos de los que podría ser, del más probable al menos: {ruta, nombre, puntaje, motivos}
    candidatos: list[dict] = []
    hora: str = ""
    fecha: str = ""
    #: su id en el calendario, si se encontró
    evento: str = ""
    #: lo que no se pudo saber (no está en el calendario de ese día, el calendario no se leyó)
    aviso: str = ""


@dataclass
class Resuelta:
    """Una reunión con todo lo que hace falta para mandarle algo."""

    cual: Cual
    adonde: AdondeReunion
    enlace: str = ""
    #: sin proyecto claro, el que más se le parece: solo para vincular el hilo propio que se le abre
    conjetura: str = ""
    tel: object = field(default=None, repr=False)

    @property
    def fecha(self) -> str:
        return self.cual.fecha or dt.date.today().isoformat()


# ── lo que se lee del título y de la hora ───────────────────────────────────────────

def _plano(texto: str) -> str:
    return unicodedata.normalize("NFD", texto).encode("ascii", "ignore").decode().lower()


def palabras(texto: str) -> set[str]:
    """Las palabras con peso de un texto: sin tildes, en minúscula, de cuatro letras o más."""
    return {p for p in re.split(r"[^a-z0-9]+", _plano(texto)) if len(p) >= 4 and p not in VACIAS}


def proyecto_para(titulo: str, unidades: list[str], vivos: set[str] = frozenset()) -> str:
    """La unidad del perfil que más se parece al título, o "" si ninguna: una conjetura, no una deducción.

    Cuenta las palabras del título que aparecen en el nombre de la carpeta, pesando cada
    una por lo rara que es: «aurora» en cinco carpetas vale menos que «cordillera» en una.
    Entre empates gana la que tiene un hilo vivo y después la que va primero en `unidades`,
    que viene en el orden del perfil.
    """
    buscadas = palabras(titulo)
    if not buscadas:
        return ""
    de_cada = {u: palabras(Path(u).name.replace("-", " ").replace("_", " ")) for u in unidades}
    frecuencia: dict[str, int] = {}
    for ps in de_cada.values():
        for p in ps:
            frecuencia[p] = frecuencia.get(p, 0) + 1
    mejor, mejor_clave = "", None
    for i, u in enumerate(unidades):
        comunes = buscadas & de_cada[u]
        if not comunes:
            continue
        puntaje = sum(1 / frecuencia[p] for p in comunes)
        clave = (puntaje, Path(u).name in vivos, -i)
        if mejor_clave is None or clave > mejor_clave:
            mejor, mejor_clave = u, clave
    return mejor


def mensaje(plantilla: str, *, titulo: str, hora: str, fecha: str = "", enlace: str = "",
            proyecto: str = "") -> str:
    """La plantilla de `[agente] reunion`, llena. Un marcador desconocido queda tal cual."""
    valores = {"titulo": titulo, "hora": hora, "fecha": fecha, "enlace": enlace, "proyecto": proyecto}
    texto = re.sub(r"\{(\w+)\}", lambda m: valores.get(m.group(1), m.group(0)), plantilla)
    if not proyecto:
        texto = re.sub(r"\s*·\s*proyecto:\s*$", "", texto)
    return texto.strip()


def empezo(fecha: str, hora: str, ahora: dt.datetime | None = None) -> bool:
    """Si el evento de `fecha` (AAAA-MM-DD, "" es hoy) a esa `hora` ya empezó."""
    ahora = ahora or dt.datetime.now()
    try:
        dia = dt.date.fromisoformat(fecha) if fecha else ahora.date()
        h, m = (int(x) for x in hora.split(":"))
        return dt.datetime.combine(dia, dt.time(h, m)) <= ahora
    except ValueError:
        return False


def plantilla(config, titulo: str, despues: bool) -> tuple[str, str]:
    """Qué decirle al agente por este evento, y de dónde salió (la clave de la regla, o
    «reunion»/«minuta» si ninguna calzó)."""
    for regla in config.agenda:
        texto = regla.despues if despues else regla.antes
        if texto and re.search(regla.si, titulo, re.IGNORECASE):
            return texto, regla.clave
    return (config.agente.minuta, "minuta") if despues else (config.agente.reunion, "reunion")


def nombre_del_tab(titulo: str, hora: str, marca: str = MARCA) -> str:
    """«◷ HH:MM» y lo que distingue a la reunión: «Coordinación interna AURORA» es «AURORA».

    Cortar el título por largo dejaba justo la parte que se repite en todas las reuniones
    («Coordinación interna …») y se comía la que dice cuál es.
    """
    utiles = [w for w in re.split(r"[^\w]+", titulo) if len(w) >= 3 and _plano(w) not in VACIAS]
    corto = " ".join(utiles) or titulo
    if len(corto) > 24:
        corto = corto[:23] + "…"
    return " ".join(x for x in (marca, hora, corto) if x)


def _con_hora(hora: str) -> str:
    if not re.fullmatch(r"([01]?\d|2[0-3]):[0-5]\d", hora):
        raise ErrorDeServicio(f"«{hora}» no es una hora HH:MM", 422)
    return hora


def _lo_que_se_le_dice(ctx, titulo: str, hora: str, *, fecha: str, enlace: str, proyecto: str, evento: str,
                       despues: bool) -> tuple[str, str]:
    """Lo que dice la configuración para esta reunión, lleno, y la regla de donde salió."""
    molde, regla = plantilla(ctx.config, titulo, despues)
    texto = mensaje(molde, titulo=titulo, hora=hora, fecha=fecha, enlace=enlace, proyecto=proyecto)
    if evento:
        # con el id del evento, el agente puede dejarle su nota y el dashboard la muestra en él
        texto += f" · evento: {evento}"
    return texto, regla


# ── de qué proyecto es ──────────────────────────────────────────────────────────────

def _es_proyecto(destino: str) -> bool:
    return bool(destino) and destino != "gestion" and not destino.startswith("nuevo:")


def _unidades(ctx) -> list[str]:
    from telar import lectura

    return list(lectura.indice(ctx.perfil, ctx.config.raiz)) if ctx.perfil else []


def deducir(ctx, titulo: str, asistentes, unidades: list[str], *, eleccion: str = "") -> tuple[str, bool, list[dict]]:
    """(de qué es, si se recordó, los candidatos). De qué es: la ruta de un proyecto, «gestion» (lo sin proyecto),
    «nuevo:Nombre», o "" si no está claro."""
    if _es_proyecto(eleccion) and eleccion not in unidades:
        raise ErrorDeServicio(f"«{eleccion}» no es un proyecto del perfil (telar proyectos), ni «gestion», ni "
                              "«nuevo:Nombre»", 422)
    cands = datos.candidatos(Path(ctx.config.raiz), unidades, titulo, list(asistentes))
    recordado = "" if eleccion else datos.recordado(ctx.config, titulo)
    return eleccion or recordado or datos.decidir(cands), bool(recordado), cands


def _fila(titulo: str, ruta: str) -> dict:
    """Lo que pide telar.ordenes.pendiente para encontrar o abrir el hilo de un proyecto."""
    return {"ref": f"reunion:{titulo[:30]}", "texto": titulo, "ruta": ruta, "hilo": "", "url": "", "id": ""}


def _del_calendario(ctx, cual: Cual) -> tuple[object | None, str]:
    """El evento de ese día con ese título (a esa hora, si se dijo y hay varios), o por qué no."""
    from telar import alla
    from telar.ordenes import _comun
    from telar.proveedores.calendario import NOMBRE

    fuente = ctx.config.proveedores.get(NOMBRE)
    if fuente is None or not fuente.activo:
        return None, "no hay un calendario configurado"
    _comun.asegurar_proveedores(ctx.config)
    dia = dt.date.fromisoformat(cual.fecha) if cual.fecha else dt.date.today()
    items, fallas = alla.consultar(ctx.config, [fuente], dia)
    buscado = " ".join(_plano(cual.titulo).split())
    suyos = [i for i in items if i.clase == "evento" and " ".join(_plano(i.titulo).split()) == buscado]
    if cual.hora and len(suyos) > 1:
        h, m = (int(x) for x in cual.hora.split(":"))
        suyos = [i for i in suyos if i.cuando and _local(i.cuando) == (h, m)] or suyos
    if len(suyos) > 1:
        horas = ", ".join("%d:%02d" % _local(i.cuando) for i in suyos if i.cuando)
        return None, f"hay {len(suyos)} «{cual.titulo}» el {dia} ({horas}): di cuál con --hora"
    if suyos:
        return suyos[0], ""
    return None, (f"el calendario no se pudo leer ({fallas[0]})" if fallas
                  else f"«{cual.titulo}» no está en el calendario del {dia}")


def _local(cuando: dt.datetime) -> tuple[int, int]:
    t = cuando.astimezone() if cuando.tzinfo else cuando
    return t.hour, t.minute


def resolver(ctx, cual: Cual, *, eleccion: str = "") -> Resuelta:
    """De qué proyecto es y adónde iría lo que se le mande. No toca nada."""
    from telar.ordenes import _comun, pendiente
    from telar.servicios import actuar

    if cual.hora:
        _con_hora(cual.hora)
    if cual.fecha:
        try:
            dt.date.fromisoformat(cual.fecha)
        except ValueError as e:
            raise ErrorDeServicio(f"«{cual.fecha}» no es una fecha AAAA-MM-DD", 422) from e
    evento, aviso = (None, "") if cual.hora and cual.asistentes else _del_calendario(ctx, cual)
    if evento is not None:
        hora = "" if (evento.datos or {}).get("todo_el_dia") or not evento.cuando else "%02d:%02d" % _local(evento.cuando)
        cual = cual._replace(hora=cual.hora or hora,
                             asistentes=cual.asistentes or tuple((evento.datos or {}).get("asistentes") or ()))
    unidades = _unidades(ctx)
    tel = _comun.tejer(ctx, con_ficha=False)
    destino, recordado, cands = deducir(ctx, cual.titulo, cual.asistentes, unidades, eleccion=eleccion)
    base = dict(titulo=cual.titulo, recordado=recordado, candidatos=cands, hora=cual.hora,
                fecha=cual.fecha or dt.date.today().isoformat(), evento=evento.id if evento is not None else "", aviso=aviso)
    r = Resuelta(cual, AdondeReunion(**base), enlace=(evento.url or "") if evento is not None else "", tel=tel)
    if _es_proyecto(destino):
        base.update(proyecto=destino, carpeta=destino, nuevo=True)
        h = pendiente._destino(tel, _fila(cual.titulo, destino))
        alla = pendiente._destino_remoto(ctx, _fila(cual.titulo, destino)) if h is None else None
        if h is not None and tel.vivo(h):
            r.adonde = AdondeReunion(**base, destino=h.nombre, como="hilo")
        elif h is not None:
            a = actuar._adonde_sin_ventana(ctx, tel, h, {})
            r.adonde = AdondeReunion(**{**base, "destino": h.nombre, "como": a.como, "maquina": a.maquina, "falta": a.falta})
        elif alla is not None:
            r.adonde = AdondeReunion(**base, destino=alla[0], como="bus", maquina=alla[1])
        else:
            r.adonde = AdondeReunion(**base, como="abrir")
    elif (general := pendiente._agente_general(ctx)) is not None:
        r.adonde = AdondeReunion(**base, destino=general.nombre, como="agente", nuevo=True)
    else:
        r.conjetura = "" if destino else proyecto_para(cual.titulo, unidades, set(tel.vivos))
        suyo = nombre_propio(r)
        esta = suyo in tel.vivos
        r.adonde = AdondeReunion(**base, destino=suyo if esta else "", como="hilo" if esta else "abrir",
                                 carpeta=r.conjetura, nuevo=True)
    r.adonde.contexto = contexto(r)
    return r


def contexto(r: Resuelta) -> str:
    """Lo que acompaña a lo pedido, para que quien lo reciba sepa de qué reunión se trata."""
    a = r.adonde
    partes = [f"reunión «{r.cual.titulo}»", f"{r.fecha} {r.cual.hora}".strip(),
              f"proyecto {a.proyecto}" if a.proyecto else "sin proyecto claro", f"evento {a.evento}" if a.evento else ""]
    return f"[contexto: {' · '.join(p for p in partes if p)}]"


def lo_de_siempre(ctx, r: Resuelta) -> str:
    """Lo que se le pide de una reunión cuando no se dice qué: prepararla, o su minuta si ya empezó ([agente] reunion y
    minuta, [agenda.x])."""
    if not r.cual.hora:
        raise ErrorDeServicio(f"¿a qué hora es? {r.adonde.aviso or 'en el calendario es de todo el día'}. Di --hora HH:MM, "
                              "o qué quieres pedir", 422)
    return _lo_que_se_le_dice(ctx, r.cual.titulo, r.cual.hora, fecha=r.fecha, enlace=r.enlace,
                              proyecto=r.adonde.proyecto or r.conjetura, evento=r.adonde.evento,
                              despues=empezo(r.cual.fecha, r.cual.hora))[0]


# ── el hilo ─────────────────────────────────────────────────────────────────────────

def nombre_propio(r: Resuelta) -> str:
    """El del hilo que se abre solo para esta reunión."""
    despues = bool(r.cual.hora) and empezo(r.cual.fecha, r.cual.hora)
    return nombre_del_tab(r.cual.titulo, r.cual.hora, MARCA_DESPUES if despues else MARCA)


def _con_agente(ctx) -> None:
    if not ctx.config.agente.nombre:
        raise ErrorDeServicio("no hay agente configurado: agrega [agente] nombre = \"claude-code\" a la configuración", 409)


def _con_sesion(tel) -> None:
    if tel.mux is None or not tel.viva:
        raise ErrorDeServicio(tel.aviso or "la sesión no está viva: primero telar tejer", 409)


def abrir(ctx, r: Resuelta, texto: str, *, propio: bool = False) -> str:
    """Abre el hilo que le falta a la reunión, que arranca con `texto`, y devuelve su nombre: el de su proyecto, o uno
    solo para ella si no tiene (o con `propio`)."""
    from telar.ordenes import pendiente

    _con_agente(ctx)
    _con_sesion(r.tel)
    if r.adonde.proyecto and not propio:
        fila = _fila(r.cual.titulo, r.adonde.proyecto)
        hilo, _, problema = pendiente._llevar(ctx, r.tel, pendiente._destino(r.tel, fila), fila, nuevo=False, primero=texto)
        if hilo is None:
            raise ErrorDeServicio(problema, 502)
        return hilo.nombre
    nombre = nombre_propio(r)
    if nombre in r.tel.vivos:
        raise ErrorDeServicio(f"ya hay un hilo «{nombre}» abierto: escríbele sin --nuevo", 409)
    _abrir_propio(ctx, r.tel, nombre, texto, r.adonde.proyecto or r.conjetura)
    return nombre


def _abrir_propio(ctx, tel, nombre: str, texto: str, proyecto: str) -> bool:
    """El hilo de la reunión, vinculado a su proyecto, y la persona en él. False si ya estaba: dos agentes preparando la
    misma reunión es trabajo repetido, así que se va a él sin decirle nada."""
    from telar import estado as mod_estado
    from telar.agente import ErrorDeAgente, lanzar
    from telar.mux import ErrorDeMux

    _con_sesion(tel)
    falta = nombre not in tel.vivos
    try:
        if falta:
            lanz = lanzar.nuevo(ctx.config, nombre, Path(ctx.config.raiz) / proyecto if proyecto else None, texto)
            tel.mux.crear_tab(nombre, ruta=lanz.carpeta, comando=lanz.comando, foco=True)
            if proyecto:
                mod_estado.abrir(ctx.config).vincular(nombre, proyecto)
            lanzar.anotar(ctx.config, nombre, lanz, tel.mux)
        hilo = next((h for h in tel.mux.hilos() if h.nombre == nombre), None)
        if hilo is not None:
            tel.mux.ir(hilo.id)
    except (ErrorDeMux, ErrorDeAgente) as e:
        raise ErrorDeServicio(f"no pude abrir la reunión: {e}", 502) from e
    return falta


# ── el clic de la página, y el alias ────────────────────────────────────────────────

def preparar(ctx, titulo: str, hora: str, *, fecha: str = "", enlace: str = "", evento: str = "", asistentes=(),
             proyecto: str = "", preguntar: bool = False, donde: bool = False, hilo_nuevo: bool = False,
             momento: str = "") -> dict:
    """Preparar una reunión, o hacer su minuta si ya empezó (`momento`, «antes» o «despues», lo fuerza): lo escribe en el
    hilo de su proyecto y lleva a la persona a él. `proyecto`: lo que eligió ella (una ruta, «gestion» o «nuevo:Nombre»),
    que se recuerda para la serie. `preguntar`: si no está claro de cuál es, no hace nada y devuelve los candidatos."""
    from telar.ordenes import _comun, pendiente

    titulo, hora, evento, eleccion = titulo.strip(), _con_hora(hora.strip()), evento.strip(), proyecto.strip()
    _con_agente(ctx)
    tel = _comun.tejer(ctx, con_ficha=False)
    unidades = _unidades(ctx)
    destino, recordado, cands = deducir(ctx, titulo, asistentes, unidades, eleccion=eleccion)
    general = None if hilo_nuevo else pendiente._agente_general(ctx)
    if not destino and preguntar and not hilo_nuevo:
        return {"hecho": "preguntar", "candidatos": cands, "gestion": general.nombre if general else "",
                "titulo": titulo, "hora": hora}
    # sin deducción ni elección: el agente general si hay, o un hilo propio con la unidad parecida
    suyo = destino if _es_proyecto(destino) else "" if destino else proyecto_para(titulo, unidades, set(tel.vivos))
    despues = momento == "despues" or (momento != "antes" and empezo(fecha, hora))
    texto, regla = _lo_que_se_le_dice(ctx, titulo, hora, fecha=fecha or dt.date.today().isoformat(), enlace=enlace,
                                      proyecto=suyo, evento=evento, despues=despues)
    nombre = nombre_del_tab(titulo, hora, MARCA_DESPUES if despues else MARCA)
    r = {"hilo": nombre, "proyecto": suyo, "mensaje": texto, "hecho": "nada (--donde)" if donde else "",
         "momento": "despues" if despues else "antes", "regla": regla, "candidatos": cands,
         "destino": destino, "recordado": recordado}
    if eleccion and not eleccion.startswith("nuevo:") and not donde:
        datos.recordar(ctx.config, titulo, eleccion)

    # un proyecto con su hilo: la reunión se trabaja ahí, donde está el contexto
    if _es_proyecto(destino) and not hilo_nuevo:
        fila = _fila(titulo, destino)
        h = pendiente._destino(tel, fila)
        r["hilo"] = h.nombre if h else Path(destino).name
        return r if donde else _al_proyecto(ctx, tel, h, fila, texto, r)
    if destino.startswith("nuevo:"):
        r["mensaje"] = texto = (
            f"Proyecto nuevo «{destino[6:].strip()}»: créalo con el estándar de su repositorio (el arquetipo de proyecto, "
            f"su README y su lugar en el índice) y trabaja ahí lo que sigue. {texto}")
    # el agente que recibe lo sin proyecto (`[agentes] sin_proyecto`): se le encarga
    if general is not None and not _es_proyecto(destino):
        r.update(hilo=general.nombre, agente=general.clave)
        if not donde:
            from telar.servicios import encargos

            r["hecho"] = f"encargado a {general.nombre} ({encargos.encargar_y_ir(ctx, general, texto).estado})"
        return r
    if not donde:
        r["hecho"] = "abierto" if _abrir_propio(ctx, tel, nombre, texto, suyo) else "ya estaba"
    return r


def _al_proyecto(ctx, tel, destino, fila: dict, texto: str, r: dict) -> dict:
    """La reunión al hilo del proyecto: el que está vivo, el dormido que se retoma, el de otra máquina
    (por el bus) o uno nuevo vinculado a la carpeta."""
    from telar import encargos
    from telar.mux import ErrorDeMux
    from telar.ordenes import pendiente

    alla = pendiente._destino_remoto(ctx, fila) if destino is None else None
    if alla is not None:
        from telar import bus as mod_bus

        nombre, maquina = alla
        try:
            mod_bus.enviar(ctx.config, nombre, texto, de="el dashboard", tipo="persona")
        except mod_bus.ErrorDeBus as e:
            raise ErrorDeServicio(f"«{nombre}» vive en {maquina} y el bus no lo llevó: {e}", 502) from e
        return {**r, "hilo": nombre, "hecho": f"en la casilla de «{nombre}» ({maquina})"}
    _con_sesion(tel)
    hilo, creado, problema = pendiente._llevar(ctx, tel, destino, fila, nuevo=False, primero=texto)
    if hilo is None:
        raise ErrorDeServicio(problema, 502)
    try:
        tel.mux.ir(hilo.id)
        if not creado and not encargos.escribir_o_dejar(ctx, tel, hilo, texto):
            return {**r, "hilo": hilo.nombre, "hecho": encargos.EN_SU_CASILLA}
    except ErrorDeMux as e:
        raise ErrorDeServicio(f"llegué al hilo pero no pude escribirle: {e}", 502) from e
    return {**r, "hilo": hilo.nombre, "hecho": "abierto en su proyecto" if creado else "escrito en su proyecto"}
