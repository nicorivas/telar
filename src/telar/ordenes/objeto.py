"""`telar objeto` — cualquier objeto por su dirección, y la colección de un tipo: verlos y aplicarles una acción
(telar.objetos).

    telar objeto tarea:T366                        lo que es: título, estado, campos, enlaces y acciones
    telar objeto hilo:Telar --json
    telar objeto tarea:T366 cerrar --params '{"como": "hecha", "nota": "prueba: el commit a1b2c3d"}' [--version V]
    telar objeto hilo:Faro mensaje --params '{"texto": "¿quedó?"}'
    telar objeto proyecto:iniciativas/faro campo estado "en pausa" [--version V]   cambiar uno de sus campos
    telar objeto proyecto:iniciativas/faro campo responsable ""                    quitarlo (si se puede)
    telar objeto proyecto:negocios/faro campo responsable --a-proposito   dejar así su conflicto con la otra fuente
    telar objeto --tipos                           los tipos que hay, los de fábrica y los de los módulos
    telar objeto tarea:                            la colección: los de un tipo, si sabe listarlos
    telar objeto tarea: --mundo trabajo --proyecto proyectos/faro --limite 10      con filtros
    telar objeto tarea: --todas --enteras --json   cada una con su contexto y su historia, sin abrirlas de a una
    telar objeto tarea: --impedimento --todas      lo que solo la persona pudo hacer, y por qué: qué automatizar
    telar objeto tarea: --mias                     las de la persona: con un impedimento, o esperando que decida
    telar objeto tarea: --algun-dia                las que están en «algún día»
    telar objeto tarea: --proximas                 las que todavía no toca: su `desde` es un día que no llega
    telar objeto tarea: --quien agente --sin-revisar   las que tiene un agente y nadie revisó hoy (telar barrido)
    telar objeto tarea:T366 revisar --params '{"desenlace": "avanzo", "texto": "quedó el borrador"}'   que se revisó, y en qué terminó
    telar objeto tarea: --inferidas                las que se cerraron por deducción, sin una fuente directa
    telar objeto tarea: crear --params '{"titulo": "Llamar a Ana", "vence": "2026-12-30"}'
    telar objeto tarea:c-1a2b3c completar          una tarea que es una casilla de un documento
    telar objeto --buscar "revisa tarea:T366 y hilo:Faro"   las direcciones que hay en un texto

Una dirección es `tipo:id`, y `@máquina` cuando importa: `tarea:T366`, `hilo:Telar`,
`proyecto:proyectos/faro`, `archivo:telar:docs/x.md`. Con `--json`, la salida es el objeto (o lo que
hizo la acción); si no se pudo, `{"error": …, "codigo": …}` (404: no existe; 409: cambió; 422: el pedido no
sirve).

**Las tareas.** Una tarea vive en uno de dos lugares, y es el mismo tipo: su archivo (`tarea:T84`) o una casilla de un
documento (`tarea:c-1a2b3c`; sin ese id, por su lugar, `tarea:faro:2`). Lo que una casilla no tiene lo dice («sin
historia: es una casilla»). `telar objeto tarea:` junta las dos. Sus filtros: `--lugar archivo|casilla`, `--todas`
(también las cerradas), `--mundo M` (se repite; `sin-clasificar`), `--proyecto RUTA`, `--dueno NOMBRE` («»: sin
dueño), `--vence-hasta AAAA-MM-DD`, `--hilo H`, `--mias` (las de la persona: con un impedimento que le toca, o esperando una
decisión suya, también las pospuestas), `--algun-dia` (las de ese estado; con `--mias` no van, y dice cuántas son), `--proximas` (las que
tienen un `desde` que no llega: sin `--mias` ni `--todas` no van, y dice cuántas son), `--impedimento [CATEGORÍA]` (las que tiene que hacer la persona, con lo
que se lo impide a un agente: acceso, presencia, firma, pago, solo-ella o herramienta; con `--todas`, también las que ya
hizo: de ahí sale qué automatizar), `--quien agente|persona|tercero|nadie` (quién puede moverla hoy), `--sin-revisar
[hoy|24h|<N>h]` (las que no tienen una revisión hoy, o en esas horas), `--fuera-de-formato` y `--sin-marca` (las casillas que no cumplen el
formato, o que heredan su responsable: `- [ ] @Ana Pérez: revisar el contrato @deadline(2026-12-20)`). `--enteras` no
filtra: trae cada una con los mismos campos que al abrirla (contexto, historia, duplicadas), sin sus acciones. `--limite
N` va con cualquier tipo; un filtro que el tipo no entiende es un error. Además de las acciones que lista una tarea: `borrar`
(su archivo) y `ficha` (lo que muestra su proveedor; `--params '{"rol": "hecha"}'` corre una de sus acciones).

**Revisar una tarea** (`revisar`) dice en qué terminó mirarla hoy, con uno de tres `desenlace`: `avanzo` (`texto`: qué
avanzó), `nada` (`texto`: por qué no hay nada que hacer hoy; `vuelve`: AAAA-MM-DD, cuándo vuelve a haberlo) o `decision`
(`decision`: la que se le planteó a la persona). Sin uno, 422: no cuenta como revisada. Plantear una decisión sobre una tarea
que tiene un agente ya la deja escrita. Quién la revisa cada día: `telar barrido --help`.

**Cerrar una tarea** (`cerrar` con `como`: hecha, caduca o descartada; `completar`, hecha) lleva en `nota` con qué se sabe que
está hecha (un commit, un correo, una ruta, un evento, o qué persona lo dijo y cuándo) o por qué no se hizo. A un agente se le
exige (422, con la orden para repetirla); a la persona no. La que se dedujo sin una fuente directa empieza por «inferida:»:
queda marcada, `--inferidas` las lista, `confirmar` (con la fuente directa en `nota`) le quita la marca y `reabrir` la abre de
nuevo. Una casilla no lo guarda, y no lo pide.

Reemplaza a `telar pendientes`, `telar pendiente --hecho/--responsable/--linea`, `telar tarea` y `telar tipo`, que quedan
como alias que avisan; llevar una tarea a su hilo es `telar mensaje tarea:X --escribir`.

`campo <campo> <valor>` cambia uno de sus campos editables (los que lista en `editables`, telar.campos): escribe esa
línea de su documento y nada más, y commitea ese archivo al tiro (la página espera a que se cierre su ventana de
deshacer); lo sube solo donde telar ya sube solo (el repositorio de la raíz), y si no, queda commiteado. 403: ese campo
no se cambia aquí (lo dice por qué).

Un campo en capas (docs/perfil.md) vale lo escrito en él o, vacío, lo que dice otro. Si los dos difieren hay un conflicto, y
`--a-proposito` lo deja así, sin más avisos mientras ninguno cambie. Actualizar la otra fuente no está aquí: sale a un sistema
que comparten otros, y lo aprieta la persona en la página.
"""

