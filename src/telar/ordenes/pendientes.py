"""`telar pendientes` — todo lo que está por hacer, junto y con su hilo al lado. **Alias** de `telar objeto tarea:`
(docs/contratos.md): entrega lo mismo de siempre y avisa, en una línea, por stderr.

    telar objeto tarea:                      las tareas, las de archivo y las casillas
    telar objeto tarea: --lugar casilla      solo las casillas de los documentos
    telar objeto tarea: --fuera-de-formato   y los demás filtros de aquí, con el mismo nombre

Este módulo sigue siendo el que junta las filas que muestran `telar hoy` y la página. Los pendientes no los inventa telar: salen de la sección que el perfil declara
`pendientes` en cada documento, y de los proveedores que la configuración
encienda. Aquí se juntan, se les pone el hilo al que le tocan y se les da una
referencia con que agarrarlos:

    telar pendientes                   los de los hilos que hay
    telar pendientes --repo            los de todas las unidades del repositorio
    telar pendientes --proveedores     además, los que digan las fuentes declaradas
    telar pendientes --json            para una barra, un editor u otro agente

La referencia (`faro:2`) es lo que entiende `telar mensaje tarea:faro:2`, que se lleva
esa casilla al hilo donde se trabaja. Los de un proveedor vienen con su propia
referencia estable, la que use el proveedor.

**El formato de una casilla.** Una casilla dice de quién es y qué hay que hacer:

    - [ ] @Ana Pérez: revisar el contrato @deadline(2026-12-20)

Sin la marca, es del `responsable:` del frontmatter de su documento (la fila lo dice:
`dueno_de: "documento"`). Una casilla que no cumple el formato no se adivina ni se
esconde: su fila lo dice en `fuera_de_formato`, una frase corta, y la página la muestra
aparte. Está fuera de formato si no se sabe de quién es (ni la línea ni el documento lo
dicen), o si solo copia una tarea: empieza con uno o más códigos de tareas que existen
(«T620: …», «T624, T625: …»). Para el proceso que las corrige:

    telar objeto tarea: --fuera-de-formato    las de todas las unidades que no cumplen el formato
    telar objeto tarea: --sin-marca           las que heredan su responsable: les falta la marca propia
"""

from __future__ import annotations

import datetime as dt
import re
import shutil

from telar import objetos
from telar.direcciones import direccion_casilla
from telar.ordenes import _comun
from telar.tipos import tarea as tipo_tarea

AYUDA = "Alias de telar objeto tarea: (lo que está por hacer, junto y con su hilo al lado)."


def juntar(ctx, tel: _comun.Telar, *, repo: bool = False, hechos: bool = False) -> list[dict]:
    """Los pendientes de los documentos: los de cada hilo, y con `repo`, los de todos.

    Devuelve diccionarios ya listos para JSON, con `ref`, `hilo` y `ruta`: es la
    misma lista que dibuja la terminal, para que no haya dos verdades.
    """
    salida: list[dict] = []
    vistos: set[str] = set()

    # varios hilos pueden estar en la misma carpeta (el del proyecto y los de una minuta, un tema, un hijo): su
    # documento es uno, así que sus casillas van una vez, con uno de ellos. Antes iban una vez por hilo, y un
    # proyecto con cuatro hilos mostraba cada pendiente cuatro veces (y una casilla con id daba el 409 de «el id
    # se copió con la línea»). Va con el que está vivo, si hay uno: es donde se trabaja
    for hilo in sorted(tel.hilos, key=lambda h: h.nombre not in tel.vivos):
        ficha = hilo.ficha
        if ficha is None or not ficha.pendientes:
            continue
        relativa = tel.relativa(hilo.ruta)
        if relativa in vistos:
            continue
        vistos.add(relativa)
        for i, pendiente in enumerate(ficha.pendientes, 1):
            if pendiente.hecho and not hechos:
                continue
            salida.append(
                _fila(pendiente, ref=f"{hilo.nombre}:{i}", hilo=hilo.nombre, ruta=relativa)
            )

    fuente = _comun.fuente_ficha(ctx.config)
    if repo:
        for relativa, (arquetipo, documento) in sorted(tel.unidades.items()):
            if relativa in vistos:
                continue
            for i, pendiente in enumerate(_pendientes_de(ctx.config, documento, arquetipo, fuente), 1):
                if pendiente.hecho and not hechos:
                    continue
                salida.append(_fila(pendiente, ref=f"{relativa}:{i}", hilo="", ruta=relativa))

    return salida


