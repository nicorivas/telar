"""Las decisiones como las ve telar: todas las de los repositorios, una como objeto (`pregunta:<repo>/<id>`), la lista
y las que esperan a la persona (`telar esperas`)."""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from pathlib import Path
from urllib.parse import unquote

from telar.servicios import ErrorDeServicio

from . import archivo as A
from . import repos as R

#: la clase de sus esperas. No es «pregunta»: esa es la de un hilo que pregunta en vivo (el clic va al hilo y la cuenta
#: otro grupo).
CLASE = "decide"
TIPO = "pregunta"
#: hasta cuándo se contesta una, si no lo dice quien la plantea
DIAS = 7
FEEDBACK = A.FEEDBACK
#: el orden de una lista: lo abierto primero, lo urgente primero
_ORDEN_ESTADO = {e: i for i, e in enumerate(("abierta", "respondida", "anotada", "caducada", "retirada"))}
#: por qué la retira la persona, para elegirlo sin escribir (el primero, si la resolvió conversando); también vale un texto
YA_NO_APLICA = ("la resolví en la conversación", "ya no aplica")
#: cuántos días se muestran las que se cerraron
DIAS_CERRADAS = 7
_ORDEN_URGENCIA = {"alta": 0, "media": 1, "baja": 2}
_FECHA = re.compile(r"^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?")
_ESCAPAR = re.compile(r"[%@\s`'\"<>()\[\]{},;]")
_DIRECCION = re.compile(r"[a-z][a-z0-9-]*:\S+")


def escapar(ident: str) -> str:
    """Lo que un id no puede llevar tal cual en una dirección de telar, escapado como en una URL."""
    return _ESCAPAR.sub(lambda m: "".join(f"%{b:02X}" for b in m.group().encode()), ident)


@dataclass
class Leida:
    repo: R.Repo
    p: A.Pregunta
    #: lo que calzó el glob de su carpeta («ventas» en agentes/*/preguntas); "" en una carpeta fija
    prefijo: str = ""
    #: la raíz de telar, para decir la dirección de sus archivos
    raiz: Path | None = None

    @property
    def nombre(self) -> str:
        return self.p.campos.get("id") or self.p.ruta.stem

    @property
    def id(self) -> str:
        return "/".join(x for x in (self.repo.nombre, self.prefijo, self.nombre) if x)

    @property
    def direccion(self) -> str:
        return f"{TIPO}:{escapar(self.id)}"

    @property
    def relativa(self) -> str:
        """Su archivo, relativo a donde vive: su repositorio, o la raíz si el repositorio no declara preguntas."""
        return os.path.relpath(self.p.ruta, self.repo.base)

    @property
    def ruta_repo(self) -> Path:
        """El repositorio del que es (para las rutas de `toca`): el suyo; si se guarda en la raíz, el que dice su
        encabezado (`repo:`), o el de `[repos]` con su nombre."""
        dicho = self.p.campos.get("repo", "").strip()
        return Path(dicho) if self.repo.prestada and dicho.startswith("/") else self.repo.ruta


def todas(config, fallas: list | None = None) -> list:
    """Las decisiones de todos los repositorios que las declaran. Lo que no se pudo leer va a `fallas`."""
    fallas = fallas if fallas is not None else []
    salida, ids = [], set()
    if not getattr(config, "raiz", None):
        return []  # sin raíz no hay repositorios que mirar
    todos = R.repos(config)
    for repo in R.con_preguntas(todos, fallas):
        for carpeta, prefijo in R.carpetas(repo):
            for ruta in sorted(carpeta.glob("*.md")):
                if ruta.name.lower() in ("readme.md", "index.md") or ruta.name.startswith("."):
                    continue
                try:
                    p = A.leer(ruta)
                except (OSError, UnicodeDecodeError, A.ErrorDeFormato) as e:
                    fallas.append(f"{repo.nombre}: {e}")
                    continue
                x = Leida(repo, p, prefijo, todos[0].ruta)
                if x.id in ids:
                    fallas.append(f"{repo.nombre}: {x.relativa}: otra decisión ya tiene el id {x.id}; esta no se lee")
                    continue
                ids.add(x.id)
                fallas.extend(f"{repo.nombre}: {f}" for f in p.fallas)
                salida.append(x)
    return salida


