"""La jerarquía de los hilos: los agentes residentes no tienen subhilos, y cada unidad tiene un hilo de proyecto (su PM)
que sí los tiene.

    AGENTES   Secretaría                          resuelve algo, se lo encarga a otro agente o le escribe al PM
    HILOS     Faro                                el hilo de proyecto de proyectos/faro: de primer nivel, sin padre
              └ Pintar la torre                   un trabajo particular suyo

Cuál es el hilo de una unidad lo dice telar.hilo_unidad. Aquí está de qué agente es un hilo (`dueno`) y la **migración** de
lo que se colgó de un agente antes de esta regla (`telar hilo migrar`): recorre los hijos de los agentes residentes y
propone, uno por uno y con su razón (`proponer`):

- **pm**: pasa a ser el hilo de su unidad, que no tiene otro. Se suelta de su agente y queda vinculado a ella. También el
  hilo que ya es el de su unidad y cuelga de otro hilo que no es un agente (lo abrió ese con `telar mensaje proyecto:…`): se
  suelta y queda de primer nivel, antes de colgar de él a los demás, así el que lo abrió puede pasar a ser su subhilo;
- **subhilo**: la unidad ya tiene su hilo (o lo va a tener: otro de estos), y pasa a colgar de él;
- **archivo**: no es de ninguna unidad (trabajo transversal del agente). Uno archivado queda tal cual; uno abierto o cerrado
  se archiva, y su conversación queda para retomarla;
- **no-calza**: lo que estas reglas no deciden, para preguntarlo;
- **alla**: uno de otra máquina que solo ella puede decidir (si su carpeta existe): allá se dice qué le toca;
- **despues**: se movería, pero ahora no se toca: trabaja, espera a la persona, tiene algo pendiente o depende de otro
  que no se puede mover todavía. `seria` dice qué le tocaría.

Su unidad es la de la carpeta a la que está vinculado, o la más honda que la contiene; la de un hijo con rama propia, la de
la carpeta de donde salió su worktree. Sin vínculo, la de la carpeta donde corre, si está abierto.

Aplicarla (`aplicar`) cambia solo los hilos de esta máquina: los de otra se listan con ella (`maquina`) y se migran allá, que
es la que guarda su registro. Las dos proponen el mismo hilo para cada unidad, porque lo que decide de cada uno lo dice la
suya, en su foto (telar.hilo_unidad.publicado); si la foto de una no lo trae, los de esa unidad quedan para después. Antes de tocar un hilo anota en `migracion-jerarquia.json`
del estado lo que tenía (su padre, su vínculo, si estaba archivado, si dormía); `deshacer` se lo devuelve. Nunca borra un
hilo ni una conversación.
"""

from __future__ import annotations

import dataclasses
import time
from collections import Counter
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

#: lo que se propone para un hilo, en el orden en que se muestra
PROPUESTAS = ("pm", "subhilo", "archivo", "no-calza", "alla", "despues")


@dataclass
class Fila:
    """Un hijo de un agente residente y lo que se propone para él."""

    hilo: str
    #: el hilo de agente del que cuelga, y la carpeta de ese agente
    padre: str
    agente: str
    #: su máquina, si vive en otra; "" si es de aquí
    maquina: str = ""
    #: abierto | dormido | cerrado | archivado
    estado: str = "cerrado"
    carpeta: str = ""
    unidad: str = ""
    propuesta: str = ""
    #: con «despues», lo que le tocaría
    seria: str = ""
    #: con «subhilo», el hilo de proyecto del que colgaría
    pm: str = ""
    #: si aplicarla le cambia algo (uno ya archivado que queda en el archivo, no)
    cambia: bool = False
    razon: str = ""
    #: al aplicar: si se hizo, y por qué no
    hecho: bool = False
    error: str = ""

    def pasa(self, propuesta: str, razon: str, *, pm: str = "", cambia: bool = True) -> None:
        self.propuesta, self.razon, self.pm, self.cambia = propuesta, razon, pm, cambia

    def espera(self, razon: str) -> None:
        self.seria, self.propuesta, self.cambia = self.propuesta, "despues", False
        self.razon = f"{razon} · {self.razon}" if self.razon else razon


# ── de qué agente es un hilo ─────────────────────────────────────────────────

def _suyos(agente, padres: dict[str, str]) -> set[str]:
    """Los hilos que son el agente: el de su nombre y los demás suyos que no cuelgan de él (un hijo que nació en su carpeta
    también está entre sus `hilos`)."""
    from telar import hijos

    base = {agente.nombre, agente.clave}
    return base | {h for h in agente.hilos if padres.get(h, "") not in base and not hijos.de(agente.nombre, h)}


