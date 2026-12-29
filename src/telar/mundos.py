"""A qué parte de la vida pertenece cada cosa: los mundos (`[mundos]`, docs/configuracion.md).

    [mundos.trabajo]
    rutas = ["empresa/", "clientes/"]    # prefijos de la carpeta de un documento, un proyecto o un hilo

    from telar import mundos
    mundos.de_tarea(config, "personal", "empresa/faro")        # "personal": el que dice la tarea
    mundos.de_tarea(config, "", "empresa/faro")                # "trabajo": el de la carpeta de su proyecto
    mundos.de_ruta(config, "casa/jardin")                      # el de `casa/`, o ""
    c = mundos.Clasificador(ctx)                               # lo que necesita mirar los hilos
    c.de_direccion("hilo:Faro")

Lo que no dice su mundo lo toma de lo declarado, nunca del título:

- una tarea, del que dice (`mundo`); si no dice ninguno, de la carpeta de su `proyecto`;
- una casilla de un documento o un proyecto, de la carpeta de su documento;
- lo que está en la carpeta de un agente residente que declara su mundo en su agente.toml, de ese mundo, antes que de
  cualquier ruta;
- un agente residente, del que declara su agente.toml (`mundo = "personal"`), si esta máquina declara ese mundo; si
  no, de las etiquetas de su hilo o de su carpeta;
- un hilo (y su permiso o su pregunta en vivo), del mundo que declara su agente, si es de uno que lo declara; si no,
  de sus etiquetas, si un mundo declara una (`etiquetas`); si no, de la
  carpeta de su proyecto; si no calza (un worktree fuera de la raíz, un agente sin proyecto), de la carpeta de su agente
  residente y, si tampoco, del hilo del que cuelga;
- un mensaje retenido, del hilo al que iba;
- lo demás, de su enlace principal (`proyecto:`, `hilo:`, `archivo:`), y si nada calza, ninguno: "" (sin
  clasificar).

Una ruta calza con un prefijo si empieza con él: `empresa/` es esa carpeta y lo que tiene dentro; sin la barra
final también calza con lo que empieza igual (`clientes/acme-` con `clientes/acme-faro/`). Se comparan absolutas:
un prefijo relativo es desde la raíz, y uno con `~` o `/` es una carpeta de esta máquina (los worktrees de
`~/worktrees/`). Si calzan varias, gana la más larga, de cualquier mundo.

Sin `[mundos]` nada dice mundo: todo da "".

Cada mundo tiene además su color (`colores`: el que declara, o el que le toca por orden), su horario (telar.horario),
que la página usa para ponerse sola en el mundo que rige, su tema (los colores de la página mientras rige; vacío, los
del modo), sus modos (los de la banda de modos que tiene; vacío, todos) y su interlocutor (`interlocutor`: el agente
residente con que la persona habla en él, y a quien lleva la dirección `interlocutor:`); `[mundos] fuera` es el de fuera de todo horario. `para_la_pagina` los entrega como los dice `telar config
--json`.
"""

from __future__ import annotations

import os
import re
from pathlib import Path
from typing import NamedTuple

from telar.config import SIN_CLASIFICAR
from telar.servicios import ErrorDeServicio

__all__ = ["SIN_CLASIFICAR", "declarados", "de_area", "de_antes", "filtro_de_antes", "params_de_tarea", "migrar_tareas",
           "de_ruta", "agente_de_ruta", "de_tarea", "de_fila", "de_etiquetas",
           "de_agente",
           "declarado_de_agente",
           "pedidos", "calza", "colores", "para_la_pagina", "Clasificador", "ruta_que_calza", "por_que_agente",
           "para_la_configuracion", "ajustar", "crear", "borrar", "poner_fuera", "CAMPOS", "vigente",
           "pasar_al_nombre_de_hoy", "Interlocutor", "interlocutor", "interlocutores", "segun_horario"]

#: las tintas que toman, por orden, los mundos que no declaran la suya: no son las de un estado ni las de una acción
COLORES = ("cian", "magenta", "verde", "azul", "violeta", "amarillo", "rojo")


def declarados(config) -> tuple[str, ...]:
    """Los nombres de los mundos, en el orden de la configuración; () si no hay `[mundos]`."""
    return tuple(m.nombre for m in getattr(config, "mundos", ()) or ())


def vigente(config, nombre: str) -> str:
    """El mundo que nombra ese texto: uno de los que hay, él mismo; un nombre que ya no se usa, el de hoy (`[antes]` de la
    raíz, telar.mundos_raiz). "" si no es de ninguno. Es lo que hace que una tarea, un agente o un módulo que todavía dice el
    nombre de antes siga en su mundo mientras se pone al día."""
    from telar import mundos_raiz

    nombre, hay = str(nombre or "").strip(), declarados(config)
    if not nombre or nombre in hay:
        return nombre
    hoy = mundos_raiz.hoy(getattr(config, "mundos_antes", None) or {}, nombre)
    return hoy if hoy in hay else ""


def de_area(config, area: str) -> str:
    """El mundo que declara ese valor en sus `areas`; "" si ninguno."""
    area = (area or "").strip()
    if not area:
        return ""
    return next((m.nombre for m in getattr(config, "mundos", ()) or () if area in m.areas), "")


# ── lo de antes: el `area` de una tarea (docs/configuracion.md, «[mundos]») ──

def de_antes(config, area: str) -> str:
    """El mundo de un `area` de tarea, la forma de antes del mundo: el que la declara en sus `areas` y, si ninguno, el que
    se llama así. "" si no es de ninguno."""
    area = (area or "").strip()
    return de_area(config, area) or (area if area in declarados(config) else "")


def filtro_de_antes(config, area: str, mundos: tuple[str, ...] = ()) -> tuple[str, ...]:
    """El filtro `--mundo` que hoy hace lo que hacía `--area A`. Un área que no es de ningún mundo, ErrorDeServicio 404; con
    los dos filtros a la vez, 422."""
    if not (area or "").strip():
        return tuple(mundos)
    if mundos:
        raise ErrorDeServicio("el área de una tarea es su mundo: filtra solo con --mundo", 422)
    return (de_antes(config, area) or area,)


