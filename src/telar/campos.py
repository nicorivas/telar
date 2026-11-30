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
campos) y, si otra fuente lo manda, `manda` (se ve y no se cambia: el globo dice por qué). Solo se cambia lo que sale de
un solo lugar: lo que sale de la ruta (`{ruta:-2}`) o de una plantilla se ve, no se cambia.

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
           "de_unidad", "cambiar_unidad", "por_tipo", "subidas", "visto", "ESPERA"]

TIPOS = ("lista", "persona", "fecha", "texto", "numero", "referencia")
#: los que se eligen de una lista cerrada: la de sus `valores`, o la de las unidades a que apunta (`referencia`)
CERRADOS = ("lista", "referencia")
#: lo que puede llevar la declaración de un campo
CLAVES = {"tipo", "nombre", "plural", "valores", "sinonimos", "vacio", "en", "manda", "min", "max", "entero", "unidad",
          "largo", "desde", "escribir", "a", "vacios", "columna"}
#: dónde va la columna de un campo en la lista de proyectos, de fábrica (`columna`): antes del nombre
COLUMNAS = ("antes",)
#: cuánto espera el commit después del último cambio de un archivo (segundos): los 8 de la ventana de deshacer de la
#: página, más lo que tarda en llegar un deshacer que se apretó al final
ESPERA = 10.0
#: lo más largo de un texto o una persona, si el campo no dice su `largo`
LARGO = 200
#: lo más largo que se ofrece como persona de lo que ya se usa en un campo: más que eso es una explicación, no un nombre
LARGO_PERSONA = 60
#: las clases de estado (telar.iniciativas.CLASES): cómo se dibuja cada valor de una lista de estados
CLASES = ("idea", "preparacion", "curso", "pausa", "terminada", "descartada")


class ErrorDeCampos(ValueError):
    """La declaración de un campo no se entiende."""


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
    #: su columna en la lista de proyectos se ve de fábrica, y dónde: "antes" (del nombre); "" no se ve de fábrica
    columna: str = ""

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


def _opciones(v, contexto: str) -> tuple[Opcion, ...]:
    if v is None:
        return ()
    if not isinstance(v, list):
        raise ErrorDeCampos(f"{contexto}: se esperaba una lista de valores")
    salida, vistos = [], set()
    for i, x in enumerate(v):
        if isinstance(x, dict):
            sobra = set(x) - {"valor", "nombre", "clase"}
            if sobra:
                raise ErrorDeCampos(f"{contexto}[{i}]: claves que telar no conoce: {', '.join(sorted(sobra))}")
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


def uno(clave: str, cuerpo, contexto: str) -> Campo:
    """Un campo de su declaración (un mapa, o solo el tipo: `horas: numero`). ErrorDeCampos si no se entiende."""
    if isinstance(cuerpo, str):
        cuerpo = {"tipo": cuerpo}
    if not isinstance(cuerpo, dict):
        raise ErrorDeCampos(f"{contexto}: se esperaba un mapa (tipo, valores…)")
    if not re.fullmatch(r"[A-Za-z_][\w-]*", clave or ""):
        raise ErrorDeCampos(f"{contexto}: «{clave}» no sirve de nombre de campo (letras, números, _ y -)")
    sobra = set(cuerpo) - CLAVES
    if sobra:
        raise ErrorDeCampos(f"{contexto}: claves que telar no conoce: {', '.join(sorted(sobra))}")
    tipo = cuerpo.get("tipo", "texto")
    if tipo not in TIPOS:
        raise ErrorDeCampos(f"{contexto}.tipo: {tipo!r} no es uno de {', '.join(TIPOS)}")
    valores = _opciones(cuerpo.get("valores"), f"{contexto}.valores")
    if tipo == "lista" and not valores:
        raise ErrorDeCampos(f"{contexto}: una lista sin `valores` no ofrece nada que elegir")
    sinonimos = cuerpo.get("sinonimos") or {}
    if not isinstance(sinonimos, dict):
        raise ErrorDeCampos(f"{contexto}.sinonimos: se esperaba un mapa (lo escrito: el valor)")
    pares = tuple((_texto(k, f"{contexto}.sinonimos"), _texto(v, f"{contexto}.sinonimos.{k}")) for k, v in sinonimos.items())
    for de, a in pares:
        if not any(_norma(a) == _norma(o.valor) for o in valores):
            raise ErrorDeCampos(f"{contexto}.sinonimos.{de}: «{a}» no es uno de sus valores")
    if tipo == "referencia" and valores:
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
              a=tuple(" ".join(x.split()) for x in a), vacios=tuple(" ".join(str(x).split()) for x in vacios), columna=columna)
    if c.desde and not re.fullmatch(r"[A-Za-z_][\w-]*", c.desde):
        raise ErrorDeCampos(f"{contexto}.desde: la clave del frontmatter donde se anota el día del cambio")
    if c.min is not None and c.max is not None and c.min > c.max:
        raise ErrorDeCampos(f"{contexto}: min es más que max")
    return c


