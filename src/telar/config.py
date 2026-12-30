"""La configuración del usuario: `~/.config/telar/config.toml`.

telar no guarda nada en el repositorio de trabajo salvo lo que el usuario ponga
ahí a propósito. Todo lo que es de esta máquina —qué multiplexor, qué sesión, qué
carpeta se está trabajando, qué proveedores se encienden— vive en un TOML, y todo
tiene un valor por defecto razonable: sin archivo, telar arranca igual.

Orden de precedencia, de más fuerte a más débil:

  1. las variables de entorno (`TELAR_*`), que son para una corrida suelta;
  2. el archivo de configuración;
  3. los valores por defecto de este módulo.

El esquema está documentado en `docs/configuracion.md`, y esa página manda: si
aquí se agrega una clave, allá se escribe.
"""

from __future__ import annotations

import os
import re
import tomllib
from dataclasses import dataclass, field, replace
from pathlib import Path

from telar.horario import Tramo

__all__ = [
    "Intervalos",
    "Proveedor",
    "Config",
    "Mundo",
    "ruta_config",
    "cargar",
    "ErrorDeConfig",
]

#: Multiplexores que telar sabe nombrar. Lo que cada uno puede hacer, en `telar.mux`.
MULTIPLEXORES = ("tmux",)


class ErrorDeConfig(Exception):
    """El archivo de configuración existe pero no se puede usar."""


@dataclass(frozen=True, slots=True)
class Intervalos:
    """Cada cuánto se vuelve a mirar algo, en segundos.

    `foco_maximo` no es un refresco: es el tope que se le pone a un intervalo sin
    cambio de foco al contar tiempo. Nadie avisa "me fui del computador", así que
    una hora de silencio cuenta como una hora y no como la noche entera.
    """

    refresco: float = 1.0
    ficha: float = 60.0
    proveedores: float = 300.0
    foco_maximo: float = 3600.0


@dataclass(frozen=True, slots=True)
class Proveedor:
    """Un proveedor encendido, con lo que él mismo necesite saber.

    telar no interpreta `opciones`: se las pasa tal cual al proveedor al
    construirlo. Ningún proveedor sale de red si no está declarado aquí.
    """

    nombre: str
    activo: bool = True
    opciones: dict[str, object] = field(default_factory=dict)


_DURACION = re.compile(r"(\d+(?:\.\d+)?)\s*(min|d|h|m|s)\s*")


def duracion(valor: object) -> float:
    """Una duración de la configuración, en segundos: «30m», «1h», «1h30m», «90s», «7d», o un número suelto (minutos). 0 (o
    «0») es nada. Lo que no se entiende levanta ValueError, con lo que llegó."""
    if isinstance(valor, bool):
        raise ValueError(f"se esperaba una duración como «30m», llegó {valor!r}")
    if isinstance(valor, (int, float)):
        if valor < 0:
            raise ValueError(f"una duración no es negativa, llegó {valor!r}")
        return float(valor) * 60
    texto = str(valor).strip().lower()
    if texto in ("", "0", "nunca", "no"):
        return 0.0
    if re.fullmatch(r"\d+(?:\.\d+)?", texto):
        return float(texto) * 60
    total, pos = 0.0, 0
    for m in _DURACION.finditer(texto):
        if m.start() != pos:
            break
        total += float(m.group(1)) * {"d": 86400, "h": 3600, "m": 60, "min": 60, "s": 1}[m.group(2)]
        pos = m.end()
    if pos != len(texto) or pos == 0:
        raise ValueError(f"se esperaba una duración como «30m», «1h», «90s» o «7d» (0, nunca), llegó {valor!r}")
    return total


@dataclass(frozen=True, slots=True)
class Hilos:
    """De qué carpetas salen los hilos que abre `tejer`, y cuántos.

    `directorios` vacío es lo de siempre: las unidades del perfil, en el orden en que el
    perfil declara sus arquetipos. Con directorios, solo las unidades que viven dentro de
    alguno, repartidas por turnos en el orden en que se nombran: una de cada carpeta por
    vuelta. `tope` es cuántas abre `tejer` de una vez; las demás se abren a mano.
    """

    directorios: tuple[str, ...] = ()
    tope: int = 8
    #: segundos sin actividad tras los que el nodo duerme a un hilo: cierra su agente y deja su ventana, que lo retoma
    #: al abrirla o al llegarle algo (telar.dormir). 0 es nunca. Se escribe «30m», «1h», «90s» o minutos sueltos
    dormir_tras: float = 30 * 60.0
    #: segundos sin actividad (el último prompt, el último cambio de su agente) tras los que un hilo que ni espera ni
    #: trabaja se pliega en «quietos», en la barra (telar.bandeja). 0 es en cuanto deja de esperar y de trabajar
    quieto_tras: float = 30 * 60.0
    #: segundos sin actividad tras los que el nodo archiva y cierra el hilo de un proyecto, con la copia de su
    #: conversación guardada (telar.archivar). 0 es nunca
    archivar_tras: float = 7 * 86400.0
    #: segundos sin actividad tras los que el hilo de una unidad se retoma con una nota de lo que cambió en ella
    #: (telar.novedades). 0 es nunca
    novedades_tras: float = 86400.0
    #: si el nodo vincula solo, a su unidad, un hilo sin carpeta cuando no hay duda de cuál es (telar.vinculo_solo)
    vincular_solo: bool = True
    #: para saberlo por lo que escribe: cuántas escrituras hacen falta, y cuántas de cada 100 en la misma unidad
    vincular_escrituras: int = 3
    vincular_porcentaje: int = 80


#: las duraciones de `[hilos]`
TIEMPOS_DE_HILOS = ("dormir_tras", "quieto_tras", "archivar_tras", "novedades_tras")

#: lo que flow le decía a Claude al pinchar una reunión, y el punto de partida de telar.
REUNION_POR_DEFECTO = "/preparar-reunion {titulo} (hoy {hora}) · proyecto: {proyecto}"

#: y al pinchar una que ya empezó: procesar lo que se dijo. Supone la skill `/minuta`.
MINUTA_POR_DEFECTO = "/minuta {titulo} ({fecha} {hora}) · proyecto: {proyecto}"

#: lo que se le dice al agente al abrir un proyecto desde la lista del dashboard. No supone
#: ninguna skill: cualquier agente sabe leer un archivo.
PROYECTO_POR_DEFECTO = "Carga el proyecto {nombre}: lee {documento} y dime en qué está y qué sigue."

#: lo que se le escribe (sin enviar) al agente de un hilo que ya está abierto al llevarle un
#: pendiente, y lo primero que recibe un agente recién abierto para trabajarlo.
PENDIENTE_POR_DEFECTO = "{texto}"


@dataclass(frozen=True, slots=True)
class Agente:
    """Qué agente se abre en cada hilo, y en qué carpeta arranca.

    `nombre` vacío es no abrir ninguno: el hilo queda con una shell. `carpeta` es
    "hilo" (la carpeta de la unidad), "raiz" (la del repositorio) o una ruta. La ruta
    existe porque hay agentes cuya memoria cuelga de dónde arrancan: abrirlos en otra
    carpeta es abrir a otro, que no recuerda nada.
    """

    nombre: str = ""
    carpeta: str = "hilo"
    #: lo que se le dice al agente al pinchar una reunión de la agenda. Marcadores:
    #: {titulo} {hora} {fecha} {enlace} {proyecto}; si no hay proyecto, la cola
    #: «· proyecto: …» se quita. La de fábrica es la de flow, y supone una skill
    #: `/preparar-reunion` instalada en el agente.
    reunion: str = REUNION_POR_DEFECTO
    #: lo mismo para una reunión que ya empezó (la minuta, no la preparación).
    minuta: str = MINUTA_POR_DEFECTO
    #: lo que se le dice al abrir un proyecto desde la lista. Marcadores: {nombre} (el de
    #: pantalla), {ruta} (relativa a la raíz), {carpeta} y {documento} (absolutas).
    proyecto: str = PROYECTO_POR_DEFECTO
    #: al llevar un pendiente a un hilo con su agente ya corriendo: se escribe y no se
    #: envía. Marcadores: {texto} {ref} {id} {direccion}; con {id} y un pendiente sin id, o
    #: {direccion} y uno sin dirección, rige {texto}.
    pendiente: str = PENDIENTE_POR_DEFECTO
    #: al llevarlo a un hilo que hay que abrir: es el primer mensaje del agente, y ese sí
    #: se envía (no hay a quién escribirle hasta que arranca). Mismos marcadores.
    pendiente_nuevo: str = PENDIENTE_POR_DEFECTO
    #: si el agente recibe al empezar unas líneas sobre su hilo y cómo hablar con los otros
    #: (el gancho SessionStart de `telar agente contexto`).
    contexto: bool = True
    #: los módulos cuyo `[contexto]` va entero a todos los agentes; de los demás les llega una línea, salvo al que
    #: los pida en su agente.toml. Un nombre que no es de un módulo lo avisa `telar doctor`.
    contexto_modulos: tuple[str, ...] = ()
    #: cuántos hilos pueden estar vivos a la vez en esta máquina, si nadie mira su sesión del telar directo
    #: (un servidor); 0 es sin tope. Al abrir otro (un periódico, un encargo) se cierran los ociosos.
    max_vivos: int = 0
    #: la sordina (telar/sordina/): en Claude Code, una línea gris por archivo editado y por comando, sin
    #: diffs ni salida. La pone `telar agente instalar`; con false, no.
    sordina: bool = True


@dataclass(frozen=True, slots=True)
class ReglaAgenda:
    """Qué se le dice al agente al pinchar un evento de cierto tipo (`[agenda.<clave>]`).

    `si` es una expresión regular que se busca en el título, sin distinguir mayúsculas.
    `antes` rige mientras el evento no empieza; `despues`, desde que empezó. Una vacía cae
    a la de `[agente]` (`reunion` o `minuta`). La primera regla que calza gana.
    """

    clave: str
    si: str
    antes: str = ""
    despues: str = ""


@dataclass(frozen=True, slots=True)
class Atajo:
    """Un botón del dashboard que abre un hilo con el agente haciendo algo recurrente.

    El correo con `/correo`, WhatsApp, el capacity: tareas que no son de ningún proyecto y se
    hacen varias veces al día. Cada vez es un hilo nuevo, con la hora en el nombre, porque la
    revisión de las 9 y la de las 15 son dos conversaciones. `tecla` es su clave (`[atajos.m]`):
    ya no se aprieta, porque una tecla suelta nunca encarga trabajo; se lanza con un clic, desde
    ⌘K o con `telar mensaje --guardado m`.
    """

    tecla: str
    nombre: str
    mensaje: str
    descripcion: str = ""
    #: dónde se muestra: «hoy» (arriba del día, los generales), la clave de un bloque del
    #: dashboard (en su título: «correo» → el de procesar el correo) o «seccion:<clave>» (en
    #: la pestaña de esa sección). Todos, también los de «hoy», están en ⌘K.
    en: str = "hoy"
    #: si no es "", el mensaje se le encarga a ese agente residente (su carpeta) en vez de abrir
    #: un hilo nuevo: el atajo lleva a su hilo de siempre (ver telar.encargos).
    agente: str = ""


@dataclass(frozen=True, slots=True)
class Bloque:
    """Una pestaña del dashboard que llena un comando (una vista con `aparece = "pestana"`): los correos de hoy,
    el Gantt. El comando imprime el mismo JSON que una página de sección (docs/contratos.md); telar lo
    pide con el ritmo de la red. Cada bloque es su propia pestaña, salvo que `dentro` lo haga una
    subpestaña de una de las fijas (el Gantt, dentro de «proyectos»). Uno que iba en una pestaña que ya no está
    (`PESTANAS_RETIRADAS`) se deja fuera (`Config.retirados`)."""

    clave: str
    nombre: str
    comando: tuple[str, ...]
    #: el color de la sección: azul, amarillo, verde, rojo, magenta, cian, violeta
    color: str = "cian"
    #: se acepta (configuraciones de antes) y no se usa: las pestañas no tienen letra
    tecla: str = ""
    #: el atajo de teclado que abre su pestaña, con modificador («⌥W»: telar.atajos_pestana); "" ninguno
    atajo: str = ""
    #: "" es una pestaña propia; una de `DENTRO_DE`, una subpestaña de esa: se ve al lado de su nombre, arriba
    dentro: str = ""


#: las pestañas fijas del dashboard que aceptan subpestañas (`[vistas.x] dentro`)
DENTRO_DE = ("tareas", "proyectos", "calendario")

#: lo que una vista decía para ir en la pestaña del plan, que se sacó del dashboard (18-nov-2026): `aparece = "plan"` o
#: `dentro = "plan"` (y `en = "plan"`, en un bloque de antes). Una así no rompe la configuración: se deja
#: fuera, y `telar doctor` lo dice (`Config.retirados`).
PESTANA_RETIRADA = "plan"
#: las pestañas fijas que se sacaron del dashboard, con cómo se nombran al avisar: el plan (18-nov-2026), estrategia
#: (19-nov-2026; el modo estrategia sigue, y abre en proyectos), «te esperan» (3-dic-2026; lo que espera se ve y se
#: contesta en táctica) y «ahora» (3-dic-2026; lo del bloque en curso se despliega en Ahora, en táctica). Lo que todavía
#: las nombre (un bloque con `en` o `dentro`, `[dashboard] orden` u `ocultas`, `filas` de un modo) no rompe nada: no
#: cuenta, y `telar doctor` lo avisa.
PESTANAS_RETIRADAS = {"plan": "la pestaña del plan", "estrategia": "la pantalla estrategia",
                      "esperas": "la pestaña «te esperan» (lo que espera está en táctica)",
                      "ahora": "la pestaña «ahora» (lo del bloque en curso se despliega en Ahora, en táctica)"}


@dataclass(frozen=True, slots=True)
class Franja:
    """Una línea arriba de la pestaña «decisiones» (una vista con `aparece = "decisiones"`): algo que un módulo tiene para
    que la persona mire y que no es una decisión que detenga un trabajo. El comando dice cuántas (docs/contratos.md, «Una
    franja»); con ninguna, no se muestra. Un clic abre la pestaña del módulo."""

    clave: str
    nombre: str
    comando: tuple[str, ...]
    #: la clave de la pestaña que abre (la de una vista con `aparece = "pestana"`); "" es la del módulo que la declara
    pestana: str = ""


@dataclass(frozen=True, slots=True)
class Vista:
    """Una vista declarada (`[vistas.<clave>]`, telar.vistas): qué clave tiene y dónde aparece. Lo que muestra está en el
    `Bloque`, la `App`, la `Seccion` o el `Resultado` con esa clave."""

    clave: str
    #: «pestana», «apps», «hilos», «dia» o «decisiones»
    aparece: str
    #: el módulo que la trae; "" si está en la configuración
    modulo: str = ""
    #: dónde está escrita, como se nombra en un error: «vistas.correo», «bloques.correo» (la forma de antes), o la sección
    #: del `modulo.toml` («vistas.pestana», «app»)
    donde: str = ""


@dataclass(frozen=True, slots=True)
class App:
    """Algo que se abre en el panel y no es un hilo: un juego, un vivero, un atlas.

    Viene de una de tres fuentes, y solo una: `pagina`, un comando que imprime el JSON de una
    página (el contrato de una página, docs/contratos.md); `archivo`, un HTML autocontenido que llena el panel;
    o `url`, una página servida que se muestra en un marco. `telar vista <clave> --json` las vuelve
    las tres una página, así el panel dibuja una sola cosa (ver docs/configuracion.md, `[vistas]`).
    """

    clave: str
    nombre: str
    descripcion: str = ""
    pagina: tuple[str, ...] = ()
    archivo: str = ""
    url: str = ""
    #: con `archivo`: el .json donde el HTML guarda lo suyo (`window.lienzo.guardar`)
    memoria: str = ""

    @property
    def fuente(self) -> str:
        return "pagina" if self.pagina else "archivo" if self.archivo else "url"


@dataclass(frozen=True, slots=True)
class Seccion:
    """Un grupo propio en la lista de hilos, con su página opcional.

    `hilos` dice cuáles le pertenecen: un nombre exacto, o un prefijo si termina en `*`.
    Esos hilos salen de la lista general y van bajo la cabecera de la sección. `home` es
    un comando que imprime el JSON de su página (ver docs/contratos.md): telar lo corre
    cuando se abre y lo dibuja, sin saber de qué trata.
    """

    clave: str
    nombre: str
    hilos: tuple[str, ...] = ()
    home: tuple[str, ...] = ()

    def contiene(self, hilo: str) -> bool:
        return any(hilo.startswith(p[:-1]) if p.endswith("*") else hilo == p for p in self.hilos)


