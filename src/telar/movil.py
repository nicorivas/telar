"""Las ventanas de los hilos de esta máquina, y mirarlas desde afuera sin mover lo que ven los demás.

Lo usan `mirar`, la web, los periódicos, los encargos y las otras máquinas (el nombre viene de la
primera que lo usó, la vista del celular que hoy hace la web). Los hilos de esta máquina son
las ventanas de la sesión del telar, cada una marcada con un id propio (`@telar_id`): el `@338`
de tmux se reusa cuando su servidor se reinicia, la marca no.

Mirar una ventana desde afuera (la página, `telar mirar`) es engancharse a una **sesión propia** que tiene
enlazada esa ventana y ninguna otra (`ordenes_ver`), así que dos que miran hilos distintos no se mueven uno
al otro. Si la ventana muere, la sesión se cierra, y `destroy-unattached` la borra cuando nadie la mira.
Otra máquina hace lo mismo (`telar.remoto.guion_ver`).

El problema que resuelve: el tmux de aquí va sin barra y sin prefijo, para ser invisible
cuando se lo mira desde el tmux del laptop. Si el celular se engancha a esa sesión, Claude
ocupa toda la pantalla y no hay cómo volver. Por eso el celular no se engancha a la sesión
del hilo sino a una **sesión agrupada** con ella (`movil-1a2b3c4d`): comparte las ventanas
—el mismo Claude— pero tiene opciones propias. Esa sesión tiene barra arriba, mouse, y su
**propia tabla de teclas**: Alt+q, F12 o tocar «◀ telar» vuelven al menú, y el laptop,
enganchado a la sesión original, no ve nada de eso. Alt+q existe porque el toque no siempre
llega: por mosh, Termux no le pasa el mouse a tmux (probado el 28-sep-2026), y F12 no está en
el teclado del celular salvo que se configure. Al volver, la agrupada se mata; la del hilo sigue.
"""

from __future__ import annotations

import os
import re
import subprocess
from dataclasses import dataclass

from telar import entorno as mod_entorno

#: la tabla de teclas de las sesiones del celular: lo que se ata aquí no toca al laptop.
PREFIJO = "movil-"
#: las sesiones que solo miran una ventana desde otra máquina: no son hilos
PREFIJO_VER = "ver-"
#: la marca de una ventana-hilo (opción de ventana): sobrevive a que tmux reuse su `@N`
OPCION_ID = "@telar_id"
SEP = "\x1f"


@dataclass(frozen=True, slots=True)
class HiloMovil:
    sesion: str
    nombre: str
    clientes: int = 0
    ventanas: int = 1
    #: la ventana de la sesión del telar («@338») y su marca
    ventana: str = ""
    marca: str = ""

    @property
    def objetivo(self) -> str:
        """A qué apuntar `send-keys` o `kill-*`: la ventana."""
        return self.ventana

    @property
    def direccion(self) -> str:
        """Cómo la nombra otra máquina: «@338/1a2b3c4d», la ventana y su marca."""
        return f"{self.ventana}/{self.marca}"


def partir_direccion(direccion: str) -> tuple[str, str]:
    """«@338/1a2b3c4d» → ("@338", "1a2b3c4d"); lo que no es una dirección → ("", "")."""
    if direccion.startswith("@") and "/" in direccion:
        ventana, _, marca = direccion.partition("/")
        return ventana, marca
    return "", ""


def marca_nueva() -> str:
    import uuid

    return uuid.uuid4().hex[:8]


def _tmux(*args: str, tolerante: bool = False) -> str:
    """`tmux <args>` y su salida. Como lo de `telar.mux.tmux` (`correr`): si el servidor está y no se lo ve (su socket no
    está), se lo pide de vuelta, y si no alcanza levanta RuntimeError, también con `tolerante` (que es para lo que puede
    no estar, no para no saber si está)."""
    from telar.mux import ErrorDeMux
    from telar.mux import tmux as mod_tmux

    # sin las marcas de quien pide (`telar.entorno`): si el servidor de tmux no está, `crear` lo levanta, y el servidor
    # le da su entorno a cada panel que se abra después
    try:
        r = mod_tmux.correr(args, entorno=mod_entorno.sin_marcas(os.environ), tope=30)
    except ErrorDeMux as e:
        raise RuntimeError(str(e)) from e
    except subprocess.TimeoutExpired as e:
        raise RuntimeError(f"tmux no contestó al hacer «tmux {' '.join(args)}»") from e
    if r.returncode != 0 and not tolerante:
        from telar import pseudoterminales

        raise RuntimeError(pseudoterminales.falla(r.stderr) or r.stderr.strip()
                           or f"tmux {args[0]} salió con {r.returncode}")
    return r.stdout


