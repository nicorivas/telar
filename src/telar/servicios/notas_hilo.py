"""Las notas de un hilo (telar.notas_hilo; docs/contratos.md «telar notas»): verlas, escribirlas, borrarlas, darlas por
vistas y mandarlas como prompt a su hilo.

Viven en la máquina del hilo: de otra, se le piden a su nodo por el bus (el verbo `hilo-notas`, con la `accion`). Un
telar de allá más viejo no lo conoce: entonces se le pide lo mismo con el de antes (`borradores`) y lo que contesta se
lee como notas de la persona. Lo usan `telar nota` y `telar notas`, `GET|POST|PATCH|DELETE /hilos/notas`,
`POST /hilos/notas/mandar`, `POST /hilos/notas/vistas` y la hoja de las notas de la barra de la derecha de la página
(web/notas-hilo.ts). Lo de antes (`telar hilo borradores`, `/hilos/borradores`) es una cáscara sobre esto
(telar.servicios.borradores).
"""

from __future__ import annotations

from pydantic import BaseModel, Field

from telar.servicios import ErrorDeServicio

#: cuánto se espera a la otra máquina
ESPERA = 30
#: el verbo del bus, y el de antes
VERBO = "hilo-notas"
VERBO_VIEJO = "borradores"


class Nota(BaseModel):
    """Una nota. `autor`: `persona`, `hilo:<nombre>` o `agente:<clave>`. `nueva`: de un hilo o un agente, y la persona
    no la vio. `al_terminar`: «escribir» o «enviar» si sale como prompt cuando el agente termine su turno. `mandada`:
    cuándo se mandó como prompt la última vez (y `como`: «escrito» o «enviado»); "" si nunca."""

    id: str
    texto: str
    autor: str = "persona"
    creado: str = ""
    editado: str = ""
    nueva: bool = False
    al_terminar: str = ""
    mandada: str = ""
    como: str = ""


class Notas(BaseModel):
    """`{hilo, maquina, notas, ocupado}`: las de un hilo, en el orden en que se crearon (las mandadas también, con su
    `mandada`), y si su agente está en lo suyo ahora («trabajando», «espera» o "")."""

    hilo: str
    maquina: str = ""
    notas: list[Nota] = Field(default_factory=list)
    ocupado: str = ""


class Mandada(BaseModel):
    """Lo que pasó al mandarla: `como` es «escrito», «enviado» o «en espera» (con `al_terminar`)."""

    hilo: str
    id: str
    como: str
    al_terminar: str = ""
    maquina: str = ""


class Vistas(BaseModel):
    """Cuántas dejaron de ser nuevas al verlas."""

    hilo: str
    vistas: int = 0
    maquina: str = ""


def _de_otra(ctx, maquina: str) -> bool:
    from telar import bus as mod_bus

    return bool(maquina) and mod_bus.hay_bus(ctx.config) and maquina != mod_bus.maquina(ctx.config)


def _error_del_bus(r: dict, maquina: str) -> ErrorDeServicio:
    return ErrorDeServicio(r.get("error") or f"{maquina} no respondió", int(r.get("codigo") or 502),
                           datos=r.get("datos") if isinstance(r.get("datos"), dict) else None)


def _pedir(ctx, maquina: str, pedido: dict) -> dict:
    from telar import bus as mod_bus

    r = mod_bus.pedir(ctx.config, maquina, VERBO, pedido, espera=ESPERA)
    if not r.get("ok") and r.get("sin_servicio"):
        return _pedir_a_uno_viejo(ctx, maquina, pedido)
    if not r.get("ok"):
        raise _error_del_bus(r, maquina)
    return r


def _de_borrador(b: dict) -> dict:
    return {"id": b.get("id", ""), "texto": b.get("texto", ""), "autor": "persona", "creado": b.get("creado", ""),
            "editado": b.get("cambiado") or b.get("creado", ""), "al_terminar": b.get("al_terminar", "")}


