"""`telar periodicos` — los procesos que corren solos, cada cierto tiempo o al cambiar algo: verlos, crearlos, cambiarlos.

    telar periodicos                              la lista: cuándo, qué, la próxima y la última corrida
    telar periodicos log <nombre> [--lineas N]    lo que escribió en sus últimas corridas
    telar periodicos nuevo <nombre> --cuando "0 9 * * 1-5" --comando "~/bin/resumen"
    telar periodicos nuevo <nombre> --cuando "0 */2 * * *" --mensaje "/correo" --hilo "✉ correo" [--max 2] [--de secretaria | --padre Faro] [--efimero no]
    telar periodicos nuevo <nombre> --cuando "30 20 * * 0-4" --mensaje "/planear" --agente secretaria --despues retro-dia
    telar periodicos nuevo <nombre> --al cambio:tareas --que completar [--quien '!hilo:Faro'] --comando "~/bin/tablero"
    telar periodicos editar <nombre> [--cuando …] [--comando …|--mensaje …] [--hilo …] [--descripcion …]
    telar periodicos pausar|activar|borrar <nombre>
    telar periodicos ahora <nombre>               correrlo ya, en segundo plano
    telar periodicos correr <nombre>              correrlo ya y esperar (lo que llama cron)
    telar periodicos aplicar                      escribir el bloque de telar en el crontab
    telar periodicos zona America/Santiago        en qué hora se leen los horarios
    telar periodicos horario "0 9 * * 1-5" [--n 3]   si se entiende, y sus próximas corridas
    telar periodicos calendario [--desde 2026-11-09] [--dias 7]   lo que corrió y lo que viene, día por día
    telar periodicos skills [--carpeta ~/trabajo]    las skills que tiene a mano el agente allí

Al editar, `--arg` se repite (con `=` si el valor empieza con guion: `--arg=--permission-mode`),
`--sin-args` los quita todos, y `--activo si|no` pausa o activa en la misma orden. `--despues` también
se repite (los procesos cuyo resultado usa este; `--sin-despues` los quita): es para verlo en el
calendario, cron no espera a nadie.

`--al cambio:<colección>` lo corre cuando algo de esa colección cambia, en cualquier máquina (telar.al_cambiar), en vez
de un horario o además de él. `--que`, `--direccion` y `--quien` (se repiten; con `!`, los que no) eligen cuáles de esos
cambios; lo que el mismo periódico escribe no lo hace correr nunca. Como mucho, una vez cada `--pausa` segundos y
`--por-hora` veces en una hora. Lo corre el nodo, no cron. Con editar, `--al ""` se lo quita y `--cuando ""`, el horario.

Se definen en `periodicos.toml`, al lado de config.toml, en la máquina que los corre; ver
`telar.periodicos`. Todo cambio hecho por aquí reescribe el crontab al tiro (`aplicar`). Los de un
módulo y los `[disparadores.x]` de la configuración, la forma de antes (telar.disparadores), también se listan
y corren aquí, pero se cambian donde se declaran.

Con `--en <remoto>` (o `[periodicos] en = "<remoto>"` en la config de esta máquina) la orden
corre en esa máquina de [remotos], por ssh: así el laptop ve y cambia los del servidor.
"""

from __future__ import annotations

import argparse
import shlex
import shutil
import subprocess
import sys
from datetime import datetime

from telar import periodicos as mod
from telar.ordenes import _comun

AYUDA = "Los procesos que corren solos, cada cierto tiempo o al cambiar algo: verlos, crearlos, cambiarlos."

VERBOS = ("ver", "log", "nuevo", "editar", "pausar", "activar", "borrar", "ahora", "correr", "aplicar", "zona",
          "horario", "skills", "calendario")


