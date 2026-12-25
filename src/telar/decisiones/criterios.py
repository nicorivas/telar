"""El documento de criterios: lo que la persona dice de cómo le preguntan, donde lo lee cada agente al empezar.

Lo declara la raíz, en su `.telar/preguntas.yaml`, para todas sus máquinas:

    criterios: agentes/criterios-de-decision.md

Cada cosa que la persona dice de una decisión («no debiste preguntarme», «faltó contexto: …», texto libre) queda como una
línea en su sección «Registro», la más reciente arriba, con la fecha, de qué se trata, el agente y lo que dijo. telar pone el documento en el
contexto de cada agente (telar.ordenes.agente), así que rige desde la próxima sesión, sin esperar a que alguien lo resuma
en las secciones de arriba (eso no lo hace telar, y del resto del documento no toca nada).

`anotar` sirve también para lo que se dice de algo ya hecho sin preguntar (`debiste-preguntar`): la misma línea, con la dirección de
lo hecho.

El contexto de cada agente lo lee al arrancar: aquí arriba no se importa nada pesado (los servicios, al usarlos).
"""

from __future__ import annotations

from datetime import date
from pathlib import Path

from . import archivo as A
from . import repos as R

SECCION = "Registro"
#: lo que se puede decir: lo de una decisión que se planteó (archivo.FEEDBACK) y lo de algo que se hizo sin plantearla (los
#: juicios de telar.hecho, con sus mismos ids)
CLASES = {**A.FEEDBACK, "debiste-preguntar": "debiste preguntármelo", "no-hacia-falta": "no hacía falta que lo supiera"}
#: cuánto del documento va en el contexto de un agente (caracteres): más largo, el comienzo y lo último del registro
TOPE_CONTEXTO = 8000

NUEVO = f"""# Criterios de decisión

Qué decide quien trabaja y qué decide la persona, según lo que ella ha dicho de cada decisión. telar pone este documento
en el contexto de cada agente.

## Principios

## Excepciones

## {SECCION}

Lo que la persona ha dicho, lo más reciente arriba. Lo anota telar, y rige igual que lo de arriba.

"""


def ruta(config) -> Path | None:
    """El documento, si la raíz lo declara (`criterios:` en su .telar/preguntas.yaml); None si no, o si no se lee."""
    raiz = getattr(config, "raiz", None)
    if not raiz:
        return None
    raiz = Path(raiz).expanduser()
    try:
        dicho = (R.lista_de((R.declaracion(R.Repo("", raiz)) or {}).get("criterios")) or [""])[0]
    except (OSError, ValueError):
        return None
    if not dicho:
        return None
    r = Path(dicho).expanduser()
    return r if r.is_absolute() else raiz / r


def frase(que: str, texto: str) -> str:
    """Lo dicho, en una línea: «faltó contexto: no decía el monto»; de «otra cosa», solo el texto."""
    texto = " ".join((texto or "").split())
    return texto if que == "otro" else CLASES[que] + (f": {texto}" if texto else "")


def pedir(que: str, texto: str, clases: dict) -> str:
    """La clase de lo dicho, por su id o por como se lee; sin ella y con texto, `otro`. 422 si no sirve."""
    from telar.servicios import ErrorDeServicio

    que = " ".join((que or "").split())
    clave = next((k for k, v in clases.items() if A.normal(que) in (k, A.normal(v))), "") if que else ("otro" if texto.strip() else "")
    if not clave:
        raise ErrorDeServicio(f"¿qué le dices? {', '.join(f'{k} («{v}»)' for k, v in clases.items())}, y un texto", 422)
    if clave in ("otro", "falto-contexto") and not texto.strip():
        raise ErrorDeServicio("¿qué contexto faltó?" if clave != "otro" else "¿qué le dices? el texto está vacío", 422)
    return clave


