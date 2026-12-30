"""Direcciones y objetos (docs/propuestas/primitivas.md, «Las piezas»).

Un **objeto** es cualquier cosa con dirección, tipo y estado: una tarea, un hilo, un proyecto, un archivo, o lo
que traiga un módulo (un correo, un evento). Su **dirección** tiene una sola forma:

    tipo:id[@máquina]       tarea:T366 · hilo:Telar · proyecto:proyectos/faro · archivo:telar:docs/x.md
                            tarea:c-1a2b3c · encargo:e-1a2b3c4d · permiso:Faro

`@máquina` va solo cuando importa (un hilo o un objeto de un módulo que vive en otra máquina); el `id` es
lo que el tipo entiende, y puede llevar `:` (un archivo es `máquina:ruta`). Lo que en un id rompería la
forma va escapado como en una URL (`%40` por `@`, `%20` por un espacio: `hilo:Faro%40casa`, `hilo:◌%20a%20solas`),
para que `@` no se lea como la máquina y un texto la encuentre entera. Con una forma, un mensaje puede
decir «revisa `tarea:T366`» y cualquiera sabe abrirlo: `telar objeto tarea:T366`, `GET /objetos/tarea:T366`.

Cada tipo sabe **ver** un objeto (lo que es, en campos) y le ofrece **acciones** con sus parámetros. Los de
fábrica son tarea (en uno de sus dos lugares: su archivo, telar.tipos.tarea, o una casilla de un documento,
telar.vinetas), hilo, proyecto (las unidades del perfil), archivo, agente (un residente, con lo que declara su agente.toml),
encargo (un pedido con estado y resultado, telar.encargo), permiso (lo que un hilo espera de la persona, solo
lectura), pregunta (una decisión de la persona que cuelga de una tarea, telar.decisiones: `pregunta:<repo>/<id>`), idea
(de un producto), rutina (lo que se repite, telar.rutinas: `rutina:<repo>/<slug>`), mensaje (uno entre hilos, del registro del bus, solo lectura), comentario (un hilo de
comentarios sobre un archivo, telar.comentarios: `comentario:docs/x.md#h1`), pestana (una pestaña de la página con lo
que se veía en ella: `pestana:tareas?área=Norte&buscar=libros`) y reunion (una del calendario, por su título:
`reunion:Comité`, o la de otro día, `reunion:Comité#2026-12-26`). Un archivo se nombra también por unas líneas suyas
(`archivo:docs/x.md#L12-L18`): lo que la persona marcó en el visor.
Un módulo agrega los suyos en su `modulo.toml`:

    [objetos.correo]
    ver = "correo-ver"            # una orden suya con consulta = true: recibe {"id": …}, da el objeto
    acciones = ["archivar"]       # otras consultas: reciben {"id": …, más los parámetros}
    esperando = "correo-esperan"  # opcional: recibe {}, da los suyos que esperan a la persona (abajo)
    listar = "correos"            # opcional: recibe {"tipo": "correo"}, da todos los suyos (abajo)
    plural = "correos"            # opcional: cómo se llaman juntos en una lista (su fuente en telar buscar)

y su `ver` devuelve un objeto JSON con los campos de `Objeto` que tenga (titulo, estado, resumen, campos,
enlaces, acciones); telar pone la dirección, el tipo y el id.

**La colección.** Un tipo solo, sin id (`tarea:`), es la colección de los suyos: `telar objeto tarea:`, `GET
/objetos/tarea:`. El que sabe listarlos lo hace con `Tipo.listar`, y dice por qué se filtra (`Tipo.filtros`: `--mundo`,
`--proyecto`…); crear uno es una acción de la colección (`Tipo.en_coleccion`: `telar objeto tarea: crear`). De fábrica
listan tarea (las abiertas, de los dos lugares), hilo (los de esta máquina), proyecto, agente y rutina; los demás
dicen que no listan (404) y se abren de a uno, por su dirección. Un módulo lo declara con `listar = "<orden>"`: una
consulta que recibe `{"tipo": …}` (así una orden sirve a varios tipos) y da `{"objetos": [{id, titulo, estado,
resumen, campos, enlaces, acciones, version}], "fallas"?: [texto]}`, cada uno como lo da su `ver`. Cada tipo de un
módulo que lista es además una fuente de `telar buscar` (telar.servicios.buscar, `objeto:<tipo>`), con su `plural` de
nombre.

**Lo que espera a la persona.** Cada tipo sabe además decir cuáles de los suyos esperan una decisión de la persona
(`Tipo.esperando`, una `Espera` por objeto): una decisión (`pregunta:`), el permiso o la pregunta en vivo de un hilo, y
las tareas que quedaron con una propuesta de antes (`avance`). `telar esperas` (telar.servicios.esperas) los junta en una sola lista. Un módulo lo declara con
`esperando = "<orden>"` en su `[objetos.X]`: una consulta que recibe `{}` y da `{"esperas": [{id, clase, desde,
titulo, resumen, enlaces, campos}]}` (docs/propuestas/lo-que-espera-a-la-persona.md).

**Lo que la persona contestó y espera al agente.** Del otro lado: una tarea que la persona contestó (su última
`[respuesta]`, también una instrucción o un prompt) y por la que el agente todavía no pasa (`Tarea.contestadas`,
una `Contestada` por tarea; la regla, `contestada`). `telar esperas` las trae aparte, en `contestadas`.
"""

from __future__ import annotations

import inspect
import logging
import os
import re
import threading
from contextvars import ContextVar
from urllib.parse import unquote

from pydantic import BaseModel, Field

# la forma de una dirección vive aparte, sin pydantic, para quien solo la escribe (el contexto de un gancho)
from telar.direcciones import _DIRECCION, _ESCAPAR, Direccion, _escapar, direccion_de  # noqa: F401
from telar.direcciones import CASILLA_ANTES, es_casilla
from telar.servicios import ErrorDeServicio

#: lo que telar anota cuando quien llama dijo otro `por` que el que fija (docs/contratos.md, «telar contestar»)
log = logging.getLogger("telar.contestar")


def quien_contesta() -> str:
    """Quién contesta una decisión que corre este proceso: el hilo cuyo agente lo corre (`hilo:<X>`, por
    `TELAR_HILO`), o la persona. La página no pregunta esto: contesta la persona (lo dice la API)."""
    hilo = os.environ.get("TELAR_HILO", "").strip()
    return f"hilo:{hilo}" if hilo else "persona"


def fijar_por(params: dict, por: str, donde: str) -> dict:
    """`params` con el `por` que fija telar, pisando el que trajeran: quién contesta no lo dice quien llama. Si traían
    otro, una línea en el registro (`donde`: qué se contestaba)."""
    dicho = params.get("por")
    if dicho not in (None, "") and str(dicho) != por:
        log.warning("%s: los parámetros decían por=%s; contesta %s", donde, dicho, por)
    return {**params, "por": por}


class Accion(BaseModel):
    nombre: str
    descripcion: str = ""
    #: los parámetros que pide, por nombre (los opcionales con su valor por defecto)
    params: dict[str, str] = Field(default_factory=dict)
    #: los valores posibles de un parámetro, para elegir en vez de escribir: [{"valor", "nombre"}]
    opciones: dict[str, list[dict[str, str]]] = Field(default_factory=dict)


class Objeto(BaseModel):
    direccion: str
    tipo: str
    id: str
    titulo: str = ""
    estado: str = ""
    resumen: str = ""
    campos: dict = Field(default_factory=dict)
    #: las direcciones de otros objetos con que se relaciona (su proyecto, su hilo, su origen)
    enlaces: list[str] = Field(default_factory=list)
    acciones: list[Accion] = Field(default_factory=list)
    #: lo que este objeto no tiene y otros de su tipo sí, y por qué: {"historia": "sin historia: es una casilla"}. Se dice
    #: en vez de dejar el campo fuera, que se lee como vacío
    sin: dict[str, str] = Field(default_factory=dict)
    #: la versión que se leyó: una acción con ella no se hace si el objeto cambió
    version: str = ""
    maquina: str = ""
    #: los campos que se cambian donde se ven (telar.campos, docs/propuestas/campos-editables.md): cada uno con su tipo,
    #: sus valores ya resueltos, su `valor` de ahora y, si no se cambia aquí, `solo_lectura` con el porqué. Se cambian
    #: con `cambiar` (`telar objeto <dirección> campo <campo> <valor>`, `POST /objetos/<dirección>/campos/<campo>`)
    editables: dict[str, dict] = Field(default_factory=dict)
    #: lo que se entrega de él (un correo, un texto), para verlo y corregirlo donde se decide: {campos: [{clave, nombre,
    #: valor, largo}], solo_lectura?, url?, nota?} (telar.decisiones.entregable). Lo da el `ver` de un módulo
    entregable: dict = Field(default_factory=dict)


class Cambiado(BaseModel):
    """Lo que quedó al cambiar un campo (`cambiar`): lo escrito, lo de antes (para deshacer), la versión nueva, si
    cambió algo, si volvió a como estaba (deshacer dentro de la ventana: sin commit), si se sube solo y en cuántos
    segundos va el commit (0: ya, o nada que commitear)."""

    direccion: str
    campo: str
    valor: str = ""
    antes: str = ""
    version: str = ""
    cambio: bool = False
    deshecho: bool = False
    #: si telar sube el commit solo (el repositorio de la raíz); si no, queda commiteado y sube con la sincronización
    subir: bool = False
    espera: float = 0
    #: el archivo que se escribió (relativo a la raíz, si está adentro)
    archivo: str = ""
    #: sin ventana de deshacer (la CLI): cómo terminó el commit (commiteado, subido, choque…)
    commit: str = ""
    #: lo último que dijo la orden que corre al cambiarlo (`al_cambiar` de su declaración), si la tiene
    orden: str | None = None
    #: de un campo en capas (telar.capas.estado): qué rige ahora, de dónde sale y su conflicto. `valor` es lo escrito a mano
    capas: dict | None = None


class Objetos(BaseModel):
    """La colección de un tipo (`telar objeto <tipo>:`, `GET /objetos/<tipo>:`), cada uno como lo da `ver` (una tarea, sin
    su contexto, su historia ni sus acciones: se leen al abrirla)."""

    tipo: str
    objetos: list[Objeto] = Field(default_factory=list)
    #: lo que no se pudo leer (un archivo roto, un objeto sin la forma): se dice, no se calla
    fallas: list[str] = Field(default_factory=list)
    #: tareas: cuántas no van en `objetos` porque todavía no toca mostrarlas (su `desde` es un día que no llega). Una de la persona
    #: va con las demás (telar.lista_tareas): aquí se cuentan las de otros
    proximas: int = 0
    #: tareas: con `mias`, cuántas de la persona están en «algún día», que no van en `objetos`
    algun_dia: int = 0
    #: cuántos dejó fuera `limite`, y en las tareas de qué son («4 pospuestas, 8 sin fecha»)
    cortados: int = 0
    cortadas: str = ""


class Hecho(BaseModel):
    direccion: str
    accion: str
    objeto: Objeto | None = None
    resultado: dict = Field(default_factory=dict)


class Opcion(BaseModel):
    """Una opción cerrada de una decisión: lo que se manda al contestarla (`id`: `telar contestar <dirección> <id>`) y
    cómo se llama; `nota`, lo que hará elegirla, en una línea; `cambia`, qué cambia en el mundo si se elige, y si eso
    no se puede deshacer (`irreversible`)."""

    id: str
    texto: str = ""
    nota: str = ""
    cambia: str = ""
    irreversible: bool = False


class Espera(BaseModel):
    """Una decisión: un objeto que espera a la persona, como lo da `Tipo.esperando` (docs/contratos.md, «telar
    esperas --json»). Tiene una sola forma, venga de donde venga: la pregunta (`titulo`, `resumen`), sus `opciones` con la
    `recomendada`, lo que `destraba` y hasta cuándo sirve (`vence`), y de qué trata (`sobre`). Se contesta con un solo
    verbo, `contestar` (telar.objetos.contestar). Es lo justo para mostrarla en cualquier vista: el objeto entero se abre
    por su dirección."""

    direccion: str
    tipo: str
    #: de qué clase de espera es: `permiso`, `pregunta`, `avance:<marca>` (`avance:pregunta`, `avance:cerrar`…),
    #: `decide` (una decisión sobre una tarea), o la que diga el tipo de un módulo
    clase: str
    #: qué le toca a la persona: `decidir` (elegir algo, para que un trabajo siga) o `hacer` (un trabajo que solo ella
    #: puede hacer: una tarea que un agente le dejó preparada, como se escribía antes). Las dos vías que hay
    via: str = "decidir"
    #: desde cuándo espera: fecha y hora de esta máquina (`2026-11-17T09:30:00`), o solo la fecha si no se sabe la hora
    desde: str = ""
    titulo: str = ""
    resumen: str = ""
    #: dónde se ve o se contesta: su hilo, su proyecto (el primero es el principal)
    enlaces: list[str] = Field(default_factory=list)
    maquina: str = ""
    #: lo propio de cada clase: las preguntas con sus opciones, el motivo de un retenido, la prioridad de una tarea
    campos: dict = Field(default_factory=dict)
    #: a qué parte de la vida pertenece, de las que declara `[mundos]` (telar.mundos); "" si no calza en ninguna o no
    #: se declaran. La pone su tipo si la sabe (una tarea, por su área) y si no, quien las junta
    mundo: str = ""
    #: el agente residente del que es (su clave), si es de uno: el de su hilo, el que pregunta o el de la carpeta donde
    #: vive, si declara su mundo (telar.mundos, `Clasificador.agente_de_espera`). Con `[mundos]`, la pone quien las junta
    agente: str = ""
    #: hasta cuándo la persona la dejó para después («ahora no» en Táctica, telar.despues), en la versión que trae: ISO
    #: con zona; "" si no. La pone quien las junta; la página no la muestra en sus vías hasta entonces
    despues: str = ""
    # ── la forma común de una decisión (docs/propuestas/primitivas-revision.md, paso 1) ──
    #: las opciones cerradas, en su orden; [] si se contesta solo con texto, o no se contesta fuera de su lugar
    opciones: list[Opcion] = Field(default_factory=list)
    #: la que recomienda quien pregunta: el `id` de una de `opciones`; "" si no recomienda
    recomendada: str = ""
    #: si se contesta también con texto propio (`telar contestar <dirección> --texto …`)
    libre: bool = False
    #: qué sigue cuando se contesta, en una frase («el agente manda la propuesta», «el módulo cambia la fecha»)
    destraba: str = ""
    #: hasta cuándo sirve contestar: una fecha (`2026-12-20`) o fecha y hora de esta máquina; "" si no vence
    vence: str = ""
    #: de qué trata: la dirección del objeto que se decide (una tarea, un proyecto, un hilo), para que su vista la
    #: encuentre. Si trata de sí misma (el avance de una tarea), su propia dirección. Nunca vacía: la pone quien las junta
    sobre: str = ""
    #: si se contesta con `contestar` fuera de su lugar; False: solo donde vive (el permiso del motor, en la terminal)
    contestable: bool = True


#: el largo del resumen de una espera: lo que cabe en una o dos líneas de una lista
TOPE_RESUMEN = 300


class Contestado(BaseModel):
    """Lo que quedó al contestar una decisión (`telar contestar`, `POST /objetos/<dirección>/contestar`): con qué se
    contestó, lo que pasó en una línea y a quién le llega (quien preguntó, o quien sigue), si se sabe."""

    direccion: str
    opcion: str = ""
    texto: str = ""
    dice: str = ""
    #: la dirección de quien preguntó o sigue (`hilo:Faro`, `agente:gestion`); "" si no se sabe
    a: str = ""
    #: lo que dio la fuente al contestar, tal cual
    resultado: dict = Field(default_factory=dict)


#: lo que declara un agente al principio de su propuesta, como `clave=valor` separados por « · » (los mismos de
#: pagina/src/vistas/dashboard/urgencia.ts, CAMPOS, más `destraba` y `vence`, que lee la forma común)
DECLARABLES = ("pide", "peso", "espera", "dura", "opciones", "artefacto", "destraba", "vence")


def declarado(texto: str) -> tuple[dict[str, str], str]:
    """Lo declarado al principio de una propuesta (`pide=decidir · opciones=a | b* · destraba=… · ¿…?`) y el texto que
    queda: los `clave=valor` de DECLARABLES, hasta el primero que no lo es."""
    partes = (texto or "").strip().split(" · ")
    salida: dict[str, str] = {}
    i = 0
    for i, parte in enumerate(partes):  # noqa: B007 - el índice donde termina lo declarado
        m = re.fullmatch(r"(\w+)=(.*)", parte.strip(), re.DOTALL)
        if not m or m.group(1) not in DECLARABLES:
            break
        salida[m.group(1)] = m.group(2).strip()
    else:
        i = len(partes)
    return salida, " · ".join(partes[i:]).strip()


def opciones_declaradas(valor: str) -> tuple[list[Opcion], str]:
    """`a | b* | c` → las opciones (ids 1, 2, 3: su lugar) y la recomendada (la del `*`)."""
    salida, recomendada = [], ""
    for x in (y.strip() for y in (valor or "").split(" | ")):
        if not x:
            continue
        marcada = x.endswith("*")
        x = x[:-1].strip() if marcada else x
        if x:
            salida.append(Opcion(id=str(len(salida) + 1), texto=x))
            recomendada = salida[-1].id if marcada and not recomendada else recomendada
    return salida, recomendada


def via_de(valor) -> str:
    """La vía de una espera, `decidir` o `hacer`, de como se diga: también las cuatro de antes (aprobar y cerrar son
    decidir; hacer-tu es hacer)."""
    return "hacer" if str(valor or "").strip().lower() in ("hacer", "hacer-tu") else "decidir"


def forma_comun(e: "Espera") -> "Espera":
    """La espera con su forma común completa, venga de donde venga: `sobre` nunca vacío (la suya, si no dice otra), la
    recomendada solo si es una de sus opciones, `vence` como fecha o fecha y hora de esta máquina, y `destraba` en una
    línea. Lo usa quien las junta (telar.servicios.esperas) y `contestar`."""
    e.sobre = e.sobre or e.direccion
    ids = {o.id for o in e.opciones}
    if e.opciones and e.recomendada not in ids:
        e.recomendada = ""
    e.vence = momento(e.vence)
    e.destraba = _corto(e.destraba, 200)
    return e


def _la_opcion(e: "Espera", opcion: str) -> Opcion | None:
    """La opción de una espera por su id o por su texto (sin importar mayúsculas); None si no es ninguna."""
    o = (opcion or "").strip()
    return next((x for x in e.opciones if x.id == o), None) or next(
        (x for x in e.opciones if x.texto.casefold() == o.casefold()), None)


def _pedir_opcion(e: "Espera", opcion: str, texto: str) -> Opcion | None:
    """Revisa lo que se manda contra la espera: una de sus opciones, o texto si lo acepta. 422 si no sirve."""
    if not opcion and not texto.strip():
        cuales = " | ".join(f"{o.id}: {o.texto}" for o in e.opciones)
        raise ErrorDeServicio(f"¿qué le contestas a «{e.direccion}»? " + (f"una opción ({cuales})" if cuales else "")
                              + (" o --texto …" if e.libre else ""), 422)
    if not opcion:
        if not e.libre:
            raise ErrorDeServicio(f"«{e.direccion}» no se contesta con texto: elige una opción", 422)
        return None
    o = _la_opcion(e, opcion)
    if o is None:
        cuales = ", ".join(x.id for x in e.opciones) or "ninguna (contéstala con --texto)"
        raise ErrorDeServicio(f"«{opcion}» no es una opción de «{e.direccion}»: {cuales}", 422)
    return o


#: la nota con que el agente cierra el ciclo de una respuesta: «apliqué: …» (con o sin tilde, en cualquier caja)
_APLIQUE = re.compile(r"^\s*apliqu[eé]\s*:\s*", re.IGNORECASE)


def aplicado(historia) -> str:
    """Lo que hizo el agente con la última respuesta de la persona: el texto de la última nota «apliqué: …» que vino
    después de la última línea [respuesta] de la historia (sin la marca). Vacío si nunca respondió o si el agente
    todavía no dice qué hizo."""
    import unicodedata

    ultima = max((i for i, c in enumerate(historia) if c.tipo == "respuesta"), default=None)
    if ultima is None:
        return ""
    for c in reversed(historia[ultima + 1:]):
        texto = unicodedata.normalize("NFC", c.texto or "")
        if c.tipo == "nota" and _APLIQUE.match(texto):
            return _APLIQUE.sub("", texto, count=1).strip()
    return ""


