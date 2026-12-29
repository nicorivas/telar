"""Los productos y sus ideas (docs/propuestas/productos.md): lo que se vende, su backlog y su tablero.

    from telar import productos
    p = productos.listar(ctx)                         # {"declaraciones", "productos", "fallas"}
    productos.crear(ctx, "servicios/ia/sprint", "Versión de 3 semanas", {"valor": "alto"})
    productos.cambiar(ctx, "idea:servicios/ia/sprint/I01", {"estado": "priorizada"}, version="…")

Nada de esto sabe de un equipo: cada repositorio declara en `.telar/productos.yaml` qué unidades de su perfil son
productos (un arquetipo, o varios tipos con el suyo: los servicios, los productos de software), qué se muestra de cada
una y cómo son sus ideas. Cada producto trae además sus repositorios (telar.repositorios) y lo que lo usa: las unidades
que lo nombran en un campo `referencia` (telar.programas.apuntan). Una idea es un archivo markdown con
frontmatter en la carpeta de su producto (`<producto>/backlog/I01.md`, el formato telar.tipos.registro), escrito
con versión y candado (telar.tipos.carpeta). Lo usan `telar productos`, `GET /productos` y el lienzo de un módulo.
"""

from __future__ import annotations

import re
from datetime import date
from pathlib import Path

import yaml
from pydantic import BaseModel, Field, model_validator

ARCHIVO = Path(".telar") / "productos.yaml"
ESTADOS = ["idea", "evaluando", "priorizada", "en-curso", "lanzada", "descartada"]
NIVELES = ["alto", "medio", "bajo"]
LEEME = """# Backlog

Las ideas y mejoras de este producto, una por archivo (`I01.md`, `I02.md`…). Cada una dice en su frontmatter su
estado, su valor y su esfuerzo, y abajo su historia. Las muestra y las mueve la pestaña de productos de telar
(`telar productos`); también se pueden editar a mano.
"""


class ErrorDeProductos(Exception):
    def __init__(self, mensaje: str, codigo: int = 422, datos: dict | None = None) -> None:
        super().__init__(mensaje)
        self.codigo = codigo
        #: lo que acompaña al error en la respuesta, como en ErrorDeServicio
        self.datos = dict(datos or {})


class Ideas(BaseModel):
    carpeta: str = "backlog"
    estados: list[str] = Field(default_factory=lambda: list(ESTADOS))
    backlog: list[str] = Field(default_factory=lambda: ["idea", "evaluando"])
    tablero: list[str] = Field(default_factory=lambda: ["priorizada", "en-curso", "lanzada"])
    campos: list[str] = Field(default_factory=lambda: ["valor", "esfuerzo", "origen", "responsable"])
    #: los valores posibles de un campo (los demás son texto libre)
    opciones: dict[str, list[str]] = Field(default_factory=lambda: {"valor": list(NIVELES), "esfuerzo": list(NIVELES)})
    #: el mundo de las tareas que nacen de una idea, uno de `[mundos]`; "": el de la carpeta de su producto
    mundo_tareas: str = ""
    #: la forma de antes de `mundo_tareas`: se traduce como el `area` de una tarea (telar.mundos.params_de_tarea)
    area_tareas: str = ""
    #: `campos` escrito como mapa (campo → su forma, telar.campos): la declaración de cada uno, tal cual. Con él,
    #: `campos` queda con sus nombres (sin `estado`), `estados` sale de `campos.estado.valores` y `opciones` de los
    #: `valores` de cada lista
    declarados: dict = Field(default_factory=dict)

    @model_validator(mode="before")
    @classmethod
    def _campos_como_mapa(cls, datos):
        if not isinstance(datos, dict) or not isinstance(datos.get("campos"), dict):
            return datos
        mapa = datos["campos"]
        datos = {**datos, "campos": [str(k) for k in mapa if k != "estado"], "declarados": mapa}

        def nombres(valores) -> list[str]:
            return [str(v.get("valor") if isinstance(v, dict) else v) for v in valores]

        estado = mapa.get("estado")
        if isinstance(estado, dict) and isinstance(estado.get("valores"), list):
            datos["estados"] = nombres(estado["valores"])
        opciones = dict(datos.get("opciones") or {})
        for k, v in mapa.items():
            if k != "estado" and isinstance(v, dict) and v.get("tipo") == "lista" and isinstance(v.get("valores"), list):
                opciones[str(k)] = nombres(v["valores"])
        datos["opciones"] = opciones
        return datos


