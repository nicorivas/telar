"""Agentes residentes: carpetas de un repositorio donde vive un agente con su memoria y su bitácora.

Con `[agentes] carpeta = "agentes"`, cada subcarpeta de esa carpeta que tenga un `CLAUDE.md` es un
agente (las que empiezan con `_` o `.`, como una plantilla, no). telar lo muestra como una sección
más de la lista, dentro del grupo «agentes»: sus hilos debajo y un home que telar arma solo, sin
que el agente escriba nada:

    quién es     el primer párrafo de su CLAUDE.md
    bitácora     sus entradas, la más nueva arriba («## AAAA-MM-DD HH:MM — título» con su cuerpo,
                 o una línea «AAAA-MM-DD HH:MM — texto» por encargo)
    memoria      el índice memoria/MEMORY.md, cada recuerdo con su archivo
    archivos     CLAUDE.md, README.md, bitácora e índice, para abrirlos

Sus hilos son el que lleva su nombre, los vinculados a su carpeta (no a una subcarpeta) y los que declare
`[agentes.<carpeta>] hilos` (un nombre exacto, o un prefijo si termina en `*`). `[agentes.<carpeta>]
home` es un comando que imprime una página (docs/contratos.md): sus bloques van arriba de los que
arma telar. El nombre del agente es el título del README de su carpeta, o el de la carpeta.

Un agente parte en su carpeta, no donde diga `[agente] carpeta`: así carga su CLAUDE.md al arrancar.

Su definición, si la tiene, es un `agente.toml` al lado de su CLAUDE.md (docs/propuestas/agente-como-definicion.md):

    nombre = "Faro"          pisa el título del README
    para = "…"               cuándo encargarle algo, en una o dos frases
    modelo = "opus"          el modelo de su sesión, si el motor sabe elegirlo (`argumentos_de`)
    residente = "a-pedido"   siempre (el nodo lo mantiene abierto y lo reabre), a-pedido (se abre cuando le llega
                             algo: el de siempre) o no (lo que le llega espera; un encargo explícito lo abre).
                             true es a-pedido y false es no, como antes
    hilos = ["Faro *"]       otros hilos que son suyos (un nombre, o un prefijo que termina en *)
    lugar = "servidor"       la máquina donde vive (aqui, o el nombre de un remoto): lo que antes era `en`
    publico = true           sus hilos salen en el directorio de las otras personas y reciben su correo
    icono = "☼"              uno o dos caracteres: la lista lo pone junto a cada hilo suyo
    mundo = "personal"       el de `[mundos]` del que es: solo se ve con ese mundo puesto (o ambos). Le gana a
                             la ruta de su carpeta y a las etiquetas de su hilo, en cada máquina que declare ese
                             mundo (`mundos.de_agente`); en una que no lo declara, sin clasificar
    contexto = ["registro"]  los módulos cuyo `[contexto]` recibe entero al arrancar; de los demás, una línea
    fuera_de_su_mundo = "esconder"   qué pasa con él (su hilo, sus hijos, lo que espera de él, lo de su carpeta) con
                             otro mundo puesto: «esconder» (el de fábrica: como lo demás de otro mundo, no sale en
                             ninguna parte; solo ⚙ lo nombra) o «ver» (sale en todos los mundos, como uno sin
                             clasificar). Se cambia en ⚙ mundos (`poner_fuera`). El «al-final» de antes se lee como
                             «esconder»
    [politica]               lo que su sesión puede hacer sin preguntar, lo que pregunta y lo que no:
    permite = ["Bash(git status:*)", "Edit"]      reglas de permiso del motor (las de Claude Code), que telar
    pregunta = ["Bash(git push:*)"]               le pasa al abrir su sesión (`--settings`), sin tocar el
    niega = ["Read(~/.ssh/**)"]                   settings.json de nadie

La configuración de la máquina (`[agentes.<carpeta>]`) pisa lo que haga falta ahí: su `en` gana sobre `lugar`, y
sus `hilos` y `argumentos` se suman. `instrucciones`, `memoria` y `capacidades` se aceptan y se muestran, todavía
sin uso.
Sin el archivo todo es como antes. Uno con errores no apaga al agente: lo que no se lee se ignora y queda
en `problemas`, que muestran `telar agentes` y `telar doctor`.
"""

from __future__ import annotations

import re
import tomllib
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path

#: el prefijo de la clave de sección de un agente: `agente:secretaria`
PREFIJO = "agente:"
#: cuántas entradas de bitácora muestra el home, y cuánto de cada cuerpo
ENTRADAS = 40
CUERPO = 1200

_ENTRADA = re.compile(r"^(?:#{2,3}\s+|-\s+)?(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?\s*[—–-]\s*(.+?)\s*$")
#: el archivo de su definición, al lado de su CLAUDE.md
DEFINICION = "agente.toml"
#: los campos que telar usa hoy, y los que acepta y muestra sin usarlos todavía (primitivas.md, «Qué es un agente»)
USADOS = ("nombre", "para", "modelo", "residente", "hilos", "lugar", "publico", "politica", "icono", "mundo",
          "fuera_de_su_mundo", "contexto")
SIN_USO = ("instrucciones", "memoria", "capacidades")
#: cómo está un residente (docs/propuestas/disparadores.md, decisión 7): siempre vivo, abierto cuando le llega
#: algo (el de siempre), o esperando a que lo abra la persona
PRESENCIAS = ("siempre", "a-pedido", "no")
#: qué pasa con un agente fuera de su mundo (`fuera_de_su_mundo`): el de fábrica primero
FUERAS = ("esconder", "ver")
#: el valor de antes (en el modo todo, al final): ya no existe y se lee como el de fábrica; `telar doctor` lo dice
FUERA_DE_ANTES = "al-final"
#: las listas de su `[politica]`, y cómo se llaman en los permisos de Claude Code
POLITICA = {"permite": "allow", "pregunta": "ask", "niega": "deny"}
#: «una o dos frases»: más que esto se acepta, con aviso
PARA_LARGO = 300

def _con_control(texto: str) -> bool:
    """Si trae caracteres de control (un NUL, un ESC, un tabulador): llegan por los escapes de TOML
    (`\\u0000`) y terminarían en el argv de su sesión, en el nombre de su ventana o crudos en la terminal."""
    return any(unicodedata.category(c) == "Cc" for c in texto)


def ficha(nombre: str) -> str:
    """El nombre como lo ven el bus y la casilla (bus.ficha): «FARO», «Faro.» y «faro» son el mismo."""
    from telar import casilla

    return casilla.nombre_de_carpeta(nombre)


_RECUERDO = re.compile(r"^\s*[-*]\s+\[([^\]]+)\]\(([^)]+)\)\s*(?:[—–-]\s*(.*))?$")


