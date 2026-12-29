"""Archivar solo el hilo de un proyecto que nadie ha tocado en días, sin perder nada.

Un hilo quieto se duerme a la media hora (telar.dormir): deja de ocupar memoria, pero su ventana sigue en la lista. El
hilo de un proyecto que se deja por una semana sigue ahí, y con veinte proyectos la lista ya no dice en qué se está. Un
hilo de proyecto que lleva `[hilos] archivar_tras` quieto (7 días de fábrica; 0 es nunca) se archiva solo: su ventana se
cierra y él pasa al archivo. No se pierde nada: abrir su unidad lo retoma con la misma conversación (telar.hilo_unidad),
aunque su agente la haya borrado entretanto, porque antes de cerrarlo telar guardó una copia (telar.copias). La lista de
proyectos lo sigue nombrando.

**Cuáles.** Solo el que puede ser el hilo de su unidad (telar.hilo_unidad) y cuya carpeta es una unidad del perfil, o el de una idea: a ese
se vuelve desde la lista de proyectos. Uno suelto, sin unidad, no: archivado no habría desde dónde encontrarlo. Tampoco un
hijo, uno con rama propia, un efímero (se cierra con sus reglas, telar.efimeros) ni el de un agente residente.

**Cuándo** (`por_que_no`, la primera regla que no se cumple lo dice). Lleva `archivar_tras` sin ninguna señal de vida, y no
lo protege nada de lo que protege del sueño (telar.dormir: trabajando, te espera, a la vista, algo en segundo plano, texto
sin enviar, una pregunta en pantalla) ni de lo que protege a un efímero (telar.efimeros.pendiente: mensajes en su casilla,
encargos abiertos o sin respuesta, notas sin mandar o sin ver). Dos más: que la persona haya visto lo último que terminó
(archivarlo sin que lo viera lo escondería), y que su copia esté guardada y al día.
Casi siempre duerme desde hace días: entonces no hay agente que mirar, y basta con que en su ventana no haya nada escrito.

**Cómo** (`archivar_uno`). Guarda la copia, vuelve a mirar todo bajo el candado de dormir, lo archiva y cierra su ventana.
Sin avisos a nadie: queda en el registro del nodo. Lo hace el nodo en el paso que duerme a los quietos (dormir.mirar), a
lo más uno por vuelta, y a uno que algo protege lo vuelve a mirar a los `CADA` segundos: con plazos de días no hay apuro, y
mirar las unidades, las pantallas y las copias cuesta.

**Las entradas muertas** (`mirar_muertas`) son otra cosa: un nombre que quedó en el registro sin ventana, sin conversación en
disco y sin copia (telar.copias). No hay nada que retomar ni que mirar, así que no cuenta como hilo y se archiva solo, de a
uno, cuando lleva `GRACIA` así (uno que se está abriendo, o llegando de otra máquina, pasa por ahí un momento). Lo protegen
los mensajes, encargos y notas pendientes, un hijo abierto, su propia rama, ser de un agente residente y vivir en otra
máquina. No depende de `archivar_tras`. `telar hilo dormir --seco` las nombra antes.

    from telar import archivar
    archivar.mirar(config, tel, unidades=lambda: lectura.indice(perfil, raiz))   # el paso del nodo
"""

from __future__ import annotations

import re
import time
from datetime import datetime
from types import SimpleNamespace

#: cada cuánto se vuelve a mirar a uno que ya lleva quieto lo suyo y que algo protege (segundos)
CADA = 10 * 60
#: hilo → cuándo se lo miró por última vez, y lo último que falló al archivarlo (por estado: las pruebas usan varios)
_MIRADOS: dict[tuple[str, str], float] = {}
_FALLAS: dict[tuple[str, str], str] = {}

#: cuánto tiene que llevar muerta una entrada para archivarse (segundos)
GRACIA = 10 * 60
#: (estado, hilo) → desde cuándo se la ve muerta
_MUERTAS: dict[tuple[str, str], float] = {}

