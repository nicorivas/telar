"""El driver de git `telar-indice` (telar.fusion_indice): el índice de tareas de un README se fusiona sin choque, y lo
demás choca como siempre. Las pruebas con un rebase de verdad, en pruebas/test_git.py."""

from __future__ import annotations

import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import fusion_indice as f

CABEZA = "---\ntitulo: Faro\n---\n# Faro\n\nEl faro de la caleta.\n\n## Pendientes\n\n"
COLA = "\n## Notas\n\nNada más.\n"


def leeme(*lineas: str, cabeza: str = CABEZA, cola: str = COLA) -> str:
    return cabeza + "".join(f"{x}\n" for x in lineas) + cola


def l(id: str, titulo: str = "", dueno: str = "") -> str:
    return f"- [{titulo or id}](tareas/{id}.md)" + (f" · {dueno}" if dueno else "")


@unittest.skipUnless(shutil.which("git"), "sin git")
class Fusionar(Prueba):
    def setUp(self):
        super().setUp()
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)

    def fusionar(self, base: str, nuestro: str, suyo: str, **k):
        rutas = []
        for nombre, texto in (("base", base), ("nuestro", nuestro), ("suyo", suyo)):
            (self.dir / nombre).write_bytes(texto.encode())
            rutas.append(self.dir / nombre)
        return f.fusionar(*rutas, **k)

    def test_dos_que_agregan_al_final(self):
        hecho, limpio = self.fusionar(leeme(l("far-0001")), leeme(l("far-0001"), l("far-aaaa")), leeme(l("far-0001"), l("far-bbbb")))
        self.assertEqual((hecho.decode(), limpio), (leeme(l("far-0001"), l("far-aaaa"), l("far-bbbb")), True))

    def test_en_un_indice_ordenado_las_nuevas_entran_en_su_lugar(self):
        base = leeme(l("far-0001"), l("far-ffff"))
        hecho, limpio = self.fusionar(base, leeme(l("far-0001"), l("far-cccc"), l("far-ffff")),
                                      leeme(l("far-0001"), l("far-2222"), l("far-bbbb"), l("far-ffff")))
        self.assertEqual((hecho.decode(), limpio), (leeme(l("far-0001"), l("far-2222"), l("far-bbbb"), l("far-cccc"), l("far-ffff")), True))
        # con una línea escrita a mano en el índice: no cuenta para el orden, y se queda donde está
        a_mano = "- lo de la torre, en la ficha"
        hecho, limpio = self.fusionar(leeme(a_mano, l("far-0001")), leeme(a_mano, l("far-0001"), l("far-cccc")),
                                      leeme(a_mano, l("far-0001"), l("far-bbbb")))
        self.assertEqual((hecho.decode(), limpio), (leeme(a_mano, l("far-0001"), l("far-bbbb"), l("far-cccc")), True))

    def test_en_uno_desordenado_primero_lo_nuestro(self):
        # en un rebase, lo nuestro es lo que ya está arriba: lo nuevo del otro va después
        base = leeme(l("far-5555"), l("far-0001"))
        hecho, limpio = self.fusionar(base, leeme(l("far-5555"), l("far-0001"), l("far-cccc")),
                                      leeme(l("far-5555"), l("far-0001"), l("far-bbbb")))
        self.assertEqual((hecho.decode(), limpio), (leeme(l("far-5555"), l("far-0001"), l("far-cccc"), l("far-bbbb")), True))

    def test_una_que_se_cierra_y_otra_que_se_agrega(self):
        base = leeme(l("far-0001"), l("far-0002"))
        hecho, limpio = self.fusionar(base, leeme(l("far-0001")), leeme(l("far-0001"), l("far-0002"), l("far-cccc")))
        self.assertEqual((hecho.decode(), limpio), (leeme(l("far-0001"), l("far-cccc")), True))

    def test_una_que_cambia_en_un_lado_queda_como_alli(self):
        base = leeme(l("far-0001"), l("far-0002"))
        hecho, limpio = self.fusionar(base, leeme(l("far-0001"), l("far-0002", "Nuevo título"), l("far-aaaa")),
                                      leeme(l("far-0001"), l("far-0002"), l("far-bbbb")))
        self.assertTrue(limpio)
        self.assertEqual(hecho.decode(), leeme(l("far-0001"), l("far-0002", "Nuevo título"), l("far-aaaa"), l("far-bbbb")))

    def test_lo_que_no_se_adivina_choca(self):
        base = leeme(l("far-0001"), l("far-0002"))
        for nombre, nuestro, suyo in (
                ("cambiada distinto en los dos", leeme(l("far-0001"), l("far-0002", "Uno")), leeme(l("far-0001"), l("far-0002", "Otro"))),
                ("cerrada aquí, cambiada allá", leeme(l("far-0001")), leeme(l("far-0001"), l("far-0002", "Otro"))),
                ("una línea escrita a mano", leeme(l("far-0001"), l("far-0002"), "- [ ] llamar al herrero"),
                 leeme(l("far-0001"), l("far-0002"), l("far-bbbb"))),
                ("fuera del índice", base.replace("El faro de la caleta.", "Uno."), base.replace("El faro de la caleta.", "Otro."))):
            with self.subTest(nombre):
                hecho, limpio = self.fusionar(base, nuestro, suyo)
                self.assertFalse(limpio)
                self.assertIn("<<<<<<< ", hecho.decode())  # el choque de siempre, con sus marcas
                self.assertNotIn("||||||| ", hecho.decode())  # en el estilo de quien fusiona, no el que usó el driver

    def test_un_trozo_mitad_dentro_mitad_fuera_choca(self):
        base = leeme(l("far-0001"))
        hecho, limpio = self.fusionar(base, leeme(l("far-0001"), l("far-aaaa"), cola="\n## Notas\n\nUno.\n"),
                                      leeme(l("far-0001"), l("far-bbbb"), cola="\n## Notas\n\nOtro.\n"))
        self.assertFalse(limpio)
        # el trozo que choca fuera queda con sus marcas, y el resto sale como lo da git
        self.assertIn("Uno.", hecho.decode())
        self.assertIn("Otro.", hecho.decode())

    def test_el_titulo_de_la_seccion_en_choque_no_se_toca(self):
        base = leeme(l("far-0001"))
        nuestro = leeme(l("far-0001"), l("far-aaaa"), cabeza=CABEZA.replace("## Pendientes", "## Pendientes de la obra"))
        suyo = leeme(l("far-0001"), l("far-bbbb"), cabeza=CABEZA.replace("## Pendientes", "## Lo pendiente"))
        self.assertFalse(self.fusionar(base, nuestro, suyo)[1])

    def test_sin_choque_es_lo_de_git(self):
        base = leeme(l("far-0001"))
        nuestro = leeme(l("far-0001"), l("far-aaaa"))
        suyo = leeme(l("far-0001"), cabeza=CABEZA.replace("El faro de la caleta.", "El faro de la caleta, en la punta."))
        hecho, limpio = self.fusionar(base, nuestro, suyo)
        git = subprocess.run(["git", "merge-file", "-p", self.dir / "nuestro", self.dir / "base", self.dir / "suyo"],
                             capture_output=True).stdout
        self.assertEqual((hecho, limpio), (git, True))

    def test_con_crlf_y_otro_tamano_de_marca(self):
        base, nuestro, suyo = (x.replace("\n", "\r\n") for x in (
            leeme(l("far-0001")), leeme(l("far-0001"), l("far-aaaa")), leeme(l("far-0001"), l("far-bbbb"))))
        hecho, limpio = self.fusionar(base, nuestro, suyo, marcas=10)
        self.assertEqual((hecho.decode(), limpio), (leeme(l("far-0001"), l("far-aaaa"), l("far-bbbb")).replace("\n", "\r\n"), True))

    def test_main_deja_el_resultado_en_a_y_si_algo_falla_el_choque_de_siempre(self):
        rutas = []
        for nombre, texto in (("base", leeme(l("far-0001"))), ("nuestro", leeme(l("far-0001"), l("far-aaaa"))),
                              ("suyo", leeme(l("far-0001"), l("far-bbbb")))):
            (self.dir / nombre).write_text(texto)
            rutas.append(str(self.dir / nombre))
        self.assertEqual(f.main([*rutas, "7", "README.md", "%S", "%X", "%Y"]), 0)
        self.assertEqual((self.dir / "nuestro").read_text(), leeme(l("far-0001"), l("far-aaaa"), l("far-bbbb")))
        (self.dir / "nuestro").write_text(leeme(l("far-0001"), l("far-aaaa")))
        with mock.patch.object(f, "resolver", side_effect=RuntimeError("roto")):
            self.assertEqual(f.main([*rutas, "7", "README.md", "base", "arriba", "lo mío"]), 1)
        hecho = (self.dir / "nuestro").read_text()
        self.assertIn("<<<<<<< arriba\n", hecho)
        self.assertIn(">>>>>>> lo mío\n", hecho)
        self.assertEqual(f.main(rutas[:2]), 2)
        self.assertEqual(f.main([str(self.dir / "no-esta"), *rutas[1:]]), 1)

    def test_la_orden_cita_el_interprete_y_encuentra_el_paquete(self):
        orden = f.orden("/ruta con espacios/python")
        self.assertTrue(orden.endswith(" '/ruta con espacios/python' -m telar.fusion_indice %O %A %B %L %P %S %X %Y"), orden)
        # corre desde cualquier carpeta, aunque telar no esté instalado ni en el PYTHONPATH de quien llama
        (self.dir / "o").write_text(leeme(l("far-0001")))
        (self.dir / "a").write_text(leeme(l("far-0001"), l("far-aaaa")))
        (self.dir / "b").write_text(leeme(l("far-0001"), l("far-bbbb")))
        import os
        import sys

        comando = f.orden(sys.executable).replace("%O", "o").replace("%A", "a").replace("%B", "b").replace("%L", "7")
        r = subprocess.run(comando, shell=True, cwd=self.dir, capture_output=True, text=True,
                           env={k: v for k, v in os.environ.items() if k != "PYTHONPATH"})
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("far-bbbb", (self.dir / "a").read_text())


if __name__ == "__main__":
    unittest.main()