@dataclass(frozen=True)
class Agente:
    clave: str
    nombre: str
    carpeta: Path
    hilos: tuple[str, ...] = ()
    home: tuple[str, ...] = ()
    argumentos: tuple[str, ...] = ()
    #: dónde vive, si no es donde dice `[agentes] en` (ver config.AgenteExtra.en)
    en: str = ""
    # lo que dice su agente.toml (`definicion`, si lo tiene); sin él, los valores de siempre
    para: str = ""
    modelo: str = ""
    #: siempre, a-pedido o no (PRESENCIAS)
    presencia: str = "a-pedido"
    #: si sus hilos son públicos: salen en el directorio de las otras personas y les llega su correo
    publico: bool = False
    #: uno o dos caracteres que la lista pone junto a cada hilo suyo; sin él, la inicial de su nombre
    icono: str = ""
    #: el mundo de `[mundos]` que declara (`mundo = "personal"`); "" si no declara ninguno (va por su carpeta)
    mundo: str = ""
    #: qué pasa con él con otro mundo puesto (FUERAS): esconder (el de fábrica) o ver
    fuera_de_su_mundo: str = FUERAS[0]
    #: los módulos cuyo `[contexto]` recibe entero al arrancar (de los demás, una línea: telar.ordenes.agente)
    contexto: tuple[str, ...] = ()
    #: su `[politica]`: {permite, pregunta, niega} → reglas de permiso del motor
    politica: dict = field(default_factory=dict, compare=False, hash=False)
    definicion: Path | None = None
    #: el nombre que tendría sin agente.toml (el del README o la carpeta): si difiere, se renombró
    nombre_de_antes: str = ""
    #: los campos declarados que telar todavía no usa, tal cual
    sin_uso: dict = field(default_factory=dict, compare=False, hash=False)
    #: lo que no se pudo leer o se ignoró de su agente.toml, una frase por cosa
    problemas: tuple[str, ...] = ()

    @property
    def seccion(self) -> str:
        return PREFIJO + self.clave

    @property
    def residente(self) -> bool:
        """Si el nodo le abre la sesión cuando le llega algo (siempre o a-pedido): lo de antes de las presencias."""
        return self.presencia != "no"


def base(config) -> Path | None:
    carpeta = getattr(config, "agentes_carpeta", "")
    if not carpeta:
        return None
    ruta = Path(carpeta).expanduser()
    return ruta if ruta.is_absolute() else Path(config.raiz) / ruta


def _nombre(carpeta: Path) -> str:
    try:
        primera = next((l for l in (carpeta / "README.md").read_text(encoding="utf-8").splitlines() if l.startswith("# ")), "")
    except OSError:
        primera = ""
    from telar.lectura import sin_escapes

    nombre = sin_escapes(primera[2:].strip().strip("`").rstrip("/").strip())
    return nombre if nombre and nombre.lower() != carpeta.name.lower() else carpeta.name.capitalize()


def leer_definicion(carpeta: Path) -> tuple[dict, tuple[str, ...]]:
    """Lo válido de su agente.toml (campo → valor, solo los que vienen bien) y los problemas. ({}, ()) sin archivo.

    Blando a propósito: esto corre en el nodo, y una coma de más no puede callar al agente en todas las
    máquinas. Un TOML que no se lee se ignora entero; un campo mal, solo; una clave desconocida, con aviso."""
    ruta = carpeta / DEFINICION
    if not ruta.is_file():
        return {}, ()
    try:
        # utf-8-sig: algunos editores lo guardan con BOM, y sin esto el TOML entero no se leería
        datos = tomllib.loads(ruta.read_text(encoding="utf-8-sig"))
    except (OSError, UnicodeDecodeError, tomllib.TOMLDecodeError) as e:
        return {}, (f"{DEFINICION} no se lee ({e}): se ignora entero",)
    valido: dict = {}
    problemas: list[str] = []
    for clave, valor in datos.items():
        if clave == "nombre":
            if isinstance(valor, str) and valor.strip() and not _con_control(valor.strip()) and len(valor.strip()) <= 60:
                valido[clave] = valor.strip()
            else:
                problemas.append(f"nombre: se esperaba un texto de una línea (hasta 60, sin caracteres de control), "
                                 f"llegó {valor!r}: se ignora")
        elif clave == "para":
            if isinstance(valor, str) and _con_control(" ".join(valor.split())):
                # los saltos de línea y los tabuladores ya se volvieron espacios: lo que queda (un ESC) pintaría la terminal
                problemas.append(f"para: trae caracteres de control, llegó {valor!r}: se ignora")
            elif isinstance(valor, str):
                valido[clave] = " ".join(valor.split())
                if len(valido[clave]) > PARA_LARGO:
                    problemas.append(f"para: {len(valido[clave])} caracteres; se pensó para una o dos frases")
            else:
                problemas.append(f"para: se esperaba un texto, llegó {valor!r}: se ignora")
        elif clave == "modelo":
            # libre: los nombres de los modelos cambian más rápido que telar. Solo que no parezca una bandera
            if isinstance(valor, str) and valor.strip() and not valor.strip().startswith("-") \
                    and not re.search(r"\s", valor.strip()) and not _con_control(valor):
                valido[clave] = valor.strip()
            else:
                problemas.append(f"modelo: se esperaba un nombre sin espacios, llegó {valor!r}: se ignora")
        elif clave == "residente":
            if isinstance(valor, bool):
                valido["presencia"] = "a-pedido" if valor else "no"
            elif isinstance(valor, str) and valor.strip() in PRESENCIAS:
                valido["presencia"] = valor.strip()
            else:
                problemas.append(f"residente: se esperaba {', '.join(PRESENCIAS)} (o true, false), llegó {valor!r}: "
                                 f"se ignora")
        elif clave == "hilos":
            if isinstance(valor, list) and all(isinstance(x, str) and x.strip() and not _con_control(x) for x in valor):
                valido[clave] = tuple(x.strip() for x in valor)
            else:
                problemas.append(f"hilos: se esperaba una lista de nombres, llegó {valor!r}: se ignora")
        elif clave == "contexto":
            # si esos módulos están instalados lo dice `telar doctor`, que tiene la configuración
            if isinstance(valor, list) and all(isinstance(x, str) and x.strip() and not _con_control(x) for x in valor):
                valido[clave] = tuple(x.strip() for x in valor)
            else:
                problemas.append(f"contexto: se esperaba una lista de módulos, llegó {valor!r}: se ignora")
        elif clave == "lugar":
            if isinstance(valor, str) and valor.strip() and not re.search(r"\s", valor.strip()) and not _con_control(valor):
                valido[clave] = valor.strip()
            else:
                problemas.append(f"lugar: se esperaba el nombre de una máquina (aqui, o un remoto), llegó {valor!r}: "
                                 f"se ignora")
        elif clave == "icono":
            if isinstance(valor, str) and valor.strip() and len(valor.strip()) <= 4 and not _con_control(valor) \
                    and not re.search(r"\s", valor.strip()):
                valido[clave] = valor.strip()
            else:
                problemas.append(f"icono: se esperaba uno o dos caracteres, llegó {valor!r}: se ignora")
        elif clave == "mundo":
            # el nombre de un mundo, tal cual lo declara `[mundos.<nombre>]`: si esta máquina lo declara lo dice
            # `mundos.de_agente`, que tiene la configuración
            if isinstance(valor, str) and valor.strip() and len(valor.strip()) <= 40 and not _con_control(valor) \
                    and not re.search(r"\s", valor.strip()):
                valido[clave] = valor.strip()
            else:
                problemas.append(f"mundo: se esperaba el nombre de un mundo de [mundos] (una palabra), llegó {valor!r}: "
                                 f"se ignora")
        elif clave == "fuera_de_su_mundo":
            if isinstance(valor, str) and valor.strip() in FUERAS:
                valido[clave] = valor.strip()
            elif isinstance(valor, str) and valor.strip() == FUERA_DE_ANTES:
                valido[clave] = FUERAS[0]
            else:
                problemas.append(f"fuera_de_su_mundo: se esperaba {', '.join(FUERAS)}, llegó {valor!r}: se ignora")
        elif clave == "publico":
            if isinstance(valor, bool):
                valido[clave] = valor
            else:
                problemas.append(f"publico: se esperaba true o false, llegó {valor!r}: se ignora")
        elif clave == "politica":
            if not isinstance(valor, dict):
                problemas.append(f"politica: se esperaba una tabla ([politica]), llegó {valor!r}: se ignora")
                continue
            politica = {}
            for k, v in valor.items():
                if k not in POLITICA:
                    problemas.append(f"politica.{k}: no lo conozco ({', '.join(POLITICA)}): se ignora")
                elif isinstance(v, list) and all(isinstance(x, str) and x.strip() and not _con_control(x) for x in v):
                    politica[k] = tuple(x.strip() for x in v)
                else:
                    problemas.append(f"politica.{k}: se esperaba una lista de reglas, llegó {v!r}: se ignora")
            valido[clave] = politica
        elif clave == "instrucciones":
            if isinstance(valor, str) and not _con_control(valor):
                valido[clave] = valor
            else:
                problemas.append(f"instrucciones: se esperaba la ruta de un archivo, llegó {valor!r}: se ignora")
        elif clave in SIN_USO:
            if isinstance(valor, dict):
                valido[clave] = valor
            else:
                problemas.append(f"{clave}: se esperaba una tabla ([{clave}]), llegó {valor!r}: se ignora")
        else:
            problemas.append(f"{clave}: no lo conozco (¿de un telar más nuevo?): se ignora")
    return valido, tuple(problemas)


