"""Qué repositorios hay, dónde tiene cada uno sus preguntas y quién las contesta.

Cada repositorio con preguntas lo declara en `.telar/preguntas.yaml`:

    version: 1
    carpetas: [agentes/*/preguntas, preguntas]   # rutas o globs, relativas al repositorio (o `carpeta`, una sola)
    responde: ana                                # quién las contesta: una persona, o varias separadas por coma

Una carpeta con glob (`agentes/*/preguntas`) es la de cada uno: cada agente tiene sus preguntas en su casa. El id de
una pregunta lleva lo que calzó el glob (`<repo>/<agente>/<nombre>`); el de una carpeta fija, solo el nombre.

    criterios: agentes/criterios.md              # solo en la raíz: el documento de criterios (telar.decisiones.criterios)

Se leen la raíz de telar y los repositorios de `[repos]`. La dirección de una decisión lleva su repositorio
(`pregunta:<repo>/<id>`): dos repositorios pueden tener una con el mismo nombre.

**Un repositorio que no declara nada** también recibe preguntas, pero no adentro: se guardan en la raíz de la persona,
en una carpeta por repositorio (`<raíz>/.telar/preguntas/<repo>/`, o la que diga `otros:` en la declaración de la
raíz). Un repositorio compartido con otras personas no recibe archivos que nadie pidió poner ahí. Es la declaración
por defecto: el id sigue diciendo de qué repositorio es (`pregunta:<repo>/<nombre>`), y quién las contesta es quien
contesta las de la raíz. Lo mismo para quien pregunta en un repositorio que declara solo las carpetas de sus agentes
(`agentes/*/preguntas`) sin ser uno de ellos.
"""

from __future__ import annotations

import fnmatch
import os
import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path

DECLARACION = Path(".telar") / "preguntas.yaml"
#: dónde guarda la raíz las preguntas de los repositorios que no declaran nada, una carpeta por repositorio
OTROS = ".telar/preguntas"


def llave(ruta) -> str:
    """Una ruta para comparar: absoluta, sin enlaces (git da la real), normalizada y con los acentos compuestos (macOS
    da «métodos» de dos maneras)."""
    return unicodedata.normalize("NFC", os.path.realpath(os.path.expanduser(str(ruta))))


@dataclass
class Repo:
    nombre: str
    ruta: Path
    #: las carpetas que declara, tal cual: rutas o globs, relativas a `base`
    carpetas: list = field(default_factory=list)
    responde: list = field(default_factory=list)
    #: donde viven sus preguntas y se commitean: el mismo repositorio, o la raíz si no declara nada (`prestada`)
    base: Path | None = None
    #: sin declaración propia: sus preguntas se guardan en la raíz de la persona, en una carpeta con su nombre
    prestada: bool = False
    #: la raíz de telar (la primera de `repos()`)
    es_raiz: bool = False

    def __post_init__(self):
        self.base = self.base or self.ruta


_GLOB = re.compile(r"[*?\[]")


def es_glob(patron: str) -> bool:
    return bool(_GLOB.search(patron))


def carpetas(r: Repo) -> list:
    """Las carpetas que hay, de las que declara: (ruta, prefijo). El prefijo es lo que calzó el glob, unido con «/»
    (`agentes/*/preguntas` en `agentes/ventas/preguntas` → «ventas»); "" en una carpeta fija."""
    salida, vistas = [], set()
    for patron in r.carpetas:
        if not es_glob(patron):
            encontradas = [(r.base / patron, "")]
        else:
            partes = Path(patron).parts
            encontradas = []
            for d in sorted(r.base.glob(patron)):
                rel = d.relative_to(r.base).parts
                if len(rel) == len(partes):
                    prefijo = "/".join(rel[i] for i, x in enumerate(partes) if es_glob(x))
                else:  # con **: todo el camino
                    prefijo = "/".join(rel)
                encontradas.append((d, prefijo))
        for d, prefijo in encontradas:
            if d.is_dir() and llave(d) not in vistas:
                vistas.add(llave(d))
                salida.append((d, prefijo))
    return salida


def _plano(texto: str) -> str:
    sin = "".join(c for c in unicodedata.normalize("NFD", texto) if unicodedata.category(c) != "Mn")
    return sin.strip().lower()


