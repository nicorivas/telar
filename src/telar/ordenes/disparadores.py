"""`telar disparadores` — alias: los `[disparadores]` son hoy periódicos (los de reloj y de cambio) y atajos (los de tecla).

    telar disparadores                  telar periodicos
    telar disparadores correr <nombre>  telar periodicos correr <nombre>

Entrega lo mismo de siempre, con su `--json` (docs/contratos.md), de lo que la configuración todavía declara en
`[disparadores.<nombre>]` (telar.disparadores), y avisa en una línea. `telar doctor` escribe el que reemplaza a cada uno.
"""

from __future__ import annotations

from telar import periodicos
from telar.ordenes import _comun

AYUDA = "Alias de «telar periodicos»: los [disparadores] de la configuración, la forma de antes."


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("disparadores", AYUDA)
    p.epilog = __doc__
    p.add_argument("verbo", nargs="?", default="ver", choices=("ver", "correr"))
    p.add_argument("nombre", nargs="?", default="", help="con correr: cuál")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    todos = tuple(getattr(ctx.config, "disparadores", ()))
    _comun.alias("telar disparadores" + (" correr" if o.verbo == "correr" else ""),
                 f"telar periodicos correr {o.nombre or '<nombre>'}" if o.verbo == "correr" else "telar periodicos")

    if o.verbo == "correr":
        d = next((x for x in todos if x.nombre == o.nombre), None) if o.nombre else None
        if d is None:
            hay = ", ".join(x.nombre for x in todos) or "ninguno; telar periodicos tiene los de hoy"
            return _comun.queja(f"no hay un disparador «{o.nombre}» (hay: {hay})")
        if d.tipo == "tecla":
            return _comun.queja(f"«{d.nombre}» es la tecla «{d.tecla}»: telar mensaje --guardado {d.tecla}")
        choca = dict(periodicos.choques_aqui(ctx.config)).get(d.nombre)
        if choca:
            return _comun.queja(f"[disparadores.{d.nombre}] se llama como un proceso de {choca}, y no corre hasta que"
                                " cambies uno de los dos (anotarían su corrida en el mismo archivo)")
        r = periodicos.correr(ctx, d.proceso())
        if o.json:
            return _comun.escribir_json({"nombre": d.nombre, **r})
        print(f"{d.nombre}: {r['resultado']}")
        return 0 if r["codigo"] == 0 else 1

    datos = lista(ctx, todos)
    if o.json:
        return _comun.escribir_json(datos)
    if not todos:
        print(_comun.tenue("no hay disparadores en la configuración: lo que corre solo está en telar periodicos"))
        return 0
    for d in datos["disparadores"]:
        marca = "⏸" if not d["activo"] else ("✗" if d["ultima"].get("codigo") not in (None, 0) else "●")
        cuando = {"reloj": d["cuando"], "tecla": f"tecla {d['tecla']}", "cambio": d["al"]}[d["tipo"]]
        que = d["mensaje"] and (f"✦ {d['mensaje']}" + (f" → {d['agente']}" if d["agente"] else "")) or d["comando"]
        print(f"{marca} {d['nombre']:<20} {cuando:<18} {que}")
        detalle = []
        if d["proxima"]:
            detalle.append(f"próxima {d['proxima'][5:16].replace('T', ' ')}")
        if d["ultima"].get("inicio"):
            detalle.append(f"última {d['ultima']['inicio'][5:16].replace('T', ' ')} · {d['ultima'].get('resultado', 'corriendo')}")
        if detalle:
            print(_comun.tenue("    " + " · ".join(detalle)))
    if not datos["corren_aqui"] and any(d["tipo"] != "tecla" for d in datos["disparadores"]):
        print(_comun.tenue(f"los de reloj y de cambio corren donde corren los periódicos ({ctx.config.periodicos_en}),"
                           " con la configuración de allá"))
    return 0


def lista(ctx, todos) -> dict:
    """Lo que imprime `telar disparadores --json`."""
    from telar import bus as mod_bus

    try:
        zona = periodicos.leer(periodicos.ruta(ctx.config.origen)).zona
    except periodicos.ErrorDePeriodicos:
        zona = ""
    salida = []
    for d in todos:
        proxima = ""
        if d.tipo == "reloj":
            try:
                sig = periodicos.proxima(d.proceso(), zona)
                proxima = sig.isoformat(timespec="minutes") if sig else ""
            except periodicos.ErrorDePeriodicos:
                proxima = ""
        salida.append({"nombre": d.nombre, "tipo": d.tipo, "cuando": d.cuando, "tecla": d.tecla, "al": d.al,
                       "tema": d.tema, "comando": d.comando, "mensaje": d.mensaje, "agente": d.agente, "hilo": d.hilo,
                       "max_abiertos": d.max_abiertos, "efimero": d.tipo != "tecla" and d.proceso().se_cierra,
                       "argumentos": list(d.argumentos), "carpeta": d.carpeta,
                       "descripcion": d.descripcion, "aparece": d.aparece, "activo": d.activo, "proxima": proxima,
                       "ultima": periodicos.ultima(ctx.config, d.nombre) if d.tipo != "tecla" else {}})
    return {"maquina": mod_bus.maquina(ctx.config), "corren_aqui": periodicos.corren_aqui(ctx.config),
            "disparadores": salida}
