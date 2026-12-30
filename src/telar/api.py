"""La API de telar (`telar serve`): los mismos datos que la CLI, por HTTP, desde un proceso que no se va.

Cada ruta es una cáscara alrededor de una función de `telar.servicios`, igual que la orden de la CLI
que le corresponde: la lógica vive una vez. FastAPI valida los parámetros y documenta las respuestas
con sus modelos (`/docs`, `/openapi.json`).

Por qué un proceso que se queda: lo lento de telar no es abrir un proceso sino lo que se espera de la
red (el calendario). Aquí la configuración se lee una vez (y de nuevo cuando cambia), lo interpretado
queda en memoria, y una tarea de fondo mantiene fresca la copia del calendario: quien pide `/hoy`
recibe el día sin esperar la descarga.

Escucha en un socket Unix (`<estado>/serve/telar.sock`) dentro de una carpeta solo para su dueño: en
una máquina compartida, nadie más puede leer tu día. Para probar: `curl --unix-socket <socket> http://telar/hoy`.
"""

from __future__ import annotations

import asyncio
import contextlib
import datetime as dt
import json
import logging
import os
import re
import subprocess
from pathlib import Path
from urllib.parse import quote

from fastapi import Body, Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, model_validator

from telar import __version__
from telar import aparte, cambios, solo_aqui, vigilancia
from telar.aparte import ContextoDelServicio
from telar.cli import Contexto
from telar.decisiones import entregable as mod_entregable
from telar.servicios import archivos as servicio_archivos
from telar.servicios import ErrorDeServicio, Pagina
from telar.servicios import bloques as servicio_bloques
from telar.servicios import cambios as servicio_cambios
from telar.servicios import codigos as servicio_codigos
from telar.servicios import config as servicio_config
from telar.servicios import decisiones as servicio_decisiones
from telar.servicios import esperas as servicio_esperas
from telar.servicios import buscar as servicio_buscar
from telar.servicios import hilos as servicio_hilos
from telar.servicios import hoy as servicio_hoy
from telar.servicios import resultados as servicio_resultados
from telar.servicios import tareas as servicio_tareas

log = logging.getLogger("telar.api")

#: cada cuánto se refresca lo lento (el calendario) aunque nadie lo pida, en segundos: menos que lo
#: que vale su copia (600 s por defecto), así quien pide la encuentra fresca
REFRESCO = 240.0


#: la configuración de esta máquina, leída de nuevo cuando cambia (vive en telar.aparte: el proceso aparte la lee igual)
_Contexto = ContextoDelServicio


contexto = _Contexto()


async def _refrescar() -> None:
    """Mantiene fresco lo que se baja de la red: pide el día cada tanto, como lo pediría un cliente."""
    while True:
        try:
            await asyncio.to_thread(servicio_hoy.hoy, contexto())
        except Exception as e:  # noqa: BLE001 - una vuelta que falla no detiene las siguientes
            log.warning("refresco: %s", e)
        await asyncio.sleep(REFRESCO)


#: cuánto espera, al arrancar, el primer fetch de los repositorios (segundos): que el servicio se levante antes
REPOS_PRIMERO = 20.0


async def _repos_al_dia() -> None:
    """Trae lo de arriba de cada repositorio cada `[al_dia] cada` (telar.repos_al_dia): solo las refs remotas, con
    tope; la página dice cuántos commits va atrás cada uno. Apagado (`cada = 0`), mira cada minuto si lo encendieron."""
    from telar import repos_al_dia

    await asyncio.sleep(REPOS_PRIMERO)
    while True:
        espera = 60.0
        try:
            config = contexto().config
            if repos_al_dia.cada(config) > 0:
                await asyncio.to_thread(repos_al_dia.revisar_ya, config)
                espera = max(30.0, min(repos_al_dia.cada(config), 60.0))
        except Exception as e:  # noqa: BLE001 - una vuelta que falla no detiene las siguientes
            log.warning("repos al día: %s", e)
        # se mira seguido y `revisar_ya` decide a cuál le toca: así un `cada` cambiado vale sin reiniciar
        await asyncio.sleep(espera)


@contextlib.asynccontextmanager
async def _vida(_app: FastAPI):
    tareas = [asyncio.create_task(_refrescar()), asyncio.create_task(_repos_al_dia()),
              asyncio.create_task(vigilancia.girar(contexto))]
    try:
        yield
    finally:
        for tarea in tareas:
            tarea.cancel()


app = FastAPI(title="telar", version=__version__, lifespan=_vida,
              description="Los datos de telar: los mismos contratos que `telar <orden> --json`.")


@app.middleware("http")
async def _olvidar_al_cambiar(request: Request, siguiente):
    """Un pedido que cambia algo (marcar una tarea hecha, mover una fecha…) deja sin valor lo que se guardó de los
    proveedores (telar.alla, MEMORIA): antes, por si alguien pregunta mientras, y después, por lo que se haya
    consultado durante el cambio."""
    if request.method in ("GET", "HEAD", "OPTIONS"):
        ruta = request.scope["path"].removeprefix(request.scope.get("root_path") or "")
        if not CON_NUMEROS.fullmatch(ruta):
            return await siguiente(request)
        antes = _numeros()
        r = await siguiente(request)
        r.headers[CABECERA] = antes
        return r
    from telar import alla

    alla.olvidar()
    try:
        # lo que pide la página lo hace la persona, aunque el servicio se haya abierto desde la terminal de un hilo
        with cambios.como("persona"), solo_aqui.juntar() as marcas:
            r = await siguiente(request)
        r.headers[CABECERA] = _numeros()
        if marcas:  # los commits que lanzó, que terminan después: la página pregunta cómo quedaron (GET /commits)
            r.headers[solo_aqui.CABECERA] = ",".join(marcas)
        return r
    finally:
        alla.olvidar()


#: Hasta dónde iba cada colección (telar.cambios), en lo que contesta la API: `tareas=812:9f2c41ab,tareas@puerto=40:…`. En
#: una lectura, antes de leer: lo leído tiene al menos eso, y pedir `/cambios?desde=` de ahí no se salta nada. En un pedido
#: que escribe, después: la página ya cuenta con lo que ella misma hizo.
CABECERA = "X-Telar-Cambios"
#: las lecturas de las que la página sigue los números
CON_NUMEROS = re.compile(r"/(hoy|rutinas|barrido|hilos|agentes|proyectos|pendientes|esperas|espejos|ventanas|campos/subidas|repos/al-dia|resultados/[^/]+/visto|objetos/[a-z-]+:)")


def _numeros() -> str:
    try:
        return ",".join(f"{c}={m}" for c, m in cambios.numeros(contexto().config).items())
    except Exception:  # noqa: BLE001 - sin configuración no hay números, y lo pedido se contesta igual
        return ""


@app.get("/cambios", response_model=servicio_cambios.Cambios | servicio_cambios.Numeros, response_model_exclude_unset=True)
def get_cambios(coleccion: str = "", desde: int = Query(0, ge=0), serie: str = "", maquina: str = "", con: str = "",
                dia: dt.date | None = None, ctx: Contexto = Depends(contexto)):
    """Qué cambió en una colección después del número `desde`, en orden: qué, qué le pasó, quién y cuándo
    (docs/contratos.md, «Los cambios»). `serie`: la de ese número; `maquina`: lo que numeró otra. Con `todo`, no se puede
    decir (`motivo` dice por qué): hay que releer la colección, una vez, y seguir desde `hasta`. `con=filas` (solo de
    `tareas`): además, cómo quedaron las filas del día que cambiaron. Sin `coleccion`, hasta dónde va cada una."""
    if not coleccion:
        return servicio_cambios.numeros(ctx)
    return servicio_cambios.desde(ctx, coleccion, desde, serie=serie, maquina=maquina, con_filas=con == "filas", dia=dia)


@app.get("/hoy", response_model=servicio_hoy.Hoy, response_model_exclude_unset=True)
def get_hoy(dia: dt.date | None = None, local: bool = False, ctx: Contexto = Depends(contexto)):
    """El día: la agenda, quién te espera, qué está por hacer y cuánto llevas (`telar hoy --json`)."""
    return servicio_hoy.hoy(ctx, dia=dia, local=local)


#: la cabecera con que avisa, en una línea, una ruta que quedó como alias (docs/desarrollar.md, «Lo nuevo dice qué
#: reemplaza»): lo que la reemplaza
ALIAS = "X-Telar-Alias"


def _es_alias(response: Response, nuevo: str) -> None:
    """La ruta que se pidió es un alias de `nuevo`. Una cabecera es latin-1: lo que no cabe (una casilla se puede nombrar
    por su lugar, con cualquier letra en la ruta) va escapado, como en una URL."""
    response.headers[ALIAS] = quote(nuevo, safe=" /:?=&<>{}\"',@+-._~")


def _direccion_de_antes(response: Response, direccion: str) -> None:
    """`pendiente:c-1a2b3c` sigue abriendo la casilla, y avisa de su dirección de hoy."""
    from telar.direcciones import CASILLA_ANTES, vigente

    if direccion.startswith(f"{CASILLA_ANTES}:"):
        _es_alias(response, vigente(direccion))


@app.get("/hilos", response_model=servicio_hilos.Hilos, response_model_exclude_unset=True)
def get_hilos(vivos: bool = False, red: bool = False, ficha: bool = True, orden: str = "",
              ctx: Contexto = Depends(contexto)):
    """Los hilos de la sesión (`telar hilos --json`). `ficha=false` no lee los documentos (más rápido);
    `red=true` suma los de las otras máquinas, del registro del bus."""
    if orden and orden not in servicio_hilos.ORDENES:
        raise HTTPException(422, f"orden: una de {', '.join(servicio_hilos.ORDENES)}")
    return servicio_hilos.hilos(ctx, vivos=vivos, red=red, con_ficha=ficha, orden=orden)


@app.get("/config", response_model=servicio_config.ConfigResuelta, response_model_exclude_unset=True)
def get_config(ctx: Contexto = Depends(contexto)):
    """La configuración resuelta de esta máquina (`telar config --json`)."""
    return servicio_config.resuelta(ctx)


@app.exception_handler(ErrorDeServicio)
async def _error_de_servicio(_req: Request, e: ErrorDeServicio):
    """Lo que no se pudo hacer, con el mismo mensaje que daría la CLI."""
    return JSONResponse(status_code=e.codigo, content={"detail": str(e), **e.datos})


# ── las tareas de un proveedor: su ficha y sus acciones ───────────────────────

class PedidoAccion(BaseModel):
    """Qué acción correr: por su número (`n`) o por su `rol` (hecha, fecha…), y lo escrito si la pide."""

    n: int | None = None
    rol: str = ""
    texto: str = ""
    proveedor: str = "tareas"
    #: la versión de la ficha que se leyó: si la tarea cambió desde entonces, 409 y no se hace
    version: str | None = None
    #: el mensaje de la acción, a este hilo o agente (su nombre) y no al de la tarea; 404 si no existe
    hilo: str = ""
    #: las relaciones elegidas para `{conexiones}` (la ficha de una lectura): [{nota, tipo, porque, titulo}]
    conexiones: list[dict] | None = None


@app.get("/tareas/{id:path}", response_model=Pagina, response_model_exclude_unset=True)
def get_tarea(id: str, response: Response, proveedor: str = "tareas", ctx: Contexto = Depends(contexto)):
    """La ficha de una tarea, con sus acciones. Alias de `GET /objetos/tarea:<id>/ficha`."""
    _es_alias(response, f"GET /objetos/tarea:{id}/ficha")
    return servicio_tareas.ficha(ctx, id, proveedor)


@app.post("/tareas/{id:path}/accion", response_model=servicio_tareas.AccionHecha)
def post_accion(id: str, pedido: PedidoAccion, response: Response, ctx: Contexto = Depends(contexto)):
    """Correr una acción de la ficha. El comando lo da el proveedor, nunca quien pide. Alias de
    `POST /objetos/tarea:<id>/acciones/ficha`."""
    _es_alias(response, f"POST /objetos/tarea:{id}/acciones/ficha")
    return servicio_tareas.accion(ctx, id, pedido.proveedor, n=pedido.n, rol=pedido.rol, texto=pedido.texto,
                                  version=pedido.version, hilo=pedido.hilo, conexiones=pedido.conexiones)


# ── los bloques del día ───────────────────────────────────────────────────────

@app.get("/bloques/{clave}", response_model=Pagina, response_model_exclude_unset=True)
def get_bloque(clave: str, ctx: Contexto = Depends(contexto)):
    """La página de un bloque del día (`telar vista <clave> --json`)."""
    return servicio_archivos.anotar_lienzos(servicio_bloques.pagina(ctx, clave))


@app.get("/bloques/{clave}/items/{id:path}", response_model=servicio_bloques.Detalle)
def get_item(clave: str, id: str, ctx: Contexto = Depends(contexto)):
    """El detalle de un ítem de un bloque: el cuerpo de un correo (`telar vista <clave> --item <id>`)."""
    return servicio_bloques.item(ctx, clave, id)


@app.post("/bloques/{clave}/abrir", response_model=servicio_bloques.Abierto)
def post_abrir(clave: str, mensaje: str = Body(...), nombre: str = Body(""), ctx: Contexto = Depends(contexto)):
    """Un hilo nuevo con el agente y ese mensaje, para una fila del bloque (`telar vista <clave> --abrir`)."""
    return servicio_bloques.abrir(ctx, clave, mensaje, nombre)


# ── lo que dejan las skills por día ──────────────────────────────────────────

@app.get("/resultados/{clave}", response_model=servicio_resultados.Resultado, response_model_exclude_unset=True)
def get_resultado(clave: str, dia: str = "", ctx: Contexto = Depends(contexto)):
    """Lo que una skill dejó ese día (por defecto, hoy), leído donde vive (`telar vista <clave> --json`)."""
    return servicio_resultados.leer(ctx, clave, dia)


@app.post("/resultados/{clave}/comentario", response_model=servicio_resultados.Comentario, response_model_exclude_unset=True)
def post_comentario(clave: str, dia: str = Body(...), texto: str = Body(...), ctx: Contexto = Depends(contexto)):
    """Un comentario sobre el resultado de un día, atendido donde vive (`telar vista … --comentar`)."""
    return servicio_resultados.comentar(ctx, clave, dia, texto)


@app.get("/resultados/{clave}/visto", response_model=servicio_resultados.SinVer, response_model_exclude_unset=True)
def get_visto(clave: str, ctx: Contexto = Depends(contexto)):
    """Las pasadas que la persona no ha visto y hasta cuál vio, leídas donde viven (`telar vista <clave> --sin-ver`)."""
    return servicio_resultados.sin_ver(ctx, clave)


@app.get("/resultados/{clave}/pasadas", response_model=servicio_resultados.DelDia, response_model_exclude_unset=True)
def get_pasadas(clave: str, dia: str = "", ctx: Contexto = Depends(contexto)):
    """Las pasadas de un día (por defecto, el último que hay), vistas o no, y los días que hay: para volver a ver lo que
    ya se vio. Solo lee, donde viven."""
    return servicio_resultados.del_dia(ctx, clave, dia)


@app.post("/resultados/{clave}/visto", response_model=servicio_resultados.Visto, response_model_exclude_unset=True)
def post_visto(clave: str, id: str = Body("", embed=True), mundo: str = Body("", embed=True), ctx: Contexto = Depends(contexto)):
    """Marcar vistas las pasadas hasta `id` (vacío: hasta la más nueva), donde viven (`telar vista <clave> --visto`):
    con `mundo`, lo de ese mundo y lo sin clasificar; sin él (ambos), todo."""
    return servicio_resultados.marcar_visto(ctx, clave, id, mundo)


@app.post("/resultados/{clave}/deshacer", response_model=servicio_resultados.Pedido)
def post_deshacer(clave: str, id: str = Body(...), cosa: str = Body(...), ctx: Contexto = Depends(contexto)):
    """Pedirle a quien hizo algo que lo deshaga: `id`, la pasada, y `cosa`, su lugar en ella (`hechos[0]`). Le llega como un
    mensaje de la persona, en modo pedido. 404 si ya no existe quien lo hizo; 409 si no dijo cómo se deshace."""
    return servicio_resultados.deshacer(ctx, clave, id, cosa)


@app.post("/resultados/{clave}/feedback", response_model=servicio_resultados.Dicho)
def post_feedback(clave: str, id: str = Body(...), cosa: str = Body(...), juicio: str = Body(""), texto: str = Body(""),
                  ctx: Contexto = Depends(contexto)):
    """Lo que la persona dice de algo hecho: `juicio` (debiste-preguntar | no-hacia-falta), `texto`, o los dos."""
    return servicio_resultados.feedback(ctx, clave, id, cosa, juicio=juicio, texto=texto)


# ── los tipos: objetos sobre archivos (telar.tipos), desde el índice en memoria ───────

from telar.servicios import tipos as servicio_tipos
from telar.servicios.tipos import Borrada, TareaConVersion, Tareas


class PedidoTarea(BaseModel):
    """Los parámetros de la acción (`nota`, `fecha`, `quien`…) y la versión que se leyó."""

    params: dict = {}
    version: str | None = None


@app.get("/tipos/tarea", response_model=Tareas)
def get_tareas(response: Response, abiertas: bool = True, area: str = "", proyecto: str = "", dueno: str | None = None,
               vence_hasta: str = "", mundo: list[str] | None = Query(None), ctx: Contexto = Depends(contexto)):
    """Las tareas con archivo, desde el índice, enteras. Alias de `GET /objetos/tarea:?lugar=archivo`. Filtros:
    `abiertas` (por defecto), `proyecto`, `dueno` («» es sin dueño), `vence_hasta` (AAAA-MM-DD) y `mundo` (se repite:
    los de `[mundos]`, o `sin-clasificar`); `area`, el de antes de `mundo`, se traduce."""
    _es_alias(response, "GET /objetos/tarea:?lugar=archivo")
    return servicio_tipos.lista(ctx, todas=not abiertas, area=area, proyecto=proyecto, dueno=dueno,
                                vence_hasta=vence_hasta, mundos=tuple(mundo or ()))


@app.post("/tipos/tarea", response_model=TareaConVersion)
def post_tarea_nueva(pedido: PedidoTarea, response: Response, ctx: Contexto = Depends(contexto)):
    """Una tarea nueva (`params`: `titulo` y lo que acepta telar.tipos.tarea.nueva). Alias de
    `POST /objetos/tarea:/acciones/crear`."""
    _es_alias(response, "POST /objetos/tarea:/acciones/crear")
    return servicio_tipos.crear(ctx, pedido.params)


@app.get("/tipos/tarea/{id}", response_model=TareaConVersion)
def get_tarea_tipo(id: str, response: Response, ctx: Contexto = Depends(contexto)):
    """Una tarea y su versión. Alias de `GET /objetos/tarea:<id>`."""
    _es_alias(response, f"GET /objetos/tarea:{id}")
    return servicio_tipos.obtener(ctx, id)


@app.delete("/tipos/tarea/{id}", response_model=Borrada)
def delete_tarea_tipo(id: str, response: Response, version: str | None = None, ctx: Contexto = Depends(contexto)):
    """Borra el archivo de la tarea; con `version`, solo si no cambió. Alias de
    `POST /objetos/tarea:<id>/acciones/borrar`."""
    _es_alias(response, f"POST /objetos/tarea:{id}/acciones/borrar")
    return servicio_tipos.borrar(ctx, id, version=version)