class Declaracion(BaseModel):
    """Un `.telar/productos.yaml`: el repositorio (su carpeta relativa a la raíz), qué es un producto y sus ideas."""

    repo: str = ""
    arquetipo: str
    nombre: str = "productos"
    campos: dict[str, str] = Field(default_factory=dict)
    ideas: Ideas = Field(default_factory=Ideas)


def _lugares(config) -> list[tuple[str, Path]]:
    from telar.perfil import carpeta_de_repo

    raiz = Path(config.raiz).expanduser().resolve()
    lugares = [("", raiz)]
    for repo in getattr(config, "repos", ()) or ():
        try:
            carpeta = carpeta_de_repo(config, repo)
            relativa = carpeta.relative_to(raiz).as_posix()
        except (ValueError, OSError):
            continue
        if relativa not in ("", "."):
            lugares.append((relativa, carpeta))
    return lugares


def _tipos(p) -> list[dict]:
    """Los tipos de `productos:`: uno (un mapa, la forma de antes) o varios (una lista de mapas), cada uno con su
    `arquetipo`. ValueError si no."""
    tipos = [p] if isinstance(p, dict) else p if isinstance(p, list) and p else None
    if tipos is None or not all(isinstance(t, dict) for t in tipos):
        raise ValueError("se esperaba «productos:» con su «arquetipo», o una lista de tipos, cada uno con el suyo")
    vistos: set[str] = set()
    for n, t in enumerate(tipos):
        donde = "productos" if isinstance(p, dict) else f"productos[{n}]"
        if not t.get("arquetipo"):
            raise ValueError(f"falta {donde}.arquetipo")
        if not isinstance(t.get("campos") or {}, dict):
            raise ValueError(f"{donde}.campos: se esperaba un mapa (campo: selector)")
        if str(t["arquetipo"]) in vistos:
            raise ValueError(f"{donde}: el arquetipo «{t['arquetipo']}» ya es de otro tipo")
        vistos.add(str(t["arquetipo"]))
    return tipos


def declaraciones(config) -> tuple[list[Declaracion], list[str]]:
    """Los `.telar/productos.yaml` de la raíz y de los repositorios de `[repos]`: una declaración por cada tipo de
    producto de cada uno, en su orden, todas con las mismas ideas. (las declaraciones, las fallas)."""
    salida, fallas = [], []
    for relativa, carpeta in _lugares(config):
        archivo = carpeta / ARCHIVO
        if not archivo.is_file():
            continue
        nombre = f"{relativa}/{ARCHIVO}" if relativa else str(ARCHIVO)
        try:
            datos = yaml.safe_load(archivo.read_text(encoding="utf-8")) or {}
            if not isinstance(datos, dict):
                raise ValueError("se esperaba «productos:» con su «arquetipo»")
            ideas = Ideas(**(datos.get("ideas") or {}))
            from telar import campos as mod_campos

            de_este = []
            for t in _tipos(datos.get("productos")):
                d = Declaracion(repo=relativa, arquetipo=str(t["arquetipo"]), nombre=str(t.get("nombre") or "productos"),
                                campos={str(k): str(v) for k, v in (t.get("campos") or {}).items()}, ideas=ideas)
                mod_campos.de_ideas(d)  # que su declaración de campos se entienda (ErrorDeCampos es un ValueError)
                de_este.append(d)
            salida.extend(de_este)
        except (OSError, ValueError, TypeError, yaml.YAMLError) as e:
            fallas.append(f"{nombre}: {e}")
    return salida, fallas