@dataclass(frozen=True, slots=True)
class Bus:
    """El bus entre máquinas (`[bus]`, ver telar.bus). Sin `url`, no hay bus: todo es local."""

    #: `nats://host:4222`, casi siempre la IP de la red privada de la máquina que no se apaga.
    url: str = ""
    #: el archivo con el token de esta persona en el bus (nunca el token mismo en la configuración).
    token: str = ""
    #: quién es esta persona en el bus; vacío es el usuario del sistema.
    persona: str = ""
    #: hilos que otra máquina no puede leer (`telar hilo leer --maquina`), por nombre o carpeta, con `*`
    no_leer: tuple[str, ...] = ()
    #: dónde caen los archivos que otra máquina manda (`telar archivo`); vacío, `[enlace] entrada` o ~/telar-entrada
    entrada: str = ""
    #: cómo se llama esta máquina en el bus; vacío es su nombre de red, corto.
    maquina: str = ""
    #: quién administra el bus (su nombre en él): a esa persona van los pedidos de gestión de personas
    #: (telar.personas); vacío, esta misma persona
    administra: str = ""
    #: cómo publica el nodo sus hilos en el bus (telar.dueno): "condicionado" (de fábrica: a la revisión que vio, así
    #: nunca hay dos dueños) o "simple" (sin condición, como antes, por si lo nuevo falla)
    publicar: str = "condicionado"


@dataclass(frozen=True, slots=True)
class Resultado:
    """Lo que una skill deja por día y se quiere ver en el dashboard (una vista con `aparece = "dia"`, ver
    telar.resultados): un `AAAA-MM-DD.json` (o `.md`) por día en una carpeta, o `<prefijo>AAAA-MM-DD…` si declara
    uno (dos resultados en la misma carpeta: el plan del día y el resumen de la semana)."""

    clave: str
    #: la carpeta en la máquina donde vive. Con `en`, es la de respaldo si esa máquina no responde.
    carpeta: str = ""
    #: la máquina del bus donde se escribe (la que corre la skill); "" es esta.
    en: str = ""
    #: cómo se llama en el dashboard; por defecto, la clave.
    nombre: str = ""
    #: lo que va antes de la fecha en el nombre de cada archivo (`estrategia-` lee `estrategia-AAAA-MM-DD.md`);
    #: vacío, el archivo es solo la fecha
    prefijo: str = ""
    #: el comando que atiende un comentario sobre un día (lista de palabras; el texto le llega por la
    #: entrada estándar). Se declara en la máquina donde vive el resultado; vacío, no recibe comentarios.
    comentar: tuple[str, ...] = ()
    #: si cada día es una lista de pasadas (una skill que corre varias veces al día, telar.pasadas), el esquema de cada
    #: una: «pulso», «ciclo» o «libre»; vacío, el día es lo que la skill escriba, entero.
    pasadas: str = ""


@dataclass(frozen=True, slots=True)
class AvisoArchivo:
    """Un aviso que viene de un archivo (`[avisos.<clave>]`, telar.avisos): un programa deja en un JSON cómo está algo
    (`{"nivel": "ok|aviso|mal", "linea", "fecha", "informe", "sugerencias"}`) y la franja de avisos de la página lo
    dice cuando no está bien."""

    clave: str
    #: el JSON, en la máquina donde vive (con `~`, el de quien corre telar allá)
    archivo: str
    #: la máquina del bus donde vive el archivo; "" es esta
    en: str = ""


@dataclass(frozen=True, slots=True)
class Tipo:
    """Dónde viven los objetos de un tipo y con qué formato (`[tipos.<clave>]`, telar.tipos): una
    carpeta con un archivo por objeto. Con `en`, viven en otra máquina del bus. De `rutina` solo dice `en`: sus carpetas las
    declara cada repositorio (telar.rutinas)."""

    clave: str
    carpeta: str = ""
    formato: str = "archivo"
    en: str = ""


#: dónde va la terminal dentro de su vista
POSICIONES_TERMINAL = ("izquierda", "centro", "derecha")
#: el ancho de la terminal: entre estas columnas, o 0 (todo lo que quepa)
COLUMNAS_TERMINAL = (40, 400)


@dataclass(frozen=True, slots=True)
class Terminal:
    """Cómo se ve la terminal de un hilo en la página (`[terminal]`).

    `columnas`: hasta cuántas columnas de ancho (0: todo lo que quepa); `posicion`: izquierda, centro o derecha;
    `fondo`: lo que va alrededor: «ninguno» (el fondo del tema), un color («#1e1e2e»), una
    imagen («imagen:~/fondos/a.jpg» o «imagen:https://…») o el nombre de un módulo que trae un `[fondo]`."""

    columnas: int = 130
    posicion: str = "centro"
    fondo: str = "ninguno"


def validar_terminal(clave: str, valor: object) -> object:
    """Un valor de `[terminal]`, normalizado; ErrorDeConfig si no sirve."""
    if clave == "columnas":
        if isinstance(valor, str) and valor.strip().isdigit():
            valor = int(valor.strip())
        if isinstance(valor, str) and valor.strip().lower() in ("todo", "todas", "0"):
            valor = 0
        if not isinstance(valor, int) or isinstance(valor, bool) or (valor and not COLUMNAS_TERMINAL[0] <= valor <= COLUMNAS_TERMINAL[1]):
            raise ErrorDeConfig(f"terminal.columnas: un número de {COLUMNAS_TERMINAL[0]} a {COLUMNAS_TERMINAL[1]}, o 0 "
                                f"(todo el ancho); llegó {valor!r}")
        return valor
    if clave == "posicion":
        v = str(valor or "").strip().lower()
        if v not in POSICIONES_TERMINAL:
            raise ErrorDeConfig(f"terminal.posicion: {', '.join(POSICIONES_TERMINAL)}; llegó {valor!r}")
        return v
    if clave == "fondo":
        v = str(valor or "").strip()
        if not v or re.search(r"[\x00-\x1f]", v):
            raise ErrorDeConfig(f"terminal.fondo: ninguno, un color #rrggbb, imagen:… o un módulo; llegó {valor!r}")
        if v == "telar":   # el telar tenue que tejía alrededor se sacó (24-nov-2026): se lee como «ninguno»
            return "ninguno"
        if v.startswith("#") and not re.fullmatch(r"#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?", v):
            raise ErrorDeConfig(f"terminal.fondo: un color va como #rgb o #rrggbb; llegó {v!r}")
        return v
    raise ErrorDeConfig(f"terminal.{clave}: no existe (columnas, posicion, fondo)")


@dataclass(frozen=True, slots=True)
class Notas:
    """Las notas que las skills y la persona le dejan a los eventos del día (`[notas]`, telar.notas)."""

    #: dónde se guardan, un `AAAA-MM-DD.json` por día; "" es `<estado>/notas`.
    carpeta: str = ""
    #: la máquina del bus que las guarda; "" es esta.
    en: str = ""


@dataclass(frozen=True, slots=True)
class AgenteExtra:
    """Lo que un agente residente agrega a lo que telar descubre (`[agentes.<carpeta>]`)."""

    clave: str
    #: hilos suyos además del que lleva su nombre: nombre exacto, o prefijo si termina en `*`.
    hilos: tuple[str, ...] = ()
    #: un comando que imprime una página propia; sus bloques van arriba del home que arma telar.
    home: tuple[str, ...] = ()
    #: para el agente al abrir su sesión, después del prompt (permisos, herramientas).
    argumentos: tuple[str, ...] = ()
    #: dónde vive este agente, si no es donde dice `[agentes] en`: «aqui», un [remotos] o un
    #: [enlaces] (la puerta: así el servidor le encarga a un agente que vive en el laptop).
    en: str = ""


#: con qué se llega a una máquina remota. mosh sobrevive a que el laptop se duerma.
TRANSPORTES = ("mosh", "ssh")


#: el valor de un filtro por mundo que pide lo que no calza en ninguno (`telar esperas --mundo sin-clasificar`): un
#: mundo no puede llamarse así
SIN_CLASIFICAR = "sin-clasificar"
#: las tintas de la página que puede llevar un mundo (las de cada tema: pagina/media/css/tokens.css)
TINTAS_MUNDO = ("azul", "amarillo", "verde", "rojo", "magenta", "cian", "violeta")


@dataclass(frozen=True, slots=True)
class Mundo:
    """Una parte de la vida de la persona (`[mundos.<nombre>]`): trabajo, personal. Lo que espera a la persona y sus
    tareas dicen a cuál pertenecen, uno de estos (telar.mundos): el que dice la tarea
    (`mundo`) o, si no dice, el de la carpeta de su proyecto, documento o hilo; nunca por el título. El orden de las tablas es el orden en que se muestran."""

    nombre: str
    #: lo de antes: los valores del campo `area` de una tarea que eran de este mundo. Solo sirve para leer lo que
    #: todavía diga `area` (`telar mundos migrar-tareas` lo pasa a `mundo`; `telar doctor` dice cuándo ya no hace falta)
    areas: tuple[str, ...] = ()
    #: prefijos de la carpeta de un documento, un proyecto o un hilo: relativos a la raíz, o absolutos (con `~`)
    rutas: tuple[str, ...] = ()
    #: las etiquetas de un hilo (`telar hilo etiquetas`) que lo hacen de este mundo, aunque su carpeta diga otra cosa
    etiquetas: tuple[str, ...] = ()
    #: cuándo rige (telar.horario): la página lo pone sola en esas horas; vacío, solo a mano
    horario: tuple[Tramo, ...] = ()
    #: su tinta, una de las del tema (TINTAS_MUNDO); vacío, la que le toca por orden (telar.mundos.colores)
    color: str = ""
    #: los colores de la página mientras rige (uno de telar.modos.TEMAS, o uno propio de `[temas]`); vacío, los del modo
    #: puesto
    tema: str = ""
    #: los modos de la página que tiene (sus claves, telar.modos): la banda muestra solo esos mientras rige, y al entrar
    #: la página pasa al primero si el puesto no es uno de ellos; vacío, todos
    modos: tuple[str, ...] = ()
    #: el dibujo animado de su tarjeta en la ventana de mundos (la clave de un arte: uno de fábrica de la página, o un
    #: `<raiz>/.telar/arte/<clave>.txt`, telar.arte); vacío, el que le toca (el que se llama como el mundo, uno de
    #: fábrica que lo sugiere, o la órbita)
    arte: str = ""
    #: el agente residente con que la persona habla en este mundo (su carpeta o su nombre, telar.mundos.interlocutor): el
    #: único que la barra muestra siempre, y a quien lleva la dirección `interlocutor:`; vacío, ninguno
    interlocutor: str = ""


@dataclass(frozen=True, slots=True)
class Iniciativas:
    """`[iniciativas]`: el vocabulario de estados de las iniciativas (las unidades que un modo llama así) y cómo se
    nombra cada fuente externa (telar.iniciativas). Sin `estados`, se muestra lo que diga cada ficha y no se cambia
    desde telar. De dónde sale el estado lo dice cada ficha (`estado_fuente`), no la configuración."""

    #: el vocabulario cerrado, en su orden (el de la página: el menú para cambiarlo, las cuentas)
    estados: tuple[str, ...] = ()
    #: (lo escrito, el estado del vocabulario al que vale): «activo» → «en curso»
    sinonimos: tuple[tuple[str, str], ...] = ()
    #: (estado, clase): cómo se dibuja uno cuya clase no se deduce de su nombre (telar.iniciativas.CLASES)
    clases: tuple[tuple[str, str], ...] = ()
    #: (lo que dice `estado_fuente` en una ficha, cómo se muestra): «sheet» → «Sheet»
    fuentes: tuple[tuple[str, str], ...] = ()


@dataclass(frozen=True, slots=True)
class Repo:
    """Un repositorio de trabajo (`[repos.<nombre>]`): su carpeta y, si no está en ella, su perfil.

    Los hilos trabajan en carpetas de uno u otro; cada repo trae su perfil (qué es una unidad de trabajo
    ahí), y telar los junta (telar.perfil.cargar_todos). Puede estar dentro de otro, como un repo del equipo
    dentro del repo de vida: entonces sus carpetas las describe su propio perfil."""

    nombre: str
    #: la carpeta del repositorio, absoluta (con `~` expandida)
    ruta: Path
    #: el archivo de su perfil, si no es `.telar/perfil.yaml` en su carpeta
    perfil: str = ""
    #: si telar sube solo lo que commitea ahí (un campo cambiado desde la página, telar.campos): None es lo de fábrica
    #: (sí en el de la raíz, no en los demás: un repositorio de equipo lo sube su sincronización)
    subir: bool | None = None


@dataclass(frozen=True, slots=True)
class AlDia:
    """Si los repositorios están al día con los suyos de arriba (`[al_dia]`, telar.repos_al_dia)."""

    #: cada cuánto se trae lo de arriba (`git fetch`), en segundos; 0 lo apaga (sin fetch y sin avisos). Sin la tabla,
    #: apagado: telar no sale de la máquina si no se le pide; con la tabla y sin `cada`, AL_DIA_CADA
    cada: float = 0.0
    #: lo más que espera un fetch, en segundos
    tope: float = 20.0
    #: la tecla del atajo que sincroniza (el que ofrece el aviso de un repositorio que divergió); None: el de
    #: `[atajos]` cuyo mensaje es /sincronizar; "" ninguno
    sincronizar: str | None = None
    #: los repositorios que se traen solos después de cada fetch, si van solo atrás y nada se pisa: "raiz", nombres de
    #: `[repos]` o "todos"; vacío, ninguno (lo trae el botón del aviso)
    traer: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class Capturas:
    """Las capturas que un agente le muestra a su persona (`[capturas]`, telar.servicios.capturas)."""

    #: la máquina adonde viajan al crearse, para verlas aunque esta se duerma; vacía, la de `[periodicos] en`
    en: str = ""
    #: a los cuántos días se borran solas; 0, nunca por días
    dias: int = 30
    #: lo que pueden pesar entre todas, en MB, antes de borrar las más viejas; 0, sin tope
    tope_mb: int = 500


@dataclass(frozen=True, slots=True)
class Remoto:
    """Una máquina donde pueden vivir hilos (`[remotos.<nombre>]`).

    El agente de un hilo remoto corre allá, en una ventana de la sesión del telar de allá; el hilo
    local es solo la ventana desde donde se lo mira. Ver docs/propuestas/un-dueno-por-hilo.md.
    """

    nombre: str
    #: lo que va después de mosh/ssh: `usuario@servidor`, o un alias de ~/.ssh/config.
    destino: str
    transporte: str = "mosh"
    #: la carpeta del repositorio EN la otra máquina; ahí se traducen los vínculos.
    raiz: str = "~"
    #: la casilla (Maildir) común con todos los correos entre agentes, si el servidor la
    #: publica; sin ella, las conversaciones son solo las de la Maildir propia.
    #: de cuando el panel leía la casilla común por ssh (se retiró): se acepta y no se usa
    correo_archivo: str = ""
    #: la carpeta común donde cada persona publica sus hilos de esa máquina (`telar
    #: directorio`); sin ella, no se publica ni se lee nada.
    directorio: str = ""
    #: los repositorios que viven en las dos máquinas (`~/repo/empresa`): `telar desplegar` busca
    #: ahí el suyo. Llevar un hilo ya no los revisa enteros: mira lo del hilo (telar.sin_subir).
    repos: tuple[str, ...] = ()
    #: la sesión del telar EN la otra máquina, donde nacen sus hilos; "" es la misma que aquí.
    sesion: str = ""


