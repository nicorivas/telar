"""Las columnas elegidas de cada lista de proyectos, por qué campo se agrupa y sus filtros, en la raíz, para todas las máquinas
(`<raiz>/.telar/dashboard.toml`, docs/configuracion.md, «[dashboard.columnas]», «[dashboard.agrupar]» y «[dashboard.filtros]»). En el mismo archivo
van los tipos de esa pantalla (`[dashboard.listas]`, telar.listas), que se commitean y se suben con esto.

    # <raiz>/.telar/dashboard.toml
    [dashboard.columnas]
    proyectos = ["campo:codigo", "nombre", "plazo"]
    [dashboard.columnas.tipos.experimentos]         # un tipo con las suyas: no usa las de su forma
    lista = ["campo:estado", "campo:repositorio"]
    [dashboard.agrupar]
    proyectos = "campo:area"
    [dashboard.filtros]
    proyectos = ["mundo", "campo:area", "cerrados"]

    from telar import columnas_raiz
    columnas_raiz.cambiar(config, "proyectos", ["plazo", "area"])   # a la raíz; None, las de fábrica
    columnas_raiz.cambiar(config, "tipos.experimentos.lista", ["campo:estado"])   # las de un tipo; None, las de su forma
    columnas_raiz.cambiar(config, "proyectos", "campo:area", "agrupar")
    columnas_raiz.cambiar(config, "proyectos", ["mundo"], "filtros")
    columnas_raiz.subir_luego(config)                               # su commit, y que suba

La página la sirve una máquina o la otra (el laptop, el servidor en el teléfono), y quien mira es la misma persona: lo que
eligió tiene que verse en las dos. Por eso la elección va en la raíz, con la misma forma que en la configuración y nada
más, y se lee con ella: de fábrica < la raíz < la configuración de la máquina, que pisa lista por lista, solo ahí
(`juntar`). Al elegir, la lista pasa a la raíz y sale de la configuración de la máquina, si estaba: si no, la taparía.
Lo escrito se commitea solo, ese archivo y nada más, con las listas que cambiaron en el mensaje, y se sube (telar.temas,
`subir_luego`). Sin `raiz` no hay raíz: todo queda en la máquina, como antes. Un archivo de la raíz que no se lee (un choque de
git a medio resolver) no se aplica ni se escribe encima, y doctor lo dice.
"""

from __future__ import annotations

from pathlib import Path

__all__ = ["ARCHIVO", "NOMBRES", "nombre_de", "archivo_de", "leer_raiz", "juntar", "cambiar", "mensaje_de", "subir", "subir_luego"]

#: las columnas en la raíz, relativo a ella: vale en todas las máquinas que comparten esa raíz por git
ARCHIVO = Path(".telar") / "dashboard.toml"
#: la cabeza de ese archivo, cuando la página lo crea
CABEZA = """# La pantalla de proyectos de telar, en todas las máquinas de esta raíz: sus tipos, y las columnas de cada lista, por
# qué campo se agrupa y sus filtros (⚙ proyectos). Lo escribe la página, que lo commitea y lo sube solo
# (docs/configuracion.md, «[dashboard.listas]»). Lo que diga la configuración de una máquina pisa a esto, solo ahí.
"""
#: las tablas del archivo (`[dashboard.<tabla>]`), con las mismas listas
TABLAS = ("columnas", "agrupar", "filtros")
#: cómo se nombra cada lista en el commit
NOMBRES = {"proyectos": "la lista de proyectos", "proyectos_tabla": "la tabla de proyectos", "comercial": "los negocios",
           "interno": "las iniciativas", "productos": "la lista de productos", "productos_tabla": "la tabla de productos"}


def archivo_de(datos: dict, origen=None) -> Path | None:
    """`<raiz>/.telar/dashboard.toml` según esa configuración ya parseada; None sin raíz (telar.temas.archivo_de)."""
    from telar import temas

    return temas.archivo_de(datos, origen, nombre=ARCHIVO)


def nombre_de(lista: str) -> str:
    """Cómo se nombra una lista en el commit y en doctor: «la tabla de proyectos», «la lista de experimentos»."""
    from telar.config import lista_de_tipo

    t = lista_de_tipo(lista)
    return NOMBRES.get(lista, lista) if t is None else f"la {t[1]} de {t[0]}"


def _seccion_y_clave(tabla: str, lista: str) -> tuple[str, str]:
    """Dónde va lo elegido de una lista en el TOML: (la tabla, la clave). Las de un tipo, en su subtabla
    (`[dashboard.columnas.tipos.<clave>]`, `lista` o `tabla`)."""
    from telar.config import TIPOS_COLUMNAS, lista_de_tipo

    t = lista_de_tipo(lista) if tabla == "columnas" else None
    return (f"dashboard.{tabla}", lista) if t is None else (f"dashboard.{tabla}.{TIPOS_COLUMNAS}.{t[0]}", t[1])