def _analizador():
    p = _comun.analizador("periodicos", AYUDA)
    p.epilog = __doc__
    p.add_argument("verbo", nargs="?", default="ver", choices=VERBOS)
    p.add_argument("nombre", nargs="?", default="", help="el proceso (o la zona, con `zona`)")
    p.add_argument("--cuando", default=None, help="el horario, en cron: minuto hora día mes día-semana")
    p.add_argument("--al", default=None, metavar="cambio:COLECCIÓN", help="al cambiar algo de esa colección (cambio:tareas)")
    p.add_argument("--que", action="append", default=None, help="con --al: solo si le pasó eso (completar); «!x», si no")
    p.add_argument("--direccion", action="append", default=None, help="con --al: solo si fue a eso (tarea:T84, «proyecto:*»)")
    p.add_argument("--quien", action="append", default=None, help="con --al: solo si lo hizo ese (persona, telar, hilo:Faro)")
    p.add_argument("--pausa", type=int, default=None, help=f"con --al: segundos entre dos corridas ({mod.PAUSA})")
    p.add_argument("--por-hora", dest="por_hora", type=int, default=None,
                   help=f"con --al: cuántas corridas en una hora, como mucho ({mod.POR_HORA})")
    p.add_argument("--comando", default=None, help="una línea de shell")
    p.add_argument("--mensaje", default=None, help="un prompt: abre un hilo con el agente")
    p.add_argument("--agente", default=None, help="con --mensaje: encargárselo a ese agente residente (su carpeta)")
    p.add_argument("--hilo", default=None, help="con --mensaje: el nombre del hilo")
    p.add_argument("--de", default=None, metavar="AGENTE",
                   help="con --mensaje y sin --agente: el agente residente del que es cada hilo que abre (su ícono, su mundo y "
                        "sus etiquetas), sin colgar de él (vacío: ninguno)")
    p.add_argument("--padre", default=None,
                   help="con --mensaje y sin --agente: el hilo del que cuelga cada hilo que abre, el de un proyecto (vacío: ninguno)")
    p.add_argument("--max", type=int, default=None, help="con --mensaje: cuántos abiertos a la vez, como mucho")
    p.add_argument("--efimero", choices=("si", "no"), default=None,
                   help="con --mensaje y sin --agente: cada hilo que abre se cierra solo, archivado, al terminar (de fábrica, sí)")
    p.add_argument("--arg", action="append", default=None, help="con --mensaje: un argumento más para el agente")
    p.add_argument("--carpeta", default=None, help="dónde corre (por defecto, el hogar)")
    p.add_argument("--descripcion", default=None, help="para qué es, en una línea")
    p.add_argument("--despues", action="append", default=None, metavar="PROCESO",
                   help="usa lo que deja ese otro proceso (se repite): para verlo en el calendario")
    p.add_argument("--sin-despues", dest="sin_despues", action="store_true", help="con editar: quitarle los --despues")
    p.add_argument("--desde", default=None, help="con calendario: el primer día (AAAA-MM-DD; por defecto, hoy)")
    p.add_argument("--dias", type=int, default=7, help="con calendario: cuántos días")
    p.add_argument("--manual", action="store_true", help=argparse.SUPPRESS)
    p.add_argument("--pausado", action="store_true", help="con nuevo: crearlo sin activarlo")
    p.add_argument("--activo", choices=("si", "no"), default=None, help="con editar: activarlo o pausarlo")
    p.add_argument("--sin-args", dest="sin_args", action="store_true", help="con editar: quitarle los argumentos")
    p.add_argument("--n", type=int, default=3, help="con horario: cuántas corridas")
    p.add_argument("--lineas", type=int, default=80, help="con log: cuántas")
    p.add_argument("--en", default=None, metavar="REMOTO", help="hacerlo en esa máquina de [remotos]; «aqui» para esta")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea")
    return p


def main(argv: list[str], ctx) -> int:
    o, codigo = _comun.parsear(_analizador(), argv)
    if o is None:
        return codigo
    en = o.en if o.en is not None else ctx.config.periodicos_en
    if en and en != "aqui":
        return _en_otra(ctx, en, argv)
    try:
        return _aqui(ctx, o)
    except mod.ErrorDePeriodicos as e:
        return _comun.queja(str(e))


def sin_en(argv: list[str]) -> list[str]:
    """argv sin el `--en` de aquí (`--en X` o `--en=X`), con `--en aqui`: allá no rebota."""
    resto, saltar = [], False
    for a in argv:
        if saltar:
            saltar = False
        elif a == "--en":
            saltar = True
        elif not a.startswith("--en="):
            resto.append(a)
    return [*resto, "--en", "aqui"]


