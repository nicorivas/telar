"""Módulos: una carpeta con un `modulo.toml` que declara lo que aporta, y que se instala de una vez.

Una pestaña del dashboard, una app, procesos periódicos y un resultado diario suelen ser una sola
cosa (un gráfico que un periódico baja y una pestaña dibuja). Sin módulos, cada pieza se declara
por separado, en dos máquinas. Con un módulo, la carpeta lo dice todo y la configuración solo
nombra la carpeta:

    [modulos.nino34]
    carpeta = "~/proyectos/nino34"

El manifiesto (`<carpeta>/modulo.toml`):

    descripcion = "la temperatura del mar en Niño 3.4"
    icono = "icono.png"            # opcional: PNG cuadrado (512 px), el de su pestaña instalada como app (abajo)

    [vistas.pestana]               # una pestaña del dashboard, llamada como el módulo (una vista: telar.vistas)
    aparece = "pestana"
    nombre = "niño 3.4"
    comando = ["bin/nino34", "pagina"]
    dentro = "proyectos"           # opcional: una subpestaña de una fija (tareas, proyectos, calendario)

    [vistas.apps]                  # algo que se abre en el panel: comando, archivo o url
    aparece = "apps"
    archivo = "dist/app.html"

    [vistas.dia]                   # lo que su periódico deja por día
    aparece = "dia"
    carpeta = "~/.local/state/nino34"

    [vistas.mareas]                # otra más, con nombre propio: se llama `nino34-mareas`
    aparece = "pestana"
    comando = ["bin/nino34", "mareas"]

    [configurar]                   # su pantalla de configuración, en ⚙ módulos: un comando que imprime una página
    comando = ["bin/nino34", "configurar"]

    [periodicos.bajar]             # corre donde viven los periódicos (`telar periodicos`)
    cuando = "30 7,15 * * *"
    comando = "bin/nino34 bajar"

    [ordenes.medir]                # una orden propia: `telar nino34 medir …`
    descripcion = "la temperatura de hoy"
    comando = ["bin/nino34", "medir"]
    consulta = true                # también se le puede preguntar desde la página y otra máquina

    [instalar]                     # lo que corre al instalarlo y al actualizarlo, en su carpeta
    comando = ["python3", "-m", "venv", ".venv"]

    [contexto]                     # lo que se le explica entero, al arrancar, al agente que lo necesita (a los demás,
                                   # una línea: su descripción y `telar modulos contexto nino34`)
    texto = "La temperatura del mar: `telar nino34 medir`."

    [fechas]                       # una fuente de fechas (telar fechas): un programa que las imprime en JSON
    comando = ["bin/nino34", "fechas"]
    escribir = ["bin/nino34", "mover"]   # opcional: cómo cambia una (recibe el cambio en JSON por la entrada)

    [requiere]                     # lo que tiene que haber en la máquina: se mira al instalarlo
    programas = ["uv"]

    [objetos.medicion]             # un tipo de objeto (telar.objetos): medicion:<id>, con sus consultas
    ver = "medir"                  # recibe {"id": …} y da el objeto
    acciones = []                  # otras consultas: reciben {"id": …, …parámetros}
    esperando = "alertas"          # opcional: recibe {} y da las suyas que esperan a la persona (telar esperas)
    listar = "mediciones"          # opcional: recibe {"tipo": …} y da todas las suyas (telar objeto medicion:,
                                   # y son una fuente de telar buscar)
    plural = "mediciones"          # opcional: cómo se llaman juntas, en una lista (la fuente de telar buscar)
    buscador = true                # opcional, con `listar`: también se buscan en ⌘K de la página, en su grupo

    [ventanas]                     # ventanas que pide abrir en la página cuando ocurre algo (telar.servicios.ventanas)
    consulta = "alertas-abiertas"  # una de sus consultas: recibe {mundo, solo_cuantas?}, da {"ventanas": […]}
    acciones = ["alerta"]          # las consultas que pueden correr sus botones

    [permisos]                     # lo que pide fuera de su carpeta: se muestra antes de instalarlo
    leer = ["~/datos/oceano"]      # rutas que lee
    escribir = ["~/.local/state/nino34"]
    red = ["psl.noaa.gov"]         # los sitios a los que se conecta (true: cualquiera; false: ninguno)
    ordenes = ["mensaje"]          # las órdenes de telar que corre (`telar mensaje`)

Las rutas relativas son de la carpeta del módulo, y sus periódicos corren en ella. Todo lo que aporta toma el nombre
del módulo: la vista principal de un lugar, la que lleva ese lugar de clave (`[vistas.pestana]`, `[vistas.apps]`,
`[vistas.hilos]`, `[vistas.dia]`), se llama `nino34`; otra, `nino34-mareas`; y un periódico, `nino34-bajar` (o `nino34` si
se llama como el módulo). Lo que deja por día se lee donde corren los periódicos (`[periodicos] en`). telar los junta con
lo declarado a mano al leer la configuración; el resto de telar no distingue de dónde vino cada pieza.

**La forma de antes.** `[pestana]`, `[app]` (con `pagina` en vez de `comando`) y `[resultado]` eran las vistas de un
módulo. Se siguen leyendo, traducidas (`_vistas`), y avisan en `telar doctor` y en `telar modulos`; `telar vista --migrar
<módulo>` las reescribe. Con `[vistas] antes = "no"` en la configuración, ya no se leen.

**Órdenes.** Cada `[ordenes.<verbo>]` es `telar <modulo> <verbo> [args…]`: corre su `comando` con los
argumentos detrás, en la carpeta donde está quien la llama, con la entrada y la salida de la terminal.
Una con `consulta = true` también se pide sin terminal (`consultar`, la API `GET /modulos/<m>/<verbo>`,
el bus): recibe los parámetros como un objeto JSON por la entrada, corre en la carpeta del módulo y
devuelve un objeto JSON por la salida. Las dos reciben en el entorno lo que el módulo necesita saber de
telar: `TELAR_RAIZ`, `TELAR_REPOS` (los repos de `[repos]`, en JSON: nombre, ruta y perfil),
`TELAR_MAQUINA`, `TELAR_MODULO` (su carpeta), `TELAR_PERSONA` (la del entorno, `[bus] persona` o el usuario) y
`TELAR_MUNDOS` (los de `[mundos]`, en JSON: nombre y etiquetas, para que clasifique lo suyo por mundo). Lo mismo los
comandos que imprimen sus páginas (el de su pestaña, también con `--item`, el de su app y el de su configuración:
`entorno_de`) y sus periódicos. Una consulta que no se puede hacer sale con 1 y `{"error", "codigo"}`: un 4xx
llega tal cual a quien la pidió (409: cambió desde que se leyó); lo demás es una falla del módulo (502). Un módulo es
un programa aparte: si se cae, telar sigue.

**Su configuración.** `[configurar]` es un comando que imprime una página, como el de una pestaña (casi siempre un
lienzo): telar la muestra en ⚙ módulos (su «configurar») y desde el ⚙ del título de su pestaña. Su lienzo cambia lo
del módulo con sus propias consultas (`window.lienzo.pedir("consulta")`, sin pedir permiso): lo que se configura
vive donde el módulo lo guarde, no en la configuración de telar.

**Su pestaña, como app.** `/pestana/<nombre>/` es la página con solo esa pestaña, y con su propio manifiesto: en el
teléfono se instala aparte de telar, con el nombre de la pestaña y el `icono` del módulo (si no trae, el de telar).
El ícono va entero en el cuadrado, con el dibujo en el 80% del centro: Android lo recorta con la forma que use.

**Sus ventanas.** `[ventanas]` es una consulta suya que dice qué ventanas quiere abrir ahora en la página (un mensaje
que llegó a un chat de foco, para responder o aplazar), y las consultas que pueden correr sus botones (`acciones`). La
página le pregunta mientras está a la vista, con el mundo puesto; abrirla, el foco y las teclas son de la página
(telar.servicios.ventanas, docs/modulos.md).

**Permisos.** `[permisos]` dice lo que el módulo pide fuera de su carpeta: rutas que lee y que escribe, la
red y las órdenes de telar que corre. `telar modulos instalar` lo muestra antes de preguntar, y `actualizar`
dice si cambió. telar **todavía no lo hace cumplir**: un módulo corre con los permisos de quien lo instaló,
lo declare o no (docs/propuestas/permisos.md). Sin la tabla, el módulo «no dice qué pide», que no es lo
mismo que no pedir nada (`[permisos]` vacía).

**Instalados.** `telar modulo instalar <repo git o carpeta>` lo clona en `<datos>/modulos/<nombre>`
(`~/.local/share/telar`), corre su `[instalar]` y lo anota en `modulos.toml`, al lado de la
configuración: ese archivo es solo de `telar modulo` (la configuración sigue siendo de quien la escribe).
`--enlazar` usa la carpeta donde está, sin copiarla, para desarrollarlo. Desde un catálogo (telar.catalogo),
`telar modulos instalar <nombre>` lo baja en la versión que dice el catálogo (una etiqueta o un commit) y anota de
cuál vino; actualizarlo es ir a la versión que el catálogo diga después. `activo = false` lo deja instalado sin
cargarlo (`telar modulos desactivar`): no aporta nada hasta que se active de nuevo.
"""

