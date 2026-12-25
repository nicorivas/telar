"""Cambiar una línea de un `.telar/perfil.yaml` escrito a mano sin tocar lo demás (telar.perfil_campos lo usa para los
campos de un arquetipo), o un valor de una lista de otro YAML del repositorio (`con_lista`, telar.vocabularios). Puro: texto
adentro, texto afuera.

    from telar import perfil_yaml
    nuevo = perfil_yaml.con_campo(texto, "charla", "estado", {"tipo": "lista", "valores": ["idea", "dada"]})
    nuevo = perfil_yaml.con_cambios(nuevo, "charla", "estado", {"nombre": "estado de la charla", "vacio": None})
    nuevo = perfil_yaml.sin_campo(nuevo, "charla", "estado")      # byte a byte el de antes

**Por qué no una biblioteca de ida y vuelta.** `ruamel.yaml` guarda los comentarios, pero vuelve a escribir el archivo
entero: con un perfil real de 329 líneas, sin cambiar nada y con sus mejores opciones (las comillas, el ancho y la sangría
de las listas), reescribía 20 (los mapas `{ a: b }` pasan a `{a: b}`, y los alineados a mano se desalinean); con las de
fábrica, 164. Aquí PyYAML, que ya es dependencia, solo dice **dónde** está cada cosa (`yaml.compose`: cada nodo con
su comienzo y su final en el texto), y se corta y se pega ahí. Lo que no se toca no se vuelve a escribir.

**La red.** Después de cada cambio, el texto nuevo se lee de nuevo y tiene que decir exactamente lo de antes más lo pedido
(`_exigir`). Si no (un ancla que comparten dos arquetipos, una mezcla `<<`, una forma rara), ErrorDePerfil y no se escribe:
se cambia a mano. Por eso lo que este archivo no sabe hacer se niega, y no se hace mal.
"""

from __future__ import annotations

import re

from telar.perfil import ErrorDePerfil

__all__ = ["con_campo", "con_cambios", "sin_campo", "con_lista", "ORDEN", "ANCHO"]

#: en qué orden van las claves de un campo nuevo: como se escriben a mano
ORDEN = ("tipo", "nombre", "plural", "valores", "abierta", "sinonimos", "a", "vacio", "en", "manda", "min", "max", "entero",
         "unidad", "largo", "desde", "vacios", "columna")
#: un campo nuevo va en una línea (`estado: { … }`) si cabe en esto; si no, una clave por línea
ANCHO = 120
A_MANO = "está escrito de una forma que no sé cambiar sin tocar otra cosa (un ancla o una mezcla de YAML): cámbialo a mano"


# ── escribir un valor ─────────────────────────────────────────────────────────────────────────────────────────────

def _lee(texto: str):
    import yaml

    try:
        return yaml.safe_load(texto)
    except yaml.YAMLError:
        return ...


def _escalar(v, comilla: str = "") -> str:
    """Un valor suelto, sin comillas si así se lee igual en un bloque y entre llaves; `comilla`, la que ya llevaba."""
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return repr(int(v) if float(v).is_integer() else v)
    v = str(v)
    if comilla == "'":
        return "'" + v.replace("'", "''") + "'"
    if not comilla and _lee(f"a: {v}") == {"a": v} and _lee(f"{{ a: {v}, b: [{v}] }}") == {"a": v, "b": [v]}:
        return v
    return '"' + v.replace("\\", "\\\\").replace('"', '\\"') + '"'


def _en_linea(v) -> str:
    if isinstance(v, dict):
        return "{ " + ", ".join(f"{_escalar(k)}: {_en_linea(x)}" for k, x in v.items()) + " }" if v else "{}"
    if isinstance(v, (list, tuple)):
        return "[" + ", ".join(_en_linea(x) for x in v) + "]"
    return _escalar(v)


def _entrada(clave: str, v, sangria: int, paso: int) -> list[str]:
    """`clave: valor` en un bloque: en una línea si cabe; si no, lo de adentro en las de abajo."""
    inicio = " " * sangria + f"{_escalar(clave)}:"
    linea = f"{inicio} {_en_linea(v)}"
    if len(linea) <= ANCHO or not isinstance(v, (dict, list, tuple)):
        return [linea]
    if isinstance(v, dict):
        return [inicio, *(x for k, y in v.items() for x in _entrada(k, y, sangria + paso, paso))]
    return [inicio, *(" " * (sangria + paso) + f"- {_en_linea(x)}" for x in v)]