def params_de_tarea(config, params: dict) -> dict:
    """Los parámetros con que se crea o se edita una tarea, con su `mundo` revisado: uno de los declarados, "" (o «none»)
    para quitarlo. El `area` de antes se traduce; sin `[mundos]` no hay a qué traducirla, y se va. ErrorDeServicio 422 si
    nombra un mundo que no hay."""
    if not {"mundo", "area"} & set(params):
        return params
    hay = declarados(config)
    params = dict(params)
    area = " ".join(str(params.pop("area", None) or "").split())
    if "mundo" not in params:
        if not area or not hay:
            return params
        if not (mundo := de_antes(config, area)):
            raise ErrorDeServicio(f"el área «{area}» no es de ningún mundo: di `mundo`, uno de {', '.join(hay)}", 422)
        return {**params, "mundo": mundo}
    mundo = " ".join(str(params["mundo"] or "").split())
    mundo = "" if mundo in ("none", SIN_CLASIFICAR) else mundo
    if mundo and not hay:
        raise ErrorDeServicio("esta configuración no declara mundos ([mundos]): una tarea no puede decir el suyo", 422)
    if mundo and not vigente(config, mundo):
        raise ErrorDeServicio(f"no hay un mundo «{mundo}»: {', '.join(hay)}", 422)
    return {**params, "mundo": vigente(config, mundo)}


def migrar_tareas(config, *, ver: bool = False) -> dict:
    """Pone al día el mundo que dice cada tarea, en la carpeta de `[tipos.tarea]`: solo donde viven. El `area:` de antes pasa a
    ser su `mundo:`, y un mundo que se renombró, su nombre de hoy. Cada archivo cambia en esa línea y en nada más. Con
    `ver`, solo dice qué haría. Devuelve {carpeta, ver, total, pasan: {área: {mundo, abiertas, cerradas}}, renombradas:
    {nombre de antes: lo mismo}, ya, sin_mundo: {área: [ids]}, fallas: {id: por qué}, archivos}: `ya`, cuántas no cambian;
    `sin_mundo`, las de un área que no es de ningún mundo, que quedan como están; `archivos`, los escritos.
    Se puede correr de nuevo: lo ya pasado no cambia."""
    from telar import cambios
    from telar.tipos import tarea as tipo
    from telar.tipos.carpeta import Carpeta

    if not declarados(config):
        raise ErrorDeServicio("esta configuración no declara mundos ([mundos]): no hay a cuál pasar las tareas", 422)
    t = next((x for x in getattr(config, "tipos", ()) if x.clave == "tarea"), None)
    if t is None:
        raise ErrorDeServicio("esta máquina no declara dónde viven las tareas ([tipos.tarea])", 404)
    if t.en or not t.carpeta:
        raise ErrorDeServicio(f"las tareas viven en {t.en}: córrelo allá", 409)
    hay = declarados(config)
    carpeta = Carpeta(t.carpeta, tipo.ARCHIVO, anota=None)  # se numera una vez, al final
    r: dict = {"carpeta": str(carpeta.ruta), "ver": ver, "total": 0, "pasan": {}, "renombradas": {}, "ya": 0, "sin_mundo": {}, "fallas": {},
               "archivos": []}
    for id in carpeta.ids():
        r["total"] += 1
        try:
            una, version = carpeta.leer(id)
            renombrada = una.mundo not in hay and bool(vigente(config, una.mundo))
            if not una.area and not renombrada:
                r["ya"] += 1
                continue
            mundo = vigente(config, una.mundo) or de_antes(config, una.area)
            if not mundo:
                r["sin_mundo"].setdefault(una.area, []).append(id)
                continue
            if not ver:
                # con su versión: si alguien la cambió recién, no se pisa, y la próxima corrida la pasa
                carpeta.aplicar(id, tipo.del_area, mundo, version=version)
                r["archivos"].append(str(carpeta.ruta / f"{id}.md"))
        except Exception as e:  # noqa: BLE001 - una que no se lee o cambió recién no detiene a las demás
            r["fallas"][id] = str(e)
            continue
        grupo, de = ("renombradas", una.mundo) if renombrada else ("pasan", una.area)
        cuenta = r[grupo].setdefault(de, {"mundo": mundo, "abiertas": 0, "cerradas": 0})
        cuenta["cerradas" if una.cerrada_ya else "abiertas"] += 1
    if r["archivos"]:
        # una sola línea, sin dirección: quien siga los cambios relee la colección, en vez de cientos de tareas una a una
        cambios.anotar(config, "tareas", "", "migrar")
    return r


def commitear_tareas(config, r: dict, *, empujar: bool = True):
    """Lo que escribió `migrar_tareas`, en un solo commit, y subido con `empujar`. El telar.git.Resultado, o None si no hay
    nada que commitear (nada escrito, o la carpeta no está en git)."""
    from telar import git

    if not r["archivos"] or git.repositorio(Path(r["carpeta"])) is None:
        return None
    n = len(r["archivos"])
    que = "su mundo, con el nombre de hoy" if r["renombradas"] and not r["pasan"] else "su area pasa a ser su mundo"
    mensaje = f"tareas: {que} ({n} {'archivo' if n == 1 else 'archivos'}, telar mundos migrar-tareas)"
    res = git.commitear([Path(x) for x in r["archivos"]], mensaje)
    if res.estado != "fallo" and empujar:
        res = git.subir(res)
    git.anotar(Path(config.estado), res, mensaje, automatico=True)
    return res


def pasar_al_nombre_de_hoy(config) -> dict:
    """Después de renombrar un mundo: los agente.toml y las tareas de esta máquina que todavía dicen el nombre de antes, con el
    de hoy. Las tareas, en un solo commit (sin subir: `telar commit` o el próximo lo suben). Devuelve {agentes: [sus claves],
    rutas: [sus agente.toml], tareas: cuántas, en: la máquina donde viven las tareas si no es esta, fallas}. Nada de esto es
    urgente: con `[antes]`, los dos nombres se leen igual."""
    from telar import agentes

    salida: dict = {"agentes": [], "rutas": [], "tareas": 0, "en": "", "fallas": {}}
    hay = declarados(config)
    for a in agentes.descubrir(config):
        if a.mundo and a.mundo not in hay and (hoy := vigente(config, a.mundo)):
            try:
                salida["rutas"].append(agentes.poner_mundo(a.carpeta, hoy))
                salida["agentes"].append(a.clave)
            except OSError as e:
                salida["fallas"][f"agente {a.clave}"] = str(e)
    t = next((x for x in getattr(config, "tipos", ()) if x.clave == "tarea"), None)
    if t is not None and t.en:
        salida["en"] = t.en
    elif t is not None and t.carpeta:
        try:
            r = migrar_tareas(config)
            salida["tareas"] = len(r["archivos"])
            salida["fallas"].update(r["fallas"])
            res = commitear_tareas(config, r, empujar=False)
            if res is not None and res.estado == "fallo":
                salida["fallas"]["commit"] = res.detalle
        except (ErrorDeServicio, OSError) as e:
            salida["fallas"]["tareas"] = str(e)
    return salida


