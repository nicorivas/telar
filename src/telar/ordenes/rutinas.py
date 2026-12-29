"""`telar rutinas` — lo que se repite, y si se hizo (telar.rutinas, docs/propuestas/rutinas.md).

    telar rutinas                       por estado: atrasadas, toca hoy, esta semana, este mes, al día…
    telar rutinas --quien yo            solo las tuyas (persona: las de otros; agente: las de agentes)
    telar rutinas --json                todas, con su cuenta: el periodo que se pide, la última prueba, los atrasos

Cada repositorio declara dónde están las suyas en `.telar/rutinas.yaml` (`carpeta: operacion/rutinas`), un archivo por rutina:
cada cuánto, quién la hace y con qué se prueba que se hizo. El estado se calcula al leerlas y no se guarda. En `atrasadas`
del JSON se cuentan solo las tuyas: la de otra persona se ve, y su atraso es suyo.

Marcar, saltar, pausar o preparar una: `telar rutina --help`.
"""

from __future__ import annotations

from telar.ordenes import _comun

AYUDA = "Lo que se repite, y si se hizo: cada rutina con su estado, calculado con su prueba."

#: cómo se llama cada estado en una lista
NOMBRES = {"atrasada": "atrasadas", "hoy": "toca hoy", "semana": "esta semana", "mes": "este mes", "trimestre": "este trimestre",
           "aldia": "al día", "pausada": "en pausa", "porempezar": "todavía no empiezan", "sinprueba": "sin prueba definida",
           "sincomprobar": "su prueba no se comprueba"}


def linea(r: dict) -> str:
    """Una rutina en una línea: su nombre, cada cuánto, quién, y lo que dice su estado."""
    e, quien = r["edicion"], r["quien"]
    dice = [r["cada_texto"], {"yo": ""}.get(quien["tipo"], quien["nombre"])]
    if r["atrasos"]:
        dice.append(f"falta {', '.join(p['nombre'] for p in r['atrasos'][:3])}" + (f" y {len(r['atrasos']) - 3} más" if len(r["atrasos"]) > 3 else ""))
    elif r["pausada"]:
        dice.append(f"desde el {r['pausada']['desde']}" + (f": {r['pausada']['razon']}" if r["pausada"]["razon"] else ""))
    elif r["por_que"]:
        dice.append(r["por_que"])
    elif e:
        dice.append(f"vence el {e['vence']}" if e["estado"] == "pendiente" else f"vuelve a tocar el {e['toca']}")
    if r["saltada"]:
        dice.append(f"saltada {r['saltada']['nombre']}: {r['saltada']['razon']}")
    dice.append(f"la última, {r['ultima']['nombre']}" if r["ultima"] else "" if r["estado"] == "sincomprobar" else "nunca hecha")
    if r["tarea"]:
        dice.append(r["tarea"]["direccion"])
    return f"{r['nombre']}  " + _comun.tenue(" · ".join(x for x in dice if x) + f" · {r['direccion']}")


def main(argv: list[str], ctx) -> int:
    from telar import rutinas
    from telar.servicios import ErrorDeServicio

    p = _comun.analizador("rutinas", AYUDA)
    p.epilog = __doc__
    p.add_argument("--quien", choices=("yo", "persona", "agente"), default="", help="solo las tuyas, las de otras personas o las de agentes")
    p.add_argument("--json", action="store_true", help="los datos, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    try:
        r = rutinas.listar(ctx)
    except ErrorDeServicio as e:
        return _comun.queja(str(e))
    if o.quien:
        r = {**r, "rutinas": [x for x in r["rutinas"] if x["quien"]["tipo"] == o.quien]}
    if o.json:
        return _comun.escribir_json(r)
    for f in r["fallas"]:
        print(_comun.tenue(f"· {f}"))
    if not r["declaraciones"]:
        print(_comun.tenue("ningún repositorio declara rutinas (.telar/rutinas.yaml)"))
        return 0
    for estado, nombre in NOMBRES.items():
        if suyas := [x for x in r["rutinas"] if x["estado"] == estado]:
            print(_comun.fuerte(f"{nombre}  {len(suyas)}"))
            for x in suyas:
                print(f"  {linea(x)}")
    return 0
