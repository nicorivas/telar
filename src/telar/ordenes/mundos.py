"""`telar mundos` — los mundos (las partes de la vida: trabajo, personal…), dónde vive cada uno y cuándo rige; pasar los de la
configuración de esta máquina a la raíz, para todas; y poner al día el mundo que dicen las tareas.

    telar mundos                   cada mundo, con sus carpetas, su horario y lo que solo vale en esta máquina
    telar mundos migrar            qué pasaría de la configuración de esta máquina a la raíz: lo muestra, sin escribir
    telar mundos migrar --si       pasarlo (con respaldo de la configuración), commitearlo y subirlo
    telar mundos migrar --si --local    pasarlo y commitearlo, sin subir
    telar mundos subir             commitear y subir el archivo de la raíz ahora (⚙ mundos lo hace solo, al rato)
    telar mundos migrar-tareas --ver   cuántas tareas dicen `area:`, o un mundo con su nombre de antes, sin escribir
    telar mundos migrar-tareas     pasarlas a su `mundo:` de hoy, en un solo commit, y subirlo (--local: sin subir)

Los mundos van en `<raiz>/.telar/mundos.toml`, y valen en todas las máquinas. La configuración de una agrega lo suyo (rutas
absolutas, etiquetas) o pisa un campo (horario, color, tema, arte, modos), solo ahí (telar.mundos_raiz). Se crean, se
renombran y se reparten las carpetas en ⚙ mundos. Migrar pasa lo de la máquina a la raíz sin cambiar lo que rige: lo que la
raíz ya dice igual sale de la máquina, y lo que la raíz dice distinto, las rutas absolutas y las `areas` de antes se quedan en la
máquina (se listan: nada se pierde). Antes, la configuración se copia al lado
(`config.toml.antes-de-mundos-en-raiz-<fecha>`), y si la raíz de esta máquina está atrasada respecto de arriba, no migra:
hay que traerlo antes. Se commitea solo ese archivo, nunca otro. Un telar que solo conoce el horario en la raíz rechaza el
archivo entero: antes de migrar, actualiza telar en todas las máquinas.

`migrar-tareas` corre en la máquina donde viven las tareas (`[tipos.tarea] carpeta`). Un mundo que se renombró pasa a su nombre
de hoy. El mundo de cada área es el que la
declara en sus `areas`, o el que se llama igual; las de un área que no es de ninguno quedan como están, y se listan. En cada
archivo cambia esa línea y nada más, sin dejar nada en su historia, y se puede correr de nuevo. Un telar que todavía no
conoce `mundo:` daría todas las migradas por personales: antes, actualiza telar en todas las máquinas.

Sale con 0 si quedó hecho (y subido, si se pidió), con 1 si quedó local (un choque, sin red) y con 2 si no se pudo.
"""

from __future__ import annotations

from pathlib import Path

from telar import config as mod_config
from telar import horario as mod_horario
from telar import mundos, mundos_raiz, temas
from telar.ordenes import _comun
from telar.ordenes.temas import _decir_git

