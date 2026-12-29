"""Las rutinas: lo que se repite, y si se hizo (docs/propuestas/rutinas.md, docs/contratos.md «telar rutinas»).

    from telar import rutinas
    r = rutinas.listar(ctx)                        # {"hoy", "rutinas", "atrasadas", "cuentas", "declaraciones", "fallas"}
    rutinas.aplicar(ctx, "rutina:obras/plan", "saltar", {"periodo": "2026-W53", "razon": "feriado"})
    rutinas.preparar(ctx, "rutina:obras/plan")     # la tarea de la edición en curso

Cada repositorio declara en `.telar/rutinas.yaml` dónde están las suyas (`carpeta: operacion/rutinas`), un archivo por rutina
(telar.tipos.rutina), y telar junta las de todos. Aquí se buscan las pruebas y se dice quién hace cada una; la cuenta es de
telar.tipos.rutina.calcular. Nada de lo que se calcula se guarda: la prueba ya está en otra parte.

**Dónde se lee.** Los archivos, en la copia de esta máquina; con `[tipos.rutina] en = "<máquina>"`, en esa, por el bus, que
es donde están las pruebas que se escriben allá. Si no contesta, se lee la copia de aquí y se dice. Lo de `resultado` y
`tarea` se le pide a quien lo tiene (telar.resultados, telar.servicios.tipos), que sabe en qué máquina vive.
"""

from __future__ import annotations

import datetime as dt
import json
import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path

from telar.decisiones import repos as mod_repos
from telar.direcciones import direccion_de
from telar.servicios import ErrorDeServicio
from telar.tipos import rutina as tipo

__all__ = ["DECLARACION", "Declaracion", "declaraciones", "listar", "listar_aqui", "ver", "aplicar", "aplicar_aqui", "preparar"]

DECLARACION = Path(".telar") / "rutinas.yaml"
COLECCION = "rutinas"
#: cuántos periodos ya pasados se dan de cada una
PASADOS = 8
#: a partir de aquí un archivo de `linea` no se lee entero en cada lista
LARGO_LINEA = 2_000_000


@dataclass(frozen=True)
class Declaracion:
    #: el nombre del repositorio (el de `[repos]`, o el de su carpeta) y su raíz
    repo: str
    raiz: Path
    carpeta: str

    @property
    def ruta(self) -> Path:
        return self.raiz / self.carpeta


def declaraciones(config) -> tuple[list[Declaracion], list[str]]:
    """(las de la raíz y de los `[repos]` que declaran sus rutinas, por qué no se leyó alguna)."""
    salida, fallas = [], []
    for r in mod_repos.repos(config) if getattr(config, "raiz", None) else ():
        archivo = r.ruta / DECLARACION
        try:
            if not archivo.is_file():
                continue
            carpeta = str(mod_repos.leer_yaml(archivo.read_text(encoding="utf-8")).get("carpeta") or "").strip()
        except (OSError, ValueError) as e:
            fallas.append(f"{r.nombre}: {DECLARACION}: {e}")
            continue
        limpia = carpeta.strip("/")
        if not limpia or carpeta.startswith(("/", "~")) or ".." in limpia.split("/"):
            fallas.append(f"{r.nombre}: {DECLARACION}: `carpeta` es una ruta desde el repositorio"
                          + (f", no «{carpeta}»" if carpeta else ", y no la dice"))
            continue
        salida.append(Declaracion(r.nombre, r.ruta.resolve(), limpia))
    return salida, fallas


def _direccion(repo: str, slug: str) -> str:
    return direccion_de("rutina", f"{repo}/{slug}")


def partir(direccion: str) -> tuple[str, str, str]:
    """`rutina:<repo>/<slug>[#<periodo>]` → (repositorio, slug, periodo)."""
    from telar import objetos

    id = objetos.leer(direccion).id if direccion.startswith("rutina:") else direccion
    id, _, periodo = id.partition("#")
    repo, _, slug = id.rpartition("/")
    return repo, slug, periodo