# ── dónde está cada cosa ──────────────────────────────────────────────────────────────────────────────────────────

def _arbol(texto: str):
    import yaml

    try:
        nodo = yaml.compose(texto, Loader=yaml.SafeLoader)
    except yaml.YAMLError as e:
        raise ErrorDePerfil(f"YAML mal formado: {' '.join(str(e).split())}") from e
    if not isinstance(nodo, yaml.MappingNode):
        raise ErrorDePerfil("se esperaba un mapa (clave: valor) arriba de todo")
    return nodo


def _es_mapa(n) -> bool:
    return getattr(n, "id", "") == "mapping"


def _es_lista(n) -> bool:
    return getattr(n, "id", "") == "sequence"


def _es_nulo(n) -> bool:
    return getattr(n, "tag", "") == "tag:yaml.org,2002:null"


def _par(mapa, clave: str):
    """(el nodo de la clave, el de su valor) en un mapa, o None."""
    return next(((k, v) for k, v in reversed(mapa.value) if getattr(k, "value", None) == clave), None)


def _es_alias(k, v) -> bool:
    """`clave: *ancla`: el nodo es el del ancla, que está más arriba."""
    return v.start_mark.index < k.end_mark.index


def _alias(texto: str, k) -> tuple[int, int]:
    m = re.compile(r"\s*:\s*(\*[^\s,\]}]+)").match(texto, k.end_mark.index)
    if not m:
        raise ErrorDePerfil(A_MANO)
    return m.span(1)


def _fin(texto: str, n) -> int:
    """Dónde termina un valor. El final que da YAML para un bloque es el comienzo de lo que sigue, con los comentarios del
    medio: se baja hasta lo último que tiene."""
    if getattr(n, "flow_style", None) is False and n.value:
        ultimo = n.value[-1]
        return _fin_par(texto, *ultimo) if _es_mapa(n) else _fin(texto, ultimo)
    fin = n.end_mark.index
    while fin > n.start_mark.index and texto[fin - 1].isspace():
        fin -= 1
    return fin


def _fin_par(texto: str, k, v) -> int:
    return _alias(texto, k)[1] if _es_alias(k, v) else _fin(texto, v)


def _linea(texto: str, i: int) -> int:
    return texto.rfind("\n", 0, i) + 1


def _sigue(texto: str, i: int) -> int:
    """El comienzo de la línea que sigue a la de `i` (o el final del texto)."""
    j = texto.find("\n", i)
    return len(texto) if j < 0 else j + 1


def _eol(texto: str) -> str:
    return "\r\n" if "\r\n" in texto else "\n"


def _insertar(texto: str, i: int, lineas: list[str]) -> str:
    """Líneas enteras en `i`, el comienzo de una línea o el final de un archivo sin salto al final (que sigue sin él)."""
    eol = _eol(texto)
    bloque = eol.join(lineas)
    if i and texto[i - 1] != "\n":
        return texto[:i] + eol + bloque + texto[i:]
    return texto[:i] + bloque + eol + texto[i:]


def _sin_lineas(texto: str, desde: int, hasta: int) -> str:
    """Sin las líneas de `desde` a `hasta`; si eran las últimas de un archivo sin salto al final, sigue sin él."""
    if hasta == len(texto) and desde and not texto.endswith("\n"):
        desde -= 2 if texto[:desde].endswith("\r\n") else 1
    return texto[:desde] + texto[hasta:]


# ── poner y sacar una clave de un mapa ────────────────────────────────────────────────────────────────────────────

def _igual(a, b) -> bool:
    """Si dos valores de un campo dicen lo mismo: un valor solo y `{valor: …}` son lo mismo."""
    def plano(x):
        if isinstance(x, dict) and set(x) == {"valor"}:
            return plano(x["valor"])
        if isinstance(x, (list, tuple)):
            return [plano(y) for y in x]
        return x
    a, b = plano(a), plano(b)
    return type(a) is type(b) and a == b or (isinstance(a, (int, float)) and isinstance(b, (int, float)) and a == b
                                             and not isinstance(a, bool) and not isinstance(b, bool))


