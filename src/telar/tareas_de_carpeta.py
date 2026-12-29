"""Las tareas que viven junto a lo suyo: un archivo por tarea en `<carpeta>/tareas/`, en el repositorio que lo declara.

    proyectos/faro/README.md               prefijo_tareas: far          (en su frontmatter)
    proyectos/faro/tareas/far-3f9a.md      una tarea, abierta o cerrada: al cerrarse no se mueve

Son la misma tarea que la de la carpeta única (`[tipos.tarea]`, telar.tipos.tarea), con sus acciones y su dirección
(`tarea:far-3f9a`), y las leen y las escriben además personas sin telar, con un editor. Lo que cambia es dónde están:

**El repositorio lo declara**, en `.telar/tareas.yaml` (docs/perfil.md). Sin declaración, un `tareas/` es una carpeta
cualquiera: telar no adivina.

    version: 1
    carpetas: ["**/tareas"]            # rutas o globs, desde el repositorio; el último tramo es un nombre, sin comodín
    fuera: [archivo/tareas]            # las que calzan y no son de tareas
    rige: true                         # una nueva dice quién la tiene y qué la cierra (telar.servicios.exigir)
    solo_con_impedimento: [Ana Pérez]  # a quién no se le deja una activa sin decir qué le impide a un agente hacerla
    hereda_dueno: true                 # la de una persona puede no decir `dueno`, si su unidad tiene un responsable (telar.herencia)

Va en un archivo aparte y no en `perfil.yaml`, que un telar de antes rechaza entero si trae una clave que no conoce. Por lo
mismo, una clave de aquí que este telar no conoce se ignora. La carpeta de `[tipos.tarea]` nunca es una de estas.

**Se leen y se escriben en la copia de aquí**, como las casillas y las decisiones: el repositorio está en varias máquinas y
no hay una que mande. La carpeta única sigue teniendo una sola máquina que la escribe.

**Encontrar las carpetas.** Un glob sin `**` se resuelve cada vez (mira solo sus niveles). Uno con `**` obliga a recorrer el
repositorio, y eso no se hace en cada lectura: lo hallado se guarda en el estado de telar y vale `VIGENCIA` segundos, o
hasta que cambie el índice de git (un pull, un commit), que se mira a lo más cada `MINIMO`. No entra en lo oculto, en lo
instalado (`node_modules`) ni en otro repositorio que esté adentro. Una carpeta que crea telar se ve al tiro.

**El identificador** es el prefijo de su carpeta y cuatro cifras hexadecimales al azar, que no use ninguna otra tarea que se
vea desde aquí. El prefijo lo dice el README de la carpeta o, si no lo dice, el de la carpeta más cercana hacia arriba que
lo diga. Sin prefijo no se crea ninguna aquí. En una carpeta de tareas solo se lee lo que se llama así: un `T672.md` (los
números son de la carpeta única) u otro `.md` que no sea el README no es una tarea, y se dice por qué (`que_no_se_leen`).
Una que se mudó guarda sus identificadores de antes (`antes: T672`), y por ellos se la encuentra (`alias`).

**El índice**, la sección `## Pendientes` del README de la carpeta, lleva una línea por tarea abierta. telar escribe la de la
tarea que crea, cierra, reabre o cambia, y ninguna otra; si la línea ya no es la que él escribió, la deja como está. Si no
hay README o no tiene la sección, no los inventa: lo dice. `regenerar` lo pone al día entero desde los archivos (`telar
tareas indice`), y resuelve un choque de git que cae solo dentro de él; en una fusión, lo resuelve el driver de git
`telar-indice` (telar.fusion_indice).
"""

from __future__ import annotations

import json
import os
import re
import secrets
import threading
import time
from dataclasses import dataclass, field
from functools import partial
from pathlib import Path

from telar import cambios, frontmatter, vinetas
from telar.decisiones import repos as mod_repos
from telar.direcciones import direccion_de
from telar.tipos import tarea as tipo
from telar.tipos.carpeta import Carpeta, NoExiste

DECLARACION = Path(".telar") / "tareas.yaml"
#: la clave del README de una carpeta con el prefijo de los identificadores de sus tareas
CLAVE_PREFIJO = "prefijo_tareas"
_PREFIJO = re.compile(r"[a-z]{2,5}")

#: cuántos segundos vale lo que encontró un recorrido, si nada cambió en el índice de git
VIGENCIA = 60.0
#: cada cuánto, a lo más, se vuelve a recorrer aunque el índice cambie (un editor abierto lo toca a cada rato)
MINIMO = 5.0
#: las carpetas que no se recorren, además de las ocultas
NO_SE_RECORREN = frozenset({"node_modules", "__pycache__", "venv"})

#: los documentos de una carpeta en que una casilla abierta ya no es una tarea (`casillas_sueltas`)
DOCUMENTOS = ("README.md", "HANDOFF.md")


class ErrorDeDeclaracion(ValueError):
    """Lo que declara el repositorio (su `.telar/tareas.yaml`, el prefijo de un README) no se puede usar."""


