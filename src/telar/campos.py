"""Los campos editables (docs/propuestas/campos-editables.md): qué campos de un objeto se cambian, con qué valores y
dónde se escriben; escribirlos con versión, y el commit de solo ese archivo cuando se cierra la ventana de deshacer.

    from telar import campos
    campos.leer({"estado": {"tipo": "lista", "valores": ["idea", "en curso"]}}, "arquetipos.x.campos")
    editables, version = campos.de_unidad(ctx, "operacion/iniciativas/faro")
    campos.cambiar_unidad(ctx, "operacion/iniciativas/faro", "estado", "en pausa", version)

**La declaración** la hace el tipo de objeto, no cada pantalla, en una sola forma (`Campo`), que se lee igual de:

- el perfil, por arquetipo (`arquetipos.<a>.campos`, telar.perfil): los proyectos y las iniciativas;
- `[iniciativas]` de la configuración: el `estado` de una iniciativa, sin declarar nada más (`de_iniciativas`);
- `.telar/productos.yaml` (`ideas.campos`, telar.productos): los campos de una idea;
- el manifiesto de un módulo (`[objetos.<tipo>.campos.<campo>]`, con `escribir = "<consulta>"`).

Un campo dice su `tipo` (lista, persona, fecha, texto, numero, referencia), sus `valores` (los de una lista, con su
nombre y su clase; las personas que se ofrecen; los de una referencia son las unidades a que apunta, `a`, o los
programas: telar.programas, y se resuelven con `referencia`), si se puede dejar vacío (`vacio`: cómo se lee sin valor), `en` (dónde vive:
`{frontmatter:x}`, la clave de su frontmatter, de fábrica la del nombre del campo; `{campo:X}`, la celda de su tabla de
campos, que recibe la fila `X` al escribirlo si no la tiene: la fila X de las tablas que declara su arquetipo, como la
lee la ficha, telar.lectura.tablas_de_campos) y, si otra fuente lo manda, `manda` (se ve y no se cambia: el globo dice por qué). Solo se cambia lo que sale de
un solo lugar: lo que sale de la ruta (`{ruta:-2}`) o de una plantilla se ve, no se cambia. `{ruta:N}` es la parte N
de la carpeta de la unidad, contada desde su repositorio (-1 es la última, `partes_de`): se lee al leer la unidad, y en
una lista vale como el valor que dice (su valor, su nombre o un sinónimo: la carpeta `riego` se lee «Norte» con
`sinonimos: { riego: Norte }`), así que se filtra y se agrupa como cualquier otro. Una lista `abierta` ofrece
además lo que ya se usa en ese campo y deja escribir uno nuevo. En un perfil, los `valores` pueden salir de un archivo de
su repositorio (`{ de: ruta, lista: clave }`, telar.vocabularios).

**Los que salen de otra declaración** son campos como los demás, sin nada propio más adelante: las `areas` de un perfil son
un campo `area` en sus arquetipos, y en los de ningún otro perfil (`de_areas`: una lista abierta, en el frontmatter, con esas opciones), el
vocabulario de `[iniciativas]` es el `estado` de una iniciativa (`de_iniciativas`). Un arquetipo que declara uno con esa
clave (o en esa misma línea) manda.

**La prioridad** (`PRIORIDAD`) la tiene toda unidad que se lista, sin que nadie la declare: `prioridad:` en su documento,
con los niveles de un hilo (alta, media, baja, o ninguna). Se escribe con la palabra, que se entiende al leer el archivo, y
se lee también con el número del hilo (`1`, `2`, `3`). No es la de una tarea (P0 a P3), que vive en el archivo de la tarea
y no pasa por aquí. Un arquetipo la declara a su manera, como cualquier otro, o la apaga con `prioridad: false`
(`apagados`): así se apaga también cualquier otro de los que salen de otra declaración.

**Lo que entrega telar** (`editable`): cada campo con su tipo, sus valores ya resueltos (las personas, con las que ya se
usan en ese campo y las que conoce telar), su `valor` de ahora y, si no se puede cambiar, `solo_lectura` con el porqué.
Y la `version` del documento (la huella de telar.tipos.carpeta), para no pisar a otro.

**Escribir** (`cambiar_unidad`) toca una línea del frontmatter (telar.frontmatter) o una celda, y nada más del
documento; con la versión que se leyó (si cambió, 409 con lo que dice ahora y de quién), un candado entre procesos y la
escritura atómica de telar.vinetas. El archivo se escribe al tiro. El commit, de ese archivo y nada más, **espera a que
se cierre la ventana de deshacer** (`ESPERA`): cada cambio del mismo archivo antes de eso la reinicia, así que varios
cambios seguidos son un commit; y si dentro de la ventana todo vuelve a como estaba (deshacer), el archivo queda byte a
byte como antes y no hay commit. Se sube después del commit solo donde telar ya sube solo: el repositorio de la raíz, o
uno de `[repos]` con `subir = true`; en los demás (el de un equipo, con un árbol que comparten varios) queda commiteado
en esta máquina y lo sube la próxima sincronización. Si la subida choca, queda anotado (`subidas`) y la franja de la
página lo dice hasta que la persona lo da por visto.

**Un campo que manda afuera** (`al_cambiar`, docs/perfil.md): su orden corre antes de escribir, sin shell, en el
repositorio del documento (`correr_al_cambiar`); si no sale bien (falla, no está o no contesta en `ESPERA_ORDEN`), el
documento no cambia y el porqué es lo último que dijo (502, o 504). Así la otra fuente (un CRM) se entera en el mismo
gesto; bajarla al documento es del programa que la sincroniza.

**Un campo en capas** (`capas`, telar.capas): vacío, vale lo que dice otro de su arquetipo. Lo que se entrega como su `valor` es
lo que rige, y lo escrito en él va en `capas.mano`; cambiarlo escribe eso, y nada más.

**Declararlos** desde la página o con `telar campos`, sin abrir el perfil: telar.perfil_campos.
"""

from __future__ import annotations

import contextlib
import json
import re
import threading
from dataclasses import dataclass, field, replace
from datetime import date
from pathlib import Path

__all__ = ["TIPOS", "Opcion", "Campo", "ErrorDeCampos", "leer", "de_iniciativas", "clase_de", "valor_de", "editable",
           "de_unidad", "cambiar_unidad", "por_tipo", "commit_de", "subidas", "visto", "ESPERA"]

TIPOS = ("lista", "persona", "fecha", "texto", "numero", "referencia")
#: los que se eligen de una lista cerrada: la de sus `valores`, o la de las unidades a que apunta (`referencia`)
CERRADOS = ("lista", "referencia")
#: lo que puede llevar la declaración de un campo
CLAVES = {"tipo", "nombre", "plural", "valores", "sinonimos", "vacio", "en", "manda", "min", "max", "entero", "unidad",
          "largo", "desde", "escribir", "a", "vacios", "columna", "al_cambiar", "abierta", "capas", "de_sus_tareas"}
#: dónde va la columna de un campo, de fábrica (`columna`): antes del nombre (en la lista y la tabla de proyectos), o
#: después de él (en toda vista que la tenga)
COLUMNAS = ("antes", "despues")
#: los marcadores de la orden que se corre al cambiar un campo (`al_cambiar`), además de `{frontmatter:x}`
MARCADORES_ORDEN = ("valor", "antes", "campo", "documento", "carpeta")
#: cuánto espera telar a la orden de `al_cambiar` (segundos): pasado eso, no se guarda. Menos que lo que espera la
#: página a que telar conteste (20 s, pagina/src/cli.ts, `cambiarCampo`)
ESPERA_ORDEN = 15.0
#: cuánto espera el commit después del último cambio de un archivo (segundos): los 8 de la ventana de deshacer de la
#: página, más lo que tarda en llegar un deshacer que se apretó al final
ESPERA = 10.0
#: lo más largo de un texto o una persona, si el campo no dice su `largo`
LARGO = 200
#: lo más largo que se ofrece como persona de lo que ya se usa en un campo: más que eso es una explicación, no un nombre
LARGO_PERSONA = 60
#: lo más largo de un valor nuevo de una lista abierta, si el campo no dice su `largo`: es un nombre, no una explicación
LARGO_VALOR = 60
#: las clases de estado (telar.iniciativas.CLASES): cómo se dibuja cada valor de una lista de estados
CLASES = ("idea", "preparacion", "curso", "pausa", "terminada", "descartada")


class ErrorDeCampos(ValueError):
    """La declaración de un campo no se entiende."""


class ClaveDesconocida(ErrorDeCampos):
    """Una declaración con una clave que este telar no conoce: la de uno más nuevo, o una mal escrita."""


@dataclass(frozen=True, slots=True)
class Opcion:
    """Un valor de una lista (o una persona que se ofrece): lo que se escribe, lo que se lee y su clase (la señal)."""

    valor: str
    nombre: str = ""
    clase: str = ""


@dataclass(frozen=True, slots=True)
class Campo:
    """Un campo que se puede cambiar, como lo declara su tipo de objeto (la forma de arriba)."""

    clave: str
    tipo: str = "texto"
    #: su etiqueta, en minúscula («próximo paso»); sin ella, la clave
    nombre: str = ""
    #: en qué se busca en su editor, en plural («estados», «personas»)
    plural: str = ""
    valores: tuple[Opcion, ...] = ()
    #: (lo escrito, el valor al que vale): «activo» → «en curso»
    sinonimos: tuple[tuple[str, str], ...] = ()
    #: cómo se lee sin valor («sin responsable»); con esto se puede quitar, sin esto es obligatorio
    vacio: str = ""
    #: dónde vive: `{frontmatter:x}` o `{campo:X}` (se cambian), u otra cosa (se ve: `{ruta:-2}`). "" es
    #: `{frontmatter:<clave>}`
    en: str = ""
    #: otra fuente lo manda («pmo»): se ve, no se cambia
    manda: str = ""
    min: float | None = None
    max: float | None = None
    entero: bool = False
    unidad: str = ""
    #: texto: cuántas letras, como mucho (0: LARGO)
    largo: int = 0
    #: la clave del frontmatter que anota el día del cambio (`estado_desde`), si se anota
    desde: str = ""
    #: de un módulo: la consulta que lo escribe (sin ella, el campo de un módulo es de solo lectura)
    escribir: str = ""
    #: de una referencia: los arquetipos de las unidades a que apunta; vacío, los programas (telar.programas)
    a: tuple[str, ...] = ()
    #: lo escrito que cuenta como sin valor («Por asignar», «—»): se lee como vacío
    vacios: tuple[str, ...] = ()
    #: su columna se ve de fábrica, y dónde: "antes" (del nombre, en la lista y la tabla de proyectos) o "despues" (en toda
    #: vista que la tenga); "" no se ve de fábrica
    columna: str = ""
    #: la orden que se corre al cambiarlo, antes de escribir (una lista de palabras, con sus marcadores): si falla, no
    #: se escribe. La otra fuente que manda el dato (un CRM) se entera en el mismo gesto
    al_cambiar: tuple[str, ...] = ()
    #: de una lista: ofrece además lo que ya se usa en ese campo, y se puede escribir uno que no está
    abierta: bool = False
    #: si sus `valores` salen de un archivo del repositorio, de cuál (telar.vocabularios.Fuente). Si ese archivo no se lee, no
    #: tiene valores y no se cambia
    fuente: object = None
    #: los campos de su arquetipo de los que sale su valor cuando este está vacío, en orden (telar.capas)
    capas: tuple[str, ...] = ()
    #: de qué campo es capa este, si lo es (lo pone telar.capas.revisar): no se cambia por su cuenta
    capa_de: str = ""
    #: una persona: la heredan las tareas de la unidad que no dicen de quién son
    de_sus_tareas: bool = False

    @property
    def alias(self) -> tuple[tuple[str, str], ...]:
        """Todos sus sinónimos: los que declara, que mandan, y los que dice el archivo de sus valores."""
        return (*self.sinonimos, *(self.fuente.sinonimos if self.fuente is not None else ()))

    @property
    def parte(self) -> int | None:
        """La parte de la carpeta de donde sale (`{ruta:-2}` → -2); None si vive en otra parte."""
        m = re.fullmatch(r"\{\s*ruta\s*:\s*(-?\d+)\s*\}", self.en.strip())
        return int(m.group(1)) if m else None

    @property
    def donde(self) -> tuple[str, str]:
        """(dónde vive, su clave): ("frontmatter", "estado"), ("campo", "Estado"), o ("otro", lo declarado)."""
        en = self.en.strip() or f"{{frontmatter:{self.clave}}}"
        m = re.fullmatch(r"\{\s*(frontmatter|campo)\s*:\s*([^{}]+?)\s*\}", en)
        return (m.group(1), m.group(2)) if m else ("otro", en)