def _absoluta(config, ruta: str) -> str:
    """Una ruta como texto absoluto y normalizado (sin `..` ni `/` repetidas): relativa, desde la raíz."""
    r = os.path.expanduser(str(ruta).strip())
    if not os.path.isabs(r):
        r = os.path.join(str(getattr(config, "raiz", "") or "."), r)
    return os.path.normpath(r)


def _prefijos(config) -> list[tuple[str, str, str]]:
    """(prefijo absoluto, mundo, la ruta como se declaró) de todas las rutas declaradas, el más largo primero. Una que
    termina en `/` la conserva: es la carpeta, no lo que empieza igual."""
    salida = []
    for m in getattr(config, "mundos", ()) or ():
        for r in m.rutas:
            p = _absoluta(config, r)
            salida.append((p.rstrip("/") + "/" if r.endswith("/") else p, m.nombre, r))
    return sorted(salida, key=lambda x: -len(x[0]))


#: lo leído del agente.toml de cada agente (su ruta → (su mtime, el mundo que declara)): `de_ruta` corre por cada tarea
#: y cada documento, y releerlos cada vez sería un TOML por agente por cosa; un stat basta para saber si cambió
_DECLARADOS: dict[str, tuple[float, str]] = {}


def _carpetas_de_agentes(config) -> list[tuple[str, str, str]]:
    """(carpeta absoluta con «/», mundo, cómo se dice) de los agentes residentes cuyo agente.toml declara un mundo de
    esta configuración (`mundo = "personal"`): todo lo de su carpeta (su memoria, sus registros, su hilo) es de ese
    mundo. [] sin `[agentes] carpeta` o sin `[mundos]`."""
    from telar import agentes

    base = agentes.base(config) if getattr(config, "mundos", ()) else None
    if base is None:
        return []
    salida = []
    try:
        carpetas = [d for d in base.iterdir() if not d.name.startswith(("_", "."))]
    except OSError:
        return []
    for d in carpetas:
        archivo = d / agentes.DEFINICION
        try:
            mtime = archivo.stat().st_mtime
        except OSError:
            continue
        leido = _DECLARADOS.get(str(archivo))
        if leido is None or leido[0] != mtime:
            leido = (mtime, str(agentes.leer_definicion(d)[0].get("mundo", "")))
            _DECLARADOS[str(archivo)] = leido
        if mundo := vigente(config, leido[1]):
            salida.append((os.path.normpath(str(d)) + "/", mundo, f"{_mostrar(config, d)} ({agentes.DEFINICION})"))
    return salida


def ruta_que_calza(config, ruta: str) -> tuple[str, str]:
    """(mundo, la ruta declarada que lo dice) de una carpeta o un documento: la más larga que calza; ("", "") si
    ninguna. Es lo que `de_ruta` deriva, con su porqué. Lo que está en la carpeta de un agente que declara su mundo
    (`_carpetas_de_agentes`) es de ese mundo, antes que de cualquier ruta: lo privado de un agente no se le escapa a una
    ruta más larga de otro mundo."""
    ruta = str(ruta or "").strip()
    if not ruta or not getattr(config, "mundos", ()):
        return "", ""
    cosa = _absoluta(config, ruta).rstrip("/") + "/"
    suya = next(((m, r) for p, m, r in _carpetas_de_agentes(config) if cosa.startswith(p)), None)
    if suya is not None:
        return suya
    return next(((m, r) for p, m, r in _prefijos(config) if cosa.startswith(p)), ("", ""))


def agente_de_ruta(config, ruta: str) -> str:
    """La clave del agente residente en cuya carpeta vive una carpeta o un documento, si su agente.toml declara su
    mundo (`_carpetas_de_agentes`); "" si no."""
    ruta = str(ruta or "").strip()
    if not ruta or not getattr(config, "mundos", ()):
        return ""
    cosa = _absoluta(config, ruta).rstrip("/") + "/"
    return next((os.path.basename(p.rstrip("/")) for p, _, _ in _carpetas_de_agentes(config) if cosa.startswith(p)), "")


def de_ruta(config, ruta: str) -> str:
    """El mundo de una carpeta o un documento (relativa a la raíz, o absoluta); "" si ninguna ruta declarada calza.
    La raíz misma (`.`, "") no es de ningún mundo, salvo que se declare entera."""
    return ruta_que_calza(config, ruta)[0]


def de_etiquetas(config, etiquetas) -> str:
    """El mundo de un hilo por sus etiquetas: el del primer mundo que declara alguna de ellas; "" si ninguno."""
    suyas = {str(e).strip() for e in etiquetas or () if str(e).strip()}
    if not suyas:
        return ""
    return next((m.nombre for m in getattr(config, "mundos", ()) or () if suyas & set(m.etiquetas)), "")


#: los agentes de las fotos de las otras máquinas (telar.espejo), por la carpeta de fotos y la hora de cada una: se
#: leen de nuevo solo cuando llega una foto. Con ellos, las máquinas cuya foto trae la lista (aunque vacía)
_FOTOS: dict[str, tuple[tuple, list[tuple[str, dict]], frozenset[str]]] = {}


def _agentes_de_fotos(config) -> tuple[list[tuple[str, dict]], frozenset[str]]:
    from telar import espejo

    try:
        carpeta = espejo.carpeta(config)
        rutas = sorted(carpeta.glob("*.json"))
        firma = tuple((r.name, r.stat().st_mtime_ns) for r in rutas)
    except OSError:
        return [], frozenset()
    guardado = _FOTOS.get(str(carpeta))
    if guardado and guardado[0] == firma:
        return guardado[1], guardado[2]
    salida: list[tuple[str, dict]] = []
    con_lista: set[str] = set()
    try:
        for foto in espejo.leer_todos(config):
            if isinstance(foto.get("agentes"), list) and foto.get("nombre"):
                con_lista.add(str(foto["nombre"]))
            for a in foto.get("agentes") or []:
                if isinstance(a, dict) and a.get("clave"):
                    salida.append((str(foto.get("nombre") or ""), a))
    except Exception:  # noqa: BLE001 - sin fotos legibles, ninguno
        salida, con_lista = [], set()
    _FOTOS[str(carpeta)] = (firma, salida, frozenset(con_lista))
    return salida, frozenset(con_lista)


def agentes_de_otras(config) -> list[tuple[str, dict]]:
    """(máquina, {clave, nombre, mundo}) de cada agente residente que traen las fotos de las otras máquinas, estén o
    no en línea (un agente sigue existiendo aunque su máquina duerma); `mundo`, el que declara su agente.toml allá. []
    si no hay fotos o no se pudieron leer."""
    return _agentes_de_fotos(config)[0]