from __future__ import annotations

import json
import sys

from telar.ordenes import _comun
from telar.servicios import ErrorDeServicio

AYUDA = "Cualquier objeto por su dirección (tarea:T366), o los de un tipo (tarea:): verlos y aplicarles una acción."


def main(argv: list[str], ctx) -> int:
    from telar import objetos

    p = _comun.analizador("objeto", AYUDA)
    p.epilog = __doc__
    p.add_argument("direccion", nargs="?", default="", help="tipo:id, como tarea:T366; o un tipo solo, tarea:")
    p.add_argument("accion", nargs="?", default="", help="una de sus acciones (sin ella, verlo), o «campo»")
    p.add_argument("resto", nargs="*", default=[], help="con «campo»: el campo y su valor")
    p.add_argument("--a-proposito", action="store_true", help="con «campo» y sin valor: dejar así su conflicto (un campo en capas)")
    p.add_argument("--params", default="{}", help="los parámetros de la acción, en JSON")
    p.add_argument("--version", default="", help="la versión que se leyó: si cambió, no se hace")
    p.add_argument("--tipos", action="store_true", help="los tipos que hay")
    p.add_argument("--listar", action="store_true", help="alias de «telar objeto <tipo>:»")
    f = p.add_argument_group("filtros de una colección (telar objeto tarea:)")
    f.add_argument("--lugar", default="", choices=("", "archivo", "casilla"), help="tareas: solo las de ese lugar")
    f.add_argument("--todas", action="store_true", help="tareas: también las cerradas")
    f.add_argument("--mundo", action="append", default=[], metavar="MUNDO",
                   help="tareas: solo las de ese mundo de [mundos] (sin-clasificar: las que no calzan); se repite")
    f.add_argument("--proyecto", default="", metavar="RUTA", help="tareas: solo las de esa carpeta")
    f.add_argument("--area", default="", help="tareas: lo de antes de --mundo (avisa cuál es)")
    f.add_argument("--dueno", default=None, metavar="NOMBRE", help="tareas: solo las que hace esa persona (\"\": sin dueño)")
    f.add_argument("--vence-hasta", default="", metavar="FECHA", help="tareas: solo las que vencen hasta ese día (AAAA-MM-DD)")
    f.add_argument("--hilo", default="", help="tareas: solo las de la carpeta de ese hilo")
    f.add_argument("--impedimento", nargs="?", const="*", default="", metavar="CATEGORÍA",
                   help="tareas: las que tiene que hacer la persona, y por qué (acceso, presencia, firma, pago, solo-ella, "
                   "herramienta; sin categoría, todas)")
    f.add_argument("--mias", action="store_true", help="tareas: las de la persona, por un impedimento o por una decisión suya")
    f.add_argument("--proximas", action="store_true",
                   help="tareas: solo las que todavía no toca mostrar (su `desde` es un día que no llega)")
    f.add_argument("--algun-dia", action="store_true", help="tareas: solo las de «algún día»")
    f.add_argument("--quien", default="", metavar="QUIÉN", help="tareas: solo las que puede mover hoy un agente, una persona, un tercero o nadie")
    f.add_argument("--sin-revisar", nargs="?", const="hoy", default="", metavar="VENTANA",
                   help="tareas: solo las que no se han revisado hoy, o en las últimas horas (24h, 48h…)")
    f.add_argument("--inferidas", action="store_true",
                   help="tareas: las que se cerraron sin una fuente directa («inferida: …») y nadie confirmó, para comprobarlas: confirmar o reabrir")
    f.add_argument("--fuera-de-formato", action="store_true", help="tareas: las casillas que no cumplen el formato, con su motivo")
    f.add_argument("--sin-marca", action="store_true", help="tareas: las casillas que heredan el responsable de su documento")
    f.add_argument("--enteras", action="store_true", 
                   help="tareas: cada una con su contexto y su historia, como al abrirla")
    f.add_argument("--limite", type=int, default=0, metavar="N", help="a lo más cuántos")
    p.add_argument("--buscar", default=None, metavar="TEXTO", help="las direcciones que aparecen en un texto")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    try:
        if o.tipos:
            lista = [{"tipo": n, "descripcion": t.descripcion, "modulo": getattr(t, "modulo", ""), "listar": t.lista}
                     for n, t in sorted(objetos.tipos(ctx).items())]
            if o.json:
                return _comun.escribir_json({"tipos": lista})
            for t in lista:
                print(f"{t['tipo']:<12}{t['descripcion']}" + (_comun.tenue(f"  (módulo {t['modulo']})") if t["modulo"] else "")
                      + (_comun.tenue("  · lista") if t["listar"] else ""))
            return 0
        filtros = {"lugar": o.lugar, "todas": o.todas, "mundos": tuple(o.mundo), "proyecto": o.proyecto.strip("/"),
                   "area": o.area, "dueno": o.dueno, "vence_hasta": o.vence_hasta, "hilo": o.hilo,
                   "fuera_de_formato": o.fuera_de_formato, "sin_marca": o.sin_marca, "enteras": o.enteras,
                   "impedimento": o.impedimento, "inferidas": o.inferidas, "mias": o.mias, "proximas": o.proximas,
                   "algun_dia": o.algun_dia, "quien": o.quien, "sin_revisar": o.sin_revisar}
        coleccion = objetos.es_tipo(o.direccion)
        if o.listar:
            if not coleccion or o.accion:
                raise ErrorDeServicio("¿de qué tipo? telar objeto <tipo>:, como telar objeto tarea:", 422)
            _comun.alias(f"telar objeto {o.direccion} --listar", f"telar objeto {coleccion}:")
        if coleccion == "tarea" and o.area:
            from telar import mundos

            filtros["mundos"], filtros["area"] = mundos.filtro_de_antes(ctx.config, o.area, filtros["mundos"]), ""
            _comun.alias(f"--area {o.area}", f"--mundo {filtros['mundos'][0]}")
        if coleccion and not o.accion:
            return _coleccion(objetos.listar(ctx, o.direccion, limite=o.limite, **filtros), o.json)
        if o.buscar is None and (o.limite or any(v not in ("", False, (), None) for v in filtros.values())):
            raise ErrorDeServicio("los filtros son de una colección: telar objeto tarea: --mundo …", 422)
        if o.buscar is not None:
            halladas = [str(d) for d in objetos.buscar(ctx, o.buscar)]
            if o.json:
                return _comun.escribir_json({"direcciones": halladas})
            print("\n".join(halladas))
            return 0
        if not o.direccion:
            raise ErrorDeServicio("¿qué objeto? telar objeto tipo:id (telar objeto --tipos dice cuáles hay)", 422)
        _comun.alias_direccion(o.direccion)
        if o.a_proposito and (o.accion != "campo" or len(o.resto) != 1):
            raise ErrorDeServicio("--a-proposito: telar objeto <dirección> campo <campo> --a-proposito", 422)
        if o.a_proposito:
            return _a_proposito(ctx, o)
        if o.accion == "campo":
            if len(o.resto) != 2:
                raise ErrorDeServicio("campo: ¿cuál y qué? telar objeto <dirección> campo <campo> <valor> (\"\" lo quita)", 422)
            r = objetos.cambiar(ctx, o.direccion, o.resto[0], o.resto[1], o.version, diferido=False)
            if o.json:
                return _comun.escribir_json(r.model_dump(mode="json"))
            if not r.cambio:
                print(f"{r.direccion}: {r.campo} ya decía «{r.valor}»")
                return 0
            print(f"{r.direccion}: {r.campo}: {r.antes or '—'} → {r.valor or '—'}  " + _comun.tenue(r.archivo))
            como = {"subido": "commiteado y subido", "commiteado": "commiteado; se sube con la próxima sincronización",
                    "nada": "sin nada que commitear", "sin-git": "no está en un repositorio git: sin commit"}
            print(_comun.tenue(f"  {como.get(r.commit, r.commit)}"))
            return 0 if r.commit not in ("choque", "fallo", "apartado") else 1
        if o.resto:
            raise ErrorDeServicio(f"de más: {' '.join(o.resto)} (los parámetros de una acción van en --params)", 422)
        if o.accion:
            try:
                params = json.loads(o.params)
            except ValueError as e:
                raise ErrorDeServicio(f"--params: no es JSON ({e})", 422) from e
            if not isinstance(params, dict):
                raise ErrorDeServicio("--params: se esperaba un objeto JSON", 422)
            if not coleccion:
                _alias_de_accion(objetos.leer(o.direccion), o.direccion, o.accion)
            if objetos.area_de_antes(o.direccion, o.accion, params):
                from telar import mundos

                _comun.alias(f"area: {params['area']}", f"mundo: {mundos.de_antes(ctx.config, str(params['area'])) or '…'}")
            if objetos.desde_de_antes(o.direccion, o.accion, params):
                _comun.alias("desde (de dónde salió)", "salio_de; `desde` es ahora la fecha en que la tarea empieza a mostrarse")
            r = objetos.hacer(ctx, o.direccion, o.accion, params, o.version)
        else:
            r = objetos.ver(ctx, o.direccion)
    except ErrorDeServicio as e:
        if o.json:
            _comun.escribir_json({"error": str(e), "codigo": e.codigo, **e.datos})
        return _comun.queja(str(e))
    if o.accion and (sin_modo := (r.resultado or {}).get("sin_modo")):
        # el mensaje de un hilo, sin decir qué se espera: lo mismo que avisa telar mensaje
        print(_comun.amarillo(f"telar: {sin_modo.replace('--modo', 'params modo:')}"), file=sys.stderr)
    if o.json:
        return _comun.escribir_json(r.model_dump(mode="json"))
    if o.accion == "ficha" and r.resultado and "hecho" not in r.resultado:
        # la ficha misma, no una de sus acciones: su título y lo que ofrece, con el número que pide `accion`
        print(_comun.fuerte(r.resultado.get("titulo") or r.direccion))
        for i, a in enumerate(r.resultado.get("acciones") or []):
            print(f"  {i}  {a['nombre']}" + (_comun.tenue(f"  (rol {a['rol']})") if a.get("rol") else ""))
        return 0
    if o.accion:
        print(f"{r.direccion}: {r.accion} hecho")
        objeto = r.objeto
        if objeto is None:
            if r.resultado:
                print(_comun.tenue(json.dumps(r.resultado, ensure_ascii=False)[:500]))
            return 0
    else:
        objeto = r
    _imprimir(objeto)
    return 0


