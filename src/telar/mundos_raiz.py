"""Los mundos, en la raíz, para todas las máquinas (`<raiz>/.telar/mundos.toml`, docs/configuracion.md, «[mundos]»): qué
mundos hay y lo que dice cada uno.

    # <raiz>/.telar/mundos.toml
    [mundos]
    fuera = "personal"

    [mundos.trabajo]
    rutas = ["empresa/", "clientes/"]
    horario = "lun-vie 9:00-19:00"

    [antes]                     # los nombres que ya no se usan: cómo se llama hoy, o "" si se borró
    oficina = "trabajo"

    from telar import mundos_raiz
    mundos_raiz.cambiar(config, "trabajo", {"color": "azul"})     # a la raíz
    mundos_raiz.asignar(config, "clientes", "trabajo")            # esa carpeta, de ese mundo ("", de ninguno)
    mundos_raiz.crear(config, "estudio"); mundos_raiz.renombrar(config, "estudio", "taller"); mundos_raiz.borrar(config, "taller")
    mundos_raiz.migrar(config, ver=True)                          # qué pasaría con `telar mundos migrar`

Las tareas y los agentes dicen su mundo en archivos que comparten todas las máquinas: si cada una declarara los suyos, la
misma tarea sería de un mundo en el laptop y de ninguno en el teléfono. Por eso la raíz dice qué mundos hay, y la
configuración de una máquina solo agrega lo que es de ella. Las reglas (`juntar`):

- un mundo existe si lo dice la raíz, aunque la máquina no lo nombre. Uno que solo dice una máquina existe ahí y nada más; el
  orden es el de la raíz, con los de la máquina donde ella los puso (`_en_orden`);
- las rutas y las etiquetas se suman: las de la raíz y las de la máquina;
- lo demás (horario, color, tema, arte, modos, interlocutor) y `fuera`: lo que diga la máquina pisa a la raíz, campo por campo, solo ahí;
- una ruta o una etiqueta que la raíz le da a un mundo y la máquina a otro es, ahí, del que dice la máquina;
- las rutas absolutas son de la máquina (`~/worktrees/x-`), y las `areas` de antes también: en la raíz no se aceptan;
- un nombre de `[antes]` no vuelve a ser un mundo porque una máquina todavía lo diga: lo suyo es del mundo como se llama
  hoy o, si se borró, no se aplica. Las tareas, los agentes y los modos que lo nombran se leen igual (telar.mundos.vigente).

Lo que no calza entre la raíz y la máquina queda en `mundos_sobran`, y doctor lo dice. Un archivo de la raíz que no se lee
(un TOML roto, un choque de git a medio resolver, un horario que no se entiende) no se escribe encima, y vale su última
versión commiteada.

⚙ mundos escribe aquí. Lo que se cambia pasa a la raíz y sale de la máquina, si estaba, para que se vea; una ruta absoluta,
a la máquina. Antes de escribir se lee como quedaría, y dos horarios que se pisan no se escriben (a esa hora no regiría
ninguno: telar.horario.choques). Se escriben los dos archivos o ninguno. Lo escrito en la raíz se commitea solo, ese archivo y
nada más, y se sube (`subir_luego`, como los temas: telar.temas.subir). Sin `raiz`, todo queda en la máquina. `migrar` pasa
los mundos de la configuración de una máquina a la raíz, con respaldo, sin cambiar lo que rige.
"""

from __future__ import annotations

import os
from pathlib import Path

__all__ = ["ARCHIVO", "CAMPOS", "archivo_de", "leer_raiz", "juntar", "leidos", "hoy", "cambiar", "cambiar_fuera", "asignar",
           "crear", "renombrar", "borrar", "migrar", "subir", "subir_luego", "atrasado", "choques_de"]

#: los mundos en la raíz, relativo a ella: valen en todas las máquinas que comparten esa raíz por git
ARCHIVO = Path(".telar") / "mundos.toml"
#: lo que dice un mundo en la raíz, en el orden en que se escribe
CAMPOS = ("rutas", "etiquetas", "horario", "color", "tema", "arte", "modos", "interlocutor")
#: lo que se suma entre la raíz y la máquina; lo demás, se pisa
SE_SUMAN = ("rutas", "etiquetas")
#: la cabeza de ese archivo, cuando telar lo crea
CABEZA = """# Los mundos de telar (las partes de la vida: trabajo, personal…), en todas las máquinas de esta raíz: qué carpetas y
# etiquetas son de cada uno, cuándo rige y cómo se ve (docs/configuracion.md, «[mundos]»). Lo escribe ⚙ mundos, que lo
# commitea y lo sube solo. En la configuración de cada máquina queda solo lo que es de ella: una ruta absoluta
# (~/worktrees/…), o un campo que ahí se quiere distinto.
"""
#: la de cuando este archivo decía solo el horario: ya no es cierta, y se cambia al escribir
CABEZA_DE_ANTES = """# Cuándo rige cada mundo de telar, en todas las máquinas de esta raíz: el horario de cada uno y el que rige fuera de
# todo horario (docs/configuracion.md, «[mundos]»). Lo escribe ⚙ mundos, que lo commitea y lo sube solo.
# Lo demás de un mundo (rutas, áreas, etiquetas, color, tema, modos) va en la configuración de cada máquina; lo que diga
# allá `horario` o `fuera` pisa esto, solo en esa máquina.
"""
#: el mensaje del commit de lo que escribe ⚙ mundos
MENSAJE = "mundos: lo cambiado en ⚙ mundos ({maquina})"


