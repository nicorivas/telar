"""Si cada repositorio que la página lee está al día con el suyo de arriba, y traer lo que falta cuando se puede sin
pisar nada.

La página muestra lo que hay en el disco de su máquina. Si el repositorio de un equipo va atrás de su origen (otra
máquina subió fichas nuevas, cambió nombres), la persona mira una copia vieja y cree que los cambios no se hicieron. Y al
revés: lo que se commiteó aquí y no subió (un campo cambiado desde la página en un repositorio que telar no sube solo,
telar.campos) no lo ve nadie más. Esto lo mide en cada máquina y la franja de avisos lo dice
(`pagina/src/web/repos-al-dia.ts`): «equipo: 24 atrás · 3 sin subir».

**Qué se mira.** La raíz y los `[repos]` de la configuración (los mismos que lee la página), cada repositorio una vez
aunque se declare dos veces. De cada uno, con su rama de arriba (`@{u}`): cuántos commits tiene arriba que aquí no
(`atras`) y cuántos aquí que arriba no (`sin_subir`), los títulos de unos cuantos y de cuándo es lo último de arriba. Eso
es leer refs locales: no sale a la red y se calcula cada vez que se pide.

**Lo de arriba, al día.** Saber lo de arriba pide un `git fetch` de la rama de arriba, que solo cambia las refs remotas:
nunca el árbol de trabajo ni la rama. Lo hace `telar serve` cada `[al_dia] cada` (5 min si la tabla no lo dice; sin
la tabla, apagado: nada sale a la red ni se avisa), y la página al
abrirse lo pide (`revisar`: si el último intento es de hace menos de `MINIMO`, no se repite). Cada fetch tiene tope
(`[al_dia] tope`, 20 s): al pasarlo se mata con su grupo de procesos (el ssh incluido), y uno sin red o colgado queda
como `falla` del repositorio, sin trabar nada. Corre en un hilo aparte: quien pide recibe lo que hay y, cuando el fetch
termina, `<estado>/repos/al-dia.json` cambia y la página lo vuelve a leer (el aviso «repos» de `/eventos`). Sin pedir
nada a git que pida credenciales: sin terminal, ssh y https fallan en vez de preguntar. El fetch toma el candado de
commitear y subir del repositorio (telar.git) sin esperar: dos fetch a la vez chocan en la ref, y el de un `telar commit`
fallaba; si otro lo tiene, ese repositorio espera a la vuelta siguiente.

**Traer** (`traer`), lo que la persona elige en el aviso:

    solo atrás      `git merge --ff-only` de arriba: avanza la rama sin tocar lo sin commitear que no cambia. Si git se
                    niega (un archivo sin commitear de aquí se pisaría), no se fuerza nada y se dice cuáles. Tampoco
                    se pisa uno que git ignora (`--no-overwrite-ignore`: sin eso, git lo reemplaza sin decir nada), ni
                    se aparta aunque la persona tenga `merge.autostash` (`--no-autostash`)
    divergió        atrás y con commits sin subir: no se rebasa, no se aparta nada, no se resetea. Se dice que hay que
                    sincronizar, y el aviso ofrece el atajo que lo encarga (`[al_dia] sincronizar`)
    al día          nada

Al traer se toma el candado del repositorio que usan commitear y subir (telar.git), sin esperar: si otro lo tiene, se
dice y no se trae. Después, lo guardado de los proveedores se olvida (telar.alla), para que la página vea lo nuevo.

**Traer solo** (`[al_dia] traer`, apagado de fábrica: la raíz, uno de `[repos]` por su nombre, o todos). Después de cada
fetch que salió bien, lo mismo que el botón en los que se declaren, con un cuidado más, porque nadie está mirando: no
toca un repositorio a medias de un merge, un rebase o un cherry-pick (`a_medias`). Si el candado es de otro, queda para la vuelta siguiente. Lo último que trajo solo queda en
`al-dia.json` (`traido_solo`), y por qué no pudo, mientras siga igual, en `intento_solo`: lo dicen el aviso y `telar
doctor`. Cada cosa, una vez, es una línea de `<estado>/repos/traer.log` (`REGISTRO`).

**Traer al aviso** (`al_aviso`). Lo que otra máquina escribe en un documento (una decisión, una tarea) y sube, aquí llega
como un aviso por el bus en segundos (telar.reparto), pero el commit llegaba recién con la vuelta de `cada`: la persona
oía «te dejé una decisión» y la página no la mostraba hasta minutos después. Ahora, si el aviso es de una colección de
documentos (`DE_DOCUMENTOS`) y esta máquina trae sola, los repositorios de `[al_dia] traer` se traen como en la vuelta,
a los 3, 15 y 60 s del aviso (`REINTENTOS`: la subida puede llegar después que el aviso), y se para apenas la rama de
aquí avanza, o queda dicho por qué no pudo. Que otro programa haya hecho fetch entre medio no cuenta como traído. Vale
igual para lo que la otra máquina escribió porque esta se lo pidió, que llega en la respuesta y no en el aviso.
Diez avisos seguidos son una ronda, y nunca hay dos trayendo el mismo repositorio (un hilo por repositorio, y el
candado del fetch). El aviso de que la otra trajo (`TRAIDO`) no cuenta: eso ya estaba arriba. Después de traer se anotan
`tareas`, `hilos` y `preguntas` (`TRAIDO_CAMBIA`), y la página relee lo que muestra de ellas, lo que espera incluido.

**Las otras máquinas.** Cada `telar serve` mide lo suyo. La página pide además lo de las otras en línea por el bus
(`repos-al-dia`, `repos-traer`), con poca espera: la que no contesta no se dice.

    estado(config)                 los repositorios de aquí, como están ahora (sin red)
    revisar(config, forzar=False)  el fetch de los que toca, en un hilo aparte (devuelve si lo lanzó)
    revisar_ya(config, forzar)     lo mismo, esperando (lo usa el ciclo de serve)
    traer(config, repo)            traer lo de arriba a uno, si se puede sin pisar nada
    al_aviso(config, coleccion)    traer pronto los que se traen solos, porque otra máquina escribió documentos
    de_todas(config, revisar)      los de aquí y los de las otras máquinas en línea, para la página
"""