from __future__ import annotations

import json
import os
import re
import tomllib
from dataclasses import dataclass, field
from pathlib import Path

from telar.salida import visible

MANIFIESTO = "modulo.toml"
NOMBRE = re.compile(r"[a-z0-9][a-z0-9_-]*")
_RAIZ = {"nombre", "descripcion", "icono", "vistas", "configurar", "periodicos", "ordenes", "instalar", "contexto",
         "requiere", "objetos", "permisos", "fondo", "fechas", "ventanas",
         "pestana", "app", "resultado"}  # las tres de la forma de antes de una vista (telar.vistas)
#: lo que entiende `[permisos]`; una clave que no está aquí se muestra como no entendida, no se calla
PERMISOS = ("leer", "escribir", "red", "ordenes")
TOPE_CONTEXTO = 600  # caracteres: entra en cada sesión de los agentes que lo reciben entero
#: lo más que corre una consulta de un módulo aquí (segundos): la de la página (`/lienzo/pedir`, `GET /modulos/…`), la
#: de una orden. La página espera 60: lo de adentro vence antes que lo de afuera (docs/contratos.md, «Los topes»)
ESPERA_CONSULTA = 30
#: lo que se espera por el bus una consulta a otra máquina (segundos, todo incluido): menos que `ESPERA_CONSULTA`, para
#: que la consulta de un módulo de aquí que le pregunta a la de otra máquina (con `?maquina=`) sepa cómo terminó antes
#: de que se le acabe la suya. Allá corre hasta este plazo, menos lo que tarda la respuesta en volver
ESPERA_CONSULTA_OTRA = 25


class ErrorDeModulo(ValueError):
    """El manifiesto no está, o dice algo que telar no entiende."""


class ErrorDeConsulta(ErrorDeModulo):
    """Una consulta que el módulo rechazó con un código suyo (`{"error", "codigo"}` en la salida, y sale con 1): 404
    no está, 409 cambió, 403 no te toca, 422 el pedido no sirve. Solo un 4xx: lo demás es una falla del módulo."""

    def __init__(self, texto: str, codigo: int):
        super().__init__(texto)
        self.codigo = codigo


def _rechazo(salida: str) -> tuple[str, int] | None:
    """(el error, su código) si lo que el módulo imprimió al salir con error es `{"error", "codigo"}` con un 4xx."""
    j = None
    # la salida entera, o su última línea (si antes imprimió otra cosa)
    for texto in dict.fromkeys((salida.strip(), (salida.strip().splitlines() or [""])[-1])):
        try:
            j = json.loads(texto)
            break
        except ValueError:
            continue
    if not isinstance(j, dict) or not isinstance(j.get("error"), str) or not j["error"].strip():
        return None
    codigo = j.get("codigo")
    if isinstance(codigo, bool) or not isinstance(codigo, int) or not 400 <= codigo < 500:
        return None
    return j["error"].strip()[:500], codigo


@dataclass(frozen=True, slots=True)
class Modulo:
    nombre: str
    carpeta: Path
    descripcion: str = ""
    #: sus vistas (`[vistas.<clave>]`, telar.vistas.Leida), ya con la clave que les toca en telar (`_vistas`)
    vistas: tuple = ()
    #: las secciones que declara en la forma de antes («pestana», «app», «resultado»): se leen como una vista, y avisan
    de_antes: tuple[str, ...] = ()
    #: nombre del proceso (ya con el del módulo) → su tabla
    periodicos: dict = field(default_factory=dict)
    #: verbo → {comando, descripcion, consulta}
    ordenes: dict = field(default_factory=dict)
    #: lo que corre al instalarlo y al actualizarlo
    instalar: tuple = ()
    #: lo que se les explica a los agentes (`[contexto] texto`): entero al arrancar a quien lo pide, y a los demás
    #: `contexto_corto` (telar.ordenes.agente)
    contexto: str = ""
    #: los programas que tiene que haber en el PATH (`[requiere] programas`)
    requiere: tuple = ()
    #: los tipos de objeto que trae (`[objetos.<tipo>]`): tipo → {ver, acciones, descripcion, esperando?, listar?, plural?}
    objetos: dict = field(default_factory=dict)
    #: lo que pide (`[permisos]`): leer, escribir y ordenes son tuplas, red es una tupla de sitios o un
    #: bool, y `otros` lo que esta versión no entiende. None si el manifiesto no lo dice. No se hace cumplir
    permisos: dict | None = None
    #: un fondo para la terminal de los hilos (`[fondo] archivo`): una página que se dibuja detrás de ella, aislada
    #: (`[terminal] fondo = "<módulo>"`). {archivo, nombre}; vacío si no trae
    fondo: dict = field(default_factory=dict)
    #: una fuente de fechas (`[fechas] comando`): un programa que las imprime en JSON, como un proveedor `fechas` de
    #: tipo `comando` (telar.proveedores.fechas). {comando, tiempo_maximo}; vacío si no trae
    fechas: dict = field(default_factory=dict)
    #: su ícono (`icono`, un PNG de su carpeta): el de su pestaña instalada como app (`/pestana/<nombre>/`); None si no trae
    icono: Path | None = None
    #: su pantalla de configuración (`[configurar] comando`): imprime una página, como la de su pestaña. {comando}; vacío
    #: si no trae
    configurar: dict = field(default_factory=dict)
    #: las ventanas que pide abrir en la página (`[ventanas]`, telar.servicios.ventanas): {consulta, acciones}, la consulta
    #: que las da y las que pueden correr sus botones; vacío si no trae
    ventanas: dict = field(default_factory=dict)

    @property
    def contexto_corto(self) -> str:
        """La línea para el agente que no recibe su `contexto` entero: qué es y cómo leerlo. Si el texto entero no es más
        largo que esa línea, va el texto: dice más y ocupa lo mismo o menos."""
        que = " ".join(self.descripcion.split()).rstrip(".")
        linea = (f"Módulo {self.nombre}" + (f": {que}" if que else "")
                 + f". Cómo se usa: `telar modulos contexto {self.nombre}`.")
        return self.contexto if len(self.contexto) <= len(linea) else linea

    @property
    def aviso_de_antes(self) -> str:
        """Lo que se le dice a quien lo tiene o lo escribe si su `modulo.toml` usa la forma de antes; "" si no."""
        return (f"declara {', '.join(f'[{s}]' for s in self.de_antes)}, la forma de antes de una vista (ahora, [vistas])"
                if self.de_antes else "")

    def claves_en(self, aparece: str) -> list[str]:
        """Las claves de sus vistas en ese lugar («pestana», «apps», «hilos», «dia» o «decisiones»)."""
        return [x.vista.clave for x in self.vistas if x.vista.aparece == aparece and x.cosa is not None]

    def faltan(self) -> list[str]:
        """Los programas de `[requiere]` que esta máquina no tiene."""
        import shutil

        return [p for p in self.requiere if not shutil.which(p)]

    @property
    def aporta(self) -> list[str]:
        """Lo que trae, en palabras: «pestaña», «app», «periódico nino34», «resultado», «orden medir»."""
        def vistas(aparece: str, palabra: str) -> list[str]:
            return [palabra + ("" if c == self.nombre else f" {c}") for c in self.claves_en(aparece)]

        return ([*vistas("pestana", "pestaña"), *(["configuración"] if self.configurar else []),
                 *vistas("apps", "app"), *vistas("hilos", "grupo de hilos"),
                 *[f"periódico {n}" for n in self.periodicos], *vistas("dia", "resultado"),
                 *vistas("decisiones", "línea en decisiones"),
                 *[f"orden {v}" + (" (consulta)" if o.get("consulta") else "") for v, o in self.ordenes.items()],
                 *[f"objetos {t}:" for t in self.objetos],
                 *(["contexto del agente"] if self.contexto else []), *(["fondo de la terminal"] if self.fondo else []),
                 *(["fechas"] if self.fechas else []), *(["ventanas"] if self.ventanas else [])])

    @property
    def pide(self) -> list[str]:
        """Lo que pide, en palabras, una cosa por elemento: «leer ~/datos», «red: psl.noaa.gov», «órdenes de
        telar: mensaje». Sin `[permisos]`, lo dice; con la tabla vacía, «nada fuera de su carpeta»."""
        return palabras_permisos(self.permisos)