class Contestada(BaseModel):
    """Una tarea que la persona contestó y que espera al agente (docs/contratos.md, «telar esperas --json»): lo justo para
    una fila. La tarea entera se abre por su dirección."""

    direccion: str
    titulo: str = ""
    #: cuándo contestó (su última `[respuesta]`): fecha y hora de esta máquina, como `Espera.desde`
    cuando: str = ""
    #: lo que contestó: las `[respuesta]` desde la última marca del agente, en orden y juntas con « · » (sin los avisos
    #: de «revisar ya»), en una línea y con tope
    respuesta: str = ""
    #: cuándo se le avisó al agente que la atendiera ya: el último «prompt: …» de esas respuestas («hazte cargo ya» en
    #: «Contestar», «revisar ya» en Táctica); "" si no se le avisó
    encargada: str = ""
    enlaces: list[str] = Field(default_factory=list)
    mundo: str = ""


#: lo que deja el agente en la historia de una tarea al pasar por ella: después de una respuesta, cualquiera de estas
#: dice que ya la vio (la nota «apliqué: …» cierra el ciclo). Lo demás (`edita`, `mover`, `espera`) puede ser de
#: cualquiera: no cuenta para ninguno de los dos lados
MARCAS_DEL_AGENTE = frozenset({"avance", "nota", "cierre", "secuela", "decision", "pasada", "revision"})

#: el aviso al agente para que la atienda ya, al inicio de una respuesta (`prompt:`, componentes/contestar.ts)
_PROMPT = re.compile(r"^\s*prompt\s*:", re.IGNORECASE)
#: el de «revisar ya» (Táctica, componentes/tactica.ts `lineaRevisarYa`): no es algo que la persona contestó
_REVISAR_YA = re.compile(r"^\s*prompt\s*:\s*revisar ya\b", re.IGNORECASE)
#: el largo de lo contestado en una fila
TOPE_RESPUESTA = 200


def _momento_de(c) -> str:
    return momento(f"{c.fecha}T{c.hora}:00" if c.hora else c.fecha)


def contestada(t) -> Contestada | None:
    """La tarea como espera al agente, si la persona la contestó y el agente todavía no pasa por ella: abierta (ni
    cerrada ni en algún día), sin un `avance` pendiente (esa espera a la persona) y con alguna `[respuesta]` después
    de la última marca del agente (MARCAS_DEL_AGENTE). Si no, None."""
    import unicodedata

    from telar.tipos.tarea import TERMINALES

    if t.avance or t.estado in TERMINALES or t.estado == "algun-dia":
        return None
    ultima = max((i for i, c in enumerate(t.historia) if c.tipo in MARCAS_DEL_AGENTE), default=-1)
    suyas = [c for c in t.historia[ultima + 1:] if c.tipo == "respuesta"]
    if not suyas:
        return None
    texto = [unicodedata.normalize("NFC", c.texto or "") for c in suyas]
    avisos = [c for c, x in zip(suyas, texto) if _PROMPT.match(x)]
    # «revisar ya» no es algo que contestó: ni lo que dijo ni cuándo (así, encargarla no la mueve)
    dijo = [(c, x) for c, x in zip(suyas, texto) if not _REVISAR_YA.match(x)]
    return Contestada(direccion=direccion_de("tarea", t.id), titulo=t.titulo, cuando=_momento_de((dijo or [(suyas[-1], "")])[-1][0]),
                      respuesta=_corto(" · ".join(x for _, x in dijo), TOPE_RESPUESTA), encargada=_momento_de(avisos[-1]) if avisos else "",
                      enlaces=[direccion_de("proyecto", t.proyecto)] if t.proyecto else [], mundo=getattr(t, "mundo", "") or "")


def _corto(texto: str, tope: int = TOPE_RESUMEN) -> str:
    """Un texto en una línea y con tope (con «…» si se cortó)."""
    t = " ".join(str(texto or "").split())
    return t if len(t) <= tope else t[:tope - 1].rstrip() + "…"


def momento(texto) -> str:
    """Una fecha o fecha y hora ISO como la lleva una espera: la hora de esta máquina, sin zona y en segundos
    (`2026-11-17T09:30:00`); una fecha sola queda sola (`2026-11-17`). Lo que no se lee, "" ."""
    from datetime import date, datetime

    t = str(texto or "").strip()
    if not t:
        return ""
    try:
        if len(t) == 10:
            return date.fromisoformat(t).isoformat()
        d = datetime.fromisoformat(t.replace("Z", "+00:00"))
    except ValueError:
        return ""
    if d.tzinfo is not None:
        d = d.astimezone().replace(tzinfo=None)
    return d.replace(microsecond=0).isoformat()


def leer(texto: str) -> Direccion:
    """La dirección de un texto entero (`tarea:T366`, `hilo:Telar@telar`). ErrorDeServicio 422 si no lo es."""
    t = texto.strip()
    if t in (Interlocutor.nombre, f"{Interlocutor.nombre}:"):
        return Direccion(Interlocutor.nombre, "")  # el del mundo que rige: la única que vale sin id
    m = re.fullmatch(r"(?P<tipo>[a-z][a-z0-9-]*):(?P<id>.+?)(?:@(?P<maquina>[a-z0-9][\w-]*))?", t)
    if not m or not m.group("id"):
        raise ErrorDeServicio(f"«{texto}» no es una dirección: se escribe tipo:id, como tarea:T366", 422)
    return Direccion(m.group("tipo"), unquote(m.group("id")), m.group("maquina") or "")


def buscar(ctx, texto: str) -> list[Direccion]:
    """Las direcciones de tipos conocidos que aparecen en un texto, en orden y sin repetir."""
    conocidos = {*tipos(ctx), CASILLA_ANTES}
    vistas, salida = set(), []
    for m in _DIRECCION.finditer(texto):
        d = Direccion(m.group("tipo"), unquote(m.group("id")), m.group("maquina") or "")
        if d.tipo in conocidos and str(d) not in vistas:
            vistas.add(str(d))
            salida.append(d)
    return salida


# ── los tipos ───────────────────────────────────────────────────────────────────────

class Tipo:
    nombre = ""
    descripcion = ""

    def ver(self, ctx, d: Direccion) -> Objeto:
        raise NotImplementedError

    def hacer(self, ctx, d: Direccion, accion: str, params: dict, version: str = "") -> Hecho:
        raise ErrorDeServicio(f"«{d.tipo}» no tiene acciones", 404)

    def esperando(self, ctx) -> list[Espera]:
        """Los objetos de este tipo que esperan una decisión de la persona; [] si el tipo no tiene de esos. Si no se
        pueden leer, levanta (ErrorDeServicio): quien junta las de todos los tipos lo anota y sigue con los demás."""
        return []

    def contestar(self, ctx, d: Direccion, opcion: str = "", texto: str = "", version: str = "",
                  extra: dict | None = None) -> Contestado:
        """Contesta la decisión que es ese objeto: con una de sus opciones (su id o su texto) o con texto propio, sobre
        la versión que se leyó (si cambió, 409). `extra`: lo propio de una fuente (las respuestas de una pregunta en vivo
        con varias preguntas) y `por`, quién contesta (`persona`, o `hilo:<X>` si lo corre un agente). El tipo que no
        tiene decisiones lo dice (404)."""
        raise ErrorDeServicio(f"«{d}» no es una decisión: no se contesta (telar esperas dice cuáles hay)", 404)

    @property
    def lista(self) -> bool:
        """Si sabe listar los suyos (`listar`)."""
        return type(self).listar is not Tipo.listar

    #: por qué se puede filtrar su lista: los nombres de los parámetros de `listar` (objetos.listar rechaza los demás)
    filtros: tuple[str, ...] = ()

    def listar(self, ctx, **filtros) -> Objetos:
        """Todos los suyos, cada uno como lo da `ver`. El que no sabe, lo dice (404): los suyos se abren de a uno."""
        raise ErrorDeServicio(f"«{self.nombre}» no lista los suyos: se abren de a uno, por su dirección "
                              f"({self.nombre}:<id>)", 404)

    def en_coleccion(self, ctx, accion: str, params: dict) -> Hecho:
        """Una acción sobre la colección y no sobre uno (`crear`). El tipo que no tiene, lo dice (404)."""
        raise ErrorDeServicio(f"«{self.nombre}:» no tiene la acción «{accion}»: es la colección, y una acción va con la "
                              f"dirección de uno ({self.nombre}:<id>)", 404)

    def cambiar(self, ctx, d: Direccion, campo: str, valor, version: str = "", *, diferido: bool = True) -> Cambiado:
        """Cambia uno de sus `editables` (telar.campos). El tipo que no tiene, lo dice (404)."""
        raise ErrorDeServicio(f"«{d.tipo}» no tiene campos que se cambien", 404)

    def cortar(self, objetos: list["Objeto"], limite: int) -> tuple[list["Objeto"], str]:
        """Los primeros `limite` de su lista, y de qué son los que no caben, si el tipo sabe decirlo."""
        return objetos[:limite], ""

    def resolver_conflicto(self, ctx, d: Direccion, campo: str, hacer: str, mano: str, capa: str, version: str = "", *,
                           diferido: bool = True) -> "Cambiado":
        """Resuelve el conflicto de uno de sus campos en capas (telar.capas). El tipo que no tiene, lo dice (404)."""
        raise ErrorDeServicio(f"«{d.tipo}» no tiene campos en capas", 404)

    def entregable(self, ctx, d: Direccion):
        """Lo que se entrega de él, para verlo y corregirlo en la ventana de la decisión que lo lleva de material
        (telar.decisiones.entregable.Entregable). None si es solo algo que se abre."""
        return None

    def editar(self, ctx, d: Direccion, campos: dict, version: str, por: str):
        """Guarda lo que la persona corrigió de su entregable, sobre la versión que abrió (409 si cambió), y da la dirección y
        la versión de ahora (entregable.Editado). El que no sabe, lo dice (403)."""
        raise ErrorDeServicio(f"«{d}» no se edita desde aquí", 403)


def _params_de(fn) -> dict[str, str]:
    """Los parámetros de una acción del tipo tarea, sin el objeto ni lo que pone telar: nombre → "" o su defecto."""
    salida = {}
    for i, (nombre, p) in enumerate(inspect.signature(fn).parameters.items()):
        # los que van solo por su nombre (`*, reloj`, `es_agente`) los pone telar, no quien pide la acción
        if i == 0 or p.kind in (p.VAR_KEYWORD, p.VAR_POSITIONAL, p.KEYWORD_ONLY):
            continue
        # el valor por defecto tal cual (sin las comillas de repr): la página lo pone en el campo
        salida[nombre] = "" if p.default in (p.empty, None) else str(p.default)
    return salida


class _Casilla:
    """El otro lugar de una tarea: una casilla de un documento («- [ ] …», la sección `pendientes` del perfil).
    `tarea:c-1a2b3c` es la que tiene ese id (telar.vinetas se lo pone la primera vez que la escribe) y no cambia con el
    documento; `tarea:faro:2` la nombra por su lugar (su `ref`), que sirve para el minuto siguiente. Lo que se le hace
    no toca nada fuera del documento.

    No es un tipo: es cómo `Tarea` ve y cambia las que viven ahí. Lo que una casilla no guarda lo dice (`SIN`, en el
    campo `sin` del objeto), y lo que no se le puede hacer, también (`no_hace`)."""

    #: lo que una casilla no tiene y una tarea con su archivo sí, como lo dice el objeto
    SIN = {"historia": "sin historia: es una casilla", "contexto": "sin contexto: es una casilla",
           "conexiones": "sin conexiones: es una casilla", "avance": "sin propuesta de un agente: es una casilla"}
    #: acción que necesita algo que la casilla no tiene → qué
    PIDE = {"anotar": "historia", "secuela": "historia", "conectar": "conexiones", "proponer": "avance",
            "responder": "avance", "contestar": "avance", "pasar": "contexto", "revisar": "historia"}
    #: cómo se llamaban sus acciones cuando era un tipo aparte, y el parámetro que cambió de nombre
    ANTES = {"hecho": "completar", "responsable": "asignar"}

    def _fila(self, ctx, d: Direccion):
        from telar.ordenes import _comun, pendiente
        from telar.servicios import tipos as servicio

        if d.maquina:
            from telar import bus as mod_bus

            if d.maquina != mod_bus.maquina(ctx.config):
                raise ErrorDeServicio(f"una casilla se abre en la máquina de su documento: aquí no es {d.maquina}", 404)
        tel = _comun.tejer(ctx)
        # dos documentos con el mismo id son un 409, no la primera que aparezca
        fila = pendiente._buscar(ctx, tel, str(d._replace(maquina="")))
        if fila is None:
            raise ErrorDeServicio(f"no hay ninguna casilla «{d.id}» en los documentos (`telar objeto tarea: --lugar casilla` "
                                  "las lista con su dirección)", 404)
        from telar.ordenes.pendientes import con_formato, con_mundo

        return tel, con_mundo(ctx.config, con_formato([fila], servicio.ids(ctx, red=False)))[0]

    @staticmethod
    def _version(fila: dict) -> str:
        import hashlib

        huella = "\0".join([fila["texto"], str(fila["hecho"]), str(fila["en_curso"]), fila.get("dueno", "")])
        return hashlib.sha1(huella.encode()).hexdigest()[:12]

    def objeto(self, tel, fila: dict, *, entero: bool = True, config=None) -> Objeto:
        """La casilla de una fila (telar.ordenes.pendientes.juntar), con los nombres de campo de toda tarea. `entero`:
        además en qué línea está y sus acciones (leer su documento de nuevo, que en una lista no se hace). `config`: para
        saber si en la carpeta de su documento las tareas van en archivos, y ofrecer pasarla a uno (`a_archivo`)."""
        from telar import vinetas
        from telar.ordenes import _comun
        from telar.ordenes.pendiente import id_casilla, lugar_casilla

        ident = id_casilla(fila)
        unidad = tel.unidades.get(fila.get("ruta", ""))
        documento, linea = _comun.ruta_relativa(unidad[1], tel.raiz) if unidad is not None else "", 0
        if unidad is not None and entero:
            try:
                linea = vinetas.linea(unidad[1], fila["texto"], id=ident, **lugar_casilla(fila))
            except (vinetas.ErrorDeVineta, OSError):
                linea = 0  # el documento cambió, o un mismo id dos veces: no se adivina
        # `por_lugar`: no tiene id, y su dirección es su lugar en el documento (sirve para el minuto siguiente)
        campos = {k: v for k, v in (("lugar", "casilla"), ("proyecto", fila.get("ruta", "")),
                                    ("documento", documento), ("linea", linea),
                                    ("en_curso", fila["en_curso"]), ("vence", (fila.get("cuando") or "")[:10]),
                                    ("dueno", fila.get("dueno", "")), ("dueno_de", fila.get("dueno_de", "")),
                                    ("mundo", fila.get("mundo", "")),
                                    ("fuera_de_formato", fila.get("fuera_de_formato", "")), ("ref", fila["ref"]),
                                    ("por_lugar", not ident)) if v not in ("", 0, None, False)}
        enlaces = ([direccion_de("proyecto", fila["ruta"])] if fila.get("ruta") else []) \
            + ([direccion_de("hilo", fila["hilo"])] if fila.get("hilo") else [])
        acciones = [] if fila["hecho"] or not entero else [
            Accion(nombre="completar", descripcion="marcarla hecha en su documento ([ ] → [x])"),
            Accion(nombre="asignar", descripcion="quién la hace (@owner); vacío, nadie en particular", params={"persona": ""}),
        ]
        copia = str(fila.get("fuera_de_formato") or "").startswith("copia")
        if acciones and copia:
            acciones.append(Accion(nombre="unir", params={"con": ""},
                                   descripcion="copia una tarea: lo que dice va a la historia de esa, y la casilla sale (o "
                                               "queda una línea que la nombra)"))
        if entero and config is not None and unidad is not None and not copia:
            from pathlib import Path

            from telar import casilla_a_archivo, tareas_de_carpeta

            if tareas_de_carpeta.lugar_de(config, Path(unidad[1]).parent)[0] is not None:
                acciones.append(Accion(nombre="a_archivo", params=dict(casilla_a_archivo.PARAMETROS),
                                       descripcion="pasarla a su archivo, junto a lo suyo: con historia, y con quién la tiene"))
        direccion = fila["direccion"] or direccion_de("tarea", fila["ref"])
        return Objeto(direccion=direccion, tipo="tarea", id=leer(direccion).id, titulo=fila["texto"],
                      estado="hecha" if fila["hecho"] else "activa", campos=campos, enlaces=enlaces, acciones=acciones,
                      version=self._version(fila), sin=dict(self.SIN))

    def ver(self, ctx, d: Direccion) -> Objeto:
        return self.objeto(*self._fila(ctx, d), config=ctx.config)

    def no_hace(self, accion: str) -> ErrorDeServicio:
        """Por qué una casilla no tiene esa acción: porque le falta lo que la acción escribe, o porque no existe."""
        from telar.tipos import tarea as tipo

        if accion in self.PIDE:
            return ErrorDeServicio(f"«{accion}» no se puede aquí: {self.SIN[self.PIDE[accion]]}", 409)
        if accion in (*tipo.ACCIONES, "unir", "al_backlog", "borrar", "ficha", "mover"):
            return ErrorDeServicio(f"«{accion}» no se puede aquí: es una casilla, y lo que no es completar ni asignar se "
                                   "cambia en su documento", 409)
        return ErrorDeServicio(f"una casilla no tiene la acción «{accion}»: completar, asignar, a_archivo o unir", 404)

    def hacer(self, ctx, d: Direccion, accion: str, params: dict, version: str = "") -> Hecho:
        """`completar` o `asignar`, en su documento, o `a_archivo`, que la saca de él (telar.casilla_a_archivo); `unir`, la
        que copia una tarea, a esa tarea (telar.casilla_copia).
        `esperado`, además: el texto que se vio; si la casilla ya no dice eso, 409 (la página lo manda con una que no tiene
        id, que pudo cambiar de lugar)."""
        from telar.ordenes import pendiente

        que = self.ANTES.get(accion, accion)
        if que == "a_archivo":
            return self._a_archivo(ctx, d, dict(params), version)
        if que == "unir":
            return self._unir(ctx, d, dict(params), version)
        if que not in ("completar", "asignar"):
            raise self.no_hace(accion)
        params = dict(params)
        esperado = str(params.pop("esperado", "") or "")
        persona = params.pop("persona", params.pop("nombre", None)) if que == "asignar" else None
        if que == "asignar" and persona is None:
            raise ErrorDeServicio("asignar: ¿a quién? params {\"persona\": …} (vacío, a nadie en particular)", 422)
        if str(params.pop("nota", "") or "").strip():
            raise ErrorDeServicio(f"la nota no queda en ninguna parte ({self.SIN['historia']}): complétala sin nota", 409)
        if params:
            raise ErrorDeServicio(f"«{accion}» de una casilla no lleva {', '.join(sorted(params))}", 422)
        tel, fila = self._fila(ctx, d)
        if version and version != self._version(fila):
            raise ErrorDeServicio(f"«{d}» cambió desde que se leyó: vuelve a mirarla", 409)
        if fila["hecho"]:
            raise ErrorDeServicio(f"«{d}» ya está hecha", 409)
        if que == "completar":
            from telar import casilla_copia

            casilla_copia.antes_de_completar(ctx, fila)
        datos, _ = pendiente.en_su_documento(ctx, fila["ref"], hecho=que == "completar", esperado=esperado, fila=fila,
                                             **({"responsable": str(persona or "")} if que == "asignar" else {}))
        # después de escribirla tiene id: se la vuelve a leer por él (el lugar pudo cambiar de dueño)
        try:
            objeto = self.ver(ctx, leer(datos["direccion"]) if datos.get("direccion") else d)
        except ErrorDeServicio:
            objeto = None
        return Hecho(direccion=str(d), accion=accion, objeto=objeto, resultado=datos)

    def _a_archivo(self, ctx, d: Direccion, params: dict, version: str) -> Hecho:
        """El objeto que da es la tarea nueva, con su dirección: la casilla ya no está."""
        from telar import casilla_a_archivo

        esperado = str(params.pop("esperado", "") or "").strip()
        tel, fila = self._fila(ctx, d)
        if (version and version != self._version(fila)) or (esperado and esperado != fila["texto"]):
            raise ErrorDeServicio(f"«{d}» cambió desde que se leyó: vuelve a mirarla", 409)
        from telar import casilla_copia

        casilla_copia.no_a_archivo(ctx, fila)
        datos = casilla_a_archivo.convertir(ctx, tel, fila, params)
        return Hecho(direccion=str(d), accion="a_archivo", objeto=ver(ctx, datos["direccion"]), resultado=datos)

    def _unir(self, ctx, d: Direccion, params: dict, version: str) -> Hecho:
        """El objeto que da es la tarea a la que se unió: la casilla ya no está."""
        from telar import casilla_copia

        tel, fila = self._fila(ctx, d)
        if version and version != self._version(fila):
            raise ErrorDeServicio(f"«{d}» cambió desde que se leyó: vuelve a mirarla", 409)
        datos = casilla_copia.unir(ctx, tel, fila, params)
        Tarea._reciente = {}
        return Hecho(direccion=str(d), accion="unir", objeto=ver(ctx, datos["direccion"]), resultado=datos)