AYUDA = ("Los mundos, dónde vive cada uno (en la raíz, para todas las máquinas, o solo en esta) y cuándo rige; pasarlos a la "
         "raíz; y poner al día el mundo que dicen las tareas.")


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("mundos", AYUDA)
    p.epilog = __doc__
    p.add_argument("verbo", nargs="?", default="", choices=["", "migrar", "subir", "migrar-tareas"],
                   help="migrar · subir · migrar-tareas")
    p.add_argument("--ver", action="store_true", help="con migrar-tareas: solo decir qué haría (migrar lo hace solo)")
    p.add_argument("--si", action="store_true", help="con migrar: hacerlo")
    p.add_argument("--local", action="store_true", help="commitear sin subir")
    p.add_argument("--json", action="store_true", help="lo que hay o lo que pasó, como JSON")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    cfg = ctx.config
    if o.si and (o.verbo != "migrar" or o.ver):
        return _comun.queja("--si va con migrar, y sin --ver")
    if o.local and o.verbo == "migrar" and not o.si:
        return _comun.queja("--local va con migrar --si: sin --si no se escribe nada")
    if o.verbo == "migrar":
        return _migrar(ctx, o)
    if o.verbo == "migrar-tareas":
        return _migrar_tareas(ctx, o)
    if o.verbo == "subir":
        if cfg.mundos_archivo is None:
            return _comun.queja("la configuración no dice `raiz`: no hay archivo de la raíz")
        res = mundos_raiz.subir(cfg.mundos_archivo, estado=Path(cfg.estado), empujar=not o.local)
        return _decir_git(res, o.json, cfg.mundos_archivo, empujar=not o.local)

    d = mundos.para_la_configuracion(cfg, etiquetas={})
    choques = d["choques"]
    if o.json:
        return _comun.escribir_json({
            "raiz": d["raiz"], "error_raiz": d["error_raiz"], "sobran_raiz": d["sobran_raiz"],
            "mundos": [{"nombre": m["nombre"], "vive": m["vive"], "pisa": m["pisa"], "solo_aqui": m["solo_aqui"],
                        "rutas": m["rutas"], "etiquetas": m["etiquetas"], "horario": [t["texto"] for t in m["horario"]]}
                       for m in d["mundos"]],
            "antes": dict(cfg.mundos_antes), "fuera": d["fuera"], "fuera_vive": d["fuera_vive"], "choques": choques})
    n = temas.nombre_raiz(cfg.mundos_archivo)
    print(_comun.fuerte(f"raíz: {cfg.mundos_archivo or 'no hay (la configuración no dice raiz)'}"))
    if cfg.mundos_error:
        print(_comun.rojo(f"  ✗ {cfg.mundos_error}"))
    if not cfg.mundos:
        print(_comun.tenue("  no hay mundos: se crean en ⚙ mundos"))
    for m in d["mundos"]:
        texto = ", ".join(t["texto"] for t in m["horario"]) or "sin horario: solo a mano"
        print(f"  {m['nombre']}: {texto}"
              + _comun.tenue(f"  ({f'en {n}, todas las máquinas' if m['vive'] == 'raiz' else 'solo en esta máquina'})"))
        if m["rutas"]:
            print(_comun.tenue(f"    {' · '.join(m['rutas'])}"))
        solo = [*(x for v in m["solo_aqui"].values() for x in v), *m["pisa"]]
        if solo and m["vive"] == "raiz":
            print(_comun.tenue(f"    solo en esta máquina: {', '.join(solo)}"))
    if cfg.mundos:
        aqui = _comun.tenue("  (solo en esta máquina)") if d["fuera_vive"] == "maquina" else ""
        print(f"  fuera de todo horario: {cfg.mundos_fuera or 'ambos'}{aqui}")
    for c in choques:
        print(_comun.amarillo(f"  · {mod_horario.decir_choque(c)}: a esa hora rige el de fuera"))
    for x in cfg.mundos_sobran:
        print(_comun.amarillo(f"  · {x}"))
    return 0


