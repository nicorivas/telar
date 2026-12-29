"""El estado derivado: lo que telar sabe de un hilo y el multiplexor no.

El multiplexor sabe qué tabs hay, cómo se llaman y cuál tiene el foco. Todo lo
demás —a qué carpeta está vinculado un hilo, qué prioridad le puso el usuario, si
está archivado, en qué anda su agente, cuánto tiempo estuvo arriba— lo guarda
telar aquí, fuera del repositorio de trabajo.

Es **derivado y desechable**: borrar esta carpeta pierde los vínculos y el tiempo
medido, no el trabajo. Por eso vive en `~/.local/state/telar` (o donde diga
`estado` en la configuración) y nunca dentro de `raiz`.

Cada cosa en su archivo, casi todos JSON de una sola forma (`hilo` → valor):

    vinculos.json     hilo → carpeta, relativa a la raíz del repositorio
    prioridades.json  hilo → 1, 2 o 3
    archivados.json   lista de hilos archivados
    publicos.json     lista de hilos públicos: los que van en el directorio que ven las otras personas
    de_agente.json    hilo → la carpeta del agente residente del que es (telar.agentes)
    abierto_por.json  hilo → quién lo abrió (otro hilo, el de un agente, un periódico o una tarea) y cuándo
    atencion.json     hilo → {"atencion": …, "desde": ISO}
    esperas.json      hilo → {"pide": …, "clase": …, "cuando": ISO}: lo que su agente dijo al pedir algo
                      (un dato de más: roto, cuenta como vacío; ver DE_MAS)
    sesiones.json     hilo → [id de conversación, …], la principal primero
    notas-hilos.json  hilo → [{id, texto, autor, creado, editado, …}]: las notas de cada hilo, lo que conviene recordar de
                      su conversación, de la persona o de un hilo o un agente (telar.notas_hilo). El `borradores.json`
                      de antes (los próximos prompts) se pasa solo la primera vez que se leen
    conversaciones.json  llave de una cosa → {hilo, desde, sobre}: la conversación ligada a lo que se mira en la página
                      (una lectura, una tarea, un proyecto), la que «conversar sobre esto» retoma (telar.servicios.conversar)
    trabajos.json     tarea → {hilo, maquina, cuando, fin}: a qué hilo se le mandó cada tarea (telar.trabajos)
    ajenos.json       hilo de otra máquina → lo último que su dueño publicó en el bus
    paneles.json      panel del multiplexor → conversación que corre ahí ahora
    orden             una palabra: cómo se ordena la lista de hilos
    foco.log          una línea `ISO<TAB>hilo` por cambio de foco

La llave de todo es el **nombre** del hilo, no su `id`. El `id` es posicional en
tmux —abrir un tab al principio corre todos los índices— y el nombre es lo que el
usuario puso y reconoce. El precio es que renombrar hay que acompañarlo, y de eso
se encarga `Estado.renombrar()`.

Ese precio se paga de verdad cuando el nombre lo cambia **otro**: un `prefix + ,` en
el multiplexor y el estado queda colgado del nombre viejo, que ya no es ningún tab.
Dos cosas lo hacen recuperable, y las dos viven fuera de aquí: `repartir()` separa lo
que el multiplexor muestra ahora de lo que telar solo recuerda —para que un nombre
huérfano no se cuente como hilo abierto— y `telar hilo adoptar` le devuelve ese
estado al tab que sí está, con `Estado.renombrar(…, fusionar=True)`.

Escribir es leer-modificar-escribir bajo candado: varias instancias del agente
escriben estos archivos a la vez, y sin candado la última pisa a todas. Hay
operaciones que tocan tres archivos y tienen que verse como una (`anotar`,
`renombrar`, `olvidar`): esas toman además el candado de la carpeta entera, que
siempre se pide ANTES que el de un archivo, nunca después.

El cálculo —recortar intervalos, sumar tiempo, ordenar, vestir un hilo con lo que
el estado sabe de él— son funciones puras de este módulo: reciben lo ya leído y
devuelven datos nuevos. Se prueban sin tocar disco, y quien dibuja las usa sin
volver a leer.

Los avisos del reloj: las horas se guardan en hora local ingenua (es el registro de
uso de una máquina, no un dato que viaje), y nadie avisa «me fui del computador»,
así que un intervalo sin cambio de foco se recorta a `intervalos.foco_maximo`.
"""

from __future__ import annotations

import json
import os
from collections import defaultdict
from collections.abc import Container, Iterable, Iterator, Mapping, Sequence
from datetime import date, datetime, timedelta
from enum import Enum
from pathlib import Path

from telar import cambios
from telar.config import Config
from telar.direcciones import direccion_de
from telar.modelo import Atencion, Hilo, Marca, Prioridad, normalizar_etiquetas
from telar.salida import visible

__all__ = [
    "Estado",
    "ErrorDeEstado",
    "Orden",
    "abrir",
    "ARCHIVOS",
    "FOCO",
    "ORDEN",
    "CANDADO",
    "marcas_desde",
    "intervalos_de",
    "tiempo_por_hilo",
    "tiempo_por_dia",
    "ultimo_foco",
    "agrupar",
    "vestir",
    "ordenar",
    "partir",
    "repartir",
]

#: cómo se anota lo que abrió un hilo y no es otro hilo (`abierto_por`): un periódico (telar.periodicos) y una tarea sin
#: proyecto, de un agente residente (telar.hijos)
POR_PERIODICO = "periódico "
POR_TAREA = "tarea "


def es_un_hilo(por: str) -> bool:
    """Si quien abrió un hilo es otro hilo, y no un periódico ni una tarea: solo de un hilo se cuelga."""
    return bool(por) and not por.startswith((POR_PERIODICO, POR_TAREA))

#: Los archivos JSON del estado, por lo que guardan.
ARCHIVOS = {
    "vinculos": "vinculos.json",
    "prioridades": "prioridades.json",
    "archivados": "archivados.json",
    #: los hilos que esta persona hizo públicos: los únicos que publica su directorio (telar.entre_personas)
    "publicos": "publicos.json",
    #: hilo → sus etiquetas («trabajo», «personal»): los modos de la página filtran la lista por ellas
    "etiquetas": "etiquetas.json",
    #: hilo → el hilo del que cuelga (su padre: el del proyecto, el que lo encargó): la barra lo anida debajo
    "padres": "padres.json",
    #: hilo → la clave (carpeta) del agente del que es: lo anota quien abre su hilo, y gana sobre adivinarlo
    "de_agente": "de_agente.json",
    #: hilo → {por, agente, cuando}: quién lo abrió, si no fue la persona (el hilo de un agente, un periódico)
    "abierto_por": "abierto_por.json",
    #: hilo → cuándo se archivó (ISO, hora local): para saber si su agente volvió a vivir después
    "archivados_en": "archivados_en.json",
    "atencion": "atencion.json",
    #: hilo → lo que su agente dijo la última vez que pidió algo (el texto de su aviso): lo lee `permiso:<hilo>`
    "esperas": "esperas.json",
    #: hilo → desde cuándo tiene algo escrito y sin mandar en su ventana (telar.bandeja: lo mira el nodo)
    "escritos": "escritos.json",
    "sesiones": "sesiones.json",
    "paneles": "paneles.json",
    "ids": "ids.json",
    "remotos": "remotos.json",
    #: hilo → sus notas, en el orden en que se crearon (telar.notas_hilo): [{id, texto, autor, creado, editado, nueva,
    #: al_terminar, mandada, como}]. Son memoria de la persona, así que olvidar el hilo no las borra; viajan con él en la
    #: mudanza
    "notas_hilos": "notas-hilos.json",
    #: lo de antes de las notas: los próximos prompts de la persona. Se pasa solo a `notas_hilos` (Estado._migrar_notas)
    "borradores": "borradores.json",
    #: hilo → su rama propia, si es un hijo que trabaja en su worktree (telar.ramas): ruta, carpeta, rama, base, repo
    "ramas": "ramas.json",
    #: hilo → el esfuerzo con que arranca su agente (`telar hilo hijo --esfuerzo`), al abrirlo y al retomarlo
    "esfuerzos": "esfuerzos.json",
    #: hilo → {desde, panel, conversacion, atencion, atencion_desde}: los que duermen (telar.dormir): su ventana sigue,
    #: sin su agente, hasta que algo los despierte
    "dormidos": "dormidos.json",
    #: hilo → {desde, por, arranco, cerrado, deja}: los efímeros (telar.efimeros), que se cierran solos al terminar
    "efimeros": "efimeros.json",
    #: hilo → {puesto, propuesta, no, historia}: los que telar vinculó solo a su unidad, la unidad que propone para otros y
    #: los que la persona desvinculó, que no se vuelven a vincular solos (telar.vinculo_solo)
    "vinculos_solos": "vinculos-solos.json",
    #: página → {hilo, maquina, cuando}: lo que cada página abierta muestra ahora (telar.dormir: lo que se mira no duerme)
    "mirando": "mirando.json",
    #: hilo de otra máquina → lo último que su dueño publicó de él en el bus (lo escribe el nodo, entero)
    "ajenos": "ajenos.json",
    #: nombre viejo → nombre nuevo, de cada renombre: un agente que ya corría sigue diciendo el viejo
    "alias": "alias.json",
    #: la llave de una cosa de la página (la de su barra de mensaje: `leer:<proveedor>:<id>`, `tarea:T84`,
    #: `proyecto:<ruta>`) → {hilo, desde, sobre}: el hilo donde se conversa sobre ella (telar.servicios.conversar). No es
    #: de un hilo sino de la cosa: renombrar el hilo lo sigue, y olvidarlo no lo borra (al conversar se abre otro)
    "conversaciones": "conversaciones.json",
    #: la dirección de una tarea → {hilo, maquina, cuando, fin}: a qué hilo se le mandó (telar.trabajos). Como la de arriba,
    #: es de la cosa: renombrar el hilo la sigue; `fin`, cuándo se olvidó
    "trabajos": "trabajos.json",
    #: {pasadas: [{id, cuando, hilos}]}: lo que cambió `telar hilo migrar` (telar.jerarquia), con lo que tenía cada hilo
    #: antes, para deshacerlo
    "jerarquia": "migracion-jerarquia.json",
}

#: El registro de cambios de foco, que no es JSON sino un log que solo crece.
FOCO = "foco.log"

#: El criterio de orden: una palabra suelta, para que se pueda cambiar con `echo`.
ORDEN = "orden"

#: El candado de la carpeta entera, para lo que toca varios archivos a la vez.
CANDADO = ".candado"

#: `ajenos.json` sin tocar por más de esto (segundos) ya no dice lo del dueño: el nodo que lo escribe
#: lo refresca cada 30 s mientras vigila el bus, y uno apagado (o sin `[bus]`) deja una foto vieja.
#: Pasado este tiempo vale la copia de aquí, como sin bus
AJENOS_CADUCA = 120
#: lo leído de `ajenos.json`, por su ruta: (su fecha y tamaño, los hilos). Lo pide varias veces cada lista de hilos, y es
#: el archivo más grande del estado (con muchas máquinas y hilos, cientos de KB de JSON)
_AJENOS: dict[str, tuple[tuple[int, int], dict[str, dict]]] = {}

