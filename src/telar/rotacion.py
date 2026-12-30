"""Rotar con relevo: la conversación de un agente residente que pesa demasiado empieza de nuevo sin perder el hilo.

Un residente vive meses. Su conversación crece con cada encargo hasta que retomarla sale caro y lento; cortarla
en frío le hace olvidar en qué iba. Rotar con relevo es lo que haría una persona al cambiar de turno: antes de
irse, deja escrito en qué está; quien llega lo lee primero.

Cuando el agente termina un turno (el gancho `Stop`, con su casilla vacía) y su conversación pasa de
`[agentes] rotar_mb`, telar le pide su **relevo**: que escriba en `<estado>/relevos/<agente>.md` en qué estaba, qué
queda y qué tiene que saber la conversación siguiente, y que termine. Al terminar ese turno, el nodo de la máquina
le teclea `/clear` en su ventana (Claude Code abre otra conversación, que sus ganchos anotan como la del hilo) y,
cuando la nueva ya está anotada, le teclea que lea su relevo. Las fases quedan en `<estado>/rotaciones.json`:

    escribiendo  la persona mandó /relevo (el gancho UserPromptSubmit): su agente escribe el HANDOFF
    relevo       se le pidió el relevo a la conversación `sesion` (un residente: por tope o desde la página)
    limpiar      ya lo escribió: falta el /clear
    retomar      se tecleó el /clear: falta decirle a la nueva que lea su relevo

Una fase que no avanza en `PLAZO` segundos (el agente siguió en otra cosa, la ventana se cerró) se abandona; la de
`escribiendo`, además, si el turno terminó sin `telar hilo relevo` (la persona lo interrumpió, el agente no lo hizo).

Mientras dura, telar está operando la terminal de ese hilo por su cuenta: `operacion` lo dice como lo publica
`telar hilos --json` (`operando`), y la barra del hilo en la página lo muestra en vez de sus botones. Antes de teclear
el /clear o el aviso, el nodo mira la caja de Claude Code: si la persona tiene algo escrito, espera (`espera: caja`), para
no mandar lo suyo y lo de telar en un solo mensaje.

En frío —un encargo que abre al agente sin sesión, `telar tejer`, `retomar`— una conversación demasiado pesada no
se retoma: se empieza otra, y su primer mensaje dice dónde está el último relevo (`con_relevo`).
"""

from __future__ import annotations

import json
import os
import re
import time
from pathlib import Path

FASES = ("escribiendo", "relevo", "limpiar", "retomar")
#: lo más que se espera a que una fase avance (segundos)
PLAZO = 30 * 60
#: lo que se le da al turno de /relevo antes de creer a la pantalla que dice que terminó sin `telar hilo relevo`
GRACIA_ESCRIBIENDO = 20
#: un /relevo tecleado por la persona (el gancho ve la línea como se escribió, no la skill expandida)
_RELEVO = re.compile(r"^/relevo(?:\s|$)")


def _ruta(config) -> Path:
    return Path(config.estado) / "rotaciones.json"


def ruta_relevo(config, clave: str) -> Path:
    """Dónde deja su relevo el agente `clave` (su carpeta): en el estado de esta máquina, no en el repositorio."""
    return Path(config.estado) / "relevos" / f"{clave}.md"


def leer(config) -> dict[str, dict]:
    try:
        d = json.loads(_ruta(config).read_text(encoding="utf-8"))
        return {h: r for h, r in d.items() if isinstance(r, dict) and r.get("fase") in FASES}
    except (OSError, ValueError, AttributeError):
        return {}


def _escribir(config, datos: dict) -> None:
    from telar import cambios
    from telar.direcciones import direccion_de

    antes = leer(config)
    ruta = _ruta(config)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_suffix(".tmp")
    tmp.write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, ruta)
    # la página pinta lo que telar opera en la terminal de un hilo (`operando`): es un cambio de ese hilo
    cambios.anotar_varios(config, "hilos", [(direccion_de("hilo", h), "rotacion") for h in cambios.tocadas(antes, datos)])


def _poner(config, hilo: str, **campos) -> None:
    """Pasa a otra fase (o la empieza): `cuando` es desde cuándo está en ella; `desde`, desde cuándo dura la operación
    entera (se guarda la primera). Una fase nueva ya no espera la caja."""
    d = leer(config)
    ahora = time.time()
    previo = {k: v for k, v in d.get(hilo, {}).items() if k != "espera"}
    d[hilo] = {**previo, **campos, "cuando": ahora, "desde": previo.get("desde") or ahora}
    _escribir(config, d)