def agentes_en_fotos(config) -> dict[str, set[str]]:
    """{máquina: las claves de los agentes cuya carpeta tiene} de cada máquina cuya foto trae su lista (aunque vacía):
    lo que se sabe sin preguntarle por el bus. Una máquina sin foto, o con una foto de un telar que no la manda, no
    está (no se sabe)."""
    lista, con_lista = _agentes_de_fotos(config)
    salida: dict[str, set[str]] = {m: set() for m in con_lista}
    for m, a in lista:
        if m in salida:
            salida[m].add(str(a["clave"]))
    return salida


def declarado_de_agente(config, clave: str) -> str:
    """El mundo que un agente residente declara en su agente.toml (`mundo = "personal"`), si esta máquina declara un
    mundo con ese nombre; "" si no declara ninguno, si no es de aquí o no hay carpeta de agentes. Lo declarado es del
    agente, no de la máquina: viaja con su carpeta y vale igual en todas las que tengan ese mundo. Si aquí no lo
    declara (o su carpeta todavía no llega: una raíz atrasada), vale lo que declara en otra máquina, por su foto
    (`agentes_de_otras`): un agente privado no queda sin clasificar, a la vista en todos los mundos, por el atraso."""
    from telar import agentes

    clave = str(clave or "").strip()
    if not clave or not getattr(config, "mundos", ()) or "/" in clave or clave.startswith("."):
        return ""
    base = agentes.base(config)
    if base is not None:
        carpeta = os.path.normpath(str(base / clave)) + "/"
        aqui = next((m for p, m, _ in _carpetas_de_agentes(config) if p == carpeta), "")
        if aqui:
            return aqui
    return next((mundo for _, a in agentes_de_otras(config)
                 if a.get("clave") == clave and (mundo := vigente(config, str(a.get("mundo") or "")))), "")


def de_agente(config, clave: str) -> str:
    """El mundo de un agente residente: el que declara su agente.toml (`declarado_de_agente`) y, si no, el de su
    carpeta (`[agentes] carpeta`/<clave>, desde la raíz de aquí, como la de un hilo de otra máquina); "" si no calza o
    no hay carpeta de agentes."""
    from telar import agentes

    clave = str(clave or "").strip()
    base = agentes.base(config) if clave and getattr(config, "mundos", ()) else None
    if base is None:
        return ""
    return declarado_de_agente(config, clave) or de_ruta(config, str(base / clave))


class Interlocutor(NamedTuple):
    """El agente con que la persona habla en un mundo: el mundo, su carpeta y su nombre, que es el de su hilo."""

    mundo: str
    clave: str
    nombre: str


def interlocutores(config) -> dict[str, Interlocutor]:
    """El de cada mundo que declara uno (`[mundos.<n>] interlocutor`, su carpeta o su nombre) y existe: aquí o, si su
    carpeta todavía no llega, en otra máquina, por su foto. El que nombra a uno que no hay lo dice `telar doctor`."""
    from telar import agentes

    con = [m for m in getattr(config, "mundos", ()) or () if m.interlocutor]
    if not con:
        return {}
    hay = [(a.clave, a.nombre) for a in agentes.descubrir(config)]
    hay += [(str(a["clave"]), str(a.get("nombre") or a["clave"])) for _, a in agentes_de_otras(config)]
    salida = {}
    for m in con:
        busca = agentes.ficha(m.interlocutor)
        par = next((p for p in hay if busca in (agentes.ficha(p[0]), agentes.ficha(p[1]))), None)
        if par:
            salida[m.nombre] = Interlocutor(m.nombre, *par)
    return salida


def segun_horario(config, ahora=None) -> str:
    """El mundo que rige a esa hora: el único cuyo horario la contiene; si ninguno, o más de uno, el de `[mundos] fuera`
    ("" ambos). Lo que la persona eligió a mano es de su navegador, y aquí no se sabe."""
    from datetime import datetime

    from telar import horario

    en = [m.nombre for m in getattr(config, "mundos", ()) or () if horario.rige(m.horario, ahora or datetime.now())]
    return en[0] if len(en) == 1 else getattr(config, "mundos_fuera", "") or ""


def interlocutor(config, mundo: str = "", ahora=None) -> Interlocutor:
    """Con quién se habla: el de ese mundo o, sin decir cuál, el del que rige por horario y, si ese no tiene (o rigen
    todos), el del primero que tenga uno. LookupError, con una frase que dice qué falta, si no hay."""
    hay, nombres = interlocutores(config), declarados(config)
    if not nombres:
        raise LookupError("no hay mundos declarados, así que ninguno tiene interlocutor (docs/configuracion.md, «[mundos]»)")
    if mundo:
        pedido = vigente(config, mundo)
        if not pedido:
            raise LookupError(f"no hay un mundo «{mundo}» (hay: {', '.join(nombres)})")
    else:
        rige = segun_horario(config, ahora)
        pedido = rige if rige in hay else next((n for n in nombres if n in hay), "")
    if pedido in hay:
        return hay[pedido]
    if not pedido:
        raise LookupError("ningún mundo tiene interlocutor: se declara con `interlocutor = \"<agente>\"` en su [mundos.<nombre>]")
    dicho = next(m.interlocutor for m in config.mundos if m.nombre == pedido)
    raise LookupError(f"el interlocutor de «{pedido}» es «{dicho}», y no hay un agente residente con ese nombre (telar agentes)"
                      if dicho else f"el mundo «{pedido}» no tiene interlocutor: se declara con `interlocutor = \"<agente>\"` en [mundos.{pedido}]")


def colores(config) -> dict[str, str]:
    """El color de cada mundo: el que declara, o el primero de COLORES que no haya tomado otro (en su orden)."""
    mundos = getattr(config, "mundos", ()) or ()
    usados = {m.color for m in mundos if m.color}
    libres = [c for c in COLORES if c not in usados]
    salida = {}
    for m in mundos:
        salida[m.nombre] = m.color or (libres.pop(0) if libres else COLORES[0])
    return salida


