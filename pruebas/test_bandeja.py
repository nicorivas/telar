"""La bandeja de la barra (telar.bandeja): qué hilos esperan a la persona, cuáles trabajan y cuáles están quietos; y que
la lista, la foto de una máquina y quien la lee digan lo mismo. Con el multiplexor falso de test_hilo_unidad."""

from __future__ import annotations

import sys
import unittest
from dataclasses import replace
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_dormir import ESCRITO, PERMISO, QUIETA, FalsoMux  # noqa: E402
from test_hilo_unidad import Unidad  # noqa: E402

from telar import bandeja, despues, espejo  # noqa: E402
from telar import config as mod_config  # noqa: E402
from telar.modelo import Atencion  # noqa: E402
from telar.servicios import espejos  # noqa: E402
from telar.servicios import hilos as servicio  # noqa: E402

DECISION = """---
de: {de}
asunto: ¿De qué color va la puerta?
estado: {estado}
vence: {vence}
---
## Resumen
Falta el color.

## Opciones
- [ ] Verde <!-- id: verde -->
- [ ] Azul <!-- id: azul -->

## Historia
- 2026-11-10 09:30 [creada] {de}
"""


def uno(ademas=(), **h) -> tuple[str, list[str]]:
    d = bandeja.de_uno({"vivo": True, "atencion": "ninguna", **h}, ademas)
    return d["estado"], d["por"]


class DeUno(unittest.TestCase):
    def test_espera(self):
        self.assertEqual(uno(atencion="termino", sin_ver=True), ("espera", ["respuesta"]))
        for clase in ("permiso", "pregunta", "confiar"):
            self.assertEqual(uno(atencion="espera", espera={"clase": clase, "pide": "x"}), ("espera", [clase]))
        self.assertEqual(uno(atencion="espera", espera=None), ("espera", ["espera"]), "sin saber qué pide")
        self.assertEqual(uno(("escrito", "decision")), ("espera", ["decision", "escrito"]))
        self.assertEqual(uno(("decision",), atencion="trabajando"), ("espera", ["decision"]), "esperar gana a trabajar")
        self.assertEqual(uno(atencion="termino", sin_ver=True, dormido={"desde": "x"}), ("espera", ["respuesta"]), "duerme sin verse")

    def test_trabaja(self):
        self.assertEqual(uno(atencion="trabajando"), ("trabaja", []))
        self.assertEqual(uno(operando={"paso": "limpiar"}), ("trabaja", []))

    def test_quieto(self):
        for h in ({}, {"atencion": "termino", "sin_ver": False}, {"dormido": {"desde": "x"}},
                  {"atencion": "trabajando", "vivo": False}, {"atencion": "espera", "vivo": False}):
            self.assertEqual(uno(**h), ("quieto", []), h)
        self.assertEqual(uno(atencion="termino", sin_ver=True, efimero={"por": "x"}), ("quieto", []), "se cierra solo")
        self.assertEqual(uno(("decision",), archivado=True), ("quieto", []))

    def test_fuera_de_linea_solo_vale_una_decision(self):
        for at in ("espera", "trabajando", "termino"):
            self.assertEqual(uno(("escrito",), atencion=at, sin_ver=at == "termino", alcanzable=False), ("quieto", []))
        self.assertEqual(uno(("decision",), atencion="trabajando", alcanzable=False), ("espera", ["decision"]))

    def test_lo_que_llega_por_la_red(self):
        self.assertEqual(bandeja.limpia({"estado": "espera", "por": ["escrito", "<b>", "permiso"], "mas": 1}),
                         {"estado": "espera", "por": ["permiso", "escrito"]})
        for malo in (None, "espera", {"estado": "otro", "por": []}, {"estado": "espera", "por": []},
                     {"estado": "quieto", "por": ["permiso"]}, {"estado": "trabaja"}):
            self.assertIsNone(bandeja.limpia(malo), malo)

    def test_sus_decisiones(self):
        a = {"direccion": "pregunta:a", "titulo": "¿A?", "sobre": "tarea:T1", "vence": "2026-12-30"}
        b = {"direccion": "pregunta:b", "titulo": "¿B?", "sobre": "", "vence": ""}
        c = {"direccion": "pregunta:c", "titulo": "¿C?", "sobre": "", "vence": "2026-12-28"}
        d = bandeja.de_uno({"vivo": True}, ("decision",), [b, a, c, a])
        self.assertEqual([x["direccion"] for x in d["decisiones"]], ["pregunta:c", "pregunta:a", "pregunta:b"],
                         "de la que vence antes a la que no vence, sin repetir")
        self.assertNotIn("decisiones", bandeja.de_uno({"vivo": True, "archivado": True}, ("decision",), [a]), "archivado: no espera")
        self.assertNotIn("decisiones", bandeja.de_uno({"vivo": True}, ("decision",)), "un telar de antes: solo `por`")
        llega = bandeja.limpia({"estado": "espera", "por": ["decision"], "decisiones": [a, {"direccion": "x"}, "<b>", {**b, "titulo": 3}]})
        self.assertEqual(llega, {"estado": "espera", "por": ["decision"], "decisiones": [a]}, "solo las que se leen bien")
        self.assertNotIn("decisiones", bandeja.limpia({"estado": "espera", "por": ["escrito"], "decisiones": [a]}))


