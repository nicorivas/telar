"""El hilo de una unidad: cuál, entre los vinculados a su carpeta, es el suyo.

    cual(ctx, tel)["proyectos/faro"]     su hilo, de cada unidad que tiene uno (`telar proyectos`)
    elegir(ctx, tel, "proyectos/faro")   el que se abre: vivo, o cerrado con su conversación donde retomarla
    carpeta(config, ruta)                dónde trabaja: la suya, o la de su producto si es el archivo de una idea
    cuenta(...)                          si un hilo puede ser el de su carpeta

Una carpeta puede tener varios hilos vinculados y uno solo es el de la unidad: aquel al que se va al abrirla. La regla,
una sola para todos (`telar proyectos`, abrirla, a quién le llega lo que se le pide y `telar doctor`; la página la sigue
con `de_unidad` de `telar hilos --json`):

- **No cuentan** los hijos (los que se colgaron de otro hilo: uno sin rama queda vinculado a la carpeta de su padre), los
  que trabajan en su propia rama, los efímeros ni los de un agente residente: hacen un encargo y se van. Uno que abrió otro
  hilo (`telar mensaje proyecto:…` desde un agente, `--abrir`, la página) sí cuenta: es el de la unidad, lo haya abierto
  quien lo haya abierto, y no cuelga de quien lo abrió (telar.estado.de_unidad), que se sigue sabiendo.
- **El vivo**; uno que duerme está vivo. Con varios, el de actividad más reciente (y `telar doctor` lo avisa).
- **Si no hay, el cerrado o archivado** usado más recientemente que tenga conversación: una anotada cuyo archivo ya no está
  en disco (Claude Code borra las viejas) ni en la copia que telar guardó al archivarlo (telar.copias) no se puede retomar,
  y es como no tenerla. También uno de otra máquina.

**Las dos máquinas eligen el mismo**, porque lo de cada hilo lo dice la suya: en su foto (telar.espejo) va, de cada uno
vinculado a una carpeta, lo que esta regla mira (`publicado`): si cuenta, si se puede retomar y cuándo se usó. El registro
del bus no alcanza: se publica mientras el hilo está abierto, y el de uno cerrado queda como estaba ese día.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

#: lo que una máquina publica de cada hilo suyo vinculado a una carpeta (`publicado`)
PUBLICADO = {"vinculo": str, "cuenta": bool, "retoma": bool, "uso": int}
#: cuánto vale saber si una conversación está en disco, para la foto (buscarla recorre las carpetas de proyecto)
_RETOMA_VALE = 600.0
_RETOMA: dict[tuple[str, ...], tuple[float, bool]] = {}


@dataclass(frozen=True)
class Candidato:
    """Un hilo que puede ser el de su unidad."""

    hilo: str
    vivo: bool = False
    #: su máquina, si vive en otra; "" si es de aquí
    maquina: str = ""
    #: sus conversaciones anotadas, la última primero
    sesiones: tuple[str, ...] = ()
    #: cuándo se usó por última vez, en segundos; 0 si no se sabe
    uso: float = 0.0
    #: si está vivo en su máquina, aunque aquí no tenga ventana
    vive: bool = False
    #: si lo dice su máquina (`publicado`); uno de aquí, siempre. Sin eso (un telar de antes, una foto que no llegó) vale lo
    #: que quedó en el bus, que puede ser viejo
    sabido: bool = True


def cuenta(*, padre: str = "", rama=None, efimero=None, agente: str = "") -> bool:
    """Si un hilo puede ser el de su carpeta. `padre`: el que se le puso; no, el que lo abrió."""
    from telar import efimeros
    from telar.estado import es_un_hilo

    # un periódico no es un hilo: lo que abrió no cuelga de nadie
    return not (es_un_hilo(padre) or rama or efimeros.es(efimero) or agente)


def cuenta_hilo(tel, hilo, rama) -> bool:
    """`cuenta` para un hilo ya vestido (telar.modelo.Hilo), con lo que el telar ya leyó."""
    return cuenta(padre=hilo.padre, rama=rama, efimero=getattr(tel, "efimeros", {}).get(hilo.nombre),
                  agente=getattr(tel, "de_agente", {}).get(hilo.nombre, ("",))[0])


def puede(tel, hilo) -> bool:
    """Si `hilo` puede ser el de la unidad de su carpeta: el `de_unidad` de `telar hilos --json`. Vale también para uno
    cerrado que la lista no trae (sin vestir): lo que le falta lo dice el estado."""
    est = getattr(tel, "estado", None)
    if est is None or not (hilo.vinculado or _leer(est, "vinculos").get(hilo.nombre)):
        return False
    return cuenta(padre=hilo.padre or _leer(est, "padres").get(hilo.nombre, ""), rama=_leer(est, "ramas").get(hilo.nombre),
                  efimero=getattr(tel, "efimeros", {}).get(hilo.nombre),
                  agente=getattr(tel, "de_agente", {}).get(hilo.nombre, ("",))[0])


def es_unidad(config, ruta: str, unidades) -> bool:
    """Si `ruta` es una de las `unidades` del perfil o el archivo de una idea (telar.productos), que el perfil no nombra."""
    from telar import productos

    ruta = ruta.strip("/")
    return bool(ruta) and (ruta in unidades or (productos.de_archivo(config, ruta) is not None
                                                and (Path(config.raiz) / ruta).is_file()))


def es_de_proyecto(ctx, tel, hilo: str) -> str:
    """La unidad de la que `hilo` es un hilo de proyecto: está vinculado a ella y cuenta (no cuelga de nadie, no trabaja en
    una rama, no es efímero ni de un agente residente). "" si no lo es: sus hijos no nacen efímeros."""
    from telar import lectura

    est, perfil = tel.estado, getattr(ctx, "perfil", None)
    ruta = _leer(est, "vinculos").get(hilo, "")
    if not ruta or perfil is None or not cuenta(
            padre=_leer(est, "padres").get(hilo, ""), rama=_leer(est, "ramas").get(hilo),
            efimero=getattr(tel, "efimeros", {}).get(hilo), agente=getattr(tel, "de_agente", {}).get(hilo, ("",))[0]):
        return ""
    return ruta if ruta in lectura.indice(perfil, ctx.config.raiz) else ""


def _leer(est, que: str) -> dict:
    """Lo que el estado dice de los hilos; {} si no se puede leer: sin ese dato, la regla sigue con los demás."""
    try:
        return dict(getattr(est, que)())
    except Exception:  # noqa: BLE001 - un archivo roto no impide abrir una unidad
        return {}


def _segundos(cuando) -> float:
    try:
        return (datetime.fromisoformat(cuando) if isinstance(cuando, str) else cuando).timestamp()
    except (AttributeError, TypeError, ValueError, OSError, OverflowError):
        return 0.0


def fotos(config) -> dict[str, dict[str, dict]]:
    """máquina → hilo → su fila en la última foto de esa máquina (telar.espejo), con `archivado`; solo de las que publican
    lo de sus carpetas (`publicado`; `unidades` en la foto)."""
    from telar import espejo

    salida = {}
    try:
        for f in espejo.leer_todos(config):
            if not f.get("unidades"):
                continue
            filas = {h["nombre"]: {**h, "archivado": True} for h in f.get("archivados") or () if h.get("nombre")}
            filas.update({h["nombre"]: {**h, "archivado": False} for h in f.get("hilos") or () if h.get("nombre")})
            salida[f["nombre"]] = filas
    except Exception:  # noqa: BLE001 - sin fotos legibles, lo que diga el bus
        return {}
    return salida


def de_otras(ctx, est, sesiones=None) -> dict[str, str]:
    """hilo → su máquina, de los que viven en otra: los que dice el bus y las ventanas de aquí que miran a otra."""
    from telar.ordenes import _comun

    return {**{h: r["remoto"] for h, r in _leer(est, "remotos").items()},
            **_comun._de_otra(getattr(ctx, "config", None), est, sesiones)}


def _uso(hilo: str, actividades: dict, atenciones: dict, vistos: dict, *, escribio=None) -> float:
    usos = (actividades.get(hilo), escribio, (atenciones.get(hilo) or (None, None))[1], vistos.get(hilo))
    return next((s for u in usos if u and (s := _segundos(u))), 0.0)


def publicado(ctx, tel) -> dict[str, dict]:
    """hilo → lo que las otras máquinas necesitan para elegir igual que esta, de los suyos vinculados a una carpeta:
    `vinculo`; `cuenta`, si puede ser el hilo de esa carpeta (`false`: podría, si no colgara de otro); `retoma`, si tiene una
    conversación que retomar; y `uso`, cuándo se usó por última vez, en segundos. Los que no podrían (con rama propia,
    efímeros, de un agente) no van."""
    est = tel.estado
    vinculos, sesiones, padres, ramas = (_leer(est, q) for q in ("vinculos", "sesiones", "padres", "ramas"))
    actividades, atenciones = _leer(est, "actividades"), _leer(est, "atenciones")
    vistos = {h.nombre: h.visto for h in getattr(tel, "hilos", ())}
    efimeros, de_agente = getattr(tel, "efimeros", {}), getattr(tel, "de_agente", {})
    ajenos, salida = de_otras(ctx, est, sesiones), {}
    for hilo, ruta in vinculos.items():
        de = {"rama": ramas.get(hilo), "efimero": efimeros.get(hilo), "agente": de_agente.get(hilo, ("",))[0]}
        # (una carpeta fuera de la raíz, un worktree, no es la de ninguna unidad)
        if not ruta or ruta.startswith("/") or hilo in ajenos or not cuenta(**de):
            continue
        suyas = tuple(sesiones.get(hilo, ()))
        cuando, retoma = _RETOMA.get(suyas, (0.0, False))
        if time.time() - cuando > _RETOMA_VALE:
            retoma = se_retoma(ctx, Candidato(hilo, sesiones=suyas))
            _RETOMA[suyas] = (time.time(), retoma)
        salida[hilo] = {"vinculo": ruta, "cuenta": cuenta(padre=padres.get(hilo, ""), **de), "retoma": retoma,
                        "uso": int(_uso(hilo, actividades, atenciones, vistos))}
    return salida


def publicado_limpio(d) -> dict | None:
    """Lo de `publicado` de un hilo, como llega por la red: None si le falta algo o trae otra cosa."""
    if not isinstance(d, dict) or any(type(d.get(k)) is not t for k, t in PUBLICADO.items()):
        return None
    return {**{k: d[k] for k in PUBLICADO}, "vinculo": d["vinculo"][:400]}


def candidatos(ctx, tel, como_si: dict[str, str] | None = None) -> dict[str, list[Candidato]]:
    """Los hilos que cuentan de cada carpeta, el de la unidad primero: los vivos y después los demás, cada grupo por su
    uso más reciente. `como_si` (hilo → carpeta): como si esos no colgaran de nadie y estuvieran vinculados a esa carpeta;
    es lo que pregunta la migración (telar.jerarquia) antes de mover a nadie."""
    est = tel.estado
    vinculos, sesiones, padres = _leer(est, "vinculos"), _leer(est, "sesiones"), _leer(est, "padres")
    ramas, ajenos = _leer(est, "ramas"), _leer(est, "ajenos")
    actividades, atenciones = _leer(est, "actividades"), _leer(est, "atenciones")
    vistos = {h.nombre: h.visto for h in getattr(tel, "hilos", ())}
    maquinas = de_otras(ctx, est, sesiones)
    de_foto = fotos(getattr(ctx, "config", None)) if maquinas else {}
    dicho: dict[str, dict | None] = {}  # hilo de otra → lo que dice su máquina; None si dice que no cuenta (o ya no está)
    vive: set[str] = set()
    for hilo, maquina in maquinas.items():
        r = ajenos.get(hilo, {})
        if (filas := de_foto.get(maquina)) is not None:
            fila = filas.get(hilo) or {}
            dicho[hilo] = fila.get("unidad")
            if fila.get("vivo") is True and not fila["archivado"]:
                vive.add(hilo)
            if dicho[hilo]:
                vinculos[hilo] = dicho[hilo]["vinculo"]
                sesiones[hilo] = (tuple(sesiones.get(hilo, ())) or (r.get("conversacion") or "",)) if dicho[hilo]["retoma"] else ()
            continue
        if hilo in tel.vivos:
            continue
        # sin su foto: lo que publicó en el bus, y no la copia que haya quedado aquí
        if isinstance(r.get("vinculo"), str):
            suyo = r["vinculo"].strip()
            vinculos[hilo] = suyo if suyo.startswith("/") else suyo.strip("/")
        if isinstance(r.get("padre"), str):
            padres[hilo] = r["padre"]
        if r.get("conversacion"):
            sesiones[hilo] = (r["conversacion"],)
    como_si = como_si or {}
    for hilo, ruta in como_si.items():
        vinculos[hilo] = ruta
        padres.pop(hilo, None)
    efimeros, de_agente = getattr(tel, "efimeros", {}), getattr(tel, "de_agente", {})
    salida: dict[str, list[Candidato]] = {}
    for hilo, ruta in vinculos.items():
        if not ruta:
            continue
        if hilo in dicho:
            suyo = dicho[hilo]
            if not suyo or not (suyo["cuenta"] or hilo in como_si):
                continue
            uso = float(suyo["uso"])
        elif cuenta(padre=padres.get(hilo, ""), rama=ramas.get(hilo), efimero=efimeros.get(hilo),
                    agente=de_agente.get(hilo, ("",))[0]):
            uso = _uso(hilo, actividades, atenciones, vistos,
                       escribio=ajenos.get(hilo, {}).get("escribio") if hilo in maquinas else None)
        else:
            continue
        salida.setdefault(ruta, []).append(Candidato(
            hilo, hilo in tel.vivos, maquinas.get(hilo, ""), tuple(sesiones.get(hilo, ())), uso,
            vive=hilo in vive or hilo in tel.vivos, sabido=hilo not in maquinas or hilo in dicho))
    for suyos in salida.values():
        # el uso, en segundos enteros: es lo que viaja en la foto, y las dos máquinas ordenan igual
        suyos.sort(key=lambda c: (not c.vive, -int(c.uso), c.hilo))
    return salida


def relativa_de_trabajo(config, relativa: str) -> str:
    """La carpeta, relativa a la raíz, donde trabaja un hilo vinculado a `relativa`: esa misma o, si es el archivo de una
    idea (telar.productos), la de su producto."""
    from telar import productos

    suya = productos.de_archivo(config, relativa) if relativa else None
    return suya[0] if suya else relativa


def carpeta(config, ruta: Path | None) -> Path | None:
    """Dónde trabaja un hilo vinculado a `ruta` (absoluta): esa carpeta, la del producto si es el archivo de una idea, o
    None si no hay ninguna. Quien abre o retoma un hilo la pregunta aquí: un agente no arranca en un archivo, y Claude
    Code retoma una conversación solo desde la carpeta donde empezó."""
    if ruta is None or ruta.is_dir():
        return ruta
    raiz = Path(config.raiz)
    try:
        relativa = ruta.relative_to(raiz).as_posix()
    except ValueError:
        return None
    suya = raiz / relativa_de_trabajo(config, relativa)
    return suya if suya.is_dir() else None


def cual(ctx, tel) -> dict[str, Candidato]:
    """ruta → su hilo, de las que tienen uno: el mismo al que se va al abrirla (`elegir`)."""
    return {ruta: c for ruta, suyos in candidatos(ctx, tel).items() if (c := _primero(ctx, suyos)) is not None}


def se_retoma(ctx, c: Candidato) -> bool:
    """Si `c`, cerrado, tiene una conversación que retomar: su archivo está aquí, o la copia que telar guardó al archivarlo
    (telar.copias), o vive en otra máquina, que es la que sabe. Sin un agente configurado no hay con qué."""
    from telar import agente as mod_agente
    from telar import copias

    nombre = getattr(getattr(getattr(ctx, "config", None), "agente", None), "nombre", "")
    if not nombre or not c.sesiones:
        return False
    if c.maquina:
        return True
    agente = mod_agente.obtener(nombre, ctx.config)
    return any(agente.archivo_de(s) is not None or copias.hay(ctx.config, s) for s in c.sesiones)


def elegir(ctx, tel, ruta: str) -> Candidato | None:
    """El hilo que se abre al abrir esa unidad: el vivo o, si no hay, el último usado con una conversación que retomar.
    None si no tiene ninguno: se le abre uno."""
    return _primero(ctx, candidatos(ctx, tel).get(ruta, []))


def _primero(ctx, suyos: list[Candidato]) -> Candidato | None:
    """De los que cuentan de una carpeta, en su orden, el que se abre: el vivo, o el primero que se puede retomar."""
    return next((c for c in suyos if c.vive or se_retoma(ctx, c)), None)
