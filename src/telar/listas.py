"""Los tipos de la pantalla de proyectos (proyectos, negocios, iniciativas, o los que la persona quiera): cada uno con su
nombre, su ícono, su forma y sus carpetas. En la pantalla se llaman «tipos»; aquí, **listas**: `telar.tipos` son los tipos
de objeto, y un arquetipo es una forma de unidad del perfil (docs/configuracion.md, «[dashboard.listas]»).

    # <raiz>/.telar/dashboard.toml
    [dashboard.listas.negocios]
    nombre = "negocios"
    icono = "etiqueta"              # uno de los íconos de la página
    forma = "negocios"              # cómo se muestra: proyectos, negocios, iniciativas o productos
    carpetas = ["ventas/*/"]        # rutas de los arquetipos del perfil, relativas a la raíz

    from telar import listas
    listas.de_unidad(config, arquetipo, frontmatter)       # la clave de la suya, o "" si no se lista
    listas.para_la_configuracion(ctx)                      # lo que muestra ⚙ proyectos
    listas.asignar(ctx, "ventas/*/", "negocios")           # cada cambio: escribe ese archivo, y nada más
    listas.migrar(ctx, ver=True)                           # qué haría `telar listas migrar`

Es la vista de la persona, no un dato de cada repositorio: por eso vive en la raíz, para todas sus máquinas, en el mismo
archivo que las columnas (telar.columnas_raiz), y se escribe, se commitea y se sube como ellas. Una configuración de máquina
que declare `[dashboard.listas]` tapa a las de la raíz, enteras, solo ahí; sin `raiz`, viven en ella.

**Una carpeta es de un solo tipo**, o de ninguno: entonces sus unidades no salen en la pantalla de proyectos. Se nombra por
la ruta de su arquetipo, que es lo que la persona ve. **La excepción** la dice la unidad, en el frontmatter de su
documento: `lista: <clave o nombre>` la pone en otro tipo, y `lista: ninguna` la saca (telar.campos: se cambia desde la
página, como cualquier campo). La clave no es `tipo`, que en muchos repositorios ya dice otra cosa.

**Sin declarar ninguno** vale la forma de antes: los ajustes `proyectos`, `negocios` e `iniciativas` de cada modo, que la
página lee del modo puesto; y sin ellos, un solo tipo con todas las unidades. Los arquetipos que `.telar/productos.yaml`
declara como tipos de producto (telar.productos) no van en esos: van en un tipo más, «productos», que se muestra como los
productos. `derivadas` es eso mismo, escrito como listas: es de donde parte el primer cambio en ⚙ proyectos, para que al
tocar una cosa no se mueva otra.
"""

from __future__ import annotations

import re
import threading
import unicodedata
from collections import Counter
from dataclasses import dataclass, replace
from pathlib import Path

__all__ = ["FORMAS", "NINGUNA", "Lista", "leer", "juntar", "de_unidad", "es_iniciativa", "de_producto", "derivadas", "actuales",
           "para_la_pagina", "para_la_configuracion", "con_listas", "crear", "cambiar", "asignar", "borrar", "en_modos",
           "migrar"]

#: cómo se muestra una lista: por estado y plazo, por etapa, por programa, o lo que se vende (por tipo de producto); y el
#: ícono de cada una si no se elige otro
FORMAS = {"proyectos": "tabla", "negocios": "etiqueta", "iniciativas": "casa", "productos": "paquete"}
#: lo que escribe en su documento una unidad que no va en ninguna
NINGUNA = "ninguna"
#: las claves que no puede tener una lista: la de arriba, y la de la tabla extendida (una vista de la misma barra)
RESERVADAS = (NINGUNA, "tabla")
#: los ajustes de un modo que lo decían antes
DE_ANTES = ("proyectos", "negocios", "iniciativas")

_CLAVE = re.compile(r"[a-z0-9][a-z0-9-]*")
_ICONO = re.compile(r"[A-Za-z][A-Za-z_]*")
_candado = threading.RLock()


@dataclass(frozen=True, slots=True)
class Lista:
    clave: str
    nombre: str
    icono: str = "tabla"
    forma: str = "proyectos"
    #: las rutas de sus arquetipos, relativas a la raíz (`equipo/ventas/*/`)
    carpetas: tuple[str, ...] = ()

    def json(self) -> dict:
        return {"clave": self.clave, "nombre": self.nombre, "icono": self.icono, "forma": self.forma}