#: las casillas de cada documento de unidad, como salieron de su ficha: documento → (su fecha y tamaño, la configuración
#: y el arquetipo con que se leyó, las casillas). `telar hoy` lee las de todo el repositorio (cientos de documentos) en
#: cada pedido, y casi ninguno cambió desde el anterior. Las casillas solo dependen del texto, del arquetipo y del
#: proveedor de la ficha (`[ficha]`, de la configuración): con otro de ellos se lee de nuevo
_PENDIENTES: dict[str, tuple[tuple[int, int], object, object, tuple]] = {}


def _pendientes_de(config, documento, arquetipo, fuente) -> tuple:
    try:
        st = documento.stat()
        marca = (st.st_mtime_ns, st.st_size)
    except OSError:
        marca = None
    guardado = _PENDIENTES.get(str(documento))
    if marca is not None and guardado is not None and guardado[0] == marca and guardado[1] is config \
            and guardado[2] is arquetipo:
        return guardado[3]
    pendientes = tuple(_comun.leer_ficha(documento, arquetipo, fuente).pendientes)
    if marca is not None:
        _PENDIENTES[str(documento)] = (marca, config, arquetipo, pendientes)
    return pendientes


def _fila(pendiente, *, ref: str, hilo: str, ruta: str) -> dict:
    # una casilla con id (telar.vinetas) se nombra por él y no por su lugar: `faro:c-1a2b3c` sigue siendo la
    # misma aunque se agreguen casillas arriba; sin id, su lugar en el documento (`faro:2`), como siempre
    ident = getattr(pendiente, "id_casilla", "")
    if ident:
        ref = f"{ref.rsplit(':', 1)[0]}:{ident}"
    cuerpo = _comun.json_pendiente(pendiente, ref=ref)
    cuerpo["hilo"] = hilo  # vacío si la unidad no tiene hilo abierto: la clave va igual
    cuerpo["ruta"] = ruta
    cuerpo["proveedor"] = ""
    # y su dirección, `tarea:c-1a2b3c`, que no cambia aunque el documento cambie. Sin id, ninguna: su `ref`
    # sirve para el minuto siguiente, no para guardarla
    cuerpo["direccion"] = direccion_casilla(ident, ruta or hilo) if ident else ""
    # si otras casillas del documento dicen lo mismo, cuál es de ellas (telar.lectura): con eso se le escribe
    # a esta y no a otra. None si es la única con ese texto
    de = getattr(pendiente, "de", 0)
    cuerpo["repetida"] = {"cual": pendiente.cual, "de": de} if de > 1 else None
    # la fecha límite que dice la viñeta (`@deadline(…)`): así vence como una tarea
    cuerpo["cuando"] = f"{pendiente.vence}T00:00" if getattr(pendiente, "vence", "") else None
    cuerpo["url"] = ""
    return cuerpo


#: la línea empieza con uno o más códigos de tareas («T620: …», «T624, T625: …», «T7 y T8 — …»): el patrón del
#: código es el del tipo tarea (telar.tipos.tarea.CODIGO), no uno escrito aquí
_COPIA = re.compile(rf"^\s*\[?((?:{tipo_tarea.CODIGO.pattern})(?:\s*(?:,|/|&|\+|\by\b|\band\b)\s*(?:{tipo_tarea.CODIGO.pattern}))*)\]?"
                    r"\s*(?::|·|—|–|-(?=\s))")


def _su_id(fila: dict) -> str:
    from telar.ordenes.pendiente import id_casilla

    return id_casilla(fila)