def duenos(config, est) -> dict[str, object]:
    """hilo → su agente, de los hilos que son un agente residente (y no un hijo suyo)."""
    from telar import agentes as mod_agentes

    padres = est.padres_efectivos()
    salida: dict[str, object] = {}
    for a in mod_agentes.descubrir(config, est.vinculos()):
        for h in _suyos(a, padres):
            salida.setdefault(h, a)
    return salida


def dueno(config, est, hilo: str):
    """El agente residente (telar.agentes) que es `hilo`, o None si no es el de ninguno."""
    return duenos(config, est).get(hilo)


def sin_subhilos(config, est, hilo: str, unidad: str = "") -> str:
    """Por qué nadie puede colgar de `hilo`, y qué hacer en su lugar, si es el de un agente residente; "" si se puede.
    `unidad`: la carpeta del trabajo, si se sabe (para nombrar su hilo de proyecto)."""
    a = dueno(config, est, hilo)
    if a is None:
        return ""
    return (f"«{hilo}» es un agente residente ({a.clave}) y no tiene subhilos: escríbele al hilo del proyecto (telar mensaje "
            f"proyecto:{unidad or '<ruta>'} \"…\" --modo pedido; si todavía no tiene, telar dice cómo abrirle uno), o hazlo tú")


# ── proponer ─────────────────────────────────────────────────────────────────

def _resuelta(ruta: Path) -> Path:
    try:
        return ruta.expanduser().resolve()
    except OSError:
        return ruta


def _dentro(ruta: Path, de: Path) -> bool:
    return ruta == de or de in ruta.parents


class _Mapa:
    """Las unidades del perfil y las carpetas de los agentes, resueltas: de quién es una carpeta."""

    def __init__(self, ctx, agentes) -> None:
        from telar import lectura

        self.raiz = Path(ctx.config.raiz)
        self.unidades = {_resuelta(self.raiz / u): u for u in lectura.indice(ctx.perfil, self.raiz)}
        self.casas = [_resuelta(a.carpeta) for a in agentes]

    def ruta(self, crudo: str) -> Path:
        return _resuelta(Path(crudo) if crudo.startswith("/") else self.raiz / crudo)

    def unidad(self, ruta: Path) -> str:
        """La unidad más honda que es `ruta` o la contiene, o "". Dentro de la carpeta de un agente, solo una de ahí: el
        agente mismo no es un proyecto."""
        casa = next((c for c in self.casas if _dentro(ruta, c)), None)
        suyas = [u for u in self.unidades if _dentro(ruta, u) and (casa is None or (u != casa and _dentro(u, casa)))]
        return self.unidades[max(suyas, key=lambda u: len(u.parts))] if suyas else ""

    def de_agente(self, ruta: Path) -> bool:
        return any(_dentro(ruta, c) for c in self.casas)

    def contenidas(self, ruta: Path) -> list[str]:
        return sorted(rel for u, rel in self.unidades.items() if ruta in u.parents)


def _ubicar(f: Fila, mapa: _Mapa, vinculo: str, lugar: dict | None, cwd: Path | None) -> str:
    """Pone la unidad de `f`, o decide lo que no es de ninguna. Devuelve cómo se supo su unidad."""
    if lugar:
        # un hijo con rama: su worktree es una copia de la carpeta de donde salió
        origen = Path(str(lugar.get("desde") or ""))
        try:
            origen = origen / Path(str(lugar.get("carpeta") or "")).relative_to(str(lugar.get("ruta") or ""))
        except ValueError:
            pass
        f.unidad = mapa.unidad(_resuelta(origen))
        if f.unidad:
            return f"su rama salió de {f.unidad}"
        f.pasa("no-calza", f"trabaja en su propia rama ({lugar.get('rama', '')}), que no salió de la carpeta de una unidad",
               cambia=False)
        return ""
    if not vinculo:
        f.unidad = mapa.unidad(_resuelta(cwd)) if cwd is not None else ""
        if f.unidad:
            return f"sin vínculo, pero corre en {f.unidad}"
        _al_archivo(f, "no está vinculado a ninguna carpeta: trabajo transversal del agente")
        return ""
    ruta = mapa.ruta(vinculo)
    f.unidad = mapa.unidad(ruta)
    if f.unidad:
        return f"vinculado a {f.unidad}" if mapa.unidades.get(ruta) == f.unidad else f"su carpeta está dentro de {f.unidad}"
    if mapa.de_agente(ruta):
        _al_archivo(f, "su carpeta es la del agente: trabajo transversal")
    elif f.maquina:
        f.pasa("alla", f"su carpeta ({vinculo}) no es de ninguna unidad: si existe y qué hacer con él lo dice {f.maquina}",
               cambia=False)
    elif f.estado == "archivado" and not ruta.exists():
        _al_archivo(f, f"su carpeta ({vinculo}) ya no existe: no es de ninguna unidad")
    elif len(dentro := mapa.contenidas(ruta)) > 1:
        f.pasa("no-calza", f"su carpeta ({vinculo}) contiene {len(dentro)} unidades: no se sabe de cuál es", cambia=False)
    else:
        f.pasa("no-calza", f"su carpeta ({vinculo}) no es una unidad del perfil ni la de un agente", cambia=False)
    return ""