# ── la declaración ────────────────────────────────────────────────────────────────────────────────────────────────

def _texto(v, contexto: str) -> str:
    if v is None:
        return ""
    if isinstance(v, bool) or not isinstance(v, (str, int, float)):
        raise ErrorDeCampos(f"{contexto}: se esperaba un texto, llegó {v!r}")
    return " ".join(str(v).split())


def _numero(v, contexto: str) -> float | None:
    if v is None:
        return None
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise ErrorDeCampos(f"{contexto}: se esperaba un número, llegó {v!r}")
    return float(v)


def _opciones(v, contexto: str, *, ajenas: bool = False) -> tuple[Opcion, ...]:
    """Los valores de una lista. `ajenas`: un elemento puede traer claves que no son de telar (las de un archivo del
    repositorio, telar.vocabularios)."""
    if v is None:
        return ()
    if not isinstance(v, list):
        raise ErrorDeCampos(f"{contexto}: se esperaba una lista de valores")
    salida, vistos = [], set()
    for i, x in enumerate(v):
        if isinstance(x, dict):
            sobra = set(x) - {"valor", "nombre", "clase"}
            if sobra and not ajenas:
                raise ErrorDeCampos(f"{contexto}[{i}]: claves que telar no conoce: {', '.join(sorted(sobra))}")
            if "valor" not in x:
                raise ErrorDeCampos(f"{contexto}[{i}]: le falta `valor`")
            o = Opcion(valor=_texto(x.get("valor"), f"{contexto}[{i}].valor"), nombre=_texto(x.get("nombre"), f"{contexto}[{i}].nombre"),
                       clase=_texto(x.get("clase"), f"{contexto}[{i}].clase"))
        else:
            o = Opcion(valor=_texto(x, f"{contexto}[{i}]"))
        if not o.valor:
            raise ErrorDeCampos(f"{contexto}[{i}]: un valor vacío no se elige (para quitarlo, `vacio`)")
        if o.clase and o.clase not in CLASES:
            raise ErrorDeCampos(f"{contexto}[{i}].clase: {o.clase!r} no es una de {', '.join(CLASES)}")
        if _norma(o.valor) in vistos:
            raise ErrorDeCampos(f"{contexto}: «{o.valor}» va dos veces")
        vistos.add(_norma(o.valor))
        salida.append(o)
    return tuple(salida)


def uno(clave: str, cuerpo, contexto: str, lector=None) -> Campo:
    """Un campo de su declaración (un mapa, o solo el tipo: `horas: numero`). ErrorDeCampos si no se entiende. `lector`
    (telar.vocabularios.Lector): el que lee los `valores` que vienen de un archivo; solo lo tiene un perfil."""
    if isinstance(cuerpo, str):
        cuerpo = {"tipo": cuerpo}
    if not isinstance(cuerpo, dict):
        raise ErrorDeCampos(f"{contexto}: se esperaba un mapa (tipo, valores…)")
    if not re.fullmatch(r"[A-Za-z_][\w-]*", clave or ""):
        raise ErrorDeCampos(f"{contexto}: «{clave}» no sirve de nombre de campo (letras, números, _ y -)")
    sobra = set(cuerpo) - CLAVES
    if sobra:
        raise ClaveDesconocida(f"{contexto}: claves que telar no conoce: {', '.join(sorted(map(str, sobra)))}")
    tipo = cuerpo.get("tipo", "texto")
    if tipo not in TIPOS:
        raise ErrorDeCampos(f"{contexto}.tipo: {tipo!r} no es uno de {', '.join(TIPOS)}")
    fuente = None
    if isinstance(cuerpo.get("valores"), dict):
        if lector is None:
            raise ErrorDeCampos(f"{contexto}.valores: solo un campo del perfil de un repositorio los toma de un archivo")
        fuente, valores = lector.leer(cuerpo["valores"], f"{contexto}.valores")
    else:
        valores = _opciones(cuerpo.get("valores"), f"{contexto}.valores")
    abierta = cuerpo.get("abierta", False)
    if not isinstance(abierta, bool) or (abierta and tipo != "lista"):
        raise ErrorDeCampos(f"{contexto}.abierta: true o false, y solo en una lista (deja escribir un valor que no está)")
    if tipo == "lista" and not valores and not abierta and fuente is None:
        raise ErrorDeCampos(f"{contexto}: una lista sin `valores` no ofrece nada que elegir (o `abierta: true`)")
    sinonimos = cuerpo.get("sinonimos") or {}
    if not isinstance(sinonimos, dict):
        raise ErrorDeCampos(f"{contexto}.sinonimos: se esperaba un mapa (lo escrito: el valor)")
    pares = tuple((_texto(k, f"{contexto}.sinonimos"), _texto(v, f"{contexto}.sinonimos.{k}")) for k, v in sinonimos.items())
    for de, a in pares:
        # con los valores en un archivo, uno que sale de él no puede dejar sin leer el perfil: lo dice `telar doctor`
        if fuente is None and not any(_norma(a) == _norma(o.valor) for o in valores):
            raise ErrorDeCampos(f"{contexto}.sinonimos.{de}: «{a}» no es uno de sus valores")
    if tipo == "referencia" and (valores or fuente):
        raise ErrorDeCampos(f"{contexto}: una referencia no lleva `valores`: son las unidades a que apunta (`a`)")
    a = cuerpo.get("a") or ()
    if isinstance(a, str):
        a = (a,)
    if not isinstance(a, (list, tuple)) or not all(isinstance(x, str) and x.strip() for x in a):
        raise ErrorDeCampos(f"{contexto}.a: los arquetipos a que apunta (un nombre o una lista)")
    if a and tipo != "referencia":
        raise ErrorDeCampos(f"{contexto}.a: solo una referencia apunta a otras unidades")
    vacios = cuerpo.get("vacios") or ()
    if isinstance(vacios, str):
        vacios = (vacios,)
    if not isinstance(vacios, (list, tuple)) or not all(isinstance(x, (str, int, float)) and not isinstance(x, bool) for x in vacios):
        raise ErrorDeCampos(f"{contexto}.vacios: lo escrito que cuenta como sin valor (una lista)")
    columna = cuerpo.get("columna") or ""
    if columna not in ("", *COLUMNAS):
        raise ErrorDeCampos(f"{contexto}.columna: {columna!r} no es una de {', '.join(COLUMNAS)}")
    al_cambiar = _orden(cuerpo.get("al_cambiar"), f"{contexto}.al_cambiar")
    if al_cambiar and cuerpo.get("manda"):
        raise ErrorDeCampos(f"{contexto}: con `manda` no se cambia aquí, así que `al_cambiar` no correría nunca")
    capas = cuerpo.get("capas") or ()
    if not isinstance(capas, (list, tuple)) or not all(isinstance(x, str) and x.strip() for x in capas) or len(set(capas)) < len(capas):
        raise ErrorDeCampos(f"{contexto}.capas: los campos de donde sale su valor si está vacío, una lista en orden y sin repetir")
    de_sus_tareas = cuerpo.get("de_sus_tareas", False)
    if not isinstance(de_sus_tareas, bool) or (de_sus_tareas and tipo != "persona"):
        raise ErrorDeCampos(f"{contexto}.de_sus_tareas: true o false, y solo en una persona (la heredan sus tareas sin dueño)")
    largo = cuerpo.get("largo", 0)
    if isinstance(largo, bool) or not isinstance(largo, int) or largo < 0:
        raise ErrorDeCampos(f"{contexto}.largo: se esperaba un entero ≥ 0")
    entero = cuerpo.get("entero", False)
    if not isinstance(entero, bool):
        raise ErrorDeCampos(f"{contexto}.entero: true o false")
    c = Campo(clave=clave, tipo=tipo, nombre=_texto(cuerpo.get("nombre"), f"{contexto}.nombre"),
              plural=_texto(cuerpo.get("plural"), f"{contexto}.plural"), valores=valores, sinonimos=pares,
              vacio=_texto(cuerpo.get("vacio"), f"{contexto}.vacio"), en=_texto(cuerpo.get("en"), f"{contexto}.en"),
              manda=_texto(cuerpo.get("manda"), f"{contexto}.manda"), min=_numero(cuerpo.get("min"), f"{contexto}.min"),
              max=_numero(cuerpo.get("max"), f"{contexto}.max"), entero=entero,
              unidad=_texto(cuerpo.get("unidad"), f"{contexto}.unidad"), largo=largo,
              desde=_texto(cuerpo.get("desde"), f"{contexto}.desde"), escribir=_texto(cuerpo.get("escribir"), f"{contexto}.escribir"),
              a=tuple(" ".join(x.split()) for x in a), vacios=tuple(" ".join(str(x).split()) for x in vacios), columna=columna,
              al_cambiar=al_cambiar, abierta=abierta, fuente=fuente, capas=tuple(x.strip() for x in capas), de_sus_tareas=de_sus_tareas)
    if c.desde and not re.fullmatch(r"[A-Za-z_][\w-]*", c.desde):
        raise ErrorDeCampos(f"{contexto}.desde: la clave del frontmatter donde se anota el día del cambio")
    if c.min is not None and c.max is not None and c.min > c.max:
        raise ErrorDeCampos(f"{contexto}: min es más que max")
    return c


def _orden(v, contexto: str) -> tuple[str, ...]:
    """La orden de `al_cambiar`: una lista de palabras (no una línea de shell), con marcadores que telar conoce."""
    if v is None:
        return ()
    if not isinstance(v, list) or not v or not all(isinstance(x, str) and x.strip() for x in v):
        raise ErrorDeCampos(f"{contexto}: la orden que se corre al cambiarlo, una lista de palabras "
                            '(`[python3, script.py, "{documento}", "{valor}"]`), no una línea de shell')
    for x in v:
        for m in re.findall(r"\{([^{}]*)\}", x):
            if m.strip() not in MARCADORES_ORDEN and not re.fullmatch(r"\s*frontmatter\s*:\s*[^{}]+", m):
                raise ErrorDeCampos(f"{contexto}: «{{{m}}}» no es un marcador que telar conozca: "
                                    + ", ".join(f"{{{k}}}" for k in MARCADORES_ORDEN) + " o {frontmatter:x}")
    return tuple(v)