def parece_copia(fila: dict) -> bool:
    """Si una casilla podría copiar una tarea, sin saber cuáles existen: su id tiene la forma del de una tarea, o su
    texto empieza con un código."""
    if fila.get("proveedor"):
        return False
    return bool(tipo_tarea.CODIGO.fullmatch(_su_id(fila)) or _COPIA.match(fila.get("texto") or ""))


def codigos_de(texto: str, ident: str = "") -> list[str]:
    """Los códigos de tareas que podría copiar una casilla, existan o no: su id, si tiene la forma del de una tarea, y los
    del comienzo de su texto."""
    salida = [ident] if ident and tipo_tarea.CODIGO.fullmatch(ident) else []
    if (m := _COPIA.match(texto or "")):
        salida += tipo_tarea.CODIGO.findall(m.group(1))
    return list(dict.fromkeys(salida))


def copiadas(fila: dict, tareas: frozenset[str] | set[str]) -> list[str]:
    """Las tareas que copia una casilla: la de su `<!-- id: … -->`, si es el id de una (o uno que tuvo, `antes`), y las
    que nombra al comienzo de su texto («T620: …»). `tareas`: los códigos de las que existen (telar.servicios.tipos.ids)."""
    if not parece_copia(fila):
        return []
    return [c for c in codigos_de(fila.get("texto") or "", _su_id(fila)) if c in tareas]


def sin_codigos(texto: str) -> str:
    """El texto de una casilla sin los códigos de tareas con que empieza («T620: Pedir el plano» → «Pedir el plano»)."""
    m = _COPIA.match(texto)
    return texto[m.end():].strip() if m else texto.strip()


def motivo_fuera_de_formato(fila: dict, tareas: frozenset[str] | set[str]) -> str:
    """Por qué una casilla de un documento no cumple el formato, en una frase corta; "" si lo cumple. `tareas`: los
    códigos de las tareas que existen (telar.servicios.tipos.ids). Lo de un proveedor no es una casilla: ""."""
    if fila.get("proveedor"):
        return ""
    if (copias := copiadas(fila, tareas)):
        return f"copia la tarea {copias[0]}" if len(copias) == 1 else f"copia las tareas {', '.join(copias)}"
    if not (fila.get("dueno") or "").strip():
        return "no dice de quién es"
    return ""


def con_formato(filas: list[dict], tareas: frozenset[str] | set[str] = frozenset()) -> list[dict]:
    """`fuera_de_formato` en cada casilla de un documento: el motivo, o "" si cumple el formato. Los códigos de tareas
    que traen las filas de un proveedor del tipo (`tarea:T84`) también cuentan como existentes."""
    conocidas = set(tareas) | {f["direccion"].split(":", 1)[1] for f in filas
                               if f.get("proveedor") and str(f.get("direccion") or "").startswith("tarea:")}
    for f in filas:
        if not f.get("proveedor"):
            f["fuera_de_formato"] = motivo_fuera_de_formato(f, conocidas)
    return filas


def _local(cuando) -> str | None:
    """La hora de un ítem, en la hora de esta máquina y sin zona.

    Un proveedor de calendario entrega datetimes CON zona; escribirlos tal cual mezclaba
    en la misma lista «09:00» de aquí con «09:00» de otro huso, y `hoy` ordena y muestra
    esas cadenas. Traducir primero es lo único que hace comparable una agenda.
    """
    if cuando is None:
        return None
    if getattr(cuando, "tzinfo", None) is not None:
        cuando = cuando.astimezone().replace(tzinfo=None)
    return cuando.isoformat(timespec="minutes")


def con_mundo(config, filas: list[dict]) -> list[dict]:
    """El mundo de cada fila (telar.mundos, `[mundos]`): una tarea de un proveedor, el que dice y, si no
    dice, el de su proyecto; una casilla de un documento, el de la carpeta del documento. El `area` que diera un proveedor
    de antes queda traducida y no sale en la fila."""
    from telar import mundos

    for f in filas:
        f["mundo"] = mundos.de_fila(config, f)
        f.pop("area", None)
    return filas


