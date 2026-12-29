"""`telar commit` — commitear solo unas rutas y subirlas, sin pisar lo que otros dejaron a medias.

    telar commit -m "mensaje" -- ruta1 ruta2     commitea esas (las nuevas también) y las sube
    telar commit -m "…" --local -- rutas          solo commitea
    telar commit --subir                          sube lo ya commiteado del repositorio de aquí
    telar commit … --sin-hook -- rutas            sin los hooks del commit (el --no-verify de git)
    telar commit … --automatico -- rutas          lo corre un programa: si falla, lo dice `telar doctor`
    telar commit … --json                         lo que pasó, como contrato

El repositorio es el de la primera ruta (o el de aquí, con `--subir`). Las rutas son relativas a donde se
está, como en git (no a la raíz del repositorio); una que no existe ni está en el repositorio no commitea nada y
lo dice. Commitea solo esas rutas
aunque el índice tenga otras cosas; nunca hace `git add -A` sin rutas, ni toca las marcadas
`skip-worktree`. Para subir, trae lo de arriba y rebasa encima, salvo que lo que llega toque un
archivo sin commitear de aquí: entonces lo junta y lo sube aparte, sin tocar el árbol ni la rama (en el
JSON, `como: "aparte"` y `fusion`), y esta copia queda atrás hasta que ese archivo se commitee. Si
juntarlo choca, lo dice y el commit queda local. Lo sin
commitear de otros se aparta a un stash mientras se rebasa y se devuelve; si no puede volver, no
sube y dice qué stash, qué archivos y cómo devolverlos. Un push que pierde la carrera con otro se
reintenta con espera. Cada intento queda en `<estado>/commits.log`.

Sube la rama entera, también los commits que otros dejaron locales: los nombra, con su hash y su título.

Corren los hooks del repositorio (los de `core.hooksPath` o `.git/hooks`): `pre-commit` y `commit-msg` al
commitear, que ven solo esas rutas y no lo que otros tengan a medias, y `pre-push` al subir. Si uno rechaza,
sale lo que dijo el hook y no hay commit, o el commit queda local si fue el `pre-push`. `--sin-hook` es para
cuando el hook falla por error, no para lo que rechaza con razón: salta los del commit, y el `pre-push` corre
igual; con `--subir`, salta el `pre-push`.

Sale con 0 si quedó commiteado (y subido, si se pidió), con 1 si quedó local por un choque o una
falla al subir (la red, el `pre-push`), con 2 si no se pudo commitear (una ruta que no existe, un
hook que rechaza, entre otras), con 3 si lo sin commitear de otros quedó fuera del árbol, en un
stash (el commit queda local), y con 4 si en esas rutas no había nada que commitear: nunca dice «subido» sin un commit nuevo, salvo que haya subido
commits que ya estaban pendientes, y entonces dice cuántos (en el JSON, `estado: "nada"`, `subido`
y `subidos`). Con `--subir`, 0 si la rama quedó arriba, con `subidos` diciendo cuántos commits subió.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from telar import git
from telar.ordenes import _comun

AYUDA = "Commitear solo unas rutas y subirlas, sin pisar lo que otros dejaron a medias."


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("commit", AYUDA)
    p.epilog = __doc__
    p.add_argument("rutas", nargs="*", help="lo que se commitea (después de --)")
    p.add_argument("-m", "--mensaje", default="", help="el mensaje del commit")
    p.add_argument("--local", action="store_true", help="commitear sin subir")
    p.add_argument("--subir", action="store_true", help="solo subir lo ya commiteado")
    p.add_argument("--sin-hook", action="store_true",
                   help="sin los hooks del commit (el --no-verify de git), para cuando uno falla por error; "
                        "con --subir, sin el pre-push")
    p.add_argument("--automatico", action="store_true",
                   help="lo corre un programa y nadie mira cómo termina: si falla, lo dice `telar doctor`")
    p.add_argument("--marca", action="append", default=[],
                   help="una marca para preguntar después cómo terminó (la pone la página; queda en commits.log)")
    p.add_argument("--json", action="store_true", help="lo que pasó, como JSON")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    hilo = os.environ.get("TELAR_HILO", "").strip()
    if o.subir and o.rutas:
        return _comun.queja("--subir no lleva rutas: sube lo que ya está commiteado")
    if not o.subir:
        if not o.rutas:
            return _comun.queja("¿qué rutas? telar commit -m \"…\" -- ruta1 ruta2")
        if not o.mensaje.strip():
            return _comun.queja("falta el mensaje: -m \"…\"")
        res = git.commitear([Path(r) for r in o.rutas], o.mensaje, sin_hook=o.sin_hook)
        if res.estado == "fallo":
            git.anotar(Path(ctx.config.estado), res, o.mensaje, automatico=o.automatico, marcas=o.marca, hilo=hilo)
            return _decir(res, o.json, 2)
        nada = res.estado == "nada"
    else:
        repo = git.repositorio(Path.cwd())
        if repo is None:
            return _comun.queja("aquí no hay un repositorio git")
        res = git.Resultado(repo=str(repo), estado="nada")
        nada = False
    if not o.local:
        res = git.subir(res, sin_hook=o.subir and o.sin_hook)
    if nada:  # nada nuevo en esas rutas: lo que haya subido eran commits de antes, y se dice así
        motivo = "no hay cambios en esas rutas: no commiteé nada"
        if res.estado == "subido":
            res.estado = "nada"
            if res.subidos:
                motivo += f"; subí {_commits(res.subidos)} que ya {_estaba(res.subidos)} en {res.rama}"
        elif not o.local and res.detalle:  # no subió: por qué (una rama sin la de arriba, un choque)
            motivo += f"; {'no subí: ' if res.estado == 'nada' else ''}{res.detalle}"
        res.detalle = motivo
    git.anotar(Path(ctx.config.estado), res, o.mensaje or "(subir)", automatico=o.automatico, marcas=o.marca, hilo=hilo)
    if res.estado == "apartado":
        return _decir(res, o.json, 3)
    if nada:
        return _decir(res, o.json, 4)
    # pedido subir: bien solo si quedó arriba; sin subir: bien si quedó commiteado
    bien = res.subido if not o.local else res.estado == "commiteado"
    return _decir(res, o.json, 0 if bien else 1)


def _commits(n: int) -> str:
    return f"{n} commit{'s' if n != 1 else ''}"


def _estaba(n: int) -> str:
    return "estaba pendiente" if n == 1 else "estaban pendientes"


def _cuales(res: git.Resultado, tope: int = 10) -> str:
    """Los commits que subieron y no hizo esta corrida, uno por línea."""
    salida = "".join(f"\n  · {c['commit']} {c['titulo']}" for c in res.arrastrados[:tope])
    resto = res.subidos - (1 if res.commit else 0) - tope
    return salida + (f"\n  · y {resto} más" if resto > 0 else "")


def _subido(res: git.Resultado) -> str:
    if res.commit:
        linea = f"{res.commit} en {res.rama}, subido"
        if res.subidos > 1:
            linea += f" (con {_commits(res.subidos - 1)} que ya {_estaba(res.subidos - 1)})"
    elif res.subidos:
        linea = f"subí {_commits(res.subidos)} a {res.rama}"
    else:
        linea = f"{res.rama} ya estaba al día arriba: nada que subir" + (f" ({res.detalle})" if res.detalle else "")
    if res.como == "aparte":
        linea += f"; {res.detalle}"
    return linea + (f" ({res.intentos} intentos)" if res.intentos > 1 else "")


def _decir(res: git.Resultado, como_json: bool, codigo: int) -> int:
    if como_json:
        _comun.escribir_json(res.json())
        return codigo
    lineas = {
        "subido": _subido(res),
        "commiteado": f"{res.commit} en {res.rama}, sin subir" + (f": {res.detalle}" if res.detalle else ""),
        "nada": res.detalle or "nada que commitear",
        "choque": f"{res.commit + ' queda local: ' if res.commit else 'no subí: '}{res.detalle}",
        "apartado": f"{res.commit + ' queda local, sin subir: ' if res.commit else 'no subí: '}{res.detalle}",
        "fallo": res.detalle,
    }
    print(lineas.get(res.estado, res.detalle) + _cuales(res), file=sys.stdout if codigo == 0 else sys.stderr)
    return codigo