@app.post("/tipos/tarea/{id}/{accion}", response_model=TareaConVersion)
def post_tarea_accion(id: str, accion: str, pedido: PedidoTarea, response: Response, ctx: Contexto = Depends(contexto)):
    """Una acción sobre la tarea (`completar`, `reagendar`, `esperar`…), con la versión que se leyó: si el
    archivo cambió desde entonces, 409 y la versión de ahora. Alias de `POST /objetos/tarea:<id>/acciones/<accion>`."""
    _es_alias(response, f"POST /objetos/tarea:{id}/acciones/{accion}")
    return servicio_tipos.aplicar(ctx, id, accion, pedido.params, version=pedido.version)


# ── espejos, proyectos y pendientes ───────────────────────────────────────────

from telar.servicios import espejos as servicio_espejos
from telar.servicios import pendientes as servicio_pendientes
from telar.servicios import actuar as servicio_actuar
from telar.servicios import fechas as servicio_fechas
from telar.servicios import lienzos as servicio_lienzos
from telar.servicios import proyectos as servicio_proyectos


@app.get("/espejos", response_model=servicio_espejos.Espejos)
def get_espejos(ctx: Contexto = Depends(contexto)):
    """Las fotos de las otras máquinas: sus hilos, como los ve cada una (`telar espejo ver --json`)."""
    return servicio_espejos.ver(ctx)


@app.get("/proyectos", response_model=servicio_proyectos.Proyectos)
async def get_proyectos(solo: list[str] = Query([]), ctx: Contexto = Depends(contexto)):
    """Las unidades del repositorio y si tienen hilo (`telar proyectos --json`). `solo` (se repite, `proyecto:<ruta>`): esas
    y nada más, para quien ya tiene la lista. En el servicio, en el proceso aparte (telar.aparte): lee cientos de documentos
    y no le quita turno a lo demás."""
    return await aparte.correr("proyectos", ctx, solo=tuple(solo))


@app.post("/lienzo/pedir")
def post_lienzo_pedir(pedido: servicio_lienzos.Pedido, ctx: Contexto = Depends(contexto)):
    """Lo que la página de un módulo pide que telar haga por ella (`window.lienzo.pedir`): solo lo que el módulo declaró
    y la persona le concedió; si falta la concesión, un 403 con `permiso` (telar.servicios.lienzos)."""
    return servicio_lienzos.pedir(ctx, pedido.origen, pedido.orden, pedido.datos)


@app.get("/ventanas")
def get_ventanas(mundo: str = "", solo_cuantas: bool = False, ctx: Contexto = Depends(contexto)):
    """Las ventanas que los módulos piden abrir ahora en la página (`[ventanas]`), con el mundo puesto ("" ambos), y el
    «no molestar» de esta máquina (telar.servicios.ventanas). `solo_cuantas`: cuántas, sin su contenido."""
    from telar.servicios import ventanas as servicio_ventanas

    return servicio_ventanas.listar(ctx, mundo, solo_cuantas)


class PedidoVentana(BaseModel):
    modulo: str
    verbo: str
    params: dict = {}


@app.post("/ventanas/accion")
def post_ventana_accion(pedido: PedidoVentana, ctx: Contexto = Depends(contexto)):
    """Lo que corre un botón de una ventana: una consulta del módulo que la pidió, de las de su `[ventanas] acciones`.
    Un clic en la página es de la persona: si contesta (`contestar`), `por` es `persona`, diga lo que digan sus params."""
    from telar.servicios import ventanas as servicio_ventanas

    return servicio_ventanas.accion(ctx, pedido.modulo, pedido.verbo, pedido.params, por="persona")


class PedidoSilencio(BaseModel):
    si: bool


@app.post("/ventanas/silencio")
def post_ventanas_silencio(pedido: PedidoSilencio, ctx: Contexto = Depends(contexto)):
    """«No molestar» en esta máquina: ninguna ventana se abre hasta que se apague (lo que llegó, sale después)."""
    from telar.servicios import ventanas as servicio_ventanas

    return servicio_ventanas.silenciar(ctx, pedido.si)


@app.get("/permisos")
def get_permisos(ctx: Contexto = Depends(contexto)):
    """Lo que la persona le concedió o negó a cada módulo (telar.concesiones)."""
    from telar import concesiones

    return concesiones.leer(ctx.config)


@app.post("/permisos")
def post_permisos(c: servicio_lienzos.Concesion, ctx: Contexto = Depends(contexto)):
    """Anotar lo que la persona decidió sobre lo que pide un módulo: «concedido» o «negado»."""
    return servicio_lienzos.conceder(ctx, c.modulo, c.orden, c.decision)


class PedidoActuar(BaseModel):
    #: la entidad de la que se habla (su contexto va en el prompt); vacía, solo lo pedido, a quien se diga en `a`
    direccion: str = ""
    a: str = ""
    nuevo: bool = False
    skill: str = ""
    nota: str = ""
    escribir: bool = False
    #: la fila de una tarea que la página ya tiene (la de `telar hoy`): ahorra buscarlo, y nombra uno sin dirección
    fila: dict | None = None
    #: sin entidad y con `nuevo`: cómo se llama el hilo nuevo
    nombre: str = ""
    #: un texto que va entero, con sus líneas, debajo de lo pedido (lo que mostraba la pestaña de un módulo): con él,
    #: la skill y la nota son opcionales
    contexto: servicio_actuar.ContextoLibre | None = None


class PedidoAdonde(BaseModel):
    direccion: str = ""
    fila: dict | None = None


@app.post("/actuar", response_model=servicio_actuar.Actuado)
def post_actuar(p: PedidoActuar, ctx: Contexto = Depends(contexto)):
    """Una instrucción: mandarle a un hilo o a un agente lo que se pide, con el contexto de una entidad (la ventana «instrucción»)."""
    return servicio_actuar.actuar(ctx, p.direccion, a=p.a, nuevo=p.nuevo, skill=p.skill, nota=p.nota,
                                  escribir=p.escribir, fila=p.fila, nombre=p.nombre, contexto=p.contexto)


@app.post("/actuar/adonde", response_model=servicio_actuar.Adonde)
def post_actuar_adonde(p: PedidoAdonde, ctx: Contexto = Depends(contexto)):
    """Adónde iría una instrucción sobre una entidad sin decir a quién (su hilo), y su contexto. No manda nada."""
    return servicio_actuar.adonde(ctx, p.direccion, fila=p.fila)


from telar.servicios import conversar as servicio_conversar


class PedidoConversar(BaseModel):
    #: de qué cosa es la conversación: la llave de su barra en la página (`leer:<proveedor>:<id>`, `tarea:T84`)
    llave: str
    nota: str
    #: la cosa, como en la instrucción: solo van la primera vez, cuando se abre su hilo
    direccion: str = ""
    fila: dict | None = None
    contexto: servicio_actuar.ContextoLibre | None = None
    #: cómo se llama la cosa (el título del hilo nuevo) y cómo se la nombra en el encuadre («esta lectura»)
    nombre: str = ""
    sobre: str = ""


@app.get("/conversar", response_model=servicio_conversar.Ligadas)
def get_conversar(ctx: Contexto = Depends(contexto)):
    """Las cosas de la página que tienen una conversación, y en qué hilo (telar.servicios.conversar)."""
    return servicio_conversar.ligadas(ctx)


@app.post("/conversar", response_model=servicio_conversar.Conversado)
def post_conversar(p: PedidoConversar, ctx: Contexto = Depends(contexto)):
    """Lo escrito, a la conversación de una cosa: a su hilo, o a uno nuevo que queda ligado a ella."""
    return servicio_conversar.conversar(ctx, p.llave, p.nota, direccion=p.direccion, fila=p.fila, contexto=p.contexto,
                                        nombre=p.nombre, sobre=p.sobre)


@app.delete("/conversar", response_model=servicio_conversar.Soltada)
def delete_conversar(llave: str, ctx: Contexto = Depends(contexto)):
    """La cosa queda sin conversación: la próxima vez se abre otra (el hilo de antes sigue donde estaba)."""
    return servicio_conversar.soltar(ctx, llave)


class CambioDeFecha(BaseModel):
    id: str
    inicio: dt.date | None = None
    fin: dt.date | None = None
    version: str = ""


@app.post("/fecha", response_model=servicio_fechas.Fecha)
def post_fecha(cambio: CambioDeFecha, ctx: Contexto = Depends(contexto)):
    """Cambiar una fecha donde vive (`telar fecha <id> --inicio … --json`)."""
    return servicio_fechas.escribir(ctx, cambio.id, inicio=cambio.inicio, fin=cambio.fin, version=cambio.version)


@app.get("/fechas", response_model=servicio_fechas.Fechas)
def get_fechas(proyecto: str = "", desde: dt.date | None = None, hasta: dt.date | None = None,
               ctx: Contexto = Depends(contexto)):
    """Lo que tiene día, venga de donde venga (`telar fechas --json`)."""
    return servicio_fechas.lista(ctx, proyecto=proyecto, desde=desde, hasta=hasta)


@app.get("/productos")
def get_productos(ctx: Contexto = Depends(contexto)):
    """Lo que se vende y sus ideas (`telar productos --json`)."""
    from telar import productos

    return productos.listar(ctx)


@app.get("/rutinas")
def get_rutinas(ctx: Contexto = Depends(contexto)):
    """Lo que se repite, y si se hizo (`telar rutinas --json`)."""
    from telar import rutinas

    return rutinas.listar(ctx)


@app.get("/barrido")
def get_barrido(ctx: Contexto = Depends(contexto)):
    """Cuántas tareas de cada agente se revisaron hoy, y cuáles faltan (`telar barrido --json`)."""
    from telar import barrido

    return barrido.panel(ctx)


@app.get("/pendientes", response_model=servicio_pendientes.Pendientes)
async def get_pendientes(response: Response, repo: bool = False, hechos: bool = False, proveedores: bool = False, hilo: str = "",
                         limite: int = 0, mundo: list[str] | None = Query(None), fuera_de_formato: bool = False,
                         sin_marca: bool = False, ctx: Contexto = Depends(contexto)):
    """Lo pendiente en los documentos (con `repo`, de todas las unidades) y, con `proveedores`, de las
    fuentes declaradas (`telar pendientes --json`). Alias de `GET /objetos/tarea:`. `mundo` (se repite): solo los de esos mundos de `[mundos]`.
    `fuera_de_formato`: solo las casillas que no cumplen el formato; `sin_marca`: solo las que heredan su responsable
    (las dos, de todas las unidades). Lo de todas las unidades sin proveedores, en el servicio, en el proceso aparte
    (telar.aparte)."""
    _es_alias(response, "GET /objetos/tarea:")
    opciones = dict(repo=repo, hechos=hechos, proveedores=proveedores, hilo=hilo, limite=limite, mundos=tuple(mundo or ()),
                    fuera_de_formato=fuera_de_formato, sin_marca=sin_marca)
    if (repo or fuera_de_formato or sin_marca) and not proveedores:
        return await aparte.correr("pendientes", ctx, **opciones)
    return await asyncio.to_thread(servicio_pendientes.pendientes, ctx, **opciones)


# ── páginas, la ficha de un hilo y las notas del día ─────────────────────────

from telar.servicios import fichas as servicio_fichas
from telar.servicios import notas as servicio_notas
from telar.servicios import paginas as servicio_paginas


@app.get("/secciones/{clave}", response_model=Pagina, response_model_exclude_unset=True)
def get_seccion(clave: str, ctx: Contexto = Depends(contexto)):
    """El home de una sección o de un agente (`agente:<nombre>`), validado (`telar vista <clave> --json`)."""
    return servicio_archivos.anotar_lienzos(servicio_paginas.seccion(ctx, clave))


@app.get("/apps", response_model=servicio_paginas.Apps)
def get_apps(ctx: Contexto = Depends(contexto)):
    """Las apps declaradas (`telar vista --aparece apps`)."""
    return servicio_paginas.apps(ctx)


@app.get("/apps/{clave}", response_model=Pagina, response_model_exclude_unset=True)
def get_app(clave: str, ctx: Contexto = Depends(contexto)):
    """La página de una app (`telar vista <clave> --json`)."""
    return servicio_archivos.anotar_lienzos(servicio_paginas.app(ctx, clave))


@app.get("/ficha", response_model=servicio_fichas.FichaDeHilo)
def get_ficha(hilo: str, ctx: Contexto = Depends(contexto)):
    """La ficha de un hilo (`telar ficha <hilo> --json`)."""
    return servicio_fichas.ficha(ctx, hilo)


@app.get("/codigos", response_model=servicio_codigos.Codigos)
def get_codigos(hilo: str, maquina: str = "", codigo: str = "", buscar: str = "", ctx: Contexto = Depends(contexto)):
    """Los códigos que un hilo nombra y lo que es cada uno (`telar codigos <hilo> --json`); con `codigo`, también su
    detalle. Con `maquina`, los de un hilo de esa máquina, por el bus."""
    return servicio_codigos.de_hilo(ctx, hilo, maquina=maquina, codigo=codigo, buscar=buscar)


from telar.servicios import carga as servicio_carga


@app.get("/contexto", response_model=servicio_carga.CargaDeHilo)
def get_contexto(hilo: str = "", maquina: str = "", ctx: Contexto = Depends(contexto)):
    """Lo que carga el contexto de la conversación de un hilo (`telar hilo contexto <hilo> --json`): cuánto pesa y de
    qué está hecho, con rutas y tamaños. Con `maquina`, el de un hilo de esa máquina, por el bus."""
    return servicio_carga.de_hilo(ctx, hilo, maquina=maquina)


@app.get("/contexto/pieza", response_model=servicio_carga.PiezaDeContexto)
def get_contexto_pieza(hilo: str = "", conversacion: str = "", pieza: str = "", desde: int = 0, maquina: str = "",
                       ctx: Contexto = Depends(contexto)):
    """El texto de una cosa del contexto de un hilo (`telar hilo contexto <hilo> --pieza …`): lo que el modelo vio, de
    a trozos con tope. `pieza`, las de la cosa (sus `piezas` del resumen), separadas por comas."""
    return servicio_carga.pieza(ctx, hilo, conversacion, [p for p in pieza.split(",") if p], desde=desde, maquina=maquina)


@app.get("/notas", response_model=servicio_notas.Notas)
def get_notas(dia: str = "", ctx: Contexto = Depends(contexto)):
    """Las notas de los eventos de un día (`telar evento notas --json`)."""
    return servicio_notas.notas(ctx, dia)


from telar.servicios import conversaciones as servicio_conversaciones
from telar.servicios import mensajes as servicio_mensajes


@app.get("/mensajes", response_model=servicio_mensajes.Mensajes)
def get_mensajes(n: int = 40, retenidos: bool = False, ctx: Contexto = Depends(contexto)):
    """Los últimos `n` mensajes entre hilos, de todas las máquinas (`telar mensaje --registro N --json`). `retenidos`: los
    que un freno retuvo y nadie soltó ni descartó (`--retenidos`); `retomada`, si la conversación siguió después."""
    return servicio_mensajes.registro(ctx, n, retenidos=retenidos)


@app.get("/mensajes/consulta", response_model=servicio_mensajes.Consulta, include_in_schema=False)
def get_consulta(para: str, ctx: Contexto = Depends(contexto)):
    """En qué anda un hilo, sin mandarle nada (`telar mensaje <hilo> --modo consulta --json`). Retirado: responde
    lo mismo para quien ya lo llama, pero no se anuncia; lo nuevo pide `GET /ficha` y `GET /hilos/leer`."""
    return servicio_mensajes.consultar(ctx, para)


@app.get("/conversaciones/{sid}", response_model=servicio_conversaciones.Conversacion)
def get_conversacion(sid: str, ctx: Contexto = Depends(contexto)):
    """Una conversación del agente, entera (`telar agente conversacion <id> --json`)."""
    return servicio_conversaciones.conversacion(ctx, sid)


# ── lo que escribe: mensajes, notas, pestañas ─────────────────────────────────

class PedidoMensaje(BaseModel):
    para: str
    texto: str
    tipo: str = "mensaje"
    #: quién lo manda; vacío, la persona (el panel escribe como ella: «persona»)
    de: str = ""
    #: aviso, pedido o encargo. Sin él, lo que diga `[mensaje] sin_modo`: va como pedido con `sin_modo` en la respuesta, o
    #: es un 422. Lo que escribe la persona (`tipo` «persona») es un pedido sin decirlo
    modo: str = ""
    #: con modo encargo: para cuándo (2026-10-24)
    plazo: str = ""


@app.post("/mensajes", response_model=servicio_mensajes.Enviado)
def post_mensaje(pedido: PedidoMensaje, ctx: Contexto = Depends(contexto)):
    """Un mensaje para un hilo o un agente de cualquier máquina, por el bus (`telar mensaje`)."""
    return servicio_mensajes.enviar(ctx, pedido.para, pedido.texto, tipo=pedido.tipo, de=pedido.de, modo=pedido.modo,
                                    plazo=pedido.plazo)


@app.post("/mensajes/{mid}/soltar", response_model=servicio_mensajes.Enviado)
def post_soltar(mid: str, response: Response, ctx: Contexto = Depends(contexto)):
    """Manda un mensaje retenido. Alias de `POST /objetos/mensaje:<id>/contestar` con `{"opcion": "soltar"}`."""
    response.headers[ALIAS] = f"POST /objetos/mensaje:{mid}/contestar {{\"opcion\": \"soltar\"}}"
    return servicio_mensajes.soltar(ctx, mid, por="persona")


@app.post("/mensajes/{mid}/descartar", response_model=servicio_mensajes.Enviado)
def post_descartar(mid: str, ctx: Contexto = Depends(contexto)):
    """Que un mensaje retenido no salga (`telar mensaje --descartar`): queda en el registro como descartado, y a quien
    lo mandó le llega un aviso. Lo descarta la persona desde la página: así queda anotado."""
    from telar import bus as mod_bus

    quien = f"{mod_bus.persona(ctx.config)}@{mod_bus.maquina(ctx.config)}" if mod_bus.hay_bus(ctx.config) else ""
    return servicio_mensajes.descartar(ctx, mid, quien=quien, por="persona")


class PedidoNota(BaseModel):
    evento: str
    texto: str
    de: str
    titulo: str = ""
    inicio: str = ""
    dia: str = ""


@app.post("/notas", response_model=servicio_notas.Notas)
def post_nota(pedido: PedidoNota, ctx: Contexto = Depends(contexto)):
    """Una nota en un evento del día (`telar evento nota`)."""
    return servicio_notas.agregar(ctx, pedido.evento, pedido.texto, de=pedido.de, titulo=pedido.titulo,
                                  inicio=pedido.inicio, dia=pedido.dia)


class PedidoPestanas(BaseModel):
    #: «hoy,plan,-correo»: el orden, y con «-» las que se esconden; vacío, todas en su orden
    valor: str = ""


@app.put("/config/pestanas", response_model=servicio_config.Pestanas)
def put_pestanas(pedido: PedidoPestanas, ctx: Contexto = Depends(contexto)):
    """El orden de las pestañas del dashboard, escrito en la configuración (`telar config --pestanas`)."""
    return servicio_config.pestanas(ctx, pedido.valor)


class PedidoColumnas(BaseModel):
    #: la lista: `proyectos` (la de proyectos) o `proyectos_tabla` (su tabla extendida)
    lista: str
    #: las claves de sus columnas, en su orden; null, las de fábrica
    columnas: list[str] | None = None


@app.put("/config/columnas", response_model=servicio_config.Columnas)
def put_columnas(pedido: PedidoColumnas, ctx: Contexto = Depends(contexto)):
    """Las columnas de una lista del dashboard, en su orden, escritas en `[dashboard.columnas]` de la raíz, para todas las
    máquinas (el ícono «columnas» de su pantalla; telar.columnas_raiz); sin `raiz`, en la de esta."""
    return servicio_config.columnas(ctx, pedido.lista, pedido.columnas)


