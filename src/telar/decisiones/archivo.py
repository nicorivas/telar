"""Una decisión en su archivo: leerla, y escribirle lo que cambia sin tocar el resto.

Un archivo por decisión, en markdown (el formato del módulo de preguntas, que esto absorbió):

    ---
    de: agente:biblioteca
    asunto: ¿Dónde va el informe sobre productividad?
    estado: abierta                 # abierta · respondida · anotada · caducada · retirada
    urgencia: baja                  # baja · media · alta
    responde: ana                   # quién la contesta (si no, la de .telar/preguntas.yaml)
    vence: 2026-11-24 18:00         # hasta cuándo se contesta (una fecha sola: todo ese día)
    dura: 2026-11-24                # una fecha de afuera que no se mueve (sin ella, `vence` es solo hasta cuándo sirve)
    sobre: tarea:T84                # la tarea de la que cuelga
    motivos: criterio               # por qué es de la persona (uno o más de MOTIVOS)
    toca: notas/feed/informe.md
    recomendada: papers
    destraba: el informe sale el lunes   # qué sigue al contestarla, en una frase
    ---
    ## Resumen                      qué pasa, en dos o tres frases
    ## Por qué                      por qué se recomienda la recomendada
    ## Detalle
    ## Opciones
    - [ ] En papers, con dos aristas <!-- id: papers -->
      - cambia: queda junto a los otros informes, y se encuentra por el tema
    - [ ] Cerrar la tarea `tarea:T84 completar` <!-- id: cerrar -->
      - cambia, y no se deshace: el informe no se publica

    ## Material
    - archivo:notas/feed/informe.md
    - https://ejemplo.org/borrador · el borrador

    ## Historia
    - 2026-11-17 09:30 [creada] agente:biblioteca

Al contestarla con su material a la vista, el encabezado lleva además `vistas: <dirección>=<versión>`, lo que la persona
aprobó (telar.decisiones.entregable).

El encabezado es plano (`clave: valor`, un comentario con ` #`). Al escribir, se cambian solo las líneas que cambian:
el valor de una clave (su comentario queda), una casilla, la sección `## Respuesta` y la última línea de la historia.

Las de antes no traen `motivos`, `## Material` ni qué cambia con cada opción: se leen y se contestan igual. Lo que es
obligatorio (telar.decisiones.contexto) se exige al plantear una, no al leerla.
"""

from __future__ import annotations

import hashlib
import os
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, datetime, time
from pathlib import Path

#: `respondida`, la contestó la persona (`telar contestar`, la página). `anotada`, ella lo dijo en la conversación y un agente
#: lo anotó: es otro estado, y no un detalle de `respondida`, para que nada lo tome por una aprobación de ella
ESTADOS = ("abierta", "respondida", "anotada", "caducada", "retirada")
URGENCIAS = ("alta", "media", "baja")

#: los tipos de objeto de fábrica de telar: una opción solo puede nombrar una acción de uno de estos. Las acciones de un
#: tipo de un módulo corren código del módulo, y una pregunta no las ofrece.
DE_FABRICA = ("tarea", "hilo", "proyecto", "archivo", "pendiente", "agente", "encargo", "permiso", "idea", "mensaje")

#: por qué una decisión es de la persona y no de quien trabaja: el id que se escribe y cómo se dice. Sin ninguno de estos
#: motivos, la decisión es de quien trabaja (docs/principios.md, «Quién decide»)
MOTIVOS = {
    "terceros": "sale a otras personas",
    "irreversible": "es irreversible",
    "compromiso": "compromete dinero o la palabra de la persona",
    "ajeno": "afecta algo de otra persona",
    "criterio": "requiere su criterio (propósito, prioridad o preferencia)",
}

#: lo que la persona puede decir de una decisión que le plantearon (telar.decisiones.criterios, que tiene además lo que
#: se dice de algo ya hecho)
FEEDBACK = {"no-debiste": "no debiste preguntarme", "falto-contexto": "faltó contexto", "otro": "otra cosa"}