class Tarea(Tipo):
    """Una tarea, en uno de sus dos lugares: su archivo (`tarea:T84`, telar.tipos.tarea) o una casilla de un documento
    (`tarea:c-1a2b3c`, `_Casilla`). Son un solo tipo: los mismos campos, el mismo verbo para lo mismo y una sola lista.
    Lo que un lugar no tiene lo dice (`Objeto.sin`)."""

    nombre = "tarea"
    descripcion = "una tarea, en su archivo o en una casilla de un documento: sus campos, su historia y sus acciones"
    filtros = ("lugar", "todas", "mundos", "proyecto", "area", "dueno", "vence_hasta", "hilo", "fuera_de_formato",
               "sin_marca", "enteras", "impedimento", "inferidas", "mias", "proximas", "algun_dia", "quien", "sin_revisar")
    casilla = _Casilla()

    def _objeto(self, t, con_productos: list | None = None, *, entero: bool = True, acciones: bool = True,
                mover: bool = False) -> Objeto:
        """La tarea de un archivo. `entero`: además el contexto, la historia y sus acciones (en la lista no van: son lo
        más de lo que pesa cada una, y se leen al abrirla). `acciones=False`: entera, sin sus acciones, que son las
        mismas en todas (la lista con `enteras`). `mover`: si esta máquina tiene carpetas de tareas adonde mudarla."""
        from telar.tipos import tarea as tipo

        # `area`, la forma de antes de su mundo, no es un campo: `mundo` ya la trae traducida
        fuera = ("id", "direccion", "titulo", "estado", "version", "area", *(() if entero else ("historia", "duplicadas", "contexto")))
        campos = {"lugar": "archivo", **{k: v for k, v in t.model_dump(mode="json").items()
                                         # un 0 se dice: es la prioridad P0 (y `0 in (False,)` da cierto)
                                         if k not in fuera and v is not False and v not in ("", [], None)
                                         # la clase de siempre no se dice, como en su archivo
                                         and (k, v) != ("clase", tipo.CLASES[0])}}
        enlaces = [direccion_de("proyecto", t.proyecto)] if t.proyecto else []
        suyas = []
        if entero and acciones:
            suyas = [Accion(nombre=n, descripcion=(fn.__doc__ or "").strip().split("\n")[0], params=_params_de(fn))
                     for n, fn in tipo.ACCIONES.items()]
            if t.estado not in tipo.TERMINALES:
                suyas.append(Accion(nombre="unir", params={"con": ""},
                                    descripcion="es la misma que otra: se le une (su texto pasa a esa, y esta se descarta)"))
            if mover:
                from telar.servicios.exigir import CAMPOS, TAMBIEN

                suyas.append(Accion(nombre="mover", params={"a": "", "motivo": "", **dict.fromkeys((*CAMPOS, *TAMBIEN), "")},
                                    descripcion="mudarla a otra carpeta de tareas (a: la carpeta): lleva el prefijo de allá, y "
                                                "su id de antes la sigue nombrando"))
        if suyas and con_productos and t.estado not in tipo.TERMINALES:
            # una tarea que en realidad es una idea de un producto (telar.productos)
            suyas.append(Accion(nombre="al_backlog", params={"producto": ""}, opciones={"producto": con_productos},
                                   descripcion="llevarla al backlog de un producto: nace una idea con su texto y la tarea se descarta"))
        return Objeto(direccion=direccion_de("tarea", t.id), tipo="tarea", id=t.id, titulo=t.titulo, estado=t.estado,
                      resumen=" ".join(t.contexto.split())[:400], campos=campos, enlaces=enlaces,
                      acciones=suyas, version=getattr(t, "version", ""))

    def ver(self, ctx, d):
        from telar.servicios import tipos as servicio

        if es_casilla(d):
            return self.casilla.ver(ctx, d)
        return self._entera(ctx, servicio.obtener(ctx, d.id, "tarea"))

    def _entera(self, ctx, t) -> Objeto:
        from telar import tareas_de_carpeta

        from telar.servicios import tipos as servicio

        servicio.con_mia(ctx, t)
        return self._objeto(t, _hay_productos(ctx), mover=bool(tareas_de_carpeta.declaraciones(ctx.config)[0]))

    def hacer(self, ctx, d, accion, params, version=""):
        from telar.servicios import tipos as servicio

        # el id de otra fuente (`proveedor`) puede tener la forma que sea, también la de una casilla: es de ella
        if es_casilla(d) and not (accion == "ficha" and params.get("proveedor")):
            return self.casilla.hacer(ctx, d, accion, params, version)
        if accion == "borrar":
            # no va en la lista de acciones (la página dibuja un botón por cada una): se pide por su nombre
            hecho = servicio.borrar(ctx, d.id, version=version or None, clave="tarea")
            Tarea._reciente = {}
            return Hecho(direccion=str(d), accion=accion, resultado=hecho.model_dump(mode="json"))
        if accion == "ficha":
            return self._ficha(ctx, d, dict(params), version)
        if accion == "mover":
            t = servicio.mover(ctx, d.id, dict(params), version=version or None)
            Tarea._reciente = {}
            return Hecho(direccion=str(d), accion=accion, objeto=self._entera(ctx, t),
                         resultado={"id": t.id, "direccion": t.direccion, "aviso": t.aviso,
                                    "texto": f"{d.id} es ahora {t.direccion}" if t.id != d.id else f"{d.id} se mudó"})
        if accion == "al_backlog":
            from telar import productos

            try:
                i = productos.desde_tarea(ctx, d.id, str(params.get("producto") or ""))
            except productos.ErrorDeProductos as e:
                raise ErrorDeServicio(str(e), e.codigo) from e
            return Hecho(direccion=str(d), accion=accion, objeto=self._objeto(servicio.obtener(ctx, d.id, "tarea")),
                         resultado={"idea": i["direccion"], "texto": f"{d.id} es ahora {i['direccion']}"})
        t = servicio.aplicar(ctx, d.id, accion, params, version=version or None, clave="tarea")
        # lo que la bandeja leyó de otra máquina ya no es: la próxima lectura va a buscarlo (quien contestó relee al tiro)
        Tarea._reciente = {}
        return Hecho(direccion=str(d), accion=accion, objeto=self._entera(ctx, t))

    def _ficha(self, ctx, d, params: dict, version: str) -> Hecho:
        """La ficha que arma el proveedor de la tarea (telar.servicios.tareas: una página con acciones) y, con `accion`
        (su número) o `rol`, correr una de ellas. `proveedor`, si no es `tareas`: una fuente con `detalle` propio."""
        from telar.servicios import tareas as servicio

        proveedor = str(params.pop("proveedor", "") or "tareas")
        if set(params) - {"accion", "rol", "texto", "hilo", "conexiones"}:
            raise ErrorDeServicio("ficha lleva proveedor y, para correr una de sus acciones, accion o rol, y texto, hilo "
                                  "y conexiones", 422)
        if params.get("accion") is None and not params.get("rol"):
            if params:
                raise ErrorDeServicio("ficha: ¿cuál acción? su número (accion) o su rol", 422)
            pagina = servicio.ficha(ctx, d.id, proveedor)
            return Hecho(direccion=str(d), accion="ficha", resultado=pagina.model_dump(mode="json", exclude_unset=True))
        n, conexiones = params.get("accion"), params.get("conexiones")
        if n is not None and (isinstance(n, bool) or not str(n).isdigit()):
            raise ErrorDeServicio(f"ficha: accion es el número de una de sus acciones (desde 0), no «{n}»", 422)
        if conexiones is not None and not isinstance(conexiones, list):
            raise ErrorDeServicio("ficha: conexiones es una lista", 422)
        r = servicio.accion(ctx, d.id, proveedor, n=int(n) if n is not None else None, rol=str(params.get("rol") or ""),
                            texto=str(params.get("texto") or ""), version=version or None,
                            hilo=str(params.get("hilo") or ""), conexiones=conexiones)
        Tarea._reciente = {}
        return Hecho(direccion=str(d), accion="ficha", resultado=r.model_dump(mode="json"))

    def en_coleccion(self, ctx, accion, params):
        """`crear`: una tarea nueva, con su archivo (`titulo`, y lo que acepta telar.tipos.tarea.nueva). El número lo da
        la máquina que las escribe. Una casilla se escribe en su documento."""
        from telar.servicios import tipos as servicio

        if accion != "crear":
            return super().en_coleccion(ctx, accion, params)
        t = servicio.crear(ctx, params, clave="tarea")
        Tarea._reciente = {}
        return Hecho(direccion=t.direccion, accion=accion, objeto=self._objeto(t, _hay_productos(ctx)))

    def listar(self, ctx, *, lugar: str = "", todas: bool = False, mundos: tuple[str, ...] = (), proyecto: str = "",
               area: str = "", dueno: str | None = None, vence_hasta: str = "", hilo: str = "",
               fuera_de_formato: bool = False, sin_marca: bool = False, enteras: bool = False, impedimento: str = "",
               inferidas: bool = False, mias: bool = False, proximas: bool = False, algun_dia: bool = False,
               quien: str = "", sin_revisar: str = ""):
        """Las abiertas de los dos lugares juntas, en el orden de la lista de la persona (telar.lista_tareas): sus urgentes, que un `limite`
        no deja fuera, las vencidas, las de hoy y las demás por prioridad (`todas`: también las cerradas). Cada una sin su contexto, su historia ni sus acciones; con `enteras`, con los mismos campos que al abrirla (`ver`),
        y solo sin sus acciones: una casilla sale igual, porque no guarda ni contexto ni historia (`sin` lo dice).
        El lugar que no se pudo leer va en `fallas` y el otro sale
        igual; si se pidió solo ese (`lugar`), es el error.

        `area` es el filtro de antes: se traduce a su mundo (telar.mundos.filtro_de_antes).

        `impedimento`: las que tiene que hacer la persona, por lo que se lo impide a un agente (telar.tipos.tarea,
        IMPEDIMENTOS; `*`, cualquiera). Con `todas`, también las que ya hizo: de ahí sale qué automatizar. Solo las de
        archivo: una casilla no lo guarda.

        `inferidas`: las que se cerraron sin una fuente directa (su [cierre] empieza por «inferida:»), para comprobarlas y
        reabrir la que no era. Son cerradas, sin pedir `todas`, y de archivo: una casilla no guarda cómo se cerró.

        `mias`: las de la persona de la instalación, lo que la página llama «mías» (telar.mias): con un impedimento que le toca,
        o esperando una decisión suya. Son de archivo: una casilla no lo es nunca. Las suyas de «algún día» se cuentan
        (`Objetos.algun_dia`); `algun_dia`: solo las que están ahí, de quien sean.

        La que tiene un `desde` que no llega va, si es de la persona: posponer cambia el día y no la saca de la lista. Las de otros no van,
        y `Objetos.proximas` dice cuántas son. `proximas`: solo las que esperan su día, todas. Con `todas` van con las demás. Una
        casilla no lo guarda.

        `quien`: las abiertas que puede mover hoy un agente, una persona, un tercero o nadie. `sin_revisar`: las abiertas sin una revisión
        (la acción `revisar`) hoy (`hoy`) o en las últimas horas (`24h`), también las que esperan su día. Las dos son de archivo.

        `hilo`: las de su carpeta (las casillas de su documento, y las de archivo con ese `proyecto`). `fuera_de_formato` y
        `sin_marca` son de las casillas (telar.ordenes.pendientes): con ellos, solo esas. Con `lugar="archivo"`,
        `fuera_de_formato` da las de archivo que dicen quién las tiene y no calzan con lo demás que dicen
        (telar.tipos.validar)."""
        if lugar not in ("", "archivo", "casilla"):
            raise ErrorDeServicio(f"lugar «{lugar}»: es archivo o casilla", 422)
        if sin_marca and lugar == "archivo":
            raise ErrorDeServicio("sin marca es de las casillas: una tarea con su archivo dice su dueño en un campo", 422)
        if (fuera_de_formato or sin_marca) and not lugar:
            lugar = "casilla"
        if impedimento:
            if lugar == "casilla":
                raise ErrorDeServicio("el impedimento es de una tarea con su archivo: una casilla no lo guarda", 422)
            lugar = "archivo"
        if inferidas:
            if lugar == "casilla":
                raise ErrorDeServicio("un cierre inferido es de una tarea con su archivo: una casilla no guarda cómo se cerró", 422)
            lugar = "archivo"
        if mias or algun_dia:
            if lugar == "casilla" and mias:
                raise ErrorDeServicio("una casilla no es de «mías»: no guarda un impedimento ni espera una decisión", 422)
            lugar = "archivo"
        if quien or sin_revisar:
            if lugar == "casilla":
                raise ErrorDeServicio("quién la tiene y cuándo se revisó son de una tarea con su archivo: una casilla no los guarda", 422)
            lugar = "archivo"
        from telar import mundos as mod_mundos

        mundos = mod_mundos.filtro_de_antes(ctx.config, area, mundos)
        comun = dict(todas=todas, mundos=mundos, proyecto=proyecto, dueno=dueno, vence_hasta=vence_hasta)
        leidas, fallas = [], []
        lugares = {"archivo": lambda: self._de_archivo(ctx, hilo=hilo, enteras=enteras, impedimento=impedimento, inferidas=inferidas, mias=mias,
                                                       quien=quien, sin_revisar=sin_revisar,
                                                       fuera_de_formato=fuera_de_formato, **comun),
                   "casilla": lambda: self._casillas(ctx, hilo=hilo, fuera_de_formato=fuera_de_formato,
                                                     sin_marca=sin_marca, **comun)}
        for nombre, leerlas in lugares.items():
            if lugar not in ("", nombre):
                continue
            if nombre == "archivo" and not lugar and not _con_archivo(ctx):
                continue  # esta máquina no dice dónde viven ([tipos.tarea]): no tiene, que no es una falla
            try:
                r, f = leerlas()
            except ErrorDeServicio as e:
                # lo que se pidió mal (un mundo o un hilo que no existe) es un error; lo que no se pudo leer, una falla
                if lugar or e.codigo != 502:
                    raise
                fallas.append(f"{nombre}: {e}")
                continue
            leidas += r
            fallas += f
        from datetime import date

        from telar import lista_tareas
        from telar.tipos.tarea import es_despues

        hoy = date.today()
        filas = lista_tareas.ordenar([self._en_lista(o) for o in leidas], hoy)

        def espera(f: dict) -> bool:
            return es_despues(f["aparece"], hoy)

        if algun_dia:
            return Objetos(tipo=self.nombre, objetos=[f["objeto"] for f in filas if f["algun_dia"]], fallas=fallas)
        if proximas:
            return Objetos(tipo=self.nombre, objetos=[f["objeto"] for f in sorted(filter(espera, filas), key=lambda f: f["aparece"])], fallas=fallas)
        aparte = [f for f in filas if mias and f["algun_dia"]]
        tocan = [f for f in filas if f not in aparte and (todas or sin_revisar or lista_tareas.es_suya(f) or not espera(f))]
        return Objetos(tipo=self.nombre, objetos=[f["objeto"] for f in tocan], fallas=fallas, algun_dia=len(aparte),
                       proximas=len(filas) - len(tocan) - len(aparte))

    @staticmethod
    def _en_lista(o: Objeto) -> dict:
        """El objeto como una fila de telar.lista_tareas, consigo mismo en `objeto`."""
        from telar.tipos.tarea import es_decision

        c = o.campos
        return {"objeto": o, "mia": c.get("mia"), "sera_mia": c.get("sera_mia"), "prioridad": c.get("prioridad"), "cuando": c.get("vence"),
                "aparece": str(c.get("desde") or ""), "algun_dia": o.estado == "algun-dia", "fuera_de_formato": c.get("fuera_de_formato"),
                "decision": o.estado == "espera" and es_decision(str(c.get("espera") or ""))}

    def cortar(self, objetos: list[Objeto], limite: int) -> tuple[list[Objeto], str]:
        from datetime import date

        from telar import lista_tareas

        vistas, resto = lista_tareas.cortar([self._en_lista(o) for o in objetos], limite, date.today())
        return [f["objeto"] for f in vistas], lista_tareas.dice(resto, date.today())

    def _de_archivo(self, ctx, *, hilo: str, proyecto: str, enteras: bool = False, fuera_de_formato: bool = False,
                    **filtros) -> tuple[list[Objeto], list[str]]:
        from telar.servicios import tipos as servicio

        if hilo:
            carpeta = _carpeta_de_hilo(ctx, hilo)
            if not carpeta or (proyecto and proyecto != carpeta):
                return [], []
            proyecto = carpeta
        r = servicio.lista(ctx, "tarea", proyecto=proyecto, **filtros)
        return ([self._objeto(t, entero=enteras, acciones=False) for t in r.tareas if not fuera_de_formato or t.fuera_de_formato],
                [f"{k}: {v}" for k, v in r.fallas.items()])

    def _casillas(self, ctx, *, todas, mundos, proyecto, dueno, vence_hasta, hilo, fuera_de_formato,
                  sin_marca) -> tuple[list[Objeto], list[str]]:
        from telar.servicios import pendientes as servicio

        tel, filas, fallas = servicio.leer(ctx, repo=True, hechos=todas, mundos=mundos, hilo=hilo,
                                           fuera_de_formato=fuera_de_formato, sin_marca=sin_marca)
        return [self.casilla.objeto(tel, f, entero=False) for f in filas
                if (not proyecto or f["ruta"] == proyecto)
                and (dueno is None or f["dueno"] == dueno)
                and (not vence_hasta or f["cuando"] and f["cuando"][:10] <= vence_hasta)], fallas

    def esperando(self, ctx):
        """Las tareas abiertas con un `avance` sin contestar: la forma de antes de pedirle algo a la persona (preparado,
        cerrar, pregunta o choca). Ya no se escribe, pero lo escrito se lee y se contesta igual; cada una va a su `via`:
        «preparado, falta que hagas…» es algo que hacer, y lo demás, decidir."""
        if not _con_archivo(ctx):
            return []  # esta máquina no tiene tareas ([tipos.tarea]): no es una falla
        r = self._lista_reciente(ctx)
        salida = [self._espera(ctx, t) for t in r.tareas if t.avance]
        if r.fallas:
            # un archivo que no se leyó puede ser una tarea que espera: se dice, no se calla
            raise Incompletas(salida, f"{len(r.fallas)} archivos de tareas no se leyeron: "
                                   + "; ".join(f"{k}: {v}" for k, v in list(r.fallas.items())[:3]))
        return salida

    #: lo que se contesta con las opciones de fábrica de una propuesta, según lo que pide (`pide=`): lo que queda en su
    #: historia (los mismos textos que pagina/src/componentes/contestar.ts, APROBAR y HECHO)
    DE_FABRICA = {"aprobar": ("enviarlo", "aprobado: envíalo"), "hecho": ("hecho: ya lo hice", "hecho: ya lo hice")}

    def _espera(self, ctx, t) -> Espera:
        """La propuesta de una tarea (su `avance`) como decisión, en la forma común: la pregunta es lo que propone, las
        opciones las que declaró (`opciones=a | b*`) o las de su clase (cerrarla así, enviarlo, hecho), y siempre se
        contesta también con texto."""
        from telar import mundos

        marca, _, fecha = t.avance.partition(" ")
        clase, _, como = marca.partition(":")
        # el texto de la propuesta es la última línea [avance] de su historia: «pregunta: ¿la cierro?»
        linea = next((c for c in reversed(t.historia) if c.tipo == "avance"), None)
        texto = (linea.texto if linea else "").strip()
        if texto.startswith(f"{marca}:"):
            texto = texto[len(marca) + 1:].strip()
        desde = fecha.strip() or (linea.fecha if linea else "")
        if linea and linea.hora and linea.fecha == desde:
            desde = f"{desde}T{linea.hora}:00"
        dicho, _ = declarado(texto)
        opciones, recomendada = opciones_declaradas(dicho.get("opciones", ""))
        destraba = dicho.get("destraba", "")
        if clase == "cerrar":
            opciones, recomendada = [Opcion(id="cerrar", texto=f"cerrarla: {como}" if como else "cerrarla",
                                            nota="como lo propone")], "cerrar"
            destraba = destraba or f"la tarea queda {como or 'cerrada'}"
        elif not opciones and dicho.get("pide") == "aprobar":
            opciones, recomendada = [Opcion(id="aprobar", texto=self.DE_FABRICA["aprobar"][0])], "aprobar"
        elif not opciones and dicho.get("pide") == "hacer-tu":
            opciones = [Opcion(id="hecho", texto=self.DE_FABRICA["hecho"][0])]
        # `texto`, la propuesta entera (el resumen se corta), y `version`: para contestarla desde la bandeja;
        # `aplique`, lo que hizo el agente con la respuesta anterior (su nota «apliqué: …»), si la dejó
        campos = {k: v for k, v in (("avance", t.avance), ("como", como), ("prioridad", t.prioridad), ("vence", t.vence),
                                     ("dueno", t.dueno), ("texto", texto), ("version", getattr(t, "version", "")),
                                     ("aplique", aplicado(t.historia)))
                  if v not in ("", None)}
        direccion = direccion_de("tarea", t.id)
        # lo preparado es para que la persona haga algo, salvo que diga que es para decidir o aprobar
        pide = dicho.get("pide", "")
        hacer = via_de(pide) == "hacer" or (clase == "preparado" and pide not in ("decidir", "aprobar", "cerrar"))
        return forma_comun(Espera(direccion=direccion, tipo="tarea", clase=f"avance:{clase}", via="hacer" if hacer else "decidir",
                                  desde=momento(desde), titulo=t.titulo, resumen=_corto(texto), campos=campos,
                                  enlaces=[direccion_de("proyecto", t.proyecto)] if t.proyecto else [],
                                  mundo=mundos.de_tarea(ctx.config, t.mundo, t.proyecto, t.area), opciones=opciones,
                                  recomendada=recomendada, libre=True, destraba=destraba,
                                  vence=dicho.get("vence", ""), sobre=direccion))

    def contestar(self, ctx, d, opcion="", texto="", version="", extra=None):
        """La propuesta de una tarea (una casilla no tiene: 409). «cerrar» la cierra como propone (lo escrito va de nota); otra opción o lo escrito
        queda como su `[respuesta]` y la propuesta deja de estar pendiente. El agente la lee en su próxima pasada."""
        from telar.servicios import tipos as servicio

        if es_casilla(d):
            raise self.casilla.no_hace("contestar")
        t = servicio.obtener(ctx, d.id, "tarea")
        if not t.avance:
            raise ErrorDeServicio(f"«{d}» no tiene una propuesta pendiente: no espera nada (ya la contestaron, o no la hubo)", 409)
        e = self._espera(ctx, t)
        o = _pedir_opcion(e, opcion, texto)
        if o is not None and o.id == "cerrar":
            como = str(e.campos.get("como") or "hecha")
            servicio.aplicar(ctx, d.id, "cerrar", {"como": como, "nota": texto.strip()}, version=version or None, clave="tarea")
            dice = f"cerrada: {como}"
        else:
            dicho = self.DE_FABRICA.get(o.id, ("", ""))[1] if o is not None else ""
            respuesta = dicho or (o.texto if o is not None else "")
            respuesta = f"{respuesta}: {texto.strip()}" if respuesta and texto.strip() else (respuesta or texto.strip())
            servicio.aplicar(ctx, d.id, "responder", {"texto": respuesta}, version=version or None, clave="tarea")
            dice = "respondida: le llega al agente en la historia de la tarea"
        Tarea._reciente = {}
        return Contestado(direccion=str(d), opcion=o.id if o is not None else "", texto=texto, dice=dice)

    def contestadas(self, ctx) -> list[Contestada]:
        """Las tareas que la persona contestó y por las que el agente todavía no pasa (`contestada`), de la que se
        contestó hace más tiempo a la más nueva. Sale de la misma lectura que `esperando` (de otra máquina, la de hace
        poco: `_lista_reciente`). Lo que no se leyó ya lo dice `esperando`."""
        from telar import mundos

        if not _con_archivo(ctx):
            return []
        salida = []
        for t in self._lista_reciente(ctx).tareas:
            c = contestada(t)
            if c is not None:
                c.mundo = mundos.de_tarea(ctx.config, t.mundo, t.proyecto, t.area)
                salida.append(c)
        return sorted(salida, key=lambda c: (c.cuando, c.direccion))


    #: las tareas de otra máquina, leídas hace menos de esto (segundos), no se vuelven a pedir para la bandeja: allá
    #: cada pedido lee la lista entera (unos 2,5 s desde el laptop), y el número de la barra pregunta
    #: seguido. Las de aquí salen del índice en memoria, siempre al día
    RECIENTE = 30.0
    _reciente: dict = {}

    def _lista_reciente(self, ctx):
        lectura = _LECTURA.get()
        return lectura.dar(lambda: self._leer_reciente(ctx)) if lectura is not None else self._leer_reciente(ctx)

    def _leer_reciente(self, ctx):
        import time

        from telar.servicios import tipos as servicio

        declarado = servicio._declarado(ctx)
        if declarado is None or not servicio._alla(ctx, declarado):
            return servicio.lista(ctx, "tarea")
        clave = (declarado.en, id(ctx.config))
        hora, r = self._reciente.get(clave, (0.0, None))
        if r is None or time.monotonic() - hora > self.RECIENTE:
            r = servicio.lista(ctx, "tarea")
            Tarea._reciente = {clave: (time.monotonic(), r)}
        return r


