"""Si una tarea dice lo que tiene que decir: quién la tiene, por qué, y qué la cierra. Solo mira la tarea; lo que pide
mirar afuera (que exista lo que nombra, que esté en el índice de su carpeta) es de telar.servicios.validar_tareas.

    from telar.tipos import validar
    validar.fila(t)      # [(2, "la tiene un tercero, y está activa: …")]: cada falla, con el número de su comprobación
    validar.motivo(t)    # lo mismo en una frase, "" si no hay nada que decir

Una tarea abierta está en una de estas filas:

    quien_la_tiene   estado      y además
    agente           activa      `dueno`: el agente que la hace
    persona          activa      `impedimento` (`<categoría> · <detalle>`), y `dueno`: la persona
    persona          activa      `dueno`: una persona del equipo que tiene trabajo propio
    persona          espera      `espera: pregunta:<id>`, la decisión que tiene que tomar
    tercero          espera      `espera: <a quién>`
    nadie            algun-dia
    nadie            espera      `espera: tarea:<id>`, la que tiene que cerrarse antes

La fila del trabajo propio no vale para las personas que dice el repositorio (`solo_con_impedimento:` en su
`.telar/tareas.yaml`) o, si no lo dice, para la de la instalación: a ellas una tarea se les pasa con un impedimento o con una
decisión. Quién es cada dueño no lo sabe la tarea: lo dice quien tiene la configuración y el repositorio (`quien_es`,
que da telar.servicios.tipos.quien_es: «persona» para una de esas, «equipo», «agente», o "" si no se sabe); sin
él, o si no se sabe, la fila no se acepta.
"""

from __future__ import annotations

import re
from typing import Callable

from telar.tipos import tarea as tipo

__all__ = ["fila", "cierre", "sin_razon", "hueco", "motivo", "OBLIGATORIOS", "faltan"]

#: los campos que dice toda tarea, abierta o cerrada
OBLIGATORIOS = ("titulo", "estado", "cierra_cuando", "sobre", "creada")

_DICE = {"agente": "un agente", "persona": "una persona", "tercero": "un tercero", "nadie": "nadie"}


def _impedimento(valor: str) -> str:
    categoria, punto, detalle = valor.partition("·")
    if categoria.strip() not in tipo.IMPEDIMENTOS:
        return f"el impedimento «{valor}» no empieza con una categoría ({', '.join(tipo.IMPEDIMENTOS)})"
    if not punto or not detalle.strip():
        return f"el impedimento «{valor}» no dice cuál: se escribe `{categoria.strip()} · <detalle>`"
    return ""


def fila(t: tipo.Tarea, *, quien_es: Callable[[str], str] | None = None) -> list[tuple[int, str]]:
    """Las fallas de `estado` y `quien_la_tiene` (2) y de lo que esa fila exige (3). Una cerrada no la tiene nadie: [].
    `quien_es`: de un dueño, si es una persona sin trabajo propio («persona»), un agente («agente») u otra persona del equipo
    («equipo»), o "" si no está en el directorio del equipo."""
    if t.estado not in tipo.ESTADOS:
        return [(2, f"el estado «{t.estado}» no es uno de {', '.join(tipo.ESTADOS)}")]
    if t.estado in tipo.TERMINALES:
        return []
    quien, salida = t.quien_la_tiene, []
    if not quien:
        salida.append((2, "no dice quién la tiene (quien_la_tiene)"))
    elif quien not in tipo.ESTADOS_DE:
        salida.append((2, f"«{quien}» no dice quién la tiene: {', '.join(tipo.QUIENES)}"))
    elif t.estado not in tipo.ESTADOS_DE[quien]:
        salida.append((2, f"la tiene {_DICE[quien]}, y está «{t.estado}»: va con {' o '.join(tipo.ESTADOS_DE[quien])}"))
    if t.estado == "espera":
        if not t.espera:
            salida.append((3, "espera, y no dice a quién (espera)"))
        elif quien == "persona" and not tipo.es_decision(t.espera):
            salida.append((3, f"la tiene una persona y espera a «{t.espera}»: si decide ella, es una decisión (espera: "
                              "pregunta:<id>); si es alguien de afuera, la tiene un tercero"))
        elif quien == "tercero" and tipo.es_decision(t.espera):
            salida.append((3, "espera una decisión de una persona, y dice que la tiene un tercero"))
        elif quien == "tercero" and t.espera.startswith("tarea:"):
            salida.append((3, "espera a otra tarea, y dice que la tiene un tercero: hasta que esa se cierre no la tiene nadie"))
        elif quien == "nadie" and not t.espera.startswith("tarea:"):
            salida.append((3, f"no la tiene nadie y espera a «{t.espera}»: solo si espera a otra tarea (espera: tarea:<id>)"))
    if t.impedimento:
        if (mal := _impedimento(t.impedimento)):
            salida.append((3, mal))
    elif quien == "persona" and t.estado == "activa":
        es = quien_es(t.dueno) if quien_es is not None and t.dueno.strip() else None
        if es == "agente":
            salida.append((3, f"la tiene una persona, y la hace «{t.dueno}», que es un agente: si la hace él, la tiene un agente"))
        elif es != "equipo":
            # una sin trabajo propio, o no se sabe quién: sin impedimento no es suya
            salida.append((3, "la tiene una persona, y no dice qué le impide a un agente hacerla (impedimento)"
                           + (f"; si es trabajo propio de «{t.dueno}», falta en `personas:` de .telar/equipo.yaml" if es == "" else "")))
    return salida


