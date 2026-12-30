"""Las pasadas de un resultado: lo que deja cada vez una skill que corre varias veces al día, una lista por día,
y hasta cuál vio la persona (`pasadas` en su `[vistas.<clave>]`).

    [vistas.pulso]
    carpeta = "~/.local/state/telar/pulso"
    en = "servidor"          # la máquina donde vive: ahí se agrega, se lee y se marca lo visto
    pasadas = "pulso"        # el esquema de cada pasada: «pulso» (ver `validar`), «ciclo» o «libre» (solo su id)

Cada día es un `<prefijo>AAAA-MM-DD.json` en la carpeta, con `{"pasadas": [...]}` en el orden en que llegaron; se
lee como cualquier resultado (`telar vista pulso [dia|ultimo]`, telar.resultados). El día de una pasada es el
de su `id` («2026-11-18T13:00», la hora local en que empezó), no el de cuando se agregó: la de las 23:30 que termina
pasada la medianoche es del día en que empezó.

- **Agregar** (`telar vista pulso --agregar`, una pasada por la entrada estándar): se valida contra su esquema
  (lo que el esquema nombra, estricto; lo demás se guarda tal cual) y se agrega al final de su día, de forma
  atómica: bajo un candado de la carpeta, el día se reescribe entero en un temporal que reemplaza al de antes. Un
  id que ya está es un error; nunca se reescribe una pasada que ya está.
- **Importar** (`--agregar --desde archivo.jsonl`, una pasada por línea): todas se validan antes de escribir nada
  (una mala, y no entra ninguna); las que ya están, por id, se saltan. Se puede correr las veces que haga falta.
- **Lo hecho por otros agentes**: el mismo registro lleva lo que hizo cualquiera, no solo la skill que corre a cada hora.
  Una cosa suelta (`telar hecho`, telar.hecho) es una pasada con `modo` «suelto»: quién la hizo (`quien`) y sus `hechos`,
  cada uno con las claves de un cambio (`id`, `linea`, `por`, `fuente`, `enlace`, `mundo`) y cómo se deshace
  (`deshacer`). Su `id` lo pone telar al llegar. Una pasada entera puede traer también `quien` y `hechos`.
- **Las decisiones que planteó** (`decisiones`, telar.pasadas_decisiones): la pasada guarda solo sus direcciones, y al
  leerla telar trae cómo está cada una ahora (abierta, contestada, retirada, vencida). Al agregarla desde un hilo, telar
  le suma las que ese hilo o su agente planteó mientras corría. **El barrido** (`barrido`): cuántas tareas vencidas
  revisó, cuántas cerró y cuántas siguen vivas.
- **La cobertura** (`cobertura`): cuántas de sus tareas había revisado hoy cada agente cuando la pasada llegó. La pone telar al
  agregarla (`telar.barrido.cobertura`), en las enteras del esquema «pulso»: la que traiga el agente se reemplaza, porque el número
  sale de las tareas. Si no se pudo calcular, la pasada entra sin ella y queda en el registro. Una importada queda como viene.
- **El reporte de un ciclo** (`pasadas = "ciclo"`): lo que entrega el proceso que corre de noche sobre un repositorio. Es
  una pasada de pulso con un campo más, `validacion_tareas` (lo de `telar tareas validar --json`): los `hallazgos` y las
  `casillas` sueltas. Ahí lo que falta corregir y lo que falló (una fuente con `error`) son la noticia: cuentan como lo
  que cambió, cada cosa en su mundo (el de su tarea o el de su archivo). Nunca es el registro de «lo hecho».
- **El mundo de cada cosa** (`[mundos]`, telar.mundos): cada tarea, lo que te espera, cada borrador y cada fuente de
  una pasada de pulso puede decir su `mundo`. Al leerlas, telar lo resuelve (`clasificar`): una tarea con dirección
  (`tarea:T580`; en un borrador, su `tarea`) es del mundo de la tarea misma (`mundos.de_tarea`), y ese manda; si no
  tiene dirección o la tarea no se clasifica, vale el que dijo el agente, si es uno declarado; si no, ninguno ("": sin
  clasificar, se ve en todos). Las vencidas sin propuesta, cada una por su tarea. Así se leen también las pasadas de
  antes, que no lo decían. Un mundo que no existe no rechaza la pasada: se avisa al agregarla y queda sin clasificar.
- **Lo visto**: hasta qué pasada vio la persona (su id y su día), en `visto.json` de la misma carpeta, en la máquina
  donde vive: así vale igual desde el laptop y desde el teléfono. Solo avanza: marcar una pasada más vieja que la
  vista no cambia nada (otra página, con lo de hace un rato, no la hace retroceder). Se marca por mundo: con un mundo
  puesto, quedan vistas lo de ese mundo y lo sin clasificar (`mundos` en el archivo); con ambos (sin mundo), todo
  (`id`, que vale para todos).
- **El orden en que llegaron**: «hasta esa» es por la hora en que cada una llegó al registro (`llegadas`, al lado de
  `pasadas` en su día), no por su id. La pasada de las 13:00 que termina 13:12 llega después de una cosa suelta de las
  13:05: haber visto la suelta no la da por vista. Una sin su llegada (las de antes, las importadas) vale por su id.
- **Las de un día** (`del_dia`): todas las de ese día, vistas o no, clasificadas y con `sin_ver_en` como lo sin ver,
  y los días que hay: para volver a ver lo que ya se vio. Solo lee.
- **Sin ver**: las pasadas que tienen algo sin ver en algún mundo, de la más nueva a la más vieja (sin nada visto en un
  mundo, las del último día que hay), cada una con lo que no se ha visto (`sin_ver_en`). Lo que se ve de una pasada es
  lo que cambió (las decisiones que planteó, las tareas nuevas, avanzadas y cerradas, los borradores y lo hecho, cada
  cosa menos las decisiones con su causa: `por`); una que no cambió nada es sin clasificar y no cuenta. La página muestra las del mundo puesto (y las de lo sin clasificar); `para_mundo`
  arma lo que se ve de una con un mundo puesto.

Con `en` y bus, todo esto se le pide a esa máquina (pedidos `resultado-agregar`, `resultado-visto`,
`resultado-sin-ver` y `resultado-pasadas` a su nodo). A diferencia de leer un día (telar.resultados), aquí no hay
copia de respaldo: si esa máquina no responde, se dice y no se escribe nada aquí (dos listas de lo visto se
separarían).
"""

from __future__ import annotations

import json
import logging
import os
import re
from datetime import date, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace

from telar import cambios
from telar.direcciones import _DIRECCION

log = logging.getLogger("telar.pasadas")

#: los esquemas que una vista puede declarar en `pasadas`
ESQUEMAS = ("pulso", "ciclo", "libre")
#: los que se leen como una pasada de pulso: con sus fuentes, sus cambios, sus decisiones y el mundo de cada cosa
CON_PARTES = ("pulso", "ciclo")
#: el id de una pasada: la hora local en que empezó (con segundos si hacen falta para que sea única en el día; con
#: milésimas, el que telar le pone a una cosa suelta, que así no choca con el de ninguna pasada)
ID = re.compile(r"(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d{3})?)?")
DIA = re.compile(r"\d{4}-\d{2}-\d{2}")
#: lo que pesa una pasada como mucho, en JSON (una pasada es un reporte, no un archivo)
MAX_PASADA = 256 * 1024
#: cuántas pasadas sin ver se entregan enteras (`total` dice cuántas hay)
TOPE_SIN_VER = 40
#: cuántos días hacia atrás se miran para lo sin ver
DIAS_SIN_VER = 14
#: el archivo de lo visto y el candado, en la carpeta del resultado (no son días: telar.resultados no los lista)
VISTO = "visto.json"
CANDADO = ".pasadas.lock"

