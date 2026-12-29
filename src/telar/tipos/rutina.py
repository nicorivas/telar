"""Una rutina: lo que se repite, con la prueba de que se hizo (docs/propuestas/rutinas.md).

    ---
    nombre: Resumen del mes
    cada: mes
    quien: Ana Pérez
    prepara: skill:resumen
    prueba: archivo resumenes/{mes}-*.md
    desde: 2026-11-01
    ---
    Qué se hace, y qué no dice la prueba.

    ## Historia
    - 2026-11-01 [creada] a mano

El archivo es un registro (telar.tipos.registro): las dos promesas de un formato las cumple él. Aquí está lo que un registro
no sabe: qué dice cada campo, las acciones y la cuenta.

**La cuenta** (`calcular`) es una función pura: con la cadencia, las pruebas que se encontraron, la historia y el día de hoy
dice cómo está cada periodo, y de ahí la rutina. Nada de eso se guarda. Un **periodo** es una edición: un día (`2026-12-28`),
una semana (`2026-W53`), un mes (`2026-12`) o un trimestre (`2026-T4`). En la historia queda lo que ninguna prueba sabe:

    - 2026-12-28 [hecha] a mano                       solo sin `prueba`: esa línea lo es
    - 2026-12-28 [saltada] 2026-W53 · estuve fuera    ese periodo no se pide
    - 2026-12-28 [pausada] vacaciones · [reanudada]   entre las dos no vence nada; lo que ya se debía se sigue debiendo
    - 2026-12-28 [cadencia] 14 días → mes, desde 2026-12-28    lo de antes de ese día se cuenta con la vieja
"""

from __future__ import annotations

import datetime as _dt
import re
from dataclasses import dataclass, field, replace
from typing import NamedTuple

from pydantic import BaseModel, Field

from telar.tipos.registro import REGISTRO, Registro
from telar.tipos.tarea import ErrorDeAccion, ErrorDePedido

__all__ = ["Rutina", "ARCHIVO", "ACCIONES", "Cada", "la_cadencia", "Prueba", "la_prueba", "Evidencia", "Periodo", "Calculo",
           "calcular", "ESTADOS", "marcar", "saltar", "pausar", "reanudar", "editar"]

#: los campos que telar entiende, en el orden en que se escriben. Los demás se conservan (`Rutina.otros`)
CAMPOS = ("nombre", "cada", "quien", "prepara", "prueba", "mundo", "desde")

#: cómo puede estar una rutina, en el orden en que se miran
ESTADOS = ("atrasada", "hoy", "semana", "mes", "trimestre", "aldia", "pausada", "porempezar", "sinprueba", "sincomprobar")

Dia = _dt.date


class Rutina(BaseModel):
    id: str = ""
    nombre: str = ""
    cada: str = ""
    #: quién la hace: `yo` (o nada), una persona o `agente:<nombre>`
    quien: str = ""
    #: lo que la deja lista: `periodico:<clave>` o `skill:<nombre>`
    prepara: str = ""
    #: con qué se sabe que se hizo (`la_prueba`); sin ella, se marca a mano
    prueba: str = ""
    mundo: str = ""
    desde: str = ""
    #: los campos del archivo que telar no conoce
    otros: dict[str, str] = Field(default_factory=dict)
    cuerpo: str = ""
    historia: list[str] = Field(default_factory=list)


# ── el archivo ──

_LINEA_PRUEBA = re.compile(r"^prueba[ \t]*:[ \t]*(.*?)[ \t]*$", re.M)
#: `tarea #etiqueta` sin comillas: en un registro, un « #» empieza un comentario, y aquí es la etiqueta
_ETIQUETA = re.compile(r"tarea\s+#[^\s#]+")


def _encabezado(texto: str) -> tuple[int, int]:
    """Dónde empieza y dónde termina el frontmatter dentro del texto; (0, 0) si no tiene."""
    m = re.match(r"\ufeff?---\r?\n(.*?)(?:^---\r?$)", texto, re.S | re.M)
    return m.span(1) if m else (0, 0)


