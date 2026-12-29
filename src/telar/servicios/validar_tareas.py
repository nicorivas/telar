"""Revisar las tareas que viven junto a lo suyo (telar.tareas_de_carpeta), sin tocar nada: qué le falta a cada una y qué no
calza. Lo usa `telar tareas validar`.

    from telar.servicios import validar_tareas
    r = validar_tareas.validar(ctx, "proyectos/faro")    # Validacion: las carpetas, cuántas tareas, los hallazgos

Las seis comprobaciones, con el número que lleva cada hallazgo:

    1  los campos obligatorios, y que exista cada ruta de `sobre` (y que la primera sea la de esta carpeta)
    2  que `estado` y `quien_la_tiene` sean una de las filas que hay (telar.tipos.validar)
    3  que `espera` y `impedimento` estén cuando la fila los pide, bien escritos
    4  que una cerrada diga cuándo, y por qué si no se hizo
    5  que cada abierta esté en el índice del README de su carpeta, y nada más (un README sin «## Pendientes» no lleva
       índice: no se le exige)
    6  que exista toda dirección `tarea:` y `pregunta:` que nombra

Lo que no se pudo comprobar desde aquí (las tareas de una máquina que no contesta) no es un hallazgo: va en `sin_comprobar`.
Una decisión que no está entre las de aquí tampoco: puede vivir en otro repositorio, y la tarea que la espera es válida
(la convención lo dice así). Va en `avisos`, que no cambia el código de salida, igual que una
de cadencia que no dice de qué evento o hito cuelga. Tampoco lo cambian las casillas abiertas de los README y los HANDOFF que
no enlazan a una tarea (`casillas`): donde las tareas tienen su archivo, una casilla no es una. `tarea:T672` existe si una tarea se llamaba
así antes de mudarse (`antes`).
"""

from __future__ import annotations

import re
from datetime import date
from pathlib import Path

from pydantic import BaseModel, Field

from telar import tareas_de_carpeta as mod
from telar.servicios import ErrorDeServicio
from telar.tipos import tarea as tipo
from telar.tipos import validar as reglas

#: lo que mira cada comprobación, en una frase
COMPROBACIONES = {1: "campos obligatorios y rutas de `sobre`", 2: "quién la tiene y en qué estado", 3: "a quién espera, o qué lo impide",
                  4: "cómo se cerró", 5: "el índice del README", 6: "las direcciones que nombra"}

#: hasta dónde se muestra el texto de una casilla
LARGO = 80

_NOMBRADA = re.compile(r"(?<![\w/@.-])(tarea|pregunta):([^\s`'\"<>()\[\]{},;]+)")


class Hallazgo(BaseModel):
    #: el archivo, desde la raíz de telar; en la comprobación 5, el README si el que sobra es su línea
    archivo: str
    id: str = ""
    comprobacion: int
    motivo: str


class Casilla(BaseModel):
    #: el documento, desde la raíz de telar, y en qué línea (desde 1)
    archivo: str
    linea: int
    #: lo que dice, cortado a `LARGO`
    texto: str


class CasillasDeCarpeta(BaseModel):
    """Las casillas abiertas de los documentos de una carpeta que no enlazan a una tarea."""

    carpeta: str
    cuantas: int
    lista: list[Casilla]


class Validacion(BaseModel):
    carpetas: list[str] = Field(default_factory=list)
    #: cuántas tareas se leyeron, abiertas y cerradas
    revisadas: int = 0
    hallazgos: list[Hallazgo] = Field(default_factory=list)
    #: lo que conviene mirar y no está mal: una decisión que no se encuentra aquí, una de cadencia sin su evento
    avisos: list[Hallazgo] = Field(default_factory=list)
    #: las casillas abiertas que no enlazan a una tarea, por carpeta (también de las que todavía no tienen `tareas/`)
    casillas: list[CasillasDeCarpeta] = Field(default_factory=list)
    sin_comprobar: list[str] = Field(default_factory=list)


def _candidatas(ctx, carpeta: str) -> list[Path]:
    """Las que puede nombrar `carpeta`: desde donde se está, como en git, o desde la raíz de telar, como se escribe un
    proyecto."""
    p = Path(carpeta).expanduser()
    return [x.resolve() for x in dict.fromkeys([p, Path(ctx.config.raiz).expanduser() / p]) if x.is_dir()]