def leer(datos, contexto: str = "campos") -> tuple[Campo, ...]:
    """Los campos de una declaración (un mapa campo → su forma), en su orden. ErrorDeCampos si alguno no se entiende."""
    if datos is None:
        return ()
    if not isinstance(datos, dict):
        raise ErrorDeCampos(f"{contexto}: se esperaba un mapa (campo: su forma)")
    return tuple(uno(str(k), v, f"{contexto}.{k}") for k, v in datos.items())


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


# ── los valores ───────────────────────────────────────────────────────────────────────────────────────────────────

def opcion_de(c: Campo, escrito: str) -> Opcion | None:
    """La opción de una lista que dice lo escrito (su valor, su nombre o un sinónimo, sin tildes ni mayúsculas)."""
    n = _norma(escrito)
    if not n:
        return None
    for o in c.valores:
        if n in (_norma(o.valor), _norma(o.nombre)):
            return o
    a = next((a for de, a in c.sinonimos if _norma(de) == n), None)
    return next((o for o in c.valores if _norma(o.valor) == _norma(a)), None) if a else None


def canonico(c: Campo, escrito: str) -> str:
    """Cómo se compara un valor: el de su opción si es de la lista; si no, tal cual (sin espacios de más)."""
    o = opcion_de(c, escrito) if c.tipo in CERRADOS else None
    return o.valor if o else " ".join(str(escrito or "").split())


def _sin_ceros(n: float) -> str:
    return str(int(n)) if float(n).is_integer() else repr(float(n))


def valor_de(c: Campo, pedido) -> str:
    """Lo que se escribe para lo pedido, o ErrorDeServicio 422 con lo que sirve (`valores`, para una lista). "" quita el
    valor, si se puede (`vacio`)."""
    from telar.servicios import ErrorDeServicio

    nombre = c.nombre or c.clave
    t = "" if pedido is None else str(pedido)
    if "\n" in t or "\r" in t:
        raise ErrorDeServicio(f"{nombre} va en una línea", 422)
    t = t.strip()
    if not t:
        if c.vacio:
            return ""
        raise ErrorDeServicio(f"{nombre} no puede quedar vacío", 422)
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
                         **({"clase": clase} if (clase := o.clase or clase_de(o.valor)) else {})} for o in c.valores]
        if c.sinonimos:
            d["sinonimos"] = dict(c.sinonimos)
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
    if solo_lectura:
        d["solo_lectura"] = solo_lectura
    return d


def declaracion(c: Campo) -> dict:
    """La declaración de un campo como JSON (`telar perfil --json`): lo de `editable` sin valor, y dónde vive, quién lo
    manda y dónde anota el día del cambio."""
    d = sin_valor(editable(c, ""))
    d["en"] = c.en or f"{{frontmatter:{c.clave}}}"
    d.update({k: v for k, v in (("manda", c.manda), ("desde", c.desde), ("escribir", c.escribir)) if v})
    if c.vacios:
        d["vacios"] = list(c.vacios)
    return d


def sin_valor(e: dict) -> dict:
    """Un editable sin lo de un objeto (su valor y su porqué): la declaración de una columna, para una tabla."""
    return {k: v for k, v in e.items() if k not in ("valor", "solo_lectura")}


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

def leer_valor(c: Campo, texto: str, fm: dict | None = None) -> tuple[str, str]:
    """(lo que dice el documento en ese campo, por qué no se puede cambiar ahí: "" si se puede)."""
    from telar import frontmatter

    donde, clave = c.donde
    if donde == "frontmatter":
        fm = frontmatter.valores(texto) if fm is None else fm
        v = fm.get(clave, "")
        if v is None:
            return "", f"`{clave}:` de su frontmatter es una lista o un bloque: se cambia a mano"
        return _sin_relleno(c, v), ""
    if donde == "campo":
        v = frontmatter.celda(texto, clave)
        if v is None:
            return "", f"no tiene una sola fila «{clave}» en su tabla de campos: se cambia a mano"
        return _sin_relleno(c, v.replace("**", "").strip()), ""
    return "", f"sale de {clave}: se ve, no se cambia"


