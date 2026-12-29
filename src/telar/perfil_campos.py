"""Los campos que se cambian, declarados sin abrir el perfil: qué declara cada arquetipo de cada repositorio, y agregar,
cambiar o quitar uno en su `.telar/perfil.yaml` (⚙ proyectos › campos, `GET` y `POST /campos`, `telar campos`;
docs/perfil.md, «Los campos que se cambian»).

    from telar import perfil_campos
    perfil_campos.para_la_configuracion(ctx)                                   # por repositorio y carpeta
    perfil_campos.agregar(ctx, "taller", "charla", "estado", {"tipo": "lista", "valores": ["idea", "dada"]}, version)
    perfil_campos.cambiar(ctx, "taller", "charla", "estado", {"vacio": "sin estado"}, version)
    perfil_campos.quitar(ctx, "taller", "charla", "estado", version, seco=True)      # qué haría, sin escribir

**Escribir** toca solo las líneas de ese campo (telar.perfil_yaml): los comentarios, el orden, las comillas y lo demás
quedan byte a byte. Con la versión que se leyó (409 si el archivo cambió), el candado de los campos y la escritura atómica
de telar.vinetas. Antes, el perfil nuevo entero se lee como lo leería telar (con su `local.yaml` encima): si no se lee, no
se escribe, y se dice por qué.

**Dónde queda.** El perfil es de su repositorio, a veces de un equipo. Se commitea solo ese archivo, cuando pasa la espera
de los campos (telar.campos.commit_de: varios cambios seguidos son un commit, y volver a como estaba, ninguno). **Se sube
solo en el repositorio de la raíz** (o en uno de `[repos]` con `subir = true`), como los campos de una unidad; en los demás
queda commiteado en esta máquina y lo sube la próxima sincronización: cambiarle el perfil a un equipo les cambia las columnas
a todos, y entre medio se puede mirar o deshacer. Si el perfil ya tenía cambios sin commitear, que son de otro, se escribe y
no se commitea. Lo que pasó va en `aviso`, para decirlo tal cual.

**Los valores de un archivo.** Un campo (o las `areas`) que los toma de un YAML del repositorio (telar.vocabularios) los cambia
ahí: `cambiar` con la lista nueva en `valores` toca las líneas de esos valores en ese archivo (telar.perfil_yaml.con_lista) y
no el perfil, con su propia versión y el mismo commit de un solo archivo. Los sinónimos no se cambian ahí, así que renombrar
(`renombra`) no los toca: `huerfanas` dice cuántas unidades siguen diciendo algo que ya no está en la lista. Uno que el
archivo declara `fijo`, porque el código del repositorio lo usa por su nombre, no se quita ni se renombra (403): se ordena, y
se le cambian el nombre con que se lee y la clase.

**Lo que no se hace aquí.** Un campo que manda otra fuente (`manda`) se ve y se quita, pero no se cambia. La orden de
`al_cambiar` se escribe a mano: corre en la máquina de todos. Lo que dice `local.yaml`, las `areas` y `[iniciativas]`
viven en otro lado. Quitar un campo no toca los documentos: lo escrito sigue ahí (`escritas`, cuántos lo dicen).
"""

from __future__ import annotations

import difflib
import subprocess
from collections import Counter
from dataclasses import replace
from pathlib import Path

from telar import campos, perfil_yaml
from telar import perfil as mod_perfil

__all__ = ["COLECCION", "ORDEN", "archivos", "fuentes", "para_la_configuracion", "escrita", "copia", "agregar", "cambiar", "quitar"]

#: las claves que lleva una declaración, en el orden en que se escriben
ORDEN = perfil_yaml.ORDEN

#: la colección de telar.cambios: un perfil cambió, y lo que se lee con él (las columnas, los filtros) se relee
COLECCION = "perfiles"
#: lo que no se declara desde aquí, y por qué
A_MANO = {"al_cambiar": "es una orden que corre al cambiarlo: se escribe a mano en el perfil",
          "capas": "se escribe a mano en el perfil: dice de qué otros campos sale su valor",
          "de_sus_tareas": "se escribe a mano en el perfil: cambia de quién son las tareas",
          "escribir": "es de los campos de un módulo"}


