"""Los objetos de un tipo (telar.tipos): leerlos, aplicarles una acción, crearlos y borrarlos.

    [tipos.tarea]
    carpeta = "~/notas/tareas"     # donde viven: esta máquina es la que las escribe
    en = "servidor"                # o: viven en otra máquina del bus, y se le pide a ella

Una sola máquina escribe los archivos de un tipo; las demás le piden por el bus (`tipo`), y una acción
nunca se corre sobre la copia de aquí: cambiaría la copia, no los objetos. Quien escribe commitea y sube
el archivo que cambió (`telar commit`), en un proceso aparte.

**Las tareas que viven junto a lo suyo** (telar.tareas_de_carpeta, lo que declara un repositorio en `.telar/tareas.yaml`) son
las mismas, con las mismas funciones: `lista` las suma, y `obtener`, `aplicar` y `borrar` buscan primero ahí. Se leen y se
escriben en la copia de aquí, haya o no `[tipos.tarea]`. Un identificador que está en dos lugares no se adivina: 409, con
dónde está cada uno. Lo que otra máquina pide de la carpeta única (`de_carpeta=False`) no las trae: ella tiene las suyas.
Una que se mudó se encuentra también por el identificador que tuvo (`antes`): `obtener` y `aplicar` la buscan por él cuando
ese identificador ya no es de ninguna (`_por_antes`).

**Cerrar una tarea despierta a las que la esperaban** (`espera: tarea:<id>`): vuelven a estar activas (`_despertar`). Cada
máquina despierta lo que escribe: la que la cierra, las de proyecto de su copia; la que escribe la carpeta única, las de
ella (también cuando otra se lo pide por el bus, y entonces no toca su copia de los proyectos: la tiene quien pidió). Las
de una carpeta única que vive en otra máquina, cuando lo que se cierra es una de proyecto, no vuelven: sería un viaje por
el bus por cada cierre. Unir dos tareas no despierta a las que esperaban a la que se va: pasan a esperar a la que queda.

**Un agente cierra con su razón** (`exigir_razon`): con qué se sabe que está hecha, o por qué caducó o se descartó. Sin ella,
422, con lo que falta y la orden para repetirla. A la persona no se le exige. Se mira en el proceso de quien la cierra, y otra
vez en la máquina que escribe si la pidió otra. Unir y mudar no la piden: unir la escribe telar («unida a T7: sigue allá»), y
una mudada no se cierra.

**Mudar una tarea** a otra carpeta de tareas (`mover`) la escribe allá, con el prefijo de allá, y la borra de donde estaba:
si su id cambia, el de antes queda en `antes`.

Lo usa el tipo `tarea` (telar.objetos), y con él `telar objeto tarea:…` y `/objetos/tarea:…`; también el
pedido `tipo` del bus (telar.pedidos) y los alias, `telar tipo` y `/tipos/tarea`.
"""

from __future__ import annotations

import datetime as _dt
import functools
import json
import logging
import re
import shlex
import subprocess
import sys
import time
from pathlib import Path

from pydantic import BaseModel, computed_field

from telar import cambios, objetos, tareas_de_carpeta
from telar.servicios import ErrorDeServicio
from telar.tipos import ErrorDeFormato
from telar.tipos import tarea as tipo_tarea
from telar.tipos import validar
from telar.tipos.carpeta import ErrorDeVersion, NoExiste

log = logging.getLogger("telar.tipos")

#: los tipos que telar conoce, con su formato y su modelo
CONOCIDOS = {"tarea": tipo_tarea}


class TareaConVersion(tipo_tarea.Tarea):
    """Una tarea y la versión de su archivo: la que se devuelve con una acción para no pisar a otro."""

    version: str
    #: a qué parte de la vida pertenece (telar.mundos.de_tarea): el que dice su archivo o, si no dice, el de la carpeta de
    #: su `proyecto`, según los `[mundos]` de la máquina que responde; "" si no calza en ninguno o no se declaran
    mundo: str = ""
    #: la que vive junto a lo suyo: en qué repositorio y en qué archivo, desde la raíz de telar. "" en la carpeta única
    repo: str = ""
    archivo: str = ""
    #: por qué no se sabe quién la mueve (telar.tipos.validar.motivo); "" si se sabe, o si el archivo no lo dice y no tiene
    #: por qué decirlo (la carpeta única)
    fuera_de_formato: str = ""
    #: el responsable de su unidad, si ella no dice su `dueno` y lo hereda (telar.herencia); "" si no. No está en su archivo
    hereda: str = ""
    #: si es de la persona de la instalación, «mías» (telar.mias): lo sabe la máquina que responde
    mia: bool = False
    #: si lo será cuando deje de estar aparte: pospuesta, el día que toque; en «algún día», si se retoma (telar.lista_tareas)
    sera_mia: bool = False
    #: lo que no se pudo hacer al escribirla y conviene saber: no hay dónde anotarla en el índice, o fue a la carpeta única
    aviso: str = ""

    @computed_field
    @property
    def direccion(self) -> str:
        """Su dirección de objeto, `tarea:<id>` (telar.objetos): sale en el JSON, no se guarda en el archivo."""
        return objetos.direccion_de("tarea", self.id)

    @computed_field
    @property
    def inferida(self) -> bool:
        """Si se cerró sin una fuente directa y nadie lo ha confirmado (`cierre_inferido`): se busca con `inferidas`, y se confirma o se reabre. Se
        mira aquí en la historia, así que vale también para la de una máquina con un telar de antes."""
        return self.cierre_inferido

    @computed_field
    @property
    def revision(self) -> tipo_tarea.Revision | None:
        """Su última revisión: cuándo, en qué terminó y, si no había nada que hacer, cuándo vuelve a haberlo (telar.barrido)."""
        return self.ultima_revision

    @computed_field
    @property
    def pregunta(self) -> str:
        """Lo que pregunta su última nota, si nada lo contestó después: si es para la persona, tiene que ser una decisión."""
        return self.pregunta_en_nota


class Tareas(BaseModel):
    tareas: list[TareaConVersion]
    fallas: dict[str, str] = {}


class Borrada(BaseModel):
    id: str
    #: la dirección que tenía (`tarea:<id>`)
    direccion: str = ""
    borrada: bool = True
    #: lo que decía su archivo: quien la muda desde otra máquina escribe la nueva sobre esto. "" si no se sabe
    contenido: str = ""


def _tipo(ctx, clave: str):
    if clave not in CONOCIDOS:
        raise ErrorDeServicio(f"telar no conoce el tipo «{clave}»: {', '.join(CONOCIDOS)}", 404)
    t = next((x for x in getattr(ctx.config, "tipos", ()) if x.clave == clave), None)
    if t is None:
        raise ErrorDeServicio(f"esta máquina no declara dónde viven los objetos «{clave}» ([tipos.{clave}])", 404)
    return t


def _alla(ctx, t) -> str:
    """La máquina donde viven, si es otra y hay bus; "" si es aquí."""
    from telar import bus as mod_bus

    if not t.en or not mod_bus.hay_bus(ctx.config) or t.en == mod_bus.maquina(ctx.config):
        return ""
    return t.en


def indice(ctx, clave: str = "tarea"):
    """El índice del tipo en esta máquina (uno por proceso: telar.tipos.indice.compartido)."""
    from telar.tipos.indice import compartido

    t = _tipo(ctx, clave)
    if not t.carpeta:
        raise ErrorDeServicio(f"los objetos «{clave}» viven en {t.en}, y {t.en} no está en el bus", 502)
    return compartido(t.carpeta, CONOCIDOS[clave].ARCHIVO, anota=anotador(ctx.config, clave))


#: la colección donde se numera lo que se escribe de cada tipo (telar.cambios)
COLECCIONES = {"tarea": "tareas"}


def anotador(config, clave: str = "tarea"):
    """La función `(id, qué)` que numera lo que se escribe de un tipo, con su dirección."""
    return cambios.anotador(config, COLECCIONES.get(clave, f"{clave}s"), lambda id: objetos.direccion_de(clave, id))


def _pedir_alla(ctx, en: str, argv: list[str], *, espera: float | None = None, escribe: str | None = None) -> dict:
    """Le manda el pedido `tipo` (telar.pedidos) a la máquina donde viven y devuelve su JSON, o su error con su código. `escribe`: la
    dirección de lo que cambia, si cambia algo ("" si no se sabe todavía: uno nuevo)."""
    from telar import alla
    from telar import bus as mod_bus

    r = mod_bus.pedir(ctx.config, en, "tipo", {"argv": [*argv, "--json"]},
                      espera=alla.ESPERA * 2 + 10 if espera is None else espera,
                      escribe=None if escribe is None else (COLECCIONES.get(argv[0], f"{argv[0]}s"), escribe))
    if not r.get("ok"):
        raise ErrorDeServicio(f"viven en {en} y no respondió: {r.get('error', '')}", 502)
    try:
        datos = json.loads(r.get("salida", "") or "null")
    except ValueError:
        datos = None
    if int(r.get("codigo", 1)) != 0:
        linea = (r.get("error_salida", "").strip().splitlines() or [f"{en} no pudo"])[-1]
        extra = datos if isinstance(datos, dict) else {}
        raise ErrorDeServicio(extra.get("error") or linea.removeprefix("telar: "), int(extra.get("codigo", 400)),
                              {k: v for k, v in extra.items() if k not in ("error", "codigo")})
    if datos is None:
        raise ErrorDeServicio(f"{en} no devolvió JSON", 502)
    return datos


def _con_version(par) -> TareaConVersion:
    t, v = par
    return TareaConVersion(**t.model_dump(), version=v)


def _con_mundo(ctx, t: TareaConVersion, h=None) -> TareaConVersion:
    """La tarea con su mundo según la configuración de aquí: la de otra máquina trae el de allá, o ninguno. Y con su
    proyecto, si el archivo dice de qué trata y no de qué proyecto es, y lo que hereda de él (`h`: telar.herencia.DeSuUnidad,
    una por lista)."""
    from telar import mundos

    de_donde = t.proyecto
    if not t.proyecto and t.sobre:
        de_donde = tareas_de_carpeta.primera_ruta(t.sobre)
        t.proyecto = _proyecto_de(ctx, de_donde)
    t.mundo = mundos.de_tarea(ctx.config, t.mundo, t.proyecto or de_donde, t.area)
    t.hereda = _lo_que_hereda(ctx, h, t, t.proyecto)
    if tipo_tarea.dice_quien(t):
        from telar.herencia import con_dueno

        t.fuera_de_formato = validar.motivo(con_dueno(t, t.hereda), quien_es=quien_es(ctx))
    return t


def _lo_que_hereda(ctx, h, t, proyecto: str, repo: str = "") -> str:
    from telar.herencia import DeSuUnidad

    if t.cerrada_ya:
        return ""
    return (h or DeSuUnidad(ctx)).heredado(proyecto, dueno=t.dueno, quien=t.quien_la_tiene, espera=t.espera,
                                           impedimento=t.impedimento, repo=repo)


