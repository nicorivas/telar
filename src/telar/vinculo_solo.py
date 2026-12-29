"""Vincular solo, a su unidad, un hilo que quedó suelto cuando no hay duda de cuál es, y proponerla cuando la hay.

Un hilo que se abre suelto («nuevo hilo», una pregunta que creció) no es de ningún proyecto hasta que alguien lo vincula. Casi
siempre se nota de cuál es: por dónde corre, o por lo que escribe.

**A quién se mira.** A un hilo suelto de esta máquina: qué es suelto, y a qué unidad cae una ruta, lo dice
telar.hilo_proyecto. De esos (`por_que_no`), a uno sin carpeta y con una conversación anotada, que no cuelgue de otro hilo ni
trabaje en su propia rama. Tampoco al que la persona desvinculó: eso ya lo decidió ella.

**El que tiene una carpeta que ya no existe** (`_perdido`), porque su unidad se movió con `git mv`: si el historial del
repositorio dice adónde (telar.carpeta_movida) y ahí hay una unidad, se vincula a ella. Conserva el hilo del que cuelga. Si no
se puede saber, queda suelto: «su carpeta ya no existe».

**De qué unidad es** uno sin carpeta (`decidir`):

- por su carpeta: donde corre está dentro de una unidad del perfil (la más honda que la contiene);
- por lo que escribe: de sus últimas escrituras (`ULTIMAS`), al menos `[hilos] vincular_escrituras`, y
  `[hilos] vincular_porcentaje` de cada 100 en la misma unidad. Una escritura es un archivo que su agente editó o creó con sus
  herramientas de archivos, como queda en su conversación (telar.sin_subir), también lo de sus subagentes. No es leer, ni lo
  que hizo un comando de shell. Lo escrito fuera de toda unidad cuenta en contra; lo que va a una carpeta temporal o a la
  del agente, no cuenta. Como se lee de la conversación, vale también lo que escribió antes de que esto existiera.

**Hay duda**, y entonces no se vincula y queda una **propuesta** (`propuesta` en `telar hilos --json`; `telar hilo vincular
--propuesto` la acepta), si las escrituras se reparten y una unidad junta al menos un tercio; si corre en una y escribe en
otra; si vincularlo haría arrancar a su agente en otra carpeta, donde su conversación podría no retomarse (`[agente] carpeta
= "hilo"`); o si lo abrió un periódico y la unidad no tiene hilo: una corrida no pasa a ser el hilo de un proyecto sin que
alguien lo diga.

**Cómo queda**, con la regla de `telar hilo migrar` (telar.jerarquia) y el hilo de cada unidad según telar.hilo_unidad: si la
unidad ya tiene el suyo, este cuelga de él; si no, pasa a serlo.

**Se ve y se deshace.** Lo anotado vive en `vinculos-solos.json` del estado, por hilo: {puesto, propuesta, no, historia}. `telar
hilo ver` muestra la historia («vinculado solo a proyectos/faro, porque …»). `telar hilo desvincular` le quita la carpeta, lo
suelta del hilo del que quedó colgando, y lo marca (`no`): no se vuelve a vincular ni a proponer hasta que la persona lo
vincule a mano. `[hilos] vincular_solo = false` apaga todo esto.

Lo hace el nodo, a lo más uno por vuelta, para que el siguiente ya vea quién es el hilo de la unidad.

    from telar import vinculo_solo
    vinculo_solo.mirar(ctx, tel)       # el paso del nodo: lo que pasó, una línea por hilo
    vinculo_solo.explicar(ctx, tel)    # qué haría, sin tocar nada (`telar hilo dormir --seco`)
"""

from __future__ import annotations

import tempfile
import time
from collections import Counter
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

#: cuántas escrituras se miran, las últimas: en qué está el hilo, y no en qué anduvo hace un mes
ULTIMAS = 50
#: cuántas de sus conversaciones se leen, las últimas (una por cada `/clear`)
CONVERSACIONES = 3
#: qué parte de las escrituras tiene que juntar una unidad para proponerla
PROPONE = 1 / 3
#: cada cuánto se vuelve a mirar a uno que no escribió nada nuevo (segundos): las unidades y los otros hilos cambian
CADA = 10 * 60
#: cuántas líneas de historia se guardan por hilo
HISTORIA = 20


