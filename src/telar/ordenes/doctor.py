"""`telar doctor` — qué está en su sitio, qué no, y qué hacer con lo que no.

Una revisión por cosa que puede fallar, y cada falla con su arreglo escrito al
lado. Nada de esto cambia nada: doctor mira y dice.

Sale con 0 si no hay fallas y con 1 si hay alguna, para que se pueda encadenar.
Un aviso no es una falla: telar funciona sin perfil, sin proveedores y sin
ganchos, solo hace menos.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import shlex
import shutil
import subprocess
import time
from pathlib import Path

from telar import estado as mod_estado
from telar import lectura, productos
from telar.config import ruta_config
from telar.mux import ErrorDeMux
from telar.mux import obtener as obtener_mux
from telar.ordenes import _comun
from telar.perfil import NOMBRE_ARCHIVO, NOMBRE_LOCAL, carpeta_de_repo, ruta_de_repo
from telar.proveedores import REGISTRO

AYUDA = "Revisar multiplexor, sesión, perfil, proveedores y ganchos."

OK, AVISO, FALLA = "ok", "aviso", "falla"

#: cómo puede verse la ficha de una pestaña de proveedor (`vista`), además de como la de una tarea: `lectura`, para leerla
#: con calma (pagina/src/vistas/dashboard/leer.ts)
VISTAS_DE_FICHA = ("lectura",)
MARCA = {OK: "✓", AVISO: "·", FALLA: "✗"}


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("doctor", AYUDA)
    p.add_argument("--json", action="store_true", help="las revisiones, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo

    abiertos = _abiertos(ctx)
    revisiones: list[dict] = []
    revisiones += _configuracion(ctx)
    revisiones += _raiz(ctx)
    revisiones += _multiplexor(ctx)
    revisiones += _socket_tmux(ctx)
    revisiones += _perfil(ctx)
    revisiones += _vocabularios(ctx)
    revisiones += _capas(ctx)
    revisiones += _carpeta_telar(ctx)
    revisiones += _repos(ctx)
    dichos: set[Path] = set()  # los repositorios de «commits sin subir»: su causa se dice ahí, y una vez
    sin_subir = _sin_subir(ctx, dichos)
    revisiones += _traer_solos(ctx, dichos)
    revisiones += _modulos(ctx)
    revisiones += _temas(ctx)
    revisiones += _horarios(ctx)
    revisiones += _columnas(ctx)
    revisiones += _listas(ctx)
    revisiones += _commits(ctx)
    revisiones += sin_subir
    revisiones += _vistas(ctx)
    revisiones += _retirados(ctx)
    revisiones += _agentes(ctx)
    revisiones += _argumentos_vivos(ctx)
    revisiones += _agentes_de_otras(ctx)
    revisiones += _interlocutores(ctx)
    revisiones += _periodicos(ctx)
    revisiones += _atajos_de_pestanas(ctx)
    revisiones += _deseado(ctx)
    revisiones += _estado(ctx)
    revisiones += _vinculos(ctx, abiertos)
    revisiones += _gemelos(ctx)
    revisiones += _hilos_por_unidad(ctx)
    revisiones += _sin_proyecto(ctx)
    revisiones += _version_mux(ctx)
    revisiones += _terminales()
    revisiones += _disco_frenado()
    revisiones += _https_delante()
    revisiones += _ganchos_vivos(ctx)
    revisiones += _ficha(ctx)
    revisiones += _proveedores(ctx)
    revisiones += _tareas_del_tipo(ctx)
    revisiones += _tareas_de_carpeta(ctx)
    revisiones += _mundos_de_las_tareas(ctx)
    revisiones += _mis_tareas(ctx, dichos)
    revisiones += _cada_vista(ctx)
    revisiones += _ganchos(ctx, abiertos)
    revisiones += _remotos(ctx)
    revisiones += _servidor(ctx)

    fallas = [r for r in revisiones if r["estado"] == FALLA]

    if o.json:
        _comun.escribir_json({"ok": not fallas, "revisiones": revisiones})
        return 1 if fallas else 0

    ancho = shutil.get_terminal_size((100, 24)).columns
    for r in revisiones:
        print(f"  {MARCA[r['estado']]} {r['nombre']:<14} {_comun.recortar(r['dice'], ancho - 20)}")
        if r["arreglo"] and r["estado"] != OK:
            # un arreglo de varias líneas (el TOML que hay que copiar) va sangrado bajo la flecha
            print(_comun.tenue(f"      → {r['arreglo']}".replace("\n", "\n        ")))
    print()
    if fallas:
        print(_comun.fuerte(_comun.plural(len(fallas), "falla")))
    else:
        print(_comun.fuerte("sin fallas"))
    return 1 if fallas else 0


def _remotos(ctx) -> list[dict]:
    """Por cada máquina de `[remotos]`: que responda, y que tenga lo que un hilo necesita allá."""
    from telar import remoto as mod_remoto

    salida = []
    for r in ctx.config.remotos:
        for bien, dice in mod_remoto.revisar(r, mod_remoto.principal(ctx.config, r)):
            salida.append(_r(f"remoto {r.nombre}", OK if bien else FALLA, dice))
    return salida


def _activo(unidad: str) -> bool | None:
    """Si un servicio de sistema está activo; None si no se puede saber (sin systemctl)."""
    import subprocess

    if not shutil.which("systemctl"):
        return None
    try:
        r = subprocess.run(["systemctl", "is-active", "--quiet", unidad], timeout=5)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return r.returncode == 0


def _servidor(ctx, *, spool: Path | None = None, ayudante: Path = Path("/usr/local/sbin/telar-alojar"),
              registro: Path = Path("/etc/telar/alojados.d"), sockets: Path | None = None, usuario: str = "",
              activo=None) -> list[dict]:
    """En el servidor que aloja a otras personas (telar.alojamiento, telar.puerta): el ayudante de root y su buzón,
    la puerta (su servicio, su versión, el socket de quien administra) y que cada alojado activo esté en el registro
    con su cuenta de Tailscale. En una máquina que no administra el bus ni tiene puerta, nada."""
    import getpass

    from telar import alojamiento, puerta, unirse

    activo = activo or _activo
    sockets = sockets or puerta.SOCKETS
    usuario = usuario or getpass.getuser()
    hay_puerta = puerta.CONFIG.exists()
    try:
        alojados = {n: a for n, a in alojamiento.leer().items() if a.get("estado") == "activo"}
    except alojamiento.ErrorDeAlojamiento as e:
        return [_r("alojamiento", FALLA, str(e))]
    if not unirse.administra_aqui() and not hay_puerta:
        return []
    salida: list[dict] = []

    # el ayudante de root: sin él, aprobar un lugar queda esperando para siempre
    spool = spool or alojamiento.SPOOL
    if not ayudante.exists():
        salida.append(_r("ayudante", FALLA if alojados else AVISO, f"no está instalado ({ayudante}): aprobar un lugar no hace nada",
                         "servidor/README.md, «Alojar a otras personas»"))
    else:
        malo = ""
        try:
            st = spool.stat()
            if st.st_uid != os.getuid() or st.st_mode & 0o077:
                malo = f"{spool} tiene que ser tuya y privada (700)"
            elif not (spool / "pendientes").is_dir() or not (spool / "resultados").is_dir():
                malo = f"faltan {spool}/pendientes o {spool}/resultados"
        except OSError:
            malo = f"no existe {spool}"
        vigia = activo("telar-alojar.path")
        if malo:
            salida.append(_r("ayudante", FALLA, malo, "servidor/README.md, «Alojar a otras personas»"))
        elif vigia is False:
            salida.append(_r("ayudante", FALLA, "telar-alojar.path no está activo: nadie atiende los pedidos",
                             "sudo systemctl enable --now telar-alojar.path"))
        else:
            salida.append(_r("ayudante", OK, f"instalado, con su buzón en {spool}"))

    if not hay_puerta:
        if alojados:
            salida.append(_r("puerta", AVISO, "sin puerta: cada alojado tiene su propio puerto de página",
                             "servidor/README.md, «La puerta: una dirección para todos»"))
        return salida

    # la puerta: su servicio, su versión, y que quien administra también esté detrás de ella
    est = puerta.estado(usuario) or {}
    if activo("telar-puerta") is False:
        salida.append(_r("puerta", FALLA, "el servicio telar-puerta no está activo: nadie entra por la dirección del servidor",
                         "sudo systemctl restart telar-puerta · journalctl -u telar-puerta -n 30"))
    elif not est.get("version"):
        salida.append(_r("puerta", FALLA, f"no está instalada en {puerta.INSTALADA}", "sudo sh servidor/telar-puerta-instalar …"))
    elif est.get("atras"):
        salida.append(_r("puerta", AVISO, f"va en la {est['version']} y telar en la {est['telar']}",
                         est.get("actualizar") or "sudo sh servidor/telar-puerta-instalar …"))
    else:
        salida.append(_r("puerta", OK, f"{est.get('url') or puerta.CONFIG} · {est['version']}"))
    tabla = puerta.leer_tabla(puerta.CONFIG, registro)
    for x in tabla.problemas:
        salida.append(_r("puerta", AVISO, x))
    if est.get("administra"):
        sock = puerta.socket_de(usuario, sockets)
        if not sock.exists():
            salida.append(_r("puerta", FALLA, f"tu telar no escucha para la puerta ({sock}): entras y no hay nadie",
                             f"telar instalar --web-socket {sock} --si (y reiniciar telar-serve)"))

    # cada alojado activo: en el registro, con la cuenta con que la puerta lo reconoce, y su carpeta del socket
    for n in sorted(alojados):
        try:
            d = json.loads((registro / f"{n}.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            salida.append(_r(f"alojado {n}", FALLA, f"no está en {registro}: el ayudante no lo terminó de armar",
                             f"telar servidor aprobar {n} (retoma lo que quedó a medias)"))
            continue
        if not d.get("tailscale"):
            salida.append(_r(f"alojado {n}", FALLA, "sin su cuenta de Tailscale en el registro: la puerta no lo deja entrar",
                             f"agregar \"tailscale\": \"<su cuenta>\" en {registro / (n + '.json')} (root)"))
        elif not (sockets / n).is_dir():
            salida.append(_r(f"alojado {n}", FALLA, f"no existe {sockets / n}: su telar no tiene dónde escuchar",
                             f"sudo systemd-tmpfiles --create /etc/tmpfiles.d/telar-alojado-{n}.conf"))
        else:
            salida.append(_r(f"alojado {n}", OK, f"{d['tailscale']} → {n}"))
    return salida


def _r(nombre: str, estado: str, dice: str, arreglo: str = "") -> dict:
    return {"nombre": nombre, "estado": estado, "dice": dice, "arreglo": arreglo}


def _abiertos(ctx) -> frozenset[str] | None:
    """Los nombres de hilo que el multiplexor muestra ahora, o None si no se le pudo preguntar.

    `None` no es «ninguno»: es «no se sabe». Con la sesión caída, todo el estado
    quedaría acusado de colgar de tabs que no existen, y sería falso: existen, están
    esperando un `telar tejer`.
    """
    try:
        mux = obtener_mux(ctx.config)
        disponible = getattr(mux, "disponible", None)
        if disponible is not None and not disponible():
            return None
        if not mux.viva():
            return None
        return frozenset(h.nombre for h in mux.hilos())
    except ErrorDeMux:
        return None


def _sin_ventana(ctx, llaves, abiertos: frozenset[str] | None) -> list[str]:
    """De esas llaves del estado, las que no son ningún tab ni están archivadas.

    Archivar es una decisión y no tener ventana es su consecuencia normal; lo que
    queda después de descontarlas es lo que de verdad quedó huérfano.
    """
    if abiertos is None:
        return []
    est = mod_estado.abrir(ctx.config)
    try:
        archivados = est.archivados()
    except mod_estado.ErrorDeEstado:
        archivados = set()
    return sorted(set(llaves) - abiertos - archivados)


def _configuracion(ctx) -> list[dict]:
    cfg = ctx.config
    if cfg.origen:
        return [_r("config", OK, f"{cfg.origen}")]
    return [
        _r(
            "config",
            AVISO,
            f"sin archivo; todo por defecto (se buscaría en {ruta_config()})",
            "telar init",
        )
    ]


def _raiz(ctx) -> list[dict]:
    raiz = Path(ctx.config.raiz)
    if not raiz.exists():
        return [_r("raíz", FALLA, f"{raiz} no existe", "corrige `raiz` en la configuración")]
    if not raiz.is_dir():
        return [_r("raíz", FALLA, f"{raiz} no es una carpeta", "corrige `raiz`")]
    return [_r("raíz", OK, str(raiz))]


def _temas(ctx) -> list[dict]:
    """Los temas de la raíz (`<raiz>/.telar/temas.toml`, telar.temas): que se lean, que estén commiteados (si no, las otras
    máquinas no los ven), los que un modo o un mundo nombra y no hay, y los que solo están en esta máquina."""
    import subprocess

    from telar import git, temas

    cfg = ctx.config
    archivo_raiz = getattr(cfg, "temas_archivo", None)
    n = temas.nombre_raiz(archivo_raiz)
    salida = []
    if getattr(cfg, "temas_error", ""):
        salida.append(_r("temas", FALLA, f"los de {n} no se leen, y no se aplican: {cfg.temas_error}",
                         "arréglalo a mano (si es un choque de git, deja una versión) o vuelve a la de git: "
                         f"git checkout -- {archivo_raiz}"))
    faltan = getattr(cfg, "temas_faltan", ())
    if faltan:
        salida.append(_r("temas", AVISO, f"un modo o un mundo nombra un tema que no hay: {', '.join(faltan)} (la página "
                         "pone el del modo)", "créalo en ⚙ temas, o cámbiale el tema en ⚙ mundos / ⚙ modos"))
    if archivo_raiz is not None and archivo_raiz.exists():
        repo = git.repositorio(archivo_raiz)
        if repo is not None:
            r = subprocess.run(["git", "-C", str(repo), "status", "--porcelain", "--", str(archivo_raiz)],
                               capture_output=True, text=True)
            if r.stdout.strip():
                salida.append(_r("temas", AVISO, f"{archivo_raiz} tiene cambios sin commitear: las otras máquinas no los ven",
                                 "telar temas subir"))
    solo_aqui = [t for t, d in (getattr(cfg, "temas_donde", {}) or {}).items() if d.get("maquina") and not d.get("raiz")]
    if archivo_raiz is not None and solo_aqui:
        salida.append(_r("temas", AVISO, f"solo en esta máquina: {', '.join(solo_aqui)}",
                         "telar temas migrar --ver (y sin --ver, para que valgan en todas)"))
    if not salida and archivo_raiz is not None:
        salida.append(_r("temas", OK, f"en {n}: {archivo_raiz}" if archivo_raiz.exists()
                                     else f"en {n}: todavía sin temas ({archivo_raiz})"))
    return salida


def _horarios(ctx) -> list[dict]:
    """Los mundos (`<raiz>/.telar/mundos.toml` y lo que agrega `[mundos]` de esta máquina, telar.mundos_raiz): que el archivo se
    lea y esté commiteado, lo que no calza entre la raíz y esta máquina, los mundos que solo hay en esta, lo que esta pisa, y
    dos horarios que se pisan (a esa hora no rige ninguno de los dos)."""
    import subprocess

    from telar import git, mundos_raiz, temas
    from telar import horario as mod_horario

    cfg = ctx.config
    if not getattr(cfg, "mundos", ()) and not getattr(cfg, "mundos_error", ""):
        return []
    archivo_raiz = getattr(cfg, "mundos_archivo", None)
    n = temas.nombre_raiz(archivo_raiz)
    salida = []
    if getattr(cfg, "mundos_error", ""):
        salida.append(_r("mundos", FALLA, f"los de {n} no se leen: {cfg.mundos_error}",
                         "arréglalo a mano (si es un choque de git, deja una versión) o vuelve a la de git: "
                         f"git checkout -- {archivo_raiz}"))
    for c in mundos_raiz.choques_de(cfg):
        salida.append(_r("horarios", AVISO, f"{mod_horario.decir_choque(c)}: a esa hora no rige ninguno de los dos, sino "
                         f"el de fuera ({cfg.mundos_fuera or 'ambos'})", "acorta uno en ⚙ mundos › horario"))
    for s in getattr(cfg, "mundos_sobran", ()):
        salida.append(_r("mundos", AVISO, s, "déjalo igual en los dos: "
                         f"{archivo_raiz} y [mundos] de la configuración de esta máquina"))
    if archivo_raiz is not None and archivo_raiz.exists():
        repo = git.repositorio(archivo_raiz)
        if repo is not None:
            r = subprocess.run(["git", "-C", str(repo), "status", "--porcelain", "--", str(archivo_raiz)],
                               capture_output=True, text=True)
            if r.stdout.strip():
                salida.append(_r("mundos", AVISO, f"{archivo_raiz} tiene cambios sin commitear: las otras máquinas no los ven",
                                 "telar mundos subir"))
    donde = getattr(cfg, "mundos_donde", {}) or {}
    solo_aqui = [m for m, d in (donde.get("mundos") or {}).items() if d == "maquina"]
    campos = donde.get("campos") or {}
    pisa = [f"{k} de {m}" for m, c in campos.items() if m not in solo_aqui for k, d in c.items()
            if d == "maquina" and k in mundos_raiz.CAMPOS and k not in mundos_raiz.SE_SUMAN]
    pisa += ["fuera"] if donde.get("fuera") == "maquina" else []
    if archivo_raiz is not None and (solo_aqui or pisa):
        que = [f"hay mundos que solo existen en esta máquina ({', '.join(solo_aqui)})"] if solo_aqui else []
        que += [f"esta máquina dice lo suyo ({', '.join(pisa)})"] if pisa else []
        salida.append(_r("mundos", AVISO, f"{' y '.join(que)}: en las otras no es así",
                         "telar mundos migrar (lo muestra; con --si, los deja en la raíz para todas)"))
    if not salida:
        salida.append(_r("mundos", OK, f"en {n}: {archivo_raiz}" if archivo_raiz is not None
                                     else "en esta máquina (la configuración no dice raiz)"))
    return salida


def _columnas(ctx) -> list[dict]:
    """Las columnas elegidas de las listas de proyectos, por qué se agrupan y sus filtros (`<raiz>/.telar/dashboard.toml`, telar.columnas_raiz): que se lean,
    que estén commiteadas (si no, las otras máquinas no las ven) y las que solo valen en esta. Sin ninguna, nada."""
    import subprocess

    from telar import columnas_raiz, git, temas

    cfg = ctx.config
    archivo_raiz = getattr(cfg, "columnas_archivo", None)
    if archivo_raiz is None:
        return []
    n = temas.nombre_raiz(archivo_raiz)
    salida = []
    if getattr(cfg, "columnas_error", ""):
        salida.append(_r("columnas", FALLA, f"las de {n} no se leen, y no se aplican: {cfg.columnas_error}",
                         "arréglalo a mano (si es un choque de git, deja una versión) o vuelve a la de git: "
                         f"git checkout -- {archivo_raiz}"))
    repo = git.repositorio(archivo_raiz) if archivo_raiz.exists() else None
    if repo is not None:
        r = subprocess.run(["git", "-C", str(repo), "status", "--porcelain", "--", str(archivo_raiz)], capture_output=True, text=True)
        if r.stdout.strip():
            salida.append(_r("columnas", AVISO, f"{archivo_raiz} tiene cambios sin commitear: las otras máquinas no los ven",
                             f"telar commit -m 'columnas' -- {archivo_raiz}"))
    solo_aqui = list(dict.fromkeys(columnas_raiz.nombre_de(k) for donde in ("columnas_donde", "agrupar_donde", "filtros_donde")
                                   for k, d in (getattr(cfg, donde, {}) or {}).items() if d == "maquina"))
    if solo_aqui:
        salida.append(_r("columnas", AVISO, f"solo en esta máquina: {', '.join(solo_aqui)} (las otras muestran, agrupan o filtran otra cosa)",
                         "cámbialas una vez en la página (⚙ proyectos): pasan a valer en todas"))
    if not salida and archivo_raiz.exists():
        salida.append(_r("columnas", OK, f"en {n}: {archivo_raiz}"))
    return salida


def _listas(ctx) -> list[dict]:
    """Los tipos de la pantalla de proyectos (telar.listas): los modos que todavía los dicen, que es la forma de antes, y
    las carpetas que nombran y ya no declara ningún perfil. Que su archivo se lea y esté commiteado lo dice `_columnas`."""
    from telar import listas

    salida = []
    de_antes = listas.en_modos(ctx.config)
    hay = ctx.config.dashboard_listas
    if de_antes:
        cuales = "; ".join(f"[modos.{m}] {', '.join(claves)}" for m, claves in de_antes.items())
        salida.append(_r("tipos", AVISO, "qué es proyecto, negocio o iniciativa lo dicen los modos, la forma de antes: "
                         f"{cuales}" + ("; ya hay tipos declarados, así que no se leen" if hay else ""),
                         "telar proyectos --migrar lo muestra, y con --si lo pasa a los tipos (⚙ proyectos)"))
    rutas = {a.ruta for a in ctx.perfil.arquetipos}
    perdidas = [f"{r} («{x.nombre}»)" for x in hay for r in x.carpetas if r not in rutas]
    if perdidas:
        salida.append(_r("tipos", AVISO, f"carpetas de un tipo que ningún perfil declara: {', '.join(perdidas)}",
                         "sácalas en ⚙ proyectos, o revisa la ruta del arquetipo en el perfil de su repositorio"))
    if hay and not salida:
        salida.append(_r("tipos", OK, "los de la pantalla de proyectos: " + ", ".join(x.nombre for x in hay)
                         + (" (solo en esta máquina)" if ctx.config.listas_donde == "maquina" and ctx.config.columnas_archivo else "")))
    return salida


#: cuánto puede llevar un commit automático sin subir antes de ser una falla: lo que tarda en ir solo, con sus reintentos
SIN_SUBIR_YA = 5 * 60


def _hace(segundos: float) -> str:
    m = max(0, int(segundos // 60))
    return f"{m} min" if m < 60 else f"{m // 60} h" if m < 48 * 60 else f"{m // 1440} días"


def _sin_subir(ctx, dichos: set[Path] | None = None) -> list[dict]:
    """Lo que la persona hizo en la página (y lo que telar commitea solo) y sigue solo en esta máquina, por repositorio, con
    la antigüedad del más viejo y por qué (telar.git.sin_subir). Con más de `SIN_SUBIR_YA`, es una falla; en un repositorio
    con `subir = false` lo pidió la persona, y es un aviso; en uno que telar sube en su vuelta (`[al_dia] traer`), es una
    falla si la vuelta no pudo o ya debió pasar. Los repositorios que nombra quedan en `dichos`."""
    from telar import git, repos_al_dia

    no_suben = set()
    for r in getattr(ctx.config, "repos", ()) or ():
        if r.subir is False:
            no_suben.add(carpeta_de_repo(ctx.config, r))
    salida = []
    for d in git.sin_subir(Path(ctx.config.estado)):
        repo, commits = Path(d["repo"]), d["commits"]
        lleva = time.time() - min(c["cuando"] for c in commits)
        junta = repos_al_dia.por_juntar(ctx.config, repo)
        fallo = d["fallo"] or bool(junta and junta[0])
        # en uno de `traer`, dos vueltas para subirlos; si ni así, la vuelta no está corriendo
        plazo = SIN_SUBIR_YA + (2 * repos_al_dia.cada(ctx.config) if junta and not fallo else 0)
        if lleva < plazo and not fallo:
            continue  # recién hechos: van subiendo
        if dichos is not None:
            dichos.add(repo.resolve())
        pedido, espera = repo.resolve() in no_suben, junta is not None and not fallo  # `espera`: nada falló, y la vuelta no pasó
        uno = len(commits) == 1
        titulos = "; ".join(f"«{c['titulo'][:60]}»" for c in commits[:3]) + (f" y {len(commits) - 3} más" if len(commits) > 3 else "")
        porque = "lo dice su `subir = false`" if pedido else "la vuelta de `[al_dia]` que los sube no ha pasado (¿corre telar serve?)" if espera else junta[1] if junta and junta[0] else d["motivo"] or "no quedó dicho por qué"
        en = f"cd {shlex.quote(d['repo'])} && "
        if not d["arriba"]:
            remoto = (git._git(repo, "remote").stdout.split() or ["origin"])[0]
            arreglo = f"dale una rama de arriba, que los sube: {en}git push -u {shlex.quote(remoto)} {shlex.quote(d['rama'])}"
        else:
            arreglo = f"súbelos: {en}telar commit --subir" + (" (si choca, júntalo a mano o sincroniza)" if fallo else "")
            if not fallo and not pedido and not espera:
                arreglo += "; para que suban al tiro, `subir = true` en su `[repos]`"
        salida.append(_r("commits sin subir", FALLA if lleva >= SIN_SUBIR_YA and not pedido else AVISO,
                         f"{repo.name}: {_comun.plural(len(commits), 'commit')} de telar solo en esta máquina, "
                         f"{'de hace' if uno else 'el más viejo de hace'} {_hace(lleva)}: {porque} ({titulos})", arreglo))
    return salida


def _commits(ctx, tope: int = 5) -> list[dict]:
    """Los commits que telar hace solo (tareas, campos, temas, horarios, comentarios) y que fallaron sin que nadie lo
    viera: los que siguen sin commitear o dejaron afuera lo de otros (telar.git.sin_resolver), los más nuevos primero. Los que
    se commitearon y no subieron, por repositorio, en `_sin_subir`."""
    from telar import git

    fallos = [d for d in git.sin_resolver(Path(ctx.config.estado)) if d["que"] != "sin-subir"]
    salida = []
    for d in fallos[:tope]:
        repo = Path(d["repo"])
        que, _, resto = (d.get("detalle") or d["estado"]).partition("\n")
        cuales = ", ".join(d["rutas"][:3]) + (f" y {len(d['rutas']) - 3} más" if len(d["rutas"]) > 3 else "")
        cuando = d["fecha"][5:16].replace("T", " ")
        if d["que"] == "sin-commit":
            dice = f"{cuales} no se commiteó ({cuando}): {que}"
            arreglo = ("corrige lo que dice y commitéalo: " + shlex.join(
                ["telar", "commit", "-m", d["mensaje"], "--", *(str(repo / r) for r in d["rutas"])]))
        else:
            dice, arreglo = f"al subir {cuales} ({cuando}) quedó afuera lo de otros", que
        salida.append(_r("commits", AVISO, dice, arreglo + (f"\n{resto}" if resto else "")))
    if len(fallos) > tope:
        salida.append(_r("commits", AVISO, f"y {len(fallos) - tope} más sin commitear",
                         f"están en {Path(ctx.config.estado) / 'commits.log'}, con \"automatico\": true"))
    return salida


def _multiplexor(ctx) -> list[dict]:
    nombre = ctx.config.multiplexor
    try:
        mux = obtener_mux(ctx.config)
    except ErrorDeMux as e:
        return [
            _r("multiplexor", FALLA, str(e), "usa otro en `multiplexor`, o escribe su soporte"),
            _r("sesión", FALLA, "no se pudo preguntar", ""),
        ]

    salida = []
    disponible = getattr(mux, "disponible", None)
    if disponible is not None and not disponible():
        salida.append(
            _r("multiplexor", FALLA, f"no encontré «{nombre}» en el PATH", f"instala {nombre}")
        )
        salida.append(_r("sesión", FALLA, "sin programa no hay sesión", ""))
        return salida
    salida.append(_r("multiplexor", OK, nombre))

    try:
        viva = mux.viva()
    except ErrorDeMux as e:
        return salida + [_r("sesión", FALLA, str(e), "")]
    if not viva:
        return salida + [
            _r("sesión", AVISO, f"«{ctx.config.sesion}» no está viva", "telar tejer")
        ]
    try:
        cuantos = len(mux.hilos())
    except ErrorDeMux as e:
        return salida + [_r("sesión", FALLA, f"viva, pero no pude listarla: {e}", "")]
    return salida + [_r("sesión", OK, f"«{ctx.config.sesion}» viva, {cuantos} hilos")]


def _socket_tmux(ctx, *, shells=None) -> list[dict]:
    """El socket de tmux (telar.mux.tmux, «el socket»): el propio de `[tmux] carpeta` o el de siempre, en /tmp. Con el
    propio, que la shell de la persona diga lo mismo (si no, un `tmux` a secas, mosh y los guiones que la otra máquina
    corre aquí por `bash -lc` van a otro servidor) y que no quede un servidor vivo en el de siempre (serían los hilos
    partidos en dos). `shells`: lo de `socket_propio.tmpdir_de_shells`, para las pruebas."""
    if ctx.config.multiplexor != "tmux":
        return []
    from telar import socket_propio
    from telar.mux import tmux as mod_tmux

    carpeta = ctx.config.tmux_carpeta
    hogar = Path.home()
    marcadas = [a for a in socket_propio.archivos_rc(hogar) if socket_propio.en_rc(a)]
    if not carpeta:
        salida = [_r("socket tmux", OK, f"el de siempre, {mod_tmux.socket_por_defecto()}",
                     "fuera de /tmp: `telar tmux mudar-socket` (reinicia tmux)")]
        if marcadas:
            salida.append(_r("socket tmux", AVISO, f"la configuración no tiene [tmux] carpeta, y {marcadas[0]} pone "
                             "TMUX_TMPDIR (la línea de telar tmux mudar-socket): un `tmux` a secas va a otro servidor",
                             "o la clave en la configuración, o quitar la línea marcada"))
        return salida
    socket = mod_tmux.socket_de(carpeta)
    salida = [_r("socket tmux", OK, f"propio, {socket}")]
    shells = socket_propio.tmpdir_de_shells(hogar) if shells is None else shells
    for cual, valor in shells:
        if valor is None:
            salida.append(_r("socket tmux", AVISO, f"no pude preguntarle a {cual} su TMUX_TMPDIR"))
        elif not socket_propio.misma_carpeta(valor, carpeta):
            salida.append(_r("socket tmux", AVISO,
                             f"{cual} tiene TMUX_TMPDIR={valor or '(nada)'} y telar usa {carpeta}: un `tmux` a secas "
                             "ahí (y mosh, y lo que la otra máquina corre aquí por ssh) va a otro servidor",
                             f"en {socket_propio.archivos_rc(hogar)[0]}: "
                             f"{socket_propio.linea_rc(carpeta, hogar)}"))
    viejo = mod_tmux.socket_de_siempre()
    if not mod_tmux.misma_ruta(viejo, socket):
        pids = mod_tmux.servidores(viejo)
        if pids:
            salida.append(_r("socket tmux", FALLA,
                             f"hay un servidor de tmux vivo en el socket de siempre ({viejo}, pid "
                             f"{', '.join(map(str, pids))}) además del de telar: hilos partidos en dos",
                             f"mira qué tiene: tmux -S {viejo} ls. Si no es tuyo, ciérralo por su ruta: "
                             f"tmux -S {viejo} kill-server (nunca kill-server a secas)"))
    return salida


def _perfil(ctx) -> list[dict]:
    # lo que un perfil (el de la raíz o el de un repositorio) dice y este telar no entiende: se dejó fuera, y lo demás se lee
    avisos = [_r("perfil", AVISO, x, "si es de un telar más nuevo, actualiza telar en esta máquina; si está mal escrita, "
                 "corrígela en el perfil (docs/perfil.md)") for x in ctx.perfil.avisos]
    return _perfil_leido(ctx) + avisos


def _perfil_leido(ctx) -> list[dict]:
    perfil = ctx.perfil
    raiz = ctx.config.raiz
    if perfil.minimo:
        cuantas = len(lectura.indice(perfil, raiz))
        if cuantas:
            return [
                _r(
                    "perfil",
                    OK,
                    f"sin {NOMBRE_ARCHIVO}: rige el de casa, y alcanza {_comun.plural(cuantas, 'unidad', 'unidades')}",
                    "telar init --perfil escribe uno a la medida de este repositorio",
                )
            ]
        return [
            _r(
                "perfil",
                AVISO,
                f"sin {NOMBRE_ARCHIVO}, y el de casa no alcanza ningún README bajo {raiz}",
                "telar init --perfil, o escríbelo a mano (docs/perfil.md)",
            )
        ]

    unidades = lectura.indice(perfil, raiz)
    salida = [_r("perfil", OK, f"«{perfil.nombre}», {len(unidades)} unidades")]
    if not unidades:
        salida[0] = _r(
            "perfil",
            FALLA,
            f"«{perfil.nombre}» no alcanza ningún documento bajo {raiz}",
            "revisa `ruta` y `documento` de cada arquetipo (telar perfil --documentos)",
        )
        return salida

    faltantes: list[str] = []
    for relativa, (arquetipo, documento) in unidades.items():
        ficha = lectura.leer(documento, arquetipo)
        if ficha.nota.startswith("falta"):
            faltantes.append(f"{relativa} ({ficha.nota.removeprefix('falta la sección requerida: ')})")
    if faltantes:
        muestra = ", ".join(faltantes[:3]) + (" …" if len(faltantes) > 3 else "")
        salida.append(
            _r(
                "documentos",
                AVISO,
                f"{len(faltantes)} sin una sección requerida: {muestra}",
                "escribe la sección, o quítale `requerida: true` en el perfil",
            )
        )
    else:
        salida.append(_r("documentos", OK, "todos traen sus secciones requeridas"))
    return salida


def _vocabularios(ctx) -> list[dict]:
    """Las listas de valores que un perfil toma de un archivo de su repositorio (telar.vocabularios): que se lean, y que los
    sinónimos y los `excepto` del perfil nombren un valor que sigue en ellas."""
    from telar import campos

    salida = []
    fuentes = ctx.perfil.fuentes()
    for f, usos in fuentes.items():
        if f.error:
            salida.append(_r("vocabularios", FALLA, f"{', '.join(usos)}: sin valores, y no se cambia{'' if len(usos) == 1 else 'n'}; {f.error}",
                             f"arréglalo en {f.archivo} (la lista «{f.lista}»), o la ruta y la lista en el perfil"))
    for a in ctx.perfil.arquetipos:
        for c in a.campos:
            if c.fuente is None or c.fuente.error:
                continue
            hay = {campos._norma(o.valor) for o in c.valores}
            if c.fuente.sobran:
                salida.append(_r("vocabularios", AVISO, f"{a.nombre}.{c.clave}: `excepto` nombra lo que no está en {c.fuente.de} › "
                                 f"{c.fuente.lista}: {', '.join(c.fuente.sobran)}",
                                 "si cambió de nombre en el archivo, ponle el nuevo en el perfil; si se fue, quítalo"))
            sueltos = [f"{de} → {v}" for de, v in c.sinonimos if campos._norma(v) not in hay]
            if sueltos:
                salida.append(_r("vocabularios", AVISO, f"{a.nombre}.{c.clave}: sinónimos de un valor que ya no está en {c.fuente.de} › "
                                 f"{c.fuente.lista}: {', '.join(sueltos)}", f"telar campos cambiar '{a.nombre}' {c.clave} 'sinonimos={{…}}'"))
    if fuentes and not salida:
        salida.append(_r("vocabularios", OK, ", ".join(dict.fromkeys(f"{f.de} › {f.lista}" for f in fuentes))))
    return salida


def _capas(ctx) -> list[dict]:
    """Los campos en capas (telar.capas): cuántos dicen a mano algo distinto de su otra fuente, sin que nadie lo haya resuelto."""
    from telar import capas

    salida = []
    for campo, x in capas.conflictos(ctx).items():
        abiertos, dejados = x["abiertos"], x["a_proposito"]
        aparte = f" ({len(dejados)} a propósito)" if dejados else ""
        if not abiertos:
            salida.append(_r("capas", OK, f"{campo}: sin conflictos{aparte}"))
            continue
        muestra = ", ".join(abiertos[:3]) + (f" y {len(abiertos) - 3} más" if len(abiertos) > 3 else "")
        salida.append(_r("capas", AVISO, f"{campo}: {len(abiertos)} con un conflicto abierto entre lo dicho a mano y su otra fuente: {muestra}{aparte}",
                         "en la ficha de cada uno: actualizar la otra fuente, o dejarlo así a propósito"))
    return salida


def _carpeta_telar(ctx) -> list[dict]:
    """La carpeta `.telar/` de la raíz y de cada repo: un `telar-perfil.yaml` suelto ya no se lee (se movió a
    `.telar/perfil.yaml`), y `local.yaml` es de cada persona: no va en git."""
    import subprocess

    repos = getattr(ctx.config, "repos", ()) or ()
    # (carpeta, si su perfil está pedido a mano): entonces lee ese archivo, y uno viejo ahí no es un olvido
    carpetas = {Path(ctx.config.raiz).expanduser(): bool(getattr(ctx.config, "perfil", None))}
    for r in repos:
        carpetas[ruta_de_repo(ctx.config, r)] = bool(r.perfil)
    salida = []
    for carpeta, a_mano in carpetas.items():
        viejo, nuevo, local = carpeta / "telar-perfil.yaml", carpeta / NOMBRE_ARCHIVO, carpeta / NOMBRE_LOCAL
        if viejo.is_file() and not nuevo.is_file() and not a_mano:
            salida.append(_r("carpeta .telar", FALLA, f"{viejo} ya no se lee: el perfil vive en {NOMBRE_ARCHIVO}",
                             f"cd {carpeta} && mkdir -p .telar && git mv telar-perfil.yaml {NOMBRE_ARCHIVO}"))
        if local.is_file():
            r = subprocess.run(["git", "-C", str(carpeta), "ls-files", "--error-unmatch", NOMBRE_LOCAL],
                               capture_output=True, text=True)
            if r.returncode == 0:
                salida.append(_r("carpeta .telar", AVISO, f"{local} está en git, y es de cada persona",
                                 f"cd {carpeta} && git rm --cached {NOMBRE_LOCAL} && echo {NOMBRE_LOCAL} >> .gitignore"))
    return salida


def _repos(ctx) -> list[dict]:
    """Los repositorios de `[repos]`: que estén dentro de la raíz, y que sus perfiles no se pisen.

    Un repo fuera de la raíz no suma su perfil (telar.perfil.cargar_todos todavía no los junta): sus
    carpetas no son unidades, y sus hilos quedan sin ficha. Y si dos repos reconocen la misma carpeta,
    la describe uno solo, el más hondo: el otro la nombra en vano, y quizá con otro arquetipo. Las dos
    cosas son avisos: telar funciona igual, con lo que dice el perfil que gana.
    """
    repos = tuple(getattr(ctx.config, "repos", ()) or ())
    if not repos:
        return []
    raiz = Path(ctx.config.raiz).expanduser()
    salida = []
    fuera = []
    for repo in repos:
        if not carpeta_de_repo(ctx.config, repo).is_dir():
            salida.append(_r("repos", AVISO, f"«{repo.nombre}» ({repo.ruta}) no existe: no aporta nada",
                             "corrige su `ruta` en [repos], o sácalo"))
            continue

        try:
            carpeta_de_repo(ctx.config, repo).relative_to(raiz.resolve())
        except (ValueError, OSError):
            fuera.append(repo)
    for repo in fuera:
        salida.append(_r("repos", AVISO, f"«{repo.nombre}» ({repo.ruta}) queda fuera de la raíz {raiz}: su perfil no se suma",
                         "múdalo dentro de la raíz, o pon en `raiz` una carpeta que lo contenga"))
    salida += _pisadas(ctx, repos, raiz)
    if not salida:
        salida.append(_r("repos", OK, f"{_comun.plural(len(repos), 'repo')} dentro de la raíz, sin carpetas que se pisen"))
    return salida


def _traer_solos(ctx, dichos: set[Path] | frozenset = frozenset()) -> list[dict]:
    """Los repositorios que se traen solos (`[al_dia] traer`, telar.repos_al_dia): qué trajo cada uno y cuándo, o por qué
    no puede. Sin ninguno declarado, nada. Por qué no sube uno de `dichos` ya está en «commits sin subir»."""
    from telar import repos_al_dia as rad

    pedidos = ctx.config.al_dia.traer
    if not pedidos:
        return []
    if rad.cada(ctx.config) <= 0:
        return [_r("traer solo", AVISO, f"[al_dia] traer dice {', '.join(pedidos)}, y [al_dia] cada está apagado: no se trae nada",
                   "quita `cada`, o pon cada cuánto: cada = \"5m\"")]
    solos, perdidos = rad.se_traen_solos(ctx.config)
    salida = []
    if perdidos:
        salida.append(_r("traer solo", AVISO, f"[al_dia] traer nombra lo que no está en [repos]: {', '.join(perdidos)}",
                         "corrige el nombre, o usa \"raiz\" o \"todos\""))
    for d in rad.estado(ctx.config):
        if Path(d["ruta"]).resolve() not in solos:
            continue
        ultimo = d["traido_solo"]
        trajo = (f"lo último, {_comun.plural(ultimo['llegaron'], 'commit')}"
                 + (f" y {ultimo['subidos']} de aquí que subió" if ultimo.get("subidos") else "")
                 + f" el {ultimo['cuando'][5:16].replace('T', ' ')}" if ultimo else "todavía no ha traído nada")
        if d["estado"] == "sin-arriba":
            salida.append(_r("traer solo", AVISO, f"{d['nombre']}: su rama no tiene una de arriba, no hay de dónde traer",
                             f"git -C {shlex.quote(d['ruta'])} branch -u origin/{d['rama']}"))
        elif d["falla"]:
            salida.append(_r("traer solo", AVISO, f"{d['nombre']}: no se pudo mirar arriba ({d['falla']}); {trajo}",
                             f"git -C {shlex.quote(d['ruta'])} fetch, para ver qué pasa"))
        elif Path(d["ruta"]).resolve() in dichos and d["sin_subir"] and (d["intento_solo"] or {}).get("estado") != "pisaria":
            salida.append(_r("traer solo", OK, f"{d['nombre']}: {trajo}"))
        elif d["estado"] == "divergido" and not d["intento_solo"]:
            salida.append(_r("traer solo", AVISO, f"{d['nombre']}: {d['atras']} atrás y {d['sin_subir']} sin subir, y todavía no se "
                             f"intenta juntar; {trajo}", "espera la vuelta siguiente, o sincronízalo"))
        elif d["intento_solo"]:
            salida.append(_r("traer solo", AVISO, f"{d['nombre']}: {d['intento_solo']['detalle']}; {trajo}",
                             f"sincronízalo; lo que pasó, en {Path(ctx.config.estado) / rad.REGISTRO}"))
        else:
            salida.append(_r("traer solo", OK, f"{d['nombre']}: {trajo}"))
    return salida


def pisadas(perfil, raiz: Path, nombre_raiz: str = "") -> dict[str, list[str]]:
    """Las carpetas que reconocen arquetipos de dos o más repos: carpeta → repos, el que gana primero.

    Gana el primero que la reconoce en el perfil junto (telar.lectura.indice), y cargar_todos pone primero
    los más hondos: este orden es el de verdad, no uno calculado aparte. Los arquetipos de la raíz no son
    de ningún repo (`repo` vacío) y cuentan solo si la raíz está declarada en `[repos]` (`nombre_raiz`):
    que el perfil de la raíz también nombre las carpetas de un repo de adentro es lo previsto. Y si la
    raíz no tiene perfil, los suyos son los del perfil mínimo, que no escribió nadie: tampoco cuentan
    (cargar_todos descarta por lo mismo el mínimo de un repo).
    """
    if perfil.minimo:
        nombre_raiz = ""
    vistos: dict[str, list[str]] = {}
    for arquetipo in perfil.arquetipos:
        repo = arquetipo.repo or nombre_raiz
        if not repo:
            continue
        for documento in arquetipo.documentos(raiz):
            unidad = arquetipo.carpeta_de(documento) if arquetipo.por_carpeta else documento
            try:
                clave = unidad.relative_to(raiz).as_posix()
            except ValueError:  # pragma: no cover - el glob no sale de la raíz
                continue
            de_quien = vistos.setdefault(clave, [])
            if repo not in de_quien:
                de_quien.append(repo)
    return {clave: repos for clave, repos in sorted(vistos.items()) if len(repos) > 1}


def _pisadas(ctx, repos, raiz: Path) -> list[dict]:
    """El aviso de los perfiles que se pisan, uno por par de repos (el que gana, el que pierde)."""
    try:
        base = raiz.resolve()
        nombre_raiz = next((r.nombre for r in repos if carpeta_de_repo(ctx.config, r) == base), "")
        hondura = {r.nombre: len(carpeta_de_repo(ctx.config, r).parts) for r in repos}
    except OSError:  # pragma: no cover
        nombre_raiz, hondura = "", {}
    choques: dict[tuple[str, ...], list[str]] = {}
    for carpeta, de_quien in pisadas(ctx.perfil, raiz, nombre_raiz).items():
        choques.setdefault(tuple(de_quien), []).append(carpeta)
    salida = []
    for (gana, *pierden), carpetas in choques.items():
        muestra = ", ".join(carpetas[:3]) + (" …" if len(carpetas) > 3 else "")
        otros = ", ".join(f"«{x}»" for x in pierden)
        # a la misma hondura (dos repos en la misma carpeta) cargar_todos deja el orden de [repos]
        por_que = ("el primero de [repos], a la misma hondura" if any(hondura.get(x) == hondura.get(gana) for x in pierden)
                   else "el más hondo")
        salida.append(_r("perfiles", AVISO,
                         f"«{gana}» y {otros} reconocen {_comun.plural(len(carpetas), 'carpeta')} ({muestra}): gana «{gana}», {por_que}",
                         f"quita esas carpetas del perfil de {otros}, si no las quiere describir"))
    return salida


def _modulos(ctx) -> list[dict]:
    """Los módulos declarados (`[modulos]` y los de `telar modulos instalar`): que se puedan leer.

    Uno que no se lee no deja arrancar a las demás órdenes (la configuración es un error), así que es una
    falla. doctor carga igual, sin él (telar.cli.TOLERAN_MODULOS_ROTOS), para poder decirlo aquí.
    """
    from telar import modulos as mod_modulos

    rotos = tuple(getattr(ctx.config, "modulos_rotos", ()) or ())
    leidos = tuple(getattr(ctx.config, "modulos", ()) or ())
    salida = []
    for nombre, por_que in rotos:
        if nombre == mod_modulos.INSTALADOS:
            salida.append(_r("módulos", FALLA, f"no se puede leer {por_que}",
                             "arregla ese archivo (lo escribe telar modulos): hasta entonces las demás órdenes no arrancan"))
            continue
        por_que = por_que.removeprefix(f"modulos.{nombre}: ").removeprefix(f"{nombre}: ")
        salida.append(_r("módulos", FALLA, f"«{nombre}» no se puede leer: {por_que}",
                         "arregla su carpeta o su modulo.toml, o sácalo de [modulos] (o de modulos.toml, si lo instaló"
                         " telar modulos): hasta entonces las demás órdenes no arrancan"))
    salida.extend(_tapados(ctx, leidos))
    pedidos = getattr(getattr(ctx.config, "agente", None), "contexto_modulos", ())
    if faltan := _sin_modulo(ctx.config, pedidos):
        salida.append(_r("módulos", AVISO, f"[agente] contexto_modulos nombra lo que no es un módulo encendido: {faltan}",
                         "instálalo o enciéndelo (telar modulos), o sácalo de la lista: mientras, se ignora"))
    if leidos and not rotos and len(salida) == 0:
        salida.append(_r("módulos", OK, ", ".join(m.nombre for m in leidos)))
    return salida


def _sin_modulo(config, nombres) -> str:
    """Los de esa lista que no son de un módulo encendido, para decirlos; "" si están todos. Uno que no se pudo leer no
    cuenta: ya es una falla aparte."""
    hay = {m.nombre for m in getattr(config, "modulos", ()) or ()} | {n for n, _ in getattr(config, "modulos_rotos", ()) or ()}
    return ", ".join(f"«{n}»" for n in dict.fromkeys(nombres) if n not in hay)


def _vistas(ctx) -> list[dict]:
    """Lo declarado a mano en las tablas que `[vistas]` reemplaza (`[bloques]`, `[apps]`, `[secciones]`,
    `[resultados]`), y los módulos que todavía declaran `[pestana]`, `[app]` o `[resultado]`: telar lo sigue leyendo
    (salvo con `[vistas] antes = "no"`, y entonces lo dice), y `telar vista --migrar` lo reescribe. Un aviso por cada tabla,
    con la `[vistas.x]` que da lo mismo en TOML, y uno por módulo; sin ninguno y con vistas, un ok. Sin nada, nada. Una
    clave declarada en dos tablas de antes (`[bloques.x]` y `[apps.x]`) no cabe en una vista, que es una sola cosa: se
    pide cambiarle el nombre a una."""
    from telar.config import clave_toml
    from telar.vistas import como_vista, vista_en_toml

    cfg = ctx.config
    de_antes = tuple(getattr(cfg, "vistas_de_antes", ()) or ())
    se_lee = getattr(cfg, "vistas_antes", "leer") == "leer"
    sigue = "telar la sigue leyendo" if se_lee else 'con [vistas] antes = "no", telar ya no la lee'
    tablas_de: dict[str, list[str]] = {}
    for tabla, clave in de_antes:
        tablas_de.setdefault(clave, []).append(tabla)
    salida, compartidas = [], []
    for tabla, clave in de_antes:
        if len(tablas_de[clave]) > 1:
            if tablas_de[clave][0] == tabla:
                compartidas.append(" y ".join(f"[{t}.{clave_toml(clave)}]" for t in tablas_de[clave]))
            continue
        cosa = next((c for c in getattr(cfg, tabla) if c.clave == clave), None) if se_lee else None
        if cosa is None and se_lee:
            continue  # la de una pestaña que ya no está: la dice _retirados
        dice = f"[{tabla}.{clave_toml(clave)}] es de la forma de antes: {sigue}"
        salida.append(_r("vistas", AVISO, dice, "telar vista --migrar la reescribe" + (
            ", o cámbiala por:\n" + vista_en_toml(clave, como_vista(tabla, cosa)) if cosa is not None else "")))
    for cuales in compartidas:
        salida.append(_r("vistas", AVISO, f"{cuales} comparten clave, y en [vistas] cada una lleva la suya: {sigue}",
                         "cámbiale el nombre a una, y después telar vista --migrar"))
    for m in getattr(cfg, "modulos", ()) or ():
        if m.de_antes:
            salida.append(_r("vistas", AVISO, f"el módulo «{m.nombre}» {m.aviso_de_antes}: {sigue}", f"telar vista --migrar {m.nombre} muestra cómo queda su modulo.toml"
                             " (docs/modulos.md)"))
    if not salida and getattr(cfg, "vistas", ()):
        salida.append(_r("vistas", OK, f"{_comun.plural(len(cfg.vistas), 'vista')}, ninguna en la forma de antes"))
    return salida


def _retirados(ctx) -> list[dict]:
    """Lo que la configuración todavía dice de las pestañas que se sacaron del dashboard (`PESTANAS_RETIRADAS`: la del
    plan, 18-nov-2026; la pantalla estrategia, 19-nov-2026; «te esperan» y «ahora», 3-dic-2026): un bloque para ir en una (`en`,
    `dentro`, `aparece = "plan"`), que se deja fuera, y `[dashboard] orden` u `ocultas` o las `filas` de un modo que la nombran, que no
    cuentan. Nada se rompe: se avisa para que se borre. El plan como dato (`[vistas.plan]`) sigue, lo usan táctica y
    el calendario. Y lo que nombra un modo que no hay (`_modos_que_no_hay`), y las pestañas que se llaman igual
    (`_pestanas_repetidas`)."""
    import re

    from telar.config import PESTANAS_RETIRADAS

    cfg = ctx.config
    nombre = lambda que: PESTANAS_RETIRADAS.get((re.search(r'"([^"]+)"', que) or [None, ""])[1], "la pestaña")
    salida = [_r("vistas", AVISO, f"[{donde}] dice {que}: {nombre(que)} ya no está, y se deja fuera",
                 "bórralo de la configuración, o dale su propia pestaña (sin en ni dentro, o con aparece = \"pestana\")")
              for donde, que in tuple(getattr(cfg, "retirados", ()) or ())]
    for campo in ("orden", "ocultas"):
        nombradas = tuple(getattr(cfg, f"dashboard_{campo}", ()) or ())
        for clave, cual in PESTANAS_RETIRADAS.items():
            if clave in nombradas:
                salida.append(_r("vistas", AVISO, f"[dashboard] {campo} nombra «{clave}», {cual}, que ya no está:"
                                 " no cuenta", f"sácala de {campo}"))
    for modo, cuerpo in (getattr(cfg, "modos", None) or {}).items():
        filas = str((cuerpo or {}).get("valores", {}).get("filas", "") or "")
        for clave in (x.strip() for x in filas.split(",")):
            if clave in PESTANAS_RETIRADAS:
                salida.append(_r("vistas", AVISO, f"[modos.{modo}] filas nombra «{clave}», {PESTANAS_RETIRADAS[clave]}, que"
                                 " ya no está: no cuenta", f"sácala de filas (o quita la línea: lo de fábrica ya no la tiene)"))
    salida += _modos_que_no_hay(cfg)
    salida += _pestanas_repetidas(ctx)
    return salida


def _modos_que_no_hay(cfg) -> list[dict]:
    """Lo que nombra un modo que no hay: la `base` de uno propio (se arma sobre la base de todos) y los `modos` de un
    mundo (no cuentan). Pasa con táctica y estrategia desde que no vienen de fábrica, en una configuración que no los
    tiene como tablas propias; o con uno que se borró. Nada se rompe: se avisa."""
    from telar import modos as mod_modos

    salida = [_r("vistas", AVISO, f"[modos.{modo}] base = «{base}», que no es un modo: se arma sobre la base de todos",
                 f"escribe [modos.{base}] (táctica y estrategia, con su tabla, en docs/configuracion.md) o quita la línea")
              for modo, base in mod_modos.bases_raras(getattr(cfg, "modos", None) or {}).items()]
    salida += [_r("vistas", AVISO, f"[mundos.{mundo}] modos nombra «{modo}», que no es un modo: no cuenta",
                  f"escribe [modos.{modo}] (táctica y estrategia, con su tabla, en docs/configuracion.md) o sácalo de la lista")
               for mundo, modo in tuple(getattr(cfg, "mundos_modos_raros", ()) or ())]
    return salida


def _tapados(ctx, leidos) -> list[dict]:
    """Lo de un módulo que telar tapa sin decirlo: un módulo que se llama como una orden de telar (`telar
    <nombre>` es la orden, no él) y un `[objetos.<tipo>]` de un tipo que ya trae telar (gana el de fábrica).
    Pasa cuando telar suma una orden o un tipo que un módulo ya tenía."""
    from telar import decisiones, objetos
    from telar.cli import ORDENES

    de_fabrica = {t.nombre for t in objetos.DE_FABRICA}
    salida = []
    for m in leidos:
        if decisiones.es_el_de_antes(m):
            salida.append(_r("módulos", AVISO, f"«{m.nombre}» ya no hace falta: telar trae las decisiones (telar decisiones), "
                             "con los mismos archivos y las mismas direcciones (pregunta:<repo>/<id>)",
                             f"quítalo: telar modulos quitar {m.nombre} (o bórralo de [modulos])"))
            continue
        if m.nombre in ORDENES:
            salida.append(_r("módulos", AVISO, f"«{m.nombre}» se llama como una orden de telar: `telar {m.nombre}` es la"
                             " de telar, y sus órdenes no se alcanzan",
                             "dale otro nombre en [modulos] (o al instalarlo con telar modulos)"))
        for tipo in sorted(set(getattr(m, "objetos", {}) or {}) & de_fabrica):
            salida.append(_r("módulos", AVISO, f"«{m.nombre}» trae [objetos.{tipo}], pero «{tipo}» ya es un tipo de telar:"
                             f" `telar objeto {tipo}:…` usa el de telar",
                             f"cámbiale el nombre al tipo en el modulo.toml de «{m.nombre}»"))
    return salida


def _pestanas_repetidas(ctx) -> list[dict]:
    """Dos pestañas con el mismo título: se ven igual y nombran cosas distintas."""
    from telar import modos as mod_modos

    de = {v.clave: v.modulo for v in getattr(ctx.config, "vistas", ()) if v.aparece == "pestana"}
    salida = []
    for clave, nombre, otra in mod_modos.pestanas_repetidas(ctx.config):
        modulo = de.get(clave.removeprefix("bloque:"), "")
        quien = f"del módulo «{modulo}»" if modulo else f"«{clave}»"
        salida.append(_r("vistas", AVISO, f"la pestaña {quien} se llama «{nombre}», como " + ("la de fábrica" if otra == "de fábrica"
                         else f"«{otra}»") + ": la página le agrega de dónde viene para distinguirlas",
                         ("cámbiale el `nombre` en su modulo.toml ([vistas.pestana])" if modulo else
                          "cámbiale el `nombre` en su [vistas.…]")))
    return salida


def _agentes(ctx) -> list[dict]:
    """Los agentes residentes y su agente.toml (telar.agentes): lo que no se pudo leer, y un nombre declarado
    que dejó su conversación anotada con el nombre de antes. Sin `[agentes] carpeta`, nada."""
    from telar import agentes as mod_agentes
    from telar import bus as mod_bus

    try:
        todos = mod_agentes.descubrir(ctx.config)
    except OSError as e:
        return [_r("agentes", AVISO, f"no pude leer la carpeta de los agentes: {e}")]
    if not todos:
        return []
    from telar import casilla

    try:
        est = mod_estado.abrir(ctx.config)
        sesiones = est.sesiones()
    except Exception:  # noqa: BLE001 - sin estado no hay conversaciones que revisar
        est, sesiones = None, {}
    try:
        vinculos = est.vinculos() if est is not None else {}
    except Exception:  # noqa: BLE001 - sin vínculos no hay proyectos con los que chocar
        vinculos = {}
    raiz = Path(ctx.config.raiz)
    salida = []
    for a in todos:
        for problema in a.problemas:
            salida.append(_r("agentes", AVISO, f"{a.clave}/{mod_agentes.DEFINICION}: {problema}",
                             f"arréglalo en {a.definicion or a.carpeta / mod_agentes.DEFINICION}: mientras, vale lo de siempre"))
        if mod_agentes.dice_fuera_de_antes(a.carpeta):
            salida.append(_r("agentes", AVISO, f"{a.clave}/{mod_agentes.DEFINICION}: fuera_de_su_mundo = "
                             f"\"{mod_agentes.FUERA_DE_ANTES}\" ya no existe: se lee como «{mod_agentes.FUERAS[0]}», el de fábrica",
                             f"saca esa línea de {a.definicion or a.carpeta / mod_agentes.DEFINICION}, o pon \"ver\" si quieres verlo "
                             "en todos los mundos"))
        # el de otra máquina arranca allá, con los módulos de allá
        vive_en = a.en or ctx.config.agentes_en
        if vive_en in ("", "aqui", mod_bus.maquina(ctx.config)) and (faltan := _sin_modulo(ctx.config, a.contexto)):
            salida.append(_r("agentes", AVISO, f"{a.clave}/{mod_agentes.DEFINICION}: contexto nombra lo que no es un módulo "
                             f"encendido: {faltan}",
                             f"instálalo o enciéndelo (telar modulos), o sácalo de {a.definicion}: mientras, se ignora"))
        renombrado = a.nombre != a.nombre_de_antes
        if renombrado and sesiones.get(a.nombre_de_antes) and not sesiones.get(a.nombre):
            salida.append(_r("agentes", AVISO,
                             f"{a.clave}: su agente.toml lo llama «{a.nombre}», pero su conversación está anotada como "
                             f"«{a.nombre_de_antes}»: su próxima sesión empezaría de cero",
                             f"telar hilo renombrar {shlex.quote(a.nombre)} --hilo {shlex.quote(a.nombre_de_antes)}"))
        elif renombrado and sesiones.get(a.nombre_de_antes):
            # le llegó algo antes de correr doctor y abrió una conversación nueva con el nombre de ahora
            salida.append(_r("agentes", AVISO,
                             f"{a.clave}: tiene conversaciones con los dos nombres, «{a.nombre_de_antes}» (el de antes de su"
                             f" agente.toml) y «{a.nombre}»: la de antes quedó aparte, y si su ventana vieja sigue"
                             " abierta corren dos sesiones suyas",
                             f"cierra la ventana vieja y telar hilo adoptar {shlex.quote(a.nombre_de_antes)}"
                             f" --hilo {shlex.quote(a.nombre)}"))
        if renombrado and (esperan := len(casilla.pendientes(ctx.config, a.nombre_de_antes))) \
                and casilla.ficha(ctx.config, a.nombre_de_antes) != casilla.ficha(ctx.config, a.nombre):
            salida.append(_r("agentes", AVISO,
                             f"{a.clave}: {esperan} mensaje(s) esperan en la casilla de «{a.nombre_de_antes}», su nombre"
                             " de antes",
                             f"telar nodo los pasa a la de «{a.nombre}» en su próxima vuelta (también lo que llegue por"
                             " el bus con el nombre de antes)"))
        destino = vinculos.get(a.nombre)
        if destino:
            try:
                otro = (raiz / destino).resolve() != a.carpeta.resolve()
            except OSError:
                otro = False
            if otro:
                salida.append(_r("agentes", AVISO,
                                 f"{a.clave}: «{a.nombre}» ya es un hilo vinculado a {destino}: lo que se le encargue"
                                 " cae en la ventana de ese hilo",
                                 f"dale otro nombre en {a.definicion or a.carpeta / mod_agentes.DEFINICION}, o renombra"
                                 " ese hilo"))
    if not salida:
        con = sum(1 for a in todos if a.definicion)
        salida.append(_r("agentes", OK, ", ".join(a.nombre for a in todos)
                         + (f" ({con} con agente.toml)" if con else "")))
    return salida


def _argumentos_vivos(ctx, *, tabla=None) -> list[dict]:
    """Los agentes residentes que corren aquí, ¿llevan los argumentos de su configuración? El proceso vivo se queda con
    los que tenía al abrirse: uno abierto antes de cambiarlos (o por un telar que no se los ponía) corre sin ellos, y sin
    sus prohibiciones. Se compara la línea de comando de su proceso con lo que `lanzar.con_lo_suyo` le pondría hoy; al
    que no se le ve el proceso no se lo juzga. Sin residentes con argumentos corriendo aquí, nada."""
    from telar import agente as mod_agente
    from telar import agentes as mod_agentes
    from telar import dormir, rotacion

    if not ctx.config.agente.nombre:
        return []
    try:
        motor = mod_agente.obtener(ctx.config.agente.nombre, ctx.config)
        tel = _comun.tejer(ctx, con_ficha=False)
        if tel.mux is None or not tel.viva:
            return []
        vivos = [h for h in tel.hilos if tel.vivo(h) and not h.remoto]
        panes = [p for p in tel.mux.panes() if not getattr(p, "flotante", False) and not getattr(p, "terminado", False)]
        vinculos, sesiones, paneles = tel.estado.vinculos(), tel.estado.sesiones(), tel.estado.paneles()
        de_quien = {h: a for a in reversed(mod_agentes.descubrir(ctx.config, vinculos)) for h in (*a.hilos, a.clave)}
    except Exception:  # noqa: BLE001 - lo que falta (el multiplexor, los agentes) lo dice su propia revisión
        return []
    programa = getattr(motor, "binario", "") or ctx.config.agente.nombre
    salida, bien = [], []
    for h in vivos:
        # el mismo criterio que al abrirlo: por su carpeta si tiene, y si no, por su nombre
        carpeta = dormir._carpeta_hilo(ctx.config, tel.estado, h.nombre)
        a = de_quien.get(h.nombre) if carpeta is None else mod_agentes.de_carpeta(ctx.config, carpeta)
        esperados = mod_agentes.argumentos_de(a, motor) if a is not None else []
        if not esperados:
            continue
        tabla = dormir.procesos() if tabla is None else tabla
        for p in (p for p in panes if str(p.tab) == str(h.id)):
            proceso = dormir.agente_del_panel(tabla, getattr(p, "pid", None), programa)
            if proceso is None:
                continue
            faltan = mod_agentes.banderas_que_faltan(proceso.args, esperados)
            if not faltan:
                bien.append(h.nombre)
                continue
            quien = shlex.quote(h.nombre)
            # al que está para siempre `dormir` no lo cierra: se archiva cerrándolo, y retomar lo trae de vuelta
            orden = (f"telar hilo archivar --cerrar --sin-avisar --hilo {quien} && telar hilo retomar {quien}"
                     if a.presencia == "siempre" else f"telar hilo dormir {quien} && telar hilo despertar {quien}")
            sid = paneles.get(str(p.id)) or (sesiones.get(h.nombre) or ("",))[0]
            pesa = rotacion.pesada(ctx.config, motor.archivo_de(sid)) if sid else 0
            salida.append(_r("agentes", AVISO,
                             f"«{h.nombre}» corre (pid {proceso.pid}) sin lo que dice su configuración: {', '.join(faltan)}. "
                             "Lo que eso le permite o le prohíbe no rige en su sesión",
                             f"con su turno terminado: {orden}"
                             + (f"  (su conversación pasa de [agentes] rotar_mb, {pesa // (1024 * 1024)} MB: empezará otra,"
                                " que lee su último relevo)" if pesa else "  (retoma la misma conversación)")))
    if bien and not salida:
        salida.append(_r("agentes", OK, f"corren con los argumentos de su configuración: {', '.join(dict.fromkeys(bien))}"))
    return salida


def atrasado(carpeta: Path) -> tuple[Path, int] | None:
    """El repositorio de esa carpeta y cuántos commits de su rama de arriba le faltan, según lo último que se bajó (sin
    ir a la red: `git fetch` lo pone al día); None si no es un repositorio o no sigue a ninguna."""
    import subprocess

    try:
        r = subprocess.run(["git", "-C", str(carpeta), "rev-parse", "--show-toplevel", "HEAD..@{u}"],
                           capture_output=True, text=True, timeout=10)
        if r.returncode != 0:
            return None
        repo = Path(r.stdout.splitlines()[0])
        c = subprocess.run(["git", "-C", str(repo), "rev-list", "--count", "HEAD..@{u}"],
                           capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.SubprocessError, IndexError):
        return None
    return (repo, int(c.stdout.strip())) if c.returncode == 0 and c.stdout.strip().isdigit() else None


def _interlocutores(ctx) -> list[dict]:
    """El agente con que se habla en cada mundo (`[mundos.<n>] interlocutor`, telar.mundos.interlocutores): que exista, y que
    se vea en ese mundo. Sin ninguno declarado, nada."""
    from telar import agentes as mod_agentes
    from telar import mundos

    cfg = ctx.config
    con = [m for m in getattr(cfg, "mundos", ()) or () if m.interlocutor]
    if not con:
        return []
    try:
        hay, de_aqui = mundos.interlocutores(cfg), {a.clave: a for a in mod_agentes.descubrir(cfg)}
    except OSError as e:
        return [_r("interlocutor", AVISO, f"no pude leer la carpeta de los agentes: {e}")]
    salida = []
    for m in con:
        q = hay.get(m.nombre)
        if q is None:
            salida.append(_r("interlocutor", AVISO, f"[mundos.{m.nombre}] interlocutor = \"{m.interlocutor}\": no hay un agente "
                             f"residente con ese nombre, y «interlocutor:{m.nombre}» no abre nada",
                             "pon uno de telar agentes, o quita la línea"))
            continue
        suyo, a = mundos.declarado_de_agente(cfg, q.clave), de_aqui.get(q.clave)
        if suyo and suyo != m.nombre and (a is None or a.fuera_de_su_mundo != "ver"):
            salida.append(_r("interlocutor", AVISO, f"el de «{m.nombre}» es {q.nombre}, que es de «{suyo}» y no se ve fuera de él: "
                             f"en «{m.nombre}» no sale en la barra",
                             f"fuera_de_su_mundo = \"ver\" en {q.clave}/{mod_agentes.DEFINICION}, o pon otro"))
    return salida or [_r("interlocutor", OK, ", ".join(f"{q.nombre} en {n}" for n, q in hay.items()))]


def _agentes_de_otras(ctx) -> list[dict]:
    """Los agentes que las fotos de las otras máquinas traen (telar.espejo) y cuya carpeta no está aquí: casi siempre,
    la carpeta de los agentes atrasada (un `git pull` que falta). Salen igual en la página, con su mundo, por la foto
    de su máquina; esto dice por qué y cómo ponerse al día. Sin fotos que traigan agentes, nada."""
    from telar import agentes as mod_agentes
    from telar import mundos

    de_otras = mundos.agentes_de_otras(ctx.config)
    if not de_otras:
        return []
    try:
        aqui = {a.clave for a in mod_agentes.descubrir(ctx.config)}
    except OSError:
        aqui = set()
    faltan: dict[str, list[str]] = {}
    for maquina, a in de_otras:
        if a["clave"] not in aqui:
            faltan.setdefault(maquina, []).append(a["clave"])
    if not faltan:
        return [_r("agentes", OK, "los de las otras máquinas también están aquí")]
    base = mod_agentes.base(ctx.config)
    git = atrasado(base) if base is not None else None
    lista = "; ".join(f"{', '.join(sorted(set(c)))} (de {m})" for m, c in sorted(faltan.items()))
    atraso = f"{git[0].name} atrasado {_comun.plural(git[1], 'commit')}: " if git and git[1] else ""
    arreglo = (f"git -C {shlex.quote(str(git[0] if git else base))} pull" if base is not None
               else "trae la carpeta de los agentes al día")
    return [_r("agentes", AVISO, f"{atraso}hay agentes que esta máquina no tiene: {lista}. Se ven en la página por la "
               "foto de su máquina, sin su casa", arreglo)]


def _periodicos(ctx) -> list[dict]:
    """Los periódicos que no corren como se declararon (telar.periodicos): los que corren al cambiar, sin bus (nadie oye el
    cambio) o en otra máquina que la de los periódicos. Y los `[disparadores]`, la forma de antes: por cada uno, el que lo
    reemplaza, en TOML para copiar; los de reloj que no están en el crontab; los que se llaman como un periódico, que no
    corren. Sin nada de eso, nada."""
    from telar import bus as mod_bus
    from telar import disparadores as mod_disparadores
    from telar import periodicos

    cfg = ctx.config
    todos = tuple(getattr(cfg, "disparadores", ()))
    salida = []
    for d in todos:
        donde = "a la configuración, como" if d.tipo == "tecla" else f"a {periodicos.ruta(cfg.origen)}, como"
        salida.append(_r("disparadores", AVISO, f"[disparadores.{d.nombre}] es de la forma de antes: telar lo sigue leyendo",
                         f"pásalo {donde}:\n{mod_disparadores.de_hoy(d)}"))
    try:
        procesos = periodicos.con_modulos(periodicos.leer(periodicos.ruta(cfg.origen)), cfg).procesos
        al_cambiar = [p.nombre for p in procesos if p.al and p.activo]
    except periodicos.ErrorDePeriodicos as e:
        procesos, al_cambiar = [], []
        salida.append(_r("periódicos", FALLA, str(e), "corrígelo: mientras no se entienda, ninguno corre"))
    solos = [d for d in todos if d.tipo != "tecla" and d.activo]
    if not periodicos.corren_aqui(cfg):
        if solos or al_cambiar:
            salida.append(_r("periódicos", OK, f"corren en {cfg.periodicos_en} ([periodicos] en), con lo que está declarado"
                             f" allá: los de aquí no corren ({', '.join([*al_cambiar, *(d.nombre for d in solos)])})"))
        return salida
    # un agente residente no tiene subhilos: los de un periódico con uno de `padre` son suyos sin colgar de él
    for p in procesos:
        if p.padre and (suyo := periodicos.agente_de(cfg, p.padre)) is not None:
            donde = f"el modulo.toml de {p.modulo}" if p.modulo else str(periodicos.ruta(cfg.origen))
            salida.append(_r("periódicos", AVISO, f"{p.nombre}: padre = \"{p.padre}\" es un agente residente, y sus hilos ya no"
                             " cuelgan de él: nacen sueltos, con su ícono, su mundo y sus etiquetas",
                             f"en {donde}, en [{p.nombre}], cambia esa línea por: de = \"{suyo.clave}\""))
    # el que se llama como un periódico no corre (telar.periodicos.choques): es lo declarado que no hace nada
    chocan = periodicos.choques_aqui(cfg)
    for nombre, donde in chocan:
        salida.append(_r("disparadores", FALLA, f"[disparadores.{nombre}] se llama como un proceso de {donde}: no corre"
                         " (los demás sí)", "bórralo de la configuración, o cámbiale el nombre"))
    solos = [d for d in solos if d.nombre not in dict(chocan)]
    al_cambiar += [d.nombre for d in solos if d.tipo == "cambio"]
    if al_cambiar and not mod_bus.hay_bus(cfg):
        salida.append(_r("periódicos", AVISO, f"{', '.join(al_cambiar)}: esperan un cambio, y sin bus no"
                         " hay nodo que lo oiga", "[bus] url en la configuración, y telar serve --nodo (o telar nodo)"))
    elif al_cambiar:
        salida.append(_r("periódicos", OK, f"al cambiar algo corren: {', '.join(al_cambiar)}"))
    faltan = _fuera_del_crontab([d for d in solos if d.tipo == "reloj"])
    if faltan:
        salida.append(_r("periódicos", AVISO, f"{', '.join(faltan)}: declarados con cuando, pero no están en el crontab",
                         "telar periodicos aplicar"))
    return salida


def _atajos_de_pestanas(ctx) -> list[dict]:
    """Los atajos de las pestañas del dashboard (`atajo = "⌥W"`, telar.atajos_pestana): falla el que no vale (sin
    modificador, uno que el navegador se guarda o que ya es de telar) y el que repite el de otra pestaña. La página no
    los escucha. Sin atajos, nada."""
    from telar import atajos_pestana as ap

    declarados = ap.declarados(ctx.config)
    salida, de_quien = [], {}
    for d in declarados:
        problema = ap.problema(d.escrito)
        if problema:
            salida.append(_r("atajos", FALLA, f"[{d.donde}] atajo: {problema}", "dale otro, como «⌥W», o sácalo"))
            continue
        n = ap.normalizar(d.escrito)
        if n in de_quien:
            salida.append(_r("atajos", FALLA, f"[{d.donde}] atajo: «{n}» ya es de [{de_quien[n]}]: abre esa",
                             "dale otro a una de las dos"))
            continue
        de_quien[n] = d.donde
    if declarados and not salida:
        salida.append(_r("atajos", OK, ", ".join(f"{ap.normalizar(d.escrito)} {d.pestana.split(':', 1)[-1]}"
                                                 for d in declarados)))
    return salida


def _fuera_del_crontab(de_reloj) -> list[str]:
    """Los disparadores de reloj activos que no tienen su línea en el bloque de telar del crontab. Sin `crontab`, o
    si no se puede leer, ninguno: no se sabe."""
    if not de_reloj or not shutil.which("crontab"):
        return []
    from telar import periodicos

    try:
        lineas = periodicos.crontab_actual().splitlines()
    except (periodicos.ErrorDePeriodicos, OSError):
        return []
    if periodicos.MARCA_INICIO in lineas and periodicos.MARCA_FIN in lineas:
        lineas = lineas[lineas.index(periodicos.MARCA_INICIO):lineas.index(periodicos.MARCA_FIN)]
    else:
        lineas = []
    activos = [ln for ln in lineas if not ln.lstrip().startswith("#")]
    return [d.nombre for d in de_reloj if not any(f" periodicos correr {d.nombre} " in ln for ln in activos)]


def _deseado(ctx) -> list[dict]:
    """Lo que el nodo vio del estado deseado (telar.deseado): los residentes de aquí sin sesión. No es un aviso:
    hoy un residente se abre cuando le llega algo, y `[agente] max_vivos` cierra a los ociosos. Si el nodo no
    corre (no dejó nada en los últimos minutos), nada."""
    from telar import deseado

    datos = deseado.leer(ctx.config)
    if datos is None:
        return []
    faltan = datos["residentes_sin_sesion"]
    if datos.get("residentes") == []:  # un deseado.json de antes no lo trae: no se sabe si hay
        return [_r("deseado", OK, "aquí no vive ningún residente")]
    if not faltan:
        return [_r("deseado", OK, "los residentes de aquí tienen sesión")]
    return [_r("deseado", OK, f"residentes sin sesión: {', '.join(faltan)} (se les abre cuando les llegue algo)")]


def _estado(ctx) -> list[dict]:
    est = mod_estado.abrir(ctx.config)
    salida = []
    try:
        dentro = est.carpeta.resolve().is_relative_to(Path(ctx.config.raiz).resolve())
    except OSError:  # pragma: no cover
        dentro = False
    if dentro:
        salida.append(
            _r(
                "estado",
                FALLA,
                f"{est.carpeta} está dentro de la raíz",
                "sácalo del repositorio: es caché, y el repositorio no se ensucia con caché",
            )
        )
        return salida
    try:
        est.preparar()
        prueba = est.carpeta / ".doctor"
        prueba.write_text("", encoding="utf-8")
        prueba.unlink()
    except (OSError, mod_estado.ErrorDeEstado) as e:
        return [_r("estado", FALLA, f"no puedo escribir en {est.carpeta}: {e}", "revisa permisos")]
    return [_r("estado", OK, str(est.carpeta))]


def gemelos(nombres: list[str]) -> list[str]:
    """Los nombres que llevan dos o más hilos vivos a la vez."""
    from collections import Counter

    return sorted(n for n, k in Counter(nombres).items() if k > 1)


def _gemelos(ctx) -> list[dict]:
    """Dos hilos vivos con el mismo nombre comparten todo lo que telar guarda por nombre:
    conversación, vínculo, prioridad. Lo de uno pisa lo del otro."""
    try:
        tel = _comun.tejer(ctx, con_ficha=False)
    except Exception:  # noqa: BLE001 - sin multiplexor no hay gemelos que buscar
        return []
    repetidos = gemelos([h.nombre for h in tel.hilos if tel.vivo(h)])
    if not repetidos:
        return [_r("nombres", OK, "ningún par de hilos vivos con el mismo nombre")]
    return [_r("nombres", AVISO, f"hilos vivos con el mismo nombre: {', '.join(repetidos)}",
               "renombra uno (telar hilo renombrar): el estado se guarda por nombre y se pisan")]


def _hilos_por_unidad(ctx) -> list[dict]:
    """Las unidades con más de un hilo abierto que podría ser el suyo (telar.hilo_unidad): abrirlas lleva a uno solo, el de
    actividad más reciente, y los otros quedan sin que nadie llegue a ellos. No cierra ninguno: cuál sobra es de la persona."""
    from telar import hilo_unidad

    try:
        tel = _comun.tejer(ctx, con_ficha=False)
        unidades = lectura.indice(ctx.perfil, ctx.config.raiz)
        de_cada = {r: [c.hilo for c in suyos if c.vivo] for r, suyos in hilo_unidad.candidatos(ctx, tel).items() if r in unidades}
    except Exception:  # noqa: BLE001 - sin poder leer el estado, ya lo dicen otras revisiones
        return []
    varios = {r: hilos for r, hilos in sorted(de_cada.items()) if len(hilos) > 1}
    if not varios:
        return [_r("hilos por unidad", OK, "ninguna unidad con más de un hilo abierto")]
    return [_r("hilos por unidad", AVISO, f"la unidad {r} tiene {len(hilos)} hilos: {', '.join(f'«{h}»' for h in hilos)}",
               f"abrirla lleva a «{hilos[0]}», el de actividad más reciente; archiva los que sobren (telar hilo archivar "
               "<hilo> --cerrar) o cuélgalos de él (telar hilo padre)")
            for r, hilos in varios.items()]


def _sin_proyecto(ctx, tope: int = 4) -> list[dict]:
    """Los hilos que no son de ninguna unidad (telar.hilo_proyecto): cuántos y cuáles."""
    from telar import hilo_proyecto

    try:
        sueltos = hilo_proyecto.sueltos(ctx, _comun.tejer(ctx, con_ficha=False))
    except Exception:  # noqa: BLE001 - sin poder leer el estado, ya lo dicen otras revisiones
        return []
    if not sueltos:
        return [_r("sin proyecto", OK, "ningún hilo suelto: todos son de una unidad, de un agente o efímeros")]
    mas = f" y {len(sueltos) - tope} más" if len(sueltos) > tope else ""
    return [_r("sin proyecto", AVISO, f"{_comun.plural(len(sueltos), 'hilo')} sin proyecto: "
               + ", ".join(f"«{h}»" for h in sueltos[:tope]) + mas,
               "telar hilo vincular <carpeta> --hilo <hilo>, o archiva los que sobren (telar hilos los lista al final)")]


def _vinculos(ctx, abiertos: frozenset[str] | None = None) -> list[dict]:
    est = mod_estado.abrir(ctx.config)
    try:
        vinculos = est.vinculos()
    except mod_estado.ErrorDeEstado as e:
        return [_r("vínculos", FALLA, str(e), "borra el archivo: es derivado")]
    if not vinculos:
        return [
            _r("vínculos", AVISO, "ningún hilo vinculado todavía", "telar vincular <carpeta>")
        ]
    unidades = lectura.indice(ctx.perfil, ctx.config.raiz)
    rotos = [h for h, r in vinculos.items() if not (Path(ctx.config.raiz) / r).exists()]
    ajenos = [h for h, r in vinculos.items() if r not in unidades and h not in rotos
              and productos.de_archivo(ctx.config, r) is None]
    huerfanos = _sin_ventana(ctx, vinculos, abiertos)
    # el conteo dice cuántos vínculos tienen tab: un vínculo colgado de un nombre que
    # ya no existe no es un hilo vinculado, y contarlo como tal esconde justo la falla
    con_tab = len(vinculos) - len(huerfanos)

    if rotos:
        salida = [
            _r(
                "vínculos",
                FALLA,
                f"{len(rotos)} apuntan a carpetas que no existen: {', '.join(rotos[:4])}",
                "telar hilo vincular <carpeta> --hilo <hilo>, o telar hilo olvidar",
            )
        ]
    elif ajenos:
        salida = [
            _r(
                "vínculos",
                AVISO,
                f"{len(ajenos)} apuntan a carpetas que el perfil no declara: {', '.join(ajenos[:4])}",
                "no tendrán ficha; agrégalas a un arquetipo o vincúlalos a otra carpeta",
            )
        ]
    elif huerfanos:
        salida = [_r("vínculos", OK, f"{con_tab} con tab abierto, de {len(vinculos)} vinculados")]
    else:
        salida = [_r("vínculos", OK, f"{_comun.plural(len(vinculos), 'hilo')} vinculados")]
    return salida + _huerfanos(huerfanos, "vínculo", "vínculos")


def _huerfanos(nombres: list[str], singular: str, plural: str) -> list[dict]:
    """El aviso de lo que quedó colgado de un nombre que ya no es ningún tab.

    Pasa sin que nadie haga nada raro: renombrar un tab desde el multiplexor
    (`prefix + ,`) es la forma natural de renombrar una ventana, y el estado se
    guarda por nombre. También pasa, y es inocuo, cuando se anota un hilo antes de
    abrirlo.
    """
    if not nombres:
        return []
    que = singular if len(nombres) == 1 else plural
    return [
        _r(
            "sin ventana",
            AVISO,
            f"{len(nombres)} {que}: {', '.join(nombres[:4])}",
            "si renombraste el tab, `telar hilo adoptar <nombre>` desde él recupera su"
            " estado; si ya no sirve, `telar hilo olvidar --hilo <nombre>`",
        )
    ]


def _partes(v: str) -> tuple[int, ...]:
    """«3.7c» → (3, 7). Lo que no sea número se ignora: las letras de tmux no ordenan."""
    import re as _re

    return tuple(int(p) for p in _re.findall(r"\d+", v)[:3])


def _terminales() -> list[dict]:
    """Las terminales de la máquina (telar.pseudoterminales): al acabarse, tmux no abre ventanas y la página no muestra
    ninguna. De quién son se pregunta solo si van quedando pocas. Aparte, los shells que quedaron vivos sin su ventana,
    que ocupan una cada uno (un telar de antes los dejaba al mirar un hilo: `movil.ordenes_ver`)."""
    from telar import pseudoterminales as pt

    u = pt.uso()
    if u is None:
        return []
    cuantas = f"{u.en_uso} de {u.tope} en uso"
    sueltos = pt.sueltos()
    fuga = [_r("terminales", AVISO, f"{len(sueltos)} shells siguen vivos sin su ventana, y cada uno ocupa una terminal",
               f"no corre nada en ellos; se cierran con: kill -HUP {' '.join(map(str, sueltos))}")] \
        if len(sueltos) >= pt.MUCHOS_SUELTOS else []
    if u.parte < pt.UMBRAL:
        return [_r("terminales", OK, cuantas), *fuga]
    tienen = pt.quienes(pt.programas())
    return [_r("terminales", FALLA if u.en_uso >= u.tope else AVISO,
               f"{cuantas}{f'; las que más tienen: {tienen}' if tienen else ''}. Sin terminales no se abre ninguna ventana",
               pt.que_hacer(u)), *fuga]


def _disco_frenado() -> list[dict]:
    """El servicio de macOS que escribió un `telar instalar` de antes, sin ProcessType: launchd le frena el disco y lo que
    recorre carpetas (`/proyectos`) tarda decenas de segundos (telar.instalacion.TIPO_LAUNCHD). Desplegar reinicia el
    servicio, pero no vuelve a leer su plist: hay que instalarlo de nuevo."""
    import plistlib

    from telar import instalacion

    ruta = instalacion.ruta_servicio()
    if ruta.suffix != ".plist" or not ruta.is_file():
        return []
    try:
        tipo = plistlib.loads(ruta.read_bytes()).get("ProcessType")
    except (OSError, ValueError, plistlib.InvalidFileException):
        return []
    if tipo == instalacion.TIPO_LAUNCHD:
        return []
    return [_r("servicio", AVISO, "macOS le frena el disco a telar serve (su plist es de antes): la lista de proyectos puede"
               " tardar decenas de segundos", "telar instalar --si (lo escribe de nuevo y reinicia el servicio)")]


def _https_delante() -> list[dict]:
    """Si se entra a la página por un https de `tailscale serve` (`--web-url` sin `--web-socket`), que Tailscale de verdad la
    pase a su puerto: si no, `telar abrir` y las otras máquinas van a una dirección donde no contesta nadie. Una dirección
    que no es de Tailscale no se revisa, y la de la puerta la revisa `_servidor`. En macOS tiene que pasarla a 127.0.0.1
    (`instalacion.HTTPS_POR_LOCALHOST`): a la IP de Tailscale propia conecta y no contesta nunca."""
    from urllib.parse import urlsplit

    from telar import instalacion
    from telar.ordenes.instalar import PUERTO_PAGINA, direccion_pagina, salud_corriendo

    como = instalacion.pagina_del_servicio()
    url = como.get("web_url", "")
    try:
        u = urlsplit(url)
        host, entrada = u.hostname or "", u.port or 443
    except ValueError:
        host = ""
    if not url or como.get("web_socket") or not host.endswith(".ts.net"):
        return []
    puerto = int(como["web_puerto"]) if como.get("web_puerto", "").isdigit() else PUERTO_PAGINA
    base = instalacion.detras_del_https(puerto)
    arreglo = (f"tailscale serve --bg --https={entrada} {base} (la pone en {url}), o telar instalar --web-url no "
               "(vuelve a entrar por su puerto)")
    try:
        r = subprocess.run(["tailscale", "serve", "status", "--json"], capture_output=True, text=True, timeout=10)
        dice = json.loads(r.stdout or "{}") if r.returncode == 0 else None
    except (OSError, ValueError, subprocess.TimeoutExpired):
        dice = None
    if not isinstance(dice, dict):
        return [_r("página", AVISO, f"se entra por {url}, y no pude preguntarle a Tailscale si la sirve", "tailscale serve status")]
    sitio = (dice.get("Web") or {}).get(f"{host}:{entrada}") or {}
    destino = str(((sitio.get("Handlers") or {}).get("/") or {}).get("Proxy") or "")
    destino = destino.rstrip("/").replace("://localhost:", "://127.0.0.1:")
    if destino == base:
        if instalacion.HTTPS_POR_LOCALHOST and (salud := salud_corriendo()) and not salud.get("web_local"):
            return [_r("página", AVISO, f"se entra por {url}, que Tailscale pasa a {base}, y telar serve no escucha ahí (es de"
                       " antes, u otro programa ocupa ese puerto)", "telar instalar --si; si sigue, qué lo ocupa: "
                       f"lsof -nP -iTCP:{puerto} -sTCP:LISTEN")]
        return [_r("página", OK, f"{url} → {base}")]
    if instalacion.HTTPS_POR_LOCALHOST and destino == direccion_pagina(puerto)[0]:
        return [_r("página", AVISO, f"se entra por {url}, pero Tailscale la pasa a {destino}, la IP de esta misma máquina: en"
                   " macOS no llega a ella, y la página no contesta nunca", arreglo)]
    dice_que = f"Tailscale la pasa a {destino}, y la página está en {base}" if destino else "Tailscale no la sirve"
    return [_r("página", AVISO, f"se entra por {url}, pero {dice_que}", arreglo)]


def _version_mux(ctx) -> list[dict]:
    """La versión instalada contra la que el backend declara necesitar.

    telar habla por acciones que no existían en cualquier versión (`#{pane_current_command}`,
    `-t` con `=nombre:`). Cuando falta una, el error que sale es
    del programa y no dice que el problema es la edad.
    """
    try:
        mux = obtener_mux(ctx.config)
    except ErrorDeMux:
        return []
    minima = getattr(mux, "version_minima", "")
    try:
        instalada = mux.version()
    except ErrorDeMux:
        instalada = ""
    nombre = ctx.config.multiplexor
    if not instalada:
        return [_r("versión", AVISO, f"no pude preguntarle su versión a {nombre}")]
    if minima and _partes(instalada) < _partes(minima):
        return [
            _r("versión", AVISO, f"{nombre} {instalada}; telar se probó con {minima} o más",
               f"actualiza {nombre}: telar usa acciones que las versiones viejas no traen")
        ]
    return [_r("versión", OK, f"{nombre} {instalada}")]


def _ficha(ctx) -> list[dict]:
    """Quién arma la ficha: `[ficha]`, que es tabla aparte de `[proveedores.*]`."""
    from telar.proveedores import estado as prov_estado

    cfg = ctx.config.ficha
    if cfg.nombre not in prov_estado.REGISTRO:
        conocidos = ", ".join(sorted(prov_estado.REGISTRO))
        return [
            _r("ficha", FALLA, f"proveedor desconocido: {cfg.nombre}",
               f"en [ficha], `proveedor` tiene que ser uno de: {conocidos}")
        ]
    try:
        prov_estado.obtener(cfg)
    except Exception as e:  # noqa: BLE001 - el proveedor se queja como quiera
        return [_r("ficha", FALLA, f"{cfg.nombre}: {e}", "revisa la sección [ficha] de la configuración")]
    return [_r("ficha", OK, f"la arma el proveedor {cfg.nombre}")]


def _proveedores(ctx) -> list[dict]:
    _comun.asegurar_proveedores(ctx.config)
    declarados = list(ctx.config.proveedores.values())
    if not declarados:
        return [
            _r(
                "proveedores",
                AVISO,
                "ninguno: telar no sale de la máquina",
                "declara uno en [proveedores.<nombre>] si quieres agenda o tareas externas",
            )
        ]
    from telar.proveedores import clase

    sin_registrar = [p.nombre for p in declarados if clase(p) not in REGISTRO]
    if sin_registrar:
        return [
            _r(
                "proveedores",
                FALLA,
                f"declarados y no registrados: {', '.join(sin_registrar)}",
                "instala el paquete que los registra, o quítalos de la configuración",
            )
        ]
    activos = [p for p in declarados if p.activo]
    if not activos:
        return [_r("proveedores", OK, "ninguno activo")]
    # cómo se ve la ficha de una pestaña de proveedor: la de una tarea (sin `vista`) o `lectura`
    avisos = []
    for p in activos:
        vista = str(p.opciones.get("vista") or "")
        if vista and vista not in VISTAS_DE_FICHA:
            return [_r("proveedores", FALLA, f"{p.nombre}: no hay una vista «{vista}» para su ficha",
                       f"en [proveedores.{p.nombre}] vista: {', '.join(VISTAS_DE_FICHA)}, o ninguna (la de una tarea)")]
        if vista and not p.opciones.get("pestana"):
            avisos.append(_r("proveedores", AVISO, f"{p.nombre}: vista = «{vista}» sin pestana: sus ítems son pendientes y su "
                             "ficha se ve como la de una tarea", f"dale una pestana en [proveedores.{p.nombre}], o quítale la vista"))
    # el alcance es lo que cada proveedor promete tocar: se lee aquí, antes de confiar
    lineas = []
    for pr in activos:
        try:
            alcance = REGISTRO[pr.nombre](pr).alcance  # type: ignore[operator]
        except Exception:  # noqa: BLE001 - un proveedor roto se reporta, no revienta doctor
            alcance = "no supo decir qué toca"
        lineas.append(_r("proveedor", OK, f"{pr.nombre}: {alcance}"))
    return [*avisos, *lineas]


def _tareas_del_tipo(ctx) -> list[dict]:
    """Que un proveedor con `tipo = "tipo"` lea la carpeta de `[tipos.tarea]`: sus filas llevan
    `tarea:<id>`, y `telar objeto` abre esa dirección en la carpeta del tipo. Si son otras, la dirección
    abre otra tarea con el mismo id, o ninguna. Es un aviso: los pendientes se ven igual."""
    t = next((x for x in getattr(ctx.config, "tipos", ()) if x.clave == "tarea"), None)
    salida = []
    for p in ctx.config.proveedores_activos():
        if p.opciones.get("tipo") != "tipo" or not isinstance(p.opciones.get("carpeta"), str):
            continue
        if t is None:
            salida.append(_r("tareas", AVISO, f"{p.nombre} lee tareas del tipo y no hay [tipos.tarea]: "
                             "sus direcciones (tarea:<id>) no se abren con telar objeto",
                             "declara [tipos.tarea] carpeta, la misma del proveedor"))
            continue
        if not t.carpeta:
            continue  # viven en otra máquina (`en`): allá se abren, y esta no puede comparar carpetas
        suya, del_tipo = (Path(c).expanduser().resolve() for c in (p.opciones["carpeta"], t.carpeta))
        if suya != del_tipo:
            salida.append(_r("tareas", AVISO, f"{p.nombre} lee {suya} y [tipos.tarea] es {del_tipo}: "
                             "telar objeto tarea:<id> abriría otra tarea, o ninguna",
                             f"pon en [proveedores.{p.nombre}] carpeta la misma de [tipos.tarea]"))
    return salida


def _tareas_de_carpeta(ctx) -> list[dict]:
    """Lo que un repositorio declara de sus tareas (`.telar/tareas.yaml`, telar.tareas_de_carpeta) y no se puede usar, las
    que no se leyeron, y cuántas casillas abiertas quedan sin su tarea. Lo que dice cada tarea lo revisa `telar tareas
    validar`."""
    from telar import tareas_de_carpeta as mod

    if not mod.declaraciones(ctx.config)[0] and not mod.declaraciones(ctx.config)[1]:
        return []
    salida = [_r("tareas", AVISO, f"{donde}: {motivo}", "corrígelo en su repositorio; qué va en cada campo: telar tareas validar")
              for donde, motivo in mod.leer(ctx.config, todas=True)[1].items()]
    for lugar in mod.lugares(ctx.config)[0]:
        try:
            if not mod.prefijo(lugar):
                salida.append(_r("tareas", AVISO, f"{lugar.repo}: {lugar.relativa or 'la raíz'} tiene tareas y no dice su "
                                 "prefijo: las nuevas van a la carpeta única",
                                 f"declara {mod.CLAVE_PREFIJO} en el frontmatter de su README.md, o en el de una carpeta de más arriba"))
        except mod.ErrorDeDeclaracion as e:
            salida.append(_r("tareas", AVISO, str(e), "de 2 a 5 letras minúsculas"))
    salida += _indice_sin_driver(mod.lugares(ctx.config)[0])
    salida += _tareas_sin_driver(mod.lugares(ctx.config)[0])
    from telar.ordenes.tareas import casillas_en_palabras
    from telar.servicios import validar_tareas

    if (sueltas := validar_tareas.casillas(ctx)):
        salida.append(_r("tareas", AVISO, f"{casillas_en_palabras(sueltas)}: ahí una casilla no es una tarea",
                         f"telar tareas validar dice cuáles; una lista que no es de tareas lleva antes {mod.MARCA_NO_TAREAS}"))
    return salida


def _indice_sin_driver(lugares) -> list[dict]:
    """Los repositorios con tareas cuyos README con índice no marca `merge=telar-indice` en `.gitattributes`: ahí, dos copias
    que agregan una tarea a la vez chocan en git (telar.fusion_indice). Solo se avisa: el `.gitattributes` es del
    repositorio, y lo escribe quien lo cuida."""
    from telar import fusion_indice
    from telar import tareas_de_carpeta as mod

    por_repo: dict = {}
    for lugar in lugares:
        try:
            if lugar.leeme.is_file() and mod.seccion(lugar.leeme.read_text(encoding="utf-8").splitlines()) is not None:
                por_repo.setdefault(lugar.raiz, []).append(lugar.leeme.relative_to(lugar.raiz).as_posix())
        except (OSError, UnicodeDecodeError, ValueError):
            continue
    salida = []
    for raiz, leemes in por_repo.items():
        if (sin := _sin_marcar(raiz, leemes, fusion_indice.DRIVER)):
            salida.append(_r("tareas", AVISO, f"{raiz.name}: {len(sin)} README con índice de tareas sin `merge={fusion_indice.DRIVER}` "
                             f"({', '.join(sin[:3])}{'…' if len(sin) > 3 else ''}): dos copias que agregan una tarea a la vez chocan",
                             f"agrega `README.md merge={fusion_indice.DRIVER}` al .gitattributes del repositorio"))
    return salida


def _tareas_sin_driver(lugares) -> list[dict]:
    """Lo mismo con los archivos de las tareas y `merge=telar-tarea` (telar.fusion_tarea): sin él, una nota en una copia y el
    cierre en otra chocan. Se mira una tarea de cada carpeta: el patrón es de la carpeta."""
    from telar import fusion_tarea
    from telar.tipos import tarea as tipo

    por_repo: dict = {}
    for lugar in lugares:
        try:
            una = next((p for p in sorted(lugar.ruta.glob("*.md")) if tipo.FORMA_CON_PREFIJO.fullmatch(p.stem)), None)
            if una is not None:
                por_repo.setdefault(lugar.raiz, {})[una.relative_to(lugar.raiz).as_posix()] = lugar.ruta
        except (OSError, ValueError):
            continue
    salida = []
    for raiz, tareas in por_repo.items():
        if (sin := _sin_marcar(raiz, list(tareas), fusion_tarea.DRIVER)):
            carpetas = [tareas[x].relative_to(raiz).as_posix() for x in sin]
            lineas = " y ".join(f"`**/{n}/*-????.md merge={fusion_tarea.DRIVER}`" for n in sorted({tareas[x].name for x in sin}))
            salida.append(_r("tareas", AVISO, f"{raiz.name}: las tareas de {_comun.plural(len(sin), 'carpeta')} sin `merge={fusion_tarea.DRIVER}` "
                             f"({', '.join(carpetas[:3])}{'…' if len(sin) > 3 else ''}): dos copias que cambian la misma a la vez chocan",
                             f"agrega {lineas} al .gitattributes del repositorio"))
    return salida


def _sin_marcar(raiz: Path, archivos: list[str], driver: str) -> list[str]:
    """Cuáles de esos archivos no tienen ese driver de fusión en el `.gitattributes` del repositorio; [] si git no lo dice."""
    try:
        r = subprocess.run(["git", "-C", str(raiz), "check-attr", "-z", "--stdin", "merge"], input="\0".join(archivos) + "\0",
                           capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.TimeoutExpired):
        return []
    campos = r.stdout.split("\0")
    return [campos[i] for i in range(0, len(campos) - 2, 3) if campos[i + 2] != driver] if r.returncode == 0 else []


#: cuántas de las tareas que faltan se nombran; las urgentes van primero, y todas
FALTAN = 5


def _mis_tareas(ctx, dichos: set[Path] | frozenset = frozenset()) -> list[dict]:
    """Si esta copia muestra todas las tareas de la persona (telar.mias_en_red): cuántas hay aquí y de qué mundos, los
    repositorios con tareas que van atrás, y las que otra de sus máquinas ve como suyas y aquí no, con su causa. De uno de
    `dichos`, la causa ya está en «commits sin subir»."""
    from collections import Counter

    from telar import mias_en_red
    from telar.servicios import tipos as servicio

    if not servicio.hay(ctx):
        return []
    suyas, fallas = mias_en_red.aqui(ctx)
    atras = mias_en_red.atrasados(ctx.config)
    dicho = {n for n, d in atras.items() if d["sin_subir"] and Path(d["ruta"]).resolve() in dichos}
    salida = [_r("mis tareas", AVISO, f"{n} va {_comun.plural(d['atras'], 'commit')} atrás: pueden faltar tareas"
                 + (f" ({d['intento_solo']['detalle']})" if d["intento_solo"] and n not in dicho else ""),
                 "lo de «commits sin subir» lo pone al día" if n in dicho else "sincronízalo: también tiene commits sin subir" if d["sin_subir"] else f"git -C {shlex.quote(d['ruta'])} pull --ff-only")
              for n, d in atras.items()]
    if fallas:
        return [*salida, _r("mis tareas", AVISO, f"no se pudieron leer todas ({'; '.join(fallas)[:200]}): no se comparan con las otras máquinas")]
    # las que están aparte (pospuestas, en «algún día») se cuentan solas: una máquina con un telar de antes no las dice
    aparte = [t for t in suyas if t.get("aparte")]
    suyas = [t for t in suyas if not t.get("aparte")]
    urgentes = sum(t["urgente"] for t in suyas)
    mundos = Counter(t["mundo"] or "sin clasificar" for t in suyas)
    cuantas = f"{len(suyas)} tuyas aquí, {urgentes} urgentes" + (f", y {len(aparte)} para después" if aparte else "")
    if len(mundos) > 1:
        cuantas += f" ({', '.join(f'{n} {m}' for m, n in mundos.most_common())}): con un mundo puesto, la página cuenta las de otro y las muestra con un clic"
    salida.append(_r("mis tareas", OK, cuantas))
    for maquina, r in sorted(mias_en_red.de_otras(ctx).items()):
        if not r.get("ok") or not isinstance(r.get("mias"), list):
            salida.append(_r("mis tareas", AVISO, f"{maquina} no dijo cuáles ve ({str(r.get('error') or 'no contestó')[:120]}): no se comparan",
                             f"si su telar es de antes, actualízalo: telar --version en {maquina}"))
            continue
        if (otro := _otro_nombre(ctx, r.get("nombres"))):
            salida.append(_r("mis tareas", AVISO, f"{maquina} te conoce como {otro}: una tarea a tu nombre puede ser tuya aquí y allá no",
                             "que digan lo mismo: `[persona] nombre` en la configuración de las dos, o git config user.name"))
        aqui_no = mias_en_red.faltan(ctx, suyas, r["mias"], atras)
        aqui = {t["id"] for t in suyas}
        alla_no = len(aqui - {t.get("id") for t in r["mias"] if isinstance(t, dict)})
        if not aqui_no and not alla_no:
            salida.append(_r("mis tareas", OK, f"{maquina} ve las mismas"))
            continue
        dichas = max(FALTAN, sum(bool(t.get("urgente")) for t in aqui_no))
        nombres = "; ".join(f"{t['id']}{' (urgente)' if t.get('urgente') else ''} «{str(t.get('titulo') or '')[:50]}»: {t['por']}"
                            for t in aqui_no[:dichas])
        mas = f"; y {len(aqui_no) - dichas} más" if len(aqui_no) > dichas else ""
        partes = [f"aquí {'falta' if len(aqui_no) == 1 else 'faltan'} {len(aqui_no)}: {nombres}{mas}" if aqui_no else "",
                  f"allá {'falta' if alla_no == 1 else 'faltan'} {alla_no}" if alla_no else ""]
        salida.append(_r("mis tareas", AVISO, f"{maquina} ve {len(r['mias'])} tuyas y aquí hay {len(suyas)}; " + "; ".join(p for p in partes if p),
                         "pon al día las dos copias" + (f"; por qué faltan allá lo dice telar doctor en {maquina}" if alla_no else "")))
    return salida


def _otro_nombre(ctx, nombres) -> str:
    """Los `nombres` con que otra máquina conoce a la persona, si ninguno es uno de los de aquí; "" si coinciden o no los dijo."""
    from telar import mias

    dichos = [n for n in nombres if isinstance(n, str)] if isinstance(nombres, list) else []
    return "" if not dichos or any(mias.su_nombre(ctx.config, n) for n in dichos) else " o ".join(f"«{n}»" for n in dichos)


def _cada_vista(ctx) -> list[dict]:
    """Si cada lista de tareas trae todas las abiertas de la persona (docs/principios.md): lo que lista cada orden, y el día, de donde
    sale todo lo de la página, contra el total. En orden, una sola línea; si a una le faltan, cuáles."""
    from telar import alla, objetos
    from telar.servicios import ErrorDeServicio, hoy, pendientes
    from telar.servicios import tipos as servicio

    if not servicio.hay(ctx):
        return []
    try:
        suyas = servicio.lista(ctx, "tarea", mias=True).tareas
    except ErrorDeServicio:
        return []  # ya lo dijo «mis tareas»

    total = {t.id: t.titulo for t in suyas}

    def del_dia() -> set[str]:
        d = hoy.hoy(ctx)
        return {f.id for f in (*d.pendientes, *d.proximas, *d.algun_dia)}

    def de_pendientes() -> set[str]:
        return {str(f.model_dump().get("id")) for f in pendientes.pendientes(ctx, proveedores=True).pendientes}

    def de_objetos() -> set[str]:
        return {o.id for o in objetos.listar(ctx, "tarea").objetos}

    # `telar pendientes` no las trae, y lo dice: están en `telar objeto tarea:`
    en_algun_dia = {t.id for t in suyas if t.estado == "algun-dia"}
    vistas = {"el día (telar hoy y la página)": del_dia, "telar objeto tarea:": de_objetos,
              "telar pendientes --proveedores": lambda: de_pendientes() | en_algun_dia}
    salida, antes = [], alla.MEMORIA
    for nombre, leer in vistas.items():
        try:
            alla.MEMORIA = alla.MEMORIA_SERVE  # el día y los pendientes preguntan lo mismo a la máquina de las tareas: una vez
            faltan = sorted(set(total) - leer())
        except ErrorDeServicio as e:
            salida.append(_r("cada vista", AVISO, f"{nombre}: no se pudo leer ({str(e)[:100]})"))
            continue
        finally:
            alla.MEMORIA = antes
        if faltan:
            dichas = "; ".join(f"{i} «{total[i][:50]}»" for i in faltan[:FALTAN]) + (f"; y {len(faltan) - FALTAN} más" if len(faltan) > FALTAN else "")
            salida.append(_r("cada vista", AVISO, f"{nombre}: {len(total) - len(faltan)} de {len(total)} tuyas; faltan {dichas}",
                             "si las tareas viven en otra máquina, actualiza su telar; si es el mismo, es una falla: una tarea abierta tuya "
                             "no sale de una lista sin decirlo"))
    return salida or [_r("cada vista", OK, f"las {len(total)} tuyas están en las {len(vistas)} listas: {', '.join(vistas)}")]


def _mundos_de_las_tareas(ctx) -> list[dict]:
    """Lo que queda de cuando una tarea decía su `area` y no su `mundo`: las que todavía la dicen (hay que migrarlas) y,
    si ninguna la dice, las `areas` de la configuración que ya no hacen falta. También las que dicen un mundo que aquí no
    se declara. Las tareas de otra máquina se le piden solo si aquí quedan `areas`."""
    from telar import mundos
    from telar.servicios import ErrorDeServicio
    from telar.servicios import tipos as servicio

    cfg = ctx.config
    hay = mundos.declarados(cfg)
    t = next((x for x in getattr(cfg, "tipos", ()) if x.clave == "tarea"), None)
    if not hay:
        return []
    salida = []
    for p in cfg.proveedores_activos():
        area = p.opciones.get("area")
        if isinstance(area, str) and area and not p.opciones.get("mundo"):
            salida.append(_r("mundos", AVISO, f"[proveedores.{p.nombre}] area = \"{area}\" es lo de antes de `mundo`",
                             f"cámbiala por mundo = \"{mundos.de_antes(cfg, area) or hay[0]}\""))
    con_areas = [m.nombre for m in cfg.mundos if m.areas]
    if t is None or not (t.carpeta or con_areas):
        return salida
    try:
        if t.carpeta and not t.en:
            tareas = [x for x, _ in servicio.indice(ctx, "tarea").consultar()]
        else:
            tareas = servicio.lista(ctx, "tarea", todas=True).tareas if con_areas else []
    except (ErrorDeServicio, OSError) as e:
        return [*salida, _r("mundos", AVISO, f"no pude leer las tareas para saber si alguna dice todavía `area`: {e}")]
    de_antes = [x.id for x in tareas if x.area]
    if de_antes:
        en = f" (en {t.en})" if t.en else ""
        salida.append(_r("mundos", AVISO, f"{len(de_antes)} tareas dicen `area:` y no `mundo:`; se leen igual, por las "
                         "`areas` de [mundos]", f"telar mundos migrar-tareas --ver{en}, y sin --ver"))
    elif con_areas:
        salida.append(_r("mundos", AVISO, f"ninguna tarea dice ya `area:`: las `areas` de {', '.join(con_areas)} no hacen falta",
                         "quítalas de la configuración: " + ", ".join(f"[mundos.{m}] areas" for m in con_areas)))
    viejas = sorted({x.mundo for x in tareas if x.mundo and x.mundo not in hay and mundos.vigente(cfg, x.mundo)})
    if not t.en and viejas:
        salida.append(_r("mundos", AVISO, f"hay tareas con el nombre de antes de un mundo: {', '.join(viejas)} (se leen igual)",
                         "telar mundos migrar-tareas"))
    if not t.en and (raros := sorted({x.mundo for x in tareas if x.mundo and not mundos.vigente(cfg, x.mundo)})):
        salida.append(_r("mundos", AVISO, f"hay tareas de un mundo que aquí no se declara: {', '.join(raros)} "
                         "(valen por la carpeta de su proyecto)", "declara [mundos.<nombre>], o cámbiales el mundo"))
    return salida


def _ganchos_vivos(ctx) -> list[dict]:
    """El comando anotado en los ganchos del agente, ¿todavía existe?

    `instalar` escribe la ruta absoluta de telar, que es lo correcto —el PATH de un
    gancho no es el de tu shell—, pero un venv rehecho o un `pipx reinstall` la dejan
    apuntando a un ejecutable muerto. El agente se traga el error en silencio y la
    atención simplemente deja de moverse; sin esto, doctor manda a instalar lo que ya
    estaba instalado.
    """
    from telar.agente import INCLUIDOS, obtener as obtener_agente

    salida: list[dict] = []
    for nombre in INCLUIDOS:
        try:
            agente = obtener_agente(nombre, ctx.config)
            instalados = agente.comandos_instalados()
        except Exception:  # noqa: BLE001 - un agente ajeno no tiene por qué ser prolijo
            continue
        for comando in sorted({c for c in instalados if c}):
            programa = shlex.split(comando)[0] if comando else ""
            if programa and not (Path(programa).exists() or shutil.which(programa)):
                salida.append(
                    _r("ganchos", FALLA, f"{nombre}: apuntan a «{programa}», que ya no está",
                       "vuelve a instalarlos con `telar agente instalar` desde el telar que uses hoy")
                )
            elif programa:
                salida.append(_r("ganchos", OK, f"{nombre}: llaman a «{programa}»"))
    return salida


def _ganchos(ctx, abiertos: frozenset[str] | None = None) -> list[dict]:
    """Los ganchos son lo que telar NO puede hacer solo: que alguien le cuente.

    Dos, y los dos los llama quien corre los hilos: `telar tiempo marcar` cuando
    cambia el foco, y `telar atencion set` desde el agente. Se comprueban por sus
    huellas, porque no hay registro de instalación que valga: si hay marcas de hoy,
    el gancho del foco está puesto.
    """
    est = mod_estado.abrir(ctx.config)
    salida = []

    try:
        lineas = est.ruta(mod_estado.FOCO).read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        lineas = []
    marcas = mod_estado.marcas_desde(lineas)
    arreglo_foco = (
        "haz que el multiplexor llame a `telar tiempo marcar` al cambiar de tab,"
        f" con ${_comun.VARIABLE_HILO} exportado"
    )
    if not marcas:
        salida.append(_r("gancho foco", AVISO, "nunca se anotó un cambio de foco", arreglo_foco))
    else:
        ultima = marcas[-1].cuando
        dias = (dt.datetime.now() - ultima).days
        if dias >= 2:
            salida.append(
                _r("gancho foco", AVISO, f"la última marca es de hace {dias} días", arreglo_foco)
            )
        else:
            salida.append(_r("gancho foco", OK, f"última marca: {ultima:%Y-%m-%d %H:%M}"))

    atenciones = est.atenciones()
    colgadas = _sin_ventana(ctx, atenciones, abiertos)
    # una atención anotada en un nombre sin tab no la dijo ningún agente vivo: es la
    # que se quedó atrás cuando el tab se renombró, y el tab de verdad perdió su símbolo
    vivas = [h for h in atenciones if h not in colgadas]
    if vivas:
        salida.append(_r("gancho agente", OK, f"{len(vivas)} hilos con atención anotada"))
    else:
        salida.append(
            _r(
                "gancho agente",
                AVISO,
                "ningún agente ha dicho en qué anda",
                "que el agente llame a `telar atencion set trabajando|espera|termino`",
            )
        )
    salida += _huerfanos(colgadas, "atención", "atenciones")

    if os.environ.get(_comun.VARIABLE_HILO):
        salida.append(_r("hilo actual", OK, f"${_comun.VARIABLE_HILO}={os.environ[_comun.VARIABLE_HILO]}"))
    else:
        salida.append(
            _r(
                "hilo actual",
                AVISO,
                f"sin ${_comun.VARIABLE_HILO}: telar tiene que adivinarlo por el foco",
                "expórtala al abrir cada hilo; el foco lo mueve la persona y miente",
            )
        )
    return salida
