"""Una carpeta de objetos, un archivo por objeto: leerlos con su versión y aplicarles una acción.

    from telar.tipos.carpeta import Carpeta
    from telar.tipos import tarea

    tareas = Carpeta("~/notas/tareas", tarea.ARCHIVO)
    t, version = tareas.leer("T84")
    t, version = tareas.aplicar("T84", tarea.completar, version=version)
    t, version = tareas.crear(tarea.nueva("Llamar a Ana"))      # T85: el número lo elige quien escribe

**La versión** es la huella del archivo. Quien lee recibe la versión, y la devuelve con la acción: si el
archivo cambió desde entonces (lo editó una persona, otro agente, un `git pull`), la acción se rechaza
(`ErrorDeVersion`) y quien la pidió relee y decide. Nadie pisa sin saberlo el cambio de otro. Sin versión,
la acción se aplica sobre lo que haya.

**Cada escritura se numera** (telar.cambios): `anota(id, qué)` se llama después de escribir, con el nombre de la acción.
La pasa quien abre la carpeta, que sabe en qué colección va y con qué dirección. Una carpeta abierta sin `anota` se lee y
no se escribe desde telar (pruebas/test_cambios_enganches.py lo revisa).

**Un escritor a la vez**: escribir toma un candado de la carpeta (o el que se le diga: `candado`); la escritura es
atómica (un archivo temporal que reemplaza al otro), y se escribe solo lo que cambió (ver las lentes en telar.tipos).
"""

from __future__ import annotations

import fcntl
import hashlib
import os
import re
from contextlib import contextmanager
from pathlib import Path
from typing import Callable

from telar.cambios import nombre_de
from telar.tipos import ErrorDeFormato

__all__ = ["Carpeta", "ErrorDeVersion", "NoExiste", "version_de"]


class ErrorDeVersion(Exception):
    """El archivo cambió desde que se leyó: la acción no se aplicó."""

    def __init__(self, id: str, esperada: str, actual: str) -> None:
        super().__init__(f"{id} cambió desde que se leyó (versión {esperada}, ahora {actual}): reléela y decide")
        self.actual = actual


class NoExiste(LookupError):
    pass


def version_de(texto: str) -> str:
    return hashlib.sha1(texto.encode("utf-8")).hexdigest()[:16]


# los bytes como están: sin traducir los finales de línea (un archivo CRLF se lee y se escribe en CRLF; el
# formato decide qué hacer con ellos)
def _leer(archivo: Path) -> str:
    with open(archivo, encoding="utf-8", newline="") as f:
        return f.read()


def _escribir(archivo: Path, texto: str) -> None:
    with open(archivo, "w", encoding="utf-8", newline="") as f:
        f.write(texto)


