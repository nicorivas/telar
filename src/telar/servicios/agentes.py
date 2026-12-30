"""Los agentes residentes para la página: la ficha de uno (`GET /agentes/del-hilo?hilo=…`: su definición, su
CLAUDE.md, su último relevo y cuánto pesa su conversación), que usa la barra de la derecha al ver el hilo de un
agente; la lista de todos con su estado y sus encargos (`GET /agentes`, la vista de agentes del dashboard), y
rotar a uno ya (`POST /agentes/rotar`). Lo de un agente que vive en otra máquina se le pide a esa por el bus.

El CLAUDE.md, la definición y la carpeta se leen de aquí (el repositorio está en todas las máquinas); el relevo y el
peso de la conversación, también: son de esta máquina, así que para el hilo de un agente que vive en otra no se
saben todavía (`aqui: false`).
"""

from __future__ import annotations

import contextlib
from datetime import datetime
from pathlib import Path

from pydantic import BaseModel, ConfigDict

from telar.servicios import ErrorDeServicio

#: lo más que se manda de un CLAUDE.md o de un relevo (caracteres)
MAX_TEXTO = 120_000


class FichaAgente(BaseModel):
    """`agente` (lo de `telar agentes --json`), `claude_md`, `relevo` ({texto, cuando} o null), `conversacion`
    ({id, peso, tope}), `operando` (si telar está rotando su conversación: telar.rotacion.operacion, o null),
    `rotacion` (lo mismo con su nombre de antes: la fase, o ""), `aqui` (si vive en esta máquina)."""

    model_config = ConfigDict(extra="allow")


def _texto(ruta: Path) -> str:
    try:
        return ruta.read_text(encoding="utf-8", errors="replace")[:MAX_TEXTO]
    except OSError:
        return ""


def del_hilo(ctx, hilo: str, *, maquina: str = "", encargos: list[dict] | None = None) -> FichaAgente:
    """La ficha del agente de ese hilo. `encargos`: los suyos, del más nuevo al más viejo, si quien llama ya los leyó."""
    from telar import agente as mod_agente
    from telar import agentes as mod_agentes
    from telar import bus as mod_bus
    from telar import estado as mod_estado
    from telar import rotacion

    a = mod_agentes.del_hilo(ctx.config, hilo)
    if a is None:
        raise ErrorDeServicio(f"«{hilo}» no es el hilo de un agente", 404)
    aqui = not maquina or maquina in ("aqui", "local") or (mod_bus.hay_bus(ctx.config) and maquina == mod_bus.maquina(ctx.config))
    ficha: dict = {"agente": mod_agentes.como_json(a), "claude_md": _texto(a.carpeta / "CLAUDE.md"),
                   "definicion_texto": _texto(a.definicion) if a.definicion else "", "aqui": aqui,
                   "relevo": None, "conversacion": None, "operando": None, "rotacion": ""}
    corto = lambda e: {k: e.get(k) for k in ("id", "estado", "texto", "de", "creado", "actualizado", "resultado")}  # noqa: E731
    if not aqui:
        # sus encargos viven en su máquina: se le preguntan por el bus (si no responde, sin ellos)
        r = mod_bus.pedir(ctx.config, maquina, "encargo", {"lista": a.nombre}, espera=8) \
            if mod_bus.hay_bus(ctx.config) else {}
        ficha["encargos"] = [corto(e) for e in (r.get("encargos") or [])][:10] if r.get("ok") else []
        return FichaAgente(**ficha)
    from telar import encargo as mod_encargo

    ficha["encargos"] = [corto(e) for e in (mod_encargo.de_hilo(ctx.config, a.nombre) if encargos is None else encargos)[:10]]
    relevo = rotacion.ruta_relevo(ctx.config, a.clave)
    if relevo.is_file():
        ficha["relevo"] = {"texto": _texto(relevo), "ruta": str(relevo),
                           "cuando": datetime.fromtimestamp(relevo.stat().st_mtime).astimezone().isoformat(timespec="seconds")}
    est = mod_estado.abrir(ctx.config)
    sid = (est.sesiones().get(hilo) or ("",))[0]
    if sid and ctx.config.agente.nombre:
        try:
            archivo = mod_agente.obtener(ctx.config.agente.nombre, ctx.config).archivo_de(sid)
            peso = Path(archivo).stat().st_size if archivo else 0
        except Exception:  # noqa: BLE001 - sin el archivo, no se sabe el peso
            peso = 0
        ficha["conversacion"] = {"id": sid, "peso": peso, "tope": rotacion.tope(ctx.config)}
    registro = rotacion.leer(ctx.config).get(hilo)
    ficha["operando"] = rotacion.operacion(registro)
    # con su nombre de antes, para un telar más viejo: la fase de adentro
    ficha["rotacion"] = (registro or {}).get("fase", "") if ficha["operando"] else ""
    return FichaAgente(**ficha)


