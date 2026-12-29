"""Las pasadas de un ciclo nocturno (`pasadas = "ciclo"`, telar.pasadas): la validación de las tareas y las fuentes que
fallaron son su noticia; el mundo de cada hallazgo y cada casilla; y dos vistas con pasadas a la vez, cada una por su lado."""

from __future__ import annotations

import copy
import io
import json
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import HAY_FASTAPI, Prueba  # noqa: E402  (pone src/ en el camino)

from telar import config as mod_config
from telar import pasadas
from telar.ordenes import vista


def noche(id_="2026-12-26T03:10", **cambios) -> dict:
    """La que entrega el ciclo: sin nada hecho, con la validación de las tareas."""
    p = {
        "id": id_, "termino": id_[:11] + "03:40", "modo": "noche", "decisiones": [], "hechos": [],
        "fuentes": [{"fuente": "tareas", "llegaron": 1, "archivados": 0, "error": "", "nota": "18.8s", "mundo": "trabajo"},
                    {"fuente": "validacion-tareas", "llegaron": 5, "archivados": 0, "error": "", "nota": "3 hallazgos, 2 casillas sin tarea",
                     "mundo": "trabajo"}],
        "tareas": {"nuevas": [], "avanzadas": [], "cerradas": []}, "borradores": [], "seco": True,
        "validacion_tareas": {
            "hallazgos": [{"archivo": "proyectos/faro/tareas/far-0a35.md", "id": "far-0a35", "comprobacion": 1, "motivo": "no dice `cierra_cuando`"},
                          {"archivo": "casa/huerto/README.md", "id": "hue-1b2c", "comprobacion": 5, "motivo": "línea 9: el índice nombra hue-1b2c, que no existe"},
                          {"archivo": "otra/parte/tareas/notas.md", "id": "", "comprobacion": 1, "motivo": "no se llama como una tarea"}],
            "casillas": [{"carpeta": "proyectos/molino", "archivo": "proyectos/molino/README.md", "linea": 12, "texto": "Pedir el presupuesto"},
                         {"carpeta": "casa/vivero", "archivo": "casa/vivero/README.md", "linea": 3, "texto": "Regar"}]},
    }
    p.update(cambios)
    return p


def quieta(id_="2026-12-26T03:10", **cambios) -> dict:
    return noche(id_, validacion_tareas={"hallazgos": [], "casillas": []}, **cambios)


class ElEsquema(Prueba):
    def test_la_del_ciclo_entra_con_y_sin_validacion_y_con_una_fuente_que_fallo(self):
        self.assertEqual(pasadas.validar("ciclo", noche()), [])
        sin = noche()
        del sin["validacion_tareas"], sin["seco"]
        sin["fuentes"][1]["error"] = "se cortó"
        self.assertEqual(pasadas.validar("ciclo", sin), [])
        # también donde solo se pide el de pulso: lo que no nombra pasa
        self.assertEqual(pasadas.validar("pulso", noche()), [])

    def test_lo_que_nombra_se_revisa_y_dice_donde(self):
        p = noche()
        v = p["validacion_tareas"]
        del v["hallazgos"][0]["motivo"], v["hallazgos"][1]["id"]
        v["hallazgos"][2]["comprobacion"] = "1"
        v["casillas"][0]["linea"] = 0
        v["casillas"][1] = "Regar"
        self.assertEqual(pasadas.validar("ciclo", p), [
            "validacion_tareas.hallazgos[0].motivo: falta", "validacion_tareas.hallazgos[1].id: falta",
            "validacion_tareas.hallazgos[2].comprobacion: se esperaba un número entero, llegó un texto",
            "validacion_tareas.casillas[0].linea: desde 1; llegó 0", "validacion_tareas.casillas[1]: se esperaba un objeto, llegó un texto"])
        self.assertEqual(pasadas.validar("ciclo", noche(validacion_tareas={"hallazgos": []})),
                         ["validacion_tareas.casillas: falta (una lista, aunque esté vacía)"])
        self.assertEqual(pasadas.validar("ciclo", noche(validacion_tareas=[])), ["validacion_tareas: se esperaba un objeto, llegó una lista"])
        # lo de pulso, igual de estricto; una cosa suelta no es de un ciclo
        self.assertEqual(pasadas.validar("ciclo", noche(modo="tarde")), ["modo: dia | noche; llegó 'tarde'"])
        self.assertIn("telar hecho", pasadas.validar("ciclo", {"modo": "suelto", "quien": "hilo:Faro", "hechos": []})[0])


