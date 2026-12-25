"""«Lo hecho»: un solo registro de lo que hicieron los agentes, para que la persona lo tenga a la vista y pueda pedir que
se deshaga. Lo escribe cualquiera: un hilo, un nocturno, un proceso periódico, o la skill que pasa cada hora.

El registro es el de las pasadas (telar.pasadas): la primera vista con `pasadas = "pulso"`. Una pasada entera entra como
siempre (`telar vista <clave> --agregar`); una cosa suelta, con

    telar hecho "Moví las fotos viejas al disco de respaldo" --sobre archivo:laptop:fotos/2019 \\
        --por "el disco estaba al 95 %" --deshacer "mover de vuelta respaldo/fotos-2019"

que es una pasada con `modo` «suelto» y un solo elemento en `hechos`. Así lo visto por mundo, los días y la página son
los mismos para las dos.

**Dos niveles.** Todo lo que hace un agente queda en la historia del objeto que tocó (sus acciones ya lo escriben): aquí
no se repite. A lo hecho sube solo lo que vale la pena que la persona sepa: lo que cambia algo que ella usa, o lo que
tiene peso aunque se deshaga. Ese criterio lo aplica el agente (`pasadas.CRITERIO`, que es lo que se le dice).

**Deshacer** (`deshacer`): le manda al que lo hizo un mensaje de la persona, con lo que anotó de cómo se deshace. Nada se
deshace solo. Lo que no dice cómo, o no dice quién, no se puede pedir.

**El feedback** (`feedback`): lo que la persona dice de algo hecho («debiste preguntarme», «no hacía falta que lo
supiera», o con sus palabras). Se guarda donde se guarda el de las decisiones; ver `_guardar_feedback`.
"""

from __future__ import annotations

import os
import re

from telar import pasadas
from telar.direcciones import _DIRECCION, Direccion
from telar.servicios import ErrorDeServicio

#: quién puede firmar algo hecho: un hilo, un agente residente, un proceso periódico o la persona
QUIEN = re.compile(r"(persona|hilo:.+|agente:[^\s:]+|periodico:.+)")

#: lo que la persona puede decir de algo hecho sin escribir: su clave y cómo se lee
JUICIOS = {"debiste-preguntar": "debiste preguntarme", "no-hacia-falta": "no hacía falta que lo supiera"}


def _registro(config) -> str:
    if clave := pasadas.registro(config):
        return clave
    raise ErrorDeServicio("no hay dónde anotar lo hecho: falta una vista con pasadas = \"pulso\" en la configuración "
                          "(docs/configuracion.md, [vistas]). Que quede en la historia del objeto que tocaste", 404)


# ── anotar ──────────────────────────────────────────────────────────────────

def direccion(sobre: str) -> str:
    """La dirección de lo que se tocó, como se guarda (lo que un id no puede llevar tal cual, escapado); 422 si no es una."""
    sobre = sobre.strip()
    if _DIRECCION.fullmatch(sobre):
        return sobre
    tipo, dos, id_ = sobre.partition(":")
    escrita = str(Direccion(tipo, id_.strip())) if dos else ""
    if not _DIRECCION.fullmatch(escrita):
        raise ErrorDeServicio(f"--sobre es una dirección (tarea:T84, proyecto:operacion/faro, archivo:laptop:notas.md); "
                              f"llegó «{sobre[:60]}»", 422)
    return escrita


def quien_es(config, de: str = "") -> str:
    """Quién firma: el hilo desde el que se corre, o su agente (telar no le cree a un hilo que diga que es otro). Fuera de
    un hilo, lo que diga `de`; sin decirlo, la persona. Un agente sin hilo firma solo como un proceso periódico: `telar
    hecho` corre sin pedir permiso (`PERMISOS`, telar.agente.claude_code), y firmar como otro hilo haría que «deshazlo» le
    llevara a ese hilo, como un pedido de la persona, lo que escribió este."""
    from telar import notas_hilo

    de = de.strip()
    aqui = notas_hilo.autor_de_aqui(config)
    if aqui != "persona":
        if de and de != aqui:
            raise ErrorDeServicio(f"lo firma quien lo corre, {aqui}: --de es para lo que no corre en un hilo", 422)
        return aqui
    if os.environ.get("CLAUDECODE", "").strip() and not de.startswith("periodico:"):
        raise ErrorDeServicio("¿quién lo hizo? Esta sesión no es de un hilo: --de periodico:<nombre>", 422)
    if not de:
        return "persona"
    if not QUIEN.fullmatch(de):
        raise ErrorDeServicio(f"«{de[:40]}» no es quien lo hizo: hilo:<nombre>, agente:<clave> o periodico:<nombre>", 422)
    return de


