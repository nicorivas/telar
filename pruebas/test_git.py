"""`telar commit`: solo las rutas dadas, sin pisar lo ajeno, y las carreras de push se reintentan.

Con repositorios de verdad en una carpeta temporal: un remoto pelado y dos copias que escriben a la vez,
como el laptop y el servidor sobre un mismo repositorio.
"""

from __future__ import annotations

import contextlib
import fcntl
import io
import json
import shutil
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import git
from telar.ordenes import commit as orden_commit


def sh(carpeta: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(carpeta), *args], check=True, capture_output=True, text=True).stdout


@unittest.skipUnless(shutil.which("git"), "sin git")
class Commit(Prueba):
    def setUp(self):
        super().setUp()
        self.base = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.base, ignore_errors=True)
        origen = self.base / "origen.git"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(origen)], check=True)
        self.a, self.b = self.base / "a", self.base / "b"
        for c in (self.a, self.b):
            subprocess.run(["git", "clone", "-q", str(origen), str(c)], check=True, capture_output=True)
            sh(c, "config", "user.email", "x@x"), sh(c, "config", "user.name", "x")
            sh(c, "checkout", "-q", "-b", "main")
        (self.a / "uno.md").write_text("uno\n")
        (self.a / "otro.md").write_text("otro\n")
        sh(self.a, "add", "."), sh(self.a, "commit", "-qm", "inicio"), sh(self.a, "push", "-q", "-u", "origin", "main")
        sh(self.b, "pull", "-q", "origin", "main"), sh(self.b, "branch", "-q", "-u", "origin/main")

    def commit(self, carpeta: Path, rutas: list[str], mensaje="m", subir=True):
        res = git.commitear([carpeta / r for r in rutas], mensaje)
        return git.subir(res, esperas=(0, 0)) if subir and res.estado != "fallo" else res

    def test_commitea_solo_lo_dado_y_los_nuevos_entran(self):
        (self.a / "nuevo.md").write_text("nuevo\n")
        (self.a / "otro.md").write_text("a medias, de otro\n")
        (self.a / "suelto.md").write_text("de otro\n")
        res = self.commit(self.a, ["nuevo.md"])
        self.assertEqual(res.estado, "subido")
        self.assertEqual(sh(self.a, "show", "--name-only", "--format=", "HEAD").split(), ["nuevo.md"])
        self.assertIn(" M otro.md", sh(self.a, "status", "--porcelain"))
        self.assertIn("?? suelto.md", sh(self.a, "status", "--porcelain"))

    def test_un_borrado_se_commitea_como_borrado(self):
        (self.a / "uno.md").unlink()
        res = self.commit(self.a, ["uno.md"], subir=False)
        self.assertEqual(res.estado, "commiteado")
        self.assertNotIn("uno.md", sh(self.a, "ls-files"))

    def test_una_carpeta_que_solo_se_movio_se_commitea(self):
        # con detección de renombres, `diff --cached --quiet` daba por igual una carpeta movida sin cambios (un agente
        # a `_eliminados/`): «nada que commitear» y el movimiento no llegaba a la otra copia
        (self.a / "carpeta").mkdir()
        (self.a / "carpeta" / "x.md").write_text("x\n")
        self.commit(self.a, ["carpeta"])
        (self.a / "_aparte").mkdir()
        shutil.move(str(self.a / "carpeta"), str(self.a / "_aparte" / "carpeta"))
        res = self.commit(self.a, ["carpeta", "_aparte/carpeta"])
        self.assertEqual(res.estado, "subido", res.detalle)
        self.assertEqual(sh(self.a, "status", "--porcelain"), "")
        sh(self.b, "pull", "-q")
        self.assertTrue((self.b / "_aparte" / "carpeta" / "x.md").is_file())
        self.assertFalse((self.b / "carpeta").exists())

    def test_lo_ya_borrado_con_git_rm_tambien_entra(self):
        sh(self.a, "rm", "-q", "uno.md")
        (self.a / "nuevo.md").write_text("n\n")
        res = self.commit(self.a, ["uno.md", "nuevo.md"], subir=False)
        self.assertEqual(res.estado, "commiteado")
        self.assertEqual(sorted(sh(self.a, "show", "--name-only", "--format=", "HEAD").split()), ["nuevo.md", "uno.md"])

    def test_un_nombre_imposible_no_es_un_traceback(self):
        self.assertEqual(git.commitear([Path("x" * 2000)], "m").estado, "fallo")

    def test_no_toca_lo_marcado_skip_worktree(self):
        sh(self.a, "update-index", "--skip-worktree", "otro.md")
        (self.a / "otro.md").unlink()  # como en un disco que no acepta su nombre
        (self.a / "nuevo.md").write_text("n\n")
        self.commit(self.a, ["."], subir=False)
        self.assertIn("otro.md", sh(self.a, "ls-files"))

    def test_nada_que_commitear(self):
        self.assertEqual(self.commit(self.a, ["uno.md"], subir=False).estado, "nada")

    def test_si_otro_subio_antes_integra_y_sube(self):
        (self.b / "de-b.md").write_text("b\n")
        self.assertEqual(self.commit(self.b, ["de-b.md"]).estado, "subido")
        (self.a / "otro.md").write_text("a medias\n")  # sucio de aquí, que lo de b no toca
        (self.a / "de-a.md").write_text("a\n")
        res = self.commit(self.a, ["de-a.md"])
        self.assertEqual(res.estado, "subido")
        self.assertEqual(res.commit, sh(self.a, "rev-parse", "--short", "HEAD").strip())  # el de después del rebase
        self.assertTrue((self.a / "de-b.md").exists())
        self.assertEqual((self.a / "otro.md").read_text(), "a medias\n")
        self.assertEqual(sh(self.a, "stash", "list"), "")

    # ── subir lo propio aunque lo que llega toque lo sucio de otro: aparte, sin tocar el árbol ──

    def _llega_algo_que_toca_lo_sucio(self, propio: str = "de-a.md"):
        """B sube un cambio a otro.md; A lo tiene sin commitear (con algo en el índice y algo que no) y commitea `propio`."""
        (self.b / "otro.md").write_text("de b\n")
        self.commit(self.b, ["otro.md"])
        (self.a / "otro.md").write_text("puesto en el índice\n")
        sh(self.a, "add", "otro.md")
        (self.a / "otro.md").write_bytes(b"a medias, de otro hilo\r\n\xff")
        (self.a / propio).write_text("a\n")
        return git.commitear([self.a / propio], "lo mío")

    def _arbol(self) -> tuple:
        """Lo que no se toca: los bytes, el índice, la rama, los stash."""
        return ((self.a / "otro.md").read_bytes(), sh(self.a, "ls-files", "-s"), sh(self.a, "status", "--porcelain"),
                sh(self.a, "rev-parse", "HEAD"), sh(self.a, "stash", "list"))

    def test_si_lo_que_llega_toca_algo_sucio_de_aqui_sube_aparte_sin_tocarlo(self):
        res = self._llega_algo_que_toca_lo_sucio()
        antes = self._arbol()
        res = git.subir(res, esperas=(0, 0))
        self.assertEqual((res.estado, res.subido, res.como, res.subidos), ("subido", True, "aparte", 1), res.detalle)
        self.assertEqual(self._arbol(), antes)
        self.assertIn("otro.md", res.detalle)
        # arriba, lo de los dos; aquí, atrás y no divergido, con el mismo hash
        sh(self.b, "pull", "-q", "--ff-only")
        self.assertEqual(((self.b / "de-a.md").read_text(), (self.b / "otro.md").read_text()), ("a\n", "de b\n"))
        self.assertEqual(sh(self.a, "rev-list", "--count", "origin/main..HEAD").strip(), "0")
        self.assertTrue(sh(self.a, "rev-parse", "origin/main").startswith(res.fusion))
        self.assertEqual(res.commit, sh(self.a, "rev-parse", "--short", "HEAD").strip())
        # el primer padre es lo que había arriba
        self.assertEqual(sh(self.a, "log", "-1", "--format=%s", "origin/main^1").strip(), "m")
        # otro commit, con lo sucio todavía ahí: igual; y sin nada nuevo, ya estaba arriba
        (self.a / "de-a.md").write_text("a2\n")
        self.assertEqual(self.commit(self.a, ["de-a.md"]).como, "aparte")
        res = git.subir(git.Resultado(repo=str(self.a), estado="nada"), esperas=(0,))
        self.assertEqual((res.estado, res.subidos, res.como), ("subido", 0, ""))
        self.assertIn("queda atrás", res.detalle)
        # cuando lo sucio ya no estorba, se pone al día por el camino de siempre, sin commits repetidos
        sh(self.a, "checkout", "-q", "HEAD", "--", "otro.md")
        (self.a / "de-a.md").write_text("a3\n")
        res = self.commit(self.a, ["de-a.md"], "el tercero")
        self.assertEqual((res.estado, res.como, res.subidos), ("subido", "", 1), res.detalle)
        self.assertEqual((self.a / "otro.md").read_text(), "de b\n")
        self.assertEqual(sh(self.a, "log", "--format=%s").splitlines().count("lo mío"), 1)

    def test_aparte_no_necesita_el_indice(self):
        res = self._llega_algo_que_toca_lo_sucio()
        (self.a / ".git" / "index.lock").touch()  # otro hilo lo tiene tomado
        self.assertEqual(git.subir(res, esperas=(0,)).como, "aparte")

    def test_si_otro_no_suelta_el_indice_tambien_sube_aparte(self):
        (self.b / "de-b.md").write_text("b\n")
        self.commit(self.b, ["de-b.md"])
        (self.a / "de-a.md").write_text("a\n")
        res = git.commitear([self.a / "de-a.md"], "m")
        (self.a / "otro.md").write_text("a medias\n")
        (self.a / ".git" / "index.lock").touch()
        with mock.patch.object(git, "_esperar") as esperar:
            res = git.subir(res, esperas=(0,))
        self.assertEqual(esperar.call_count, len(git.ESPERAS_INDICE))
        self.assertIn("otro tiene tomado el índice", res.detalle)
        self.assertEqual((res.estado, res.como), ("subido", "aparte"), res.detalle)
        self.assertEqual((self.a / "otro.md").read_text(), "a medias\n")

    def test_si_aparte_choca_queda_local_y_dice_en_que(self):
        (self.b / "uno.md").write_text("de b\n")
        self.commit(self.b, ["uno.md"])
        res = self._llega_algo_que_toca_lo_sucio("uno.md")
        antes, arriba = self._arbol(), sh(self.b, "rev-parse", "HEAD")
        res = git.subir(res, esperas=(0, 0))
        self.assertEqual((res.estado, res.subido, res.como), ("choque", False, ""))
        self.assertEqual(git.motivo_corto(res.json()), "choca con lo de arriba en uno.md")
        self.assertIn("otro.md", res.detalle)
        self.assertEqual(self._arbol(), antes)
        self.assertEqual(sh(self.a, "ls-remote", "origin", "main").split()[0], arriba.strip())

    def test_aparte_corre_el_pre_push_y_si_rechaza_queda_local(self):
        res = self._llega_algo_que_toca_lo_sucio()
        h = self.a / ".git" / "hooks" / "pre-push"
        h.write_text("#!/bin/sh\ncat > .git/vio\necho 'main está cerrada' >&2\nexit 1\n")
        h.chmod(0o755)
        antes = self._arbol()
        res = git.subir(res, esperas=(0, 0))
        self.assertEqual((res.estado, res.hook, res.como, res.intentos), ("fallo", "pre-push", "", 1))
        self.assertEqual(git.motivo_corto(res.json()), "lo rechazó el pre-push del repositorio: main está cerrada")
        self.assertIn("refs/heads/main", (self.a / ".git" / "vio").read_text())
        self.assertEqual(self._arbol(), antes)
        h.unlink()
        self.assertEqual(git.subir(res, esperas=(0,)).como, "aparte")

    def test_aparte_reintenta_la_carrera_con_lo_que_llego_entre_medio(self):
        res = self._llega_algo_que_toca_lo_sucio()
        real, veces = git._git_con_hooks, []

        def otro_antes(repo, *args, **k):  # B sube justo antes que A
            if args[:1] == ("push",) and not veces:
                veces.append(1)
                (self.b / "mas.md").write_text("más\n")
                sh(self.b, "add", "mas.md"), sh(self.b, "commit", "-qm", "más"), sh(self.b, "push", "-q")
            return real(repo, *args, **k)

        with mock.patch.object(git, "_git_con_hooks", side_effect=otro_antes):
            res = git.subir(res, esperas=(0, 0))
        self.assertEqual((res.estado, res.como, res.intentos), ("subido", "aparte", 2), res.detalle)
        self.assertEqual([x for x in sh(self.a, "ls-tree", "--name-only", "origin/main").split() if x.endswith(".md") and x != "README.md"],
                         ["de-a.md", "mas.md", "otro.md", "uno.md"])

    def test_aparte_desde_un_worktree(self):
        w = self.base / "w"
        sh(self.a, "worktree", "add", "-q", "-b", "rama", str(w)), sh(w, "push", "-q", "-u", "origin", "rama")
        sh(self.b, "fetch", "-q"), sh(self.b, "checkout", "-q", "rama")
        (self.b / "otro.md").write_text("de b\n")
        self.commit(self.b, ["otro.md"])
        (w / "otro.md").write_text("a medias\n"), (w / "de-w.md").write_text("w\n")
        antes = sh(self.a, "status", "--porcelain"), sh(self.a, "rev-parse", "HEAD")
        res = self.commit(w, ["de-w.md"])
        self.assertEqual((res.estado, res.como, res.rama), ("subido", "aparte", "rama"), res.detalle)
        self.assertEqual((w / "otro.md").read_text(), "a medias\n")
        self.assertEqual((sh(self.a, "status", "--porcelain"), sh(self.a, "rev-parse", "HEAD")), antes)

    def test_al_dia_no_sube_nada_y_dice_por_que(self):
        self._llega_algo_que_toca_lo_sucio()
        arriba = sh(self.b, "rev-parse", "HEAD")
        res = git.al_dia(self.a)
        self.assertEqual(res.estado, "choque")
        self.assertEqual(sh(self.a, "ls-remote", "origin", "main").split()[0], arriba.strip())

    def test_la_orden_dice_y_anota_que_subio_aparte(self):
        self._llega_algo_que_toca_lo_sucio()
        (self.a / "nota.md").write_text("n\n")
        codigo, salida, _ = self.orden(["--automatico", "--marca", "0123456789ab", "-m", "tareas: T1 completar", "--", "nota.md"], en=self.a)
        self.assertEqual(codigo, 0)
        self.assertIn("subió aparte", salida)
        d = json.loads((self.base / "estado" / "commits.log").read_text())
        self.assertEqual((d["estado"], d["subido"], d["como"], d["marcas"]), ("subido", True, "aparte", ["0123456789ab"]))
        self.assertTrue(sh(self.a, "rev-parse", "origin/main").startswith(d["fusion"]))

    # ── integrar sin sacar del árbol lo sin commitear de otros ──
    #
    # Antes se apartaba a un stash mientras se rebasaba: en esa ventana los archivos volvían al contenido de HEAD, y otra
    # sesión que escribía uno lo releía así y le aplicaba solo su último cambio. Ahora el rebase es en la base de objetos y
    # la rama se mueve sin sacar nada. `_durante` hace lo que otra sesión haría en un punto de la integración.

    def _otro_subio_y_aqui_hay_cosas_a_medias(self):
        (self.b / "de-b.md").write_text("b\n")
        self.commit(self.b, ["de-b.md"])
        (self.a / "puesto.md").write_text("puesto en el índice\n")
        sh(self.a, "add", "puesto.md")
        (self.a / "puesto.md").write_text("puesto en el índice\ny más, sin agregar\n")
        (self.a / "otro.md").write_text("a medias, de otro hilo\n")
        (self.a / "uno.md").write_bytes(b"uno, a medias\r\n\xff")
        (self.a / "de-a.md").write_text("a\n")

    def _lo_ajeno(self) -> tuple:
        """Lo sin commitear de otros, byte a byte, y lo que tienen en el índice."""
        return (tuple((self.a / f).read_bytes() for f in ("otro.md", "uno.md", "puesto.md")),
                sh(self.a, "ls-files", "-s", "otro.md", "uno.md", "puesto.md"))

    @contextlib.contextmanager
    def _durante(self, nombre: str, hacer):
        """Corre `hacer()` justo antes de cada llamada a `git.<nombre>`."""
        real = getattr(git, nombre)

        def con(*args, **k):
            hacer()
            return real(*args, **k)

        with mock.patch.object(git, nombre, side_effect=con):
            yield

    def test_lo_que_otro_escribe_mientras_se_integra_se_suma_a_lo_que_tenia(self):
        # la carrera del 30-dic: la otra sesión relee su archivo y le agrega su último cambio, en medio de la integración
        self._otro_subio_y_aqui_hay_cosas_a_medias()

        def otra_sesion(que: str):
            def hacer():
                f = self.a / "otro.md"
                f.write_text(f.read_text() + que)
            return hacer

        with self._durante("_rebasar_aparte", otra_sesion("y unas fechas\n")), \
                self._durante("_mover", otra_sesion("y otras fechas\n")):
            res = self.commit(self.a, ["de-a.md"])
        self.assertEqual((res.estado, res.como), ("subido", ""), res.detalle)
        self.assertEqual((self.a / "otro.md").read_text(), "a medias, de otro hilo\ny unas fechas\ny otras fechas\n")
        self.assertTrue((self.a / "de-b.md").exists())  # y sí se integró
        self.assertEqual(sh(self.a, "stash", "list"), "")

    def test_lo_ajeno_no_sale_del_arbol_en_ningun_momento(self):
        self._otro_subio_y_aqui_hay_cosas_a_medias()
        antes, vistos = self._lo_ajeno(), []
        real = git._git

        def mirando(repo, *args, **k):  # antes y después de cada orden de git de la integración
            vistos.append(self._lo_ajeno())
            r = real(repo, *args, **k)
            vistos.append(self._lo_ajeno())
            return r

        res = git.commitear([self.a / "de-a.md"], "lo mío")
        with mock.patch.object(git, "_git", side_effect=mirando), self._durante("_mover", lambda: vistos.append(self._lo_ajeno())):
            res = git.subir(res, esperas=(0, 0))
        self.assertEqual((res.estado, res.como), ("subido", ""), res.detalle)
        self.assertGreater(len(vistos), 10)
        self.assertEqual(set(vistos), {antes})
        self.assertEqual(self._lo_ajeno(), antes)
        self.assertEqual(sh(self.a, "status", "--porcelain").splitlines(), [" M otro.md", "AM puesto.md", " M uno.md"])
        self.assertFalse((self.a / ".git" / "index.lock").exists())

    def test_varios_commits_propios_se_rebasan_con_su_autor_su_fecha_y_su_mensaje(self):
        self._otro_subio_y_aqui_hay_cosas_a_medias()
        for i, (autor, fecha, mensaje) in enumerate((
                ("Ñandú <n@x>", "2026-01-02T03:04:05+05:30", "primero"),
                ("Otra <o@x>", "2025-06-07T08:09:10-04:00", "segundo\n\ncon cuerpo, y una línea con espacios al final   \n"),
                ("x <x@x>", "2024-12-31T23:59:59+00:00", "tercero"))):
            (self.a / f"c{i}.md").write_text(f"{i}\n")
            sh(self.a, "add", f"c{i}.md")
            sh(self.a, "commit", "-q", "--author", autor, "--date", fecha, "-m", mensaje, "--", f"c{i}.md")
        formato = "--format=%an%x00%ae%x00%ad%x00%B%x01"

        def propios(desde: str) -> str:
            return sh(self.a, "log", "--date=raw", formato, f"{desde}..HEAD")

        antes, lo_ajeno = propios("origin/main"), self._lo_ajeno()
        res = git.subir(git.Resultado(repo=str(self.a), estado="nada"), esperas=(0,))
        self.assertEqual((res.estado, res.como, res.subidos), ("subido", "", 3), res.detalle)
        arriba_antes = sh(self.b, "rev-parse", "HEAD").strip()
        self.assertEqual(sh(self.a, "rev-parse", "HEAD~3").strip(), arriba_antes)  # encima de lo de b, en orden
        self.assertEqual(propios(arriba_antes), antes)
        self.assertEqual(sh(self.a, "log", "-3", "--format=%cn").split(), ["x", "x", "x"])  # commitea quien integra
        self.assertEqual(self._lo_ajeno(), lo_ajeno)
        self.assertEqual(sh(self.a, "rev-parse", "HEAD"), sh(self.a, "rev-parse", "origin/main"))

    def test_un_commit_propio_que_ya_esta_arriba_no_se_repite(self):
        (self.b / "x.md").write_text("x\n")
        self.commit(self.b, ["x.md"])
        (self.a / "x.md").write_text("x\n")
        sh(self.a, "add", "x.md"), sh(self.a, "commit", "-qm", "lo mismo, aquí")
        (self.a / "y.md").write_text("y\n")
        res = self.commit(self.a, ["y.md"], "y")
        self.assertEqual((res.estado, res.subidos), ("subido", 1), res.detalle)
        self.assertEqual(sh(self.a, "log", "--format=%s", "-3").split("\n")[:2], ["y", "m"])

    def test_si_el_rebase_choca_con_lo_propio_nada_cambia(self):
        (self.b / "uno.md").write_text("de b\n")
        self.commit(self.b, ["uno.md"])
        (self.a / "uno.md").write_text("de a\n")
        res = git.commitear([self.a / "uno.md"], "lo mío")
        (self.a / "otro.md").write_text("a medias, de otro hilo\n")
        (self.a / "puesto.md").write_text("en el índice\n"), sh(self.a, "add", "puesto.md")

        def todo() -> tuple:
            return ((self.a / "uno.md").read_bytes(), (self.a / "otro.md").read_bytes(), sh(self.a, "ls-files", "-s"),
                    sh(self.a, "status", "--porcelain"), sh(self.a, "rev-parse", "HEAD"), sh(self.a, "symbolic-ref", "HEAD"),
                    sh(self.a, "stash", "list"), sorted(p.name for p in (self.a / ".git").iterdir() if p.name != "FETCH_HEAD"))

        antes = todo()
        res = git.subir(res, esperas=(0, 0))
        self.assertEqual((res.estado, res.subido), ("choque", False))
        self.assertEqual(git.motivo_corto(res.json()), "choca con lo de arriba en uno.md")
        self.assertEqual(todo(), antes)
        res = git.al_dia(self.a)
        self.assertEqual(res.estado, "choque")
        self.assertEqual(todo(), antes)

    def test_lo_que_llega_y_alguien_ensucia_entre_la_revision_y_el_movimiento_no_se_pisa_y_sube_aparte(self):
        (self.b / "uno.md").write_text("de b\n")
        (self.b / "nuevo.md").write_text("nuevo, de b\n")
        self.commit(self.b, ["uno.md", "nuevo.md"])
        for quien, que in (("uno.md", "lo escribió otro, recién\n"), ("nuevo.md", "sin rastrear, de otro\n")):
            with self.subTest(quien):
                sh(self.a, "reset", "-q", "--hard", "HEAD"), sh(self.a, "clean", "-qfd")
                (self.a / "de-a.md").write_text(f"a {quien}\n")
                res = git.commitear([self.a / "de-a.md"], f"lo mío {quien}")
                punta = self.head()
                with self._durante("_mover", lambda: (self.a / quien).write_text(que)):
                    res = git.subir(res, esperas=(0, 0))
                self.assertEqual((res.estado, res.como), ("subido", "aparte"), res.detalle)
                self.assertIn(quien, res.detalle)
                self.assertEqual((self.a / quien).read_text(), que)
                self.assertEqual(self.head(), punta)  # la rama, donde estaba
                self.assertFalse((self.a / ".git" / "index.lock").exists())
                self.assertEqual(sh(self.a, "show", f"origin/main:de-a.md"), f"a {quien}\n")
                self.assertEqual(sh(self.a, "show", "origin/main:uno.md"), "de b\n")

    def test_al_dia_con_lo_mismo(self):
        self._otro_subio_y_aqui_hay_cosas_a_medias()
        (self.a / "de-a.md").unlink()
        antes = self._lo_ajeno()

        def otra_sesion():
            f = self.a / "otro.md"
            f.write_text(f.read_text() + "y unas fechas\n")

        with self._durante("_mover", otra_sesion):
            res = git.al_dia(self.a)
        self.assertEqual((res.estado, res.intentos), ("integrado", 1), res.detalle)
        self.assertEqual((self.a / "otro.md").read_text(), "a medias, de otro hilo\ny unas fechas\n")
        self.assertEqual((self._lo_ajeno()[0][1:], self._lo_ajeno()[1]), (antes[0][1:], antes[1]))
        # lo que llega y alguien ensucia entre medio: choque, y no se pisa
        (self.b / "uno.md").write_text("de b\n")
        self.commit(self.b, ["uno.md"])
        sh(self.a, "checkout", "-q", "--", "uno.md")
        punta = self.head()
        with self._durante("_mover", lambda: (self.a / "uno.md").write_text("de otro, recién\n")):
            res = git.al_dia(self.a)
        self.assertEqual(res.estado, "choque")
        self.assertTrue(res.detalle.startswith(git.PISARIA), res.detalle)
        self.assertEqual(((self.a / "uno.md").read_text(), self.head()), ("de otro, recién\n", punta))

    def test_si_otro_commitea_a_mano_mientras_se_integra_su_commit_no_se_pierde(self):
        self._otro_subio_y_aqui_hay_cosas_a_medias()
        res = git.commitear([self.a / "de-a.md"], "lo mío")

        def a_mano():  # un `git commit` sin telar, que no respeta su candado
            if sh(self.a, "log", "-1", "--format=%s").strip() != "a mano":
                (self.a / "mano.md").write_text("m\n")
                sh(self.a, "add", "mano.md"), sh(self.a, "commit", "-qm", "a mano", "--", "mano.md")

        with self._durante("_mover", a_mano):
            res = git.subir(res, esperas=(0, 0))
        self.assertEqual((res.estado, res.como), ("subido", "aparte"), res.detalle)
        self.assertEqual(sh(self.a, "log", "--format=%s", "-2").split("\n")[:2], ["a mano", "lo mío"])
        self.assertIn("mano.md", sh(self.a, "ls-tree", "--name-only", "origin/main"))

    def test_si_la_rama_se_mueve_sin_el_indice_el_arbol_vuelve(self):
        # algo que mueve la rama sin tomar el index.lock (un update-ref): el update-ref de telar, contra el valor viejo, no
        # pasa, y lo que read-tree ya había puesto en el árbol vuelve
        self._otro_subio_y_aqui_hay_cosas_a_medias()
        res = git.commitear([self.a / "de-a.md"], "lo mío")
        antes, real = self._lo_ajeno(), git._git

        def otro_mueve(repo, *args, **k):
            if args[:1] == ("update-ref",) and "telar: integra origin/main" in args:
                arbol = real(repo, "rev-parse", "HEAD^{tree}").stdout.strip()
                otro = real(repo, "commit-tree", arbol, "-p", "HEAD", "-m", "de otro").stdout.strip()
                real(repo, "update-ref", "HEAD", otro)
            return real(repo, *args, **k)

        with mock.patch.object(git, "_git", side_effect=otro_mueve):
            res = git.subir(res, esperas=(0, 0))
        self.assertEqual((res.estado, res.como), ("subido", "aparte"), res.detalle)
        self.assertEqual(sh(self.a, "log", "-1", "--format=%s").strip(), "de otro")
        self.assertFalse((self.a / "de-b.md").exists())  # lo que read-tree había traído, fuera otra vez
        self.assertEqual(self._lo_ajeno(), antes)
        self.assertNotIn("de-b.md", sh(self.a, "status", "--porcelain"))
        self.assertFalse((self.a / ".git" / "index.lock").exists())

    def test_si_otro_tiene_tomado_el_indice_se_espera_y_se_integra(self):
        self._otro_subio_y_aqui_hay_cosas_a_medias()
        res = git.commitear([self.a / "de-a.md"], "lo mío")
        (self.a / ".git" / "index.lock").touch()
        esperas = []

        def esperar(s):  # el otro lo suelta mientras se espera
            esperas.append(s)
            (self.a / ".git" / "index.lock").unlink(missing_ok=True)

        with mock.patch.object(git, "_esperar", side_effect=esperar):
            res = git.subir(res, esperas=(0, 0))
        self.assertEqual((res.estado, res.como, len(esperas)), ("subido", "", 1), res.detalle)
        self.assertEqual((self.a / "otro.md").read_text(), "a medias, de otro hilo\n")
        self.assertTrue((self.a / "de-b.md").exists())

    def test_integrar_desde_un_worktree(self):
        w = self.base / "w"
        sh(self.a, "worktree", "add", "-q", "-b", "rama", str(w)), sh(w, "push", "-q", "-u", "origin", "rama")
        sh(self.b, "fetch", "-q"), sh(self.b, "checkout", "-q", "rama")
        (self.b / "de-b.md").write_text("b\n")
        self.commit(self.b, ["de-b.md"])
        (w / "otro.md").write_text("a medias\n"), (w / "de-w.md").write_text("w\n")
        antes = sh(self.a, "status", "--porcelain"), sh(self.a, "rev-parse", "HEAD")
        res = self.commit(w, ["de-w.md"])
        self.assertEqual((res.estado, res.como), ("subido", ""), res.detalle)
        self.assertEqual(((w / "otro.md").read_text(), (w / "de-b.md").read_text()), ("a medias\n", "b\n"))
        self.assertEqual(sh(w, "status", "--porcelain"), " M otro.md\n")
        self.assertEqual((sh(self.a, "status", "--porcelain"), sh(self.a, "rev-parse", "HEAD")), antes)

    # ── lo que quedó en un stash con un telar de antes: se sigue diciendo hasta que se devuelve ──

    def test_un_apartado_de_antes_en_el_registro_se_dice_hasta_que_se_devuelve(self):
        (self.a / "otro.md").write_text("a medias, de otro hilo\n")
        sh(self.a, "stash", "push", "-q", "-m", "telar commit 1.2: lo sin commitear, apartado mientras se integra")
        oid = sh(self.a, "rev-parse", "refs/stash").strip()
        linea = {"fecha": "2026-12-01T10:00:00", "mensaje": "tareas: T1", "repo": str(self.a), "rama": "main",
                 "rutas": ["nota.md"], "commit": "abc1234", "subido": False, "subidos": 0, "intentos": 1, "estado": "apartado",
                 "detalle": f"lo sin commitear de otros (otro.md) quedó fuera del árbol: devuélvelo con `git stash apply {oid}`",
                 "stash": oid, "apartados": ["otro.md"], "automatico": True}
        (self.base / "estado").mkdir()
        (self.base / "estado" / "commits.log").write_text(json.dumps(linea) + "\n")
        (d,) = git.sin_resolver(self.base / "estado")
        self.assertEqual(d["que"], "apartado")
        self.assertEqual(git.motivo_corto(d), "lo sin commitear de otros quedó en un stash (telar doctor dice cómo devolverlo)")
        (r,) = self._doctor()
        self.assertIn("quedó afuera lo de otros", r["dice"])
        self.assertIn(f"git stash apply {oid}", r["arreglo"])
        sh(self.a, "stash", "drop", "-q")
        self.assertEqual(git.sin_resolver(self.base / "estado"), [])

    def test_una_carrera_de_push_se_reintenta(self):
        (self.a / "de-a.md").write_text("a\n")
        res = git.commitear([self.a / "de-a.md"], "m")
        real, veces = git._git_con_hooks, []

        def falso(repo, *args, **k):
            if args[:1] == ("push",) and not veces:
                veces.append(1)
                return subprocess.CompletedProcess(args, 1, "", "! [remote rejected] main (is at c01494b but expected 4142874)")
            return real(repo, *args, **k)

        with mock.patch.object(git, "_git_con_hooks", side_effect=falso):
            res = git.subir(res, esperas=(0, 0))
        self.assertEqual((res.estado, res.intentos), ("subido", 2))

    def test_un_push_que_falla_por_otra_cosa_no_se_reintenta(self):
        (self.a / "de-a.md").write_text("a\n")
        res = git.commitear([self.a / "de-a.md"], "m")
        with mock.patch.object(git, "_git_con_hooks", side_effect=lambda repo, *a: subprocess.CompletedProcess(
                a, 128, "", "Permission denied (publickey)")):
            res = git.subir(res, esperas=(0, 0))
        self.assertEqual((res.estado, res.intentos), ("fallo", 1))

    def test_fuera_del_repositorio_no_commitea(self):
        afuera = self.base / "afuera.md"
        afuera.write_text("x")
        self.assertEqual(git.commitear([afuera], "m", repo=self.a).estado, "fallo")


    # ── la orden, desde una subcarpeta: las rutas son relativas a donde se está, como en git ──

    def _subcarpeta(self) -> Path:
        sub = self.a / "docs" / "sub"
        sub.mkdir(parents=True)
        (sub / "viejo.md").write_text("viejo\n")
        sh(self.a, "add", "."), sh(self.a, "commit", "-qm", "sub"), sh(self.a, "push", "-q")
        return sub

    def orden(self, argv: list[str], en: Path) -> tuple[int, str, str]:
        ctx = SimpleNamespace(config=SimpleNamespace(estado=str(self.base / "estado")))
        salida, errores = io.StringIO(), io.StringIO()
        with contextlib.chdir(en), contextlib.redirect_stdout(salida), contextlib.redirect_stderr(errores):
            codigo = orden_commit.main(argv, ctx)
        return codigo, salida.getvalue(), errores.getvalue()

    def head(self) -> str:
        return sh(self.a, "rev-parse", "HEAD").strip()

    def arriba(self) -> str:
        return sh(self.a, "rev-parse", "origin/main").strip()

    def test_desde_una_subcarpeta_las_rutas_relativas_a_ella_se_commitean(self):
        sub = self._subcarpeta()
        for local in (False, True):
            for caso in ("nuevo", "modificado"):
                with self.subTest(local=local, caso=caso):
                    nombre = f"{caso}-{local}.md" if caso == "nuevo" else "viejo.md"
                    with open(sub / nombre, "a") as f:
                        f.write(f"{caso} {local}\n")
                    codigo, salida, errores = self.orden(
                        ["-m", "m", *(["--local"] if local else []), "--", nombre], en=sub)
                    self.assertEqual((codigo, errores), (0, ""))
                    self.assertEqual(sh(self.a, "show", "--name-only", "--format=", "HEAD").split(), [f"docs/sub/{nombre}"])
                    self.assertIn("sin subir" if local else "subido", salida)
                    self.assertEqual(self.head() == self.arriba(), not local)
                    sh(self.a, "push", "-q")

    def test_desde_una_subcarpeta_las_rutas_relativas_a_la_raiz_no_commitean_ni_dicen_subido(self):
        # lo que pasó: un agente en una subcarpeta dio las rutas desde la raíz; telar no commiteó nada y dijo «subido»
        sub = self._subcarpeta()
        for local in (False, True):
            for caso in ("nuevo", "modificado"):
                with self.subTest(local=local, caso=caso):
                    nombre = "nuevo.md" if caso == "nuevo" else "viejo.md"
                    with open(sub / nombre, "a") as f:
                        f.write(f"{caso} {local}\n")
                    antes = self.head()
                    codigo, salida, errores = self.orden(
                        ["-m", "m", *(["--local"] if local else []), "--", f"docs/sub/{nombre}"], en=sub)
                    self.assertEqual((codigo, salida), (2, ""))
                    self.assertNotIn("subido", errores)
                    self.assertIn("no commiteé nada", errores)
                    self.assertIn(f"docs/sub/{nombre} → {nombre}", errores)  # cómo se escribe desde aquí
                    self.assertEqual(self.head(), antes)
                    self.assertIn(nombre, sh(self.a, "status", "--porcelain"))
        self.assertIn('"estado": "fallo"', (self.base / "estado" / "commits.log").read_text())

    def test_una_ruta_que_no_existe_entre_otras_no_commitea_ninguna(self):
        sub = self._subcarpeta()
        (sub / "viejo.md").write_text("cambio\n")
        antes = self.head()
        codigo, _, errores = self.orden(["-m", "m", "--", "viejo.md", "docs/sub/viejo.md"], en=sub)
        self.assertEqual(codigo, 2)
        self.assertIn("docs/sub/viejo.md → viejo.md", errores)
        self.assertEqual(self.head(), antes)

    def test_el_json_de_una_ruta_que_no_existe(self):
        sub = self._subcarpeta()
        codigo, salida, _ = self.orden(["-m", "m", "--json", "--", "docs/sub/viejo.md"], en=sub)
        res = json.loads(salida)
        self.assertEqual(codigo, 2)
        self.assertEqual((res["estado"], res["subido"], res["commit"], res["subidos"]), ("fallo", False, "", 0))

    def test_nada_que_commitear_en_esas_rutas_sale_con_4_y_no_dice_subido(self):
        sub = self._subcarpeta()
        for local in (False, True):
            with self.subTest(local=local):
                codigo, salida, errores = self.orden(["-m", "m", *(["--local"] if local else []), "--", "viejo.md"],
                                                     en=sub)
                self.assertEqual((codigo, salida), (4, ""))
                self.assertIn("no commiteé nada", errores)
                self.assertNotIn("subí", errores)
                self.assertNotIn("subido", errores)

    def test_nada_que_commitear_pero_habia_commits_pendientes_dice_que_subio_esos(self):
        sub = self._subcarpeta()
        (self.a / "uno.md").write_text("pendiente\n")
        sh(self.a, "commit", "-qam", "pendiente")
        codigo, salida, errores = self.orden(["-m", "m", "--", "viejo.md"], en=sub)
        self.assertEqual((codigo, salida), (4, ""))
        self.assertIn("no commiteé nada; subí 1 commit que ya estaba pendiente en main", errores)
        self.assertEqual(self.head(), self.arriba())
        # y en JSON: estado «nada», sin commit, pero la rama quedó arriba con un commit de antes
        (self.a / "uno.md").write_text("otro pendiente\n")
        sh(self.a, "commit", "-qam", "otro pendiente")
        codigo, salida, _ = self.orden(["-m", "m", "--json", "--", "viejo.md"], en=sub)
        res = json.loads(salida)
        self.assertEqual(codigo, 4)
        self.assertEqual((res["estado"], res["commit"], res["subido"], res["subidos"]), ("nada", "", True, 1))

    def test_el_json_de_un_commit_subido_cuenta_los_pendientes(self):
        sub = self._subcarpeta()
        (self.a / "uno.md").write_text("pendiente\n")
        sh(self.a, "commit", "-qam", "pendiente")
        (sub / "viejo.md").write_text("cambio\n")
        codigo, salida, _ = self.orden(["-m", "m", "--json", "--", "viejo.md"], en=sub)
        res = json.loads(salida)
        self.assertEqual(codigo, 0)
        self.assertEqual((res["estado"], res["subido"], res["subidos"]), ("subido", True, 2))
        self.assertEqual(res["rutas"], ["docs/sub/viejo.md"])

    def test_subir_sin_nada_pendiente_dice_que_estaba_al_dia(self):
        codigo, salida, _ = self.orden(["--subir"], en=self.a)
        self.assertEqual(codigo, 0)
        self.assertIn("ya estaba al día arriba", salida)
        (self.a / "uno.md").write_text("pendiente\n")
        sh(self.a, "commit", "-qam", "pendiente")
        codigo, salida, _ = self.orden(["--subir"], en=self.a)
        self.assertEqual((codigo, salida.strip()), (0, f"subí 1 commit a main\n  · {self.head()[:7]} pendiente"))

    def _titulos(self, res: dict) -> list[str]:
        return [c["titulo"] for c in res["arrastrados"]]

    def test_nombra_los_commits_ajenos_que_sube(self):
        for t in ("de otro", "de otro más"):
            sh(self.a, "commit", "-q", "--allow-empty", "-m", t)
        (self.b / "de-b.md").write_text("b\n")  # lo que llega obliga a rebasar: los hashes que valen son los de arriba
        self.commit(self.b, ["de-b.md"])
        (self.a / "nota.md").write_text("n\n")
        codigo, salida, _ = self.orden(["-m", "lo mío", "--json", "--", "nota.md"], en=self.a)
        res = json.loads(salida)
        self.assertEqual((codigo, self._titulos(res), res["subidos"]), (0, ["de otro", "de otro más"], 3))
        arriba = sh(self.a, "log", "--format=%h %s", "origin/main").splitlines()
        self.assertEqual(arriba[0], f"{res['commit']} lo mío")
        for c in res["arrastrados"]:
            self.assertIn(f"{c['commit']} {c['titulo']}", arriba)
        # en el texto; y sin ajenos, nada
        sh(self.a, "commit", "-q", "--allow-empty", "-m", "otro local")
        (self.a / "nota.md").write_text("n2\n")
        _, salida, _ = self.orden(["-m", "lo mío 2", "--", "nota.md"], en=self.a)
        self.assertIn("(con 1 commit que ya estaba pendiente)\n  · ", salida)
        self.assertIn(" otro local\n", salida)
        (self.a / "nota.md").write_text("n3\n")
        _, salida, _ = self.orden(["-m", "lo mío 3", "--json", "--", "nota.md"], en=self.a)
        self.assertEqual(json.loads(salida)["arrastrados"], [])

    def test_lo_que_otro_commiteo_encima_no_pasa_por_mio(self):
        (self.b / "de-b.md").write_text("b\n")
        self.commit(self.b, ["de-b.md"])
        (self.a / "nota.md").write_text("n\n")
        res = git.commitear([self.a / "nota.md"], "lo mío")
        sh(self.a, "commit", "-q", "--allow-empty", "-m", "de otro, encima")  # entre mi commit y mi subida
        res = git.subir(res, esperas=(0, 0))
        self.assertEqual(sh(self.a, "log", "-1", "--format=%s", res.commit).strip(), "lo mío")
        self.assertEqual(self._titulos(res.json()), ["de otro, encima"])

    def test_muchos_ajenos_se_cuentan(self):
        for i in range(13):
            sh(self.a, "commit", "-q", "--allow-empty", "-m", f"n{i}")
        _, salida, _ = self.orden(["--subir"], en=self.a)
        self.assertEqual(len(salida.splitlines()), 12)
        self.assertIn("· y 3 más", salida)

    # ── lo que falló sin que nadie lo viera (telar doctor) ──

    def _doctor(self) -> list[dict]:
        from telar.ordenes import doctor

        return doctor._commits(SimpleNamespace(config=SimpleNamespace(estado=str(self.base / "estado"))))

    def test_doctor_dice_el_commit_automatico_rechazado_hasta_que_se_arregla(self):
        h = self.a / ".git" / "hooks" / "pre-commit"
        h.write_text("#!/bin/sh\necho 'regla de la casa'\necho 'nota.md no entra'\nexit 1\n")
        h.chmod(0o755)
        self.assertEqual(self._doctor(), [])  # sin registro
        (self.a / "nota.md").write_text("n\n")
        self.orden(["-m", "a mano", "--", "nota.md"], en=self.a)
        self.assertEqual(self._doctor(), [])  # quien lo corrió a mano ya lo vio
        for _ in range(2):
            self.orden(["--automatico", "-m", "tareas: T1", "--", "nota.md"], en=self.a)
        (r,) = self._doctor()  # dos veces el mismo archivo: uno
        self.assertEqual((r["nombre"], r["estado"]), ("commits", "aviso"))
        self.assertIn("nota.md no se commiteó", r["dice"])
        self.assertIn("el pre-commit del repositorio rechazó", r["dice"])
        self.assertIn("nota.md no entra", r["arreglo"])
        self.assertIn(f"telar commit -m 'tareas: T1' -- {self.a.resolve() / 'nota.md'}", r["arreglo"])
        h.unlink()
        sh(self.a, "add", "nota.md"), sh(self.a, "commit", "-qm", "con git, sin telar")
        self.assertEqual(self._doctor(), [])

    def _sin_subir(self, en: float = 0, **config) -> list[dict]:
        """Lo que diría doctor dentro de `en` segundos."""
        from telar.ordenes import doctor

        ahora = time.time()
        with mock.patch.object(doctor.time, "time", return_value=ahora + en):
            return doctor._sin_subir(SimpleNamespace(config=SimpleNamespace(estado=str(self.base / "estado"), raiz=self.base, **config)))

    def test_doctor_dice_por_repositorio_lo_automatico_que_no_subio(self):
        (self.b / "nota.md").write_text("de b\n")
        self.commit(self.b, ["nota.md"])
        (self.a / "nota.md").write_text("n\n")
        self.orden(["--automatico", "-m", "tareas: T2", "--", "nota.md"], en=self.a)
        (self.a / "x.md").write_text("x\n")
        self.orden(["--automatico", "-m", "tareas: T3", "--", "x.md"], en=self.a)
        self.assertEqual(self._doctor(), [])  # se dice una vez, y no aquí
        (r,) = self._sin_subir()
        self.assertEqual((r["nombre"], r["estado"]), ("commits sin subir", "aviso"))  # recién: se intentó y falló
        (r,) = self._sin_subir(en=3 * 3600 + 60)
        self.assertEqual(r["estado"], "falla")
        self.assertIn("a: 2 commits de telar solo en esta máquina, el más viejo de hace 3 h: choca con lo de arriba en nota.md", r["dice"])
        self.assertIn("«tareas: T2»; «tareas: T3»", r["dice"])
        self.assertIn("telar commit --subir", r["arreglo"])
        # los sube a mano, con otro hash: ya no sale
        subprocess.run(["git", "-C", str(self.a), "pull", "-q", "--rebase", "-X", "theirs"], check=True, capture_output=True)
        self.assertEqual(len(self._sin_subir(en=3600)), 1)  # con otro hash, sigue siendo suyo
        sh(self.a, "push", "-q")
        self.assertEqual(self._sin_subir(en=3600), [])

    def test_doctor_dice_lo_que_telar_no_sube_solo(self):
        (self.a / "nota.md").write_text("n\n")
        self.orden(["--automatico", "--local", "-m", "tareas: T2", "--", "nota.md"], en=self.a)
        self.assertEqual(self._sin_subir(), [])  # recién hecho
        (r,) = self._sin_subir(en=600)
        self.assertEqual(r["estado"], "falla")
        self.assertIn("a: 1 commit de telar solo en esta máquina, de hace 10 min: telar no sube solo en ese repositorio", r["dice"])
        self.assertIn("`subir = true`", r["arreglo"])
        # si lo pidió la persona, un aviso
        (r,) = self._sin_subir(en=600, repos=[SimpleNamespace(nombre="a", ruta=str(self.a), subir=False)])
        self.assertEqual(r["estado"], "aviso")
        # lo que otro commiteó a mano no es de telar
        sh(self.a, "push", "-q"), sh(self.a, "commit", "-q", "--allow-empty", "-m", "de otro")
        self.assertEqual(self._sin_subir(en=600), [])

    def test_doctor_dice_lo_que_no_tiene_rama_de_arriba(self):
        sh(self.a, "branch", "--unset-upstream")
        (self.a / "nota.md").write_text("n\n")
        self.orden(["--automatico", "-m", "tareas: T2", "--", "nota.md"], en=self.a)
        (r,) = self._sin_subir(en=600)
        self.assertIn("su rama no tiene una de arriba", r["dice"])
        self.assertIn("git push -u origin main", r["arreglo"])
        sh(self.a, "remote", "remove", "origin")  # sin remoto no hay adónde: no es un atraso
        self.assertEqual(self._sin_subir(en=600), [])

    # ── lo que se le dice a la página (telar.solo_aqui) ──

    def test_las_marcas_solo_adentro_de_un_pedido(self):
        from telar import solo_aqui

        self.assertEqual(solo_aqui.marca(), "")
        with solo_aqui.juntar() as marcas:
            una = solo_aqui.marca()
        self.assertEqual(marcas, [una])
        self.assertRegex(una, solo_aqui.MARCA)
        self.assertEqual(solo_aqui.marca(), "")

    def test_como_quedaron_los_commits_de_la_pagina(self):
        from telar import solo_aqui

        config = SimpleNamespace(estado=str(self.base / "estado"))

        def quedo(marca: str, *argv: str, texto: str = "n\n") -> dict:
            (self.a / "nota.md").write_text(texto)
            self.orden(["--automatico", "--marca", marca, *argv, "-m", "tareas: T84 completar", "--", "nota.md"], en=self.a)
            return solo_aqui.como_quedaron(config, [marca, "no-es-una", "f" * 12]).get(marca, {})

        self.assertEqual(solo_aqui.como_quedaron(config, ["0" * 12]), {})  # en curso
        self.assertEqual(quedo("1" * 12), {"estado": "subido", "subido": True, "solo_aqui": False, "que": "T84 completar", "motivo": "",
                                               "repo": "a", "una_vez": False})
        d = quedo("2" * 12, "--local", texto="n2\n")
        self.assertEqual((d["solo_aqui"], d["motivo"], d["una_vez"]), (True, "telar no sube solo en ese repositorio", True))
        self.assertFalse(quedo("3" * 12, "--local", texto="n2\n")["solo_aqui"])  # nada nuevo: el de antes se lo llevó
        sh(self.a, "branch", "--unset-upstream")
        self.assertEqual(quedo("4" * 12, texto="n4\n")["motivo"], "su rama no tiene una de arriba")
        sh(self.a, "branch", "-q", "-u", "origin/main"), sh(self.a, "remote", "set-url", "origin", str(self.base / "no-esta"))
        self.assertEqual(quedo("5" * 12, texto="n5\n")["motivo"], "no pude traer lo de arriba (¿sin red?)")
        sh(self.a, "remote", "remove", "origin")
        self.assertFalse(quedo("6" * 12, texto="n6\n")["solo_aqui"])

    def test_doctor_dice_los_ultimos_y_cuantos_mas(self):
        estado = self.base / "estado"
        for i in range(7):
            (self.a / f"n{i}.md").write_text("n\n")
            git.anotar(estado, git.Resultado(repo=str(self.a), rutas=[f"n{i}.md"], estado="fallo", detalle="x"), f"m{i}",
                       automatico=True)
        with open(estado / "commits.log", "a") as f:
            f.write("cortada {\n")
        dicho = [r["dice"] for r in self._doctor()]
        self.assertEqual(len(dicho), 6)
        self.assertIn("n6.md", dicho[0])
        self.assertIn("y 2 más", dicho[-1])

    def test_los_commits_que_telar_hace_solo_se_anotan_como_automaticos(self):
        from telar import temas

        (self.a / "nota.md").write_text("n\n")
        with mock.patch.object(git, "commitear", return_value=git.Resultado(
                repo=str(self.a), rutas=["nota.md"], estado="fallo", detalle="rechazado")):
            temas.subir(self.a / "nota.md", estado=self.base / "estado")
        self.assertEqual(len(self._doctor()), 1)

    def test_una_ruta_que_no_existe_no_es_nada_que_commitear(self):
        res = git.commitear([self.a / "no-esta.md"], "m")
        self.assertEqual(res.estado, "fallo")
        self.assertIn("no-esta.md", res.detalle)


