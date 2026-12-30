"""Escribir en git sin pisar a nadie: commitear solo unas rutas y subirlas.

Varios escriben en un mismo árbol de trabajo (hilos, agentes, periódicos, una CLI de tareas), cada uno
con cosas a medio hacer. Lo que aquí se hace parte de eso:

- **Commitear solo las rutas que se dan.** `git add -- rutas` primero, porque `commit -- rutas`
  deja fuera los archivos nuevos; después `commit -- rutas`, que commitea solo esas aunque el índice
  tenga otras cosas. Nunca `git add -A` sin rutas, y las rutas marcadas `skip-worktree` no se tocan:
  un `add` sobre ellas las borra del repositorio si no existen en el disco (pasa en un sistema de
  archivos que no acepta sus nombres). Las rutas relativas lo son a donde se está, como en git; una que no está en
  el disco, ni en el índice, ni en HEAD es un `fallo` que lo dice, no «nada que commitear».
- **Los hooks del repositorio corren.** `pre-commit` y `commit-msg` al commitear, `pre-push` al subir (los de
  `core.hooksPath` o `.git/hooks`). Con `commit -- rutas`, git le arma al hook un índice aparte (HEAD más esas rutas):
  lo que otros tengan en el índice o sucio en el árbol no está ahí. Si uno rechaza, no hay commit (o no hay push): el
  resultado es un `fallo`, `hook` dice cuál fue y `detalle` trae lo que dijo; y el índice vuelve a como estaba, para
  que lo rechazado no quede puesto en él y frene el commit de otro o se cuele ahí. `sin_hook` es el `--no-verify` de
  git.
- **Integrar sin sacar del árbol lo ajeno.** Si lo que llega del remoto no toca un archivo sin commitear de aquí, se
  rebasa, pero en la base de objetos (`_rebasar_aparte`): cada commit propio se reaplica con `git merge-tree` contra la
  nueva base y `git commit-tree`, con su autor, su fecha de autor y su mensaje, sin tocar el árbol, el índice ni la
  rama. Recién con la nueva punta hecha se mueve la rama (`_mover`): como un `git checkout` de una punta a la otra
  (`read-tree -m -u`), bajo el `index.lock`, que cambia solo los archivos que difieren entre las dos y deja en el árbol
  y en el índice, tal cual, lo sin commitear de otros. Nada se aparta, así que nadie escribe nunca sobre el contenido de
  HEAD mientras se integra. Si el rebase choca con lo propio, no se movió nada y el commit queda local.
- **Subir lo propio no depende de lo sucio ajeno.** Si lo que llega toca un archivo sin commitear de aquí (de
  otro), o alguien escribió uno de los que cambian entre la revisión y el movimiento, o no se pudo tomar el índice, no
  se integra: se sube **aparte** (`_juntar_aparte`). El merge de lo de arriba con
  la rama de aquí se calcula en la base de objetos (`git merge-tree`), se commitea ahí (`git commit-tree`, con los
  dos de padres) y se sube ese commit. No toca el árbol, el índice ni la rama de aquí, así que tampoco necesita el
  `index.lock`. Los hash de aquí siguen valiendo y la copia queda atrás, no divergida: se pone al día por el camino
  de siempre cuando lo sucio ya no estorbe. Si el merge choca, el commit queda local y se dice en qué archivos.
- **Los stash de antes se siguen diciendo.** Antes, integrar apartaba lo sin commitear a un stash mientras
  rebasaba, y si no podía devolverlo el resultado era `apartado`. Ya no pasa, pero lo que quedó así en `commits.log`
  lo siguen diciendo `sin_resolver`, `motivo_corto` y `telar doctor`, con cómo devolverlo.
- **Reintentar las carreras.** Un push que falla porque otro subió en el mismo segundo («is at … but
  expected …», «fetch first») se reintenta con espera, trayendo e integrando antes de cada intento.
- **De a uno por repositorio** (un candado en el directorio común de git, que comparten los worktrees),
  y **un registro único**: `<estado>/commits.log`, una línea JSON por intento. El candado es un `flock`
  sobre `telar-subir.lock`: el archivo queda siempre (borrarlo dejaría a dos con candados distintos), y
  el candado se suelta solo cuando el proceso lo cierra o termina.
"""

from __future__ import annotations

import fcntl
from contextlib import contextmanager
import json
import os
import re
import subprocess
import time
from dataclasses import asdict, dataclass, field
from datetime import datetime
from pathlib import Path

__all__ = ["Resultado", "commitear", "subir", "al_dia", "repositorio", "anotar", "automaticos", "sin_resolver", "sin_subir",
           "motivo_corto", "de_marcas"]

#: lo que dice git cuando el push perdió una carrera (otro subió antes): se reintenta
CARRERA = ("fetch first", "non-fast-forward", "but expected", "stale info", "cannot lock ref",
           "failed to update ref", "rejected")
ESPERAS = (1.0, 3.0, 8.0)
#: entre los intentos de tomar el `index.lock`: lo que tarda otro en soltarlo
ESPERAS_INDICE = (0.2, 0.5, 1.0, 2.0)
#: cuánto se espera a un commit o a un push, que corren los hooks del repositorio (uno puede correr pruebas)
PLAZO_HOOK = 600.0
#: los que pueden rechazar un commit
HOOKS_DE_COMMIT = ("pre-commit", "prepare-commit-msg", "commit-msg")
#: lo que git agrega a lo que dijo un pre-push que rechaza
COLA_DE_PUSH = "error: failed to push some refs to"
#: cuántos commits ajenos nombra un resultado (`subidos` los cuenta todos)
TOPE_ARRASTRADOS = 50
#: cuánto del final de commits.log se mira para saber qué quedó sin resolver
COLA_DEL_REGISTRO = 1_000_000
#: por qué no integra `_integrar` cuando lo que estorba es lo sin commitear de otros: ahí se sube aparte
PISARIA = "lo que llega toca archivos sin commitear de aquí"
NO_MUEVE = "no pude poner al día el árbol para integrar"
#: lo que dice `read-tree -m -u` cuando poner al día el árbol pisaría algo de aquí: un archivo cambiado, en el índice o sin
#: rastrear
PISARIA_GIT = ("not uptodate", "would be overwritten", "would be lost")
CHOCA = "choca con lo de arriba en"
SIN_ARRIBA = "la rama no tiene una de arriba: queda local"


