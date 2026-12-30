"""El espejo: los hilos de otra máquina, vistos desde esta.

Un laptop se apaga; un servidor no. Para ver desde el servidor (y desde la web del celular)
qué hilos tiene el laptop y cuáles esperan algo, el nodo de cada máquina (`telar nodo`) **publica
una foto** de sus hilos en el bus cada 30 s, y las otras la guardan con la hora en que llegó:

    <estado>/espejos/laptop.json

Se publica y no se va a buscar: ninguna máquina necesita entrar a otra, con el laptop apagado nadie
espera un tiempo de espera (quien lee solo mira un archivo), y nadie necesita saber nada de la red
del otro. (Antes se empujaba por ssh, `telar espejo publicar`; el bus lo reemplazó.)

La foto lleva lo que sirve para *mirar* —nombre, semáforo, carpeta, prioridad, tiempo y el
título del documento del hilo— y nada de lo que hay dentro: ni conversaciones ni el estado del
proyecto (que suele traer lo que no se cuenta afuera). De la conversación de cada hilo, solo
cuánto pesa y cuándo creció por última vez (`conv_bytes`, `conv_crecio`): con eso otra máquina
que tiene una copia vieja dice cuánto le falta antes de seguirlo con esta apagada (telar.seguir). Es de solo lectura: ver un hilo del
laptop no lo toca, y entrar a su terminal no es posible desde aquí (su agente vive allá).

Una foto es **vigente** mientras tenga menos de `VIGENTE` segundos; pasado eso el laptop se
da por apagado y se sigue mostrando la última, atenuada y con su edad. El contrato está en
docs/contratos.md.

**Cómo viaja** (`claves`, `empacar`, `abrir`). La foto va comprimida con gzip y sin los archivados, en la clave
`foto.<persona>.<maquina>`; los archivados, comprimidos, en `archivados.<persona>.<maquina>`, solo cuando cambian. Así
cada foto pesa unos pocos KB y no las decenas que pesaba entera: el laptop la sube por un túnel lento, y la misma
conexión lleva los pedidos (14-dic-2026: 80 KB cada pocos segundos tapaban la conexión 10 a 20 s). Un telar de antes
la publicaba entera y sin comprimir en `<persona>.<maquina>`, la clave que él lee: esa se sigue leyendo, y se sigue
publicando solo mientras alguna máquina en línea la mande así (`hace_falta_la_vieja`).
"""

from __future__ import annotations

import gzip
import hashlib
import json
import os
import re
import socket
import tempfile
import time
import zlib
from datetime import datetime
from pathlib import Path

VERSION = 1
#: cómo llegó una foto: entera y sin comprimir, en la clave de antes (un telar de antes), o liviana, en `foto.…`
FORMATO_VIEJO, FORMATO_LIVIANO = 1, 2
#: el prefijo de las claves de la foto liviana y de los archivados, en el almacén del espejo
PREFIJO_FOTO, PREFIJO_ARCHIVADOS = "foto", "archivados"
#: cuánto vive una foto como «en línea» (segundos). El laptop publica cada ~30 s.
VIGENTE = 120.0
#: lo más que se acepta de una foto: un telar con cientos de hilos pesa decenas de KB.
MAXIMO = 2 * 1024 * 1024
NOMBRE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,31}$")

#: qué campos de cada hilo viajan (el resto —ruta absoluta, sesiones, conversaciones— se queda allá)
CAMPOS = ("nombre", "atencion", "vivo", "activo", "prioridad", "tiempo", "visto", "relativa", "arquetipo", "remoto",
          "publico", "etiquetas", "padre", "sin_ver", "atencion_desde", "agente", "dormido", "conv_bytes", "conv_crecio",
           "borradores", "notas", "notas_nuevas", "operando", "de_unidad", "propuesta")
#: de uno cuya terminal telar está operando (telar.rotacion.operacion), lo que viaja en `operando`: la barra de su hilo
OPERANDO = ("operacion", "origen", "paso", "espera", "desde", "paso_desde")
#: de uno que duerme, lo que viaja en `sueno` (telar.dormir.json_dormido sin su conversación): el modal de la página
SUENO = ("desde", "porque", "cede")


