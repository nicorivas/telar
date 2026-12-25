"""Lo que cambia sin que nadie lo escriba, vuelto un cambio numerado (telar.cambios): una ventana de tmux que se cierra
sola, la que tiene el foco en la terminal, la sesión entera que aparece o se va, y una máquina que se fue o volvió; y un perfil
(`.telar/perfil.yaml`), o un archivo del que toma valores, o el documento de una unidad, que alguien editó a mano o que trajo git.

Antes lo veía la página, preguntando la lista entera cada pocos segundos. Ahora lo mira el servicio, una vez para todas las
páginas: cada `CADA` segundos, y solo mientras alguna tenga `/eventos` abierto (`mirando`). Si algo es distinto de la
mirada anterior, lo numera, y sale por el mismo aviso que lo demás.
"""

from __future__ import annotations

import asyncio
import logging
import threading
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote

from telar import cambios

__all__ = ["CADA", "Vigia", "mirando", "girar"]

log = logging.getLogger("telar.vigilancia")

#: cada cuánto se mira, en segundos
CADA = 5.0
#: cada cuántas miradas se vuelve a hacer la lista de las unidades aunque nada diga que cambió: un minuto
LISTAR = 12

_paginas = 0
_candado = threading.Lock()


class mirando:
    """Mientras dure, hay una página oyendo `/eventos`: `with vigilancia.mirando(): …`."""

    def __enter__(self):
        global _paginas
        with _candado:
            _paginas += 1

    def __exit__(self, *_):
        global _paginas
        with _candado:
            _paginas -= 1


def hay_quien_mire() -> bool:
    return _paginas > 0