def _en_otra(ctx, nombre: str, argv: list[str]) -> int:
    """En la otra máquina: por el bus, que lo corre su nodo; sin bus (o si no responde), por ssh."""
    from telar import alla
    from telar import bus as mod_bus

    if mod_bus.hay_bus(ctx.config):
        r = mod_bus.pedir(ctx.config, nombre, "periodicos", {"argv": sin_en(argv)}, espera=alla.ESPERA * 2 + 10)
        if r.get("ok"):
            sys.stdout.write(r.get("salida", ""))
            sys.stderr.write(r.get("error_salida", ""))
            return int(r.get("codigo", 1))
    return en_otra(ctx, nombre, "periodicos", argv)


def en_otra(ctx, nombre: str, orden_telar: str, argv: list[str], *, aqui: bool = True) -> int:
    """La misma orden de telar, en la otra máquina. La salida (texto o JSON) llega tal cual. `aqui`: con `--en aqui`, para
    que allá no rebote; una orden que no tiene esa opción (`mensaje`) va sin ella."""
    remoto = next((r for r in ctx.config.remotos if r.nombre == nombre), None)
    if remoto is None:
        return _comun.queja(f"no hay un remoto «{nombre}» en [remotos]")
    # si allá es un alias, no avisa: el nombre lo puso telar
    linea = f"PATH=$HOME/.local/bin:$PATH LANG=C.UTF-8 {_comun.SIN_AVISO_DE_ALIAS}=1 telar {orden_telar} " + shlex.join(sin_en(argv) if aqui else argv)
    orden = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", remoto.destino, "bash -lc " + shlex.quote(linea)]
    try:
        r = subprocess.run(orden, capture_output=True, text=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired) as e:
        return _comun.queja(f"{remoto.destino} no responde: {e}")
    sys.stdout.write(r.stdout)
    sys.stderr.write(r.stderr)
    return r.returncode


def _telar() -> str:
    """La ruta de telar para el crontab: absoluta, porque cron no trae el PATH de nadie."""
    return shutil.which("telar") or sys.argv[0]