def _al_archivo(f: Fila, razon: str) -> None:
    if f.estado == "archivado":
        f.pasa("archivo", f"{razon}; ya está archivado", cambia=False)
    else:
        que = "se cierra su ventana y se archiva" if f.estado in ("abierto", "dormido") else "se archiva"
        f.pasa("archivo", f"{razon}; {que}, y su conversación queda para retomarla")


def _de_otra_maquina(ctx, est) -> dict[str, dict]:
    """hilo → {maquina, padre, vinculo, estado} de los que viven en otra, como los dice su máquina: en su foto, que está al
    día también de uno cerrado o archivado, o si no la hay, en lo que quedó en el bus de cuando estaba abierto."""
    from telar import hilo_unidad

    ajenos, de_foto, salida = est.ajenos(), hilo_unidad.fotos(ctx.config), {}
    for hilo, maquina in hilo_unidad.de_otras(ctx, est).items():
        r = ajenos.get(hilo, {})
        d = {"maquina": maquina, "padre": str(r.get("padre") or ""), "vinculo": str(r.get("vinculo") or "").strip(),
             "estado": "archivado" if r.get("archivado") is True else "dormido" if r.get("dormido") else "abierto"}
        if (filas := de_foto.get(maquina)) is not None:
            if (fila := filas.get(hilo)) is None:
                continue  # allá ya no está
            d["padre"] = str(fila.get("padre") or "")
            d["vinculo"] = (fila.get("unidad") or {}).get("vinculo") or d["vinculo"]
            d["estado"] = "archivado" if fila["archivado"] else "cerrado" if not fila.get("vivo") else \
                "dormido" if fila.get("dormido") else "abierto"
        salida[hilo] = d
    return salida


def _hijos_de_agentes(ctx, tel, de: dict[str, object], de_otra: dict[str, dict]) -> list[Fila]:
    """Los hilos que cuelgan de un agente: los de aquí que telar todavía conoce, y los de otra máquina que dice el bus.
    De uno que solo queda como nombre en el registro (sin ventana, carpeta, conversación ni archivo) no hay qué migrar."""
    from telar import hijos

    est = tel.estado
    padres = est.padres_efectivos()
    por_agente = {a.nombre: a for a in de.values()}
    sueltos = est.sueltos()

    def agente_de(hilo: str, padre: str):
        if hilo in de:
            return "", None
        if a := de.get(padre) or de.get(est.nombre_actual(padre) if padre else ""):
            return padre, a
        # «Secretaría › T454 …»: con ese nombre es hijo de su agente, aunque nadie haya anotado su padre (de uno de otra
        # máquina no se sabe si es eso o si allá se soltó: vale lo que ella dice)
        if not padre and hilo not in sueltos and hilo not in de_otra:
            return next(((n, a) for n, a in por_agente.items() if hijos.de(n, hilo)), ("", None))
        return "", None

    salida: dict[str, Fila] = {}
    for h in tel.hilos:
        if h.nombre in de_otra or h.remoto or h.nombre in salida:
            continue  # vive en otra máquina: su ventana de aquí solo lo muestra
        padre, a = agente_de(h.nombre, padres.get(h.nombre, ""))
        if a is None:
            continue
        if not tel.vivo(h):
            estado = "archivado" if h.archivado else "cerrado"
        else:
            estado = "dormido" if h.nombre in tel.dormidos else "abierto"
        salida[h.nombre] = Fila(h.nombre, padre, a.clave, estado=estado)
    for nombre, d in de_otra.items():
        padre, a = agente_de(nombre, d["padre"])
        if a is not None:
            salida[nombre] = Fila(nombre, padre, a.clave, maquina=d["maquina"], estado=d["estado"])
    return sorted(salida.values(), key=lambda f: f.hilo)


