"""`telar campos` — los campos que se cambian en cada tipo de unidad, y declararlos sin abrir el perfil.

    telar campos                                     por repositorio y arquetipo, lo que declara cada perfil
    telar campos agregar charla estado tipo=lista "valores=idea, en curso, dada" "vacio=sin estado"
                                                     qué líneas agregaría al perfil, sin escribir
    telar campos agregar charla estado … --si        hacerlo, commitear ese archivo y (si es el de la raíz) subirlo
    telar campos agregar charla estado --como proyecto --si
                                                     igual al que ya declara otro arquetipo de ese repositorio
    telar campos cambiar charla estado "nombre=estado de la charla" vacio= --si
                                                     cambia esas claves; una vacía la quita
    telar campos quitar charla estado --si           lo escrito en los documentos queda

    telar campos cambiar charla estado "valores={de: docs/vocabularios.yaml, lista: estados}" --si
                                                     sus valores salen de una lista de un YAML del repositorio
    telar campos cambiar charla estado "valores=idea, en curso, contada" --renombrar dada=contada --si
                                                     y entonces cambiarlos los escribe en ese archivo, no en el perfil. Uno
                                                     que ese archivo declara `fijo` no se quita ni se renombra

Cada `clave=valor` es una de docs/perfil.md, «Los campos que se cambian». Los valores de una lista van separados por comas;
los que llevan nombre o clase, como en YAML: `valores=[{valor: dada, clase: terminada}, idea]`. `--repo`, si dos perfiles
llaman igual a un arquetipo. Es lo mismo que ⚙ proyectos › campos (telar.perfil_campos): cambia solo las líneas del campo,
y en un repositorio que no es el de la raíz queda commiteado y lo sube la próxima sincronización; con `--local`, en ninguno.

Sale con 0 si quedó hecho (o dicho, sin `--si`), con 1 si quedó escrito pero git no lo commiteó o no lo subió, y con 2 si no
se pudo.
"""

from __future__ import annotations

from telar import campos as mod_campos
from telar import perfil_campos
from telar.ordenes import _comun
from telar.servicios import ErrorDeServicio

AYUDA = "Los campos que se cambian en cada tipo de unidad: verlos, y agregar, cambiar o quitar uno del perfil."
#: las claves que no son un texto
LISTAS = ("valores", "vacios", "a")
DE_YAML = ("sinonimos", "min", "max", "largo", "entero", "abierta")


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("campos", AYUDA)
    p.epilog = __doc__
    p.add_argument("verbo", nargs="?", default="", choices=["", "agregar", "cambiar", "quitar"], help="agregar · cambiar · quitar")
    p.add_argument("arquetipo", nargs="?", default="", help="el arquetipo, como lo llama su perfil")
    p.add_argument("campo", nargs="?", default="", help="la clave del campo (estado, plazo)")
    p.add_argument("declaracion", nargs="*", metavar="clave=valor", help="su declaración; al cambiar, solo lo que cambia")
    p.add_argument("--repo", default=None, help="el repositorio, si dos tienen ese arquetipo (la raíz: --repo '')")
    p.add_argument("--como", default="", metavar="ARQUETIPO", help="con agregar: igual al que declara ese arquetipo")
    p.add_argument("--renombrar", action="append", default=[], metavar="ANTES=AHORA",
                   help="al cambiar los valores de un archivo: uno que cambió de nombre, y conserva lo demás que dice")
    p.add_argument("--si", action="store_true", help="hacerlo: sin esto, solo dice qué haría")
    p.add_argument("--local", action="store_true", help="commitear sin subir")
    p.add_argument("--json", action="store_true", help="lo que hay o lo que pasó, como JSON")
    o, codigo = _comun.parsear(p, argv, mezclado=True)
    if o is None:
        return codigo
    if not o.verbo:
        return _ver(ctx, o)
    if not o.arquetipo or not o.campo:
        return _comun.queja(f"falta el arquetipo y el campo: telar campos {o.verbo} <arquetipo> <campo>")
    try:
        repo = _repo(ctx, o)
        como = {"seco": not o.si, "diferido": False, **({"subir": False} if o.local else {})}
        if o.verbo == "quitar":
            r = perfil_campos.quitar(ctx, repo, o.arquetipo, o.campo, **como)
        else:
            pedido = {**(perfil_campos.copia(ctx, repo, o.como, o.campo) if o.como else {}), **_pares(o.declaracion)}
            if o.verbo == "agregar":
                r = perfil_campos.agregar(ctx, repo, o.arquetipo, o.campo, pedido, **como)
            else:
                r = perfil_campos.cambiar(ctx, repo, o.arquetipo, o.campo, pedido, renombra=_renombra(o.renombrar), **como)
    except (ErrorDeServicio, ValueError) as e:
        return _comun.queja(str(e))
    if o.json:
        _comun.escribir_json(r)
    else:
        _decir(r)
    # con --si, 1 si git no lo dejó como se pidió
    return 1 if r.get("commit") in ("fallo", "choque", "apartado") or (r["sube"] and r.get("commit") == "commiteado") else 0


