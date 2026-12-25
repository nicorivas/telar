"""Una casilla de un documento (`- [ ] …`) que pasa a ser una tarea con su archivo, junto a lo suyo
(telar.tareas_de_carpeta): la acción `a_archivo` de una tarea que vive en una casilla.

    telar objeto tarea:c-1a2b3c a_archivo --params '{"quien_la_tiene": "agente", "cierra_cuando": "el plano está en la carpeta"}'

**Qué pasa a dónde.** El texto de la casilla entero, con lo que cuelga de ella (las líneas sangradas de abajo), al contexto
de la tarea: ahí está la prueba de una hecha, y no se resume ni se pierde. El título es el mismo texto si cabe en una línea
(`LARGO`), y si no su primera oración. Quién la hace y cuándo vence, de sus marcas. De qué trata (`sobre`), la carpeta de su
documento. En el lugar de la casilla queda la línea del índice con el enlace, si sigue abierta; una hecha sale del
documento, porque el índice es de las abiertas. Los enlaces relativos se escriben desde la carpeta nueva.

**Lo que la casilla no sabe no se inventa**: quién la tiene, qué la cierra. Se puede decir al convertirla (`PARAMETROS`), y
lo que siga faltando lo dice la respuesta (`faltan`). Si el repositorio lo exige (`rige: true`), una abierta sin eso no pasa: es
un 422 que dice qué falta y cómo se pide (telar.servicios.exigir).

**Cerrarla al pasarla** (`como`, en una que no estaba marcada) es cerrar una tarea: un agente dice con qué se sabe, o por qué, en
`prueba` (telar.servicios.tipos.exigir_razon). La que ya estaba marcada `[x]` no se cierra aquí: su prueba es lo que decía.

**Las fechas.** Una casilla no dice cuándo nació ni cuándo se marcó. Sin decirlas, valen las del último cambio de esa línea
en git, que es lo más cerca que se puede saber, y la historia de la tarea dice que salieron de ahí.

**O todo o nada**: primero se escribe el archivo y después el documento; si el documento no se pudo escribir, el archivo se
borra.
"""

from __future__ import annotations

import json
import os
import re
import shlex
from datetime import date, datetime
from pathlib import Path

from telar import cambios, git, lectura, tareas_de_carpeta, vinetas
from telar.servicios import ErrorDeServicio
from telar.tipos import tarea as tipo

#: lo que se puede decir al convertirla, y para qué
PARAMETROS = {
    "titulo": "", "quien_la_tiene": "", "cierra_cuando": "", "dueno": "", "espera": "", "impedimento": "", "prioridad": "",
    "desde": "", "vence": "", "clase": "", "tamano": "", "creada": "", "cerrada": "", "como": "", "prueba": ""}
#: el título más largo: una línea que se lee de una vez
LARGO = 120

_ORACION = re.compile(r"(?<=[\w)»”\"\]%])[.;]\s+(?=[A-ZÁÉÍÓÚÑ¿¡«“\[(])")
_ENLACE = re.compile(r"(\]\()(?![a-zA-Z][\w+.-]*:|[/~<])([^)\s]+)")
_PRIORIDAD = re.compile(r"@(?:prioridad|priority)\(\s*[Pp]?([0-3])\s*\)", re.I)
_HECHA_EL = re.compile(r"@(?:hecha|hecho|done)\((\d{4}-\d{2}-\d{2})\)", re.I)
_ID = re.compile(r"\s*<!--\s*id:\s*[^\s<>]+?\s*-->", re.I)
#: lo que se escribe en el lugar del nombre cuando no hay quien la haga
_NADIE = {"", "none", "nadie", "sin dueño", "sin dueno", "~", "null"}


def titulo_de(texto: str) -> str:
    """El título de una casilla: su texto si cabe en `LARGO`, o su primera oración, cortada en una palabra si tampoco."""
    if len(texto) <= LARGO:
        return texto
    primera = _ORACION.split(texto, maxsplit=1)[0].strip()
    if len(primera) <= LARGO:
        return primera
    return primera[:LARGO - 1].rsplit(" ", 1)[0].rstrip(" ,;:(") + "…"


def _sangria(linea: str) -> int:
    return len(linea.expandtabs(4)) - len(linea.expandtabs(4).lstrip())


