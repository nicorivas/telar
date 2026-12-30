"""La CLI de telar: solo el despachador.

Aquí no vive ninguna orden. Este archivo resuelve las banderas globales, arma el
contexto (configuración y perfil) y le pasa el resto a la orden, que vive en su
propio módulo `telar.ordenes.<nombre>`. Cada orden expone:

    def main(argv: list[str], ctx: Contexto) -> int

`argv` son los argumentos que quedaron después del nombre de la orden; el entero
que devuelve es el código de salida. Una orden que no existe todavía se dice en
voz alta y sale con 2: es un esqueleto, no un misterio.
"""

from __future__ import annotations

import importlib
import os
import sys
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from telar import __version__, salida
from telar.config import Config, ErrorDeConfig
from telar.config import cargar as cargar_config
from telar.perfil import ErrorDePerfil, Perfil
from telar.perfil import cargar_todos as cargar_perfiles

__all__ = ["ALIAS", "Contexto", "ORDENES", "main"]

#: Las órdenes que telar va a tener, con su línea de ayuda. El módulo de cada una
#: es `telar.ordenes.<nombre>`; mientras no exista, el despachador lo dice.
ORDENES: dict[str, str] = {
    "init": "Escribir la configuración y preparar el estado.",
    "doctor": "Revisar multiplexor, sesión, perfil, proveedores y ganchos.",
    "tejer": "Levantar la sesión, o reengancharla si ya está viva.",
    "hilos": "Los hilos de esta máquina, con su estado; con --red, también los de las demás.",
    "hilo": "Vincular, renombrar, priorizar, archivar: actuar sobre un hilo.",
    "ficha": "Lo que el documento de un hilo dice de sí mismo.",
    "codigos": "Los códigos que un hilo nombra (H3, PEN-07, T84) y lo que es cada uno.",
    "ir": "Poner el foco en un hilo.",
    "vincular": "Asociar un hilo a una carpeta del repositorio.",
    "fecha": "Cambiar una fecha (su inicio, su fin) donde vive: la celda de su documento, su tarea, su programa.",
    "fechas": "Lo que tiene día (actividades, hitos, sesiones), venga de donde venga.",
    "productos": "Lo que se vende y sus ideas: la lista, el backlog y el tablero; crear y mover una idea.",
    "rutinas": "Lo que se repite, y si se hizo: cada rutina con su estado, calculado con su prueba.",
    "rutina": "Una rutina: verla, marcarla hecha, saltar un periodo, pausarla o crear la tarea de su edición.",
    "barrido": "Que toda tarea de un agente se revise cada día: cuántas faltan, la próxima tanda y cerrarla.",
    "aviso": "Un aviso en la pantalla de otra máquina, por el bus.",
    "archivo": "Mandar un archivo a la carpeta de entrada de otra máquina, por el bus.",
    "abrir": "Mostrarle un documento a la persona: en su navegador, con sus comentarios (en vez de open file://).",
    "mostrar": "Mostrarle capturas a la persona: una dirección que las abre con un clic, en cualquiera de sus máquinas.",
    "cambio": "Avisar que algo cambió (las tareas), cuando lo escribió un programa de afuera: lo numera.",
    "commit": "Commitear solo unas rutas y subirlas, sin pisar lo que otros dejaron a medias.",
    "desplegar": "Dejar corriendo lo que está en main en todas las máquinas donde vive el repositorio.",
    "hoy": "El día en una pantalla: agenda, quién te espera, qué falta.",
    "mirar": "Engancharse a la ventana de un hilo en esta terminal, sin tocar lo que ven los demás.",
    "vista": "Qué se muestra en la página y dónde aparece (una pestaña, una app, un grupo de hilos, lo de un día): las que "
             "hay, y lo que muestra una.",
    "objeto": "Cualquier objeto por su dirección (tarea:T366), o los de un tipo (tarea:): verlos y aplicarles una acción.",
    "tareas": "Revisar las tareas que un repositorio guarda en la carpeta de cada proyecto (tareas validar).",
    "comentarios": "Los comentarios sobre un archivo: encontrarlos, leerlos con su ancla, responder y resolver.",
    "esperas": "Lo que te espera, junto: decisiones, y permisos y preguntas en vivo de los hilos.",
    "decisiones": "Las decisiones de la persona, cada una sobre una tarea: plantear una, verlas, retirarla o replantearla.",
    "contestar": "Contestar una decisión (lo que te espera), venga de donde venga: con una de sus opciones o con texto.",
    "buscar": "Buscar en todo junto: lo que espera, las tareas, las casillas, los hilos, los proyectos, los objetos de los "
              "módulos y los bloques.",
    "modulos": "Los módulos instalados (una carpeta con modulo.toml) y lo que aporta cada uno.",
    "directorio": "Los hilos remotos de cada persona de una máquina compartida: leerlos y publicar los propios.",
    "espejo": "Los hilos de otra máquina, vistos desde esta.",
    "equipo": "Que una persona de confianza vea tus tareas del equipo y te sugiera prioridades.",
    "persona": "Las personas de este servidor: darles de alta con un perfil, verlas, cerrarles el acceso.",
    "servidor": "Un lugar para ti en el servidor, que alberga hilos de varias personas.",
    "imagen": "Llevar una imagen del portapapeles (o un archivo) a la máquina donde corre el hilo.",
    "puerta": "La puerta de un servidor con alojados: una sola dirección, y cada persona a su telar.",
    "serve": "La API de telar: los mismos datos que la CLI, por HTTP, desde un proceso que se queda.",
    "periodicos": "Los procesos que corren solos, cada cierto tiempo o al cambiar algo: verlos, crearlos, cambiarlos.",
    "mensaje": "Escribirle a un hilo, a un agente o a otra persona, por su nombre, su dirección o lo que hay que hacer.",
    "nota": "Dejar una nota en un hilo (lo que conviene recordar de su conversación), editarla, borrarla o mandarla "
            "como prompt.",
    "hecho": "Anotar en «lo hecho» algo que hizo un agente y que a la persona le conviene saber, con cómo se deshace.",
    "notas": "Las notas de un hilo, en orden, con quién las dejó y cuándo.",
    "compartir": "Llevar algo de afuera (un enlace, un texto) a un hilo, a un agente o a un proveedor que lo recibe.",
    "nodo": "Esta máquina en el bus: recibe lo suyo, avisa a sus hilos y publica su estado.",
    "bus": "Las cuentas del bus: una por persona, que el servidor hace cumplir.",
    "tmux": "El socket de tmux de telar: cuál es, y mudarlo fuera de /tmp (con el reinicio de tmux).",
    "instalar": "Dejar esta máquina andando de una vez: configuración, página, servicio y agente.",
    "evento": "Las notas de los eventos del día: verlas y dejarle una a un evento.",
    "proyectos": "Todas las unidades del perfil, y abrir un hilo cargando una.",
    "atencion": "Qué dice el agente de cada hilo: trabajando, espera, terminó.",
    "agente": "El agente que corre en un hilo: sus ganchos, sus conversaciones.",
    "agentes": "Los agentes residentes y lo que declara cada uno en su agente.toml.",
    "tiempo": "Cuánto estuvo arriba cada hilo, medido por el foco.",
    "accion": "Correr una acción declarada por el perfil.",
    "config": "Mostrar la configuración resuelta y de dónde salió.",
    "campos": "Los campos que se cambian en cada tipo de unidad: verlos, y agregar, cambiar o quitar uno del perfil.",
    "temas": "Dónde vive cada tema (en la raíz, para todas las máquinas, o solo en esta), y pasarlos a la raíz.",
    "mundos": "Cuándo rige cada mundo y dónde vive su horario (en la raíz, para todas las máquinas, o solo en esta), y "
              "pasarlo a la raíz.",
    "perfil": "Mostrar el perfil del repositorio y qué documentos alcanza.",
    "pendientes": "telar objeto tarea:",
    "pendiente": "telar mensaje tarea:… --escribir, y telar objeto tarea:… completar o asignar",
    "tarea": "telar objeto tarea:… ficha",
    "tipo": "telar objeto tarea:…, con sus acciones",
    "preguntas": "telar decisiones",
    "encargar": "telar mensaje <agente> … --modo encargo, y telar agentes liberar",
    "actuar": "telar mensaje <a quién, o sobre qué> …, con --nuevo, --escribir o --donde",
    "correo": "telar mensaje usuario+hilo@servidor -s …",
    "reunion": "telar mensaje reunion:\"<título>\" [--hora HH:MM] --modo pedido, o --donde",
    "disparadores": "telar periodicos",
    "atajo": "telar mensaje --guardado <clave>",
    "bloque": "telar vista <clave>, o telar vista --aparece pestana",
    "app": "telar vista <clave>, o telar vista --aparece apps",
    "seccion": "telar vista <clave>, o telar vista --aparece hilos",
    "resultado": "telar vista <clave> [día], o telar vista --aparece dia",
}