class Agentes(BaseModel):
    """`agentes`: [{agente, maquina, aqui, vivo, atencion, conversacion, operando, rotacion, relevo, encargos, mundo}], y
    `problemas` (una máquina que no respondió). `mundo`, con `[mundos]`: el de la carpeta del agente ("" sin
    clasificar); sin `[mundos]`, no viene."""

    model_config = ConfigDict(extra="allow")


def _de_aqui(a, config) -> bool:
    return (a.en or getattr(config, "agentes_en", "")) in ("", "aqui")


def estado_local(ctx) -> list[dict]:
    """El estado de los agentes que viven en esta máquina: vivo, atención, peso de su conversación, rotación,
    relevo y sus encargos abiertos (y los últimos cerrados)."""
    from telar import agentes as mod_agentes
    from telar import encargo as mod_encargo
    from telar.ordenes import _comun

    tel = _comun.tejer(ctx, con_ficha=False)
    # se leen una vez para todos: es un archivo por encargo, y se juntan cientos
    por_hilo: dict[str, list[dict]] = {}
    for e in mod_encargo.de_hilo(ctx.config):
        por_hilo.setdefault(str(e.get("para") or ""), []).append(e)
    salida = []
    for a in mod_agentes.descubrir(ctx.config, tel.estado.vinculos() if tel.estado else None):
        if not _de_aqui(a, ctx.config):
            continue
        todos = por_hilo.get(a.nombre, [])
        f = del_hilo(ctx, a.nombre, encargos=todos).model_dump()
        h = tel.por_nombre(a.nombre)
        abiertos = [e for e in todos if e.get("estado") not in mod_encargo.CERRADOS]
        cerrados = [e for e in todos if e.get("estado") in mod_encargo.CERRADOS][:5]
        resumen = lambda e: {k: e.get(k) for k in ("id", "estado", "texto", "de", "creado", "actualizado", "resultado")}  # noqa: E731
        # los hilos que abrió (no los suyos: los que empezó para otra cosa), los que telar todavía conoce
        abrio = [{"hilo": n, "vivo": bool(tel.por_nombre(n) and tel.vivo(tel.por_nombre(n))),
                  "archivado": bool(tel.por_nombre(n) and tel.por_nombre(n).archivado), "cuando": r.get("cuando", "")}
                 for n, r in (tel.estado.abiertos_por() if tel.estado else {}).items()
                 if r.get("agente") == a.clave and tel.por_nombre(n) is not None]
        salida.append({"agente": f["agente"], "maquina": "", "aqui": True, "abrio": abrio,
                       "vivo": bool(h and tel.vivo(h)), "atencion": h.atencion.value if h else "ninguna",
                       "conversacion": f["conversacion"], "operando": f["operando"], "rotacion": f["rotacion"],
                       "relevo": {"cuando": f["relevo"]["cuando"]} if f["relevo"] else None,
                       "encargos": [resumen(e) for e in abiertos] + [resumen(e) for e in cerrados]})
    return salida