def palabras_permisos(p: dict | None) -> list[str]:
    if p is None:
        return ["no dice qué pide (sin [permisos] en su modulo.toml)"]
    salida = [f"{verbo} {', '.join(p[clave])}" for clave, verbo in (("leer", "leer"), ("escribir", "escribir"))
              if p.get(clave)]
    red = p.get("red")
    if red is True:
        salida.append("red: cualquier sitio")
    elif red:
        salida.append("red: " + ", ".join(red))
    if p.get("ordenes"):
        salida.append("órdenes de telar: " + ", ".join(p["ordenes"]))
    salida += [f"«{k}» (esta versión de telar no lo entiende: {v!r})" for k, v in p.get("otros", {}).items()]
    # lo escribe el módulo y se lee antes de dar el sí: un carácter de control no borra ni tapa la línea
    return [visible(x) for x in salida] or ["nada fuera de su carpeta"]


def _permisos(nombre: str, datos) -> dict | None:
    """`[permisos]` validado. Una clave que esta versión no conoce no rompe el módulo (uno escrito para un telar
    más nuevo se sigue instalando), pero queda en `otros` y se muestra: lo que pide no se calla."""
    if datos is None:
        return None

    def lista(clave: str) -> tuple:
        # ordenadas y sin repetir: las mismas rutas en otro orden piden lo mismo (y `actualizar` no lo cuenta
        # como un cambio)
        v = datos.get(clave, [])
        if not isinstance(v, list) or not all(isinstance(x, str) and x.strip() for x in v):
            raise ErrorDeModulo(f"{nombre}: [permisos] {clave}: se esperaba una lista de textos")
        return tuple(sorted({x.strip() for x in v}))

    red = datos.get("red", False)
    if isinstance(red, bool):
        pass
    elif isinstance(red, list) and all(isinstance(x, str) and x.strip() for x in red):
        red = tuple(sorted({x.strip() for x in red})) or False  # ningún sitio es lo mismo que `false`
    else:
        raise ErrorDeModulo(f"{nombre}: [permisos] red: true, false o una lista de sitios")
    # «telar mensaje» y «mensaje» son lo mismo: la orden, sin el programa. «telar» solo no es ninguna orden
    ordenes = []
    for x in lista("ordenes"):
        palabras = x.split()
        palabras = palabras[1:] if palabras[0] == "telar" else palabras
        if not palabras:
            raise ErrorDeModulo(f"{nombre}: [permisos] ordenes: «{x}» no es una orden de telar (como «mensaje»)")
        ordenes.append(" ".join(palabras))
    return {"leer": lista("leer"), "escribir": lista("escribir"), "red": red,
            "ordenes": tuple(sorted(set(ordenes))), "otros": {k: v for k, v in datos.items() if k not in PERMISOS}}


def permisos_json(p: dict | None) -> dict | None:
    """`[permisos]` como va en `telar modulos --json`: listas, y `red` como lista o bool."""
    if p is None:
        return None
    salida = {k: (list(v) if isinstance(v, tuple) else v) for k, v in p.items() if k != "otros"}
    # lo que no se entiende va tal cual, salvo lo que JSON no sabe escribir (una fecha de TOML), como texto
    salida["otros"] = json.loads(json.dumps(p.get("otros", {}), ensure_ascii=False, default=str))
    return salida


def _ruta(carpeta: Path, valor: str) -> str:
    """Una ruta del manifiesto: relativa a la carpeta del módulo, o absoluta, o con ~."""
    p = Path(valor).expanduser()
    return str(p if p.is_absolute() else carpeta / p)


def _comando(carpeta: Path, comando: list[str]) -> list[str]:
    """El primer elemento de un comando, si es un archivo del módulo, va con su ruta absoluta."""
    primero = comando[0]
    if not Path(primero).is_absolute() and (carpeta / primero).exists():
        primero = str(carpeta / primero)
    return [primero, *comando[1:]]


def _rutas_de_vista(carpeta: Path, cuerpo: object) -> object:
    """El cuerpo de una vista con sus rutas de la carpeta del módulo: la de su comando (`pagina` en la forma de antes), su
    archivo, su memoria y su carpeta (una con ~ queda como se escribió: es de la máquina donde vive)."""
    if not isinstance(cuerpo, dict):
        return cuerpo
    c = dict(cuerpo)
    for campo in ("comando", "pagina"):
        if isinstance(c.get(campo), list) and c[campo] and all(isinstance(x, str) for x in c[campo]):
            c[campo] = _comando(carpeta, c[campo])
    for campo in ("archivo", "memoria"):
        if isinstance(c.get(campo), str) and c[campo]:
            c[campo] = _ruta(carpeta, c[campo])
    if isinstance(c.get("carpeta"), str) and c["carpeta"] and not c["carpeta"].startswith("~"):
        c["carpeta"] = _ruta(carpeta, c["carpeta"])
    return c