class PedidoAgrupar(BaseModel):
    #: la lista, como en las columnas: `proyectos`, `proyectos_tabla`, `comercial` o `interno`
    lista: str
    #: `campo:<clave>`, `mundo` o `nada`; null, como siempre
    por: str | None = None


@app.put("/config/agrupar", response_model=servicio_config.Agrupar)
def put_agrupar(pedido: PedidoAgrupar, ctx: Contexto = Depends(contexto)):
    """Por qué campo se agrupa una lista del dashboard, escrito en `[dashboard.agrupar]` de la raíz, para todas las máquinas
    (el ícono «agrupar» de su pantalla; telar.columnas_raiz); sin `raiz`, en la de esta."""
    return servicio_config.agrupar(ctx, pedido.lista, pedido.por)


class PedidoFiltros(BaseModel):
    #: la lista: `proyectos` (también su tabla), `comercial` o `interno`
    lista: str
    #: las claves de sus filtros, en su orden; null, los que parten la lista, como siempre
    filtros: list[str] | None = None


@app.put("/config/filtros", response_model=servicio_config.Filtros)
def put_filtros(pedido: PedidoFiltros, ctx: Contexto = Depends(contexto)):
    """Los filtros de la barra de una lista del dashboard, escritos en `[dashboard.filtros]` de la raíz, para todas las
    máquinas (⚙ proyectos, y el ícono «filtros» de su pantalla; telar.columnas_raiz); sin `raiz`, en la de esta."""
    return servicio_config.filtros(ctx, pedido.lista, pedido.filtros)


# ── lo que abre hilos: atajos, encargos, unidades ────────────────────────────

from telar.servicios import atajos as servicio_atajos
from telar.servicios import encargos as servicio_encargos


@app.get("/atajos", response_model=servicio_atajos.Atajos)
def get_atajos(ctx: Contexto = Depends(contexto)):
    """Los atajos del dashboard (`telar mensaje --guardado --json`)."""
    return servicio_atajos.lista(ctx)


@app.post("/atajos/{tecla}", response_model=servicio_atajos.AtajoHecho)
def post_atajo(tecla: str, ctx: Contexto = Depends(contexto)):
    """Correr un atajo: un hilo nuevo con su mensaje, o el encargo a su agente (`telar mensaje --guardado <clave>`)."""
    return servicio_atajos.correr(ctx, tecla)


class PedidoEncargo(BaseModel):
    agente: str
    texto: str


@app.post("/encargos", response_model=servicio_encargos.Encargo)
def post_encargo(pedido: PedidoEncargo, ctx: Contexto = Depends(contexto)):
    """Encargarle algo a un agente residente (`telar mensaje <agente> … --modo encargo`)."""
    return servicio_encargos.encargar(ctx, pedido.agente, pedido.texto)


class PedidoUnidad(BaseModel):
    ruta: str


@app.post("/proyectos/abrir", response_model=servicio_atajos.Abierto)
def post_abrir_unidad(pedido: PedidoUnidad, ctx: Contexto = Depends(contexto)):
    """Ir al hilo de una unidad o abrirle uno (`telar mensaje proyecto:<ruta>`)."""
    return servicio_atajos.abrir_unidad(ctx, pedido.ruta)


class PedidoEstado(BaseModel):
    ruta: str
    estado: str


@app.post("/proyectos/estado", response_model=servicio_proyectos.EstadoCambiado)
def post_estado_iniciativa(pedido: PedidoEstado, ctx: Contexto = Depends(contexto)):
    """Cambiar el estado de una iniciativa en su ficha: `estado:` y `estado_desde:` de su frontmatter, con uno del
    vocabulario de `[iniciativas]` (`telar proyectos estado <ruta> <estado>`)."""
    return servicio_proyectos.cambiar_estado(ctx, pedido.ruta, pedido.estado)


from telar.servicios import ir as servicio_ir


class PedidoIr(BaseModel):
    hilo: str
    crear: bool = False
    remoto: str = ""


@app.post("/ir", response_model=servicio_ir.Ido)
def post_ir(pedido: PedidoIr, ctx: Contexto = Depends(contexto)):
    """El foco en un hilo; con `crear`, lo abre si no está vivo (aquí, o en `remoto`) (`telar ir`)."""
    return servicio_ir.ir(ctx, pedido.hilo, crear=pedido.crear, remoto=pedido.remoto)


class PedidoLlevar(BaseModel):
    ref: str
    nuevo: bool = False
    donde: bool = False
    texto: str = ""
    enviar: bool = False
    proveedor: str = ""
    #: la fila que ya tiene quien pide (la de `telar hoy`): sin ella, se busca entre las del proveedor
    fila: dict | None = None


@app.post("/pendiente/llevar", response_model=servicio_pendientes.Llevado)
def post_llevar(pedido: PedidoLlevar, response: Response, ctx: Contexto = Depends(contexto)):
    """Llevar un pendiente al hilo donde se trabaja (`telar pendiente <ref>`). Alias de `POST /actuar` con `escribir`."""
    _es_alias(response, "POST /actuar {\"direccion\": \"tarea:<id>\", \"escribir\": true}")
    return servicio_pendientes.llevar(ctx, pedido.ref, nuevo=pedido.nuevo, donde=pedido.donde, texto=pedido.texto,
                                      enviar=pedido.enviar, proveedor=pedido.proveedor, fila=pedido.fila)


class PedidoCasilla(BaseModel):
    ref: str
    hecho: bool = False
    responsable: str | None = None
    linea: bool = False
    esperado: str = ""
    proveedor: str = ""


@app.post("/pendiente/casilla", response_model=servicio_pendientes.Llevado)
def post_casilla(pedido: PedidoCasilla, response: Response, ctx: Contexto = Depends(contexto)):
    """Una casilla en su documento: hecha, responsable o dónde está (`telar pendiente <ref> --hecho`…). Alias de las
    acciones `completar` y `asignar` de `tarea:<ref>`, y de `GET /objetos/tarea:<ref>`."""
    _es_alias(response, f"GET /objetos/tarea:{pedido.ref}" if pedido.linea else
              f"POST /objetos/tarea:{pedido.ref}/acciones/{'completar' if pedido.hecho else 'asignar'}")
    return servicio_pendientes.casilla(ctx, pedido.ref, hecho=pedido.hecho, responsable=pedido.responsable,
                                       linea=pedido.linea, esperado=pedido.esperado, proveedor=pedido.proveedor)


# ── los verbos de un hilo y tejer: la misma orden, en el proceso (telar.servicios.en_proceso) ──

from telar.servicios import en_proceso
from telar.servicios import reuniones as servicio_reuniones

#: los verbos de `telar hilo` que se corren por la API; `llevar` (minutos, por ssh) y `leer`/`caidos` no
VERBOS_HILO = ("ver", "vincular", "desvincular", "renombrar", "adoptar", "prioridad", "etiquetas", "padre", "hijo", "mudar", "cerrar",
               "archivar", "desarchivar", "publicar", "privar", "retomar", "olvidar", "dormir", "despertar", "efimero")


class PedidoHilo(BaseModel):
    hilo: str
    valor: str = ""
    #: con vincular y sin valor: a la carpeta que telar le propone (`propuesta` de `GET /hilos`; telar.vinculo_solo)
    propuesto: bool = False
    #: con archivar: además, cerrarlo en el multiplexor
    cerrar: bool = False
    #: con archivar: también sus hilos hijos
    con_hijos: bool = False
    #: con hijo: su carpeta (por defecto, la del padre) y lo que se le encarga
    carpeta: str = ""
    texto: str = ""
    #: con hijo: el esfuerzo con que arranca su agente (low, medium, high, xhigh); vacío, el de siempre
    esfuerzo: str = ""
    #: con hijo: que se cierre solo, archivado, cuando termine su trabajo (telar.efimeros), o que no; sin decirlo, lo de
    #: `telar hilo hijo`: sí, si el padre es el hilo de un proyecto
    efimero: bool | None = None


class PedidoLlevarHilo(BaseModel):
    hilo: str
    #: a cuál de [remotos]; vacío, la única que haya
    maquina: str = ""
    #: seguir aunque aquí haya trabajo sin subir (la primera vez sin esto, la queja lo dice)
    si: bool = False
    #: subir antes lo suyo sin subir (telar.sin_subir) y llevarlo
    subir: bool = False
    #: con /hilo/traer: a qué máquina lo lleva la suya (vacío, a esta)
    a: str = ""


from telar.servicios import llevar as servicio_llevar  # noqa: E402


@app.post("/hilo/llevar", response_model=servicio_llevar.Llevado)
def post_hilo_llevar(pedido: PedidoLlevarHilo, ctx: Contexto = Depends(contexto)):
    """Llevar un hilo a otra máquina (`telar hilo llevar`). Tarda minutos con una conversación grande: si no
    termina en unos segundos, responde `en_curso` y sigue solo. Con algo suyo sin subir, 409 (el detalle, en GET
    /mudanza: `pendiente`) hasta que `si` (llevarlo igual) o `subir` (subirlo y llevarlo)."""
    return servicio_llevar.llevar(ctx, pedido.hilo, pedido.maquina, pedido.si, subir=pedido.subir)


@app.get("/mudanza")
def get_mudanza(hilo: str, maquina: str = "", ctx: Contexto = Depends(contexto)):
    """En qué va la mudanza de un hilo a otra máquina (telar.mudanza.progreso): su paso, a dónde, cuánto pesa, cuánto
    va copiado y lo que haya que decir. Con `maquina`, la que corre allá (un hilo que se pidió traer de ella). {} si no
    hay ninguna."""
    return servicio_llevar.progreso(ctx, hilo, maquina)


@app.get("/hilo/registro")
def get_hilo_registro(hilo: str, ctx: Contexto = Depends(contexto)):
    """El registro de un hilo en el bus (telar.dueno): de qué máquina es (`dueno`, su `epoca`), si vive, y el traspaso
    en curso (`cede`, `mudanza`). La página sigue al dueño con esto. {} si el bus no lo sabe."""
    from telar import dueno

    return dueno.registro(ctx.config, hilo)


class PedidoSeguir(BaseModel):
    hilo: str


@app.get("/hilo/seguir")
def get_hilo_seguir(hilo: str, ctx: Contexto = Depends(contexto)):
    """Si un hilo cuya máquina está apagada se puede seguir aquí desde la copia de aquí (telar.seguir), solo leyendo:
    {puede, por_que_no, aviso, dueno, epoca, conversacion, aqui: {bytes, fecha}, alla: {visto, en_linea, bytes, crecio,
    en_la_foto}}. Tarda unos segundos si su máquina parece apagada: le pregunta a su nodo."""
    from telar import seguir

    return seguir.revisar(ctx, hilo)


@app.post("/hilo/seguir")
def post_hilo_seguir(pedido: PedidoSeguir, ctx: Contexto = Depends(contexto)):
    """Seguir aquí un hilo cuya máquina está apagada, desde la copia de aquí: lo toma con la época que leyó y lo abre
    (telar.seguir). 409 con el porqué si no se puede (su máquina volvió, aquí no hay copia, otra lo tomó antes)."""
    from telar import seguir

    r = seguir.seguir(ctx, pedido.hilo)
    if not r.get("ok"):
        raise HTTPException(status_code=409, detail=str(r.get("error") or "no se pudo"))
    return r


@app.post("/hilo/traer", response_model=servicio_llevar.Llevado)
def post_hilo_traer(pedido: PedidoLlevarHilo, ctx: Contexto = Depends(contexto)):
    """Traer a esta máquina un hilo que vive en otra de la persona (`maquina`): esa lo lleva aquí por el bus (o a
    otra, `a`), aparte. Responde en unos segundos: `en_curso` si sigue (su progreso, GET /mudanza?maquina=). Con
    trabajo sin subir allá, 409 hasta que `si`."""
    return servicio_llevar.traer(ctx, pedido.hilo, pedido.maquina, pedido.si, a=pedido.a, subir=pedido.subir)


@app.post("/hilo/{verbo}", response_model=en_proceso.Corrida)
def post_hilo(verbo: str, pedido: PedidoHilo, ctx: Contexto = Depends(contexto)):
    """Vincular, renombrar, priorizar, archivar, cerrar… un hilo (`telar hilo <verbo> [valor] --hilo <hilo>`)."""
    if verbo not in VERBOS_HILO:
        raise ErrorDeServicio(f"«{verbo}» no se pide por aquí: uno de {', '.join(VERBOS_HILO)}", 422)
    argv = [verbo, *([pedido.valor] if pedido.valor else []), "--hilo", pedido.hilo, *(["--cerrar"] if pedido.cerrar else []),
            *(["--propuesto"] if pedido.propuesto else []),
            *(["--con-hijos"] if pedido.con_hijos else []), *(["--carpeta", pedido.carpeta] if pedido.carpeta else []),
            *(["--texto", pedido.texto] if pedido.texto else []), *(["--esfuerzo", pedido.esfuerzo] if pedido.esfuerzo else []),
            *([] if pedido.efimero is None else ["--efimero" if pedido.efimero else "--no-efimero"])]
    return en_proceso.o_falla(en_proceso.correr(ctx, "hilo", argv), f"telar hilo {verbo}")


class PedidoMirando(BaseModel):
    #: un id por página abierta (lo inventa la página al cargar)
    pagina: str
    #: el hilo que muestra ahora; "" si ninguno (el dashboard, un archivo, la página oculta)
    hilo: str = ""
    #: la máquina de ese hilo, si es de otra
    maquina: str = ""


class PedidoDespertar(BaseModel):
    hilo: str
    #: la máquina donde vive, si es otra (la página lo sabe por su foto); "" es aquí
    maquina: str = ""
    #: su primer mensaje, al despertarlo
    texto: str = ""
    #: lo pide un botón: despertarlo como esté (uno cerrado se retoma) y, si su máquina está fuera de línea, dejarlo en
    #: cola para cuando vuelva. Sin esto (abrir uno que la lista dice dormido), solo si duerme y su máquina contesta
    cola: bool = False


@app.post("/despertar")
def post_despertar(pedido: PedidoDespertar, ctx: Contexto = Depends(contexto)):
    """Despertar un hilo (telar.dormir, telar.alcance): el de aquí, en su ventana; el de otra máquina, pidiéndoselo a
    ella, o a su cola si está fuera de línea. `hecho` vacío si no dormía; `en_cola`, si quedó esperando a su máquina."""
    from telar import dormir

    try:
        return dormir.despertar_pedido(ctx, pedido.hilo, pedido.maquina, texto=pedido.texto, cola=pedido.cola)
    except RuntimeError as e:
        raise ErrorDeServicio(str(e), 502) from e


@app.post("/mirando")
def post_mirando(pedido: PedidoMirando, ctx: Contexto = Depends(contexto)):
    """Lo que muestra una página abierta, cada 30 s y al cambiar: lo que se mira no se duerme (telar.dormir)."""
    from telar import dormir

    dormir.anotar_mirando(ctx.config, pedido.pagina, pedido.hilo, pedido.maquina)
    return {"ok": True}


class PedidoReunion(BaseModel):
    titulo: str
    hora: str
    fecha: str = ""
    enlace: str = ""
    evento: str = ""
    asistentes: list[str] = []
    proyecto: str = ""
    preguntar: bool = False
    donde: bool = False
    hilo_nuevo: bool = False


class Reunion(BaseModel):
    """El hilo, el proyecto, el mensaje y qué se hizo (telar.servicios.reuniones.preparar)."""

    model_config = ConfigDict(extra="allow")


@app.post("/reunion", response_model=Reunion)
def post_reunion(pedido: PedidoReunion, ctx: Contexto = Depends(contexto)):
    """Preparar una reunión, o hacer su minuta: un hilo con el agente ya trabajando en ella (telar.servicios.reuniones).
    Con `preguntar`, si no está claro de qué proyecto es, no hace nada y devuelve los candidatos."""
    return Reunion(**servicio_reuniones.preparar(ctx, **pedido.model_dump()))


class PedidoTejer(BaseModel):
    sumar: bool = False
    vacia: bool = False


@app.post("/tejer", response_model=en_proceso.Corrida)
def post_tejer(pedido: PedidoTejer, ctx: Contexto = Depends(contexto)):
    """Levantar la sesión, o reengancharla; con `sumar`, abrir los hilos de [hilos] que falten (`telar tejer`)."""
    argv = [*(["--sumar"] if pedido.sumar else []), *(["--vacia"] if pedido.vacia else [])]
    return en_proceso.o_falla(en_proceso.correr(ctx, "tejer", argv), "telar tejer")


# ── ajustes, compartir, leer un hilo, skills ──────────────────────────────────

from telar.servicios import compartir as servicio_compartir
from telar.servicios import historias as servicio_historias
from telar.servicios import skills as servicio_skills


class PedidoAjuste(BaseModel):
    valor: str = ""


@app.put("/config/{ajuste}", response_model=servicio_config.Escrito)
def put_ajuste(ajuste: str, pedido: PedidoAjuste, ctx: Contexto = Depends(contexto)):
    """Un ajuste escrito en la configuración (`telar config --directorios|--reunion|--proyecto|--calendario`):
    `directorios` («a,b»), `reunion` y `proyecto` (la plantilla; vacía, la de fábrica), `calendario`
    (`gws`, `ninguno` o una dirección iCal)."""
    if ajuste == "directorios":
        return servicio_config.directorios(ctx, pedido.valor)
    if ajuste in ("reunion", "proyecto"):
        return servicio_config.plantilla(ctx, ajuste, pedido.valor)
    if ajuste == "motor":
        return servicio_config.motor(ctx, pedido.valor)
    if ajuste == "calendario":
        if not pedido.valor.strip():
            raise ErrorDeServicio("calendario: gws, ninguno o la dirección de un calendario", 422)
        return servicio_config.calendario(ctx, pedido.valor)
    raise ErrorDeServicio(f"no hay un ajuste «{ajuste}»: directorios, reunion, proyecto, motor, calendario o pestanas", 404)


# ── la terminal de los hilos: su ancho, su posición y su fondo (`[terminal]`) ───────────────

#: los fondos de siempre, además de un color, una imagen o un módulo
FONDOS = (("ninguno", "ninguno", "nada: el fondo del tema"),)
IMAGENES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
            ".svg": "image/svg+xml"}


def _modulo_fondo(ctx, nombre: str):
    return next((m for m in getattr(ctx.config, "modulos", ()) if m.nombre == nombre and m.fondo), None)


@app.get("/terminal/fondos")
def get_terminal_fondos(ctx: Contexto = Depends(contexto)) -> dict:
    """Los fondos que se pueden elegir para la terminal: los de siempre y los de los módulos que traen `[fondo]`;
    además vale un color (#rrggbb) o una imagen (imagen:ruta o imagen:https://…)."""
    salida = [{"valor": v, "nombre": n, "descripcion": d, "tipo": "propio"} for v, n, d in FONDOS]
    salida += [{"valor": m.nombre, "nombre": m.fondo.get("nombre") or m.nombre, "descripcion": m.descripcion,
                "tipo": "modulo"} for m in getattr(ctx.config, "modulos", ()) if m.fondo]
    t = ctx.config.terminal
    return {"fondos": salida, "actual": {"columnas": t.columnas, "posicion": t.posicion, "fondo": t.fondo}}


class PedidoTerminal(BaseModel):
    valor: str | int