#: las unidades del perfil, por un momento: raíz → (de qué perfil, cuándo, cuáles). Resolver sus globs cuesta decenas de
#: milisegundos, y una lista pregunta por el proyecto de cada tarea. Por raíz y no por perfil: con una llave por perfil,
#: dos pedidos a la vez (cada uno con el suyo) se borraban lo guardado y lo recalculaban tarea por tarea
_UNIDADES: dict[str, tuple[object, float, dict]] = {}
UNIDADES_VIGENCIA = 10.0


def unidades(ctx) -> dict:
    """Las del perfil (telar.lectura.indice): ruta → (su arquetipo, su documento). Las de hace un momento sirven."""
    from telar import lectura

    perfil, raiz = getattr(ctx, "perfil", None), Path(ctx.config.raiz)
    if perfil is None:
        return {}
    de, cuando, unidades = _UNIDADES.get(str(raiz), (None, 0.0, None))
    if unidades is None or (de is not perfil and de != perfil) or time.monotonic() - cuando > UNIDADES_VIGENCIA:
        unidades = lectura.indice(perfil, raiz)
        _UNIDADES[str(raiz)] = (perfil, time.monotonic(), unidades)
    return unidades


def _proyecto_de(ctx, ruta: str) -> str:
    """El proyecto de una ruta (desde la raíz de telar): la unidad del perfil más cercana hacia arriba, que es lo que telar
    reconoce como proyecto. "" si ninguna la contiene."""
    from telar.fechas import unidad_de

    return unidad_de(ruta.strip("/"), unidades(ctx)) if ruta else ""


#: la raíz de cada configuración, resuelta: `_desde_la_raiz` corre por cada tarea de una lista
_RAICES: dict[str, str] = {}


def _desde_la_raiz(config, ruta: Path) -> str:
    """Una ruta desde la raíz de telar; absoluta, si está fuera de ella."""
    clave = str(config.raiz)
    if (raiz := _RAICES.get(clave)) is None:
        raiz = _RAICES[clave] = str(Path(clave).expanduser().resolve())
    # con el texto y no con Path.relative_to, que es lo que más costaba de una lista: las dos rutas ya vienen normalizadas
    texto = str(ruta)
    if texto == raiz:
        return "."
    if texto.startswith(raiz.rstrip("/") + "/"):
        return texto[len(raiz.rstrip("/")) + 1:]
    return texto


def _de_carpeta(ctx, lugar, t, version: str, aviso: str = "", *, es=None, memo: dict | None = None) -> TareaConVersion:
    """Una tarea que vive junto a lo suyo, con su proyecto y su mundo (telar.tareas_de_carpeta): los de la carpeta donde
    está, que es la de lo que dice en `sobre`. `memo`: lo ya derivado en la misma lista (el proyecto de una carpeta, el
    mundo de un proyecto), que se repite de una tarea a otra."""
    from telar import herencia, mundos

    memo = {} if memo is None else memo
    if (ind := memo.get(("indice", lugar))) is None:
        ind = memo[("indice", lugar)] = tareas_de_carpeta.indice(ctx.config, lugar)
    x = TareaConVersion(**t.model_dump(), version=version, repo=lugar.repo, aviso=aviso,
                        archivo=_desde_la_raiz(ctx.config, ind.carpeta.archivo(t.id)))
    donde = _de_que_trata(ctx, lugar, t)
    if (proyecto := memo.get(("proyecto", donde))) is None:
        proyecto = memo[("proyecto", donde)] = _proyecto_de(ctx, donde)
    x.proyecto = proyecto
    clave = ("mundo", t.mundo, x.proyecto or donde, t.area)
    if (mundo := memo.get(clave)) is None:
        mundo = memo[clave] = mundos.de_tarea(ctx.config, t.mundo, x.proyecto or donde, t.area)
    x.mundo = mundo
    if (h := memo.get("herencia")) is None:
        h = memo["herencia"] = herencia.DeSuUnidad(ctx)
    x.hereda = _lo_que_hereda(ctx, h, t, donde, lugar.repo)
    if x.hereda:
        if (basta := memo.get(("hereda_dueno", lugar.raiz))) is None:
            basta = memo[("hereda_dueno", lugar.raiz)] = tareas_de_carpeta.hereda_dueno(ctx.config, lugar.raiz)
        t = herencia.con_dueno(t, x.hereda) if basta else t
    x.fuera_de_formato = validar.motivo(t, quien_es=es or quien_es(ctx, lugar.raiz))
    return x


def _de_que_trata(ctx, lugar, t) -> str:
    """La ruta, desde la raíz de telar, de lo que trata una tarea que vive en ese lugar: la primera de `sobre`, o su carpeta."""
    primera = tareas_de_carpeta.primera_ruta(t.sobre)
    return _desde_la_raiz(ctx.config, lugar.raiz / primera if primera and (lugar.raiz / primera).exists() else lugar.carpeta)


def con_su_dueno(ctx, lugar, t, h=None):
    """Una tarea de ese lugar como la mira la fila que exige su repositorio (telar.tipos.validar): con el responsable de su
    unidad como dueño, si no dice uno y el repositorio lo acepta (`hereda_dueno: true`). Si no, la misma."""
    from telar import herencia

    if t.dueno.strip() or t.quien_la_tiene != "persona" or not tareas_de_carpeta.hereda_dueno(ctx.config, lugar.raiz):
        return t
    return herencia.con_dueno(t, _lo_que_hereda(ctx, h, t, _de_que_trata(ctx, lugar, t), lugar.repo))


def subir(archivo, mensaje: str, *, mas: tuple = (), local: bool = False) -> None:
    """Commitea ese archivo (y los de `mas`) y lo sube (`telar commit`), en un proceso aparte que sobrevive a quien llamó:
    quien pidió el cambio no espera el push, y una orden suelta que termina no se lo lleva. Si falla, lo dice
    `telar doctor`, y si lo pidió la página, ella en el momento (telar.solo_aqui). `local`: sin subir, en un repositorio que
    no sube solo."""
    from telar import solo_aqui

    marca = solo_aqui.marca()
    try:
        subprocess.Popen([sys.executable, "-m", "telar", "commit", "--automatico", *(["--local"] if local else []),
                          *(["--marca", marca] if marca else []), "-m",
                          mensaje, "--", str(archivo), *map(str, mas)],
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)
    except OSError:
        pass  # sin commit, queda en el árbol: /sincronizar lo junta


def _errores(fn, accion: str = ""):
    """Corre `fn` y traduce lo que el tipo dice que no se pudo a un error del servicio, con su código."""
    try:
        return fn()
    except NoExiste as e:
        raise ErrorDeServicio(str(e), 404) from e
    except ErrorDeVersion as e:
        raise ErrorDeServicio(str(e), 409, {"version": e.actual}) from e
    except tipo_tarea.ErrorDePedido as e:
        raise ErrorDeServicio(str(e), 422) from e
    except tipo_tarea.ErrorDeAccion as e:
        raise ErrorDeServicio(str(e), 409) from e
    except TypeError as e:
        raise ErrorDeServicio(f"«{accion}» no lleva esos parámetros: {e}", 422) from e
    except ErrorDeFormato as e:
        raise ErrorDeServicio(str(e), 422) from e


# ── leer ──

def lista(ctx, clave: str = "tarea", *, todas: bool = False, area: str = "", proyecto: str = "",
          dueno: str | None = None, vence_hasta: str = "", mundos: tuple[str, ...] = (), impedimento: str = "",
          inferidas: bool = False, mias: bool = False, quien: str = "", sin_revisar: str = "", de_carpeta: bool = True) -> Tareas:
    """Los objetos, desde el índice. Por defecto las abiertas; `todas`, también las cerradas; `inferidas`, solo las que se
    cerraron sin una fuente directa (`TareaConVersion.inferida`); `mias`, solo las de la persona (telar.mias), también las pospuestas y
    las de «algún día» (`sera_mia`). `mundos`: solo las de
    esos mundos de `[mundos]` (`sin-clasificar`, las que no calzan en ninguno). `area`: el filtro de antes, que se traduce
    a su mundo (telar.mundos.filtro_de_antes). `impedimento`: solo las de la persona con uno de esa categoría (`*`, con
    cualquiera). `quien`: solo las abiertas que puede mover ese de QUIENES (`quien_la_tiene`). `sin_revisar`: solo las abiertas sin
    una revisión en esa ventana, `hoy` o `<N>h` (`revisada_desde`). `de_carpeta`: también las que viven junto a lo suyo, de la
    copia de aquí."""
    from telar import mundos as mod_mundos

    if quien not in ("", *tipo_tarea.QUIENES):
        raise ErrorDeServicio(f"«{quien}» no dice quién la tiene: {', '.join(tipo_tarea.QUIENES)}", 422)
    corte = revisada_desde(sin_revisar) if sin_revisar else ""

    if impedimento not in ("", "*") and impedimento not in tipo_tarea.IMPEDIMENTOS:
        raise ErrorDeServicio(f"«{impedimento}» no es un impedimento: {', '.join(tipo_tarea.IMPEDIMENTOS)}", 422)

    from telar.herencia import DeSuUnidad

    todas, h = todas or inferidas, DeSuUnidad(ctx)
    propias, sus_fallas = lista_de_carpetas(ctx, todas) if de_carpeta and clave == "tarea" else ([], {})
    if clave == "tarea" and de_carpeta and not _declarado(ctx, clave) and hay(ctx):
        tareas, fallas = [], {}  # esta máquina no tiene la carpeta única: solo hay de estas
    elif (en := _alla(ctx, _tipo(ctx, clave))):
        argv = [clave, "lista", *(["--todas"] if todas else [])]
        try:
            r = Tareas(**_pedir_alla(ctx, en, argv))
        except ErrorDeServicio as e:
            if not propias:
                raise
            r = Tareas(tareas=[], fallas={"[tipos.tarea]": str(e)})  # las de aquí se leyeron: se dan, y se dice lo que falta
        tareas, fallas = [_con_mundo(ctx, x, h) for x in r.tareas], dict(r.fallas)
    else:
        ind = indice(ctx, clave)
        # el proyecto y el dueño se miran después: el de una que dice `sobre` se deduce, y el dueño puede ser heredado
        tareas = [_con_mundo(ctx, _con_version(x), h) for x in ind.consultar(
            lambda x: (todas or not x.cerrada_ya) and _pasa(x, "" if x.sobre else proyecto, None, vence_hasta, impedimento))]
        fallas = dict(ind.fallas)
    repetidas = {x.id for x in tareas} & {x.id for x in propias}
    fallas |= sus_fallas | {id: f"hay dos tareas con ese id: en la carpeta de las tareas y en {next(x.archivo for x in propias if x.id == id)}"
                            for id in repetidas}
    filtro = mod_mundos.pedidos(ctx.config, mod_mundos.filtro_de_antes(ctx.config, area, mundos))
    salida = con_mia(ctx, *(x for x in [*tareas, *(x for x in propias if x.id not in repetidas)]
                             if (x.inferida or not inferidas) and _pasa(x, proyecto, dueno, vence_hasta, impedimento)
                             and (not corte or not x.cerrada_ya and not revisada(x, corte))
                             and mod_mundos.calza(x.mundo, filtro)))
    if quien:
        tiene = quien_la_tiene(ctx)
        salida = [x for x in salida if tiene(x) == quien]
    return Tareas(tareas=[x for x in salida if x.mia or x.sera_mia or not mias], fallas=fallas)


