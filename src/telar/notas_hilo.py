"""Las notas de un hilo: lo que conviene recordar de su conversación — una decisión, un dato, un pendiente, una idea.

Son memoria para la persona, al lado de la terminal (la hoja «notas» de la barra de la derecha de la página; en el
teléfono, su ventana). Las escribe ella, o cualquier hilo o agente: `telar nota "…"` desde adentro de un hilo la deja en
el suyo (con `--hilo X`, en otro). No son mensajes: hablarle a otro hilo es `telar mensaje`, y a la persona, la
respuesta. Cada nota dice quién la dejó (`autor`: `persona`, `hilo:<nombre>` o `agente:<clave>`), cuándo se creó y cuándo
se editó; la de un hilo o un agente llega `nueva` hasta que la persona la ve (`ver`), y la página lo marca en su pestaña.

Mandar una como prompt es **una acción** sobre cualquier nota, no lo que la define (antes eran los «borradores»: solo los
próximos prompts). Se escribe en la entrada del agente de su hilo por el mismo camino que la terminal de la página y que
`telar mensaje … --escribir` (`dormir.escribir`: tmux, pegado entre corchetes si tiene varias líneas). Sin ⏎ (`escribir`) queda
puesta para que la persona la revise; con ⏎ (`enviar`), sale. Mandada no se borra: queda con `mandada` (cuándo) y `como`,
la página la pliega en «mandadas», y se guardan las últimas TOPE_MANDADAS de cada hilo (lo que dice ya está en su
conversación).

Si el agente está trabajando (o espera a la persona: un permiso, una pregunta), mandarla ahora la mezclaría con su turno:
se niega con 409 y `ocupado`, y la persona puede dejarla **en espera**: sale sola cuando el agente termine su turno. Eso
lo hace `al_terminar`, que llama el evento de fin de turno (telar.ordenes.agente) y lanza `soltar` aparte, y de
respaldo el nodo cada 30 s (por si un turno terminó sin evento: un Esc sin el mod). Sale una por turno: la primera en
espera, en el orden de la lista.

Se guardan del lado de telar, en el estado de la máquina donde vive el hilo (`notas-hilos.json`, telar.estado; el
`borradores.json` de antes se pasa solo, como notas de la persona), no en el navegador: sobreviven a una recarga, se ven
desde el teléfono y viajan con el hilo en la mudanza (telar.mudanza, `registro_de`).

    autor_de_aqui(config)                              quién escribe desde este proceso: su hilo, su agente o la persona
    crear(est, hilo, texto, autor) / editar(…, id)     una nota nueva al final, o su texto nuevo
    mandar(config, tel, hilo, id, enviar=, esperar=)   escribirla ya, o dejarla en espera
    ocupado(est, hilo)                                 "trabajando" | "espera" | "": si mandarla ahora se mezcla
    soltar(config, tel, hilo)                          la primera en espera, si el agente quedó quieto
    al_terminar(config, hilo)                          lo que hace el evento de fin de turno (no espera nada)
    pendientes(config)                                 los hilos de aquí con alguna en espera
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
import time

from telar import estado as mod_estado
from telar.modelo import Atencion

#: lo más largo que se guarda de una nota (caracteres): es una nota o un prompt, no un documento
TOPE_TEXTO = 100_000
#: cuántas notas puede tener un hilo a la vista (sin las mandadas)
TOPE_POR_HILO = 50
#: cuántas mandadas se guardan de cada hilo: las más viejas se van (lo que decían ya está en su conversación)
TOPE_MANDADAS = 30
#: cómo sale una en espera: dejarla en su entrada, o además apretar ⏎
COMOS = ("escribir", "enviar")
#: lo que espera `soltar` después del fin del turno, antes de escribir: que Claude Code vuelva a dibujar su entrada
PAUSA_SOLTAR = 1.5
#: quién puede escribir una nota: la persona, un hilo o un agente residente
AUTOR = re.compile(r"^(persona|hilo:.+|agente:[^\s:]+)$")


class ErrorDeNota(Exception):
    """No se pudo: `codigo` es el HTTP que le corresponde (404 no está, 409 ocupado o cerrado, 422 mal pedido)."""

    def __init__(self, texto: str, codigo: int = 422, **datos) -> None:
        super().__init__(texto)
        self.codigo = codigo
        self.datos = datos


def ocupado(est, hilo: str) -> str:
    """Si escribirle ahora se mezcla con lo que hace su agente: "trabajando" (está en su turno), "espera" (le pregunta
    algo a la persona: lo que se escriba caería en el diálogo) o "" (quieto)."""
    atencion = est.atenciones().get(hilo, (Atencion.NINGUNA, None))[0]
    if atencion == Atencion.TRABAJANDO:
        return "trabajando"
    if atencion == Atencion.ESPERA:
        return "espera"
    return ""


def revisar_texto(texto: str) -> str:
    if not isinstance(texto, str):
        raise ErrorDeNota("el texto de una nota es texto")
    if len(texto) > TOPE_TEXTO:
        raise ErrorDeNota(f"una nota tiene a lo más {TOPE_TEXTO} caracteres")
    return texto


def revisar_autor(autor: str) -> str:
    """`persona`, `hilo:<nombre>` o `agente:<clave>` (vacío es la persona)."""
    autor = (autor or "").strip() or "persona"
    if not AUTOR.match(autor):
        raise ErrorDeNota(f"«{autor[:40]}» no es un autor: persona, hilo:<nombre> o agente:<clave>")
    return autor


def autor_de_aqui(config) -> str:
    """Quién escribe desde este proceso: el agente residente del hilo (`agente:<clave>`), el hilo (`hilo:<nombre>`, de
    `$TELAR_HILO`, con su nombre de hoy) o, fuera de un hilo, la persona."""
    hilo = os.environ.get("TELAR_HILO", "").strip()
    if not hilo:
        return "persona"
    try:
        hilo = mod_estado.abrir(config).nombre_actual(hilo)
    except Exception:  # noqa: BLE001 - sin estado legible, el nombre que se heredó
        pass
    try:
        from telar import agentes

        a = agentes.del_hilo(config, hilo)
    except Exception:  # noqa: BLE001 - sin poder leer los agentes, el hilo
        a = None
    return f"agente:{a.clave}" if a is not None else f"hilo:{hilo}"


def _vivas(est, hilo: str) -> list[dict]:
    return [n for n in est.notas(hilo) if not n.get("mandada")]


def crear(est, hilo: str, texto: str, autor: str = "persona") -> dict:
    """Una nota nueva, al final. 422 si está vacía o si el hilo ya tiene `TOPE_POR_HILO` a la vista."""
    revisar_texto(texto)
    autor = revisar_autor(autor)
    if not texto.strip():
        raise ErrorDeNota("la nota está vacía")
    if len(_vivas(est, hilo)) >= TOPE_POR_HILO:
        raise ErrorDeNota(f"«{hilo}» ya tiene {TOPE_POR_HILO} notas: borra alguna")
    return est.crear_nota(hilo, texto, autor)


def editar(est, hilo: str, id: str, texto: str, autor: str = "persona") -> dict:
    """Su texto nuevo, en su lugar. 404 si el `id` ya no está (se borró en otra parte)."""
    revisar_texto(texto)
    autor = revisar_autor(autor)
    try:
        return est.editar_nota(hilo, id, texto, autor)
    except KeyError:
        raise ErrorDeNota(f"la nota {id} de «{hilo}» ya no está: se borró", 404) from None


def _hilo_de_aqui(tel, hilo: str):
    h = tel.por_nombre(hilo) if tel is not None else None
    if h is None or (getattr(h, "remoto", "") and h.remoto):
        raise ErrorDeNota(f"«{hilo}» no vive en esta máquina", 404)
    if not tel.vivo(h):
        raise ErrorDeNota(f"«{hilo}» no está abierto: retómalo, y sus notas siguen aquí", 409, cerrado=True)
    return h


def escribir(config, tel, h, texto: str, *, enviar: bool) -> None:
    """Escribirle `texto` en su entrada (dormido, se despierta). Con varias líneas y sin ⏎, pegado entre corchetes: cada
    salto queda como salto, y nada sale hasta que la persona lo mande."""
    from telar import dormir

    if tel is None or tel.mux is None:
        raise ErrorDeNota("no hay multiplexor con el que escribirle", 409)
    varias = "\n" in texto or "\r" in texto
    dormir.escribir(config, tel, h, texto.replace("\r\n", "\n").rstrip("\n") if varias else texto, enviar=enviar,
                    pegar=varias and not enviar)


def mandar(config, tel, hilo: str, id: str, *, enviar: bool = False, esperar: bool = False) -> dict:
    """Mandar una nota como prompt a su hilo: escribirla ya (`como`: «escrito» o «enviado»), o dejarla en espera para
    cuando el agente termine su turno (`esperar`; «en espera», o la escribe al tiro si ya terminó). Mandada, queda con
    `mandada`.

    Ocupado (o con un diálogo en la pantalla) y sin `esperar`: 409 con `ocupado`. Cerrado: 409 con `cerrado`. Si
    escribirla falla, queda como estaba."""
    from telar import dormir
    from telar.mux import ErrorDeMux

    est = tel.estado if tel is not None and tel.estado is not None else mod_estado.abrir(config)
    b = next((n for n in est.notas(hilo) if n["id"] == id), None)
    if b is None:
        raise ErrorDeNota(f"la nota {id} de «{hilo}» ya no está: se borró", 404)
    if not b["texto"].strip():
        raise ErrorDeNota("está vacía: no hay qué mandar")
    h = _hilo_de_aqui(tel, hilo)
    if esperar:
        como = "enviar" if enviar else "escribir"
        est.esperar_nota(hilo, id, como)
        if ocupado(est, hilo):
            return {"hilo": hilo, "id": id, "como": "en espera", "al_terminar": como}
        # ya terminó mientras se decidía: sale ahora, como si hubiera terminado recién
        hecho = soltar(config, tel, hilo, pausa=0)
        return {"hilo": hilo, "id": id, "como": hecho or "en espera", "al_terminar": "" if hecho else como}
    if que := ocupado(est, hilo):
        dice = "está trabajando" if que == "trabajando" else "te está preguntando algo"
        raise ErrorDeNota(f"«{hilo}» {dice}: escribirle ahora se mezcla con su turno", 409, ocupado=que)
    como = "enviado" if enviar else "escrito"
    # se marca antes de escribir: dos que la mandan a la vez no la escriben dos veces
    if est.marcar_mandada(hilo, id, como, antes=b.get("mandada"), tope=TOPE_MANDADAS) is None:
        raise ErrorDeNota(f"la nota {id} de «{hilo}» ya no está, o se acaba de mandar", 409)
    try:
        escribir(config, tel, h, b["texto"], enviar=enviar)
    except dormir.EnUnDialogo as e:
        # su atención no lo decía (`ocupado`), su pantalla sí
        est.desmarcar_mandada(hilo, id, b)
        raise ErrorDeNota(f"«{hilo}» te está preguntando algo: escribirle ahora se mezcla con su turno", 409,
                          ocupado="espera") from e
    except (ErrorDeMux, RuntimeError, OSError) as e:
        est.desmarcar_mandada(hilo, id, b)
        raise ErrorDeNota(f"no pude escribirle a «{hilo}»: {e}", 502) from e
    return {"hilo": hilo, "id": id, "como": como}


def soltar(config, tel, hilo: str, *, pausa: float = PAUSA_SOLTAR) -> str:
    """La primera que espera el fin del turno, escrita en su entrada si el agente quedó quieto: «escrito» o «enviado»; ""
    si no había ninguna o el agente sigue en lo suyo (un turno nuevo: espera al próximo fin). Si escribirla falla, queda
    sin la espera, para que la persona la vea y decida."""
    from telar.mux import ErrorDeMux

    if pausa:
        time.sleep(pausa)
    from telar import dormir

    est = tel.estado if tel is not None and tel.estado is not None else mod_estado.abrir(config)
    b = est.primera_en_espera(hilo)
    if ocupado(est, hilo) or b is None:
        return ""
    if dormir.en_un_dialogo(config, getattr(tel, "mux", None), hilo):
        return ""  # uno que ningún gancho anotó: sigue en espera, y el nodo la intenta de nuevo
    try:
        h = _hilo_de_aqui(tel, hilo)
    except ErrorDeNota:
        return ""  # cerrado o ido: queda en espera, y sale cuando vuelva y termine un turno
    enviar = b.get("al_terminar") == "enviar"
    como = "enviado" if enviar else "escrito"
    if est.marcar_mandada(hilo, b["id"], como, antes=b.get("mandada"), tope=TOPE_MANDADAS) is None:
        return ""  # otro la tomó
    try:
        escribir(config, tel, h, b["texto"], enviar=enviar)
    except (ErrorDeNota, ErrorDeMux, RuntimeError, OSError):
        est.desmarcar_mandada(hilo, b["id"], b)
        return ""
    return como


def pendientes(config) -> list[str]:
    """Los hilos de aquí con alguna nota en espera."""
    try:
        todas = mod_estado.abrir(config).todas_las_notas()
    except Exception:  # noqa: BLE001 - sin poder leerlo, ninguno
        return []
    return sorted(h for h, lista in todas.items() if any(b.get("al_terminar") for b in lista))


def al_terminar(config, hilo: str) -> bool:
    """El agente de `hilo` terminó su turno: si tiene una nota en espera, `telar nota --soltar` corre aparte (no frena al
    gancho, y espera a que Claude Code vuelva a su entrada antes de escribir). True si lo lanzó."""
    if not hilo or hilo not in pendientes(config):
        return False
    try:
        subprocess.Popen([sys.executable, "-m", "telar", "nota", "--soltar", "--hilo", hilo],
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)
    except OSError:
        return False  # el nodo la suelta en su próxima vuelta
    return True