def leer(datos, contexto: str = "campos", lector=None) -> tuple[Campo, ...]:
    """Los campos de una declaración (un mapa campo → su forma), en su orden. ErrorDeCampos si alguno no se entiende.
    `lector`, el de `uno`."""
    if datos is None:
        return ()
    if not isinstance(datos, dict):
        raise ErrorDeCampos(f"{contexto}: se esperaba un mapa (campo: su forma)")
    salida = tuple(uno(str(k), v, f"{contexto}.{k}", lector) for k, v in datos.items())
    for c in salida:
        if c.capas or c.de_sus_tareas:
            raise ErrorDeCampos(f"{contexto}.{c.clave}: `capas` y `de_sus_tareas` son de los campos de un perfil")
    return salida


def de_perfil(datos, contexto: str, lector, avisos: list[str]) -> tuple[tuple[Campo, ...], tuple[str, ...]]:
    """(los campos que declara un arquetipo de un perfil, los que se ignoran). Como `leer`, con `capas` (telar.capas), y con
    una diferencia: un campo con una clave que este telar no conoce no deja sin leer el perfil. Se ignora ese campo entero, y no
    solo la clave, que podía decir que no se cambia; `avisos` lo dice."""
    from telar import capas

    if datos is None or not isinstance(datos, dict):
        return leer(datos, contexto, lector), ()
    salida, ignorados = [], []
    for k, v in datos.items():
        try:
            salida.append(uno(str(k), v, f"{contexto}.{k}", lector))
        except ClaveDesconocida as e:
            ignorados.append(str(k))
            avisos.append(f"{e}; este telar ignora ese campo (¿de un telar más nuevo, o mal escrita?)")
    cs, mas = capas.revisar(tuple(salida), tuple(ignorados), contexto, avisos)
    return cs, (*ignorados, *mas)


def _norma(texto: str) -> str:
    from telar.iniciativas import normalizar

    return normalizar(texto)


def clase_de(estado: str, clases: dict | tuple = ()) -> str:
    """La clase de un estado: la que se declara, o la que dice su nombre (la regla de `claseDe` de la página,
    vistas/dashboard/iniciativas.ts); "" si no se sabe."""
    n = _norma(estado)
    declarada = next((c for e, c in (clases.items() if isinstance(clases, dict) else clases) if _norma(e) == n), "")
    if declarada in CLASES:
        return declarada
    reglas = (("idea", r"^ideas?(?![a-z])"),
              ("preparacion", r"^(disen|prepar|planific|por (partir|empezar|iniciar|comenzar)|evaluand|explorand)"),
              ("curso", r"^(en curso|activ|en ejecucion|en marcha|en desarrollo|implementand)"),
              ("pausa", r"(^|\s)(pausad|en pausa|detenid|congelad|suspendid|en espera|bloquead)"),
              ("terminada", r"^(terminad|hech|complet|cerrad|finalizad|entregad|lanzad|cumplid)"),
              ("descartada", r"^(descartad|cancelad|abandonad|desistid)"))
    return next((clase for clase, patron in reglas if re.search(patron, n)), "")


def de_iniciativas(ini) -> Campo | None:
    """El `estado` de una iniciativa, del vocabulario de `[iniciativas]` (telar.iniciativas): una lista con sus
    clases y sinónimos, que anota el día del cambio en `estado_desde`. None si no hay vocabulario (no se cambia)."""
    if not ini.estados:
        return None
    clases = dict(ini.clases)
    return Campo(clave="estado", tipo="lista", nombre="estado", plural="estados",
                 valores=tuple(Opcion(valor=e, clase=clase_de(e, clases)) for e in ini.estados),
                 sinonimos=tuple(ini.sinonimos), en="{frontmatter:estado}", desde="estado_desde")


#: la prioridad de una unidad, con los niveles de un hilo (telar.hilos: 1 alta, 2 media, 3 baja): se escribe con la palabra
#: y se lee también con el número
PRIORIDAD = Campo(clave="prioridad", tipo="lista", nombre="prioridad", plural="prioridades", vacio="sin prioridad",
                  valores=(Opcion("alta"), Opcion("media"), Opcion("baja")), sinonimos=(("1", "alta"), ("2", "media"), ("3", "baja")))


#: los que telar le pone a un arquetipo sin que los declare, y que él puede apagar (`apagados`)
DE_FABRICA = ("prioridad", "area", "lista")


def de_areas(areas, fuente=None) -> tuple[Campo, ...]:
    """Las `areas` de un perfil, como el campo que declaran: `area: {tipo: lista, abierta: true, valores: […], vacio: sin
    área}`. Abierta, porque `areas` siempre fue un orden («una que no esté va después») y no un vocabulario cerrado; quien
    lo quiere cerrado declara su `area`. () sin `areas`: un perfil que no las nombra no tiene ese campo. `fuente`: el archivo
    del que salen, si salen de uno."""
    if not areas and fuente is None:
        return ()
    return (Campo(clave="area", tipo="lista", nombre="área", plural="áreas", vacio="sin área", abierta=True,
                  valores=tuple(a if isinstance(a, Opcion) else Opcion(a) for a in areas), fuente=fuente),)


def de_listas(listas) -> tuple[Campo, ...]:
    """El tipo de una unidad en la pantalla de proyectos (telar.listas), para la que no va en el de su carpeta: `lista:` en su
    documento, uno de los declarados o «ninguna». () sin tipos declarados: no hay de qué ser excepción."""
    from telar.listas import NINGUNA

    if not listas:
        return ()
    return (Campo(clave="lista", tipo="lista", nombre="tipo", plural="tipos", vacio="el de su carpeta",
                  valores=(*(Opcion(x.clave, x.nombre) for x in listas), Opcion(NINGUNA, "no se lista"))),)


def apagados(datos, contexto: str = "campos") -> tuple[dict, tuple[str, ...]]:
    """(los campos que un arquetipo declara, las claves que apaga). Se apaga con `false` uno que telar le pone sin que lo
    declare (`DE_FABRICA`). ErrorDeCampos si apaga otro: uno propio no se apaga, se quita."""
    if not isinstance(datos, dict):
        return datos, ()
    fuera = tuple(str(k) for k, v in datos.items() if v is False)
    for k in fuera:
        if k not in DE_FABRICA:
            raise ErrorDeCampos(f"{contexto}.{k}: con `false` se apaga uno que pone telar ({', '.join(DE_FABRICA)}); uno propio se quita")
    return {k: v for k, v in datos.items() if v is not False}, fuera


def sin_los_de(propios: tuple[Campo, ...], otros: tuple[Campo, ...]) -> tuple[Campo, ...]:
    """De `otros`, los que el arquetipo no declara ya: ni con su clave, ni en su misma línea del frontmatter."""
    ya = {c.clave for c in propios} | {c.donde[1] for c in propios if c.donde[0] == "frontmatter"}
    return tuple(c for c in otros if c.clave not in ya)


# ── los valores ───────────────────────────────────────────────────────────────────────────────────────────────────

def opcion_de(c: Campo, escrito: str) -> Opcion | None:
    """La opción de una lista que dice lo escrito (su valor, su nombre o un sinónimo, sin tildes ni mayúsculas)."""
    n = _norma(escrito)
    if not n:
        return None
    for o in c.valores:
        if n in (_norma(o.valor), _norma(o.nombre)):
            return o
    valen = [_norma(a) for de, a in c.alias if _norma(de) == n]
    return next((o for a in valen for o in c.valores if _norma(o.valor) == a), None)


def canonico(c: Campo, escrito: str) -> str:
    """Cómo se compara un valor: el de su opción si es de la lista; si no, tal cual (sin espacios de más). En una lista
    abierta, siempre tal cual: «taller» y «Taller» no son lo mismo escrito, y elegir el otro lo corrige."""
    o = opcion_de(c, escrito) if c.tipo in CERRADOS and not c.abierta else None
    return o.valor if o else " ".join(str(escrito or "").split())


def _sin_fuente(c: Campo) -> str:
    return f"no se leen sus valores, y sin ellos no se cambia ({c.fuente.error})"


def _sin_ceros(n: float) -> str:
    return str(int(n)) if float(n).is_integer() else repr(float(n))


def valor_de(c: Campo, pedido) -> str:
    """Lo que se escribe para lo pedido, o ErrorDeServicio 422 con lo que sirve (`valores`, para una lista). "" quita el
    valor, si se puede (`vacio`)."""
    from telar.servicios import ErrorDeServicio

    nombre = c.nombre or c.clave
    if c.fuente is not None and c.fuente.error:
        raise ErrorDeServicio(f"{nombre}: {_sin_fuente(c)}", 422)
    t = "" if pedido is None else str(pedido)
    if "\n" in t or "\r" in t:
        raise ErrorDeServicio(f"{nombre} va en una línea", 422)
    t = t.strip()
    if not t:
        if c.vacio:
            return ""
        raise ErrorDeServicio(f"{nombre} no puede quedar vacío", 422)
    if c.abierta:
        # uno de los que hay, como ya está escrito («taller» → «Taller»: no nace otro igual); si no, uno nuevo
        t = " ".join(t.split())
        o = opcion_de(c, t)
        largo = c.largo or LARGO_VALOR
        if o is None and len(t) > largo:
            raise ErrorDeServicio(f"{nombre}: hasta {largo} letras (lleva {len(t)})", 422)
        return o.valor if o else t
    if c.tipo in CERRADOS:
        o = opcion_de(c, t)
        if o is None and not c.valores:
            raise ErrorDeServicio(f"{nombre}: no hay a qué apuntar ({', '.join(c.a) if c.a else 'el perfil no declara programas'})", 422,
                                  {"valores": []})
        if o is None:
            raise ErrorDeServicio(f"«{t}» no es un valor de {nombre}: {', '.join(x.nombre or x.valor for x in c.valores)}", 422,
                                  {"valores": [x.valor for x in c.valores]})
        return o.valor
    if c.tipo == "fecha":
        try:
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", t):
                raise ValueError
            return date.fromisoformat(t).isoformat()
        except ValueError:
            raise ErrorDeServicio(f"{nombre}: «{t}» no es una fecha (AAAA-MM-DD)", 422) from None
    if c.tipo == "numero":
        if not re.fullmatch(r"-?\d+([.,]\d+)?", t):
            raise ErrorDeServicio(f"{nombre}: «{t}» no es un número", 422)
        n = float(t.replace(",", "."))
        if c.entero and not n.is_integer():
            raise ErrorDeServicio(f"{nombre} va sin decimales", 422)
        unidad = f" {c.unidad}" if c.unidad else ""
        if c.min is not None and n < c.min:
            raise ErrorDeServicio(f"{nombre}: no menos de {_sin_ceros(c.min)}{unidad}", 422)
        if c.max is not None and n > c.max:
            raise ErrorDeServicio(f"{nombre}: no más de {_sin_ceros(c.max)}{unidad}", 422)
        return _sin_ceros(n)
    t = " ".join(t.split())
    largo = c.largo or LARGO
    if len(t) > largo:
        raise ErrorDeServicio(f"{nombre}: hasta {largo} letras (lleva {len(t)})", 422)
    return t


