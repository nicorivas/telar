"""Los módulos para la página y la API: preguntarle algo a uno (`consultar`, una orden suya con `consulta = true`,
aquí o en otra máquina por el bus); los instalados con de dónde vienen y si están activos (también
`telar modulos --json`); los del catálogo, y las acciones (instalar uno del catálogo, actualizar, activar,
desactivar, quitar).

`consultar` lo usan `GET /modulos/<modulo>/<verbo>` (la página) y el nodo (`rpc … modulo`).

Desde la página se instala solo lo de un catálogo revisado (el oficial) o del equipo: uno sin revisar, desde la
terminal (`telar modulos instalar <url>`), donde se ve lo que corre antes de decir que sí.
"""

from __future__ import annotations

import contextlib
import io

from pydantic import BaseModel, ConfigDict, Field

from telar.servicios import ErrorDeServicio

ACCIONES = ("instalar", "actualizar", "activar", "desactivar", "quitar")


class Instalados(BaseModel):
    """`modulos`: [{nombre, activo, carpeta, descripcion, aporta, fuente, version, ref, catalogo, confianza,
    enlazado, instalado, permisos, pide, a_mano, nueva, de_antes}]. `de_antes`: las secciones de su `modulo.toml` que
    están en la forma de antes de una vista («pestana», «app», «resultado»)."""

    model_config = ConfigDict(extra="allow")
    modulos: list[dict] = Field(default_factory=list)


def instalados(ctx, *, con_catalogo: bool = False) -> Instalados:
    """Los activos (los que cargó la configuración) y los apagados; con `con_catalogo`, si el catálogo trae una
    versión distinta de la instalada (`nueva`)."""
    from telar import modulos as mod_modulos

    anotados = mod_modulos.leer_instalados(mod_modulos.ruta_instalados(ctx.config.origen))
    entradas = {}
    if con_catalogo:
        from telar import catalogo

        entradas = {e.nombre: e for e in catalogo.cargar(ctx.config)["entradas"]}
    salida = []
    for m in ctx.config.modulos:
        d = anotados.get(m.nombre, {})
        p = mod_modulos.procedencia(d or None)
        e = entradas.get(m.nombre)
        salida.append({"nombre": m.nombre, "activo": True, "carpeta": str(m.carpeta), "descripcion": m.descripcion,
                       "aporta": m.aporta, "configurar": bool(m.configurar), "de_antes": list(m.de_antes),
                       "fuente": p["fuente"], "version": p["version"], "ref": str(d.get("ref") or ""),
                       "catalogo": str(d.get("catalogo") or ""), "enlazado": p["enlazado"],
                       "instalado": str(d.get("instalado") or ""), "a_mano": not d,
                       "permisos": mod_modulos.permisos_json(m.permisos), "pide": m.pide,
                       "confianza": e.confianza if e else ("" if not d.get("catalogo") else "sin revisar"),
                       "nueva": e.version if (e and d.get("catalogo") and e.version != d.get("ref")) else ""})
    for nombre, d in sorted(anotados.items()):
        if d.get("activo") is not False:
            continue
        p = mod_modulos.procedencia(d)
        salida.append({"nombre": nombre, "activo": False, "carpeta": str(d.get("carpeta") or ""), "descripcion": "",
                       "aporta": [], "de_antes": [], "fuente": p["fuente"], "version": p["version"], "ref": str(d.get("ref") or ""),
                       "catalogo": str(d.get("catalogo") or ""), "enlazado": p["enlazado"],
                       "instalado": str(d.get("instalado") or ""), "a_mano": False, "permisos": None,
                       "pide": [str(x) for x in d.get("pide") or []], "confianza": "", "nueva": ""})
    return Instalados(modulos=salida)


class Catalogo(BaseModel):
    """`disponibles`: [{nombre, descripcion, fuente, version, autor, etiquetas, telar, permisos, catalogo,
    confianza, instalado, le_sirve}], `catalogos` y `problemas`."""

    model_config = ConfigDict(extra="allow")
    disponibles: list[dict] = Field(default_factory=list)
    catalogos: list[dict] = Field(default_factory=list)
    problemas: list[str] = Field(default_factory=list)


def catalogo(ctx, *, forzar: bool = False, buscar: str = "") -> Catalogo:
    from telar import __version__
    from telar import catalogo as mod_catalogo
    from telar import modulos as mod_modulos

    c = mod_catalogo.cargar(ctx.config, forzar=forzar)
    anotados = mod_modulos.leer_instalados(mod_modulos.ruta_instalados(ctx.config.origen))
    hay = {m.nombre for m in ctx.config.modulos} | set(anotados)
    texto = buscar.strip().lower()
    disponibles = []
    for e in c["entradas"]:
        if texto and texto not in " ".join([e.nombre, e.descripcion, *e.etiquetas, e.autor]).lower():
            continue
        disponibles.append({**e.como_json(), "instalado": e.nombre in hay,
                            "le_sirve": mod_catalogo.le_sirve(e, __version__)})
    return Catalogo(disponibles=disponibles, catalogos=c["catalogos"], problemas=c["problemas"])


