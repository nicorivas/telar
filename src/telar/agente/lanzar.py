"""Abrir el agente de un hilo: qué comando, en qué carpeta, y qué queda cuando termina.

Un hilo es un tab, una carpeta y lo que esa carpeta dice de sí misma; pero lo que lo
vuelve un lugar de trabajo es el agente que corre adentro. Por eso `tejer` no abre una
shell vacía: abre el agente, retomando la conversación que el hilo ya tenía si hay una.

Tres decisiones, cada una contra una falla concreta:

  · **Retomar solo lo que existe.** Una conversación anotada cuyo archivo ya no está
    haría fallar `--resume`; entonces se abre una nueva, no se pide lo imposible.
  · **El tab sobrevive al agente.** En tmux, un panel cuyo comando termina se cierra, y
    con él el tab si era el único: salir del agente con /exit borraría el hilo entero.
    Por eso el agente corre dentro de un `sh -c` que, al terminar, deja una shell.
  · **Ningún rastro de otro multiplexor ni de otra sesión.** Si tmux se levantó desde dentro
    de Zellij, sus paneles heredan `ZELLIJ_*`, y los ganchos de Zellij anotarían al agente en
    un panel ajeno; si se levantó desde la Bash de un Claude Code, heredan las marcas de esa
    sesión, y el agente nuevo se cree su hijo y apaga su transcript. Se borran antes de
    arrancarlo (`telar.entorno`).
  · **`TELAR_HILO` va exportada.** Los ganchos del agente la leen para saber a qué hilo
    pertenece la conversación, sin tener que adivinarlo por el foco, que miente.

Todo lo que entra a la línea de shell pasa por `shlex.quote`: un nombre de hilo es un
texto ajeno y no se interpola crudo.
"""

from __future__ import annotations

import os
import shlex
import shutil
from dataclasses import dataclass
from pathlib import Path

from telar import agente as mod_agente
from telar.agente import ErrorDeAgente
from telar.entorno import linea_del_agente, linea_unset

#: los procesos que, si son lo único que corre en un panel, significan «aquí no hay nadie».
SHELLS = frozenset({"sh", "bash", "zsh", "fish", "dash", "ksh", "tcsh", "csh", "nu", "-zsh", "-bash"})


@dataclass(frozen=True, slots=True)
class Lanzamiento:
    """Lo necesario para abrir el agente de un hilo."""

    comando: list[str]
    carpeta: Path | None
    retoma: str = ""  # el id de la conversación que retoma, o vacío si es nueva
    nueva: str = ""   # el id que se le dio a la conversación nueva, para anotarlo al abrirla
    vacia: bool = False  # el hilo tenía conversación, pero sin mensajes: se abre con su mismo id
    agente: str = ""  # la clave del agente residente del que es el hilo, para anotarlo al abrirlo
    rotada: str = ""  # la conversación que no se retomó por pesar demasiado (telar.rotacion), si hubo
    devuelta: bool = False  # la que retoma ya no estaba en disco: se devolvió desde su copia (telar.copias)


def carpeta(config, carpeta_hilo: Path | None) -> Path | None:
    """Dónde arranca el agente, según `[agente] carpeta`; el hilo de un agente residente, en su casa."""
    from telar import agentes as mod_agentes

    residente = mod_agentes.de_carpeta(config, carpeta_hilo)
    if residente is not None:
        return residente.carpeta.resolve()  # la ruta real: Claude sube desde ahí buscando sus CLAUDE.md
    donde = config.agente.carpeta
    if donde == "hilo":
        return carpeta_hilo or Path(config.raiz)
    if donde == "raiz":
        return Path(config.raiz)
    return Path(donde).expanduser()