# ── leerlas ───────────────────────────────────────────────────────────────────────────────────────────────────────


def _comparable(texto: str) -> str:
    return " ".join(str(texto or "").casefold().split())


def leer(cuerpo, contexto: str = "dashboard.listas") -> tuple[Lista, ...]:
    """`[dashboard.listas]`, en el orden en que están escritas, que es el de sus pestañas. ErrorDeConfig si algo no sirve:
    una forma que no hay, dos con el mismo nombre, o una carpeta en dos."""
    from telar.config import ErrorDeConfig, _tabla

    salida: list[Lista] = []
    de_quien: dict[str, str] = {}
    for clave, v in _tabla(cuerpo, contexto).items():
        c = f"{contexto}.{clave}"
        v = _tabla(v, c)
        sobra = sorted(set(v) - {"nombre", "icono", "forma", "carpetas"})
        if sobra:
            raise ErrorDeConfig(f"{c}.{sobra[0]}: no existe")
        if not _CLAVE.fullmatch(clave) or clave in RESERVADAS:
            raise ErrorDeConfig(f"{c}: la clave va en minúsculas, números y guiones, y no es {' ni '.join(RESERVADAS)}")
        nombre, forma = v.get("nombre", clave), v.get("forma", "proyectos")
        if not isinstance(nombre, str) or not nombre.strip() or len(nombre) > 40 or _comparable(nombre) == NINGUNA:
            raise ErrorDeConfig(f"{c}.nombre: un texto de hasta 40 letras, y no «{NINGUNA}»; llegó {nombre!r}")
        if forma not in FORMAS:
            raise ErrorDeConfig(f"{c}.forma: {', '.join(FORMAS)}; llegó {forma!r}")
        icono = v.get("icono", FORMAS[forma])
        if not isinstance(icono, str) or not _ICONO.fullmatch(icono):
            raise ErrorDeConfig(f"{c}.icono: el nombre de un ícono de la página; llegó {icono!r}")
        carpetas = v.get("carpetas", [])
        if not isinstance(carpetas, list) or not all(isinstance(x, str) and x.strip() for x in carpetas):
            raise ErrorDeConfig(f"{c}.carpetas: una lista de rutas; llegó {carpetas!r}")
        otra = next((x for x in salida if _comparable(nombre) in (_comparable(x.nombre), x.clave)
                     or clave == _comparable(x.nombre)), None)
        if otra is not None:
            raise ErrorDeConfig(f"{c}: ya hay un tipo que se llama «{otra.nombre}»")
        carpetas = tuple(dict.fromkeys(x.strip() for x in carpetas))
        for x in carpetas:
            if x in de_quien:
                raise ErrorDeConfig(f"{c}.carpetas: «{x}» ya es de «{de_quien[x]}», y una carpeta es de un solo tipo")
            de_quien[x] = clave
        salida.append(Lista(clave, nombre.strip(), icono, forma, carpetas))
    return tuple(salida)


def juntar(de_raiz: tuple[Lista, ...], de_aqui: tuple[Lista, ...]) -> tuple[tuple[Lista, ...], str]:
    """Las que rigen y de dónde salen ("raiz", "maquina", o "" sin ninguna): las de la máquina, si declara, enteras."""
    return (de_aqui, "maquina") if de_aqui else (de_raiz, "raiz" if de_raiz else "")


def _de_texto(listas, escrito: str) -> Lista | None:
    """La lista que nombra un texto: por su clave o por su nombre."""
    n = _comparable(escrito)
    return next((x for x in listas if n and n in (x.clave, _comparable(x.nombre))), None)


def de_carpeta(listas, ruta: str) -> Lista | None:
    return next((x for x in listas if ruta in x.carpetas), None)


def de_unidad(config, arquetipo, frontmatter: dict) -> str:
    """La clave de la lista de una unidad: la que dice su documento (`lista:`) o, si no dice una que exista, la de su
    carpeta. "" si no se lista, o si no hay listas declaradas."""
    return de_tipos(config.dashboard_listas, arquetipo, frontmatter)