class ConDosVistas(Prueba):
    def setUp(self):
        super().setUp()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz = Path(tmp.name)
        (self.raiz / "tareas").mkdir()
        (self.raiz / "tareas" / "T1.md").write_text("---\ntitulo: una\nmundo: personal\n---\n", encoding="utf-8")
        self.cfg = self.config()

    def config(self, mundos=True):
        return mod_config.Config(
            raiz=self.raiz, estado=self.raiz / "estado",
            # la del ciclo va primero: ni así es el registro de lo hecho
            resultados=(mod_config.Resultado(clave="ciclo", nombre="ciclo nocturno", carpeta=str(self.raiz / "ciclo"), pasadas="ciclo"),
                        mod_config.Resultado(clave="pulso", carpeta=str(self.raiz / "pulso"), pasadas="pulso")),
            mundos=(mod_config.Mundo(nombre="trabajo", rutas=("proyectos/",)), mod_config.Mundo(nombre="personal", rutas=("casa/",))) if mundos else (),
            tipos=(mod_config.Tipo(clave="tarea", carpeta=str(self.raiz / "tareas")),))

    def sin_ver(self, clave="ciclo", cfg=None) -> dict:
        return pasadas.sin_ver_local(cfg or self.cfg, clave)

    def agregar(self, *ps, clave="ciclo") -> dict:
        r = pasadas.agregar_local(self.cfg, clave, list(ps))
        self.assertTrue(r["ok"], r)
        return r


class DosALaVez(ConDosVistas):
    def test_cada_una_se_agrega_se_lee_y_se_marca_por_su_lado(self):
        self.agregar(noche())
        self.agregar(noche("2026-12-26T09:00", modo="dia"), clave="pulso")
        self.assertEqual([p["id"] for p in self.sin_ver()["pasadas"]], ["2026-12-26T03:10"])
        self.assertEqual((self.sin_ver()["esquema"], self.sin_ver()["nombre"]), ("ciclo", "ciclo nocturno"))
        self.assertTrue(pasadas.marcar_visto_local(self.cfg, "ciclo")["movio"])
        self.assertEqual((self.sin_ver()["total"], self.sin_ver("pulso")["total"]), (0, 1))
        self.assertEqual(pasadas.visto_local(self.cfg, "pulso"), {})
        self.assertEqual(len(pasadas.del_dia_local(self.cfg, "ciclo")["pasadas"]), 1, "ya vista, sigue en su día")

    def test_la_del_ciclo_nunca_es_el_registro_de_lo_hecho(self):
        self.assertEqual(pasadas.registro(self.cfg), "pulso")

    def test_las_casillas_por_carpeta_como_las_da_la_orden_quedan_una_por_una(self):
        p = noche()
        v = p["validacion_tareas"]
        v["casillas"] = [{"carpeta": "proyectos/molino", "cuantas": 2, "lista": [
            {"archivo": "proyectos/molino/README.md", "linea": 12, "texto": "Pedir"}, {"archivo": "proyectos/molino/HANDOFF.md", "linea": 1, "texto": "Medir"}]}]
        antes = copy.deepcopy(p)
        self.agregar(p)
        self.assertEqual(p, antes)
        casillas = pasadas.del_dia_local(self.cfg, "ciclo")["pasadas"][0]["validacion_tareas"]["casillas"]
        self.assertEqual([(c["carpeta"], c["archivo"], c["linea"]) for c in casillas],
                         [("proyectos/molino", "proyectos/molino/README.md", 12), ("proyectos/molino", "proyectos/molino/HANDOFF.md", 1)])
        v["casillas"][0]["lista"][1]["linea"] = "x"
        self.assertEqual(pasadas.validar("ciclo", p), ["validacion_tareas.casillas[0].lista[1].linea: se esperaba un número entero, llegó un texto"])


