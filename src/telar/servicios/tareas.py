"""La ficha de una tarea de un proveedor, y correr una de sus acciones.

    from telar.servicios import tareas
    pagina = tareas.ficha(ctx, "T203")                       # la página, con sus `acciones`
    hecho = tareas.accion(ctx, "T203", rol="hecha")          # la acción por su rol
    hecho = tareas.accion(ctx, "T203", n=2, texto="sigue viva")

Lo usan `telar objeto tarea:<id> ficha`, el pedido `tarea` de otra máquina (telar.pedidos) y los alias, `telar tarea` y
`/tareas/{id}` (telar.api). Las reglas (que el comando lo da siempre el proveedor, nunca quien pide; `mensaje`, `al_hilo`)
están en docs/contratos.md, «La ficha de una tarea».
"""

from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path

from pydantic import BaseModel

from telar.servicios import ErrorDeServicio, Pagina

__all__ = ["AccionHecha", "ficha", "accion", "detalle_de"]


class AccionHecha(BaseModel):
    """Lo que hizo una acción. `tipo` hilo o abrir los hace quien dibuja: aquí solo se dice cuál."""

    tipo: str
    hecho: str = ""
    salida: str = ""
    hilo: str = ""
    enlace: str = ""


def detalle_de(ctx, proveedor: str) -> tuple[tuple[str, ...], str]:
    """El comando de ficha de ese proveedor, o por qué no hay."""
    p = next((x for x in ctx.config.proveedores_activos() if x.nombre == proveedor), None)
    if p is None:
        return (), f"no hay proveedor activo «{proveedor}»"
    detalle = p.opciones.get("detalle")
    if not isinstance(detalle, list) or not detalle or not all(isinstance(x, str) for x in detalle):
        return (), f"el proveedor «{proveedor}» no declara `detalle`"
    return tuple(detalle), ""


def _alla(ctx, proveedor: str) -> str:
    """La máquina donde viven las tareas de ese proveedor (`en`), o "" si es esta."""
    from telar import alla

    p = next((x for x in ctx.config.proveedores_activos() if x.nombre == proveedor), None)
    return alla.donde(ctx.config, p) if p is not None else ""


def _pedir_alla(ctx, en: str, argv: list[str], *, escribe: str | None = None) -> dict:
    """Le manda el pedido `tarea` (telar.pedidos) a la máquina donde viven las tareas y devuelve su JSON: aquí hay una
    copia, y una acción corrida aquí la cambiaría a ella y no a las tareas (ver telar.alla). `escribe`: la dirección de
    la que cambia, si cambia algo ("" si no tiene)."""
    from telar import alla
    from telar import bus as mod_bus

    r = mod_bus.pedir(ctx.config, en, "tarea", {"argv": [*argv, "--json"]}, espera=alla.ESPERA * 2 + 10,
                      escribe=None if escribe is None else ("tareas", escribe))
    if not r.get("ok"):
        raise ErrorDeServicio(f"las tareas viven en {en} y no respondió: {r.get('error', '')}", 502)
    if int(r.get("codigo", 1)) != 0:
        # el error entero, del JSON (uno de varias líneas trae la orden que lo arregla); sin él, la última línea de stderr
        linea = (r.get("error_salida", "").strip().splitlines() or [f"{en} no pudo"])[-1]
        try:
            datos = json.loads(r.get("salida", ""))
            dicho, codigo = str(datos.get("error") or ""), int(datos.get("codigo", 400))
        except (ValueError, AttributeError, TypeError):
            dicho, codigo = "", 400
        raise ErrorDeServicio(dicho or linea.removeprefix("telar: "), codigo)
    try:
        return json.loads(r.get("salida", ""))
    except ValueError as e:
        raise ErrorDeServicio(f"{en} no devolvió JSON", 502) from e


def _junto_a_lo_suyo(ctx, proveedor: str, id: str):
    """El que arma la ficha de una tarea que vive junto a lo suyo (telar.tareas_de_carpeta), o None si ese id no es de una.
    Se atiende en la copia de aquí, viva donde viva la carpeta única. Un proveedor que no es de las tareas de telar tiene
    sus propios ids: uno que se parezca es de él."""
    config = getattr(ctx, "config", None)
    if config is None:
        return None
    from telar import tareas_de_carpeta
    from telar.proveedores import tareas as mod_prov

    if proveedor != mod_prov.nombre_de(config) and any(p.nombre == proveedor for p in config.proveedores_activos()):
        return None
    return mod_prov.DeCarpeta(ctx, id) if tareas_de_carpeta.buscar(config, id) else None


