"""Los programas: unidades del perfil que juntan proyectos, y no son uno. Y los campos `referencia` en general: a qué
unidades puede apuntar uno (`referidas`) y, al revés, qué unidades apuntan a cada una (`apuntan`).

    from telar import programas
    programas.de(ctx)                      # [{ruta, direccion, clave, nombre, arquetipo}]
    programas.es(arquetipo)                # si las unidades de ese arquetipo son programas
    programas.apuntan(ctx)                 # {ruta: {arquetipo: [{ruta, direccion, nombre, campo}]}}

Un programa es una colección de proyectos (o de iniciativas): tiene su carpeta, su documento y su dirección
(`proyecto:<ruta>`), se abre como cualquier objeto (`telar objeto`, su ficha, ⌘K), pero no sale en la lista de
proyectos, ni en su tabla, ni en sus cuentas (telar.servicios.proyectos los pone aparte, en `programas`).

Lo declara el perfil, por arquetipo (`programa: true`, telar.perfil): todas las unidades de ese arquetipo son
programas. Para uno solo, sin mover su carpeta, un arquetipo cuya `ruta` es esa carpeta, declarado antes del que
también la abarca (gana el primero que la reconoce).

Cada proyecto dice a qué programa pertenece con un campo `referencia` (telar.campos): lo que se escribe es la `clave`
del programa, el nombre de su carpeta (`programa: club-lectura`, lo mismo con que se agrupan las iniciativas), o su ruta
en su repositorio si dos programas tienen carpetas que se llaman igual; lo que se muestra es su `nombre`.
"""

from __future__ import annotations

from dataclasses import replace
from pathlib import Path

__all__ = ["es", "de", "referidas", "apuntan"]


def es(arquetipo) -> bool:
    """Si las unidades de este arquetipo son programas."""
    return bool(getattr(arquetipo, "programa", False))


def _en_su_repo(ctx, relativa: str, arquetipo) -> str:
    """La ruta de una unidad en su propio repositorio (sin la carpeta del repo dentro de la raíz): lo estable entre
    quienes lo usan con otra raíz."""
    if not getattr(arquetipo, "repo", ""):
        return relativa
    from telar import perfil

    repo = next((r for r in getattr(ctx.config, "repos", ()) or () if r.nombre == arquetipo.repo), None)
    if repo is None:
        return relativa
    raiz = Path(ctx.config.raiz).expanduser().resolve()
    try:
        return (raiz / relativa).resolve().relative_to(perfil.carpeta_de_repo(ctx.config, repo)).as_posix()
    except (ValueError, OSError):
        return relativa


def referidas(ctx, arquetipos: tuple[str, ...] = (), unidades: dict | None = None) -> list[dict]:
    """Las unidades a las que puede apuntar un campo `referencia`: las de esos arquetipos o, sin ninguno, los
    programas. Cada una: {ruta (relativa a la raíz), direccion, clave (lo que se escribe), nombre, arquetipo, sinonimos
    (lo escrito que también vale por ella: su ruta)}, por nombre."""
    from telar import lectura, objetos
    from telar.ordenes import _comun

    unidades = lectura.indice(ctx.perfil, Path(ctx.config.raiz)) if unidades is None else unidades
    nombres = {a.lower() for a in arquetipos}
    elegidas = [(r, a, d) for r, (a, d) in unidades.items() if (a.nombre.lower() in nombres if nombres else es(a))]
    if not elegidas:
        return []
    fuente = _comun.fuente_ficha(ctx.config)
    carpetas: dict[str, int] = {}
    for r, _, _ in elegidas:
        carpetas[Path(r).name.casefold()] = carpetas.get(Path(r).name.casefold(), 0) + 1
    salida = []
    for relativa, arquetipo, documento in elegidas:
        ficha = _comun.leer_ficha(documento, arquetipo, fuente)
        carpeta = Path(relativa).name
        en_repo = _en_su_repo(ctx, relativa, arquetipo)
        # el nombre de su carpeta, si es el único que se llama así; si no, su ruta en su repositorio
        clave = carpeta if carpetas[carpeta.casefold()] == 1 else en_repo
        salida.append({"ruta": relativa, "direccion": objetos.direccion_de("proyecto", relativa), "clave": clave,
                       "nombre": lectura.etiqueta(arquetipo.etiqueta, ficha, ctx.perfil.internos) or carpeta, "arquetipo": arquetipo.nombre,
                       "sinonimos": [x for x in dict.fromkeys([en_repo, relativa]) if x != clave]})
    salida.sort(key=lambda p: p["nombre"].casefold())
    return salida