def cierre(t: tipo.Tarea) -> list[tuple[int, str]]:
    """Las fallas de cómo se cerró (4): la fecha, y la razón si no se hizo. De `hecha` la razón es opcional."""
    if t.estado not in tipo.TERMINALES:
        return [(4, f"dice que se cerró el {t.cerrada}, y está «{t.estado}»")] if t.cerrada else []
    salida = []
    if not t.cerrada:
        salida.append((4, "está cerrada y no dice cuándo (cerrada)"))
    if t.quien_la_tiene:
        salida.append((4, "está cerrada y todavía dice quién la tiene (quien_la_tiene)"))
    if t.estado != "hecha":
        ultima = next((c.texto for c in reversed(t.historia) if c.tipo == "cierre"), None)
        if ultima is None:
            salida.append((4, f"está «{t.estado}», y su historia no tiene la línea [cierre] con la razón"))
        elif ultima.strip(" .:").lower() in _SIN_RAZON:
            salida.append((4, f"está «{t.estado}», y su línea [cierre] no dice por qué"))
    return salida


#: una línea [cierre] que solo repite el estado, como la escribe telar cuando nadie dio la razón
_SIN_RAZON = {"", *tipo.TERMINALES, *tipo._ETIQUETA_CIERRE.values()}


#: lo que se escribe para salir del paso: dice que se cerró, no con qué se sabe ni por qué
_VACIAS = _SIN_RAZON | {
    "hecho", "hechas", "listo", "lista", "ok", "okay", "done", "cerrar", "cerrada", "cerrado", "completar", "completada", "completado",
    "completa", "terminada", "terminado", "finalizada", "resuelta", "resuelto", "ya", "ya está", "ya esta", "ya está hecha",
    "ya está hecho", "está hecha", "está hecho", "está lista", "está listo", "se hizo", "sí", "si", "x", "na", "n/a", "no aplica",
    "ninguna", "none", "null", "nada", "sin razón", "sin razon", "sin prueba", "sin motivo", "la prueba", "la razón", "prueba",
    "razón", "razon", "motivo", "inferida"}
_ROTULO = re.compile(r"(?:prueba|raz[oó]n|motivo|inferida|hecha|caduca|caduc[oó]|descartada)\s*:\s*", re.I)
#: el hueco de un ejemplo, copiado sin llenar: «<commit, correo, ruta…>», «…»
_HUECO = re.compile(r"<(?!https?:|mailto:|[\w.+-]+@)[^<>]*>|\u2026|\.\.\.")


def sin_razon(nota: str) -> bool:
    """Si lo escrito al cerrar no dice con qué se sabe ni por qué: nada, solo el rótulo («prueba:»), el hueco del ejemplo sin
    llenar, o una palabra que repite que se cerró («listo»). Mira que haya algo escrito; si es cierto, no lo sabe."""
    texto = " ".join(str(nota or "").split())
    while m := _ROTULO.match(texto):
        texto = texto[m.end():]
    texto = _HUECO.sub("", texto).strip(" \t.,;:!¡¿?-–—·\"'«»()[]✓✔")
    return texto.casefold() in _VACIAS


def hueco(texto: str) -> bool:
    """Si no dice nada: vacío, o el hueco de un ejemplo sin llenar («<el agente que la hace>»)."""
    return not _HUECO.sub("", str(texto or "")).strip(" \t.,;:·-")


def faltan(t: tipo.Tarea) -> list[str]:
    """Los campos obligatorios que no dice: los de toda tarea, y `dueno` si hay quien la trabaje."""
    salida = [c for c in OBLIGATORIOS if not getattr(t, c)]
    trabaja = t.quien_la_tiene == "agente" or (t.quien_la_tiene == "persona" and t.estado == "activa")
    if trabaja and not t.cerrada_ya and not t.dueno:
        salida.append("dueno")
    return salida


def motivo(t: tipo.Tarea, *, quien_es: Callable[[str], str] | None = None) -> str:
    """Por qué una tarea abierta está fuera de formato, en una frase; "" si no lo está. Lo que se avisa al leerla: no todo lo
    que revisa `telar tareas validar`, sino lo que hace que no se sepa quién la mueve. `quien_es`, el de `fila`."""
    dichos = [m for _, m in fila(t, quien_es=quien_es)]
    if not t.cerrada_ya and t.quien_la_tiene and "dueno" in faltan(t):
        dichos.append("no dice quién la hace (dueno)")
    return "; ".join(dichos)