@dataclass(frozen=True)
class Declaracion:
    #: el nombre del repositorio (el de `[repos]`, o el de su carpeta) y su raíz
    repo: str
    raiz: Path
    carpetas: tuple[str, ...]
    fuera: tuple[str, ...] = ()
    #: si exige que una tarea nueva diga quién la tiene y qué la cierra (telar.servicios.exigir)
    rige: bool = False
    #: las personas a las que una tarea activa solo se les deja con su impedimento: para ellas no vale el trabajo propio
    #: (telar.tipos.validar). None si no lo dice: entonces es la persona de la instalación
    solo_con_impedimento: tuple[str, ...] | None = None
    #: si a una tarea de una persona le basta el responsable de su unidad como `dueno` (telar.herencia)
    hereda_dueno: bool = False

    def nombre_para(self, relativa: str) -> str:
        """El nombre de la carpeta de tareas que le toca a esa carpeta del repositorio («tareas»), si la declaración la
        cubre; "" si no."""
        for patron in self.carpetas:
            nombre = patron.rsplit("/", 1)[-1]
            suya = f"{relativa}/{nombre}" if relativa not in ("", ".") else nombre
            if _calza(patron, suya) and not any(_calza(f, suya) for f in self.fuera):
                return nombre
        return ""


@dataclass(frozen=True)
class Lugar:
    """Una carpeta de tareas: `ruta` es `<carpeta>/tareas`, en el repositorio `repo` (con raíz en `raiz`)."""

    repo: str
    raiz: Path
    ruta: Path

    @property
    def carpeta(self) -> Path:
        """La carpeta de la que son las tareas: la que contiene a `tareas/`."""
        return self.ruta.parent

    @property
    def relativa(self) -> str:
        """Esa carpeta, desde la raíz del repositorio; "" si es la raíz."""
        r = self.carpeta.relative_to(self.raiz).as_posix()
        return "" if r == "." else r

    @property
    def leeme(self) -> Path:
        return self.carpeta / "README.md"


# ── lo que declara cada repositorio ──

def _calza(patron: str, ruta: str) -> bool:
    """Si una ruta calza con un glob, los dos desde el repositorio: `**/` es cualquier camino, también ninguno."""
    partes = re.split(r"(\*\*/|\*|\?)", patron)
    regla = "".join({"**/": "(?:[^/]+/)*", "*": "[^/]*", "?": "[^/]"}.get(p, re.escape(p)) for p in partes)
    return re.fullmatch(regla, ruta) is not None


def _patron(repo: str, texto: str) -> str:
    p = texto.strip().strip("/")
    ultimo = p.rsplit("/", 1)[-1]
    if not p or texto.strip().startswith(("/", "~")) or ".." in p.split("/"):
        raise ErrorDeDeclaracion(f"{repo}: {DECLARACION}: «{texto}» no es una ruta desde el repositorio")
    if mod_repos.es_glob(ultimo):
        raise ErrorDeDeclaracion(f"{repo}: {DECLARACION}: «{texto}» termina en un comodín, y el nombre de la carpeta de "
                                 "tareas va dicho (`proyectos/*/tareas`)")
    return p


def declaraciones(config) -> tuple[list[Declaracion], list[str]]:
    """(las de la raíz y de los `[repos]` que declaran sus tareas, por qué no se leyó alguna)."""
    salida, fallas = [], []
    for r in mod_repos.repos(config) if getattr(config, "raiz", None) else ():
        archivo = r.ruta / DECLARACION
        try:
            if not archivo.is_file():
                continue
            datos = mod_repos.leer_yaml(archivo.read_text(encoding="utf-8"))
            carpetas = tuple(dict.fromkeys(_patron(r.nombre, x) for x in mod_repos.lista_de(datos.get("carpetas"))))
            fuera = tuple(x.strip().strip("/") for x in mod_repos.lista_de(datos.get("fuera")))
        except (OSError, ValueError) as e:
            fallas.append(str(e) if isinstance(e, ErrorDeDeclaracion) else f"{r.nombre}: {DECLARACION}: {e}")
            continue
        if not carpetas:
            fallas.append(f"{r.nombre}: {DECLARACION} no dice `carpetas`")
            continue
        exige = str(datos.get("rige") or "").strip().lower()  # el lector deja cada valor como texto
        if exige not in ("", "true", "false"):
            fallas.append(f"{r.nombre}: {DECLARACION}: `rige` es true o false, no «{exige}»: no se exige nada al crear")
        hereda = str(datos.get("hereda_dueno") or "").strip().lower()
        if hereda not in ("", "true", "false"):
            fallas.append(f"{r.nombre}: {DECLARACION}: `hereda_dueno` es true o false, no «{hereda}»: la de una persona dice su dueno")
        personas = None
        if "solo_con_impedimento" in datos:
            personas = tuple(mod_repos.lista_de(datos["solo_con_impedimento"]))
            if (mal := next((x for x in personas if re.search(r"[:{}<>]", x)), None)) is not None:
                fallas.append(f"{r.nombre}: {DECLARACION}: `solo_con_impedimento` es una lista de nombres, y «{mal}» no es uno: "
                              "sigue siendo la persona de cada instalación")
                personas = None
        salida.append(Declaracion(r.nombre, r.ruta.resolve(), carpetas, fuera, exige == "true", personas, hereda == "true"))
    return salida, fallas


def rige(config, lugar: Lugar) -> bool:
    """Si el repositorio de ese lugar exige una fila válida a la tarea que nace en él (`rige: true`)."""
    return any(d.rige for d in declaraciones(config)[0] if d.raiz == lugar.raiz)