def tipos_por_carpeta(ctx) -> dict[str, str]:
    """La ruta de cada arquetipo que es un tipo de producto (`productos:` de un `.telar/productos.yaml`) → el nombre de ese
    tipo («servicios», «productos»). Lo usan la pantalla de proyectos (cada unidad dice el suyo, `producto`) y las listas
    que se derivan de los modos (telar.listas: van en «productos», y en ninguna otra)."""
    decl = declaraciones(ctx.config)[0]
    salida: dict[str, str] = {}
    for a in ctx.perfil.arquetipos:
        d = next((d for d in decl if a.nombre == d.arquetipo and a.ruta.startswith(f"{d.repo}/" if d.repo else "")), None)
        if d is not None:
            salida.setdefault(a.ruta, d.nombre)
    return salida


def _frontmatter(documento: Path) -> dict[str, str]:
    try:
        texto = documento.read_text(encoding="utf-8")[:4000]
    except OSError:
        return {}
    from telar.tipos.registro import REGISTRO

    try:
        return REGISTRO.leer(texto).campos
    except ValueError:
        return {}


def _campo(selector: str, *, ficha, documento: Path, partes: list[str]) -> str:
    """Un campo de un producto por su selector: `{titulo}`, `{campo:X}` (su tabla), `{frontmatter:x}`, `{ruta:N}`
    (la parte N de su carpeta, contada desde el repositorio; -1 es la última). Un texto sin llaves va tal cual."""
    from telar import lectura

    def uno(m: re.Match[str]) -> str:
        clave = m.group(1).strip()
        if clave.startswith("frontmatter:"):
            return _frontmatter(documento).get(clave.split(":", 1)[1].strip(), "")
        if clave.startswith("ruta:"):
            try:
                return partes[int(clave.split(":", 1)[1])]
            except (ValueError, IndexError):
                return ""
        return lectura.etiqueta("{" + clave + "}", ficha)

    return re.sub(r"\{([^{}]+)\}", uno, selector).strip()


def _carpeta(config, producto: str, d: Declaracion):
    from telar import cambios
    from telar.tipos.carpeta import Carpeta
    from telar.tipos.registro import REGISTRO

    return Carpeta(Path(config.raiz).expanduser() / producto / d.ideas.carpeta, REGISTRO,
                   anota=cambios.anotador(config, "ideas", lambda id: f"idea:{producto}/{id}"))


def _idea(producto: str, d: Declaracion, r, version: str) -> dict:
    return {"id": r.id, "direccion": f"idea:{producto}/{r.id}", "producto": producto, "version": version,
            "titulo": r.campos.get("titulo", "") or r.id, "estado": r.campos.get("estado", "") or d.ideas.estados[0],
            "campos": r.campos, "cuerpo": r.cuerpo, "ultima": r.historia[-1] if r.historia else "",
            "archivo": f"{producto}/{d.ideas.carpeta}/{r.id}.md", "tareas": []}


def _productos(ctx) -> tuple[list[tuple[Declaracion, str, object, Path]], list[Declaracion], list[str]]:
    """(cada producto con su declaración, ruta, arquetipo y documento; las declaraciones; las fallas)."""
    from telar import lectura

    decl, fallas = declaraciones(ctx.config)
    unidades = lectura.indice(ctx.perfil, Path(ctx.config.raiz))
    salida = []
    for d in decl:
        prefijo = f"{d.repo}/" if d.repo else ""
        for ruta, (arquetipo, documento) in unidades.items():
            if arquetipo.nombre == d.arquetipo and ruta.startswith(prefijo):
                salida.append((d, ruta, arquetipo, documento))
    return salida, decl, fallas