@dataclass
class Decision:
    """Qué le toca a un hilo sin carpeta."""

    hilo: str
    #: vincular | proponer | nada
    accion: str = "nada"
    unidad: str = ""
    motivo: str = ""
    #: el hilo de la unidad, del que colgaría; "" si pasa a serlo él
    padre: str = ""
    #: la carpeta que tiene hoy, si ya no existe o no es de ninguna unidad; "" si no tiene
    de: str = ""

    def json(self) -> dict:
        return {"hilo": self.hilo, "accion": self.accion, "unidad": self.unidad, "padre": self.padre, "motivo": self.motivo,
                "de": self.de}


# ── lo anotado ───────────────────────────────────────────────────────────────

def _ahora() -> str:
    return datetime.now().isoformat(timespec="seconds")


def todos(est) -> dict[str, dict]:
    """hilo → lo anotado: `puesto` {unidad, motivo, cuando, solo, padre, antes}, `propuesta` {unidad, motivo, cuando}, `no`
    (cuándo se desvinculó) e `historia` [{cuando, que}]."""
    try:
        d = est._leer("vinculos_solos", {})
    except Exception:  # noqa: BLE001 - sin poder leerlo, nada anotado
        return {}
    return {h: r for h, r in d.items() if isinstance(h, str) and isinstance(r, dict)} if isinstance(d, dict) else {}


def _cambiar(est, hilo: str, que: str = "", **campos) -> None:
    """Pone esos campos en lo anotado de `hilo` (None quita uno) y suma `que` a su historia."""
    def cambio(d):
        r = d.get(hilo) if isinstance(d.get(hilo), dict) else {}
        for clave, valor in campos.items():
            if valor is None:
                r.pop(clave, None)
            else:
                r[clave] = valor
        if que:
            r["historia"] = [*(r.get("historia") or []), {"cuando": _ahora(), "que": que}][-HISTORIA:]
        if r:
            d[hilo] = r
        else:
            d.pop(hilo, None)

    est._actualizar("vinculos_solos", cambio, {})


def _publico(d) -> dict | None:
    return {k: str(d.get(k) or "") for k in ("unidad", "motivo", "cuando")} if isinstance(d, dict) and d.get("unidad") else None


def json_propuesta(registro: dict | None, vinculado: bool) -> dict | None:
    """La unidad que telar propone para un hilo sin carpeta, {unidad, motivo, cuando}; None si ninguna."""
    return None if not registro or vinculado or registro.get("no") else _publico(registro.get("propuesta"))


def json_vinculado_solo(registro: dict | None, vinculo: str) -> dict | None:
    """Si su carpeta de hoy se la puso telar, {unidad, motivo, cuando}; None si no."""
    puesto = (registro or {}).get("puesto") or {}
    return _publico(puesto) if puesto.get("solo") and vinculo and vinculo == puesto.get("unidad") else None


def desvinculado(registro: dict | None, vinculado: bool) -> bool:
    """¿Se le quitó la carpeta? Con `telar hilo desvincular`, o de otra forma después de que telar se la puso."""
    r = registro or {}
    return bool(r.get("no") or (r.get("puesto") and not vinculado))


# ── lo que escribe ───────────────────────────────────────────────────────────

#: archivo de una conversación → (hasta qué byte se leyó, cuántas escrituras van, las últimas): lo escrito se lee una vez
_LEIDAS: dict[str, tuple[int, int, list[tuple[str, str]]]] = {}


def _leer(archivo: Path) -> tuple[int, list[tuple[str, str]]]:
    """Las escrituras de una conversación: cuántas van y las últimas, (cuándo, ruta). Lo que ya se leyó no se lee de nuevo."""
    from telar import sin_subir

    clave = str(archivo)
    hasta, van, suyas = _LEIDAS.get(clave, (0, 0, []))
    try:
        largo = archivo.stat().st_size
        if largo < hasta:
            hasta, van, suyas = 0, 0, []  # es otra: se reescribió
        if largo > hasta:
            with open(archivo, "rb") as f:
                f.seek(hasta)
                for linea in f:
                    if not linea.endswith(b"\n"):
                        break  # a medio escribir: la próxima vez
                    hasta += len(linea)
                    nuevas = sin_subir.escrituras(linea)
                    van += len(nuevas)
                    suyas = [*suyas, *nuevas][-ULTIMAS:]
    except OSError:
        return 0, []
    _LEIDAS[clave] = (hasta, van, suyas)
    return van, suyas