class UnaLectura:
    """Las tareas de un pedido, leídas una sola vez: lo que se haga adentro (y en los hilos que abra con `en`) usa lo mismo que
    leyó el primero. Dura lo que el pedido. La que falla no se guarda: el siguiente vuelve a leer, y dice su error.

        with objetos.UnaLectura() as lectura:
            hilos.submit(lectura.en, tipo.esperando, ctx)
    """

    def __init__(self) -> None:
        self._candado = threading.Lock()
        self._leido = None

    def __enter__(self) -> "UnaLectura":
        self._antes = _LECTURA.set(self)
        return self

    def __exit__(self, *_) -> None:
        _LECTURA.reset(self._antes)

    def en(self, f, *a):
        """Corre `f` en otro hilo de ejecución, que no hereda el contexto, con esta misma lectura."""
        antes = _LECTURA.set(self)
        try:
            return f(*a)
        finally:
            _LECTURA.reset(antes)

    def dar(self, leer):
        with self._candado:
            if self._leido is None:
                self._leido = leer()
            return self._leido


_LECTURA: ContextVar[UnaLectura | None] = ContextVar("telar_una_lectura", default=None)


def _con_archivo(ctx) -> bool:
    """Si esta máquina tiene tareas con archivo (telar.servicios.tipos.hay)."""
    from telar.servicios import tipos

    return tipos.hay(ctx)


def _carpeta_de_hilo(ctx, hilo: str) -> str:
    """La carpeta de un hilo (relativa a la raíz), "" si no tiene. 404 si no hay ese hilo."""
    from telar.ordenes import _comun

    tel = _comun.tejer(ctx, con_ficha=False)
    encontrado, problema = _comun.resolver(tel, hilo)
    if encontrado is None:
        raise ErrorDeServicio(problema, 404)
    return _comun.ruta_relativa(encontrado.ruta, tel.raiz) if encontrado.ruta else ""


class Incompletas(ErrorDeServicio):
    """Una fuente que leyó algo pero no todo: lo que leyó va en `esperas`, y por qué falta el resto, en `fallas`."""

    def __init__(self, esperas: list, mensaje: str):
        super().__init__(mensaje, 502)
        self.esperas = esperas


def _hay_productos(ctx) -> list:
    """Los productos a los que se puede llevar una tarea ([{valor, nombre}]); [] si nadie declara productos."""
    try:
        from telar import productos

        return productos.opciones(ctx)
    except Exception:  # noqa: BLE001 - sin productos, la tarea va sin esa acción
        return []


class Pregunta(Tipo):
    """Una decisión: una elección que solo la persona puede hacer, para que un trabajo siga (telar.decisiones). Cuelga de
    una tarea (`sobre`) y trae el contexto entero. Su dirección es la de siempre, `pregunta:<repo>/<id>` (`decision:` es
    de quien lleva el registro de las ya tomadas: las «decisiones del registro»)."""

    nombre = "pregunta"
    plural = "decisiones"
    descripcion = "una decisión de la persona sobre una tarea: qué pasa, qué cambia con cada opción, la recomendada y el material"
    filtros = ("todas",)

    @staticmethod
    def _quien(ctx) -> str:
        """Quién mira o contesta, desde este proceso: `hilo:<X>`, o el nombre de la persona."""
        from telar.decisiones import repos

        por = quien_contesta()
        return por if por.startswith("hilo:") else repos.yo(ctx.config)

    @staticmethod
    def _una(ctx, d: Direccion):
        from telar.decisiones import vista

        return vista.buscar(vista.todas(ctx.config), d.id)

    def _objeto(self, ctx, x, quien: str = "") -> Objeto:
        from datetime import date

        from telar.decisiones import vista

        o = vista.objeto(x, date.today(), quien or self._quien(ctx))
        return Objeto(direccion=x.direccion, tipo=self.nombre, **o)

    def ver(self, ctx, d):
        return self._objeto(ctx, self._una(ctx, d))

    def listar(self, ctx, *, todas: bool = False):
        """Las abiertas, lo urgente primero (`todas`: también las contestadas, las retiradas y las que vencieron)."""
        from telar.decisiones import vista

        fallas: list = []
        lista = [x for x in vista.ordenar(vista.todas(ctx.config, fallas)) if todas or x.p.estado == "abierta"]
        quien = self._quien(ctx)
        return Objetos(tipo=self.nombre, objetos=[self._objeto(ctx, x, quien) for x in lista], fallas=fallas)

    def en_coleccion(self, ctx, accion, params):
        """`crear`: plantear una (telar.decisiones.acciones.nueva). 422, con todo lo que falta, si no cuelga de una tarea
        o no trae el contexto."""
        from pathlib import Path

        from telar.decisiones import acciones

        if accion != "crear":
            return super().en_coleccion(ctx, accion, params)
        p = dict(params)
        por = quien_contesta()
        if carpeta := p.pop("carpeta", ""):
            p["carpeta"] = Path(str(carpeta)).expanduser()
        p.setdefault("asunto", "")
        p["de"] = str(p.get("de") or (por if por.startswith("hilo:") else ""))
        p["opciones"] = p.get("opciones") or []
        if raras := set(p) - {k for k in inspect.signature(acciones.nueva).parameters if k not in ("ctx", "hoy", "commit")}:
            raise ErrorDeServicio(f"crear no lleva {', '.join(sorted(raras))}", 422)
        if isinstance(p.get("material"), str):
            p["material"] = [x.strip() for x in p["material"].split(",") if x.strip()]
        if not isinstance(p["opciones"], list):
            raise ErrorDeServicio("opciones es una lista: [\"a: texto | qué cambia\", …]", 422)
        r = acciones.nueva(ctx, **p)
        return Hecho(direccion=r["direccion"], accion=accion, objeto=self.ver(ctx, leer(r["direccion"])), resultado=r)

    def hacer(self, ctx, d, accion, params, version=""):
        """`retirar`, de quien la planteó o de la persona; `replantear`, de quien la planteó; `anotar`, de un agente, con lo
        que la persona le dijo; `feedback` y `editar` (su material), de la persona. `por` lo fija `objetos.hacer`."""
        from telar.decisiones import acciones, repos

        p = dict(params)
        por = str(p.pop("por", "") or quien_contesta())
        if accion == "responder":  # el nombre de antes de contestar
            c = self.contestar(ctx, d, str(p.get("opcion") or ""), str(p.get("texto") or ""), version, {"por": por})
            return Hecho(direccion=str(d), accion=accion, objeto=self.ver(ctx, d), resultado=c.model_dump(mode="json"))
        lleva = {"retirar": ("motivo",), "replantear": ("vence", "dias", "motivo"), "feedback": ("que", "texto"),
                 "anotar": ("opcion", "cita"), "editar": ("material", "campos", "version_material")}.get(accion)
        if lleva is None:
            raise ErrorDeServicio(f"una decisión no tiene la acción «{accion}»: contestar, editar, anotar, retirar, replantear "
                                  "o feedback", 404)
        if raras := set(p) - set(lleva):
            raise ErrorDeServicio(f"{accion} no lleva {', '.join(sorted(raras))}: {', '.join(lleva)}", 422)
        p = {k: v if k == "campos" else str(v or "") for k, v in p.items()}
        # la persona, con su nombre; el feedback y anotar miran si es ella, no cómo se llama
        quien = repos.yo(ctx.config) or por if por == "persona" and accion in ("retirar", "replantear") else por
        r = getattr(acciones, accion)(ctx, self._una(ctx, d), **p, version=version, por=quien)
        return Hecho(direccion=str(d), accion=accion, objeto=self.ver(ctx, d), resultado=r)

    def esperando(self, ctx):
        """Las abiertas y sin vencer que contesta la persona, con su contexto."""
        from datetime import date

        from telar.decisiones import repos, vista

        fallas: list = []
        # la bandeja es de la persona, la lea quien la lea
        crudas = vista.esperando(vista.todas(ctx.config, fallas), date.today(), repos.yo(ctx.config))
        salida = [forma_comun(Espera(**{**e, "desde": momento(e["desde"]), "resumen": _corto(e["resumen"]),
                                        "direccion": direccion_de(self.nombre, e.pop("id")), "tipo": self.nombre}))
                  for e in crudas]
        if fallas:
            raise Incompletas(salida, "; ".join(fallas[:3]) + (f" (y {len(fallas) - 3} más)" if len(fallas) > 3 else ""))
        return salida

    def contestar(self, ctx, d, opcion="", texto="", version="", extra=None):
        from telar.decisiones import acciones

        r = acciones.contestar(ctx, self._una(ctx, d), opcion, texto, version, str((extra or {}).get("por") or quien_contesta()),
                               registrar=(extra or {}).get("registrar") is True, vistos=(extra or {}).get("vistos"))
        return Contestado(direccion=r["direccion"], opcion=r["opcion"], texto=texto,
                          dice=r["dice"], a=_direccion_de_destino(r["a"]), resultado=r)


def _direccion_de_destino(a: str) -> str:
    """A quién le llega, como dirección: `hilo:Faro` tal cual, y el nombre solo de un agente, `agente:gestion`."""
    return a if not a or ":" in a else direccion_de("agente", a)


class Idea(Tipo):
    nombre = "idea"
    descripcion = "una idea de un producto (telar productos): su estado, valor y esfuerzo, su texto y sus tareas"

    def _objeto(self, ctx, i: dict) -> Objeto:
        from telar import productos

        d = productos._declaracion_de(ctx, i["producto"])
        campos = {k: v for k, v in i["campos"].items() if k not in ("titulo", "estado") and v}
        enlaces = [direccion_de("proyecto", i["producto"])]
        if i["campos"].get("origen", "").startswith("tarea:"):
            enlaces.append(i["campos"]["origen"])
        otros = [e for e in d.ideas.estados if e != i["estado"]]
        acciones = [
            Accion(nombre="mover", descripcion=f"cambiarle el estado ({', '.join(otros)})", params={"estado": ""},
                   opciones={"estado": [{"valor": e, "nombre": e} for e in otros]}),
            Accion(nombre="tarea", descripcion="abrir una tarea operativa desde ella (su producto, y la idea de origen)",
                   params={"titulo": i["titulo"], "vence": ""}),
            Accion(nombre="anotar", descripcion="una línea en su historia", params={"texto": ""}),
        ]
        from telar import campos as mod_campos

        try:
            editables = mod_campos.de_idea(ctx, i, d)
        except mod_campos.ErrorDeCampos:
            editables = {}
        return Objeto(direccion=i["direccion"], tipo="idea", id=f"{i['producto']}/{i['id']}", titulo=i["titulo"],
                      estado=i["estado"], resumen=" ".join(i["cuerpo"].split())[:400], campos=campos, enlaces=enlaces,
                      acciones=acciones, version=i["version"], editables=editables)

    def ver(self, ctx, d):
        from telar import productos

        try:
            return self._objeto(ctx, productos.ver(ctx, str(d)))
        except productos.ErrorDeProductos as e:
            raise ErrorDeServicio(str(e), e.codigo) from e

    def en_coleccion(self, ctx, accion, params):
        """`crear`: una idea nueva en el backlog de un producto (telar.productos.crear): `producto` (su ruta), `titulo`,
        `texto` (su cuerpo) y sus campos (el estado, si no, el primero). Lo que la pantalla de proyectos hace con «+ idea»."""
        from telar import productos

        if accion != "crear":
            return super().en_coleccion(ctx, accion, params)
        p = dict(params)
        producto, titulo, texto = (str(p.pop(k, "") or "") for k in ("producto", "titulo", "texto"))
        try:
            i = productos.crear(ctx, producto, titulo, {str(k): str(v) for k, v in p.items() if v not in (None, "")}, texto)
        except productos.ErrorDeProductos as e:
            raise ErrorDeServicio(str(e), e.codigo, e.datos) from e
        return Hecho(direccion=i["direccion"], accion=accion, objeto=self._objeto(ctx, i))

    def hacer(self, ctx, d, accion, params, version=""):
        from telar import productos
        from telar.tipos import registro

        try:
            if accion == "mover":
                i = productos.cambiar(ctx, str(d), {"estado": str(params.get("estado") or "")}, version=version or None)
            elif accion == "tarea":
                mas = {k: v for k, v in params.items() if k not in ("titulo", "vence")}
                i = productos.nueva_tarea(ctx, str(d), str(params.get("titulo") or ""), vence=str(params.get("vence") or ""), mas=mas)
            elif accion == "anotar":
                producto, id = productos.partir(str(d))
                decl = productos._declaracion_de(ctx, producto)
                productos._carpeta(ctx.config, producto, decl).aplicar(id, registro.anotar, str(params.get("texto") or ""),
                                                                       version=version or None)
                i = productos.ver(ctx, str(d))
            else:
                raise ErrorDeServicio(f"una idea no tiene la acción «{accion}»: mover, tarea, anotar", 404)
        except productos.ErrorDeProductos as e:
            raise ErrorDeServicio(str(e), e.codigo, e.datos) from e
        return Hecho(direccion=str(d), accion=accion, objeto=self._objeto(ctx, i),
                     resultado={"tarea": i["tarea"]} if i.get("tarea") else {})

    def cambiar(self, ctx, d, campo, valor, version="", *, diferido=True):
        from telar import campos as mod_campos

        return Cambiado(**mod_campos.cambiar_idea(ctx, str(d), campo, valor, version, diferido=diferido))


