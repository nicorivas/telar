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
from pathlib import Path

from telar import estado as mod_estado
from telar import lectura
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
    revisiones += _perfil(ctx)
    revisiones += _carpeta_telar(ctx)
    revisiones += _repos(ctx)
    revisiones += _modulos(ctx)
    revisiones += _temas(ctx)
    revisiones += _horarios(ctx)
    revisiones += _vistas(ctx)
    revisiones += _retirados(ctx)
    revisiones += _agentes(ctx)
    revisiones += _agentes_de_otras(ctx)
    revisiones += _disparadores(ctx)
    revisiones += _deseado(ctx)
    revisiones += _estado(ctx)
    revisiones += _vinculos(ctx, abiertos)
    revisiones += _gemelos(ctx)
    revisiones += _version_mux(ctx)
    revisiones += _ganchos_vivos(ctx)
    revisiones += _ficha(ctx)
    revisiones += _proveedores(ctx)
    revisiones += _tareas_del_tipo(ctx)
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
        for bien, dice in mod_remoto.revisar(r):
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
    """El horario de los mundos (`[mundos]`, y su parte en la raíz: `<raiz>/.telar/mundos.toml`, telar.mundos_raiz): que se
    lea y esté commiteado, lo de la raíz que esta máquina no aplica, lo que solo está en esta máquina, y dos horarios que
    se pisan (a esa hora no rige ninguno de los dos)."""
    import subprocess

    from telar import git, mundos_raiz, temas
    from telar import horario as mod_horario

    cfg = ctx.config
    if not getattr(cfg, "mundos", ()):
        return []
    archivo_raiz = getattr(cfg, "mundos_archivo", None)
    n = temas.nombre_raiz(archivo_raiz)
    salida = []
    if getattr(cfg, "mundos_error", ""):
        salida.append(_r("horarios", FALLA, f"los de {n} no se leen, y no se aplican: {cfg.mundos_error}",
                         "arréglalo a mano (si es un choque de git, deja una versión) o vuelve a la de git: "
                         f"git checkout -- {archivo_raiz}"))
    for c in mundos_raiz.choques_de(cfg):
        salida.append(_r("horarios", AVISO, f"{mod_horario.decir_choque(c)}: a esa hora no rige ninguno de los dos, sino "
                         f"el de fuera ({cfg.mundos_fuera or 'ambos'})", "acorta uno en ⚙ mundos › horario"))
    for s in getattr(cfg, "mundos_sobran", ()):
        salida.append(_r("horarios", AVISO, f"en {n} y no en esta máquina, no se aplica: {s}",
                         f"declara ese mundo aquí, o quítalo de {n} en ⚙ mundos de la máquina que lo declara"))
    if archivo_raiz is not None and archivo_raiz.exists():
        repo = git.repositorio(archivo_raiz)
        if repo is not None:
            r = subprocess.run(["git", "-C", str(repo), "status", "--porcelain", "--", str(archivo_raiz)],
                               capture_output=True, text=True)
            if r.stdout.strip():
                salida.append(_r("horarios", AVISO, f"{archivo_raiz} tiene cambios sin commitear: las otras máquinas no los ven",
                                 "telar mundos subir"))
    donde = getattr(cfg, "mundos_donde", {}) or {}
    solo_aqui = [f"el horario de {m}" for m, d in (donde.get("horario") or {}).items() if d == "maquina"]
    solo_aqui += ["fuera"] if donde.get("fuera") == "maquina" else []
    if archivo_raiz is not None and solo_aqui:
        salida.append(_r("horarios", AVISO, f"solo en esta máquina: {', '.join(solo_aqui)} (las otras pueden regir distinto)",
                         "telar mundos migrar --ver (y sin --ver, para que valgan en todas)"))
    if not salida:
        salida.append(_r("horarios", OK, f"en {n}: {archivo_raiz}" if archivo_raiz is not None
                                     else "en esta máquina (la configuración no dice raiz)"))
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


def _perfil(ctx) -> list[dict]:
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
    if leidos and not rotos and len(salida) == 0:
        salida.append(_r("módulos", OK, ", ".join(m.nombre for m in leidos)))
    return salida


