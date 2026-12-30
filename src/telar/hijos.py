"""El hilo de una tarea sin proyecto: se abre uno propio para ella, del agente de los pendientes, en vez de entrar en cola
en el hilo de siempre del agente (donde se mezclaban todas y no se podía seguir ninguna). Una tarea con proyecto va al hilo
de su proyecto (telar.hilo_unidad).

    from telar import hijos
    r = hijos.abrir(ctx, agente, "T454", "Hacer el informe Faro", "/tarea T454")   # {"hilo", "maquina", "nuevo"}

Se llama `«agente» › «ref» «título corto»` («Secretaría › T454 Hacer el informe Faro») y es del agente sin colgar de él,
porque un agente residente no tiene subhilos (telar.jerarquia): queda anotado con él (`abierto_por`: «tarea T454»), y de ahí
salen su ícono y su mundo, como los de un periódico suyo. Nace en la carpeta del agente (sus instrucciones y su memoria), con
sus etiquetas, y en la máquina donde vive el agente: si es otra, se le pide por el bus (`hilo-hijo`). Si ya hay uno vivo para
esa tarea, se usa ese.

Es **efímero** (telar.efimeros: termina y se cierra solo) si lo abre un periódico, un disparador u otro agente. El que abre
la persona (`telar.cambios.es_persona`: la página, `telar mensaje` desde su terminal) no: ella espera lo que conteste, y se
queda abierto. Tampoco sigue siéndolo uno de antes, abierto o archivado, al que ella le escribe.
"""

from __future__ import annotations

import re

VERBO = "hilo-hijo"
#: lo que separa al agente del resto en el nombre del hilo de una tarea
SEPARADOR = " › "


def nombre(agente: str, ref: str, titulo: str) -> str:
    """«Secretaría › T454 Hacer el informe Faro»: el título corto, hasta unas 28 letras y sin cortar una palabra."""
    corto = " ".join(re.sub(rf"^{re.escape(ref)}\s*[:·-]?\s*", "", titulo or "").split())
    if len(corto) > 28:
        corto = corto[:28].rsplit(" ", 1)[0].rstrip(",;:·-") + "…"
    return f"{agente}{SEPARADOR}{ref}" + (f" {corto}" if corto else "")


def de(agente: str, hilo: str) -> bool:
    """¿Es `hilo` el de una tarea de `agente`, por su nombre?"""
    return hilo.startswith(f"{agente}{SEPARADOR}")


def abrir(ctx, agente, ref: str, titulo: str, texto: str) -> dict:
    """Un hilo de `agente` (su objeto, de telar.agentes) para trabajar `ref`, con `texto` como primer mensaje, en
    la máquina donde vive el agente. {"hilo", "maquina" ("" si es esta), "nuevo"}, y `en_casilla` si el que ya estaba
    abierto tiene un diálogo sin contestar: ahí no se teclea, le queda en su casilla."""
    from telar import cambios
    from telar.servicios import ErrorDeServicio
    from telar.servicios.encargos import donde_vive

    hijo = nombre(agente.nombre, ref, titulo)
    alla = donde_vive(ctx, agente.clave)
    persona = cambios.es_persona()  # se sabe aquí, donde se pide: la otra máquina solo ve un pedido del bus
    if not alla:
        return {**abrir_aqui(ctx, agente.clave, hijo, ref, texto, persona=persona), "maquina": ""}
    from telar import bus as mod_bus

    try:
        r = mod_bus.pedir(ctx.config, alla, VERBO, {"agente": agente.clave, "hilo": hijo, "ref": ref, "texto": texto,
                                                    "persona": persona}, espera=60)
    except mod_bus.ErrorDeBus as e:
        raise ErrorDeServicio(f"{agente.nombre} vive en {alla} y el bus no llegó: {e}", 502) from e
    if not r.get("ok"):
        raise ErrorDeServicio(f"en {alla}: {r.get('error') or 'no pude abrir el hilo'}", int(r.get("codigo") or 502))
    return {"hilo": r.get("hilo", hijo), "nuevo": bool(r.get("nuevo")), "maquina": alla,
            **({"en_casilla": True} if r.get("en_casilla") else {})}


def abrir_aqui(ctx, clave: str, hijo: str, ref: str, texto: str, *, persona: bool = False) -> dict:
    """Lo de `abrir`, en esta máquina (la del agente). Si ya hay uno vivo para `ref`, se le escribe a ese. `persona`: lo pide
    ella, y el hilo no es efímero."""
    from telar import agentes as mod_agentes
    from telar import efimeros
    from telar import estado as mod_estado
    from telar.agente import lanzar
    from telar.ordenes import _comun
    from telar.servicios import ErrorDeServicio

    agente = next((a for a in mod_agentes.descubrir(ctx.config) if clave in (a.clave, a.nombre)), None)
    if agente is None:
        raise ErrorDeServicio(f"aquí no hay un agente «{clave}»", 404)
    tel = _comun.tejer(ctx, con_ficha=False)
    if tel.mux is None:
        raise ErrorDeServicio(tel.aviso or "aquí no hay multiplexor", 409)
    if not tel.viva:
        tel.mux.tejer()
        tel = _comun.tejer(ctx, con_ficha=False)
    # el de esa tarea, si ya está abierto (con otro título corto, también): se le escribe ahí
    previo = next((h for h in tel.hilos if tel.vivo(h) and (h.nombre == hijo or h.nombre.startswith(f"{agente.nombre}{SEPARADOR}{ref} ")
                                                             or h.nombre == f"{agente.nombre}{SEPARADOR}{ref}")), None)
    est, por = mod_estado.abrir(ctx.config), f"{mod_estado.POR_TAREA}{ref}"
    if previo is not None:
        from telar import encargos

        tecleado = encargos.escribir_o_dejar(ctx, tel, previo, texto, persona=persona)
        if persona:
            efimeros.le_escribio(est, previo.nombre)
        return {"ok": True, "hilo": previo.nombre, "nuevo": False, **({} if tecleado else {"en_casilla": True})}
    try:
        lanz = lanzar.para_hilo(ctx.config, hijo, agente.carpeta, mensaje=texto)
        if persona:
            efimeros.olvidar(est, hijo)  # lo de cuando lo abrió otro y se cerró solo
        elif lanz is not None:
            # antes de abrir su ventana: su primer prompt (este texto) puede llegar al gancho antes de que esto termine
            efimeros.anotar(est, hijo, por=por, con_encargo=bool(texto.strip()))
        tel.mux.crear_tab(hijo, ruta=lanz.carpeta if lanz else agente.carpeta, comando=lanz.comando if lanz else None, foco=False)
    except Exception as e:  # noqa: BLE001 - lo que falle al abrir se dice a quien pidió
        efimeros.olvidar(est, hijo)
        raise ErrorDeServicio(f"no pude abrir «{hijo}»: {e}", 502) from e
    # el de esa tarea que se había cerrado vuelve: sale del archivo, y si es de cuando colgaba del agente, ya no
    est.desarchivar(hijo)
    if est.padres().get(hijo) == agente.nombre:
        est.colgar(hijo, "")
    est.anotar_abierto_por(hijo, por, agente.clave, de_nuevo=True)
    lanzar.anotar(ctx.config, hijo, lanz, tel.mux, por=por, agente=agente.clave)
    heredadas = est.etiquetas().get(agente.nombre, ())
    if heredadas and not est.etiquetas().get(hijo):
        est.etiquetar(hijo, list(heredadas))
    return {"ok": True, "hilo": hijo, "nuevo": True}