def lista(ctx) -> Agentes:
    """Todos los agentes: los de aquí con su estado, y los de otras máquinas preguntándole a cada una por el bus."""
    from telar import agentes as mod_agentes
    from telar import bus as mod_bus

    salida = estado_local(ctx)
    problemas = []
    # los eliminados (su marca) no salen, aunque la máquina que todavía tiene su carpeta los mande
    vistos = {x["agente"]["clave"] for x in salida} | set(mod_agentes.eliminados_marcados(ctx.config))
    otros = [a for a in mod_agentes.descubrir(ctx.config) if a.clave not in vistos]
    maquinas = sorted({a.en or ctx.config.agentes_en for a in otros} - {"", "aqui"})
    respondieron = set()
    for maquina in maquinas:
        r = mod_bus.pedir(ctx.config, maquina, "agentes", {}) if mod_bus.hay_bus(ctx.config) else \
            {"ok": False, "error": "sin bus"}
        if r.get("ok"):
            respondieron.add(maquina)
            for x in r.get("agentes") or []:
                if x["agente"]["clave"] not in vistos:
                    vistos.add(x["agente"]["clave"])
                    salida.append({**x, "maquina": maquina, "aqui": False})
        else:
            problemas.append(f"{maquina}: {r.get('error', 'no respondió')}")
    # los que no aparecen en ninguna, con lo que dice su definición: o su máquina respondió sin él entre los suyos (o
    # no respondió, pero su foto dice que allá no está): su carpeta está solo aquí (`solo_aqui`, qué pasa y qué hacer);
    # o no respondió y no se sabe (sin noticias)
    solos = solos_aqui(ctx.config, [a for a in otros if a.clave not in vistos])
    for a in otros:
        if a.clave not in vistos:
            maquina = a.en or ctx.config.agentes_en
            x = {"agente": mod_agentes.como_json(a), "maquina": maquina, "aqui": False, "vivo": False,
                 "atencion": "ninguna", "conversacion": None, "operando": None, "rotacion": "", "relevo": None,
                 "encargos": []}
            if maquina in respondieron or solos.get(a.clave) == maquina:
                x["solo_aqui"] = solo_aqui(ctx, a.clave, maquina)
            else:
                x["sin_noticias"] = True
            salida.append(x)
    salida.sort(key=lambda x: x["agente"]["nombre"].casefold())
    # su mundo (`[mundos]`), el de su carpeta leída desde aquí, viva donde viva, para quien filtre por mundo
    # (lo usaba la pantalla estrategia, que se sacó el 19-nov-2026; hoy la página no lo lee)
    from telar import mundos

    if mundos.declarados(ctx.config):
        for x in salida:
            x["mundo"] = mundos.de_agente(ctx.config, x["agente"]["clave"])
    return Agentes(agentes=salida, problemas=problemas)


def rotar_aqui(ctx, hilo: str) -> dict:
    """Rotar ya la conversación del agente de `hilo`, que vive aquí: su pedido de relevo, a su casilla."""
    from telar import agentes as mod_agentes
    from telar import bus as mod_bus
    from telar import casilla, dormir, encargos, rotacion
    from telar import estado as mod_estado
    from telar.modelo import Atencion

    a = mod_agentes.del_hilo(ctx.config, hilo)
    if a is None:
        raise ErrorDeServicio(f"«{hilo}» no es el hilo de un agente", 404)
    est = mod_estado.abrir(ctx.config)
    sesion = (est.sesiones().get(a.nombre) or ("",))[0]
    escribir = encargos._donde(ctx, a.nombre)
    if escribir is None or not sesion:
        raise ErrorDeServicio(f"«{a.nombre}» no tiene sesión abierta aquí: no hay conversación que rotar", 409)
    texto = rotacion.forzar(ctx.config, a.nombre, a.clave, sesion)
    casilla.dejar(ctx.config, a.nombre, mod_bus.mensaje(texto, de="telar", para=a.nombre))
    if est.atencion(a.nombre) != Atencion.TRABAJANDO and not casilla.mod_vivo(ctx.config, a.nombre):
        # sobre un diálogo (un permiso) no se teclea: el pedido le entra cuando ese turno termine
        with contextlib.suppress(dormir.EnUnDialogo):
            escribir(casilla.aviso(ctx.config, a.nombre))
    return {"ok": True, "hilo": a.nombre, "hecho": "se le pidió su relevo: al terminar ese turno rota"}