def hereda_dueno(config, raiz: Path) -> bool:
    """Si en el repositorio de esa raíz una tarea de una persona puede no decir su `dueno` (`hereda_dueno: true`)."""
    return any(d.hereda_dueno for d in declaraciones(config)[0] if d.raiz == Path(raiz).resolve())


def solo_con_impedimento(config, raiz: Path) -> tuple[str, ...] | None:
    """Las personas que dice `solo_con_impedimento` en el repositorio de esa raíz; None si no lo dice."""
    return next((d.solo_con_impedimento for d in declaraciones(config)[0] if d.raiz == Path(raiz).resolve()), None)


# ── dónde hay carpetas de tareas ──

_recorridos: dict[str, dict] = {}
_candado_recorridos = threading.Lock()


def _guardado(config) -> Path:
    return Path(config.estado).expanduser() / "tareas" / "carpetas.json"


def _indice_git(raiz: Path) -> list[int]:
    """La fecha y el tamaño del índice de git de un repositorio (o de un worktree): cambia con lo que entra y sale de él."""
    git = raiz / ".git"
    try:
        if git.is_file():
            git = (raiz / git.read_text(encoding="utf-8").partition("gitdir:")[2].strip()).resolve()
        st = (git / "index").stat()
        return [st.st_mtime_ns, st.st_size]
    except OSError:
        return []


def _recorrer(raiz: Path, nombres: set[str]) -> list[str]:
    """Las carpetas con uno de esos nombres, desde la raíz de un repositorio. No entra en lo que no es de él."""
    halladas, pila = [], [str(raiz)]
    while pila:
        aqui = pila.pop()
        try:
            hijas = [e for e in os.scandir(aqui)]
        except OSError:
            continue
        if aqui != str(raiz) and any(e.name == ".git" for e in hijas):
            continue
        for e in hijas:
            if e.name.startswith(".") or e.name in NO_SE_RECORREN or not e.is_dir(follow_symlinks=False):
                continue
            if e.name in nombres:
                halladas.append(os.path.relpath(e.path, raiz).replace(os.sep, "/"))
            pila.append(e.path)
    return sorted(halladas)


def _recorridas(config, d: Declaracion) -> list[str]:
    """Las carpetas de un repositorio que calzan con sus patrones con `**`: de lo guardado, o recorriéndolo."""
    patrones = [p for p in d.carpetas if "**" in p.split("/")]
    llave, indice, ahora = str(d.raiz), _indice_git(d.raiz), time.time()
    with _candado_recorridos:
        g = _recorridos.get(llave)
        if g is None:
            try:
                g = json.loads(_guardado(config).read_text(encoding="utf-8")).get(llave)
            except (OSError, ValueError, AttributeError):
                g = None
        if isinstance(g, dict) and g.get("patrones") == patrones:
            edad = ahora - float(g.get("cuando") or 0)
            if 0 <= edad < MINIMO or (0 <= edad < VIGENCIA and g.get("indice") == indice):
                _recorridos[llave] = g
                return list(g.get("carpetas") or [])
        nombres = {p.rsplit("/", 1)[-1] for p in patrones}
        halladas = [r for r in _recorrer(d.raiz, nombres) if any(_calza(p, r) for p in patrones)]
        _recorridos[llave] = {"patrones": patrones, "indice": indice, "cuando": ahora, "carpetas": halladas}
        _guardar_recorridos(config)
        return halladas


def documentos(d: Declaracion, desde: Path, *, hondo: bool = True) -> list[Path]:
    """Los `README.md` y `HANDOFF.md` de `desde` y (`hondo`) de lo que tiene adentro, en las carpetas donde esa declaración
    pone tareas, tengan ya su `tareas/` o no. No entra en lo que no es del repositorio (`_recorrer`)."""
    hallados, pila = [], [desde]
    while pila:
        aqui = pila.pop()
        try:
            hijas = list(os.scandir(aqui))
        except OSError:
            continue
        if aqui != d.raiz and any(e.name == ".git" for e in hijas):
            continue
        if d.nombre_para(aqui.relative_to(d.raiz).as_posix()):
            hallados += [Path(e.path) for e in hijas if e.name in DOCUMENTOS and e.is_file()]
        if hondo:
            pila += [Path(e.path) for e in hijas
                     if not e.name.startswith(".") and e.name not in NO_SE_RECORREN and e.is_dir(follow_symlinks=False)]
    return sorted(hallados)


def _guardar_recorridos(config) -> None:
    destino = _guardado(config)
    try:
        destino.parent.mkdir(parents=True, exist_ok=True)
        try:
            otros = json.loads(destino.read_text(encoding="utf-8"))  # los de otro proceso, que mira otros repositorios
        except (OSError, ValueError):
            otros = {}
        temporal = destino.with_suffix(f".{os.getpid()}.tmp")
        temporal.write_text(json.dumps({**(otros if isinstance(otros, dict) else {}), **_recorridos}, ensure_ascii=False),
                            encoding="utf-8")
        os.replace(temporal, destino)
    except OSError:
        pass  # sin guardarlo, el próximo proceso recorre de nuevo