def escrituras(config, sesiones) -> tuple[int, list[Path]]:
    """Lo que escribió un hilo en sus últimas conversaciones y sus subagentes: cuántas veces, y las últimas `ULTIMAS` rutas, de
    esta máquina, en orden."""
    from telar import agente as mod_agente
    from telar import rutas

    if not config.agente.nombre:
        return 0, []
    agente = mod_agente.obtener(config.agente.nombre, config)
    van, todas = 0, []
    for sid in list(sesiones)[:CONVERSACIONES]:
        archivo = agente.archivo_de(sid)
        if archivo is None:
            continue
        for a in (archivo, *sorted((archivo.parent / sid / "subagents").glob("*.jsonl"))):
            n, suyas = _leer(a)
            van += n
            todas += suyas
    return van, [rutas.de_aqui(r) for _, r in sorted(todas, key=lambda x: x[0])[-ULTIMAS:]]


def _cuentan(config, escritas: list[Path]) -> list[Path]:
    """Las que dicen algo de en qué trabaja: sin las carpetas temporales ni la del agente (sus planes, su memoria)."""
    from telar import rutas
    from telar.jerarquia import _dentro, _resuelta

    raiz = _resuelta(Path(config.raiz))
    fuera = [_resuelta(p) for p in (Path(tempfile.gettempdir()), Path("/tmp"), Path("/var/tmp"), rutas.claude())]
    reales = [_resuelta(p) for p in escritas]
    return [p for p in reales if _dentro(p, raiz) or not any(_dentro(p, f) for f in fuera)]


# ── decidir ──────────────────────────────────────────────────────────────────

def por_que_no(ctx, tel, h, registro: dict | None, *, padres: dict, ramas: dict, sesiones: dict) -> str:
    """Por qué al hilo `h` (vestido, sin carpeta) no se le busca una; "" si se le busca."""
    from telar import efimeros

    if h.remoto or tel.estado.es_ajeno(h.nombre):
        return "vive en otra máquina (lo vincula la suya)"
    if h.archivado:
        return "archivado"
    if getattr(tel, "de_agente", {}).get(h.nombre, ("",))[0]:
        return "es de un agente residente"
    if efimeros.es(getattr(tel, "efimeros", {}).get(h.nombre)):
        return "es efímero: se cierra solo al terminar"
    if padre := padres.get(h.nombre, ""):
        from telar.estado import es_un_hilo

        if es_un_hilo(padre):
            return f"cuelga de «{padre}»"
    if h.nombre in ramas:
        return "trabaja en su propia rama"
    if desvinculado(registro, False):
        return "se desvinculó a mano"
    if not ctx.config.agente.nombre or not sesiones.get(h.nombre):
        return "no tiene una conversación anotada"
    return ""


def _cadena(vista: _Vista, ruta: Path) -> list[str]:
    """Las unidades que contienen `ruta`, de la más honda a la de más afuera."""
    salida, u = [], vista.unidad(ruta)
    while u and u not in salida:
        salida.append(u)
        u = vista.unidad((vista.raiz / u).parent)
    return salida


def _honda(unidad: str) -> int:
    return len(Path(unidad).parts)


