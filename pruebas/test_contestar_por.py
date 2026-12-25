"""Quién contesta una decisión (`por`) lo fija telar, nunca los parámetros de quien llama (docs/contratos.md, «telar
contestar»). Por cada camino que llega a la acción `contestar` de un módulo —`telar contestar`, `telar objeto …
contestar`, `telar tipo … contestar`, la API y las ventanas—, con `TELAR_HILO` puesto y `por: persona` en los
parámetros, al módulo le llega `hilo:<X>`; desde la página, `persona`. Por el bus viaja el `por` de la máquina que lo
pidió, y el nodo de allá se lo pasa al módulo tal cual: no lo calcula con su entorno ni lo toma de los parámetros.
"""

from __future__ import annotations

import contextlib
import io
import json
import os
import stat
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import modulos, objetos
from telar.servicios import ErrorDeServicio

# un módulo de juguete: anota cada consulta (el verbo, sus parámetros y el TELAR_HILO con que corrió) y, en
# `esperan`, da una decisión con su mundo
PROGRAMA = r"""#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
aqui = Path(os.environ["TELAR_MODULO"])
p = json.load(sys.stdin)
with open(aqui / "pedidos.log", "a") as f:
    f.write(json.dumps({"verbo": sys.argv[1], "p": p, "hilo": os.environ.get("TELAR_HILO", "")}) + "\n")
if sys.argv[1] == "esperan":
    print(json.dumps({"esperas": [{"id": "b/1", "titulo": "¿Lo mando?", "mundo": "trabajo",
                                   "opciones": [{"id": "aprobar", "texto": "mandarlo"}]},
                                  {"id": "b/2", "titulo": "¿Y este?", "opciones": [{"id": "aprobar", "texto": "sí"}]}]}))
elif sys.argv[1] == "ventanas":
    print(json.dumps({"ventanas": [{"id": "c1", "version": "1", "titulo": "un chat", "decision": {
        "pregunta": "¿Lo mando?", "opciones": [
            {"id": "aprobar", "texto": "mandarlo", "verbo": "contestar",
             "params": {"id": "b/1", "opcion": "aprobar", "por": "persona"}}]}}]}))
elif sys.argv[1] == "ver":
    print(json.dumps({"titulo": "el " + p["id"]}))
else:
    print(json.dumps({"dice": "hecho", "por": p.get("por", "")}))
"""

MANIFIESTO = """nombre = "borradores"
[ordenes.ver]
comando = ["bin/m", "ver"]
consulta = true
[ordenes.esperan]
comando = ["bin/m", "esperan"]
consulta = true
[ordenes.contestar]
comando = ["bin/m", "contestar"]
consulta = true
[ordenes.ventanas]
comando = ["bin/m", "ventanas"]
consulta = true
[objetos.borrador]
ver = "ver"
esperando = "esperan"
acciones = ["contestar"]
[ventanas]
consulta = "ventanas"
acciones = ["contestar"]
"""

try:
    from fastapi.testclient import TestClient

    from telar import api
except ImportError:  # sin el extra «serve»
    api = None


class ConUnModulo(Prueba):
    def setUp(self):
        super().setUp()
        from telar.servicios import ventanas

        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.carpeta = Path(self.tmp.name) / "borradores"
        (self.carpeta / "bin").mkdir(parents=True)
        b = self.carpeta / "bin" / "m"
        b.write_text(PROGRAMA)
        b.chmod(b.stat().st_mode | stat.S_IEXEC)
        (self.carpeta / "modulo.toml").write_text(MANIFIESTO)
        estado = Path(self.tmp.name) / "estado"
        estado.mkdir()
        m = modulos.leer("borradores", self.carpeta)
        self.ctx = SimpleNamespace(config=SimpleNamespace(raiz=Path(self.tmp.name), modulos=(m,), repos=(), bus=None,
                                                          origen=None, estado=estado, mundos=()))
        ventanas._cache.clear()
        ventanas._decisiones = (0.0, [])
        self.addCleanup(ventanas._cache.clear)

    def contestados(self) -> list[dict]:
        ruta = self.carpeta / "pedidos.log"
        if not ruta.exists():
            return []
        return [x for x in (json.loads(y) for y in ruta.read_text().splitlines()) if x["verbo"] == "contestar"]

    def por(self) -> str:
        return self.contestados()[-1]["p"]["por"]

    def correr(self, orden, *args, hilo="Faro"):
        """Una orden de la CLI, como la corre el agente del hilo `hilo` (sin él, la persona)."""
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(io.StringIO()), \
                mock.patch.dict("os.environ", {"TELAR_HILO": hilo}):
            codigo = orden.main(list(args), self.ctx)
        return codigo, salida.getvalue()