#: «Otra cosa…»: la respuesta que es solo texto, sin una opción (no es un id posible: lleva un espacio)
OTRA = "otra cosa"

_CLAVE = re.compile(r"^(?P<clave>[A-Za-z_][\w-]*):(?P<sep>[ \t]*)(?P<resto>.*)$")
_OPCION = re.compile(r"^\s*[-*] \[(?P<marca>[ xX])\] (?P<texto>.*?)\s*(?:<!--\s*id:\s*(?P<id>[^\s>]+?)\s*-->)?\s*$")
#: lo que cambia al elegir una opción, en la línea de abajo de su casilla
_CAMBIA = re.compile(r"^\s+[-*] cambia(?P<sin_vuelta>, y no se deshace)?:\s*(?P<texto>.*?)\s*$", re.IGNORECASE)
_MATERIAL = re.compile(r"^\s*[-*]\s+(?P<direccion>\S+)(?:\s+·\s+(?P<texto>.*?))?\s*$")
_CODIGO = re.compile(r"`([^`\n]+)`")
#: lo que va entre comillas invertidas para nombrar una acción, entero: `tarea:T84 completar`
_ACCION = re.compile(r"(?P<tipo>[a-z][a-z0-9-]*):(?P<id>[^\s`]+)[ \t]+(?P<accion>[a-z][a-z0-9_]*)")
_ID = re.compile(r"[\w-]+")


class ErrorDeFormato(ValueError):
    """El archivo no tiene la forma de una pregunta."""


def momento_vence(valor: str) -> datetime | None:
    """Hasta cuándo se contesta, de lo que dice `vence`: `2026-11-24` vale todo ese día (hasta las 23:59:59);
    `2026-11-24 18:00` o `2026-11-24T18:00`, hasta esa hora (de esta máquina). None si no dice o no se lee."""
    v = str(valor or "").strip()
    if not v:
        return None
    try:
        if len(v) == 10:
            return datetime.combine(date.fromisoformat(v), time.max)
        d = datetime.fromisoformat(v.replace(" ", "T", 1))
    except ValueError:
        return None
    return d.replace(tzinfo=None) if d.tzinfo is None else d.astimezone().replace(tzinfo=None)


def vence_iso(valor: str) -> str:
    """`vence` como lo lleva una espera de telar: `2026-11-24`, o `2026-11-24T18:00:00` si dice la hora. "" si no se
    lee."""
    v = str(valor or "").strip()
    d = momento_vence(v)
    if d is None:
        return ""
    return d.date().isoformat() if len(v) == 10 else d.replace(microsecond=0).isoformat()


def version_de(texto: str) -> str:
    """La versión de lo que se leyó: si el archivo cambia, cambia."""
    return hashlib.sha1(texto.encode("utf-8")).hexdigest()[:16]