def _carpeta(config, d: Declaracion):
    from telar import cambios
    from telar.tipos.carpeta import Carpeta

    return Carpeta(d.ruta, tipo.ARCHIVO, anota=cambios.anotador(config, COLECCION, lambda id: _direccion(d.repo, id)))


# ── las pruebas ──

class SinLeer(Exception):
    """La prueba no se pudo mirar ahora: no se sabe si se hizo, y no se cuenta como que no."""


@dataclass
class _Pruebas:
    """Lo que ya se leyó en esta lista: dos rutinas pueden mirar el mismo archivo, y las tareas se piden una vez."""

    ctx: object
    fallas: list[str] = field(default_factory=list)
    #: si alguna se prueba con una tarea cerrada: si no, basta con leer las abiertas
    cerradas: bool = True
    _tareas: list | None = None
    _sin_tareas: str = ""
    _resultados: dict = field(default_factory=dict)
    _lineas: dict = field(default_factory=dict)

    def de(self, raiz: Path, p: tipo.Prueba) -> list[tipo.Evidencia]:
        return getattr(self, f"_{p.clase}")(raiz, p.donde)

    def ver_archivo(self, ruta: Path) -> str:
        from telar.servicios.tipos import _desde_la_raiz

        return direccion_de("archivo", _desde_la_raiz(self.ctx.config, ruta))

    def _archivo(self, raiz: Path, patron: str) -> list[tipo.Evidencia]:
        patron = unicodedata.normalize("NFC", patron)
        regla, vistas = [], set()
        for parte in re.split(r"(\{(?:fecha|semana|mes)\}|\*\*/|\*|\?)", patron):
            marca = parte.strip("{}") if parte.startswith("{") else ""
            if marca in tipo.MARCAS and parte.endswith("}"):
                regla.append(f"(?P={marca})" if marca in vistas else f"(?P<{marca}>{tipo.MARCAS[marca]})")
                vistas.add(marca)
            else:
                regla.append({"**/": "(?:[^/]+/)*", "*": "[^/]*", "?": "[^/]"}.get(parte, re.escape(parte)))
        calza = re.compile("".join(regla))
        glob = patron.replace("{fecha}", "????-??-??").replace("{semana}", "????-W??").replace("{mes}", "????-??")
        # los corchetes de un nombre son del nombre, no un conjunto
        glob = re.sub(r"\[", "[[]", glob)
        salida = []
        try:
            for f in raiz.glob(glob):
                m = calza.fullmatch(unicodedata.normalize("NFC", f.relative_to(raiz).as_posix()))
                dias = _dias(m.groupdict()) if m else None
                if dias and f.is_file():
                    salida.append(tipo.Evidencia(*dias, self.ver_archivo(f)))
        except (OSError, ValueError, NotImplementedError) as e:
            raise SinLeer(f"no se pudo buscar {patron}: {e}") from e
        return salida

    def _linea(self, raiz: Path, ruta: str) -> list[tipo.Evidencia]:
        f = raiz / ruta
        if f not in self._lineas:
            try:
                if f.stat().st_size > LARGO_LINEA:
                    raise SinLeer(f"{ruta} es muy largo para mirarlo en cada lista")
                texto = f.read_text(encoding="utf-8", errors="replace")
            except FileNotFoundError:
                texto = ""  # todavía nadie escribió en él
            except OSError as e:
                raise SinLeer(f"no se pudo leer {ruta}: {e}") from e
            hoy, dias = tipo._hoy(), {}
            for n, x in enumerate(texto.splitlines(), 1):
                # la primera fecha de la línea es la suya; una que no ha llegado es un plazo, no algo hecho
                m = re.search(r"(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)", x)
                if m and (d := tipo._fecha(m[0])) and d <= hoy:
                    dias[d] = n
            self._lineas[f] = [tipo.Evidencia(d, d, f"{self.ver_archivo(f)}#L{n}") for d, n in dias.items()]
        return self._lineas[f]

    def _resultado(self, raiz: Path, clave: str) -> list[tipo.Evidencia]:
        from telar import resultados

        if clave not in self._resultados:
            self._resultados[clave] = resultados.leer(self.ctx.config, clave, resultados.ULTIMO)
        r = self._resultados[clave]
        if not r.get("ok") and not r.get("dias"):
            raise SinLeer(str(r.get("error") or f"no se pudo leer «{clave}»"))
        if r.get("aviso"):
            self.fallas.append(f"{clave}: {r['aviso']}")
        d = resultados.declarado(self.ctx.config, clave)
        ext = Path(str(r.get("archivo") or "x.md")).suffix
        en = "" if r.get("desde") in (None, "aquí") else str(r["desde"])
        base = Path(d.carpeta).expanduser() if d is not None and d.carpeta else None
        return [tipo.Evidencia(x, x, "" if base is None else direccion_de("archivo", str(base / f"{d.prefijo}{x}{ext}"), en))
                for t in r.get("dias") or [] if (x := tipo._fecha(str(t)))]

    def _tarea(self, raiz: Path, etiqueta: str) -> list[tipo.Evidencia]:
        if (tareas := self.tareas()) is None:
            raise SinLeer(self._sin_tareas)
        cual = etiqueta.lstrip("#").lower()
        return [tipo.Evidencia(d, d, f"tarea:{t.id}") for t in tareas if t.estado == "hecha"
                and cual in {str(e).lstrip("#").lower() for e in t.etiquetas} and (d := tipo._fecha(t.cerrada[:10]))]

    def tareas(self) -> list | None:
        """Las tareas, también las cerradas si hacen falta; None si no se pudieron leer (`_sin_tareas` dice por qué)."""
        from telar.servicios import tipos as st

        if self._tareas is None and not self._sin_tareas:
            try:
                if not st.hay(self.ctx):
                    raise ErrorDeServicio("esta máquina no declara dónde están las tareas ([tipos.tarea])")
                r = st.lista(self.ctx, "tarea", todas=self.cerradas)
                if (falla := r.fallas.get("[tipos.tarea]")):
                    raise ErrorDeServicio(falla)
                self._tareas = r.tareas
            except (ErrorDeServicio, OSError) as e:
                self._sin_tareas = f"no se pudieron leer las tareas: {e}"
        return self._tareas