def _de_tipo(ctx, proveedor: str):
    """El proveedor, si es del tipo `tarea` y arma él mismo la ficha (sin `detalle`); si no, None."""
    config = getattr(ctx, "config", None)
    p = next((x for x in config.proveedores_activos() if x.nombre == proveedor), None) if config else None
    if p is None or p.opciones.get("tipo") != "tipo" or p.opciones.get("detalle"):
        return None
    from telar.proveedores import tareas as mod_prov

    return mod_prov.DeTipo(p, config)


def ficha(ctx, id: str, proveedor: str = "tareas") -> Pagina:
    """La ficha de la tarea: la arma el proveedor del tipo `tarea` (con la versión del archivo), o la
    imprime el `detalle` de un proveedor `comando`. La de una tarea del tipo trae su `direccion`
    (`tarea:<id>`, telar.objetos), la arme quien la arme."""
    if (propio := _junto_a_lo_suyo(ctx, proveedor, id)) is not None:
        return Pagina(**propio.ficha(id)[0])
    pagina = _ficha(ctx, id, proveedor)
    if _del_tipo(ctx, proveedor) and not getattr(pagina, "direccion", ""):
        from telar import objetos

        # una página nueva y no un atributo puesto: la API la entrega sin lo que no se puso (exclude_unset).
        # Un `detalle` puede haberla traído vacía ("" o null): se pisa, no se pasa dos veces
        pagina = Pagina(**{**pagina.model_dump(exclude_unset=True), "direccion": objetos.direccion_de("tarea", id)})
    return pagina


def _del_tipo(ctx, proveedor: str) -> bool:
    """Si las tareas de ese proveedor son las del tipo `tarea` (`tipo = "tipo"`), con ficha propia o con `detalle`."""
    config = getattr(ctx, "config", None)
    p = next((x for x in config.proveedores_activos() if x.nombre == proveedor), None) if config else None
    return p is not None and p.opciones.get("tipo") == "tipo"


def _direccion(ctx, proveedor: str, id: str) -> str:
    """La dirección con que se numera lo que se le hace a una tarea: `tarea:<id>` si es del tipo; "" la de un programa, que
    no tiene dirección (y quien lo lea sabe que tiene que releerlas todas)."""
    from telar import objetos

    return objetos.direccion_de("tarea", id) if _del_tipo(ctx, proveedor) else ""


def _ficha(ctx, id: str, proveedor: str) -> Pagina:
    from telar.paginas import correr

    en = _alla(ctx, proveedor)
    if en:
        return Pagina(**_pedir_alla(ctx, en, [id, "--proveedor", proveedor]))
    tipo = _de_tipo(ctx, proveedor)
    if tipo is not None:
        from telar.tipos.carpeta import NoExiste

        try:
            return Pagina(**tipo.ficha(id)[0])
        except NoExiste as e:
            raise ErrorDeServicio(str(e), 404) from e
    detalle, problema = detalle_de(ctx, proveedor)
    if problema:
        raise ErrorDeServicio(problema, 404)
    pagina, problema = correr([w.replace("{id}", id) for w in detalle], f"la ficha de {id}")
    if problema:
        raise ErrorDeServicio(problema, 502)
    return Pagina(**pagina)


#: una ruta escrita como código en el texto de una ficha de lectura (`docs/x.md`, `obra/y/`): con al menos una barra y
#: sin espacios. La misma que la página (pagina/src/vistas/dashboard/leer.ts, `ES_RUTA`)
_ES_RUTA = re.compile(r"~?/?(?:[\w.@+-]+/)+(?:[\w.@+-]+)?")
_CODIGO = re.compile(r"`([^`]+)`")
_ITEM = re.compile(r"\s*[-*] ")