def listar(ctx) -> dict:
    """Los productos de todas las declaraciones, cada uno con su tipo, sus campos, sus ideas, sus repositorios y lo que
    lo usa (las unidades que lo nombran en un campo `referencia`, telar.programas.apuntan)."""
    from telar import lectura, programas, repositorios
    from telar.ordenes import _comun
    from telar.tipos.carpeta import NoExiste

    from telar import campos as mod_campos

    encontrados, decl, fallas = _productos(ctx)
    fuente = _comun.fuente_ficha(ctx.config)
    productos = []
    unidades, cache = lectura.indice(ctx.perfil, Path(ctx.config.raiz)), {}
    try:
        la_usan = programas.apuntan(ctx, unidades, cache) if encontrados else {}
    except Exception as e:  # noqa: BLE001 - sin lo que los usa, los productos se ven igual
        la_usan = {}
        fallas.append(f"lo que usa cada producto: {type(e).__name__}: {e}")
    for d, ruta, arquetipo, documento in encontrados:
        ficha = _comun.leer_ficha(documento, arquetipo, fuente)
        partes = ruta[len(d.repo) + 1:].split("/") if d.repo else ruta.split("/")
        ideas = []
        carpeta = _carpeta(ctx.config, ruta, d)
        for id in carpeta.ids():
            try:
                r, version = carpeta.leer(id)
                ideas.append(_idea(ruta, d, r, version))
            except (NoExiste, ValueError) as e:
                fallas.append(f"{ruta}/{d.ideas.carpeta}/{id}.md: {e}")
        # lo que se cambia del producto mismo (su estado, quién lo lleva: los campos de su arquetipo, telar.campos)
        try:
            editables, version = mod_campos.de_unidad(ctx, ruta, unidades=unidades, cache=cache, solo_suyos=True)
        except Exception as e:  # noqa: BLE001 - sin sus campos, el producto se ve igual
            editables, version = {}, ""
            fallas.append(f"{ruta}: sus campos: {e}")
        repos, malos = repositorios.de(ctx, ruta, unidades, cache)
        fallas.extend(f"{ruta}: {m}" for m in malos)
        productos.append({
            "ruta": ruta, "direccion": f"proyecto:{ruta}", "repo": d.repo,
            # de qué tipo es: su arquetipo y cómo llama ese tipo su `productos.yaml`
            "arquetipo": d.arquetipo, "tipo": d.nombre,
            "titulo": lectura.etiqueta(arquetipo.etiqueta, ficha, ctx.perfil.internos) or Path(ruta).name,
            "campos": {k: _campo(v, ficha=ficha, documento=documento, partes=partes) for k, v in d.campos.items()},
            "ideas": ideas, "editables": editables, "version": version,
            "repositorios": repos, "apuntan": la_usan.get(ruta, {}),
        })
    productos.sort(key=lambda p: p["titulo"].casefold())
    _con_tareas(ctx, productos, fallas)
    _con_hilos(ctx, productos, fallas)
    return {"declaraciones": [_con_editables(ctx, x) for x in decl], "productos": productos, "fallas": fallas}


def _con_editables(ctx, d: Declaracion) -> dict:
    """La declaración como JSON, con `ideas.editables`: los campos que se cambian en sus ideas (telar.campos), sin
    valores y con las personas ya resueltas, para que una tabla sepa sus columnas sin pedir cada idea."""
    from telar import campos as mod_campos

    salida = d.model_dump()
    try:
        cache: dict = {}
        salida["ideas"]["editables"] = {k: mod_campos.sin_valor(e) for k, e in
                                        mod_campos.de_idea(ctx, {"estado": "", "campos": {}}, d, cache).items()}
    except Exception:  # noqa: BLE001 - sin editables, las ideas se cambian como antes
        salida["ideas"]["editables"] = {}
    return salida


def _con_hilos(ctx, productos: list[dict], fallas: list[str]) -> None:
    """El hilo de cada idea (telar.hilo_unidad: el vinculado a su archivo), como el de un proyecto en `telar proyectos`:
    `hilo` ("" si no tiene), `vivo` y `hilo_en`, su máquina si es otra."""
    from telar import hilo_unidad
    from telar.ordenes import _comun

    ideas = [i for p in productos for i in p["ideas"]]
    if not ideas:
        return
    try:
        suyos = hilo_unidad.cual(ctx, _comun.tejer(ctx, con_ficha=False))
    except Exception as e:  # noqa: BLE001 - sin sus hilos, las ideas se ven igual
        suyos = {}
        fallas.append(f"los hilos de las ideas: {type(e).__name__}: {e}")
    for i in ideas:
        c = suyos.get(i["archivo"])
        i.update(hilo=c.hilo if c else "", vivo=bool(c and c.vivo), hilo_en=c.maquina if c else "")