def _pedir_a_uno_viejo(ctx, maquina: str, pedido: dict) -> dict:
    """Lo mismo, a un telar de antes de las notas (el verbo `borradores`): lo que tiene son las notas de la persona."""
    from telar import bus as mod_bus

    accion = pedido.get("accion")
    if accion == "vistas":
        return {"ok": True, "vistas": {"hilo": pedido.get("hilo", ""), "vistas": 0}}
    viejo = {**pedido, "accion": {"crear": "guardar", "editar": "guardar"}.get(accion, accion)}
    if accion == "crear":
        viejo["id"] = ""
    r = mod_bus.pedir(ctx.config, maquina, VERBO_VIEJO, viejo, espera=ESPERA)
    if not r.get("ok"):
        raise _error_del_bus(r, maquina)
    if "borradores" in r:
        b = r["borradores"]
        return {"ok": True, "notas": {"hilo": b.get("hilo", ""), "ocupado": b.get("ocupado", ""),
                                      "notas": [_de_borrador(x) for x in b.get("borradores") or []]}}
    if "borrador" in r:
        return {"ok": True, "nota": _de_borrador(r["borrador"])}
    return r


def _estado(ctx):
    from telar import estado as mod_estado

    return mod_estado.abrir(ctx.config)


def _nombre(est, hilo: str) -> str:
    hilo = (hilo or "").strip()
    if not hilo:
        raise ErrorDeServicio("¿de qué hilo? --hilo, o el nombre", 422)
    return est.nombre_actual(hilo)


def _error(e) -> ErrorDeServicio:
    return ErrorDeServicio(str(e), e.codigo, datos=e.datos)


#: los campos de una nota y su tipo: lo que el estado tenga de más o de otra forma, no sale
_CAMPOS = {"id": str, "texto": str, "autor": str, "creado": str, "editado": str, "nueva": bool, "al_terminar": str,
           "mandada": str, "como": str}


def _nota(n: dict) -> Nota:
    return Nota(**{k: n[k] for k, tipo in _CAMPOS.items() if isinstance(n.get(k), tipo)})


def de_hilo(ctx, hilo: str, *, maquina: str = "") -> Notas:
    """Las notas de un hilo, y si su agente está ocupado."""
    from telar import notas_hilo as mod

    if _de_otra(ctx, maquina):
        return Notas(**{**_pedir(ctx, maquina, {"accion": "ver", "hilo": hilo})["notas"], "maquina": maquina})
    est = _estado(ctx)
    nombre = _nombre(est, hilo)
    return Notas(hilo=nombre, notas=[_nota(n) for n in est.notas(nombre)], ocupado=mod.ocupado(est, nombre))


def crear(ctx, hilo: str, texto: str, *, autor: str = "persona", maquina: str = "") -> Nota:
    """Una nota nueva, al final."""
    from telar import notas_hilo as mod

    if _de_otra(ctx, maquina):
        return Nota(**_pedir(ctx, maquina, {"accion": "crear", "hilo": hilo, "texto": texto, "autor": autor})["nota"])
    est = _estado(ctx)
    try:
        return _nota(mod.crear(est, _nombre(est, hilo), texto, autor))
    except mod.ErrorDeNota as e:
        raise _error(e) from e


def editar(ctx, hilo: str, id: str, texto: str, *, autor: str = "persona", maquina: str = "") -> Nota:
    """Su texto nuevo, en su lugar."""
    from telar import notas_hilo as mod

    if _de_otra(ctx, maquina):
        r = _pedir(ctx, maquina, {"accion": "editar", "hilo": hilo, "id": id, "texto": texto, "autor": autor})
        return Nota(**r["nota"])
    est = _estado(ctx)
    try:
        return _nota(mod.editar(est, _nombre(est, hilo), id, texto, autor))
    except mod.ErrorDeNota as e:
        raise _error(e) from e


def borrar(ctx, hilo: str, id: str, *, maquina: str = "") -> Nota:
    """La borra. 404 si ya no estaba."""
    if _de_otra(ctx, maquina):
        return Nota(**_pedir(ctx, maquina, {"accion": "borrar", "hilo": hilo, "id": id})["nota"])
    est = _estado(ctx)
    nombre = _nombre(est, hilo)
    n = est.quitar_nota(nombre, id)
    if n is None:
        raise ErrorDeServicio(f"la nota {id} de «{nombre}» ya no está: se borró", 404)
    return _nota(n)


