"""El mensaje que queda en la casilla de un hilo quieto: qué dice `Nodo.avisar` cuando el hilo espera a su persona, que nadie
teclee el aviso sobre un diálogo (tampoco un encargo sin bus ni el pedido de relevo de un agente), y la red que lo avisa por el teclado cuando su camino de siempre falló (`Nodo.repasar_casillas`), con un multiplexor falso."""

from __future__ import annotations

import shutil
import tempfile
import time
import unittest
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)
from test_dormir import ESCRITO, PERMISO, QUIETA, TRABAJANDO, FalsoMux, config_de

from telar import agentes as mod_agentes
from telar import cambios, casilla, dormir, encargos, hijos, notas_hilo, rotacion
from telar import estado as mod_estado
from telar.modelo import Atencion
from telar.ordenes import nodo as mod_nodo
from telar.ordenes import pendiente
from telar.servicios import agentes as servicio
from telar.servicios import ErrorDeServicio, actuar, reuniones

LOCALES = {"Faro": {"vivo": True, "residente": ""}, "Molino": {"vivo": True, "residente": ""}}


class ConNodo(Prueba):
    def setUp(self):
        super().setUp()
        tmp = Path(tempfile.mkdtemp(prefix="telar-sin-entregar-"))
        self.addCleanup(shutil.rmtree, tmp, True)
        self.config = config_de(tmp)
        self.est = mod_estado.abrir(self.config)
        self.mux = FalsoMux(["Faro", "Molino"])
        hilos = self.mux.hilos()
        self.mux.ir = lambda hilo: None
        self.tel = SimpleNamespace(mux=self.mux, estado=self.est, hilos=hilos, viva=True, aviso="", vivo=lambda h: True,
                                   por_nombre=lambda n: next((h for h in hilos if h.nombre == n), None))
        tejer = mock.patch("telar.ordenes._comun.tejer", return_value=self.tel)
        tejer.start()
        self.addCleanup(tejer.stop)
        self.nodo = mod_nodo.Nodo.__new__(mod_nodo.Nodo)
        self.nodo.ctx, self.nodo.config, self.nodo.yo = SimpleNamespace(config=self.config), self.config, "laptop"
        self.anotado = []
        self.nodo.anotar = self.anotado.append
        self.ahora = time.time()

    def hace(self, minutos):
        return datetime.fromtimestamp(self.ahora - minutos * 60)

    def llega(self, mid="m1", minutos=10, **campos):
        casilla.dejar(self.config, "Faro", {"id": mid, "texto": "la pasada", "de": "Telar", "para": "Faro",
                                            "llego": self.hace(minutos).isoformat(timespec="seconds"), **campos})

    def atencion(self, cual, minutos=10):
        self.est.anotar_atencion("Faro", cual, self.hace(minutos))

    def con_mod(self):
        d = casilla.carpeta(self.config, "Faro")
        d.mkdir(parents=True, exist_ok=True)
        (d / casilla.MOD).write_text("")

    def permiso(self, minutos=10):
        self.atencion(Atencion.ESPERA, minutos)
        self.est.anotar_espera("Faro", "Claude needs your permission", "permiso", self.hace(minutos))
        self.mux.pantallas["%1"] = PERMISO

    def repasar(self, minutos=0):
        return self.nodo.repasar_casillas(LOCALES, self.ahora + minutos * 60)


