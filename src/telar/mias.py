"""Qué tareas son de la persona de la instalación: lo que la página llama «mías».

    from telar import mias
    m = mias.Mias(ctx.config)      # o servicios.tipos.mias_de(ctx), que sabe además de su trabajo propio
    m.tarea(t)                     # una tarea del tipo (telar.servicios.tipos.TareaConVersion)
    m.item(datos, repo="obras")    # lo mismo, de lo que da su proveedor (telar.proveedores.tareas.Tarea.item)

Son suyas, y ninguna más:

- la **activa con un impedimento que le toca**: algo que un agente no puede hacer por ella (`impedimento`), y el `dueno` es
  ella. En la carpeta única, sin dueño también: ahí `pasar` no lo escribe, porque es de una sola persona. En un repositorio
  no: lo leen varias, y «una persona» sin nombre no dice cuál;
- la que **espera una decisión suya abierta** (`espera: pregunta:<id>`): sin contestar, sin vencer, y que contesta ella
  (`responde`, telar.decisiones). Una que no se encuentra aquí cuenta: mejor una de más que una decisión que nadie ve;
- su **trabajo propio**: la activa a su nombre, sin impedimento, en un repositorio que dice a quiénes no les vale
  (`solo_con_impedimento`, telar.tareas_de_carpeta), si ella no está entre esas. Para la que está, o si no lo dice, no hay.

Y ninguna antes de su `desde`: hasta ese día no pide atención (telar.tipos.tarea.Tarea.por_aparecer), ni la que tiene un
impedimento ni la que espera su decisión, que se ve igual entre las decisiones.

No lo es, entonces, la que no dice de quién es, la de un agente, la de otra persona del equipo ni la que espera a un tercero
o a otra tarea, aunque lleve su nombre: hoy no la mueve ella. Tampoco una **casilla** de un documento: no guarda qué se lo
impide a un agente, y su responsable suele venir heredado del documento. Las de **otra fuente** (un proveedor que no es del
tipo `tarea`) siguen con la regla de siempre, sin dueño o a su nombre (`de_otra_fuente`): es su lista en otro programa, no una
que escriban los agentes, y casi ninguna sabe decir un impedimento.

`quien_la_tiene`, si la tarea lo trae, tiene que calzar; las de antes no lo traen, y por eso la regla no depende de él.
"""

from __future__ import annotations

import functools
import subprocess
import time
from datetime import date
from typing import Callable

from telar.tipos.tarea import es_despues

__all__ = ["Mias", "nombres", "su_nombre"]

#: cada cuánto se vuelve a preguntar a git cómo se llama la persona, en segundos
NOMBRE_VIGENCIA = 600


@functools.lru_cache(maxsize=16)
def _de_git(raiz: str, _rato: int) -> str:
    try:
        return subprocess.run(["git", "config", "--get", "user.name"], capture_output=True, text=True, timeout=5,
                              cwd=raiz or None).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def nombres(config) -> list[str]:
    """Cómo se nombra a la persona de la instalación en una tarea: el suyo de telar (telar.modulos.persona) y el de git
    («Ana Pérez»)."""
    from telar import modulos

    salida = [modulos.persona(config), _de_git(str(getattr(config, "raiz", "") or ""), int(time.monotonic() // NOMBRE_VIGENCIA))]
    return list(dict.fromkeys(n for n in salida if n))


def _primera(nombre: str) -> str:
    from telar.decisiones.archivo import normal

    return (normal(nombre).split() or [""])[0]


def su_nombre(config, nombre: str) -> bool:
    """Si ese nombre es el de la persona: la primera palabra basta, entera («Ana Pérez» y «ana»; no «Anastasia»). Es lo mismo
    que mira la página (dia.ts, `esMiNombre`)."""
    primera = _primera(nombre)
    return bool(primera) and primera in {_primera(n) for n in nombres(config)}


class Mias:
    """Mira muchas tareas leyendo las decisiones a lo más una vez, y solo si alguna espera una."""

    def __init__(self, config, hoy: date | None = None, *, propio: Callable[[str, str], bool] | None = None) -> None:
        """`propio`: de un repositorio y un dueño, si es la persona y ahí tiene trabajo propio (servicios.tipos.tiene_trabajo_propio)."""
        self.config = config
        self.hoy = hoy
        self._propio = functools.lru_cache(maxsize=None)(propio) if propio else lambda repo, dueno: False
        self._nombres: dict[str, bool] = {}

    @property
    def dia(self) -> date:
        return self.hoy or date.today()

    def _aparecio(self, datos: dict) -> bool:
        return not es_despues(str(datos.get("aparece") or ""), self.dia)

    def de_ella(self, nombre: str) -> bool:
        if nombre not in self._nombres:
            self._nombres[nombre] = su_nombre(self.config, nombre)
        return self._nombres[nombre]

    @functools.cached_property
    def _decisiones(self) -> list:
        from telar.decisiones import vista

        return vista.todas(self.config)

    def decision(self, direccion: str) -> bool:
        """Si esa decisión (`pregunta:<id>`) está abierta y la contesta ella."""
        from telar.decisiones import repos, vista
        from telar.servicios import ErrorDeServicio

        try:
            x = vista.buscar(self._decisiones, direccion)
        except ErrorDeServicio:
            return True  # no está en la copia de aquí, o no se sabe cuál es: no se esconde
        return vista.se_contesta(x, self.dia) and vista.la_contesta(x, repos.yo(self.config))

    def _es(self, *, activa: bool, impedimento: str, dueno: str, quien: str, decision: str, repo: str) -> bool:
        if decision:
            return self.decision(decision)
        if not activa or quien not in ("", "persona"):
            return False
        if impedimento.strip():
            return self.de_ella(dueno) if dueno.strip() else not repo
        return bool(repo and dueno.strip()) and self._propio(repo, dueno)

    def tarea(self, t) -> bool:
        return not t.cerrada_ya and not t.por_aparecer(self.dia) and self._es(
            activa=t.estado == "activa", impedimento=t.impedimento, dueno=t.dueno, quien=t.quien_la_tiene,
            decision=t.decision_que_espera, repo=t.repo)

    def item(self, datos: dict, *, repo: str) -> bool:
        d = {k: str(datos.get(k) or "") for k in ("espera", "impedimento", "dueno", "quien_la_tiene", "decision")}
        return not datos.get("hecha") and self._aparecio(datos) and self._es(
            activa=not d["espera"], impedimento=d["impedimento"], dueno=d["dueno"], quien=d["quien_la_tiene"], decision=d["decision"],
            repo=repo)

    def de_otra_fuente(self, datos: dict) -> bool:
        dueno = str(datos.get("dueno") or "")
        return self._aparecio(datos) and (not dueno.strip() or self.de_ella(dueno))