def _dias(marcas: dict) -> tuple[dt.date, dt.date] | None:
    """De qué día, semana o mes es un archivo, por lo que dice su nombre; manda lo más fino. None si no es una fecha."""
    try:
        if texto := marcas.get("fecha"):
            d = dt.date.fromisoformat(texto)
            return d, d
        if texto := marcas.get("semana"):
            lunes = dt.date.fromisocalendar(int(texto[:4]), int(texto[6:]), 1)
            return lunes, lunes + dt.timedelta(days=6)
        _, a, b, _ = tipo._ventana(tipo.Cada("mes"), dt.date.fromisoformat(f"{marcas['mes']}-01"))
        return a, b
    except ValueError:
        return None


# ── quién la hace ──

def _quien_es(ctx, raiz: Path):
    """La función que dice de un `quien` de quién es: {"tipo": yo, persona o agente, "nombre", "dicho": lo escrito}. Lo mismo que miran las tareas:
    el nombre de la persona (telar.mias) y quién es del equipo o un agente (servicios.tipos.quien_es)."""
    from telar import agentes, modulos
    from telar.servicios import tipos as st

    es = st.quien_es(ctx, raiz)

    def de(texto: str) -> dict:
        return {**cual(texto.strip()), "dicho": texto.strip()}

    def cual(nombre: str) -> dict:
        if nombre.lower().startswith("agente:"):
            nombre = nombre[7:].strip()
            a = agentes.buscar(ctx.config, nombre)
            return {"tipo": "agente", "nombre": a.nombre if a is not None else nombre}
        if nombre.lower() in ("", "yo") or st._de_la_persona(ctx, nombre):
            return {"tipo": "yo", "nombre": modulos.persona(ctx.config) if nombre.lower() in ("", "yo") else nombre}
        return {"tipo": "agente" if es(nombre) == "agente" else "persona", "nombre": nombre}

    return de