from __future__ import annotations

import fcntl
import json
import os
import signal
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

__all__ = ["estado", "revisar", "revisar_ya", "traer", "al_aviso", "de_todas", "repositorios", "CADA", "TOPE", "MINIMO"]

#: de fábrica, cada cuánto se trae lo de arriba (segundos): apagado, sin `[al_dia]` telar no sale de la máquina.
#: Declarar la tabla lo enciende, cada 5 min si no dice `cada` (telar.config.AL_DIA_CADA)
CADA = 0.0
#: de fábrica, lo más que espera un fetch (segundos): `[al_dia] tope`
TOPE = 20.0
#: lo más que espera el merge que nadie pidió (segundos): matado a medias deja el árbol a medio escribir y el `index.lock`
#: puesto, y en una máquina cargada un minuto puede no alcanzar
TOPE_SOLO = 600.0
#: lo que pide la página al abrirse no repite un fetch de hace menos de esto (segundos)
MINIMO = 60.0
#: cuántos títulos de commits se mandan de cada lista (la cuenta va entera)
TITULOS = 8
#: cuánto se espera a otra máquina (segundos)
ESPERA = 6
#: donde queda lo que se sabe de cada fetch, en el estado de esta máquina
ARCHIVO = Path("repos") / "al-dia.json"
#: lo que se trajo solo y lo que no se pudo: una línea JSON por cada cosa nueva, las últimas LINEAS
REGISTRO = Path("repos") / "traer.log"
LINEAS = 200
#: lo que git deja en su carpeta a mitad de algo, y cómo se llama
A_MEDIAS = (("MERGE_HEAD", "un merge"), ("rebase-merge", "un rebase"), ("rebase-apply", "un rebase"),
            ("CHERRY_PICK_HEAD", "un cherry-pick"), ("REVERT_HEAD", "un revert"), ("sequencer", "un cherry-pick"),
            ("BISECT_LOG", "un bisect"))

#: las colecciones (telar.cambios) que se anotan después de traer, sin dirección: lo que llegó pudo cambiar cualquier
#: tarea, ficha de hilo o decisión, y la página relee lo que muestra de ellas
TRAIDO_CAMBIA = ("tareas", "hilos", "preguntas")
#: el «qué» de esas anotaciones: un aviso de otra máquina que solo dice esto no trae nada que no esté ya arriba
TRAIDO = "traido"
#: las colecciones que se escriben en documentos de un repositorio: si otra máquina numera un cambio de una, lo más
#: probable es que lo haya commiteado y lo esté subiendo (`al_aviso`)
DE_DOCUMENTOS = frozenset({"tareas", "preguntas", "proyectos", "ideas", "fechas", "archivos", "comentarios", "agentes"})
#: después del aviso de otra máquina, cuándo se intenta traer (segundos desde el aviso): la subida puede llegar después
#: que el aviso, y se para apenas llega algo
REINTENTOS = (3.0, 15.0, 60.0)