def buscar(lista: list, ident: str, aproximado: bool = False) -> Leida:
    """Una por su id: `<repo>/<nombre>`, o solo el nombre si no se repite (y, `aproximado`, un pedazo del nombre que
    sea de una sola). 404 si no está; 409 si el nombre solo está en dos repositorios."""
    ident = re.sub(r"^pregunta:", "", ident.strip())
    if not ident:
        raise ErrorDeServicio("¿cuál? `<repo>/<nombre>` (telar decisiones)", 422)
    exacta = [x for x in lista if x.id == ident]
    if exacta:
        return exacta[0]
    sola = [x for x in lista if x.id.split("/", 1)[1] == ident]
    if not sola and "/" not in ident:  # el nombre solo, sin el repositorio ni el agente
        sola = [x for x in lista if x.nombre == ident]
    if not sola and aproximado and "/" not in ident:
        sola = [x for x in lista if ident in x.nombre]
    if len(sola) == 1:
        return sola[0]
    if len(sola) > 1:
        raise ErrorDeServicio(f"«{ident}» puede ser {len(sola)}: {', '.join(x.id for x in sola)}", 409)
    raise ErrorDeServicio(f"no hay una decisión «{ident}» (telar decisiones --todas)", 404)


# ── lo que se deduce de una ─────────────────────────────────────────────────────────

def vence(p: A.Pregunta) -> date | None:
    d = A.momento_vence(p.campos.get("vence", ""))
    return d.date() if d else None


def momento(hoy) -> datetime:
    """El momento contra el que se mira si venció: `hoy` si trae hora; hoy de verdad, ahora; otro día, su comienzo
    (las pruebas y `--hoy`)."""
    if isinstance(hoy, datetime):
        return hoy
    return datetime.now() if hoy == date.today() else datetime.combine(hoy, time.min)


def vencida(p: A.Pregunta, hoy) -> bool:
    """Venció sin respuesta: abierta y ya pasó su `vence` (una fecha sola vale todo ese día; con hora, hasta esa
    hora)."""
    v = A.momento_vence(p.campos.get("vence", ""))
    return p.estado == "abierta" and v is not None and v < momento(hoy)


def responde(x: Leida) -> list:
    """Quién la contesta: la suya, o la de su repositorio. Vacío: cualquiera."""
    return R.lista_de(x.p.campos.get("responde")) or list(x.repo.responde)


def la_contesta(x: Leida, quien: str) -> bool:
    """Si la contesta `quien`: una persona (vacío o `*`: cualquiera), o un hilo (`hilo:<X>`) solo si la pregunta o su
    repositorio lo nombran. Una pregunta es para la persona: un agente no la contesta por ella."""
    quienes = [q.lower() for q in responde(x)]
    if quien.lower().startswith("hilo:"):
        return quien.lower() in quienes
    return not quienes or "*" in quienes or quien.lower() in quienes


def se_contesta(x: Leida, hoy) -> bool:
    return x.p.estado == "abierta" and not vencida(x.p, hoy)


def desde(p: A.Pregunta) -> str:
    """Desde cuándo espera: la línea `[creada]` de su historia, o `creada:`, o el día del archivo."""
    for linea in p.historia:
        if "[creada]" in linea:
            m = _FECHA.match(linea)
            if m:
                return m.group(1) + (f"T{m.group(2).zfill(5)}:00" if m.group(2) else "")
    m = _FECHA.match(p.campos.get("creada", ""))
    if m:
        return m.group(1)
    try:
        return datetime.fromtimestamp(p.ruta.stat().st_mtime).strftime("%Y-%m-%d")
    except OSError:
        return ""


def es_persona(quien: str) -> bool:
    """Si ese autor es la persona y no un hilo, un agente, un periódico ni telar solo."""
    return bool(quien) and quien != "telar" and ":" not in quien


def planteada(p: A.Pregunta) -> datetime | None:
    """Cuándo se planteó por última vez (`[creada]` o `[replanteada]`); con el día solo, al terminar ese día: lo que pasó
    después de eso, pasó después de plantearla seguro. None si no lo dice."""
    for linea in reversed(p.historia):
        if ("[creada]" in linea or "[replanteada]" in linea) and (m := _FECHA.match(linea)):
            dia = date.fromisoformat(m.group(1))
            return datetime.combine(dia, time.fromisoformat(m.group(2).zfill(5)) if m.group(2) else time.max)
    return None


