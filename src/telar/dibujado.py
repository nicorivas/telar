"""El texto que se ve de un .html: el de su documento, sin `script`, `style` ni lo que no se dibuja (telar.comentarios).

Un .md se comenta contra su texto fuente: lo que se ve sale casi letra por letra de lo que está escrito. Un .html no: lo
que se selecciona en la página es el texto **dibujado**, sin etiquetas ni entidades, y una cita como «Fase 1 · diseño»
puede estar en el archivo como `<b>Fase 1</b> &middot; dise&ntilde;o`. Para que un comentario sobre un .html se pueda
volver a encontrar sin un navegador (`telar comentarios`, un agente), aquí se saca ese texto con un parser, el de la
biblioteca de Python, como lo saca el navegador de lo que el archivo trae escrito:

- los nodos de texto del documento, en orden y pegados (sin poner nada entre uno y otro, como `textContent`), con las
  entidades ya convertidas;
- sin lo que no se dibuja: `head` entero (también su `title`), `script`, `style`, `template`, `noscript`, `iframe` y los
  `title` y `desc` de un SVG;
- y sin el salto de línea que va justo después de abrir un `pre` o un `textarea`, que el navegador se come.

Es el mismo recorrido que hace el script que la página le inyecta al .html dibujado (`/api/archivos/ver`,
web/comentar-html.js): los dos dicen lo mismo de un archivo que no cambia con scripts, salvo en los blancos de entre
etiquetas, que el anclaje perdona (telar.anclaje, «normalizado»). Lo que el .html dibuja con sus scripts (una gantt que
arma sus barras desde una lista) no está aquí: se comenta contra el archivo mismo (telar.comentarios).

Cada tramo recuerda en qué línea del archivo empieza (`linea`): así un hilo sobre lo dibujado dice la línea de la fuente
donde el agente lo va a buscar.
"""

from __future__ import annotations

import bisect
from dataclasses import dataclass, field
from html.parser import HTMLParser

__all__ = ["Dibujado", "extraer", "es_html"]

#: lo que no se dibuja: su texto no entra
SALTADOS = frozenset({"head", "script", "style", "template", "noscript", "iframe", "title", "desc"})
#: lo que se come el salto de línea que lo abre
SIN_PRIMER_SALTO = frozenset({"pre", "textarea", "listing"})
#: lo que no tiene cierre: no abre nada que haya que cerrar
VACIOS = frozenset({"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"})


def es_html(nombre: str) -> bool:
    """Si es un archivo que la página dibuja (.html o .htm)."""
    return str(nombre).lower().endswith((".html", ".htm"))


@dataclass
class Dibujado:
    """El texto que se ve, y de qué línea del archivo (desde 1) sale cada tramo."""

    texto: str = ""
    #: dónde empieza cada tramo en `texto`, y la línea del archivo donde empieza
    _inicios: list[int] = field(default_factory=list)
    _lineas: list[int] = field(default_factory=list)

    def linea(self, i: int) -> int:
        """La línea del archivo (desde 1) de la posición `i` del texto dibujado."""
        if not self._inicios:
            return 1
        i = max(0, min(i, len(self.texto)))
        k = max(0, bisect.bisect_right(self._inicios, i) - 1)
        return self._lineas[k] + self.texto.count("\n", self._inicios[k], i)


class _Lector(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.partes: list[str] = []
        self.largo = 0
        self.inicios: list[int] = []
        self.lineas: list[int] = []
        #: las etiquetas abiertas que no se dibujan, por nombre (un `title` adentro de otro no cierra el de afuera)
        self.saltando: list[str] = []
        self.recien_abierto = ""

    def handle_starttag(self, tag, attrs):
        if tag in VACIOS:
            return
        if tag == "body" and "head" in self.saltando:  # un body sin </head>: el head terminó
            self.saltando = [t for t in self.saltando if t != "head"]
        if tag in SALTADOS:
            self.saltando.append(tag)
        self.recien_abierto = tag

    def handle_startendtag(self, tag, attrs):
        self.recien_abierto = ""

    def handle_endtag(self, tag):
        if tag in SALTADOS and tag in self.saltando:
            # se cierra el último abierto con ese nombre, y lo que quedó abierto adentro de él
            k = len(self.saltando) - 1 - self.saltando[::-1].index(tag)
            del self.saltando[k:]
        self.recien_abierto = ""

    def handle_data(self, data):
        abierto, self.recien_abierto = self.recien_abierto, ""
        if self.saltando or not data:
            return
        linea = self.getpos()[0]
        if abierto in SIN_PRIMER_SALTO and data.startswith("\n"):
            data, linea = data[1:], linea + 1
        if not data:
            return
        self.inicios.append(self.largo)
        self.lineas.append(linea)
        self.partes.append(data)
        self.largo += len(data)


def extraer(html: str) -> Dibujado:
    """El texto dibujado de `html` (lo que el archivo trae escrito, sin correr sus scripts)."""
    lector = _Lector()
    try:
        lector.feed(html)
        lector.close()
    except Exception:  # noqa: BLE001 - un .html roto: lo que se alcanzó a leer (el navegador también dibuja algo)
        pass
    return Dibujado("".join(lector.partes), lector.inicios, lector.lineas)