def _partes(renglon: str, n: int) -> list[str]:
    # algunos tmux devuelven el separador como texto octal (ver telar.mux.tmux.SEP_EN_OCTAL)
    partes = (renglon if SEP in renglon else renglon.replace("\\037", SEP)).split(SEP)
    return partes if len(partes) == n else []


def ventanas(principal: str) -> list[HiloMovil]:
    """Las ventanas de la sesión del telar como hilos, con cuántas sesiones enganchadas las miran.

    La que no tiene marca la recibe aquí: así toda ventana que se lista tiene una dirección estable."""
    if not principal:
        return []
    salida = _tmux("list-windows", "-t", f"={principal}", "-F",
                   SEP.join(["#{window_id}", "#{window_name}", f"#{{{OPCION_ID}}}"]), tolerante=True)
    # quién mira cada ventana: una sesión con alguien enganchado cuya ventana actual es esa
    vistas: dict[str, int] = {}
    for r in _tmux("list-windows", "-a", "-F", SEP.join(["#{window_id}", "#{window_active}", "#{session_attached}"]),
                   tolerante=True).splitlines():
        p = _partes(r, 3)
        if p and p[1] == "1" and p[2].isdigit() and int(p[2]) > 0:
            vistas[p[0]] = vistas.get(p[0], 0) + 1
    lista = []
    for r in salida.splitlines():
        p = _partes(r, 3)
        if not p or not p[0].startswith("@"):
            continue
        ventana, nombre, marca = p
        if not marca:
            marca = marca_nueva()
            _tmux("set-option", "-w", "-t", ventana, OPCION_ID, marca, tolerante=True)
        lista.append(HiloMovil(sesion=principal, nombre=nombre, clientes=vistas.get(ventana, 0),
                               ventana=ventana, marca=marca))
    return lista


def sin_mirar(principal: str) -> bool:
    """¿Nadie está enganchado directo a la sesión del telar? Es lo de un servidor: ahí sus ventanas
    son hilos que se miran desde afuera, y se pueden cerrar por el tope sin quitarle nada a nadie.
    En el laptop la sesión del telar ES lo que la persona mira: sus tabs no se tocan."""
    salida = _tmux("display-message", "-p", "-t", f"={principal}:", "#{session_attached}", tolerante=True).strip()
    return salida == "0"


def hilos(principal: str = "") -> list[HiloMovil]:
    """Los hilos de esta máquina: las ventanas de la sesión del telar (`principal`), por nombre. Las
    sesiones del celular (`movil-…`) y las que solo miran una ventana (`ver-…`) no son hilos."""
    return sorted(ventanas(principal), key=lambda h: h.nombre.casefold())


def ordenes_ventana(principal: str, nombre: str, carpeta: str, palabras: list[str] | None,
                    *, viva: bool) -> list[str]:
    """El comando tmux que abre un hilo como ventana de la sesión del telar, sin moverle el foco a
    nadie (`-d`); si la sesión no existe, nace con esa ventana. Puro: se prueba sin tmux."""
    from telar import remoto as mod_remoto

    linea = mod_remoto.linea(carpeta, palabras, nombre)
    donde = ["-c", carpeta] if carpeta else []  # sin carpeta: la línea hace el `cd` (allá, `~` lo expande bash)
    if viva:
        return ["new-window", "-d", "-P", "-F", "#{window_id}", "-t", f"={principal}:", "-n", nombre,
                *donde, "bash", "-lc", linea]
    return ["new-session", "-d", "-P", "-F", "#{window_id}", "-s", principal, "-n", nombre,
            *donde, "bash", "-lc", linea]


def crear(nombre: str, carpeta: str, palabras: list[str] | None, principal: str) -> HiloMovil:
    """Abre un hilo nuevo en esta máquina: una ventana de la sesión del telar (`principal`), que otra
    máquina mira con una sesión agrupada. Si la sesión no existe, nace con esa ventana."""
    from telar.mux import ErrorDeMux
    from telar.mux import tmux as mod_tmux

    try:
        # sin ver al servidor (su socket no está) no se abre nada: una sesión nueva sería un segundo servidor
        viva = mod_tmux.hay_sesion(principal)
    except ErrorDeMux as e:
        raise RuntimeError(str(e)) from e
    ventana = _tmux(*ordenes_ventana(principal, nombre, carpeta, palabras, viva=viva)).strip()
    marca = marca_nueva()
    _tmux("set-option", "-w", "-t", ventana, OPCION_ID, marca)
    return HiloMovil(sesion=principal, nombre=nombre, ventana=ventana, marca=marca)


