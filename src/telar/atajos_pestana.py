"""El atajo de teclado de una pestaña del dashboard: `atajo = "⌥W"` en la tabla donde vive la pestaña.

    [vistas.correo]            # con aparece = "pestana"
    atajo = "⌥E"
    [proveedores.lecturas]     # una pestaña de proveedor (`pestana = "leer"`)
    atajo = "⌥R"
    [modulos.whatsapp]         # la pestaña de un módulo; sin `carpeta`, ajusta uno instalado con telar modulos
    atajo = "⌥W"

La página lo escucha desde cualquier lugar (la terminal, un campo de texto, nada) y abre esa pestaña. Va siempre
con modificador: una tecla sola nunca más abre nada (las pestañas perdieron su letra porque una tecla suelta cambiaba
de pantalla sin querer). Tampoco vale uno que el navegador se reserva (⌘W, ⌘T…: la página nunca lo recibe) ni uno
que ya es de telar (⌥B, ⌘K, ⌘M, ⌥M, ⌥⇧ con un número…). `telar doctor` dice cuál está mal, y la página solo recibe los
buenos (`para_la_pagina`).

La forma: los modificadores (⌃ ⌥ ⇧ ⌘, en cualquier orden) y una letra o un número. Se escribe en el orden de macOS
(⌃⌥⇧⌘) y la letra en mayúscula: «w⌥» queda «⌥W».
"""

from __future__ import annotations

from dataclasses import dataclass

__all__ = ["Declarado", "normalizar", "problema", "declarados", "para_la_pagina", "MODIFICADORES"]

#: los modificadores, en el orden en que los escribe macOS
MODIFICADORES = "⌃⌥⇧⌘"

#: los que el navegador se guarda: la página nunca los recibe
DEL_NAVEGADOR = frozenset({"⌘W", "⌘T", "⌘N", "⌘Q", "⌘L", "⌘R", "⇧⌘W", "⇧⌘T", "⇧⌘N"})

#: los que ya usa la página (el atajo → qué hace)
DE_TELAR: dict[str, str] = {
    "⌥B": "las notas del hilo",
    "⌥T": "la terminal del hilo",
    "⌥L": "la lectura del hilo",
    "⌥C": "la conversación del hilo",
    "⌘K": "el buscador",
    "⌘M": "los mundos",
    "⌥M": "los modos",
    "⌥H": "la barra de mensaje",
    "⌥⇧F": "foco y vuelta",
    "⌥⇧M": "el modo siguiente",
    **{f"⌥⇧{n}": "cambiar de modo" for n in range(10)},
}


@dataclass(frozen=True)
class Declarado:
    """Un atajo como está en la configuración: dónde (`[modulos.whatsapp]`), la pestaña que abre (su clave en el
    dashboard: `bloque:whatsapp`, `pestana:leer`) y lo escrito."""

    donde: str
    pestana: str
    escrito: str


def normalizar(texto: object) -> str | None:
    """«w⌥» → «⌥W»; None si no tiene la forma (modificadores y una letra o un número)."""
    if not isinstance(texto, str):
        return None
    t = texto.strip()
    mods = {c for c in t if c in MODIFICADORES}
    resto = "".join(c for c in t if c not in MODIFICADORES and not c.isspace())
    if len(resto) != 1 or not (resto.isascii() and resto.isalnum()):
        return None
    return "".join(m for m in MODIFICADORES if m in mods) + resto.upper()


def problema(texto: object) -> str:
    """Por qué un atajo no vale, o "" si vale (sin mirar si choca con otra pestaña)."""
    n = normalizar(texto)
    if n is None:
        return f"«{texto}» no es un atajo: van los modificadores (⌃ ⌥ ⇧ ⌘) y una letra o un número, como «⌥W»"
    if not any(m in n for m in "⌃⌥⌘"):
        return f"«{n}» no tiene modificador (⌥, ⌘ o ⌃): una tecla sola nunca abre nada"
    if n in DEL_NAVEGADOR:
        return f"«{n}» se lo guarda el navegador: la página nunca lo recibe"
    if n in DE_TELAR:
        return f"«{n}» ya es de telar: {DE_TELAR[n]}"
    return ""


def declarados(cfg) -> list[Declarado]:
    """Los atajos de las pestañas, en el orden de la configuración: los bloques (que traen los de las vistas y los
    módulos) y las pestañas de los proveedores."""
    # dónde se escribe: en la vista, o en el [modulos.x] de la persona si la trae un módulo
    donde = {v.clave: f"modulos.{v.modulo}" if v.modulo else v.donde for v in getattr(cfg, "vistas", ()) if v.aparece == "pestana"}
    salida = [Declarado(donde.get(b.clave, f"vistas.{b.clave}"), f"bloque:{b.clave}", b.atajo)
              for b in getattr(cfg, "bloques", ()) if getattr(b, "atajo", "")]
    for p in cfg.proveedores_activos() if hasattr(cfg, "proveedores_activos") else ():
        atajo = p.opciones.get("atajo")
        if p.opciones.get("pestana") and atajo:
            salida.append(Declarado(f"proveedores.{p.nombre}", f"pestana:{p.opciones['pestana']}", str(atajo)))
    return salida


def para_la_pagina(cfg) -> dict[str, str]:
    """La pestaña → su atajo, solo los que valen: con modificador, libres y sin repetir (de dos iguales, el primero)."""
    salida: dict[str, str] = {}
    usados: set[str] = set()
    for d in declarados(cfg):
        n = normalizar(d.escrito)
        if n is None or problema(n) or n in usados or d.pestana in salida:
            continue
        usados.add(n)
        salida[d.pestana] = n
    return salida
