"""`telar mirar` — engancharse a la ventana de un hilo sin tocar lo que ven los demás.

    telar mirar «Faro»                     en esta terminal, la ventana del hilo
    telar mirar «Faro» --vista ver-3-web1  con ese nombre para la sesión que mira

Arma una sesión que tiene enlazada la ventana del hilo y ninguna otra (`movil.ordenes_ver`), y se
engancha a ella. Lo que se haga con esa sesión no le cambia nada a quien mira la sesión del telar; si la ventana muere, la vista suelta a
quien mira; y cuando nadie mira, tmux la borra. Es lo que corre la terminal de un hilo en la
página de telar (telar.terminal, `/pty` de `telar serve --web`).

La vista le da su tamaño a la ventana, como cualquier terminal: con `window-size latest`, manda la
pantalla que se usó último. (Antes, si alguien miraba la sesión del telar, como una terminal de VS Code,
la vista no opinaba del tamaño; con la página como pantalla de trabajo, la ventana quedaba con el tamaño
de esa terminal y tmux rellenaba con puntos lo que sobraba en el navegador.) `--sin-tamano` lo de antes.

No crea nada que no sea esa vista: si la ventana ya no existe, lo dice, y esté en la sesión que esté, la mira. Y si la máquina se quedó sin terminales, dice cuántas hay y qué programas las tienen
(telar.pseudoterminales).

Un hilo de otra máquina se mira por su ventana de aquí (la que corre la conexión con allá): si
no tiene, no está abierto en esta máquina, y se dice.

Mirar un hilo dormido (telar.dormir) no lo despierta: se ve su ventana que espera, y lo despierta un ⏎ en ella (o
`telar hilo despertar`, o el modal de la página). Abrir no es pedirle nada.
"""

from __future__ import annotations

import os
import shutil
import subprocess

from telar import movil, pseudoterminales
from telar.mux import tmux
from telar.ordenes import _comun

AYUDA = "Engancharse a la ventana de un hilo en esta terminal, sin tocar lo que ven los demás."


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("mirar", AYUDA)
    p.epilog = __doc__
    p.add_argument("hilo", help="cuál")
    p.add_argument("--vista", default="", help="el nombre de la sesión que mira (uno nuevo por cada terminal)")
    p.add_argument("--sin-tamano", dest="sin_tamano", action="store_true",
                   help="no cambiarle el tamaño a la ventana (lo deja a las otras terminales que la miran)")
    p.add_argument("--enlaces", action="store_true",
                   help="esta terminal entiende hipervínculos (OSC 8), como la de la página: tmux le pasa los enlaces")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    if not shutil.which("tmux"):
        return _comun.queja("mirar necesita tmux")
    tel = _comun.tejer(ctx, con_ficha=False)
    if getattr(tel, "ciego", ""):
        # su ventana puede estar viva: lo que no se ve es tmux, y armar la vista levantaría un segundo servidor
        return _comun.queja(tel.ciego)
    hilo = tel.por_nombre(o.hilo)
    if hilo is None:
        return _comun.queja(f"no hay un hilo «{o.hilo}»")
    if not tel.vivo(hilo):
        return _comun.queja(f"«{hilo.nombre}» no tiene ventana abierta en esta máquina: retómalo primero")
    ventana = hilo.id
    vista = o.vista or f"ver-{ventana.lstrip('@')}-{os.getpid()}"
    # sin la barra de estado de tmux (la lista de todas las ventanas): la vista es de un solo hilo
    ordenes = [*movil.ordenes_ver(vista, ventana), ["set-option", "-t", f"={vista}:", "status", "off"]]
    # con el socket de este proceso (telar.mux.tmux, «el socket»): el propio, si la configuración lo dice
    for orden in ordenes:
        r = subprocess.run(tmux.orden_tmux(*orden), capture_output=True, text=True)
        if r.returncode != 0:
            subprocess.run(tmux.orden_tmux("kill-session", "-t", f"={vista}"), capture_output=True)
            if sin := pseudoterminales.falla(r.stderr):
                return _comun.queja(sin)
            if "can't find" in r.stderr:
                return _comun.queja(f"la ventana de «{hilo.nombre}» se cerró en esta máquina: retómalo primero")
            return _comun.queja(f"no pude armar la vista de «{hilo.nombre}»: {r.stderr.strip()}")
    # la vista le da su tamaño a la ventana (manda la pantalla que se usó último), salvo con --sin-tamano. Con
    # --enlaces, tmux le pasa los hipervínculos (el texto de un enlace de markdown de Claude Code, con su dirección).
    # El attach reemplaza a este proceso: la terminal queda conectada a tmux, sin Python en medio
    rasgos = movil.rasgos_con_enlaces(movil.version_tmux()) if o.enlaces else []
    os.execvp(tmux.PROGRAMA, tmux.orden_tmux(*rasgos, *movil.enganchar(vista, sin_tamano=o.sin_tamano)))
    return 0  # no se llega