def _vistas(nombre: str, carpeta: Path, datos: dict, descripcion: str, antes: bool) -> tuple[tuple, tuple[str, ...]]:
    """Sus vistas (`[vistas.<clave>]`), leídas, y las secciones que están en la forma de antes (`[pestana]`, `[app]`,
    `[resultado]`), que con `antes` se leen como la vista que las reemplaza.

    Cómo se llama cada una en telar: la principal de un lugar lleva de clave el lugar (`[vistas.pestana]`,
    `[vistas.apps]`, `[vistas.hilos]`, `[vistas.dia]`, `[vistas.decisiones]`) y se llama como el módulo; otra cualquiera, `<módulo>-<clave>`, como
    un periódico. Así el manifiesto no repite el nombre del módulo, que quien lo instala puede cambiar."""
    from dataclasses import replace

    from telar import vistas as mod_vistas
    from telar.config import ErrorDeConfig

    viejas = tuple(s for s in mod_vistas.DE_ANTES_DEL_MODULO if datos.get(s))
    lugares = mod_vistas.LUGARES
    leidas, seccion = [], ""
    try:
        for seccion in viejas if antes else ():
            leidas.append(mod_vistas.leer_de_antes(mod_vistas.DE_ANTES_DEL_MODULO[seccion], nombre,
                                                   _rutas_de_vista(carpeta, datos[seccion]), seccion))
        for clave, cuerpo in datos.get("vistas", {}).items():
            seccion = donde = f"vistas.{clave}"
            if not isinstance(cuerpo, dict):
                raise ErrorDeConfig(f"{donde}: se esperaba una tabla, llegó {cuerpo!r}")
            aparece = mod_vistas.lugar(cuerpo, donde)
            if clave in lugares and clave != aparece:
                raise ErrorDeConfig(f"{donde}: la clave dice «{clave}» y aparece en «{aparece}»; la principal de un lugar lleva"
                                    f" su nombre ([vistas.{aparece}]), y otra, uno propio")
            if clave not in lugares and not NOMBRE.fullmatch(clave):
                raise ErrorDeConfig(f"{donde}: la clave va en minúsculas, sin espacios")
            if clave == nombre:
                raise ErrorDeConfig(f"{donde}: la que se llama como el módulo lleva de clave su lugar: [vistas.{aparece}]")
            leidas.append(mod_vistas.leer(nombre if clave in lugares else f"{nombre}-{clave}",
                                          _rutas_de_vista(carpeta, cuerpo), donde))
            v = leidas[-1].vista
            otra = next((x.vista for x in leidas[:-1] if (x.vista.clave, x.vista.aparece) == (v.clave, v.aparece)), None)
            if otra is not None:
                raise ErrorDeConfig(f"{donde}: ya está declarada como [{otra.donde}], la forma de antes: deja una sola")
    except ErrorDeConfig as e:
        raise ErrorDeModulo(f"{nombre}: la [{seccion}] de su {MANIFIESTO} no vale: {e}") from None
    salida = []
    for x in leidas:
        cosa = x.cosa
        if cosa is not None and x.vista.aparece == "apps" and not cosa.descripcion:
            cosa = replace(cosa, descripcion=descripcion)
        if cosa is not None and x.vista.aparece == "dia" and not cosa.nombre:
            cosa = replace(cosa, nombre=x.vista.clave)
        salida.append(replace(x, vista=replace(x.vista, modulo=nombre), cosa=cosa))
    return tuple(salida), viejas