#: los valores que el esquema «pulso» acepta en cada campo con valores fijos
MODOS = ("dia", "noche")
#: el `modo` de lo que un agente anotó suelto (`telar hecho`): solo `quien` y sus `hechos`
SUELTO = "suelto"
#: lo que mide como mucho la línea de una cosa suelta: es para leerla de un vistazo
MAX_LINEA = 240
#: una pasada que llega más de esto después de empezar es una vieja que alguien repone: vale por su id, no por su llegada
TARDANZA = timedelta(hours=24)
PIDE = ("decidir", "aprobar", "cerrar", "hacer")
COMO = ("hecha", "caduca", "descartada")
#: las decisiones que planteó: en disco, sus direcciones; al leerlas, cada una como está ahora (telar.pasadas_decisiones)
DECISIONES = "decisiones"
#: los números de un barrido de tareas vencidas
BARRIDO = ("revisadas", "cerradas", "vivas")
#: cuántas de sus tareas llevaba revisadas cada agente al llegar la pasada: la pone telar (`_con_cobertura`)
COBERTURA = "cobertura"
#: cuánto se espera por ella si las tareas viven en otra máquina, y cuánto espera quien agrega desde otra: más que eso
ESPERA_COBERTURA, ESPERA_AGREGAR = 20, 60
#: lo que revisó la validación de las tareas en un ciclo (`validacion_tareas`), y cómo se llama la fuente que la cuenta
VALIDACION = "validacion_tareas"
FUENTE_VALIDACION = "validacion-tareas"
HALLAZGOS, CASILLAS = f"{VALIDACION}.hallazgos", f"{VALIDACION}.casillas"
#: los grupos de una pasada de pulso cuyas cosas llevan mundo, y el campo con la dirección de su tarea ("" si no tienen)
CON_MUNDO = (("fuentes", ""), ("tareas.nuevas", "id"), ("tareas.avanzadas", "id"), ("tareas.cerradas", "id"),
             ("te_esperan", "id"), ("borradores", "tarea"), ("hechos", "id"), (DECISIONES, "tarea"),
             (HALLAZGOS, "id"), (CASILLAS, ""))
#: los grupos que son lo que cambió en una pasada: lo que muestra la página (cada cosa con su causa, `por`; una decisión
#: dice la suya al abrirla). Lo demás
#: (las fuentes, lo que te espera, las vencidas sin propuesta) se guarda y no es un cambio
CAMBIOS = ("tareas.nuevas", "tareas.avanzadas", "tareas.cerradas", "borradores", "hechos", DECISIONES, HALLAZGOS, CASILLAS)
#: los cambios que nadie hizo en la pasada: no se deshacen ni se comentan ahí (una decisión se contesta o se retira ella)
SIN_COSA = (DECISIONES, HALLAZGOS, CASILLAS)


#: qué de lo hecho se anota aquí y qué no, como se les dice a los agentes (el contexto de cada sesión y la skill hilos)
CRITERIO = ("lo que cambia algo que ella usa (sus tareas, su calendario, el estado de un proyecto, un documento suyo) o lo "
            "que tiene peso aunque se deshaga (borrar 20 GB, mover una carpeta)")


class ErrorDePasada(Exception):
    """Una pasada que no cumple su esquema, o un día que no se pudo leer o escribir."""


def registro(config) -> str:
    """La clave del registro de lo hecho: la primera vista con `pasadas = "pulso"`; "" si no hay ninguna."""
    return next((r.clave for r in getattr(config, "resultados", ()) or () if r.pasadas == "pulso"), "")


# ── validar ───────────────────────────────────────────────────────────────────

class _Revision:
    """Junta lo que falla de una pasada, cada cosa con dónde está («tareas.nuevas[2].linea»)."""

    def __init__(self) -> None:
        self.errores: list[str] = []

    def mal(self, donde: str, que: str) -> None:
        self.errores.append(f"{donde}: {que}")

    def objeto(self, v: object, donde: str) -> dict | None:
        if not isinstance(v, dict):
            self.mal(donde, f"se esperaba un objeto, llegó {_tipo(v)}")
            return None
        return v

    def lista(self, d: dict, campo: str, donde: str) -> list:
        if campo not in d:
            self.mal(f"{donde}{campo}", "falta (una lista, aunque esté vacía)")
            return []
        if not isinstance(d[campo], list):
            self.mal(f"{donde}{campo}", f"se esperaba una lista, llegó {_tipo(d[campo])}")
            return []
        return d[campo]

    def texto(self, d: dict, campo: str, donde: str, *, vacio: bool = True, opcional: bool = False) -> str:
        if campo not in d:
            if not opcional:
                self.mal(f"{donde}{campo}", "falta")
            return ""
        v = d[campo]
        if not isinstance(v, str):
            self.mal(f"{donde}{campo}", f"se esperaba un texto, llegó {_tipo(v)}")
            return ""
        if not vacio and not v.strip():
            self.mal(f"{donde}{campo}", "está vacío")
        return v

    def uno_de(self, d: dict, campo: str, donde: str, valores: tuple[str, ...]) -> None:
        v = self.texto(d, campo, donde)
        if isinstance(d.get(campo), str) and v not in valores:
            self.mal(f"{donde}{campo}", f"{' | '.join(valores)}; llegó {v!r}")

    def entero(self, d: dict, campo: str, donde: str, minimo: int, maximo: int | None = None) -> None:
        if campo not in d:
            self.mal(f"{donde}{campo}", "falta")
            return
        v = d[campo]
        # True es un int en Python: aquí no vale como número
        if not isinstance(v, int) or isinstance(v, bool):
            self.mal(f"{donde}{campo}", f"se esperaba un número entero, llegó {_tipo(v)}")
        elif v < minimo or (maximo is not None and v > maximo):
            self.mal(f"{donde}{campo}", f"de {minimo} a {maximo}; llegó {v}" if maximo is not None else f"desde {minimo}; llegó {v}")

    def booleano(self, d: dict, campo: str, donde: str) -> None:
        if campo in d and not isinstance(d[campo], bool):
            self.mal(f"{donde}{campo}", f"true o false; llegó {_tipo(d[campo])}")


def _tipo(v: object) -> str:
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    return {dict: "un objeto", list: "una lista", str: "un texto", int: "un número", float: "un número"}.get(type(v), type(v).__name__)


def _hora(v: str) -> bool:
    """Si es una fecha con hora que se lee (ISO: «2026-11-18T13:12», con segundos o zona si se quiere)."""
    try:
        datetime.fromisoformat(v)
    except ValueError:
        return False
    return "T" in v or " " in v


def dia_de(id_: str) -> str:
    """El día de una pasada, de su id; "" si el id no es uno."""
    m = ID.fullmatch(id_ or "")
    if not m:
        return ""
    try:
        datetime.fromisoformat(id_)
    except ValueError:
        return ""
    return m.group(1)


def _id(r: _Revision, p: dict) -> None:
    v = r.texto(p, "id", "")
    if isinstance(p.get("id"), str) and not dia_de(v):
        r.mal("id", f"la hora en que empezó, AAAA-MM-DDTHH:MM (con :SS si hace falta); llegó {v[:40]!r}")