def archivos(config) -> dict[str, Path]:
    """El perfil de cada repositorio: "" el de la raíz, y los de `[repos]` que están adentro. Uno puede no existir."""
    raiz = Path(config.raiz).expanduser()
    salida = {"": Path(getattr(config, "perfil", None) or raiz / mod_perfil.NOMBRE_ARCHIVO).expanduser()}
    for repo in getattr(config, "repos", ()) or ():
        carpeta = mod_perfil.carpeta_de_repo(config, repo)
        # fuera de la raíz no se suma, y la raíz misma ya está (telar.perfil.cargar_todos)
        if carpeta != raiz.resolve() and carpeta.is_relative_to(raiz.resolve()):
            salida[repo.nombre] = Path(repo.perfil).expanduser() if repo.perfil else carpeta / mod_perfil.NOMBRE_ARCHIVO
    return salida


def _nombre(repo: str, archivo: Path) -> str:
    """Cómo se nombra un repositorio: el de `[repos]`, o la carpeta de la raíz."""
    return repo or archivo.parent.parent.name or "la raíz"


def _carpeta(config, repo: str) -> Path:
    """La carpeta de un repositorio: desde ahí van las rutas de su perfil."""
    suyo = next((r for r in getattr(config, "repos", ()) or () if repo and r.nombre == repo), None)
    return mod_perfil.carpeta_de_repo(config, suyo) if suyo else Path(config.raiz).expanduser()


def _elegido(config, repo: str):
    """El perfil que la configuración pide a mano para ese repositorio, si pide uno."""
    return getattr(config, "perfil", None) if not repo else next((r.perfil for r in config.repos if r.nombre == repo), None)


def fuentes(config, repo: str) -> tuple[Path, ...]:
    """Los archivos de ese repositorio de donde su perfil toma valores (telar.vocabularios), estén o no; () si el perfil no se
    lee."""
    elegido = _elegido(config, repo)
    try:
        p = mod_perfil.cargar(_carpeta(config, repo), ruta=Path(elegido).expanduser() if elegido else None)
    except mod_perfil.ErrorDePerfil:
        return ()
    return tuple(dict.fromkeys(f.archivo for f in p.fuentes()))


def _local(config, repo: str, archivo: Path) -> dict:
    """Lo que dice el `local.yaml` de ese repositorio; {} si no hay, o si el perfil es uno elegido a mano (telar.perfil.cargar)."""
    elegido = _elegido(config, repo)
    local = archivo.parent / Path(mod_perfil.NOMBRE_LOCAL).name
    return mod_perfil._yaml(local) if not elegido and local.exists() else {}


def _campos_de(datos: dict, arquetipo: str) -> dict:
    """Los campos que dice un YAML ya leído de ese arquetipo."""
    a = (datos.get("arquetipos") or {}).get(arquetipo)
    suyos = a.get("campos") if isinstance(a, dict) else None
    return suyos if isinstance(suyos, dict) else {}


def _fijo(c: campos.Campo, de: str) -> str:
    """Por qué no se cambia aquí la declaración de un campo; "" si se cambia."""
    return {"areas": "sale de `areas`, en el perfil", "iniciativas": "sale de [iniciativas], en la configuración",
            "local": f"lo dice {mod_perfil.NOMBRE_LOCAL}, solo en esta máquina"}.get(de, "") or (f"lo manda {c.manda}" if c.manda else "")


