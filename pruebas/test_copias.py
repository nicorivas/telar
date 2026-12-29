"""La copia de la conversación de un hilo de proyecto (telar.copias): se guarda al archivarlo, se devuelve al retomarlo si
su agente ya la borró, y se lee sin devolverla. Conversaciones de juguete en una carpeta temporal."""

from __future__ import annotations

import os
import shutil
import stat
import sys
import tarfile
import time
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_hilo_unidad import FARO, Unidad  # noqa: E402

from telar import conversacion, copias  # noqa: E402
from telar.agente import lanzar  # noqa: E402
from telar.ordenes import hilo as orden  # noqa: E402


#: `telar hilo leer` solo acepta ids como los de Claude Code
SID = "0f0f0f0f-aaaa-4bbb-8ccc-123456789abc"


class ConCopia(Unidad):
    def setUp(self):
        super().setUp()
        conversacion._cache.clear()
        self.addCleanup(conversacion._cache.clear)
        self.config = self.ctx.config
        self.agente = copias.del_agente(self.config)

    def en_disco(self, sid: str) -> Path:
        return self.claude / "projects" / "p" / f"{sid}.jsonl"

    def con_resultados(self, sid: str) -> Path:
        """Lo que Claude Code guarda junto a la conversación."""
        junto = self.en_disco(sid).with_suffix("") / "tool-results" / "a.txt"
        junto.parent.mkdir(parents=True)
        junto.write_text("lo que midió la torre\n" * 50)
        return junto

    def borrar(self, sid: str) -> None:
        """Lo que hace Claude Code con las de más de 30 días."""
        self.en_disco(sid).unlink()
        shutil.rmtree(self.en_disco(sid).with_suffix(""), ignore_errors=True)

    def archivar(self, nombre: str, *mas: str) -> str:
        codigo, salida, error = self.correr(["archivar", *mas, "--hilo", nombre])
        self.assertEqual(codigo, 0, error)
        return salida

    def correr(self, argv: list[str]) -> tuple[int, str, str]:
        import contextlib
        import io

        fuera, error = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(fuera), contextlib.redirect_stderr(error):
            codigo = orden.main(argv, self.ctx)
        return codigo, fuera.getvalue(), error.getvalue()


class Guardar(ConCopia):
    def test_guarda_la_conversacion_y_lo_que_vive_junto_a_ella(self):
        self.conversacion("s1")
        self.con_resultados("s1")
        d = copias.guardar(self.config, self.agente, "s1", hilo="Faro")
        self.assertEqual(set(d["archivos"]), {"p/s1.jsonl", "p/s1/tool-results/a.txt"})
        self.assertEqual((d["hilo"], d["bytes"]), ("Faro", sum(d["archivos"].values())))
        self.assertEqual(d["comprimida"], copias.ruta(self.config, "s1").stat().st_size)
        self.assertTrue(copias.al_dia(self.config, self.agente, "s1"))
        self.assertEqual(stat.S_IMODE(copias.carpeta(self.config).stat().st_mode), 0o700)
        self.assertEqual({stat.S_IMODE(p.stat().st_mode) for p in copias.carpeta(self.config).iterdir()}, {0o600})

    def test_al_dia_no_se_reescribe_y_con_lineas_nuevas_si(self):
        self.conversacion("s1")
        copias.guardar(self.config, self.agente, "s1")
        antes = copias.ruta(self.config, "s1").stat().st_ino
        copias.guardar(self.config, self.agente, "s1")
        self.assertEqual(copias.ruta(self.config, "s1").stat().st_ino, antes)
        with open(self.en_disco("s1"), "a") as f:
            f.write('{"type":"user","message":{"content":"otra"}}\n')
        self.assertFalse(copias.al_dia(self.config, self.agente, "s1"))
        copias.guardar(self.config, self.agente, "s1")
        self.assertTrue(copias.al_dia(self.config, self.agente, "s1"))

    def test_sin_la_conversacion_la_copia_de_antes_se_queda(self):
        self.conversacion("s1")
        copias.guardar(self.config, self.agente, "s1")
        self.borrar("s1")
        self.assertIsNone(copias.guardar(self.config, self.agente, "s1"))
        self.assertTrue(copias.hay(self.config, "s1"))

    def test_si_falla_no_deja_restos_ni_pisa_la_de_antes(self):
        self.conversacion("s1")
        copias.guardar(self.config, self.agente, "s1")
        antes = copias.ruta(self.config, "s1").read_bytes()
        with open(self.en_disco("s1"), "a") as f:
            f.write("mas\n")
        with mock.patch.object(copias, "_leer_entera", return_value={}), self.assertRaises(copias.ErrorDeCopia):
            copias.guardar(self.config, self.agente, "s1")
        self.assertEqual(copias.ruta(self.config, "s1").read_bytes(), antes)
        self.assertEqual({p.name for p in copias.carpeta(self.config).iterdir()}, {"s1.tar.gz", "s1.json"})

    def test_que_falta(self):
        self.assertIn("no hay copia", copias.falta(self.config, self.agente, ["s1"]))
        self.conversacion("s1")
        self.assertIn("no tiene una copia al día", copias.falta(self.config, self.agente, ["s1"]))
        copias.guardar(self.config, self.agente, "s1")
        self.assertEqual(copias.falta(self.config, self.agente, ["s1", "s-de-otra-maquina"]), "")