def rotar(ctx, hilo: str, maquina: str = "") -> dict:
    from telar import bus as mod_bus

    if _aqui(ctx, maquina):
        return rotar_aqui(ctx, hilo)
    r = mod_bus.pedir(ctx.config, maquina, "agentes", {"rotar": hilo})
    if not r.get("ok"):
        raise ErrorDeServicio(str(r.get("error") or f"{maquina} no respondió"), int(r.get("codigo") or 502))
    return r


def _aqui(ctx, maquina: str) -> bool:
    """Si `maquina` es esta ("", «aqui», «local» o su nombre en el bus)."""
    from telar import bus as mod_bus

    return not maquina or maquina in ("aqui", "local") or (mod_bus.hay_bus(ctx.config) and maquina == mod_bus.maquina(ctx.config))


def solo_aqui(ctx, agente: str, maquina: str) -> str:
    """Un agente con su carpeta en esta máquina que vive en `maquina` (su `en`, o `[agentes] en`), donde no está: qué
    pasa y qué hacer, en una línea llana (el globo de su fila en AGENTES, la vista de agentes). Abrirlo y encargarle
    algo no pueden funcionar (los dos van allá); eliminarlo y traerlo de vuelta sí, aquí. "" si aquí tampoco está (no
    existe: el «no hay un agente» de allá es lo que corresponde)."""
    from telar import agentes as mod_agentes

    a = mod_agentes.buscar(ctx.config, agente)
    if a is None:
        return ""
    porque = f"su configuración dice que vive en {maquina}" if a.en else f"los agentes viven en {maquina}"
    return (f"su carpeta está solo en esta máquina y {porque}: así no se puede abrir ni encargarle nada. Para usarlo, "
            f"súbela al repositorio que comparten (commit y push) y llegará a {maquina}; si no lo quieres, elimínalo.")


def _solo_aqui_error(ctx, agente: str, maquina: str) -> str:
    """El error de abrir o encargarle algo a uno que está solo aquí: la línea llana y, al final, el último recurso."""
    from telar import agentes as mod_agentes

    linea = solo_aqui(ctx, agente, maquina)
    a = mod_agentes.buscar(ctx.config, agente) if linea else None
    if a is None:
        return ""
    return (f"{a.nombre}: {linea} Si tiene que vivir en esta máquina y no en {maquina}, el último recurso: "
            f"[agentes.{a.clave}] en = \"aqui\" en su configuración.")


def solos_aqui(config, lista=None) -> dict[str, str]:
    """De los agentes con carpeta aquí, los que viven en otra máquina cuya foto (telar.espejo) dice que allá no está su
    carpeta: {clave: esa máquina}. Lo que se sabe sin preguntar por el bus, para la fila de cada uno en AGENTES; una
    máquina sin foto no cuenta (no se sabe)."""
    from telar import agentes as mod_agentes
    from telar import mundos

    try:
        alla = mundos.agentes_en_fotos(config)
    except Exception:  # noqa: BLE001 - sin fotos, nada que decir
        return {}
    if not alla:
        return {}
    yo = mod_agentes._esta_maquina(config)
    salida = {}
    recien = None
    for a in mod_agentes.descubrir(config) if lista is None else lista:
        maquina = a.en or getattr(config, "agentes_en", "")
        if maquina in ("", "aqui", "local", yo) or maquina not in alla:
            continue
        if a.clave not in alla[maquina]:
            # creado allá hace poco (pedido desde aquí) y ya traído, con una foto de allá de antes: no está solo aquí
            recien = mod_agentes.marcas_propias(config) if recien is None else recien
            m = recien.get(a.clave)
            if m and m["estado"] == "vivo" and m["maquina"] == maquina and mod_agentes.foto_de_antes(config, maquina, m):
                continue
        if a.clave not in alla[maquina]:
            salida[a.clave] = maquina
    return salida


def _no_esta_alla(r: dict) -> bool:
    """Si lo que respondió la otra máquina es que allá no hay tal agente (404, o el texto de un telar de antes)."""
    return int(r.get("codigo") or 0) == 404 or "no hay un agente" in str(r.get("error") or "")