@dataclass(frozen=True, slots=True)
class Puerta:
    """Lo que queda de `[enlace]`, de cuando había una puerta por ssh entre las máquinas (se retiró: lo hace
    el bus): `entrada` y `no_leer` todavía valen, y `[bus] entrada` y `[bus] no_leer` los reemplazan."""

    entrada: str = "~/telar-entrada"
    no_leer: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class Config:
    """La configuración resuelta. Inmutable; para variarla, `dataclasses.replace`."""

    #: "tmux", el único (zellij se dejó de soportar en la 0.3).
    multiplexor: str = "tmux"
    #: nombre de la sesión del multiplexor que telar teje.
    sesion: str = "telar"
    #: raíz del repositorio de trabajo: de ahí sale el perfil y ahí viven los hilos.
    raiz: Path = field(default_factory=Path.cwd)
    #: dónde viven los agentes residentes (`[agentes] carpeta`), relativa a la raíz; "" es que no hay.
    agentes_carpeta: str = ""
    #: lo que un agente agrega a lo que telar descubre (`[agentes.<carpeta>] hilos/home/argumentos`).
    agentes_extra: tuple[AgenteExtra, ...] = ()
    #: una conversación de agente que pesa más que esto (MB) no se retoma: se empieza otra. 0: siempre.
    agentes_rotar_mb: int = 0
    #: en qué máquina de [remotos] viven los agentes (`[agentes] en`): encargar se hace allá. "" es esta.
    agentes_en: str = ""
    #: el agente que recibe los pendientes sin proyecto (`[agentes] sin_proyecto`); "" abre un hilo nuevo.
    agentes_sin_proyecto: str = ""
    #: a quién va, de entrada, lo que la pestaña de un módulo manda con la ventana «instrucción» sin decir a quién
    #: (`[instruccion] destino`): «agente:<nombre>» o «hilo:<nombre>»; "" la abre sin destino elegido.
    instruccion_destino: str = ""
    #: a quién se le pide registrar una decisión que la persona marcó al contestarla (`[decisiones] registrar`):
    #: «agente:<nombre>» o «hilo:<nombre>»; "" es que no hay registro, y la ventana no lo ofrece.
    decisiones_registrar: str = ""
    #: cuándo conviene marcarla, en una frase (`[decisiones] registrar_ayuda`): va junto a la casilla
    decisiones_registrar_ayuda: str = ""
    #: cómo se abre aquí el hilo de un agente: «sesion» (una sesión tmux propia, como en un servidor) o
    #: «tab» (un hilo más de la lista, como en el laptop).
    agentes_abrir: str = "sesion"
    #: el bus entre máquinas (`[bus]`); sin url, telar trabaja solo con esta máquina.
    bus: Bus = field(default_factory=Bus)
    #: en qué máquina de [remotos] viven los procesos periódicos (`[periodicos] en`); "" es esta.
    periodicos_en: str = ""
    #: `[catalogos]` (telar.catalogo): si se lee el oficial, y otros catálogos (URL o ruta), «sin revisar»
    catalogos_oficial: bool = True
    catalogos_fuentes: tuple[str, ...] = ()
    #: lo que dejan las skills por día, para verlo en el dashboard (las vistas con `aparece = "dia"`).
    resultados: tuple[Resultado, ...] = ()
    #: los avisos que vienen de un archivo (`[avisos.<clave>]`, telar.avisos): la franja de la página los dice
    avisos: tuple[AvisoArchivo, ...] = ()
    #: dónde viven los objetos de cada tipo (`[tipos.<clave>]`): las tareas, por ejemplo.
    tipos: tuple[Tipo, ...] = ()
    #: las notas de los eventos del día (`[notas]`).
    notas: Notas = field(default_factory=Notas)
    #: cómo se ve la terminal de un hilo en la página (`[terminal]`).
    terminal: Terminal = field(default_factory=Terminal)
    #: los modos de la página definidos o cambiados aquí (`[modos.<n>]`, telar.modos): clave → {nombre, valores}
    modos: dict = field(default_factory=dict)
    #: los estilos de los glifos de la página (`[glifos.<n>]`, telar.glifos): estilo → sus valores
    glifos: dict = field(default_factory=dict)
    #: los colores propios de cada tema y los temas propios (`[temas.<tema>]`, telar.temas): tema → {tinta: #rrggbb} (y
    #: `base`, de uno propio). Juntos los de la raíz (`<raiz>/.telar/temas.toml`, valen en todas las máquinas) y los de esta
    #: configuración, que pisan color por color
    temas: dict = field(default_factory=dict)
    #: de dónde sale cada cosa de `temas`: tema → {"raiz": claves, "maquina": claves} (telar.temas.donde)
    temas_donde: dict = field(default_factory=dict)
    #: el archivo de los temas de la raíz, `<raiz>/.telar/temas.toml`; None si la configuración no dice `raiz`
    temas_archivo: Path | None = None
    #: por qué ese archivo no se pudo leer ("" si se leyó, o no está): se sigue sin él, y doctor lo dice
    temas_error: str = ""
    #: los temas que un modo o un mundo nombra y no hay (uno propio que se borró en otra máquina): al cargar se toleran
    #: (la página pone el del modo) y doctor lo dice; al escribir, no se deja nombrar uno nuevo que no hay
    temas_faltan: tuple[str, ...] = ()
    #: dónde escribir el estado (vínculos, prioridades, semáforo, foco). Nunca en `raiz`.
    #: Las fichas no se guardan: se leen del documento cada vez (ver docs/estado.md).
    estado: Path = field(default_factory=lambda: _estado_por_defecto())
    #: el perfil (`.telar/perfil.yaml`); por defecto, el de la raíz.
    perfil: Path | None = None
    #: proveedores encendidos, por nombre.
    proveedores: dict[str, Proveedor] = field(default_factory=dict)
    #: quién arma la ficha de un documento. Tabla aparte de `proveedores`, que son los
    #: que traen ítems del día: comparten la palabra «proveedor» y nada más.
    ficha: Proveedor = field(default_factory=lambda: Proveedor(nombre="documento"))
    intervalos: Intervalos = field(default_factory=Intervalos)
    #: el agente que se abre en cada hilo; sin nombre, ninguno.
    agente: Agente = field(default_factory=Agente)
    #: de qué carpetas salen los hilos, y cuántos se abren al tejer.
    hilos: Hilos = field(default_factory=Hilos)
    #: las teclas del dashboard que abren un hilo con el agente haciendo algo (`[atajos.m]`).
    atajos: tuple[Atajo, ...] = ()
    #: los `[disparadores.x]`, la forma de antes de un periódico o de un atajo (telar.disparadores), en el orden del
    #: archivo. Los de tecla ya están sumados a `atajos`; los de reloj y de cambio los suma `telar.periodicos` a lo de
    #: periodicos.toml.
    disparadores: tuple = ()
    #: las pestañas que llena un comando (las vistas con `aparece = "pestana"`), en su orden.
    bloques: tuple[Bloque, ...] = ()
    #: las líneas de los módulos arriba de la pestaña «decisiones» (las vistas con `aparece = "decisiones"`), en su orden.
    franjas: tuple[Franja, ...] = ()
    #: lo declarado para una pestaña que ya no está (la del plan, `PESTANA_RETIRADA`), como (dónde, qué decía): se
    #: deja fuera sin que la configuración falle, y `telar doctor` lo avisa.
    retirados: tuple[tuple[str, str], ...] = ()
    #: qué abre cada tipo de evento de la agenda (`[agenda.<clave>]`), en el orden del archivo.
    agenda: tuple[ReglaAgenda, ...] = ()
    #: grupos propios en la lista de hilos (las vistas con `aparece = "hilos"`), en su orden.
    secciones: tuple[Seccion, ...] = ()
    #: lo que se abre en el panel y no es un hilo (las vistas con `aparece = "apps"`), en su orden.
    apps: tuple[App, ...] = ()
    #: las vistas, todas (telar.vistas): cuál, dónde aparece y de qué módulo es. Primero las de la forma de antes, después
    #: las de `[vistas]` y al final las de los módulos. Lo que pide cada lugar está en `bloques` (pestana), `apps`,
    #: `secciones` (hilos) y `resultados` (dia), en el mismo orden.
    vistas: tuple[Vista, ...] = ()
    #: `[vistas] antes`: "leer" (la forma de antes se lee, traducida) o "no" (se queda fuera, y `telar doctor` lo dice)
    vistas_antes: str = "leer"
    #: lo declarado a mano en las tablas que `[vistas]` reemplaza, como (tabla, clave): `telar doctor` sugiere
    #: la forma nueva. Lo que un módulo declara en la forma de antes está en el módulo (`de_antes`).
    vistas_de_antes: tuple[tuple[str, str], ...] = ()
    #: los módulos instalados (`[modulos.x]`, ver telar.modulos); lo que aportan ya está sumado a
    #: los bloques, las apps y los resultados.
    modulos: tuple = ()
    #: los módulos declarados que no se pudieron leer, como (nombre, por qué). Solo se llena al cargar con
    #: `tolerar_modulos=True`, que es lo que hace `telar doctor` para poder decirlo; las demás órdenes no
    #: arrancan con un módulo así (ErrorDeConfig), y aquí queda vacío.
    modulos_rotos: tuple[tuple[str, str], ...] = ()
    #: las pestañas del dashboard: en qué orden van (`orden`) y cuáles no se muestran (`ocultas`).
    #: Las que no se nombran van después, en su orden de siempre.
    dashboard_orden: tuple[str, ...] = ()
    dashboard_ocultas: tuple[str, ...] = ()
    #: las columnas de una lista del dashboard (`[dashboard.columnas]`): la lista → las claves de sus columnas, en su
    #: orden (`proyectos`, la lista de proyectos; `proyectos_tabla`, su tabla extendida). La que no está, la de fábrica
    #: (la página la sabe); una lista vacía, ninguna columna
    #: Juntas las de la raíz (valen en todas las máquinas) y las de esta configuración, que pisan lista por lista
    dashboard_columnas: dict = field(default_factory=dict)
    #: por qué campo se agrupa cada una de esas listas (`[dashboard.agrupar]`): la lista → `campo:<clave>`, `mundo` o `nada`. La
    #: que no está se agrupa como siempre (por estado, por etapa, por `agrupar_iniciativas` del modo)
    dashboard_agrupar: dict = field(default_factory=dict)
    #: los filtros que se ven en la barra de cada una (`[dashboard.filtros]`, LISTAS_CON_FILTROS): la lista → sus claves, en
    #: su orden. La que no está, como siempre: todos los que parten la lista; una vacía, ninguno
    dashboard_filtros: dict = field(default_factory=dict)
    #: el archivo de la raíz con esas columnas (`<raiz>/.telar/dashboard.toml`, telar.columnas_raiz); None sin `raiz`
    columnas_archivo: Path | None = None
    #: por qué ese archivo no se lee ("" si se lee o no está): no se aplica, y doctor lo dice
    columnas_error: str = ""
    #: de dónde salen las de cada lista: lista → "raiz" | "maquina"
    columnas_donde: dict = field(default_factory=dict)
    agrupar_donde: dict = field(default_factory=dict)
    filtros_donde: dict = field(default_factory=dict)
    #: los tipos de la pantalla de proyectos (`[dashboard.listas]`, telar.listas.Lista), en el orden de sus pestañas; vacío,
    #: los dicen los modos (la forma de antes). Y de dónde salen: "raiz", "maquina", o "" sin ninguno
    dashboard_listas: tuple = ()
    listas_donde: str = ""
    #: máquinas donde pueden vivir hilos. Sin ninguna, no hay hilos remotos.
    #: las partes de la vida (`[mundos]`), en el orden en que se declaran; vacío, nada dice mundo
    mundos: tuple[Mundo, ...] = ()
    #: el mundo que rige fuera de todo horario (`[mundos] fuera`); vacío, ambos (no filtra)
    mundos_fuera: str = ""
    #: el archivo de la raíz que dice qué mundos hay y lo de cada uno (`<raiz>/.telar/mundos.toml`, telar.mundos_raiz): vale en
    #: todas las máquinas; None sin `raiz` (todo queda en la configuración de la máquina)
    mundos_archivo: Path | None = None
    #: por qué ese archivo no se lee ("" si se lee o no está): vale su última versión commiteada, si hay, y doctor lo dice
    mundos_error: str = ""
    #: de dónde sale cada cosa: {"mundos": {mundo: "raiz" | "maquina"}, "campos": {mundo: {campo: "raiz" | "maquina" |
    #: "ambas"}}, "aqui": {mundo: {"rutas" | "etiquetas": las que agrega esta máquina}}, "fuera": "raiz" | "maquina" | ""}
    mundos_donde: dict = field(default_factory=dict)
    #: lo que no calza entre la raíz y esta máquina, en frases (una ruta que cada una le da a otro mundo, un nombre de antes)
    mundos_sobran: tuple[str, ...] = ()
    #: los nombres de mundo que ya no se usan (`[antes]` de la raíz): nombre → cómo se llama hoy, "" si se borró
    #: (telar.mundos.vigente)
    mundos_antes: dict = field(default_factory=dict)
    #: los modos que un mundo nombra (`[mundos.<n>] modos`) y no hay: (mundo, modo). No cuentan (sin ninguno que haya,
    #: el mundo los tiene todos) y `telar doctor` lo dice
    mundos_modos_raros: tuple[tuple[str, str], ...] = ()
    remotos: tuple[Remoto, ...] = ()
    #: los repositorios de trabajo, cada uno con su perfil (`[repos.<nombre>]`). Sin ninguno, solo `raiz`.
    repos: tuple[Repo, ...] = ()
    #: lo que queda de `[enlace]` (la puerta se retiró): `entrada` y `no_leer`
    puerta: Puerta = field(default_factory=Puerta)
    #: el vocabulario de estados de las iniciativas (`[iniciativas]`)
    iniciativas: Iniciativas = field(default_factory=Iniciativas)
    #: si los repositorios están al día con los de arriba (`[al_dia]`)
    al_dia: AlDia = field(default_factory=AlDia)
    #: las capturas que se le muestran a la persona (`[capturas]`)
    capturas: Capturas = field(default_factory=Capturas)
    #: la carpeta del socket propio de tmux (`[tmux] carpeta`, el `TMUX_TMPDIR` de telar), tal como se escribió; vacía,
    #: el socket de siempre (la regla de tmux). La fija `cli.main` para el proceso (telar.mux.tmux.fijar_carpeta) y la
    #: pone `telar tmux mudar-socket`, en el momento del reinicio de tmux: antes, nada cambia
    tmux_carpeta: str = ""
    #: `[mensaje] sin_modo`: qué pasa con un mensaje que no dice su modo: «avisar» (va como pedido, y lo dice) o «negar»
    mensaje_sin_modo: str = "avisar"
    #: `[mensaje]`: los frenos de los mensajes entre hilos (telar.cadenas): `rondas` sin avance entre dos hilos, el
    #: `presupuesto` de una cadena y lo que manda un hilo `por_hora`
    mensaje_rondas: int = 6
    mensaje_presupuesto: int = 200
    mensaje_por_hora: int = 120
    #: `[mensaje] pedido_abre_hilo`: un pedido o un encargo a `proyecto:<ruta>` o `idea:<producto>/<id>`, o a una tarea
    #: suya, retoma o abre el hilo de esa unidad sin `telar --abrir` (telar.servicios.mandar); apagada, abrirlo lo
    #: aprueba la persona
    mensaje_pedido_abre_hilo: bool = True
    #: de qué archivo salió esta configuración; None si son puros valores por defecto.
    origen: Path | None = None

    @property
    def ruta_perfil(self) -> Path:
        """El perfil declarado, o el que se espera en la raíz del repositorio."""
        from telar.perfil import NOMBRE_ARCHIVO

        return self.perfil or (self.raiz / NOMBRE_ARCHIVO)

    def proveedores_activos(self) -> tuple[Proveedor, ...]:
        return tuple(p for p in self.proveedores.values() if p.activo)


def _hogar_config() -> Path:
    base = os.environ.get("XDG_CONFIG_HOME")
    return (Path(base) if base else Path.home() / ".config") / "telar"


def _estado_por_defecto() -> Path:
    base = os.environ.get("XDG_STATE_HOME")
    return (Path(base) if base else Path.home() / ".local" / "state") / "telar"


def ruta_config() -> Path:
    """Dónde se busca el archivo de configuración.

    `$TELAR_CONFIG` la pisa entera (útil en pruebas y en corridas de un solo uso).
    """
    env = os.environ.get("TELAR_CONFIG")
    if env:
        return Path(env).expanduser()
    return _hogar_config() / "config.toml"


def socket_serve() -> Path:
    """El socket donde escucha `telar serve` por defecto (su API, sin llave: la carpeta es solo de su dueño)."""
    base = os.environ.get("XDG_STATE_HOME")
    return (Path(base) if base else Path.home() / ".local" / "state") / "telar" / "serve" / "telar.sock"


def _ruta(valor: object, contexto: str) -> Path:
    """Una ruta de la configuración, siempre absoluta.

    El contrato promete que `ruta` sirve para `cd`, y una raíz relativa («.», «ejemplo»)
    dependía del directorio desde donde se corriera la orden: la misma sesión daba
    respuestas distintas según dónde estuviera la shell.
    """
    if not isinstance(valor, str) or not valor.strip():
        raise ErrorDeConfig(f"{contexto}: se esperaba una ruta, llegó {valor!r}")
    return Path(valor).expanduser().absolute()


def _numero(valor: object, contexto: str) -> float:
    if isinstance(valor, bool) or not isinstance(valor, (int, float)):
        raise ErrorDeConfig(f"{contexto}: se esperaba un número, llegó {valor!r}")
    if valor <= 0:
        raise ErrorDeConfig(f"{contexto}: se esperaba un número positivo, llegó {valor!r}")
    return float(valor)


def _capturas(tabla: dict) -> Capturas:
    """`[capturas]`: `en` (una máquina), `dias` y `tope_mb` (enteros; 0 quita ese límite)."""
    sobra = set(tabla) - {"en", "dias", "tope_mb"}
    if sobra:
        raise ErrorDeConfig(f"capturas.{sorted(sobra)[0]}: no existe")
    en = tabla.get("en", "")
    if not isinstance(en, str):
        raise ErrorDeConfig(f"capturas.en: se esperaba el nombre de una máquina, llegó {en!r}")
    for clave in ("dias", "tope_mb"):
        v = tabla.get(clave, 0)
        if isinstance(v, bool) or not isinstance(v, int) or v < 0:
            raise ErrorDeConfig(f"capturas.{clave}: se esperaba un entero desde 0 (0: sin ese límite), llegó {v!r}")
    return Capturas(**{**tabla, "en": en.strip()})


#: cada cuánto se trae lo de arriba con `[al_dia]` declarada y sin `cada` (segundos)
AL_DIA_CADA = 300.0