def _carpeta_de(origen: str) -> str:
    """El origen de una tarea, si es una carpeta del repositorio («trabajo/negocio/x»); "" si es otra
    cosa (un correo, una url, una ruta absoluta)."""
    origen = origen.strip().split("#")[0]
    if not origen or ":" in origen or origen.startswith(("/", ".", "~")) or " " in origen:
        return ""
    return origen.strip("/")


def _de_otro(datos: dict) -> dict:
    """A quién espera una tarea (`espera`, sin la @), desde cuándo la tiene otro (`desde`) y lo último que le pasó
    (`ultimo`: fecha, clase y texto), lo que el proveedor diga; nada de lo que no diga, para no engordar cada fila."""
    salida: dict = {}
    espera = str(datos.get("espera") or "").strip().lstrip("@")
    if espera:
        salida["espera"] = espera
    if datos.get("desde"):
        salida["desde"] = str(datos["desde"])
    u = datos.get("ultimo")
    if isinstance(u, dict) and u.get("texto"):
        salida["ultimo"] = {"fecha": str(u.get("fecha") or ""), "tipo": str(u.get("tipo") or ""), "texto": str(u["texto"])}
    return salida


def de_proveedores(ctx, tel: _comun.Telar, dia: dt.date, *, solo: tuple[str, ...] | None = None,
                   aparte: bool = False) -> tuple[list[dict], list[str]]:
    """Lo que aportan las fuentes declaradas, ya enrutado al hilo que le toca. `aparte`: también las que se cerraron por deducción y
    nadie ha confirmado (`cierre`) y las de «algún día» (`algun_dia`), que la lista dice por separado.

    `solo` limita la consulta a esos proveedores: buscar una tarea no necesita bajar el calendario."""
    _comun.asegurar_proveedores(ctx.config)
    activos = [p for p in ctx.config.proveedores_activos() if solo is None or p.nombre in solo]
    # un proveedor que vive en otra máquina (`en`) se le pide a ella: sus archivos están allá (ver telar.alla)
    from telar import alla
    from telar.proveedores import Reparo

    items, fallas = alla.consultar(ctx.config, activos, dia)
    # las que viven junto a lo suyo no son de un proveedor declarado, sino de lo que declara su repositorio: van bajo el
    # nombre de las del tipo `tarea`, y se leen siempre en la copia de aquí
    from telar.proveedores import tareas as mod_tareas
    from telar.servicios.tipos import es_agente, mias_de

    de_repo: dict[str, str] = {}
    if solo is None or mod_tareas.nombre_de(ctx.config) in solo:
        propias, sus_fallas = mod_tareas.DeCarpeta(ctx).leidas()
        dadas = {i.id for i in items if i.proveedor == mod_tareas.nombre_de(ctx.config)}
        de_repo = {i.id: i.datos["repo"] for i in propias if i.id not in dadas}
        items = [*items, *(i for i in propias if i.id not in dadas)]
        fallas = [*fallas, *sus_fallas, *(Reparo(f"hay dos tareas con el id {i.id}: una en la carpeta de las tareas") for i in propias
                                          if i.id in dadas)]
    if not aparte:
        items = [i for i in items if not (i.datos or {}).get("cierre") and not (i.datos or {}).get("algun_dia")]
    # los proveedores que dan ficha (`detalle`, o los del tipo `tarea`, que la arman ellos): un clic en su
    # tarea la abre en vez de ir al hilo
    con_ficha = {p.nombre for p in ctx.config.proveedores_activos()
                 if p.opciones.get("detalle") or p.opciones.get("tipo") == "tipo"} | {mod_tareas.nombre_de(ctx.config)}
    # los del tipo `tarea` dan objetos con dirección (`tarea:T84`, telar.objetos); los demás, ítems sueltos
    del_tipo = {p.nombre for p in ctx.config.proveedores_activos() if p.opciones.get("tipo") == "tipo"} | {
        mod_tareas.nombre_de(ctx.config)}
    # un proveedor con `pestana` no suma pendientes: sus ítems van a una pestaña propia (un feed)
    pestanas = {p.nombre: str(p.opciones.get("pestana") or "") for p in ctx.config.proveedores_activos()}
    # y uno de lectura no da tareas: lo que hay por leer no es de nadie
    de_lectura = {p.nombre for p in ctx.config.proveedores_activos() if p.opciones.get("vista") == "lectura"}
    # el mundo de los ítems que no dicen el suyo (un calendario del trabajo): `mundo`, o el `area` de antes
    mundos_de = {p.nombre: {"mundo": str(p.opciones.get("mundo") or ""), "area": str(p.opciones.get("area") or "")}
                 for p in ctx.config.proveedores_activos()}

    def su_mundo(item) -> dict:
        suyo = {k: str((item.datos or {}).get(k) or "") for k in ("mundo", "area")}
        return suyo if any(suyo.values()) else mundos_de.get(item.proveedor, suyo)

    # la del tipo `tarea` que no dice de quién es toma el responsable de su unidad, si el perfil lo declara
    from dataclasses import replace

    from telar import herencia

    de_unidad, dichas = herencia.DeSuUnidad(ctx), {}
    if de_unidad.hay:
        for n, i in enumerate(items):
            if i.proveedor not in del_tipo or i.clase == "evento":
                continue
            d = {k: str((i.datos or {}).get(k) or "") for k in ("dueno", "quien_la_tiene", "espera", "impedimento", "origen")}
            if (s := de_unidad.de(_carpeta_de(d["origen"]))) is None:
                continue
            dichas[(i.proveedor, i.id)] = {"arquetipo": s.arquetipo, "responsable": s.responsable,
                                                  "difiere": s.difiere(d["dueno"]), "conflicto": s.conflicto}
            espera = "" if (i.datos or {}).get("decision") else d["espera"]  # la que espera una decisión no la tiene un tercero
            if herencia.la_hereda(dueno=d["dueno"], quien=d["quien_la_tiene"], espera=espera, impedimento=d["impedimento"],
                                  repo=de_repo.get(i.id, "")):
                items[n] = replace(i, datos={**i.datos, "dueno": s.responsable, "dueno_de": "unidad"})

    suyas = mias_de(ctx, dia)  # cuáles son de la persona de aquí

    def es_mia(item, datos: dict) -> bool:
        if item.proveedor in del_tipo:
            return suyas.item(datos, repo=de_repo.get(item.id, ""))
        return item.proveedor not in de_lectura and suyas.de_otra_fuente(datos)

    de_agente: dict[str, bool] = {}

    def la_tiene(item, datos: dict) -> str:
        """Quién puede moverla hoy: lo que dice su archivo (`quien_la_tiene`) o, si es de antes y no lo dice, lo que se sabe: un
        tercero si espera, un agente si su dueño es uno. "" si no se sabe."""
        if item.proveedor not in del_tipo or datos.get("quien_la_tiene"):
            return str(datos.get("quien_la_tiene") or "")
        if datos.get("espera"):
            return "tercero"
        dueno = str(datos.get("dueno") or "").strip()
        if dueno not in de_agente:
            de_agente[dueno] = bool(dueno) and es_agente(ctx, dueno)
        return "agente" if de_agente[dueno] else ""

    def cuando_aparezca(item) -> dict:
        datos = item.datos or {}
        if item.clase == "evento" or not (datos.get("cierre") or datos.get("algun_dia")
                                          or tipo_tarea.es_despues(str(datos.get("aparece") or ""), dia)):
            return {}
        suya = (suyas.sera(datos, repo=de_repo.get(item.id, "")) if item.proveedor in del_tipo
                else es_mia(item, {**datos, "aparece": ""}))
        return {"sera_mia": suya, **({"algun_dia": True} if datos.get("algun_dia") else {})}

    filas = []
    for item in items:
        destino = _comun.enrutar(tel, f"{item.titulo} {item.id}", hilo=item.hilo)
        filas.append(
            {
                "texto": item.titulo,
                "hecho": bool((item.datos or {}).get("cierre")),
                "en_curso": False,
                "id": item.id,
                "origen": item.proveedor,
                "ref": item.id or f"{item.proveedor}:{item.titulo[:24]}",
                "direccion": objetos.direccion_de("tarea", item.id) if item.proveedor in del_tipo and item.id else "",
                "hilo": destino.nombre if destino else "",
                "ruta": tel.relativa(destino.ruta) if destino else "",
                # la carpeta que la tarea dice que es su proyecto, haya o no un hilo ahí (la vista de proyectos)
                "proyecto": _carpeta_de(str((item.datos or {}).get("origen") or "")),
                # de una que vive en la carpeta de lo suyo: cuál. De ahí salen su unidad y su mundo, y cambiarlos es mudarla
                **({"carpeta": str(c)} if (c := (item.datos or {}).get("carpeta")) else {}),
                # los ids que tuvo antes de mudarse: quien la tenía elegida la sigue
                **({"antes": [str(x) for x in a]} if (a := (item.datos or {}).get("antes")) else {}),
                # la idea de la que nació, si nació de una: su hilo es donde se trabaja (telar.servicios.actuar)
                **({"idea": str(i)} if (i := (item.datos or {}).get("idea")) else {}),
                "proveedor": item.proveedor,
                "cuando": _local(item.cuando),
                "clase": item.clase,
                "url": item.url,
                "avance": str((item.datos or {}).get("avance") or ""),
                # por qué la hace la persona («pago · …»), y la decisión suya que espera (`pregunta:…`)
                "impedimento": str((item.datos or {}).get("impedimento") or ""),
                "decision": str((item.datos or {}).get("decision") or ""),
                "ficha": item.proveedor in con_ficha,
                # el que dice el ítem o su proveedor; `con_mundo` lo resuelve con los [mundos] de aquí y se lleva el `area`
                **su_mundo(item),
                "dueno": str((item.datos or {}).get("dueno") or ""),
                # si no lo dice ella, es el responsable de su unidad; y quién es ese, esté o no de acuerdo con el suyo
                **({"dueno_de": "unidad"} if (item.datos or {}).get("dueno_de") == "unidad" else {}),
                **({"unidad": u} if (u := dichas.get((item.proveedor, item.id))) else {}),
                # si es de la persona de aquí (telar.mias): el filtro «mías». Una casilla no lo trae: nunca lo es
                "mia": item.clase != "evento" and es_mia(item, item.datos or {}),
                # cuánto toma: «rapida» o «larga» («foco» las separa en gestión y concentración); "" sin decir
                "tamano": str((item.datos or {}).get("tamano") or ""),
                # el día desde el que pide atención, si lo dice: hasta entonces no va con las demás (`separar`)
                "aparece": str((item.datos or {}).get("aparece") or ""),
                # de una pospuesta, una de algún día o un cierre por confirmar, si es de la persona: hoy no lo es (`mia`), y la lista
                # la cuenta por esto (telar.lista_tareas)
                **cuando_aparezca(item),
                # quién puede moverla hoy, si se sabe: agente, persona (la de aquí u otra: cuál, `mia` y `dueno`), tercero o nadie
                **({"quien_la_tiene": q} if (q := la_tiene(item, item.datos or {})) else {}),
                # de qué nace, si no es de lo de siempre: «cadencia», del ritmo de su proyecto (`clase` es la del ítem)
                "clase_tarea": str((item.datos or {}).get("clase_tarea") or ""),
                # las fechas que prepara, si alguna (telar.cobertura): con ellas la página sabe qué hito tiene quién lo prepare
                **({"prepara": [str(x) for x in p]} if (p := (item.datos or {}).get("prepara")) else {}),
                # las fechas con que puede subir su prioridad: se las lleva `_las_que_suben`, al final
                **({"sube_con": [str(x) for x in p]} if (p := (item.datos or {}).get("sube_con")) else {}),
                # se cerró por deducción y nadie lo ha confirmado: cómo quedó, su razón y qué día
                **({"cierre": dict(c)} if (c := (item.datos or {}).get("cierre")) else {}),
                # va siempre en la vista corta («esta semana»): la destaca el proveedor, o tiene estrella
                "destacada": bool((item.datos or {}).get("destacada")),
                "estrella": bool((item.datos or {}).get("estrella")),
                # de P0 (la más alta) a P3; None si el proveedor no la dice
                "prioridad": (item.datos or {}).get("nivel") if (item.datos or {}).get("nivel") in (0, 1, 2, 3) else None,
                # sus etiquetas: «equipo» la comparte con el equipo (la vista pinta ◉ u ○)
                "etiquetas": [str(e) for e in (item.datos or {}).get("etiquetas") or []],
                "color": str((item.datos or {}).get("color") or ""),
                "pestana": pestanas.get(item.proveedor, ""),
                # quién lo dejó y de cuándo es (AAAA-MM-DD), si el proveedor lo dice: una pestaña de lectura se ordena
                # con ellos (lo que se mandó la persona primero, lo más nuevo arriba)
                "de": str((item.datos or {}).get("de") or ""),
                "fecha": str((item.datos or {}).get("fecha") or ""),
                # a quién espera, desde cuándo la tiene otro y lo último que pasó (la vista «esperando»: lo que otros le
                # deben a la persona); solo si el proveedor lo dice
                **_de_otro(item.datos or {}),
                # un evento: cuándo termina y dónde, para dibujarlo en su alto (el calendario del dashboard), y lo que
                # la persona respondió a la invitación («aceptada», «rechazada», «tentativa», «sin_responder»; "" si no aplica)
                **({"fin": str((item.datos or {}).get("fin") or ""), "lugar": str((item.datos or {}).get("lugar") or ""),
                    "todo_el_dia": bool((item.datos or {}).get("todo_el_dia")),
                    "asistentes": list((item.datos or {}).get("asistentes") or []),
                    "respuesta": str((item.datos or {}).get("respuesta") or "")} if item.clase == "evento" else {}),
            }
        )
    _las_que_suben(ctx, filas, dia)
    return filas, fallas