def _mundo(ctx, sobre: str, quien: str) -> str:
    """El mundo de algo hecho cuando no se dice: el de lo que tocó o, si no se sabe, el de quien lo hizo. Lo de una tarea
    lo vuelve a mirar el registro al leer, y el de la tarea manda (`pasadas.clasificar`)."""
    from telar import mundos

    if not mundos.declarados(ctx.config):
        return ""
    c = mundos.Clasificador(ctx)
    tipo, _, id_ = quien.partition(":")
    return c.de_direccion(sobre) or (mundos.de_agente(ctx.config, id_) if tipo == "agente"
                                     else c.de_hilo(id_) if tipo == "hilo" else "")


def anotar(ctx, linea: str, *, sobre: str, por: str, deshacer: str = "", fuente: str = "", enlace: str = "",
           mundo: str = "", de: str = "") -> dict:
    """Anotar una cosa hecha, en la máquina donde vive el registro. Lo de `pasadas.agregar`, con `quien` y `hecho` (la
    pasada como quedó pedida). ErrorDeServicio si algo no sirve o esa máquina no responde (y entonces no quedó anotado)."""
    from telar import mundos

    clave = _registro(ctx.config)
    linea, por = " ".join(linea.split()), " ".join(por.split())
    if not linea:
        raise ErrorDeServicio("¿qué hiciste? telar hecho \"qué\" --sobre tarea:T84 --por \"qué lo causó\"", 422)
    if len(linea) > pasadas.MAX_LINEA:
        raise ErrorDeServicio(f"qué hiciste, en una línea de hasta {pasadas.MAX_LINEA} caracteres (llegaron {len(linea)}): "
                              "el detalle va en la historia del objeto", 422)
    if not por:
        raise ErrorDeServicio("¿qué lo causó? --por \"correo de Ana\", --por \"el disco estaba al 95 %\"", 422)
    sobre = direccion(sobre)
    hay = mundos.declarados(ctx.config)
    if mundo and hay and mundo not in hay:
        raise ErrorDeServicio(f"no hay un mundo «{mundo}» ({', '.join(hay)})", 422)
    quien = quien_es(ctx.config, de)
    cosa = {"id": sobre, "linea": linea, "por": por}
    for campo, v in (("fuente", fuente), ("enlace", enlace), ("mundo", mundo or _mundo(ctx, sobre, quien)), ("deshacer", deshacer)):
        if v.strip():
            cosa[campo] = v.strip()
    hecho = {"modo": pasadas.SUELTO, "quien": quien, "hechos": [cosa]}
    r = pasadas.agregar(ctx.config, clave, [hecho])
    if not r.get("ok"):
        raise ErrorDeServicio(f"no quedó anotado: {r.get('error') or 'no respondió'}", 502)
    return {**r, "quien": quien, "hecho": hecho}


# ── pedir que se deshaga, y decir algo de lo hecho ──────────────────────────

def _buscar(ctx, clave: str, id_: str, cosa: str) -> tuple[dict, dict]:
    """La pasada `id_` y uno de sus cambios (`hechos[0]`), leídos donde vive el registro; 404 si no están."""
    dia = pasadas.dia_de(id_)
    if not dia:
        raise ErrorDeServicio(f"«{id_[:40]}» no es el id de una pasada", 422)
    d = pasadas.del_dia(ctx.config, clave, dia, ctx=ctx)
    if not d.get("ok"):
        raise ErrorDeServicio(d.get("error") or "no se pudo leer lo hecho", 502)
    p = next((p for p in d["pasadas"] if p.get("id") == id_), None)
    x = pasadas.cosa_de(p, cosa) if p is not None else None
    if x is None:
        raise ErrorDeServicio(f"no está en lo hecho del {dia} ({id_}, {cosa or 'sin decir cuál'})", 404)
    return p, x


def _nombre_de_hoy(config, hilo: str) -> str:
    """Cómo se llama hoy un hilo que quizás se renombró después de firmar."""
    from telar import estado

    try:
        return estado.abrir(config).nombre_actual(hilo)
    except Exception:  # noqa: BLE001 - sin estado legible, el que firmó
        return hilo


def _que(x: dict) -> str:
    """Un cambio en palabras, con su dirección: lo que se le nombra a quien lo hizo."""
    que = x.get("linea") or " · ".join(v for v in (x.get("para"), x.get("asunto")) if v)
    de = x.get("tarea") or x.get("id") or ""
    return f"«{que}»" + (f" (`{de}`)" if de else "")


def texto_de_deshacer(p: dict, x: dict) -> str:
    """Lo que le llega a quien lo hizo."""
    cuando = str(p["id"])[:16].replace("T", " ")
    return (f"Deshaz esto, que anotaste en lo hecho el {cuando}: {_que(x)}.\n"
            f"Cómo se deshace, según lo que anotaste: {x['deshacer'].strip()}\n"
            "Antes mira cómo está hoy: si algo cambió desde entonces y deshacerlo pisaría otra cosa, dímelo en vez de hacerlo. "
            "Al terminar, déjalo en la historia de lo que tocaste y anótalo con `telar hecho`.")