def _conversacion(sesiones) -> dict:
    """Cuánto pesa la conversación principal de un hilo aquí y cuándo creció por última vez, sin nada de lo que dice:
    {conv_bytes, conv_crecio}. {} si no tiene, o no está en esta máquina."""
    from telar import rutas

    sid = sesiones[0] if isinstance(sesiones, (list, tuple)) and sesiones and isinstance(sesiones[0], str) else ""
    ruta = rutas.conversacion(sid) if sid else None
    try:
        st = ruta.stat() if ruta is not None else None
    except OSError:
        st = None
    if st is None:
        return {}
    return {"conv_bytes": int(st.st_size),
            "conv_crecio": datetime.fromtimestamp(st.st_mtime).astimezone().isoformat(timespec="seconds")}


#: de cada archivado, lo que viaja (`archivados`, aparte de `hilos`): lo que la barra de otra máquina necesita para
#: listarlo en su ARCHIVO, con su mundo, y retomarlo allá. Ni su conversación ni su ruta
CAMPOS_ARCHIVADO = ("nombre", "relativa", "etiquetas", "padre", "agente", "prioridad", "visto", "actividad")
#: lo más que viaja de archivados (los más recientes primero): un telar con años de archivo no hace crecer sin fin la foto
MAX_ARCHIVADOS = 2000

#: un agente residente en la foto: su carpeta (`secretaria`), su nombre y el mundo que declara su agente.toml ("" ninguno).
#: Viaja para que las otras máquinas lo vean, con su mundo, aunque su carpeta todavía no les llegue (una raíz atrasada)
CLAVE_AGENTE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$")
#: lo más que se acepta de agentes en una foto
MAX_AGENTES = 100


class ErrorDeEspejo(ValueError):
    """Una foto que no se acepta, o un nombre que no sirve."""


def carpeta(config) -> Path:
    return Path(config.estado) / "espejos"


def carpeta_archivados(config) -> Path:
    """Donde se guardan los archivados de cada máquina, aparte de su foto: llegan por su clave y cuando cambian."""
    return carpeta(config) / "archivados"


# ── cómo viaja ─────────────────────────────────────────────────────────────────

def claves(persona: str, maquina: str) -> dict[str, str]:
    """Las claves de una máquina en el almacén del espejo: `vieja` (la entera, la que lee un telar de antes), `foto`
    (la liviana) y `archivados`."""
    return {"vieja": f"{persona}.{maquina}", "foto": f"{PREFIJO_FOTO}.{persona}.{maquina}",
            "archivados": f"{PREFIJO_ARCHIVADOS}.{persona}.{maquina}"}


def de_la_clave(clave: str, persona: str) -> tuple[str, str] | None:
    """(qué es, de qué máquina) para una clave del almacén: ("vieja" | "foto" | "archivados", máquina). None si es de
    otra persona o no se entiende."""
    partes = clave.split(".")
    if len(partes) == 2 and partes[0] == persona:
        return "vieja", partes[1]
    if len(partes) == 3 and partes[0] in (PREFIJO_FOTO, PREFIJO_ARCHIVADOS) and partes[1] == persona:
        return partes[0], partes[2]
    return None