def para_la_configuracion(ctx) -> list[dict]:
    """Los repositorios, con lo que declara su perfil (`GET /campos`): {repo, nombre, archivo ("" si no tiene perfil), version,
    sube (si lo que se cambie sube solo), carpetas}. Una carpeta es un arquetipo, en el orden del perfil: {arquetipo, ruta
    (desde la raíz), descripcion, unidades (cuántas), lista (la clave del tipo en que va, "" en ninguno), programa,
    estado_propio y plazo_propio (si los declara), campos}. Cada campo, su declaración (telar.campos.declaracion) con su
    `clave`; `de`, de dónde sale: `campos` (el arquetipo), `local`, `areas` o `iniciativas`; y `fijo`, por qué no se cambia
    aquí. Si sus valores salen de un archivo, su `fuente` lleva además la `version` de ese archivo y `se_cambia`, si se cambian
    desde aquí (también los de las `areas`, que por lo demás son fijas), y un valor fijo, `fijo`: por qué, o true. El tipo (`lista`) y la `prioridad` que
    el arquetipo no declara no van: son de telar, iguales en todos."""
    from telar import estado_propio, lectura, listas, vinetas

    config = ctx.config
    cuantas = Counter((a.repo, a.nombre) for a, _ in lectura.indice(ctx.perfil, Path(config.raiz)).values())
    tipos = listas.actuales(ctx)
    salida = []
    for repo, archivo in archivos(config).items():
        hay = archivo.is_file()
        local = _local(config, repo, archivo) if hay else {}
        carpetas = []
        for a in ctx.perfil.arquetipos if hay else ():
            if a.repo != repo:
                continue
            propios = {c.clave for c in a.campos}
            de_local = _campos_de(local, a.nombre)
            suyos = []
            for c in campos.declarados(ctx, a):
                if c.clave in ("lista", "prioridad") and c.clave not in propios:
                    continue
                de = ("local" if c.clave in de_local else "campos") if c.clave in propios else "areas" if c.clave == "area" else "iniciativas"
                fijo = _fijo(c, de)
                suyo = {"clave": c.clave, "de": de, **campos.declaracion(c), **({"fijo": fijo} if fijo else {})}
                if c.tipo == "lista":
                    # la clase que dice, y no la que telar deduce de su nombre: lo que se ve aquí es lo que se vuelve a escribir
                    fijos = {v: porque or True for v, porque in c.fuente.fijos} if c.fuente is not None else {}
                    suyo["valores"] = [{k: v for k, v in (("valor", o.valor), ("nombre", o.nombre), ("clase", o.clase), ("fijo", fijos.get(o.valor))) if v}
                                       for o in c.valores]
                if c.fuente is not None:
                    suyo["fuente"].update(version=_version(c.fuente), se_cambia=not _sin_cambiar(c, local, a.nombre))
                suyos.append(suyo)
            tipo = None if a.fuera_de_listas else listas.de_carpeta(tipos, a.ruta)
            carpetas.append({"arquetipo": a.nombre, "ruta": a.ruta, "descripcion": a.descripcion, "unidades": cuantas[(repo, a.nombre)],
                             "lista": tipo.clave if tipo else "", "programa": a.programa,
                             "estado_propio": estado_propio.campo_de(a) is not None,
                             "plazo_propio": estado_propio.campo_plazo_de(a) is not None, "campos": suyos})
        salida.append({"repo": repo, "nombre": _nombre(repo, archivo), "archivo": str(archivo) if hay else "",
                       "version": campos.version_de(vinetas._leer(archivo)) if hay else "",
                       "sube": hay and campos._subir_en(config, archivo), "carpetas": carpetas})
    return salida


def _version(fuente) -> str:
    from telar import vinetas

    try:
        return campos.version_de(vinetas._leer(fuente.archivo))
    except (OSError, vinetas.ErrorDeVineta):
        return ""


def _sin_cambiar(c: campos.Campo, local: dict, arquetipo: str) -> str:
    """Por qué los valores de un campo, que salen de un archivo, no se cambian desde aquí; "" si se cambian."""
    if c.tipo != "lista":
        return f"es de tipo {c.tipo}: se cambian en {c.fuente.de}"
    if c.manda:
        return f"lo manda {c.manda}"
    if c.clave in _campos_de(local, arquetipo) or (c.clave == "area" and "areas" in local):
        return _fijo(c, "local")
    return f"no se leen ({c.fuente.error})" if c.fuente.error else ""


