"""Lo que una decisión trae para que la persona pueda decidir, y nada más: por qué es suya, qué pasa, qué cambia con cada
opción, la recomendada con su porqué y el material para mirar. Sin eso telar no la acepta: un 422 que dice, de una vez,
todo lo que falta y con qué orden se dice. Se exige al plantearla; las de antes se leen igual."""

from __future__ import annotations

import json
import re
from pathlib import Path

from telar.servicios import ErrorDeServicio

from . import archivo as A
from . import repos as R
from . import vista as V

#: lo más largo de «qué pasa»: lo demás va en el detalle
TOPE_QUE_PASA = 900
_URL = re.compile(r"https?://\S+")


def frases(texto: str) -> int:
    """Cuántas frases trae un texto. Un punto dentro de una palabra (`informe.md`, `v1.2`) no termina una."""
    return len([x for x in re.split(r"(?<=[.!?…])\s+", " ".join(texto.split())) if re.search(r"\w", x)])


def motivos(valor) -> list:
    """Los motivos que se dieron, por su id (`terceros, criterio`) o como lista. 422 si uno no existe."""
    ids = [A.normal(x) for x in R.lista_de(valor)]
    if raros := [x for x in ids if x not in A.MOTIVOS]:
        raise ErrorDeServicio(f"«{raros[0]}» no es un motivo: " + "; ".join(f"{k}, {v}" for k, v in A.MOTIVOS.items()), 422)
    return list(dict.fromkeys(ids))


def material(valores, carpeta: Path, raiz: Path) -> list:
    """Lo que hay para mirar: cada uno una dirección (`archivo:…`, `gmail:…`), un enlace o la ruta de un archivo, que
    tiene que estar, con unas palabras después de « · » si se quiere. Da [(dirección, texto)]."""
    salida = []
    for v in valores or []:
        dicho, _, texto = str(v).strip().partition(" · ")
        dicho = dicho.strip()
        if not dicho:
            continue
        if not _URL.fullmatch(dicho) and not V._DIRECCION.fullmatch(dicho):
            ruta = Path(dicho).expanduser()
            ruta = ruta if ruta.is_absolute() else next((d / ruta for d in (carpeta, raiz) if (d / ruta).exists()), carpeta / ruta)
            if not ruta.exists():
                raise ErrorDeServicio(f"el material «{dicho}» no está: una ruta que exista, una dirección (tipo:id) o un enlace", 422)
            dicho = V.direccion_de_archivo(ruta, raiz)
        salida.append((dicho, " ".join(texto.split())))
    return salida


def crear_tarea(quien: str) -> str:
    """La orden con que un agente crea la tarea de un trabajo que no tiene."""
    return "telar objeto tarea: crear --params '" + json.dumps(
        {"titulo": "<el trabajo que haces>", "dueno": quien or "<tú>"}, ensure_ascii=False) + "'"


def exigir(*, tarea: str, motivos: list, que_pasa: str, opciones: list, recomendada: str, por_que: str, material: list,
           quien: str = "") -> None:
    """422 con todo lo que le falta, si le falta algo. `opciones`: dicts con `id`, `texto` y `cambia`."""
    falta: list[tuple[str, str]] = []
    if not tarea:
        falta.append(("tarea", f"de qué tarea cuelga: --sobre tarea:<id>. Si el trabajo no tiene, créala como tuya: {crear_tarea(quien)}"))
    if not motivos:
        falta.append(("motivo", "por qué es de la persona: --motivo " + " | ".join(A.MOTIVOS)
                      + f" ({'; '.join(f'{k}: {v}' for k, v in A.MOTIVOS.items())}). Si no es ninguno, es tuya: hazla y anótala en la "
                      + f"tarea (telar objeto {tarea or 'tarea:<id>'} anotar --params '{{\"texto\": \"decidí … porque …\"}}')"))
    n = frases(que_pasa)
    if not 2 <= n or len(que_pasa.strip()) > TOPE_QUE_PASA:
        dice = "no lo dice" if n == 0 else "trae una frase" if n == 1 else f"trae {len(que_pasa.strip())} caracteres"
        falta.append(("que-pasa", f"qué pasa, en dos o tres frases, para quien no ha visto nada de esto: --que-pasa \"…\" ({dice}; "
                      "lo largo va en --detalle)"))
    if len(opciones) < 2:
        falta.append(("opciones", "al menos dos opciones: \"a: texto | qué cambia\" \"b*: texto | qué cambia\""))
    if sin := [o["id"] for o in opciones if not o["cambia"]]:
        falta.append(("cambia", f"qué cambia con cada opción, después de « | » (falta en {', '.join(sin)}): \"a: texto | qué "
                      "cambia\"; si no se puede deshacer, \"a!: texto | qué cambia\""))
    if not recomendada:
        falta.append(("recomendada", "la que recomiendas: un * después de su id (\"b*: texto | qué cambia\")"))
    if not por_que.strip():
        falta.append(("por-que", "por qué la recomiendas: --por-que \"…\""))
    if not material:
        falta.append(("material", "qué mirar antes de decidir: --material <ruta, dirección o enlace> (se repite): el documento, el "
                      "diff, o lo que se entrega (el borrador, el correo), que ella puede corregir ahí mismo"))
    if falta:
        raise ErrorDeServicio("a esta decisión le falta " + ("algo" if len(falta) == 1 else f"contexto ({len(falta)} cosas)")
                              + " para que la persona pueda decidir:\n" + "\n".join(f"  - {t}" for _, t in falta),
                              422, {"falta": [k for k, _ in falta]})
