"""Los repositorios de código que nombra una unidad del perfil: dónde está cada uno y si está aquí.

    from telar import repositorios
    repositorios.de(ctx, "equipo/negocio/productos/observatorio")   # [{nombre, ruta, montado, remoto, abre}]

Una unidad (la ficha de un producto, pero vale para cualquiera) dice en el frontmatter de su documento qué repositorios
son suyos, con la clave `repositorios`: una lista, o una línea separada por comas. Cada uno es

- un **remoto**: `dueño/repo` (de GitHub) o una URL (`https://…`, `git@…:dueño/repo`);
- una **ruta** de su repositorio (relativa a la carpeta del repositorio de la unidad, no a la de la unidad), donde ese
  repositorio monta un clon aparte: escrita suelta, una que no tiene la forma `dueño/repo` (`clones/radar/`, `./x/y`);
- o un mapa con lo que haga falta: `{remoto: dueño/radar, ruta: clones/radar, nombre: radar}`.

Un clon no tiene por qué estar en cada máquina: si está montado aquí se decide aquí. Para un remoto sin ruta, la dice el
`montaje` del perfil de su repositorio (`montaje: "clones/{nombre}"`, con el nombre del repositorio remoto): está montado
si esa carpeta existe, no está vacía y su `origin` es ese remoto (o no se puede leer). Telar dice de cada uno por dónde se
abre: su carpeta si está montado, si no su sitio remoto (el declarado o, montado, el `origin` de su git).
"""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

import yaml

__all__ = ["CLAVE", "de", "leer", "resolver"]

#: la clave del frontmatter que los nombra
CLAVE = "repositorios"
_DUENO_REPO = re.compile(r"[\w-][\w.-]*/[\w.-]+")
_SSH = re.compile(r"(?:ssh://)?git@([^:/]+)[:/](.+?)(?:\.git)?/?$")


def _bloque(texto: str) -> dict:
    m = re.match(r"\ufeff?---\r?\n(.*?)\r?\n---", texto, re.S)
    if not m:
        return {}
    try:
        datos = yaml.safe_load(m.group(1))
    except yaml.YAMLError:
        return {}
    return datos if isinstance(datos, dict) else {}


def _es_url(texto: str) -> bool:
    return "://" in texto or texto.startswith("git@")


def enlace_remoto(remoto: str) -> str:
    """La página de un repositorio remoto: `dueño/repo` es de GitHub; una URL `git@host:dueño/repo.git`, su https; otra
    URL, tal cual (sin el `.git` del final). "" si no se entiende."""
    remoto = remoto.strip()
    if not remoto:
        return ""
    if m := _SSH.match(remoto):
        return f"https://{m.group(1)}/{m.group(2)}"
    if remoto.startswith(("https://", "http://")):
        return re.sub(r"\.git/?$", "", remoto.rstrip("/"))
    if _DUENO_REPO.fullmatch(remoto):
        return f"https://github.com/{remoto}"
    return ""


def leer(texto: str) -> tuple[list[dict], list[str]]:
    """Lo que declara un documento: ([{nombre, ruta, remoto}], lo que no se entendió). Sin la clave, ([], [])."""
    valor = _bloque(texto[:20000]).get(CLAVE)
    if valor in (None, "", []):
        return [], []
    if isinstance(valor, str):
        valor = [x.strip() for x in valor.split(",") if x.strip()]
    if not isinstance(valor, list):
        return [], [f"{CLAVE}: se esperaba una lista"]
    salida, fallas = [], []
    for x in valor:
        if isinstance(x, str):
            x = x.strip()
            remoto = _es_url(x) or _DUENO_REPO.fullmatch(x)
            uno = {"nombre": "", "ruta": "", "remoto": x} if remoto else {"nombre": "", "ruta": x.removeprefix("./").strip("/"), "remoto": ""}
        elif isinstance(x, dict) and (x.get("ruta") or x.get("remoto")) and set(x) <= {"ruta", "remoto", "nombre"}:
            uno = {k: str(x.get(k) or "").strip() for k in ("nombre", "ruta", "remoto")}
            uno["ruta"] = uno["ruta"].strip("/")
        else:
            fallas.append(f"{CLAVE}: no entiendo {x!r} (una ruta, una URL, o {{ruta, remoto, nombre}})")
            continue
        if uno["ruta"] and (uno["ruta"].startswith("/") or ".." in Path(uno["ruta"]).parts):
            fallas.append(f"{CLAVE}: «{uno['ruta']}» debe ser relativa a su repositorio y no salir de él")
            continue
        if uno["remoto"] and not enlace_remoto(uno["remoto"]):
            fallas.append(f"{CLAVE}: «{uno['remoto']}» no es una dirección remota (dueño/repo o una URL)")
            continue
        salida.append(uno)
    return salida, fallas