def _con_tareas(ctx, productos: list[dict], fallas: list[str]) -> None:
    """Las tareas abiertas que nacieron de cada idea (las de `origen: idea:…`), en su idea; y cuántas tiene abiertas cada
    unidad que usa un producto (`tareas` en cada una de `apuntan`: las de su carpeta y las de más adentro). Sin tareas
    (`[tipos.tarea]` no declarado, o su máquina no contesta), las ideas van sin ellas y lo que usa un producto sin cuenta."""
    ideas = {i["direccion"]: i for p in productos for i in p["ideas"]}
    usan = [u for p in productos for xs in p["apuntan"].values() for u in xs]
    from telar.servicios import ErrorDeServicio
    from telar.servicios import tipos as st

    if not (ideas or usan) or not st.hay(ctx):
        return

    try:
        tareas = st.lista(ctx, "tarea").tareas
    except (ErrorDeServicio, OSError) as e:
        fallas.append(f"las tareas de las ideas: {e}")
        return
    # cuántas hay en cada carpeta, contando las de más adentro: la de un proyecto incluye las de sus subcarpetas
    por_carpeta: dict[str, int] = {}
    for t in tareas:
        if t.origen in ideas:
            ideas[t.origen]["tareas"].append({"id": t.id, "titulo": t.titulo, "estado": t.estado, "direccion": f"tarea:{t.id}"})
        partes = [x for x in (t.proyecto or "").strip("/").split("/") if x]
        for n in range(1, len(partes) + 1):
            carpeta = "/".join(partes[:n])
            por_carpeta[carpeta] = por_carpeta.get(carpeta, 0) + 1
    for u in usan:
        u["tareas"] = por_carpeta.get(u["ruta"].strip("/"), 0)


def opciones(ctx) -> list[dict[str, str]]:
    """Los productos para elegir uno (llevar una tarea a su backlog): [{"valor": ruta, "nombre": título}]."""
    from telar import lectura
    from telar.ordenes import _comun

    encontrados, _, _ = _productos(ctx)
    fuente = _comun.fuente_ficha(ctx.config)
    salida = [{"valor": ruta, "nombre": lectura.etiqueta(a.etiqueta, _comun.leer_ficha(doc, a, fuente), ctx.perfil.internos) or Path(ruta).name}
              for _, ruta, a, doc in encontrados]
    return sorted(salida, key=lambda x: x["nombre"].casefold())


def _declaracion_de(ctx, producto: str) -> Declaracion:
    producto = producto.strip().strip("/")
    for d, ruta, _, _ in _productos(ctx)[0]:
        if ruta == producto:
            return d
    raise ErrorDeProductos(f"«{producto}» no es un producto (ningún .telar/productos.yaml lo declara)", 404)


def _validar(d: Declaracion, campos: dict[str, str]) -> None:
    if "estado" in campos and campos["estado"] not in d.ideas.estados:
        raise ErrorDeProductos(f"estado «{campos['estado']}»: puede ser {', '.join(d.ideas.estados)}")
    for k, v in campos.items():
        permitidos = d.ideas.opciones.get(k)
        if permitidos and v and v not in permitidos:
            raise ErrorDeProductos(f"{k} «{v}»: puede ser {', '.join(permitidos)}")
        if "\n" in str(v):
            raise ErrorDeProductos(f"{k}: un campo es una sola línea")


def partir(direccion: str) -> tuple[str, str]:
    """`idea:<producto>/<id>` → (producto, id)."""
    resto = direccion.removeprefix("idea:").strip().strip("/")
    if "/" not in resto:
        raise ErrorDeProductos(f"«{direccion}» no es la dirección de una idea (idea:<producto>/<id>)", 404)
    producto, id = resto.rsplit("/", 1)
    return producto, id


