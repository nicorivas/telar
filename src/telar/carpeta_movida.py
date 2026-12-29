"""Adónde se fue una carpeta que ya no está, según el historial de git del repositorio que la contenía.

    from telar import carpeta_movida
    carpeta_movida.adonde(Path("/casa/proyectos/faro"))   # /casa/experimentos/faro, o None si no se puede saber

Git no guarda renombres: los deduce comparando lo que un commit borró con lo que agregó. Aquí se miran los últimos commits que
borraron algo de la carpeta y, en cada uno, qué archivos suyos aparecieron con el mismo nombre en otra parte. Se fue a donde
llegaron casi todos (`CASI_TODOS` de cada 100), si son al menos la mitad de los que llegó a tener: un archivo que se rescató de
una carpeta borrada no dice que la carpeta se mudó. Si la de llegada tampoco está, se la sigue, hasta `SALTOS` veces.

Solo lee. Una mudanza sin commitear, o a otro repositorio, no se sabe.
"""

from __future__ import annotations

import os
import subprocess
from collections import Counter
from pathlib import Path

#: cuántos commits que borraron algo de la carpeta se miran, los últimos
COMMITS = 10
#: qué parte de los archivos renombrados tiene que haber llegado al mismo lugar, de cada 100
CASI_TODOS = 80
#: cuántas veces seguidas pudo mudarse
SALTOS = 5

#: (repositorio, su HEAD, carpeta) → adónde se fue: con el mismo HEAD, la respuesta es la misma
_SABIDO: dict[tuple[str, str, str], str] = {}


def _git(repo: Path, *args: str) -> str:
    """Lo que responde git; "" si falla o tarda demasiado."""
    try:
        r = subprocess.run(["git", "-C", str(repo), "--literal-pathspecs", *args], capture_output=True, timeout=15,
                           env={**os.environ, "GIT_OPTIONAL_LOCKS": "0"})
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return r.stdout.decode("utf-8", "replace") if r.returncode == 0 else ""


def adonde(vieja: Path) -> Path | None:
    """La carpeta (o el archivo) donde hoy está lo que estaba en `vieja`, que ya no existe; None si no se puede saber."""
    vieja = Path(vieja)
    if not vieja.is_absolute() or vieja.exists():
        return None
    esta = next((p for p in vieja.parents if p.is_dir()), None)
    if esta is None:
        return None
    arriba, cabeza = _git(esta, "rev-parse", "--show-toplevel").strip(), _git(esta, "rev-parse", "HEAD").strip()
    if not arriba or not cabeza:
        return None
    repo = Path(arriba).resolve()
    try:
        ruta = (esta.resolve() / vieja.relative_to(esta)).relative_to(repo).as_posix()
    except (ValueError, OSError):
        return None
    vistas = set()
    for _ in range(SALTOS):
        vistas.add(ruta)
        clave = (str(repo), cabeza, ruta)
        if clave not in _SABIDO:
            _SABIDO[clave] = _un_salto(repo, ruta)
        ruta = _SABIDO[clave]
        if not ruta or ruta in vistas:
            return None
        if (repo / ruta).exists():
            return repo / ruta
    return None


def _un_salto(repo: Path, ruta: str) -> str:
    """Adónde se movió `ruta` la última vez, relativa al repositorio; "" si no se sabe."""
    votos: Counter[str] = Counter()
    llego_a_tener = 0
    for commit in _git(repo, "log", f"-{COMMITS}", "--no-renames", "--diff-filter=D", "--format=%H", "--", ruta).split():
        tenia = _git(repo, "ls-tree", "-r", "-z", "--name-only", f"{commit}^", "--", ruta).split("\0")
        llego_a_tener = max(llego_a_tener, sum(1 for x in tenia if x))
        partes = _git(repo, "diff-tree", "-r", "-M", "-z", "--name-status", "--diff-filter=R", "--no-commit-id", commit).split("\0")
        for antes, despues in zip(partes[1::3], partes[2::3]):
            if antes == ruta:
                votos[despues] += 1
            elif antes.startswith(f"{ruta}/") and despues.endswith(cola := antes[len(ruta):]) and despues != cola[1:]:
                votos[despues[:-len(cola)]] += 1
    if not votos:
        return ""
    nueva, suyos = votos.most_common(1)[0]
    return nueva if suyos * 100 >= CASI_TODOS * votos.total() and suyos * 2 >= llego_a_tener else ""