class Rutina(Tipo):
    """Lo que se repite (telar.rutinas): `rutina:<repo>/<slug>`. Cada edición es un periodo suyo, no un objeto: con
    `#2026-12` nombra la rutina, y es lo que dice el `origen` de la tarea de esa edición."""

    nombre = "rutina"
    plural = "rutinas"
    descripcion = "una rutina, lo que se repite (telar rutinas): cada cuánto, quién la hace, su prueba y si está al día"

    def _objeto(self, ctx, r: dict) -> Objeto:
        # en palabras: los mismos datos, con su forma, los da `telar rutina ver --json` (docs/contratos.md)
        periodo = lambda p: f"{p['nombre']}: {p['estado']}" + "".join(f" · {x}" for x in (p["ver"], p["razon"]) if x)  # noqa: E731
        dichos = {"cada": r["cada"], "quien": r["quien"]["dicho"] or "yo", "prepara": r["prepara"] and ":".join(x for x in r["prepara"].values() if x),
                  "prueba": r["prueba"], "mundo": r["mundo"], "desde": r["desde"], "por_que": r["por_que"],
                  "edicion": r["edicion"] and periodo(r["edicion"]), "ultima": r["ultima"] and f"{r['ultima']['nombre']} · {r['ultima']['ver']}".rstrip(" ·"),
                  "faltan": [p["nombre"] for p in r["atrasos"]], "saltada": r["saltada"] and periodo(r["saltada"]),
                  "pausada": r["pausada"] and " · ".join(x for x in (f"desde {r['pausada']['desde']}", r["pausada"]["razon"]) if x),
                  "tarea": r["tarea"] and r["tarea"]["direccion"], "periodos": [periodo(p) for p in r["periodos"]], "archivo": r["archivo"],
                  "cuerpo": r["cuerpo"] if len(r["cuerpo"]) > 400 else "", "historia": r.get("historia")}
        campos = {k: v for k, v in dichos.items() if v}
        e = r["edicion"]
        acciones = []
        if r["marcable"]:
            acciones.append(Accion(nombre="marcar", descripcion="se hizo: queda en su historia (no tiene prueba que lo diga)", params={"dia": ""}))
        if e:
            faltan = [*r["atrasos"], *([e] if e["clave"] not in {p["clave"] for p in r["atrasos"]} else [])]
            acciones.append(Accion(nombre="saltar", descripcion="un periodo que no se va a hacer, con su razón: no cuenta como atraso",
                                   params={"periodo": e["clave"], "razon": ""},
                                   opciones={"periodo": [{"valor": p["clave"], "nombre": p["nombre"]} for p in faltan]}))
        acciones.append(Accion(nombre="reanudar", descripcion="volver a pedirla desde hoy", params={"nota": ""}) if r["pausada"] else
                        Accion(nombre="pausar", descripcion="dejar de pedirla; lo atrasado sigue atrasado", params={"razon": ""}))
        if e and not r["pausada"] and not r["tarea"]:
            acciones.append(Accion(nombre="preparar", descripcion=f"crear la tarea de {e['nombre']}",
                                   params={"dueno": r["quien"]["nombre"] if r["quien"]["tipo"] != "yo" else ""}))
        acciones.append(Accion(nombre="editar", descripcion="cambiar sus campos: nombre, cada (rige desde hoy), quien, prepara, prueba, mundo, desde",
                               params={"cada": r["cada"], "quien": r["quien"]["dicho"], "prueba": r["prueba"]}))
        ver = [x for x in ((r["ultima"] or {}).get("ver"), (r["tarea"] or {}).get("direccion"), direccion_de("archivo", r["archivo"])) if x]
        return Objeto(direccion=r["direccion"], tipo="rutina", id=f"{r['repo']}/{r['slug']}", titulo=r["nombre"], estado=r["estado"],
                      resumen=" ".join(r["cuerpo"].split())[:400], campos=campos, enlaces=ver, acciones=acciones, version=r["version"],
                      maquina=r.get("maquina", ""))

    def ver(self, ctx, d):
        from telar import rutinas

        return self._objeto(ctx, rutinas.ver(ctx, d.id))

    def listar(self, ctx):
        from telar import rutinas

        r = rutinas.listar(ctx)
        return Objetos(tipo=self.nombre, objetos=[self._objeto(ctx, x) for x in r["rutinas"]], fallas=r["fallas"])

    def hacer(self, ctx, d, accion, params, version=""):
        from telar import rutinas

        if accion == "preparar":
            r = rutinas.preparar(ctx, d.id, params)
            return Hecho(direccion=r["direccion"], accion=accion, objeto=self._objeto(ctx, r),
                         resultado={"tarea": r["tarea"]["id"], "direccion": r["tarea"]["direccion"], "aviso": r.get("aviso", ""),
                                    "texto": f"{r['tarea']['direccion']}: {r['tarea']['titulo']}"})
        r = rutinas.aplicar(ctx, d.id, accion, params, version=version)
        return Hecho(direccion=r["direccion"], accion=accion, objeto=self._objeto(ctx, r),
                     resultado={"texto": f"{r['nombre']}: {r['historia'][-1].partition(' ')[2]}"} if r.get("historia") else {})


class Hilo(Tipo):
    nombre = "hilo"
    descripcion = "un hilo de telar: dónde trabaja, en qué anda; escribirle o leer lo último"

    def ver(self, ctx, d):
        return self._objeto(*self.buscar(ctx, d))

    def buscar(self, ctx, d: Direccion) -> tuple[dict, str]:
        """(su JSON, como `telar hilos --json`; la máquina donde vive, "" si es de aquí). 404 si no está."""
        from telar import bus as mod_bus
        from telar.ordenes import _comun

        # `hilo:Faro@servidor`: el de esa máquina, aunque aquí haya otro «Faro» (como `telar hilo leer --maquina`)
        if d.maquina and mod_bus.hay_bus(ctx.config) and d.maquina != mod_bus.maquina(ctx.config):
            remoto = _hilo_remoto(ctx, d.id, maquina=d.maquina)
            if remoto is None:
                raise ErrorDeServicio(f"no hay ningún hilo «{d.id}» en {d.maquina} (según lo último que publicó)", 404)
            return remoto
        tel = _comun.tejer(ctx)
        h = next((x for x in tel.hilos if x.nombre == d.id or x.id == d.id), None)
        # una ventana de aquí de un hilo que vive en otra máquina: lo que vale es lo que publica esa máquina
        if h is None or h.remoto:
            remoto = _hilo_remoto(ctx, h.nombre if h is not None else d.id)
            if remoto is None and h is not None:
                remoto = _comun.json_hilo(h, tel), h.remoto if h.remoto != "?" else ""
            if remoto is None:
                raise ErrorDeServicio(f"no hay ningún hilo «{d.id}», ni aquí ni en otra máquina del bus", 404)
            j, maquina = remoto
        else:
            j, maquina = _comun.json_hilo(h, tel), (h.remoto if h.remoto and h.remoto != "?" else "")
        return j, maquina

    def listar(self, ctx):
        """Los de esta máquina, como `telar hilos` (con las ventanas de los de otra, que llevan su `@máquina`)."""
        from telar.ordenes import _comun

        tel = _comun.tejer(ctx)
        return Objetos(tipo=self.nombre, objetos=[
            self._objeto(_comun.json_hilo(h, tel), h.remoto if h.remoto and h.remoto != "?" else "") for h in tel.hilos])

    def _objeto(self, j: dict, maquina: str) -> Objeto:
        campos = {k: j[k] for k in ("relativa", "arquetipo", "vivo", "actividad", "atencion_desde") if j.get(k) not in (None, "", False)}
        enlaces = [direccion_de("proyecto", j["relativa"])] if j.get("relativa") and j.get("relativa") not in (".", "") else []
        if j.get("atencion") == "espera":
            # lo que espera es un objeto aparte: se abre ahí (desde cuándo, qué pide)
            enlaces.append(direccion_de("permiso", j["nombre"], maquina))
        return Objeto(direccion=direccion_de("hilo", j["nombre"], maquina), tipo="hilo", id=j["nombre"], titulo=j["nombre"],
                      estado=str(j.get("atencion", "")), campos=campos, enlaces=enlaces, maquina=maquina,
                      acciones=[Accion(nombre="mensaje", descripcion="escribirle (llega a su casilla, viva donde viva); "
                                       "modo, siempre: aviso (no lo despierta), pedido o encargo (con plazo, si se quiere)",
                                       params={"texto": "", "modo": "''", "plazo": "''"}),
                                Accion(nombre="leer", descripcion="lo último que pasó en su conversación",
                                       params={"ultimos": "5"})])

    def hacer(self, ctx, d, accion, params, version=""):
        if accion == "mensaje":
            from telar.servicios import mensajes

            texto = str(params.get("texto", "")).strip()
            if not texto:
                raise ErrorDeServicio("mensaje: ¿qué le dices? params {\"texto\": …}", 422)
            # la dirección entera: con @máquina, se comprueba que esa máquina lo tenga (telar.ordenes.mensaje)
            r = mensajes.enviar(ctx, str(d) if d.maquina else d.id, texto, modo=str(params.get("modo") or ""),
                                plazo=str(params.get("plazo") or ""))
            return Hecho(direccion=str(d), accion=accion, resultado=r.model_dump(mode="json"))
        if accion == "leer":
            from telar.servicios import historias

            r = historias.leer(ctx, d.id, ultimos=int(params.get("ultimos") or 5), maquina=d.maquina)
            return Hecho(direccion=str(d), accion=accion, resultado=r.model_dump(mode="json"))
        raise ErrorDeServicio(f"un hilo no tiene la acción «{accion}»: mensaje o leer", 404)


def _hilo_remoto(ctx, nombre: str, maquina: str = ""):
    """(su JSON, su máquina) de un hilo que vive en otra máquina, según la foto de su espejo; None si no.

    Con `maquina`, solo en esa."""
    from telar import bus as mod_bus
    from telar import espejo

    if not mod_bus.hay_bus(ctx.config):
        return None
    for foto in espejo.leer_todos(ctx.config):
        if maquina and foto.get("nombre") != maquina:
            continue
        for h in foto.get("hilos", []):
            if h.get("nombre") == nombre and not h.get("remoto"):
                return h, foto["nombre"]
    return None


class Proyecto(Tipo):
    nombre = "proyecto"
    descripcion = "una unidad del perfil (un proyecto, un área, un cliente): su ficha y su hilo"

    @staticmethod
    def _lista(ctx) -> list[dict]:
        from telar.servicios import proyectos

        # con los programas: no son proyectos (no van en la lista), pero siguen siendo objetos
        return [x.model_dump() for x in proyectos.lista(ctx, con_campos=False, con_programas=True).proyectos]

    def ver(self, ctx, d):
        lista = self._lista(ctx)
        ruta = d.id.strip("/")
        p = next((x for x in lista if (x.get("ruta") or "").strip("/") == ruta), None) \
            or next((x for x in lista if x.get("nombre") == d.id), None)
        if p is None:
            raise ErrorDeServicio(f"el perfil no tiene una unidad «{d.id}» (telar proyectos)", 404)
        return self._con_relaciones(ctx, self._con_campos(ctx, self._objeto(p, ruta)))

    @staticmethod
    def _con_relaciones(ctx, o: Objeto) -> Objeto:
        """Con lo que solo se pide de uno, no en la lista: en `campos`, `apuntan`, las unidades que la nombran en un campo
        `referencia`, por arquetipo (telar.programas.apuntan), y `repositorios`, los repositorios de código que declara
        su documento (telar.repositorios), con `repositorios_fallas` si algo de su declaración no se entiende. Cada uno,
        solo si tiene; si no se pueden leer, va sin ellos."""
        from pathlib import Path

        from telar import lectura, programas, repositorios

        try:
            unidades, cache = lectura.indice(ctx.perfil, Path(ctx.config.raiz)), {}
            if apuntan := programas.apuntan(ctx, unidades, cache).get(o.id):
                o.campos["apuntan"] = apuntan
            repos, malos = repositorios.de(ctx, o.id, unidades, cache)
            if repos:
                o.campos["repositorios"] = repos
            if malos:
                o.campos["repositorios_fallas"] = malos
        except Exception:  # noqa: BLE001 - sin sus relaciones, se ve igual
            pass
        return o

    def listar(self, ctx):
        """Las unidades del perfil, como `telar proyectos`."""
        from telar import campos

        try:
            unidades, cache = campos._unidades(ctx), {}
        except Exception:  # noqa: BLE001 - sin perfil, sin campos (_con_campos lo dice igual)
            unidades, cache = None, {}
        return Objetos(tipo=self.nombre, objetos=[self._con_campos(ctx, self._objeto(p, p.get("nombre") or ""), unidades, cache)
                                                  for p in self._lista(ctx)])

    @staticmethod
    def _con_campos(ctx, o: Objeto, unidades: dict | None = None, cache: dict | None = None) -> Objeto:
        """El objeto con sus campos editables y la versión de su documento (telar.campos). Si no se pueden leer (un
        perfil que no está, un documento roto), va sin ellos: verlo no depende de poder cambiarlo."""
        from telar import campos

        try:
            o.editables, o.version = campos.de_unidad(ctx, o.id, unidades=unidades, cache=cache)
        except Exception:  # noqa: BLE001 - sin campos, se ve igual (de solo lectura)
            o.editables, o.version = {}, ""
        return o

    def cambiar(self, ctx, d, campo, valor, version="", *, diferido=True):
        from telar import campos

        return Cambiado(**campos.cambiar_unidad(ctx, d.id, campo, valor, version, diferido=diferido))

    def resolver_conflicto(self, ctx, d, campo, hacer, mano, capa, version="", *, diferido=True):
        from telar import capas

        return Cambiado(**capas.resolver(ctx, d.id, campo, hacer, mano, capa, version, diferido=diferido))

    @staticmethod
    def _objeto(p: dict, ruta: str) -> Objeto:
        ruta = (p.get("ruta") or ruta).strip("/")
        campos = {k: v for k, v in p.items() if k not in ("nombre", "ruta", "direccion", "hilo", "estado", "estado_completo")
                  and v not in ("", None, [], {})}
        enlaces = [direccion_de("hilo", p["hilo"])] if p.get("hilo") else []
        return Objeto(direccion=direccion_de("proyecto", ruta), tipo="proyecto", id=ruta, titulo=p.get("nombre") or ruta,
                      estado=str(p.get("estado") or ""), resumen=str(p.get("estado_completo") or ""), campos=campos,
                      enlaces=enlaces)


#: unas líneas de un archivo, al final de su id (`docs/x.md#L12-L18`, `docs/x.md#L12`), desde 1: lo marcado en el visor
_LINEAS = re.compile(r"#L(?P<desde>[1-9]\d*)(?:-L(?P<hasta>[1-9]\d*))?$")


def lineas_de(id: str) -> tuple[str, int, int]:
    """La ruta de un id de archivo y sus líneas, si las nombra (`docs/x.md#L12-L18` → docs/x.md, 12, 18); 0, 0 si no."""
    m = _LINEAS.search(id)
    if not m:
        return id, 0, 0
    desde = int(m["desde"])
    return id[:m.start()], desde, max(desde, int(m["hasta"] or desde))


class Archivo(Tipo):
    nombre = "archivo"
    descripcion = ("un archivo de una máquina (máquina:ruta, o solo la ruta): su título y su texto; con #L12-L18, esas "
                   "líneas (lo marcado en el visor)")

    def ver(self, ctx, d):
        from telar.lectura import sin_escapes
        from telar.servicios import archivos

        ruta, desde, hasta = lineas_de(d.id)
        a = archivos.leer_en(ctx, ruta, d.maquina)
        titulo = next((sin_escapes(l[2:].strip()) for l in a.texto.splitlines() if l.startswith("# ")), a.ruta.rsplit("/", 1)[-1])
        lede = next((l.lstrip("> ").strip() for l in a.texto.splitlines() if l.startswith(">")), "")
        campos = {"ruta": a.ruta, "mtime": a.mtime, "recortado": a.recortado}
        if desde:
            # las líneas nombradas, enteras; las que el archivo no tiene (cambió desde que se marcaron) se dicen
            todas = a.texto.splitlines()
            if desde > len(todas):
                raise ErrorDeServicio(f"«{a.ruta}» tiene {len(todas)} líneas: no hay una {desde} (cambió desde que se "
                                      f"nombró; telar objeto {direccion_de('archivo', ruta, d.maquina)} lo da entero)", 404)
            hasta = min(hasta, len(todas))
            campos |= {"lineas": f"{desde}-{hasta}" if hasta > desde else str(desde), "texto": "\n".join(todas[desde - 1:hasta])}
            titulo = f"{titulo}, línea{'s' if hasta > desde else ''} {campos['lineas']}"
        return Objeto(direccion=direccion_de("archivo", d.id, d.maquina), tipo="archivo", id=d.id,
                      titulo=titulo, resumen=lede[:400], campos=campos, maquina=a.maquina,
                      enlaces=[direccion_de("archivo", ruta, d.maquina)] if desde else [])

    def entregable(self, ctx, d):
        from telar.decisiones import entregable

        return entregable.de_archivo(ctx, str(d), d.id, d.maquina)

    def editar(self, ctx, d, campos, version, por):
        from telar.decisiones import entregable

        return entregable.editar_archivo(ctx, str(d), d.id, d.maquina, campos, version)


class Capturas(Tipo):
    """Las capturas que un agente le muestra a su persona (`telar mostrar`, telar.servicios.capturas): su título, y cada
    imagen con su pie. La página las muestra (pagina/src/web/capturas.ts); se borran solas."""

    nombre = "capturas"
    descripcion = "unas capturas que un agente le mostró a la persona (telar mostrar): cada imagen con su pie; se borran solas"

    @staticmethod
    def _objeto(ctx, g, *, entero: bool = True) -> Objeto:
        from telar import bus as mod_bus
        from telar.servicios import capturas

        n = len(g.imagenes)
        cuantas = f"{n} captura{'' if n == 1 else 's'}"
        campos: dict = {"cuando": g.cuando, "hilo": g.hilo, "de": g.maquina, "en": g.en, "cuantas": n}
        if g_dias := ctx.config.capturas.dias:
            campos["dias"] = g_dias
        acciones = [Accion(nombre="borrar", descripcion="borrarlas, aquí y en las otras máquinas donde están")]
        if entero:
            campos["imagenes"] = [{"n": k, "pie": i.pie, "nombre": i.nombre, "ancho": i.ancho, "alto": i.alto, "bytes": i.bytes,
                                   "url": f"/capturas/{g.id}/{k}"} for k, i in enumerate(g.imagenes, 1)]
            if a := capturas.destino(ctx.config):
                acciones.insert(0, Accion(nombre="llevar", descripcion=f"copiarlas a {a}, para verlas con esta máquina dormida"))
        return Objeto(direccion=direccion_de("capturas", g.id), tipo="capturas", id=g.id, titulo=g.titulo or cuantas,
                      resumen=cuantas if g.titulo else "", campos={k: v for k, v in campos.items() if v not in ("", [])},
                      enlaces=[direccion_de("hilo", g.hilo)] if g.hilo else [], acciones=acciones,
                      maquina=mod_bus.maquina(ctx.config))

    def ver(self, ctx, d):
        from telar.servicios import capturas

        return self._objeto(ctx, capturas.abrir(ctx.config, d.id))

    def listar(self, ctx):
        from telar.servicios import capturas

        return Objetos(tipo="capturas", objetos=[self._objeto(ctx, g, entero=False) for g in capturas.lista()])

    def hacer(self, ctx, d, accion, params, version=""):
        from telar.servicios import capturas

        if accion == "borrar":
            r = capturas.borrar(ctx.config, d.id)
            fallas = {m: x for m, x in r.items() if x}
            return Hecho(direccion=str(d), accion=accion, resultado={"maquinas": r, **({"aviso": "; ".join(
                f"en {m} quedaron: {x}" for m, x in fallas.items())} if fallas else {})})
        if accion == "llevar":
            if falla := capturas.llevar(ctx.config, d.id):
                raise ErrorDeServicio(f"no se llevaron: {falla}", 502)
            a = capturas.destino(ctx.config)
            return Hecho(direccion=str(d), accion=accion, objeto=self.ver(ctx, d),
                         resultado={"maquina": a, "url": capturas.enlace(ctx.config, d.id, a)})
        raise ErrorDeServicio(f"«{d.tipo}» no tiene la acción «{accion}»: borrar o llevar", 404)


def pestana_de(id: str) -> tuple[str, dict[str, list[str]], str]:
    """El nombre de una pestaña, sus filtros y lo buscado, de su id (`tareas?área=Norte&área=Sur&buscar=libros` →
    tareas, {"área": ["Norte", "Sur"]}, "libros"). Un filtro sin «=» es un valor sin nombre de grupo («filtro»)."""
    nombre, _, resto = id.partition("?")
    filtros: dict[str, list[str]] = {}
    buscar = ""
    for par in (x for x in resto.split("&") if x):
        k, igual, v = par.partition("=")
        k, v = (k, v) if igual else ("filtro", k)
        if k == "buscar":
            buscar = v
        else:
            filtros.setdefault(k, []).append(v)
    return nombre, filtros, buscar


class Pestana(Tipo):
    """Una pestaña de la página con lo que la persona veía en ella (`pestana:tareas?área=Norte&buscar=libros`): de qué
    hablaba cuando escribió sin nada elegido. La pone la barra de mensaje de la página (pagina/src/web/barra-unica.ts); la
    pestaña y sus filtros son de la página, y lo que se veía (sus filas) llegó con el mensaje, como su contexto. Aquí se
    lee su nombre, sus filtros y lo buscado, y cómo se abre. Solo lectura."""

    nombre = "pestana"
    descripcion = ("una pestaña de la página con lo que se veía en ella (pestana:tareas?área=Norte&buscar=libros): sus "
                   "filtros y lo buscado; las filas que se veían llegan con el mensaje")

    def ver(self, ctx, d):
        nombre, filtros, buscar = pestana_de(d.id)
        if not nombre.strip():
            raise ErrorDeServicio("¿qué pestaña? pestana:<nombre>, como tareas o calendario", 422)
        puestos = [f"{k} {', '.join(v)}" for k, v in filtros.items()]
        titulo = " · ".join([nombre, *puestos, *([f"«{buscar}»"] if buscar else [])])
        resumen = (f"la pestaña «{nombre}» de la página"
                   + (f", filtrada por {'; '.join(puestos)}" if puestos else ", sin filtros")
                   + (f", buscando «{buscar}»" if buscar else "")
                   + ". Lo que se veía en ella llegó con el mensaje que la nombra (su contexto).")
        campos = {"pestana": nombre, "filtros": filtros, "buscar": buscar, "abrir": f"en la página: {direccion_de('pestana', nombre)}"}
        return Objeto(direccion=str(d), tipo="pestana", id=d.id, titulo=titulo, resumen=resumen,
                      campos={k: v for k, v in campos.items() if v}, maquina=d.maquina)