@app.put("/config/terminal/{clave}")
def put_terminal(clave: str, pedido: PedidoTerminal, ctx: Contexto = Depends(contexto)) -> dict:
    """Cambiar cómo se ve la terminal: `columnas` (40–400, o 0: todo el ancho), `posicion` (izquierda, centro,
    derecha) o `fondo` (ninguno, #rrggbb, imagen:…, o un módulo con `[fondo]`). Se escribe en `[terminal]`."""
    from telar import config as mod_config

    try:
        valor = mod_config.validar_terminal(clave, pedido.valor)
        if clave == "fondo" and isinstance(valor, str) and valor != "ninguno" \
                and not valor.startswith(("#", "imagen:")) and _modulo_fondo(ctx, valor) is None:
            raise mod_config.ErrorDeConfig(f"no hay un módulo «{valor}» con [fondo]: ninguno, #rrggbb, imagen:… "
                                           f"o uno de GET /terminal/fondos")
        if clave == "fondo" and isinstance(valor, str) and valor.startswith("imagen:") and "://" not in valor:
            ruta = Path(valor[len("imagen:"):]).expanduser()
            if ruta.suffix.lower() not in IMAGENES or not ruta.is_file():
                raise mod_config.ErrorDeConfig(f"{ruta}: no es una imagen de esta máquina ({', '.join(IMAGENES)})")
        mod_config.escribir_clave("terminal", clave, valor, ctx.config.origen)
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeServicio(str(e), 422) from e
    return {"ok": True, "clave": clave, "valor": valor}


@app.get("/terminal/imagen")
def get_terminal_imagen(ctx: Contexto = Depends(contexto)):
    """La imagen de esta máquina que es el fondo de la terminal (`fondo = "imagen:<ruta>"`)."""
    from fastapi.responses import FileResponse

    f = ctx.config.terminal.fondo
    if not f.startswith("imagen:") or "://" in f:
        raise ErrorDeServicio("el fondo no es una imagen de esta máquina", 404)
    ruta = Path(f[len("imagen:"):]).expanduser()
    tipo = IMAGENES.get(ruta.suffix.lower())
    if tipo is None or not ruta.is_file():
        raise ErrorDeServicio(f"no encuentro {ruta}", 404)
    return FileResponse(ruta, media_type=tipo, headers={"Cache-Control": "no-cache"})


@app.get("/terminal/fondo/{ruta:path}")
def get_terminal_fondo(ruta: str, ctx: Contexto = Depends(contexto)):
    """El módulo que es el fondo de la terminal: su página (`/terminal/fondo/`) y lo que ella pida de su carpeta.
    Se dibuja aislado (un iframe sin el origen de la página): no ve la página ni la API. Sin llave en la página
    (web/api_web.py), porque desde ese iframe el navegador no manda la cookie: son los archivos del módulo."""
    from fastapi.responses import FileResponse

    m = _modulo_fondo(ctx, ctx.config.terminal.fondo)
    if m is None:
        raise ErrorDeServicio("el fondo de la terminal no es un módulo", 404)
    principal = Path(m.fondo["archivo"]).resolve()
    carpeta = principal.parent
    destino = principal if not ruta else (carpeta / ruta).resolve()
    if not destino.is_relative_to(carpeta) or not destino.is_file():
        raise ErrorDeServicio("no hay eso en el fondo", 404)
    return FileResponse(destino, headers={"Cache-Control": "no-cache",
                                          "Content-Security-Policy": "sandbox allow-scripts"})


# ── los modos de la página (telar.modos) ──────────────────────────────────────────


class PedidoModo(BaseModel):
    valores: dict = {}
    nombre: str = ""
    #: de uno propio, sobre cuál de los cuatro se arma (táctica si no lo dice)
    base: str = ""


@app.get("/modos")
def get_modos(ctx: Contexto = Depends(contexto)) -> dict:
    """Los modos de la página (de fábrica y los de `[modos]`), cada uno con todos sus valores, y el catálogo de
    ajustes que un modo puede decir. Cuál está puesto lo sabe el navegador."""
    from telar import modos

    return {"catalogo": modos.catalogo(ctx.config), "modos": modos.todos(ctx.config)}


@app.put("/modos/{clave}")
def put_modo(clave: str, pedido: PedidoModo, ctx: Contexto = Depends(contexto)) -> dict:
    """Crear o cambiar un modo: escribe `[modos.<clave>]` con esos valores (lo que no diga, de su base y de «táctica»)."""
    from telar import config as mod_config
    from telar import modos

    try:
        modos.guardar(ctx.config.origen, clave, pedido.valores, pedido.nombre, base=pedido.base)
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeServicio(str(e), 422) from e
    return {"ok": True, "modos": modos.todos(mod_config.cargar(ctx.config.origen))}


class PedidoAjustes(BaseModel):
    #: solo los ajustes que cambian; None quita la línea (vuelve a lo heredado)
    valores: dict = {}

    @model_validator(mode="before")
    @classmethod
    def _todo_en_valores(cls, datos):
        """Un ajuste suelto (`{"tema": "x"}`) se ignoraba y la respuesta decía ok sin haber cambiado nada: se niega
        (422) y dice dónde va."""
        if isinstance(datos, dict):
            sueltos = sorted(k for k in datos if k != "valores")
            if sueltos:
                raise ValueError(f"los ajustes van dentro de «valores»: {{\"valores\": {{\"{sueltos[0]}\": …}}}}, "
                                 f"no sueltos ({', '.join(sueltos)})")
        return datos


@app.patch("/modos/{clave}")
def patch_modo(clave: str, pedido: PedidoAjustes, ctx: Contexto = Depends(contexto)) -> dict:
    """Cambiar algunos ajustes de un modo sin tocar los demás (⚙ modos: qué agentes y qué pestañas se ven en cada uno):
    escribe solo esas líneas de `[modos.<clave>]`, y lo que no dice lo sigue heredando (null quita la línea). `filas`
    nombra pestañas que hay (o que el modo ya nombraba): una que no existe es un 422."""
    from telar import config as mod_config
    from telar import modos

    try:
        valores = dict(pedido.valores)
        if valores.get("filas") is not None:
            valores["filas"] = modos.revisar_filas(ctx.config, clave, valores["filas"])
        modos.ajustar(ctx.config.origen, clave, valores)
    except KeyError:
        raise ErrorDeServicio(f"no hay un modo «{clave}»", 404) from None
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeServicio(str(e), 422) from e
    return {"ok": True, "modos": modos.todos(mod_config.cargar(ctx.config.origen))}


@app.delete("/modos/{clave}")
def delete_modo(clave: str, ctx: Contexto = Depends(contexto)) -> dict:
    """Quitar `[modos.<clave>]`: uno propio desaparece; uno de fábrica vuelve a ser el de fábrica."""
    from telar import config as mod_config
    from telar import modos

    try:
        hubo = modos.borrar(ctx.config.origen, clave)
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeServicio(str(e), 422) from e
    if not hubo:
        raise ErrorDeServicio(f"no hay [modos.{clave}] en la configuración", 404)
    return {"ok": True, "modos": modos.todos(mod_config.cargar(ctx.config.origen))}


# ── los mundos (`[mundos]`, telar.mundos): ⚙ mundos ─────────────────────────────


def _mundos_ahora(ctx: Contexto, *, subir: bool = False) -> dict:
    """Lo que muestra ⚙ mundos, leído de nuevo del archivo: lo que se acaba de escribir. Con `subir`, lo escrito en la raíz se
    commitea y se sube al rato, solo ese archivo (telar.mundos_raiz.subir_luego)."""
    from telar import config as mod_config
    from telar import mundos, mundos_raiz

    config = mod_config.cargar(ctx.config.origen)
    if subir:
        mundos_raiz.subir_luego(config)
    return {"ok": True, **mundos.para_la_configuracion(config)}


@app.get("/mundos")
def get_mundos(ctx: Contexto = Depends(contexto)) -> dict:
    """Los mundos declarados, cada uno con lo suyo (su horario, su color, su tema, sus etiquetas, áreas y rutas),
    `fuera`, las tintas y los temas que puede llevar uno, y de qué mundo es cada agente residente y por qué (su carpeta
    o una etiqueta de su hilo). Cuál está puesto lo sabe el navegador."""
    from telar import mundos

    return mundos.para_la_configuracion(ctx.config)


@app.get("/arte")
def get_arte(ctx: Contexto = Depends(contexto)) -> dict:
    """Los artes de la raíz (`<raiz>/.telar/arte/<clave>.txt`): cada uno con su nombre y su texto tal cual, para que la
    página los registre junto a los de fábrica (telar.arte); `carpeta`, dónde se buscan, y `errores`, los que no se
    entregaron y por qué."""
    from telar import arte

    return arte.de_la_raiz(ctx.config)


class PedidoFuera(BaseModel):
    #: el mundo que rige fuera de todo horario; vacío, ambos
    fuera: str = ""


@app.patch("/mundos")
def patch_mundos(pedido: PedidoFuera, ctx: Contexto = Depends(contexto)) -> dict:
    """Cambiar `[mundos] fuera`: el mundo que rige fuera de todo horario (vacío, ambos). Va a la raíz, para todas las máquinas
    (telar.mundos_raiz), y sale de la configuración de esta si estaba; sin `raiz`, a la de esta."""
    from telar import config as mod_config
    from telar import mundos_raiz

    try:
        mundos_raiz.cambiar_fuera(ctx.config, pedido.fuera)
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeServicio(str(e), 422) from e
    return _mundos_ahora(ctx, subir=True)


class PedidoFueraDeSuMundo(BaseModel):
    #: qué pasa con el agente con otro mundo puesto: esconder (el de fábrica) o ver (telar.agentes.FUERAS)
    fuera_de_su_mundo: str


@app.put("/mundos/agentes/{clave}")
def put_agente_fuera(clave: str, pedido: PedidoFueraDeSuMundo, ctx: Contexto = Depends(contexto)) -> dict:
    """Qué pasa con un agente residente fuera de su mundo (⚙ mundos, la grilla de los agentes): escribe
    `fuera_de_su_mundo` en su agente.toml (el de fábrica quita la línea; lo demás del archivo queda igual) y lo
    commitea y lo sube al rato, solo ese archivo (telar.temas.subir_luego), para que valga en todas las máquinas. 404 si
    no hay un agente con esa carpeta aquí; 422 con un valor que no es esconder ni ver."""
    import socket

    from telar import agentes as mod_agentes
    from telar import temas

    a = next((x for x in mod_agentes.descubrir(ctx.config) if x.clave == clave), None)
    if a is None:
        raise ErrorDeServicio(f"no hay un agente «{clave}» en esta máquina", 404)
    try:
        ruta = mod_agentes.poner_fuera(a.carpeta, pedido.fuera_de_su_mundo)
    except ValueError as e:
        raise ErrorDeServicio(str(e), 422) from e
    except OSError as e:
        raise ErrorDeServicio(f"no pude escribir su {mod_agentes.DEFINICION}: {e}", 500) from e
    maquina = socket.gethostname().split(".")[0]
    temas.subir_luego(ctx.config, archivo=ruta,
                      mensaje=f"agentes: {clave} fuera de su mundo, {pedido.fuera_de_su_mundo} (⚙ mundos, desde {maquina})")
    return _mundos_ahora(ctx)


@app.get("/mundos/carpetas")
def get_mundos_carpetas(en: list[str] = Query(default=[""]), ctx: Contexto = Depends(contexto)) -> dict:
    """Las carpetas de la raíz, un nivel por cada `en` (repetible; vacío, las de arriba): de qué mundo es cada una y por qué, las
    de otro mundo que tiene dentro y cuántas unidades; y las rutas de los mundos que no son una carpeta de la raíz
    (telar.mundos_carpetas)."""
    from telar import mundos_carpetas

    return mundos_carpetas.ver(ctx.config, ctx.perfil, tuple(dict.fromkeys(en)))


class PedidoCarpeta(BaseModel):
    #: la carpeta, relativa a la raíz
    ruta: str
    #: el mundo del que pasa a ser; vacío, de ninguno propio: queda como la de arriba
    mundo: str = ""


@app.post("/mundos/carpetas")
def post_mundos_carpeta(pedido: PedidoCarpeta, ctx: Contexto = Depends(contexto)) -> dict:
    """Una carpeta de la raíz pasa a ser de ese mundo, y deja de ser del que la tenía (telar.mundos_raiz.asignar). 404 si no hay
    ese mundo; 422 si no es una carpeta de la raíz, o si es de un agente que dice su mundo en su agente.toml."""
    from telar import config as mod_config
    from telar import mundos_raiz

    try:
        mundos_raiz.asignar(ctx.config, pedido.ruta, pedido.mundo.strip())
    except KeyError:
        raise ErrorDeServicio(f"no hay un mundo «{pedido.mundo}»", 404) from None
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeServicio(str(e), 422) from e
    return _mundos_ahora(ctx, subir=True)


@app.put("/mundos/{nombre}")
def put_mundo(nombre: str, ctx: Contexto = Depends(contexto)) -> dict:
    """Un mundo nuevo, vacío, después del último: en la raíz, para todas las máquinas (sin `raiz`, en la configuración de esta). Lo
    suyo se le pone después (`PATCH`)."""
    from telar import config as mod_config
    from telar import mundos_raiz

    try:
        mundos_raiz.crear(ctx.config, nombre)
    except FileExistsError:
        raise ErrorDeServicio(f"ya hay un mundo «{nombre}»", 409) from None
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeServicio(str(e), 422) from e
    return _mundos_ahora(ctx, subir=True)


class PedidoNombre(BaseModel):
    nombre: str


@app.post("/mundos/{nombre}/nombre")
def post_mundo_nombre(nombre: str, pedido: PedidoNombre, ctx: Contexto = Depends(contexto)) -> dict:
    """Renombrar un mundo (telar.mundos_raiz.renombrar), y pasar al nombre nuevo los agentes y las tareas de esta máquina que
    dicen el de antes (`pasaron`, telar.mundos.pasar_al_nombre_de_hoy). Los dos nombres se leen igual, así que lo que no
    pasó (tareas que viven en otra máquina, `pasaron.en`) sigue en su mundo: allá, `telar mundos migrar-tareas`."""
    import socket
    from dataclasses import replace

    from telar import config as mod_config
    from telar import mundos, mundos_raiz, temas

    try:
        nuevo = mundos_raiz.renombrar(ctx.config, nombre, pedido.nombre)
    except KeyError:
        raise ErrorDeServicio(f"no hay un mundo «{nombre}»", 404) from None
    except FileExistsError:
        raise ErrorDeServicio(f"ya hay un mundo «{pedido.nombre.strip()}»", 409) from None
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeServicio(str(e), 422) from e
    config = mod_config.cargar(ctx.config.origen)
    # sin raíz no hay `[antes]`: lo que dice el nombre de antes se pasa igual, sabiendo cuál es
    pasaron = mundos.pasar_al_nombre_de_hoy(config if config.mundos_antes else replace(config, mundos_antes={nombre: nuevo}))
    maquina = socket.gethostname().split(".")[0]
    for ruta in pasaron.pop("rutas"):
        temas.subir_luego(config, archivo=ruta, mensaje=f"agentes: el mundo «{nombre}» se llama «{nuevo}» (⚙ mundos, desde {maquina})")
    return {**_mundos_ahora(ctx, subir=True), "pasaron": pasaron}


@app.patch("/mundos/{nombre}")
def patch_mundo(nombre: str, pedido: PedidoAjustes, ctx: Contexto = Depends(contexto)) -> dict:
    """Cambiar algunos campos de un mundo (horario, color, tema, arte, interlocutor, modos, etiquetas, rutas) sin tocar los demás; vacío o
    null quita la línea (sin modos, el mundo los tiene todos). Va a la raíz, para todas las máquinas
    (`<raiz>/.telar/mundos.toml`, telar.mundos_raiz), y sale de la configuración de esta si estaba; una ruta absoluta queda en la
    de esta. Lo que no se leería (una ruta o una etiqueta que ya es de otro, un tema o un modo que no existe, un horario que
    no se entiende) o un horario que se pisa con el de otro mundo no se escribe: 422 con el porqué."""
    from telar import config as mod_config
    from telar import mundos_raiz

    try:
        mundos_raiz.cambiar(ctx.config, nombre, pedido.valores)
    except KeyError:
        raise ErrorDeServicio(f"no hay un mundo «{nombre}»", 404) from None
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeServicio(str(e), 422) from e
    return _mundos_ahora(ctx, subir=True)


@app.delete("/mundos/{nombre}")
def delete_mundo(nombre: str, ctx: Contexto = Depends(contexto)) -> dict:
    """Quitar un mundo, de la raíz y de esta máquina (y `fuera`, si era él): lo que era suyo queda con el de la carpeta de
    arriba, o sin mundo (telar.mundos_raiz.borrar)."""
    from telar import config as mod_config
    from telar import mundos_raiz

    try:
        hubo = mundos_raiz.borrar(ctx.config, nombre)
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeServicio(str(e), 422) from e
    if not hubo:
        raise ErrorDeServicio(f"no hay un mundo «{nombre}»", 404)
    return _mundos_ahora(ctx, subir=True)


# ── los tipos de la pantalla de proyectos (`[dashboard.listas]`, telar.listas): ⚙ proyectos ──────────────────


def _listas_ahora(ctx: Contexto, hacer) -> dict:
    """Hace un cambio en los tipos y devuelve lo que muestra ⚙ proyectos › tipos, leído de nuevo del archivo. Lo escrito en la raíz se
    commitea y se sube al rato, solo ese archivo (telar.columnas_raiz.subir_luego)."""
    from telar import columnas_raiz, listas
    from telar import config as mod_config
    from telar.perfil import ErrorDePerfil

    try:
        salio = hacer(listas)
    except KeyError as e:
        raise ErrorDeServicio(str(e.args[0]), 404) from None
    except (mod_config.ErrorDeConfig, ErrorDePerfil) as e:
        raise ErrorDeServicio(str(e), 422) from e
    except OSError as e:
        raise ErrorDeServicio(f"no pude escribir los tipos: {e}", 409) from e
    config = mod_config.cargar(ctx.config.origen)
    if salio:
        columnas_raiz.subir_luego(config)
        cambios.anotar(config, "proyectos", "", "lista")
    return {"ok": True, **({"clave": salio} if isinstance(salio, str) else {}),
            **listas.para_la_configuracion(Contexto(config=config))}


@app.get("/listas")
def get_listas(ctx: Contexto = Depends(contexto)) -> dict:
    """Los tipos de la pantalla de proyectos, en el orden de sus pestañas (clave, nombre, ícono, forma, carpetas); si están
    `declaradas` (si no, son los que dicen los modos, y el primer cambio los escribe); las `carpetas` que se les pueden dar,
    con cuántas unidades tiene cada una y en cuál va; las `perdidas`; y el `archivo` donde se escriben."""
    from telar import listas
    from telar.perfil import ErrorDePerfil

    try:
        return listas.para_la_configuracion(ctx)
    except ErrorDePerfil as e:
        raise ErrorDeServicio(str(e), 422) from e


def _campos_ahora(ctx: Contexto) -> dict:
    from telar import perfil_campos
    from telar.perfil import ErrorDePerfil

    try:
        return {"repositorios": perfil_campos.para_la_configuracion(ctx)}
    except ErrorDePerfil as e:
        raise ErrorDeServicio(str(e), 422) from e


@app.get("/campos")
def get_campos(ctx: Contexto = Depends(contexto)) -> dict:
    """Los campos que declara el perfil de cada repositorio, carpeta por carpeta (telar.perfil_campos): lo que muestra
    ⚙ proyectos › campos, y dónde se cambia."""
    return _campos_ahora(ctx)


