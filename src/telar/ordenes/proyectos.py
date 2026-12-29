"""`telar proyectos` — todas las unidades del perfil, tengan hilo o no, y abrir una.

    telar proyectos                        la lista: nombre, arquetipo, ruta, cuándo se tocó
    telar proyectos --json
    telar mensaje proyecto:operacion/faro  el hilo de esa unidad (telar.hilo_unidad): va a él si está
                                           abierto, lo retoma con su conversación si se cerró o se
                                           archivó, y si no tiene, le abre uno con el agente ya
                                           cargándola (`telar proyectos abrir` es un alias)
    telar proyectos estado operacion/club "en pausa"
                                           el estado de una iniciativa, en su ficha: uno del
                                           vocabulario de [iniciativas] (telar.iniciativas)
    telar proyectos --migrar               pasar a los tipos de la pantalla (⚙ proyectos, telar.listas)
                                           lo que decían los modos: qué haría, sin escribir
    … --migrar --si                        hacerlo, con respaldo de la configuración, commitearlo
                                           y subirlo; con --local, sin subir

La lista de hilos muestra lo que está abierto; esta muestra de dónde se puede abrir algo.
Es la pantalla «proyectos» del dashboard.

«Cuándo se tocó» es el archivo más reciente de la carpeta, sin contar las carpetas ocultas:
la fecha del documento solo dice cuándo se escribió el estado, y en una carpeta se trabaja
sobre todo en los archivos de al lado.

Al abrirle un hilo nuevo, el agente recibe lo que diga `[agente] proyecto` (de fábrica le pide leer
el documento de la unidad; se puede cambiar por una skill, `/pm {ruta}`) y las tareas abiertas de la
unidad. A uno que se retoma no se le dice nada: su conversación ya lo sabe.
"""

from __future__ import annotations

import os
import re
import shlex
from datetime import datetime, timezone
from pathlib import Path

from telar import estado_propio, hilo_unidad, lectura, listas, objetos
from telar.agente import lanzar
from telar.ordenes import _comun

AYUDA = "Todas las unidades del perfil, y abrir un hilo cargando una."

#: carpetas que no cuentan para «cuándo se tocó»: lo que se regenera solo no es trabajo.
IGNORADAS = frozenset({"node_modules", "__pycache__"})


def reciente(ruta: Path) -> float:
    """El mtime del archivo más reciente bajo `ruta` (o de `ruta`, si es un archivo). 0 si nada."""
    try:
        if ruta.is_file():
            return ruta.stat().st_mtime
    except OSError:
        return 0.0
    mayor = 0.0
    for carpeta, dirs, archivos in os.walk(ruta):
        dirs[:] = [d for d in dirs if not d.startswith(".") and d not in IGNORADAS]
        for a in archivos:
            if a.startswith("."):
                continue
            try:
                mayor = max(mayor, os.stat(os.path.join(carpeta, a)).st_mtime)
            except OSError:
                pass
    return mayor


def mensaje(plantilla: str, **valores: str) -> str:
    """La plantilla de `[agente] proyecto`, llena. Un marcador desconocido queda tal cual."""
    return re.sub(r"\{(\w+)\}", lambda m: valores.get(m.group(1), m.group(0)), plantilla).strip()


#: una línea `clave: valor` del frontmatter (la misma regla que telar.tipos.registro)
_CAMPO_FM = re.compile(r"^([A-Za-z_][\w-]*)[ \t]*:[ \t]?(.*)$")
#: el valor más largo que se lleva de un campo: lo que pasa de eso es un texto, no un dato para mostrar en una fila
LARGO_FM = 300


