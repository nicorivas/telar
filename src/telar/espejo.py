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
"""

from __future__ import annotations

import json
import os
import re
import socket
import tempfile
import time
from datetime import datetime
from pathlib import Path

VERSION = 1
#: cuánto vive una foto como «en línea» (segundos). El laptop publica cada ~30 s.
VIGENTE = 120.0
#: lo más que se acepta de una foto: un telar con cientos de hilos pesa decenas de KB.
MAXIMO = 2 * 1024 * 1024
NOMBRE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,31}$")

#: qué campos de cada hilo viajan (el resto —ruta absoluta, sesiones, conversaciones— se queda allá)
CAMPOS = ("nombre", "atencion", "vivo", "activo", "prioridad", "tiempo", "visto", "relativa", "arquetipo", "remoto",
          "publico", "etiquetas", "padre", "sin_ver", "atencion_desde", "agente", "dormido", "conv_bytes", "conv_crecio",
          "borradores")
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


def foto(tel, *, maquina: str, version_telar: str = "", web: str = "", mirando: list[dict] | None = None,
         vista: str = "", agentes: list[dict] | None = None, marcas: dict | None = None) -> dict:
    """La foto de los hilos de este telar, lista para viajar. Los archivados, aparte (`archivados`), con poco: los suyos,
    no los que aquí se archivaron siendo de otra máquina (`dueno`) ni las ventanas que miran a otra. `web`: la dirección de su
    página, si la sirve (las otras máquinas le reenvían por ahí las terminales de sus hilos). `mirando`: lo que se mira
    aquí, [{maquina, hilo}] (telar.dormir: la máquina de cada uno no lo duerme); None, que no se sabe (no va). `vista`:
    cómo se llama esta máquina en las sesiones con que mira las ventanas de otra (`ver-<n>-<vista>`). `agentes`: sus
    agentes residentes (`agentes_de`); None, no van. `marcas`: las marcas de sus agentes eliminados y traídos de vuelta
    (telar.agentes.marcas_propias), que las otras máquinas respetan mientras su copia del repositorio no trae el
    movimiento; None o vacías, no van."""
    from telar.ordenes import _comun

    hilos, archivados = [], []
    for h in tel.hilos:
        if h.archivado:
            crudo = _comun.json_hilo(h, tel, con_ficha=False)
            if not crudo.get("remoto") and not crudo.get("dueno"):
                archivados.append({k: crudo[k] for k in CAMPOS_ARCHIVADO if crudo.get(k) or k == "nombre"})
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
        hilos.append(hilo)
    salida = {
        "version": VERSION, "maquina": maquina, "telar": version_telar,
        "publicado": datetime.now().astimezone().isoformat(timespec="seconds"),
        "sesion": getattr(tel, "sesion", ""), "web": web, "hilos": hilos,
        "archivados": sorted(archivados, key=lambda a: str(a.get("actividad") or a.get("visto") or ""), reverse=True)[:MAX_ARCHIVADOS],
    }
    if mirando is not None:
        salida["mirando"] = [{"maquina": str(m["maquina"]), "hilo": str(m["hilo"])} for m in mirando]
    if vista:
        salida["vista"] = vista
    if agentes is not None:
        salida["agentes"] = agentes
    if marcas:
        salida["agentes_marcas"] = marcas
    return salida


def _archivado_limpio(a: dict) -> dict:
    """Un archivado de una foto, con solo lo que se sabe leer: textos, etiquetas de texto y una prioridad entera."""
    limpio: dict = {"nombre": a["nombre"][:200]}
    for k in ("relativa", "padre", "agente", "visto", "actividad"):
        if isinstance(a.get(k), str):
            limpio[k] = a[k][:400]
    if isinstance(a.get("etiquetas"), list):
        limpio["etiquetas"] = [x for x in a["etiquetas"] if isinstance(x, str)][:20]
    if isinstance(a.get("prioridad"), int) and not isinstance(a.get("prioridad"), bool):
        limpio["prioridad"] = a["prioridad"]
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
    hilos = []
    for h in crudos:
        if not isinstance(h, dict) or not isinstance(h.get("nombre"), str) or not h["nombre"]:
            raise ErrorDeEspejo("un hilo de la foto no tiene nombre")
        limpio = {k: h.get(k) for k in (*CAMPOS, "resumen") if k in h}
        for k in ("nombre", "atencion", "relativa", "arquetipo", "remoto", "resumen", "visto", "padre", "atencion_desde",
                  "agente", "conv_crecio"):
            if limpio.get(k) is not None and not isinstance(limpio[k], str):
                raise ErrorDeEspejo(f"el campo «{k}» de «{h['nombre']}» no es texto")
        for k in ("sin_ver", "dormido"):
            if k in limpio and not isinstance(limpio[k], bool):
                del limpio[k]
        sueno = h.get("sueno")
        if limpio.get("dormido") and isinstance(sueno, dict):
            limpio["sueno"] = {k: sueno[k][:200] if isinstance(sueno.get(k), str) else "" for k in SUENO}
        if "borradores" in limpio and (isinstance(limpio["borradores"], bool) or not isinstance(limpio["borradores"], int)
                                       or not 0 <= limpio["borradores"] <= 1000):
            del limpio["borradores"]
        if "conv_bytes" in limpio and (isinstance(limpio["conv_bytes"], bool) or not isinstance(limpio["conv_bytes"], int)
                                       or limpio["conv_bytes"] < 0):
            limpio["conv_bytes"] = None
        if "etiquetas" in limpio:
            e = limpio["etiquetas"]
            limpio["etiquetas"] = [x for x in e if isinstance(x, str)][:20] if isinstance(e, list) else []
        hilos.append(limpio)
    limpia = {
        "version": VERSION, "maquina": de, "telar": str(datos.get("telar", ""))[:20],
        "publicado": str(datos.get("publicado", ""))[:40], "sesion": str(datos.get("sesion", ""))[:60],
        "web": datos["web"] if isinstance(datos.get("web"), str) and WEB.match(datos["web"]) else "", "hilos": hilos,
    }
    # sus archivados (lo poco que viaja de cada uno); una foto de un telar de antes no los trae
    if isinstance(datos.get("archivados"), list):
        limpia["archivados"] = [_archivado_limpio(a) for a in datos["archivados"][:MAX_ARCHIVADOS]
                                if isinstance(a, dict) and isinstance(a.get("nombre"), str) and a["nombre"]]
    # lo que se mira allá (telar.dormir): solo pares de textos; una foto de un telar de antes no lo trae
    if isinstance(datos.get("mirando"), list):
        limpia["mirando"] = [{"maquina": m["maquina"][:64], "hilo": m["hilo"][:200]} for m in datos["mirando"][:500]
                             if isinstance(m, dict) and isinstance(m.get("maquina"), str) and isinstance(m.get("hilo"), str)]
    if isinstance(datos.get("vista"), str) and re.fullmatch(r"[a-z0-9-]{1,20}", datos["vista"]):
        limpia["vista"] = datos["vista"]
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


def guardar(config, de: str, crudo: str) -> dict:
    """Recibe una foto (JSON) de la máquina `de` y la guarda con la hora de llegada.

    La hora es la de *este* reloj, no la que diga la foto: la edad se mide donde se lee, y un
    laptop con la hora corrida no puede hacerse pasar por vigente. Se escribe a un temporal y
    se renombra, así que quien lea nunca ve medio archivo."""
    if len(crudo.encode()) > MAXIMO:
        raise ErrorDeEspejo(f"la foto pesa más de {MAXIMO // 1024} KB")
    try:
        datos = json.loads(crudo)
    except ValueError as e:
        raise ErrorDeEspejo(f"la foto no es JSON: {e}") from e
    limpia = validar(datos, de)
    limpia["recibido"] = time.time()
    dest = carpeta(config)
    dest.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=dest, prefix=".espejo.")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(limpia, f, ensure_ascii=False)
        os.chmod(tmp, 0o600)
        os.replace(tmp, dest / f"{de}.json")
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise
    return limpia


def leer_todos(config, ahora: float | None = None) -> list[dict]:
    """Las fotos guardadas, con su edad y si siguen vigentes. Un archivo roto se dice, no se esconde."""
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
        salida.append({
            "nombre": nombre, "en_linea": edad < VIGENTE, "edad": round(edad, 1),
            "recibido": recibido, "publicado": datos.get("publicado", ""), "telar": datos.get("telar", ""),
            "sesion": datos.get("sesion", ""), "web": datos.get("web", ""), "hilos": datos.get("hilos", []),
            # lo que se mira allá y cómo se llama en las sesiones con que mira (telar.dormir); sin ellas, no vienen
            **{k: datos[k] for k in ("mirando", "vista", "agentes", "archivados", "agentes_marcas") if k in datos},
        })
    return salida


def web_de(config, maquina: str) -> str:
    """La dirección de la página de otra máquina, de su foto vigente; "" si no sirve una o no está en línea."""
    f = next((x for x in leer_todos(config) if x["nombre"] == maquina), None)
    return f["web"] if f and f["en_linea"] and WEB.match(f.get("web") or "") else ""