def anotar(ctx, que: str, texto: str, *, sobre: str, titulo: str = "", agente: str = "", hoy: date | None = None) -> dict:
    """Una línea arriba en «Registro»: la fecha, de qué trata (`sobre`, una dirección), el agente y lo que dijo. Crea el
    documento si falta y lo sube. Da {"archivo", "linea"}, o {"nota"} si la raíz no declara dónde."""
    from telar.servicios import ErrorDeServicio

    from . import acciones
    from . import vista as V

    que = pedir(que, texto, CLASES)
    destino = ruta(ctx.config)
    if destino is None:
        return {"nota": f"no quedó en el documento de criterios: la raíz no lo declara (`criterios: <ruta>` en {R.DECLARACION})"}
    titulo = " ".join(titulo.split())
    linea = " · ".join(x for x in (f"{hoy or date.today():%Y-%m-%d}", sobre + (f" («{titulo}»)" if titulo else ""), agente,
                                   frase(que, texto)) if x)
    if not destino.exists():
        destino.parent.mkdir(parents=True, exist_ok=True)
        try:
            with destino.open("x", encoding="utf-8") as f:
                f.write(NUEVO)
        except FileExistsError:
            pass  # otro proceso lo creó recién
    for intento in range(5):
        actual = destino.read_text(encoding="utf-8")
        try:
            A.escribir(destino, _con_linea(actual, linea), A.version_de(actual))
            break
        except A.ErrorDeVersion:
            if intento == 4:
                raise ErrorDeServicio(f"{destino.name} no dejó de cambiar: no pude anotar el feedback", 409) from None
    acciones.subir(destino.parent, [destino], "criterios de decisión: lo que dijo la persona")
    return {"archivo": V.direccion_de_archivo(destino, Path(ctx.config.raiz).expanduser()), "linea": linea}


def _seccion(lineas: list) -> tuple[int, int] | None:
    ini = next((i for i, x in enumerate(lineas) if x.startswith("## ") and A.normal(x[3:]) == A.normal(SECCION)), None)
    if ini is None:
        return None
    return ini, next((i for i in range(ini + 1, len(lineas)) if lineas[i].startswith(("# ", "## "))), len(lineas))


def _con_linea(texto: str, linea: str) -> str:
    """El documento con esa línea arriba de las de su sección (que se agrega al final si no está), después de lo que la
    explica. Lo demás queda byte a byte."""
    lineas = texto.rstrip("\n").split("\n")
    donde = _seccion(lineas)
    if donde is None:
        return "\n".join([*lineas, "", f"## {SECCION}", "", f"- {linea}", ""])
    ini, fin = donde
    primera = next((i for i in range(ini + 1, fin) if lineas[i].startswith("- ")), None)
    if primera is not None:
        return "\n".join([*lineas[:primera], f"- {linea}", *lineas[primera:], ""])
    ultima = fin
    while ultima > ini + 1 and not lineas[ultima - 1].strip():
        ultima -= 1
    return "\n".join([*lineas[:ultima], "", f"- {linea}", *lineas[ultima:], ""])


def para_contexto(config) -> str:
    """Lo que va en el contexto de un agente: el documento, o su comienzo y lo último del registro si es muy largo. ""
    si no hay."""
    donde = ruta(config)
    if donde is None:
        return ""
    try:
        texto = donde.read_text(encoding="utf-8").strip()
    except (OSError, UnicodeDecodeError):
        return ""
    if not texto:
        return ""
    if len(texto) > TOPE_CONTEXTO:
        lineas = texto.split("\n")
        ini, fin = _seccion(lineas) or (len(lineas), len(lineas))
        arriba = "\n".join([*lineas[:ini], *lineas[fin:]]).strip()[:TOPE_CONTEXTO // 2]
        sueltas = [x for x in lineas[ini:fin] if x.startswith("- ")]
        cola: list = []
        for x in sueltas:  # las más recientes van arriba
            if len(arriba) + sum(len(y) + 1 for y in cola) + len(x) > TOPE_CONTEXTO:
                break
            cola.append(x)
        texto = "\n".join([arriba, "", f"## {SECCION} (lo último; entero, en el documento)", *cola])
    return ("Los criterios de tu persona sobre qué decides tú y qué decide ella, y cómo se lo planteas (rigen desde ya, "
            f"también lo del registro; de {donde}):\n\n{texto}")