def frontmatter_de(documento: Path) -> dict[str, str]:
    """Los campos sueltos del frontmatter del documento, `clave: valor`, como texto, en su orden: sin comillas ni el
    comentario del final, y sin los vacíos ni los que pasan de LARGO_FM. Una lista o un mapa (lo que sigue en las
    líneas de abajo) no entra. {} si no tiene frontmatter. Solo se lee el comienzo: el frontmatter va arriba, y un
    documento largo no tiene por qué leerse entero aquí."""
    try:
        with open(documento, encoding="utf-8", errors="ignore") as f:
            cabeza = f.read(4096)
    except OSError:
        return {}
    m = re.match(r"\ufeff?---\r?\n(.*?)\r?\n---", cabeza, re.S)
    if not m:
        return {}
    campos: dict[str, str] = {}
    for linea in m.group(1).splitlines():
        c = _CAMPO_FM.match(linea)
        if not c or c.group(1) in campos:
            continue
        v = c.group(2).strip()
        entre = re.match(r"^([\"'])(.*?)\1\s*(?:#.*)?$", v)
        v = entre.group(2).strip() if entre else re.sub(r"\s+#.*$", "", v)
        if v and len(v) <= LARGO_FM and not v.startswith(("[", "{", "|", ">")):
            campos[c.group(1)] = v
    return campos


#: las filas de una tabla que leen las columnas de los negocios en el dashboard (proyectos › comercial,
#: pagina/src/vistas/dashboard/negocios.ts, `FILAS`): por su nombre sin tildes, mayúsculas ni negritas. Están en la tabla
#: de campos de su documento o en la que deja ahí su CRM (una región que regenera un script).
FILAS_NEGOCIO = frozenset({
    "monto", "valor", "moneda", "etapa", "etapa en el crm", "probabilidad", "dueno", "dueno comercial", "responsable",
    "ultima actividad", "cierre esperado", "fecha de cierre esperada", "fecha de cierre", "estado en el crm",
    "organizacion", "creado", "razon de perdida",
})
#: lo más largo que se lleva de una de esas filas
LARGO_FILA = 160


def _sin_markdown(texto: str) -> str:
    """Una celda en texto: un enlace, su texto; sin negritas, cursivas ni código."""
    texto = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", texto)
    return re.sub(r"\s+", " ", re.sub(r"(\*\*|__|`)", "", texto)).strip()


def filas_de(documento: Path) -> dict[str, str]:
    """Lo que dicen las filas de las tablas del documento que se llaman como FILAS_NEGOCIO («| Monto | 400 CLF |»):
    su nombre normalizado → su celda de al lado, en texto. Fuera de los bloques de código; si una fila está en dos
    tablas, la de más abajo (la región de un CRM va después de la tabla de campos). Sin las vacías ni «—». {} si no
    tiene ninguna."""
    from telar.iniciativas import normalizar

    try:
        texto = documento.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return {}
    salida: dict[str, str] = {}
    en_codigo = False
    for linea in texto.splitlines():
        cuerpo = linea.strip()
        if cuerpo.startswith(("```", "~~~")):
            en_codigo = not en_codigo
            continue
        if en_codigo or not cuerpo.startswith("|"):
            continue
        partes = cuerpo.split("|")
        if len(partes) < 4:
            continue
        clave = re.sub(r"\s+", " ", normalizar(_sin_markdown(partes[1])).replace("_", " ")).strip()
        if clave not in FILAS_NEGOCIO:
            continue
        valor = _sin_markdown(partes[2])
        if valor and valor not in ("—", "-") and len(valor) <= LARGO_FILA:
            salida[clave] = valor
    return salida


def area_de(documento: Path) -> str:
    """El `area:` del frontmatter del documento («area: Norte»), o "" si no la declara."""
    return frontmatter_de(documento).get("area", "")


def vigente(estado: str) -> str:
    """El Estado sin lo tachado: «~~Activo, sin empezar~~ **16-oct: activo**» → «**16-oct: activo**». Lo tachado
    es lo que ya no vale; quien lo tachó dejó al lado lo que sí."""
    return re.sub(r"\s+", " ", re.sub(r"~~.*?~~", "", estado)).strip()


def corto(estado: str, largo: int = 24) -> str:
    """«En pausa por el cliente desde el 9-sep. Ver Notas» → «En pausa por el cliente…»: lo de antes
    del primer punto, coma, dos puntos, paréntesis o punto medio («Activo · PMO: pista» → «Activo»), y no más de
    `largo` letras. Sin lo tachado y sin la fecha de adelante de una nota («16-oct: activo, en la semana 2» →
    «Activo»)."""
    texto = vigente(estado).replace("**", "")
    texto = re.sub(r"^\d{1,2}-[a-zé]{3,4}\.?(-\d{2,4})?\s*:\s*", "", texto, flags=re.I)
    texto = re.split(r"[.,;:(·]|\s[—–-]\s", texto, maxsplit=1)[0].strip()
    texto = texto[:1].upper() + texto[1:]
    return texto if len(texto) <= largo else texto[: largo - 1].rstrip() + "…"