class Avisar(ConNodo):
    def avisar(self):
        return self.nodo.avisar("Faro", LOCALES["Faro"])

    def test_con_un_permiso_a_la_vista_no_dice_que_lo_avisa_su_mod(self):
        """El mod no manda nada con el turno abierto: el registro decía «lo avisa su mod» cada hora, y el hilo llevaba
        seis horas detenido en un permiso (29-dic-2026)."""
        self.llega()
        self.con_mod()
        self.permiso()
        dicho = self.avisar()
        self.assertIn("espera a su persona desde las", dicho)
        self.assertIn("Claude needs your permission", dicho)
        self.assertNotIn("su mod", dicho)
        self.assertEqual(self.mux.escritos, [])

    def test_sin_mod_no_teclea_sobre_un_permiso(self):
        # el ⏎ del aviso elegiría «❯ 1. Yes»
        self.llega()
        self.permiso()
        self.assertIn("en su casilla: espera a su persona", self.avisar())
        self.assertEqual(self.mux.escritos, [])
        self.assertEqual(self.est.atencion("Faro"), Atencion.ESPERA)

    def test_sin_mod_una_espera_que_quedo_pegada_no_lo_frena(self):
        self.llega()
        self.atencion(Atencion.ESPERA)
        self.assertEqual(self.avisar(), "avisado")
        self.assertEqual(len(self.mux.escritos), 1)

    def test_sin_mod_un_dialogo_que_nadie_anoto_tampoco(self):
        self.llega()
        self.atencion(Atencion.TERMINO)
        self.mux.pantallas["%1"] = PERMISO
        self.assertIn("en su casilla: su pantalla muestra un diálogo", self.avisar())
        self.assertEqual(self.mux.escritos, [])

    def test_sin_mod_una_pantalla_que_no_se_entiende_se_avisa_como_siempre(self):
        # otro agente, sin la caja de Claude Code: si no dice que espera, no se queda sin aviso
        self.llega()
        self.atencion(Atencion.TERMINO)
        self.mux.pantallas["%1"] = "otro agente\n> "
        self.assertEqual(self.avisar(), "avisado")

    def test_quieto_lo_de_siempre(self):
        self.llega()
        self.atencion(Atencion.TERMINO)
        self.con_mod()
        self.assertEqual(self.avisar(), "lo avisa su mod")


class EncargarSinBus(ConNodo):
    def encargar(self):
        agente = mod_agentes.Agente(clave="faro", nombre="Faro", carpeta=self.config.raiz)
        return encargos.encargar(self.nodo.ctx, agente, "/avanzar")["estado"]

    def test_sobre_un_permiso_queda_en_su_casilla(self):
        for con_mod in (False, True):
            with self.subTest(con_mod=con_mod):
                self.permiso()
                if con_mod:
                    self.con_mod()
                self.assertEqual(self.encargar(), "en su casilla")
                self.assertEqual(self.mux.escritos, [])
                self.assertEqual(self.est.atencion("Faro"), Atencion.ESPERA)
        self.assertIn("espera a su persona", (self.config.estado / "encargos.log").read_text())

    def test_sobre_un_dialogo_que_nadie_anoto_tampoco(self):
        self.atencion(Atencion.TERMINO)
        self.mux.pantallas["%1"] = PERMISO
        self.assertEqual(self.encargar(), "en su casilla")
        self.assertEqual(self.mux.escritos, [])

    def test_quieto_se_teclea(self):
        self.atencion(Atencion.TERMINO)
        self.assertEqual(self.encargar(), "avisado")
        self.assertEqual(len(self.mux.escritos), 1)


class PedirleElRelevo(ConNodo):
    def rotar(self):
        self.est.anotar_sesion("Faro", "s-faro")
        agente = mod_agentes.Agente(clave="faro", nombre="Faro", carpeta=self.config.raiz)
        with mock.patch.object(mod_agentes, "del_hilo", return_value=agente), \
                mock.patch.object(rotacion, "forzar", return_value="escribe tu relevo"):
            self.assertTrue(servicio.rotar_aqui(self.nodo.ctx, "Faro")["ok"])
        self.assertEqual([x["texto"] for x in casilla.pendientes(self.config, "Faro")], ["escribe tu relevo"])

    def test_sobre_un_permiso_no_teclea(self):
        self.permiso()
        self.rotar()
        self.assertEqual(self.mux.escritos, [])

    def test_sobre_un_dialogo_que_nadie_anoto_tampoco(self):
        self.atencion(Atencion.TERMINO)
        self.mux.pantallas["%1"] = PERMISO
        self.rotar()
        self.assertEqual(self.mux.escritos, [])

    def test_quieto_se_teclea(self):
        self.atencion(Atencion.TERMINO)
        self.rotar()
        self.assertEqual(len(self.mux.escritos), 1)