def olvidar(config, raiz: Path) -> None:
    """Lo hallado en ese repositorio ya no sirve: telar le creó una carpeta de tareas."""
    with _candado_recorridos:
        _recorridos[str(raiz)] = {}
        _guardar_recorridos(config)


def _la_unica(config) -> str:
    """La carpeta de `[tipos.tarea]` de esta máquina, para comparar; "" si no la dice."""
    t = next((x for x in getattr(config, "tipos", ()) or () if x.clave == "tarea"), None)
    return mod_repos.llave(t.carpeta) if t is not None and t.carpeta else ""


def lugares(config) -> tuple[list[Lugar], list[str]]:
    """(las carpetas de tareas que hay, por qué no se leyó alguna declaración)."""
    decl, fallas = declaraciones(config)
    if not decl:
        return [], fallas
    unica, salida = _la_unica(config), []
    for d in decl:
        halladas: set[str] = set(_recorridas(config, d)) if any("**" in p.split("/") for p in d.carpetas) else set()
        for p in d.carpetas:
            if "**" in p.split("/"):
                continue
            encontradas = d.raiz.glob(p) if mod_repos.es_glob(p) else [d.raiz / p]
            halladas |= {x.relative_to(d.raiz).as_posix() for x in encontradas}
        for r in sorted(halladas):
            ruta = d.raiz / r
            if any(_calza(f, r) for f in d.fuera) or not ruta.is_dir() or mod_repos.llave(ruta) == unica:
                continue
            salida.append(Lugar(d.repo, d.raiz, ruta))
    return salida, fallas


def lugar_de(config, carpeta: Path) -> tuple[Lugar | None, str]:
    """Dónde va una tarea de esa carpeta, exista ya o no su `tareas/`: (el lugar, ""), o (None, por qué ninguno)."""
    carpeta = carpeta.resolve()
    decl, fallas = declaraciones(config)
    # el repositorio es el más hondo que la contiene, declare o no: uno que está adentro de otro no es de él
    dueno = max((r for r in mod_repos.repos(config) if carpeta.is_relative_to(r.ruta.resolve())),
                key=lambda r: len(r.ruta.resolve().parts), default=None)
    if dueno is None:
        return None, f"{carpeta} no está en ningún repositorio de telar ([repos])"
    d = next((x for x in decl if x.raiz == dueno.ruta.resolve()), None)
    if d is None:
        rota = next((f for f in fallas if f.startswith(f"{dueno.nombre}:")), "")
        return None, rota or f"{dueno.nombre} no declara dónde van sus tareas ({DECLARACION})"
    relativa = carpeta.relative_to(d.raiz).as_posix()
    if not (nombre := d.nombre_para(relativa)):
        return None, f"{DECLARACION} de {d.repo} no declara una carpeta de tareas en {relativa}"
    return Lugar(d.repo, d.raiz, carpeta / nombre), ""


def sin_tareas(config, rutas) -> dict[str, str]:
    """De esas rutas (desde la raíz de telar), las que no pueden tener tareas en su carpeta → por qué, en las palabras de quien
    elige una en la página: ahí no se puede mudar ninguna (telar.servicios.tipos.mover). {} si ningún repositorio las declara.
    Una pasada: las declaraciones y los repositorios se leen una vez, y cada README, a lo más una."""
    decl, _ = declaraciones(config)
    if not decl:
        return {}
    raiz, unica = str(Path(config.raiz).expanduser().resolve()), _la_unica(config)
    de = {str(d.raiz): d for d in decl}
    # el repositorio es el más hondo que la contiene, como en `lugar_de`
    repos = sorted((str(r.ruta.resolve()) for r in mod_repos.repos(config)), key=len, reverse=True)
    leidos: dict[Path, str] = {}

    def por_que(ruta: str) -> str:
        aqui = os.path.realpath(os.path.join(raiz, ruta))
        aqui = aqui if os.path.isdir(aqui) else os.path.dirname(aqui)
        d = de.get(next((r for r in repos if f"{aqui}/".startswith(f"{r}/")), ""))
        if d is None:
            return "su repositorio no lleva tareas"
        carpeta = Path(aqui)
        if not (nombre := d.nombre_para(aqui[len(str(d.raiz)) + 1:])):
            return "su carpeta no lleva tareas"
        if unica and mod_repos.llave(carpeta / nombre) == unica:
            return "es la carpeta de las tareas sueltas"
        try:
            return "" if prefijo(Lugar(d.repo, d.raiz, carpeta / nombre), leidos) else "falta el prefijo en su README"
        except ErrorDeDeclaracion:
            return "el prefijo que dice su README no sirve"

    return {ruta: porque for ruta in rutas if (porque := por_que(ruta))}


def prefijo(lugar: Lugar, leidos: dict[Path, str] | None = None) -> str:
    """El prefijo de los identificadores de una carpeta: el que dice su README, o el de la más cercana hacia arriba que lo
    diga, sin salir del repositorio. "" si ninguna; ErrorDeDeclaracion si el que dice no sirve. `leidos`: lo que ya dijo cada
    README en la misma pasada."""
    leidos = {} if leidos is None else leidos
    for c in (lugar.carpeta, *lugar.carpeta.parents):
        leeme = c / "README.md"
        if (dicho := leidos.get(c)) is None:
            try:
                dicho = (frontmatter.valores(leeme.read_text(encoding="utf-8")).get(CLAVE_PREFIJO) or "").strip()
            except (OSError, UnicodeDecodeError):
                dicho = ""
            leidos[c] = dicho
        if dicho:
            if not _PREFIJO.fullmatch(dicho):
                raise ErrorDeDeclaracion(f"{leeme}: {CLAVE_PREFIJO}: «{dicho}» no sirve: son de 2 a 5 letras minúsculas, "
                                         "sin tildes")
            return dicho
        if c == lugar.raiz:
            break
    return ""


