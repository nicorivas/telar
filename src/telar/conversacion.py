"""La conversación de un hilo: el único lector de sus mensajes, y su entrega por páginas a la web.

`telar agente conversacion` ya sabe leer la conversación entera; una conversación larga pesa
decenas de MB y 400 mensajes, y un teléfono no necesita todo. Aquí se sirve por trozos:

    los últimos N            (al abrir)
    los N anteriores a K     (`antes`: «cargar anteriores»)
    los que llegaron desde K (`despues`: seguir la conversación en vivo)

Los mensajes están numerados por su posición y una conversación solo crece, así que un índice
sigue siendo válido mientras el archivo no se reescriba. Se guarda lo leído mientras el archivo no
cambie (fecha y tamaño); si cambia, se relee entero: 0,2 s para 16 MB.

Solo se leen conversaciones **de un hilo que telar conoce**: quien llama dice el hilo, y de ahí sale
la lista de conversaciones permitidas. Un id suelto no abre ningún archivo.

Este módulo es el **único** que lee los mensajes de una conversación: la web (`pagina`), `telar hilo leer`
y el verbo `leer` de la puerta (`telar.historia`, que arma los turnos) pasan por `mensajes_del_hilo`, así que
comparten la regla de cuál conversación es la del hilo (la primera de las suyas que tenga archivo), la
validación de ids y el caché. Lo que cambia entre ellos es solo cuánto entregan: la web, todo por páginas y
hasta 20 000 caracteres por mensaje; la puerta, los últimos turnos con topes más chicos, porque viaja por ssh.

También es el que lee **lo que carga el contexto** de esa conversación (`carga`: qué archivos generales, qué leyó, qué
le llegó de otros hilos, cada cosa con su tamaño; telar.agente.carga). Ahí el archivo se lee de a poco: una
conversación solo crece, así que se guarda hasta dónde se leyó y, cuando crece, se sigue desde ahí. Lo de cada agente
(qué registro dice qué) lo sabe su adaptador (`agente.carga()`).
"""

from __future__ import annotations

import re
import threading
from pathlib import Path

#: cuánto de un mensaje viaja; más que eso se recorta y se dice
MAX_TEXTO = 20000
#: el tamaño de una página y lo máximo que se entrega de una vez
POR_PAGINA = 60
MAXIMO = 500

ID = re.compile(r"^[A-Za-z0-9-]{8,64}$")
_cache: dict[str, tuple[int, int, list[dict]]] = {}
_candado = threading.Lock()

#: lo que carga el contexto: por archivo, (fecha, tamaño, hasta dónde se leyó, el lector con lo leído)
_cache_carga: dict[str, tuple[int, int, int, object]] = {}
_candado_carga = threading.Lock()
#: de a cuánto se lee un archivo largo (una conversación de 180 MB no se trae entera a la memoria)
TROZO = 8 * 1024 * 1024


class ErrorDeConversacion(LookupError):
    """La conversación pedida no existe, no es de ese hilo o no está en disco."""


def _agente(config):
    from telar.agente import ErrorDeAgente
    from telar.ordenes.agente import _construir

    try:
        return _construir(config.agente.nombre, config)
    except ErrorDeAgente as e:
        raise ErrorDeConversacion(str(e)) from e


def leer(config, sid: str) -> tuple[list[dict], int]:
    """Los mensajes de esa conversación y la fecha de su archivo (ns). Si su agente ya la borró, los de la copia que telar
    guardó al archivar su hilo (telar.copias), sin devolverla a su lugar. Levanta `ErrorDeConversacion`."""
    from telar import copias

    if not ID.match(sid or ""):
        raise ErrorDeConversacion("ese no es un id de conversación")
    agente = _agente(config)
    archivo: Path | None = agente.archivo_de(sid)
    if archivo is None and copias.hay(config, sid):
        return _de_la_copia(config, agente, sid)
    if archivo is None:
        raise ErrorDeConversacion("esa conversación no está en disco en esta máquina")
    try:
        st = archivo.stat()
    except OSError as e:
        raise ErrorDeConversacion(f"no se pudo leer: {e}") from e
    clave = str(archivo)
    with _candado:
        previo = _cache.get(clave)
        if previo and previo[0] == st.st_mtime_ns and previo[1] == st.st_size:
            return previo[2], st.st_mtime_ns
    mensajes = agente.mensajes(sid)
    if mensajes is None:
        raise ErrorDeConversacion("no se pudo leer esa conversación")
    with _candado:
        _cache[clave] = (st.st_mtime_ns, st.st_size, mensajes)
        if len(_cache) > 8:  # unas pocas abiertas a la vez; las viejas se olvidan
            _cache.pop(next(iter(_cache)))
    return mensajes, st.st_mtime_ns