def _pulso(r: _Revision, p: dict) -> None:
    """El esquema de una pasada de `pulso` (skill /pulso de un agente residente): lo que nombra se revisa estricto; lo que no, pasa."""
    if p.get("modo") == SUELTO:
        return _suelta(r, p)
    _id(r, p)
    termino = r.texto(p, "termino", "")
    if isinstance(p.get("termino"), str) and not _hora(termino):
        r.mal("termino", f"la hora en que terminó, AAAA-MM-DDTHH:MM; llegó {termino[:40]!r}")
    r.uno_de(p, "modo", "", MODOS)
    r.booleano(p, "pedida", "")
    r.booleano(p, "seco", "")
    # opcional: la prosa de antes. Lo que hizo una pasada se lee en sus partes, y la página muestra la prosa solo si no trae
    # decisiones, hechos ni barrido
    r.texto(p, "resumen", "", vacio=False, opcional=True)
    for i, f in enumerate(r.lista(p, "fuentes", "")):
        donde = f"fuentes[{i}]."
        if r.objeto(f, donde.rstrip(".")) is None:
            continue
        r.texto(f, "fuente", donde, vacio=False)
        r.entero(f, "llegaron", donde, 0)
        r.entero(f, "archivados", donde, 0)
        # por qué falló; sin él, o vacío, no falló
        r.texto(f, "error", donde, opcional=True)
        # lo que se dice de una fuente sin que haya fallado (la ventana que se miró, lo que se saltó): tenue
        r.texto(f, "nota", donde, opcional=True)
        r.texto(f, "mundo", donde, opcional=True)
    tareas = p.get("tareas")
    if "tareas" not in p:
        r.mal("tareas", "falta (un objeto con nuevas, avanzadas y cerradas)")
    elif r.objeto(tareas, "tareas") is not None:
        for grupo in ("nuevas", "avanzadas", "cerradas"):
            for i, t in enumerate(r.lista(tareas, grupo, "tareas.")):
                donde = f"tareas.{grupo}[{i}]."
                if r.objeto(t, donde.rstrip(".")) is None:
                    continue
                r.texto(t, "id", donde)
                r.texto(t, "linea", donde, vacio=False)
                _causa(r, t, donde)
                r.texto(t, "enlace", donde, opcional=True)
                r.texto(t, "mundo", donde, opcional=True)
                r.texto(t, "deshacer", donde, opcional=True)
                if grupo == "cerradas":
                    r.uno_de(t, "como", donde, COMO)
    # opcional (desde el 18-nov): se guarda y la página no lo muestra (lo que te espera está en Táctica, `telar esperas`)
    for i, e in enumerate(r.lista(p, "te_esperan", "") if "te_esperan" in p else []):
        donde = f"te_esperan[{i}]."
        if r.objeto(e, donde.rstrip(".")) is None:
            continue
        r.texto(e, "id", donde)
        r.uno_de(e, "pide", donde, PIDE)
        r.texto(e, "linea", donde, vacio=False)
        r.entero(e, "peso", donde, 1, 3)
        vence = r.texto(e, "vence", donde)
        if vence and not _fecha(vence):
            r.mal(f"{donde}vence", f"AAAA-MM-DD o vacío; llegó {vence[:20]!r}")
        r.texto(e, "mundo", donde, opcional=True)
    for i, b in enumerate(r.lista(p, "borradores", "")):
        donde = f"borradores[{i}]."
        if r.objeto(b, donde.rstrip(".")) is None:
            continue
        r.texto(b, "para", donde, vacio=False)
        for campo in ("asunto", "enlace", "tarea"):
            r.texto(b, campo, donde)
        _causa(r, b, donde)
        r.texto(b, "mundo", donde, opcional=True)
    # opcionales: quién la corrió (a quién se le pide deshacer algo) y lo que hizo que no es una tarea ni un borrador
    r.texto(p, "quien", "", vacio=False, opcional=True)
    if "hechos" in p:
        _hechos(r, p)
    # opcional: las decisiones que planteó, por su dirección. Cómo está cada una se lee al mostrarla: aquí no se copia nada
    for i, v in enumerate(r.lista(p, DECISIONES, "") if DECISIONES in p else []):
        if not isinstance(v, str) or not (m := _DIRECCION.fullmatch(v)) or m.group("tipo") != "pregunta" or m.group("maquina"):
            r.mal(f"{DECISIONES}[{i}]", "la dirección de una decisión (pregunta:<repo>/<id>); "
                  + (f"llegó {v[:60]!r}" if isinstance(v, str) else f"llegó {_tipo(v)}"))
    # opcional: el barrido de vencidas, en números. Las que cerró van en `tareas.cerradas`, cada una con su prueba
    if "barrido" in p and (b := r.objeto(p["barrido"], "barrido")) is not None:
        for campo in BARRIDO:
            r.entero(b, campo, "barrido.", 0)
    # opcional: el resumen de cada mundo («trabajo»: una línea), para que `resumen` quede neutro (las cuentas) y la página
    # muestre solo los de los mundos que se ven
    if "resumenes" in p:
        res = r.objeto(p["resumenes"], "resumenes")
        for k, v in (res or {}).items():
            if not isinstance(v, str):
                r.mal(f"resumenes.{k}", f"se esperaba un texto, llegó {_tipo(v)}")
            elif not v.strip():
                r.mal(f"resumenes.{k}", "está vacío")
    # opcional: las tareas vencidas que nadie ha propuesto cerrar ni mover (pulso no las toca: solo las nombra), por su
    # dirección, en el orden en que se leen
    if "vencidas_sin_propuesta" in p:
        for i, v in enumerate(r.lista(p, "vencidas_sin_propuesta", "")):
            if not isinstance(v, str) or not _DIRECCION.fullmatch(v):
                que = f"llegó {v[:40]!r}" if isinstance(v, str) else f"llegó {_tipo(v)}"
                r.mal(f"vencidas_sin_propuesta[{i}]", f"una dirección (tarea:T405); {que}")


def _ciclo(r: _Revision, p: dict) -> None:
    """El esquema de una pasada de un ciclo: el de pulso y, si viene, `validacion_tareas`, con la forma de `telar tareas
    validar --json`. Las casillas, una por una (cada una con su `carpeta`) o agrupadas por carpeta, como las da la orden."""
    if p.get("modo") == SUELTO:
        return r.mal("modo", f"{' | '.join(MODOS)}; una cosa suelta va en el registro de lo hecho (telar hecho)")
    _pulso(r, p)
    if VALIDACION not in p or (v := r.objeto(p[VALIDACION], VALIDACION)) is None:
        return
    for i, h in enumerate(r.lista(v, "hallazgos", f"{VALIDACION}.")):
        donde = f"{HALLAZGOS}[{i}]."
        if r.objeto(h, donde.rstrip(".")) is None:
            continue
        r.texto(h, "archivo", donde, vacio=False)
        r.texto(h, "id", donde)  # vacío: un archivo de la carpeta que no se llama como una tarea
        r.entero(h, "comprobacion", donde, 1)
        r.texto(h, "motivo", donde, vacio=False)
        r.texto(h, "mundo", donde, opcional=True)
    for i, c in enumerate(r.lista(v, "casillas", f"{VALIDACION}.")):
        donde = f"{CASILLAS}[{i}]."
        if r.objeto(c, donde.rstrip(".")) is None:
            continue
        r.texto(c, "carpeta", donde)
        if "lista" not in c:
            _casilla(r, c, donde)
            continue
        for j, x in enumerate(r.lista(c, "lista", donde)):
            if r.objeto(x, f"{donde}lista[{j}]") is not None:
                _casilla(r, x, f"{donde}lista[{j}].")


def _casilla(r: _Revision, x: dict, donde: str) -> None:
    r.texto(x, "archivo", donde, vacio=False)
    r.entero(x, "linea", donde, 1)
    r.texto(x, "texto", donde)
    r.texto(x, "mundo", donde, opcional=True)


def _casillas_sueltas(p: dict) -> dict:
    """La pasada (ya validada) con las casillas de su validación una por una: las que vienen agrupadas por carpeta (`lista`),
    cada una con su `carpeta`. En disco hay una sola forma."""
    v = p.get(VALIDACION)
    if not isinstance(v, dict) or not any("lista" in c for c in v["casillas"]):
        return p
    sueltas = [x for c in v["casillas"] for x in ([{"carpeta": c["carpeta"], **y} for y in c["lista"]] if "lista" in c else [c])]
    return {**p, VALIDACION: {**v, "casillas": sueltas}}


def _suelta(r: _Revision, p: dict) -> None:
    """Una cosa suelta (`modo` «suelto», `telar hecho`): quién la hizo y qué. Sin `id`, se lo pone telar al agregarla."""
    if "id" in p:
        _id(r, p)
    r.texto(p, "quien", "", vacio=False)
    if not _hechos(r, p) and isinstance(p.get("hechos"), list):
        r.mal("hechos", "está vacía: una cosa suelta dice qué se hizo")


def _hechos(r: _Revision, p: dict) -> list:
    """Lo que hizo un agente y no es una tarea ni un borrador: qué (`linea`), sobre qué (`id`, una dirección), qué lo causó
    (`por`) y, si se puede, cómo se deshace (`deshacer`)."""
    lista = r.lista(p, "hechos", "")
    for i, x in enumerate(lista):
        donde = f"hechos[{i}]."
        if r.objeto(x, donde.rstrip(".")) is None:
            continue
        r.texto(x, "id", donde)
        linea = r.texto(x, "linea", donde, vacio=False)
        if len(linea) > MAX_LINEA or "\n" in linea:
            r.mal(f"{donde}linea", f"una sola línea de hasta {MAX_LINEA} caracteres; llegó una de {len(linea)}")
        _causa(r, x, donde)
        for campo in ("enlace", "mundo", "deshacer"):
            r.texto(x, campo, donde, opcional=True)
    return lista


def _causa(r: _Revision, x: dict, donde: str) -> None:
    """Lo que causó un cambio: `por` (obligatorio, corto: «correo de Beto Soto», «minuta del 17-nov») y, si viene, la
    clave de su `fuente` (para su ícono). El `enlace` de la causa va aparte: en un borrador, `enlace` es el del borrador."""
    r.texto(x, "por", donde, vacio=False)
    r.texto(x, "fuente", donde, opcional=True)