# ── leer y escribir ──

class CarpetaDeTareas(Carpeta):
    """`<carpeta>/tareas/`: una carpeta de objetos como otra, con identificadores al azar en vez de una cuenta, que dos que
    escriben en copias distintas del repositorio repetirían. Solo son tareas los archivos que se llaman como una
    (`<prefijo>-<4 cifras hexadecimales>.md`)."""

    #: si ese identificador lo usa una tarea que vive en otra parte (lo pone quien va a crear)
    ocupado = staticmethod(lambda id: False)

    def __init__(self, ruta, formato, **k) -> None:
        super().__init__(ruta, formato, id_valido=tipo.FORMA_CON_PREFIJO.pattern, **k)

    def que_no_se_leen(self) -> dict[str, str]:
        """Los `.md` de la carpeta que no son tareas porque no se llaman como una: su nombre → por qué. El README no cuenta."""
        salida = {}
        for p in sorted(self.ruta.glob("*.md")):
            if p.stem.upper() == "README" or self._id.fullmatch(p.stem) or not p.is_file():
                continue
            if re.fullmatch(rf"{re.escape(tipo.PREFIJO)}\d+", p.stem):
                salida[p.name] = (f"no se lee: los {tipo.PREFIJO}### son de la carpeta de las tareas de una máquina, y aquí una "
                                  "tarea se llama <prefijo>-<4 cifras hexadecimales>; dale un id así y guarda el viejo en `antes`")
            else:
                salida[p.name] = "no se lee: no se llama como una tarea (<prefijo>-<4 cifras hexadecimales>.md)"
        return salida

    def _id_nuevo(self, prefijo: str) -> str:
        usados = set(self.ids())
        while True:
            id = f"{prefijo}-{secrets.token_hex(2)}"
            if id not in usados and not self.ocupado(id):
                return id


def candado(config) -> Path:
    """Uno para todas, en el estado de telar: el repositorio es de varios y no se le deja un archivo que nadie pidió. Es uno
    porque escribir una toca además el README de su carpeta, y crearla mira los identificadores de las demás."""
    return Path(config.estado).expanduser() / "tareas" / "escribir.lock"


def indice(config, lugar: Lugar):
    """El índice de una carpeta de tareas en este proceso (telar.tipos.indice.compartido)."""
    from telar.tipos.indice import compartido

    return compartido(lugar.ruta, tipo.DE_CARPETA, crear=partial(CarpetaDeTareas, candado=candado(config)),
                      anota=cambios.anotador(config, "tareas", lambda id: direccion_de("tarea", id)))


def leer(config, *, todas: bool = False, cual=None) -> tuple[list[tuple[Lugar, tipo.Tarea, str]], dict[str, str]]:
    """([(su lugar, la tarea, su versión)], {archivo o repositorio: por qué no se leyó}). `todas`: también las cerradas; `cual`: las que
    diga, en vez de las abiertas."""
    sitios, declaradas = lugares(config)
    salida, fallas, vistas = [], {f.partition(":")[0]: f.partition(":")[2].strip() for f in declaradas}, {}
    for lugar in sitios:
        ind = indice(config, lugar)
        for t, version in ind.consultar():
            if (otro := vistas.setdefault(t.id, lugar)) is not lugar:
                fallas[t.id] = f"hay dos tareas con ese id, en {_donde(otro)} y en {_donde(lugar)}: cámbiale el nombre a una"
            elif todas or (cual(t) if cual else not t.cerrada_ya):
                salida.append((lugar, t, version))
        fallas |= {f"{_donde(lugar)}/{id}.md": motivo for id, motivo in ind.fallas.items()}
        fallas |= {f"{_donde(lugar)}/{nombre}": motivo for nombre, motivo in ind.carpeta.que_no_se_leen().items()}
    return salida, fallas


def _donde(lugar: Lugar) -> str:
    return f"{lugar.repo}/{lugar.ruta.relative_to(lugar.raiz).as_posix()}"


def ids(config) -> frozenset[str]:
    """Los identificadores de todas, abiertas y cerradas, y los que tuvieron antes de mudarse (`alias`): un id nuevo no
    puede ser ninguno de ellos, y nombrar uno nombra una tarea que existe."""
    return frozenset(id for lugar in lugares(config)[0] for id in indice(config, lugar).carpeta.ids()) | set(alias(config))


def alias(config) -> dict[str, list[str]]:
    """Los identificadores de antes (`antes: T672`) → los de las tareas que los guardan, abiertas y cerradas. Más de uno, si
    dos dicen lo mismo."""
    salida: dict[str, list[str]] = {}
    for lugar in lugares(config)[0]:
        for t, _ in indice(config, lugar).consultar(lambda t: bool(t.antes)):
            for viejo in t.antes:
                if viejo != t.id and t.id not in salida.setdefault(viejo, []):
                    salida[viejo].append(t.id)
    return salida