class _Formato:
    def leer(self, texto: str, id: str = "") -> Rutina:
        r = REGISTRO.leer(texto, id)
        campos = dict(r.campos)
        a, b = _encabezado(texto)
        linea = _LINEA_PRUEBA.search(texto[a:b].replace("\r\n", "\n"))
        if linea and (m := _ETIQUETA.match(linea.group(1))):
            campos["prueba"] = m.group(0)
        return Rutina(id=id, **{k: campos.pop(k, "") for k in CAMPOS}, otros=campos, cuerpo=r.cuerpo, historia=r.historia)

    def _registro(self, r: Rutina, *, vacios: tuple[str, ...] = ()) -> Registro:
        propios = {k: v for k in CAMPOS if (v := getattr(r, k)) or k in vacios}
        return Registro(id=r.id, campos={**propios, **r.otros}, cuerpo=r.cuerpo, historia=r.historia)

    def escribir(self, texto: str, antes: Rutina, despues: Rutina) -> str:
        if antes == despues:
            return texto
        cambian = tuple(k for k in CAMPOS if getattr(antes, k) != getattr(despues, k))
        a, b = _encabezado(texto)
        cabeza = texto[a:b]
        # la línea de una prueba de tarea: lo que sigue al « #» es suyo, no un comentario que haya que dejar
        if "prueba" in cambian and (m := _LINEA_PRUEBA.search(cabeza.replace("\r\n", "\n"))) and _ETIQUETA.match(m.group(1)):
            texto = texto[:a] + re.sub(r"(?m)^(prueba[ \t]*:)[^\r\n]*", r"\1", cabeza, count=1) + texto[b:]
            antes = antes.model_copy(update={"prueba": ""})
        return REGISTRO.escribir(texto, self._registro(antes, vacios=cambian), self._registro(despues, vacios=cambian))

    def nuevo(self, r: Rutina) -> str:
        return REGISTRO.nuevo(self._registro(r))


ARCHIVO = _Formato()


# ── cada cuánto ──

DIAS = ("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")
MESES = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre")
#: las que se piden dentro de una ventana y vencen cuando ella termina; las demás son de un día, y vencen ese día
VENTANAS = ("semana", "mes", "trimestre")
CADENCIAS = "día hábil, un día de la semana (lunes), N días (14 días), semana, mes, trimestre o calendario \"<la serie>\""


def _plano(texto: str) -> str:
    return " ".join(texto.lower().split()).translate(str.maketrans("áéíóú", "aeiou"))


class Cada(NamedTuple):
    #: habil, dia (de la semana), dias (N), semana, mes, trimestre, calendario
    tipo: str
    #: el día de la semana (0 es lunes) o cuántos días
    n: int = 0
    serie: str = ""

    @property
    def texto(self) -> str:
        return {"habil": "cada día hábil", "dia": f"cada {DIAS[self.n % 7]}", "semana": "cada semana", "mes": "cada mes",
                "trimestre": "cada trimestre", "calendario": f"según el calendario ({self.serie})",
                "dias": {1: "cada día", 7: "cada 7 días", 14: "cada dos semanas"}.get(self.n, f"cada {self.n} días")}[self.tipo]


def la_cadencia(texto: str) -> Cada:
    """Lo que dice `cada`. ErrorDePedido si no se entiende."""
    t = _plano(texto)
    if t in ("dia habil", "dias habiles"):
        return Cada("habil")
    if t in (planos := [_plano(d) for d in DIAS]):
        return Cada("dia", planos.index(t))
    if t in VENTANAS:
        return Cada(t)
    if (m := re.fullmatch(r"(\d{1,3}) dias?", t)) and int(m[1]) > 0:
        return Cada("dias", int(m[1]))
    if m := re.fullmatch(r"calendario\s+[\"«]?(.+?)[\"»]?", texto.strip(), re.I):
        return Cada("calendario", serie=m[1])
    raise ErrorDePedido(f"no entiendo cada cuánto es «{texto.strip()}»: {CADENCIAS}" if texto.strip()
                        else f"no dice cada cuánto es (cada): {CADENCIAS}")


