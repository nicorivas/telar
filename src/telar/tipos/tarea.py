"""El tipo tarea: su modelo y sus dos formatos, el archivo propio y la casilla de un documento.

    from telar.tipos.tarea import ARCHIVO, CASILLA
    t = ARCHIVO.leer(texto, id="T84")
    nuevo = ARCHIVO.escribir(texto, t, t.model_copy(update={"estado": "hecha", "cerrada": "2026-10-19"}))
    c = CASILLA.leer("- [ ] Revisar el NDA @owner(Ana) @deadline(2026-10-30)")

**El archivo propio** es una tarea por archivo (`T84.md`): arriba, entre dos `---`, una línea
`clave: valor` por campo (no es YAML: un título puede llevar «:» sin comillas), en un orden fijo; después
el texto libre (el contexto) y dos secciones, `## Conexiones` y `## Historia`. Cada línea de la historia es
`- AAAA-MM-DD [HH:MM] [tipo] texto`. Las claves y su orden son configurables (`FormatoArchivo(claves=…)`): un
repositorio en inglés puede decir `status` y `due` donde este dice `estado` y `vence`.

Leer es tolerante: una clave repetida vale la última, una línea que no es `clave: valor` se conserva, una
línea de historia que no calza es una nota. Escribir es mínimo: un campo que cambia reescribe su línea, uno
nuevo se agrega en su lugar del orden, uno que se vacía se quita; lo demás queda byte por byte.

**Cómo cambia el modelo.** Ningún archivo lleva un campo `version`: cuando el modelo cambie, el lector
entenderá la forma vieja y la nueva, y las dos darán la misma tarea. Así ya se lee hoy:

- un campo que el archivo no dice vale su valor por defecto, que es lo que significaba no decirlo
  (`estado: activa`, `prioridad: 2`): un campo nuevo entra así, sin tocar los archivos de antes;
- una línea de la historia con hora o sin ella (`- 2026-10-01 [creada] a mano`);
- en la casilla, dos dialectos a la vez (`@deadline(…)` y `vence:…`, `@prioridad(P1)` y `!alta`) y los
  sinónimos de cada clave (`@owner`, `@dueño`, `@responsable`, `@para`, «@Ana:» al comienzo; `@deadline` y
  `@vence`; `@prioridad` y `@priority`);
- en el archivo propio, los sinónimos de una clave (`SINONIMOS`: `dueno`, sin ñ, dice lo mismo que `dueño`;
  `FormatoArchivo(sinonimos=…)` para otros), y la clave escrita con la tilde aparte (NFD).

Una clave que cambie de nombre se agrega así, como sinónimo, en los dos formatos, y una línea se reescribe
en el nombre que ya tenía. Si un archivo dice las dos, es una clave repetida: vale la última.

Un campo que cambia de nombre y de valores no es un sinónimo: `area: cliente` es hoy `mundo: trabajo`, y qué mundo es
cada área lo dice la configuración (`[mundos.<m>] areas`), que el formato no mira. Los dos campos se leen, cada uno en
lo suyo; quien tiene la configuración los junta (telar.mundos.de_tarea), y escribir el mundo se lleva el `area:`.

**Una tarea que vive junto a lo suyo** (`DE_CARPETA`, telar.tareas_de_carpeta: `<carpeta>/tareas/far-3f9a.md`) es el mismo
archivo, que además escriben personas con un editor: las claves van sin ñ (`dueno`, `tamano`) y en el orden en que se
leen, y uno que no empieza con su encabezado no es una tarea, y se dice. Tres campos dicen lo que un título no dice:
`quien_la_tiene` (quién puede moverla hoy), `cierra_cuando` (qué hecho la cierra) y `sobre` (de qué trata: archivos,
carpetas, URL u objetos de otro sistema). Valen también en la carpeta única; quien no los dice no los tiene, y nada cambia
para él. Una acción que cambia el estado de una tarea que los dice pone al día quién la tiene (`_quien_la_tiene`); en una
de proyecto, aunque el archivo no lo diga todavía, porque su convención lo pide (`dice_quien`). `antes` guarda los
identificadores que tuvo una que se mudó (`antes: T672`), y por ellos se la sigue encontrando.

Una clave que el formato no conoce (`version: 2`, la de otra herramienta) no entra al modelo y se conserva
tal cual: leer y escribir no la tocan, y repetida no se avisa (no se lee ningún valor de ella). Tampoco
rompen la lectura un BOM al comienzo ni los finales CRLF, que se conservan al escribir
(pruebas/test_tarea_dos_formas.py).
"""

from __future__ import annotations

import datetime as _dt
import re
import unicodedata

from pydantic import BaseModel, Field, PrivateAttr

from telar.tipos import ErrorDeFormato

__all__ = ["Tarea", "Cambio", "FormatoArchivo", "FormatoCasilla", "ARCHIVO", "CASILLA", "ESTADOS", "TERMINALES",
           "DE_CARPETA", "ACCIONES", "INTERNAS", "IMPEDIMENTOS", "QUIENES", "ErrorDeAccion", "ErrorDePedido", "nueva",
           "PREFIJO", "CODIGO", "CLASES", "Revision", "DESENLACES"]

ESTADOS = ("activa", "espera", "algun-dia", "hecha", "caduca", "descartada")
TERMINALES = ("hecha", "caduca", "descartada")
#: quién puede mover una tarea abierta (`quien_la_tiene`): un agente, una persona, alguien de afuera o nadie por ahora
QUIENES = ("agente", "persona", "tercero", "nadie")
#: de qué nace una tarea (`clase`): de algo que ocurrió o se rompió, o del ritmo del proyecto (preparar una sesión, cerrar un
#: hito). La primera es la que vale si no se dice
CLASES = ("contingencia", "cadencia")
#: quién la tiene → en qué estados puede estar (lo demás que exige cada una lo revisa telar.tipos.validar)
ESTADOS_DE = {"agente": ("activa",), "persona": ("activa", "espera"), "tercero": ("espera",), "nadie": ("algun-dia", "espera")}


class Cambio(BaseModel):
    """Una línea de la historia: lo que le pasó a la tarea, cuándo y de qué clase."""

    fecha: str = ""
    hora: str = ""
    tipo: str = "nota"
    texto: str = ""


class Revision(BaseModel):
    """Una revisión de la tarea (`revisar`), leída de su línea en la historia: cuándo, y en qué terminó (DESENLACES)."""

    #: AAAA-MM-DDTHH:MM (o el día solo, si la línea no dice la hora)
    cuando: str
    desenlace: str
    #: qué avanzó, o por qué no hay nada que hacer
    texto: str = ""
    #: con `nada`: el día en que vuelve a haber algo que hacer. Es para quien la revise después: no la saca de ninguna revisión
    vuelve: str = ""
    #: con `decision`: su dirección (`pregunta:casa/x`)
    decision: str = ""