def _de_donde(vista: _Vista, cwd: Path | None, escritas: list[Path]) -> tuple[str, str, str]:
    """(acción, unidad, motivo) según dónde corre un hilo y lo que escribe."""
    hilos = vista.ctx.config.hilos
    de_carpeta = vista.unidad(cwd) if cwd is not None else ""
    total = len(escritas)
    cuentas = Counter(u for p in escritas for u in _cadena(vista, p))
    clara = max((u for u, n in cuentas.items() if total >= hilos.vincular_escrituras and n * 100 >= hilos.vincular_porcentaje * total),
                key=_honda, default="")
    if de_carpeta:
        if clara and clara not in _cadena(vista, vista.raiz / de_carpeta) and de_carpeta not in _cadena(vista, vista.raiz / clara):
            return "proponer", clara, f"corre en {de_carpeta}, pero {cuentas[clara]} de {total} escrituras son en {clara}"
        return "vincular", de_carpeta, f"corre en {de_carpeta}"
    if clara:
        return "vincular", clara, f"{cuentas[clara]} de {total} escrituras son en {clara}"
    if total < hilos.vincular_escrituras:
        cuantas = {0: "no ha escrito ningún archivo", 1: "ha escrito 1 vez"}.get(total, f"ha escrito {total} veces")
        return "nada", "", f"no corre en una unidad y {cuantas} (hacen falta {hilos.vincular_escrituras})"
    if cuentas:
        u = max(cuentas, key=lambda u: (cuentas[u], _honda(u)))
        if cuentas[u] >= PROPONE * total:
            return "proponer", u, f"{cuentas[u]} de {total} escrituras son en {u}"
    return "nada", "", f"sus {total} escrituras se reparten, o no son de ninguna unidad"


class _Vista:
    """Lo caro de decidir (las unidades del perfil, el hilo de cada una), leído una vez."""

    def __init__(self, ctx, tel) -> None:
        self.ctx, self.tel = ctx, tel
        self.raiz = Path(ctx.config.raiz)
        self._de_ruta = self._candidatos = None

    def unidad(self, ruta: Path) -> str:
        """La unidad a la que cae una ruta absoluta; "" si a ninguna. La raíz no es la de nadie: ahí corre cualquiera."""
        if self._de_ruta is None:
            from telar import hilo_proyecto

            self._de_ruta = hilo_proyecto.de_ruta(self.ctx, self.tel.estado)
        u = self._de_ruta(ruta)
        return "" if u == "." else u

    def de_unidad(self, unidad: str) -> tuple[str, str]:
        """(su hilo de proyecto, qué falta saber): los dos vacíos si no tiene."""
        from telar import hilo_unidad

        if self._candidatos is None:
            self._candidatos = hilo_unidad.candidatos(self.ctx, self.tel)
        suyos = self._candidatos.get(unidad, [])
        if (c := next((c for c in suyos if not c.sabido), None)) is not None:
            return "", f"falta saber cómo está «{c.hilo}», de {c.maquina}, que también puede ser el de esa unidad"
        pm = hilo_unidad._primero(self.ctx, suyos)
        return (pm.hilo if pm is not None else ""), ""


def _cambia_de_carpeta(ctx, cwd: Path | None, unidad: str) -> str:
    """Dónde arrancaría su agente vinculado a `unidad`, si no es donde corre (o donde arrancaría hoy); "" si es la misma."""
    from telar import hilo_unidad
    from telar.agente import lanzar
    from telar.jerarquia import _resuelta

    antes, despues = (lanzar.carpeta(ctx.config, None), lanzar.carpeta(ctx.config, hilo_unidad.carpeta(ctx.config, Path(ctx.config.raiz) / unidad)))
    if antes is None or despues is None or _resuelta(antes) == _resuelta(despues):
        return ""
    return "" if cwd is not None and _resuelta(cwd) == _resuelta(despues) else str(despues)


def decidir(ctx, tel, h, vista: _Vista, *, sesiones=()) -> Decision:
    """Lo que le toca al hilo `h`, que nada de `por_que_no` descarta. No cambia nada."""
    from telar.estado import POR_PERIODICO
    from telar.jerarquia import _resuelta

    cwd = _resuelta(h.ruta) if h.ruta is not None and tel.vivo(h) else None
    _, escritas = escrituras(ctx.config, sesiones)
    accion, unidad, motivo = _de_donde(vista, cwd, _cuentan(ctx.config, escritas))
    d = Decision(h.nombre, accion, unidad, motivo)
    if accion == "nada":
        return d
    d.padre, falta = vista.de_unidad(unidad)
    if accion == "proponer":
        return d
    if falta:
        return Decision(h.nombre, "nada", unidad, f"{motivo}; {falta}")
    if donde := _cambia_de_carpeta(ctx, cwd, unidad):
        d.accion, d.motivo = "proponer", f"{motivo}; vincularlo haría arrancar a su agente en {donde}"
    elif not d.padre and str((tel.estado.abiertos_por().get(h.nombre) or {}).get("por") or "").startswith(POR_PERIODICO):
        d.accion, d.motivo = "proponer", f"{motivo}; lo abrió un periódico y la unidad no tiene hilo"
    return d