@dataclass(slots=True)
class Resultado:
    """Lo que pasó, para quien llamó y para el registro."""

    repo: str = ""
    rama: str = ""
    rutas: list[str] = field(default_factory=list)
    commit: str = ""          # el hash nuevo, o vacío si no había nada que commitear
    subido: bool = False      # la rama quedó arriba (puede ser sin un commit nuevo: ver `subidos`)
    subidos: int = 0          # cuántos commits llegaron arriba en esta pasada (0: ya estaba al día)
    intentos: int = 0
    estado: str = ""          # commiteado | subido | nada | choque | fallo (y `apartado`, en registros de antes)
    detalle: str = ""
    stash: str = ""           # con `apartado` (de antes): el stash donde quedó lo sin commitear de otros
    apartados: list[str] = field(default_factory=list)  # y sus archivos
    hook: str = ""            # con `fallo`: el hook del repositorio que lo rechazó (pre-commit, pre-push…)
    como: str = ""            # con `subido`: `aparte` si subió en un merge hecho sin tocar el árbol (la copia queda atrás)
    fusion: str = ""          # y ese merge, el que quedó arriba
    #: los commits que subieron y no hizo esta pasada (la rama sube entera): {commit, titulo}, del más viejo al más nuevo
    arrastrados: list[dict] = field(default_factory=list)

    def json(self) -> dict:
        return asdict(self)


def _git(repo: Path, *args: str, timeout: float = 60) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, timeout=timeout,
                              env={**os.environ, "GIT_TERMINAL_PROMPT": "0"})
    except subprocess.TimeoutExpired as e:
        return subprocess.CompletedProcess(e.cmd, 124, "", f"git no respondió en {timeout:.0f} s")


def _git_con_hooks(repo: Path, *args: str) -> subprocess.CompletedProcess:
    """`_git` para lo que corre hooks: con su plazo, sin caerse si el hook escribe algo que no es UTF-8, y al vencerse
    le pide a git que termine (SIGTERM) en vez de matarlo: matado, deja el `index.lock` y nadie más puede commitear."""
    orden = ["git", "-C", str(repo), *args]
    with subprocess.Popen(orden, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8",
                          errors="replace", env={**os.environ, "GIT_TERMINAL_PROMPT": "0"}) as p:
        try:
            salida, errores = p.communicate(timeout=PLAZO_HOOK)
        except subprocess.TimeoutExpired:
            p.terminate()
            try:
                p.wait(timeout=5)
            except subprocess.TimeoutExpired:
                p.kill()
            return subprocess.CompletedProcess(orden, 124, "", f"git (o un hook del repositorio) no terminó en "
                                                               f"{PLAZO_HOOK:.0f} s")
        return subprocess.CompletedProcess(orden, p.returncode, salida, errores)


def _hooks(repo: Path, nombres: tuple[str, ...]) -> list[str]:
    """Cuáles de esos hooks tiene el repositorio y git correría (en `core.hooksPath` o en `.git/hooks`)."""
    r = _git(repo, "rev-parse", "--git-path", "hooks")
    if r.returncode != 0 or not r.stdout.strip():
        return []
    carpeta = repo / r.stdout.strip()  # si ya es absoluta, queda ella
    return [n for n in nombres if (carpeta / n).is_file() and os.access(carpeta / n, os.X_OK)]


def _rechazo(hooks: list[str], que: str, r: subprocess.CompletedProcess, tope: int = 3000) -> str:
    """Qué hook rechazó y todo lo que dijo, con sus líneas (qué archivo y por qué); si es muy largo, el principio y
    el final. Con más de un hook posible los nombra todos: git no dice cuál fue."""
    dicho = "\n".join(x.strip("\n") for x in (r.stdout, r.stderr) if x.strip())
    dicho = "\n".join(l.rstrip() for l in dicho.splitlines() if not l.startswith(COLA_DE_PUSH)).strip()
    if len(dicho) > tope:
        dicho = f"{dicho[:tope // 2]}\n[… {len(dicho) - tope} caracteres …]\n{dicho[-(tope // 2):]}"
    return f"el {' o el '.join(hooks)} del repositorio rechazó {que}" + (f":\n{dicho}" if dicho else ", sin decir por qué")


def _error(r: subprocess.CompletedProcess, largo: int = 200) -> str:
    """Lo que dijo git al fallar, desde el principio (ahí dice qué pasó: el `index.lock` tomado, el conflicto), en
    una línea."""
    texto = " ".join(l.strip() for l in (r.stderr or r.stdout).splitlines() if l.strip() and l.strip() != "hint:")
    texto = texto or f"git salió con {r.returncode}"
    return texto if len(texto) <= largo else texto[: largo - 1] + "…"


def repositorio(ruta: Path) -> Path | None:
    """La raíz del repositorio (o del worktree) donde está `ruta`."""
    try:
        carpeta = ruta if ruta.is_dir() else ruta.parent
        while not carpeta.exists() and carpeta != carpeta.parent:
            carpeta = carpeta.parent
    except OSError:  # un nombre imposible (demasiado largo): no es una ruta de ningún repositorio
        return None
    r = _git(carpeta, "rev-parse", "--show-toplevel")
    return Path(r.stdout.strip()) if r.returncode == 0 and r.stdout.strip() else None


def ignorado(repo: Path, ruta: Path) -> bool:
    """Si git ignora ese archivo (su `.gitignore`) y no lo sigue: un commit de él no guardaría nada."""
    return _git(repo, "check-ignore", "-q", "--", str(ruta)).returncode == 0


def _comun(repo: Path) -> Path:
    r = _git(repo, "rev-parse", "--path-format=absolute", "--git-common-dir")
    return Path(r.stdout.strip()) if r.returncode == 0 else repo / ".git"


def _ocultas(repo: Path) -> set[str]:
    """Las rutas marcadas skip-worktree (`git ls-files -v` las da con «S»)."""
    r = _git(repo, "ls-files", "-v")
    return {l[2:] for l in r.stdout.splitlines() if l[:1] == "S"} if r.returncode == 0 else set()