_revisando = threading.Lock()
_candado_archivo = threading.Lock()
#: los avisos de otra máquina, por repositorio: cuándo llegó el último (time.monotonic) y quién los atiende
_avisos: dict[Path, float] = {}
_atendiendo: dict[Path, threading.Thread] = {}
_avisos_candado = threading.Lock()


# ── la configuración ──

def cada(config) -> float:
    """Cada cuántos segundos se trae lo de arriba; 0 es apagado (sin fetch y sin avisos)."""
    return float(getattr(getattr(config, "al_dia", None), "cada", CADA))


def tope(config) -> float:
    return float(getattr(getattr(config, "al_dia", None), "tope", TOPE))


def atajo_sincronizar(config) -> dict | None:
    """El atajo que encarga sincronizar (`[al_dia] sincronizar`, su tecla; sin decirla, el de `[atajos]` cuyo mensaje es
    /sincronizar): {tecla, nombre}, o None si no hay."""
    tecla = getattr(getattr(config, "al_dia", None), "sincronizar", None)
    atajos = list(getattr(config, "atajos", ()) or ())
    if tecla is None:
        a = next((a for a in atajos if a.mensaje.strip().split(" ")[0] == "/sincronizar"), None)
    else:
        a = next((a for a in atajos if a.tecla == tecla), None)
    return {"tecla": a.tecla, "nombre": a.nombre} if a else None


# ── git, con tope ──

def _git(repo: Path, *args: str, tope_s: float = 10.0) -> tuple[int, str, str]:
    """Un git sin terminal ni preguntas, que se mata con todo su grupo (el ssh que lanzó) si pasa el tope: con
    `subprocess.run(timeout=…)` el ssh nieto quedaba con la salida abierta y la espera no terminaba. (código, salida,
    error); 124 si pasó el tope."""
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "LC_ALL": "C"}
    try:
        p = subprocess.Popen(["git", "-C", str(repo), *args], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                             stderr=subprocess.PIPE, text=True, env=env, start_new_session=True)
    except OSError as e:
        return 127, "", str(e)
    try:
        salida, error = p.communicate(timeout=tope_s)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(p.pid, signal.SIGKILL)
        except OSError:
            pass
        try:
            p.communicate(timeout=2)
        except (subprocess.TimeoutExpired, ValueError):
            pass
        return 124, "", f"no respondió en {tope_s:.0f} s"
    return p.returncode, salida, error


def _linea(texto: str, largo: int = 200) -> str:
    t = " ".join(l.strip() for l in texto.splitlines() if l.strip() and l.strip() != "hint:")
    return t if len(t) <= largo else t[: largo - 1] + "…"


def _toplevel(ruta: Path) -> Path | None:
    if not ruta.is_dir():
        return None
    c, out, _ = _git(ruta, "rev-parse", "--show-toplevel")
    return Path(out.strip()) if c == 0 and out.strip() else None


def repositorios(config) -> list[tuple[str, Path]]:
    """Los repositorios que lee la página: los `[repos]` y la raíz, cada uno una vez (por su carpeta de git), con su
    nombre (el de `[repos]`; la raíz sin declarar, el de su carpeta). Los que no están en esta máquina, no."""
    candidatos = [(r.nombre, Path(r.ruta).expanduser()) for r in getattr(config, "repos", ()) or ()]
    raiz = getattr(config, "raiz", None)
    if raiz:
        candidatos.append((Path(raiz).name or "raíz", Path(raiz).expanduser()))
    salida, vistos = [], set()
    for nombre, ruta in candidatos:
        top = _toplevel(ruta)
        if top is None or top.resolve() in vistos:
            continue
        vistos.add(top.resolve())
        salida.append((nombre, top))
    return salida


def se_traen_solos(config) -> tuple[set[Path], list[str]]:
    """Los repositorios que `[al_dia] traer` pide traer solos (sus carpetas de git, resueltas), y los nombres que no son de
    ninguno de `[repos]`. Por su carpeta y no por su nombre: la raíz declarada también en `[repos]` es una sola."""
    pedidos = tuple(getattr(getattr(config, "al_dia", None), "traer", ()) or ())
    if not pedidos:
        return set(), []
    if "todos" in pedidos:
        return {r.resolve() for _, r in repositorios(config)}, []
    rutas = {r.nombre: r.ruta for r in getattr(config, "repos", ()) or ()}
    if getattr(config, "raiz", None):
        rutas["raiz"] = config.raiz
    tops = (_toplevel(Path(rutas[n]).expanduser()) for n in pedidos if n in rutas)
    return {t.resolve() for t in tops if t is not None}, [n for n in pedidos if n not in rutas]