def revisada_desde(ventana: str, ahora: _dt.datetime | None = None) -> str:
    """Desde cuándo vale una revisión, como la dice `Revision.cuando`: `hoy`, el día de la zona de esta máquina; `24h` (o las horas
    que sean), hacia atrás desde ahora."""
    ahora = ahora or _dt.datetime.now()
    if ventana == "hoy":
        return ahora.date().isoformat()
    if (m := re.fullmatch(r"([1-9]\d{0,3})h", ventana)):
        return (ahora - _dt.timedelta(hours=int(m.group(1)))).strftime("%Y-%m-%dT%H:%M")
    raise ErrorDeServicio(f"sin revisar «{ventana}»: es hoy, 24h o las horas que sean (48h)", 422)


def revisada(t, desde: str) -> bool:
    """Si su última revisión es de `desde` (`revisada_desde`) o de después."""
    r = t.ultima_revision
    return r is not None and r.cuando >= desde


def quien_la_tiene(ctx):
    """La función que dice de una tarea quién puede moverla hoy (QUIENES): lo que dice ella o, si no lo dice (la carpeta única no
    lo exige), lo que no deja duda (`_quien_si_se_sabe`). "" si está cerrada o no se sabe. Lo de un dueño se mira una vez."""
    es = functools.lru_cache(maxsize=None)(lambda nombre: es_agente(ctx, nombre))

    def de(t) -> str:
        return "" if t.cerrada_ya else t.quien_la_tiene or _quien_si_se_sabe(ctx, t, es)

    return de


def mias_de(ctx, dia: _dt.date | None = None):
    """telar.mias.Mias, que mira además el trabajo propio; ese `dia` (sin decirlo, hoy)."""
    from telar.mias import Mias

    raices = {d.repo: d.raiz for d in tareas_de_carpeta.declaraciones(ctx.config)[0]}
    return Mias(ctx.config, dia, propio=lambda repo, dueno: tiene_trabajo_propio(ctx, raices.get(repo), dueno))


def con_mia(ctx, *tareas: TareaConVersion) -> list[TareaConVersion]:
    """Las mismas, y si cada una es de la persona de aquí (telar.mias): la de otra máquina trae lo que diría la de allá."""
    m = mias_de(ctx)
    for t in tareas:
        t.mia, t.sera_mia = m.tarea(t), m.sera_tarea(t)
    return list(tareas)


def _declarado(ctx, clave: str = "tarea"):
    """Lo que esta máquina dice de la carpeta única (`[tipos.<clave>]`), o None."""
    return next((x for x in getattr(ctx.config, "tipos", ()) if x.clave == clave), None)


def lista_de_carpetas(ctx, todas: bool = False, cual=None) -> tuple[list[TareaConVersion], dict[str, str]]:
    """Las que viven junto a lo suyo, en la copia de aquí, y por qué no se leyó alguna (`todas`, `cual`: tareas_de_carpeta.leer)."""
    leidas, fallas = tareas_de_carpeta.leer(ctx.config, todas=todas, cual=cual)
    de_cada: dict = {}  # una vez por repositorio: cada dueño se mira una sola vez
    memo: dict = {}
    salida = []
    for x in leidas:
        if (es := de_cada.get(x[0].raiz)) is None:
            es = de_cada[x[0].raiz] = quien_es(ctx, x[0].raiz)
        salida.append(_de_carpeta(ctx, *x, es=es, memo=memo))
    return salida, fallas


def hay(ctx) -> bool:
    """Si esta máquina tiene tareas con archivo: la carpeta única (aquí o en otra), o las que declara un repositorio."""
    return _declarado(ctx) is not None or bool(tareas_de_carpeta.declaraciones(ctx.config)[0])


def _su_lugar(ctx, id: str):
    """La carpeta de la tarea, si vive junto a lo suyo; None si no. 409 si el id está en más de un lugar."""
    sitios = tareas_de_carpeta.buscar(ctx.config, id)
    if not sitios:
        return None
    donde = [_desde_la_raiz(ctx.config, tareas_de_carpeta.indice(ctx.config, x).carpeta.archivo(id)) for x in sitios]
    if id in ids(ctx, red=False, de_carpeta=False):
        donde.append("la carpeta de las tareas ([tipos.tarea])")
    if len(donde) > 1:
        raise ErrorDeServicio(f"hay {len(donde)} tareas con el id {id}: en {' y en '.join(donde)}. Cámbiale el nombre al "
                              "archivo de una", 409)
    return sitios[0]


#: los identificadores de los objetos que viven en otra máquina, guardados: (cuándo, cuáles), por máquina y tipo
_IDS_ALLA: dict[tuple[str, str], tuple[float, frozenset[str]]] = {}
#: cuánto valen los guardados (en segundos); uno que no se pudo pedir se reintenta pasado `IDS_REINTENTO`
IDS_VIGENCIA = 600.0
IDS_REINTENTO = 120.0
#: cuánto se espera a la otra máquina por ellos: lo que los pide (los pendientes de la página) no se cuelga por eso
IDS_ESPERA = 15.0


def ids(ctx, clave: str = "tarea", *, red: bool = True, de_carpeta: bool = True) -> frozenset[str]:
    """Los identificadores de todos los objetos del tipo, abiertos y cerrados, para saber si un texto nombra uno que
    existe (telar.ordenes.pendientes: una casilla que copia una tarea). Vacío si la máquina no declara el tipo o no se
    pudo saber: entonces no se sabe, y nada se da por copia.

    Aquí, los nombres de sus archivos (mirarlos cuesta milisegundos). En otra máquina se le piden una vez cada
    `IDS_VIGENCIA` segundos, esperando a lo más `IDS_ESPERA`; sin `red` (`telar hoy --local`), lo guardado, aunque
    sea viejo. `de_carpeta`: también las que viven junto a lo suyo."""
    if de_carpeta and clave == "tarea":
        return ids(ctx, clave, red=red, de_carpeta=False) | tareas_de_carpeta.ids(ctx.config)
    t = _declarado(ctx, clave)
    if t is None or clave not in CONOCIDOS:
        return frozenset()
    en = _alla(ctx, t)
    if not en:
        if not t.carpeta:
            return frozenset()
        from telar.tipos.carpeta import Carpeta

        return frozenset(Carpeta(t.carpeta, CONOCIDOS[clave].ARCHIVO).ids())
    llave = (en, clave)
    cuando, guardados = _IDS_ALLA.get(llave, (0.0, None))
    ahora = time.monotonic()
    if guardados is not None and (not red or ahora - cuando < IDS_VIGENCIA):
        return guardados
    if not red or (guardados is None and cuando and ahora - cuando < IDS_REINTENTO):
        return frozenset()
    try:
        r = Tareas(**_pedir_alla(ctx, en, [clave, "lista", "--todas"], espera=IDS_ESPERA))
    except (ErrorDeServicio, ValueError, TypeError):
        # no contestó: lo de antes, si había (y se reintenta después); si no, nada, y no se reintenta al tiro
        _IDS_ALLA[llave] = (ahora - (IDS_VIGENCIA - IDS_REINTENTO) if guardados is not None else ahora, guardados)
        return guardados or frozenset()
    nuevos = frozenset(x.id for x in r.tareas if x.id)
    _IDS_ALLA[llave] = (ahora, nuevos)
    return nuevos


def _pasa(t, proyecto, dueno, vence_hasta, impedimento="") -> bool:
    return ((not proyecto or t.proyecto == proyecto)
            and (not impedimento or bool(t.impedimento)
                 and impedimento in ("*", tipo_tarea.categoria_impedimento(t.impedimento)))
            and (dueno is None or (t.dueno or getattr(t, "hereda", "")) == dueno) and (not vence_hasta or bool(t.vence and t.vence <= vence_hasta)))


def _por_antes(ctx, id: str) -> str:
    """La tarea de proyecto que se llamaba `id` antes de mudarse (`antes: T672`), en la copia de aquí; "" si ninguna. Si dos
    lo dicen, no se adivina: 409."""
    nuevos = tareas_de_carpeta.alias(ctx.config).get(id.strip(), [])
    if len(nuevos) > 1:
        raise ErrorDeServicio(f"{id} se mudó a {len(nuevos)} tareas: {', '.join(f'tarea:{x}' for x in nuevos)}. Nómbrala por la "
                              "suya, y quítale el `antes` a la que no es", 409)
    return nuevos[0] if nuevos else ""


def _por_su_nombre(fn, ctx, id: str, *args, clave: str = "tarea", **k):
    """`fn(ctx, id, …)`, y si no hay ninguna tarea con ese id, con el de la que se llamaba así (`_por_antes`)."""
    try:
        return fn(ctx, id, *args, clave=clave, **k)
    except ErrorDeServicio as e:
        if e.codigo != 404 or clave != "tarea" or not (nuevo := _por_antes(ctx, id)):
            raise
    return fn(ctx, nuevo, *args, clave=clave, **k)


def obtener(ctx, id: str, clave: str = "tarea") -> TareaConVersion:
    """La tarea con ese id, o con ese id de antes (`antes`)."""
    return con_mia(ctx, _por_su_nombre(_obtener, ctx, id, clave=clave))[0]


def _obtener(ctx, id: str, clave: str = "tarea") -> TareaConVersion:
    if clave == "tarea" and (lugar := _su_lugar(ctx, id)) is not None:
        return _de_carpeta(ctx, lugar, *_errores(lambda: tareas_de_carpeta.indice(ctx.config, lugar).obtener(id)))
    t = _tipo(ctx, clave)
    if (en := _alla(ctx, t)):
        return _con_mundo(ctx, TareaConVersion(**_pedir_alla(ctx, en, [clave, "ver", id])))
    return _con_mundo(ctx, _errores(lambda: _con_version(indice(ctx, clave).obtener(id))))


# ── escribir ──

