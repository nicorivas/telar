"""Un campo en capas (docs/perfil.md, «Un campo en capas»): el que, vacío, vale lo que dice otro de su arquetipo.

    responsable: { tipo: persona, vacio: sin responsable, capas: [asignado, propietario] }

Lo escrito en él (**a mano**) manda; si no dice nada, rige la primera de sus `capas` que diga algo. Cada capa es un campo
común, con su línea en el documento: casi siempre el espejo de otro sistema, que baja un programa del repositorio. Con eso
la persona puede decir algo distinto de lo que dice ese sistema, y las dos cosas se ven.

**El conflicto** (`estado`): hay algo a mano, y difiere de la capa que regiría sin eso (sin mirar tildes ni mayúsculas). Las
de más abajo no cuentan. Se resuelve de dos maneras (`resolver`), con el par de valores que se vio:

- `actualizar`: lleva lo dicho a mano a la primera capa que tenga `al_cambiar`, hasta la que difiere. Corre su orden, que
  sale a otro sistema, y si la toma escribe esa capa. Lo dicho a mano se queda: si allá cambia después, hay un conflicto
  nuevo, y no un cambio callado;
- `a_proposito`: no avisar más de ese par de valores. Queda en el documento, `<campo>_a_proposito: Ana en vez de Bruno`. telar
  no lee esa frase: arma la del conflicto de ahora y mira si es la misma, así que con otro valor vuelve a avisar.
  `avisar` la quita.

Una capa no se cambia por su cuenta: su `al_cambiar` corre solo con `actualizar`, que alguien aprieta a propósito. Leer,
escribir, el commit y la ventana de deshacer son los de cualquier campo (telar.campos).
"""

from __future__ import annotations

from dataclasses import replace
from pathlib import Path

__all__ = ["MANO", "A_MANO", "HACER", "revisar", "estado", "valor_de", "frase", "marca", "resolver", "conflictos", "de_sus_tareas"]

#: `de` de un campo cuyo valor está escrito en él, y cómo se lee
MANO, A_MANO = "mano", "a mano"
#: lo que se puede hacer con un conflicto
HACER = ("actualizar", "a_proposito", "avisar")


def revisar(cs: tuple, ignorados: tuple[str, ...], contexto: str, avisos: list[str]) -> tuple[tuple, tuple[str, ...]]:
    """(los campos de un arquetipo con sus capas revisadas, cada capa con de quién es en `capa_de`; los que se ignoran).
    ErrorDeCampos si una declaración no cumple. Un campo con una capa que se ignora (`ignorados`: trae algo que este telar no
    entiende) se ignora también: sin esa capa diría otra cosa."""
    from telar.campos import ErrorDeCampos

    fuera = [c.clave for c in cs if set(c.capas) & set(ignorados)]
    for k in fuera:
        avisos.append(f"{contexto}.{k}: este telar no lo lee, porque una de sus `capas` trae algo que no conoce")
    cs = tuple(c for c in cs if c.clave not in fuera)
    por = {c.clave: c for c in cs}
    de: dict[str, str] = {}
    for c in cs:
        if not c.capas:
            continue
        donde = f"{contexto}.{c.clave}"
        if not c.vacio:
            raise ErrorDeCampos(f"{donde}: con `capas` lleva `vacio`: vaciarlo es volver a lo que dicen ellas")
        if c.al_cambiar or c.manda:
            raise ErrorDeCampos(f"{donde}: con `capas` no lleva `al_cambiar` ni `manda`: es lo dicho a mano, y no sale de aquí "
                                "(la orden va en la capa)")
        for k in c.capas:
            capa = por.get(k)
            if capa is None or k == c.clave:
                raise ErrorDeCampos(f"{donde}.capas: «{k}» no es otro campo de su arquetipo")
            if capa.capas:
                raise ErrorDeCampos(f"{donde}.capas: «{k}» tiene capas propias; van todas en una sola lista")
            if capa.tipo != c.tipo:
                raise ErrorDeCampos(f"{donde}.capas: «{k}» es de tipo {capa.tipo}, y no {c.tipo}")
            if k in de:
                raise ErrorDeCampos(f"{donde}.capas: «{k}» ya es una capa de «{de[k]}»")
            de[k] = c.clave
    de_tareas = [c.clave for c in cs if c.de_sus_tareas]
    if len(de_tareas) > 1:
        raise ErrorDeCampos(f"{contexto}: solo un campo es `de_sus_tareas`: {', '.join(de_tareas)}")
    return tuple(replace(c, capa_de=de[c.clave]) if c.clave in de else c for c in cs), tuple(fuera)


# ── lo que rige ───────────────────────────────────────────────────────────────────────────────────────────────────

def _iguales(a: str, b: str) -> bool:
    from telar.campos import _norma

    return _norma(" ".join(a.split())) == _norma(" ".join(b.split()))