def listar(ctx, tel, plazos: dict[str, dict] | None = None, solo=None) -> list[dict]:
    """Las unidades del perfil, en filas de `telar proyectos --json`. Con `plazos` (ruta → su plazo, de
    telar.servicios.proyectos), cada una lleva el suyo (`plazo`, None si no tiene). `solo`, las de esas rutas."""
    raiz = Path(ctx.config.raiz)
    unidades = lectura.indice(ctx.perfil, raiz)
    hilo_de = hilo_unidad.cual(ctx, tel)
    fuente = _comun.fuente_ficha(ctx.config)
    internos = {x.casefold() for x in ctx.perfil.internos}
    salida = []
    for relativa, (arquetipo, documento) in unidades.items():
        if solo is not None and relativa not in solo:
            continue
        ficha = _comun.leer_ficha(documento, arquetipo, fuente)
        nombre = lectura.etiqueta(arquetipo.etiqueta, ficha, ctx.perfil.internos) or Path(relativa).name
        campos = (getattr(ficha, "secciones", {}) or {}).get("campos") or {}
        estado = str(campos.get("Estado") or campos.get("Etapa") or "").strip()
        mtime = reciente(raiz / relativa)
        suyo = hilo_de.get(relativa) or hilo_unidad.Candidato("")
        cliente = lectura.etiqueta("{campo:Cliente}", ficha) if "{campo:Cliente}" in (arquetipo.etiqueta or "") else ""
        fm = frontmatter_de(documento)
        salida.append({
            "ruta": relativa,
            # su dirección de objeto (telar.objetos): `telar objeto proyecto:<ruta>`
            "direccion": objetos.direccion_de("proyecto", relativa),
            "nombre": nombre,
            # el cliente, si el nombre lo lleva adelante («Cliente · título»): el dashboard lo destaca
            "cliente": cliente,
            # sin cliente, o con uno que es la casa misma (`internos` del perfil): el dashboard muestra el nombre
            "interno": not cliente or cliente.casefold() in internos,
            # el Estado (o la Etapa, en un deal) de su tabla de campos: corto, y entero aparte
            "estado": corto(estado),
            "estado_completo": vigente(estado),
            # el área que declara el frontmatter del documento («area: Taller»); "" si no la tiene
            "area": fm.get("area", ""),
            # los campos sueltos de su frontmatter, como texto (`{frontmatter:<clave>}`): con qué se agrupan y se
            # describen las iniciativas en el dashboard (`agrupar_iniciativas` de un modo)
            "frontmatter": fm,
            # las filas de sus tablas que leen las columnas de los negocios (el monto, la etapa de su CRM…), si tiene
            **({"filas": filas} if (filas := filas_de(documento)) else {}),
            "arquetipo": arquetipo.nombre,
            **({"programa": True} if arquetipo.programa else {}),
            # no va en la pantalla de proyectos (un programa, o `listar: false`: telar.perfil); sigue siendo un objeto
            **({"fuera_de_listas": True} if arquetipo.fuera_de_listas else {}),
            # su tipo en la pantalla de proyectos (telar.listas), si hay declarados; "", no se lista
            **listas.de_la_fila(ctx.config, arquetipo, fm),
            "modificado": datetime.fromtimestamp(mtime, timezone.utc).isoformat() if mtime else None,
            # su hilo (telar.hilo_unidad): el vivo o, si no hay, el último usado con conversación, que se retoma
            "hilo": suyo.hilo,
            "vivo": suyo.vivo,
            # la máquina donde vive ese hilo, si es otra; "" si es de aquí
            "hilo_en": suyo.maquina,
        })
        if plazos is not None:
            salida[-1]["plazo"] = plazos.get(relativa)
        # el estado que la persona escribió en su documento manda (telar.estado_propio), y se dice si calza con el plazo
        estado_propio.aplicar(salida[-1], arquetipo, salida[-1].get("plazo"))
    salida.sort(key=lambda p: p["nombre"].casefold())
    return salida