def _alias_de_accion(d, direccion: str, accion: str) -> None:
    """Avisa por una acción que cambió de nombre."""
    from telar import objetos
    from telar.direcciones import es_casilla, vigente

    if accion == "responder" and d.tipo != "comentario" and not es_casilla(d):
        # responder a una decisión (una tarea, una pregunta del repositorio) es ahora contestarla
        _comun.alias(f"telar objeto {direccion} responder", f"telar contestar {direccion} [opción] --texto …")
    elif es_casilla(d) and accion in objetos.Tarea.casilla.ANTES:
        _comun.alias(f"{accion}", f"telar objeto {vigente(direccion)} {objetos.Tarea.casilla.ANTES[accion]}")


def _coleccion(r, como_json: bool) -> int:
    if como_json:
        return _comun.escribir_json(r.model_dump(mode="json"))
    for x in r.objetos:
        print(f"{x.direccion}" + (f"  {x.estado}" if x.estado else "")
              + (f"  {x.titulo}" if x.titulo and x.titulo != x.id else "")
              # por qué una casilla no cumple el formato: lo que el proceso que las corrige necesita ver
              + (_comun.tenue(f"  · {x.campos['fuera_de_formato']}") if x.campos.get("fuera_de_formato") else "")
              + (_comun.tenue(f"  · {'la haces tú' if x.campos.get('mia') else 'impedimento'}: {x.campos['impedimento']}") if x.campos.get("impedimento") else "")
              + (_comun.tenue(f"  · {x.campos['clase']}") if x.tipo == "tarea" and x.campos.get("clase") else "")
              + (_comun.tenue(f"  · desde el {x.campos['desde']}") if x.tipo == "tarea" and x.campos.get("desde") else "")
              + (_comun.amarillo("  · su última nota pregunta algo") if x.tipo == "tarea" and x.campos.get("pregunta") else "")
              + (_comun.amarillo("  · cierre inferido") if x.campos.get("inferida") else ""))
    if r.cortados:
        print(_comun.tenue(f"  … y {r.cortados} más{f': {r.cortadas}' if r.cortadas else ''} (sin --limite)"))
    if r.algun_dia:
        print(_comun.tenue(f"  {r.algun_dia} para algún día (--algun-dia)"))
    if r.proximas:
        print(_comun.tenue(f"  {r.proximas} {'próxima' if r.proximas == 1 else 'próximas'} de otros: todavía no toca (--proximas)"))
    if not r.objetos:
        print(_comun.tenue(f"{r.tipo}: ningún objeto"))
    for f in r.fallas:
        print(_comun.tenue(f"  no se leyó: {f}"))
    return 0