def descubrir(config, vinculos: dict[str, str] | None = None) -> list[Agente]:
    """Los agentes del repositorio. `vinculos` (hilo → carpeta relativa a la raíz) suma sus hilos."""
    b = base(config)
    if b is None or not b.is_dir():
        return []
    extras = {s.clave: s for s in getattr(config, "agentes_extra", ())}
    raiz = Path(config.raiz)
    salida = []
    carpetas = [d for d in sorted(b.iterdir(), key=lambda x: x.name)
                if d.is_dir() and not d.name.startswith(("_", ".")) and (d / "CLAUDE.md").is_file()]
    de_siempre = {d.name: _nombre(d) for d in carpetas}
    anotados = _anotados(config)
    # cada vínculo resuelto una vez, no una por agente: resolver cuesta varios lstat, y con cientos de hilos y una
    # decena de agentes eran miles por cada lista de hilos
    destinos: list[tuple[str, Path]] = []
    for hilo, rel in (vinculos or {}).items():
        try:
            destinos.append((hilo, (raiz / rel).resolve()))
        except OSError:
            continue
    # los que se eliminaron en otra máquina y cuya carpeta todavía no se fue de esta (el movimiento no llegó): no están
    fuera = set(eliminados_marcados(config))
    for d in carpetas:
        if d.name in fuera:
            continue
        de_antes = de_siempre[d.name]
        definido, problemas = leer_definicion(d)
        nombre = definido.get("nombre", de_antes)
        # por su ficha, no por el texto: el bus y la casilla ven «FARO», «Faro.» y «faro» como el mismo hilo
        tomados = {ficha(x) for a in salida for x in (a.nombre, a.clave)} | \
                  {ficha(x) for c, n in de_siempre.items() if c != d.name for x in (n, c)}
        if nombre != de_antes and ficha(nombre) in tomados:
            # dos con el mismo nombre serían un solo hilo (una casilla, una clave en el bus): el segundo se
            # queda con el suyo de antes
            problemas = (*problemas, f"nombre: «{nombre}» ya es de otro agente; se queda con «{de_antes}»")
            nombre = de_antes
        extra = extras.get(d.name)
        hilos = [nombre, *definido.get("hilos", ()), *(extra.hilos if extra else ()),
                 *(h for h, c in anotados.items() if c == d.name)]
        real = d.resolve()
        for hilo, destino in destinos:
            # solo el vínculo a su casa: un proyecto que vive en una subcarpeta suya no es él
            if destino == real and hilo not in hilos:
                hilos.append(hilo)
        salida.append(Agente(clave=d.name, nombre=nombre, carpeta=d, hilos=tuple(dict.fromkeys(hilos)),
                             home=tuple(extra.home) if extra else (), argumentos=tuple(extra.argumentos) if extra else (),
                             # dónde vive: lo que diga esta máquina, y si no, su agente.toml
                             en=(extra.en if extra and extra.en else "") or definido.get("lugar", ""),
                             para=definido.get("para", ""), modelo=definido.get("modelo", ""),
                             presencia=definido.get("presencia", "a-pedido"), publico=definido.get("publico", False),
                             politica=definido.get("politica", {}), contexto=definido.get("contexto", ()),
                             icono=definido.get("icono", "") or (nombre[:1].upper() if nombre else "◆"),
                             mundo=definido.get("mundo", ""),
                             fuera_de_su_mundo=definido.get("fuera_de_su_mundo", FUERAS[0]),
                             definicion=d / DEFINICION if (d / DEFINICION).is_file() else None,
                             nombre_de_antes=de_antes,
                             sin_uso={k: v for k, v in definido.items() if k in SIN_USO},
                             problemas=problemas))
    return salida


def _anotados(config) -> dict[str, str]:
    """hilo → agente, lo que anotó telar al abrir sus hilos (telar.estado `de_agente`): un hilo que se renombró, o
    uno de un agente que no está vinculado a su carpeta, sigue siendo suyo."""
    if not getattr(config, "estado", None):
        return {}
    try:
        from telar import estado as mod_estado

        return mod_estado.abrir(config).de_agente()
    except Exception:  # noqa: BLE001 - sin estado legible, se adivina como antes
        return {}


def publicos(config, vinculos: dict[str, str] | None = None) -> set[str]:
    """Los hilos de los agentes con `publico = true` en su agente.toml: públicos sin que nadie los publique."""
    try:
        return {h for a in descubrir(config, vinculos) if a.publico for h in a.hilos}
    except Exception:  # noqa: BLE001 - sin poder leer los agentes, ninguno de ellos es público por esto
        return set()


def del_hilo(config, hilo: str) -> Agente | None:
    """El agente del que es un hilo: el que lo tiene entre sus hilos (su nombre, `hilos` de la configuración, lo
    que se anotó al abrirlo o el vínculo a su carpeta). None si no es de ninguno."""
    vinculos = {}
    try:
        from telar import estado as mod_estado

        vinculos = mod_estado.abrir(config).vinculos()
    except Exception:  # noqa: BLE001
        pass
    for a in descubrir(config, vinculos):
        if hilo in a.hilos or hilo == a.clave:
            return a
    return None


def argumentos_de(a: Agente, motor=None) -> list[str]:
    """Lo que va después del prompt al abrir o retomar su sesión: el modelo que declara (si el motor sabe elegirlo), su
    `[politica]` y los `argumentos` de esta máquina. Donde se pisan gana la máquina: si `argumentos` ya trae la
    bandera del modelo (`--model opus` o `--model=opus`), la del agente.toml no se agrega. Un motor sin `con_modelo`
    (uno de afuera, que cumple solo el Protocol) no elige modelo. Quien arma una línea de comando no llama a esta, sino
    a `telar.agente.lanzar.con_lo_suyo`, que la usa para todos."""
    con_modelo = getattr(motor, "con_modelo", None) if motor is not None else None
    modelo = list(con_modelo(a.modelo)) if (con_modelo is not None and a.modelo) else []
    if modelo and any(x == modelo[0] or x.startswith(modelo[0] + "=") for x in a.argumentos):
        modelo = []
    # su `[politica]`, en los permisos del motor, para esta sesión
    con_politica = getattr(motor, "con_politica", None) if motor is not None else None
    politica = list(con_politica(a.politica)) if (con_politica is not None and any(a.politica.values())) else []
    return [*modelo, *politica, *a.argumentos]