def de(ctx, unidades: dict | None = None) -> list[dict]:
    """Los programas del perfil (`referidas` sin arquetipos)."""
    return referidas(ctx, (), unidades)


def apuntan(ctx, unidades: dict | None = None, cache: dict | None = None) -> dict[str, dict[str, list[dict]]]:
    """La vista inversa de los campos `referencia`: para cada unidad a la que alguna apunta, las que la nombran, por su
    arquetipo y con el campo que lo dice: {ruta: {arquetipo: [{ruta, direccion, nombre, campo}]}}, cada lista por nombre.
    Lo escrito se entiende igual que al cambiar el campo (su clave, su ruta, su nombre: telar.campos.opcion_de); lo que
    no nombra ninguna unidad no cuenta. Sirve para todo arquetipo: los proyectos de un programa, lo que usa un producto.
    Lee los documentos de las unidades cuyo arquetipo declara alguna referencia; `cache`, para quien ya leyó."""
    from telar import campos, frontmatter, lectura, objetos, vinetas
    from telar.ordenes import _comun

    unidades = lectura.indice(ctx.perfil, Path(ctx.config.raiz)) if unidades is None else unidades
    cache = {} if cache is None else cache
    # las referencias de cada arquetipo, resueltas una vez por destino (`a`)
    resueltas: dict[tuple, tuple] = {}
    de_cada: dict[int, list] = {}
    for arquetipo, _ in unidades.values():
        if id(arquetipo) in de_cada:
            continue
        suyas = []
        for c in getattr(arquetipo, "campos", ()) or ():
            if c.tipo != "referencia":
                continue
            if c.a not in resueltas:
                rs = referidas(ctx, c.a, unidades)
                resueltas[c.a] = (campos.referencia(ctx, c, unidades, rs), {r["clave"]: r["ruta"] for r in rs})
            rc, ruta_de = resueltas[c.a]
            suyas.append((c, rc.valores, rc.sinonimos, ruta_de))
        de_cada[id(arquetipo)] = suyas
    salida: dict[str, dict[str, list[dict]]] = {}
    fuente = None
    for relativa, (arquetipo, documento) in unidades.items():
        suyas = de_cada[id(arquetipo)]
        if not suyas:
            continue
        try:
            texto = campos._leer(documento, cache)
        except (OSError, vinetas.ErrorDeVineta):
            continue
        fm = frontmatter.valores(texto)
        hermanas = campos.filas_de(arquetipo.campos)
        nombre = None
        for c, valores, sinonimos, ruta_de in suyas:
            try:
                escrito, _ = campos.leer_valor(c, texto, fm, hermanas, arquetipo)
            except frontmatter.ErrorDeFrontmatter:
                continue
            o = campos.opcion_de(replace(c, valores=valores, sinonimos=sinonimos), escrito) if escrito else None
            destino = ruta_de.get(o.valor) if o else None
            if not destino or destino == relativa:
                continue
            if nombre is None:
                fuente = fuente or _comun.fuente_ficha(ctx.config)
                ficha = _comun.leer_ficha(documento, arquetipo, fuente)
                nombre = lectura.etiqueta(arquetipo.etiqueta, ficha, ctx.perfil.internos) or Path(relativa).name
            salida.setdefault(destino, {}).setdefault(arquetipo.nombre, []).append(
                {"ruta": relativa, "direccion": objetos.direccion_de("proyecto", relativa), "nombre": nombre, "campo": c.clave})
    for grupos in salida.values():
        for lista in grupos.values():
            lista.sort(key=lambda x: (x["nombre"].casefold(), x["campo"]))
    return salida
