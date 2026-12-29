"""Las unidades del repositorio (proyectos, áreas, clientes…) y si tienen hilo (telar.ordenes.proyectos).

    from telar.servicios import proyectos
    r = proyectos.lista(ctx)

Lo usan `telar proyectos --json` y `GET /proyectos`; cambiar el estado de una iniciativa (`cambiar_estado`),
`telar proyectos estado` y `POST /proyectos/estado`.
"""

from __future__ import annotations

from datetime import date
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field


class Proyecto(BaseModel):
    """Una unidad, con los campos de docs/contratos.md («telar proyectos --json»), tal cual."""

    model_config = ConfigDict(extra="allow")


class Proyectos(BaseModel):
    raiz: str
    proyectos: list[Proyecto] = Field(default_factory=list)
    #: las áreas en el orden en que se muestran (`areas` del perfil)
    areas: list[str] = Field(default_factory=list)
    #: los tipos de la pantalla (telar.listas), en el orden de sus pestañas: {clave, nombre, icono, forma}; cada unidad dice
    #: el suyo en `lista`. Vacío: los dicen los modos
    listas: list[dict] = Field(default_factory=list)
    #: las fuentes de fechas que no contestaron al buscar los plazos: «nombre: por qué»
    fallas: list[str] = Field(default_factory=list)
    #: el vocabulario de estados de las iniciativas (`[iniciativas]`, telar.iniciativas.para_la_pagina): `estados`,
    #: `sinonimos`, `clases` y `fuentes`
    iniciativas: dict = Field(default_factory=dict)
    #: los campos que se cambian en las unidades de cada arquetipo que los tiene (telar.campos.por_tipo): arquetipo →
    #: {campo: su declaración, con las personas ya resueltas}; cada una de esas unidades lleva `version`, `valores` (lo
    #: que dice cada campo), `capas` (de dónde sale lo de uno en capas: telar.capas) y `bloqueados` (el porqué de los que no se
    #: cambian en ella)
    campos: dict = Field(default_factory=dict)
    #: los programas (telar.programas): unidades que juntan proyectos y no son uno, aparte de `proyectos` (no van en la
    #: lista, ni en la tabla, ni en sus cuentas): {ruta, direccion, clave (lo que escribe un proyecto que es suyo), nombre,
    #: arquetipo}
    programas: list[dict] = Field(default_factory=list)


#: cuál plazo gana si una unidad trae varios: el que está en curso, después el que viene, después el que terminó
_RANGO = {"en-curso": 0, "pendiente": 1, "hecho": 2, "cancelado": 3}


#: lo próximo de una unidad que se muestra en su fila (`proximos`): su clase de `telar fechas` → la clave
#: con que va. Un evento es un día de su cronograma (una reunión, un taller, un kickoff: lo que su documento fecha en un
#: solo día); una sesión, una clase de un curso (un calendario de cursos, ligado al proyecto por su mapa)
_PROXIMOS = {"evento": "reunion", "sesion": "clase"}