#: con qué termina la ventana de uno que duerme si nadie escribió nada en ella (telar.dormir.programa), sin espacios
ESPERANDO = tuple(re.sub(r"\s", "", x) for x in ("Lo que escribas antes le llega como primer mensaje.",
                                                 "no se pudo despertar: ⏎ para intentar de nuevo"))


def _tiempo(segundos: float) -> str:
    from telar.dormir import _minutos

    return f"{segundos / 86400:.0f} días" if segundos > 1.5 * 86400 else _minutos(segundos)


# ── decidir ──────────────────────────────────────────────────────────────────

def sin_unidad(config, tel, hilo, unidades) -> str:
    """Por qué `hilo` (vestido) no es un hilo de proyecto; "" si lo es. `unidades`: función que da las rutas de las
    unidades del perfil (cuesta: se llama solo si lo demás calza), o None si no se saben (entonces, no)."""
    from telar import hilo_unidad

    vinculo = _vinculos(tel).get(hilo.nombre, "")
    if not vinculo:
        return "no es de ningún proyecto: no tiene carpeta"
    if not hilo_unidad.puede(tel, hilo):
        return "no es el hilo de un proyecto: es un hijo, tiene rama propia, es efímero o de un agente residente"
    if unidades is None:
        return "no se sabe si su carpeta es una unidad"
    if not hilo_unidad.es_unidad(config, vinculo, unidades()):
        return "no es de ningún proyecto: su carpeta no es una unidad del perfil"
    return ""


def _vinculos(tel) -> dict:
    try:
        return tel.estado.vinculos()
    except Exception:  # noqa: BLE001 - sin poder leerlos, ninguno es de un proyecto
        return {}


def quieto_desde(o, sueno: dict | None, ahora: float) -> float | None:
    """La última señal de vida (época): la de telar.dormir, y cuándo se durmió."""
    from telar import dormir

    try:
        durmio = dormir._epoca(datetime.fromisoformat(str((sueno or {}).get("desde") or "")))
    except ValueError:
        durmio = None
    marcas = [m for m in (dormir.quieto_desde(o, ahora), durmio) if m is not None]
    return max(marcas) if marcas else None


def por_que_no(o, *, tras: float, ajeno: str, sueno: dict | None, sin_escribir: bool, falta: str | None, copia: str,
               ahora: float) -> str:
    """Por qué el hilo de la observación `o` (telar.dormir.Observacion) no se archiva ahora; "" si se archiva. Las reglas,
    en orden. `ajeno`: lo de `sin_unidad`. `sueno`: lo anotado si duerme. `sin_escribir`: si se comprobó que en la ventana
    del que duerme no hay nada escrito. `falta`: lo de efimeros.pendiente (None si no se pudo mirar). `copia`: lo que le
    falta a su copia."""
    from telar import dormir
    from telar.modelo import Atencion

    if tras <= 0:
        return "archivar_tras es 0: nunca"
    if o.remoto:
        return "vive en otra máquina (lo archiva la suya)"
    if o.archivado:
        return "ya está archivado"
    if ajeno:
        return ajeno
    desde = quieto_desde(o, sueno, ahora)
    if desde is None:
        return "no se sabe desde cuándo está quieto"
    if ahora - desde < tras:
        return f"activo hace {_tiempo(max(0.0, ahora - desde))} (se archiva tras {_tiempo(tras)})"
    if not o.dormido:
        if motivo := dormir.por_que_no(o, tras, ahora):
            return motivo
    else:
        if o.paneles != 1:
            return f"su ventana tiene {o.paneles} paneles" if o.paneles else "sin panel"
        if (sueno or {}).get("cede"):
            return f"se está yendo a {sueno['cede']}"
        if o.siempre:
            return "residente para siempre (residente = \"siempre\")"
        if o.atencion == Atencion.TRABAJANDO:
            return "trabajando"
        if o.atencion == Atencion.ESPERA:
            return "te espera"
        if o.vista:
            return f"a la vista: {o.vista}"
        if not sin_escribir:
            return "algo escrito en su ventana, o no se pudo leer"
        if o.rotando:
            return "rotando su conversación"
    if o.atencion == Atencion.TERMINO and not _visto(o):
        return "terminó y no lo has visto"
    if falta is None:
        return "no se pudo mirar lo que tiene pendiente"
    return falta or copia