class LoQueSeTecleaEntero(ConNodo):
    """Lo que va con su texto y no con el «↯»: sin copia en la casilla, no teclearlo sería perderlo."""

    REUNION = {"ref": "Comité", "texto": "Comité"}

    def test_al_hilo_ya_abierto_de_una_tarea(self):
        agente = mod_agentes.Agente(clave="faro", nombre="Faro", carpeta=self.config.raiz)
        with mock.patch.object(mod_agentes, "descubrir", return_value=[agente]):
            def llevar(**kw):
                return hijos.abrir_aqui(self.nodo.ctx, "faro", "Faro", "T45", "/tarea T45", **kw)

            self.permiso()
            self.assertEqual(llevar(), {"ok": True, "hilo": "Faro", "nuevo": False, "en_casilla": True})
            self.assertTrue(llevar(persona=True)["en_casilla"])
            self.assertEqual(self.mux.escritos, [])
            self.assertEqual(sorted((x["texto"], x["tipo"]) for x in casilla.despiertan(self.config, "Faro")),
                             [("/tarea T45", "mensaje"), ("/tarea T45", "persona")])
            # contestado, lo entrega Stop
            self.assertIn("/tarea T45", casilla.para_gancho(self.config, "Faro", "Stop"))
            self.mux.pantallas["%1"] = QUIETA
            self.atencion(Atencion.TERMINO)
            self.assertEqual(llevar(), {"ok": True, "hilo": "Faro", "nuevo": False})
            self.assertEqual(self.mux.escritos, [("@1", "/tarea T45", True)])

    def test_quien_la_llevo_se_entera(self):
        agente = mod_agentes.Agente(clave="faro", nombre="Faro", carpeta=self.config.raiz)
        for alla in ("", "servidor"):
            respuesta = {"ok": True, "hilo": "Faro › T45", "nuevo": False, "en_casilla": True}
            with self.subTest(alla=alla), mock.patch("telar.servicios.encargos.donde_vive", return_value=alla), \
                    mock.patch.object(hijos, "abrir_aqui", return_value=respuesta), \
                    mock.patch("telar.bus.pedir", return_value=respuesta), \
                    mock.patch.object(pendiente, "_agente_general", return_value=agente), \
                    mock.patch.object(pendiente, "_destino", return_value=None), \
                    mock.patch.object(pendiente, "_destino_remoto", return_value=None):
                fila = {"ref": "T45", "id": "T45", "texto": "Comprar pan"}
                datos, linea = pendiente.llevar(self.nodo.ctx, "T45", fila=fila, unidad="")
                self.assertIn("quedó en su casilla: tiene un diálogo", datos["aviso"])
                self.assertIn("en su casilla", linea)

    def reunion(self):
        with cambios.como("persona"), mock.patch.object(reuniones, "_con_sesion"), \
                mock.patch.object(pendiente, "_llevar", return_value=(self.tel.por_nombre("Faro"), False, "")):
            return reuniones._al_proyecto(self.nodo.ctx, self.tel, self.tel.por_nombre("Faro"), self.REUNION, "prepárala", {})

    def test_una_reunion_a_su_proyecto(self):
        self.atencion(Atencion.TERMINO)
        self.mux.pantallas["%1"] = PERMISO  # aunque ningún gancho lo haya anotado
        self.assertIn("en su casilla", self.reunion()["hecho"])
        self.assertEqual(self.mux.escritos, [])
        (m,) = casilla.despiertan(self.config, "Faro")
        self.assertEqual((m["texto"], m["tipo"]), ("prepárala", "persona"))
        self.mux.pantallas["%1"] = QUIETA
        self.assertEqual(self.reunion()["hecho"], "escrito en su proyecto")
        self.assertEqual(self.mux.escritos, [("@1", "prepárala", True)])