#: los archivos que solo traen un dato de más: si están rotos (o no se leen) cuentan como vacíos y la siguiente
#: escritura los rehace, en vez de tumbar lo que los toca de paso (renombrar, olvidar)
DE_MAS = frozenset({"esperas", "mirando", "escritos", "trabajos"})

#: lo que no se numera como un cambio de los hilos (telar.cambios), porque se reescribe solo, cada tanto, sin que nada
#: cambie para quien mira: los vivos (cada 30 s), lo que cada página muestra (cada 30 s) y lo que publican las otras
#: máquinas, que la página ve por su foto (se numera al llegar, como `espejos`). El registro de la migración tampoco: lo
#: que cambia de cada hilo ya se numera en su archivo
SIN_NUMERAR = frozenset({"vivos", "mirando", "ajenos", "jerarquia"})

#: lo que se guarda del texto con que un agente pide algo (`anotar_espera`): es una línea, no un documento
TOPE_PIDE = 400

#: segundos: lo anotado de una espera vale para la que empezó hasta este tanto después. El gancho clásico (que
#: trae el texto) y el mod (que solo dice «espera») avisan casi a la vez y en cualquier orden, y `desde` va al
#: segundo; una espera anterior, ya contestada, quedó más atrás que esto
ESPERA_HOLGURA = 3


class ErrorDeEstado(Exception):
    """No se pudo leer o escribir el estado (permisos, disco, JSON roto)."""


class Orden(str, Enum):
    """Cómo se ordena la lista de hilos. Es una preferencia, no un dato del mundo."""

    #: el orden que reporta el multiplexor (creación); no se toca nada
    MUX = "mux"
    ALFA = "alfa"
    #: última vez que el hilo tuvo el foco, lo más reciente arriba
    RECIENTE = "reciente"
    #: 1 alta … 3 baja; sin prioridad, al final
    PRIORIDAD = "prioridad"


def _candado(ruta: Path):
    """Un candado exclusivo sobre `ruta`, o nada donde no haya `fcntl`.

    Sin `fcntl` (Windows) se sigue igual: el riesgo es perder una escritura
    simultánea, no corromper nada, porque el archivo se reemplaza entero.
    """
    try:
        import fcntl
    except ModuleNotFoundError:  # pragma: no cover - depende del sistema
        from contextlib import nullcontext

        return nullcontext()

    class _Candado:
        def __enter__(self):
            ruta.parent.mkdir(parents=True, exist_ok=True)
            self.fh = open(ruta, "w")
            fcntl.flock(self.fh, fcntl.LOCK_EX)
            return self

        def __exit__(self, *_):
            fcntl.flock(self.fh, fcntl.LOCK_UN)
            self.fh.close()
            return False

    return _Candado()


# ── Funciones puras ───────────────────────────────────────────────────────────
# De aquí hasta `Estado` no se toca el disco: entran datos, salen datos. Es todo el
# cálculo del módulo, y es lo que se puede probar con datos inventados.


def marcas_desde(lineas: Iterable[str]) -> list[Marca]:
    """Parsea líneas `ISO<TAB>hilo` a marcas, ordenadas por hora.

    Una línea que no se entiende se salta: el registro solo crece, y una escritura
    a medias no debe invalidar los diez días anteriores.
    """
    salida: list[Marca] = []
    for linea in lineas:
        cuando, tabulador, hilo = linea.rstrip("\n").partition("\t")
        if not tabulador or not hilo:
            continue
        fecha = _fecha(cuando)
        if fecha is not None:
            salida.append(Marca(cuando=fecha, hilo=hilo))
    salida.sort(key=lambda m: m.cuando)
    return salida


def intervalos_de(
    marcas: Sequence[Marca], tope: float, *, ahora: datetime | None = None
) -> Iterator[tuple[datetime, str, float]]:
    """(inicio, hilo, segundos) por cada intervalo entre marcas, ya recortado a `tope`.

    Una marca abre un intervalo que cierra la siguiente; la última cierra en
    `ahora`. El recorte es lo que compensa que nadie avise cuando se va: sin él,
    salir a almorzar le regala dos horas al hilo que quedó arriba.
    """
    if tope <= 0:
        raise ValueError(f"el tope tiene que ser positivo, llegó {tope!r}")
    fin_ultimo = ahora or datetime.now()
    for i, marca in enumerate(marcas):
        fin = marcas[i + 1].cuando if i + 1 < len(marcas) else fin_ultimo
        segundos = min((fin - marca.cuando).total_seconds(), tope)
        if segundos > 0:
            yield marca.cuando, marca.hilo, segundos


def tiempo_por_hilo(
    marcas: Sequence[Marca],
    tope: float,
    *,
    desde: date | None = None,
    hasta: date | None = None,
    ahora: datetime | None = None,
) -> dict[str, float]:
    """Segundos con el foco por hilo, entre dos fechas inclusive, de mayor a menor.

    Un intervalo cuenta entero en el día en que EMPEZÓ. Cruzar la medianoche es raro
    y partirlo costaría más de lo que aclara.
    """
    total: dict[str, float] = defaultdict(float)
    for inicio, hilo, segundos in intervalos_de(marcas, tope, ahora=ahora):
        dia = inicio.date()
        if (desde and dia < desde) or (hasta and dia > hasta):
            continue
        total[hilo] += segundos
    return dict(sorted(total.items(), key=lambda kv: -kv[1]))


