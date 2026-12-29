"""`telar hoy` — el día en una pantalla: qué hay, quién te espera, qué está por hacer.

Junta lo que ya saben las otras órdenes y lo pone en el orden en que sirve a las
nueve de la mañana: primero lo que tiene hora, después quién te está esperando,
después tus urgentes (tus tareas P0 y P1, y las que esperan una decisión tuya: todas,
sin cortar), después lo demás por hacer, las tuyas primero (las vencidas, las de hoy y el
resto por prioridad), y al final cuánto llevas. Una tarea pospuesta va con las demás y dice
desde qué día toca; una que se cerró por deducción pregunta «¿se cerró?». Las que no caben
se cuentan y se dice de qué son, y las de «algún día», al pie (telar.lista_tareas).

    telar hoy              todo, consultando los proveedores declarados
    telar hoy --local      sin salir a la red: solo lo que hay en disco
    telar hoy --json       para una barra o un editor (docs/contratos.md)
    telar hoy --dia 2026-10-08   la agenda de otro día

Sin proveedores declarados no hay agenda, y está bien: telar no sabe de tu
calendario hasta que tu configuración nombra una fuente que lo lea.
"""

from __future__ import annotations

import datetime as dt
import shutil

from telar import lista_tareas, mias, trabajos
from telar.ordenes import _comun
from telar.servicios import hoy as servicio

AYUDA = "El día en una pantalla."

MESES = (
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
)
#: compatibilidad: quien los importaba de aquí los sigue encontrando
DIAS, LLAMAN = servicio.DIAS, servicio.LLAMAN


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("hoy", AYUDA)
    p.epilog = __doc__
    p.add_argument("--json", action="store_true", help="los datos, en una línea")
    p.add_argument("--local", action="store_true", help="sin red: no se consulta a los proveedores")
    p.add_argument("--limite", type=int, default=8, metavar="N", help="cuántos pendientes mostrar, además de tus urgentes, que van todas")
    p.add_argument("--dia", default="", metavar="AAAA-MM-DD", help="otro día: la agenda de esa fecha (el calendario del dashboard)")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    dia = None
    if o.dia:
        try:
            dia = dt.date.fromisoformat(o.dia)
        except ValueError:
            return _comun.queja(f"«{o.dia}» no es un día (AAAA-MM-DD)")

    r = servicio.hoy(ctx, dia=dia, local=o.local)
    if o.json:
        return _comun.escribir_json(r.model_dump(mode="json", exclude_unset=True))
    _imprimir(r, o.limite)
    return 0


def _desde(fila: dict, hoy: dt.date) -> str:
    """Desde qué día toca, si está pospuesta (a un día después de `hoy`): «  desde el 3-ene»."""
    try:
        d = dt.date.fromisoformat(str(fila.get("aparece") or "")[:10])
    except ValueError:
        return ""
    return f"  desde el {d.day}-{MESES[d.month - 1][:3]}" if d > hoy else ""


def _en_manos(fila: dict) -> str:
    """Qué hilo la tiene y en qué va (telar.trabajos): «  en curso en Faro»."""
    dice = trabajos.texto(fila.get("trabajo"))
    return f"  {dice}" if dice else ""