#: Las que quedaron como alias: entregan lo mismo de siempre y avisan, en una línea por stderr, qué orden las reemplaza
#: (docs/desarrollar.md, «Lo nuevo dice qué reemplaza»). Su ayuda, arriba, es esa orden.
ALIAS = frozenset({
    "pendientes", "pendiente", "tarea", "tipo", "preguntas",
    "encargar", "actuar", "correo", "reunion",
    "disparadores", "atajo",
    "bloque", "app", "seccion", "resultado",
})

AYUDA = f"""\
telar {__version__} — un telar para hilos de trabajo.

  telar [banderas] <orden> [argumentos]

Banderas globales:
  -c, --config RUTA   archivo de configuración (por defecto, $TELAR_CONFIG o
                      ~/.config/telar/config.toml)
  -r, --raiz RUTA     raíz del repositorio de trabajo (pisa la de la configuración)
  -V, --version       la versión y nada más
  --otra-persona      con mensaje, desde un hilo: sí, es para otra persona
  --abrir             con mensaje, desde un hilo: sí, abre un hilo aparte o deja algo escrito en la entrada de otro
  -h, --help          esto

Órdenes:
{chr(10).join(f"  {n:<13}{d}" for n, d in ORDENES.items() if n not in ALIAS)}

Alias, que siguen andando y avisan qué orden los reemplaza:
{chr(10).join(f"  {n:<13}{d}" for n, d in ORDENES.items() if n in ALIAS)}

Cada orden explica lo suyo con --help, y lo que imprime con --json es un contrato:
está escrito en docs/contratos.md.

telar no decide qué es un proyecto: eso lo declara el repositorio de trabajo en su
.telar/perfil.yaml. Ver docs/perfil.md.
"""