def _aqui(ctx, o) -> int:
    destino = mod.ruta()
    archivo = mod.completo(mod.leer(destino), ctx.config)

    if o.verbo == "ver":
        datos = mod.resumen(ctx, archivo)
        if o.json:
            return _comun.escribir_json({"maquina": _maquina(), "archivo": str(destino), "zona": archivo.zona,
                                         "procesos": datos, "agentes": mod.agentes_de(ctx.config)})
        if not datos:
            print(_comun.tenue(f"no hay procesos periódicos en {destino}"))
        for d in datos:
            ult = d["ultima"]
            marca = "⏸" if not d["activo"] else ("✗" if ult.get("codigo") not in (None, 0) else "●")
            que = d["mensaje"] and (f"✦ {d['mensaje']}" + (f" → {d['agente']}" if d.get("agente") else "")) or d["comando"]
            print(f"{marca} {d['nombre']:<20} {d['cuando'] or d['al']:<18} {que}")
            detalle = [] if d["activo"] else ["pausado"]
            if d["proxima"]:
                detalle.append(f"próxima {d['proxima'][5:16].replace('T', ' ')}")
            if d["al"]:
                filtro = [f"{k} {' '.join(d[k])}" for k in mod.FILTROS if d[k]]
                detalle.append("al cambiar " + ", ".join([d["al"].partition(":")[2], *filtro]))
            if ult.get("inicio"):
                detalle.append(f"última {ult['inicio'][5:16].replace('T', ' ')} · {ult.get('resultado', 'corriendo')}"
                               + (f" · por {ult['por']}" if ult.get("por") else ""))
            print(_comun.tenue("    " + " · ".join(detalle)))
        return 0

    if o.verbo == "calendario":
        return _calendario(ctx, o, archivo, destino)

    if o.verbo == "horario":
        # nunca falla: dice si se entiende y, si no, por qué (el formulario lo muestra al escribir)
        try:
            h = mod.Horario(o.nombre)
            tz = mod.zona_info(archivo.zona)
            proximas, t = [], datetime.now(tz)
            for _ in range(max(1, min(o.n, 20))):
                t = h.proxima(t)
                if t is None:
                    break
                proximas.append(t.isoformat(timespec="minutes"))
            datos = {"valido": True, "cuando": h.texto, "proximas": proximas, "error": ""}
        except mod.ErrorDePeriodicos as e:
            datos = {"valido": False, "cuando": o.nombre, "proximas": [], "error": str(e)}
        if o.json:
            return _comun.escribir_json(datos)
        print("\n".join(x.replace("T", " ") for x in datos["proximas"]) if datos["valido"] else datos["error"])
        return 0 if datos["valido"] else 1

    if o.verbo == "skills":
        from pathlib import Path

        from telar import agente as mod_agente

        if not ctx.config.agente.nombre:
            return _comun.queja("no hay agente: [agente] nombre en config.toml")
        carpeta = Path(o.carpeta or "~").expanduser()
        skills = mod_agente.obtener(ctx.config.agente.nombre, ctx.config).skills(carpeta)
        lista = [{"nombre": x["nombre"], "descripcion": x.get("descripcion", ""), "origen": x.get("origen", "")} for x in skills]
        if o.json:
            return _comun.escribir_json({"carpeta": str(carpeta), "skills": lista})
        for x in lista:
            print(f"/{x['nombre']}  " + _comun.tenue(x["descripcion"][:100]))
        return 0

    if o.verbo == "log":
        _requerir(archivo, o.nombre)
        texto = mod.log(ctx.config, o.nombre, max(1, o.lineas))
        return _comun.escribir_json({"nombre": o.nombre, "log": texto}) if o.json else (print(texto) or 0)

    if o.verbo == "correr":
        p = _requerir(archivo, o.nombre)
        r = mod.correr(ctx, p, manual=o.manual)
        return _comun.escribir_json({"nombre": p.nombre, **r}) if o.json else (print(f"{p.nombre}: {r['resultado']}") or (0 if r["codigo"] == 0 else 1))

    if o.verbo == "ahora":
        p = _requerir(archivo, o.nombre)
        # suelto: quien pidió (el dashboard) no espera a que termine; lo ve en la última corrida
        subprocess.Popen([_telar(), "periodicos", "correr", p.nombre, "--en", "aqui", "--manual"], stdin=subprocess.DEVNULL,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        return _hecho(o, f"{p.nombre}: corriendo", nombre=p.nombre)

    if o.verbo == "aplicar":
        mod.aplicar(archivo, _telar())
        de_cron = [p for p in archivo.procesos if p.cuando]
        return _hecho(o, f"crontab al día: {sum(1 for p in de_cron if p.activo)} activo(s) de {len(de_cron)}")

    # lo que cambia el archivo; un proceso de un módulo se cambia en su modulo.toml
    de_modulo = archivo.por_nombre(o.nombre) if o.verbo in ("editar", "pausar", "activar", "borrar") and o.nombre else None
    if de_modulo and de_modulo.disparador:
        return _comun.queja(f"«{o.nombre}» lo declara la configuración ([disparadores.{o.nombre}] en "
                            f"{ctx.config.origen or 'config.toml'}): se cambia ahí (y después `telar periodicos aplicar`)")
    if de_modulo and de_modulo.modulo:
        m = next((x for x in ctx.config.modulos if x.nombre == de_modulo.modulo), None)
        return _comun.queja(f"«{o.nombre}» lo trae el módulo {de_modulo.modulo}: se cambia en "
                            f"{m.carpeta / 'modulo.toml' if m else 'su modulo.toml'} (y después `telar periodicos aplicar`)")
    if o.verbo == "zona":
        archivo.zona = o.nombre.strip()
        mod.zona_info(archivo.zona)
        hecho = f"zona: {archivo.zona or 'la de la máquina'}"
    elif o.verbo == "nuevo":
        if not o.nombre:
            return _comun.queja("¿cómo se llama? telar periodicos nuevo <nombre> --cuando … --comando …")
        # el nombre de un disparador de reloj o de cambio tampoco: anotarían su corrida en el mismo archivo
        # (telar.periodicos.choques)
        de_config = next((d for d in getattr(ctx.config, "disparadores", ()) if d.nombre == o.nombre and d.tipo != "tecla"), None)
        if de_config is not None:
            return _comun.queja(f"«{o.nombre}» ya es [disparadores.{o.nombre}] en {ctx.config.origen or 'config.toml'}:"
                                " elige otro nombre")
        previo = archivo.por_nombre(o.nombre)
        if previo is not None and previo.modulo:
            return _comun.queja(f"«{o.nombre}» ya lo trae el módulo {previo.modulo}: elige otro nombre")
        if previo is not None:
            return _comun.queja(f"ya hay un proceso «{o.nombre}»: telar periodicos editar {o.nombre}")
        p = mod.Proceso(nombre=o.nombre, cuando=o.cuando or "", al=o.al or "", **_filtros(o),
                        pausa=mod.PAUSA if o.pausa is None else o.pausa,
                        por_hora=mod.POR_HORA if o.por_hora is None else o.por_hora, comando=o.comando or "", mensaje=o.mensaje or "",
                        agente=o.agente or "", de=o.de or "", padre=o.padre or "",
                        hilo=o.hilo or "", max_abiertos=o.max or 1, efimero=None if o.efimero is None else o.efimero == "si", argumentos=tuple(o.arg or ()),
                        carpeta=o.carpeta or "", descripcion=o.descripcion or "", activo=not o.pausado,
                        despues=_despues(o.despues, archivo))
        p.validar()
        archivo.procesos.append(p)
        hecho = f"{p.nombre}: creado"
    elif o.verbo == "editar":
        _requerir(archivo, o.nombre)
        campos = {k: v for k, v in (("cuando", o.cuando), ("al", o.al), ("pausa", o.pausa), ("por_hora", o.por_hora), ("comando", o.comando), ("mensaje", o.mensaje), ("agente", o.agente),
                                     ("hilo", o.hilo), ("de", o.de), ("padre", o.padre), ("max_abiertos", o.max), ("argumentos", o.arg),
                                     ("carpeta", o.carpeta), ("descripcion", o.descripcion)) if v is not None}
        campos.update(_filtros(o))
        if o.sin_args:
            campos["argumentos"] = ()
        if o.despues is not None or o.sin_despues:
            campos["despues"] = _despues(o.despues, archivo)
        if o.activo is not None:
            campos["activo"] = o.activo == "si"
        if o.efimero is not None:
            campos["efimero"] = o.efimero == "si"
        if not campos:
            return _comun.queja("¿qué cambio? --cuando, --al, --que, --direccion, --quien, --pausa, --por-hora, --comando, --mensaje, --agente, --hilo, --de, --padre, --max, --efimero, --arg, --sin-args,"
                                " --carpeta, --descripcion, --activo, --despues, --sin-despues")
        mod.cambiar(archivo, o.nombre, **campos)
        hecho = f"{o.nombre}: cambiado ({', '.join(campos)})"
    elif o.verbo in ("pausar", "activar"):
        _requerir(archivo, o.nombre)
        mod.cambiar(archivo, o.nombre, activo=o.verbo == "activar")
        hecho = f"{o.nombre}: {'activo' if o.verbo == 'activar' else 'pausado'}"
    else:  # borrar
        p = _requerir(archivo, o.nombre)
        archivo.procesos.remove(p)
        hecho = f"{p.nombre}: borrado (el anterior queda en {destino.name}.anterior)"
    mod.escribir(destino, archivo)
    try:
        mod.aplicar(archivo, _telar())
    except mod.ErrorDePeriodicos as e:
        # el archivo ya cambió: que no parezca hecho del todo, que cron sigue con lo de antes
        raise mod.ErrorDePeriodicos(f"{hecho} en {destino.name}, pero el crontab sigue como estaba ({e}): "
                                    "`telar periodicos aplicar` cuando se pueda") from e
    return _hecho(o, hecho + _no_corre(ctx, archivo.por_nombre(o.nombre)), nombre=o.nombre)


def _filtros(o) -> dict:
    """Los `--que`, `--direccion` y `--quien` que se dieron, cada uno con sus textos; uno vacío (`--que ""`) lo quita."""
    return {k: tuple(x.strip() for x in v if x.strip()) for k in mod.FILTROS if (v := getattr(o, k)) is not None}


def _no_corre(ctx, p: mod.Proceso | None) -> str:
    """Si uno que corre al cambiar no va a correr desde aquí, por qué. "" si corre."""
    from telar import bus as mod_bus

    if p is None or not p.al or not p.activo:
        return ""
    if not mod.corren_aqui(ctx.config):
        return f" (ojo: al cambiar corren en {ctx.config.periodicos_en}, no aquí)"
    return "" if mod_bus.hay_bus(ctx.config) else " (ojo: sin bus no hay nodo que oiga el cambio)"


def _despues(nombres: list[str] | None, archivo: mod.Archivo) -> tuple[str, ...]:
    """Los `--despues`, sin repetir y cada uno un proceso que existe (aquí o en un módulo). Separados por comas
    también vale: así los manda el formulario."""
    salida: list[str] = []
    for x in nombres or ():
        for n in (y.strip() for y in x.split(",")):
            if n and n not in salida:
                salida.append(n)
    falta = [n for n in salida if archivo.por_nombre(n) is None]
    if falta:
        hay = ", ".join(x.nombre for x in archivo.procesos) or "ninguno"
        raise mod.ErrorDePeriodicos(f"--despues: no hay un proceso «{falta[0]}» (hay: {hay})")
    return tuple(salida)


_DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]


