"""Lo que la pestaña «decisiones» muestra además de las que esperan (telar.servicios.esperas): las que se cerraron hace
poco, con cómo, y las líneas de los módulos (`aparece = "decisiones"`).

    from telar.servicios import decisiones
    decisiones.cerradas(ctx, dias=7)     # Cerradas(cerradas=[Cerrada(como="anotada", …)], dias=7)
    decisiones.material(ctx, "pregunta:casa/x", "archivo:carta.md")   # lo que se ve y se corrige de su material
    decisiones.franjas(ctx)              # Franjas(franjas=[UnaFranja(cuantas=3, texto="hipótesis vencidas", …)])

Una decisión contestada, retirada o vencida deja de esperar, y en la bandeja ya no se ve. Aquí se ve cómo terminó: si la
contestó la persona, si un agente anotó lo que ella le dijo, quién la retiró o si venció sin elegir nada
(telar.decisiones.vista.cierre). Lo usan `telar decisiones cerradas` y `GET /decisiones/cerradas`.

Una **franja** es lo que un módulo tiene para que la persona mire y no es una decisión que detenga un trabajo: una línea,
«N por mirar», con un enlace a la pestaña del módulo. telar no sabe qué cuenta. Lo usa `GET /decisiones/franjas`.
"""

from __future__ import annotations

import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import date

from pydantic import BaseModel, Field

__all__ = ["Cerrada", "Cerradas", "UnaFranja", "Franjas", "cerradas", "franja", "franjas", "material"]

#: cuánto se espera al comando de una franja: es un número, no una página
ESPERA = 20


def material(ctx, decision: str, direccion: str):
    """El entregable de un material de una decisión (telar.decisiones.entregable.Entregable), para su ventana: solo de lo que
    es suyo (404). Lo que solo se abre viene sin `campos`; un tipo que aquí no hay, también, y dice por qué."""
    from telar import objetos
    from telar.decisiones import vista
    from telar.decisiones.entregable import Entregable
    from telar.servicios import ErrorDeServicio

    d = objetos.leer(decision)
    if d.tipo != vista.TIPO:
        raise ErrorDeServicio(f"«{decision}» no es una decisión (pregunta:…)", 422)
    x = vista.buscar(vista.todas(ctx.config), d.id)
    if not any(m["direccion"] == direccion for m in x.p.material):
        raise ErrorDeServicio(f"{direccion} no es material de {x.direccion}", 404)
    if direccion.startswith(("http://", "https://")):
        return Entregable(direccion=direccion)
    m = objetos.leer(direccion)
    if m.tipo not in objetos.tipos(ctx):
        return Entregable(direccion=direccion, nota=f"en esta máquina no hay un módulo que muestre «{m.tipo}:»")
    return objetos.entregable(ctx, direccion) or Entregable(direccion=direccion)


class Cerrada(BaseModel):
    direccion: str
    titulo: str
    #: la tarea de la que colgaba (`tarea:T84`); "" si es de las de antes
    tarea: str = ""
    #: quién la planteó (`hilo:…`, `agente:…`)
    de: str = ""
    #: `contestada`, `anotada` (ella lo dijo en la conversación y un agente lo anotó), `retirada` o `vencida`
    como: str
    #: quién la cerró; "" si venció
    por: str = ""
    #: si `por` es la persona
    de_ella: bool = False
    cuando: str
    #: la opción que se eligió, o por qué se retiró
    dicho: str = ""


class Cerradas(BaseModel):
    cerradas: list[Cerrada] = Field(default_factory=list)
    dias: int = 7
    #: las que no se pudieron leer, y por qué
    fallas: list[str] = Field(default_factory=list)


class UnaFranja(BaseModel):
    clave: str
    nombre: str
    modulo: str = ""
    cuantas: int = 0
    #: qué son, en pocas palabras («hipótesis vencidas»)
    texto: str = ""
    #: la pestaña que abre, con la clave con que la página la nombra (`bloque:<clave>`); "" si no hay ninguna
    pestana: str = ""


