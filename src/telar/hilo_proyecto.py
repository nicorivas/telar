"""De qué unidad es cada hilo, y cuáles no son de ninguna: lo que muestran la barra, `telar hilos` y `telar doctor`.

    de_todos(ctx, tel)["Faro"]   {"proyecto": {"ruta": "proyectos/faro", "nombre": "Faro", "tipo": "proyecto", "icono": "tabla"},
                                  "sin_proyecto": False}
    sueltos(ctx, tel)            los nombres de los que no son de ninguna, de los no archivados
    de_ruta(ctx, est)            una función: la unidad a la que cae una carpeta o un archivo ("" si a ninguna)

telar.hilo_unidad dice cuál es **el** hilo de una unidad (aquel al que se va al abrirla). Esto dice algo más ancho, a qué
unidad **pertenece** cada uno:

- el vinculado a la carpeta de una unidad del perfil, de cualquier tipo, o a una de adentro (la más honda que la contiene,
  como telar.jerarquia); o al archivo de una idea (telar.productos);
- si no, el que cuelga de uno así: es de la unidad de su padre;
- si no, el que trabaja en una rama que salió de la carpeta de una.

Los demás van **sin proyecto**, salvo los que ya son de alguien o se van solos: el de un agente residente y los suyos (el
que abrió un periódico con `de` o una tarea sin unidad), uno efímero mientras corre y uno archivado.

El de otra máquina que aquí tiene ventana, si aquí no se le sabe una, es como lo dice su foto (`proyecto` y `sin_proyecto` de
cada hilo, telar.espejo): allá se sabe si es efímero o de un agente.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from pathlib import Path, PurePosixPath

#: de una unidad, lo que viaja en la foto y se lee de ella (su mundo no: lo deriva quien la lee, con sus `[mundos]`)
CAMPOS = ("ruta", "nombre", "tipo", "icono")
#: el ícono de una unidad que no va en ningún tipo de la pantalla, y el de una idea (web/iconos.ts)
ICONO, ICONO_IDEA = "tabla", "razonamiento"
#: cuánto vale la lista de unidades: recorrer el repositorio cuesta, y la página pregunta cada pocos segundos. Al cambiar
#: un vínculo se lee de nuevo al tiro
_VALE = 20.0
_UNIDADES: dict[str, tuple[float, tuple, dict, tuple]] = {}
#: documento → (su mtime, el perfil, su nombre, su frontmatter)
_LEIDOS: dict[Path, tuple[int, object, str, dict]] = {}


def _unidades(ctx, vinculos: dict[str, str]) -> tuple[dict, tuple]:
    """(ruta → (arquetipo, documento), los tipos de la pantalla)."""
    from telar import lectura, listas

    clave, firma = str(ctx.config.raiz), (id(ctx.perfil), id(ctx.config.dashboard_listas), tuple(sorted(set(vinculos.values()))))
    cuando, de, unidades, tipos = _UNIDADES.get(clave, (0.0, (), {}, ()))
    if de != firma or time.monotonic() - cuando > _VALE:
        unidades, tipos = lectura.indice(ctx.perfil, ctx.config.raiz), listas.actuales(ctx)
        _UNIDADES[clave] = (time.monotonic(), firma, unidades, tipos)
    return unidades, tipos


def _leido(ctx, ruta: str, arquetipo, documento: Path) -> tuple[str, dict]:
    """(el nombre de la unidad, como en `telar proyectos`, y el frontmatter de su documento)."""
    from telar import lectura
    from telar.ordenes import _comun
    from telar.ordenes.proyectos import frontmatter_de

    try:
        mtime = documento.stat().st_mtime_ns
    except OSError:
        return Path(ruta).name, {}
    antes = _LEIDOS.get(documento)
    if antes is None or antes[0] != mtime or antes[1] is not ctx.perfil:
        ficha = _comun.leer_ficha(documento, arquetipo, _comun.fuente_ficha(ctx.config))
        nombre = lectura.etiqueta(arquetipo.etiqueta, ficha, ctx.perfil.internos) or Path(ruta).name
        antes = _LEIDOS[documento] = (mtime, ctx.perfil, nombre, frontmatter_de(documento))
    return antes[2], antes[3]


def _describir(ctx, ruta: str, unidades: dict, tipos: tuple) -> dict:
    """Una unidad, para mostrarla: su ruta, su nombre, su tipo (el del perfil) y el ícono de su tipo en la pantalla."""
    from telar import listas, productos

    if ruta in unidades:
        arquetipo, documento = unidades[ruta]
        nombre, fm = _leido(ctx, ruta, arquetipo, documento)
        clave = listas.de_tipos(tipos, arquetipo, fm)
        icono = next((x.icono for x in tipos if x.clave == clave), ICONO)
        tipo = arquetipo.nombre
    else:
        producto, id = productos.de_archivo(ctx.config, ruta)
        try:
            nombre = productos.ver(ctx, f"idea:{producto}/{id}")["titulo"]
        except Exception:  # noqa: BLE001 - una idea que no se lee se nombra por su id
            nombre = id
        tipo, icono = "idea", ICONO_IDEA
    return con_mundo(ctx.config, {"ruta": ruta, "nombre": nombre, "tipo": tipo, "icono": icono})


def _cual(config, ruta: str, unidades: dict, agentes: str) -> str:
    """La unidad que es `ruta` (relativa a la raíz) o la más honda que la contiene; "" si ninguna. La raíz solo cuenta si es
    ella misma, y la carpeta de un agente no es un proyecto."""
    from telar import productos

    if not ruta or ruta.startswith(("/", "..")):
        return ""
    if ruta not in unidades and productos.de_archivo(config, ruta) is not None and (Path(config.raiz) / ruta).is_file():
        return ruta
    for r in (ruta, *(p.as_posix() for p in PurePosixPath(ruta).parents if p.as_posix() != ".")):
        if agentes and (r == agentes or PurePosixPath(r).parent.as_posix() == agentes):
            return ""
        if r in unidades:
            return r
    return ""


def de_ruta(ctx, est) -> Callable[[Path], str]:
    """Una función que dice a qué unidad cae una ruta absoluta (ella misma, o la más honda que la contiene), con la misma regla que
    dice de cuál es cada hilo; "" si a ninguna."""
    unidades, _ = _unidades(ctx, est.vinculos())
    agentes = str(getattr(est, "carpeta_agentes", "") or "").strip().strip("/")
    raiz = Path(ctx.config.raiz)
    raices = (raiz, raiz.resolve())

    def de(ruta: Path) -> str:
        for r in raices:
            try:
                relativa = Path(ruta).relative_to(r).as_posix()
            except ValueError:
                continue
            if u := _cual(ctx.config, relativa, unidades, agentes):
                return u
        return ""

    return de


def _de_su_rama(config, lugar: dict | None) -> str:
    """La carpeta, relativa a la raíz, de donde salió el worktree de un hilo con rama; "" si no se sabe."""
    if not lugar or not lugar.get("desde"):
        return ""
    try:
        dentro = Path(str(lugar.get("carpeta") or "")).relative_to(str(lugar.get("ruta") or ""))
    except ValueError:
        dentro = Path()
    try:
        return (Path(str(lugar["desde"])) / dentro).resolve().relative_to(Path(config.raiz).resolve()).as_posix()
    except (ValueError, OSError):
        return ""


def limpio(d) -> dict | None:
    """Una unidad como llega por la red: None si le falta algo o no es texto."""
    if not isinstance(d, dict) or not all(isinstance(d.get(k), str) and d[k] for k in ("ruta", "nombre", "tipo", "icono")):
        return None
    return {k: d[k][:400] for k in CAMPOS}


def con_mundo(config, proyecto: dict | None) -> dict | None:
    """La unidad con su `mundo`, por su carpeta; igual, sin `[mundos]`."""
    from telar import mundos

    if not proyecto or not mundos.declarados(config):
        return proyecto
    return {**proyecto, "mundo": mundos.de_ruta(config, proyecto["ruta"])}


def _de_su_foto(ctx, hilos) -> dict[str, dict]:
    """Lo que dice la foto de su máquina de los que aquí son la ventana de uno de allá."""
    de_otra = {h.nombre: h.remoto for h in hilos if h.remoto and h.remoto != "?"}
    if not de_otra:
        return {}
    from telar import espejo

    salida = {}
    for f in espejo.leer_todos(ctx.config):
        for h in f.get("hilos") or ():
            if de_otra.get(h.get("nombre")) == f.get("nombre") and isinstance(h.get("sin_proyecto"), bool):
                salida[h["nombre"]] = {"proyecto": con_mundo(ctx.config, h.get("proyecto")), "sin_proyecto": h["sin_proyecto"]}
    return salida


def de_todos(ctx, tel) -> dict[str, dict]:
    """hilo → {"proyecto": {ruta, nombre, tipo, icono, mundo?} | None, "sin_proyecto": bool}, de los de `tel`."""
    from telar import efimeros

    est = tel.estado
    if est is None:
        return {}
    vinculos, padres, ramas = est.vinculos(), est.padres_efectivos(), est.ramas()
    unidades, tipos = _unidades(ctx, vinculos)
    agentes = str(getattr(est, "carpeta_agentes", "") or "").strip().strip("/")
    propias: dict[str, str] = {}

    def propia(h: str) -> str:
        if h not in propias:
            propias[h] = _cual(ctx.config, vinculos.get(h, "").strip(), unidades, agentes)
        return propias[h]

    def unidad(h: str) -> str:
        cadena: list[str] = []
        x = h
        while x and x not in cadena:
            if u := propia(x):
                return u
            cadena.append(x)
            x = padres.get(x, "")
        return next((u for x in cadena if (u := _cual(ctx.config, _de_su_rama(ctx.config, ramas.get(x)), unidades, agentes))), "")

    descritas: dict[str, dict] = {}
    de_foto = _de_su_foto(ctx, tel.hilos)
    salida = {}
    for h in tel.hilos:
        u = unidad(h.nombre)
        # lo que se sabe aquí de su vínculo gana (recién vinculado, la foto de allá todavía dice lo de antes)
        if not u and h.nombre in de_foto:
            salida[h.nombre] = de_foto[h.nombre]
            continue
        if u and u not in descritas:
            descritas[u] = _describir(ctx, u, unidades, tipos)
        aparte = h.archivado or h.nombre in tel.de_agente or (tel.vivo(h) and efimeros.es(tel.efimeros.get(h.nombre)))
        salida[h.nombre] = {"proyecto": descritas.get(u), "sin_proyecto": not u and not aparte}
    return salida


def sueltos(ctx, tel) -> list[str]:
    """Los que no son de ninguna unidad, en el orden de la lista."""
    return [h for h, d in de_todos(ctx, tel).items() if d["sin_proyecto"]]