def _fecha(v: str) -> bool:
    if not DIA.fullmatch(v):
        return False
    try:
        date.fromisoformat(v)
    except ValueError:
        return False
    return True


def nombrados(pasada: dict) -> list[tuple[str, str]]:
    """Los mundos que nombra una pasada de pulso, cada uno con dónde («te_esperan[0].mundo», «resumenes.trabajo»)."""
    salida = [(f"{grupo}[{i}].mundo", x["mundo"]) for grupo, i, x, _ in _cosas(pasada)
              if isinstance(x.get("mundo"), str) and x["mundo"].strip()]
    res = pasada.get("resumenes")
    if isinstance(res, dict):
        salida += [(f"resumenes.{k}", k) for k in res if k]
    return salida


def avisos(esquema: str, pasada: object, declarados: tuple[str, ...]) -> list[str]:
    """Lo que no rechaza una pasada pero se le dice a quien la escribe: un mundo que no está en `declarados` (queda sin
    clasificar). Sin mundos declarados, nada: ahí todo es sin clasificar."""
    if esquema not in CON_PARTES or not isinstance(pasada, dict) or not declarados:
        return []
    return [f"{donde}: «{m}» no es un mundo de aquí ({', '.join(declarados)}); queda sin clasificar"
            for donde, m in nombrados(pasada) if m not in declarados]


def validar(esquema: str, pasada: object) -> list[str]:
    """Lo que falla de una pasada según su esquema, cada cosa con dónde está; vacío si sirve."""
    r = _Revision()
    if not isinstance(pasada, dict):
        return [f"una pasada es un objeto JSON; llegó {_tipo(pasada)}"]
    try:
        peso = len(json.dumps(pasada, ensure_ascii=False).encode())
    except (TypeError, ValueError) as e:
        return [f"no se puede escribir como JSON: {e}"]
    if peso > MAX_PASADA:
        return [f"pesa {peso // 1024} KB: una pasada llega hasta {MAX_PASADA // 1024} KB"]
    if esquema == "pulso":
        _pulso(r, pasada)
    elif esquema == "ciclo":
        _ciclo(r, pasada)
    elif esquema == "libre":
        _id(r, pasada)
    else:
        return [f"«{esquema}» no es un esquema de pasadas ({', '.join(ESQUEMAS)})"]
    return r.errores


# ── el mundo de cada cosa ─────────────────────────────────────────────────────

def _cosas(p: dict):
    """(grupo, índice, cosa, el campo con la dirección de su tarea) de cada cosa de una pasada que lleva mundo."""
    for grupo, campo in CON_MUNDO:
        clave, _, sub = grupo.partition(".")
        lista = p.get(clave)
        if sub:
            lista = lista.get(sub) if isinstance(lista, dict) else None
        if isinstance(lista, list):
            for i, x in enumerate(lista):
                if isinstance(x, dict):
                    yield grupo, i, x, campo


def _tarea(direccion: object) -> str:
    """El id de la tarea de una dirección (`tarea:T580` → T580); "" si no es la de una tarea."""
    m = _DIRECCION.fullmatch(direccion.strip()) if isinstance(direccion, str) else None
    return m.group("id") if m and m.group("tipo") == "tarea" and not m.group("maquina") else ""


def _tarea_de(grupo: str, x: dict, campo: str) -> str:
    """El id de la tarea de una cosa de ese grupo, "" si no tiene: un hallazgo dice el id solo (`far-0a35`); lo demás, su
    dirección en `campo`."""
    if grupo == HALLAZGOS:
        return x["id"] if isinstance(x.get("id"), str) else ""
    return _tarea(x.get(campo)) if campo else ""


def _fallo(f: dict) -> bool:
    return isinstance(f.get("error"), str) and bool(f["error"].strip())


def _vencidas(p: dict) -> list[str]:
    v = p.get("vencidas_sin_propuesta")
    return [x for x in v if isinstance(x, str)] if isinstance(v, list) else []


def tareas_de(p: dict) -> set[str]:
    """Los ids de las tareas que nombra una pasada por su dirección (sus cosas y sus vencidas sin propuesta)."""
    ids = {_tarea_de(grupo, x, campo) for grupo, _, x, campo in _cosas(p)} | {_tarea(v) for v in _vencidas(p)}
    return ids - {""}


def mundos_de_tareas(ctx, ids: set[str]) -> dict[str, str]:
    """{id: mundo} de esas tareas, como las clasifica telar (`mundos.de_tarea`, con la configuración de `ctx`); las que no
    se encuentran o no se leen, fuera. Aquí, del índice (una sola lectura); de otra máquina (`[tipos.tarea] en`), de la
    lista entera de allá."""
    from telar import mundos
    from telar.servicios import ErrorDeServicio
    from telar.servicios import tipos

    if not ids or not mundos.declarados(ctx.config):
        return {}
    try:
        propias = {x.id: x.mundo for x in tipos.lista_de_carpetas(ctx, True)[0] if x.id in ids}
        if tipos._declarado(ctx) is None or not ids - set(propias):
            return propias
        t = tipos._tipo(ctx, "tarea")
        if tipos._alla(ctx, t):
            return {x.id: x.mundo for x in tipos.lista(ctx, "tarea", todas=True).tareas if x.id in ids}
        return propias | {o.id: mundos.de_tarea(ctx.config, o.mundo, o.proyecto, o.area)
                for o, _ in tipos.indice(ctx, "tarea").consultar(lambda o: getattr(o, "id", "") in ids)}
    except (ErrorDeServicio, OSError):
        return {}


def clasificar(pasada: dict, declarados: tuple[str, ...], de_tareas: dict[str, str], *, esquema: str = "pulso",
               de_ruta=lambda ruta: "") -> dict:
    """La pasada con el mundo de cada cosa resuelto (una copia: la de disco no cambia). Una cosa con la dirección de una
    tarea que se clasifica (`de_tareas`, {id: mundo}) es de ese mundo; si no, del que dijo el agente si es uno de
    `declarados`; si no, "" (sin clasificar). Agrega `mundos_vencidas` ({dirección: mundo}, el de cada vencida sin
    propuesta, por su tarea), `mundos` (los de todas sus cosas, sin repetir, en el orden de `declarados` y "" al final;
    [""] si no trae ninguna: la pasada misma es sin clasificar) y `mundos_cambios` (los de lo que cambió: decisiones,
    tareas, borradores y hechos; [] si no cambió nada). Cada cambio lleva además su `cosa`, su lugar en la pasada entera
    (`hechos[0]`, `tareas.nuevas[2]`): con él se lo nombra aunque la página muestre solo los de un mundo (`cosa_de`).

    Un hallazgo o una casilla sin tarea que se clasifique ni mundo dicho es del mundo de su archivo (`de_ruta`) y, si tampoco,
    del de la fuente que los cuenta (`validacion-tareas`). Con `esquema` «ciclo», la pasada lo dice (`esquema`), una fuente que
    falló es también lo que cambió, y una sin nada que contar es de los mundos de sus fuentes, no sin clasificar."""
    v = json.loads(json.dumps(pasada))
    vistos: set[str] = set()
    cambios: set[str] = set()
    de_la_validacion = ""
    for grupo, i, x, campo in _cosas(v):
        m = de_tareas.get(_tarea_de(grupo, x, campo), "")
        if not m:
            dijo = x.get("mundo")
            m = dijo if isinstance(dijo, str) and dijo in declarados else ""
        if not m and grupo in (HALLAZGOS, CASILLAS):
            m = de_ruta(str(x.get("archivo") or "")) or de_la_validacion
        if grupo == "fuentes" and x.get("fuente") == FUENTE_VALIDACION:  # las fuentes van antes, en CON_MUNDO
            de_la_validacion = m
        x["mundo"] = m
        vistos.add(m)
        if grupo in CAMBIOS or (esquema == "ciclo" and grupo == "fuentes" and _fallo(x)):
            cambios.add(m)
            if grupo in CAMBIOS and grupo not in SIN_COSA:
                x["cosa"] = f"{grupo}[{i}]"
    vencidas = {d: de_tareas.get(_tarea(d), "") for d in _vencidas(v)}
    if vencidas:
        v["mundos_vencidas"] = vencidas
        vistos |= set(vencidas.values())
    orden = lambda c: [m for m in declarados if m in c] + ([""] if "" in c else [])  # noqa: E731
    v["mundos"] = orden(vistos) or [""]
    v["mundos_cambios"] = orden(cambios)
    if esquema == "ciclo":
        v["esquema"] = esquema
    return v