def cierre(x: Leida, hoy) -> dict | None:
    """Cómo se cerró una que ya no espera: `como` (`contestada` por la persona, `anotada` por un agente con lo que ella
    dijo, `retirada`, o `vencida`), `por` quién, `de_ella` (si fue la persona), `cuando` y lo que se dijo (`dicho`: la
    opción, el motivo). None si sigue abierta."""
    p, c = x.p, x.p.campos
    op = p.opcion(c.get("respuesta", ""))
    if vencida(p, hoy) or p.estado == "caducada":
        cuando = A.momento_vence(c.get("vence", ""))
        return {"como": "vencida", "por": "", "de_ella": False, "cuando": cuando, "dicho": "no se eligió nada"}
    if p.estado == "respondida":
        por = c.get("respondio", "")
        return {"como": "contestada", "por": por, "de_ella": es_persona(por), "cuando": _cuando(c.get("respondida", "")),
                "dicho": op.texto if op else p.secciones.get("respuesta", "")}
    if p.estado == "anotada":
        return {"como": "anotada", "por": c.get("anoto", ""), "de_ella": False, "cuando": _cuando(c.get("anotada", "")),
                "dicho": op.texto if op else ""}
    if p.estado == "retirada":
        linea = next((h.split("[retirada]", 1)[1].strip() for h in reversed(p.historia) if "[retirada]" in h), "")
        m = re.match(r"((?:hilo|agente|periodico):)?([^:]*)(?::\s+(.*))?$", linea)
        por = c.get("retiro", "") or ((m.group(1) or "") + m.group(2).strip() if m else "")
        return {"como": "retirada", "por": por, "de_ella": es_persona(por), "cuando": _cuando(c.get("retirada", "")),
                "dicho": (m.group(3) or "") if m else ""}
    return None


def dice_cierre(como: str, por: str, de_ella: bool) -> str:
    """Cómo se cerró, en una frase: «la contestaste», «la anotó hilo:Faro», «la retiró agente:gestion», «venció»."""
    if como == "vencida":
        return "venció"
    verbo = {"contestada": ("la contestaste", "la contestó"), "retirada": ("la retiraste", "la retiró")}.get(como)
    if verbo is None:
        return f"contestada en la conversación, la anotó {por}"
    return verbo[0] if de_ella else f"{verbo[1]} {por}"


def _cuando(texto: str) -> datetime | None:
    m = _FECHA.match(texto)
    return datetime.fromisoformat(f"{m.group(1)}T{(m.group(2) or '00:00').zfill(5)}") if m else None


def cerradas(lista: list, hoy, quien: str, dias: int = DIAS_CERRADAS) -> list:
    """Las que eran de `quien` y se cerraron en los últimos `dias`, la más reciente primero: su dirección, su asunto, su
    tarea y su `cierre`."""
    ahora = momento(hoy)
    desde_ = datetime.combine((ahora - timedelta(days=dias)).date(), time.min)
    salida = []
    for x in lista:
        if x.p.estado == "abierta" and not vencida(x.p, hoy) or not la_contesta(x, quien):
            continue
        c = cierre(x, hoy)
        if c is None or c["cuando"] is None or c["cuando"] < desde_:
            continue
        salida.append({"direccion": x.direccion, "titulo": x.p.campos.get("asunto") or x.p.ruta.stem, "tarea": tarea(x),
                       "de": x.p.campos.get("de", ""), **c, "dicho": " ".join(c["dicho"].split())[:300],
                       "cuando": c["cuando"].isoformat(timespec="minutes")})
    return sorted(salida, key=lambda d: (d["cuando"], d["direccion"]), reverse=True)


def direccion_de_archivo(ruta: Path, raiz: Path | None) -> str:
    """La dirección de un archivo: relativa a la raíz de telar si está debajo, si no, absoluta."""
    k = R.llave(ruta)
    if raiz and (k + os.sep).startswith(R.llave(raiz).rstrip(os.sep) + os.sep):
        return "archivo:" + escapar(os.path.relpath(k, R.llave(raiz)))
    return "archivo:" + escapar(k)