class Tarea(BaseModel):
    """Una tarea. Los valores por defecto son los de un archivo que no dice el campo."""

    id: str = ""
    titulo: str = ""
    estado: str = "activa"
    #: quién puede moverla ahora (QUIENES), si el archivo lo dice; una cerrada no la tiene nadie, y no lo dice
    quien_la_tiene: str = ""
    #: el hecho que, al ocurrir, la completa («el contrato firmado está en la carpeta»)
    cierra_cuando: str = ""
    #: en curso: una casilla `[>]` (el archivo propio no lo guarda)
    en_curso: bool = False
    prioridad: int = 2
    #: el día desde el que pide atención: antes existe y se puede abrir, y no sale en las listas de trabajo ni cuenta entre
    #: las de la persona (`por_aparecer`). A más tardar, el día en que vence. "": desde ya
    desde: str = ""
    vence: str = ""
    #: de qué nace (CLASES). Una de cadencia dice en `sobre` el evento o el hito del que cuelga (`fecha:<id>`)
    clase: str = CLASES[0]
    #: a quién se espera (estado `espera`): otra persona («Ana»), o la decisión que la persona tiene que tomar, por su
    #: dirección (`pregunta:casa/x`; `decision_que_espera`)
    espera: str = ""
    #: cuánto toma: «rapida» (media hora o menos: se despacha entre otras cosas) o «larga» (horas o días: necesita
    #: un bloque de concentración); "" sin decir
    tamano: str = ""
    dueno: str = ""
    #: de qué trata: rutas (desde la raíz de su repositorio), URL o identificadores con tipo (`pipedrive:1234`). La primera
    #: ruta dice en qué carpeta vive el archivo, si vive junto a lo suyo (telar.tareas_de_carpeta)
    sobre: list[str] = Field(default_factory=list)
    #: la carpeta de su proyecto, desde la raíz de telar. Un archivo que dice `sobre` y no `proyecto` lo deja deducir
    #: (telar.servicios.tipos)
    proyecto: str = ""
    #: a qué parte de la vida pertenece: el nombre de uno de los mundos de `[mundos]`. "" si el archivo no lo dice: sale
    #: de la carpeta de su proyecto (telar.mundos.de_tarea)
    mundo: str = ""
    #: la forma de antes del mundo, como la dice un archivo sin migrar (`telar mundos migrar-tareas`): se lee y se
    #: traduce; ninguna acción la escribe
    area: str = ""
    etiquetas: list[str] = Field(default_factory=list)
    origen: str = ""
    trabajo: str = ""
    creada: str = ""
    #: la última vez que se comprobó contra la evidencia que sigue vigente: el día de su última revisión (`revisar`) o el de
    #: confirmar su cierre (`confirmar`)
    revisada: str = ""
    cerrada: str = ""
    #: los identificadores que tuvo antes de mudarse (`antes: T672`): `tarea:T672` la sigue nombrando
    #: (telar.servicios.tipos, `_por_antes`)
    antes: list[str] = Field(default_factory=list)
    #: la forma de antes de pedirle algo a la persona, dentro de la tarea (preparado, cerrar, pregunta, choca). Se lee y se
    #: contesta; ya no se escribe: es una decisión (telar.decisiones) o una tarea de la persona (`pasar`)
    avance: str = ""
    #: por qué esta tarea la tiene que hacer la persona y no un agente: la categoría (IMPEDIMENTOS) y su detalle, «pago ·
    #: transferir desde su cuenta». Queda al cerrarla: de todos ellos sale qué automatizar
    impedimento: str = ""
    contexto: str = ""
    conexiones: list[str] = Field(default_factory=list)
    historia: list[Cambio] = Field(default_factory=list)
    #: claves repetidas en el archivo (vale la última): se avisan, no se corrigen solas
    duplicadas: list[str] = Field(default_factory=list)
    #: si su formato pide decir quién la tiene aunque el archivo no lo diga todavía: el de una tarea de proyecto
    #: (FormatoDeCarpeta). No es un campo del archivo ni sale en el JSON
    _pide_quien: bool = PrivateAttr(default=False)

    @property
    def cerrada_ya(self) -> bool:
        return self.estado in TERMINALES

    @property
    def decision_que_espera(self) -> str:
        """La dirección de la decisión que espera, si espera una; "" si no espera o si espera a otra persona."""
        return self.espera if self.estado == "espera" and es_decision(self.espera) else ""

    def por_aparecer(self, hoy: _dt.date) -> bool:
        """Si todavía no toca mostrarla ese día: está abierta y su `desde` es de después. Una fecha mal escrita no la esconde."""
        return not self.cerrada_ya and es_despues(self.desde, hoy)

    @property
    def cierre_inferido(self) -> bool:
        """Si se cerró sin una fuente directa y nadie lo ha confirmado: su última línea [cierre] empieza por `inferida:`, y
        `revisada` no dice que se comprobó después. Al reabrirla deja de serlo; si se cierra otra vez por deducción, vuelve."""
        cierre = self.ultimo_cierre
        if cierre is None or not es_inferida(cierre.texto):
            return False
        cerrada = self.cerrada or cierre.fecha
        if self.revisada == cerrada:
            # el mismo día, el orden lo dice la historia: pudo revisarse en la mañana y cerrarse en la tarde
            despues = next(i for i, c in enumerate(reversed(self.historia)) if c is cierre)
            return not any(c.tipo == REVISADA for c in self.historia[len(self.historia) - despues:])
        return self.revisada < cerrada

    @property
    def ultimo_cierre(self) -> Cambio | None:
        """La línea [cierre] con que quedó cerrada; None si está abierta o no la tiene."""
        return next((c for c in reversed(self.historia) if c.tipo == "cierre"), None) if self.cerrada_ya else None

    @property
    def ultima_revision(self) -> Revision | None:
        """La última vez que se revisó con un desenlace, según su historia; None si nunca. El campo `revisada` solo no cuenta: se
        puede escribir a mano, y no dice en qué terminó."""
        return next((r for c in reversed(self.historia) if c.tipo == REVISION and (r := leer_revision(c)) is not None), None)

    @property
    def pregunta_en_nota(self) -> str:
        """El texto de su última nota, si le pregunta algo a alguien («¿…?») y nada lo contestó después; "" si no. Una pregunta a
        la persona es una decisión, no una nota (docs/principios.md): esto encuentra las que quedaron mal puestas. Mira también
        lo que dice una revisión; la que no pregunta nada no contesta la nota de antes."""
        if self.cerrada_ya:
            return ""
        for c in reversed(self.historia):
            if c.tipo in ("nota", REVISION) and _PREGUNTA.search(c.texto):
                return c.texto
            if c.tipo in ("nota", *CONTESTAN):
                return ""
        return ""


#: la clase de la línea que deja `confirmar`
REVISADA = "revisada"

#: la clase de la línea que deja `revisar`: la revisión de una tarea abierta. No es la `revisada` de un cierre confirmado
REVISION = "revision"
#: en qué puede terminar una revisión, y cómo lo dice su línea
DESENLACES = {"avanzo": "avanzó", "nada": "nada hoy", "decision": "decisión"}
#: las clases de línea después de las cuales la pregunta de una nota ya no espera
CONTESTAN = ("decision", "respuesta", "pasada", "feedback")
_PREGUNTA = re.compile(r"¿[^?]*\?")


def linea_de_revision(r: Revision) -> str:
    """El texto de su línea: `avanzó · <qué>`, `nada hoy · <por qué> · vuelve <día>` o `decisión · <dirección>[ · <texto>]`."""
    partes = {"avanzo": [r.texto], "nada": [r.texto, f"vuelve {r.vuelve}"], "decision": [r.decision, r.texto]}[r.desenlace]
    return " · ".join([DESENLACES[r.desenlace], *(x for x in partes if x)])


def leer_revision(c: Cambio) -> Revision | None:
    """La revisión que dice una línea `[revision]`; None si no tiene un desenlace: esa no cuenta como revisada."""
    dice, _, resto = unicodedata.normalize("NFC", c.texto).partition(" · ")
    desenlace = next((k for k, v in DESENLACES.items() if v == dice.strip()), "")
    r = Revision(cuando=c.fecha + (f"T{c.hora}" if c.hora else ""), desenlace=desenlace, texto=resto.strip())
    if desenlace == "avanzo":
        return r if r.texto else None
    if desenlace == "nada":
        m = re.fullmatch(r"(.+) · vuelve (\d{4}-\d{2}-\d{2})", r.texto)
        return r.model_copy(update={"texto": m.group(1), "vuelve": m.group(2)}) if m else None
    if desenlace == "decision":
        decision, _, texto = r.texto.partition(" · ")
        return r.model_copy(update={"decision": decision, "texto": texto}) if es_decision(decision) else None
    return None


#: una línea [cierre] cuya razón se dedujo: «hecha: inferida: …», como la escribe `cerrar`, o sin el estado, a mano
_INFERIDA = re.compile(r"(?:(?:hecha|caduca|caduc[oó]|descartada|prueba|raz[oó]n)\s*[:.·-]\s*)*inferida\s*:", re.I)


def es_inferida(razon: str) -> bool:
    """Si la razón de un cierre dice que se dedujo."""
    return bool(_INFERIDA.match(razon.strip()))


def es_despues(desde: str, hoy: _dt.date) -> bool:
    """Si `desde` (AAAA-MM-DD) es un día de después de `hoy`; no, si está vacío o no es una fecha."""
    try:
        return bool(desde) and _dt.date.fromisoformat(desde.strip()) > hoy
    except ValueError:
        return False


def es_decision(espera: str) -> bool:
    """Si lo que espera una tarea es una decisión de la persona (`pregunta:casa/x`) y no a otra persona."""
    return espera.startswith("pregunta:")


def dice_espera(espera: str, decision: str = "tu decisión") -> str:
    """Lo que espera una tarea, como se lee: el nombre de quien («Ana»), o `decision` si espera una de la persona."""
    return decision if es_decision(espera) else espera


#: por qué una tarea es de la persona, si no hay una decisión detrás: lo único que un agente no puede hacer por ella
IMPEDIMENTOS = {
    "acceso": "un acceso con login",
    "presencia": "una presencia física",
    "firma": "una firma o una identidad",
    "pago": "un pago",
    "solo-ella": "alguien que solo la acepta a ella",
    "herramienta": "una herramienta que falta",
}


def categoria_impedimento(valor: str) -> str:
    """La categoría de un `impedimento` como está escrito («pago · transferir…» → «pago»)."""
    return valor.split("·", 1)[0].strip()


#: campo del modelo → su clave en el archivo, en el orden en que se escriben
CLAVES = {
    "titulo": "titulo", "estado": "estado", "quien_la_tiene": "quien_la_tiene", "cierra_cuando": "cierra_cuando",
    "prioridad": "prioridad", "desde": "desde", "vence": "vence", "clase": "clase", "tamano": "tamaño", "espera": "espera",
    "dueno": "dueño", "sobre": "sobre", "proyecto": "proyecto", "mundo": "mundo", "area": "area", "etiquetas": "etiquetas",
    "origen": "origen", "trabajo": "trabajo", "creada": "creada", "revisada": "revisada", "cerrada": "cerrada",
    "antes": "antes", "avance": "avance", "impedimento": "impedimento",
}

#: campo del modelo → otras claves que lo dicen en el archivo (una que cambió de nombre, o la que se escribe
#: sin ñ): se leen como la suya y una línea se reescribe con el nombre que ya tenía
SINONIMOS = {"dueno": ("dueno",), "tamano": ("tamano",)}

#: las mismas, en una tarea que vive junto a lo suyo: sin ñ, y en el orden en que la lee una persona
CLAVES_DE_CARPETA = {c: c for c in (
    "titulo", "estado", "quien_la_tiene", "cierra_cuando", "dueno", "espera", "impedimento", "sobre", "creada", "prioridad",
    "desde", "vence", "clase", "tamano", "revisada", "etiquetas", "origen", "trabajo", "cerrada", "antes", "proyecto", "mundo", "area", "avance")}

#: los campos que son una lista, separada por comas
LISTAS = ("etiquetas", "sobre", "antes")

CLAVE_RE = re.compile(r"^([a-zñ_]+):[ \t]?(.*)$")
HIST_RE = re.compile(r"^- (\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))? \[([\w-]+)\] ?(.*)$")
SECCIONES = ("Conexiones", "Historia")


#: cuánto toma una tarea: lo que cabe entre otras cosas, o lo que necesita un bloque propio
TAMANOS = ("rapida", "larga")


def _tamano(v: object) -> str:
    """«rápida», «Rapida», «corta» → rapida; «larga», «grande» → larga; lo demás, como viene (sin decir: "")."""
    t = unicodedata.normalize("NFD", _limpio(v)).encode("ascii", "ignore").decode().lower()
    return {"corta": "rapida", "rapido": "rapida", "grande": "larga", "largo": "larga"}.get(t, t)


def _limpio(v: object) -> str:
    """Un valor de una línea: sin saltos ni espacios de sobra."""
    return " ".join(str(v if v is not None else "").split())


