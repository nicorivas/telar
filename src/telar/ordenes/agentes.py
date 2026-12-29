"""`telar agentes` — los agentes residentes y lo que declara cada uno en su `agente.toml`.

    telar agentes              uno por línea: nombre, carpeta, modelo, para qué es
    telar agentes faro         uno entero: lo que declara, lo que todavía no se usa y lo que no se pudo leer
    telar agentes --json       el contrato (docs/contratos.md)
    telar agentes nuevo "Faro" [--para "…"] [--icono ☼]   uno nuevo: su carpeta, y [agentes] carpeta si faltaba
    telar agentes eliminar faro [--si]   sacarlo: archiva sus hilos (con su conversación) y su carpeta pasa a
                                         <agentes>/_eliminados/ (no se borra nada)
    telar agentes eliminados             los que se pueden traer de vuelta
    telar agentes restaurar faro         traerlo de vuelta: su carpeta y lo que esta máquina tenía de él
    telar agentes argumentos <hilo> [--carpeta C]   con qué argumentos corre su agente en esta máquina, si es el de
                                         un residente (lo pregunta otra máquina antes de abrirlo aquí)
    telar agentes liberar [--en X]       cerrar sesiones ociosas hasta caber bajo [agente] max_vivos

Nuevo crea al agente donde viven los agentes (`[agentes] en`; en otra máquina, pidiéndoselo por el bus: si no
responde, no crea nada) y commitea y sube su carpeta, para que llegue a las otras copias del repositorio.

Eliminar y restaurar commitean y suben el movimiento de su carpeta (solo esas rutas), y dejan una marca que viaja
en la foto de esta máquina: las otras no lo muestran (o vuelven a mostrarlo) aunque su copia del repositorio
todavía no traiga el movimiento. Restaurar uno que se eliminó en otra máquina se le pide a ella, por el bus.

Un residente es una carpeta de `[agentes] carpeta` con su `CLAUDE.md`; su definición, si la tiene, es un
`agente.toml` al lado (telar.agentes, docs/propuestas/agente-como-definicion.md). Sin él vale lo de
siempre: el nombre del README, el modelo de la configuración, residente. `telar agente` (sin la s) es otra
cosa: el motor que corre en un hilo, sus ganchos y sus conversaciones.
"""

from __future__ import annotations

from pathlib import Path

from telar import agentes as mod_agentes
from telar import bus as mod_bus
from telar import encargos
from telar.ordenes import _comun

AYUDA = "Los agentes residentes y lo que declara cada uno en su agente.toml."


