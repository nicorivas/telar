"""Lo que un repositorio con `rige: true` en su `.telar/tareas.yaml` exige a una tarea que nace en él (docs/perfil.md): que diga
quién la tiene, qué la cierra, y lo que pide esa fila (telar.tipos.validar). Sin eso no se escribe, y es un 422 que enseña:
qué falta o qué no calza, qué vale, y la orden entera para repetirla.

    from telar.servicios import exigir
    exigir.fila(ctx, lugar, t, orden="telar objeto tarea: crear", pedido=params)

Lo pasan todos los caminos por los que una tarea entra a un repositorio: `crear`, `a_archivo`, `mover` desde afuera, y la
tarea que nace de una idea. Rige para quien sea, también la persona. Lo que telar deduciría (que la tiene un agente, porque
su dueño lo es) no basta: lo dice quien la crea; la orden de ejemplo ya lo trae puesto. Salvo el `dueno` de la de una persona, si
el repositorio dice `hereda_dueno: true` y su unidad tiene un responsable (telar.herencia): no se escribe, y basta. Lo escrito a mano no pasa por aquí:
lo dice `telar tareas validar`.
"""

from __future__ import annotations

import json
import shlex
from types import SimpleNamespace

from telar import objetos, tareas_de_carpeta
from telar.servicios import ErrorDeServicio
from telar.tipos import tarea as tipo
from telar.tipos import validar

__all__ = ["fila", "CAMPOS", "TAMBIEN", "rechazo"]

#: los que dicen la fila de una tarea y qué la cierra: los que se le pueden agregar a cualquier camino que crea
CAMPOS = ("quien_la_tiene", "cierra_cuando", "dueno", "impedimento", "espera")
#: los que ningún repositorio exige, y se pueden decir también al mudarla o al sacarla de una idea
TAMBIEN = ("desde", "clase")

#: un contexto más largo no se repite en la orden de ejemplo
_LARGO = 200
_CIERRA = "<qué hecho la da por terminada>"


def fila(ctx, lugar, t: tipo.Tarea, *, orden: str, pedido: dict, que: str = "no se creó") -> None:
    """422 si el repositorio de `lugar` lo exige y la tarea abierta `t` no dice una fila válida. `t`, sin lo que telar
    deduce. `orden` y `pedido`: lo que se corrió, para repetirlo con lo que falta."""
    if t.cerrada_ya or not tareas_de_carpeta.rige(ctx.config, lugar):
        return
    from telar.servicios import tipos

    es = tipos.quien_es(ctx, lugar.raiz)
    # el hueco del ejemplo, copiado sin llenar, no dice nada
    t = t.model_copy(update={k: "" for k in ("cierra_cuando", "dueno", "espera") if validar.hueco(getattr(t, k))})
    dicha, t = t, tipos.con_su_dueno(ctx, lugar, t)  # con el de su unidad, si le basta
    faltan = [k for k in ("quien_la_tiene", "cierra_cuando") if not getattr(t, k)]
    mal = []
    if t.quien_la_tiene:
        if "dueno" in validar.faltan(t):
            faltan.append("dueno")
        mal = [m for _, m in validar.fila(t, quien_es=es)]
        if t.impedimento and validar.hueco(t.impedimento.partition("·")[2]):
            mal.append("el impedimento no dice cuál")
        if t.quien_la_tiene == "agente" and _es_persona(ctx, lugar, es, t.dueno):
            mal.append(f"la tiene un agente, y su dueno es «{t.dueno}», que es una persona")
    if faltan or mal:
        raise rechazo(ctx, lugar, dicha, faltan, mal, orden=orden, pedido=pedido, que=que, hereda=t.dueno if dicha.dueno != t.dueno else "")


def _lista(nombres: list[str]) -> str:
    return " ni ".join([", ".join(nombres[:-1]), nombres[-1]] if len(nombres) > 1 else nombres)


def _es_persona(ctx, lugar, es, dueno: str) -> bool:
    """Si se sabe que ese dueño es una persona. Sin directorio, «equipo» es solo quien no se conoce como agente aquí."""
    from telar.servicios import tipos

    if not dueno:
        return False
    return (quien := es(dueno)) == "persona" or tipos._de_la_persona(ctx, dueno) or (
        quien == "equipo" and tipos._directorio(lugar.raiz) is not None)


def _sin_trabajo_propio(ctx, lugar) -> list[str]:
    """A quiénes no les vale la fila del trabajo propio: las que dice el repositorio o, si no lo dice, la de la instalación."""
    from telar import modulos

    dichas = tareas_de_carpeta.solo_con_impedimento(ctx.config, lugar.raiz)
    return list(dichas) if dichas is not None else [modulos.persona(ctx.config) or "la persona de esta máquina"]