def carpeta_para(r: Repo, de: str) -> Path | None:
    """Dónde deja una pregunta nueva quien pregunta (`agente:ventas`): en la suya, si un glob calza con su nombre
    (`agentes/*/preguntas` → `agentes/ventas/preguntas`, si existe `agentes/ventas`); si no, en la primera carpeta
    fija. None si no hay ninguna de las dos (entonces va a la raíz: `prestado`)."""
    nombre = _plano(de.split(":", 1)[-1])
    for patron in r.carpetas:
        partes = Path(patron).parts
        i = next((k for k, x in enumerate(partes) if es_glob(x)), -1)
        if i < 0 or "**" in partes or not nombre:
            continue
        base = r.base.joinpath(*partes[:i]) if i else r.base
        if not base.is_dir():
            continue
        for d in sorted(base.iterdir()):
            if d.is_dir() and _plano(d.name) == nombre and fnmatch.fnmatchcase(d.name, partes[i]):
                return d.joinpath(*partes[i + 1:])
    fija = next((c for c in r.carpetas if not es_glob(c)), None)
    return r.base / fija if fija else None


def lista_de(valor) -> list:
    """«ana, beto» o [ana, beto] → ["ana", "beto"]."""
    if isinstance(valor, list):
        partes = valor
    else:
        partes = str(valor or "").split(",")
    return [str(x).strip() for x in partes if str(x).strip()]


def _valor(texto: str):
    t = texto.strip()
    if len(t) >= 2 and t[0] == t[-1] and t[0] in "\"'":
        return t[1:-1]
    if t.startswith("[") and t.endswith("]"):
        return [_valor(x) for x in t[1:-1].split(",") if x.strip()]
    return t


def leer_yaml(texto: str) -> dict:
    """El YAML de la declaración, que es simple: `clave: valor`, `clave: [a, b]` o una lista de `- a` debajo. Los
    comentarios (#) se ignoran. ValueError si una línea no se entiende."""
    datos: dict = {}
    clave = None
    for n, linea in enumerate(texto.splitlines(), 1):
        sin = re.sub(r"(^|\s)#.*$", "", linea).rstrip()
        if not sin.strip():
            continue
        m = re.match(r"^([A-Za-z_][\w-]*):\s*(.*)$", sin)
        if m:
            clave = m.group(1)
            datos[clave] = _valor(m.group(2)) if m.group(2).strip() else []
            continue
        m = re.match(r"^\s+-\s+(.+)$", sin)
        if m and clave is not None and isinstance(datos.get(clave), list):
            datos[clave].append(_valor(m.group(1)))
            continue
        raise ValueError(f"línea {n}: no la entiendo («{linea.strip()}»)")
    return datos


def repos(config) -> list:
    """La raíz y los repositorios de `[repos]`, sin repetir. La raíz toma el nombre que le da `[repos]` si está ahí; si
    no, el de su carpeta."""
    from telar.perfil import ruta_de_repo

    raiz = Path(config.raiz).expanduser()
    declarados = [Repo(r.nombre, Path(ruta_de_repo(config, r))) for r in getattr(config, "repos", ()) or ()]
    nombre_raiz = next((r.nombre for r in declarados if llave(r.ruta) == llave(raiz)), raiz.name)
    salida, vistos = [Repo(nombre_raiz, raiz, es_raiz=True)], {llave(raiz)}
    for r in declarados:
        if llave(r.ruta) not in vistos:
            vistos.add(llave(r.ruta))
            salida.append(r)
    return salida


def declaracion(r: Repo) -> dict | None:
    """Lo que dice su `.telar/preguntas.yaml`; None si no tiene. ValueError u OSError si no se lee."""
    decl = r.ruta / DECLARACION
    if not decl.is_file():
        return None
    return leer_yaml(decl.read_text(encoding="utf-8"))


def raiz_de(todos: list) -> Repo | None:
    """La raíz de telar: solo ahí se guardan las decisiones de los que no declaran."""
    return next((r for r in todos if r.es_raiz), None)


def nombre_guardado(nombre: str) -> str:
    """El nombre de la carpeta de un repositorio en la raíz: el suyo, sin lo que no va en una carpeta."""
    return re.sub(r"[/\\:\s]+", "-", nombre.strip()).strip(".-") or "repo"