def para_la_pagina(config) -> list[dict]:
    """Los mundos como los dice `telar config --json`: nombre, áreas, rutas, etiquetas, su color ya resuelto, su
    horario (cada tramo con su texto y lo que quiere decir: los días, de 0 domingo a 6 sábado, y los minutos), su tema
    ("" si no declara uno: el del modo), sus modos (las claves, en su orden: el primero es al que entra la página; [] si
    no los declara: todos), su arte (la clave del dibujo de su tarjeta en la ventana de mundos; "" el que le toca) y su
    interlocutor (la carpeta del agente; "" ninguno, y lo que se declaró, si no hay un agente así)."""
    color = colores(config)
    quien = interlocutores(config)
    return [{"nombre": m.nombre, "areas": list(m.areas), "rutas": list(m.rutas), "etiquetas": list(m.etiquetas),
             "color": color[m.nombre], "horario": [t.json() for t in m.horario], "tema": m.tema,
             "modos": list(m.modos), "arte": m.arte,
             "interlocutor": quien[m.nombre].clave if m.nombre in quien else m.interlocutor}
            for m in getattr(config, "mundos", ()) or ()]


# ── ⚙ mundos: verlos y cambiarlos desde la página (`GET`, `PUT`, `PATCH` y `DELETE /mundos`) ──

#: lo que dice un mundo, en el orden en que lo muestra ⚙ mundos
CAMPOS = ("horario", "color", "tema", "arte", "interlocutor", "modos", "etiquetas", "areas", "rutas")


def por_que_agente(config, clave: str, etiquetas=()) -> dict:
    """El mundo de un agente residente y qué lo pone ahí, como se deriva el de su hilo: el que declara su agente.toml
    (`por` «agente.toml», `valor` `mundo = "…"`), que le gana a todo; si no, una etiqueta de su hilo que un mundo declara
    (`por` «etiqueta», `valor` cuál) y, si no, la ruta declarada que calza con su carpeta (`por` «ruta», `valor` la ruta
    como se declaró). Sin nada, `mundo` y `por` vacíos: sin clasificar, se ve en todos."""
    from telar import agentes

    declarado = declarado_de_agente(config, clave)
    if declarado:
        return {"mundo": declarado, "por": "agente.toml", "valor": f'mundo = "{declarado}"'}
    mundo = de_etiquetas(config, etiquetas)
    if mundo:
        suyas = next(m.etiquetas for m in config.mundos if m.nombre == mundo)
        return {"mundo": mundo, "por": "etiqueta", "valor": next(str(e).strip() for e in etiquetas if str(e).strip() in suyas)}
    base = agentes.base(config) if clave else None
    mundo, ruta = ruta_que_calza(config, str(base / clave)) if base is not None else ("", "")
    return {"mundo": mundo, "por": "ruta" if mundo else "", "valor": ruta}


def _mostrar(config, carpeta: Path) -> str:
    """Una carpeta como la lee la persona: desde la raíz si está dentro, o con `~`."""
    try:
        return f"{Path(carpeta).relative_to(Path(config.raiz))}/"
    except ValueError:
        texto, casa = str(carpeta), str(Path.home())
        return f"{'~' + texto[len(casa):] if texto.startswith(casa + os.sep) else texto}/"


def para_la_configuracion(config, etiquetas: dict | None = None) -> dict:
    """Lo que muestra ⚙ mundos (`GET /mundos`): cada mundo como lo da `para_la_pagina`, con el color que declara
    (`color_propio`; "" si toma uno por orden), dónde vive (`vive`: "raiz", todas las máquinas; "maquina", solo esta), los campos que
    esta máquina pisa (`pisa`) y las rutas y etiquetas que agrega (`solo_aqui`); `fuera` y de dónde sale (`fuera_vive`); el archivo
    de la raíz (`raiz`, "" sin
    raíz), por qué no se lee (`error_raiz`) y lo que no calza con esta máquina (`sobran_raiz`); dónde se pisan los
    horarios (`choques`, telar.horario.choques); las tintas que puede llevar uno (`tintas`) y los temas
    (`temas`); los modos que puede tener uno (`modos`: los de fábrica y los de `[modos]`, cada uno con su clave y su
    nombre); y cada agente residente con su carpeta, su mundo y por qué (`por_que_agente`), y qué pasa con él con otro
    mundo puesto (`fuera_de_su_mundo`, de su agente.toml: esconder o ver). `etiquetas` (hilo → las
    suyas), las de los hilos de los agentes; sin ellas, las del estado de esta máquina."""
    from telar import agentes as mod_agentes
    from telar import temas as mod_temas
    from telar.config import TINTAS_MUNDO

    propios = {m.nombre: m.color for m in getattr(config, "mundos", ()) or ()}
    salida_agentes = []
    if propios:
        if etiquetas is None:
            from telar import estado as mod_estado

            try:
                etiquetas = mod_estado.abrir(config).etiquetas()
            except Exception:  # noqa: BLE001 - sin el estado, cada agente por su carpeta
                etiquetas = {}
        for a in mod_agentes.descubrir(config):
            salida_agentes.append({"clave": a.clave, "nombre": a.nombre, "carpeta": _mostrar(config, a.carpeta),
                                   **por_que_agente(config, a.clave, etiquetas.get(a.nombre, ())),
                                   "fuera_de_su_mundo": a.fuera_de_su_mundo})
    from telar import modos as mod_modos

    from telar import mundos_raiz

    donde = getattr(config, "mundos_donde", {}) or {}
    archivo_raiz = getattr(config, "mundos_archivo", None)
    vive, campos, aqui = (donde.get(k) or {} for k in ("mundos", "campos", "aqui"))
    return {"mundos": [{**m, "color_propio": propios[m["nombre"]], "vive": vive.get(m["nombre"], "maquina"),
                        "pisa": [k for k, v in campos.get(m["nombre"], {}).items()
                                 if v == "maquina" and k in mundos_raiz.CAMPOS and k not in mundos_raiz.SE_SUMAN],
                        "solo_aqui": aqui.get(m["nombre"], {})}
                       for m in para_la_pagina(config)],
            "fuera": getattr(config, "mundos_fuera", "") or "", "fuera_vive": donde.get("fuera", ""),
            "raiz": str(archivo_raiz or ""), "error_raiz": getattr(config, "mundos_error", "") or "",
            "sobran_raiz": list(getattr(config, "mundos_sobran", ()) or ()),
            "choques": mundos_raiz.choques_de(config),
            "tintas": list(TINTAS_MUNDO),
            "temas": list(mod_temas.que_hay(config)),
            "modos": [{"clave": m["clave"], "nombre": m["nombre"]} for m in mod_modos.todos(config)],
            "agentes": salida_agentes}


def _destino(ruta) -> Path:
    from telar import config as mod_config

    return Path(ruta).expanduser() if ruta is not None else mod_config.ruta_config()


def _leidos(destino: Path) -> dict:
    """`[mundos]` de ese archivo, tal cual: sus mundos (tablas) y `fuera`."""
    import tomllib

    if not destino.exists():
        return {}
    tabla = tomllib.loads(destino.read_text(encoding="utf-8")).get("mundos", {})
    return tabla if isinstance(tabla, dict) else {}