def _elegidos(ctx, carpeta: str) -> list:
    """Las carpetas de tareas que nombra `carpeta`: ella misma, la suya (`<carpeta>/tareas`), o las que tiene adentro."""
    lugares, fallas = mod.lugares(ctx.config)
    if not carpeta:
        if fallas:
            raise ErrorDeServicio("; ".join(fallas), 422)
        if not lugares:
            raise ErrorDeServicio(f"ningún repositorio declara dónde están sus tareas ({mod.DECLARACION})", 404)
        return lugares
    candidatas = _candidatas(ctx, carpeta)
    if not candidatas:
        raise ErrorDeServicio(f"no hay una carpeta «{carpeta}»", 404)
    for donde in candidatas:
        if (suyos := [x for x in lugares if x.ruta == donde or x.ruta.is_relative_to(donde)]):
            return suyos
    lugar, porque = mod.lugar_de(ctx.config, candidatas[-1])
    raise ErrorDeServicio(porque if lugar is None else f"{lugar.relativa or lugar.repo} no tiene tareas todavía", 404)


def _documentos(d, donde: Path) -> list[Path]:
    """Los documentos de esa declaración que toca `donde`: una carpeta que tiene al repositorio, una de él (con lo de
    adentro) o una de tareas (los de la suya)."""
    if d.raiz.is_relative_to(donde):
        return mod.documentos(d, d.raiz)
    if not donde.is_relative_to(d.raiz):
        return []
    # una de otro repositorio, que está adentro de este, no es de él
    if any((x / ".git").exists() for x in (donde, *donde.parents) if x != d.raiz and x.is_relative_to(d.raiz)):
        return []
    if donde.name == d.nombre_para(donde.parent.relative_to(d.raiz).as_posix()):
        return mod.documentos(d, donde.parent, hondo=False)
    return mod.documentos(d, donde)


def casillas(ctx, carpeta: str = "") -> list[CasillasDeCarpeta]:
    """Las casillas abiertas que no enlazan a una tarea (telar.tareas_de_carpeta.casillas_sueltas), en los README y los
    HANDOFF de esa carpeta y de las que tiene adentro; sin decirla, en los de todos los repositorios que declaran sus
    tareas. En uno que no las declara, una casilla es un pendiente, y no se dice nada."""
    from telar.servicios.tipos import _desde_la_raiz

    declaraciones = mod.declaraciones(ctx.config)[0]
    documentos: list = []
    for donde in _candidatas(ctx, carpeta) if carpeta else [None]:
        documentos = [(d, x) for d in declaraciones for x in (_documentos(d, donde) if donde else mod.documentos(d, d.raiz))]
        if documentos:
            break
    por_carpeta: dict[str, list[Casilla]] = {}
    for d, x in documentos:
        nombre = d.nombre_para(x.parent.relative_to(d.raiz).as_posix())
        for n, texto in mod.casillas_sueltas(x, nombre):
            por_carpeta.setdefault(_desde_la_raiz(ctx.config, x.parent), []).append(Casilla(
                archivo=_desde_la_raiz(ctx.config, x), linea=n, texto=texto if len(texto) <= LARGO else texto[:LARGO - 1].rstrip() + "…"))
    return [CasillasDeCarpeta(carpeta=c, cuantas=len(xs), lista=xs) for c, xs in sorted(por_carpeta.items())]


