"""Los borradores de antes, sobre las notas del hilo (telar.servicios.notas_hilo; docs/contratos.md «telar hilo
borradores»): lo que fue la lista de los próximos prompts de la persona, con su forma de entonces, para lo que todavía
la usa — `telar hilo borradores`, `GET|POST|DELETE /hilos/borradores`, `POST /hilos/borradores/mandar` y el verbo
`borradores` del bus, que piden los telar más viejos.

Un borrador es una nota que no se mandó: `cambiado` es su `editado`. Mandado, deja la lista (como siempre: aquí no se ven
las mandadas). Uno nuevo es una nota de la persona.
"""

from __future__ import annotations

from pydantic import BaseModel, Field

from telar.servicios import ErrorDeServicio
from telar.servicios import notas_hilo as notas


class Borrador(BaseModel):
    """Un próximo prompt: `al_terminar` es «escribir» o «enviar» si sale solo cuando el agente termine su turno."""

    id: str
    texto: str
    creado: str = ""
    cambiado: str = ""
    al_terminar: str = ""


class Borradores(BaseModel):
    """`{hilo, maquina, borradores, ocupado}`: los de un hilo, en orden, y si su agente está en lo suyo ahora
    («trabajando», «espera» o "")."""

    hilo: str
    maquina: str = ""
    borradores: list[Borrador] = Field(default_factory=list)
    ocupado: str = ""


Mandado = notas.Mandada


def _borrador(n: notas.Nota) -> Borrador:
    return Borrador(id=n.id, texto=n.texto, creado=n.creado, cambiado=n.editado, al_terminar=n.al_terminar)


def de_hilo(ctx, hilo: str, *, maquina: str = "") -> Borradores:
    """Las notas de un hilo que no se mandaron, como borradores, y si su agente está ocupado."""
    d = notas.de_hilo(ctx, hilo, maquina=maquina)
    return Borradores(hilo=d.hilo, maquina=d.maquina, ocupado=d.ocupado,
                      borradores=[_borrador(n) for n in d.notas if not n.mandada])


def guardar(ctx, hilo: str, texto: str, *, id: str = "", maquina: str = "") -> Borrador:
    """Escribe uno: sin `id`, una nota nueva de la persona al final; con él, la misma con este texto."""
    if id:
        return _borrador(notas.editar(ctx, hilo, id, texto, maquina=maquina))
    return _borrador(notas.crear(ctx, hilo, texto, maquina=maquina))


def borrar(ctx, hilo: str, id: str, *, maquina: str = "") -> Borrador:
    """Lo saca de la lista. 404 si ya no estaba."""
    return _borrador(notas.borrar(ctx, hilo, id, maquina=maquina))


def no_esperar(ctx, hilo: str, id: str, *, maquina: str = "") -> Borrador:
    """Le quita la espera: ya no sale solo al terminar el turno."""
    return _borrador(notas.no_esperar(ctx, hilo, id, maquina=maquina))


def mandar(ctx, hilo: str, id: str, *, enviar: bool = False, esperar: bool = False, maquina: str = "") -> Mandado:
    """Escribirlo en la entrada de su hilo, o dejarlo en espera del fin del turno (telar.servicios.notas_hilo)."""
    return notas.mandar(ctx, hilo, id, enviar=enviar, esperar=esperar, maquina=maquina)


def para_otra(ctx, pedido: dict) -> dict:
    """Lo que responde el nodo al verbo `borradores` de un telar más viejo, según su `accion`: lo pedido, con la forma de
    entonces, o el error con su código."""
    accion, hilo, id = str(pedido.get("accion", "")), str(pedido.get("hilo", "")), str(pedido.get("id", ""))
    try:
        if accion == "ver":
            return {"ok": True, "borradores": de_hilo(ctx, hilo).model_dump(mode="json")}
        if accion == "guardar":
            return {"ok": True, "borrador": guardar(ctx, hilo, str(pedido.get("texto", "")), id=id).model_dump(mode="json")}
        if accion == "borrar":
            return {"ok": True, "borrador": borrar(ctx, hilo, id).model_dump(mode="json")}
        if accion == "no-esperar":
            return {"ok": True, "borrador": no_esperar(ctx, hilo, id).model_dump(mode="json")}
        if accion == "mandar":
            r = mandar(ctx, hilo, id, enviar=bool(pedido.get("enviar")), esperar=bool(pedido.get("esperar")))
            return {"ok": True, "mandado": r.model_dump(mode="json")}
        return {"ok": False, "error": f"«{accion}» no es una acción de los borradores", "codigo": 422}
    except ErrorDeServicio as e:
        return {"ok": False, "error": str(e), "codigo": e.codigo, "datos": e.datos}
