"""El entregable de una decisión, corregido donde se decide: lo que la persona ve y edita de su material, y cómo se escribe.

Un material se edita si su tipo de objeto lo dice (`objetos.Tipo.entregable` y `.editar`): un archivo de texto corto, o el
objeto de un módulo que declara `editar` ([objetos.X] en su manifiesto: un borrador de correo). Se ve como **campos**
(para, asunto, cuerpo), con su **versión**. Editarlo:

1. es de la persona: un agente rehace lo suyo y plantea otra decisión (403);
2. va sobre la versión que ella abrió: si cambió, 409, y no se pisa nada;
3. deja la decisión apuntando a lo editado, aunque su dirección haya cambiado (un borrador de correo tiene otra al
   editarlo), con una línea `[editada]` en su historia.

Al contestar, la página manda la versión de cada entregable que tenía a la vista (`vistos`). Se comprueba que siga siendo esa
(409 si no) y queda en el encabezado, `vistas: <dirección>=<versión>`: eso es lo que la persona aprobó, y con eso compara
quien después lo envía o lo publica."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from pydantic import BaseModel, Field, ValidationError

from telar.servicios import ErrorDeServicio

#: un archivo se edita en la ventana si es de texto y corto: uno largo se lee y se edita en su documento
SUFIJOS = (".md", ".markdown", ".txt")
TOPE_ARCHIVO = 40_000
#: cuántas veces se vuelve a leer la decisión si alguien la toca justo mientras se edita su material
INTENTOS = 3


class Campo(BaseModel):
    clave: str
    nombre: str = ""
    valor: str = ""
    #: se escribe en varias líneas (el cuerpo); sin esto, en una
    largo: bool = False


class Entregable(BaseModel):
    direccion: str
    titulo: str = ""
    #: lo que se ve y se edita; vacío, no hay nada que mostrar aquí (se abre por su dirección)
    campos: list[Campo] = Field(default_factory=list)
    #: la versión que se leyó: se edita y se aprueba sobre ella
    version: str = ""
    #: por qué no se edita aquí, dicho para la persona; "" si se edita
    solo_lectura: str = ""
    #: dónde se abre lo de verdad (un enlace), y lo que conviene saber al leerlo («2 adjuntos»)
    url: str = ""
    nota: str = ""


class Editado(BaseModel):
    #: la dirección de ahora: la misma, o la nueva si al editarlo cambió
    direccion: str
    version: str = ""
    nota: str = ""


def sin_retorno(texto: str) -> str:
    """Con los fines de línea de un campo de la página (`\\n`): si no, abrirlo ya parecería un cambio."""
    return texto.replace("\r\n", "\n").replace("\r", "\n")


def de_modulo(direccion: str, titulo: str, version: str, dicho, *, edita: bool) -> Entregable | None:
    """Lo que da el `ver` de un módulo en `entregable` ({campos, solo_lectura?, url?, nota?}). None si no trae; 502 si no
    tiene esa forma. Sin una consulta `editar`, es de solo lectura."""
    if not dicho:
        return None
    try:
        e = Entregable(**{**dicho, "direccion": direccion, "titulo": titulo, "version": version})
    except (TypeError, ValidationError):
        raise ErrorDeServicio(f"{direccion}: su módulo no da el entregable como se espera ({{\"campos\": [{{\"clave\", "
                              "\"nombre\", \"valor\", \"largo\"}]}})", 502) from None
    for c in e.campos:
        c.valor = sin_retorno(c.valor)
    if not e.solo_lectura and not edita:
        e.solo_lectura = "su módulo no dice cómo se edita"
    if not e.solo_lectura and not version:
        e.solo_lectura = "su módulo no da su versión, y sin ella se podría pisar un cambio"
    return e


# ── un archivo de texto ─────────────────────────────────────────────────────────────

def _donde(ctx, ident: str, maquina: str) -> tuple[str, str]:
    """(la máquina si es otra, la ruta) de `archivo:<ruta>`, `archivo:<máquina>:<ruta>` o con `@máquina`."""
    import re

    from telar import bus as mod_bus

    if not maquina and (m := re.match(r"([A-Za-z0-9][\w-]*):(?!//)(.+)", ident)):
        maquina, ident = m.group(1), m.group(2)
    return ("" if not maquina or maquina == mod_bus.maquina(ctx.config) else maquina), ident


def _repositorio(ctx, p: Path) -> Path | None:
    """La raíz de la persona, o el repositorio declarado donde está `p` (ya resuelta); None si está fuera de todos."""
    from . import repos as R

    casas = [Path(ctx.config.raiz).expanduser(), *(r.ruta for r in R.repos(ctx.config))]
    return next((c for c in (Path(x).resolve() for x in casas) if c == p or c in p.parents), None)


def de_archivo(ctx, direccion: str, ident: str, maquina: str = "") -> Entregable | None:
    """Un archivo de texto, si es corto y está en un repositorio de la persona. None si no es de texto."""
    from telar.servicios import archivos

    otra, ruta = _donde(ctx, ident, maquina)
    if not ruta.lower().endswith(SUFIJOS):
        return None
    a = archivos.leer_en(ctx, ruta, otra)
    e = Entregable(direccion=direccion, titulo=ruta.rsplit("/", 1)[-1])
    if a.recortado or len(a.texto.encode("utf-8")) > TOPE_ARCHIVO:
        e.nota = "es largo: se lee y se edita en su documento"
        return e
    e.campos = [Campo(clave="texto", nombre="texto", valor=sin_retorno(a.texto), largo=True)]
    e.version = archivos.version_de(a.texto.encode("utf-8"))
    if "\ufffd" in a.texto:
        e.solo_lectura = "no está escrito en UTF-8: guardarlo desde aquí lo rompería"
    elif otra and not ruta.lower().endswith(archivos.EDITABLES):
        e.solo_lectura = f"está en {otra}: desde aquí solo se editan sus .md"
    elif not otra and _repositorio(ctx, Path(a.ruta)) is None:
        e.solo_lectura = "está fuera de tus repositorios: aquí solo se lee"
    return e


def editar_archivo(ctx, direccion: str, ident: str, maquina: str, campos: dict, version: str) -> Editado:
    """Guarda el texto si el archivo sigue siendo el de `version` (409 si no), con los fines de línea que tenía."""
    from telar.servicios import archivos

    if set(campos) != {"texto"}:
        raise ErrorDeServicio("de un archivo se edita su texto: {\"texto\": \"…\"}", 422)
    e = de_archivo(ctx, direccion, ident, maquina)
    if e is None or not e.campos or e.solo_lectura:
        raise ErrorDeServicio(f"{direccion}: " + ((e.solo_lectura or e.nota) if e else "no es un archivo de texto"), 403)
    otra, ruta = _donde(ctx, ident, maquina)
    texto = sin_retorno(campos["texto"])
    if len(texto.encode("utf-8")) > TOPE_ARCHIVO:
        raise ErrorDeServicio("quedó muy largo para editarlo aquí: hazlo en su documento", 413)
    antes = archivos.leer_en(ctx, ruta, otra)
    if "\r\n" in antes.texto:
        texto = texto.replace("\n", "\r\n")
    r = archivos.escribir_md_en(ctx, ruta, texto, version, otra) if otra else \
        archivos.guardar_texto(ctx, Path(antes.ruta), ruta, texto, version)
    return Editado(direccion=direccion, version=r.version)


def subir_archivo(ctx, x, direccion: str, subir) -> str:
    """El commit de un archivo editado, para que la otra máquina (donde puede estar el agente) lo tenga. Da por qué no
    quedó en git, o "". Se sube como un campo editado donde se ve: el de la raíz, siempre; el de otro repositorio, si declara
    `subir`. Uno de otra máquina queda escrito allá."""
    from telar import campos as mod_campos
    from telar import git, objetos

    d = objetos.leer(direccion)
    otra, ruta = _donde(ctx, d.id, d.maquina)
    if otra:
        return f"quedó escrito en {otra}, sin commit"
    p = Path(ruta).expanduser()
    p = (p if p.is_absolute() else Path(ctx.config.raiz).expanduser() / p).resolve()
    repo = git.repositorio(p)
    if repo is None:
        return "no está en un repositorio de git: quedó escrito en esta máquina"
    if git.ignorado(repo, p):
        return "git lo ignora: quedó escrito en esta máquina, sin commit"
    subir(repo, [p], f"decisiones: {p.name}, editado por la persona en {x.id}", local=not mod_campos._subir_en(ctx.config, p))
    return ""


# ── lo que se vio al contestar ──────────────────────────────────────────────────────

def comprobar(ctx, x, vistos: dict) -> tuple[dict, list]:
    """Que cada entregable siga siendo el que la persona tenía a la vista. Da ({dirección: versión}, notas). 422 si no es
    de su material; 409 si cambió o ya no está. Si no se pudo mirar (sin red), se contesta igual y se dice: la versión que
    vio queda escrita, y quien lo envía compara contra ella."""
    from telar import objetos

    vistos = {str(k): str(v) for k, v in vistos.items() if str(v).strip()}
    suyo = {m["direccion"] for m in x.p.material}
    if ajeno := next((k for k in vistos if k not in suyo), ""):
        raise ErrorDeServicio(f"{ajeno} no es material de {x.direccion}", 422)

    def mirar(par):
        direccion, version = par
        try:
            e = objetos.entregable(ctx, direccion)
        except ErrorDeServicio as err:
            if err.codigo in (404, 409):
                raise ErrorDeServicio(f"{direccion} ya no está como lo viste ({err}): no se contestó. Vuelve a mirarlo", 409) from err
            return f"no pude comprobar que {direccion} siga igual ({err})"
        if e is None or e.version != version:
            raise ErrorDeServicio(f"{direccion} cambió desde que lo viste: no se contestó. Vuelve a mirarlo", 409)
        return ""

    if not vistos:
        return {}, []
    with ThreadPoolExecutor(min(4, len(vistos))) as ex:
        return vistos, [n for n in ex.map(mirar, vistos.items()) if n]


def escritas(vistos: dict) -> str:
    """`vistas`, como va en el encabezado."""
    return ", ".join(f"{k}={v}" for k, v in vistos.items())