def cosa_de(p: dict, cosa: str) -> dict | None:
    """Uno de los cambios de una pasada, por su lugar (`hechos[0]`); None si no está, o si es de los `SIN_COSA`."""
    return next((x for grupo, i, x, _ in _cosas(p) if grupo in CAMBIOS and grupo not in SIN_COSA and f"{grupo}[{i}]" == cosa), None)


def hay_cambios(p: dict) -> bool:
    """Si la pasada (o lo que se ve de ella: `para_mundo`) cambió algo: una decisión planteada, una tarea
    nueva, avanzada o cerrada, un borrador, u otra cosa hecha (`hechos`); y en la de un ciclo, algo que corregir en las
    tareas o una fuente que falló."""
    return any(grupo in CAMBIOS or (p.get("esquema") == "ciclo" and grupo == "fuentes" and _fallo(x)) for grupo, _, x, _ in _cosas(p))


def por_partes(p: dict) -> bool:
    """Si la pasada se lee por sus partes: trae `decisiones`, `hechos` o `barrido`, aunque estén vacíos. Entonces su prosa
    (`resumen`, `resumenes`), si trae, no se muestra. La página hace lo mismo (componentes/pulso.ts, `porPartes`)."""
    return any(k in p for k in (DECISIONES, "hechos", "barrido"))


def _ve(de: str, mundo: str) -> bool:
    """Si una cosa de ese mundo se ve con `mundo` puesto: lo suyo y lo sin clasificar; con ambos (""), todo."""
    return not mundo or not de or de == mundo


def para_mundo(pasada: dict, mundo: str) -> dict:
    """Lo que se ve de una pasada clasificada (`clasificar`) con `mundo` puesto ("" ambos): lo que cambió de ese mundo y sin
    clasificar que todavía no se ha visto (si trae `sin_ver_en`: lo de un mundo ya mirado con él, y lo sin clasificar ya
    visto con cualquiera, no vuelve), sus demás cosas de ese mundo y sin clasificar, y sus resúmenes. Con `resumenes`, los
    de los mundos que se ven, y `resumen` (neutro: cuenta la pasada entera) solo con ambos y si nada de ella se vio. Sin
    `resumenes` (las de antes), el resumen puede nombrar lo de cualquier mundo: con un mundo puesto queda solo si la pasada
    no trae nada de otro. Lo mismo que hace la página (componentes/pulso.ts, `paraMundo`)."""
    sin_ver = pasada.get("sin_ver_en") if isinstance(pasada.get("sin_ver_en"), list) else None
    if not mundo and sin_ver is None:
        return pasada

    def nuevo(m: str) -> bool:
        return _ve(m, mundo) and (sin_ver is None or m in sin_ver)

    def filtrar(lista, ve):
        return [x for x in lista if not isinstance(x, dict) or ve(str(x.get("mundo") or ""))] if isinstance(lista, list) else lista

    v = dict(pasada)
    for grupo, _ in CON_MUNDO:
        if "." not in grupo and grupo in v:
            v[grupo] = filtrar(v[grupo], nuevo if grupo in CAMBIOS else (lambda m: _ve(m, mundo)))
    if isinstance(v.get("tareas"), dict):
        v["tareas"] = {k: filtrar(l, nuevo) for k, l in v["tareas"].items()}
    if isinstance(v.get(VALIDACION), dict):
        antes = v[VALIDACION]
        v[VALIDACION] = {k: filtrar(l, nuevo) for k, l in antes.items()}
        cuantas = [sum(len(x[k]) for k in ("hallazgos", "casillas") if isinstance(x.get(k), list)) for x in (antes, v[VALIDACION])]
        if cuantas[0] != cuantas[1] and isinstance(v.get("fuentes"), list):
            # su fuente contaba también lo que no se ve
            v["fuentes"] = [{**f, "llegaron": cuantas[1], "nota": ""} if isinstance(f, dict) and f.get("fuente") == FUENTE_VALIDACION
                            else f for f in v["fuentes"]]
    de = v.get("mundos_vencidas") if isinstance(v.get("mundos_vencidas"), dict) else {}
    if "vencidas_sin_propuesta" in v:
        v["vencidas_sin_propuesta"] = [d for d in _vencidas(v) if _ve(str(de.get(d) or ""), mundo)]
    if isinstance(v.get("resumenes"), dict):
        v["resumenes"] = {k: t for k, t in v["resumenes"].items() if nuevo(k)}
        entera = sin_ver is None or all(m in sin_ver for m in v.get("mundos_cambios") or ())
        if mundo or not entera:
            v["resumen"] = ""
    elif mundo and any(m and m != mundo for m in v.get("mundos") or ()):
        v["resumen"] = ""
    return v


# ── el día en disco ───────────────────────────────────────────────────────────

def _declarado(config, clave: str):
    """El resultado declarado con pasadas, o el error que lo dice."""
    from telar import resultados

    r = resultados.declarado(config, clave)
    if r is None:
        raise ErrorDePasada(f"no hay un resultado «{clave}» ([vistas.{clave}] con carpeta o en)")
    if not r.pasadas:
        raise ErrorDePasada(f"«{clave}» no lleva pasadas: falta pasadas = \"pulso\" (o \"ciclo\", o \"libre\") en su [vistas.{clave}]")
    return r


def _carpeta(r) -> Path:
    if not r.carpeta:
        raise ErrorDePasada(f"«{r.clave}» no tiene carpeta en esta máquina (carpeta en su [vistas.{r.clave}])")
    return Path(r.carpeta).expanduser()


def _archivo(r, dia: str) -> Path:
    return _carpeta(r) / f"{r.prefijo}{dia}.json"


def _leer_dia(f: Path) -> list[dict]:
    """Las pasadas de un día; [] si todavía no hay. Un archivo que no es una lista de pasadas es un error: no se pisa."""
    return _leer_dia_entero(f)[0]


def _leer_dia_entero(f: Path) -> tuple[list[dict], dict[str, str]]:
    """Las pasadas de un día y cuándo llegó cada una ({id: hora}; las de antes de anotarlo, y las importadas, no están)."""
    if not f.is_file():
        return [], {}
    try:
        datos = json.loads(f.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise ErrorDePasada(f"{f.name} no se pudo leer ({e}): no lo toco") from None
    lista = datos.get("pasadas") if isinstance(datos, dict) else None
    if not isinstance(lista, list) or not all(isinstance(p, dict) for p in lista):
        raise ErrorDePasada(f"{f.name} no es un día de pasadas ({{\"pasadas\": [...]}}): no lo toco")
    llegadas = datos.get("llegadas")
    return lista, {str(k): str(v) for k, v in llegadas.items()} if isinstance(llegadas, dict) else {}


def _ahora() -> datetime:
    """La hora local, sin zona: como los ids."""
    return datetime.now()


def _llegada(id_: str, ahora: datetime) -> str:
    """Cuándo llegó una pasada, para anotarlo; "" si vale por su id: la que se repone más de un día después de haber
    empezado, o la que dice empezar más tarde que ahora."""
    try:
        tardo = ahora - datetime.fromisoformat(id_)
    except ValueError:
        return ""
    return ahora.isoformat(timespec="microseconds") if timedelta(0) <= tardo <= TARDANZA else ""


def _orden(p: dict, llegadas: dict[str, str]) -> str:
    """Por dónde va una pasada en el registro: cuándo llegó o, si no se sabe, su id. Los dos son la hora local, así que se
    comparan como texto."""
    id_ = str(p.get("id", ""))
    return llegadas.get(id_) or id_


def _ultima_de(f: Path) -> tuple[str, str]:
    """La última que llegó de un día: por dónde va y su id."""
    lista, llegadas = _leer_dia_entero(f)
    return max(((_orden(p, llegadas), str(p.get("id", ""))) for p in lista), default=("", ""))


def _id_suelto(ahora: datetime, dia_leido) -> str:
    """El id de una cosa suelta: ahora, con milésimas; si ya hay uno así ese día (`dia_leido(dia)` da sus pasadas), la
    milésima siguiente."""
    while True:
        id_ = ahora.isoformat(timespec="milliseconds")
        if not any(p.get("id") == id_ for p in dia_leido(id_[:10])):
            return id_
        ahora += timedelta(milliseconds=1)


def _escribir(f: Path, datos: dict) -> None:
    """Entero o nada: a un temporal de la misma carpeta, a disco, y en su lugar de un golpe. Solo para la persona (0600):
    trae nombres, correos y lo que le espera."""
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_name(f".{f.name}.{os.getpid()}.tmp")
    try:
        with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as fh:
            json.dump(datos, fh, ensure_ascii=False, indent=1)
            fh.write("\n")
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, f)
    finally:
        tmp.unlink(missing_ok=True)