def _a_proposito(ctx, o) -> int:
    """Deja así el conflicto de un campo en capas, con los valores que dice ahora."""
    from telar import objetos

    campo = o.resto[0]
    x = objetos.ver(ctx, o.direccion)
    capas = (x.editables.get(campo) or {}).get("capas") or {}
    c = capas.get("conflicto")
    if not c:
        raise ErrorDeServicio(f"{x.direccion}: «{campo}» no tiene un conflicto", 422)
    r = objetos.resolver_conflicto(ctx, o.direccion, campo, "a_proposito", capas["mano"], c["valor"], o.version or x.version, diferido=False)
    if o.json:
        return _comun.escribir_json(r.model_dump(mode="json"))
    print(f"{r.direccion}: {campo} queda «{capas['mano']}» a propósito ({c['nombre']} dice «{c['valor']}»)  " + _comun.tenue(r.archivo))
    return 0 if r.commit not in ("choque", "fallo", "apartado") else 1


#: cuántas líneas de la historia de una tarea muestra la terminal (con --json, todas)
HISTORIA = 5


def _imprimir(x) -> None:
    print(f"{x.direccion}" + (f"  {x.estado}" if x.estado else "") + (f"  · en {x.maquina}" if x.maquina else ""))
    if x.titulo and x.titulo != x.id:
        print(f"  {x.titulo}")
    if x.resumen:
        print(_comun.tenue(f"  {x.resumen[:300]}"))
    for k, v in x.campos.items():
        if x.tipo == "tarea" and k == "contexto":
            continue  # ya va en el resumen; entero, con --json
        if x.tipo == "tarea" and k == "historia":
            antes = len(v) - HISTORIA
            print(_comun.tenue("  historia:" + (f" (y {antes} de antes, con --json)" if antes > 0 else "")))
            for c in v[-HISTORIA:]:
                print(_comun.tenue(f"    {c['fecha']} {c['hora']}".rstrip() + f" [{c['tipo']}] {c['texto'][:200]}"))
            continue
        print(_comun.tenue(f"  {k}: {v if not isinstance(v, (list, dict)) else json.dumps(v, ensure_ascii=False)}"))
    for v in x.sin.values():
        print(_comun.tenue(f"  {v}"))
    if x.enlaces:
        print("  enlaces: " + " · ".join(x.enlaces))
    if x.acciones:
        print("  acciones: " + ", ".join(a.nombre for a in x.acciones))
    for clave, e in x.editables.items():
        valor = e.get("valor") or e.get("vacio") or "—"
        if e.get("capas"):
            x = e["capas"].get("conflicto")
            valor += f"  ({e['capas']['origen']})" if e["capas"]["origen"] else ""
            valor += f"  · {'a propósito, ' if x['a_proposito'] else ''}{x['nombre']} dice «{x['valor']}»" if x else ""
        if e.get("solo_lectura"):
            print(_comun.tenue(f"  campo {clave}: {valor}  · no se cambia aquí: {e['solo_lectura']}"))
            continue
        posibles = ", ".join(v.get("nombre") or v["valor"] for v in e.get("valores") or [])
        print(f"  campo {clave}: {valor}" + _comun.tenue(f"  · {e['tipo']}" + (f": {posibles}" if posibles else "")))