def quien_es(ctx, raiz: Path | None = None):
    """La función que dice de un dueño quién es (telar.tipos.validar): «persona» si es una de las que no tienen trabajo propio,
    «equipo» si es otra persona del equipo, «agente» si es un agente residente o un hilo, y "" si no se sabe. Las que no lo
    tienen las dice el repositorio `raiz` (`solo_con_impedimento:` en `.telar/tareas.yaml`), y valen en todas las máquinas; si
    no las dice, es la persona de la instalación (ninguno, o su nombre). Quién es del equipo lo dice el directorio del repositorio `raiz`, si lo tiene (`personas:` en
    `.telar/equipo.yaml`): uno que no está ahí y no es un agente, no se sabe. Sin directorio, es del equipo quien no es la
    persona ni un agente. Lo de un nombre se mira una vez."""
    from telar.decisiones.archivo import normal

    def primera(x: str) -> str:
        return (normal(x).split() or [""])[0]

    directorio = _directorio(raiz)
    dichas = tareas_de_carpeta.solo_con_impedimento(ctx.config, raiz) if raiz is not None else None

    @functools.lru_cache(maxsize=64)
    def es(nombre: str) -> str:
        if (_de_la_persona(ctx, nombre) if dichas is None else not nombre.strip() or any(_misma(nombre, x) for x in dichas)):
            return "persona"
        if directorio is not None and primera(nombre) in {primera(x) for x in directorio}:
            return "equipo"
        if es_agente(ctx, nombre):
            return "agente"
        return "equipo" if directorio is None else ""

    return es


def _misma(a: str, b: str) -> bool:
    """«Ana» y «Ana Pérez», sí; «Ana Soto» y «Ana Pérez», no: en un equipo hay más de una."""
    from telar.decisiones.archivo import normal

    return all(x == y for x, y in zip(normal(a).split(), normal(b).split()))


def tiene_trabajo_propio(ctx, raiz: Path | None, nombre: str) -> bool:
    """Si ese nombre es el de la persona de la instalación, y en el repositorio de esa raíz una tarea activa puede ser suya sin
    un impedimento. Solo si el repositorio dice a quiénes no (`solo_con_impedimento`) y ella no es una: ni por el nombre que lleva
    la tarea, ni por ninguno de los suyos (el de telar, el de git)."""
    from telar import mias

    dichas = tareas_de_carpeta.solo_con_impedimento(ctx.config, raiz) if raiz is not None else None
    if dichas is None or not nombre.strip() or not _de_la_persona(ctx, nombre):
        return False
    if any(_misma(n, x) for n in mias.nombres(ctx.config) for x in dichas):
        return False
    return quien_es(ctx, raiz)(nombre) == "equipo"


def _directorio(raiz: Path | None) -> tuple[str, ...] | None:
    """Los nombres de `personas:` en `.telar/equipo.yaml` del repositorio (telar.campos.conocidas); None si no lo tiene."""
    if raiz is None:
        return None
    archivo = Path(raiz) / ".telar" / "equipo.yaml"
    try:
        marca = archivo.stat().st_mtime_ns
    except OSError:
        return None
    return _directorio_leido(str(archivo), marca)


@functools.lru_cache(maxsize=16)
def _directorio_leido(archivo: str, _marca: int) -> tuple[str, ...] | None:
    import yaml

    try:
        datos = yaml.safe_load(Path(archivo).read_text(encoding="utf-8")) or {}
    except (OSError, UnicodeDecodeError, yaml.YAMLError):
        return None
    lista = datos.get("personas") if isinstance(datos, dict) else None
    if not isinstance(lista, list):
        return None
    return tuple(str(x.get("nombre") if isinstance(x, dict) else x) for x in lista if x)


def _de_la_persona(ctx, nombre: str) -> bool:
    """Si ese dueño es la persona: ninguno, o su nombre (telar.mias.su_nombre). Que lo sea no hace suya la tarea: eso lo dice
    telar.mias."""
    from telar import mias

    return not nombre.strip() or mias.su_nombre(ctx.config, nombre)


def _exigir_impedimento(ctx, accion: str, params: dict, id: str = "", raiz: Path | None = None) -> None:
    """Un agente no le deja una tarea a la persona sin decir qué le impide hacerla él (docs/principios.md, «Quién decide»):
    ni al crearla, ni al asignársela, ni al dejarla esperándola. Salvo su trabajo propio, si en el repositorio de la tarea (`raiz`)
    lo tiene: se crea a su nombre y se le asigna; esperarla no, que no dice que la hace ella. Lo que ella misma crea o se asigna no se le pregunta.
    Se mira en el proceso de quien lo pide, que es el que sabe si es un agente; no en la máquina que escribe."""
    por = objetos.quien_contesta()
    if not por.startswith("hilo:"):
        return
    los = ", ".join(tipo_tarea.IMPEDIMENTOS)
    if accion == "crear" and str(params.get("quien_la_tiene") or "") in ("tercero", "nadie"):
        return  # dice que hoy no es de nadie de aquí
    a_nombre = str(params.get({"crear": "dueno", "asignar": "persona", "esperar": "quien"}.get(accion, "")) or "").strip()
    propio = tiene_trabajo_propio(ctx, raiz, a_nombre)
    if propio and accion in ("crear", "asignar"):
        return
    if accion == "crear" and _de_la_persona(ctx, str(params.get("dueno") or "")) and not str(params.get("impedimento") or "").strip():
        raise ErrorDeServicio(
            "¿de quién es esta tarea? Si la haces tú, dilo: "
            f"{json.dumps({'dueno': por.removeprefix('hilo:')}, ensure_ascii=False)}. Si la tiene que hacer la persona, di qué te "
            f"impide hacerla: {{\"impedimento\": \"<categoría>: <cuál>\"}} ({los}). Si lo que falta es que elija, es una decisión: telar "
            "decisiones nueva", 422, {"falta": ["dueno", "impedimento"]})
    if accion not in ("asignar", "esperar"):
        return
    a_quien = str(params.get("persona" if accion == "asignar" else "quien") or "").strip()
    a_quien = "" if a_quien.lower() == "none" else a_quien  # «none»: nadie
    if not _de_la_persona(ctx, a_quien) or (accion == "esperar" and not a_quien):
        return  # es de otra persona; o deja de esperar a alguien, que no se la pasa a nadie
    raise ErrorDeServicio(
        "dejarle una tarea a la persona lleva lo que te impide hacerla: telar objeto "
        f"tarea:{id} pasar --params '{{\"impedimento\": \"<categoría>\", \"detalle\": \"<cuál>\", \"preparado\": \"<lo que dejas listo>\"}}' "
        f"({los}). Si lo que falta es que elija, es una decisión: telar decisiones nueva … --sobre tarea:{id}"
        + (f". Si es trabajo propio suyo, asígnasela: telar objeto tarea:{id} asignar --params "
           f"{shlex.quote(json.dumps({'persona': a_quien}, ensure_ascii=False))}" if propio else ""), 422,
        {"falta": ["impedimento"]})


#: lo que dice un agente al cerrar, por cómo la cierra: qué falta si no lo dice, qué es, y el hueco del ejemplo
_RAZONES = {
    "hecha": ("la prueba", "con qué se sabe que está hecha: un commit, un correo, una ruta, un evento, o qué persona lo dijo y "
              "cuándo", "prueba: <commit, correo, ruta, evento, o quién lo dijo y cuándo>"),
    "caduca": ("la razón", "por qué ya no hace falta: qué pasó y cuándo, o qué persona lo dijo",
               "<qué pasó y cuándo, o quién lo dijo>"),
    "descartada": ("la razón", "por qué no se va a hacer: quién lo decidió y cuándo",
                   "<por qué no se hace, quién lo decidió y cuándo>"),
}


def exigir_razon(id: str, como: str = "hecha", nota: str = "", *, orden=None, clave: str = "nota") -> None:
    """Un agente no cierra una tarea sin decir con qué se sabe, o por qué (docs/contratos.md, «Quién cierra»): 422, con lo que
    falta y la orden entera para repetirla. A la persona no se le exige; lo que no se puede distinguir es de un agente
    (telar.cambios.es_persona). `orden`: de una razón, la orden que se repite, si no es `cerrar`; `clave`: el parámetro donde va."""
    if como not in _RAZONES or cambios.es_persona() or not validar.sin_razon(nota):
        return
    falta, di, hueco = _RAZONES[como]
    trajo = f" («{' '.join(nota.split())[:80]}» no dice eso)" if nota.strip() else ""

    def con(texto: str) -> str:
        if orden is not None:
            return orden(texto)
        return (f"telar objeto {objetos.direccion_de('tarea', id)} cerrar --params "
                f"{shlex.quote(json.dumps({'como': como, clave: texto}, ensure_ascii=False))}")

    raise ErrorDeServicio(
        f"{objetos.direccion_de('tarea', id)} no se cerró: falta {falta}{trajo}. Al cerrarla, un agente dice {di}. "
        f"Repítelo con eso en `{clave}`:\n  {con(hueco)}\n"
        f"Si lo deduces y no tienes una fuente directa, empieza por «inferida:»; se cierra marcada, y se puede encontrar y reabrir:\n"
        f"  {con('inferida: <de qué lo deduces>')}\n"
        f"Si no sabes si {'está hecha' if como == 'hecha' else 'es así'}, no la cierres.",
        422, {"falta": [clave]})


def _exigir_fuente(id: str, nota: str) -> None:
    """Un agente confirma un cierre inferido solo con una fuente directa: 422 si no la dice, o si es otra deducción. A la persona
    no se le exige."""
    if cambios.es_persona() or not (validar.sin_razon(nota) or tipo_tarea.es_inferida(nota)):
        return
    raise ErrorDeServicio(
        f"{objetos.direccion_de('tarea', id)} no se confirmó: falta la prueba. Al confirmar un cierre inferido, un agente dice con qué "
        "fuente directa lo comprobó: un commit, un correo, una ruta, un evento, o qué persona lo dijo y cuándo. Repítelo con eso en "
        f"`nota`:\n  telar objeto {objetos.direccion_de('tarea', id)} confirmar --params "
        f"{shlex.quote(json.dumps({'nota': 'prueba: <con qué se comprobó>'}, ensure_ascii=False))}\n"
        "Si no la tienes, déjalo como está: lo revisa la persona.", 422, {"falta": ["nota"]})


def aplicar(ctx, id: str, accion: str, params: dict | None = None, *, version: str | None = None,
            clave: str = "tarea", de_carpeta: bool = True) -> TareaConVersion:
    """Una acción del tipo sobre el objeto (`completar`, `reagendar`, `esperar`…), con la versión que se
    leyó: si el archivo cambió desde entonces, 409 y la versión de ahora. Una tarea, también por su id de antes.
    `de_carpeta`: si al cerrarla despierta también a las de proyecto de la copia de aquí que la esperaban (no, si lo pide
    otra máquina: ella despierta las de su copia)."""
    if accion == "unir":
        return _aplicar(ctx, id, accion, params, version=version, clave=clave)
    hecho = _por_su_nombre(_aplicar, ctx, id, accion, params, version=version, clave=clave, de_carpeta=de_carpeta)
    if clave == "tarea" and accion in ("cerrar", "completar"):
        _soltar_su_hilo(ctx, hecho)
    return hecho


