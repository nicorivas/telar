"""Lo que la página de un módulo (un lienzo, aislado y sin red) le pide a telar que haga por ella.

    from telar.servicios import lienzos
    lienzos.pedir(ctx, "bloque:gantt", "fecha", {"id": "…", "inicio": "2026-11-20"})

Un lienzo llama `window.lienzo.pedir(orden, datos)`; la página lo manda aquí (`POST /lienzo/pedir`) con de dónde vino
(`bloque:<clave>` o `app:<clave>`). telar lo corre solo si: (1) ese lienzo es de un módulo, (2) el módulo declaró la
orden en su `[permisos] ordenes`, y (3) la persona se la concedió (telar.concesiones). Si falta la concesión, un 403
con `permiso` dice qué preguntar; la página pregunta y la anota (`POST /permisos`). Lo que se puede pedir así está en
`ORDENES`: una a una, a medida que hagan falta.

`campo` cambia un campo editable de un objeto (telar.campos), como la página: con la versión que se leyó, y si cambió,
el 409 con lo que dice ahora (la página se lo pasa al lienzo en el error: `codigo` y `cuerpo`).

Aparte, `consulta`: el lienzo le pregunta a **su propio módulo** una de sus consultas (`[ordenes.<verbo>]` con
`consulta = true`), `pedir("consulta", {"verbo": "leer", "params": {…}})`. No pide permiso: es el mismo código del
módulo que ya dibujó la página, que lee o cambia lo suyo (su estado, no tus documentos: eso son las órdenes de telar de
`ORDENES`, que sí lo piden). Así una página carga lo que no cabía al dibujarla (los mensajes de un chat, una
búsqueda) o guarda lo que se elige en ella (la etiqueta de un chat).

Lo que solo muestra no llega aquí: `menu` (el menú de una entidad) y `abrir` (abrirla en la página, como un clic en un
enlace a su dirección) los atiende la página sola, sin permiso (pagina/src/vistas/dashboard/pedidos-locales.ts).
"""

from __future__ import annotations

from datetime import date

from pydantic import BaseModel


class Pedido(BaseModel):
    origen: str
    orden: str
    datos: dict = {}


class Concesion(BaseModel):
    modulo: str
    orden: str
    decision: str


def _fecha(ctx, d: dict) -> dict:
    from telar.servicios import fechas

    dia = lambda k: date.fromisoformat(str(d[k])) if d.get(k) else None  # noqa: E731
    return fechas.escribir(ctx, str(d.get("id", "")), inicio=dia("inicio"), fin=dia("fin"),
                           version=str(d.get("version") or "")).model_dump(mode="json")


def _idea(ctx, d: dict) -> dict:
    """Crear una idea (con `producto` y `titulo`) o cambiar una (con `direccion` y sus `campos`): telar.productos."""
    from telar import productos
    from telar.servicios import ErrorDeServicio

    campos = {str(k): str(v) for k, v in (d.get("campos") or {}).items()}
    try:
        if d.get("accion") == "tarea":
            return productos.nueva_tarea(ctx, str(d.get("direccion") or ""), str(d.get("titulo") or ""),
                                         vence=str(d.get("vence") or ""), mas=campos)
        if d.get("direccion"):
            return productos.cambiar(ctx, str(d["direccion"]), campos, version=str(d.get("version") or "") or None,
                                     nota=str(d.get("nota") or ""))
        return productos.crear(ctx, str(d.get("producto") or ""), str(d.get("titulo") or ""), campos, str(d.get("texto") or ""))
    except productos.ErrorDeProductos as e:
        raise ErrorDeServicio(str(e), e.codigo, e.datos) from e


def _campo(ctx, d: dict) -> dict:
    """Cambiar un campo de un objeto, como `POST /objetos/<dirección>/campos/<campo>` (telar.campos): `{direccion, campo,
    valor, version}`. El commit espera a que se cierre la ventana de deshacer, como desde la página."""
    from telar import objetos

    return objetos.cambiar(ctx, str(d.get("direccion") or ""), str(d.get("campo") or ""), d.get("valor"),
                           str(d.get("version") or ""), diferido=True).model_dump(mode="json")


#: lo que un lienzo puede pedir: la orden (como se declara en `[permisos] ordenes`) → qué hace y en palabras
ORDENES = {
    "campo": (_campo, "cambiar los campos de tus proyectos, productos e ideas donde se ven (su estado, quién los lleva, su "
                      "plazo): esa línea de su documento, con su commit al rato (telar objeto … campo)"),
    "fecha": (_fecha, "cambiar fechas donde viven: las celdas de los cronogramas en tus documentos, la fecha de tus "
                      "tareas (telar fecha)"),
    "idea": (_idea, "crear y mover las ideas de tus productos (un archivo por idea en la carpeta de cada producto), "
                    "y abrir tareas desde ellas (telar productos)"),
}

