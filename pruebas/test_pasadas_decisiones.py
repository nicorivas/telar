"""Las decisiones que planteó una pasada (telar.pasadas_decisiones): telar encuentra las suyas al agregarla y, al leerla,
trae cómo está cada una ahora; en el registro van solo sus direcciones."""

from __future__ import annotations

import io
import json
import os
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime, timedelta
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

import test_decisiones as td

from telar import agentes, pasadas, pasadas_decisiones
from telar import bus as mod_bus
from telar.decisiones import acciones, vista
from telar.servicios import resultados
from telar.servicios import tipos as st

DIA = "2026-11-18"


class ConPasadas(td.Casa):
    """La casa de las decisiones, con el registro de lo hecho en una carpeta suya."""

    def setUp(self):
        super().setUp()
        self.carpeta = self.raiz.parent / "pulso"
        ruta = self.raiz.parent / "config.toml"
        ruta.write_text(ruta.read_text() + f'[vistas.pulso]\ncarpeta = "{self.carpeta}"\npasadas = "pulso"\n'
                        '[mundos.trabajo]\nareas = ["cliente"]\n[mundos.personal]\nareas = ["casa"]\n')
        from telar.cli import Contexto
        from telar.config import cargar

        self.ctx = Contexto(config=cargar(None))
        p = mock.patch.dict(os.environ)
        p.start()
        self.addCleanup(p.stop)
        os.environ.pop("TELAR_HILO", None)

    def a_las(self, hora: str):
        """La hora con que las decisiones anotan su historia."""
        return mock.patch.object(acciones, "_ahora", lambda: f"{DIA} {hora}")

    def plantear(self, hora: str, asunto: str, de="hilo:Faro", **mas) -> str:
        with self.a_las(hora):
            return self.nueva(asunto=asunto, de=de, vence="2099-01-01", **mas).direccion

    def pasada(self, **mas) -> dict:
        return {"id": f"{DIA}T13:00", "termino": f"{DIA}T13:12", "modo": "dia", "fuentes": [],
                "tareas": {"nuevas": [], "avanzadas": [], "cerradas": []}, "borradores": [], **mas}

    def agregar(self, p: dict, **k) -> resultados.Agregadas:
        a = resultados.agregar(self.ctx, "pulso", [p], **k)
        self.assertTrue(a.ok, a.errores or a.error)
        return a

    def en_disco(self) -> dict:
        return json.loads((self.carpeta / f"{DIA}.json").read_text())["pasadas"][-1]

    def leida(self) -> dict:
        r = resultados.del_dia(self.ctx, "pulso", DIA)
        self.assertTrue(r.ok, r.error)
        return r.pasadas[0]