def leer(nombre: str, carpeta: Path, *, antes: bool = True, texto: str | None = None) -> Modulo:
    """El módulo de esa carpeta, con sus rutas ya resueltas. Sin `antes`, lo que declara en la forma de antes de una vista
    (`[pestana]`, `[app]`, `[resultado]`) no se lee: solo queda anotado en `de_antes`. `texto`: lo que
    diría su `modulo.toml`, si todavía no se escribe (`telar vista --migrar`)."""
    if not NOMBRE.fullmatch(nombre):
        raise ErrorDeModulo(f"«{nombre}»: el nombre de un módulo va en minúsculas, sin espacios")
    carpeta = carpeta.expanduser().resolve()
    archivo = carpeta / MANIFIESTO
    try:
        datos = tomllib.loads(archivo.read_text(encoding="utf-8") if texto is None else texto)
    except FileNotFoundError:
        raise ErrorDeModulo(f"{nombre}: no hay {archivo}") from None
    except (OSError, tomllib.TOMLDecodeError) as e:
        raise ErrorDeModulo(f"{nombre}: {archivo}: {e}") from None
    sobra = set(datos) - _RAIZ
    if sobra:
        raise ErrorDeModulo(f"{nombre}: {MANIFIESTO} no conoce «{sorted(sobra)[0]}»")
    for clave in ("vistas", "pestana", "app", "resultado", "configurar", "periodicos", "ordenes", "instalar", "contexto",
                  "requiere", "objetos", "permisos", "fondo", "fechas", "ventanas"):
        if not isinstance(datos.get(clave, {}), dict):
            raise ErrorDeModulo(f"{nombre}: [{clave}] tiene que ser una tabla")

    periodicos = {}
    for sub, cuerpo in datos.get("periodicos", {}).items():
        if not isinstance(cuerpo, dict):
            raise ErrorDeModulo(f"{nombre}: [periodicos.{sub}] tiene que ser una tabla")
        periodicos[nombre if sub == nombre else f"{nombre}-{sub}"] = dict(cuerpo)

    ordenes = {}
    for verbo, cuerpo in datos.get("ordenes", {}).items():
        if not NOMBRE.fullmatch(verbo):
            raise ErrorDeModulo(f"{nombre}: [ordenes.{verbo}]: el verbo va en minúsculas, sin espacios")
        if not isinstance(cuerpo, dict) or not isinstance(cuerpo.get("comando"), list) or not cuerpo["comando"] \
                or not all(isinstance(w, str) for w in cuerpo["comando"]):
            raise ErrorDeModulo(f"{nombre}: [ordenes.{verbo}] comando: se esperaba una lista de palabras")
        sobra = set(cuerpo) - {"comando", "descripcion", "consulta"}
        if sobra:
            raise ErrorDeModulo(f"{nombre}: [ordenes.{verbo}] no conoce «{sorted(sobra)[0]}»")
        ordenes[verbo] = {"comando": _comando(carpeta, cuerpo["comando"]),
                          "descripcion": str(cuerpo.get("descripcion", "")).strip(),
                          "consulta": cuerpo.get("consulta") is True}

    instalar = datos.get("instalar", {})
    if instalar and (not isinstance(instalar.get("comando"), list) or not instalar["comando"]):
        raise ErrorDeModulo(f"{nombre}: [instalar] comando: se esperaba una lista de palabras")

    contexto = datos.get("contexto", {}).get("texto", "")
    if not isinstance(contexto, str):
        raise ErrorDeModulo(f"{nombre}: [contexto] texto: se esperaba un texto")
    contexto = " ".join(contexto.split())
    if len(contexto) > TOPE_CONTEXTO:
        raise ErrorDeModulo(f"{nombre}: [contexto] texto: hasta {TOPE_CONTEXTO} caracteres")

    requiere = datos.get("requiere", {}).get("programas", [])
    if not isinstance(requiere, list) or not all(isinstance(x, str) and x.strip() for x in requiere):
        raise ErrorDeModulo(f"{nombre}: [requiere] programas: se esperaba una lista de nombres de programa")

    objetos = {}
    for tipo, cuerpo in datos.get("objetos", {}).items():
        if not NOMBRE.fullmatch(tipo) or not isinstance(cuerpo, dict):
            raise ErrorDeModulo(f"{nombre}: [objetos.{tipo}]: el tipo va en minúsculas, y es una tabla")
        acciones = cuerpo.get("acciones", [])
        if not isinstance(acciones, list) or not all(isinstance(a, str) for a in acciones):
            raise ErrorDeModulo(f"{nombre}: [objetos.{tipo}] acciones: una lista de órdenes del módulo")
        # `esperando`, opcional: la consulta que da los suyos que esperan a la persona (telar.objetos, «Lo que espera»);
        # `listar`, opcional: la que da todos los suyos (telar objeto <tipo>:)
        esperando, listar = cuerpo.get("esperando"), cuerpo.get("listar")
        # `editar`, opcional: la que guarda lo que la persona corrige de su `entregable` en la ventana de una decisión
        # (telar.decisiones.entregable). No es una de sus `acciones`: solo la persona
        editar = cuerpo.get("editar")
        if editar is not None and editar in acciones:
            raise ErrorDeModulo(f"{nombre}: [objetos.{tipo}] editar: «{editar}» es de la persona, no va entre sus acciones")
        for verbo in [cuerpo.get("ver"), *acciones, *(v for v in (esperando, listar, editar) if v is not None)]:
            if not isinstance(verbo, str) or verbo not in ordenes or not ordenes[verbo]["consulta"]:
                raise ErrorDeModulo(f"{nombre}: [objetos.{tipo}]: «{verbo}» tiene que ser una de sus [ordenes] con consulta = true")
        # `plural`, opcional: cómo se llaman los suyos juntos en una lista (su fuente en telar buscar); sin él, el tipo
        plural = cuerpo.get("plural", "")
        if not isinstance(plural, str):
            raise ErrorDeModulo(f"{nombre}: [objetos.{tipo}] plural: se esperaba un texto")
        # `buscador`, opcional: los suyos también se buscan en ⌘K (no solo en Todo); necesita `listar`
        buscador = cuerpo.get("buscador", False)
        if not isinstance(buscador, bool) or (buscador and not listar):
            raise ErrorDeModulo(f"{nombre}: [objetos.{tipo}] buscador: true o false, y solo con listar")
        # `campos`, opcional: los que se cambian donde se ven (telar.campos), cada uno con `escribir = "<consulta>"`, la
        # consulta que lo escribe (sin ella, de solo lectura)
        from telar import campos as mod_campos

        try:
            campos_ = mod_campos.leer(cuerpo.get("campos"), f"[objetos.{tipo}.campos]")
        except mod_campos.ErrorDeCampos as e:
            raise ErrorDeModulo(f"{nombre}: {e}") from e
        for c in campos_:
            if c.escribir and (c.escribir not in ordenes or not ordenes[c.escribir]["consulta"]):
                raise ErrorDeModulo(f"{nombre}: [objetos.{tipo}.campos.{c.clave}] escribir: «{c.escribir}» tiene que ser una "
                                    "de sus [ordenes] con consulta = true")
        objetos[tipo] = {"ver": cuerpo["ver"], "acciones": tuple(acciones), "descripcion": str(cuerpo.get("descripcion", "")),
                         **({"esperando": esperando} if esperando else {}), **({"listar": listar} if listar else {}),
                         **({"editar": editar} if editar else {}),
                         **({"plural": " ".join(plural.split())} if plural.strip() else {}),
                         **({"buscador": True} if buscador else {}), **({"campos": campos_} if campos_ else {})}

    descripcion = datos.get("descripcion", "")
    if not isinstance(descripcion, str):
        raise ErrorDeModulo(f"{nombre}: descripcion: se esperaba un texto")
    icono = datos.get("icono")
    if icono is not None and (not isinstance(icono, str) or not icono.lower().endswith(".png")):
        raise ErrorDeModulo(f"{nombre}: icono: un .png de su carpeta")
    configurar = dict(datos.get("configurar", {}))
    if configurar:
        sobra = set(configurar) - {"comando"}
        if sobra:
            raise ErrorDeModulo(f"{nombre}: [configurar] no conoce «{sorted(sobra)[0]}»")
        if not isinstance(configurar.get("comando"), list) or not configurar["comando"] \
                or not all(isinstance(w, str) and w for w in configurar["comando"]):
            raise ErrorDeModulo(f"{nombre}: [configurar] comando: se esperaba una lista de palabras")
        configurar = {"comando": _comando(carpeta, configurar["comando"])}
    fondo = dict(datos.get("fondo", {}))
    if fondo:
        sobra = set(fondo) - {"archivo", "nombre"}
        if sobra:
            raise ErrorDeModulo(f"{nombre}: [fondo] no conoce «{sorted(sobra)[0]}»")
        if not isinstance(fondo.get("archivo"), str) or not fondo["archivo"].endswith((".html", ".htm")):
            raise ErrorDeModulo(f"{nombre}: [fondo] archivo: una página .html de su carpeta")
        fondo = {"archivo": str(_ruta(carpeta, fondo["archivo"])), "nombre": str(fondo.get("nombre") or nombre)}

    fechas = dict(datos.get("fechas", {}))
    if fechas:
        sobra = set(fechas) - {"comando", "tiempo_maximo", "escribir", "editables"}
        if sobra:
            raise ErrorDeModulo(f"{nombre}: [fechas] no conoce «{sorted(sobra)[0]}»")
        if not isinstance(fechas.get("comando"), list) or not fechas["comando"] \
                or not all(isinstance(w, str) and w for w in fechas["comando"]):
            raise ErrorDeModulo(f"{nombre}: [fechas] comando: se esperaba una lista de palabras")
        fechas["comando"] = _comando(carpeta, fechas["comando"])
        if "escribir" in fechas:
            if not isinstance(fechas["escribir"], list) or not fechas["escribir"] \
                    or not all(isinstance(w, str) and w for w in fechas["escribir"]):
                raise ErrorDeModulo(f"{nombre}: [fechas] escribir: se esperaba una lista de palabras")
            fechas["escribir"] = _comando(carpeta, fechas["escribir"])

    ventanas = dict(datos.get("ventanas", {}))
    if ventanas:
        sobra = set(ventanas) - {"consulta", "acciones"}
        if sobra:
            raise ErrorDeModulo(f"{nombre}: [ventanas] no conoce «{sorted(sobra)[0]}»")
        acciones = ventanas.get("acciones", [])
        if not isinstance(acciones, list) or not all(isinstance(a, str) for a in acciones):
            raise ErrorDeModulo(f"{nombre}: [ventanas] acciones: una lista de consultas del módulo")
        for verbo in [ventanas.get("consulta"), *acciones]:
            if not isinstance(verbo, str) or verbo not in ordenes or not ordenes[verbo]["consulta"]:
                raise ErrorDeModulo(f"{nombre}: [ventanas]: «{verbo}» tiene que ser una de sus [ordenes] con consulta = true")
        ventanas = {"consulta": ventanas["consulta"], "acciones": tuple(dict.fromkeys(acciones))}

    vistas, de_antes = _vistas(nombre, carpeta, datos, descripcion.strip(), antes)
    return Modulo(nombre=nombre, carpeta=carpeta, descripcion=descripcion.strip(), vistas=vistas, de_antes=de_antes, fondo=fondo,
                  periodicos=periodicos, ordenes=ordenes,
                  instalar=tuple(_comando(carpeta, instalar["comando"])) if instalar else (), contexto=contexto,
                  requiere=tuple(x.strip() for x in requiere), objetos=objetos,
                  permisos=_permisos(nombre, datos.get("permisos")), fechas=fechas,
                  icono=Path(_ruta(carpeta, icono)) if icono else None, configurar=configurar, ventanas=ventanas)


# ── correr sus órdenes ─────────────────────────────────────────────────────────────

