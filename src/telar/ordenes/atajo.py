"""`telar atajo` — alias de `telar mensaje --guardado`: un `[atajos.x]` es un mensaje guardado, con su botón en la página.

    telar atajo           telar mensaje --guardado
    telar atajo m         telar mensaje --guardado m

Entrega lo mismo de siempre, con su `--json`, y avisa en una línea. Cada vez es un hilo nuevo con la hora en el nombre: la
revisión de la mañana y la de la tarde son dos conversaciones, y la de la mañana puede seguir abierta. El agente arranca
en `[agente] carpeta` y el mensaje es su primer prompt (`abrir`).
"""

from __future__ import annotations

from telar.agente import ErrorDeAgente
from telar.agente import lanzar
from telar.mux import ErrorDeMux
from telar.ordenes import _comun

AYUDA = "Alias de «telar mensaje --guardado»: mandar un mensaje guardado, un [atajos.x] de la configuración."


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("atajo", AYUDA)
    p.epilog = __doc__
    p.add_argument("tecla", nargs="?", default="", help="la clave del atajo; sin ella, la lista")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo

    from telar.ordenes import mensaje
    from telar.servicios import ErrorDeServicio

    _comun.alias(" ".join(["telar atajo", *([o.tecla] if o.tecla else [])]),
                 " ".join(["telar mensaje --guardado", *([o.tecla] if o.tecla else [])]))
    try:
        # sin la bandera: «telar atajo» no está en lo que el agente corre sin preguntar (telar.agente.claude_code)
        return mensaje.guardado(ctx, o.tecla, json=o.json, abrir=True)
    except ErrorDeServicio as e:
        return _comun.queja(str(e))


def abrir(ctx, nombre: str, mensaje: str) -> str:
    """Un hilo nuevo `nombre` con el agente en `[agente] carpeta` y `mensaje` como primer
    prompt, al frente. "" si se abrió; si no, por qué. Lo usan los atajos y los ítems de un
    bloque del día."""
    if not ctx.config.agente.nombre:
        return "abrir un hilo con el agente pide uno: [agente] nombre = \"claude-code\""
    tel = _comun.tejer(ctx, con_ficha=False)
    if tel.mux is None or not tel.viva:
        return tel.aviso or "la sesión no está viva: primero telar tejer"
    try:
        lanz = lanzar.nuevo(ctx.config, nombre, None, mensaje)
        tel.mux.crear_tab(nombre, ruta=lanz.carpeta, comando=lanz.comando, foco=True)
        lanzar.anotar(ctx.config, nombre, lanz)
        hilo = next((h for h in tel.mux.hilos() if h.nombre == nombre), None)
        if hilo is not None:
            tel.mux.ir(hilo.id)
    except (ErrorDeMux, ErrorDeAgente) as e:
        return f"no pude abrir «{nombre}»: {e}"
    return ""