#: el día de una reunión, al final de su id (`Comité#2026-12-26`): sin él, hoy
_DIA_REUNION = re.compile(r"#(?P<fecha>\d{4}-\d{2}-\d{2})$")


def reunion_de(id: str) -> tuple[str, str]:
    """El título de una reunión y su día (AAAA-MM-DD, o "" si es la de hoy), de su id."""
    m = _DIA_REUNION.search(id)
    return (id[:m.start()], m["fecha"]) if m else (id, "")


class Reunion(Tipo):
    """Una reunión del calendario, por su título (`reunion:Comité`; la de otro día, `reunion:Comité#2026-12-26`): la
    misma dirección con que `telar mensaje reunion:<título>` le manda algo al hilo de su proyecto. Dice cuándo es, quiénes
    van, de qué proyecto es y a quién le llegaría lo que se le mande (telar.servicios.reuniones.resolver). Solo lectura."""

    nombre = "reunion"
    descripcion = ("una reunión del calendario, por su título (reunion:Comité, o reunion:Comité#2026-12-26): cuándo, quiénes, "
                   "de qué proyecto y a quién le llega lo que se le mande")

    def ver(self, ctx, d):
        from telar.servicios import reuniones

        titulo, fecha = reunion_de(d.id)
        if not titulo.strip():
            raise ErrorDeServicio("¿qué reunión? reunion:<título>, como está en el calendario", 422)
        r = reuniones.resolver(ctx, reuniones.Cual(" ".join(titulo.split()), fecha=fecha))
        a = r.adonde
        campos = {k: v for k, v in (("fecha", r.fecha), ("hora", r.cual.hora), ("asistentes", list(r.cual.asistentes)),
                                     ("proyecto", a.proyecto), ("evento", a.evento), ("enlace", r.enlace),
                                     ("destino", a.destino), ("aviso", a.aviso),
                                     ("mandar", f"telar mensaje {direccion_de('reunion', titulo)}"
                                                + (f" --fecha {fecha}" if fecha else "") + ' "…" --modo pedido')) if v}
        resumen = " · ".join(x for x in (f"{r.fecha} {r.cual.hora}".strip(), f"proyecto {a.proyecto}" if a.proyecto
                                         else "sin proyecto claro", a.aviso) if x)
        return Objeto(direccion=str(d), tipo="reunion", id=d.id, titulo=titulo, resumen=resumen, campos=campos,
                      enlaces=[direccion_de("proyecto", a.proyecto)] if a.proyecto else [], maquina=d.maquina)


class Permiso(Tipo):
    """Lo que un hilo espera de la persona (su atención en «espera»): `permiso:<hilo>`, de solo lectura.

    Es la solicitud de permiso de primitivas.md («Permiso»), en su primer paso: dice qué hilo espera, desde
    cuándo y, si su agente lo dijo, qué pide (Estado.espera, que anota el gancho del agente). Todavía no se
    contesta desde aquí: se contesta en el hilo (`telar ir <hilo>`), y por eso no tiene acciones. Su id es el
    del hilo, porque un hilo espera una cosa a la vez; cuando haya una solicitud con su propio id y su
    decisión, `permiso:<hilo>` seguirá siendo «la que espera ahora» (docs/propuestas/permisos.md)."""

    nombre = "permiso"
    descripcion = "lo que un hilo espera de la persona (un permiso, una pregunta): desde cuándo y qué pide; solo lectura"

    def ver(self, ctx, d):
        j, maquina = Hilo().buscar(ctx, Direccion("hilo", d.id, d.maquina))
        nombre = j["nombre"]
        if j.get("atencion") != "espera":
            estado = {"trabajando": "está trabajando", "termino": "terminó su turno"}.get(str(j.get("atencion")), "no está esperando")
            raise ErrorDeServicio(f"«{nombre}» no espera nada de nadie: {estado} (telar objeto hilo:{_escapar(nombre)})", 404)
        desde = str(j.get("atencion_desde") or "")
        # lo que pide lo anota el gancho de esta máquina; de un hilo de otra, se sabe que espera y desde cuándo
        pide, clase, preguntas, pid = _lo_que_pide(ctx.config, nombre) if not maquina else ("", "", [], "")
        campos = {k: v for k, v in (("hilo", nombre), ("desde", desde), ("pide", pide), ("clase", clase),
                                     ("preguntas", preguntas), ("pregunta", pid),
                                     ("contestar", f"en el hilo: telar ir {nombre}")) if v}
        return Objeto(direccion=direccion_de("permiso", nombre, maquina), tipo="permiso", id=nombre,
                      titulo=_titulo_espera(nombre, pide, clase, preguntas), estado="pendiente",
                      resumen=_opciones(preguntas) if preguntas else pide, campos=campos,
                      enlaces=_enlaces_hilo(j, maquina), version=desde, maquina=maquina)

    def hacer(self, ctx, d, accion, params, version=""):
        raise ErrorDeServicio(f"«{d}» no tiene acciones: si es una pregunta en vivo, telar contestar {d}; un permiso del "
                              f"motor, en su hilo (telar ir {d.id})", 404)

    def contestar(self, ctx, d, opcion="", texto="", version="", extra=None):
        """La pregunta en vivo de un hilo (su agente preguntó con opciones): se le entrega a su diálogo, como desde la
        vista conversación. Con una pregunta, `opcion` o `texto`; con varias, `extra["respuestas"]` ({pregunta:
        respuesta}). El permiso del motor no se contesta aquí: es de la terminal (docs/propuestas/permisos.md)."""
        from telar.servicios import historias

        extra = extra or {}
        respuestas = extra.get("respuestas") if isinstance(extra.get("respuestas"), dict) else None
        pid = str(extra.get("pregunta") or "")
        if d.maquina and respuestas and pid:
            # de otra máquina no se sabe qué pregunta (su foto no lo dice): quien la vio en el hilo trae su id
            r = historias.responder(ctx, d.id, pid, {str(k): str(v) for k, v in respuestas.items()}, maquina=d.maquina)
            return self._contestado(d, "", "", r.model_dump())
        if d.maquina:
            raise ErrorDeServicio(f"«{d}» es de otra máquina: contéstala con sus respuestas y el id de su pregunta "
                                  f"(extra: respuestas, pregunta), o en su hilo (telar ir {d.id})", 409)
        _, _, preguntas, pid = _lo_que_pide(ctx.config, d.id)
        if not preguntas:
            raise ErrorDeServicio(f"«{d}» es un permiso del motor (o no dice qué pide): se contesta en su terminal, "
                                  f"telar ir {d.id}", 409)
        if respuestas is None:
            if len(preguntas) > 1:
                raise ErrorDeServicio(f"«{d}» trae {len(preguntas)} preguntas: contéstalas juntas, una respuesta por "
                                      "pregunta (extra: respuestas)", 422)
            e = self._espera({"nombre": d.id, "atencion_desde": ""}, "", "", "pregunta", preguntas, pid)
            o = _pedir_opcion(e, opcion, texto)
            respuestas = {preguntas[0].get("pregunta", ""): o.texto if o is not None else texto.strip()}
        r = historias.responder(ctx, d.id, pid, {str(k): str(v) for k, v in respuestas.items()})
        return self._contestado(d, opcion, texto, r.model_dump())

    @staticmethod
    def _contestado(d, opcion: str, texto: str, r: dict) -> Contestado:
        if r.get("por") == "terminal":
            dice = "ya la habían contestado en la terminal"
        elif not r.get("tomada"):
            dice = "quedó en camino: el agente todavía no la toma (si sigue abierta, vuelve a contestarla)"
        else:
            dice = "respondida: el agente sigue"
        return Contestado(direccion=str(d), opcion=opcion, texto=texto, dice=dice,
                          a=direccion_de("hilo", d.id, d.maquina), resultado=r)

    def esperando(self, ctx):
        """Los hilos vivos cuyo agente espera a la persona: los de aquí, con lo que pide y la pregunta en vivo si la
        hay; los de las otras máquinas en línea, con lo que publicó cada una (que espera y desde cuándo)."""
        from telar import bus as mod_bus
        from telar import espejo
        from telar.ordenes import _comun

        salida = []
        tel = _comun.tejer(ctx, con_ficha=False)
        for h in tel.hilos:
            # una ventana de aquí de un hilo de otra máquina: lo cuenta la foto de esa máquina, abajo
            if h.remoto or h.atencion.value != "espera" or not tel.vivo(h):
                continue
            salida.append(self._espera(_comun.json_hilo(h, tel, con_ficha=False), "", *_lo_que_pide(ctx.config, h.nombre)))
        if not mod_bus.hay_bus(ctx.config):
            return salida
        yo = mod_bus.maquina(ctx.config)
        for foto in espejo.leer_todos(ctx.config):
            # de una máquina que dejó de publicar no se sabe si sigue esperando: no se muestra un fantasma
            if not foto.get("en_linea") or foto.get("nombre") == yo:
                continue
            for j in foto.get("hilos") or []:
                if isinstance(j, dict) and not j.get("remoto") and j.get("atencion") == "espera" and j.get("vivo"):
                    salida.append(self._espera(j, foto["nombre"], "", "", [], ""))
        return salida

    def _espera(self, j: dict, maquina: str, pide: str, clase: str, preguntas: list, pid: str = "") -> Espera:
        nombre = j["nombre"]
        # `pregunta`: el id de la pregunta en vivo, para contestarla desde la bandeja (POST /hilos/responder)
        campos = {k: v for k, v in (("hilo", nombre), ("pide", pide), ("preguntas", preguntas), ("pregunta", pid)) if v}
        # en la forma común, las opciones de la primera pregunta (con varias, se contestan juntas: `campos.preguntas`)
        primera = (preguntas[0].get("opciones") or []) if preguntas else []
        opciones = [Opcion(id=str(o.get("etiqueta", "")), texto=str(o.get("etiqueta", "")), nota=_corto(o.get("descripcion", ""), 200))
                    for o in primera if isinstance(o, dict) and o.get("etiqueta")]
        return forma_comun(Espera(
            direccion=direccion_de("permiso", nombre, maquina), tipo="permiso",
            clase="pregunta" if clase == "pregunta" else "permiso", desde=momento(j.get("atencion_desde")),
            titulo=_titulo_espera(nombre, pide, clase, preguntas),
            resumen=_corto(_opciones(preguntas) if preguntas else pide), enlaces=_enlaces_hilo(j, maquina),
            maquina=maquina, campos=campos, opciones=opciones, libre=bool(preguntas),
            destraba=f"el agente de «{nombre}» sigue con su turno", sobre=direccion_de("hilo", nombre, maquina),
            # el permiso del motor (y lo que no dice qué pide) se contesta en su terminal
            contestable=bool(preguntas)))


def _lo_que_pide(config, hilo: str) -> tuple[str, str, list, str]:
    """(lo que pide, su clase, las preguntas en vivo, el id de esa pregunta) de un hilo de esta máquina que espera: lo
    que anotó el gancho (Estado.espera) y, si su agente le preguntó con opciones y el diálogo sigue abierto
    (mod/pregunta.json, telar.historia), esas preguntas, como las lee `telar hilo leer`, y la clase es `pregunta`."""
    from telar import estado as mod_estado
    from telar import historia

    e = mod_estado.abrir(config).espera(hilo) or {}
    pide, clase = str(e.get("pide") or ""), str(e.get("clase") or "")
    abierta = historia.pregunta_abierta(config, hilo)
    preguntas, pid = [], ""
    if abierta:
        from telar.agente.claude_code import _pregunta

        preguntas = _pregunta(str(abierta.get("id", "")), abierta.get("preguntas"), None, "pendiente")["preguntas"]
        if preguntas:
            clase, pid = "pregunta", str(abierta.get("id", ""))
    return pide, clase, preguntas, pid


def _titulo_espera(nombre: str, pide: str, clase: str, preguntas: list) -> str:
    if preguntas and preguntas[0].get("pregunta"):
        return preguntas[0]["pregunta"]
    return pide or (f"«{nombre}» te espera" if clase != "pregunta" else f"«{nombre}» te pregunta algo")


def _opciones(preguntas: list) -> str:
    """Las opciones de la primera pregunta, en una línea («Oscura · Clara»), y cuántas preguntas más hay."""
    if not preguntas:
        return ""
    texto = " · ".join(o.get("etiqueta", "") for o in preguntas[0].get("opciones") or [] if o.get("etiqueta"))
    if len(preguntas) > 1:
        texto += f" (y {len(preguntas) - 1} pregunta{'s' if len(preguntas) > 2 else ''} más)"
    return texto.strip()


def _enlaces_hilo(j: dict, maquina: str) -> list[str]:
    enlaces = [direccion_de("hilo", j["nombre"], maquina)]
    if j.get("relativa") and j.get("relativa") not in (".", ""):
        enlaces.append(direccion_de("proyecto", j["relativa"]))
    return enlaces


class Mensaje(Tipo):
    """Un mensaje entre hilos, del registro del bus (telar.bus.registro): `mensaje:<id>`, de solo lectura. Uno
    retenido (un freno cortó su cadena: telar.cadenas) no espera a la persona: es un mecanismo, no una decisión suya. Le
    aparece como aviso en la franja, y si quiere hace algo: `telar contestar mensaje:<id> soltar` (reanuda la cadena: sale)
    o `descartar` (no sale, y a quien lo mandó le llega un aviso)."""

    nombre = "mensaje"
    descripcion = "un mensaje entre hilos (telar mensaje): de quién, para quién, su texto y si salió o quedó retenido; solo lectura"

    #: cuántos mensajes del registro se miran: los mismos que mira `telar mensaje --soltar` (y `--retenidos`)
    REGISTRO = 500

    def _registro(self, ctx) -> list[dict]:
        from telar import bus as mod_bus

        if not mod_bus.hay_bus(ctx.config):
            raise ErrorDeServicio("no hay bus ([bus] en la configuración): sin bus no hay mensajes entre hilos", 404)
        try:
            # por partes: `telar serve` pregunta seguido (el número de la barra), y del bus pide solo lo nuevo
            return mod_bus.registro_al_dia(ctx.config, self.REGISTRO)
        except mod_bus.ErrorDeBus as e:
            raise ErrorDeServicio(str(e), 502) from e

    def ver(self, ctx, d):
        from telar.ordenes.mensaje import retenidos

        lista = self._registro(ctx)
        m = next((x for x in reversed(lista) if x.get("id") == d.id), None)
        if m is None:
            raise ErrorDeServicio(f"no hay un mensaje {d.id} entre los últimos {self.REGISTRO} del registro", 404)
        retenido = any(x.get("id") == d.id for x in retenidos(lista))
        campos = {k: m[k] for k in ("de", "para", "modo", "creado", "saltos", "motivo", "corte", "encargo", "plazo",
                                    "descartado", "descartado_por") if m.get(k) not in (None, "")}
        if retenido:
            campos["soltar"] = f"telar contestar mensaje:{d.id} soltar"
            campos["descartar"] = f"telar contestar mensaje:{d.id} descartar"
        elif m.get("estado") != "descartado":
            campos.pop("motivo", None)  # se soltó: el motivo era el de la retención
            campos.pop("corte", None)
        return Objeto(direccion=direccion_de("mensaje", d.id), tipo="mensaje", id=d.id, titulo=self._titulo(m),
                      estado="retenido" if retenido else str(m.get("estado") or "enviado"),
                      resumen=_corto(m.get("texto", ""), 400), campos=campos, enlaces=self._enlaces(m))

    def _espera(self, m: dict) -> Espera:
        """Lo que se contesta de un retenido, en la forma de siempre (`contestar`); no va en `telar esperas`."""
        para = str(m.get("para") or "?")
        return forma_comun(Espera(
            direccion=direccion_de("mensaje", m["id"]), tipo="mensaje", clase="retenido",
            desde=momento(m.get("creado")), titulo=self._titulo(m), resumen=_corto(m.get("texto", "")),
            enlaces=self._enlaces(m),
            campos={k: m[k] for k in ("de", "para", "motivo", "modo", "encargo", "texto") if m.get(k)},
            opciones=[Opcion(id="soltar", texto="soltarlo", nota=f"le llega a «{para}»"),
                      Opcion(id="descartar", texto="descartarlo", nota=f"no sale; a «{m.get('de') or '?'}» le llega un aviso")],
            destraba=f"soltarlo se lo entrega a «{para}»"))

    def contestar(self, ctx, d, opcion="", texto="", version="", extra=None):
        """Un retenido: `soltar` lo manda, `descartar` lo deja en el registro sin salir (y avisa a quien lo mandó). Lo
        decide la persona: si contesta un agente (`por`), 403."""
        from telar.ordenes.mensaje import retenidos
        from telar.servicios import mensajes

        por = str((extra or {}).get("por") or "")
        mensajes.solo_la_persona(d.id, por)
        m = next((x for x in retenidos(self._registro(ctx)) if x.get("id") == d.id), None)
        if m is None:
            raise ErrorDeServicio(f"«{d}» ya no está retenido (se soltó o se descartó), o no está entre los últimos "
                                  f"{self.REGISTRO} del registro", 409)
        o = _pedir_opcion(self._espera(m), opcion, texto)
        if o.id == "soltar":
            r = mensajes.soltar(ctx, d.id, por=por).model_dump()
            return Contestado(direccion=str(d), opcion=o.id, dice=f"soltado: va a «{m.get('para', '')}»",
                              a=direccion_de("hilo", str(m.get("para", ""))), resultado=r)
        from telar import bus as mod_bus

        # así queda anotado quién lo descartó
        quien = f"{mod_bus.persona(ctx.config)}@{mod_bus.maquina(ctx.config)}" if mod_bus.hay_bus(ctx.config) else ""
        r = mensajes.descartar(ctx, d.id, quien=quien, por=por).model_dump()
        return Contestado(direccion=str(d), opcion=o.id, dice="descartado: no sale",
                          a=direccion_de("hilo", str(m.get("de", ""))), resultado=r)

    @staticmethod
    def _titulo(m: dict) -> str:
        return f"«{m.get('de') or '?'}» → «{m.get('para') or '?'}»"

    @staticmethod
    def _enlaces(m: dict) -> list[str]:
        # a quién iba primero: es donde llega si se suelta
        enlaces = [direccion_de("hilo", x) for x in dict.fromkeys((m.get("para", ""), m.get("de", ""))) if x]
        if m.get("encargo"):
            enlaces.append(direccion_de("encargo", str(m["encargo"])))
        return enlaces