#: rechaza los .zip y lo de más de 15 MB de lo que está por entrar, y anota lo que vio
PRE_COMMIT = """#!/bin/sh
git -c core.quotepath=false diff --cached --name-only > "{vio}"
mal=0
while read -r f; do
  case "$f" in *.zip) echo "· $f es un comprimido: no entra" >&2; mal=1 ;; esac
  n=$(git cat-file -s ":$f" 2>/dev/null || echo 0)
  [ "$n" -gt 15728640 ] && {{ echo "· $f pesa más de 15 MB" >&2; mal=1; }}
done < "{vio}"
exit $mal
"""


class Hooks(Commit):
    """Los hooks del repositorio corren al commitear y al subir (y lo de siempre pasa igual con ellos puestos)."""

    def setUp(self):
        super().setUp()
        self.vio = self.base / "vio"
        for c in (self.a, self.b):
            self.poner(c, "pre-commit", PRE_COMMIT.format(vio=self.vio))

    def poner(self, repo: Path, nombre: str, guion: str) -> None:
        (repo / ".git" / "hooks" / nombre).write_text(guion)
        (repo / ".git" / "hooks" / nombre).chmod(0o755)

    def test_un_zip_no_entra_ni_sube_y_dice_por_que(self):
        (self.a / "x.zip").write_bytes(b"PK")
        antes = self.head()
        for argv in ([], ["--local"]):
            codigo, salida, errores = self.orden(["-m", "m", *argv, "--", "x.zip"], en=self.a)
            self.assertEqual((codigo, salida), (2, ""))
            self.assertIn("el pre-commit del repositorio rechazó el commit", errores)
            self.assertIn("· x.zip es un comprimido: no entra", errores)
        codigo, salida, _ = self.orden(["-m", "m", "--json", "--", "x.zip"], en=self.a)
        res = json.loads(salida)
        self.assertEqual(codigo, 2)
        self.assertEqual((res["estado"], res["hook"], res["commit"], res["subido"]), ("fallo", "pre-commit", "", False))
        self.assertIn("x.zip es un comprimido", res["detalle"])
        self.assertEqual((self.head(), self.arriba()), (antes, antes))
        self.assertIn('"hook": "pre-commit"', (self.base / "estado" / "commits.log").read_text())

    def test_los_de_core_hookspath_tambien_corren(self):
        sub = self._subcarpeta()
        shutil.move(str(self.a / ".git" / "hooks"), str(self.a / "ganchos"))
        (sub / "x.zip").write_bytes(b"PK")
        for carpeta in ("ganchos", str(self.a / "ganchos")):  # relativa a la raíz del repositorio, y absoluta
            with self.subTest(carpeta=carpeta):
                sh(self.a, "config", "core.hooksPath", carpeta)
                codigo, _, errores = self.orden(["-m", "m", "--", "x.zip"], en=sub)
                self.assertEqual(codigo, 2)
                self.assertIn("el pre-commit del repositorio rechazó", errores)
                self.assertIn("docs/sub/x.zip es un comprimido", errores)

    def test_uno_de_16_mb_no_entra_y_uno_normal_si(self):
        (self.a / "grande.txt").write_bytes(b"x" * (16 * 1024 * 1024))
        res = self.commit(self.a, ["grande.txt"])
        self.assertEqual((res.estado, res.hook), ("fallo", "pre-commit"))
        self.assertIn("grande.txt pesa más de 15 MB", res.detalle)
        (self.a / "nota.md").write_text("n\n")
        self.assertEqual(self.commit(self.a, ["nota.md"]).estado, "subido")

    def test_sin_hook_lo_deja_pasar(self):
        (self.a / "x.zip").write_bytes(b"PK")
        codigo, salida, errores = self.orden(["-m", "m", "--sin-hook", "--", "x.zip"], en=self.a)
        self.assertEqual((codigo, errores), (0, ""))
        self.assertFalse(self.vio.exists())
        self.assertEqual(self.head(), self.arriba())

    def test_el_hook_ve_solo_las_rutas_dadas(self):
        (self.a / "sucio.zip").write_bytes(b"PK")                                    # de otro, sin agregar
        (self.a / "puesto.zip").write_bytes(b"PK"), sh(self.a, "add", "puesto.zip")  # de otro, en el índice
        (self.a / "otro.md").write_text("a medias\n")
        (self.a / "nota.md").write_text("n\n")
        res = self.commit(self.a, ["nota.md"], subir=False)
        self.assertEqual(res.estado, "commiteado", res.detalle)
        self.assertEqual(self.vio.read_text().split(), ["nota.md"])
        self.assertEqual(sh(self.a, "status", "--porcelain").splitlines(),
                         [" M otro.md", "A  puesto.zip", "?? sucio.zip"])

    def test_lo_rechazado_no_queda_en_el_indice(self):
        (self.a / "uno.md").write_text("en el índice\n"), sh(self.a, "add", "uno.md")
        (self.a / "uno.md").write_text("en el árbol\n")
        (self.a / "otro.md").unlink()
        (self.a / "puesto.md").write_text("de otro\n"), sh(self.a, "add", "puesto.md")
        (self.a / "ñandú.zip").write_bytes(b"PK")
        antes, indice = sh(self.a, "status", "--porcelain"), sh(self.a, "ls-files", "-s")
        res = self.commit(self.a, ["uno.md", "otro.md", "ñandú.zip"])
        self.assertEqual(res.estado, "fallo")
        self.assertEqual((sh(self.a, "status", "--porcelain"), sh(self.a, "ls-files", "-s")), (antes, indice))

    def test_lo_que_diga_el_hook_no_lo_bota(self):
        for guion, espera in (("exit 1", "sin decir por qué"),
                              ("printf 'dice \\351 por stdout'; exit 1", "por stdout"),
                              ("i=0; while [ $i -lt 900 ]; do echo línea $i; i=$((i+1)); done; exit 1", "línea 899")):
            with self.subTest(guion=guion):
                self.poner(self.a, "pre-commit", f"#!/bin/sh\n{guion}\n")
                (self.a / "nota.md").write_text("n\n")
                res = self.commit(self.a, ["nota.md"])
                self.assertEqual((res.estado, res.hook), ("fallo", "pre-commit"))
                self.assertIn(espera, res.detalle)
                self.assertLess(len(res.detalle), 3200)

    def test_uno_que_no_termina_es_un_fallo_y_no_deja_el_index_lock(self):
        self.poner(self.a, "pre-commit", "#!/bin/sh\nexec sleep 20\n")
        (self.a / "nota.md").write_text("n\n")
        with mock.patch.object(git, "PLAZO_HOOK", 0.5):
            res = self.commit(self.a, ["nota.md"])
        self.assertEqual(res.estado, "fallo")
        self.assertIn("no terminó", res.detalle)
        self.assertFalse((self.a / ".git" / "index.lock").exists())
        self.assertIn("?? nota.md", sh(self.a, "status", "--porcelain"))

    def test_un_fallo_de_git_no_se_le_atribuye_al_hook(self):
        (self.a / "nota.md").write_text("n\n")
        real = git._git_con_hooks

        def con_candado(repo, *args):
            candado = self.a / ".git" / "index.lock"
            candado.write_text("")
            try:
                return real(repo, *args)
            finally:
                candado.unlink()

        with mock.patch.object(git, "_git_con_hooks", side_effect=con_candado):
            res = self.commit(self.a, ["nota.md"])
        self.assertEqual((res.estado, res.hook), ("fallo", ""))
        self.assertIn("index.lock", res.detalle)

    def test_un_pre_push_que_rechaza_no_sube_ni_se_reintenta(self):
        # «rejected» es de las palabras que delatan una carrera: dicha por el hook, no lo es
        self.poner(self.a, "pre-push", "#!/bin/sh\necho 'push rejected: main está cerrada' >&2\nexit 1\n")
        (self.a / "nota.md").write_text("n\n")
        antes = self.arriba()
        codigo, salida, _ = self.orden(["-m", "m", "--json", "--", "nota.md"], en=self.a)
        res = json.loads(salida)
        self.assertEqual((codigo, res["estado"], res["hook"], res["intentos"]), (1, "fallo", "pre-push", 1))
        self.assertIn("main está cerrada", res["detalle"])
        self.assertNotIn("failed to push", res["detalle"])
        self.assertEqual(res["commit"], sh(self.a, "rev-parse", "--short", "HEAD").strip())
        self.assertEqual(self.arriba(), antes)
        # --sin-hook con rutas salta los del commit, no el pre-push
        (self.a / "x.zip").write_bytes(b"PK")
        codigo, _, errores = self.orden(["-m", "m", "--sin-hook", "--", "x.zip"], en=self.a)
        self.assertEqual(codigo, 1)
        self.assertIn("el pre-push del repositorio rechazó la subida", errores)
        self.assertEqual(self.arriba(), antes)
        # y con --subir, sí
        codigo, _, _ = self.orden(["--subir", "--sin-hook"], en=self.a)
        self.assertEqual((codigo, self.arriba()), (0, self.head()))

    def test_con_pre_push_una_carrera_sigue_siendo_una_carrera(self):
        self.poner(self.a, "pre-push", "#!/bin/sh\nexit 0\n")
        (self.b / "de-b.md").write_text("b\n")
        self.commit(self.b, ["de-b.md"])
        (self.a / "de-a.md").write_text("a\n")
        res = git.commitear([self.a / "de-a.md"], "m")
        with mock.patch.object(git, "_integrar", return_value=(True, "")):  # no ve lo que llegó
            res = git.subir(res, esperas=(0, 0))
        self.assertEqual((res.estado, res.hook, res.intentos), ("fallo", "", 3))

    def test_los_commits_automaticos_tambien(self):
        from telar import agentes, temas

        (self.a / "agente").mkdir()
        (self.a / "agente" / "x.zip").write_bytes(b"PK")
        r = agentes.commitear_nuevo(self.a / "agente", "agentes: nuevo")
        self.assertEqual((r["estado"], r["subido"]), ("fallo", False))
        self.assertIn("x.zip es un comprimido", r["detalle"])
        res = temas.subir(self.a / "agente" / "x.zip")
        self.assertEqual((res.estado, res.hook, res.subido), ("fallo", "pre-commit", False))