def para_hilo(config, hilo: str, carpeta_hilo: Path | None, mensaje: str = "", *, mirar: bool = False) -> Lanzamiento | None:
    """El lanzamiento del agente configurado para ese hilo, o None si no hay agente.

    Con `mensaje`, el agente lo recibe como primer prompt, retome o no su conversación. Una conversación que el agente
    borró y de la que telar guardó copia (telar.copias) se devuelve a su lugar, para retomarla; con `mirar` (solo se
    pregunta qué se haría) no se toca el disco."""
    nombre = config.agente.nombre
    if not nombre:
        return None
    from telar import copias, rotacion

    agente = mod_agente.obtener(nombre, config)
    residente = residente_de(config, hilo, carpeta_hilo)
    palabras: list[str] | None = None
    retoma, rotada, devuelta = "", "", False
    conversaciones = agente.conversaciones(hilo)
    for conversacion in conversaciones:
        archivo = agente.archivo_de(conversacion)
        devuelta = False
        if archivo is None or not Path(archivo).exists():
            if not copias.hay(config, conversacion.id):
                continue
            archivo = copias.ruta(config, conversacion.id) if mirar else copias.devolver(config, agente, conversacion.id)
            if archivo is None:
                continue
            devuelta = True
        if residente is not None and rotacion.pesada(config, archivo):
            # la de un residente que pesa demasiado no se retoma: otra, que empieza leyendo su último relevo
            rotada = conversacion.id
            mensaje = rotacion.con_relevo(config, residente.clave, mensaje or "Retoma tu trabajo.")
            break
        try:
            palabras = agente.retomar(conversacion)
        except ErrorDeAgente:
            continue
        if mensaje:
            palabras = [*palabras, mensaje]
        retoma = conversacion.id
        break
    nueva, vacia = "", False
    if palabras is None:
        # Claude escribe la conversación en disco recién con el primer mensaje: si la
        # principal no tiene archivo, estaba vacía, y se abre con su mismo id
        principal = conversaciones[0].id if conversaciones and not rotada else ""
        palabras, nueva = agente.nuevo_con_id(mensaje, id=principal)
        vacia = bool(principal) and nueva == principal
    return Lanzamiento(comando=envolver(con_lo_suyo(config, hilo, palabras, agente, residente), hilo),
                       carpeta=carpeta(config, carpeta_hilo),
                       retoma=retoma, nueva=nueva, vacia=vacia, agente=residente.clave if residente else "",
                       rotada=rotada, devuelta=bool(retoma) and devuelta)


def nuevo(config, hilo: str, carpeta_hilo: Path | None, mensaje: str = "") -> Lanzamiento:
    """El lanzamiento de una conversación nueva en `hilo`, aunque el hilo ya tuviera una, con `mensaje` de primer prompt.
    Si es el hilo de un residente, con lo suyo, como `para_hilo`. Pide un agente configurado."""
    agente = mod_agente.obtener(config.agente.nombre, config)
    residente = residente_de(config, hilo, carpeta_hilo)
    palabras, sid = agente.nuevo_con_id(mensaje)
    return Lanzamiento(comando=envolver(con_lo_suyo(config, hilo, palabras, agente, residente), hilo),
                       carpeta=carpeta(config, carpeta_hilo), nueva=sid, agente=residente.clave if residente else "")


def residente_de(config, hilo: str, carpeta_hilo: Path | None):
    """El agente residente que corre en `hilo`, o None: el de su casa; en un hilo sin carpeta, el que se anotó al abrirlo
    (un proyecto en una subcarpeta suya no es él)."""
    from telar import agentes as mod_agentes

    return mod_agentes.de_carpeta(config, carpeta_hilo) or (
        mod_agentes.del_hilo(config, hilo) if carpeta_hilo is None else None)


