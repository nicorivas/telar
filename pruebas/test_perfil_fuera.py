"""La `fuera` de un arquetipo: las carpetas que calzan con su `ruta` y no son unidades suyas."""

from __future__ import annotations

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import lectura
from telar import perfil as p

PERFIL = """version: 1
arquetipos:
  experimento:
    ruta: "experimentos/*/"
  juguete:
    ruta: "proyectos/molino/"
  proyecto:
    ruta: "proyectos/*/"
    fuera: [proyectos/faro, "proyectos/mol*", proyectos/vivero]
"""


class Fuera(Prueba):
    def setUp(self):
        super().setUp()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz = Path(tmp.name)
        for carpeta in ("proyectos/faro", "proyectos/molino", "proyectos/huerto", "experimentos/faro"):
            (self.raiz / carpeta).mkdir(parents=True)
            (self.raiz / carpeta / "README.md").write_text(f"# {carpeta}\n", encoding="utf-8")
        (self.raiz / ".telar").mkdir()
        (self.raiz / ".telar" / "perfil.yaml").write_text(PERFIL, encoding="utf-8")
        self.perfil = p.cargar(self.raiz)

    def test_la_de_fuera_no_es_unidad_y_la_otra_si(self):
        proyecto = self.perfil.arquetipo("proyecto")
        self.assertEqual(proyecto.fuera, ("proyectos/faro", "proyectos/mol*", "proyectos/vivero"))
        self.assertEqual([d.parent.name for d in proyecto.documentos(self.raiz)], ["huerto"])
        indice = {k: a.nombre for k, (a, _) in lectura.indice(self.perfil, self.raiz).items()}
        # faro no es proyecto en ningún lugar; molino, que otro arquetipo toma, es de ese
        self.assertEqual(indice, {"experimentos/faro": "experimento", "proyectos/molino": "juguete",
                                  "proyectos/huerto": "proyecto"})
        self.assertEqual(lectura.ubicar(self.perfil, self.raiz, "proyectos/faro"), (None, None))

    def test_un_fuera_que_no_calza_con_nada_es_un_aviso_de_telar_perfil(self):
        from telar.ordenes import perfil as orden

        self.assertEqual(self.perfil.arquetipo("proyecto").fuera_sueltos(self.raiz), ["proyectos/vivero"])
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            codigo = orden.main(["--json"], SimpleNamespace(perfil=self.perfil, config=SimpleNamespace(raiz=self.raiz)))
        self.assertEqual(codigo, 0)
        datos = json.loads(salida.getvalue())
        self.assertEqual(len(datos["avisos"]), 1, datos["avisos"])
        self.assertIn("arquetipos.proyecto.fuera", datos["avisos"][0])
        self.assertIn("proyectos/vivero", datos["avisos"][0])
        de_cada = {a["nombre"]: a for a in datos["arquetipos"]}
        self.assertEqual(de_cada["proyecto"]["documentos"], ["proyectos/huerto/README.md"])

    def test_desde_un_repositorio_la_fuera_se_lee_desde_su_carpeta(self):
        (self.raiz / "equipo" / ".telar").mkdir(parents=True)
        (self.raiz / "equipo" / ".telar" / "perfil.yaml").write_text(
            "version: 1\narquetipos:\n  deal:\n    ruta: deals/*/\n    fuera: deals/viejo\n", encoding="utf-8")
        for carpeta in ("deals/viejo", "deals/nuevo"):
            (self.raiz / "equipo" / carpeta).mkdir(parents=True)
            (self.raiz / "equipo" / carpeta / "README.md").write_text("# x\n", encoding="utf-8")
        config = SimpleNamespace(raiz=self.raiz, perfil=None, repos=[SimpleNamespace(nombre="equipo", ruta="equipo", perfil="")])
        deal = p.cargar_todos(config).arquetipo("deal")
        self.assertEqual(deal.fuera, ("equipo/deals/viejo",))
        self.assertEqual([d.parent.name for d in deal.documentos(self.raiz)], ["nuevo"])
        self.assertEqual(deal.fuera_sueltos(self.raiz), [])

    def test_lo_que_no_es_una_ruta_relativa_se_rechaza(self):
        for mala in (["/abs"], ["../sale"], {"a": 1}, [3]):
            with self.assertRaises(p.ErrorDePerfil):
                p.desde_dict({"version": 1, "arquetipos": {"proyecto": {"ruta": "*/", "fuera": mala}}})
        # y una clave conocida no es un aviso
        self.assertEqual(p.desde_dict({"version": 1, "arquetipos": {"proyecto": {"ruta": "*/", "fuera": []}}}).avisos, ())


if __name__ == "__main__":
    unittest.main()
