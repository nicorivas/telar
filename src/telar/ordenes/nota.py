"""`telar nota` y `telar notas` — las notas de un hilo: lo que conviene recordar de su conversación.

    telar nota "decidimos dejar la migración para el lunes"     una nota en este hilo ($TELAR_HILO)
    telar nota "…" --hilo Faro [--maquina servidor]              en otro (si vive en otra máquina, por el bus)
    telar nota -                                                 el texto por la entrada estándar
    telar nota --editar N|ID "…"                                 su texto nuevo
    telar nota --borrar N|ID
    telar mensaje Faro --nota N|ID --modo pedido                 mandarla como prompt al agente de su hilo (--escribir:
                                                                 sin ⏎); `telar nota --mandar` es un alias
    telar notas [Faro] [--todas] [--json]                        las de un hilo (sin --hilo ni nombre, las de este)

Una nota es memoria para la persona, a la vista junto a la terminal del hilo (la hoja «notas» de la barra de la derecha
de la página): una decisión, un dato, un pendiente, una idea. La deja la persona, o un hilo o un agente: desde adentro de
un hilo, `telar nota` la firma con él (`hilo:<nombre>`, o `agente:<clave>` si es el de un agente residente) y la persona
la ve marcada como nueva hasta que la mira. No es para hablarle a nadie: a otro hilo se le escribe con `telar mensaje`,
y a la persona, en la respuesta.

N es su número en `telar notas` (sin las mandadas); ID, el suyo (`n1a2b3c`). Mandarla la escribe en la entrada del
agente de su hilo y la envía (con --escribir, sin ⏎); si ese agente está trabajando, se niega, y con --esperar sale sola
cuando termine su turno. Mandada, no se borra: queda entre las mandadas (`telar notas --todas`).
Lo que imprime con --json es el contrato de docs/contratos.md, «telar notas».
"""

from __future__ import annotations

import argparse
import os
import shlex
import sys
from datetime import datetime

from telar.ordenes import _comun

AYUDA = "Dejar una nota en un hilo (lo que conviene recordar de su conversación), verlas, editarlas y mandarlas."
AYUDA_NOTAS = "Las notas de un hilo, en orden, con quién las dejó y cuándo."


def main(argv: list[str], ctx, *, lista: bool = False) -> int:
    p = _comun.analizador("notas" if lista else "nota", AYUDA_NOTAS if lista else AYUDA)
    p.epilog = __doc__
    if lista:
        p.add_argument("valor", nargs="?", default="", metavar="HILO", help="el hilo (sin él, --hilo o este)")
    else:
        p.add_argument("texto", nargs="*", help="la nota (o «-» para leerla de la entrada)")
    p.add_argument("--hilo", default="", help="el hilo de la nota (sin él, este: $TELAR_HILO)")
    p.add_argument("--maquina", default="", help="la máquina donde vive el hilo (sin ella, la que se sabe)")
    p.add_argument("--de", default="", metavar="AUTOR",
                   help="quién la escribe: persona, hilo:<nombre> o agente:<clave> (sin él, este hilo o su agente; fuera "
                        "de un hilo, la persona)")
    p.add_argument("--editar", default="", metavar="N|ID", help="reescribirla con el texto")
    p.add_argument("--borrar", default="", metavar="N|ID", help="borrarla")
    p.add_argument("--mandar", default="", metavar="N|ID", help="alias de telar mensaje <hilo> --nota N --escribir: queda en su entrada, sin ⏎")
    p.add_argument("--enviar", action="store_true", help="con --mandar: y apretar ⏎")
    p.add_argument("--esperar", action="store_true",
                   help="con --mandar: si su agente está trabajando, que salga cuando termine su turno")
    p.add_argument("--todas", action="store_true", help="también las que ya se mandaron como prompt")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea (docs/contratos.md)")
    # lo que corre el fin de un turno, aparte (telar.notas_hilo.al_terminar): la primera en espera
    p.add_argument("--soltar", action="store_true", help=argparse.SUPPRESS)
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    return _correr(ctx, o, lista)