def _sin_enlaces(texto: str) -> str:
    """Un título en texto: un enlace de markdown, su texto; sin negritas."""
    import re

    return re.sub(r"\s+", " ", re.sub(r"\*\*|__", "", re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", texto))).strip()


def plazos(ctx, proximos: dict[str, dict] | None = None, sin_cerrar: dict[str, list[dict]] | None = None, *,
           vienen: dict[str, list[dict]] | None = None, hoy: date | None = None) -> tuple[dict[str, dict], list[str]]:
    """El plazo de cada unidad (`telar fechas`, clase `plazo`): ruta → {inicio, fin, estado, etapa, avance, aviso,
    fuente, enlace}, y las fuentes que fallaron. Sin las tareas de los proveedores: un plazo no es una tarea, y
    preguntarles demora. Con `proximos`, de la misma lectura, lo que viene de cada una (`_PROXIMOS`): ruta →
    {reunion, clase}, cada una {inicio, hora, titulo, responsable}, la primera desde `hoy` que no está hecha ni
    cancelada. Con `sin_cerrar`, lo que pasó y nadie cerró (telar.sin_cerrar): ruta → [{inicio, fin, titulo, clase, fuente,
    enlace}], lo más reciente primero. Con `vienen`, los hitos de los próximos días (telar.cobertura): ruta → [{id, inicio, hora,
    titulo, clase, fuente, enlace, tarea}], `tarea` la que lo prepara, o vacía."""
    from telar import cobertura
    from telar.servicios import fechas

    r = fechas.lista(ctx, tareas=False)
    salida: dict[str, dict] = {}
    desde = (hoy or date.today()).isoformat()
    todas = [f.model_dump() for f in r.fechas]
    if vienen is not None:
        for ruta, suyas in cobertura.vienen(todas, hoy=hoy).items():
            vienen[ruta] = [{**{k: str(d.get(k) or "") for k in ("id", "inicio", "hora", "clase", "fuente", "enlace")},
                             "titulo": _sin_enlaces(str(d.get("titulo") or "")), "tarea": d.get("preparada_por") or ""} for d in suyas]
    for d in todas:
        if proximos is not None and d.get("proyecto") and (k := _PROXIMOS.get(d.get("clase", ""))) \
                and d.get("estado") not in ("hecho", "cancelado") and str(d.get("inicio") or "") >= desde:
            ya = proximos.setdefault(d["proyecto"], {}).get(k)
            if ya is None or (d["inicio"], d.get("hora") or "99") < (ya["inicio"], ya["hora"] or "99"):
                proximos[d["proyecto"]][k] = {"inicio": d["inicio"], "hora": d.get("hora") or "",
                                              "titulo": _sin_enlaces(str(d.get("titulo") or "")),
                                              "responsable": str(d.get("responsable") or "")}
        if sin_cerrar is not None and d.get("sin_cerrar") and d.get("proyecto"):
            sin_cerrar.setdefault(d["proyecto"], []).insert(0, {
                **{k: str(d.get(k) or "") for k in ("inicio", "fin", "clase", "fuente", "enlace")},
                "titulo": _sin_enlaces(str(d.get("titulo") or ""))})
        if d.get("clase") != "plazo" or not d.get("proyecto"):
            continue
        actual = salida.get(d["proyecto"])
        clave = (_RANGO.get(d.get("estado", ""), 9), -date.fromisoformat(d["fin"]).toordinal())
        if actual is None or clave < (_RANGO.get(actual["estado"], 9), -date.fromisoformat(actual["fin"]).toordinal()):
            salida[d["proyecto"]] = {k: d.get(k) for k in ("inicio", "fin", "estado", "etapa", "avance", "aviso",
                                                            "aviso_fuente", "fin_fuente", "plazo_propio", "fuente", "enlace") if k in d}
    return salida, list(r.fallas)


def lista(ctx, *, con_campos: bool = True, con_programas: bool = False, solo: tuple[str, ...] = ()) -> Proyectos:
    """Las unidades, con su plazo, su mundo y (con `con_campos`) lo que se cambia en ellas (telar.campos.por_tipo). Los
    programas (telar.programas) van aparte, en `programas`; con `con_programas`, también entre las unidades (los objetos `proyecto:`, que siguen siéndolo). Con `solo` (direcciones, `proyecto:<ruta>`), esas unidades y nada más, iguales a como
    van en la lista entera: la que no viene ya no es una unidad. En `campos`, entonces, solo los de sus arquetipos."""
    from telar import objetos
    from telar.ordenes import _comun
    from telar.ordenes.proyectos import listar

    tel = _comun.tejer(ctx, con_ficha=False)
    # de la misma lectura de fechas, lo próximo de cada una: su próxima reunión y su próxima clase (las columnas de la
    # página), lo que pasó y nadie cerró, y lo que viene, con quién lo prepara
    proximos: dict[str, dict] = {}
    pasadas: dict[str, list[dict]] = {}
    vienen: dict[str, list[dict]] = {}
    try:
        de_cada, fallas = plazos(ctx, proximos, pasadas, vienen=vienen)
    except Exception as e:  # noqa: BLE001 - sin plazos la lista sirve igual; se dice por qué
        de_cada, fallas = {}, [f"fechas: {type(e).__name__}: {e}"]
    # con su plazo, y su estado propio con lo que dice su plazo (telar.estado_propio)
    unidades = listar(ctx, tel, de_cada, {objetos.leer(d).id for d in solo} if solo else None)
    for u in unidades:
        if u["ruta"] in proximos:
            u["proximos"] = proximos[u["ruta"]]
        if u["ruta"] in pasadas:
            u["sin_cerrar"] = pasadas[u["ruta"]]
        if u["ruta"] in vienen:
            u["vienen"] = vienen[u["ruta"]]
    # los programas van aparte: juntan proyectos, no son uno (telar.programas)
    hay_programas = any(a.programa for a in ctx.perfil.arquetipos)
    if not con_programas:
        unidades = [u for u in unidades if not u.get("fuera_de_listas")]
    from telar import mundos

    hay_mundos = bool(mundos.declarados(ctx.config))
    from telar import campos, iniciativas, listas, productos

    try:
        de_producto = productos.tipos_por_carpeta(ctx)
    except Exception as e:  # noqa: BLE001 - sin los tipos de producto la lista sirve igual; se dice por qué
        de_producto = {}
        fallas.append(f"productos: {type(e).__name__}: {e}")
    # el tipo de producto de cada una que es la ficha de un producto (`producto`: «servicios»): sin listas declaradas, va
    # en el tipo «productos» (telar.listas.derivadas); y es la columna y el grupo de fábrica de ese tipo. Solo se recorren
    # las carpetas de esos arquetipos
    if de_producto:
        rutas, raiz = {u["ruta"]: u for u in unidades}, Path(ctx.config.raiz)
        for a in ctx.perfil.arquetipos:
            if a.ruta not in de_producto:
                continue
            for documento in a.documentos(raiz):
                unidad = a.carpeta_de(documento) if a.por_carpeta else documento
                try:
                    u = rutas.get(unidad.relative_to(raiz).as_posix())
                except ValueError:  # pragma: no cover - el glob no sale de la raíz
                    continue
                if u is not None:
                    u["producto"] = de_producto[a.ruta]
    from telar import tareas_de_carpeta

    # las que no pueden tener tareas en su carpeta, con el porqué: a ellas no se muda ninguna, y la página lo dice antes
    sin_tareas = tareas_de_carpeta.sin_tareas(ctx.config, [u["ruta"] for u in unidades])
    for u in unidades:
        if u["ruta"] in sin_tareas:
            u["sin_tareas"] = sin_tareas[u["ruta"]]
        # su mundo, por su carpeta (con `[mundos]`): la página muestra los del mundo puesto
        if hay_mundos:
            u["mundo"] = mundos.de_ruta(ctx.config, u["ruta"])

    por_tipo = {}
    if con_campos:
        try:
            por_tipo = campos.por_tipo(ctx, unidades)
        except Exception as e:  # noqa: BLE001 - sin campos la lista sirve igual (de solo lectura); se dice por qué
            fallas.append(f"campos: {type(e).__name__}: {e}")
    progs = []
    if hay_programas:
        from telar import programas

        progs = [{k: v for k, v in p.items() if k != "sinonimos"} for p in programas.de(ctx)]
    return Proyectos(raiz=str(ctx.config.raiz), proyectos=unidades, areas=list(ctx.perfil.areas), fallas=fallas,
                     listas=listas.para_la_pagina(ctx.config),
                     iniciativas=iniciativas.para_la_pagina(ctx.config.iniciativas), campos=por_tipo, programas=progs)


class EstadoCambiado(BaseModel):
    """Lo que quedó al cambiar el estado de una iniciativa: su ficha (relativa a la raíz), el estado de antes y el de
    ahora, desde cuándo, y si se escribió (`cambio`: False si ya estaba en ese estado, contando sus sinónimos)."""

    ruta: str
    archivo: str
    estado: str
    estado_desde: str
    antes: str
    cambio: bool


def cambiar_estado(ctx, ruta: str, estado: str, *, hoy: date | None = None) -> EstadoCambiado:
    """Cambia el estado de una iniciativa en su ficha: `estado:` y `estado_desde:` (hoy) de su frontmatter, y nada más
    del archivo, sin commitear (telar.iniciativas). Solo uno del vocabulario (`[iniciativas] estados`, o un sinónimo:
    se escribe el suyo), solo en una iniciativa (telar.listas), y no en una de fuente externa (su ficha
    dice `estado_fuente:`): esa la manda la otra fuente. `estado_nota:` y `estado_fuente:` no se tocan. Si ya estaba en
    ese estado, no se escribe nada."""
    from telar import cambios, iniciativas, lectura, listas
    from telar.ordenes.proyectos import frontmatter_de
    from telar.servicios import ErrorDeServicio

    ini = ctx.config.iniciativas
    if not ini.estados:
        raise ErrorDeServicio("no hay un vocabulario de estados: [iniciativas] estados, en la configuración", 422)
    relativa = ruta.strip().strip("/")
    unidades = lectura.indice(ctx.perfil, ctx.config.raiz)
    if relativa not in unidades:
        raise ErrorDeServicio(f"«{ruta}» no es una unidad del perfil", 404)
    arquetipo, documento = unidades[relativa]
    fm = frontmatter_de(Path(documento)) if Path(documento).is_file() else {}
    if not listas.es_iniciativa(ctx.config, arquetipo, fm):
        raise ErrorDeServicio(f"«{relativa}» es un {arquetipo.nombre}, no una iniciativa: su tipo (⚙ proyectos) no se muestra "
                              "como las iniciativas", 422)
    if not Path(documento).is_file():
        raise ErrorDeServicio(f"«{relativa}» no tiene su ficha ({Path(documento).name})", 404)
    fuente = iniciativas.fuente(ini, fm)
    if fuente:
        raise ErrorDeServicio(f"el estado de «{relativa}» lo manda {fuente} (estado_fuente: {fm.get('estado_fuente')}): "
                              "se cambia allá, no aquí", 409)
    nuevo = iniciativas.del_vocabulario(ini, estado)
    if nuevo is None:
        raise ErrorDeServicio(f"«{estado}» no es un estado de las iniciativas: {', '.join(ini.estados)}", 422)
    raiz, doc = Path(ctx.config.raiz).resolve(), Path(documento).resolve()
    archivo = doc.relative_to(raiz).as_posix() if doc.is_relative_to(raiz) else str(doc)
    escrito = fm.get("estado", "")
    if escrito and iniciativas.canonico(ini, escrito)[0] == nuevo:
        return EstadoCambiado(ruta=relativa, archivo=archivo, estado=nuevo, estado_desde=fm.get("estado_desde", ""),
                              antes=escrito, cambio=False)
    desde = (hoy or date.today()).isoformat()
    try:
        antes = iniciativas.escribir_estado(Path(documento), nuevo, desde)
    except iniciativas.ErrorDeEstado as e:
        raise ErrorDeServicio(f"{archivo}: {e}", 422) from e
    except PermissionError as e:
        raise ErrorDeServicio(f"{archivo}: es de solo lectura: no lo toco", 409) from e
    cambios.anotar(ctx.config, "proyectos", f"proyecto:{relativa}", "estado")
    return EstadoCambiado(ruta=relativa, archivo=archivo, estado=nuevo, estado_desde=desde, antes=antes, cambio=True)
