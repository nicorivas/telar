"""`telar rutina` — una rutina: verla, marcarla, saltar un periodo, pausarla o preparar su edición (telar.rutinas).

    telar rutina ver <rutina>                                  sus campos, sus últimos periodos y su historia
    telar rutina marcar <rutina> [--dia AAAA-MM-DD]            se hizo: solo la que no dice con qué se prueba
    telar rutina saltar <rutina> [periodo] --razon "…"         ese periodo no se hace, y no cuenta como atraso
    telar rutina pausar <rutina> [--razon "…"]                 deja de pedirse; lo atrasado de antes sigue atrasado
    telar rutina reanudar <rutina>                             vuelve a pedirse desde hoy
    telar rutina preparar <rutina> [--campo dueno=…]           crea la tarea de la edición en curso
    telar rutina editar <rutina> --campo cada=mes [--razon …]  cambiar sus campos; una cadencia nueva rige desde hoy

Una rutina se nombra por su archivo (`plan-del-dia`), o por su dirección si dos repositorios tienen una igual
(`rutina:<repo>/plan-del-dia`). Un periodo, por su clave: un día (`2026-12-28`), una semana (`2026-W53`), un mes (`2026-12`) o un
trimestre (`2026-T4`); sin decirlo, el que se pide ahora. Cada acción deja su línea en la historia del archivo y su commit.

Lo mismo por su dirección: `telar objeto rutina:<repo>/<slug> saltar --params '{"periodo": "2026-W53", "razon": "…"}'`.
"""

from __future__ import annotations

from telar.ordenes import _comun

AYUDA = "Una rutina: verla, marcarla hecha, saltar un periodo, pausarla o crear la tarea de su edición."
VERBOS = ("ver", "marcar", "saltar", "pausar", "reanudar", "preparar", "editar")


def main(argv: list[str], ctx) -> int:
    from telar import rutinas
    from telar.ordenes.rutinas import linea
    from telar.servicios import ErrorDeServicio

    p = _comun.analizador("rutina", AYUDA)
    p.epilog = __doc__
    p.add_argument("verbo", choices=VERBOS)
    p.add_argument("rutina", help="su nombre de archivo (plan-del-dia) o su dirección (rutina:<repo>/plan-del-dia)")
    p.add_argument("periodo", nargs="?", default="", help="con saltar: cuál (2026-12-28, 2026-W53, 2026-12, 2026-T4)")
    p.add_argument("--razon", default="", help="con saltar, por qué (obligatoria); con pausar, reanudar o editar, opcional")
    p.add_argument("--dia", default="", help="con marcar: qué día se hizo (hoy, si no se dice)")
    p.add_argument("--campo", action="append", default=[], metavar="CLAVE=VALOR",
                   help="con editar, un campo suyo (nombre, cada, quien, prepara, prueba, mundo, desde); con preparar, uno de la tarea "
                        "(titulo, dueno, impedimento…); se repite")
    p.add_argument("--version", default="", help="la versión que se leyó: si cambió, no se hace")
    p.add_argument("--json", action="store_true", help="la rutina como queda, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    if malo := next((x for x in o.campo if "=" not in x), ""):
        return _comun.queja(f"--campo va como clave=valor, llegó {malo!r}")
    if (o.periodo and o.verbo != "saltar") or (o.dia and o.verbo != "marcar") or (o.campo and o.verbo not in ("editar", "preparar")):
        return _comun.queja(f"{o.verbo} no lleva eso: telar rutina --help")
    params = {k.strip(): v.strip() for k, _, v in (x.partition("=") for x in o.campo)}
    if o.verbo == "editar" and not params:
        return _comun.queja("¿qué se cambia? --campo cada=mes")
    params |= {"marcar": {"dia": o.dia, "nota": o.razon}, "saltar": {"periodo": o.periodo, "razon": o.razon}, "pausar": {"razon": o.razon},
               "reanudar": {"nota": o.razon}, "editar": {"nota": o.razon}}.get(o.verbo, {})
    try:
        r = (rutinas.ver(ctx, o.rutina) if o.verbo == "ver" else rutinas.preparar(ctx, o.rutina, params) if o.verbo == "preparar"
             else rutinas.aplicar(ctx, o.rutina, o.verbo, params, version=o.version))
    except ErrorDeServicio as e:
        if o.json:
            _comun.escribir_json({"error": str(e), "codigo": e.codigo, **e.datos})
        return _comun.queja(str(e))
    if o.json:
        return _comun.escribir_json(r)
    print(linea(r))
    if r.get("aviso"):
        print(_comun.tenue(f"  {r['aviso']}"))
    if o.verbo == "ver":
        if r["prueba"]:
            print(f"  {r['prueba_texto']}")
        for x in reversed(r["periodos"]):
            print(f"  {x['nombre']:<34} {x['estado']}" + _comun.tenue(" · ".join(["", *(y for y in (x["hecha"], x["ver"], x["razon"]) if y)])))
        for x in r["historia"]:
            print(_comun.tenue(f"  - {x}"))
    return 0