def _tramos(texto: str):
    """Los tramos del texto de un bloque donde puede ir un `código`, partidos como los parte la página (`mdSimple`,
    pagina/src/vistas/dashboard/pagina.ts): cada línea de un párrafo, y cada ítem de una lista con las líneas que lo
    siguen sangradas."""
    for parrafo in re.split(r"\n\s*\n", texto.strip()):
        items: list[str] = []
        for linea in parrafo.split("\n"):
            if _ITEM.match(linea):
                items.append(_ITEM.sub("", linea, count=1))
            elif items and re.match(r"\s+\S", linea):
                items[-1] += " " + linea.strip()
            else:
                yield from items
                items = []
                yield linea
        yield from items


def documento_de(ruta: str, raiz: Path) -> str | None:
    """El documento de una nota que nombra una ficha (como la escribe, desde `raiz`), el que puede ser destino de una
    arista: un archivo es él mismo; una carpeta (con su barra), su README.md, si no su index.md, y si no el único .md que
    tenga (sin contar los ocultos ni lo de sus subcarpetas). Una carpeta que no está, o sin ninguno de ellos (dos .md y
    ningún README), no tiene documento: None. La misma regla que la página (pagina/src/vistas/dashboard/relaciones.ts,
    `documentoDeCarpeta`)."""
    if not ruta.endswith("/"):
        return ruta
    try:
        mds = sorted(e.name for e in os.scandir(raiz / ruta)
                     if not e.name.startswith(".") and e.name.lower().endswith(".md") and e.is_file())
    except OSError:
        return None
    for nombre in ("readme.md", "index.md"):
        if elegido := next((m for m in mds if m.lower() == nombre), None):
            return ruta + elegido
    return ruta + mds[0] if len(mds) == 1 else None


def notas_nombradas(pagina: dict) -> list[str]:
    """Las notas que nombra una ficha de lectura (docs/contratos.md), en el orden en que aparecen y como las escribe:
    las rutas escritas como código en el texto de sus bloques (`` `docs/x.md` ``, `` `obra/y/` ``) y la `nota` de sus
    temas. Solo las que van desde la raíz: una absoluta (`/x/y`, `~/x`) no es parte de ningún grafo. Las calcula igual
    que la página (leer.ts), para que lo que se conecta desde ahí se pueda revisar aquí sin creerle a quien lo manda."""
    salida: list[str] = []
    for b in pagina.get("bloques") or []:
        texto = b.get("texto") if isinstance(b, dict) else None
        if not isinstance(texto, str):
            continue
        for tramo in _tramos(texto):
            for m in _CODIGO.finditer(tramo):
                if _ES_RUTA.fullmatch(m.group(1)) and m.group(1) not in salida:
                    salida.append(m.group(1))
    for t in pagina.get("temas") or []:
        nota = t.get("nota") if isinstance(t, dict) else None
        if isinstance(nota, str) and nota and nota not in salida:
            salida.append(nota)
    return [r for r in salida if not r.startswith(("/", "~"))]


def _documento_suelto(nota: str, raiz: Path) -> bool:
    """Si `nota` es un documento (.md) del repositorio: una ruta desde la raíz, sin salirse de ella, que está."""
    if not nota.lower().endswith(".md") or nota.startswith(("/", "~")):
        return False
    try:
        destino = (raiz / nota).resolve()
        return destino.is_relative_to(raiz.resolve()) and destino.is_file()
    except OSError:
        return False


