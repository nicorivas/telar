"""El día en una pantalla: la agenda, quién te espera, qué está por hacer y cuánto llevas.

    from telar.servicios import hoy
    dia = hoy.hoy(ctx)                       # hoy, consultando los proveedores
    dia = hoy.hoy(ctx, dia=date(2026, 10, 8), local=True)

Lo usan `telar hoy` (telar.ordenes.hoy) y `GET /hoy` (telar.api). La forma es la de
docs/contratos.md, «telar hoy --json».
"""

from __future__ import annotations

import datetime as dt

from pydantic import BaseModel, ConfigDict, Field

from telar.modelo import Atencion

__all__ = ["Hoy", "Fila", "HiloEnAtencion", "Proveedores", "Tiempo", "hoy", "DIAS", "LLAMAN"]

DIAS = ("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")

#: Las atenciones que piden algo de la persona, en el orden en que lo piden.
LLAMAN = (Atencion.ESPERA, Atencion.TERMINO, Atencion.TRABAJANDO)


class Fila(BaseModel):
    """Un pendiente o un evento de la agenda. Los campos que no se nombran aquí (los que agrega cada
    proveedor: `fin`, `lugar`, `asistentes`…) viajan igual."""

    model_config = ConfigDict(extra="allow")

    texto: str
    ref: str = ""
    hilo: str = ""
    en_curso: bool = False
    hecho: bool = False
    id: str = ""
    origen: str = ""
    cuando: str | None = None
    clase: str = ""
    #: a qué parte de la vida pertenece (telar.mundos, `[mundos]`); "" si no calza en ninguna o no se declaran
    mundo: str = ""


class HiloEnAtencion(BaseModel):
    """Un hilo que pide algo (te espera, terminó, trabaja): el de `telar hilos --json`, sin su ficha."""

    model_config = ConfigDict(extra="allow")

    nombre: str
    atencion: str
    vivo: bool = False


class Tiempo(BaseModel):
    total: float = 0.0
    hilos: dict[str, float] = Field(default_factory=dict)


class Proveedores(BaseModel):
    declarados: list[str] = Field(default_factory=list)
    fallas: list[str] = Field(default_factory=list)


class Hoy(BaseModel):
    """El día. `agenda` es None si no se consultó a nadie (`local`, o ningún proveedor declarado), y
    una lista vacía si se consultó y no hay nada con hora. `del_repo`: no hay hilos vinculados, y los
    pendientes salen de todas las unidades del repositorio."""

    ahora: str
    dia: str
    fecha: str
    semana: int
    local: bool
    agenda: list[Fila] | None
    atencion: list[HiloEnAtencion]
    pendientes: list[Fila]
    tiempo: Tiempo
    proveedores: Proveedores
    del_repo: bool = False
    #: las tareas que todavía no toca mostrar (`aparece`, su `desde`, es después de este día): no están en `pendientes`, y se
    #: dan aparte para poder decir cuántas son y mostrarlas si se piden
    proximas: list[Fila] = Field(default_factory=list)
    #: las que se cerraron por deducción y nadie ha confirmado (`cierre`): ya no están pendientes; piden que alguien las mire
    cierres: list[Fila] = Field(default_factory=list)
    #: las que están en «algún día» (`algun_dia`): abiertas, sin fecha ni nadie que las mueva. La lista las cuenta al pie
    algun_dia: list[Fila] = Field(default_factory=list)


def _casillas(ctx, tel) -> tuple[list[dict], bool]:
    """Las casillas de los documentos, y si salen de todo el repositorio: sin ningún hilo vinculado, la pantalla que debería
    mostrar el día salía vacía teniendo los documentos delante; se cae al repositorio y se dice que es eso."""
    from telar.ordenes import pendientes as orden_pendientes

    filas, del_repo = orden_pendientes.juntar(ctx, tel), False
    if not filas:
        filas = orden_pendientes.juntar(ctx, tel, repo=True)
        del_repo = bool(filas)
    filas.sort(key=lambda f: (f["hilo"] or "~", f["ref"]))
    return filas, del_repo