def _sucios(repo: Path) -> set[str]:
    r = _git(repo, "status", "--porcelain", "-z", "--untracked-files=all")
    sucios, partes = set(), r.stdout.split("\0")
    i = 0
    while i < len(partes):
        linea = partes[i]
        if len(linea) > 3:
            sucios.add(linea[3:])
            if linea[0] in "RC":  # un renombre trae la ruta vieja en la parte siguiente
                i += 1
                if i < len(partes) and partes[i]:
                    sucios.add(partes[i])
        i += 1
    return sucios


def _resuelta(ruta: Path) -> Path:
    """Resuelve la parte que existe de una ruta y le pega el resto."""
    resto: list[str] = []
    while not ruta.exists() and ruta != ruta.parent:
        resto.insert(0, ruta.name)
        ruta = ruta.parent
    return ruta.resolve().joinpath(*resto)


def _relativas(repo: Path, rutas: list[Path]) -> list[str]:
    salida = []
    for r in rutas:
        absoluta = r if r.is_absolute() else Path.cwd() / r
        # una ruta borrada no se puede resolver: se resuelve su carpeta (en macOS /var es /private/var)
        real = absoluta.resolve() if absoluta.exists() else _resuelta(absoluta)
        try:
            salida.append(os.path.relpath(real, repo.resolve()))
        except ValueError:
            salida.append(str(r))
    return salida


def _no_existen(repo: Path, perdidas: list[tuple[Path, str]]) -> str:
    """Por qué no se commitea nada: esas rutas no existen. Si alguna era relativa a la raíz y no a donde se está
    (como las toma git), dice cómo se escribe desde aquí."""
    aqui = Path.cwd()
    texto = "no existen ni están en el repositorio, no commiteé nada: " + ", ".join(str(o) for o, _ in perdidas)
    pistas = []
    for original, _ in perdidas:
        desde_raiz = repo / original
        if not original.is_absolute() and (desde_raiz.exists() or desde_raiz.is_symlink()):
            pistas.append(f"{original} → {os.path.relpath(desde_raiz, aqui)}")
    if pistas:
        donde = os.path.relpath(aqui.resolve(), repo.resolve())
        texto += (f". Las rutas son relativas a donde estás ({donde}), como en git; desde aquí se escriben: "
                  + ", ".join(pistas))
    return texto


@contextmanager
def _de_a_uno(repo: Path):
    """El candado del repositorio: commitear y subir, de a uno. Dos cambios seguidos (dos acciones sobre
    tareas, cada una con su `telar commit` en segundo plano) chocaban en el `index.lock` de git, y uno
    quedaba sin commitear; y un commit en medio de un rebase lo rompe."""
    with open(_comun(repo) / "telar-subir.lock", "w") as candado:
        fcntl.flock(candado, fcntl.LOCK_EX)
        yield


def _entradas(repo: Path, rutas: list[str]) -> bytes:
    """Lo que el índice dice de esas rutas, como lo lee `update-index --index-info`."""
    # en bytes: un nombre de archivo puede no ser UTF-8
    return subprocess.run(["git", "-C", str(repo), "ls-files", "-s", "-z", "--", *rutas], capture_output=True).stdout


def _devolver_indice(repo: Path, rutas: list[str], antes: bytes) -> bool:
    """Deja el índice de esas rutas como en `antes` (`_entradas`), sin tocar las demás ni el árbol. Reintenta si otro
    tiene el `index.lock`. False si no se pudo."""
    for espera in (*ESPERAS_INDICE, None):
        sacar = b""
        for entrada in _entradas(repo, rutas).split(b"\0"):
            if entrada:
                datos, _, ruta = entrada.partition(b"\t")
                sacar += b"0 " + b"0" * len(datos.split()[1]) + b"\t" + ruta + b"\0"
        r = subprocess.run(["git", "-C", str(repo), "update-index", "-z", "--index-info"], input=sacar + antes,
                           capture_output=True)
        if r.returncode == 0:
            return True
        if espera is not None:
            _esperar(espera)
    return False


def _esperar(segundos: float) -> None:
    """La espera entre intentos de tomar el índice (las pruebas la cambian sin tocar `time.sleep`, que es de todo el
    proceso)."""
    time.sleep(segundos)


def commitear(rutas: list[Path], mensaje: str, *, repo: Path | None = None, sin_hook: bool = False) -> Resultado:
    """Commitea solo `rutas` (las nuevas incluidas, las borradas como borradas). Corren los hooks del repositorio, salvo
    con `sin_hook`: si uno rechaza, es un `fallo` (`hook`, cuál) y no hay commit."""
    repo = repo or repositorio(rutas[0])
    if repo is not None:
        with _de_a_uno(repo):
            return _commitear(rutas, mensaje, repo, sin_hook)
    return _commitear(rutas, mensaje, repo, sin_hook)