#: cuántas tareas de la unidad se nombran en el primer mensaje de su hilo nuevo, y cuánto de cada título
TAREAS, LARGO_TAREA = 8, 90


def tareas_de(ctx, tel, relativa: str, unidades) -> list[dict]:
    """Las tareas abiertas de una unidad, las que la pantalla de proyectos pone en su detalle: las del tipo `tarea` que
    ya piden atención, y las pospuestas de la persona, cuya carpeta es de ella, y no de una unidad más honda; en el orden de la
    lista (telar.lista_tareas)."""
    from telar import lista_tareas
    from telar.fechas import unidad_de
    from telar.ordenes import pendientes
    from telar.proveedores.tareas import nombre_de

    hoy = datetime.now().date()
    del_tipo = (nombre_de(ctx.config), *(p.nombre for p in ctx.config.proveedores_activos() if p.opciones.get("tipo") == "tipo"))
    filas, _ = pendientes.de_proveedores(ctx, tel, hoy, solo=tuple(dict.fromkeys(del_tipo)))
    piden, pospuestas = pendientes.separar(filas, hoy)
    suyas = [f for f in [*piden, *filter(lista_tareas.es_suya, pospuestas)]
             if f["clase"] != "evento" and not f["hecho"] and not f["pestana"] and f["proyecto"]
             and unidad_de(f["proyecto"], unidades) == relativa]
    return lista_tareas.ordenar(suyas, hoy)


def corta(id: str, titulo: str) -> str:
    """Una cosa con su id y su título entre comillas, en una línea y hasta LARGO_TAREA."""
    titulo = " ".join(titulo.split())
    titulo = titulo if len(titulo) <= LARGO_TAREA else titulo[: LARGO_TAREA - 1].rstrip() + "…"
    return " ".join(x for x in (id, f"«{titulo}»") if x)


def linea_tareas(filas: list[dict]) -> str:
    """Las tareas en una línea («Sus tareas abiertas: T84 «Pintar la torre»; …»), hasta TAREAS y todas las urgentes de la persona, y
    de qué son las demás; "" si no hay."""
    from telar import lista_tareas

    if not filas:
        return ""

    hoy = datetime.now().date()
    vistas, resto = lista_tareas.cortar(filas, TAREAS, hoy)
    # las de una idea traen solo su id y su título: no se sabe de qué son
    de = lista_tareas.dice(resto, hoy) if all("cuando" in f for f in resto) else ""
    return ("Sus tareas abiertas: " + "; ".join(
        corta(f["id"], f["texto"]) + (f" (desde el {f['aparece']})" if f.get("aparece") and f.get("sera_mia") else "") for f in vistas)
            + (f"; y {len(resto)} más{f': {de}' if de else ''}" if resto else "") + ".")


