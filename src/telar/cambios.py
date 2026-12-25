"""Qué cambió, numerado: cada nodo numera lo que escribe, por colección.

    from telar import cambios
    cambios.anotar(config, "tareas", "tarea:T84", "completar")       # 812
    cambios.desde(config, "tareas", 810).cambios                     # los dos que siguen
    cambios.numeros(config)                                          # {"tareas": Marca(812, "9f2c41ab"), …}

Una **colección** es lo que se muestra junto y se relee junto (`tareas`, `hilos`, `proyectos`, `espejos`). Su registro
es un archivo, `<estado>/cambios/<colección>.jsonl`, con una línea por cambio:

    {"n": 812, "direccion": "tarea:T84", "que": "completar", "quien": "persona", "cuando": "…", "serie": "9f2c41ab"}

**El número** crece de a uno, sin huecos, dentro de cada colección y de cada nodo: se elige con un candado de la
colección tomado, así que dos procesos que escriben a la vez no reciben el mismo. Se anota **después** de escribir: quien
lea entre las dos cosas ve lo nuevo con el número viejo, y solo lo vuelve a pedir una vez de más.

**La serie** nace con el archivo. Si alguien borra `cambios/`, los números empiezan de nuevo en 1 y la serie es otra: un
812 de antes no se confunde con el 812 de ahora.

**`direccion` vacía** quiere decir que no se sabe qué cambió (un `telar cambio tareas` de un programa de afuera): hay que
releer la colección entera. Nada se adivina.

**Lo de otra máquina** se guarda aquí en una copia, `<colección>@<máquina>.jsonl`, con los números y la serie de origen
(`recibir`). La copia nunca tiene huecos: si falta algo, se le pide al origen y, si no se puede, la copia empieza de nuevo
en lo que llegó. Quien traiga un número anterior a eso relee todo.

El contrato (la API, los eventos, el bus, qué pasa al reiniciar) está en docs/contratos.md, «Los cambios».
"""

from __future__ import annotations

import contextlib
import contextvars
import json
import logging
import os
import re
import secrets
import sys
import threading
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

__all__ = ["Marca", "Lectura", "Recibido", "anotar", "anotar_varios", "anotador", "desde", "numeros", "ultimo", "ultimos",
           "recibir", "quien", "como", "firmar", "nombre_de", "tocadas", "para_enviar", "mensaje", "recibir_mensaje",
           "recibir_respuesta", "ErrorDeCambios", "COLECCION", "LOCALES"]

log = logging.getLogger("telar.cambios")

#: el nombre de una colección: el de los temas de `telar cambio`
COLECCION = re.compile(r"[a-z0-9-]{1,40}")
_MAQUINA = re.compile(r"[a-z0-9][a-z0-9_-]{0,31}")
_SERIE = re.compile(r"[a-z0-9-]{1,40}")
#: el registro se recorta al pasar de esto (bytes), y quedan las últimas QUEDAN líneas, con sus números
TOPE = 512 * 1024
QUEDAN = 1000
#: lo más que se entrega de una vez: con más, releer la colección entera sale más barato que seguirle los pasos
A_LA_VEZ = 500
#: lo más largo que se guarda de una dirección y de un «qué»
LARGO_DIRECCION, LARGO_QUE = 300, 80

#: Lo que no viaja a las otras máquinas: lo que solo le importa a la página de esta. `hilos`, porque lo de los hilos de
#: otra máquina se ve por su foto, y la foto que llega se numera aquí como `espejos` (con su casilla y su mudanza adentro);
#: `espejos`, porque es lo que llegó; `perfiles`, porque el `.telar/perfil.yaml` que se lee es el de esta máquina.
LOCALES = frozenset({"hilos", "espejos", "ventanas", "campos", "mensajes", "mudanzas", "perfiles"})

#: La serie de lo que avisó una máquina con un telar de antes, que no numera: se numera aquí, en su copia.
SIN_NUMERO = "sin-numero"