def _commitear(rutas: list[Path], mensaje: str, repo: Path | None, sin_hook: bool = False) -> Resultado:
    res = Resultado(repo=str(repo or ""))
    if repo is None:
        res.estado, res.detalle = "fallo", f"{rutas[0]} no está en un repositorio git"
        return res
    rel = _relativas(repo, rutas)
    fuera = [r for r in rel if r.startswith("..")]
    if fuera:
        res.estado, res.detalle = "fallo", f"fuera del repositorio {repo}: {', '.join(fuera)}"
        return res
    ocultas = _ocultas(repo)
    res.rutas = rel
    excluir = [f":(exclude,literal){o}" for o in ocultas]
    # lo ya borrado del índice (`git rm`) no existe ni en el disco ni en el índice: `add` no lo
    # encuentra y falla, pero el commit sí lo lleva (está en HEAD)
    en_indice = set(_git(repo, "ls-files", "--", *rel).stdout.splitlines())

    def en(r: str, nombres: set[str]) -> bool:
        return r in nombres or any(i.startswith(r.rstrip("/") + "/") for i in nombres)

    para_add = [r for r in rel if (repo / r).exists() or (repo / r).is_symlink() or en(r, en_indice)]
    # una ruta que no está en el disco, ni en el índice, ni en HEAD no es de este repositorio: git dice «pathspec did
    # not match any files». Callarla dejaba «nada que commitear» (y un `telar commit` decía «subido») cuando quien
    # llamó desde una subcarpeta daba las rutas relativas a la raíz
    if len(para_add) < len(rel):
        en_head = set(_git(repo, "ls-tree", "-r", "--name-only", "HEAD", "--", *rel).stdout.splitlines())
        perdidas = [(o, r) for o, r in zip(rutas, rel) if r not in para_add and not en(r, en_head)]
        if perdidas:
            res.estado, res.detalle = "fallo", _no_existen(repo, perdidas)
            return res
    indice, punta = _entradas(repo, [*rel, *excluir]), _git(repo, "rev-parse", "HEAD").stdout
    r = _git(repo, "add", "-A", "--", *para_add, *excluir) if para_add else subprocess.CompletedProcess([], 0, "", "")
    if r.returncode != 0:
        res.estado, res.detalle = "fallo", (r.stderr or r.stdout).strip()[-300:]
        return res
    # ¿cambió algo de lo pedido? (`diff --cached` limitado a esas rutas). Sin renombres: con ellos, `--quiet` da por
    # igual una carpeta que solo se movió (un agente a `_eliminados/`) y no se commiteaba nada
    if _git(repo, "diff", "--cached", "--quiet", "--no-renames", "--", *rel).returncode == 0:
        res.estado, res.detalle = "nada", "no hay cambios en esas rutas"
        return res
    r = _git_con_hooks(repo, "commit", "-q", *(["--no-verify"] if sin_hook else []), "-m", mensaje, "--", *rel, *excluir)
    if r.returncode != 0:
        res.estado = "fallo"
        # un hook que rechaza hace salir a git con 1; lo que falla de git mismo (el `index.lock`, la identidad), con 128
        hooks = _hooks(repo, HOOKS_DE_COMMIT) if r.returncode == 1 and not sin_hook else []
        if hooks:
            res.hook, res.detalle = " | ".join(hooks), _rechazo(hooks, "el commit, no commiteé nada", r)
        else:
            res.detalle = _error(r, 300)
        if _git(repo, "rev-parse", "HEAD").stdout == punta and not _devolver_indice(repo, [*rel, *excluir], indice):
            res.detalle += "\nesas rutas quedaron en el índice: sácalas con `git restore --staged -- <rutas>`"
        return res
    res.commit = _git(repo, "rev-parse", "--short", "HEAD").stdout.strip()
    res.rama = _git(repo, "rev-parse", "--abbrev-ref", "HEAD").stdout.strip()
    res.estado = "commiteado"
    return res


def _stashes(repo: Path) -> list[tuple[str, str, str]]:
    """La lista de stash, de la más nueva a la más vieja: (`stash@{n}`, hash, asunto)."""
    r = _git(repo, "stash", "list", "--format=%gd%x09%H%x09%gs")
    return [tuple(l.split("\t", 2)) for l in r.stdout.splitlines() if l.count("\t") >= 2]  # type: ignore[misc]


def _drivers() -> tuple[str, ...]:
    """Los drivers `telar-indice` y `telar-tarea` (`merge=…` en `.gitattributes`), definidos solo para esta orden: no se
    escribe en la configuración de nadie. Un repositorio que no los marca no los usa."""
    from telar import fusion_indice, fusion_tarea

    salida: list[str] = []
    for mod, nombre in ((fusion_indice, "el índice de tareas de un README"), (fusion_tarea, "el archivo de una tarea")):
        salida += ["-c", f"merge.{mod.DRIVER}.name={nombre} (telar)", "-c", f"merge.{mod.DRIVER}.driver={mod.orden()}"]
    return tuple(salida)


def _en_que_choca(archivos: list[str]) -> str:
    return f"{CHOCA} {', '.join(archivos[:6])}" + (f" y {len(archivos) - 6} más" if len(archivos) > 6 else "")


def _integrar(repo: Path, arriba: str) -> tuple[bool, str]:
    """Trae `arriba` y rebasa encima, sin sacar del árbol lo ajeno: el rebase se hace en la base de objetos
    (`_rebasar_aparte`) y después se mueve la rama (`_mover`). (True, "") si quedó al día; si no, (False, por qué), y la
    rama, el índice y el árbol quedaron como estaban."""
    remoto, _, rama = arriba.partition("/")
    f = _git(repo, "fetch", "-q", remoto, rama, timeout=30)
    if f.returncode != 0:
        return False, f"fetch: {(f.stderr or f.stdout).strip()[-200:]}"
    atras = _git(repo, "rev-list", "--count", f"HEAD..{arriba}").stdout.strip()
    if atras in ("", "0"):
        return True, ""
    # cada uno se resuelve una vez: lo que se rebasa es esta punta, y la rama se mueve solo si sigue en ella
    base, punta = (_git(repo, "rev-parse", "--verify", "-q", f"{r}^{{commit}}").stdout.strip() for r in (arriba, "HEAD"))
    if not base or not punta:
        return False, f"{NO_MUEVE}: no pude leer {arriba} o HEAD"
    llegan = set(_git(repo, "diff", "--name-only", "-z", f"{punta}...{base}").stdout.split("\0")) - {""}
    choques = llegan & _sucios(repo)
    if choques:
        return False, f"{PISARIA}: " + ", ".join(sorted(choques))[:300]
    nueva, motivo = _rebasar_aparte(repo, base, punta)
    if motivo:
        return False, motivo
    motivo = _mover(repo, punta, nueva, arriba)
    return not motivo, motivo


def _commit_crudo(repo: Path, oid: str) -> tuple[dict[bytes, list[bytes]], bytes]:
    """La cabecera de un commit ({campo: [valores]}, en bytes: un nombre puede no ser UTF-8) y su mensaje, tal cual."""
    crudo = subprocess.run(["git", "-C", str(repo), "cat-file", "commit", oid], capture_output=True).stdout
    cabecera, _, mensaje = crudo.partition(b"\n\n")
    campos: dict[bytes, list[bytes]] = {}
    for linea in cabecera.split(b"\n"):
        if linea[:1] != b" ":  # las que empiezan con espacio siguen a la anterior (una firma)
            clave, _, valor = linea.partition(b" ")
            campos.setdefault(clave, []).append(valor)
    return campos, mensaje