def _modos_leidos(destino: Path) -> dict:
    """`[modos]` de ese archivo, tal cual (para saber qué modos propios hay)."""
    import tomllib

    if not destino.exists():
        return {}
    tabla = tomllib.loads(destino.read_text(encoding="utf-8")).get("modos", {})
    return tabla if isinstance(tabla, dict) else {}


#: un nombre que va sin comillas en la cabecera de su tabla (`[mundos.trabajo]`); los demás, entre comillas
_SIN_COMILLAS = re.compile(r"[A-Za-z0-9_-]+")


def _tabla_de(nombre: str) -> str:
    return f"mundos.{nombre}" if _SIN_COMILLAS.fullmatch(nombre) else f'mundos."{nombre}"'


def _escribir(destino: Path, texto: str) -> None:
    """Escribe el archivo entero si se sigue leyendo (como `config.escribir_clave`); si no, ErrorDeConfig y nada."""
    from telar import config as mod_config

    antes = destino.read_text(encoding="utf-8") if destino.exists() else ""
    mod_config.revisar_antes_de_escribir(antes, texto, destino)
    destino.parent.mkdir(parents=True, exist_ok=True)
    temporal = destino.with_name(destino.name + ".nuevo")
    temporal.write_text(texto, encoding="utf-8")
    if destino.exists():
        os.chmod(temporal, destino.stat().st_mode & 0o777)
    os.replace(temporal, destino)


def _valor(nombre: str, campo: str, v):
    """Un campo de `[mundos.<nombre>]` como se escribe: las listas, sus textos sin espacios a los lados ni repetidos
    (en un texto, separados por coma); el horario, un texto si es un tramo y una lista si son varios (en un texto,
    separados por «;», porque un tramo lleva comas: «lun,mié 9-13»); el color, el tema, el arte y el interlocutor, un texto; los modos, una
    lista. Vacío: None, que quita la línea (sin modos, el mundo los tiene todos)."""
    from telar.config import ErrorDeConfig

    if v is None:
        return None
    if campo in ("color", "tema", "arte", "interlocutor"):
        if not isinstance(v, str):
            raise ErrorDeConfig(f"mundos.{nombre}.{campo}: se esperaba un texto, llegó {v!r}")
        return v.strip() or None
    if isinstance(v, str):
        v = v.split(";" if campo == "horario" else ",")
    if not isinstance(v, list) or not all(isinstance(x, str) for x in v):
        raise ErrorDeConfig(f"mundos.{nombre}.{campo}: se esperaba una lista de textos, llegó {v!r}")
    lista = list(dict.fromkeys(x.strip() for x in v if x.strip()))
    if not lista:
        return None
    return lista[0] if campo == "horario" and len(lista) == 1 else lista


def limpiar(nombre: str, valores: dict) -> dict:
    """Los campos que se le van a cambiar a un mundo, como se escriben (`_valor`). ErrorDeConfig si uno no es de CAMPOS o no
    tiene su forma."""
    from telar.config import ErrorDeConfig

    sobra = set(valores) - set(CAMPOS)
    if sobra:
        raise ErrorDeConfig(f"mundos.{nombre}.{sorted(sobra)[0]}: no existe ({', '.join(CAMPOS)})")
    return {k: _valor(nombre, k, v) for k, v in valores.items()}


def sin_repetir(leidos: dict, cambios: dict[str, dict]) -> None:
    """Que lo que se le pone a cada mundo (`cambios`) no sea ya de otro de los `leidos`: un área, una ruta o una etiqueta es de
    uno solo. ErrorDeConfig, dicho desde el que se cambia (config.py lo diría desde el último de los dos, que puede ser el
    otro)."""
    from telar.config import ErrorDeConfig

    for campo in ("areas", "rutas", "etiquetas"):
        def clave(x: str) -> str:
            return x.rstrip("/") + "/" if campo == "rutas" else x
        de = {clave(x.strip()): (n, x) for n, m in leidos.items() if isinstance(m, dict) and campo not in cambios.get(n, {})
              for x in m.get(campo) or () if isinstance(x, str)}
        for n, limpio in cambios.items():
            for v in limpio.get(campo) or ():
                otro = de.setdefault(clave(v), (n, v))[0]
                if otro != n:
                    raise ErrorDeConfig(f"mundos.{n}.{campo}: «{v}» ya es de «{otro}»")


def revisar_nombre(nombre: str, hay) -> str:
    """El nombre de un mundo nuevo, limpio. FileExistsError si ya hay uno así; ErrorDeConfig si no sirve."""
    from telar import config as mod_config

    nombre = str(nombre or "").strip()
    if nombre in hay:
        raise FileExistsError(nombre)
    if nombre == "fuera" or not re.fullmatch(r"[^\s,:/.\"'\[\]#=]+", nombre):
        raise mod_config.ErrorDeConfig(f"mundos.{nombre}: un mundo se llama con una palabra, sin espacios ni signos "
                                       "(«,», «:», «/», «.»…), y no «fuera»")
    mod_config._mundos({nombre: {}})  # el nombre, con las reglas de siempre (no «sin-clasificar»)
    return nombre


def renombrar_en(texto: str, viejo: str, nuevo: str) -> str:
    """El texto de una configuración con ese mundo renombrado: su tabla, `[mundos] fuera`, y los modos y los proveedores que lo
    nombran (`[modos.<m>] mundo`, `[proveedores.<p>] mundo`)."""
    import tomllib

    from telar import tablas_toml as tt

    datos = tomllib.loads(texto)

    def tabla(clave: str) -> dict:
        return datos[clave] if isinstance(datos.get(clave), dict) else {}

    texto = tt.renombrar_tabla(texto, ("mundos", viejo), ("mundos", nuevo))
    if tabla("mundos").get("fuera") == viejo:
        texto = tt.poner(texto, ("mundos",), "fuera", nuevo)
    for clave in ("modos", "proveedores"):
        for n, cuerpo in tabla(clave).items():
            if isinstance(cuerpo, dict) and cuerpo.get("mundo") == viejo:
                texto = tt.poner(texto, (clave, n), "mundo", nuevo)
    return texto