def validar(ctx, carpeta: str = "") -> Validacion:
    """Revisa las tareas de esa carpeta (sin decirla, las de todas las que se declaran). No escribe nada."""
    from telar.herencia import DeSuUnidad
    from telar.servicios.tipos import _desde_la_raiz, con_su_dueno, quien_es

    try:
        lugares = _elegidos(ctx, carpeta)
    except ErrorDeServicio as e:
        # una carpeta que todavía no tiene `tareas/` puede tener las casillas que faltan por pasar
        if e.codigo != 404 or not (sueltas := casillas(ctx, carpeta)):
            raise
        return Validacion(casillas=sueltas)
    r = Validacion(carpetas=[_desde_la_raiz(ctx.config, x.ruta) for x in lugares], casillas=casillas(ctx, carpeta))
    existe = _Existe(ctx, r.sin_comprobar)
    h = DeSuUnidad(ctx)
    for lugar in lugares:
        ind, es = mod.indice(ctx.config, lugar), quien_es(ctx, lugar.raiz)
        tareas = [t for t, _ in ind.consultar()]
        ajenos = ind.carpeta.que_no_se_leen()
        r.revisadas += len(tareas) + len(ind.fallas) + len(ajenos)

        def anotar(id: str, n: int, motivo: str, archivo: Path | None = None, *, aviso: bool = False) -> None:
            (r.avisos if aviso else r.hallazgos).append(Hallazgo(
                archivo=_desde_la_raiz(ctx.config, archivo or lugar.ruta / f"{id}.md"), id=id, comprobacion=n, motivo=motivo))

        for id, motivo in sorted(ind.fallas.items()):
            anotar(id, 1, f"no se pudo leer: {motivo}")
        for nombre, motivo in ajenos.items():
            anotar("", 1, motivo, lugar.ruta / nombre)
        for t in sorted(tareas, key=lambda t: t.id):
            otras = [x for x in mod.buscar(ctx.config, t.id) if x != lugar]
            if otras:
                anotar(t.id, 1, f"hay otra tarea con ese id, en {_desde_la_raiz(ctx.config, otras[0].ruta)}")
            con_dueno = con_su_dueno(ctx, lugar, t, h)
            for n, motivo in [*_campos(lugar, con_dueno), *reglas.fila(con_dueno, quien_es=es), *reglas.cierre(t)]:
                anotar(t.id, n, motivo)
            if t.clase == "cadencia" and not t.cerrada_ya and all(mod.es_ruta(x) for x in t.sobre):
                anotar(t.id, 1, "es de cadencia, y `sobre` no dice de qué evento o hito cuelga (`fecha:<id>`, el de `telar fechas "
                                "--json`)", aviso=True)
            for direccion in existe.las_que_no(t):
                if direccion.startswith("pregunta:"):
                    anotar(t.id, 6, f"nombra {direccion}, que no está entre las decisiones de aquí: puede vivir en otro "
                                    "repositorio", aviso=True)
                else:
                    anotar(t.id, 6, f"nombra {direccion}, que no existe")
        _indice(lugar, tareas, {*ind.fallas}, anotar, existe)
    r.hallazgos.sort(key=lambda h: (h.archivo, h.comprobacion))
    r.avisos.sort(key=lambda h: (h.archivo, h.comprobacion))
    return r


def _es_fecha(valor: str) -> bool:
    try:
        return bool(date.fromisoformat(valor))
    except ValueError:
        return False


def _campos(lugar, t: tipo.Tarea):
    for campo in reglas.faltan(t):
        yield 1, f"no dice `{campo}`"
    if t.clase not in tipo.CLASES:
        yield 1, f"`clase: {t.clase}` no es una clase de tarea ({', '.join(tipo.CLASES)})"
    for campo in ("creada", "desde", "vence", "revisada", "cerrada"):
        valor = getattr(t, campo)
        try:
            if valor:
                date.fromisoformat(valor)
        except ValueError:
            yield (4 if campo == "cerrada" else 1), f"`{campo}: {valor}` no es una fecha (AAAA-MM-DD)"
    if t.vence and t.desde > t.vence and _es_fecha(t.desde) and _es_fecha(t.vence):
        yield 1, f"se muestra desde el {t.desde}, después de que vence ({t.vence})"
    rutas = [x for x in t.sobre if mod.es_ruta(x)]
    for x in rutas:
        if not (lugar.raiz / x).exists():
            yield 1, f"`sobre` nombra {x}, que no existe en {lugar.repo}"
    if t.sobre and (not rutas or (lugar.raiz / rutas[0]).exists()):
        suya = lugar.raiz / rutas[0] if rutas else lugar.raiz
        suya = (suya if suya.is_dir() else suya.parent).resolve()
        if suya != lugar.carpeta:
            es = suya.relative_to(lugar.raiz).as_posix() if suya.is_relative_to(lugar.raiz) else str(suya)
            yield 1, (f"la primera ruta de `sobre` es de {es if es != '.' else 'la raíz de ' + lugar.repo}, y el archivo está "
                      f"en {lugar.relativa or 'la raíz'}" if rutas else
                      f"`sobre` no nombra ninguna ruta: su lugar es la raíz de {lugar.repo}")


def _indice(lugar, tareas: list[tipo.Tarea], sin_leer: set[str], anotar, existe=None) -> None:
    """La comprobación 5. Un README sin «## Pendientes» (o sin README) no lleva índice: no se le exige. Una casilla
    abierta del README que copia una tarea (`_copias`) se dice igual."""
    abiertas = {t.id for t in tareas if not t.cerrada_ya}
    try:
        texto = lugar.leeme.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return
    if existe is not None:
        _copias(lugar, texto, anotar, existe)
    enlazadas = mod.enlazadas(texto, lugar.ruta.name)
    if enlazadas is None:
        return
    for id in sorted(abiertas - set(enlazadas)):
        anotar(id, 5, f"está abierta, y no está en el índice ({lugar.leeme.name}, «Pendientes»)")
    cerradas = {t.id for t in tareas} - abiertas
    for id, linea in sorted(enlazadas.items(), key=lambda x: x[1]):
        if id not in abiertas and id not in sin_leer:
            anotar(id, 5, f"línea {linea}: el índice nombra {id}, que {'ya está cerrada' if id in cerradas else 'no existe'}", lugar.leeme)