INDICE = "# Faro\n\nEl faro de la caleta.\n\n## Pendientes\n\n- [Pintar](tareas/far-0001.md)\n\n## Notas\n\nNada.\n"


class IndiceDeTareas(Commit):
    """El índice de tareas de un README (`merge=telar-indice` en `.gitattributes`): dos copias que agregan una tarea a la vez
    suben sin choque; lo demás choca como siempre (telar.fusion_indice)."""

    def setUp(self):
        super().setUp()
        (self.a / "README.md").write_text(INDICE)
        (self.a / ".gitattributes").write_text("README.md merge=telar-indice\n")
        self.commit(self.a, ["README.md", ".gitattributes"])
        sh(self.b, "pull", "-q")

    def agregar(self, c: Path, id: str, en: str = INDICE) -> str:
        texto = (c / "README.md").read_text().replace("- [Pintar](tareas/far-0001.md)\n",
                                                         f"- [Pintar](tareas/far-0001.md)\n- [{id}](tareas/{id}.md)\n")
        (c / "README.md").write_text(texto)
        return texto

    def test_dos_que_agregan_al_final_suben_sin_choque(self):
        self.agregar(self.b, "far-bbbb")
        self.assertEqual(self.commit(self.b, ["README.md"]).estado, "subido")
        self.agregar(self.a, "far-aaaa")
        res = self.commit(self.a, ["README.md"])
        self.assertEqual(res.estado, "subido", res.detalle)
        # el índice está ordenado por id: la que se reaplica entra en su lugar, aunque la otra ya estuviera arriba
        self.assertIn("far-0001.md)\n- [far-aaaa](tareas/far-aaaa.md)\n- [far-bbbb](tareas/far-bbbb.md)\n",
                      (self.a / "README.md").read_text())
        self.assertEqual(sh(self.a, "status", "--porcelain"), "")
        self.assertNotIn("telar-indice", sh(self.a, "config", "--list"))  # no quedó en la configuración de nadie

    def test_sin_el_atributo_choca_como_siempre(self):
        (self.a / ".gitattributes").unlink()
        self.commit(self.a, [".gitattributes"])
        sh(self.b, "pull", "-q")
        self.agregar(self.b, "far-bbbb")
        self.commit(self.b, ["README.md"])
        texto = self.agregar(self.a, "far-aaaa")
        res = self.commit(self.a, ["README.md"])
        self.assertEqual(res.estado, "choque")
        self.assertEqual((self.a / "README.md").read_text(), texto)
        self.assertFalse((self.a / ".git" / "rebase-merge").exists())

    def test_fuera_del_indice_o_a_medias_choca(self):
        for nombre, cambio in (("fuera", lambda t, x: t.replace("El faro de la caleta.", x)),
                               ("mitad dentro", lambda t, x: t.replace("- [Pintar](tareas/far-0001.md)\n\n## Notas\n\nNada.",
                                                                       f"- [Pintar](tareas/far-0001.md)\n- [{x}](tareas/x.md)\n\n## Notas\n\n{x}."))):
            with self.subTest(nombre):
                sh(self.b, "pull", "-q"), sh(self.a, "pull", "-q", "--rebase")
                (self.b / "README.md").write_text(cambio((self.b / "README.md").read_text(), f"de b {nombre}"))
                self.assertEqual(self.commit(self.b, ["README.md"]).estado, "subido")
                texto = cambio((self.a / "README.md").read_text(), f"de a {nombre}")
                (self.a / "README.md").write_text(texto)
                res = self.commit(self.a, ["README.md"])
                self.assertEqual(res.estado, "choque")
                self.assertEqual((self.a / "README.md").read_text(), texto)
                sh(self.a, "reset", "-q", "--hard", "origin/main")

    def test_aparte_tambien_fusiona_el_indice(self):
        self.agregar(self.b, "far-0002"), self.commit(self.b, ["README.md"])
        (self.b / "uno.md").write_text("de b\n")
        self.commit(self.b, ["uno.md"])
        (self.a / "uno.md").write_text("a medias\n")
        self.agregar(self.a, "far-0003")
        res = self.commit(self.a, ["README.md"])
        self.assertEqual((res.estado, res.como), ("subido", "aparte"), res.detalle)
        arriba = sh(self.a, "show", "origin/main:README.md")
        self.assertIn("far-0002", arriba), self.assertIn("far-0003", arriba)
        self.assertEqual((self.a / "uno.md").read_text(), "a medias\n")

    def test_si_el_driver_falla_queda_el_choque_de_siempre(self):
        self.agregar(self.b, "far-bbbb")
        self.commit(self.b, ["README.md"])
        texto = self.agregar(self.a, "far-aaaa")
        with mock.patch("telar.fusion_indice.orden", return_value="false %O %A %B"):
            res = self.commit(self.a, ["README.md"])
        self.assertEqual(res.estado, "choque")
        self.assertEqual((self.a / "README.md").read_text(), texto)  # el rebase se abortó: nada a medias

    def test_sin_choque_es_lo_mismo_que_sin_el_driver(self):
        # dos copias con el mismo commit propio: una rebasa con el driver, la otra sin él; el README queda igual, byte a byte
        (self.b / "README.md").write_text(INDICE.replace("Nada.", "Nada, por ahora.\r\nY una línea con CRLF."))
        self.commit(self.b, ["README.md"])
        texto = INDICE.replace("El faro de la caleta.", "El faro de la caleta, en la punta.")
        resultados, inicio = [], sh(self.a, "rev-parse", "HEAD").strip()
        for con in (True, False):
            sh(self.a, "reset", "-q", "--hard", inicio)
            (self.a / "README.md").write_text(texto)
            sh(self.a, "commit", "-qam", "de a")
            sh(self.a, "fetch", "-q")
            previo = ["-c", "merge.telar-indice.driver=" + git._drivers()[3].split("=", 1)[1]] if con else []
            subprocess.run(["git", "-C", str(self.a), *previo, "rebase", "-q", "origin/main"], check=True, capture_output=True)
            resultados.append((self.a / "README.md").read_bytes())
        self.assertEqual(resultados[0], resultados[1])
        self.assertIn(b"en la punta", resultados[0])
        self.assertIn(b"con CRLF", resultados[0])