def _conexiones(pagina: dict, a: dict, elegidas: list | None, raiz: Path) -> str:
    """Las relaciones elegidas para `{conexiones}` (la ficha de una lectura, docs/contratos.md), en JSON: una lista de
    `{nota, tipo, porque, titulo}`. Cada una es de las que la ficha propone (`conexiones`; sin tipo o sin porqué, los
    propuestos), o el documento de una nota que nombra su texto (`notas_nombradas`, `documento_de`), o, si la acción lo
    dice (`cualquier_nota`: vincular una nota del grafo que se buscó), cualquier documento .md del repositorio; las dos
    últimas, con tipo y porqué. En todos los casos, una nota que está en el repositorio (`raiz`). El tipo, de su
    vocabulario (`tipos`, si lo trae). Sin elegidas, `[]`: no conectar ninguna también es una respuesta."""
    propuestas = {c.get("nota"): c for c in pagina.get("conexiones") or [] if isinstance(c, dict)}
    nombradas = notas_nombradas(pagina)
    documentos = {d for n in nombradas if (d := documento_de(n, raiz))}
    vocabulario = {t.get("tipo") for t in pagina.get("tipos") or [] if isinstance(t, dict)}
    salida: list[dict] = []
    for c in elegidas or []:
        nota = c.get("nota") if isinstance(c, dict) else None
        libre = isinstance(nota, str) and a.get("cualquier_nota") is True and _documento_suelto(nota, raiz)
        if not isinstance(nota, str) or (nota not in propuestas and nota not in documentos and not libre):
            if isinstance(nota, str) and nota in nombradas:
                doc = documento_de(nota, raiz)
                raise ErrorDeServicio(f"«{a['nombre']}»: {nota} es una carpeta; su documento es {doc}" if doc else
                                      f"«{a['nombre']}»: {nota} no tiene un documento (README.md, index.md o un solo .md)", 422)
            if isinstance(nota, str) and a.get("cualquier_nota") is True:
                raise ErrorDeServicio(f"«{a['nombre']}»: {nota} no es un documento .md del repositorio", 422)
            raise ErrorDeServicio(f"«{a['nombre']}»: {nota if isinstance(nota, str) else c!r} no es una de las conexiones que propone la ficha ni una nota que nombre su texto", 422)
        if not (raiz / nota).exists():
            raise ErrorDeServicio(f"«{a['nombre']}»: {nota} no está en el repositorio", 422)
        if any(x["nota"] == nota for x in salida):
            continue
        propuesta = propuestas.get(nota) or {}
        tipo = c.get("tipo") or propuesta.get("tipo", "")
        porque = c.get("porque") or propuesta.get("porque", "")
        titulo = propuesta.get("titulo") or c.get("titulo") or ""
        if not tipo:
            raise ErrorDeServicio(f"«{a['nombre']}»: {nota} no la propone la ficha: conectarla pide un tipo", 422)
        if not isinstance(tipo, str) or (vocabulario and tipo not in vocabulario):
            raise ErrorDeServicio(f"«{a['nombre']}»: el tipo «{tipo}» no está en el vocabulario de la ficha", 422)
        if not isinstance(porque, str) or not isinstance(titulo, str):
            raise ErrorDeServicio(f"«{a['nombre']}»: el porqué y el título de {nota} van como texto", 422)
        porque = " ".join(porque.split())
        if not propuesta and not porque:
            raise ErrorDeServicio(f"«{a['nombre']}»: {nota} no la propone la ficha: conectarla pide un porqué", 422)
        salida.append({"nota": nota, "tipo": tipo, "porque": porque, **({"titulo": " ".join(titulo.split())} if titulo.strip() else {})})
    return json.dumps(salida, ensure_ascii=False)