def _sin_relleno(c: Campo, valor: str) -> str:
    """El valor, o "" si es de los que cuentan como sin valor (`vacios`: «Por asignar», «—»)."""
    return "" if valor and any(_norma(valor) == _norma(x) for x in c.vacios) else valor


def _con_valor(c: Campo, texto: str, valor: str, hoy: str) -> tuple[str, str]:
    """(el texto con el valor escrito en su lugar, lo que decía)."""
    from telar import frontmatter

    donde, clave = c.donde
    if donde == "frontmatter":
        pares = [(clave, valor)] + ([(c.desde, hoy)] if c.desde else [])
        nuevo, antes = frontmatter.con_valores(texto, pares)
        return nuevo, antes[clave]
    if donde == "campo":
        return frontmatter.con_celda(texto, clave, valor)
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
    partes = []
    for (direccion, clave), (antes, ahora, c) in p.cambios.items():
        if canonico(c, antes) != canonico(c, ahora):
            partes.append(f"{direccion} · {clave}: {antes or '—'} → {ahora or '—'}")
    return "campos: " + ("; ".join(partes) or p.archivo.name)


def _commitear(p: _Pendiente) -> str:
    """El commit de ese archivo, solo ese, y su subida si va (telar.temas.subir); lo que choca o falla, a `subidas`.
    Cómo terminó (el `estado` de telar.git.Resultado: commiteado, subido, nada, choque, fallo, apartado), o
    `sin-git` si el archivo no está en un repositorio."""
    from telar import temas

    config = p.config
    try:
        res = temas.subir(p.archivo, estado=getattr(config, "estado", None), empujar=p.subir, mensaje=_mensaje(p))
    except Exception as e:  # noqa: BLE001 - un commit que falla no tumba la API: queda dicho
        _anotar_subida(config, p.archivo, "fallo", f"{type(e).__name__}: {e}")
        return "fallo"
    if res is None:
        return "sin-git"
    if res.estado in ("choque", "fallo", "apartado"):
        _anotar_subida(config, p.archivo, res.estado, res.detalle)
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


def escribir(ctx, documento: Path, c: Campo, valor, version: str = "", *, direccion: str, diferido: bool = True,
             espera: float | None = None, hoy: date | None = None, leer=None, transformar=None,
             candado: Path | None = None) -> dict:
    """Escribe el valor de un campo en su documento, con la versión que se leyó (409 si cambió, con lo que dice ahora y
    de quién), y deja su commit programado (`diferido`) o lo hace ahora. Lo que quedó: {valor, antes, version, cambio,
    deshecho, subir, espera, commit?}. Volver dentro de la ventana a lo de antes (deshacer) deja el archivo como estaba
    y sin commit (`deshecho`).

    `leer(texto)` → (lo que dice, por qué no se cambia) y `transformar(texto, valor, hoy)` → (el texto nuevo, lo que
    decía), para un documento con otro formato (una idea, telar.tipos.registro); sin ellos, el frontmatter o la celda
    de su `en`. `candado`: el de otro escritor del mismo archivo, que se toma también."""
    from telar import frontmatter, vinetas
    from telar.servicios import ErrorDeServicio

    config = ctx.config
    doc = Path(documento).resolve()
    nombre = c.nombre or c.clave
    leer = leer or (lambda texto: leer_valor(c, texto))
    transformar = transformar or (lambda texto, v, dia: _con_valor(c, texto, v, dia))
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
        salida = {"valor": nuevo_valor, "antes": antes, "version": version_de(nuevo), "cambio": True, "deshecho": vuelve,
                  "subir": subir, "espera": 0}
        with _candado_pendientes:
            if vuelve:
                viejo = _pendientes.pop(str(doc), None)
                if viejo is not None and viejo.reloj is not None:
                    viejo.reloj.cancel()
                return salida
            p.escrito = nuevo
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
            pass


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

