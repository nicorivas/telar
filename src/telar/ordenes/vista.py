"""`telar vista` — qué se muestra en la página y dónde aparece: las vistas que hay, y lo que muestra una.

    telar vista                        las vistas: su clave, dónde aparece, su nombre y de qué módulo es
    telar vista --aparece apps         las de un lugar: pestana, apps, hilos, dia o decisiones
    telar vista correo                 lo que muestra: su página, o lo que hay de hoy si es por día
    telar vista correo --json          lo mismo, como lo recibe la página (docs/contratos.md, «telar vista»)
    telar vista faro --aparece apps    si dos se llaman igual (un módulo con una pestaña y una app), cuál

Una vista se declara en `[vistas.<clave>]`, en la configuración o en el `modulo.toml` de un módulo (docs/configuracion.md,
`[vistas]`). Lo que se puede además con una, según dónde aparece:

**Una pestaña** (`aparece = "pestana"`) la llena un comando, y sus filas se abren:

    telar vista correo --item 1a0d9 --json
                                       el detalle de una fila con `id` (el cuerpo de un correo): corre el comando con
                                       `--item <id>` al final, que imprime {"texto": "…"}
    telar vista correo --abrir "/correo 1a0d9" --nombre "✉ Re: el informe"
                                       un hilo nuevo con el agente y ese mensaje, para una fila

**Lo que una skill deja por día** (`aparece = "dia"`), leído de la máquina donde vive:

    telar vista plan 2026-10-06        el de ese día; «ultimo», el más reciente que hay; sin día, el de hoy
    telar vista plan 2026-10-06 --comentar < texto
                                       un comentario sobre ese día: lo atiende el `comentar` declarado, en la máquina
                                       donde vive (`en`); dice qué abrió

Si lleva pasadas (`pasadas = "pulso"`: una skill que corre varias veces al día; `"ciclo"`: el reporte de un proceso
nocturno, con lo que falta corregir en las tareas; ver telar.pasadas), cada día es una lista
que se va llenando:

    telar vista pulso --agregar < pasada.json
                                       agrega UNA pasada (JSON) a su día, validada contra su esquema;
                                       un id que ya está es un error
    telar vista pulso --agregar --desde archivo.jsonl
                                       importa las de un archivo (una por línea): todas se validan antes;
                                       las que ya están, por id, se saltan (se puede repetir)
    telar vista pulso --sin-ver        las que la persona no ha visto, la más nueva arriba, y hasta cuál vio
    telar vista pulso --visto [id]     marcar vistas hasta esa (sin id: hasta la más nueva). Solo avanza
    … --mundo trabajo                  con --sin-ver, lo que se ve con ese mundo puesto (lo suyo y lo sin
                                       clasificar); con --visto, marca vistas solo esas (sin --mundo, todo)

Con `en` y bus, se le pide a la máquina que corre la skill; si no responde, se lee la copia de aquí y se dice (ver
`telar.resultados`). Las pasadas no tienen copia: si esa máquina no responde, se dice y no se hace nada aquí.

**Pasar a la forma nueva** una configuración o el `modulo.toml` de un módulo que todavía declaran `[bloques]`, `[apps]`,
`[secciones]` o `[resultados]`, o `[pestana]`, `[app]` o `[resultado]` (telar.vistas_migrar):

    telar vista --migrar               la configuración: muestra la diferencia, sin escribir
    telar vista --migrar <módulo>      el de un módulo instalado, o la ruta de su carpeta o de un archivo
    … --seco                           solo qué haría, una línea por tabla
    … --si                             escribirlo
"""

from __future__ import annotations

import json
import shlex
import sys

from telar.ordenes import _comun
from telar.servicios import ErrorDeServicio
from telar.servicios import vistas as servicio_vistas
from telar.servicios import resultados as servicio

AYUDA = "Qué se muestra en la página y dónde aparece: las vistas que hay, y lo que muestra una."

#: las opciones propias de cada lugar; con una vista de otro, se dice
SOLO_DE = {"pestana": ("abrir", "nombre", "item"),
           "dia": ("dia", "comentar", "agregar", "desde", "sin_ver", "visto", "mundo")}