def _poner(texto: str, mapa, clave: str, valor, paso: int) -> str:
    """El texto con `clave: valor` en ese mapa: en su lugar si ya está, o al final."""
    par = _par(mapa, clave)
    if par is not None:
        return _reemplazar(texto, *par, valor)
    if mapa.flow_style:
        nueva = f"{_escalar(clave)}: {_en_linea(valor)}"
        if not mapa.value:
            return texto[:mapa.start_mark.index] + "{ " + nueva + " }" + texto[mapa.end_mark.index:]
        fin = _fin_par(texto, *mapa.value[-1])
        return texto[:fin] + ", " + nueva + texto[fin:]
    fin = _fin_par(texto, *mapa.value[-1])
    return _insertar(texto, _sigue(texto, fin), _entrada(clave, valor, mapa.value[0][0].start_mark.column, paso))


def _reemplazar(texto: str, k, v, valor) -> str:
    if _es_alias(k, v):
        a, b = _alias(texto, k)
        return texto[:a] + _en_linea(valor) + texto[b:]
    if _es_lista(v) and isinstance(valor, (list, tuple)) and v.value:
        return (_lista_en_linea if v.flow_style else _lista_en_bloque)(texto, v, list(valor))
    if _es_lista(v) and not v.flow_style and isinstance(valor, dict):
        # una lista que pasa a salir de otra parte (`valores: { de: …, lista: … }`): una línea en el lugar de las suyas
        fin = _fin(texto, v)
        if "#" in _sin_comillas(texto[k.end_mark.index:fin]):
            raise ErrorDePerfil(f"hay un comentario en la lista de «{k.value}», y se perdería: cámbiala a mano")
        return f"{texto[:k.end_mark.index]}: {_en_linea(valor)}{texto[fin:]}"
    if _es_nulo(v) and v.start_mark.index == v.end_mark.index:
        i = v.start_mark.index
        return texto[:i] + " " + _en_linea(valor) + texto[i:]
    if getattr(v, "flow_style", None) is False or getattr(v, "style", None) in ("|", ">"):
        raise ErrorDePerfil(f"«{k.value}» {A_MANO}")
    i = v.start_mark.index
    suelto = getattr(v, "id", "") == "scalar" and not isinstance(valor, (dict, list, tuple))
    nuevo = _escalar(valor, v.style or "") if suelto and isinstance(valor, str) else _en_linea(valor)
    return texto[:i] + nuevo + texto[_fin(texto, v):]


def _valor_de(n):
    """Lo que dice un valor de una lista, leído solo."""
    import yaml

    return yaml.SafeLoader("").construct_object(n, deep=True)


def _quedan(v, valor: list) -> list[int | None]:
    """De cada valor nuevo, cuál de los de antes es (su texto se conserva), o None."""
    libres = {i: _valor_de(n) for i, n in enumerate(v.value)}
    salida: list[int | None] = []
    for x in valor:
        i = next((i for i, y in libres.items() if _igual(x, y)), None)
        if i is not None:
            libres.pop(i)
        salida.append(i)
    return salida


def _lista_en_linea(texto: str, v, valor: list, quedan: list[int | None] | None = None) -> str:
    if any(n.start_mark.index < v.start_mark.index for n in v.value):
        raise ErrorDePerfil(A_MANO)
    tramos = [(n.start_mark.index, _fin(texto, n)) for n in v.value]
    entre = [texto[a[1]:b[0]] for a, b in zip(tramos, tramos[1:])]
    if any("#" in x for x in entre):
        raise ErrorDePerfil("hay un comentario entre los valores de una lista `[…]`: cámbiala a mano")
    partes = [texto[slice(*tramos[i])] if i is not None else _en_linea(x) for i, x in zip(quedan or _quedan(v, valor), valor)]
    nuevo = partes[0] if partes else ""
    for n, x in enumerate(partes[1:]):
        nuevo += (entre[n] if n < len(entre) else ", ") + x
    return texto[:tramos[0][0]] + nuevo + texto[tramos[-1][1]:]