def _prepara(texto: str) -> dict | None:
    clase, _, nombre = texto.strip().partition(":")
    if not texto.strip():
        return None
    return {"tipo": clase, "nombre": nombre.strip()} if clase in ("periodico", "skill") and nombre.strip() else {"tipo": "", "nombre": texto.strip()}


# ── la lista ──

def _periodo(p: tipo.Periodo) -> dict:
    return {"clave": p.clave, "nombre": tipo.en_palabras(p), "toca": p.toca.isoformat(), "vence": p.vence.isoformat(), "estado": p.estado,
            "hecha": p.prueba.a.isoformat() if p.prueba else "", "ver": p.prueba.ver if p.prueba else "", "razon": p.razon}


def _de_cuando(e: tipo.Evidencia) -> str:
    """De cuándo es una prueba, sin decir un día que no se sabe: la de `{mes}` es de ese mes, y la de `{semana}`, de esa semana."""
    if e.a == e.b:
        return tipo.en_palabras(tipo.Periodo(e.a.isoformat(), e.a, e.b))
    clave = "{}-W{:02}".format(*e.a.isocalendar()[:2]) if (e.b - e.a).days == 6 else e.a.isoformat()[:7]
    return tipo.en_palabras(tipo.Periodo(clave, e.a, e.b))


def _calculo(r: tipo.Rutina, d: Declaracion, pruebas: _Pruebas, hoy: dt.date) -> tuple[tipo.Calculo, str]:
    """(la cuenta, por qué no se comprueba su prueba)."""
    p, por_que, evidencias = tipo.la_prueba(r.prueba), "", []
    try:
        if tipo.la_cadencia(r.cada).tipo == "calendario":
            por_que = "telar todavía no lee en el calendario cuándo le toca"
    except tipo.ErrorDePedido as e:
        por_que = str(e)
    if p is not None and p.problema:
        por_que = por_que or p.problema
    elif p is not None:
        try:
            evidencias = pruebas.de(d.raiz, p)
        except SinLeer as e:
            por_que = por_que or str(e)
    return tipo.calcular(r, evidencias, hoy, se_comprueba=not por_que), por_que


def _json(ctx, r: tipo.Rutina, version: str, d: Declaracion, pruebas: _Pruebas, hoy: dt.date, es) -> dict:
    from telar import mundos
    from telar.servicios.tipos import _desde_la_raiz

    c, por_que = _calculo(r, d, pruebas, hoy)
    p = tipo.la_prueba(r.prueba)
    try:
        cada = tipo.la_cadencia(r.cada).texto
    except tipo.ErrorDePedido:
        cada = r.cada
    direccion, archivo = _direccion(d.repo, r.id), d.ruta / f"{r.id}.md"
    pausa = tipo.en_pausa(r)
    corte = next((i for i, x in enumerate(c.periodos) if x.toca > hoy), len(c.periodos))
    quien = es(r.quien)
    return {
        "direccion": direccion, "repo": d.repo, "slug": r.id, "nombre": r.nombre or r.id, "version": version,
        "archivo": _desde_la_raiz(ctx.config, archivo), "cuerpo": r.cuerpo,
        "cada": r.cada, "cada_texto": cada, "quien": quien, "prepara": _prepara(r.prepara),
        "prueba": r.prueba, "prueba_texto": p.texto if p else "", "mundo": mundos.vigente(ctx.config, r.mundo) or mundos.de_ruta(ctx.config, str(archivo)),
        "desde": r.desde, "estado": c.estado, "por_que": por_que,
        # lo que cuenta como un atraso de la persona, y nada más: la de otro es de otro
        "atrasada_tuya": c.estado == "atrasada" and quien["tipo"] == "yo",
        "marcable": not r.prueba.strip(),
        "edicion": _periodo(c.edicion) if c.edicion else None,
        "ultima": {"dia": c.ultima.a.isoformat(), "hasta": c.ultima.b.isoformat(), "nombre": _de_cuando(c.ultima), "ver": c.ultima.ver} if c.ultima else None,
        "atrasos": [_periodo(x) for x in c.atrasos], "saltada": _periodo(c.saltado) if c.saltado else None,
        "pausada": {"desde": pausa.desde.isoformat(), "razon": pausa.razon} if pausa else None,
        "tarea": _su_tarea(direccion, c, pruebas), "periodos": [_periodo(x) for x in c.periodos[max(0, corte - PASADOS):]],
    }


