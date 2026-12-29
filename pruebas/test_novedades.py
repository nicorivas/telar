"""Lo que cambió en una unidad desde que se dejó su hilo (telar.novedades): la nota con que se lo retoma, cuándo no hay, y
cómo va con un pedido. Con repositorios de git y tareas de juguete."""

from __future__ import annotations

import contextlib
import dataclasses
import io
import os
import subprocess
import sys
import time
import unittest
from datetime import datetime
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_hilo_unidad import FARO, Unidad  # noqa: E402

from telar import config as mod_config  # noqa: E402
from telar import copias, novedades  # noqa: E402
from telar.ordenes import hilo as orden  # noqa: E402
from telar.servicios import actuar, tipos  # noqa: E402

#: cuándo se dejó el hilo, y después de eso: las fechas de los commits y de las tareas son fijas
DEJADO = datetime(2026, 10, 12, 18, 0)
AHORA = datetime(2026, 10, 20, 9, 0)


class ConNota(Unidad):
    def setUp(self):
        super().setUp()
        self.hilo("Faro", sid="s-faro", archivado=True)
        self.dejar(DEJADO)
        self.git(5, "commit", "-q", "--amend", "--no-edit")  # el primer commit, también de antes de dejarlo

    def git(self, dia: int, *args: str) -> None:
        fecha = f"2026-10-{dia:02d}T12:00:00"
        subprocess.run(["git", "-C", str(self.obras), "-c", "user.name=ana", "-c", "user.email=ana@ejemplo.invalid", *args],
                       check=True, env={**os.environ, "GIT_AUTHOR_DATE": fecha, "GIT_COMMITTER_DATE": fecha})

    def dejar(self, cuando: datetime) -> None:
        self.est.anotar_actividad("Faro", cuando)
        iso = cuando.astimezone().isoformat()
        (self.claude / "projects" / "p" / "s-faro.jsonl").write_text(
            '{"type":"user","timestamp":"%s","message":{"content":"hola"}}\n' % iso)

    def commit(self, asunto: str, archivo: str, dia: int, texto: str = "x") -> None:
        ruta = self.obras / archivo
        ruta.parent.mkdir(parents=True, exist_ok=True)
        ruta.write_text(texto)
        self.git(dia, "add", "-A")
        self.git(dia, "commit", "-qm", asunto)

    def tarea(self, id: str, titulo: str, *, creada: str, cerrada: str = "", historia: str = "", unidad: str = "faro") -> None:
        (self.obras / "proyectos" / unidad / "tareas").mkdir(parents=True, exist_ok=True)
        (self.obras / "proyectos" / unidad / "tareas" / f"{id}.md").write_text(
            f"---\ntitulo: {titulo}\nestado: {'hecha' if cerrada else 'activa'}\ncreada: {creada}\n"
            + (f"cerrada: {cerrada}\n" if cerrada else "") + f"---\n\n## Historia\n\n{historia}")

    def nota(self) -> str:
        tel = self.tel()
        return novedades.de_hilo(self.ctx, tel, tel.por_nombre("Faro"), AHORA.timestamp())

    def con(self, **hilos) -> None:
        self.ctx.config = dataclasses.replace(self.ctx.config, hilos=dataclasses.replace(self.ctx.config.hilos, **hilos))


