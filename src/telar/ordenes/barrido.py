"""`telar barrido` — que toda tarea que tiene un agente la revise su agente cada día (telar.barrido).

    telar barrido                          por cada dueño, cuántas se revisaron hoy y cuántas faltan; y las que hace más que no
    telar barrido --json                   lo mismo, con todas las tareas
    telar barrido tanda --dueno Norte      la próxima tanda de ese dueño: qué tareas revisar ahora; quedan reservadas
    telar barrido cerrar b-3f9a1c          se terminó la tanda: un commit por repositorio, y cuáles quedaron sin desenlace

Una tarea está revisada si hoy se le aplicó `revisar`, con uno de sus tres desenlaces (`telar objeto --help`, «Revisar una tarea»).
El cupo de una tanda es lo que falta hoy entre los turnos que quedan hoy, que salen del periódico que manda `/barrido <dueño>`: al
último turno están todas. En la tanda van primero las que tienen en una nota una pregunta sin contestar, después las urgentes y las
vencidas, y después la que hace más que no se revisa.

Uno por dueño, en la máquina donde viven las tareas:

    telar periodicos nuevo barrido-norte --cuando "10 8,10,12,14,16,18,20 * * *" --mensaje "/barrido Norte" --de norte \\
        --hilo "Barrido Norte" --max 1 --carpeta <la del agente> --arg=--permission-mode --arg=acceptEdits …

Lo que ese hilo puede hacer sin preguntar va en sus `--arg`: nadie lo mira (docs/configuracion.md, «El barrido»).

La skill `/barrido`, que instala `telar agente instalar`, dice cómo se hace una tanda.
"""

from __future__ import annotations

import sys
from datetime import datetime

from telar.ordenes import _comun

AYUDA = "Que toda tarea de un agente se revise cada día: cuántas faltan, la próxima tanda y cerrarla."

#: cuántas de las que faltan se muestran en la terminal (con --json, todas)
MUESTRA = 15
NOMBRES = {"avanzo": "avanzó", "nada": "nada que hacer", "decision": "decisión"}


def hace(cuando: str, ahora: str) -> str:
    """Cuánto hace de una revisión, corto: «3 h», «2 días»; «nunca» si no hay."""
    if not cuando:
        return "nunca"
    d = datetime.fromisoformat(ahora) - datetime.fromisoformat(cuando)
    return f"hace {max(0, d.seconds // 3600)} h" if d.days < 1 else f"hace {d.days} día{'' if d.days == 1 else 's'}"


def _fila(f: dict, ahora: str) -> str:
    r = f["revision"] or {}
    dice = [f"P{f['prioridad']}", f["vence"] and f"vence el {f['vence']}", f["dueno"] or "sin decir cuál agente",
            f"revisada {hace(r['cuando'], ahora)}: {NOMBRES[r['desenlace']]}" if r else "nunca revisada",
            r.get("vuelve") and f"vuelve el {r['vuelve']}", f["pregunta"] and "su última nota pregunta algo"]
    return f"  {f['direccion']}  {f['titulo']}  " + _comun.tenue(" · ".join(x for x in dice if x))


def _panel(r: dict) -> None:
    for d in r["duenos"]:
        de_ellas = [f"{d[k]} {n}" for k, n in (("avanzaron", "avanzaron"), ("nada", "sin nada que hacer"), ("decisiones", "con una decisión")) if d[k]]
        t = d["turnos"]
        turnos = f"{_comun.plural(t['quedan'], 'turno', 'turnos')} más hoy" if t["periodico"] else "sin periódico"
        print(_comun.fuerte(d["dueno"] or "sin decir cuál agente") + f"  {d['revisadas']} de {d['tareas']} revisadas hoy · faltan {d['faltan']}"
              + _comun.tenue("".join(f" · {x}" for x in [*de_ellas, *([f"{d['en_curso']} en curso"] if d["en_curso"] else []), turnos])))
    if not r["duenos"]:
        print(_comun.tenue("ninguna tarea la tiene un agente"))
    if faltan := [f for f in r["tareas"] if not f["revisada_hoy"]]:
        print(_comun.fuerte(f"\nsin revisar hoy  {len(faltan)}"))
        for f in faltan[:MUESTRA]:
            print(_fila(f, r["ahora"]))
        if len(faltan) > MUESTRA:
            print(_comun.tenue(f"  … y {len(faltan) - MUESTRA} más (--json)"))
    for x in r["fallas"]:
        print(_comun.tenue(f"  no se leyó: {x}"))


def main(argv: list[str], ctx) -> int:
    from telar import barrido
    from telar.servicios import ErrorDeServicio

    p = _comun.analizador("barrido", AYUDA)
    p.epilog = __doc__
    p.add_argument("verbo", nargs="?", default="", choices=("", "tanda", "cerrar"), help="tanda, cerrar; sin nada, cómo va el día")
    p.add_argument("tanda", nargs="?", default="", help="con cerrar: cuál")
    p.add_argument("--dueno", default="", metavar="AGENTE", help="con tanda: de quién")
    p.add_argument("--json", action="store_true", help="los datos, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    try:
        if o.verbo == "tanda":
            r = barrido.tanda(ctx, o.dueno or o.tanda)
        elif o.verbo == "cerrar":
            if not o.tanda:
                raise ErrorDeServicio("¿cuál tanda? telar barrido cerrar <tanda>", 422)
            r = barrido.cerrar(ctx, o.tanda)
        else:
            r = barrido.panel(ctx)
    except ErrorDeServicio as e:
        if o.json:
            _comun.escribir_json({"error": str(e), "codigo": e.codigo, **e.datos})
        return _comun.queja(str(e))
    if o.json:
        return _comun.escribir_json(r)
    if not o.verbo:
        _panel(r)
    elif o.verbo == "tanda":
        for a in r["avisos"]:
            print(_comun.amarillo(f"telar: {a}"), file=sys.stderr)
        if not r["tanda"]:
            print(f"{r['dueno']}: hoy no falta ninguna por revisar")
            return 0
        print(_comun.fuerte(f"{r['tanda']}  {_comun.plural(len(r['tareas']), 'tarea', 'tareas')} de {r['dueno']}")
              + _comun.tenue(f" · reservadas hasta las {r['vence'][11:16]} · después quedan {r['quedan']}"))
        ahora = datetime.now().isoformat(timespec="minutes")
        for f in r["tareas"]:
            print(_fila(f, ahora))
        print(_comun.tenue(f"al terminar: telar barrido cerrar {r['tanda']}"))
    else:
        print(f"{r['tanda']}: {r['revisadas']} de {r['tareas']} revisadas, en {_comun.plural(r['commits'], 'commit', 'commits')}")
        for x in r["sin_desenlace"]:
            print(_comun.amarillo(f"  sin desenlace: {x['direccion']}  {x['titulo']}"))
    return 0