class CualesPlanteo(ConPasadas):
    def test_las_del_hilo_que_la_corre_mientras_corria_y_en_su_orden(self):
        segunda = self.plantear("13:12", "¿Sale el martes?")
        primera = self.plantear("13:00", "¿Con qué precio?")
        self.plantear("12:59", "la de antes de empezar")
        self.plantear("13:13", "la de después de terminar")
        self.plantear("13:05", "la de otro hilo", de="hilo:Faro dos")
        with self.hilo("Faro"):
            self.agregar(self.pasada())
        self.assertEqual(self.en_disco()["decisiones"], [primera, segunda], "en el registro, solo las direcciones")
        self.assertEqual(self.en_disco()["quien"], "hilo:Faro", "y quién la corrió: a quien se le pide deshacer algo")

    def test_el_agente_y_su_hilo_son_el_mismo_y_volver_a_plantear_tambien_es_plantear(self):
        a = agentes.Agente(clave="mesa", nombre="Mesa", carpeta=self.raiz, hilos=("Mesa",))
        vieja = self.plantear("09:00", "¿Seguimos?", de="agente:mesa")
        del_agente = self.plantear("13:04", "¿Con qué precio?", de="agente:mesa")
        del_hilo = self.plantear("13:05", "¿Sale el martes?", de="hilo:Mesa")
        with mock.patch.object(agentes, "descubrir", lambda *a_, **k: [a]):
            with self.a_las("13:07"):
                acciones.replantear(self.ctx, self.leer(vieja.removeprefix("pregunta:")), vence="2099-02-01", por="hilo:Mesa")
            with self.hilo("Mesa"):
                self.agregar(self.pasada())
        self.assertEqual(self.en_disco()["quien"], "agente:mesa")
        self.assertEqual(self.en_disco()["decisiones"], [del_agente, del_hilo, vieja])

    def test_las_declaradas_van_primero_y_no_se_repiten(self):
        una = self.plantear("13:04", "¿Con qué precio?")
        otra = self.plantear("11:00", "la que encargó otro", de="hilo:Vigía")
        with self.hilo("Faro"):
            self.agregar(self.pasada(decisiones=[otra, una]))
        self.assertEqual(self.en_disco()["decisiones"], [otra, una])

    def test_fuera_de_un_hilo_en_seco_o_importada_queda_como_vino(self):
        self.plantear("13:04", "¿Con qué precio?")
        self.agregar(self.pasada())
        self.assertNotIn("decisiones", self.en_disco())
        self.assertNotIn("quien", self.en_disco())
        with self.hilo("Faro"):
            self.agregar(self.pasada(id=f"{DIA}T13:01", seco=True))
            self.assertNotIn("decisiones", self.en_disco())
            self.agregar(self.pasada(id=f"{DIA}T13:02"), saltar_repetidas=True)
            self.assertNotIn("quien", self.en_disco())

    def test_una_que_no_sirve_se_rechaza(self):
        with self.hilo("Faro"):
            for mala in ("no soy una pasada", {"id": f"{DIA}T13:00"}, self.pasada(decisiones="x"), self.pasada(termino="tarde")):
                self.assertFalse(resultados.agregar(self.ctx, "pulso", [mala]).ok, mala)
        self.assertFalse(self.carpeta.exists())

    def test_si_no_se_pueden_leer_las_decisiones_la_pasada_entra_con_las_que_declaro(self):
        with self.hilo("Faro"), mock.patch.object(vista, "todas", side_effect=OSError("disco")):
            self.agregar(self.pasada(decisiones=["pregunta:casa/x"]))
            self.assertEqual(self.leida()["decisiones"], [{"id": "pregunta:casa/x", "mundo": ""}])