# ── la prueba ──

#: las que telar comprueba (telar.rutinas) y las que todavía no, con lo que son
SE_COMPRUEBAN = ("archivo", "linea", "resultado", "tarea")
TODAVIA_NO = {"cita": "la cita del calendario", "minuta": "la minuta de la reunión", "comando": "lo que dice un programa"}
MARCAS = {"fecha": r"\d{4}-\d{2}-\d{2}", "semana": r"\d{4}-W\d{2}", "mes": r"\d{4}-\d{2}"}


class Prueba(NamedTuple):
    clase: str
    donde: str
    #: por qué no se puede comprobar; "" si se puede
    problema: str = ""

    @property
    def texto(self) -> str:
        return {"archivo": f"el archivo {self.donde}", "linea": f"una línea con su fecha en {self.donde}",
                "resultado": f"lo que dejó {self.donde} ese día", "tarea": f"una tarea {self.donde} cerrada como hecha",
                "cita": f"la cita {self.donde}", "minuta": f"la minuta en {self.donde}",
                "comando": f"lo que dice {self.donde}"}.get(self.clase, f"{self.clase} {self.donde}".strip())


def _ruta_de_aqui(ruta: str) -> bool:
    return bool(ruta) and not ruta.startswith(("/", "~")) and ".." not in ruta.split("/")


def la_prueba(texto: str) -> Prueba | None:
    """Lo que dice `prueba`; None si no dice nada. Nunca falla: lo que no se puede comprobar trae su `problema`."""
    clase, _, donde = texto.strip().partition(" ")
    donde = donde.strip()
    if not clase:
        return None
    problema = ""
    if clase in TODAVIA_NO:
        problema = f"telar todavía no comprueba {TODAVIA_NO[clase]}"
    elif clase not in SE_COMPRUEBAN:
        problema = f"no conozco la prueba «{clase}»: {', '.join((*SE_COMPRUEBAN, *TODAVIA_NO))}"
    elif not donde:
        problema = f"la prueba no dice dónde: {clase} <…>"
    elif clase in ("archivo", "linea") and not _ruta_de_aqui(donde):
        problema = f"«{donde}» va desde la raíz de su repositorio, sin salir de él"
    elif clase == "archivo" and not re.search(r"\{(fecha|semana|mes)\}", donde):
        problema = "el archivo no dice de qué día es: le falta {fecha}, {semana} o {mes}"
    elif clase == "tarea" and not re.fullmatch(r"#?[^\s#]+", donde):
        problema = f"«{donde}» no es una etiqueta: tarea #<etiqueta>"
    return Prueba(clase, donde, problema)


class Evidencia(NamedTuple):
    """Una prueba encontrada: de qué día es (o de qué semana o mes: de `a` a `b`) y qué se abre para verla."""

    a: Dia
    b: Dia
    #: la dirección o la ruta (desde la raíz de telar) de lo que la prueba; "" si fue a mano
    ver: str = ""


# ── la historia ──

_LINEA = re.compile(r"^(\d{4}-\d{2}-\d{2})(?: \d{2}:\d{2})? \[([\w-]+)\]\s*(.*)$")


def _fecha(texto: str) -> Dia | None:
    try:
        return _dt.date.fromisoformat(texto.strip())
    except ValueError:
        return None


def _hoy(reloj=None) -> Dia:
    return (reloj or _dt.datetime.now)().date()


def _lineas(r: Rutina) -> list[tuple[Dia, str, str]]:
    """(el día, qué pasó, lo que dice) de cada línea de la historia que se entiende."""
    return [(d, m[2], m[3].strip()) for x in r.historia if (m := _LINEA.match(x)) and (d := _fecha(m[1]))]


def marcas(r: Rutina) -> list[Evidencia]:
    """Las veces que se marcó hecha a mano."""
    return [Evidencia(d, d) for d, que, _ in _lineas(r) if que == "hecha"]