class HastaCuando(unittest.TestCase):
    """Uno que ni espera ni trabaja sigue a la vista 30 minutos desde lo último que pasó en él."""

    AHORA = datetime(2026, 12, 30, 12, 0).astimezone()

    def hace(self, minutos: float) -> str:
        return (self.AHORA - timedelta(minutes=minutos)).replace(tzinfo=None).isoformat(timespec="seconds")

    def de(self, tras=1800.0, ademas=(), **h) -> dict:
        return bandeja.de_uno({"vivo": True, "atencion": "termino", "sin_ver": False, **h}, ademas, tras=tras, ahora=self.AHORA)

    def en(self, minutos: float) -> str:
        return (self.AHORA + timedelta(minutes=minutos)).isoformat(timespec="seconds")

    def test_hace_10_minutos_a_la_vista_y_hace_40_no(self):
        self.assertEqual(self.de(atencion_desde=self.hace(10)), {"estado": "quieto", "por": [], "hasta": self.en(20)})
        for min_ in (30, 40):
            self.assertEqual(self.de(atencion_desde=self.hace(min_)), {"estado": "quieto", "por": []}, min_)

    def test_cuenta_lo_ultimo_y_mirarlo_no(self):
        self.assertEqual(self.de(actividad=self.hace(5), atencion_desde=self.hace(50))["hasta"], self.en(25))
        self.assertEqual(self.de(actividad=self.hace(50), atencion_desde=self.hace(5))["hasta"], self.en(25))
        self.assertNotIn("hasta", self.de(atencion_desde=self.hace(40), visto=self.hace(1)))
        for nada in ({}, {"actividad": None, "atencion_desde": ""}, {"actividad": "ayer"}):
            self.assertNotIn("hasta", self.de(**nada), nada)
        self.assertNotIn("hasta", self.de(atencion_desde=self.hace(-180)), "la hora de otra zona, sin decirla: no se inventa")

    def test_en_cero_es_la_regla_de_antes(self):
        self.assertEqual(self.de(tras=0, atencion_desde=self.hace(1)), {"estado": "quieto", "por": []})
        self.assertEqual(mod_config.Hilos().quieto_tras, 1800)
        self.assertEqual(mod_config.desde_dict({"hilos": {"quieto_tras": "10m"}}).hilos.quieto_tras, 600)
        self.assertEqual(mod_config.desde_dict({"hilos": {"quieto_tras": 0}}).hilos.quieto_tras, 0)
        with self.assertRaisesRegex(mod_config.ErrorDeConfig, "hilos.quieto_tras"):
            mod_config.desde_dict({"hilos": {"quieto_tras": "un rato"}})

    def test_va_en_el_que_espera_y_no_en_el_que_trabaja_ni_en_un_archivado(self):
        self.assertEqual(self.de(sin_ver=True, atencion_desde=self.hace(10)), {"estado": "espera", "por": ["respuesta"], "hasta": self.en(20)})
        self.assertNotIn("hasta", self.de(atencion="trabajando", atencion_desde=self.hace(10)))
        self.assertNotIn("hasta", self.de(archivado=True, atencion_desde=self.hace(10)))

    def test_lo_que_llega_por_la_red(self):
        luego = (datetime.now().astimezone() + timedelta(minutes=5)).isoformat(timespec="seconds")
        self.assertEqual(bandeja.limpia({"estado": "quieto", "por": [], "hasta": luego}), {"estado": "quieto", "por": [], "hasta": luego})
        for malo in ("<b>", 3, None, (datetime.now().astimezone() - timedelta(minutes=1)).isoformat()):
            self.assertEqual(bandeja.limpia({"estado": "quieto", "por": [], "hasta": malo}), {"estado": "quieto", "por": []}, malo)