def declarados(ctx, arquetipo) -> tuple[Campo, ...]:
    """Los campos de un arquetipo: los que declara su perfil y, si es de los que un modo llama iniciativas, su
    `estado` del vocabulario de `[iniciativas]` (si el perfil no declara uno propio)."""
    from telar import iniciativas

    propios = tuple(getattr(arquetipo, "campos", ()) or ())
    if any(c.clave == "estado" for c in propios):
        return propios
    if arquetipo.nombre.lower() in iniciativas.arquetipos(ctx.config):
        estado = de_iniciativas(ctx.config.iniciativas)
        if estado is not None:
            return (estado, *propios)
    return propios


def _bloqueo(ctx, c: Campo, fm: dict) -> str:
    """Por qué un campo no se cambia en este objeto, aunque se declare: lo manda otra fuente (`manda`, o el
    `estado_fuente:` de una iniciativa), o no vive en un solo lugar. "" si se cambia."""
    from telar import iniciativas

    if c.manda:
        return f"lo manda {c.manda}: se cambia allá"
    if c.clave == "estado" and c.desde == "estado_desde":
        fuente = iniciativas.fuente(ctx.config.iniciativas, {k: v or "" for k, v in fm.items()})
        if fuente:
            return f"lo manda {fuente} (estado_fuente: {fm.get('estado_fuente')}): se cambia allá"
    donde, clave = c.donde
    if donde == "otro":
        return f"sale de {clave}: se ve, no se cambia"
    return ""


def _unidades(ctx) -> dict:
    from telar import lectura

    return lectura.indice(ctx.perfil, Path(ctx.config.raiz))


def _carpetas_de(ctx, documento: Path) -> list[Path]:
    from telar import git

    repo = git.repositorio(Path(documento))
    raiz = Path(ctx.config.raiz).expanduser()
    return [x for x in dict.fromkeys([repo, raiz]) if x is not None]


def _en_uso(ctx, arquetipo, c: Campo, unidades: dict | None = None) -> list[str]:
    """Lo que ya dice ese campo en las unidades de ese arquetipo (para ofrecer las personas que ya se usan)."""
    from telar import frontmatter, vinetas

    salida = []
    for _, (a, documento) in (unidades or _unidades(ctx)).items():
        if a.nombre != arquetipo.nombre:
            continue
        try:
            v, _ = leer_valor(c, vinetas._leer(Path(documento)))
        except (OSError, vinetas.ErrorDeVineta, frontmatter.ErrorDeFrontmatter):
            continue
        if v:
            salida.append(v)
    return salida


def referencia(ctx, c: Campo, unidades: dict | None = None) -> Campo:
    """Un campo `referencia` con sus valores: las unidades a que apunta (las de sus arquetipos `a`, o los programas;
    telar.programas), cada una con lo que se escribe (su clave, el nombre de su carpeta) y su nombre, y su ruta como
    sinónimo. Otro campo, tal cual."""
    if c.tipo != "referencia":
        return c
    from telar import programas

    rs = programas.referidas(ctx, c.a, unidades)
    return replace(c, valores=tuple(Opcion(valor=r["clave"], nombre=r["nombre"]) for r in rs),
                   sinonimos=tuple((x, r["clave"]) for r in rs for x in r["sinonimos"]))


def _resolver(ctx, arquetipo, cs: tuple[Campo, ...], documento: Path, unidades: dict | None = None,
              cache: dict | None = None) -> dict[str, dict]:
    """Lo de cada campo que no depende del objeto: las personas que ofrece uno `persona`, y quién es «tú» entre ellas;
    las unidades a que apunta una `referencia` (`campo`, ya con sus valores)."""
    salida = {}
    for c in cs:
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
        lista = personas(c, _en_uso(ctx, arquetipo, c, unidades), conocidas(ctx.config, _carpetas_de(ctx, documento)))
        r = {"personas": lista, "yo": yo_entre(ctx.config, [x["valor"] for x in lista])}
        salida[c.clave] = r
        if cache is not None:
            cache[clave] = r
    return salida


def _editables_de(ctx, arquetipo, documento: Path, texto: str, cs: tuple[Campo, ...], resueltos: dict) -> dict[str, dict]:
    from telar import frontmatter

    fm = frontmatter.valores(texto)
    salida = {}
    for c in cs:
        valor, porque = leer_valor(c, texto, fm)
        porque = _bloqueo(ctx, c, fm) or porque
        r = resueltos.get(c.clave, {})
        salida[c.clave] = editable(r.get("campo", c), valor, personas=r.get("personas"), yo=r.get("yo", ""), solo_lectura=porque)
    return salida