class ComoEstanAhora(ConPasadas):
    def suya(self, direccion: str) -> vista.Leida:
        return self.leer(direccion.removeprefix("pregunta:"))

    def test_abierta_trae_lo_de_su_linea_y_contestada_o_retirada_como_se_cerro(self):
        una, otra = self.plantear("13:04", "¿Con qué precio?"), self.plantear("13:05", "¿Sale el martes?")
        with self.hilo("Faro"):
            self.agregar(self.pasada())
        a, b = self.leida()["decisiones"]
        self.assertEqual((a["id"], a["titulo"], a["tarea"], a["tarea_titulo"], a["vence"], a["espera"], a["de"]),
                         (una, "¿Con qué precio?", self.tarea, "Mandar la propuesta", "2099-01-01", True, "hilo:Faro"))
        self.assertEqual([m["id"] for m in a["motivos"]], ["terceros", "compromiso"])
        self.assertNotIn("cierre", a)
        self.assertNotIn("cosa", a, "lo que se dice de una decisión se le dice a ella")
        self.assertTrue(b["espera"])
        self.assertEqual(a["urgencia"], "media", "la de fábrica: su círculo en la línea")
        en_disco = (self.carpeta / f"{DIA}.json").read_text()

        acciones.contestar(self.ctx, self.suya(una), "alto", por="ana")
        acciones.retirar(self.ctx, self.suya(otra), "ya no aplica", por="hilo:Faro")
        a, b = self.leida()["decisiones"]
        self.assertEqual((a["espera"], a["cierre"]["como"], a["cierre"]["de_ella"], a["cierre"]["dicho"]), (False, "contestada", True, "El de lista"))
        self.assertEqual((b["espera"], b["cierre"]["como"], b["cierre"]["por"], b["cierre"]["dicho"]), (False, "retirada", "hilo:Faro", "ya no aplica"))
        self.assertEqual((self.carpeta / f"{DIA}.json").read_text(), en_disco, "el registro no cambia")

    def test_vencida_y_la_de_una_tarea_cerrada_ya_no_esperan(self):
        una = self.plantear("13:04", "¿Con qué precio?")
        with self.hilo("Faro"):
            self.agregar(self.pasada())
        with mock.patch.object(pasadas_decisiones, "_tareas", return_value={self.tarea: ("Mandar la propuesta", "hecha")}):
            c = pasadas_decisiones.leer(self.ctx, {una})[una]
        self.assertEqual((c["espera"], c["cierre"]["como"], c["cierre"]["dicho"]), (False, "retirada", f"se cerró {self.tarea}"))
        x = self.suya(una)
        self.assertIn("vence: 2099-01-01", x.p.texto)
        x.p.ruta.write_text(x.p.texto.replace("vence: 2099-01-01", "vence: 2026-11-19"))
        c = self.leida()["decisiones"][0]
        self.assertEqual((c["espera"], c["cierre"]["como"]), (False, "vencida"))

    def test_la_que_no_esta_queda_con_su_direccion(self):
        self.agregar(self.pasada(decisiones=["pregunta:otra-casa/x"]))
        self.assertEqual(self.leida()["decisiones"], [{"id": "pregunta:otra-casa/x", "mundo": ""}])

    def test_es_del_mundo_de_su_tarea_y_cuenta_como_un_cambio(self):
        t = st.crear(self.ctx, {"titulo": "Regar", "dueno": "Faro", "area": "casa"})
        suya = self.plantear("13:04", "¿Con qué precio?", sobre=f"tarea:{t.id}")
        with self.hilo("Faro"):
            self.agregar(self.pasada())
        r = resultados.sin_ver(self.ctx, "pulso")
        self.assertEqual((r.con_cambios, r.por_mundo), (1, {"trabajo": 0, "personal": 1}))
        p = r.pasadas[0]
        self.assertEqual((p["mundos_cambios"], p["decisiones"][0]["mundo"]), (["personal"], "personal"))
        self.assertEqual(pasadas.para_mundo(p, "trabajo")["decisiones"], [])
        self.assertEqual([d["id"] for d in pasadas.para_mundo(p, "personal")["decisiones"]], [suya])
        self.assertTrue(pasadas.hay_cambios(p))
        self.assertIsNone(pasadas.cosa_de(p, "decisiones[0]"))

    def test_lo_que_contesto_en_esta_maquina_se_ve_aunque_alla_no_haya_llegado(self):
        una = self.plantear("13:04", "¿Con qué precio?")
        with self.hilo("Faro"):
            self.agregar(self.pasada())
        alla = {"ok": True, "clave": "pulso", "pasadas": [self.leida(), {"id": f"{DIA}T12:00"}]}
        acciones.contestar(self.ctx, self.suya(una), "alto", por="ana")
        with mock.patch.object(pasadas, "_alla", return_value="puerto"), mock.patch.object(mod_bus, "pedir", return_value=alla):
            for r in (pasadas.sin_ver(self.ctx.config, "pulso", ctx=self.ctx), pasadas.del_dia(self.ctx.config, "pulso", ctx=self.ctx)):
                d = r["pasadas"][0]["decisiones"][0]
                self.assertEqual((d["cierre"]["como"], d["mundo"], r["desde"]), ("contestada", "", "puerto"))
        # y al revés: lo de allá, si tiene más historia que lo de aquí, queda
        mas = {**alla["pasadas"][0]["decisiones"][0], "pasos": 99, "titulo": "la de allá"}
        r = pasadas_decisiones.resolver(self.ctx, [{"id": "x", "decisiones": [mas]}])
        self.assertEqual(r[0]["decisiones"], [mas])

    def test_la_orden_las_nombra_y_calla_la_prosa(self):
        from telar.cli import main

        una, otra = self.plantear("13:04", "¿Con qué precio?"), self.plantear("13:05", "¿Sale el martes?")
        with self.hilo("Faro"):
            self.agregar(self.pasada(resumen="la prosa de antes"))
        acciones.contestar(self.ctx, self.suya(otra), "alto", por="ana")
        with redirect_stdout(io.StringIO()) as s, redirect_stderr(io.StringIO()):
            self.assertEqual(main(["vista", "pulso", "--sin-ver"]), 0)
        self.assertIn("1 por decidir · 1 decisión que ya no espera", s.getvalue())
        self.assertIn(f"{una}  ¿Con qué precio?", s.getvalue())
        self.assertNotIn("la prosa de antes", s.getvalue())


class LaHora(Prueba):
    def test_al_minuto_y_en_la_de_esta_maquina(self):
        local = datetime(2026, 11, 18, 13, 4)
        self.assertEqual(pasadas_decisiones._minuto("2026-11-18T13:04:59.120"), local)
        self.assertEqual(pasadas_decisiones._minuto(local.astimezone().isoformat()), local)
        self.assertEqual(pasadas_decisiones._minuto((local.astimezone() + timedelta(seconds=30)).isoformat()), local)
        self.assertIsNone(pasadas_decisiones._minuto("ayer"))


if __name__ == "__main__":
    unittest.main()