def de_tipos(listas, arquetipo, frontmatter: dict) -> str:
    """`de_unidad`, entre esas listas (las declaradas, o `actuales`)."""
    if arquetipo.fuera_de_listas:
        return ""
    escrito = str(frontmatter.get("lista") or "")
    if _comparable(escrito) == NINGUNA:
        return ""
    cual = _de_texto(listas, escrito) or de_carpeta(listas, arquetipo.ruta)
    return cual.clave if cual else ""


def de_la_fila(config, arquetipo, frontmatter: dict) -> dict:
    """Lo que dice de su tipo una unidad en `telar proyectos --json`: `lista` y, si es la excepción al de su carpeta,
    `lista_carpeta`. {} sin listas declaradas."""
    if not config.dashboard_listas:
        return {}
    suya, carpeta = de_unidad(config, arquetipo, frontmatter), de_unidad(config, arquetipo, {})
    return {"lista": suya, **({"lista_carpeta": carpeta} if suya != carpeta else {})}


def es_iniciativa(config, arquetipo, frontmatter: dict | None = None) -> bool:
    """Si las unidades de un arquetipo (o una, con su `frontmatter`) se muestran como iniciativas. Sin listas declaradas, lo
    que digan los modos."""
    from telar import iniciativas

    if not config.dashboard_listas:
        return arquetipo.nombre.lower() in iniciativas.arquetipos(config)
    clave = de_unidad(config, arquetipo, frontmatter or {})
    return any(x.clave == clave and x.forma == "iniciativas" for x in config.dashboard_listas)


def para_la_pagina(config) -> list[dict]:
    """Las declaradas, para `telar proyectos --json`; vacía, la página las arma con el modo puesto."""
    return [x.json() for x in config.dashboard_listas]


# ── la forma de antes: los ajustes de los modos ───────────────────────────────────────────────────────────────────


def _nombres(valores: dict, clave: str) -> set[str]:
    return {x.strip().lower() for x in str(valores.get(clave, "") or "").split(",") if x.strip()}


def de_producto(ctx) -> frozenset[str]:
    """Las rutas de los arquetipos que `.telar/productos.yaml` declara como tipos de producto (telar.productos), en la
    raíz y en cada repositorio de `[repos]`: sin listas declaradas, van en «productos» y en ningún otro."""
    from telar import productos

    return frozenset(productos.tipos_por_carpeta(ctx))


def de_modo(valores: dict, nombre: str, ruta: str = "", productos: frozenset[str] = frozenset()) -> str:
    """Dónde pone un modo (sus valores ya resueltos) a un arquetipo: uno de DE_ANTES, «productos» si es de un tipo de
    producto (`de_producto`), o "" si no lo lista."""
    if ruta and ruta in productos:
        return "productos"
    a = nombre.lower()
    for clave in ("iniciativas", "negocios"):
        if a in _nombres(valores, clave):
            return clave
    tipos = _nombres(valores, "proyectos")
    return "proyectos" if (a in tipos if tipos else True) else ""


def _el_que_manda(config) -> dict:
    """El modo del que se parte: el primero o, si no dice ninguno de los ajustes de antes, el primero que diga alguno."""
    from telar import modos

    todos = modos.todos(config)
    return next((m for m in todos if any(_nombres(m["valores"], k) for k in DE_ANTES)), todos[0])


def _asignables(perfil) -> list:
    """Los arquetipos que pueden ir en un tipo, uno por ruta: los de programas no (juntan proyectos)."""
    vistos: dict[str, object] = {}
    for a in perfil.arquetipos:
        if not a.fuera_de_listas:
            vistos.setdefault(a.ruta, a)
    return list(vistos.values())


def derivadas(ctx) -> tuple[Lista, ...]:
    """Lo que dicen los modos, como listas; sin nada dicho, una sola con todo. Los tipos de producto, en una más,
    «productos», y en ninguna de las otras."""
    valores, productos = _el_que_manda(ctx.config)["valores"], de_producto(ctx)
    claves = (*DE_ANTES, "productos")
    carpetas = {k: tuple(a.ruta for a in _asignables(ctx.perfil) if de_modo(valores, a.nombre, a.ruta, productos) == k)
                for k in claves}
    return tuple(Lista(k, k, FORMAS[k], k, carpetas[k]) for k in claves if k == "proyectos" or carpetas[k])


def actuales(ctx) -> tuple[Lista, ...]:
    return ctx.config.dashboard_listas or derivadas(ctx)


