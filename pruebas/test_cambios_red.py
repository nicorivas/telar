"""Los cambios numerados entre máquinas (telar.reparto, el nodo) y hacia la página (`GET /cambios`, `/eventos`): con un bus
de mentira que entrega a todos los nodos conectados lo que se publica, y los pedidos de uno a otro."""

from __future__ import annotations

import asyncio
import contextlib
import io
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba

from telar import bus as mod_bus
from telar import cambios
from telar import config as mod_config
from telar.ordenes import cambio as orden
from telar.ordenes import nodo as mod_nodo


class Bus:
    """El doble del bus: `publish` le llega a cada nodo conectado (también al que publicó, como en NATS), y `pedir` corre el
    verbo del nodo de la otra máquina y vuelve por donde vuelve uno de verdad (telar.bus.empacar)."""

    def __init__(self):
        self.nodos, self.publicados, self.pedidos = {}, [], []

    async def publish(self, tema, datos, headers=None):
        self.publicados.append((tema, json.loads(datos)))
        if tema.startswith("cambio."):
            for n in list(self.nodos.values()):
                await n._cambio(SimpleNamespace(subject=tema, data=datos))

    def pedir(self, config, a_maquina, verbo, datos, *, espera=30, escribe=None):
        from urllib.parse import quote

        self.pedidos.append((a_maquina, verbo, datos))
        n = self.nodos.get(a_maquina)
        if n is None:
            return {"ok": False, "error": f"{a_maquina} no contesta"}
        salida = []

        async def responder(crudo):
            salida.append(crudo)

        m = SimpleNamespace(data=json.dumps(datos).encode(), headers={mod_bus.QUIEN: quote(cambios.quien())}, respond=responder)
        asyncio.run(getattr(n, f"_{verbo}")(m))
        return mod_bus._con_lo_escrito(config, a_maquina, mod_bus.desempacar(salida[0]), escribe)


class ConDosMaquinas(Prueba):
    def setUp(self):
        super().setUp()
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.raiz, self.bus = Path(t.name), Bus()
        p = mock.patch.object(mod_bus, "pedir", self.bus.pedir)
        p.start()
        self.addCleanup(p.stop)
        self.faro, self.puerto = self.nodo("faro"), self.nodo("puerto")

    def nodo(self, maquina: str):
        """Un nodo recién arrancado, como después de reiniciarlo: con su carpeta de antes, sin nada en memoria."""
        config = mod_config.Config(estado=self.raiz / maquina)
        n = mod_nodo.Nodo.__new__(mod_nodo.Nodo)
        n.config, n.yo, n.persona, n.ctx = config, maquina, "ana", SimpleNamespace(config=config)
        n.anotado, n.disparados = [], []
        n.anotar, n.cambio_de = n.anotado.append, lambda coleccion, lista: n.disparados.append(coleccion)
        self.bus.nodos[maquina] = n
        return n

    def correr(self, *pasos):
        """Los pasos, y lo que quede pidiéndose."""
        async def todo():
            for paso in pasos:
                await paso() if asyncio.iscoroutinefunction(paso) else paso()
            for _ in range(100):
                colas = [t for n in self.bus.nodos.values() for t in n._reparto().pidiendo.values()]
                if not colas:
                    return
                await asyncio.gather(*colas)

        with mock.patch.object(mod_bus, "persona", return_value="ana"):
            asyncio.run(todo())

    def reparte(self, n):
        async def paso():
            await n._reparto().repartir(self.bus)
        return paso

    def foto(self, de, a):
        """Lo que dice la foto del espejo de `de` al llegar a `a`."""
        async def paso():
            from telar import espejo

            tel = SimpleNamespace(hilos=[], sesion="s")
            f = espejo.foto(tel, maquina=de.yo, numeros=cambios.numeros(de.config, propios=True))
            limpia = espejo.validar(json.loads(json.dumps(f)), de.yo)
            await a._reparto().de_la_foto(de.yo, limpia.get("cambios"))
        return paso

    def anota(self, n, *direcciones, coleccion="tareas"):
        return lambda: [cambios.anotar(n.config, coleccion, d, "crear") for d in direcciones]

    def copia(self, n, de, coleccion="tareas"):
        return [(c["n"], c["direccion"]) for c in cambios.ultimos(n.config, coleccion, de.yo)]