class Hecho(BaseModel):
    accion: str
    nombre: str
    salida: str = ""
    codigo: int = 0


def hacer(ctx, accion: str, nombre: str) -> Hecho:
    """Lo que hacen los botones de la página. Instalar: solo uno del catálogo oficial o del equipo, y ya con el sí
    (la página mostró antes lo que pide)."""
    from telar import catalogo as mod_catalogo
    from telar.ordenes import modulos as orden

    if accion not in ACCIONES:
        raise ErrorDeServicio(f"«{accion}» no es una acción: {', '.join(ACCIONES)}", 404)
    argv = [accion, nombre]
    if accion == "instalar":
        e = mod_catalogo.buscar(ctx.config, nombre)
        if e is None:
            raise ErrorDeServicio(f"«{nombre}» no está en ningún catálogo", 404)
        if e.confianza == "sin revisar":
            raise ErrorDeServicio(f"«{nombre}» viene de un catálogo sin revisar ({e.catalogo}): instálalo desde la "
                                  f"terminal, donde se ve lo que corre: telar modulos instalar {nombre}", 403)
        argv.append("--si")
    if accion == "quitar":
        argv.append("--si")
    salida = io.StringIO()
    with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(salida):
        codigo = orden.main(argv, ctx)
    texto = salida.getvalue().strip()
    if codigo != 0:
        raise ErrorDeServicio((texto.splitlines() or [f"telar modulos {accion} falló"])[-1].removeprefix("telar: "), 409)
    return Hecho(accion=accion, nombre=nombre, salida=texto, codigo=codigo)


# ── preguntarle algo a un módulo ───────────────────────────────────────────────

def configuracion(ctx, modulo: str):
    """La pantalla de configuración de un módulo (`[configurar]`): la página que imprime su comando, validada como la de
    un bloque, con el entorno del módulo (el de sus órdenes). Su lienzo es de «config:<módulo>»: pide sus consultas sin
    permiso (telar.servicios.lienzos)."""
    from telar import modulos as mod_modulos
    from telar.paginas import correr
    from telar.servicios import Pagina

    m = next((x for x in ctx.config.modulos if x.nombre == modulo), None)
    if m is None:
        raise ErrorDeServicio(f"no hay un módulo «{modulo}» activo", 404)
    if not m.configurar:
        raise ErrorDeServicio(f"el módulo «{modulo}» no trae configuración ([configurar] en su modulo.toml)", 404)
    datos, problema = correr(m.configurar["comando"], f"la configuración de «{modulo}»", mod_modulos.entorno(ctx.config, m))
    if problema:
        raise ErrorDeServicio(problema, 502)
    return Pagina(**datos)


#: la consulta de un módulo que contesta una decisión (`telar contestar`): su `por`, quién contesta, lo fija telar
CONTESTAR = "contestar"


def de_la_persona(config, modulo: str, verbo: str) -> bool:
    """Si esa consulta la decide una persona y tiene que saber quién: `contestar`, o la que edita un entregable suyo
    ([objetos.<tipo>] editar)."""
    from telar import modulos as mod_modulos

    m = mod_modulos.buscar(config, modulo)
    return verbo == CONTESTAR or any(o.get("editar") == verbo for o in (getattr(m, "objetos", None) or {}).values())