class Vigia:
    """La última mirada. `revisar(ctx)` mira de nuevo y numera lo que cambió; la primera vez solo mira."""

    def __init__(self):
        self.hilos: dict[str, tuple] | None = None
        self.maquinas: dict[str, tuple] | None = None
        self.perfiles: dict[str, tuple] | None = None
        self._fuentes: dict[str, tuple] = {}
        self.documentos: dict[str, tuple] | None = None
        #: las unidades de la última lista (ruta → documento), la firma de las carpetas donde están y cuánto vale todavía
        self._unidades: dict[str, Path] = {}
        self._carpetas: dict[Path, tuple] = {}
        self._quedan = 0
        #: hasta dónde iba `proyectos` en la mirada anterior
        self._hasta = cambios.Marca()

    def olvidar(self) -> None:
        """Sin páginas no se mira. Lo de los documentos queda: lo que cambie mientras tanto se numera al volver a mirar."""
        self.hilos = self.maquinas = self.perfiles = None

    def revisar(self, ctx) -> None:
        self.hilos = self._comparar(ctx.config, "hilos", "hilo", self.hilos, _hilos(ctx, self.hilos), "ventana")
        self.maquinas = self._comparar(ctx.config, "espejos", "maquina", self.maquinas, _maquinas(ctx.config), "alcance")
        from telar import perfil_campos

        antes = self.perfiles
        self.perfiles = self._comparar(ctx.config, perfil_campos.COLECCION, "perfil", antes, _perfiles(ctx.config, self._fuentes), "archivo")
        self._revisar_documentos(ctx, otro_perfil=antes is not None and antes != self.perfiles)

    def _revisar_documentos(self, ctx, otro_perfil: bool = False) -> None:
        """Los documentos de las unidades: `proyecto:<ruta>` de los que cambiaron, en una sola tanda. La lista de las
        unidades se guarda; se rehace si cambió una carpeta donde hay unidades (una nueva, una que se fue), si cambió el
        perfil, y cada `LISTAR` miradas. Con otro perfil las unidades son otras: se empieza de nuevo, y quien las muestra
        las relee por `perfiles`."""
        self._quedan -= 1
        if otro_perfil or self._quedan < 0 or any(_firma(c) != f for c, f in self._carpetas.items()):
            from telar import lectura
            from telar.perfil import ErrorDePerfil

            try:
                nuevas = {r: d for r, (_, d) in lectura.indice(ctx.perfil, ctx.config.raiz).items()}
                # las de antes siguen: si una ya no tiene su documento lo dice `_documentos`, que distingue si no se pudo mirar
                self._unidades = nuevas if otro_perfil else self._unidades | nuevas
            except (ErrorDePerfil, OSError) as e:
                log.warning("vigilancia: no pude listar las unidades (siguen las de antes): %s", e)
            self._carpetas = {c: _firma(c) for c in {d.parent.parent for d in self._unidades.values()}}
            self._quedan = LISTAR
        antes = None if otro_perfil else self.documentos
        ahora = _documentos(self._unidades, antes or {})
        # lo que escribió telar ya se numeró, después de escribirlo: otra vez haría releer a la página que lo hizo
        ya = _numerados(ctx.config, self._hasta) if antes not in (None, ahora) else {}
        self.documentos = self._comparar(ctx.config, "proyectos", "proyecto", antes, ahora, "documento",
                                         salvo=lambda r: r in ahora and ahora[r][0] // 10**6 <= ya.get(r, 0))
        self._hasta = cambios.ultimo(ctx.config, "proyectos")

    @staticmethod
    def _comparar(config, coleccion: str, tipo: str, antes: dict | None, ahora: dict | None, que: str,
                  salvo=lambda x: False) -> dict | None:
        if ahora is None:
            return antes  # no se pudo mirar: no se concluye nada
        if antes is not None:
            from telar.direcciones import direccion_de

            cambios.anotar_varios(config, coleccion, [(direccion_de(tipo, x) if x else "", que)
                                                     for x in cambios.tocadas(antes, ahora) if not salvo(x)],
                                  por="telar")
        return ahora


def _hilos(ctx, antes: dict | None = None) -> dict[str, tuple] | None:
    """De cada hilo, lo que no pasa por el estado de telar: si vive y si tiene el foco. En "", la sesión: si hay una y si
    se la ve. Sin verla, los hilos quedan como en `antes`: no se sabe, y nadie murió."""
    from telar.mux.base import Ciego
    from telar.ordenes import _comun

    try:
        tel = _comun.tejer(ctx, con_ficha=False)
        _comun.exigir_vista(tel)
    except Ciego:
        return {**(antes or {}), "": (False, False)}
    return {"": (tel.viva, True)} | {h.nombre: (tel.vivo(h), h.activo) for h in tel.hilos}


def _maquinas(config) -> dict[str, tuple]:
    """De cada máquina con foto aquí, si está en línea (telar.alcance): deja de estarlo sin que llegue nada."""
    from telar import alcance

    return {n: (a.en_linea, a.conocida) for n, a in alcance.todas(config).items()}


def _firma(ruta) -> tuple:
    """Cuándo se escribió un archivo y cuánto mide; () si no está o no se puede mirar."""
    try:
        s = ruta.stat()
    except OSError:
        return ()
    return s.st_mtime_ns, s.st_size


def _documentos(unidades: dict[str, Path], antes: dict[str, tuple]) -> dict[str, tuple]:
    """De cada unidad, la firma de su documento. La que ya no lo tiene no va; la que no se pudo mirar queda como en `antes`:
    no se sabe."""
    salida = {}
    for ruta, documento in unidades.items():
        try:
            s = documento.stat()
        except (FileNotFoundError, NotADirectoryError):
            continue
        except OSError:
            if ruta in antes:
                salida[ruta] = antes[ruta]
            continue
        salida[ruta] = (s.st_mtime_ns, s.st_size)
    return salida


def _numerados(config, hasta: cambios.Marca) -> dict[str, int]:
    """Las unidades que se numeraron después de `hasta`, y cuándo (en milisegundos)."""
    return {unquote(c["direccion"].removeprefix("proyecto:")): round(datetime.fromisoformat(c["cuando"]).timestamp() * 1000)
            for c in cambios.ultimos(config, "proyectos", tope=cambios.A_LA_VEZ) if c["serie"] != hasta.serie or c["n"] > hasta.n}


def _perfiles(config, fuentes: dict[str, tuple] | None = None) -> dict[str, tuple]:
    """De cada repositorio, la firma de su perfil, de su `local.yaml` y de los archivos de donde el perfil toma valores
    (telar.vocabularios): cuándo se escribieron y cuánto miden. `fuentes`, cuáles son esos archivos según la mirada anterior:
    el perfil se vuelve a leer solo si cambió."""
    from telar import perfil_campos

    fuentes = {} if fuentes is None else fuentes
    salida = {}
    for repo, a in perfil_campos.archivos(config).items():
        suya = (_firma(a), _firma(a.with_name("local.yaml")))
        if repo not in fuentes or fuentes[repo][0] != suya:
            fuentes[repo] = (suya, perfil_campos.fuentes(config, repo))
        salida[repo] = (*suya, *(_firma(x) for x in fuentes[repo][1]))
    return salida


async def girar(contexto) -> None:
    """Las miradas del servicio (telar.api). Sin páginas no se mira, y al volver una, la primera mirada es la base."""
    vigia, avisada = Vigia(), ""
    while True:
        await asyncio.sleep(CADA)
        if not hay_quien_mire():
            vigia.olvidar()
            continue
        try:
            await asyncio.to_thread(vigia.revisar, contexto())
            avisada = ""
        except Exception as e:  # noqa: BLE001 - una mirada que falla no detiene las siguientes
            if str(e) != avisada:
                log.warning("vigilancia: %s", e)
            avisada = str(e)