def no_esperar(ctx, hilo: str, id: str, *, maquina: str = "") -> Nota:
    """Le quita la espera: ya no sale sola al terminar el turno."""
    if _de_otra(ctx, maquina):
        return Nota(**_pedir(ctx, maquina, {"accion": "no-esperar", "hilo": hilo, "id": id})["nota"])
    est = _estado(ctx)
    nombre = _nombre(est, hilo)
    try:
        return _nota(est.esperar_nota(nombre, id, ""))
    except KeyError:
        raise ErrorDeServicio(f"la nota {id} de «{nombre}» ya no está: se borró", 404) from None


def ver(ctx, hilo: str, *, maquina: str = "") -> Vistas:
    """La persona vio las notas del hilo: las de un hilo o un agente dejan de ser nuevas."""
    if _de_otra(ctx, maquina):
        return Vistas(**{**_pedir(ctx, maquina, {"accion": "vistas", "hilo": hilo})["vistas"], "maquina": maquina})
    est = _estado(ctx)
    nombre = _nombre(est, hilo)
    return Vistas(hilo=nombre, vistas=est.ver_notas(nombre))


def mandar(ctx, hilo: str, id: str, *, enviar: bool = False, esperar: bool = False, maquina: str = "") -> Mandada:
    """Escribirla como prompt en la entrada de su hilo (con `enviar`, y ⏎), o dejarla en espera del fin del turno
    (`esperar`). Ocupado y sin `esperar`: 409 con `ocupado`."""
    from telar import notas_hilo as mod
    from telar.ordenes import _comun

    if _de_otra(ctx, maquina):
        r = _pedir(ctx, maquina, {"accion": "mandar", "hilo": hilo, "id": id, "enviar": enviar, "esperar": esperar})
        return Mandada(**{**r["mandado"], "maquina": maquina})
    tel = _comun.tejer(ctx, con_ficha=False)
    try:
        return Mandada(**mod.mandar(ctx.config, tel, _nombre(tel.estado, hilo), id, enviar=enviar, esperar=esperar))
    except mod.ErrorDeNota as e:
        raise _error(e) from e


def para_otra(ctx, pedido: dict) -> dict:
    """Lo que responde el nodo al verbo `hilo-notas`, según su `accion`: lo pedido, o el error con su código."""
    accion, hilo, id = str(pedido.get("accion", "")), str(pedido.get("hilo", "")), str(pedido.get("id", ""))
    texto, autor = str(pedido.get("texto", "")), str(pedido.get("autor", "") or "persona")
    try:
        if accion == "ver":
            return {"ok": True, "notas": de_hilo(ctx, hilo).model_dump(mode="json")}
        if accion == "crear":
            return {"ok": True, "nota": crear(ctx, hilo, texto, autor=autor).model_dump(mode="json")}
        if accion == "editar":
            return {"ok": True, "nota": editar(ctx, hilo, id, texto, autor=autor).model_dump(mode="json")}
        if accion == "borrar":
            return {"ok": True, "nota": borrar(ctx, hilo, id).model_dump(mode="json")}
        if accion == "no-esperar":
            return {"ok": True, "nota": no_esperar(ctx, hilo, id).model_dump(mode="json")}
        if accion == "vistas":
            return {"ok": True, "vistas": ver(ctx, hilo).model_dump(mode="json")}
        if accion == "mandar":
            r = mandar(ctx, hilo, id, enviar=bool(pedido.get("enviar")), esperar=bool(pedido.get("esperar")))
            return {"ok": True, "mandado": r.model_dump(mode="json")}
        return {"ok": False, "error": f"«{accion}» no es una acción de las notas", "codigo": 422}
    except ErrorDeServicio as e:
        return {"ok": False, "error": str(e), "codigo": e.codigo, "datos": e.datos}
