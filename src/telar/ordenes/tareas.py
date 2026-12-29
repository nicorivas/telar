"""`telar tareas validar` e `indice` — revisar las tareas que un repositorio guarda en la carpeta de cada proyecto, y
poner al día su índice.

    telar tareas validar                       las de todas las carpetas que se declaran
    telar tareas validar proyectos/faro        las de esa carpeta, y las de las que tiene adentro
    telar tareas validar --json                lo mismo, como contrato
    telar tareas indice [carpeta] [--json]     rehacer el índice de cada README («## Pendientes») desde los archivos
    telar tareas indice --fusionar %O %A %B %L %P %S %X %Y      el driver de git `telar-indice` (telar.fusion_indice)
    telar tareas fusionar %O %A %B %L %P %S %X %Y               el driver de git `telar-tarea` (telar.fusion_tarea)

Las que viven junto a lo suyo (`<carpeta>/tareas/<id>.md`, lo que declara el `.telar/tareas.yaml` de su repositorio: docs/
perfil.md) las escriben también personas con un editor. Esto dice qué le falta a cada una, y no cambia nada:

    1  campos obligatorios (titulo, estado, cierra_cuando, sobre, creada; dueno si alguien la trabaja) y rutas de `sobre`
    2  que quien_la_tiene y estado calcen
    3  que diga a quién espera, o qué le impide a un agente hacerla
    4  que una cerrada diga cuándo, y por qué si no se hizo
    5  que las abiertas, y solo ellas, estén en el índice del README de su carpeta («## Pendientes»), si lo tiene; y que
       ninguna casilla abierta del README copie una tarea (se marca o se une: telar objeto tarea:<casilla> unir)
    6  que exista toda tarea y toda decisión que nombra (una decisión que no está aquí es un aviso: puede vivir en otro
       repositorio)

Avisa además, por carpeta, cada casilla abierta (`- [ ]`) de un README.md o un HANDOFF.md que no enlaza a su tarea: ahí una
casilla no es una tarea. Una lista que no es de tareas se deja afuera con `<!-- no son tareas -->` en la línea de antes.

Sale con 0 si no hay nada que corregir (los avisos no cuentan), con 1 si hay, con 2 si no se pudo revisar. Las tareas se ven y se cambian con
`telar objeto tarea:`.

`indice` reescribe cada línea con la forma que escribe telar desde su tarea, saca las de las cerradas, agrega en su lugar
por id las abiertas que faltan y deja lo escrito a mano donde está. Un choque de git que cae solo dentro del índice se resuelve; uno que cae
fuera deja el README como está. Si hay un rebase o un merge a medias, escribe y dice qué sigue; si no, commitea. Un README
sin «## Pendientes» no se toca. Sale con 0 si todo quedó al día, y con 1 si algún README tiene choques fuera del índice o
no se pudo escribir.

Para que `git pull` también fusione el índice sin choque (telar ya lo hace en lo que sube), con `README.md
merge=telar-indice` en el `.gitattributes` del repositorio:

    git config merge.telar-indice.driver "telar tareas indice --fusionar %O %A %B %L %P %S %X %Y"

`fusionar` es lo mismo para el archivo de una tarea que cambió en dos máquinas a la vez (el encabezado clave por clave, y la
historia con las líneas de los dos lados), con `**/tareas/*-????.md merge=telar-tarea` en el `.gitattributes`:

    git config merge.telar-tarea.driver "telar tareas fusionar %O %A %B %L %P %S %X %Y"
"""

from __future__ import annotations

from telar.ordenes import _comun
from telar.tareas_de_carpeta import MARCA_NO_TAREAS

AYUDA = ("Revisar las tareas que un repositorio guarda en la carpeta de cada proyecto (qué les falta), y rehacer el índice de "
         "su README.")