def _marcar(config, hilo: str, **campos) -> None:
    """Anota algo de la fase en curso sin cambiarla ni reiniciar su plazo (`espera`)."""
    d = leer(config)
    if hilo in d:
        d[hilo] = {**d[hilo], **campos}
        _escribir(config, d)


def _quitar(config, hilo: str) -> None:
    d = leer(config)
    if d.pop(hilo, None) is not None:
        _escribir(config, d)


def tope(config) -> int:
    """El peso desde el que se rota, en bytes; 0 si no se rota."""
    return int(getattr(config, "agentes_rotar_mb", 0) or 0) * 1024 * 1024


def pesada(config, archivo) -> int:
    """Cuánto pesa la conversación de ese archivo si pasa del tope (en bytes); 0 si no pasa o no se rota."""
    t = tope(config)
    if not t or not archivo:
        return 0
    try:
        peso = Path(archivo).stat().st_size
    except OSError:
        return 0
    return peso if peso > t else 0


def pedido_de_relevo(config, clave: str, peso: int) -> str:
    mb = lambda b: f"{b / (1024 * 1024):.0f} MB"  # noqa: E731
    return (f"[telar] Tu conversación pesa {mb(peso)} (el tope es {mb(tope(config))}): telar la va a rotar al "
            f"terminar este turno, y la siguiente empieza sin lo que llevas en la cabeza. Antes, escribe tu relevo en "
            f"{ruta_relevo(config, clave)} (reemplaza el anterior): en qué estabas, qué queda pendiente y para "
            f"quién, qué decidiste y por qué, y dónde está lo que la próxima conversación tiene que leer. Corto y en "
            f"prosa: lo lee alguien que no estuvo aquí. Lo que ya está en tu bitácora o tu memoria, no lo repitas; "
            f"anótalo ahí si falta. Cuando lo hayas escrito, termina el turno sin hacer nada más.")


def aviso_de_relevo(config, clave: str) -> str:
    return (f"[telar] Esta es una conversación nueva: la anterior pesaba demasiado y telar la rotó. Antes de "
            f"seguir, lee tu relevo, {ruta_relevo(config, clave)}: ahí está en qué ibas. Después, sigue con lo que "
            f"diga, o espera el próximo encargo.")


def con_relevo(config, clave: str, texto: str) -> str:
    """El primer mensaje de una conversación nueva de un agente (rotada en frío): con su último relevo, si hay."""
    relevo = ruta_relevo(config, clave)
    if not relevo.is_file():
        return texto
    return (f"[telar] Conversación nueva: la anterior pesaba demasiado. Tu último relevo está en {relevo}: léelo "
            f"antes de seguir.\n\n{texto}")


def al_terminar(config, hilo: str, sesion: str, transcripcion: str = "", *, archivo_de=None) -> str:
    """Lo que hace el gancho `Stop` de un agente con la casilla vacía. Devuelve el JSON que le pide su relevo (no lo
    deja parar), o "" si no hay nada que hacer (o si ya lo escribió: entonces queda para el /clear del nodo)."""
    from telar import agentes as mod_agentes

    if not hilo:
        return ""
    r = leer(config).get(hilo)
    if r is not None and r["fase"] == "escribiendo":
        # el turno del /relevo terminó sin `telar hilo relevo` (no lo escribió, o no pudo): no hay nada que limpiar
        _quitar(config, hilo)
        r = None
    # una que ya va (también una que pidió la persona, sin tope) sigue aunque no haya tope
    if r is None and not tope(config):
        return ""
    # el relevo que pidió la persona con /relevo (cualquier hilo, con `ruta`): no hace falta que sea de un agente
    agente = mod_agentes.del_hilo(config, hilo) if r is None or not r.get("ruta") else None
    if agente is None and (r is None or not r.get("ruta")):
        return ""
    if r is not None:
        vencida = time.time() - float(r.get("cuando", 0)) > PLAZO
        if r["fase"] == "relevo" and r.get("sesion") == sesion and not vencida:
            # el turno en que escribió su relevo: el nodo hace el resto cuando quede quieto
            _poner(config, hilo, fase="limpiar")
            return ""
        if not vencida:
            return ""  # limpiar o retomar: ya va en camino
        _quitar(config, hilo)
    archivo = transcripcion or (archivo_de(sesion) if archivo_de and sesion else "")
    peso = pesada(config, archivo)
    if not peso:
        return ""
    _poner(config, hilo, fase="relevo", sesion=sesion, agente=agente.clave, peso=peso, origen="tope")
    return json.dumps({"decision": "block", "reason": pedido_de_relevo(config, agente.clave, peso)}, ensure_ascii=False)