class ElNumeroViaja(ConDosMaquinas):
    def test_lo_que_se_escribe_en_una_llega_a_la_otra_con_su_numero(self):
        self.correr(self.reparte(self.faro), self.anota(self.faro, "tarea:T1", "tarea:T2"), self.reparte(self.faro))
        self.assertEqual(self.copia(self.puerto, self.faro), [(1, "tarea:T1"), (2, "tarea:T2")])
        self.assertEqual(cambios.ultimo(self.puerto.config, "tareas", "faro"), cambios.ultimo(self.faro.config, "tareas"))
        # el aviso le vuelve también a quien lo dio: no se hace una copia de lo suyo
        self.assertEqual(set(cambios.numeros(self.faro.config)), {"tareas"})
        tema, m = self.bus.publicados[0]
        self.assertEqual((tema, m["de"], m["hasta"], [c["n"] for c in m["cambios"]]), ("cambio.ana.tareas", "faro", 2, [1, 2]))
        # sin nada nuevo no se avisa
        self.correr(self.reparte(self.faro))
        self.assertEqual(len(self.bus.publicados), 1)

    def test_lo_de_los_hilos_no_viaja(self):
        self.correr(self.reparte(self.faro), self.anota(self.faro, "hilo:Faro", coleccion="hilos"), self.reparte(self.faro))
        self.assertEqual(self.bus.publicados, [])
        self.assertEqual(self.faro.disparados, ["hilos"], "un periódico de aquí sí lo ve")

    def test_un_aviso_perdido_se_pide_al_llegar_el_siguiente(self):
        self.correr(self.reparte(self.faro), self.anota(self.faro, "tarea:T1"), self.reparte(self.faro))
        del self.bus.nodos["puerto"]  # apagada
        self.correr(self.anota(self.faro, "tarea:T2"), self.reparte(self.faro))
        self.bus.nodos["puerto"] = self.puerto
        self.correr(self.anota(self.faro, "tarea:T3"), self.reparte(self.faro))
        self.assertEqual([n for n, _ in self.copia(self.puerto, self.faro)], [1, 2, 3])
        self.assertEqual([(a, v, d["desde"]) for a, v, d in self.bus.pedidos], [("faro", "cambios", 1)])

    def test_un_aviso_perdido_se_pide_aunque_no_venga_otro_por_la_foto(self):
        self.correr(self.reparte(self.faro), self.anota(self.faro, "tarea:T1"), self.reparte(self.faro))
        del self.bus.nodos["puerto"]
        self.correr(self.anota(self.faro, "tarea:T2"), self.reparte(self.faro))
        self.bus.nodos["puerto"] = self.puerto
        self.correr(self.foto(self.faro, self.puerto))
        self.assertEqual([n for n, _ in self.copia(self.puerto, self.faro)], [1, 2])
        self.assertEqual(self.puerto.disparados, ["tareas", "tareas"])
        self.correr(self.foto(self.faro, self.puerto))
        self.assertEqual(len(self.bus.pedidos), 1, "al día, no se pide de nuevo")

    def test_cada_cambio_dispara_una_vez_en_cada_maquina(self):
        self.correr(self.reparte(self.faro), self.reparte(self.puerto), self.anota(self.faro, "tarea:T1"),
                    self.reparte(self.faro), self.reparte(self.puerto))
        self.assertEqual((self.faro.disparados, self.puerto.disparados), (["tareas"], ["tareas"]))

    def test_si_la_otra_no_contesta_queda_para_despues(self):
        self.correr(self.reparte(self.faro), self.anota(self.faro, "tarea:T1", "tarea:T2"), self.reparte(self.faro))
        m = cambios.mensaje(self.faro.config, "faro", "tareas", 0)
        del self.bus.nodos["faro"]
        m["cambios"], m["hasta"] = [{"n": 9, "direccion": "tarea:T9"}], 9
        self.correr(lambda: None, self._llega(m))
        self.assertEqual([n for n, _ in self.copia(self.puerto, self.faro)], [1, 2])

    def _llega(self, m):
        async def paso():
            await self.puerto._cambio(SimpleNamespace(subject="cambio.ana.tareas", data=json.dumps(m).encode()))
        return paso

    def test_un_aviso_que_no_se_entiende_no_tumba_el_nodo(self):
        async def basura():
            for datos in (b"", b"no es json", b"[]", b'{"de": "../x", "serie": "a"}', b'{"de": "faro", "serie": "../../x"}'):
                await self.puerto._cambio(SimpleNamespace(subject="cambio.ana.tareas", data=datos))
        self.correr(basura)
        self.assertEqual(cambios.numeros(self.puerto.config).get("tareas@faro"), None)


class AlReiniciar(ConDosMaquinas):
    def test_un_nodo_que_reinicia_sigue_su_cuenta(self):
        self.correr(self.reparte(self.faro), self.anota(self.faro, "tarea:T1"), self.reparte(self.faro))
        antes = cambios.ultimo(self.faro.config, "tareas")
        del self.bus.nodos["faro"]
        self.anota(self.faro, "tarea:T2")()  # con el nodo apagado, las órdenes igual numeran
        otra_vez = self.nodo("faro")
        self.correr(self.reparte(otra_vez), self.foto(otra_vez, self.puerto))
        ahora = cambios.ultimo(otra_vez.config, "tareas")
        self.assertEqual((ahora.n, ahora.serie), (2, antes.serie))
        self.assertEqual([n for n, _ in self.copia(self.puerto, otra_vez)], [1, 2])
        self.assertEqual(otra_vez.disparados, [], "lo de antes de arrancar no dispara nada")

    def test_un_nodo_que_perdio_su_carpeta_empieza_de_nuevo_y_la_copia_tambien(self):
        self.correr(self.reparte(self.faro), self.anota(self.faro, *[f"tarea:T{i}" for i in range(5)]), self.reparte(self.faro))
        vieja = cambios.ultimo(self.puerto.config, "tareas", "faro")
        shutil.rmtree(self.raiz / "faro" / "cambios")
        otra_vez = self.nodo("faro")
        self.correr(self.reparte(otra_vez), self.anota(otra_vez, "tarea:T9"), self.reparte(otra_vez))
        self.assertEqual(self.copia(self.puerto, otra_vez), [(1, "tarea:T9")])
        # una página que traía el 5 de antes tiene que pedirlo todo, una vez
        r = cambios.desde(self.puerto.config, "tareas", vieja.n, serie=vieja.serie, maquina="faro")
        self.assertTrue(r.todo)
        r = cambios.desde(self.puerto.config, "tareas", r.hasta, serie=r.serie, maquina="faro")
        self.assertEqual((r.todo, r.cambios), (False, []))