class PedidoDeclarar(BaseModel):
    model_config = ConfigDict(extra="forbid")

    #: el repositorio (`[repos]`; "" el de la raíz) y el arquetipo de su perfil
    repo: str = ""
    arquetipo: str
    campo: str
    #: su declaración, con las claves de docs/perfil.md («Los campos que se cambian»); al cambiar uno, solo las que cambian,
    #: y una vacía o en null se quita
    declaracion: dict = {}
    #: al declarar uno: el arquetipo del mismo repositorio que ya lo tiene, de donde se copia; `declaracion` manda sobre eso
    como: str = ""
    #: la versión que se leyó del archivo que cambia, el perfil o (los valores que salen de un archivo del repositorio) el de la
    #: `fuente` del campo: si cambió desde entonces, 409
    version: str = ""
    #: al cambiar esos valores: el de antes → el de ahora, de cada uno que cambió de nombre (conserva lo demás que dice)
    renombra: dict[str, str] = {}
    #: solo decir qué haría (`diff`, `aviso` y, al quitar, `escritas`)
    seco: bool = False


def _declarar(ctx: Contexto, hacer) -> dict:
    """Un cambio en un perfil: lo que pasó, y cómo quedaron los campos."""
    from telar import perfil_campos

    r = hacer(perfil_campos)
    return {"ok": True, **r, **({} if r["seco"] else _campos_ahora(Contexto(config=ctx.config)))}


@app.post("/campos")
def post_campos(pedido: PedidoDeclarar, ctx: Contexto = Depends(contexto)) -> dict:
    """Declarar un campo nuevo en un arquetipo: cambia solo sus líneas del perfil. 404 si no hay ese repositorio o ese
    arquetipo; 409 si el perfil cambió desde `version` o ya lo tiene; 422 si la declaración no sirve."""
    def hacer(m):
        copiado = m.copia(ctx, pedido.repo, pedido.como, pedido.campo) if pedido.como else {}
        return m.agregar(ctx, pedido.repo, pedido.arquetipo, pedido.campo, {**copiado, **pedido.declaracion}, pedido.version, seco=pedido.seco)
    return _declarar(ctx, hacer)


@app.patch("/campos")
def patch_campos(pedido: PedidoDeclarar, ctx: Contexto = Depends(contexto)) -> dict:
    """Cambiar unas claves de la declaración de un campo. 403 si lo manda otra fuente; lo demás, como declararlo. La lista nueva
    de unos `valores` que salen de un archivo del repositorio se escribe en ese archivo, y va sola."""
    return _declarar(ctx, lambda m: m.cambiar(ctx, pedido.repo, pedido.arquetipo, pedido.campo, pedido.declaracion, pedido.version,
                                              renombra=pedido.renombra, seco=pedido.seco))


@app.post("/campos/quitar")
def post_campos_quitar(pedido: PedidoDeclarar, ctx: Contexto = Depends(contexto)) -> dict:
    """Quitar un campo de un arquetipo. Lo escrito en los documentos queda: `escritas`, en cuántos."""
    return _declarar(ctx, lambda m: m.quitar(ctx, pedido.repo, pedido.arquetipo, pedido.campo, pedido.version, seco=pedido.seco))


class PedidoListaNueva(BaseModel):
    nombre: str
    #: proyectos, negocios o iniciativas (telar.listas.FORMAS): cómo se muestra
    forma: str = "proyectos"
    #: un ícono de la página; vacío, el de su forma
    icono: str = ""


@app.post("/listas")
def post_listas(pedido: PedidoListaNueva, ctx: Contexto = Depends(contexto)) -> dict:
    """Un tipo nuevo, sin carpetas, al final; su `clave` sale de su nombre. 422 si el nombre no sirve o ya está."""
    return _listas_ahora(ctx, lambda m: m.crear(ctx, pedido.nombre, forma=pedido.forma, icono=pedido.icono))


class PedidoCarpeta(BaseModel):
    #: la ruta de su arquetipo, relativa a la raíz («ventas/*/»)
    ruta: str
    #: la clave del tipo en que va; vacía, en ninguno: sus unidades no se listan
    lista: str = ""


@app.put("/listas/carpetas")
def put_carpeta_de_lista(pedido: PedidoCarpeta, ctx: Contexto = Depends(contexto)) -> dict:
    """Poner una carpeta en un tipo (y sacarla del que la tenía), o en ninguno. 404 si no hay esa carpeta o ese tipo."""
    return _listas_ahora(ctx, lambda m: m.asignar(ctx, pedido.ruta, pedido.lista))


class PedidoLista(BaseModel):
    nombre: str | None = None
    icono: str | None = None
    forma: str | None = None
    #: en qué lugar queda su pestaña (0, la primera)
    lugar: int | None = None


@app.patch("/listas/{clave}")
def patch_lista(clave: str, pedido: PedidoLista, ctx: Contexto = Depends(contexto)) -> dict:
    """Cambiar el nombre, el ícono, la forma o el lugar de un tipo; su clave queda. 404 si no está; 422 si no sirve."""
    return _listas_ahora(ctx, lambda m: m.cambiar(ctx, clave, **pedido.model_dump(exclude_unset=True)))


@app.delete("/listas/{clave}")
def delete_lista(clave: str, ctx: Contexto = Depends(contexto)) -> dict:
    """Quitar un tipo: sus carpetas quedan sin ninguno. 404 si no está; 422 si es el único que queda."""
    return _listas_ahora(ctx, lambda m: m.borrar(ctx, clave))


# ── los colores principales de un tema y los temas propios (`[temas]`, telar.temas): ⚙ temas ─────────────


def _temas_ahora(ctx: Contexto) -> dict:
    """Lo que muestra ⚙ temas, leído de nuevo de los archivos: lo que se acaba de escribir. Y lo escrito en la raíz se
    commitea y se sube al rato, solo ese archivo (telar.temas.subir_luego), para que llegue a las otras máquinas."""
    from telar import config as mod_config
    from telar import temas

    config = mod_config.cargar(ctx.config.origen)
    temas.subir_luego(config)
    return {"ok": True, **temas.para_la_configuracion(config)}


@app.get("/temas")
def get_temas(ctx: Contexto = Depends(contexto)) -> dict:
    """Cada tema que se puede elegir (los de fábrica y después los propios) con sus colores propios (`propios`: color →
    #rrggbb; vacío, de fábrica; los de la raíz con los de esta máquina encima), su `base` (de uno propio), si es de fábrica
    y dónde vive (`vive`: «raiz», todas las máquinas; «maquina», solo esta; «mixto»; `en_raiz` y `en_maquina`, qué color
    está dónde), y los colores que se pueden cambiar (`fondos`, `tintas`); `raiz`, el archivo de la raíz ("" sin raíz), y
    `maquina`, la configuración. Cuál se ve lo sabe el navegador."""
    from telar import temas

    return temas.para_la_configuracion(ctx.config)


class PedidoTemaNuevo(BaseModel):
    #: el tema del que parte: uno de fábrica, o uno propio (se copian su base y sus colores)
    base: str = ""


@app.put("/temas/{tema}")
def put_tema(tema: str, pedido: PedidoTemaNuevo, ctx: Contexto = Depends(contexto)) -> dict:
    """Un tema propio nuevo, en la raíz: `[temas.<tema>] base = "<base>"` (y los colores de la base, si es propia). 409 si ya
    hay uno así; 422 si el nombre no sirve (uno de fábrica, mayúsculas, espacios…) o la base no existe."""
    from telar import config as mod_config
    from telar import temas

    try:
        temas.nuevo(ctx.config, tema, pedido.base)
    except FileExistsError:
        raise ErrorDeServicio(f"ya hay un tema «{tema}»", 409) from None
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeServicio(str(e), 422) from e
    return _temas_ahora(ctx)


@app.patch("/temas/{tema}")
def patch_tema(tema: str, pedido: PedidoAjustes, ctx: Contexto = Depends(contexto)) -> dict:
    """Cambiar algunos colores de un tema sin tocar los demás: escribe solo esas líneas de `[temas.<tema>]` en la raíz (y las
    saca de la configuración de la máquina, que las taparía); vacío o null vuelve al de fábrica (al de su base, si es
    propio), en las dos. Un color que se lee mal se escribe igual (la página lo avisa); uno que no es un color, no: 422."""
    from telar import config as mod_config
    from telar import temas

    try:
        temas.cambiar(ctx.config, tema, pedido.valores)
    except KeyError:
        raise ErrorDeServicio(f"no hay un tema «{tema}»", 404) from None
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeServicio(str(e), 422) from e
    return _temas_ahora(ctx)


@app.delete("/temas/{tema}")
def delete_tema(tema: str, ctx: Contexto = Depends(contexto)) -> dict:
    """Quitar `[temas.<tema>]` de la raíz y de la máquina: uno de fábrica vuelve entero al de fábrica; uno propio deja de
    existir (409 si un modo o un mundo de esta máquina lo tiene puesto, con quién)."""
    from telar import config as mod_config
    from telar import temas

    try:
        hubo = temas.quitar(ctx.config, tema)
    except temas.EnUso as e:
        raise ErrorDeServicio(str(e), 409) from e
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeServicio(str(e), 422) from e
    if not hubo:
        raise ErrorDeServicio(f"no hay [temas.{tema}] en la configuración", 404)
    return _temas_ahora(ctx)


# ── los estilos de los glifos (telar.glifos) ──────────────────────────────────────


class PedidoEstilo(BaseModel):
    valores: dict = {}


@app.get("/glifos")
def get_glifos(ctx: Contexto = Depends(contexto)) -> dict:
    """Los estilos de los glifos de la página, cada uno con todos sus valores, y el catálogo de parámetros."""
    from telar import glifos

    return {"catalogo": glifos.catalogo(), "estilos": glifos.todos(ctx.config)}


@app.put("/glifos/{estilo}")
def put_glifos(estilo: str, pedido: PedidoEstilo, ctx: Contexto = Depends(contexto)) -> dict:
    """Crear o cambiar un estilo: escribe `[glifos.<estilo>]` con lo que difiere de fábrica."""
    from telar import config as mod_config
    from telar import glifos

    try:
        glifos.guardar(ctx.config.origen, estilo, pedido.valores)
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeServicio(str(e), 422) from e
    return {"ok": True, "estilos": glifos.todos(mod_config.cargar(ctx.config.origen))}


@app.delete("/glifos/{estilo}")
def delete_glifos(estilo: str, ctx: Contexto = Depends(contexto)) -> dict:
    """Quitar `[glifos.<estilo>]`: uno propio desaparece; «base» vuelve a ser el de fábrica."""
    from telar import config as mod_config
    from telar import glifos

    if not glifos.borrar(ctx.config.origen, estilo):
        raise ErrorDeServicio(f"no hay [glifos.{estilo}] en la configuración", 404)
    return {"ok": True, "estilos": glifos.todos(mod_config.cargar(ctx.config.origen))}


@app.get("/compartir/destinos", response_model=servicio_compartir.Destinos)
def get_destinos(ctx: Contexto = Depends(contexto)):
    """Los proveedores que reciben algo compartido (`telar compartir --destinos`)."""
    return servicio_compartir.destinos(ctx)


class PedidoCompartir(BaseModel):
    a: str
    url: str = ""
    texto: str = ""
    titulo: str = ""


@app.post("/compartir", response_model=servicio_compartir.Compartido)
def post_compartir(pedido: PedidoCompartir, ctx: Contexto = Depends(contexto)):
    """Llevar algo compartido a un hilo (`hilo:<nombre>`) o a un proveedor (`telar compartir`)."""
    return servicio_compartir.llevar(ctx, pedido.a, url=pedido.url, texto=pedido.texto, titulo=pedido.titulo)


@app.get("/hilos/leer", response_model=servicio_historias.Historia)
def get_leer(hilo: str, ultimos: int = 0, maquina: str = "", enteras: bool = False, ctx: Contexto = Depends(contexto)):
    """Lo último de un hilo, de esta máquina o de otra por el bus (`telar hilo leer <hilo> --json`). `enteras`: sin
    cortar sus respuestas (la lectura y la conversación de la página, donde se comentan)."""
    return servicio_historias.leer(ctx, hilo, ultimos=ultimos, maquina=maquina, enteras=enteras)


class PedidoEscribirle(BaseModel):
    hilo: str
    texto: str = ""
    #: solo otro ⏎, sin texto: lo escrito no aparece en su conversación
    repuesto: bool = False


@app.post("/hilos/escribir", response_model=servicio_actuar.Escrito)
def post_escribirle(pedido: PedidoEscribirle, ctx: Contexto = Depends(contexto)):
    """Escribirle a un hilo de esta máquina, tal cual, como en su terminal (la barra de mensaje mirando ese hilo). Con un
    permiso o una pregunta en su pantalla no se teclea nada, que lo contestaría: queda en su casilla."""
    return servicio_actuar.escribirle(ctx, pedido.hilo, pedido.texto, repuesto=pedido.repuesto)


class PedidoResponder(BaseModel):
    hilo: str
    #: el id de la pregunta (`pregunta.id` en lo que da /hilos/leer)
    id: str
    #: {pregunta: respuesta}, una por pregunta
    respuestas: dict[str, str]
    maquina: str = ""


@app.post("/hilos/responder", response_model=servicio_historias.Respondido)
def post_responder(pedido: PedidoResponder, response: Response, ctx: Contexto = Depends(contexto)):
    """Contestar lo que el agente de un hilo pregunta con opciones, en vez de hacerlo en su terminal: el mod de telar se
    lo entrega al diálogo (docs/contratos.md, «telar hilo leer»). Alias de `POST /objetos/permiso:<hilo>/contestar`
    (con `respuestas` y `pregunta`); la vista conversación la sigue usando, con el id de la pregunta que lee."""
    response.headers[ALIAS] = "POST /objetos/permiso:<hilo>/contestar"
    return servicio_historias.responder(ctx, pedido.hilo, pedido.id, pedido.respuestas, maquina=pedido.maquina)


from telar.servicios import respuestas as servicio_respuestas


@app.get("/hilos/comentarios", response_model=servicio_respuestas.Comentarios)
def get_comentarios_respuestas(hilo: str, maquina: str = "", ctx: Contexto = Depends(contexto)):
    """Los comentarios de la persona sobre las respuestas del agente de un hilo, ubicados en ellas (docs/contratos.md,
    «Los comentarios sobre las respuestas»). Viven en la máquina del hilo: de otra, por el bus."""
    return servicio_respuestas.ver(ctx, hilo, maquina=maquina)


@app.post("/hilos/comentarios", response_model=servicio_respuestas.Comentarios)
def post_comentarios_respuestas(pedido: servicio_respuestas.Pedido, ctx: Contexto = Depends(contexto)):
    """Comentar un tramo de una respuesta del agente, o editar o borrar un comentario que no se entregó: le llegan con
    el próximo mensaje de la persona (telar.respuestas)."""
    return servicio_respuestas.hacer(ctx, pedido)


from telar.servicios import notas_hilo as servicio_notas_hilo


@app.get("/hilos/notas", response_model=servicio_notas_hilo.Notas)
def get_notas_hilo(hilo: str, maquina: str = "", ctx: Contexto = Depends(contexto)):
    """Las notas de un hilo, en el orden en que se crearon (las mandadas también, con su `mandada`), y si su agente está
    ocupado (`telar notas --json`). Viven en la máquina del hilo: de otra, por el bus."""
    return servicio_notas_hilo.de_hilo(ctx, hilo, maquina=maquina)


class PedidoNotaHilo(BaseModel):
    hilo: str
    texto: str = ""
    #: quién la escribe: `persona` (la página), `hilo:<nombre>` o `agente:<clave>`
    autor: str = "persona"
    maquina: str = ""


@app.post("/hilos/notas", response_model=servicio_notas_hilo.Nota)
def post_nota_hilo(pedido: PedidoNotaHilo, ctx: Contexto = Depends(contexto)):
    """Dejar una nota nueva en un hilo, al final (`telar nota "…"`)."""
    return servicio_notas_hilo.crear(ctx, pedido.hilo, pedido.texto, autor=pedido.autor, maquina=pedido.maquina)


class PedidoEditarNotaHilo(PedidoNotaHilo):
    id: str


@app.patch("/hilos/notas", response_model=servicio_notas_hilo.Nota)
def patch_nota_hilo(pedido: PedidoEditarNotaHilo, ctx: Contexto = Depends(contexto)):
    """Su texto nuevo, en su lugar (`telar nota --editar N "…"`; lo que la página guarda mientras se escribe). 404 si ya
    no está."""
    return servicio_notas_hilo.editar(ctx, pedido.hilo, pedido.id, pedido.texto, autor=pedido.autor, maquina=pedido.maquina)


@app.delete("/hilos/notas", response_model=servicio_notas_hilo.Nota)
def delete_nota_hilo(hilo: str, id: str, maquina: str = "", ctx: Contexto = Depends(contexto)):
    """Borrar una nota (404 si ya no estaba)."""
    return servicio_notas_hilo.borrar(ctx, hilo, id, maquina=maquina)


class PedidoMandarNotaHilo(BaseModel):
    hilo: str
    id: str
    #: además de dejarla en su entrada, apretar ⏎
    enviar: bool = False
    #: si su agente está ocupado, que salga cuando termine su turno
    esperar: bool = False
    #: quitarle la espera (ya no sale sola)
    no_esperar: bool = False
    maquina: str = ""


@app.post("/hilos/notas/mandar")
def post_mandar_nota_hilo(pedido: PedidoMandarNotaHilo, ctx: Contexto = Depends(contexto)):
    """Mandarla como prompt a su hilo: escrita en su entrada sin ⏎ (o con `enviar`, enviada); queda con `mandada`. Si su
    agente trabaja o pregunta algo, 409 con `ocupado`; con `esperar`, queda en espera y sale sola al terminar su turno."""
    if pedido.no_esperar:
        return servicio_notas_hilo.no_esperar(ctx, pedido.hilo, pedido.id, maquina=pedido.maquina).model_dump()
    return servicio_notas_hilo.mandar(ctx, pedido.hilo, pedido.id, enviar=pedido.enviar, esperar=pedido.esperar,
                                 maquina=pedido.maquina).model_dump()


class PedidoVerNotasHilo(BaseModel):
    hilo: str
    maquina: str = ""


@app.post("/hilos/notas/vistas", response_model=servicio_notas_hilo.Vistas)
def post_notas_hilo_vistas(pedido: PedidoVerNotasHilo, ctx: Contexto = Depends(contexto)):
    """La persona vio las notas de un hilo (la página las tuvo a la vista): las de un hilo o un agente dejan de ser
    nuevas."""
    return servicio_notas_hilo.ver(ctx, pedido.hilo, maquina=pedido.maquina)


# lo de antes de las notas: los próximos prompts de la persona, con su forma de entonces (telar.servicios.borradores)
from telar.servicios import borradores as servicio_borradores


@app.get("/hilos/borradores", response_model=servicio_borradores.Borradores)
def get_borradores(hilo: str, maquina: str = "", ctx: Contexto = Depends(contexto)):
    """Las notas de un hilo que no se mandaron, como los borradores de antes (`telar hilo borradores --json`). Las de
    hoy: `/hilos/notas`."""
    return servicio_borradores.de_hilo(ctx, hilo, maquina=maquina)


class PedidoBorrador(BaseModel):
    hilo: str
    texto: str = ""
    #: el que se reescribe; sin él, uno nuevo al final
    id: str = ""
    maquina: str = ""


@app.post("/hilos/borradores", response_model=servicio_borradores.Borrador)
def post_borrador(pedido: PedidoBorrador, ctx: Contexto = Depends(contexto)):
    """Escribir un borrador: nuevo (sin `id`) o el mismo con su texto (lo que la página guarda mientras se escribe)."""
    return servicio_borradores.guardar(ctx, pedido.hilo, pedido.texto, id=pedido.id, maquina=pedido.maquina)


@app.delete("/hilos/borradores", response_model=servicio_borradores.Borrador)
def delete_borrador(hilo: str, id: str, maquina: str = "", ctx: Contexto = Depends(contexto)):
    """Borrar un borrador (404 si ya no estaba)."""
    return servicio_borradores.borrar(ctx, hilo, id, maquina=maquina)