class Escrito(unittest.TestCase):
    def test_en_la_caja(self):
        self.assertTrue(bandeja._escrito(ESCRITO, False))
        for nada in (QUIETA, PERMISO, "", None):
            self.assertFalse(bandeja._escrito(nada, False))

    def test_en_la_ventana_de_uno_que_duerme(self):
        espera = "duerme desde las 12:00\nLo que escribas antes le llega como\nprimer mensaje.\n"
        self.assertFalse(bandeja._escrito(espera, True))
        self.assertTrue(bandeja._escrito(espera + "git merge", True))
        self.assertFalse(bandeja._escrito("otra cosa en la pantalla", True), "no se reconoce: no se inventa")


class EnLasListas(Unidad):
    def setUp(self):
        super().setUp()
        bandeja._LEIDAS.clear()
        self.escribir({"casa/.telar/preguntas.yaml": "version: 1\ncarpetas: [preguntas]\n"})
        self.mux.clientes = lambda: []

    def decision(self, de: str = "hilo:Faro", estado: str = "abierta", dias: int = 3) -> None:
        vence = (datetime.now() + timedelta(days=dias)).date().isoformat()
        self.escribir({"casa/preguntas/puerta.md": DECISION.format(de=de, estado=estado, vence=vence)})
        bandeja._LEIDAS.clear()

    def lista(self) -> dict:
        return {h.nombre: h.bandeja for h in servicio.hilos(self.ctx, con_ficha=False).hilos}

    def test_cada_uno_dice_donde_va(self):
        for n in ("Faro", "Techo", "Molino", "Muelle"):
            self.hilo(n, vivo=True)
        self.est.anotar_atencion("Faro", Atencion.TERMINO)
        self.est.anotar_atencion("Techo", Atencion.TRABAJANDO)
        self.est.anotar_atencion("Molino", Atencion.ESPERA)
        self.est.anotar_espera("Molino", "correr algo", "permiso")
        dice = {n: {k: b[k] for k in ("estado", "por")} for n, b in self.lista().items()}
        self.assertEqual(dice, {"Faro": {"estado": "espera", "por": ["respuesta"]}, "Techo": {"estado": "trabaja", "por": []},
                                "Molino": {"estado": "espera", "por": ["permiso"]}, "Muelle": {"estado": "quieto", "por": []}})

    def test_una_decision_abierta_hasta_que_se_contesta_vence_o_queda_para_despues(self):
        self.hilo("Faro", vivo=True)
        self.decision()
        dice = self.lista()["Faro"]
        self.assertEqual((dice["estado"], dice["por"]), ("espera", ["decision"]))
        [d] = dice["decisiones"]
        self.assertEqual((d["titulo"], d["vence"], d["sobre"]), ("¿De qué color va la puerta?", (datetime.now() + timedelta(days=3)).date().isoformat(), ""))
        self.assertTrue(d["direccion"].startswith("pregunta:"), d)
        for estado, dias in (("respondida", 3), ("abierta", -2)):
            self.decision(estado=estado, dias=dias)
            self.assertEqual(self.lista()["Faro"]["estado"], "quieto", (estado, dias))
        self.decision(de="hilo:Un%20hilo@servidor")
        self.assertEqual(bandeja.con_decision(self.ctx), {"Un hilo"})
        self.decision()
        x = bandeja._abiertas(self.ctx)[0]
        with mock.patch.object(despues, "leer_local", return_value={despues.llave(x.direccion, x.p.version): {}}):
            self.assertEqual(self.lista()["Faro"]["estado"], "quieto", "la dejó para después")

    def test_la_de_un_agente_va_en_su_hilo_de_siempre(self):
        from telar import agentes

        self.decision(de="agente:secretaria")
        with mock.patch.object(agentes, "descubrir", return_value=[SimpleNamespace(clave="secretaria", nombre="Secretaría")]):
            self.assertEqual(bandeja.con_decision(self.ctx), {"Secretaría"})
            self.assertEqual([d["titulo"] for d in bandeja.decisiones(self.ctx)["Secretaría"]], ["¿De qué color va la puerta?"])

    def test_unas_decisiones_que_no_se_leen_no_dejan_sin_lista(self):
        self.hilo("Faro", vivo=True)
        with mock.patch.object(bandeja, "_abiertas", side_effect=OSError):
            self.assertEqual(self.lista()["Faro"]["estado"], "quieto")

    def test_lo_escrito_deja_de_contar_al_pedirle_algo(self):
        self.hilo("Faro", vivo=True)
        ahora = datetime.now().replace(microsecond=0)
        self.est.anotar_escritos({"Faro": ahora - timedelta(minutes=5)})
        self.assertEqual(self.lista()["Faro"]["por"], ["escrito"])
        self.est.anotar_actividad("Faro", ahora)
        self.assertEqual(self.lista()["Faro"]["por"], [])

    def test_lo_anotado_sigue_al_renombrar_y_se_olvida_con_el(self):
        self.est.anotar_escritos({"Faro": datetime(2026, 12, 1)})
        self.est.renombrar("Faro", "Molino")
        self.assertEqual(list(self.est.escritos()), ["Molino"])
        self.est.olvidar("Molino")
        self.assertEqual(self.est.escritos(), {})

    def terminados(self) -> None:
        """Dos que terminaron y ya se vieron: Faro hace 10 minutos y Muelle hace 40."""
        ahora = datetime.now().replace(microsecond=0)
        for n, hace in (("Faro", 10), ("Muelle", 40)):
            self.hilo(n, vivo=True)
            self.est.anotar_atencion(n, Atencion.TERMINO, ahora - timedelta(minutes=hace))
            self.est.anotar_visto(n, ahora)
        self.hasta = (ahora + timedelta(minutes=20)).astimezone().isoformat(timespec="seconds")

    def test_el_que_termino_hace_poco_sigue_a_la_vista(self):
        self.terminados()
        self.assertEqual(self.lista(), {"Faro": {"estado": "quieto", "por": [], "hasta": self.hasta}, "Muelle": {"estado": "quieto", "por": []}})
        config = replace(self.ctx.config, hilos=replace(self.ctx.config.hilos, quieto_tras=0.0))
        with mock.patch.object(self.ctx, "config", config):
            self.assertEqual(self.lista()["Faro"], {"estado": "quieto", "por": []}, "en 0, al tiro")

    def test_y_el_de_otra_maquina_igual(self):
        self.terminados()
        tel = self.tel()
        foto = espejo.validar(espejo.foto(tel, maquina="servidor", esperan=bandeja.de_mas(self.ctx, tel.estado)), "servidor")
        filas = {h["nombre"]: h["bandeja"] for h in foto["hilos"]}
        suya = {"estado": "quieto", "por": [], "hasta": self.hasta}
        self.assertEqual(filas, {"Faro": suya, "Muelle": {"estado": "quieto", "por": []}})
        self.assertEqual(self.leida(bandeja=suya), suya)
        self.assertEqual(self.leida(en_linea=False, atencion="espera", bandeja={**suya, "estado": "espera", "por": ["permiso"]}), suya, "fuera de línea, también")
        # la ventana de aquí que mira allá: lo que dice su foto
        h = {"nombre": "Luz", "vivo": True, "atencion": "ninguna", "remoto": "servidor"}
        with mock.patch.object(espejo, "leer_todos", return_value=[{"nombre": "servidor", "hilos": [{"nombre": "Luz", "bandeja": suya}]}]):
            bandeja.poner(self.ctx, [h], self.est)
        self.assertEqual(h["bandeja"], suya)

    def test_viaja_en_la_foto_y_la_lee_otra_maquina(self):
        self.hilo("Faro", vivo=True)
        self.hilo("Molino", vivo=True)
        self.est.anotar_atencion("Molino", Atencion.TRABAJANDO)
        self.est.anotar_escritos({"Faro": datetime.now()})
        tel = self.tel()
        foto = espejo.foto(tel, maquina="servidor", esperan=bandeja.de_mas(self.ctx, tel.estado))
        limpia = espejo.validar(foto, "servidor")
        filas = {h["nombre"]: h for h in limpia["hilos"]}
        self.assertEqual(filas["Faro"]["bandeja"], {"estado": "espera", "por": ["escrito"]})
        self.assertEqual(filas["Molino"]["bandeja"]["estado"], "trabaja")
        self.assertNotIn("bandeja", espejo.foto(tel, maquina="servidor")["hilos"][0], "sin saberlo, no va")

    def test_sus_decisiones_viajan_en_la_foto(self):
        self.hilo("Faro", vivo=True)
        self.decision()
        tel = self.tel()
        foto = espejo.validar(espejo.foto(tel, maquina="servidor", esperan=bandeja.de_mas(self.ctx, tel.estado)), "servidor")
        dice = {h["nombre"]: h for h in foto["hilos"]}["Faro"]["bandeja"]
        self.assertEqual([d["titulo"] for d in dice["decisiones"]], ["¿De qué color va la puerta?"])

    def leida(self, en_linea=True, **fila) -> dict:
        f = {"nombre": "servidor", "en_linea": en_linea, "hilos": [{"nombre": "Faro", "vivo": True, **fila}]}
        with mock.patch.object(espejo, "leer_todos", return_value=[f]), mock.patch("telar.alcance.al_dia", return_value=True):
            return espejos.ver(self.ctx).espejos[0].hilos[0]["bandeja"]

    def test_de_una_foto(self):
        suya = {"estado": "espera", "por": ["escrito"]}
        self.assertEqual(self.leida(bandeja=suya), suya)
        self.assertEqual(self.leida(atencion="trabajando"), {"estado": "trabaja", "por": []}, "un telar de antes: se calcula")
        self.assertEqual(self.leida(en_linea=False, atencion="espera", bandeja={"estado": "espera", "por": ["permiso"]}),
                         {"estado": "quieto", "por": []}, "fuera de línea")
        self.decision()
        dice = self.leida(bandeja=suya)
        self.assertEqual((dice["estado"], dice["por"]), ("espera", ["decision", "escrito"]), "y las de aquí")
        self.assertEqual([d["titulo"] for d in dice["decisiones"]], ["¿De qué color va la puerta?"])
        self.assertEqual(self.leida(bandeja={"estado": "trabaja", "por": []})["por"], ["decision"])

    def test_la_ventana_de_aqui_de_uno_de_otra_maquina(self):
        h = {"nombre": "Faro", "vivo": True, "atencion": "ninguna", "remoto": "servidor"}
        f = {"nombre": "servidor", "hilos": [{"nombre": "Faro", "bandeja": {"estado": "espera", "por": ["permiso", "escrito"]}}]}
        with mock.patch.object(espejo, "leer_todos", return_value=[f]):
            bandeja.poner(self.ctx, [h], self.est)
        self.assertEqual(h["bandeja"], {"estado": "espera", "por": ["escrito"]}, "lo que solo sabe la otra")
        a = {"direccion": "pregunta:a", "titulo": "¿A?", "sobre": "", "vence": ""}
        f["hilos"][0]["bandeja"] = {"estado": "espera", "por": ["decision"], "decisiones": [a]}
        with mock.patch.object(espejo, "leer_todos", return_value=[f]):
            bandeja.poner(self.ctx, [h], self.est)
        self.assertEqual(h["bandeja"], {"estado": "espera", "por": ["decision"], "decisiones": [a]}, "y las que planteó allá")