def rechazo(ctx, lugar, t, faltan: list[str], mal: list[str], *, orden: str, pedido: dict, que: str = "no se creó",
            hereda: str = "") -> ErrorDeServicio:
    """El 422. `t`: la tarea, o nada si lo pedido ni siquiera forma una (`pedido` dice lo que traía). `hereda`: el responsable de su
    unidad, si le basta como dueño."""
    from telar import modulos

    t = t or SimpleNamespace(**{k: " ".join(str(pedido.get(k) or "").split()) for k in (*CAMPOS, "estado", "titulo")}, id="")
    titulo = f"tarea:{t.id}" if t.id else f"«{str(t.titulo)[:80]}»" if t.titulo else "La tarea"
    dice = "; ".join([*([f"falta {' y '.join(faltan)}"] if faltan else []), *mal])
    base = {k: v for k, v in pedido.items() if v not in ("", None, []) and k not in (*CAMPOS, "estado")}
    sin_contexto = len(str(base.get("contexto") or "")) > _LARGO
    if sin_contexto:
        base.pop("contexto")
    # `a_archivo` y `mover` no llevan `estado`: lo sacan de quién la tiene
    con_estado = not orden.endswith((" a_archivo", " mover"))
    propuesta = _propuesta(ctx, lugar, t, con_estado=con_estado, hereda=hereda)
    ejemplo = shlex.quote(json.dumps({**base, **propuesta}, ensure_ascii=False))
    sin_propio = _sin_trabajo_propio(ctx, lugar)
    sin_dueno = ("  persona   sin dueno, si su proyecto tiene un responsable: es de esa persona"
                 f"{f' (aquí, {hereda})' if hereda else ''}\n" if tareas_de_carpeta.hereda_dueno(ctx.config, lugar.raiz) else "")
    texto = (
        f"{titulo} {que}: en {lugar.repo}, cada tarea dice quién la tiene y qué la cierra. En esta: {dice}.\n"
        "quien_la_tiene dice quién puede moverla hoy, y cada valor pide algo más:\n"
        "  agente    dueno: el agente que la hace\n"
        "  persona   dueno: quién, e impedimento: «<categoría> · <cuál>», por qué no la puede hacer un agente\n"
        f"            (categorías: {', '.join(tipo.IMPEDIMENTOS)})\n"
        "  persona   dueno: alguien del equipo, sin impedimento, si es trabajo propio suyo"
        f"{f' (no vale para {_lista(sin_propio)})' if sin_propio else ''}\n"
        f"{sin_dueno}"
        "  tercero   espera: a quién de afuera del equipo\n"
        f"  nadie     {'estado: algun-dia' if con_estado else 'nada más, si es para algún día'}; o espera: tarea:<id>, la que tiene "
        "que cerrarse antes\n"
        "cierra_cuando es el hecho que la da por terminada, y que otra persona pueda comprobar: «la factura está pagada y el "
        "comprobante, en la carpeta».\n"
        f"Repítelo con eso, cambiando lo que no sea así{' y con el mismo contexto' if sin_contexto else ''}:\n"
        f"  {orden} --params {ejemplo}\n"
        "Si lo que falta es que una persona elija, créala a nombre de quien la trabaja y plantea la decisión sobre ella: telar "
        "decisiones nueva … --sobre tarea:<id>")
    return ErrorDeServicio(texto, 422, {
        "falta": faltan, "exige": {"repo": lugar.repo, "dice": dice, "persona": modulos.persona(ctx.config),
                                   "solo_con_impedimento": sin_propio, "impedimentos": dict(tipo.IMPEDIMENTOS)}})


def _propuesta(ctx, lugar, t, *, con_estado: bool, hereda: str = "") -> dict:
    """La fila que más se parece a lo que ya dice, con un hueco `<…>` en lo que no se sabe. `con_estado`: si ese camino lleva
    `estado`; los otros lo sacan de `quien_la_tiene`."""
    from telar.servicios import tipos

    es = tipos.quien_es(ctx, lugar.raiz)
    de = es(t.dueno or hereda) if t.dueno or hereda else ""
    try:
        impedimento = tipo.el_impedimento(t.impedimento)
        impedimento = "" if validar.hueco(impedimento.partition("·")[2]) else impedimento
    except tipo.ErrorDePedido:
        impedimento = ""
    quien = t.quien_la_tiene if t.quien_la_tiene in tipo.QUIENES else ""
    if tipo.es_decision(t.espera) and not t.id:
        quien = "agente"  # la decisión se plantea sobre una tarea que ya existe: nace a nombre de quien la trabaja
    if not quien:
        quien = ("persona" if t.impedimento or tipo.es_decision(t.espera) else "nadie" if t.estado == "algun-dia" or t.espera.startswith("tarea:")
                 else "tercero" if t.espera else "persona" if de in ("persona", "equipo") else "agente")
    cierra = {"cierra_cuando": t.cierra_cuando or _CIERRA}
    if quien == "agente":
        por = objetos.quien_contesta()
        yo = por.removeprefix("hilo:") if por.startswith("hilo:") else ""
        dueno = "" if _es_persona(ctx, lugar, es, t.dueno) else t.dueno
        return {"quien_la_tiene": quien, "dueno": dueno or yo or "<el agente que la hace>", **cierra}
    if quien == "persona":
        if tipo.es_decision(t.espera):
            return {"quien_la_tiene": quien, **cierra}
        dueno = t.dueno if de != "agente" else ""
        propio = de == "equipo" and not t.impedimento
        return {"quien_la_tiene": quien, **({} if hereda else {"dueno": dueno or "<nombre y apellido>"}),
                **({} if propio else {"impedimento": impedimento or "<categoría> · <cuál>"}), **cierra}
    if quien == "tercero":
        sirve = t.espera and not t.espera.startswith("tarea:") and not tipo.es_decision(t.espera)
        return {"quien_la_tiene": quien, "espera": t.espera if sirve else "<a quién>", **cierra}
    if t.espera.startswith("tarea:"):
        return {"quien_la_tiene": quien, "espera": t.espera, **cierra}
    return {"quien_la_tiene": quien, **({"estado": "algun-dia"} if con_estado else {}), **cierra}
