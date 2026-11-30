"""El estado propio de una unidad: el que la persona escribió en su documento, y que manda sobre el de su fuente.

Un arquetipo que declara un campo `estado` (una lista que vive en el frontmatter, telar.campos; docs/perfil.md, «Los
campos que se cambian») tiene estado propio en cada unidad cuyo documento lo dice: `estado: terminado`, con
`estado_desde:` (el `desde` del campo) y, si lo trae, `estado_por:`. Sin él, rige lo de siempre: el plazo de su fuente
(un gestor de proyectos, `telar fechas`) o la fila Estado de su documento.

Con estado propio, ese es el estado de la unidad en todo lo que lo lee: `estado` y `estado_completo` de
`telar proyectos --json` (lo de su documento queda en `estado_fuente`), el objeto `proyecto:<ruta>`, y el plazo de
`telar fechas`: uno terminado o descartado a mano deja de avisar que su plazo venció (lo que avisaba queda en
`aviso_fuente`). Lo de la fuente no se esconde: `estado_propio.calza` dice si las dos coinciden (por su clase: en
preparación, en curso, en pausa, terminada…), y `estado_propio.dice`, qué dice la fuente, para corregirla allá.

El plazo propio es lo mismo para el fin de su plazo: en un arquetipo que tiene estado propio, un campo `plazo` (una
fecha en el frontmatter, sin `manda`) que el documento dice (`plazo: 2026-12-15`, con `plazo_desde:`) manda sobre el
fin que trae su fuente: en `telar fechas` (el plazo de la unidad, y si su fuente no le da uno, uno nuevo, de clase
`plazo` y fuente «a mano»), y por eso en todo lo que lo lee. El aviso de «venció» se calcula con ese fin; el fin y el
aviso de la fuente quedan en `fin_fuente` y `aviso_fuente`, y `telar proyectos` dice si calza (`plazo_propio`).

Es de la carpeta, no de la fuente: dos unidades con el mismo número en el gestor de proyectos tienen cada una el suyo.

La página hace lo mismo con lo que se acaba de cambiar, sin esperar a releer (vistas/dashboard/plazo-proyecto.ts,
`conEstadoPropio`, `conPlazoPropio`).
"""

from __future__ import annotations

import re
from datetime import date
from pathlib import Path

#: las clases que cierran una unidad: su plazo ya no avisa que venció
CERRADAS = frozenset({"terminada", "descartada"})

#: cómo se dice el estado de un plazo cuando su fuente no da la etapa
_PALABRA_PLAZO = {"pendiente": "por partir", "en-curso": "en curso", "hecho": "hecho", "cancelado": "cancelado"}


def campo_de(arquetipo):
    """El campo de estado propio que declara el arquetipo (telar.campos.Campo): `estado`, una lista, en el frontmatter y
    sin otra fuente que lo mande. None si no declara uno (el de una iniciativa, que sale de `[iniciativas]`, no cuenta:
    ese es su estado, no uno que corrija a otro)."""
    for c in getattr(arquetipo, "campos", ()) or ():
        if c.clave == "estado" and c.tipo == "lista" and not c.manda and c.donde[0] == "frontmatter":
            return c
    return None


def campo_plazo_de(arquetipo):
    """El campo de plazo propio: `plazo`, una fecha en el frontmatter y sin otra fuente que lo mande, en un arquetipo que
    tiene estado propio (el de una iniciativa es su plazo, no uno que corrija al de otra fuente). None si no."""
    if campo_de(arquetipo) is None:
        return None
    for c in getattr(arquetipo, "campos", ()) or ():
        if c.clave == "plazo" and c.tipo == "fecha" and not c.manda and c.donde[0] == "frontmatter":
            return c
    return None


def leer_plazo(c, fm: dict) -> str:
    """El plazo propio de un documento (AAAA-MM-DD), o "" si no lo dice o no es una fecha."""
    v = str(fm.get(c.donde[1]) or "").strip()[:10]
    return v if re.fullmatch(r"\d{4}-\d{2}-\d{2}", v) else ""