def saltados(r: Rutina) -> dict[str, str]:
    """Los periodos saltados, con su razón."""
    salida = {}
    for _, que, dice in _lineas(r):
        if que == "saltada" and dice:
            clave, _, razon = dice.partition(" · ")
            salida[clave.strip()] = razon.strip()
    return salida


class Pausa(NamedTuple):
    desde: Dia
    #: el día en que se reanudó; None si sigue
    hasta: Dia | None
    razon: str = ""


def pausas(r: Rutina) -> list[Pausa]:
    salida: list[Pausa] = []
    for d, que, dice in _lineas(r):
        abierta = bool(salida) and salida[-1].hasta is None
        if que == "pausada" and not abierta:
            salida.append(Pausa(d, None, dice))
        elif que == "reanudada" and abierta:
            salida[-1] = salida[-1]._replace(hasta=d)
    return salida


def en_pausa(r: Rutina) -> Pausa | None:
    return next((p for p in pausas(r) if p.hasta is None), None)


_CAMBIO = re.compile(r"^(.*?) → (.*?), desde (\d{4}-\d{2}-\d{2})(?: · .*)?$")


def tramos(r: Rutina, inicio: Dia) -> list[tuple[Cada | None, Dia, Dia | None]]:
    """(la cadencia, desde cuándo rigió, hasta cuándo: ese día ya no) de cada una que tuvo, en orden. La última es la que dice
    `cada` hoy; None, una que no se entiende."""
    def lee(texto: str) -> Cada | None:
        try:
            return la_cadencia(texto)
        except ErrorDePedido:
            return None

    salida, desde = [], inicio
    for _, que, dice in _lineas(r):
        if que == "cadencia" and (m := _CAMBIO.match(dice)) and (dia := _fecha(m[3])):
            if dia > desde:
                salida.append((lee(m[1]), desde, dia))
                desde = dia
    return [*salida, (lee(r.cada), desde, None)]


# ── la cuenta ──

@dataclass(frozen=True)
class Periodo:
    clave: str
    #: el día en que toca, o en que empieza su ventana
    toca: Dia
    #: el último día en que está a tiempo
    vence: Dia
    #: hecha, saltada, pausada, falta (venció sin prueba), pendiente (se pide ahora) o futura
    estado: str = ""
    prueba: Evidencia | None = None
    razon: str = ""


@dataclass
class Calculo:
    estado: str
    periodos: list[Periodo] = field(default_factory=list)
    #: los que vencieron sin prueba después de la última vez que se hizo
    atrasos: list[Periodo] = field(default_factory=list)
    #: la edición en curso: la que se pide ahora, la última atrasada o la próxima
    edicion: Periodo | None = None
    #: la última vez que se hizo
    ultima: Evidencia | None = None
    #: el último periodo saltado desde entonces
    saltado: Periodo | None = None


def _mas(d: Dia, n: int) -> Dia:
    return d + _dt.timedelta(days=n)


def _ventana(c: Cada, d: Dia) -> tuple[str, Dia, Dia, Dia]:
    """El periodo en que cae `d`: (su clave, el día en que toca, el último a tiempo, el último cuya prueba es de este)."""
    if c.tipo == "habil":
        while d.weekday() > 4:
            d = _mas(d, -1)
        return d.isoformat(), d, d, _mas(d, 2 if d.weekday() == 4 else 0)
    if c.tipo == "dia":
        d = _mas(d, -((d.weekday() - c.n) % 7))
        return d.isoformat(), d, d, _mas(d, 6)
    if c.tipo == "semana":
        lunes = _mas(d, -d.weekday())
        año, semana, _ = lunes.isocalendar()
        return f"{año}-W{semana:02d}", lunes, _mas(lunes, 6), _mas(lunes, 6)
    meses = 1 if c.tipo == "mes" else 3
    primero = (d.month - 1) // meses * meses + 1
    a = _dt.date(d.year, primero, 1)
    b = _mas(_dt.date(d.year + (primero + meses > 12), (primero + meses - 1) % 12 + 1, 1), -1)
    return (f"{d.year}-{d.month:02d}" if meses == 1 else f"{d.year}-T{(primero + 2) // 3}"), a, b, b