class ErrorDeCambios(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class Marca:
    """Hasta dónde va una colección: su último número y la serie en que se contó. (0, "") si nada cambió todavía."""

    n: int = 0
    serie: str = ""

    def __str__(self) -> str:
        return f"{self.n}:{self.serie}" if self.serie else str(self.n)


@dataclass(slots=True)
class Lectura:
    """Lo nuevo de una colección desde un número. `todo`: no se puede decir qué falta (y `motivo` dice por qué): quien lo
    pidió tiene que releer la colección entera, una vez, y seguir desde `hasta`."""

    coleccion: str
    maquina: str
    serie: str
    desde: int
    hasta: int
    todo: bool = False
    motivo: str = ""
    cambios: list[dict] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class Recibido:
    """Lo que hizo `recibir`: cuántos eran nuevos, y si falta algo antes de ellos (`falta_desde`, el último que se tiene)."""

    nuevos: int = 0
    falta_desde: int | None = None
    serie: str = ""
    #: los nuevos, en orden: lo que filtra un periódico que corre al cambiar (telar.al_cambiar)
    cambios: tuple = field(default=(), compare=False)


# ── quién ──

#: quién escribe lo que se escribe desde aquí, si lo dijo quien llama (`como`)
_QUIEN: contextvars.ContextVar[str] = contextvars.ContextVar("telar_cambios_quien", default="")
#: lo mismo, para el proceso que corre algo a nombre de otro (telar.alla.tarea_aqui)
VARIABLE = "TELAR_CAMBIO_QUIEN"


def quien() -> str:
    """Quién escribe: lo que dijo `como` (un periódico, `periodico:<nombre>`); el hilo cuyo agente corre este proceso (`hilo:<X>`); aquel por quien lo corre otra
    máquina; o la persona."""
    dicho = _QUIEN.get()
    if dicho:
        return dicho
    hilo = os.environ.get("TELAR_HILO", "").strip()
    return f"hilo:{hilo}" if hilo else (os.environ.get(VARIABLE, "").strip() or "persona")


def es_persona() -> bool:
    """Si lo que se hace aquí lo hace la persona, con certeza; lo que no se puede distinguir es de un agente
    (docs/contratos.md, «Quién cierra»). `quien` sirve para firmar, y ante la duda dice «persona»; esto, para exigir.

    Lo dicho manda: la página (`como("persona")`) o el pedido de otra máquina. Sin nada dicho, un hilo de telar o una sesión
    de Claude Code son un agente, y una orden suelta es de la persona solo si se escribió en una terminal: un script o un cron
    no la tienen."""
    if dicho := _QUIEN.get():
        return dicho == "persona"
    if os.environ.get("TELAR_HILO", "").strip() or os.environ.get("CLAUDECODE", "").strip():
        return False
    if dicho := os.environ.get(VARIABLE, "").strip():
        return dicho == "persona"
    try:
        return sys.stdin.isatty()
    except (AttributeError, ValueError):  # sin entrada, o cerrada
        return False


@contextlib.contextmanager
def como(nombre: str):
    """Lo que se escriba adentro lo escribe `nombre` («telar», «hilo:Faro»). Vacío: no cambia nada."""
    ficha = _QUIEN.set(nombre[:200]) if nombre else None
    try:
        yield
    finally:
        if ficha is not None:
            _QUIEN.reset(ficha)


def firmar(nombre: str) -> None:
    """Como `como`, para lo que queda de esta tarea (y lo que ella lance): el nodo escribe como «telar»."""
    _QUIEN.set(nombre)


# ── los archivos ──

def _estado(donde) -> Path:
    """La carpeta del estado, de la configuración o dada tal cual."""
    return Path(donde) if isinstance(donde, (str, os.PathLike)) else Path(donde.estado)


def carpeta(donde) -> Path:
    return _estado(donde) / "cambios"


def ruta(donde, coleccion: str, maquina: str = "") -> Path:
    if not COLECCION.fullmatch(coleccion or ""):
        raise ErrorDeCambios(f"«{coleccion}» no es una colección: letras, números y guiones")
    if maquina and not _MAQUINA.fullmatch(maquina):
        raise ErrorDeCambios(f"«{maquina}» no es un nombre de máquina")
    return carpeta(donde) / f"{coleccion}{f'@{maquina}' if maquina else ''}.jsonl"


@contextlib.contextmanager
def _candado(archivo: Path):
    """De a uno sobre el registro de una colección, entre hilos y entre procesos."""
    archivo.parent.mkdir(parents=True, exist_ok=True)
    try:
        import fcntl
    except ModuleNotFoundError:  # pragma: no cover - depende del sistema
        yield
        return
    with open(archivo.with_name(f".{archivo.name}.lock"), "a") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        yield


def _linea(crudo: bytes) -> dict | None:
    try:
        d = json.loads(crudo)
    except ValueError:
        return None
    if not isinstance(d, dict) or not isinstance(d.get("n"), int) or isinstance(d["n"], bool) or d["n"] < 1:
        return None
    return d if isinstance(d.get("serie"), str) and d["serie"] else None


#: la última marca de cada archivo, mientras no cambie: (fecha en ns, tamaño, inodo) → Marca
_marcas: dict[str, tuple[tuple[int, int, int], Marca]] = {}
_marcas_candado = threading.Lock()


def _ultima(archivo: Path) -> Marca:
    """La marca del final del archivo, sin leerlo entero."""
    try:
        with open(archivo, "rb") as f:
            st = os.fstat(f.fileno())
            firma = (st.st_mtime_ns, st.st_size, st.st_ino)
            with _marcas_candado:
                hay = _marcas.get(str(archivo))
            if hay and hay[0] == firma:
                return hay[1]
            largo, marca = 4096, Marca()
            while True:
                f.seek(max(0, st.st_size - largo))
                # la última línea entera que se entienda: una a medio escribir (un corte) no cuenta
                crudo = f.read(largo)
                for x in reversed(crudo[: crudo.rfind(b"\n") + 1].splitlines()):
                    if (d := _linea(x)) is not None:
                        marca = Marca(d["n"], d["serie"])
                        break
                if marca.n or largo >= st.st_size:
                    break
                largo *= 4
    except OSError:
        return Marca()
    with _marcas_candado:
        _marcas[str(archivo)] = (firma, marca)
    return marca


def _leer(archivo: Path) -> list[dict]:
    try:
        crudo = archivo.read_bytes()
    except OSError:
        return []
    return [d for x in crudo.splitlines() if (d := _linea(x)) is not None]


def _texto(cambios: list[dict]) -> bytes:
    return "".join(json.dumps(c, ensure_ascii=False) + "\n" for c in cambios).encode("utf-8")


def _reemplazar(archivo: Path, cambios: list[dict]) -> None:
    tmp = archivo.with_name(f".{archivo.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    try:
        tmp.write_bytes(_texto(cambios))
        os.replace(tmp, archivo)
    finally:
        tmp.unlink(missing_ok=True)


def _agregar(archivo: Path, cambios: list[dict]) -> None:
    """Al final, de una vez. Si lo de antes quedó a medio escribir (un corte), esa línea se quita primero. Con el candado."""
    with open(archivo, "ab+") as f:
        tamano = f.seek(0, os.SEEK_END)
        if tamano:
            f.seek(tamano - 1)
            if f.read(1) != b"\n":
                f.seek(0)
                f.truncate(f.read().rfind(b"\n") + 1)
        f.write(_texto(cambios))
        f.flush()
        tamano = f.tell()
    if tamano > TOPE:
        _reemplazar(archivo, _leer(archivo)[-QUEDAN:])


def _ahora() -> str:
    # con milisegundos: la vigilancia compara con esto cuándo se escribió un documento (telar.vigilancia)
    return datetime.now().astimezone().isoformat(timespec="milliseconds")


def _corto(texto, largo: int) -> str:
    return " ".join(str(texto or "").split())[:largo]


# ── escribir ──

def anotar(donde, coleccion: str, direccion: str = "", que: str = "", *, por: str = "") -> int:
    """Numera un cambio de `coleccion` que ya se escribió. `direccion`: qué cambió (`tarea:T84`), vacía si no se sabe;
    `que`: qué le pasó, en una palabra. Devuelve su número; 0 si no se pudo numerar.

    Que no se pueda numerar (el disco lleno, una carpeta sin permiso) no deshace lo escrito ni lo hace fallar: va al
    registro, y la página se entera cuando relea. Con una configuración sin carpeta de estado no hay dónde: 0."""
    return anotar_varios(donde, coleccion, [(direccion, que)], por=por)


def anotar_varios(donde, coleccion: str, pares, *, por: str = "") -> int:
    """Como `anotar`, varios de una vez ([(dirección, qué)]), seguidos. Devuelve el número del último."""
    pares = list(pares)
    if not isinstance(donde, (str, os.PathLike)) and not getattr(donde, "estado", None):
        return 0
    archivo = ruta(donde, coleccion)
    if not pares:
        return _ultima(archivo).n
    try:
        return _anotar(archivo, pares, por or quien())
    except OSError as e:
        log.warning("no pude numerar el cambio de %s (%s): %s", coleccion, pares[0][0], e)
        return 0


def _anotar(archivo: Path, pares: list, por: str, serie: str = "") -> int:
    with _candado(archivo):
        antes = _ultima(archivo)
        serie = antes.serie or serie or secrets.token_hex(4)
        cuando = _ahora()
        _agregar(archivo, [{"n": antes.n + i, "direccion": _corto(d, LARGO_DIRECCION), "que": _corto(q, LARGO_QUE),
                            "quien": por[:200], "cuando": cuando, "serie": serie} for i, (d, q) in enumerate(pares, 1)])
        return antes.n + len(pares)


def anotador(donde, coleccion: str, direccion_de):
    """Una función `(id, que)` que numera en `coleccion` con la dirección que da `direccion_de(id)`: lo que reciben los
    puntos por donde se escribe (`telar.tipos.carpeta`, `telar.vinetas.escribir`), que no saben de configuración."""
    return lambda id, que: anotar(donde, coleccion, direccion_de(id) if id else "", que)


def nombre_de(fn) -> str:
    """El «qué» de una acción que es una función: su nombre (`completar`), o «cambiar» si no tiene."""
    nombre = getattr(fn, "__name__", "")
    return nombre if nombre.isidentifier() else "cambiar"


def tocadas(antes, despues) -> list[str]:
    """Las claves que cambiaron entre dos valores de un archivo del estado: las de un dict, o los elementos de una lista."""
    if isinstance(antes, dict) and isinstance(despues, dict):
        return sorted((str(k) for k in {*antes, *despues} if antes.get(k) != despues.get(k) or (k in antes) != (k in despues)))
    if isinstance(antes, list) and isinstance(despues, list):
        a, b = ({x for x in lista if isinstance(x, str)} for lista in (antes, despues))
        return sorted(a ^ b)
    return []


# ── leer ──

def ultimo(donde, coleccion: str, maquina: str = "") -> Marca:
    return _ultima(ruta(donde, coleccion, maquina))


def ultimos(donde, coleccion: str, maquina: str = "", tope: int = 100) -> list[dict]:
    """Los últimos cambios que se guardan de una colección, en orden."""
    return _leer(ruta(donde, coleccion, maquina))[-tope:]


def numeros(donde, *, propios: bool = False) -> dict[str, Marca]:
    """Hasta dónde va cada colección que cambió alguna vez: `tareas`, y `tareas@servidor` lo que se sabe de otra máquina.
    `propios`: solo lo que escribió esta."""
    salida = {}
    try:
        with os.scandir(carpeta(donde)) as entradas:
            nombres = sorted(e.name for e in entradas if e.name.endswith(".jsonl") and not e.name.startswith("."))
    except OSError:
        return {}
    for nombre in nombres:
        clave = nombre[: -len(".jsonl")]
        coleccion, arroba, maquina = clave.partition("@")
        if not COLECCION.fullmatch(coleccion) or (arroba and (propios or not _MAQUINA.fullmatch(maquina))):
            continue
        marca = _ultima(carpeta(donde) / nombre)
        if marca.n:
            salida[clave] = marca
    return salida


def desde(donde, coleccion: str, n: int, *, serie: str = "", maquina: str = "", tope: int = A_LA_VEZ) -> Lectura:
    """Los cambios de `coleccion` posteriores al `n`, en orden. Con `serie`, la de ese número. Cuando no se puede decir
    qué falta, `todo` y el motivo, en palabras."""
    archivo = ruta(donde, coleccion, maquina)
    hay = _leer(archivo)
    hasta = Marca(hay[-1]["n"], hay[-1]["serie"]) if hay else Marca()
    r = Lectura(coleccion, maquina, hasta.serie, n, hasta.n)
    if serie and serie != hasta.serie:
        r.motivo = "los números empezaron de nuevo"
    elif n > hasta.n:
        r.motivo = f"el {n} no existe aquí: el último es el {hasta.n}"
    elif hay and n + 1 < hay[0]["n"]:
        r.motivo = f"lo anterior al {hay[0]['n']} ya no se guarda"
    elif hasta.n - n > tope:
        r.motivo = f"son {hasta.n - n} cambios"
    if r.motivo:
        r.todo = True
        return r
    r.cambios = [c for c in hay if c["n"] > n]
    return r


# ── entre máquinas ──

def _limpio(c) -> dict | None:
    """Un cambio que llegó de otra máquina, con la forma de aquí; None si no la tiene."""
    if not isinstance(c, dict) or not isinstance(c.get("n"), int) or isinstance(c["n"], bool) or c["n"] < 1:
        return None
    return {"n": c["n"], "direccion": _corto(c.get("direccion"), LARGO_DIRECCION), "que": _corto(c.get("que"), LARGO_QUE),
            "quien": _corto(c.get("quien"), 200), "cuando": _corto(c.get("cuando"), 40)}


def recibir(donde, maquina: str, coleccion: str, serie: str, cambios, *, hasta: int = 0, completa: bool = False) -> Recibido:
    """Guarda en la copia de aquí lo que otra máquina numeró. Lo que ya se tenía se ignora, así que puede llegar dos
    veces. Si entre lo último que se tiene y lo que llega falta algo, no se guarda nada y se dice desde dónde
    (`falta_desde`): se le pide al origen. `completa`: esto es todo lo que el origen puede dar, y la copia empieza de nuevo
    ahí si no calza con la de antes."""
    if not _SERIE.fullmatch(serie or ""):
        raise ErrorDeCambios(f"la serie «{serie}» no se entiende")
    limpios = [x for c in (cambios if isinstance(cambios, list) else []) if (x := _limpio(c))]
    limpios = [{**c, "serie": serie} for c in sorted(limpios, key=lambda c: c["n"])]
    # solo lo del final que va seguido: con un hueco adentro, lo de antes del hueco no sirve
    for i in range(len(limpios) - 1, 0, -1):
        if limpios[i]["n"] != limpios[i - 1]["n"] + 1:
            limpios = limpios[i:]
            break
    archivo = ruta(donde, coleccion, maquina)
    with _candado(archivo):
        antes = _ultima(archivo)
        mismo = antes.serie == serie
        tengo = antes.n if mismo else 0
        nuevos = [c for c in limpios if c["n"] > tengo]
        if nuevos and nuevos[0]["n"] == tengo + 1:
            if mismo:
                _agregar(archivo, nuevos)
            else:
                _reemplazar(archivo, nuevos[-QUEDAN:])
            return Recibido(len(nuevos), None if nuevos[-1]["n"] >= hasta else nuevos[-1]["n"], serie,
                            tuple(nuevos))
        if nuevos and completa:
            _reemplazar(archivo, nuevos[-QUEDAN:])
            return Recibido(len(nuevos), None, serie, tuple(nuevos))
        return Recibido(0, tengo if nuevos or hasta > tengo else None, serie)


def recibir_sin_numero(donde, maquina: str, coleccion: str, direccion: str = "", que: str = "") -> int:
    """Un aviso de una máquina con un telar de antes, que no numera: se numera aquí, en su copia."""
    archivo = ruta(donde, coleccion, maquina)
    if _ultima(archivo).serie not in ("", SIN_NUMERO):
        # esa máquina ya numeraba: el aviso suelto no trae con qué seguir su cuenta. La copia empieza de nuevo
        with _candado(archivo):
            archivo.unlink(missing_ok=True)
    return _anotar(archivo, [(direccion, que)], "", SIN_NUMERO)


def mensaje(donde, yo: str, coleccion: str, n: int, *, tope: int = 100) -> dict | None:
    """Lo que se le avisa a las otras máquinas de lo escrito aquí después del `n`: los números de origen y lo que cambió (lo
    último, si es mucho: quien lo oiga pide lo demás). None si no hay nada que avisar."""
    hay = _leer(ruta(donde, coleccion))
    if not hay or hay[-1]["n"] <= n:
        return None
    nuevos = [{k: v for k, v in c.items() if k != "serie"} for c in hay if c["n"] > n][-tope:]
    return {"de": yo, "serie": hay[-1]["serie"], "hasta": hay[-1]["n"], "cambios": nuevos}


def para_enviar(donde, coleccion: str, n: int, serie: str = "") -> dict:
    """Lo que el nodo contesta a otra máquina que pide lo que le falta (`cambios`, por el bus). `completa`: no se puede
    dar desde ahí, y va lo último que hay."""
    if coleccion in LOCALES:
        return {"ok": False, "error": f"«{coleccion}» no viaja entre máquinas"}
    r = desde(donde, coleccion, n, serie=serie)
    lista = ultimos(donde, coleccion) if r.todo else r.cambios
    return {"ok": True, "coleccion": coleccion, "serie": r.serie, "hasta": r.hasta, "completa": r.todo, "cambios": lista}


def recibir_mensaje(donde, coleccion: str, m: dict) -> Recibido:
    """Lo que llegó por el bus (`cambio.<persona>.<colección>`), a la copia de aquí. Sin `serie` es de un telar de antes."""
    maquina = str(m.get("de") or "")
    if not m.get("serie"):
        recibir_sin_numero(donde, maquina or "otra", coleccion)
        return Recibido(1, None, SIN_NUMERO, ({"direccion": "", "que": "", "quien": ""},))
    hasta = m.get("hasta")
    return recibir(donde, maquina, coleccion, str(m["serie"]), m.get("cambios"), hasta=hasta if isinstance(hasta, int) else 0)


def escritos(donde, antes: dict[str, Marca]) -> dict[str, dict]:
    """Lo que esta máquina numeró desde `antes` (`numeros(…, propios=True)`), por colección: lo que acompaña la respuesta a
    un pedido de otra máquina, para que quien lo pidió ya lo sepa al recibirla."""
    salida = {}
    for clave, marca in numeros(donde, propios=True).items():
        if clave in LOCALES:
            continue
        previo = antes.get(clave, Marca())
        if marca != previo and (m := mensaje(donde, "", clave, previo.n if previo.serie == marca.serie else 0)):
            salida[clave] = m
    return salida


def recibir_respuesta(donde, maquina: str, escrito) -> None:
    """Lo que acompañó la respuesta de otra máquina (`escritos`), a las copias de aquí, sin pedir nada más: si faltaba algo
    de antes, la copia empieza de nuevo en esto (quien pidió ya puede contar con lo que hizo)."""
    for coleccion, m in (escrito.items() if isinstance(escrito, dict) else ()):
        try:
            hasta = m.get("hasta")
            recibir(donde, maquina, coleccion, str(m.get("serie") or ""), m.get("cambios"),
                    hasta=hasta if isinstance(hasta, int) else 0, completa=True)
        except (ErrorDeCambios, OSError, TypeError, AttributeError) as e:
            log.warning("lo que escribió %s en %s no se pudo anotar: %s", maquina, coleccion, e)