# ── lo que se sabe de cada fetch ──

def _ruta_archivo(config) -> Path:
    return Path(config.estado) / ARCHIVO


def _leer(config) -> dict:
    try:
        d = json.loads(_ruta_archivo(config).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return d if isinstance(d, dict) else {}


#: lo que cada fetch anota aunque no haya llegado nada
HORAS = ("intento", "intento_t", "revisado", "revisado_t")
#: lo que un fetch no borra: lo último que se trajo, y por qué no se pudo traer solo
QUEDA = ("traido", "traido_solo", "intento_solo")


def _anotar(config, ruta: Path, dato: dict) -> None:
    with _candado_archivo:
        d = _leer(config)
        antes = d.get(str(ruta)) or {}
        d[str(ruta)] = dato
        destino = _ruta_archivo(config)
        destino.parent.mkdir(parents=True, exist_ok=True)
        tmp = destino.with_name(f".{destino.name}.{os.getpid()}.tmp")
        tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, destino)
    from telar import cambios

    # cada fetch deja su hora: solo cuenta si dice algo distinto (llegó algo, o empezó a fallar)
    if {k: v for k, v in dato.items() if k not in HORAS} != {k: v for k, v in antes.items() if k not in HORAS}:
        cambios.anotar(config, "repos", f"repo:{ruta.name}", "fetch", por="telar")


def _ahora() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def _arriba(repo: Path) -> str:
    """La rama de arriba (`origin/main`), o "" si no tiene (o el HEAD está suelto)."""
    c, out, _ = _git(repo, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}")
    return out.strip() if c == 0 else ""