class UnPedido(ConDosMaquinas):
    """Lo que se le pide hacer a otra máquina vuelve con lo que esa numeró al hacerlo."""

    def test_la_respuesta_trae_los_numeros_y_dice_quien(self):
        def hacer(_pedido):
            cambios.anotar(self.puerto.config, "tareas", "tarea:T1", "completar")
            return {"ok": True}

        async def _tarea(m):
            await self.puerto._responder(m, hacer)

        self.puerto._tarea = _tarea
        with cambios.como("hilo:Molino"):
            r = mod_bus.pedir(self.faro.config, "puerto", "tarea", {})
        self.assertEqual(r, {"ok": True}, "los números no se le muestran a quien pidió")
        c = cambios.ultimos(self.faro.config, "tareas", "puerto")
        self.assertEqual([(x["n"], x["direccion"], x["quien"]) for x in c], [(1, "tarea:T1", "hilo:Molino")])

    def test_una_que_no_numera_todavia_se_numera_aqui_si_se_sabe_que_escribe(self):
        async def _tarea(m):
            await m.respond(mod_bus.empacar({"ok": True}, 1 << 20))

        self.puerto._tarea = _tarea
        mod_bus.pedir(self.faro.config, "puerto", "tarea", {}, escribe=("tareas", "tarea:T1"))
        self.assertEqual(str(cambios.ultimo(self.faro.config, "tareas", "puerto")), f"1:{cambios.SIN_NUMERO}")

    def test_un_pedido_que_no_escribio_nada_no_toca_la_copia(self):
        async def _tarea(m):
            await self.puerto._responder(m, lambda _: {"ok": True})

        self.puerto._tarea = _tarea
        mod_bus.pedir(self.faro.config, "puerto", "tarea", {}, escribe=("tareas", "tarea:T1"))
        self.assertEqual(cambios.numeros(self.faro.config), {})


class LaOrden(Prueba):
    """`telar cambio`: para lo que escribe un programa de afuera."""

    def setUp(self):
        super().setUp()
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.config = mod_config.Config(estado=Path(t.name))

    def correr(self, *argv):
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(salida):
            codigo = orden.main(list(argv), SimpleNamespace(config=self.config))
        return codigo, salida.getvalue().strip()

    def test_numera_con_direcciones_o_sin_ellas(self):
        self.assertEqual(self.correr("tareas"), (0, "aviso: cambiaron las tareas (tareas:1)"))
        self.assertEqual(self.correr("tareas", "tarea:T84", "tarea:T90", "--que", "hecha")[0], 0)
        c = cambios.desde(self.config, "tareas", 0).cambios
        self.assertEqual([(x["n"], x["direccion"], x["que"]) for x in c],
                         [(1, "", ""), (2, "tarea:T84", "hecha"), (3, "tarea:T90", "hecha")])

    def test_visto_dice_cuando_de_aqui_o_de_otra(self):
        self.assertEqual(self.correr("tareas", "--visto"), (0, ""))
        cambios.recibir(self.config, "puerto", "tareas", "abc", [{"n": 1, "cuando": "2026-01-02T03:04:05-03:00"}])
        self.assertEqual(self.correr("tareas", "--visto"), (0, "2026-01-02T03:04:05-03:00"))

    def test_lo_que_no_es_un_tema_o_una_direccion(self):
        self.assertNotEqual(self.correr("../x")[0], 0)
        self.assertNotEqual(self.correr("tareas", "T84 con espacios")[0], 0)
        self.assertEqual(cambios.numeros(self.config), {})

    def test_con_bus_lo_avisa_con_su_numero(self):
        with mock.patch.object(mod_bus, "hay_bus", return_value=True), mock.patch.object(mod_bus, "maquina", return_value="faro"), \
                mock.patch.object(mod_bus, "anunciar", return_value={"ok": True}) as anunciar:
            self.correr("tareas", "tarea:T84")
        (_, tema, m), _ = anunciar.call_args
        self.assertEqual((tema, m["de"], m["hasta"], [c["direccion"] for c in m["cambios"]]), ("tareas", "faro", 1, ["tarea:T84"]))


if __name__ == "__main__":
    unittest.main()