def _imprimir(r: servicio.Hoy, limite: int) -> None:
    ancho = shutil.get_terminal_size((100, 24)).columns
    fecha = dt.date.fromisoformat(r.fecha)
    print(
        _comun.fuerte(f"{r.dia} {fecha.day} de {MESES[fecha.month - 1]}")
        + _comun.tenue(f"  ·  semana {r.semana}  ·  {r.ahora[11:16]}")
    )

    print()
    print(_comun.fuerte("AGENDA"))
    if r.agenda is None:
        pista = "--local: no se consultó nada" if r.local else "ningún proveedor declarado"
        print(_comun.tenue(f"  {pista}"))
    elif not r.agenda:
        print(_comun.tenue("  nada con hora"))
    else:
        for item in r.agenda:
            hora = (item.cuando or "")[11:16]
            print(f"  {hora:>5}  {item.texto[:ancho - 20]}  {_comun.tenue(item.hilo)}")

    print()
    print(_comun.fuerte("TE ESPERAN"))
    if not r.atencion:
        print(_comun.tenue("  nadie"))
    for hilo in r.atencion:
        simbolo = _comun.SIMBOLO.get(_comun.Atencion(hilo.atencion), " ")
        print(f"  {simbolo} {hilo.nombre[:22]:<22} {_comun.tenue(hilo.atencion)}")

    # las pospuestas también: posponer cambia el día, y la fila lo dice (docs/principios.md)
    # y las que se cerraron por deducción y son suyas: hasta que alguien lo confirme pueden seguir abiertas
    todas = [f.model_dump() for f in (*r.pendientes, *r.proximas)]
    todas += [f for f in (c.model_dump() for c in r.cierres) if lista_tareas.es_suya(f)]
    urgentes = [f for f in lista_tareas.ordenar(todas, fecha) if mias.es_urgente(f)]
    # primero lo que un hilo tiene en sus manos; después lo suyo, en el orden de la lista; y lo de los demás
    demas = [f for f in lista_tareas.ordenar(todas, fecha) if not mias.es_urgente(f)]
    demas.sort(key=lambda f: (not f.get("trabajo"), not lista_tareas.es_suya(f)))
    if urgentes:
        print()
        print(_comun.fuerte("TUS URGENTES"))
    for fila in urgentes:
        prioridad = fila.get("prioridad")
        marca = f"P{prioridad}" if prioridad is not None else "  "
        decide = ("  espera tu decisión" if fila.get("decision") else "") + _desde(fila, fecha) + _en_manos(fila)
        ref, texto = fila["ref"][:18], fila["texto"][:ancho - 31 - len(decide)]
        print(f"  {_comun.tenue(f'{ref:<18}')} {marca} {texto}{_comun.tenue(decide)}")

    print()
    print(
        _comun.fuerte("PENDIENTES")
        + (_comun.tenue("  ·  del repositorio: ningún hilo vinculado todavía") if r.del_repo else "")
    )
    if not demas:
        print(_comun.tenue("  nada más" if urgentes else "  nada que los documentos declaren pendiente"))
    vistas, resto = lista_tareas.cortar(demas, limite, fecha) if limite > 0 else ([], demas)
    for fila in vistas:
        casilla = "▣" if fila.get("trabajo") else "☐"
        desde = _desde(fila, fecha) + ("  ¿se cerró?" if fila.get("cierre") else "") + _en_manos(fila)
        ref, texto = fila["ref"][:18], fila["texto"][:ancho - 30 - len(desde)]
        print(f"  {_comun.tenue(f'{ref:<18}')} {casilla} {texto}{_comun.tenue(desde)}")
    if resto:
        suyas = sum(map(lista_tareas.es_suya, resto))
        print(_comun.tenue(f"  … y {len(resto)} más{f', {suyas} tuyas' if suyas else ''}: {lista_tareas.dice(resto, fecha)} (telar objeto tarea:)"))
    if r.local:
        print(_comun.tenue("  --local: solo las casillas de los documentos; las tareas con su archivo no se leyeron"))
    if r.algun_dia:
        suyas = sum(1 for f in r.algun_dia if lista_tareas.es_suya(f.model_dump()))
        print(_comun.tenue(f"  {lista_tareas.en_algun_dia(len(r.algun_dia))}{f', {suyas} tuyas' if suyas else ''} (telar objeto tarea: --algun-dia)"))
    if (ajenos := sum(1 for c in r.cierres if not lista_tareas.es_suya(c.model_dump()))):
        print(_comun.tenue(f"  {ajenos} {'cierre inferido' if ajenos == 1 else 'cierres inferidos'} por confirmar "
                           "(telar objeto tarea: --inferidas)"))

    if r.tiempo.hilos:
        arriba = sorted(r.tiempo.hilos.items(), key=lambda kv: -kv[1])[:4]
        detalle = ", ".join(f"{n} {_comun.duracion(s)}" for n, s in arriba)
        print()
        print(_comun.fuerte("HOY") + f"  {_comun.duracion(r.tiempo.total)}  " + _comun.tenue(detalle))

    for falla in r.proveedores.fallas:
        print(_comun.tenue(f"(proveedor caído · {falla})"))