class Devolver(ConCopia):
    def test_vuelve_a_su_lugar_con_la_fecha_de_ahora(self):
        self.conversacion("s1")
        junto = self.con_resultados("s1")
        texto = self.en_disco("s1").read_bytes()
        viejo = time.time() - 40 * 86400
        os.utime(self.en_disco("s1"), (viejo, viejo))
        copias.guardar(self.config, self.agente, "s1")
        self.borrar("s1")
        self.assertEqual(copias.devolver(self.config, self.agente, "s1"), self.en_disco("s1"))
        self.assertEqual(self.en_disco("s1").read_bytes(), texto)
        self.assertTrue(junto.is_file())
        # con la de antes, Claude Code la borraría al arrancar
        self.assertLess(time.time() - self.en_disco("s1").stat().st_mtime, 60)
        self.assertEqual([p for p in (self.claude / "projects").rglob(".telar-*")], [])

    def test_no_pisa_lo_que_hay(self):
        self.conversacion("s1")
        copias.guardar(self.config, self.agente, "s1")
        self.en_disco("s1").write_text("más nueva\n")
        copias.devolver(self.config, self.agente, "s1")
        self.assertEqual(self.en_disco("s1").read_text(), "más nueva\n")

    def test_una_danada_no_deja_nada_a_medias(self):
        self.conversacion("s1")
        self.con_resultados("s1")
        copias.guardar(self.config, self.agente, "s1")
        self.borrar("s1")
        copia = copias.ruta(self.config, "s1")
        copia.write_bytes(copia.read_bytes()[:-60])
        self.assertIsNone(copias.devolver(self.config, self.agente, "s1"))
        self.assertEqual([p for p in (self.claude / "projects").rglob("*") if p.is_file()], [])

    def test_no_escribe_fuera_de_la_carpeta_de_conversaciones(self):
        import io

        copias.carpeta(self.config).mkdir(parents=True)
        with tarfile.open(copias.ruta(self.config, "s1"), "w:gz") as tar:
            for nombre in ("../../fuera.txt", "/tmp/telar-fuera.txt"):
                m = tarfile.TarInfo(nombre)
                m.size = 4
                tar.addfile(m, io.BytesIO(b"hola"))
        self.assertIsNone(copias.devolver(self.config, self.agente, "s1"))
        self.assertFalse((self.claude.parent / "fuera.txt").exists() or Path("/tmp/telar-fuera.txt").exists())


class AlArchivar(ConCopia):
    def test_a_mano_guarda_la_de_ahora_y_las_anteriores(self):
        self.hilo("Faro", sid="s-vieja", vivo=True)
        self.conversacion("s-nueva")
        self.est.anotar_sesion("Faro", "s-nueva")
        self.assertIn("copia de sus 2 conversaciones", self.archivar("Faro"))
        self.assertTrue(copias.hay(self.config, "s-vieja") and copias.hay(self.config, "s-nueva"))

    def test_solo_el_que_puede_ser_el_de_su_unidad(self):
        self.hilo("Hijo", sid="s1", vivo=True)
        self.est.colgar("Hijo", "Faro")
        self.conversacion("s2")
        self.est.anotar_sesion("Suelto", "s2")
        self.mux.ventanas["@9"] = "Suelto"
        for nombre in ("Hijo", "Suelto"):
            self.assertNotIn("copia", self.archivar(nombre, "--sin-avisar"))
        self.assertFalse(copias.carpeta(self.config).exists())

    def test_si_no_se_puede_guardar_se_archiva_igual_y_lo_dice(self):
        self.hilo("Faro", sid="s1", vivo=True)
        with mock.patch.object(copias, "guardar", side_effect=copias.ErrorDeCopia("no queda espacio")):
            self.assertIn("no queda espacio", self.archivar("Faro"))
        self.assertIn("Faro", self.est.archivados())


class AlRetomar(ConCopia):
    def setUp(self):
        super().setUp()
        self.hilo("El faro", sid=SID, vivo=True)
        self.archivar("El faro")
        self.mux.ventanas.clear()

    def test_si_el_agente_la_borro_vuelve_y_se_retoma(self):
        self.borrar(SID)
        self.assertEqual(self.fila()["hilo"], "El faro", "la lista cuenta la copia")
        r = self.abrir()
        self.assertEqual((r["hilo"], r["hecho"]), ("El faro", "retomado"))
        self.assertIn(f"--resume {SID}", self.mux.abiertos[0][1])
        self.assertTrue(self.en_disco(SID).is_file())

    def test_el_orden_lo_dice(self):
        self.borrar(SID)
        _, salida, _ = self.correr(["retomar", "--hilo", "El faro"])
        self.assertIn("volvió de la copia", salida)

    def test_sin_copia_ni_conversacion_uno_nuevo_con_sus_tareas(self):
        self.borrar(SID)
        shutil.rmtree(copias.carpeta(self.config))
        r = self.abrir()
        self.assertEqual(r["hecho"], "abierto")
        self.assertIn("Sus tareas abiertas", r["mensaje"])

    def test_preguntar_que_se_haria_no_la_devuelve(self):
        self.borrar(SID)
        lanz = lanzar.para_hilo(self.config, "El faro", None, mirar=True)
        self.assertEqual((lanz.retoma, lanz.devuelta), (SID, True))
        self.assertFalse(self.en_disco(SID).exists())

    def test_leer_uno_archivado_lee_la_copia_sin_devolverla(self):
        self.borrar(SID)
        sid, mensajes, _ = conversacion.mensajes_del_hilo(self.config, [SID])
        self.assertEqual((sid, [m["texto"] for m in mensajes]), (SID, ["hola"]))
        self.assertFalse(self.en_disco(SID).exists())
        with mock.patch.object(copias, "abierta", side_effect=AssertionError("se lee una vez")):
            conversacion.leer(self.config, SID)

    def test_leer_una_copia_danada_lo_dice(self):
        self.borrar(SID)
        copias.ruta(self.config, SID).write_bytes(b"nada")
        with self.assertRaises(conversacion.ErrorDeConversacion):
            conversacion.leer(self.config, SID)


if __name__ == "__main__":
    unittest.main()