def abrir(ctx, tel, relativa: str, *, texto: str = "", nuevo: bool = False, pedido: str = "", foco: bool = True) -> dict:
    """Ir al hilo de esa unidad (telar.hilo_unidad), retomarlo o abrirle uno. Devuelve {hilo, ruta, mensaje, hecho,
    maquina}: `hecho` es «ya estaba», «retomado» o «abierto»; `maquina`, dónde vive si no es aquí.

    - Abierto o dormido: se va a él, y no se le escribe nada (tampoco `texto`).
    - Cerrado o archivado con su conversación: se retoma, por `telar hilo retomar`: en su máquina si es de otra.
      ErrorDeServicio si no se pudo, con lo que dijo (que su máquina no está, y si se puede seguir aquí). Si llevaba más de
      un día quieto, su primer mensaje trae antes lo que cambió en la unidad (telar.novedades); `mensaje` no lo repite.
    - Sin ninguno, o con `nuevo`: uno nuevo, que arranca con el mensaje de `[agente] proyecto` y las tareas abiertas.

    `texto` (telar mensaje: lo que se le pide sobre la unidad) es el primer mensaje del que se retoma o se abre.
    `pedido` (un pedido de otro hilo, telar.servicios.mandar): el primer mensaje del que se retoma, y en uno nuevo va
    después del de siempre, que no reemplaza. Sin `foco`, la ventana de la persona no se mueve al abrir uno nuevo ni al
    ir a uno vivo (retomar lo hace `telar hilo retomar`, como siempre).

    También abre una idea (telar.productos), por su dirección (`idea:<producto>/<id>`) o por su archivo, aunque el perfil no
    la declare: su hilo queda vinculado a su archivo y trabaja en la carpeta de su producto."""
    raiz = Path(ctx.config.raiz)
    unidades = lectura.indice(ctx.perfil, raiz)
    relativa = relativa.strip().strip("/")
    idea = None if relativa in unidades else _idea(ctx, relativa)
    if idea is not None:
        relativa = idea["archivo"]
    elif relativa not in unidades:
        raise ValueError(f"«{relativa}» no es ninguna unidad que declare el perfil")
    est = tel.estado

    suyo = None if nuevo else hilo_unidad.elegir(ctx, tel, relativa)
    if suyo is not None:
        # ya tiene un hilo: no se abre otro agente sobre lo mismo
        texto = texto or pedido
        if suyo.vivo:
            if foco:
                _ir(tel, suyo.hilo)
        else:
            _retomar(ctx, suyo.hilo, texto)
        return {"hilo": suyo.hilo, "ruta": relativa, "mensaje": "" if suyo.vivo else texto,
                "hecho": "ya estaba" if suyo.vivo else "retomado", "maquina": suyo.maquina}

    carpeta = raiz / relativa
    if idea is not None and not texto and ctx.config.agente.nombre:
        texto = _de_idea(ctx, idea)
    elif not texto and ctx.config.agente.nombre:
        arquetipo, documento = unidades[relativa]
        ficha = _comun.leer_ficha(documento, arquetipo, _comun.fuente_ficha(ctx.config))
        texto = mensaje(
            ctx.config.agente.proyecto,
            nombre=lectura.etiqueta(arquetipo.etiqueta, ficha, ctx.perfil.internos) or Path(relativa).name,
            ruta=relativa,
            carpeta=str(carpeta),
            documento=str(documento),
        )
        try:
            texto = "\n\n".join(x for x in (texto, linea_tareas(tareas_de(ctx, tel, relativa, unidades))) if x)
        except Exception:  # noqa: BLE001 - las tareas son un extra: sin poder leerlas, el hilo se abre igual
            pass
    texto = "\n\n".join(x for x in (texto, pedido.strip()) if x)
    from telar.ordenes.pendiente import _con_nombre

    nombre = _nombre_libre(ctx, tel, relativa, _con_nombre({"ref": idea["id"], "texto": idea["titulo"]}) if idea else "")
    est.desarchivar(nombre)

    carpeta_hilo = hilo_unidad.carpeta(ctx.config, carpeta)
    lanz = None
    if ctx.config.agente.nombre:
        lanz = lanzar.nuevo(ctx.config, nombre, carpeta_hilo, texto)
    if lanz is None:
        tel.mux.crear_tab(nombre, ruta=carpeta_hilo, foco=foco)
    else:
        tel.mux.crear_tab(nombre, ruta=lanz.carpeta, comando=lanz.comando, foco=foco)
    est.vincular(nombre, relativa)
    lanzar.anotar(ctx.config, nombre, lanz)
    if foco:
        _ir(tel, nombre)
    return {"hilo": nombre, "ruta": relativa, "mensaje": texto if lanz else "", "hecho": "abierto", "maquina": ""}


def _idea(ctx, ruta: str) -> dict | None:
    """La idea de esa dirección o de ese archivo, con sus tareas; None si no es una."""
    from telar import productos

    if not ruta.startswith("idea:"):
        suya = productos.de_archivo(ctx.config, ruta)
        if suya is None:
            return None
        ruta = "idea:" + "/".join(suya)
    try:
        return productos.ver_con_tareas(ctx, ruta)
    except productos.ErrorDeProductos as e:
        raise ValueError(str(e)) from e


def _de_idea(ctx, idea: dict) -> str:
    """El primer mensaje del hilo nuevo de una idea: cuál es, dónde está y sus tareas abiertas."""
    tareas = linea_tareas([{"id": t["id"], "texto": t["titulo"]} for t in idea["tareas"]])
    return "\n\n".join(x for x in (
        f"Carga la idea «{idea['titulo']}» ({idea['direccion']}): lee {Path(ctx.config.raiz) / idea['archivo']} y el "
        f"documento de su producto, en {idea['producto']}. Dime en qué está y qué sigue.", tareas) if x)