def _origin(carpeta: Path) -> str:
    """El `origin` del clon que es esa carpeta; "" si no es la raíz de un clon (git miraría el de más arriba) o no lo
    tiene."""
    if not (carpeta / ".git").exists():
        return ""
    try:
        r = subprocess.run(["git", "-C", str(carpeta), "remote", "get-url", "origin"], capture_output=True, text=True,
                           timeout=5, check=False)
    except (OSError, subprocess.SubprocessError):
        return ""
    return r.stdout.strip() if r.returncode == 0 else ""


def _lleno(carpeta: Path) -> bool:
    try:
        return carpeta.is_dir() and any(carpeta.iterdir())
    except OSError:
        return False


def _mismo(a: str, b: str) -> bool:
    return enlace_remoto(a).casefold() == enlace_remoto(b).casefold()


def resolver(declarados: list[dict], repo: Path, raiz: Path, montaje: str = "") -> list[dict]:
    """Cada uno con lo que se sabe en esta máquina: {nombre, ruta (relativa a la raíz de telar: la declarada o, montado,
    la del `montaje`; "" si no), montado, remoto (su página, "" si no se sabe), abre ("carpeta", "remoto" o "": por dónde
    se abre)}. `repo`: la carpeta del repositorio de la unidad, contra la que se leen las rutas; `montaje`, el patrón de
    su perfil para los remotos sin ruta."""
    salida = []
    for d in declarados:
        montado, remoto = False, enlace_remoto(d["remoto"])
        nombre = d["nombre"] or Path(d["ruta"]).name or remoto.rstrip("/").rsplit("/", 1)[-1]
        relativa = d["ruta"]
        if relativa:
            montado = _lleno(repo / relativa)
            if montado and not remoto:
                remoto = enlace_remoto(_origin(repo / relativa))
        elif montaje and remoto:
            candidata = montaje.replace("{nombre}", remoto.rstrip("/").rsplit("/", 1)[-1]).strip("/")
            # la carpeta del montaje, si es un clon de este remoto (otro que se llame igual no lo es)
            origin = _origin(repo / candidata) if _lleno(repo / candidata) else None
            if origin is not None and (not origin or _mismo(origin, remoto)):
                relativa, montado = candidata, True
        ruta = ""
        if relativa:
            # su ruta dentro de la raíz, aunque sea un enlace a un clon de otra parte: por ahí la abre la página
            try:
                ruta = (repo.resolve() / relativa).relative_to(raiz.resolve()).as_posix()
            except ValueError:
                ruta = str(repo / relativa)
        salida.append({"nombre": nombre, "ruta": ruta, "montado": montado, "remoto": remoto,
                       "abre": "carpeta" if montado else "remoto" if remoto else ""})
    return salida


def de(ctx, relativa: str, unidades: dict | None = None, cache: dict | None = None) -> tuple[list[dict], list[str]]:
    """Los repositorios de una unidad (su ruta desde la raíz), ya resueltos (`resolver`), y lo que no se entendió de su
    declaración. ([], []) si no los declara o no es una unidad."""
    from telar import campos, git, lectura, perfil, vinetas

    raiz = Path(ctx.config.raiz).expanduser()
    unidades = lectura.indice(ctx.perfil, raiz) if unidades is None else unidades
    if relativa not in unidades:
        return [], []
    arquetipo, documento = unidades[relativa]
    try:
        texto = campos._leer(documento, cache)
    except (OSError, vinetas.ErrorDeVineta):
        return [], []
    declarados, fallas = leer(texto)
    if not declarados:
        return [], fallas
    # la carpeta de su repositorio: la de `[repos]` de su arquetipo, la de su git, o la raíz
    de_repos = next((r for r in getattr(ctx.config, "repos", ()) or () if r.nombre == getattr(arquetipo, "repo", "")), None)
    try:
        repo = perfil.carpeta_de_repo(ctx.config, de_repos) if de_repos is not None else None
    except (OSError, ValueError):
        repo = None
    repo = repo or git.repositorio(Path(documento)) or raiz
    return resolver(declarados, Path(repo), raiz, getattr(arquetipo, "montaje", "")), fallas