def _lista_en_bloque(texto: str, v, valor: list, quedan: list[int | None] | None = None) -> str:
    """Cada valor con sus líneas (y el comentario que tiene encima), en el orden nuevo. `quedan`, cuál de los de antes es cada
    uno (de fábrica, el que dice lo mismo)."""
    if any(n.start_mark.index < v.start_mark.index for n in v.value):
        raise ErrorDePerfil(A_MANO)
    eol, sin_salto = _eol(texto), not texto.endswith("\n")
    desde = _linea(texto, v.value[0].start_mark.index)
    cortes = [desde, *(_sigue(texto, _fin(texto, n)) for n in v.value)]
    trozos = [texto[a:b] for a, b in zip(cortes, cortes[1:])]
    trozos = [t if t.endswith("\n") else t + eol for t in trozos]
    sangria = " " * v.start_mark.column
    # uno nuevo, como sus vecinos: una clave por línea si así van todos
    en_lineas = all(_es_mapa(n) and not n.flow_style for n in v.value)

    def escrito(x) -> str:
        if en_lineas and isinstance(x, dict) and x:
            return "".join(f"{sangria}{'  ' if n else '- '}{_escalar(k)}: {_en_linea(y)}{eol}" for n, (k, y) in enumerate(x.items()))
        return f"{sangria}- {_en_linea(x)}{eol}"
    nuevos = [trozos[i] if i is not None else escrito(x) for i, x in zip(quedan or _quedan(v, valor), valor)]
    junto = "".join(nuevos)
    if sin_salto and cortes[-1] == len(texto):
        junto = junto[:-len(eol)]
    return texto[:desde] + junto + texto[cortes[-1]:]


def _sacar(texto: str, mapa, clave: str) -> str:
    """El texto sin esa clave de ese mapa."""
    par = _par(mapa, clave)
    if par is None:
        return texto
    i = mapa.value.index(par)
    k, v = par
    a, b = k.start_mark.index, _fin_par(texto, k, v)
    if not mapa.flow_style:
        desde = _linea(texto, a)
        if texto[desde:a].strip():
            raise ErrorDePerfil(A_MANO)
        return _sin_lineas(texto, desde, _sigue(texto, b))
    if len(mapa.value) == 1:
        return texto[:mapa.start_mark.index] + "{}" + texto[mapa.end_mark.index:]
    # con la coma de antes, o con la de después si entre medio hay un comentario (que es de otro)
    antes = _fin_par(texto, *mapa.value[i - 1]) if i else None
    if antes is not None and "#" not in texto[antes:a]:
        return texto[:antes] + texto[b:]
    if i + 1 < len(mapa.value):
        sigue = mapa.value[i + 1][0].start_mark.index
        if "#" not in texto[b:sigue]:
            return texto[:a] + texto[sigue:]
    raise ErrorDePerfil(f"hay un comentario junto a «{clave}» dentro de `{{…}}`: cámbialo a mano")


# ── un campo de un arquetipo ──────────────────────────────────────────────────────────────────────────────────────

def _copia(x):
    """Sin compartir nada: con un ancla, dos arquetipos leídos son el mismo objeto."""
    if isinstance(x, dict):
        return {k: _copia(v) for k, v in x.items()}
    return [_copia(v) for v in x] if isinstance(x, list) else x


def _leido(texto: str) -> dict:
    datos = _lee(texto)
    if not isinstance(datos, dict) or not isinstance(datos.get("arquetipos"), dict):
        raise ErrorDePerfil("el perfil no se lee, o no declara arquetipos")
    return _copia(datos)


def _de(datos: dict, arquetipo: str) -> dict:
    a = datos["arquetipos"].get(arquetipo)
    if not isinstance(a, dict):
        raise ErrorDePerfil(f"el perfil no declara un arquetipo «{arquetipo}»")
    return a


def _normal(datos: dict) -> dict:
    """Para comparar: `campos:` vacío es no tenerlo, y `horas: numero` es `horas: { tipo: numero }`."""
    for a in datos["arquetipos"].values():
        if isinstance(a, dict) and "campos" in a:
            if not a["campos"]:
                del a["campos"]
            elif isinstance(a["campos"], dict):
                a["campos"] = {k: {"tipo": v} if isinstance(v, str) else v for k, v in a["campos"].items()}
    return datos


def _exigir(nuevo: str, esperado: dict) -> str:
    """El texto nuevo, si dice exactamente lo esperado: lo de antes más lo pedido, y nada más."""
    ahora = _lee(nuevo)
    if not isinstance(ahora, dict) or not isinstance(ahora.get("arquetipos"), dict):
        raise ErrorDePerfil(A_MANO)
    if _normal(_copia(ahora)) != _normal(_copia(esperado)):
        raise ErrorDePerfil(A_MANO)
    return nuevo


