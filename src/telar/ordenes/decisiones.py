"""`telar decisiones` — las decisiones de la persona: plantear una, verlas, anotar la que resolvió conversando, retirarla
o volver a plantearla.

    telar decisiones                               las abiertas (--todas: también las contestadas, retiradas y vencidas)
    telar decisiones ver <id>                      una entera
    telar decisiones nueva "¿asunto?" "a: texto | qué cambia" "b*: texto | qué cambia" "c!: texto | qué cambia"
        --sobre tarea:T84 --motivo terceros --que-pasa "…" --por-que "…" --material docs/x.md
    telar decisiones cerradas [--dias 7]           las que se cerraron hace poco, y cómo
    telar decisiones anotar <id> <opción> --cita "…"   la que la persona ya eligió conversando contigo, con sus palabras
    telar decisiones retirar <id> [--motivo "…"]   ya no hace falta, o se resolvió de otra forma
    telar decisiones replantear <id> [--dias N]    volver a plantearla tal cual, con otra fecha
    telar decisiones feedback <id> no-debiste | falto-contexto | otro [--texto "…"]     de la persona, no de un agente
    telar decisiones caducar [--seco]              las vencidas (lo corre un periódico)

**Una decisión** es una elección que solo la persona puede hacer, para que un trabajo siga (docs/principios.md, «Quién
decide»). La contesta ella, con `telar contestar pregunta:<repo>/<id> <opción>`: su respuesta queda en la historia de la
tarea y te despierta.

**Plantear una** (`nueva`) pide el contexto entero, y si falta algo lo dice todo junto:

- `--sobre tarea:<id>`: de qué tarea cuelga. Mientras se espera, la tarea espera esa decisión. Si el trabajo no tiene
  tarea, se crea antes: `telar objeto tarea: crear --params '{"titulo": "…", "dueno": "<tú>"}'`.
- `--motivo`: por qué es de la persona (se repite, o con comas): `terceros` (sale a otras personas), `irreversible`,
  `compromiso` (dinero o su palabra), `ajeno` (afecta algo de otra persona) o `criterio` (propósito, prioridad,
  preferencia). Si no es ninguno, es tuya: hazla y anótala en la tarea.
- `--que-pasa`: qué pasa, en dos o tres frases, para quien no ha visto nada (`--detalle`, lo largo).
- las opciones, `"id: texto | qué cambia si se elige"`: un `*` tras el id en la que recomiendas y un `!` en la que no se
  puede deshacer (`"b*!: …"`). Si el texto nombra entre comillas invertidas una acción de una tarea (`tarea:T84
  completar`), telar la corre al elegirla.
- `--por-que`: por qué recomiendas la que recomiendas.
- `--material`: qué mirar antes de decidir (se repite): una ruta, una dirección (`archivo:…`, `gmail:…`) o un enlace, y
  después de « · » lo que es. Si decidir es enviar o entregar algo, eso mismo va aquí: la persona lo lee y lo corrige en la
  ventana de la decisión (un borrador, si su módulo lo declara; un archivo de texto corto), y lo que aprueba es lo que tenía a la
  vista. No copies su texto en `--que-pasa`: cuando ella lo corrija, la copia queda vieja. Al responderte, usa el material tal
  como está hoy, no el que escribiste.

**Si la persona te la contesta conversando**, en vez de donde la planteaste, ciérrala tú:

- eligió una opción: `anotar`, con esa opción y con lo que dijo (`--cita`). Queda en la historia de la tarea como contestada en
  la conversación, a tu nombre: registra y cierra, y no corre ni aprueba nada (lo que sale al mundo lo aprueba ella);
- no es claro cuál: pregúntale ahí mismo, no la adivines;
- se resolvió de otra forma, o ya no aplica: `retirar`, con el motivo.

Quien la plantea sale de `TELAR_HILO` (o `--de agente:<nombre>`). Si no la contestan antes de `--vence` (por defecto, en
7 días), no se elige nada: te llega un mensaje, y la retiras o la vuelves a plantear.

Cada una es un archivo del repositorio donde trabajas, donde diga su `.telar/preguntas.yaml` (sin él, en la raíz de la
persona): telar.decisiones. `telar preguntas` es el nombre de antes.
"""