def _opciones(p, aparece: str = "") -> None:
    """Las de cada lugar (o solo las de uno, para un alias)."""
    if aparece in ("", "dia"):
        p.add_argument("dia", nargs="?", default="", help="de lo que se deja por día: AAAA-MM-DD, o «ultimo» (el más reciente que hay); "
                                                          "por defecto, hoy")
    p.add_argument("--json", action="store_true", help="en una línea")
    if aparece in ("", "pestana"):
        p.add_argument("--abrir", metavar="MENSAJE", default="", help="de una pestaña: abrir un hilo con el agente y este mensaje")
        p.add_argument("--nombre", default="", help="el nombre de ese hilo (el de la pestaña y la hora si falta)")
        p.add_argument("--item", metavar="ID", default="", help="de una pestaña: el detalle de una fila (su cuerpo)")
    if aparece in ("", "dia"):
        p.add_argument("--comentar", action="store_true", help="dejar un comentario sobre ese día (el texto, por la entrada estándar)")
        p.add_argument("--agregar", action="store_true", help="agregar una pasada (JSON, por la entrada estándar) a su día")
        p.add_argument("--desde", metavar="ARCHIVO", default="",
                       help="con --agregar: importar las de un .jsonl (una por línea; las que ya están se saltan)")
        p.add_argument("--sin-ver", action="store_true", help="las pasadas que la persona no ha visto, y hasta cuál vio")
        p.add_argument("--visto", nargs="?", const="ultimo", default=None, metavar="ID",
                       help="marcar vistas las pasadas hasta ID (sin él, hasta la más nueva)")
        p.add_argument("--mundo", default="", metavar="MUNDO",
                       help="con --sin-ver o --visto: lo de ese mundo de [mundos] y lo sin clasificar (sin él, ambos)")


def main(argv: list[str], ctx) -> int:
    from telar.vistas import LUGARES

    p = _comun.analizador("vista", AYUDA)
    p.epilog = __doc__
    p.add_argument("clave", nargs="?", default="", help="cuál; sin ella, la lista")
    p.add_argument("--aparece", choices=LUGARES, default="", metavar="LUGAR",
                   help=f"{', '.join(LUGARES[:-1])} o {LUGARES[-1]}: las de ese lugar, o cuál de dos que se llaman igual")
    _opciones(p)
    p.add_argument("--migrar", nargs="?", const="", default=None, metavar="QUÉ",
                   help="pasar a [vistas] la configuración, o el modulo.toml de un módulo (su nombre o su ruta)")
    p.add_argument("--si", action="store_true", help="con --migrar: escribirlo")
    p.add_argument("--seco", action="store_true", help="con --migrar: solo qué haría, sin la diferencia")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    if o.migrar is not None:
        if o.clave:
            return _comun.queja("--migrar lleva lo que se migra al lado: telar vista --migrar <módulo o ruta>")
        return _migrar(ctx, o)
    if o.si or o.seco:
        return _comun.queja("--si y --seco van con --migrar")
    if not o.clave:
        return _lista(ctx, o)
    aparece = o.aparece
    if not aparece:
        hay = ["hilos"] if o.clave.startswith("agente:") else servicio_vistas.lugares(ctx.config, o.clave)
        if not hay:
            return _comun.queja(f"no hay una vista «{o.clave}»: telar vista las lista")
        if len(hay) > 1:
            return _comun.queja(f"hay {len(hay)} vistas «{o.clave}» ({', '.join(hay)}): di cuál, telar vista {o.clave} "
                                f"--aparece {hay[0]}")
        aparece = hay[0]
    for lugar, campos in SOLO_DE.items():
        sobra = next((c for c in campos if lugar != aparece and getattr(o, c) not in ("", False, None)), "")
        if sobra:
            return _comun.queja(f"«{o.clave}» aparece en {aparece}: {'un día' if sobra == 'dia' else '--' + sobra.replace('_', '-')}"
                                f" es de una con aparece = \"{lugar}\"")
    return _mostrar(ctx, o, aparece)