def _candado(r):
    from telar.estado import _candado as candado

    return candado(_carpeta(r) / CANDADO)


def _dias(r) -> list[str]:
    """Los días que hay, del más nuevo al más viejo."""
    carpeta, pre = _carpeta(r), r.prefijo
    if not carpeta.is_dir():
        return []
    return sorted({f.stem[len(pre):] for f in carpeta.glob(f"{pre}*.json")
                   if f.stem.startswith(pre) and DIA.fullmatch(f.stem[len(pre):])}, reverse=True)


# ── aquí, en la máquina donde vive ───────────────────────────────────────────

def _con_cobertura(ctx, pasadas: list[dict]) -> list[dict]:
    """Las pasadas que llegan ahora, cada una entera con la cobertura de este momento (telar.barrido) y sin la que trajera. Si no se
    pudo calcular, o ningún agente tiene tareas, sin ella: una pasada no se pierde por esto."""
    enteras = [p.get("modo") != SUELTO for p in pasadas]
    if not any(enteras):
        return pasadas
    suya = {}
    if ctx is not None:
        from telar import barrido

        try:
            c = barrido.cobertura(ctx, espera=ESPERA_COBERTURA)
            suya = {COBERTURA: c} if c["duenos"] else {}
        except Exception as e:  # noqa: BLE001 - lo que sea que falle, la pasada entra igual
            log.warning("la pasada entra sin su cobertura: no se pudo calcular (%s: %s)", type(e).__name__, e)
    return [{**_sin_cobertura(p), **suya} if entera else p for p, entera in zip(pasadas, enteras)]


def _sin_cobertura(p: dict) -> dict:
    return {k: v for k, v in p.items() if k != COBERTURA}


def agregar_local(config, clave: str, pasadas: list, *, saltar_repetidas: bool = False, nombres: list | None = None, ctx=None) -> dict:
    """Agregar pasadas a sus días, aquí. Todas se validan antes de escribir nada; una mala, y no entra ninguna. Un
    id que ya está es un error (y no se escribe nada), salvo con `saltar_repetidas` (importar), que la salta. Siempre
    `{"ok": …}`: con `agregadas`, `ya_estaban` (las que se saltaron; `distintas`, las que ya estaban con otro
    contenido), `en_el_dia` (cuántas tiene cada día tocado después de agregar) y `avisos` (lo que no la rechaza pero se
    dice: un mundo que no está declarado aquí). `nombres`: cómo nombrar cada pasada en un error («línea 3», si vienen de
    un archivo); sin ellos, «pasada 3». `ctx`: con qué leer las tareas para la `cobertura` de cada una (`_con_cobertura`).

    Una cosa suelta sin `id` (`telar hecho`) lo recibe aquí, bajo el candado: la hora en que llegó."""
    try:
        r = _declarado(config, clave)
        _carpeta(r)
    except ErrorDePasada as e:
        return {"ok": False, "error": str(e)}
    if not isinstance(pasadas, list) or not pasadas:
        return {"ok": False, "error": "no llegó ninguna pasada"}
    if not (isinstance(nombres, list) and len(nombres) == len(pasadas) and all(isinstance(n, str) for n in nombres)):
        nombres = [f"pasada {i + 1}" for i in range(len(pasadas))]
    from telar import mundos

    errores, vistos, dichos = [], {}, []
    declarados = mundos.declarados(config)
    for i, p in enumerate(pasadas):
        quien = nombres[i] + (f" ({p['id']})" if isinstance(p, dict) and isinstance(p.get("id"), str) else "")
        errores += [f"{quien}: {e}" if len(pasadas) > 1 else e for e in validar(r.pasadas, p)]
        dichos += [f"{quien}: {a}" if len(pasadas) > 1 else a for a in avisos(r.pasadas, p, declarados)]
        if isinstance(p, dict) and isinstance(p.get("id"), str):
            if p["id"] in vistos:
                errores.append(f"{quien}: el id {p['id']} se repite (también en la {nombres[vistos[p['id']]]})")
            vistos.setdefault(p["id"], i)
    if errores:
        return {"ok": False, "error": errores[0] if len(errores) == 1 else f"{len(errores)} problemas; el primero: {errores[0]}",
                "errores": errores}
    if r.pasadas == "ciclo":
        pasadas = [_casillas_sueltas(p) for p in pasadas]
    if r.pasadas == "pulso" and not saltar_repetidas:
        # antes del candado: leer las tareas tarda, y no hay por qué tener esperando a otra
        pasadas = _con_cobertura(ctx, pasadas)
    agregadas, ya, distintas, en_el_dia = [], [], [], {}
    try:
        with _candado(r):
            # primero se lee todo lo que se va a tocar: si algo no se puede, no se escribe nada
            dias: dict[str, list[dict]] = {}
            llegadas: dict[str, dict[str, str]] = {}

            def del_dia_leido(dia: str) -> list[dict]:
                if dia not in dias:
                    dias[dia], llegadas[dia] = _leer_dia_entero(_archivo(r, dia))
                return dias[dia]

            ahora = _ahora()
            puestas = []
            for p in pasadas:
                if "id" not in p:
                    p = {"id": _id_suelto(ahora, lambda dia: del_dia_leido(dia) + puestas), **p}
                del_dia_leido(dia_de(p["id"]))
                puestas.append(p)
            pasadas = puestas
            nuevas: dict[str, list[dict]] = {}
            for p in pasadas:
                dia = dia_de(p["id"])
                antes = next((x for x in dias[dia] if x.get("id") == p["id"]), None)
                if antes is not None:
                    # la cobertura es de cuándo llegó: la misma pasada, mandada otra vez, trae otra
                    igual_a_esta = _sin_cobertura(antes) == _sin_cobertura(p)
                    if not saltar_repetidas:
                        igual = " (igual a esta: ya había llegado)" if igual_a_esta else ""
                        return {"ok": False, "error": f"la pasada {p['id']} ya está en el {dia}{igual}; no se reescribe",
                                "repetida": p["id"]}
                    ya.append(p["id"])
                    if not igual_a_esta:
                        distintas.append(p["id"])
                    continue
                nuevas.setdefault(dia, []).append(p)
            for dia, lote in nuevas.items():
                todas = dias[dia] + lote
                if not saltar_repetidas:
                    # una después de otra: las de un mismo lote no llegan todas a la vez
                    for p in lote:
                        ahora += timedelta(microseconds=1)
                        if llego := _llegada(p["id"], ahora):
                            llegadas[dia][p["id"]] = llego
                _escribir(_archivo(r, dia), {"pasadas": todas, **({"llegadas": llegadas[dia]} if llegadas[dia] else {})})
                agregadas += [p["id"] for p in lote]
                en_el_dia[dia] = len(todas)
    except (ErrorDePasada, OSError) as e:
        return {"ok": False, "error": str(e)}
    if agregadas:
        cambios.anotar(config, "resultados", f"resultado:{clave}", "agregar")
    return {"ok": True, "clave": clave, "agregadas": agregadas, "ya_estaban": ya, "distintas": distintas, "en_el_dia": en_el_dia,
            **({"avisos": dichos} if dichos else {})}


def _leer_visto(r) -> dict:
    """`visto.json` como está: `id`, `dia` y `cuando` (lo visto con ambos: vale para todos los mundos) y `mundos` (lo
    visto con un mundo puesto, por mundo; "" es lo sin clasificar). {} si no hay o no se lee."""
    f = _carpeta(r) / VISTO
    try:
        d = json.loads(f.read_text(encoding="utf-8")) if f.is_file() else {}
    except (OSError, ValueError):
        return {}
    return d if isinstance(d, dict) else {}


def _marca(r, d: object) -> dict:
    """Una marca de lo visto (`{"id", "dia", "cuando"}`) con `hasta`, por dónde va esa pasada en el registro (`_orden`), o
    {} si no es una. `hasta` se calcula al leer: en disco no va, y una marca de antes vale igual."""
    if not isinstance(d, dict) or not (dia := dia_de(str(d.get("id", "")))):
        return {}
    marca = {k: str(d.get(k, "")) for k in ("id", "dia", "cuando")}
    try:
        llegadas = _leer_dia_entero(_archivo(r, dia))[1]
    except ErrorDePasada:
        llegadas = {}
    return {**marca, "hasta": _orden(marca, llegadas)}