def filas_de(ctx, direcciones, dia: dt.date | None = None) -> tuple[list[dict], list[dict] | None, str]:
    """Cómo quedaron en el día unas tareas (`tarea:T84`): (las filas que siguen, las casillas, por qué no se pudo). La que
    no está entre las filas ya no es del día (se hizo, se pospuso, se borró). Si una de ellas es una casilla, van las de
    todos los documentos, que es lo que se lee de una vez; si no, None. Cada fila es igual a la de `hoy`; la que todavía no toca
    mostrar viene con las demás, y se reconoce por su `aparece`; la que se cerró por deducción, por su `cierre`; la de algún día, por `algun_dia`."""
    from telar.direcciones import es_casilla
    from telar.objetos import leer
    from telar.ordenes import _comun
    from telar.ordenes import pendientes as orden_pendientes
    from telar.servicios import hilos as servicio_hilos
    from telar.servicios import tipos as servicio_tipos

    pedidas = set(direcciones)
    de_documento = {d for d in pedidas if es_casilla(leer(d))}
    tel = _comun.tejer(ctx)
    casillas = _casillas(ctx, tel)[0] if de_documento else None
    filas: list[dict] = []
    if pedidas - de_documento:
        from telar.proveedores import Reparo
        from telar.proveedores.tareas import nombre_de

        del_tipo = tuple({nombre_de(ctx.config), *(p.nombre for p in ctx.config.proveedores_activos()
                                                   if p.opciones.get("tipo") == "tipo")})
        externos, fallas = orden_pendientes.de_proveedores(ctx, tel, dia or dt.date.today(), solo=del_tipo, aparte=True)
        # un archivo que no se entiende no obliga a releer el día en cada cambio, salvo que sea el de una de estas
        ids = [str(leer(d).id) for d in pedidas - de_documento]
        if any(not isinstance(f, Reparo) or any(i in f for i in ids) for f in fallas):
            return [], None, "; ".join(fallas)
        filas = [f for f in externos if f.get("direccion") in pedidas]
    juntas = [*filas, *(casillas or [])]
    orden_pendientes.con_formato(juntas, servicio_tipos.ids(ctx))
    orden_pendientes.con_mundo(ctx.config, juntas)
    servicio_hilos.con_trabajo(ctx, tel, juntas)
    return filas, casillas, ""


def hoy(ctx, dia: dt.date | None = None, local: bool = False) -> Hoy:
    """El día `dia` (por defecto, hoy). Con `local`, sin salir a la red: solo lo que hay en disco."""
    from telar.ordenes import _comun
    from telar.ordenes import pendientes as orden_pendientes

    ahora = dt.datetime.now()
    dia = dia or ahora.date()
    tel = _comun.tejer(ctx)

    llaman = [h for h in tel.hilos if h.atencion in LLAMAN]
    llaman.sort(key=lambda h: (LLAMAN.index(h.atencion), h.nombre))

    filas, del_repo = _casillas(ctx, tel)

    agenda: list[dict] | None = None
    fallas: list[str] = []
    declarados = [pr.nombre for pr in ctx.config.proveedores_activos()]
    if not local and declarados:
        externos, fallas = orden_pendientes.de_proveedores(ctx, tel, dia, aparte=True)
        # la agenda son los eventos, no todo lo que trae fecha: una tarea vence un día y no por eso
        # ocupa una hora
        def es_evento(e: dict) -> bool:
            return e.get("clase") == "evento" or (not e.get("clase") and bool(e["cuando"]))

        agenda = sorted((e for e in externos if es_evento(e)), key=lambda e: e["cuando"] or "")
        filas += [e for e in externos if not es_evento(e)]
    elif not local:
        # sin ningún proveedor también hay tareas: las que viven junto a lo suyo
        externos, fallas = orden_pendientes.de_proveedores(ctx, tel, dia, aparte=True)
        filas += externos
    # cada casilla dice si cumple el formato (`fuera_de_formato`): sin red, con los códigos de tareas que ya se sabían
    from telar.servicios import hilos as servicio_hilos
    from telar.servicios import tipos as servicio_tipos

    orden_pendientes.con_formato(filas, servicio_tipos.ids(ctx, red=not local))
    orden_pendientes.con_mundo(ctx.config, filas)
    servicio_hilos.con_trabajo(ctx, tel, filas)
    # los eventos también dicen su mundo: el que dice el evento, o el que declara su proveedor
    if agenda:
        orden_pendientes.con_mundo(ctx.config, agenda)

    from telar import lista_tareas, mias

    filas, proximas, cierres, algun_dia = lista_tareas.apartar(filas, dia)
    # las urgentes de la persona, antes que las casillas de los documentos: quien corta la lista no las deja fuera
    filas = mias.primero_las_urgentes(filas)
    tiempos = {h.nombre: round(h.tiempo, 1) for h in tel.hilos if h.tiempo}
    return Hoy(
        ahora=ahora.isoformat(timespec="seconds"),
        dia=DIAS[dia.weekday()],
        fecha=dia.isoformat(),
        semana=dia.isocalendar()[1],
        local=local,
        agenda=agenda,
        atencion=[_comun.json_hilo(h, tel, con_ficha=False) for h in llaman],
        pendientes=filas,
        proximas=proximas,
        cierres=cierres,
        algun_dia=algun_dia,
        tiempo=Tiempo(total=round(sum(tiempos.values()), 1), hilos=tiempos),
        proveedores=Proveedores(declarados=declarados, fallas=fallas),
        del_repo=del_repo,
    )
