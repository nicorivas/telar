"""`telar reunion` — preparar una reunión, o hacer su minuta. **Alias** de `telar mensaje reunion:"<título>"`: deduce el
proyecto igual, entrega lo mismo de siempre y avisa por stderr con la orden que corresponde a esta reunión. Lo hace
telar.servicios.reuniones, que es también lo de `POST /reunion`.

    telar reunion "Coordinación interna AURORA" 12:00
    telar reunion "Comité" 15:30 --enlace https://meet.google.com/…
    telar reunion "Comité" 15:30 --donde     solo dice qué haría, sin abrir nada

La lleva al hilo del proyecto del que es, si está claro o se eligió antes para esa serie («AURORA» encuentra la carpeta de
Aurora), con lo que diga `[agente] reunion`; de fábrica, la skill de flow:

    /preparar-reunion {titulo} (hoy {hora}) · proyecto: {proyecto}

Si no está claro, se le encarga al agente que recibe lo sin proyecto (`[agentes] sin_proyecto`) o, si no hay (o con
`--hilo-nuevo`), se abre un tab «◷ HH:MM título». Si ese tab ya existe, se va a él en vez de abrir otro.

Qué se le dice depende del evento. Si ya empezó, es su minuta (`[agente] minuta`, de
fábrica `/minuta`) en un tab «✎ HH:MM …»; si no, la preparación. Y una regla
`[agenda.<clave>]` cuyo `si` calce con el título cambia cualquiera de los dos: una clase,
un taller, lo que tenga su propia skill. `--antes` y `--despues` fuerzan el momento.
"""

from __future__ import annotations

import shlex

from telar.ordenes import _comun

AYUDA = "Alias de telar mensaje reunion:\"<título>\" --hora HH:MM --modo pedido (preparar una reunión)."


def main(argv: list[str], ctx) -> int:
    from telar.servicios import ErrorDeServicio
    from telar.servicios import reuniones as servicio

    p = _comun.analizador("reunion", AYUDA)
    p.epilog = __doc__
    p.add_argument("titulo", help="el título de la reunión, como está en el calendario")
    p.add_argument("hora", help="HH:MM")
    p.add_argument("--fecha", default="", help="AAAA-MM-DD, si no es hoy")
    p.add_argument("--enlace", default="", help="la videollamada, para el mensaje")
    p.add_argument("--donde", action="store_true", help="decir qué haría, sin abrir nada")
    momento = p.add_mutually_exclusive_group()
    momento.add_argument("--antes", action="store_true", help="prepararla aunque ya haya empezado")
    momento.add_argument("--despues", action="store_true", help="su minuta aunque no haya empezado")
    p.add_argument("--evento", default="", help="el id del evento en el calendario: va en el mensaje, para que el "
                   "agente le deje su nota (`telar evento nota`)")
    p.add_argument("--asistentes", default="", help="los invitados, separados por comas («Nombre <correo>»): "
                   "ayudan a saber de qué proyecto es")
    p.add_argument("--proyecto", default="", help="a quién va: la ruta de un proyecto, «gestion» (el agente de lo "
                   "sin proyecto) o «nuevo:Nombre». Se recuerda para la serie")
    p.add_argument("--preguntar", action="store_true", help="si no se puede deducir el proyecto, no hacer nada y "
                   "devolver los candidatos (para que el dashboard pregunte)")
    p.add_argument("--hilo-nuevo", dest="hilo_nuevo", action="store_true",
                   help="abrir un hilo propio aunque haya un agente que reciba lo sin proyecto")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    _comun.alias("telar reunion", _lo_nuevo(o))
    try:
        r = servicio.preparar(ctx, o.titulo, o.hora, fecha=o.fecha, enlace=o.enlace, evento=o.evento,
                              asistentes=[x.strip() for x in o.asistentes.split(",") if x.strip()], proyecto=o.proyecto,
                              preguntar=o.preguntar, donde=o.donde, hilo_nuevo=o.hilo_nuevo,
                              momento="antes" if o.antes else "despues" if o.despues else "")
    except ErrorDeServicio as e:
        return _comun.queja(str(e))
    if o.json:
        return _comun.escribir_json(r)
    if r["hecho"] == "preguntar":
        print("no está claro de qué proyecto es: " + (", ".join(c["ruta"] for c in r["candidatos"]) or "ninguno se le parece"))
        return 0
    print(f"{r['hilo']} · {r['hecho']}")
    print(_comun.tenue(f"  {r['mensaje']}"))
    if r["proyecto"]:
        print(_comun.tenue(f"  proyecto: {r['proyecto']}"))
    return 0


def _lo_nuevo(o) -> str:
    """El mismo pedido, como se escribe hoy."""
    from telar.direcciones import direccion_de

    proyecto = o.proyecto.strip()
    if proyecto == "gestion" or proyecto.startswith("nuevo:"):
        return 'telar mensaje <agente> "/preparar-reunion …" --modo encargo'
    partes = ["telar", "mensaje", f"reunion:{o.titulo.strip()}", "--hora", o.hora.strip(),
              *(["--fecha", o.fecha] if o.fecha else []), *(["--asistentes", o.asistentes] if o.asistentes else []),
              *(["--sobre", direccion_de("proyecto", proyecto)] if proyecto else [])]
    cola = ["--donde"] if o.donde or o.preguntar else ["--nuevo"] if o.hilo_nuevo else ["--modo", "pedido"]
    return shlex.join([*partes, *cola])