def proponer(ctx, tel=None, *, salvo=()) -> list[Fila]:
    """Los hijos de los agentes residentes, cada uno con lo que se propone para él. No cambia nada. `salvo`: los que quien
    revisa pidió dejar como están."""
    from telar import efimeros, hilo_unidad
    from telar import agentes as mod_agentes
    from telar.ordenes import _comun

    tel = tel if tel is not None else _comun.tejer(ctx, con_ficha=False)
    est, config = tel.estado, ctx.config
    de_otra = _de_otra_maquina(ctx, est)
    de = duenos(config, est)
    filas = _hijos_de_agentes(ctx, tel, de, de_otra)
    actuales = hilo_unidad.cual(ctx, tel)
    colgados = _pms_colgados(tel, actuales, de, de_otra, {f.hilo for f in filas})
    if not filas and not colgados:
        return []
    mapa = _Mapa(ctx, mod_agentes.descubrir(config))
    vinculos, ramas = est.vinculos(), est.ramas()
    como: dict[str, str] = {}
    for f in filas:
        h = tel.por_nombre(f.hilo)
        vinculo = de_otra[f.hilo]["vinculo"] if f.maquina else vinculos.get(f.hilo, "")
        f.carpeta = vinculo
        cwd = h.ruta if h is not None and f.estado in ("abierto", "dormido") and not f.maquina else None
        como[f.hilo] = _ubicar(f, mapa, vinculo, None if f.maquina else ramas.get(f.hilo), cwd)

    # las unidades, de a una: quién es su PM hoy y, si nadie, cuál de estos lo sería
    supuestos = hilo_unidad.candidatos(ctx, tel, {f.hilo: f.unidad for f in filas if f.unidad})
    por_unidad: dict[str, list[Fila]] = {}
    for f in filas:
        if f.unidad:
            por_unidad.setdefault(f.unidad, []).append(f)
    propios: dict[str, Fila] = {}  # unidad → el de estos que sería su PM
    for unidad, suyas in por_unidad.items():
        nombres = {f.hilo: f for f in suyas}
        pm = actuales.get(unidad)
        if pm is None or pm.hilo in nombres:
            pm = pm or hilo_unidad._primero(ctx, [c for c in supuestos.get(unidad, ()) if c.hilo in nombres])
        for f in suyas:
            supo = como[f.hilo]
            if pm is not None and pm.hilo == f.hilo:
                f.pasa("pm", f"{supo}, que no tiene otro hilo de proyecto")
                propios[unidad] = f
            elif pm is not None:
                donde = f" en {pm.maquina}" if pm.maquina else ""
                sera = " (que pasa a serlo)" if pm.hilo in nombres else ""
                f.pasa("subhilo", f"{supo}, cuyo hilo de proyecto es «{pm.hilo}»{donde}{sera}", pm=pm.hilo)
            elif f.hilo in ramas and not f.maquina:
                f.pasa("no-calza", f"{supo}, que no tiene hilo de proyecto, y uno con rama propia no puede serlo", cambia=False)
            elif efimeros.es(tel.efimeros.get(f.hilo)) and f.estado in ("abierto", "dormido"):
                f.pasa("archivo", f"{supo}, que no tiene hilo de proyecto")
                f.espera("es efímero: se cierra y se archiva solo al terminar")
            elif f.estado in ("abierto", "dormido"):
                f.pasa("no-calza", f"{supo}, que no tiene hilo de proyecto, y no puede serlo: está anotado como de un agente",
                       cambia=False)
            else:
                _al_archivo(f, f"{supo}, que no tiene hilo de proyecto, pero no tiene una conversación que retomar")

    # el hilo de una unidad que cuelga de otro hilo (no de un agente: ese ya está arriba) también queda de primer nivel
    for unidad, f in colgados.items():
        f.pasa("pm", f"es el hilo de proyecto de {unidad} y cuelga de «{f.padre}»: queda de primer nivel, sin padre")
        filas.append(f)
        por_unidad.setdefault(unidad, []).append(f)
        propios.setdefault(unidad, f)
    # de quién cuelga cada uno, y el de otra máquina, como lo dice ella; los que pasan a PM ya no cuelgan de nadie
    padres = {**est.padres_efectivos(), **{h: d["padre"] for h, d in de_otra.items()}}
    for f in filas:
        if f.propuesta == "pm" and f.cambia:
            padres.pop(f.hilo, None)
    dudosos = {u: c for u in por_unidad if (c := next((c for c in supuestos.get(u, ()) if not c.sabido), None)) is not None}
    ahora = time.time()
    mirar = _Mirar(ctx, tel, ahora)
    for f in filas:
        if f.propuesta == "subhilo" and _es_ancestro(padres, f.hilo, f.pm):
            f.pasa("no-calza", f"«{f.pm}», el hilo de proyecto de {f.unidad}, cuelga de él: moverlo haría un círculo", cambia=False)
        if f.propuesta == "pm" and not f.maquina and (donde := _otra_carpeta(ctx, f, mapa)):
            f.pasa("no-calza", f"vincularlo a {f.unidad} haría arrancar a su agente en otra carpeta ({donde}), donde su "
                               "conversación podría no retomarse", cambia=False)
        if not f.cambia:
            continue
        if f.unidad in dudosos:
            c = dudosos[f.unidad]
            f.espera(f"falta saber cómo está «{c.hilo}», que también puede ser el de esa unidad: la foto de {c.maquina} no lo "
                     "dice (¿un telar de antes?)")
        elif f.hilo in salvo:
            f.espera("se pidió dejarlo como está (--salvo)")
        elif not f.maquina and (motivo := mirar.por_que_no(f)):
            f.espera(motivo)
    # el que depende de uno que no se mueve todavía, tampoco: quedaría colgado de quien no es el PM
    for unidad, pm in propios.items():
        for f in por_unidad[unidad]:
            if f is pm or f.propuesta != "subhilo" or not f.cambia:
                continue
            if pm.propuesta != "pm":
                f.espera(f"primero tiene que pasar «{pm.hilo}» a ser el hilo de proyecto")
            elif pm.maquina and not f.maquina:
                f.espera(f"primero hay que migrar «{pm.hilo}» en {pm.maquina}, donde vive")
    return sorted(filas, key=lambda f: (bool(f.maquina), PROPUESTAS.index(f.propuesta), f.unidad, f.hilo))


