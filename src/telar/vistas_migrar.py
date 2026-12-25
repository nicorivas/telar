"""Pasar a `[vistas]` una configuración o el `modulo.toml` de un módulo que declara sus vistas en la forma de antes
(`telar vista --migrar`, telar.ordenes.vista). La forma de antes y su traducción: telar.vistas, `DE_ANTES`.

    from telar import vistas_migrar
    m = vistas_migrar.preparar(config, "")          # la configuración
    m = vistas_migrar.preparar(config, "faro")      # un módulo instalado; o la ruta de su carpeta, o de un archivo
    print(m.diferencia())                           # no escribe nada
    vistas_migrar.escribir(m)                       # escribe; devuelve dónde quedó como estaba, si hizo falta

Cambia el texto, no lo vuelve a generar: los comentarios, las comillas, la sangría y el orden de lo demás quedan como
estaban. En cada tabla de antes cambia su cabecera (`[bloques.correo]` → `[vistas.correo]`, `[app]` → `[vistas.apps]`),
agrega `aparece` debajo y le pone el nombre nuevo a la clave que lo cambió (`pagina` y `home` → `comando`).

Antes de dar algo por bueno lee los dos textos y los compara: si lo migrado no diera las mismas pestañas, apps, grupos y
resultados, es un error y no se escribe. Lo que no se puede pasar solo queda en la forma de antes y se dice en `a_mano`:
una tabla en línea (`bloques = { … }`), una clave que está en dos tablas (en `[vistas]` cada una lleva la suya) y un bloque
que iba en una pestaña que ya no está.
"""

from __future__ import annotations

import difflib
import os
import re
import shutil
import subprocess
import tomllib
from dataclasses import dataclass, field, replace
from pathlib import Path

from telar import config as mod_config
from telar import modulos as mod_modulos
from telar.vistas import DE_ANTES, DE_ANTES_DEL_MODULO

__all__ = ["ErrorDeMigrar", "Migracion", "preparar", "escribir", "migrar_texto"]


class ErrorDeMigrar(Exception):
    """No se puede migrar, y no se escribió nada."""


@dataclass(slots=True)
class Migracion:
    """Lo que haría: de `antes` a `ahora`, en `archivo`. `cambios`: (la cabecera de antes, la de ahora). `a_mano`: lo que
    queda en la forma de antes, y qué hacer. `avisos`: lo que cambia sin cambiar qué se muestra. `bajada`: si es la copia
    que bajó telar de un módulo, su repositorio: ahí se migra, no en la copia."""

    archivo: Path
    antes: str
    ahora: str
    cambios: list[tuple[str, str]] = field(default_factory=list)
    a_mano: list[str] = field(default_factory=list)
    avisos: list[str] = field(default_factory=list)
    bajada: str = ""

    @property
    def cambia(self) -> bool:
        return self.antes != self.ahora

    def diferencia(self) -> str:
        """La diferencia, como la de git."""
        lineas = difflib.unified_diff(_lineas(self.antes), _lineas(self.ahora), f"{self.archivo.name} (antes)",
                                      f"{self.archivo.name} (ahora)")
        return "".join(x if x.endswith("\n") else x + "\n" for x in lineas)


# ── el texto ───────────────────────────────────────────────────────────────────────

_PARTE = r"""(?:"(?:\\.|[^"\\])*"|'[^']*'|[A-Za-z0-9_-]+)"""
_CAMINO = rf"{_PARTE}(?:[ \t]*\.[ \t]*{_PARTE})*"
_CABECERA = re.compile(rf"[ \t]*\[[ \t]*({_CAMINO})[ \t]*\]")
_CLAVE = re.compile(rf"[ \t]*({_CAMINO})[ \t]*=")


def _lineas(texto: str) -> list[str]:
    """Las líneas, con su fin. Solo corta en «\\n»: `splitlines` también cortaría dentro de un texto."""
    return re.findall(r"[^\n]*\n|[^\n]+", texto)


def _sentencias(texto: str) -> list[str]:
    """El archivo en sentencias: una cabecera, una clave con su valor entero (aunque ocupe varias líneas), o una línea en
    blanco o de comentario. Pegadas dan el mismo texto."""
    salida, abierta = [], ""
    for linea in _lineas(texto):
        abierta += linea
        try:
            tomllib.loads(abierta)
        except tomllib.TOMLDecodeError:
            continue  # sigue en la línea de abajo: una lista o un texto de varias líneas
        salida.append(abierta)
        abierta = ""
    if abierta:
        raise ErrorDeMigrar("no es un TOML que se pueda leer")
    return salida