def _perdido(vista: _Vista, hilo: str, de: str) -> Decision:
    """Lo que le toca a uno cuya carpeta, `de`, ya no existe: la unidad a la que se movió, si se sabe."""
    from telar import carpeta_movida

    nueva = carpeta_movida.adonde(vista.raiz / de)
    if nueva is None:
        return Decision(hilo, motivo=f"su carpeta ya no existe: {de}", de=de)
    unidad = vista.unidad(nueva)
    if not unidad:
        return Decision(hilo, motivo=f"su carpeta ya no existe: {de} se movió a {nueva}, que no es de ninguna unidad", de=de)
    motivo = f"su carpeta, {de}, se movió ahí"
    padre, falta = vista.de_unidad(unidad)
    if falta:
        return Decision(hilo, "nada", unidad, f"{motivo}; {falta}", de=de)
    # si la unidad nueva no tiene hilo, lo será el que era el de la carpeta vieja: los otros cuelgan de él
    padre = padre or vista.de_unidad(de)[0]
    if padre == hilo or vista.tel.estado.padres().get(hilo):
        padre = ""
    # dónde arrancaría su agente no se pregunta: donde arrancaba ya no está
    return Decision(hilo, "vincular", unidad, motivo, padre, de)


def _de_uno(ctx, tel, h, vista: _Vista, *, de: str, sesiones: dict) -> Decision:
    return _perdido(vista, h.nombre, de) if de else decidir(ctx, tel, h, vista, sesiones=sesiones.get(h.nombre, ()))


def _por_mirar(ctx, tel) -> list[tuple[object, str, str]]:
    """Los hilos de aquí, sin archivar, sin carpeta o con una que no existe: (hilo, por qué no se lo mira ("" si se lo mira), esa
    carpeta). Barato: no recorre las unidades, así que falta ver cuáles son sueltos (telar.hilo_proyecto)."""
    est = tel.estado
    vinculos, padres, ramas, sesiones, anotados = est.vinculos(), est.padres_efectivos(), est.ramas(), est.sesiones(), todos(est)
    archivados = est.archivados()
    salida, ya = [], set()
    for h in tel.hilos:
        de = vinculos.get(h.nombre, "")
        if h.nombre in ya or h.nombre in archivados or h.remoto or (de and (Path(ctx.config.raiz) / de).exists()):
            continue
        ya.add(h.nombre)
        if de:
            porque = ("vive en otra máquina (lo vincula la suya)" if est.es_ajeno(h.nombre)
                      else "trabaja en su propia rama" if h.nombre in ramas else "")
        else:
            porque = por_que_no(ctx, tel, h, anotados.get(h.nombre), padres=padres, ramas=ramas, sesiones=sesiones)
        salida.append((h, porque, de))
    return salida


def _sueltos(ctx, tel, vista: _Vista) -> list[str]:
    """Los que no son de ninguna unidad (telar.hilo_proyecto), y los que son de una por el hilo del que cuelgan pero tienen una
    carpeta propia que ya no existe."""
    from telar import hilo_proyecto

    vinculos, de_agente, salida = tel.estado.vinculos(), getattr(tel, "de_agente", {}), []
    for n, d in hilo_proyecto.de_todos(ctx, tel).items():
        de = vinculos.get(n, "")
        if d["sin_proyecto"] or (de and n not in de_agente and not (vista.raiz / de).exists() and not vista.unidad(vista.raiz / de)):
            salida.append(n)
    return salida


