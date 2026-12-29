"""Las vistas: qué se muestra en la página y dónde aparece. Se declaran igual en la configuración (`[vistas.<clave>]`)
y en el `modulo.toml` de un módulo (docs/configuracion.md, `[vistas]`; docs/modulos.md).

    [vistas.correo]
    aparece = "pestana"              # una pestaña del dashboard
    comando = ["mi-correo", "--json"]

Una vista es **una fuente** (`comando`, `archivo`, `url`, o `carpeta`/`en`) y **un lugar** (`aparece`). `leer` la valida y
da lo que pide ese lugar: un `Bloque` (pestana), una `App` (apps), una `Seccion` (hilos), un `Resultado` (dia) o una
`Franja` (decisiones), las clases de telar.config. Lo usan la configuración (`de_la_configuracion`) y los módulos (telar.modulos.leer).

**La forma de antes.** `[bloques]`, `[apps]`, `[secciones]` y `[resultados]` en la configuración, y `[pestana]`, `[app]` y
`[resultado]` en un módulo. Se siguen leyendo: `leer_de_antes` las traduce a una vista y las pasa por el mismo `leer`.
`telar doctor` avisa de cada una y `telar vista --migrar` las reescribe (telar.vistas_migrar). `[vistas] antes = "no"` deja
de leerlas: se quedan fuera, y doctor lo dice. Retirarlas del todo es borrar `DE_ANTES`, `DE_ANTES_DEL_MODULO`,
`leer_de_antes`, `como_vista` y telar.vistas_migrar.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from telar.config import (DENTRO_DE, PESTANA_RETIRADA, PESTANAS_RETIRADAS, App, Bloque, ErrorDeConfig, Franja, Resultado,
                          Seccion, Vista, _tabla, _valor_toml, clave_toml)

__all__ = ["LUGARES", "DE_ANTES", "DE_ANTES_DEL_MODULO", "Leida", "leer", "leer_de_antes", "de_la_configuracion",
           "como_vista", "vista_en_toml"]

#: dónde puede aparecer una vista (`aparece`), con las claves que acepta ahí además de `aparece` y `nombre`
CLAVES = {
    "pestana": {"comando", "color", "tecla", "dentro", "atajo"},
    "apps": {"comando", "archivo", "url", "memoria", "descripcion"},
    "hilos": {"hilos", "comando"},
    "dia": {"carpeta", "en", "comentar", "prefijo", "pasadas"},
    "decisiones": {"comando", "pestana"},
    # la pestaña del plan se sacó: una vista que iba ahí se lee y se deja fuera (`Leida.retirada`)
    PESTANA_RETIRADA: {"comando", "color", "tecla"},
}
#: los lugares que se pueden pedir
LUGARES = tuple(x for x in CLAVES if x != PESTANA_RETIRADA)

#: las claves que dejan un solo lugar posible: con una de ellas, `aparece` se puede callar. `comando` no está porque sirve
#: en tres (docs/propuestas/vistas.md, decisión 2), ni `color` y `tecla`, que no dicen qué se muestra.
_LUGAR_POR_CLAVE = {"archivo": "apps", "url": "apps", "memoria": "apps", "descripcion": "apps",
                    "hilos": "hilos", **{k: "dia" for k in CLAVES["dia"]}}

COLORES = ("azul", "amarillo", "verde", "rojo", "magenta", "cian", "violeta")


@dataclass(frozen=True, slots=True)
class Leida:
    """Una vista ya validada: cuál es (`vista`) y lo que pide su lugar (`cosa`: Bloque, App, Seccion, Resultado o Franja).
    `retirada`: lo que decía para ir en una pestaña que ya no está (`aparece = "plan"`); entonces no hay `cosa`."""

    vista: Vista
    cosa: Bloque | App | Seccion | Resultado | Franja | None
    retirada: str = ""


def lugar(cuerpo: dict, donde: str) -> str:
    """Dónde aparece: lo que dice `aparece`, o el único lugar que dejan sus claves."""
    if "aparece" in cuerpo:
        aparece = cuerpo["aparece"]
        if not isinstance(aparece, str) or aparece not in CLAVES:
            raise ErrorDeConfig(f"{donde}.aparece: {', '.join(LUGARES[:-1])} o {LUGARES[-1]}; llegó {aparece!r}")
        return aparece
    # sin `aparece`, `en` la haría un resultado por día y el error culparía a la fuente (decisión 8)
    fuente = next((f for f in ("comando", "archivo", "url") if f in cuerpo), None)
    if "en" in cuerpo and fuente:
        raise ErrorDeConfig(f"{donde}.en: no va con {fuente}: en es la máquina donde vive la fuente, y un"
                            f" {fuente} todavía no puede vivir en otra")
    lugares = sorted({_LUGAR_POR_CLAVE[k] for k in cuerpo if k in _LUGAR_POR_CLAVE})
    if len(lugares) == 1:
        return lugares[0]
    if len(lugares) > 1:
        raise ErrorDeConfig(f"{donde}: sus claves son de lugares distintos ({' y '.join(lugares)}): di cuál con aparece")
    if "comando" in cuerpo:
        raise ErrorDeConfig(f"{donde}.aparece: con comando, di dónde aparece: pestana, apps, hilos o decisiones")
    raise ErrorDeConfig(f"{donde}: falta qué muestra (comando, archivo, url, hilos o carpeta)")


def leer(clave: str, cuerpo: object, donde: str = "", *, modulo: str = "", dice: dict[str, str] | None = None) -> Leida:
    """Una vista validada. `donde`: cómo se nombra en un error («vistas.correo»). `dice`: cómo se escribía cada clave en la
    forma de antes (`comando` era `pagina` en una app), para que su error nombre lo que está en el archivo."""
    donde = donde or f"vistas.{clave}"
    cuerpo = _tabla(cuerpo, donde)
    aparece = lugar(cuerpo, donde)
    sobra = sorted(set(cuerpo) - CLAVES[aparece] - {"aparece", "nombre"})
    if sobra:
        if sobra[0] in set().union(*CLAVES.values()):
            raise ErrorDeConfig(f"{donde}.{sobra[0]}: no va con aparece = \"{aparece}\"")
        raise ErrorDeConfig(f"{donde}.{sobra[0]}: no existe")
    nombrar = dict(dice or {})

    def falla(campo: str, texto: str) -> ErrorDeConfig:
        return ErrorDeConfig(f"{donde}.{nombrar.get(campo, campo)}: {texto}")

    cosa = _LEEN[aparece](clave, cuerpo, donde, falla, lambda campo: nombrar.get(campo, campo))
    retirada = cosa if isinstance(cosa, str) else ""
    return Leida(Vista(clave=clave, aparece=aparece, modulo=modulo, donde=donde), None if retirada else cosa, retirada)


Falla = Callable[[str, str], ErrorDeConfig]


def _pestana(clave: str, cuerpo: dict, donde: str, falla: Falla, dice) -> Bloque | str:
    """Una pestaña del dashboard; o por qué se deja fuera, si iba en una que ya no está."""
    if "comando" not in cuerpo:
        raise ErrorDeConfig(f"{donde}: falta comando, el que imprime la página")
    comando = cuerpo["comando"]
    if not isinstance(comando, list) or not comando or not all(isinstance(x, str) and x for x in comando):
        raise falla("comando", f"se esperaba una lista de palabras, llegó {comando!r}")
    color = cuerpo.get("color", "cian")
    if color not in COLORES:
        raise falla("color", f"{', '.join(COLORES[:-1])} o {COLORES[-1]}")
    nombre = cuerpo.get("nombre", clave)
    if not isinstance(nombre, str) or not nombre.strip():
        raise falla("nombre", "se esperaba un texto")
    tecla = cuerpo.get("tecla", "")
    if not isinstance(tecla, str) or len(tecla) > 1:
        raise falla("tecla", f"se esperaba una letra, llegó {tecla!r}")
    # si vale (con modificador, libre) lo dice telar doctor; aquí, solo que sea un texto
    atajo = cuerpo.get("atajo", "")
    if not isinstance(atajo, str):
        raise falla("atajo", f"se esperaba un texto como «⌥W», llegó {atajo!r}")
    dentro = cuerpo.get("dentro", "")
    if dentro not in ("", *PESTANAS_RETIRADAS, *DENTRO_DE):
        raise falla("dentro", f"{', '.join(DENTRO_DE[:-1])} o {DENTRO_DE[-1]}; llegó {dentro!r}")
    if dentro in PESTANAS_RETIRADAS:
        return f'dentro = "{dentro}"'
    return Bloque(clave=clave, nombre=nombre.strip(), comando=tuple(comando), color=color, tecla=tecla,
                  atajo=atajo.strip(), dentro=dentro)


def _plan(clave: str, cuerpo: dict, donde: str, falla: Falla, dice) -> str:
    """Lo que iba arriba de la pestaña del plan, que se sacó: se valida igual y se deja fuera."""
    _pestana(clave, cuerpo, donde, falla, dice)
    return f'aparece = "{PESTANA_RETIRADA}"'


def _app(clave: str, cuerpo: dict, donde: str, falla: Falla, dice) -> App:
    textos = {}
    for campo in ("nombre", "descripcion", "archivo", "url", "memoria"):
        v = cuerpo.get(campo, "")
        if not isinstance(v, str):
            raise falla(campo, f"se esperaba un texto, llegó {v!r}")
        textos[campo] = v.strip()
    comando = cuerpo.get("comando", [])
    if not isinstance(comando, list) or not all(isinstance(x, str) and x.strip() for x in comando):
        raise falla("comando", f"se esperaba una lista de textos (el comando), llegó {comando!r}")
    fuentes = [dice(f) for f in ("comando", "archivo", "url") if (comando if f == "comando" else textos[f])]
    if len(fuentes) != 1:
        raise ErrorDeConfig(f"{donde}: se esperaba una sola de {dice('comando')}, archivo o url"
                            + (f", llegaron {' y '.join(fuentes)}" if fuentes else ""))
    for campo, fin in (("archivo", ".html"), ("memoria", ".json")):
        if textos[campo]:
            textos[campo] = str(Path(textos[campo]).expanduser())
            if not textos[campo].endswith(fin) or not Path(textos[campo]).is_absolute():
                raise falla(campo, f"se esperaba la ruta absoluta de un {fin}")
    if textos["memoria"] and not textos["archivo"]:
        raise falla("memoria", "solo vale con archivo")
    if textos["url"] and not textos["url"].startswith(("http://", "https://")):
        raise falla("url", "se esperaba http:// o https://")
    return App(clave=clave, nombre=textos["nombre"] or clave, descripcion=textos["descripcion"], pagina=tuple(comando),
               archivo=textos["archivo"], url=textos["url"], memoria=textos["memoria"])


def _hilos(clave: str, cuerpo: dict, donde: str, falla: Falla, dice) -> Seccion:
    nombre = cuerpo.get("nombre", clave)
    if not isinstance(nombre, str) or not nombre.strip():
        raise falla("nombre", f"se esperaba un texto, llegó {nombre!r}")
    for campo in ("hilos", "comando"):
        valor = cuerpo.get(campo, [])
        if not isinstance(valor, list) or not all(isinstance(x, str) and x.strip() for x in valor):
            raise falla(campo, f"se esperaba una lista de textos, llegó {valor!r}")
    return Seccion(clave=clave, nombre=nombre.strip(), hilos=tuple(x.strip() for x in cuerpo.get("hilos", [])),
                   home=tuple(cuerpo.get("comando", [])))


def _dia(clave: str, cuerpo: dict, donde: str, falla: Falla, dice) -> Resultado:
    comentar = cuerpo.get("comentar", [])
    if not isinstance(comentar, list) or not all(isinstance(x, str) and x.strip() for x in comentar):
        raise falla("comentar", f"se esperaba una lista de palabras, llegó {comentar!r}")
    valores: dict = {"comentar": tuple(comentar)}
    for campo in ("carpeta", "en", "nombre", "prefijo", "pasadas"):
        v = cuerpo.get(campo, "")
        if not isinstance(v, str):
            raise falla(campo, f"se esperaba un texto, llegó {v!r}")
        valores[campo] = v.strip()
    if valores["pasadas"]:
        from telar.pasadas import ESQUEMAS

        if valores["pasadas"] not in ESQUEMAS:
            raise falla("pasadas", f"{', '.join(ESQUEMAS[:-1])} o {ESQUEMAS[-1]}; llegó {valores['pasadas']!r}")
    if valores["prefijo"] and not re.fullmatch(r"[\w.-]+", valores["prefijo"]):
        raise falla("prefijo", f"letras, números, «-», «_» o «.», sin «/»; llegó {valores['prefijo']!r}")
    if not valores["carpeta"] and not valores["en"]:
        raise ErrorDeConfig(f"{donde}: falta carpeta o en")
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", clave):
        raise ErrorDeConfig(f"{donde}: la clave va en minúsculas, sin espacios")
    return Resultado(clave=clave, **valores)


def _franja(clave: str, cuerpo: dict, donde: str, falla: Falla, dice) -> Franja:
    """Una línea arriba de la pestaña «decisiones»: el comando que dice cuántas, y qué pestaña abre."""
    comando = cuerpo.get("comando", [])
    if not isinstance(comando, list) or not comando or not all(isinstance(x, str) and x for x in comando):
        raise falla("comando", f"se esperaba una lista de palabras (el que dice cuántas), llegó {comando!r}")
    textos = {}
    for campo in ("nombre", "pestana"):
        v = cuerpo.get(campo, "")
        if not isinstance(v, str):
            raise falla(campo, f"se esperaba un texto, llegó {v!r}")
        textos[campo] = v.strip()
    return Franja(clave=clave, nombre=textos["nombre"] or clave, comando=tuple(comando), pestana=textos["pestana"])


_LEEN = {"pestana": _pestana, "apps": _app, "hilos": _hilos, "dia": _dia, "decisiones": _franja, PESTANA_RETIRADA: _plan}


# ── la configuración ───────────────────────────────────────────────────────────────

#: `[vistas] antes`: si se lee la forma de antes
ANTES = ("leer", "no")


def de_la_configuracion(datos: dict) -> tuple[dict, list[Leida], tuple[tuple[str, str], ...], str]:
    """Las vistas declaradas a mano: (los datos sin las tablas de antes, las vistas leídas, lo que está en la forma de
    antes como (tabla, clave), y `[vistas] antes`). Primero las de antes y después las de `[vistas]`, en el orden del
    archivo. Un nombre en las dos formas es un error. `datos["vistas"]` queda con sus vistas solas: un módulo que choca
    con una lo dice (telar.config)."""
    tabla = dict(_tabla(datos.get("vistas", {}), "vistas"))
    antes = "leer"
    # `antes` es el interruptor si es un valor; una tabla [vistas.antes] es una vista con ese nombre
    if "antes" in tabla and not isinstance(tabla["antes"], dict):
        antes = tabla.pop("antes")
        if antes not in ANTES:
            raise ErrorDeConfig(f"vistas.antes: \"{ANTES[0]}\" (la forma de antes se lee) o \"{ANTES[1]}\"; llegó {antes!r}")
    viejas = [(t, k) for t in DE_ANTES if isinstance(datos.get(t), dict) for k in datos[t]]
    leidas = []
    if antes == "leer":
        for t in DE_ANTES:
            _tabla(datos.get(t, {}), t)
        for t, clave in viejas:
            if clave in tabla:
                raise ErrorDeConfig(f"vistas.{clave}: también está declarada como [{t}.{clave}]: deja una sola"
                                    f" (la forma nueva es [vistas.{clave}])")
        leidas = [leer_de_antes(t, clave, datos[t][clave]) for t, clave in viejas]
    leidas += [leer(clave, cuerpo) for clave, cuerpo in tabla.items()]
    nuevos = {k: v for k, v in datos.items() if k not in DE_ANTES}
    if "vistas" in datos:
        nuevos["vistas"] = tabla
    return nuevos, leidas, tuple(viejas), antes


# ── la forma de antes ──────────────────────────────────────────────────────────────

#: cada tabla de antes: el lugar que le toca, las claves que aceptaba y las que cambiaron de nombre (antes → ahora)
DE_ANTES: dict[str, tuple[str, frozenset, dict[str, str]]] = {
    "bloques": ("pestana", frozenset({"nombre", "comando", "color", "en", "tecla", "dentro", "atajo"}), {}),
    "apps": ("apps", frozenset({"nombre", "descripcion", "pagina", "archivo", "url", "memoria"}), {"pagina": "comando"}),
    "secciones": ("hilos", frozenset({"nombre", "hilos", "home"}), {"home": "comando"}),
    "resultados": ("dia", frozenset({"carpeta", "en", "nombre", "comentar", "prefijo", "pasadas"}), {}),
}

#: la sección de antes de un `modulo.toml` → la tabla con su misma forma
DE_ANTES_DEL_MODULO = {"pestana": "bloques", "app": "apps", "resultado": "resultados"}


def traducir(tabla: str, cuerpo: object, donde: str) -> tuple[dict, str]:
    """Una entrada de la forma de antes como una vista: (su cuerpo, "" o el `en` con que iba en una pestaña que ya no está)."""
    cuerpo = _tabla(cuerpo, donde)
    aparece, claves, renombradas = DE_ANTES[tabla]
    sobra = sorted(set(cuerpo) - claves)
    if sobra:
        raise ErrorDeConfig(f"{donde}.{sobra[0]}: no existe")
    nuevo = {"aparece": aparece, **{renombradas.get(k, k): v for k, v in cuerpo.items()}}
    if tabla != "bloques":
        return nuevo, ""
    en = nuevo.pop("en", "")  # en un bloque era el lugar, no la máquina
    if en not in ("", *PESTANAS_RETIRADAS):
        raise ErrorDeConfig(f"{donde}.en: ya no existe (iba arriba de la pestaña del plan, que se sacó); llegó {en!r}")
    return nuevo, f'en = "{en}"' if en else ""


def leer_de_antes(tabla: str, clave: str, cuerpo: object, donde: str = "") -> Leida:
    """Una entrada de `[bloques]`, `[apps]`, `[secciones]` o `[resultados]` (o la sección de un módulo con su misma forma),
    traducida a una vista y validada como una. Su error la nombra como está escrita."""
    donde = donde or f"{tabla}.{clave}"
    nuevo, iba_en = traducir(tabla, cuerpo, donde)
    leida = leer(clave, nuevo, donde, dice={ahora: antes for antes, ahora in DE_ANTES[tabla][2].items()})
    return Leida(leida.vista, None, iba_en) if iba_en else leida


def como_vista(tabla: str, cosa) -> dict:
    """La `[vistas.x]` que reemplaza a un bloque, una app, una sección o un resultado ya leídos: lo que
    `telar doctor` sugiere. Solo trae lo que no es el valor por defecto; leída de vuelta, da lo mismo."""
    d: dict = {"aparece": DE_ANTES[tabla][0]}
    if tabla == "bloques":
        d["comando"] = list(cosa.comando)
        if cosa.color != "cian":
            d["color"] = cosa.color
        for campo in ("tecla", "atajo", "dentro"):
            if getattr(cosa, campo):
                d[campo] = getattr(cosa, campo)
    elif tabla == "apps":
        if cosa.pagina:
            d["comando"] = list(cosa.pagina)
        for campo in ("archivo", "url", "memoria", "descripcion"):
            if getattr(cosa, campo):
                d[campo] = getattr(cosa, campo)
        for campo in ("archivo", "memoria"):  # al leerla se expandió `~`: se devuelve, así no queda atada a esta máquina
            if campo in d:
                d[campo] = _con_tilde(d[campo])
    elif tabla == "secciones":
        d["hilos"] = list(cosa.hilos)
        if cosa.home:
            d["comando"] = list(cosa.home)
    else:
        for campo in ("carpeta", "en", "prefijo", "pasadas"):
            if getattr(cosa, campo):
                d[campo] = getattr(cosa, campo)
        if cosa.comentar:
            d["comentar"] = list(cosa.comentar)
    # un resultado no cae a su clave cuando no tiene nombre (queda ""), así que ahí el nombre se dice siempre
    if cosa.nombre and (cosa.nombre != cosa.clave or tabla == "resultados"):
        d = {"nombre": cosa.nombre, **d}
    return d


def _con_tilde(ruta: str) -> str:
    """Una ruta bajo la carpeta del usuario, escrita con `~`."""
    casa = str(Path.home())
    if ruta == casa or ruta.startswith(casa.rstrip("/") + "/"):
        return "~" + ruta[len(casa.rstrip("/")):]
    return ruta


def vista_en_toml(clave: str, vista: dict) -> str:
    """Una `[vistas.x]` escrita en TOML, para copiarla a la configuración."""
    return "\n".join([f"[vistas.{clave_toml(clave)}]", *(f"{k} = {_valor_toml(v)}" for k, v in vista.items())])