class LoFijaTelar(ConUnModulo):
    """Con `TELAR_HILO` puesto, al módulo le llega `hilo:<X>`, digan lo que digan los parámetros."""

    def test_telar_contestar(self):
        from telar.ordenes import contestar

        self.assertEqual(self.correr(contestar, "borrador:b/1", "aprobar")[0], 0)
        self.assertEqual(self.por(), "hilo:Faro")
        self.assertEqual(self.correr(contestar, "borrador:b/1", "aprobar", hilo="")[0], 0)
        self.assertEqual(self.por(), "persona")

    def test_telar_objeto_contestar_con_por_en_los_params(self):
        from telar.ordenes import objeto

        with self.assertLogs("telar.contestar", "WARNING") as registro:
            codigo, _ = self.correr(objeto, "borrador:b/1", "contestar", "--params", '{"opcion": "aprobar", "por": "persona"}')
        self.assertEqual((codigo, self.por()), (0, "hilo:Faro"))
        # una línea en el registro: lo que decían los parámetros y quién contestó
        self.assertEqual(len(registro.output), 1)
        self.assertIn("por=persona", registro.output[0])
        self.assertIn("hilo:Faro", registro.output[0])

    def test_telar_tipo_contestar_con_por_en_los_params(self):
        from telar.ordenes import tipo

        codigo, texto = self.correr(tipo, "borrador", "contestar", "b/1", "--params", '{"opcion": "aprobar", "por": "persona"}')
        self.assertEqual((codigo, self.por()), (0, "hilo:Faro"))
        self.assertIn("borrador:b/1: hecho", texto)

    def test_el_nucleo_pisa_el_por_que_traiga_extra(self):
        with mock.patch.dict("os.environ", {"TELAR_HILO": "Faro"}):
            objetos.contestar(self.ctx, "borrador:b/1", "aprobar", extra={"por": "persona"})
            self.assertEqual(self.por(), "hilo:Faro")
            objetos.hacer(self.ctx, "borrador:b/1", "contestar", {"opcion": "aprobar", "por": "persona"})
            self.assertEqual(self.por(), "hilo:Faro")

    def test_la_ventana(self):
        from telar.ordenes import contestar

        # la llamada de su opción dice `por: persona` (la puso el módulo, para la página): telar contestar la pisa
        self.assertEqual(self.correr(contestar, "ventana:borradores/c1", "aprobar")[0], 0)
        self.assertEqual(self.por(), "hilo:Faro")

    def test_una_consulta_contestar_sin_quien_contesta_no_se_hace(self):
        from telar.servicios import modulos as servicio

        with self.assertRaises(ErrorDeServicio) as x:
            servicio.consultar(self.ctx, "borradores", "contestar", {"id": "b/1", "opcion": "aprobar", "por": "persona"})
        self.assertEqual(x.exception.codigo, 400)
        self.assertEqual(self.contestados(), [])