def lo_que_cuelga(lineas: list[str], i: int) -> tuple[list[int], bool]:
    """(las líneas de abajo que son parte de la casilla `i`, si además tiene casillas adentro). Lo que cuelga de una de esas
    es de ella, y se queda con ella."""
    base, suyas, hija, con_casillas, blancas = _sangria(lineas[i]), [], None, False, []
    for j in range(i + 1, len(lineas)):
        if not lineas[j].strip():
            blancas.append(j)
            continue
        s = _sangria(lineas[j])
        if s <= base:
            break
        if hija is not None and s > hija:
            blancas = []
            continue
        hija = None
        if vinetas._texto(lineas[j]) is not None:
            hija, con_casillas, blancas = s, True, []
            continue
        suyas += [*blancas, j]
        blancas = []
    return suyas, con_casillas


def _desde_tareas(texto: str, de: Path, a: Path) -> str:
    """El texto de un documento de la carpeta `de` con sus enlaces relativos escritos desde la carpeta `a`; un ancla, desde
    el documento (`de` es él)."""
    def otro(m: re.Match) -> str:
        ruta, almohadilla, ancla = m.group(2).partition("#")
        destino = de.parent / ruta if ruta else de
        return m.group(1) + os.path.relpath(destino, a).replace(os.sep, "/") + ("/" if ruta.endswith("/") else "") + almohadilla + ancla

    return _ENLACE.sub(otro, texto)


def _ultimo_cambio(documento: Path, linea: int) -> str:
    """Cuándo cambió por última vez esa línea (desde 1), según git (AAAA-MM-DD); "" si no lo sabe, o si está sin commitear."""
    r = git._git(documento.parent, "blame", "--porcelain", "-L", f"{linea},{linea}", "--", documento.name)
    if r.returncode != 0 or r.stdout.startswith("0" * 40):
        return ""
    m = re.search(r"^author-time (\d+)$", r.stdout, re.M)
    return datetime.fromtimestamp(int(m.group(1))).date().isoformat() if m else ""


def _fecha(valor: str, campo: str) -> str:
    try:
        return date.fromisoformat(valor).isoformat() if valor else ""
    except ValueError as e:
        raise ErrorDeServicio(f"{campo}: «{valor}» no es una fecha (AAAA-MM-DD)", 422) from e


def convertir(ctx, tel, fila: dict, params: dict) -> dict:
    """La casilla de esa fila (telar.ordenes.pendientes) pasa a su archivo. {direccion, id, archivo, faltan, aviso}."""
    from telar.ordenes import _comun
    from telar.ordenes.pendiente import id_casilla, lugar_casilla
    from telar.servicios import tipos

    if (raros := set(params) - set(PARAMETROS)):
        raise ErrorDeServicio(f"a_archivo no lleva {', '.join(sorted(raros))}: lleva {', '.join(PARAMETROS)}", 422)
    p = {k: " ".join(str(v if v is not None else "").split()) for k, v in params.items()}
    unidad = tel.unidades.get(fila.get("ruta", ""))
    if unidad is None:
        raise ErrorDeServicio(f"no sé de qué documento es «{fila['ref']}»", 404)
    documento = Path(unidad[1]).resolve()
    lugar, porque = tareas_de_carpeta.lugar_de(ctx.config, documento.parent)
    if lugar is None:
        raise ErrorDeServicio(f"no hay dónde poner su archivo: {porque}", 409)
    try:
        prefijo = tareas_de_carpeta.prefijo(lugar)
    except tareas_de_carpeta.ErrorDeDeclaracion as e:
        raise ErrorDeServicio(str(e), 409) from e
    if not prefijo:
        raise ErrorDeServicio(f"no hay con qué darle su identificador: declara `{tareas_de_carpeta.CLAVE_PREFIJO}` en el "
                              f"frontmatter de {_comun.ruta_relativa(lugar.leeme, tel.raiz)}", 409)
    try:
        hecha, aviso = _escribir(ctx, tipos, lugar, prefijo, documento, fila, p, id_casilla(fila), lugar_casilla(fila))
    except (vinetas.ErrorDeVineta, OSError) as e:
        raise ErrorDeServicio(str(e), 409) from e
    archivo = tareas_de_carpeta.indice(ctx.config, lugar).carpeta.archivo(hecha.id)
    mas = [documento]
    if documento != lugar.leeme.resolve() or not hecha.cerrada_ya:
        # el índice es del README: si la casilla estaba en otro documento, o en otra sección, falta su línea ahí
        escrito, aviso = tareas_de_carpeta.al_indice(lugar, hecha.id, None, hecha)
        if escrito and lugar.leeme.resolve() not in mas:
            mas.append(lugar.leeme)
    cambios.anotar(ctx.config, "tareas", fila.get("direccion") or "", "a_archivo")
    from telar.campos import _subir_en

    tipos.subir(archivo, f"tareas: {hecha.id} desde una casilla · {hecha.titulo[:60]}", mas=tuple(mas),
                local=not _subir_en(ctx.config, archivo))
    from telar.tipos import validar

    faltan = [*validar.faltan(hecha), *(["quien_la_tiene"] if not hecha.cerrada_ya and not hecha.quien_la_tiene else [])]
    return {"direccion": hecha.direccion, "id": hecha.id, "archivo": hecha.archivo, "faltan": faltan,
            "aviso": aviso or hecha.aviso}