def _rebasar_aparte(repo: Path, base: str, punta: str, *, tope_s: float = 120) -> tuple[str, str]:
    """Lo que haría `git rebase base` en `punta`, hecho en la base de objetos: no toca el árbol, el índice ni ninguna
    rama. Se reaplican los commits que reaplicaría el rebase (los de `base...punta` de este lado, sin los merge ni los que
    ya están arriba con otro hash), del más viejo al más nuevo: cada uno, `merge-tree --merge-base=<su padre>` contra lo
    rebasado hasta ahí, y `commit-tree` con su autor, su fecha de autor y su mensaje (el que commitea es quien integra,
    como en el rebase). Con los drivers de `_drivers()`. Uno que queda vacío porque lo suyo ya estaba arriba se bota, como
    en el rebase. (la nueva punta, "") o ("", por qué no)."""
    r = _git(repo, "rev-list", "--reverse", "--topo-order", "--no-merges", "--right-only", "--cherry-pick",
             f"{base}...{punta}")
    if r.returncode != 0:
        return "", f"git no pudo listar los commits de aquí ({_error(r)})"
    nueva = base
    for commit in r.stdout.split():
        campos, mensaje = _commit_crudo(repo, commit)
        padres = [p.decode() for p in campos.get(b"parent", [])]
        if not padres:
            return "", f"{commit[:10]} no tiene padre: no sé rebasarlo encima de lo de arriba"
        m = _git(repo, *_drivers(), "merge-tree", "--write-tree", "--name-only", "--no-messages", "-z",
                 f"--merge-base={padres[0]}", nueva, commit, timeout=tope_s)
        arbol, *chocan = [x for x in m.stdout.split("\0") if x] or [""]
        if m.returncode == 1 and arbol:
            return "", f"{_en_que_choca(chocan)}; el rebase no pasó; lo dejé como estaba"
        if m.returncode != 0 or not arbol:
            return "", f"el rebase no pasó: git no pudo reaplicar {commit[:10]} ({_error(m)})"
        antes, suyo, de_su_padre = _git(repo, "rev-parse", f"{nueva}^{{tree}}", f"{commit}^{{tree}}",
                                        f"{padres[0]}^{{tree}}").stdout.split()
        if arbol == antes and suyo != de_su_padre:
            continue
        autor = campos.get(b"author", [b""])[0]
        nombre, _, resto = autor.partition(b" <")
        correo, _, fecha = resto.rpartition(b"> ")
        entorno = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_AUTHOR_NAME": nombre, "GIT_AUTHOR_EMAIL": correo,
                   "GIT_AUTHOR_DATE": b"@" + fecha}
        codificacion = campos.get(b"encoding", [b""])[0].decode(errors="replace")
        c = subprocess.run(["git", "-C", str(repo), *(["-c", f"i18n.commitEncoding={codificacion}"] if codificacion else []),
                            "commit-tree", arbol, "-p", nueva, "-F", "-"], input=mensaje, capture_output=True, env=entorno)
        hecho = c.stdout.decode(errors="replace").strip()
        if c.returncode != 0 or not hecho:
            return "", f"el rebase no pasó: git no pudo hacer el commit de {commit[:10]} ({c.stderr.decode(errors='replace').strip()[:200]})"
        nueva = hecho
    return nueva, ""


def _mover(repo: Path, punta: str, nueva: str, arriba: str, esperas: tuple[float, ...] | None = None) -> str:
    """Lleva la rama de `punta` a `nueva` como un `git checkout` de una a la otra: `read-tree -m -u` cambia en el índice
    y en el árbol solo los archivos que difieren entre las dos, y deja tal cual lo que no tocan, también lo que alguien
    tenía en el índice (un `reset --keep` lo devolvería al de la punta). Si uno de los que cambian tiene algo sin
    commitear (alguien lo escribió después de la revisión de `_integrar`), o hay uno sin rastrear donde llegaría otro, no
    cambia nada y es `PISARIA`.

    Todo bajo el `index.lock`, el candado de git: se toma (reintentando si otro lo tiene), se arma ahí el índice nuevo
    (`GIT_INDEX_FILE`), se mueve la rama con `update-ref` contra el valor viejo y recién entonces el índice nuevo pasa a
    ser el índice. Mientras se tiene, nadie commitea (`git commit` lo toma primero), así que la rama no se mueve por
    debajo; y si algo la movió igual, el `update-ref` no pasa, el árbol vuelve y no se pierde ese commit. "" si quedó; si
    no, por qué (`PISARIA` o `NO_MUEVE`), y nada cambió."""
    esperas = ESPERAS_INDICE if esperas is None else esperas
    r = _git(repo, "rev-parse", "--path-format=absolute", "--git-path", "index")
    indice = Path(r.stdout.strip())
    if r.returncode != 0 or not indice.is_file():
        return f"{NO_MUEVE}: no encuentro el índice de git ({_error(r) if r.returncode else indice})"
    candado = indice.with_name(indice.name + ".lock")
    for i in range(len(esperas) + 1):
        try:
            fd = os.open(candado, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o666)
            break
        except FileExistsError:
            if i == len(esperas):
                return f"{NO_MUEVE}: otro tiene tomado el índice ({candado.name})"
            _esperar(esperas[i])
        except OSError as e:
            return f"{NO_MUEVE}: no pude tomar el índice ({e})"
    listo = False
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(indice.read_bytes())
        if _git(repo, "rev-parse", "HEAD").stdout.strip() != punta:
            return f"{NO_MUEVE}: la rama cambió mientras integraba"
        en_candado = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_INDEX_FILE": str(candado)}

        def leer_arbol(de: str, a: str) -> subprocess.CompletedProcess:
            orden = ["git", "-C", str(repo), "read-tree", "-m", "-u", de, a]
            try:
                return subprocess.run(orden, capture_output=True, text=True, env=en_candado, timeout=120)
            except subprocess.TimeoutExpired:
                return subprocess.CompletedProcess(orden, 124, "", "git read-tree no respondió en 120 s")

        rt = leer_arbol(punta, nueva)
        if rt.returncode != 0:
            if any(x in rt.stderr for x in PISARIA_GIT):
                archivos = sorted(set(re.findall(r"'([^'\n]+)'", rt.stderr))) or [_error(rt)]
                return f"{PISARIA}: " + ", ".join(archivos)[:300]
            return f"{NO_MUEVE}: {_error(rt)}"
        u = _git(repo, "update-ref", "-m", f"telar: integra {arriba}", "HEAD", nueva, punta)
        if u.returncode != 0:
            leer_arbol(nueva, punta)  # el árbol vuelve; el índice de antes sigue siendo el índice
            return f"{NO_MUEVE}: la rama cambió mientras integraba ({_error(u)})"
        os.replace(candado, indice)
        listo = True
        return ""
    finally:
        if not listo:
            candado.unlink(missing_ok=True)