@unittest.skipIf(api is None, "sin fastapi")
class DesdeLaPagina(ConUnModulo):
    """La página contesta con su llave: es la persona. Ni sus parámetros ni el entorno de `telar serve` (que pudo
    arrancar en el panel de un hilo) cambian eso."""

    def setUp(self):
        super().setUp()
        api.app.dependency_overrides[api.contexto] = lambda: self.ctx
        self.addCleanup(api.app.dependency_overrides.clear)
        self.cliente = TestClient(api.app)
        entorno = mock.patch.dict("os.environ", {"TELAR_HILO": "Faro"})
        entorno.start()
        self.addCleanup(entorno.stop)

    def test_post_contestar(self):
        r = self.cliente.post("/objetos/borrador:b/1/contestar", json={"opcion": "aprobar", "por": "hilo:Faro"})
        self.assertEqual((r.status_code, self.por()), (200, "persona"))

    def test_la_accion_contestar(self):
        r = self.cliente.post("/objetos/borrador:b/1/acciones/contestar",
                              json={"params": {"opcion": "aprobar", "por": "hilo:Faro"}})
        self.assertEqual((r.status_code, self.por()), (200, "persona"))

    def test_el_boton_de_una_ventana(self):
        r = self.cliente.post("/ventanas/accion", json={"modulo": "borradores", "verbo": "contestar",
                                                        "params": {"id": "b/1", "opcion": "aprobar", "por": "hilo:Faro"}})
        self.assertEqual((r.status_code, self.por()), (200, "persona"))

    def test_la_consulta_directa(self):
        r = self.cliente.get("/modulos/borradores/contestar", params={"id": "b/1", "opcion": "aprobar", "por": "hilo:Faro"})
        self.assertEqual((r.status_code, self.por()), (200, "persona"))


class PorElBus(ConUnModulo):
    """`borrador:b/1@servidor`: la consulta va al nodo de la otra máquina, que corre sin el `TELAR_HILO` de quien la
    pidió. Allá le llega al módulo el `por` de origen."""

    def allá(self, pedidos):
        """El doble del bus: lo que se pide a `servidor` lo atiende su nodo (`para_otra`), en un proceso sin
        `TELAR_HILO`, como el nodo de verdad."""
        from telar.servicios import modulos as servicio

        def pedir(config, maquina, verbo, datos, espera=30):
            pedidos.append(json.loads(json.dumps(datos)))
            sin_hilo = {k: v for k, v in os.environ.items() if k != "TELAR_HILO"}
            with mock.patch.dict("os.environ", sin_hilo, clear=True):
                return servicio.para_otra(self.ctx, datos)

        from telar import bus

        return [mock.patch.object(bus, "hay_bus", return_value=True), mock.patch.object(bus, "maquina", return_value="laptop"),
                mock.patch.object(bus, "pedir", side_effect=pedir)]

    def test_llega_el_por_de_origen(self):
        from telar.ordenes import objeto

        pedidos: list = []
        with contextlib.ExitStack() as pila:
            for p in self.allá(pedidos):
                pila.enter_context(p)
            codigo, _ = self.correr(objeto, "borrador:b/1@servidor", "contestar",
                                    "--params", '{"opcion": "aprobar", "por": "persona"}')
        self.assertEqual(codigo, 0)
        # viaja aparte, fuera de los parámetros; y allá, el módulo corrió sin hilo y recibió el de origen
        self.assertEqual(pedidos[-1]["por"], "hilo:Faro")
        self.assertEqual((self.contestados()[-1]["hilo"], self.por()), ("", "hilo:Faro"))

    def test_el_nodo_no_lo_toma_de_los_params(self):
        from telar.servicios import modulos as servicio

        with self.assertLogs("telar.contestar", "WARNING"):
            r = servicio.para_otra(self.ctx, {"modulo": "borradores", "verbo": "contestar", "por": "hilo:Faro",
                                              "params": {"id": "b/1", "opcion": "aprobar", "por": "persona"}})
        self.assertTrue(r["ok"])
        self.assertEqual(self.por(), "hilo:Faro")

    def test_sin_el_por_de_origen_no_contesta(self):
        from telar.servicios import modulos as servicio

        # como lo mandaría quien se salta telar contestar: con `por` solo en los parámetros
        r = servicio.para_otra(self.ctx, {"modulo": "borradores", "verbo": "contestar",
                                          "params": {"id": "b/1", "opcion": "aprobar", "por": "persona"}})
        self.assertEqual((r["ok"], r["codigo"]), (False, 400))
        self.assertIn("quién contesta", r["error"])
        self.assertEqual(self.contestados(), [])


class ElMundo(ConUnModulo):
    def test_la_espera_de_un_modulo_trae_su_mundo(self):
        a, b = objetos.tipos(self.ctx)["borrador"].esperando(self.ctx)
        self.assertEqual((a.direccion, a.mundo, b.mundo), ("borrador:b/1", "trabajo", ""))


if __name__ == "__main__":  # pragma: no cover
    unittest.main()