class _Lectura:
    """El texto partido en piezas con posición: dónde está cada clave y cada sección."""

    def __init__(self, texto: str, claves: dict[str, str], sinonimos: dict[str, str] | None = None) -> None:
        self.lineas = texto.split("\n")
        self.claves = claves
        sinonimos = sinonimos or {}
        self.fm: tuple[int, int] | None = None          # (línea de apertura, línea de cierre)
        self.donde: dict[str, list[int]] = {}           # clave del archivo → líneas donde aparece
        self.valores: dict[str, str] = {}
        # un BOM al comienzo (lo deja algún editor) no esconde el bloque de claves
        if self.lineas and self.lineas[0].lstrip("\ufeff").strip() == "---":
            for i, l in enumerate(self.lineas[1:], 1):
                if l.strip() == "---":
                    self.fm = (0, i)
                    break
                # la clave en NFC: «dueño» con la tilde aparte (NFD) es la misma clave
                clave, dos, resto = l.partition(":")
                m = CLAVE_RE.match(unicodedata.normalize("NFC", clave) + dos + resto)
                if m:
                    k = sinonimos.get(m.group(1), m.group(1))
                    self.donde.setdefault(k, []).append(i)
                    self.valores[k] = m.group(2).strip()
        self.cuerpo_desde = self.fm[1] + 1 if self.fm else 0
        # las secciones: (nombre, línea del título); el contexto va hasta la primera
        self.secciones: list[tuple[str, int]] = []
        for i in range(self.cuerpo_desde, len(self.lineas)):
            m = re.match(r"^## (Conexiones|Historia)\s*$", self.lineas[i])
            if m:
                self.secciones.append((m.group(1), i))

    def fin_de(self, k: int) -> int:
        """La línea (excluida) donde termina la sección número k."""
        return self.secciones[k + 1][1] if k + 1 < len(self.secciones) else len(self.lineas)

    def seccion(self, nombre: str) -> tuple[int, int] | None:
        """(primera línea del contenido, fin) de la ÚLTIMA sección con ese nombre; None si no está."""
        k = next((j for j in range(len(self.secciones) - 1, -1, -1) if self.secciones[j][0] == nombre), None)
        return None if k is None else (self.secciones[k][1] + 1, self.fin_de(k))


class FormatoArchivo:
    """Una tarea por archivo: líneas `clave: valor` entre `---`, el contexto y las secciones."""

    def __init__(self, claves: dict[str, str] | None = None, sinonimos: dict[str, tuple[str, ...]] | None = None) -> None:
        self.claves = dict(claves or CLAVES)
        # los sinónimos de fábrica son los de las claves de fábrica: otro idioma trae los suyos
        sinonimos = SINONIMOS if sinonimos is None and claves is None else (sinonimos or {})
        #: clave sinónima → la clave del campo
        self.sinonimos = {otra: self.claves[campo] for campo, otras in sinonimos.items() for otra in otras}

    def _lectura(self, texto: str) -> _Lectura:
        return _Lectura(texto, self.claves, self.sinonimos)

    def _lista(self, v: dict, campo: str) -> list[str]:
        return [x.strip() for x in v.get(campo, "").split(",") if x.strip()]

    # ── leer ──
    def leer(self, texto: str, id: str = "") -> Tarea:
        # CRLF (un editor de Windows) se lee como LF; escribir conserva los finales del archivo
        L = self._lectura(texto.replace("\r\n", "\n"))
        v = {campo: L.valores.get(clave, "") for campo, clave in self.claves.items()}
        # solo las claves del formato: de una que no conoce no se lee ningún valor que pueda valer
        conocidas = set(self.claves.values())
        duplicadas = [k for k, ls in L.donde.items()
                      if k in conocidas and len({L.lineas[i].split(":", 1)[1].strip() for i in ls}) > 1]
        pri = v["prioridad"] or "2"
        cuerpo = L.lineas[L.cuerpo_desde:]
        primera = L.secciones[0][1] - L.cuerpo_desde if L.secciones else len(cuerpo)
        conexiones: list[str] = []
        historia: list[Cambio] = []
        for k, (nombre, _) in enumerate(L.secciones):
            for l in L.lineas[L.secciones[k][1] + 1:L.fin_de(k)]:
                if not l.strip():
                    continue
                if nombre == "Conexiones":
                    conexiones.append(l.rstrip())
                else:
                    m = HIST_RE.match(l.strip())
                    historia.append(Cambio(fecha=m.group(1), hora=m.group(2) or "", tipo=m.group(3), texto=m.group(4))
                                    if m else Cambio(tipo="nota", texto=l.strip().lstrip("- ")))
        return Tarea(
            id=id, titulo=v["titulo"], estado=v["estado"] or "activa", quien_la_tiene=v.get("quien_la_tiene", "").lower(),
            cierra_cuando=v.get("cierra_cuando", ""), sobre=self._lista(v, "sobre"), revisada=v.get("revisada", ""),
            prioridad=int(pri) if pri.isdigit() and int(pri) in (0, 1, 2, 3) else 2,
            desde=v.get("desde", ""), clase=v.get("clase", "").lower() or CLASES[0],
            vence=v["vence"], tamano=_tamano(v.get("tamano", "")), espera=v["espera"], dueno=v["dueno"], proyecto=v["proyecto"],
            mundo=v.get("mundo", ""), area=v.get("area", ""),
            etiquetas=self._lista(v, "etiquetas"), origen=v["origen"],
            trabajo=v["trabajo"], creada=v["creada"], cerrada=v["cerrada"], antes=self._lista(v, "antes"), avance=v["avance"],
            impedimento=v.get("impedimento", ""),
            contexto="\n".join(cuerpo[:primera]).strip(), conexiones=conexiones, historia=historia,
            duplicadas=duplicadas,
        )

    # ── escribir ──
    def _valor(self, t: Tarea, campo: str) -> str:
        if campo in LISTAS:
            return ", ".join(getattr(t, campo))
        if campo == "prioridad":
            return str(t.prioridad)
        if campo == "espera":
            # a quién se espera se guarda solo mientras la tarea espera
            return _limpio(t.espera).lstrip("@") if t.estado == "espera" else ""
        if campo == "cerrada":
            return _limpio(t.cerrada) if t.estado in TERMINALES else ""
        if campo == "clase":
            # la de siempre no se escribe: es lo que significa no decirla
            return "" if t.clase == CLASES[0] else _limpio(t.clase)
        return _limpio(getattr(t, campo))

    #: lo que este formato no guarda: cambiarlo es un error, no una pérdida
    NO_GUARDA = ("en_curso",)

    def escribir(self, texto: str, antes: Tarea, despues: Tarea) -> str:
        """El texto con los cambios de `antes` a `despues`, tocando solo lo que cambió."""
        if despues == antes:
            return texto
        for campo in self.NO_GUARDA:
            if getattr(despues, campo) != getattr(antes, campo):
                raise ErrorDeFormato(f"una tarea en su archivo no guarda «{campo}»")
        if "\r\n" in texto and texto.count("\r\n") == texto.count("\n"):
            # todo en CRLF: se edita en LF y vuelve a CRLF entero (si estaba mezclado, queda como estaba)
            return self.escribir(texto.replace("\r\n", "\n"), antes, despues).replace("\n", "\r\n")
        L = self._lectura(texto)
        lineas = list(L.lineas)
        orden = list(self.claves)

        # 1) las secciones del cuerpo, de abajo hacia arriba: así las posiciones de arriba no se mueven
        if despues.historia != antes.historia:
            lineas = self._historia(lineas, L, antes.historia, despues.historia)
        if despues.conexiones != antes.conexiones:
            lineas = self._seccion(lineas, self._lectura("\n".join(lineas)), "Conexiones", despues.conexiones)
        if despues.contexto != antes.contexto:
            lineas = self._contexto(lineas, self._lectura("\n".join(lineas)), despues.contexto)

        # 2) las claves de arriba
        cambiados = [c for c in orden if self._valor(despues, c) != self._valor(antes, c)]
        if cambiados:
            if L.fm is None:
                lineas = ["---", "---", *lineas]
            for campo in cambiados:
                L2 = self._lectura("\n".join(lineas))
                clave, nuevo = self.claves[campo], self._valor(despues, campo)
                if "\n" in nuevo:
                    raise ErrorDeFormato(f"{campo}: un valor de una sola línea")
                donde = L2.donde.get(clave, [])
                if donde and nuevo:
                    # la última es la que vale; las repetidas de antes quedan como estaban. Con el nombre
                    # que ya tenía la línea: un sinónimo sigue siéndolo
                    propia = lineas[donde[-1]].split(":", 1)[0]
                    lineas[donde[-1]] = f"{propia}: {nuevo}"
                elif donde:
                    for i in reversed(donde):
                        del lineas[i]
                elif nuevo:
                    # en su lugar del orden: después de la última clave que va antes que ella
                    previas = [self.claves[c] for c in orden[:orden.index(campo)]]
                    tras = max((L2.donde[c][-1] for c in previas if c in L2.donde), default=L2.fm[0])
                    lineas.insert(tras + 1, f"{clave}: {nuevo}")
        return "\n".join(lineas)

    def nuevo(self, t: Tarea) -> str:
        """El archivo de una tarea que todavía no existe: las claves con valor, en su orden, el contexto y
        las secciones. Es la forma que tienen las que escribía la CLI de tareas."""
        for campo in self.NO_GUARDA:
            if getattr(t, campo) != getattr(Tarea(), campo):
                raise ErrorDeFormato(f"una tarea en su archivo no guarda «{campo}»")
        claves = []
        for campo, clave in self.claves.items():
            valor = self._valor(t, campo)
            if "\n" in valor:
                raise ErrorDeFormato(f"{campo}: un valor de una sola línea")
            if valor:
                claves.append(f"{clave}: {valor}")
        out = ["---", *claves, "---"]
        if t.contexto.strip():
            out += [t.contexto.strip(), ""]
        if t.conexiones:
            out += ["## Conexiones", *t.conexiones, ""]
        if t.historia:
            out += ["## Historia", *(self._linea_historia(c) for c in t.historia)]
        return "\n".join(out).rstrip() + "\n"

    def sobre_lo_que_era(self, texto: str, de: "FormatoArchivo", despues: Tarea) -> str:
        """El archivo de una que se muda, escrito sobre el que tenía (`texto`, en el formato `de`): cambia lo que cambió, y lo que telar no
        conoce (una clave, un comentario, una sección) queda como estaba. Las claves van con el nombre que tienen en este."""
        final = "\r\n" if "\r\n" in texto and texto.count("\r\n") == texto.count("\n") else "\n"
        L = de._lectura(texto.replace(final, "\n"))
        for campo, clave in de.claves.items() if de is not self else ():
            for i in L.donde.get(clave, ()):
                L.lineas[i] = f"{self.claves[campo]}:{L.lineas[i].split(':', 1)[1]}"
        if L.fm is None:
            L.lineas = ["---", "---", *L.lineas]
        era = "\n".join(L.lineas)
        return self.escribir(era, self.leer(era, despues.id), despues).replace("\n", final)

    def _historia(self, lineas: list[str], L: _Lectura, antes: list[Cambio], despues: list[Cambio]) -> list[str]:
        rango = L.seccion("Historia")
        if rango is not None and despues[:len(antes)] == antes:
            # lo común: se agregan líneas al final, después de la última que no está en blanco
            ini, fin = rango
            ultima = max((i for i in range(ini, fin) if lineas[i].strip()), default=ini - 1)
            return lineas[:ultima + 1] + [self._linea_historia(c) for c in despues[len(antes):]] + lineas[ultima + 1:]
        return self._seccion(lineas, L, "Historia", [self._linea_historia(c) for c in despues])

    @staticmethod
    def _linea_historia(c: Cambio) -> str:
        if not c.fecha:
            return f"- {_limpio(c.texto)}"  # una línea a mano, sin fecha ni clase: se lee como una nota
        return f"- {c.fecha}{' ' + c.hora if c.hora else ''} [{c.tipo}] {_limpio(c.texto)}".rstrip()

    def _seccion(self, lineas: list[str], L: _Lectura, nombre: str, contenido: list[str]) -> list[str]:
        """Reescribe una sección entera (o la agrega al final, o la quita si queda vacía)."""
        rango = L.seccion(nombre)
        if rango is None:
            if not contenido:
                return lineas
            final = len(lineas) - (1 if lineas and lineas[-1] == "" else 0)
            # Conexiones va antes de Historia, si Historia ya está
            hist = L.seccion("Historia")
            if nombre == "Conexiones" and hist is not None:
                titulo = hist[0] - 1
                return lineas[:titulo] + [f"## {nombre}", *contenido, ""] + lineas[titulo:]
            separador = [""] if final and lineas[final - 1].strip() else []
            return lineas[:final] + separador + [f"## {nombre}", *contenido] + lineas[final:]
        ini, fin = rango
        # conserva las líneas en blanco del final de la sección (la separación con la siguiente)
        cola = fin
        while cola > ini and not lineas[cola - 1].strip():
            cola -= 1
        if not contenido:
            return lineas[:ini - 1] + lineas[fin:]
        return lineas[:ini] + list(contenido) + lineas[cola:]

    def _contexto(self, lineas: list[str], L: _Lectura, contexto: str) -> list[str]:
        ini = L.cuerpo_desde
        fin = L.secciones[0][1] if L.secciones else len(lineas)
        nuevo = contexto.strip().split("\n") if contexto.strip() else []
        cola = [""] if L.secciones else ([""] if fin == len(lineas) and lineas and lineas[-1] == "" else [])
        return lineas[:ini] + nuevo + (cola if nuevo or L.secciones else []) + lineas[fin:]


