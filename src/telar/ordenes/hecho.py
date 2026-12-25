"""`telar hecho` — anotar en «lo hecho» algo que hizo un agente y que a la persona le conviene saber.

    telar hecho "Moví las fotos de 2019 al disco de respaldo" --sobre archivo:laptop:fotos/2019 \\
        --por "el disco estaba al 95 %" --deshacer "mover de vuelta respaldo/fotos-2019"
    telar hecho "Pasé la entrega al viernes" --sobre tarea:T84 --por "correo de Ana" --fuente correo \\
        --enlace https://correo.ejemplo/1a0d9 --deshacer "volver la fecha al miércoles 14"

Va al registro que la página muestra bajo la franja de avisos, junto con las pasadas de la skill que corre a cada hora
(telar.pasadas): qué se hizo, quién, por qué y sobre qué, hasta que la persona lo ve. Con --deshacer, ella puede pedir de
un clic que se deshaga, y el mensaje le llega a quien lo hizo.

**Qué se anota.** Solo lo que vale la pena que la persona sepa: lo que cambia algo que ella usa (sus tareas, su
calendario, el estado de un proyecto, un documento suyo) o lo que tiene peso aunque se deshaga (borrar 20 GB, mover una
carpeta). Lo demás, que es casi todo, queda en la historia del objeto que se tocó, y basta.

Lo firma el hilo desde el que se corre (o su agente). Fuera de un hilo, --de dice quién: periodico:<nombre>,
agente:<clave> (un agente sin hilo, solo periodico:). El mundo sale de lo que se tocó o, si no se sabe, de quien lo hizo; --mundo lo dice.
Lo que imprime con --json es el contrato de docs/contratos.md, «telar hecho».
"""

from __future__ import annotations

from telar.ordenes import _comun

AYUDA = "Anotar en «lo hecho» algo que hizo un agente y que a la persona le conviene saber, con cómo se deshace."


def main(argv: list[str], ctx) -> int:
    from telar import hecho
    from telar.servicios import ErrorDeServicio

    p = _comun.analizador("hecho", AYUDA)
    p.epilog = __doc__
    p.add_argument("que", nargs="*", metavar="QUÉ", help="qué se hizo, en una línea")
    p.add_argument("--sobre", default="", metavar="DIRECCION", help="lo que se tocó: tarea:T84, proyecto:…, archivo:…")
    p.add_argument("--por", default="", help="qué lo causó, corto: «correo de Ana», «el disco estaba al 95 %%»")
    p.add_argument("--deshacer", default="", metavar="CÓMO", help="cómo se deshace, para quien lo reciba sin más contexto")
    p.add_argument("--fuente", default="", help="de dónde vino la causa: correo, whatsapp, minutas, persona (su ícono)")
    p.add_argument("--enlace", default="", help="a la causa: una dirección o una web")
    p.add_argument("--mundo", default="", help="uno de [mundos], si el de lo que se tocó no sirve")
    p.add_argument("--de", default="", metavar="QUIÉN", help="fuera de un hilo, quién lo hizo: periodico:<nombre>, agente:<clave>")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea")
    o, codigo = _comun.parsear(p, argv, mezclado=True)
    if o is None:
        return codigo
    try:
        r = hecho.anotar(ctx, " ".join(o.que), sobre=o.sobre, por=o.por, deshacer=o.deshacer, fuente=o.fuente, enlace=o.enlace,
                         mundo=o.mundo, de=o.de)
    except ErrorDeServicio as e:
        if o.json:
            _comun.escribir_json({"ok": False, "error": str(e), "codigo": e.codigo})
            return 1
        return _comun.queja(str(e), 1 if e.codigo == 502 else 2)
    if o.json:
        return _comun.escribir_json(r)
    donde = "" if r.get("desde") in ("", "aquí", None) else f" en {r['desde']}"
    print(f"anotado en lo hecho{donde} ({r['agregadas'][0]}), de {r['quien']}")
    if not o.deshacer.strip():
        print(_comun.tenue("  sin --deshacer: la persona lo ve, pero no puede pedir que se deshaga"))
    return 0
