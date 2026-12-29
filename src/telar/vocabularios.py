"""Las listas de valores que un repositorio guarda en un YAML suyo, para que sus scripts las validen sin telar, y que un
perfil nombra en vez de repetirlas (docs/perfil.md, «Los valores de un archivo del repositorio»):

    estado: { tipo: lista, valores: { de: docs/vocabularios.yaml, lista: estados } }      # en un campo
    areas: { de: docs/vocabularios.yaml, lista: areas }                                   # arriba, en el perfil
    estado: { tipo: lista, valores: { de: docs/vocabularios.yaml, lista: estados, excepto: [Perdido] } }   # casi todos

**El archivo.** Cada lista es una clave de primer nivel. Cada elemento es un texto, o un mapa con `valor` y, si hace falta,
`nombre`, `clase`, `sinonimos` (otras formas de escribirlo, que se suman a las del perfil) y `fijo`; lo demás que diga
(`descripcion`…) es de sus scripts: telar no lo lee, y al escribir no lo toca.

**Uno fijo** (`fijo: true`, o el porqué: `fijo: "lo usan los scripts de índices por su nombre"`) es uno que el código del
repositorio usa por su nombre: desde telar no se quita ni se renombra (telar.perfil_campos). A mano, sí.

**Una parte de la lista** se dice por lo que queda afuera (`excepto`) y no por lo que va: así el perfil no repite la lista,
y un valor nuevo del archivo se ofrece sin tocarlo.

**Si no se lee** (no está el archivo o la lista, o un elemento no calza), no se inventa nada: la `Fuente` dice por qué
(`error`), el campo no ofrece valores ni se cambia, y el perfil sirve igual para todo lo demás. Una declaración mal escrita
(una ruta que sale del repositorio, una clave de más) sí es un error del perfil.

Cambiar una de estas listas desde telar: telar.perfil_campos.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from telar.campos import ErrorDeCampos, Opcion, _norma, _opciones, _texto

__all__ = ["Fuente", "Lector", "fijos", "leer"]


@dataclass(frozen=True, slots=True)
class Fuente:
    """De dónde salen unos valores: el archivo (`de`, desde su repositorio; `archivo`, entero) y su lista."""

    de: str
    lista: str
    archivo: Path
    #: los valores de esa lista que este campo deja afuera
    excepto: tuple[str, ...] = ()
    #: (lo escrito, el valor al que vale), los que dice el archivo; los del perfil van en el campo
    sinonimos: tuple[tuple[str, str], ...] = ()
    #: los de `excepto` que no están en la lista: no dejan afuera a nadie (`telar doctor` los nombra)
    sobran: tuple[str, ...] = ()
    #: (el valor, por qué; "" si no lo dice), los que no se quitan ni se renombran desde telar
    fijos: tuple[tuple[str, str], ...] = ()
    #: por qué no se leen, con la ruta; "" si se leen
    error: str = ""

    @property
    def misma(self) -> tuple[Path, str]:
        """Lo que la identifica: dos campos que la nombran comparten sus valores."""
        return self.archivo, self.lista


def leer(texto: str, lista: str, excepto: tuple[str, ...] = ()) -> tuple[tuple[Opcion, ...], tuple[tuple[str, str], ...]]:
    """(los valores, sus sinónimos) de una lista de ese YAML, sin los de `excepto`. ErrorDeCampos si no está o algo no calza."""
    return _sin(*_de(_yaml(texto), lista), lista, excepto)


def fijos(texto: str, lista: str) -> dict[str, str]:
    """Los valores fijos de una lista de ese YAML, estén o no en un `excepto`: {valor: por qué ("" si no lo dice)}."""
    datos = _yaml(texto)
    return dict(_fijos(_de(datos, lista)[0], datos[lista], lista))


def _yaml(texto: str):
    import yaml

    try:
        return yaml.safe_load(texto)
    except yaml.YAMLError as e:
        raise ErrorDeCampos(f"YAML mal formado: {' '.join(str(e).split())}") from e


def _fijos(todas, elementos: list, lista: str) -> tuple[tuple[str, str], ...]:
    salida = []
    for i, (o, x) in enumerate(zip(todas, elementos)):
        f = x.get("fijo") if isinstance(x, dict) else None
        if f is not None and not isinstance(f, (bool, str)):
            raise ErrorDeCampos(f"{lista}[{i}].fijo: true, o por qué (un texto)")
        if f:
            salida.append((o.valor, "" if f is True else _texto(f, "")))
    return tuple(salida)


def _de(datos, lista: str) -> tuple[tuple[Opcion, ...], tuple[tuple[str, str], ...]]:
    if not isinstance(datos, dict):
        raise ErrorDeCampos("se esperaba un mapa (cada lista, una clave) arriba de todo")
    if lista not in datos:
        raise ErrorDeCampos(f"no tiene una lista «{lista}»" + (f" (tiene {', '.join(map(str, datos))})" if datos else ""))
    if not isinstance(datos[lista], list):
        raise ErrorDeCampos(f"«{lista}» no es una lista")
    if not datos[lista]:
        raise ErrorDeCampos(f"«{lista}» está vacía")
    todas = _opciones(datos[lista], lista, ajenas=True)
    de_quien: dict[str, str] = {}
    pares = []
    for i, (o, x) in enumerate(zip(todas, datos[lista])):
        suyos = x.get("sinonimos") if isinstance(x, dict) else None
        if suyos is None:
            continue
        if not isinstance(suyos, list):
            raise ErrorDeCampos(f"{lista}[{i}].sinonimos: se esperaba una lista")
        for s in suyos:
            s = _texto(s, f"{lista}[{i}].sinonimos")
            if s and de_quien.setdefault(_norma(s), o.valor) != o.valor:
                raise ErrorDeCampos(f"{lista}: «{s}» es sinónimo de «{de_quien[_norma(s)]}» y de «{o.valor}»")
            if s:
                pares.append((s, o.valor))
    return todas, tuple(pares)


def _sin(todas, pares, lista: str, excepto) -> tuple[tuple[Opcion, ...], tuple[tuple[str, str], ...]]:
    fuera = {_norma(x) for x in excepto}
    quedan = tuple(o for o in todas if _norma(o.valor) not in fuera)
    if not quedan:
        raise ErrorDeCampos(f"`excepto` no deja ningún valor de «{lista}»")
    return quedan, tuple((s, v) for s, v in pares if _norma(v) not in fuera)


class Lector:
    """Lee las listas que nombra un perfil, en la carpeta de su repositorio. Un archivo se lee una vez por lector: se hace uno
    cada vez que se lee el perfil, así que nunca queda atrás."""

    def __init__(self, carpeta: Path) -> None:
        self.carpeta = Path(carpeta).expanduser().resolve()
        self._leidos: dict[Path, object] = {}

    def leer(self, declarada, contexto: str) -> tuple[Fuente, tuple[Opcion, ...]]:
        """(de dónde salen, los valores; () si no se leen, con el porqué en la fuente). ErrorDeCampos si la declaración no es
        `{ de: <ruta>, lista: <clave> }`, con `excepto: [<valores>]` si va."""
        if not isinstance(declarada, dict) or set(declarada) - {"excepto"} != {"de", "lista"} \
                or not all(isinstance(declarada[k], str) and declarada[k].strip() for k in ("de", "lista")):
            raise ErrorDeCampos(f"{contexto}: para tomarlos de un archivo del repositorio, `{{ de: ruta/archivo.yaml, lista: clave }}` "
                                "(y `excepto: [valores]`, si no van todos)")
        excepto = declarada.get("excepto") or []
        if not isinstance(excepto, list):
            raise ErrorDeCampos(f"{contexto}.excepto: los valores que no van, una lista")
        excepto = tuple(_texto(x, f"{contexto}.excepto") for x in excepto)
        de, lista = declarada["de"].strip(), declarada["lista"].strip()
        if Path(de).is_absolute() or ".." in Path(de).parts:
            raise ErrorDeCampos(f"{contexto}.de: debe ser relativa al repositorio del perfil y no salir de él")
        archivo = (self.carpeta / de).resolve()
        try:
            if not archivo.is_relative_to(self.carpeta):
                raise ErrorDeCampos("es un enlace que sale del repositorio")
            datos = self._datos(archivo)
            todas, pares = _de(datos, lista)
            valores, sinonimos = _sin(todas, pares, lista, excepto)
            hay = {_norma(o.valor) for o in todas}
            sobran = tuple(x for x in excepto if _norma(x) not in hay)
            return Fuente(de, lista, archivo, excepto, sinonimos, sobran, _fijos(todas, datos[lista], lista)), valores
        except ErrorDeCampos as e:
            return Fuente(de, lista, archivo, excepto, error=f"{de}: {e}"), ()

    def _datos(self, archivo: Path):
        import yaml

        if archivo not in self._leidos:
            from telar.perfil import anotar

            anotar(archivo)
            try:
                self._leidos[archivo] = yaml.safe_load(archivo.read_text(encoding="utf-8"))
            except FileNotFoundError:
                self._leidos[archivo] = ErrorDeCampos("no está ese archivo")
            except (OSError, UnicodeDecodeError) as e:
                self._leidos[archivo] = ErrorDeCampos(f"no se pudo leer: {e}")
            except yaml.YAMLError as e:
                self._leidos[archivo] = ErrorDeCampos(f"YAML mal formado: {' '.join(str(e).split())}")
        leido = self._leidos[archivo]
        if isinstance(leido, ErrorDeCampos):
            raise ErrorDeCampos(str(leido))
        return leido