class ConDialogo(ConNodo):
    """Cada camino que teclea en la ventana, con un permiso en la pantalla que ningún gancho anotó."""

    def setUp(self):
        super().setUp()
        self.atencion(Atencion.TERMINO)
        self.mux.pantallas["%1"] = PERMISO
        self.faro = self.tel.por_nombre("Faro")

    def test_la_puerta_no_escribe_con_enter_ni_sin_el(self):
        for kw in ({"enviar": True}, {}, {"pegar": True}):
            with self.subTest(kw), self.assertRaises(dormir.EnUnDialogo):
                dormir.escribir(self.config, self.tel, self.faro, "1", **kw)
        self.assertEqual(self.mux.escritos, [])

    def actuar(self, **kw):
        with cambios.como("persona"), mock.patch.object(pendiente, "destino_elegido", return_value=(self.faro, None, None)):
            return actuar.actuar(self.nodo.ctx, "", a="Faro", nota="revisa el plan", **kw)

    def test_una_instruccion_queda_en_su_casilla(self):
        self.est.anotar_sesion("Faro", "s-faro")
        r = self.actuar()
        self.assertEqual((r.como, r.aviso), ("en su casilla", encargos.HAY_UN_DIALOGO))
        (m,) = casilla.despiertan(self.config, "Faro")
        self.assertEqual((m["texto"], m["tipo"]), ("revisa el plan", "persona"))
        with self.assertRaises(ErrorDeServicio) as e:
            self.actuar(escribir=True)  # dejarla escrita: no hay dónde, y en la casilla se mandaría
        self.assertEqual(e.exception.codigo, 409)
        self.assertEqual((self.mux.escritos, len(casilla.despiertan(self.config, "Faro"))), ([], 1))

    def llevar(self, **kw):
        fila = {"ref": "T45", "id": "T45", "texto": "Comprar pan"}
        with mock.patch.object(pendiente, "_destino", return_value=self.faro), \
                mock.patch.object(pendiente, "_llevar", return_value=(self.faro, False, "")):
            return pendiente.llevar(self.nodo.ctx, "T45", fila=fila, unidad="", texto="/tarea T45", **kw)

    def test_una_tarea_a_su_hilo_queda_en_su_casilla(self):
        datos, linea = self.llevar(enviar=True)
        self.assertTrue(datos["en_casilla"])
        self.assertEqual((datos["aviso"], actuar._como(datos)), (encargos.HAY_UN_DIALOGO, "en su casilla"))
        self.assertIn(encargos.EN_SU_CASILLA, linea)
        self.assertEqual([x["texto"] for x in casilla.despiertan(self.config, "Faro")], ["/tarea T45"])
        with self.assertRaises(ErrorDeServicio) as e:
            self.llevar()
        self.assertEqual((e.exception.codigo, self.mux.escritos), (409, []))
        self.mux.pantallas["%1"] = QUIETA
        self.assertNotIn("en_casilla", self.llevar(enviar=True)[0])
        self.assertEqual(self.mux.escritos, [("@1", "/tarea T45", True)])

    def test_una_nota_se_niega_y_la_que_espera_sigue_esperando(self):
        nota = self.est.crear_nota("Faro", "revisa el plan", "persona")["id"]
        for enviar in (True, False):
            with self.assertRaises(notas_hilo.ErrorDeNota) as e:
                notas_hilo.mandar(self.config, self.tel, "Faro", nota, enviar=enviar)
            self.assertEqual((e.exception.codigo, e.exception.datos), (409, {"ocupado": "espera"}))
        self.assertFalse(self.est.notas("Faro")[0].get("mandada"), "queda como estaba")
        r = notas_hilo.mandar(self.config, self.tel, "Faro", nota, enviar=True, esperar=True)
        self.assertEqual((r["como"], self.mux.escritos), ("en espera", []))
        self.assertIsNotNone(self.est.primera_en_espera("Faro"), "sigue en espera")
        self.mux.pantallas["%1"] = QUIETA
        self.assertEqual(notas_hilo.soltar(self.config, self.tel, "Faro", pausa=0), "enviado")
        self.assertEqual(self.mux.escritos, [("@1", "revisa el plan", True)])

    def test_la_rotacion_espera(self):
        rotacion._poner(self.config, "Faro", fase="limpiar", agente="faro", sesion="s-faro")
        self.nodo.rotar_relevos()
        self.nodo.rotar_relevos()
        self.assertEqual(self.mux.escritos, [])
        self.assertEqual(len(self.anotado), 1, "lo dice una vez")
        self.mux.pantallas["%1"] = QUIETA
        self.nodo.rotar_relevos()
        self.assertEqual(self.mux.escritos, [("@1", "/clear", True)])