from __future__ import annotations

import os
import sys
from datetime import date, datetime
from pathlib import Path

from telar.ordenes import _comun
from telar.servicios import ErrorDeServicio

AYUDA = "Las decisiones de la persona, cada una sobre una tarea: plantear una, verlas, anotarla, retirarla o replantearla."

VERBOS = ("lista", "ver", "cerradas", "nueva", "anotar", "retirar", "replantear", "feedback", "caducar")
#: lo que decía el módulo de preguntas
DE_ANTES = ("contestar", "responder", "esperando", "objetos")


def _hoy(valor: str):
    """El día de `--hoy` (o el momento, si trae hora); sin él, hoy."""
    if not valor:
        return date.today()
    try:
        return date.fromisoformat(valor) if len(valor) == 10 else datetime.fromisoformat(valor)
    except ValueError:
        raise ErrorDeServicio(f"«{valor}» no es una fecha (AAAA-MM-DD)", 422) from None


def _texto(valor: str) -> str:
    """Un texto largo: «-» lo lee de la entrada."""
    return sys.stdin.read() if valor == "-" else valor


def _de() -> str:
    hilo = os.environ.get("TELAR_HILO", "").strip()
    return f"hilo:{hilo}" if hilo else ""


def _analizador(verbo: str):
    p = _comun.analizador(f"decisiones {verbo}", AYUDA)
    p.epilog = __doc__
    if verbo in ("ver", "anotar", "retirar", "replantear", "feedback"):
        p.add_argument("id", help="la decisión: pregunta:<repo>/<id>, o solo su nombre si no se repite")
    if verbo == "feedback":
        p.add_argument("que", nargs="?", default="", help="no-debiste, falto-contexto u otro")
        p.add_argument("--texto", default="", help="lo que le dices")
    if verbo in ("retirar", "replantear"):
        p.add_argument("--motivo", default="", help="por qué")
    if verbo == "anotar":
        p.add_argument("opcion", nargs="?", default="", help="la que eligió: su id o su texto")
        p.add_argument("--cita", default="", help="lo que dijo, con sus palabras («-»: de la entrada)")
    if verbo == "cerradas":
        p.add_argument("--dias", type=int, default=None, help="de los últimos cuántos días (7)")
    if verbo in ("anotar", "retirar", "replantear", "feedback"):
        p.add_argument("--version", default="", help="la versión que se leyó: si cambió, no se hace")
    if verbo == "lista":
        p.add_argument("--todas", action="store_true", help="también las que ya no se contestan")
    if verbo == "caducar":
        p.add_argument("--seco", action="store_true", help="solo decir cuáles, sin escribir")
    if verbo in ("replantear", "nueva"):
        p.add_argument("--vence", default="", help="hasta cuándo se contesta: AAAA-MM-DD o AAAA-MM-DDTHH:MM (por defecto, en --dias)")
        p.add_argument("--dias", default="", help="hasta cuándo se contesta, en días (7)")
    if verbo == "nueva":
        p.add_argument("resto", nargs="*", help="«¿asunto?» y las opciones, «id: texto | qué cambia» (`*` tras el id, la "
                                                "recomendada; `!`, la que no se puede deshacer)")
        p.add_argument("--asunto", default="", help="lo que se decide, en una línea")
        p.add_argument("--sobre", default="", help="la tarea de la que cuelga: tarea:<id>")
        p.add_argument("--motivo", action="append", default=[], help="por qué es de la persona: terceros, irreversible, "
                       "compromiso, ajeno o criterio (se repite)")
        p.add_argument("--que-pasa", "--resumen", dest="que_pasa", default="", help="qué pasa, en dos o tres frases («-»: de la entrada)")
        p.add_argument("--por-que", default="", help="por qué recomiendas la que recomiendas")
        p.add_argument("--material", action="append", default=[], help="qué mirar, o lo que se entrega, que ella puede corregir ahí: una ruta, una "
                       "dirección o un enlace (se repite)")
        p.add_argument("--detalle", default="", help="lo largo, que se expande («-»: de la entrada)")
        p.add_argument("--opcion", action="append", default=[], help="una opción (se repite; también van sueltas)")
        p.add_argument("--recomendada", default="", help="el id de la recomendada (o el `*`)")
        p.add_argument("--destraba", default="", help="qué sigue cuando la contesten, en una frase")
        p.add_argument("--urgencia", default="media", help="baja, media o alta")
        p.add_argument("--dura", default="", help="una fecha de afuera que no se mueve (AAAA-MM-DD): va primero, con color")
        p.add_argument("--de", default="", help="quién la plantea: hilo:<nombre> (por defecto, el de TELAR_HILO) o agente:<nombre>")
        p.add_argument("--toca", default="", help="otras direcciones o rutas del repositorio que toca, con comas")
        p.add_argument("--responde", default="", help="quién la contesta, si no es la del repositorio")
        p.add_argument("--repo", default="", help="el repositorio: su nombre o su ruta (por defecto, donde estás)")
        p.add_argument("--nombre", default="", help="el nombre del archivo, sin .md")
        p.add_argument("--sin-commit", action="store_true", help="dejar el archivo sin commitear")
    p.add_argument("--hoy", default="", help="otro día que hoy (las pruebas)")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea")
    return p