def como_antes(orden: str, aparece: str, argv: list[str], ctx, doc: str) -> int:
    """Lo que hacía una de las órdenes que `telar vista` reemplaza (`bloque`, `app`, `seccion`, `resultado`): avisa qué
    orden la reemplaza, en una línea por stderr, y entrega el mismo JSON de siempre."""
    p = _comun.analizador(orden, f"Alias de telar vista (lo que aparece en «{aparece}»).")
    p.epilog = doc
    p.add_argument("clave", nargs="?", default="", help="cuál; sin ella, la lista")
    _opciones(p, aparece)
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    cual = [] if o.clave and servicio_vistas.lugares(ctx.config, o.clave) in ([aparece], []) else ["--aparece", aparece]
    corto = [x if len(x) <= 40 else "…" for x in argv]
    _comun.alias(f"telar {orden}", " ".join(["telar vista", *(x if x == "…" else shlex.quote(x) for x in corto + cual)]))
    if o.clave or (aparece == "dia" and (o.agregar or o.desde or o.sin_ver or o.visto is not None or o.comentar or o.mundo)):
        return _mostrar(ctx, o, aparece)
    if o.json and aparece == "apps":
        from telar.servicios import paginas

        return _comun.escribir_json(paginas.apps(ctx).model_dump(mode="json"))
    if o.json and aparece == "dia":
        return _comun.escribir_json({"resultados": [{"clave": r.clave, "nombre": r.nombre or r.clave, "en": r.en, "carpeta": r.carpeta}
                                                    for r in ctx.config.resultados]})
    return _escribir_lista(servicio_vistas.todas(ctx, aparece).vistas)


def _lista(ctx, o) -> int:
    for campos in SOLO_DE.values():
        sobra = next((c for c in campos if getattr(o, c) not in ("", False, None)), "")
        if sobra:
            return _comun.queja(f"¿de qué vista? telar vista <clave> --{sobra.replace('_', '-')}")
    v = servicio_vistas.todas(ctx, o.aparece)
    return _comun.escribir_json(v.model_dump(mode="json")) if o.json else _escribir_lista(v.vistas)


def _escribir_lista(vistas) -> int:
    if not vistas:
        print(_comun.tenue("no hay vistas: se declaran en la configuración, [vistas.<clave>]"))
    for v in vistas:
        detalle = [v.fuente, ", ".join(v.hilos), f"en {v.en}" if v.en else "", f"módulo {v.modulo}" if v.modulo else "", v.descripcion]
        print(f"{v.clave:<16} {v.aparece:<8} {v.nombre}  " + _comun.tenue(" · ".join(x for x in detalle if x)))
    return 0


def _mostrar(ctx, o, aparece: str) -> int:
    """Lo que muestra una vista, o lo que se pidió hacer con ella."""
    if aparece == "dia":
        return _dia(ctx, o)
    try:
        return (_pestana(ctx, o) if aparece == "pestana" else _franja(ctx, o) if aparece == "decisiones"
                else _pagina(ctx, o, aparece))
    except ErrorDeServicio as e:
        return _comun.queja(str(e))


# ── una pestaña, una app, un grupo de hilos ────────────────────────────────────────

def _pestana(ctx, o) -> int:
    from telar.servicios import bloques

    if o.abrir:
        r = bloques.abrir(ctx, o.clave, o.abrir, o.nombre)
        if o.json:
            return _comun.escribir_json(r.model_dump(mode="json"))
        print(f"{r.hilo} · {r.mensaje}")
        return 0
    if o.item:
        d = bloques.item(ctx, o.clave, o.item)
        if o.json:
            return _comun.escribir_json(d.model_dump(mode="json"))
        print(d.texto)
        return 0
    pagina = bloques.pagina(ctx, o.clave)
    if o.json:
        return _comun.escribir_json(pagina.model_dump(mode="json", exclude_unset=True))
    for bl in pagina.bloques:
        for x in bl.get("items", []):
            print(f"{x.get('marca', '·'):2} {x.get('fecha', '')[11:16]}  {x.get('texto', '')}  {x.get('titulo', '')}")
    return 0


def _franja(ctx, o) -> int:
    """Una línea de la pestaña «decisiones»: cuántas y qué."""
    from telar.servicios import decisiones

    d = decisiones.franja(ctx, next(x for x in ctx.config.franjas if x.clave == o.clave))
    if o.json:
        return _comun.escribir_json(d.model_dump(mode="json"))
    print(f"{d.cuantas} por mirar" + (f" · {d.texto}" if d.texto else "") + _comun.tenue(f"  → {d.pestana or 'sin pestaña'}"))
    return 0