def _con_carpeta_en(ctx, agente: str) -> str:
    """La otra máquina cuya foto trae a `agente` (su carpeta está allá), para uno que aquí no está; "" si ninguna."""
    from telar import agentes as mod_agentes
    from telar import mundos

    f = mod_agentes.ficha(agente)
    for maquina, a in mundos.agentes_de_otras(ctx.config):
        if maquina and not _aqui(ctx, maquina) and f in (mod_agentes.ficha(str(a.get("clave") or "")),
                                                         mod_agentes.ficha(str(a.get("nombre") or ""))):
            return maquina
    # uno recién creado en otra máquina, pedido desde aquí: su foto todavía no lo trae
    for clave, m in mod_agentes.creados_alla(ctx.config).items():
        if not _aqui(ctx, m["maquina"]) and f in (mod_agentes.ficha(clave), mod_agentes.ficha(m["nombre"])):
            return m["maquina"]
    return ""


def _de_alla(ctx, r: dict, agente: str, maquina: str) -> ErrorDeServicio:
    """El error de lo que se le pidió a `maquina` por el bus. Si allá no hay tal agente pero aquí está su carpeta, lo
    dice así (solo_aqui) en vez del «no hay un agente» de allá, que no explica nada."""
    error, codigo = str(r.get("error") or f"{maquina} no respondió"), int(r.get("codigo") or 502)
    if _no_esta_alla(r):
        if texto := _solo_aqui_error(ctx, agente, maquina):
            return ErrorDeServicio(texto, 409)
    return ErrorDeServicio(error, codigo)


def abrir_aqui(ctx, agente: str) -> dict:
    """Abrir el hilo de un agente que vive aquí, retomando su conversación si tiene una (lo que hace el nodo con los
    que están para siempre). Sin motor (`[agente] nombre`), 409 diciendo cómo elegirlo."""
    from telar import agentes as mod_agentes
    from telar import encargos

    a = mod_agentes.buscar(ctx.config, agente)
    if a is None:
        raise ErrorDeServicio(f"no hay un agente «{agente}»", 404)
    if not ctx.config.agente.nombre:
        raise ErrorDeServicio("falta elegir con qué se abren los agentes (el motor): ⚙ agente › motor, "
                              "o [agente] nombre = \"claude-code\" en la configuración", 409)
    if encargos._donde(ctx, a.nombre) is not None:
        # abierto, pero quizás solo con una shell: lo que queda si se abrió antes de elegir el motor. Una shell que no
        # corre nada se reemplaza por el agente; si corre algo, se deja (puede ser él, o trabajo a medias)
        if not _solo_shell(ctx, a.nombre):
            return {"ok": True, "hilo": a.nombre, "hecho": "ya estaba abierto"}
    try:
        encargos._abrir(ctx, a, "")
    except Exception as e:  # noqa: BLE001 - el motor no arrancó: se dice por qué
        raise ErrorDeServicio(f"no pude abrir a {a.nombre}: {e}", 409) from e
    return {"ok": True, "hilo": a.nombre, "hecho": "abierto"}


def _donde_vive(ctx, agente: str) -> str:
    """La máquina donde vive un agente ("" si aquí o no se sabe): la de encargarle (telar.servicios.encargos)."""
    from telar.servicios import encargos as servicio_encargos

    try:
        return servicio_encargos.donde_vive(ctx, agente)
    except ErrorDeServicio:
        return ""


def _solo_shell(ctx, hilo: str) -> bool:
    """Si el tab vivo de `hilo` es una shell que no corre nada; si lo es, lo cierra (para abrir ahí al agente)."""
    from telar.agente import lanzar
    from telar.ordenes import _comun

    try:
        tel = _comun.tejer(ctx, con_ficha=False)
        h = tel.por_nombre(hilo)
        if h is None or tel.mux is None or not tel.vivo(h) or lanzar.panel_ocioso(tel.mux.panes(h.id)) is None:
            return False
        tel.mux.cerrar_tab(h.id)
        return True
    except Exception:  # noqa: BLE001 - lo que no se sabe no se cierra
        return False