def consultar(ctx, modulo: str, verbo: str, params: dict, maquina: str = "", *, plazo: float | None = None,
              por: str = "") -> dict:
    """La consulta `verbo` del módulo `modulo`, aquí o en `maquina` por el bus. Los topes van de adentro hacia afuera
    (docs/contratos.md, «Los topes»): la de otra máquina espera `ESPERA_CONSULTA_OTRA`, menos que lo que se le da a
    una de aquí (`ESPERA_CONSULTA`), para que un módulo que le pregunta a la suya de otra máquina (su consulta de
    aquí, que corre con ese tope) sepa cómo terminó antes de que se le acabe el suyo. `plazo`: lo que le queda a quien
    la pidió por el bus (telar.ordenes.nodo `_modulo`): la de aquí corre hasta ahí, no más.

    `por`: quién contesta o edita, en la consulta `contestar` (docs/contratos.md, «telar contestar») y en la `editar` de un
    objeto (`de_la_persona`). Lo fija quien llama
    dentro de telar, nunca los parámetros: el `por` de `params` se pisa con este, y sin él no se corre (400). A otra
    máquina viaja aparte, fuera de los parámetros, y allá se usa tal cual llegó (`para_otra`)."""
    from telar import bus as mod_bus
    from telar import modulos as mod_modulos

    con_por = de_la_persona(ctx.config, modulo, verbo)
    if con_por:
        if not por:
            raise ErrorDeServicio(f"{modulo} {verbo}: no dice quién contesta (por), y sin eso no se contesta", 400)
        from telar.objetos import fijar_por

        params = fijar_por(dict(params or {}), por, f"{modulo} {verbo}")
    if maquina and mod_bus.hay_bus(ctx.config) and maquina != mod_bus.maquina(ctx.config):
        pedido = {"modulo": modulo, "verbo": verbo, "params": params, **({"por": por} if con_por else {})}
        r = mod_bus.pedir(ctx.config, maquina, "modulo", pedido, espera=mod_modulos.ESPERA_CONSULTA_OTRA)
        if not r.get("ok"):
            # una máquina que no atiende consultas de módulos es como una sin el módulo: 404, no una falla
            raise ErrorDeServicio(r.get("error") or f"{maquina} no pudo", 404 if r.get("sin_servicio") else int(r.get("codigo") or 502))
        return r.get("respuesta") or {}
    config = ctx.config
    if mod_modulos.buscar(config, modulo) is None and getattr(config, "origen", None):
        # instalado después de que arrancó telar serve: se relee la configuración, sin reiniciarlo
        from telar import config as mod_config

        try:
            config = mod_config.cargar(config.origen)
        except mod_config.ErrorDeConfig:
            pass
    espera = mod_modulos.ESPERA_CONSULTA if plazo is None else min(mod_modulos.ESPERA_CONSULTA, plazo)
    if espera < 1:
        raise ErrorDeServicio(f"{modulo} {verbo}: no quedaba plazo para correrla", 504)
    try:
        r = mod_modulos.consultar(config, modulo, verbo, params, espera=espera)
        _numerar(config, modulo, verbo, params)
        return r
    except mod_modulos.ErrorDeConsulta as e:
        raise ErrorDeServicio(str(e), e.codigo) from None
    except mod_modulos.ErrorDeModulo as e:
        texto = str(e)
        raise ErrorDeServicio(texto, 404 if texto.startswith("aquí no está") or "no tiene la consulta" in texto else 502) from None


def _numerar(config, modulo: str, verbo: str, params: dict) -> None:
    """Si `verbo` es una acción de un objeto del módulo, o escribe un campo suyo ([objetos.<tipo>] acciones, y
    `escribir` en sus campos), lo que hizo es un cambio del plural de ese objeto (telar.cambios). Lo que el módulo escribe
    por su cuenta (su orden, su página), lo avisa él con `telar cambio <plural>`."""
    from telar import cambios
    from telar import modulos as mod_modulos

    m = mod_modulos.buscar(config, modulo)
    for tipo, o in (getattr(m, "objetos", None) or {}).items():
        escriben = {*o.get("acciones", ()), *([o["editar"]] if o.get("editar") else []), *(c.escribir for c in o.get("campos", ()) if c.escribir)}
        coleccion = str(o.get("plural") or tipo).lower()
        if verbo in escriben and cambios.COLECCION.fullmatch(coleccion):
            id = str((params or {}).get("id") or "")
            cambios.anotar(config, coleccion, f"{tipo}:{id}" if id else "", verbo)
            return


def para_otra(ctx, pedido: dict, *, plazo: float | None = None) -> dict:
    """Lo que responde el nodo a `modulo`: la respuesta del módulo, o el error con su código. `plazo`: hasta cuándo
    puede correr (lo que le queda al pedido, menos lo que tarda en volver la respuesta); None, el de siempre.

    Un `contestar` (o un `editar`) trae aparte quién contesta (`por`), como lo fijó la máquina que lo pidió: se le pasa al módulo tal
    cual. No se vuelve a calcular aquí (este proceso no corre en el hilo de quien lo pidió) ni se toma de los
    parámetros; sin él, 400 y no se contesta."""
    try:
        params = pedido.get("params") if isinstance(pedido.get("params"), dict) else {}
        por = pedido.get("por") if isinstance(pedido.get("por"), str) else ""
        return {"ok": True, "respuesta": consultar(ctx, str(pedido.get("modulo", "")), str(pedido.get("verbo", "")), params,
                                                   plazo=plazo, por=por.strip())}
    except ErrorDeServicio as e:
        return {"ok": False, "error": str(e), "codigo": e.codigo}
