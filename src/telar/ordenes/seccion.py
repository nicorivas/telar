"""`telar seccion` — la página de una sección de la lista de hilos.

    telar seccion              las secciones declaradas
    telar seccion diario       corre su `home` y muestra lo que devuelve
    telar seccion diario --json

Una sección se declara en la configuración (`[secciones.<clave>]`) con los hilos que le
pertenecen y, si quiere, un `home`: un comando que imprime el JSON de su página. telar lo
corre, comprueba que tenga la forma del contrato (docs/contratos.md) y lo entrega; qué
dice la página es asunto de quien escribió el comando.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from telar.ordenes import _comun

AYUDA = "La página de una sección de la lista: corre su `home` y devuelve su JSON."

#: cuánto se le espera al comando: una página que tarda más que esto no es una página.
ESPERA = 30


def validar(datos: object) -> str:
    """"" si `datos` cumple el contrato de una página; si no, qué falla."""
    if not isinstance(datos, dict):
        return "se esperaba un objeto"
    if not isinstance(datos.get("titulo", ""), str):
        return "titulo: se esperaba un texto"
    bloques = datos.get("bloques", [])
    if not isinstance(bloques, list):
        return "bloques: se esperaba una lista"
    for i, b in enumerate(bloques):
        if not isinstance(b, dict):
            return f"bloques[{i}]: se esperaba un objeto"
        items = b.get("items", [])
        if not isinstance(items, list) or not all(isinstance(x, dict) for x in items):
            return f"bloques[{i}].items: se esperaba una lista de objetos"
        if not isinstance(b.get("destacado", False), bool):
            return f"bloques[{i}].destacado: se esperaba true o false"
        if b.get("color", "azul") not in COLORES:
            return f"bloques[{i}].color: {', '.join(COLORES)}"
        for j, x in enumerate(items):
            for campo in ("mensaje", "nombre", "enlace"):
                if not isinstance(x.get(campo, ""), str):
                    return f"bloques[{i}].items[{j}].{campo}: se esperaba un texto"
        if "lienzo" in b:
            problema = _lienzo(b["lienzo"])
            if problema:
                return f"bloques[{i}].lienzo: {problema}"
        if "marco" in b:
            problema = _marco(b["marco"])
            if problema:
                return f"bloques[{i}].marco: {problema}"
    if "acciones" in datos:
        problema = _acciones(datos["acciones"])
        if problema:
            return f"acciones: {problema}"
    # los de la ficha de una lectura (una pestaña con `vista = "lectura"`): textos, y los temas, nombres o {nombre, nota}
    for campo in ("fuente", "fecha", "estado", "procesando"):
        if not isinstance(datos.get(campo) or "", str):
            return f"{campo}: se esperaba un texto"
    temas = datos.get("temas", [])
    if not isinstance(temas, list) or not all(
            isinstance(t, str) or (isinstance(t, dict) and isinstance(t.get("nombre"), str) and isinstance(t.get("nota", ""), str))
            for t in temas):
        return 'temas: se esperaba una lista de nombres, o de {"nombre": …, "nota": ruta}'
    # las relaciones que propone para el grafo, y el vocabulario de sus tipos
    conexiones = datos.get("conexiones", [])
    if not isinstance(conexiones, list) or not all(
            isinstance(c, dict) and isinstance(c.get("nota"), str) and isinstance(c.get("tipo"), str)
            and all(isinstance(c.get(k) or "", str) for k in ("titulo", "porque", "ancla")) and c.get("elegida") in (None, True, False)
            for c in conexiones):
        return 'conexiones: se esperaba una lista de {"nota", "tipo", "titulo", "porque", "ancla", "elegida": true|false|null}'
    tipos = datos.get("tipos", [])
    if not isinstance(tipos, list) or not all(isinstance(t, dict) and isinstance(t.get("tipo"), str) for t in tipos):
        return 'tipos: se esperaba una lista de {"tipo", "que", "distingue", "grupo", "color"}'
    if any(t.get("color", "azul") not in COLORES for t in tipos):
        return f"tipos: color: {', '.join(COLORES)}"
    # lo que la persona respondió, cada acto por su lado: la relevancia, los comentarios y si pidió guardarla; y el original
    relevante = datos.get("relevante")
    if relevante is not None and not (isinstance(relevante, dict) and relevante.get("valor") in ("si", "no")
                                      and isinstance(relevante.get("fecha", ""), str)):
        return 'relevante: se esperaba null o {"valor": "si"|"no", "fecha"}'
    comentarios = datos.get("comentarios", [])
    if not isinstance(comentarios, list) or not all(
            isinstance(k, dict) and isinstance(k.get("texto"), str) and isinstance(k.get("fecha", ""), str) for k in comentarios):
        return 'comentarios: se esperaba una lista de {"fecha", "texto"}'
    guardada = datos.get("guardada")
    if guardada is not None and not (isinstance(guardada, dict) and isinstance(guardada.get("fecha", ""), str)
                                     and isinstance(guardada.get("hecha", False), bool)):
        return 'guardada: se esperaba null o {"fecha", "hecha": true|false}'
    original = datos.get("original")
    if original is not None and not (isinstance(original, dict)
                                     and all(isinstance(original.get(k, ""), str) for k in ("ruta", "maquina", "url", "falla", "fecha"))
                                     and type(original.get("comentarios", 0)) is int and original.get("comentarios", 0) >= 0):
        return 'original: se esperaba null o {"ruta", "maquina", "url", "falla", "fecha"} (textos) y "comentarios" (un número)'
    return ""


COLORES = ("azul", "amarillo", "verde", "rojo", "magenta", "cian", "violeta")
TIPOS_ACCION = ("comando", "hilo", "abrir")
MAX_ACCIONES = 12


def _acciones(lista: object) -> str:
    """Los botones de una página: correr un comando, llevar al hilo o abrir un enlace."""
    # doce: ⏎ para la principal y del 1 al 9 para las demás; las últimas no tienen tecla, pero se pinchan
    if not isinstance(lista, list) or len(lista) > MAX_ACCIONES:
        return f"se esperaba una lista de hasta {MAX_ACCIONES} acciones"
    principales = 0
    for i, a in enumerate(lista):
        if not isinstance(a, dict) or not isinstance(a.get("nombre"), str) or not a["nombre"].strip():
            return f"[{i}]: se esperaba un objeto con nombre"
        tipo = a.get("tipo", "comando")
        if tipo not in TIPOS_ACCION:
            return f"[{i}].tipo: {', '.join(TIPOS_ACCION)}"
        if tipo == "comando":
            c = a.get("comando")
            if not isinstance(c, list) or not c or not all(isinstance(x, str) and x for x in c):
                return f"[{i}].comando: se esperaba una lista de palabras"
        if tipo == "abrir" and not (isinstance(a.get("enlace"), str) and a["enlace"]):
            return f"[{i}].enlace: falta"
        for campo in ("pide", "color", "mensaje", "nombre_hilo"):
            if not isinstance(a.get(campo, ""), str):
                return f"[{i}].{campo}: se esperaba un texto"
        for campo in ("principal", "confirmar", "al_hilo", "cualquier_nota"):
            if not isinstance(a.get(campo, False), bool):
                return f"[{i}].{campo}: se esperaba true o false"
        principales += bool(a.get("principal"))
    return "" if principales <= 1 else "solo una acción puede ser principal"


def _lienzo(l: object) -> str:
    """Un lienzo es una página HTML local que se muestra en un iframe dentro del panel."""
    if not isinstance(l, dict):
        return "se esperaba un objeto"
    archivo = l.get("archivo")
    if not isinstance(archivo, str) or not archivo.endswith(".html") or not Path(archivo).is_absolute():
        return "archivo: se esperaba la ruta absoluta de un .html"
    if not Path(archivo).is_file():
        return f"no existe {archivo}"
    problema = _alto(l.get("alto", 240))
    if problema:
        return problema
    params = l.get("params", {})
    if not isinstance(params, dict) or not all(isinstance(k, str) and isinstance(v, (str, int, float)) for k, v in params.items()):
        return "params: se esperaba un objeto de textos"
    memoria = l.get("memoria")
    if memoria is not None and (not isinstance(memoria, str) or not memoria.endswith(".json") or not Path(memoria).is_absolute()):
        return "memoria: se esperaba la ruta absoluta de un .json"
    return ""


def _alto(alto: object) -> str:
    """Píxeles entre 40 y 2000, o «lleno»: lo que queda del panel bajo la cabecera."""
    if alto == "lleno":
        return ""
    if not isinstance(alto, int) or isinstance(alto, bool) or not 40 <= alto <= 2000:
        return "alto: se esperaba un número de píxeles entre 40 y 2000, o «lleno»"
    return ""


def _marco(m: object) -> str:
    """Un marco es una página servida (http o https) que se muestra en un iframe dentro del panel."""
    if not isinstance(m, dict):
        return "se esperaba un objeto"
    url = m.get("url")
    if not isinstance(url, str) or not url.startswith(("http://", "https://")):
        return "url: se esperaba una dirección http:// o https://"
    return _alto(m.get("alto", 240))


def correr(comando, que: str, entorno: dict | None = None) -> tuple[dict | None, str]:
    """Corre un comando que imprime una página y la valida. (datos, error o ""). `entorno`, el de un módulo
    (`modulos.entorno`) si la página es suya; sin él, el de telar."""
    try:
        r = subprocess.run(list(comando), capture_output=True, text=True, timeout=ESPERA * 2, env=entorno)
    except (OSError, subprocess.TimeoutExpired) as e:
        return None, f"{que} no corrió: {e}"
    if r.returncode != 0:
        return None, f"{que} salió con {r.returncode}: {r.stderr.strip()[-300:]}"
    try:
        datos = json.loads(r.stdout)
    except ValueError:
        return None, f"{que} no devolvió JSON"
    problema = validar(datos)
    return (None, f"{que} no cumple el contrato: {problema}") if problema else (datos, "")


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("seccion", AYUDA)
    p.epilog = __doc__
    p.add_argument("clave", nargs="?", default="", help="cuál; sin ella, la lista")
    p.add_argument("--json", action="store_true", help="la página, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo

    secciones = {s.clave: s for s in ctx.config.secciones}
    if not o.clave:
        for s in secciones.values():
            print(f"{s.clave}  {s.nombre}  " + _comun.tenue(", ".join(s.hilos) + (" · con home" if s.home else "")))
        if not secciones:
            print(_comun.tenue("no hay secciones: se declaran en la configuración, [secciones.<clave>]"))
        return 0

    from telar.servicios import ErrorDeServicio
    from telar.servicios import paginas

    try:
        pagina = paginas.seccion(ctx, o.clave)
    except ErrorDeServicio as e:
        return _comun.queja(str(e))
    datos = pagina.model_dump(mode="json", exclude_unset=True)
    if o.json:
        return _comun.escribir_json(datos)
    s = secciones.get(o.clave)
    print(datos.get("titulo") or (s.nombre if s else o.clave))
    for b in datos.get("bloques", []):
        if b.get("titulo"):
            print(f"\n{b['titulo'].upper()}")
        if b.get("texto"):
            print(b["texto"])
        for x in b.get("items", []):
            print(f"  · {x.get('titulo', '')}  " + _comun.tenue((x.get("fecha") or "")[:16]))
    return 0