class FormatoDeCarpeta(FormatoArchivo):
    """El de una tarea que vive junto a lo suyo (`CLAVES_DE_CARPETA`). Ahí escriben personas, y una carpeta `tareas/` puede
    tener otra cosa: un archivo sin su encabezado no se lee como una tarea sin título, se dice. Su convención pide decir
    quién la tiene: una acción que la mueve lo pone aunque el archivo no lo diga todavía (`dice_quien`)."""

    def leer(self, texto: str, id: str = "") -> Tarea:
        if self._lectura(texto.replace("\r\n", "\n")).fm is None:
            raise ErrorDeFormato("no empieza con el encabezado de una tarea (líneas `clave: valor` entre dos `---`)")
        t = super().leer(texto, id)
        t._pide_quien = True
        return t


# ── la casilla de un documento ──────────────────────────────────────────────────

#: una casilla de lista: la sangría y la viñeta, la marca, y lo demás
_CASILLA = re.compile(r"^(?P<cabeza>\s*[-*+]\s+\[)(?P<marca>.)(?P<cierre>\]\s+)(?P<resto>.*)$")
#: marca → estado (y si está en curso); cualquier otra marca es «hecha»
_MARCAS = {" ": ("activa", False), ">": ("activa", True), "x": ("hecha", False), "X": ("hecha", False),
           "~": ("caduca", False), "-": ("descartada", False)}
_ESCRIBE_MARCA = {"activa": " ", "espera": " ", "algun-dia": " ", "hecha": "x", "caduca": "~", "descartada": "-"}
_ID = re.compile(r"<!--\s*id:\s*([^\s<>]+?)\s*-->", re.I)
#: las marcas `@clave(valor)`, como las escriben los documentos (telar.lectura)
_ARROBA = re.compile(r"\s*(?:->|→)?\s*@(owner|due[nñ]o|responsable|para|deadline|vence|prioridad|priority|hecha|espera)\(([^)]*)\)", re.I)
#: quién, al comienzo: «@Ana Pérez: revisar el NDA»
_QUIEN = re.compile(r"^@([A-ZÁÉÍÓÚÑ][\w.'-]*(?:\s+[A-ZÁÉÍÓÚÑ][\w.'-]*){0,3})\s*:\s+")
#: el otro dialecto, el del proveedor `markdown`: `vence:AAAA-MM-DD`, `espera:@quien`, `!alta`, `#etiqueta`
_VENCE = re.compile(r"(?<![\w-])vence:(\d{4}-\d{2}-\d{2})(?![\w-])")
_ESPERA = re.compile(r"(?<![\w-])espera:(@?[^\s·]+)")
_NIVEL = re.compile(r"(?<![\w-])!(alta|media|baja)(?![\w-])", re.I)
_ETIQUETA = re.compile(r"(?<![\w&#])#([A-Za-zÀ-ɏ][\wÀ-ɏ-]*)")
_PRIO_TXT = {"alta": 1, "media": 2, "baja": 3}
#: campo → la clave con que se escribe, en el dialecto `@clave(valor)`
_ESCRIBE = {"dueno": "owner", "vence": "deadline", "prioridad": "prioridad", "cerrada": "hecha", "espera": "espera"}
_CLAVE_DE = {"owner": "dueno", "dueño": "dueno", "dueno": "dueno", "responsable": "dueno", "para": "dueno",
             "deadline": "vence", "vence": "vence", "prioridad": "prioridad", "priority": "prioridad",
             "hecha": "cerrada", "espera": "espera"}