def _vistas(ctx) -> list[dict]:
    """Lo declarado a mano en las tablas que `[vistas]` reemplaza (`[bloques]`, `[apps]`, `[secciones]`,
    `[resultados]`): telar lo sigue leyendo, y aquí se sugiere la `[vistas.x]` que da lo mismo, escrita en TOML
    para copiarla tal cual (docs/propuestas/vistas.md). Un aviso por cada una; sin ninguna y con vistas, un ok.
    Sin nada, nada. Una clave declarada en dos tablas de antes (`[bloques.x]` y `[apps.x]`) no cabe en una
    vista, que es una sola cosa: se dice que se queda como está, sin aviso, porque no tiene arreglo."""
    from telar.config import clave_toml, como_vista, vista_en_toml

    cfg = ctx.config
    de_antes = tuple(getattr(cfg, "vistas_de_antes", ()) or ())
    tablas_de: dict[str, list[str]] = {}
    for tabla, clave in de_antes:
        tablas_de.setdefault(clave, []).append(tabla)
    salida, compartidas = [], []
    for tabla, clave in de_antes:
        if len(tablas_de[clave]) > 1:
            if tablas_de[clave][0] == tabla:
                compartidas.append(" y ".join(f"[{t}.{clave_toml(clave)}]" for t in tablas_de[clave]))
            continue
        cosa = next((c for c in getattr(cfg, tabla) if c.clave == clave), None)
        if cosa is None:
            continue
        salida.append(_r("vistas", AVISO, f"[{tabla}.{clave_toml(clave)}] es de la forma de antes: telar la sigue leyendo",
                         "cámbiala por:\n" + vista_en_toml(clave, como_vista(tabla, cosa))))
    for cuales in compartidas:
        salida.append(_r("vistas", OK, f"{cuales} comparten clave: quedan en la forma de antes"))
    if not salida and getattr(cfg, "vistas", ()):
        salida.append(_r("vistas", OK, f"{_comun.plural(len(cfg.vistas), 'vista')} en [vistas], ninguna de antes"))
    return salida


def _retirados(ctx) -> list[dict]:
    """Lo que la configuración todavía dice de las pestañas que se sacaron del dashboard (`PESTANAS_RETIRADAS`: la del
    plan, 18-nov-2026; la pantalla estrategia, 19-nov-2026): un bloque para ir en una (`en`, `dentro`, `aparece =
    "plan"`), que se deja fuera, y `[dashboard] orden` u `ocultas` o las `filas` de un modo que la nombran, que no
    cuentan. Nada se rompe: se avisa para que se borre. El plan como dato (`[resultados.plan]`) sigue, lo usan táctica y
    el calendario. Y lo que nombra un modo que no hay (`_modos_que_no_hay`)."""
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
    from telar import objetos
    from telar.cli import ORDENES

    de_fabrica = {t.nombre for t in objetos.DE_FABRICA}
    salida = []
    for m in leidos:
        if m.nombre in ORDENES:
            salida.append(_r("módulos", AVISO, f"«{m.nombre}» se llama como una orden de telar: `telar {m.nombre}` es la"
                             " de telar, y sus órdenes no se alcanzan",
                             "dale otro nombre en [modulos] (o al instalarlo con telar modulos)"))
        for tipo in sorted(set(getattr(m, "objetos", {}) or {}) & de_fabrica):
            salida.append(_r("módulos", AVISO, f"«{m.nombre}» trae [objetos.{tipo}], pero «{tipo}» ya es un tipo de telar:"
                             f" `telar objeto {tipo}:…` usa el de telar",
                             f"cámbiale el nombre al tipo en el modulo.toml de «{m.nombre}»"))
    return salida


def _agentes(ctx) -> list[dict]:
    """Los agentes residentes y su agente.toml (telar.agentes): lo que no se pudo leer, y un nombre declarado
    que dejó su conversación anotada con el nombre de antes. Sin `[agentes] carpeta`, nada."""
    from telar import agentes as mod_agentes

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