def _pms_colgados(tel, actuales: dict, de: dict, de_otra: dict, ya: set[str]) -> dict[str, Fila]:
    """unidad → la fila de su hilo de proyecto, si es de esta máquina y cuelga de otro hilo que no es un agente (lo puso
    alguien, o lo abrió ese hilo: `telar mensaje proyecto:…`). Los que cuelgan de un agente ya son de `_hijos_de_agentes`
    (`ya`). Soltarlo va antes que colgar de él a los demás: si no, colgar al que lo abrió haría un círculo."""
    from telar.estado import es_un_hilo

    est = tel.estado
    padres, vinculos, salida = est.padres_efectivos(), est.vinculos(), {}
    for unidad, c in actuales.items():
        padre = padres.get(c.hilo, "")
        if c.maquina or c.hilo in de_otra or c.hilo in ya or not es_un_hilo(padre) or padre in de:
            continue
        h = tel.por_nombre(c.hilo)
        if h is None or not tel.vivo(h):
            estado = "archivado" if c.hilo in est.archivados() else "cerrado"
        else:
            estado = "dormido" if c.hilo in tel.dormidos else "abierto"
        salida[unidad] = Fila(c.hilo, padre, "", estado=estado, carpeta=vinculos.get(c.hilo, ""), unidad=unidad)
    return salida


def _es_ancestro(padres: dict[str, str], hilo: str, de: str) -> bool:
    """Si `de` cuelga, a cualquier altura, de `hilo`."""
    visto, x = set(), de
    while x and x not in visto:
        visto.add(x)
        x = padres.get(x, "")
        if x == hilo:
            return True
    return False


def _otra_carpeta(ctx, f: Fila, mapa: _Mapa) -> str:
    """Dónde arrancaría el agente de `f` vinculado a su unidad, si no es donde arranca hoy: su motor busca la conversación
    por la carpeta donde se abrió. "" si es la misma."""
    from telar.agente import lanzar

    if not ctx.config.agente.nombre or not f.carpeta:
        return ""  # sin vínculo ya corre en su unidad: vincularlo es lo que lo hace volver ahí

    def arranca(relativa: str) -> Path | None:
        carpeta = mapa.raiz / relativa
        return lanzar.carpeta(ctx.config, carpeta if carpeta.is_dir() else None)

    antes, despues = arranca(f.carpeta), arranca(f.unidad)
    return "" if antes is None or despues is None or _resuelta(antes) == _resuelta(despues) else str(despues)