def explicar(ctx, tel) -> list[Decision]:
    """Qué haría con cada hilo suelto de aquí (`_sueltos`), y por qué. No cambia nada."""
    est = getattr(tel, "estado", None)
    if est is None:
        return []
    vista, sesiones, vinculos = _Vista(ctx, tel), est.sesiones(), est.vinculos()
    aparte = {h.nombre for h in tel.hilos if h.remoto} | set(est.archivados())
    por_mirar = {h.nombre: (h, motivo, de) for h, motivo, de in _por_mirar(ctx, tel)}
    salida = []
    for n in _sueltos(ctx, tel, vista):
        if n in aparte:
            continue
        if n not in por_mirar:
            de = vinculos.get(n, "")
            salida.append(Decision(n, motivo=f"su carpeta, {de}, no es de ninguna unidad", de=de))
            continue
        h, motivo, de = por_mirar[n]
        if not ctx.config.hilos.vincular_solo:
            motivo = motivo or "vincular_solo = false"
        salida.append(Decision(n, motivo=motivo, de=de) if motivo else _de_uno(ctx, tel, h, vista, de=de, sesiones=sesiones))
    return salida


# ── vincular, proponer y deshacer ────────────────────────────────────────────

def vincular(est, d: Decision, *, solo: bool = True) -> str:
    """Le pone a `d.hilo` su carpeta y, si la unidad tiene hilo, lo cuelga de él. `solo`: lo decidió telar; si no, la persona
    aceptó la propuesta. Devuelve lo que pasó, en una línea; RuntimeError si entretanto cambió y ya no corresponde."""
    from telar import jerarquia

    with est.bajo_candado():
        if est.vinculos().get(d.hilo, "") != d.de:
            raise RuntimeError(f"«{d.hilo}» ya tiene carpeta")
        if solo and desvinculado(todos(est).get(d.hilo), False):
            raise RuntimeError(f"«{d.hilo}» se desvinculó a mano")
        antes = jerarquia._foto(est, d.hilo)
        # el que ya cuelga de otro (lo colgaron después de proponer) se queda donde está
        padre = d.padre if d.padre != d.hilo and not est.padres().get(d.hilo) else ""
        try:
            est.vincular(d.hilo, d.unidad)
            if padre:
                est.colgar(d.hilo, padre)
        except Exception as e:  # noqa: BLE001 - a medias no queda
            jerarquia._poner(est, d.hilo, antes, ("padre", "vinculo"))
            raise RuntimeError(f"no pude vincular a «{d.hilo}»: {e}") from e
        cola = f"cuelga de «{padre}»" if padre else "es el hilo de la unidad" if not est.padres().get(d.hilo) else ""
        que = f"{'vinculado solo' if solo else 'se aceptó la propuesta: vinculado'} a {d.unidad}, porque {d.motivo}" + (f"; {cola}" if cola else "")
        _cambiar(est, d.hilo, que, propuesta=None, no=None, puesto={
            "unidad": d.unidad, "motivo": d.motivo, "cuando": _ahora(), "solo": solo, "padre": padre, "antes": antes["padre"]})
    return f"«{d.hilo}» {que}" + (" (telar hilo desvincular lo deshace)" if solo else "")


def aceptar(ctx, tel, hilo: str) -> str:
    """Vincula `hilo` a la unidad que telar le propuso. RuntimeError si no tiene propuesta."""
    est = tel.estado
    p = json_propuesta(todos(est).get(hilo), bool(est.vinculos().get(hilo)))
    if p is None:
        raise RuntimeError(f"«{hilo}» no tiene una carpeta propuesta: telar hilo vincular <carpeta>")
    if not (Path(ctx.config.raiz) / p["unidad"]).exists():
        raise RuntimeError(f"la carpeta propuesta para «{hilo}» ya no existe: {p['unidad']}")
    padre, _ = _Vista(ctx, tel).de_unidad(p["unidad"])
    return vincular(est, Decision(hilo, "vincular", p["unidad"], p["motivo"], padre), solo=False)


def _soltar(est, hilo: str, puesto: dict) -> bool:
    """Le devuelve el padre que tenía antes de `puesto`, si todavía cuelga de donde quedó entonces."""
    from telar import jerarquia

    if not puesto.get("padre") or est._leer("padres", {}).get(hilo) != puesto["padre"]:
        return False
    jerarquia._poner(est, hilo, {"padre": puesto.get("antes")}, ("padre",))
    return True