def _soltar_su_hilo(ctx, t: TareaConVersion) -> None:
    """Una tarea cerrada deja de estar en manos de un hilo (telar.trabajos). Que no se pueda no deshace el cierre."""
    from telar import trabajos

    try:
        trabajos.cerrar(ctx.config, t.direccion)
    except Exception as e:  # noqa: BLE001 - la tarea ya está cerrada
        log.warning("tarea:%s se cerró, y no pude olvidar qué hilo la tenía: %s", t.id, e)


def _aplicar(ctx, id: str, accion: str, params: dict | None = None, *, version: str | None = None,
             clave: str = "tarea", de_carpeta: bool = True) -> TareaConVersion:
    params = dict(params or {})
    lugar = _su_lugar(ctx, id) if clave == "tarea" and accion != "unir" else None
    t = _tipo(ctx, clave) if lugar is None and accion != "unir" else None
    if accion == "unir" and clave == "tarea":
        # dos tareas: se arma con las acciones de cada una, aquí o en la máquina que las escribe
        return unir(ctx, str(params.get("con") or ""), id, version=version)
    if accion == "proponer" and clave == "tarea":
        raise ErrorDeServicio(tipo_tarea.YA_NO_SE_PROPONE.format(id=id), 422)
    if clave == "tarea":
        _exigir_impedimento(ctx, accion, params, id, lugar.raiz if lugar is not None else None)
        if accion in ("cerrar", "completar"):
            exigir_razon(id, str(params.get("como") or "hecha") if accion == "cerrar" else "hecha", str(params.get("nota") or ""))
        if accion == "confirmar":
            _exigir_fuente(id, str(params.get("nota") or ""))
        if accion == "revisar" and de_carpeta and str(params.get("desenlace") or "").strip().lower() == "decision":
            params["decision"] = _su_decision(ctx, id, str(params.get("decision") or ""))
    if lugar is None and (en := _alla(ctx, t)):
        hecho = TareaConVersion(**_pedir_alla(
            ctx, en, [clave, accion, id, "--params", json.dumps(params, ensure_ascii=False),
                      *(["--version", version] if version else [])], escribe=objetos.direccion_de(clave, id)))
        if accion in ("cerrar", "completar") and clave == "tarea" and de_carpeta and hecho.estado in tipo_tarea.TERMINALES:
            _despertar(ctx, hecho)  # allá despertó las de su carpeta única; aquí, las de la copia de los proyectos
        return _con_mundo(ctx, hecho)
    fn = CONOCIDOS[clave].ACCIONES.get(accion) or getattr(CONOCIDOS[clave], "INTERNAS", {}).get(accion)
    if fn is None:
        raise ErrorDeServicio(f"no hay una acción «{accion}»: {', '.join(CONOCIDOS[clave].ACCIONES)}", 422)
    fn = con_lo_de_aqui(ctx, accion, fn, lugar.raiz if lugar is not None else None, lugar=lugar)
    if lugar is not None:
        return _aplicar_en_carpeta(ctx, lugar, id, accion, fn, params, version)
    if accion == "editar":
        from telar import mundos

        params = mundos.params_de_tarea(ctx.config, params)
    ind = indice(ctx, clave)
    antes = _errores(lambda: ind.obtener(id), accion)[1]
    hecho = _errores(lambda: _con_version(ind.aplicar(id, fn, version=version, **params)), accion)
    if hecho.version != antes:
        archivo = ind.carpeta.ruta / f"{id}.md"
        if accion != "revisar" or not _con_su_tanda(ctx, id, archivo):
            subir(archivo, f"tareas: {id} {accion}")
        if accion in ("cerrar", "completar") and clave == "tarea":
            _retirar_decisiones(ctx, hecho)
            _despertar(ctx, hecho, de_carpeta=de_carpeta)
        _las_fechas_que_nombra(ctx, hecho, accion)
    return _con_mundo(ctx, hecho)


def _con_su_tanda(ctx, id: str, *archivos: Path) -> bool:
    """Si la revisión es de una tarea que tomó una tanda: su archivo se commitea al cerrar la tanda, con los demás
    (telar.barrido), y no ahora."""
    from telar import barrido

    return barrido.apartar(ctx.config, id, archivos)


def _su_decision(ctx, id: str, decision: str) -> str:
    """La dirección de esa decisión, si cuelga de la tarea y todavía espera a la persona; 422 si no: una revisión no termina en una
    decisión que no está. Se mira en el proceso de quien lo pide, que es donde se planteó: la copia de la máquina que escribe la
    tarea puede no tenerla todavía."""
    from telar.decisiones import vista

    t = obtener(ctx, id)
    suyas = [x for x in vista.todas(ctx.config) if vista.tarea(x) in {f"tarea:{y}" for y in (t.id, *t.antes)}
             and vista.se_contesta(x, _dt.date.today())]
    hay = f"Las que esperan: {', '.join(x.direccion for x in suyas)}" if suyas else \
        f"No hay ninguna: plantéala con telar decisiones nueva … --sobre {t.direccion}, y ya cuenta como revisada"
    if not decision.strip():
        raise ErrorDeServicio(f"falta la decisión que se planteó sobre {t.direccion}. {hay}", 422, {"falta": ["decision"]})
    try:
        return vista.buscar(suyas, decision).direccion
    except ErrorDeServicio as e:
        raise ErrorDeServicio(f"«{decision}» no es una decisión pendiente sobre {t.direccion}. {hay}", 422) from e


def _las_fechas_que_nombra(ctx, t, accion: str) -> None:
    """Cerrar o reabrir una tarea que nombra una fecha en su `sobre` cambia lo que `telar fechas` dice de ella: si algo la
    cierra (telar.sin_cerrar) y si algo la prepara (telar.cobertura). Se numera, para que quien la muestra la relea."""
    if accion in ("cerrar", "completar", "reabrir"):
        from telar import se_acerca

        if nombra := (se_acerca.nombradas(t) if getattr(t, "sobre", None) else []):
            cambios.anotar_varios(ctx.config, "fechas", [(f"fecha:{x}", accion) for x in nombra])


def es_agente(ctx, nombre: str) -> bool:
    """Si ese nombre es de un agente residente o de un hilo de esta máquina (o el que corre esto), y no de una persona."""
    from telar import agentes, estado

    nombre = nombre.strip()
    if not nombre:
        return False
    if objetos.quien_contesta() == f"hilo:{nombre}" or agentes.buscar(ctx.config, nombre) is not None:
        return True
    try:
        return estado.abrir(ctx.config).conoce(nombre)
    except Exception:  # noqa: BLE001 - sin estado no hay hilos
        return False


def con_lo_de_aqui(ctx, accion: str, fn, raiz: Path | None = None, *, lugar=None):
    """La acción, con lo que el tipo no sabe y la configuración sí: si a quien se le asigna es un agente, cómo se llama la
    persona a la que se le pasa, y quién la tiene cuando vuelve a estar activa: el tipo dice un agente si no guarda un
    impedimento, y si su dueño es otra persona del equipo (`quien_es`, con el directorio del repositorio `raiz`), la tiene
    ella (`lugar`: donde vive, si su dueño puede ser el de su unidad). Solo cambia algo en una tarea que dice quién la tiene."""
    if accion in ("asignar", "pasar"):
        @functools.wraps(fn)
        def con(t, *args, **params):
            if tipo_tarea.dice_quien(t):
                if accion == "pasar":
                    from telar import modulos

                    params["dueno"] = t.dueno if t.dueno and _de_la_persona(ctx, t.dueno) else modulos.persona(ctx.config)
                else:
                    params["es_agente"] = es_agente(ctx, str(params.get("persona") or (args[0] if args else "")))
            return fn(t, *args, **params)

        return con
    if accion == "editar":
        return fn  # lo que se escribe a mano manda

    @functools.wraps(fn)
    def vuelve(t, *args, **params):
        hecho = fn(t, *args, **params)
        if not (tipo_tarea.dice_quien(hecho) and t.estado != "activa" and hecho.estado == "activa"
                and hecho.quien_la_tiene == "agente" and not hecho.impedimento):
            return hecho
        de = hecho.dueno
        if not de.strip() and lugar is not None:
            de = con_su_dueno(ctx, lugar, hecho.model_copy(update={"quien_la_tiene": "persona"})).dueno
        if de.strip() and quien_es(ctx, raiz)(de) == "equipo":
            hecho = hecho.model_copy(update={"quien_la_tiene": "persona"})
        return hecho

    return vuelve


def _aplicar_en_carpeta(ctx, lugar, id: str, accion: str, fn, params: dict, version: str | None) -> TareaConVersion:
    """Una acción sobre una tarea que vive junto a lo suyo: su archivo, su línea en el índice del README, y un commit de los
    dos."""
    if accion == "editar":
        params = _editar_en_carpeta(ctx, lugar, params)
    ind = tareas_de_carpeta.indice(ctx.config, lugar)
    antes, version_antes = _errores(lambda: ind.obtener(id), accion)
    ahora, version_nueva = _errores(lambda: ind.aplicar(id, fn, version=version, **params), accion)
    aviso = ""
    if version_nueva != version_antes:
        escrito, aviso = tareas_de_carpeta.al_indice(lugar, id, antes, ahora)
        archivo = ind.carpeta.archivo(id)
        if accion != "revisar" or not _con_su_tanda(ctx, id, archivo, *([lugar.leeme] if escrito else [])):
            _subir_de_carpeta(ctx, lugar, archivo, f"tareas: {id} {accion}", escrito)
    hecho = _de_carpeta(ctx, lugar, ahora, version_nueva, aviso)
    if version_nueva != version_antes and accion in ("cerrar", "completar"):
        _retirar_decisiones(ctx, hecho)
        _despertar(ctx, hecho)
    if version_nueva != version_antes:
        _las_fechas_que_nombra(ctx, hecho, accion)
    return hecho


def _editar_en_carpeta(ctx, lugar, params: dict) -> dict:
    """Lo que se puede editar de una tarea que vive junto a lo suyo. Su proyecto y su mundo salen de dónde está, y dónde
    está, de lo primero que dice `sobre`: cambiarlos sería mudar el archivo, que lleva su identificador."""
    if (fijos := [{"proyecto": "la unidad", "mundo": "el mundo", "area": "el área"}[k] for k in ("proyecto", "mundo", "area") if k in params]):
        raise ErrorDeServicio(f"{' y '.join(fijos)} de esta tarea {'sale' if len(fijos) == 1 else 'salen'} de la carpeta donde vive "
                              f"({lugar.relativa or lugar.repo}): para cambiarlo, múdala a otra (mover --params '{{\"a\": \"<carpeta>\"}}')", 409)
    if "sobre" not in params:
        return params
    sobre = _errores(lambda: tipo_tarea.las_referencias(params["sobre"]), "editar")
    primera = tareas_de_carpeta.primera_ruta(sobre)
    suya = lugar.raiz / primera if primera else lugar.raiz
    if (suya if suya.is_dir() else suya.parent).resolve() != lugar.carpeta:
        raise ErrorDeServicio(f"sobre: la primera ruta dice en qué carpeta vive la tarea, y esta vive en "
                              f"{lugar.relativa or 'la raíz de ' + lugar.repo}. Para otra carpeta, múdala: mover "
                              "--params '{\"a\": \"<carpeta>\"}'", 409)
    return {**params, "sobre": sobre}