@dataclass(slots=True)
class Contexto:
    """Lo que toda orden recibe. El perfil se lee la primera vez que se pide."""

    config: Config
    #: lo que se dijo antes de la orden (`--otra-persona`, `--abrir`): telar.ordenes.mensaje lo pide desde un hilo
    permite: frozenset[str] = frozenset()
    _perfil: Perfil | None = None
    #: de dónde sale el perfil, si no se lee de nuevo: el servicio guarda uno mientras sus archivos no cambian
    #: (telar.aparte.ContextoDelServicio)
    _de_perfil: Callable[[Config], Perfil] | None = None

    @property
    def perfil(self) -> Perfil:
        if self._perfil is None:
            self._perfil = self._de_perfil(self.config) if self._de_perfil is not None else cargar_perfiles(self.config)
        return self._perfil

    @property
    def raiz(self) -> Path:
        return self.config.raiz


#: las banderas que van antes de la orden y no después, y con qué órdenes: ahí no calzan con el permiso que telar le
#: instala al agente (`Bash(telar mensaje:*)`, telar.agente.claude_code), y su motor le pregunta a la persona
PERMITE = {"otra-persona": ("mensaje", "correo"), "abrir": ("mensaje",)}

#: las órdenes que arrancan aunque un módulo declarado no se pueda leer (lo dejan fuera y lo anotan en
#: `Config.modulos_rotos`); las demás se niegan, como siempre.
TOLERAN_MODULOS_ROTOS = frozenset({"doctor"})


def _error(mensaje: str) -> int:
    print(f"telar: {mensaje}", file=sys.stderr)
    return 2


def _banderas(argv: list[str]) -> tuple[dict[str, str], list[str]]:
    """Separa las banderas globales del resto. La primera palabra suelta es la orden.

    Se hace a mano y no con argparse porque las banderas de cada orden son de cada
    orden: aquí no se conocen y no hay que tocarlas.
    """
    opciones: dict[str, str] = {}
    resto: list[str] = []
    i = 0
    con_valor = {"-c": "config", "--config": "config", "-r": "raiz", "--raiz": "raiz"}
    solas = {"-h": "ayuda", "--help": "ayuda", "-V": "version", "--version": "version",
             **{f"--{n}": n for n in PERMITE}}

    while i < len(argv):
        arg = argv[i]
        if arg in con_valor:
            if i + 1 >= len(argv):
                raise ValueError(f"{arg} necesita un valor")
            opciones[con_valor[arg]] = argv[i + 1]
            i += 2
            continue
        if arg in solas:
            opciones[solas[arg]] = "sí"
            i += 1
            continue
        if arg.startswith("-") and arg != "-":
            raise ValueError(f"bandera desconocida: {arg}")
        # la primera palabra suelta es la orden; de ahí en adelante, es de ella
        resto = argv[i:]
        break

    return opciones, resto