def al_prompt(config, hilo: str, sesion: str, prompt: str) -> str:
    """Lo que hace el gancho `UserPromptSubmit` con un prompt: un /relevo de la persona empieza la operación desde ya
    (`escribiendo`), así la barra lo dice mientras su agente escribe el HANDOFF, antes de `telar hilo relevo`. Otro
    prompt con un /relevo a medio escribir (lo interrumpió y siguió con otra cosa) lo abandona. Devuelve lo que pasó, o
    ""."""
    if not hilo:
        return ""
    texto = (prompt or "").strip()
    r = leer(config).get(hilo)
    if _RELEVO.match(texto):
        if r is not None and r["fase"] != "escribiendo" and time.time() - float(r.get("cuando", 0)) <= PLAZO:
            return ""  # ya va una (una rotación del residente): esa manda
        _quitar(config, hilo)
        _poner(config, hilo, fase="escribiendo", sesion=sesion, agente="", origen="persona")
        return "escribiendo"
    if r is not None and r["fase"] == "escribiendo" and not texto.startswith(("[telar]", "↯")):
        _quitar(config, hilo)
        return "abandonado"
    return ""


def avanzar(config, hilo: str, *, quieto: bool, sesion_actual: str, escribir, pantalla=None) -> str:
    """El paso del nodo para un hilo en rotación: teclear `/clear` cuando quedó quieto tras escribir su relevo, y
    después decirle a la conversación nueva que lo lea. `escribir(texto)` teclea en su ventana; `pantalla()` la lee
    (telar.dormir.leer_pantalla, o None si no se puede): con algo escrito por la persona en la caja no se teclea, se
    espera. Devuelve lo que hizo, en una línea para el registro, o ""."""
    from telar import dormir

    r = leer(config).get(hilo)
    if r is None:
        return ""
    if time.time() - float(r.get("cuando", 0)) > PLAZO:
        _quitar(config, hilo)
        return f"«{hilo}»: la rotación quedó en «{r['fase']}» más de {PLAZO // 60} min; la dejo"
    if r["fase"] == "escribiendo":
        # el Stop lo abandona si el turno terminó sin `telar hilo relevo`; si lo interrumpieron, Stop no corre: lo dice
        # la pantalla (la caja, sin «esc to interrupt»)
        p = pantalla() if pantalla is not None and time.time() - float(r.get("cuando", 0)) > GRACIA_ESCRIBIENDO else None
        if p and p.get("caja") and not p.get("trabajando") and not p.get("pregunta"):
            _quitar(config, hilo)
            return f"«{hilo}»: el turno del /relevo terminó sin `telar hilo relevo`; lo dejo"
        return ""
    if not quieto:
        return ""
    if r["fase"] not in ("limpiar", "retomar"):
        return ""
    if r["fase"] == "retomar" and not (sesion_actual and sesion_actual != r.get("sesion")):
        return ""
    p = pantalla() if pantalla is not None else None
    if p and p.get("escrito"):
        # la persona está escribiendo en la caja: lo de telar iría pegado a lo suyo, en un solo mensaje
        if r.get("espera") != "caja":
            _marcar(config, hilo, espera="caja")
            return f"«{hilo}»: hay algo escrito en su caja; espero a que quede vacía"
        return ""
    try:
        if r["fase"] == "limpiar":
            escribir("/clear")
            _poner(config, hilo, fase="retomar")
            return f"«{hilo}»: escribió su relevo; /clear para empezar otra conversación"
        escribir(aviso_de_handoff(r["ruta"], r.get("tema", "")) if r.get("ruta") else aviso_de_relevo(config, r.get("agente") or hilo))
    except dormir.EnUnDialogo as e:
        # no se teclea sobre un diálogo: en la próxima vuelta, si ya no está
        if r.get("espera") != "dialogo":
            _marcar(config, hilo, espera="dialogo")
            return f"«{hilo}»: no le puedo teclear ({e}); espero"
        return ""
    _quitar(config, hilo)
    return f"«{hilo}»: conversación nueva ({sesion_actual[:8]}), con su relevo"


#: el paso de la operación como lo publica `operacion` (la fase de un residente que escribe su relevo y la de un /relevo
#: de la persona son el mismo paso)
PASOS = {"escribiendo": "escribiendo", "relevo": "escribiendo", "limpiar": "limpiar", "retomar": "retomar"}