def para_la_configuracion(ctx) -> dict:
    """Lo que muestra ⚙ proyectos (`GET /listas`): `listas`, cada una con sus carpetas y cuántas unidades le
    quedan, contando las excepciones; `declaradas` (False: son las de los
    modos, y el primer cambio las escribe); `carpetas`, las que hay, en el orden del perfil: su ruta, su repositorio, qué es,
    cuántas unidades tiene, en qué lista va y cuántas de sus unidades dicen otra en su documento (`excepciones`);
    `perdidas`, las que una lista nombra y ya no están en ningún perfil; y `archivo`, dónde se escriben."""
    from telar import lectura
    from telar.ordenes.proyectos import frontmatter_de

    listas = actuales(ctx)
    raiz = Path(ctx.config.raiz)
    cuantas, excepciones, de_cada = Counter(), Counter(), Counter()
    for arquetipo, documento in lectura.indice(ctx.perfil, raiz).values():
        fm = frontmatter_de(documento)
        suya = de_tipos(listas, arquetipo, fm)
        de_cada[suya] += 1
        cuantas[arquetipo.ruta] += 1
        excepciones[arquetipo.ruta] += suya != de_tipos(listas, arquetipo, {})
    hay = _asignables(ctx.perfil)
    carpetas = []
    for a in hay:
        suya = de_carpeta(listas, a.ruta)
        carpetas.append({"ruta": a.ruta, "repo": a.repo, "nombre": a.nombre, "descripcion": a.descripcion,
                         "unidades": cuantas[a.ruta], "excepciones": excepciones[a.ruta],
                         "lista": suya.clave if suya else ""})
    rutas = {a.ruta for a in hay}
    destino = _destino(ctx.config)
    return {"listas": [{**x.json(), "carpetas": list(x.carpetas), "unidades": de_cada[x.clave]} for x in listas], "formas": list(FORMAS),
            "declaradas": bool(ctx.config.dashboard_listas), "carpetas": carpetas,
            "perdidas": [{"ruta": r, "lista": x.clave} for x in listas for r in x.carpetas if r not in rutas],
            "archivo": str(destino), "vive": "raiz" if destino == ctx.config.columnas_archivo else "maquina"}


# ── escribirlas ───────────────────────────────────────────────────────────────────────────────────────────────────

def _clave_suya(camino: tuple[str, ...]) -> str:
    """La clave de la lista que declara esa tabla, o "" si es de otra cosa."""
    return camino[2] if len(camino) == 3 and camino[:2] == ("dashboard", "listas") else ""


def con_listas(texto: str, listas: tuple[Lista, ...]) -> str:
    """El texto de un archivo con esas listas, en ese orden, en el lugar donde estaban (al final, si no había). De las que
    siguen solo cambian las líneas que cambiaron; lo demás del archivo, y sus comentarios, quedan igual. Pura."""
    from telar import tablas_toml

    partes = [(_clave_suya(camino), lineas) for camino, lineas in tablas_toml.partes(texto)]
    habia = {clave: lineas for clave, lineas in partes if clave}
    bloques = []
    for x in listas:
        lineas = habia.get(x.clave) or [f"[dashboard.listas.{x.clave}]"]
        for k in ("nombre", "icono", "forma", "carpetas"):
            lineas = tablas_toml.con_clave(lineas, k, getattr(x, k))
        bloques.append("\n".join(lineas).strip("\n"))
    donde = next((n for n, (clave, _) in enumerate(partes) if clave), len(partes))
    antes = "\n".join("\n".join(ls) for c, ls in partes[:donde] if not c).strip("\n")
    despues = "\n".join("\n".join(ls) for c, ls in partes[donde:] if not c).strip("\n")
    return "\n\n".join(x for x in (antes, *bloques, despues) if x) + "\n"


def _destino(config) -> Path:
    """Dónde se escriben: la raíz; la configuración de la máquina, si no hay raíz o si es ella la que las declara."""
    from telar import config as mod_config

    if config.columnas_archivo is not None and config.listas_donde != "maquina":
        return config.columnas_archivo
    return Path(config.origen).expanduser() if config.origen else mod_config.ruta_config()