def archivo_de(datos: dict, origen=None) -> Path | None:
    """`<raiz>/.telar/mundos.toml` según esa configuración ya parseada (la raíz de `TELAR_RAIZ` o de `raiz`); None sin
    raíz, o si `origen` es ese mismo archivo."""
    from telar import temas

    return temas.archivo_de(datos, origen, nombre=ARCHIVO)


def es_absoluta(ruta: str) -> bool:
    return str(ruta).strip().startswith(("/", "~"))


def _validar(datos: dict) -> dict:
    """El TOML de la raíz ya parseado → {"fuera": str | None, "mundos": {mundo: lo escrito}, "antes": {nombre: el de hoy}}.
    ErrorDeConfig si no sirve."""
    from telar import config as mod_config
    from telar import temas
    from telar.config import ErrorDeConfig
    from telar.modos import TEMAS

    sobra = sorted(set(datos) - {"mundos", "antes"})
    if sobra:
        raise ErrorDeConfig(f"solo lleva [mundos], tablas [mundos.<nombre>] y [antes]; sobra «{sobra[0]}»")
    tabla = datos.get("mundos", {})
    if not isinstance(tabla, dict):
        raise ErrorDeConfig("se esperaban [mundos] y tablas [mundos.<nombre>]")
    fuera = tabla.get("fuera")
    if fuera is not None and not isinstance(fuera, str):
        raise ErrorDeConfig(f"mundos.fuera: el nombre de un mundo; llegó {fuera!r}")
    mundos = {}
    for nombre, cuerpo in tabla.items():
        if nombre == "fuera":
            continue
        if not isinstance(cuerpo, dict):
            raise ErrorDeConfig(f"mundos.{nombre}: no existe (fuera, o una tabla [mundos.<nombre>])")
        if "areas" in cuerpo:
            raise ErrorDeConfig(f"mundos.{nombre}.areas: lo de antes de `mundo` queda en la configuración de cada máquina")
        lejos = next((r for r in cuerpo.get("rutas") or () if isinstance(r, str) and es_absoluta(r)), "")
        if lejos:
            raise ErrorDeConfig(f"mundos.{nombre}.rutas: «{lejos}» es absoluta: va en la configuración de la máquina que la tiene")
        mundos[nombre] = cuerpo
    # con las reglas de siempre (los nombres, lo repetido en dos mundos, el horario, el color). Un tema que no hay no es un
    # error de este archivo: puede ser uno propio que todavía no llega, y doctor lo dice
    nombrados = [t for c in mundos.values() if isinstance(t := c.get("tema"), str) and temas.NOMBRE.fullmatch(t)]
    mod_config._mundos(mundos, temas=(*TEMAS, *nombrados))
    antes = datos.get("antes", {})
    if not isinstance(antes, dict) or not all(isinstance(v, str) for v in antes.values()):
        raise ErrorDeConfig('antes: un nombre que ya no se usa y cómo se llama hoy (oficina = "trabajo"), o "" si se borró')
    return {"fuera": fuera.strip() if isinstance(fuera, str) else None, "mundos": mundos, "antes": dict(antes)}


def _vacio() -> dict:
    return {"fuera": None, "mundos": {}, "antes": {}}


def leer_raiz(archivo: Path | None) -> tuple[dict, str]:
    """Lo de la raíz (`_validar`) y ""; si no se puede leer, su última versión commiteada (vacío, si no hay) y por qué:
    telar sigue con ella, y doctor lo dice. Sin eso, un choque de git a medio resolver dejaría a la máquina sin mundos, y
    lo de uno a la vista en el otro."""
    import tomllib

    from telar.config import ErrorDeConfig

    if archivo is None or not archivo.exists():
        return _vacio(), ""
    try:
        datos = tomllib.loads(archivo.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, tomllib.TOMLDecodeError) as e:
        error = f"{archivo}: no se lee ({e})"
    else:
        try:
            return _validar(datos), ""
        except ErrorDeConfig as e:
            error = f"{archivo}: {e}"
    commiteada = _commiteada(archivo)
    return (commiteada, f"{error}; vale la última versión commiteada") if commiteada is not None else (_vacio(), error)


#: lo commiteado de un archivo que no se lee: (ruta, mtime) → lo leído, o None. Se pregunta una vez por cada versión rota
_COMMITEADAS: dict[tuple[str, int], dict | None] = {}


def _commiteada(archivo: Path) -> dict | None:
    import subprocess
    import tomllib

    from telar.config import ErrorDeConfig

    clave = (str(archivo), archivo.stat().st_mtime_ns)
    if clave not in _COMMITEADAS:
        real = archivo.resolve()
        try:
            r = subprocess.run(["git", "-C", str(real.parent), "show", f"HEAD:./{real.name}"], capture_output=True, text=True,
                               timeout=10)
            _COMMITEADAS[clave] = _validar(tomllib.loads(r.stdout)) if r.returncode == 0 else None
        except (OSError, subprocess.SubprocessError, UnicodeDecodeError, tomllib.TOMLDecodeError, ErrorDeConfig):
            _COMMITEADAS[clave] = None
    return _COMMITEADAS[clave]


def hoy(antes: dict, nombre: str) -> str:
    """Cómo se llama hoy el mundo que se llamaba así, siguiendo la cadena de `[antes]`; "" si se borró. Uno que no está ahí,
    él mismo."""
    vistos = set()
    while nombre in antes and nombre not in vistos:
        vistos.add(nombre)
        nombre = antes[nombre]
    return "" if nombre in vistos else nombre


def _igual(campo: str, v) -> str:
    """Con qué se compara una ruta (con o sin la barra final es la misma) o una etiqueta."""
    return str(v).strip().rstrip("/") + "/" if campo == "rutas" else str(v).strip()