_MESES = ("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")


def dia_corto(iso: str) -> str:
    """«2026-11-23» → «23-nov», como lo dice la página."""
    try:
        d = date.fromisoformat(iso[:10])
    except ValueError:
        return iso
    return f"{d.day}-{_MESES[d.month - 1]}"


def quien_manda(arquetipo, plazo: dict | None = None) -> str:
    """Quién es la otra fuente, en palabras («el PMO»): el `manda` de los demás campos del arquetipo; si no dice, la
    fuente del plazo («pmo:143» → «pmo»); si no, «su fuente»."""
    for c in getattr(arquetipo, "campos", ()) or ():
        if c.manda:
            return c.manda
    fuente = str((plazo or {}).get("fuente") or "").split(":")[0].strip()
    return fuente or "su fuente"


def leer(c, fm: dict) -> dict | None:
    """El estado propio de un documento, de su frontmatter: {valor, nombre, clase, desde, por}; None si no lo dice."""
    from telar import campos

    clave = c.donde[1]
    escrito = str(fm.get(clave) or "").strip()
    if not escrito:
        return None
    o = campos.opcion_de(c, escrito)
    valor = o.valor if o else escrito
    return {"valor": valor, "nombre": (o.nombre or o.valor) if o else escrito,
            "clase": (o.clase if o and o.clase else "") or campos.clase_de(valor),
            "desde": str(fm.get(c.desde) or "") if c.desde else "", "por": str(fm.get(f"{clave}_por") or "")}


def cerrado(propio: dict | None) -> bool:
    """Si el estado propio cierra la unidad (terminada o descartada): su plazo deja de avisar que venció."""
    return bool(propio) and propio.get("clase") in CERRADAS


def mayuscula(texto: str) -> str:
    return texto[:1].upper() + texto[1:]


def completo(propio: dict) -> str:
    """«Terminado · a mano desde 2026-11-26: el cliente lo dio por cerrado»."""
    mano = "a mano" + (f" desde {propio['desde']}" if propio.get("desde") else "")
    return f"{mayuscula(propio['nombre'])} · {mano}" + (f": {propio['por']}" if propio.get("por") else "")


def segun_fuente(plazo: dict | None, estado_documento: str, completo_documento: str, hoy: date | None = None) -> dict:
    """Lo que dice la fuente, sin el estado propio: su clase (la de su plazo: terminada si está hecho, descartada si se
    canceló, en preparación si parte después de hoy, en curso si no; sin plazo, la de la fila Estado de su documento;
    "" si no se entiende) y qué dice, en palabras («desarrollo, venció el 23-nov»)."""
    from telar import campos

    if plazo:
        estado = str(plazo.get("estado") or "")
        hoy_iso = (hoy or date.today()).isoformat()
        clase = ("terminada" if estado == "hecho" else "descartada" if estado == "cancelado"
                 else "preparacion" if str(plazo.get("inicio") or "") > hoy_iso else "curso")
        aviso = str(plazo.get("aviso_fuente") or plazo.get("aviso") or "")
        partes = [str(plazo.get("etapa") or "") or _PALABRA_PLAZO.get(estado, estado), aviso]
        return {"clase": clase, "dice": ", ".join(p for p in partes if p), "aviso": aviso}
    return {"clase": campos.clase_de(estado_documento) if estado_documento else "", "dice": completo_documento or estado_documento,
            "aviso": ""}


def calza(propio: dict, fuente: dict) -> bool:
    """Si el estado propio y lo que dice la fuente son lo mismo, por su clase. Una fuente que no dice nada que se
    entienda no lo contradice."""
    return not fuente.get("clase") or not propio.get("clase") or propio["clase"] == fuente["clase"]