def _al_dia(tabla: dict) -> AlDia:
    """`[al_dia]`: declararla lo enciende. `cada` (una duración: «5m», «30s», un número son minutos; 0 o «no» lo apaga;
    sin decirla, AL_DIA_CADA), `tope` (segundos), `sincronizar` (la tecla de un atajo, "" ninguno) y `traer` (los que se
    traen solos: "raiz", el nombre de uno de `[repos]`, una lista de ellos, o "todos"; "no" o sin decirla, ninguno). Un
    nombre que no está en `[repos]` no tumba la configuración: lo dice `telar doctor`."""
    sobra = set(tabla) - {"cada", "tope", "sincronizar", "traer"}
    if sobra:
        raise ErrorDeConfig(f"al_dia.{sorted(sobra)[0]}: no existe")
    valores: dict = {"cada": AL_DIA_CADA}
    if "cada" in tabla:
        try:
            valores["cada"] = duracion(tabla["cada"])
        except ValueError as e:
            raise ErrorDeConfig(f"al_dia.cada: {e}") from e
    if "tope" in tabla:
        valores["tope"] = _numero(tabla["tope"], "al_dia.tope")
    if "sincronizar" in tabla:
        v = tabla["sincronizar"]
        if not isinstance(v, str):
            raise ErrorDeConfig(f"al_dia.sincronizar: se esperaba la tecla de un atajo, llegó {v!r}")
        valores["sincronizar"] = v.strip()
    if "traer" in tabla:
        v = tabla["traer"]
        lista = ([] if v.strip() in ("", "no") else [v]) if isinstance(v, str) else v
        if not isinstance(lista, list) or not all(isinstance(x, str) and x.strip() for x in lista):
            raise ErrorDeConfig('al_dia.traer: se esperaba "raiz", el nombre de uno de [repos], una lista de ellos, '
                                f'"todos" o "no", llegó {v!r}')
        valores["traer"] = tuple(dict.fromkeys(x.strip() for x in lista))
    return AlDia(**valores)


def _tmux(tabla: dict) -> str:
    """`[tmux]`: `carpeta`, la del socket propio (absoluta o con `~`; vacía, la de siempre)."""
    sobra = set(tabla) - {"carpeta"}
    if sobra:
        raise ErrorDeConfig(f"tmux: claves que telar no conoce: {', '.join(sorted(sobra))}")
    carpeta = tabla.get("carpeta", "")
    if not isinstance(carpeta, str):
        raise ErrorDeConfig(f"tmux.carpeta: se esperaba un texto, llegó {carpeta!r}")
    carpeta = carpeta.strip()
    if carpeta and not carpeta.startswith(("/", "~")):
        raise ErrorDeConfig(f"tmux.carpeta: {carpeta!r} no es una ruta absoluta (ni empieza con ~)")
    return carpeta


#: lo que puede decir `[mensaje] sin_modo`
SIN_MODO = ("avisar", "negar")


def _mensaje(tabla: dict) -> dict:
    """`[mensaje]`: `sin_modo`, qué se hace con un mensaje que no dice su modo (telar.servicios.mensajes.con_modo), y los
    frenos (telar.cadenas): `rondas`, `presupuesto` y `por_hora`, enteros desde 1; y `pedido_abre_hilo`, si un pedido a una
    unidad retoma o abre su hilo sin que lo apruebe la persona (telar.servicios.mandar). Solo lo que trae la tabla."""
    frenos = ("rondas", "presupuesto", "por_hora")
    sobra = set(tabla) - {"sin_modo", "pedido_abre_hilo", *frenos}
    if sobra:
        raise ErrorDeConfig(f"mensaje: claves que telar no conoce: {', '.join(sorted(sobra))}")
    valor = tabla.get("sin_modo", SIN_MODO[0])
    if valor not in SIN_MODO:
        raise ErrorDeConfig(f"mensaje.sin_modo: «avisar» o «negar», llegó {valor!r}")
    for k in frenos:
        if k in tabla and (not isinstance(tabla[k], int) or isinstance(tabla[k], bool) or tabla[k] < 1):
            raise ErrorDeConfig(f"mensaje.{k}: un número entero desde 1, llegó {tabla[k]!r}")
    abre = tabla.get("pedido_abre_hilo", True)
    if not isinstance(abre, bool):
        raise ErrorDeConfig(f"mensaje.pedido_abre_hilo: true o false, llegó {abre!r}")
    return {"mensaje_sin_modo": valor, "mensaje_pedido_abre_hilo": abre,
            **{f"mensaje_{k}": tabla[k] for k in frenos if k in tabla}}


def _tabla(valor: object, contexto: str) -> dict:
    if not isinstance(valor, dict):
        raise ErrorDeConfig(f"{contexto}: se esperaba una tabla, llegó {valor!r}")
    return valor


def _con_modulos(datos: dict, vistas: list, rotos: list | None = None, *, antes: bool = True) -> tuple[dict, tuple]:
    """Lo que aportan los módulos (`[modulos.x]`), sumado a lo declarado a mano: sus vistas, al final de `vistas` (las de
    la configuración, ya leídas: telar.vistas), y su fuente de fechas, un `[proveedores.x]`. Los periódicos no van aquí:
    los suma `telar.periodicos` al leer `periodicos.toml`. Un nombre que ya está declarado es un error. Sin `antes`, lo
    que un módulo declara en la forma de antes no se lee (`[vistas] antes = "no"`).

    Un módulo que no se puede leer (su entrada en `[modulos]` está mal, su manifiesto no se lee, o lo que
    aporta no vale o choca con algo declarado a mano) es un error, salvo que llegue `rotos`: entonces se
    deja fuera y se anota ahí (nombre, por qué), para que `telar doctor` lo diga."""
    if "modulos" not in datos:
        return datos, ()
    datos = {k: (dict(v) if isinstance(v, dict) else v) for k, v in datos.items()}
    lista = []
    for nombre, cuerpo in _tabla(datos.pop("modulos"), "modulos").items():
        try:
            m, suyas, proveedor = _un_modulo(nombre, cuerpo, datos, vistas, antes)
        except ErrorDeConfig as e:
            if rotos is None:
                raise
            rotos.append((nombre, str(e)))
            continue
        if m is None:
            continue
        vistas += suyas
        if proveedor:
            datos.setdefault("proveedores", {})[nombre] = proveedor
        lista.append(m)
    return datos, tuple(lista)


def _un_modulo(nombre: str, cuerpo: object, datos: dict, vistas: list, antes: bool) -> tuple[object, list, dict]:
    """Un `[modulos.x]`: (el módulo, sus vistas, su proveedor de fechas), o (None, [], {}) si está apagado. Un error nombra
    al módulo y la sección de su `modulo.toml`."""
    from telar import modulos as mod_modulos
    from telar.vistas import DE_ANTES

    cuerpo = _tabla(cuerpo, f"modulos.{nombre}")
    sobra = set(cuerpo) - {"carpeta", "activo", "atajo"}
    if sobra:
        raise ErrorDeConfig(f"modulos.{nombre}.{sorted(sobra)[0]}: no existe")
    if not isinstance(cuerpo.get("carpeta"), str) or not cuerpo["carpeta"].strip():
        raise ErrorDeConfig(f"modulos.{nombre}.carpeta: se esperaba la carpeta del módulo")
    if not isinstance(cuerpo.get("activo", True), bool):
        raise ErrorDeConfig(f"modulos.{nombre}.activo: true o false")
    if not isinstance(cuerpo.get("atajo", ""), str):
        raise ErrorDeConfig(f"modulos.{nombre}.atajo: se esperaba un texto como «⌥W», llegó {cuerpo['atajo']!r}")
    if not cuerpo.get("activo", True):
        return None, [], {}
    try:
        m = mod_modulos.leer(nombre, Path(cuerpo["carpeta"]), antes=antes)
    except mod_modulos.ErrorDeModulo as e:
        raise ErrorDeConfig(f"modulos.{e}") from None
    en = datos.get("periodicos", {}).get("en", "") if isinstance(datos.get("periodicos"), dict) else ""
    a_mano = datos.get("vistas") if isinstance(datos.get("vistas"), dict) else {}
    tabla_de = {lugar: tabla for tabla, (lugar, _, _) in DE_ANTES.items()}
    atajo, suyas = cuerpo.get("atajo", ""), []
    for leida in m.vistas:
        v = leida.vista
        # una vista con su nombre choca aunque esté en otro lugar: serían dos cosas llamadas igual
        if v.clave in a_mano:
            raise ErrorDeConfig(f"modulos.{nombre}: ya hay una [vistas.{v.clave}] declarada a mano")
        otra = next((x.vista for x in vistas if (x.vista.clave, x.vista.aparece) == (v.clave, v.aparece)), None)
        if otra is not None:
            raise ErrorDeConfig(f"modulos.{nombre}: ya hay un " + (f"«{v.clave}» del módulo {otra.modulo}" if otra.modulo
                                                                  else f"[{tabla_de[v.aparece]}.{v.clave}] declarado a mano"))
        # el atajo de su pestaña (la primera, si trae varias) es de la persona, no del módulo: va en su [modulos.x]
        if v.aparece == "pestana" and atajo and leida.cosa is not None:
            leida, atajo = replace(leida, cosa=replace(leida.cosa, atajo=atajo.strip())), ""
        # lo que deja por día se lee donde corren los periódicos, que es donde lo escribe
        elif v.aparece == "dia" and en:
            leida = replace(leida, cosa=replace(leida.cosa, en=en))
        suyas.append(leida)
    # su fuente de fechas es un proveedor `fechas` de tipo `comando`, que corre en su carpeta
    proveedor = {"como": "fechas", "tipo": "comando", "donde": str(m.carpeta), **m.fechas} if m.fechas else {}
    if proveedor:
        if isinstance(datos.get("proveedores"), dict) and nombre in datos["proveedores"]:
            raise ErrorDeConfig(f"modulos.{nombre}: ya hay un [proveedores.{nombre}] declarado a mano")
        try:
            desde_dict({"proveedores": {nombre: proveedor}})
        except ErrorDeConfig as e:
            raise ErrorDeConfig(f"modulos.{nombre}: la [fechas] de su modulo.toml no vale: {e}") from None
    return m, suyas, proveedor


#: las listas del dashboard cuyas columnas se eligen (`[dashboard.columnas]`): la de proyectos y su tabla extendida, la
#: de los negocios, la de las iniciativas (`comercial` e `interno`: se llaman así desde antes), y la de los productos y su
#: tabla. Son de la forma, no del tipo (telar.listas): dos tipos con la misma forma comparten sus columnas
LISTAS_CON_COLUMNAS = ("proyectos", "proyectos_tabla", "comercial", "interno", "productos", "productos_tabla")
#: la clave de una columna: una de fábrica (`plazo`) o un campo declarado (`campo:gestor`)
_CLAVE_COLUMNA = re.compile(r"[a-z][a-z0-9_]*(:[^\s,\[\]\"']+)?")


#: las de un tipo, en su propia subtabla (`[dashboard.columnas.tipos.<clave>]`, con `lista` y `tabla`): un tipo que las
#: tiene no usa las de su forma. Dentro de telar se nombran por su camino, `tipos.<clave>.lista`: así se juntan, se
#: escriben y viajan a la página como las de una forma
TIPOS_COLUMNAS = "tipos"
#: las dos vistas que puede tener un tipo: su lista, y su tabla a lo ancho (solo en las formas que la tienen)
VISTAS_DE_TIPO = ("lista", "tabla")
_CLAVE_TIPO = re.compile(r"[a-z0-9][a-z0-9-]*")


def lista_de_tipo(lista: str) -> tuple[str, str] | None:
    """`tipos.<clave>.lista` → (la clave del tipo, `lista` o `tabla`); None si es la de una forma (`proyectos`)."""
    partes = lista.split(".")
    if len(partes) == 3 and partes[0] == TIPOS_COLUMNAS and _CLAVE_TIPO.fullmatch(partes[1]) and partes[2] in VISTAS_DE_TIPO:
        return partes[1], partes[2]
    return None


def es_lista_con_columnas(lista: str) -> bool:
    """Si se le eligen columnas: la de una forma (LISTAS_CON_COLUMNAS) o la de un tipo (`tipos.<clave>.lista`)."""
    return lista in LISTAS_CON_COLUMNAS or lista_de_tipo(lista) is not None


def _una_lista_de_columnas(nombre: str, v) -> tuple[str, ...]:
    if not isinstance(v, list) or not all(isinstance(x, str) and _CLAVE_COLUMNA.fullmatch(x.strip()) for x in v):
        raise ErrorDeConfig(f"dashboard.columnas.{nombre}: se esperaba una lista de columnas («plazo», «campo:gestor»),"
                            f" llegó {v!r}")
    return tuple(dict.fromkeys(x.strip() for x in v))


def _columnas_dashboard(cuerpo) -> dict:
    """`[dashboard.columnas]`: cada lista (LISTAS_CON_COLUMNAS) → las claves de sus columnas, en su orden, sin repetir; y
    las de cada tipo que tiene las suyas (`[dashboard.columnas.tipos.<clave>]`, `lista` y `tabla`), como `tipos.<clave>.lista`.
    Qué columnas hay lo sabe la página (depende de los campos que declara el perfil): una que no conoce, la salta."""
    tabla = _tabla(cuerpo, "dashboard.columnas")
    salida: dict[str, tuple[str, ...]] = {}
    for lista, v in tabla.items():
        if lista == TIPOS_COLUMNAS:
            for tipo, suyas in _tabla(v, f"dashboard.columnas.{TIPOS_COLUMNAS}").items():
                donde = f"{TIPOS_COLUMNAS}.{tipo}"
                if not isinstance(tipo, str) or not _CLAVE_TIPO.fullmatch(tipo):
                    raise ErrorDeConfig(f"dashboard.columnas.{donde}: no es la clave de un tipo (minúsculas, números y guiones)")
                for vista, xs in _tabla(suyas, f"dashboard.columnas.{donde}").items():
                    if vista not in VISTAS_DE_TIPO:
                        raise ErrorDeConfig(f"dashboard.columnas.{donde}.{vista}: no existe (hay {', '.join(VISTAS_DE_TIPO)})")
                    salida[f"{donde}.{vista}"] = _una_lista_de_columnas(f"{donde}.{vista}", xs)
            continue
        if lista not in LISTAS_CON_COLUMNAS:
            raise ErrorDeConfig(f"dashboard.columnas.{lista}: no existe (hay {', '.join(LISTAS_CON_COLUMNAS)}, "
                                f"y las de un tipo en [dashboard.columnas.{TIPOS_COLUMNAS}.<clave>])")
        salida[lista] = _una_lista_de_columnas(lista, v)
    return salida


def anidar_columnas(planas: dict) -> dict:
    """Lo contrario de `_columnas_dashboard`: `tipos.<clave>.lista` → `{"tipos": {clave: {"lista": …}}}`, como va en el TOML."""
    salida: dict = {}
    for lista, v in planas.items():
        t = lista_de_tipo(lista)
        if t is None:
            salida[lista] = v
        else:
            salida.setdefault(TIPOS_COLUMNAS, {}).setdefault(t[0], {})[t[1]] = v
    return salida


_CLAVE_GRUPO = re.compile(r"nada|mundo|campo:[^\s,\[\]\"']+")


def _agrupar_dashboard(cuerpo) -> dict:
    """`[dashboard.agrupar]`: cada lista (LISTAS_CON_COLUMNAS) → por qué campo se agrupa, `campo:<clave>`; `mundo`, por
    el de su carpeta (`[mundos]`); `nada`, sin agrupar. Qué campos hay lo sabe la página: uno que ya nadie declara, y la lista va como siempre."""
    salida: dict[str, str] = {}
    for lista, v in _tabla(cuerpo, "dashboard.agrupar").items():
        if lista not in LISTAS_CON_COLUMNAS:
            raise ErrorDeConfig(f"dashboard.agrupar.{lista}: no existe (hay {', '.join(LISTAS_CON_COLUMNAS)})")
        if not isinstance(v, str) or not _CLAVE_GRUPO.fullmatch(v.strip()):
            raise ErrorDeConfig(f"dashboard.agrupar.{lista}: se esperaba un campo («campo:area»), «mundo» o «nada», llegó {v!r}")
        salida[lista] = v.strip()
    return salida


#: las listas cuyos filtros se eligen (`[dashboard.filtros]`): las de las columnas, sin la tabla extendida, que tiene la misma
#: barra que su lista
LISTAS_CON_FILTROS = ("proyectos", "comercial", "interno", "productos")


def _filtros_dashboard(cuerpo) -> dict:
    """`[dashboard.filtros]`: cada lista (LISTAS_CON_FILTROS) → las claves de los filtros de su barra, en su orden, sin
    repetir: un campo (`campo:area`), `mundo`, o uno propio de la lista (`cerrados`). Cuáles hay lo sabe la página: uno que
    no conoce, o que no parte la lista, no se ve."""
    salida: dict[str, tuple[str, ...]] = {}
    for lista, v in _tabla(cuerpo, "dashboard.filtros").items():
        if lista not in LISTAS_CON_FILTROS:
            raise ErrorDeConfig(f"dashboard.filtros.{lista}: no existe (hay {', '.join(LISTAS_CON_FILTROS)})")
        if not isinstance(v, list) or not all(isinstance(x, str) and _CLAVE_COLUMNA.fullmatch(x.strip()) for x in v):
            raise ErrorDeConfig(f"dashboard.filtros.{lista}: se esperaba una lista de filtros («mundo», «campo:area»),"
                                f" llegó {v!r}")
        salida[lista] = tuple(dict.fromkeys(x.strip() for x in v))
    return salida