class LaNota(ConNota):
    def test_las_tareas_y_los_commits_desde_que_se_dejo(self):
        self.tarea("far-aaaa", "Pedir la lámpara", creada="2026-10-15")
        self.tarea("far-bbbb", "Medir la base", creada="2026-10-02", cerrada="2026-10-14")
        self.tarea("far-cccc", "Lijar la puerta", creada="2026-10-13", cerrada="2026-10-16")
        self.commit("faro: el plano nuevo", "proyectos/faro/plano.md", 14)
        nota = self.nota()
        self.assertTrue(nota.startswith(f"[telar] Lo que cambió en {FARO} desde la última actividad de esta conversación "
                                        "(12/10/2026 18:00):\n"), nota)
        self.assertIn("- Tareas que se abrieron: far-aaaa «Pedir la lámpara».", nota)
        self.assertIn("- Tareas que se cerraron: far-bbbb «Medir la base»; far-cccc «Lijar la puerta».", nota)
        self.assertRegex(nota, r"- Commits en su carpeta: [0-9a-f]{7,} «faro: el plano nuevo»\.")

    def test_sin_cambios_nada(self):
        self.commit("molino: otra cosa", "proyectos/molino/plano.md", 14)
        self.tarea("mol-aaaa", "Del molino", creada="2026-10-15", unidad="molino")
        self.assertEqual(self.nota(), "")

    def test_lo_de_antes_no_cuenta(self):
        self.commit("faro: de antes", "proyectos/faro/plano.md", 11)
        self.tarea("far-aaaa", "De antes", creada="2026-10-11")
        # del mismo día solo se sabe el día: pudo ser antes
        self.tarea("far-bbbb", "Del mismo día", creada="2026-10-12")
        # cerrada ese día, con hora: una antes y una después
        self.tarea("far-cccc", "Cerrada antes", creada="2026-10-02", cerrada="2026-10-12", historia="- 2026-10-12 09:00 [completada] x\n")
        self.assertEqual(self.nota(), "")
        self.tarea("far-dddd", "Cerrada después", creada="2026-10-02", cerrada="2026-10-12", historia="- 2026-10-12 21:00 [completada] x\n")
        self.assertIn("se cerraron: far-dddd «Cerrada después».", self.nota())

    def test_una_reabierta(self):
        self.tarea("far-aaaa", "Vuelve", creada="2026-10-02", historia="- 2026-10-15 10:00 [mover] reabierta\n")
        self.assertIn("se abrieron: far-aaaa", self.nota())

    def test_los_commits_que_solo_anotan_tareas_no(self):
        self.commit("tareas: far-aaaa anotar", "proyectos/faro/tareas/far-aaaa.md", 14,
                    "---\ntitulo: X\nestado: activa\ncreada: 2026-10-02\n---\n")
        self.assertEqual(self.nota(), "")

    def test_con_tope_y_cuantos_mas(self):
        for i in range(novedades.TOPE + 3):
            self.commit(f"faro: cambio {i}", "proyectos/faro/plano.md", 14, str(i))
        nota = self.nota()
        self.assertEqual(nota.count("faro: cambio"), novedades.TOPE)
        self.assertIn("; y 3 más.", nota)

    def test_quieto_menos_de_lo_que_se_dijo_o_apagada(self):
        self.commit("faro: el plano nuevo", "proyectos/faro/plano.md", 14)
        self.assertTrue(self.nota())
        for hilos in ({"novedades_tras": 0}, {"novedades_tras": 30 * 86400.0}):
            self.con(**hilos)
            self.assertEqual(self.nota(), "")
        self.assertEqual(mod_config.Hilos().novedades_tras, 86400)
        self.assertEqual(mod_config.desde_dict({"hilos": {"novedades_tras": "3d"}}).hilos.novedades_tras, 3 * 86400)

    def test_cuenta_lo_ultimo_escrito_en_su_conversacion(self):
        self.commit("faro: el plano nuevo", "proyectos/faro/plano.md", 14)
        self.dejar(datetime(2026, 10, 16))
        self.est.anotar_actividad("Faro", DEJADO)
        self.assertEqual(self.nota(), "")

    def test_solo_el_de_una_unidad_y_con_conversacion(self):
        self.commit("faro: el plano nuevo", "proyectos/faro/plano.md", 14)
        self.est.colgar("Faro", "Molino")
        self.assertEqual(self.nota(), "")
        self.est.colgar("Faro", "")
        self.assertTrue(self.nota())
        (self.claude / "projects" / "p" / "s-faro.jsonl").unlink()
        self.assertEqual(self.nota(), "", "uno nuevo arranca con su ficha")

    def test_desde_la_copia_si_su_agente_la_borro(self):
        self.commit("faro: el plano nuevo", "proyectos/faro/plano.md", 14)
        copias.del_hilo(self.ctx.config, self.est, "Faro")
        (self.claude / "projects" / "p" / "s-faro.jsonl").unlink()
        self.assertIn("(12/10/2026 18:00)", self.nota())

    def test_el_de_una_idea_dice_lo_suyo(self):
        self.escribir({"casa/.telar/productos.yaml": "productos:\n  arquetipo: proyecto\n  nombre: obras\n"})
        idea = "---\ntitulo: Lámpara nueva\nestado: idea\n---\n"
        self.commit("idea: otra", "proyectos/faro/backlog/I02.md", 14, idea)
        self.commit("idea: más luz", "proyectos/faro/backlog/I01.md", 14, idea)
        self.tarea("far-aaaa", "Del proyecto", creada="2026-10-15")
        self.tarea("far-bbbb", "De la idea", creada="2026-10-15")
        archivo = self.faro / "tareas" / "far-bbbb.md"
        archivo.write_text(archivo.read_text().replace("estado:", f"origen: idea:{FARO}/I01\nestado:"))
        self.est.vincular("Faro", f"{FARO}/backlog/I01.md")
        nota = self.nota()
        self.assertIn("se abrieron: far-bbbb «De la idea».", nota)
        self.assertIn("más luz", nota)
        self.assertNotIn("idea: otra", nota)

    def test_sin_poder_leer_las_tareas_lo_dice(self):
        self.commit("faro: el plano nuevo", "proyectos/faro/plano.md", 14)
        with mock.patch.object(tipos, "lista", side_effect=RuntimeError("no contesta")):
            self.assertIn("no se pudieron leer", self.nota())

    def test_las_tareas_no_lo_cuelgan(self):
        with mock.patch.object(novedades, "PLAZO", 0.1), \
                mock.patch.object(tipos, "lista", side_effect=lambda *a, **k: time.sleep(1)):
            antes = time.time()
            self.assertEqual(novedades._tareas_a_tiempo(self.ctx, FARO, {FARO}, 0.0), ([], [], True))
            self.assertLess(time.time() - antes, 0.9)