def tiempo_por_dia(
    marcas: Sequence[Marca],
    tope: float,
    *,
    desde: date | None = None,
    hasta: date | None = None,
    ahora: datetime | None = None,
) -> dict[date, dict[str, float]]:
    """Lo mismo que `tiempo_por_hilo`, abierto por día."""
    total: dict[date, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for inicio, hilo, segundos in intervalos_de(marcas, tope, ahora=ahora):
        dia = inicio.date()
        if (desde and dia < desde) or (hasta and dia > hasta):
            continue
        total[dia][hilo] += segundos
    return {d: dict(v) for d, v in sorted(total.items())}


def ultimo_foco(marcas: Sequence[Marca]) -> dict[str, datetime]:
    """Última vez que cada hilo tuvo el foco."""
    visto: dict[str, datetime] = {}
    for marca in marcas:
        if marca.cuando >= visto.get(marca.hilo, marca.cuando):
            visto[marca.hilo] = marca.cuando
    return visto


def agrupar(tiempos: Mapping[str, float], vinculos: Mapping[str, str]) -> dict[str, float]:
    """Suma el tiempo de los hilos que apuntan a la misma carpeta.

    Dos hilos abiertos sobre el mismo proyecto son un proyecto. Lo que no está
    vinculado queda con su propio nombre, que es todo lo que se sabe de él.
    """
    total: dict[str, float] = defaultdict(float)
    for hilo, segundos in tiempos.items():
        total[vinculos.get(hilo) or hilo] += segundos
    return dict(sorted(total.items(), key=lambda kv: -kv[1]))


def vestir(
    hilos: Iterable[Hilo],
    *,
    raiz: Path | None = None,
    vinculos: Mapping[str, str] | None = None,
    prioridades: Mapping[str, Prioridad] | None = None,
    archivados: Iterable[str] = (),
    publicos: Iterable[str] = (),
    etiquetas: Mapping[str, Sequence[str]] | None = None,
    padres: Mapping[str, str] | None = None,
    atenciones: Mapping[str, Atencion] | None = None,
    sesiones: Mapping[str, Sequence[str]] | None = None,
    tiempos: Mapping[str, float] | None = None,
    vistos: Mapping[str, datetime] | None = None,
    remotos: Mapping[str, Mapping[str, str]] | None = None,
) -> tuple[Hilo, ...]:
    """Le pone a cada hilo del multiplexor lo que el estado sabe de él.

    El multiplexor devuelve `Hilo` con lo suyo (id, nombre, activo, el cwd del
    panel); aquí se le agrega el vínculo, la prioridad, el archivo, la atención, las
    conversaciones, el tiempo y el último foco. El vínculo del estado gana sobre el
    cwd del panel: el cwd es dónde quedó una shell, el vínculo es lo que el usuario
    decidió. Lo que no está en el estado se deja como venía.
    """
    vinculos = vinculos or {}
    archivados = set(archivados)
    publicos = set(publicos)
    vestidos: list[Hilo] = []
    for hilo in hilos:
        nombre = hilo.nombre
        crudo = vinculos.get(nombre, "")
        ruta = Path(crudo).expanduser() if crudo else None
        if ruta is not None and raiz is not None and not ruta.is_absolute():
            ruta = Path(raiz) / ruta
        vestidos.append(
            Hilo(
                id=hilo.id,
                nombre=nombre,
                ruta=ruta or hilo.ruta,
                vinculo=ruta,
                arquetipo=hilo.arquetipo,
                activo=hilo.activo,
                archivado=nombre in archivados,
                publico=nombre in publicos,
                etiquetas=tuple((etiquetas or {}).get(nombre, hilo.etiquetas)),
                padre=(padres or {}).get(nombre, hilo.padre),
                prioridad=(prioridades or {}).get(nombre, hilo.prioridad),
                atencion=(atenciones or {}).get(nombre, hilo.atencion),
                # lo más nuevo entre lo de aquí y lo que trae el hilo (de su máquina, si es de otra)
                visto=mas_nuevo((vistos or {}).get(nombre), hilo.visto),
                tiempo=(tiempos or {}).get(nombre, hilo.tiempo),
                ficha=hilo.ficha,
                sesiones=tuple((sesiones or {}).get(nombre, hilo.sesiones)),
                # la marca del multiplexor manda; el estado es para cuando no hay ventana
                remoto=hilo.remoto or str(((remotos or {}).get(nombre) or {}).get("remoto", "")),
            )
        )
    return tuple(vestidos)


def ordenar(hilos: Iterable[Hilo], criterio: Orden | str = Orden.MUX) -> tuple[Hilo, ...]:
    """Ordena los hilos por un criterio. El del multiplexor se deja como viene."""
    criterio = Orden(criterio)
    lista = list(hilos)
    if criterio is Orden.MUX:
        return tuple(lista)
    if criterio is Orden.ALFA:
        return tuple(sorted(lista, key=lambda h: h.nombre.casefold()))
    if criterio is Orden.RECIENTE:
        # sin foco registrado, al final: no es «hace mucho», es «no se sabe»
        return tuple(sorted(lista, key=lambda h: (h.visto or datetime.min), reverse=True))
    ultima = max(p.value for p in Prioridad) + 1
    return tuple(
        sorted(
            lista,
            key=lambda h: (h.prioridad.value if h.prioridad else ultima, h.nombre.casefold()),
        )
    )


def partir(hilos: Iterable[Hilo]) -> tuple[tuple[Hilo, ...], tuple[Hilo, ...]]:
    """Separa los hilos que están en la lista de los archivados, sin reordenar.

    Separa por lo que el usuario decidió (`archivado`), que **no** es lo mismo que
    estar abierto: quien tenga a mano lo que el multiplexor muestra ahora quiere
    `repartir`, que distingue las tres cosas.
    """
    lista = list(hilos)
    return (
        tuple(h for h in lista if not h.archivado),
        tuple(h for h in lista if h.archivado),
    )


def repartir(
    hilos: Iterable[Hilo], vivos: Container[str]
) -> tuple[tuple[Hilo, ...], tuple[Hilo, ...], tuple[Hilo, ...]]:
    """Separa en (abiertos, sin ventana, archivados), sin reordenar ninguno.

    `vivos` son los nombres que el multiplexor muestra **ahora**. Un hilo archivado
    va al cajón aunque su tab siga abierto: archivarlo fue una decisión. De los
    demás, los que el multiplexor no muestra quedan aparte, y ese aparte es la
    diferencia que importa: telar recuerda hilos que no tienen ventana —archivados,
    de una sesión que todavía no se levanta, o un nombre que quedó huérfano porque
    el tab se renombró desde el multiplexor— y contarlos entre los abiertos anuncia
    cuatro hilos con tres ventanas.
    """
    lista = list(hilos)
    return (
        tuple(h for h in lista if not h.archivado and h.nombre in vivos),
        tuple(h for h in lista if not h.archivado and h.nombre not in vivos),
        tuple(h for h in lista if h.archivado),
    )


class Estado:
    """El estado de una carpeta. Construirlo no toca el disco."""

    __slots__ = ("carpeta", "carpeta_agentes")

    def __init__(self, carpeta: Path | str, carpeta_agentes: str = "") -> None:
        self.carpeta = Path(carpeta).expanduser()
        #: la carpeta de los agentes residentes, relativa a la raíz (`[agentes] carpeta`): lo vinculado ahí no es una unidad
        self.carpeta_agentes = carpeta_agentes

    def __repr__(self) -> str:  # pragma: no cover
        return f"Estado({str(self.carpeta)!r})"

    # ── el disco, en un solo lugar ──────────────────────────────────────────────

    def ruta(self, nombre: str) -> Path:
        return self.carpeta / ARCHIVOS.get(nombre, nombre)

    @property
    def existe(self) -> bool:
        return self.carpeta.is_dir()

    def preparar(self) -> Path:
        """Crea la carpeta de estado si falta. Devuelve la carpeta."""
        try:
            self.carpeta.mkdir(parents=True, exist_ok=True)
        except OSError as e:
            raise ErrorDeEstado(f"no pude crear {self.carpeta}: {e}") from e
        return self.carpeta

    def _leer(self, nombre: str, defecto):
        ruta = self.ruta(nombre)
        if not ruta.exists():
            return defecto
        try:
            datos = json.loads(ruta.read_text(encoding="utf-8") or "null")
        except (json.JSONDecodeError, OSError) as e:
            if nombre in DE_MAS:
                return defecto
            if isinstance(e, OSError):
                raise ErrorDeEstado(f"{ruta}: no se pudo leer: {e}") from e
            raise ErrorDeEstado(f"{ruta}: JSON roto ({e}). Bórralo: es derivado.") from e
        if datos is None or type(datos) is not type(defecto):
            return defecto
        return datos

    def _escribir(self, nombre: str, datos) -> None:
        ruta = self.ruta(nombre)
        self.preparar()
        texto = json.dumps(datos, ensure_ascii=False, indent=2) + "\n"
        antes = self._antes(nombre, datos)
        import tempfile  # aquí y no arriba: los ganchos leen el estado en cada turno, y escribir es lo raro

        try:
            # a un temporal y luego `replace`: nadie lee un archivo a medio escribir
            fd, tmp = tempfile.mkstemp(dir=str(ruta.parent), prefix=ruta.name, suffix=".tmp")
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(texto)
            os.replace(tmp, ruta)
        except OSError as e:
            raise ErrorDeEstado(f"{ruta}: no se pudo escribir: {e}") from e
        self._numerar(nombre, antes, datos)

    def _antes(self, nombre: str, datos):
        """Lo que decía el archivo, para saber de qué hilos cambió algo; None si no se numera."""
        if nombre in SIN_NUMERAR:
            return None
        try:
            return self._leer(nombre, type(datos)())
        except ErrorDeEstado:
            return type(datos)()

    def _numerar(self, nombre: str, antes, despues) -> None:
        """Cada hilo del que cambió algo en un archivo del estado es un cambio de `hilos`, con el nombre del archivo como lo
        que pasó («atencion», «prioridades»). Es el punto común por donde se escribe el estado; `marcar` y `ordenar_por`,
        que no son JSON, numeran aparte."""
        if antes is None:
            return
        tocados = cambios.tocadas(antes, despues)
        if nombre in ("ids", "conversaciones", "trabajos"):
            # id → nombre, y cosa → {hilo}: el hilo es el valor, no la clave
            de = lambda k: (despues if k in despues else antes).get(k)  # noqa: E731
            tocados = sorted({str(v.get("hilo", "") if isinstance(v, dict) else v) for k in tocados if (v := de(k))})
        cambios.anotar_varios(self.carpeta, "hilos", [(direccion_de("hilo", h), nombre) for h in tocados if h])

    def _actualizar(self, nombre: str, cambio, defecto):
        """Leer-modificar-escribir bajo candado. `cambio(d)` muta `d` y no devuelve nada."""
        self.preparar()
        with _candado(self.ruta(nombre).with_suffix(".lock")):
            datos = self._leer(nombre, defecto)
            cambio(datos)
            self._escribir(nombre, datos)
        return datos

    def bajo_candado(self):
        """Candado de la carpeta entera, para lo que toca varios archivos a la vez.

        Se pide SIEMPRE antes que el de un archivo y nunca después: con ese orden,
        anidarlo con `_actualizar` no se traba. Sin esto, `renombrar` se podía
        quedar a medio camino y dejar el vínculo con un nombre y la prioridad con
        el otro.
        """
        self.preparar()
        return _candado(self.carpeta / CANDADO)

    # ── vínculos: hilo → carpeta del repositorio ───────────────────────────────

    def vinculos(self) -> dict[str, str]:
        """hilo → ruta relativa a la raíz. Las claves con `_` delante se ignoran.

        El de un hilo de otra máquina es el que publica su dueño (ver `registro_ajeno`)."""
        d = self._leer("vinculos", {})
        salida = {k: str(v) for k, v in d.items() if not k.startswith("_") and isinstance(v, str)}
        for hilo, r in self.registro_ajeno().items():
            if "vinculo" not in r:
                continue  # su dueño todavía no lo publica (un telar de antes): vale lo de aquí
            if r["vinculo"]:
                salida[hilo] = r["vinculo"]
            else:
                salida.pop(hilo, None)
        return salida

    def vinculos_de_aqui(self) -> dict[str, str]:
        """hilo → ruta, solo de los hilos cuyo agente vive en esta máquina: sin los de otra (`remotos`), cuya
        carpeta es de allá aunque se llame igual que una de aquí. Las carpetas que el visor de la página deja leer
        (telar.servicios.archivos)."""
        d = self._leer("vinculos", {})
        ajenos = self.remotos()
        return {k: str(v) for k, v in d.items() if not k.startswith("_") and isinstance(v, str) and v and k not in ajenos}

    def vinculo(self, hilo: str) -> str:
        return self.vinculos().get(hilo, "")

    def vincular(self, hilo: str, ruta: str) -> None:
        # una ruta absoluta (fuera de la raíz) conserva su «/» inicial: sin ella se
        # leería como relativa a la raíz y apuntaría a otra parte
        crudo = str(ruta).strip()
        limpia = "/" + crudo.strip("/") if crudo.startswith("/") else crudo.strip("/")
        self._actualizar("vinculos", lambda d: d.__setitem__(hilo, limpia), {})

    # ── hilos remotos ──────────────────────────────────────────────────────────

    def remotos(self) -> dict[str, dict[str, str]]:
        """hilo → {remoto, sesion}: en qué máquina vive su agente y en qué sesión tmux de allá."""
        salida = {}
        for hilo, valor in self._leer("remotos", {}).items():
            if isinstance(valor, dict) and isinstance(valor.get("remoto"), str):
                salida[hilo] = {"remoto": valor["remoto"], "sesion": str(valor.get("sesion", ""))}
        return salida

    def anotar_remoto(self, hilo: str, remoto: str, sesion: str) -> None:
        self._actualizar("remotos", lambda d: d.__setitem__(hilo, {"remoto": remoto, "sesion": sesion}), {})

    def olvidar_remoto(self, hilo: str) -> None:
        """Ya no vive en otra máquina (se trajo aquí: telar.mudanza)."""
        self._actualizar("remotos", lambda d: d.pop(hilo, None), {})

    # ── hilos ajenos: lo que publica su dueño ─────────────────────────────────
    #
    # Un hilo tiene un solo dueño, la máquina donde corre (docs/propuestas/un-dueno-por-hilo.md). Su
    # vínculo, su archivo y su conversación los guarda allá y los publica en el bus; el nodo de aquí deja
    # en `ajenos.json` lo último que publicó, entero y reemplazado cada vez, sin parchar nada. Lo que se lee
    # aquí de un hilo ajeno sale de ahí, y no se copia en los archivos de aquí: una copia que se mantiene
    # con eventos queda distinta en cuanto se pierde uno.
    #
    # La copia de aquí (`vinculos.json`, `archivados.json`, `sesiones.json`) se sigue leyendo mientras el
    # dueño no publique el campo: un telar de antes allá, sin bus, o con el nodo de aquí apagado
    # (`ajenos.json` caduca, `AJENOS_CADUCA`). En cuanto lo publica, lo suyo gana. Por eso `telar hilo`
    # la sigue escribiendo cuando el dueño acepta un cambio: es el respaldo para esos casos y para cuando
    # el hilo vuelve a esta máquina, y no estorba mientras el dueño publica.

    def ajenos(self, *, viejos: bool = False) -> dict[str, dict]:
        """hilo → lo último que publicó su dueño (máquina, vínculo, archivado, conversación), como lo
        dejó el nodo. Solo hilos de otras máquinas; vacío sin bus, sin nodo o si el nodo dejó de
        refrescarlo hace más de `AJENOS_CADUCA`. Con `viejos`, aunque el nodo haya dejado de refrescarlo:
        para saber qué nombres hay allá, que no caducan como su atención o su vínculo."""
        import time

        salida = {}
        ruta = self.ruta("ajenos")
        try:
            st = ruta.stat()
            if time.time() - st.st_mtime > AJENOS_CADUCA and not viejos:
                return {}  # el nodo no lo refresca: es una foto vieja, no lo que publica el dueño
            marca = (st.st_mtime_ns, st.st_size)
            guardado = _AJENOS.get(str(ruta))
            if guardado is not None and guardado[0] == marca:
                # una copia de cada uno: quien lo pide puede cambiar lo suyo sin cambiar lo guardado
                return {k: dict(v) for k, v in guardado[1].items()}
            datos = self._leer("ajenos", {})
        except FileNotFoundError:
            return {}
        except (ErrorDeEstado, OSError):
            return {}  # roto: es derivado, el nodo lo reescribe en la vuelta siguiente
        for hilo, valor in datos.items():
            if isinstance(hilo, str) and isinstance(valor, dict) and isinstance(valor.get("maquina"), str) and valor["maquina"]:
                salida[hilo] = valor
        _AJENOS[str(ruta)] = (marca, {k: dict(v) for k, v in salida.items()})
        return salida

    def guardar_ajenos(self, ajenos: Mapping[str, Mapping]) -> None:
        """Reemplaza entero lo que se sabe de los hilos ajenos (lo llama el nodo)."""
        with _candado(self.ruta("ajenos").with_suffix(".lock")):
            self._escribir("ajenos", {k: dict(v) for k, v in sorted(ajenos.items())})

    def refrescar_ajenos(self) -> None:
        """El nodo sigue vigilando el bus: lo de `ajenos.json` sigue valiendo aunque no haya cambiado."""
        try:
            os.utime(self.ruta("ajenos"))
        except OSError:
            pass  # todavía no existe, o no se puede tocar: caduca y vale la copia de aquí

    def adelantar_ajeno(self, hilo: str, **campos) -> None:
        """Lo que el dueño de `hilo` acaba de aceptar (`telar hilo archivar` de un hilo ajeno), anotado ya
        en `ajenos.json` para que la respuesta y la página lo muestren sin esperar a que el nodo recoja lo
        que el dueño vuelve a publicar, que reemplaza esto entero. Solo un hilo que ya está ahí, y sin
        renovar la fecha del archivo: adelantar no hace vigente una foto que el nodo dejó de refrescar."""
        ruta = self.ruta("ajenos")
        if not ruta.exists():
            return
        with _candado(ruta.with_suffix(".lock")):
            try:
                cuando = ruta.stat()
                datos = self._leer("ajenos", {})
            except (OSError, ErrorDeEstado):
                return
            if not isinstance(datos.get(hilo), dict):
                return
            datos[hilo] = {**datos[hilo], **campos}
            self._escribir("ajenos", datos)
            try:
                os.utime(ruta, ns=(cuando.st_atime_ns, cuando.st_mtime_ns))
            except OSError:
                pass

    def registro_ajeno(self) -> dict[str, dict]:
        """Los hilos ajenos que esta máquina muestra (los que tienen ventana o dirección aquí, en
        `remotos.json`), con lo que publica su dueño. Pedir las dos cosas evita que un hilo de aquí que
        se llama igual que uno de allá tome lo de aquel.

        Cada valor trae solo los campos que el dueño publicó, ya limpios: `vinculo` (texto), `archivado`
        (bool) y `conversacion` (texto). El que falta no está: quien lee usa entonces lo de aquí."""
        ajenos = self.ajenos()
        if not ajenos:
            return {}
        salida = {}
        for hilo in self.remotos():
            r = ajenos.get(hilo)
            if r is None:
                continue
            limpio: dict = {"maquina": r["maquina"]}
            if isinstance(r.get("vinculo"), str):
                crudo = r["vinculo"].strip()
                vinculo = "/" + crudo.strip("/") if crudo.startswith("/") else crudo.strip("/")
                # uno que sube con «..» no es una carpeta de la raíz: no se toma (vale lo de aquí)
                if ".." not in vinculo.split("/"):
                    limpio["vinculo"] = vinculo
            if isinstance(r.get("archivado"), bool):
                limpio["archivado"] = r["archivado"]
            if isinstance(r.get("publico"), bool):
                limpio["publico"] = r["publico"]
            if isinstance(r.get("conversacion"), str):
                limpio["conversacion"] = r["conversacion"]
            if isinstance(r.get("padre"), str):
                limpio["padre"] = r["padre"].strip()
            if isinstance(r.get("etiquetas"), list):
                try:
                    limpio["etiquetas"] = list(normalizar_etiquetas(r["etiquetas"]))
                except ValueError:
                    pass  # unas que no sirven: valen las de aquí
            salida[hilo] = limpio
        return salida

    def es_ajeno(self, hilo: str) -> bool:
        """¿Lo de este hilo lo guarda su dueño en otra máquina (y aquí no se escribe)?"""
        return hilo in self.registro_ajeno()

    def desvincular(self, hilo: str) -> None:
        self._actualizar("vinculos", lambda d: d.pop(hilo, None), {})

    # ── prioridad manual ───────────────────────────────────────────────────────

    def prioridades(self) -> dict[str, Prioridad]:
        salida: dict[str, Prioridad] = {}
        for hilo, valor in self._leer("prioridades", {}).items():
            try:
                salida[hilo] = Prioridad(int(valor))
            except (ValueError, TypeError):
                continue
        return salida

    def prioridad(self, hilo: str, valor: Prioridad | int | None) -> None:
        """Pone o quita la prioridad de un hilo. `None` la quita: el hilo va al final."""
        if valor is None:
            self._actualizar("prioridades", lambda d: d.pop(hilo, None), {})
            return
        p = Prioridad(int(valor))
        self._actualizar("prioridades", lambda d: d.__setitem__(hilo, int(p)), {})

    # ── archivados ─────────────────────────────────────────────────────────────

    def archivados(self) -> set[str]:
        """Los hilos archivados. El de un hilo de otra máquina lo dice su dueño (ver `registro_ajeno`)."""
        salida = {h for h in self._leer("archivados", []) if isinstance(h, str)}
        for hilo, r in self.registro_ajeno().items():
            if "archivado" in r:
                (salida.add if r["archivado"] else salida.discard)(hilo)
        return salida

    # ── públicos: lo que ven las otras personas ─────────────────────────────────

    def publicos(self) -> set[str]:
        """Los hilos públicos (los demás son privados: no salen en el directorio). El de un hilo de otra máquina
        lo dice su dueño, como el archivo."""
        salida = {h for h in self._leer("publicos", []) if isinstance(h, str)}
        for hilo, r in self.registro_ajeno().items():
            if "publico" in r:
                (salida.add if r["publico"] else salida.discard)(hilo)
        return salida

    def publicar(self, hilo: str) -> None:
        self._actualizar("publicos", lambda lista: None if hilo in lista else lista.append(hilo), [])

    def privar(self, hilo: str) -> None:
        def cambio(lista):
            while hilo in lista:
                lista.remove(hilo)

        self._actualizar("publicos", cambio, [])

    # ── etiquetas: por ellas filtran los modos de la página ─────────────────────

    def etiquetas(self) -> dict[str, tuple[str, ...]]:
        """hilo → sus etiquetas. Las de un hilo de otra máquina las dice su dueño, como el archivo."""
        salida: dict[str, tuple[str, ...]] = {}
        for hilo, valor in self._leer("etiquetas", {}).items():
            try:
                if isinstance(hilo, str) and (limpias := normalizar_etiquetas(valor)):
                    salida[hilo] = limpias
            except ValueError:
                continue
        for hilo, r in self.registro_ajeno().items():
            if "etiquetas" in r:
                if r["etiquetas"]:
                    salida[hilo] = tuple(r["etiquetas"])
                else:
                    salida.pop(hilo, None)
        return salida

    def etiquetar(self, hilo: str, etiquetas) -> tuple[str, ...]:
        """Le pone a un hilo estas etiquetas (todas: las que tenía y no vengan, se quitan). Vacío las quita."""
        limpias = normalizar_etiquetas(etiquetas)
        if limpias:
            self._actualizar("etiquetas", lambda d: d.__setitem__(hilo, list(limpias)), {})
        else:
            self._actualizar("etiquetas", lambda d: d.pop(hilo, None), {})
        return limpias

    # ── el padre de un hilo: del que cuelga en la barra (el proyecto, quien lo encargó) ───────────

    def padres(self) -> dict[str, str]:
        """hilo → su padre. El de un hilo de otra máquina lo dice su dueño."""
        salida = {h: p for h, p in self._leer("padres", {}).items() if isinstance(h, str) and isinstance(p, str) and p}
        for hilo, r in self.registro_ajeno().items():
            if "padre" in r:
                if r["padre"]:
                    salida[hilo] = r["padre"]
                else:
                    salida.pop(hilo, None)
        return salida

    def padres_efectivos(self) -> dict[str, str]:
        """hilo → del que cuelga, como lo dice `padre`: el que se le puso o, si no, el que lo abrió (abiertos_por),
        salvo los soltados. Es lo que publica el dueño en el registro: así la ventana de otra máquina que lo mira cuelga
        del mismo padre que aquí (antes viajaba solo el puesto a mano, y la del laptop quedaba sin padre)."""
        salida, sueltos = dict(self.padres()), self.sueltos()
        for hilo, r in self.abiertos_por().items():
            if hilo not in salida and hilo not in sueltos:
                salida[hilo] = str(r["por"])
        return salida

    def sueltos(self) -> set[str]:
        """Los hilos que no cuelgan del que los abrió: los que se soltaron a mano (`telar hilo padre ninguno`) y los que
        pueden ser el de su unidad (`de_unidad`). Uno de estos cuelga solo de un padre que se le ponga."""
        return {h for h, p in self._leer("padres", {}).items() if isinstance(h, str) and p == ""} | self.de_unidad()

    def de_unidad(self) -> set[str]:
        """Los hilos que pueden ser el de la unidad de su carpeta, como los cuenta telar.hilo_unidad sin mirar su padre:
        vinculados a una carpeta de la raíz que no es la de los agentes, sin rama propia, no efímeros y no de un agente
        residente. Un hilo de unidad es de primer nivel venga por
        donde venga (lo abra la persona, un agente con `telar mensaje proyecto:…` o un `--abrir`): quién lo abrió se sigue
        sabiendo (`abiertos_por`), pero no lo cuelga."""
        from telar import efimeros

        ramas, cuales, suyos = self.ramas(), efimeros.todos(self), self.de_agente()
        agentes = self.carpeta_agentes.strip().strip("/")

        def de_agentes(v: str) -> bool:
            return bool(agentes) and (v == agentes or v.startswith(agentes + "/"))

        return {h for h, v in self.vinculos().items()
                if v.strip() and not v.strip().startswith("/") and not de_agentes(v.strip().strip("/")) and h not in ramas
                and h not in suyos and not efimeros.es(cuales.get(h))}

    def padre(self, hilo: str) -> str:
        """Del que cuelga `hilo`: el que se le puso o, si no, el que lo abrió (abiertos_por), salvo que se haya
        soltado. "" si de ninguno."""
        if p := self.padres().get(hilo):
            return p
        return "" if hilo in self.sueltos() else str((self.abiertos_por().get(hilo) or {}).get("por") or "")

    def colgar(self, hilo: str, padre: str) -> None:
        """`hilo` pasa a colgar de `padre`. Vacío lo suelta, también del que lo abrió: queda anotado como suelto (un
        "" en padres.json), y quién lo abrió se sigue sabiendo. ValueError si haría un ciclo (padre de su propio
        padre)."""
        padre = padre.strip()
        if not padre:
            self._actualizar("padres", lambda d: d.__setitem__(hilo, ""), {})
            return
        if padre == hilo:
            raise ValueError("un hilo no cuelga de sí mismo")
        actuales, visto, x = self.padres(), set(), padre
        while x and x not in visto:
            if x == hilo:
                raise ValueError(f"«{padre}» cuelga de «{hilo}»: colgarlo debajo haría un círculo")
            visto.add(x)
            x = actuales.get(x, "")
        self._actualizar("padres", lambda d: d.__setitem__(hilo, padre), {})

    def hijos(self, padre: str) -> list[str]:
        """Los hilos que cuelgan de `padre` (los que se colgaron y los que abrió, menos los que se soltaron), en orden."""
        explicitos, sueltos = self.padres(), self.sueltos()
        abiertos = {h for h, r in self.abiertos_por().items()
                    if r.get("por") == padre and h not in explicitos and h not in sueltos}
        return sorted({h for h, p in explicitos.items() if p == padre} | abiertos)

    # ── las notas de cada hilo (telar.notas_hilo) ───────────────────────────────────

    def _migrar_notas(self) -> None:
        """Los `borradores.json` de antes (los próximos prompts de la persona) pasan a `notas-hilos.json` como notas suyas,
        sin perder ninguno: cada uno que no esté ya (por su id) va al final de su hilo, y el archivo viejo queda al lado
        como `borradores.json.migrado`. Se mira en cada lectura: un telar más viejo que siga corriendo y escriba el viejo
        no pierde lo suyo."""
        viejo = self.ruta("borradores")
        if not viejo.exists():
            return

        def cambio(d):
            try:
                antes = json.loads(viejo.read_text(encoding="utf-8") or "{}")
            except (OSError, json.JSONDecodeError):
                return  # roto o a medio escribir: se intenta en la próxima lectura
            if not isinstance(antes, dict):
                antes = {}
            for hilo, lista in antes.items():
                if not isinstance(hilo, str) or not isinstance(lista, list):
                    continue
                actuales = d.get(hilo) if isinstance(d.get(hilo), list) else []
                ids = {n.get("id") for n in actuales if isinstance(n, Mapping)}
                nuevas = [_nota_de_borrador(b) for b in lista if _es_nota(b) and b["id"] not in ids]
                if nuevas:
                    d[hilo] = [*actuales, *nuevas]
            try:
                os.replace(viejo, viejo.with_name(viejo.name + ".migrado"))
            except OSError:
                pass

        self._actualizar("notas_hilos", cambio, {})

    def _leer_notas(self) -> dict:
        self._migrar_notas()
        return self._leer("notas_hilos", {})

    def _actualizar_notas(self, cambio) -> dict:
        self._migrar_notas()
        return self._actualizar("notas_hilos", cambio, {})

    def notas(self, hilo: str) -> list[dict]:
        """Las notas de un hilo, en el orden en que se crearon: [{id, texto, autor, creado, editado, …}]. Las que no tienen
        forma de nota (un archivo escrito a mano) no se ven; las de antes, sin `autor` ni `editado`, salen como de la
        persona y editadas cuando se crearon (o con su `cambiado`)."""
        lista = self._leer_notas().get(hilo)
        return [_nota_leida(b) for b in lista if _es_nota(b)] if isinstance(lista, list) else []

    def todas_las_notas(self) -> dict[str, list[dict]]:
        """hilo → sus notas, solo los que tienen alguna."""
        salida = {}
        for hilo, lista in self._leer_notas().items():
            if isinstance(hilo, str) and isinstance(lista, list) and (buenas := [_nota_leida(b) for b in lista if _es_nota(b)]):
                salida[hilo] = buenas
        return salida

    def cuentas_notas(self) -> dict[str, dict[str, int]]:
        """hilo → {notas, nuevas}: cuántas tiene a la vista (sin las mandadas) y cuántas de un hilo o un agente no vio la
        persona. Las de aquí y, de un hilo de otra máquina, lo que publica su dueño (vale lo de allá: lo de aquí de uno que
        se llevó es una copia vieja; un telar de allá más viejo publica `borradores`)."""
        salida = {}
        for h, v in self.todas_las_notas().items():
            vivas = [n for n in v if not n.get("mandada")]
            if vivas:
                salida[h] = {"notas": len(vivas), "nuevas": sum(1 for n in vivas if n.get("nueva"))}
        for hilo, r in self.ajenos().items():
            n = r.get("notas", r.get("borradores"))
            nuevas = r.get("notas_nuevas")
            if isinstance(n, int) and not isinstance(n, bool) and n > 0:
                salida[hilo] = {"notas": n, "nuevas": nuevas if isinstance(nuevas, int) and not isinstance(nuevas, bool) and nuevas > 0 else 0}
            else:
                salida.pop(hilo, None)
        return salida

    def crear_nota(self, hilo: str, texto: str, autor: str = "persona", *, cuando: datetime | None = None) -> dict:
        """Una nota nueva, al final. La de un hilo o un agente queda `nueva` hasta que la persona la vea."""
        import secrets

        marca = (cuando or datetime.now()).isoformat(timespec="seconds")
        hecho: list[dict] = []

        def cambio(d):
            lista = [b for b in d.get(hilo, []) if _es_nota(b)] if isinstance(d.get(hilo), list) else []
            usados = {x["id"] for x in lista}
            nuevo = f"n{secrets.token_hex(3)}"
            while nuevo in usados:
                nuevo = f"n{secrets.token_hex(3)}"
            n = {"id": nuevo, "texto": texto, "autor": autor or "persona", "creado": marca, "editado": marca}
            if n["autor"] != "persona":
                n["nueva"] = True
            lista.append(n)
            d[hilo] = lista
            hecho.append(_nota_leida(n))

        self._actualizar_notas(cambio)
        return hecho[0]

    def editar_nota(self, hilo: str, id: str, texto: str, autor: str = "persona", *, cuando: datetime | None = None) -> dict:
        """Su texto nuevo, en su lugar (quién la escribió no cambia). Si la edita un hilo o un agente, vuelve a estar
        `nueva`. KeyError si el `id` no es de ese hilo (se borró en otra parte)."""
        marca = (cuando or datetime.now()).isoformat(timespec="seconds")
        hecho: list[dict] = []

        def cambio(d):
            lista = d.get(hilo) if isinstance(d.get(hilo), list) else []
            b = next((x for x in lista if _es_nota(x) and x["id"] == id), None)
            if b is None:
                raise KeyError(id)
            b.pop("cambiado", None)
            b.update(texto=texto, editado=marca)
            b.setdefault("autor", "persona")
            if (autor or "persona") != "persona":
                b["nueva"] = True
            hecho.append(_nota_leida(b))

        self._actualizar_notas(cambio)
        return hecho[0]

    def quitar_nota(self, hilo: str, id: str) -> dict | None:
        """La borra. Devuelve la que era, o None si ya no estaba."""
        quitado: list[dict] = []

        def cambio(d):
            lista = d.get(hilo)
            if not isinstance(lista, list):
                return
            for b in list(lista):
                if _es_nota(b) and b["id"] == id:
                    lista.remove(b)
                    quitado.append(_nota_leida(b))
            if not lista:
                d.pop(hilo, None)

        self._actualizar_notas(cambio)
        return quitado[0] if quitado else None

    def esperar_nota(self, hilo: str, id: str, como: str) -> dict:
        """Marca una nota para que salga como prompt cuando el agente termine su turno: `como` es `escribir` (dejarla en
        su entrada) o `enviar` (y apretar ⏎); "" le quita la espera. Devuelve la nota. KeyError si no está."""
        hecho: list[dict] = []

        def cambio(d):
            lista = d.get(hilo) if isinstance(d.get(hilo), list) else []
            b = next((x for x in lista if _es_nota(x) and x["id"] == id), None)
            if b is None:
                raise KeyError(id)
            if como:
                b["al_terminar"] = como
            else:
                b.pop("al_terminar", None)
            hecho.append(_nota_leida(b))

        self._actualizar_notas(cambio)
        return hecho[0]

    def marcar_mandada(self, hilo: str, id: str, como: str, *, antes: str | None, cuando: datetime | None = None,
                       tope: int = 30) -> dict | None:
        """La marca mandada como prompt ahora (`como`: `escrito` o `enviado`) y le quita la espera, si sigue como se la
        leyó (`antes`: su `mandada` de entonces): dos que la mandan a la vez no la escriben dos veces (el segundo recibe
        None). Quedan las `tope` mandadas más nuevas del hilo. Devuelve la nota como quedó; None si ya no está o otro la
        mandó."""
        marca = (cuando or datetime.now()).isoformat(timespec="seconds")
        hecho: list[dict] = []

        def cambio(d):
            lista = d.get(hilo) if isinstance(d.get(hilo), list) else []
            b = next((x for x in lista if _es_nota(x) and x["id"] == id), None)
            if b is None or (b.get("mandada") or None) != (antes or None):
                return
            b.pop("al_terminar", None)
            b.update(mandada=marca, como=como)
            hecho.append(_nota_leida(b))
            mandadas = sorted((x for x in lista if _es_nota(x) and x.get("mandada")), key=lambda x: str(x["mandada"]))
            for x in mandadas[:max(0, len(mandadas) - tope)]:
                lista.remove(x)

        self._actualizar_notas(cambio)
        return hecho[0] if hecho else None

    def desmarcar_mandada(self, hilo: str, id: str, nota: Mapping) -> None:
        """Una que se marcó mandada y no se pudo escribir: vuelve a como estaba (`nota`, la de antes), sin la espera."""

        def cambio(d):
            lista = d.get(hilo) if isinstance(d.get(hilo), list) else []
            b = next((x for x in lista if _es_nota(x) and x["id"] == id), None)
            if b is None:
                return
            for k in ("mandada", "como", "al_terminar"):
                b.pop(k, None)
            b.update({k: nota[k] for k in ("mandada", "como") if nota.get(k)})

        self._actualizar_notas(cambio)

    def primera_en_espera(self, hilo: str) -> dict | None:
        """La primera nota que espera el fin del turno, en el orden de la lista (None si no hay)."""
        return next((n for n in self.notas(hilo) if n.get("al_terminar")), None)

    def ver_notas(self, hilo: str) -> int:
        """La persona vio las notas de un hilo: las de un hilo o un agente dejan de ser `nuevas`. Cuántas lo eran."""
        vistas: list[int] = [0]

        def cambio(d):
            for b in d.get(hilo) if isinstance(d.get(hilo), list) else []:
                if _es_nota(b) and b.pop("nueva", None):
                    vistas[0] += 1

        if any(n.get("nueva") for n in self.notas(hilo)):
            self._actualizar_notas(cambio)
        return vistas[0]

    def poner_notas(self, hilo: str, lista: Iterable[Mapping]) -> list[dict]:
        """Reemplaza las notas de un hilo por estas (las que trae en la mudanza; las de un telar de antes, como
        borradores); vacío las quita. Las que no tienen forma de nota se descartan. Devuelve las que quedaron."""
        buenas = [_nota_leida(b) for b in lista if _es_nota(b)]
        self._actualizar_notas(lambda d: d.__setitem__(hilo, buenas) if buenas else d.pop(hilo, None))
        return buenas

    # ── la conversación sobre una cosa (telar.servicios.conversar) ──────────────

    def conversaciones(self) -> dict[str, dict]:
        """llave → {hilo, desde, sobre}: el hilo donde se conversa sobre cada cosa de la página (una lectura, una tarea,
        un proyecto), con su nombre de hoy (siguiendo los renombres). Solo las que tienen hilo."""
        salida = {}
        for llave, v in self._leer("conversaciones", {}).items():
            if isinstance(llave, str) and llave and isinstance(v, dict) and isinstance(v.get("hilo"), str) and v["hilo"]:
                salida[llave] = {**v, "hilo": self.nombre_actual(v["hilo"])}
        return salida

    def ligar_conversacion(self, llave: str, hilo: str, *, sobre: str = "", cuando: datetime | None = None) -> dict:
        """Liga la cosa `llave` al hilo `hilo` (reemplaza la que tuviera). Devuelve lo que quedó."""
        if not llave or not hilo:
            raise ErrorDeEstado("ligar una conversación pide la llave de la cosa y el hilo")
        valor = {"hilo": hilo, "desde": (cuando or datetime.now()).isoformat(timespec="seconds"), "sobre": sobre}
        self._actualizar("conversaciones", lambda d: d.__setitem__(llave, valor), {})
        return valor

    def soltar_conversacion(self, llave: str) -> bool:
        """La cosa `llave` queda sin conversación (la próxima abre otra). Devuelve si tenía."""
        estaba = []
        self._actualizar("conversaciones", lambda d: estaba.append(d.pop(llave, None) is not None), {})
        return bool(estaba and estaba[0])

    # ── qué hilo trabaja cada tarea (telar.trabajos) ─────────────────────────────

    def trabajos(self) -> dict[str, dict]:
        """tarea → {hilo, maquina, cuando, fin}, tal como se guardó (telar.trabajos.limpios lo revisa)."""
        datos = self._leer("trabajos", {})
        return dict(datos) if isinstance(datos, dict) else {}

    def poner_trabajos(self, nuevos: Mapping[str, dict], *, quitar: Iterable[str] = ()) -> None:
        def cambio(d):
            for k in quitar:
                d.pop(k, None)
            d.update({k: {c: v for c, v in t.items() if v} for k, t in nuevos.items()})

        self._actualizar("trabajos", cambio, {})

    # ── la rama propia de un hijo (telar.ramas) ─────────────────────────────────

    def ramas(self) -> dict[str, dict]:
        """hilo → su lugar: los hijos que trabajan en su worktree. Olvidar o archivar un hilo no lo borra: su rama
        puede tener trabajo sin fusionar (`telar hilo fusionar` o `descartar` lo borran)."""
        return {h: v for h, v in self._leer("ramas", {}).items() if isinstance(h, str) and isinstance(v, dict) and v.get("rama")}

    def anotar_rama(self, hilo: str, lugar: dict) -> None:
        self._actualizar("ramas", lambda d: d.__setitem__(hilo, dict(lugar)), {})

    def olvidar_rama(self, hilo: str) -> None:
        self._actualizar("ramas", lambda d: d.pop(hilo, None), {})

    # ── con qué esfuerzo arranca su agente ─────────────────────────────────────

    def esfuerzos(self) -> dict[str, str]:
        """hilo → el esfuerzo de su agente (`telar hilo hijo --esfuerzo`): lo usa cada lanzamiento, al abrirlo y al
        retomarlo. Sin esfuerzo anotado, el de siempre (el de la configuración del agente)."""
        return {h: v for h, v in self._leer("esfuerzos", {}).items() if isinstance(h, str) and isinstance(v, str) and v}

    def anotar_esfuerzo(self, hilo: str, esfuerzo: str) -> None:
        """El esfuerzo de su agente; "" lo olvida (vuelve al de siempre)."""
        self._actualizar("esfuerzos", lambda d: d.__setitem__(hilo, esfuerzo) if esfuerzo else d.pop(hilo, None), {})

    # ── los que duermen (telar.dormir) ──────────────────────────────────────────

    def dormidos(self) -> dict[str, dict]:
        """hilo → lo que se anotó al dormirlo (`desde`, `panel`, `conversacion`, la `atencion` que tenía y desde
        cuándo): los hilos de esta máquina cuyo agente se cerró por inactivo y cuya ventana sigue, esperando."""
        return {h: v for h, v in self._leer("dormidos", {}).items() if isinstance(h, str) and isinstance(v, dict)}

    def anotar_dormido(self, hilo: str, datos: dict) -> None:
        self._actualizar("dormidos", lambda d: d.__setitem__(hilo, dict(datos)), {})

    def olvidar_dormido(self, hilo: str) -> bool:
        """Lo saca de los que duermen. Devuelve si estaba."""
        estaba = []
        self._actualizar("dormidos", lambda d: estaba.append(d.pop(hilo, None) is not None), {})
        return bool(estaba and estaba[0])

    # ── de qué agente es un hilo ────────────────────────────────────────────────

    def de_agente(self) -> dict[str, str]:
        """hilo → la clave del agente del que es, para los hilos que abrió telar como de un agente."""
        return {h: c for h, c in self._leer("de_agente", {}).items() if isinstance(h, str) and isinstance(c, str) and c}

    def anotar_agente(self, hilo: str, clave: str) -> None:
        self._actualizar("de_agente", lambda d: d.__setitem__(hilo, clave), {})

    # ── quién abrió un hilo ─────────────────────────────────────────────────────

    def abiertos_por(self) -> dict[str, dict]:
        """hilo → {por, agente, cuando}: los hilos que abrió otro hilo (el de un agente), un periódico o una tarea sin
        proyecto (`es_un_hilo` los distingue), no la persona."""
        return {h: r for h, r in self._leer("abierto_por", {}).items() if isinstance(r, dict) and r.get("por")}

    def anotar_abierto_por(self, hilo: str, por: str, agente: str = "", *, de_nuevo: bool = False) -> None:
        """Anota quién abrió `hilo`, si no se sabía ya: abrirlo de nuevo (retomarlo) no cambia quién lo empezó, salvo
        `de_nuevo`."""
        r = {"por": por, "agente": agente, "cuando": datetime.now().isoformat(timespec="seconds")}
        self._actualizar("abierto_por", lambda d: d.__setitem__(hilo, r) if de_nuevo else d.setdefault(hilo, r), {})

    def archivar(self, hilo: str) -> None:
        def cambio(lista):
            if hilo not in lista:
                lista.append(hilo)

        self._actualizar("archivados", cambio, [])
        self._actualizar("archivados_en", lambda d: d.update({hilo: datetime.now().isoformat(timespec="seconds")}), {})

    def desarchivar(self, hilo: str) -> None:
        def cambio(lista):
            while hilo in lista:
                lista.remove(hilo)

        self._actualizar("archivados", cambio, [])
        self._actualizar("archivados_en", lambda d: d.pop(hilo, None), {})

    def archivado_en(self, hilo: str) -> datetime | None:
        """Cuándo se archivó, si se sabe (los archivados antes de que se anotara no tienen fecha)."""
        try:
            return datetime.fromisoformat(self._leer("archivados_en", {}).get(hilo, ""))
        except (ValueError, TypeError):
            return None

    # ── atención: el contrato con el agente ────────────────────────────────────

    def atenciones(self) -> dict[str, tuple[Atencion, datetime | None]]:
        salida: dict[str, tuple[Atencion, datetime | None]] = {}
        for hilo, cuerpo in self._leer("atencion", {}).items():
            if not isinstance(cuerpo, dict):
                continue
            try:
                atencion = Atencion(cuerpo.get("atencion", "ninguna"))
            except ValueError:
                atencion = Atencion.NINGUNA
            salida[hilo] = (atencion, _fecha(cuerpo.get("desde")))
        return salida

    def atencion(self, hilo: str) -> Atencion:
        return self.atenciones().get(hilo, (Atencion.NINGUNA, None))[0]

    def vivos_vistos(self) -> dict[str, datetime]:
        """hilo → la última vez que el nodo de esta máquina lo vio vivo. Si tmux se cae, dice cuáles
        estaban corriendo, para retomarlos de una vez (`telar hilo caidos`)."""
        return {h: f for h, v in self._leer("vivos", {}).items() if (f := _fecha(v))}

    def anotar_vivos(self, nombres, cuando: datetime | None = None) -> None:
        marca = (cuando or datetime.now()).isoformat(timespec="seconds")
        self._actualizar("vivos", lambda d: d.update({n: marca for n in nombres}), {})

    def actividades(self) -> dict[str, datetime]:
        """hilo → la última vez que su agente empezó a trabajar (un prompt, un encargo)."""
        return {h: f for h, v in self._leer("actividad", {}).items() if (f := _fecha(v))}

    def anotar_actividad(self, hilo: str, cuando: datetime | None = None) -> None:
        """La última modificación de un hilo: cuándo se le pidió algo a su agente. Mirarlo no cuenta
        (eso es `visto`), ni que el agente termine: es la hora que la barra muestra y ordena."""
        marca = (cuando or datetime.now()).isoformat(timespec="seconds")
        self._actualizar("actividad", lambda d: d.__setitem__(hilo, marca), {})

    def anotar_atencion(self, hilo: str, atencion: Atencion, cuando: datetime | None = None) -> None:
        """Deja dicho en qué anda el agente de un hilo. `ninguna` borra la anotación. Pasar a
        `trabajando` es que se le pidió algo: también es su última actividad."""
        marca = (cuando or datetime.now()).isoformat(timespec="seconds")
        if atencion == Atencion.TRABAJANDO:
            self.anotar_actividad(hilo, cuando)
        if atencion == Atencion.NINGUNA:
            self._actualizar("atencion", lambda d: d.pop(hilo, None), {})
            return
        cuerpo = {"atencion": atencion.value, "desde": marca}
        self._actualizar("atencion", lambda d: d.__setitem__(hilo, cuerpo), {})

    # ── lo escrito sin mandar ──────────────────────────────────────────────────

    def escritos(self) -> dict[str, datetime]:
        """hilo → desde cuándo tiene algo escrito y sin mandar en su ventana (telar.bandeja.mirar)."""
        return {h: f for h, v in self._leer("escritos", {}).items() if (f := _fecha(v))}

    def anotar_escritos(self, escritos: Mapping[str, datetime]) -> None:
        """Los que hay ahora, todos: los demás se olvidan."""
        def cambio(d):
            d.clear()
            d.update({h: f.isoformat(timespec="seconds") for h, f in escritos.items()})

        self._actualizar("escritos", cambio, {})

    # ── la espera: qué pidió el agente, si lo dijo ─────────────────────────────

    def anotar_espera(self, hilo: str, pide: str, clase: str = "", cuando: datetime | None = None) -> None:
        """Lo que el agente de un hilo dijo al pedirle algo a la persona («Claude needs your permission to use
        Bash»), para `permiso:<hilo>`. Una por hilo: la siguiente la reemplaza. No es la atención: esa la
        escribe quien avisa (el gancho, el mod), y esto solo lo sabe el gancho que trae el texto."""
        # en una línea y sin caracteres de control: se muestra en una terminal, y un ESC podría tapar lo de al lado
        cuerpo = {"pide": visible(" ".join(pide.split()))[:TOPE_PIDE], "clase": clase,
                  "cuando": (cuando or datetime.now()).replace(tzinfo=None).isoformat(timespec="seconds")}
        self._actualizar("esperas", lambda d: d.__setitem__(hilo, cuerpo), {})

    def espera(self, hilo: str) -> dict | None:
        """La espera de ahora de un hilo: {desde, pide, clase}, o None si su agente no está esperando.

        `pide` y `clase` van solo si lo anotado es de esta espera y no de una anterior: anotado desde poco antes
        de que empezara (`ESPERA_HOLGURA`; el gancho y el mod avisan casi a la vez, en cualquier orden) en
        adelante. Si no, van vacíos: se sabe que espera, no qué. Tampoco van si la espera no dice desde cuándo
        (un atencion.json viejo o escrito a mano): no hay cómo saber si lo anotado es de ella."""
        atencion, desde = self.atenciones().get(hilo, (Atencion.NINGUNA, None))
        if atencion is not Atencion.ESPERA:
            return None
        salida = {"desde": desde, "pide": "", "clase": ""}
        cuerpo = self._leer("esperas", {}).get(hilo)
        cuando = _fecha(cuerpo.get("cuando")) if isinstance(cuerpo, dict) else None
        if cuando and desde and cuando.replace(tzinfo=None) >= desde.replace(tzinfo=None) - timedelta(seconds=ESPERA_HOLGURA):
            salida.update(pide=str(cuerpo.get("pide") or ""), clase=str(cuerpo.get("clase") or ""))
        return salida

    # ── sesiones de agente, y en qué panel corre cada una ──────────────────────

    def sesiones(self) -> dict[str, tuple[str, ...]]:
        """hilo → conversaciones, la principal primero. Acepta `"x"` y `["x", …]`."""
        salida: dict[str, tuple[str, ...]] = {}
        for hilo, valor in self._leer("sesiones", {}).items():
            if hilo.startswith("_"):
                continue
            ids = _ids(valor)
            if ids:
                salida[hilo] = ids
        # la principal de un hilo de otra máquina es la que publica su dueño (ver `registro_ajeno`); las
        # anteriores que se sabían aquí siguen detrás, como las de cualquier hilo
        for hilo, r in self.registro_ajeno().items():
            if "conversacion" not in r:
                continue
            if r["conversacion"]:
                salida[hilo] = (r["conversacion"], *(s for s in salida.get(hilo, ()) if s != r["conversacion"]))
            else:
                salida.pop(hilo, None)
        return salida

    def hilo_de(self, sesion: str) -> str:
        """En qué hilo vive una conversación. Vacío si no está anotada.

        Lo usa quien recibe un aviso del agente y solo conoce el id de la sesión.
        """
        for hilo, ids in self.sesiones().items():
            if sesion in ids:
                return hilo
        return ""

    def paneles(self) -> dict[str, str]:
        """panel del multiplexor → conversación que corre ahí ahora.

        Un panel corre una conversación a la vez. Este mapa es lo único que permite
        darse cuenta de que la de antes se fue (un `/clear`, o salir y abrir otra):
        sin él, un hilo acumula conversaciones muertas y `retomar` abre la
        equivocada.
        """
        return {
            str(panel): str(sesion)
            for panel, sesion in self._leer("paneles", {}).items()
            if not str(panel).startswith("_") and sesion
        }

    def anotar_sesion(
        self,
        hilo: str,
        sesion: str,
        *,
        panel: str = "",
        principal: bool = True,
        revivir: bool = True,
    ) -> tuple[str, ...]:
        """Anota que una conversación vive en un hilo. Devuelve las del hilo.

        Se llama cuando el agente arranca, no cuando se necesita. Tres reglas, que
        son las que hacen que el mapa no mienta:

        1. una conversación vive en UN hilo: entra aquí y sale de donde estuviera;
        2. un panel corre UNA conversación: la que corría antes en este panel, si no
           quedó viva en otro, sale de su hilo (para eso está `paneles.json`);
        3. `revivir`: si el hilo estaba archivado, que su agente vuelva lo desarchiva.

        Sin `panel` se aplican la 1 y la 3: es lo que se puede saber sin él.
        """
        if not sesion:
            raise ErrorDeEstado("anotar_sesion: hace falta el id de la conversación")
        with self.bajo_candado():
            paneles = self.paneles()
            previa = paneles.get(panel) if panel else ""
            # ¿la de antes quedó viva en otro panel? si no, ya no está en ninguna parte
            huerfana = bool(previa) and previa != sesion and not any(
                s == previa for p, s in paneles.items() if p != panel
            )
            fuera = {sesion} | ({previa} if huerfana else set())

            def cambio(d):
                # primero sale de todas partes (de aquí también), después entra aquí
                for donde in list(d):
                    if donde.startswith("_"):
                        continue
                    ids = [i for i in _ids(d[donde]) if i not in fuera]
                    if ids:
                        d[donde] = ids
                    else:
                        d.pop(donde)
                aqui = list(d.get(hilo) or [])
                d[hilo] = [sesion] + aqui if principal else aqui + [sesion]

            quedan = self._actualizar("sesiones", cambio, {})

            if panel:

                def cambio_panel(d):
                    # esta conversación corre aquí y en ningún otro panel
                    for otro in [p for p, s in list(d.items()) if s == sesion and p != panel]:
                        d.pop(otro)
                    d[panel] = sesion

                self._actualizar("paneles", cambio_panel, {})

            if revivir:
                self.desarchivar(hilo)
        return _ids(quedan.get(hilo))

    def olvidar_sesion(self, sesion: str) -> None:
        """Saca una conversación de todos lados. Se llama cuando la sesión termina."""
        with self.bajo_candado():

            def cambio(d):
                for hilo in list(d):
                    if hilo.startswith("_"):
                        continue
                    ids = [i for i in _ids(d[hilo]) if i != sesion]
                    if ids:
                        d[hilo] = ids
                    else:
                        d.pop(hilo)

            self._actualizar("sesiones", cambio, {})

            def cambio_panel(d):
                for panel in [p for p, s in list(d.items()) if s == sesion]:
                    d.pop(panel)

            self._actualizar("paneles", cambio_panel, {})

    # ── foco y tiempo ──────────────────────────────────────────────────────────

    def ultima_marca(self) -> Marca | None:
        """La última línea del registro. (Para «cuándo tuvo el foco cada hilo», la
        función pura `ultimo_foco(marcas)`.)"""
        marcas = self.marcas()
        return marcas[-1] if marcas else None

    def marcar(self, hilo: str, cuando: datetime | None = None) -> bool:
        """Anota que el foco pasó a `hilo`. Devuelve si hubo cambio que anotar.

        Se llama todo el tiempo (una barra, un gancho del multiplexor): anotar el
        mismo hilo dos veces seguidas solo engorda el log sin decir nada nuevo, y le
        quitaría el recorte de encima al intervalo que ya estaba abierto.
        """
        ultimo = self.ultima_marca()
        if ultimo is not None and ultimo.hilo == hilo:
            return False
        self.preparar()
        linea = f"{(cuando or datetime.now()).isoformat(timespec='seconds')}\t{hilo}\n"
        try:
            with open(self.ruta(FOCO), "a", encoding="utf-8") as fh:
                fh.write(linea)
        except OSError as e:
            raise ErrorDeEstado(f"{self.ruta(FOCO)}: no se pudo escribir: {e}") from e
        cambios.anotar(self.carpeta, "hilos", direccion_de("hilo", hilo), "foco")
        return True

    def marcas(self) -> list[Marca]:
        """Todo el registro de foco, parseado. El cálculo es de las funciones puras."""
        ruta = self.ruta(FOCO)
        if not ruta.exists():
            return []
        try:
            texto = ruta.read_text(encoding="utf-8", errors="replace")
        except OSError as e:
            raise ErrorDeEstado(f"{ruta}: no se pudo leer: {e}") from e
        return marcas_desde(texto.splitlines())

    def intervalos(self, tope: float, *, ahora: datetime | None = None):
        """(inicio, hilo, segundos) por cada intervalo entre marcas, ya recortado.

        Nadie avisa «me fui del computador»: un intervalo sin cambio de foco se
        recorta a `tope` segundos. Sin eso, salir a almorzar le regala dos horas al
        hilo que quedó arriba. El tope sale de `intervalos.foco_maximo`.
        """
        return intervalos_de(self.marcas(), tope, ahora=ahora)

    def tiempos(
        self,
        desde: date,
        hasta: date,
        tope: float,
        *,
        ahora: datetime | None = None,
    ) -> tuple[dict[str, float], dict[str, dict[str, float]]]:
        """Segundos por hilo y por día, entre dos fechas inclusive."""
        marcas = self.marcas()
        por_hilo = tiempo_por_hilo(marcas, tope, desde=desde, hasta=hasta, ahora=ahora)
        por_dia = tiempo_por_dia(marcas, tope, desde=desde, hasta=hasta, ahora=ahora)
        return por_hilo, {d.isoformat(): v for d, v in por_dia.items()}

    def hoy(self, tope: float, *, dia: date | None = None) -> dict[str, float]:
        dia = dia or date.today()
        return self.tiempos(dia, dia, tope)[0]

    def vistos(self) -> dict[str, datetime]:
        """Última vez que cada hilo estuvo a la vista: con el foco en el multiplexor (las marcas de `telar tiempo
        marcar`), o abierto en la página (`anotar_visto`, al abrir y al cerrar su terminal). Lo más nuevo de los dos."""
        return self._vistos(self.marcas())

    def _vistos(self, marcas: Sequence[Marca]) -> dict[str, datetime]:
        visto = ultimo_foco(marcas)
        for hilo, valor in self._leer("vistos", {}).items():
            if (f := _fecha(valor)) and mas_nuevo(visto.get(hilo), f) is f:
                visto[hilo] = f
        return visto

    def anotar_visto(self, hilo: str, cuando: datetime | None = None) -> None:
        """Anota que la persona tiene `hilo` a la vista ahora (la página lo muestra). No es una marca de foco: no
        cuenta tiempo, solo dice desde cuándo lo que terminó ya se vio."""
        marca = (cuando or datetime.now()).isoformat(timespec="seconds")
        self._actualizar("vistos", lambda d: d.update({hilo: marca}), {})

    # ── el orden de la lista ───────────────────────────────────────────────────

    def orden(self) -> Orden:
        """El criterio elegido. Sin archivo, o con una palabra que no se entiende, el
        del multiplexor: un archivo raro no es motivo para no dibujar la lista."""
        ruta = self.carpeta / ORDEN
        try:
            crudo = ruta.read_text(encoding="utf-8").strip()
        except FileNotFoundError:
            return Orden.MUX
        except OSError as e:
            raise ErrorDeEstado(f"{ruta}: no se pudo leer: {e}") from e
        try:
            return Orden(crudo)
        except ValueError:
            return Orden.MUX

    def ordenar_por(self, criterio: Orden | str) -> Orden:
        """Deja escrito el criterio. Es una palabra suelta a propósito: se cambia con
        `echo alfa > orden` y quien dibuja lo relee al instante."""
        elegido = Orden(criterio)
        self.preparar()
        ruta = self.carpeta / ORDEN
        with _candado(ruta.with_suffix(".lock")):
            try:
                ruta.write_text(elegido.value + "\n", encoding="utf-8")
            except OSError as e:
                raise ErrorDeEstado(f"{ruta}: no se pudo escribir: {e}") from e
        cambios.anotar(self.carpeta, "hilos", "", "orden")
        return elegido

    # ── todo de una vez ────────────────────────────────────────────────────────

    def foto(self, *, tope: float, dia: date | None = None) -> dict[str, object]:
        """Todo el estado leído de una vez, listo para `vestir(hilos, **foto)`.

        Leído de una vez y bajo candado para que nadie dibuje media lista de antes y
        media de después. Lo que sale de aquí ya no toca el disco.
        """
        with self.bajo_candado():
            marcas = self.marcas()
            return {
                "vinculos": self.vinculos(),
                "prioridades": self.prioridades(),
                "archivados": self.archivados(),
                "publicos": self.publicos(),
                "etiquetas": self.etiquetas(),
                "padres": self.padres(),
                "atenciones": {h: a for h, (a, _) in self.atenciones().items()},
                "sesiones": self.sesiones(),
                "tiempos": tiempo_por_hilo(
                    marcas, tope, desde=dia or date.today(), hasta=dia or date.today()
                ),
                "vistos": self._vistos(marcas),
                "remotos": self.remotos(),
            }

    # ── renombrar y olvidar ────────────────────────────────────────────────────

    def ids(self) -> dict[str, str]:
        """id del multiplexor → nombre que tenía la última vez que se lo vio.

        `_huella` no es un id: identifica la encarnación de la sesión (ver `reconciliar`).
        """
        return {
            k: str(v)
            for k, v in self._leer("ids", {}).items()
            if isinstance(v, str) and k != "_huella"
        }

    def reconciliar(self, hilos: Iterable[Hilo], huella: str = "") -> list[tuple[str, str]]:
        """Sigue los renombres del multiplexor para que el estado no se quede huérfano.

        El estado se guarda por NOMBRE, que es lo único que sobrevive a cerrar la sesión;
        pero el nombre lo cambia cualquiera con dos teclas (`prefix ,` en tmux), y entonces
        el vínculo, la prioridad y la atención se quedaban colgando del nombre viejo, que
        además aparecía como un hilo fantasma. El id del multiplexor (`@3` en tmux) sí es
        estable mientras la sesión vive: recordarlo permite ver el
        renombre y mover el estado detrás. Devuelve los cambios que hizo.
        """
        vistos = {h.id: h.nombre for h in hilos if h.id and h.nombre and h.id != h.nombre}
        if not vistos:
            return []
        guardado = self._leer("ids", {})
        antes = {k: str(v) for k, v in guardado.items() if isinstance(v, str) and k != "_huella"}
        anterior = guardado.get("_huella", "")
        if huella and anterior and huella != anterior:
            # otra encarnación de la sesión: los ids se reciclaron y no dicen nada.
            # Sin esto, el @0 de la sesión de hoy se leía como el @0 de la de ayer y el
            # estado se mudaba a un tab que no tenía nada que ver.
            antes = {}
        cambios: list[tuple[str, str]] = []
        for ident, nombre in vistos.items():
            viejo = antes.get(ident)
            if viejo and viejo != nombre and self.conoce(viejo):
                self.renombrar(viejo, nombre, fusionar=True)
                cambios.append((viejo, nombre))
        nuevo = {**antes, **vistos}
        if huella:
            nuevo["_huella"] = huella
        if nuevo != guardado:
            self._escribir("ids", nuevo)
        return cambios

    def conoce(self, hilo: str) -> bool:
        """¿El estado guarda algo de este hilo? (vínculo, prioridad, archivo o atención)"""
        return (
            hilo in self.vinculos()
            or hilo in self.prioridades()
            or hilo in self.archivados()
            or hilo in self.atenciones()
            or bool(self.sesiones().get(hilo))
        )

    def renombrar(self, viejo: str, nuevo: str, *, fusionar: bool = False) -> None:
        """Mueve todo lo que sabe de `viejo` a `nuevo`.

        El registro de foco NO se reescribe: es historia, y reescribir historia para
        que cuadre un total es peor que un total repartido en dos nombres. El tiempo
        anterior al cambio queda con el nombre anterior, y `telar tiempo` lo muestra
        así.
        """
        if viejo == nuevo:
            return
        if not nuevo:
            raise ErrorDeEstado("renombrar: el nombre nuevo no puede ser vacío")

        def mover(d):
            if viejo not in d:
                return
            valor = d.pop(viejo)
            if nuevo not in d or not fusionar:
                d[nuevo] = valor

        def mover_sesiones(d):
            if viejo not in d:
                return
            valor = list(_ids(d.pop(viejo)))
            actuales = list(_ids(d.get(nuevo)))
            d[nuevo] = actuales + [s for s in valor if s not in actuales] if fusionar else valor

        def mover_archivados(lista):
            if viejo not in lista:
                return
            while viejo in lista:
                lista.remove(viejo)
            if nuevo not in lista:
                lista.append(nuevo)

        # los cinco archivos de una sola vez: a medio camino, el hilo tendría el
        # vínculo con un nombre y la prioridad con el otro. `paneles.json` no se toca:
        # está indexado por panel, no por hilo, así que un renombre no lo alcanza.
        # (las notas de antes, en borradores.json, primero a su archivo de hoy: el renombre las lleva desde ahí)
        self._migrar_notas()
        with self.bajo_candado():
            for nombre in ("vinculos", "prioridades", "atencion", "esperas", "escritos", "actividad", "vivos", "remotos",
                           "de_agente", "abierto_por", "etiquetas", "ramas", "esfuerzos", "dormidos", "notas_hilos", "efimeros",
                           "vinculos_solos"):
                self._actualizar(nombre, mover, {})
            self._actualizar("sesiones", mover_sesiones, {})
            # el padre: su propia entrada, y la de sus hijos, que lo nombran
            def mover_padres(d):
                mover(d)
                for k, v in list(d.items()):
                    if v == viejo:
                        d[k] = nuevo

            self._actualizar("padres", mover_padres, {})
            self._actualizar("archivados", mover_archivados, [])
            self._actualizar("publicos", mover_archivados, [])

            # las cosas que conversan en él (la llave es la cosa, no el hilo): al nombre nuevo
            def mover_conversaciones(d):
                for v in d.values():
                    if isinstance(v, dict) and v.get("hilo") == viejo:
                        v["hilo"] = nuevo

            self._actualizar("conversaciones", mover_conversaciones, {})
            if self.trabajos():
                self._actualizar("trabajos", mover_conversaciones, {})

            # el agente que ya corría en el hilo heredó `$TELAR_HILO` con el nombre viejo y un proceso
            # vivo no lo cambia: sus ganchos seguirían escribiendo en un hilo fantasma. El alias los
            # lleva al nuevo (ver `nombre_actual`). Volver al nombre de antes deshace el alias
            def anotar_alias(d):
                d.pop(nuevo, None)
                d[viejo] = nuevo

            self._actualizar("alias", anotar_alias, {})

    def nombre_actual(self, nombre: str) -> str:
        """El nombre que tiene hoy un hilo que alguna vez se llamó `nombre` (siguiendo los renombres).

        Solo si ese nombre ya no es de nadie: un hilo nuevo que reusa un nombre viejo, con su vínculo o
        su conversación anotada, es ese hilo y no el renombrado."""
        alias = self._leer("alias", {})
        if not isinstance(alias, dict) or nombre not in alias:
            return nombre
        if nombre in self._leer("vinculos", {}) or nombre in self._leer("sesiones", {}):
            return nombre
        visto, actual = {nombre}, nombre
        while actual in alias and isinstance(alias[actual], str) and alias[actual] not in visto:
            actual = alias[actual]
            visto.add(actual)
        return actual

    def olvidar(self, hilo: str) -> None:
        """Borra todo lo que telar sabía de un hilo, menos el registro de foco.

        El tiempo que se trabajó ahí ya se trabajó: un informe de la semana pasada no
        debería cambiar porque se cerró un tab.
        """
        with self.bajo_candado():
            for nombre in ("vinculos", "prioridades", "atencion", "esperas", "escritos", "sesiones", "remotos", "de_agente",
                           "abierto_por", "etiquetas", "padres", "esfuerzos", "dormidos", "efimeros", "vinculos_solos"):
                self._actualizar(nombre, lambda d: d.pop(hilo, None), {})
            self.desarchivar(hilo)
            self.privar(hilo)


def mas_nuevo(a: datetime | None, b: datetime | None) -> datetime | None:
    """La más nueva de dos fechas (una puede faltar); con y sin zona, se comparan como hora local."""
    if a is None or b is None:
        return a or b
    sin = lambda d: d.astimezone().replace(tzinfo=None) if d.tzinfo else d  # noqa: E731
    return a if sin(a) >= sin(b) else b


def _fecha(valor: object) -> datetime | None:
    if not isinstance(valor, str) or not valor:
        return None
    try:
        return datetime.fromisoformat(valor)
    except ValueError:
        return None


def _es_nota(b: object) -> bool:
    """Si tiene la forma de una nota (o de un borrador de antes): un id y un texto."""
    return isinstance(b, Mapping) and isinstance(b.get("id"), str) and bool(b["id"]) and isinstance(b.get("texto"), str)


def _nota_leida(b: Mapping) -> dict:
    """Una nota con sus campos de siempre: la de antes (un borrador: sin `autor`, con `cambiado`) sale como de la persona y
    editada cuando se cambió."""
    n = dict(b)
    cambiado = n.pop("cambiado", None)
    if not isinstance(n.get("autor"), str) or not n["autor"]:
        n["autor"] = "persona"
    if not isinstance(n.get("creado"), str):
        n["creado"] = ""
    if not isinstance(n.get("editado"), str) or not n["editado"]:
        n["editado"] = cambiado if isinstance(cambiado, str) and cambiado else n["creado"]
    return n


def _nota_de_borrador(b: Mapping) -> dict:
    """Un borrador de `borradores.json` como nota: de la persona, con lo que tenía."""
    return _nota_leida({**b, "autor": "persona"})


def _ids(valor: object) -> tuple[str, ...]:
    """Acepta `"x"` y `["x", "y"]`, devuelve siempre una tupla. Se escribe lista."""
    if isinstance(valor, str):
        return (valor,) if valor else ()
    if isinstance(valor, (list, tuple)):
        return tuple(str(v) for v in valor if v)
    return ()


def abrir(config: Config) -> Estado:
    """El estado que declara la configuración. No toca el disco hasta que se escribe."""
    return Estado(config.estado, str(getattr(config, "agentes_carpeta", "") or ""))