def _su_tarea(direccion: str, c: tipo.Calculo, pruebas: _Pruebas) -> dict | None:
    """La tarea abierta de la edición en curso (`origen: rutina:…#<periodo>`, la que crea `preparar`)."""
    if c.edicion is None:
        return None
    origen = f"{direccion}#{c.edicion.clave}"
    t = next((t for t in pruebas.tareas() or () if t.origen == origen and not t.cerrada_ya), None)
    return {"id": t.id, "titulo": t.titulo, "estado": t.estado, "dueno": t.dueno, "direccion": f"tarea:{t.id}"} if t else None


#: el orden de una lista: lo atrasado primero, y dentro de cada estado lo que vence antes
def _orden(r: dict) -> tuple:
    e = r["atrasos"][0] if r["atrasos"] else r["edicion"]
    return tipo.ESTADOS.index(r["estado"]), (e or {}).get("vence") or "9999", r["nombre"].casefold()


def listar_aqui(ctx, hoy: dt.date | None = None) -> dict:
    """Las rutinas de los repositorios de esta máquina, cada una con cómo está."""
    from telar.tipos import ErrorDeFormato
    from telar.tipos.carpeta import NoExiste

    hoy = hoy or tipo._hoy()
    decl, fallas = declaraciones(ctx.config)
    leidas = []
    for d in decl:
        if not d.ruta.is_dir():
            fallas.append(f"{d.repo}: {DECLARACION}: no hay una carpeta {d.carpeta}")
            continue
        carpeta, es = _carpeta(ctx.config, d), _quien_es(ctx, d.raiz)
        for id in carpeta.ids():
            try:
                leidas.append((d, es, *carpeta.leer(id)))
            except (NoExiste, ErrorDeFormato, OSError, UnicodeDecodeError) as e:
                fallas.append(f"{d.repo}: {d.carpeta}/{id}.md: {e}")
    con_tarea = any(r.prueba.startswith("tarea ") for _, _, r, _ in leidas)
    pruebas = _Pruebas(ctx, fallas, cerradas=con_tarea)
    salida = [_json(ctx, r, version, d, pruebas, hoy, es) for d, es, r, version in leidas]
    if pruebas._sin_tareas and con_tarea:
        fallas.append(pruebas._sin_tareas)
    salida.sort(key=_orden)
    cuentas = {q: {e: n for e in tipo.ESTADOS if (n := sum(1 for r in salida if r["quien"]["tipo"] == q and r["estado"] == e))}
               for q in ("yo", "persona", "agente")}
    return {"hoy": hoy.isoformat(), "rutinas": salida, "atrasadas": sum(1 for r in salida if r["atrasada_tuya"]), "cuentas": cuentas,
            "declaraciones": [{"repo": d.repo, "carpeta": d.carpeta} for d in decl], "fallas": list(dict.fromkeys(fallas))}


def _en(ctx) -> str:
    """La máquina donde se leen y se escriben (`[tipos.rutina] en`), si es otra y hay bus."""
    from telar.servicios import tipos as st

    t = next((x for x in getattr(ctx.config, "tipos", ()) if x.clave == "rutina"), None)
    return st._alla(ctx, t) if t is not None else ""