def _escribir(ctx, listas: tuple[Lista, ...]) -> bool:
    """Deja esas listas en su archivo; True si cambió. ErrorDeConfig, sin escribir nada, si no sirven o si el archivo de la
    raíz no se lee."""
    import tomllib

    from telar import columnas_raiz, vinetas
    from telar import config as mod_config

    destino = _destino(ctx.config)
    en_raiz = destino == ctx.config.columnas_archivo
    if en_raiz and (error := columnas_raiz.leer_raiz(destino)[1]):
        raise mod_config.ErrorDeConfig(f"no escribí nada: {error}")
    texto = destino.read_text(encoding="utf-8") if destino.exists() else columnas_raiz.CABEZA if en_raiz else ""
    nuevo = con_listas(texto, listas)
    if nuevo == texto:
        return False
    try:
        quedo = leer(tomllib.loads(nuevo).get("dashboard", {}).get("listas", {}))
    except tomllib.TOMLDecodeError as e:
        raise mod_config.ErrorDeConfig(f"no escribí nada: {destino} no se podría leer ({e})") from e
    if quedo != listas:
        raise mod_config.ErrorDeConfig(f"no escribí nada: los tipos de {destino} están escritos de una forma que no sé "
                                       "cambiar; edítalos a mano")
    (columnas_raiz._revisar if en_raiz else mod_config.revisar_antes_de_escribir)(texto, nuevo, destino)
    destino.parent.mkdir(parents=True, exist_ok=True)
    if destino.exists():
        vinetas._guardar(destino.resolve(), nuevo)
    else:
        destino.write_text(nuevo, encoding="utf-8")
    return True


def _clave_de(nombre: str, hay) -> str:
    """La clave de un tipo nuevo, de su nombre: en minúsculas, sin tildes, con guiones; con número si ya está."""
    plano = "".join(c for c in unicodedata.normalize("NFD", nombre.casefold()) if not unicodedata.combining(c))
    base = re.sub(r"[^a-z0-9]+", "-", plano).strip("-") or "tipo"
    ocupadas = {*RESERVADAS, *(x.clave for x in hay)}
    return next(c for n in range(1, 1000) if (c := base if n == 1 else f"{base}-{n}") not in ocupadas)


def _la_de(listas, clave: str) -> Lista:
    x = next((x for x in listas if x.clave == clave), None)
    if x is None:
        raise KeyError(f"no hay un tipo «{clave}»")
    return x


def crear(ctx, nombre: str, *, forma: str = "proyectos", icono: str = "") -> str:
    """Un tipo nuevo, sin carpetas, al final. Devuelve su clave. ErrorDeConfig si el nombre no sirve o ya está."""
    with _candado:
        listas = actuales(ctx)
        clave = _clave_de(nombre, listas)
        _escribir(ctx, leer(_datos((*listas, Lista(clave, nombre.strip(), icono or FORMAS.get(forma, "tabla"), forma)))))
        return clave


def cambiar(ctx, clave: str, *, nombre: str | None = None, icono: str | None = None, forma: str | None = None,
            lugar: int | None = None) -> bool:
    """Cambia el nombre, el ícono, la forma o el lugar (0, el primero) de un tipo. Su clave queda: es la que escriben las
    unidades que lo dicen en su documento. KeyError si no está."""
    with _candado:
        listas = list(actuales(ctx))
        x = _la_de(listas, clave)
        i = listas.index(x)
        listas[i] = replace(x, **{k: v for k, v in (("nombre", nombre), ("icono", icono), ("forma", forma)) if v is not None})
        if lugar is not None:
            listas.insert(max(0, min(lugar, len(listas) - 1)), listas.pop(i))
        return _escribir(ctx, leer(_datos(tuple(listas))))


def asignar(ctx, ruta: str, clave: str) -> bool:
    """Pone una carpeta (la ruta de su arquetipo) en un tipo, y la saca del que la tenía; con `clave` "", en ninguno.
    KeyError si no hay esa carpeta en ningún perfil (salvo para sacarla) o ese tipo."""
    with _candado:
        listas = actuales(ctx)
        if clave:
            _la_de(listas, clave)
        if ruta not in {a.ruta for a in _asignables(ctx.perfil)} and (clave or de_carpeta(listas, ruta) is None):
            raise KeyError(f"ningún perfil declara la carpeta «{ruta}»")
        return _escribir(ctx, tuple(
            replace(x, carpetas=x.carpetas if ruta in x.carpetas else (*x.carpetas, ruta)) if x.clave == clave
            else replace(x, carpetas=tuple(r for r in x.carpetas if r != ruta)) for x in listas))