def _fetch(config, repo: Path, solo: bool = False) -> dict:
    """Trae la rama de arriba de `repo` (solo sus refs remotas) y anota cómo le fue. Con `solo` (`[al_dia] traer`), si el
    fetch salió bien, además avanza la rama cuando se puede sin pisar nada."""
    arriba = _arriba(repo)
    dato = {"intento": _ahora(), "intento_t": time.time()}
    if not arriba:
        dato["falla"] = ""
        _anotar(config, repo, {**_leer(config).get(str(repo), {}), **dato})
        return dato
    remoto, _, rama = arriba.partition("/")
    # con el candado de commitear y subir (telar.git), sin esperar: dos fetch a la vez chocan en el candado de la ref, y
    # el de un `telar commit` que falla deja su subida sin hacer. Si lo tiene otro, que ya trae lo de arriba, esta vuelta
    # no; y uno que llega mientras tanto espera a lo más el tope
    with open(_git_comun(repo) / "telar-subir.lock", "w") as candado:
        try:
            fcntl.flock(candado, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return {**dato, "ocupado": True}
        c, _, err = _git(repo, "-c", "gc.auto=0", "-c", "maintenance.auto=false", "fetch", "--quiet", "--no-tags",
                         "--no-recurse-submodules", remoto, rama, tope_s=tope(config))
    # antes de anotar el fetch: si no, la página alcanza a mostrar «1 atrás» de algo que ya se está trayendo
    del_solo = _traer_solo(config, repo) if solo and c == 0 else {}
    antes = _leer(config).get(str(repo), {})
    dato.update({k: antes[k] for k in QUEDA if k in antes}, **del_solo)
    if not dato.get("intento_solo") or not solo:
        dato.pop("intento_solo", None)
    if c == 0:
        dato.update(revisado=dato["intento"], revisado_t=dato["intento_t"], falla="")
    else:
        dato.update(revisado=antes.get("revisado", ""), revisado_t=antes.get("revisado_t", 0), falla=_linea(err) or f"git salió con {c}")
    _anotar(config, repo, dato)
    return dato


def _toca(config, repo: Path, minimo: float) -> bool:
    d = _leer(config).get(str(repo), {})
    return time.time() - float(d.get("intento_t") or 0) >= minimo


def revisar_ya(config, forzar: bool = False, minimo: float | None = None) -> list[str]:
    """El fetch de cada repositorio cuyo último intento es de hace más de `minimo` (de fábrica, `cada`), todos a la
    vez y cada uno con su tope. Uno a la vez por proceso: si ya hay otro revisando, no hace nada. Devuelve las carpetas
    que trajo."""
    if cada(config) <= 0 or not _revisando.acquire(blocking=False):
        return []
    try:
        minimo = cada(config) if minimo is None else minimo
        lista = [r for _, r in repositorios(config) if forzar or _toca(config, r, minimo)]
        if not lista:
            return []
        solos, _ = se_traen_solos(config)
        with ThreadPoolExecutor(max_workers=min(4, len(lista))) as ex:
            list(ex.map(lambda r: _fetch(config, r, r.resolve() in solos), lista))
        return [str(r) for r in lista]
    finally:
        _revisando.release()


def revisar(config, forzar: bool = False, minimo: float = MINIMO) -> bool:
    """Lo de `revisar_ya`, en un hilo aparte: quien pide no espera la red. Devuelve si lo lanzó."""
    if cada(config) <= 0 or _revisando.locked():
        return False
    threading.Thread(target=revisar_ya, args=(config, forzar, minimo), name="repos-al-dia", daemon=True).start()
    return True


# ── cómo está cada uno (sin red) ──

def _commits(repo: Path, rango: str) -> list[dict]:
    c, out, _ = _git(repo, "log", f"-n{TITULOS}", "--format=%h%x09%cI%x09%an%x09%s", rango)
    if c != 0:
        return []
    salida = []
    for l in out.splitlines():
        partes = l.split("\t", 3)
        if len(partes) == 4:
            salida.append({"commit": partes[0], "cuando": partes[1], "autor": partes[2], "titulo": partes[3][:160]})
    return salida


def de_uno(config, nombre: str, repo: Path, sabido: dict | None = None) -> dict:
    """Cómo está `repo` respecto de su rama de arriba, con lo que se sabe de su último fetch. `estado`: al-dia, atras,
    sin-subir, divergido o sin-arriba."""
    sabido = sabido if sabido is not None else _leer(config).get(str(repo), {})
    _, rama, _ = _git(repo, "rev-parse", "--abbrev-ref", "HEAD")
    d = {"nombre": nombre, "ruta": str(repo), "rama": rama.strip(), "arriba": _arriba(repo), "atras": 0, "sin_subir": 0,
         "faltan": [], "propios": [], "arriba_cuando": "", "arriba_commit": "",
         "revisado": sabido.get("revisado", ""), "intento": sabido.get("intento", ""), "falla": sabido.get("falla", ""),
         "traido_solo": sabido.get("traido_solo"), "intento_solo": None}
    if not d["arriba"]:
        d["estado"] = "sin-arriba"
        return d
    c, out, _ = _git(repo, "rev-list", "--left-right", "--count", f"HEAD...{d['arriba']}")
    if c != 0 or len(out.split()) != 2:
        d["estado"] = "sin-arriba"
        return d
    d["sin_subir"], d["atras"] = (int(x) for x in out.split())
    _, arriba, _ = _git(repo, "log", "-1", "--format=%h%x09%cI", d["arriba"])
    if "\t" in arriba:
        d["arriba_commit"], d["arriba_cuando"] = arriba.strip().split("\t", 1)
    if d["atras"]:
        d["faltan"] = _commits(repo, f"HEAD..{d['arriba']}")
    if d["sin_subir"]:
        d["propios"] = _commits(repo, f"{d['arriba']}..HEAD")
    d["estado"] = ("divergido" if d["atras"] and d["sin_subir"] else "atras" if d["atras"]
                   else "sin-subir" if d["sin_subir"] else "al-dia")
    # por qué no se trajo solo vale mientras siga atrás y lo de arriba sea lo mismo
    intento = sabido.get("intento_solo") or {}
    if d["atras"] and intento.get("arriba") == d["arriba_commit"]:
        d["intento_solo"] = intento
    return d


def estado(config) -> list[dict]:
    """Los repositorios de aquí, como están ahora. Apagado (`[al_dia] cada = 0`), ninguno."""
    if cada(config) <= 0:
        return []
    sabido = _leer(config)
    return [de_uno(config, n, r, sabido.get(str(r), {})) for n, r in repositorios(config)]


# ── traer ──

def _buscar(config, repo: str) -> tuple[str, Path] | None:
    """El repositorio que se pide, por su nombre o su carpeta: solo uno de los que se miran aquí."""
    for nombre, ruta in repositorios(config):
        if repo in (nombre, str(ruta)):
            return nombre, ruta
    return None


def _git_comun(repo: Path) -> Path:
    c, out, _ = _git(repo, "rev-parse", "--path-format=absolute", "--git-common-dir")
    return Path(out.strip()) if c == 0 and out.strip() else repo / ".git"


def _pisados(error: str) -> list[str]:
    """Los archivos que git dice que el merge pisaría (los de la lista que sigue a «would be overwritten»)."""
    salida, en_lista = [], False
    for l in error.splitlines():
        if "would be overwritten" in l:
            en_lista = True
            continue
        if en_lista:
            if l.startswith(("\t", "    ")) and l.strip():
                salida.append(l.strip())
            elif l.strip():
                en_lista = False
    return salida


def a_medias(repo: Path) -> str:
    """En qué está a medias el repositorio («un merge», «un rebase»…), o ""."""
    c, out, _ = _git(repo, "rev-parse", "--path-format=absolute", *(x for a, _ in A_MEDIAS for x in ("--git-path", a)))
    if c != 0:
        return "algo que no pude leer"  # sin saberlo, no se toca
    return next((que for ruta, (_, que) in zip(out.splitlines(), A_MEDIAS) if Path(ruta).exists()), "")


def traer(config, repo: str, solo: bool = False) -> dict:
    """Trae lo de arriba al repositorio `repo` (su nombre o su carpeta) si va solo atrás: `git merge --ff-only`, que no
    toca lo sin commitear salvo que se pise, y entonces se niega. Nunca rebasa, aparta ni resetea. Siempre {ok, estado,
    detalle, …}: `estado` es traido, al-dia, divergido, pisaria, ocupado, sin-arriba o fallo. `solo`: nadie lo pidió
    (`[al_dia] traer`), y uno a medias de un merge o un rebase es `a-medias`."""
    hallado = _buscar(config, str(repo))
    if hallado is None:
        return {"ok": False, "estado": "fallo", "detalle": f"«{str(repo)[:80]}» no es un repositorio que se mire aquí"}
    nombre, ruta = hallado
    antes = de_uno(config, nombre, ruta)
    base = {"repo": nombre, "ruta": str(ruta)}
    if antes["estado"] == "sin-arriba":
        return {**base, "ok": False, "estado": "sin-arriba", "detalle": "la rama no tiene una de arriba: no hay de dónde traer"}
    if antes["estado"] in ("al-dia", "sin-subir"):
        return {**base, "ok": True, "estado": "al-dia", "llegaron": 0, "detalle": "ya estaba al día con lo de arriba"}
    if antes["estado"] == "divergido":
        return {**base, "ok": False, "estado": "divergido", "sincronizar": atajo_sincronizar(config),
                "detalle": (f"tiene {antes['sin_subir']} sin subir y va {antes['atras']} atrás: traer pediría rebasar. "
                            "No toqué nada; esto lo junta la sincronización")}
    with open(_git_comun(ruta) / "telar-subir.lock", "w") as candado:
        try:
            fcntl.flock(candado, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return {**base, "ok": False, "estado": "ocupado",
                    "detalle": "otro está commiteando o subiendo en ese repositorio: prueba en un rato"}
        que = a_medias(ruta) if solo else ""
        if que:
            return {**base, "ok": False, "estado": "a-medias",
                    "detalle": f"hay {que} a medias: no toqué nada. Cuando se termine o se aborte, se trae"}
        c, _, err = _git(ruta, "merge", "--ff-only", "--quiet", "--no-overwrite-ignore", "--no-autostash",
                         antes["arriba"], tope_s=TOPE_SOLO if solo else 60)
    if c != 0:
        pisados = _pisados(err)
        if pisados:
            return {**base, "ok": False, "estado": "pisaria", "archivos": pisados,
                    "detalle": ("no traje nada: lo que llega cambia archivos sin commitear de aquí ("
                                + ", ".join(pisados[:6]) + (f" y {len(pisados) - 6} más" if len(pisados) > 6 else "")
                                + "). Commitéalos, muévelos o sincroniza, y vuelve a traer")}
        return {**base, "ok": False, "estado": "fallo", "detalle": "git no avanzó la rama: " + (_linea(err) or f"salió con {c}")}
    from telar import alla

    alla.olvidar()
    despues = de_uno(config, nombre, ruta)
    _anotar(config, ruta, {**_leer(config).get(str(ruta), {}), "traido": _ahora()})
    from telar import cambios

    # lo que llegó pudo cambiar cualquier documento, y no se sabe cuál: lo que se lee de ellos se relee entero
    for coleccion in TRAIDO_CAMBIA:
        cambios.anotar(config, coleccion, "", TRAIDO)
    return {**base, "ok": True, "estado": "traido", "llegaron": antes["atras"] - despues["atras"],
            "detalle": f"llegaron {antes['atras'] - despues['atras']} commits de {antes['arriba']}"}


# ── traer solo ──

def _registrar(config, linea: dict) -> None:
    """Una línea en `<estado>/repos/traer.log`, que guarda las últimas LINEAS; si no se puede, no es motivo para fallar."""
    destino = Path(config.estado) / REGISTRO
    with _candado_archivo:
        try:
            destino.parent.mkdir(parents=True, exist_ok=True)
            antes = destino.read_text(encoding="utf-8").splitlines() if destino.exists() else []
            tmp = destino.with_name(f".{destino.name}.{os.getpid()}.tmp")
            tmp.write_text("\n".join([*antes[-(LINEAS - 1):], json.dumps(linea, ensure_ascii=False)]) + "\n", encoding="utf-8")
            os.replace(tmp, destino)
        except (OSError, ValueError):
            pass


def _traer_solo(config, repo: Path) -> dict:
    """Traer sin que nadie lo pida, recién hecho el fetch. Devuelve lo que se anota en `al-dia.json`: `traido_solo`
    {cuando, llegaron, desde, hasta} si trajo, o `intento_solo` {cuando, estado, detalle, arriba} si no pudo. Lo que sigue
    igual que la vuelta anterior no se anota de nuevo ni va otra vez al registro."""
    from telar import cambios

    corto = lambda ref: _git(repo, "rev-parse", "--short", ref)[1].strip()  # noqa: E731
    desde = corto("HEAD")
    with cambios.como("telar"):
        r = traer(config, str(repo), solo=True)
    if r["estado"] == "ocupado":
        return {}  # otro está commiteando o subiendo: la vuelta siguiente
    if r["estado"] == "al-dia":
        return {"intento_solo": None}
    if r["ok"]:
        hecho = {"cuando": _ahora(), "llegaron": r["llegaron"], "desde": desde, "hasta": corto("HEAD")}
        _registrar(config, {"repo": r["repo"], "ruta": str(repo), "estado": "traido", **hecho})
        return {"traido_solo": hecho, "intento_solo": None}
    intento = {"cuando": _ahora(), "estado": r["estado"], "detalle": r["detalle"], "arriba": corto("@{u}")}
    antes = _leer(config).get(str(repo), {}).get("intento_solo") or {}
    if {**antes, "cuando": ""} == {**intento, "cuando": ""}:
        return {}
    _registrar(config, {"repo": r.get("repo", repo.name), "ruta": str(repo), **intento})
    return {"intento_solo": intento}


# ── traer al aviso ──

def al_aviso(config, coleccion: str, lista=()) -> bool:
    """Otra máquina numeró cambios de `coleccion` (`lista`, como los guarda telar.cambios.recibir) y se supo aquí, por
    el aviso del bus o en la respuesta de un pedido (telar.reparto). Si es de documentos (DE_DOCUMENTOS) y esta máquina
    trae sola (`[al_dia] traer`), esos repositorios se traen pronto, sin esperar la vuelta de `cada`: en un hilo aparte, a
    los REINTENTOS del aviso, hasta que la rama avance. Los avisos seguidos se juntan, y nunca hay más de uno trayendo a
    la vez por repositorio. Devuelve si quedó por traer."""
    if coleccion not in DE_DOCUMENTOS or cada(config) <= 0:
        return False
    lista = list(lista or ())
    if lista and all(isinstance(c, dict) and c.get("que") == TRAIDO for c in lista):
        return False  # la otra trajo lo de arriba: eso ya estaba arriba
    solos, _ = se_traen_solos(config)
    # con la carpeta como la anota la vuelta de `cada` (la de git), para que los dos hablen del mismo en al-dia.json
    repos = [r for _, r in repositorios(config) if r.resolve() in solos]
    if not repos:
        return False
    ahora = time.monotonic()
    with _avisos_candado:
        for repo in repos:
            _avisos[repo] = ahora
            if repo not in _atendiendo:
                hilo = _atendiendo[repo] = threading.Thread(target=_atender, args=(config, repo), daemon=True,
                                                            name=f"traer-al-aviso:{repo.name}")
                hilo.start()
    return True


def _lo_dicho(config, repo: Path) -> tuple[dict, dict]:
    """Lo último que se trajo solo a `repo` y por qué no se pudo, según al-dia.json ({} si no hay)."""
    d = _leer(config).get(str(repo)) or {}
    return d.get("traido_solo") or {}, d.get("intento_solo") or {}


def _atender(config, repo: Path) -> None:
    """Los avisos de un repositorio, una ronda tras otra, mientras lleguen avisos que la ronda anterior no cubrió."""
    cubierto = 0.0
    try:
        while True:
            with _avisos_candado:
                aviso = _avisos.get(repo, 0.0)
                if aviso <= cubierto:
                    _atendiendo.pop(repo, None)
                    return
            cubierto = _ronda(config, repo, aviso)
    except BaseException:
        with _avisos_candado:
            _atendiendo.pop(repo, None)
        raise


def _ronda(config, repo: Path, aviso: float) -> float:
    """Trae `repo` a los REINTENTOS de `aviso`, hasta que la rama de aquí avance (la avanzó esta ronda o la vuelta de `cada`)
    o quede dicho por qué no se pudo. Que `@{u}` se mueva no basta: otro programa pudo hacer fetch (un editor lo hace cada
    pocos minutos), y eso no avanza la rama. Por eso cada intento es entero, fetch y avanzar, aunque lo de arriba ya esté
    aquí; si el candado era de otro, no quedó nada dicho y va el siguiente. Un intento cuyo siguiente ya pasó (la ronda
    empezó tarde) no se hace. Devuelve hasta dónde quedan cubiertos los avisos: los anteriores al intento en que se paró; si
    no llegó nada, los anteriores al primer intento, que tuvieron todos los de la ronda."""
    trajo, no_pudo = _lo_dicho(config, repo)
    primero = 0.0
    for i, segundos in enumerate(REINTENTOS):
        if i + 1 < len(REINTENTOS) and time.monotonic() >= aviso + REINTENTOS[i + 1]:
            continue
        time.sleep(max(0.0, aviso + segundos - time.monotonic()))
        inicio = time.monotonic()
        primero = primero or inicio
        _fetch(config, repo, solo=True)
        trajo_ahora, no_pudo_ahora = _lo_dicho(config, repo)
        if trajo_ahora != trajo or (no_pudo_ahora and no_pudo_ahora != no_pudo):
            return inicio
    return max(aviso, primero)


# ── por el bus, y todas juntas ──

def para_otra(config, pedido: dict) -> dict:
    """Lo que responde el nodo a `repos-al-dia`: los de aquí (y, si lo pide, lanza el fetch de los que toca)."""
    if pedido.get("revisar"):
        revisar(config)
    return {"ok": True, "repos": estado(config)}


def traer_para_otra(config, pedido: dict) -> dict:
    """Lo que responde el nodo a `repos-traer`."""
    return traer(config, str(pedido.get("repo") or ""))


def _otras(config) -> list[str]:
    """Las otras máquinas en línea (su foto del espejo está al día)."""
    try:
        from telar import bus as mod_bus
        from telar import espejo

        if not mod_bus.hay_bus(config):
            return []
        aqui = mod_bus.maquina(config)
        return [f["nombre"] for f in espejo.leer_todos(config) if f.get("en_linea") and f["nombre"] != aqui]
    except Exception:  # noqa: BLE001 - sin fotos, solo lo de aquí
        return []


def de_todas(config, revisar_ahora: bool = False) -> dict:
    """Para la página: los de aquí y los de las otras máquinas en línea, cada uno con su `maquina` ("" aquí), el atajo
    que sincroniza y lo que no se pudo preguntar (`fallas`: máquina → por qué)."""
    from telar import bus as mod_bus

    if revisar_ahora:
        revisar(config)
    repos = [{**r, "maquina": ""} for r in estado(config)]
    fallas: dict[str, str] = {}
    otras = _otras(config) if cada(config) > 0 else []
    if otras:
        def pedir(m):
            try:
                return m, mod_bus.pedir(config, m, "repos-al-dia", {"revisar": revisar_ahora}, espera=ESPERA)
            except Exception as e:  # noqa: BLE001 - una que no contesta no tumba las demás
                return m, {"ok": False, "error": str(e)}

        with ThreadPoolExecutor(max_workers=min(4, len(otras))) as ex:
            for m, r in ex.map(pedir, otras):
                if isinstance(r, dict) and r.get("ok"):
                    repos += [{**x, "maquina": m} for x in r.get("repos") or [] if isinstance(x, dict)]
                else:
                    fallas[m] = str((r or {}).get("error") or f"{m} no contestó")[:200]
    return {"repos": repos, "sincronizar": atajo_sincronizar(config), "fallas": fallas, "cada": cada(config)}


def traer_en(config, repo: str, maquina: str = "") -> dict:
    """Traer en esta máquina, o en `maquina` por el bus."""
    from telar import bus as mod_bus

    if not maquina or (mod_bus.hay_bus(config) and maquina == mod_bus.maquina(config)):
        return traer(config, repo)
    if not mod_bus.hay_bus(config):
        return {"ok": False, "estado": "fallo", "detalle": f"{repo} vive en {maquina} y no hay bus"}
    r = mod_bus.pedir(config, maquina, "repos-traer", {"repo": repo}, espera=70)
    if not isinstance(r, dict) or "estado" not in r:
        return {"ok": False, "estado": "fallo", "detalle": str((r or {}).get("error") or f"{maquina} no contestó")}
    return r
