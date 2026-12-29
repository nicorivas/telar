"""Los periódicos que corren al cambiar algo: cuáles salen por un cambio, con qué filtro y con qué freno.

Un proceso de `telar periodicos` con `al = "cambio:<colección>"` (telar.periodicos) corre cuando algo de esa colección
cambia, aquí o en otra máquina. Lo corre el nodo de la máquina de los periódicos, que se entera de cada cambio numerado
(telar.reparto) y le pregunta a un `Despacho` cuáles salen. Tres cosas lo contienen:

**El filtro** (`pasa`). `que`, `direccion` y `quien` son los campos del cambio (telar.cambios), y cada uno es una lista
de patrones: basta con que calce uno, y uno con `!` deja fuera lo que calza.

    que = "completar"                  # una tarea que se completa
    direccion = ["tarea:*", "!tarea:c-*"]   # las de archivo, no las casillas
    quien = "!hilo:Faro"               # lo haga quien lo haga, menos Faro

Un cambio que no dice algo (un `telar cambio tareas` a secas no dice a qué) no pasa el filtro que lo pide: nada se
adivina.

**Lo suyo no lo dispara** (`Suyo`). Lo que escribe un periódico lleva su firma (`periodico:<nombre>`), y lo del hilo que
abre o del agente al que le encarga, la de ese hilo. Ninguno de esos cambios lo hace correr: sería un bucle.

**El freno** (`Despacho`). De a una corrida por periódico; lo que llega mientras corre, o antes de que pase su `pausa`,
deja una sola pendiente; y a lo más `por_hora` en una hora.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from fnmatch import fnmatchcase

from telar import periodicos

#: cuántos corren a la vez en todo el nodo
A_LA_VEZ = 2
#: Donde telar anota lo que él mismo mueve para que algo corra: el hilo que abre, el mensaje que entrega, el encargo que
#: crea, la corrida. Ahí lo que firma «telar» no dispara nada: sería la corrida anterior, disparándose sola.
DE_CORRER = frozenset({"hilos", "mensajes", "encargos", "periodicos"})


# ── el filtro ──

def calza(patrones, valor: str) -> bool:
    """Si `valor` calza con uno de los patrones y con ninguno de los que llevan `!`. Sin patrones, todo calza."""
    si = [x for x in patrones if not x.startswith("!")]
    if any(fnmatchcase(valor, x[1:].strip()) for x in patrones if x.startswith("!")):
        return False
    return not si or any(fnmatchcase(valor, x.strip()) for x in si)


def pasa(p: periodicos.Proceso, cambio: dict) -> bool:
    """Si ese cambio es de los que espera `p`: el filtro que declaró."""
    return all(calza(getattr(p, c), str(cambio.get(c) or "")) for c in periodicos.FILTROS)


def en_palabras(cambio: dict, cuantos: int = 1) -> str:
    """«tarea:T84 completar, persona (y 2 más)»: por qué corrió, para su última corrida y su log."""
    que = " ".join(x for x in (str(cambio.get("direccion") or ""), str(cambio.get("que") or "")) if x) or "un cambio"
    quien = str(cambio.get("quien") or "")
    return que + (f", {quien}" if quien else "") + (f" (y {cuantos - 1} más)" if cuantos > 1 else "")


# ── lo suyo ──

class Suyo:
    """Si un cambio lo hizo el mismo periódico: él, el hilo que abrió, el agente al que le encarga o un hilo que cuelga de
    esos. Lo que no lleva esa firma (un programa que su comando lanza y que escribe por la API) no se puede saber: a ese
    lo contiene el freno."""

    def __init__(self, config=None):
        self.config = config
        self._agentes: dict[str, frozenset[str]] = {}

    def __call__(self, p: periodicos.Proceso, cambio: dict) -> bool:
        quien, direccion = str(cambio.get("quien") or ""), str(cambio.get("direccion") or "")
        if periodicos.firma(p.nombre) in (quien, direccion) or (quien == "telar" and p.coleccion in DE_CORRER):
            return True
        return quien.startswith("hilo:") and self._del_suyo(p, quien.partition(":")[2])

    def _del_suyo(self, p: periodicos.Proceso, hilo: str) -> bool:
        """`hilo` es el que abrió, el de su agente, o cuelga de uno de ellos (hasta arriba)."""
        agentes = self._de_su_agente(p)
        visto: set[str] = set()
        while hilo and hilo not in visto:
            if hilo == f"periódico {p.nombre}" or periodicos._sin_tildes(hilo) in agentes or periodicos.lo_abrio(p, hilo):
                return True
            visto.add(hilo)
            hilo = self._padre(hilo)
        return False

    def _padre(self, hilo: str) -> str:
        """El que abrió `hilo` (un hilo, «periódico <nombre>», o el agente de la tarea que lo abrió) o, si no se sabe, del
        que cuelga."""
        if not getattr(self.config, "estado", None):
            return ""
        from telar import estado as mod_estado

        try:
            est = mod_estado.abrir(self.config)
            r = est.abiertos_por().get(hilo) or {}
            por = str(r.get("por") or "")
            return str(r.get("agente") or "") if por.startswith(mod_estado.POR_TAREA) else por or est.padre(hilo)
        except (OSError, ValueError):
            return ""

    def _de_su_agente(self, p: periodicos.Proceso) -> frozenset[str]:
        """Los nombres con que firma el agente al que le llega (también si se lo encarga su comando), sin tildes."""
        if p.nombre not in self._agentes:
            hay = periodicos.agentes_de(self.config) if self.config is not None else []
            clave = periodicos.destino(p, hay)["agente"]
            nombres = {clave, *(x["nombre"] for x in hay if x["clave"] == clave)} if clave else set()
            self._agentes[p.nombre] = frozenset(periodicos._sin_tildes(x) for x in nombres)
        return self._agentes[p.nombre]


# ── cuáles ──

def los_de_aqui(config, maquina: str = "") -> list[periodicos.Proceso]:
    """Los que corren al cambiar, activos, si esta es la máquina de los periódicos. ErrorDePeriodicos si periodicos.toml
    no se entiende."""
    if not periodicos.corren_aqui(config, maquina):
        return []
    a = periodicos.completo(periodicos.leer(periodicos.ruta(getattr(config, "origen", None))), config)
    return [p for p in a.procesos if p.al and p.activo]


def marca(config) -> tuple[int, int]:
    """La fecha y el tamaño de periodicos.toml: si cambian, hay que volver a leer cuáles son."""
    try:
        st = periodicos.ruta(getattr(config, "origen", None)).stat()
    except OSError:
        return (0, 0)
    return (st.st_mtime_ns, st.st_size)


# ── el freno ──

@dataclass(slots=True)
class Salida:
    """Uno que corre ahora, y por qué (`en_palabras`)."""

    proceso: periodicos.Proceso
    por: str


class Despacho:
    """Qué periódicos corren por un cambio y cuándo, con el freno de cada uno. No corre nada: dice cuáles salen ahora
    (`llego`, `listos`) y se entera de cuándo terminan (`termino`). Así se prueba sin bus ni procesos; el nodo es quien
    los corre. `ahora` es un reloj que no salta (segundos)."""

    def __init__(self, procesos=(), *, suyo=None, a_la_vez: int = A_LA_VEZ):
        self.a_la_vez = a_la_vez
        #: los que esperan correr, en el orden en que llegó su cambio: el último cambio, y cuántos van
        self.pendientes: dict[str, tuple[dict, int]] = {}
        self.corriendo: set[str] = set()
        self.ultima: dict[str, float] = {}
        self.corridas: dict[str, deque] = {}
        #: los frenados por su tope, ya anotados: no se repite la línea en cada cambio
        self.frenados: set[str] = set()
        #: lo que el nodo tiene que anotar en su registro (lo vacía quien lo lee)
        self.avisos: list[str] = []
        self.declarar(procesos, suyo=suyo)

    def declarar(self, procesos, *, suyo=None) -> None:
        """Los que hay ahora: uno nuevo, uno que se pausó o cambió su filtro. Lo que corre sigue, y la cuenta del freno de
        cada uno también: pausar y activar no la borra."""
        self.por_nombre = {p.nombre: p for p in procesos}
        self.suyo = suyo or Suyo()
        self.pendientes = {n: x for n, x in self.pendientes.items() if n in self.por_nombre}

    def __bool__(self) -> bool:
        return bool(self.por_nombre)

    def llego(self, coleccion: str, cambios, ahora: float) -> list[Salida]:
        """Cambió algo de `coleccion`: los que lo esperan quedan pendientes (uno por periódico, aunque lleguen diez), y
        sale lo que puede salir ya."""
        for p in self.por_nombre.values():
            if p.coleccion != coleccion:
                continue
            for c in cambios:
                if pasa(p, c) and not self.suyo(p, c):
                    self.pendientes[p.nombre] = (c, self.pendientes.get(p.nombre, (c, 0))[1] + 1)
        return self.listos(ahora)

    def listos(self, ahora: float) -> list[Salida]:
        """Los pendientes que salen ahora, ya marcados como corriendo: los que no corren, ya cumplieron su pausa
        y no pasaron su tope, mientras haya lugar en el nodo."""
        salen = []
        for nombre in list(self.pendientes):
            p = self.por_nombre[nombre]
            if len(self.corriendo) >= self.a_la_vez:
                break
            if nombre in self.corriendo or ahora - self.ultima.get(nombre, float("-inf")) < p.pausa:
                continue
            hechas = self.corridas.setdefault(nombre, deque())
            while hechas and ahora - hechas[0] >= 3600:
                hechas.popleft()
            if len(hechas) >= p.por_hora:
                if nombre not in self.frenados:
                    self.frenados.add(nombre)
                    self.avisos.append(f"periódico «{nombre}»: {p.por_hora} corridas en una hora al cambiar {p.coleccion},"
                                       " ¿se dispara a sí mismo? lo que llegue espera a que se cumpla la hora")
                continue
            self.frenados.discard(nombre)
            cambio, cuantos = self.pendientes.pop(nombre)
            self.corriendo.add(nombre)
            self.ultima[nombre] = ahora
            hechas.append(ahora)
            salen.append(Salida(p, en_palabras(cambio, cuantos)))
        return salen

    def termino(self, nombre: str) -> None:
        self.corriendo.discard(nombre)
