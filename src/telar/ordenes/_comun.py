"""Lo que todas las órdenes necesitan: leer el telar, escribirlo y decirlo.

Aquí no hay ninguna orden. Hay cuatro cosas:

  * **argumentos** — un `argparse` que no mata el proceso, porque quien decide el
    código de salida es la orden, no la biblioteca;
  * **el telar** — juntar en un solo lugar lo que dice el multiplexor, lo que
    guarda el estado y lo que dicen los documentos, y que se pueda leer aunque no
    haya multiplexor vivo;
  * **el JSON** — cada `--json` es un contrato con quien lo consuma (una barra, un
    editor, otro agente), y los contratos se escriben en un solo sitio:
    `docs/contratos.md`;
  * **decirlo en la terminal** — con color solo si hay a quién mostrárselo.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field, replace
from datetime import datetime
from pathlib import Path

from telar import estado as mod_estado
from telar import lectura
from telar import salida as mod_salida
from telar.modelo import Atencion, Ficha, Hilo, Item, Pendiente, Prioridad
from telar.mux import ErrorDeMux, Multiplexor
from telar.mux.base import Ciego
from telar.mux import obtener as obtener_mux
from telar.perfil import Arquetipo

__all__ = [
    "Analizador",
    "ErrorDeUso",
    "Telar",
    "queja",
    "parsear",
    "tejer",
    "hilo_actual",
    "resolver",
    "hilo_o_nombre",
    "enrutar",
    "escribir_json",
    "json_hilo",
    "json_ficha",
    "json_item",
    "json_pendiente",
    "duracion",
    "ruta_relativa",
    "ruta_legible",
    "carpeta_de",
    "abreviar",
]

#: La variable con que un hilo se identifica a sí mismo ante telar.
VARIABLE_HILO = "TELAR_HILO"


# ── argumentos ──────────────────────────────────────────────────────────────────

class ErrorDeUso(Exception):
    """Los argumentos de una orden no cuadran. La orden decide qué hacer."""


class _Salir(Exception):
    def __init__(self, codigo: int) -> None:
        self.codigo = codigo


class Analizador(argparse.ArgumentParser):
    """`argparse` que no llama a `sys.exit`: una orden devuelve su código, no lo impone."""

    def error(self, message: str):  # noqa: D102 - el de argparse
        raise ErrorDeUso(message)

    def exit(self, status: int = 0, message: str | None = None):  # noqa: D102
        if message:
            (sys.stdout if status == 0 else sys.stderr).write(message)
        raise _Salir(status)


def analizador(orden: str, descripcion: str) -> Analizador:
    return Analizador(
        prog=f"telar {orden}",
        description=descripcion,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )


def parsear(p: Analizador, argv: list[str], *, mezclado: bool = False) -> tuple[argparse.Namespace | None, int]:
    """`(opciones, 0)` si se entendió; `(None, código)` si hay que salir ya. `mezclado`: las opciones pueden ir en medio de
    lo demás (`telar mensaje Faro --modo aviso "ya está"`)."""
    try:
        return (p.parse_intermixed_args if mezclado else p.parse_args)(argv), 0
    except ErrorDeUso as e:
        print(f"telar {p.prog.removeprefix('telar ')}: {e}", file=sys.stderr)
        print(f"Prueba: {p.prog} --help", file=sys.stderr)
        return None, 2
    except _Salir as e:
        return None, e.codigo


def queja(mensaje: str, codigo: int = 2) -> int:
    print(f"telar: {mensaje}", file=sys.stderr)
    return codigo


# ── color, solo si hay quién lo vea ─────────────────────────────────────────────

def _color() -> bool:
    return sys.stdout.isatty() and not os.environ.get("NO_COLOR")


def tenue(texto: str) -> str:
    return f"\x1b[2m{texto}\x1b[0m" if _color() else texto


def fuerte(texto: str) -> str:
    return f"\x1b[1m{texto}\x1b[0m" if _color() else texto


def verde(texto: str) -> str:
    return f"\x1b[32m{texto}\x1b[0m" if _color() else texto


def rojo(texto: str) -> str:
    return f"\x1b[31m{texto}\x1b[0m" if _color() else texto


def amarillo(texto: str) -> str:
    return f"\x1b[33m{texto}\x1b[0m" if _color() else texto


#: con esta variable puesta, un alias no avisa: la pone el nodo al correr una orden que le pidió otra máquina por el bus
#: (telar.alla), donde el nombre de antes es el del pedido y no el que escribió alguien
SIN_AVISO_DE_ALIAS = "TELAR_SIN_AVISO_DE_ALIAS"


#: lo mismo, dentro de este proceso: lo que la API corre sin abrir otro (telar.servicios.en_proceso)
_callado: ContextVar[bool] = ContextVar("alias_callado", default=False)


@contextmanager
def alias_callado():
    """Lo que se corra adentro no avisa de sus alias: el nombre lo puso telar, no quien lo pidió."""
    antes = _callado.set(True)
    try:
        yield
    finally:
        _callado.reset(antes)


def alias(viejo: str, nuevo: str) -> None:
    """La línea con que avisa lo que quedó como alias (docs/desarrollar.md, «Lo nuevo dice qué reemplaza»)."""
    if not os.environ.get(SIN_AVISO_DE_ALIAS) and not _callado.get():
        print(amarillo(f"«{viejo}» es ahora «{nuevo}»: sigue andando, por un tiempo"), file=sys.stderr)


def alias_direccion(direccion: str) -> None:
    """El mismo aviso por una dirección que se escribe como antes (`pendiente:c-1a2b3c`); nada si es de hoy."""
    from telar.direcciones import vigente

    if (hoy := vigente(direccion)) != direccion:
        alias(direccion, hoy)


#: Cómo se dibuja cada atención en una línea de terminal.
SIMBOLO = {
    Atencion.NINGUNA: " ",
    Atencion.TRABAJANDO: "●",
    Atencion.ESPERA: "○",
    Atencion.TERMINO: "✓",
}


def duracion(segundos: float) -> str:
    """`5400.0` → `1h30`. Vacío si no hay nada que decir."""
    minutos = int(segundos // 60)
    if minutos <= 0:
        return ""
    return f"{minutos // 60}h{minutos % 60:02d}" if minutos >= 60 else f"{minutos}m"


def recortar(texto: str, ancho: int, *, minimo: int = 12) -> str:
    """Corta a `ancho` y lo DICE con «…». Nunca deja el ancho en negativo.

    Cortar en silencio es mentir por omisión: quien ve «/private/tmp/…/sc» sabe que
    falta algo, quien ve «/private/tmp/claude-501/-Users» cree que eso es la ruta. Y un
    terminal angosto no debería vaciar la columna: por eso el mínimo.
    """
    tope = max(int(ancho), minimo)
    if len(texto) <= tope:
        return texto
    return texto[: max(tope - 1, 1)] + "…"


def plural(n: int, singular: str, plural_: str = "") -> str:
    """«1 hilo», «2 hilos». La prosa cuidada también cuenta cuando la escribe una máquina."""
    return f"{n} {singular if n == 1 else (plural_ or singular + 's')}"


def ruta_relativa(ruta: Path | None, raiz: Path) -> str:
    """La carpeta del hilo vista desde la raíz. Siempre relativa: es lo que promete el contrato.

    Un tab abierto fuera de la raíz —el caso más común, una shell en cualquier parte— no
    tiene una relativa «hacia abajo»; antes se devolvía la absoluta, y quien la pegaba
    detrás de la raíz terminaba con una ruta inventada. Ahora sale con `../`, que es
    relativa de verdad, y si ni eso se puede (otro volumen), queda vacía: no saber dónde
    está es mejor que decir que está en otro lado.
    """
    if ruta is None or str(ruta) in ("", "."):
        return ""  # una carpeta vacía no es el cwd de este proceso (el del servicio es «/»): no se sabe
    ruta = Path(ruta)
    if not ruta.is_absolute():
        ruta = Path(raiz) / ruta  # una relativa lo es a la raíz, nunca al cwd
    try:
        aqui, base = ruta.resolve(), Path(raiz).resolve()
    except OSError:
        return ""
    try:
        return aqui.relative_to(base).as_posix()
    except ValueError:
        pass
    try:
        import os.path

        relativa = os.path.relpath(aqui, base)
    except (ValueError, OSError):
        return ""
    return Path(relativa).as_posix()


#: el hogar de una ruta de otra máquina, que no se puede preguntar: `/home/ana` (Linux) o `/Users/ana` (macOS)
_HOGAR = re.compile(r"^/(?:home|Users)/[^/]+(?=/|$)")


def abreviar(ruta: str, casa: str | Path | None = None) -> str:
    """Una ruta absoluta con «~» en vez del hogar: `casa` (el de aquí) o, si no se da, el que tenga forma de hogar
    (una ruta de otra máquina). La que no está en un hogar va tal cual."""
    ruta = str(ruta)
    if casa is not None:
        c = str(casa).rstrip("/")
        if c and (ruta == c or ruta.startswith(c + "/")):
            return "~" + ruta[len(c):]
        return ruta
    m = _HOGAR.match(ruta)
    return "~" + ruta[m.end():] if m else ruta


def ruta_legible(ruta: Path | str | None, raiz: Path | str, casa: Path | str | None = None) -> str:
    """La carpeta de un hilo para mostrarla (la barra del hilo, en la página): bajo la raíz, su ruta relativa
    (`proyectos/faro`); la raíz misma, la raíz con «~» (`~/vida`); fuera de ella, con «~» (`~/worktrees/x`). Nunca
    «.» ni «..». Vacío si no se sabe. Sin `casa`, la ruta es de otra máquina (telar.remoto): el hogar se reconoce por su
    forma. No toca el disco: compara las rutas como texto."""
    if ruta is None or str(ruta) in ("", "."):
        return ""
    ruta, raiz = Path(ruta), Path(raiz)
    if not ruta.is_absolute():
        ruta = raiz / ruta
    try:
        rel = ruta.relative_to(raiz).as_posix()
    except ValueError:
        return abreviar(ruta.as_posix(), casa)
    return rel if rel not in ("", ".") else abreviar(raiz.as_posix(), casa)


def _raiz_alla(raiz: str, ruta: str) -> str:
    """La raíz de otra máquina como la escribe su `[remotos]` (`~/vida`), absoluta con el hogar de `ruta` (una ruta de
    allá) si lo tiene; tal cual si no."""
    m = _HOGAR.match(ruta)
    if raiz == "~" or raiz.startswith("~/"):
        return m.group(0) + raiz[1:] if m else raiz
    return raiz


def carpeta_de(tel: "Telar", hilo: Hilo) -> tuple[str, str]:
    """(`relativa`, `lugar`) de un hilo: su carpeta relativa a la raíz de la máquina donde vive su agente (el contrato
    de `relativa`: «.» la raíz, `../` fuera de ella, "" si no se sabe), y cómo se muestra (`ruta_legible`).

    Uno de otra máquina (su ventana aquí corre mosh) no está en el cwd de esa ventana: está en su vínculo, que su dueño
    publica relativo a la raíz de allá o absoluto allá; sin vínculo, su agente arranca en la raíz de allá
    (telar.remoto.carpeta_remota)."""
    if not hilo.remoto:
        if hilo.ruta is None:
            return "", ""
        return tel.relativa(hilo.ruta), ruta_legible(hilo.ruta, tel.raiz, Path.home())
    if hilo.remoto == "?":
        return "", ""  # una ventana a otra máquina que telar no armó: no se sabe dónde
    # su raíz allá, si la configuración la dice ("" si no: lo relativo a ella igual se sabe)
    raiz = tel.raices.get(hilo.remoto, "")
    v = hilo.vinculo
    if v is not None:
        try:
            rel = v.relative_to(tel.raiz).as_posix()  # relativo allá: vestir lo puso bajo la raíz de aquí
        except ValueError:
            alla = _raiz_alla(raiz, v.as_posix()) if raiz else ""
            if not alla.startswith("/"):
                return "", abreviar(v.as_posix())
            import posixpath

            rel = posixpath.relpath(v.as_posix(), alla)
            return rel, ruta_legible(v.as_posix(), alla)
        if rel not in ("", "."):
            return rel, rel
    return ".", abreviar(raiz) if raiz.startswith("/") else raiz


# ── el telar armado ─────────────────────────────────────────────────────────────

@dataclass(slots=True)
class Telar:
    """Todo lo que hay que saber para dibujar o actuar, leído una sola vez."""

    hilos: tuple[Hilo, ...] = ()
    #: nombres de hilos que el multiplexor reporta ahora mismo
    vivos: frozenset[str] = frozenset()
    sesion: str = ""
    viva: bool = False
    raiz: Path = field(default_factory=Path.cwd)
    #: multiplexor construido, o None si no se pudo (y entonces `aviso` dice por qué)
    mux: Multiplexor | None = None
    aviso: str = ""
    #: el multiplexor está y no se lo ve (`telar.mux.base.Ciego`, su porqué; "" si se lo ve o no está): `vivos` no dice
    #: qué ventanas hay, dice que no se sabe. Quien concluiría de eso que algo murió (olvidar, reabrir, publicarlo
    #: muerto) no hace nada (`exigir_vista`)
    ciego: str = ""
    estado: mod_estado.Estado | None = None
    #: ruta relativa → (arquetipo, documento) de las unidades que declara el perfil
    unidades: dict[str, tuple[Arquetipo, Path]] = field(default_factory=dict)
    #: hilo → (clave, icono) del agente residente del que es: la lista lo marca con su ícono
    de_agente: dict[str, tuple[str, str]] = field(default_factory=dict)
    #: hilo → {por, agente, icono, cuando}: quién lo abrió, si no fue la persona
    abierto_por: dict[str, dict] = field(default_factory=dict)
    #: los hilos soltados a mano (`telar hilo padre ninguno`): no cuelgan ni del que los abrió
    sueltos: frozenset[str] = frozenset()
    #: hilo → lo anotado al dormirlo (telar.dormir): los de aquí, y los de otra máquina cuya ventana está aquí y que
    #: duermen allá (lo publica su dueño)
    dormidos: dict[str, dict] = field(default_factory=dict)
    #: hilo → lo anotado de los efímeros de aquí (telar.efimeros): se cierran solos cuando terminaron su trabajo
    efimeros: dict[str, dict] = field(default_factory=dict)
    #: hilo → lo anotado de los que telar vinculó solo, o de la unidad que les propone (telar.vinculo_solo)
    solos: dict[str, dict] = field(default_factory=dict)
    #: los hilos archivados aquí que el bus dice de otra máquina, con cuál (`_de_otra`): se ven en el archivo de aquí
    #: como de allá, y retomarlos va allá (los cerrados de otra no se listan aquí: están en su foto)
    de_otra: dict[str, str] = field(default_factory=dict)
    #: hilo → {notas, nuevas}: cuántas notas tiene a la vista y cuántas de un hilo o un agente no vio la persona
    #: (telar.notas_hilo): las de aquí, y de uno de otra máquina lo que publica su dueño
    notas: dict[str, dict[str, int]] = field(default_factory=dict)
    #: hilo → lo que telar hace en su terminal por su cuenta (telar.rotacion.operacion): los de aquí, y de uno de otra
    #: máquina cuya ventana está aquí, lo que publica su dueño
    operaciones: dict[str, dict] = field(default_factory=dict)
    #: máquina de `[remotos]` → su raíz allá, como la escribe la configuración (`~/vida`): la carpeta de uno de sus hilos
    #: es relativa a esa, no a la de aquí (`carpeta_de`)
    raices: dict[str, str] = field(default_factory=dict)
    #: ruta → su relativa a la raíz (`relativa`): resolverla cuesta varios lstat, y enrutar los pendientes del día la
    #: pedía decenas de miles de veces por cada hilo (26-nov-2026: 16 de los 21 s de `GET /hoy`). Vive lo que vive este
    #: telar, que se arma de nuevo en cada pedido: un enlace que cambia se ve en el siguiente
    _relativas: dict = field(default_factory=dict, repr=False, compare=False)
    #: relativa → la expresión que la encuentra escrita en un texto (`enrutar`), armada una vez por pedido
    _patrones: dict = field(default_factory=dict, repr=False, compare=False)

    def relativa(self, ruta: Path | None) -> str:
        """`ruta_relativa(ruta, self.raiz)`, calculada una vez por ruta."""
        if ruta is None:
            return ""
        clave = str(ruta)
        if clave not in self._relativas:
            self._relativas[clave] = ruta_relativa(ruta, self.raiz)
        return self._relativas[clave]

    def patron(self, relativa: str) -> re.Pattern:
        """La carpeta `relativa` escrita en un texto, entera (`proyectos/faro`, no `proyectos/faro-norte`)."""
        if relativa not in self._patrones:
            self._patrones[relativa] = re.compile(rf"(?<![\w/.-]){re.escape(relativa)}(?=[/\s)\],]|$)")
        return self._patrones[relativa]

    def por_nombre(self, nombre: str) -> Hilo | None:
        return next((h for h in self.hilos if h.nombre == nombre), None)

    def vivo(self, hilo: Hilo) -> bool:
        return hilo.nombre in self.vivos


def exigir_vista(tel: Telar) -> None:
    """Levanta `Ciego` si el multiplexor está y no se lo ve: para lo que concluiría de «no tiene ventana» que un hilo
    murió (reabrirlo, olvidar lo suyo, publicarlo muerto). Sin verlo, no se sabe."""
    ciego = getattr(tel, "ciego", "")
    if ciego:
        raise Ciego(ciego)


def _mux(ctx) -> tuple[Multiplexor | None, str]:
    """El multiplexor, o el motivo por el que no lo hay. Nunca revienta."""
    try:
        mux = obtener_mux(ctx.config)
    except ErrorDeMux as e:
        return None, str(e)
    disponible = getattr(mux, "disponible", None)
    try:
        if disponible is not None and not disponible():
            return None, f"no encontré el programa {ctx.config.multiplexor} en el PATH"
    except ErrorDeMux as e:
        return None, str(e)
    return mux, ""



def vistos_de_otras(config, vistos: dict) -> dict:
    """Lo que se vio en otra máquina de un hilo que vive en esta: su foto lo trae, con esta como su «remoto», y su
    «visto» (la persona lo abrió allá, en la página o en su terminal). Se junta con lo de aquí: gana lo más nuevo. Así
    un hilo que se miró desde el laptop deja de estar «sin ver» también en la página del servidor y en el teléfono.
    Sin bus o sin fotos, lo de aquí tal cual."""
    try:
        from telar import bus as mod_bus
        from telar import espejo as mod_espejo

        aqui = mod_bus.maquina(config)
        fotos = mod_espejo.leer_todos(config)
    except Exception:  # noqa: BLE001 - sin poder leer las fotos, lo visto de aquí
        return vistos
    salida = dict(vistos)
    for f in fotos:
        for h in f.get("hilos") or []:
            if not isinstance(h, dict) or h.get("remoto") != aqui or not isinstance(h.get("nombre"), str):
                continue
            try:
                visto = datetime.fromisoformat(str(h.get("visto") or ""))
            except ValueError:
                continue
            salida[h["nombre"]] = mod_estado.mas_nuevo(salida.get(h["nombre"]), visto)
    return salida

def _de_otra(config, est, sesiones: dict | None = None) -> dict[str, str]:
    """Los hilos que el bus dice que son de otra máquina (su dueño, telar.dueno), de lo que dejó el nodo en
    `ajenos.json`, con cuál: los que aquí no tienen conversación, o tienen la misma que dice el registro. Uno que aquí
    tiene otra conversación es otro hilo con el mismo nombre, y es de aquí. Vacío sin bus o sin nodo."""
    try:
        from telar import bus as mod_bus

        if not mod_bus.hay_bus(config):
            return {}
        yo = mod_bus.maquina(config)
        sesiones = est.sesiones() if sesiones is None else sesiones
        salida = {}
        for h, d in est.ajenos().items():
            maquina = d.get("dueno") or d.get("maquina")
            if maquina in ("", yo) or not isinstance(maquina, str):
                continue
            aqui = list(sesiones.get(h) or ())
            if aqui and (d.get("conversacion") or "") not in aqui:
                continue
            salida[h] = maquina
        return salida
    except Exception:  # noqa: BLE001 - sin poder leerlo, la lista de siempre
        return {}


def _aviso_ciego(config, ciego: str, viva: bool) -> None:
    """El aviso de la franja de que no se ve a tmux (telar.ceguera): lo anota quien lo note primero (la página, una orden,
    el nodo), y lo quita quien lo vea de nuevo. Un extra: si no se puede escribir, la lista sigue."""
    try:
        from telar import ceguera

        if ciego:
            from telar import bus as mod_bus

            ceguera.anotar(config, ciego, mod_bus.maquina(config) if mod_bus.hay_bus(config) else "")
        elif viva:
            ceguera.vuelve(config)
    except Exception:  # noqa: BLE001 - sin poder escribirlo, el nodo lo intenta en su vuelta
        pass


def tejer(ctx, *, con_ficha: bool = True, todos: bool = True) -> Telar:
    """Arma el telar: multiplexor + estado + documentos.

    `todos` agrega los hilos que el estado conoce pero el multiplexor no muestra
    (archivados, o de una sesión que todavía no se levanta): con un multiplexor
    caído la lista sigue sirviendo, y se ve cuál está vivo y cuál no. `con_ficha`
    lee el documento de cada hilo vinculado, que es lo único caro de todo esto.
    """
    config = ctx.config
    est = mod_estado.abrir(config)
    mux, aviso = _mux(ctx)

    crudos: list[Hilo] = []
    viva = False
    ciego = ""
    if mux is not None:
        try:
            viva = mux.viva()
            crudos = list(mux.hilos()) if viva else []
        except Ciego as e:
            aviso = ciego = str(e)
        except ErrorDeMux as e:
            aviso = str(e)
        _aviso_ciego(config, ciego, viva)

    # antes de leer nada: si un tab cambió de nombre en el multiplexor, el estado lo sigue
    if crudos:
        try:
            huella = mux.huella() if mux is not None else ""
        except ErrorDeMux:
            huella = ""
        for viejo, nuevo in est.reconciliar(crudos, huella):
            aviso = aviso or f"«{viejo}» ahora se llama «{nuevo}»: moví su vínculo y su estado"

    vivos = frozenset(h.nombre for h in crudos)
    de_otra: dict[str, str] = {}
    # una sola lectura y bajo candado: si no, se dibuja media lista de antes y media de
    # después mientras otra sesión escribe. Para eso existe `Estado.foto`.
    foto = est.foto(tope=config.intervalos.foco_maximo)
    foto["vistos"] = vistos_de_otras(config, foto["vistos"])
    vinculos = foto["vinculos"]
    archivados = foto["archivados"]

    if todos:
        # un hilo que telar conoce es el que tiene carpeta, el archivado y también el que
        # tiene una conversación anotada: si no, una conversación traída de otra parte
        # queda guardada y sin forma de verla ni de retomarla desde la lista
        conocidos = (set(vinculos) | set(archivados) | set(foto["sesiones"])) - vivos
        # uno que se fue a otra máquina (telar.dueno: el bus dice que es de allá, con su conversación) no es un hilo
        # cerrado de aquí: se lo ve como de allá (en su foto), y retomarlo aquí lo bifurcaría. Uno archivado sigue en el
        # archivo de aquí (la foto de allá no trae archivados), marcado como de allá: retomarlo va allá
        de_otra = {h: m for h, m in _de_otra(config, est, foto["sesiones"]).items() if h in conocidos}
        conocidos = sorted(conocidos - (set(de_otra) - set(archivados)))
        de_otra = {h: m for h, m in de_otra.items() if h in archivados}
        # sin multiplexor, el id es el nombre: es la única llave que hay
        crudos += [Hilo(id=nombre, nombre=nombre) for nombre in conocidos]

    # los agentes: los hilos de uno con `publico = true` en su agente.toml son públicos aunque nadie los haya
    # publicado, y cada hilo de un agente lleva su clave y su ícono
    from telar import agentes as mod_agentes

    try:
        agentes = mod_agentes.descubrir(config, foto.get("vinculos"))
    except Exception:  # noqa: BLE001 - sin poder leer los agentes, la lista de siempre
        agentes = []
    foto["publicos"] = set(foto.get("publicos") or ()) | {h for a in agentes if a.publico for h in a.hilos}
    de_agente = {h: (a.clave, a.icono) for a in agentes for h in a.hilos}
    iconos = {a.clave: a.icono for a in agentes}
    try:
        abierto_por = {h: {**r, "icono": iconos.get(r.get("agente") or "", "")}
                       for h, r in (est.abiertos_por() if est is not None else {}).items()}
    except Exception:  # noqa: BLE001 - sin poder leerlo, nadie abrió nada
        abierto_por = {}
    # los que abrió un periódico que es de un agente (`de`, telar.periodicos) o una tarea sin proyecto (telar.hijos): suyos,
    # con su ícono y su mundo, sin colgar de él. No entran en `Agente.hilos`: no son su sesión (que se rota, recibe encargos y, con `siempre`, no se cierra)
    for h, r in abierto_por.items():
        clave = r.get("agente") or ""
        if clave in iconos and not mod_estado.es_un_hilo(str(r.get("por") or "")):
            de_agente.setdefault(h, (clave, iconos[clave]))
    try:
        sueltos = frozenset(est.sueltos()) if est is not None else frozenset()
    except Exception:  # noqa: BLE001 - sin poder leerlo, ninguno se soltó
        sueltos = frozenset()
    try:
        dormidos = dict(est.dormidos())
        # los de otra máquina cuya ventana está aquí: si duermen allá lo publica su dueño, con desde cuándo y por qué
        # (`sueno`): con eso la página muestra el mismo modal que en su máquina, y despertarlo va a ella
        from telar import dormir as mod_dormir

        for nombre, ajeno in est.ajenos().items():
            if ajeno.get("dormido") is True and nombre in foto["remotos"]:
                dormidos.setdefault(nombre, mod_dormir.registro_ajeno(ajeno))
    except Exception:  # noqa: BLE001 - sin poder leerlo, nadie duerme
        dormidos = {}
    try:
        notas = est.cuentas_notas()
    except Exception:  # noqa: BLE001 - sin poder leerlas, la fila no las dice
        notas = {}
    from telar import efimeros as mod_efimeros

    efimeros = mod_efimeros.todos(est) if est is not None else {}
    from telar import vinculo_solo

    solos = vinculo_solo.todos(est) if est is not None else {}
    try:
        from telar import rotacion as mod_rotacion

        operaciones = mod_rotacion.operaciones(config)
        # los de otra máquina cuya ventana está aquí: lo publica su dueño (el nodo de allá, `operando`)
        if est is not None:
            for nombre, ajeno in est.ajenos().items():
                if isinstance(ajeno.get("operando"), dict) and nombre in foto["remotos"]:
                    operaciones.setdefault(nombre, ajeno["operando"])
    except Exception:  # noqa: BLE001 - sin poder leerlo, telar no opera ninguna
        operaciones = {}
    hilos = mod_estado.vestir(crudos, raiz=config.raiz, **foto)

    unidades: dict[str, tuple[Arquetipo, Path]] = {}
    if con_ficha:
        unidades = lectura.indice(ctx.perfil, config.raiz)
        hilos = tuple(_con_ficha(h, ctx, unidades) for h in hilos)

    return Telar(
        hilos=hilos,
        vivos=vivos,
        sesion=config.sesion,
        # con un aviso de por medio no se declara viva: el contrato dice que entonces
        # los hilos son los que telar recuerda, y eso es justo lo que se está dibujando
        viva=viva and not aviso,
        raiz=config.raiz,
        mux=mux,
        aviso=aviso,
        ciego=ciego,
        estado=est,
        unidades=unidades,
        de_agente=de_agente,
        abierto_por=abierto_por,
        sueltos=sueltos,
        dormidos=dormidos,
        efimeros=efimeros,
        solos=solos,
        de_otra=de_otra,
        notas=notas,
        operaciones=operaciones,
        raices={r.nombre: r.raiz for r in getattr(config, "remotos", ()) or ()},
    )


def _lineas_foco(est: mod_estado.Estado) -> list[str]:
    ruta = est.ruta(mod_estado.FOCO)
    try:
        return ruta.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return []


def asegurar_proveedores(config) -> None:
    """Importa los proveedores declarados que todavía no se han registrado.

    Un proveedor se registra a sí mismo al importarse, y nadie importa un módulo
    que la configuración nombró: sin esto, `[proveedores.calendario]` queda
    declarado y ausente. El que no existe se calla aquí; quien lo pida se encuentra
    con el «no hay un proveedor llamado …» de siempre, que ya lo dice bien.
    """
    import importlib

    from telar import proveedores

    for cfg in config.proveedores.values():
        nombre = proveedores.clase(cfg)
        if nombre in proveedores.REGISTRO:
            continue
        try:
            importlib.import_module(f"telar.proveedores.{nombre}")
        except ModuleNotFoundError:
            continue
        except Exception:  # noqa: BLE001 - un proveedor ajeno no tiene por qué ser prolijo
            continue


def fuente_ficha(config=None):
    """El proveedor que arma las fichas, según `[ficha]`. None si no se pudo construir.

    Sin configuración, el de siempre: `documento`, con sus opciones por defecto.
    """
    try:
        from telar.proveedores import estado as prov_estado
    except ImportError:  # pragma: no cover - mientras el proveedor no exista
        return None
    cfg = getattr(config, "ficha", None)
    if cfg is None:
        return prov_estado.Documento()
    try:
        return prov_estado.obtener(cfg)
    except Exception:  # noqa: BLE001 - una configuración rota no apaga la ficha
        return prov_estado.Documento()


def leer_ficha(documento: Path, arquetipo: Arquetipo, fuente=None) -> Ficha:
    """La ficha de un documento, por el proveedor de estado que declare `[ficha]`.

    `telar.lectura` cumple lo que el perfil declaró; el proveedor decide además qué
    significa cada sección (el resumen, las esperas, los hitos). `fuente` es el
    proveedor ya construido —`fuente_ficha(config)`— para no rehacerlo por documento.
    Si no está o se cae, se lee lo declarado y el telar sigue: un proveedor nunca
    apaga nada.
    """
    if fuente is None:
        fuente = fuente_ficha()
    if fuente is None:
        return lectura.leer(documento, arquetipo)
    try:
        return fuente.leer(documento, arquetipo).a_ficha()
    except Exception:  # noqa: BLE001 - un proveedor ajeno no tiene por qué ser prolijo
        return lectura.leer(documento, arquetipo)


def ficha_suelta(ruta: Path) -> Ficha | None:
    """La ficha de una carpeta que el perfil no declara: su README y el título que traiga.

    Sin arquetipo no hay secciones que buscar, así que no hay estado ni pendientes; pero
    el documento existe y se puede leer, y eso es mejor que decir «sin ficha».
    """
    ruta = Path(ruta)
    documento = ruta if ruta.is_file() else next(
        (ruta / n for n in ("README.md", "readme.md", "README.markdown", "README") if (ruta / n).is_file()), None)
    if documento is None:
        return None
    try:
        texto = documento.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    titulo = lectura.sin_escapes(next((l[2:].strip() for l in texto.splitlines() if l.startswith("# ")), ""))
    return Ficha(documento=documento, titulo=titulo,
                 nota="fuera del perfil: solo su README, sin estado ni pendientes")


def _con_ficha(hilo: Hilo, ctx, unidades: dict[str, tuple[Arquetipo, Path]]) -> Hilo:
    if hilo.ruta is None:
        return hilo
    arquetipo, documento = lectura.ubicar(ctx.perfil, ctx.config.raiz, hilo.ruta, mapa=unidades)
    if (arquetipo is None or documento is None) and hilo.vinculo is not None:
        suelta = ficha_suelta(hilo.vinculo)
        if suelta is not None:
            return replace(hilo, ficha=suelta)
    if arquetipo is None or documento is None:
        relativa = ruta_relativa(hilo.ruta, ctx.config.raiz)
        return replace(
            hilo,
            ficha=Ficha(nota=f"«{relativa}» no es ninguna unidad que declare el perfil"),
        )
    fuente = fuente_ficha(ctx.config)
    ficha = leer_ficha(documento, arquetipo, fuente)
    if ficha is not None:
        ficha = replace(ficha, etiqueta=lectura.etiqueta(arquetipo.etiqueta, ficha, ctx.perfil.internos))
    return replace(hilo, arquetipo=arquetipo.nombre, ficha=ficha)


# ── encontrar un hilo ───────────────────────────────────────────────────────────

def sin_hilo(orden: str, tel=None) -> int:
    """La queja de «no sé en qué hilo estoy», con los nombres que hay a mano.

    Decir «usa --hilo» sin decir cuáles existen deja al recién llegado adivinando: los
    nombres los pone el multiplexor y el primero suele ser «Tab #1».
    """
    nombres = [h.nombre for h in getattr(tel, "hilos", ())][:8] if tel is not None else []
    pista = f"\n  los hay: {', '.join(nombres)}" if nombres else ""
    return queja(
        f"no sé en qué hilo estoy. Dime cuál: telar {orden} --hilo <hilo>"
        f"{pista}\n  (dentro de la sesión no hace falta: el hilo se sabe solo)"
    )


def hilo_actual(tel: Telar) -> Hilo | None:
    """El hilo desde donde se está corriendo esto.

    Primero `$TELAR_HILO`, que es el contrato: el multiplexor exporta el nombre del
    hilo al abrirlo y lo hereda todo lo que corra adentro. Recién después, el hilo
    con el foco — que es una suposición, y de las que muerden: el foco lo mueve la
    persona mientras un agente trabaja en otro lado, así que actuar sobre el hilo
    con foco renombra o archiva el hilo equivocado.
    """
    nombre = os.environ.get(VARIABLE_HILO, "").strip()
    if nombre:
        # si se renombró mientras el agente corría, la variable dice el nombre viejo
        if tel.estado is not None:
            nombre = tel.estado.nombre_actual(nombre)
        return tel.por_nombre(nombre) or Hilo(id=nombre, nombre=nombre)
    if tel.mux is None:
        return None
    try:
        activo = tel.mux.activo()
    except ErrorDeMux:
        return None
    return tel.por_nombre(activo.nombre) if activo else None


def seguro(tel: Telar) -> bool:
    """¿La identificación del hilo actual es del propio proceso, o es el foco?"""
    return bool(os.environ.get(VARIABLE_HILO, "").strip())


def hilo_o_nombre(tel: Telar, referencia: str) -> tuple[Hilo | None, str]:
    """El hilo que se llama exactamente así, o uno recién nombrado con ese nombre.

    Vale para las órdenes que ANOTAN algo: un hilo puede existir antes de que telar
    lo vea —el multiplexor no está levantado, o el hilo se va a abrir en un minuto— y
    negarse a anotarlo por desconocido es perder justo el primer dato. Devuelve
    además el aviso que corresponde decir, si el hilo no estaba.
    """
    exacto = next((h for h in tel.hilos if h.id == referencia or h.nombre == referencia), None)
    if exacto is not None:
        return exacto, ""
    # a propósito NO se busca por prefijo ni por subcadena: esto lo usan las órdenes que
    # escriben, y un nombre nuevo que resulta ser parte de otro le cambiaría la carpeta al
    # hilo equivocado («Vitrina» calzaba con «tienda-vitrina-nueva»). Para navegar
    # —`ir`, `ficha`— sí vale aproximar: ahí no se anota nada.
    return Hilo(id=referencia, nombre=referencia), f"«{referencia}» no estaba en la lista"


@dataclass(frozen=True, slots=True)
class Conocido:
    """Un nombre de hilo que esta máquina conoce (`nombres_conocidos`): dónde está, para decirlo («vivo, en esta
    máquina», «archivado, en servidor», «el agente secretaria»), y si está archivado."""

    donde: str
    archivado: bool = False


def nombres_conocidos(ctx, tel: Telar | None = None, *, preguntar_al_bus: bool = True) -> dict[str, Conocido]:
    """Los nombres de hilo que esta máquina conoce, con dónde está cada uno: los de aquí (vivos, archivados, los que
    el estado recuerda), los agentes, y los de las otras máquinas según el bus: lo que el nodo deja en `ajenos.json`,
    aunque esté viejo (un nombre no caduca). Si el nodo no lo está refrescando y `preguntar_al_bus`, se le pregunta al
    bus (`telar.bus.estados`), sin que una falla estorbe. Para decir con quién choca un nombre (telar.casilla.choque)
    y a qué hilo exacto va un mensaje."""
    from telar import agentes as mod_agentes
    from telar import bus as mod_bus

    tel = tel if tel is not None else tejer(ctx, con_ficha=False)
    salida: dict[str, Conocido] = {}
    for h in tel.hilos:
        if h.remoto:
            salida.setdefault(h.nombre, Conocido(f"en {h.remoto}" if h.remoto != "?" else "en otra máquina",
                                                 bool(h.archivado)))
        elif h.archivado:
            salida.setdefault(h.nombre, Conocido("archivado, en esta máquina", True))
        else:
            salida.setdefault(h.nombre, Conocido("vivo, en esta máquina" if tel.vivo(h) else "en esta máquina"))
    try:
        for a in mod_agentes.descubrir(ctx.config):
            salida.setdefault(a.nombre, Conocido(f"el agente {a.clave}"))
    except Exception:  # noqa: BLE001 - sin poder leer los agentes, los demás nombres igual sirven
        pass
    est = tel.estado if tel.estado is not None else mod_estado.abrir(ctx.config)
    ajenos = est.ajenos()
    if not ajenos:
        ajenos = est.ajenos(viejos=True)
        if preguntar_al_bus and mod_bus.hay_bus(ctx.config):
            try:
                ajenos = {**ajenos, **mod_bus.estados(ctx.config)}
            except Exception:  # noqa: BLE001 - sin bus, lo último que se supo
                pass
    for nombre, d in ajenos.items():
        if isinstance(nombre, str) and nombre and isinstance(d, dict):
            donde = f"en {d.get('maquina') or 'otra máquina'}"
            archivado = d.get("archivado") is True
            salida.setdefault(nombre, Conocido(f"archivado, {donde}" if archivado else donde, archivado))
    return salida


def resolver(tel: Telar, referencia: str) -> tuple[Hilo | None, str]:
    """El hilo que nombra `referencia`: su id, su nombre exacto, o un prefijo único."""
    if not referencia:
        return None, "no dijiste qué hilo"
    exactos = [h for h in tel.hilos if h.id == referencia or h.nombre == referencia]
    if exactos:
        return exactos[0], ""
    ref = referencia.casefold()
    parecidos = [h for h in tel.hilos if h.nombre.casefold().startswith(ref)]
    if not parecidos:
        parecidos = [h for h in tel.hilos if ref in h.nombre.casefold()]
    if len(parecidos) == 1:
        return parecidos[0], ""
    if not parecidos:
        return None, f"no hay ningún hilo que se llame «{referencia}»"
    nombres = ", ".join(h.nombre for h in parecidos[:6])
    return None, f"«{referencia}» calza con varios hilos: {nombres}"


# ── el JSON, que es el contrato ─────────────────────────────────────────────────

def escribir_json(datos) -> int:
    """Una línea de JSON en la salida, y nada más. Documentado en docs/contratos.md.

    Se escribe en UTF-8 mientras la salida lo admita, porque se lee mejor. Si no lo
    admite, se escapa (`\\uXXXX`) en vez de transliterar: al consumidor le llega el
    mismo texto, y un contrato no se degrada para que se vea bonito en la terminal.
    """
    cuerpo = json.dumps(datos, ensure_ascii=False, default=str)
    if not mod_salida.alcanza(cuerpo):
        cuerpo = json.dumps(datos, ensure_ascii=True, default=str)
    print(cuerpo)
    return 0


def _iso(momento: datetime | None) -> str | None:
    return momento.isoformat(timespec="seconds") if momento else None


def json_ficha(ficha: Ficha | None, raiz: Path) -> dict | None:
    if ficha is None:
        return None
    return {
        "documento": str(ficha.documento) if ficha.documento else "",
        "relativo": ruta_relativa(ficha.documento, raiz),
        "titulo": ficha.titulo,
        "etiqueta": ficha.etiqueta,
        "estado": ficha.estado,
        "pendientes": [json_pendiente(p) for p in ficha.pendientes],
        "secciones": {k: _valor_json(v) for k, v in ficha.secciones.items()},
        "leida": _iso(ficha.leida),
        "nota": ficha.nota,
        "vacia": ficha.vacia,
    }


def _valor_json(valor):
    if isinstance(valor, tuple):
        return [_valor_json(v) for v in valor]
    if isinstance(valor, Pendiente):
        return json_pendiente(valor)
    return valor


def json_pendiente(p: Pendiente, *, ref: str = "", hilo: str = "") -> dict:
    cuerpo = {
        "texto": p.texto,
        "hecho": p.hecho,
        "en_curso": p.en_curso,
        "id": p.id,
        "origen": p.origen,
        # quién lo hace: lo que dice la viñeta o, si no dice, el `responsable:` de su documento; "" si ninguno
        "dueno": p.dueno,
        # de dónde salió: "linea", "documento" (lo heredó) o ""
        "dueno_de": getattr(p, "dueno_de", ""),
    }
    if ref:
        cuerpo["ref"] = ref
    if hilo:
        cuerpo["hilo"] = hilo
    return cuerpo


def _cuentas_notas(c: dict | None) -> dict:
    n = int((c or {}).get("notas") or 0)
    return {"notas": n, "notas_nuevas": int((c or {}).get("nuevas") or 0), "borradores": n}


def json_hilo(hilo: Hilo, tel: Telar, *, con_ficha: bool = True) -> dict:
    from telar import hilo_unidad, vinculo_solo
    from telar.direcciones import direccion_de

    anotado = getattr(tel, "solos", {}).get(hilo.nombre)
    desde = tel.estado.atenciones().get(hilo.nombre, (None, None))[1] if tel.estado else None
    por = str((tel.abierto_por.get(hilo.nombre) or {}).get("por") or "")
    cuerpo = {
        "id": hilo.id,
        "nombre": hilo.nombre,
        # su dirección de objeto (telar.objetos), con `@máquina` si vive en otra: `telar objeto` la abre
        "direccion": direccion_de("hilo", hilo.nombre, hilo.remoto if hilo.remoto and hilo.remoto != "?" else ""),
        "vivo": tel.vivo(hilo),
        "activo": hilo.activo,
        "archivado": hilo.archivado,
        # si lo ven las otras personas del bus (su directorio); por defecto, privado
        "publico": hilo.publico,
        # sus etiquetas («trabajo», «personal»): los modos de la página filtran la lista por ellas
        "etiquetas": list(hilo.etiquetas),
        # del que cuelga: el que se le puso (`telar hilo padre`) o, si no, el que lo abrió, salvo que se haya soltado
        # (`telar hilo padre ninguno`) o que pueda ser el de su unidad (estado.de_unidad); "" si de ninguno: un periódico o una tarea que lo abrió no es un hilo. La página
        # no vuelve a mirar `abierto_por` para esto
        "padre": hilo.padre or (por if hilo.nombre not in tel.sueltos and mod_estado.es_un_hilo(por) else ""),
        # el agente residente del que es (su carpeta) y su ícono; "" si no es de ninguno
        "agente": tel.de_agente.get(hilo.nombre, ("", ""))[0],
        "icono": tel.de_agente.get(hilo.nombre, ("", ""))[1],
        # quién lo abrió, si no fue la persona: {por (el hilo, el periódico o la tarea), agente, icono, cuando}; null si ella
        "abierto_por": tel.abierto_por.get(hilo.nombre),
        "vinculado": hilo.vinculado,
        # sin carpeta, la unidad que telar le propone porque hay duda (telar.vinculo_solo): {unidad, motivo, cuando}; `telar
        # hilo vincular --propuesto` la acepta. null si ninguna
        "propuesta": vinculo_solo.json_propuesta(anotado, hilo.vinculado),
        # si su carpeta se la puso telar solo: {unidad, motivo, cuando}; null si no
        "vinculado_solo": vinculo_solo.json_vinculado_solo(anotado, ruta_relativa(hilo.vinculo, tel.raiz)),
        "ruta": str(hilo.ruta) if hilo.ruta else "",
        # su carpeta relativa a la raíz de la máquina de su agente («.», la raíz; `../`, fuera), y cómo se muestra
        # (`ruta_legible`: la relativa, la raíz o la ruta con «~»; nunca «.» ni «..»): la barra del hilo la dice
        **dict(zip(("relativa", "lugar"), carpeta_de(tel, hilo))),
        "arquetipo": hilo.arquetipo,
        "prioridad": int(hilo.prioridad) if hilo.prioridad else None,
        "atencion": hilo.atencion.value,
        # desde cuándo está en ese estado: lo último que hizo su agente
        "atencion_desde": _iso(desde),
        # terminó y la persona no lo ha mirado desde entonces: te espera, igual que «espera». El que
        # tiene el foco ahora se da por visto
        "sin_ver": hilo.atencion.value == "termino" and not hilo.activo
                   and (hilo.visto is None or (desde is not None and hilo.visto < desde)),
        "visto": _iso(hilo.visto),
        # la última vez que se le pidió algo a su agente: la «última modificación» de la barra
        "actividad": _iso(tel.estado.actividades().get(hilo.nombre)) if tel.estado else None,
        "tiempo": round(hilo.tiempo, 1),
        "sesiones": list(hilo.sesiones),
        "remoto": hilo.remoto,
        # uno archivado aquí que el bus dice de otra máquina (su conversación vive allá): cuál. Retomarlo lo abre allá, o
        # con ella apagada lo sigue aquí desde la copia de aquí (telar.seguir); "" si es de aquí
        "dueno": getattr(tel, "de_otra", {}).get(hilo.nombre, ""),
        # su rama propia, si es un hijo que trabaja en su worktree (telar.ramas): {rama, base, ruta}; null si no
        "rama": (rama := _rama(tel, hilo.nombre)),
        # si puede ser el hilo de la unidad de su carpeta (telar.hilo_unidad): no un hijo, ni uno con rama propia, efímero
        # o de un agente residente. La página elige entre estos el que nombra cada proyecto
        "de_unidad": hilo.vinculado and hilo_unidad.cuenta_hilo(tel, hilo, rama),
        # si espera a la persona, qué pide y de qué clase («permiso», «pregunta», «confiar»: telar.confiar), si se
        # sabe; null si no espera o no se sabe
        "espera": _espera(tel, hilo),
        # si duerme (telar.dormir): su agente se cerró por inactivo y su ventana espera, en su lugar; lo despierta
        # pedirlo (⏎ en ella, el modal de la página) o escribirle, no mirarlo. {desde, conversacion, porque, cede}; null
        # si no duerme
        "dormido": _dormido(tel, hilo),
        # si es efímero (telar.efimeros): se cierra solo, archivado, cuando terminó su trabajo. {desde, por, cerrado}:
        # `por`, quién lo declaró (el periódico, el hilo que lo abrió); `cerrado`, cuándo se cerró solo, si está en el
        # archivo por eso. null si no lo es (o dejó de serlo: la persona le escribió)
        "efimero": _efimero(tel, hilo),
        # cuántas notas tiene a la vista y cuántas de un hilo o un agente no vio la persona (telar.notas_hilo): la fila lo
        # dice; `borradores`, lo mismo con su nombre de antes
        **_cuentas_notas(getattr(tel, "notas", {}).get(hilo.nombre)),
        # si telar está operando su terminal por su cuenta (telar.rotacion: un /relevo, una rotación de residente):
        # {operacion, origen, paso, espera, desde, paso_desde}; null si no. Mientras, la barra del hilo lo dice y
        # esconde sus botones
        "operando": getattr(tel, "operaciones", {}).get(hilo.nombre) if tel.vivo(hilo) else None,
    }
    if con_ficha:
        cuerpo["ficha"] = json_ficha(hilo.ficha, tel.raiz)
    return cuerpo


def _espera(tel: Telar, hilo: Hilo) -> dict | None:
    if hilo.atencion.value != "espera" or not tel.estado:
        return None
    try:
        e = tel.estado.espera(hilo.nombre) or {}
    except Exception:  # noqa: BLE001 - sin poder leerla, se sabe que espera, no qué
        return None
    return {"clase": e["clase"], "pide": e.get("pide", "")} if e.get("clase") else None


def _dormido(tel: Telar, hilo: Hilo) -> dict | None:
    if not tel.vivo(hilo):
        return None
    from telar import dormir

    return dormir.json_dormido(getattr(tel, "dormidos", {}).get(hilo.nombre))


def _efimero(tel: Telar, hilo: Hilo) -> dict | None:
    from telar import efimeros

    return efimeros.json_efimero(getattr(tel, "efimeros", {}).get(hilo.nombre), hilo.archivado)


def _rama(tel: Telar, hilo: str) -> dict | None:
    lugar = tel.estado.ramas().get(hilo) if tel.estado else None
    return {k: lugar.get(k, "") for k in ("rama", "base", "ruta")} if lugar else None


def json_item(item: Item) -> dict:
    return {
        "proveedor": item.proveedor,
        "id": item.id,
        "titulo": item.titulo,
        "cuando": _iso(item.cuando),
        "hilo": item.hilo,
        "url": item.url,
        "datos": item.datos,
    }


def json_prioridad(valor: Prioridad | None) -> int | None:
    return int(valor) if valor else None


# ── a qué hilo le toca una cosa ────────────────────────────────────────────────

_PALABRA = re.compile(r"[^0-9a-záéíóúüñ]+")


def _norma(texto: str) -> str:
    return _PALABRA.sub("", texto.casefold())


def _calza_etiqueta(etiqueta: str, nombre: str, relativa: str) -> int:
    """2 si la etiqueta ES el hilo; 1 si es el comienzo de su carpeta; 0 si no.

    `#faro` calza con el hilo «Faro» y con `proyectos/faro`; `#faro-norte` no calza
    con `faro`, y `#faro` no calza con `proyectos/viejo-faro`: una etiqueta que
    empieza donde empieza el nombre es una pista, una que aparece en el medio es una
    coincidencia.
    """
    hoja = relativa.strip("/").rsplit("/", 1)[-1] if relativa else ""
    if _norma(etiqueta) in (_norma(nombre), _norma(hoja)):
        return 2
    partes, partes_hoja = etiqueta.split("-"), hoja.split("-")
    if hoja and len(partes) < len(partes_hoja) and partes_hoja[: len(partes)] == partes:
        return 1
    if "-" not in etiqueta and len(etiqueta) >= 4:
        if _norma(etiqueta) in {_norma(w) for w in re.findall(r"\w+", nombre)}:
            return 1
    return 0


def enrutar(tel: Telar, texto: str, *, hilo: str = "", limite_etiqueta: int = 3) -> Hilo | None:
    """A qué hilo le toca un texto suelto (un pendiente, un ítem de un proveedor).

    Por orden: el hilo que el propio texto declara; el hilo cuya carpeta aparece
    escrita en el texto (la más específica gana); el hilo que una etiqueta `#así`
    nombra. Empates: primero el que está vivo, después el que se miró hace menos.

    Una etiqueta que calza con muchos hilos no decide nada y se descarta: es una
    palabra del vocabulario de la casa, no un destino.
    """
    if hilo:
        elegido, _ = resolver(tel, hilo)
        if elegido is not None:
            return elegido

    etiquetas = [t.casefold() for t in re.findall(r"#([\w-]+)", texto)]
    candidatos: list[tuple[int, int, bool, datetime, Hilo]] = []
    calces: dict[str, int] = {}
    for h in tel.hilos:
        relativa = tel.relativa(h.ruta)
        peso_ruta = 0
        if relativa and relativa in texto and tel.patron(relativa).search(texto):
            peso_ruta = len(relativa)
        peso_tag = max((_calza_etiqueta(t, h.nombre, relativa) for t in etiquetas), default=0)
        if peso_tag:
            for t in etiquetas:
                if _calza_etiqueta(t, h.nombre, relativa):
                    calces[t] = calces.get(t, 0) + 1
        if peso_ruta or peso_tag:
            candidatos.append(
                (peso_ruta, peso_tag, tel.vivo(h), h.visto or datetime.min, h)
            )

    genericas = {t for t, cuantos in calces.items() if cuantos > limite_etiqueta}
    if genericas:
        candidatos = [c for c in candidatos if c[0] or not _solo_genericas(c[4], tel, etiquetas, genericas)]
    if not candidatos:
        return None
    return max(candidatos, key=lambda c: (c[0], c[1], c[2], c[3]))[4]


def _solo_genericas(hilo: Hilo, tel: Telar, etiquetas: list[str], genericas: set[str]) -> bool:
    relativa = tel.relativa(hilo.ruta)
    utiles = [t for t in etiquetas if t not in genericas and _calza_etiqueta(t, hilo.nombre, relativa)]
    return not utiles