def partir(f: dict) -> tuple[dict, list[dict], str]:
    """(la foto sin los archivados, los archivados, su firma): lo que viaja en cada clave. La firma cambia solo si
    cambian los archivados, y con ella quien publica sabe si tiene que volver a mandarlos."""
    archivados = list(f.get("archivados") or [])
    liviana = {k: v for k, v in f.items() if k != "archivados"}
    firma = hashlib.sha1(json.dumps(archivados, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:16]
    return liviana, archivados, firma


def empacar(datos) -> bytes:
    """JSON comprimido con gzip, sin la hora dentro (dos iguales dan los mismos bytes)."""
    return gzip.compress(json.dumps(datos, ensure_ascii=False).encode(), compresslevel=6, mtime=0)


def abrir(valor: bytes | str) -> str:
    """El texto de lo que llegó: JSON tal cual (un telar de antes) o comprimido con gzip. Lo comprimido se abre con
    tope: más de `MAXIMO` descomprimido se rechaza, como una foto sin comprimir de ese tamaño."""
    if isinstance(valor, str):
        return valor
    if valor[:2] != b"\x1f\x8b":
        try:
            return valor.decode()
        except UnicodeDecodeError as e:
            raise ErrorDeEspejo(f"la foto no es texto: {e}") from e
    d = zlib.decompressobj(16 + zlib.MAX_WBITS)
    try:
        crudo = d.decompress(valor, MAXIMO + 1)
    except zlib.error as e:
        raise ErrorDeEspejo(f"la foto comprimida está rota: {e}") from e
    if len(crudo) > MAXIMO or d.unconsumed_tail:
        raise ErrorDeEspejo(f"la foto pesa más de {MAXIMO // 1024} KB")
    try:
        return crudo.decode()
    except UnicodeDecodeError as e:
        raise ErrorDeEspejo(f"la foto no es texto: {e}") from e


def hace_falta_la_vieja(config, yo: str, ahora: float | None = None) -> bool:
    """Si hay que publicar además la foto entera en la clave de antes: sí mientras alguna otra máquina en línea la
    mande así (un telar de antes, que solo lee esa). Una que no se sabe cómo llegó (guardada por un telar de antes de
    este, aquí) cuenta como de antes, hasta que llegue la siguiente."""
    for f in leer_todos(config, ahora):
        if f.get("nombre") != yo and f.get("en_linea") and f.get("formato") != FORMATO_LIVIANO:
            return True
    return False


def nombre_de_esta_maquina() -> str:
    """El nombre corto y en minúsculas de esta máquina, apto para nombre de archivo."""
    return nombre_valido(socket.gethostname().split(".")[0]) or "maquina"


def nombre_valido(texto: str) -> str:
    """`MacBook de Ana` → `macbook-de-ana`; «» si no queda nada aprovechable."""
    limpio = re.sub(r"[^a-z0-9_-]+", "-", texto.lower()).strip("-_")[:32]
    return limpio if NOMBRE.match(limpio) else ""


#: la dirección de la página de una máquina (`telar serve --web`): esquema, host y puerto, nada más
WEB = re.compile(r"^https?://[A-Za-z0-9.\-]+(:\d{1,5})?$")


def agentes_de(config) -> list[dict]:
    """Los agentes residentes de esta máquina, para su foto: [{clave, nombre, mundo, fuera_de_su_mundo}] (`mundo`, el
    que declara su agente.toml, tal cual, "" ninguno; `fuera_de_su_mundo`, qué pasa con él con otro mundo puesto). []
    sin `[agentes] carpeta` o si no se pudo leer."""
    from telar import agentes as mod_agentes

    try:
        return [{"clave": a.clave, "nombre": a.nombre, "mundo": a.mundo or "", "fuera_de_su_mundo": a.fuera_de_su_mundo}
                for a in mod_agentes.descubrir(config)][:MAX_AGENTES]
    except Exception:  # noqa: BLE001 - sin agentes legibles, la foto de siempre
        return []


def marcas_de(config) -> dict:
    """Las marcas de los agentes que esta máquina eliminó o trajo de vuelta, para su foto ({} si no hay)."""
    from telar import agentes as mod_agentes

    try:
        return mod_agentes.marcas_para_la_foto(config)
    except Exception:  # noqa: BLE001 - sin marcas legibles, la foto de siempre
        return {}


def foto(tel, *, maquina: str, version_telar: str = "", web: str = "", entrada: str = "",
         mirando: list[dict] | None = None,
         vista: str = "", agentes: list[dict] | None = None, marcas: dict | None = None, numeros: dict | None = None,
         unidades: dict[str, dict] | None = None, proyectos: dict[str, dict] | None = None,
         esperan: dict[str, set] | None = None, trabajos: dict[str, dict] | None = None) -> dict:
    """La foto de los hilos de este telar, lista para viajar. Los archivados, aparte (`archivados`), con poco: los suyos,
    no los que aquí se archivaron siendo de otra máquina (`dueno`) ni las ventanas que miran a otra. `web`: la dirección de su
    página, si la sirve (las otras máquinas le reenvían por ahí las terminales de sus hilos). `entrada`: por dónde entra
    la persona a ella, si no es por `web` (la puerta de un servidor); si es la misma, no va. `mirando`: lo que se mira
    aquí, [{maquina, hilo}] (telar.dormir: la máquina de cada uno no lo duerme); None, que no se sabe (no va). `vista`:
    cómo se llama esta máquina en las sesiones con que mira las ventanas de otra (`ver-<n>-<vista>`). `agentes`: sus
    agentes residentes (`agentes_de`); None, no van. `marcas`: las marcas de sus agentes eliminados y traídos de vuelta
    (telar.agentes.marcas_propias), que las otras máquinas respetan mientras su copia del repositorio no trae el
    movimiento; None o vacías, no van. `numeros`: hasta dónde va cada colección aquí (telar.cambios.numeros), para que la
    otra sepa qué le falta. `unidades`: de cada hilo vinculado a una carpeta, lo que decide si es el de ella
    (telar.hilo_unidad.publicado); va en su fila, `unidad`, también en la de un archivado, y `unidades` dice que la foto las trae. None, no van.
    `proyectos`: de qué unidad es cada hilo y cuáles van sin ninguna (telar.hilo_proyecto.de_todos); va en la fila de cada
    abierto, `proyecto` y `sin_proyecto`. `esperan`: por qué espera a la persona cada uno, de lo que no dice su
    fila (telar.bandeja.de_mas, con las decisiones de cada uno); con eso, dónde va en la bandeja de la barra (`bandeja`,
    con sus `decisiones`). None, no va. `trabajos`: a qué hilo se le mandó cada tarea desde aquí
    (telar.trabajos.para_la_foto); None o vacío, no va."""
    from telar import bandeja, hilo_proyecto
    from telar.ordenes import _comun

    de_carpeta = unidades or {}

    hilos, archivados = [], []
    for h in tel.hilos:
        if h.archivado:
            crudo = _comun.json_hilo(h, tel, con_ficha=False)
            if not crudo.get("remoto") and not crudo.get("dueno"):
                archivados.append({**{k: crudo[k] for k in CAMPOS_ARCHIVADO if crudo.get(k) or k == "nombre"},
                                   **({"unidad": de_carpeta[h.nombre]} if h.nombre in de_carpeta else {})})
            continue
        crudo = _comun.json_hilo(h, tel, con_ficha=True)
        hilo = {k: crudo.get(k) for k in CAMPOS}
        dormido = crudo.get("dormido")
        hilo["dormido"] = bool(dormido)
        # de uno que duerme aquí, desde cuándo y por qué (telar.dormir.json_dormido, sin su conversación): con eso la
        # página de otra máquina muestra el mismo modal que la de aquí, y lo despierta solo quien lo pide
        if isinstance(dormido, dict) and dormido.get("desde"):
            hilo["sueno"] = {k: str(dormido.get(k) or "") for k in SUENO}
        # de su conversación, solo el largo y cuándo creció (otra máquina con una copia dice cuánto le falta)
        hilo.update({"conv_bytes": None, "conv_crecio": None, **_conversacion(crudo.get("sesiones"))})
        ficha = crudo.get("ficha") or {}
        hilo["resumen"] = ficha.get("etiqueta") or ficha.get("titulo") or ""
        if h.nombre in de_carpeta:
            hilo["unidad"] = de_carpeta[h.nombre]
        if suyo := (proyectos or {}).get(h.nombre):
            hilo["proyecto"], hilo["sin_proyecto"] = hilo_proyecto.limpio(suyo["proyecto"]), suyo["sin_proyecto"]
        if esperan is not None:
            hilo["bandeja"] = bandeja.de_uno(crudo, esperan.get(h.nombre, ()), bandeja.suyas(esperan, h.nombre),
                                             tras=getattr(esperan, "tras", 0.0))
        hilos.append(hilo)
    salida = {
        "version": VERSION, "maquina": maquina, "telar": version_telar,
        "publicado": datetime.now().astimezone().isoformat(timespec="seconds"),
        "sesion": getattr(tel, "sesion", ""), "web": web, "hilos": hilos,
        "archivados": sorted(archivados, key=lambda a: str(a.get("actividad") or a.get("visto") or ""), reverse=True)[:MAX_ARCHIVADOS],
    }
    if entrada and entrada != web:
        salida["entrada"] = entrada
    if unidades is not None:
        salida["unidades"] = True
    if mirando is not None:
        salida["mirando"] = [{"maquina": str(m["maquina"]), "hilo": str(m["hilo"])} for m in mirando]
    if vista:
        salida["vista"] = vista
    if agentes is not None:
        salida["agentes"] = agentes
    if marcas:
        salida["agentes_marcas"] = marcas
    if trabajos:
        salida["trabajos"] = trabajos
    if numeros:
        from telar import cambios

        salida["cambios"] = {c: [m.n, m.serie] for c, m in numeros.items() if c not in cambios.LOCALES}
    return salida


def _archivado_limpio(a: dict) -> dict:
    """Un archivado de una foto, con solo lo que se sabe leer: textos, etiquetas de texto y una prioridad entera."""
    from telar import hilo_unidad

    limpio: dict = {"nombre": a["nombre"][:200]}
    for k in ("relativa", "padre", "agente", "visto", "actividad"):
        if isinstance(a.get(k), str):
            limpio[k] = a[k][:400]
    if isinstance(a.get("etiquetas"), list):
        limpio["etiquetas"] = [x for x in a["etiquetas"] if isinstance(x, str)][:20]
    if isinstance(a.get("prioridad"), int) and not isinstance(a.get("prioridad"), bool):
        limpio["prioridad"] = a["prioridad"]
    if unidad := hilo_unidad.publicado_limpio(a.get("unidad")):
        limpio["unidad"] = unidad
    return limpio


def validar(datos: object, de: str) -> dict:
    """Lo que llega por la red no se confía: forma conocida, campos conocidos, nada más.

    Devuelve la foto limpia (solo lo que este módulo sabe leer). Levanta `ErrorDeEspejo`."""
    if not NOMBRE.match(de or ""):
        raise ErrorDeEspejo(f"«{de}» no es un nombre de máquina válido (a-z, 0-9, - y _; hasta 32)")
    if not isinstance(datos, dict) or datos.get("version") != VERSION:
        raise ErrorDeEspejo(f"foto de otra versión (esta entiende la {VERSION})")
    crudos = datos.get("hilos")
    if not isinstance(crudos, list):
        raise ErrorDeEspejo("la foto no trae una lista de hilos")
    from telar import bandeja, hilo_proyecto, hilo_unidad

    hilos = []
    for h in crudos:
        if not isinstance(h, dict) or not isinstance(h.get("nombre"), str) or not h["nombre"]:
            raise ErrorDeEspejo("un hilo de la foto no tiene nombre")
        limpio = {k: h.get(k) for k in (*CAMPOS, "resumen") if k in h}
        for k in ("nombre", "atencion", "relativa", "arquetipo", "remoto", "resumen", "visto", "padre", "atencion_desde",
                  "agente", "conv_crecio"):
            if limpio.get(k) is not None and not isinstance(limpio[k], str):
                raise ErrorDeEspejo(f"el campo «{k}» de «{h['nombre']}» no es texto")
        for k in ("sin_ver", "dormido", "de_unidad"):
            if k in limpio and not isinstance(limpio[k], bool):
                del limpio[k]
        sueno = h.get("sueno")
        if limpio.get("dormido") and isinstance(sueno, dict):
            limpio["sueno"] = {k: sueno[k][:200] if isinstance(sueno.get(k), str) else "" for k in SUENO}
        # si telar opera su terminal allá: solo lo que la barra sabe leer, en texto
        if "operando" in limpio:
            op = limpio["operando"]
            limpio["operando"] = ({k: op[k][:40] if isinstance(op.get(k), str) else "" for k in OPERANDO}
                                  if isinstance(op, dict) and isinstance(op.get("paso"), str) else None)
        # la unidad que su máquina le propone (telar.vinculo_solo), en texto
        if "propuesta" in limpio:
            p = limpio["propuesta"]
            limpio["propuesta"] = ({k: p[k][:400] if isinstance(p.get(k), str) else "" for k in ("unidad", "motivo", "cuando")}
                                   if isinstance(p, dict) and isinstance(p.get("unidad"), str) and p["unidad"] else None)
        # cuántas notas tiene a la vista, y cuántas de un hilo o un agente sin ver (telar.notas_hilo; `borradores`, lo de antes)
        for k in ("borradores", "notas", "notas_nuevas"):
            if k in limpio and (isinstance(limpio[k], bool) or not isinstance(limpio[k], int) or not 0 <= limpio[k] <= 1000):
                del limpio[k]
        if "conv_bytes" in limpio and (isinstance(limpio["conv_bytes"], bool) or not isinstance(limpio["conv_bytes"], int)
                                       or limpio["conv_bytes"] < 0):
            limpio["conv_bytes"] = None
        if "etiquetas" in limpio:
            e = limpio["etiquetas"]
            limpio["etiquetas"] = [x for x in e if isinstance(x, str)][:20] if isinstance(e, list) else []
        if unidad := hilo_unidad.publicado_limpio(h.get("unidad")):
            limpio["unidad"] = unidad
        # de qué unidad es, y si va sin ninguna (un telar de antes no lo manda: entonces no se sabe)
        if isinstance(h.get("sin_proyecto"), bool):
            limpio["proyecto"], limpio["sin_proyecto"] = hilo_proyecto.limpio(h.get("proyecto")), h["sin_proyecto"]
        # dónde va en la bandeja (igual: un telar de antes no lo manda, y lo calcula quien la lee)
        if suya := bandeja.limpia(h.get("bandeja")):
            limpio["bandeja"] = suya
        hilos.append(limpio)
    limpia = {
        "version": VERSION, "maquina": de, "telar": str(datos.get("telar", ""))[:20],
        "publicado": str(datos.get("publicado", ""))[:40], "sesion": str(datos.get("sesion", ""))[:60],
        "web": datos["web"] if isinstance(datos.get("web"), str) and WEB.match(datos["web"]) else "", "hilos": hilos,
    }
    # por dónde entra la persona a su página, si no es por `web`; un telar de antes no lo manda
    if isinstance(datos.get("entrada"), str) and WEB.match(datos["entrada"]):
        limpia["entrada"] = datos["entrada"]
    # sus archivados (lo poco que viaja de cada uno); una foto de un telar de antes no los trae
    if isinstance(datos.get("archivados"), list):
        limpia["archivados"] = [_archivado_limpio(a) for a in datos["archivados"][:MAX_ARCHIVADOS]
                                if isinstance(a, dict) and isinstance(a.get("nombre"), str) and a["nombre"]]
    if datos.get("unidades") is True:
        limpia["unidades"] = True
    # a qué hilo se le mandó cada tarea desde allá (telar.trabajos)
    from telar import trabajos as mod_trabajos

    if mandadas := mod_trabajos.limpios(datos.get("trabajos")):
        limpia["trabajos"] = mandadas
    # lo que se mira allá (telar.dormir): solo pares de textos; una foto de un telar de antes no lo trae
    if isinstance(datos.get("mirando"), list):
        limpia["mirando"] = [{"maquina": m["maquina"][:64], "hilo": m["hilo"][:200]} for m in datos["mirando"][:500]
                             if isinstance(m, dict) and isinstance(m.get("maquina"), str) and isinstance(m.get("hilo"), str)]
    if isinstance(datos.get("vista"), str) and re.fullmatch(r"[a-z0-9-]{1,20}", datos["vista"]):
        limpia["vista"] = datos["vista"]
    # hasta dónde van sus colecciones (telar.cambios): solo los pares bien formados
    if isinstance(datos.get("cambios"), dict):
        from telar import cambios

        limpia["cambios"] = {c: [p[0], p[1]] for c, p in list(datos["cambios"].items())[:200]
                             if cambios.COLECCION.fullmatch(c) and c not in cambios.LOCALES and isinstance(p, list)
                             and len(p) == 2 and type(p[0]) is int and p[0] > 0 and isinstance(p[1], str)}
    # sus agentes residentes: solo los que se entienden (una clave de carpeta, un nombre y un mundo de texto); una foto
    # de un telar de antes no los trae
    if isinstance(datos.get("agentes"), list):
        from telar import agentes as mod_agentes

        limpia["agentes"] = [{"clave": a["clave"], "nombre": a["nombre"][:80], "mundo": a.get("mundo", "")[:64],
                              **({"fuera_de_su_mundo": a["fuera_de_su_mundo"]}
                                 if a.get("fuera_de_su_mundo") in mod_agentes.FUERAS else {})}
                             for a in datos["agentes"][:MAX_AGENTES]
                             if isinstance(a, dict) and isinstance(a.get("clave"), str) and CLAVE_AGENTE.match(a["clave"])
                             and isinstance(a.get("nombre"), str) and a["nombre"].strip()
                             and isinstance(a.get("mundo", ""), str)]
    # las marcas de sus agentes eliminados o traídos de vuelta (telar.agentes): solo las bien formadas
    if isinstance(datos.get("agentes_marcas"), dict):
        from telar import agentes as mod_agentes

        marcas = {k: v for k, m in list(datos["agentes_marcas"].items())[:mod_agentes.MAX_MARCAS]
                  if (v := mod_agentes.marca_valida(k, m))}
        if marcas:
            limpia["agentes_marcas"] = marcas
    return limpia


def _escribir(dest: Path, nombre: str, datos: dict) -> None:
    """`datos` en `dest/nombre`, privado: a un temporal que se renombra, así quien lea nunca ve medio archivo."""
    dest.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=dest, prefix=".espejo.")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False)
        os.chmod(tmp, 0o600)
        os.replace(tmp, dest / nombre)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _json(valor: bytes | str) -> object:
    texto = abrir(valor)
    if len(texto.encode()) > MAXIMO:
        raise ErrorDeEspejo(f"la foto pesa más de {MAXIMO // 1024} KB")
    try:
        return json.loads(texto)
    except ValueError as e:
        raise ErrorDeEspejo(f"la foto no es JSON: {e}") from e