class _Mirar:
    """Lo que protege a un hilo de moverse ahora. Lo caro (los procesos, quién mira qué) se lee una sola vez."""

    def __init__(self, ctx, tel, ahora: float) -> None:
        self.ctx, self.tel, self.ahora = ctx, tel, ahora
        self._comunes: tuple | None = None

    def observar(self, hilo: str):
        from telar import dormir

        if self._comunes is None:
            self._comunes = (dormir.procesos(), dormir.a_la_vista(self.ctx.config, self.tel, self.ahora))
        tabla, vistos = self._comunes
        return next(iter(dormir.observar(self.ctx.config, self.tel, self.ahora, tabla=tabla, vistos=vistos, solo=hilo,
                                         completo=True)), None)

    def por_que_no(self, f: Fila) -> str:
        """Por qué `f` no se toca ahora; "" si se puede. Ante la duda, no se toca."""
        from telar import dormir, efimeros
        from telar.modelo import Atencion
        from telar.ordenes import _comun

        tel, est = self.tel, self.tel.estado
        h = tel.por_nombre(f.hilo)
        archivar = f.propuesta == "archivo"
        if h is not None and tel.vivo(h):
            if h.atencion == Atencion.TRABAJANDO:
                return "está trabajando"
            if h.atencion == Atencion.ESPERA:
                return "te espera (preguntó algo)"
            if tel.operaciones.get(f.hilo):
                return "telar está operando su terminal"
            if archivar and efimeros.es(tel.efimeros.get(f.hilo)):
                return "es efímero: se cierra y se archiva solo al terminar"
            if archivar and _comun.json_hilo(h, tel, con_ficha=False)["sin_ver"]:
                return "terminó y no lo has visto"
            if archivar and (suyos := [x for x in est.hijos(f.hilo) if x in tel.vivos]):
                return f"tiene {len(suyos)} hilo(s) hijo(s) abierto(s)"
            if (archivar or f.estado != "dormido") and (motivo := self._ventana(f, dormir, archivar)):
                return motivo
        try:
            return efimeros.pendiente(self.ctx.config, est, f.hilo, {})
        except Exception:  # noqa: BLE001 - lo que no se pudo mirar, protege
            return "no se pudo mirar lo que tiene pendiente"

    def _ventana(self, f: Fila, dormir, archivar: bool) -> str:
        """Lo que dice su ventana. Para archivarlo (se cierra) se pide además que se pueda retomar y que nadie la mire."""
        if not self.ctx.config.agente.nombre:
            return "sin un agente configurado, su ventana es una shell: ciérrala tú" if archivar else ""
        o = self.observar(f.hilo)
        if o is None:
            return "su ventana no se pudo mirar"
        if archivar:
            if o.vista:
                return f"a la vista: {o.vista}"
            if not o.conversacion or o.archivo is None:
                return "no tiene una conversación en disco que retomar: cerrarlo la perdería"
            if o.dormido:
                return ""
        elif o.agente is None or o.paneles != 1:
            return ""  # una shell, o varios paneles: colgarlo de otro no la toca, y su agente no dice que trabaje
        # las reglas de quien duerme a los quietos, sin las que son solo para dormir
        return dormir.por_que_no(dataclasses.replace(
            o, archivado=False, siempre=False, conversacion=o.conversacion or "-", archivo=o.archivo or Path("-"),
            programado=o.programado if o.archivo is not None else ""), 0, self.ahora, forzar=True)


# ── aplicar y deshacer ───────────────────────────────────────────────────────

class ErrorDeMigracion(Exception):
    """No se puede migrar (o deshacer) ahora."""


#: lo que se le puede cambiar a un hilo, por separado: lo que alguien tocó después no se devuelve
CAMPOS = ("padre", "vinculo", "archivado")


def _foto(est, hilo: str) -> dict:
    """Lo que dice el estado de `hilo`, tal cual: `padre` es None si no hay nada anotado y "" si se soltó a mano."""
    return {"padre": est._leer("padres", {}).get(hilo), "vinculo": est._leer("vinculos", {}).get(hilo),
            "archivado": hilo in est._leer("archivados", []), "archivado_en": est._leer("archivados_en", {}).get(hilo)}


def _poner(est, hilo: str, foto: dict, campos=CAMPOS) -> None:
    def valor(nombre: str, v) -> None:
        est._actualizar(nombre, lambda d: d.pop(hilo, None) if v is None else d.__setitem__(hilo, v), {})

    with est.bajo_candado():
        if "padre" in campos:
            valor("padres", foto["padre"])
        if "vinculo" in campos:
            valor("vinculos", foto["vinculo"])
        if "archivado" in campos:
            (est.archivar if foto["archivado"] else est.desarchivar)(hilo)
            valor("archivados_en", foto["archivado_en"])


def _tejer(ctx):
    from telar.ordenes import _comun

    tel = _comun.tejer(ctx, con_ficha=False)
    if tel.ciego:
        # sin ver a tmux, todos parecen cerrados
        raise ErrorDeMigracion(f"no sé qué hilos están abiertos: {tel.ciego}")
    return tel