def editable(c: Campo, valor: str, *, personas: list[dict] | None = None, solo_lectura: str = "", yo: str = "") -> dict:
    """Un campo como lo entrega telar (`editables` de `telar objeto --json`): su tipo, su nombre, lo de su tipo (los
    valores ya resueltos, los topes, la unidad), su `valor` de ahora y, si no se cambia, `solo_lectura` con el porqué."""
    d: dict = {"tipo": c.tipo, "nombre": c.nombre or c.clave, "valor": valor}
    # dónde vive (`{frontmatter:dueno}`): la página pone lo escrito en lo que ya leyó de su frontmatter, sin releerlo
    if not c.escribir:
        d["en"] = c.en or f"{{frontmatter:{c.clave}}}"
    if c.plural:
        d["plural"] = c.plural
    if c.vacio:
        d["vacio"] = c.vacio
    if c.tipo == "referencia":
        # las unidades a que apunta, ya resueltas (`referencia`): lo que se escribe y su nombre
        d["valores"] = [{"valor": o.valor, **({"nombre": o.nombre} if o.nombre else {})} for o in c.valores]
        if c.sinonimos:
            d["sinonimos"] = dict(c.sinonimos)
        d.setdefault("plural", "programas" if not c.a else "unidades")
        if c.a:
            d["a"] = list(c.a)
    if c.tipo == "lista":
        # la clase de cada valor (su señal: el círculo de un estado): la declarada, o la que dice su nombre
        d["valores"] = [{"valor": o.valor, **({"nombre": o.nombre} if o.nombre else {}),
                         **({"clase": clase} if (clase := o.clase or ("" if c.abierta else clase_de(o.valor))) else {})}
                        for o in c.valores]
        if c.abierta:
            d["abierta"], d["largo"] = True, c.largo or LARGO_VALOR
        if c.alias:
            d["sinonimos"] = {**dict(c.fuente.sinonimos if c.fuente is not None else ()), **dict(c.sinonimos)}
    if c.tipo == "persona":
        d["valores"] = personas if personas is not None else [{"valor": o.valor, **({"nombre": o.nombre} if o.nombre else {})}
                                                                for o in c.valores]
        d.setdefault("plural", "personas")
        if yo:
            d["yo"] = yo
    if c.tipo == "numero":
        d.update({k: (int(v) if float(v).is_integer() else v) for k, v in (("min", c.min), ("max", c.max)) if v is not None})
        if c.entero:
            d["entero"] = True
        if c.unidad:
            d["unidad"] = c.unidad
    if c.tipo == "texto":
        d["largo"] = c.largo or LARGO
    if c.columna:
        d["columna"] = c.columna
    if c.capa_de:
        d["capa_de"] = c.capa_de
    if solo_lectura:
        d["solo_lectura"] = solo_lectura
    return d


def declaracion(c: Campo) -> dict:
    """La declaración de un campo como JSON (`telar perfil --json`): lo de `editable` sin valor, y dónde vive, quién lo
    manda, dónde anota el día del cambio y, si sus valores salen de un archivo del repositorio, de cuál (`fuente`)."""
    d = sin_valor(editable(c, ""))
    d["en"] = c.en or f"{{frontmatter:{c.clave}}}"
    d.update({k: v for k, v in (("manda", c.manda), ("desde", c.desde), ("escribir", c.escribir)) if v})
    if c.vacios:
        d["vacios"] = list(c.vacios)
    if c.al_cambiar:
        d["al_cambiar"] = list(c.al_cambiar)
    if c.capas:
        d["capas"] = list(c.capas)
    if c.de_sus_tareas:
        d["de_sus_tareas"] = True
    if c.fuente is not None:
        d["fuente"] = {"de": c.fuente.de, "lista": c.fuente.lista, "archivo": str(c.fuente.archivo),
                       **({"excepto": list(c.fuente.excepto)} if c.fuente.excepto else {}),
                       **({"error": c.fuente.error} if c.fuente.error else {})}
    return d


def sin_valor(e: dict) -> dict:
    """Un editable sin lo de un objeto (su valor y su porqué): la declaración de una columna, para una tabla."""
    return {k: v for k, v in e.items() if k not in ("valor", "solo_lectura", "capas")}


# ── las personas ──────────────────────────────────────────────────────────────────────────────────────────────────

def _yo_candidatos(config) -> list[str]:
    """Cómo se llama quien mira: `[persona] nombre`, `[equipo] dueno`, `[bus] persona` y su usuario."""
    import getpass
    import tomllib

    from telar import config as mod_config

    salida = []
    try:
        ruta = getattr(config, "ruta", None) or mod_config.ruta_config()
        datos = tomllib.loads(Path(ruta).read_text(encoding="utf-8"))
        salida += [str((datos.get("persona") or {}).get("nombre") or ""), str((datos.get("equipo") or {}).get("dueno") or "")]
    except (OSError, ValueError, TypeError, AttributeError):
        pass
    salida.append(str(getattr(getattr(config, "bus", None), "persona", "") or ""))
    try:
        salida.append(getpass.getuser())
    except Exception:  # noqa: BLE001 - sin usuario, sin «tú»
        pass
    return [s.strip() for s in salida if s and s.strip()]


def yo_entre(config, valores: list[str]) -> str:
    """Cuál de los valores es quien mira: el que es uno de sus nombres (sin tildes ni mayúsculas), o el que empieza
    con su nombre completo («Ana Pérez» con `[persona] nombre = "Ana Pérez"`). "" si ninguno."""
    candidatos = [_norma(x) for x in _yo_candidatos(config)]
    for v in valores:
        if _norma(v) in candidatos:
            return v
    return ""


def conocidas(config, carpetas: list[Path] = ()) -> list[str]:
    """Las personas que conoce telar: las de `personas:` de `.telar/equipo.yaml` en esas carpetas (el repositorio del
    objeto), las de `[equipo.personas]` y quien mira."""
    import tomllib

    import yaml

    from telar import config as mod_config

    salida: list[str] = []
    for carpeta in carpetas:
        try:
            datos = yaml.safe_load((Path(carpeta) / ".telar" / "equipo.yaml").read_text(encoding="utf-8")) or {}
        except (OSError, yaml.YAMLError):
            continue
        lista = datos.get("personas") if isinstance(datos, dict) else None
        if isinstance(lista, list):
            salida += [str(x.get("nombre") if isinstance(x, dict) else x) for x in lista if x]
    try:
        ruta = getattr(config, "ruta", None) or mod_config.ruta_config()
        datos = tomllib.loads(Path(ruta).read_text(encoding="utf-8"))
        eq = datos.get("equipo") or {}
        if isinstance(eq.get("personas"), dict):
            salida += [str(k) for k in eq["personas"]]
        persona = str((datos.get("persona") or {}).get("nombre") or eq.get("dueno") or "")
        if persona.strip():
            salida.append(persona)
    except (OSError, ValueError, TypeError, AttributeError):
        pass
    return [" ".join(s.split()) for s in salida if s and s.strip()]


def personas(c: Campo, en_uso: list[str], conocidas_: list[str] = ()) -> list[dict]:
    """Las personas que ofrece un campo `persona`: las que declara, las que ya se usan en ese campo (en todos los
    objetos de su tipo) y las que conoce telar; sin repetir (sin tildes ni mayúsculas) y en orden alfabético. Las que
    declara con su nombre."""
    vistos: dict[str, dict] = {}
    for o in c.valores:
        vistos.setdefault(_norma(o.valor), {"valor": o.valor, **({"nombre": o.nombre} if o.nombre else {})})
    for x in [*en_uso, *conocidas_]:
        x = " ".join(str(x or "").split())
        # lo que no es un nombre (una explicación larga, «Mesa: …») no se ofrece como persona
        if len(x) > LARGO_PERSONA or ":" in x:
            continue
        if x and x.lower() not in ("none", "null", "~", "-", "—") and _norma(x) not in vistos:
            vistos[_norma(x)] = {"valor": x}
    return sorted(vistos.values(), key=lambda d: _norma(d.get("nombre") or d["valor"]))


# ── leer y escribir un documento ──────────────────────────────────────────────────────────────────────────────────

def filas_de(cs) -> tuple[str, ...]:
    """Las filas de la tabla de campos que nombran esos campos (`{campo:X}` → «X»), aunque los mande otra fuente: con
    ellas se reconoce cuál es esa tabla en un documento (telar.frontmatter.sin_fila)."""
    return tuple(clave for donde, clave in (c.donde for c in cs) if donde == "campo")


def _tablas(arquetipo, texto: str):
    """Las tablas de donde lee `{campo:X}` en ese documento (telar.lectura.tablas_de_campos): las de las secciones
    `tabla` de su arquetipo, las mismas de donde `telar proyectos` lee sus campos. None sin arquetipo, o si no declara
    ninguna: entonces vale la tabla de campos que se reconozca (telar.frontmatter, `_tabla_de_campos`)."""
    if arquetipo is None:
        return None
    from telar import lectura

    # se lee una vez por documento, aunque se pregunte por cada uno de sus campos
    hecho = _ultimas_tablas
    if hecho and hecho[0] is arquetipo and hecho[1] == texto:
        return hecho[2]
    tablas = lectura.tablas_de_campos(texto, arquetipo) or None
    _ultimas_tablas[:] = [arquetipo, texto, tablas]
    return tablas


_ultimas_tablas: list = []


def leer_valor(c: Campo, texto: str, fm: dict | None = None, hermanas=(), arquetipo=None,
               partes: tuple[str, ...] | None = None) -> tuple[str, str]:
    """(lo que dice el documento en ese campo, por qué no se puede cambiar ahí: "" si se puede). `hermanas`: las filas de
    los campos de su arquetipo (`filas_de`). Con `arquetipo`, `{campo:X}` es la fila X de las tablas de sus secciones
    `tabla` (`_tablas`), y nada más: si no está ahí, no se cambia. Uno que manda otra fuente (`manda`), que nunca se
    escribe, se muestra aunque esté en otra tabla. `partes`: las de la carpeta de la unidad (`partes_de`), de donde sale
    uno `{ruta:N}`; sin ellas, ese no dice nada."""
    from telar import frontmatter

    n = c.parte
    if n is not None:
        try:
            v = (partes or ())[n]
        except IndexError:
            v = ""
        # una lista lo lee como el valor que dice (`riego` → «Norte», por su sinónimo): no se cambia, así que se entrega ya leído
        o = opcion_de(c, v) if v and c.tipo == "lista" else None
        return _sin_relleno(c, o.valor if o else v), "sale de su carpeta: se ve, no se cambia"
    donde, clave = c.donde
    if donde == "frontmatter":
        fm = frontmatter.valores(texto) if fm is None else fm
        v = fm.get(clave, "")
        if v is None:
            return "", f"`{clave}:` de su frontmatter es una lista o un bloque: se cambia a mano"
        return _sin_relleno(c, v), ""
    if donde == "campo":
        tablas = _tablas(arquetipo, texto)
        v = frontmatter.celda(texto, clave, tablas)
        if v is None and tablas and c.manda:
            # lo que manda otra fuente nunca se escribe aquí: se muestra aunque esté en otra tabla (la que genera esa
            # fuente, en una sección que no es `tabla`), con la regla de cuando el arquetipo no declara tablas
            v = frontmatter.celda(texto, clave)
        if v is None:
            porque = frontmatter.sin_fila(texto, clave, hermanas, tablas)
            return "", f"{porque}: se cambia a mano" if porque else ""
        return _sin_relleno(c, v.replace("**", "").strip()), ""
    return "", f"sale de {clave}: se ve, no se cambia"