class LaBarraDeLaPagina(ConNodo):
    """Lo que la persona escribe en la barra mirando un hilo (`POST /hilos/escribir`), y el ⏎ de repuesto a los 6 s, que con
    un permiso abierto entre medio lo aprobaba (comprobado con Claude Code el 29-dic-2026)."""

    def escribirle(self, *a, **kw):
        return actuar.escribirle(self.nodo.ctx, "Faro", *a, **kw)

    def test_quieto_se_teclea_tal_cual(self):
        self.assertEqual(self.escribirle("/revisar\nel plan").como, "enviado")
        self.assertEqual(self.mux.escritos, [("@1", "/revisar\nel plan", True)])

    def test_con_un_dialogo_queda_en_su_casilla_como_de_la_persona(self):
        for anotado in (True, False):
            with self.subTest(anotado=anotado):
                self.permiso() if anotado else self.atencion(Atencion.TERMINO)
                self.mux.pantallas["%1"] = PERMISO
                r = self.escribirle("no lo borres")
                self.assertEqual((r.como, r.aviso, self.mux.escritos), ("en su casilla", encargos.HAY_UN_DIALOGO, []))
                self.assertEqual({(x["texto"], x["tipo"]) for x in casilla.pendientes(self.config, "Faro")},
                                 {("no lo borres", "persona")})

    def test_el_repuesto_no_contesta_el_que_aparecio_entre_medio(self):
        self.escribirle("espera")
        self.mux.escritos.clear()
        self.mux.pantallas["%1"] = PERMISO
        self.assertEqual((self.escribirle(repuesto=True).como, self.mux.escritos), ("nada", []))
        self.assertEqual(casilla.pendientes(self.config, "Faro"), [], "el texto ya se tecleó: no va dos veces")
        self.mux.pantallas["%1"] = ESCRITO
        self.assertEqual((self.escribirle(repuesto=True).como, self.mux.escritos), ("enviado", [("@1", "", True)]))

    def test_el_repuesto_no_despierta_a_nadie(self):
        self.est.anotar_dormido("Faro", {"desde": self.hace(1).isoformat(), "conversacion": "s-faro"})
        self.assertEqual((self.escribirle(repuesto=True).como, self.mux.escritos), ("nada", []))

    def test_lo_que_no_se_puede(self):
        for codigo, hilo, texto in ((422, "Faro", "  "), (404, "Nadie", "hola")):
            with self.subTest(codigo), self.assertRaises(ErrorDeServicio) as e:
                actuar.escribirle(self.nodo.ctx, hilo, texto)
            self.assertEqual(e.exception.codigo, codigo)
        self.tel.vivo = lambda h: False
        with self.assertRaises(ErrorDeServicio) as e:
            self.escribirle("hola")
        self.assertEqual(e.exception.codigo, 409)