def banderas_que_faltan(args, esperados) -> list[str]:
    """Cuáles de los argumentos `esperados` no están en la línea de comando `args` de un proceso, por su bandera (lo que
    no lleva una adelante, tal cual). `args` es lo que da `ps`, que pierde las comillas: las dos se comparan partidas en
    palabras. Cada bandera, con todos sus valores y nada más: con otro valor, o con uno de más, falta."""
    grupos: list[list[str]] = []
    for x in esperados:
        if x.startswith("-") or not grupos:
            grupos.append([])
        grupos[-1].append(x)
    linea = list(args)
    faltan = []
    for grupo in grupos:
        palabras = " ".join(grupo).split()
        n = len(palabras)
        esta = any(linea[i:i + n] == palabras and (i + n == len(linea) or linea[i + n].startswith("-"))
                   for i in range(len(linea) - n + 1))
        if palabras and not esta:
            faltan.append(palabras[0].partition("=")[0])
    return list(dict.fromkeys(faltan))


def como_json(a: Agente) -> dict:
    """Lo que `telar agentes --json` dice de un agente (docs/contratos.md)."""
    import json

    from telar.objetos import direccion_de

    # lo que no se usa va tal cual, salvo lo que el JSON no tiene (una fecha de TOML): como texto
    sin_uso = json.loads(json.dumps(a.sin_uso, default=str))
    return {"clave": a.clave, "nombre": a.nombre, "direccion": direccion_de("agente", a.clave),
            "carpeta": str(a.carpeta), "definicion": str(a.definicion) if a.definicion else "",
            "para": a.para, "modelo": a.modelo, "residente": a.residente, "presencia": a.presencia,
            "publico": a.publico, "icono": a.icono, "mundo": a.mundo, "fuera_de_su_mundo": a.fuera_de_su_mundo,
            "politica": {k: list(v) for k, v in a.politica.items()}, "hilos": list(a.hilos),
            "contexto": list(a.contexto),
            "en": a.en, "sin_uso": sin_uso, "problemas": list(a.problemas)}


def dice_fuera_de_antes(carpeta: Path) -> bool:
    """Si su agente.toml todavía dice `fuera_de_su_mundo = "al-final"` (FUERA_DE_ANTES), que se lee como «esconder»."""
    try:
        valor = tomllib.loads((carpeta / DEFINICION).read_text(encoding="utf-8-sig")).get("fuera_de_su_mundo")
    except (OSError, UnicodeDecodeError, tomllib.TOMLDecodeError):
        return False
    return isinstance(valor, str) and valor.strip() == FUERA_DE_ANTES


def poner_fuera(carpeta: Path, valor: str) -> Path:
    """Escribe `fuera_de_su_mundo` en el agente.toml de esa carpeta (lo crea si no hay) y devuelve su ruta. El de
    fábrica (esconder) quita la línea. Toca solo esa línea: lo demás (los comentarios, el orden, `[politica]`) queda como
    estaba; una nueva va después de `mundo = …`, o antes de la primera tabla, o al final. ValueError si el valor no es
    uno de FUERAS."""
    if valor not in FUERAS:
        raise ValueError(f"fuera_de_su_mundo: se esperaba {', '.join(FUERAS)}, llegó {valor!r}")
    ruta = carpeta / DEFINICION
    lineas = ruta.read_text(encoding="utf-8-sig").splitlines() if ruta.is_file() else []
    es = re.compile(r"^\s*fuera_de_su_mundo\s*=")
    tabla = next((i for i, x in enumerate(lineas) if re.match(r"^\s*\[", x)), len(lineas))
    lineas = [x for i, x in enumerate(lineas) if not (i < tabla and es.match(x))]
    if valor != FUERAS[0]:
        tabla = next((i for i, x in enumerate(lineas) if re.match(r"^\s*\[", x)), len(lineas))
        mundo = next((i for i, x in enumerate(lineas[:tabla]) if re.match(r"^\s*mundo\s*=", x)), None)
        donde = mundo + 1 if mundo is not None else tabla
        if mundo is None and donde and not lineas[donde - 1].strip():
            donde -= 1   # antes de la línea en blanco que separa la tabla
        lineas.insert(donde, f'fuera_de_su_mundo = "{valor}"')
    ruta.write_text("\n".join(lineas) + "\n", encoding="utf-8")
    return ruta


def poner_mundo(carpeta: Path, mundo: str) -> Path:
    """Escribe `mundo` en el agente.toml de esa carpeta y devuelve su ruta: solo esa línea, en su lugar (lo demás queda
    igual). Es para uno que ya lo dice: al renombrar un mundo (telar.mundos.pasar_al_nombre_de_hoy)."""
    from telar import tablas_toml

    ruta = carpeta / DEFINICION
    ruta.write_text(tablas_toml.poner(ruta.read_text(encoding="utf-8-sig"), (), "mundo", mundo), encoding="utf-8")
    return ruta


def de_carpeta(config, carpeta: Path | None) -> Agente | None:
    """El agente cuya casa es exactamente esa carpeta, si hay uno (una subcarpeta suya es otra cosa)."""
    if carpeta is None:
        return None
    try:
        real = Path(carpeta).resolve()
    except OSError:
        return None
    for a in descubrir(config):
        if real == a.carpeta.resolve():
            return a
    return None


# ── el home ────────────────────────────────────────────────────────────────────

def _quien(carpeta: Path) -> str:
    """El primer párrafo de su CLAUDE.md: lo que dice de sí mismo antes de cualquier detalle."""
    try:
        lineas = (carpeta / "CLAUDE.md").read_text(encoding="utf-8").splitlines()
    except OSError:
        return ""
    parrafo: list[str] = []
    for l in lineas:
        if l.startswith(("#", "@")) or not l.strip():
            if parrafo:
                break
            continue
        parrafo.append(l.strip())
    return " ".join(parrafo)


def bitacora(carpeta: Path) -> list[dict]:
    """Las entradas de su bitácora, la más nueva primero."""
    try:
        lineas = (carpeta / "bitacora.md").read_text(encoding="utf-8").splitlines()
    except OSError:
        return []
    entradas: list[dict] = []
    for l in lineas:
        m = _ENTRADA.match(l)
        if m:
            fecha = m.group(1) + (f"T{m.group(2)}" if m.group(2) else "")
            entradas.append({"titulo": m.group(3)[:160], "fecha": fecha, "texto": ""})
        elif entradas and not l.startswith("# "):
            entradas[-1]["texto"] += l + "\n"
    for e in entradas:
        cuerpo = e["texto"].strip()
        e["texto"] = cuerpo if len(cuerpo) <= CUERPO else cuerpo[:CUERPO].rstrip() + " […]"
        if not e["texto"]:
            del e["texto"]
    entradas.reverse()
    return entradas[:ENTRADAS]


def memoria(carpeta: Path) -> list[dict]:
    """El índice de su memoria: cada recuerdo con su archivo, para abrirlo."""
    indice = carpeta / "memoria" / "MEMORY.md"
    try:
        lineas = indice.read_text(encoding="utf-8").splitlines()
    except OSError:
        return []
    items = []
    for l in lineas:
        m = _RECUERDO.match(l)
        if not m:
            continue
        destino = m.group(2)
        item = {"titulo": m.group(1)}
        if m.group(3):
            item["texto"] = m.group(3).strip()
        if not re.match(r"^[a-z]+://", destino):
            destino = str((indice.parent / destino).resolve())
        item["enlace"] = destino
        items.append(item)
    return items