def _adonde(ctx, agente: str, maquina: str) -> str:
    """Adónde se le pide algo a un agente: la máquina que se diga o, si no, la de su `en` (o `[agentes] en`); pero si
    esa es esta y aquí no está su carpeta, la otra cuya foto la trae (la de un agente que está solo allá)."""
    from telar import agentes as mod_agentes
    from telar import bus as mod_bus

    maquina = maquina or _donde_vive(ctx, agente)
    if _aqui(ctx, maquina) and mod_bus.hay_bus(ctx.config) and mod_agentes.buscar(ctx.config, agente) is None:
        return _con_carpeta_en(ctx, agente) or maquina
    return maquina


def abrir(ctx, agente: str, maquina: str = "") -> dict:
    """En la máquina donde vive (la que se diga, o la de su `en`); si aquí no está su carpeta, donde esté."""
    from telar import bus as mod_bus

    maquina = _adonde(ctx, agente, maquina)
    if _aqui(ctx, maquina):
        return abrir_aqui(ctx, agente)
    r = mod_bus.pedir(ctx.config, maquina, "agentes", {"abrir": agente}, espera=60)
    if not r.get("ok"):
        raise _de_alla(ctx, r, agente, maquina)
    return r


def eliminar_aqui(ctx, agente: str) -> dict:
    """Eliminar a un agente de aquí (`telar agentes eliminar`): sus hilos al archivo, su carpeta a `_eliminados`. 404
    si aquí no está, como abrir_aqui."""
    import json

    from telar import agentes as mod_agentes
    from telar.servicios import en_proceso

    if mod_agentes.buscar(ctx.config, agente) is None:
        raise ErrorDeServicio(f"no hay un agente «{agente}»", 404)
    c = en_proceso.correr(ctx, "agentes", ["eliminar", agente, "--si", "--json"])
    if c.codigo != 0:
        raise ErrorDeServicio((c.error or c.salida).strip().splitlines()[-1] if (c.error or c.salida).strip() else "no se pudo", 409)
    return {"ok": True, **json.loads(c.salida)}


def eliminar(ctx, agente: str, maquina: str = "") -> dict:
    """En la máquina donde vive (su nodo es el que lo mantiene abierto: apartarlo en otra lo dejaría vivo allá). Si
    allá no está pero aquí sí su carpeta (está solo aquí: se creó aquí y nunca llegó allá), se elimina aquí; si está
    solo en otra máquina, se le pide a esa. Eliminar funciona donde esté la carpeta."""
    from telar import agentes as mod_agentes
    from telar import bus as mod_bus

    maquina = _adonde(ctx, agente, maquina)
    if _aqui(ctx, maquina):
        return eliminar_aqui(ctx, agente)
    r = mod_bus.pedir(ctx.config, maquina, "agentes", {"eliminar": agente}, espera=90)
    if not r.get("ok"):
        if _no_esta_alla(r) and mod_agentes.buscar(ctx.config, agente) is not None:
            # su carpeta está solo aquí: aquí (sus hilos al archivo, la carpeta aparte, la marca; el commit, solo de lo
            # que git seguía: nada, si nunca se versionó)
            return eliminar_aqui(ctx, agente)
        raise _de_alla(ctx, r, agente, maquina)
    # la marca, también aquí: esta máquina deja de mostrarlo al tiro, sin esperar la foto de allá
    if isinstance(r.get("clave"), str):
        mod_agentes.marcar(ctx.config, r["clave"], "eliminado", maquina=maquina, nombre=str(r.get("nombre") or ""))
    return r