def aplicar(ctx, *, salvo=()) -> list[Fila]:
    """Propone de nuevo, con lo que hay ahora, y aplica lo de esta máquina que cambia algo. Un hilo que falla queda como
    estaba, con su `error`, y sigue con los demás."""
    tel = _tejer(ctx)
    filas = proponer(ctx, tel, salvo=salvo)
    pasada = {"id": datetime.now().isoformat(timespec="microseconds"), "cuando": datetime.now().isoformat(timespec="seconds")}
    # primero los que pasan a PM: los demás cuelgan de ellos
    caidos: set[str] = set()
    for f in sorted(filas, key=lambda f: PROPUESTAS.index(f.propuesta)):
        if not f.cambia or f.maquina:
            continue
        if f.pm in caidos:
            f.error = f"«{f.pm}» no pudo pasar a ser el hilo de proyecto"
            continue
        try:
            _aplicar_uno(ctx, tel, f, pasada)
            f.hecho = True
        except Exception as e:  # noqa: BLE001 - uno que falla no detiene a los demás
            f.error = str(e) or type(e).__name__
            if f.propuesta == "pm":
                caidos.add(f.hilo)
    return filas


def _anotar(est, pasada: dict, entrada: dict) -> None:
    """La entrada de un hilo en su pasada: una nueva, o la que ya estaba (por su hilo)."""
    def cambio(d):
        pasadas = d.setdefault("pasadas", [])
        suya = next((p for p in pasadas if p.get("id") == pasada["id"]), None)
        if suya is None:
            suya = {**pasada, "hilos": []}
            pasadas.append(suya)
        suya["hilos"] = [*(x for x in suya["hilos"] if x.get("hilo") != entrada["hilo"]), entrada]

    est._actualizar("jerarquia", cambio, {})


def _quitar(est, pasada: dict, hilo: str) -> None:
    def cambio(d):
        for p in d.get("pasadas", []):
            if p.get("id") == pasada["id"]:
                p["hilos"] = [x for x in p["hilos"] if x.get("hilo") != hilo]
        d["pasadas"] = [p for p in d.get("pasadas", []) if p.get("hilos")]

    est._actualizar("jerarquia", cambio, {})


def _aplicar_uno(ctx, tel, f: Fila, pasada: dict) -> None:
    from telar import dormir

    est = tel.estado
    if f.propuesta != "archivo":
        antes = _foto(est, f.hilo)
        despues = {**antes, "padre": f.pm} if f.propuesta == "subhilo" else {**antes, "padre": "", "vinculo": f.unidad}
        _anotar(est, pasada, {"hilo": f.hilo, "propuesta": f.propuesta, "unidad": f.unidad, "antes": antes, "despues": despues})
        try:
            _poner(est, f.hilo, despues, ("padre", "vinculo"))
        except Exception:
            _poner(est, f.hilo, antes, ("padre", "vinculo"))
            _quitar(est, pasada, f.hilo)
            raise
        return
    with dormir.candado(ctx.config):
        # todo de nuevo, justo antes: el nodo que duerme y la página que despierta no se cruzan
        h = tel.por_nombre(f.hilo)
        vivo = h is not None and tel.vivo(h)
        if vivo and (motivo := _Mirar(ctx, _tejer(ctx), time.time()).por_que_no(f)):
            raise ErrorDeMigracion(motivo)
        antes = _foto(est, f.hilo)
        ahora = datetime.now()
        despues = {**antes, "archivado": True, "archivado_en": ahora.isoformat(timespec="seconds")}
        entrada = {"hilo": f.hilo, "propuesta": f.propuesta, "unidad": f.unidad, "antes": antes, "despues": despues}
        if vivo:
            atencion, desde = est.atenciones().get(f.hilo, (None, None))
            # cómo se vuelve a abrir: dormida, como la dejaría telar.dormir (uno que ya dormía, con lo suyo)
            entrada["ventana"] = est.dormidos().get(f.hilo) or {
                "desde": ahora.isoformat(timespec="seconds"), "conversacion": (est.sesiones().get(f.hilo) or ("",))[0],
                "atencion": atencion.value if atencion else "", "tras": 0, "pedido": True,
                "atencion_desde": desde.isoformat(timespec="seconds") if desde else ""}
        _anotar(est, pasada, entrada)
        _poner(est, f.hilo, despues, ("archivado",))
        if not vivo:
            return
        try:
            tel.mux.cerrar(h.id)
        except Exception as e:
            _poner(est, f.hilo, antes, ("archivado",))
            _quitar(est, pasada, f.hilo)
            raise ErrorDeMigracion(f"no pude cerrar su ventana: {e}") from e
        est.olvidar_dormido(f.hilo)


def pasadas(est) -> list[dict]:
    """Las pasadas de la migración que no se han deshecho, la última primero."""
    d = est._leer("jerarquia", {})
    return [p for p in reversed(d.get("pasadas") or []) if isinstance(p, dict) and not p.get("deshecha")]