def pagina(a: Agente) -> dict:
    """El home de un agente, con la forma del contrato de una página (docs/contratos.md)."""
    from telar.paginas import correr

    bloques: list[dict] = []
    subtitulo = ""
    if a.home:
        propia, problema = correr(a.home, f"el home de {a.nombre}")
        if propia:
            subtitulo = propia.get("subtitulo", "")
            bloques.extend(propia.get("bloques", []))
        else:
            bloques.append({"titulo": "su home", "texto": problema, "color": "rojo"})
    quien = _quien(a.carpeta)
    if quien and not a.home:
        bloques.insert(0, {"texto": quien})
    if a.para:
        # lo que declara su agente.toml: cuándo encargarle algo, arriba de todo
        bloques.insert(0, {"titulo": "para", "texto": a.para})
    entradas = bitacora(a.carpeta)
    bloques.append({"titulo": f"bitácora · {len(entradas)}" if entradas else "bitácora",
                    **({"items": entradas} if entradas else {"texto": "todavía nada: una línea por encargo en bitacora.md"})})
    recuerdos = memoria(a.carpeta)
    bloques.append({"titulo": f"memoria · {len(recuerdos)}" if recuerdos else "memoria",
                    **({"items": recuerdos} if recuerdos else {"texto": "su índice, memoria/MEMORY.md, está vacío"})})
    archivos = [(n, a.carpeta / r) for n, r in (("CLAUDE.md: quién es", "CLAUDE.md"), ("README.md: su mapa", "README.md"),
                                                ("bitácora", "bitacora.md"), ("índice de su memoria", "memoria/MEMORY.md"),
                                                ("agente.toml: su definición", DEFINICION))]
    bloques.append({"titulo": "archivos", "items": [{"titulo": n, "enlace": str(r)} for n, r in archivos if r.exists()]})
    return {"titulo": a.nombre, "subtitulo": subtitulo or str(a.carpeta), "bloques": bloques}


# ── un agente nuevo (`telar agentes nuevo`, POST /agentes/nuevo) ───────────────────────────────

CLAUDE_NUEVO = """# {nombre}

{para_o_ayuda}

## Quién eres

Eres {nombre}, un agente residente de telar: vives en esta carpeta y tu conversación dura (cuando pesa demasiado,
telar te pide un relevo y empiezas otra que lo lee). Te llegan encargos de tu persona y de otros hilos
(`telar mensaje {clave} "…" --modo encargo`): hazlos y ciérralos con su resultado (`telar objeto encargo:<id> cerrar`).

## Cómo trabajas

- Lee tu memoria (`memoria/MEMORY.md`) antes de afirmar lo que ya sabías, y anota ahí lo que valga la pena recordar.
- Deja en `bitacora.md` una línea por encargo: cuándo, qué, cómo terminó.
- Lo que sale al mundo (correos, mensajes a otras personas, publicar) y lo que no se puede deshacer, pregúntalo antes.

## Lo que haces

(escribe aquí qué hace este agente, con qué herramientas, y qué no hace)
"""


def _clave(nombre: str) -> str:
    plano = unicodedata.normalize("NFKD", nombre).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", plano).strip("-")[:32]


def carpeta_por_defecto(config) -> Path:
    """Dónde van los agentes si la configuración no lo dice: en la raíz (`agentes/`), salvo que la raíz sea el
    repositorio de un equipo (`.telar/equipo.yaml`): los agentes son de la persona, no se suben al repo de todos."""
    raiz = Path(config.raiz).expanduser()
    if (raiz / ".telar" / "equipo.yaml").is_file():
        return Path.home() / "agentes"
    return raiz / "agentes"


def configurar_carpeta(ruta_config: Path, carpeta: Path) -> bool:
    """Escribe `[agentes] carpeta` en la configuración si no estaba. True si la escribió."""
    texto = ruta_config.read_text(encoding="utf-8") if ruta_config.exists() else ""
    linea = f'carpeta = "{carpeta}"'
    m = re.search(r"(?m)^\[agentes\]\s*$", texto)
    if m:
        fin = re.search(r"(?m)^\[", texto[m.end():])
        tabla = texto[m.end(): m.end() + fin.start()] if fin else texto[m.end():]
        if re.search(r"(?m)^\s*carpeta\s*=", tabla):
            return False
        texto = texto[: m.end()] + "\n" + linea + texto[m.end():]
    else:
        texto = texto.rstrip("\n") + f"\n\n# los agentes residentes: una carpeta por agente (lo escribió `telar agentes nuevo`)\n[agentes]\n{linea}\n"
    ruta_config.parent.mkdir(parents=True, exist_ok=True)
    ruta_config.write_text(texto, encoding="utf-8")
    return True


def validar_nuevo(nombre: str, para: str = "", icono: str = "") -> tuple[str, str, str]:
    """El nombre (en una línea), su carpeta y el para de un agente nuevo; ValueError si no sirven."""
    nombre = " ".join(str(nombre).split())
    if not nombre or len(nombre) > 60 or _con_control(nombre):
        raise ValueError("el nombre: un texto de una línea, hasta 60 caracteres")
    clave = _clave(nombre)
    if not clave:
        raise ValueError(f"«{nombre}» no da una carpeta: usa letras o números")
    para = " ".join(str(para).split())
    if _con_control(para) or _con_control(icono) or len(icono) > 4:
        raise ValueError("el para o el ícono traen caracteres que no sirven")
    return nombre, clave, para


def ya_esta(config, nombre: str) -> str:
    """Por qué no se puede crear aquí un agente con ese nombre (otro con el mismo nombre o la misma carpeta); "" si se
    puede."""
    clave = _clave(" ".join(str(nombre).split()))
    if any(ficha(x) == ficha(nombre) or (clave and x == clave) for a in descubrir(config) for x in (a.nombre, a.clave)):
        return f"ya hay un agente «{nombre}»"
    b = base(config)
    if b is not None and clave and (b / clave).exists():
        return f"{b / clave} ya existe"
    return ""