def _disparadores(ctx) -> list[dict]:
    """Los `[disparadores]` (telar.disparadores, docs/propuestas/disparadores.md): por cada `[atajos.x]` declarado a
    mano, el disparador que da lo mismo, en TOML para copiar; los de reloj que no están en el crontab (lo declarado
    que no corre); los de cambio sin bus, que nadie oye; los que se llaman como un periódico, que no corren. En otra máquina que la de los periódicos, que allá corren.
    Sin disparadores ni atajos, nada."""
    from telar import disparadores as mod_disparadores
    from telar.config import _valor_toml, clave_toml

    cfg = ctx.config
    todos = tuple(getattr(cfg, "disparadores", ()))
    de_tecla = {d.tecla for d in todos if d.tipo == "tecla" and d.activo}
    salida = []
    ocupados = {d.nombre for d in todos}
    for atajo in getattr(cfg, "atajos", ()):
        if atajo.tecla in de_tecla:
            continue
        nombre = mod_disparadores.nombre_para(atajo, ocupados)
        ocupados.add(nombre)
        cuerpo = mod_disparadores.como_disparador(atajo)
        toml = "\n".join([f"[disparadores.{clave_toml(nombre)}]", *(f"{k} = {_valor_toml(v)}" for k, v in cuerpo.items())])
        salida.append(_r("disparadores", AVISO, f"[atajos.{clave_toml(atajo.tecla)}] es de la forma de antes: telar lo sigue leyendo",
                         "cámbialo por:\n" + toml))
    solos = [d for d in todos if d.tipo != "tecla" and d.activo]
    if solos and not mod_disparadores.corren_aqui(cfg):
        salida.append(_r("disparadores", OK, f"los de reloj y de cambio corren en {cfg.periodicos_en} ([periodicos] en),"
                         " con la configuración de allá: los de aquí no corren"))
        return salida
    from telar import bus as mod_bus
    from telar import periodicos

    # el que se llama como un periódico no corre (telar.periodicos.choques): es lo declarado que no hace nada
    chocan = periodicos.choques_aqui(cfg)
    for nombre, donde in chocan:
        salida.append(_r("disparadores", FALLA, f"[disparadores.{nombre}] se llama como un proceso de {donde}: no corre"
                         " (los demás sí)", "cámbiale el nombre a uno de los dos"))
    solos = [d for d in solos if d.nombre not in dict(chocan)]
    de_cambio = [d for d in solos if d.tipo == "cambio"]
    if de_cambio and not mod_bus.hay_bus(cfg):
        salida.append(_r("disparadores", AVISO, f"{', '.join(d.nombre for d in de_cambio)}: esperan un cambio, y sin bus no"
                         " hay nodo que lo oiga", "[bus] url en la configuración, y telar serve --nodo (o telar nodo)"))
    faltan = _fuera_del_crontab([d for d in solos if d.tipo == "reloj"])
    if faltan:
        salida.append(_r("disparadores", AVISO, f"{', '.join(faltan)}: declarados con cuando, pero no están en el crontab",
                         "telar periodicos aplicar"))
    if todos and not salida:
        cuantos = {t: sum(1 for d in todos if d.tipo == t) for t in ("reloj", "tecla", "cambio")}
        salida.append(_r("disparadores", OK, ", ".join(f"{n} de {t}" for t, n in cuantos.items() if n)))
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
    ajenos = [h for h, r in vinculos.items() if r not in unidades and h not in rotos]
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
        return [*_atajos(ctx), _r("proveedores", OK, "ninguno activo")]
    # la tecla de una pestaña de proveedor no puede ser una del dashboard ni la de un atajo
    from telar.config import TECLAS_RESERVADAS

    de_atajos = {a.tecla for a in ctx.config.atajos}
    for p in activos:
        tecla = str(p.opciones.get("tecla") or "")
        if tecla and (len(tecla) != 1 or tecla in TECLAS_RESERVADAS or tecla in de_atajos):
            return [_r("proveedores", FALLA, f"{p.nombre}: la tecla «{tecla}» ya la usa el dashboard o un atajo",
                       "elige otra en [proveedores.%s] tecla" % p.nombre)]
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
    return [*_atajos(ctx), *avisos, *lineas]


def _tareas_del_tipo(ctx) -> list[dict]:
    """Que un proveedor con `tipo = "tipo"` lea la carpeta de `[tipos.tarea]`: sus filas de `telar pendientes`
    llevan `tarea:<id>`, y `telar objeto` abre esa dirección en la carpeta del tipo. Si son otras, la dirección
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


def _atajos(ctx) -> list[dict]:
    """Un atajo con una tecla del dashboard (o de una pestaña de bloque o proveedor) no se rompe: la pestaña
    le gana y el atajo queda con un clic. Pero probablemente no es lo que se quería: se avisa."""
    from telar.config import TECLAS_RESERVADAS

    ocupadas = set(TECLAS_RESERVADAS) | {str(p.opciones.get("tecla") or "") for p in ctx.config.proveedores.values()}
    ocupadas |= {b.tecla for b in getattr(ctx.config, "bloques", ()) if getattr(b, "tecla", "")}
    choques = sorted(a.tecla for a in ctx.config.atajos if a.tecla in ocupadas)
    if not choques:
        return []
    return [_r("atajos", AVISO, f"la tecla de {', '.join(f'«{t}»' for t in choques)} es de una pestaña: el atajo va con un clic",
               "cámbiale la tecla en [atajos], si lo quieres con tecla")]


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