def _sin_relleno(c: Campo, valor: str) -> str:
    """El valor, o "" si es de los que cuentan como sin valor (`vacios`: «Por asignar», «—»)."""
    return "" if valor and any(_norma(valor) == _norma(x) for x in c.vacios) else valor


def _con_valor(c: Campo, texto: str, valor: str, hoy: str, hermanas=(), arquetipo=None) -> tuple[str, str]:
    """(el texto con el valor escrito en su lugar, lo que decía)."""
    from telar import frontmatter

    donde, clave = c.donde
    if donde == "frontmatter":
        pares = [(clave, valor)] + ([(c.desde, hoy)] if c.desde else [])
        nuevo, antes = frontmatter.con_valores(texto, pares)
        return nuevo, antes[clave]
    if donde == "campo":
        return frontmatter.con_celda(texto, clave, valor, hermanas, _tablas(arquetipo, texto))
    raise frontmatter.ErrorDeFrontmatter(f"sale de {clave}: no se escribe")


def version_de(texto: str) -> str:
    from telar.tipos.carpeta import version_de as v

    return v(texto)


def _quien(documento: Path) -> str:
    """Quién lo cambió por última vez: el último commit que tocó el archivo («Ana, hace 2 minutos»), o que tiene un
    cambio sin commitear en esta máquina. "" si no se sabe."""
    import subprocess

    from telar import git

    repo = git.repositorio(documento)
    if repo is None:
        return ""
    try:
        sucio = subprocess.run(["git", "-C", str(repo), "status", "--porcelain", "--", str(documento)], capture_output=True,
                               text=True, timeout=10).stdout.strip()
        if sucio:
            return "un cambio sin commitear en esta máquina"
        r = subprocess.run(["git", "-C", str(repo), "log", "-1", "--format=%an, %ar", "--", str(documento)], capture_output=True,
                           text=True, timeout=10)
        return r.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


class _Candado:
    """Un escritor a la vez, entre hilos y entre procesos (la CLI y `telar serve`): un `flock` en el estado de telar."""

    _hilos = threading.Lock()

    def __init__(self, config) -> None:
        self.ruta = Path(getattr(config, "estado", None) or Path.home() / ".local/state/telar") / "campos" / "escribir.lock"

    def __enter__(self):
        import fcntl

        self._hilos.acquire()
        try:
            self.ruta.parent.mkdir(parents=True, exist_ok=True)
            self._f = open(self.ruta, "a")
            fcntl.flock(self._f, fcntl.LOCK_EX)
        except BaseException:
            self._hilos.release()
            raise
        return self

    def __exit__(self, *_):
        try:
            self._f.close()
        finally:
            self._hilos.release()


# ── el commit diferido ────────────────────────────────────────────────────────────────────────────────────────────

@dataclass
class _Pendiente:
    """Lo cambiado en un archivo que espera su commit: el texto de antes del primer cambio (para dejarlo como estaba si
    todo se deshace; None si otro lo tocó entre medio), el último que se escribió, y cada campo con su primer valor y
    el último."""

    archivo: Path
    original: str | None
    escrito: str
    cambios: dict = field(default_factory=dict)  # (dirección, campo) → [antes, ahora, Campo]
    subir: bool = False
    reloj: threading.Timer | None = None
    config: object = None
    #: el mensaje del commit, si no es un campo de un objeto (un perfil: telar.perfil_campos)
    mensaje: str = ""
    #: las de la página que lo pidió (telar.solo_aqui), una por cambio; sin subida, ninguna: la línea del campo ya lo dice
    marcas: list = field(default_factory=list)

    def marcar(self) -> None:
        from telar import solo_aqui

        if self.subir and (m := solo_aqui.marca()):
            self.marcas.append(m)


_pendientes: dict[str, _Pendiente] = {}
_candado_pendientes = threading.Lock()
_al_salir = False


def _subir_en(config, archivo: Path) -> bool:
    """Si telar sube solo lo commiteado en el repositorio de ese archivo: en el de la raíz, sí (como ⚙ temas); en uno
    de `[repos]`, si declara `subir = true`; en los demás, no (queda commiteado y lo sube la próxima sincronización)."""
    from telar import git
    from telar.perfil import carpeta_de_repo

    repo = git.repositorio(archivo)
    if repo is None:
        return False
    repo = repo.resolve()
    for r in getattr(config, "repos", ()) or ():
        try:
            if carpeta_de_repo(config, r) == repo and getattr(r, "subir", None) is not None:
                return bool(r.subir)
        except OSError:
            continue
    try:
        return repo == Path(config.raiz).expanduser().resolve()
    except OSError:
        return False


def _mensaje(p: _Pendiente) -> str:
    if p.mensaje:
        return p.mensaje
    partes = []
    for (direccion, clave), (antes, ahora, c) in p.cambios.items():
        if canonico(c, antes) != canonico(c, ahora):
            partes.append(f"{direccion} · {clave}: {antes or '—'} → {ahora or '—'}")
    return "campos: " + ("; ".join(partes) or p.archivo.name)


def _commitear(p: _Pendiente) -> str:
    """El commit de ese archivo, solo ese, y su subida si va (telar.temas.subir); lo que choca o falla, a `subidas`.
    Cómo terminó (el `estado` de telar.git.Resultado: commiteado, subido, nada, choque, fallo, apartado), o
    `sin-git` si el archivo no está en un repositorio."""
    from telar import git, temas

    config = p.config
    try:
        res = temas.subir(p.archivo, estado=getattr(config, "estado", None), empujar=p.subir, mensaje=_mensaje(p),
                          marcas=p.marcas)
    except Exception as e:  # noqa: BLE001 - un commit que falla no tumba la API: queda dicho
        _anotar_subida(config, p.archivo, "fallo", f"{type(e).__name__}: {e}")
        return "fallo"
    if res is None:
        return "sin-git"
    if res.estado in ("choque", "fallo", "apartado"):
        _anotar_subida(config, p.archivo, res.estado, res.detalle)
    elif p.subir and res.estado == "commiteado" and git.tiene_remoto(Path(res.repo)):
        _anotar_subida(config, p.archivo, "sin-arriba", git.motivo_corto(res.json()))
    else:
        _anotar_subida(config, p.archivo, "", "")
    return res.estado


def _programar(p: _Pendiente, espera: float) -> None:
    global _al_salir
    if p.reloj is not None:
        p.reloj.cancel()

    def correr():
        with _candado_pendientes:
            if _pendientes.get(str(p.archivo)) is not p or p.reloj is not reloj:
                return
            _pendientes.pop(str(p.archivo), None)
        _commitear(p)

    reloj = threading.Timer(espera, correr)
    reloj.daemon = True
    p.reloj = reloj
    reloj.start()
    if not _al_salir:
        import atexit

        atexit.register(_commitear_lo_pendiente)
        _al_salir = True


def commit_de(config, archivo: Path, antes: str, nuevo: str, mensaje, *, diferido: bool = True,
              espera: float | None = None, subir: bool | None = None) -> dict:
    """El commit de un archivo que otro escribió ya (un perfil, telar.perfil_campos), con la espera, el candado y la subida de
    los campos: {espera, deshecho, commit?}. `antes` y `nuevo`, su texto; `mensaje(original)` arma el del commit, desde como
    estaba antes del primer cambio de la ventana. Si vuelve a como estaba, no hay commit (`deshecho`)."""
    with _candado_pendientes:
        p = _pendientes.pop(str(archivo), None)
        if p is not None and p.reloj is not None:
            p.reloj.cancel()
        if p is None:
            p = _Pendiente(archivo=archivo, original=antes, escrito=antes, config=config,
                           subir=_subir_en(config, archivo) if subir is None else subir)
        elif p.escrito != antes:
            p.original = None  # otro lo tocó entre medio
        if p.original == nuevo:
            return {"espera": 0, "deshecho": True}
        p.marcar()
        p.escrito, p.mensaje = nuevo, mensaje(p.original if p.original is not None else antes)
        if diferido:
            espera = ESPERA if espera is None else espera
            _pendientes[str(archivo)] = p
            _programar(p, espera)
            return {"espera": espera, "deshecho": False}
    return {"espera": 0, "deshecho": False, "commit": _commitear(p)}


def _commitear_lo_pendiente() -> None:
    """Al salir el proceso con relojes andando: el commit de cada uno, sin subir (lo lleva la próxima subida)."""
    with _candado_pendientes:
        lista = list(_pendientes.values())
        _pendientes.clear()
    for p in lista:
        if p.reloj is not None:
            p.reloj.cancel()
        p.subir = False
        _commitear(p)


def esperando() -> list[str]:
    """Los archivos con un commit que espera (para las pruebas y `telar doctor`)."""
    with _candado_pendientes:
        return sorted(_pendientes)


def commitear_ya() -> None:
    """Los commits que esperan, ahora (para las pruebas): lo que haría cada reloj al cumplirse."""
    with _candado_pendientes:
        lista = list(_pendientes.values())
        _pendientes.clear()
    for p in lista:
        if p.reloj is not None:
            p.reloj.cancel()
        _commitear(p)


@contextlib.contextmanager
def _flock(ruta: Path | None):
    """El candado de otro escritor del mismo archivo (el de telar.tipos.carpeta, en la carpeta de una idea), si va."""
    if ruta is None:
        yield
        return
    import fcntl

    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        yield


def _ultima(texto: str) -> str:
    """La última línea con algo de lo que dijo una orden, en una línea y corta."""
    lineas = [x.strip() for x in (texto or "").splitlines() if x.strip()]
    return " ".join(lineas[-1].split())[:300] if lineas else ""


def correr_al_cambiar(c: Campo, documento: Path, texto: str, valor: str, antes: str) -> str:
    """Corre la orden de `al_cambiar` de un campo, sin shell, en el repositorio del documento (o su carpeta), con sus
    marcadores puestos: `{valor}` (lo que se va a escribir; "" si se quita), `{antes}`, `{campo}` (su clave),
    `{documento}` (su ruta entera), `{carpeta}` (la de su documento) y `{frontmatter:x}` (lo que dice esa clave de su
    frontmatter ahora; "" si no la tiene). Devuelve la última línea que dijo. Si no sale bien (no está el programa, sale
    con error o no contesta en `ESPERA_ORDEN`), ErrorDeServicio con lo último que dijo: 502, o 504 si no contestó."""
    import subprocess

    from telar import frontmatter, git
    from telar.servicios import ErrorDeServicio

    nombre = c.nombre or c.clave
    doc = Path(documento)
    fm = frontmatter.valores(texto)
    puestos = {"valor": valor, "antes": antes, "campo": c.clave, "documento": str(doc), "carpeta": str(doc.parent)}

    def poner(palabra: str) -> str:
        def uno(m: re.Match) -> str:
            k = m.group(1).strip()
            if k in puestos:
                return puestos[k]
            clave = k.split(":", 1)[1].strip()
            return str(fm.get(clave) or "")
        return re.sub(r"\{([^{}]*)\}", uno, palabra)

    orden = [poner(x) for x in c.al_cambiar]
    repo = git.repositorio(doc)
    cwd = repo if repo is not None else doc.parent
    # lo que se nombra al decir que no contestó: el programa, y si es un intérprete, también su script
    quien = Path(orden[0]).name
    if len(orden) > 1 and re.match(r"(python|node|bash|sh|zsh|ruby|perl|uv|deno|bun)\d*(\.\d+)?$", quien):
        quien += f" {Path(orden[1]).name}"
    # sin «no se guardó»: eso lo dice quien lo muestra (la página, la CLI), antes de esto
    try:
        r = subprocess.run(orden, cwd=str(cwd), capture_output=True, text=True, timeout=ESPERA_ORDEN, stdin=subprocess.DEVNULL)
    except FileNotFoundError:
        raise ErrorDeServicio(f"{nombre}: no encuentro «{orden[0]}», la orden que lo lleva a su fuente", 502,
                              {"orden": {"codigo": None, "dijo": ""}}) from None
    except subprocess.TimeoutExpired:
        raise ErrorDeServicio(f"{nombre}: «{quien}» no contestó en {int(ESPERA_ORDEN)} s", 504,
                              {"orden": {"codigo": None, "dijo": ""}}) from None
    except OSError as e:
        raise ErrorDeServicio(f"{nombre}: {e}", 502, {"orden": {"codigo": None, "dijo": ""}}) from None
    if r.returncode != 0:
        dijo = _ultima(r.stderr) or _ultima(r.stdout) or f"salió con {r.returncode}"
        raise ErrorDeServicio(f"{nombre}: {dijo}", 502, {"orden": {"codigo": r.returncode, "dijo": dijo}})
    return _ultima(r.stdout)


