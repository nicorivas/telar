"""`telar contestar` — contestar una decisión, venga de donde venga: el único verbo.

    telar contestar tarea:T84                     la decisión: el contexto, sus opciones (★ la recomendada) y lo que
                                                  cambia con cada una, lo que destraba y cuándo vence
    telar contestar tarea:T84 2                   contestarla con una de sus opciones (su id o su texto)
    telar contestar tarea:T84 --texto "…"         con palabras propias, si las acepta (también junto a una opción)
    telar contestar mensaje:2026… soltar          soltar un retenido (o descartar)
    telar contestar pregunta:<repo>/<id> b        una decisión sobre una tarea (telar decisiones)
    telar contestar concesion:gantt/fecha concedido
    telar contestar permiso:Faro --respuesta "¿Cuál?=La oscura" --respuesta "¿Cuándo?=Hoy"   varias en vivo
    telar contestar pregunta:<repo>/<id> b --registrar   además, pedirle a quien lleva el registro que la anote
    telar contestar … --version V                 solo si no cambió desde que se leyó (si no, 409)
    telar contestar … --json                      lo que quedó: {direccion, opcion, texto, dice, a, resultado}

Lo que espera a la persona (`telar esperas`) tiene una sola forma, y se contesta con esto: reemplaza a `responder` de
una tarea o de una decisión, a `telar mensaje --soltar` y a la respuesta en vivo, que siguen como alias
que avisan. El permiso del motor (lo que pide permiso para correr algo) no se contesta aquí: en su terminal.

Contesta quien lo corre: la persona, o el agente de un hilo (`TELAR_HILO`), que la fuente sabe (`por`). Eso lo fija
telar, no quien llama (docs/contratos.md, «telar contestar»). Lo que sale al mundo lo aprueba la persona, y un mensaje
retenido lo suelta o lo descarta solo ella. Una decisión sobre una tarea que la persona ya resolvió conversando no la
contesta el agente: la anota (`telar decisiones anotar`), y queda en su nombre.
"""

from __future__ import annotations

from telar.ordenes import _comun
from telar.servicios import ErrorDeServicio

AYUDA = "Contestar una decisión (lo que te espera), venga de donde venga: con una de sus opciones o con texto."


def main(argv: list[str], ctx) -> int:
    from telar import objetos

    p = _comun.analizador("contestar", AYUDA)
    p.epilog = __doc__
    p.add_argument("direccion", help="la de la decisión, como la da telar esperas (tarea:T84, mensaje:…, pregunta:…)")
    p.add_argument("opcion", nargs="?", default="", help="una de sus opciones: su id o su texto (sin ella, mostrarla)")
    p.add_argument("--texto", default="", help="lo que contestas con tus palabras (o lo que acompaña a la opción)")
    p.add_argument("--version", default="", help="la versión que se leyó: si cambió, no se contesta")
    p.add_argument("--respuesta", action="append", default=[], metavar="PREGUNTA=RESPUESTA",
                   help="de una pregunta en vivo con varias preguntas: una por pregunta (se repite)")
    p.add_argument("--registrar", action="store_true", help="de una decisión sobre una tarea: pedirle además a quien lleva el "
                   "registro que la anote ([decisiones] registrar)")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    _comun.alias_direccion(o.direccion)
    try:
        if not o.opcion and not o.texto.strip() and not o.respuesta:
            return _mostrar(ctx, o.direccion, o.json)
        # quién contesta (`por`) no va aquí: lo fija objetos.contestar, con el entorno de este proceso
        extra: dict = {"registrar": True} if o.registrar else {}
        if o.respuesta:
            pares = [r.partition("=") for r in o.respuesta]
            if any(not sep for _, sep, _ in pares):
                raise ErrorDeServicio("--respuesta va como «pregunta=respuesta»", 422)
            extra["respuestas"] = {k.strip(): v.strip() for k, _, v in pares}
        c = objetos.contestar(ctx, o.direccion, o.opcion, o.texto, o.version, extra)
    except ErrorDeServicio as e:
        if o.json:
            _comun.escribir_json({"error": str(e), "codigo": e.codigo})
        return _comun.queja(str(e), 2 if e.codigo == 404 else 1)
    if o.json:
        return _comun.escribir_json(c.model_dump(mode="json"))
    print(f"{c.direccion}: {c.dice}" + (_comun.tenue(f"  → {c.a}") if c.a else ""))
    return 0


def la_espera(ctx, direccion: str):
    """La decisión de esa dirección, en su forma común (de `telar esperas`, solo de su tipo). 404 si no espera."""
    from telar import objetos
    from telar.servicios import esperas

    d = objetos.leer(direccion)
    r = esperas.esperas(ctx, tipos=(d.tipo,))
    e = next((x for x in r.esperas if x.direccion == str(d)), None)
    if e is None:
        motivo = f" ({r.fallas[d.tipo]})" if d.tipo in r.fallas else ""
        raise ErrorDeServicio(f"«{direccion}» no espera nada de nadie{motivo}: telar esperas dice qué te espera", 404)
    return e


def _mostrar(ctx, direccion: str, como_json: bool) -> int:
    from telar.ordenes.esperas import hace

    e = la_espera(ctx, direccion)
    if como_json:
        return _comun.escribir_json(e.model_dump(mode="json"))
    print(_comun.fuerte(e.titulo) + _comun.tenue(f"  {e.direccion} · {e.clase}" + (f" · hace {hace(e.desde)}" if hace(e.desde) else "")))
    # el contexto antes que las opciones: de qué tarea es, qué pasa, por qué es suya y qué mirar
    if t := e.campos.get("tarea"):
        print(_comun.tenue(f"sobre {t['direccion']}: {t['titulo']}"))
    que_pasa = str((e.campos.get("secciones") or {}).get("resumen") or "") if e.tipo == "pregunta" else ""
    if (que_pasa or e.resumen) and e.resumen != e.titulo:
        print(que_pasa or e.resumen)
    if motivos := e.campos.get("motivos") if e.tipo == "pregunta" else None:
        print(_comun.tenue("te toca a ti: " + "; ".join(m["texto"] for m in motivos)))
    for m in (e.campos.get("material") or []) if e.tipo == "pregunta" else []:
        print(_comun.tenue(f"para mirar: {m['direccion']}" + (f" · {m['texto']}" if m.get("texto") else "")))
    for x in e.opciones:
        marca = "★" if x.id == e.recomendada else " "
        print(f"  {marca} {x.id:<10} {x.texto}" + (_comun.tenue(f"  {x.nota}") if x.nota else ""))
        if x.cambia:
            print(_comun.tenue(f"      {'no se deshace: ' if x.irreversible else ''}{x.cambia}"))
    if (por_que := (e.campos.get("secciones") or {}).get("por_que")) and e.tipo == "pregunta":
        print(_comun.tenue("por qué ★: ") + " ".join(str(por_que).split()))
    if e.libre:
        print(_comun.tenue("    o con tus palabras: --texto \"…\""))
    if e.destraba:
        print(_comun.tenue(f"destraba: {e.destraba}"))
    if e.vence:
        print(_comun.tenue(f"vence: {e.vence}"))
    if e.sobre != e.direccion and not e.campos.get("tarea"):
        print(_comun.tenue(f"sobre: {e.sobre}"))
    if not e.contestable:
        print(_comun.amarillo("no se contesta aquí: en su lugar (" + ", ".join(e.enlaces[:1] or [e.direccion]) + ")"))
    else:
        primera = e.recomendada or (e.opciones[0].id if e.opciones else "")
        print(_comun.tenue(f"telar contestar {e.direccion} " + (primera or "--texto \"…\"")))
    return 0