class ElMundo(ConDosVistas):
    def ver(self, mundo: str) -> dict:
        return pasadas.para_mundo(self.sin_ver()["pasadas"][0], mundo)

    def test_cada_cosa_es_del_mundo_de_su_tarea_el_de_su_archivo_o_el_de_su_fuente(self):
        p = noche()
        # el archivo está en una carpeta de trabajo, y la tarea dice que es personal
        p["validacion_tareas"]["hallazgos"].append({"archivo": "proyectos/faro/tareas/T1.md", "id": "T1", "comprobacion": 1, "motivo": "x"})
        self.agregar(p)
        r = self.sin_ver()
        v = r["pasadas"][0]
        self.assertEqual([h["mundo"] for h in v["validacion_tareas"]["hallazgos"]], ["trabajo", "personal", "trabajo", "personal"])
        self.assertEqual([c["mundo"] for c in v["validacion_tareas"]["casillas"]], ["trabajo", "personal"])
        self.assertEqual((v["mundos_cambios"], v["sin_ver_en"], v["esquema"]), (["trabajo", "personal"], ["trabajo", "personal"], "ciclo"))
        self.assertEqual((r["con_cambios"], r["por_mundo"]), (1, {"trabajo": 1, "personal": 1}))
        self.assertNotIn("cosa", v["validacion_tareas"]["hallazgos"][0], "no se deshace ni se comenta ahí")
        self.assertIsNone(pasadas.cosa_de(v, "validacion_tareas.hallazgos[0]"))

    def test_con_un_mundo_puesto_lo_del_otro_ni_se_ve_ni_se_cuenta(self):
        self.agregar(noche())
        v = self.ver("personal")
        self.assertEqual((len(v["validacion_tareas"]["hallazgos"]), len(v["validacion_tareas"]["casillas"]), v["fuentes"]), (1, 1, []))
        self.assertNotIn("proyectos/", json.dumps(v))
        v = self.ver("trabajo")
        self.assertEqual((v["fuentes"][1]["llegaron"], v["fuentes"][1]["nota"]), (3, ""), "la fuente contaba también lo personal")
        self.assertNotIn("casa/", json.dumps(v))
        self.assertEqual(self.ver("")["fuentes"][1]["llegaron"], 5)

    def test_se_marca_vista_por_mundo(self):
        self.agregar(noche())
        pasadas.marcar_visto_local(self.cfg, "ciclo", mundo="trabajo")
        r = self.sin_ver()
        self.assertEqual((r["pasadas"][0]["sin_ver_en"], r["por_mundo"]), (["personal"], {"trabajo": 0, "personal": 1}))
        self.assertEqual(self.ver("")["validacion_tareas"]["casillas"][0]["archivo"], "casa/vivero/README.md")

    def test_una_fuente_que_fallo_es_novedad_en_un_ciclo_y_no_en_pulso(self):
        p = quieta()
        p["fuentes"][0]["error"] = "se cortó"
        self.agregar(p)
        self.agregar(p, clave="pulso")
        self.assertEqual((self.sin_ver()["con_cambios"], self.sin_ver()["por_mundo"]), (1, {"trabajo": 1, "personal": 0}))
        self.assertTrue(pasadas.hay_cambios(self.sin_ver()["pasadas"][0]))
        self.assertEqual(self.sin_ver("pulso")["con_cambios"], 0)

    def test_un_ciclo_sin_nada_de_un_mundo_no_tiene_ultima_ahi_aunque_se_haya_visto(self):
        limpia = quieta()
        self.agregar(limpia)
        self.assertEqual(self.sin_ver()["con_cambios"], 0)
        self.assertEqual(self.sin_ver()["pasadas"][0]["sin_ver_en"], ["trabajo"], "una noche limpia es del mundo de sus fuentes")
        pasadas.marcar_visto_local(self.cfg, "ciclo")
        self.assertEqual(self.sin_ver()["ultimas"], {"": limpia["id"], "trabajo": limpia["id"]})
        self.assertNotIn("ultimas", self.sin_ver("pulso"))

    def test_sin_mundos_todo_es_sin_clasificar(self):
        self.agregar(noche())
        r = self.sin_ver(cfg=self.config(mundos=False))
        self.assertEqual((r["con_cambios"], r["pasadas"][0]["sin_ver_en"], r["ultimas"]), (1, [""], {"": "2026-12-26T03:10"}))


class LaOrden(ConDosVistas):
    def correr(self, *argv, entrada="") -> tuple[int, str, str]:
        salida, errores = io.StringIO(), io.StringIO()
        with redirect_stdout(salida), redirect_stderr(errores), mock.patch("sys.stdin", io.StringIO(entrada)):
            codigo = vista.main(list(argv), SimpleNamespace(config=self.cfg))
        return codigo, salida.getvalue(), errores.getvalue()

    def test_agregar_como_la_entrega_el_ciclo_y_leerla(self):
        codigo, salida, errores = self.correr("ciclo", "--agregar", "--json", entrada=json.dumps(noche()))
        self.assertEqual((codigo, json.loads(salida)["agregadas"]), (0, ["2026-12-26T03:10"]), errores)
        r = json.loads(self.correr("ciclo", "--sin-ver", "--json")[1])
        self.assertEqual((r["esquema"], r["ultimas"][""], len(r["pasadas"][0]["validacion_tareas"]["hallazgos"])), ("ciclo", "2026-12-26T03:10", 3))
        self.assertIn("3 hallazgos · 2 casillas sin tarea", self.correr("ciclo", "--sin-ver")[1])
        self.assertIn("1 hallazgo · 1 casilla sin tarea", self.correr("ciclo", "--sin-ver", "--mundo", "personal")[1])

    @unittest.skipUnless(HAY_FASTAPI, "sin fastapi")
    def test_la_api_dice_lo_mismo_y_la_pagina_sabe_que_es_un_ciclo(self):
        from fastapi.testclient import TestClient

        from telar import api
        from telar.servicios import config as sc

        self.agregar(noche())
        p = mock.patch.object(api, "_refrescar", mock.AsyncMock())
        p.start()
        self.addCleanup(p.stop)
        api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=self.cfg)
        self.addCleanup(api.app.dependency_overrides.clear)
        c = TestClient(api.app)
        self.assertEqual(c.get("/resultados/ciclo/visto").json(), json.loads(self.correr("ciclo", "--sin-ver", "--json")[1]))
        self.assertTrue(c.post("/resultados/ciclo/visto", json={"id": "2026-12-26T03:10"}).json()["movio"])
        self.assertEqual(c.get("/resultados/ciclo/visto").json()["total"], 0)
        self.assertEqual([(r["clave"], r["nombre"], r["pasadas"]) for r in sc.resuelta(SimpleNamespace(config=self.cfg)).resultados],
                         [("ciclo", "ciclo nocturno", "ciclo"), ("pulso", "pulso", "pulso")])


if __name__ == "__main__":
    unittest.main()