def _de_la_copia(config, agente, sid: str) -> tuple[list[dict], int]:
    from telar import copias

    copia = copias.ruta(config, sid)
    try:
        st = copia.stat()
        with _candado:
            previo = _cache.get(str(copia))
            if previo and previo[0] == st.st_mtime_ns and previo[1] == st.st_size:
                return previo[2], st.st_mtime_ns
        with copias.abierta(config, sid) as archivo:
            mensajes = agente.mensajes_de(archivo)
    except copias.DANADA as e:
        raise ErrorDeConversacion(f"no se pudo leer la copia de esa conversación: {e}") from e
    if mensajes is None:
        raise ErrorDeConversacion("no se pudo leer la copia de esa conversación")
    with _candado:
        _cache[str(copia)] = (st.st_mtime_ns, st.st_size, mensajes)
        if len(_cache) > 8:
            _cache.pop(next(iter(_cache)))
    return mensajes, st.st_mtime_ns


def mensajes_del_hilo(config, sesiones: list[str], sesion: str = "") -> tuple[str, list[dict], int]:
    """La conversación de un hilo: `(id, mensajes, fecha del archivo)`.

    Con `sesion`, esa (tiene que ser del hilo). Sin ella, la primera de las `sesiones` del hilo que tenga
    archivo en esta máquina, o copia (telar.copias): las anteriores pueden haber vivido en otra. Levanta
    `ErrorDeConversacion`."""
    if not sesiones:
        raise ErrorDeConversacion("este hilo no tiene conversaciones anotadas")
    if sesion:
        if sesion not in sesiones:
            raise ErrorDeConversacion("esa conversación no es de este hilo")
        mensajes, mtime = leer(config, sesion)
        return sesion, mensajes, mtime
    ultimo: ErrorDeConversacion | None = None
    for sid in sesiones:
        try:
            mensajes, mtime = leer(config, sid)
        except ErrorDeConversacion as e:
            ultimo = e
            continue
        return sid, mensajes, mtime
    raise ultimo or ErrorDeConversacion("este hilo no tiene conversaciones en esta máquina")


def _elegir(config, sesiones: list[str], sesion: str = ""):
    """(id, archivo, agente) de la conversación del hilo, como `mensajes_del_hilo` pero sin leerla: la pedida, o la
    primera de sus `sesiones` que tenga archivo en esta máquina. Levanta `ErrorDeConversacion`."""
    if not sesiones:
        raise ErrorDeConversacion("este hilo no tiene conversaciones anotadas")
    if sesion and sesion not in sesiones:
        raise ErrorDeConversacion("esa conversación no es de este hilo")
    agente = _agente(config)
    for sid in [sesion] if sesion else sesiones:
        if not ID.match(sid or ""):
            continue
        archivo = agente.archivo_de(sid)
        if archivo is not None:
            return sid, archivo, agente
    raise ErrorDeConversacion("esa conversación no está en disco en esta máquina" if sesion
                              else "este hilo no tiene conversaciones en esta máquina")


