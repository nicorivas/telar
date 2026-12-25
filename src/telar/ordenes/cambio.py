"""`telar cambio <tema>` — avisar que algo cambió, cuando lo escribió un programa de afuera.

    telar cambio tareas                        las tareas cambiaron, sin decir cuál: se releen todas
    telar cambio tareas tarea:T84 tarea:T90    cambiaron esas: la página pide solo esas
    telar cambio tareas tarea:T84 --que hecha  y qué les pasó
    telar cambio tareas --visto                cuándo fue el último cambio de ese tema que se sabe aquí (ISO, o vacío)

Lo que se escribe con telar (`telar objeto`, la página, un agente con sus órdenes) ya se numera solo: esto es para la
CLI de un proveedor, un script o un editor que escribe las tareas sin pasar por telar. Numera el cambio en `<estado>/cambios/`
(telar.cambios, docs/contratos.md «Los cambios») y, con bus, se lo avisa a las otras máquinas.
"""

from __future__ import annotations

import json

from telar import cambios
from telar.direcciones import _DIRECCION
from telar.ordenes import _comun

AYUDA = "Avisar que algo cambió (las tareas), cuando lo escribió un programa de afuera."


def visto(config, tema: str) -> str:
    """Cuándo fue el último cambio de `tema` que se sabe aquí, de esta máquina o de otra (ISO)."""
    ultimos = [c[-1]["cuando"] for clave in cambios.numeros(config) if clave.partition("@")[0] == tema
               if (c := cambios.ultimos(config, tema, clave.partition("@")[2], 1))]
    return max(ultimos, default="")


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("cambio", AYUDA)
    p.epilog = __doc__
    p.add_argument("tema", help="qué colección cambió: tareas")
    p.add_argument("direcciones", nargs="*", metavar="direccion", help="qué cambió: tarea:T84 (sin ninguna, no se sabe)")
    p.add_argument("--que", default="", help="qué le pasó, en una palabra: hecha, nueva")
    p.add_argument("--visto", action="store_true", help="cuándo fue el último cambio de ese tema")
    p.add_argument("--json", action="store_true", help="el número que le tocó, como JSON")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    if not cambios.COLECCION.fullmatch(o.tema):
        return _comun.queja(f"«{o.tema}» no es un tema: letras, números y guiones")
    if o.visto:
        print(visto(ctx.config, o.tema))
        return 0
    for d in o.direcciones:
        if not _DIRECCION.fullmatch(d):
            return _comun.queja(f"«{d}» no es una dirección: tarea:T84")
    from telar import bus as mod_bus

    antes = cambios.ultimo(ctx.config, o.tema)
    n = cambios.anotar_varios(ctx.config, o.tema, [(d, o.que) for d in o.direcciones] or [("", o.que)])
    if not n:
        return _comun.queja(f"no pude escribir en {cambios.carpeta(ctx.config)}")
    if mod_bus.hay_bus(ctx.config) and o.tema not in cambios.LOCALES:
        # el nodo de aquí también lo avisaría, en menos de un segundo; esto sirve aunque no esté corriendo
        r = mod_bus.anunciar(ctx.config, o.tema, cambios.mensaje(ctx.config, mod_bus.maquina(ctx.config), o.tema, antes.n))
        if not r.get("ok"):
            return _comun.queja(f"anotado aquí, pero el bus no lo llevó: {r.get('error', '')}")
    if o.json:
        print(json.dumps({"coleccion": o.tema, "n": n, "serie": cambios.ultimo(ctx.config, o.tema).serie}))
        return 0
    print(f"aviso: cambiaron las {o.tema} ({o.tema}:{n})" if o.tema.endswith("s") else f"aviso: cambió {o.tema} ({o.tema}:{n})")
    return 0