def de_archivo(config, relativa: str) -> tuple[str, str] | None:
    """La idea cuyo archivo es `relativa` (a la raíz): (producto, id). None si no es el archivo de una idea, o si las
    declaraciones no se pueden leer. No lee el perfil: que ese producto lo sea lo dice `ver`."""
    if not relativa.endswith(".md"):
        return None
    ruta = Path(relativa.strip("/"))
    try:
        decl = declaraciones(config)[0]
    except OSError:
        return None
    for d in decl:
        sufijo = Path(d.ideas.carpeta).parts
        partes = ruta.parent.parts
        producto = "/".join(partes[:-len(sufijo)] if sufijo else partes)
        if producto and partes[len(partes) - len(sufijo):] == sufijo and (not d.repo or producto.startswith(f"{d.repo}/")):
            return producto, ruta.stem
    return None


def ver_con_tareas(ctx, direccion: str) -> dict:
    """`ver`, con las tareas abiertas que nacieron de ella."""
    idea = ver(ctx, direccion)
    _con_tareas(ctx, [{"ideas": [idea], "apuntan": {}}], [])
    return idea


def ver(ctx, direccion: str) -> dict:
    from telar.tipos.carpeta import NoExiste

    producto, id = partir(direccion)
    d = _declaracion_de(ctx, producto)
    try:
        r, version = _carpeta(ctx.config, producto, d).leer(id)
    except NoExiste as e:
        raise ErrorDeProductos(str(e), 404) from e
    return _idea(producto, d, r, version)


def cambiar(ctx, direccion: str, campos: dict[str, str], *, version: str | None = None, nota: str = "") -> dict:
    """Cambia campos de una idea (su estado al moverla en el tablero), con su línea en la historia."""
    from telar.tipos import registro
    from telar.tipos.carpeta import ErrorDeVersion, NoExiste

    producto, id = partir(direccion)
    d = _declaracion_de(ctx, producto)
    campos = {str(k): str(v).strip() for k, v in campos.items()}
    if "titulo" in campos and not campos["titulo"]:
        raise ErrorDeProductos("una idea sin título no se distingue de las otras")
    _validar(d, campos)
    try:
        r, nueva = _carpeta(ctx.config, producto, d).aplicar(id, registro.cambiar, campos, nota, version=version or None)
    except NoExiste as e:
        raise ErrorDeProductos(str(e), 404) from e
    except ErrorDeVersion as e:
        raise ErrorDeProductos(str(e), 409) from e
    return _idea(producto, d, r, nueva)


def crear(ctx, producto: str, titulo: str, campos: dict[str, str] | None = None, cuerpo: str = "") -> dict:
    """Una idea nueva en el backlog de un producto: el primer estado, y la fecha de hoy."""
    from telar.tipos import registro

    producto = producto.strip().strip("/")
    d = _declaracion_de(ctx, producto)
    titulo = " ".join(titulo.split())
    if not titulo:
        raise ErrorDeProductos("una idea sin título no se distingue de las otras")
    otros = {str(k): str(v).strip() for k, v in (campos or {}).items() if k not in ("titulo", "creada")}
    otros.setdefault("estado", d.ideas.estados[0])
    _validar(d, otros)
    carpeta = _carpeta(ctx.config, producto, d)
    carpeta.ruta.mkdir(parents=True, exist_ok=True)
    leeme = carpeta.ruta / "README.md"
    if not leeme.exists():
        leeme.write_text(LEEME, encoding="utf-8")
    r, version = carpeta.crear(registro.nuevo({"titulo": titulo, **otros, "creada": date.today().isoformat()}, cuerpo),
                               prefijo="I")
    return _idea(producto, d, r, version)


