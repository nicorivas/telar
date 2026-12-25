"""Las cadenas de mensajes entre hilos, y sus frenos.

Los hilos de una misma persona se escriben sin pedirle permiso. **Eso no necesita tope por autoridad**: ningún mensaje
da permisos, y lo que necesita a la persona (lo que sale a otras personas, lo irreversible) la necesita igual en el
primer mensaje de una cadena que en el número 50. Lo que se frena es el costo, medido por si hay avance:

    bucle         idas y vueltas entre los mismos dos hilos sin ningún avance: `RONDAS` (una ronda, dos mensajes)
    presupuesto   lo más larga que puede ser una cadena, aunque avance: `PRESUPUESTO` mensajes
    hora          lo que manda un hilo en una hora: `POR_HORA`. Una cadena cuenta su largo, no su ancho: diez hilos que le
                  escriben a otros diez cada uno no la alargan, y un programa que manda en un bucle tampoco. Eso lo ve este

Los tres se cambian en `[mensaje]` (docs/configuracion.md). Un aviso (`--modo aviso`) no despierta a nadie, así que no
sostiene un bucle: no suma a las rondas, y de los tres solo lo frena el de la hora.

**Una cadena** empieza cuando un hilo le escribe a otro sin venir de otro mensaje (la persona le habló, o pasó
`VENTANA` sin que le llegara nada) y sigue con cada mensaje que sale de uno que llegó. Viaja en el mensaje:

    "cadena": {"id": "…", "empezo": "Faro", "desde": "…", "n": 14,
               "par": {"entre": ["Faro", "Molino"], "vueltas": 2, "hora": "…", "reinicio": "…", "vistos": {…}}}

**El avance** (`avance`) es algo que se puede comprobar en el disco, de cualquiera de los dos hilos, desde la última vez
que se miró: algo de telar que cambió ese hilo (una tarea, una pregunta, el estado de un proyecto, un documento) o la
persona sobre eso mismo, un commit en la carpeta donde trabaja, o un archivo suyo sin commitear. Con avance, las vueltas
del par vuelven a cero. También cuando la persona le habla a cualquiera de los dos. Lo que un hilo dice que hizo no
cuenta, ni un encargo que se cierra: eso también son mensajes.

Cada máquina mira a los hilos que viven en ella: lo del otro lo mira la suya cuando él contesta.

    <estado>/casillas/<ficha>/cadena.estado    la cadena en que está un hilo, y la cuenta con cada otro
    <estado>/casillas/<ficha>/persona.estado   la última vez que la persona le habló, y la última que le escribió
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timedelta
from pathlib import Path

#: cuántas idas y vueltas entre dos hilos, sin avance, antes de cortar
RONDAS = 6
#: cuántos mensajes puede tener una cadena, aunque avance
PRESUPUESTO = 200
#: cuántos mensajes manda un hilo en una hora
POR_HORA = 120
#: pasado esto sin mensajes (segundos), lo que un hilo mande ya no es de esa cadena, y la cuenta de un par empieza de nuevo
VENTANA = 2 * 3600
#: cuánto se espera a cada pregunta a git (segundos): un freno no puede demorar un mensaje
PLAZO_GIT = 5
#: las colecciones de telar.cambios que son trabajo. No están los mensajes, los hilos ni los encargos (son la
#: conversación misma), ni los resultados (lo que un agente dice que hizo)
TRABAJO = ("tareas", "proyectos", "perfiles", "pregunta", "preguntas", "archivos")
#: cuántas cadenas cortadas recuerda un hilo haber avisado
AVISADAS = 20


def topes(config) -> tuple[int, int, int]:
    """(rondas, presupuesto, por hora) de esta configuración."""
    return (int(getattr(config, "mensaje_rondas", RONDAS)), int(getattr(config, "mensaje_presupuesto", PRESUPUESTO)),
            int(getattr(config, "mensaje_por_hora", POR_HORA)))


# ── el reloj y los archivos ─────────────────────────────────────────────────────


def ahora() -> datetime:
    """La hora, con su zona: viaja a otras máquinas y se compara con lo que ellas anotaron."""
    return datetime.now().astimezone()


def _momento(texto) -> datetime | None:
    try:
        m = datetime.fromisoformat(str(texto))
    except ValueError:
        return None
    return m if m.tzinfo else m.astimezone()


def _archivo(config, hilo: str, nombre: str) -> Path:
    from telar import casilla

    return casilla.carpeta(config, hilo) / nombre


def _leer(config, hilo: str) -> dict:
    try:
        d = json.loads(_archivo(config, hilo, "cadena.estado").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        d = None
    d = d if isinstance(d, dict) else {}
    # el de un telar de antes ({saltos, hora}) no tiene nada de esto: empieza de nuevo
    return {"ultima": d.get("ultima") if isinstance(d.get("ultima"), dict) else None,
            "de": d["de"] if isinstance(d.get("de"), dict) else {},
            "pares": d["pares"] if isinstance(d.get("pares"), dict) else {},
            "avisadas": d["avisadas"] if isinstance(d.get("avisadas"), list) else []}


def _cambiar(config, hilo: str, cambio) -> None:
    """Relee lo del hilo, se lo pasa a `cambio` y lo guarda, con candado. No poder guardarlo no detiene un mensaje."""
    from telar.estado import _candado

    f = _archivo(config, hilo, "cadena.estado")
    try:
        with _candado(f.with_suffix(".lock")):
            d = _leer(config, hilo)
            cambio(d)
            d["de"] = {k: v for k, v in d["de"].items() if _vigente(v)}
            d["pares"] = {k: v for k, v in d["pares"].items() if _vigente(v)}
            tmp = f.with_name(f".cadena.{os.getpid()}.tmp")
            tmp.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
            os.replace(tmp, f)
    except OSError:
        pass


def _vigente(d) -> bool:
    hora = _momento(d.get("hora")) if isinstance(d, dict) else None
    return hora is not None and ahora() - hora <= timedelta(seconds=VENTANA)


# ── la persona ──────────────────────────────────────────────────────────────────


def hablo(config, hilo: str, *, escribio: bool = True) -> None:
    """La persona le habló a `hilo` ahora (un mensaje suyo, no el «↯»): lo que mande desde aquí empieza otra cadena, y
    su cuenta con cada otro hilo vuelve a cero. Sin `escribio`, el turno lo abrió ella o algo por ella (un `/compact`, un
    aviso de telar en su terminal), pero no le escribió nada: cuenta para las cadenas y no para `cuando_escribio`."""
    f = _archivo(config, hilo, "persona.estado")
    hora = ahora().isoformat()
    antes = "" if escribio else (cuando_escribio(config, hilo) or "")
    try:
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(json.dumps({"hora": hora, "escribio": hora if escribio else str(antes and antes.isoformat())}), encoding="utf-8")
    except OSError:
        pass
    if _archivo(config, hilo, "cadena.estado").exists():
        _cambiar(config, hilo, lambda d: d.update(ultima=None, de={}, avisadas=[]))


def cuando_hablo(config, hilo: str) -> datetime | None:
    try:
        return _momento(json.loads(_archivo(config, hilo, "persona.estado").read_text(encoding="utf-8"))["hora"])
    except (OSError, ValueError, KeyError, TypeError):
        return None


def cuando_escribio(config, hilo: str) -> datetime | None:
    """La última vez que la persona le escribió algo a `hilo`: en su terminal, o con un mensaje. None si no se sabe (lo
    anotado por un telar de antes no lo distingue)."""
    try:
        return _momento(json.loads(_archivo(config, hilo, "persona.estado").read_text(encoding="utf-8")).get("escribio"))
    except (OSError, ValueError, AttributeError, TypeError):
        return None


# ── mandar y recibir ────────────────────────────────────────────────────────────


def siguiente(config, hilo: str, para: str, despierta: bool = True) -> dict:
    """La cadena que lleva un mensaje de `hilo` a `para` si sale ahora. No guarda nada: `anotar`, si salió.

    Sigue la del último mensaje que le llegó de `para` y todavía no le contesta; si no hay, la del último que le llegó de
    cualquiera; si tampoco, empieza una."""
    from telar import casilla

    cuando = ahora()
    d = _leer(config, hilo)
    base = next((c for c in (d["de"].get(para), d["ultima"]) if _vigente(c)), None) \
        or {"id": casilla.nuevo_id(), "empezo": hilo, "desde": cuando.isoformat(timespec="seconds"), "n": 0}
    par = _par(config, hilo, para, d["pares"].get(para), cuando)
    par["vueltas"] += 1 if despierta else 0
    return {**{k: base.get(k) for k in ("id", "empezo", "desde")}, "n": _entero(base.get("n")) + 1, "par": par}


def _par(config, hilo: str, para: str, antes: dict | None, cuando: datetime) -> dict:
    """La cuenta entre dos hilos, al día: la de antes, o en cero si hubo avance, si la persona le habló a uno de los dos
    o si pasó `VENTANA`."""
    nuevo = {"entre": sorted((hilo, para)), "vueltas": 0, "hora": cuando.isoformat(), "reinicio": cuando.isoformat(),
             "vistos": {hilo: cuando.isoformat(), para: cuando.isoformat()}}
    reinicio = _momento((antes or {}).get("reinicio"))
    if not _vigente(antes) or reinicio is None:
        return nuevo
    if any(h and h > reinicio for h in (cuando_hablo(config, hilo), cuando_hablo(config, para))):
        return nuevo
    vistos = dict(antes["vistos"]) if isinstance(antes.get("vistos"), dict) else {}
    hubo = ""
    for quien in (hilo, para):
        carpeta, propia, aqui = lugar(config, quien)
        if not aqui:
            continue  # vive en otra máquina: allá se mira cuando él conteste
        hubo = hubo or avance(config, quien, _momento(vistos.get(quien)) or reinicio, carpeta, propia)
        vistos[quien] = cuando.isoformat()
    if hubo:
        return {**nuevo, "vistos": {**nuevo["vistos"], **vistos}, "avance": hubo}
    return {**nuevo, "vueltas": _entero(antes.get("vueltas")), "reinicio": antes["reinicio"], "vistos": vistos,
            **({"avance": antes["avance"]} if antes.get("avance") else {})}


def _entero(x) -> int:
    try:
        return int(x or 0)
    except (TypeError, ValueError):
        return 0


def corte(config, cadena: dict, *, despierta: bool, esta_hora: int, hilo: str) -> tuple[str, str]:
    """(cuál de los frenos corta este mensaje, por qué, en palabras); ("", "") si ninguno."""
    rondas, presupuesto, por_hora = topes(config)
    par = cadena["par"]
    if despierta and par["vueltas"] > 2 * rondas:
        a, b = par["entre"]
        return "bucle", (f"{rondas} idas y vueltas entre «{a}» y «{b}» sin ningún avance: ni un commit, ni un archivo suyo, "
                         "ni una tarea o una pregunta que cambie")
    if despierta and cadena["n"] > presupuesto:
        return "presupuesto", f"la cadena llegó a su presupuesto, {presupuesto} mensajes"
    if esta_hora >= por_hora:
        return "hora", f"«{hilo}» ya mandó {por_hora} mensajes en una hora"
    return "", ""


def anotar(config, hilo: str, para: str, cadena: dict) -> None:
    """Que `hilo` le mandó a `para` un mensaje con esa cadena."""
    def cambio(d):
        d["pares"][para] = cadena["par"]
        if d["de"].pop(para, None) is None and not _vigente(d["ultima"]):
            # la empezó él: lo demás que mande sin que le llegue nada es de la misma
            d["ultima"] = {**{k: cadena[k] for k in ("id", "empezo", "desde")}, "n": cadena["n"] - 1, "hora": ahora().isoformat()}

    _cambiar(config, hilo, cambio)


def recibir(config, hilo: str, mensajes: list[dict], *, escribio: bool = False) -> None:
    """Lo que traen los mensajes que entraron a la conversación de `hilo`: en qué cadena queda, y su cuenta con cada
    uno. Si la persona escribió en ese turno (`escribio`, o uno de los mensajes es suyo), lo que haga viene de ella y no
    de ellos: no queda en la cadena de ninguno."""
    traen = [m for m in mensajes if isinstance(m.get("cadena"), dict) and m["cadena"].get("id")]
    suyo = any(m.get("tipo") == "persona" for m in mensajes)
    if suyo:
        hablo(config, hilo)
    suyo = suyo or escribio
    if not traen:
        return
    hora = ahora().isoformat()

    def cambio(d):
        for m in traen:
            if m["cadena"].get("reanudada"):
                # la persona la reanudó: lo que quedaba aquí de esa cadena, con su cuenta vieja, ya no vale
                cid = m["cadena"]["id"]
                d["de"] = {k: v for k, v in d["de"].items() if v.get("id") != cid}
                d["ultima"] = None if (d["ultima"] or {}).get("id") == cid else d["ultima"]
                d["avisadas"] = [x for x in d["avisadas"] if x != cid]
        mayor = None
        for m in traen:
            c = m["cadena"]
            esta = {"id": c["id"], "empezo": c.get("empezo") or "", "desde": c.get("desde") or "", "n": _entero(c.get("n")),
                    "hora": hora}
            if not suyo:
                d["de"][str(m.get("de") or "")] = esta
                mayor = esta if mayor is None or esta["n"] >= mayor["n"] else mayor
            par = c.get("par")
            entre = par.get("entre") if isinstance(par, dict) else None
            if isinstance(entre, list) and hilo in entre and (otro := next((x for x in entre if x != hilo), "")):
                d["pares"][otro] = _juntar(d["pares"].get(otro), par)
        d["ultima"] = mayor or d["ultima"]

    _cambiar(config, hilo, cambio)


def _juntar(mio, suyo: dict) -> dict:
    """La cuenta de un par según los dos lados: manda la que volvió a cero más tarde; si es la misma, la mayor."""
    if not _vigente(mio):
        return suyo
    a, b = _momento(mio.get("reinicio")), _momento(suyo.get("reinicio"))
    if b is None or (a is not None and a > b):
        return mio
    if a is None or b > a or _entero(suyo.get("vueltas")) >= _entero(mio.get("vueltas")):
        return suyo
    return mio


def reanudada(cadena: dict) -> dict:
    """La cadena de un mensaje retenido cuando la persona la reanuda: la misma, con las dos cuentas en cero."""
    hora = ahora().isoformat()
    par = cadena.get("par") if isinstance(cadena.get("par"), dict) else {}
    vistos = {x: hora for x in par.get("entre") or []}
    return {**cadena, "n": 0, "reanudada": hora,
            "par": {**par, "vueltas": 0, "hora": hora, "reinicio": hora, "vistos": vistos}}


def avisada(config, hilo: str, cid: str) -> bool:
    """¿Ya se le avisó a quien empezó la cadena `cid` que `hilo` quedó cortado en ella? La primera vez, no, y queda
    anotado: reintentar no le vuelve a avisar."""
    ya = cid in _leer(config, hilo)["avisadas"]
    if not ya:
        _cambiar(config, hilo, lambda d: d.update(avisadas=[*d["avisadas"], cid][-AVISADAS:]))
    return ya


# ── el avance ───────────────────────────────────────────────────────────────────


def lugar(config, hilo: str) -> tuple[str, bool, bool]:
    """(la carpeta donde trabaja, si es un worktree solo suyo, si vive en esta máquina). La carpeta, "" si no se sabe."""
    from telar import agentes, estado

    try:
        est = estado.abrir(config)
        if hilo in est.remotos():
            return "", False, False
        rama = est.ramas().get(hilo) or {}
        ruta = rama.get("ruta") or est.vinculos().get(hilo, "")
        if not ruta:
            ruta = next((str(a.carpeta) for a in agentes.descubrir(config) if a.nombre == hilo), "")
    except Exception:  # noqa: BLE001 - sin estado legible no se sabe dónde trabaja: queda lo que diga telar.cambios
        return "", False, True
    if not ruta:
        return "", False, True
    carpeta = Path(ruta) if Path(ruta).is_absolute() else Path(config.raiz) / ruta
    return (str(carpeta) if carpeta.is_dir() else ""), bool(rama.get("ruta")), True


def avance(config, hilo: str, desde: datetime, carpeta: str = "", propia: bool = False) -> str:
    """Qué avanzó `hilo` después de `desde`, en palabras; "" si nada que se pueda comprobar.

    `propia`: la carpeta es un worktree solo suyo. En una compartida, un commit o un archivo puede ser de otro y no hay
    cómo saberlo: se cuentan los de su carpeta, no los del resto del repositorio. Si su carpeta es la raíz de un
    repositorio compartido, los archivos sin commitear no se miran."""
    return _cambio(config, hilo, desde) or (_en_git(Path(carpeta), desde, propia) if carpeta else "")


def _cambio(config, hilo: str, desde: datetime) -> str:
    """Lo que cambió ese hilo en telar (telar.cambios, que anota quién), o la persona sobre algo que él había tocado: la
    decisión que planteó y ella contestó."""
    from telar import cambios

    for coleccion in TRABAJO:
        for f in sorted(cambios.carpeta(config).glob(f"{coleccion}*.jsonl")):
            if f.name.partition("@")[0].removesuffix(".jsonl") != coleccion:
                continue
            try:
                if f.stat().st_mtime < desde.timestamp():
                    continue  # nada nuevo ahí
            except OSError:
                continue
            suyas = set()
            for c in cambios._leer(f):
                quien, direccion = c.get("quien"), c.get("direccion") or ""
                if quien == f"hilo:{hilo}":
                    suyas.add(direccion)
                elif quien != "persona" or not direccion or direccion not in suyas:
                    continue
                cuando = _momento(c.get("cuando"))
                if cuando and cuando > desde:
                    return f"cambió {direccion or coleccion}"
    return ""


def _en_git(carpeta: Path, desde: datetime, propia: bool) -> str:
    from telar.git import _git

    r = _git(carpeta, "rev-parse", "--show-toplevel", timeout=PLAZO_GIT)
    if r.returncode != 0:
        return ""
    arriba = Path(r.stdout.strip())
    entera = propia or arriba == carpeta.resolve()
    donde = () if entera else ("--", ".")
    segundo = int(desde.timestamp())
    # la fecha de un commit va en segundos: uno del mismo segundo no se cuenta
    r = _git(carpeta, "log", "-1", f"--since=@{segundo}", "--format=%ct %h", *donde, timeout=PLAZO_GIT)
    fecha, _, corto = r.stdout.strip().partition(" ")
    if r.returncode == 0 and fecha.isdigit() and int(fecha) > segundo:
        return f"commit {corto}"
    if entera and not propia:
        return ""
    r = _git(carpeta, "status", "--porcelain", "-z", "--no-renames", *donde, timeout=PLAZO_GIT)
    for linea in r.stdout.split("\0") if r.returncode == 0 else ():
        try:
            if linea[3:] and (arriba / linea[3:]).stat().st_mtime > desde.timestamp():
                return f"cambió {linea[3:]}"
        except OSError:
            continue  # borrado: no tiene fecha
    return ""


# ── contarla ────────────────────────────────────────────────────────────────────


#: cuántos de los últimos mensajes trae el resumen de una cadena cortada, y cuánto de cada uno
ULTIMOS, LARGO = 6, 160


def _corto(texto, largo: int = LARGO) -> str:
    plano = " ".join(str(texto or "").split())
    return plano if len(plano) <= largo else plano[:largo - 1] + "…"


def aviso_de_corte(m: dict, registro: list[dict]) -> str:
    """Lo que le llega al hilo que empezó una cadena cuando se corta en `m`: con quién era, por qué, cómo iba (de los
    mensajes de `registro` que son de ella) y qué puede hacer."""
    c = m["cadena"]
    suyos = {x["id"]: x for x in registro if x.get("de") != "telar" and isinstance(x.get("cadena"), dict)
             and x["cadena"].get("id") == c["id"] and x.get("id") != m["id"]}
    lista = [*suyos.values(), {**m, "estado": "retenido"}]
    con = [x for x in dict.fromkeys(q for y in lista for q in (y.get("de"), y.get("para"))) if x and x != c["empezo"]]
    quienes = ", ".join(f"«{x}»" for x in con[:-1]) + (" y " if len(con) > 1 else "") + (f"«{con[-1]}»" if con else "")
    lineas = [f"tu cadena con {quienes} se cortó: {m.get('motivo', '')}.", "",
              f"Van {max(_entero(c.get('n')), len(lista))} mensajes desde el {str(c.get('desde') or '')[:16].replace('T', ' ')}. Los últimos:"]
    for x in lista[-ULTIMOS:]:
        marca = "⏸ sin entregar: " if x is lista[-1] else ""
        lineas.append(f"- {str(x.get('creado', ''))[11:16]} «{x.get('de')}» → «{x.get('para')}»: {marca}{_corto(x.get('texto'))}")
    sale = {"bucle": "Si lo que falta es hacer algo, que lo haga a quien le toca: con un avance comprobable la cuenta "
                     "vuelve a cero sola.",
            "presupuesto": "No vuelve a andar sola: la reanuda tu persona, o empieza otra cuando ella te hable.",
            }.get(str(m.get("corte")), "Baja sola en una hora: junta lo que haya que decir en menos mensajes.")
    lineas += ["", f"La empezaste tú, así que tienes el contexto: mira si ya está resuelto y ciérralo. {sale} Si lo que la "
               "detiene es una decisión de tu persona, plantéasela como decisión. A ella ya le aparece como aviso, con "
               "«reanudarla». Este mensaje es de telar: no se contesta."]
    return "\n".join(lineas)


def retomada(m: dict, lista: list[dict]) -> bool:
    """¿Siguió la conversación después de este retenido? (`lista`: el registro, del más viejo al más nuevo.) Quien lo
    mandó le volvió a escribir al mismo, y salió."""
    despues = False
    for x in lista:
        if x.get("id") == m.get("id"):
            despues = True
        elif despues and x.get("estado") == "enviado" and (x.get("de"), x.get("para")) == (m.get("de"), m.get("para")):
            return True
    return False