def deshacer(ctx, *, seco: bool = False) -> list[dict]:
    """Devuelve a cada hilo migrado lo que tenía: su padre, su vínculo, si estaba archivado, y la ventana del que se cerró
    (dormida: un ⏎ retoma su conversación). Lo que alguien le cambió después no se toca, y se dice (`quedan`). Con `seco`,
    solo lo dice. [{hilo, vuelve, quedan, ventana, error}]."""
    tel = _tejer(ctx)
    est = tel.estado
    salida = []
    for pasada in pasadas(est):
        completa = True
        for x in reversed(pasada.get("hilos") or []):
            if x.get("deshecho"):
                continue
            hilo = est.nombre_actual(x["hilo"])
            # con los nombres de hoy: un padre que se renombró sigue siendo el mismo
            hoy, antes, despues = _foto(est, hilo), *({**x[k], "padre": est.nombre_actual(x[k]["padre"]) if x[k]["padre"]
                                                      else x[k]["padre"]} for k in ("antes", "despues"))
            movidos = [c for c in CAMPOS if antes[c] != despues[c]]
            vuelven = [c for c in movidos if hoy[c] == despues[c]]
            r = {"hilo": hilo, "vuelve": vuelven, "quedan": [c for c in movidos if hoy[c] not in (antes[c], despues[c])],
                 "ventana": "", "error": ""}
            salida.append(r)
            if x.get("ventana") and hilo not in tel.vivos and hoy["archivado"] and "archivado" not in r["quedan"]:
                r["ventana"] = "dormida"
            if seco:
                continue
            try:
                if r["ventana"]:
                    _reabrir(ctx, tel, hilo, x["ventana"])
            except Exception as e:  # noqa: BLE001 - sin su ventana, lo demás vuelve igual: se retoma a mano
                r["ventana"], r["error"] = "", f"su ventana no se reabrió ({e}): telar hilo retomar «{hilo}»"
            try:
                _poner(est, hilo, antes, vuelven)
                _anotar(est, pasada, {**x, "deshecho": datetime.now().isoformat(timespec="seconds")})
            except Exception as e:  # noqa: BLE001 - uno que falla no detiene a los demás, y se puede volver a intentar
                completa, r["error"] = False, str(e) or type(e).__name__
        if completa and not seco:
            def cerrar(d, id=pasada["id"]):
                for p in d.get("pasadas", []):
                    if p.get("id") == id:
                        p["deshecha"] = datetime.now().isoformat(timespec="seconds")

            est._actualizar("jerarquia", cerrar, {})
    return salida


def _reabrir(ctx, tel, hilo: str, registro: dict) -> None:
    """La ventana de uno que la migración cerró, esperando como la de un dormido: su agente no arranca hasta que se lo
    despierte."""
    from telar import dormir
    from telar.agente import lanzar

    if tel.mux is None or not tel.viva:
        raise ErrorDeMigracion(tel.aviso or "la sesión no está viva")
    with dormir.candado(ctx.config):
        est = tel.estado
        carpeta = lanzar.carpeta(ctx.config, dormir._carpeta_hilo(ctx.config, est, hilo))
        try:
            desde = datetime.fromisoformat(str(registro.get("desde") or ""))
        except ValueError:
            desde = datetime.now()
        # antes de abrirla: el nodo, que mira cada 30 s, no la ve sin saber que duerme
        est.anotar_dormido(hilo, registro)
        try:
            tel.mux.crear_tab(hilo, ruta=carpeta if carpeta and Path(carpeta).is_dir() else None, foco=False,
                              comando=dormir.programa(hilo, desde=desde, conversacion=str(registro.get("conversacion") or ""),
                                                      tras=float(registro.get("tras") or 0), pedido=bool(registro.get("pedido"))))
            ventana, panel = dormir._panel_de(tel.mux, hilo)
        except Exception:
            est.olvidar_dormido(hilo)
            raise
        est.anotar_dormido(hilo, {**registro, "ventana": str(ventana or ""), "panel": str(getattr(panel, "id", "") or "")})


# ── lo que se dice ───────────────────────────────────────────────────────────

def json_filas(filas: list[Fila], *, aplicado: bool, maquina: str = "") -> dict:
    cuantos = Counter(f.propuesta for f in filas if not f.maquina)
    return {"aplicado": aplicado, "maquina": maquina, "hilos": [dataclasses.asdict(f) for f in filas],
            "resumen": {p: cuantos[p] for p in PROPUESTAS},
            "en_otra_maquina": sum(1 for f in filas if f.maquina)}
