"""`telar objeto` — cualquier objeto por su dirección: verlo y aplicarle una acción (telar.objetos).

    telar objeto tarea:T366                        lo que es: título, estado, campos, enlaces y acciones
    telar objeto hilo:Telar --json
    telar objeto tarea:T366 completar --params '{"nota": "listo"}' [--version V]
    telar objeto hilo:Faro mensaje --params '{"texto": "¿quedó?"}'
    telar objeto proyecto:iniciativas/faro campo estado "en pausa" [--version V]   cambiar uno de sus campos
    telar objeto proyecto:iniciativas/faro campo responsable ""                    quitarlo (si se puede)
    telar objeto --tipos                           los tipos que hay, los de fábrica y los de los módulos
    telar objeto tarea --listar                    los de un tipo (también «tarea:»), si el tipo sabe listarlos
    telar objeto --buscar "revisa tarea:T366 y hilo:Faro"   las direcciones que hay en un texto

Una dirección es `tipo:id`, y `@máquina` cuando importa: `tarea:T366`, `hilo:Telar`,
`proyecto:proyectos/faro`, `archivo:telar:docs/x.md`. Con `--json`, la salida es el objeto (o lo que
hizo la acción); si no se pudo, `{"error": …, "codigo": …}` (404: no existe; 409: cambió; 422: el pedido no
sirve).

`campo <campo> <valor>` cambia uno de sus campos editables (los que lista en `editables`, telar.campos): escribe esa
línea de su documento y nada más, y commitea ese archivo al tiro (la página espera a que se cierre su ventana de
deshacer); lo sube solo donde telar ya sube solo (el repositorio de la raíz), y si no, queda commiteado. 403: ese campo
no se cambia aquí (lo dice por qué).
"""

from __future__ import annotations

import json

from telar.ordenes import _comun
from telar.servicios import ErrorDeServicio

AYUDA = "Cualquier objeto por su dirección (tarea:T366, hilo:Telar…): verlo y aplicarle una acción."


def main(argv: list[str], ctx) -> int:
    from telar import objetos

    p = _comun.analizador("objeto", AYUDA)
    p.epilog = __doc__
    p.add_argument("direccion", nargs="?", default="", help="tipo:id, como tarea:T366")
    p.add_argument("accion", nargs="?", default="", help="una de sus acciones (sin ella, verlo), o «campo»")
    p.add_argument("resto", nargs="*", default=[], help="con «campo»: el campo y su valor")
    p.add_argument("--params", default="{}", help="los parámetros de la acción, en JSON")
    p.add_argument("--version", default="", help="la versión que se leyó: si cambió, no se hace")
    p.add_argument("--tipos", action="store_true", help="los tipos que hay")
    p.add_argument("--listar", action="store_true", help="los objetos del tipo que va en lugar de la dirección")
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
        if o.listar:
            if not o.direccion or o.accion:
                raise ErrorDeServicio("¿de qué tipo? telar objeto <tipo> --listar, como telar objeto tarea --listar", 422)
            r = objetos.listar(ctx, o.direccion)
            if o.json:
                return _comun.escribir_json(r.model_dump(mode="json"))
            for x in r.objetos:
                print(f"{x.direccion}" + (f"  {x.estado}" if x.estado else "")
                      + (f"  {x.titulo}" if x.titulo and x.titulo != x.id else ""))
            if not r.objetos:
                print(_comun.tenue(f"no hay ningún {r.tipo}"))
            for f in r.fallas:
                print(_comun.tenue(f"  no se leyó: {f}"))
            return 0
        if o.buscar is not None:
            halladas = [str(d) for d in objetos.buscar(ctx, o.buscar)]
            if o.json:
                return _comun.escribir_json({"direcciones": halladas})
            print("\n".join(halladas))
            return 0
        if not o.direccion:
            raise ErrorDeServicio("¿qué objeto? telar objeto tipo:id (telar objeto --tipos dice cuáles hay)", 422)
        if objetos.es_tipo(o.direccion) and not o.accion:
            raise ErrorDeServicio(f"«{o.direccion}» es un tipo, no un objeto: telar objeto {o.direccion.rstrip(':')} "
                                  "--listar lista los suyos; uno se abre con tipo:id", 422)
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
            r = objetos.hacer(ctx, o.direccion, o.accion, params, o.version)
        else:
            r = objetos.ver(ctx, o.direccion)
    except ErrorDeServicio as e:
        if o.json:
            _comun.escribir_json({"error": str(e), "codigo": e.codigo, **e.datos})
        return _comun.queja(str(e))
    if o.json:
        return _comun.escribir_json(r.model_dump(mode="json"))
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


def _imprimir(x) -> None:
    print(f"{x.direccion}" + (f"  {x.estado}" if x.estado else "") + (f"  · en {x.maquina}" if x.maquina else ""))
    if x.titulo and x.titulo != x.id:
        print(f"  {x.titulo}")
    if x.resumen:
        print(_comun.tenue(f"  {x.resumen[:300]}"))
    for k, v in x.campos.items():
        print(_comun.tenue(f"  {k}: {v if not isinstance(v, (list, dict)) else json.dumps(v, ensure_ascii=False)}"))
    if x.enlaces:
        print("  enlaces: " + " · ".join(x.enlaces))
    if x.acciones:
        print("  acciones: " + ", ".join(a.nombre for a in x.acciones))
    for clave, e in x.editables.items():
        valor = e.get("valor") or e.get("vacio") or "—"
        if e.get("solo_lectura"):
            print(_comun.tenue(f"  campo {clave}: {valor}  · no se cambia aquí: {e['solo_lectura']}"))
            continue
        posibles = ", ".join(v.get("nombre") or v["valor"] for v in e.get("valores") or [])
        print(f"  campo {clave}: {valor}" + _comun.tenue(f"  · {e['tipo']}" + (f": {posibles}" if posibles else "")))