def carga(config, sesiones: list[str], sesion: str = "") -> tuple[str, dict]:
    """Lo que carga el contexto de la conversación de un hilo: `(id, resumen)` (telar.agente.carga, el JSON de
    `telar hilo contexto`). Barato de repetir: si el archivo no cambió, lo de antes; si creció, solo lo nuevo.
    Levanta `ErrorDeConversacion` (también si el agente no sabe leer lo que carga)."""
    import json

    sid, archivo, agente = _elegir(config, sesiones, sesion)
    try:
        st = archivo.stat()
    except OSError as e:
        raise ErrorDeConversacion(f"no se pudo leer: {e}") from e
    clave = str(archivo)
    with _candado_carga:
        previo = _cache_carga.get(clave)
        if previo and previo[0] == st.st_mtime_ns and previo[1] == st.st_size:
            return sid, previo[3].resumen()
        if previo and previo[2] <= st.st_size:
            lector, desde = previo[3], previo[2]
        else:
            lector, desde = agente.carga(), 0
            if lector is None:
                raise ErrorDeConversacion(f"{getattr(agente, 'nombre', 'este agente')} no dice qué carga en su contexto")
        hasta = desde
        try:
            with open(archivo, "rb") as f:
                f.seek(desde)
                resto = b""
                while True:
                    trozo = f.read(TROZO)
                    if not trozo:
                        break
                    datos = resto + trozo
                    corte = datos.rfind(b"\n") + 1  # la última línea puede estar a medio escribir: espera
                    resto = datos[corte:]
                    # el byte donde empieza cada línea: es su pieza (`pieza`, más abajo)
                    inicio = hasta
                    hasta += corte
                    for linea in datos[:corte].split(b"\n"):
                        empieza, inicio = inicio, inicio + len(linea) + 1
                        if not linea or lector.saltar(linea):
                            continue
                        try:
                            d = json.loads(linea)
                        except ValueError:
                            continue
                        lector.posicion = empieza
                        lector.registro(d)
        except OSError as e:
            raise ErrorDeConversacion(f"no se pudo leer: {e}") from e
        _cache_carga[clave] = (st.st_mtime_ns, st.st_size, hasta, lector)
        if len(_cache_carga) > 8:
            _cache_carga.pop(next(iter(_cache_carga)))
        return sid, lector.resumen()


#: cuánto texto de las piezas viaja en un pedido (caracteres): más que eso se pide de a trozos (`desde`)
TOPE_PIEZA = 20000
#: cuántas piezas en un pedido, y lo más largo que puede ser la línea de una (una conversación guarda imágenes enteras)
MAX_PIEZAS = 8
MAX_LINEA = 64 * 1024 * 1024


def pieza(config, sesiones: list[str], sesion: str, piezas: list[str], *, desde: int = 0,
          tope: int = TOPE_PIEZA) -> dict:
    """El texto de lo que el modelo vio de una cosa del contexto (telar.agente.carga: sus `piezas`), leído de la
    conversación `sesion` del hilo: `{texto, caracteres, desde, falta, partes}`. Si son varias (las veces que entró),
    una detrás de otra con una línea que dice cuál es; las iguales a la anterior, una vez, con cuántas fueron. De a
    `tope` caracteres: `falta` es lo que queda después de este trozo (se pide con `desde`). Levanta
    `ErrorDeConversacion` si la conversación no es del hilo o una pieza no está."""
    import json
    from datetime import datetime

    piezas = [p for p in piezas if p][:MAX_PIEZAS]
    if not piezas:
        raise ErrorDeConversacion("¿qué pieza? las `piezas` de una cosa del resumen")
    sid, archivo, agente = _elegir(config, sesiones, sesion)
    lector = agente.carga()
    texto_de = getattr(lector, "texto_de", None)
    if texto_de is None:
        raise ErrorDeConversacion(f"{getattr(agente, 'nombre', 'este agente')} no sabe sacar el texto de lo que carga")
    textos: list[tuple[str, str]] = []
    try:
        with open(archivo, "rb") as f:
            tamano = f.seek(0, 2)
            for p in piezas:
                byte, _, parte = p.partition(".")
                if not byte.isdigit() or int(byte) >= tamano:
                    raise ErrorDeConversacion(f"esa pieza no está en la conversación: {p}")
                n = int(byte)
                if n:
                    f.seek(n - 1)
                    if f.read(1) != b"\n":  # una pieza empieza siempre donde empieza una línea
                        raise ErrorDeConversacion(f"esa pieza no está en la conversación: {p}")
                f.seek(n)
                linea = f.readline(MAX_LINEA)
                try:
                    d = json.loads(linea)
                except ValueError as e:
                    raise ErrorDeConversacion(f"esa pieza no está en la conversación: {p}") from e
                t = texto_de(d, parte)
                if t is None:
                    raise ErrorDeConversacion(f"esa pieza no está en la conversación: {p}")
                hora = ""
                try:
                    hora = datetime.fromisoformat(str(d.get("timestamp", "")).replace("Z", "+00:00")).astimezone().strftime("%H:%M")
                except ValueError:
                    pass
                textos.append((hora, t))
    except OSError as e:
        raise ErrorDeConversacion(f"no se pudo leer: {e}") from e
    # las iguales seguidas, una vez (lo que un hook repite en cada mensaje)
    juntos: list[tuple[str, str, int]] = []
    for hora, t in textos:
        if juntos and juntos[-1][1] == t:
            juntos[-1] = (juntos[-1][0], t, juntos[-1][2] + 1)
        else:
            juntos.append((hora, t, 1))
    if len(juntos) == 1 and len(textos) == 1:
        entero = juntos[0][1]
    else:
        trozos = []
        for i, (hora, t, veces) in enumerate(juntos, 1):
            cabeza = " · ".join(x for x in (f"{i} de {len(juntos)}" if len(juntos) > 1 else "",
                                            hora, f"igual las {veces} veces" if veces > 1 else "") if x)
            trozos.append(f"─── {cabeza} ───\n{t}")
        entero = "\n\n".join(trozos)
    desde = max(0, min(int(desde), len(entero)))
    tope = max(1, int(tope))
    trozo = entero[desde:desde + tope]
    return {"conversacion": sid, "texto": trozo, "caracteres": len(entero), "desde": desde,
            "falta": len(entero) - desde - len(trozo), "partes": len(textos)}