class ElNodo(Unidad):
    def setUp(self):
        super().setUp()
        self.falso = FalsoMux(["Faro", "Molino"])
        self.falso.pantallas["%2"] = ESCRITO

    def telar(self, **kw):
        hilos = self.falso.hilos()
        return SimpleNamespace(mux=self.falso, estado=self.est, hilos=hilos, vivo=lambda h: True, ciego="", **kw)

    def mirar(self, cuando=None):
        return bandeja.mirar(self.ctx.config, self.telar(), cuando)

    def test_anota_al_que_tiene_algo_escrito_y_lo_olvida(self):
        antes = datetime(2026, 12, 1, 10)
        self.assertEqual(self.mirar(antes), ["Molino"])
        self.assertEqual(self.mirar(), [], "sigue: conserva desde cuándo")
        self.assertEqual(self.est.escritos(), {"Molino": antes})
        self.est.anotar_actividad("Molino", datetime(2026, 12, 1, 11))
        self.mirar(datetime(2026, 12, 1, 12))
        self.assertEqual(self.est.escritos(), {"Molino": datetime(2026, 12, 1, 12)}, "mandó lo de antes y escribió otra cosa")
        self.falso.pantallas["%2"] = QUIETA
        self.assertEqual(self.mirar(), ["Molino"])
        self.assertEqual(self.est.escritos(), {})

    def test_un_panel_que_no_se_lee_no_cambia_nada(self):
        self.mirar()
        with mock.patch.object(self.falso, "capturar_pane_con_escapes", side_effect=OSError):
            self.assertEqual(self.mirar(), [])
        with mock.patch.object(self.falso, "panes", side_effect=OSError):
            self.assertEqual(self.mirar(), [])
        self.assertEqual(list(self.est.escritos()), ["Molino"])


# la de la que salen ya corre en su archivo
del Unidad

if __name__ == "__main__":
    unittest.main()