def _con_disparadores(datos: dict) -> tuple[dict, tuple]:
    """Los `[disparadores.x]`, leídos (telar.disparadores), y los de tecla traducidos a `[atajos.<tecla>]` para que
    el resto de telar no cambie: (los datos con ellos sumados, todos los disparadores). Van después de los atajos
    declarados a mano. Una tecla en las dos formas es un error; los errores nombran el disparador."""
    if "disparadores" not in datos:
        return datos, ()
    from telar import disparadores as mod_disparadores

    lista = mod_disparadores.leer(datos["disparadores"])
    teclas = [d for d in lista if d.tipo == "tecla" and d.activo]
    if not teclas:
        return datos, lista
    datos = dict(datos)
    atajos = dict(_tabla(datos.get("atajos", {}), "atajos"))
    for d in teclas:
        if d.tecla in atajos:
            raise ErrorDeConfig(f"disparadores.{d.nombre}.tecla: «{d.tecla}» también está en [atajos.{d.tecla}]: deja"
                                f" una sola (la de hoy es [atajos.{d.tecla}])")
        cuerpo = d.atajo()
        try:
            desde_dict({"atajos": {d.tecla: cuerpo}})
        except ErrorDeConfig as e:
            dice = str(e)
            for antes, ahora in (("en", "aparece"), ("nombre", "hilo")):  # las claves que la traducción renombró
                dice = dice.replace(f"atajos.{d.tecla}.{antes}:", f"atajos.{d.tecla}.{ahora}:", 1)
            raise ErrorDeConfig(dice.replace(f"atajos.{d.tecla}", f"disparadores.{d.nombre}", 1)) from None
        atajos[d.tecla] = cuerpo
    datos["atajos"] = atajos
    return datos, lista


def clave_toml(clave: str) -> str:
    """Una clave como va en la cabeza de una tabla TOML: tal cual si es simple, entre comillas si no."""
    return clave if re.fullmatch(r"[A-Za-z0-9_-]+", clave) else _cadena_toml(clave)