def _decir(r: dict) -> None:
    for linea in r["diff"].splitlines():
        print(_comun.verde(linea) if linea.startswith("+") else _comun.rojo(linea) if linea.startswith("-") else _comun.tenue(linea))
    if r.get("escritas"):
        n = r["escritas"]
        print(f"{_comun.plural(n, 'documento')} {'dice' if n == 1 else 'dicen'} algo en «{r['campo']}»: queda escrito ahí, y deja de verse")
    if r["seco"] and r["cambio"]:
        print(_comun.tenue(f"nada escrito · con --si, {r['aviso']}"))
    else:
        print(r["aviso"])


def _repo(ctx, o) -> str:
    """El repositorio del arquetipo: el pedido, o el único que lo declara."""
    if o.repo is not None:
        return o.repo
    suyos = list(dict.fromkeys(a.repo for a in ctx.perfil.arquetipos if a.nombre == o.arquetipo))
    if len(suyos) > 1:
        raise ValueError(f"«{o.arquetipo}» está en más de un perfil: dilo con --repo ({', '.join(repr(x) for x in suyos)})")
    if not suyos:
        hay = ", ".join(dict.fromkeys(str(a.nombre) for a in ctx.perfil.arquetipos))
        raise ValueError(f"ningún perfil declara un arquetipo «{o.arquetipo}»: {hay}")
    return suyos[0]


def _renombra(pares: list[str]) -> dict[str, str]:
    salida = {}
    for x in pares:
        antes, _, ahora = (y.strip() for y in x.partition("="))
        if not antes or not ahora:
            raise ValueError(f"--renombrar {x}: va como ANTES=AHORA")
        salida[antes] = ahora
    return salida


def _pares(palabras: list[str]) -> dict:
    """`clave=valor` → la declaración. ValueError si algo no calza."""
    import yaml

    salida = {}
    for x in palabras:
        k, igual, v = x.partition("=")
        k, v = k.strip(), v.strip()
        if not igual or k not in mod_campos.CLAVES:
            raise ValueError(f"«{x}» no es clave=valor de un campo: {', '.join(perfil_campos.ORDEN)}")
        if k in DE_YAML or k in LISTAS and v.startswith(("[", "{")):
            try:
                salida[k] = yaml.safe_load(v)
            except yaml.YAMLError as e:
                raise ValueError(f"{k}: no se entiende «{v}» ({' '.join(str(e).split())})") from e
        else:
            salida[k] = [y.strip() for y in v.split(",") if y.strip()] if k in LISTAS else v
    return salida


def _ver(ctx, o) -> int:
    repos = perfil_campos.para_la_configuracion(ctx)
    if o.repo is not None:
        repos = [r for r in repos if r["repo"] == o.repo]
    if o.json:
        return _comun.escribir_json({"repositorios": repos})
    for r in repos:
        print(_comun.fuerte(r["nombre"]) + _comun.tenue(f"  ·  {r['archivo'] or 'sin .telar/perfil.yaml'}"))
        for c in r["carpetas"]:
            print(f"\n  {_comun.fuerte(str(c['arquetipo']))}  {_comun.tenue(c['ruta'])}  ({_comun.plural(c['unidades'], 'unidad', 'unidades')})")
            for x in c["campos"]:
                elige = ", ".join((v.get("nombre") or v["valor"]) + (" (fijo)" if v.get("fijo") else "") for v in x.get("valores", []))
                f = x.get("fuente")
                de = f"de {f['de']} › {f['lista']}" + (f" sin {', '.join(f['excepto'])}" if f.get("excepto") else "") + (f", y no se lee: {f['error']}" if f.get("error") else "") if f else ""
                dice = " · ".join(y for y in (x["tipo"], elige, de, "" if x.get("vacio") else "obligatorio", x.get("fijo", "")) if y)
                print(f"    {x['clave']:<16} {_comun.tenue(dice)}")
            if not c["campos"]:
                print(_comun.tenue("    no declara campos"))
        print()
    return 0