def _subir_de_carpeta(ctx, lugar, archivo: Path, mensaje: str, con_leeme: bool) -> None:
    """Commitea lo que cambió de una tarea que vive junto a lo suyo, y lo sube si ese repositorio sube solo (el de la raíz,
    o el que lo declara en `[repos]`): en el de un equipo, subir es publicar."""
    from telar.campos import _subir_en

    subir(archivo, mensaje, mas=(lugar.leeme,) if con_leeme else (), local=not _subir_en(ctx.config, archivo))


def _retirar_decisiones(ctx, t: TareaConVersion) -> None:
    """Una tarea que se cierra retira sus decisiones abiertas (telar.decisiones). Lo hace la máquina que escribe las tareas,
    una sola vez; las que ella todavía no tiene (planteadas recién en otra) dejan de mostrarse igual (servicios.esperas) y
    las retira la pasada. Que no se pueda no deshace el cierre."""
    try:
        from telar.decisiones import acciones

        acciones.retirar_de_tarea(ctx, objetos.direccion_de("tarea", t.id), t.estado)
    except Exception as e:  # noqa: BLE001 - la tarea ya está cerrada
        log.warning("tarea:%s se cerró, y no pude retirar sus decisiones: %s", t.id, e)


def _las_que_esperan(ctx, t, *, de_carpeta: bool = True) -> list[str]:
    """Las tareas abiertas que esperan a `t` (`espera: tarea:<id>`, o uno de sus `antes`) y que esta máquina escribe: las de
    proyecto de su copia (si `de_carpeta`) y las de la carpeta única si vive aquí."""
    nombres = {f"tarea:{x}" for x in (t.id, *t.antes)}

    def espera(x) -> bool:
        return x.estado == "espera" and x.espera.strip() in nombres

    cuales = [x.id for _, x, _ in tareas_de_carpeta.leer(ctx.config)[0] if espera(x)] if de_carpeta else []
    d = _declarado(ctx)
    if d is not None and d.carpeta and not _alla(ctx, d):
        try:
            cuales += [x.id for x, _ in indice(ctx).consultar(espera)]
        except ErrorDeServicio as e:
            log.warning("no pude mirar la carpeta de las tareas, por las que esperan a tarea:%s: %s", t.id, e)
    return list(dict.fromkeys(cuales))


def _despertar(ctx, t: TareaConVersion, *, de_carpeta: bool = True) -> list[str]:
    """Las que esperaban a esta tarea, que se cerró, vuelven a estar activas, con una línea en su historia que dice por qué
    (telar.tipos.tarea.vuelve; cuáles, `_las_que_esperan`). Que una no pueda volver no deshace el cierre: se anota en el log.
    Devuelve las que volvieron."""
    vueltas = []
    for id in _las_que_esperan(ctx, t, de_carpeta=de_carpeta):
        try:
            _aplicar(ctx, id, "vuelve", {"cerrada": t.direccion, "como": t.estado})
            vueltas.append(id)
        except Exception as e:  # noqa: BLE001 - la tarea ya está cerrada
            log.warning("tarea:%s se cerró, y tarea:%s, que la esperaba, no pudo volver: %s", t.id, id, e)
    return vueltas


def unir(ctx, queda: str, se_va: str, *, version: str | None = None) -> TareaConVersion:
    """Dos tareas que son la misma: `se_va` se une a `queda`. La que queda suma su texto (bajo «De T461»), lo que no
    decía (proyecto, tamaño) y una línea en su historia, y la conecta en el grafo (`absorbe`); la otra se descarta
    diciendo adónde fue. `version` es la de `se_va`, la que se estaba mirando."""
    queda, se_va = queda.strip().removeprefix("tarea:"), se_va.strip().removeprefix("tarea:")
    if not queda:
        raise ErrorDeServicio("unir: ¿con cuál? params {\"con\": \"T84\"}", 422)
    if queda == se_va:
        raise ErrorDeServicio("una tarea no se une consigo misma", 422)
    a, b = obtener(ctx, queda), obtener(ctx, se_va)
    for x in (a, b):
        if x.estado in tipo_tarea.TERMINALES:
            raise ErrorDeServicio(f"{x.id} ya está cerrada ({x.estado}): no se une", 409)
    if version and version != b.version:
        raise ErrorDeServicio(f"{b.id} cambió desde que se leyó: reléela y decide", 409, {"version": b.version})
    hoy = f"{_dt.date.today():%Y-%m-%d}"
    texto = "\n\n".join(x for x in [a.contexto.strip(), f"De {b.id} (unida el {hoy}): {b.titulo}"
                                     + (f"\n\n{b.contexto.strip()}" if b.contexto.strip() else "")] if x)
    # el proyecto de una que dice `sobre` se deduce: no se escribe en otra
    cambios = {"contexto": texto, **({"proyecto": b.proyecto} if b.proyecto and not a.proyecto and not a.repo else {}),
               **({"tamano": b.tamano} if b.tamano and not a.tamano else {})}
    aplicar(ctx, a.id, "editar", cambios)
    aplicar(ctx, a.id, "anotar", {"texto": f"se le unió {b.id}: {b.titulo}"})
    hecho = aplicar(ctx, a.id, "conectar", {"tipo": "absorbe", "porque": "era la misma tarea",
                                             # por su archivo si están en la misma carpeta, y si no por su dirección
                                             "destino": f"[{b.id}]({f'{b.id}.md' if not a.repo and not b.repo else b.direccion})"})
    # lo que esperaba a la que se va sigue esperando: el trabajo sigue en la que queda
    for id in _las_que_esperan(ctx, b):
        if id != a.id:
            _aplicar(ctx, id, "esperar", {"quien": f"tarea:{a.id}", "nota": f"{b.id} se unió a {a.id}"})
    aplicar(ctx, b.id, "cerrar", {"como": "descartada", "nota": f"unida a {a.id}: sigue allá"}, version=b.version)
    return hecho


def _sitio(ctx, params: dict):
    """Dónde nace una tarea: (su lugar, el prefijo de su id, lo que dice `sobre`) si le toca una carpeta que lo declara, o
    (None, "", por qué no) y va a la carpeta única. Le toca la carpeta de la primera ruta de `sobre` (o la de `proyecto`);
    sin ninguna ruta, la raíz del repositorio que nombra `repo`."""
    decl, _ = tareas_de_carpeta.declaraciones(ctx.config)
    repo = str(params.pop("repo", "") or "").strip()
    if not decl:
        return None, "", ""
    sobre = _errores(lambda: tipo_tarea.las_referencias(params.get("sobre")), "crear")
    sobre = sobre or _errores(lambda: tipo_tarea.las_referencias([str(params.get("proyecto") or "")]), "crear")
    primera = tareas_de_carpeta.primera_ruta(sobre)
    if primera:
        halladas = tareas_de_carpeta.ubicar(ctx.config, primera)
        if len(halladas) > 1:
            raise ErrorDeServicio(f"sobre: «{primera}» está en {' y en '.join(_desde_la_raiz(ctx.config, x) for x in halladas)}: "
                                  "dilo desde la raíz de telar", 409)
        if not halladas:
            return None, "", f"no encuentro «{primera}» en esta máquina"
        carpeta = halladas[0] if halladas[0].is_dir() else halladas[0].parent
    elif repo:
        d = next((x for x in decl if x.repo == repo), None)
        if d is None:
            raise ErrorDeServicio(f"«{repo}» no declara dónde van sus tareas ({tareas_de_carpeta.DECLARACION}): "
                                  f"{', '.join(x.repo for x in decl)}", 422)
        carpeta = d.raiz
    else:
        return None, "", ""  # no dice de qué trata: a la única, como siempre
    lugar, porque = tareas_de_carpeta.lugar_de(ctx.config, carpeta)
    if lugar is None:
        return None, "", porque
    try:
        prefijo = tareas_de_carpeta.prefijo(lugar)
    except tareas_de_carpeta.ErrorDeDeclaracion as e:
        raise ErrorDeServicio(str(e), 422) from e
    if not prefijo:
        return None, "", (f"ni el README de {lugar.relativa or lugar.repo} ni el de una carpeta de más arriba dicen el prefijo "
                          f"de sus tareas ({tareas_de_carpeta.CLAVE_PREFIJO})")
    if primera:
        # en el archivo va desde la raíz de su repositorio, que es lo que entiende quien no tiene telar
        sobre[sobre.index(primera)] = halladas[0].relative_to(lugar.raiz).as_posix()
    return lugar, prefijo, sobre


def _quien_si_se_sabe(ctx, t: tipo_tarea.Tarea, es=None) -> str:
    """Quién tiene una tarea que no lo dice, si lo demás que dice no deja duda; "" si la deja. `es`: `es_agente`, ya con su ctx."""
    if t.impedimento:
        return "persona"
    if t.estado == "algun-dia":
        return "nadie"
    if t.estado == "espera":
        return "persona" if t.decision_que_espera else "nadie" if t.espera.startswith("tarea:") else "tercero"
    return "agente" if (es(t.dueno) if es else es_agente(ctx, t.dueno)) else ""


def crear_en_carpeta(ctx, lugar, prefijo: str, t: tipo_tarea.Tarea, *, mensaje: str = "", con_indice: bool = True,
                     guardar: bool = True) -> TareaConVersion:
    """Escribe una tarea nueva en su carpeta, con su línea en el índice y su commit. Con `con_indice` y `guardar` en False,
    solo el archivo: el resto lo hace quien llama (una casilla que se convierte, telar.casilla_a_archivo)."""
    nueva_carpeta = not lugar.ruta.is_dir()
    ind = tareas_de_carpeta.indice(ctx.config, lugar)
    usados = ids(ctx, red=False)
    ind.carpeta.ocupado = lambda id: id in usados
    hecha, version = _errores(lambda: ind.crear(t, prefijo=prefijo), "crear")
    if nueva_carpeta:
        tareas_de_carpeta.olvidar(ctx.config, lugar.raiz)
    escrito, aviso = tareas_de_carpeta.al_indice(lugar, hecha.id, None, hecha) if con_indice else (False, "")
    if guardar:
        _subir_de_carpeta(ctx, lugar, ind.carpeta.archivo(hecha.id), mensaje or f"tareas: {hecha.id} add · {hecha.titulo[:60]}", escrito)
    return _de_carpeta(ctx, lugar, hecha, version, aviso)