class ArchivoDeTarea(Commit):
    """La misma tarea, cambiada en dos máquinas a la vez (`merge=telar-tarea` en `.gitattributes`): la nota de una y el cierre
    de la otra se integran solos (telar.fusion_tarea)."""

    TAREA = "proyectos/faro/tareas/far-3f9a.md"

    def setUp(self):
        super().setUp()
        from test_fusion_tarea import ABIERTA

        (self.a / self.TAREA).parent.mkdir(parents=True)
        (self.a / self.TAREA).write_text(ABIERTA)
        (self.a / ".gitattributes").write_text("**/tareas/*-????.md merge=telar-tarea\n")
        self.assertEqual(self.commit(self.a, [self.TAREA, ".gitattributes"]).estado, "subido")
        sh(self.b, "pull", "-q")

    def escribir(self, c: Path, texto: str) -> None:
        (c / self.TAREA).write_text(texto)

    def test_la_nota_de_una_y_el_cierre_de_la_otra_suben(self):
        from test_fusion_tarea import CERRADA, CON_NOTA, LAS_DOS

        self.escribir(self.b, CON_NOTA)
        self.assertEqual(self.commit(self.b, [self.TAREA]).estado, "subido")
        self.escribir(self.a, CERRADA)
        res = self.commit(self.a, [self.TAREA])
        self.assertEqual(res.estado, "subido", res.detalle)
        self.assertEqual((self.a / self.TAREA).read_text(), LAS_DOS)
        sh(self.b, "pull", "-q")
        self.assertEqual((self.b / self.TAREA).read_text(), LAS_DOS)
        self.assertNotIn("telar-tarea", sh(self.a, "config", "--list"))

    def test_con_varios_commits_sin_subir(self):
        from test_fusion_tarea import CERRADA, CON_NOTA, LAS_DOS

        self.escribir(self.b, CON_NOTA)
        self.commit(self.b, [self.TAREA])
        self.escribir(self.a, CERRADA)
        self.commit(self.a, [self.TAREA], subir=False)
        self.escribir(self.a, CERRADA + "- 2026-12-28 11:00 [nota] quedó la escalera\n")
        res = self.commit(self.a, [self.TAREA])
        self.assertEqual(res.estado, "subido", res.detalle)
        self.assertEqual((self.a / self.TAREA).read_text(), LAS_DOS + "- 2026-12-28 11:00 [nota] quedó la escalera\n")

    def test_aparte_tambien(self):
        from test_fusion_tarea import CERRADA, CON_NOTA, LAS_DOS

        self.escribir(self.b, CON_NOTA)
        (self.b / "uno.md").write_text("de b\n")
        self.commit(self.b, [self.TAREA, "uno.md"])
        (self.a / "uno.md").write_text("a medias\n")
        self.escribir(self.a, CERRADA)
        res = self.commit(self.a, [self.TAREA])
        self.assertEqual((res.estado, res.como), ("subido", "aparte"), res.detalle)
        self.assertEqual(sh(self.a, "show", f"origin/main:{self.TAREA}"), LAS_DOS)

    def test_una_clave_cambiada_distinto_choca_y_queda_como_estaba(self):
        from test_fusion_tarea import ABIERTA

        self.escribir(self.b, ABIERTA.replace("vence: 2026-12-30", "vence: 2027-01-05"))
        self.commit(self.b, [self.TAREA])
        mio = ABIERTA.replace("vence: 2026-12-30", "vence: 2027-01-09")
        self.escribir(self.a, mio)
        res = self.commit(self.a, [self.TAREA])
        self.assertEqual(res.estado, "choque")
        self.assertIn(self.TAREA, res.detalle)
        self.assertEqual((self.a / self.TAREA).read_text(), mio)
        self.assertFalse((self.a / ".git" / "rebase-merge").exists())

    def test_un_pull_a_mano_con_el_driver_definido(self):
        from telar import fusion_tarea
        from test_fusion_tarea import CERRADA, CON_NOTA, LAS_DOS

        self.escribir(self.b, CON_NOTA)
        self.commit(self.b, [self.TAREA])
        self.escribir(self.a, CERRADA)
        sh(self.a, "commit", "-qam", "cierre")
        pull = ["git", "-C", str(self.a), "pull", "-q", "--rebase"]
        self.assertNotEqual(subprocess.run(pull, capture_output=True).returncode, 0)  # sin definirlo, como siempre
        sh(self.a, "rebase", "--abort")
        sh(self.a, "config", "merge.telar-tarea.driver", fusion_tarea.orden())
        subprocess.run(pull, check=True, capture_output=True)
        self.assertEqual((self.a / self.TAREA).read_text(), LAS_DOS)


if __name__ == "__main__":
    unittest.main()