def escribir(ctx, documento: Path, c: Campo, valor, version: str = "", *, direccion: str, diferido: bool = True,
             espera: float | None = None, hoy: date | None = None, leer=None, transformar=None,
             candado: Path | None = None, hermanas=(), arquetipo=None) -> dict:
    """Escribe el valor de un campo en su documento, con la versión que se leyó (409 si cambió, con lo que dice ahora y
    de quién), y deja su commit programado (`diferido`) o lo hace ahora. Lo que quedó: {valor, antes, version, cambio,
    deshecho, subir, espera, commit?}. Volver dentro de la ventana a lo de antes (deshacer) deja el archivo como estaba
    y sin commit (`deshecho`).

    `leer(texto)` → (lo que dice, por qué no se cambia) y `transformar(texto, valor, hoy)` → (el texto nuevo, lo que
    decía), para un documento con otro formato (una idea, telar.tipos.registro); sin ellos, el frontmatter o la celda
    de su `en`. `candado`: el de otro escritor del mismo archivo, que se toma también. `hermanas`: las filas de los
    campos de su arquetipo (`filas_de`), por si hay que agregar la suya; `arquetipo`, el suyo: con él, `{campo:X}` es la
    fila X de las tablas que declara (`leer_valor`)."""
    from telar import cambios, frontmatter, vinetas
    from telar.servicios import ErrorDeServicio

    config = ctx.config
    doc = Path(documento).resolve()
    nombre = c.nombre or c.clave
    leer = leer or (lambda texto: leer_valor(c, texto, hermanas=hermanas, arquetipo=arquetipo))
    transformar = transformar or (lambda texto, v, dia: _con_valor(c, texto, v, dia, hermanas, arquetipo))
    with _Candado(config), _flock(candado):
        try:
            texto = vinetas._leer(doc)
        except FileNotFoundError as e:
            raise ErrorDeServicio(f"no está su documento ({doc.name})", 404) from e
        except vinetas.ErrorDeVineta as e:
            raise ErrorDeServicio(str(e), 422) from e
        actual = version_de(texto)
        escrito_ahora, porque = leer(texto)
        if porque:
            raise ErrorDeServicio(f"{nombre}: {porque}", 403)
        with _candado_pendientes:
            p = _pendientes.get(str(doc))
            previo = p.cambios.get((direccion, c.clave)) if p else None
        # deshacer: volver al primer valor de esta ventana vale aunque no sea uno de la lista (lo que decía el archivo)
        pedido = "" if valor is None else " ".join(str(valor).split())
        if previo is not None and canonico(c, pedido) == canonico(c, previo[0]):
            nuevo_valor = previo[0]
        else:
            nuevo_valor = valor_de(c, valor)
        if version and version != actual:
            raise ErrorDeServicio(f"{nombre} cambió desde que lo miraste: ahora dice «{escrito_ahora or c.vacio or '—'}»", 409,
                                  {"version": actual, "valor": escrito_ahora, "quien": _quien(doc)})
        subir = _subir_en(config, doc)
        if canonico(c, nuevo_valor) == canonico(c, escrito_ahora):
            return {"valor": escrito_ahora, "antes": escrito_ahora, "version": actual, "cambio": False, "deshecho": False,
                    "subir": subir, "espera": 0}
        try:
            nuevo, antes = transformar(texto, nuevo_valor, (hoy or date.today()).isoformat())
        except (frontmatter.ErrorDeFrontmatter, ValueError) as e:
            raise ErrorDeServicio(f"{nombre}: {e}", 422) from e
        # la otra fuente primero (`al_cambiar`): si no lo toma, el documento no cambia y se dice por qué
        dijo = correr_al_cambiar(c, doc, texto, nuevo_valor, escrito_ahora) if c.al_cambiar else None
        with _candado_pendientes:
            p = _pendientes.get(str(doc))
            if p is not None and p.escrito != texto:
                p.original = None  # otro lo tocó entre medio: deshacer ya no lo deja como estaba
            if p is None:
                p = _Pendiente(archivo=doc, original=texto, escrito=texto, subir=subir, config=config)
            k = (direccion, c.clave)
            primero = p.cambios.get(k, [antes, None, c])[0]
            p.cambios[k] = [primero, nuevo_valor, c]
            vuelve = p.original is not None and all(canonico(x[2], x[0]) == canonico(x[2], x[1]) for x in p.cambios.values())
            if vuelve:
                nuevo = p.original
        try:
            vinetas._guardar(doc, nuevo)
        except PermissionError as e:
            raise ErrorDeServicio(f"{doc.name} es de solo lectura: no lo toco", 403) from e
        except OSError as e:
            raise ErrorDeServicio(f"no pude escribir {doc.name}: {e}", 500) from e
        # un campo de un proyecto o de una idea (`proyecto:…`, `idea:…`): su colección es el plural de su tipo
        cambios.anotar(config, {"proyecto": "proyectos", "idea": "ideas"}.get(direccion.partition(":")[0], "proyectos"),
                       direccion, c.clave)
        salida = {"valor": nuevo_valor, "antes": antes, "version": version_de(nuevo), "cambio": True, "deshecho": vuelve,
                  "subir": subir, "espera": 0, **({"orden": dijo} if dijo is not None else {})}
        with _candado_pendientes:
            if vuelve:
                viejo = _pendientes.pop(str(doc), None)
                if viejo is not None and viejo.reloj is not None:
                    viejo.reloj.cancel()
                return salida
            p.escrito = nuevo
            p.marcar()
            _pendientes[str(doc)] = p
            if diferido:
                espera = ESPERA if espera is None else espera
                _programar(p, espera)
                salida["espera"] = espera
                return salida
            _pendientes.pop(str(doc), None)
            if p.reloj is not None:
                p.reloj.cancel()
    salida["commit"] = _commitear(p)
    return salida


# ── lo que no subió ───────────────────────────────────────────────────────────────────────────────────────────────

def _ruta_subidas(config) -> Path:
    return Path(getattr(config, "estado", None) or Path.home() / ".local/state/telar") / "campos" / "subidas.json"


def _leer_subidas(config) -> dict:
    try:
        datos = json.loads(_ruta_subidas(config).read_text(encoding="utf-8"))
        return datos if isinstance(datos, dict) else {}
    except (OSError, ValueError):
        return {}


_candado_subidas = threading.Lock()


def _anotar_subida(config, archivo: Path, estado: str, detalle: str) -> None:
    """Lo que pasó con el commit de un archivo: si chocó o falló, queda (la franja lo dice); si salió bien, se va."""
    from datetime import datetime

    if config is None:
        return
    with _candado_subidas:
        datos = _leer_subidas(config)
        clave = str(archivo)
        if not estado:
            if clave not in datos:
                return
            datos.pop(clave)
        else:
            try:
                relativa = Path(archivo).resolve().relative_to(Path(config.raiz).expanduser().resolve()).as_posix()
            except (ValueError, OSError):
                relativa = str(archivo)
            datos[clave] = {"archivo": clave, "relativa": relativa, "estado": estado, "detalle": " ".join(str(detalle).split())[:400],
                            "cuando": datetime.now().isoformat(timespec="seconds")}
        ruta = _ruta_subidas(config)
        try:
            ruta.parent.mkdir(parents=True, exist_ok=True)
            temporal = ruta.with_suffix(".tmp")
            temporal.write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding="utf-8")
            temporal.replace(ruta)
        except OSError:
            return
    from telar import cambios

    cambios.anotar(config, "campos", f"archivo:{clave}", estado or "listo")


def subidas(config) -> list[dict]:
    """Los commits de campos que no subieron (chocaron con lo de arriba, fallaron o apartaron lo ajeno), del más nuevo
    al más viejo: {archivo, relativa, estado, detalle, cuando}."""
    return sorted(_leer_subidas(config).values(), key=lambda d: d.get("cuando", ""), reverse=True)


def visto(config, archivo: str) -> bool:
    """La persona da por visto lo que no subió de ese archivo (lo arregla a mano, o con /sincronizar): deja de salir."""
    with _candado_subidas:
        datos = _leer_subidas(config)
        if archivo not in datos:
            return False
    _anotar_subida(config, Path(archivo), "", "")
    return True


# ── las unidades del perfil: proyectos e iniciativas ──────────────────────────────────────────────────────────────

def declarados(ctx, arquetipo, *, solo_suyos: bool = False) -> tuple[Campo, ...]:
    """Los campos de un arquetipo: los que declara; si su tipo se muestra como las iniciativas (telar.listas), su `estado`
    del vocabulario de `[iniciativas]`; su `prioridad`; el `area` de las `areas` de su perfil; y
    su `lista`, la excepción al tipo de su carpeta. Lo que él declara manda sobre los demás, y los que apaga no van.
    `solo_suyos`, sin los que son de todo el perfil."""
    from telar import listas

    propios = tuple(getattr(arquetipo, "campos", ()) or ())
    if listas.es_iniciativa(ctx.config, arquetipo) and not any(c.clave == "estado" for c in propios):
        estado = de_iniciativas(ctx.config.iniciativas)
        if estado is not None:
            propios = (estado, *propios)
    if solo_suyos:
        return propios
    # un programa no va en ningún tipo (junta proyectos), ni lo de `listar: false`: sin lista, tampoco hay qué priorizar en ella
    listada = () if arquetipo.fuera_de_listas else (PRIORIDAD, *de_listas(ctx.config.dashboard_listas))
    otros = (*listada[:1], *de_areas(getattr(arquetipo, "areas", ()), getattr(arquetipo, "areas_de", None)), *listada[1:])
    # ni el que declara de una manera que este telar no entiende: el de fábrica diría otra cosa en su lugar
    apagados_ = (*getattr(arquetipo, "apagados", ()), *getattr(arquetipo, "ignorados", ()))
    return (*propios, *(c for c in sin_los_de(propios, otros) if c.clave not in apagados_))