def con_lo_suyo(config, hilo: str, palabras: list[str], agente, residente=None) -> list[str]:
    """`palabras` (abrir o retomar, con su primer mensaje) más lo que lleva el agente de ese hilo. Es el único lugar
    donde se arma: lo que abre o retoma a un agente pasa por aquí. Va después del mensaje, que hay banderas que se
    tragan lo que sigue."""
    from telar import agentes as mod_agentes

    # un residente: el modelo y la política de su agente.toml, y los `argumentos` de esta máquina (sus permisos). También
    # al retomarlo: Claude Code no los guarda en la conversación, y sin ellos lo que se le prohibió no rige
    if residente is not None:
        palabras = [*palabras, *mod_agentes.argumentos_de(residente, agente)]
    # el esfuerzo de su agente, si se le dio uno al abrirlo (`telar hilo hijo --esfuerzo`): también al retomarlo
    esfuerzo = _esfuerzo(config, hilo)
    if esfuerzo:
        palabras = [*palabras, *getattr(agente, "con_esfuerzo", lambda _: [])(esfuerzo)]
    # un hijo con rama propia (telar.ramas) trabaja en su worktree, fuera de donde arranca: se le suma como carpeta
    # de trabajo, al final (con Claude Code, `--add-dir` se come lo que le sigue)
    worktree = _worktree(config, hilo)
    if worktree:
        palabras = [*palabras, *getattr(agente, "con_carpetas", lambda _: [])([worktree])]
    return palabras


def _esfuerzo(config, hilo: str) -> str:
    """El esfuerzo anotado para el agente de `hilo` (`Estado.esfuerzos`); "" si ninguno (el de siempre)."""
    try:
        from telar import estado as mod_estado

        return mod_estado.abrir(config).esfuerzos().get(hilo, "")
    except Exception:  # noqa: BLE001 - sin poder leer el estado, el lanzamiento de siempre
        return ""


def _worktree(config, hilo: str) -> str:
    """El worktree de `hilo`, si es un hijo con rama propia y su carpeta existe; "" si no."""
    try:
        from telar import estado as mod_estado

        ruta = (mod_estado.abrir(config).ramas().get(hilo) or {}).get("ruta", "")
    except Exception:  # noqa: BLE001 - sin poder leer el estado, el lanzamiento de siempre
        return ""
    return ruta if ruta and Path(ruta).is_dir() else ""


def anotar_origen(config, hilo: str, lanz: Lanzamiento | None, por: str = "", agente: str = "") -> None:
    """Quién abrió `hilo`, si fue otro hilo (el que corre la orden: `$TELAR_HILO`) o un periódico (`por`), y solo si
    es un hilo nuevo: retomar uno no lo cambia. Si quien lo abrió es el hilo de un agente, también el agente; de un
    periódico, el agente del que es (`agente`, su carpeta), si es de uno."""
    quien = por or os.environ.get("TELAR_HILO", "").strip()
    if not quien or quien == hilo or lanz is None or lanz.retoma or lanz.vacia or not lanz.nueva:
        return
    from telar import agentes as mod_agentes
    from telar import estado as mod_estado

    try:
        agente = agente if por else (getattr(mod_agentes.del_hilo(config, quien), "clave", "") or "")
        mod_estado.abrir(config).anotar_abierto_por(hilo, quien, agente)
    except Exception:  # noqa: BLE001 - anotarlo es un extra: el hilo se abre igual
        pass


def anotar(config, hilo: str, lanz: Lanzamiento | None, mux=None, *, por: str = "",
           agente: str = "") -> None:
    """Guarda junto al hilo el id de la conversación que se acaba de abrir en él.

    Se llama después de abrir el tab, no antes: anotar una conversación en un hilo que el
    multiplexor no llegó a crear dejaría un id apuntando a nada.

    Con `mux` se anota además en qué panel quedó corriendo. Eso es lo que después permite
    mudarla de hilo sin adivinar cuál de las conversaciones de un hilo es la de este panel.
    """
    anotar_origen(config, hilo, lanz, por, agente)
    if lanz is not None and lanz.agente:
        from telar import estado as mod_estado

        try:
            mod_estado.abrir(config).anotar_agente(hilo, lanz.agente)
        except Exception:  # noqa: BLE001 - anotarlo es un extra: el hilo se abre igual
            pass
    if lanz is None or not lanz.nueva or not config.agente.nombre:
        return
    agente = mod_agente.obtener(config.agente.nombre, config)
    agente.anotar(hilo, mod_agente.Conversacion(id=lanz.nueva, hilo=hilo), panel=_panel(mux, hilo))


