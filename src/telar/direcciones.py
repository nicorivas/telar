"""La forma de una dirección (`tipo:id[@máquina]`, telar.objetos): escribirla y reconocerla en un texto.

Aparte de telar.objetos para que la pueda usar quien no necesita los objetos (el contexto que un gancho le da al
agente en cada sesión): aquí no hay pydantic ni servicios, y se importa en milisegundos.

**Los dos lugares de una tarea.** `tarea:T84` es la de su archivo; `tarea:c-1a2b3c`, una casilla de un documento, por
el id que telar le pone (telar.vinetas). Una casilla sin ese id se nombra por su lugar: `tarea:faro:2` (la `ref`, que
sirve para el minuto siguiente), y una con un id puesto a mano, por su documento y su id (`tarea:proyectos/faro:T84`,
que no choca con la tarea T84). `pendiente:<id>` es como se llamaba una casilla: se sigue entendiendo (`vigente` dice
cómo se escribe hoy).
"""

from __future__ import annotations

import re
from typing import NamedTuple

#: un tipo y su id, y quizás la máquina: lo que se reconoce en un texto como dirección
_DIRECCION = re.compile(r"(?<![\w/@.-])(?P<tipo>[a-z][a-z0-9-]*):(?P<id>[^\s`'\"<>()\[\]{},;]+?)(?:@(?P<maquina>[a-z0-9][\w-]*))?"
                        r"(?=$|[\s`'\"<>()\[\]{},;]|[.:!?](?:\s|$))")


#: lo que un id no puede llevar tal cual: `@` (se leería como la máquina), `%` (el escape mismo), los
#: espacios y lo que corta una dirección dentro de un texto (`buscar`)
_ESCAPAR = re.compile(r"[%@\s`'\"<>()\[\]{},;]")


def _escapar(id: str) -> str:
    return _ESCAPAR.sub(lambda m: "".join(f"%{b:02X}" for b in m.group().encode()), id)


class Direccion(NamedTuple):
    #: el id va tal cual (`◌ un rato`); escapado, solo en el texto de la dirección
    tipo: str
    id: str
    maquina: str = ""

    def __str__(self) -> str:
        return f"{self.tipo}:{_escapar(self.id)}" + (f"@{self.maquina}" if self.maquina else "")


#: el id que telar le pone a una casilla (telar.vinetas): no lo tiene ninguna tarea de archivo (T84)
FORMA_CASILLA = re.compile(r"c-[0-9a-f]{6}")
#: cómo se llamaba el tipo de una casilla, antes de ser un lugar del tipo `tarea`
CASILLA_ANTES = "pendiente"


def es_casilla(d: Direccion) -> bool:
    """Si la dirección es la de una casilla de un documento (por su id, por su lugar, o con el tipo de antes) y no la de
    una tarea con su archivo. Solo mira la forma."""
    return d.tipo == CASILLA_ANTES or d.tipo == "tarea" and (":" in d.id or bool(FORMA_CASILLA.fullmatch(d.id)))


def de_archivo(direccion: str) -> bool:
    """Si ese texto es la dirección de una tarea con su archivo (`tarea:T84`, con `@máquina` o sin ella)."""
    m = _DIRECCION.fullmatch(direccion or "")
    return bool(m) and m["tipo"] == "tarea" and not es_casilla(Direccion(m["tipo"], m["id"], m["maquina"] or ""))


def direccion_casilla(ident: str, ruta: str) -> str:
    """La dirección de una casilla con id: `tarea:c-1a2b3c`, o `tarea:<ruta de su unidad>:<id>` si el id lo puso una
    persona (puede ser el de otra cosa: el de una tarea, o el mismo en dos documentos)."""
    return direccion_de("tarea", ident if FORMA_CASILLA.fullmatch(ident) else f"{ruta.strip('/')}:{ident}")


def vigente(direccion: str) -> str:
    """Cómo se escribe hoy una dirección de antes (`pendiente:c-1a2b3c` → `tarea:c-1a2b3c`); la misma si ya lo está. Una
    con un id puesto a mano no dice de qué documento es: `pendiente:T84` → `tarea:<documento>:T84`."""
    tipo, dos, id = direccion.strip().partition(":")
    if tipo != CASILLA_ANTES or not dos:
        return direccion
    solo = id.partition("@")[0]
    return f"tarea:{id}" if not id or ":" in solo or FORMA_CASILLA.fullmatch(solo) else f"tarea:<documento>:{id}"


def direccion_de(tipo: str, id: str, maquina: str = "") -> str:
    """La dirección de un objeto, como la escriben sus tipos y la llevan las salidas JSON que lo nombran
    (`telar hilos`, `telar proyectos`, `telar objeto tarea:`, `telar hoy`): `hilo:Faro`, `tarea:T84`.
    Un proyecto va por su ruta sin barras en los bordes, que es como lo encuentra `ver`. Lo que el id no puede
    llevar tal cual va escapado (`hilo:Faro%40casa`); `leer` y `buscar` lo devuelven a como era."""
    if tipo == "proyecto":
        id = id.strip("/")
    return str(Direccion(tipo, id, maquina))