def deshacer(ctx, clave: str, id_: str, cosa: str) -> dict:
    """Pedirle a quien hizo algo que lo deshaga: un mensaje de la persona, en modo pedido, a su casilla. Lo que dio
    `mensajes.enviar`, con `quien`. 409 si no se puede pedir (no dijo cómo o quién, o la hizo un proceso, que no lee
    mensajes); 404 si ya no existe quien lo hizo."""
    from telar import bus as mod_bus
    from telar.servicios import mensajes

    p, x = _buscar(ctx, clave, id_, cosa)
    if not str(x.get("deshacer") or "").strip():
        raise ErrorDeServicio("no dice cómo se deshace", 409)
    quien = str(p.get("quien") or "")
    tipo, _, nombre = quien.partition(":")
    if tipo not in ("hilo", "agente") or not nombre:
        raise ErrorDeServicio(f"lo hizo {quien or 'una pasada que no dice quién la corrió'}: no hay a quién pedírselo. "
                              f"Se deshace así: {x['deshacer'].strip()}", 409)
    if tipo == "hilo":
        nombre = _nombre_de_hoy(ctx.config, nombre)
    try:
        # por su dirección: es ese hilo y no uno que se le parezca
        r = mensajes.enviar(ctx, nombre if tipo == "agente" else str(Direccion("hilo", nombre)), texto_de_deshacer(p, x),
                            tipo="persona", de=f"{mod_bus.persona(ctx.config)}@{mod_bus.maquina(ctx.config)}", modo="pedido")
    except ErrorDeServicio as e:
        if e.codigo == 404:
            raise ErrorDeServicio(f"{'el agente' if tipo == 'agente' else 'el hilo'} «{nombre}» ya no existe: no hay a quién "
                                  f"pedírselo. Se deshace así: {x['deshacer'].strip()}", 404) from e
        raise
    return {**r.model_dump(mode="json"), "quien": quien}


#: si ya hay dónde guardar el feedback: la página muestra sus botones solo entonces (`feedback` en lo que da el registro)
HAY_FEEDBACK = True


def _guardar_feedback(ctx, *, sobre: str, que: str, quien: str, juicio: str, texto: str) -> dict:
    """Guardar lo que la persona dijo de algo hecho, donde va el feedback de las decisiones: la historia del objeto, si es
    una tarea (`sobre`), y el documento de criterios que leen los agentes (telar.decisiones.criterios). A quien lo hizo le
    llega un aviso, que no lo despierta. Lo que no se pudo, en `nota`; si no quedó en ninguna parte, es un error."""
    from telar.decisiones import acciones, criterios
    from telar.servicios import tipos

    dicho = criterios.frase(juicio or "otro", texto)
    notas, historia, en = [], False, {}
    if sobre.startswith("tarea:"):
        try:
            tipos.aplicar(ctx, sobre.removeprefix("tarea:"), "feedback", {"texto": f"de lo hecho, {que}: {dicho}"})
            historia = True
        except ErrorDeServicio as e:
            notas.append(f"no quedó en la historia de {sobre}: {e}")
    try:
        en = criterios.anotar(ctx, juicio or "otro", texto, sobre=que, agente=quien)
    except (ErrorDeServicio, OSError) as e:
        en = {"nota": f"no quedó en el documento de criterios: {e}"}
    if en.get("nota"):
        notas.append(en["nota"])
    aviso = {"ok": False}
    if quien.partition(":")[0] in ("hilo", "agente"):
        aviso = acciones.avisar(ctx, quien, f"Feedback de tu persona sobre lo que hiciste, {que}: {dicho}. Tenlo en cuenta en la "
                                "próxima.", modo="aviso")
    if not (historia or en.get("archivo") or aviso["ok"]):
        raise ErrorDeServicio("no quedó anotado: " + "; ".join(notas or ["no hay dónde"]), 409)
    return {"feedback": dicho, "criterios": en.get("archivo", ""), "historia": historia, "aviso": aviso["ok"],
            **({"nota": "; ".join(notas)} if notas else {})}


def feedback(ctx, clave: str, id_: str, cosa: str, *, juicio: str = "", texto: str = "") -> dict:
    """Lo que la persona dice de algo hecho: uno de `JUICIOS`, o con sus palabras (`texto`), o los dos."""
    texto = texto.strip()
    if juicio and juicio not in JUICIOS:
        raise ErrorDeServicio(f"«{juicio[:40]}» no es uno de {', '.join(JUICIOS)}", 422)
    if not juicio and not texto:
        raise ErrorDeServicio("¿qué le digo? un juicio o un texto", 422)
    p, x = _buscar(ctx, clave, id_, cosa)
    return _guardar_feedback(ctx, sobre=str(x.get("tarea") or x.get("id") or ""), que=_que(x), quien=str(p.get("quien") or ""),
                             juicio=juicio, texto=texto)