def destino(de: str) -> str:
    """A quién se le escribe con `telar mensaje`: `agente:x` → x, `hilo:x` tal cual, un nombre solo tal cual. "" si
    `de` es otra cosa."""
    de = de.strip()
    if de.startswith("agente:"):
        return unquote(de[len("agente:"):])
    if de.startswith("hilo:"):
        return de
    return "" if ":" in de else de


def enlaces(x: Leida) -> list:
    """Quién preguntó, lo que toca (una dirección tal cual; una ruta, como archivo de su repositorio) y su archivo."""
    salida = [tarea(x)] if tarea(x) else []
    de = x.p.campos.get("de", "").strip()
    if _DIRECCION.fullmatch(de):
        salida.append(de)
    for t in R.lista_de(x.p.campos.get("toca")):
        if _DIRECCION.fullmatch(t):
            salida.append(t)
        else:
            salida.append(direccion_de_archivo(x.ruta_repo / t, x.raiz))
    salida.append(direccion_de_archivo(x.p.ruta, x.raiz))
    return list(dict.fromkeys(salida))


def sobre(x: Leida) -> str:
    """De qué trata: su `sobre`, o la primera dirección de `toca`; "" si ninguna (telar pone la suya)."""
    dicho = x.p.campos.get("sobre", "").strip()
    if _DIRECCION.fullmatch(dicho):
        return dicho
    return next((t for t in R.lista_de(x.p.campos.get("toca")) if _DIRECCION.fullmatch(t)), "")


def tarea(x: Leida) -> str:
    """La dirección de la tarea de la que cuelga (`tarea:T84`, sin máquina); "" si es de las de antes, sin tarea."""
    m = re.fullmatch(r"(tarea:[^@\s]+)(?:@[\w-]+)?", x.p.campos.get("sobre", "").strip())
    return m.group(1) if m else ""


def motivos(x: Leida) -> list:
    """Por qué es de la persona: [{"id", "texto"}]."""
    return [{"id": m, "texto": A.MOTIVOS[m]} for m in x.p.motivos]


def nota(o: A.Opcion) -> str:
    """Lo que hará elegirla, para la forma común: la acción que corre, si nombra una."""
    return f"al elegirla, telar corre {o.accion}" if o.accion else ""


def comun(x: Leida) -> dict:
    """La forma común de una decisión de telar (docs/contratos.md, «telar esperas --json»): las opciones ({id, texto,
    nota}), la recomendada, si se contesta con texto, qué destraba, hasta cuándo y de qué trata."""
    p = x.p
    rec = p.campos.get("recomendada", "").strip()
    return {"opciones": [{"id": o.id, "texto": o.texto, "nota": nota(o), "cambia": o.cambia,
                          "irreversible": o.irreversible} for o in p.opciones],
            "recomendada": rec if p.opcion(rec) else "", "libre": True,
            "destraba": p.campos.get("destraba", "").strip(), "vence": A.vence_iso(p.campos.get("vence", "")),
            "sobre": sobre(x)}


def opciones(x: Leida) -> list:
    rec = x.p.campos.get("recomendada", "").strip()
    return [{"id": o.id, "texto": o.texto, "accion": o.accion, "recomendada": o.id == rec, "marcada": o.marcada,
             "cambia": o.cambia, "irreversible": o.irreversible,
             **({"no_corre": o.no_corre} if o.no_corre else {})} for o in x.p.opciones]


def _nombre_opcion(o: A.Opcion, rec: str) -> str:
    partes = [o.texto]
    if o.id == rec:
        partes.append("recomendada")
    if o.accion:
        partes.append(f"al elegirla, telar corre {o.accion}")
    return " · ".join(partes)


def _primer_parrafo(texto: str) -> str:
    return next((b.strip() for b in re.split(r"\n\s*\n", texto) if b.strip()), "")


# ── como objeto de telar ────────────────────────────────────────────────────────────