def _nodos(texto: str, arquetipo: str):
    """(el nodo del arquetipo, el par de su `campos` o None, cuánto más adentro va cada nivel)."""
    par = _par(_arbol(texto), "arquetipos")
    if par is None or not _es_mapa(par[1]):
        raise ErrorDePerfil("el perfil no declara arquetipos")
    suyo = _par(par[1], arquetipo)
    if suyo is None or not _es_mapa(suyo[1]):
        raise ErrorDePerfil(f"el perfil no declara un arquetipo «{arquetipo}»")
    k, cuerpo = suyo
    if _es_alias(k, cuerpo):
        raise ErrorDePerfil(f"«{arquetipo}» {A_MANO}")
    paso = 2
    if not cuerpo.flow_style and cuerpo.value:
        paso = max(cuerpo.value[0][0].start_mark.column - k.start_mark.column, 1)
    return cuerpo, _par(cuerpo, "campos"), paso


def _ordenada(declaracion: dict) -> dict:
    return {k: declaracion[k] for k in (*ORDEN, *(k for k in declaracion if k not in ORDEN)) if k in declaracion}


def con_campo(texto: str, arquetipo: str, clave: str, declaracion: dict) -> str:
    """El perfil con un campo nuevo en ese arquetipo, al final de los suyos. ErrorDePerfil si ya está o no se puede."""
    esperado = _leido(texto)
    a = _de(esperado, arquetipo)
    suyos = a.get("campos") or {}
    if clave in suyos:
        raise ErrorDePerfil(f"«{arquetipo}» ya declara un campo «{clave}»")
    declaracion = _ordenada(declaracion)
    cuerpo, campos, paso = _nodos(texto, arquetipo)
    if campos is None and suyos:
        raise ErrorDePerfil(f"los campos de «{arquetipo}» {A_MANO}")
    a["campos"] = {**suyos, clave: declaracion}
    if campos is not None and _es_alias(*campos):
        raise ErrorDePerfil(f"los campos de «{arquetipo}» {A_MANO}")
    if campos is not None and _es_mapa(campos[1]) and campos[1].value:
        return _exigir(_poner(texto, campos[1], clave, declaracion, paso), esperado)
    if cuerpo.flow_style:
        return _exigir(_poner(texto, cuerpo, "campos", {clave: declaracion}, paso), esperado)
    sangria = cuerpo.value[0][0].start_mark.column
    if campos is None:
        # antes de sus secciones, que son largas: después de lo último que dice en una línea
        cortas = [p for p in cuerpo.value if p[0].value != "secciones"]
        previas = []
        for p in cuerpo.value:
            if p[0].value == "secciones":
                break
            previas.append(p)
        donde = _sigue(texto, _fin_par(texto, *(previas or cortas or cuerpo.value)[-1]))
        return _exigir(_insertar(texto, donde, [" " * sangria + "campos:", *_entrada(clave, declaracion, sangria + paso, paso)]), esperado)
    # `campos:` o `campos: {}`: su línea queda, con su comentario, y el campo va abajo
    k, v = campos
    a_, b_ = v.start_mark.index, v.end_mark.index
    if b_ > a_:
        while texto[a_ - 1] == " ":
            a_ -= 1
        texto = texto[:a_] + texto[b_:]
    return _exigir(_insertar(texto, _sigue(texto, k.end_mark.index), _entrada(clave, declaracion, sangria + paso, paso)), esperado)