def _las_que_suben(ctx, filas: list[dict], dia: dt.date) -> None:
    """La prioridad de las que cuelgan de una fecha cercana, y por qué (telar.se_acerca). Leer las fechas recorre los documentos:
    se hace solo si alguna tarea nombra una."""
    if not any(f.get("sube_con") for f in filas):
        return
    from telar import se_acerca
    from telar.servicios import fechas

    se_acerca.subir(filas, [f.model_dump() for f in fechas.lista(ctx, tareas=False).fechas], dia)


def separar(filas: list[dict], dia: dt.date) -> tuple[list[dict], list[dict]]:
    """(las que piden atención ese día, las próximas: las que dicen `aparece` y es después)."""
    from telar import lista_tareas

    piden, proximas, *_ = lista_tareas.apartar(filas, dia)
    return piden, proximas


def _lo_nuevo(o) -> str:
    """La orden que pide hoy lo mismo: `telar objeto tarea:` con los filtros que traía."""
    # sin --proveedores no salían las de archivo: solo las casillas
    partes = ["telar objeto tarea:", *([] if o.proveedores else ["--lugar casilla"]), *(["--todas"] if o.hechos else []),
              *([f"--hilo {o.hilo}"] if o.hilo else []), *([f"--limite {o.limite}"] if o.limite else []),
              *(f"--mundo {m}" for m in o.mundo), *(["--fuera-de-formato"] if o.fuera_de_formato else []),
              *(["--sin-marca"] if o.sin_marca else [])]
    return " ".join(partes)


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("pendientes", AYUDA)
    p.epilog = __doc__
    p.add_argument("--json", action="store_true", help="los datos, en una línea")
    p.add_argument("--repo", action="store_true", help="también los de las unidades sin hilo")
    p.add_argument("--hechos", action="store_true", help="incluir los ya marcados")
    p.add_argument("--proveedores", action="store_true", help="consultar las fuentes declaradas")
    p.add_argument("--hilo", default="", help="solo los de un hilo")
    p.add_argument("--limite", type=int, default=0, metavar="N", help="cuántos mostrar")
    p.add_argument("--mundo", action="append", default=[], metavar="MUNDO",
                   help="solo los de ese mundo de [mundos] (sin-clasificar: los que no calzan en ninguno); se repite")
    p.add_argument("--fuera-de-formato", action="store_true",
                   help="solo las casillas que no cumplen el formato, de todas las unidades, con su motivo")
    p.add_argument("--sin-marca", action="store_true",
                   help="solo las casillas que heredan el responsable de su documento, de todas las unidades")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    _comun.alias("telar pendientes", _lo_nuevo(o))

    from telar.servicios import ErrorDeServicio
    from telar import trabajos
    from telar.servicios import pendientes as servicio

    try:
        r = servicio.pendientes(ctx, repo=o.repo, hechos=o.hechos, proveedores=o.proveedores, hilo=o.hilo,
                                limite=o.limite, mundos=tuple(o.mundo), fuera_de_formato=o.fuera_de_formato,
                                sin_marca=o.sin_marca)
    except ErrorDeServicio as e:
        return _comun.queja(str(e))
    if o.json:
        return _comun.escribir_json(r.model_dump(mode="json"))
    filas = [f.model_dump() for f in r.pendientes]
    fallas = r.fallas

    if not filas and (o.fuera_de_formato or o.sin_marca):
        print(_comun.tenue("ninguna casilla " + ("fuera de formato" if o.fuera_de_formato else "sin marca propia") + "."))
        return 0
    if not filas:
        print(_comun.tenue("nada pendiente en lo que telar alcanza a ver."))
        print(_comun.tenue("  `--repo` mira todas las unidades del perfil, no solo los hilos"
                           + ("." if o.proveedores else "; las tareas con su archivo están en telar objeto tarea:")))
        if r.proximas:
            print(_comun.tenue(f"  {r.proximas} de otros todavía no {'toca' if r.proximas == 1 else 'tocan'} (telar objeto tarea: --proximas)"))
        for falla in fallas:
            print(_comun.tenue(f"  (proveedor caído · {falla})"))
        return 0

    ancho = shutil.get_terminal_size((100, 24)).columns
    en_curso = sum(1 for f in filas if f.get("trabajo"))
    print(_comun.fuerte(f"{len(filas) + r.cortados} pendientes") + _comun.tenue(f"  ·  {en_curso} en curso"))
    for fila in filas:
        casilla = "▣" if fila.get("trabajo") else ("✓" if fila["hecho"] else "☐")
        ref = fila["ref"][:20]
        cola = trabajos.texto(fila.get("trabajo")) or fila["hilo"] or fila["ruta"] or fila["proveedor"]
        if fila.get("sera_mia") and fila.get("aparece"):
            cola = f"desde el {fila['aparece']} · {cola}"
        resto = max(ancho - 34 - len(cola), 20)
        print(f"  {_comun.tenue(f'{ref:<20}')} {casilla} {fila['texto'][:resto]:<{resto}} {_comun.tenue(cola)}")
        # lo que el proceso que corrige necesita ver: por qué está fuera de formato, o de quién la hereda
        if o.fuera_de_formato and fila.get("fuera_de_formato"):
            print(_comun.tenue(f"  {'':<20}   {fila['fuera_de_formato']}"))
        elif o.sin_marca and fila.get("dueno"):
            print(_comun.tenue(f"  {'':<20}   hereda a {fila['dueno']}, el `responsable:` de su documento"))
    if r.cortados:
        print(_comun.tenue(f"  … y {r.cortados} más: {r.cortadas} (sin --limite)"))
    if not o.proveedores and not (o.fuera_de_formato or o.sin_marca):
        print(_comun.tenue("  solo las casillas de los documentos: las tareas con su archivo, en telar objeto tarea:"))
    if r.proximas:
        print(_comun.tenue(f"  {r.proximas} {'próxima' if r.proximas == 1 else 'próximas'} de otros: todavía no toca (telar objeto tarea: --proximas)"))
    for falla in fallas:
        print(_comun.tenue(f"  (proveedor caído · {falla})"))
    return 0