class PedidoMandarBorrador(BaseModel):
    hilo: str
    id: str
    #: además de dejarlo en su entrada, apretar ⏎
    enviar: bool = False
    #: si su agente está ocupado, que salga cuando termine su turno
    esperar: bool = False
    #: quitarle la espera (ya no sale solo)
    no_esperar: bool = False
    maquina: str = ""


@app.post("/hilos/borradores/mandar")
def post_mandar_borrador(pedido: PedidoMandarBorrador, ctx: Contexto = Depends(contexto)):
    """Mandárselo a su hilo: escrito en su entrada sin ⏎ (o con `enviar`, enviado), y sale de la lista. Si su agente
    trabaja o pregunta algo, 409 con `ocupado`; con `esperar`, queda en espera y sale solo al terminar su turno."""
    if pedido.no_esperar:
        return servicio_borradores.no_esperar(ctx, pedido.hilo, pedido.id, maquina=pedido.maquina).model_dump()
    return servicio_borradores.mandar(ctx, pedido.hilo, pedido.id, enviar=pedido.enviar, esperar=pedido.esperar,
                                      maquina=pedido.maquina).model_dump()


from telar.servicios import documentos as servicio_documentos


@app.get("/hilos/documento", response_model=servicio_documentos.Documento)
def get_documento(hilo: str = "", archivo: str = "", ctx: Contexto = Depends(contexto)):
    """La carpeta de un hilo y uno de sus archivos (su documento, si no se pide otro), para leerlos. Sin hilo,
    un archivo o una carpeta de la máquina, salvo lo secreto (con «máquina:», de otra). Lo que no está donde se
    pidió se busca en las otras máquinas; lo que no se pudo viene en `error` y `falla` (docs/contratos.md)."""
    return servicio_documentos.documento(ctx, hilo, archivo)


from telar.servicios import comentarios as servicio_comentarios


@app.get("/comentarios", response_model=servicio_comentarios.Comentarios)
def get_comentarios(ruta: str, ctx: Contexto = Depends(contexto)):
    """Los comentarios de un archivo (el de al lado, `.<nombre>.marginalia.json`), cada hilo ubicado en el texto de hoy
    (docs/contratos.md, «Los comentarios de un archivo»). Con «máquina:» delante, los de otra máquina, por el bus."""
    return servicio_comentarios.ver_en(ctx, ruta)


@app.post("/comentarios", response_model=servicio_comentarios.Comentarios)
def post_comentarios(pedido: servicio_comentarios.Pedido, ctx: Contexto = Depends(contexto)):
    """Comentar un tramo de un archivo, o responder, resolver, reabrir, editar o borrar un hilo; devuelve cómo quedaron
    sus comentarios. El archivo de al lado se commitea y se sube solo, al rato (telar.servicios.comentarios)."""
    return servicio_comentarios.hacer_en(ctx, pedido)


@app.get("/skills", response_model=servicio_skills.Skills)
def get_skills(hilo: str = "", carpeta: str = "", ctx: Contexto = Depends(contexto)):
    """Las skills del agente de un hilo, y cuántas veces usó cada una (`telar agente skills --json`); con `carpeta`
    y sin hilo, las de un hilo nuevo ahí."""
    return servicio_skills.skills(ctx, hilo, carpeta)


# ── los procesos periódicos: aquí, o en la máquina de `[periodicos] en` por el bus ───

from telar.servicios import periodicos as servicio_periodicos


@app.get("/periodicos", response_model=servicio_periodicos.Respuesta)
def get_periodicos(ctx: Contexto = Depends(contexto)):
    """Los procesos periódicos, con su horario y su última corrida (`telar periodicos ver --json`)."""
    return servicio_periodicos.orden(ctx, ["ver"])


class PedidoPeriodicos(BaseModel):
    #: el verbo y sus argumentos, como en la CLI: ["log", "correo", "--lineas", "200"], ["pausar", "correo"]…
    argv: list[str]


@app.post("/periodicos", response_model=servicio_periodicos.Respuesta)
def post_periodicos(pedido: PedidoPeriodicos, ctx: Contexto = Depends(contexto)):
    """Un verbo de `telar periodicos` (`log`, `horario`, `skills`, `ahora`, `pausar`, `editar`…; no `correr`)."""
    return servicio_periodicos.orden(ctx, pedido.argv)


# ── la bandeja del equipo, del lado de su dueño (la página del equipo es otra app: telar.api_equipo) ──

from telar.servicios import equipo as servicio_equipo


@app.get("/equipo/bandeja", response_model=servicio_equipo.Bandeja)
def get_bandeja(todas: bool = False, maquina: str = "", ctx: Contexto = Depends(contexto)):
    """Lo que el equipo sugirió o pidió y falta decidir (`telar equipo sugerencias`); `maquina`, donde vive."""
    return servicio_equipo.bandeja(ctx, todas=todas, maquina=maquina)


class PedidoDecision(BaseModel):
    nota: str = ""
    #: con «existe»: la tarea que ya existe (T123)
    tarea: str = ""
    maquina: str = ""


@app.post("/equipo/{ident}/revisando", response_model=servicio_equipo.Sugerencia)
def post_revisando(ident: str, pedido: PedidoDecision, quien: str = "gestion", ctx: Contexto = Depends(contexto)):
    """Anotar que alguien la está revisando (`telar equipo revisando`)."""
    return servicio_equipo.revisando(ctx, ident, quien=quien, maquina=pedido.maquina)


@app.post("/equipo/{ident}/{decision}", response_model=servicio_equipo.Sugerencia)
def post_decision(ident: str, decision: str, pedido: PedidoDecision, ctx: Contexto = Depends(contexto)):
    """Aceptar, rechazar o decir que ya existe (`telar equipo aceptar|rechazar|existe`)."""
    return servicio_equipo.decidir(ctx, ident, decision, nota=pedido.nota, tarea=pedido.tarea, maquina=pedido.maquina)


# ── los hilos de las otras personas, y escribirles (telar.entre_personas) ─────────

from telar.servicios import directorio as servicio_directorio


@app.get("/directorio", response_model=servicio_directorio.Directorio)
def get_directorio(ctx: Contexto = Depends(contexto)):
    """Los hilos que publican las otras personas del bus (`telar directorio`): nombre, si vive, carpeta, una línea."""
    return servicio_directorio.ver(ctx)


class PedidoEscribir(BaseModel):
    persona: str
    #: la palabra del hilo (`ext` en el directorio)
    hilo: str
    texto: str
    asunto: str = ""


@app.post("/directorio/escribir", response_model=servicio_directorio.Escrito)
def post_directorio_escribir(pedido: PedidoEscribir, ctx: Contexto = Depends(contexto)):
    """Un mensaje a un hilo de otra persona, a su casilla (`telar mensaje persona+hilo@… -s "asunto"`)."""
    return servicio_directorio.escribir(ctx, pedido.persona, pedido.hilo, pedido.texto, asunto=pedido.asunto)


# ── la ficha de un agente, para la barra de la derecha (telar.servicios.agentes) ──

from telar.servicios import agentes as servicio_agentes


@app.get("/agentes", response_model=servicio_agentes.Agentes)
def get_agentes(ctx: Contexto = Depends(contexto)):
    """Todos los agentes residentes con su estado: vivo, atención, el peso de su conversación, si rota y sus
    encargos. Los de otra máquina se le piden a esa por el bus."""
    return servicio_agentes.lista(ctx)


class PedidoRotar(BaseModel):
    hilo: str
    maquina: str = ""


@app.post("/agentes/rotar")
def post_agentes_rotar(pedido: PedidoRotar, ctx: Contexto = Depends(contexto)) -> dict:
    """Rotar ya la conversación de un agente, con relevo: se le pide escribirlo, y al terminar ese turno rota."""
    return servicio_agentes.rotar(ctx, pedido.hilo, pedido.maquina)


class PedidoAgenteNuevo(BaseModel):
    nombre: str
    para: str = ""
    icono: str = ""


@app.post("/agentes/nuevo")
def post_agentes_nuevo(pedido: PedidoAgenteNuevo, ctx: Contexto = Depends(contexto)) -> dict:
    """Un agente residente nuevo, en esta máquina: su carpeta en `[agentes] carpeta` (que se configura si faltaba)."""
    return servicio_agentes.nuevo(ctx, pedido.nombre, pedido.para, pedido.icono)


class PedidoAgente(BaseModel):
    agente: str
    #: la máquina donde vive, si es otra: se le pide a ella por el bus
    maquina: str = ""


@app.post("/agentes/abrir")
def post_agentes_abrir(pedido: PedidoAgente, ctx: Contexto = Depends(contexto)) -> dict:
    """Abrir el hilo de un agente (retomando su conversación), en la máquina donde vive. 409 si falta el motor."""
    return servicio_agentes.abrir(ctx, pedido.agente, pedido.maquina)


@app.post("/agentes/eliminar")
def post_agentes_eliminar(pedido: PedidoAgente, ctx: Contexto = Depends(contexto)) -> dict:
    """Eliminar a un agente: sus hilos al archivo y su carpeta a `_eliminados` (`telar agentes eliminar`), en la
    máquina donde vive."""
    return servicio_agentes.eliminar(ctx, pedido.agente, pedido.maquina)


@app.post("/agentes/restaurar")
def post_agentes_restaurar(pedido: PedidoAgente, ctx: Contexto = Depends(contexto)) -> dict:
    """Traer de vuelta a un agente eliminado (`telar agentes restaurar`): aquí, o en la máquina que lo eliminó (la
    que se diga, o la de su marca) si el movimiento todavía no llega a esta."""
    return servicio_agentes.restaurar(ctx, pedido.agente, pedido.maquina)


@app.get("/agentes/eliminados")
def get_agentes_eliminados(ctx: Contexto = Depends(contexto)) -> dict:
    """Los agentes eliminados que se pueden traer de vuelta, cada uno con su `mundo` ("" sin clasificar): la página no
    nombra a uno de otro mundo que el puesto."""
    from telar import agentes as mod_agentes

    return {"eliminados": mod_agentes.eliminados(ctx.config)}


@app.get("/agentes/del-hilo", response_model=servicio_agentes.FichaAgente)
def get_agente_del_hilo(hilo: str, maquina: str = "", ctx: Contexto = Depends(contexto)):
    """El agente residente del que es ese hilo: su definición, su CLAUDE.md, su último relevo y el peso de su
    conversación. 404 si el hilo no es de un agente."""
    return servicio_agentes.del_hilo(ctx, hilo, maquina=maquina)


# ── el alojamiento del servidor, para quien lo administra (telar.alojamiento) ──────────


class PedidoTopes(BaseModel):
    #: a quién (vacío: los topes con que nacen los alojados nuevos)
    persona: str = ""
    memoria: str
    cpu: str


def _alojamiento(ctx, pedido: dict) -> dict:
    from telar import alojamiento

    try:
        return alojamiento.pedir(ctx.config, pedido)
    except alojamiento.ErrorDeAlojamiento as e:
        raise ErrorDeServicio(str(e), e.codigo) from None


@app.get("/alojamiento")
def get_alojamiento(ctx: Contexto = Depends(contexto)) -> dict:
    """Los alojados del servidor, con sus topes, y los topes con que nacen los nuevos. Solo para quien lo administra:
    desde la máquina que sea, por el bus."""
    return _alojamiento(ctx, {"accion": "ver"})


@app.post("/alojamiento/topes")
def post_alojamiento_topes(pedido: PedidoTopes, ctx: Contexto = Depends(contexto)) -> dict:
    """Cambiar los topes de memoria y CPU de un alojado (se aplican ya), o los de los nuevos (sin `persona`)."""
    return _alojamiento(ctx, {"accion": "topes", "persona": pedido.persona, "memoria": pedido.memoria, "cpu": pedido.cpu})


class PedidoActualizarAlojado(BaseModel):
    persona: str
    #: vacía: la de este telar
    version: str = ""


@app.post("/alojamiento/actualizar")
def post_alojamiento_actualizar(pedido: PedidoActualizarAlojado, ctx: Contexto = Depends(contexto)) -> dict:
    """Actualizar el telar de un alojado (a la versión de este, si no se dice): corre aparte, un par de minutos;
    `GET /alojamiento` dice cuándo terminó."""
    return _alojamiento(ctx, {"accion": "actualizar", "persona": pedido.persona, "version": pedido.version})


# ── la gestión de personas del bus (telar.personas) ───────────────────────────────

from telar.servicios import personas as servicio_personas


@app.get("/personas", response_model=servicio_personas.Personas)
def get_personas(ctx: Contexto = Depends(contexto)):
    """Quién tiene cuenta en el bus y con qué rol, y quién pidió entrar (`telar bus personas|pedidos`). Solo para el
    dueño del bus y los admin."""
    return servicio_personas.ver(ctx)


class PedidoPersonas(BaseModel):
    #: con aprobar y rechazar: el id del pedido
    pedido: str = ""
    #: con quitar y rol: su nombre en el bus
    nombre: str = ""
    #: con rol: admin o miembro; con aprobar, el rol con que entra (miembro si no se dice)
    rol: str = ""


@app.post("/personas/{accion}", response_model=servicio_personas.Personas)
def post_personas(accion: str, pedido: PedidoPersonas, ctx: Contexto = Depends(contexto)):
    """Aprobar o rechazar un pedido, quitar una cuenta o cambiarle el rol (`telar bus aprobar|rechazar|quitar|rol`).
    Devuelve lo que hay después, con `hecho`."""
    return servicio_personas.hacer(ctx, accion, pedido=pedido.pedido, nombre=pedido.nombre, rol=pedido.rol)


# ── archivos de esta máquina, para la página (telar.servicios.archivos) ───────────



@app.get("/archivos", response_model=servicio_archivos.Archivo, responses={204: {"description": "con `si_hay`: no está"}})
def get_archivo(ruta: str, maquina: str = "", si_hay: bool = False, ctx: Contexto = Depends(contexto)):
    """Un archivo de esta máquina, salvo lo secreto (telar.servicios.archivos), hasta 2 MB. Con `maquina`
    (o una ruta `máquina:ruta`), el de otra máquina, que su nodo lee por el bus con sus propios límites. Con `si_hay`,
    uno que no está es un 204 sin cuerpo y no un 404: para quien pregunta si hay (la memoria de un lienzo que todavía
    no guarda nada), que no esté no es un error, y el navegador no lo anota como uno."""
    try:
        return servicio_archivos.leer_en(ctx, ruta, maquina)
    except ErrorDeServicio as e:
        if si_hay and e.codigo == 404:
            from fastapi import Response

            return Response(status_code=204)
        raise


@app.get("/archivos/md", response_model=servicio_archivos.Hallados)
def get_archivos_md(carpeta: str, hondo: int = 3, ctx: Contexto = Depends(contexto)):
    """Los .md de una carpeta de la raíz, hasta `hondo` niveles, con su fecha."""
    return servicio_archivos.buscar_md(ctx, carpeta, min(max(hondo, 0), 5))


from telar.servicios import resolver as servicio_resolver


@app.get("/archivos/resolver", response_model=servicio_resolver.Resolucion)
def get_archivos_resolver(ruta: str, carpeta: str = "", nombradas: list[str] | None = Query(None), maquina: str = "",
                          ctx: Contexto = Depends(contexto)):
    """Dónde está un archivo que nombró el agente de un hilo (`ruta`, como la escribió), con la carpeta del hilo y
    las carpetas nombradas antes en su mensaje (`nombradas`, la más cercana primero): la ruta, si es una, o los
    candidatos, si hay varios que se llaman así (telar.servicios.resolver). Con `maquina`, en esa máquina."""
    return servicio_resolver.resolver_en(ctx, ruta, carpeta, nombradas or [], maquina)


class PedidoArchivo(BaseModel):
    ruta: str
    texto: str


@app.get("/archivos/ver")
def get_ver(ruta: str, maquina: str = "", codigo: bool = False, ctx: Contexto = Depends(contexto)):
    """Un .html para verlo dibujado (en un iframe de la página), de esta máquina o de otra (como GET /archivos), entero,
    pese lo que pese: de aquí se manda de a poco, sin tenerlo entero en memoria; de otra máquina se trae antes por
    trozos (telar.servicios.archivos, `traer`). Va con `sandbox`: corre sus scripts en un origen propio, sin la llave de
    la página ni su API. Lleva inyectado el script que deja comentarlo desde la página (`inyectar_comentar`). Con
    `codigo`, su código, como texto. Lo que no se pudo vuelve como una página que se lo dice a la del visor (`falla_ver`),
    para que muestre su estado y no una línea suelta en el iframe."""
    from fastapi.responses import RedirectResponse, StreamingResponse

    if not re.sub(r"^[A-Za-z0-9][\w-]*:(?!//)", "", ruta).lower().endswith((".html", ".htm")):
        raise ErrorDeServicio(f"{ruta}: solo un .html se ve dibujado", 415)
    if not codigo:
        # a su dirección con forma de carpeta (`/archivos/carpeta`): ahí lo que nombra con rutas relativas (sus
        # imágenes, su CSS, su JS, también con ../) se pide al lado, y se sirve con su boleto
        try:
            en, entera, alcance = servicio_archivos.donde_html(ctx, ruta, maquina)
        except ErrorDeServicio as e:
            return falla_ver(e, f"{maquina}:{ruta}" if maquina else ruta)
        if alcance:
            dentro = Path(entera).relative_to(alcance).as_posix()
            # relativa a esta (`/api/archivos/ver`): la misma API, donde esté montada
            return RedirectResponse(f"carpeta/{boleto_carpeta(en, alcance)}/{quote(dentro)}?comentar=1",
                                    status_code=303)
    try:
        f, alla = servicio_archivos.abrir_entero(ctx, ruta, maquina)
    except ErrorDeServicio as e:
        return falla_ver(e, f"{maquina}:{ruta}" if maquina else ruta)
    if not alla.lower().endswith((".html", ".htm")):
        f.close()
        raise ErrorDeServicio(f"{ruta}: solo un .html se ve dibujado", 415)
    cabeceras = {"Content-Security-Policy": "sandbox allow-scripts allow-popups", "X-Content-Type-Options": "nosniff"}
    if codigo:
        return StreamingResponse(con_comentar(f, None), media_type="text/plain; charset=utf-8", headers=cabeceras)
    return StreamingResponse(con_comentar(f, etiqueta_comentar()), media_type="text/html; charset=utf-8",
                             headers=cabeceras)


# ── lo que carga un .html dibujado a su lado: una carpeta con boleto ─────────────────────────────────────────────

#: con qué se firman los boletos: uno nuevo cada vez que arranca la API (un boleto de antes ya no vale: el visor, al
#: volver a abrir el .html, pide uno nuevo). No es la llave de la página, que nunca llega al iframe
_SECRETO_CARPETAS = os.urandom(32)
#: cuánto vale un boleto: una tarde de revisión. Lo que el .html pide después (una imagen que carga al bajar), ya no
BOLETO_CARPETA = 4 * 3600


def _firmar(texto: str) -> str:
    import hashlib
    import hmac

    return hmac.new(_SECRETO_CARPETAS, texto.encode(), hashlib.sha256).hexdigest()[:32]


def boleto_carpeta(maquina: str, alcance: str, ahora: float | None = None) -> str:
    """El boleto que deja pedir, por un rato (BOLETO_CARPETA), los archivos de `alcance` (una carpeta de `maquina`, ""
    esta): un tramo de la dirección, firmado. Lo lleva la dirección del .html dibujado, y así sus rutas relativas lo
    llevan solas; un `../` de más lo pierde, y no sale de la carpeta."""
    import base64
    import time

    expira = int((time.time() if ahora is None else ahora) + BOLETO_CARPETA)
    datos = base64.urlsafe_b64encode(json.dumps([maquina, alcance, expira], ensure_ascii=False).encode()).decode()
    return f"{datos.rstrip('=')}.{_firmar(datos.rstrip('='))}"