def ajustar(ruta, nombre: str, valores: dict) -> dict:
    """Cambia solo esos campos de `[mundos.<nombre>]` (CAMPOS), línea por línea: lo demás del archivo, comentarios
    incluidos, queda como estaba. Vacío (o None) quita la línea: sin horario, el mundo se pone solo a mano; sin color,
    toma el que le toca por orden; sin tema, la página lleva el del modo; sin modos, los tiene todos. Antes de escribir se lee `[mundos]` entero como quedaría, con las reglas de siempre
    (un área, una ruta o una etiqueta en dos mundos es un error, y dice de cuál ya es; un modo que no existe, también, y
    dice cuáles hay). Devuelve lo escrito (None: lo
    quitado). KeyError si no hay ese mundo; ErrorDeConfig si algo no sirve."""
    from telar import config as mod_config
    from telar import temas as mod_temas

    destino = _destino(ruta)
    leidos = _leidos(destino)
    if not isinstance(leidos.get(nombre), dict):
        raise KeyError(nombre)
    limpio = limpiar(nombre, valores)
    sin_repetir(leidos, {nombre: limpio})
    quedaria = {k: v for k, v in leidos[nombre].items() if k not in limpio}
    quedaria.update({k: v for k, v in limpio.items() if v is not None})
    # que se siga leyendo y, si no, por qué (un tema, de fábrica o de los propios de este archivo)
    # (los que ya nombraba y no hay, uno propio que se borró en otra máquina, no impiden cambiar otra cosa)
    nuevos, _ = mod_config._mundos({**leidos, nombre: quedaria}, temas=(*mod_temas.en(destino), *mod_temas.faltan(destino)))
    if "modos" in limpio:
        mod_config._modos_de_mundos([m for m in nuevos if m.nombre == nombre], _modos_leidos(destino))
    for k, v in limpio.items():
        mod_config.escribir_clave(_tabla_de(nombre), k, v, destino)
    return limpio


def crear(ruta, nombre: str) -> str:
    """Agrega `[mundos.<nombre>]`, vacía, después del último mundo (al final del archivo, si no hay ninguno): un mundo
    que todavía no tiene nada suyo, para irle poniendo lo que es suyo. Devuelve el nombre. FileExistsError si ya hay
    uno así; ErrorDeConfig si el nombre no sirve."""
    from telar import tablas_toml

    destino = _destino(ruta)
    leidos = _leidos(destino)
    nombre = revisar_nombre(nombre, [k for k, v in leidos.items() if isinstance(v, dict)])
    texto = destino.read_text(encoding="utf-8") if destino.exists() else ""
    _escribir(destino, tablas_toml.agregar_tabla(texto, ("mundos", nombre)))
    return nombre


def borrar(ruta, nombre: str) -> bool:
    """Quita `[mundos.<nombre>]` y, si rige fuera de todo horario, `[mundos] fuera` (vuelve a ser ambos): lo que era
    suyo queda sin clasificar. True si estaba."""
    from telar import config as mod_config
    from telar.unirse import quitar_tabla

    destino = _destino(ruta)
    leidos = _leidos(destino)
    if not isinstance(leidos.get(nombre), dict):
        return False
    texto = destino.read_text(encoding="utf-8")
    nuevo = quitar_tabla(texto, f"mundos.{nombre}")
    if nuevo == texto:
        return False
    if leidos.get("fuera") == nombre:
        mod_config.escribir_clave("mundos", "fuera", None, destino)
        nuevo = quitar_tabla(destino.read_text(encoding="utf-8"), f"mundos.{nombre}")
    _escribir(destino, nuevo)
    return True


def poner_fuera(ruta, valor: str) -> str:
    """`[mundos] fuera`: el mundo que rige fuera de todo horario; vacío, ambos (se quita la línea). Devuelve lo
    escrito. ErrorDeConfig si no es uno de los declarados."""
    from telar import config as mod_config

    destino = _destino(ruta)
    valor = str(valor or "").strip()
    nombres = [k for k, v in _leidos(destino).items() if isinstance(v, dict)]
    if valor and valor not in nombres:
        raise mod_config.ErrorDeConfig(f"mundos.fuera: el nombre de uno de los mundos declarados "
                                       f"({', '.join(nombres) or 'no hay'}); llegó {valor!r}")
    mod_config.escribir_clave("mundos", "fuera", valor or None, destino)
    return valor


def de_tarea(config, mundo: str = "", proyecto: str = "", area: str = "") -> str:
    """El mundo de una tarea: el que dice, si esta configuración lo declara; si no, el de la carpeta de su `proyecto`.
    `area`, la forma de antes, si el archivo todavía la dice (`de_antes`): vale después de su mundo."""
    return vigente(config, mundo) or de_antes(config, area) or de_ruta(config, proyecto)


def de_fila(config, fila: dict) -> str:
    """El mundo de una fila de `telar hoy` o de una casilla (telar.ordenes.pendientes). Una tarea de un proveedor, por
    el que dice y su `proyecto`; una casilla de un documento, por la carpeta de su documento (`ruta`). La `ruta` de una tarea
    no cuenta: es la del hilo al que se la llevaría, y ese sale de su título."""
    de_proveedor = bool(fila.get("proveedor"))
    m = de_tarea(config, str(fila.get("mundo") or "") if de_proveedor else "", str(fila.get("proyecto") or ""),
                 str(fila.get("area") or "") if de_proveedor else "")
    return m or ("" if de_proveedor else de_ruta(config, str(fila.get("ruta") or "")))


def pedidos(config, mundos) -> set[str]:
    """Los mundos de un filtro (`--mundo`, `?mundo=`), validados: un nombre declarado, o `sin-clasificar` (que
    queda como ""). Uno que no existe, ErrorDeServicio 404; vacío, set() (no filtra)."""
    pedidos = [str(m).strip() for m in mundos or () if str(m).strip()]
    if not pedidos:
        return set()
    hay = declarados(config)
    if not hay:
        raise ErrorDeServicio("esta configuración no declara mundos ([mundos]): no hay por cuál filtrar", 404)
    raros = [m for m in pedidos if not vigente(config, m) and m != SIN_CLASIFICAR]
    if raros:
        raise ErrorDeServicio(f"no hay un mundo «{raros[0]}»: {', '.join((*hay, SIN_CLASIFICAR))}", 404)
    return {"" if m == SIN_CLASIFICAR else vigente(config, m) for m in pedidos}


def calza(mundo: str, filtro: set[str]) -> bool:
    """Si una cosa de ese mundo pasa el filtro (vacío: todas)."""
    return not filtro or (mundo or "") in filtro