def prestado(nombre: str, ruta: Path | None, todos: list) -> Repo | None:
    """La declaración por defecto de un repositorio que no declara nada (o de quien no tiene carpeta en el que sí): sus
    preguntas, en la raíz de la persona, en `<otros>/<nombre>`; las contesta quien contesta las de la raíz. None sin
    raíz de telar."""
    raiz = raiz_de(todos)
    if raiz is None:
        return None
    otros, responde = OTROS, []
    try:
        d = declaracion(raiz)
    except (OSError, ValueError):
        d = None
    if d:
        otros = (lista_de(d.get("otros")) or [OTROS])[0]
        responde = lista_de(d.get("responde"))
    carpeta = str(Path(otros) / nombre_guardado(nombre))
    return Repo(nombre, ruta or raiz.ruta, carpetas=[carpeta], responde=responde, base=raiz.ruta, prestada=True)


def con_preguntas(todos: list, fallas: list) -> list:
    """Los repositorios que declaran preguntas, con su carpeta y quién las contesta; y, si se sabe la raíz, los que
    tienen preguntas guardadas en ella (una carpeta por repositorio, `prestado`). Una declaración que no se entiende
    va a `fallas` y su repositorio queda fuera."""
    salida = []
    for r in todos:
        try:
            d = declaracion(r)
        except (OSError, ValueError) as e:
            fallas.append(f"{r.nombre}: {DECLARACION}: {e}")
            continue
        if d is None:
            continue
        declaradas = lista_de(d.get("carpetas")) + lista_de(d.get("carpeta"))
        if not declaradas:
            fallas.append(f"{r.nombre}: {DECLARACION} no dice `carpetas` (ni `carpeta`)")
            continue
        r.carpetas = list(dict.fromkeys(declaradas))
        r.responde = lista_de(d.get("responde"))
        salida.append(r)
    # las guardadas en la raíz: cada carpeta es un repositorio, esté o no en [repos]
    raiz = raiz_de(todos)
    if raiz is not None:
        muestra = prestado("_", None, todos)
        guardadas = muestra.base / Path(muestra.carpetas[0]).parent if muestra else None
        if guardadas is not None and guardadas.is_dir():
            por_nombre = {nombre_guardado(r.nombre): r for r in todos}
            for d in sorted(guardadas.iterdir()):
                if d.is_dir() and not d.name.startswith("."):
                    suyo = por_nombre.get(d.name)
                    p = prestado(suyo.nombre if suyo else d.name, suyo.ruta if suyo else None, todos)
                    if p is not None:
                        salida.append(p)
    return salida


def del_lugar(carpeta: Path, todos: list) -> tuple:
    """El repositorio de una carpeta: (nombre, ruta). El más hondo que la contiene: uno de `[repos]` (o la raíz), o el
    de git que la contiene, si está más adentro (un repositorio dentro de la raíz que no está en `[repos]`), con el
    nombre de su carpeta. ("", None) si no está en ninguno."""
    import subprocess

    aqui = llave(carpeta)
    dentro = [r for r in todos if (aqui + os.sep).startswith(llave(r.ruta).rstrip(os.sep) + os.sep)]
    mejor = max(dentro, key=lambda r: len(llave(r.ruta)), default=None)
    git = None
    try:
        s = subprocess.run(["git", "-C", str(carpeta), "rev-parse", "--show-toplevel"], capture_output=True,
                           text=True, timeout=5)
        if s.returncode == 0 and s.stdout.strip():
            git = Path(s.stdout.strip())
    except (OSError, subprocess.TimeoutExpired):
        pass
    if git is not None and (mejor is None or len(llave(git)) > len(llave(mejor.ruta))):
        suyo = next((r for r in todos if llave(r.ruta) == llave(git)), None)
        return (suyo.nombre, suyo.ruta) if suyo else (git.name, git)
    return (mejor.nombre, mejor.ruta) if mejor else ("", None)


def yo(config) -> str:
    """Quién contesta desde aquí: la persona de telar (telar.modulos.persona). No se verifica: es lo que esta máquina
    dice de sí misma."""
    from telar import modulos

    return modulos.persona(config)