def escrita(c: campos.Campo) -> dict:
    """Un campo como se escribe en un perfil: solo lo que dice, sin lo que telar resuelve (para copiarlo a otro arquetipo). La
    orden de `al_cambiar` no va: es de ese arquetipo."""
    if c.fuente is not None:
        valores = {"de": c.fuente.de, "lista": c.fuente.lista, **({"excepto": list(c.fuente.excepto)} if c.fuente.excepto else {})}
    else:
        valores = [{k: v for k, v in (("valor", o.valor), ("nombre", o.nombre), ("clase", o.clase)) if v} if o.nombre or o.clase else o.valor
                   for o in c.valores]
    d = {"tipo": c.tipo, "valores": valores, "sinonimos": dict(c.sinonimos), "a": list(c.a), "vacios": list(c.vacios),
         "min": c.min, "max": c.max, "largo": c.largo or None, "abierta": c.abierta, "entero": c.entero,
         **{k: getattr(c, k) for k in ("nombre", "plural", "vacio", "en", "manda", "unidad", "desde", "columna")}}
    return {k: d[k] for k in ORDEN if d[k] is not None and d[k] is not False and d[k] not in ("", [], {})}


def copia(ctx, repo: str, arquetipo: str, clave: str) -> dict:
    """La declaración de ese campo en un arquetipo de ese repositorio, como se escribiría en otro (`escrita`). 404 si no lo
    declara."""
    from telar.servicios import ErrorDeServicio

    otro = next((a for a in ctx.perfil.arquetipos if a.repo == repo and a.nombre == arquetipo), None)
    c = next((c for c in otro.campos if c.clave == clave), None) if otro else None
    if c is None:
        raise ErrorDeServicio(f"«{arquetipo}» no declara un campo «{clave}»: no hay qué copiar", 404)
    return escrita(c)


# ── escribir ──────────────────────────────────────────────────────────────────────────────────────────────────────

def _limpia(declaracion: dict) -> dict:
    """Lo pedido, con lo vacío como None (no va, o se quita). ErrorDeServicio 422 por lo que no se declara aquí."""
    from telar.servicios import ErrorDeServicio

    for k in declaracion:
        if k in A_MANO:
            raise ErrorDeServicio(f"`{k}` {A_MANO[k]}", 422)
        if k not in campos.CLAVES:
            raise ErrorDeServicio(f"un campo no lleva «{k}»: {', '.join(ORDEN)}", 422)
    salida = {}
    for k, v in declaracion.items():
        if isinstance(v, str):
            v = " ".join(v.split())
        salida[k] = None if v is None or v is False or (isinstance(v, (str, list, dict)) and not v) else v
    return salida


def _arquetipo(ctx, repo: str, nombre: str) -> tuple[Path, object]:
    from telar.servicios import ErrorDeServicio

    hay = archivos(ctx.config)
    if repo not in hay:
        raise ErrorDeServicio(f"no hay un repositorio «{repo}» en [repos]: {', '.join(x or '(la raíz)' for x in hay)}", 404)
    archivo = hay[repo]
    if not archivo.is_file():
        raise ErrorDeServicio(f"«{_nombre(repo, archivo)}» no tiene {mod_perfil.NOMBRE_ARCHIVO}: sus carpetas no son unidades", 404)
    suyos = {a.nombre: a for a in ctx.perfil.arquetipos if a.repo == repo}
    if nombre not in suyos:
        raise ErrorDeServicio(f"el perfil de «{_nombre(repo, archivo)}» no declara un arquetipo «{nombre}»: {', '.join(map(str, suyos))}", 404)
    return archivo.resolve(), suyos[nombre]


def _campo(a, clave: str, local: dict) -> campos.Campo:
    from telar.servicios import ErrorDeServicio

    c = next((c for c in a.campos if c.clave == clave), None)
    if c is None:
        hay = ", ".join(x.clave for x in a.campos)
        raise ErrorDeServicio(f"«{a.nombre}» no declara un campo «{clave}»" + (f": {hay}" if hay else " (no declara ninguno)"), 404)
    if clave in _campos_de(local, a.nombre):
        raise ErrorDeServicio(f"«{clave}»: {_fijo(c, 'local')}; se cambia ahí, a mano", 403)
    return c


def escritas(ctx, a, c: campos.Campo) -> int:
    """Cuántas unidades de un arquetipo dicen algo en ese campo."""
    from telar import lectura, vinetas

    n = 0
    for suyo, documento in lectura.indice(ctx.perfil, Path(ctx.config.raiz)).values():
        if (suyo.repo, suyo.nombre) == (a.repo, a.nombre):
            try:
                n += bool(campos.leer_valor(c, vinetas._leer(Path(documento)), arquetipo=suyo)[0])
            except (OSError, vinetas.ErrorDeVineta, ValueError):
                continue
    return n