def marca(clave: str) -> str:
    """La clave del frontmatter que dice qué conflicto de un campo se dejó a propósito."""
    return f"{clave}_a_proposito"


def frase(mano: str, capa: str) -> str:
    """Lo que se escribe ahí: el par de valores, para quien lea el archivo."""
    return f"{mano} en vez de {capa}"


def estado(c, por: dict, valores: dict[str, str], fm: dict) -> dict:
    """Lo de las capas de un campo en una unidad: {mano, de, origen, pila, conflicto?}. `por`, los campos de su arquetipo;
    `valores`, lo escrito en cada uno; `fm`, el frontmatter de su documento. `de` es "mano", la clave de la capa que rige, o
    "" si nadie dice nada; `origen`, cómo se lee."""
    from telar.campos import canonico

    mano = valores.get(c.clave, "")
    pila = [{"campo": k, "nombre": por[k].nombre or k, "valor": valores.get(k, "")} for k in c.capas]
    rige = next((x for x in pila if x["valor"]), None)
    d = {"mano": mano, "de": MANO if mano else rige["campo"] if rige else "",
         "origen": A_MANO if mano else rige["nombre"] if rige else "", "pila": pila}
    if mano and rige and not _iguales(canonico(c, mano), canonico(por[rige["campo"]], rige["valor"])):
        hasta = c.capas[:c.capas.index(rige["campo"]) + 1]
        d["conflicto"] = {**rige, "actualiza": next((k for k in hasta if por[k].al_cambiar), ""),
                          "a_proposito": _iguales(fm.get(marca(c.clave)) or "", frase(mano, rige["valor"]))}
    return d


def valor_de(d: dict) -> str:
    """El valor efectivo: lo dicho a mano, o lo de la capa que rige."""
    return d["mano"] or next((x["valor"] for x in d["pila"] if x["valor"]), "")


def _leidas(ctx, arquetipo, documento: Path, texto: str) -> dict[str, dict]:
    """{campo: lo de sus capas} de un documento, de los que las tienen."""
    from telar import campos, frontmatter

    cs = campos.declarados(ctx, arquetipo)
    por = {c.clave: c for c in cs}
    fm = frontmatter.valores(texto)
    partes = campos.partes_de(ctx, arquetipo, documento) if any(c.parte is not None for c in cs) else ()
    hermanas = campos.filas_de(cs)
    usados = {k for c in cs if c.capas for k in (c.clave, *c.capas)}
    valores = {k: campos.leer_valor(por[k], texto, fm, hermanas, arquetipo, partes)[0] for k in usados}
    return {c.clave: estado(c, por, valores, fm) for c in cs if c.capas}


def de_documento(ctx, arquetipo, documento: Path, clave: str) -> dict | None:
    """Lo de las capas de un campo como quedó en su documento; None si no las tiene."""
    from telar import vinetas

    return _leidas(ctx, arquetipo, Path(documento), vinetas._leer(Path(documento))).get(clave)


def de_sus_tareas(ctx, arquetipo, documento: Path) -> tuple[str, bool] | None:
    """(el responsable que rige en una unidad, si está en un conflicto que nadie resolvió), del campo que heredan sus tareas
    (telar.herencia). None si su arquetipo no declara uno, si nadie lo dice o si el documento no se lee."""
    from telar import campos, frontmatter, vinetas

    c = next((c for c in arquetipo.campos if c.de_sus_tareas), None)
    if c is None:
        return None
    try:
        texto = vinetas._leer(documento)
        if c.capas:
            d = _leidas(ctx, arquetipo, documento, texto)[c.clave]
            valor, x = valor_de(d), d.get("conflicto")
        else:
            cs = campos.declarados(ctx, arquetipo)
            partes = campos.partes_de(ctx, arquetipo, documento) if c.parte is not None else ()
            valor, x = campos.leer_valor(c, texto, frontmatter.valores(texto), campos.filas_de(cs), arquetipo, partes)[0], None
    except (OSError, vinetas.ErrorDeVineta, ValueError):
        return None
    return (valor, bool(x and not x["a_proposito"])) if valor else None


# ── resolver un conflicto ─────────────────────────────────────────────────────────────────────────────────────────