def leer_boleto(boleto: str, ahora: float | None = None) -> tuple[str, str]:
    """(la máquina, la carpeta) de un boleto que vale; 403 si no vale (mal firmado, vencido)."""
    import base64
    import hmac
    import time

    datos, _, firma = boleto.partition(".")
    if not datos or not hmac.compare_digest(firma, _firmar(datos)):
        raise ErrorDeServicio("ese boleto no vale: vuelve a abrir el .html", 403)
    maquina, alcance, expira = json.loads(base64.urlsafe_b64decode(datos + "=" * (-len(datos) % 4)))
    if (time.time() if ahora is None else ahora) > expira:
        raise ErrorDeServicio("el boleto venció: vuelve a abrir el .html", 403)
    return str(maquina), str(alcance)


@app.get("/archivos/carpeta/{boleto}/{resto:path}")
def get_carpeta(boleto: str, resto: str, request: Request, comentar: bool = False, ctx: Contexto = Depends(contexto)):
    """Un archivo de la carpeta de un .html dibujado (`alcance_html`), de esta máquina o de otra: el .html mismo (con
    `comentar`, con el script de comentarlo) y lo que nombra con rutas relativas. Lo pide el iframe aislado, que no
    lleva la cookie de la página: lo autoriza el `boleto` de la dirección (`boleto_carpeta`), y la API lo deja pasar
    sin llave (telar.api_web). Nada fuera de la carpeta, nada secreto y nada de lo que veta `[bus] no_leer`. Todo va
    aislado (`sandbox`) y se deja leer desde el origen del iframe ("null"), para un `fetch` o un módulo de JS. Lo que
    no está, si era el .html o una página a la que el .html navegó (`Sec-Fetch-Dest: iframe`), vuelve como la página
    que se lo dice al visor (`falla_ver`, con la ruta que faltó); lo demás (una imagen), como un error."""
    import mimetypes
    import posixpath

    from fastapi.responses import StreamingResponse

    maquina, alcance = leer_boleto(boleto)
    limpio = posixpath.normpath("/" + resto).lstrip("/")
    if not resto or limpio.startswith("..") or "\x00" in resto:
        raise ErrorDeServicio(f"{resto}: fuera de la carpeta del .html", 403)
    ruta = posixpath.join(alcance, limpio)
    es_html = limpio.lower().endswith((".html", ".htm"))
    try:
        f, _ = servicio_archivos.abrir_entero(ctx, ruta, maquina, dentro=alcance)
    except ErrorDeServicio as e:
        if comentar:
            # el .html mismo, que el visor ya sabe cuál es
            return falla_ver(e)
        if request.headers.get("sec-fetch-dest") in ("iframe", "document"):
            return falla_ver(e, _con_maquina(ruta, maquina), navego=True)
        raise
    tipo = mimetypes.guess_type(limpio)[0] or "application/octet-stream"
    if tipo.startswith("text/") or tipo in ("application/javascript", "application/json", "image/svg+xml"):
        tipo += "; charset=utf-8"
    cabeceras = {"Content-Security-Policy": "sandbox allow-scripts allow-popups", "X-Content-Type-Options": "nosniff",
                 "Access-Control-Allow-Origin": "*", "Cache-Control": "no-cache"}
    return StreamingResponse(con_comentar(f, etiqueta_comentar() if comentar and es_html else None), media_type=tipo,
                             headers=cabeceras)


#: el script que se le inyecta a un .html dibujado (pagina/src/incrustado/comentar-html.ts, empaquetado)
COMENTAR_HTML = Path(__file__).parent / "web" / "comentar-html.js"
#: de a cuánto se manda un archivo entero
BLOQUE = 1 << 20


def etiqueta_comentar() -> str | None:
    """La etiqueta del script que deja comentar un .html dibujado, o None sin el script empaquetado (una copia de telar
    sin `npm run navegador`): entonces el .html va tal cual."""
    try:
        js = COMENTAR_HTML.read_text(encoding="utf-8")
    except OSError:
        return None
    # que nada de adentro cierre la etiqueta antes de tiempo
    return '<script data-telar="comentar">' + js.replace("</script", "<\\/script") + "</script>"


def inyectar_comentar(html: str) -> str:
    """El .html con el script que avisa a la página lo que se selecciona y dibuja los tramos comentados, por
    `postMessage` (docs/contratos.md, «Los comentarios de un archivo»): al final de su `body` (o del documento, si no
    tiene), para que corra con el documento ya armado y después de sus propios scripts. No toca nada más del archivo.
    Sin el script empaquetado, el .html va tal cual. Es lo mismo que hace `con_comentar` sobre un archivo abierto."""
    etiqueta = etiqueta_comentar()
    if etiqueta is None:
        return html
    i = html.lower().rfind("</body")
    return html[:i] + etiqueta + html[i:] if i != -1 else html + etiqueta


def _ultimo_body(f) -> int:
    """Dónde empieza el último `</body` (sin importar mayúsculas) del archivo abierto `f`, o -1: se busca desde el
    final, de a BLOQUE, sin leerlo entero (casi siempre está en el último)."""
    aguja = b"</body"
    fin = f.seek(0, 2)
    while fin > 0:
        ini = max(0, fin - BLOQUE)
        f.seek(ini)
        # y unos bytes del bloque de después: una que quede partida entre los dos
        i = f.read(fin - ini + len(aguja) - 1).lower().rfind(aguja)
        if i != -1:
            return ini + i
        fin = ini
    return -1


def con_comentar(f, etiqueta: str | None):
    """El archivo abierto `f`, de a BLOQUE, con `etiqueta` antes de su último `</body` (o al final, si no tiene; sin
    etiqueta, tal cual), y lo cierra al terminar: lo que manda `/archivos/ver`, sin tenerlo entero en memoria."""
    try:
        corte = _ultimo_body(f) if etiqueta is not None else -1
        f.seek(0)
        if corte != -1:
            falta = corte
            while falta > 0 and (b := f.read(min(BLOQUE, falta))):
                falta -= len(b)
                yield b
        if etiqueta is not None and corte != -1:
            yield etiqueta.encode("utf-8")
        while b := f.read(BLOQUE):
            yield b
        if etiqueta is not None and corte == -1:
            yield etiqueta.encode("utf-8")
    finally:
        f.close()


def _con_maquina(ruta: str, maquina: str) -> str:
    """Una ruta como la nombra el visor: con «máquina:» delante si es de otra, y con ~ si es de la casa de aquí."""
    if maquina and not re.match(r"^[A-Za-z0-9][\w-]*:(?!//)", ruta):
        return f"{maquina}:{ruta}"
    casa = str(Path.home())
    return "~" + ruta[len(casa):] if not maquina and (ruta == casa or ruta.startswith(casa + "/")) else ruta


def falla_ver(e: ErrorDeServicio, ruta: str = "", *, navego: bool = False):
    """Lo que no se pudo de `/archivos/ver`, como lo que carga el iframe: una página chica que lo dice y se lo avisa a
    la del visor por `postMessage` (`tipo: 'falla'`, con el caso, la frase, la `ruta` de lo que faltó como se pidió y
    `navego` si es una página a la que el .html navegó; web/html-protocolo.ts), para que muestre el estado de un
    documento que no se pudo (componentes/estado-documento.ts) en vez de la página de error. Aislada como lo demás que
    sale de aquí."""
    import html as mod_html

    from fastapi.responses import HTMLResponse

    aviso = json.dumps({"telar": "telar-comentar-html", "tipo": "falla", "caso": servicio_archivos.caso_de(e.codigo),
                        "error": str(e), "ruta": ruta, "navego": navego}, ensure_ascii=False).replace("</", "<\\/")
    cuerpo = (f"<!doctype html><meta charset='utf-8'><body style='font:14px sans-serif;color:#888;padding:1em'>"
              f"<p>{mod_html.escape(str(e))}</p><script>parent.postMessage({aviso}, '*')</script></body>")
    return HTMLResponse(cuerpo, status_code=e.codigo, headers={"Content-Security-Policy": "sandbox allow-scripts",
                                                                 "X-Content-Type-Options": "nosniff"})


class PedidoObjeto(BaseModel):
    params: dict = {}
    #: la versión que se leyó: si el objeto cambió desde entonces, 409 y no se hace
    version: str = ""


@app.get("/esperas", response_model=servicio_esperas.Esperas)
def get_esperas(tipo: list[str] | None = Query(None), mundo: list[str] | None = Query(None),
                ctx: Contexto = Depends(contexto)):
    """Lo que espera una decisión de la persona, de lo más viejo a lo más nuevo (`telar esperas --json`):
    permisos y preguntas en vivo de los hilos, el `avance` de las tareas y lo de los módulos.
    `tipo` (se repite) deja solo los de esos tipos de objeto; `mundo` (se repite), solo los de esos mundos de
    `[mundos]` (`sin-clasificar`: los que no calzan en ninguno). Una fuente que falla va en `fallas`."""
    return servicio_esperas.esperas(ctx, tipos=tuple(tipo or ()), mundos=tuple(mundo or ()))


@app.get("/decisiones/cerradas", response_model=servicio_decisiones.Cerradas)
def get_decisiones_cerradas(dias: int | None = Query(None, ge=0, le=90), ctx: Contexto = Depends(contexto)):
    """Las decisiones de la persona que se cerraron en los últimos `dias` (7), la más reciente primero, con cómo: la
    contestó ella, un agente anotó lo que ella le dijo, se retiró (y quién) o venció (`telar decisiones cerradas`)."""
    return servicio_decisiones.cerradas(ctx, dias)


@app.get("/decisiones/material", response_model=mod_entregable.Entregable)
def get_decisiones_material(decision: str = Query(...), material: str = Query(...), ctx: Contexto = Depends(contexto)):
    """Lo que se ve y se corrige de un material de una decisión, en su ventana: sus campos, su versión y, si no se edita aquí,
    por qué (`solo_lectura`). Sin `campos`, es algo que solo se abre. Se guarda con la acción `editar` de la decisión (POST
    /objetos/<decision>/acciones/editar, {material, campos, version_material}). 404 si no es de su material."""
    return servicio_decisiones.material(ctx, decision, material)


@app.get("/decisiones/franjas", response_model=servicio_decisiones.Franjas)
def get_decisiones_franjas(ctx: Contexto = Depends(contexto)):
    """Las líneas de los módulos arriba de la pestaña «decisiones» (vistas con `aparece = "decisiones"`): solo las que
    tienen algo por mirar. Corre el comando de cada una; la que falla va en `fallas`."""
    return servicio_decisiones.franjas(ctx)


@app.post("/esperas/despues")
def post_esperas_despues(direccion: str = Body(..., embed=True), version: str = Body("", embed=True),
                         maquina: str = Body("", embed=True), quitar: bool = Body(False, embed=True),
                         ctx: Contexto = Depends(contexto)):
    """«ahora no»: dejar para después una espera, como se vio (`version`), hasta mañana a primera hora o hasta que cambie
    (telar.despues); con `quitar`, que vuelva ya («volver a táctica»). No contesta nada ni toca la tarea. Se guarda en
    la máquina donde vive la espera (por el bus si es otra). {ok, hasta} o {ok, quitadas}; 400 si no es una dirección,
    409 si no se pudo."""
    from telar import despues

    r = (despues.quitar if quitar else despues.poner)(ctx, direccion, **({} if quitar else {"version": version}), maquina=maquina)
    if not r.get("ok"):
        raise HTTPException(400 if "no es la dirección" in str(r.get("error", "")) else 409, r.get("error") or "no se pudo")
    return r


@app.get("/avisos")
def get_avisos(ctx: Contexto = Depends(contexto)):
    """Los avisos que vienen de un archivo (`[avisos.<clave>]`, telar.avisos) que hay que decir ahora: `aviso` o `mal`,
    de la última hora, de esta máquina y de las otras (por el bus). {avisos: [{clave, maquina, nivel, linea, fecha,
    informe, sugerencias, problemas, visto}], fallas: {clave: motivo}}. La franja de la página muestra los que no están
    vistos."""
    from telar import avisos

    return avisos.de_todas(ctx.config)


@app.post("/avisos/visto")
def post_avisos_visto(clave: str = Body(..., embed=True), nivel: str = Body("", embed=True),
                      problemas: list[str] | None = Body(None, embed=True), maquina: str = Body("", embed=True),
                      ctx: Contexto = Depends(contexto)):
    """Dar por visto el aviso de la fuente `clave`, en la máquina donde vive su archivo (por el bus si es otra). Con
    `nivel` y `problemas`, lo que la persona vio; sin ellos, lo que dice el archivo ahora. Sale de nuevo con un problema
    nuevo, si sube de nivel o si pasó por ok. Uno de telar mismo que se ve en todas las máquinas (`tmux`) va con su
    `maquina`. 404 si no hay esa fuente; 409 si no se pudo."""
    from telar import avisos

    r = avisos.marcar_visto(ctx.config, clave, nivel, problemas, maquina=maquina)
    if not r.get("ok"):
        no_hay = clave not in avisos.DE_LA_RED and not any(f.clave == clave for f in getattr(ctx.config, "avisos", ()))
        raise HTTPException(404 if no_hay else 409, r.get("error") or "no se pudo")
    return r


@app.get("/buscar", response_model=servicio_buscar.Busqueda)
def get_buscar(q: str = "", fuente: list[str] | None = Query(None), mundo: list[str] | None = Query(None),
               limite: int = 50, tope: float = servicio_buscar.TOPE, releer: bool = False, primero: str = "",
               si_hay: bool = False, ctx: Contexto = Depends(contexto)):
    """Lo que calza con `q` en todo junto (`telar buscar --json`): lo que espera, las tareas, las casillas, los hilos, los
    proyectos, los objetos de cada tipo de un módulo que los lista y lo de cada bloque del día. `fuente` (se repite) deja
    solo esas (`bloque:<clave>` para un bloque, `objeto:<tipo>` para los de un tipo);
    `mundo` (se repite), solo lo de esos mundos; `limite`, cuántas de cada fuente (0: todas); `primero` (un mundo), lo
    de ese mundo y lo sin clasificar antes en cada fuente, antes de cortar al límite (Todo pasa el puesto); `si_hay`, que
    una `fuente` que aquí no hay se deje fuera en vez de ser un 404 (⌘K pide tres de una vez). Una fuente que falla
    dice por qué en su `falla`. No tarda más que `tope` segundos: lo leído se guarda en este proceso, y la fuente que no
    llega sale con lo de antes, o vacía y `tarde`; `releer` lee todas de nuevo."""
    return servicio_buscar.buscar(ctx, q, fuentes=tuple(fuente or ()), mundos=tuple(mundo or ()), limite=limite,
                                  tope=min(max(tope, 0.0), 120.0), releer=releer, primero=primero,
                                  si_hay=si_hay)


@app.post("/buscar/preparar")
def post_buscar_preparar(ctx: Contexto = Depends(contexto)) -> dict:
    """Que las fuentes de buscar empiecen a leerse, sin esperar a ninguna (Todo, al abrirse): `{"leyendo": [clave…]}`."""
    return {"leyendo": servicio_buscar.preparar(ctx)}


@app.get("/objetos/tipos")
def get_objetos_tipos(ctx: Contexto = Depends(contexto)):
    """Los tipos de objeto que hay: los de fábrica y los de los módulos instalados."""
    from telar import objetos

    return {"tipos": [{"tipo": n, "descripcion": t.descripcion, "modulo": getattr(t, "modulo", ""), "listar": t.lista}
                      for n, t in sorted(objetos.tipos(ctx).items())]}


@app.get("/objetos/tarea:{id:path}/ficha", response_model=Pagina, response_model_exclude_unset=True)
def get_ficha(id: str, proveedor: str = "tareas", ctx: Contexto = Depends(contexto)):
    """La ficha de una tarea, la que arma su proveedor, con las acciones que ofrece (`telar objeto tarea:<id> ficha`);
    `proveedor`, la de otra fuente con `detalle`. Una de sus acciones se corre con `POST /objetos/tarea:<id>/acciones/ficha`
    (`accion`, su número, o `rol`; `texto`, `hilo`, `conexiones`)."""
    from telar import objetos

    return servicio_tareas.ficha(ctx, objetos.leer(f"tarea:{id}").id, proveedor)


@app.get("/objetos/{direccion:path}")
async def get_objeto(direccion: str, response: Response, todas: bool = False, lugar: str = "",
                     mundo: list[str] | None = Query(None), proyecto: str = "", area: str = "", dueno: str | None = None,
                     vence_hasta: str = "", hilo: str = "", fuera_de_formato: bool = False, sin_marca: bool = False,
                     enteras: bool = False, impedimento: str = "", inferidas: bool = False, mias: bool = False,
                     proximas: bool = False, algun_dia: bool = False, limite: int = 0,
                     ctx: Contexto = Depends(contexto)):
    """Un objeto por su dirección (`tarea:T366`, `hilo:Telar`…): sus campos, enlaces y acciones. Un tipo solo (`tarea:`,
    o `tarea`) es la colección: los suyos, si el tipo sabe listarlos (`telar objeto tarea:`), con los filtros que
    entiende (los demás parámetros: los de la tarea; uno que el tipo no entiende, 422); `enteras`, cada tarea con su
    contexto y su historia. `area`, en las tareas, es el filtro de antes de `mundo`: se traduce, y la cabecera lo avisa.
    Las casillas solas
    (`lugar=casilla`) se leen en el proceso aparte (telar.aparte): son todos los documentos del repositorio."""
    from telar import objetos

    if not objetos.es_tipo(direccion):
        _direccion_de_antes(response, direccion)
        return await asyncio.to_thread(objetos.ver, ctx, direccion)
    if area and objetos.es_tipo(direccion) == "tarea":
        from telar import mundos as mod_mundos

        mundo, area = list(mod_mundos.filtro_de_antes(ctx.config, area, tuple(mundo or ()))), ""
        _es_alias(response, f"GET /objetos/tarea:?mundo={mundo[0]}")
    opciones = dict(tipo=direccion, limite=limite, todas=todas, lugar=lugar, mundos=tuple(mundo or ()), proyecto=proyecto,
                    area=area, dueno=dueno, vence_hasta=vence_hasta, hilo=hilo, fuera_de_formato=fuera_de_formato,
                    sin_marca=sin_marca, enteras=enteras, impedimento=impedimento, inferidas=inferidas, mias=mias,
                    proximas=proximas, algun_dia=algun_dia)
    if lugar == "casilla" or fuera_de_formato or sin_marca:
        return await aparte.correr("objetos", ctx, **opciones)
    return await asyncio.to_thread(objetos.listar, ctx, **opciones)


@app.post("/objetos/{direccion:path}/acciones/{accion}")
def post_objeto_accion(direccion: str, accion: str, pedido: PedidoObjeto, response: Response,
                       ctx: Contexto = Depends(contexto)):
    """Una acción sobre un objeto, con sus parámetros y la versión que se leyó; sobre un tipo solo, la de la colección
    (`tarea:`, `crear`). `contestar` lo contesta la persona: la página (el `por` de los parámetros no cuenta)."""
    from telar import objetos

    _direccion_de_antes(response, direccion)
    if objetos.area_de_antes(direccion, accion, pedido.params):
        _es_alias(response, f"POST /objetos/{direccion}/acciones/{accion} con `mundo` en vez de `area`")
    if objetos.desde_de_antes(direccion, accion, pedido.params):
        _es_alias(response, f"POST /objetos/{direccion}/acciones/{accion} con `salio_de` en vez de `desde`, que es una fecha")
    return objetos.hacer(ctx, direccion, accion, pedido.params, pedido.version, por="persona")