def con_cambios(texto: str, arquetipo: str, clave: str, cambios: dict) -> str:
    """El perfil con unas claves de un campo cambiadas (`None` la quita): solo las que de verdad cambian."""
    esperado = _leido(texto)
    suyos = _de(esperado, arquetipo).get("campos") or {}
    if clave not in suyos:
        raise ErrorDePerfil(f"«{arquetipo}» no declara un campo «{clave}»")
    antes = {"tipo": suyos[clave]} if isinstance(suyos[clave], str) else suyos[clave]
    if not isinstance(antes, dict):
        raise ErrorDePerfil(f"«{clave}» {A_MANO}")
    cambian = {k: v for k, v in cambios.items() if (k in antes if v is None else k not in antes or not _igual(antes[k], v))}
    if not cambian:
        return texto
    despues = {k: v for k, v in {**antes, **cambian}.items() if v is not None}
    suyos[clave] = despues
    for k, v in cambian.items():
        _, campos, paso = _nodos(texto, arquetipo)
        par = _par(campos[1], clave) if campos is not None and _es_mapa(campos[1]) and not _es_alias(*campos) else None
        if par is None:
            raise ErrorDePerfil(f"los campos de «{arquetipo}» {A_MANO}")
        if not _es_mapa(par[1]) or _es_alias(*par):
            # `horas: numero`, o `codigo: *codigo`: se escribe entero, con todo lo que cambia
            texto = _reemplazar(texto, *par, _ordenada(despues))
            break
        if isinstance(v, dict) and (hijo := _par(par[1], k)) is not None and _es_mapa(hijo[1]) and hijo[1].value and not _es_alias(*hijo):
            texto = _mapa(texto, arquetipo, clave, k, v)
        else:
            texto = _sacar(texto, par[1], k) if v is None else _poner(texto, par[1], k, v, paso)
    return _exigir(texto, esperado)


def _mapa(texto: str, arquetipo: str, clave: str, atributo: str, valor: dict) -> str:
    """Un mapa de un campo (sus sinónimos), clave por clave."""
    def nodo():
        _, campos, paso = _nodos(texto, arquetipo)
        return _par(_par(campos[1], clave)[1], atributo)[1], paso

    leido = _valor_de(nodo()[0])
    for k in leido:
        if k not in valor:
            texto = _sacar(texto, nodo()[0], str(k))
    for k, v in valor.items():
        if k not in leido or leido[k] != v:
            suyo, paso = nodo()
            texto = _poner(texto, suyo, k, v, paso)
    return texto


def sin_campo(texto: str, arquetipo: str, clave: str) -> str:
    """El perfil sin ese campo. Si era el único y `campos:` no tiene un comentario, también sin esa línea: agregar uno y
    quitarlo deja el archivo como estaba. Los comentarios quedan."""
    esperado = _leido(texto)
    suyos = _de(esperado, arquetipo).get("campos") or {}
    if clave not in suyos:
        raise ErrorDePerfil(f"«{arquetipo}» no declara un campo «{clave}»")
    cuerpo, campos, _ = _nodos(texto, arquetipo)
    if campos is None or not _es_mapa(campos[1]) or _es_alias(*campos) or _par(campos[1], clave) is None:
        raise ErrorDePerfil(f"los campos de «{arquetipo}» {A_MANO}")
    del suyos[clave]
    k, v = campos
    if len(v.value) == 1:
        desde = k.start_mark.index
        hasta = _fin_par(texto, *v.value[0]) if not v.flow_style else v.end_mark.index
        if "#" not in _sin_comillas(texto[desde:_sigue(texto, hasta)]):
            return _exigir(_sacar(texto, cuerpo, "campos"), esperado)
    return _exigir(_sacar(texto, v, clave), esperado)


# ── una lista de otro YAML del repositorio ────────────────────────────────────────────────────────────────────────

#: lo que telar lee y escribe de un elemento; lo demás que diga es de los scripts del repositorio
DE_UN_VALOR = ("valor", "nombre", "clase")


def _dice(x) -> dict:
    """Un elemento, solo con lo que telar lee, en texto."""
    x = x if isinstance(x, dict) else {"valor": x}
    return {k: " ".join(str(x[k]).split()) for k in DE_UN_VALOR if x.get(k) not in (None, "")}


def _cual_era(antes: list[dict], ahora: list[dict], renombra: dict) -> list[int | None]:
    """De cada valor, cuál de los de antes es: el que dice lo mismo; si no, el que se renombra; si no, el que solo cambia en
    tildes o mayúsculas. None, uno nuevo."""
    from telar.iniciativas import normalizar

    libres = {i: x["valor"] for i, x in enumerate(antes)}
    salida: list[int | None] = [None] * len(ahora)
    for calza in (lambda de, a: de == a, lambda de, a: renombra.get(de) == a, lambda de, a: normalizar(de) == normalizar(a)):
        for n, x in enumerate(ahora):
            if salida[n] is None:
                salida[n] = next((i for i, de in libres.items() if calza(de, x["valor"])), None)
                libres.pop(salida[n], None)
    return salida