def ordenes_ver(vista: str, ventana: str) -> list[list[str]]:
    """Los comandos tmux que arman una sesión que mira una sola ventana: la tiene enlazada (`link-window`, la misma
    ventana en dos sesiones) y es la única que tiene, y suelta a quien mira si otra pasa a ser la actual: mirar otro
    hilo sin saberlo es peor que no mirar. Si la ventana muere, la sesión se queda sin ninguna y tmux la cierra. Puros.

    El primero es una sola orden de tmux, que corta en lo primero que falle: si la ventana no existe, `has-session` lo
    dice y no se crea nada.

    No se agrupa con la sesión del telar (`new-session -t`), que era lo de antes, por dos cosas. Con una sesión que no
    existe no falla: crea una suelta, con un shell. Y con una que sí, tmux abre igual una ventana de paso, con el shell de
    la persona, y la mata en el acto: en macOS, cerca de una vez en cien el shell no se entera, queda esperando para
    siempre una terminal que ya no tiene a nadie, y esa terminal no se suelta hasta que alguien lo mate. De a una por cada
    hilo que se mira, la máquina se queda sin terminales. Una sesión nueva siempre nace con una ventana; aquí lo que corre
    en ella es un `sleep 1`, que si no se entera se va solo.

    `destroy-unattached` no va aquí: puesto antes de que alguien se enganche, tmux la borra en el
    acto. Va en el mismo `attach-session` (ver `enganchar`)."""
    t = f"={vista}:"
    return [
        ["has-session", "-t", ventana, ";",
         "new-session", "-d", "-s", vista, "sleep", "1", ";",
         "link-window", "-s", ventana, "-t", t, ";",
         "kill-window", "-a", "-t", f"{t}{ventana}"],
        ["set-hook", "-t", t, "session-window-changed",
         f"if-shell -F '#{{!=:#{{window_id}},{ventana}}}' 'detach-client -s ={vista}'"],
    ]


#: desde qué versión tmux guarda los hipervínculos (OSC 8) de lo que corre adentro y se los pasa a quien mira
TMUX_CON_ENLACES = (3, 4)


def rasgos_con_enlaces(version: str) -> list[str]:
    """Las banderas de `tmux` (van antes de la orden) para quien mira con una terminal que entiende hipervínculos
    (OSC 8): xterm.js, en la página. tmux guarda el enlace, pero solo se lo pasa a una terminal que declara
    entenderlos (`terminal-features`), y la de la página se presenta como xterm-256color, que no lo declara: sin
    esto, el texto llega sin su dirección. Es lo que le pasa a un enlace de markdown que escribe Claude Code dentro de
    un tmux 3.4 o más nuevo (`[Doc](https://…)`): escribe solo «Doc», y la dirección va en el OSC 8. `-T` lo declara
    para este cliente, sin tocar a los demás. Un tmux más viejo no guarda los enlaces (y Claude Code, ahí, escribe la
    dirección a la vista): nada. `version`, la de `tmux -V` («tmux 3.8», «tmux next-3.6», «tmux master»)."""
    if not version.strip():
        return []
    numeros = re.search(r"(\d+)\.(\d+)", version)
    if numeros and (int(numeros[1]), int(numeros[2])) < TMUX_CON_ENLACES:
        return []
    return ["-T", "hyperlinks"]


def version_tmux() -> str:
    """Lo que dice `tmux -V` («tmux 3.8»), o '' si no contesta."""
    try:
        from telar.mux import tmux as mod_tmux

        return subprocess.run(mod_tmux.orden_tmux("-V"), capture_output=True, text=True, timeout=5).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def enganchar(vista: str, sin_tamano: bool = False) -> list[str]:
    """El attach a una sesión de `ordenes_ver`, que además la borra cuando nadie la mire. Con
    `sin_tamano`, quien mira no cambia el tamaño de la ventana (`ignore-size`): la ajusta quien
    trabaja en ella, no una vista de paso."""
    return ["attach-session", *(["-f", "ignore-size"] if sin_tamano else []), "-t", f"={vista}",
            ";", "set-option", "-t", f"={vista}:", "destroy-unattached", "on"]