class Carpeta:
    """Los objetos de una carpeta, un archivo `<id>.md` cada uno, leídos y escritos con un formato."""

    def __init__(self, ruta, formato, *, id_valido: str = r"[A-Za-z0-9][A-Za-z0-9._-]{0,80}",
                 anota: Callable[[str, str], object] | None = None, candado: Path | None = None) -> None:
        self.ruta = Path(ruta).expanduser()
        #: el archivo del candado; sin decirlo, uno en la misma carpeta
        self.candado = candado or self.ruta / ".telar-escribe.lock"
        self.formato = formato
        self.anota = anota
        self._id = re.compile(id_valido)

    def _archivo(self, id: str) -> Path:
        # un id es un nombre de archivo, nunca una ruta: nada de «../»
        if not self._id.fullmatch(id or ""):
            raise NoExiste(f"«{id}» no es un identificador")
        return self.ruta / f"{id}.md"

    def archivo(self, id: str) -> Path:
        """El archivo de ese id, exista o no todavía."""
        return self._archivo(id)

    @contextmanager
    def _solo_yo(self):
        self.candado.parent.mkdir(parents=True, exist_ok=True)
        with open(self.candado, "w") as candado:
            fcntl.flock(candado, fcntl.LOCK_EX)
            yield

    def leer(self, id: str):
        """(el objeto, su versión)."""
        archivo = self._archivo(id)
        try:
            texto = _leer(archivo)
        except FileNotFoundError as e:
            raise NoExiste(f"no hay {id}") from e
        return self.formato.leer(texto, id), version_de(texto)

    def ids(self) -> list[str]:
        return sorted(p.stem for p in self.ruta.glob("*.md") if self._id.fullmatch(p.stem) and p.stem.upper() != "README")

    def _id_nuevo(self, prefijo: str) -> str:
        patron = re.compile(rf"{re.escape(prefijo)}(\d+)", re.I)
        usados = [int(m.group(1)) for p in self.ruta.glob("*.md") if (m := patron.fullmatch(p.stem))]
        return f"{prefijo}{max(usados, default=0) + 1:02d}"

    def crear(self, objeto, *, prefijo: str = "T", id: str = "", texto: Callable[[object], str] | None = None):
        """Escribe un objeto nuevo y le da su identificador: el número que sigue al mayor de la carpeta con
        ese prefijo (T343 → T344). Lo elige quien escribe, con el candado tomado: dos que crean a la vez no
        eligen el mismo. `id`: el que ya tiene (uno que se muda de carpeta); si ya hay uno con él, ErrorDeVersion.
        `texto`: cómo se escribe, si no es uno nuevo (el que se muda, sobre lo que decía su archivo). (el objeto con su id, su versión)."""
        self.ruta.mkdir(parents=True, exist_ok=True)
        with self._solo_yo():
            id = id or self._id_nuevo(prefijo)
            objeto = objeto.model_copy(update={"id": id})
            escrito = (texto or self.formato.nuevo)(objeto)
            releido = self.formato.leer(escrito, id)
            ignora = set(getattr(self.formato, "IGNORA", ()))
            if releido.model_dump(exclude={"duplicadas", *ignora}) != objeto.model_dump(exclude={"duplicadas", *ignora}):
                raise ErrorDeFormato(f"{id}: lo escrito no se relee igual; no se escribió")
            archivo = self._archivo(id)
            temporal = archivo.with_suffix(".md.tmp")
            _escribir(temporal, escrito)
            # sin pisar: si el archivo apareció (alguien lo escribió sin el candado), no se reemplaza
            try:
                os.link(temporal, archivo)
            except FileExistsError as e:
                raise ErrorDeVersion(id, "nuevo", version_de(_leer(archivo))) from e
            finally:
                temporal.unlink(missing_ok=True)
            self._anotar(id, "crear")
            return releido, version_de(escrito)

    def texto(self, id: str, version: str) -> str:
        """Lo que dice su archivo, si sigue en esa versión; si no, ErrorDeVersion."""
        try:
            texto = _leer(self._archivo(id))
        except FileNotFoundError as e:
            raise NoExiste(f"no hay {id}") from e
        if version_de(texto) != version:
            raise ErrorDeVersion(id, version, version_de(texto))
        return texto

    def reescribir(self, id: str, texto: Callable[[object], str], *, version: str):
        """El mismo objeto, con su archivo escrito de otra manera (`texto(objeto)`), si sigue en esa versión. (el objeto, su versión)."""
        with self._solo_yo():
            objeto = self.formato.leer(self.texto(id, version), id)
            nuevo = texto(objeto)
            releido = self.formato.leer(nuevo, id)
            ignora = {"duplicadas", *getattr(self.formato, "IGNORA", ())}
            if releido.model_dump(exclude=ignora) != objeto.model_dump(exclude=ignora):
                raise ErrorDeFormato(f"{id}: lo escrito no se relee igual; no se escribió")
            temporal = self._archivo(id).with_suffix(".md.tmp")
            _escribir(temporal, nuevo)
            os.replace(temporal, self._archivo(id))
            self._anotar(id, "crear")
            return releido, version_de(nuevo)

    def _anotar(self, id: str, que: str) -> None:
        if self.anota is not None:
            self.anota(id, que)

    def borrar(self, id: str, *, version: str | None = None) -> None:
        """Borra el archivo del objeto; con `version`, solo si sigue en esa versión."""
        with self._solo_yo():
            archivo = self._archivo(id)
            try:
                texto = _leer(archivo)
            except FileNotFoundError as e:
                raise NoExiste(f"no hay {id}") from e
            if version is not None and version != version_de(texto):
                raise ErrorDeVersion(id, version, version_de(texto))
            archivo.unlink()
            self._anotar(id, "borrar")

    def aplicar(self, id: str, accion: Callable, *args, version: str | None = None, **kwargs):
        """Aplica `accion(objeto, *args, **kwargs)` y escribe el cambio. (el objeto nuevo, su versión).

        Con `version`, solo si el archivo sigue en esa versión. La acción decide si se puede (su
        precondición); el formato escribe solo lo que cambió."""
        archivo = self._archivo(id)
        self.ruta.mkdir(parents=True, exist_ok=True)
        with self._solo_yo():
            try:
                texto = _leer(archivo)
            except FileNotFoundError as e:
                raise NoExiste(f"no hay {id}") from e
            actual = version_de(texto)
            if version is not None and version != actual:
                raise ErrorDeVersion(id, version, actual)
            antes = self.formato.leer(texto, id)
            despues = accion(antes, *args, **kwargs)
            if despues == antes:
                return antes, actual
            nuevo = self.formato.escribir(texto, antes, despues)
            # lo escrito tiene que leerse como lo que se quiso escribir: si no, no se escribe
            releido = self.formato.leer(nuevo, id)
            ignora = set(getattr(self.formato, "IGNORA", ()))
            if releido.model_dump(exclude={"duplicadas", *ignora}) != despues.model_dump(exclude={"duplicadas", *ignora}):
                raise ErrorDeFormato(f"{id}: lo escrito no se relee igual; no se escribió")
            temporal = archivo.with_suffix(".md.tmp")
            _escribir(temporal, nuevo)
            os.replace(temporal, archivo)
            self._anotar(id, nombre_de(accion))
            return releido, version_de(nuevo)