def _juntar_aparte(repo: Path, arriba: str, punta: str, *, tope_s: float = 120) -> tuple[str, str, list[str]]:
    """El merge de `arriba` con `punta` (un commit de aquí), hecho en la base de objetos: no toca el árbol, el índice ni
    ninguna rama. (su hash, "", []) o ("", por qué no, los archivos en que choca). El primer padre es lo de arriba, donde va a
    quedar. Lo usan `subir` y el que junta solo un repositorio que divergió (telar.repos_al_dia)."""
    # cada uno se resuelve una vez: si alguien commitea entre medio, el merge es del árbol que se juntó
    base, punta = (_git(repo, "rev-parse", "--verify", "-q", f"{r}^{{commit}}").stdout.strip() for r in (arriba, punta))
    r = _git(repo, *_drivers(), "merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", base, punta,
             timeout=tope_s)
    arbol, *chocan = [x for x in r.stdout.split("\0") if x] or [""]
    if r.returncode == 1 and arbol:
        return "", _en_que_choca(chocan), chocan
    if r.returncode != 0 or not arbol:
        return "", f"git no pudo calcular el merge con lo de arriba ({_error(r)})", []
    c = _git(repo, "commit-tree", arbol, "-p", base, "-p", punta, "-m", f"telar: junta {arriba}")
    if c.returncode != 0 or not c.stdout.strip():
        return "", f"git no pudo hacer el commit del merge ({_error(c)})", []
    return c.stdout.strip(), "", []


def _arrastrados(repo: Path, arriba: str, mio: str) -> list[dict]:
    """Los commits que esta subida lleva además de `mio` (el de esta pasada, o ""), del más viejo al más nuevo."""
    r = _git(repo, "log", "--reverse", "--format=%H%x09%h%x09%s", f"{arriba}..HEAD")
    filas = [l.split("\t", 2) for l in r.stdout.splitlines() if l.count("\t") >= 2]
    return [{"commit": corto, "titulo": titulo[:160]} for largo, corto, titulo in filas
            if not (mio and largo.startswith(mio))][:TOPE_ARRASTRADOS]


def subir(res: Resultado, *, esperas: tuple[float, ...] = ESPERAS, sin_hook: bool = False) -> Resultado:
    """Sube la rama actual a la suya de arriba, integrando (`_integrar`, sin sacar del árbol lo de otros) y reintentando las
    carreras. Si lo sin commitear de otros no deja integrar, la sube aparte (`_juntar_aparte`; `como`, `fusion`) y la copia queda atrás. Corre el `pre-push` del
    repositorio, salvo con `sin_hook`: si rechaza, es un `fallo` y lo commiteado queda local."""
    repo = Path(res.repo)
    arriba = _git(repo, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}").stdout.strip()
    res.rama = res.rama or _git(repo, "rev-parse", "--abbrev-ref", "HEAD").stdout.strip()
    if res.rama == "HEAD":
        res.estado, res.detalle = "fallo", "no hay rama (HEAD suelto): no subo"
        return res
    if not arriba:
        res.estado, res.detalle = res.estado or "commiteado", SIN_ARRIBA
        return res
    remoto, _, rama_arriba = arriba.partition("/")
    with _de_a_uno(repo):
        for i in range(len(esperas) + 1):
            res.intentos = i + 1
            # cuántos commits hizo otro encima del mío desde que se commiteó: después de rebasar, el mío es HEAD~n
            encima = _git(repo, "rev-list", "--count", f"{res.commit}..HEAD").stdout.strip() if res.commit else ""
            ok, motivo = _integrar(repo, arriba)
            aparte = ""  # el commit que se sube, si no es la rama misma
            if not ok:
                punta = _git(repo, "rev-parse", "HEAD").stdout.strip()
                if not motivo.startswith((PISARIA, NO_MUEVE)):
                    res.estado, res.detalle = "choque", motivo
                    return res
                if _git(repo, "merge-base", "--is-ancestor", punta, arriba).returncode != 0:
                    aparte, porque, _ = _juntar_aparte(repo, arriba, punta)
                    if not aparte:
                        res.estado, res.detalle = "choque", f"{porque}; y no integro aquí: {motivo}"
                        return res
            elif res.commit:  # el rebase le cambia el hash: el que vale es el de ahora
                res.commit = _git(repo, "rev-parse", "--short", f"HEAD~{encima or 0}").stdout.strip()
            pendientes = _git(repo, "rev-list", "--count", f"{arriba}..HEAD").stdout.strip()
            if pendientes in ("", "0"):
                res.subido, res.estado, res.subidos = True, "subido", 0
                res.detalle = "" if ok else f"lo de aquí ya está arriba; esta copia queda atrás: {motivo}"
                return res
            arrastrados = _arrastrados(repo, arriba, res.commit)
            p = _git_con_hooks(repo, "push", "-q", *(["--no-verify"] if sin_hook else []), remoto,
                               f"{aparte}:refs/heads/{rama_arriba}" if aparte else f"HEAD:{rama_arriba}")
            if p.returncode == 0:
                res.subido, res.estado, res.detalle, res.subidos = True, "subido", "", int(pendientes)
                res.arrastrados = arrastrados
                if aparte:
                    res.como, res.fusion = "aparte", aparte[:12]
                    res.detalle = f"subió aparte, en {aparte[:12]}, sin tocar el árbol; esta copia queda atrás: {motivo}"
                return res
            error = (p.stderr or p.stdout).strip()
            # si rechazó el de allá, git dice la rama en una línea («! [rejected] …»); si fue el pre-push, no llegó a
            # preguntarle, y lo que diga el hook (puede decir «rejected») no es una carrera
            if (p.returncode == 1 and not sin_hook and COLA_DE_PUSH in error and _hooks(repo, ("pre-push",))
                    and not any(l.lstrip().startswith("! [") for l in error.splitlines())):
                res.estado, res.hook = "fallo", "pre-push"
                res.detalle = _rechazo(["pre-push"], "la subida" + (f", {res.commit} queda local" if res.commit else ""), p)
                return res
            if not any(c in error for c in CARRERA):
                res.estado, res.detalle = "fallo", f"push: {error[-300:]}"
                return res
            res.detalle = f"push perdió una carrera: {error[-200:]}"
            if i < len(esperas):
                time.sleep(esperas[i])
    res.estado = "fallo"
    res.detalle = f"no pude subir en {res.intentos} intentos ({res.detalle})"
    return res