def accion(ctx, id: str, proveedor: str = "tareas", *, n: int | None = None, rol: str = "", texto: str = "",
           version: str | None = None, hilo: str = "", conexiones: list | None = None) -> AccionHecha:
    """Corre una acción de la ficha, por su número (`n`) o por su `rol`. El comando sale de la ficha que
    vuelve a dar el proveedor, nunca de quien pide. Con `hilo`, el mensaje de una acción que lo lleva a un
    hilo va a ese (por su nombre, de aquí o de otra máquina, o un agente) y no al de la tarea: se comprueba
    que exista antes de correr nada."""
    from telar.ordenes import _comun
    from telar.paginas import ESPERA

    if n is None and not rol:
        raise ErrorDeServicio("¿cuál acción? un número o un rol")
    en = _alla(ctx, proveedor) if _junto_a_lo_suyo(ctx, proveedor, id) is None else ""
    if en:
        argv = [id, "--proveedor", proveedor, *(["--rol", rol] if rol else ["--accion", str(n)]),
                *(["--texto", texto] if texto else []), *(["--version", version] if version else []),
                *(["--hilo", hilo] if hilo else []),
                *(["--conexiones", __import__("json").dumps(conexiones, ensure_ascii=False)] if conexiones is not None else [])]
        return AccionHecha(**_pedir_alla(ctx, en, argv, escribe=_direccion(ctx, proveedor, id)))
    pagina = ficha(ctx, id, proveedor).model_dump()
    acciones = pagina.get("acciones") or []
    if rol:
        # la acción por su rol: quien la pide (el ✓ de una lista) no tiene que leer la ficha antes
        n = next((i for i, a in enumerate(acciones) if a.get("rol") == rol), None)
        if n is None:
            raise ErrorDeServicio(f"{id} no tiene una acción «{rol}»: ábrela", 404)
    if not 0 <= n < len(acciones):
        raise ErrorDeServicio(f"{id} no tiene la acción {n}", 404)
    a = acciones[n]
    tipo = a.get("tipo", "comando")
    if tipo != "comando":
        return AccionHecha(tipo=tipo, enlace=a.get("enlace", ""))
    texto = texto.strip()
    if hilo and a.get("mensaje") and a.get("al_hilo"):
        _hilo_existe(ctx, hilo)  # antes de correr nada: que no quede a medio hacer
    elif hilo:
        hilo = ""  # la acción no lleva mensaje a un hilo: no hay adónde mandarlo
    if "accion" in a:
        return _accion_del_tipo(ctx, id, proveedor, a, texto, version, hilo)
    if a.get("pide") and not texto and any("{texto}" in w for w in [*a["comando"], a.get("mensaje", "")]):
        raise ErrorDeServicio(f"«{a['nombre']}» pide texto")
    palabras = [w.replace("{texto}", texto) for w in a["comando"]]
    # las relaciones que la persona eligió para el grafo (la ficha de una lectura); se revisan contra lo propuesto y lo
    # que nombra el texto de la ficha
    if any("{conexiones}" in w for w in palabras):
        elegidas = _conexiones(pagina, a, conexiones, Path(ctx.config.raiz).expanduser())
        palabras = [w.replace("{conexiones}", elegidas) for w in palabras]
    fila = None
    if a.get("mensaje") and a.get("al_hilo"):
        # adónde va el mensaje se busca ANTES del comando: si el comando cierra la tarea («✓ hecha y
        # procesar ahora»), su proveedor ya no la lista y después no se la encontraría
        from telar.ordenes import pendiente

        fila = pendiente._buscar(ctx, _comun.tejer(ctx), id, proveedor=proveedor)
    try:
        r = subprocess.run(palabras, capture_output=True, text=True, timeout=ESPERA, stdin=subprocess.DEVNULL)
    except (OSError, subprocess.TimeoutExpired) as e:
        raise ErrorDeServicio(f"«{a['nombre']}» no corrió: {e}", 502) from e
    if r.returncode != 0:
        raise ErrorDeServicio(f"«{a['nombre']}» salió con {r.returncode}: {r.stderr.strip()[-300:]}", 502)
    # el programa del proveedor escribió lo suyo: aquí es donde telar lo sabe, y lo numera
    from telar import cambios

    cambios.anotar(ctx.config, "tareas", _direccion(ctx, proveedor, id), a.get("rol") or a["nombre"])
    hecho = AccionHecha(tipo="comando", hecho=a["nombre"], salida=r.stdout.strip()[-500:])
    if a.get("mensaje") and a.get("al_hilo"):
        hecho.hilo = _al_hilo(ctx, id, proveedor, a["mensaje"].replace("{texto}", texto), fila, a["nombre"], hilo)
    elif a.get("mensaje"):
        import datetime as dt

        from telar.ordenes.atajo import abrir

        nombre = " ".join(a.get("nombre_hilo", "").split())[:48] or f"{id} {dt.datetime.now():%m/%d %H:%M}"
        problema = abrir(ctx, nombre, a["mensaje"].replace("{texto}", texto))
        if problema:
            raise ErrorDeServicio(f"«{a['nombre']}» se hizo, pero no pude abrir el hilo: {problema}", 502)
        hecho.hilo = nombre
    return hecho