class DeModulo(Tipo):
    """Un tipo que trae un módulo: `ver` y sus acciones son consultas suyas (telar.servicios.modulos)."""

    def __init__(self, modulo: str, nombre: str, ver: str, acciones: tuple, descripcion: str, esperando: str = "",
                 listar: str = "", plural: str = "", campos: tuple = (), editar: str = ""):
        self.modulo, self.nombre, self._ver, self._acciones, self.descripcion = modulo, nombre, ver, acciones, descripcion
        self._esperando, self._listar = esperando, listar
        #: la consulta que guarda lo que la persona corrige de su entregable (`editar` en su [objetos.X])
        self._editar = editar
        #: los campos que declara su manifiesto ([objetos.X.campos.Y], telar.campos.Campo)
        self._campos = tuple(campos)
        #: cómo se llaman los suyos juntos, en una lista (`plural` en su [objetos.X]); sin él, el tipo
        self.plural = plural or nombre

    @property
    def lista(self) -> bool:
        return bool(self._listar)

    def _consultar(self, ctx, verbo, params, maquina, por=""):
        from telar.servicios import modulos

        return modulos.consultar(ctx, self.modulo, verbo, params, maquina, por=por)

    def ver(self, ctx, d):
        r = self._consultar(ctx, self._ver, {"id": d.id}, d.maquina)
        # si el módulo vive en otra máquina, por el bus vuelve el objeto entero, con su `maquina`: vale la de la dirección
        datos = {k: v for k, v in r.items()
                 if k in Objeto.model_fields and k not in ("direccion", "tipo", "id", "maquina", "editables")}
        datos.setdefault("acciones", [{"nombre": a} for a in self._acciones])
        o = Objeto(direccion=str(d), tipo=self.nombre, id=d.id, maquina=d.maquina, **datos)
        if self._campos:
            from telar import campos as mod_campos

            o.editables = mod_campos.de_modulo(ctx, self._campos, o.campos)
        return o

    def entregable(self, ctx, d):
        """Lo que su `ver` da en `entregable`, con la versión del objeto."""
        from telar.decisiones import entregable

        o = self.ver(ctx, d)
        return entregable.de_modulo(str(d), o.titulo, o.version, o.entregable, edita=bool(self._editar))

    def editar(self, ctx, d, campos, version, por):
        """Su consulta `editar` ([objetos.X] editar = "<orden>"): recibe {id, campos, version, por} y da {id?, version, nota?}:
        el id de ahora, si al editarlo cambió. El `por` lo fija telar, y es siempre `persona`; sin la versión de ahora, no se
        sabría qué se aprobó (502)."""
        from telar.decisiones import entregable

        if not self._editar:
            raise ErrorDeServicio(f"«{self.nombre}» (del módulo {self.modulo}) no dice cómo se edita", 403)
        r = self._consultar(ctx, self._editar, {"id": d.id, "campos": campos, "version": version}, d.maquina, por=por)
        if not str(r.get("version") or ""):
            raise ErrorDeServicio(f"{self.modulo} {self._editar}: no dio la versión nueva", 502)
        return entregable.Editado(direccion=direccion_de(self.nombre, str(r.get("id") or d.id), d.maquina),
                                  version=str(r["version"]), nota=str(r.get("nota") or "")[:300])

    def cambiar(self, ctx, d, campo, valor, version="", *, diferido=True):
        """Su consulta `escribir` ([objetos.X.campos.Y]): recibe {id, campo, valor, version} y da lo escrito: {valor?,
        antes?, version?, cambio?}. El valor se revisa antes contra la declaración (422), y lo que no tiene `escribir`
        no se cambia (403). El módulo escribe lo suyo y su commit es suyo."""
        from telar import campos as mod_campos

        c = next((x for x in self._campos if x.clave == campo), None)
        if c is None:
            raise ErrorDeServicio(f"«{self.nombre}» no tiene un campo «{campo}» que se cambie"
                                  + (f": {', '.join(x.clave for x in self._campos)}" if self._campos else ""), 404)
        if c.manda or not c.escribir:
            raise ErrorDeServicio(f"{c.nombre or c.clave}: " + (f"lo manda {c.manda}: se cambia allá" if c.manda
                                                                 else "su módulo no dice cómo se escribe"), 403)
        v = mod_campos.valor_de(c, valor)
        r = self._consultar(ctx, c.escribir, {"id": d.id, "campo": campo, "valor": v, "version": version}, d.maquina)
        antes = str(r.get("antes", "") or "")
        return Cambiado(direccion=str(d), campo=campo, valor=str(r.get("valor", v)), antes=antes,
                        version=str(r.get("version", "") or ""), cambio=bool(r.get("cambio", True)))

    def listar(self, ctx):
        """Su consulta `listar` ([objetos.X] listar = "<orden>"): recibe {"tipo": …} y da {"objetos": [{id, titulo,
        estado, resumen, campos, enlaces, acciones, version}], "fallas"?: […]}, cada uno como lo da su `ver`. telar pone
        la dirección y el tipo, y sin `acciones`, las del tipo. Lo que no tiene id, o no tiene la forma de un objeto, va
        a `fallas`; si la respuesta no tiene esa forma, es una falla del módulo (502)."""
        from pydantic import ValidationError

        if not self._listar:
            return super().listar(ctx)
        r = self._consultar(ctx, self._listar, {"tipo": self.nombre}, "")
        lista = r.get("objetos")
        if not isinstance(lista, list):
            raise ErrorDeServicio(f"{self.modulo} {self._listar}: se esperaba {{\"objetos\": […]}}", 502)
        fallas = [str(f) for f in r["fallas"] if isinstance(f, str)] if isinstance(r.get("fallas"), list) else []
        salida = []
        for i, o in enumerate(lista):
            ident = str(o.get("id") or "").strip() if isinstance(o, dict) else ""
            if not ident:
                fallas.append(f"{self.modulo} {self._listar}: el {i + 1}.º no trae id")
                continue
            datos = {k: v for k, v in o.items() if k in Objeto.model_fields and k not in ("direccion", "tipo", "id", "maquina")}
            datos.setdefault("acciones", [{"nombre": a} for a in self._acciones])
            datos.pop("editables", None)
            try:
                salida.append(Objeto(direccion=direccion_de(self.nombre, ident), tipo=self.nombre, id=ident, **datos))
                if self._campos:
                    from telar import campos as mod_campos

                    salida[-1].editables = mod_campos.de_modulo(ctx, self._campos, salida[-1].campos)
            except ValidationError as e:
                fallas.append(f"{direccion_de(self.nombre, ident)}: no tiene la forma de un objeto "
                              f"({e.errors()[0].get('loc', ('?',))[0]})")
        return Objetos(tipo=self.nombre, objetos=salida, fallas=fallas)

    def hacer(self, ctx, d, accion, params, version=""):
        if accion not in self._acciones:
            raise ErrorDeServicio(f"«{self.nombre}» no tiene la acción «{accion}»: {', '.join(self._acciones) or 'ninguna'}", 404)
        r = self._consultar(ctx, accion, {"id": d.id, **params, **({"version": version} if version else {})}, d.maquina)
        return Hecho(direccion=str(d), accion=accion, resultado=r)

    def esperando(self, ctx):
        """Su consulta `esperando` ([objetos.X] esperando = "<orden>"): recibe {} y da {"esperas": [{id, clase,
        desde, titulo, resumen, enlaces, campos, opciones, recomendada, libre, destraba, vence, sobre}]}. telar pone la
        dirección y el tipo; sin `clase`, la del tipo. Lo de la forma común (`opciones`, `recomendada`, `vence`) se toma
        de `campos` si no viene arriba, como lo daba el módulo de preguntas. Lo que no tiene id se deja fuera; si la
        respuesta no tiene esa forma, es una falla del módulo."""
        if not self._esperando:
            return []
        r = self._consultar(ctx, self._esperando, {}, "")
        lista = r.get("esperas")
        if not isinstance(lista, list):
            raise ErrorDeServicio(f"{self.modulo} {self._esperando}: se esperaba {{\"esperas\": […]}}", 502)
        salida = []
        for e in lista:
            if not isinstance(e, dict) or not str(e.get("id") or "").strip():
                continue
            enlaces = [str(x) for x in e.get("enlaces") or [] if isinstance(x, str)] \
                if isinstance(e.get("enlaces"), list) else []
            campos = e["campos"] if isinstance(e.get("campos"), dict) else {}
            salida.append(forma_comun(Espera(
                direccion=direccion_de(self.nombre, str(e["id"]).strip()), tipo=self.nombre,
                clase=_corto(e.get("clase") or self.nombre, 40), desde=momento(e.get("desde")),
                titulo=_corto(e.get("titulo") or "", 200), resumen=_corto(e.get("resumen") or ""),
                # el mundo, si el módulo lo dice (arriba o en sus `campos`); si no, lo pone quien las junta
                mundo=_corto(str(e.get("mundo") or campos.get("mundo") or ""), 60),
                enlaces=enlaces[:10], campos=campos, **comun_de_modulo(e, campos))))
        return salida

    def contestar(self, ctx, d, opcion="", texto="", version="", extra=None):
        """Su acción `contestar` (recibe {id, opcion, texto, version, por, …}); si no la declara, `responder`, como la
        pregunta del repositorio de antes (recibe {id, opcion, texto, version}). Sin ninguna de las dos, no se contesta
        desde aquí (404). `por` dice quién contesta: `persona`, o `hilo:<X>` si lo corre un agente; lo que sale al mundo
        (un borrador) se niega si no es la persona."""
        extra = dict(extra or {})
        por = str(extra.get("por") or "")
        if "contestar" in self._acciones:
            verbo, params = "contestar", {**extra, "id": d.id, "opcion": opcion, "texto": texto, "version": version}
        elif "responder" in self._acciones:
            verbo, params = "responder", {"id": d.id, **({"opcion": opcion} if opcion else {"texto": texto}),
                                           **({"version": version} if version else {})}
        else:
            raise ErrorDeServicio(f"«{self.nombre}» (del módulo {self.modulo}) no declara cómo se contesta: su acción "
                                  "«contestar»", 404)
        if not opcion and not texto.strip():
            raise ErrorDeServicio(f"¿qué le contestas a «{d}»? una opción, o --texto …", 422)
        # el `por` va aparte: por el bus viaja fuera de los parámetros, y el nodo de allá lo pone (servicios.modulos)
        r = self._consultar(ctx, verbo, params, d.maquina, por=por if verbo == "contestar" else "")
        r = r if isinstance(r, dict) else {"resultado": r}
        return Contestado(direccion=str(d), opcion=opcion, texto=texto,
                          dice=str(r.get("dice") or r.get("texto") or "contestada: le llega a quien preguntó")[:300],
                          a=str(r.get("a") or ""), resultado=r)


def comun_de_modulo(e: dict, campos: dict) -> dict:
    """Lo de la forma común que trae la espera de un módulo: arriba, o (lo de antes) en sus `campos`."""
    def de(clave):
        v = e.get(clave)
        return v if v not in (None, "", []) else campos.get(clave)

    opciones = []
    for o in de("opciones") or []:
        if isinstance(o, dict) and str(o.get("id") or "").strip():
            opciones.append(Opcion(id=str(o["id"]).strip(), texto=_corto(o.get("texto") or o["id"], 200),
                                   nota=_corto(o.get("nota") or o.get("accion") or "", 200)))
    recomendada = str(de("recomendada") or "") or next(
        (str(o.get("id")) for o in de("opciones") or [] if isinstance(o, dict) and o.get("recomendada") is True), "")
    libre = de("libre")
    return {"opciones": opciones, "recomendada": recomendada,
            # sin decirlo, se contesta con texto si no trae opciones (o si es de las de antes, que lo aceptaban)
            "libre": libre if isinstance(libre, bool) else True,
            "destraba": str(de("destraba") or ""), "vence": str(de("vence") or ""), "sobre": str(e.get("sobre") or ""),
            "via": via_de(e.get("via"))}


class Agente(Tipo):
    """Un agente residente (telar.agentes): `agente:<carpeta>`, o su nombre. Lo que ve es lo que declara su
    agente.toml (o lo de siempre, sin él); su acción es encargarle algo, como `telar mensaje <agente> … --modo encargo`."""

    nombre = "agente"
    descripcion = "un agente residente: para qué es, su modelo, sus hilos; encargarle algo"

    def ver(self, ctx, d):
        from telar import agentes as mod_agentes

        a = next((x for x in mod_agentes.descubrir(ctx.config) if d.id in (x.clave, x.nombre)), None)
        if a is None:
            hay = ", ".join(x.clave for x in mod_agentes.descubrir(ctx.config)) or "ninguno"
            raise ErrorDeServicio(f"no hay un agente «{d.id}» (hay: {hay})", 404)
        return self._objeto(a, self._solos(ctx, [a]))

    def listar(self, ctx):
        """Los agentes residentes, como `telar agentes`."""
        from telar import agentes as mod_agentes

        lista = mod_agentes.descubrir(ctx.config)
        solos = self._solos(ctx, lista)
        return Objetos(tipo=self.nombre, objetos=[self._objeto(a, solos) for a in lista])

    @staticmethod
    def _solos(ctx, lista) -> dict[str, str]:
        """Los que están solo aquí y viven en otra máquina donde no está su carpeta: a esos no se les puede encargar."""
        from telar.servicios import agentes as servicio

        try:
            return servicio.solos_aqui(ctx.config, lista)
        except Exception:  # noqa: BLE001 - sin saberlo, como siempre
            return {}

    @staticmethod
    def _objeto(a, solos: dict[str, str] | None = None) -> Objeto:
        from telar import agentes as mod_agentes

        j = mod_agentes.como_json(a)
        campos = {k: v for k, v in j.items() if k not in ("clave", "nombre", "direccion", "para")
                  and v not in ("", [], {}, None)}
        # a uno que está solo aquí (vive en otra máquina, donde no está su carpeta) no se le ofrece encargar: el encargo
        # quedaría en su casilla sin que nadie lo abra (telar.servicios.encargos lo niega)
        acciones = [] if a.clave in (solos or {}) else [
            Accion(nombre="encargar", descripcion="pedirle algo, en su hilo de siempre, y saber cómo terminó (telar mensaje --modo encargo)", params={"texto": ""})]
        return Objeto(direccion=j["direccion"], tipo="agente", id=a.clave, titulo=a.nombre,
                      estado="residente" if a.residente else "no residente", resumen=a.para, campos=campos,
                      enlaces=[direccion_de("hilo", a.nombre)], acciones=acciones)

    def hacer(self, ctx, d, accion, params, version=""):
        if accion != "encargar":
            raise ErrorDeServicio(f"un agente no tiene la acción «{accion}»: encargar", 404)
        from telar.servicios import encargos

        texto = str(params.get("texto", "")).strip()
        if not texto:
            raise ErrorDeServicio("encargar: ¿qué le encargas? params {\"texto\": …}", 422)
        r = encargos.encargar(ctx, self.ver(ctx, d).id, texto)
        return Hecho(direccion=str(d), accion=accion, resultado=r.model_dump(mode="json"))


class Interlocutor(Tipo):
    """El agente con que la persona habla en un mundo (`[mundos.<n>] interlocutor`, telar.mundos.interlocutor):
    `interlocutor:trabajo`, o `interlocutor:` a secas, el del mundo que rige por horario (la página usa el que tiene
    puesto). Es otro nombre de su hilo: verlo y lo que se le hace son los de `hilo:<agente>`, y si todavía no tiene
    hilo, los de `agente:<carpeta>`."""

    nombre = "interlocutor"
    descripcion = "el agente con que se habla en un mundo (interlocutor:trabajo; interlocutor:, el del que rige): es su hilo"

    @staticmethod
    def quien(ctx, d: Direccion):
        """El agente (telar.mundos.Interlocutor); 404 con lo que falta, si ese mundo no tiene."""
        from telar import mundos

        try:
            return mundos.interlocutor(ctx.config, d.id)
        except LookupError as e:
            raise ErrorDeServicio(str(e), 404) from None

    def ver(self, ctx, d):
        q = self.quien(ctx, d)
        try:
            return Hilo().ver(ctx, Direccion("hilo", q.nombre))
        except ErrorDeServicio as e:
            if e.codigo != 404:
                raise
        return Agente().ver(ctx, Direccion("agente", q.clave))

    def hacer(self, ctx, d, accion, params, version=""):
        suya = leer(self.ver(ctx, d).direccion)
        return _tipo(ctx, suya).hacer(ctx, suya, accion, params, version)


class Encargo(Tipo):
    """Un encargo (telar.encargo): `encargo:e-1a2b3c4d`. Vive en la máquina de quien lo hace; desde otra se le pide
    a esa (el pedido `encargo` del nodo), que es la de su `@máquina`, la de la nota de quien lo mandó o la del hilo
    al que se mandó. Mientras no llega, quien lo mandó lo ve en camino, con lo que anotó al mandarlo."""

    nombre = "encargo"
    descripcion = "un encargo a un hilo (telar mensaje --modo encargo): quién lo pidió, en qué va y cómo terminó"

    def _objeto(self, ctx, e: dict, maquina: str = "", en_camino: bool = False) -> Objeto:
        from telar import encargo

        campos = {k: e[k] for k in ("de", "para", "responder_a", "plazo", "resultado", "rechazado", "creado",
                                     "actualizado", "historia", "mensaje") if e.get(k) not in (None, "", [], False)}
        if encargo.vencido(e):
            campos["vencido"] = True
        if en_camino and e.get("descartado"):
            # la persona descartó el mensaje retenido (telar mensaje --descartar): no sale nunca
            campos.update({k: str(e[k]) for k in ("descartado", "descartado_por") if e.get(k)})
        elif en_camino and e.get("retenido"):
            # no salió: no va en camino hasta que la persona lo suelte (telar mensaje --soltar)
            campos["retenido"] = str(e["retenido"])
        elif en_camino:
            campos["en_camino"] = True
        enlaces = [direccion_de("hilo", x) for x in dict.fromkeys((e.get("para", ""), e.get("responder_a", ""))) if x]
        enlaces += [str(x) for x in buscar(ctx, str(e.get("texto", ""))) if x.tipo != "encargo"][:10]
        acciones = [] if en_camino else [
            Accion(nombre=n, descripcion=encargo.ACCIONES[n][0], params=dict(encargo.ACCIONES[n][1]))
            for n in encargo.acciones_de(e)]
        texto = " ".join(str(e.get("texto", "")).split())
        return Objeto(direccion=direccion_de("encargo", e["id"]), tipo="encargo", id=e["id"], titulo=texto[:80],
                      estado=str(e.get("estado", "pedido")), resumen=texto[:400], campos=campos, enlaces=enlaces,
                      acciones=acciones, version="" if en_camino else encargo.version(e),
                      maquina=maquina or str(e.get("maquina", "")))

    def _donde(self, ctx, d: Direccion) -> tuple[str, dict | None]:
        """(la máquina donde buscarlo, la nota de quien lo mandó) de uno que no está aquí."""
        from telar import bus as mod_bus
        from telar import encargo

        nota = encargo.enviado(ctx.config, d.id)
        maquina = d.maquina or (nota or {}).get("maquina", "")
        if not maquina and nota and nota.get("para") and mod_bus.hay_bus(ctx.config):
            maquina = mod_bus.maquina_de(ctx.config, nota["para"])
        return maquina, nota

    def _de_otra(self, ctx, d: Direccion, pedido: dict):
        """Lo que responde la máquina donde vive: (respuesta, máquina, nota), o levanta ErrorDeServicio. La
        respuesta es None si allá no está (todavía) y hay nota de quien lo mandó."""
        from telar import bus as mod_bus

        aqui = mod_bus.maquina(ctx.config) if mod_bus.hay_bus(ctx.config) else ""
        maquina, nota = self._donde(ctx, d)
        if not maquina or maquina == aqui or not mod_bus.hay_bus(ctx.config):
            if nota is not None:
                return None, maquina, nota
            raise ErrorDeServicio(f"no hay un encargo {d.id} aquí, ni se sabe de qué máquina es (encargo:{d.id}@máquina)", 404)
        r = mod_bus.pedir(ctx.config, maquina, "encargo", {"id": d.id, **pedido}, espera=20)
        if r.get("ok"):
            return r, maquina, nota
        if r.get("codigo") == 404 and nota is not None and not pedido.get("accion"):
            return None, maquina, nota  # todavía no lo recoge su nodo
        raise ErrorDeServicio(r.get("error") or f"{maquina} no respondió", int(r.get("codigo") or 502))

    def ver(self, ctx, d):
        from telar import encargo

        e = encargo.leer(ctx.config, d.id) if encargo.FORMA_ID.fullmatch(d.id) else None
        if e is None and not encargo.FORMA_ID.fullmatch(d.id):
            raise ErrorDeServicio(f"«{d.id}» no es el id de un encargo: e- y ocho cifras hex (encargo:e-1a2b3c4d)", 404)
        if e is not None:
            return self._objeto(ctx, e)
        r, maquina, nota = self._de_otra(ctx, d, {})
        if r is None:
            # en camino: lo que anotó quien lo mandó; si se descartó antes de salir, ya no va a llegar
            estado = "cancelado" if nota.get("descartado") else "pedido"
            return self._objeto(ctx, {**nota, "estado": estado}, maquina, en_camino=True)
        return self._objeto(ctx, r["encargo"], maquina)

    def hacer(self, ctx, d, accion, params, version=""):
        from telar import encargo
        from telar.ordenes.mensaje import remitente

        quien = remitente(ctx)
        if encargo.leer(ctx.config, d.id) is not None:
            try:
                e = encargo.hacer(ctx, d.id, accion, params, version_leida=version, quien=quien)
            except encargo.ErrorDeEncargo as ex:
                raise ErrorDeServicio(str(ex), ex.codigo) from ex
            return Hecho(direccion=str(d), accion=accion, objeto=self._objeto(ctx, e))
        if not encargo.FORMA_ID.fullmatch(d.id):
            raise ErrorDeServicio(f"«{d.id}» no es el id de un encargo: e- y ocho cifras hex (encargo:e-1a2b3c4d)", 404)
        r, maquina, _ = self._de_otra(ctx, d, {"accion": accion, "params": params, "version": version, "quien": quien})
        if r is None:
            raise ErrorDeServicio(f"encargo:{d.id} todavía no llega a su máquina: no se le puede {accion}", 409)
        return Hecho(direccion=str(d), accion=accion, objeto=self._objeto(ctx, r["encargo"], maquina))