def _bloqueo(ctx, c: Campo, fm: dict) -> str:
    """Por qué un campo no se cambia en este objeto, aunque se declare: lo manda otra fuente (`manda`, o el
    `estado_fuente:` de una iniciativa), o no vive en un solo lugar. "" si se cambia."""
    from telar import iniciativas

    if c.manda:
        return f"lo manda {c.manda}: se cambia allá"
    if c.capa_de:
        return f"es una capa de «{c.capa_de}»: cambia ese, y actualiza esta desde su aviso"
    if c.fuente is not None and c.fuente.error:
        return _sin_fuente(c)
    if c.clave == "estado" and c.desde == "estado_desde":
        fuente = iniciativas.fuente(ctx.config.iniciativas, {k: v or "" for k, v in fm.items()})
        if fuente:
            return f"lo manda {fuente} (estado_fuente: {fm.get('estado_fuente')}): se cambia allá"
    donde, clave = c.donde
    if c.parte is not None:
        return "sale de su carpeta: se ve, no se cambia"
    if donde == "otro":
        return f"sale de {clave}: se ve, no se cambia"
    return ""


def partes_de(ctx, arquetipo, documento: Path) -> tuple[str, ...]:
    """Las partes de la carpeta de una unidad (o de su archivo, en un arquetipo que no es por carpeta), contadas desde su
    repositorio: el de `[repos]` de donde viene su arquetipo, o la raíz. Lo que lee un campo `{ruta:N}`."""
    from telar import perfil

    unidad = arquetipo.carpeta_de(Path(documento)) if arquetipo.por_carpeta else Path(documento)
    base = Path(ctx.config.raiz).expanduser()
    if arquetipo.repo:
        base = next((c for n, c in perfil.carpetas_de_repos(ctx.config) if n == arquetipo.repo), base)
    for b in (base, base.resolve()):
        try:
            return Path(unidad).relative_to(b).parts
        except ValueError:
            continue
    try:
        return Path(unidad).resolve().relative_to(base.resolve()).parts
    except ValueError:
        return ()


def _unidades(ctx) -> dict:
    from telar import lectura

    return lectura.indice(ctx.perfil, Path(ctx.config.raiz))


def _carpetas_de(ctx, documento: Path) -> list[Path]:
    from telar import git

    repo = git.repositorio(Path(documento))
    raiz = Path(ctx.config.raiz).expanduser()
    return [x for x in dict.fromkeys([repo, raiz]) if x is not None]


def _leer(documento, cache: dict | None = None) -> str:
    """El texto de un documento; con `cache`, una vez por pedido."""
    from telar import vinetas

    clave = ("texto", str(documento))
    if cache is None:
        return vinetas._leer(Path(documento))
    if clave not in cache:
        cache[clave] = vinetas._leer(Path(documento))
    return cache[clave]


def _en_uso(ctx, es_suya, c: Campo, unidades: dict | None = None, cache: dict | None = None) -> list[str]:
    """Lo que ya dice ese campo en las unidades de los arquetipos para los que `es_suya(a)` (para ofrecer lo que ya se
    usa: las personas, los valores de una lista abierta)."""
    from telar import frontmatter, vinetas

    salida = []
    for _, (a, documento) in (unidades or _unidades(ctx)).items():
        if not es_suya(a):
            continue
        try:
            v, _ = leer_valor(c, _leer(documento, cache))
        except (OSError, vinetas.ErrorDeVineta, frontmatter.ErrorDeFrontmatter):
            continue
        if v:
            salida.append(v)
    return salida


def referencia(ctx, c: Campo, unidades: dict | None = None, rs: list[dict] | None = None) -> Campo:
    """Un campo `referencia` con sus valores: las unidades a que apunta (las de sus arquetipos `a`, o los programas;
    telar.programas), cada una con lo que se escribe (su clave, el nombre de su carpeta) y su nombre, y su ruta como
    sinónimo. Otro campo, tal cual. `rs`: esas unidades, si ya se pidieron (`programas.referidas`)."""
    if c.tipo != "referencia":
        return c
    from telar import programas

    rs = programas.referidas(ctx, c.a, unidades) if rs is None else rs
    return replace(c, valores=tuple(Opcion(valor=r["clave"], nombre=r["nombre"]) for r in rs),
                   sinonimos=tuple((x, r["clave"]) for r in rs for x in r["sinonimos"]))


def con_valores(c: Campo, usados) -> Campo:
    """Una lista con sus valores, en su orden, y después los `usados` que no tiene, lo más usado primero. Lo escrito con
    otras mayúsculas o sin tildes no va dos veces."""
    from collections import Counter

    valores = list(c.valores)
    vistos = {_norma(o.valor) for o in valores} | {_norma(o.nombre) for o in valores if o.nombre} | {_norma(de) for de, _ in c.alias}
    for v, _ in sorted(Counter(" ".join(x.split()) for x in usados if x and x.strip()).items(), key=lambda p: (-p[1], _norma(p[0]))):
        if _norma(v) not in vistos:
            vistos.add(_norma(v))
            valores.append(Opcion(v))
    return replace(c, valores=tuple(valores))


def con_usados(ctx, c: Campo, unidades: dict | None = None, cache: dict | None = None) -> Campo:
    """Una lista abierta con todo lo que ofrece (`con_valores`): lo que ya se usa en las unidades de todo arquetipo que la
    declara igual, que es el mismo campo (el `area` de un perfil, o uno repetido en dos arquetipos). Otro campo, tal cual."""
    if not c.abierta or (c.fuente is not None and c.fuente.error):
        return c
    lo_declara: dict = {}

    def es_suya(a) -> bool:
        clave = (a.repo, a.nombre)
        if clave not in lo_declara:
            lo_declara[clave] = c in declarados(ctx, a)
        return lo_declara[clave]

    return con_valores(c, _en_uso(ctx, es_suya, c, unidades, cache))


def _resolver(ctx, arquetipo, cs: tuple[Campo, ...], documento: Path, unidades: dict | None = None,
              cache: dict | None = None) -> dict[str, dict]:
    """Lo de cada campo que no depende del objeto: las personas que ofrece uno `persona`, y quién es «tú» entre ellas;
    las unidades a que apunta una `referencia` y lo que ya se usa en una lista abierta (`campo`, ya con sus valores)."""
    salida = {}
    for c in cs:
        if c.abierta:
            # el mismo campo en varios arquetipos se junta una vez
            clave = ("abierta", c)
            r = cache.get(clave) if cache is not None else None
            if r is None:
                r = {"campo": con_usados(ctx, c, unidades, cache)}
                if cache is not None:
                    cache[clave] = r
            salida[c.clave] = r
            continue
        if c.tipo == "referencia":
            clave = ("referencia", c.a)
            if cache is None or clave not in cache:
                r = referencia(ctx, c, unidades)
                if cache is None:
                    salida[c.clave] = {"campo": r}
                    continue
                cache[clave] = (r.valores, r.sinonimos)
            valores, sinonimos = cache[clave]
            salida[c.clave] = {"campo": replace(c, valores=valores, sinonimos=sinonimos)}
            continue
        if c.tipo != "persona":
            continue
        clave = (arquetipo.nombre, c.clave)
        if cache is not None and clave in cache:
            salida[c.clave] = cache[clave]
            continue
        lista = personas(c, _en_uso(ctx, lambda a: a.nombre == arquetipo.nombre, c, unidades, cache), conocidas(ctx.config, _carpetas_de(ctx, documento)))
        r = {"personas": lista, "yo": yo_entre(ctx.config, [x["valor"] for x in lista])}
        salida[c.clave] = r
        if cache is not None:
            cache[clave] = r
    for c in cs:
        # uno en capas ofrece también a quienes dicen ellas (ya se juntaron: son campos de su arquetipo)
        if c.capas and c.tipo == "persona":
            suyas = [x for k in (c.clave, *c.capas) if k in salida for x in salida[k]["personas"]]
            lista = sorted({_norma(x["valor"]): x for x in reversed(suyas)}.values(), key=lambda d: _norma(d.get("nombre") or d["valor"]))
            salida[c.clave] = {"personas": lista, "yo": salida[c.clave]["yo"]}
    return salida


def _editables_de(ctx, arquetipo, documento: Path, texto: str, cs: tuple[Campo, ...], resueltos: dict) -> dict[str, dict]:
    from telar import capas, frontmatter

    fm = frontmatter.valores(texto)
    hermanas = filas_de(cs)
    partes = partes_de(ctx, arquetipo, documento) if any(c.parte is not None for c in cs) else ()
    salida = {}
    leidos = {c.clave: leer_valor(c, texto, fm, hermanas, arquetipo, partes) for c in cs}
    por = {c.clave: c for c in cs}
    for c in cs:
        valor, porque = leidos[c.clave]
        porque = _bloqueo(ctx, c, fm) or porque
        r = resueltos.get(c.clave, {})
        suyas = capas.estado(c, por, {k: v for k, (v, _) in leidos.items()}, fm) if c.capas else None
        salida[c.clave] = editable(r.get("campo", c), capas.valor_de(suyas) if suyas else valor, personas=r.get("personas"),
                                   yo=r.get("yo", ""), solo_lectura=porque)
        if suyas:
            salida[c.clave]["capas"] = suyas
    return salida


def de_unidad(ctx, ruta: str, *, unidades: dict | None = None, cache: dict | None = None,
              solo_suyos: bool = False) -> tuple[dict[str, dict], str]:
    """(los campos editables de una unidad del perfil, con su valor de ahora; la versión de su documento). ({}, "") si
    no tiene documento; sin campos, ({}, su versión). `unidades` y `cache`, para quien pide muchas seguidas (lo que no
    depende del objeto se resuelve una vez). `solo_suyos`, solo los que declara su arquetipo (`declarados`)."""
    from telar import vinetas

    unidades = unidades if unidades is not None else _unidades(ctx)
    relativa = ruta.strip().strip("/")
    if relativa not in unidades:
        return {}, ""
    arquetipo, documento = unidades[relativa]
    cs = declarados(ctx, arquetipo, solo_suyos=solo_suyos)
    try:
        texto = _leer(documento, cache)
    except (OSError, vinetas.ErrorDeVineta):
        return {}, ""
    if not cs:
        return {}, version_de(texto)
    return _editables_de(ctx, arquetipo, Path(documento), texto, cs,
                         _resolver(ctx, arquetipo, cs, Path(documento), unidades, cache)), version_de(texto)


def por_tipo(ctx, unidades_lista: list[dict]) -> dict[str, dict]:
    """Para `telar proyectos --json`: la declaración de cada arquetipo que tiene campos (sus columnas, sin valores), y
    en cada unidad de esos, `version`, `valores` (lo que dice cada campo; en uno con `capas`, lo que rige), `capas` (lo de esos:
    telar.capas.estado) y `bloqueados` (el porqué de los que no se cambian en ella). Devuelve {arquetipo: {campo: declaración}}; las unidades se completan en su lugar."""
    from telar import vinetas

    unidades = _unidades(ctx)
    salida: dict[str, dict] = {}
    cache: dict = {}
    for u in unidades_lista:
        par = unidades.get(u.get("ruta", ""))
        if par is None:
            continue
        arquetipo, documento = par
        cs = declarados(ctx, arquetipo)
        if not cs:
            u["valores"] = {}  # ninguno es suyo, aunque otro perfil tenga un arquetipo que se llama igual
            continue
        try:
            texto = _leer(documento, cache)
        except (OSError, vinetas.ErrorDeVineta):
            continue
        resueltos = _resolver(ctx, arquetipo, cs, Path(documento), unidades, cache)
        eds = _editables_de(ctx, arquetipo, Path(documento), texto, cs, resueltos)
        # dos perfiles pueden llamar igual a un arquetipo: los campos de los dos, y cada unidad con los suyos (`valores`)
        for k, e in eds.items():
            salida.setdefault(arquetipo.nombre, {}).setdefault(k, sin_valor(e))
        u["version"] = version_de(texto)
        u["valores"] = {k: e["valor"] for k, e in eds.items()}
        bloqueados = {k: e["solo_lectura"] for k, e in eds.items() if e.get("solo_lectura")}
        if bloqueados:
            u["bloqueados"] = bloqueados
        en_capas = {k: e["capas"] for k, e in eds.items() if e.get("capas")}
        if en_capas:
            u["capas"] = en_capas
    return salida