class FormatoCasilla:
    """Una tarea como casilla de un documento, en una línea:

        - [ ] Revisar el NDA @owner(Ana) @deadline(2026-10-30) @prioridad(P1) <!-- id: T84 -->

    Lee los dos dialectos que usan los documentos: `@clave(valor)` (`@owner`, `@deadline`,
    `@prioridad`, `@hecha`, `@espera`; y «@Nombre:» al comienzo) y el del proveedor `markdown`
    (`vence:`, `espera:`, `!alta`, `#etiqueta`). Escribe al mínimo: un campo que ya está se reescribe en
    su dialecto y en su lugar; uno nuevo se agrega como `@clave(valor)`, antes del identificador.

    Una casilla no guarda un cuerpo largo, ni conexiones, ni de dónde salió: cambiar eso es un error.
    Tampoco guarda la historia, y eso está declarado: la historia de un documento es su git.
    """

    NO_GUARDA = ("contexto", "conexiones", "origen", "trabajo", "proyecto", "mundo", "area", "creada", "avance", "impedimento",
                 "quien_la_tiene", "cierra_cuando", "sobre", "revisada", "desde", "clase")
    IGNORA = ("historia",)

    def leer(self, linea: str, id: str = "") -> Tarea:
        m = _CASILLA.match(linea)
        if not m:
            raise ErrorDeFormato("no es una casilla")
        estado, en_curso = _MARCAS.get(m.group("marca"), ("hecha", False))
        resto = m.group("resto")
        campos: dict[str, str] = {}
        if (i := _ID.search(resto)):
            id = id or i.group(1)
            resto = resto[:i.start()] + resto[i.end():]
        for clave, valor in _ARROBA.findall(resto):
            campo, valor = _CLAVE_DE[clave.lower()], valor.strip()
            # una fecha que no es fecha (una plantilla: «@vence(YYYY-MM-DD)») no es una fecha
            if campo in ("vence", "cerrada") and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", valor):
                continue
            campos.setdefault(campo, valor)
        resto = _ARROBA.sub("", resto)
        if (q := _QUIEN.match(resto.strip())):
            campos.setdefault("dueno", q.group(1))
            resto = resto.strip()[q.end():]
        if (v := _VENCE.search(resto)):
            campos.setdefault("vence", v.group(1))
            resto = resto[:v.start()] + resto[v.end():]
        if (e := _ESPERA.search(resto)):
            campos.setdefault("espera", e.group(1).lstrip("@"))
            resto = resto[:e.start()] + resto[e.end():]
        prioridad = 2
        if (n := _NIVEL.search(resto)):
            prioridad = _PRIO_TXT[n.group(1).lower()]
            resto = resto[:n.start()] + resto[n.end():]
        if "prioridad" in campos and (p := re.fullmatch(r"[Pp]?([0-3])", campos["prioridad"])):
            prioridad = int(p.group(1))
        etiquetas = [x.lower() for x in _ETIQUETA.findall(resto)]
        resto = _ETIQUETA.sub(" ", resto)
        if campos.get("espera") and estado == "activa":
            estado = "espera"
        return Tarea(id=id, titulo=_limpio(resto).strip(" ·-—|").strip(), estado=estado, en_curso=en_curso,
                     prioridad=prioridad, vence=campos.get("vence", ""), espera=campos.get("espera", ""),
                     dueno=campos.get("dueno", ""), cerrada=campos.get("cerrada", ""), etiquetas=etiquetas)

    def escribir(self, linea: str, antes: Tarea, despues: Tarea) -> str:
        for campo in self.NO_GUARDA:
            if getattr(despues, campo) != getattr(antes, campo):
                raise ErrorDeFormato(f"una casilla no guarda «{campo}»: va en el archivo de la tarea")
        if despues.titulo != antes.titulo:
            raise ErrorDeFormato("el texto de una casilla se cambia en su documento")
        m = _CASILLA.match(linea)
        if not m:
            raise ErrorDeFormato("no es una casilla")
        if (despues.estado, despues.en_curso) != (antes.estado, antes.en_curso):
            marca = ">" if despues.en_curso and despues.estado in ("activa", "espera") else _ESCRIBE_MARCA.get(despues.estado, " ")
            if m.group("marca") != marca:
                linea = linea[:m.start("marca")] + marca + linea[m.end("marca"):]
        for campo in ("dueno", "vence", "prioridad", "cerrada", "espera"):
            nuevo, viejo = self._valor(despues, campo), self._valor(antes, campo)
            if nuevo != viejo:
                linea = self._poner(linea, campo, nuevo)
        if despues.etiquetas != antes.etiquetas:
            for e in antes.etiquetas:
                if e not in despues.etiquetas:
                    linea = re.sub(rf"\s*(?<![\w&#])#{re.escape(e)}(?![\wÀ-ɏ-])", "", linea, count=1, flags=re.I)
            for e in despues.etiquetas:
                if e not in antes.etiquetas:
                    linea = self._insertar(linea, f"#{e}")
        return linea

    @staticmethod
    def _valor(t: Tarea, campo: str) -> str:
        if campo == "prioridad":
            return "" if t.prioridad == 2 else f"P{t.prioridad}"
        if campo == "espera":
            # a quién se espera vale solo mientras la tarea espera (como en el archivo propio)
            return _limpio(t.espera).lstrip("@") if t.estado == "espera" else ""
        return _limpio(getattr(t, campo))

    def _poner(self, linea: str, campo: str, valor: str) -> str:
        """El campo con su valor nuevo, en el dialecto y el lugar donde ya estaba; si no estaba, al final."""
        for x in _ARROBA.finditer(linea):
            if _CLAVE_DE[x.group(1).lower()] == campo:
                if not valor:
                    return linea[:x.start()] + linea[x.end():]
                ini, fin = x.span(2)
                return linea[:ini] + valor + linea[fin:]
        otros = {"vence": _VENCE, "espera": _ESPERA}
        if campo in otros and (x := otros[campo].search(linea)):
            if not valor:
                return (linea[:x.start()] + linea[x.end():]).replace("  ", " ")
            return linea[:x.start(1)] + (valor if campo == "vence" else "@" + valor.lstrip("@")) + linea[x.end(1):]
        if campo == "prioridad" and (x := _NIVEL.search(linea)):
            # el dialecto `!alta` no tiene P0: se pasa a `@prioridad(…)`
            txt = {1: "alta", 2: "media", 3: "baja"}.get(int(valor[1:]) if valor else 2, "")
            if txt and valor:
                return linea[:x.start(1)] + txt + linea[x.end(1):]
            linea = (linea[:x.start()] + linea[x.end():]).replace("  ", " ")
            return self._insertar(linea, f"@prioridad({valor})") if valor else linea
        if campo == "dueno":
            m = _CASILLA.match(linea)
            if m and (q := _QUIEN.match(m.group("resto"))):
                ini = m.start("resto")
                if not valor:
                    return linea[:ini] + linea[ini + q.end():]
                return linea[:ini + q.start(1)] + valor + linea[ini + q.end(1):]
        return self._insertar(linea, f"@{_ESCRIBE[campo]}({valor})") if valor else linea

    @staticmethod
    def _insertar(linea: str, ficha: str) -> str:
        """Una ficha nueva antes del identificador (`<!-- id: … -->`), o al final."""
        if (i := _ID.search(linea)):
            antes = linea[:i.start()].rstrip()
            return f"{antes} {ficha} {linea[i.start():]}"
        cuerpo = linea.rstrip()
        return f"{cuerpo} {ficha}" + linea[len(cuerpo):]


ARCHIVO = FormatoArchivo()
DE_CARPETA = FormatoDeCarpeta(CLAVES_DE_CARPETA, {"dueno": ("dueño",), "tamano": ("tamaño",)})
CASILLA = FormatoCasilla()


# ── las acciones ───────────────────────────────────────────────────────────────
#
# Funciones sobre el modelo, sin texto: reciben una tarea y devuelven otra (la de entrada no cambia).
# Cada una deja su línea en la historia. Son las mismas transiciones que la CLI de tareas, con tres
# diferencias a propósito: cerrar lo cerrado o reabrir lo abierto es un error (un doble clic dejaría la
# historia repetida), asignar o editar también dejan su línea, y reagendar no borra la propuesta de un
# agente (`avance`): mover la fecha dice cuándo, no contesta lo que el agente preguntó (17-nov-2026).
# Cerrar, reabrir, esperar, a algún día y responder sí la borran, como siempre. Proponer ya no está: lo que se le pide a
# la persona es una decisión (telar.decisiones) o una tarea suya (`pasar`), y cerrar se cierra, con su prueba.

_ETIQUETA_CIERRE = {"hecha": "hecha", "caduca": "caducó", "descartada": "descartada"}


class ErrorDeAccion(ValueError):
    """La acción no se puede hacer sobre la tarea como está (la precondición no se cumple)."""


class ErrorDePedido(ErrorDeAccion):
    """Lo que se pidió no sirve, esté como esté la tarea: falta algo, o no es uno de los valores que hay (un 422)."""


def _ahora(reloj=None) -> _dt.datetime:
    return reloj() if reloj else _dt.datetime.now()


def _con(t: Tarea, tipo: str, texto: str, nota: str = "", *, hora: bool = True, reloj=None, **cambios) -> Tarea:
    """La tarea con esos cambios y una línea más en la historia; y, si dice quién la tiene, quién la tiene ahora."""
    ahora = _ahora(reloj)
    linea = Cambio(fecha=ahora.date().isoformat(), hora=ahora.strftime("%H:%M") if hora else "", tipo=tipo,
                   texto=_limpio(texto + (f": {nota}" if nota else "")))
    if dice_quien(t) and "quien_la_tiene" not in cambios and {"estado", "espera", "impedimento"} & set(cambios):
        cambios["quien_la_tiene"] = _quien_la_tiene(t, t.model_copy(update=cambios))
    return t.model_copy(update={**cambios, "historia": [*t.historia, linea]})


def dice_quien(t: Tarea) -> bool:
    """Si la tarea dice quién puede moverla, o tiene que decirlo: la de un proyecto (FormatoDeCarpeta) lo dice siempre, y la
    de la carpeta única solo si ya lo decía. Una cerrada no lo dice: se sabe por lo que la cierra, que no se quita."""
    return bool(t.quien_la_tiene or t.cierra_cuando or t._pide_quien)


def _quien_la_tiene(antes: Tarea, t: Tarea) -> str:
    """Quién puede mover la tarea como quedó. Si ni el estado ni lo que espera ni el impedimento cambiaron, quien la tenía;
    si volvió a estar activa, la persona si guarda un impedimento, y un agente si no (lo que ella contesta lo despierta)."""
    if (antes.estado, antes.espera, antes.impedimento) == (t.estado, t.espera, t.impedimento):
        return antes.quien_la_tiene
    if t.estado in TERMINALES:
        return ""
    if t.estado == "algun-dia":
        return "nadie"
    if t.estado == "espera":
        # la que espera a otra tarea no la mueve nadie hasta que esa se cierre
        return "persona" if es_decision(t.espera) else "nadie" if t.espera.startswith("tarea:") else "tercero"
    return "persona" if t.impedimento else "agente"


def cerrar(t: Tarea, como: str = "hecha", nota: str = "", *, reloj=None) -> Tarea:
    """Cerrarla (`como`: hecha, caduca o descartada), con su prueba o su razón en `nota`: un agente la dice siempre.

    Si la deduce y no tiene una fuente directa, empieza por «inferida:» (`Tarea.cierre_inferido`). La propuesta pendiente y la espera se van. Que un agente la diga lo exige telar.servicios.tipos (`exigir_razon`)."""
    if como not in TERMINALES:
        raise ErrorDeAccion(f"cerrar es {', '.join(TERMINALES)}")
    if t.estado in TERMINALES:
        raise ErrorDeAccion(f"{t.id} ya está cerrada ({t.estado})")
    return _con(t, "cierre", _ETIQUETA_CIERRE[como], nota, reloj=reloj, estado=como, en_curso=False,
                cerrada=_ahora(reloj).date().isoformat(), espera="", avance="")


def completar(t: Tarea, nota: str = "", *, reloj=None) -> Tarea:
    """Cerrarla como hecha, con su prueba en `nota` (un agente la dice siempre)."""
    return cerrar(t, "hecha", nota, reloj=reloj)


def confirmar(t: Tarea, nota: str = "", *, reloj=None) -> Tarea:
    """Que un cierre inferido es cierto: se comprobó hoy (`revisada`), con qué en `nota`. No cambia su estado."""
    if not t.cierre_inferido:
        raise ErrorDeAccion(f"{t.id} no tiene un cierre inferido por confirmar")
    return _con(t, REVISADA, "cierre confirmado", nota, reloj=reloj, revisada=_ahora(reloj).date().isoformat())


def reabrir(t: Tarea, nota: str = "", *, reloj=None) -> Tarea:
    """Volver a abrirla: vuelve a estar activa, sin fecha de cierre."""
    if t.estado not in TERMINALES and t.estado != "algun-dia":
        raise ErrorDeAccion(f"{t.id} no está cerrada")
    return _con(t, "mover", "reabierta", nota, reloj=reloj, estado="activa", cerrada="", avance="")


