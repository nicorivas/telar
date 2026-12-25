"""Un proveedor que vive en otra máquina (`en`): se le pide allá, y sus acciones corren allá."""

from __future__ import annotations

from contextlib import redirect_stdout

import json

import io
import os
import tempfile
from contextlib import redirect_stderr, redirect_stdout
from datetime import date, datetime
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import alla, bus as mod_bus, config as mod_config
from telar.modelo import Item


class EnOtraMaquina(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.prov = mod_config.Proveedor(nombre="tareas", opciones={"tipo": "comando", "comando": ["x"], "en": "servidor"})
        self.cfg = mod_config.Config(raiz=Path(self.tmp.name), estado=Path(self.tmp.name) / "e",
                                     bus=mod_config.Bus(url="nats://x:1", maquina="laptop"),
                                     proveedores={"tareas": self.prov})

    def test_donde_vive(self):
        self.assertEqual(alla.donde(self.cfg, self.prov), "servidor")
        aqui = mod_config.Config(raiz=self.cfg.raiz, estado=self.cfg.estado, bus=mod_config.Bus(url="nats://x:1", maquina="servidor"))
        self.assertEqual(alla.donde(aqui, self.prov), "")                       # es esta misma
        self.assertEqual(alla.donde(mod_config.Config(raiz=self.cfg.raiz, estado=self.cfg.estado), self.prov), "")  # sin bus

    def test_un_item_va_y_vuelve(self):
        i = Item(proveedor="tareas", id="T7", titulo="x", cuando=datetime(2026, 10, 9, 0, 0), clase="tarea",
                 datos={"dueno": "Ana", "destacada": True})
        self.assertEqual(alla.item_de_dict(alla.item_a_dict(i)), i)

    def test_se_le_pide_alla_y_si_no_responde_se_lee_aqui_y_se_dice(self):
        respuesta = {"ok": True, "items": [alla.item_a_dict(Item(proveedor="tareas", id="T9", titulo="de allá"))], "fallas": []}
        with mock.patch.object(mod_bus, "pedir", return_value=respuesta) as pedir, \
                mock.patch("telar.proveedores.consultar", return_value=([], [])):
            items, fallas = alla.consultar(self.cfg, [self.prov], date(2026, 10, 9))
        self.assertEqual([i.id for i in items], ["T9"])
        self.assertEqual(pedir.call_args[0][1:3], ("servidor", "proveedor"))
        aqui = [Item(proveedor="tareas", id="T1", titulo="copia")]
        with mock.patch.object(mod_bus, "pedir", return_value={"ok": False, "error": "no respondió"}), \
                mock.patch("telar.proveedores.consultar", side_effect=lambda ps, d: (aqui if ps else [], [])):
            items, fallas = alla.consultar(self.cfg, [self.prov], date(2026, 10, 9))
        self.assertEqual([i.id for i in items], ["T1"])
        self.assertTrue(any("atrasada" in f for f in fallas))

    def test_una_accion_corre_alla_y_si_no_responde_no_se_corre_aqui(self):
        with mock.patch.object(mod_bus, "pedir", return_value={"ok": True, "codigo": 0, "salida": '{"hecho": "✓"}\n', "error_salida": ""}) as pedir, \
                redirect_stdout(io.StringIO()) as salida:
            codigo = alla.tarea_alla(self.cfg, "servidor", ["T7", "--accion", "3", "--json"])
        self.assertEqual((codigo, salida.getvalue()), (0, '{"hecho": "✓"}\n'))
        self.assertEqual(pedir.call_args[0][3], {"argv": ["T7", "--accion", "3", "--json"]})
        with mock.patch.object(mod_bus, "pedir", return_value={"ok": False, "error": "no respondió"}), \
                mock.patch("subprocess.run") as correr, redirect_stderr(io.StringIO()):
            self.assertNotEqual(alla.tarea_alla(self.cfg, "servidor", ["T7", "--accion", "3"]), 0)
        correr.assert_not_called()

    def test_el_codigo_del_error_de_alla_llega_aca(self):
        # la tarea cambió allá: la API de aquí responde 409, como la de allá, y no un 400 cualquiera
        from telar.servicios import ErrorDeServicio
        from telar.servicios import tareas as servicio

        respuesta = {"ok": True, "codigo": 2, "salida": '{"error": "T7 cambió desde que se leyó", "codigo": 409}\n',
                     "error_salida": "telar: T7 cambió desde que se leyó\n"}
        with mock.patch.object(mod_bus, "pedir", return_value=respuesta):
            with self.assertRaises(ErrorDeServicio) as e:
                servicio._pedir_alla(SimpleNamespace(config=self.cfg), "servidor", ["T7"])
        self.assertEqual((e.exception.codigo, str(e.exception)), (409, "T7 cambió desde que se leyó"))
        respuesta = {"ok": True, "codigo": 2, "salida": "", "error_salida": "telar: no se pudo\n"}
        with mock.patch.object(mod_bus, "pedir", return_value=respuesta):
            with self.assertRaises(ErrorDeServicio) as e:
                servicio._pedir_alla(SimpleNamespace(config=self.cfg), "servidor", ["T7"])
        self.assertEqual(e.exception.codigo, 400)

    def test_telar_tarea_se_reenvia_si_el_proveedor_vive_alla(self):
        from telar.ordenes import tarea

        from telar import bus as mod_bus

        respuesta = {"ok": True, "codigo": 0, "salida": '{"tipo": "comando", "hecho": "✓ hecha"}'}
        with mock.patch.object(mod_bus, "pedir", return_value=respuesta) as pedir, redirect_stdout(io.StringIO()) as salida:
            codigo = tarea.main(["T7", "--accion", "1", "--json"], SimpleNamespace(config=self.cfg))
        self.assertEqual(codigo, 0)
        self.assertEqual(pedir.call_args[0][1:3], ("servidor", "tarea"))
        self.assertEqual(pedir.call_args[0][3]["argv"], ["T7", "--proveedor", "tareas", "--accion", "1", "--json"])
        self.assertEqual(json.loads(salida.getvalue())["hecho"], "✓ hecha")


class LoConsultadoPorUnRato(Prueba):
    """`telar serve` guarda lo que dan los proveedores unos segundos (alla.MEMORIA): la página, el teléfono y el refresco
    del servicio piden el día a la vez, y cada consulta eran segundos de red (26-nov-2026). Un cambio por la API lo
    olvida; una consulta con fallas no se guarda; fuera del servicio no se guarda nada."""

    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.prov = mod_config.Proveedor(nombre="tareas", opciones={"tipo": "comando", "comando": ["x"]})
        self.cfg = mod_config.Config(raiz=Path(self.tmp.name), estado=Path(self.tmp.name) / "e",
                                     proveedores={"tareas": self.prov})
        alla.olvidar()
        self.addCleanup(alla.olvidar)
        memoria = alla.MEMORIA
        self.addCleanup(setattr, alla, "MEMORIA", memoria)
        self.veces = 0
        self.fallas: list[str] = []

        def consultar(ps, d):
            self.veces += 1
            return [Item(proveedor="tareas", id=f"T{self.veces}", titulo="x")], list(self.fallas)

        parche = mock.patch("telar.proveedores.consultar", side_effect=consultar)
        parche.start()
        self.addCleanup(parche.stop)

    def ids(self, dia=date(2026, 11, 26)):
        return [i.id for i in alla.consultar(self.cfg, [self.prov], dia)[0]]

    def test_fuera_del_servicio_se_consulta_siempre(self):
        alla.MEMORIA = 0
        self.assertEqual((self.ids(), self.ids()), (["T1"], ["T2"]))

    def test_en_el_servicio_sirve_un_rato_y_se_olvida_con_un_cambio(self):
        alla.MEMORIA = 30
        self.assertEqual((self.ids(), self.ids()), (["T1"], ["T1"]))
        self.assertEqual(self.ids(date(2026, 11, 27)), ["T2"])            # otro día es otra consulta
        alla.olvidar()
        self.assertEqual(self.ids(), ["T3"])
        with mock.patch("time.monotonic", return_value=10 ** 9):          # pasado el rato
            self.assertEqual(self.ids(), ["T4"])

    def test_lo_que_falla_no_se_guarda(self):
        alla.MEMORIA = 30
        self.fallas = ["calendario: no contestó"]
        self.assertEqual((self.ids(), self.ids()), (["T1"], ["T2"]))

    def test_quien_llega_mientras_otro_consulta_espera_esa(self):
        import threading

        alla.MEMORIA = 30
        empezo, seguir = threading.Event(), threading.Event()

        def lenta(ps, d):
            self.veces += 1
            empezo.set()
            seguir.wait(5)
            return [Item(proveedor="tareas", id=f"T{self.veces}", titulo="x")], []

        resultados = []
        with mock.patch("telar.proveedores.consultar", side_effect=lenta):
            hilos = [threading.Thread(target=lambda: resultados.append(self.ids())) for _ in range(3)]
            hilos[0].start()
            empezo.wait(5)
            for h in hilos[1:]:
                h.start()
            seguir.set()
            for h in hilos:
                h.join(5)
        self.assertEqual((self.veces, resultados), (1, [["T1"]] * 3))

    def test_lo_consultado_durante_un_cambio_no_se_guarda(self):
        alla.MEMORIA = 30

        def con_cambio(ps, d):
            self.veces += 1
            alla.olvidar()                                                 # un POST mientras se consultaba
            return [Item(proveedor="tareas", id=f"T{self.veces}", titulo="x")], []

        with mock.patch("telar.proveedores.consultar", side_effect=con_cambio):
            self.assertEqual((self.ids(), self.ids()), (["T1"], ["T2"]))

    def test_un_pedido_que_cambia_algo_por_la_api_lo_olvida(self):
        try:
            from fastapi.testclient import TestClient
        except ImportError:  # pragma: no cover - sin el extra serve
            self.skipTest("sin fastapi")
        from telar import api

        alla.MEMORIA = 30
        self.ids()
        with mock.patch.object(alla, "olvidar", wraps=alla.olvidar) as olvidar:
            cliente = TestClient(api.app)
            cliente.get("/salud")
            self.assertEqual(olvidar.call_count, 0)                        # leer no olvida
            cliente.post("/ruta-que-no-existe", json={})
            self.assertEqual(olvidar.call_count, 2)                        # antes y después del cambio
        self.assertEqual(self.ids(), ["T2"])


class LosPedidosDeOtraMaquina(Prueba):
    """Los pedidos `tipo` y `tarea` del bus, corridos de verdad: no pasan por las órdenes que se llamaban igual (son
    alias, y se van a borrar), y responden lo mismo que ellas."""

    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        base = Path(self.tmp.name)
        tareas = base / "tareas"
        tareas.mkdir()
        (tareas / "T1.md").write_text("---\ntitulo: Pedir el plano\nestado: activa\n---\n", encoding="utf-8")
        (base / "config.toml").write_text(f'[tipos.tarea]\ncarpeta = "{tareas}"\n[proveedores.tareas]\ntipo = "tipo"\n'
                                          f'carpeta = "{tareas}"\n', encoding="utf-8")
        p = mock.patch.dict(os.environ, {
            "TELAR_CONFIG": str(base / "config.toml"), "TELAR_ESTADO": str(base / "estado"), "TELAR_RAIZ": str(base),
            "PYTHONPATH": str(Path(alla.__file__).resolve().parents[1])})
        p.start()
        self.addCleanup(p.stop)

    def test_responden_sin_los_alias(self):
        r = alla.tarea_aqui(["tarea", "lista", "--params", "{}", "--json"], "tipo")
        self.assertEqual((r["ok"], r["codigo"], r["error_salida"]), (True, 0, ""))
        self.assertEqual([t["id"] for t in json.loads(r["salida"])["tareas"]], ["T1"])
        r = alla.tarea_aqui(["T1", "--proveedor", "tareas", "--json"], "tarea")
        self.assertEqual((r["codigo"], r["error_salida"]), (0, ""))
        self.assertIn("Pedir el plano", json.loads(r["salida"])["titulo"])
        # el error va con su código, para quien lo pidió
        r = alla.tarea_aqui(["tarea", "ver", "T99", "--json"], "tipo")
        self.assertNotEqual(r["codigo"], 0)
        self.assertEqual(json.loads(r["salida"])["codigo"], 404)

    def test_lo_que_corre_no_es_una_orden_retirada(self):
        from telar.cli import ALIAS

        for orden, programa in (("tipo", "telar.pedidos"), ("tarea", "telar.pedidos"), ("periodicos", "telar"), ("hilo", "telar")):
            hecho = SimpleNamespace(returncode=0, stdout="", stderr="")
            with mock.patch.object(alla.subprocess, "run", return_value=hecho) as va:
                alla.tarea_aqui(["x"], orden)
            self.assertEqual(va.call_args.args[0][1:], ["-m", programa, orden, "x"])
            self.assertFalse(programa == "telar" and orden in ALIAS, orden)
