"""Lo que otra máquina le pide a esta sobre las tareas que viven aquí: los pedidos `tipo` y `tarea` del bus.

    python -m telar.pedidos tipo tarea lista --todas --json        los objetos de un tipo (telar.servicios.tipos)
    python -m telar.pedidos tipo rutina lista --json               las rutinas de los repositorios de aquí (telar.rutinas)
    python -m telar.pedidos tipo barrido lista --json              las revisiones del día de las tareas de aquí (telar.barrido)
    python -m telar.pedidos tarea T84 --proveedor tareas --json    la ficha de una tarea, o una de sus acciones

`tipo` y `tarea` son nombres de pedidos, no de órdenes: los entienden las máquinas con otra versión de telar, y por eso no
cambian (el `argv` tampoco). El nodo los corre en un proceso aparte (telar.alla.tarea_aqui) y devuelve su salida tal cual.
Las órdenes que se llamaban así, `telar tipo` y `telar tarea`, son alias de `telar objeto`: leen lo mismo con estas
funciones y avisan. Nada de telar depende de que existan.

Con `--json`, la salida es el objeto, o `{"error", "codigo"}` si no se pudo (404: no existe; 409: cambió; 422: el pedido
no sirve), que es lo que lee quien lo pidió.
"""

from __future__ import annotations

import json
import sys

from telar.ordenes import _comun
from telar.servicios import ErrorDeServicio


def _nada(o) -> None:
    """Un pedido del bus no avisa de ningún alias: nadie escribió la orden."""


def _rutina(ctx, verbo: str, id: str, params: dict, version: str | None) -> dict:
    """Las rutinas que otra máquina lee o cambia aquí (`[tipos.rutina] en`): siempre las de esta copia."""
    from telar import rutinas

    if verbo == "lista":
        return rutinas.listar_aqui(ctx)
    if not id:
        raise ErrorDeServicio(f"«{verbo}» va con la dirección de la rutina", 422)
    return rutinas.ver_aqui(ctx, id) if verbo == "ver" else rutinas.aplicar_aqui(ctx, id, verbo, params, version=version or "")


def _barrido(ctx, verbo: str, id: str) -> dict:
    """Las revisiones del día, donde viven las tareas: el tablero, la tanda de un dueño o cerrar una."""
    from telar import barrido

    if verbo == "lista":
        return barrido.panel_aqui(ctx)
    if verbo not in ("tanda", "cerrar"):
        raise ErrorDeServicio(f"barrido: «{verbo}» no es lista, tanda ni cerrar", 422)
    return barrido.tanda_aqui(ctx, id) if verbo == "tanda" else barrido.cerrar_aqui(ctx, id)


def tipo(argv: list[str], ctx, *, ayuda: str = "", epilogo: str | None = None, avisar=_nada) -> int:
    """Los objetos de un tipo: lista, ver, crear, borrar o una acción. `avisar` recibe lo pedido, ya leído."""
    from telar.servicios import tipos as servicio

    p = _comun.analizador("tipo", ayuda)
    p.epilog = epilogo
    p.add_argument("tipo", help="el tipo: tarea")
    p.add_argument("verbo", help="lista, ver, crear, borrar o una acción del tipo")
    p.add_argument("id", nargs="?", default="", help="el objeto (salvo en lista y crear)")
    p.add_argument("--params", default="{}", help="los parámetros, en JSON")
    p.add_argument("--version", default=None, help="la versión que se leyó: si cambió, no se hace")
    p.add_argument("--todas", action="store_true", help="en lista: también las cerradas")
    p.add_argument("--mundo", action="append", default=[], metavar="MUNDO",
                   help="en lista: solo las de ese mundo de [mundos] (sin-clasificar: las que no calzan); se repite")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    avisar(o)
    try:
        try:
            params = json.loads(o.params)
        except ValueError as e:
            raise ErrorDeServicio(f"--params: no es JSON ({e})", 422) from e
        if not isinstance(params, dict):
            raise ErrorDeServicio("--params: se esperaba un objeto JSON", 422)
        if o.tipo == "rutina":
            return _comun.escribir_json(_rutina(ctx, o.verbo, o.id, params, o.version))
        if o.tipo == "barrido":
            return _comun.escribir_json(_barrido(ctx, o.verbo, o.id))
        if o.verbo == "lista":
            # las que viven junto a lo suyo no: quien pregunta las lee en su propia copia (telar.tareas_de_carpeta)
            r = servicio.lista(ctx, o.tipo, todas=o.todas, mundos=tuple(o.mundo), de_carpeta=False)
        elif o.verbo == "crear":
            # y una nueva llega aquí porque allá se vio que va a la carpeta única
            r = servicio.crear(ctx, params, clave=o.tipo, de_carpeta=False)
        elif not o.id:
            raise ErrorDeServicio(f"«{o.verbo}» va con el identificador del objeto", 422)
        elif o.verbo == "ver":
            r = servicio.obtener(ctx, o.id, o.tipo)
        elif o.verbo == "borrar":
            r = servicio.borrar(ctx, o.id, version=o.version, clave=o.tipo)
        elif o.verbo == "contestar":
            # el verbo de toda decisión: como telar contestar, y quién contesta (`por`) lo fija telar, no --params
            from telar import objetos

            h = objetos.hacer(ctx, f"{o.tipo}:{o.id}", "contestar", params, o.version or "")
            if o.json:
                return _comun.escribir_json(h.model_dump(mode="json"))
            print(f"{h.direccion}: {h.resultado.get('dice', '')}")
            return 0
        else:
            # al cerrar una, las de proyecto que la esperaban las despierta quien pide, en su copia
            r = servicio.aplicar(ctx, o.id, o.verbo, params, version=o.version, clave=o.tipo, de_carpeta=False)
    except ErrorDeServicio as e:
        if o.json:
            _comun.escribir_json({"error": str(e), "codigo": e.codigo, **e.datos})
        return _comun.queja(str(e))
    if o.json:
        return _comun.escribir_json(r.model_dump(mode="json"))
    if o.verbo == "lista":
        for t in r.tareas:
            print(f"{t.id}  {t.estado:<10} {t.titulo}")
        for id, motivo in r.fallas.items():
            print(f"{id}: no se pudo leer ({motivo})")
    elif o.verbo == "borrar":
        print(f"{r.id}: borrada")
    else:
        print(f"{r.id}  {r.estado}  {r.titulo}  (versión {r.version})")
    return 0