def algun_dia(t: Tarea, nota: str = "", *, reloj=None) -> Tarea:
    if t.estado in TERMINALES:
        raise ErrorDeAccion(f"{t.id} está cerrada: reábrela primero")
    # a quién se esperaba deja de valer: ya no espera a nadie (el archivo solo lo guarda mientras espera). El día en que
    # aparecía, tampoco: algún día es sin fecha para volver
    return _con(t, "mover", "a algún día", nota, reloj=reloj, estado="algun-dia", espera="", avance="", desde="")


def esperar(t: Tarea, quien: str, nota: str = "", *, reloj=None) -> Tarea:
    """Que le toque a otra persona (`quien`); con `quien` vacío, vuelve a ser de la dueña."""
    if t.estado in TERMINALES:
        raise ErrorDeAccion(f"{t.id} está cerrada")
    quien = _limpio(quien).lstrip("@")
    if not quien:
        return _con(t, "espera", "vuelve a ser tuya", nota, reloj=reloj, estado="activa", espera="", avance="")
    return _con(t, "espera", f"espera a {quien}", nota, reloj=reloj, estado="espera", espera=quien, avance="")


def _el_dia(fecha: str, base: _dt.date) -> str:
    """`AAAA-MM-DD`, o `+Nd`, N días desde `base`."""
    if (m := re.fullmatch(r"\+(\d+)d", fecha.strip())):
        return (base + _dt.timedelta(days=int(m.group(1)))).isoformat()
    try:
        return _dt.date.fromisoformat(fecha.strip()).isoformat()
    except ValueError as e:
        raise ErrorDeAccion(f"fecha inválida: {fecha} (AAAA-MM-DD o +Nd)") from e


def posponer(t: Tarea, fecha: str, vence: str = "", nota: str = "", *, reloj=None) -> Tarea:
    """Que no pida atención hasta ese día (`desde`): `AAAA-MM-DD`, o `+Nd` (desde hoy); vacía (o `none`), que la pida desde ya.
    No cambia cuándo vence. Hasta después de que vence no se puede, salvo que se diga también su plazo nuevo en `vence`."""
    if t.estado in TERMINALES:
        raise ErrorDeAccion(f"{t.id} está cerrada")
    hoy = _ahora(reloj).date()
    if fecha.strip().lower() in ("", "none"):
        if vence.strip():
            raise ErrorDePedido("para cambiar solo cuándo vence: reagendar")
        return _con(t, "mover", f"ya no espera al {t.desde} para mostrarse", nota, reloj=reloj, desde="") if t.desde else t
    dia = _el_dia(fecha, hoy)
    plazo = _el_dia(vence, hoy) if vence.strip() else t.vence
    _antes_de_vencer(t.id, dia, plazo)
    # una para hoy o antes ya se muestra: no queda pospuesta
    desde = dia if es_despues(dia, hoy) else ""
    if (desde, plazo) == (t.desde, t.vence) and t.estado != "algun-dia":
        return t
    texto = "; ".join([f"se muestra desde el {dia}" if desde else "se muestra desde ya",
                       *([f"vence {t.vence} → {plazo}" if t.vence else f"vence {plazo}"] if plazo != t.vence else [])])
    return _con(t, "mover", texto, nota, reloj=reloj, desde=desde, vence=plazo,
                estado="activa" if t.estado == "algun-dia" else t.estado)


def el_desde(desde: str, vence: str, id: str = "") -> str:
    """El día en que empieza a pedir atención, revisado: una fecha, y a más tardar la de `vence`; "" si no se dice."""
    if not _limpio(desde):
        return ""
    try:
        dia = _dt.date.fromisoformat(_limpio(desde)).isoformat()
    except ValueError as e:
        raise ErrorDePedido(f"desde: «{_limpio(desde)}» no es una fecha (AAAA-MM-DD)") from e
    _antes_de_vencer(id, dia, vence)
    return dia


def _antes_de_vencer(id: str, desde: str, vence: str) -> None:
    """Una tarea no se esconde más allá de su plazo: correrlo es otra cosa, y se dice."""
    if not vence or desde <= vence:
        return
    cual = f" tarea:{id}" if id else ""
    raise ErrorDePedido(f"no se puede mostrar desde el {desde} si vence el {vence}: a más tardar, ese día"
                        + (f". Si lo que cambió es el plazo, dilo: telar objeto{cual} posponer --params '{{\"fecha\": \"{desde}\", "
                           f"\"vence\": \"<el nuevo>\"}}'" if id else ""))


def reagendar(t: Tarea, fecha: str, nota: str = "", *, reloj=None) -> Tarea:
    """Otra fecha para cuándo vence (para que no pida atención hasta un día, `posponer`): `AAAA-MM-DD`, o `+Nd` (N días desde la fecha que tenía si no pasó, o desde hoy); vacía
    (o `none`), ninguna. La propuesta de un agente (`avance`) sigue esperando: mover la fecha no la contesta.
    (Ninguna marca de propuesta es sobre la fecha misma: si un día la hay, esa sí se daría por contestada.)"""
    if t.estado in TERMINALES:
        raise ErrorDeAccion(f"{t.id} está cerrada")
    hoy = _ahora(reloj).date()
    if fecha.strip().lower() in ("", "none"):
        # sin fecha: deja de vencer
        if not t.vence:
            return t
        return _con(t, "mover", f"{t.vence} → sin fecha", nota, reloj=reloj, vence="")
    nueva = _el_dia(fecha, _dt.date.fromisoformat(t.vence) if t.vence and t.vence >= hoy.isoformat() else hoy)
    texto = f"{t.vence} → {nueva}" if t.vence else f"fecha {nueva}"
    # con un plazo de antes de mostrarse, se muestra ya: nadie la vería a tiempo
    antes = bool(t.desde) and t.desde > nueva
    return _con(t, "mover", texto + (f", y se muestra ya (esperaba al {t.desde})" if antes else ""), nota, reloj=reloj, vence=nueva,
                desde="" if antes else t.desde,
                estado="activa" if t.estado == "algun-dia" else t.estado)


def asignar(t: Tarea, persona: str, *, es_agente: bool | None = None, reloj=None) -> Tarea:
    """Quién la hace: un agente u otra persona; vacío, la persona (es de la dueña del repositorio). Un agente no se la
    deja a la persona así: se la pasa con lo que le impide hacerla (`pasar`)."""
    persona = _limpio(persona)
    if persona == t.dueno:
        return t
    # si es un agente o una persona no se sabe por el nombre: lo dice quien tiene la configuración (`es_agente`), y solo
    # cambia algo en una tarea que dice quién la tiene y que no espera a nadie
    quien = {}
    if persona and dice_quien(t) and t.estado == "activa" and es_agente is not None:
        quien = {"quien_la_tiene": "agente" if es_agente else "persona"}
    # al pasar a otro, lo que impedía hacerla sin la persona ya no es de esta tarea (queda en su historia)
    return _con(t, "edita", f"dueño {persona}" if persona else "sin dueño", reloj=reloj, dueno=persona,
                impedimento="" if persona else t.impedimento, **quien)


def el_impedimento(impedimento: str, detalle: str = "") -> str:
    """El impedimento como se guarda, «pago · transferir desde su cuenta», revisado: la categoría es una de IMPEDIMENTOS y
    el detalle dice cuál. También entero en `impedimento` («pago: transferir…», «pago · transferir…»)."""
    dicho = _limpio(impedimento)
    m = re.match(r"^([\w-]+)(?:\s*[:·]\s*(.*))?$", dicho)
    categoria = m.group(1).lower() if m else ""
    detalle = " · ".join(x for x in ((m.group(2) or "").strip() if m else "", _limpio(detalle)) if x)
    if categoria not in IMPEDIMENTOS:
        raise ErrorDePedido((f"«{dicho}» no es un impedimento" if dicho else "falta el impedimento: por qué la tiene que hacer "
                             "la persona") + ": " + "; ".join(f"{k}, {v}" for k, v in IMPEDIMENTOS.items())
                            + ". Si no es ninguno, la tarea es de quien trabaja; si falta elegir, es una decisión (telar "
                            "decisiones nueva)")
    if not detalle:
        raise ErrorDePedido(f"el impedimento «{categoria}» lleva su detalle: cuál acceso, qué firma, qué pago (así se ve qué "
                            "automatizar)")
    return f"{categoria} · {detalle}"


def pasar(t: Tarea, impedimento: str, detalle: str = "", preparado: str = "", *, dueno: str = "", reloj=None) -> Tarea:
    """Dejársela a la persona, porque hay algo que un agente no puede hacer por ella: el impedimento (acceso, presencia,
    firma, pago, solo-ella o herramienta) y su detalle. `preparado`: lo que queda listo, que va a su contexto."""
    # `dueno`: su nombre, que pone quien tiene la configuración. Solo en la que dice quién la tiene, que la leen varios:
    # en las demás, sin dueño es de la persona
    if t.estado in TERMINALES:
        raise ErrorDeAccion(f"{t.id} está cerrada")
    cual = el_impedimento(impedimento, detalle)
    contexto = "\n\n".join(x for x in (t.contexto.strip(), f"Preparado: {preparado.strip()}" if preparado.strip() else "") if x)
    return _con(t, "pasada", f"a la persona, por {cual}", reloj=reloj, dueno=_limpio(dueno) if dice_quien(t) else "",
                estado="activa", espera="", avance="", impedimento=cual, contexto=contexto)


def _espera_otra_cosa(t: Tarea) -> bool:
    return t.estado == "espera" and bool(t.espera) and not es_decision(t.espera)