def aplicar(u: dict, arquetipo, plazo: dict | None, hoy: date | None = None) -> None:
    """Pone en una unidad de `telar proyectos` (en su lugar) lo que dice su estado propio y lo que dice su fuente:
    `estado_fuente` {quien, estado, completo, clase, dice, aviso} en toda unidad cuyo arquetipo tiene estado propio, y,
    si su documento lo dice, `estado_propio` {valor, nombre, clase, desde, por, calza, fuente, dice}, con `estado` y
    `estado_completo` que lo dicen a él (y lo que la fuente dice, si no calza). `u["estado"]` y `u["estado_completo"]`
    llegan con lo de su documento (o ya aplicado: se puede aplicar de nuevo, con el plazo); `u["frontmatter"]`, con su
    frontmatter."""
    c = campo_de(arquetipo)
    if c is None:
        return
    fm = u.get("frontmatter") or {}
    # el plazo como lo dice su fuente: el de `telar fechas` sin lo propio (su fin y su aviso de antes); None si su fuente
    # no le da uno (uno «a mano» no es de su fuente)
    if plazo and plazo.get("fuente") != A_MANO:
        plazo_f = {k: v for k, v in plazo.items() if k not in ("fin_fuente", "aviso_fuente")}
        plazo_f["fin"], plazo_f["aviso"] = plazo.get("fin_fuente") or plazo["fin"], plazo.get("aviso_fuente", plazo.get("aviso", ""))
    else:
        plazo_f = None
    plazo = plazo_f
    cp = campo_plazo_de(arquetipo)
    if cp is not None:
        u["plazo_fuente"] = plazo_f
        fin = leer_plazo(cp, fm)
        if fin:
            u["plazo_propio"] = {"fin": fin, "desde": str(fm.get(cp.desde) or "") if cp.desde else "",
                                 "calza": not plazo_f or plazo_f["fin"] == fin, "fuente": quien_manda(arquetipo, plazo_f),
                                 "dice": dia_corto(plazo_f["fin"]) if plazo_f else ""}
        else:
            u.pop("plazo_propio", None)
    # lo de su documento: lo que trae, o lo que ya se guardó si se aplica de nuevo (con el plazo, después de `listar`)
    antes = u.get("estado_fuente") or {}
    doc_estado = str(antes.get("estado", u.get("estado")) or "")
    doc_completo = str(antes.get("completo", u.get("estado_completo")) or "")
    quien = quien_manda(arquetipo, plazo)
    fuente = segun_fuente(plazo, doc_estado, doc_completo, hoy)
    u["estado_fuente"] = {"quien": quien, "estado": doc_estado, "completo": doc_completo, **fuente}
    propio = leer(c, fm)
    if propio is None:
        u.pop("estado_propio", None)
        u["estado"], u["estado_completo"] = doc_estado, doc_completo
        return
    propio = {**propio, "calza": calza(propio, fuente), "fuente": quien, "dice": fuente["dice"]}
    u["estado_propio"] = propio
    u["estado"] = mayuscula(propio["nombre"])
    u["estado_completo"] = completo(propio) + ("" if propio["calza"] or not fuente["dice"] else f" · {quien} dice: {fuente['dice']}")


# ── el plazo de `telar fechas` ──

#: lo que avisa que un plazo se pasó («venció el 23-nov»), entre lo demás que no cuadra («venció el 23-nov · sin gestor»)
_VENCIO = re.compile(r"^venci", re.I)


def sin_vencido(aviso: str) -> str:
    """El aviso de un plazo sin lo que dice que venció: lo demás que no cuadra sigue."""
    return " · ".join(a for a in aviso.split(" · ") if a.strip() and not _VENCIO.match(a.strip()))


#: la fuente de un plazo que solo dice la persona (su fuente no le da uno)
A_MANO = "a mano"