def _iso(epoca) -> str:
    from datetime import datetime

    try:
        return datetime.fromtimestamp(float(epoca)).isoformat(timespec="seconds")
    except (TypeError, ValueError, OverflowError, OSError):
        return ""


def operacion(registro: dict | None, ahora: float | None = None) -> dict | None:
    """Lo que `telar hilos --json` dice de un hilo cuya terminal telar está operando (`operando`), de lo anotado en
    `rotaciones.json`; None si no hay nada (o lo anotado venció: el nodo lo quita en su vuelta siguiente).

        operacion   «relevo» (lo pidió la persona con /relevo) o «rotacion» (un residente: por tope o desde la página)
        origen      «persona», «tope» o «pagina»
        paso        «escribiendo» (su agente escribe el relevo), «limpiar» (falta el /clear: espera que termine el
                    turno) o «retomar» (falta decirle a la conversación nueva que lo lea)
        espera      «caja» si el paso está listo y espera que la persona vacíe la caja; "" si no
        desde       cuándo empezó la operación (ISO, hora local)
        paso_desde  cuándo empezó este paso
    """
    if not isinstance(registro, dict) or registro.get("fase") not in FASES:
        return None
    ahora = time.time() if ahora is None else ahora
    if ahora - float(registro.get("cuando", 0) or 0) > PLAZO:
        return None
    origen = str(registro.get("origen") or ("persona" if registro.get("ruta") else "tope"))
    return {"operacion": "relevo" if origen == "persona" else "rotacion", "origen": origen,
            "paso": PASOS[registro["fase"]], "espera": "caja" if registro.get("espera") == "caja" else "",
            "desde": _iso(registro.get("desde") or registro.get("cuando")), "paso_desde": _iso(registro.get("cuando"))}


def operaciones(config) -> dict[str, dict]:
    """hilo → `operacion` de cada hilo de esta máquina cuya terminal telar está operando."""
    ahora = time.time()
    return {h: op for h, r in leer(config).items() if (op := operacion(r, ahora)) is not None}


def ruta_handoff(config, hilo: str, relativa: str) -> Path:
    """Dónde deja su relevo un hilo cualquiera: el `HANDOFF.md` de su carpeta si está vinculado a una (vive con el
    proyecto, en su repositorio); si no, en el estado de esta máquina."""
    if relativa and relativa not in (".", ""):
        base = Path(relativa).expanduser() if relativa.startswith(("/", "~")) else Path(config.raiz).expanduser() / relativa
        return base / "HANDOFF.md"
    from telar import casilla

    return Path(config.estado) / "relevos" / f"hilo-{casilla.ficha(config, hilo)}.md"


def pedir_handoff(config, hilo: str, sesion: str, ruta: Path, tema: str = "") -> None:
    """/relevo de un hilo cualquiera: su relevo ya está escrito (en este turno); al terminar el turno el nodo teclea
    `/clear`, y en la conversación nueva, que lo lea (y el tema nuevo, si se dio)."""
    _poner(config, hilo, fase="limpiar", sesion=sesion, agente="", ruta=str(ruta), tema=" ".join(tema.split()),
           origen="persona")


def aviso_de_handoff(ruta: str, tema: str = "") -> str:
    sigue = f"Después: {tema}" if tema else "Después, sigue con lo que diga, o espera a tu persona."
    return (f"[telar] Conversación nueva: la anterior se cerró con /relevo. Antes de seguir, lee {ruta}: ahí está en "
            f"qué ibas, qué queda y qué leer. {sigue}")


def forzar(config, hilo: str, clave: str, sesion: str) -> str:
    """Rotar ya, aunque no pase del tope (lo pide la persona desde la página): el pedido de relevo, como mensaje
    para su casilla, y la fase anotada; al terminar ese turno sigue como cualquier rotación. Devuelve el texto."""
    _poner(config, hilo, fase="relevo", sesion=sesion, agente=clave, peso=0, origen="pagina")
    return (f"[telar] Tu persona pidió rotar tu conversación ahora: la siguiente empieza sin lo que llevas en la "
            f"cabeza. Antes, escribe tu relevo en {ruta_relevo(config, clave)} (reemplaza el anterior): en qué estabas, "
            f"qué queda pendiente y para quién, qué decidiste y por qué. Corto y en prosa. Cuando lo hayas escrito, "
            f"termina el turno sin hacer nada más.")
