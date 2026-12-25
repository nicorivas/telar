"""Una casilla de un documento que copia una tarea que ya tiene su archivo: `- [ ] T839: Pedir el plano`, o una casilla con
el id de la tarea (`<!-- id: T839 -->`), o con uno que tuvo (`antes`). Son dos lugares para lo mismo, y al marcar uno el
otro miente.

Nada lo arregla solo: ni una pasada ni `telar tareas validar` marcan o unen. Lo que hay:

- **`a_archivo` se niega** (409, sin escribir nada): haría una tarea igual a la que ya existe. Dice cuál copia y qué
  hacer.
- **`completar`** marca la casilla si la tarea ya se cerró, y se niega si sigue abierta: marcarla diría que se hizo. Se
  marca `[x]` como se haya cerrado la tarea, porque es la única marca de cerrada que leen los documentos.
- **`unir`** (`con`, de fábrica la que copia): lo que la casilla dice además del título de la tarea, con lo que cuelga de
  ella, va a la historia de la tarea (`[nota] de la casilla de <documento>: …`). Si la tarea está cerrada, la casilla sale
  del documento. Si está abierta, en su lugar queda la línea del índice, si el documento es el README de la carpeta de la
  tarea (o nada, si el índice ya la tiene); en otro documento, una línea sin casilla que la nombra (`- Pedir el plano ·
  tarea:T839`). Una casilla con casillas adentro no se une: se quedarían sin ella.
"""

from __future__ import annotations

from pathlib import Path

from telar import cambios, tareas_de_carpeta, vinetas
from telar.servicios import ErrorDeServicio
from telar.tipos import tarea as tipo


def las_que_copia(ctx, fila: dict) -> list:
    """Las tareas que copia la casilla de esa fila (telar.ordenes.pendientes), enteras; [] si no copia ninguna. Solo si
    parece una copia pregunta cuáles existen, también a la máquina de la carpeta única."""
    from telar.ordenes.pendientes import copiadas, parece_copia
    from telar.servicios import tipos

    if not parece_copia(fila):
        return []
    salida = []
    for codigo in copiadas(fila, tipos.ids(ctx, red=True)):
        try:
            t = tipos.obtener(ctx, codigo)
        except ErrorDeServicio as e:
            if e.codigo != 404:
                raise
            continue
        if t.id not in {x.id for x in salida}:
            salida.append(t)
    return salida


def _cual(t) -> str:
    return f"tarea:{t.id} ({t.estado})"


def no_a_archivo(ctx, fila: dict) -> None:
    """409 si la casilla copia una tarea: pasarla a un archivo haría otra igual."""
    copias = las_que_copia(ctx, fila)
    if not copias:
        return
    cerradas = all(t.estado in tipo.TERMINALES for t in copias)
    raise ErrorDeServicio(
        f"esta casilla copia {', '.join(map(_cual, copias))}: pasarla a un archivo haría otra igual. "
        + ("Márcala (completar) o únela (unir)" if cerradas else "Únela (unir): lo que dice va a la historia de la tarea"),
        409, {"copia": [t.id for t in copias]})


def antes_de_completar(ctx, fila: dict) -> None:
    """409 si la casilla copia una tarea que sigue abierta: marcarla diría que se hizo."""
    abiertas = [t for t in las_que_copia(ctx, fila) if t.estado not in tipo.TERMINALES]
    if abiertas:
        raise ErrorDeServicio(f"esta casilla copia {', '.join(map(_cual, abiertas))}, que sigue abierta: marcarla diría "
                              "que se hizo. Únela (unir), o cierra la tarea", 409, {"copia": [t.id for t in abiertas]})


def _normal(texto: str) -> str:
    return " ".join(texto.casefold().split()).strip(" .;:,")


def lo_que_dice_ademas(texto: str, titulo: str, colgadas: list[str]) -> str:
    """Lo que la casilla dice que la tarea no: su texto sin los códigos del comienzo, si no es el título, y lo que cuelga
    de ella."""
    from telar.ordenes.pendientes import sin_codigos

    propio = sin_codigos(texto)
    partes = [] if not propio or _normal(propio) == _normal(titulo) else [propio]
    partes += [x.strip().lstrip("-*+ ").strip() for x in colgadas if x.strip()]
    return " / ".join(x for x in partes if x)


def _en_su_lugar(ctx, t, documento: Path, lineas: list[str], i: int, sangria: str) -> tuple[list[str], str]:
    """Lo que queda en el lugar de la casilla `i` (ya sacada de `lineas`) de una tarea abierta: (las líneas, la que se
    puso, o "" si ninguna)."""
    from telar.servicios import tipos

    lugar = tipos._su_lugar(ctx, t.id) if t.repo else None
    if lugar is not None and lugar.leeme.resolve() == documento:
        texto = "".join(lineas)
        if t.id in (tareas_de_carpeta.enlazadas(texto, lugar.ruta.name) or {}):
            tareas_de_carpeta.cerrar_hueco(lineas, i)
            return lineas, ""
        rango = tareas_de_carpeta.seccion(lineas)
        nueva = tareas_de_carpeta.linea(t, f"{lugar.ruta.name}/{t.id}.md")
        if rango is not None and rango[0] <= i <= rango[1]:
            lineas.insert(i, sangria + nueva)
            return lineas, nueva
        # la casilla estaba fuera del índice: la línea va a él, como la escribe telar
        tareas_de_carpeta.cerrar_hueco(lineas, i)
        texto, _ = tareas_de_carpeta.con_linea("".join(lineas), lugar, t.id, None, t)
        return vinetas._lineas(texto), nueva
    nueva = f"- {t.titulo} · tarea:{t.id}"
    lineas.insert(i, sangria + nueva)
    return lineas, nueva