def resolver(ctx, ruta: str, clave: str, hacer: str, mano: str, capa: str, version: str = "", *, diferido: bool = True,
             espera: float | None = None) -> dict:
    """Actualiza la capa con lo dicho a mano, o deja el conflicto a propósito, o vuelve a avisar de él (`HACER`). `mano` y
    `capa` son los dos valores que se vieron: si ya no son esos, 409 y no se hace nada. Lo que quedó, como
    `campos.cambiar_unidad`, con `capas`; en `campo`, la línea que se escribió. 404 si no hay esa unidad o ese campo; 422 si el
    campo no tiene capas o ninguna se actualiza desde aquí; 502 o 504 si la orden de la capa no sale bien."""
    from telar import campos, frontmatter, vinetas
    from telar.objetos import direccion_de
    from telar.servicios import ErrorDeServicio

    if hacer not in HACER:
        raise ErrorDeServicio(f"«{hacer}» no se hace con un conflicto: {', '.join(HACER)}", 422)
    unidades = campos._unidades(ctx)
    relativa, arquetipo, documento = campos._unidad(unidades, ruta)
    cs = {c.clave: c for c in campos.declarados(ctx, arquetipo)}
    c = cs.get(clave)
    if c is None:
        raise ErrorDeServicio(f"un {arquetipo.nombre} no tiene un campo «{clave}»", 404)
    nombre = c.nombre or c.clave
    if not c.capas:
        raise ErrorDeServicio(f"{nombre} no tiene capas: no hay con qué estar en conflicto", 422)
    try:
        texto = vinetas._leer(documento)
    except FileNotFoundError as e:
        raise ErrorDeServicio(f"no está su documento ({documento.name})", 404) from e
    except (OSError, vinetas.ErrorDeVineta) as e:
        raise ErrorDeServicio(str(e), 422) from e
    actual = campos.version_de(texto)
    d = _leidas(ctx, arquetipo, documento, texto)[clave]
    x = d.get("conflicto")
    if (version and version != actual) or x is None or not _iguales(d["mano"], mano) or not _iguales(x["valor"], capa):
        ahora = f"«{d['mano']}» a mano y «{x['valor']}» en {x['nombre']}" if x else f"«{valor_de(d) or c.vacio}», sin conflicto"
        raise ErrorDeServicio(f"{nombre} cambió desde que lo miraste: ahora dice {ahora}. No hice nada", 409,
                              {"version": actual, "valor": d["mano"], "quien": campos._quien(documento), "capas": d})
    comun = dict(direccion=direccion_de("proyecto", relativa), diferido=diferido, espera=espera)
    if hacer == "actualizar":
        if not x["actualiza"]:
            raise ErrorDeServicio(f"{nombre}: {x['nombre']} no se actualiza desde aquí (ninguna de sus capas lleva `al_cambiar`)", 422)
        suya = cs[x["actualiza"]]
        r = campos.escribir(ctx, documento, campos.con_usados(ctx, campos.referencia(ctx, suya, unidades), unidades), d["mano"], actual,
                            hermanas=campos.filas_de(cs.values()), arquetipo=arquetipo, **comun)
        escrito = suya.clave
    else:
        linea = campos.Campo(clave=marca(clave), nombre=f"{nombre}, a propósito", vacio="—", largo=2 * campos.LARGO + 20)
        en, suyo = c.donde

        def junto(t: str, v: str, _dia: str) -> tuple[str, str]:
            # la línea nueva, al lado de la del campo, si vive en el frontmatter: ahí la busca quien lee el archivo
            pares = [(suyo, frontmatter.valores(t).get(suyo) or "")] if en == "frontmatter" else []
            nuevo, antes = frontmatter.con_valores(t, [*pares, (linea.clave, v)])
            return nuevo, antes[linea.clave]
        r = campos.escribir(ctx, documento, linea, frase(d["mano"], x["valor"]) if hacer == "a_proposito" else "", actual,
                            transformar=junto, **comun)
        escrito = linea.clave
    return {"direccion": comun["direccion"], "campo": escrito, "archivo": campos._relativo(ctx, documento),
            "capas": de_documento(ctx, arquetipo, documento, clave), **r}


def conflictos(ctx) -> dict[str, dict[str, list[str]]]:
    """Los conflictos de cada campo con capas (`<arquetipo>.<campo>`), para el doctor: {abiertos, a_proposito}, las rutas de
    sus unidades. Lee solo los documentos de los arquetipos que declaran uno. {} si ninguno lo declara."""
    from telar import campos, vinetas

    con = {(a.repo, a.nombre): a for a in ctx.perfil.arquetipos if any(c.capas for c in a.campos)}
    salida = {f"{a.nombre}.{c.clave}": {"abiertos": [], "a_proposito": []} for a in con.values() for c in a.campos if c.capas}
    if not con:
        return salida
    for ruta, (a, documento) in campos._unidades(ctx).items():
        if (a.repo, a.nombre) not in con:
            continue
        try:
            leidas = _leidas(ctx, a, Path(documento), vinetas._leer(Path(documento)))
        except (OSError, vinetas.ErrorDeVineta, ValueError):
            continue
        for k, d in leidas.items():
            if x := d.get("conflicto"):
                salida[f"{a.nombre}.{k}"]["a_proposito" if x["a_proposito"] else "abiertos"].append(ruta)
    return salida