def entorno(config, m: Modulo) -> dict:
    """Lo que un módulo sabe de telar, en su entorno."""
    from telar import bus as mod_bus

    from telar.perfil import ruta_de_repo

    # la ruta absoluta (una relativa, desde la raíz): el módulo no sabe desde dónde se escribió
    repos = [{"nombre": r.nombre, "ruta": str(ruta_de_repo(config, r)), "perfil": str(r.perfil or "")}
             for r in getattr(config, "repos", ()) or ()]
    maquina = mod_bus.maquina(config) if getattr(config, "bus", None) is not None else ""
    # los mundos, para que el módulo clasifique lo suyo (un chat de trabajo es de trabajo): su nombre y sus etiquetas
    mundos = [{"nombre": x.nombre, "etiquetas": list(x.etiquetas)} for x in getattr(config, "mundos", ()) or ()]
    return {**os.environ, "TELAR_RAIZ": str(Path(config.raiz).expanduser()), "TELAR_REPOS": json.dumps(repos),
            "TELAR_MAQUINA": maquina, "TELAR_MODULO": str(m.carpeta), "TELAR_PERSONA": persona(config),
            "TELAR_MUNDOS": json.dumps(mundos, ensure_ascii=False)}


def persona(config) -> str:
    """Quién es la persona de esta máquina para un módulo: `TELAR_PERSONA` si ya viene en el entorno (como
    `TELAR_RAIZ` le gana a `raiz`: una prueba la fija así), si no la de `[bus] persona`, o el usuario del sistema."""
    import getpass

    try:
        return (os.environ.get("TELAR_PERSONA", "").strip()
                or str(getattr(getattr(config, "bus", None), "persona", "") or "").strip() or getpass.getuser())
    except (KeyError, OSError):  # sin usuario en el sistema (un contenedor): que el módulo decida
        return ""


def buscar(config, nombre: str) -> Modulo | None:
    return next((m for m in getattr(config, "modulos", ()) if m.nombre == nombre), None)


def vista_de(config, clave: str, aparece: str) -> Modulo | None:
    """El módulo que trae la vista `clave` en ese lugar (`aparece`); None si no es de un módulo (se declaró a mano). Un
    nombre declarado a mano y por un módulo a la vez es un error de la configuración, así que basta."""
    return next((m for m in getattr(config, "modulos", ()) if clave in m.claves_en(aparece)), None)


def entorno_de(config, clave: str, aparece: str) -> dict | None:
    """El entorno con que corre la página de una vista de un módulo (su pestaña, su app). None si no es de un módulo:
    corre con el de telar."""
    m = vista_de(config, clave, aparece)
    return entorno(config, m) if m is not None else None


def correr_orden(config, m: Modulo, argv: list[str]) -> int:
    """`telar <modulo> <verbo> …` en la terminal. Sin verbo, la lista de sus órdenes."""
    if not argv or argv[0] in ("-h", "--help"):
        print(f"telar {m.nombre} <orden>" + (f" — {m.descripcion}" if m.descripcion else ""))
        for verbo, o in m.ordenes.items():
            print(f"  {verbo:<12}{o['descripcion']}")
        return 0 if argv else 1
    o = m.ordenes.get(argv[0])
    if o is None:
        raise ErrorDeModulo(f"{m.nombre} no tiene la orden «{argv[0]}»: tiene {', '.join(m.ordenes) or 'ninguna'}")
    import subprocess

    try:
        return subprocess.run([*o["comando"], *argv[1:]], env=entorno(config, m)).returncode
    except OSError as e:
        raise ErrorDeModulo(f"{m.nombre} {argv[0]}: {e}") from None


def consultar(config, nombre: str, verbo: str, params: dict, *, espera: float = ESPERA_CONSULTA) -> dict:
    """Una orden `consulta` de un módulo de aquí: los parámetros por la entrada, un objeto JSON de vuelta. `espera`:
    lo más que corre (segundos); pasado eso se corta."""
    m = buscar(config, nombre)
    if m is None:
        raise ErrorDeModulo(f"aquí no está instalado el módulo «{nombre}»")
    o = m.ordenes.get(verbo)
    if o is None or not o["consulta"]:
        raise ErrorDeModulo(f"{nombre} no tiene la consulta «{verbo}»")
    import subprocess  # aquí y no arriba: la configuración carga este módulo en cada orden, y los ganchos corren seguido

    try:
        r = subprocess.run(o["comando"], input=json.dumps(params, ensure_ascii=False), capture_output=True, text=True,
                           cwd=m.carpeta, env={**entorno(config, m), "TELAR_CONSULTA": "1"}, timeout=espera)
    except subprocess.TimeoutExpired:
        raise ErrorDeModulo(f"{nombre} {verbo}: no respondió en {espera:.0f} s") from None
    except OSError as e:
        raise ErrorDeModulo(f"{nombre} {verbo}: {e}") from None
    if r.returncode != 0:
        # lo que el módulo rechaza con su código (409: cambió desde que se leyó) llega con ese código, no como falla
        rechazo = _rechazo(r.stdout)
        if rechazo:
            raise ErrorDeConsulta(*rechazo)
        raise ErrorDeModulo(f"{nombre} {verbo}: " + ((r.stderr or r.stdout).strip().splitlines() or ["falló"])[-1][:300])
    try:
        salida = json.loads(r.stdout)
    except ValueError:
        raise ErrorDeModulo(f"{nombre} {verbo}: no devolvió JSON") from None
    if not isinstance(salida, dict):
        raise ErrorDeModulo(f"{nombre} {verbo}: se esperaba un objeto JSON")
    return salida


# ── instalados ─────────────────────────────────────────────────────────────────────

INSTALADOS = "modulos.toml"


def _datos() -> Path:
    base = os.environ.get("XDG_DATA_HOME")
    return (Path(base) if base else Path.home() / ".local" / "share") / "telar" / "modulos"


def ruta_instalados(origen_config: Path | None) -> Path:
    """`modulos.toml`, al lado de la configuración."""
    from telar.config import ruta_config

    return Path(origen_config or ruta_config()).parent / INSTALADOS