def _visto(o) -> bool:
    """Si la persona lo miró después de lo último que hizo (el `sin_ver` de `telar hilos --json`, al revés)."""
    from telar.dormir import _epoca

    visto, desde = _epoca(o.visto), _epoca(o.atencion_desde)
    return visto is not None and (desde is None or visto >= desde)


def _sin_escribir(mux, panel: str) -> bool:
    """Si la ventana de uno que duerme termina en lo que dice su programa: lo que alguien tecleó en ella y no mandó va
    después."""
    from telar import dormir

    try:
        texto = dormir._capturar(mux, panel)
    except Exception:  # noqa: BLE001 - una pantalla que no se deja leer, protege
        return False
    junto = re.sub(r"\s", "", "".join(dormir._plano(x) for x in (texto or "").splitlines()))
    return junto.endswith(ESPERANDO)


# ── archivar ─────────────────────────────────────────────────────────────────

def _motivo(config, tel, o, unidades, ahora: float, copia: str) -> str:
    from telar import efimeros

    h = tel.por_nombre(o.nombre)
    if h is None:
        return "no es un hilo de esta máquina"
    est, tras = tel.estado, config.hilos.archivar_tras
    sueno = est.dormidos().get(o.nombre) if o.dormido else None
    datos = {"tras": tras, "sueno": sueno, "copia": copia, "ahora": ahora}
    # lo barato primero, dando lo caro por bueno: si ya no pasa, no se miran las unidades, la ventana ni la casilla
    if motivo := por_que_no(o, ajeno=sin_unidad(config, tel, h, lambda: _TODAS), sin_escribir=True, falta="", **datos):
        return motivo
    try:
        falta = efimeros.pendiente(config, est, o.nombre, {})
    except Exception:  # noqa: BLE001 - lo que no se pudo mirar, protege
        falta = None
    return por_que_no(o, ajeno=sin_unidad(config, tel, h, unidades), falta=falta,
                      sin_escribir=not o.dormido or _sin_escribir(tel.mux, o.panel), **datos)


class _Todas:
    def __contains__(self, _) -> bool:
        return True


_TODAS = _Todas()


def _observar(config, tel, hilo: str, ahora: float, tabla, vistos):
    from telar import dormir

    obs = dormir.observar(config, tel, ahora, tabla=tabla, solo=hilo, vistos=vistos, completo=True)
    if len(obs) != 1:
        raise RuntimeError(f"«{hilo}» no se archiva: " + ("hay dos ventanas con su nombre" if obs else "no tiene ventana viva aquí"))
    return obs[0]