def al_dia(repo: Path) -> Resultado:
    """Trae la rama de arriba y rebasa encima, sin tocar lo ajeno y sin subir nada: lo de `subir`, sin el push. Para
    la máquina adonde llega un hilo, antes de abrirlo (telar.sin_subir). `estado`: `al-dia` (ya lo estaba),
    `integrado` (`intentos` dice cuántos commits llegaron), `sin-arriba` o `choque` (con `detalle`; también si lo que
    llega toca algo sin commitear de aquí, que no se toca)."""
    res = Resultado(repo=str(repo))
    arriba = _git(repo, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}").stdout.strip()
    res.rama = _git(repo, "rev-parse", "--abbrev-ref", "HEAD").stdout.strip()
    if not arriba or res.rama == "HEAD":
        res.estado, res.detalle = "sin-arriba", "la rama no tiene una de arriba: no hay de dónde traer"
        return res
    antes = _git(repo, "rev-parse", "HEAD").stdout.strip()
    with _de_a_uno(repo):
        ok, motivo = _integrar(repo, arriba)
    res.commit = _git(repo, "rev-parse", "--short", "HEAD").stdout.strip()
    if not ok:
        res.estado, res.detalle = "choque", motivo
    else:
        despues = _git(repo, "rev-parse", "HEAD").stdout.strip()
        llegaron = _git(repo, "rev-list", "--count", f"{antes}..{despues}").stdout.strip() if despues != antes else "0"
        res.estado = "al-dia" if despues == antes else "integrado"
        res.intentos = int(llegaron or 0)
    return res


def anotar(estado: Path, res: Resultado, mensaje: str, *, automatico: bool = False, marcas: tuple | list = (),
           hilo: str = "") -> None:
    """Una línea en `<estado>/commits.log`; si no se puede escribir, no es motivo para fallar. `automatico`: lo hizo un
    programa y nadie vio cómo terminó; si falló, lo dice `telar doctor` (`sin_resolver`, `sin_subir`). `marcas`: las que
    le dio la página, que pregunta por ellas cómo terminó (`de_marcas`, telar.solo_aqui). `hilo`: el que lo hizo, si fue
    un hilo (telar.ediciones_visor le avisa si la persona edita ese archivo)."""
    try:
        estado.mkdir(parents=True, exist_ok=True)
        linea = {"fecha": datetime.now().isoformat(timespec="seconds"), "mensaje": mensaje.splitlines()[0][:120],
                 **res.json(), **({"automatico": True} if automatico else {}), **({"marcas": list(marcas)} if marcas else {}),
                 **({"hilo": hilo} if hilo else {})}
        with open(estado / "commits.log", "a", encoding="utf-8") as f:
            f.write(json.dumps(linea, ensure_ascii=False) + "\n")
    except OSError:
        pass


def _registro(estado: Path, con: str = "") -> list[dict]:
    """Lo último de `commits.log`, de lo más viejo a lo más nuevo; con `con`, solo las líneas que traen ese texto."""
    try:
        with open(Path(estado) / "commits.log", "rb") as f:
            f.seek(max(0, f.seek(0, os.SEEK_END) - COLA_DEL_REGISTRO))
            lineas = f.read().decode("utf-8", "replace").splitlines()
    except OSError:
        return []
    salida = []
    for linea in lineas:
        if con and con not in linea:
            continue
        try:
            d = json.loads(linea)
            if isinstance(d["repo"], str) and isinstance(d["rutas"], list) and isinstance(d["estado"], str):
                salida.append(d)
        except (ValueError, KeyError, TypeError):  # la primera puede venir cortada
            continue
    return salida


def de_marcas(estado: Path, marcas: list[str]) -> dict[str, dict]:
    """La línea de `commits.log` de cada marca que ya terminó; la que no está, sigue en curso."""
    pedidas = set(marcas)
    return {m: d for d in _registro(estado, '"marcas"') for m in d.get("marcas") or () if m in pedidas}


def tiene_remoto(repo: Path) -> bool:
    """Si ese repositorio tiene adónde subir. El de uno sin remoto no está atrasado: es solo de esa máquina."""
    return bool(_git(repo, "remote").stdout.strip())


def motivo_corto(d: dict) -> str:
    """Por qué un commit quedó solo en esta máquina, en una frase para la persona, desde su línea de `commits.log`."""
    detalle = str(d.get("detalle") or "")
    if d.get("hook"):
        # la primera línea es «el pre-push del repositorio rechazó…»; lo que dijo el hook viene después
        dicho = next((l.strip() for l in detalle.splitlines()[1:] if l.strip()), "")
        return f"lo rechazó el {d['hook'].replace(' | ', ' o el ')} del repositorio" + (f": {dicho[:120]}" if dicho else "")
    if d["estado"] == "apartado":  # de antes: integrar ya no aparta nada
        return "lo sin commitear de otros quedó en un stash (telar doctor dice cómo devolverlo)"
    if detalle.startswith(CHOCA):
        return detalle.partition(";")[0]
    if detalle.startswith("fetch: "):
        return "no pude traer lo de arriba (¿sin red?)"
    if detalle.startswith("el rebase no pasó"):
        return "no se pudo juntar con lo de arriba"
    if detalle.startswith("push: ") or detalle.startswith("no pude subir en"):
        return "el remoto no aceptó la subida"
    if detalle.endswith(SIN_ARRIBA):
        return "su rama no tiene una de arriba"
    if d["estado"] == "commiteado" and not detalle:
        return "telar no sube solo en ese repositorio"
    return (detalle.splitlines() or ["no quedó dicho por qué"])[0][:160]