def _instante(iso) -> float:
    try:
        return datetime.fromisoformat(str(iso)).timestamp()
    except (TypeError, ValueError):
        return 0.0


def guardar(config, de: str, crudo: bytes | str, *, formato: int = FORMATO_VIEJO) -> dict | None:
    """Recibe una foto de la máquina `de` (JSON, o JSON comprimido con gzip) y la guarda con la hora de llegada y
    cómo llegó (`formato`). None si no se guardó porque ya hay una mejor: una vieja (la clave de antes) de una máquina
    que ya manda la liviana y sigue en línea, o una más antigua que la guardada (las dos claves pueden llegar en
    cualquier orden).

    La hora es la de *este* reloj, no la que diga la foto: la edad se mide donde se lee, y un
    laptop con la hora corrida no puede hacerse pasar por vigente. Se escribe a un temporal y
    se renombra, así que quien lea nunca ve medio archivo."""
    limpia = validar(_json(crudo), de)
    if formato == FORMATO_VIEJO:
        try:
            guardada = json.loads((carpeta(config) / f"{de}.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            guardada = None
        if isinstance(guardada, dict) and guardada.get("formato") == FORMATO_LIVIANO:
            try:
                vigente = time.time() - float(guardada.get("recibido") or 0) < VIGENTE
            except (TypeError, ValueError):
                vigente = False
            # si dejó de mandar la liviana (volvió a un telar de antes), su vieja vale de nuevo cuando la liviana
            # se apaga; una vieja más antigua que la liviana guardada es la que quedó en el bus de antes
            if vigente or _instante(limpia.get("publicado")) < _instante(guardada.get("publicado")):
                return None
    limpia["recibido"] = time.time()
    limpia["formato"] = formato if formato in (FORMATO_VIEJO, FORMATO_LIVIANO) else FORMATO_VIEJO
    _guardar_y_numerar(config, carpeta(config), de, limpia)
    return limpia


#: lo que cambia en cada foto aunque nada haya cambiado en sus hilos: no cuenta como un cambio (los `cambios` de allá
#: llegan por su cuenta, cada colección con sus números)
_HORAS = ("recibido", "publicado", "cambios")


def _guardar_y_numerar(config, dest: Path, de: str, datos: dict) -> None:
    """Guarda lo que llegó de la máquina `de`, y lo numera en `espejos` si dice algo distinto de lo que había: la foto
    llega cada 30 s, casi siempre igual. Que esa máquina se fue o volvió lo numera telar.vigilancia."""
    from telar import cambios

    sin_horas = lambda d: {k: v for k, v in d.items() if k not in _HORAS}  # noqa: E731
    try:
        antes = json.loads((dest / f"{de}.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        antes = None
    _escribir(dest, f"{de}.json", datos)
    if not isinstance(antes, dict) or sin_horas(antes) != sin_horas(json.loads(json.dumps(datos))):
        cambios.anotar(config, "espejos", f"maquina:{de}", "foto", por="telar")


def guardar_archivados(config, de: str, crudo: bytes | str) -> list[dict]:
    """Los archivados de la máquina `de`, que llegan aparte de su foto (`archivados.<persona>.<maquina>`):
    `{"version": 1, "firma": …, "archivados": [...]}`, limpios como los de una foto."""
    if not NOMBRE.match(de or ""):
        raise ErrorDeEspejo(f"«{de}» no es un nombre de máquina válido (a-z, 0-9, - y _; hasta 32)")
    datos = _json(crudo)
    if not isinstance(datos, dict) or datos.get("version") != VERSION or not isinstance(datos.get("archivados"), list):
        raise ErrorDeEspejo(f"archivados de otra versión, o sin lista (esta entiende la {VERSION})")
    limpios = [_archivado_limpio(a) for a in datos["archivados"][:MAX_ARCHIVADOS]
               if isinstance(a, dict) and isinstance(a.get("nombre"), str) and a["nombre"]]
    _guardar_y_numerar(config, carpeta_archivados(config), de, {"recibido": time.time(), "archivados": limpios})
    return limpios


def _archivados_guardados(config, nombre: str) -> list[dict] | None:
    try:
        d = json.loads((carpeta_archivados(config) / f"{nombre}.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return d.get("archivados") if isinstance(d, dict) and isinstance(d.get("archivados"), list) else None


def leer_todos(config, ahora: float | None = None) -> list[dict]:
    """Las fotos guardadas, con su edad y si siguen vigentes. Un archivo roto se dice, no se esconde. Los archivados
    de una foto liviana salen de lo que llegó aparte (`guardar_archivados`); los de una vieja, de la foto misma."""
    ahora = time.time() if ahora is None else ahora
    salida = []
    for ruta in sorted(carpeta(config).glob("*.json")):
        nombre = ruta.stem
        try:
            datos = json.loads(ruta.read_text(encoding="utf-8"))
            recibido = float(datos["recibido"])
        except (OSError, ValueError, KeyError, TypeError) as e:
            salida.append({"nombre": nombre, "error": f"no se pudo leer: {e}", "en_linea": False, "edad": None, "hilos": []})
            continue
        edad = max(0.0, ahora - recibido)
        if "archivados" not in datos and datos.get("formato") == FORMATO_LIVIANO:
            archivados = _archivados_guardados(config, nombre)
            if archivados is not None:
                datos["archivados"] = archivados
        salida.append({
            "nombre": nombre, "en_linea": edad < VIGENTE, "edad": round(edad, 1),
            "recibido": recibido, "publicado": datos.get("publicado", ""), "telar": datos.get("telar", ""),
            "sesion": datos.get("sesion", ""), "web": datos.get("web", ""), "hilos": datos.get("hilos", []),
            # lo que se mira allá y cómo se llama en las sesiones con que mira (telar.dormir); sin ellas, no vienen
            **{k: datos[k] for k in ("mirando", "vista", "agentes", "archivados", "agentes_marcas", "formato", "unidades", "entrada")
               if k in datos},
        })
    return salida


def web_de(config, maquina: str) -> str:
    """La dirección de la página de otra máquina, de su foto vigente; "" si no sirve una o no está en línea."""
    f = next((x for x in leer_todos(config) if x["nombre"] == maquina), None)
    return f["web"] if f and f["en_linea"] and WEB.match(f.get("web") or "") else ""


def entrada_de(config, maquina: str) -> str:
    """La dirección por la que la persona entra a la página de otra máquina, para un enlace que se le da: su `entrada` o,
    si no la dice, su `web`. De su última foto, aunque no sea reciente; "" si no sirve una. No es para que una máquina le
    hable a otra: eso va a `web_de`."""
    f = next((x for x in leer_todos(config) if x["nombre"] == maquina), {})
    return next((d for d in (f.get("entrada"), f.get("web")) if d and WEB.match(d)), "")