def archivar_uno(config, tel, hilo: str, *, unidades, tabla=None, vistos=None, ahora: float | None = None) -> str:
    """Archiva y cierra `hilo` si las reglas lo dejan, con su copia guardada antes. Devuelve lo que pasó, en una línea;
    RuntimeError con el motivo si no se archiva (copias.ErrorDeCopia si fue por la copia)."""
    from telar import copias, dormir

    ahora = ahora if ahora is not None else time.time()
    est = tel.estado
    if motivo := _motivo(config, tel, _observar(config, tel, hilo, ahora, tabla, vistos), unidades, ahora, ""):
        raise RuntimeError(f"«{hilo}» no se archiva: {motivo}")
    # fuera del candado: una conversación de cientos de MB tarda, y con él tomado nadie podría despertar a otro
    copias.del_hilo(config, est, hilo)
    agente = copias.del_agente(config)
    with dormir.candado(config):
        o = _observar(config, tel, hilo, ahora, tabla, vistos)
        copia = copias.falta(config, agente, est.sesiones().get(hilo, ()))
        if hilo in est.archivados():
            raise RuntimeError(f"«{hilo}» no se archiva: ya está archivado")
        if motivo := _motivo(config, tel, o, unidades, ahora, copia):
            raise RuntimeError(f"«{hilo}» no se archiva: {motivo}")
        sueno = est.dormidos().get(hilo)
        quieto = quieto_desde(o, sueno, ahora)
        est.archivar(hilo)
        try:
            tel.mux.cerrar(o.id)
        except Exception as e:  # noqa: BLE001
            est.desarchivar(hilo)
            raise RuntimeError(f"no pude cerrar a «{hilo}» para archivarlo: {e}") from e
        if sueno is not None:
            est.olvidar_dormido(hilo)
    return (f"«{hilo}» se archivó tras {_tiempo(ahora - quieto)} quieto: su ventana se cerró, y abrir su proyecto lo retoma "
            f"(conversación {o.conversacion[:8]}, con copia)")


def mirar(config, tel, ahora: float | None = None, *, unidades=None, tabla=None, vistos=None) -> list[str]:
    """El paso del nodo, cada 30 s: archiva a lo más uno de los hilos de proyecto de aquí que llevan `archivar_tras`
    quietos y que nada protege. Devuelve lo que pasó, para su registro; de los protegidos no dice nada (lo dice `telar hilo
    dormir --seco`), y una falla la dice una vez. Sin `unidades`, no archiva a nadie."""
    from telar import copias, dormir

    ahora = ahora if ahora is not None else time.time()
    est, tras = getattr(tel, "estado", None), config.hilos.archivar_tras
    if tras <= 0 or unidades is None or est is None or getattr(tel, "mux", None) is None or getattr(tel, "ciego", ""):
        return []
    clave = lambda h: (str(config.estado), h)  # noqa: E731
    try:
        archivados, atenciones, actividades = est.archivados(), est.atenciones(), est.actividades()
    except Exception:  # noqa: BLE001 - sin poder leerlo, no se archiva nada
        return []
    toca = []
    for h in tel.hilos:
        if h.remoto or h.nombre in archivados or not tel.vivo(h) or sin_unidad(config, tel, h, lambda: _TODAS):
            continue
        usos = [dormir._epoca(x) for x in (h.visto, actividades.get(h.nombre), atenciones.get(h.nombre, (None, None))[1])]
        if any(u is not None and ahora - u < tras for u in usos):
            _MIRADOS.pop(clave(h.nombre), None)
            continue
        if 0 <= ahora - _MIRADOS.get(clave(h.nombre), float("-inf")) < CADA:
            continue
        toca.append(h.nombre)
    if not toca:
        return []
    mapa: list = []  # las unidades, una vez por vuelta

    def leidas():
        if not mapa:
            mapa.append(unidades())
        return mapa[0]

    for nombre in toca:
        _MIRADOS[clave(nombre)] = ahora
        try:
            hecho = archivar_uno(config, tel, nombre, unidades=leidas, tabla=tabla, vistos=vistos, ahora=ahora)
        except copias.ErrorDeCopia as e:
            if _FALLAS.get(clave(nombre)) != str(e):
                _FALLAS[clave(nombre)] = str(e)
                return [f"«{nombre}» no se archivó: {e}"]
            continue
        except RuntimeError:
            continue
        _FALLAS.pop(clave(nombre), None)
        return [hecho]
    return []