def _es_su_prueba(c: Cada, toca: Dia, fin: Dia, e: Evidencia) -> bool:
    if e.a == e.b:
        return toca <= e.a <= fin
    if c.tipo not in VENTANAS:
        return e.a <= toca <= e.b
    # una semana es del mes en que cae su mitad, como en la norma ISO; una más larga que la ventana la cubre
    return (e.a <= toca and fin <= e.b) or toca <= _mas(e.a, (e.b - e.a).days // 2) <= fin


def _del_calendario(c: Cada, a: Dia, b: Dia | None, evidencias, saltos, parados, hoy: Dia, abierta: bool) -> list[Periodo]:
    salida: list[Periodo] = []
    clave, toca, vence, fin = _ventana(c, a)
    while True:
        # uno de un día, desde el primero que toque; una ventana ya empezada se pide igual: todavía queda
        if vence >= a:
            if b is not None and vence >= b:
                return salida  # seguía corriendo cuando cambió la cadencia: lo pide la nueva
            e = next((x for x in evidencias if _es_su_prueba(c, toca, fin, x)), None)
            p = Periodo(clave, toca, vence)
            p = (replace(p, estado="hecha", prueba=e) if e else replace(p, estado="saltada", razon=saltos[clave]) if clave in saltos
                 else replace(p, estado="pausada") if parados(vence)
                 else replace(p, estado="falta" if vence < hoy else "pendiente" if toca <= hoy else "futura"))
            salida.append(p)
            if toca > hoy and (p.estado == "futura" or abierta):
                return salida
        clave, toca, vence, fin = _ventana(c, _mas(fin, 1))


def _de_la_ultima(n: int, a: Dia, b: Dia | None, evidencias, saltos, ps: list[Pausa], hoy: Dia) -> list[Periodo]:
    """Los de «N días»: cada uno vence N días después de la última prueba; el primero, el día en que empieza a regir."""
    salida: list[Periodo] = []
    antes = [e.a for e in evidencias if e.a < a]
    suyas = sorted((e for e in evidencias if e.a >= a and (b is None or e.a < b)), key=lambda e: e.a)
    debida = max(a, _mas(max(antes), n)) if antes else a
    while True:
        while (clave := debida.isoformat()) in saltos:
            salida.append(Periodo(clave, debida, debida, "saltada", razon=saltos[clave]))
            debida = _mas(debida, n)
        if suyas:
            e = suyas.pop(0)
            salida.append(Periodo(clave, debida, debida, "hecha", e))
            debida = _mas(e.a, n)
            continue
        pausa = next((p for p in ps if p.desde <= debida and (p.hasta is None or debida < p.hasta)), None)
        if pausa is None:
            break
        if pausa.hasta is None:
            salida.append(Periodo(clave, debida, debida, "pausada"))
            return salida
        debida = pausa.hasta  # le tocaba en la pausa: se pide al volver
    if b is None or debida < b:
        salida.append(Periodo(clave, debida, debida, "falta" if debida < hoy else "pendiente" if debida == hoy else "futura"))
    return salida


def _empieza(r: Rutina, evidencias, hoy: Dia) -> Dia:
    """Desde cuándo se pide: `desde`; sin él, el primer día de su historia o de sus pruebas; sin nada, hoy."""
    dicho = _fecha(r.desde) if r.desde else None
    return dicho or min([*(d for d, _, _ in _lineas(r)), *(e.a for e in evidencias)], default=hoy)


def calcular(r: Rutina, evidencias: list[Evidencia], hoy: Dia, *, se_comprueba: bool = True) -> Calculo:
    """Cómo está la rutina hoy. `evidencias`: las pruebas que se encontraron (las marcas a mano las pone esta función).
    `se_comprueba`: si su prueba se pudo mirar; si no, no se le cuenta ningún atraso."""
    evidencias = sorted({*evidencias, *marcas(r)}, key=lambda e: (e.a, e.b, e.ver))
    inicio, ps, saltos = _empieza(r, evidencias, hoy), pausas(r), saltados(r)
    abierta = en_pausa(r)

    def parados(vence: Dia) -> bool:
        return any(p.desde <= vence and (p.hasta is None or vence < p.hasta) for p in ps)

    periodos: list[Periodo] = []
    cada = None
    for cada, a, b in tramos(r, inicio):
        if cada is None or cada.tipo == "calendario":
            continue
        periodos += (_de_la_ultima(cada.n, a, b, evidencias, saltos, ps, hoy) if cada.tipo == "dias"
                     else _del_calendario(cada, a, b, evidencias, saltos, parados, hoy, abierta is not None))
    calculable = cada is not None and cada.tipo != "calendario"

    # una edición futura que ya está (el plan de mañana) no salda la de hoy
    hechas = [i for i, p in enumerate(periodos) if p.estado == "hecha" and min(p.toca, p.prueba.a) <= hoy]
    desde_la_ultima = periodos[hechas[-1] + 1:] if hechas else periodos
    # hacerla salda lo que faltaba de antes de esa prueba; no lo que venció después, aunque la cadencia haya cambiado entre medio
    saldado = max((periodos[i].prueba.b for i in hechas), default=None)
    faltan = [p for p in periodos if p.estado == "falta" and (saldado is None or p.vence >= saldado)]
    ahora = next((p for p in reversed(desde_la_ultima) if p.estado == "pendiente"), None)
    proxima = next((p for p in desde_la_ultima if p.estado == "futura"), None)
    ya = [e for e in evidencias if e.a <= hoy]
    c = Calculo("", periodos, faltan, ahora or (faltan[-1] if faltan else None) or proxima, ya[-1] if ya else None,
                next((p for p in reversed(desde_la_ultima) if p.estado == "saltada"), None))
    sin = "sinprueba" if not r.prueba.strip() else "" if se_comprueba and calculable else "sincomprobar"
    if sin:
        c.atrasos = []
    domingo = _mas(hoy, 6 - hoy.weekday())
    c.estado = ("atrasada" if c.atrasos else "pausada" if abierta else "porempezar" if inicio > hoy else sin if sin
                else (cada.tipo if cada.tipo in VENTANAS else "hoy") if ahora
                # lo de cada día, hecho hoy, está al día: que mañana vuelva a tocar no es algo de esta semana
                else "semana" if proxima and proxima.toca <= domingo and (cada.tipo == "dia" or cada.tipo == "dias" and cada.n > 1) else "aldia")
    return c


def en_palabras(p: Periodo) -> str:
    """Un periodo como se dice: «lunes 28 de diciembre», «semana del 28 de diciembre», «diciembre de 2026»."""
    dia = f"{p.toca.day} de {MESES[p.toca.month - 1]}"
    if "W" in p.clave:
        return f"semana del {dia}"
    if "T" in p.clave:
        return f"{p.clave[-1]}.º trimestre de {p.toca.year}"
    return f"{MESES[p.toca.month - 1]} de {p.toca.year}" if len(p.clave) == 7 else f"{DIAS[p.toca.weekday()]} {dia}"


# ── las acciones ──

def _limpio(texto) -> str:
    return " ".join(str(texto or "").split())


def _con_linea(r: Rutina, dia: Dia, que: str, dice: str = "", **campos) -> Rutina:
    return r.model_copy(update={**campos, "historia": [*r.historia, f"{dia.isoformat()} [{que}]{f' {dice}' if dice else ''}"]})


def marcar(r: Rutina, dia: str = "", nota: str = "", *, reloj=None) -> Rutina:
    """Se hizo: queda en su historia. Solo si no dice con qué se prueba."""
    if r.prueba.strip():
        raise ErrorDeAccion(f"«{r.nombre or r.id}» no se marca a mano: se sabe por su prueba ({la_prueba(r.prueba).texto}). Si no "
                            "aparece, lo que falta es la prueba; si no sirve, cámbiala (editar)")
    hoy = _hoy(reloj)
    cual = _fecha(dia) if _limpio(dia) else hoy
    if cual is None:
        raise ErrorDePedido(f"fecha inválida: {dia} (AAAA-MM-DD)")
    if cual > hoy:
        raise ErrorDePedido(f"{cual} todavía no llega")
    if any(e.a == cual for e in marcas(r)):
        raise ErrorDeAccion(f"ya está marcada el {cual}")
    return _con_linea(r, cual, "hecha", f"a mano · {_limpio(nota)}" if _limpio(nota) else "a mano")


def saltar(r: Rutina, periodo: str, razon: str = "", *, reloj=None) -> Rutina:
    """Un periodo que no se va a hacer, con su razón: no cuenta como atraso."""
    periodo, razon = _limpio(periodo), _limpio(razon)
    if not periodo:
        raise ErrorDePedido("¿qué periodo se salta?")
    if not razon:
        raise ErrorDePedido("saltar un periodo lleva su razón (razon): es lo que lo distingue de uno que no se hizo")
    if periodo in saltados(r):
        raise ErrorDeAccion(f"{periodo} ya está saltado: {saltados(r)[periodo]}")
    return _con_linea(r, _hoy(reloj), "saltada", f"{periodo} · {razon}")


def pausar(r: Rutina, razon: str = "", *, reloj=None) -> Rutina:
    """Deja de pedirse hasta que se reanude. Lo que ya estaba atrasado lo sigue estando."""
    if p := en_pausa(r):
        raise ErrorDeAccion(f"ya está en pausa desde el {p.desde}")
    return _con_linea(r, _hoy(reloj), "pausada", _limpio(razon))


def reanudar(r: Rutina, nota: str = "", *, reloj=None) -> Rutina:
    """Vuelve a pedirse desde hoy; lo que tocaba durante la pausa no se debe."""
    if en_pausa(r) is None:
        raise ErrorDeAccion("no está en pausa")
    return _con_linea(r, _hoy(reloj), "reanudada", _limpio(nota))


def editar(r: Rutina, nota: str = "", *, reloj=None, **campos) -> Rutina:
    """Cambiar sus campos (nombre, cada, quien, prepara, prueba, mundo, desde). Una cadencia nueva rige desde hoy."""
    if raros := sorted(set(campos) - set(CAMPOS)):
        raise ErrorDePedido(f"una rutina no tiene {', '.join(raros)}: {', '.join(CAMPOS)}")
    nuevos = {k: v for k, x in campos.items() if (v := _limpio(x)) != getattr(r, k)}
    if "nombre" in nuevos and not nuevos["nombre"]:
        raise ErrorDePedido("una rutina lleva nombre")
    if "cada" in nuevos:
        la_cadencia(nuevos["cada"])
    if nuevos.get("desde") and _fecha(nuevos["desde"]) is None:
        raise ErrorDePedido(f"fecha inválida: {nuevos['desde']} (AAAA-MM-DD)")
    if (p := la_prueba(nuevos.get("prueba", ""))) and p.problema and p.clase not in TODAVIA_NO:
        raise ErrorDePedido(p.problema)
    hoy, cola = _hoy(reloj), f" · {_limpio(nota)}" if _limpio(nota) else ""
    if "cada" in nuevos:
        r = _con_linea(r, hoy, "cadencia", f"{r.cada or '—'} → {nuevos['cada']}, desde {hoy}{cola}", cada=nuevos.pop("cada"))
        cola = ""
    if nuevos:
        r = _con_linea(r, hoy, "cambio", ", ".join(f"{k}: {getattr(r, k) or '—'} → {v or '—'}" for k, v in nuevos.items()) + cola, **nuevos)
    return r


ACCIONES = {"marcar": marcar, "saltar": saltar, "pausar": pausar, "reanudar": reanudar, "editar": editar}