def revisar(t: Tarea, desenlace: str = "", texto: str = "", vuelve: str = "", decision: str = "", *, reloj=None) -> Tarea:
    """Que se revisó hoy, y en qué terminó: `avanzo` (texto: qué avanzó), `nada` (texto: por qué no hay nada que hacer hoy; vuelve: qué día vuelve a haberlo) o `decision` (decision: la dirección de la que se le planteó a la persona)."""
    # sin un desenlace no es una revisión: se rechaza y no queda nada escrito. No cambia el estado de la tarea ni la saca de la
    # revisión de mañana. Que la decisión exista y espere lo mira quien tiene las decisiones (telar.servicios.tipos)
    dicho, texto, vuelve, decision = _limpio(desenlace).lower(), _limpio(texto), _limpio(vuelve), _limpio(decision)
    if dicho not in DESENLACES:
        raise ErrorDePedido((f"«{dicho}» no es un desenlace" if dicho else "falta el desenlace") + ": avanzo (texto: qué avanzó), "
                            "nada (texto: por qué no hay nada que hacer hoy; vuelve: AAAA-MM-DD) o decision (decision: su dirección)")
    if t.estado in TERMINALES:
        raise ErrorDeAccion(f"{t.id} está cerrada ({t.estado}): cómo se cerró ya es su desenlace")
    ahora = _ahora(reloj)
    if dicho != "decision" and not texto:
        raise ErrorDePedido("falta el texto: " + ("qué avanzó" if dicho == "avanzo" else "por qué no hay nada que hacer hoy"))
    if dicho != "nada" and vuelve:
        raise ErrorDePedido("`vuelve` es de «nada»: qué día vuelve a haber algo que hacer")
    if dicho != "decision" and decision:
        raise ErrorDePedido("`decision` va con el desenlace «decision»")
    if dicho == "nada":
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", vuelve):
            raise ErrorDePedido("nada lleva `vuelve`: qué día vuelve a haber algo que hacer, AAAA-MM-DD" + (f" («{vuelve}» no lo es)" if vuelve else ""))
        vuelve = _fecha_iso(vuelve)
        if vuelve <= ahora.date().isoformat():
            raise ErrorDePedido(f"vuelve: {vuelve} no es después de hoy. Si hoy hay algo que hacer, hazlo y di qué avanzó")
    if dicho == "decision" and not es_decision(decision):
        raise ErrorDePedido("falta la decisión: su dirección, la que da telar decisiones nueva (pregunta:<repo>/<id>)"
                            + (f"; «{decision}» no lo es" if decision else ""))
    r = Revision(cuando=ahora.strftime("%Y-%m-%dT%H:%M"), desenlace=dicho, texto=texto, vuelve=vuelve, decision=decision)
    u = t.ultima_revision
    if dicho == "decision" and u is not None and (u.decision, u.cuando[:10]) == (decision, r.cuando[:10]):
        return t  # ya quedó al plantearla (`plantear`)
    return _con(t, REVISION, linea_de_revision(r), reloj=reloj, revisada=ahora.date().isoformat())


def plantear(t: Tarea, decision: str, asunto: str = "", revisa: bool = False, *, reloj=None) -> Tarea:
    """Una decisión de la persona cuelga de ella (telar.decisiones): queda esperándola. Si ya esperaba a otra persona, la
    sigue esperando y solo lo anota. `revisa`: la planteó un agente sobre una que tenía él, y eso ya es haberla revisado."""
    if t.estado in TERMINALES:
        raise ErrorDeAccion(f"{t.id} está cerrada")
    cambios = {} if _espera_otra_cosa(t) or t.decision_que_espera else {"estado": "espera", "espera": decision}
    hecha = _con(t, "decision", f"espera una decisión: {_limpio(asunto)} · {decision}", reloj=reloj, avance="", **cambios)
    return revisar(hecha, "decision", decision=decision, reloj=reloj) if revisa else hecha


def _sigue(t: Tarea, sigue: str) -> dict:
    """Cómo queda al resolverse una de sus decisiones: esperando otra que le quede (`sigue`), o activa. Una cerrada, o que
    espera a otra persona, no cambia."""
    if not t.decision_que_espera:
        return {}
    return {"estado": "espera", "espera": sigue} if sigue else {"estado": "activa", "espera": ""}


def decidida(t: Tarea, decision: str, respuesta: str, sigue: str = "", *, reloj=None) -> Tarea:
    """La respuesta a una de sus decisiones, en su historia: qué se eligió, quién y cuál decisión."""
    return _con(t, "respuesta", f"{_limpio(respuesta)} · {decision}", reloj=reloj, **_sigue(t, sigue))


def sin_decision(t: Tarea, decision: str, porque: str, sigue: str = "", *, reloj=None) -> Tarea:
    """Una de sus decisiones se retiró o venció: deja de esperarla."""
    return _con(t, "decision", f"{_limpio(porque)} · {decision}", reloj=reloj, **_sigue(t, sigue))


def anotada(t: Tarea, decision: str, dicho: str, sigue: str = "", *, reloj=None) -> Tarea:
    """Una de sus decisiones se resolvió conversando, y el agente la anotó: qué opción y con qué palabras. La marca es del
    agente (`decision`), no una `respuesta` de la persona: nada que mire lo que ella contestó la cuenta como tal."""
    return _con(t, "decision", f"{_limpio(dicho)} · {decision}", reloj=reloj, **_sigue(t, sigue))


def vuelve(t: Tarea, cerrada: str, como: str = "", *, reloj=None) -> Tarea:
    """La que esperaba a otra tarea (`espera: tarea:<id>`), que se cerró: vuelve a estar activa, y su historia dice por qué.
    `cerrada`: la dirección de la que se cerró, que puede ser otra que la que dice `espera` si esa se mudó (`antes`).
    Quién la tiene, como al contestar una decisión: la persona si guarda un impedimento, y un agente si no (si su dueño es
    otra persona del equipo, ella: lo pone el servicio, que sabe quién es quién, telar.servicios.tipos.con_lo_de_aqui)."""
    if t.estado != "espera" or not t.espera.startswith("tarea:"):
        return t
    cual = cerrada if cerrada == t.espera else f"{cerrada} (la que esperaba como {t.espera})"
    return _con(t, "espera", f"vuelve: se cerró {cual}" + (f" ({_limpio(como)})" if _limpio(como) else ""), reloj=reloj,
                estado="activa", espera="", avance="")


def feedback(t: Tarea, texto: str, *, reloj=None) -> Tarea:
    """Lo que la persona dice de algo que un agente le hizo (telar.hecho). Ni una respuesta que espere al agente ni una nota de él."""
    return _con(t, "feedback", texto, reloj=reloj)


def anotar(t: Tarea, texto: str, *, reloj=None) -> Tarea:
    if not _limpio(texto):
        raise ErrorDeAccion("la nota está vacía")
    return _con(t, "nota", texto, reloj=reloj)


def responder(t: Tarea, texto: str, *, reloj=None) -> Tarea:
    """La respuesta de la persona a una propuesta de antes (`avance`): queda en la historia y la propuesta deja de estar
    pendiente."""
    return _con(t, "respuesta", texto, reloj=reloj, avance="")


def editar(t: Tarea, *, reloj=None, **campos) -> Tarea:
    """Cambiar campos sueltos (título, prioridad, mundo, proyecto, etiquetas…), con su línea en la historia."""
    permitidos = {"titulo", "prioridad", "mundo", "proyecto", "origen", "trabajo", "etiquetas", "contexto", "tamano",
                  "cierra_cuando", "sobre", "revisada", "quien_la_tiene", "desde", "clase"}
    raros = set(campos) - permitidos
    if raros:
        raise ErrorDeAccion(f"editar no cambia {', '.join(sorted(raros))}: para eso hay una acción")
    if isinstance(campos.get("prioridad"), str):
        # escrita: «P1» o «1» (lo que manda la ficha)
        m = re.fullmatch(r"\s*[Pp]?([0-3])\s*", campos["prioridad"])
        if not m:
            raise ErrorDeAccion(f"prioridad «{campos['prioridad']}»: va de P0 (la más alta) a P3")
        campos["prioridad"] = int(m.group(1))
    if "tamano" in campos:
        if _limpio(campos["tamano"]) and _tamano(campos["tamano"]) not in TAMANOS:
            raise ErrorDeAccion(f"tamaño «{campos['tamano']}»: es rapida o larga")
        campos["tamano"] = _tamano(campos["tamano"])
    if "sobre" in campos:
        campos["sobre"] = las_referencias(campos["sobre"])
    if _limpio(campos.get("revisada")):
        campos["revisada"] = _fecha_iso(campos["revisada"])
    if "cierra_cuando" in campos:
        campos["cierra_cuando"] = _limpio(campos["cierra_cuando"])
    if "desde" in campos:
        campos["desde"] = el_desde(campos["desde"], t.vence, t.id)
    if "clase" in campos:
        campos["clase"] = la_clase(campos["clase"])
    if "quien_la_tiene" in campos:
        # decirlo en la que no lo decía, o corregirlo; que la tenga otro porque pasó algo es de esa acción (esperar, pasar…)
        quien = campos["quien_la_tiene"] = _limpio(campos["quien_la_tiene"]).lower()
        if t.estado in TERMINALES:
            raise ErrorDeAccion(f"{t.id} está cerrada: no la tiene nadie")
        if quien not in QUIENES:
            raise ErrorDeAccion(f"«{quien}» no dice quién la tiene: {', '.join(QUIENES)}")
        if t.estado not in ESTADOS_DE[quien]:
            raise ErrorDeAccion(f"{t.id} está «{t.estado}», y si la tiene «{quien}» está {' o '.join(ESTADOS_DE[quien])}: "
                                "cámbiale antes el estado (esperar, algun_dia, reabrir)")
    if "mundo" in campos:
        # el mundo reemplaza al área de antes: lo que diga el archivo en `area:` se va con él
        campos = {**campos, "mundo": _limpio(campos["mundo"]), "area": ""}
    cambios = {k: v for k, v in campos.items() if getattr(t, k) != v}
    if "prioridad" in campos and "prioridad" not in cambios and _puede_subir(t):
        # la misma que ya decía, dicha a propósito: desde ahora es una prioridad escrita, y no sube sola (telar.se_acerca)
        cambios["prioridad"] = campos["prioridad"]
    if not cambios:
        return t
    return _con(t, "edita", ", ".join(sorted({"mundo" if k == "area" else k for k in cambios})), reloj=reloj, **cambios)