def _sin_commitear(archivo: Path) -> bool:
    """Si el archivo tiene algo que git no tiene: un cambio de otro a medio hacer, o no está versionado."""
    from telar import git

    repo = git.repositorio(archivo)
    if repo is None:
        return False
    r = subprocess.run(["git", "-C", str(repo), "status", "--porcelain", "--ignored", "--", str(archivo)], capture_output=True, text=True, timeout=10)
    return bool(r.stdout.strip())


def _mensaje(despues: dict):
    """El mensaje del commit desde como estaba el perfil: «perfil: charla: + estado, + plazo; deal: cambia monto»."""
    def mensaje(original: str) -> str:
        import yaml

        antes = yaml.safe_load(original) or {}
        partes = []
        for nombre in despues.get("arquetipos") or {}:
            a, b = _campos_de(antes, nombre), _campos_de(despues, nombre)
            dice = [*(f"+ {k}" for k in b if k not in a), *(f"cambia {k}" for k in b if k in a and a[k] != b[k]), *(f"− {k}" for k in a if k not in b)]
            if dice:
                partes.append(f"{nombre}: {', '.join(dice)}")
        return "perfil, campos: " + ("; ".join(partes) or "los de siempre")
    return mensaje


def _aviso(nombre: str, *, en_git: bool, ajeno: bool, sube: bool, commit: str = "", de: str = "") -> str:
    """Dónde quedó. `de`: en qué archivo, si no es el perfil."""
    quedo = f"quedó en {de or 'el perfil'} de «{nombre}»"
    if not en_git:
        return f"{quedo}, que no está en git"
    if ajeno:
        return f"{quedo}, sin commitear: ya tenía cambios sin commitear, y no los mezclo"
    if commit in ("fallo", "choque", "apartado"):
        return f"{quedo}, y git no lo subió ({commit}): telar lo dice en la franja"
    commiteado = f"queda commiteado en «{nombre}»" + (f" ({de})" if de else "")
    return f"{commiteado}, y sube solo" if sube else f"{commiteado}, en esta máquina: lo sube la próxima sincronización"


def _escribir(ctx, repo: str, arquetipo: str, clave: str, hacer, version: str, **como) -> dict:
    """El cambio `hacer(texto, arquetipo, su local.yaml)` → el texto nuevo, en el perfil de ese repositorio (`_guardar`)."""
    archivo, a = _arquetipo(ctx, repo, arquetipo)
    datos: dict = {}

    def nuevo(texto: str) -> str:
        local = _local(ctx.config, repo, archivo)
        t = hacer(texto, a, local)
        datos.update(mod_perfil._yaml_de(t, archivo))
        mod_perfil.desde_dict(mod_perfil.mezclar(datos, local), origen=archivo, carpeta=_carpeta(ctx.config, repo))
        return t
    return _guardar(ctx, archivo, nuevo, lambda original, _: _mensaje(datos)(original), version,
                    {"repo": repo, "nombre": _nombre(repo, archivo), "arquetipo": arquetipo, "campo": clave}, **como)