def _nueva_en(ctx, lugar, params: dict, *, orden: str, pedido: dict) -> tipo_tarea.Tarea:
    """La tarea que se pide para esa carpeta, sin escribir. Si su repositorio lo exige (`rige`), con una fila válida
    (telar.servicios.exigir), y lo que ni siquiera forma una tarea se contesta igual: con qué vale y cómo se pide."""
    from telar.servicios import exigir

    try:
        t = tipo_tarea.nueva(**params)
    except tipo_tarea.ErrorDePedido as e:
        if not tareas_de_carpeta.rige(ctx.config, lugar):
            raise
        raise exigir.rechazo(ctx, lugar, None, [k for k in ("quien_la_tiene", "cierra_cuando") if validar.hueco(params.get(k) or "")],
                             [str(e).rstrip(".")], orden=orden, pedido=pedido) from e
    exigir.fila(ctx, lugar, t, orden=orden, pedido=pedido)
    return t


def crear(ctx, params: dict, *, clave: str = "tarea", de_carpeta: bool = True, orden: str = "telar objeto tarea: crear",
          pedido: dict | None = None) -> TareaConVersion:
    """Un objeto nuevo (`titulo`, y lo que `telar.tipos.tarea.nueva` acepta). El identificador lo elige
    la máquina que escribe: el que sigue al mayor.

    Una tarea nace junto a lo suyo si la carpeta de lo que dice en `sobre` (o en `proyecto`) lo declara (`_sitio`): ahí la
    escribe esta máquina, y su identificador lleva el prefijo de la carpeta. Si no, en la carpeta única; y si el
    repositorio declara tareas y esa carpeta no, la respuesta dice por qué no quedó ahí (`aviso`).

    `orden` y `pedido`: lo que corrió quien la pide, si no fue esto mismo, para decirle cómo repetirlo si falta algo."""
    pedido = dict(params) if pedido is None else pedido
    params = dict(params)
    aviso = ""
    if clave == "tarea":
        lugar, prefijo, dicho = _sitio(ctx, params) if de_carpeta else (None, "", "")
        if lugar is None or not tareas_de_carpeta.rige(ctx.config, lugar):
            _exigir_impedimento(ctx, "crear", params, raiz=lugar.raiz if lugar is not None else None)
        if lugar is not None:
            sobran = {k: params.pop(k) for k in ("proyecto", "mundo", "area") if k in params}
            t = _errores(lambda: _nueva_en(ctx, lugar, {**params, "sobre": dicho}, orden=orden, pedido=pedido), "crear")
            t = t.model_copy(update={"quien_la_tiene": t.quien_la_tiene or _quien_si_se_sabe(ctx, t)})
            hecha = crear_en_carpeta(ctx, lugar, prefijo, t)
            if (pedido := str(sobran.get("mundo") or "").strip()) and pedido != hecha.mundo:
                hecha.aviso = "; ".join(x for x in (hecha.aviso, f"su mundo no se escribe: sale de su carpeta ({hecha.mundo or 'ninguno'})") if x)
            return hecha
        aviso = dicho
        if _declarado(ctx) is None:
            raise ErrorDeServicio("esta máquina no declara la carpeta de las tareas ([tipos.tarea])"
                                  + (f", y no va junto a lo suyo: {aviso}" if aviso else
                                     ": di de qué trata (sobre), en un repositorio que declare las suyas"), 422 if aviso else 404)
    t = _tipo(ctx, clave)
    if (en := _alla(ctx, t)):
        hecho = _con_mundo(ctx, TareaConVersion(**_pedir_alla(ctx, en, [clave, "crear", "--params",
                                                                        json.dumps(params, ensure_ascii=False)],
                                                            escribe="")))
        return hecho.model_copy(update={"aviso": aviso or hecho.aviso})
    from telar import mundos

    params = mundos.params_de_tarea(ctx.config, params)
    mod = CONOCIDOS[clave]
    ind = indice(ctx, clave)
    objeto = _errores(lambda: mod.nueva(**params), "crear")
    hecho = _errores(lambda: _con_version(ind.crear(objeto, prefijo=mod.PREFIJO)), "crear")
    subir(ind.carpeta.ruta / f"{hecho.id}.md", f"tareas: {hecho.id} add · {hecho.titulo[:60]}")
    hecho.aviso = aviso
    return _con_mundo(ctx, hecho)


def borrar(ctx, id: str, *, version: str | None = None, clave: str = "tarea") -> Borrada:
    if clave == "tarea" and (lugar := _su_lugar(ctx, id)) is not None:
        ind = tareas_de_carpeta.indice(ctx.config, lugar)
        archivo, (antes, _) = ind.carpeta.archivo(id), _errores(lambda: ind.obtener(id), "borrar")
        _errores(lambda: ind.borrar(id, version=version), "borrar")
        escrito, _ = tareas_de_carpeta.al_indice(lugar, id, antes, None)
        _subir_de_carpeta(ctx, lugar, archivo, f"tareas: {id} rm", escrito)
        return Borrada(id=id, direccion=objetos.direccion_de(clave, id))
    return _borrar_en_la_unica(ctx, id, version=version, clave=clave)


def _borrar_en_la_unica(ctx, id: str, *, version: str | None = None, clave: str = "tarea",
                        mensaje: str = "") -> Borrada:
    """Borrar una de la carpeta única: aquí, o en la máquina que la escribe, con el mismo pedido de siempre (`borrar`)."""
    t = _tipo(ctx, clave)
    if (en := _alla(ctx, t)):
        hecho = Borrada(**_pedir_alla(ctx, en, [clave, "borrar", id, *(["--version", version] if version else [])],
                                      escribe=objetos.direccion_de(clave, id)))
        # la máquina donde viven puede ser de antes de las direcciones
        return hecho.model_copy(update={"direccion": hecho.direccion or objetos.direccion_de(clave, hecho.id)})
    ind = indice(ctx, clave)
    version = version or _errores(lambda: ind.obtener(id), "borrar")[1]
    texto = _errores(lambda: ind.carpeta.texto(id, version), "borrar")
    _errores(lambda: ind.borrar(id, version=version), "borrar")
    subir(Path(ind.carpeta.ruta) / f"{id}.md", mensaje or f"tareas: {id} rm")
    return Borrada(id=id, direccion=objetos.direccion_de(clave, id), contenido=texto)


# ── mudar una tarea ──

_ENLACE_RELATIVO = re.compile(r"(\]\()([^)\s]+)(\))")


def _enlaces_desde(texto: str, de: Path | None, a: Path) -> str:
    """El texto con sus enlaces relativos escritos desde la carpeta `a` en vez de desde `de`, si lo que nombran existe."""
    import os

    if de is None or not texto:
        return texto

    def otro(m):
        ruta, ancla = (m.group(2).split("#", 1) + [""])[:2]
        if not ruta or not tareas_de_carpeta.es_ruta(ruta) or ruta.startswith(("/", "~")):
            return m.group(0)
        destino = (de / ruta).resolve()
        if not destino.exists():
            return m.group(0)
        nueva = Path(os.path.relpath(destino, a.resolve())).as_posix()
        return f"{m.group(1)}{nueva}{'#' + ancla if ancla else ''}{m.group(3)}"

    return _ENLACE_RELATIVO.sub(otro, texto)


def _sobre_en(ctx, sobre: list[str], primera: str, origen, destino) -> tuple[list[str], list[str]]:
    """Lo que dice `sobre`, desde la raíz del repositorio de destino: (lo que queda, las rutas que salen porque no están
    allá). La primera ruta pasa a ser `primera` (la carpeta de destino); lo que no es una ruta queda como está."""
    vieja = tareas_de_carpeta.primera_ruta(sobre)
    quedan, salen = [primera], []
    for x in sobre:
        if x == vieja:
            vieja = None  # solo la primera vez
            continue
        if not tareas_de_carpeta.es_ruta(x):
            quedan.append(x)
            continue
        halladas = ([origen.raiz / x] if (origen.raiz / x).exists() else []) if origen is not None \
            else tareas_de_carpeta.ubicar(ctx.config, x)
        hallada = halladas[0].resolve() if len(halladas) == 1 else None
        if hallada is not None and hallada.is_relative_to(destino.raiz.resolve()):
            quedan.append(hallada.relative_to(destino.raiz.resolve()).as_posix())
        else:
            salen.append(x)
    return list(dict.fromkeys(quedan)), salen


def _con_fila(t: tipo_tarea.Tarea, campos: dict) -> tipo_tarea.Tarea:
    """La tarea con lo que se le dice al mudarla: `cierra_cuando`, y la fila (`quien_la_tiene` y lo suyo). El estado sale de la
    fila, como en `a_archivo`: la de un agente o una persona está activa; la de un tercero, en espera; la de nadie, para algún
    día o esperando a otra."""
    puestos = {k: v for k, v in campos.items() if v}
    if "impedimento" in puestos:
        puestos["impedimento"] = tipo_tarea.el_impedimento(puestos["impedimento"])
    quien = puestos.get("quien_la_tiene", "").lower()
    if quien and quien not in tipo_tarea.QUIENES:
        raise tipo_tarea.ErrorDePedido(f"«{quien}» no dice quién la tiene: {', '.join(tipo_tarea.QUIENES)}")
    espera = puestos.get("espera", "").lstrip("@")
    if tipo_tarea.es_decision(espera) and espera != t.espera:
        raise tipo_tarea.ErrorDePedido("una decisión se plantea sobre la tarea (telar decisiones nueva … --sobre "
                                       f"tarea:{t.id}), no se escribe al mudarla")
    if "clase" in puestos:
        puestos["clase"] = tipo_tarea.la_clase(puestos["clase"])
    if "desde" in puestos:
        puestos["desde"] = tipo_tarea.el_desde(puestos["desde"], t.vence, t.id)
    if t.cerrada_ya:
        if set(puestos) - {"cierra_cuando", "clase"}:
            raise tipo_tarea.ErrorDePedido(f"{t.id} está cerrada: no la tiene nadie")
        return t.model_copy(update=puestos)
    decide = t.estado == "espera" and tipo_tarea.es_decision(t.espera)
    if decide and (espera not in ("", t.espera) or quien not in ("", "persona")):
        raise tipo_tarea.ErrorDePedido(f"{t.id} espera una decisión ({t.espera}): mientras siga abierta, la tiene una persona")
    if quien:
        puestos["quien_la_tiene"] = quien
    if espera:
        puestos |= {"espera": espera, "estado": "espera"}
    elif quien in ("agente", "persona") and not decide:
        puestos |= {"espera": "", "estado": "activa"}
    elif quien == "nadie" and not t.espera.startswith("tarea:"):
        puestos |= {"espera": "", "estado": "algun-dia", "desde": ""}
    if quien and quien != "persona":
        puestos["impedimento"] = ""
    return t.model_copy(update=puestos)