def _con_maquina(r: dict, en: str) -> dict:
    """Una rutina leída en otra máquina: los archivos que son su prueba se abren allá."""
    def de(ver: str) -> str:
        return f"{ver}@{en}" if ver.startswith("archivo:") and "@" not in ver else ver

    for x in [r["ultima"], r["edicion"], r["saltada"], *r["atrasos"], *r["periodos"]]:
        if x:
            x["ver"] = de(x["ver"])
    return {**r, "maquina": en}


def listar(ctx) -> dict:
    """`listar_aqui`, en la máquina donde viven; si no contesta, la copia de aquí, y se dice."""
    from telar.servicios import tipos as st

    if not (en := _en(ctx)):
        return listar_aqui(ctx)
    try:
        r = st._pedir_alla(ctx, en, ["rutina", "lista"])
        return {**r, "rutinas": [_con_maquina(x, en) for x in r["rutinas"]]}
    except ErrorDeServicio as e:
        r = listar_aqui(ctx)
        return {**r, "fallas": [f"{e}: se leyó la copia de aquí", *r["fallas"]]}


# ── una ──

def _declarada(ctx, direccion: str) -> tuple[Declaracion, str]:
    """(la declaración de su repositorio, su slug). Sin repositorio (`plan-del-dia`), el único que tenga una con ese nombre."""
    repo, slug, _ = partir(direccion)
    decl, _ = declaraciones(ctx.config)
    con = [d for d in decl if (not repo or d.repo == repo) and re.fullmatch(r"[\w.-]+", slug) and (d.ruta / f"{slug}.md").is_file()]
    if len(con) > 1:
        raise ErrorDeServicio(f"hay una rutina «{slug}» en {' y en '.join(d.repo for d in con)}: dilo con su repositorio "
                              f"({_direccion(con[0].repo, slug)})", 409)
    if not con:
        raise ErrorDeServicio(f"no hay una rutina «{f'{repo}/' if repo else ''}{slug}» (telar rutinas dice cuáles hay)", 404)
    return con[0], slug


def ver_aqui(ctx, direccion: str) -> dict:
    from telar.servicios import tipos as st

    d, slug = _declarada(ctx, direccion)
    r, version = st._errores(lambda: _carpeta(ctx.config, d).leer(slug))
    pruebas = _Pruebas(ctx)
    return {**_json(ctx, r, version, d, pruebas, tipo._hoy(), _quien_es(ctx, d.raiz)), "historia": r.historia}


def ver(ctx, direccion: str) -> dict:
    """Una rutina, como en la lista, y su historia."""
    from telar.servicios import tipos as st

    if en := _en(ctx):
        try:
            return _con_maquina(st._pedir_alla(ctx, en, ["rutina", "ver", direccion]), en)
        except ErrorDeServicio as e:
            if e.codigo != 502:
                raise
    return ver_aqui(ctx, direccion)


def _que_periodo(r: tipo.Rutina, c: tipo.Calculo, dicho: str, hoy: dt.date) -> str:
    """La clave del periodo que se salta: el que se dice (por su clave, o por un día que caiga en él) o, sin decirlo, el que
    se pide ahora, si es uno solo. ErrorDePedido o ErrorDeAccion si no se puede."""
    abiertos = [p for p in c.periodos if p in c.atrasos or p.estado == "pendiente"] or [p for p in (c.edicion,) if p]
    if not dicho:
        if len(abiertos) == 1:
            return abiertos[0].clave
        raise tipo.ErrorDePedido("¿qué periodo se salta? " + (f"Se piden {', '.join(p.clave for p in abiertos)}" if abiertos
                                                             else "Ahora no se pide ninguno: dilo por su clave"))
    try:
        cada = tipo.la_cadencia(r.cada)
    except tipo.ErrorDePedido:
        cada = None
    p = next((p for p in c.periodos if p.clave == dicho), None)
    dia = tipo._fecha(dicho)
    if p is None and dia and cada and cada.tipo in tipo.VENTANAS:
        dicho = tipo._ventana(cada, dia)[0]
        p = next((p for p in c.periodos if p.clave == dicho), None)
    if p is not None:
        if p.estado == "hecha":
            raise tipo.ErrorDeAccion(f"{p.clave} ya se hizo, el {p.prueba.a}")
        return p.clave
    # uno más adelante (las vacaciones que vienen): solo si la cadencia dice que ese día toca
    if cada and dia and dia > hoy and cada.tipo in ("habil", "dia") and tipo._ventana(cada, dia)[1] == dia:
        return dicho
    if cada and cada.tipo in tipo.VENTANAS and (dia := _primer_dia(dicho)) and dia > hoy and tipo._ventana(cada, dia)[0] == dicho:
        return dicho
    raise tipo.ErrorDePedido(f"«{dicho}» no es un periodo suyo ({tipo.la_cadencia(r.cada).texto if cada else r.cada})"
                             + (f": se pide {', '.join(p.clave for p in abiertos)}" if abiertos else ""))