def _correr(ctx, o, lista: bool) -> int:
    from telar import notas_hilo as mod
    from telar.servicios import ErrorDeServicio
    from telar.servicios import notas_hilo as servicio

    propio = os.environ.get(_comun.VARIABLE_HILO, "").strip()
    nombre = o.hilo or (getattr(o, "valor", "") if lista else "") or propio
    if not nombre:
        return _comun.queja("¿de qué hilo? --hilo Faro, o desde adentro de uno")
    if o.soltar:
        # lo lanza el fin de un turno, sin nadie mirando: callado y siempre 0 (el nodo lo intenta de nuevo en su vuelta)
        try:
            mod.soltar(ctx.config, _comun.tejer(ctx, con_ficha=False), nombre)
        except Exception:  # noqa: BLE001
            pass
        return 0
    if o.mandar:
        _comun.alias("telar nota --mandar", f"telar mensaje {shlex.quote(nombre)} --nota {shlex.quote(o.mandar)} "
                     + ("--modo pedido" if o.enviar else "--escribir") + (" --esperar" if o.esperar else ""))
    texto = None if lista else _texto(o.texto)
    try:
        autor = mod.revisar_autor(o.de) if o.de else mod.autor_de_aqui(ctx.config)
    except mod.ErrorDeNota as e:
        return _comun.queja(str(e))
    try:
        maquina = o.maquina or _maquina_de(ctx, nombre, propio)
        if o.editar or o.borrar or o.mandar:
            datos = servicio.de_hilo(ctx, nombre, maquina=maquina)
            id = _id_de(datos, o.editar or o.borrar or o.mandar)
            if o.editar:
                if not texto or not texto.strip():
                    return _comun.queja('¿con qué texto? telar nota --editar N "…"')
                return _salir(o, servicio.editar(ctx, nombre, id, texto, autor=autor, maquina=maquina), "editada")
            if o.borrar:
                return _salir(o, servicio.borrar(ctx, nombre, id, maquina=maquina), "borrada")
            return _mandar(ctx, nombre, id, maquina, enviar=o.enviar, esperar=o.esperar, json=o.json)
        if not lista and texto is not None and texto.strip():
            return _salir(o, servicio.crear(ctx, nombre, texto, autor=autor, maquina=maquina), "anotada")
        if not lista:
            return _comun.queja('¿qué anoto? telar nota "…" (o «-» y el texto por la entrada); las de un hilo: telar notas')
        datos = servicio.de_hilo(ctx, nombre, maquina=maquina)
    except ErrorDeServicio as e:
        if o.json:
            _comun.escribir_json({"error": str(e), "codigo": e.codigo, **e.datos})
            return 1
        return _comun.queja(str(e) + ("; con --esperar, sale cuando termine" if e.datos.get("ocupado") else ""))
    if o.json:
        return _comun.escribir_json(datos.model_dump(mode="json"))
    print(como_texto(datos.model_dump(mode="json"), todas=o.todas))
    return 0


def mandar(ctx, nombre: str, ref: str, *, enviar: bool, esperar: bool, json: bool) -> int:
    """`telar mensaje <hilo> --nota N`: la nota N (o su id) de ese hilo, como prompt en su entrada. ErrorDeServicio si no
    se pudo."""
    from telar.servicios import notas_hilo as servicio

    maquina = _maquina_de(ctx, nombre, os.environ.get(_comun.VARIABLE_HILO, "").strip())
    id = _id_de(servicio.de_hilo(ctx, nombre, maquina=maquina), ref)
    return _mandar(ctx, nombre, id, maquina, enviar=enviar, esperar=esperar, json=json)


def _mandar(ctx, nombre: str, id: str, maquina: str, *, enviar: bool, esperar: bool, json: bool) -> int:
    from telar.servicios import notas_hilo as servicio

    r = servicio.mandar(ctx, nombre, id, enviar=enviar, esperar=esperar, maquina=maquina)
    if json:
        return _comun.escribir_json(r.model_dump(mode="json"))
    print(f"«{r.hilo or nombre}»: " + {"escrito": "quedó escrita en su entrada, sin ⏎", "enviado": "enviada",
                                      "en espera": "sale cuando su agente termine el turno"}.get(r.como, r.como))
    return 0


def _texto(partes: list[str]) -> str | None:
    if partes == ["-"]:
        return sys.stdin.read().rstrip("\n")
    return " ".join(partes) if partes else None


def _salir(o, nota, que: str) -> int:
    if o.json:
        return _comun.escribir_json(nota.model_dump(mode="json"))
    print(f"{que} ({nota.id})")
    return 0


