"""`telar encargar` — pedirle algo a un agente residente, en su hilo de siempre. **Alias** de `telar mensaje <agente> "…"
--modo encargo` (docs/contratos.md): hace lo mismo de siempre y avisa por stderr. `--liberar` es `telar agentes liberar`.

    telar encargar secretaria "/avanzar T84" un encargo (`encargo:e-…`) en su casilla: se entera si está libre,
                                             se lo entrega su gancho si trabaja, o se abre su sesión
    telar encargar --liberar                 cerrar sesiones ociosas hasta caber bajo [agente] max_vivos

El agente es la carpeta de `[agentes] carpeta` (secretaria) o su nombre (Secretaría). Con `[agentes] en`
(o `--en <remoto>`) se encarga en esa máquina, por ssh: los agentes suelen vivir en el servidor.
Ver `telar.encargos`.
"""

from __future__ import annotations

import shlex
import sys

from telar.ordenes import _comun
from telar.ordenes import agentes

AYUDA = "Alias de telar mensaje <agente> \"…\" --modo encargo (pedirle algo a un agente residente)."


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("encargar", AYUDA)
    p.epilog = __doc__
    p.add_argument("agente", nargs="?", default="", help="su carpeta o su nombre")
    p.add_argument("texto", nargs="*", help="el encargo (o «-» para leerlo de la entrada)")
    p.add_argument("--liberar", action="store_true", help="cerrar sesiones ociosas hasta caber bajo el tope")
    p.add_argument("--en", default=None, metavar="REMOTO", help="hacerlo en esa máquina de [remotos]; «aqui» para esta")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    _comun.alias("telar encargar" + (" --liberar" if o.liberar else ""), "telar agentes liberar" if o.liberar else
                 f"telar mensaje {shlex.quote(o.agente or '<agente>')} \"…\" --modo encargo")
    if o.agente:
        # `Gerencia@telar`: el agente, viva donde viva (como en telar mensaje)
        from telar.servicios.encargos import sin_maquina

        o.agente = sin_maquina(ctx, o.agente)
    # con bus, el encargo va a la casilla del agente y lo recoge su máquina, esté donde esté. Si el
    # bus no responde, por el camino de siempre (y se dice)
    if o.en is None and not o.liberar and o.agente and o.texto:
        from telar import bus as mod_bus

        if mod_bus.hay_bus(ctx.config):
            from telar.servicios import ErrorDeServicio
            from telar.servicios import encargos as servicio

            # un encargo es para un agente residente: a un nombre que no lo es, nadie lo recogería
            texto_bus = sys.stdin.read() if o.texto == ["-"] else " ".join(o.texto)
            try:
                r = servicio.por_el_bus(ctx, o.agente, texto_bus)
                if r.estado == "retenido":
                    if o.json:
                        return _comun.escribir_json(r.model_dump(mode="json"))
                    print(f"{r.hilo}: RETENIDO, no se entregó ({r.motivo}). Cuéntale a tu persona; ella lo suelta "
                          f"con: telar contestar mensaje:{r.id} soltar", file=sys.stderr)
                    return 3
                if o.json:
                    return _comun.escribir_json(r.model_dump(mode="json"))
                print(f"{r.hilo}: en su casilla (bus) · {getattr(r, 'direccion', '') or 'id ' + r.id}")
                return 0
            except servicio.BusCaido as e:
                print(f"telar: {e}; voy por el camino de siempre", file=sys.stderr)
                if o.texto == ["-"]:
                    o.texto = [texto_bus]
            except ErrorDeServicio as e:
                return _comun.queja(str(e))
    if o.liberar:
        return agentes.liberar(ctx, en=o.en, json=o.json)
    texto = sys.stdin.read() if o.texto == ["-"] else " ".join(o.texto)
    return agentes.sin_el_bus(ctx, o.agente, texto, en=o.en, json=o.json)