class Franjas(BaseModel):
    #: solo las que tienen algo
    franjas: list[UnaFranja] = Field(default_factory=list)
    #: las que no se pudieron leer: su clave → por qué
    fallas: dict[str, str] = Field(default_factory=dict)


def cerradas(ctx, dias: int | None = None, *, hoy=None) -> Cerradas:
    """Las de la persona que se cerraron en los últimos `dias` (7), la más reciente primero."""
    from telar.decisiones import repos, vista

    dias = vista.DIAS_CERRADAS if dias is None else max(0, min(int(dias), 90))
    fallas: list = []
    lista = vista.cerradas(vista.todas(ctx.config, fallas), hoy or date.today(), repos.yo(ctx.config), dias)
    return Cerradas(cerradas=[Cerrada(**d) for d in lista], dias=dias, fallas=fallas)


def _pestana(config, f, modulo: str) -> str:
    """La pestaña que abre una franja: la que dice (la clave de una vista, la del módulo sin su prefijo, o una de
    fábrica) o, si no dice, la del módulo."""
    from telar.modos import PESTANAS_FIJAS

    hay = {b.clave for b in config.bloques}
    if f.pestana in PESTANAS_FIJAS:
        return f.pestana
    clave = next((c for c in (f.pestana, f"{modulo}-{f.pestana}") if c in hay), "") if f.pestana else modulo if modulo in hay else ""
    return f"bloque:{clave}" if clave else ""


def franja(ctx, f) -> UnaFranja:
    """Lo que dice una: corre su comando, que imprime `{"cuantas": 3, "texto": "hipótesis vencidas"}`. ErrorDeServicio
    (502) si no corre o no cumple."""
    from telar import modulos
    from telar.servicios import ErrorDeServicio

    m = modulos.vista_de(ctx.config, f.clave, "decisiones")
    que = f"la franja «{f.clave}»"
    try:
        r = subprocess.run(list(f.comando), capture_output=True, text=True, timeout=ESPERA, stdin=subprocess.DEVNULL,
                           env=modulos.entorno(ctx.config, m) if m is not None else None)
    except (OSError, subprocess.TimeoutExpired) as e:
        raise ErrorDeServicio(f"{que} no corrió: {e}", 502) from e
    if r.returncode != 0:
        raise ErrorDeServicio(f"{que} salió con {r.returncode}: {r.stderr.strip()[-300:]}", 502)
    try:
        d = json.loads(r.stdout)
    except ValueError:
        raise ErrorDeServicio(f"{que} no devolvió JSON", 502) from None
    n, texto = (d.get("cuantas"), d.get("texto", "")) if isinstance(d, dict) else (None, "")
    if type(n) is not int or n < 0 or not isinstance(texto, str):
        raise ErrorDeServicio(f"{que} no cumple el contrato: {{\"cuantas\": un número, \"texto\": un texto}}", 502)
    nombre = m.nombre if m is not None else ""
    return UnaFranja(clave=f.clave, nombre=f.nombre, modulo=nombre, cuantas=n, texto=" ".join(texto.split())[:120],
                     pestana=_pestana(ctx.config, f, nombre))


def franjas(ctx) -> Franjas:
    """Las que tienen algo por mirar, a la vez y en su orden; la que falla no tira las demás."""
    from telar.servicios import ErrorDeServicio

    if not (todas := tuple(ctx.config.franjas)):
        return Franjas()

    def una(f):
        try:
            return franja(ctx, f)
        except ErrorDeServicio as e:
            return str(e)

    with ThreadPoolExecutor(max_workers=min(4, len(todas)), thread_name_prefix="franjas") as hilos:
        leidas = list(zip(todas, hilos.map(una, todas), strict=True))
    return Franjas(franjas=[x for _, x in leidas if isinstance(x, UnaFranja) and x.cuantas],
                   fallas={f.clave: x for f, x in leidas if isinstance(x, str)})