def desde_dict(datos: dict, *, origen: Path | None = None, rotos: list | None = None,
               tolerar_temas: bool = False) -> Config:
    """Arma una `Config` desde el TOML ya parseado, validando lo que llegó. Con `rotos`, un módulo que no se
    puede leer se deja fuera y se anota en `modulos_rotos` en vez de ser un error (ver `cargar`). Con `tolerar_temas`, un
    modo o un mundo que nombra un tema propio que no hay no es un error: queda anotado en `temas_faltan` (así carga
    `cargar`; al escribir, no se tolera)."""
    base = Config()
    rotos = None if rotos is None else list(rotos)
    from telar import vistas as mod_vistas

    datos, leidas, de_antes, antes = mod_vistas.de_la_configuracion(datos)
    datos, modulos = _con_modulos(datos, leidas, rotos, antes=antes == "leer")
    datos, disparadores = _con_disparadores(datos)
    en_lugar = lambda aparece: tuple(x.cosa for x in leidas if x.vista.aparece == aparece and x.cosa is not None)
    cambios: dict[str, object] = {
        "origen": origen, "modulos": modulos, "modulos_rotos": tuple(rotos or ()), "disparadores": disparadores,
        "vistas": tuple(x.vista for x in leidas if x.cosa is not None), "vistas_de_antes": de_antes, "vistas_antes": antes,
        "bloques": en_lugar("pestana"), "apps": en_lugar("apps"), "secciones": en_lugar("hilos"),
        "resultados": en_lugar("dia"), "franjas": en_lugar("decisiones"),
        "retirados": tuple((x.vista.donde if not x.vista.modulo else f"modulos.{x.vista.modulo}", x.retirada)
                           for x in leidas if x.retirada)}

    if "multiplexor" in datos:
        mux = datos["multiplexor"]
        if mux == "zellij":
            raise ErrorDeConfig("multiplexor: zellij se dejó de soportar en la 0.3 (lo central de telar es de tmux): "
                                "usa multiplexor = \"tmux\", o borra la línea")
        if mux not in MULTIPLEXORES:
            conocidos = ", ".join(MULTIPLEXORES)
            raise ErrorDeConfig(f"multiplexor: {mux!r} no es uno de: {conocidos}")
        cambios["multiplexor"] = mux

    if "sesion" in datos:
        sesion = datos["sesion"]
        if not isinstance(sesion, str) or not sesion.strip():
            raise ErrorDeConfig(f"sesion: se esperaba un nombre, llegó {sesion!r}")
        cambios["sesion"] = sesion

    if "raiz" in datos:
        cambios["raiz"] = _ruta(datos["raiz"], "raiz")
    if "estado" in datos:
        cambios["estado"] = _ruta(datos["estado"], "estado")
    if "perfil" in datos:
        cambios["perfil"] = _ruta(datos["perfil"], "perfil")

    if "intervalos" in datos:
        tabla = _tabla(datos["intervalos"], "intervalos")
        campos = {f: getattr(base.intervalos, f) for f in Intervalos.__slots__}
        for clave, valor in tabla.items():
            if clave not in campos:
                raise ErrorDeConfig(f"intervalos.{clave}: no existe")
            campos[clave] = _numero(valor, f"intervalos.{clave}")
        cambios["intervalos"] = Intervalos(**campos)

    if "ficha" in datos:
        tabla = _tabla(datos["ficha"], "ficha")
        nombre = tabla.get("proveedor", "documento")
        if not isinstance(nombre, str) or not nombre.strip():
            raise ErrorDeConfig(f"ficha.proveedor: se esperaba un nombre, llegó {nombre!r}")
        opciones = {k: v for k, v in tabla.items() if k != "proveedor"}
        cambios["ficha"] = Proveedor(nombre=nombre, activo=True, opciones=opciones)

    if "proveedores" in datos:
        tabla = _tabla(datos["proveedores"], "proveedores")
        proveedores: dict[str, Proveedor] = {}
        for nombre, cuerpo in tabla.items():
            cuerpo = _tabla(cuerpo, f"proveedores.{nombre}")
            activo = cuerpo.get("activo", True)
            if not isinstance(activo, bool):
                raise ErrorDeConfig(f"proveedores.{nombre}.activo: se esperaba true o false")
            opciones = {k: v for k, v in cuerpo.items() if k != "activo"}
            proveedores[nombre] = Proveedor(nombre=nombre, activo=activo, opciones=opciones)
        cambios["proveedores"] = proveedores

    if "agente" in datos:
        tabla = _tabla(datos["agente"], "agente")
        sobra = set(tabla) - {"nombre", "carpeta", "reunion", "minuta", "proyecto", "pendiente", "pendiente_nuevo",
                              "contexto", "contexto_modulos", "max_vivos", "sordina"}
        if sobra:
            raise ErrorDeConfig(f"agente.{sorted(sobra)[0]}: no existe")
        nombre = tabla.get("nombre", "")
        carpeta = tabla.get("carpeta", "hilo")
        if not isinstance(nombre, str):
            raise ErrorDeConfig(f"agente.nombre: se esperaba un nombre, llegó {nombre!r}")
        if not isinstance(carpeta, str) or not carpeta.strip():
            raise ErrorDeConfig(
                f"agente.carpeta: se esperaba \"hilo\", \"raiz\" o una ruta, llegó {carpeta!r}"
            )
        reunion = tabla.get("reunion", REUNION_POR_DEFECTO)
        if not isinstance(reunion, str) or not reunion.strip():
            raise ErrorDeConfig(f"agente.reunion: se esperaba un texto, llegó {reunion!r}")
        minuta = tabla.get("minuta", MINUTA_POR_DEFECTO)
        if not isinstance(minuta, str) or not minuta.strip():
            raise ErrorDeConfig(f"agente.minuta: se esperaba un texto, llegó {minuta!r}")
        proyecto = tabla.get("proyecto", PROYECTO_POR_DEFECTO)
        if not isinstance(proyecto, str) or not proyecto.strip():
            raise ErrorDeConfig(f"agente.proyecto: se esperaba un texto, llegó {proyecto!r}")
        textos = {}
        for clave in ("pendiente", "pendiente_nuevo"):
            valor = tabla.get(clave, PENDIENTE_POR_DEFECTO)
            if not isinstance(valor, str) or not valor.strip():
                raise ErrorDeConfig(f"agente.{clave}: se esperaba un texto, llegó {valor!r}")
            textos[clave] = valor.strip()
        contexto = tabla.get("contexto", True)
        if not isinstance(contexto, bool):
            raise ErrorDeConfig(f"agente.contexto: se esperaba true o false, llegó {contexto!r}")
        contexto_modulos = tabla.get("contexto_modulos", [])
        if not isinstance(contexto_modulos, list) or not all(isinstance(x, str) and x.strip() for x in contexto_modulos):
            raise ErrorDeConfig(f"agente.contexto_modulos: se esperaba una lista de módulos, llegó {contexto_modulos!r}")
        sordina = tabla.get("sordina", True)
        if not isinstance(sordina, bool):
            raise ErrorDeConfig(f"agente.sordina: se esperaba true o false, llegó {sordina!r}")
        max_vivos = tabla.get("max_vivos", 0)
        if not isinstance(max_vivos, int) or isinstance(max_vivos, bool) or max_vivos < 0:
            raise ErrorDeConfig(f"agente.max_vivos: se esperaba un número desde 0, llegó {max_vivos!r}")
        cambios["agente"] = Agente(nombre=nombre.strip(), carpeta=carpeta.strip(), reunion=reunion.strip(),
                                   minuta=minuta.strip(), proyecto=proyecto.strip(), contexto=contexto,
                                   contexto_modulos=tuple(x.strip() for x in contexto_modulos),
                                   max_vivos=max_vivos, sordina=sordina, **textos)

    if "hilos" in datos:
        tabla = _tabla(datos["hilos"], "hilos")
        sobra = set(tabla) - {"directorios", "tope", "vincular_solo", "vincular_escrituras", "vincular_porcentaje", *TIEMPOS_DE_HILOS}
        if sobra:
            raise ErrorDeConfig(f"hilos.{sorted(sobra)[0]}: no existe")
        tiempos = {}
        for clave in TIEMPOS_DE_HILOS:
            if clave in tabla:
                try:
                    tiempos[clave] = duracion(tabla[clave])
                except ValueError as e:
                    raise ErrorDeConfig(f"hilos.{clave}: {e}") from e
        dirs = tabla.get("directorios", [])
        if not isinstance(dirs, list) or not all(isinstance(d, str) and d.strip() for d in dirs):
            raise ErrorDeConfig(f"hilos.directorios: se esperaba una lista de carpetas, llegó {dirs!r}")
        for d in dirs:
            if d.startswith("/") or ".." in Path(d).parts:
                raise ErrorDeConfig(f"hilos.directorios: «{d}» tiene que ser relativa a la raíz y no salir de ella")
        tope = tabla.get("tope", 8)
        if not isinstance(tope, int) or isinstance(tope, bool) or tope < 0:
            raise ErrorDeConfig(f"hilos.tope: se esperaba un número entero, llegó {tope!r}")
        vincular = {}
        if "vincular_solo" in tabla:
            if not isinstance(tabla["vincular_solo"], bool):
                raise ErrorDeConfig(f"hilos.vincular_solo: se esperaba true o false, llegó {tabla['vincular_solo']!r}")
            vincular["vincular_solo"] = tabla["vincular_solo"]
        # más de la mitad: con menos, dos unidades podrían cumplirlo a la vez
        for clave, bajo, alto in (("vincular_escrituras", 1, 50), ("vincular_porcentaje", 51, 100)):
            if clave in tabla:
                valor = tabla[clave]
                if not isinstance(valor, int) or isinstance(valor, bool) or not bajo <= valor <= alto:
                    raise ErrorDeConfig(f"hilos.{clave}: se esperaba un número entero de {bajo} a {alto}, llegó {valor!r}")
                vincular[clave] = valor
        cambios["hilos"] = Hilos(directorios=tuple(d.strip().strip("/") for d in dirs), tope=tope, **tiempos, **vincular)

    if "atajos" in datos:
        tabla = _tabla(datos["atajos"], "atajos")
        atajos = []
        for tecla, cuerpo in tabla.items():
            cuerpo = _tabla(cuerpo, f"atajos.{tecla}")
            if len(tecla) != 1:
                raise ErrorDeConfig(f"atajos.{tecla}: la tecla es un solo carácter")
            sobra = set(cuerpo) - {"nombre", "mensaje", "descripcion", "en", "agente"}
            if sobra:
                raise ErrorDeConfig(f"atajos.{tecla}.{sorted(sobra)[0]}: no existe")
            campos = {}
            en = cuerpo.get("en", "hoy")
            if not isinstance(en, str) or not en.strip():
                raise ErrorDeConfig(f"atajos.{tecla}.en: «hoy», la clave de un bloque o «seccion:<clave>», llegó {en!r}")
            campos["en"] = en.strip()
            for clave in ("nombre", "mensaje", "descripcion", "agente"):
                valor = cuerpo.get(clave, "")
                if not isinstance(valor, str) or (clave not in ("descripcion", "agente") and not valor.strip()):
                    raise ErrorDeConfig(f"atajos.{tecla}.{clave}: se esperaba un texto, llegó {valor!r}")
                campos[clave] = valor.strip()
            atajos.append(Atajo(tecla=tecla, **campos))
        cambios["atajos"] = tuple(atajos)

    if "agenda" in datos:
        tabla = _tabla(datos["agenda"], "agenda")
        reglas = []
        for clave, cuerpo in tabla.items():
            cuerpo = _tabla(cuerpo, f"agenda.{clave}")
            sobra = set(cuerpo) - {"si", "antes", "despues"}
            if sobra:
                raise ErrorDeConfig(f"agenda.{clave}.{sorted(sobra)[0]}: no existe")
            si = cuerpo.get("si", "")
            if not isinstance(si, str) or not si.strip():
                raise ErrorDeConfig(f"agenda.{clave}.si: se esperaba una expresión para el título")
            try:
                re.compile(si)
            except re.error as e:
                raise ErrorDeConfig(f"agenda.{clave}.si: no es una expresión regular ({e})") from None
            textos = {}
            for campo in ("antes", "despues"):
                valor = cuerpo.get(campo, "")
                if not isinstance(valor, str):
                    raise ErrorDeConfig(f"agenda.{clave}.{campo}: se esperaba un texto")
                textos[campo] = valor.strip()
            if not any(textos.values()):
                raise ErrorDeConfig(f"agenda.{clave}: falta antes o despues")
            reglas.append(ReglaAgenda(clave=clave, si=si, **textos))
        cambios["agenda"] = tuple(reglas)

    if "repos" in datos:
        tabla = _tabla(datos["repos"], "repos")
        repos_ = []
        for nombre, cuerpo in tabla.items():
            cuerpo = _tabla(cuerpo, f"repos.{nombre}")
            sobra = set(cuerpo) - {"ruta", "perfil", "subir"}
            if sobra:
                raise ErrorDeConfig(f"repos.{nombre}.{sorted(sobra)[0]}: no existe")
            subir_ = cuerpo.get("subir")
            if subir_ is not None and not isinstance(subir_, bool):
                raise ErrorDeConfig(f"repos.{nombre}.subir: true o false, llegó {subir_!r}")
            ruta = cuerpo.get("ruta", "")
            if not isinstance(ruta, str) or not ruta.strip():
                raise ErrorDeConfig(f"repos.{nombre}.ruta: se esperaba la carpeta del repositorio, llegó {ruta!r}")
            perfil_ = cuerpo.get("perfil", "")
            if not isinstance(perfil_, str):
                raise ErrorDeConfig(f"repos.{nombre}.perfil: se esperaba la ruta de un perfil, llegó {perfil_!r}")
            repos_.append(Repo(nombre=nombre, ruta=Path(os.path.expanduser(ruta.strip())), perfil=perfil_.strip(), subir=subir_))
        cambios["repos"] = tuple(repos_)

    if "remotos" in datos:
        tabla = _tabla(datos["remotos"], "remotos")
        remotos = []
        for nombre, cuerpo in tabla.items():
            cuerpo = _tabla(cuerpo, f"remotos.{nombre}")
            sobra = set(cuerpo) - {"destino", "transporte", "raiz", "correo_archivo", "directorio", "repos", "sesion"}
            if sobra:
                raise ErrorDeConfig(f"remotos.{nombre}.{sorted(sobra)[0]}: no existe")
            destino = cuerpo.get("destino", "")
            if not isinstance(destino, str) or not destino.strip() or destino.strip().startswith("-"):
                raise ErrorDeConfig(f"remotos.{nombre}.destino: se esperaba usuario@servidor o un alias, llegó {destino!r}")
            transporte = cuerpo.get("transporte", "mosh")
            if transporte not in TRANSPORTES:
                raise ErrorDeConfig(f"remotos.{nombre}.transporte: {' o '.join(TRANSPORTES)}, llegó {transporte!r}")
            raiz = cuerpo.get("raiz", "~")
            if not isinstance(raiz, str) or not raiz.strip():
                raise ErrorDeConfig(f"remotos.{nombre}.raiz: se esperaba una carpeta, llegó {raiz!r}")
            archivo = cuerpo.get("correo_archivo", "")
            directorio = cuerpo.get("directorio", "")
            for clave, valor in (("correo_archivo", archivo), ("directorio", directorio)):
                if not isinstance(valor, str):
                    raise ErrorDeConfig(f"remotos.{nombre}.{clave}: se esperaba una ruta, llegó {valor!r}")
            repos = cuerpo.get("repos", [])
            if not isinstance(repos, list) or not all(isinstance(x, str) and x.strip() for x in repos):
                raise ErrorDeConfig(f"remotos.{nombre}.repos: se esperaba una lista de carpetas, llegó {repos!r}")
            sesion = cuerpo.get("sesion", "")
            if not isinstance(sesion, str) or any(c in sesion for c in ".:"):
                raise ErrorDeConfig(f"remotos.{nombre}.sesion: se esperaba el nombre de una sesión tmux, llegó {sesion!r}")
            remotos.append(Remoto(nombre=nombre, destino=destino.strip(), transporte=transporte, repos=tuple(x.strip() for x in repos),
                                  raiz=raiz.strip().rstrip("/") or "/", correo_archivo=archivo.strip(),
                                  directorio=directorio.strip().rstrip("/"), sesion=sesion.strip()))
        cambios["remotos"] = tuple(remotos)

    # `[enlaces.*]`: las máquinas a las que esta llamaba por la puerta. La puerta se retiró (lo hace el bus):
    # se acepta y no se usa, para que una configuración de antes siga cargando
    if "enlaces" in datos:
        _tabla(datos["enlaces"], "enlaces")

    if "enlace" in datos:
        cuerpo = _tabla(datos["enlace"], "enlace")
        # `verbos` era de la puerta (se retiró): se acepta y no se usa
        sobra = set(cuerpo) - {"entrada", "verbos", "no_leer"}
        if sobra:
            raise ErrorDeConfig(f"enlace.{sorted(sobra)[0]}: no existe")
        entrada = cuerpo.get("entrada", Puerta().entrada)
        if not isinstance(entrada, str) or not entrada.strip():
            raise ErrorDeConfig(f"enlace.entrada: se esperaba una carpeta, llegó {entrada!r}")
        no_leer = cuerpo.get("no_leer", [])
        if not isinstance(no_leer, list) or not all(isinstance(v, str) for v in no_leer):
            raise ErrorDeConfig(f"enlace.no_leer: se esperaba una lista de patrones, llegó {no_leer!r}")
        cambios["puerta"] = Puerta(entrada=entrada.strip().rstrip("/") or "/",
                                   no_leer=tuple(v.strip() for v in no_leer if v.strip()))

    if "agentes" in datos:
        tabla = _tabla(datos["agentes"], "agentes")
        carpeta = tabla.get("carpeta", "")
        if not isinstance(carpeta, str):
            raise ErrorDeConfig(f"agentes.carpeta: se esperaba una carpeta, llegó {carpeta!r}")
        en = tabla.get("en", "")
        if not isinstance(en, str):
            raise ErrorDeConfig(f"agentes.en: se esperaba el nombre de un remoto, llegó {en!r}")
        cambios["agentes_en"] = en.strip()
        sin_proyecto = tabla.get("sin_proyecto", "")
        if not isinstance(sin_proyecto, str):
            raise ErrorDeConfig(f"agentes.sin_proyecto: se esperaba la carpeta de un agente, llegó {sin_proyecto!r}")
        cambios["agentes_sin_proyecto"] = sin_proyecto.strip()
        abrir = tabla.get("abrir", "sesion")
        if abrir not in ("sesion", "tab"):
            raise ErrorDeConfig(f"agentes.abrir: «sesion» o «tab», llegó {abrir!r}")
        cambios["agentes_abrir"] = abrir
        rotar = tabla.get("rotar_mb", 0)
        if not isinstance(rotar, int) or isinstance(rotar, bool) or rotar < 0:
            raise ErrorDeConfig(f"agentes.rotar_mb: se esperaba un número de MB desde 0, llegó {rotar!r}")
        extras = []
        for clave, cuerpo in tabla.items():
            if clave in ("carpeta", "rotar_mb", "en", "sin_proyecto", "abrir"):
                continue
            cuerpo = _tabla(cuerpo, f"agentes.{clave}")
            sobra = set(cuerpo) - {"hilos", "home", "argumentos", "en"}
            if sobra:
                raise ErrorDeConfig(f"agentes.{clave}.{sorted(sobra)[0]}: no existe")
            en_agente = cuerpo.get("en", "")
            if not isinstance(en_agente, str):
                raise ErrorDeConfig(f"agentes.{clave}.en: «aqui», un remoto o un enlace, llegó {en_agente!r}")
            for campo in ("hilos", "home", "argumentos"):
                valor = cuerpo.get(campo, [])
                if not isinstance(valor, list) or not all(isinstance(x, str) and x.strip() for x in valor):
                    raise ErrorDeConfig(f"agentes.{clave}.{campo}: se esperaba una lista de textos, llegó {valor!r}")
            extras.append(AgenteExtra(clave=clave, hilos=tuple(x.strip() for x in cuerpo.get("hilos", [])),
                                      home=tuple(cuerpo.get("home", [])), argumentos=tuple(cuerpo.get("argumentos", [])),
                                      en=en_agente.strip()))
        cambios["agentes_carpeta"] = carpeta.strip()
        cambios["agentes_extra"] = tuple(extras)
        cambios["agentes_rotar_mb"] = rotar

    if "bus" in datos:
        cuerpo = _tabla(datos["bus"], "bus")
        sobra = set(cuerpo) - {"url", "token", "persona", "maquina", "administra", "no_leer", "entrada", "publicar"}
        if sobra:
            raise ErrorDeConfig(f"bus.{sorted(sobra)[0]}: no existe")
        valores = {}
        no_leer_bus = cuerpo.get("no_leer", [])
        if not isinstance(no_leer_bus, list) or not all(isinstance(v, str) for v in no_leer_bus):
            raise ErrorDeConfig(f"bus.no_leer: se esperaba una lista de patrones, llegó {no_leer_bus!r}")
        valores["no_leer"] = tuple(v.strip() for v in no_leer_bus if v.strip())
        entrada_bus = cuerpo.get("entrada", "")
        if not isinstance(entrada_bus, str):
            raise ErrorDeConfig(f"bus.entrada: se esperaba una carpeta, llegó {entrada_bus!r}")
        valores["entrada"] = entrada_bus.strip()
        for clave in ("url", "token", "persona", "maquina", "administra"):
            v = cuerpo.get(clave, "")
            if not isinstance(v, str):
                raise ErrorDeConfig(f"bus.{clave}: se esperaba un texto, llegó {v!r}")
            valores[clave] = v.strip()
        if valores["url"] and not valores["url"].startswith(("nats://", "tls://")):
            raise ErrorDeConfig(f"bus.url: se esperaba nats://host:puerto, llegó {valores['url']!r}")
        publicar = cuerpo.get("publicar", "condicionado")
        if publicar not in ("condicionado", "simple"):
            raise ErrorDeConfig(f"bus.publicar: «condicionado» o «simple», llegó {publicar!r}")
        valores["publicar"] = publicar
        cambios["bus"] = Bus(**valores)

    if "catalogos" in datos:
        cuerpo = _tabla(datos["catalogos"], "catalogos")
        sobra = set(cuerpo) - {"oficial", "fuentes"}
        if sobra:
            raise ErrorDeConfig(f"catalogos.{sorted(sobra)[0]}: no existe")
        oficial = cuerpo.get("oficial", True)
        if not isinstance(oficial, bool):
            raise ErrorDeConfig(f"catalogos.oficial: true o false, llegó {oficial!r}")
        fuentes_cat = cuerpo.get("fuentes", [])
        if not isinstance(fuentes_cat, list) or not all(isinstance(x, str) and x.strip() for x in fuentes_cat):
            raise ErrorDeConfig(f"catalogos.fuentes: una lista de URL o rutas a un catalogo.toml, llegó {fuentes_cat!r}")
        cambios["catalogos_oficial"] = oficial
        cambios["catalogos_fuentes"] = tuple(x.strip() for x in fuentes_cat)

    if "periodicos" in datos:
        cuerpo = _tabla(datos["periodicos"], "periodicos")
        sobra = set(cuerpo) - {"en"}
        if sobra:
            raise ErrorDeConfig(f"periodicos.{sorted(sobra)[0]}: no existe")
        en = cuerpo.get("en", "")
        if not isinstance(en, str):
            raise ErrorDeConfig(f"periodicos.en: se esperaba el nombre de un remoto, llegó {en!r}")
        cambios["periodicos_en"] = en.strip()

    if "instruccion" in datos:
        cuerpo = _tabla(datos["instruccion"], "instruccion")
        sobra = set(cuerpo) - {"destino"}
        if sobra:
            raise ErrorDeConfig(f"instruccion.{sorted(sobra)[0]}: no existe")
        destino = cuerpo.get("destino", "")
        if not isinstance(destino, str) or (destino.strip() and not re.fullmatch(r"(agente|hilo):\S.*", destino.strip())):
            raise ErrorDeConfig(f"instruccion.destino: «agente:<nombre>» o «hilo:<nombre>», llegó {destino!r}")
        cambios["instruccion_destino"] = destino.strip()

    if "decisiones" in datos:
        cuerpo = _tabla(datos["decisiones"], "decisiones")
        sobra = set(cuerpo) - {"registrar", "registrar_ayuda"}
        if sobra:
            raise ErrorDeConfig(f"decisiones.{sorted(sobra)[0]}: no existe")
        a, ayuda = cuerpo.get("registrar", ""), cuerpo.get("registrar_ayuda", "")
        if not isinstance(a, str) or (a.strip() and not re.fullmatch(r"(agente|hilo):\S.*", a.strip())):
            raise ErrorDeConfig(f"decisiones.registrar: «agente:<nombre>» o «hilo:<nombre>», llegó {a!r}")
        if not isinstance(ayuda, str):
            raise ErrorDeConfig(f"decisiones.registrar_ayuda: se esperaba un texto, llegó {ayuda!r}")
        if ayuda.strip() and not a.strip():
            raise ErrorDeConfig("decisiones.registrar_ayuda: sin registrar (a quién se le pide) no hay casilla que explicar")
        cambios["decisiones_registrar"], cambios["decisiones_registrar_ayuda"] = a.strip(), " ".join(ayuda.split())

    from telar import listas as mod_listas

    if "dashboard" in datos:
        cuerpo = _tabla(datos["dashboard"], "dashboard")
        sobra = set(cuerpo) - {"orden", "ocultas", "columnas", "agrupar", "filtros", "listas"}
        if sobra:
            raise ErrorDeConfig(f"dashboard.{sorted(sobra)[0]}: no existe")
        for campo in ("orden", "ocultas"):
            v = cuerpo.get(campo, [])
            if not isinstance(v, list) or not all(isinstance(x, str) and x.strip() for x in v):
                raise ErrorDeConfig(f"dashboard.{campo}: se esperaba una lista de pestañas, llegó {v!r}")
            cambios[f"dashboard_{campo}"] = tuple(x.strip() for x in v)
        if "columnas" in cuerpo:
            cambios["dashboard_columnas"] = _columnas_dashboard(cuerpo["columnas"])
        if "listas" in cuerpo:
            cambios["dashboard_listas"] = mod_listas.leer(cuerpo["listas"])
        if "agrupar" in cuerpo:
            cambios["dashboard_agrupar"] = _agrupar_dashboard(cuerpo["agrupar"])
        if "filtros" in cuerpo:
            cambios["dashboard_filtros"] = _filtros_dashboard(cuerpo["filtros"])
    # las columnas de las listas, por qué se agrupan y sus filtros: las de la raíz (`<raiz>/.telar/dashboard.toml`) y, encima, las de este archivo
    from telar import columnas_raiz

    archivo_columnas = columnas_raiz.archivo_de(datos, origen)
    de_raiz_columnas, cambios["columnas_error"] = columnas_raiz.leer_raiz(archivo_columnas)
    cambios["columnas_archivo"] = archivo_columnas
    cambios["dashboard_columnas"], cambios["columnas_donde"] = columnas_raiz.juntar(
        de_raiz_columnas, cambios.get("dashboard_columnas", {}))
    cambios["dashboard_agrupar"], cambios["agrupar_donde"] = columnas_raiz.juntar(
        columnas_raiz.leer_raiz(archivo_columnas, "agrupar")[0], cambios.get("dashboard_agrupar", {}))
    cambios["dashboard_filtros"], cambios["filtros_donde"] = columnas_raiz.juntar(
        columnas_raiz.leer_raiz(archivo_columnas, "filtros")[0], cambios.get("dashboard_filtros", {}))
    # y los tipos de la pantalla de proyectos, del mismo archivo: los de la máquina, si declara, tapan a los de la raíz
    cambios["dashboard_listas"], cambios["listas_donde"] = mod_listas.juntar(
        columnas_raiz.listas_de_la_raiz(archivo_columnas), cambios.get("dashboard_listas", ()))

    if "avisos" in datos:
        tabla = _tabla(datos["avisos"], "avisos")
        lista_avisos = []
        for clave, cuerpo in tabla.items():
            cuerpo = _tabla(cuerpo, f"avisos.{clave}")
            sobra = set(cuerpo) - {"archivo", "en"}
            if sobra:
                raise ErrorDeConfig(f"avisos.{clave}.{sorted(sobra)[0]}: no existe")
            valores = {}
            for campo in ("archivo", "en"):
                v = cuerpo.get(campo, "")
                if not isinstance(v, str):
                    raise ErrorDeConfig(f"avisos.{clave}.{campo}: se esperaba un texto, llegó {v!r}")
                valores[campo] = v.strip()
            if not valores["archivo"]:
                raise ErrorDeConfig(f"avisos.{clave}: falta archivo (el JSON que deja el programa)")
            if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", clave):
                raise ErrorDeConfig(f"avisos.{clave}: la clave va en minúsculas, sin espacios")
            lista_avisos.append(AvisoArchivo(clave=clave, **valores))
        cambios["avisos"] = tuple(lista_avisos)

    if "tipos" in datos:
        tabla = _tabla(datos["tipos"], "tipos")
        lista_tipos = []
        for clave, cuerpo in tabla.items():
            cuerpo = _tabla(cuerpo, f"tipos.{clave}")
            sobra = set(cuerpo) - {"carpeta", "formato", "en"}
            if sobra:
                raise ErrorDeConfig(f"tipos.{clave}.{sorted(sobra)[0]}: no existe")
            valores = {}
            for campo in ("carpeta", "formato", "en"):
                v = cuerpo.get(campo, "")
                if not isinstance(v, str):
                    raise ErrorDeConfig(f"tipos.{clave}.{campo}: se esperaba un texto, llegó {v!r}")
                valores[campo] = v.strip()
            valores["formato"] = valores["formato"] or "archivo"
            if clave not in ("tarea", "rutina"):
                raise ErrorDeConfig(f"tipos.{clave}: telar conoce los tipos «tarea» y «rutina»")
            if clave == "rutina" and (valores["carpeta"] or not valores["en"]):
                raise ErrorDeConfig("tipos.rutina: solo lleva en (la máquina donde se leen); la carpeta la dice cada repositorio "
                                    "en su .telar/rutinas.yaml")
            if valores["formato"] != "archivo":
                raise ErrorDeConfig(f"tipos.{clave}.formato: por ahora, «archivo»")
            if not valores["carpeta"] and not valores["en"]:
                raise ErrorDeConfig(f"tipos.{clave}: falta carpeta o en")
            lista_tipos.append(Tipo(clave=clave, **valores))
        cambios["tipos"] = tuple(lista_tipos)

    if "notas" in datos:
        cuerpo = _tabla(datos["notas"], "notas")
        sobra = set(cuerpo) - {"carpeta", "en"}
        if sobra:
            raise ErrorDeConfig(f"notas.{sorted(sobra)[0]}: no existe")
        valores = {}
        for campo in ("carpeta", "en"):
            v = cuerpo.get(campo, "")
            if not isinstance(v, str):
                raise ErrorDeConfig(f"notas.{campo}: se esperaba un texto, llegó {v!r}")
            valores[campo] = v.strip()
        cambios["notas"] = Notas(**valores)

    if "terminal" in datos:
        cuerpo = _tabla(datos["terminal"], "terminal")
        cambios["terminal"] = Terminal(**{k: validar_terminal(k, v) for k, v in cuerpo.items()})
    if "modos" in datos:
        from telar import modos as mod_modos

        cambios["modos"] = {k: mod_modos.validar(k, v) for k, v in _tabla(datos["modos"], "modos").items()}
        mod_modos.revisar_bases(cambios["modos"])
    if "glifos" in datos:
        from telar import glifos as mod_glifos

        cambios["glifos"] = {k: mod_glifos.validar(k, v) for k, v in _tabla(datos["glifos"], "glifos").items()}
    # los temas: los de la raíz (`<raiz>/.telar/temas.toml`) y, encima, los de este archivo
    from telar import temas as mod_temas

    archivo_temas = mod_temas.archivo_de(datos, origen)
    de_raiz, cambios["temas_error"] = mod_temas.leer_raiz(archivo_temas)
    cambios["temas_archivo"] = archivo_temas
    de_aqui = _tabla(datos["temas"], "temas") if "temas" in datos else {}
    if de_raiz or de_aqui:
        cambios["temas"] = mod_temas.validar(mod_temas.juntar(de_raiz, de_aqui))
        cambios["temas_donde"] = mod_temas.donde(de_raiz, de_aqui)
    # los temas que se pueden poner: los de fábrica y los propios de `[temas]`
    from telar.modos import TEMAS

    hay_temas = (*TEMAS, *(t for t in cambios.get("temas", base.temas) if t not in TEMAS))
    # los mundos: los de la raíz (`<raiz>/.telar/mundos.toml`) y, encima, los de este archivo
    from telar import mundos_raiz

    archivo_mundos = mundos_raiz.archivo_de(datos, origen)
    de_raiz_mundos, cambios["mundos_error"] = mundos_raiz.leer_raiz(archivo_mundos)
    cambios["mundos_archivo"], cambios["mundos_antes"] = archivo_mundos, de_raiz_mundos["antes"]
    # un tema que no hay y lo nombra la raíz no es un error de este archivo: se deja pasar siempre
    nombrados = [*(_temas_nombrados(datos) if tolerar_temas else ()), *_temas_nombrados({"mundos": de_raiz_mundos["mundos"]})]
    if nombrados:
        faltan = tuple(t for t in dict.fromkeys(nombrados) if t not in hay_temas and mod_temas.NOMBRE.fullmatch(t))
        cambios["temas_faltan"] = faltan
        hay_temas = (*hay_temas, *faltan)

    if "mundos" in datos or de_raiz_mundos["mundos"]:
        tabla_mundos, cambios["mundos_donde"], cambios["mundos_sobran"] = mundos_raiz.juntar(
            _tabla(datos.get("mundos", {}), "mundos"), de_raiz_mundos,
            con_raiz=archivo_mundos is not None and archivo_mundos.exists())
        cambios["mundos"], cambios["mundos_fuera"] = _mundos(tabla_mundos, temas=hay_temas)
        cambios["mundos"], cambios["mundos_modos_raros"] = _sin_modos_raros(cambios["mundos"], cambios.get("modos", base.modos))
    if de_raiz_mundos["antes"]:
        _mundos_de_hoy(cambios, de_raiz_mundos["antes"])
    if "modos" in datos or "temas" in cambios:
        _temas_de_modos(cambios.get("modos", base.modos), hay_temas)
    if "iniciativas" in datos:
        cambios["iniciativas"] = _iniciativas(_tabla(datos["iniciativas"], "iniciativas"))
    if "al_dia" in datos:
        cambios["al_dia"] = _al_dia(_tabla(datos["al_dia"], "al_dia"))
    if "capturas" in datos:
        cambios["capturas"] = _capturas(_tabla(datos["capturas"], "capturas"))
    if "tmux" in datos:
        cambios["tmux_carpeta"] = _tmux(_tabla(datos["tmux"], "tmux"))
    if "mensaje" in datos:
        cambios.update(_mensaje(_tabla(datos["mensaje"], "mensaje")))

    desconocidas = set(datos) - {
        "multiplexor", "sesion", "raiz", "estado", "perfil", "intervalos", "proveedores",
        "ficha", "agente", "hilos", "atajos", "dashboard", "remotos", "agenda",
        "enlaces", "enlace", "periodicos", "agentes", "bus", "notas", "equipo",  # `equipo`: lo lee telar.equipo
        "tipos", "repos", "vistas",  # `vistas`: ya leídas (telar.vistas.de_la_configuracion)
        "disparadores",  # leídos por _con_disparadores
        "terminal", "modos", "glifos", "temas", "instruccion", "mundos", "iniciativas", "avisos",
        "al_dia", "capturas", "tmux", "mensaje", "decisiones",
    }
    if desconocidas:
        sobra = ", ".join(sorted(desconocidas))
        raise ErrorDeConfig(f"claves que telar no conoce: {sobra}")

    return replace(base, **cambios)  # type: ignore[arg-type]