#: lo que un lienzo pide y atiende la página, sin el servidor ni permiso (solo muestra)
DE_LA_PAGINA = ("menu", "abrir")


def modulo_de(ctx, origen: str):
    """El módulo que dibujó ese lienzo: el que trae esa pestaña («bloque:<clave>»), esa app («app:<clave>») o esa pantalla
    de configuración («config:<módulo>»). None si no es de un módulo."""
    from telar import modulos as mod_modulos

    tipo, _, clave = origen.partition(":")
    if tipo == "config":
        return next((m for m in getattr(ctx.config, "modulos", ()) if m.nombre == clave and m.configurar), None)
    aparece = {"bloque": "pestana", "app": "apps"}.get(tipo)
    return mod_modulos.vista_de(ctx.config, clave, aparece) if aparece else None


def _consulta(ctx, m, datos: dict) -> dict:
    """Una consulta del módulo mismo del lienzo: `{"verbo": …, "params": {…}}`."""
    from telar.servicios import ErrorDeServicio
    from telar.servicios import modulos as servicio_modulos

    verbo = str((datos or {}).get("verbo") or "")
    params = (datos or {}).get("params") or {}
    o = m.ordenes.get(verbo)
    if o is None or not o["consulta"]:
        raise ErrorDeServicio(f"el módulo «{m.nombre}» no tiene la consulta «{verbo}»", 404)
    if not isinstance(params, dict):
        raise ErrorDeServicio("los parámetros de una consulta van en un objeto", 422)
    # el lienzo es la página de la persona: si contesta, contesta ella (el `por` de sus params no cuenta)
    return servicio_modulos.consultar(ctx, m.nombre, verbo, params, por="persona")


def pedir(ctx, origen: str, orden: str, datos: dict) -> dict:
    from telar import concesiones
    from telar.servicios import ErrorDeServicio

    if orden == "consulta":
        m = modulo_de(ctx, origen)
        if m is None:
            raise ErrorDeServicio(f"{origen}: no es la página de un módulo; solo un módulo consulta lo suyo", 403)
        return {"orden": orden, "datos": _consulta(ctx, m, datos)}
    if orden in DE_LA_PAGINA:
        raise ErrorDeServicio(f"«{orden}» lo atiende la página, no telar: window.lienzo.pedir(\"{orden}\", {{direccion}})", 400)
    if orden not in ORDENES:
        raise ErrorDeServicio(f"un lienzo no puede pedir «{orden}» (puede: {', '.join(sorted(ORDENES))})", 400)
    m = modulo_de(ctx, origen)
    if m is None:
        raise ErrorDeServicio(f"{origen}: no es la página de un módulo; solo un módulo puede pedir órdenes", 403)
    declaradas = (m.permisos or {}).get("ordenes", ())
    if orden not in declaradas:
        raise ErrorDeServicio(f"el módulo «{m.nombre}» no declara «{orden}» en su [permisos] ordenes", 403)
    decision = concesiones.decision(ctx.config, m.nombre, orden)
    if decision != "concedido":
        if not decision:
            # nadie la contestó: espera a la persona como decisión (concesion:<módulo>/<orden>), aunque se cierre la página
            concesiones.pedir(ctx.config, m.nombre, orden, origen, ORDENES[orden][1])
        raise ErrorDeServicio(
            f"el módulo «{m.nombre}» pide {ORDENES[orden][1]}" + ("; se le negó" if decision == "negado" else ""), 403,
            {"permiso": {"modulo": m.nombre, "orden": orden, "descripcion": ORDENES[orden][1], "decision": decision,
                         # la decisión en su forma común (telar esperas), que se contesta con `contestar`
                         "direccion": f"concesion:{m.nombre}/{orden}"}})
    return {"orden": orden, "datos": ORDENES[orden][0](ctx, datos)}


def conceder(ctx, modulo: str, orden: str, decision: str) -> dict:
    from telar import concesiones
    from telar.servicios import ErrorDeServicio

    if orden not in ORDENES:
        raise ErrorDeServicio(f"«{orden}» no es algo que un lienzo pueda pedir", 400)
    if not any(m.nombre == modulo for m in getattr(ctx.config, "modulos", ())):
        raise ErrorDeServicio(f"no hay un módulo «{modulo}»", 404)
    # contestada, de cualquier forma: ya no espera a la persona
    concesiones.olvidar_pedida(ctx.config, modulo, orden)
    if decision == "olvidar":  # «solo esta vez»: se corrió, y la próxima se vuelve a preguntar
        concesiones.quitar(ctx.config, modulo, orden)
        return concesiones.leer(ctx.config)
    try:
        concesiones.decidir(ctx.config, modulo, orden, decision)
    except ValueError as e:
        raise ErrorDeServicio(str(e), 400) from None
    return concesiones.leer(ctx.config)