def _camino(sentencia: str, patron: re.Pattern) -> tuple[list[str], list[tuple[int, int]]]:
    """Las partes de una cabecera o de una clave, leídas, y dónde está cada una en la sentencia. ([], []) si no es una."""
    m = patron.match(sentencia)
    if not m:
        return [], []
    partes = [(m.start(1) + x.start(), m.start(1) + x.end()) for x in re.finditer(_PARTE, m.group(1))]
    return [next(iter(tomllib.loads(sentencia[a:b] + " = 0"))) for a, b in partes], partes


def migrar_texto(texto: str, *, modulo: bool) -> tuple[str, list[tuple[str, str]], list[str]]:
    """El texto en la forma nueva, los cambios y lo que queda a mano. `modulo`: es un `modulo.toml`."""
    datos = tomllib.loads(texto)
    tabla_de = DE_ANTES_DEL_MODULO if modulo else {t: t for t in DE_ANTES}
    a_mano = [] if modulo else _repetidas(datos)
    quedan = {x for x, _ in a_mano}
    salida: list[str] = []
    cambios: list[tuple[str, str]] = []
    dice = [x for _, x in a_mano]
    # lo de la cabecera en que se está: si ya hubo una, las claves que cambian de nombre en ella, y dónde quedó si es una
    # [bloques] sola (se quita al final si no tiene nada escrito debajo: sus [bloques.x] llevan cada una su cabecera)
    adentro, renombradas, suelta = False, {}, None
    solas: dict[int, str] = {}
    for s in _sentencias(texto):
        camino, donde = _camino(s, _CABECERA)
        if camino or s.lstrip().startswith("["):
            adentro, renombradas, suelta = True, {}, None
            if not camino or camino[0] not in tabla_de:
                salida.append(s)
                continue
            hondo = len(camino)
            escrita = s[:_CABECERA.match(s).end()].strip()
            cuerpo = datos[camino[0]] if modulo or hondo == 1 else datos[camino[0]].get(camino[1])
            if hondo == 1 and not cuerpo:
                cambios.append((escrita, "se quita: está vacía"))
                continue
            if not modulo and hondo == 1:
                suelta = len(salida)
                solas[suelta] = escrita
                salida.append(s)
                continue
            tabla = tabla_de[camino[0]]
            aparece, _, renombradas = DE_ANTES[tabla]
            if tuple(camino[:2]) in quedan or (tabla == "bloques" and "en" in cuerpo):
                if tabla == "bloques" and "en" in cuerpo and tuple(camino[:2]) not in quedan:
                    dice.append(f"{escrita}: su en = {mod_config._valor_toml(cuerpo['en'])} ponía el bloque en una pestaña que ya"
                                " no está. Borra esa línea para que sea su propia pestaña, o la tabla entera")
                renombradas = {}
                salida.append(s)
                continue
            (a, b), fin = donde[0], "\r\n" if s.endswith("\r\n") else "\n"
            nueva = s[:a] + (f"vistas.{aparece}" if modulo else "vistas") + s[b:]
            sangria = re.match(r"[ \t]*", s).group()
            salida += [nueva if nueva.endswith("\n") else nueva + fin, f'{sangria}aparece = "{aparece}"{fin}']
            cambios.append((escrita, nueva[:_CABECERA.match(nueva).end()].strip() + f', aparece = "{aparece}"' + "".join(
                f", {x} → {y}" for x, y in renombradas.items() if x in cuerpo)))
            continue
        camino, donde = _camino(s, _CLAVE)
        if camino and suelta is not None:
            solas.pop(suelta, None)
            dice.append(f"{s.strip().splitlines()[0]}: está en línea. Escríbela como [vistas.<clave>], con aparece")
        elif camino and not adentro and camino[0] in tabla_de:
            forma = f"[vistas.{DE_ANTES[tabla_de[camino[0]]][0]}]" if modulo else "[vistas.<clave>]"
            dice.append(f"{s.strip().splitlines()[0]}: está en línea. Escríbela como {forma}, con aparece")
        elif camino and camino[0] in renombradas:
            a, b = donde[0]
            s = s[:a] + renombradas[camino[0]] + s[b:]
        salida.append(s)
    for i, escrita in solas.items():
        salida[i] = ""
        cambios.append((escrita, "se quita: está vacía"))
    return "".join(salida), cambios, dice


def _repetidas(datos: dict) -> list[tuple[tuple[str, str], str]]:
    """Las claves que no caben en `[vistas]` porque otra tabla usa el mismo nombre: ((tabla, clave), qué hacer)."""
    de_quien: dict[str, list[str]] = {}
    for t in (*DE_ANTES, "vistas"):
        for clave, cuerpo in (datos.get(t) if isinstance(datos.get(t), dict) else {}).items():
            if isinstance(cuerpo, dict):
                de_quien.setdefault(clave, []).append(t)
    salida = []
    for clave, tablas in de_quien.items():
        if len(tablas) < 2:
            continue
        todas = " y ".join(f"[{t}.{mod_config.clave_toml(clave)}]" for t in tablas)
        dice = f"{todas}: en [vistas] cada una lleva su nombre. Cámbiale el nombre a una y repite"
        viejas = [t for t in tablas if t != "vistas"]
        salida += [((t, clave), dice if i == 0 else "") for i, t in enumerate(viejas)]
    return salida