def sin_tildes(texto: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", texto) if unicodedata.category(c) != "Mn")


def normal(texto: str) -> str:
    """«Por qué» → «por que»: para comparar nombres de sección, estados y urgencias."""
    return re.sub(r"\s+", " ", sin_tildes(texto).strip().lower())


def slug(texto: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", sin_tildes(texto).lower()).strip("-")
    return s[:60].rstrip("-") or "opcion"


def _sin_comentario(resto: str) -> tuple[str, str]:
    """El valor y lo que viene detrás (`   # comentario`), como en YAML: un `#` después de un espacio, fuera de
    comillas, empieza el comentario."""
    t = resto
    if t[:1] in "\"'" and t[:1]:
        q = t[0]
        fin = t.find(q, 1)
        if fin > 0:
            return t[: fin + 1], t[fin + 1:]
    m = re.search(r"[ \t]+#", t)
    return (t[: m.start()], t[m.start():]) if m else (t.rstrip(), t[len(t.rstrip()):])


def _desentrecomillar(v: str) -> str:
    v = v.strip()
    if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
        v = v[1:-1]
        return v.replace('\\"', '"') if v else v
    return v


def _valor_escrito(v: str) -> str:
    """Un valor como se escribe en el encabezado: entre comillas si se leería distinto sin ellas."""
    v = str(v).replace("\n", " ").strip()
    if not v or re.search(r":\s|\s#|^[\[\]{}&*!|>'\"%@`#,?-]", v):
        return '"' + v.replace("\\", "\\\\").replace('"', '\\"') + '"'
    return v


@dataclass
class Opcion:
    id: str
    texto: str
    marcada: bool
    #: el índice de su línea en el archivo
    linea: int
    #: la acción de fábrica que nombra entre comillas invertidas, entera («tarea:T84 completar»); "" si ninguna
    accion: str = ""
    #: por qué algo entre comillas invertidas que parece una acción no se corre
    no_corre: str = ""
    #: qué cambia si se elige, y si eso no se puede deshacer
    cambia: str = ""
    irreversible: bool = False


@dataclass
class Pregunta:
    ruta: Path
    texto: str
    campos: dict = field(default_factory=dict)
    #: el cuerpo de cada sección, por su nombre normal («resumen», «por que», «detalle», «respuesta»…)
    secciones: dict = field(default_factory=dict)
    opciones: list = field(default_factory=list)
    historia: list = field(default_factory=list)
    fallas: list = field(default_factory=list)
    #: lo que hay para mirar antes de decidir: [{"direccion", "texto"}]
    material: list = field(default_factory=list)
    version: str = ""

    @property
    def estado(self) -> str:
        return normal(self.campos.get("estado", "")) or "abierta"

    @property
    def motivos(self) -> list:
        """Los ids de MOTIVOS que declara, en su orden."""
        return [m for m in (normal(x) for x in self.campos.get("motivos", "").split(",")) if m in MOTIVOS]

    def opcion(self, ident: str) -> Opcion | None:
        return next((o for o in self.opciones if o.id == ident), None)


def _partes(lineas: list[str]) -> tuple[int, int]:
    """Dónde empieza y termina el encabezado: los índices de sus dos `---` (-1, -1 si no hay)."""
    if not lineas or lineas[0].strip() != "---":
        return -1, -1
    for i in range(1, len(lineas)):
        if lineas[i].strip() == "---":
            return 0, i
    return -1, -1


def _secciones(lineas: list[str], desde: int) -> list[tuple[str, int, int]]:
    """Las secciones `## …`: (nombre normal, línea del título, línea donde termina, sin incluirla)."""
    salida, actual, inicio = [], None, 0
    for i in range(desde, len(lineas)):
        if lineas[i].startswith("## "):
            if actual is not None:
                salida.append((actual, inicio, i))
            actual, inicio = normal(lineas[i][3:]), i
    if actual is not None:
        salida.append((actual, inicio, len(lineas)))
    return salida


def _accion_de(texto: str) -> tuple[str, str]:
    """La acción de fábrica que nombra el texto de una opción, y por qué no se corre otra que se le parece. Solo la
    primera cuenta, y entera: `tarea:T84 completar`; `tarea:T84 completar; rm x` no es una acción."""
    accion, no_corre = "", ""
    for codigo in _CODIGO.findall(texto):
        m = _ACCION.fullmatch(codigo.strip())
        if not m:
            continue
        if m.group("tipo") not in DE_FABRICA:
            no_corre = no_corre or f"`{codigo.strip()}` no se corre: «{m.group('tipo')}» no es un tipo de fábrica"
        elif accion:
            no_corre = no_corre or f"`{codigo.strip()}` no se corre: una opción corre una sola acción"
        else:
            accion = f"{m.group('tipo')}:{m.group('id')} {m.group('accion')}"
    return accion, no_corre


def leer_texto(ruta: Path, texto: str) -> Pregunta:
    lineas = texto.split("\n")
    p = Pregunta(ruta=ruta, texto=texto, version=version_de(texto))
    ini, fin = _partes(lineas)
    if ini < 0:
        raise ErrorDeFormato(f"{ruta.name}: no empieza con un encabezado entre `---`")
    for linea in lineas[ini + 1: fin]:
        if not linea.strip() or linea.lstrip().startswith("#"):
            continue
        m = _CLAVE.match(linea)
        if not m:
            p.fallas.append(f"{ruta.name}: no entiendo la línea «{linea.strip()[:60]}» del encabezado")
            continue
        valor, _ = _sin_comentario(m.group("resto"))
        p.campos[m.group("clave").lower()] = _desentrecomillar(valor)
    vistos = set()
    for nombre, a, b in _secciones(lineas, fin + 1):
        cuerpo = "\n".join(lineas[a + 1: b]).strip("\n")
        if nombre in p.secciones:
            p.fallas.append(f"{ruta.name}: la sección «{lineas[a][3:].strip()}» está dos veces; vale la primera")
            continue
        p.secciones[nombre] = cuerpo
        if nombre == "opciones":
            for i in range(a + 1, b):
                if (c := _CAMBIA.match(lineas[i])) and p.opciones:
                    p.opciones[-1].cambia = c.group("texto")
                    p.opciones[-1].irreversible = bool(c.group("sin_vuelta"))
                    continue
                m = _OPCION.match(lineas[i])
                if not m:
                    continue
                texto_op = m.group("texto").strip()
                ident = (m.group("id") or "").strip() or slug(texto_op)
                if not _ID.fullmatch(ident):
                    p.fallas.append(f"{ruta.name}: el id «{ident}» no sirve (letras, números, - y _)")
                    continue
                if ident in vistos:
                    p.fallas.append(f"{ruta.name}: dos opciones con el id «{ident}»; vale la primera")
                    continue
                vistos.add(ident)
                accion, no_corre = _accion_de(texto_op)
                p.opciones.append(Opcion(ident, texto_op, m.group("marca") != " ", i, accion, no_corre))
        elif nombre == "material":
            p.material = [{"direccion": m.group("direccion"), "texto": m.group("texto") or ""}
                          for m in (_MATERIAL.match(x) for x in lineas[a + 1: b]) if m]
        elif nombre == "historia":
            p.historia = [x.strip()[2:].strip() for x in lineas[a + 1: b] if x.strip().startswith(("- ", "* "))]
    estado = normal(p.campos.get("estado", ""))
    if estado and estado not in ESTADOS:
        p.fallas.append(f"{ruta.name}: el estado «{p.campos['estado']}» no es uno de {', '.join(ESTADOS)}")
    if not p.campos.get("asunto"):
        p.fallas.append(f"{ruta.name}: sin `asunto`")
    if p.campos.get("vence") and momento_vence(p.campos["vence"]) is None:
        p.fallas.append(f"{ruta.name}: el vence «{p.campos['vence']}» no es una fecha (AAAA-MM-DD, con hora si se quiere)")
    if not p.opciones and estado in ("", "abierta"):
        p.fallas.append(f"{ruta.name}: sin opciones (`## Opciones`, casillas con su id): solo se contesta con texto")
    return p


def leer(ruta: Path) -> Pregunta:
    return leer_texto(ruta, ruta.read_text(encoding="utf-8"))


# ── escribir ────────────────────────────────────────────────────────────────────────

def con_campos(texto: str, cambios: dict) -> str:
    """El texto con esos valores en el encabezado: una clave que está cambia su valor y conserva su comentario (y su
    columna, si cabe); una que no está se agrega al final del encabezado, en el orden de `cambios`."""
    lineas = texto.split("\n")
    ini, fin = _partes(lineas)
    if ini < 0:
        raise ErrorDeFormato("sin encabezado")
    faltan = dict(cambios)
    for i in range(ini + 1, fin):
        m = _CLAVE.match(lineas[i])
        if not m or m.group("clave").lower() not in faltan:
            continue
        nuevo = _valor_escrito(faltan.pop(m.group("clave").lower()))
        valor, cola = _sin_comentario(m.group("resto"))
        if cola.strip():
            hueco = len(cola) - len(cola.lstrip())
            cola = " " * max(1, len(valor) + hueco - len(nuevo)) + cola.lstrip()
        else:
            cola = ""
        lineas[i] = f"{m.group('clave')}:{m.group('sep') or ' '}{nuevo}{cola}"
    nuevas = [f"{k}: {_valor_escrito(v)}" for k, v in faltan.items()]
    lineas[fin:fin] = nuevas
    return "\n".join(lineas)


def marcar(texto: str, linea: int) -> str:
    """La casilla de esa línea, marcada: `- [ ]` → `- [x]`."""
    lineas = texto.split("\n")
    lineas[linea] = re.sub(r"\[ \]", "[x]", lineas[linea], count=1)
    return "\n".join(lineas)


def con_seccion(texto: str, nombre: str, cuerpo: str, antes_de: str = "historia") -> str:
    """El texto con la sección `## <nombre>` y ese cuerpo: si está, se reemplaza; si no, va antes de `## <antes_de>`
    (o al final)."""
    lineas = texto.split("\n")
    _, fin = _partes(lineas)
    secs = _secciones(lineas, fin + 1)
    bloque = [f"## {nombre}", *cuerpo.strip("\n").split("\n"), ""]
    esta = next(((a, b) for n, a, b in secs if n == normal(nombre)), None)
    if esta:
        a, b = esta
        lineas[a:b] = bloque
    else:
        donde = next((a for n, a, _ in secs if n == normal(antes_de)), None)
        if donde is None:
            while lineas and not lineas[-1].strip():
                lineas.pop()
            lineas += ["", *bloque]
        else:
            if donde > 0 and lineas[donde - 1].strip():
                bloque.insert(0, "")
            lineas[donde:donde] = bloque
    return "\n".join(lineas)


def con_material(texto: str, antes: str, ahora: str) -> str:
    """El texto con esa dirección de `## Material` cambiada por la de ahora (la de un borrador cambia al editarlo); lo que
    dice al lado queda."""
    lineas = texto.split("\n")
    _, fin = _partes(lineas)
    a, b = next(((a, b) for n, a, b in _secciones(lineas, fin + 1) if n == "material"), (0, 0))
    for i in range(a + 1, b):
        if (m := _MATERIAL.match(lineas[i])) and m.group("direccion") == antes:
            lineas[i] = lineas[i][: m.start("direccion")] + ahora + lineas[i][m.end("direccion"):]
    return "\n".join(lineas)


def con_historia(texto: str, *renglones: str) -> str:
    """El texto con esas líneas al final de `## Historia` (la sección se crea al final si no está)."""
    lineas = texto.split("\n")
    _, fin = _partes(lineas)
    esta = next(((a, b) for n, a, b in _secciones(lineas, fin + 1) if n == "historia"), None)
    nuevas = [f"- {r}" for r in renglones]
    if esta is None:
        while lineas and not lineas[-1].strip():
            lineas.pop()
        return "\n".join([*lineas, "", "## Historia", *nuevas, ""])
    a, b = esta
    ultima = b
    while ultima > a + 1 and not lineas[ultima - 1].strip():
        ultima -= 1
    lineas[ultima:ultima] = nuevas
    return "\n".join(lineas)


def escribir(ruta: Path, texto: str, version_leida: str) -> str:
    """Escribe el texto si el archivo sigue siendo el que se leyó (su versión); de una vez (un archivo al lado y
    `rename`), para que nadie lea uno a medias. Devuelve la versión nueva. ErrorDeVersion si cambió."""
    actual = version_de(ruta.read_text(encoding="utf-8"))
    if actual != version_leida:
        raise ErrorDeVersion(actual)
    import tempfile  # trae lo suyo, y el contexto de un agente lee este módulo en cada arranque

    fd, tmp = tempfile.mkstemp(prefix=f".{ruta.name}.", dir=str(ruta.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as f:
            f.write(texto)
        os.chmod(tmp, ruta.stat().st_mode & 0o777)
        os.replace(tmp, ruta)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise
    return version_de(texto)


class ErrorDeVersion(Exception):
    def __init__(self, actual: str):
        super().__init__(actual)
        self.actual = actual