def _en_disco(marca: dict) -> dict:
    return {k: v for k, v in marca.items() if k != "hasta"}


def _marcas(config, r, d: dict) -> dict[str, dict]:
    """Lo visto por mundo, con los nombres de hoy (uno que se renombró sigue visto hasta donde estaba)."""
    from telar import mundos

    salida: dict[str, dict] = {}
    m = d.get("mundos")
    for k, v in (m.items() if isinstance(m, dict) else ()):
        k, v = mundos.vigente(config, str(k)) or str(k), _marca(r, v)
        if v and v["hasta"] > salida.get(k, {}).get("hasta", ""):
            salida[k] = v
    return salida


def _con_los_nombres_de_hoy(config, pasada: dict) -> dict:
    """La pasada con los mundos que se renombraron después de escribirla, como se llaman hoy (una copia, si cambia algo)."""
    from telar import mundos

    antes = {m for _, m in nombrados(pasada)} if getattr(config, "mundos_antes", None) else set()
    hoy = {m: v for m in antes if (v := mundos.vigente(config, m)) and v != m}
    if not hoy:
        return pasada
    v = json.loads(json.dumps(pasada))
    for _, _, x, _ in _cosas(v):
        if isinstance(x.get("mundo"), str):
            x["mundo"] = hoy.get(x["mundo"], x["mundo"])
    if isinstance(v.get("resumenes"), dict):
        v["resumenes"] = {hoy.get(k, k): t for k, t in v["resumenes"].items()}
    return v


def visto_local(config, clave: str) -> dict:
    """Hasta qué pasada vio la persona con ambos (vale para todos los mundos): `{"id", "dia", "cuando"}`, o `{}`."""
    r = _declarado(config, clave)
    return _marca(r, _leer_visto(r))


def vistos_local(config, clave: str) -> dict[str, dict]:
    """Hasta cuál vio con cada mundo puesto: {mundo: {"id", "dia", "cuando"}} ("" es lo sin clasificar)."""
    r = _declarado(config, clave)
    return _marcas(config, r, _leer_visto(r))


def marcar_visto_local(config, clave: str, id_: str = "", mundo: str = "") -> dict:
    """Marcar vistas las pasadas hasta `id_` (vacío, o «ultimo»: hasta la más nueva que hay). Tiene que existir. Con
    `mundo` (uno declarado aquí), lo de ese mundo y lo sin clasificar; sin él (ambos), todo. Solo avanza: si ya se había
    visto una más nueva, queda esa (`movio` en false). Siempre `{"ok": …}`, con `visto` (lo de ambos) y `vistos` (por
    mundo)."""
    from telar import mundos

    mundo = (mundo or "").strip()
    try:
        r = _declarado(config, clave)
        if mundo:
            hay = mundos.declarados(config)
            if mundo not in hay:
                return {"ok": False, "error": f"no hay un mundo «{mundo}» ({', '.join(hay)})" if hay
                        else f"esta máquina no declara mundos ([mundos]): «{mundo}» no se marca aparte"}
        with _candado(r):
            crudo = _leer_visto(r)
            antes, marcas = _marca(r, crudo), _marcas(config, r, crudo)
            if id_ in ("", "ultimo"):
                # la última que llegó: la de anoche que terminó pasada la medianoche puede ser posterior a una suelta de hoy
                ultima = max((_ultima_de(_archivo(r, d)) for d in _dias(r)[:2]), default=("", ""))[1]
                if not ultima:
                    return {"ok": True, "clave": clave, "visto": antes, "vistos": marcas, "movio": False, "dice": "no hay pasadas"}
                id_ = ultima
            dia = dia_de(id_)
            if not dia:
                return {"ok": False, "error": f"«{id_[:40]}» no es el id de una pasada (AAAA-MM-DDTHH:MM)"}
            if not any(p.get("id") == id_ for p in _leer_dia(_archivo(r, dia))):
                return {"ok": False, "error": f"no hay una pasada {id_} en el {dia}"}
            ahora = _marca(r, {"id": id_, "dia": dia, "cuando": datetime.now().astimezone().isoformat(timespec="seconds")})
            hasta = ahora["hasta"]
            if mundo:
                # lo de ese mundo y lo sin clasificar, que se ve con cualquiera
                movidos = [k for k in (mundo, "") if max(antes.get("hasta", ""), marcas.get(k, {}).get("hasta", "")) < hasta]
                for k in movidos:
                    marcas[k] = ahora
                visto = antes
            else:
                movidos = [""] if antes.get("hasta", "") < hasta else []
                visto = ahora if movidos else antes
                # lo marcado por mundo que ya quedó atrás no dice nada
                marcas = {k: v for k, v in marcas.items() if v["hasta"] > visto.get("hasta", "")}
            if not movidos:
                return {"ok": True, "clave": clave, "visto": antes, "vistos": marcas, "movio": False, "mundo": mundo}
            _escribir(_carpeta(r) / VISTO, {**_en_disco(visto),
                                            **({"mundos": {k: _en_disco(v) for k, v in marcas.items()}} if marcas else {})})
    except (ErrorDePasada, OSError) as e:
        return {"ok": False, "error": str(e)}
    cambios.anotar(config, "resultados", f"resultado:{clave}", "visto")
    return {"ok": True, "clave": clave, "visto": visto, "vistos": marcas, "movio": True, "mundo": mundo}


def _ya_visto(visto: dict, marcas: dict[str, dict], ultimo: str):
    """Si algo de un mundo ("" lo sin clasificar) de una pasada ya se vio, por su id y por dónde va en el registro: hasta lo
    marcado con ambos o con ese mundo, lo más nuevo; sin nada marcado, lo que no es del último día que hay."""
    def ya(k: str, id_: str, orden: str) -> bool:
        hasta = max(visto.get("hasta", ""), marcas.get(k, {}).get("hasta", ""))
        return orden <= hasta if hasta else id_ <= ultimo
    return ya


def _donde_se_ve(v: dict) -> list[str]:
    """Los mundos en que se ve una pasada clasificada ("" en todos): los de lo que cambió; sin cambios, sin clasificar, salvo
    la de un ciclo, que es de los de sus fuentes. Lo mismo que hace la página (componentes/pulso.ts, `dondeSeVe`)."""
    return v["mundos_cambios"] or (v["mundos"] if v.get("esquema") == "ciclo" else [""])


def _con_sin_ver(config, r, crudas: list[tuple[dict, str]], declarados: tuple[str, ...], ya_visto, ctx) -> list[dict]:
    """Cada pasada (con por dónde va en el registro, `_orden`) clasificada (`clasificar`, las tareas con la configuración de
    `ctx`), con `llego` (ese orden) y con `sin_ver_en`: los mundos de lo que cambió que todavía no se ven (`ya_visto`), de
    la última que llegó a la primera. La que no cambió nada es sin clasificar: se ve («sin cambios») con cualquier mundo y
    no cuenta. La de un ciclo sin novedades es de los mundos de sus fuentes."""
    de_tareas = {}
    ctx = ctx or SimpleNamespace(config=config)
    con_partes = r.pasadas in CON_PARTES
    if con_partes:
        from telar import pasadas_decisiones

        crudas = list(zip(pasadas_decisiones.resolver(ctx, [p for p, _ in crudas]), [o for _, o in crudas]))
    if con_partes and declarados:
        de_tareas = mundos_de_tareas(ctx, set().union(*(tareas_de(p) for p, _ in crudas)))
    from telar import mundos

    def de_ruta(ruta: str) -> str:
        return mundos.de_ruta(config, ruta) if ruta else ""

    lista = []
    for p, orden in sorted(crudas, key=lambda x: x[1], reverse=True):
        v = clasificar(_con_los_nombres_de_hoy(config, p), declarados, de_tareas, esquema=r.pasadas, de_ruta=de_ruta) if con_partes \
            else {**p, "mundos": [""], "mundos_cambios": [""]}
        v["llego"] = orden
        v["sin_ver_en"] = [k for k in _donde_se_ve(v) if not ya_visto(k, str(p.get("id", "")), orden)]
        lista.append(v)
    return lista