def buscar(config, id: str) -> list[Lugar]:
    """Dónde está la tarea con ese id: [] si no es de estas; más de uno, el id está repetido."""
    salida = []
    for lugar in lugares(config)[0]:
        try:
            if indice(config, lugar).carpeta.archivo(id).is_file():
                salida.append(lugar)
        except NoExiste:
            return []
    return salida


# ── el índice del README ──

#: la sección del índice, en cualquier nivel de título
_SECCION = re.compile(r"^(#{1,6})\s+Pendientes\s*$", re.I)
_TITULO = re.compile(r"^(#{1,6})\s")
_VINETA = re.compile(r"^\s*[-*+]\s")


def _enlace_de(nombre: str) -> re.Pattern:
    return re.compile(rf"\]\((?:\./)?{re.escape(nombre)}/([^/()\s#]+)\.md(?:#[^)]*)?\)")


def linea(t: tipo.Tarea, enlace: str) -> str:
    """La línea de una tarea en el índice: `- [Pedir el plano](tareas/far-3f9a.md) · Ana Pérez · vence 2026-12-30`."""
    titulo = t.titulo.replace("[", "(").replace("]", ")")
    return " · ".join(x for x in (f"- [{titulo}]({enlace})", t.dueno, f"vence {t.vence}" if t.vence else "") if x)


def seccion(lineas: list[str]) -> tuple[int, int] | None:
    """(la primera línea después del título, la que sigue a la última) de `## Pendientes`; None si no está. Un título dentro
    de un bloque de código no es un título."""
    ini, nivel, codigo = None, 0, False
    for i, l in enumerate(lineas):
        if l.lstrip().startswith(("```", "~~~")):
            codigo = not codigo
        if codigo:
            continue
        if ini is None:
            if (m := _SECCION.match(l.rstrip("\r\n"))):
                ini, nivel = i + 1, len(m.group(1))
        elif (m := _TITULO.match(l)) and len(m.group(1)) <= nivel:
            return ini, i
    return None if ini is None else (ini, len(lineas))


def enlazadas(texto: str, nombre: str = "tareas") -> dict[str, int] | None:
    """Las tareas que enlaza el índice de un README: id → en qué línea (desde 1). None si no tiene la sección."""
    lineas = texto.splitlines()
    rango = seccion(lineas)
    if rango is None:
        return None
    patron, salida = _enlace_de(nombre), {}
    for i in range(*rango):
        for id in patron.findall(lineas[i]):
            salida.setdefault(id, i + 1)
    return salida


#: lo que va en la línea antes de una lista de casillas que no son tareas (una lista de verificación): la deja afuera
MARCA_NO_TAREAS = "<!-- no son tareas -->"
_NO_TAREAS = re.compile(r"\s*<!--\s*no son tareas\s*-->\s*", re.I)


def casillas_sueltas(documento: Path, nombre: str = "tareas") -> list[tuple[int, str]]:
    """Las casillas abiertas de un documento que no enlazan a una tarea que existe, en la carpeta `nombre` de al lado o de
    más arriba: [(en qué línea, desde 1, su texto)]. No cuentan las de un bloque de código ni las de una lista con
    `MARCA_NO_TAREAS` antes (entre las dos, solo líneas en blanco), que termina en la primera línea sin sangría que no es
    una viñeta."""
    try:
        lineas = documento.read_text(encoding="utf-8").split("\n")
    except (OSError, UnicodeDecodeError):
        return []
    enlace = re.compile(rf"\]\(((?:\./|(?:\.\./)+)?{re.escape(nombre)}/([^/()\s#]+)\.md)(?:#[^)]*)?\)")
    salida, codigo, fuera = [], False, ""
    for n, l in enumerate(lineas, 1):
        cerca = l.lstrip().startswith(("```", "~~~"))
        vineta = not codigo and not cerca and _VINETA.match(l)
        if fuera and not codigo and l.strip() and not vineta and (fuera == "espera" or not l[0].isspace()):
            fuera = ""
        if cerca:
            codigo = not codigo
        elif codigo:
            continue
        elif _NO_TAREAS.fullmatch(l):
            fuera = "espera"
        elif vineta:
            fuera = fuera and "lista"
            if fuera or (texto := vinetas._texto(l)) is None or not vinetas._abierta(l):
                continue
            if not any(tipo.FORMA_CON_PREFIJO.fullmatch(id) and (documento.parent / ruta).is_file()
                       for ruta, id in enlace.findall(l)):
                salida.append((n, texto))
    return salida


def cerrar_hueco(lineas: list[str], i: int) -> None:
    """Donde se sacó una línea que estaba sola entre dos en blanco, queda una."""
    if 0 < i < len(lineas) and not lineas[i].strip() and not lineas[i - 1].strip():
        del lineas[i]