def _pagina(ctx, o, aparece: str) -> int:
    from telar.servicios import paginas

    datos = (paginas.app if aparece == "apps" else paginas.seccion)(ctx, o.clave).model_dump(mode="json", exclude_unset=True)
    if o.json:
        return _comun.escribir_json(datos)
    print(datos.get("titulo") or next((x.nombre for x in ctx.config.secciones if x.clave == o.clave), o.clave))
    for b in datos.get("bloques", []):
        if b.get("titulo"):
            print(f"\n{b['titulo'].upper()}")
        if b.get("texto"):
            print(b["texto"])
        if b.get("lienzo"):
            print(_comun.tenue(f"  [lienzo] {b['lienzo']['archivo']}"))
        if b.get("marco"):
            print(_comun.tenue(f"  [marco] {b['marco']['url']}"))
        for x in b.get("items", []):
            print(f"  · {x.get('titulo', '')}  " + _comun.tenue((x.get("fecha") or "")[:16]))
    return 0


# ── lo que una skill deja por día ──────────────────────────────────────────────────

def _dia(ctx, o) -> int:
    if o.agregar or o.desde or o.sin_ver or o.visto is not None:
        if not o.clave:
            return _comun.queja("¿de qué vista? telar vista pulso --agregar < pasada.json")
        if o.dia:
            return _comun.queja("las pasadas no llevan día: el de cada una es el de su id")
        if o.desde and not o.agregar:
            return _comun.queja("--desde va con --agregar: telar vista pulso --agregar --desde archivo.jsonl")
        if sum((o.agregar, o.sin_ver, o.visto is not None)) > 1:
            return _comun.queja("una cosa a la vez: --agregar, --sin-ver o --visto")
        if o.mundo and o.agregar:
            return _comun.queja("--mundo va con --sin-ver o --visto: el de cada cosa lo dice la pasada")
        if o.agregar:
            return _agregar(ctx, o)
        if o.sin_ver:
            return _sin_ver(ctx, o)
        return _visto(ctx, o)
    if o.mundo:
        return _comun.queja("--mundo va con --sin-ver o --visto")
    if o.comentar:
        if not o.clave:
            return _comun.queja("¿sobre qué vista? telar vista plan [día] --comentar < texto")
        from datetime import date

        c = servicio.comentar(ctx, o.clave, o.dia or date.today().isoformat(), sys.stdin.read())
        if o.json:
            _comun.escribir_json(c.model_dump(mode="json", exclude_unset=True))
            return 0 if c.ok else 1
        if not c.ok:
            return _comun.queja(c.error or "no salió", 1)
        print(f"se abrió «{c.abrio}»" if c.abrio else "listo")
        return 0
    r = servicio.leer(ctx, o.clave, o.dia).model_dump(mode="json", exclude_unset=True)
    if o.json:
        return _comun.escribir_json(r)
    if not r.get("ok"):
        return _comun.queja(r.get("error", "no salió"))
    if r.get("aviso"):
        print(_comun.tenue(r["aviso"]))
    if r["contenido"] is None:
        print(_comun.tenue(f"no hay {r['nombre']} del {r['dia']}"))
    elif r["formato"] == "md":
        print(r["contenido"])
    else:
        print(json.dumps(r["contenido"], ensure_ascii=False, indent=1))
    return 0


def _agregar(ctx, o) -> int:
    from pathlib import Path

    from telar import pasadas

    if o.desde:
        try:
            texto = Path(o.desde).expanduser().read_text(encoding="utf-8")
        except OSError as e:
            return _comun.queja(f"no pude leer {o.desde}: {e.strerror or e}")
        lista, nombres, rotas = pasadas.leer_jsonl(texto)
        if rotas:
            if o.json:
                _comun.escribir_json({"ok": False, "error": rotas[0], "errores": rotas})
                return 1
            for r in rotas:
                print(r, file=sys.stderr)
            return _comun.queja(f"{o.desde}: {len(rotas)} {'línea' if len(rotas) == 1 else 'líneas'} sin JSON; no importé nada")
        if not lista:
            return _comun.queja(f"{o.desde} no trae ninguna pasada")
        a = servicio.agregar(ctx, o.clave, lista, saltar_repetidas=True, nombres=nombres)
    else:
        try:
            pasada = json.loads(sys.stdin.read())
        except ValueError as e:
            return _comun.queja(f"la entrada no es JSON: {e}")
        a = servicio.agregar(ctx, o.clave, [pasada])
    if o.json:
        _comun.escribir_json(a.model_dump(mode="json", exclude_unset=True))
        return 0 if a.ok else 1
    if not a.ok:
        if len(a.errores) > 1:
            for e in a.errores:
                print(e, file=sys.stderr)
            return _comun.queja(f"{len(a.errores)} problemas: no entró ninguna", 1)
        return _comun.queja(a.error or "no salió", 1)
    donde = "" if a.desde in ("", "aquí") else f" en {a.desde}"
    for aviso in a.avisos:
        print(_comun.tenue(aviso), file=sys.stderr)
    if not o.desde:
        dia = next(iter(a.en_el_dia), "")
        print(f"agregada {a.agregadas[0]}{donde} · {a.en_el_dia.get(dia, 0)} el {dia}")
        return 0
    partes = [f"{len(a.agregadas)} {'agregada' if len(a.agregadas) == 1 else 'agregadas'}"]
    if a.ya_estaban:
        partes.append(f"{len(a.ya_estaban)} ya {'estaba' if len(a.ya_estaban) == 1 else 'estaban'}")
    print(" · ".join(partes) + donde)
    if a.distintas:
        print(_comun.tenue(f"con otro contenido aquí, no se reescribieron: {', '.join(a.distintas)}"))
    return 0