def _migrar_tareas(ctx, o) -> int:
    from telar.servicios import ErrorDeServicio

    try:
        r = mundos.migrar_tareas(ctx.config, ver=o.ver)
    except ErrorDeServicio as e:
        if o.json:
            _comun.escribir_json({"error": str(e), "codigo": e.codigo})
        return _comun.queja(str(e))
    res = mundos.commitear_tareas(ctx.config, r, empujar=not o.local)
    r["archivos"] = len(r["archivos"])
    # sin la lista de rutas: son cientos, y todas las de la carpeta que pasaron
    r["git"] = {k: v for k, v in res.json().items() if k != "rutas"} if res is not None else None
    if o.json:
        _comun.escribir_json(r)
    else:
        filas = [(clave, de, x) for grupo, clave in (("pasan", "area"), ("renombradas", "mundo")) for de, x in r[grupo].items()]
        pasan = sum(x["abiertas"] + x["cerradas"] for _, _, x in filas)
        print(_comun.fuerte(f"{r['total']} tareas en {r['carpeta']}: {pasan} {'pasarían' if o.ver else 'pasaron'} a su mundo de hoy"))
        for clave, de, x in sorted(filas, key=lambda f: -(f[2]["abiertas"] + f[2]["cerradas"])):
            print(f"  → {clave}: {de} → mundo: {x['mundo']}  {x['abiertas'] + x['cerradas']}"
                  + _comun.tenue(f"  ({x['abiertas']} abiertas, {x['cerradas']} cerradas)"))
        if r["ya"]:
            print(_comun.tenue(f"  = {r['ya']} ya están al día: no cambian"))
        for area, ids in sorted(r["sin_mundo"].items()):
            print(_comun.amarillo(f"  · area: {area} no es de ningún mundo: {len(ids)} quedan como están ({', '.join(ids[:8])}"
                                  + ("…" if len(ids) > 8 else "") + ")"))
        for id, motivo in r["fallas"].items():
            print(_comun.rojo(f"  ✗ {id}: {motivo}"))
        if o.ver:
            print(_comun.tenue("nada escrito"))
    codigo = 1 if r["fallas"] else 0
    if not r["archivos"]:
        return codigo
    return max(codigo, _decir_git(res, o.json, Path(r["carpeta"]), empujar=not o.local, callado=o.json))


def _texto(v) -> str:
    return ", ".join(v) if isinstance(v, list) else str(v)


def _migrar(ctx, o) -> int:
    cfg = ctx.config
    if cfg.mundos_archivo is None:
        return _comun.queja("la configuración no dice `raiz`: no hay raíz adonde llevar los mundos")
    if o.si:
        atraso = mundos_raiz.atrasado(cfg.mundos_archivo)
        if atraso:
            return _comun.queja(atraso)
    try:
        plan = mundos_raiz.migrar(cfg, ver=not o.si)
    except mod_config.ErrorDeConfig as e:
        return _comun.queja(str(e))
    res = None
    if plan["escrito"]:
        res = mundos_raiz.subir(cfg.mundos_archivo, estado=Path(cfg.estado), empujar=not o.local,
                                mensaje="mundos: los de la configuración de esta máquina, a la raíz (telar mundos migrar)")
        plan["git"] = res.json() if res is not None else None
    if o.json:
        _comun.escribir_json(plan)
    else:
        verbo = "pasó" if o.si else "pasaría"
        n = temas.nombre_raiz(plan["raiz"])

        def nombre(x):
            return ".".join(p for p in (x["mundo"], x["clave"]) if p)

        if not (plan["pasan"] or plan["iguales"] or plan["quedan"]):
            print("la configuración de esta máquina no dice nada de los mundos que no sea solo de ella: nada que migrar")
        for x in plan["pasan"]:
            print(f"  → {nombre(x)}" + (f" = {_texto(x['valor'])}" if x["clave"] else ", el mundo") + f"  ({verbo} a {n})")
        for x in plan["iguales"]:
            print(_comun.tenue(f"  = {nombre(x)} = {_texto(x['valor'])}  ({n} ya lo dice: sale de la máquina)"))
        for x in plan["quedan"]:
            print(_comun.amarillo(f"  · {nombre(x)}" + (f" = {_texto(x['aqui'])}" if x["clave"] else "")
                                  + f"  queda en esta máquina (en {n}: {_texto(x['raiz'])})"))
        for x in plan["de_aqui"]:
            print(_comun.tenue(f"  · {nombre(x)} = {_texto(x['valor'])}  queda en esta máquina: es solo de ella"))
        for d in plan["diffs"].values():
            if d:
                print(f"\n{d}", end="")
        if plan["respaldo"]:
            print(_comun.tenue(f"respaldo: {plan['respaldo']}"))
        if not o.si and (plan["pasan"] or plan["iguales"]):
            print(_comun.tenue("\nnada escrito: `telar mundos migrar --si` lo hace, con telar al día en todas las máquinas"))
    if res is None:
        return 0
    return _decir_git(res, o.json, cfg.mundos_archivo, empujar=not o.local, callado=o.json)