def _panel(mux, hilo: str) -> str:
    """El panel donde acaba de quedar el hilo, si el multiplexor lo sabe decir."""
    if mux is None:
        return ""
    try:
        tab = next((h for h in mux.hilos() if h.nombre == hilo), None)
        if tab is None:
            return ""
        panes = [p for p in mux.panes(tab.id) if not p.flotante and not p.terminado]
        return panes[0].id if panes else ""
    except Exception:  # noqa: BLE001 - anotar el panel es un extra, no puede romper la apertura
        return ""


#: donde se instala un agente por usuario (el instalador de Claude Code lo deja aquí): una shell que no es
#: de login (un `ssh host 'orden'`, un servicio) no la tiene en el PATH
DONDE_SE_INSTALA = ("~/.local/bin",)


def _programa(nombre: str) -> str:
    """El programa como se puede llamar desde el tab: tal cual si está en el PATH de quien lanza (el tab
    lo hereda); si no, su ruta entera, si está donde se instala. Retomar los hilos desde un `ssh` dejó
    diez tabs con «claude: not found»."""
    if "/" in nombre or shutil.which(nombre):
        return nombre
    for carpeta in DONDE_SE_INSTALA:
        ruta = Path(carpeta).expanduser() / nombre
        if ruta.is_file() and os.access(ruta, os.X_OK):
            return str(ruta)
    return nombre


def envolver(palabras: list[str], hilo: str) -> list[str]:
    """El agente dentro de un `sh -c` que borra lo que no hereda (`telar.entorno`), le pone lo suyo (los enlaces con la
    dirección a la vista, `telar.entorno.DEL_AGENTE`), exporta el hilo y deja una shell al salir."""
    if palabras:
        palabras = [_programa(palabras[0]), *palabras[1:]]
    linea = (
        f"{linea_unset()}; "
        f"{linea_del_agente()}; "
        f"export TELAR_HILO={shlex.quote(hilo)}; "
        f"{shlex.join(palabras)}; "
        'exec "${SHELL:-/bin/sh}" -l'
    )
    return ["sh", "-c", linea]


def panel_ocioso(panes, *, tiene_hijos=None) -> str | None:
    """El único panel de un tab, si es una shell que no está corriendo nada. Si no, None.

    Es la condición para poner un agente sin preguntar: reemplazar una shell vacía no
    le quita nada a nadie. Si el tab tiene más de un panel, o algo corriendo, se deja
    como está: puede ser trabajo a medias de la persona.

    «Algo corriendo» se decide por los procesos hijos, no por el nombre que informa el
    multiplexor. Con Claude Code adentro, tmux dice `bash`, porque Claude lanza procesos
    auxiliares que le tapan el nombre: fiarse de eso fue a un paso de matar nueve
    conversaciones para abrir nueve encima. Si el multiplexor no da el pid, no se sabe,
    y lo que no se sabe no se reemplaza.
    """
    tiene_hijos = tiene_hijos or _tiene_hijos
    vivos = [p for p in panes if not getattr(p, "flotante", False) and not getattr(p, "terminado", False)]
    if len(vivos) != 1:
        return None
    panel = vivos[0]
    if Path((panel.comando or "").strip()).name not in SHELLS:
        return None
    pid = getattr(panel, "pid", None)
    if pid is None or tiene_hijos(pid):
        return None
    return panel.id


def _tiene_hijos(pid: int) -> bool:
    """¿Ese proceso tiene hijos? Ante la duda, sí: es la respuesta que no rompe nada."""
    import subprocess

    try:
        hecho = subprocess.run(["pgrep", "-P", str(pid)], capture_output=True, timeout=3)
    except (OSError, subprocess.SubprocessError):
        return True
    return hecho.returncode != 1  # 0: tiene; 1: no tiene; otra cosa: no se supo