def _nombre_libre(ctx, tel, relativa: str, base: str = "") -> str:
    """El nombre del hilo nuevo de una unidad: `base` o el de su carpeta, como los que abre tejer, o numerado si ya es de otro. Se
    reutiliza el de uno cerrado de esta misma unidad que no tiene conversación que retomar (es el mismo hilo volviendo);
    no el de uno que sí (`nuevo`: quedaría tapada), ni el de un hijo o un efímero de la misma carpeta."""
    est = tel.estado
    propios = {c.hilo: c for c in hilo_unidad.candidatos(ctx, tel).get(relativa, ()) if not c.vivo and not c.maquina}
    ocupados = {*tel.vivos, *est.vinculos(), *est.sesiones(), *est.ajenos(viejos=True)}
    base = base or Path(relativa).name or relativa
    nombre, n = base, 1
    while nombre in ocupados and not (nombre in propios and not hilo_unidad.se_retoma(ctx, propios[nombre])):
        n += 1
        nombre = f"{base} {n}"
    return nombre


def _retomar(ctx, hilo: str, texto: str) -> None:
    """`telar hilo retomar`, aquí o en su máquina, con lo que dice capturado: su queja es el error."""
    from telar.servicios import en_proceso

    argv = ["retomar", f"--hilo={hilo}", *([f"--texto={texto}"] if texto else [])]
    en_proceso.o_falla(en_proceso.correr(ctx, "hilo", argv), "telar hilo retomar")


def _ir(tel, nombre: str) -> None:
    hilo = next((h for h in tel.mux.hilos() if h.nombre == nombre), None)
    if hilo is not None:
        tel.mux.ir(hilo.id)


def _estado(ctx, o) -> int:
    """`telar proyectos estado <ruta> <estado>`: sin estado, dice el vocabulario."""
    from telar.servicios import ErrorDeServicio
    from telar.servicios import proyectos as servicio

    if not o.ruta or not o.estado:
        estados = ctx.config.iniciativas.estados
        return _comun.queja("telar proyectos estado <ruta> <estado>"
                            + (f"; el estado, uno de: {', '.join(estados)}" if estados else "; no hay [iniciativas] estados"))
    try:
        r = servicio.cambiar_estado(ctx, o.ruta, o.estado).model_dump(mode="json")
    except ErrorDeServicio as e:
        return _comun.queja(str(e))
    if o.json:
        return _comun.escribir_json(r)
    if r["cambio"]:
        print(f"{r['archivo']} · estado: {r['antes'] or '—'} → {r['estado']} (desde {r['estado_desde']}; sin commitear)")
    else:
        print(f"{r['archivo']} · ya estaba en «{r['estado']}» ({r['antes']}): no lo toqué")
    return 0


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("proyectos", AYUDA)
    p.add_argument("verbo", nargs="?", choices=("abrir", "estado"),
                   help="abrir: un hilo cargando esa unidad; estado: cambiar el de una iniciativa")
    p.add_argument("ruta", nargs="?", default="", help="con abrir o estado: la unidad, relativa a la raíz")
    p.add_argument("estado", nargs="?", default="", help="con estado: uno del vocabulario de [iniciativas]")
    p.add_argument("--json", action="store_true", help="los datos, en una línea")
    p.add_argument("--migrar", action="store_true", help="pasar a los tipos (⚙ proyectos) lo que decían los modos: lo muestra")
    p.add_argument("--si", action="store_true", help="con --migrar: hacerlo")
    p.add_argument("--local", action="store_true", help="con --migrar --si: commitear sin subir")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    if o.migrar:
        return _comun.queja("--migrar va solo") if o.verbo else _migrar(ctx, o)
    if o.si or o.local:
        return _comun.queja("--si y --local van con --migrar")
    if o.verbo == "abrir" and not o.ruta:
        return _comun.queja("¿cuál? telar mensaje proyecto:<ruta relativa a la raíz>")
    if o.verbo == "estado":
        return _estado(ctx, o)

    if o.verbo != "abrir":
        from telar.servicios import proyectos as servicio

        r = servicio.lista(ctx)
        if o.json:
            return _comun.escribir_json(r.model_dump(mode="json"))
        lista = [x.model_dump() for x in r.proyectos]
        ancho = min(max((len(x["nombre"]) for x in lista), default=0), 48)
        for x in lista:
            nombre = x["nombre"] if len(x["nombre"]) <= ancho else x["nombre"][: ancho - 1] + "…"
            fecha = (x["modificado"] or "")[:10]
            marca = "●" if x["vivo"] else "·" if x["hilo"] else " "
            print(f"{marca} {nombre:<{ancho}}  {fecha}  " + _comun.tenue(f"{x['arquetipo']} · {x['ruta']}"))
        programas = f" · {_comun.plural(len(r.programas), 'programa')} aparte" if r.programas else ""
        print(_comun.tenue(f"{len(lista)} unidades{programas} · ● con hilo abierto · telar mensaje proyecto:<ruta>"))
        return 0

    from telar.direcciones import direccion_de
    from telar.servicios import ErrorDeServicio
    from telar.servicios import atajos as servicio_atajos

    _comun.alias("telar proyectos abrir", f"telar mensaje {shlex.quote(direccion_de('proyecto', o.ruta))}")
    try:
        r = servicio_atajos.abrir_unidad(ctx, o.ruta).model_dump(mode="json")
    except ErrorDeServicio as e:
        return _comun.queja(str(e))
    if o.json:
        return _comun.escribir_json(r)
    print(f"{r['hilo']} · {r['hecho']}" + (f" en {r['maquina']}" if r["maquina"] else ""))
    if r["mensaje"]:
        print(_comun.tenue(f"  {r['mensaje']}"))
    return 0