def _en_orden(raiz, aqui) -> list[str]:
    """Los de la raíz, en su orden, y los que solo dice la máquina donde ella los puso: después del que tienen antes ahí o, si no,
    antes del que tienen después; sin ninguno de la raíz cerca, al final. El orden da el color de los que no declaran el suyo."""
    salida, aqui = list(raiz), list(aqui)
    for i, n in enumerate(aqui):
        if n in salida:
            continue
        previo = next((x for x in reversed(aqui[:i]) if x in salida), None)
        sigue = next((x for x in aqui[i + 1:] if x in salida), None)
        salida.insert(salida.index(previo) + 1 if previo is not None else salida.index(sigue) if sigue is not None else len(salida), n)
    return salida


def juntar(tabla: dict, de_raiz: dict, *, con_raiz: bool = True) -> tuple[dict, dict, tuple[str, ...]]:
    """`[mundos]` de la máquina sobre lo de la raíz, con las reglas de arriba. Devuelve la tabla junta; de dónde sale cada cosa
    ({"mundos": {mundo: "raiz" | "maquina"}, "campos": {mundo: {campo: "raiz" | "maquina" | "ambas"}}, "aqui": {mundo:
    {campo: lo que agrega la máquina}}, "fuera": …}) y lo que no calza, en frases. Con raíz, un `fuera` de la máquina que no es
    de ningún mundo no se aplica (el mundo pudo irse en otra máquina); sin ella, se deja, y es un error de ese archivo."""
    de_raiz = {**_vacio(), **(de_raiz or {})}
    suyos, antes = de_raiz["mundos"], de_raiz["antes"]
    sobran: list[str] = []
    aqui: dict[str, dict] = {}
    for n, cuerpo in tabla.items():
        if not isinstance(cuerpo, dict):
            continue
        nombre = n
        if n not in suyos and n in antes:
            nombre = hoy(antes, n)
            if nombre not in suyos and nombre not in tabla:
                sobran.append(f"[mundos.{n}] de esta máquina no se aplica: ese mundo se borró")
                continue
            sobran.append(f"[mundos.{n}] de esta máquina se lee como de «{nombre}»: así se llama hoy")
        ya = aqui.get(nombre)
        if ya is None:
            aqui[nombre] = dict(cuerpo)
            continue
        for k, v in cuerpo.items():  # el nombre de antes y el de hoy, los dos: se juntan, y manda el de hoy
            ya[k] = [*ya[k], *v] if k in ("rutas", "etiquetas", "areas") and isinstance(v, list) and isinstance(ya.get(k), list) \
                else ya.get(k, v) if nombre != n else v

    # lo que la máquina le da a un mundo, y la raíz a otro: aquí es del que dice la máquina
    de_aqui = {(k, _igual(k, v)): n for n, c in aqui.items() for k in SE_SUMAN if isinstance(c.get(k), list) for v in c[k]}
    salida: dict = {k: v for k, v in tabla.items() if not isinstance(v, dict)}
    donde: dict = {"mundos": {}, "campos": {}, "aqui": {}, "fuera": ""}
    for n in _en_orden(suyos, aqui):
        donde["mundos"][n] = "raiz" if n in suyos else "maquina"
        cuerpo, campos = {}, {}
        for k, v in suyos.get(n, {}).items():
            if k in SE_SUMAN and isinstance(v, list):
                quedan = []
                for x in v:
                    otro = de_aqui.get((k, _igual(k, x)), n)
                    if otro == n:
                        quedan.append(x)
                    else:
                        sobran.append(f"«{x}» es de «{n}» en la raíz y de «{otro}» en esta máquina: aquí vale la de la máquina")
                v = quedan
            cuerpo[k], campos[k] = v, "raiz"
        for k, v in aqui.get(n, {}).items():
            if k in SE_SUMAN and isinstance(v, list) and cuerpo.get(k):
                hay = {_igual(k, x) for x in cuerpo[k]}
                nuevas = [x for x in v if _igual(k, x) not in hay]
                cuerpo[k] = [*cuerpo[k], *nuevas]
                campos[k] = "ambas" if v else campos[k]
            else:
                cuerpo[k], campos[k] = v, "maquina"
            if k in SE_SUMAN and isinstance(v, list):
                # lo que agrega: lo que la raíz dice igual no es solo de aquí
                alla = {_igual(k, x) for x in suyos.get(n, {}).get(k) or ()}
                if solo := [x for x in v if _igual(k, x) not in alla]:
                    donde["aqui"].setdefault(n, {})[k] = solo
        salida[n], donde["campos"][n] = cuerpo, campos
    nombres = donde["mundos"]
    if "fuera" in tabla:
        donde["fuera"], de_aca = "maquina", tabla["fuera"]
        if con_raiz and isinstance(de_aca, str) and de_aca and de_aca not in nombres:
            salida["fuera"] = hoy(antes, de_aca) if hoy(antes, de_aca) in nombres else ""
            sobran.append(f"fuera = «{de_aca}» de esta máquina no se aplica: no hay un mundo con ese nombre" if not salida["fuera"]
                          else f"fuera = «{de_aca}» de esta máquina se lee como «{salida['fuera']}»: así se llama hoy")
    elif (fuera := de_raiz["fuera"]) is not None:
        if not fuera or fuera in nombres:
            salida["fuera"], donde["fuera"] = fuera, "raiz"
        else:
            sobran.append(f"fuera = «{fuera}» no se aplica: no hay un mundo con ese nombre")
    return salida, donde, tuple(sobran)