def con_ids(mensajes: list[dict]) -> list[dict]:
    """Los mensajes, cada uno con su `id`: el que trae (el uuid de su registro en Claude Code) o, si no trae (la
    conversación del mod, que no lo guarda), uno sacado de quién lo dijo y su texto (`t-<hash>`). Dos iguales no
    comparten id: el segundo lleva `-2`, y así. Lo leído no se toca: los que cambian van copiados. Con él la página nombra
    una respuesta y la persona la comenta (telar.respuestas)."""
    import hashlib

    vistos: dict[str, int] = {}
    salida = []
    for m in mensajes:
        base = str(m.get("id") or "")
        if not base:
            plano = " ".join(str(m.get("texto") or "").split())[:400]
            base = "t-" + hashlib.sha1(f"{m.get('quien', '')}\0{plano}".encode()).hexdigest()[:12]
        vistos[base] = vistos.get(base, 0) + 1
        uid = base if vistos[base] == 1 else f"{base}-{vistos[base]}"
        salida.append(m if m.get("id") == uid else {**m, "id": uid})
    return salida


def aplanar(historia: dict) -> list[dict]:
    """Lo que devuelve el verbo `leer` de la puerta (`telar.historia.leer`) como lista de mensajes, la misma
    forma de la web. Si no había conversación sino el panel, un solo mensaje «panel» con su texto."""
    if historia.get("fuente") == "panel":
        return [{"quien": "panel", "hora": "", "texto": str(historia.get("texto", ""))}]
    return [m for turno in historia.get("turnos", []) for m in turno if isinstance(m, dict)]


def _recortado(m: dict) -> dict:
    texto = m.get("texto", "")
    if len(texto) <= MAX_TEXTO:
        return {"quien": m.get("quien", ""), "hora": m.get("hora", ""), "texto": texto}
    return {"quien": m.get("quien", ""), "hora": m.get("hora", ""), "texto": texto[:MAX_TEXTO],
            "recortado": len(texto) - MAX_TEXTO}


def recortado(m: dict) -> dict:
    """Un mensaje como viaja a la web: con su texto recortado a `MAX_TEXTO` y diciendo cuánto faltó."""
    return _recortado(m)


def pagina(config, sesiones: list[str], *, sesion: str = "", antes: int | None = None,
           despues: int | None = None, n: int = POR_PAGINA) -> dict:
    """Un trozo de la conversación de un hilo. `sesiones` son las de ese hilo (`hilos --json`): la pedida
    tiene que ser una de ellas; sin pedir ninguna, la primera que tenga archivo (ver `mensajes_del_hilo`)."""
    sid, mensajes, mtime = mensajes_del_hilo(config, sesiones, sesion)
    total = len(mensajes)
    n = max(1, min(int(n), MAXIMO))
    if despues is not None:
        ini = min(max(int(despues), 0), total)
        fin = min(total, ini + MAXIMO)
    elif antes is not None:
        fin = min(max(int(antes), 0), total)
        ini = max(0, fin - n)
    else:
        fin = total
        ini = max(0, total - n)
    return {"sesion": sid, "sesiones": list(sesiones), "total": total, "desde": ini, "hasta": fin,
            "mensajes": [_recortado(m) for m in mensajes[ini:fin]], "modificada": mtime}