def main(argv: list[str], ctx, *, nombre: str = "decisiones") -> int:
    verbo = "lista"
    if argv and argv[0] in (*VERBOS, *DE_ANTES):
        verbo, argv = argv[0], argv[1:]
    elif argv and not argv[0].startswith("-"):
        return _comun.queja(f"telar {nombre} {argv[0]}: es {', '.join(VERBOS)} (y contestar una, telar contestar)")
    if verbo in DE_ANTES:
        return _de_antes(verbo, argv, ctx, nombre)
    o, codigo = _comun.parsear(_analizador(verbo), argv, mezclado=verbo in ("nueva", "feedback", "anotar"))
    if o is None:
        return codigo
    try:
        return _correr(verbo, o, ctx)
    except ErrorDeServicio as e:
        if o.json:
            _comun.escribir_json({"error": str(e), "codigo": e.codigo, **e.datos})
        return _comun.queja(str(e), 1)


def _de_antes(verbo: str, argv: list[str], ctx, nombre: str) -> int:
    """Lo que el módulo de preguntas decía con otro verbo: avisa y hace lo mismo."""
    from telar.ordenes import contestar, esperas, objeto

    if verbo in ("contestar", "responder"):
        if not argv:
            return _comun.queja(f"¿cuál? telar contestar pregunta:<repo>/<id> [opción] (telar {nombre})")
        from telar.decisiones import vista

        try:
            direccion = vista.buscar(vista.todas(ctx.config), argv[0]).direccion
        except ErrorDeServicio as e:
            return _comun.queja(str(e), 1)
        _comun.alias(f"telar {nombre} {verbo}", f"telar contestar {direccion}")
        return contestar.main([direccion, *argv[1:]], ctx)
    if verbo == "esperando":
        _comun.alias(f"telar {nombre} esperando", "telar esperas --tipo pregunta")
        return esperas.main(["--tipo", "pregunta", *argv], ctx)
    _comun.alias(f"telar {nombre} objetos", "telar objeto pregunta: --todas")
    return objeto.main(["pregunta:", "--todas", *argv], ctx)