def de_unidad(ctx, ruta: str, *, unidades: dict | None = None, cache: dict | None = None) -> tuple[dict[str, dict], str]:
    """(los campos editables de una unidad del perfil, con su valor de ahora; la versión de su documento). ({}, "") si
    no tiene documento; sin campos, ({}, su versión). `unidades` y `cache`, para quien pide muchas seguidas (lo que no
    depende del objeto se resuelve una vez)."""
    from telar import vinetas

    unidades = unidades if unidades is not None else _unidades(ctx)
    relativa = ruta.strip().strip("/")
    if relativa not in unidades:
        return {}, ""
    arquetipo, documento = unidades[relativa]
    cs = declarados(ctx, arquetipo)
    try:
        texto = vinetas._leer(Path(documento))
    except (OSError, vinetas.ErrorDeVineta):
        return {}, ""
    if not cs:
        return {}, version_de(texto)
    return _editables_de(ctx, arquetipo, Path(documento), texto, cs,
                         _resolver(ctx, arquetipo, cs, Path(documento), unidades, cache)), version_de(texto)


def por_tipo(ctx, unidades_lista: list[dict]) -> dict[str, dict]:
    """Para `telar proyectos --json`: la declaración de cada arquetipo que tiene campos (sus columnas, sin valores), y
    en cada unidad de esos, `version`, `valores` (lo que dice cada campo) y `bloqueados` (el porqué de los que no se
    cambian en ella). Devuelve {arquetipo: {campo: declaración}}; las unidades se completan en su lugar."""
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
            continue
        try:
            texto = vinetas._leer(Path(documento))
        except (OSError, vinetas.ErrorDeVineta):
            continue
        resueltos = _resolver(ctx, arquetipo, cs, Path(documento), unidades, cache)
        eds = _editables_de(ctx, arquetipo, Path(documento), texto, cs, resueltos)
        if arquetipo.nombre not in salida:
            salida[arquetipo.nombre] = {k: sin_valor(e) for k, e in eds.items()}
        u["version"] = version_de(texto)
        u["valores"] = {k: e["valor"] for k, e in eds.items()}
        bloqueados = {k: e["solo_lectura"] for k, e in eds.items() if e.get("solo_lectura")}
        if bloqueados:
            u["bloqueados"] = bloqueados
    return salida


def cambiar_unidad(ctx, ruta: str, clave: str, valor, version: str = "", *, diferido: bool = True,
                   espera: float | None = None, hoy: date | None = None) -> dict:
    """Cambia un campo de una unidad del perfil en su documento (`escribir`). 404 si no hay esa unidad o ese campo;
    403 si no se cambia aquí (lo manda otra fuente, el archivo es de solo lectura); 422 si el valor no sirve; 409 si
    el documento cambió desde que se leyó."""
    from telar.objetos import direccion_de
    from telar.servicios import ErrorDeServicio

    unidades = _unidades(ctx)
    relativa = ruta.strip().strip("/")
    if relativa not in unidades:
        raise ErrorDeServicio(f"el perfil no tiene una unidad «{ruta}» (telar proyectos)", 404)
    arquetipo, documento = unidades[relativa]
    cs = {c.clave: c for c in declarados(ctx, arquetipo)}
    if clave not in cs:
        raise ErrorDeServicio(f"un {arquetipo.nombre} no tiene un campo «{clave}» que se cambie"
                              + (f": {', '.join(cs)}" if cs else " (su perfil no declara campos)"), 404)
    c = cs[clave]
    from telar import frontmatter, vinetas

    try:
        fm = frontmatter.valores(vinetas._leer(Path(documento)))
    except (OSError, vinetas.ErrorDeVineta):
        fm = {}
    porque = _bloqueo(ctx, c, fm)
    if porque:
        raise ErrorDeServicio(f"{c.nombre or c.clave}: {porque}", 403)
    c = referencia(ctx, c, unidades)
    r = escribir(ctx, Path(documento), c, valor, version, direccion=direccion_de("proyecto", relativa), diferido=diferido,
                 espera=espera, hoy=hoy)
    raiz = Path(ctx.config.raiz).expanduser().resolve()
    doc = Path(documento).resolve()
    return {"direccion": direccion_de("proyecto", relativa), "campo": clave,
            "archivo": doc.relative_to(raiz).as_posix() if doc.is_relative_to(raiz) else str(doc), **r}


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