def unir(ctx, tel, fila: dict, params: dict) -> dict:
    """La casilla de esa fila se une a la tarea que copia (o a `con`). {direccion, id, documento, nota, linea}."""
    from telar.campos import _subir_en
    from telar.ordenes import _comun
    from telar.ordenes.pendiente import id_casilla, lugar_casilla
    from telar.servicios import tipos

    params = dict(params)
    con = str(params.pop("con", "") or "").strip().removeprefix("tarea:")
    esperado = str(params.pop("esperado", "") or "").strip()
    if params:
        raise ErrorDeServicio(f"unir de una casilla lleva con, no {', '.join(sorted(params))}", 422)
    if esperado and esperado != fila["texto"]:
        raise ErrorDeServicio(f"«{fila['ref']}» ya no dice «{esperado[:60]}»: el documento cambió, vuelve a mirarla", 409)
    copias = las_que_copia(ctx, fila)
    if con:
        t = next((x for x in copias if con in (x.id, *x.antes)), None) or tipos.obtener(ctx, con)
    elif len(copias) == 1:
        t = copias[0]
    elif copias:
        raise ErrorDeServicio(f"esta casilla copia {', '.join(map(_cual, copias))}: ¿con cuál? params {{\"con\": \"…\"}}", 422)
    else:
        raise ErrorDeServicio("esta casilla no copia ninguna tarea: di con cuál (con), o pásala a su archivo (a_archivo)", 422)
    unidad = tel.unidades.get(fila.get("ruta", ""))
    if unidad is None:
        raise ErrorDeServicio(f"no sé de qué documento es «{fila['ref']}»", 404)
    documento = Path(unidad[1]).resolve()
    relativa = _comun.ruta_relativa(documento, tel.raiz)
    ident, cual = id_casilla(fila), lugar_casilla(fila)

    def la_casilla() -> tuple[list[str], int, list[int]]:
        """Las líneas del documento, dónde está la casilla y lo que cuelga de ella; 409 si cambió o no se puede."""
        from telar.casilla_a_archivo import lo_que_cuelga

        try:
            lineas = vinetas._lineas(vinetas._leer(documento))
            i = vinetas.buscar_id(lineas, ident, abierta=False) if ident else \
                vinetas.buscar(lineas, fila["texto"], abierta=False, **cual)
        except (vinetas.ErrorDeVineta, OSError) as e:
            raise ErrorDeServicio(str(e), 409) from e
        if vinetas._texto(lineas[i]) != fila["texto"]:
            raise ErrorDeServicio(f"la casilla ya no dice «{fila['texto'][:60]}»: el documento cambió, vuelve a mirarla", 409)
        suyas, con_casillas = lo_que_cuelga(lineas, i)
        if con_casillas:
            raise ErrorDeServicio(f"«{fila['texto'][:60]}» tiene casillas adentro, que se quedarían sin ella: sácalas de ahí "
                                  "antes", 409)
        return lineas, i, suyas

    with vinetas._ESCRIBIENDO:
        lineas, i, suyas = la_casilla()
    extra = lo_que_dice_ademas(fila["texto"], t.titulo, [lineas[j] for j in suyas])
    # primero la historia: lo que dice la casilla no se pierde aunque el documento no se pueda escribir. Va fuera del
    # candado de los documentos, que escribir la tarea toma (su índice)
    if extra:
        tipos.aplicar(ctx, t.id, "anotar", {"texto": f"de la casilla de {relativa}: {extra}"})
    with vinetas._ESCRIBIENDO:
        lineas, i, suyas = la_casilla()
        casilla, resto = vinetas._partir(lineas[i])
        sangria = casilla[:len(casilla) - len(casilla.lstrip())]
        fin = resto if resto and resto.strip("\r\n") == "" else "\n"
        quedan = [x for j, x in enumerate(lineas) if j not in {*suyas, i}]
        nueva = ""
        if t.estado in tipo.TERMINALES:
            tareas_de_carpeta.cerrar_hueco(quedan, i)
        else:
            quedan, nueva = _en_su_lugar(ctx, t, documento, quedan, i, sangria)
            if nueva and i < len(quedan) and quedan[i] == sangria + nueva:
                quedan[i] += fin
        try:
            vinetas._guardar(documento, "".join(quedan))
        except OSError as e:
            raise ErrorDeServicio(f"no pude escribir {relativa}: {e}" + (" (lo que decía ya quedó en la tarea)" if extra else ""),
                                  409) from e
    cambios.anotar(ctx.config, "tareas", fila.get("direccion") or "", "unir")
    tipos.subir(documento, f"tareas: una casilla de {relativa} se une a {t.id}", local=not _subir_en(ctx.config, documento))
    return {"direccion": t.direccion, "id": t.id, "documento": relativa, "nota": bool(extra), "linea": nueva}
