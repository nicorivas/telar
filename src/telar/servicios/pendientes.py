"""Lo pendiente: las casillas de los documentos de los hilos (con `repo`, de todas las unidades) y,
con `proveedores`, lo que dan las fuentes declaradas (telar.ordenes.pendientes).

    from telar.servicios import pendientes
    r = pendientes.pendientes(ctx, repo=True)

`leer` da las filas con el telar de donde salieron: es lo que usa `telar objeto tarea:` para las casillas
(telar.objetos). `pendientes`, `llevar` y `casilla` son lo que entregan `telar pendientes --json`, `GET /pendientes`,
`telar pendiente`, `POST /pendiente/llevar` y `POST /pendiente/casilla`, que quedaron como alias (docs/contratos.md).
"""

from __future__ import annotations

import datetime as dt

from pydantic import BaseModel, ConfigDict, Field

from telar.servicios import ErrorDeServicio


class Pendiente(BaseModel):
    """Un pendiente, con los campos de docs/contratos.md («Una fila de tarea»), tal cual."""

    model_config = ConfigDict(extra="allow")


class Pendientes(BaseModel):
    dia: str
    raiz: str
    pendientes: list[Pendiente] = Field(default_factory=list)
    #: cuántas tareas de otros no van arriba porque todavía no toca mostrarlas (su `desde`); las de la persona van, con su día
    proximas: int = 0
    #: cuántas dejó fuera `limite`, y de qué son («4 pospuestas, 8 sin fecha»)
    cortados: int = 0
    cortadas: str = ""
    fallas: list[str] = Field(default_factory=list)


def leer(ctx, *, repo: bool = False, hechos: bool = False, proveedores: bool = False, hilo: str = "",
         mundos: tuple[str, ...] = (), fuera_de_formato: bool = False, sin_marca: bool = False):
    """(el telar, las filas, lo que no se pudo leer). `fuera_de_formato`: solo las casillas que no cumplen el formato (con su motivo); `sin_marca`: solo las que
    heredan su responsable del documento. Las dos miran todas las unidades (`repo`), y juntas, las que cumplen las dos."""
    from telar import mundos as mod_mundos
    from telar.ordenes import _comun
    from telar.ordenes.pendientes import con_formato, con_mundo, de_proveedores, juntar
    from telar.servicios import hilos as servicio_hilos
    from telar.servicios import tipos as servicio_tipos

    filtro = mod_mundos.pedidos(ctx.config, mundos)
    tel = _comun.tejer(ctx)
    filas = juntar(ctx, tel, repo=repo or fuera_de_formato or sin_marca, hechos=hechos)
    fallas: list[str] = []
    if proveedores:
        externos, fallas = de_proveedores(ctx, tel, dt.date.today())
        filas += externos
    # los códigos de las tareas que existen (una casilla que copia una tarea): si viven en otra máquina, pedirlos
    # cuesta unos segundos, y se piden solo si ya se sale a la red (`proveedores`) o si se buscan estas casillas; si
    # no, los que ya se sabían
    con_formato(filas, servicio_tipos.ids(ctx, red=proveedores or fuera_de_formato or sin_marca))
    if fuera_de_formato:
        filas = [f for f in filas if f.get("fuera_de_formato")]
    if sin_marca:
        filas = [f for f in filas if f.get("dueno_de") == "documento"]
    con_mundo(ctx.config, filas)
    filas = [f for f in filas if mod_mundos.calza(f["mundo"], filtro)]
    if hilo:
        encontrado, problema = _comun.resolver(tel, hilo)
        if encontrado is None:
            raise ErrorDeServicio(problema, 404)
        # los suyos, y los del documento de su carpeta aunque vayan con otro hilo de la misma (juntar los da una vez)
        carpeta = _comun.ruta_relativa(encontrado.ruta, tel.raiz) if encontrado.ruta else ""
        filas = [f for f in filas if f["hilo"] == encontrado.nombre
                 or (carpeta and not f.get("proveedor") and f.get("ruta") == carpeta)]
    servicio_hilos.con_trabajo(ctx, tel, filas)
    filas.sort(key=lambda f: ("trabajo" not in f, f["hilo"] or "~", f["ref"]))
    return tel, filas, fallas


def pendientes(ctx, *, limite: int = 0, **filtros) -> Pendientes:
    """Las filas de `leer` (con sus filtros), en el contrato de `telar pendientes --json`: las pospuestas de la persona con las demás,
    las de otros contadas, y lo que no cabe en `limite`, también (telar.lista_tareas)."""
    from telar import lista_tareas, mias
    from telar.ordenes.pendientes import separar

    hoy = dt.date.today()
    tel, filas, fallas = leer(ctx, **filtros)
    filas, proximas = separar(filas, hoy)
    suyas = [f for f in proximas if lista_tareas.es_suya(f)]
    filas, resto = lista_tareas.cortar(mias.primero_las_urgentes([*filas, *suyas]), limite, hoy)
    return Pendientes(dia=hoy.isoformat(), raiz=str(tel.raiz), pendientes=filas, proximas=len(proximas) - len(suyas),
                      cortados=len(resto), cortadas=lista_tareas.dice(resto, hoy), fallas=fallas)


class Llevado(BaseModel):
    """Lo que pasó (docs/contratos.md, «Las tareas: dos lugares, un tipo»): `{ref, texto, destino, …}`."""

    model_config = ConfigDict(extra="allow")


def llevar(ctx, ref: str, *, nuevo: bool = False, donde: bool = False, texto: str = "", enviar: bool = False,
           proveedor: str = "", fila: dict | None = None) -> Llevado:
    """Al hilo donde se trabaja: le pone el foco y le deja la frase escrita al agente, sin enviarla (salvo
    `enviar`); si duerme, lo retoma; sin proyecto, se le encarga al agente de `[agentes] sin_proyecto`."""
    from telar.ordenes import pendiente

    # la fila que trae quien pide (la página ya la tiene: es la de `telar pendientes`) ahorra buscarla, que es pedir
    # las tareas del proveedor, a veces por el bus (~2 s). Solo si es la de ese pendiente; si no, se busca
    if not (isinstance(fila, dict) and fila.get("ref") == ref and (not proveedor or fila.get("proveedor") == proveedor)):
        fila = None
    datos, _ = pendiente.llevar(ctx, ref, nuevo=nuevo, donde=donde, texto=texto, enviar=enviar, proveedor=proveedor,
                                fila=fila)
    return Llevado(**datos)


def casilla(ctx, ref: str, *, hecho: bool = False, responsable: str | None = None, linea: bool = False,
            esperado: str = "", proveedor: str = "") -> Llevado:
    """Una casilla en su documento: marcarla hecha, cambiar quién la hace o ubicarla. Con `esperado` (el
    texto que se vio), no se toca si el documento cambió."""
    from telar.ordenes import pendiente

    datos, _ = pendiente.en_su_documento(ctx, ref, hecho=hecho, responsable=responsable, linea=linea,
                                         esperado=esperado, proveedor=proveedor)
    return Llevado(**datos)