def _sin_tabla_vacia(archivo: Path, seccion: str) -> None:
    """Saca la cabecera de una subtabla que quedó sin nada (la de un tipo que volvió a las de su forma): que no queden
    `[dashboard.columnas.tipos.x]` vacías."""
    if not archivo.exists():
        return
    renglones = archivo.read_text(encoding="utf-8").splitlines()
    try:
        i = next(n for n, r in enumerate(renglones) if r.strip() == f"[{seccion}]")
    except StopIteration:
        return
    fin = next((n for n in range(i + 1, len(renglones)) if renglones[n].strip().startswith("[")), len(renglones))
    if any(r.strip() and not r.lstrip().startswith("#") for r in renglones[i + 1:fin]):
        return
    del renglones[i:fin]
    while i > 0 and i <= len(renglones) and not renglones[i - 1].strip() and (i == len(renglones) or not renglones[i].strip()):
        del renglones[i - 1]
        i -= 1
    archivo.write_text("\n".join(renglones).rstrip("\n") + "\n", encoding="utf-8")


def _tabla_de(tabla: str, cuerpo) -> dict:
    """Una de las tablas, revisada: lista → sus columnas, por qué campo se agrupa, o sus filtros."""
    from telar import config as mod_config

    leer = {"columnas": mod_config._columnas_dashboard, "agrupar": mod_config._agrupar_dashboard, "filtros": mod_config._filtros_dashboard}
    return leer[tabla](cuerpo)


def _validar(datos: dict) -> dict[str, dict]:
    """El TOML de la raíz ya parseado → tabla → lista → lo elegido. ErrorDeConfig si trae otra cosa o algo no sirve."""
    from telar import listas
    from telar.config import ErrorDeConfig

    sobra = sorted(set(datos) - {"dashboard"})
    tabla = datos.get("dashboard", {})
    if not sobra and isinstance(tabla, dict):
        sobra = [f"dashboard.{k}" for k in sorted(set(tabla) - {*TABLAS, "listas"})]
    if sobra or not isinstance(tabla, dict):
        raise ErrorDeConfig("solo lleva [dashboard.columnas], [dashboard.agrupar], [dashboard.filtros] y [dashboard.listas]; "
                            f"sobra «{sobra[0] if sobra else 'dashboard'}»")
    listas.leer(tabla.get("listas", {}))
    return {k: _tabla_de(k, tabla.get(k, {})) for k in TABLAS}


def listas_de_la_raiz(archivo: Path | None) -> tuple:
    """Los tipos que declara el archivo de la raíz (telar.listas); ninguno si no está o no se lee (`leer_raiz` dice por qué)."""
    import tomllib

    from telar import listas

    if archivo is None or not archivo.exists() or leer_raiz(archivo)[1]:
        return ()
    return listas.leer(tomllib.loads(archivo.read_text(encoding="utf-8")).get("dashboard", {}).get("listas", {}))


def leer_raiz(archivo: Path | None, tabla: str = "columnas") -> tuple[dict, str]:
    """Lo elegido de la raíz en una de las tablas y ""; o {} y por qué no se pudo leer: telar sigue sin eso, y doctor lo
    dice."""
    import tomllib

    from telar.config import ErrorDeConfig

    if archivo is None or not archivo.exists():
        return {}, ""
    try:
        return _validar(tomllib.loads(archivo.read_text(encoding="utf-8")))[tabla], ""
    except (OSError, UnicodeDecodeError, tomllib.TOMLDecodeError) as e:
        return {}, f"{archivo}: no se lee ({e})"
    except ErrorDeConfig as e:
        return {}, f"{archivo}: {e}"


def juntar(de_raiz: dict, de_aqui: dict) -> tuple[dict, dict[str, str]]:
    """Las de la raíz y, encima, las de la máquina, lista por lista; y de dónde sale cada una ("raiz" o "maquina")."""
    return {**de_raiz, **de_aqui}, {**{k: "raiz" for k in de_raiz}, **{k: "maquina" for k in de_aqui}}


def _revisar(antes: str, nuevo: str, destino: Path) -> None:
    """Que lo que se va a escribir en el archivo de la raíz se siga leyendo como tal."""
    import tomllib

    from telar.config import ErrorDeConfig

    try:
        _validar(tomllib.loads(nuevo))
    except (tomllib.TOMLDecodeError, ErrorDeConfig) as e:
        raise ErrorDeConfig(f"no escribí nada: {destino} no se podría leer ({e})") from e


def _de_la_maquina(origen, tabla: str = "columnas") -> dict:
    """Lo que dice la configuración de la máquina en esa tabla, sin lo de la raíz."""
    import tomllib

    from telar import config as mod_config

    destino = Path(origen).expanduser() if origen is not None else mod_config.ruta_config()
    if not destino.exists():
        return {}
    return _tabla_de(tabla, tomllib.loads(destino.read_text(encoding="utf-8")).get("dashboard", {}).get(tabla, {}))