def leer_instalados(ruta: Path) -> dict:
    """nombre → {carpeta, fuente, version, enlazado}. {} si no hay archivo."""
    try:
        datos = tomllib.loads(ruta.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except (OSError, tomllib.TOMLDecodeError) as e:
        raise ErrorDeModulo(f"{ruta}: {e}") from None
    return {k: v for k, v in datos.items() if isinstance(v, dict)}


def sin_credenciales(fuente: str) -> str:
    """La fuente sin la parte `usuario:clave@` de una URL: se ve de dónde viene, no con qué se entra.

    `telar modulo instalar https://ana:token@host/…` deja esa URL en `modulos.toml` (y `git remote
    get-url origin` la devuelve igual). Una carpeta o una dirección `git@host:…` quedan como están."""
    from urllib.parse import urlsplit, urlunsplit

    try:
        partes = urlsplit(fuente)
    except ValueError:
        return fuente
    if not partes.scheme or "@" not in partes.netloc:
        return fuente
    return urlunsplit(partes._replace(netloc=partes.netloc.rsplit("@", 1)[1]))


def procedencia(anotado: dict | None) -> dict:
    """De dónde vino un módulo, de lo que anotó `telar modulo` en `modulos.toml` (`anotado`, su tabla, o
    None si se declaró a mano): `instalado`, `fuente` (sin credenciales), `version` y `enlazado`.

    El archivo no se edita a mano, pero si alguien lo hace no se le cree cualquier cosa: `enlazado` es
    verdadero solo si dice `true` (el texto "false" no lo es)."""
    d = anotado if isinstance(anotado, dict) else {}
    version = d.get("version")
    return {"instalado": bool(d), "fuente": sin_credenciales(str(d.get("fuente") or "")),
            "version": version if isinstance(version, str) else "", "enlazado": d.get("enlazado") is True}


def linea_procedencia(p: dict) -> str:
    """Lo de `procedencia` para leer: «fuente @ version», «fuente» si no hay versión anotada (uno enlazado
    fuera de git), o «(a mano)»."""
    if not p["instalado"]:
        return "(a mano)"
    return " @ ".join(x for x in (p["fuente"], p["version"]) if x) or "(sin fuente anotada)"


def _escribir_instalados(ruta: Path, instalados: dict) -> None:
    lineas = ["# Los módulos que instaló `telar modulo`. Lo escribe esa orden: no lo edites a mano.", ""]
    for nombre, d in sorted(instalados.items()):
        lineas.append(f"[{nombre}]")
        for k in ("carpeta", "fuente", "version", "ref", "catalogo", "instalado"):
            if d.get(k):
                lineas.append(f"{k} = {json.dumps(str(d[k]), ensure_ascii=False)}")
        if d.get("enlazado"):
            lineas.append("enlazado = true")
        if d.get("activo") is False:
            lineas.append("activo = false")
        if isinstance(d.get("pide"), list):
            # lo que pedía cuando se instaló (o se actualizó por última vez), en palabras: contra eso compara
            # `actualizar`. Una lista de JSON de textos es TOML válido
            lineas.append(f"pide = {json.dumps([str(x) for x in d['pide']], ensure_ascii=False)}")
        lineas.append("")
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_suffix(".tmp")
    tmp.write_text("\n".join(lineas), encoding="utf-8")
    tmp.replace(ruta)


def _git(carpeta: Path | None, *args: str) -> subprocess.CompletedProcess:
    import subprocess

    return subprocess.run(["git", *(["-C", str(carpeta)] if carpeta else []), *args], capture_output=True, text=True)


def _nombre_de_fuente(fuente: str) -> str:
    base = re.sub(r"\.git$", "", fuente.rstrip("/").rsplit("/", 1)[-1].rsplit(":", 1)[-1]).lower()
    return re.sub(r"[^a-z0-9_-]", "-", base.removeprefix("telar-")) or "modulo"


def _bajar_ref(origen: str, destino: Path, ref: str) -> None:
    """Un clon en `ref` (una etiqueta o una rama: --branch; un commit: el clon entero y checkout)."""
    r = _git(None, "clone", "-q", "--depth", "1", "--branch", ref, origen, str(destino))
    if r.returncode == 0:
        return
    import shutil

    shutil.rmtree(destino, ignore_errors=True)
    r = _git(None, "clone", "-q", origen, str(destino))
    if r.returncode != 0:
        raise ErrorDeModulo(f"git clone {origen}: {(r.stderr or r.stdout).strip()[-300:]}")
    c = _git(destino, "checkout", "-q", ref)
    if c.returncode != 0:
        shutil.rmtree(destino, ignore_errors=True)
        raise ErrorDeModulo(f"{origen} no tiene «{ref}» (ni etiqueta, ni rama, ni commit)")


def preparar(fuente: str, *, nombre: str = "", enlazar: bool = False, ref: str = "", antes: bool = True) -> tuple[Modulo, dict]:
    """Baja (o ubica, con `enlazar`) el módulo y lee su manifiesto, sin anotarlo todavía: lo que se va a
    instalar, para mostrarlo antes. Devuelve el módulo y lo que se anotaría. `ref`: en esa etiqueta o commit
    (la de un catálogo), no en la rama de siempre. `antes`: como en `leer`."""
    from datetime import date

    local = Path(fuente).expanduser()
    if enlazar:
        if not (local / MANIFIESTO).is_file():
            raise ErrorDeModulo(f"--enlazar: {local} no tiene {MANIFIESTO}")
        carpeta = local.resolve()
        nombre = nombre or _manifiesto_nombre(carpeta) or _nombre_de_fuente(str(carpeta))
        version = _git(carpeta, "rev-parse", "--short", "HEAD").stdout.strip()
        return leer(nombre, carpeta, antes=antes), {"carpeta": str(carpeta), "fuente": _fuente_de(carpeta), "version": version,
                                       "instalado": date.today().isoformat(), "enlazado": True}
    origen = str(local.resolve()) if local.is_dir() else fuente
    provisorio = _datos() / f".bajando-{os.getpid()}"
    if provisorio.exists():
        import shutil

        shutil.rmtree(provisorio)
    provisorio.parent.mkdir(parents=True, exist_ok=True)
    if ref:
        _bajar_ref(origen, provisorio, ref)
    else:
        r = _git(None, "clone", "-q", "--depth", "1", origen, str(provisorio))
        if r.returncode != 0:
            raise ErrorDeModulo(f"git clone {origen}: {(r.stderr or r.stdout).strip()[-300:]}")
    nombre = nombre or _manifiesto_nombre(provisorio) or _nombre_de_fuente(origen)
    try:
        m = leer(nombre, provisorio, antes=antes)
    except ErrorDeModulo:
        import shutil

        shutil.rmtree(provisorio, ignore_errors=True)
        raise
    version = _git(provisorio, "rev-parse", "--short", "HEAD").stdout.strip()
    return m, {"carpeta": str(_datos() / nombre), "fuente": origen, "version": version, "ref": ref,
               "instalado": date.today().isoformat(), "provisorio": str(provisorio)}


def _manifiesto_nombre(carpeta: Path) -> str:
    try:
        v = tomllib.loads((carpeta / MANIFIESTO).read_text(encoding="utf-8")).get("nombre", "")
    except (OSError, tomllib.TOMLDecodeError):
        return ""
    return v if isinstance(v, str) and NOMBRE.fullmatch(v) else ""


def _correr_instalar(m: Modulo, carpeta: Path) -> None:
    if not m.instalar:
        return
    comando = [str(carpeta / Path(w).relative_to(m.carpeta)) if Path(w).is_absolute() and Path(w).is_relative_to(m.carpeta)
               else w for w in m.instalar]
    import subprocess

    r = subprocess.run(comando, cwd=carpeta, capture_output=True, text=True, timeout=600)
    if r.returncode != 0:
        raise ErrorDeModulo(f"{m.nombre}: [instalar] falló: " + ((r.stderr or r.stdout).strip().splitlines() or [""])[-1][:300])


def confirmar_instalacion(ruta: Path, m: Modulo, anotar: dict) -> Path:
    """Deja el módulo en su carpeta, corre su `[instalar]` y lo anota en `modulos.toml`."""
    import shutil

    instalados = leer_instalados(ruta)
    if m.nombre in instalados:
        shutil.rmtree(anotar.get("provisorio", ""), ignore_errors=True) if anotar.get("provisorio") else None
        raise ErrorDeModulo(f"ya está instalado «{m.nombre}»: telar modulo actualizar {m.nombre}, o quitar")
    if m.faltan():
        if anotar.get("provisorio"):
            shutil.rmtree(anotar["provisorio"], ignore_errors=True)
        raise ErrorDeModulo(f"{m.nombre} necesita {', '.join(m.faltan())}, y esta máquina no lo tiene en el PATH")
    carpeta = Path(anotar["carpeta"])
    if anotar.get("provisorio"):
        if carpeta.exists():
            shutil.rmtree(anotar["provisorio"], ignore_errors=True)
            raise ErrorDeModulo(f"ya hay una carpeta {carpeta}: bórrala o elige otro --nombre")
        Path(anotar.pop("provisorio")).rename(carpeta)
    try:
        _correr_instalar(m, carpeta)
    except ErrorDeModulo:
        if not anotar.get("enlazado"):
            shutil.rmtree(carpeta, ignore_errors=True)
        raise
    instalados[m.nombre] = {**anotar, "pide": m.pide}  # lo que se mostró antes del sí
    _escribir_instalados(ruta, instalados)
    return carpeta


def _fuente_de(carpeta: Path) -> str:
    """El repositorio remoto de la carpeta si el módulo es ese repositorio entero; si no, la carpeta."""
    raiz_git = _git(carpeta, "rev-parse", "--show-toplevel").stdout.strip()
    if raiz_git and Path(raiz_git).resolve() == carpeta:
        remoto = _git(carpeta, "remote", "get-url", "origin").stdout.strip()
        if remoto:
            return remoto
    return str(carpeta)


def adoptar(ruta: Path, config_ruta: Path, nombre: str) -> str:
    """Un módulo declarado a mano (`[modulos.<nombre>]` en la configuración) pasa a `modulos.toml`, enlazado
    a la carpeta donde está: desde ahí se actualiza y se quita como los demás. Su bloque sale de la
    configuración, que queda respaldada al lado (`config.toml.antes-adoptar-<nombre>`)."""
    from datetime import date

    texto = config_ruta.read_text(encoding="utf-8")
    datos = tomllib.loads(texto).get("modulos", {}).get(nombre)
    if not isinstance(datos, dict) or not isinstance(datos.get("carpeta"), str):
        raise ErrorDeModulo(f"«{nombre}» no está declarado a mano en {config_ruta}")
    carpeta = Path(datos["carpeta"]).expanduser().resolve()
    m = leer(nombre, carpeta)
    instalados = leer_instalados(ruta)
    if nombre in instalados:
        raise ErrorDeModulo(f"«{nombre}» ya está en {ruta}")
    instalados[nombre] = {"carpeta": str(carpeta), "fuente": _fuente_de(carpeta), "enlazado": True,
                          "version": _git(carpeta, "rev-parse", "--short", "HEAD").stdout.strip(),
                          "instalado": date.today().isoformat(), "pide": m.pide}
    # el bloque, de su cabecera hasta la siguiente tabla (con los comentarios que lo preceden pegados)
    lineas = texto.split("\n")
    i = next(k for k, l in enumerate(lineas) if l.strip() == f"[modulos.{nombre}]")
    j = next((k for k in range(i + 1, len(lineas)) if lineas[k].lstrip().startswith("[")), len(lineas))
    while j > i + 1 and (not lineas[j - 1].strip() or lineas[j - 1].lstrip().startswith("#")):
        j -= 1  # los comentarios y blancos del final son de la tabla siguiente
    respaldo = config_ruta.with_name(f"{config_ruta.name}.antes-adoptar-{nombre}")
    respaldo.write_text(texto, encoding="utf-8")
    nuevo = "\n".join(lineas[:i] + lineas[j:]).replace("\n\n\n\n", "\n\n")
    _escribir_instalados(ruta, instalados)
    tmp = config_ruta.with_suffix(".tmp")
    tmp.write_text(nuevo, encoding="utf-8")
    tmp.replace(config_ruta)
    return f"{m.nombre}: adoptado, enlazado a {carpeta} (la configuración de antes, en {respaldo.name})"


def activar(ruta: Path, nombre: str, si: bool) -> str:
    """Lo enciende o lo apaga sin desinstalarlo: apagado, la configuración no lo carga (no aporta nada)."""
    instalados = leer_instalados(ruta)
    d = instalados.get(nombre)
    if d is None:
        raise ErrorDeModulo(f"«{nombre}» no lo instaló telar modulo (uno declarado a mano se apaga quitándolo de la "
                            "configuración)")
    if (d.get("activo") is not False) == si:
        return f"{nombre}: ya estaba {'activo' if si else 'apagado'}"
    instalados[nombre] = {**{k: v for k, v in d.items() if k != "activo"}, **({} if si else {"activo": False})}
    _escribir_instalados(ruta, instalados)
    return f"{nombre}: {'activo' if si else 'apagado (sigue instalado: telar modulos activar ' + nombre + ')'}"


def actualizar(ruta: Path, nombre: str, *, ref: str = "") -> str:
    """git pull y su [instalar] de nuevo; uno de un catálogo (con `ref`), a la versión que diga ahora (`ref`)."""
    instalados = leer_instalados(ruta)
    d = instalados.get(nombre)
    if d is None:
        raise ErrorDeModulo(f"«{nombre}» no lo instaló telar modulo")
    carpeta = Path(d["carpeta"])
    antes = d.get("version", "")
    # lo que pedía: lo anotado al instalarlo (o en la última actualización), que es lo que se vio. Uno anotado
    # por un telar de antes no lo tiene: vale el manifiesto de antes del pull (en uno enlazado no hay pull, y
    # entonces no hay con qué comparar hasta la próxima vez)
    pedia = d.get("pide")
    if not (isinstance(pedia, list) and all(isinstance(x, str) for x in pedia)):
        try:
            pedia = leer(nombre, carpeta).pide
        except ErrorDeModulo:
            pedia = None  # el de antes no se leía: no hay con qué comparar
    if not d.get("enlazado") and (ref or d.get("ref")):
        # de un catálogo: a esa etiqueta o commit, no a la punta de la rama
        objetivo = ref or d["ref"]
        f = _git(carpeta, "fetch", "-q", "--tags", "origin")
        if f.returncode != 0:
            raise ErrorDeModulo(f"git fetch en {carpeta}: {(f.stderr or f.stdout).strip()[-300:]}")
        c = _git(carpeta, "checkout", "-q", objetivo)
        if c.returncode != 0:
            _git(carpeta, "fetch", "-q", "--unshallow")
            c = _git(carpeta, "checkout", "-q", objetivo)
            if c.returncode != 0:
                raise ErrorDeModulo(f"{nombre}: no encuentro «{objetivo}» en su repositorio")
        d = {**d, "ref": objetivo}
    elif not d.get("enlazado"):
        r = _git(carpeta, "pull", "-q", "--ff-only")
        if r.returncode != 0:
            raise ErrorDeModulo(f"git pull en {carpeta}: {(r.stderr or r.stdout).strip()[-300:]}")
    ahora = _git(carpeta, "rev-parse", "--short", "HEAD").stdout.strip()
    m = leer(nombre, carpeta)
    _correr_instalar(m, carpeta)
    instalados[nombre] = {**d, "version": ahora, "pide": m.pide}
    _escribir_instalados(ruta, instalados)
    linea = f"{nombre}: {antes} → {ahora}" if antes != ahora else f"{nombre}: ya estaba al día ({ahora})"
    if pedia is not None and pedia != m.pide:
        # no se pregunta (actualizar nunca preguntó), pero se dice: lo que pide ahora no es lo que se vio. Sale
        # después de su [instalar], que ya corrió con la versión nueva
        linea += "\n    lo que pide cambió: " + "; ".join(m.pide) + "\n    (antes: " + "; ".join(pedia) + ")"
    return linea


def quitar(ruta: Path, nombre: str) -> str:
    import shutil

    instalados = leer_instalados(ruta)
    d = instalados.pop(nombre, None)
    if d is None:
        raise ErrorDeModulo(f"«{nombre}» no lo instaló telar modulo")
    _escribir_instalados(ruta, instalados)
    carpeta = Path(d["carpeta"])
    if not d.get("enlazado") and carpeta.is_relative_to(_datos()) and carpeta.exists():
        shutil.rmtree(carpeta)
        return f"quitado {nombre} (y su carpeta {carpeta})"
    return f"quitado {nombre} (su carpeta {carpeta} queda: no la bajó telar)"