# ── qué se migra ───────────────────────────────────────────────────────────────────

def preparar(config, que: str = "") -> Migracion:
    """Lo que cambiaría, comprobado, sin escribir. `que`: "" la configuración; el nombre de un módulo instalado; o la ruta
    de una carpeta con un `modulo.toml`, o de un archivo (uno que se llame `modulo.toml` es de un módulo)."""
    archivo, nombre, bajada = _cual(config, que)
    try:
        with archivo.open(encoding="utf-8", newline="") as f:
            texto = f.read()
        datos = tomllib.loads(texto)
    except (OSError, UnicodeDecodeError, tomllib.TOMLDecodeError) as e:
        raise ErrorDeMigrar(f"{archivo}: no se puede leer: {e}") from None
    if not nombre:
        antes = _leida(texto, archivo)
    else:
        # se llame como se llame aquí, lo que se compara es lo mismo
        antes = _leido(nombre, archivo, texto)
    ahora, cambios, a_mano = migrar_texto(texto, modulo=bool(nombre))
    m = Migracion(archivo, texto, ahora, cambios, [x for x in a_mano if x], bajada=bajada)
    if not m.cambia:
        return m
    try:
        tomllib.loads(ahora)
        despues = _leido(nombre, archivo, ahora) if nombre else _leida(ahora, archivo)
    except (tomllib.TOMLDecodeError, ErrorDeMigrar) as e:
        raise ErrorDeMigrar(f"{archivo}: lo migrado no se leería ({e}). Pásalo a mano: docs/configuracion.md, [vistas]") from None
    chocan = [x for x in getattr(despues[1], "modulos_rotos", ()) if x not in getattr(antes[1], "modulos_rotos", ())]
    if chocan:
        raise ErrorDeMigrar(f"{archivo}: en la forma nueva choca con un módulo ({chocan[0][1]}): cámbiale el nombre a la tuya")
    if antes != despues:  # sin mirar el orden: dos dict con las mismas claves son iguales
        raise ErrorDeMigrar(f"{archivo}: lo migrado no mostraría lo mismo. Pásalo a mano: docs/configuracion.md, [vistas]")
    for lugar, palabra in (("bloques", "las pestañas"), ("apps", "las apps"), ("secciones", "los grupos de hilos"),
                           ("resultados", "lo de cada día")):
        orden = list(antes[0][lugar]), list(despues[0][lugar])
        if orden[0] != orden[1]:
            m.avisos.append(f"{palabra} cambian de orden ({', '.join(orden[1])}): las de antes iban primero, y en [vistas] "
                            "vale el del archivo")
    return m


def _cual(config, que: str) -> tuple[Path, str, str]:
    """(el archivo, el nombre del módulo o "" si es una configuración, de dónde se bajó si es una copia)."""
    origen = getattr(config, "origen", None)
    if not que:
        archivo = Path(origen) if origen else mod_config.ruta_config()
        if not archivo.exists():
            raise ErrorDeMigrar(f"no hay una configuración que migrar ({archivo})")
        return archivo.resolve(), "", ""
    try:
        instalados = mod_modulos.leer_instalados(mod_modulos.ruta_instalados(origen)) if origen else {}
    except mod_modulos.ErrorDeModulo as e:
        raise ErrorDeMigrar(str(e)) from None
    carpetas = {n: Path(str(d.get("carpeta") or "")).expanduser() for n, d in instalados.items() if d.get("carpeta")}
    carpetas.update({m.nombre: Path(m.carpeta) for m in getattr(config, "modulos", ()) if m.nombre not in carpetas})
    archivo = carpetas[que] if que in carpetas else Path(que).expanduser()
    if archivo.is_dir():
        archivo = archivo / mod_modulos.MANIFIESTO
    if not archivo.is_file():
        raise ErrorDeMigrar(f"«{que}» no es un módulo instalado, ni una carpeta con un {mod_modulos.MANIFIESTO}, ni un archivo")
    archivo = archivo.resolve()
    if archivo.name != mod_modulos.MANIFIESTO:
        return archivo, "", ""
    nombre = que if que in carpetas else next((n for n, c in carpetas.items() if c.resolve() == archivo.parent), "")
    d = instalados.get(nombre, {})
    bajada = str(mod_modulos.sin_credenciales(str(d.get("fuente") or "")) or "su repositorio") if d and not d.get("enlazado") else ""
    if not nombre:
        try:
            nombre = mod_modulos._manifiesto_nombre(archivo.parent) or mod_modulos._nombre_de_fuente(str(archivo.parent))
        except mod_modulos.ErrorDeModulo:
            nombre = ""
    return archivo, nombre if mod_modulos.NOMBRE.fullmatch(nombre) else "modulo", bajada


