"""Los cambios entre máquinas, del lado del nodo: avisa lo que se numeró aquí y guarda lo que numeraron las otras.

Escribir solo agrega una línea a `<estado>/cambios/` (telar.cambios); quien escribe no sabe de redes. El nodo mira esos
números cada `CADA` segundos y publica lo nuevo en `cambio.<persona>.<colección>`:

    {"de": "puerto", "serie": "9f2c41ab", "hasta": 812, "cambios": [{"n": 812, "direccion": "tarea:T84", …}]}

Lo que llega de otra va a su copia (`tareas@puerto`), con el número de origen. El bus no guarda estos avisos: una máquina
que estaba apagada, o sin red, se los pierde. Por eso **la foto del espejo lleva los números** de cada máquina
(`cambios`): sale cada 30 s y el bus sí guarda la última. Si dice más de lo que tiene la copia, se le pide al origen lo que
falta (el pedido `cambios`); si ya no lo tiene, la copia empieza de nuevo en lo último, y quien la lea sabe que tiene que
releer todo. Así ningún aviso perdido se queda sin ver.

De cada cambio nuevo, de aquí o de otra, salen los periódicos que lo esperan (telar.al_cambiar). Y de uno de otra en
documentos que esta máquina trae sola, traer ese repositorio sin esperar la vuelta (telar.repos_al_dia, `al_aviso`).

Un cambio de otra no siempre llega por aquí: lo que esa máquina numera al atender un pedido vuelve en la respuesta, y lo
guarda quien pidió (telar.bus, `_con_lo_escrito`), que puede ser la página o una orden suelta que ya terminó. Cuando después
llega el aviso, no trae nada nuevo. Por eso lo de traer se decide mirando las copias mismas (`mirar_copias`), cada `CADA`
segundos: da igual por dónde entró el cambio y qué programa lo guardó, y de cada uno se avisa una vez (`vistas`).
"""

from __future__ import annotations

import asyncio
import json

from telar import bus as mod_bus
from telar import cambios, repos_al_dia

__all__ = ["Reparto", "CADA", "ESPERA"]

#: cada cuánto se miran los números de aquí y los de las copias, en segundos: abrir un archivo por colección
CADA = 0.5
#: lo que se espera a la otra máquina cuando se le pide lo que falta
ESPERA = 10