def _unidad(unidades: dict, ruta: str) -> tuple[str, object, Path]:
    """(su ruta, su arquetipo, su documento) de una unidad del perfil; 404 si no está."""
    from telar.servicios import ErrorDeServicio

    relativa = ruta.strip().strip("/")
    if relativa not in unidades:
        raise ErrorDeServicio(f"el perfil no tiene una unidad «{ruta}» (telar proyectos)", 404)
    arquetipo, documento = unidades[relativa]
    return relativa, arquetipo, Path(documento)


def _relativo(ctx, documento: Path) -> str:
    """La ruta de un documento desde la raíz, si está adentro; si no, entera."""
    raiz = Path(ctx.config.raiz).expanduser().resolve()
    doc = Path(documento).resolve()
    return doc.relative_to(raiz).as_posix() if doc.is_relative_to(raiz) else str(doc)


def cambiar_unidad(ctx, ruta: str, clave: str, valor, version: str = "", *, diferido: bool = True,
                   espera: float | None = None, hoy: date | None = None) -> dict:
    """Cambia un campo de una unidad del perfil en su documento (`escribir`). 404 si no hay esa unidad o ese campo;
    403 si no se cambia aquí (lo manda otra fuente, el archivo es de solo lectura); 422 si el valor no sirve; 409 si
    el documento cambió desde que se leyó."""
    from telar.objetos import direccion_de
    from telar.servicios import ErrorDeServicio

    unidades = _unidades(ctx)
    relativa, arquetipo, documento = _unidad(unidades, ruta)
    cs = {c.clave: c for c in declarados(ctx, arquetipo)}
    if clave not in cs:
        raise ErrorDeServicio(f"un {arquetipo.nombre} no tiene un campo «{clave}» que se cambie"
                              + (f": {', '.join(cs)}" if cs else " (su perfil no declara campos)"), 404)
    c = cs[clave]
    from telar import capas, frontmatter, vinetas

    try:
        fm = frontmatter.valores(vinetas._leer(Path(documento)))
    except (OSError, vinetas.ErrorDeVineta):
        fm = {}
    porque = _bloqueo(ctx, c, fm)
    if porque:
        raise ErrorDeServicio(f"{c.nombre or c.clave}: {porque}", 403)
    c = con_usados(ctx, referencia(ctx, c, unidades), unidades)
    try:
        r = escribir(ctx, Path(documento), c, valor, version, direccion=direccion_de("proyecto", relativa), diferido=diferido,
                     espera=espera, hoy=hoy, hermanas=filas_de(cs.values()), arquetipo=arquetipo)
    except ErrorDeServicio as e:
        if c.capas and e.codigo == 409:  # lo que dice ahora, con de dónde sale
            e.datos = {**(e.datos or {}), "capas": capas.de_documento(ctx, arquetipo, documento, clave)}
        raise
    if c.capas:
        r["capas"] = capas.de_documento(ctx, arquetipo, documento, clave)
    return {"direccion": direccion_de("proyecto", relativa), "campo": clave, "archivo": _relativo(ctx, documento), **r}


def con_campos(arquetipo, cs: tuple[Campo, ...]):
    """El arquetipo con esos campos (para las pruebas y para quien arma un perfil a mano)."""
    return replace(arquetipo, campos=tuple(cs))


# ── las ideas de un producto (telar.productos) ────────────────────────────────────────────────────────────────────

#: el título de una idea: toda idea lo tiene (telar.productos.crear lo exige), así que se cambia sin declararlo. Va en
#: una línea y no se puede dejar vacío
TITULO_IDEA = Campo(clave="titulo", tipo="texto", nombre="título", largo=LARGO)


def de_ideas(d) -> tuple[Campo, ...]:
    """Los campos de las ideas de una declaración de productos (`ideas` de `.telar/productos.yaml`): su `estado` (de
    `estados`, o el que declare `campos.estado`), su `titulo` (`TITULO_IDEA`, o el que se declare) y cada uno de
    `campos`: el que se declara como mapa, tal cual; los de `opciones`, una lista; `responsable`, una persona; los demás,
    un texto. `origen` no: lo pone telar."""
    declarados = {c.clave: c for c in leer(getattr(d.ideas, "declarados", None) or {}, "ideas.campos")}
    estado = declarados.get("estado") or Campo(clave="estado", tipo="lista", nombre="estado", plural="estados",
                                               valores=tuple(Opcion(valor=e, clase=clase_de(e)) for e in d.ideas.estados))
    salida = [estado, declarados.get("titulo") or TITULO_IDEA]
    for k in d.ideas.campos:
        if k in ("estado", "titulo"):
            continue
        if k in declarados:
            salida.append(declarados[k])
        elif k == "origen":
            continue
        elif d.ideas.opciones.get(k):
            salida.append(Campo(clave=k, tipo="lista", valores=tuple(Opcion(valor=v) for v in d.ideas.opciones[k]), vacio=f"sin {k}"))
        elif k == "responsable":
            salida.append(Campo(clave=k, tipo="persona", vacio="sin responsable"))
        else:
            salida.append(Campo(clave=k, tipo="texto", vacio=f"sin {k}"))
    return tuple(salida)


def _personas_de_ideas(ctx, d, c: Campo, cache: dict | None = None) -> dict:
    """Las personas que ofrece un campo `persona` de las ideas: las que ya están en ese campo en las ideas de todos los
    productos de esa declaración, y las que conoce telar."""
    from telar import productos
    from telar.tipos.carpeta import NoExiste

    clave = ("idea", d.repo, c.clave)
    if cache is not None and clave in cache:
        return cache[clave]
    en_uso = []
    for d2, ruta, _, _ in productos._productos(ctx)[0]:
        if d2.repo != d.repo:
            continue
        carpeta = productos._carpeta(ctx.config, ruta, d2)
        for id in carpeta.ids():
            try:
                v = carpeta.leer(id)[0].campos.get(c.clave, "")
            except (NoExiste, ValueError, OSError):
                continue
            if v:
                en_uso.append(v)
    raiz = Path(ctx.config.raiz).expanduser()
    lista = personas(c, en_uso, conocidas(ctx.config, [raiz / d.repo if d.repo else raiz, raiz]))
    r = {"personas": lista, "yo": yo_entre(ctx.config, [x["valor"] for x in lista])}
    if cache is not None:
        cache[clave] = r
    return r


def de_idea(ctx, i: dict, d, cache: dict | None = None) -> dict[str, dict]:
    """Los campos editables de una idea (`productos.ver`), con su valor de ahora."""
    salida = {}
    for c in de_ideas(d):
        valor = i["estado"] if c.clave == "estado" else str(i["campos"].get(c.clave, "") or "")
        r = _personas_de_ideas(ctx, d, c, cache) if c.tipo == "persona" else {}
        salida[c.clave] = editable(c, valor, personas=r.get("personas"), yo=r.get("yo", ""),
                                   solo_lectura=f"lo manda {c.manda}: se cambia allá" if c.manda else "")
    return salida


def cambiar_idea(ctx, direccion: str, clave: str, valor, version: str = "", *, diferido: bool = True,
                 espera: float | None = None, hoy: date | None = None) -> dict:
    """Cambia un campo de una idea en su archivo (telar.tipos.registro: esa línea del frontmatter, y una línea en su
    historia), con versión, el candado de su carpeta y el commit al cerrarse la ventana de deshacer (`escribir`)."""
    from telar import productos
    from telar.servicios import ErrorDeServicio
    from telar.tipos import registro

    try:
        producto, id = productos.partir(direccion)
        d = productos._declaracion_de(ctx, producto)
    except productos.ErrorDeProductos as e:
        raise ErrorDeServicio(str(e), e.codigo) from e
    try:
        cs = {c.clave: c for c in de_ideas(d)}
    except ErrorDeCampos as e:
        raise ErrorDeServicio(f"ideas.campos de su .telar/productos.yaml: {e}", 422) from e
    if clave not in cs:
        raise ErrorDeServicio(f"una idea no tiene un campo «{clave}» que se cambie: {', '.join(cs)}", 404)
    c = cs[clave]
    if c.manda:
        raise ErrorDeServicio(f"{c.nombre or c.clave}: lo manda {c.manda}: se cambia allá", 403)
    carpeta = productos._carpeta(ctx.config, producto, d)
    try:
        archivo = carpeta._archivo(id)
    except Exception as e:  # noqa: BLE001 - un id que no es un nombre de archivo
        raise ErrorDeServicio(str(e), 404) from e
    defecto = d.ideas.estados[0] if clave == "estado" and d.ideas.estados else ""

    def leer_(texto: str) -> tuple[str, str]:
        return registro.REGISTRO.leer(texto, id).campos.get(clave, "") or defecto, ""

    def transformar(texto: str, v: str, _dia: str) -> tuple[str, str]:
        r = registro.REGISTRO.leer(texto, id)
        nuevo = registro.REGISTRO.escribir(texto, r, registro.cambiar(r, {clave: v}))
        if registro.REGISTRO.leer(nuevo, id).campos.get(clave, "") != v:
            raise ValueError("lo escrito no se relee igual; no se escribió")
        return nuevo, r.campos.get(clave, "") or defecto

    r = escribir(ctx, archivo, c, valor, version, direccion=f"idea:{producto}/{id}", diferido=diferido, espera=espera, hoy=hoy,
                 leer=leer_, transformar=transformar, candado=carpeta.ruta / ".telar-escribe.lock")
    raiz = Path(ctx.config.raiz).expanduser().resolve()
    doc = Path(archivo).resolve()
    return {"direccion": f"idea:{producto}/{id}", "campo": clave,
            "archivo": doc.relative_to(raiz).as_posix() if doc.is_relative_to(raiz) else str(doc), **r}


# ── los de un módulo ([objetos.<tipo>.campos.<campo>]) ────────────────────────────────────────────────────────────

def de_modulo(ctx, cs: tuple[Campo, ...], valores: dict) -> dict[str, dict]:
    """Los campos editables de un objeto de un módulo: los que declara su manifiesto, con el valor que da su `ver` (en
    `campos`). Sin `escribir`, de solo lectura."""
    conocidas_ = None
    salida = {}
    for c in cs:
        lista = None
        if c.tipo == "persona":
            conocidas_ = conocidas(ctx.config) if conocidas_ is None else conocidas_
            lista = personas(c, [], conocidas_)
        porque = f"lo manda {c.manda}: se cambia allá" if c.manda else "" if c.escribir else "su módulo no dice cómo se escribe"
        salida[c.clave] = editable(c, str(valores.get(c.clave, "") or ""), personas=lista,
                                   yo=yo_entre(ctx.config, [x["valor"] for x in lista or []]), solo_lectura=porque)
    return salida
