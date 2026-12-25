"""`telar tmux` — el socket de tmux de telar: cuál es, y mudarlo fuera de /tmp.

    telar tmux socket [--json]                 el socket con que telar habla con tmux en esta máquina
    telar tmux mudar-socket --seco             todo lo que haría la mudanza, sin tocar nada (solo lee)
    telar tmux mudar-socket [--hasta FECHA] [--avisar HILO] [--carpeta C]
                                               la mudanza: anota, activa, mata el servidor viejo por su ruta,
                                               reinicia telar serve y revive los hilos (telar.socket_propio)
    telar tmux mudar-socket --revivir FOTO     solo revivir, desde la foto de una mudanza que se cortó
    telar tmux programar --a FECHA --hasta FECHA [--avisar HILO] [--escribir]
                                               las órdenes exactas para programarla en esta máquina, fuera de tmux
                                               (launchd o systemd), y para desprogramarla. No programa nada: con
                                               --escribir (macOS) deja el plist en su lugar, sin cargarlo

La mudanza reinicia tmux: corre fuera de tmux (desde launchd o systemd, a una hora acordada), nunca desde un hilo, que
moriría con ella. `--hasta` es el tope: pasada esa hora no hace nada (un laptop que despierta tarde no reinicia tmux
de sorpresa). Sin `[tmux] carpeta` en la configuración telar usa el socket de siempre, y desplegar esto no cambia nada
hasta la mudanza. docs/configuracion.md, «[tmux]».
"""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

from telar.mux import tmux as mod_tmux
from telar.ordenes import _comun

AYUDA = "El socket de tmux de telar: cuál es, y mudarlo fuera de /tmp (con el reinicio de tmux)."


def _fecha(texto: str, opcion: str) -> datetime:
    try:
        return datetime.fromisoformat(texto.strip().replace(" ", "T"))
    except ValueError as e:
        raise ValueError(f"{opcion}: «{texto}» no es una fecha y hora (2026-12-04T23:00)") from e


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("tmux", AYUDA)
    p.epilog = __doc__
    p.add_argument("verbo", choices=("socket", "mudar-socket", "programar"))
    p.add_argument("--json", action="store_true")
    p.add_argument("--seco", action="store_true", help="mudar-socket: decir lo que haría, sin tocar nada")
    p.add_argument("--carpeta", default=mod_tmux.CARPETA_PROPIA,
                   help=f"la carpeta del socket nuevo (su TMUX_TMPDIR; de fábrica {mod_tmux.CARPETA_PROPIA})")
    p.add_argument("--desde", default="", help="mudar-socket: el socket viejo (de fábrica, el que telar usa ahora)")
    p.add_argument("--hasta", default="", help="mudar-socket: pasada esta hora (2026-12-04T23:30) no hace nada")
    p.add_argument("--avisar", default="", metavar="HILO", help="al terminar, mandarle el informe a ese hilo")
    p.add_argument("--sin-servicios", dest="sin_servicios", action="store_true",
                   help="mudar-socket: no detener ni arrancar telar serve (para probar)")
    p.add_argument("--revivir", default="", metavar="FOTO", help="mudar-socket: solo revivir desde esa foto (.json)")
    p.add_argument("--a", dest="a", default="", help="programar: cuándo (2026-12-04T23:00)")
    p.add_argument("--escribir", action="store_true",
                   help="programar, en macOS: dejar el plist del trabajo en ~/Library/LaunchAgents (sin cargarlo)")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo

    if o.verbo == "socket":
        datos = {"socket": str(mod_tmux.ruta_socket()), "carpeta": mod_tmux.carpeta_fija(),
                 "configurada": ctx.config.tmux_carpeta, "de_siempre": str(mod_tmux.socket_de_siempre())}
        if o.json:
            return _comun.escribir_json(datos)
        print(datos["socket"])
        return 0

    from telar import socket_propio

    try:
        hasta = _fecha(o.hasta, "--hasta") if o.hasta else None
        cuando = _fecha(o.a, "--a") if o.a else None
    except ValueError as e:
        return _comun.queja(str(e))

    if o.verbo == "programar":
        if cuando is None or hasta is None:
            return _comun.queja("programar: ¿cuándo? --a 2026-12-04T23:00 --hasta 2026-12-04T23:30")
        if hasta <= cuando:
            return _comun.queja("--hasta va después de --a")
        r = socket_propio.como_programar(cuando, hasta, o.avisar, o.carpeta)
        if o.escribir:
            if not r.get("texto_plist"):
                return _comun.queja("--escribir es para launchd (macOS); con systemd, la orden de programar basta")
            plist = Path(r["plist"])
            plist.parent.mkdir(parents=True, exist_ok=True)
            plist.write_text(r["texto_plist"], encoding="utf-8")
            print(f"dejé {plist} (sin cargar). Para programarlo: {r['programar_cargar']}")
            print(f"para desprogramarlo: {r['desprogramar']}")
            return 0
        if o.json:
            return _comun.escribir_json(r)
        _mostrar_programa(r)
        return 0

    foto = None
    if o.revivir:
        try:
            foto = socket_propio.Foto.de_dict(json.loads(Path(o.revivir).expanduser().read_text(encoding="utf-8")))
        except (OSError, ValueError, TypeError) as e:
            return _comun.queja(f"no pude leer la foto {o.revivir}: {e}")
    inf = socket_propio.mudar(ctx.config, carpeta=o.carpeta, viejo=Path(o.desde) if o.desde else None, seco=o.seco,
                              con_servicios=not o.sin_servicios, avisar=o.avisar, hasta=hasta, foto_guardada=foto)
    return 0 if inf.bien else 1


def _mostrar_programa(r: dict) -> None:
    print(f"# en esta máquina ({r['sistema']})")
    if r.get("texto_plist"):
        print(f"\n## programar: deja el trabajo en {r['plist']} y lo carga")
        print(f"cat > {r['plist']} <<'EOF'\n{r['texto_plist']}EOF")
        print(r["programar_cargar"])
    else:
        print("\n## programar")
        print(r["programar"])
    print("\n## desprogramar (antes de que corra, o para limpiar después)")
    print(r["desprogramar"])
    print("\n## ver")
    print(r["ver"])
    print(_comun.tenue(f"\n(lo que diga la mudanza queda en: {r['registro']}; y su informe, en "
                       "<estado>/mudar-socket/informe-<hora>.md)"))