def main(argv: list[str] | None = None) -> int:
    """El punto de entrada de la consola. Devuelve el código de salida."""
    argv = list(sys.argv[1:] if argv is None else argv)

    # Antes de imprimir nada, ni siquiera la ayuda: todo lo que telar dice trae
    # acentos, comillas «así» y símbolos, y una salida que no sea UTF-8 mataría la
    # orden con una traza. Ver `telar.salida`.
    salida.preparar()

    try:
        opciones, resto = _banderas(argv)
    except ValueError as e:
        return _error(f"{e}\nPrueba: telar --help")

    if "version" in opciones:
        print(f"telar {__version__}")
        return 0

    if "ayuda" in opciones or not resto:
        print(AYUDA, end="")
        return 0 if "ayuda" in opciones else 1

    orden, argumentos = resto[0], resto[1:]
    if orden not in ORDENES:
        # la de un módulo instalado: `telar <modulo> <verbo> …` (telar.modulos)
        externo = _de_un_modulo(orden, argumentos, opciones)
        if externo is not None:
            return externo
        parecidas = [n for n in ORDENES if n.startswith(orden[:2]) and n not in ALIAS]
        pista = f" ¿Quisiste decir {' o '.join(parecidas)}?" if parecidas else ""
        return _error(f"no conozco la orden '{orden}'.{pista}\nPrueba: telar --help")

    try:
        # doctor carga aunque un módulo no se lea: es la orden que tiene que decirlo
        config = cargar_config(Path(opciones["config"]) if "config" in opciones else None,
                               tolerar_modulos=orden in TOLERAN_MODULOS_ROTOS)
        if "raiz" in opciones:
            from dataclasses import replace

            # absoluta siempre: el contrato promete rutas que sirven para `cd`
            config = replace(config, raiz=Path(opciones["raiz"]).expanduser().absolute())
    except ErrorDeConfig as e:
        return _error(str(e))
    _fijar_tmux(config)

    permite = frozenset(n for n in PERMITE if n in opciones)
    if sobra := [n for n in sorted(permite) if orden not in PERMITE[n]]:
        return _error(f"--{sobra[0]} va con {' o '.join(PERMITE[sobra[0]])}, no con «{orden}»")

    ruta_modulo = f"telar.ordenes.{orden}"
    try:
        modulo = importlib.import_module(ruta_modulo)
    except ModuleNotFoundError as e:
        # Solo si falta la orden misma. Si a la orden le falta OTRA cosa, que se vea.
        if e.name not in (ruta_modulo, "telar.ordenes"):
            raise
        return _error(f"la orden '{orden}' está declarada pero todavía no implementada")

    salida.SIN_ESPERAR = False
    try:
        codigo = int(modulo.main(argumentos, Contexto(config=config, permite=permite)))
        if salida.SIN_ESPERAR:
            # lo que quedó corriendo aparte ya no le sirve a nadie (salida.salir_sin_esperar)
            sys.stdout.flush()
            sys.stderr.flush()
            os._exit(codigo)
        return codigo
    except (ErrorDeConfig, ErrorDePerfil) as e:
        return _error(str(e))
    except KeyboardInterrupt:  # pragma: no cover - depende de la terminal
        return 130


def _de_un_modulo(orden: str, argumentos: list[str], opciones: dict) -> int | None:
    """Corre la orden de un módulo que se llama `orden`; None si no hay un módulo así."""
    from telar import modulos as mod_modulos

    try:
        config = cargar_config(Path(opciones["config"]) if "config" in opciones else None)
    except ErrorDeConfig:
        return None
    m = mod_modulos.buscar(config, orden)
    if m is None or not m.ordenes:
        return None
    _fijar_tmux(config)
    try:
        return mod_modulos.correr_orden(config, m, argumentos)
    except mod_modulos.ErrorDeModulo as e:
        return _error(str(e))
    except KeyboardInterrupt:  # pragma: no cover
        return 130


def _fijar_tmux(config) -> None:
    """El socket de tmux de este proceso: el propio si la configuración lo dice (`[tmux] carpeta`), si no el de siempre
    (telar.mux.tmux, «el socket»). Una vez, al comienzo: todo lo que el proceso haga con tmux, y lo que lance, va ahí."""
    if config.multiplexor == "tmux":
        from telar.mux import tmux

        tmux.fijar_carpeta(config.tmux_carpeta)


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