def al_vincular(est, hilo: str, unidad: str) -> None:
    """La persona vinculó `hilo` a mano: lo que telar había anotado de él ya no vale, tampoco que se había desvinculado."""
    r = todos(est).get(hilo)
    if not r:
        return
    puesto = r.get("puesto") or {}
    if puesto and puesto.get("unidad") != unidad:
        _soltar(est, hilo, puesto)
    _cambiar(est, hilo, f"vinculado a mano a {unidad}", puesto=None, propuesta=None, no=None)


def al_desvincular(est, hilo: str) -> str:
    """La persona desvinculó `hilo`: se suelta del hilo del que quedó colgando al vincularse, y no se vuelve a vincular solo.
    Devuelve de quién se soltó ("" si de nadie)."""
    puesto = (todos(est).get(hilo) or {}).get("puesto") or {}
    suelto = puesto.get("padre", "") if _soltar(est, hilo, puesto) else ""
    _cambiar(est, hilo, "desvinculado a mano: no se vuelve a vincular solo", puesto=None, propuesta=None, no=_ahora())
    return suelto


# ── el paso del nodo ─────────────────────────────────────────────────────────

#: (estado, hilo) → (dónde corría, cuántas escrituras llevaba, cuándo se lo miró)
_MIRADOS: dict[tuple[str, str], tuple[str, int, float]] = {}


def mirar(ctx, tel, ahora: float | None = None, *, perfil=None) -> list[str]:
    """El paso del nodo, cada 30 s: vincula a lo más un hilo suelto, y deja (o retira) las propuestas de los demás.
    `perfil`: función que da el perfil de ahora (cuesta: se llama solo si hay a quién mirar). Devuelve lo que pasó."""
    ahora = ahora if ahora is not None else time.time()
    config, est = ctx.config, getattr(tel, "estado", None)
    if not config.hilos.vincular_solo or est is None or getattr(tel, "ciego", ""):
        return []
    sesiones, toca = est.sesiones(), []
    for h, motivo, de in _por_mirar(ctx, tel):
        clave = (str(config.estado), h.nombre)
        if motivo:
            continue
        firma = (de, 0) if de else (str(h.ruta or "") if tel.vivo(h) else "", escrituras(config, sesiones.get(h.nombre, ()))[0])
        donde, van, cuando = _MIRADOS.get(clave, ("", -1, 0.0))
        if (donde, van) == firma and 0 <= ahora - cuando < CADA:
            continue
        toca.append((h, de, clave, firma))
    if not toca:
        return []
    de_ahora = SimpleNamespace(config=config, raiz=config.raiz, perfil=perfil() if perfil is not None else ctx.perfil)
    vista, cambios = _Vista(de_ahora, tel), []
    sueltos = set(_sueltos(de_ahora, tel, vista))
    for h, de, clave, firma in toca:
        d = (_de_uno(de_ahora, tel, h, vista, de=de, sesiones=sesiones) if h.nombre in sueltos
             else Decision(h.nombre, motivo="ya es de una unidad", de=de))
        if d.accion == "vincular":
            try:
                return [*cambios, vincular(est, d)]  # uno por vuelta: el siguiente ya ve quién es el hilo de la unidad
            except RuntimeError as e:
                cambios.append(str(e))
        elif linea := _proponer(est, d):
            cambios.append(linea)
        _MIRADOS[clave] = (*firma, ahora)
    return cambios


def _proponer(est, d: Decision) -> str:
    """Deja la propuesta de `d`, o retira la que había si ya no hay ninguna. Una línea si cambió la unidad propuesta."""
    antes = (todos(est).get(d.hilo) or {}).get("propuesta") or {}
    if d.accion != "proponer":
        if antes:
            _cambiar(est, d.hilo, propuesta=None)
        return ""
    if (antes.get("unidad"), antes.get("motivo")) == (d.unidad, d.motivo):
        return ""
    otra = antes.get("unidad") != d.unidad
    que = f"se propone vincularlo a {d.unidad}: {d.motivo}"
    _cambiar(est, d.hilo, que if otra else "", propuesta={
        "unidad": d.unidad, "motivo": d.motivo, "cuando": _ahora() if otra else antes.get("cuando") or _ahora()})
    return f"«{d.hilo}»: {que} (telar hilo vincular --propuesto lo acepta)" if otra else ""
