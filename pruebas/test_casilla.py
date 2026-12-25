"""La casilla local de un hilo: dejar sin duplicar, entregar por los ganchos, marcar entregado."""

from __future__ import annotations

import json
import tempfile
from pathlib import Path
from types import SimpleNamespace

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import cadenas
from telar import casilla as m


class LaCasilla(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.config = SimpleNamespace(estado=Path(self.tmp.name))

    def test_el_mod_vive_mientras_toca_su_senal(self):
        import time

        self.assertFalse(m.mod_vivo(self.config, "Faro"))
        d = m.carpeta(self.config, "Faro")
        d.mkdir(parents=True)
        (d / m.MOD).write_text("1")
        self.assertTrue(m.mod_vivo(self.config, "Faro"))
        self.assertFalse(m.mod_vivo(self.config, "Faro", ahora=time.time() + m.MOD_VIVO + 1))

    def test_un_mismo_id_no_se_duplica_ni_despues_de_entregado(self):
        self.assertTrue(m.dejar(self.config, "Faro", {"id": "a1", "texto": "hola"}))
        self.assertFalse(m.dejar(self.config, "Faro", {"id": "a1", "texto": "hola"}))
        m.para_gancho(self.config, "Faro", "Stop")
        self.assertFalse(m.dejar(self.config, "Faro", {"id": "a1", "texto": "hola"}))

    def test_stop_no_deja_parar_y_entrega_entero(self):
        largo = "comienzo " + "x" * 5000 + " final"
        m.dejar(self.config, "Faro", {"id": "a1", "de": "Secretaría", "texto": largo, "tipo": "encargo"})
        salida = json.loads(m.para_gancho(self.config, "Faro", "Stop"))
        self.assertEqual(salida["decision"], "block")
        self.assertIn("[encargo de Secretaría", salida["reason"])
        self.assertIn("comienzo", salida["reason"])
        self.assertIn(" final", salida["reason"])
        self.assertEqual(m.para_gancho(self.config, "Faro", "Stop"), "")  # ya entró

    def test_user_prompt_submit_lo_agrega_como_contexto(self):
        m.dejar(self.config, "Faro", {"id": "a1", "texto": "canción"})
        salida = json.loads(m.para_gancho(self.config, "Faro", "UserPromptSubmit"))
        self.assertEqual(salida["hookSpecificOutput"]["hookEventName"], "UserPromptSubmit")
        self.assertIn("canción", salida["hookSpecificOutput"]["additionalContext"])

    def test_lo_que_no_cabe_queda_para_el_turno_siguiente(self):
        for i in range(3):
            m.dejar(self.config, "Faro", {"id": f"a{i}", "texto": "y" * (m.MAX_ENTREGA // 2)})
        m.para_gancho(self.config, "Faro", "Stop")
        self.assertEqual(len(m.pendientes(self.config, "Faro")), 2)

    def test_sin_pendientes_no_imprime_nada(self):
        self.assertEqual(m.para_gancho(self.config, "Nadie", "Stop"), "")


class LaCadena(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.config = SimpleNamespace(estado=Path(self.tmp.name))

    def llega(self):
        m.dejar(self.config, "Faro", {"id": "a", "de": "Secretaría", "texto": "x", "saltos": 3, "persona": "ana",
                                      "cadena": {"id": "c1", "empezo": "Secretaría", "desde": "2026-10-22T10:00:00", "n": 3}})
        m.para_gancho(self.config, "Faro", "Stop", persona="ana")

    def cadena(self):
        c = cadenas.siguiente(self.config, "Faro", "Molino")
        return c["n"], c["empezo"]

    def test_entregar_anota_la_cadena_y_hablar_la_persona_la_corta(self):
        self.llega()
        self.assertEqual(self.cadena(), (4, "Secretaría"))
        m.para_gancho(self.config, "Faro", "UserPromptSubmit", prompt="sigue con lo tuyo", persona="ana")
        self.assertEqual(self.cadena(), (1, "Faro"))

    def test_el_aviso_no_corta_la_cadena(self):
        self.llega()
        m.para_gancho(self.config, "Faro", "UserPromptSubmit", prompt=m.AVISO, persona="ana")
        self.assertEqual(self.cadena(), (4, "Secretaría"))

    def test_un_colega_se_atiende_y_otra_persona_no(self):
        texto, _ = m.como_texto([{"id": "a", "de": "Secretaría", "texto": "x", "persona": "ana"}], "ana")
        self.assertIn("colega", texto)
        self.assertNotIn("otra persona:", texto)
        texto, _ = m.como_texto([{"id": "b", "de": "Faro", "texto": "x", "persona": "berta"}], "ana")
        self.assertIn("otra persona: berta", texto)
        self.assertIn("espera", texto)


class ElAviso(Prueba):
    def test_el_aviso_dice_que_llego_en_una_linea_limpia(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        cfg = SimpleNamespace(estado=Path(tmp.name))
        self.assertEqual(m.aviso(cfg, "Faro"), m.AVISO)
        m.dejar(cfg, "Faro", {"id": "a", "de": "ana@laptop", "tipo": "encargo", "texto": "/correo\\nmás $HOME `x`"})
        linea = m.aviso(cfg, "Faro")
        self.assertTrue(linea.startswith(m.AVISO))
        self.assertIn("encargo de ana@laptop: /correo", linea)
        self.assertNotIn("\\n", linea)
        self.assertNotIn("$", linea)
        self.assertNotIn("`", linea)