def _guardar(ctx, archivo: Path, hacer, mensaje, version: str, que: dict, *, de: str = "", seco: bool = False, diferido: bool = True,
             espera: float | None = None, subir: bool | None = None) -> dict:
    """El cambio `hacer(texto)` → el texto nuevo, en ese archivo, y su commit, con `mensaje(original, nuevo)`. `que`, de qué
    campo es ({repo, nombre, arquetipo, campo}). `de`: su ruta, si no es el perfil. `seco`: qué haría. `diferido`: el commit
    espera (`espera`, de fábrica la de los campos); si no, va ahora. `subir`: en vez de la regla de arriba."""
    from telar import cambios, git, vinetas
    from telar.servicios import ErrorDeServicio

    repo, nombre = que["repo"], que["nombre"]
    with campos._Candado(ctx.config):
        try:
            texto = vinetas._leer(archivo)
            actual = campos.version_de(texto)
            if version and version != actual:
                raise ErrorDeServicio(f"{de or 'el perfil'} de «{nombre}» cambió desde que lo miraste; no escribí nada", 409,
                                      {"version": actual, "quien": campos._quien(archivo)})
            nuevo = hacer(texto)
        except (mod_perfil.ErrorDePerfil, campos.ErrorDeCampos, vinetas.ErrorDeVineta, OSError) as e:
            raise ErrorDeServicio(f"no escribí nada: {e}", 422) from e
        en_git = git.repositorio(archivo) is not None
        sube = en_git and (campos._subir_en(ctx.config, archivo) if subir is None else subir)
        salida = {**que, "archivo": str(archivo), "version": actual,
                  "cambio": nuevo != texto, "seco": seco, "diff": _diff(texto, nuevo, archivo), "sube": sube, "espera": 0}
        if nuevo == texto:
            return {**salida, "aviso": "ya estaba así"}
        ajeno = en_git and str(archivo) not in campos.esperando() and _sin_commitear(archivo)
        if seco:
            return {**salida, "aviso": _aviso(nombre, en_git=en_git, ajeno=ajeno, sube=sube, de=de)}
        try:
            vinetas._guardar(archivo, nuevo)
        except PermissionError as e:
            raise ErrorDeServicio(f"{archivo} es de solo lectura: no lo toco", 403) from e
        except OSError as e:
            raise ErrorDeServicio(f"no pude escribir {archivo}: {e}", 500) from e
        cambios.anotar(ctx.config, COLECCION, f"perfil:{repo}" if repo else "", que["campo"])
        salida["version"] = campos.version_de(nuevo)
        commit = campos.commit_de(ctx.config, archivo, texto, nuevo, lambda original: mensaje(original, nuevo), diferido=diferido, espera=espera, subir=sube) \
            if en_git and not ajeno else {"espera": 0}
        return {**salida, **commit, "aviso": f"volvió a como estaba en «{nombre}»" if commit.get("deshecho")
                else _aviso(nombre, en_git=en_git, ajeno=ajeno, sube=sube, commit=commit.get("commit", ""), de=de)}


def _diff(antes: str, despues: str, archivo: Path) -> str:
    lineas = difflib.unified_diff(antes.splitlines(), despues.splitlines(), archivo.name, archivo.name, lineterm="", n=2)
    return "\n".join(list(lineas)[2:])


def _lector(ctx, repo: str):
    from telar.vocabularios import Lector

    return Lector(_carpeta(ctx.config, repo))


def agregar(ctx, repo: str, arquetipo: str, clave: str, declaracion: dict, version: str = "", **como) -> dict:
    """Declara un campo nuevo en un arquetipo, al final de los suyos. 404 si no hay ese repositorio o ese arquetipo; 409 si el
    perfil cambió desde `version` o ya tiene ese campo; 422 si la declaración no sirve. `como`, lo de `_escribir`. Devuelve lo que quedó: {repo, nombre,
    arquetipo, campo, archivo, version, cambio, seco, diff, sube, espera, aviso, deshecho?, commit?}."""
    from telar.servicios import ErrorDeServicio

    nueva = {k: v for k, v in _limpia(declaracion).items() if v is not None}
    nueva.setdefault("tipo", "texto")
    if nueva.get("en") == f"{{frontmatter:{clave}}}":
        del nueva["en"]
    try:
        c = campos.uno(clave, nueva, clave or "campo", _lector(ctx, repo))
    except campos.ErrorDeCampos as e:
        raise ErrorDeServicio(str(e), 422) from e
    if c.fuente is not None and c.fuente.error:
        raise ErrorDeServicio(f"«{clave}» no tendría valores: {c.fuente.error}", 422)

    def hacer(texto: str, a, local: dict) -> str:
        if any(c.clave == clave for c in a.campos):
            raise ErrorDeServicio(f"«{arquetipo}» ya declara un campo «{clave}»", 409)
        if clave in a.ignorados:
            raise ErrorDeServicio(f"«{arquetipo}» ya declara «{clave}», con algo que este telar no conoce: actualiza telar, o corrígelo a "
                                  "mano en su perfil", 409)
        if clave in a.apagados:
            raise ErrorDeServicio(f"«{arquetipo}» tiene apagado «{clave}» (`{clave}: false`): se saca a mano de su perfil", 409)
        return perfil_yaml.con_campo(texto, arquetipo, clave, nueva)
    return _escribir(ctx, repo, arquetipo, clave, hacer, version, **como)