class Comentario(Tipo):
    """Un hilo de comentarios sobre un archivo (telar.comentarios): `comentario:docs/x.md#h1`, con la máquina como en un
    archivo (`comentario:servidor:docs/x.md#h1`, o `@servidor`). Lo comentado, dónde está hoy y lo que se respondió;
    responder, resolver y reabrir, como `telar comentarios`."""

    nombre = "comentario"
    descripcion = "un hilo de comentarios sobre un archivo (archivo#h1): lo comentado, dónde está hoy y lo respondido"

    @staticmethod
    def _partir(d: Direccion) -> tuple[str, str]:
        ruta, _, hilo = d.id.rpartition("#")
        if not ruta or not hilo:
            raise ErrorDeServicio(f"«{d}» no nombra un hilo: comentario:<archivo>#h1", 422)
        return (f"{d.maquina}:{ruta}" if d.maquina else ruta), hilo

    def _objeto(self, d: Direccion, c, hilo: str) -> Objeto:
        h = next((x for x in c.hilos if x.id == hilo), None)
        if h is None:
            raise ErrorDeServicio(f"{c.ruta} no tiene un hilo {hilo}", 404)
        donde = "sin ancla" if h.linea is None else f"línea {h.linea}" if h.linea_fin == h.linea else f"líneas {h.linea}–{h.linea_fin}"
        ultimo = h.comentarios[-1] if h.comentarios else None
        campos = {k: v for k, v in (("archivo", c.ruta), ("donde", donde), ("metodo", h.metodo or ""), ("cita", h.cita),
                                     ("hoy_dice", h.actual or ""),
                                     ("comentarios", [f"{x.autor}: {x.cuerpo}" for x in h.comentarios])) if v}
        acciones = [Accion(nombre="responder", descripcion="una respuesta en el hilo", params={"texto": ""})]
        acciones.append(Accion(nombre="resolver", descripcion="está hecho: la respuesta (si va) y el hilo resuelto",
                               params={"texto": ""}) if h.estado == "abierto"
                        else Accion(nombre="reabrir", descripcion="volver a abrirlo", params={"texto": ""}))
        maquina, ruta = c.maquina, c.ruta.split(":", 1)[1] if c.maquina else c.ruta
        return Objeto(direccion=str(d), tipo="comentario", id=d.id, titulo=" ".join(h.cita.split())[:120],
                      estado=h.estado + ("" if h.anclado else " · sin ancla"),
                      resumen=f"{ultimo.autor}: {ultimo.cuerpo}"[:400] if ultimo else "", campos=campos,
                      enlaces=[direccion_de("archivo", ruta, maquina)], acciones=acciones, maquina=maquina,
                      version=f"{h.estado}:{len(h.comentarios)}")

    def ver(self, ctx, d):
        from telar.servicios import comentarios

        ruta, hilo = self._partir(d)
        return self._objeto(d, comentarios.ver_en(ctx, ruta), hilo)

    def hacer(self, ctx, d, accion, params, version=""):
        import os

        from telar.servicios import comentarios

        if accion not in ("responder", "resolver", "reabrir"):
            raise ErrorDeServicio(f"un comentario no tiene la acción «{accion}»: responder, resolver o reabrir", 404)
        ruta, hilo = self._partir(d)
        if version and version != self.ver(ctx, d).version:
            raise ErrorDeServicio(f"«{d}» cambió desde que se leyó: vuelve a mirarlo", 409)
        texto = str(params.get("texto") or "")
        if accion == "responder" and not texto.strip():
            raise ErrorDeServicio("responder: ¿qué? params {\"texto\": …}", 422)
        pedido = comentarios.Pedido(ruta=ruta, accion=accion, hilo=hilo, texto=texto, autor=os.environ.get("TELAR_HILO", ""))
        c = comentarios.hacer_en(ctx, pedido)
        return Hecho(direccion=str(d), accion=accion, objeto=self._objeto(d, c, hilo))


class Concesion(Tipo):
    """Lo que un módulo pidió hacer por su página y la persona todavía no contestó (telar.concesiones, «lo pedido»):
    `concesion:<módulo>/<orden>`. Es una decisión: dejarlo (`concedido`) o no (`negado`). Su diálogo en la página sigue
    saliendo cuando el módulo pide; si se cierra sin contestar, la decisión sigue aquí."""

    nombre = "concesion"
    descripcion = "lo que un módulo pidió hacer por su página (una orden de telar) y espera que lo dejes o no"

    OPCIONES = (Opcion(id="concedido", texto="dejarlo", nota="lo hace ahora y las próximas veces, sin preguntar"),
                Opcion(id="negado", texto="no dejarlo", nota="no lo hace; no se vuelve a preguntar"))

    @staticmethod
    def _partir(d: Direccion) -> tuple[str, str]:
        modulo, _, orden = d.id.partition("/")
        if not modulo or not orden:
            raise ErrorDeServicio(f"«{d}» no es una concesión: se escribe concesion:<módulo>/<orden>", 422)
        return modulo, orden

    def _espera(self, modulo: str, orden: str, p: dict) -> Espera:
        descripcion = str(p.get("descripcion") or orden)
        origen = str(p.get("origen") or "")
        return forma_comun(Espera(
            direccion=direccion_de("concesion", f"{modulo}/{orden}"), tipo="concesion", clase="concesion",
            desde=momento(p.get("desde")), titulo=f"«{modulo}» pide {descripcion}",
            resumen=_corto(f"el módulo «{modulo}» quiere correr «{orden}» desde su página"),
            enlaces=[origen] if origen else [], campos={"modulo": modulo, "orden": orden, "origen": origen},
            opciones=list(self.OPCIONES),
            destraba=f"la página de «{modulo}» hace lo que pidió (o deja de pedirlo)"))

    def ver(self, ctx, d):
        from telar import concesiones

        modulo, orden = self._partir(d)
        p = concesiones.pedidas(ctx.config).get(modulo, {}).get(orden)
        decision = concesiones.decision(ctx.config, modulo, orden)
        if p is None:
            if not decision:
                raise ErrorDeServicio(f"«{modulo}» no ha pedido «{orden}»", 404)
            return Objeto(direccion=str(d), tipo=self.nombre, id=d.id, titulo=f"«{modulo}» · {orden}", estado=decision,
                          campos={"modulo": modulo, "orden": orden, "decision": decision,
                                  "quitar": f"telar modulos permisos {modulo} --quitar {orden}"})
        e = self._espera(modulo, orden, p)
        return Objeto(direccion=str(d), tipo=self.nombre, id=d.id, titulo=e.titulo, estado="pendiente",
                      resumen=e.resumen, campos=e.campos, enlaces=e.enlaces,
                      acciones=[Accion(nombre="contestar", descripcion="dejarlo o no", params={"opcion": ""},
                                       opciones={"opcion": [{"valor": o.id, "nombre": o.texto} for o in self.OPCIONES]})])

    def esperando(self, ctx):
        from telar import concesiones

        instalados = {m.nombre for m in getattr(ctx.config, "modulos", ())}
        if not instalados or not getattr(ctx.config, "estado", None):
            return []  # sin módulos, nadie pide nada
        return [self._espera(modulo, orden, p)
                for modulo, ordenes in concesiones.pedidas(ctx.config).items() if modulo in instalados
                for orden, p in ordenes.items() if isinstance(p, dict) and not concesiones.decision(ctx.config, modulo, orden)]

    def contestar(self, ctx, d, opcion="", texto="", version="", extra=None):
        from telar import concesiones
        from telar.servicios import lienzos

        modulo, orden = self._partir(d)
        p = concesiones.pedidas(ctx.config).get(modulo, {}).get(orden)
        if p is None:
            raise ErrorDeServicio(f"«{d}» no espera nada: «{modulo}» no pidió «{orden}», o ya se contestó", 409)
        o = _pedir_opcion(self._espera(modulo, orden, p), opcion, "")
        lienzos.conceder(ctx, modulo, orden, o.id)
        return Contestado(direccion=str(d), opcion=o.id,
                          dice=f"«{modulo}» {'puede' if o.id == 'concedido' else 'no puede'} {orden} desde su página")


class Ventana(Tipo):
    """Una ventana de un módulo que pide decidir (`decision` en lo que da su consulta de `[ventanas]`, telar.servicios
    .ventanas): `ventana:<módulo>/<id>`. Sale en la página como siempre (su ventana), y además es una decisión de la
    bandeja: sus opciones son botones suyos, y contestarla corre el de la opción elegida."""

    nombre = "ventana"
    descripcion = "una ventana de un módulo que pide decidir algo: su pregunta y sus opciones"

    @staticmethod
    def _partir(d: Direccion) -> tuple[str, str]:
        modulo, _, ident = d.id.partition("/")
        if not modulo or not ident:
            raise ErrorDeServicio(f"«{d}» no es una ventana: se escribe ventana:<módulo>/<id>", 422)
        return modulo, ident

    @staticmethod
    def _espera(v: dict) -> Espera:
        dec = v["decision"]
        return forma_comun(Espera(
            direccion=direccion_de("ventana", f"{v['modulo']}/{v['id']}"), tipo="ventana", clase="ventana",
            desde=momento(v.get("desde")), titulo=_corto(dec.get("pregunta") or v.get("titulo") or "", 200),
            resumen=_corto(v.get("ayuda") or (v.get("lineas") or [{}])[-1].get("texto", "")),
            mundo=str(v.get("mundo") or ""), campos={"modulo": v["modulo"], "ventana": v["id"], "titulo": v.get("titulo", "")},
            opciones=[Opcion(id=o["id"], texto=o["texto"], nota=o.get("nota", "")) for o in dec["opciones"]],
            recomendada=dec.get("recomendada", ""), libre=dec.get("libre") is not None,
            destraba=dec.get("destraba", ""), vence=dec.get("vence", ""), sobre=dec.get("sobre", "")))

    def _buscar(self, ctx, d) -> dict:
        from telar.servicios import ventanas

        modulo, ident = self._partir(d)
        v = next((x for x in ventanas.decisiones(ctx, releer=True)[0] if x["modulo"] == modulo and x["id"] == ident), None)
        if v is None:
            raise ErrorDeServicio(f"«{d}» no espera nada: el módulo ya no la pide (se contestó, o pasó)", 404)
        return v

    def ver(self, ctx, d):
        v = self._buscar(ctx, d)
        e = self._espera(v)
        return Objeto(direccion=str(d), tipo=self.nombre, id=d.id, titulo=e.titulo, estado="pendiente",
                      resumen=e.resumen, campos=e.campos, version=str(v.get("version") or ""),
                      acciones=[Accion(nombre="contestar", descripcion="una de sus opciones", params={"opcion": ""},
                                       opciones={"opcion": [{"valor": o.id, "nombre": o.texto} for o in e.opciones]})])

    def esperando(self, ctx):
        from telar.servicios import ventanas

        lista, fallas = ventanas.decisiones(ctx)
        salida = [self._espera(v) for v in lista]
        if fallas:
            raise Incompletas(salida, "; ".join(fallas))
        return salida

    def contestar(self, ctx, d, opcion="", texto="", version="", extra=None):
        from telar.servicios import ventanas

        v = self._buscar(ctx, d)
        if version and version != str(v.get("version") or ""):
            raise ErrorDeServicio(f"«{d}» cambió desde que se leyó: vuelve a mirarla", 409)
        dec = v["decision"]
        o = _pedir_opcion(self._espera(v), opcion, texto)
        llamada = next(x for x in dec["opciones"] if x["id"] == o.id)["llamada"] if o is not None else dec["libre"]
        params = dict(llamada["params"])
        if texto.strip():
            # lo escrito va donde lo pide su caja de texto (`libre`), también junto a una opción
            params[llamada.get("campo") or (dec.get("libre") or {}).get("campo") or "texto"] = texto.strip()
        # la llamada es del módulo, y su `por` (si trae uno) no cuenta: va el que fijó telar contestar
        por = str((extra or {}).get("por") or quien_contesta())
        params["por"] = por
        r = ventanas.accion(ctx, v["modulo"], llamada["verbo"], params, por=por)
        return Contestado(direccion=str(d), opcion=o.id if o is not None else "", texto=texto,
                          dice=str((r or {}).get("dice") or "contestada: se lo dije al módulo") if isinstance(r, dict)
                          else "contestada: se lo dije al módulo", resultado=r if isinstance(r, dict) else {})


DE_FABRICA = (Tarea(), Pregunta(), Hilo(), Proyecto(), Archivo(), Agente(), Encargo(), Permiso(), Idea(), Rutina(), Mensaje(),
              Comentario(), Concesion(), Ventana(), Pestana(), Reunion(), Interlocutor(), Capturas())


def tipos(ctx) -> dict[str, Tipo]:
    """Los tipos que hay: los de fábrica y los de los módulos instalados (un módulo no pisa uno de fábrica;
    `telar doctor` avisa del que queda tapado, `doctor._tapados`)."""
    salida = {t.nombre: t for t in DE_FABRICA}
    for m in getattr(ctx.config, "modulos", ()):
        for nombre, o in getattr(m, "objetos", {}).items():
            # `pendiente` sigue nombrando una casilla (`_tipo`): un módulo no se queda con ese nombre
            if nombre not in salida and nombre != CASILLA_ANTES:
                salida[nombre] = DeModulo(m.nombre, nombre, o["ver"], tuple(o.get("acciones", ())), o.get("descripcion", ""),
                                          o.get("esperando", ""), o.get("listar", ""), o.get("plural", ""),
                                          tuple(o.get("campos", ())), o.get("editar", ""))
    return salida


def _tipo(ctx, d: Direccion) -> Tipo:
    # `pendiente:c-1a2b3c` es como se llamaba una casilla, que hoy es una tarea (quien la recibe avisa: `vigente`)
    t = tipos(ctx).get("tarea" if d.tipo == CASILLA_ANTES else d.tipo)
    if t is None:
        raise ErrorDeServicio(f"no hay un tipo «{d.tipo}»: {', '.join(sorted(tipos(ctx)))}", 404)
    return t


def ver(ctx, direccion: str) -> Objeto:
    d = leer(direccion)
    return _tipo(ctx, d).ver(ctx, d)


#: un tipo solo, sin id (`decision`, o `decision:`): la colección de los suyos
_SOLO_TIPO = re.compile(r"(?P<tipo>[a-z0-9][a-z0-9_-]*):?")


def es_tipo(texto: str) -> str:
    """El tipo si `texto` es un tipo solo (`decision` o `decision:`), sin id; "" si no (es una dirección, o nada).
    `interlocutor:` no es una colección, sino la dirección del que toca ahora."""
    m = _SOLO_TIPO.fullmatch(texto.strip())
    return m.group("tipo") if m and m.group("tipo") != Interlocutor.nombre else ""


def _tipo_solo(ctx, tipo: str) -> Tipo:
    nombre = es_tipo(tipo)
    if not nombre:
        raise ErrorDeServicio(f"«{tipo}» no es un tipo: se escribe solo, como tarea: (telar objeto --tipos dice cuáles hay)", 422)
    t = tipos(ctx).get(nombre)
    if t is None:
        raise ErrorDeServicio(f"no hay un tipo «{nombre}»: {', '.join(sorted(tipos(ctx)))}", 404)
    return t


def listar(ctx, tipo: str, *, limite: int = 0, **filtros) -> Objetos:
    """La colección: los objetos de un tipo (`decision`, o `decision:`). 404 si no hay ese tipo o si no lista los suyos.
    `filtros`: los que el tipo entiende (`Tipo.filtros`); los que vienen vacíos no cuentan, y uno que no entiende es un
    422, no una lista sin filtrar. `limite`: a lo más cuántos; los que no caben se cuentan (`Objetos.cortados`)."""
    t = _tipo_solo(ctx, tipo)
    pedidos = {k: v for k, v in filtros.items() if v not in ("", None, False, ()) or (k == "dueno" and v == "")}
    if t.lista and (raros := sorted(set(pedidos) - set(t.filtros))):
        sabe = f"filtra por {', '.join(t.filtros)}" if t.filtros else "no filtra"
        raise ErrorDeServicio(f"«{t.nombre}:» no filtra por {', '.join(raros)}: {sabe}", 422)
    r = t.listar(ctx, **pedidos)
    if limite <= 0 or len(r.objetos) <= limite:
        return r
    vistos, dice = t.cortar(r.objetos, limite)
    return r.model_copy(update={"objetos": vistos, "cortados": len(r.objetos) - len(vistos), "cortadas": dice})


def hacer(ctx, direccion: str, accion: str, params: dict | None = None, version: str = "", *,
          por: str | None = None) -> Hecho:
    """Una acción sobre un objeto. `contestar` es la de toda decisión: va a `contestar`, con `por` (sin él, el de este
    proceso: `quien_contesta`); el `por` de `params` no cuenta."""
    if es_tipo(direccion):
        return _tipo_solo(ctx, direccion).en_coleccion(ctx, accion, dict(params or {}))
    d = leer(direccion)
    if accion == "contestar":
        # el verbo común de toda decisión (`contestar`), también como acción de un objeto
        p = dict(params or {})
        c = contestar(ctx, direccion, str(p.pop("opcion", "") or ""), str(p.pop("texto", "") or ""), version, p, por=por)
        return Hecho(direccion=c.direccion, accion=accion, resultado=c.model_dump(mode="json"))
    params = params or {}
    if d.tipo == "pregunta":
        # quién comenta una decisión, o la contesta con el nombre de antes, tampoco lo dice quien llama
        params = fijar_por(params, por or quien_contesta(), f"{accion} {direccion}")
    return _tipo(ctx, d).hacer(ctx, d, accion, params, version)


def contestar(ctx, direccion: str, opcion: str = "", texto: str = "", version: str = "",
              extra: dict | None = None, *, por: str | None = None) -> Contestado:
    """Contesta una decisión, venga de donde venga (docs/contratos.md, «telar contestar»): el único verbo. Reemplaza a
    `responder` (una tarea, una pregunta del repositorio), a `soltar` (un retenido) y a la respuesta en vivo, que quedan
    como alias. Quién contesta (`por`) lo fija quien la corre: la API, `persona`; sin decirlo, el de este proceso
    (`quien_contesta`: `hilo:<X>` si lo corre un agente). El `por` que traiga `extra` se pisa, nunca se toma."""
    d = leer(direccion)
    extra = fijar_por(dict(extra or {}), por or quien_contesta(), f"contestar {direccion}")
    if extra.get("registrar") and d.tipo != Pregunta.nombre:
        raise ErrorDeServicio(f"solo se registra una decisión sobre una tarea (pregunta:…), no «{direccion}»", 422)
    return _tipo(ctx, d).contestar(ctx, d, opcion, texto, version, extra)


def area_de_antes(direccion: str, accion: str, params: dict) -> bool:
    """Si lo que se pide es crear o editar una tarea con el `area` de antes, que hoy es su `mundo`: se traduce igual
    (telar.mundos.params_de_tarea), y quien lo recibió avisa."""
    d, _, _ = direccion.partition(":")
    return d == "tarea" and accion in ("crear", "editar") and bool(params.get("area")) and "mundo" not in params


def desde_de_antes(direccion: str, accion: str, params: dict) -> bool:
    """Si se crea una tarea diciendo en `desde` de dónde salió, que hoy es `salio_de`: vale igual (telar.tipos.tarea.nueva), y
    quien lo recibió avisa."""
    from telar.tipos.tarea import desde_de_antes as es

    return direccion.partition(":")[0] == "tarea" and accion == "crear" and es(str(params.get("desde") or ""))


def entregable(ctx, direccion: str):
    """Lo que se ve y se corrige de un objeto en la ventana de una decisión (telar.decisiones.entregable.Entregable); None si
    el suyo es solo algo que se abre."""
    d = leer(direccion)
    return _tipo(ctx, d).entregable(ctx, d)


def editar(ctx, direccion: str, campos: dict, version: str, *, por: str):
    """Guarda lo que la persona corrigió de un entregable (telar.decisiones.acciones.editar, que es quien lo pide: siempre
    desde una decisión que lo lleva de material). 403 si no es la persona."""
    if por != "persona":
        raise ErrorDeServicio(f"«{direccion}» lo corrige la persona, no un agente ({por})", 403)
    d = leer(direccion)
    return _tipo(ctx, d).editar(ctx, d, campos, version, por)


def cambiar(ctx, direccion: str, campo: str, valor, version: str = "", *, diferido: bool = True) -> Cambiado:
    """Cambia un campo de un objeto (uno de sus `editables`), con la versión que se leyó (telar.campos). `diferido`:
    el commit espera a que se cierre la ventana de deshacer (la página); sin eso, va ahora (la CLI)."""
    d = leer(direccion)
    return _tipo(ctx, d).cambiar(ctx, d, campo, valor, version, diferido=diferido)


def resolver_conflicto(ctx, direccion: str, campo: str, hacer: str, mano: str, capa: str, version: str = "", *,
                       diferido: bool = True) -> Cambiado:
    """Resuelve el conflicto de un campo en capas, con el par de valores que se vio (telar.capas.resolver)."""
    d = leer(direccion)
    return _tipo(ctx, d).resolver_conflicto(ctx, d, campo, hacer, mano, capa, version, diferido=diferido)