def _correr(verbo: str, o, ctx) -> int:
    from telar import objetos
    from telar.decisiones import acciones, vista

    hoy = _hoy(o.hoy)
    fallas: list = []
    if verbo == "nueva":
        resto = list(o.resto)
        asunto = o.asunto or (resto.pop(0) if resto else "")
        r = acciones.nueva(
            ctx, asunto=asunto, de=o.de or _de(), opciones=[*o.opcion, *resto], sobre=o.sobre, motivos=",".join(o.motivo),
            que_pasa=_texto(o.que_pasa), por_que=_texto(o.por_que), detalle=_texto(o.detalle), material=o.material,
            recomendada=o.recomendada, urgencia=o.urgencia, vence=o.vence, dura=o.dura, dias=o.dias, toca=o.toca, destraba=o.destraba,
            responde=o.responde, nombre=o.nombre, repo=o.repo, carpeta=Path.cwd(), hoy=hoy, commit=not o.sin_commit)
        if o.json:
            return _comun.escribir_json(r)
        print(f"{r['direccion']} · sobre {r['tarea']} · vence el {r['vence']}")
        print(_comun.tenue(f"  {r['archivo']}" + (f"  ({r['guardada']})" if r.get("guardada") else "")))
        return 0
    if verbo == "caducar":
        r = acciones.caducar(ctx, hoy=hoy, seco=o.seco)
        if o.json:
            return _comun.escribir_json(r)
        n = len(r["caducadas"])
        print(("vencerían" if o.seco else "vencieron") + f" {n}" + (": " + ", ".join(r["caducadas"]) if n else ""))
        if r["retiradas"]:
            print(f"retiradas, su tarea se cerró: {', '.join(r['retiradas'])}")
        for a in r["avisos"]:
            if not a["ok"]:
                print(_comun.amarillo(f"  sin aviso a {a.get('a')}: {a.get('error')}"))
        for f in r["fallas"]:
            print(_comun.amarillo(f"  {f}"))
        return 1 if r["fallas"] else 0
    if verbo == "cerradas":
        from telar.servicios import decisiones as servicio

        r = servicio.cerradas(ctx, o.dias, hoy=hoy)
        if o.json:
            return _comun.escribir_json(r.model_dump(mode="json"))
        print("\n".join(f"{c.cuando.replace('T', ' ')}  {vista.dice_cierre(c.como, c.por, c.de_ella):<44} {c.direccion}  {c.titulo}"
                        + (_comun.tenue(f"  {c.dicho}") if c.dicho else "") for c in r.cerradas)
              or f"ninguna decisión se cerró en los últimos {r.dias} días")
        return 0
    lista = vista.todas(ctx.config, fallas)
    if verbo == "lista":
        sel = lista if o.todas else [x for x in lista if x.p.estado == "abierta"]
        if o.json:
            quien = objetos.Pregunta._quien(ctx)
            return _comun.escribir_json({"decisiones": [{**vista.objeto(x, hoy, quien), "direccion": x.direccion,
                                                         "tarea": vista.tarea(x)} for x in vista.ordenar(sel)], "fallas": fallas})
        print(vista.texto_lista(sel, hoy))
        for f in fallas:
            print(_comun.amarillo(f"  no se leyó: {f}"), file=sys.stderr)
        return 0
    x = vista.buscar(lista, o.id, aproximado=verbo == "ver")
    if verbo == "ver":
        ob = vista.objeto(x, hoy, objetos.Pregunta._quien(ctx))
        if o.json:
            return _comun.escribir_json({**ob, "direccion": x.direccion})
        print(_comun.fuerte(ob["titulo"]) + _comun.tenue(f"  {x.direccion} · {ob['estado']}"))
        if vista.tarea(x):
            print(_comun.tenue(f"sobre {vista.tarea(x)}"))
        print("\n" + ob["resumen"])
        return 0
    if verbo == "anotar":
        o.cita = _texto(o.cita)
    params = {"anotar": ("opcion", "cita"), "retirar": ("motivo",), "replantear": ("vence", "dias", "motivo"),
              "feedback": ("que", "texto")}[verbo]
    r = objetos.hacer(ctx, x.direccion, verbo, {k: getattr(o, k) for k in params}, o.version).resultado
    if o.json:
        return _comun.escribir_json(r)
    print(f"{r['direccion']}: " + (r.get("dice") or r["estado"] + (f", hasta el {r['vence']}" if r.get("vence") else "")))
    if r.get("nota"):
        print(_comun.amarillo(f"  {r['nota']}"))
    return 0