def crear(config, ruta_config: Path, nombre: str, *, para: str = "", icono: str = "") -> dict:
    """Un agente residente nuevo: su carpeta (CLAUDE.md, agente.toml, README, bitácora y memoria) en `[agentes]
    carpeta`, que se configura si faltaba. Devuelve {clave, nombre, carpeta, configurado}. ValueError si no se puede.
    No commitea ni mira dónde viven los agentes: eso es de quien llama (telar.servicios.agentes.nuevo)."""
    nombre, clave, para = validar_nuevo(nombre, para, icono)
    b = base(config)
    configurado = False
    if b is None:
        b = carpeta_por_defecto(config)
        raiz = Path(config.raiz).expanduser()
        escrita = (b.relative_to(raiz) if b.is_relative_to(raiz)
                   else Path("~") / b.relative_to(Path.home()) if b.is_relative_to(Path.home()) else b)
        configurado = configurar_carpeta(Path(ruta_config), escrita)
    if any(ficha(x) == ficha(nombre) for a in descubrir(config) for x in (a.nombre, a.clave)):
        raise ValueError(f"ya hay un agente «{nombre}»")
    d = b / clave
    if d.exists():
        raise ValueError(f"{d} ya existe")
    (d / "memoria").mkdir(parents=True)
    toml = [f"nombre = {_toml_texto(nombre)}"]
    if para:
        toml.append(f"para = {_toml_texto(para)}")
    toml.append('residente = "a-pedido"   # siempre, a-pedido o no')
    if icono:
        toml.append(f"icono = {_toml_texto(icono)}")
    (d / DEFINICION).write_text("# agente.toml — lo que este agente dice de sí (docs/propuestas/agente-como-definicion.md)\n"
                                + "\n".join(toml) + "\n", encoding="utf-8")
    (d / "CLAUDE.md").write_text(CLAUDE_NUEVO.format(
        nombre=nombre, clave=clave, para_o_ayuda=para or "(en una o dos frases: para qué encargarle algo)"), encoding="utf-8")
    (d / "README.md").write_text(f"# {nombre}\n\n{para}\n" if para else f"# {nombre}\n", encoding="utf-8")
    (d / "bitacora.md").write_text(f"# Bitácora de {nombre}\n", encoding="utf-8")
    (d / "memoria" / "MEMORY.md").write_text(f"# Memoria de {nombre}\n\nUna línea por recuerdo: `- [título](archivo.md) — de qué trata`.\n",
                                             encoding="utf-8")
    if clave in eliminados_marcados(config):
        # uno nuevo con la carpeta de uno eliminado: la marca «eliminado» (de aquí o de otra máquina) ya no vale
        marcar(config, clave, "vivo", nombre=nombre)
    from telar import cambios
    from telar.direcciones import direccion_de

    cambios.anotar(config, "agentes", direccion_de("agente", clave), "crear")
    return {"clave": clave, "nombre": nombre, "carpeta": str(d), "configurado": configurado}


def _toml_texto(v: str) -> str:
    import json

    return json.dumps(v, ensure_ascii=False)


# ── eliminar un agente, y traerlo de vuelta (`telar agentes eliminar|restaurar`, POST /agentes/eliminar) ──
#
# Eliminar es, en la máquina donde vive: sus hilos al archivo (lo hace quien llama), su carpeta a `_eliminados/<clave>`,
# ese movimiento commiteado y subido (para que llegue a las otras copias del repositorio), y una marca «eliminado» en
# el estado de esta máquina. La marca viaja en la foto de su nodo (telar.espejo) y las otras máquinas la respetan
# mientras su copia del repositorio no trae el movimiento: sin ella, la que todavía tiene la carpeta lo mostraba en
# gris, sin hilo, y la foto de esa máquina lo devolvía también a la que lo eliminó. `restaurar` deja la marca «vivo»,
# más nueva: entre las marcas de una clave manda la última, la de aquí o la de cualquier foto.

#: adónde van los eliminados, dentro de la carpeta de los agentes: con «_» delante, `descubrir` no la mira
ELIMINADOS = "_eliminados"
#: lo que su máquina tenía de él en la configuración (`[agentes.<clave>]`): antes se guardaba junto a su carpeta
#: (se sigue leyendo de ahí); hoy, en el estado de la máquina (`ruta_config_guardada`), fuera del repositorio
CONFIG_GUARDADA = ".config-de-esta-maquina.toml"
#: las marcas de esta máquina, en su estado: {clave: {estado, cuando, maquina, nombre}}
MARCAS = "agentes-marcas.json"
#: los dos estados de una marca
ESTADOS_MARCA = ("eliminado", "vivo")
#: cuántas marcas guarda una máquina (las más nuevas)
MAX_MARCAS = 200
#: las marcas que valen, recordadas por la firma de lo que se leyó (`marcas`)
_MARCAS: dict[str, tuple] = {}


def buscar(config, quien: str) -> Agente | None:
    """Un agente por su carpeta o su nombre (sin importar mayúsculas ni tildes)."""
    return next((a for a in descubrir(config) if ficha(quien) in (ficha(a.clave), ficha(a.nombre))), None)


def _esta_maquina(config) -> str:
    from telar import bus as mod_bus

    try:
        return mod_bus.maquina(config)
    except Exception:  # noqa: BLE001 - sin bus configurado, el nombre de la máquina
        from telar import espejo

        return espejo.nombre_de_esta_maquina()


def _ruta_marcas(config) -> Path | None:
    estado = getattr(config, "estado", None)
    return Path(estado) / MARCAS if estado else None


def marca_valida(clave, m) -> dict | None:
    """Una marca bien formada (de aquí o de una foto), con solo lo que se sabe leer; None si no lo es."""
    if not isinstance(clave, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,63}", clave) or not isinstance(m, dict):
        return None
    if m.get("estado") not in ESTADOS_MARCA or not isinstance(m.get("cuando"), str):
        return None
    return {"estado": m["estado"], "cuando": m["cuando"][:40],
            "maquina": m["maquina"][:64] if isinstance(m.get("maquina"), str) else "",
            "nombre": m["nombre"][:80] if isinstance(m.get("nombre"), str) else "",
            **({"deducida": True} if m.get("deducida") is True else {})}


def marcas_propias(config) -> dict[str, dict]:
    """Las marcas que dejó esta máquina (al eliminar o traer de vuelta un agente, aquí o pidiéndoselo a otra)."""
    import json

    ruta = _ruta_marcas(config)
    try:
        datos = json.loads(ruta.read_text(encoding="utf-8")) if ruta else {}
    except (OSError, ValueError):
        return {}
    return {k: v for k, m in (datos.items() if isinstance(datos, dict) else ()) if (v := marca_valida(k, m))}


def marcas_para_la_foto(config) -> dict[str, dict]:
    """Las marcas que esta máquina publica en su foto: las suyas y, por cada carpeta de `_eliminados` sin marca (la
    eliminó un telar de antes, que no las dejaba) y sin un agente vivo con su clave aquí, una «eliminado» deducida, con
    la hora de esa carpeta. Así, al actualizar, las otras máquinas dejan de mostrar también a los eliminados de antes;
    cualquier marca dejada al eliminar o restaurar le gana (`_gana`)."""
    from datetime import datetime

    propias = marcas_propias(config)
    b = base(config)
    d = b / ELIMINADOS if b else None
    if d is None or not d.is_dir():
        return propias
    vivas = {x.name for x in b.iterdir() if x.is_dir() and not x.name.startswith(("_", ".")) and (x / "CLAUDE.md").is_file()}
    yo = ""
    for x in sorted(d.iterdir()):
        clave = re.sub(r"-\d{8}-\d{6}$", "", x.name)
        if clave in propias or clave in vivas or not x.is_dir() or not (x / "CLAUDE.md").is_file():
            continue
        yo = yo or _esta_maquina(config)
        cuando = datetime.fromtimestamp(x.stat().st_mtime).astimezone().isoformat(timespec="seconds")
        if m := marca_valida(clave, {"estado": "eliminado", "cuando": cuando, "maquina": yo, "nombre": _nombre(x),
                                     "deducida": True}):
            propias[clave] = m
    return propias


