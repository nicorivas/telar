"""Los `[disparadores]` de la configuración: la forma de antes de un periódico y de un atajo, que se sigue leyendo.

    [disparadores.resumen]             # un reloj → un periódico con `cuando`
    cuando = "30 8 * * 1-5"
    comando = "~/bin/resumen --corto"

    [disparadores.tablero]             # un cambio → un periódico con `al`
    al = "cambio:tareas"
    comando = "~/bin/tablero --rehacer"

    [disparadores.correo]              # una tecla → un [atajos.m]
    tecla = "m"
    mensaje = "/correo"
    hilo = "⚑ correo"                  # el nombre del hilo (en [atajos], `nombre`)
    aparece = "correo"                 # dónde se muestra (en [atajos], `en`)

Aquí solo se lee y se traduce: los de reloj y de cambio son un proceso más de `telar periodicos`
(`telar.periodicos.completo`), y los de tecla, un `[atajos.<tecla>]` (`telar.config`). `telar doctor` escribe el que
reemplaza a cada uno (`de_hoy`). Esta forma no gana nada nuevo: los filtros y el freno de «al cambiar» son del periódico
(telar.al_cambiar). Por qué se retiró, en docs/propuestas/primitivas-revision.md, paso 6.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

#: el nombre va en el crontab y en `<estado>/periodicos/<nombre>.json`, como el de un periódico
NOMBRE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,47}$")
#: un tema de `telar cambio` (telar.ordenes.cambio)
TEMA = re.compile(r"^[a-z0-9-]{1,40}$")
#: las tres maneras de decir cuándo, y la que dice cada una
CUANDO = {"cuando": "reloj", "tecla": "tecla", "al": "cambio"}
#: lo que acepta cada una, además de su clave de cuándo
_CLAVES = {
    "reloj": {"comando", "mensaje", "agente", "hilo", "max_abiertos", "efimero", "argumentos", "carpeta", "descripcion",
              "activo"},
    "cambio": {"comando", "mensaje", "agente", "hilo", "max_abiertos", "efimero", "argumentos", "carpeta", "descripcion",
               "activo"},
    "tecla": {"mensaje", "agente", "hilo", "descripcion", "aparece", "activo"},
}


@dataclass(frozen=True, slots=True)
class Disparador:
    nombre: str
    #: una de las tres, las otras vacías: el horario cron, la tecla o lo que espera («cambio:<tema>»)
    cuando: str = ""
    tecla: str = ""
    al: str = ""
    comando: str = ""
    mensaje: str = ""
    agente: str = ""
    hilo: str = ""
    max_abiertos: int = 1
    #: si el hilo que abre se cierra solo, archivado, cuando terminó su trabajo (telar.efimeros): reloj y cambio. None, no se
    #: dijo: sí, si abre uno (telar.periodicos.Proceso.se_cierra)
    efimero: bool | None = None
    argumentos: tuple[str, ...] = ()
    carpeta: str = ""
    descripcion: str = ""
    #: solo la tecla: dónde se muestra («hoy», la clave de una vista o «seccion:<clave>»)
    aparece: str = ""
    activo: bool = True

    @property
    def tipo(self) -> str:
        return "reloj" if self.cuando else "tecla" if self.tecla else "cambio"

    @property
    def tema(self) -> str:
        """La colección que espera uno de cambio; "" los demás."""
        return self.al.split(":", 1)[1] if self.al.startswith("cambio:") else ""

    def proceso(self):
        """El de reloj o el de cambio, como el periódico que es."""
        from telar.periodicos import Proceso

        return Proceso(nombre=self.nombre, cuando=self.cuando, al=self.al, comando=self.comando, mensaje=self.mensaje,
                       agente=self.agente, hilo=self.hilo, max_abiertos=self.max_abiertos, efimero=self.efimero,
                       argumentos=self.argumentos, carpeta=self.carpeta, descripcion=self.descripcion,
                       activo=self.activo, disparador=True)

    def atajo(self) -> dict:
        """El de tecla como el `[atajos.<tecla>]` que da lo mismo, para la validación de siempre."""
        cuerpo = {"nombre": self.hilo or self.nombre, "mensaje": self.mensaje}
        for clave, valor in (("descripcion", self.descripcion), ("agente", self.agente), ("en", self.aparece)):
            if valor:
                cuerpo[clave] = valor
        return cuerpo


def _error(texto: str):
    from telar.config import ErrorDeConfig

    return ErrorDeConfig(texto)


def uno(nombre: str, cuerpo: object) -> Disparador:
    """Un `[disparadores.x]`, validado. Los errores nombran el disparador (`disparadores.x.cuando: …`)."""
    donde = f"disparadores.{nombre}"
    if not isinstance(cuerpo, dict):
        raise _error(f"{donde}: se esperaba una tabla, llegó {cuerpo!r}")
    if not NOMBRE.match(nombre):
        raise _error(f"{donde}: el nombre va en minúsculas, con letras, números, - y _ (va en el crontab)")
    cuales = [c for c in CUANDO if c in cuerpo]
    if len(cuales) != 1:
        dice = f"llegaron {' y '.join(cuales)}" if cuales else "falta"
        raise _error(f"{donde}: cuándo, una sola de cuando (un horario cron), tecla o al (\"cambio:<tema>\"): {dice}")
    tipo = CUANDO[cuales[0]]
    validas = _CLAVES[tipo] | {cuales[0]}
    for clave in sorted(set(cuerpo) - validas):
        todas = set().union(*_CLAVES.values()) | set(CUANDO)
        raise _error(f"{donde}.{clave}: " + (f"no va con {cuales[0]}" if clave in todas else "no existe"))
    campos: dict = {}
    for clave, valor in cuerpo.items():
        if clave == "max_abiertos":
            if isinstance(valor, bool) or not isinstance(valor, int) or valor < 1:
                raise _error(f"{donde}.max_abiertos: un número entero desde 1, llegó {valor!r}")
        elif clave == "argumentos":
            if not isinstance(valor, list) or not all(isinstance(x, str) for x in valor):
                raise _error(f"{donde}.argumentos: se esperaba una lista de textos, llegó {valor!r}")
            valor = tuple(valor)
        elif clave in ("activo", "efimero"):
            if not isinstance(valor, bool):
                raise _error(f"{donde}.{clave}: true o false, llegó {valor!r}")
        elif not isinstance(valor, str):
            raise _error(f"{donde}.{clave}: se esperaba un texto, llegó {valor!r}")
        else:
            valor = valor.strip() if clave not in ("comando", "mensaje") else valor
            if clave == "aparece" and not valor:
                raise _error(f"{donde}.aparece: «hoy», la clave de una vista o «seccion:<clave>», llegó {cuerpo[clave]!r}")
        campos[clave] = valor
    d = Disparador(nombre=nombre, **campos)
    if tipo == "reloj":
        from telar.periodicos import ErrorDePeriodicos, Horario

        try:
            Horario(d.cuando)
        except ErrorDePeriodicos as e:
            raise _error(f"{donde}.cuando: {e}") from None
    elif tipo == "tecla":
        if len(d.tecla) != 1:
            raise _error(f"{donde}.tecla: un solo carácter, llegó {d.tecla!r}")
        if not d.mensaje.strip():
            raise _error(f"{donde}: una tecla abre un hilo con un mensaje: falta mensaje")
    elif not d.tema or not TEMA.match(d.tema):
        raise _error(f"{donde}.al: \"cambio:<tema>\", con el tema de `telar cambio` (letras, números y guiones);"
                     f" llegó {d.al!r}")
    if tipo != "tecla":
        if bool(d.comando.strip()) == bool(d.mensaje.strip()):
            raise _error(f"{donde}: lleva comando o mensaje, uno de los dos")
        if d.agente and not d.mensaje.strip():
            raise _error(f"{donde}.agente: va con mensaje (lo que se le encarga)")
        if d.efimero and (d.agente or not d.mensaje.strip()):
            raise _error(f"{donde}.efimero: es de los que abren un hilo nuevo (con mensaje y sin agente)")
        if "\n" in d.comando:
            raise _error(f"{donde}.comando: va en una línea")
    return d


def leer(tabla: object) -> tuple[Disparador, ...]:
    """Los `[disparadores]` de la configuración, en el orden del archivo. Dos con la misma tecla son un error."""
    if not isinstance(tabla, dict):
        raise _error(f"disparadores: se esperaba una tabla, llegó {tabla!r}")
    salida = tuple(uno(nombre, cuerpo) for nombre, cuerpo in tabla.items())
    teclas: dict[str, str] = {}
    for d in salida:
        if d.tecla and d.activo:
            if d.tecla in teclas:
                raise _error(f"disparadores.{d.nombre}.tecla: «{d.tecla}» ya es la de disparadores.{teclas[d.tecla]}")
            teclas[d.tecla] = d.nombre
    return salida


def de_hoy(d: Disparador) -> str:
    """El que reemplaza a un `[disparadores.x]`, en TOML para copiar: uno de periodicos.toml, o un `[atajos.<tecla>]` de la
    configuración. Leído de vuelta, da lo mismo. Es lo que sugiere `telar doctor`."""
    from dataclasses import replace

    from telar import periodicos
    from telar.config import _valor_toml, clave_toml

    if d.tipo != "tecla":
        return "\n".join(periodicos.tabla(replace(d.proceso(), disparador=False)))
    return "\n".join([f"[atajos.{clave_toml(d.tecla)}]", *(f"{k} = {_valor_toml(v)}" for k, v in d.atajo().items())])