def _maquina_de(ctx, nombre: str, propio: str) -> str:
    """La máquina donde vive el hilo, si no es esta: la que dice el registro del bus de uno que no está aquí. El propio
    vive aquí siempre. Uno que no se conoce en ninguna parte se rechaza: su nota no la vería nadie."""
    from telar.servicios import ErrorDeServicio

    if nombre == propio:
        return ""
    tel = _comun.tejer(ctx, con_ficha=False)
    actual = tel.estado.nombre_actual(nombre) if tel.estado is not None else nombre
    h = tel.por_nombre(actual)
    if h is not None and not getattr(h, "remoto", ""):
        return ""
    ajeno = (tel.estado.ajenos() if tel.estado is not None else {}).get(actual) or {}
    if isinstance(ajeno.get("maquina"), str) and ajeno["maquina"]:
        return ajeno["maquina"]
    if h is not None:
        return ""
    raise ErrorDeServicio(f"no conozco el hilo «{nombre}», ni aquí ni en el bus: `telar hilos --red` dice cuáles hay", 404)


def _id_de(datos, ref: str) -> str:
    """El id de una nota por su id o por su número en `telar notas` (desde 1, sin las mandadas)."""
    from telar.servicios import ErrorDeServicio

    if any(n.id == ref for n in datos.notas):
        return ref
    vivas = [n for n in datos.notas if not n.mandada]
    if ref.isdigit() and 1 <= int(ref) <= len(vivas):
        return vivas[int(ref) - 1].id
    raise ErrorDeServicio(f"«{datos.hilo}» no tiene la nota «{ref}»: tiene {len(vivas)}", 404)


_MESES = ("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")


def cuando(iso: str, hoy: datetime | None = None) -> str:
    """«10:31» si es de hoy; «2 dic 10:31» si no."""
    try:
        d = datetime.fromisoformat(iso)
    except (TypeError, ValueError):
        return ""
    hoy = hoy or datetime.now()
    hora = d.strftime("%H:%M")
    return hora if d.date() == hoy.date() else f"{d.day} {_MESES[d.month - 1]} {hora}"


def como_texto(d: dict, *, todas: bool = False, hoy: datetime | None = None) -> str:
    """`telar notas`, para leerlo en la terminal: una por línea, con su número, su id, su primera línea, quién y cuándo."""
    notas = d.get("notas") or []
    vivas = [n for n in notas if not n.get("mandada")]
    mandadas = [n for n in notas if n.get("mandada")]
    ocupado = {"trabajando": " · su agente está trabajando", "espera": " · su agente te está preguntando algo"}.get(
        d.get("ocupado") or "", "")
    if not vivas and not (todas and mandadas):
        return f"«{d.get('hilo', '')}»: sin notas{ocupado}" + (_comun.tenue(f" · {len(mandadas)} mandadas (--todas)") if mandadas else "")
    lineas = [f"«{d.get('hilo', '')}»: {len(vivas)} nota{'s' if len(vivas) != 1 else ''}{ocupado}"]

    def linea(i: str, n: dict) -> str:
        texto = " ".join(str(n.get("texto") or "").split())
        texto = texto[:80] + ("…" if len(texto) > 80 else "")
        espera = {"escribir": " (sale al terminar su turno)", "enviar": " (sale al terminar su turno, con ⏎)"}.get(
            n.get("al_terminar") or "", "")
        quien = f"{'● ' if n.get('nueva') else ''}{n.get('autor', 'persona')} · {cuando(n.get('creado', ''), hoy)}"
        if n.get("mandada"):
            quien += f" · {'enviada' if n.get('como') == 'enviado' else 'mandada'} {cuando(n['mandada'], hoy)}"
        return f"  {i:>2}  {n.get('id', '')}  {texto or _comun.tenue('(vacía)')}{espera}  " + _comun.tenue(quien)

    lineas += [linea(str(i), n) for i, n in enumerate(vivas, 1)]
    if mandadas and todas:
        lineas.append(_comun.tenue("  mandadas como prompt:"))
        lineas += [linea("·", n) for n in mandadas]
    elif mandadas:
        lineas.append(_comun.tenue(f"  y {len(mandadas)} mandada{'s' if len(mandadas) != 1 else ''} como prompt (--todas)"))
    return "\n".join(lineas)