def marcar(config, clave: str, estado: str, *, maquina: str = "", nombre: str = "") -> None:
    """Deja la marca de `clave` en el estado de esta máquina, con la hora de ahora. `maquina`: dónde pasó (donde vive
    su carpeta), por defecto esta."""
    import json
    import os
    from datetime import datetime

    ruta = _ruta_marcas(config)
    if ruta is None or estado not in ESTADOS_MARCA:
        return
    marcas = marcas_propias(config)
    marcas[clave] = {"estado": estado, "cuando": datetime.now().astimezone().isoformat(timespec="seconds"),
                     "maquina": maquina or _esta_maquina(config), "nombre": nombre}
    marcas = dict(sorted(marcas.items(), key=lambda kv: kv[1]["cuando"])[-MAX_MARCAS:])
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_name(f".{ruta.name}.{os.getpid()}")
    tmp.write_text(json.dumps(marcas, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(ruta)
    from telar import cambios
    from telar.direcciones import direccion_de

    cambios.anotar(config, "agentes", direccion_de("agente", clave), estado)


def _instante(cuando: str):
    from datetime import datetime

    try:
        t = datetime.fromisoformat(cuando)
        return t if t.tzinfo else t.astimezone()
    except ValueError:
        return datetime.min.replace(tzinfo=datetime.now().astimezone().tzinfo)


def _gana(nueva: dict, vieja: dict) -> bool:
    """Si `nueva` le gana a `vieja`: una dejada al eliminar o restaurar le gana siempre a una deducida de una carpeta de
    `_eliminados` (su hora es la de la carpeta, que se mueve con un pull o una escritura); entre dos iguales, la más
    nueva."""
    if bool(nueva.get("deducida")) != bool(vieja.get("deducida")):
        return not nueva.get("deducida")
    return _instante(nueva["cuando"]) > _instante(vieja["cuando"])


def marcas(config) -> dict[str, dict]:
    """Las marcas que valen, de esta máquina y de las fotos de las otras (`agentes_marcas`): de cada clave, la más
    nueva."""
    from telar import espejo

    # se lee seguido (cada `descubrir`): se recuerda mientras no cambien ni el archivo de aquí ni las fotos
    ruta = _ruta_marcas(config)
    b = base(config)
    try:
        carpeta = espejo.carpeta(config)
        mirar = [ruta, *sorted(carpeta.glob("*.json")), *([b, b / ELIMINADOS] if b else [])]
        firma = tuple((str(r), r.stat().st_mtime_ns) for r in mirar if r.exists())
    except OSError:
        firma = None
    guardado = _MARCAS.get(str(ruta))
    if firma is not None and guardado and guardado[0] == firma:
        return dict(guardado[1])
    salida: dict[str, dict] = {}
    # las de aquí, con las de los eliminados por un telar de antes (sin marca): las mismas que publica su foto
    fuentes = [marcas_para_la_foto(config)]
    try:
        fuentes += [f.get("agentes_marcas") or {} for f in espejo.leer_todos(config) if isinstance(f.get("agentes_marcas"), dict)]
    except Exception:  # noqa: BLE001 - sin fotos legibles, las de aquí
        pass
    for fuente in fuentes:
        for clave, m in fuente.items():
            m = marca_valida(clave, m)
            if m and (clave not in salida or _gana(m, salida[clave])):
                salida[clave] = m
    if firma is not None:
        _MARCAS[str(ruta)] = (firma, salida)
    return dict(salida)


def eliminados_marcados(config) -> dict[str, dict]:
    """Las claves cuya última marca es «eliminado», con su marca: no salen aunque su carpeta siga aquí."""
    if getattr(config, "estado", None) is None:
        return {}
    return {k: m for k, m in marcas(config).items() if m["estado"] == "eliminado"}


def ruta_config_guardada(config, nombre_carpeta: str) -> Path | None:
    """Dónde queda el `[agentes.<clave>]` que tenía esta máquina de un eliminado: en su estado, no en el repositorio
    (es de esta máquina; en el repositorio viajaría a las otras)."""
    estado = getattr(config, "estado", None)
    return Path(estado) / "agentes-eliminados" / f"{nombre_carpeta}.toml" if estado else None


def seguidos(carpeta: Path) -> list[str]:
    """Los archivos de `carpeta` que git sigue, relativos a ella ([] si ninguno o si no hay repositorio). Son lo único
    que viaja al commitear su movimiento: lo que no estaba seguido (notas que a propósito no entraron) se mueve con la
    carpeta pero sigue sin seguir."""
    import subprocess

    try:
        r = subprocess.run(["git", "-C", str(carpeta), "ls-files", "-z", "--", "."], capture_output=True, text=True,
                           timeout=20)
    except (OSError, subprocess.SubprocessError):
        return []
    return sorted({x for x in r.stdout.split("\0") if x}) if r.returncode == 0 else []


def commitear_movimiento(origen: Path, destino: Path, archivos: list[str], mensaje: str, *, subir: bool = True) -> dict:
    """Commitea el movimiento de una carpeta como `git mv`: la baja de cada archivo que git seguía en `origen` y su alta
    en `destino` (`archivos`, relativos a la carpeta, de `seguidos` antes de mover), nada más; y lo sube, para que
    llegue a las otras copias del repositorio. {estado, commit, subido, detalle}; «sin-repositorio» si no hay uno."""
    from telar import git

    repo = git.repositorio(destino)
    if repo is None or not archivos:
        return {"estado": "sin-repositorio" if repo is None else "nada", "commit": "", "subido": False, "detalle": ""}
    # el de origen, siempre (está en el índice: su baja); el de destino, si está en el disco (uno seguido que ya se
    # había borrado a mano solo se da de baja)
    rutas = [origen / x for x in archivos] + [destino / x for x in archivos if (destino / x).exists()]
    res = git.commitear(rutas, mensaje, repo=repo)
    if res.estado == "commiteado" and subir:
        res = git.subir(res)
    return {"estado": res.estado, "commit": res.commit, "subido": bool(res.subido), "detalle": res.detalle}


def commitear_nuevo(carpeta: Path, mensaje: str, *, subir: bool = True) -> dict:
    """Commitea la carpeta de un agente recién creado (sus archivos, nada más del repositorio) y la sube, para que
    llegue a las otras copias. {estado, commit, subido, detalle}, como commitear_movimiento; «sin-repositorio» si su
    carpeta no está en uno (los agentes de una persona en la raíz de un equipo, `~/agentes`)."""
    from telar import git

    repo = git.repositorio(carpeta)
    archivos = sorted(x for x in carpeta.rglob("*") if x.is_file()) if carpeta.is_dir() else []
    if repo is None or not archivos:
        return {"estado": "sin-repositorio" if repo is None else "nada", "commit": "", "subido": False, "detalle": ""}
    res = git.commitear(archivos, mensaje, repo=repo)
    if res.estado == "commiteado" and subir:
        res = git.subir(res)
    return {"estado": res.estado, "commit": res.commit, "subido": bool(res.subido), "detalle": res.detalle}


#: cuánto después de crear un agente en otra máquina se le cree todavía a la marca y no a la foto de allá que no lo
#: trae (segundos): la foto que llega justo después puede ser de antes de crearlo (cada máquina publica cada ~30 s)
CREADO_HACE = 120.0


def _de_antes(foto: dict | None, marca: dict) -> bool:
    """Si `foto` (de espejo.leer_todos) llegó antes de que valga para contradecir a `marca`: sin foto, o llegada hasta
    CREADO_HACE después de la marca."""
    return foto is None or float(foto.get("recibido") or 0) <= _instante(marca["cuando"]).timestamp() + CREADO_HACE


def _fotos(config) -> dict[str, dict]:
    from telar import espejo

    try:
        return {str(f["nombre"]): f for f in espejo.leer_todos(config) if not f.get("error")}
    except Exception:  # noqa: BLE001 - sin fotos, ninguna
        return {}


def foto_de_antes(config, maquina: str, marca: dict) -> bool:
    """Si la foto de `maquina` es de antes de `marca` (o no hay): lo que no trae no contradice a la marca."""
    return _de_antes(_fotos(config).get(maquina), marca)


def creados_alla(config) -> dict[str, dict]:
    """Los agentes que esta máquina le pidió crear (o traer de vuelta) a otra y cuya carpeta todavía no está aquí:
    {clave: su marca «vivo», con la `maquina` donde vive}. Valen mientras la foto de esa máquina no los traiga (entonces
    salen por la foto) y no llegue una de allá, bastante después de la marca, que diga que no están."""
    if getattr(config, "estado", None) is None:
        return {}
    yo = _esta_maquina(config)
    propias = marcas_propias(config)
    # las de aquí que siguen siendo la última de su clave (otra máquina pudo eliminarlo después)
    vale = {k: m for k, m in marcas(config).items()
            if m["estado"] == "vivo" and m["maquina"] not in ("", yo) and propias.get(k, {}).get("cuando") == m["cuando"]}
    if not vale:
        return {}
    fotos = _fotos(config)
    b = base(config)
    salida = {}
    for clave, m in vale.items():
        if b is not None and (b / clave / "CLAUDE.md").is_file():
            continue   # su carpeta ya llegó: es de aquí
        f = fotos.get(m["maquina"])
        lista = f.get("agentes") if f else None
        if isinstance(lista, list):
            if any(isinstance(a, dict) and a.get("clave") == clave for a in lista):
                continue   # la foto de allá ya lo trae
            if not _de_antes(f, m):
                continue   # una foto de bastante después dice que allá no está
        salida[clave] = m
    return salida


def eliminar(config, ruta_config: Path, quien: str) -> dict:
    """Saca a un agente: su carpeta pasa a `<agentes>/_eliminados/<clave>` (entera: su CLAUDE.md, su memoria, su
    bitácora), su `[agentes.<clave>]` de esta configuración queda guardado en el estado de la máquina y queda la marca
    «eliminado». No toca sus hilos ni commitea: eso lo hace quien llama (`telar agentes eliminar` los archiva y
    commitea el movimiento de lo `seguidos`). `restaurar` lo deshace. ValueError si no existe."""
    import shutil

    from telar.unirse import quitar_tabla

    a = buscar(config, quien)
    if a is None:
        raise ValueError(f"no hay un agente «{quien}»")
    destino_base = a.carpeta.parent / ELIMINADOS
    destino = destino_base / a.clave
    if destino.exists():
        from datetime import datetime

        destino = destino_base / f"{a.clave}-{datetime.now().strftime('%Y%m%d-%H%M%S')}"
    en_git = seguidos(a.carpeta)
    destino_base.mkdir(parents=True, exist_ok=True)
    shutil.move(str(a.carpeta), str(destino))
    guardada = False
    ruta = Path(ruta_config)
    if ruta.exists():
        texto = ruta.read_text(encoding="utf-8")
        sin = quitar_tabla(texto, f"agentes.{a.clave}")
        if sin != texto:
            quitado = _tabla_texto(texto, f"agentes.{a.clave}")
            donde = ruta_config_guardada(config, destino.name) or destino / CONFIG_GUARDADA
            donde.parent.mkdir(parents=True, exist_ok=True)
            donde.write_text(quitado, encoding="utf-8")
            tmp = ruta.with_name(ruta.name + ".nuevo")
            tmp.write_text(sin, encoding="utf-8")
            tmp.replace(ruta)
            guardada = True
    marcar(config, a.clave, "eliminado", nombre=a.nombre)
    return {"clave": a.clave, "nombre": a.nombre, "carpeta": str(destino), "origen": str(a.carpeta),
            "seguidos": en_git, "hilos": list(a.hilos), "config_guardada": guardada}


def _tabla_texto(texto: str, nombre: str) -> str:
    """El texto de la tabla `[nombre]` y sus subtablas, tal cual (sin los comentarios de encima)."""
    salida, dentro = [], False
    for linea in texto.splitlines(keepends=True):
        m = re.match(r"\s*\[+\s*([^\]]+?)\s*\]+", linea)
        if m:
            dentro = m.group(1) == nombre or m.group(1).startswith(nombre + ".")
        if dentro:
            salida.append(linea)
    return "".join(salida)


def eliminados(config) -> list[dict]:
    """Los agentes eliminados que se pueden traer de vuelta: los de aquí (su carpeta en `_eliminados`) y los que se
    eliminaron en otra máquina cuyo movimiento todavía no llega (su marca: `maquina`, donde se traen de vuelta)."""
    b = base(config)
    d = b / ELIMINADOS if b else None
    # su mundo: el que declara su agente.toml y, si no, el de la carpeta que tenía; el que se eliminó en otra máquina,
    # por esa carpeta
    from telar import mundos

    def mundo(clave: str, declara: str = "") -> str:
        clave = re.sub(r"-\d{8}-\d{6}$", "", clave)
        return mundos.vigente(config, declara) or mundos.de_agente(config, clave)

    salida = [{"clave": x.name, "nombre": _nombre(x), "carpeta": str(x), "maquina": "",
               "mundo": mundo(x.name, leer_definicion(x)[0].get("mundo", ""))}
              for x in sorted(d.iterdir()) if x.is_dir() and (x / "CLAUDE.md").is_file()] \
        if d is not None and d.is_dir() else []
    aqui = {re.sub(r"-\d{8}-\d{6}$", "", x["clave"]) for x in salida}
    yo = _esta_maquina(config) if getattr(config, "estado", None) else ""
    for clave, m in sorted(eliminados_marcados(config).items()):
        if clave not in aqui and m["maquina"] and m["maquina"] != yo:
            salida.append({"clave": clave, "nombre": m["nombre"] or clave, "carpeta": "", "maquina": m["maquina"],
                           "mundo": mundo(clave)})
    return salida


def restaurar(config, ruta_config: Path, clave: str) -> dict:
    """Trae de vuelta a un eliminado (su carpeta de `_eliminados/<clave>`) con lo que su máquina tenía de él en la
    configuración, y deja la marca «vivo». No commitea: lo hace quien llama (lo `seguidos`). ValueError si no está o
    si su lugar ya lo ocupa otro."""
    import shutil

    b = base(config)
    origen = b / ELIMINADOS / clave if b else None
    if origen is None or not (origen / "CLAUDE.md").is_file():
        raise ValueError(f"no hay un agente eliminado «{clave}»")
    nombre = re.sub(r"-\d{8}-\d{6}$", "", clave)
    destino = b / nombre
    if destino.exists():
        raise ValueError(f"{destino} ya existe: hay otro agente en su lugar")
    en_git = seguidos(origen)
    texto_config = ""
    for guardada in (ruta_config_guardada(config, clave), origen / CONFIG_GUARDADA):
        if guardada is not None and guardada.is_file():
            texto_config = texto_config or guardada.read_text(encoding="utf-8")
            guardada.unlink()
    shutil.move(str(origen), str(destino))
    if texto_config.strip():
        ruta = Path(ruta_config)
        previo = ruta.read_text(encoding="utf-8") if ruta.exists() else ""
        ruta.write_text(previo.rstrip("\n") + "\n\n" + texto_config.strip("\n") + "\n", encoding="utf-8")
    marcar(config, nombre, "vivo", nombre=_nombre(destino))
    return {"clave": nombre, "nombre": _nombre(destino), "carpeta": str(destino), "origen": str(origen),
            "seguidos": en_git}