def leidos(destino) -> dict:
    """`[mundos]` como los ve la máquina de ese archivo de configuración: lo de la raíz y lo suyo, sin revisar. Para quien
    pregunta quién nombra un tema o un modo sin leer la configuración entera."""
    import tomllib

    from telar import mundos

    destino = mundos._destino(destino)
    if not destino.exists():
        return {}
    datos = tomllib.loads(destino.read_text(encoding="utf-8"))
    return juntar(mundos._leidos(destino), leer_raiz(archivo_de(datos, destino))[0])[0]


def choques_de(config, nombre: str = "", tramos=None) -> list[dict]:
    """Dónde se pisan los horarios de los mundos de esa configuración (telar.horario.choques); con `nombre` y `tramos`, con
    ese horario en vez del suyo, y solo los choques de ese."""
    from telar import horario as mod_horario

    por_mundo = {m.nombre: m.horario for m in getattr(config, "mundos", ()) or ()}
    if nombre:
        # el que se edita, primero: el choque se dice desde él
        por_mundo = {nombre: tuple(tramos or ()), **{k: v for k, v in por_mundo.items() if k != nombre}}
    salida = mod_horario.choques(por_mundo)
    return [c for c in salida if nombre in c["mundos"]] if nombre else salida


# ── escribir: los dos archivos, la raíz y la máquina, o ninguno ──────────────────────────────────────────────────────


def _revisar(nuevo: str, destino: Path) -> None:
    """Que lo que se va a escribir en el archivo de la raíz se siga leyendo como tal."""
    import tomllib

    from telar.config import ErrorDeConfig

    try:
        _validar(tomllib.loads(nuevo))
    except (tomllib.TOMLDecodeError, ErrorDeConfig) as e:
        raise ErrorDeConfig(f"no escribí nada: {destino} no se podría leer ({e})") from e


def _guardar(destino: Path, texto: str) -> None:
    destino = destino.resolve()
    destino.parent.mkdir(parents=True, exist_ok=True)
    temporal = destino.with_name(destino.name + ".nuevo")
    temporal.write_text(texto, encoding="utf-8")
    if destino.exists():
        os.chmod(temporal, destino.stat().st_mode & 0o777)
    os.replace(temporal, destino)


class _Textos:
    """El texto de la raíz y el de la máquina mientras se cambian: `raiz` y `maquina` se reescriben con telar.tablas_toml y
    `escribir` revisa y deja los dos, o ninguno. ErrorDeConfig si el de la raíz está y no se lee: no se escribe encima."""

    def __init__(self, config):
        from telar import mundos
        from telar.config import ErrorDeConfig

        self.archivo: Path | None = getattr(config, "mundos_archivo", None)
        if self.archivo is not None and getattr(config, "mundos_error", ""):
            raise ErrorDeConfig(f"no escribí nada: {config.mundos_error}")
        self.config_toml: Path = mundos._destino(getattr(config, "origen", None))
        self.habia = self.archivo is not None and self.archivo.exists()
        self.raiz_antes = self.archivo.read_text(encoding="utf-8") if self.habia else ""
        self.maquina_antes = self.config_toml.read_text(encoding="utf-8") if self.config_toml.exists() else ""
        self.raiz = self.raiz_antes or CABEZA
        if self.raiz.startswith(CABEZA_DE_ANTES):
            self.raiz = CABEZA + self.raiz[len(CABEZA_DE_ANTES):]
        self._raiz_sin_tocar = self.raiz
        self.maquina = self.maquina_antes

    def en_raiz(self) -> dict:
        import tomllib

        return {**_vacio(), **_validar(tomllib.loads(self.raiz))}

    def en_maquina(self) -> dict:
        import tomllib

        tabla = tomllib.loads(self.maquina).get("mundos", {})
        return tabla if isinstance(tabla, dict) else {}

    def a_la_raiz(self, nombre: str) -> None:
        """Un mundo que solo dice la máquina, también en la raíz: en el lugar que ya tiene, para que el orden no cambie."""
        from telar import tablas_toml as tt

        en_raiz = self.en_raiz()["mundos"]
        if nombre in en_raiz:
            return
        orden = _en_orden(en_raiz, [n for n, c in self.en_maquina().items() if isinstance(c, dict)])
        sigue = next((n for n in orden[orden.index(nombre) + 1:] if n in en_raiz), "") if nombre in orden else ""
        self.raiz = tt.agregar_tabla(self.raiz, ("mundos", nombre), ("mundos", sigue) if sigue else ())

    def poner(self, nombre: str, campo: str, valor) -> None:
        """Un campo de un mundo, a la raíz, y fuera de la máquina; una ruta absoluta y las `areas`, a la máquina. None lo quita."""
        from telar import tablas_toml as tt

        camino = ("mundos", nombre)
        if campo == "areas":
            self.maquina = tt.poner(self.maquina, camino, campo, valor)
            return
        if campo in SE_SUMAN and valor:  # lo que pasa a ser de este deja de ser, en la raíz, del que la tenía
            suyas = {_igual(campo, x) for x in valor}
            for n, c in self.en_raiz()["mundos"].items():
                quedan = [x for x in c.get(campo, ()) if _igual(campo, x) not in suyas]
                if n != nombre and len(quedan) != len(c.get(campo, ())):
                    self.raiz = tt.poner(self.raiz, ("mundos", n), campo, (tuple(quedan) if campo == "rutas" else quedan) or None)
        de_aqui = None
        if campo == "rutas" and valor:
            de_aqui = [r for r in valor if es_absoluta(r)] or None
            valor = tuple(r for r in valor if not es_absoluta(r)) or None
        if valor:
            self.a_la_raiz(nombre)
        self.raiz = tt.poner(self.raiz, camino, campo, valor)
        self.maquina = tt.poner(self.maquina, camino, campo, de_aqui)

    def ordenar(self) -> None:
        """Quitar de la máquina las tablas que quedaron vacías de un mundo que ya dice la raíz; mientras quede uno que solo dice la
        máquina, no: dicen el orden, y sin ellas los mundos cambiarían de lugar y de color."""
        from telar import tablas_toml as tt

        en_raiz, aqui = self.en_raiz()["mundos"], self.en_maquina()
        if any(isinstance(c, dict) and n not in en_raiz for n, c in aqui.items()):
            return
        for n, cuerpo in aqui.items():
            if cuerpo == {} and n in en_raiz:
                self.maquina = tt.vaciar(self.maquina, ("mundos", n))

    @property
    def cambia_la_raiz(self) -> bool:
        return self.archivo is not None and self.raiz != self._raiz_sin_tocar

    def escribir(self) -> None:
        from telar import config as mod_config

        if self.cambia_la_raiz:
            _revisar(self.raiz, self.archivo)
            _guardar(self.archivo, self.raiz)
        if self.maquina == self.maquina_antes:
            return
        try:
            # con la raíz ya escrita: la configuración se revisa como se va a leer
            mod_config.revisar_antes_de_escribir(self.maquina_antes, self.maquina, self.config_toml)
            _guardar(self.config_toml, self.maquina)
        except Exception:
            self.devolver_la_raiz()
            raise

    def devolver_la_raiz(self) -> None:
        if not self.cambia_la_raiz:
            return
        if self.habia:
            _guardar(self.archivo, self.raiz_antes)
        else:
            self.archivo.unlink(missing_ok=True)