def restaurar_aqui(ctx, agente: str) -> dict:
    """Traer de vuelta a un agente eliminado aquí (su carpeta en `_eliminados`): a su lugar, con su configuración, la
    marca «vivo» y el movimiento commiteado y subido. 404 si aquí no está, 409 si no se puede."""
    from telar import agentes as mod_agentes
    from telar.config import ruta_config

    try:
        r = mod_agentes.restaurar(ctx.config, ctx.config.origen or ruta_config(), agente)
    except ValueError as e:
        raise ErrorDeServicio(str(e), 404 if "no hay un agente eliminado" in str(e) else 409) from e
    except OSError as e:
        raise ErrorDeServicio(str(e), 409) from e
    if archivos := r.pop("seguidos", []):
        r["commit"] = mod_agentes.commitear_movimiento(Path(r["origen"]), Path(r["carpeta"]), archivos,
                                                       f"agentes: {r['nombre']} de vuelta (telar agentes restaurar)")
    return {"ok": True, **r}


def restaurar(ctx, agente: str, maquina: str = "") -> dict:
    """Donde está su carpeta de eliminado: aquí, o la máquina que lo eliminó (la que se diga, o la de su marca) si el
    movimiento todavía no llega a esta. Aquí también queda la marca «vivo»."""
    from telar import agentes as mod_agentes
    from telar import bus as mod_bus

    aqui = lambda m: _aqui(ctx, m)  # noqa: E731
    if not maquina:
        local = mod_agentes.base(ctx.config)
        if local is not None and (local / mod_agentes.ELIMINADOS / agente / "CLAUDE.md").is_file():
            return restaurar_aqui(ctx, agente)
        maquina = (mod_agentes.eliminados_marcados(ctx.config).get(agente) or {}).get("maquina", "")
    if aqui(maquina):
        return restaurar_aqui(ctx, agente)
    if not mod_bus.hay_bus(ctx.config):
        raise ErrorDeServicio(f"«{agente}» se eliminó en {maquina}: tráelo de vuelta allá (aquí no hay bus)", 409)
    r = mod_bus.pedir(ctx.config, maquina, "agentes", {"restaurar": agente}, espera=90)
    if not r.get("ok"):
        raise ErrorDeServicio(str(r.get("error") or f"{maquina} no respondió"), int(r.get("codigo") or 502))
    mod_agentes.marcar(ctx.config, str(r.get("clave") or agente), "vivo", maquina=maquina, nombre=str(r.get("nombre") or ""))
    return r


def _vive_el_nuevo(ctx, clave: str) -> str:
    """Dónde va a vivir un agente nuevo con la carpeta `clave`: lo que diga su `[agentes.<clave>] en` (si esta
    configuración ya lo tiene) o `[agentes] en`; "" si es esta máquina («aqui», «local» o su nombre)."""
    from telar import agentes as mod_agentes

    extra = next((e for e in getattr(ctx.config, "agentes_extra", ()) if e.clave == clave), None)
    en = (extra.en if extra is not None and extra.en else "") or getattr(ctx.config, "agentes_en", "")
    return "" if en in ("", "aqui", "local") or en == mod_agentes._esta_maquina(ctx.config) else en


def nuevo_aqui(ctx, nombre: str, para: str = "", icono: str = "") -> dict:
    """Un agente residente nuevo en esta máquina (telar.agentes.crear), con su carpeta commiteada y subida (solo esa
    ruta), para que llegue a las otras copias del repositorio. 409 si no se puede."""
    from telar import agentes as mod_agentes
    from telar.config import ruta_config

    try:
        r = mod_agentes.crear(ctx.config, ctx.config.origen or ruta_config(), nombre, para=para, icono=icono)
    except (ValueError, OSError) as e:
        raise ErrorDeServicio(str(e), 409) from e
    r["commit"] = mod_agentes.commitear_nuevo(Path(r["carpeta"]), f"agentes: {r['nombre']}, nuevo (telar agentes nuevo)")
    return {"ok": True, **r}