def propios_de(unidades: dict) -> dict[str, tuple[dict | None, str, str]]:
    """Lo propio de cada unidad que lo tiene: ruta → (su estado propio o None, su plazo propio o "", desde cuándo vale
    el plazo). Lee solo el frontmatter de las unidades cuyo arquetipo lo declara."""
    from telar.ordenes.proyectos import frontmatter_de

    salida = {}
    for ruta, (arquetipo, documento) in unidades.items():
        c = campo_de(arquetipo)
        if c is None:
            continue
        fm = frontmatter_de(Path(documento))
        cp = campo_plazo_de(arquetipo)
        estado, fin = leer(c, fm), (leer_plazo(cp, fm) if cp is not None else "")
        if estado is not None or fin:
            salida[ruta] = (estado, fin, str(fm.get(cp.desde) or "") if cp is not None and cp.desde else "")
    return salida


def con_plazo(f: dict, estado: dict | None, fin: str, hoy: date) -> dict:
    """El plazo de una unidad (una fecha de clase plazo, como la da su fuente) con lo propio: su fin, el propio (el de su
    fuente, en `fin_fuente`); su aviso, sin el «venció» de su fuente si hay plazo propio o un estado propio cerrado, y con
    uno propio si el plazo propio ya pasó y nada lo cerró (el de su fuente, en `aviso_fuente`). Un fin propio es un fin
    conocido: vence aunque quede en el día de su inicio (la fecha lleva `plazo_propio`)."""
    g = dict(f)
    if fin and fin != f["fin"]:
        g["fin_fuente"], g["fin"], g["inicio"] = f["fin"], fin, min(str(f["inicio"]), fin)
    antes = str(f.get("aviso") or "")
    aviso = sin_vencido(antes) if fin or cerrado(estado) else antes
    if fin and not cerrado(estado) and f.get("estado") not in ("hecho", "cancelado") and fin < hoy.isoformat():
        aviso = " · ".join(x for x in (f"venció el {dia_corto(fin)}", aviso) if x)
    if aviso != antes:
        g["aviso_fuente"], g["aviso"] = antes, aviso
    if estado is not None:
        g["estado_propio"] = estado["valor"]
    if fin:
        g["plazo_propio"] = fin
    return g


def plazo_a_mano(ruta: str, fin: str, desde: str) -> dict:
    """El plazo de una unidad que su fuente no trae y la persona sí dice: de cuando lo dijo (o del mismo día) a su fin."""
    inicio = min(desde, fin) if re.fullmatch(r"\d{4}-\d{2}-\d{2}", desde) else fin
    return {"id": f"{ruta}#plazo", "titulo": "plazo a mano", "inicio": inicio, "fin": fin, "hora": "", "clase": "plazo",
            "proyecto": ruta, "estado": "en-curso", "responsable": "", "depende": [], "fuente": A_MANO, "enlace": "",
            "editable": [], "version": "", "bloqueo": "es el plazo a mano de su documento: se cambia en su campo «plazo»",
            "etapa": "", "avance": None, "aviso": ""}


def aplicar_a_fechas(fechas: list[dict], unidades: dict, hoy: date | None = None) -> list[dict]:
    """Las fechas (como JSON) con lo propio de cada unidad: el plazo de una con plazo propio termina cuando ella dice
    (y si su fuente no le da uno, va uno «a mano»); el de una terminada o descartada a mano no avisa que venció."""
    hoy = hoy or date.today()
    propios = propios_de(unidades)
    if not propios:
        return fechas
    salida, con_plazo_ = [], set()
    for f in fechas:
        ruta = f.get("proyecto") or ""
        if f.get("clase") == "plazo" and ruta in propios:
            estado, fin, _ = propios[ruta]
            f = con_plazo(f, estado, fin, hoy)
            con_plazo_.add(ruta)
        salida.append(f)
    for ruta, (estado, fin, desde) in propios.items():
        if fin and ruta not in con_plazo_:
            salida.append(con_plazo(plazo_a_mano(ruta, fin, desde), estado, fin, hoy))
    return salida