def _relativa(config, ruta: str) -> str:
    """Una ruta como va en la raíz: la absoluta que cae dentro de la raíz, relativa a ella; las demás, igual."""
    if not es_absoluta(ruta):
        return ruta
    raiz = os.path.normpath(os.path.expanduser(str(getattr(config, "raiz", "") or "")))
    absoluta = os.path.normpath(os.path.expanduser(ruta.strip()))
    if not os.path.isabs(raiz) or not absoluta.startswith(raiz.rstrip("/") + "/"):
        return ruta
    return absoluta[len(raiz.rstrip("/")) + 1:] + ("/" if ruta.rstrip().endswith("/") else "")


def _cambiar(config, cambios: dict[str, dict]) -> dict[str, dict]:
    """Varios campos de varios mundos, de una vez: {mundo: {campo: valor}}. Lo revisa todo antes de escribir nada."""
    from telar import config as mod_config
    from telar import horario as mod_horario
    from telar import mundos
    from telar import temas as mod_temas

    hay = {m.nombre: m for m in getattr(config, "mundos", ()) or ()}
    limpio: dict[str, dict] = {}
    for nombre, valores in cambios.items():
        if nombre not in hay:
            raise KeyError(nombre)
        limpio[nombre] = mundos.limpiar(nombre, valores)
        if limpio[nombre].get("rutas"):
            limpio[nombre]["rutas"] = list(dict.fromkeys(_relativa(config, r) for r in limpio[nombre]["rutas"]))
        if "horario" in valores:
            try:
                tramos = mod_horario.leer_horario(limpio[nombre]["horario"])
            except ValueError as e:
                raise mod_config.ErrorDeConfig(f"mundos.{nombre}.horario: {e}") from None
            pisan = choques_de(config, nombre, tramos)
            if pisan:
                mas = f" (y {len(pisan) - 1} más)" if len(pisan) > 1 else ""
                raise mod_config.ErrorDeConfig(f"mundos.{nombre}.horario: {mod_horario.decir_choque(pisan[0])}{mas}: a esa hora no "
                                               "regiría ninguno de los dos. Acorta uno de los dos")
    quedaria = {n: {k: list(getattr(m, k)) for k in ("areas", "rutas", "etiquetas")} for n, m in hay.items()}
    for n, v in limpio.items():
        quedaria[n].update({k: v[k] or [] for k in ("areas", "rutas", "etiquetas") if k in v})
    mundos.sin_repetir(quedaria, limpio)
    destino = mundos._destino(getattr(config, "origen", None))
    for n, v in limpio.items():
        cuerpo = {**quedaria[n], **{k: x for k, x in v.items() if x is not None and k not in quedaria[n]}}
        nuevos, _ = mod_config._mundos({n: cuerpo}, temas=(*mod_temas.en(destino), *mod_temas.faltan(destino)))
        if "modos" in v:
            mod_config._modos_de_mundos(nuevos, mundos._modos_leidos(destino))

    textos = _Textos(config)
    if textos.archivo is None:
        for n, v in limpio.items():
            mundos.ajustar(textos.config_toml, n, v)
        return limpio
    for n, v in limpio.items():
        _al_nombre_de_hoy(textos, n)
        for k in (*CAMPOS, "areas"):
            if k in v:
                textos.poner(n, k, v[k])
    textos.ordenar()
    textos.escribir()
    return limpio


def _al_nombre_de_hoy(textos: _Textos, nombre: str) -> None:
    """Si la máquina todavía dice ese mundo con un nombre de antes, su tabla pasa a llamarse como hoy."""
    from telar import tablas_toml as tt

    aqui, antes = textos.en_maquina(), textos.en_raiz()["antes"]
    for n in aqui:
        if n in antes and nombre not in aqui and hoy(antes, n) == nombre:
            textos.maquina = tt.renombrar_tabla(textos.maquina, ("mundos", n), ("mundos", nombre))
            return


def cambiar(config, nombre: str, valores: dict) -> dict:
    """Lo que hace `PATCH /mundos/<n>`: cada campo que se da, revisado, a la raíz, y fuera de la máquina si estaba; una ruta
    absoluta y las `areas` de antes, a la máquina. Vacío (o None), fuera de las dos. Sin raíz, todo a la máquina
    (telar.mundos.ajustar). Devuelve lo escrito. KeyError si no hay ese mundo; ErrorDeConfig si algo no sirve."""
    return _cambiar(config, {nombre: valores})[nombre]