class Clasificador:
    """El mundo de lo que necesita mirar los hilos: un hilo (por su carpeta, su agente o el hilo del que cuelga) y lo
    que se nombra por una dirección. Lee los hilos una vez, la primera que hace falta: los de esta máquina
    (`_comun.tejer`) y los de las otras, de su última foto (telar.espejo), esté o no en línea."""

    def __init__(self, ctx, hilos: dict[tuple[str, str], dict] | None = None):
        """`hilos`, si ya se tienen ({(nombre, máquina): hilo}, máquina "" la de aquí): no se vuelven a leer."""
        self.ctx = ctx
        self.config = ctx.config
        self._hilos: dict[tuple[str, str], dict] | None = hilos
        self._cache: dict[tuple[str, str], str] = {}

    # ── los hilos ──
    def preparar(self) -> None:
        """Lee los hilos (lo hace sola la primera vez que hace falta; quien quiera, la adelanta en otro hilo)."""
        if self._hilos is not None:
            return
        hilos: dict[tuple[str, str], dict] = {}
        try:
            from telar.ordenes import _comun

            tel = _comun.tejer(self.ctx, con_ficha=False)
            for h in tel.hilos:
                if not h.remoto:
                    j = _comun.json_hilo(h, tel, con_ficha=False)
                    hilos[(h.nombre, "")] = {k: j.get(k) for k in ("nombre", "relativa", "ruta", "agente", "padre", "etiquetas")}
        except Exception:  # noqa: BLE001 - sin hilos legibles, lo que depende de ellos queda sin clasificar
            pass
        try:
            from telar import espejo

            for foto in espejo.leer_todos(self.config):
                for j in foto.get("hilos") or []:
                    if isinstance(j, dict) and j.get("nombre") and not j.get("remoto"):
                        hilos.setdefault((str(j["nombre"]), str(foto.get("nombre") or "")), j)
        except Exception:  # noqa: BLE001
            pass
        self._hilos = hilos

    def _hilo(self, nombre: str, maquina: str = "") -> dict | None:
        self.preparar()
        assert self._hilos is not None
        if maquina:
            return self._hilos.get((nombre, maquina)) or self._hilos.get((nombre, ""))
        # sin máquina: el de aquí, y si no, el de otra
        return self._hilos.get((nombre, "")) or next((j for (n, _), j in self._hilos.items() if n == nombre), None)

    def de_hilo(self, nombre: str, maquina: str = "", _vistos: frozenset = frozenset()) -> str:
        """El mundo de un hilo: el de sus etiquetas, si un mundo las declara; si no, el de la carpeta de su proyecto;
        si no calza, el de la carpeta de su agente residente; si tampoco, el del hilo del que cuelga. "" si nada calza
        o no se lo encuentra."""
        if not declarados(self.config) or not nombre:
            return ""
        clave = (nombre, maquina)
        if clave in self._cache:
            return self._cache[clave]
        j = self._hilo(nombre, maquina)
        mundo = ""
        if j is not None:
            # la relativa es desde la raíz de la máquina donde vive el hilo: se lee desde la de aquí (la misma casa).
            # Un hilo en la raíz misma no está en ningún proyecto: su agente o su padre dicen más que la raíz entera
            relativa = str(j.get("relativa") or "").strip()
            # el mundo que declara su agente (agente.toml) le gana a todo: lo privado de un agente no se le escapa a
            # una etiqueta puesta a mano ni a una carpeta de otro mundo
            mundo = declarado_de_agente(self.config, str(j.get("agente") or ""))
            mundo = mundo or de_etiquetas(self.config, j.get("etiquetas"))
            mundo = mundo or (de_ruta(self.config, relativa) if relativa not in ("", ".") else "")
            mundo = mundo or self._de_agente(j)
            padre = str(j.get("padre") or "")
            if not mundo and padre and padre not in _vistos:
                mundo = self.de_hilo(padre, maquina, _vistos | {nombre})
            if not mundo and relativa == ".":
                mundo = de_ruta(self.config, ".")
        self._cache[clave] = mundo
        return mundo

    def _de_agente(self, j: dict) -> str:
        return de_agente(self.config, str(j.get("agente") or ""))

    # ── una dirección ──
    def de_direccion(self, direccion: str) -> str:
        """El mundo de lo que nombra una dirección: un hilo o un permiso (su hilo), un proyecto (su carpeta), un
        archivo (su ruta). "" en lo demás."""
        from telar import objetos

        try:
            d = objetos.leer(direccion)
        except ErrorDeServicio:
            return ""
        if d.tipo in ("hilo", "permiso"):
            return self.de_hilo(d.id, d.maquina)
        if d.tipo == "proyecto":
            return de_ruta(self.config, d.id)
        if d.tipo == "archivo":
            # archivo:<máquina>:<ruta>
            _, _, ruta = d.id.partition(":")
            return de_ruta(self.config, ruta or d.id)
        return ""

    def agente_de_hilo(self, nombre: str, maquina: str = "", _vistos: frozenset = frozenset()) -> str:
        """El agente residente del que es un hilo: el suyo (su carpeta) y, si no tiene, el del hilo del que cuelga (un
        hijo de un agente que trabaja en otra carpeta). "" si de ninguno o no se lo encuentra."""
        j = self._hilo(nombre, maquina) if nombre else None
        if j is None:
            return ""
        padre = str(j.get("padre") or "")
        return str(j.get("agente") or "") or (self.agente_de_hilo(padre, maquina, _vistos | {nombre})
                                              if padre and padre not in _vistos else "")

    def agente_de_direccion(self, direccion: str) -> str:
        """El agente residente del que es lo que nombra una dirección: un hilo o un permiso, el de su hilo
        (`agente_de_hilo`); un agente (`agente:<clave>`), él; un proyecto o un archivo, el de la carpeta donde vive si
        declara su mundo (`agente_de_ruta`). "" en lo demás."""
        from telar import objetos

        try:
            d = objetos.leer(direccion)
        except ErrorDeServicio:
            return ""
        if d.tipo in ("hilo", "permiso"):
            return self.agente_de_hilo(d.id, d.maquina)
        if d.tipo == "agente":
            return d.id
        if d.tipo == "proyecto":
            return agente_de_ruta(self.config, d.id)
        if d.tipo == "archivo":
            _, _, ruta = d.id.partition(":")
            return agente_de_ruta(self.config, ruta or d.id)
        return ""

    def agente_de_espera(self, e) -> str:
        """El agente residente del que es una espera: el del primero de sus enlaces que sea de uno (el hilo de un
        permiso, el hilo al que iba un mensaje, el agente que pregunta, la carpeta de su proyecto). "" si de ninguno."""
        return next((a for a in (self.agente_de_direccion(x) for x in e.enlaces or ()) if a), "")

    def de_espera(self, e) -> str:
        """El mundo de una espera que no lo dijo su tipo: el de su enlace principal (el hilo de un permiso, el hilo
        al que iba un mensaje, el proyecto de lo que traiga un módulo)."""
        return self.de_direccion(e.enlaces[0]) if e.enlaces else ""