def _accion_del_tipo(ctx, id: str, proveedor: str, a: dict, texto: str, version: str | None, hilo: str = "") -> AccionHecha:
    """Una acción de la ficha del tipo `tarea`: la acción del tipo sobre su archivo (con la versión, si
    vino), el commit de ese archivo, y después el mensaje al hilo si la acción lo lleva."""
    from telar.tipos import ErrorDeFormato
    from telar.tipos import tarea as tipo
    from telar.tipos.carpeta import ErrorDeVersion, NoExiste
    from telar.tipos.indice import compartido

    fn = tipo.ACCIONES.get(a["accion"])
    if fn is None:
        raise ErrorDeServicio(f"«{a['nombre']}»: el tipo no tiene la acción «{a['accion']}»", 502)
    params = a.get("params") or {}
    if a.get("pide") and not texto and any("{texto}" in str(v) for v in [*params.values(), a.get("mensaje", "")]):
        raise ErrorDeServicio(f"«{a['nombre']}» pide texto")
    valores = {k: (v.replace("{texto}", texto) if isinstance(v, str) else v) for k, v in params.items()}
    # «none» es «nadie»: sin dueño, o que vuelva a ser de la persona
    for k in ("persona", "quien"):
        if isinstance(valores.get(k), str) and valores[k].strip().lower() == "none":
            valores[k] = ""
    propio = _junto_a_lo_suyo(ctx, proveedor, id)
    if propio is None and a["accion"] == "editar":
        from telar import mundos

        valores = mundos.params_de_tarea(ctx.config, valores)
    proveedor_tipo = propio or _de_tipo(ctx, proveedor)
    fila = None
    if a.get("mensaje") and a.get("al_hilo"):
        # adónde va el mensaje se busca ANTES de la acción: si la cierra, después no se la encontraría
        from telar.ordenes import _comun
        from telar.ordenes import pendiente

        fila = pendiente._buscar(ctx, _comun.tejer(ctx), id, proveedor=proveedor)
    try:
        from telar.servicios import tipos as servicio

        if a["accion"] in ("cerrar", "completar"):
            servicio.exigir_razon(id, str(valores.get("como") or "hecha"), str(valores.get("nota") or ""))
        if propio is not None:
            # además del archivo, su línea en el índice de la carpeta y un commit de los dos
            servicio.aplicar(ctx, id, a["accion"], valores, version=version)
        else:
            indice = compartido(proveedor_tipo.carpeta, tipo.ARCHIVO, anota=servicio.anotador(ctx.config))
            hecha = indice.aplicar(id, servicio.con_lo_de_aqui(ctx, a["accion"], fn), version=version, **valores)
            if a["accion"] in ("cerrar", "completar"):
                servicio._despertar(ctx, servicio._con_version(hecha))  # las que la esperaban vuelven
    except NoExiste as e:
        raise ErrorDeServicio(str(e), 404) from e
    except ErrorDeVersion as e:
        raise ErrorDeServicio(str(e), 409) from e
    except tipo.ErrorDeAccion as e:
        raise ErrorDeServicio(str(e), 409) from e
    except (TypeError, ErrorDeFormato) as e:
        raise ErrorDeServicio(f"«{a['nombre']}» no se pudo: {e}", 422) from e
    if propio is None:
        _subir(proveedor_tipo.carpeta / f"{id}.md", f"tareas: {id} {a['accion']}")
    hecho = AccionHecha(tipo="comando", hecho=a["nombre"])
    if a.get("mensaje") and a.get("al_hilo"):
        hecho.hilo = _al_hilo(ctx, id, proveedor, a["mensaje"].replace("{texto}", texto), fila, a["nombre"], hilo)
    return hecho


def _subir(archivo, mensaje: str) -> None:
    from telar.servicios.tipos import subir

    subir(archivo, mensaje)


def _hilo_existe(ctx, hilo: str) -> None:
    from telar.ordenes import _comun
    from telar.ordenes import pendiente

    pendiente.destino_elegido(ctx, _comun.tejer(ctx, con_ficha=False), hilo)


def _al_hilo(ctx, id: str, proveedor: str, mensaje: str, fila, nombre: str, hilo: str = "") -> str:
    """Al hilo donde se trabaja la tarea, no a uno nuevo: el de su proyecto (retomándolo si duerme) o,
    sin proyecto, el agente de `[agentes] sin_proyecto` (ver telar.ordenes.pendiente). Con `hilo`, a ese."""
    from telar.ordenes import pendiente

    try:
        datos, _ = pendiente.llevar(ctx, id, texto=mensaje, enviar=True, proveedor=proveedor, fila=fila, a=hilo)
    except ErrorDeServicio as e:
        raise ErrorDeServicio(f"«{nombre}» se anotó, pero no pude llevarlo a su hilo: {e}", 502) from e
    return datos.get("destino", "")