def asignar(config, ruta: str, mundo: str) -> bool:
    """Esa carpeta de la raíz (y lo que tiene dentro, salvo lo que diga otra cosa) pasa a ser de ese mundo, y deja de ser del que
    la tenía; con `mundo` "", queda como la de arriba. Si la de arriba ya es de ese mundo, no hace falta escribirla. True si
    cambió algo. KeyError si no hay ese mundo; ErrorDeConfig si no es una carpeta de la raíz o si su mundo lo dice su
    agente.toml."""
    from telar import mundos
    from telar.config import ErrorDeConfig

    limpia = _relativa(config, str(ruta or "").strip()).strip("/")
    if not limpia or es_absoluta(_relativa(config, str(ruta))) or ".." in Path(limpia).parts or limpia == "." \
            or not (Path(config.raiz) / limpia).is_dir():
        raise ErrorDeConfig(f"«{ruta}» no es una carpeta de la raíz")
    hay = {m.nombre: m for m in getattr(config, "mundos", ()) or ()}
    if mundo and mundo not in hay:
        raise KeyError(mundo)
    cosa = mundos._absoluta(config, limpia)
    agente = next((r for p, _, r in mundos._carpetas_de_agentes(config) if f"{cosa}/".startswith(p)), "")
    if agente:
        raise ErrorDeConfig(f"«{limpia}/» es de un agente que dice su mundo en {agente}: cámbialo ahí")

    quedan = {n: [r for r in m.rutas if mundos._absoluta(config, r) != cosa] for n, m in hay.items()}
    cambios = {n: {"rutas": rs} for n, rs in quedan.items() if n != mundo and len(rs) != len(hay[n].rutas)}
    if mundo:
        prefijos = sorted(((mundos._absoluta(config, r) + ("/" if r.endswith("/") else ""), n) for n, rs in quedan.items() for r in rs),
                          key=lambda x: -len(x[0]))
        de_arriba = next((n for p, n in prefijos if f"{cosa}/".startswith(p)), "")
        if de_arriba != mundo and len(quedan[mundo]) == len(hay[mundo].rutas):
            cambios[mundo] = {"rutas": [*quedan[mundo], f"{limpia}/"]}
    if not cambios:
        return False
    _cambiar(config, cambios)
    return True


def cambiar_fuera(config, valor: str) -> str:
    """`[mundos] fuera` (el que rige fuera de todo horario; vacío, ambos), en la raíz, y fuera de la máquina si estaba. Sin
    raíz, en la máquina (telar.mundos.poner_fuera). Devuelve lo escrito. ErrorDeConfig si no es uno de los que hay."""
    from telar import config as mod_config
    from telar import mundos
    from telar import tablas_toml as tt

    textos = _Textos(config)
    if textos.archivo is None:
        return mundos.poner_fuera(textos.config_toml, valor)
    valor = str(valor or "").strip()
    nombres = mundos.declarados(config)
    if valor and valor not in nombres:
        raise mod_config.ErrorDeConfig(f"mundos.fuera: el nombre de uno de los mundos que hay "
                                       f"({', '.join(nombres) or 'no hay'}); llegó {valor!r}")
    textos.raiz = tt.poner(textos.raiz, ("mundos",), "fuera", valor or None)
    textos.maquina = tt.poner(textos.maquina, ("mundos",), "fuera", None)
    textos.escribir()
    return valor


# ── crear, renombrar y borrar ──────────────────────────────────────────────────────────────────────────────────────


def _olvidar_antes(textos: _Textos, nombre: str) -> None:
    """Un nombre que vuelve a ser un mundo deja de ser uno de antes; los que apuntaban a él eran de otro: quedan borrados."""
    from telar import tablas_toml as tt

    antes = textos.en_raiz()["antes"]
    for k, v in antes.items():
        if k == nombre:
            textos.raiz = tt.poner(textos.raiz, ("antes",), k, None)
        elif v == nombre:
            textos.raiz = tt.poner(textos.raiz, ("antes",), k, "")
    textos.raiz = tt.vaciar(textos.raiz, ("antes",))


def crear(config, nombre: str) -> str:
    """Un mundo nuevo en la raíz, vacío, después del último: lo suyo se le pone después. Sin raíz, en la máquina
    (telar.mundos.crear). Devuelve su nombre. FileExistsError si ya hay uno así; ErrorDeConfig si el nombre no sirve."""
    from telar import mundos
    from telar import tablas_toml as tt

    textos = _Textos(config)
    if textos.archivo is None:
        return mundos.crear(textos.config_toml, nombre)
    nombre = mundos.revisar_nombre(nombre, mundos.declarados(config))
    _olvidar_antes(textos, nombre)
    textos.raiz = tt.agregar_tabla(textos.raiz, ("mundos", nombre))
    if any(isinstance(c, dict) and n not in textos.en_raiz()["mundos"] for n, c in textos.en_maquina().items()):
        # con mundos que solo dice esta máquina, también ahí, vacío: así queda después de ellos (`_en_orden`)
        textos.maquina = tt.agregar_tabla(textos.maquina, ("mundos", nombre))
    textos.escribir()
    return nombre