class PedidoContestar(BaseModel):
    #: el id de una de sus opciones (o su texto)
    opcion: str = ""
    #: lo que se contesta con palabras propias (si la decisión lo acepta), o lo que acompaña a la opción
    texto: str = ""
    #: la versión que se leyó: si cambió desde entonces, 409 y no se contesta
    version: str = ""
    #: de una pregunta en vivo con varias preguntas: {pregunta: respuesta}; y el id de esa pregunta, si es de otra máquina
    respuestas: dict[str, str] | None = None
    pregunta: str = ""
    #: de una decisión: la versión de cada entregable de su material que la persona tenía a la vista ({dirección: versión}, de
    #: GET /decisiones/material). Si alguno cambió, 409; si no, queda escrito como lo que aprobó
    vistos: dict[str, str] | None = None
    #: de una decisión sobre una tarea: pedirle además a quien lleva el registro que la anote (`[decisiones] registrar`)
    registrar: bool = False


@app.post("/objetos/{direccion:path}/contestar")
def post_objeto_contestar(direccion: str, pedido: PedidoContestar, ctx: Contexto = Depends(contexto)):
    """Contestar una decisión, venga de donde venga (`telar contestar`): el único verbo, en vez de `responder` (una
    tarea, una pregunta del repositorio), `soltar` (un retenido) y la respuesta en vivo. Contesta la persona: la página.
    {direccion, opcion, texto, dice, a, resultado}; 404 si no es una decisión, 409 si ya no espera o cambió, 422 si lo
    que se manda no es una de sus opciones."""
    from telar import objetos

    extra = {**({"respuestas": pedido.respuestas} if pedido.respuestas else {}),
             **({"pregunta": pedido.pregunta} if pedido.pregunta else {}),
             **({"vistos": pedido.vistos} if pedido.vistos else {}),
             **({"registrar": True} if pedido.registrar else {})}
    return objetos.contestar(ctx, direccion, pedido.opcion, pedido.texto, pedido.version, extra, por="persona")


class PedidoCampo(BaseModel):
    #: lo que se escribe ("" lo quita, si el campo se puede dejar vacío)
    valor: str | None = ""
    #: la versión que se leyó: si el objeto cambió desde entonces, 409 con lo que dice ahora y de quién
    version: str = ""


@app.post("/objetos/{direccion:path}/campos/{campo}")
def post_objeto_campo(direccion: str, campo: str, pedido: PedidoCampo, ctx: Contexto = Depends(contexto)):
    """Cambiar un campo de un objeto (uno de sus `editables`, telar.campos), con la versión que se leyó: 200 con lo
    escrito, lo de antes y la versión nueva; 409 si cambió (con `valor` de ahora, `version` y `quien`); 422 si no es uno
    de sus valores (con `valores`); 403 si no se cambia aquí (su porqué); 404 si no hay tal objeto o tal campo. El commit
    de ese archivo espera a que se cierre la ventana de deshacer (`espera`); volver a lo de antes dentro de ella no deja
    commit (`deshecho`)."""
    from telar import objetos

    return objetos.cambiar(ctx, direccion, campo, pedido.valor, pedido.version, diferido=True)


class PedidoConflicto(BaseModel):
    #: `actualizar` (llevar lo dicho a mano a la otra fuente), `a_proposito` (no avisar más de este par) o `avisar`
    hacer: str
    #: los dos valores que se vieron: lo dicho a mano y lo que dice la otra fuente. Si ya no son esos, 409
    mano: str = ""
    capa: str = ""
    version: str = ""


@app.post("/objetos/{direccion:path}/campos/{campo}/conflicto")
def post_objeto_conflicto(direccion: str, campo: str, pedido: PedidoConflicto, ctx: Contexto = Depends(contexto)):
    """Resolver el conflicto de un campo en capas (telar.capas): 200 con lo escrito y `capas`, cómo quedó; 409 si alguno de los
    dos valores cambió (no se hace nada); 422 si no hay una capa que se actualice; 502 o 504 si la otra fuente no lo tomó."""
    from telar import objetos

    return objetos.resolver_conflicto(ctx, direccion, campo, pedido.hacer, pedido.mano, pedido.capa, pedido.version)


@app.get("/commits")
def get_commits(marcas: str = "", ctx: Contexto = Depends(contexto)) -> dict:
    """Cómo quedaron los commits que lanzó un pedido de la página, por las marcas de su cabecera `X-Telar-Commits`: {commits:
    {marca: {estado, subido, solo_aqui, que, motivo}}}. La que no viene, sigue en curso."""
    return {"commits": solo_aqui.como_quedaron(ctx.config, [m for m in marcas.split(",") if m])}


@app.get("/campos/subidas")
def get_campos_subidas(ctx: Contexto = Depends(contexto)) -> dict:
    """Los commits de campos que no subieron (chocaron con lo de arriba o fallaron): la franja de la página los dice."""
    from telar import campos

    return {"subidas": campos.subidas(ctx.config)}


class PedidoSubidaVista(BaseModel):
    archivo: str


@app.post("/campos/subidas/visto")
def post_campos_subida_visto(pedido: PedidoSubidaVista, ctx: Contexto = Depends(contexto)) -> dict:
    """La persona da por visto lo que no subió de un archivo: deja de salir en la franja."""
    from telar import campos

    if not campos.visto(ctx.config, pedido.archivo):
        raise ErrorDeServicio(f"no hay nada sin subir de {pedido.archivo}", 404)
    return {"subidas": campos.subidas(ctx.config)}


# ── si los repositorios están al día con los de arriba (telar.repos_al_dia) ──

@app.get("/repos/al-dia")
def get_repos_al_dia(revisar: bool = False, ctx: Contexto = Depends(contexto)) -> dict:
    """Cada repositorio que lee la página, aquí y en las otras máquinas en línea: cuántos commits va atrás de su rama
    de arriba y cuántos tiene sin subir, con los títulos. `revisar`: además, trae lo de arriba de los que hace rato no
    (en un hilo aparte: no se espera; cuando llega, el aviso «repos» de `/eventos`)."""
    from telar import repos_al_dia

    return repos_al_dia.de_todas(ctx.config, revisar)


class PedidoTraer(BaseModel):
    repo: str
    maquina: str = ""


@app.post("/repos/traer")
def post_repos_traer(pedido: PedidoTraer, ctx: Contexto = Depends(contexto)) -> dict:
    """Traer lo de arriba a un repositorio que va solo atrás (`git merge --ff-only`), aquí o en otra máquina: nunca
    rebasa ni aparta nada. Siempre 200 con `ok` y `estado` (traido, al-dia, divergido, pisaria, ocupado, fallo)."""
    from telar import repos_al_dia

    return repos_al_dia.traer_en(ctx.config, pedido.repo, pedido.maquina)


# ── los módulos: los instalados, el catálogo y sus acciones (telar.servicios.modulos) ──

@app.get("/modulos")
def get_modulos(ctx: Contexto = Depends(contexto)) -> dict:
    """Los módulos instalados, activos y apagados, con de dónde vienen y si el catálogo trae una versión nueva."""
    from telar.servicios import modulos as servicio_modulos

    return servicio_modulos.instalados(ctx, con_catalogo=True).model_dump(mode="json")


@app.get("/configurar/{modulo}", response_model=Pagina, response_model_exclude_unset=True)
def get_configurar(modulo: str, ctx: Contexto = Depends(contexto)):
    """La pantalla de configuración de un módulo (`[configurar]` de su modulo.toml): una página, casi siempre un lienzo."""
    from telar.servicios import modulos as servicio_modulos

    return servicio_archivos.anotar_lienzos(servicio_modulos.configuracion(ctx, modulo))


@app.get("/modulos/catalogo")
def get_modulos_catalogo(forzar: bool = False, buscar: str = "", ctx: Contexto = Depends(contexto)) -> dict:
    """Lo que hay en los catálogos (el oficial, los del equipo, los de `[catalogos] fuentes`): `forzar` los baja ya."""
    from telar.servicios import modulos as servicio_modulos

    return servicio_modulos.catalogo(ctx, forzar=forzar, buscar=buscar).model_dump(mode="json")


class PedidoModulo(BaseModel):
    nombre: str


@app.post("/modulos/{accion}")
def post_modulos(accion: str, pedido: PedidoModulo, ctx: Contexto = Depends(contexto)) -> dict:
    """Instalar (solo del catálogo oficial o del equipo), actualizar, activar, desactivar o quitar un módulo."""
    from telar.servicios import modulos as servicio_modulos

    return servicio_modulos.hacer(ctx, accion, pedido.nombre).model_dump(mode="json")


@app.get("/modulos/{modulo}/{verbo}")
def get_modulo(modulo: str, verbo: str, request: Request, maquina: str = "", ctx: Contexto = Depends(contexto)):
    """Una consulta a un módulo (una orden suya con `consulta = true`): los parámetros de la dirección van
    como un objeto JSON a su entrada, y vuelve el objeto JSON que da. Con `maquina`, al de esa máquina. La página es
    la persona: si es `contestar`, `por` es `persona` (el de la dirección no cuenta)."""
    from telar.servicios import modulos as servicio_modulos

    params = {k: v for k, v in request.query_params.items() if k != "maquina"}
    return servicio_modulos.consultar(ctx, modulo, verbo, params, maquina, por="persona")


#: lo que el navegador muestra solo, sin correr nada: lo que «abrir en pestaña» (`ver`) manda para mostrarse
VER_EN_PESTANA = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
                  ".webp": "image/webp", ".avif": "image/avif", ".pdf": "application/pdf", ".mp3": "audio/mpeg",
                  ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".wav": "audio/wav", ".mp4": "video/mp4",
                  ".webm": "video/webm", ".mov": "video/quicktime"}


@app.get("/archivos/bajar")
def get_bajar(ruta: str, maquina: str = "", ver: bool = False, ctx: Contexto = Depends(contexto)):
    """Un archivo entero, para bajarlo (lo que la página no muestra), de esta máquina o de otra (traído por trozos,
    telar.servicios.archivos `traer`). Con `ver`, uno que el navegador muestra solo (una imagen, un PDF, un audio, un
    video: VER_EN_PESTANA) va para mostrarse en su pestaña, aislado con `sandbox` (salvo el PDF, que el visor de PDF de
    Chrome no abre aislado); lo demás se baja igual."""
    from urllib.parse import quote

    from fastapi.responses import FileResponse, StreamingResponse

    alla, ruta = servicio_archivos.de_que_maquina(ctx, ruta, maquina)
    nombre = ruta.rstrip("/").rsplit("/", 1)[-1]
    tipo = VER_EN_PESTANA.get(Path(nombre).suffix.lower()) if ver else None
    cabeceras = {"X-Content-Type-Options": "nosniff"}
    if tipo and tipo != "application/pdf":
        cabeceras["Content-Security-Policy"] = "sandbox"
    if not alla:
        p = servicio_archivos.para_bajar(ctx, ruta)
        return FileResponse(p, filename=p.name, media_type=tipo, headers=cabeceras,
                            content_disposition_type="inline" if tipo else "attachment")
    f, _ = servicio_archivos.abrir_entero(ctx, ruta, alla)
    como = "inline" if tipo else "attachment"
    cabeceras["Content-Disposition"] = f"{como}; filename*=utf-8''{quote(nombre)}"
    return StreamingResponse(con_comentar(f, None), media_type=tipo or "application/octet-stream", headers=cabeceras)


@app.get("/capturas/{id}/{n}")
def get_captura(id: str, n: int, ctx: Contexto = Depends(contexto)):
    """Una imagen (desde 1) de unas capturas de esta máquina (`capturas:<id>`: su título y sus pies, con `GET
    /objetos/capturas:<id>`, que las trae de otra si aquí no están). No cambian nunca: el navegador la guarda una hora, y nadie
    más en el camino."""
    from fastapi.responses import FileResponse

    from telar.servicios import capturas

    p, tipo = capturas.imagen(id, n)
    return FileResponse(p, media_type=tipo, headers={"Cache-Control": "private, max-age=3600",
                                                     "X-Content-Type-Options": "nosniff"})


@app.put("/archivos", response_model=servicio_archivos.Escrito)
def put_archivo(pedido: PedidoArchivo, ctx: Contexto = Depends(contexto)):
    """La memoria de un lienzo: un .json de la raíz o declarado por una app."""
    return servicio_archivos.escribir(ctx, pedido.ruta, pedido.texto)


class PedidoMd(BaseModel):
    #: el .md (de la raíz, o absoluto; con «máquina:» delante, de otra), lo que queda escrito y la versión que se abrió
    ruta: str
    texto: str
    version: str


@app.put("/archivos/md", response_model=servicio_archivos.EscritoMd)
def put_archivo_md(pedido: PedidoMd, ctx: Contexto = Depends(contexto)):
    """Guardar un .md de la raíz desde el visor (el modo editar), en su lugar y con su commit, si sigue siendo el que se
    abrió (`version`, la que dio `GET /hilos/documento`): si cambió en el disco, 409 y no se toca. Con «máquina:»
    delante, el de otra máquina, que su nodo guarda por el bus con sus propios límites."""
    return servicio_archivos.escribir_md_en(ctx, pedido.ruta, pedido.texto, pedido.version, visor=True)


@app.put("/archivos/md/fragmento", response_model=servicio_archivos.EscritoMd)
def put_fragmento_md(pedido: servicio_archivos.Fragmento, ctx: Contexto = Depends(contexto)):
    """Cambiar un fragmento de un .md desde el visor (un párrafo, un título, un ítem, una celda) y dejar el resto byte a
    byte, con su commit. Si el archivo cambió desde que se abrió pero ese fragmento no, se pone sobre lo nuevo; si también
    cambió, 409 con lo que dice ahora (`afuera`, `actual`, `version`, `inicio`, `fin`) y no se toca. Con «máquina:» delante,
    en otra."""
    return servicio_archivos.escribir_fragmento_en(ctx, pedido, visor=True)


class PedidoEntrada(BaseModel):
    #: para qué hilo (se anota); la máquina del hilo ('' o la de aquí: esta) y la ruta del archivo, en esta
    hilo: str = ""
    maquina: str = ""
    ruta: str


@app.post("/archivos/entrada", response_model=servicio_archivos.Entrada)
async def post_entrada(request: Request, ctx: Contexto = Depends(contexto)):
    """Un archivo arrastrado a un hilo, en `~/telar-entrada/` de la máquina del hilo (servicios/archivos.py). Con
    JSON `{hilo, maquina, ruta}`, un archivo de esta máquina que se copia por ssh a la del hilo; con
    multipart (`hilo`, `maquina` y `archivo`), lo que subió la página, hasta 200 MB. Responde dónde quedó."""
    from starlette.concurrency import run_in_threadpool

    if not request.headers.get("content-type", "").startswith("multipart/form-data"):
        try:
            pedido = PedidoEntrada.model_validate(await request.json())
        except ValueError as e:
            raise ErrorDeServicio("se espera {hilo, maquina, ruta} o un archivo (multipart)", 422) from e
        log.info("entrada para %s: %s → %s", pedido.hilo or "?", pedido.ruta, pedido.maquina or "aquí")
        return await run_in_threadpool(servicio_archivos.desde_ruta, ctx, pedido.maquina, pedido.ruta)
    # el tope, antes de leer nada: el cuerpo trae además los campos y los separadores, de ahí el margen
    largo = request.headers.get("content-length", "")
    if not largo.isdigit():
        raise ErrorDeServicio("falta el largo del pedido (Content-Length)", 411)
    if int(largo) > servicio_archivos.TOPE_ENTRADA + 1024 * 1024:
        raise ErrorDeServicio(f"pasa de {servicio_archivos.TOPE_ENTRADA // (1024 * 1024)} MB", 413)
    try:
        formulario = await request.form(max_files=1, max_fields=4)
    except AssertionError as e:  # starlette sin python-multipart (el extra «serve» de antes no lo traía)
        raise ErrorDeServicio("esta máquina no sabe recibir archivos: falta python-multipart "
                              "(pip install 'telar[serve]' de nuevo)", 501) from e
    try:
        archivo = formulario.get("archivo")
        if archivo is None or isinstance(archivo, str):
            raise ErrorDeServicio("¿qué archivo? (el campo «archivo»)", 422)
        maquina, hilo = str(formulario.get("maquina") or ""), str(formulario.get("hilo") or "")
        log.info("entrada para %s: %s (subido) → %s", hilo or "?", archivo.filename, maquina or "aquí")
        return await run_in_threadpool(servicio_archivos.desde_bytes, ctx, maquina, archivo.filename or "", archivo.file)
    finally:
        await formulario.close()


# ── versiones nuevas (telar.actualizar) ───────────────────────────────────────────


@app.get("/version")
def get_version(forzar: bool = False, ctx: Contexto = Depends(contexto)) -> dict:
    """Qué versión corre, cuál es la última en PyPI y si un clic la instala (`puede`). La última se pregunta a lo
    más una vez por hora; `forzar` pregunta ya."""
    from telar import actualizar

    return actualizar.ver(ctx.config, forzar=forzar)


class PedidoActualizar(BaseModel):
    #: la versión que se anunció: se instala esa exacta, y solo si es la última y más nueva que la que corre
    version: str


@app.post("/actualizar")
def post_actualizar(pedido: PedidoActualizar, ctx: Contexto = Depends(contexto)) -> dict:
    """Instalar la versión nueva y reiniciar el servicio, en un proceso aparte. Devuelve su progreso; después,
    `GET /actualizar` dice en qué va (y `/salud`, qué versión contesta)."""
    from telar import actualizar

    try:
        return actualizar.empezar(ctx.config, pedido.version)
    except actualizar.ErrorDeActualizar as e:
        raise ErrorDeServicio(str(e), 409) from e
    except (OSError, subprocess.SubprocessError) as e:
        raise ErrorDeServicio(f"no pude lanzar la actualización: {e}", 500) from e


@app.get("/actualizar")
def get_actualizar(ctx: Contexto = Depends(contexto)) -> dict:
    """En qué va la última actualización: {version, estado: corriendo|listo|fallo, desde, hasta, error, log}."""
    from telar import actualizar

    return actualizar.progreso(ctx.config)


@app.get("/salud")
def get_salud(request: Request, ctx: Contexto = Depends(contexto)) -> dict:
    """Que contesta, con qué versión y quién es: la máquina (su nombre en el bus, o su hostname) y el host.
    La página lo muestra arriba, para saber en qué máquina se está (hay una página por máquina). `web`: dónde sirve
    este proceso la página (`telar serve --web`), "" si no la sirve en un puerto: así `telar desplegar` la comprueba
    en su puerto de verdad, con la llave de esta máquina. `web_url`: por dónde se entra a ella, si no es por ese puerto
    (`--web-url`: la puerta de un servidor, o un https delante); "" si no se dijo. `web_local`: la entrada de 127.0.0.1
    que usa ese https en macOS (`instalacion.HTTPS_POR_LOCALHOST`); "" si no la hay. `entrada`: por dónde entra la
    persona, para los enlaces que se le dan: `web_url` o, sin ella, la puerta de este servidor (telar.puerta.entrada);
    "" si es por `web`."""
    import socket

    from telar import bus as mod_bus

    return {"ok": True, "version": __version__, "maquina": mod_bus.maquina(ctx.config), "host": socket.gethostname(),
            "web": getattr(request.app.state, "web", ""), "web_url": getattr(request.app.state, "web_url", ""),
            "web_local": getattr(request.app.state, "web_local", ""),
            "entrada": getattr(request.app.state, "entrada", "")}


def socket_por_defecto() -> Path:
    # en una carpeta propia: `telar serve` la deja solo para su dueño (0700)
    from telar.config import socket_serve

    return socket_serve()