def _primer_dia(clave: str) -> dt.date | None:
    """El primer día de una semana, un mes o un trimestre, por su clave."""
    try:
        if m := re.fullmatch(r"(\d{4})-W(\d{2})", clave):
            return dt.date.fromisocalendar(int(m[1]), int(m[2]), 1)
        if m := re.fullmatch(r"(\d{4})-T([1-4])", clave):
            return dt.date(int(m[1]), int(m[2]) * 3 - 2, 1)
        return dt.date.fromisoformat(f"{clave}-01") if re.fullmatch(r"\d{4}-\d{2}", clave) else None
    except ValueError:
        return None


def aplicar_aqui(ctx, direccion: str, accion: str, params: dict | None = None, *, version: str = "") -> dict:
    """Una acción del tipo (telar.tipos.rutina.ACCIONES) sobre el archivo de esta máquina, con su commit."""
    from telar.campos import _subir_en
    from telar.servicios import tipos as st

    fn = tipo.ACCIONES.get(accion)
    if fn is None:
        raise ErrorDeServicio(f"una rutina no tiene la acción «{accion}»: {', '.join((*tipo.ACCIONES, 'preparar'))}", 404)
    d, slug = _declarada(ctx, direccion)
    carpeta, p = _carpeta(ctx.config, d), {k: str(v if v is not None else "") for k, v in (params or {}).items()}
    p.pop("reloj", None)

    def corre():
        if accion == "saltar":
            r, leida = carpeta.leer(slug)
            hoy = tipo._hoy()
            p["periodo"] = _que_periodo(r, _calculo(r, d, _Pruebas(ctx), hoy)[0], p.get("periodo", "").strip(), hoy)
            return carpeta.aplicar(slug, fn, version=version or leida, **p)
        return carpeta.aplicar(slug, fn, version=version or None, **p)

    r, _ = st._errores(corre, accion)
    archivo = carpeta.archivo(slug)
    ultima = r.historia[-1].partition(" ")[2] if r.historia else accion
    st.subir(archivo, f"rutinas: {slug} · {ultima[:80]}", local=not _subir_en(ctx.config, archivo))
    return ver_aqui(ctx, _direccion(d.repo, slug))


def aplicar(ctx, direccion: str, accion: str, params: dict | None = None, *, version: str = "") -> dict:
    """`aplicar_aqui`, en la máquina donde viven. Ahí no se escribe en otra parte: si no contesta, no se hace (502)."""
    from telar.servicios import tipos as st

    if not (en := _en(ctx)):
        return aplicar_aqui(ctx, direccion, accion, params, version=version)
    return _con_maquina(st._pedir_alla(ctx, en, ["rutina", accion, direccion, "--params", json.dumps(params or {}, ensure_ascii=False),
                                                 *(["--version", version] if version else [])], escribe=direccion), en)