def main(argv: list[str], ctx) -> int:
    if argv and argv[0] == "nuevo":
        return _nuevo(argv[1:], ctx)
    if argv and argv[0] in ("eliminar", "restaurar", "eliminados"):
        return _eliminar(argv[0], argv[1:], ctx)
    if argv and argv[0] == "liberar":
        return _liberar(argv[1:], ctx)
    if argv and argv[0] == "argumentos":
        return _argumentos(argv[1:], ctx)
    p = _comun.analizador("agentes", AYUDA)
    p.epilog = __doc__
    p.add_argument("agente", nargs="?", default="", help="uno solo: su carpeta o su nombre")
    p.add_argument("--json", action="store_true", help="los datos, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    from telar import estado as mod_estado

    try:
        vinculos = mod_estado.abrir(ctx.config).vinculos()
    except Exception:  # noqa: BLE001 - sin estado salen igual, solo sin los hilos vinculados
        vinculos = {}
    todos = mod_agentes.descubrir(ctx.config, vinculos)
    if o.agente:
        uno = next((a for a in todos if o.agente in (a.clave, a.nombre)), None)
        if uno is None:
            hay = ", ".join(a.clave for a in todos) or "ninguno: [agentes] carpeta en la configuración"
            return _comun.queja(f"no hay un agente «{o.agente}» (hay: {hay})")
        if o.json:
            return _comun.escribir_json(mod_agentes.como_json(uno))
        _uno(uno)
        return 0
    if o.json:
        return _comun.escribir_json({"agentes": [mod_agentes.como_json(a) for a in todos]})
    if not todos:
        print(_comun.tenue("no hay agentes residentes: telar agentes nuevo \"Nombre\" arma uno"))
        return 0
    ancho = max(len(a.nombre) for a in todos)
    for a in todos:
        marcas = [a.modelo] if a.modelo else []
        if not a.residente:
            marcas.append("no residente")
        if a.problemas:
            marcas.append(_comun.plural(len(a.problemas), "problema"))
        print(f"{a.nombre:<{ancho}}  " + _comun.tenue(f"{a.clave}/" + (f"  {' · '.join(marcas)}" if marcas else "")))
        if a.para:
            print(f"    {a.para}")
    return 0


def _argumentos(argv: list[str], ctx) -> int:
    """`telar agentes argumentos <hilo>`: lo que su agente lleva en la línea de comando aquí, si es el de un residente."""
    import shlex

    from telar import agente as mod_agente
    from telar.agente import ErrorDeAgente, lanzar

    p = _comun.analizador("agentes argumentos", "Con qué argumentos corre aquí el agente de un hilo, si es residente.")
    p.add_argument("hilo")
    p.add_argument("--carpeta", default="", help="la carpeta del hilo, si tiene (por defecto, se lo busca por su nombre)")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    residente = lanzar.residente_de(ctx.config, o.hilo, Path(o.carpeta).expanduser() if o.carpeta else None)
    try:
        motor = mod_agente.obtener(ctx.config.agente.nombre, ctx.config) if ctx.config.agente.nombre else None
    except ErrorDeAgente as e:
        return _comun.queja(str(e))
    argumentos = mod_agentes.argumentos_de(residente, motor) if residente is not None else []
    if o.json:
        return _comun.escribir_json({"hilo": o.hilo, "agente": residente.clave if residente else "", "argumentos": argumentos})
    if residente is None:
        print(_comun.tenue(f"«{o.hilo}» no es el hilo de un agente residente"))
    else:
        print(shlex.join(argumentos) or _comun.tenue("ninguno"))
    return 0


def _liberar(argv: list[str], ctx) -> int:
    p = _comun.analizador("agentes liberar", "Cerrar sesiones ociosas hasta caber bajo [agente] max_vivos.")
    p.add_argument("--en", default=None, metavar="REMOTO", help="en esa máquina de [remotos]; «aqui» para esta")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea")
    o, codigo = _comun.parsear(p, argv)
    return codigo if o is None else liberar(ctx, en=o.en, json=o.json)


def _en(ctx, en: str | None, agente: str = "") -> str:
    """La máquina donde se hace: la que se dijo, o la del agente (`[agentes.<carpeta>] en`, `[agentes] en`). "" si es
    aquí, también si la que se nombra es esta: lo que otra máquina pide no rebota."""
    if en is None:
        propio = next((a for a in mod_agentes.descubrir(ctx.config) if agente and agente in (a.clave, a.nombre)), None)
        en = (propio.en if propio and propio.en else "") or ctx.config.agentes_en
    return "" if en in ("", "aqui") or en == mod_bus.maquina(ctx.config) else en


def liberar(ctx, *, en: str | None = None, json: bool = False) -> int:
    """`telar agentes liberar`: cerrar sesiones ociosas hasta caber bajo `[agente] max_vivos`, donde viven los agentes."""
    if alla := _en(ctx, en):
        from telar.ordenes.periodicos import en_otra

        return en_otra(ctx, alla, "agentes", ["liberar", *(["--json"] if json else [])])
    cerrados = encargos.liberar(ctx.config, 0)
    if json:
        return _comun.escribir_json({"cerrados": cerrados})
    print(f"cerré {', '.join(cerrados)}" if cerrados else "nada que cerrar: caben bajo el tope (o no hay tope)")
    return 0


def sin_el_bus(ctx, quien: str, texto: str, *, en: str | None = None, json: bool = False) -> int:
    """Un encargo a un agente sin pasar por el bus de esta máquina: aquí, o por ssh en la del agente, con la misma orden
    (`telar mensaje … --modo encargo`), que allá usa su bus si contesta. Es lo que hace `telar mensaje` cuando el bus no
    lo recibió."""
    if alla := _en(ctx, en, quien):
        from telar.ordenes.mensaje import remitente
        from telar.ordenes.periodicos import en_otra

        return en_otra(ctx, alla, "mensaje", [quien, texto, "--modo", "encargo", "--de", remitente(ctx),
                                              *(["--json"] if json else [])], aqui=False)
    todos = mod_agentes.descubrir(ctx.config)
    agente = next((a for a in todos if quien in (a.clave, a.nombre)), None)
    if agente is None:
        hay = ", ".join(a.clave for a in todos) or "ninguno: [agentes] carpeta en la configuración"
        return _comun.queja(f"no hay un agente «{quien}» (hay: {hay})")
    try:
        r = encargos.encargar(ctx, agente, texto)
    except encargos.ErrorDeEncargo as e:
        return _comun.queja(str(e))
    if json:
        return _comun.escribir_json(r)
    print(f"{agente.nombre}: {r['estado']} · {r.get('direccion', '')}"
          + (f" · cerré {', '.join(r['cerrados'])}" if r.get("cerrados") else ""))
    return 0


def _uno(a) -> None:
    print(_comun.fuerte(a.nombre) + _comun.tenue(f"  agente:{a.clave}  {a.carpeta}"))
    print(f"  definición   {a.definicion or _comun.tenue('sin agente.toml: lo de siempre')}")
    if a.nombre != a.nombre_de_antes:
        print(f"  nombre       {a.nombre} " + _comun.tenue(f"(sin agente.toml sería «{a.nombre_de_antes}»)"))
    print(f"  para         {a.para or _comun.tenue('—')}")
    print(f"  modelo       {a.modelo or _comun.tenue('el de la configuración')}")
    print(f"  residente    {'sí' if a.residente else 'no: lo que le llega espera en su casilla'}")
    print(f"  hilos        {', '.join(a.hilos)}")
    if a.contexto:
        print(f"  contexto     {', '.join(a.contexto)} " + _comun.tenue("(de estos módulos, su texto entero al arrancar)"))
    if a.en:
        print(f"  vive en      {a.en}")
    if a.argumentos:
        print(f"  argumentos   {' '.join(a.argumentos)} " + _comun.tenue("([agentes.<carpeta>] de esta máquina)"))
    for clave, valor in a.sin_uso.items():
        print(f"  {clave:<12} {valor} " + _comun.tenue("(declarado, sin uso todavía)"))
    for problema in a.problemas:
        print(f"  ! {problema}")


def _nuevo(argv: list[str], ctx) -> int:
    from telar.servicios import ErrorDeServicio
    from telar.servicios import agentes as servicio

    p = _comun.analizador("agentes nuevo", "Un agente residente nuevo: su carpeta y [agentes] carpeta si faltaba.")
    p.add_argument("nombre")
    p.add_argument("--para", default="", help="para qué encargarle algo, en una o dos frases")
    p.add_argument("--icono", default="", help="uno o dos caracteres para la lista")
    p.add_argument("--json", action="store_true")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    # donde viven los agentes: aquí, o en la máquina de `[agentes] en`, por el bus
    try:
        r = servicio.nuevo(ctx, o.nombre, para=o.para, icono=o.icono)
    except ErrorDeServicio as e:
        return _comun.queja(str(e))
    if o.json:
        return _comun.escribir_json(r)
    print(f"agente {r['nombre']} en {r['carpeta']}" + (f" (en {r['maquina']}, donde viven los agentes)" if r.get("maquina") else ""))
    if r.get("configurado"):
        print(_comun.tenue(f"    [agentes] carpeta quedó en la configuración"))
    _decir_commit(r.get("commit"), "su carpeta")
    print(_comun.tenue(f"    escribe en su CLAUDE.md qué hace; encárgale algo: telar mensaje {r['clave']} \"…\" --modo encargo"))
    return 0


def _decir_commit(c: dict | None, que: str = "el movimiento") -> None:
    """Cómo quedó en git (`que`: el movimiento, su carpeta), en una línea tenue."""
    if not c:
        return
    if c["estado"] == "subido" or c.get("subido"):
        print(_comun.tenue(f"    {que} quedó commiteado y subido ({c['commit']}): las otras máquinas lo traen al sincronizar"))
    elif c["estado"] == "commiteado":
        print(_comun.tenue(f"    {que} quedó commiteado ({c['commit']}) pero no subió: {c['detalle']}"))
    elif c["estado"] not in ("sin-repositorio", "nada"):
        print(_comun.tenue(f"    {que} no se commiteó: {c['detalle'] or c['estado']}"))


def _eliminar(verbo: str, argv: list[str], ctx) -> int:
    """Eliminar a un agente (sus hilos al archivo, su carpeta a `_eliminados`), listar los eliminados o traer uno."""
    import io
    import sys
    from contextlib import redirect_stdout

    from telar.config import ruta_config
    from telar.ordenes import hilo as orden_hilo

    p = _comun.analizador(f"agentes {verbo}", "Eliminar a un agente, ver los eliminados o traer uno de vuelta.")
    if verbo != "eliminados":
        p.add_argument("agente", help="su carpeta o su nombre")
    p.add_argument("--si", action="store_true", help="sin preguntar")
    p.add_argument("--json", action="store_true")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    ruta = ctx.config.origen or ruta_config()
    if verbo == "eliminados":
        lista = mod_agentes.eliminados(ctx.config)
        if o.json:
            return _comun.escribir_json({"eliminados": lista})
        for x in lista:
            print(f"{x['nombre']}  " + _comun.tenue(x["carpeta"] or f"en {x['maquina']} (el movimiento todavía no llega aquí)"))
        if not lista:
            print(_comun.tenue("ninguno"))
        return 0
    if verbo == "restaurar":
        # aquí, o en la máquina que lo eliminó si el movimiento todavía no llega a esta (por el bus)
        from telar.servicios import ErrorDeServicio
        from telar.servicios import agentes as servicio

        try:
            r = servicio.restaurar(ctx, o.agente)
        except ErrorDeServicio as e:
            return _comun.queja(str(e))
        if o.json:
            return _comun.escribir_json(r)
        print(f"de vuelta: {r['nombre']} en {r['carpeta']}")
        _decir_commit(r.get("commit"))
        print(_comun.tenue("    sus hilos siguen en el archivo: retómalos desde ahí"))
        return 0

    a = mod_agentes.buscar(ctx.config, o.agente)
    if a is None:
        return _comun.queja(f"no hay un agente «{o.agente}»")
    if not o.si and not o.json:
        if not sys.stdin.isatty():
            return _comun.queja(f"eliminar a {a.nombre} archiva sus hilos y aparta su carpeta: confírmalo con --si")
        respuesta = input(f"¿Eliminar a {a.nombre}? Sus hilos van al archivo y su carpeta a {mod_agentes.ELIMINADOS}/ [s/N] ")
        if respuesta.strip().lower() not in ("s", "si", "sí", "y", "yes"):
            print("no se tocó nada")
            return 1
    # sus hilos (el suyo, los que declara y los de sus tareas, «Agente › …»), al archivo con su conversación: se cierran donde
    # vivan (en otra máquina, por el bus) y se pueden retomar
    from telar import hijos

    tel = _comun.tejer(ctx, con_ficha=False)
    suyos = [h for h in tel.hilos if not h.archivado
             and (h.nombre in a.hilos or h.nombre.startswith(f"{a.nombre}{hijos.SEPARADOR}"))]
    archivados, problemas = [], []
    for h in suyos:
        salida = io.StringIO()
        with redirect_stdout(salida):
            c = orden_hilo.main(["archivar", "--cerrar", "--hilo", h.nombre], ctx)
        (archivados if c == 0 else problemas).append(h.nombre)
    try:
        r = mod_agentes.eliminar(ctx.config, ruta, a.clave)
    except (ValueError, OSError) as e:
        return _comun.queja(str(e))
    # el movimiento, commiteado y subido (solo esas dos rutas): así llega a la copia del repositorio de las otras
    # máquinas, que mientras tanto respetan la marca «eliminado» de la foto de esta
    if archivos := r.pop("seguidos", []):
        r["commit"] = mod_agentes.commitear_movimiento(Path(r["origen"]), Path(r["carpeta"]), archivos,
                                                       f"agentes: {r['nombre']} eliminado (telar agentes eliminar)")
    r = {**r, "archivados": archivados, "sin_archivar": problemas}
    if o.json:
        return _comun.escribir_json(r)
    print(f"eliminado: {r['nombre']}; su carpeta quedó en {r['carpeta']}")
    _decir_commit(r.get("commit"))
    if archivados:
        print(_comun.tenue(f"    al archivo: {', '.join(archivados)}"))
    if problemas:
        print(_comun.tenue(f"    no se pudieron archivar: {', '.join(problemas)}"))
    if r["config_guardada"]:
        print(_comun.tenue("    su [agentes." + r["clave"] + "] de esta configuración quedó guardado con él"))
    print(_comun.tenue(f"    para traerlo de vuelta: telar agentes restaurar {r['carpeta'].rsplit('/', 1)[-1]}"))
    return 0