# ── que muestre lo mismo ───────────────────────────────────────────────────────────

_LISTAS = ("bloques", "apps", "secciones", "resultados")


def _leida(texto: str, archivo: Path) -> tuple[dict, object]:
    """Lo que da esa configuración: ({lugar: {clave: la vista}}, todo lo demás). La forma de antes se lee aunque el
    archivo diga `[vistas] antes = "no"`: lo que se compara es lo que está escrito."""
    datos = tomllib.loads(texto)
    vistas = datos.get("vistas")
    if isinstance(vistas, dict) and not isinstance(vistas.get("antes", {}), dict):
        datos["vistas"] = {k: v for k, v in vistas.items() if k != "antes"}
    rotos: list = []
    try:
        cfg = mod_config.desde_dict(mod_config._con_instalados(datos, archivo, rotos), origen=archivo, rotos=rotos,
                                    tolerar_temas=True)
    except mod_config.ErrorDeConfig as e:
        raise ErrorDeMigrar(f"{archivo}: {e}") from None
    lugares = {x: {c.clave: c for c in getattr(cfg, x)} for x in _LISTAS}
    # lo que solo dice cómo está escrito puede cambiar; lo demás, no
    resto = replace(cfg, vistas=(), vistas_de_antes=(), bloques=(), apps=(), secciones=(), resultados=(),
                    retirados=tuple(sorted((d.split(".", 1)[-1], q) for d, q in cfg.retirados)))
    return lugares, resto


def _leido(nombre: str, archivo: Path, texto: str) -> tuple[dict, object]:
    """Lo que da ese `modulo.toml`, de la misma forma."""
    try:
        m = mod_modulos.leer(nombre, archivo.parent, texto=texto)
    except mod_modulos.ErrorDeModulo as e:
        raise ErrorDeMigrar(str(e)) from None
    en = {"pestana": "bloques", "apps": "apps", "hilos": "secciones", "dia": "resultados"}
    lugares: dict = {x: {} for x in _LISTAS}
    for x in m.vistas:
        if x.cosa is not None:
            lugares[en[x.vista.aparece]][x.vista.clave] = x.cosa
    return lugares, (replace(m, vistas=(), de_antes=()), [(x.vista.clave, x.retirada) for x in m.vistas if x.retirada])


# ── escribirlo ─────────────────────────────────────────────────────────────────────

def escribir(m: Migracion) -> Path | None:
    """Escribe lo migrado. Devuelve dónde quedó una copia de como estaba, o None si git ya la tiene."""
    if m.bajada:
        raise ErrorDeMigrar(f"{m.archivo.parent} es la copia que bajó telar: un cambio ahí se pierde, y no deja actualizar el "
                            f"módulo. Migra su repositorio ({m.bajada}) y después telar modulos actualizar")
    with m.archivo.open(encoding="utf-8", newline="") as f:
        if f.read() != m.antes:
            raise ErrorDeMigrar(f"{m.archivo} cambió mientras tanto: repite")
    respaldo = None
    if not _en_git(m.archivo):
        n = 0
        while (respaldo := m.archivo.with_name(f"{m.archivo.name}.antes-vistas{f'-{n}' if n else ''}")).exists():
            n += 1
    temporal = m.archivo.with_name(f"{m.archivo.name}.nuevo-{os.getpid()}")
    try:
        if respaldo is not None:
            shutil.copy2(m.archivo, respaldo)
        with temporal.open("w", encoding="utf-8", newline="") as f:
            f.write(m.ahora)
        shutil.copymode(m.archivo, temporal)
        os.replace(temporal, m.archivo)
    except OSError as e:
        temporal.unlink(missing_ok=True)
        raise ErrorDeMigrar(f"{m.archivo}: no se pudo escribir: {e}") from None
    return respaldo


def _en_git(archivo: Path) -> bool:
    """Si git ya tiene el archivo como está: commiteado y sin cambios."""
    def git(*a: str) -> subprocess.CompletedProcess:
        return subprocess.run(["git", "-C", str(archivo.parent), *a], capture_output=True, text=True)

    try:
        return (git("ls-files", "--error-unmatch", "--", archivo.name).returncode == 0
                and git("diff", "--quiet", "HEAD", "--", archivo.name).returncode == 0)
    except OSError:  # sin git
        return False
