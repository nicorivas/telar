"""Cambiar un TOML escrito a mano sin perder lo que no se toca: poner o quitar una clave, agregar, renombrar o quitar una
tabla. Todo es texto → texto, sin leer ni escribir archivos: quien escribe revisa antes que el resultado se siga leyendo
(telar.mundos_raiz, telar.listas).

    from telar import tablas_toml as tt
    t = tt.poner(texto, ("mundos", "trabajo"), "rutas", ("empresa/", "clientes/"))   # en su lugar, o al final de su tabla
    t = tt.poner(t, ("mundos",), "fuera", None)                                      # None la quita
    t = tt.agregar_tabla(t, ("mundos", "estudio"))                                   # después de la última [mundos.…]
    t = tt.renombrar_tabla(t, ("mundos", "estudio"), ("mundos", "taller"))
    t = tt.quitar_tabla(t, ("mundos", "taller"))

Una tabla se nombra por su camino (`("mundos", "trabajo")`), así que da igual cómo se escribió su cabecera (con comillas,
con espacios). El comentario pegado encima de una cabecera es de ella. Una tupla de varias va en una línea por cosa: así un
cambio es una línea en git, y dos máquinas que agregan cosas distintas chocan menos; una lista, en una sola línea. Una
tabla escrita en línea (`mundos = { … }`) o con puntos (`mundos.trabajo.color = …`) no se sabe cambiar: el que escribe lo
nota al revisar.
"""

from __future__ import annotations

import re
import tomllib

__all__ = ["camino_de", "partes", "valor", "con_clave", "poner", "agregar_tabla", "renombrar_tabla", "quitar_tabla", "vaciar",
           "cabecera"]

#: una clave que va sin comillas; las demás, entre comillas
_SIN_COMILLAS = re.compile(r"[A-Za-z0-9_-]+")
_CABECERA = re.compile(r"^\s*\[")


def _clave(k: str) -> str:
    from telar.config import _valor_toml

    return k if _SIN_COMILLAS.fullmatch(k) else _valor_toml(k)


def cabecera(camino: tuple[str, ...]) -> str:
    """`[mundos.trabajo]`, con comillas donde hacen falta."""
    return f"[{'.'.join(_clave(k) for k in camino)}]"


def camino_de(linea: str) -> tuple[str, ...]:
    """El camino de la tabla que abre esa línea; () si no es una cabecera que se lea."""
    try:
        d = tomllib.loads(linea)
    except tomllib.TOMLDecodeError:
        return ()
    salida = []
    while isinstance(d, (dict, list)) and d:
        if isinstance(d, list):
            d = d[0]
            continue
        k = next(iter(d))
        salida.append(k)
        d = d[k]
    return tuple(salida)


def partes(texto: str) -> list[tuple[tuple[str, ...], list[str]]]:
    """El archivo, en tablas: (su camino, sus líneas); la primera, lo de antes de cualquier tabla, con (). El comentario
    pegado encima de una cabecera es de ella, salvo la cabeza del archivo."""
    salida: list[tuple[tuple[str, ...], list[str]]] = [((), [])]
    # una línea que abre con «[» dentro de un arreglo de varias no es una cabecera
    hondo = 0
    for linea in texto.splitlines():
        if not hondo and _CABECERA.match(linea):
            antes = salida[-1][1]
            suyos: list[str] = []
            while antes and antes[-1].lstrip().startswith("#"):
                suyos.insert(0, antes.pop())
            if suyos and not antes and len(salida) == 1:  # la cabeza del archivo, no un comentario de la primera tabla
                antes.extend(suyos)
                suyos = []
            salida.append((camino_de(linea), [*suyos, linea]))
            continue
        sin = re.sub(r'"(?:[^"\\]|\\.)*"|\'[^\']*\'|#.*', "", linea)
        hondo = max(0, hondo + sin.count("[") - sin.count("]"))
        salida[-1][1].append(linea)
    return salida


def _juntar(ps) -> str:
    return "\n".join(x for _, ls in ps for x in ls).strip("\n") + "\n" if any(ls for _, ls in ps) else ""


def valor(v) -> str:
    """Un valor en TOML; una tupla de varias, una cosa por línea; una lista, en una."""
    from telar.config import _valor_toml

    if isinstance(v, tuple) and len(v) > 1:
        return "[\n" + "".join(f"    {_valor_toml(x)},\n" for x in v) + "]"
    return _valor_toml(list(v) if isinstance(v, tuple) else v)