def tarea(argv: list[str], ctx, *, ayuda: str = "", epilogo: str | None = None, avisar=_nada) -> int:
    """La ficha que arma el proveedor de una tarea, o una de sus acciones (telar.servicios.tareas)."""
    from telar.servicios import tareas as servicio

    p = _comun.analizador("tarea", ayuda)
    p.epilog = epilogo
    p.add_argument("id", help="la tarea, como la da el proveedor")
    p.add_argument("--proveedor", default="tareas", help="de qué proveedor (tareas si no se dice)")
    p.add_argument("--accion", type=int, default=None, metavar="N", help="correr la acción N (desde 0)")
    p.add_argument("--rol", default="", metavar="ROL",
                   help="correr la acción con ese `rol` (hecha, fecha…), sin saber su número: un viaje en vez de dos")
    p.add_argument("--texto", default="", help="lo escrito, para una acción que lo pide")
    p.add_argument("--version", default=None, help="la versión que se leyó (la de la ficha): si la tarea cambió, no se hace")
    p.add_argument("--hilo", default="", metavar="NOMBRE",
                   help="el mensaje de la acción, a ese hilo o agente (de aquí o de otra máquina) y no al de la tarea")
    p.add_argument("--conexiones", default=None, metavar="JSON",
                   help='las relaciones elegidas para una acción con {conexiones}: [{"nota", "tipo", "porque", "titulo"}]')
    p.add_argument("--json", action="store_true", help="el resultado, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    avisar(o)
    try:
        if o.accion is None and not o.rol:
            pagina = servicio.ficha(ctx, o.id, o.proveedor)
            if o.json:
                return _comun.escribir_json(pagina.model_dump(mode="json", exclude_unset=True))
            print(_comun.fuerte(getattr(pagina, "titulo", "") or o.id))
            for i, a in enumerate(getattr(pagina, "acciones", None) or []):
                print(f"  {i}  {a['nombre']}")
            return 0
        conexiones = None
        if o.conexiones is not None:
            try:
                conexiones = json.loads(o.conexiones)
            except ValueError as e:
                raise ErrorDeServicio(f"--conexiones: no es JSON ({e})", 422) from e
            if not isinstance(conexiones, list):
                raise ErrorDeServicio("--conexiones: se esperaba una lista", 422)
        hecho = servicio.accion(ctx, o.id, o.proveedor, n=o.accion, rol=o.rol, texto=o.texto, version=o.version,
                                hilo=o.hilo, conexiones=conexiones)
    except ErrorDeServicio as e:
        if o.json:
            # con su código, para quien la pidió desde otra máquina (409: la tarea cambió; 404: no existe)
            _comun.escribir_json({"error": str(e), "codigo": e.codigo})
        return _comun.queja(str(e))
    if o.json:
        return _comun.escribir_json(hecho.model_dump(mode="json", exclude_defaults=False))
    print(f"{hecho.hecho}: hecho" if hecho.tipo == "comando" else hecho.model_dump())
    return 0


#: los pedidos que se corren así, por su nombre en el bus
PEDIDOS = {"tipo": tipo, "tarea": tarea}


def main(argv: list[str] | None = None) -> int:
    from telar import salida
    from telar.cli import Contexto, _fijar_tmux
    from telar.config import ErrorDeConfig, cargar
    from telar.perfil import ErrorDePerfil

    argv = list(sys.argv[1:] if argv is None else argv)
    salida.preparar()
    if not argv or argv[0] not in PEDIDOS:
        return _comun.queja(f"¿qué pedido? {' o '.join(PEDIDOS)}")
    try:
        config = cargar()
        _fijar_tmux(config)
        return int(PEDIDOS[argv[0]](argv[1:], Contexto(config=config)))
    except (ErrorDeConfig, ErrorDePerfil) as e:
        return _comun.queja(str(e))


if __name__ == "__main__":  # pragma: no cover - lo corre el nodo, en su proceso
    raise SystemExit(main())