def renombrar(config, viejo: str, nuevo: str) -> str:
    """El mundo `viejo` pasa a llamarse `nuevo`: su tabla en la raíz y en la máquina, `fuera`, y los modos y los proveedores de la
    máquina que lo nombran. El nombre de antes queda en `[antes]`, así que las otras máquinas y lo que todavía lo diga (una
    tarea, un agente) se siguen leyendo. Las tareas y los agentes de aquí los pasa telar.mundos.pasar_al_nombre_de_hoy. KeyError
    si no hay `viejo`; FileExistsError si ya hay un `nuevo`; ErrorDeConfig si el nombre no sirve."""
    from telar import mundos
    from telar import tablas_toml as tt

    textos = _Textos(config)
    hay = mundos.declarados(config)
    if viejo not in hay:
        raise KeyError(viejo)
    nuevo = mundos.revisar_nombre(nuevo, hay)
    if textos.archivo is not None:
        _al_nombre_de_hoy(textos, viejo)
        _olvidar_antes(textos, nuevo)
        textos.a_la_raiz(viejo)
        textos.raiz = tt.renombrar_tabla(textos.raiz, ("mundos", viejo), ("mundos", nuevo))
        if textos.en_raiz()["fuera"] == viejo:
            textos.raiz = tt.poner(textos.raiz, ("mundos",), "fuera", nuevo)
        textos.raiz = tt.poner(textos.raiz, ("antes",), viejo, nuevo)
    textos.maquina = mundos.renombrar_en(textos.maquina, viejo, nuevo)
    textos.escribir()
    return nuevo


def borrar(config, nombre: str) -> bool:
    """Quita ese mundo de la raíz y de la máquina (y `fuera`, si era él): lo que era suyo queda sin mundo, o con el de la carpeta de
    arriba. Su nombre queda en `[antes]`, para que no vuelva porque otra máquina todavía lo diga. Sin raíz, de la máquina
    (telar.mundos.borrar). True si estaba."""
    from telar import mundos
    from telar import tablas_toml as tt

    textos = _Textos(config)
    if textos.archivo is None:
        return mundos.borrar(textos.config_toml, nombre)
    if nombre not in mundos.declarados(config):
        return False
    _al_nombre_de_hoy(textos, nombre)
    textos.raiz = tt.quitar_tabla(textos.raiz, ("mundos", nombre))
    if textos.en_raiz()["fuera"] == nombre:
        textos.raiz = tt.poner(textos.raiz, ("mundos",), "fuera", None)
    textos.raiz = tt.poner(textos.raiz, ("antes",), nombre, "")
    if textos.en_maquina().get("fuera") == nombre:
        textos.maquina = tt.poner(textos.maquina, ("mundos",), "fuera", None)
    textos.maquina = tt.quitar_tabla(textos.maquina, ("mundos", nombre))
    textos.escribir()
    return True


# ── la migración: los mundos de la configuración de una máquina, a la raíz ────────────────────────────────────────────


def _mismo(campo: str, a, b) -> bool:
    from telar import horario as mod_horario

    if campo != "horario":
        return a == b

    def forma(v):
        return sorted((t.dias, t.desde, t.hasta) for t in mod_horario.leer_horario(v))

    try:
        return forma(a) == forma(b)
    except ValueError:
        return False


def _lo_que_rige(config) -> tuple:
    """Todo lo que dicen los mundos de una configuración, como se aplica: si esto no cambia, migrar no cambió nada."""
    from telar import mundos

    color = mundos.colores(config)
    return (tuple((m.nombre, tuple(sorted({mundos._absoluta(config, r) + ("/" if r.endswith("/") else "") for r in m.rutas})),
                   tuple(sorted(set(m.etiquetas))), tuple(sorted(m.areas)), tuple((t.dias, t.desde, t.hasta) for t in m.horario),
                   color[m.nombre], m.tema, m.arte, m.modos) for m in config.mundos), config.mundos_fuera)