def _mundos_de_hoy(cambios: dict, antes: dict) -> None:
    """Lo que nombra un mundo con un nombre que ya no se usa, en los modos (`[modos.<m>] mundo`) y en los proveedores
    (`[proveedores.<p>] mundo`), con el de hoy: la configuración de esta máquina puede no saber que se renombró en otra."""
    from telar import mundos_raiz

    hay = {m.nombre for m in cambios.get("mundos", ())}

    def de_hoy(nombre):
        return mundos_raiz.hoy(antes, nombre) if isinstance(nombre, str) and nombre in antes and nombre not in hay else nombre

    if "modos" in cambios:
        cambios["modos"] = {k: {**m, "valores": {**m["valores"], "mundo": de_hoy(m["valores"]["mundo"])}}
                            if "mundo" in (m.get("valores") or {}) else m for k, m in cambios["modos"].items()}
    if "proveedores" in cambios:
        cambios["proveedores"] = {k: replace(p, opciones={**p.opciones, "mundo": de_hoy(p.opciones["mundo"])})
                                  if "mundo" in p.opciones else p for k, p in cambios["proveedores"].items()}


def _modos_de_mundos(mundos, propios: dict) -> None:
    """Que los `modos` de cada mundo existan: los de fábrica y los de `[modos]`. ErrorDeConfig con los que hay. Es para
    lo que se va a escribir (⚙ mundos, telar.mundos.ajustar); al leer, uno que no hay no cuenta (`_sin_modos_raros`)."""
    from telar import modos as mod_modos

    hay = [*mod_modos.DE_FABRICA, *(k for k in (propios or {}) if k not in mod_modos.DE_FABRICA)]
    for m in mundos:
        raro = next((x for x in m.modos if x not in hay), "")
        if raro:
            raise ErrorDeConfig(f"mundos.{m.nombre}.modos: «{raro}» no es un modo ({', '.join(hay)})")


def _sin_modos_raros(mundos, propios: dict) -> tuple[tuple, tuple[tuple[str, str], ...]]:
    """Los mundos sin los modos que nombran y no hay (uno que se borró, o táctica y estrategia en una configuración que no
    los tiene, desde que no vienen de fábrica): no cuentan, y si ninguno de los suyos hay, el mundo los tiene todos. La
    configuración se sigue leyendo; `telar doctor` dice cuáles. Devuelve los mundos y los (mundo, modo) que sobraban."""
    from telar import modos as mod_modos

    hay = {*mod_modos.DE_FABRICA, *(propios or {})}
    salida, raros = [], []
    for m in mundos:
        fuera = [x for x in m.modos if x not in hay]
        raros += [(m.nombre, x) for x in fuera]
        salida.append(replace(m, modos=tuple(x for x in m.modos if x in hay)) if fuera else m)
    return tuple(salida), tuple(raros)


def _modos_del_mundo(nombre: str, valor) -> tuple[str, ...]:
    """`[mundos.<nombre>] modos`: una lista de claves de modos, con al menos una (sin la línea, todos); sin repetir, en
    su orden: el primero es al que entra."""
    from telar import modos as mod_modos

    if not isinstance(valor, list) or not all(isinstance(x, str) and x.strip() for x in valor):
        raise ErrorDeConfig(f"mundos.{nombre}.modos: se esperaba una lista de modos (\"todo\", \"foco\"…), llegó {valor!r}")
    if not valor:
        raise ErrorDeConfig(f"mundos.{nombre}.modos: al menos uno; sin la línea, el mundo tiene todos")
    claves = []
    for x in valor:
        clave = x.strip()
        if not mod_modos.CLAVE.match(clave):
            raise ErrorDeConfig(f"mundos.{nombre}.modos: «{x}» no es la clave de un modo (minúsculas, números y guiones)")
        claves.append(clave)
    return tuple(dict.fromkeys(claves))


def _temas_nombrados(datos: dict) -> list[str]:
    """Los temas que nombran los modos y los mundos de ese TOML (`[modos.<m>] tema`, `[mundos.<n>] tema`), sin revisar."""
    salida = []
    for clave in ("modos", "mundos"):
        tabla = datos.get(clave)
        for cuerpo in (tabla.values() if isinstance(tabla, dict) else ()):
            tema = cuerpo.get("tema") if isinstance(cuerpo, dict) else None
            if isinstance(tema, str) and tema:
                salida.append(tema)
    return salida


def _temas_de_modos(modos: dict, temas: tuple[str, ...]) -> None:
    """El tema de cada modo, uno que se puede poner: de fábrica o propio (`[temas.<nombre>] base`). ErrorDeConfig si no."""
    for clave, modo in (modos or {}).items():
        tema = (modo.get("valores") or {}).get("tema") if isinstance(modo, dict) else None
        if tema and tema not in temas:
            raise ErrorDeConfig(f"modos.{clave}.tema: uno de {', '.join(temas)}; llegó {tema!r}")


def _mundos(tabla: dict, *, temas: tuple[str, ...] | None = None) -> tuple[tuple[Mundo, ...], str]:
    """`[mundos.<nombre>]` con `areas`, `rutas`, `etiquetas`, `horario`, `color`, `tema`, `modos`, `arte` e `interlocutor`, en su orden, y `[mundos] fuera`
    (el que rige fuera de todo horario). Un área, una ruta o una etiqueta en dos mundos es un error: no se sabría a cuál
    pertenece lo que la tiene (una ruta dentro de otra sí vale: gana la más larga). `temas`, los que puede llevar uno (de
    fábrica y propios); sin ellos, los de fábrica."""
    from telar import horario as mod_horario
    from telar.modos import TEMAS

    validos = temas or TEMAS

    mundos, de_area, de_ruta, de_etiqueta = [], {}, {}, {}
    ajustes = {k: v for k, v in tabla.items() if not isinstance(v, dict)}
    sobra = set(ajustes) - {"fuera"}
    if sobra:
        raise ErrorDeConfig(f"mundos.{sorted(sobra)[0]}: no existe (fuera, o una tabla [mundos.<nombre>])")
    for nombre, cuerpo in tabla.items():
        if nombre in ajustes:
            continue
        cuerpo = _tabla(cuerpo, f"mundos.{nombre}")
        if not re.fullmatch(r"[^\s,:/]+", nombre) or nombre == SIN_CLASIFICAR:
            raise ErrorDeConfig(f"mundos.{nombre}: un mundo se llama con una palabra, sin espacios, «,», «:» ni «/», "
                                f"y no «{SIN_CLASIFICAR}» (es lo que no calza en ninguno)")
        sobra = set(cuerpo) - {"areas", "rutas", "etiquetas", "horario", "color", "tema", "modos", "arte", "interlocutor"}
        if sobra:
            raise ErrorDeConfig(f"mundos.{nombre}.{sorted(sobra)[0]}: no existe (areas, rutas, etiquetas, horario, color, "
                                "tema, modos, arte o interlocutor)")
        listas = {}
        for campo in ("areas", "rutas", "etiquetas"):
            valor = cuerpo.get(campo, [])
            if not isinstance(valor, list) or not all(isinstance(x, str) and x.strip() for x in valor):
                raise ErrorDeConfig(f"mundos.{nombre}.{campo}: se esperaba una lista de textos, llegó {valor!r}")
            listas[campo] = tuple(dict.fromkeys(x.strip() for x in valor))
        for area in listas["areas"]:
            if de_area.setdefault(area, nombre) != nombre:
                raise ErrorDeConfig(f"mundos.{nombre}.areas: «{area}» ya es de «{de_area[area]}»")
        for ruta in listas["rutas"]:
            if ".." in Path(ruta).parts:
                raise ErrorDeConfig(f"mundos.{nombre}.rutas: «{ruta}» no puede subir con «..»: relativa a la raíz, o absoluta")
            if de_ruta.setdefault(ruta.rstrip("/") + "/", nombre) != nombre:
                raise ErrorDeConfig(f"mundos.{nombre}.rutas: «{ruta}» ya es de «{de_ruta[ruta.rstrip('/') + '/']}»")
        for etiqueta in listas["etiquetas"]:
            if de_etiqueta.setdefault(etiqueta, nombre) != nombre:
                raise ErrorDeConfig(f"mundos.{nombre}.etiquetas: «{etiqueta}» ya es de «{de_etiqueta[etiqueta]}»")
        try:
            tramos = mod_horario.leer_horario(cuerpo.get("horario"))
        except ValueError as e:
            raise ErrorDeConfig(f"mundos.{nombre}.horario: {e}") from None
        color = cuerpo.get("color", "")
        if color and color not in TINTAS_MUNDO:
            raise ErrorDeConfig(f"mundos.{nombre}.color: una de {', '.join(TINTAS_MUNDO)}; llegó {color!r}")
        tema = cuerpo.get("tema", "")
        if tema and tema not in validos:
            raise ErrorDeConfig(f"mundos.{nombre}.tema: uno de {', '.join(validos)}; llegó {tema!r}")
        modos = _modos_del_mundo(nombre, cuerpo["modos"]) if "modos" in cuerpo else ()
        # el arte: solo su clave (que exista lo sabe la página, que tiene los de fábrica: uno que no hay lleva el que le toca)
        arte = cuerpo.get("arte", "")
        if not isinstance(arte, str) or (arte and not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,31}", arte)):
            raise ErrorDeConfig(f"mundos.{nombre}.arte: la clave de un arte (minúsculas, números y guiones: «telar», "
                                f"«cielo», o el nombre de un <raiz>/.telar/arte/<clave>.txt); llegó {arte!r}")
        # el interlocutor: solo su forma (que ese agente exista lo dice `telar doctor`: su carpeta puede no haber llegado aquí)
        interlocutor = cuerpo.get("interlocutor", "")
        if not isinstance(interlocutor, str) or re.search(r"[/:@\n]", interlocutor) or len(interlocutor) > 80:
            raise ErrorDeConfig(f"mundos.{nombre}.interlocutor: la carpeta o el nombre de un agente residente (telar agentes); "
                                f"llegó {interlocutor!r}")
        mundos.append(Mundo(nombre=nombre, areas=listas["areas"], rutas=listas["rutas"], etiquetas=listas["etiquetas"],
                            horario=tramos, color=color, tema=tema, modos=modos, arte=arte, interlocutor=interlocutor.strip()))
    fuera = ajustes.get("fuera", "")
    if not isinstance(fuera, str) or (fuera and fuera not in [m.nombre for m in mundos]):
        raise ErrorDeConfig(f"mundos.fuera: el nombre de uno de los mundos declarados "
                            f"({', '.join(m.nombre for m in mundos) or 'no hay'}); llegó {fuera!r}")
    return tuple(mundos), fuera


