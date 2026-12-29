"""Lo que espera una decisión de la persona, junto: la bandeja (docs/propuestas/lo-que-espera-a-la-persona.md).

    from telar.servicios import esperas
    r = esperas.esperas(ctx)          # Esperas(esperas=[Espera…], fallas={tipo: por qué})

Cada tipo de objeto dice cuáles de los suyos esperan a la persona (`Tipo.esperando`, telar.objetos): una decisión sobre
una tarea (`pregunta:`, telar.decisiones), el permiso o la pregunta en vivo de un hilo (`permiso:`), una propuesta de
antes en una tarea (su `avance`, `tarea:`), lo que un módulo pidió hacer por su página (`concesion:`), la ventana de un módulo que pide decidir (`ventana:`) y lo
que declare un módulo. Aquí se juntan, de la más vieja a la más nueva, todas en la forma común de una decisión
(`objetos.forma_comun`: sus opciones, la recomendada, lo que destraba, cuándo vence y de qué trata). Es de solo
lectura: se contestan con un solo verbo, `objetos.contestar` (`telar contestar`). Cada fuente sigue viviendo donde vive,
y cada vista decide cuáles muestra: la bandeja de Táctica es una de ellas.

Una decisión lleva en `campos.tarea` lo justo de la tarea de la que cuelga, para agruparla y mostrarla al lado, y toma su
mundo. La de una tarea que ya se cerró no espera a nadie, aunque su archivo todavía no lo diga: no sale (`_con_su_tarea`).
Si la persona le escribió a quien la planteó después de que la planteó, `campos.escribiste` dice cuándo (`_le_escribiste`): es
un hecho, no una conjetura de que ya se resolvió, así que la decisión sigue igual en la lista.

Las fuentes se leen a la vez (dos de ellas esperan al bus), y una que falla no tira las demás: va en `fallas`, con
su tipo. Lo usan `telar esperas` y `GET /esperas`; la forma está en docs/contratos.md, «telar esperas --json».

Con `[mundos]` en la configuración, cada espera dice a qué parte de la vida pertenece (`mundo`, telar.mundos): la
tarea lo sabe por su área; las demás, por su enlace principal (el hilo que espera, el
proyecto de lo que traiga un módulo), y para eso se leen los hilos una vez, a la par con las fuentes.

Lo que la persona dejó para después («ahora no» en Táctica, telar.despues) sigue saliendo, con hasta cuándo en
`despues`: se lee donde vive cada espera (lo de donde viven las tareas, a la par con las fuentes). Si no se puede leer,
va en `fallas` («para-después») y sale como si no lo estuviera.

Del otro lado viene aparte, en `contestadas`: lo que la persona contestó en una tarea y por lo que el agente todavía no
pasa (`Tarea.contestadas`, telar.objetos), de la misma lectura de las tareas. No espera a la persona, así que no es una
espera ni se cuenta con ellas; Táctica lo muestra con la próxima pasada del agente.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from pydantic import BaseModel, Field

from telar.objetos import Contestada, Espera
from telar.servicios import ErrorDeServicio

__all__ = ["Contestada", "Espera", "Esperas", "esperas"]


class Esperas(BaseModel):
    #: de la que espera hace más tiempo a la más nueva; las que no dicen desde cuándo, al final
    esperas: list[Espera] = Field(default_factory=list)
    #: las fuentes que no se pudieron leer (o no enteras): tipo → por qué
    fallas: dict[str, str] = Field(default_factory=dict)
    #: los mundos que declara la configuración, en su orden (el de las tandas); vacío si no declara ninguno, y
    #: entonces ninguna espera dice `mundo`
    mundos: list[str] = Field(default_factory=list)
    #: las tareas que la persona contestó y que esperan al agente, de la contestada hace más tiempo a la más nueva (solo
    #: si se leyeron las tareas: sin `tipos`, o con `tarea` entre ellos). No esperan a la persona: no son esperas
    contestadas: list[Contestada] = Field(default_factory=list)


def _orden(e: Espera) -> tuple:
    try:
        cuando = datetime.fromisoformat(e.desde) if e.desde else None
    except ValueError:
        cuando = None
    return (cuando is None, cuando or datetime.max, e.direccion)


def esperas(ctx, *, tipos: tuple[str, ...] = (), mundos: tuple[str, ...] = ()) -> Esperas:
    """Lo que espera a la persona, de todos los tipos (o solo de `tipos`) y de todos los mundos (o solo de `mundos`:
    sus nombres, o `sin-clasificar`). Las tareas se leen una vez: sirven a las propuestas, a las decisiones que cuelgan de ellas y
    a las contestadas."""
    from telar.objetos import UnaLectura

    with UnaLectura() as lectura:
        return _esperas(ctx, tipos, mundos, lectura)


def _esperas(ctx, tipos: tuple[str, ...], mundos: tuple[str, ...], lectura) -> Esperas:
    from telar import despues as mod_despues
    from telar import mundos as mod_mundos
    from telar import objetos

    todos = objetos.tipos(ctx)
    if tipos:
        raros = [t for t in tipos if t not in todos]
        if raros:
            raise ErrorDeServicio(f"no hay un tipo «{raros[0]}»: {', '.join(sorted(todos))}", 404)
    filtro = mod_mundos.pedidos(ctx.config, mundos)
    declarados = mod_mundos.declarados(ctx.config)
    # solo los que saben esperar algo: los demás darían [] igual, sin hilo que esperar
    fuentes = {n: t for n, t in todos.items() if (not tipos or n in tipos) and _sabe_esperar(t)}
    salida, fallas = [], {}
    #: las fuentes que no se leyeron nada (las de a medias, sí: lo que se leyó vale)
    rotas: set[str] = set()
    clasificador = mod_mundos.Clasificador(ctx) if declarados else None
    #: lo que está para después donde viven las tareas, si es otra máquina: a la par con las fuentes (telar.despues)
    despues_alla: dict = {}
    if fuentes:
        alla = mod_despues.de_tareas(ctx) if "tarea" in fuentes else ""
        with ThreadPoolExecutor(max_workers=len(fuentes) + 2, thread_name_prefix="esperas") as hilos:
            futuros = {n: hilos.submit(lectura.en, t.esperando, ctx) for n, t in fuentes.items()}
            # los hilos, para el mundo de lo que nombra uno: a la par con las fuentes, no después
            if clasificador is not None and set(fuentes) - {"tarea"}:
                hilos.submit(clasificador.preparar)
            de_alla = hilos.submit(mod_despues.leer, ctx, alla) if alla else None
        if de_alla is not None:
            try:
                despues_alla[alla] = de_alla.result()
            except Exception as e:  # noqa: BLE001 - marcar lo dice como falla
                despues_alla[alla] = e
        for n, f in futuros.items():
            try:
                salida.extend(f.result())
            except objetos.Incompletas as e:
                salida.extend(e.esperas)
                fallas[n] = str(e)
            except ErrorDeServicio as e:
                fallas[n] = str(e)
                rotas.add(n)
            except Exception as e:  # noqa: BLE001 - una fuente rota no tumba la bandeja: se dice cuál y por qué
                fallas[n] = f"{type(e).__name__}: {e}"
                rotas.add(n)
    for e in salida:
        objetos.forma_comun(e)
    salida = _con_su_tarea(ctx, salida)
    _le_escribiste(ctx, salida)
    if clasificador is not None:
        for e in salida:
            if not e.mundo:
                e.mundo = clasificador.de_espera(e)
            else:
                e.mundo = mod_mundos.vigente(ctx.config, e.mundo)  # lo que diga una fuente que no es de esta configuración no es un mundo de aquí
            # de qué agente es
            e.agente = e.agente or clasificador.agente_de_espera(e)
    else:
        for e in salida:
            e.mundo = ""
    salida = [e for e in salida if mod_mundos.calza(e.mundo, filtro)]
    # lo que la persona dejó para después («ahora no»): sigue siendo una espera, con hasta cuándo
    for maquina, motivo in mod_despues.marcar(ctx, salida, despues_alla).items():
        fallas["para-después"] = f"{maquina}: {motivo}"
    contestadas = _contestadas(ctx, fuentes, rotas, fallas)
    for c in contestadas:
        c.mundo = mod_mundos.vigente(ctx.config, c.mundo)  # sin [mundos], o uno que no es de aquí: sin clasificar, como las esperas
    contestadas = [c for c in contestadas if mod_mundos.calza(c.mundo, filtro)]
    return Esperas(esperas=sorted(salida, key=_orden), fallas=fallas, mundos=list(declarados), contestadas=contestadas)


def _con_su_tarea(ctx, lista: list[Espera]) -> list[Espera]:
    """Las decisiones con su tarea en `campos.tarea` ({direccion, titulo, estado, prioridad, vence, proyecto, dueno}) y su
    mundo, y sin las de una tarea cerrada. Si las tareas no se pueden leer, salen como están: no se esconde nada por eso."""
    from telar import mundos, objetos
    from telar.decisiones import acciones
    from telar.servicios import tipos

    suyas = [e for e in lista if e.tipo == "pregunta" and e.sobre.startswith("tarea:")]
    if not suyas or not tipos.hay(ctx):
        return lista
    try:
        abiertas = {t.direccion or objetos.direccion_de("tarea", t.id): t
                    for t in objetos.Tarea()._lista_reciente(ctx).tareas}
    except Exception:  # noqa: BLE001 - ya lo dice la fuente de las tareas, si se pidió
        return lista
    for e in suyas:
        if (t := abiertas.get(e.sobre)) is None:
            continue
        e.campos["tarea"] = {"direccion": e.sobre, "titulo": t.titulo, "estado": t.estado, "prioridad": t.prioridad,
                             "vence": t.vence, "proyecto": t.proyecto, "dueno": t.dueno}
        e.mundo = e.mundo or mundos.de_tarea(ctx.config, t.mundo, t.proyecto, t.area)
    cerradas = acciones.cerradas(ctx, {e.sobre for e in suyas} - set(abiertas))
    return [e for e in lista if not (e.tipo == "pregunta" and e.sobre in cerradas)]


def _le_escribiste(ctx, lista: list[Espera]) -> None:
    """`campos.escribiste`: la última vez que la persona le escribió al hilo que planteó cada decisión, si fue después de
    plantearla. De un hilo de aquí, de su casilla; de uno de otra máquina, lo que publicó su nodo. Un agente
    (`agente:gestion`) es el hilo con su nombre. Lo que no se sabe no se dice."""
    suyas = [(e, str(e.campos.get("de") or ""), str(e.campos.get("planteada") or "")) for e in lista if e.tipo == "pregunta"]
    suyas = [(e, de, p) for e, de, p in suyas if de and p]
    if not suyas:
        return
    from telar import agentes, cadenas, estado, objetos

    try:
        alla = estado.abrir(ctx.config).ajenos()
    except Exception:  # noqa: BLE001 - sin saber de las otras máquinas, lo de esta
        alla = {}
    vistos: dict[str, datetime | None] = {}

    def cuando(de: str) -> datetime | None:
        tipo, _, nombre = de.rpartition(":")
        if tipo == "hilo":
            nombre = objetos.leer(de).id
        elif (a := agentes.buscar(ctx.config, nombre)) is not None:
            nombre = a.nombre
        horas = [cadenas.cuando_escribio(ctx.config, nombre)]
        try:
            horas.append(datetime.fromisoformat(str((alla.get(nombre) or {}).get("escribio") or "")))
        except ValueError:
            pass
        return max((h.astimezone() for h in horas if h is not None), default=None)

    for e, de, planteada in suyas:
        try:
            if de not in vistos:
                vistos[de] = cuando(de)
            if (h := vistos[de]) is not None and h > datetime.fromisoformat(planteada).astimezone():
                e.campos["escribiste"] = h.isoformat(timespec="seconds")
        except Exception:  # noqa: BLE001 - es un dato más de la fila: sin él, la decisión sale igual
            vistos.setdefault(de, None)


def _contestadas(ctx, fuentes: dict, rotas: set[str], fallas: dict) -> list[Contestada]:
    """Las tareas contestadas que esperan al agente, si se leyeron las tareas: después de sus esperas, así que de otra
    máquina salen de lo que se acaba de traer. Si las tareas no se pudieron leer, ya está en `fallas`; si esto falla
    solo, se dice ahí mismo, como una fuente más."""
    t = fuentes.get("tarea")
    if t is None or "tarea" in rotas or not hasattr(t, "contestadas"):
        return []
    try:
        return t.contestadas(ctx)
    except Exception as e:  # noqa: BLE001 - como una fuente rota: se dice y la bandeja sale igual
        fallas["contestadas"] = str(e) if isinstance(e, ErrorDeServicio) else f"{type(e).__name__}: {e}"
        return []


def _sabe_esperar(t) -> bool:
    from telar import objetos

    if isinstance(t, objetos.DeModulo):
        return bool(t._esperando)
    return type(t).esperando is not objetos.Tipo.esperando