def cambiar(ctx, repo: str, arquetipo: str, clave: str, cambios: dict, version: str = "", *, renombra: dict | None = None,
            **como) -> dict:
    """Cambia unas claves de la declaración de un campo (vacía, la quita), y nada más. Un valor que se quita de una lista se
    lleva sus sinónimos. 403 si lo manda otra fuente o lo dice `local.yaml`; lo demás, como `agregar`. La lista nueva de unos
    valores que salen de un archivo se escribe en ese archivo (`_cambiar_fuente`), y `version` es la suya; `renombra`, cuál de
    los de antes es cada uno que cambió de nombre."""
    from telar.servicios import ErrorDeServicio

    _, suyo = _arquetipo(ctx, repo, arquetipo)
    con_fuente = next((c for c in campos.declarados(ctx, suyo) if c.clave == clave and c.fuente is not None), None)
    if con_fuente is not None and isinstance(cambios.get("valores"), (list, tuple)):
        if set(cambios) != {"valores"}:
            raise ErrorDeServicio(f"los valores de «{clave}» se escriben en {con_fuente.fuente.de} y lo demás en el perfil: "
                                  "cámbialos por separado", 422)
        return _cambiar_fuente(ctx, repo, arquetipo, con_fuente, list(cambios["valores"]), renombra or {}, version, **como)
    if renombra:
        raise ErrorDeServicio(f"`renombra` es para unos valores que salen de un archivo, y los de «{clave}» no", 422)
    pedidos = _limpia(cambios)
    if pedidos.get("en") == f"{{frontmatter:{clave}}}":
        pedidos["en"] = None

    def hacer(texto: str, a, local: dict) -> str:
        c = _campo(a, clave, local)
        if c.manda:
            raise ErrorDeServicio(f"«{clave}» lo manda {c.manda}: aquí se ve, y se puede quitar, pero no se cambia", 403)
        try:
            if isinstance(pedidos.get("valores"), dict):
                fuente, opciones = _lector(ctx, repo).leer(pedidos["valores"], "valores")
                if fuente.error:
                    raise campos.ErrorDeCampos(f"«{clave}» quedaría sin valores: {fuente.error}")
            else:
                opciones = campos._opciones(pedidos.get("valores"), "valores")
        except campos.ErrorDeCampos as e:
            raise ErrorDeServicio(str(e), 422) from e
        if "valores" in pedidos and "sinonimos" not in pedidos and c.sinonimos:
            quedan = {campos._norma(o.valor) for o in opciones}
            pedidos["sinonimos"] = {de: v for de, v in c.sinonimos if campos._norma(v) in quedan} or None
        return perfil_yaml.con_cambios(texto, arquetipo, clave, pedidos)
    return _escribir(ctx, repo, arquetipo, clave, hacer, version, **como)