def sin_ver_local(config, clave: str, tope: int = TOPE_SIN_VER, *, ctx=None) -> dict:
    """Las pasadas que tienen algo que la persona no ha visto en algún mundo, de la más nueva a la más vieja (hasta `tope`
    enteras; `total`, cuántas son). Lo que se ve son sus cambios (tareas y borradores); una que no cambió nada es sin
    clasificar. `con_cambios`, cuántas cambiaron algo sin ver; `por_mundo`, cuántas con cambios sin ver se ven con cada
    mundo puesto. Cada una clasificada (`clasificar`, las tareas con la configuración de `ctx`), con `sin_ver_en`: los
    mundos en que tiene algo sin ver ("" lo sin clasificar). Lo de un mundo está visto hasta lo marcado con ambos o con
    ese mundo; sin nada marcado, lo que no es del último día que hay. Siempre `{"ok": …}`, con `visto`, `vistos` y
    `esquema`; en un ciclo, además `ultimas` (`_ultimas`)."""
    from telar import mundos

    declarados = mundos.declarados(config)
    try:
        r = _declarado(config, clave)
        crudo = _leer_visto(r)
        visto, marcas = _marca(r, crudo), _marcas(config, r, crudo)
        dias = _dias(r)[:DIAS_SIN_VER]
        ya_visto = _ya_visto(visto, marcas, dias[0] if dias else "")
        crudas = []
        for d in dias:
            del_dia_, llegadas = _leer_dia_entero(_archivo(r, d))
            for p in del_dia_:
                orden = _orden(p, llegadas)
                if r.pasadas == "ciclo" or not all(ya_visto(k, str(p.get("id", "")), orden) for k in ("", *declarados)):
                    crudas.append((p, orden))
    except (ErrorDePasada, OSError) as e:
        return {"ok": False, "error": str(e)}
    todas = _con_sin_ver(config, r, crudas, declarados, ya_visto, ctx)
    lista = [v for v in todas if v["sin_ver_en"]]
    con = [p for p in lista if p["mundos_cambios"]]
    por_mundo = {m: sum(1 for p in con if m in p["sin_ver_en"] or "" in p["sin_ver_en"]) for m in declarados}
    return {"ok": True, "clave": clave, "nombre": r.nombre or clave, "esquema": r.pasadas, "visto": visto, "vistos": marcas,
            "total": len(lista), "con_cambios": len(con), "por_mundo": por_mundo, "pasadas": lista[:tope],
            **({"ultimas": _ultimas(todas, declarados)} if r.pasadas == "ciclo" else {})}


def _ultimas(todas: list[dict], declarados: tuple[str, ...]) -> dict[str, str]:
    """{mundo: el id de la última pasada que se ve con él, vista o no} ("" con ambos); un mundo sin ninguna, fuera. Un ciclo
    es de un repositorio, casi siempre de un solo mundo: con otro puesto, la página no tiene ni que nombrarlo."""
    return {m: p["id"] for m in ("", *declarados) if (p := next((x for x in todas if not m or {m, ""} & set(_donde_se_ve(x))), None))}


def del_dia_local(config, clave: str, dia: str = "", *, ctx=None) -> dict:
    """Las pasadas de un día (`dia`, AAAA-MM-DD; vacío, el último que hay), vistas o no, de la más nueva a la más vieja:
    para volver a ver las que ya se vieron. Cada una clasificada y con `sin_ver_en`, como en `sin_ver_local` (vacío: ya
    vista en todos sus mundos). Con `dias` (todos los que hay, el más nuevo primero), `visto` y `vistos`. Solo lee: no
    marca nada. Un día sin archivo es un día sin pasadas. Siempre `{"ok": …}`."""
    from telar import mundos

    dia = (dia or "").strip()
    if dia and not DIA.fullmatch(dia):
        return {"ok": False, "error": f"«{dia[:40]}» no es un día (AAAA-MM-DD)"}
    declarados = mundos.declarados(config)
    try:
        r = _declarado(config, clave)
        crudo = _leer_visto(r)
        visto, marcas = _marca(r, crudo), _marcas(config, r, crudo)
        dias = _dias(r)
        dia = dia or (dias[0] if dias else "")
        del_dia_, llegadas = _leer_dia_entero(_archivo(r, dia)) if dia else ([], {})
        crudas = [(p, _orden(p, llegadas)) for p in del_dia_]
    except (ErrorDePasada, OSError) as e:
        return {"ok": False, "error": str(e)}
    lista = _con_sin_ver(config, r, crudas, declarados, _ya_visto(visto, marcas, dias[0] if dias else ""), ctx)
    return {"ok": True, "clave": clave, "nombre": r.nombre or clave, "esquema": r.pasadas, "dia": dia, "dias": dias,
            "visto": visto, "vistos": marcas, "pasadas": lista}


# ── desde cualquier máquina: allá si vive en otra ────────────────────────────

def _alla(config, clave: str):
    """La máquina del bus donde vive el resultado, si es otra; "" si es esta (o no hay bus)."""
    from telar import bus as mod_bus
    from telar import resultados

    r = resultados.declarado(config, clave)
    if r is not None and r.en and mod_bus.hay_bus(config) and r.en != mod_bus.maquina(config):
        return r.en
    return ""


def _pedir(config, maquina: str, verbo: str, datos: dict, espera: float) -> dict:
    """A la máquina donde vive. Si no responde, se dice (el error de `bus.pedir` la nombra) y aquí no se hace nada."""
    from telar import bus as mod_bus

    return {**mod_bus.pedir(config, maquina, verbo, datos, espera=espera), "desde": maquina}


def _con_lo_de_aqui(config, ctx, r: dict) -> dict:
    """Lo que leyó la otra máquina, con las decisiones como están en esta si aquí hay algo más nuevo: lo que la persona
    acaba de contestar está primero donde lo contestó."""
    from telar import pasadas_decisiones

    if not isinstance(r.get("pasadas"), list):
        return r
    return {**r, "pasadas": pasadas_decisiones.resolver(ctx or SimpleNamespace(config=config), r["pasadas"])}


def agregar(config, clave: str, pasadas: list, *, saltar_repetidas: bool = False, nombres: list | None = None, ctx=None) -> dict:
    maquina = _alla(config, clave)
    if maquina:
        return _pedir(config, maquina, "resultado-agregar", {"clave": clave, "pasadas": pasadas,
                                                              "saltar_repetidas": saltar_repetidas, "nombres": nombres}, ESPERA_AGREGAR)
    return {**agregar_local(config, clave, pasadas, saltar_repetidas=saltar_repetidas, nombres=nombres, ctx=ctx), "desde": "aquí"}


def marcar_visto(config, clave: str, id_: str = "", mundo: str = "") -> dict:
    maquina = _alla(config, clave)
    if maquina:
        return _pedir(config, maquina, "resultado-visto", {"clave": clave, "id": id_, **({"mundo": mundo} if mundo else {})}, 15)
    return {**marcar_visto_local(config, clave, id_, mundo), "desde": "aquí"}


def sin_ver(config, clave: str, *, ctx=None) -> dict:
    """Lo sin ver, de la máquina donde vive: allá se clasifica, con su configuración y sus tareas."""
    maquina = _alla(config, clave)
    if maquina:
        return _con_lo_de_aqui(config, ctx, _pedir(config, maquina, "resultado-sin-ver", {"clave": clave}, 15))
    return {**sin_ver_local(config, clave, ctx=ctx), "desde": "aquí"}


def del_dia(config, clave: str, dia: str = "", *, ctx=None) -> dict:
    """Las pasadas de un día, de la máquina donde vive: allá se clasifica, como lo sin ver."""
    maquina = _alla(config, clave)
    if maquina:
        return _con_lo_de_aqui(config, ctx, _pedir(config, maquina, "resultado-pasadas", {"clave": clave, **({"dia": dia} if dia else {})}, 15))
    return {**del_dia_local(config, clave, dia, ctx=ctx), "desde": "aquí"}


def leer_jsonl(texto: str) -> tuple[list, list[str], list[str]]:
    """Las pasadas de un archivo con una por línea (las líneas vacías no cuentan): (las pasadas, el nombre de cada una
    para un error, «línea 3», y lo que no se pudo leer, con su línea)."""
    pasadas, nombres, errores = [], [], []
    for n, linea in enumerate(texto.splitlines(), 1):
        if not linea.strip():
            continue
        try:
            pasadas.append(json.loads(linea))
            nombres.append(f"línea {n}")
        except ValueError as e:
            errores.append(f"línea {n}: no es JSON ({e})")
    return pasadas, nombres, errores