def _calendario(ctx, o, archivo: mod.Archivo, destino) -> int:
    """Lo que corrió y lo que viene, día por día: lo que dibuja el calendario del dashboard."""
    from datetime import date

    tz = mod.zona_info(archivo.zona)
    try:
        desde = date.fromisoformat(o.desde) if o.desde else datetime.now(tz).date()
    except ValueError:
        return _comun.queja(f"--desde: «{o.desde}» no es una fecha (AAAA-MM-DD)")
    dias = max(1, min(o.dias, 31))
    ahora = datetime.now(tz)
    procesos = mod.resumen(ctx, archivo, ahora)
    de_cada = mod.corridas(ctx, archivo, desde, dias, ahora)
    for d in procesos:
        d["corridas"] = de_cada.get(d["nombre"], [])
    if o.json:
        return _comun.escribir_json({"maquina": _maquina(), "archivo": str(destino), "zona": archivo.zona,
                                     "desde": desde.isoformat(), "dias": dias, "ahora": ahora.isoformat(timespec="minutes"),
                                     "procesos": procesos, "agentes": mod.agentes_de(ctx.config)})
    marcas = {"bien": "●", "corrio": "●", "fallo": "✗", "saltado": "○", "corriendo": "◐", "falto": "!", "proxima": "·",
              "pausado": "⏸", "sin-registro": " "}
    todas = sorted(((c, d["nombre"]) for d in procesos for c in d["corridas"]), key=lambda x: (x[0]["en"], x[1]))
    dia = ""
    for c, nombre in todas:
        if c["dia"] != dia:
            dia = c["dia"]
            f = date.fromisoformat(dia)
            print(f"\n{_DIAS[f.weekday()]} {f.day}/{f.month}")
        print(f"  {c['min'] // 60:02d}:{c['min'] % 60:02d} {marcas.get(c['estado'], '?')} {nombre}"
              + _comun.tenue(f"  {c.get('resultado', '')}"[:90] if c.get("resultado") else ""))
    return 0


def _requerir(archivo: mod.Archivo, nombre: str) -> mod.Proceso:
    p = archivo.por_nombre(nombre) if nombre else None
    if p is None:
        hay = ", ".join(x.nombre for x in archivo.procesos) or "ninguno"
        raise mod.ErrorDePeriodicos(f"no hay un proceso «{nombre}» (hay: {hay})")
    return p


def _hecho(o, texto: str, **extra) -> int:
    if o.json:
        return _comun.escribir_json({"ok": True, "hecho": texto, **extra})
    print(texto)
    return 0


def _maquina() -> str:
    from telar import espejo

    return espejo.nombre_de_esta_maquina()