def del_area(t: Tarea, mundo: str) -> Tarea:
    """La tarea de antes (`area:`) con su `mundo:`, que ya se sabe cuál es (telar.mundos.migrar_tareas). Es la misma tarea
    escrita de otra forma: no deja línea en su historia."""
    return t.model_copy(update={"mundo": _limpio(mundo), "area": ""})


def secuela(t: Tarea, texto: str, *, reloj=None) -> Tarea:
    """Lo que se hizo con lo que el cierre dejó por hacer (avisar, archivar, la tarea que sigue)."""
    if not _limpio(texto):
        raise ErrorDeAccion("la secuela está vacía")
    return _con(t, "secuela", texto, reloj=reloj)


def conectar(t: Tarea, tipo: str, destino: str, porque: str, *, reloj=None) -> Tarea:
    """Una arista del grafo en `## Conexiones`: «- `tipo` destino · por qué». `destino` es el enlace ya
    escrito (`[T228](T228.md)`). La conexión es su propio registro: no deja línea en la historia."""
    if not re.fullmatch(r"[\w-]+", tipo or ""):
        raise ErrorDeAccion("el tipo de una conexión es una palabra")
    if not _limpio(destino) or not _limpio(porque):
        raise ErrorDeAccion("una conexión lleva destino y por qué")
    linea = f"- `{tipo}` {_limpio(destino)} · {_limpio(porque)}"
    return t.model_copy(update={"conexiones": [*t.conexiones, linea]})


#: con qué letra empiezan los identificadores que se les dan a las tareas nuevas (T1, T2… T344)
PREFIJO = "T"
#: el de una tarea que vive junto a lo suyo: el prefijo de su carpeta y cuatro cifras hexadecimales (`far-3f9a`)
FORMA_CON_PREFIJO = re.compile(r"[a-z]{2,5}-[0-9a-f]{4}")
#: un identificador de tarea como los que se dan (`PREFIJO` y un número, o el prefijo de su carpeta): con él se reconoce una
#: tarea nombrada en un texto («T620: …», telar.ordenes.pendientes, una casilla que copia una tarea)
CODIGO = re.compile(rf"{re.escape(PREFIJO)}\d+|(?<![\w-]){FORMA_CON_PREFIJO.pattern}(?![\w-])")


def _fecha_iso(fecha: str) -> str:
    try:
        return _dt.date.fromisoformat(str(fecha).strip()).isoformat()
    except ValueError as e:
        raise ErrorDeAccion(f"fecha inválida: {fecha} (AAAA-MM-DD)") from e


def la_clase(clase: str) -> str:
    """De qué nace una tarea, revisado; vacía, la que vale sin decirla."""
    dicha = _limpio(clase).lower() or CLASES[0]
    if dicha not in CLASES:
        raise ErrorDePedido(f"«{dicha}» no es una clase de tarea: contingencia (nace de algo que ocurrió o se rompió) o cadencia "
                            "(nace del ritmo del proyecto: preparar una sesión, cerrar un hito)")
    return dicha


def desde_de_antes(desde: str) -> bool:
    """Si ese `desde` es el de antes, que decía de dónde salió la tarea («email», «la minuta del martes») y hoy se llama
    `salio_de`: todo lo que no parece una fecha."""
    return bool(_limpio(desde)) and not re.match(r"\+?\d", _limpio(desde))


def las_referencias(sobre) -> list[str]:
    """Las referencias de `sobre`, de una lista o de un texto separado por comas, sin repetir. La coma las separa en el
    archivo: la de una URL se escribe `%2C`, y otra referencia no la lleva."""
    if not isinstance(sobre, (list, tuple)):
        sobre = str(sobre or "").split(",")
    salida = []
    for x in map(_limpio, sobre):
        x = x.replace(",", "%2C") if "://" in x else x
        if "," in x:
            raise ErrorDePedido(f"sobre: «{x}» lleva una coma, que es lo que separa una referencia de otra")
        if x and x not in salida:
            salida.append(x)
    return salida


def _puede_subir(t: Tarea) -> bool:
    """Si su prioridad puede subir sola: nadie la escribió, y cuelga de algo con fecha."""
    from telar import se_acerca

    return bool(se_acerca.que_nombra(t))


def nueva(titulo: str, *, contexto: str = "", estado: str = "activa", prioridad: int = 2, vence: str = "", tamano: str = "",
          dueno: str = "", proyecto: str = "", mundo: str = "", etiquetas: list[str] | tuple = (),
          origen: str = "", trabajo: str = "", desde: str = "", impedimento: str = "", quien_la_tiene: str = "",
          cierra_cuando: str = "", sobre: list[str] | tuple | str = (), espera: str = "", clase: str = "", salio_de: str = "",
          reloj=None) -> Tarea:
    """Una tarea que todavía no existe, sin identificador: se lo da quien la escribe (Carpeta.crear).
    `salio_de` dice de dónde salió (email, minuta…), y queda en la historia; sin él, «a mano». `desde`: el día en que empieza
    a pedir atención (hasta entonces no sale en las listas de trabajo), a más tardar el que vence; uno que no parece una fecha es el
    `salio_de` de antes (`desde_de_antes`). `clase`: de qué nace, contingencia o cadencia. `impedimento`: por qué la tiene
    que hacer la persona («pago: transferir desde su cuenta»); con él no lleva dueño, salvo que diga `quien_la_tiene:
    persona`: ahí el dueño es ella. `cierra_cuando`: el hecho que la completa. `sobre`: de qué trata (las_referencias).
    `espera`: a quién espera, si nace esperando."""
    titulo = _limpio(titulo)
    if not titulo:
        raise ErrorDeAccion("una tarea lleva título")
    espera = _limpio(espera).lstrip("@")
    if es_decision(espera):
        raise ErrorDePedido("una decisión se plantea sobre la tarea, cuando ya existe: telar decisiones nueva … --sobre tarea:<id>")
    if espera and estado == "algun-dia":
        raise ErrorDeAccion("una tarea que espera a alguien no es de algún día")
    if estado not in ("activa", "algun-dia"):
        raise ErrorDeAccion("una tarea nueva está activa o es de algún día (o espera a alguien: di a quién en `espera`)")
    if prioridad not in (0, 1, 2, 3):
        raise ErrorDeAccion("la prioridad va de 0 a 3")
    if vence:
        try:
            vence = _dt.date.fromisoformat(vence.strip()).isoformat()
        except ValueError as e:
            raise ErrorDeAccion(f"fecha inválida: {vence} (AAAA-MM-DD)") from e
    if desde_de_antes(desde):
        salio_de, desde = salio_de or desde, ""
    desde = el_desde(desde, vence)
    if desde and estado == "algun-dia":
        raise ErrorDePedido("una tarea de algún día no tiene un día en que aparecer: o lleva `desde`, o es de algún día")
    if _limpio(tamano) and _tamano(tamano) not in TAMANOS:
        raise ErrorDeAccion(f"tamaño «{tamano}»: es rapida o larga")
    if _limpio(impedimento):
        impedimento = el_impedimento(impedimento)
        if _limpio(dueno) and quien_la_tiene != "persona":
            raise ErrorDePedido(f"un impedimento es de una tarea de la persona, y esta es de {_limpio(dueno)}")
    quien_la_tiene = _limpio(quien_la_tiene).lower()
    if quien_la_tiene and quien_la_tiene not in QUIENES:
        raise ErrorDePedido(f"«{quien_la_tiene}» no dice quién la tiene: {', '.join(QUIENES)}")
    hoy = _ahora(reloj).date().isoformat()
    origen_txt = f"desde {_limpio(salio_de)}" if _limpio(salio_de) and _limpio(salio_de) != "manual" else "a mano"
    return Tarea(titulo=titulo, contexto=contexto.strip(), prioridad=prioridad, desde=desde, vence=vence, clase=la_clase(clase),
                 tamano=_tamano(tamano),
                 dueno=_limpio(dueno), proyecto=_limpio(proyecto), mundo=_limpio(mundo),
                 etiquetas=[_limpio(e) for e in etiquetas if _limpio(e)], origen=_limpio(origen),
                 trabajo=_limpio(trabajo), creada=hoy, impedimento=_limpio(impedimento), quien_la_tiene=quien_la_tiene,
                 cierra_cuando=_limpio(cierra_cuando), sobre=las_referencias(sobre),
                 **({"estado": "espera", "espera": espera} if espera else {"estado": estado}),
                 historia=[Cambio(fecha=hoy, tipo="creada", texto=origen_txt),
                           *([Cambio(fecha=hoy, tipo="espera", texto=f"espera a {espera}")] if espera else [])])


ACCIONES = {"completar": completar, "cerrar": cerrar, "confirmar": confirmar, "reabrir": reabrir, "algun_dia": algun_dia,
            "esperar": esperar, "posponer": posponer, "reagendar": reagendar, "asignar": asignar, "anotar": anotar,
            "revisar": revisar, "pasar": pasar, "responder": responder, "editar": editar, "secuela": secuela, "conectar": conectar}

#: las que corre telar cuando a una decisión que cuelga de la tarea le pasa algo (telar.decisiones), cuando la persona
#: comenta lo hecho (telar.hecho), o cuando se cierra la tarea que esperaba (`vuelve`): no se ofrecen
INTERNAS = {"plantear": plantear, "decidida": decidida, "anotada": anotada, "sin_decision": sin_decision, "feedback": feedback,
            "vuelve": vuelve}

#: lo que reemplazó a `proponer`, por lo que se proponía
YA_NO_SE_PROPONE = ("proponer ya no está: una tarea no lleva propuestas adentro. Lo que la persona tiene que elegir es una decisión "
                    "sobre la tarea (telar decisiones nueva … --sobre tarea:{id}); lo que solo ella puede hacer es una tarea "
                    "suya, con su impedimento (telar objeto tarea:{id} pasar --params '{{\"impedimento\": \"pago\", "
                    "\"detalle\": \"…\", \"preparado\": \"…\"}}'); y cerrarla no se propone: ciérrala con su prueba (telar objeto "
                    "tarea:{id} cerrar --params '{{\"como\": \"hecha\", \"nota\": \"prueba: <con qué se sabe>\"}}')")