def objeto(x: Leida, hoy, quien: str) -> dict:
    """La pregunta como la da el `ver` de su tipo: título, estado, el resumen en markdown (resumen, opciones con lo que
    corre cada una, por qué, detalle, respuesta e historia), los campos, los enlaces, las acciones y la versión."""
    p, rec = x.p, x.p.campos.get("recomendada", "").strip()
    estado = "vencida" if vencida(p, hoy) else p.estado
    avisos = []
    if estado == "vencida":
        avisos.append(f"**Venció el {p.campos.get('vence')}** sin respuesta: ya no se contesta. La próxima pasada la deja "
                      "caducada, sin elegir nada, y despierta a quien la planteó para que la retire o la vuelva a plantear.")
    elif p.estado == "abierta" and not la_contesta(x, quien):
        avisos.append(f"La contesta {', '.join(responde(x))}.")
    for f in p.fallas:
        avisos.append(f"⚠ {f.split(': ', 1)[-1]}")
    partes = list(avisos)
    if p.secciones.get("resumen"):
        partes.append(p.secciones["resumen"])
    if p.motivos:
        partes.append("**Es de la persona porque** " + "; ".join(m["texto"] for m in motivos(x)) + ".")
    if p.campos.get("destraba", "").strip():
        partes.append(f"**Al contestarla:** {p.campos['destraba'].strip()}")
    if p.opciones:
        filas = []
        for o in p.opciones:
            extra = [f"`{o.id}`"]
            if o.id == rec:
                extra.append("recomendada")
            if o.accion:
                extra.append(f"al elegirla, telar corre `{o.accion}`")
            if o.no_corre:
                extra.append(o.no_corre)
            filas.append((f"- ✓ **{o.texto}** · " if o.marcada else f"- {o.texto} · ") + " · ".join(extra))
            if o.cambia:
                filas.append(f"  - cambia{', **y no se deshace**' if o.irreversible else ''}: {o.cambia}")
        partes.append("**Opciones**\n\n" + "\n".join(filas))
    for titulo, clave in (("Por qué", "por que"), ("Detalle", "detalle"), ("Respuesta", "respuesta")):
        if p.secciones.get(clave):
            partes.append(f"### {titulo}\n\n{p.secciones[clave]}")
    if p.material:
        partes.append("### Material\n\n" + "\n".join(f"- {m['direccion']}" + (f" · {m['texto']}" if m["texto"] else "")
                                                     for m in p.material))
    if p.historia:
        partes.append("### Historia\n\n" + "\n".join(f"- {h}" for h in p.historia))
    campos = {}
    for k, v in p.campos.items():
        if k in ("asunto", "estado", "id"):
            continue
        campos[k] = v
    if estado == "vencida":
        campos["vence"] = f"{p.campos.get('vence')} (vencida)"
    if not p.campos.get("responde") and x.repo.responde:
        campos["responde"] = ", ".join(x.repo.responde)
    campos["repo"] = x.repo.nombre
    campos["archivo"] = x.relativa
    if x.repo.prestada:
        campos["guardada"] = "en la raíz: su repositorio no declara preguntas"
    acciones = []
    if se_contesta(x, hoy) and la_contesta(x, quien):
        acciones.append({
            "nombre": "contestar",
            "descripcion": "elegir una opción (y, si quieres, unas palabras): queda en la historia de su tarea y despierta "
                           "a quien la planteó",
            "params": {"opcion": rec if p.opcion(rec) else "", "texto": ""},
            "opciones": {"opcion": [{"valor": o.id, "nombre": _nombre_opcion(o, rec)} for o in p.opciones]},
        })
    if p.estado in ("abierta", "caducada"):
        acciones.append({"nombre": "retirar", "params": {"motivo": ""},
                         "descripcion": "ya no aplica, o ya se resolvió: se cierra sin elegir ninguna opción, y quien la "
                                        "planteó lo sabe",
                         "opciones": {"motivo": [{"valor": m, "nombre": m} for m in YA_NO_APLICA]}})
        acciones.append({"nombre": "replantear", "params": {"vence": "", "dias": str(DIAS), "motivo": ""},
                         "descripcion": "volver a plantearla tal cual, con otra fecha (una que venció, o que está por vencer)"})
    acciones.append({"nombre": "feedback", "params": {"que": "", "texto": ""},
                     "descripcion": "lo que la persona le dice a quien la planteó, para que rija desde la próxima sesión",
                     "opciones": {"que": [{"valor": k, "nombre": v} for k, v in FEEDBACK.items()]}})
    return {"id": x.id, "titulo": p.campos.get("asunto") or p.ruta.stem, "estado": estado,
            "resumen": "\n\n".join(partes), "campos": campos, "enlaces": enlaces(x), "acciones": acciones,
            "version": p.version}