def explicar(config, tel, observaciones, *, unidades, ahora: float | None = None) -> dict[str, dict]:
    """hilo → {archivaria, motivo} de cada hilo vivo observado (telar.dormir.observar con `completo`): lo que dice `telar
    hilo dormir --seco`. No guarda la copia: dice si hay de dónde."""
    from telar import copias

    ahora = ahora if ahora is not None else time.time()
    agente = copias.del_agente(config)
    sesiones = tel.estado.sesiones()
    mapa: list = []

    def leidas():
        if not mapa:
            mapa.append(unidades())
        return mapa[0]

    salida = {}
    for o in observaciones:
        hay = agente is not None and any(copias.hay(config, s) or agente.archivo_de(s) for s in sesiones.get(o.nombre, ()))
        motivo = _motivo(config, tel, o, leidas, ahora, "" if hay else "su conversación no está en disco, ni hay copia")
        salida[o.nombre] = {"archivaria": not motivo, "motivo": motivo}
    return salida


# ── las entradas muertas ─────────────────────────────────────────────────────

def muertas(config, tel) -> dict[str, str]:
    """hilo → por qué no se archiva ("" si se archiva), de cada entrada de aquí sin ventana, sin conversación en disco y sin
    copia. Sin ver al multiplexor, o sin un agente configurado, no se sabe de ninguna: {}."""
    from telar import copias, efimeros, hilo_unidad, jerarquia

    est, agente = getattr(tel, "estado", None), copias.del_agente(config)
    if est is None or agente is None or getattr(tel, "ciego", "") or not getattr(tel, "viva", False):
        return {}
    archivados, sesiones, ramas = est.archivados(), est.sesiones(), est.ramas()
    de_otras = hilo_unidad.de_otras(SimpleNamespace(config=config), est, sesiones)
    salida: dict[str, str] = {}
    residentes = None
    for h in tel.hilos:
        n = h.nombre
        if n in salida or n in tel.vivos or n in archivados or h.remoto or n in de_otras or est.es_ajeno(n):
            continue
        if any(agente.archivo_de(s) is not None or copias.hay(config, s) for s in sesiones.get(n, ())):
            continue
        if residentes is None:
            residentes = jerarquia.duenos(config, est)
        if n in residentes:
            salida[n] = "es de un agente residente"
        elif n in ramas:
            salida[n] = "tiene su propia rama"
        elif suyos := [x for x in est.hijos(n) if x in tel.vivos]:
            salida[n] = f"tiene {len(suyos)} hilo(s) hijo(s) abierto(s)"
        else:
            try:
                salida[n] = efimeros.pendiente(config, est, n, {})
            except Exception:  # noqa: BLE001 - lo que no se pudo mirar, protege
                salida[n] = "no se pudo mirar lo que tiene pendiente"
    return salida


def mirar_muertas(config, tel, ahora: float | None = None) -> list[str]:
    """El paso del nodo, cada 30 s: archiva a lo más una entrada que lleva `GRACIA` muerta. Devuelve lo que pasó."""
    from telar import dormir

    ahora = ahora if ahora is not None else time.time()
    try:
        cuales = {h for h, protege in muertas(config, tel).items() if not protege}
    except Exception:  # noqa: BLE001 - sin poder leer el estado, no se archiva nada
        return []
    aqui = str(config.estado)
    for clave in [c for c in _MUERTAS if c[0] == aqui and c[1] not in cuales]:
        del _MUERTAS[clave]
    for h in sorted(cuales):
        if ahora - _MUERTAS.setdefault((aqui, h), ahora) < GRACIA:
            continue
        est = tel.estado
        with dormir.candado(config):
            # con lo de ahora: entretanto pudo abrirse, o llegarle algo
            if h in est.archivados() or muertas(config, tel).get(h) != "" or any(v.nombre == h for v in tel.mux.hilos()):
                continue
            est.archivar(h)
        _MUERTAS.pop((aqui, h), None)
        return [f"«{h}» se archivó: no tiene ventana, ni conversación en disco, ni copia (telar hilo desarchivar lo devuelve)"]
    return []