def borrar(ctx, clave: str) -> bool:
    """Quita un tipo: sus carpetas quedan sin ninguno. KeyError si no está; ErrorDeConfig si es el último."""
    from telar.config import ErrorDeConfig

    with _candado:
        listas = actuales(ctx)
        _la_de(listas, clave)
        if len(listas) == 1:
            raise ErrorDeConfig("es el único tipo que queda: la pantalla de proyectos necesita uno")
        return _escribir(ctx, tuple(x for x in listas if x.clave != clave))


def _datos(listas) -> dict:
    return {x.clave: {"nombre": x.nombre, "icono": x.icono, "forma": x.forma, "carpetas": list(x.carpetas)} for x in listas}


# ── pasar a esto lo que decían los modos ──────────────────────────────────────────────────────────────────────────


def en_modos(config) -> dict[str, list[str]]:
    """Los modos cuya tabla dice todavía alguno de los ajustes de antes: {modo: [ajustes]}. Si todos están vacíos no dicen
    nada, y no cuentan."""
    tablas = {m: p.get("valores") or {} for m, p in (getattr(config, "modos", {}) or {}).items()}
    if not any(_nombres(v, k) for v in tablas.values() for k in DE_ANTES):
        return {}
    return {m: claves for m, v in tablas.items() if (claves := [k for k in DE_ANTES if k in v])}


def migrar(ctx, *, ver: bool = False, ahora=None) -> dict:
    """Declara como listas lo que dice el modo que manda (`derivadas`; si ya hay declaradas, se quedan) y saca esos ajustes
    de los modos de esta máquina, con copia de la configuración al lado. Con `ver`, solo dice qué haría. Si algo falla a
    medias, todo vuelve a como estaba. No commitea (telar.columnas_raiz.subir)."""
    import datetime as dt
    import shutil

    from telar import config as mod_config
    from telar import modos

    config = ctx.config
    quedan = en_modos(config)
    manda = _el_que_manda(config)
    ya = bool(config.dashboard_listas)
    listas = actuales(ctx)
    avisos, productos = [], de_producto(ctx)
    for m in modos.todos(config) if quedan else ():
        distintas = [f"{a.nombre}, {suya or 'sin listar'}" for a in _asignables(ctx.perfil)
                     if (suya := de_modo(m["valores"], a.nombre, a.ruta, productos))
                     != ((x.clave if (x := de_carpeta(listas, a.ruta)) else ""))]
        if distintas:
            avisos.append(f"el modo «{m['clave']}» decía otra cosa: {'; '.join(distintas)}")
    destino = _destino(config)
    cfg = Path(config.origen).expanduser() if config.origen else mod_config.ruta_config()
    plan = {"modo": "" if ya else manda["clave"], "listas": [{**x.json(), "carpetas": list(x.carpetas)} for x in listas],
            "ya": ya, "sin_listar": [a.ruta for a in _asignables(ctx.perfil) if de_carpeta(listas, a.ruta) is None],
            "modos": quedan, "avisos": avisos, "archivo": str(destino), "configuracion": str(cfg), "respaldo": "",
            "escrito": False}
    if ver or (ya and not quedan):
        return plan
    with _candado:
        antes = destino.read_text(encoding="utf-8") if destino.exists() else None
        respaldo = None
        try:
            if quedan:
                fecha = (ahora or dt.datetime.now()).strftime("%Y%m%d-%H%M%S")
                respaldo = cfg.with_name(f"{cfg.name}.antes-de-tipos-{fecha}")
                shutil.copy2(cfg, respaldo)
            if not ya:
                _escribir(ctx, listas)
            for m, claves in quedan.items():
                for k in claves:
                    # la tabla queda aunque se vacíe: su lugar en el archivo es el del modo en la lista
                    mod_config.escribir_clave(f"modos.{m}", k, None, cfg)
        except Exception:
            if antes is None:
                destino.unlink(missing_ok=True)
            elif destino != cfg:
                destino.write_text(antes, encoding="utf-8")
            if respaldo is not None and respaldo.exists():
                shutil.copy2(respaldo, cfg)
            raise
    plan["respaldo"], plan["escrito"] = str(respaldo or ""), True
    return plan