def cambiar(config, lista: str, valor, tabla: str = "columnas") -> tuple[dict, Path]:
    """Lo elegido para una lista (sus columnas, por qué campo se agrupa o sus filtros: `tabla`), a la raíz, y fuera de la configuración
    de la máquina si estaba; None, fuera de las dos (lo de fábrica). Sin raíz, en la máquina. Devuelve lo elegido de todas
    las listas, como quedó, y en qué archivo se escribió. ErrorDeConfig si algo no sirve o el archivo de la raíz no se lee
    (no se escribe encima)."""
    from telar import config as mod_config

    seccion, clave = _seccion_y_clave(tabla, lista)
    origen = getattr(config, "origen", None)
    archivo_raiz = getattr(config, "columnas_archivo", None)
    if archivo_raiz is None:
        destino = mod_config.escribir_clave(seccion, clave, valor, origen)
        if valor is None and clave != lista:
            _sin_tabla_vacia(destino, seccion)
        return _de_la_maquina(destino, tabla), destino
    de_raiz, error = leer_raiz(archivo_raiz, tabla)
    if error:
        raise mod_config.ErrorDeConfig(f"no escribí nada: {error}")
    if valor is not None or lista in de_raiz:
        if not archivo_raiz.exists():
            # lo que no sirve se niega antes de crear el archivo
            _tabla_de(tabla, mod_config.anidar_columnas({lista: valor}) if tabla == "columnas" else {lista: valor})
            archivo_raiz.parent.mkdir(parents=True, exist_ok=True)
            archivo_raiz.write_text(CABEZA, encoding="utf-8")
        mod_config.escribir_clave(seccion, clave, valor, archivo_raiz, revisar=_revisar)
        if valor is None and clave != lista:
            _sin_tabla_vacia(archivo_raiz, seccion)
    if lista in _de_la_maquina(origen, tabla):
        mod_config.escribir_clave(seccion, clave, None, origen)
        if clave != lista:
            _sin_tabla_vacia(Path(origen).expanduser() if origen is not None else mod_config.ruta_config(), seccion)
    return juntar(leer_raiz(archivo_raiz, tabla)[0], _de_la_maquina(origen, tabla))[0], archivo_raiz


def mensaje_de(archivo_raiz: Path) -> str:
    """El mensaje del commit: qué cambió desde lo último commiteado, y en qué («proyectos: los tipos; columnas: la tabla de
    proyectos; agrupar: las iniciativas (puerto)»)."""
    import socket
    import subprocess
    import tomllib

    from telar import git, listas
    from telar.config import ErrorDeConfig

    antes: dict = {}
    tipos_antes: tuple = ()
    repo = git.repositorio(archivo_raiz)
    if repo is not None:
        rel = archivo_raiz.resolve().relative_to(Path(repo).resolve()).as_posix()
        r = subprocess.run(["git", "-C", str(repo), "show", f"HEAD:{rel}"], capture_output=True, text=True, timeout=10)
        if r.returncode == 0:
            try:
                datos = tomllib.loads(r.stdout)
                antes, tipos_antes = _validar(datos), listas.leer(datos.get("dashboard", {}).get("listas", {}))
            except (tomllib.TOMLDecodeError, ErrorDeConfig):  # lo commiteado no se leía: se nombran todas las que hay
                antes = {}
    partes = ["proyectos: los tipos"] if listas_de_la_raiz(archivo_raiz) != tipos_antes else []
    for tabla in TABLAS:
        ahora, de_antes = leer_raiz(archivo_raiz, tabla)[0], antes.get(tabla, {})
        cambiaron = [nombre_de(k) for k in dict.fromkeys([*NOMBRES, *de_antes, *ahora]) if de_antes.get(k) != ahora.get(k)]
        if cambiaron:
            partes.append(f"{tabla}: {', '.join(cambiaron)}")
    return f"{'; '.join(partes) or 'columnas: las elegidas'} ({socket.gethostname().split('.')[0]})"


def subir(archivo_raiz: Path, *, estado: Path | None = None, empujar: bool = True):
    """Commitea el archivo de la raíz, solo ese, y con `empujar` lo sube (telar.temas.subir)."""
    from telar import temas

    return temas.subir(archivo_raiz, estado=estado, empujar=empujar, mensaje=lambda: mensaje_de(archivo_raiz))


def subir_luego(config, **kw) -> None:
    """Después de elegir: commitear y subir el archivo de la raíz al rato, solo ese (telar.temas.subir_luego)."""
    from telar import temas

    archivo_raiz = getattr(config, "columnas_archivo", None)
    if archivo_raiz is not None:
        temas.subir_luego(config, archivo=archivo_raiz, mensaje=lambda: mensaje_de(archivo_raiz), **kw)
