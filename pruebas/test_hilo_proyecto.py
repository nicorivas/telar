"""De qué unidad es cada hilo y cuáles van sin proyecto (telar.hilo_proyecto): en la lista, en la foto y en doctor. Con el
multiplexor falso y el repositorio de juguete de test_hilo_unidad."""

from __future__ import annotations

import contextlib
import dataclasses
import io
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_hilo_unidad import FARO, Unidad  # noqa: E402

from telar import config as mod_config  # noqa: E402
from telar import efimeros, espejo, hilo_proyecto  # noqa: E402
from telar.ordenes import doctor, hilos  # noqa: E402

IDEA = f"{FARO}/backlog/I01.md"


class HiloProyecto(Unidad):
    def setUp(self):
        super().setUp()
        hilo_proyecto._UNIDADES.clear()
        self.escribir({"casa/docs/nota.md": "Una nota.\n", f"casa/{FARO}/planos/a.md": "Un plano.\n"})
        self.mux.clientes = lambda: []

    def suelto(self, nombre: str, padre: str = "") -> None:
        self.mux.ventanas[f"@{len(self.mux.ventanas) + 1}"] = nombre
        if padre:
            self.est.colgar(nombre, padre)

    def de(self, nombre: str) -> tuple[str, bool]:
        d = hilo_proyecto.de_todos(self.ctx, self.tel())[nombre]
        return (d["proyecto"] or {}).get("ruta", ""), d["sin_proyecto"]

    def salida(self, *argv: str) -> str:
        s = io.StringIO()
        with contextlib.redirect_stdout(s):
            self.assertEqual(hilos.main(list(argv), self.ctx), 0)
        return s.getvalue()

    def test_el_de_la_unidad_sus_hijos_y_uno_de_adentro(self):
        self.hilo("Faro", vivo=True)
        self.suelto("Techo", "Faro")
        self.suelto("Teja", "Techo")
        self.hilo("Planos", vivo=True, ruta=f"{FARO}/planos")
        for n in ("Faro", "Techo", "Teja", "Planos"):
            self.assertEqual(self.de(n), (FARO, False), n)
        p = hilo_proyecto.de_todos(self.ctx, self.tel())["Techo"]["proyecto"]
        self.assertEqual((p["tipo"], p["icono"]), ("proyecto", "tabla"))
        self.assertTrue(p["nombre"])

    def test_el_padre_archivado_tambien_dice_de_que_es(self):
        self.hilo("Faro", archivado=True)
        self.suelto("Techo", "Faro")
        self.assertEqual(self.de("Techo"), (FARO, False))

    def test_el_de_una_idea(self):
        self.escribir({"casa/.telar/productos.yaml": "productos:\n  arquetipo: proyecto\n  nombre: obras\n",
                       f"casa/{IDEA}": "---\ntitulo: Lámpara nueva\nestado: idea\n---\nMás luz.\n"})
        self.hilo("Lámpara", vivo=True, ruta=IDEA)
        p = hilo_proyecto.de_todos(self.ctx, self.tel())["Lámpara"]["proyecto"]
        self.assertEqual((p["ruta"], p["nombre"], p["tipo"]), (IDEA, "Lámpara nueva", "idea"))

    def test_sueltos_el_sin_carpeta_el_de_otra_carpeta_y_su_hijo(self):
        self.suelto("Nada")
        self.hilo("Notas", vivo=True, ruta="docs")
        self.suelto("Hija", "Notas")
        self.hilo("Raíz", vivo=True, ruta=".")
        self.assertEqual({n: self.de(n) for n in ("Nada", "Notas", "Hija", "Raíz")}, dict.fromkeys(("Nada", "Notas", "Hija", "Raíz"), ("", True)))

    def test_no_cuentan_archivados_efimeros_que_corren_ni_los_de_un_agente(self):
        self.hilo("Viejo", archivado=True, ruta="docs")
        self.suelto("Corre")
        self.suelto("Del agente")
        tel = self.tel()
        tel.de_agente = {**tel.de_agente, "Del agente": ("secretaria", "§")}
        with mock.patch.object(efimeros, "es", side_effect=lambda r: r == "sí"):
            tel.efimeros = {"Corre": "sí"}
            self.assertEqual(hilo_proyecto.sueltos(self.ctx, tel), [])

    def test_un_ciclo_de_padres_no_lo_cuelga(self):
        self.suelto("A")
        self.suelto("B")
        with mock.patch.object(type(self.est), "padres_efectivos", return_value={"A": "B", "B": "A"}):
            self.assertEqual(self.de("A"), ("", True))

    def test_vincular_y_desvincular_se_ven_al_tiro(self):
        self.suelto("Nada")
        self.assertEqual(self.de("Nada"), ("", True))
        self.est.vincular("Nada", FARO)
        self.assertEqual(self.de("Nada"), (FARO, False))
        self.est.desvincular("Nada")
        self.assertEqual(self.de("Nada"), ("", True))

    def test_la_salida_y_el_json(self):
        self.hilo("Faro", vivo=True)
        self.hilo("Notas", vivo=True, ruta="docs")
        self.suelto("Nada")
        datos = {h["nombre"]: h for h in json.loads(self.salida("--json", "--sin-ficha"))["hilos"]}
        self.assertEqual((datos["Faro"]["proyecto"]["ruta"], datos["Faro"]["sin_proyecto"]), (FARO, False))
        self.assertEqual((datos["Notas"]["proyecto"], datos["Notas"]["sin_proyecto"]), (None, True))
        texto = self.salida()
        antes, despues = texto.split("sin proyecto (2)")
        self.assertIn("proyecto · ", antes)
        self.assertNotIn("Notas", antes)
        self.assertIn("en docs", despues)
        self.assertIn("Nada", despues)

    def test_doctor_los_cuenta_y_no_falla(self):
        self.hilo("Faro", vivo=True)
        self.assertEqual(doctor._sin_proyecto(self.ctx)[0]["estado"], doctor.OK)
        self.suelto("Nada")
        r = doctor._sin_proyecto(self.ctx)[0]
        self.assertEqual(r["estado"], doctor.AVISO)
        self.assertIn("1 hilo sin proyecto: «Nada»", r["dice"])

    def test_viaja_en_la_foto_y_vuelve_limpio(self):
        self.hilo("Faro", vivo=True)
        self.suelto("Nada")
        tel = self.tel()
        foto = espejo.foto(tel, maquina="servidor", version_telar="1", proyectos=hilo_proyecto.de_todos(self.ctx, tel))
        filas = {h["nombre"]: h for h in foto["hilos"]}
        self.assertEqual((filas["Faro"]["proyecto"]["ruta"], filas["Faro"]["sin_proyecto"]), (FARO, False))
        self.assertEqual((filas["Nada"]["proyecto"], filas["Nada"]["sin_proyecto"]), (None, True))
        self.assertIsNone(hilo_proyecto.limpio({"ruta": "x", "nombre": 3, "tipo": "a", "icono": "b"}))
        self.assertEqual(hilo_proyecto.limpio({"ruta": "x", "nombre": "X", "tipo": "a", "icono": "b", "mas": "<b>"}),
                         {"ruta": "x", "nombre": "X", "tipo": "a", "icono": "b"})

    def test_la_ventana_de_uno_de_otra_maquina_lo_dice_su_foto(self):
        self.suelto("Allá")
        tel = self.tel()
        tel.hilos = [dataclasses.replace(h, remoto="servidor") for h in tel.hilos]
        faro = {"ruta": FARO, "nombre": "Faro", "tipo": "proyecto", "icono": "tabla"}
        for fila, espera in (({"proyecto": faro, "sin_proyecto": False}, (FARO, False)), ({"proyecto": None, "sin_proyecto": False}, ("", False)),
                             ({}, ("", True))):
            with mock.patch.object(espejo, "leer_todos", return_value=[{"nombre": "servidor", "hilos": [{"nombre": "Allá", **fila}]}]):
                d = hilo_proyecto.de_todos(self.ctx, tel)["Allá"]
            self.assertEqual(((d["proyecto"] or {}).get("ruta", ""), d["sin_proyecto"]), espera)

    def test_con_mundos_la_unidad_dice_el_suyo(self):
        self.ctx.config = dataclasses.replace(self.ctx.config, mundos=(mod_config.Mundo(nombre="trabajo", rutas=("obras/",)),))
        self.hilo("Faro", vivo=True)
        self.assertEqual(hilo_proyecto.de_todos(self.ctx, self.tel())["Faro"]["proyecto"]["mundo"], "trabajo")


# las de la clase de la que sale ya corren en su archivo
del Unidad

if __name__ == "__main__":
    unittest.main()
