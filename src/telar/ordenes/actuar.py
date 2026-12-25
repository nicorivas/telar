"""`telar actuar` — mandarle a un hilo o a un agente lo que se pide, con el contexto de una entidad. **Alias** de `telar
mensaje` (docs/contratos.md): hace lo mismo de siempre y avisa, en una línea por stderr, qué orden lo reemplaza.

    telar mensaje tarea:T84 "…" --modo pedido                al hilo de su proyecto (antes: telar actuar tarea:T84 --nota "…")
    telar mensaje tarea:T84 --escribir                       escrito en su entrada, sin mandar
    telar mensaje tarea:T84 "…" --nuevo                      a un hilo nuevo para ella
    telar mensaje tarea:T84 --donde                          adónde iría, sin mandar nada
    telar mensaje Faro "…" --sobre tarea:T84 --skill revisar --modo pedido      a quien se elija, con su contexto (--a)
    telar mensaje "✉ el informe" "/correo 1a0d9" --nuevo     un hilo nuevo, sin entidad (--nombre)

Este alias le escribe al hilo en su entrada, como si lo tecleara la persona. `telar mensaje` llega a su casilla, dice de
quién es y su modo, y pasa por los frenos de los mensajes entre hilos (telar.servicios.mandar).
"""

from __future__ import annotations

import shlex
import sys

from telar.ordenes import _comun

AYUDA = "Alias de telar mensaje (a un hilo, a un agente, o sobre una tarea o un proyecto)."


def _lo_nuevo(o) -> str:
    """La orden que hace hoy lo mismo."""
    from telar.direcciones import vigente

    direccion = shlex.quote(vigente(o.direccion)) if o.direccion else ""
    if o.donde:
        return f"telar mensaje {direccion} --donde"
    nuevo = o.nuevo and not (o.a and not o.direccion)
    destino = shlex.quote(o.a) if o.a else direccion or shlex.quote(o.nombre or "nombre del hilo")
    return " ".join([f"telar mensaje {destino}", *(['"…"'] if o.nota else []), *([f"--sobre {direccion}"] if o.a and direccion else []),
                     *([f"--skill {shlex.quote(o.skill)}"] if o.skill else []), *(["--contexto -"] if o.contexto else []),
                     "--nuevo" if nuevo and not o.a else "--escribir" if o.escribir else "--modo pedido"])


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("actuar", AYUDA)
    p.add_argument("direccion", nargs="?", default="", help="la entidad: proyecto:…, tarea:…, hilo:…, archivo:…")
    p.add_argument("--skill", default="", help="la skill que corre (sin /)")
    p.add_argument("--nota", default="", help="lo que se le pide")
    p.add_argument("--a", default="", help="el hilo o el agente; sin él, el hilo de la entidad")
    p.add_argument("--nuevo", action="store_true", help="a un hilo nuevo para la entidad, en su carpeta (sin ella, en la raíz)")
    p.add_argument("--nombre", default="", help="sin entidad, con --nuevo: cómo se llama el hilo nuevo")
    p.add_argument("--escribir", action="store_true", help="dejarlo escrito en su entrada, sin mandarlo")
    p.add_argument("--contexto", default="", help="un texto que va entero debajo de lo pedido; «-» lo lee de la entrada")
    p.add_argument("--titulo", default="", help="con --contexto: cómo se llama lo que se manda")
    p.add_argument("--origen", default="", help="con --contexto: de dónde viene, en palabras")
    p.add_argument("--donde", action="store_true", help="decir adónde iría sin --a (su hilo), sin mandar nada")
    p.add_argument("--json", action="store_true", help="lo que pasó, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    _comun.alias("telar actuar", _lo_nuevo(o))
    from telar.servicios import ErrorDeServicio
    from telar.servicios import actuar as servicio

    try:
        if o.donde:
            d = servicio.adonde(ctx, o.direccion)
            if o.json:
                return _comun.escribir_json(d.model_dump(mode="json"))
            if d.falta:
                print(d.falta)
            else:
                donde = f"«{d.destino}»" if d.destino else f"un hilo nuevo en {d.carpeta or 'la raíz'}"
                print(f"{donde}{' en ' + d.maquina if d.maquina else ''}: {d.como}")
            if d.contexto:
                print(_comun.tenue(f"  {d.contexto}"))
            return 0
        texto = sys.stdin.read() if o.contexto == "-" else o.contexto
        libre = {"texto": texto, "titulo": o.titulo, "origen": o.origen} if texto.strip() else None
        r = servicio.actuar(ctx, o.direccion, a=o.a, nuevo=o.nuevo, skill=o.skill, nota=o.nota, escribir=o.escribir,
                            nombre=o.nombre, contexto=libre)
    except ErrorDeServicio as e:
        return _comun.queja(str(e))
    if o.json:
        return _comun.escribir_json(r.model_dump(mode="json"))
    print(f"«{r.destino}»{' en ' + r.maquina if r.maquina else ''}: {r.como}")
    # con un contexto largo, la primera línea y cuántas más: el texto entero ya lo tiene el agente
    primera, *resto = r.prompt.split("\n")
    print(_comun.tenue(f"  {primera}" + (f" (+{len(resto)} líneas de contexto)" if resto else "")))
    if r.aviso:
        print(r.aviso)
    return 0