def _escribir(ctx, tipos, lugar, prefijo: str, documento: Path, fila: dict, p: dict, ident: str, cual: dict):
    with vinetas._ESCRIBIENDO:
        lineas = vinetas._lineas(vinetas._leer(documento))
        i = vinetas.buscar_id(lineas, ident, abierta=False) if ident else vinetas.buscar(lineas, fila["texto"], abierta=False, **cual)
        if vinetas._texto(lineas[i]) != fila["texto"]:
            raise vinetas.ErrorDeVineta(f"la casilla ya no dice «{fila['texto'][:60]}»: el documento cambió, vuelve a mirarla")
        suyas, con_casillas = lo_que_cuelga(lineas, i)
        t = _tarea(ctx, tipos, lugar, documento, fila, p, ident, lineas, i, suyas)
        if t.cerrada_ya and con_casillas:
            raise vinetas.ErrorDeVineta(f"«{fila['texto'][:60]}» está hecha y tiene casillas adentro, que se quedarían sin ella: "
                                        "conviértelas antes, o sácalas de ahí")
        hecha = tipos.crear_en_carpeta(ctx, lugar, prefijo, t, con_indice=False, guardar=False)
        try:
            casilla, resto = vinetas._partir(lineas[i])
            sangria = casilla[:len(casilla) - len(casilla.lstrip())]
            enlace = f"{lugar.ruta.name}/{hecha.id}.md"
            quedan = [l for j, l in enumerate(lineas) if j not in {*suyas, i}]
            if not t.cerrada_ya:
                # las suyas van todas después de ella: su lugar entre las que quedan es el mismo
                quedan.insert(i, sangria + tareas_de_carpeta.linea(hecha, enlace) + (resto if resto.strip("\r\n") == "" else "\n"))
            else:
                tareas_de_carpeta.cerrar_hueco(quedan, i)
            vinetas._guardar(documento, "".join(quedan))
        except BaseException:
            tareas_de_carpeta.indice(ctx.config, lugar).borrar(hecha.id)
            raise
    return hecha, ""