def preparar(ctx, direccion: str, params: dict | None = None) -> dict:
    """Crea la tarea de la edición en curso (`clase: cadencia`, `origen: rutina:…#<periodo>`). `params`: los de una tarea nueva que
    se quieran decir (`titulo`, `dueno`, `vence`, `sobre` y los de telar.servicios.exigir). Sin decir de quién es: del agente
    que la corre o, si la corre la persona, de quien hace la rutina."""
    from telar import objetos
    from telar.servicios import exigir
    from telar.servicios import tipos as st

    r = ver(ctx, direccion)
    if r["edicion"] is None or r["estado"] == "pausada":
        raise ErrorDeServicio(f"«{r['nombre']}» " + ("está en pausa" if r["pausada"] else f"no tiene una edición que preparar: {r['por_que'] or r['cada_texto']}"), 409)
    e, origen = r["edicion"], f"{r['direccion']}#{r['edicion']['clave']}"
    if r["tarea"]:
        raise ErrorDeServicio(f"la de {e['nombre']} ya tiene su tarea: {r['tarea']['direccion']}", 409, {"tarea": r["tarea"]["direccion"]})
    dichos = {k: str(v).strip() for k, v in (params or {}).items() if str(v or "").strip()}
    lleva = ("titulo", "vence", "sobre", "prioridad", *exigir.CAMPOS, *exigir.TAMBIEN)
    if raros := sorted(set(dichos) - set(lleva)):
        raise ErrorDeServicio(f"preparar no lleva {', '.join(raros)}: {', '.join(lleva)}", 422)
    por = objetos.quien_contesta()
    if "dueno" not in dichos and "impedimento" not in dichos and dichos.get("quien_la_tiene", "agente") == "agente":
        if por.startswith("hilo:"):
            dichos["dueno"] = por.removeprefix("hilo:")
        elif r["quien"]["tipo"] != "yo":
            dichos["dueno"] = r["quien"]["nombre"]
    if "quien_la_tiene" not in dichos:
        agente = r["quien"]["tipo"] == "agente" and dichos.get("dueno") == r["quien"]["nombre"]
        if agente or dichos.get("dueno") and st.es_agente(ctx, dichos["dueno"]):
            dichos["quien_la_tiene"] = "agente"
        elif dichos.get("dueno") or dichos.get("impedimento"):
            dichos["quien_la_tiene"] = "persona"
    prepara = r["prepara"]
    con_que = {"skill": "la skill", "periodico": "el periódico"}.get(prepara["tipo"], "") if prepara else ""
    clase, _, donde = r["prueba"].partition(" ")
    contexto = "\n\n".join(x for x in (r["cuerpo"], f"La prepara {con_que} {prepara['nombre']}.".replace("  ", " ") if prepara else "") if x)
    nueva = {"titulo": f"{r['nombre']}: {e['nombre']}", "clase": "cadencia", "origen": origen, "salio_de": f"la rutina {r['direccion']}",
             "contexto": contexto, "sobre": r["archivo"], "mundo": r["mundo"],
             "cierra_cuando": f"está su prueba: {r['prueba_texto']}" if r["prueba"] else "la rutina está marcada como hecha",
             # una que ya venció nace sin plazo: su atraso lo dice la rutina
             "vence": e["vence"] if e["vence"] >= tipo._hoy().isoformat() else "",
             # con esta etiqueta, cerrarla como hecha es la prueba
             "etiquetas": [donde.strip().lstrip("#")] if clase == "tarea" else []}
    nueva = {k: v for k, v in {**nueva, **dichos}.items() if v}
    if "prioridad" in nueva:
        nueva["prioridad"] = int(nueva["prioridad"]) if nueva["prioridad"].isdigit() else -1
    if nueva["sobre"] == r["archivo"] and r.get("maquina"):
        # se leyó en otra máquina: aquí puede no estar
        from telar import tareas_de_carpeta

        if not tareas_de_carpeta.ubicar(ctx.config, r["archivo"]):
            nueva.pop("sobre")
    t = st.crear(ctx, nueva, orden=f"telar objeto {r['direccion']} preparar", pedido=dichos)
    return {**r, "tarea": {"id": t.id, "titulo": t.titulo, "estado": t.estado, "dueno": t.dueno, "direccion": f"tarea:{t.id}"},
            "aviso": t.aviso}