def _migrar(ctx, o) -> int:
    """`--migrar`: los tipos que quedarían y las líneas que salen de los modos; con `--si`, hacerlo."""
    from telar import columnas_raiz
    from telar.config import ErrorDeConfig

    cfg = ctx.config
    if o.si and cfg.columnas_archivo is not None:
        from telar import temas

        atraso = temas.atrasado(cfg.columnas_archivo)
        if atraso:
            return _comun.queja(atraso)
    try:
        plan = listas.migrar(ctx, ver=not o.si)
    except (ErrorDeConfig, OSError) as e:
        return _comun.queja(f"no migré nada: {e}", 1)
    res = None
    if plan["escrito"] and not plan["ya"] and cfg.columnas_archivo is not None and plan["archivo"] == str(cfg.columnas_archivo):
        res = columnas_raiz.subir(cfg.columnas_archivo, estado=Path(cfg.estado), empujar=not o.local)
        plan["git"] = res.json() if res is not None else None
    if o.json:
        return _comun.escribir_json(plan)
    if plan["ya"] and not plan["modos"]:
        print("los tipos ya están declarados, y ningún modo los dice: no hay nada que migrar")
        return 0
    if plan["ya"]:
        print(_comun.fuerte("los tipos ya están declarados: se quedan como están"))
    else:
        print(_comun.fuerte(f"{plan['archivo']}  ") + _comun.tenue(f"(según el modo «{plan['modo']}»)"))
        print("\n" + listas.con_listas("", listas.leer({x["clave"]: {k: x[k] for k in ("nombre", "icono", "forma", "carpetas")}
                                                        for x in plan["listas"]})))
    if plan["sin_listar"]:
        print(_comun.tenue(f"sin tipo (no se listan): {', '.join(plan['sin_listar'])}"))
    for m, claves in plan["modos"].items():
        print(f"  − [modos.{m}] {', '.join(claves)}  " + _comun.tenue(f"({plan['configuracion']})"))
    for x in plan["avisos"]:
        print(_comun.amarillo(f"  ! {x}"))
    if plan["respaldo"]:
        print(_comun.tenue(f"respaldo: {plan['respaldo']}"))
    if not o.si:
        print(_comun.tenue("nada escrito · telar proyectos --migrar --si lo hace"))
        return 0
    if not plan["escrito"] or plan["ya"] or plan["archivo"] != str(cfg.columnas_archivo or ""):
        print("hecho")
        return 0
    from telar.ordenes.temas import _decir_git

    return _decir_git(res, False, cfg.columnas_archivo, empujar=not o.local)