def desde_tarea(ctx, tarea: str, producto: str, campos: dict[str, str] | None = None) -> dict:
    """Una tarea que en realidad es una idea de un producto: la idea nace con su título y su texto (y `origen:
    tarea:T84`), y la tarea se descarta diciendo adónde fue. Si la tarea no se puede cerrar (cambió, ya estaba
    cerrada), la idea no queda: o se hacen las dos cosas o ninguna."""
    from telar.servicios import ErrorDeServicio
    from telar.servicios import tipos as st

    try:
        t = st.obtener(ctx, tarea.removeprefix("tarea:"))
    except ErrorDeServicio as e:
        raise ErrorDeProductos(str(e), e.codigo) from e
    if t.estado in ("hecha", "caduca", "descartada"):
        raise ErrorDeProductos(f"{t.id} ya está cerrada ({t.estado}): no hay nada que llevar", 409)
    # lo que la tarea sabía va con la idea: su texto, quién la llevaba y su historia (la tarea queda, descartada)
    otros = {"origen": f"tarea:{t.id}", **({"responsable": t.dueno} if t.dueno else {}), **(campos or {})}
    historia = [f"- {c.fecha}{' ' + c.hora if c.hora else ''} [{c.tipo}] {c.texto}".rstrip() for c in t.historia]
    cuerpo = "\n\n".join(x for x in [t.contexto.strip(), f"Venía de la tarea {t.id}"
                                      + (f" (nació de {t.origen})" if t.origen else "") + ":\n" + "\n".join(historia)] if x)
    idea = crear(ctx, producto, t.titulo, otros, cuerpo)
    try:
        st.aplicar(ctx, t.id, "cerrar", {"como": "descartada", "nota": f"es una idea de producto: {idea['direccion']}"},
                   version=t.version)
    except ErrorDeServicio as e:
        _carpeta(ctx.config, idea["producto"], _declaracion_de(ctx, idea["producto"])).borrar(idea["id"])
        raise ErrorDeProductos(f"no se pudo cerrar {t.id} ({e}): la idea no quedó", e.codigo) from e
    return {**idea, "tarea": t.id}


def nueva_tarea(ctx, direccion: str, titulo: str = "", *, vence: str = "", mas: dict | None = None) -> dict:
    """Una tarea operativa que nace de una idea (`proyecto`: su producto; `origen`: la idea). La idea la anota en su
    historia y la muestra mientras siga abierta. `mas`: quién la tiene, qué la cierra y lo que pida esa fila
    (telar.servicios.exigir.CAMPOS, y `estado`), que el repositorio del producto puede exigir, y los de TAMBIEN."""
    from telar.servicios import ErrorDeServicio, exigir
    from telar.objetos import quien_contesta
    from telar.servicios import tipos as st
    from telar.tipos import registro

    producto, id = partir(direccion)
    d = _declaracion_de(ctx, producto)
    i = ver(ctx, direccion)
    params = {"titulo": " ".join((titulo or i["titulo"]).split()), "proyecto": producto, "origen": i["direccion"],
              "salio_de": f"la idea {i['direccion']}", **({"mundo": d.ideas.mundo_tareas} if d.ideas.mundo_tareas
                                                          else {"area": d.ideas.area_tareas} if d.ideas.area_tareas else {}),
              **({"vence": vence} if vence else {})}
    mas = {k: str(v).strip() for k, v in (mas or {}).items() if str(v or "").strip()}
    if (raros := set(mas) - {*exigir.CAMPOS, *exigir.TAMBIEN, "estado"}):
        raise ErrorDeProductos(f"tarea no lleva {', '.join(sorted(raros))}: lleva titulo, vence, {', '.join((*exigir.CAMPOS, *exigir.TAMBIEN))} y estado", 422)
    pedido = {"titulo": params["titulo"], **({"vence": vence} if vence else {}), **mas}
    if (por := quien_contesta()).startswith("hilo:") and mas.get("quien_la_tiene", "agente") == "agente" and not mas.get("impedimento"):
        params["dueno"] = por.removeprefix("hilo:")  # la abre un agente: es suya
    try:
        t = st.crear(ctx, {**params, **mas}, orden=f"telar objeto {i['direccion']} tarea", pedido=pedido)
    except ErrorDeServicio as e:
        raise ErrorDeProductos(str(e), e.codigo, e.datos) from e
    _carpeta(ctx.config, producto, d).aplicar(id, registro.anotar, f"tarea {t.id}: {t.titulo}")
    return {**ver(ctx, direccion), "tarea": t.id, "tareas": [{"id": t.id, "titulo": t.titulo, "estado": t.estado,
                                                              "direccion": f"tarea:{t.id}"}]}