class Red(ConNodo):
    def test_con_el_mod_vivo_que_no_entrega_se_teclea(self):
        self.llega()
        self.con_mod()
        self.atencion(Atencion.TERMINO)
        dichos = self.repasar()
        self.assertEqual(len(dichos), 1)
        for parte in ("«Faro»: 1 mensaje(s) sin entregar hace 10 min", "su mod no lo avisó", "se lo tecleé"):
            self.assertIn(parte, dichos[0])
        self.assertEqual(self.anotado, dichos)
        (hilo, texto, enviar), = self.mux.escritos
        self.assertEqual((hilo, enviar), ("@1", True))
        self.assertTrue(texto.startswith(casilla.AVISO))
        self.assertEqual(self.est.atencion("Faro"), Atencion.TRABAJANDO)

    def test_sin_mod_tambien(self):
        self.llega()
        self.assertIn("el aviso no le llegó", self.repasar()[0])
        self.assertEqual(len(self.mux.escritos), 1)

    def test_antes_de_tiempo_no(self):
        self.atencion(Atencion.TERMINO, 60)
        self.llega(minutos=4)
        self.assertEqual(self.repasar(), [])
        self.assertEqual(len(self.repasar(minutos=2)), 1)

    def test_recien_termino_su_turno(self):
        # el mensaje esperó todo un turno largo: el mod tiene los mismos minutos desde que quedó quieto
        self.llega(minutos=40)
        self.atencion(Atencion.TERMINO, 1)
        self.assertEqual(self.repasar(), [])

    def test_trabajando_no_salvo_que_haya_quedado_pegado(self):
        self.llega(minutos=60)
        self.atencion(Atencion.TRABAJANDO, 20)
        self.assertEqual(self.repasar(), [])
        self.atencion(Atencion.TRABAJANDO, 50)
        self.assertEqual(len(self.repasar()), 1)
        self.assertEqual(len(self.mux.escritos), 1)

    def test_un_turno_largo_de_verdad_lo_dice_su_pantalla(self):
        self.llega(minutos=60)
        self.atencion(Atencion.TRABAJANDO, 50)
        self.mux.pantallas["%1"] = TRABAJANDO
        self.assertIn("trabajando", self.repasar()[0])
        self.assertEqual(self.mux.escritos, [])

    def test_un_aviso_no_despierta(self):
        self.llega(modo="aviso")
        self.atencion(Atencion.TERMINO)
        self.assertEqual(self.repasar(), [])

    def test_con_un_permiso_no_teclea_y_lo_dice_una_vez(self):
        self.llega("m1", 60)
        self.llega("m2", 10)
        self.con_mod()
        self.permiso(minutos=61)
        dicho, = self.repasar()
        for parte in ("2 mensaje(s) sin entregar hace 60 min", "no le tecleo el aviso", "espera a su persona desde las"):
            self.assertIn(parte, dicho)
        self.assertEqual(self.repasar(minutos=1), [])
        self.assertEqual(len(self.repasar(minutos=31)), 1)
        self.assertEqual(self.mux.escritos, [])
        # contestado, y quieto sin que nadie se los entregue: ahora sí, aunque lo de antes sea reciente
        self.mux.pantallas["%1"] = QUIETA
        self.atencion(Atencion.TERMINO)
        self.assertIn("se lo tecleé", self.repasar(minutos=32)[0])

    def test_un_dialogo_que_nadie_anoto_tampoco(self):
        self.llega()
        self.atencion(Atencion.TERMINO)
        self.mux.pantallas["%1"] = PERMISO
        self.assertIn("no muestra la caja", self.repasar()[0])
        self.assertEqual(self.mux.escritos, [])

    def test_lo_que_la_persona_escribe_no_se_manda(self):
        self.llega()
        self.atencion(Atencion.TERMINO)
        self.mux.pantallas["%1"] = ESCRITO
        self.assertIn("texto escrito", self.repasar()[0])
        self.assertEqual(self.mux.escritos, [])

    def test_sin_poder_leer_la_pantalla_no(self):
        self.llega()
        self.mux.pantallas["%1"] = ""
        self.assertIn("no se pudo leer", self.repasar()[0])
        self.assertEqual(self.mux.escritos, [])

    def test_no_insiste_antes_de_tiempo_y_entregado_se_olvida(self):
        self.llega()
        self.atencion(Atencion.TERMINO)
        self.repasar()
        self.atencion(Atencion.TERMINO)  # su turno pasó y el gancho no entregó nada
        self.assertEqual(self.repasar(minutos=6), [])
        self.assertEqual(len(self.repasar(minutos=31)), 1)
        for f in casilla.carpeta(self.config, "Faro").glob("*.json"):
            f.unlink()
        self.assertEqual(self.repasar(minutos=32), [])
        self.assertEqual(self.nodo.repasados, {})

    def test_el_que_duerme_se_despierta(self):
        self.est.anotar_dormido("Faro", {"desde": self.hace(20).isoformat(), "conversacion": "s-faro"})
        self.llega()
        with mock.patch.object(self.nodo, "avisar", return_value="despertado") as avisar:
            self.assertIn("duerme · despertado", self.repasar()[0])
        avisar.assert_called_once()

    def test_cerrado_no(self):
        self.llega()
        self.assertEqual(self.nodo.repasar_casillas({"Faro": {"vivo": False}}, self.ahora), [])


if __name__ == "__main__":
    unittest.main()
