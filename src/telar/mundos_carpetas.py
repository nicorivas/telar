"""Las carpetas de la raíz y de qué mundo es cada una (⚙ mundos › carpetas, `GET /mundos/carpetas`).

    from telar import mundos_carpetas
    mundos_carpetas.ver(config, perfil)                      # las de arriba
    mundos_carpetas.ver(config, perfil, ("", "clientes"))    # y las de `clientes/`

De cada carpeta: su mundo y por qué (`por`: «suya», la nombra ese mundo; «heredada», la nombra en una de más arriba o con el
comienzo de su nombre; «agente», lo dice su agente.toml; "" ninguno), `de`, la ruta que lo dice; `dentro`, las rutas de otro mundo
que tiene dentro (gana la más larga); y `unidades`, cuántas de las del perfil (proyectos, documentos) tiene, por mundo
("" las que no son de ninguno). `sueltas`, las rutas de los mundos que no son una carpeta de la raíz: una absoluta
(«fuera»), el comienzo de un nombre («prefijo») o una que no está en esta máquina («falta»).

Se lee un nivel por vez: la raíz de una persona tiene miles de carpetas. Las ocultas y las de dependencias no se muestran;
lo que tienen es del mundo de la carpeta en que están, como todo.
"""

from __future__ import annotations

import os
from collections import Counter
from pathlib import Path

from telar import mundos

__all__ = ["ver", "AJENAS"]

#: carpetas que escribe un programa: ahí no hay nada que repartir
AJENAS = frozenset({"node_modules", "__pycache__", "venv"})


def _subcarpetas(carpeta: Path) -> list[str]:
    try:
        with os.scandir(carpeta) as hay:
            return sorted((x.name for x in hay if not x.name.startswith(".") and x.name not in AJENAS and x.is_dir()),
                          key=str.casefold)
    except OSError:
        return []


def ver(config, perfil=None, en: tuple[str, ...] = ("",)) -> dict:
    """{"carpetas": {cada ruta de `en`: sus carpetas}, "sueltas": […]}. Una ruta de `en` que no es una carpeta de la raíz, sin
    carpetas."""
    from telar import lectura
    from telar.mundos_raiz import es_absoluta

    raiz = Path(os.path.normpath(str(config.raiz)))
    de_agentes = [(p, m, r) for p, m, r in mundos._carpetas_de_agentes(config)]
    prefijos = mundos._prefijos(config)

    def calza(absoluta: str) -> tuple[str, str, str, str]:
        """(por, mundo, la ruta que lo dice, el prefijo)"""
        cosa = absoluta.rstrip("/") + "/"
        for p, m, r in de_agentes:
            if cosa.startswith(p):
                return "agente", m, r, p
        for p, m, r in prefijos:
            if cosa.startswith(p):
                return ("suya" if p.rstrip("/") + "/" == cosa else "heredada"), m, r, p
        return "", "", "", ""

    unidades: Counter = Counter()
    if perfil is not None:
        for clave in lectura.indice(perfil, raiz):
            mundo, partes = calza(str(raiz / clave))[1], clave.split("/")
            for n in range(1, len(partes) + 1):
                unidades["/".join(partes[:n]), mundo] += 1
    por_carpeta: dict[str, dict[str, int]] = {}
    for (ruta, mundo), n in unidades.items():
        por_carpeta.setdefault(ruta, {})[mundo] = n

    carpetas: dict[str, list[dict]] = {}
    for pedida in en:
        limpia = str(pedida or "").strip("/")
        if ".." in Path(limpia).parts or es_absoluta(str(pedida or "")):
            carpetas[pedida] = []
            continue
        suyas = []
        for nombre in _subcarpetas(raiz / limpia):
            ruta = f"{limpia}/{nombre}" if limpia else nombre
            absoluta = str(raiz / ruta)
            por, mundo, de, _ = calza(absoluta)
            dentro = {p: {"ruta": os.path.relpath(p, raiz) + ("/" if p.endswith("/") else ""), "mundo": m}
                      for p, m, _ in (*reversed(prefijos), *de_agentes)
                      if p.startswith(absoluta + "/") and p.rstrip("/") != absoluta and m != mundo}
            suyas.append({"ruta": ruta, "nombre": nombre, "mundo": mundo, "por": por, "de": de,
                          "dentro": sorted(dentro.values(), key=lambda x: x["ruta"]), "unidades": por_carpeta.get(ruta, {}),
                          "tiene": bool(_subcarpetas(raiz / ruta))})
        carpetas[pedida] = suyas

    sueltas = []
    for m in config.mundos:
        for r in m.rutas:
            absoluta = mundos._absoluta(config, r)
            de_la_raiz = absoluta.startswith(str(raiz) + "/")
            if de_la_raiz and os.path.isdir(absoluta):
                continue
            que = "prefijo" if not r.endswith("/") else "falta" if de_la_raiz else "fuera"
            sueltas.append({"ruta": r, "mundo": m.nombre, "que": que})
    return {"carpetas": carpetas, "sueltas": sueltas}