def mover(ctx, id: str, params: dict | None = None, *, version: str | None = None) -> TareaConVersion:
    """Mudar una tarea a otra carpeta de tareas, de este repositorio o de otro (`a`, que se lee como una ruta de `sobre`; y
    `motivo`; los de telar.servicios.exigir.CAMPOS, lo que le falte para el repositorio adonde va, y los de TAMBIEN). Lleva el prefijo del destino: si cambia, tiene un id nuevo y el de antes va a `antes`, por el que se la
    sigue nombrando; si no, conserva el suyo. La que vuelve adonde ya vivió recupera el que tenía ahí. En el origen no queda nada: el archivo se borra y su línea sale del índice;
    git guarda la historia. También una de la carpeta única (`T672`), que se borra aquí o en la máquina que la escribe
    (el `borrar` de siempre); si esa máquina no contesta, la nueva queda y la de allá sigue viva, y `aviso` lo dice. A la
    carpeta única no se muda ninguna.

    Primero se escribe el destino y después se borra el origen: si borrar no se puede (cambió desde que se leyó), se
    deshace lo del destino y no quedan dos. El archivo nuevo se escribe sobre el que tenía: lo que telar no conoce llega igual. En el mismo repositorio, un commit; en dos, uno en cada uno, con el mismo
    mensaje."""
    params = dict(params or {})
    a = str(params.pop("a", "") or "").strip()
    motivo = str(params.pop("motivo", "") or "").strip()
    from telar.servicios import exigir

    campos = {k: " ".join(str(params.pop(k) or "").split()) for k in (*exigir.CAMPOS, *exigir.TAMBIEN) if k in params}
    if params:
        raise ErrorDeServicio(f"mover lleva a, motivo, {', '.join(exigir.CAMPOS)} y {' y '.join(exigir.TAMBIEN)}, no {', '.join(sorted(params))}", 422)
    if not a:
        raise ErrorDeServicio("mover: ¿adónde? params {\"a\": \"<carpeta>\", \"motivo\": \"…\"}", 422)
    t = obtener(ctx, id, "tarea")
    if version and version != t.version:
        raise ErrorDeServicio(f"{t.id} cambió desde que se leyó: reléela y decide", 409, {"version": t.version})
    destino, prefijo, dicho = _sitio(ctx, {"sobre": [a]})
    if destino is None:
        raise ErrorDeServicio(f"mover: «{a}» no es una carpeta de tareas"
                              + (f": {dicho}" if dicho else ": di una carpeta, desde la raíz de telar"), 422)
    if (unica := tareas_de_carpeta._la_unica(ctx.config)) and tareas_de_carpeta.mod_repos.llave(destino.ruta) == unica:
        raise ErrorDeServicio("mover: a la carpeta de las tareas ([tipos.tarea]) no se muda ninguna", 422)
    origen = _su_lugar(ctx, t.id)
    if origen is not None and origen.ruta.resolve() == destino.ruta.resolve():
        raise ErrorDeServicio(f"{t.id} ya vive en {origen.relativa or origen.repo}", 409)
    # lo que se escribe: el archivo como está, no lo que deduce quien lo lee
    alla, ind_o, ind_u, de, texto_o = "", None, None, None, ""
    if origen is not None:
        ind_o = tareas_de_carpeta.indice(ctx.config, origen)
        cruda, version_o = _errores(lambda: ind_o.obtener(t.id), "mover")
        de, desde, viejo_archivo = origen.ruta, f"{origen.relativa or origen.repo} ({origen.repo})", ind_o.carpeta.archivo(t.id)
    else:
        if (alla := _alla(ctx, _tipo(ctx, "tarea"))):
            cruda, version_o = tipo_tarea.Tarea(**t.model_dump(include=set(tipo_tarea.Tarea.model_fields))), t.version
        else:
            ind_u = indice(ctx, "tarea")
            cruda, version_o = _errores(lambda: ind_u.obtener(t.id), "mover")
            de = Path(ind_u.carpeta.ruta)
        desde, viejo_archivo = "la carpeta de las tareas", (Path(ind_u.carpeta.ruta) / f"{t.id}.md" if ind_u else None)
    if (ind_s := ind_o or ind_u) is not None:
        texto_o = _errores(lambda: ind_s.carpeta.texto(t.id, version_o), "mover")
    # entrar a un repositorio es nacer en él: si exige una fila, tiene que traerla. Dentro del mismo, ya estaba
    entra = origen is None or origen.raiz.resolve() != destino.raiz.resolve()
    repetir = {"orden": f"telar objeto {t.direccion} mover", "que": "no se mudó",
               "pedido": {"a": a, **({"motivo": motivo} if motivo else {}), **{k: v for k, v in campos.items() if v}}}
    if campos:
        try:
            cruda = _con_fila(cruda, campos)
        except tipo_tarea.ErrorDePedido as e:
            if entra and tareas_de_carpeta.rige(ctx.config, destino):
                raise exigir.rechazo(ctx, destino, cruda, [], [str(e).rstrip(".")], **repetir) from e
            raise ErrorDeServicio(str(e), 422) from e
    if entra:
        exigir.fila(ctx, destino, cruda, **repetir)
    sigue = bool(tipo_tarea.FORMA_CON_PREFIJO.fullmatch(t.id)) and t.id.rsplit("-", 1)[0] == prefijo
    # la que vuelve adonde ya vivió recupera el id que tenía ahí, si ninguna otra lo tomó: deshacer una mudanza la deja igual
    vuelve = "" if sigue else next((x for x in reversed(cruda.antes) if tipo_tarea.FORMA_CON_PREFIJO.fullmatch(x)
                                    and x.rsplit("-", 1)[0] == prefijo and not tareas_de_carpeta.buscar(ctx.config, x)), "")
    sobre, salen = _sobre_en(ctx, cruda.sobre, dicho[0], origen, destino)
    hacia = f"{destino.relativa or destino.repo} ({destino.repo})"
    puestos = [k for k, v in campos.items() if v]
    texto = (f"de {desde} ({t.id}) a {hacia}" + (f"; con {', '.join(puestos)}" if puestos else "") + (f"; sin {', '.join(salen)} en sobre: no están en {destino.repo}" if salen else "")
             + (f": {motivo}" if motivo else ""))
    movida = tipo_tarea._con(
        cruda, "mover", texto, sobre=sobre, proyecto="", mundo="", area="",
        antes=[x for x in dict.fromkeys(cruda.antes + ([] if sigue else [t.id])) if x != vuelve],
        contexto=_enlaces_desde(cruda.contexto, de, destino.ruta),
        conexiones=[_enlaces_desde(x, de, destino.ruta) for x in cruda.conexiones])
    if not movida.quien_la_tiene and movida.estado not in tipo_tarea.TERMINALES:
        movida = movida.model_copy(update={"quien_la_tiene": _quien_si_se_sabe(ctx, movida)})

    # el destino
    nueva_carpeta = not destino.ruta.is_dir()
    ind_d = tareas_de_carpeta.indice(ctx.config, destino)
    usados = ids(ctx, red=False)
    ind_d.carpeta.ocupado = lambda x: x in usados
    formato, formato_o = ind_d.carpeta.formato, ind_s.carpeta.formato if ind_s is not None else tipo_tarea.ARCHIVO
    hecha, version_d = _errores(lambda: ind_d.crear(movida, prefijo=prefijo, id=t.id if sigue else vuelve,
                                                    texto=(lambda x: formato.sobre_lo_que_era(texto_o, formato_o, x)) if texto_o else None), "mover")
    if nueva_carpeta:
        tareas_de_carpeta.olvidar(ctx.config, destino.raiz)
    escrito_d, aviso = tareas_de_carpeta.al_indice(destino, hecha.id, None, hecha)
    archivo = ind_d.carpeta.archivo(hecha.id)

    def deshacer():
        ind_d.borrar(hecha.id)
        tareas_de_carpeta.al_indice(destino, hecha.id, hecha, None)
        if nueva_carpeta:
            try:
                destino.ruta.rmdir()
            except OSError:
                pass
            tareas_de_carpeta.olvidar(ctx.config, destino.raiz)

    # el origen
    mensaje = f"tareas: {t.id} → {hecha.id} (de {desde} a {hacia})"
    escrito_o = False
    try:
        if ind_o is not None:
            _errores(lambda: ind_o.borrar(t.id, version=version_o), "mover")
            escrito_o, _ = tareas_de_carpeta.al_indice(origen, t.id, cruda, None)
        elif ind_u is not None:
            _errores(lambda: ind_u.borrar(t.id, version=version_o), "mover")
    except ErrorDeServicio:
        deshacer()
        raise
    if alla:
        try:
            texto_o = _borrar_en_la_unica(ctx, t.id, version=version_o, mensaje=mensaje).contenido
            # lo que decía allá llega al borrarla: la nueva, que se escribió con lo que se sabía de ella, se rehace sobre eso
            falta = "" if texto_o else f"{alla} no dijo el texto de su archivo"
            if texto_o:
                try:
                    hecha, version_d = _errores(lambda: ind_d.reescribir(hecha.id, lambda x: formato.sobre_lo_que_era(texto_o, formato_o, x),
                                                                         version=version_d), "mover")
                except ErrorDeServicio as e:
                    falta = str(e)
            if falta:
                aviso = "; ".join(x for x in (aviso, f"si {t.id} tenía algo que telar no conoce, no llegó: está en el git de {alla} ({falta})") if x)
        except ErrorDeServicio as e:
            if e.codigo == 409:
                deshacer()
                raise ErrorDeServicio(f"{t.id} cambió en {alla} desde que se leyó: no se mudó. {e}", 409, e.datos) from e
            if e.codigo != 404:
                aviso = "; ".join(x for x in (aviso, f"{t.id} sigue viva en {alla}, que no la pudo borrar ({e}): bórrala "
                                                     f"cuando conteste (telar objeto tarea:{t.id} borrar)") if x)

    # los commits: uno si es el mismo repositorio, uno en cada uno si no
    from telar.campos import _subir_en

    if origen is not None and origen.raiz.resolve() == destino.raiz.resolve():
        mas = (viejo_archivo, *((origen.leeme,) if escrito_o else ()), *((destino.leeme,) if escrito_d else ()))
        subir(archivo, mensaje, mas=mas, local=not _subir_en(ctx.config, archivo))
    else:
        _subir_de_carpeta(ctx, destino, archivo, mensaje, escrito_d)
        if origen is not None:
            _subir_de_carpeta(ctx, origen, viejo_archivo, mensaje, escrito_o)
        elif viejo_archivo is not None:
            subir(viejo_archivo, mensaje)
    return _de_carpeta(ctx, destino, hecha, version_d, aviso)