def main(argv: list[str], ctx) -> int:
    if argv[:2] == ["indice", "--fusionar"]:
        from telar import fusion_indice

        return fusion_indice.main(argv[2:])  # el driver de git: sin configuración ni nada más
    if argv[:1] == ["fusionar"]:
        from telar import fusion_tarea

        return fusion_tarea.main(argv[1:])
    p = _comun.analizador("tareas", AYUDA)
    p.epilog = __doc__
    p.add_argument("que", choices=["validar", "indice"],
                   help="validar: decir qué le falta a cada una; indice: rehacer el índice de cada README")
    p.add_argument("carpeta", nargs="?", default="", help="la de un proyecto, o una que tenga varios (todas, si no se dice)")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea (docs/contratos.md)")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    if o.que == "indice":
        return _indice(ctx, o)

    from telar.servicios import ErrorDeServicio, validar_tareas

    try:
        r = validar_tareas.validar(ctx, o.carpeta)
    except ErrorDeServicio as e:
        return _comun.queja(str(e))
    if o.json:
        _comun.escribir_json(r.model_dump(mode="json"))
        return 1 if r.hallazgos else 0
    archivo = None
    for h in r.hallazgos:
        if h.archivo != archivo:
            print(("\n" if archivo else "") + _comun.fuerte(h.archivo))
            archivo = h.archivo
        print(f"  {h.comprobacion}  {h.motivo}")
    if r.hallazgos:
        print()
    tareas = f"{r.revisadas} tarea{'s' if r.revisadas != 1 else ''} en {len(r.carpetas)} carpeta{'s' if len(r.carpetas) != 1 else ''}"
    n = len(r.hallazgos)
    print(f"{tareas}: " + (f"{n} hallazgo{'s' if n != 1 else ''} en {len({h.archivo for h in r.hallazgos})} archivos"
                           if n else "nada que corregir"))
    for h in r.avisos:
        print(_comun.tenue(f"aviso: {h.archivo}: {h.motivo}"))
    if r.casillas:
        print(_comun.tenue(f"aviso: {casillas_en_palabras(r.casillas)}. Cada una pasa a su archivo (telar objeto tarea:<id> "
                           f"a_archivo) o sobra; una lista que no es de tareas lleva antes {MARCA_NO_TAREAS}"))
    for c in r.casillas:
        print(f"\n{_comun.fuerte(c.carpeta)}  {c.cuantas}")
        for x in c.lista:
            print(f"  {x.archivo.rpartition('/')[2]}:{x.linea}  {x.texto}")
    for x in r.sin_comprobar:
        print(_comun.tenue(f"no se pudo comprobar {x}"))
    return 1 if r.hallazgos else 0


def casillas_en_palabras(casillas) -> str:
    """«3 casillas abiertas sin su tarea en 2 carpetas»."""
    n, m = sum(c.cuantas for c in casillas), len(casillas)
    return (f"{n} casilla{'s' if n != 1 else ''} abierta{'s' if n != 1 else ''} sin su tarea en {m} "
            f"carpeta{'s' if m != 1 else ''}")


def _indice(ctx, o) -> int:
    from telar.servicios import ErrorDeServicio, indice_tareas

    try:
        r = indice_tareas.regenerar(ctx, o.carpeta)
    except ErrorDeServicio as e:
        return _comun.queja(str(e))
    malos = sum(1 for x in r.indices if x.estado in ("choque-fuera", "fallo"))
    if o.json:
        _comun.escribir_json(r.model_dump(mode="json"))
        return 1 if malos else 0
    for x in r.indices:
        cambios = [f"{len(v)} {k}" for k, v in (("agregadas", x.agregadas), ("quitadas", x.quitadas),
                                                 ("reescritas", x.reescritas)) if v]
        linea = {"al-dia": "al día", "reescrito": ", ".join(cambios) or "reescrito", "sin-bloque": "sin «## Pendientes»: no se toca",
                 "sin-readme": "sin README", "choque-fuera": x.detalle, "fallo": f"no se pudo: {x.detalle}"}[x.estado]
        if x.choques == "resueltos":
            linea += " (resolví los choques de git del índice)"
        print(f"{_comun.fuerte(x.archivo)}  {linea}")
        if x.desconocidas:
            print(_comun.tenue(f"  enlaza a {', '.join(x.desconocidas)}, que no son de ninguna tarea: lo dejé"))
        if x.sigue:
            print(f"  {x.sigue}")
    return 1 if malos else 0