def _con_los_de_fuera(antes: list[dict], fuera: set[int], ahora: list[dict], era: list[int | None]) -> tuple[list[dict], list[int | None]]:
    """Los valores nuevos con los que quien los cambia no ve (`fuera`, cuáles de los de antes): cada uno sigue detrás del que
    tenía delante, o al comienzo si ese se fue."""
    salida = list(zip(ahora, era))
    for i in sorted(fuera):
        delante = next((n for j in range(i - 1, -1, -1) for n, (_, k) in enumerate(salida) if k == j), -1)
        salida.insert(delante + 1, (antes[i], i))
    return [x for x, _ in salida], [i for _, i in salida]


def con_lista(texto: str, lista: str, valores: list[dict], renombra: dict | None = None, excepto: tuple[str, ...] = ()) -> str:
    """El YAML con esos valores (`{valor, nombre?, clase?}`) en su lista de primer nivel, tocando solo las líneas de los que
    cambian. Uno que sigue, o que se renombra (`renombra`: el de antes → el de ahora), conserva lo demás que dice. `excepto`: los que `valores` no
    trae porque el campo no los ofrece; siguen."""
    from telar.iniciativas import normalizar

    datos = _lee(texto)
    if not isinstance(datos, dict) or not isinstance(datos.get(lista), list) or not datos[lista]:
        raise ErrorDePerfil(f"no tiene una lista «{lista}» con valores: cámbialo a mano")
    if not valores:
        raise ErrorDePerfil(f"«{lista}» quedaría vacía")
    viejos = _copia(datos[lista])
    antes, ahora = [_dice(x) for x in viejos], [_dice(x) for x in valores]
    ocultos = {normalizar(x) for x in excepto}
    fuera = {i for i, x in enumerate(antes) if normalizar(x["valor"]) in ocultos}
    visibles = [i for i in range(len(antes)) if i not in fuera]
    era = [None if n is None else visibles[n] for n in _cual_era([antes[i] for i in visibles], ahora, renombra or {})]
    ahora, era = _con_los_de_fuera(antes, fuera, ahora, era)
    en_mapas = all(isinstance(x, dict) for x in viejos)
    nuevos = [x if en_mapas or len(x) > 1 else x["valor"] for x in ahora]
    esperado = []
    for i, x, nuevo in zip(era, ahora, nuevos):
        if i is None:
            esperado.append(nuevo)
        elif antes[i] == x:
            esperado.append(viejos[i])
        else:
            suyo = viejos[i] if isinstance(viejos[i], dict) else {"valor": viejos[i]}
            queda = {k: v for k, v in suyo.items() if k not in DE_UN_VALOR or k in x}
            queda.update({k: v for k, v in x.items() if antes[i].get(k) != v})
            esperado.append(queda if isinstance(viejos[i], dict) or len(queda) > 1 else queda["valor"])

    def nodo():
        par = _par(_arbol(texto), lista)
        if par is None or not _es_lista(par[1]) or _es_alias(*par):
            raise ErrorDePerfil(f"«{lista}» {A_MANO}")
        return par[1]

    if era != list(range(len(viejos))):
        v = nodo()
        texto = (_lista_en_linea if v.flow_style else _lista_en_bloque)(texto, v, nuevos, era)
    for n, (i, x) in enumerate(zip(era, ahora)):
        if i is None or antes[i] == x:
            continue
        suyo = nodo().value[n]
        if not _es_mapa(suyo):
            escrito = _en_linea(x) if len(x) > 1 else _escalar(x["valor"], suyo.style or "")
            texto = texto[:suyo.start_mark.index] + escrito + texto[_fin(texto, suyo):]
            continue
        for k in DE_UN_VALOR:
            if antes[i].get(k) != x.get(k):
                suyo = nodo().value[n]
                texto = _sacar(texto, suyo, k) if k not in x else _poner(texto, suyo, k, x[k], 2)
    if _lee(texto) != {**datos, lista: esperado}:
        raise ErrorDePerfil(f"«{lista}» {A_MANO}")
    return texto


def _sin_comillas(texto: str) -> str:
    return re.sub(r'"(?:[^"\\]|\\.)*"|\'[^\']*\'', "", texto)