def _tarea(ctx, tipos, lugar, documento: Path, fila: dict, p: dict, ident: str, lineas: list[str], i: int,
           suyas: list[int]) -> tipo.Tarea:
    """La tarea que dice la casilla, sin escribir."""
    from telar.servicios import exigir

    crudo = _ID.sub("", lectura._VINETA.match(vinetas._partir(lineas[i])[0]).group(2)).strip()
    cuelga = [lineas[j].rstrip("\r\n") for j in suyas]
    menos = min((_sangria(x) for x in cuelga if x.strip()), default=0)
    cuelga = [x.expandtabs(4)[menos:] if x.strip() else "" for x in cuelga]
    contexto = _desde_tareas("\n".join([crudo, *(["", *cuelga] if cuelga else [])]), documento, lugar.ruta).strip()
    # una línea que parece un título partiría el archivo (`## Historia`)
    contexto = re.sub(r"^(#{1,6}\s)", r"\\\1", contexto, flags=re.M)
    propio = fila.get("dueno", "") if fila.get("dueno_de") == "linea" else ""
    dueno = p.get("dueno") if "dueno" in p else propio
    dueno = "" if dueno.strip().casefold() in _NADIE else dueno
    prioridad = p.get("prioridad") or (m.group(1) if (m := _PRIORIDAD.search(crudo)) else "")
    if prioridad and not re.fullmatch(r"[Pp]?[0-3]", prioridad):
        raise ErrorDeServicio(f"prioridad «{prioridad}»: va de P0 (la más alta) a P3", 422)
    quien, espera = p.get("quien_la_tiene", ""), p.get("espera", "")
    como = p.get("como") or ("hecha" if fila["hecho"] else "")
    if como and como not in tipo.TERMINALES:
        raise ErrorDeServicio(f"como: {', '.join(tipo.TERMINALES)}", 422)
    ya_marcada = fila["hecho"] and como == "hecha"  # el documento ya decía que está hecha: pasarla a su archivo no la cierra
    if como and not ya_marcada:
        from telar.servicios.tipos import exigir_razon

        cual = ident or fila["ref"]

        def orden(razon: str) -> str:
            pedido = {**{k: v for k, v in p.items() if v}, "como": como, "prueba": razon}
            return f"telar objeto tarea:{cual} a_archivo --params {shlex.quote(json.dumps(pedido, ensure_ascii=False))}"

        exigir_razon(cual, como, p.get("prueba", ""), orden=orden, clave="prueba")
    relativa = lugar.relativa
    doc = documento.relative_to(lugar.raiz).as_posix()
    exige = not como and tareas_de_carpeta.rige(ctx.config, lugar)
    repetir = {"orden": f"telar objeto tarea:{ident or fila['ref']} a_archivo", "que": "no pasó a su archivo",
               "pedido": {**{k: v for k, v in p.items() if v}, "titulo": p.get("titulo", "")}}
    try:
        t = tipo.nueva(p.get("titulo") or titulo_de(fila["texto"]), contexto=contexto, espera="" if como else espera,
                       estado="algun-dia" if quien == "nadie" and not espera and not como else "activa",
                       prioridad=int(prioridad.lstrip("Pp")) if prioridad else 2,
                       vence=_fecha(p.get("vence") or (fila.get("cuando") or "")[:10], "vence"), tamano=p.get("tamano", ""),
                       dueno=dueno, desde="" if como else p.get("desde", ""), clase=p.get("clase", ""),
                       salio_de=f"la casilla {ident + ' ' if ident else ''}de {doc}",
                       # con quién la tiene dicho, la persona y su impedimento van juntos; a una hecha no le quita el dueño
                       impedimento=p.get("impedimento", ""),
                       quien_la_tiene="persona" if p.get("impedimento") else quien, cierra_cuando=p.get("cierra_cuando", ""),
                       # la carpeta del documento; en la raíz del repositorio, el documento, que está en ella
                       sobre=[relativa or doc])
    except (tipo.ErrorDeAccion, tipo.ErrorDePedido) as e:
        if exige and isinstance(e, tipo.ErrorDePedido):
            raise exigir.rechazo(ctx, lugar, None, [], [str(e).rstrip(".")], **repetir) from e
        raise ErrorDeServicio(str(e), 422) from e
    if quien and p.get("impedimento") and quien != "persona":
        raise ErrorDeServicio(f"con un impedimento la tiene una persona, no «{quien}»", 422)
    if exige:
        # quién la tiene lo dice quien la pasa: ni lo que se deduce del impedimento
        exigir.fila(ctx, lugar, t if quien else t.model_copy(update={"quien_la_tiene": ""}), **repetir)
    en_git = "" if (p.get("creada") and (p.get("cerrada") or not como)) else _ultimo_cambio(documento, i + 1)
    creada = _fecha(p.get("creada", ""), "creada") or en_git or t.creada
    historia = [t.historia[0].model_copy(update={"fecha": creada, "texto": t.historia[0].texto + (
        "" if p.get("creada") else ", con la fecha del último cambio de esa línea en git" if en_git else "")}), *t.historia[1:]]
    cambio: dict = {"creada": creada, "historia": historia}
    if fila.get("en_curso") and not como:
        cambio["historia"] = [*historia, tipo.Cambio(fecha=date.today().isoformat(), tipo="nota", texto="estaba en curso ([>])")]
    if como:
        marcada = m.group(1) if (m := _HECHA_EL.search(crudo)) else ""
        cerrada = _fecha(p.get("cerrada", ""), "cerrada") or marcada or en_git or date.today().isoformat()
        prueba = p.get("prueba") or (f"estaba marcada en {doc}, y lo que decía está arriba" if ya_marcada else "")
        texto = tipo._ETIQUETA_CIERRE[como] + (f": {prueba}" if prueba else "")
        if not p.get("cerrada") and not marcada:
            texto += " (la fecha es la del último cambio de esa línea en git)" if en_git else " (no se sabe la fecha: es la de hoy)"
        cambio |= {"estado": como, "cerrada": cerrada, "quien_la_tiene": "", "espera": "",
                   "historia": [*historia, tipo.Cambio(fecha=cerrada, tipo="cierre", texto=texto)]}
    elif not t.quien_la_tiene:
        cambio["quien_la_tiene"] = tipos._quien_si_se_sabe(ctx, t)
    return t.model_copy(update=cambio)
