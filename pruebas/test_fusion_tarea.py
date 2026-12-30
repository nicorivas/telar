"""El driver de git `telar-tarea` (telar.fusion_tarea): la misma tarea cambiada en dos máquinas se fusiona por partes, y lo
que de verdad se contradice choca como siempre. Las pruebas con un rebase de verdad, en pruebas/test_git.py."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import fusion_tarea as f
from telar.tipos.tarea import DE_CARPETA

ABIERTA = """---
titulo: Pintar la torre: dos manos
estado: espera
quien_la_tiene: tercero
cierra_cuando: la torre está pintada
dueno: Ana Pérez
espera: Beto Soto
creada: 2026-12-20
vence: 2026-12-30
---
La torre, por fuera.

## Conexiones
- [el faro](../README.md)

## Historia
- 2026-12-20 09:00 [creada] a mano
"""
NOTA = "- 2026-12-28 10:15 [nota] instrucción a «Faro»: ¿cómo va?\n"
CIERRE = "- 2026-12-28 10:15 [cierre] listo, quedó pintada\n"
CON_NOTA = ABIERTA + NOTA
_HECHA = (ABIERTA.replace("estado: espera", "estado: hecha").replace("quien_la_tiene: tercero\n", "")
          .replace("espera: Beto Soto\n", "").replace("vence: 2026-12-30\n", "vence: 2026-12-30\ncerrada: 2026-12-28\n"))
CERRADA = _HECHA + CIERRE
LAS_DOS = _HECHA + NOTA + CIERRE


@unittest.skipUnless(shutil.which("git"), "sin git")
class Fusionar(Prueba):
    def setUp(self):
        super().setUp()
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)

    def rutas(self, base: str, nuestro: str, suyo: str) -> list[Path]:
        for nombre, texto in (("base", base), ("nuestro", nuestro), ("suyo", suyo)):
            (self.dir / nombre).write_bytes(texto.encode())
        return [self.dir / n for n in ("base", "nuestro", "suyo")]

    def fusionar(self, base: str, nuestro: str, suyo: str, **k) -> tuple[str, bool]:
        hecho, limpio = f.fusionar(*self.rutas(base, nuestro, suyo), **k)
        return hecho.decode(), limpio

    def de_git(self, base: str, nuestro: str, suyo: str) -> tuple[str, bool]:
        base_, nuestro_, suyo_ = self.rutas(base, nuestro, suyo)
        r = subprocess.run(["git", "merge-file", "-p", "-L", "tarea.md", "-L", "tarea.md", "-L", "tarea.md", nuestro_, base_, suyo_],
                           capture_output=True)
        return r.stdout.decode(), r.returncode == 0

    def test_revisada_en_los_dos_lados_queda_la_mas_nueva(self):
        con = lambda dia: ABIERTA.replace("vence: 2026-12-30\n", f"vence: 2026-12-30\nrevisada: {dia}\n")  # noqa: E731
        hecho, limpio = self.fusionar(con("2026-12-26"), con("2026-12-28"), con("2026-12-27"))
        self.assertTrue(limpio)
        self.assertEqual(hecho, con("2026-12-28"))
        # solo entre fechas: otra cosa escrita ahí choca, como cualquier campo
        self.assertFalse(self.fusionar(con("2026-12-26"), con("2026-12-28"), con("ayer"))[1])

    # ── el caso de siempre ──
    def test_la_nota_de_un_lado_y_el_cierre_del_otro(self):
        self.assertFalse(self.de_git(ABIERTA, CON_NOTA, CERRADA)[1])  # sin el driver, choca
        self.assertEqual(self.fusionar(ABIERTA, CON_NOTA, CERRADA), (LAS_DOS, True))
        # al revés, lo mismo menos el orden de las que empatan
        self.assertEqual(self.fusionar(ABIERTA, CERRADA, CON_NOTA), (_HECHA + CIERRE + NOTA, True))
        t = DE_CARPETA.leer(LAS_DOS, "far-3f9a")
        self.assertEqual((t.estado, t.quien_la_tiene, t.espera, t.cerrada, len(t.historia)), ("hecha", "", "", "2026-12-28", 3))

    # ── la historia ──
    def test_las_lineas_van_por_fecha_y_hora_sin_repetir(self):
        a, b, c, d = (f"- 2026-12-2{x} [nota] {t}\n" for x, t in (("1 08:00", "a"), ("1 09:30", "b"), ("2 07:00", "c"), ("2 07:00", "d")))
        hecho, limpio = self.fusionar(ABIERTA, ABIERTA + a + c, ABIERTA + b + c + d)
        self.assertEqual((hecho, limpio), (ABIERTA + a + b + c + d, True))

    def test_lo_que_no_dice_hora_o_esta_fuera_de_orden_no_se_mueve(self):
        base = ABIERTA + "- 2026-12-27 12:00 [nota] uno\n- 2026-12-27 [nota] sin hora\n- a mano\n- 2026-12-25 08:00 [nota] tarde\n"
        hecho, limpio = self.fusionar(base, base + NOTA, base + "- sin fecha\n  y sigue abajo\n" + CIERRE)
        self.assertEqual((hecho, limpio), (base + "- sin fecha\n  y sigue abajo\n" + NOTA + CIERRE, True))

    def test_una_linea_que_un_lado_quito_o_corrigio_no_vuelve(self):
        base = ABIERTA + "- 2026-12-21 08:00 [nota] con herror\n"
        for otra in ("", "- 2026-12-21 08:00 [nota] con error\n"):
            with self.subTest(otra):
                self.assertEqual(self.fusionar(base, ABIERTA + otra, base + NOTA), (ABIERTA + otra + NOTA, True))
                self.assertEqual(self.fusionar(base, base + NOTA, ABIERTA + otra), (ABIERTA + otra + NOTA, True))

    def test_sin_historia(self):
        sin = ABIERTA[:ABIERTA.index("\n## Historia")]
        hecha = _HECHA[:_HECHA.index("\n## Historia")]
        self.assertEqual(self.fusionar(sin, f"{sin}\n## Historia\n{NOTA}", f"{hecha}\n## Historia\n{CIERRE}"),
                         (f"{hecha}\n## Historia\n{NOTA}{CIERRE}", True))
        # solo un lado la abre, y ninguno
        self.assertEqual(self.fusionar(sin, sin.replace("vence: 2026-12-30\n", ""), f"{hecha}\n## Historia\n{CIERRE}"),
                         (f"{hecha}\n## Historia\n{CIERRE}".replace("vence: 2026-12-30\n", ""), True))
        self.assertEqual(self.fusionar(sin, sin.replace("tercero", "persona"), f"{sin}\n## Historia\n{NOTA}"),
                         (f"{sin}\n## Historia\n{NOTA}".replace("tercero", "persona"), True))
        self.assertEqual(self.fusionar(sin, sin.replace("espera: Beto Soto\n", ""), sin.replace("dueno: Ana Pérez", "dueno: Eva Ríos")),
                         (sin.replace("espera: Beto Soto\n", "").replace("dueno: Ana Pérez", "dueno: Eva Ríos"), True))

    def test_una_seccion_despues_de_la_historia_se_queda_despues(self):
        cola = "\n## Medidas\n\nDoce metros.\n"
        self.assertEqual(self.fusionar(ABIERTA + cola, CON_NOTA + cola, CERRADA + cola.replace("Doce", "Trece")),
                         (LAS_DOS + cola.replace("Doce", "Trece"), True))

    # ── el encabezado ──
    def test_una_clave_cambiada_distinto_choca_como_siempre(self):
        for nuestro, suyo in ((ABIERTA.replace("vence: 2026-12-30", "vence: 2027-01-05"), ABIERTA.replace("vence: 2026-12-30", "vence: 2027-01-09")),
                              (CON_NOTA.replace("espera: Beto", "espera: Eva"), CERRADA)):  # una la cambia y la otra la quita
            with self.subTest(suyo):
                hecho, limpio = self.fusionar(ABIERTA, nuestro, suyo)
                self.assertFalse(limpio)
                self.assertEqual(hecho, self.de_git(ABIERTA, nuestro, suyo)[0])
                self.assertIn("<<<<<<<", hecho)

    def test_la_misma_clave_agregada_en_dos_lugares(self):
        """Git la dejaría dos veces, sin decir nada."""
        def con(tras: str, valor: str) -> str:
            return ABIERTA.replace(f"{tras}\n", f"{tras}\nprioridad: {valor}\n")

        nuestro, suyo = con("estado: espera", "1"), con("creada: 2026-12-20", "3")
        self.assertTrue(self.de_git(ABIERTA, nuestro, suyo)[1])
        hecho, limpio = self.fusionar(ABIERTA, nuestro, suyo, marcas=9, etiquetas=("arriba", "base", "mío"))
        self.assertFalse(limpio)
        self.assertTrue(hecho.startswith("---\n<<<<<<<<< arriba\ntitulo:"), hecho)
        self.assertIn("\n=========\n", hecho)
        self.assertIn(">>>>>>>>> mío\n---\nLa torre", hecho)
        self.assertEqual(self.fusionar(ABIERTA, nuestro, con("creada: 2026-12-20", "1")), (nuestro, True))

    def test_con_y_sin_tilde_es_la_misma_clave(self):
        base = ABIERTA.replace("dueno:", "dueño:")
        self.assertEqual(self.fusionar(base, ABIERTA + NOTA, base.replace("Beto", "Eva") + CIERRE),
                         (ABIERTA.replace("Beto", "Eva") + NOTA + CIERRE, True))
        self.assertFalse(self.fusionar(base, ABIERTA.replace("Ana", "Eva"), base.replace("Ana", "Beto"))[1])

    def test_lo_que_no_conoce_se_conserva(self):
        base = ABIERTA.replace("creada:", "# de la obra\nmedidas:\n  - alto\nversion: 2\ncreada:")
        self.assertEqual(self.fusionar(base, base.replace("  - alto\n", "  - alto\n  - ancho\n") + NOTA, base.replace("# de la obra\n", "") + CIERRE),
                         (base.replace("  - alto\n", "  - alto\n  - ancho\n").replace("# de la obra\n", "") + NOTA + CIERRE, True))

    # ── el resto ──
    def test_el_cuerpo_se_fusiona_como_siempre(self):
        cuerpo = "La torre, por fuera."
        self.assertEqual(self.fusionar(ABIERTA, CON_NOTA.replace(cuerpo, "La torre."), CERRADA), (LAS_DOS.replace(cuerpo, "La torre."), True))
        nuestro, suyo = CON_NOTA.replace(cuerpo, "La torre."), CERRADA.replace(cuerpo, "La casa.")
        self.assertEqual(self.fusionar(ABIERTA, nuestro, suyo), (self.de_git(ABIERTA, nuestro, suyo)[0], False))

    def test_sin_choque_es_lo_de_git(self):
        nuestro, suyo = ABIERTA.replace("dos manos", "tres manos"), CON_NOTA
        self.assertEqual(self.fusionar(ABIERTA, nuestro, suyo), self.de_git(ABIERTA, nuestro, suyo))
        self.assertTrue(self.fusionar(ABIERTA, nuestro, suyo)[1])

    def test_con_crlf(self):
        def crlf(x: str) -> str:
            return x.replace("\n", "\r\n")

        self.assertEqual(self.fusionar(crlf(ABIERTA), crlf(CON_NOTA), crlf(CERRADA)), (crlf(LAS_DOS), True))
        # un editor pasó el archivo entero a CRLF: es un cambio de ese lado, y queda
        self.assertEqual(self.fusionar(ABIERTA, crlf(CON_NOTA), CERRADA), (crlf(LAS_DOS), True))
        self.assertEqual(self.fusionar(ABIERTA, CON_NOTA, crlf(CERRADA)), (crlf(LAS_DOS), True))
        # con los finales mezclados no se adivina
        mezclado = CON_NOTA.replace("---\n", "---\r\n", 1)
        self.assertEqual(self.fusionar(ABIERTA, mezclado, CERRADA), (self.de_git(ABIERTA, mezclado, CERRADA)[0], False))

    def test_con_bom_y_sin_el_ultimo_salto(self):
        self.assertEqual(self.fusionar("\ufeff" + ABIERTA, "\ufeff" + CON_NOTA, "\ufeff" + CERRADA), ("\ufeff" + LAS_DOS, True))
        self.assertEqual(self.fusionar(ABIERTA.rstrip("\n"), CON_NOTA.rstrip("\n"), CERRADA.rstrip("\n")), (LAS_DOS.rstrip("\n"), True))
        self.assertEqual(self.fusionar(ABIERTA, CON_NOTA.rstrip("\n"), CERRADA.rstrip("\n")), (LAS_DOS.rstrip("\n"), True))

    def test_nacida_en_los_dos_lados_y_lo_que_no_es_una_tarea(self):
        self.assertEqual(self.fusionar("", CON_NOTA, ABIERTA + CIERRE), (ABIERTA + NOTA + CIERRE, True))
        self.assertFalse(self.fusionar("", CON_NOTA, CERRADA)[1])
        for base, nuestro, suyo in (("uno\n", "uno\ndos\n", "uno\ntres\n"), ("---\na: 1\n", "---\na: 2\n", "---\na: 3\n")):
            self.assertEqual(self.fusionar(base, nuestro, suyo), (self.de_git(base, nuestro, suyo)[0], False))

    # ── como lo corre git ──
    def test_la_orden_deja_el_resultado_en_a(self):
        self.rutas(ABIERTA, CON_NOTA, CERRADA)
        comando = f.orden(sys.executable).replace("%O", "base").replace("%A", "nuestro").replace("%B", "suyo").replace("%L", "7")
        r = subprocess.run(comando, shell=True, cwd=self.dir, capture_output=True, text=True,
                           env={k: v for k, v in os.environ.items() if k != "PYTHONPATH"})
        self.assertEqual((r.returncode, r.stderr), (0, ""))
        self.assertEqual((self.dir / "nuestro").read_text(), LAS_DOS)

    def test_telar_tareas_fusionar(self):
        from telar.ordenes import tareas

        rutas = [str(x) for x in self.rutas(ABIERTA, CON_NOTA, CERRADA)]
        self.assertEqual(tareas.main(["fusionar", *rutas, "7", "tareas/far-3f9a.md", "%S", "%X", "%Y"], None), 0)
        self.assertEqual((self.dir / "nuestro").read_text(), LAS_DOS)


if __name__ == "__main__":
    unittest.main()