def con_clave(lineas: list[str], clave: str, v) -> list[str]:
    """Las líneas de una tabla con `clave = v`: en su lugar (aunque ocupe varias), o al final; None la quita. Si ya dice eso
    mismo, quedan como están (también cómo estaba escrito)."""
    escrita = _clave(clave)
    nuevas = f"{escrita} = {valor(v)}".split("\n") if v is not None else []
    i = next((n for n, r in enumerate(lineas) if re.match(rf"\s*(?:{re.escape(escrita)}|\"{re.escape(clave)}\")\s*=", r)), -1)
    if i < 0:
        if not nuevas:
            return lineas
        fin = max((n for n, r in enumerate(lineas) if r.strip()), default=-1) + 1
        return [*lineas[:fin], *nuevas, *lineas[fin:]]
    for fin in range(i + 1, len(lineas) + 1):
        try:
            ahora = tomllib.loads("\n".join(lineas[i:fin]))[clave]
        except tomllib.TOMLDecodeError:
            continue
        if v is not None and ahora == (list(v) if isinstance(v, tuple) else v):
            return lineas
        return [*lineas[:i], *nuevas, *lineas[fin:]]
    return lineas  # no se lee: lo dice la revisión del que escribe


def poner(texto: str, camino: tuple[str, ...], clave: str, v) -> str:
    """El texto con `clave = v` en esa tabla (None la quita). Si la tabla no está, se agrega (`agregar_tabla`)."""
    ps = partes(texto)
    if not any(c == camino for c, _ in ps):
        if v is None:
            return texto
        texto = agregar_tabla(texto, camino)
        ps = partes(texto)
    i = next(n for n, (c, _) in enumerate(ps) if c == camino)
    ps[i] = (camino, con_clave(ps[i][1], clave, v))
    return _juntar(ps)


def agregar_tabla(texto: str, camino: tuple[str, ...], antes_de: tuple[str, ...] = ()) -> str:
    """El texto con esa tabla, vacía, después de la última hermana suya (`[mundos.…]`), o justo antes de `antes_de`; la madre de
    otras (`[mundos]`), antes de la primera; al final, si no hay ninguna."""
    ps = partes(texto)
    if any(c == camino for c, _ in ps):
        return texto
    hermanas = [n for n, (c, _) in enumerate(ps) if len(camino) > 1 and c[:len(camino) - 1] == camino[:-1] and len(c) >= len(camino)]
    i = next((n for n, (c, _) in enumerate(ps) if c and (c == antes_de or c[:len(camino)] == camino)), (hermanas[-1] if hermanas else len(ps) - 1) + 1)
    antes = ps[i - 1][1]
    while antes and not antes[-1].strip():
        antes.pop()
    ps.insert(i, (camino, [*([""] if any(ls for _, ls in ps[:i]) else []), cabecera(camino), *([""] if i < len(ps) else [])]))
    return _juntar(ps)


def renombrar_tabla(texto: str, camino: tuple[str, ...], nuevo: tuple[str, ...]) -> str:
    """El texto con la cabecera de esa tabla (y las de sus subtablas) cambiada; lo de adentro queda igual."""
    ps = partes(texto)
    for n, (c, ls) in enumerate(ps):
        if c and c[:len(camino)] == camino:
            ps[n] = (c, [re.sub(r"\[[^\]]*\]", lambda _m, c=c: cabecera((*nuevo, *c[len(camino):])), x, count=1)
                         if _CABECERA.match(x) and camino_de(x) == c else x for x in ls])
    return _juntar(ps)


def quitar_tabla(texto: str, camino: tuple[str, ...]) -> str:
    """El texto sin esa tabla ni sus subtablas, con los comentarios pegados encima."""
    ps = partes(texto)
    quedan = [(c, ls) for c, ls in ps if not c or c[:len(camino)] != camino]
    return texto if len(quedan) == len(ps) else _juntar(quedan)


def vaciar(texto: str, camino: tuple[str, ...]) -> str:
    """El texto sin esa tabla si no le queda nada (ni una clave ni un comentario adentro); si no, igual."""
    ps = partes(texto)
    quedan = [(c, ls) for c, ls in ps if c != camino
              or any(x.strip() for x in ls[next(n for n, x in enumerate(ls) if _CABECERA.match(x)) + 1:])]
    return texto if len(quedan) == len(ps) else _juntar(quedan)