def _cambiar_fuente(ctx, repo: str, arquetipo: str, c: campos.Campo, valores: list, renombra: dict, version: str, **como) -> dict:
    """Los valores nuevos de un campo que los toma de un archivo del repositorio, en ese archivo y nada más. Lo de `_guardar`,
    y `huerfanas`: cuántas unidades dicen algo que estaba en la lista y ya no."""
    from telar import vocabularios
    from telar.servicios import ErrorDeServicio

    perfil, _ = _arquetipo(ctx, repo, arquetipo)
    nombre, f = _nombre(repo, perfil), c.fuente
    porque = _sin_cambiar(c, _local(ctx.config, repo, perfil), arquetipo)
    if porque:
        raise ErrorDeServicio(f"los valores de «{c.clave}» no se cambian aquí: {porque}", 422 if f.error else 403)
    try:
        nuevas = campos._opciones(valores, "valores")
    except campos.ErrorDeCampos as e:
        raise ErrorDeServicio(str(e), 422) from e
    if not nuevas:
        raise ErrorDeServicio(f"«{f.lista}», en {f.de}, quedaría sin valores, y la usan más que telar: bórrala a mano", 422)

    fuera = {campos._norma(x) for x in f.excepto}
    tapado = next((o.valor for o in nuevas if campos._norma(o.valor) in fuera), "")
    if tapado:
        raise ErrorDeServicio(f"«{tapado}» ya está entre los que «{c.clave}» deja afuera (`excepto`, en el perfil): se quita de ahí", 422)
    textos: list[str] = []

    def hacer(texto: str) -> str:
        # con sus letras exactas: así lo nombran los scripts. Uno que este campo no ofrece (`excepto`) sigue en la lista
        quedan = {o.valor for o in nuevas}
        for v, por in vocabularios.fijos(texto, f.lista).items():
            if v not in quedan and campos._norma(v) not in fuera:
                raise ErrorDeServicio(f"«{v}» es fijo en {f.de}{f' ({por})' if por else ''}: no se quita ni se renombra desde telar; "
                                      "no escribí nada", 403)
        t = perfil_yaml.con_lista(texto, f.lista, [{"valor": o.valor, "nombre": o.nombre, "clase": o.clase} for o in nuevas], renombra, f.excepto)
        textos[:] = [texto, t]
        if vocabularios.leer(t, f.lista, f.excepto)[0] != nuevas:
            raise mod_perfil.ErrorDePerfil(f"«{f.lista}» no se releería igual: cámbiala a mano, en {f.de}")
        return t

    def mensaje(original: str, nuevo: str) -> str:
        a, b = (vocabularios.leer(x, f.lista)[0] for x in (original, nuevo))
        de_a, de_b = {o.valor: o for o in a}, {o.valor: o for o in b}
        dice = [*(f"+ {k}" for k in de_b if k not in de_a), *(f"cambia {k}" for k in de_b if k in de_a and de_a[k] != de_b[k]),
                *(f"− {k}" for k in de_a if k not in de_b)]
        return f"{f.archivo.name}, {f.lista}: {', '.join(dice) or 'otro orden'}"
    r = _guardar(ctx, f.archivo, hacer, mensaje, version, {"repo": repo, "nombre": nombre, "arquetipo": arquetipo, "campo": c.clave},
                 de=f.de, **como)
    n = _huerfanas(ctx, f, *textos) if r["cambio"] else 0
    if n:
        r["aviso"] += f" · {'1 documento dice' if n == 1 else f'{n} documentos dicen'} algo que ya no está en la lista, y no se toca{'' if n == 1 else 'n'}"
    return {**r, "huerfanas": n}


def _huerfanas(ctx, fuente, antes: str, ahora: str) -> int:
    """Cuántas unidades dicen, en un campo que toma sus valores de esa lista, algo que valía y ya no. `antes` y `ahora`, el
    texto del archivo."""
    from telar import lectura, vinetas, vocabularios

    def suyos(c, texto: str):
        valores, sinonimos = vocabularios.leer(texto, c.fuente.lista)
        return replace(c, valores=valores, fuente=replace(c.fuente, sinonimos=sinonimos))

    if {campos._norma(o.valor) for o in vocabularios.leer(antes, fuente.lista)[0]} \
            <= {campos._norma(o.valor) for o in vocabularios.leer(ahora, fuente.lista)[0]}:
        return 0
    n = 0
    for a, documento in lectura.indice(ctx.perfil, Path(ctx.config.raiz)).values():
        for c in campos.declarados(ctx, a):
            if c.fuente is None or c.fuente.misma != fuente.misma:
                continue
            try:
                dice = campos.leer_valor(c, vinetas._leer(Path(documento)), arquetipo=a)[0]
            except (OSError, vinetas.ErrorDeVineta, ValueError):
                continue
            if dice and campos.opcion_de(suyos(c, antes), dice) and not campos.opcion_de(suyos(c, ahora), dice):
                n += 1
                break
    return n


def quitar(ctx, repo: str, arquetipo: str, clave: str, version: str = "", **como) -> dict:
    """Quita un campo de un arquetipo. Los documentos no se tocan: `escritas` dice cuántos siguen diciéndolo."""
    n = 0

    def hacer(texto: str, a, local: dict) -> str:
        nonlocal n
        n = escritas(ctx, a, _campo(a, clave, local))
        return perfil_yaml.sin_campo(texto, arquetipo, clave)
    r = _escribir(ctx, repo, arquetipo, clave, hacer, version, **como)
    return {**r, "escritas": n}