def sin_subir(estado: Path) -> list[dict]:
    """Los commits automáticos que siguen solo en esta máquina, por repositorio: {repo, rama, arriba, commits: [{commit,
    titulo, cuando}] del más viejo al más nuevo, motivo, fallo}. Los que hizo telar los dice `commits.log`, por su hash o
    por su título (un rebase le cambia el hash); si ya subieron, se le pregunta al repositorio (`@{u}..HEAD`; sin rama de
    arriba, lo que ninguna del remoto tiene). `cuando` (segundos) es la fecha de autor, que un rebase no cambia.
    `motivo`: el de lo último que se intentó ahí (`motivo_corto`), o "" si no se sabe; `fallo`: si se intentó y no se pudo.
    Un repositorio sin remoto no sale."""
    por_repo: dict[Path, list[dict]] = {}
    carpetas: dict[str, Path | None] = {}
    for d in _registro(estado):
        if d["repo"] not in carpetas:
            carpetas[d["repo"]] = _resuelta(Path(d["repo"])) if d["repo"] and Path(d["repo"]).is_dir() else None
        if (repo := carpetas[d["repo"]]) is not None:
            por_repo.setdefault(repo, []).append(d)
    salida = []
    for repo, lineas in por_repo.items():
        suyos = [d for d in lineas if d.get("automatico") and d.get("commit")]
        if not suyos or not tiene_remoto(repo):
            continue
        arriba = _git(repo, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}").stdout.strip()
        r = _git(repo, "log", "--reverse", "--format=%H%x09%h%x09%at%x09%s",
                 *([f"{arriba}..HEAD"] if arriba else ["HEAD", "--not", "--remotes"]))
        hashes, titulos = tuple(d["commit"] for d in suyos), {d.get("mensaje") for d in suyos}
        filas = [l.split("\t", 3) for l in r.stdout.splitlines() if l.count("\t") >= 3]
        commits = [{"commit": corto, "titulo": titulo[:160], "cuando": int(cuando)} for largo, corto, cuando, titulo in filas
                   if largo.startswith(hashes) or titulo[:120] in titulos]
        if not commits:
            continue
        # lo último que dijo por qué: con `telar commit --local` después de un choque, el choque sigue siendo la causa
        ultimo = next((d for d in reversed(lineas) if d["estado"] in ("choque", "fallo", "apartado", "subido")
                       and (d.get("intentos") or d["estado"] == "subido")), None)
        fallo = ultimo is not None and ultimo["estado"] != "subido"
        dice = ultimo if fallo else next((d for d in reversed(lineas) if d["estado"] == "commiteado"), None)
        salida.append({"repo": str(repo), "rama": _git(repo, "rev-parse", "--abbrev-ref", "HEAD").stdout.strip(),
                       "arriba": arriba, "commits": commits, "fallo": fallo,
                       "motivo": motivo_corto(dice) if dice else ("" if arriba else motivo_corto({"estado": "", "detalle": SIN_ARRIBA}))})
    return salida


def automaticos(estado: Path, repo: Path) -> set[str]:
    """Los commits de ese repositorio que hizo telar solo (los hash cortos de `commits.log` con `automatico`): los de la página y
    los de una orden que escribe una tarea, un campo o una decisión. Uno al que un rebase le cambió el hash no está: de ese no se
    sabe, y quien pregunta lo trata como ajeno."""
    try:
        with open(Path(estado) / "commits.log", encoding="utf-8", errors="replace") as f:
            lineas = [l for l in f if '"automatico": true' in l]
    except OSError:
        return set()
    aqui, iguales, salida = _resuelta(repo), {}, set()
    for linea in lineas:
        try:
            d = json.loads(linea)
            de, commit = str(d["repo"]), str(d["commit"])
        except (ValueError, KeyError, TypeError):
            continue
        if de not in iguales:
            iguales[de] = bool(de) and _resuelta(Path(de)) == aqui
        if iguales[de] and len(commit) >= 7 and d.get("automatico") is True:
            salida.add(commit)
    return salida


def sin_resolver(estado: Path) -> list[dict]:
    """Los commits automáticos que fallaron y siguen así, del más nuevo al más viejo: su línea de `commits.log`, más
    `que`: `sin-commit` (lo rechazó un hook, o git: el archivo sigue con cambios), `sin-subir` (el commit sigue local)
    o `apartado` (lo de otros sigue en el stash). Lo que ya se arregló, con telar o a mano, no sale: se le pregunta al
    repositorio. Uno por archivo: el último."""
    fallos: dict[tuple, dict] = {}
    for d in _registro(estado):
        clave = (d["repo"], *d["rutas"])
        bien = d["estado"] not in ("fallo", "choque", "apartado")
        if bien or d.get("automatico"):
            fallos.pop(clave, None)  # y vuelve al final, si falló otra vez
        if not bien and d.get("automatico"):
            fallos[clave] = d
    salida = []
    for d in reversed(fallos.values()):
        que = _sigue(d)
        if que:
            salida.append({**d, "que": que})
    return salida


def _sigue(d: dict) -> str:
    """Si ese fallo de commits.log sigue sin arreglarse: qué es (ver `sin_resolver`), o ""."""
    repo = Path(d["repo"])
    if not d["repo"] or not repo.is_dir():
        return ""
    if d["estado"] == "apartado":
        return "apartado" if any(h == d.get("stash") for _, h, _ in _stashes(repo)) else ""
    if not d.get("commit") and not d.get("intentos"):
        r = _git(repo, "--literal-pathspecs", "status", "--porcelain", "--", *d["rutas"])
        return "sin-commit" if r.returncode == 0 and r.stdout.strip() else ""
    # el commit, por su título y no por su hash, que un rebase cambia; sin commit propio, lo que no subió es la rama
    locales = [t[:120] for t in _git(repo, "log", "--format=%s", "@{u}..HEAD").stdout.splitlines()]
    return "sin-subir" if (d["mensaje"] in locales if d.get("commit") else locales) else ""