class Reparto:
    """`nodo`: de él se usan su configuración, su nombre (`yo`), `anotar`, y `cambio_de(colección, cambios)`, que corre los
    periódicos que los esperan. `nc` es la conexión por donde se avisa."""

    def __init__(self, nodo):
        self.nodo = nodo
        #: hasta dónde se avisó de cada colección; None antes de la primera mirada (lo de antes lo dice la foto)
        self.avisado: dict[str, cambios.Marca] | None = None
        #: lo que se le está pidiendo a otra máquina: (máquina, colección) → la tarea
        self.pidiendo: dict[tuple[str, str], asyncio.Task] = {}
        #: hasta dónde se miró cada copia (`tareas@puerto`) para traer al aviso. Lo de antes de arrancar no es un aviso: lo
        #: trae la primera vuelta de `[al_dia] cada`
        self.vistas: dict[str, cambios.Marca] = {k: m for k, m in cambios.numeros(self.config).items() if "@" in k}

    @property
    def config(self):
        return self.nodo.config

    # ── lo de aquí ──

    async def girar(self, nc) -> None:
        fallas = mod_bus.Avisador(self.nodo.anotar, prefijo="avisar lo que cambió")
        de_copias = mod_bus.Avisador(self.nodo.anotar, prefijo="mirar lo que cambió en las otras máquinas")
        while True:
            try:
                await self.repartir(nc)
            except Exception as e:  # noqa: BLE001 - lo que no salió sale en la próxima
                fallas.anotar(e)
            try:
                await self.mirar_copias()
            except Exception as e:  # noqa: BLE001 - se miran de nuevo en la próxima
                de_copias.anotar(e)
            await asyncio.sleep(CADA)

    async def repartir(self, nc) -> None:
        """Publica lo que se numeró aquí desde la última vez. Lo que no se pudo publicar queda para la próxima."""
        hay = await asyncio.to_thread(cambios.numeros, self.config, propios=True)
        if self.avisado is None:
            self.avisado = hay
            return
        for coleccion, marca in hay.items():
            antes = self.avisado.get(coleccion, cambios.Marca())
            if marca == antes:
                continue
            desde = antes.n if antes.serie == marca.serie else 0
            nuevos = await asyncio.to_thread(self._nuevos, coleccion, desde)
            if coleccion not in cambios.LOCALES:
                m = await asyncio.to_thread(cambios.mensaje, self.config, self.nodo.yo, coleccion, desde)
                if m is None:
                    continue
                await nc.publish(mod_bus.tema_cambio(self.config, coleccion), json.dumps(m, ensure_ascii=False).encode())
                marca = cambios.Marca(m["hasta"], m["serie"])
            self.avisado[coleccion] = marca
            self.nodo.cambio_de(coleccion, [c for c in nuevos if c["n"] <= marca.n])

    def _nuevos(self, coleccion: str, desde: int, maquina: str = "") -> list[dict]:
        """Lo que se numeró aquí (o en `maquina`, según su copia) después de `desde`; si es demasiado para entregarlo, lo
        último."""
        r = cambios.desde(self.config, coleccion, desde, maquina=maquina)
        return cambios.ultimos(self.config, coleccion, maquina) if r.todo else r.cambios

    # ── lo de las otras ──

    async def llego(self, coleccion: str, datos: bytes | None) -> None:
        """Un aviso de otra máquina. El de esta vuelve también (el bus lo entrega a todas): no dice nada nuevo."""
        try:
            m = json.loads(datos or b"{}")
        except ValueError:
            m = None
        if not isinstance(m, dict) or m.get("de") == self.nodo.yo:
            return
        r = await asyncio.to_thread(cambios.recibir_mensaje, self.config, coleccion, m)
        if r.falta_desde is not None:
            self.pedir_lo_que_falta(str(m["de"]), coleccion)
        if r.nuevos:
            await self.de_otra(str(m.get("de") or "") or "otra", coleccion, r.cambios)

    async def de_otra(self, maquina: str, coleccion: str, lista) -> None:
        """Cambios nuevos que numeró otra máquina y llegaron por aquí: los periódicos que los esperan, y traerlos."""
        self.nodo.cambio_de(coleccion, lista)
        await self._traer(coleccion, maquina, await asyncio.to_thread(cambios.ultimo, self.config, coleccion, maquina))

    async def mirar_copias(self) -> None:
        """Trae por lo que se guardó de otra máquina sin pasar por aquí: lo que vino en la respuesta de un pedido."""
        for clave, marca in (await asyncio.to_thread(cambios.numeros, self.config)).items():
            coleccion, arroba, maquina = clave.partition("@")
            if arroba:
                await self._traer(coleccion, maquina, marca)

    async def _traer(self, coleccion: str, maquina: str, marca: cambios.Marca) -> None:
        """La copia de `coleccion` de `maquina` va en `marca`. Si se había mirado hasta antes y lo nuevo es de documentos que
        esta máquina trae sola, traerlos pronto (telar.repos_al_dia, `al_aviso`): lo que se escribió allá se ve aquí en
        segundos."""
        clave = f"{coleccion}@{maquina}"
        antes = self.vistas.get(clave, cambios.Marca())
        if marca == antes or (marca.serie == antes.serie and marca.n < antes.n):
            return
        self.vistas[clave] = marca  # antes de soltar el bucle: el aviso y la mirada de cada tanto no traen por lo mismo
        try:
            lista = await asyncio.to_thread(self._nuevos, coleccion, antes.n if antes.serie == marca.serie else 0, maquina)
            await asyncio.to_thread(repos_al_dia.al_aviso, self.config, coleccion, lista)
        except Exception as e:  # noqa: BLE001 - lo trae la vuelta de siempre
            self.nodo.anotar(f"traer al aviso de {coleccion}: {type(e).__name__}: {e}")

    async def de_la_foto(self, maquina: str, dicho) -> None:
        """Los números que trae la foto de otra máquina: de la colección que va más adelante que la copia de aquí, se pide
        lo que falta."""
        for coleccion, par in (dicho.items() if isinstance(dicho, dict) else ()):
            marca = cambios.Marca(int(par[0]), str(par[1]))
            tengo = await asyncio.to_thread(cambios.ultimo, self.config, coleccion, maquina)
            if tengo.serie != marca.serie or tengo.n < marca.n:
                self.pedir_lo_que_falta(maquina, coleccion)

    def pedir_lo_que_falta(self, maquina: str, coleccion: str) -> None:
        """En su tarea, una a la vez por máquina y colección: no frena los avisos que siguen llegando."""
        clave = (maquina, coleccion)
        if clave not in self.pidiendo:
            t = self.pidiendo[clave] = asyncio.create_task(self._pedir(maquina, coleccion))
            t.add_done_callback(lambda _: self.pidiendo.pop(clave, None))

    async def _pedir(self, maquina: str, coleccion: str) -> None:
        try:
            for _ in range(3):  # mientras se pide puede llegar más
                tengo = await asyncio.to_thread(cambios.ultimo, self.config, coleccion, maquina)
                r = await asyncio.to_thread(mod_bus.pedir, self.config, maquina, "cambios",
                                            {"coleccion": coleccion, "desde": tengo.n, "serie": tengo.serie}, espera=ESPERA)
                if not r.get("ok") or not r.get("serie"):
                    return  # no está, o no numera: la próxima foto lo dice de nuevo
                quedo = await asyncio.to_thread(
                    cambios.recibir, self.config, maquina, coleccion, str(r["serie"]), r.get("cambios"),
                    hasta=int(r.get("hasta") or 0), completa=bool(r.get("completa")))
                # una copia que recién nace no es un cambio: es ponerse al día con lo de antes
                if quedo.nuevos and tengo.n:
                    await self.de_otra(maquina, coleccion, quedo.cambios)
                elif quedo.nuevos:
                    self.vistas[f"{coleccion}@{maquina}"] = cambios.Marca(quedo.cambios[-1]["n"], quedo.serie)
                if quedo.falta_desde is None:
                    return
        except Exception as e:  # noqa: BLE001 - una máquina que contesta raro no tumba el nodo
            self.nodo.anotar(f"lo que cambió en {maquina} ({coleccion}): {type(e).__name__}: {e}")
