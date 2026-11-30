"""«conversar sobre esto» (telar.servicios.conversar): la primera vez abre un hilo nuevo con el contexto de la cosa y lo
escrito, sin foco, y lo deja ligado a ella en el estado; las siguientes, lo escrito va a ese hilo, sin el contexto; si
el hilo ya no está, se abre otro. Y el estado: la llave es de la cosa, renombrar el hilo la sigue y soltarla la deja
sin conversación. Ningún hilo de verdad: el multiplexor y el agente son de mentira."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar.estado import Estado
from telar.servicios import ErrorDeServicio
from telar.servicios.actuar import Actuado


class ElEstado(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.est = Estado(self.tmp.name)

    def test_ligar_soltar_y_renombrar(self):
        self.assertEqual(self.est.conversaciones(), {})
        v = self.est.ligar_conversacion("leer:lecturas:abc", "❝ Un ensayo", sobre="esta lectura")
        self.assertEqual(v["hilo"], "❝ Un ensayo")
        self.assertTrue(v["desde"])
        self.est.ligar_conversacion("tarea:T84", "❝ Pedir las bolsas")
        self.assertEqual(set(self.est.conversaciones()), {"leer:lecturas:abc", "tarea:T84"})
        # la llave es de la cosa: renombrar el hilo la sigue (y el agente que dice el nombre viejo, también)
        self.est.renombrar("❝ Un ensayo", "❝ El ensayo")
        self.assertEqual(self.est.conversaciones()["leer:lecturas:abc"]["hilo"], "❝ El ensayo")
        self.assertEqual(self.est.conversaciones()["leer:lecturas:abc"]["sobre"], "esta lectura")
        # olvidar el hilo no la borra (al conversar de nuevo se abre otro)
        self.est.olvidar("❝ Pedir las bolsas")
        self.assertIn("tarea:T84", self.est.conversaciones())
        self.assertTrue(self.est.soltar_conversacion("tarea:T84"))
        self.assertFalse(self.est.soltar_conversacion("tarea:T84"))
        self.assertEqual(list(self.est.conversaciones()), ["leer:lecturas:abc"])

    def test_lo_que_no_tiene_forma_no_cuenta(self):
        self.est._escribir("conversaciones", {"a": {"hilo": ""}, "b": "x", "c": {"hilo": "Faro"}})
        self.assertEqual(list(self.est.conversaciones()), ["c"])


class Conversar(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.raiz = Path(self.tmp.name) / "raiz"
        (self.raiz / "casa" / "faro").mkdir(parents=True)
        self.est = Estado(Path(self.tmp.name) / "estado")
        self.ctx = SimpleNamespace(config=SimpleNamespace(raiz=str(self.raiz), agente=SimpleNamespace(nombre="claude-code", carpeta="hilo")))
        self.mux = mock.Mock()
        # los hilos que «hay»: con nombre ocupado, el nuevo se numera
        self.hay: set[str] = set()
        self.tel = SimpleNamespace(mux=self.mux, viva=True, aviso="",
                                   por_nombre=lambda n: SimpleNamespace(nombre=n) if n in self.hay else None)
        self.agente = mock.Mock()
        self.agente.nuevo_con_id.return_value = (["claude", "--session-id", "s1"], "s1")
        parches = [
            mock.patch("telar.estado.abrir", return_value=self.est),
            mock.patch("telar.ordenes._comun.tejer", return_value=self.tel),
            mock.patch("telar.agente.obtener", return_value=self.agente),
            mock.patch("telar.agente.lanzar.anotar"),
        ]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def _conversar(self, *a, **kw):
        from telar.servicios import conversar

        return conversar.conversar(self.ctx, *a, **kw)

    def test_la_primera_vez_abre_un_hilo_con_el_contexto_sin_foco_y_lo_liga(self):
        libre = {"titulo": "Un ensayo", "texto": "lectura: Un ensayo\noriginal: https://x.org/a", "origen": "la pestaña «leer»"}
        self.hay.add("❝ Un ensayo")
        r = self._conversar("leer:lecturas:abc", "¿qué dice\nde X?", contexto=libre, nombre="Un ensayo", sobre="esta lectura")
        self.assertEqual((r.hilo, r.como, r.nueva), ("❝ Un ensayo 2", "abierto", True))
        # el primer mensaje: lo escrito tal cual (es lo que la persona ve como suyo), el encuadre y el contexto entero
        prompt = self.agente.nuevo_con_id.call_args.args[0]
        self.assertTrue(prompt.startswith("¿qué dice\nde X?\n\n[conversación: conversas con la persona sobre esta lectura, "
                                          "que tiene abierto en la página de telar"))
        self.assertIn("no cambies nada", prompt.lower())
        self.assertIn("conversación.]\n[contexto: «Un ensayo», desde la pestaña «leer»", prompt)
        self.assertTrue(prompt.endswith("\nlectura: Un ensayo\noriginal: https://x.org/a\n[fin del contexto]"))
        # sin foco: la persona sigue en la página; en la raíz (una lectura no tiene carpeta)
        kw = self.mux.crear_tab.call_args.kwargs
        self.assertEqual(self.mux.crear_tab.call_args.args[0], "❝ Un ensayo 2")
        self.assertFalse(kw["foco"])
        self.assertEqual(kw["ruta"], self.raiz)
        self.assertEqual(self.est.conversaciones()["leer:lecturas:abc"]["hilo"], "❝ Un ensayo 2")
        self.assertEqual(self.est.conversaciones()["leer:lecturas:abc"]["sobre"], "esta lectura")

    def test_despues_va_a_su_hilo_sin_el_contexto(self):
        self.est.ligar_conversacion("leer:lecturas:abc", "❝ Un ensayo")
        hecho = Actuado(destino="❝ Un ensayo", como="retomado", prompt="y lo otro?")
        with mock.patch("telar.servicios.actuar.actuar", return_value=hecho) as actuar:
            r = self._conversar("leer:lecturas:abc", "y lo otro?", contexto={"texto": "no va"}, nombre="Un ensayo")
        self.assertEqual(actuar.call_args.args[1:], ("",))
        self.assertEqual(actuar.call_args.kwargs, {"a": "❝ Un ensayo", "nota": "y lo otro?"})
        self.assertEqual((r.hilo, r.como, r.nueva), ("❝ Un ensayo", "retomado", False))
        self.mux.crear_tab.assert_not_called()

    def test_si_su_hilo_ya_no_esta_se_abre_otro(self):
        self.est.ligar_conversacion("leer:lecturas:abc", "❝ Viejo")
        with mock.patch("telar.servicios.actuar.actuar", side_effect=ErrorDeServicio("no hay ningún hilo «❝ Viejo»", 404)):
            r = self._conversar("leer:lecturas:abc", "hola", contexto={"titulo": "Un ensayo", "texto": "x"})
        self.assertEqual((r.hilo, r.nueva), ("❝ Un ensayo", True))
        self.assertEqual(self.est.conversaciones()["leer:lecturas:abc"]["hilo"], "❝ Un ensayo")
        # otro error (el bus caído) no abre otro: se dice
        with mock.patch("telar.servicios.actuar.actuar", side_effect=ErrorDeServicio("el bus no lo llevó", 502)), \
                self.assertRaises(ErrorDeServicio) as e:
            self._conversar("leer:lecturas:abc", "hola", contexto={"texto": "x"})
        self.assertEqual(e.exception.codigo, 502)

    def test_una_tarea_en_la_carpeta_de_su_proyecto_con_su_contexto(self):
        objeto = SimpleNamespace(model_dump=lambda: {"titulo": "Pedir las bolsas", "direccion": "tarea:T84", "tipo": "tarea",
                                                     "id": "T84", "estado": "abierta", "enlaces": []})
        adonde = SimpleNamespace(carpeta="casa/faro")
        with mock.patch("telar.objetos.ver", return_value=objeto), \
                mock.patch("telar.servicios.actuar.adonde", return_value=adonde):
            r = self._conversar("tarea:T84", "¿por qué está trabada?", direccion="tarea:T84", sobre="T84")
        self.assertEqual(r.hilo, "❝ Pedir las bolsas")
        prompt = self.agente.nuevo_con_id.call_args.args[0]
        self.assertTrue(prompt.startswith("¿por qué está trabada?\n\n[conversación: conversas con la persona sobre T84,"))
        self.assertTrue(prompt.endswith("conversación.]\n[contexto: Pedir las bolsas · tarea:T84 · estado abierta; "
                                        "más con `telar objeto tarea:T84`]"))
        self.assertEqual(self.mux.crear_tab.call_args.kwargs["ruta"], self.raiz / "casa" / "faro")
        # no se vincula a la carpeta del proyecto: no pasa a ser su hilo
        self.assertEqual(self.est.vinculos(), {})

    def test_lo_que_se_rechaza(self):
        for llave, nota, kw in (("", "hola", {"contexto": {"texto": "x"}}), ("leer:a", "  ", {"contexto": {"texto": "x"}}),
                                ("leer:a", "hola", {})):
            with self.subTest(llave=llave, nota=nota), self.assertRaises(ErrorDeServicio) as e:
                self._conversar(llave, nota, **kw)
            self.assertEqual(e.exception.codigo, 422)
        self.mux.crear_tab.assert_not_called()
        # sin sesión viva, no se abre nada
        self.tel.viva = False
        with self.assertRaises(ErrorDeServicio) as e:
            self._conversar("leer:a", "hola", contexto={"texto": "x"})
        self.assertEqual(e.exception.codigo, 409)
        self.assertEqual(self.est.conversaciones(), {})


class LaAPI(Prueba):
    def test_get_post_y_delete(self):
        try:
            from fastapi.testclient import TestClient
        except ImportError:  # sin el extra serve
            self.skipTest("sin fastapi")
        from telar import api
        from telar.servicios import conversar

        cliente = TestClient(api.app)
        hecho = conversar.Conversado(llave="leer:a", hilo="❝ A", como="abierto", nueva=True)
        with mock.patch.object(conversar, "conversar", return_value=hecho) as c, \
                mock.patch.object(conversar, "ligadas", return_value=conversar.Ligadas(conversaciones={"leer:a": {"hilo": "❝ A"}})), \
                mock.patch.object(conversar, "soltar", return_value=conversar.Soltada(llave="leer:a", soltada=True)):
            r = cliente.post("/conversar", json={"llave": "leer:a", "nota": "hola", "contexto": {"texto": "x", "titulo": "A"},
                                                 "nombre": "A", "sobre": "esta lectura"})
            self.assertEqual(r.status_code, 200, r.text)
            self.assertEqual(r.json()["hilo"], "❝ A")
            self.assertEqual(c.call_args.args[1:], ("leer:a", "hola"))
            self.assertEqual(c.call_args.kwargs["sobre"], "esta lectura")
            self.assertEqual(cliente.get("/conversar").json(), {"conversaciones": {"leer:a": {"hilo": "❝ A"}}})
            self.assertEqual(cliente.delete("/conversar", params={"llave": "leer:a"}).json(), {"llave": "leer:a", "soltada": True})


if __name__ == "__main__":
    unittest.main()