class ElPrimerMensaje(ConNota):
    def setUp(self):
        super().setUp()
        self.commit("faro: el plano nuevo", "proyectos/faro/plano.md", 14)

    def comando(self) -> str:
        return self.mux.abiertos[-1][1].replace("'\"'\"'", "'")

    def test_abrir_la_unidad_lo_retoma_con_la_nota(self):
        r = self.abrir()
        self.assertEqual((r["hecho"], r["mensaje"]), ("retomado", ""))
        self.assertIn("--resume s-faro", self.comando())
        self.assertIn("el plano nuevo", self.comando())
        self.assertIn("no hagas nada con esto", self.comando())

    def test_con_un_pedido_van_los_dos_primero_la_nota(self):
        self.assertEqual(self.abrir(texto="revisa el muelle")["mensaje"], "revisa el muelle")
        comando = self.comando()
        self.assertEqual(comando.count("--resume"), 1)
        self.assertLess(comando.index("el plano nuevo"), comando.index("revisa el muelle"))
        self.assertNotIn("no hagas nada", comando)

    def test_una_orden_del_agente_va_primero(self):
        tel = self.tel()
        texto = novedades.con_nota(self.ctx, tel, tel.por_nombre("Faro"), "/revisar plano.md")
        self.assertTrue(texto.startswith("/revisar plano.md\n\n[telar] "), texto)

    def test_lo_que_se_le_manda_desde_la_pagina_tambien(self):
        tel = self.tel()
        r = actuar._retomar(self.ctx, tel, tel.por_nombre("Faro"), "revisa el muelle", escribir=False)
        self.assertEqual((r.como, r.prompt), ("retomado", "revisa el muelle"))
        self.assertIn("el plano nuevo", self.comando())

    def test_uno_cerrado_sin_archivar_tambien(self):
        self.est.desarchivar("Faro")
        self.abrir()
        self.assertIn("el plano nuevo", self.comando())

    def test_los_que_se_reabren_de_una_vez_no(self):
        tel = self.tel()
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(orden._retomar(self.ctx, tel, tel.por_nombre("Faro"), con_nota=False), 0)
        self.assertNotIn("[telar]", self.comando())

    def test_si_falla_se_retoma_igual(self):
        with mock.patch.object(novedades, "de_hilo", side_effect=RuntimeError("se rompió")):
            self.assertEqual(self.abrir(texto="revisa")["hecho"], "retomado")
        self.assertNotIn("[telar]", self.comando())


if __name__ == "__main__":
    unittest.main()