def _copias(lugar, texto: str, anotar, existe) -> None:
    """Las casillas abiertas del README que copian una tarea (telar.casilla_copia): se marcan o se unen, a mano."""
    from telar import vinetas
    from telar.ordenes.pendientes import codigos_de

    for n, linea in enumerate(texto.splitlines(), 1):
        casilla = vinetas._texto(linea)
        if casilla is None or not vinetas._abierta(linea):
            continue
        for codigo in codigos_de(casilla, vinetas.id_de(linea)):
            if (estado := existe.estado(codigo)) is None:
                continue
            que = ("márcala (completar) o únela (unir)" if estado in tipo.TERMINALES
                   else "únela (unir): la tarea sigue abierta")
            anotar(codigo, 5, f"línea {n}: una casilla copia tarea:{codigo} ({estado}): {que}", lugar.leeme)


class _Existe:
    """Si existe lo que nombra una tarea. Las tareas, las casillas y las decisiones se leen una vez, y solo si alguna nombra
    una: las tareas pueden vivir en otra máquina."""

    def __init__(self, ctx, sin_comprobar: list[str]) -> None:
        self.ctx, self.sin_comprobar, self._leido = ctx, sin_comprobar, {}

    def _una_vez(self, que: str, leer):
        if que not in self._leido:
            try:
                self._leido[que] = leer()
            except Exception as e:  # noqa: BLE001 - no poder mirar no es que no exista: se dice
                self._leido[que] = None
                self.sin_comprobar.append(f"{que}: {e}")
        return self._leido[que]

    def las_que_no(self, t: tipo.Tarea) -> list[str]:
        textos = [t.espera, t.origen, t.trabajo, *t.sobre, t.contexto, *t.conexiones, *(c.texto for c in t.historia)]
        salida = []
        for clase, id in dict.fromkeys(m for x in textos for m in _NOMBRADA.findall(x)):
            id = id.rstrip(".:!?*_")
            if id and self._esta(clase, id) is False:
                salida.append(f"{clase}:{id}")
        return salida

    def _esta(self, clase: str, id: str) -> bool | None:
        """None: no se pudo saber."""
        from telar.direcciones import es_casilla
        from telar.objetos import leer

        if clase == "pregunta":
            from telar.decisiones import vista

            todas = self._una_vez("las decisiones", lambda: vista.todas(self.ctx.config))
            if todas is None:
                return None
            try:
                return vista.buscar(todas, id.partition("@")[0]) is not None
            except ErrorDeServicio as e:
                return None if e.codigo == 409 else False
        direccion = leer(f"tarea:{id}")
        if es_casilla(direccion):
            filas = self._una_vez("las casillas de los documentos", self._casillas)
            if filas is None:
                return None
            from telar.ordenes.pendiente import casilla_de

            try:
                return casilla_de(filas, direccion.id) is not None
            except ErrorDeServicio:
                return True  # hay más de una con ese id
        if direccion.id in mod.ids(self.ctx.config):
            return True
        unica = self._una_vez("las tareas de la carpeta única", self._unica)
        return None if unica is None else direccion.id in unica

    def estado(self, id: str) -> str | None:
        """El estado de la tarea con ese id (o con ese id de antes); None si no existe o no se pudo saber."""
        de_proyecto = self._una_vez("los estados de las tareas de proyecto", self._de_proyecto) or {}
        if id in de_proyecto:
            return de_proyecto[id]
        if not (id.startswith(tipo.PREFIJO) and tipo.CODIGO.fullmatch(id)):
            return None  # uno con prefijo es de un proyecto, y ya se miró
        return (self._una_vez("las tareas de la carpeta única", self._unica) or {}).get(id)

    def _de_proyecto(self) -> dict[str, str]:
        salida: dict[str, str] = {}
        for _, t, _ in mod.leer(self.ctx.config, todas=True)[0]:
            salida[t.id] = t.estado
            for viejo in t.antes:
                salida.setdefault(viejo, t.estado)
        return salida

    def _casillas(self) -> list[dict]:
        from telar.ordenes import _comun, pendientes

        return pendientes.juntar(self.ctx, _comun.tejer(self.ctx), repo=True, hechos=True)

    def _unica(self) -> dict[str, str]:
        from telar.servicios import tipos

        if tipos._declarado(self.ctx) is None:
            raise ErrorDeServicio("esta máquina no dice dónde está ([tipos.tarea])", 404)
        return {t.id: t.estado for t in tipos.lista(self.ctx, "tarea", todas=True, de_carpeta=False).tareas}