def espera(x: Leida) -> dict:
    """Una entre las esperas (`telar esperas`): lo justo para la fila, la forma común de una decisión
    arriba (`opciones`, `recomendada`, `libre`, `destraba`, `vence`, `sobre`), y en `campos` lo que necesita la ventana
    para contestarla sin releer (las secciones, las opciones con su acción y la versión; las opciones, la recomendada y
    el vencimiento también ahí, como los leía un telar anterior). `motivos`, `material` y `feedback`, lo del contexto;
    `sin_contexto`, si es de las de antes y no lo trae entero."""
    p = x.p
    resumen = _primer_parrafo(p.secciones.get("resumen", ""))
    return {
        "id": x.id, "clase": CLASE, "desde": desde(p), "titulo": p.campos.get("asunto") or p.ruta.stem,
        "resumen": resumen, "enlaces": enlaces(x), **comun(x),
        "campos": {
            "urgencia": A.normal(p.campos.get("urgencia", "")) or "", "vence": p.campos.get("vence", ""),
            "dura": d.isoformat() if (d := dura(p)) else "", "de": p.campos.get("de", ""), "repo": x.repo.nombre, "recomendada": p.campos.get("recomendada", ""),
            "responde": ", ".join(responde(x)), "version": p.version, "opciones": opciones(x),
            "motivos": motivos(x), "material": list(p.material), "feedback": feedback(p),
            "planteada": plantada.isoformat(timespec="seconds") if (plantada := planteada(p)) else "",
            **({"sin_contexto": True} if not (p.motivos and p.material and p.secciones.get("resumen")) else {}),
            "secciones": {"resumen": p.secciones.get("resumen", ""), "por_que": p.secciones.get("por que", ""),
                          "detalle": p.secciones.get("detalle", "")},
        },
    }


def esperando(lista: list, hoy, quien: str) -> list:
    """Las que esperan a `quien`: abiertas, sin vencer y que contesta."""
    return [espera(x) for x in ordenar(lista) if se_contesta(x, hoy) and la_contesta(x, quien)]


def editados(p: A.Pregunta) -> list:
    """Lo de su material que corrigió la persona, con su dirección de hoy: lo que dicen las líneas `[editada]` de su
    historia y sigue siendo material."""
    lineas = [h for h in p.historia if "[editada]" in h]
    return [m["direccion"] for m in p.material
            if any(re.search(rf" de {re.escape(m['direccion'])}(?: \(antes, |$)", h) for h in lineas)]


def feedback(p: A.Pregunta) -> list:
    """Lo que la persona dijo de cómo se planteó: las líneas `[feedback]` de su historia, sin la fecha."""
    return [h.split("[feedback]", 1)[1].strip() for h in p.historia if "[feedback]" in h]


def dura(p: A.Pregunta) -> date | None:
    """Su fecha dura: una de afuera que no se mueve, que declaró quien la plantea."""
    m = _FECHA.match(p.campos.get("dura", ""))
    try:
        return date.fromisoformat(m.group(1)) if m else None
    except ValueError:
        return None


def ordenar(lista: list) -> list:
    """En qué orden piden atención: la fecha dura más próxima, después la urgencia y después la que espera hace más. El
    mismo de la página (pagina/src/vistas/dashboard/urgencia.ts, `compararDecision`)."""
    def clave(x: Leida):
        return (_ORDEN_ESTADO.get(x.p.estado, 9), dura(x.p) or date.max,
                _ORDEN_URGENCIA.get(A.normal(x.p.campos.get("urgencia", "")), 1), desde(x.p) or "9", x.id)
    return sorted(lista, key=clave)


def texto_lista(lista: list, hoy) -> str:
    if not lista:
        return "ninguna decisión"
    filas = []
    for x in ordenar(lista):
        estado = "vencida" if vencida(x.p, hoy) else x.p.estado
        urg = A.normal(x.p.campos.get("urgencia", "")) or "-"
        filas.append(f"{estado:<11} {urg:<6} {x.p.campos.get('vence', '') or '-':<11} {x.direccion:<44} "
                     f"{x.p.campos.get('asunto', '')}")
    return "\n".join(filas)