def migrar(config, *, ver: bool = False, ahora=None) -> dict:
    """Pasa los mundos de la configuración de esta máquina a la raíz sin cambiar lo que rige aquí. Cada cosa: si la raíz no la
    dice, pasa (`pasan`); si dice lo mismo, sale de la máquina (`iguales`); si dice otra, se queda en la máquina, que la sigue
    pisando (`quedan`, con lo que dice la raíz: nada se pierde); una ruta absoluta y las `areas` de antes son de la máquina, y
    se quedan (`de_aqui`). `diffs`, cómo cambia cada archivo.

    Antes de escribir, un respaldo de la configuración al lado (`config.toml.antes-de-mundos-en-raiz-AAAAMMDD-HHMMSS`);
    después, si la configuración no queda rigiendo igual, lo devuelve todo como estaba y es un error. Con `ver`, solo dice
    qué haría. ErrorDeConfig si no hay raíz (sin `raiz`) o no se lee."""
    import datetime as dt
    import difflib
    import shutil

    from telar import config as mod_config
    from telar import tablas_toml as tt

    textos = _Textos(config)
    if textos.archivo is None:
        raise mod_config.ErrorDeConfig("la configuración no dice `raiz`: no hay raíz adonde llevar los mundos")
    aqui, alla = textos.en_maquina(), textos.en_raiz()
    pasan: list[dict] = []
    iguales: list[dict] = []
    quedan: list[dict] = []
    de_aqui: list[dict] = []
    for nombre, cuerpo in aqui.items():
        if not isinstance(cuerpo, dict):
            continue
        if nombre not in alla["mundos"] and nombre in alla["antes"]:
            quedan.append({"mundo": nombre, "clave": "", "aqui": "", "raiz": f"ya no se usa: {hoy(alla['antes'], nombre) or 'se borró'}"})
            continue
        suyo = alla["mundos"].get(nombre)
        if suyo is None:
            pasan.append({"mundo": nombre, "clave": "", "valor": ""})
            textos.a_la_raiz(nombre)
        suyo = suyo or {}
        for k in (*CAMPOS, *(k for k in cuerpo if k not in CAMPOS)):
            if k not in cuerpo:
                continue
            v = cuerpo[k]
            uno = {"mundo": nombre, "clave": k}
            if k not in CAMPOS:
                de_aqui.append({**uno, "valor": v})
            elif k not in SE_SUMAN:
                if k not in suyo:
                    pasan.append({**uno, "valor": v})
                elif _mismo(k, v, suyo[k]):
                    iguales.append({**uno, "valor": v})
                else:
                    quedan.append({**uno, "aqui": v, "raiz": suyo[k]})
                    continue
                textos.raiz = tt.poner(textos.raiz, ("mundos", nombre), k, suyo.get(k, v))
                textos.maquina = tt.poner(textos.maquina, ("mundos", nombre), k, None)
            else:
                v = list(dict.fromkeys(_relativa(config, x) if k == "rutas" else x for x in v))
                de_quien = {_igual(k, x): n for n, c in alla["mundos"].items() for x in c.get(k, ())}
                se_quedan = [x for x in v if k == "rutas" and es_absoluta(x)]
                de_otro = [x for x in v if x not in se_quedan and de_quien.get(_igual(k, x), nombre) != nombre]
                ya = [x for x in v if de_quien.get(_igual(k, x)) == nombre]
                nuevas = [x for x in v if x not in (*se_quedan, *de_otro, *ya)]
                pasan += [{**uno, "valor": nuevas}] if nuevas else []
                iguales += [{**uno, "valor": ya}] if ya else []
                quedan += [{**uno, "aqui": x, "raiz": f"de «{de_quien[_igual(k, x)]}»"} for x in de_otro]
                de_aqui += [{**uno, "valor": se_quedan}] if se_quedan else []
                if nuevas:
                    juntas = [*suyo.get(k, ()), *nuevas]
                    textos.raiz = tt.poner(textos.raiz, ("mundos", nombre), k, tuple(juntas) if k == "rutas" else juntas)
                if nuevas or ya:
                    textos.maquina = tt.poner(textos.maquina, ("mundos", nombre), k, [*se_quedan, *de_otro] or None)
    if isinstance(aqui.get("fuera"), str):
        uno, v = {"mundo": "", "clave": "fuera"}, aqui["fuera"]
        if alla["fuera"] is None or alla["fuera"] == v:
            (pasan if alla["fuera"] is None else iguales).append({**uno, "valor": v})
            textos.raiz = tt.poner(textos.raiz, ("mundos",), "fuera", v)
            textos.maquina = tt.poner(textos.maquina, ("mundos",), "fuera", None)
        else:
            quedan.append({**uno, "aqui": v, "raiz": alla["fuera"]})
    if pasan or iguales:
        textos.ordenar()
        textos.maquina = tt.vaciar(textos.maquina, ("mundos",))

    def diff(antes: str, despues: str, archivo: Path) -> str:
        return "".join(difflib.unified_diff(antes.splitlines(keepends=True), despues.splitlines(keepends=True), str(archivo),
                                            str(archivo), n=1))

    plan = {"raiz": str(textos.archivo), "maquina": str(textos.config_toml), "pasan": pasan, "iguales": iguales, "quedan": quedan,
            "de_aqui": de_aqui, "respaldo": "", "escrito": False,
            "diffs": {"raiz": diff(textos.raiz_antes, textos.raiz, textos.archivo) if pasan else "",
                      "maquina": diff(textos.maquina_antes, textos.maquina, textos.config_toml)}}
    if ver or not (pasan or iguales):
        return plan

    antes = _lo_que_rige(mod_config.cargar(textos.config_toml))
    marca = (ahora or dt.datetime.now()).strftime("%Y%m%d-%H%M%S")
    respaldo = textos.config_toml.with_name(f"{textos.config_toml.name}.antes-de-mundos-en-raiz-{marca}")
    shutil.copy2(textos.config_toml, respaldo)
    plan["respaldo"] = str(respaldo)
    try:
        textos.escribir()
        despues = _lo_que_rige(mod_config.cargar(textos.config_toml))
        if despues != antes:
            raise mod_config.ErrorDeConfig(f"la configuración no quedó rigiendo igual ({antes} → {despues}); la dejé como estaba")
    except Exception:
        shutil.copy2(respaldo, textos.config_toml)
        textos.devolver_la_raiz()
        raise
    plan["escrito"] = True
    return plan


# ── que llegue a las otras máquinas: commitear ese archivo, solo ese, y subirlo (como los temas) ──────────────────


def subir(archivo_raiz: Path, *, estado: Path | None = None, empujar: bool = True, mensaje: str = ""):
    """Commitea el archivo de la raíz (solo ese) y, con `empujar`, lo sube (telar.temas.subir)."""
    import socket

    from telar import temas

    return temas.subir(archivo_raiz, estado=estado, empujar=empujar,
                       mensaje=mensaje or MENSAJE.format(maquina=socket.gethostname().split(".")[0]))


def subir_luego(config, **kw) -> None:
    """Después de una escritura de ⚙ mundos: commitear y subir el archivo de la raíz al rato (telar.temas.subir_luego)."""
    import socket

    from telar import temas

    archivo_raiz = getattr(config, "mundos_archivo", None)
    if archivo_raiz is None:
        return
    temas.subir_luego(config, archivo=archivo_raiz, mensaje=MENSAJE.format(maquina=socket.gethostname().split(".")[0]), **kw)


def atrasado(archivo_raiz: Path) -> str:
    """Si el archivo de la raíz de esta máquina no es el último de arriba (telar.temas.atrasado)."""
    from telar import temas

    return temas.atrasado(archivo_raiz)