def con_linea(texto: str, lugar: Lugar, id: str, antes: tipo.Tarea | None, ahora: tipo.Tarea | None) -> tuple[str, str]:
    """(el README con la línea de esa tarea como quedó, por qué no se pudo). Abierta, tiene su línea; cerrada o borrada
    (`ahora` None), no. Una que ya estaba se reescribe solo si es la que telar escribiría de cómo estaba `antes`. Una nueva
    entra en su lugar por id: antes de la primera línea del índice cuyo id es mayor, o después de la última si ninguno lo es.
    Los ids son al azar, así que dos que escriben a la vez casi nunca tocan la misma línea. Si el bloque no está ordenado,
    se inserta igual, sin reordenar lo que ya está."""
    lineas = vinetas._lineas(texto)
    rango = seccion(lineas)
    nombre, abierta = lugar.ruta.name, ahora is not None and not ahora.cerrada_ya
    if rango is None:
        return texto, (f"{lugar.leeme.name} no tiene la sección «Pendientes»: la tarea no quedó en su índice" if abierta else "")
    patron, fin = _enlace_de(nombre), "\r\n" if lineas and lineas[0].endswith("\r\n") else "\n"
    donde = next((i for i in range(*rango) if _VINETA.match(lineas[i]) and id in patron.findall(lineas[i])), None)
    enlace = f"{nombre}/{id}.md"
    if donde is None:
        if not abierta:
            return texto, ""
        del_indice = [(i, patron.findall(lineas[i])[0]) for i in range(*rango) if _VINETA.match(lineas[i]) and patron.search(lineas[i])]
        if (mayor := next((i for i, otro in del_indice if otro > id), None)) is not None:
            lineas.insert(mayor, linea(ahora, enlace) + fin)
            return "".join(lineas), ""
        # después de la última del índice; sin ninguna, bajo el título, con su línea en blanco
        ultima = del_indice[-1][0] if del_indice else None
        if ultima is None:
            ultima = rango[0] - 1
            if not lineas[ultima].endswith("\n"):
                lineas[ultima] += fin
            resto = lineas[rango[0]:]
            blanco = resto and not resto[0].strip()
            lineas[rango[0]:] = [fin, linea(ahora, enlace) + fin, *(resto if blanco or not resto else [fin, *resto])]
        else:
            if not lineas[ultima].endswith("\n"):
                lineas[ultima] += fin
            lineas.insert(ultima + 1, linea(ahora, enlace) + fin)
        return "".join(lineas), ""
    if not abierta:
        del lineas[donde]
        cerrar_hueco(lineas, donde)
    elif antes is not None and lineas[donde].rstrip() == linea(antes, enlace):
        lineas[donde] = linea(ahora, enlace) + lineas[donde][len(lineas[donde].rstrip("\r\n")):]
    return "".join(lineas), ""


@dataclass
class Regenerado:
    """Lo que hizo `regenerar` en un README: su texto nuevo y qué cambió."""

    texto: str
    tiene_bloque: bool = True
    agregadas: list[str] = field(default_factory=list)
    quitadas: list[str] = field(default_factory=list)
    reescritas: list[str] = field(default_factory=list)
    #: ids que el índice enlaza y no son de ninguna tarea: su línea se deja
    desconocidas: list[str] = field(default_factory=list)
    #: "" sin choques de git; "resueltos" si los había, solo dentro del bloque; "fuera" si alguno cae fuera (no se toca nada)
    choques: str = ""


def _forma_de_telar(nombre: str) -> re.Pattern:
    """Una línea como las que escribe telar (`linea`): el enlace, y a lo más el dueño y el vencimiento."""
    return re.compile(rf"^- \[[^\[\]]*\]\((?:\./)?{re.escape(nombre)}/([^/()\s#]+)\.md\)(?: · [^·]+?)?(?: · vence \d{{4}}-\d{{2}}-\d{{2}})?\s*$")


def _sin_choques(lineas: list[str]) -> tuple[list[str], str]:
    """(las líneas con cada choque de git cambiado por lo de los dos lados, sin la base: "resueltos"), si todos caen dentro
    de «Pendientes» sin tocar un título; (las mismas, "fuera") si alguno no; (las mismas, "") si no hay choques."""
    if not any(l.startswith("<<<<<<<") for l in lineas):
        return lineas, ""
    salida: list[str] = []
    en_seccion, nivel, codigo, i = False, 0, False, 0
    while i < len(lineas):
        l = lineas[i]
        if not l.startswith("<<<<<<<"):
            texto = l.rstrip("\r\n")
            if texto.lstrip().startswith(("```", "~~~")):
                codigo = not codigo
            elif not codigo:
                if (m := _SECCION.match(texto)):
                    en_seccion, nivel = True, len(m.group(1))
                elif en_seccion and (m := _TITULO.match(texto)) and len(m.group(1)) <= nivel:
                    en_seccion = False
            salida.append(l)
            i += 1
            continue
        lados, cual, i = ([], []), 0, i + 1
        while i < len(lineas) and not lineas[i].startswith(">>>>>>>"):
            if lineas[i].startswith("|||||||"):
                cual = None  # la base: no se usa
            elif lineas[i].startswith("======="):
                cual = 1
            elif cual is not None:
                lados[cual].append(lineas[i])
            i += 1
        dentro = [*lados[0], *lados[1]]
        if i >= len(lineas) or not en_seccion or codigo or any(_TITULO.match(x) or x.lstrip().startswith(("```", "~~~"))
                                                              for x in dentro):
            return lineas, "fuera"
        vistas: set[str] = set()
        for x in dentro:  # lo de los dos lados, sin repetir una línea ni dejar dos en blanco seguidas
            x = x if x.endswith("\n") else x + "\n"
            if (x.strip() and x in vistas) or (not x.strip() and (not salida or not salida[-1].strip())):
                continue
            vistas.add(x)
            salida.append(x)
        i += 1
    return salida, "resueltos"