def _cuantos(p: dict, que: str) -> int:
    """Cuántos hallazgos o casillas trae la validación de las tareas de una pasada de un ciclo."""
    v = p.get("validacion_tareas")
    return len(v[que]) if isinstance(v, dict) and isinstance(v.get(que), list) else 0


def _resumen(p: dict) -> str:
    """Una pasada en una línea: lo que cambió, como la de la página («3 nuevas · 2 avanzadas · 1 borrador»); sin cambios,
    lo que llegó de cada fuente. Lo que falló, al final."""
    t = p.get("tareas") if isinstance(p.get("tareas"), dict) else {}
    partes = []
    por_decidir = sum(1 for d in p.get("decisiones") or [] if isinstance(d, dict) and d.get("espera"))
    if por_decidir:
        partes.append(f"{por_decidir} por decidir")
    for n, una, varias in ((len(p.get("decisiones") or []) - por_decidir, "decisión que ya no espera", "decisiones que ya no esperan"), (len(t.get("nuevas") or []), "nueva", "nuevas"), (len(t.get("avanzadas") or []), "avanzada", "avanzadas"),
                           (len(t.get("cerradas") or []), "cerrada", "cerradas"), (len(p.get("borradores") or []), "borrador", "borradores"),
                           (len(p.get("hechos") or []), "hecha", "hechas"),
                           (_cuantos(p, "hallazgos"), "hallazgo", "hallazgos"), (_cuantos(p, "casillas"), "casilla sin tarea", "casillas sin tarea")):
        if n:
            partes.append(f"{n} {una if n == 1 else varias}")
    fuentes = [f for f in p.get("fuentes") or [] if isinstance(f, dict)]
    if not partes:
        partes = ["sin cambios"] + [f"{f.get('fuente', '')} {f.get('llegaron', 0)}" for f in fuentes if f.get("fuente")]
    if p.get("modo") == "suelto":
        # una cosa suelta (telar hecho): quién y qué
        return f"{p.get('quien', '')}: " + " · ".join(str(x.get("linea", "")) for x in p.get("hechos") or [] if isinstance(x, dict))
    fallas = [f.get("fuente", "") for f in fuentes if f.get("error")]
    if fallas:
        partes.append(f"falló {', '.join(fallas)}")
    return " · ".join(partes)