def _iniciativas(tabla: dict) -> Iniciativas:
    """`[iniciativas]`: `estados` (el vocabulario, una lista), `sinonimos` (lo escrito → un estado), `clases` (un estado →
    su clase, telar.iniciativas.CLASES) y `fuentes` (lo que dice `estado_fuente` en una ficha → cómo se muestra). Dos
    estados que solo cambian en tildes o mayúsculas son el mismo, y es un error; un sinónimo que también es estado,
    también."""
    from telar import iniciativas as ini

    sobra = set(tabla) - {"estados", "sinonimos", "clases", "fuentes"}
    if sobra:
        raise ErrorDeConfig(f"iniciativas.{sorted(sobra)[0]}: no existe (estados, sinonimos, clases o fuentes)")

    def texto(v: object, donde: str, largo: int = 40) -> str:
        if not isinstance(v, str) or not v.strip() or "\n" in v or len(v.strip()) > largo:
            raise ErrorDeConfig(f"{donde}: se esperaba un texto de una línea, de hasta {largo} letras; llegó {v!r}")
        return " ".join(v.split())

    crudos = tabla.get("estados", [])
    if not isinstance(crudos, list):
        raise ErrorDeConfig(f"iniciativas.estados: se esperaba una lista de estados, llegó {crudos!r}")
    estados: list[str] = []
    for v in crudos:
        e = texto(v, "iniciativas.estados")
        if any(ini.normalizar(x) == ini.normalizar(e) for x in estados):
            raise ErrorDeConfig(f"iniciativas.estados: «{e}» está dos veces")
        estados.append(e)
    por_norma = {ini.normalizar(e): e for e in estados}

    def del_vocabulario(v: object, donde: str) -> str:
        e = por_norma.get(ini.normalizar(texto(v, donde)))
        if e is None:
            raise ErrorDeConfig(f"{donde}: «{v}» no es uno de iniciativas.estados ({', '.join(estados) or 'no hay'})")
        return e

    crudos_s = tabla.get("sinonimos", {})
    if not isinstance(crudos_s, dict):
        raise ErrorDeConfig(f"iniciativas.sinonimos: se esperaba una tabla, «lo escrito» = «estado»; llegó {crudos_s!r}")
    sinonimos: list[tuple[str, str]] = []
    for de, a in crudos_s.items():
        de = texto(de, "iniciativas.sinonimos")
        if ini.normalizar(de) in por_norma:
            raise ErrorDeConfig(f"iniciativas.sinonimos.{de}: ya es un estado; un sinónimo es lo que vale como otro")
        if any(ini.normalizar(x) == ini.normalizar(de) for x, _ in sinonimos):
            raise ErrorDeConfig(f"iniciativas.sinonimos: «{de}» está dos veces")
        sinonimos.append((de, del_vocabulario(a, f"iniciativas.sinonimos.{de}")))

    crudas_c = tabla.get("clases", {})
    if not isinstance(crudas_c, dict):
        raise ErrorDeConfig(f"iniciativas.clases: se esperaba una tabla, «estado» = «clase»; llegó {crudas_c!r}")
    clases: list[tuple[str, str]] = []
    for e, c in crudas_c.items():
        e = del_vocabulario(e, "iniciativas.clases")
        if c not in ini.CLASES:
            raise ErrorDeConfig(f"iniciativas.clases.{e}: una de {', '.join(ini.CLASES)}; llegó {c!r}")
        clases.append((e, c))

    crudas_f = tabla.get("fuentes", {})
    if not isinstance(crudas_f, dict):
        raise ErrorDeConfig(f"iniciativas.fuentes: se esperaba una tabla, «lo que dice estado_fuente» = «cómo se muestra»; "
                            f"llegó {crudas_f!r}")
    fuentes: list[tuple[str, str]] = []
    for de, nombre in crudas_f.items():
        de = texto(de, "iniciativas.fuentes")
        if any(ini.normalizar(x) == ini.normalizar(de) for x, _ in fuentes):
            raise ErrorDeConfig(f"iniciativas.fuentes: «{de}» está dos veces")
        fuentes.append((de, texto(nombre, f"iniciativas.fuentes.{de}")))
    if (sinonimos or clases) and not estados:
        raise ErrorDeConfig("iniciativas: sinonimos y clases son de los estados de iniciativas.estados, que no hay")
    return Iniciativas(estados=tuple(estados), sinonimos=tuple(sinonimos), clases=tuple(clases), fuentes=tuple(fuentes))


def _entorno(cfg: Config) -> Config:
    """Las variables `TELAR_*` pisan lo que diga el archivo."""
    cambios: dict[str, object] = {}
    if v := os.environ.get("TELAR_MULTIPLEXOR"):
        if v not in MULTIPLEXORES:
            raise ErrorDeConfig(f"TELAR_MULTIPLEXOR: {v!r} no es uno de: {', '.join(MULTIPLEXORES)}")
        cambios["multiplexor"] = v
    if v := os.environ.get("TELAR_SESION"):
        cambios["sesion"] = v
    if v := os.environ.get("TELAR_RAIZ"):
        cambios["raiz"] = Path(v).expanduser().absolute()
    if v := os.environ.get("TELAR_ESTADO"):
        cambios["estado"] = Path(v).expanduser()
    if v := os.environ.get("TELAR_PERFIL"):
        cambios["perfil"] = Path(v).expanduser()
    return replace(cfg, **cambios) if cambios else cfg  # type: ignore[arg-type]


def cargar(ruta: Path | None = None, *, tolerar_modulos: bool = False) -> Config:
    """Lee la configuración. Sin archivo, devuelve los valores por defecto.

    `ruta` explícita manda sobre `$TELAR_CONFIG`; si esa ruta no existe, es un
    error, porque alguien la pidió a propósito.

    Un módulo declarado que no se puede leer (su carpeta o su `modulo.toml` no están, o el manifiesto
    está mal, o `modulos.toml` no se lee) es un error. Con `tolerar_modulos`, se deja fuera y queda
    anotado en `modulos_rotos`: así carga `telar doctor`, que tiene que poder decir qué está mal.
    """
    explicita = ruta is not None
    destino = Path(ruta).expanduser() if ruta is not None else ruta_config()

    if not destino.exists():
        if explicita:
            raise ErrorDeConfig(f"no existe el archivo de configuración: {destino}")
        return _entorno(Config())

    try:
        with destino.open("rb") as f:
            datos = tomllib.load(f)
    except tomllib.TOMLDecodeError as e:
        raise ErrorDeConfig(f"{destino}: TOML mal formado: {e}") from e
    except OSError as e:
        raise ErrorDeConfig(f"{destino}: no se pudo leer: {e}") from e

    rotos: list | None = [] if tolerar_modulos else None
    datos = _con_instalados(datos, destino, rotos)
    return _entorno(desde_dict(datos, origen=destino, rotos=rotos, tolerar_temas=True))


def _con_instalados(datos: dict, destino: Path, rotos: list | None = None) -> dict:
    """Los módulos que instaló `telar modulo` (`modulos.toml`, al lado), junto a los `[modulos]` a mano.
    Con `rotos`, un `modulos.toml` que no se lee se anota ahí (y quedan solo los de a mano)."""
    from telar import modulos as mod_modulos

    try:
        instalados = mod_modulos.leer_instalados(destino.parent / mod_modulos.INSTALADOS)
    except mod_modulos.ErrorDeModulo as e:
        if rotos is None:
            raise ErrorDeConfig(str(e)) from None
        rotos.append((mod_modulos.INSTALADOS, str(e)))
        instalados = {}
    a_mano = datos.get("modulos", {}) if isinstance(datos.get("modulos"), dict) else {}
    # un [modulos.x] sin carpeta, con solo `atajo` (o `activo`), no declara un módulo: ajusta el instalado con ese
    # nombre. El de uno que no está instalado no hace nada (desinstalarlo no rompe la configuración); doctor lo dice
    ajustes = {n: c for n, c in a_mano.items()
               if isinstance(c, dict) and "carpeta" not in c and set(c) <= {"atajo", "activo"}}
    if not instalados and not ajustes:
        return datos
    juntos = {n: c for n, c in a_mano.items() if n not in ajustes}
    for nombre in ajustes:
        if nombre not in instalados and rotos is not None:
            rotos.append((nombre, f"modulos.{nombre}: no tiene carpeta, y no hay un módulo «{nombre}» instalado que"
                                  " ajustar: dale su carpeta, o instálalo con telar modulos"))
    for nombre, d in instalados.items():
        if d.get("activo") is False:
            continue  # apagado (telar modulos desactivar): instalado, pero no aporta nada
        if nombre in ajustes:
            juntos[nombre] = {**ajustes[nombre], "carpeta": str(d.get("carpeta", ""))}
            continue
        if nombre in a_mano:
            mensaje = f"modulos.{nombre}: está en la configuración y también instalado con telar modulo"
            if rotos is None:
                raise ErrorDeConfig(mensaje)
            rotos.append((nombre, mensaje))  # queda el de a mano
            continue
        juntos[nombre] = {"carpeta": str(d.get("carpeta", ""))}
    return {**datos, "modulos": juntos}


# ── escribir el calendario ─────────────────────────────────────────────────────────

_CABEZA_CALENDARIO = "[proveedores.calendario]"


def fuente_calendario(valor: str) -> tuple[str, str]:
    """(`url` o `archivo`, valor normalizado). `webcal://` es https con otro nombre.

    `gws` y `ninguno` no son fuentes iCal sino tipos, y los resuelve `escribir_calendario`.
    """
    valor = valor.strip()
    if not valor:
        raise ErrorDeConfig("falta la dirección del calendario")
    if valor.lower().startswith("webcal://"):
        valor = "https://" + valor[len("webcal://"):]
    if valor.lower().startswith(("https://", "http://")):
        return "url", valor
    ruta = Path(valor).expanduser()
    if not ruta.is_file():
        raise ErrorDeConfig(
            f"«{valor}» no es una dirección https ni un archivo .ics que exista"
        )
    return "archivo", str(ruta)


def escribir_calendario(valor: str, ruta: Path | None = None) -> Path:
    """Deja `[proveedores.calendario]` apuntando a esa fuente, y nada más.

    `valor` es una dirección iCal (https, webcal) o un archivo .ics; o bien `gws`, para
    leerlo con la CLI de Google Workspace; o `ninguno`, para desconectarlo.

    Se reemplaza la tabla si ya había una (la de verdad, no la que está comentada en el
    ejemplo) y el resto del archivo queda como estaba, comentarios incluidos. Antes de
    escribir se comprueba que el resultado se siga leyendo: un archivo que telar no
    entiende es peor que un calendario sin conectar.

    El archivo queda legible solo por su dueño: una dirección iCal privada es un
    secreto, porque cualquiera que la tenga ve la agenda.
    """
    eleccion = valor.strip().lower()
    if eleccion in ("gws", "ninguno"):
        lineas = [f'tipo = "{eleccion}"']
    else:
        clave, fuente = fuente_calendario(valor)
        lineas = ['tipo = "ics"', f"{clave} = {_cadena_toml(fuente)}"]
    destino = Path(ruta).expanduser() if ruta is not None else ruta_config()
    texto = destino.read_text(encoding="utf-8") if destino.exists() else ""

    renglones = texto.splitlines()
    salida: list[str] = []
    dentro = False
    for r in renglones:
        limpio = r.strip()
        if limpio == _CABEZA_CALENDARIO:
            dentro = True
            continue
        if dentro and limpio.startswith("["):
            dentro = False
        if not dentro:
            salida.append(r)
    while salida and not salida[-1].strip():
        salida.pop()

    bloque = [
        "",
        "# La agenda del día (lo escribió `telar config --calendario`): ics, gws o ninguno.",
        _CABEZA_CALENDARIO,
        *lineas,
    ]
    nuevo = "\n".join(salida + bloque) + "\n"

    revisar_antes_de_escribir(texto, nuevo, destino)

    destino.parent.mkdir(parents=True, exist_ok=True)
    temporal = destino.with_name(destino.name + ".nuevo")
    temporal.write_text(nuevo, encoding="utf-8")
    os.chmod(temporal, 0o600)
    os.replace(temporal, destino)
    return destino


def _cadena_toml(valor: str) -> str:
    """Una cadena TOML básica. Las secuencias de escape de JSON son válidas en TOML."""
    import json

    return json.dumps(valor, ensure_ascii=False)


def escribir_clave(tabla: str, clave: str, valor: object, ruta: Path | None = None, *, revisar=None) -> Path:
    """Pone `clave = valor` en `[tabla]`, o la quita si `valor` es None.

    `valor` es un texto, un número o una lista de textos.

    Toca solo esa línea: el resto del archivo, comentarios incluidos, queda como estaba.
    Si la tabla no existe se agrega al final. Igual que con el calendario, antes de
    escribir se comprueba que el resultado se siga leyendo: como configuración o, con `revisar(antes, nuevo, destino)`,
    como lo diga quien escribe (un archivo de la raíz que no es una configuración, telar.mundos_raiz).
    """
    destino, texto, nuevo = _con_clave(tabla, clave, valor, ruta)
    (revisar or revisar_antes_de_escribir)(texto, nuevo, destino)
    destino.parent.mkdir(parents=True, exist_ok=True)
    temporal = destino.with_name(destino.name + ".nuevo")
    temporal.write_text(nuevo, encoding="utf-8")
    if destino.exists():
        os.chmod(temporal, destino.stat().st_mode & 0o777)
    os.replace(temporal, destino)
    return destino


def _con_clave(tabla: str, clave: str, valor: object, ruta: Path | None = None) -> tuple[Path, str, str]:
    """(el archivo, su texto de antes, el texto con `clave = valor` en `[tabla]`): lo que escribiría `escribir_clave`."""
    destino = Path(ruta).expanduser() if ruta is not None else ruta_config()
    texto = destino.read_text(encoding="utf-8") if destino.exists() else ""
    renglones = texto.splitlines()
    cabeza = f"[{tabla}]"
    nueva = f"{clave} = {_valor_toml(valor)}" if valor is not None else None

    try:
        i = next(n for n, r in enumerate(renglones) if r.strip() == cabeza)
    except StopIteration:
        i = -1
    if i < 0:
        if nueva is not None:
            while renglones and not renglones[-1].strip():
                renglones.pop()
            renglones += ["", cabeza, nueva]
    else:
        fin = next((n for n in range(i + 1, len(renglones)) if renglones[n].strip().startswith("[")),
                   len(renglones))
        donde = next((n for n in range(i + 1, fin)
                      if renglones[n].split("=", 1)[0].strip() == clave and not renglones[n].lstrip().startswith("#")),
                     -1)
        if donde >= 0:
            if nueva is None:
                del renglones[donde]
            else:
                renglones[donde] = nueva
        elif nueva is not None:
            ultimo = max((n for n in range(i, fin) if renglones[n].strip()), default=i)
            renglones.insert(ultimo + 1, nueva)
    return destino, texto, "\n".join(renglones) + "\n"


def revisar_antes_de_escribir(antes: str, nuevo: str, destino: Path) -> None:
    """Que lo que se va a escribir en `destino` se siga leyendo, como lo lee `cargar`: con los módulos instalados al lado
    (`modulos.toml`), así que un `[modulos.x]` con solo `atajo` ajusta al instalado y no le falta la carpeta. Lo que
    `cargar` no lee (un módulo que no se lee, un `[modulos.x]` sin carpeta y con algo más que un ajuste) no se escribe.

    Lo que `cargar` deja pasar no se agrega, pero si ya estaba no impide escribir otra cosa: un modo o un mundo que nombra
    un tema que no hay (uno propio que se borró en la raíz desde otra máquina), o un `[modulos.x]` que ajusta a uno que no
    está instalado (se desinstaló después). ErrorDeConfig («no escribí nada: …») si no."""
    try:
        problemas = _lo_que_deja_pasar(nuevo, destino)
    except (tomllib.TOMLDecodeError, ErrorDeConfig) as e:
        raise ErrorDeConfig(f"no escribí nada: el resultado no se podría leer ({e})") from e
    if not problemas:
        return
    try:
        ya = _lo_que_deja_pasar(antes, destino) if antes else {}
    except (tomllib.TOMLDecodeError, ErrorDeConfig):
        ya = {}
    nuevos = [m for k, m in problemas.items() if k not in ya]
    if not nuevos:
        return
    try:  # el error que daría sin dejar pasar los temas nombra mejor el que falta
        desde_dict(_con_instalados(tomllib.loads(nuevo), destino), origen=destino)
        error = nuevos[0]
    except ErrorDeConfig as e:
        error = str(e)
    raise ErrorDeConfig(f"no escribí nada: el resultado no se podría leer ({error})")


def _lo_que_deja_pasar(texto: str, destino: Path) -> dict:
    """Ese texto de configuración leído como lo lee `cargar` (ErrorDeConfig o TOMLDecodeError si no se lee): lo que deja
    pasar y `telar doctor` dice, {qué: por qué}. Los temas que se nombran y no hay, y los ajustes (`[modulos.x]` con
    solo `atajo` o `activo`) de un módulo que no está instalado."""
    datos = tomllib.loads(texto)
    leida = desde_dict(_con_instalados(datos, destino), origen=destino, tolerar_temas=True)
    sueltos: list = []
    _con_instalados(datos, destino, sueltos)  # ya se leyó entero: lo único que anota son los ajustes sin módulo
    return {**{("tema", t): f"no hay un tema «{t}»" for t in leida.temas_faltan},
            **{("ajuste", n): m for n, m in sueltos}}


def ensayar_clave(tabla: str, clave: str, valor: object, ruta: Path | None = None) -> tuple[Path, str]:
    """Lo que haría `escribir_clave` sin escribir: (el archivo, "" si se podría escribir o por qué no). Pasa el texto
    nuevo por la misma revisión y mira que se pueda escribir donde va (para un `--seco` que pruebe lo que va a hacer)."""
    destino, antes, nuevo = _con_clave(tabla, clave, valor, ruta)
    try:
        revisar_antes_de_escribir(antes, nuevo, destino)
    except ErrorDeConfig as e:
        return destino, str(e)
    return destino, por_que_no_se_escribe(destino)


def por_que_no_se_escribe(ruta: Path) -> str:
    """Por qué no se podría escribir `ruta` como se escribe aquí (un temporal al lado y `os.replace`), o "" si se puede."""
    carpeta = ruta.parent
    while not carpeta.exists() and carpeta != carpeta.parent:
        carpeta = carpeta.parent  # la carpeta que falta se crea: importa la primera que hay
    if not carpeta.is_dir():
        return f"{carpeta} no es una carpeta"
    if not os.access(carpeta, os.W_OK | os.X_OK):
        return f"no se puede escribir en {carpeta}"
    return ""


def _valor_toml(valor: object) -> str:
    """Un valor TOML en una línea: texto, número o lista de textos (JSON sirve para los tres)."""
    import json
    import math

    if isinstance(valor, float) and math.isfinite(valor):
        return repr(valor)
    if isinstance(valor, bool) or not isinstance(valor, (str, int, list, tuple)):
        raise ErrorDeConfig(f"no sé escribir {valor!r} en la configuración")
    return json.dumps(list(valor) if isinstance(valor, tuple) else valor, ensure_ascii=False)