def regenerar(texto: str, lugar: Lugar, tareas: dict[str, tipo.Tarea], sin_leer: set[str] = frozenset()) -> Regenerado:
    """El índice de un README puesto al día desde los archivos de sus tareas (`tareas`: todas, abiertas y cerradas, por id):
    una línea con la forma que escribe telar se reescribe desde su tarea; una escrita a mano que enlaza a una abierta se deja;
    la de una cerrada sale; la abierta que falta entra en su lugar por id (`con_linea`); la que enlaza a un id que no es de ninguna
    se deja (`desconocidas`), y también la de una tarea que no se pudo leer (`sin_leer`). Lo que no es una línea del índice no
    se toca. Un choque de git que cae solo dentro del bloque se resuelve con lo de los dos lados; uno que cae fuera deja el
    README como está. Sin el bloque, no lo crea."""
    lineas, choques = _sin_choques(vinetas._lineas(texto))
    if choques == "fuera":
        return Regenerado(texto=texto, choques="fuera")
    rango = seccion(lineas)
    if rango is None:
        return Regenerado(texto=texto, tiene_bloque=False, choques=choques)
    r = Regenerado(texto=texto, choques=choques)
    nombre = lugar.ruta.name
    patron, forma = _enlace_de(nombre), _forma_de_telar(nombre)
    vistas: set[str] = set()
    nuevas: list[str] = []
    saltar_blanco = False  # se sacó una línea que estaba entre dos en blanco: queda una
    for i in range(*rango):
        l = lineas[i]
        if saltar_blanco:
            saltar_blanco = False
            if not l.strip():
                continue
        ids = patron.findall(l) if _VINETA.match(l) else []
        if not ids:
            nuevas.append(l)
            continue
        id = ids[0]
        if id in vistas:
            continue  # la misma, de los dos lados de un choque
        vistas.add(id)
        t = tareas.get(id)
        if t is None:
            if id not in sin_leer:
                r.desconocidas.append(id)
            nuevas.append(l)
        elif t.cerrada_ya:
            r.quitadas.append(id)
            saltar_blanco = bool(nuevas) and not nuevas[-1].strip()
        elif forma.match(l.rstrip("\r\n")):
            nueva = linea(t, f"{nombre}/{id}.md") + l[len(l.rstrip("\r\n")):]
            if nueva != l:
                r.reescritas.append(id)
            nuevas.append(nueva)
        else:
            nuevas.append(l)
    resultado = "".join([*lineas[:rango[0]], *nuevas, *lineas[rango[1]:]])
    for t in sorted((t for t in tareas.values() if not t.cerrada_ya and t.id not in vistas), key=lambda t: t.id):
        resultado, _ = con_linea(resultado, lugar, t.id, None, t)
        r.agregadas.append(t.id)
    r.texto = resultado
    return r


def al_indice(lugar: Lugar, id: str, antes: tipo.Tarea | None, ahora: tipo.Tarea | None) -> tuple[bool, str]:
    """Pone al día la línea de una tarea en el README de su carpeta. (si lo escribió, por qué no quedó como debía)."""
    abierta = ahora is not None and not ahora.cerrada_ya
    try:
        with vinetas._ESCRIBIENDO:
            if not lugar.leeme.is_file():
                return False, f"{lugar.relativa or lugar.repo} no tiene README.md: la tarea no quedó en su índice" if abierta else ""
            documento = lugar.leeme.resolve()
            texto = vinetas._leer(documento)
            nuevo, aviso = con_linea(texto, lugar, id, antes, ahora)
            if nuevo != texto:
                vinetas._guardar(documento, nuevo)
            return nuevo != texto, aviso
    except (OSError, vinetas.ErrorDeVineta) as e:
        return False, f"no pude escribir el índice de {lugar.leeme}: {e}"


# ── de qué trata ──

_URL = re.compile(r"^[a-z][a-z0-9+.-]*://", re.I)
_CON_TIPO = re.compile(r"^[a-z][a-z0-9-]*:\S")


def es_ruta(referencia: str) -> bool:
    """Si una referencia de `sobre` es una ruta: ni una URL ni un identificador con tipo (`pipedrive:1234`)."""
    return bool(referencia) and not _URL.match(referencia) and not _CON_TIPO.match(referencia)


def primera_ruta(sobre: list[str]) -> str:
    return next((x for x in sobre if es_ruta(x)), "")


def ubicar(config, ruta: str) -> list[Path]:
    """Lo que nombra una ruta escrita por quien crea una tarea: absoluta, desde la raíz de telar o desde la de uno de sus
    repositorios. Todo lo que existe con ese nombre; si es más de uno, no se sabe cuál."""
    p = Path(ruta).expanduser()
    if p.is_absolute():
        return [p.resolve()] if p.exists() else []
    salida = []
    for r in mod_repos.repos(config):
        hallado = (r.ruta / p).resolve()
        if hallado.exists() and hallado not in salida:
            salida.append(hallado)
            if r.es_raiz:
                break  # desde la raíz de telar es como se escribe todo: si está, es esa
    return salida