def _sin_ver(ctx, o) -> int:
    from telar import pasadas

    r = servicio.sin_ver(ctx, o.clave)
    if r.ok and o.mundo:
        # lo que se ve con ese mundo puesto: las que tienen algo sin ver de él o sin clasificar, con solo lo que se ve
        if o.mundo not in r.por_mundo:
            return _comun.queja(f"no hay un mundo «{o.mundo}»" + (f" ({', '.join(r.por_mundo)})" if r.por_mundo else
                                                                  ": esta configuración no declara [mundos]"))
        visibles = [pasadas.para_mundo(p, o.mundo) for p in r.pasadas if {o.mundo, ""} & set(p.get("sin_ver_en") or [""])]
        r = r.model_copy(update={"pasadas": visibles, "total": len(visibles), "con_cambios": r.por_mundo[o.mundo],
                                 "visto": max(r.visto, r.vistos.get(o.mundo, {}), key=lambda v: v.get("id", ""))})
    if o.json:
        _comun.escribir_json(r.model_dump(mode="json", exclude_unset=True))
        return 0 if r.ok else 1
    if not r.ok:
        return _comun.queja(r.error or "no salió")
    visto = r.visto.get("id", "")
    por_mundo = "" if o.mundo or not r.por_mundo else f" ({', '.join(f'{k} {n}' for k, n in r.por_mundo.items())})"
    print(_comun.tenue(f"{r.nombre}{' · ' + o.mundo if o.mundo else ''} · {'visto hasta ' + visto if visto else 'nada visto todavía'} · "
                       f"{r.total} sin ver, {r.con_cambios} con cambios{por_mundo}" + (f" · de {r.desde}" if r.desde not in ("", "aquí") else "")))
    for p in r.pasadas:
        marcas = " ".join(x for x in ("seco" if p.get("seco") else "", "pedida" if p.get("pedida") else "",
                                      "noche" if p.get("modo") == "noche" else "") if x)
        # en qué mundos tiene algo sin ver, si hay mundos y no se pidió uno
        en = [k or "sin clasificar" for k in p.get("sin_ver_en") or []] if r.por_mundo and not o.mundo else []
        cola = "  ".join(x for x in (marcas, f"sin ver en {', '.join(en)}" if en else "") if x)
        print(f"{p.get('id', '')}  {_resumen(p) if r.esquema in pasadas.CON_PARTES else ''}" + (_comun.tenue(f"  {cola}") if cola else ""))
        for d in p.get("decisiones") or []:
            if isinstance(d, dict):
                print(_comun.tenue(f"  {d.get('id', '')}" + (f"  {d['titulo']}" if d.get("titulo") else "")))
        if pasadas.por_partes(p):
            continue
        for t in [p.get("resumen") or ""] + [f"{k}: {v}" for k, v in (p.get("resumenes") or {}).items()]:
            if t:
                print(_comun.tenue(f"  {t}"))
    if r.total > len(r.pasadas):
        print(_comun.tenue(f"y {r.total - len(r.pasadas)} más"))
    return 0


def _visto(ctx, o) -> int:
    v = servicio.marcar_visto(ctx, o.clave, o.visto, o.mundo)
    if o.json:
        _comun.escribir_json(v.model_dump(mode="json", exclude_unset=True))
        return 0 if v.ok else 1
    if not v.ok:
        return _comun.queja(v.error or "no salió")
    hasta = max(v.visto.get("id", ""), v.vistos.get(o.mundo, {}).get("id", "")) if o.mundo else v.visto.get("id", "")
    en = f" en {o.mundo}" if o.mundo else ""
    if v.dice:
        print(v.dice)
    elif v.movio:
        print(f"visto hasta {hasta}{en}")
    else:
        print(f"ya estaba visto hasta {hasta}{en}")
    return 0


# ── pasar a la forma nueva ─────────────────────────────────────────────────────────

def _migrar(ctx, o) -> int:
    """`--migrar`: la diferencia; con `--si`, escribirla; con `--seco`, solo qué haría."""
    from telar import vistas_migrar

    try:
        m = vistas_migrar.preparar(ctx.config, o.migrar)
        respaldo = vistas_migrar.escribir(m) if o.si and not o.seco and m.cambia else None
    except vistas_migrar.ErrorDeMigrar as e:
        if o.json:
            _comun.escribir_json({"ok": False, "error": str(e)})
            return 1
        return _comun.queja(str(e), 1)
    escrito = o.si and not o.seco and m.cambia
    if o.json:
        _comun.escribir_json({"ok": True, "archivo": str(m.archivo), "cambios": [{"antes": a, "ahora": b} for a, b in m.cambios],
                              "a_mano": m.a_mano, "avisos": m.avisos, "diferencia": m.diferencia(), "escrito": escrito,
                              "respaldo": str(respaldo or "")})
        return 1 if m.a_mano else 0
    print(_comun.tenue(str(m.archivo)))
    for a, b in m.cambios:
        print(f"  {a} → {b}")
    if not m.cambios and not m.a_mano:
        print("  ya está en la forma nueva: no hay nada que migrar")
    if m.cambia and not o.seco:
        print("\n" + m.diferencia().rstrip("\n") + "\n")
    for x in m.avisos:
        print(_comun.amarillo(f"  ! {x}"))
    for x in m.a_mano:
        print(_comun.rojo(f"  ✗ {x}"))
    if escrito:
        print(_comun.verde("  ✓ escrito") + (_comun.tenue(f" (como estaba, en {respaldo})") if respaldo else ""))
    elif m.cambia:
        print(_comun.tenue("  no escribí nada: --si lo escribe"))
    return 1 if m.a_mano else 0