def nuevo(ctx, nombre: str, para: str = "", icono: str = "") -> dict:
    """Un agente residente nuevo donde viven los agentes (`[agentes] en`, o su `[agentes.<clave>] en`): aquí si es esta
    máquina; si es otra, se le pide a ella por el bus, como eliminar y restaurar, y aquí queda su marca «vivo» para
    que AGENTES lo muestre al tiro (telar.agentes.creados_alla), antes de que llegue su foto o su carpeta.

    Si la otra máquina no responde, no se crea nada, ni allá ni aquí: uno creado aquí quedaría solo aquí (no se puede
    abrir ni encargarle nada). El error dice qué pasó y cómo crearlo aquí si es lo que se quiere (`en = "aqui"`)."""
    from telar import agentes as mod_agentes
    from telar import bus as mod_bus

    try:
        nombre, clave, para = mod_agentes.validar_nuevo(nombre, para, icono)
    except ValueError as e:
        raise ErrorDeServicio(str(e), 409) from e
    maquina = _vive_el_nuevo(ctx, clave)
    if not maquina:
        return nuevo_aqui(ctx, nombre, para, icono)
    # aquí tampoco puede haber otro igual: al traer su carpeta, chocaría con la de aquí
    if porque := mod_agentes.ya_esta(ctx.config, nombre):
        raise ErrorDeServicio(porque, 409)
    ultimo = f'Si este agente tiene que vivir en esta máquina: [agentes.{clave}] en = "aqui" en su configuración, y créalo de nuevo.'
    if not mod_bus.hay_bus(ctx.config):
        raise ErrorDeServicio(f"los agentes viven en {maquina} y aquí no hay bus para pedírselo: no se creó nada. "
                              f"Créalo allá (telar agentes nuevo). {ultimo}", 409)
    r = mod_bus.pedir(ctx.config, maquina, "agentes", {"nuevo": {"nombre": nombre, "para": para, "icono": icono}},
                      espera=60)
    if r.get("ok") and not r.get("clave"):
        # un telar de antes atiende «agentes» pero no sabe crear: responde la lista
        raise ErrorDeServicio(f"el telar de {maquina} no sabe crear agentes por el bus (es de antes): actualízalo allá. "
                              "No se creó nada.", 502)
    if not r.get("ok"):
        if r.get("codigo"):   # respondió, y no se pudo (el nombre, uno igual allá): lo de allá, tal cual
            raise ErrorDeServicio(str(r.get("error") or "no se pudo"), int(r["codigo"]))
        motivo = str(r.get("error") or f"{maquina} no respondió")
        talvez = (" Si el pedido alcanzó a llegar, aparecerá en AGENTES apenas responda; si no, vuelve a intentarlo."
                  if "a tiempo" in motivo else " Vuelve a intentarlo cuando esté en línea.")
        raise ErrorDeServicio(f"{motivo}. Ahí viven los agentes, así que no se creó nada, ni allá ni aquí.{talvez} "
                              f"{ultimo}", 503)
    mod_agentes.marcar(ctx.config, str(r["clave"]), "vivo", maquina=maquina, nombre=str(r.get("nombre") or nombre))
    return {**r, "maquina": maquina}


def atender(ctx, p: dict) -> dict:
    """Un pedido de otra máquina a los agentes que viven aquí (el verbo «agentes» del bus, telar.ordenes.nodo): sin
    nada, los agentes con su estado; con `rotar`, rotar ya la conversación de uno; con `abrir`, abrir su hilo; con
    `eliminar`, eliminarlo (sus hilos al archivo, su carpeta aparte); con `restaurar`, traer de vuelta a uno que se
    eliminó aquí; con `nuevo` ({nombre, para, icono}), crear uno aquí, commiteado y subido. Un error, con su código."""
    try:
        if p.get("rotar"):
            return rotar_aqui(ctx, str(p["rotar"]))
        if p.get("abrir"):
            return abrir_aqui(ctx, str(p["abrir"]))
        if p.get("eliminar"):
            return eliminar_aqui(ctx, str(p["eliminar"]))
        if p.get("restaurar"):
            return restaurar_aqui(ctx, str(p["restaurar"]))
        if isinstance(p.get("nuevo"), dict):
            d = p["nuevo"]
            return nuevo_aqui(ctx, str(d.get("nombre") or ""), str(d.get("para") or ""), str(d.get("icono") or ""))
        return {"ok": True, "agentes": estado_local(ctx)}
    except ErrorDeServicio as e:
        return {"ok": False, "error": str(e), "codigo": e.codigo}
