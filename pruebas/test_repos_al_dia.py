"""Si los repositorios están al día con los de arriba (telar.repos_al_dia): el fetch con tope (sin red, colgado), cuántos
atrás y cuántos sin subir, traer solo cuando va atrás (`merge --ff-only`) y nunca cuando divergió, lo que git se niega a
pisar, la configuración `[al_dia]` y la API.

Todo sobre repositorios de juguete con su origen desnudo: nada de lo de verdad se lee ni se escribe."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from comun import HAY_FASTAPI, Prueba  # noqa: E402  (pone src/ en el camino)

from telar import config as cfg
from telar import repos_al_dia as rad


def sh(carpeta: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(carpeta), *args], check=True, capture_output=True, text=True).stdout


def commit(carpeta: Path, archivo: str, texto: str, mensaje: str) -> None:
    (carpeta / archivo).write_text(texto)
    sh(carpeta, "add", archivo)
    sh(carpeta, "commit", "-qm", mensaje)


@unittest.skipUnless(shutil.which("git"), "sin git")
class ConRepos(Prueba):
    """Dos clones del mismo origen desnudo: «aquí» (el que se mira) y «allá» (otra máquina que sube)."""

    CONFIG = 'raiz = "{raiz}"\nestado = "{estado}"\n\n[repos.equipo]\nruta = "{equipo}"\n\n[atajos.n]\nnombre = "⟳ sincronizar"\nmensaje = "/sincronizar"\n'

    def setUp(self):
        super().setUp()
        self.base = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.base, ignore_errors=True)
        self.raiz = self.base / "casa"
        self.raiz.mkdir()
        sh(self.raiz, "init", "-q", "-b", "main")  # la raíz, sin rama de arriba
        self.origen = self.base / "origen.git"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(self.origen)], check=True)
        self.aqui, self.alla = self.raiz / "equipo", self.base / "alla"
        for c in (self.aqui, self.alla):
            subprocess.run(["git", "clone", "-q", str(self.origen), str(c)], check=True, capture_output=True)
            sh(c, "config", "user.email", "x@x"), sh(c, "config", "user.name", "Ana")
            sh(c, "checkout", "-q", "-b", "main")
        commit(self.aqui, "a.md", "uno\n", "inicio")
        sh(self.aqui, "push", "-q", "-u", "origin", "main")
        sh(self.alla, "pull", "-q", "origin", "main"), sh(self.alla, "branch", "-q", "-u", "origin/main")
        self.estado = self.base / "estado"
        self.ruta_config = self.base / "config.toml"
        self.escribir_config()

    def escribir_config(self, extra: str = "") -> None:
        # encendido: sin [al_dia], apagado (lo prueba LaConfiguracion)
        extra = extra if "[al_dia]" in extra else extra + "\n[al_dia]\n"
        self.ruta_config.write_text(self.CONFIG.format(raiz=self.raiz, estado=self.estado, equipo=self.aqui) + extra)
        os.environ["TELAR_CONFIG"] = str(self.ruta_config)

    def config(self):
        return cfg.cargar(self.ruta_config)

    def subir_alla(self, n: int = 1, archivo: str = "b.md") -> None:
        for i in range(n):
            commit(self.alla, archivo, f"allá {i}\n", f"allá cambió {archivo} ({i})")
        sh(self.alla, "push", "-q")

    def del_equipo(self, config=None) -> dict:
        return next(r for r in rad.estado(config or self.config()) if r["nombre"] == "equipo")


class LoQueSeMira(ConRepos):
    def test_la_raiz_y_los_repos_una_vez(self):
        self.escribir_config('\n[repos.casa]\nruta = "{}"\n'.format(self.raiz))
        nombres = [n for n, _ in rad.repositorios(self.config())]
        self.assertEqual(sorted(nombres), ["casa", "equipo"], "la raíz declarada en [repos] no sale dos veces")

    def test_al_dia_atras_sin_subir_y_divergido(self):
        c = self.config()
        self.assertEqual(self.del_equipo(c)["estado"], "al-dia")
        raiz = next(r for r in rad.estado(c) if r["nombre"] == "casa")
        self.assertEqual(raiz["estado"], "sin-arriba")
        self.subir_alla(3)
        self.assertEqual(self.del_equipo(c)["estado"], "al-dia", "sin fetch no se sabe lo de arriba")
        rad.revisar_ya(c, forzar=True)
        d = self.del_equipo(c)
        self.assertEqual((d["estado"], d["atras"], d["sin_subir"]), ("atras", 3, 0))
        self.assertEqual(d["faltan"][0]["titulo"], "allá cambió b.md (2)", "el más nuevo primero")
        self.assertTrue(d["arriba_cuando"] and d["revisado"] and not d["falla"])
        commit(self.aqui, "c.md", "aquí\n", "aquí cambió c.md")
        d = self.del_equipo(c)
        self.assertEqual((d["estado"], d["atras"], d["sin_subir"]), ("divergido", 3, 1))
        self.assertEqual(d["propios"][0]["titulo"], "aquí cambió c.md")
        sh(self.aqui, "reset", "-q", "--hard", "origin/main")
        commit(self.aqui, "c.md", "aquí\n", "aquí cambió c.md")
        self.assertEqual(self.del_equipo(c)["estado"], "sin-subir")

    def test_el_fetch_no_toca_el_arbol(self):
        (self.aqui / "a.md").write_text("a medias\n")
        self.subir_alla(1, "a.md")
        rad.revisar_ya(self.config(), forzar=True)
        self.assertEqual((self.aqui / "a.md").read_text(), "a medias\n")
        self.assertEqual(sh(self.aqui, "rev-parse", "HEAD"), sh(self.alla, "rev-parse", "HEAD~1"))

    def test_sin_red_queda_como_falla(self):
        sh(self.aqui, "remote", "set-url", "origin", str(self.base / "no-esta.git"))
        rad.revisar_ya(self.config(), forzar=True)
        d = self.del_equipo()
        self.assertTrue(d["falla"], "el fetch que falla se anota")
        self.assertEqual(d["revisado"], "", "y no cuenta como revisado")

    def test_un_fetch_colgado_se_corta_en_su_tope(self):
        # un «ssh» que no contesta nunca: el fetch espera hasta el tope y se mata con su grupo
        sh(self.aqui, "remote", "set-url", "origin", "ssh://nadie.invalid/x.git")
        sh(self.aqui, "config", "core.sshCommand", "sleep 30 #")
        self.escribir_config("\n[al_dia]\ntope = 1\n")
        t = time.monotonic()
        rad.revisar_ya(self.config(), forzar=True)
        self.assertLess(time.monotonic() - t, 8, "no espera los 30 s del ssh")
        self.assertIn("no respondió", self.del_equipo()["falla"])

    def test_el_fetch_no_pisa_a_un_commit_que_sube(self):
        import fcntl

        self.subir_alla(1)
        with open(self.aqui / ".git" / "telar-subir.lock", "w") as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            rad.revisar_ya(self.config(), forzar=True)
        self.assertEqual(self.del_equipo()["atras"], 0, "con el candado tomado, esta vuelta no trae")
        rad.revisar_ya(self.config(), forzar=True)
        self.assertEqual(self.del_equipo()["atras"], 1)

    def test_revisar_no_espera_y_no_repite(self):
        c = self.config()
        with mock.patch.object(rad, "_fetch", side_effect=lambda *_: time.sleep(0.5)) as f:
            t = time.monotonic()
            self.assertTrue(rad.revisar(c, forzar=True))
            self.assertLess(time.monotonic() - t, 0.3, "corre en un hilo aparte")
            self.assertFalse(rad.revisar(c, forzar=True), "uno a la vez")
            for _ in range(50):
                if not rad._revisando.locked():
                    break
                time.sleep(0.05)
            self.assertEqual(f.call_count, 2, "la raíz y el equipo")
        rad.revisar_ya(c)  # el de verdad: anota el intento
        with mock.patch.object(rad, "_fetch") as f:
            rad.revisar_ya(c, minimo=rad.MINIMO)
            f.assert_not_called()

    def test_apagado(self):
        self.escribir_config('\n[al_dia]\ncada = "no"\n')
        c = self.config()
        self.assertEqual(c.al_dia.cada, 0)
        self.assertEqual(rad.estado(c), [])
        self.assertFalse(rad.revisar(c, forzar=True))


class Traer(ConRepos):
    def test_solo_atras_avanza_sin_tocar_lo_sin_commitear(self):
        self.subir_alla(2)
        (self.aqui / "a.md").write_text("a medias\n")  # sin commitear, y no llega nada que lo toque
        c = self.config()
        rad.revisar_ya(c, forzar=True)
        r = rad.traer(c, "equipo")
        self.assertEqual((r["ok"], r["estado"], r["llegaron"]), (True, "traido", 2), r)
        # lo que llegó se numera sin decir qué: quien muestre las tareas o los hilos los relee enteros
        from telar import cambios
        self.assertEqual({x: [k["direccion"] for k in cambios.ultimos(c, x)] for x in ("tareas", "hilos")}, {"tareas": [""], "hilos": [""]})
        self.assertEqual(sh(self.aqui, "rev-parse", "HEAD"), sh(self.alla, "rev-parse", "HEAD"))
        self.assertEqual((self.aqui / "a.md").read_text(), "a medias\n")
        self.assertEqual(self.del_equipo(c)["estado"], "al-dia")
        self.assertEqual(rad.traer(c, "equipo")["estado"], "al-dia")

    def test_se_niega_si_pisaria_lo_sin_commitear(self):
        self.subir_alla(1, "a.md")
        (self.aqui / "a.md").write_text("a medias\n")
        c = self.config()
        rad.revisar_ya(c, forzar=True)
        antes = sh(self.aqui, "rev-parse", "HEAD")
        r = rad.traer(c, "equipo")
        self.assertEqual((r["ok"], r["estado"], r["archivos"]), (False, "pisaria", ["a.md"]), r)
        self.assertIn("a.md", r["detalle"])
        self.assertEqual(sh(self.aqui, "rev-parse", "HEAD"), antes)
        self.assertEqual((self.aqui / "a.md").read_text(), "a medias\n")
        self.assertEqual(sh(self.aqui, "stash", "list"), "", "sin stash")

    def test_un_archivo_nuevo_que_llega_tampoco_se_pisa(self):
        self.subir_alla(1, "nuevo.md")
        (self.aqui / "nuevo.md").write_text("mío\n")
        c = self.config()
        rad.revisar_ya(c, forzar=True)
        r = rad.traer(c, "equipo")
        self.assertEqual((r["estado"], r["archivos"]), ("pisaria", ["nuevo.md"]), r)
        self.assertEqual((self.aqui / "nuevo.md").read_text(), "mío\n")

    def test_un_archivo_que_git_ignora_tampoco_se_pisa(self):
        # sin --no-overwrite-ignore, git lo reemplaza con el de arriba y sale con 0
        (self.aqui / ".git" / "info" / "exclude").write_text("llave.env\n")
        (self.aqui / "llave.env").write_text("mía\n")
        self.subir_alla(1, "llave.env")
        c = self.config()
        rad.revisar_ya(c, forzar=True)
        r = rad.traer(c, "equipo")
        self.assertEqual((r["ok"], r["estado"], r["archivos"]), (False, "pisaria", ["llave.env"]), r)
        self.assertEqual((self.aqui / "llave.env").read_text(), "mía\n")

    def test_con_autostash_en_git_tampoco_aparta(self):
        sh(self.aqui, "config", "merge.autostash", "true")
        self.subir_alla(1, "a.md")
        (self.aqui / "a.md").write_text("a medias\n")
        c = self.config()
        rad.revisar_ya(c, forzar=True)
        self.assertEqual(rad.traer(c, "equipo")["estado"], "pisaria")
        self.assertEqual((self.aqui / "a.md").read_text(), "a medias\n")
        self.assertEqual(sh(self.aqui, "stash", "list"), "")

    def test_divergido_no_toca_nada_y_ofrece_sincronizar(self):
        self.subir_alla(2)
        commit(self.aqui, "c.md", "aquí\n", "aquí")
        c = self.config()
        rad.revisar_ya(c, forzar=True)
        antes = sh(self.aqui, "rev-parse", "HEAD")
        r = rad.traer(c, "equipo")
        self.assertEqual((r["ok"], r["estado"]), (False, "divergido"))
        self.assertEqual(r["sincronizar"], {"tecla": "n", "nombre": "⟳ sincronizar"})
        self.assertEqual(sh(self.aqui, "rev-parse", "HEAD"), antes)
        self.assertEqual(sh(self.aqui, "stash", "list"), "")

    def test_con_el_candado_tomado_no_espera(self):
        import fcntl

        self.subir_alla(1)
        c = self.config()
        rad.revisar_ya(c, forzar=True)
        with open(self.aqui / ".git" / "telar-subir.lock", "w") as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            r = rad.traer(c, "equipo")
        self.assertEqual(r["estado"], "ocupado")
        self.assertEqual(rad.traer(c, "equipo")["estado"], "traido")

    def test_olvida_lo_guardado_de_los_proveedores(self):
        self.subir_alla(1)
        c = self.config()
        rad.revisar_ya(c, forzar=True)
        with mock.patch("telar.alla.olvidar") as olvidar:
            rad.traer(c, "equipo")
        olvidar.assert_called()

    def test_solo_los_que_se_miran(self):
        r = rad.traer(self.config(), str(self.alla))
        self.assertEqual((r["ok"], r["estado"]), (False, "fallo"))


class ConTraer(ConRepos):
    """Con el equipo en `[al_dia] traer`."""

    def setUp(self):
        super().setUp()
        self.escribir_config('\n[al_dia]\ntraer = ["equipo"]\n')

    def vuelta(self) -> dict:
        rad.revisar_ya(self.config(), forzar=True)
        return self.del_equipo()

    def registro(self) -> list[dict]:
        f = self.estado / rad.REGISTRO
        return [json.loads(l) for l in f.read_text().splitlines()] if f.exists() else []

    def cabeza(self, carpeta=None) -> str:
        return sh(carpeta or self.aqui, "rev-parse", "HEAD").strip()


class TraerSolo(ConTraer):
    """`[al_dia] traer`: lo del botón, después de cada fetch y sin que nadie lo pida."""

    def test_apagado_de_fabrica_no_trae(self):
        self.escribir_config()
        self.subir_alla(1)
        self.assertEqual(self.vuelta()["estado"], "atras")
        self.assertEqual(self.registro(), [])

    def test_solo_atras_avanza_y_queda_dicho(self):
        self.vuelta()
        self.subir_alla(2)
        (self.aqui / "a.md").write_text("a medias\n")
        with mock.patch("telar.alla.olvidar") as olvidar:
            d = self.vuelta()
        olvidar.assert_called()
        self.assertEqual((d["estado"], d["traido_solo"]["llegaron"], d["intento_solo"]), ("al-dia", 2, None))
        self.assertEqual(self.cabeza(), self.cabeza(self.alla))
        self.assertEqual((self.aqui / "a.md").read_text(), "a medias\n", "lo sin commitear queda")
        [linea] = self.registro()
        self.assertEqual((linea["repo"], linea["estado"], linea["llegaron"]), ("equipo", "traido", 2))
        self.assertTrue(self.cabeza().startswith(linea["hasta"]))
        from telar import cambios
        self.assertEqual([c["quien"] for c in cambios.ultimos(self.config(), "tareas")], ["telar"], "la página se relee")
        # la vuelta siguiente, sin nada nuevo: lo que trajo sigue dicho y no se repite
        self.assertEqual(self.vuelta()["traido_solo"], d["traido_solo"])
        self.assertEqual(len(self.registro()), 1)

    def test_llega_la_configuracion_de_la_raiz(self):
        sh(self.raiz, "remote", "add", "origin", str(self.origen))
        sh(self.raiz, "fetch", "-q"), sh(self.raiz, "checkout", "-q", "-B", "main", "origin/main")
        self.escribir_config('\n[al_dia]\ntraer = "raiz"\n')
        self.subir_alla(1)
        self.assertEqual(self.vuelta()["estado"], "atras", "el equipo no se declaró")
        self.assertEqual(self.cabeza(self.raiz), self.cabeza(self.alla))

    def test_divergido_no_toca_nada_y_no_se_repite(self):
        self.subir_alla(1)
        commit(self.aqui, "c.md", "aquí\n", "aquí")
        antes = self.cabeza()
        d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"]["estado"]), ("divergido", "divergido"))
        from telar import cambios
        n = cambios.ultimo(self.config(), "repos").n
        self.assertEqual(self.vuelta()["intento_solo"], d["intento_solo"], "con su hora de entonces")
        self.assertEqual(cambios.ultimo(self.config(), "repos").n, n, "nada cambió: la página no se entera de nuevo")
        self.assertEqual((len(self.registro()), self.cabeza(), sh(self.aqui, "stash", "list")), (1, antes, ""))

    def test_lo_que_se_pisaria_se_dice_y_al_soltarlo_llega(self):
        self.subir_alla(1, "a.md")
        (self.aqui / "a.md").write_text("a medias\n")
        sh(self.aqui, "config", "merge.autostash", "true")  # ni así se aparta
        antes = self.cabeza()
        for _ in range(2):
            d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"]["estado"]), ("atras", "pisaria"))
        self.assertIn("a.md", d["intento_solo"]["detalle"])
        self.assertEqual((self.cabeza(), (self.aqui / "a.md").read_text()), (antes, "a medias\n"))
        self.assertEqual(sh(self.aqui, "stash", "list"), "")
        self.assertEqual(len(self.registro()), 1)
        sh(self.aqui, "checkout", "--", "a.md")
        d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"]), ("al-dia", None))
        self.assertEqual([l["estado"] for l in self.registro()], ["pisaria", "traido"])

    def test_un_archivo_ignorado_tampoco_se_pisa(self):
        (self.aqui / ".git" / "info" / "exclude").write_text("llave.env\n")
        (self.aqui / "llave.env").write_text("mía\n")
        self.subir_alla(1, "llave.env")
        self.assertEqual(self.vuelta()["intento_solo"]["estado"], "pisaria")
        self.assertEqual((self.aqui / "llave.env").read_text(), "mía\n")

    def test_el_fetch_que_falla_no_trae_lo_que_ya_se_sabia(self):
        self.subir_alla(1)
        sh(self.aqui, "fetch", "-q")
        sh(self.aqui, "remote", "set-url", "origin", str(self.base / "no-esta.git"))
        d = self.vuelta()
        self.assertTrue(d["falla"])
        self.assertEqual((d["estado"], self.registro()), ("atras", []))

    def test_a_medias_de_algo_no_se_toca(self):
        self.subir_alla(1)
        antes = self.cabeza()
        for marca, que in (("MERGE_HEAD", "un merge"), ("CHERRY_PICK_HEAD", "un cherry-pick"), ("REVERT_HEAD", "un revert")):
            with self.subTest(marca=marca):
                (self.aqui / ".git" / marca).write_text(antes + "\n")
                d = self.vuelta()
                self.assertEqual(d["intento_solo"]["estado"], "a-medias")
                self.assertIn(que, d["intento_solo"]["detalle"])
                (self.aqui / ".git" / marca).unlink()
        (self.aqui / ".git" / "rebase-apply").mkdir()  # un `git am` deja la rama puesta
        self.assertIn("un rebase", self.vuelta()["intento_solo"]["detalle"])
        self.assertEqual(self.cabeza(), antes)
        (self.aqui / ".git" / "rebase-apply").rmdir()
        self.assertEqual(self.vuelta()["estado"], "al-dia")

    def test_un_rebase_de_verdad_a_medias(self):
        commit(self.aqui, "a.md", "aquí\n", "aquí")
        self.subir_alla(1, "a.md")
        sh(self.aqui, "fetch", "-q")
        r = subprocess.run(["git", "-C", str(self.aqui), "rebase", "origin/main"], capture_output=True)
        self.assertNotEqual(r.returncode, 0, "choca")
        antes = (self.cabeza(), sh(self.aqui, "status", "--porcelain"))
        self.vuelta()
        self.assertEqual((self.cabeza(), sh(self.aqui, "status", "--porcelain")), antes)
        self.assertEqual(self.registro(), [])

    def test_sin_rama_de_arriba(self):
        sh(self.aqui, "branch", "--unset-upstream")
        self.subir_alla(1)
        antes = self.cabeza()
        self.assertEqual(self.vuelta()["estado"], "sin-arriba")
        self.assertEqual((self.cabeza(), self.registro()), (antes, []))

    def test_con_el_candado_tomado_queda_para_la_siguiente(self):
        import fcntl

        self.subir_alla(1)
        real = rad._traer_solo

        def con_otro(config, repo):  # otro toma el candado entre el fetch y el merge
            with open(self.aqui / ".git" / "telar-subir.lock", "w") as f:
                fcntl.flock(f, fcntl.LOCK_EX)
                return real(config, repo)

        with mock.patch.object(rad, "_traer_solo", side_effect=con_otro):
            d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"], self.registro()), ("atras", None, []))
        self.assertEqual(self.vuelta()["estado"], "al-dia")

    def test_cuales(self):
        for traer, nombres, perdidos in (('"todos"', {"casa", "equipo"}, []), ('"raiz"', {"casa"}, []),
                                         ('["raiz", "equipo"]', {"casa", "equipo"}, []), ('["otro"]', set(), ["otro"]),
                                         ('"no"', set(), [])):
            with self.subTest(traer=traer):
                self.escribir_config(f"\n[al_dia]\ntraer = {traer}\n")
                solos, faltan = rad.se_traen_solos(self.config())
                self.assertEqual(({r.name for r in solos}, faltan), (nombres, perdidos))

    def test_el_registro_es_corto(self):
        with mock.patch.object(rad, "LINEAS", 3):
            for i in range(5):
                rad._registrar(self.config(), {"i": i})
        self.assertEqual([l["i"] for l in self.registro()], [2, 3, 4])

    def test_doctor(self):
        from types import SimpleNamespace

        from telar.ordenes import doctor

        def dice():
            return [(r["estado"], r["dice"]) for r in doctor._traer_solos(SimpleNamespace(config=self.config()))]

        self.assertEqual(dice(), [(doctor.OK, "equipo: todavía no ha traído nada")])
        self.subir_alla(2)
        self.vuelta()
        [(estado, texto)] = dice()
        self.assertEqual(estado, doctor.OK)
        self.assertIn("2 commits", texto)
        self.subir_alla(1, "a.md")
        (self.aqui / "a.md").write_text("a medias\n")
        self.vuelta()
        [(estado, texto)] = dice()
        self.assertEqual(estado, doctor.AVISO)
        self.assertIn("a.md", texto)
        self.escribir_config('\n[al_dia]\ntraer = ["otro", "raiz"]\n')
        self.assertEqual([e for e, _ in dice()], [doctor.AVISO, doctor.AVISO], "un nombre perdido, y la raíz sin rama de arriba")
        self.escribir_config('\n[al_dia]\ncada = "no"\ntraer = "todos"\n')
        self.assertIn("apagado", dice()[0][1])
        self.escribir_config()
        self.assertEqual(dice(), [])


class JuntarSolo(ConTraer):
    """El que divergió y se trae solo: si lo suyo son solo commits automáticos de telar, se junta con un merge y se sube."""

    def automatico(self, archivo: str, texto: str, mensaje: str = "tareas: x completar") -> str:
        from telar import git

        commit(self.aqui, archivo, texto, mensaje)
        corto = sh(self.aqui, "rev-parse", "--short", "HEAD").strip()
        git.anotar(self.estado, git.Resultado(repo=str(self.aqui), rama="main", commit=corto, estado="commiteado"), mensaje, automatico=True)
        return self.cabeza()

    def en_el_origen(self) -> str:
        return subprocess.run(["git", "-C", str(self.origen), "rev-parse", "main"], capture_output=True, text=True).stdout.strip()

    def nada_cambio(self, antes: str, arriba: str) -> None:
        self.assertEqual((self.cabeza(), self.en_el_origen()), (antes, arriba))
        self.assertFalse((self.aqui / ".git" / "MERGE_HEAD").exists())
        self.assertEqual(sh(self.aqui, "stash", "list"), "")

    def test_solo_automaticos_se_junta_con_un_merge_y_sube(self):
        suyos = [self.automatico("c.md", f"{i}\n", f"tareas: t-{i} completar") for i in range(2)]
        self.subir_alla(3)
        de_alla = self.cabeza(self.alla)
        (self.aqui / "a.md").write_text("a medias\n")
        d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"], d["atras"], d["sin_subir"]), ("al-dia", None, 0, 0))
        self.assertEqual((d["traido_solo"]["llegaron"], d["traido_solo"]["subidos"]), (3, 3), "los dos suyos y el merge")
        self.assertEqual(self.en_el_origen(), self.cabeza())
        self.assertEqual(sh(self.aqui, "log", "-1", "--format=%P").split(), [de_alla, suyos[-1]], "un merge: ningún hash cambió")
        self.assertEqual((self.aqui / "a.md").read_text(), "a medias\n", "lo sin commitear queda")
        self.assertEqual(((self.aqui / "b.md").read_text(), (self.aqui / "c.md").read_text()), ("allá 2\n", "1\n"))
        self.assertEqual(sh(self.aqui, "status", "--porcelain").split(), ["M", "a.md"])
        # y la otra máquina, que ahora va solo atrás, avanza hasta el mismo commit
        sh(self.alla, "pull", "-q", "--ff-only")
        self.assertEqual(self.cabeza(self.alla), self.cabeza())

    def test_con_un_commit_de_otro_no(self):
        self.automatico("c.md", "1\n")
        commit(self.aqui, "d.md", "mío\n", "tareas: x completar")  # con el título de uno de telar, y no lo es
        self.subir_alla(1)
        antes, arriba = self.cabeza(), self.en_el_origen()
        d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"]["estado"]), ("divergido", "divergido"))
        self.assertIn("uno no lo hizo telar solo", d["intento_solo"]["detalle"])
        self.nada_cambio(antes, arriba)

    def test_un_commit_que_un_rebase_cambio_no_se_reconoce(self):
        self.automatico("c.md", "1\n")
        sh(self.aqui, "commit", "-q", "--amend", "-m", "tareas: x completar, corregido")
        self.subir_alla(1)
        antes, arriba = self.cabeza(), self.en_el_origen()
        self.assertEqual(self.vuelta()["intento_solo"]["estado"], "divergido")
        self.nada_cambio(antes, arriba)

    def test_con_choque_no(self):
        self.automatico("a.md", "aquí\n")
        self.subir_alla(1, "a.md")
        antes, arriba = self.cabeza(), self.en_el_origen()
        for _ in range(2):
            d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"]["estado"]), ("divergido", "choque"))
        self.assertIn("a.md", d["intento_solo"]["detalle"])
        self.assertEqual((self.aqui / "a.md").read_text(), "aquí\n")
        self.nada_cambio(antes, arriba)
        self.assertEqual(len(self.registro()), 1, "se dice una vez")

    def subio_aparte(self, d: dict, antes: str, arriba: str, indice: str, sucio: str) -> None:
        """Lo de aquí quedó arriba, y aquí no cambió nada: la copia queda atrás."""
        self.assertEqual((d["estado"], d["sin_subir"], d["intento_solo"]["estado"]), ("atras", 0, "pisaria"))
        self.assertEqual((d["traido_solo"]["llegaron"], d["traido_solo"]["subidos"]), (0, 2))
        padres = subprocess.run(["git", "-C", str(self.origen), "log", "-1", "--format=%P", "main"], capture_output=True, text=True).stdout.split()
        self.assertEqual(padres, [arriba, antes], "un merge con lo de los dos, y nunca a la fuerza")
        self.assertEqual((self.cabeza(), sh(self.aqui, "ls-files", "-s"), sh(self.aqui, "status", "--porcelain")), (antes, indice, sucio))
        self.assertEqual(sh(self.aqui, "stash", "list"), "")

    def test_si_pisaria_lo_sin_commitear_sube_aparte(self):
        self.automatico("c.md", "1\n")
        self.subir_alla(1, "a.md")
        (self.aqui / "a.md").write_text("a medias\n")
        antes, arriba = self.cabeza(), self.en_el_origen()
        indice, sucio = sh(self.aqui, "ls-files", "-s"), sh(self.aqui, "status", "--porcelain")
        d = self.vuelta()
        self.subio_aparte(d, antes, arriba, indice, sucio)
        self.assertEqual((self.aqui / "a.md").read_text(), "a medias\n")
        self.assertIn("a.md", d["intento_solo"]["detalle"])
        self.assertEqual(json.loads((self.estado / "commits.log").read_text().splitlines()[-1])["como"], "aparte")
        # la vuelta siguiente, sin nada nuevo, no sube ni repite nada
        fusion = self.en_el_origen()
        otra = self.vuelta()
        self.assertEqual((otra["intento_solo"], otra["traido_solo"], self.en_el_origen()), (d["intento_solo"], d["traido_solo"], fusion))
        # otra acción, con lo sucio todavía ahí: sube igual, y mientras tanto no se dice que no se pudo
        self.automatico("d.md", "2\n")
        self.assertEqual(rad.por_juntar(self.config(), self.aqui), (False, rad.PROXIMA))
        self.assertEqual((self.vuelta()["sin_subir"], (self.aqui / "a.md").read_text()), (0, "a medias\n"))
        # al soltarlo, la copia se pone al día
        sh(self.aqui, "checkout", "-q", "--", "a.md")
        d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"], self.cabeza()), ("al-dia", None, self.en_el_origen()))
        self.assertEqual(((self.aqui / "c.md").read_text(), (self.aqui / "d.md").read_text()), ("1\n", "2\n"))

    def test_si_pisaria_y_no_se_cumple_algo_no_sube_aparte(self):
        self.automatico("c.md", "1\n")
        self.subir_alla(1, "a.md")
        (self.aqui / "a.md").write_text("a medias\n")
        hook = self.aqui / ".git" / "hooks" / "pre-push"
        hook.parent.mkdir(exist_ok=True)
        hook.write_text("#!/bin/sh\necho 'hoy no' >&2\nexit 1\n")
        hook.chmod(0o755)
        antes, arriba = self.cabeza(), self.en_el_origen()
        d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"]["estado"]), ("divergido", "no-subio"))
        self.nada_cambio(antes, arriba)
        hook.unlink()
        commit(self.aqui, "e.md", "mío\n", "a mano")
        antes = self.cabeza()
        self.assertEqual(self.vuelta()["intento_solo"]["estado"], "divergido")
        self.nada_cambio(antes, arriba)
        self.assertEqual((self.aqui / "a.md").read_text(), "a medias\n")

    def test_un_ignorado_que_llega_tampoco_se_pisa_al_juntar(self):
        (self.aqui / ".git" / "info" / "exclude").write_text("llave.env\n")
        (self.aqui / "llave.env").write_text("mía\n")
        self.automatico("c.md", "1\n")
        self.subir_alla(1, "llave.env")
        antes, arriba = self.cabeza(), self.en_el_origen()
        indice, sucio = sh(self.aqui, "ls-files", "-s"), sh(self.aqui, "status", "--porcelain")
        self.subio_aparte(self.vuelta(), antes, arriba, indice, sucio)
        self.assertEqual((self.aqui / "llave.env").read_text(), "mía\n")

    def test_a_medias_de_algo_no_se_junta(self):
        self.automatico("c.md", "1\n")
        self.subir_alla(1)
        antes, arriba = self.cabeza(), self.en_el_origen()
        (self.aqui / ".git" / "CHERRY_PICK_HEAD").write_text(antes + "\n")
        self.assertEqual(self.vuelta()["intento_solo"]["estado"], "a-medias")
        self.nada_cambio(antes, arriba)

    def test_fuera_de_traer_no(self):
        self.escribir_config()
        self.automatico("c.md", "1\n")
        self.subir_alla(1)
        antes, arriba = self.cabeza(), self.en_el_origen()
        d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"]), ("divergido", None))
        self.assertEqual(rad.traer(self.config(), "equipo")["estado"], "divergido", "el botón tampoco junta")
        self.nada_cambio(antes, arriba)

    def test_con_subir_false_no(self):
        self.CONFIG = self.CONFIG.replace('ruta = "{equipo}"\n', 'ruta = "{equipo}"\nsubir = false\n')
        self.escribir_config('\n[al_dia]\ntraer = ["equipo"]\n')
        self.automatico("c.md", "1\n")
        self.subir_alla(1)
        antes, arriba = self.cabeza(), self.en_el_origen()
        self.assertIn("subir = false", self.vuelta()["intento_solo"]["detalle"])
        self.nada_cambio(antes, arriba)

    def test_el_indice_de_tareas_de_un_readme_no_choca(self):
        """Cada tarea que nace cambia el índice de su README, en las dos copias a la vez."""
        from test_fusion_indice import l, leeme

        commit(self.aqui, ".gitattributes", "README.md merge=telar-indice\n", "atributos")
        commit(self.aqui, "README.md", leeme(l("far-0001")), "índice")
        sh(self.aqui, "push", "-q"), sh(self.alla, "pull", "-q")
        self.automatico("README.md", leeme(l("far-0001"), l("far-aaaa")), "tareas: far-aaaa add")
        commit(self.alla, "README.md", leeme(l("far-0001"), l("far-bbbb")), "tareas: far-bbbb add")
        sh(self.alla, "push", "-q")
        d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"]), ("al-dia", None))
        self.assertEqual((self.aqui / "README.md").read_text(), leeme(l("far-0001"), l("far-aaaa"), l("far-bbbb")))

    def test_la_misma_tarea_en_las_dos_copias_no_choca(self):
        """La página anota en una tarea, y en la otra máquina un agente la cierra en el mismo minuto."""
        from test_fusion_tarea import ABIERTA, CERRADA, CON_NOTA

        commit(self.aqui, ".gitattributes", "**/tareas/*-????.md merge=telar-tarea\n", "atributos")
        (self.aqui / "tareas").mkdir()
        commit(self.aqui, "tareas/far-3f9a.md", ABIERTA, "una tarea")
        sh(self.aqui, "push", "-q"), sh(self.alla, "pull", "-q")
        self.automatico("tareas/far-3f9a.md", CON_NOTA, "tareas: far-3f9a nota")
        commit(self.alla, "tareas/far-3f9a.md", CERRADA, "tareas: far-3f9a completar")
        sh(self.alla, "push", "-q")
        d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"]), ("al-dia", None))
        hecho = (self.aqui / "tareas" / "far-3f9a.md").read_text()
        for x in ("estado: hecha\n", "cerrada: 2026-12-28\n", "[nota] instrucción a «Faro»", "[cierre] listo"):
            self.assertIn(x, hecho)
        self.assertNotIn("quien_la_tiene", hecho)

    def test_una_ruta_relativa_se_lee_desde_la_raiz(self):
        self.escribir_config('\n[repos.otro]\nruta = "equipo"\n[al_dia]\ntraer = ["otro"]\n')
        self.assertEqual({r.name for r in rad.se_traen_solos(self.config())[0]}, {"equipo"})

    def test_solo_sin_subir_se_sube_aunque_no_llegue_nada(self):
        self.automatico("c.md", "1\n")
        (self.aqui / "a.md").write_text("a medias\n")
        antes = self.cabeza()
        d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"], self.en_el_origen(), self.cabeza()), ("al-dia", None, antes, antes))
        self.assertEqual((d["traido_solo"]["llegaron"], d["traido_solo"]["subidos"]), (0, 1))
        self.assertEqual((self.aqui / "a.md").read_text(), "a medias\n")
        self.assertEqual(self.vuelta()["traido_solo"], d["traido_solo"], "sin nada nuevo, no se dice de nuevo")
        self.assertEqual(len(self.registro()), 1)

    def test_solo_sin_subir_no_se_sube_si_algo_no_se_cumple(self):
        def no_sube():
            antes, arriba = self.cabeza(), self.en_el_origen()
            d = self.vuelta()
            self.assertEqual((d["estado"], d["traido_solo"], d["intento_solo"]), ("sin-subir", None, None))
            self.nada_cambio(antes, arriba)

        self.automatico("c.md", "1\n")
        with self.subTest("fuera de traer"):
            self.escribir_config()
            no_sube()
        with self.subTest("subir = false"):
            de_antes, self.CONFIG = self.CONFIG, self.CONFIG.replace('ruta = "{equipo}"\n', 'ruta = "{equipo}"\nsubir = false\n')
            self.escribir_config('\n[al_dia]\ntraer = ["equipo"]\n')
            no_sube()
            self.CONFIG = de_antes
        self.escribir_config('\n[al_dia]\ntraer = ["equipo"]\n')
        with self.subTest("a medias"):
            f = self.aqui / ".git" / "CHERRY_PICK_HEAD"
            f.write_text(self.cabeza() + "\n")
            no_sube()
            f.unlink()
        with self.subTest("con uno de otro"):
            commit(self.aqui, "d.md", "mío\n", "a mano")
            no_sube()
            self.assertEqual(rad.por_juntar(self.config(), self.aqui),
                             (True, "uno no lo hizo telar solo («a mano»): telar sube solo cuando todos son suyos"))

    def test_si_la_subida_de_lo_de_aqui_no_pasa_se_dice(self):
        self.automatico("c.md", "1\n")
        hook = self.aqui / ".git" / "hooks" / "pre-push"
        hook.parent.mkdir(exist_ok=True)
        hook.write_text("#!/bin/sh\necho 'hoy no' >&2\nexit 1\n")
        hook.chmod(0o755)
        arriba = self.en_el_origen()
        d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"]["estado"], d["traido_solo"], self.en_el_origen()), ("sin-subir", "no-subio", None, arriba))
        self.assertTrue(d["intento_solo"]["detalle"].startswith("no pude subir lo de aquí ("))
        self.assertEqual(self.doctor(en=3600)[0][:2], ("commits sin subir", "falla"))
        hook.unlink()
        self.assertEqual((self.vuelta()["estado"], self.doctor(en=3600)[0][0]), ("al-dia", "traer solo"))

    def test_si_la_subida_no_pasa_se_dice_y_se_reintenta(self):
        self.automatico("c.md", "1\n")
        self.subir_alla(2)
        arriba = self.en_el_origen()
        hook = self.aqui / ".git" / "hooks" / "pre-push"
        hook.parent.mkdir(exist_ok=True)
        hook.write_text("#!/bin/sh\necho 'hoy no' >&2\nexit 1\n")
        hook.chmod(0o755)
        d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"]["estado"], d["traido_solo"]["llegaron"]), ("sin-subir", "no-subio", 2))
        self.assertIn("hoy no", d["intento_solo"]["detalle"])
        self.assertEqual(self.en_el_origen(), arriba, "nunca a la fuerza")
        self.assertEqual(self.vuelta()["intento_solo"], d["intento_solo"])
        junto = self.cabeza()
        hook.unlink()
        d = self.vuelta()
        self.assertEqual((d["estado"], d["intento_solo"], self.en_el_origen(), self.cabeza()), ("al-dia", None, junto, junto))
        self.assertEqual((d["traido_solo"]["llegaron"], d["traido_solo"]["subidos"]), (2, 2))

    def test_el_doctor_dice_por_que_no(self):
        from types import SimpleNamespace

        from telar.ordenes import doctor

        self.automatico("a.md", "aquí\n")
        self.subir_alla(1, "a.md")
        self.vuelta()
        [r] = doctor._traer_solos(SimpleNamespace(config=self.config()))
        self.assertEqual(r["estado"], doctor.AVISO)
        self.assertIn("chocan en a.md", r["dice"])

    def doctor(self, en: float = 0) -> list[tuple[str, str, str]]:
        """Lo que dicen de `equipo` «commits sin subir» y «traer solo», en `en` segundos."""
        import time
        from types import SimpleNamespace

        from telar.ordenes import doctor

        ctx, dichos, ahora = SimpleNamespace(config=self.config()), set(), time.time()
        with mock.patch.object(doctor.time, "time", return_value=ahora + en):
            filas = doctor._sin_subir(ctx, dichos)
        return [(r["nombre"], r["estado"], r["dice"]) for r in [*filas, *doctor._traer_solos(ctx, dichos)]]

    def test_el_doctor_dice_la_causa_una_vez(self):
        self.automatico("a.md", "aquí\n")
        # la vuelta los sube: mientras le toque, nada; si ya debió pasar, no está corriendo
        self.assertEqual([n for n, *_ in self.doctor(en=600)], ["traer solo"])
        [(_, estado, dice), _] = self.doctor(en=3600)
        self.assertEqual(estado, "falla")
        self.assertIn("no ha pasado (¿corre telar serve?)", dice)
        # llegó algo, y la vuelta no pudo
        self.subir_alla(1, "a.md")
        self.vuelta()
        filas = self.doctor(en=3600)
        self.assertEqual([(n, e) for n, e, _ in filas], [("commits sin subir", "falla"), ("traer solo", "ok")])
        self.assertEqual(sum("chocan en a.md" in dice for *_, dice in filas), 1)
        self.assertEqual(self.doctor()[0][1], "aviso")  # recién, un aviso

    def test_lo_que_se_le_dice_a_la_pagina(self):
        from telar import git, solo_aqui

        corto = self.automatico("a.md", "aquí\n")[:7]
        git.anotar(self.estado, git.Resultado(repo=str(self.aqui), rama="main", commit=corto, estado="commiteado"), "tareas: x completar",
                   automatico=True, marcas=("a" * 12,))
        quedo = lambda: solo_aqui.como_quedaron(self.config(), ["a" * 12])["a" * 12]
        self.assertEqual((quedo()["una_vez"], quedo()["repo"], quedo()["motivo"]), (True, "equipo", rad.PROXIMA))
        self.subir_alla(1, "a.md")
        self.vuelta()
        self.assertIn("chocan en a.md", quedo()["motivo"])
        self.escribir_config()  # fuera de `traer`
        self.assertEqual((quedo()["una_vez"], quedo()["motivo"]), (True, "telar no sube solo en ese repositorio"))


class LaConfiguracion(Prueba):
    def test_al_dia(self):
        base = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, base, ignore_errors=True)
        ruta = base / "c.toml"
        ruta.write_text('[al_dia]\ncada = "10m"\ntope = 5\nsincronizar = "y"\n')
        a = cfg.cargar(ruta).al_dia
        self.assertEqual((a.cada, a.tope, a.sincronizar), (600.0, 5.0, "y"))
        self.assertEqual((cfg.Config().al_dia.cada, rad.CADA), (0, 0), "sin [al_dia], apagado: no sale a la red")
        self.assertEqual(rad.estado(cfg.Config()), [])
        ruta.write_text('[al_dia]\ntope = 5\n')
        self.assertEqual(cfg.cargar(ruta).al_dia.cada, cfg.AL_DIA_CADA, "declararla lo enciende, cada 5 min")
        self.assertEqual(cfg.cargar(ruta).al_dia.traer, (), "traer solo viene apagado")
        ruta.write_text('[al_dia]\ntraer = ["raiz", "equipo", "raiz"]\n')
        self.assertEqual(cfg.cargar(ruta).al_dia.traer, ("raiz", "equipo"))
        for malo in ('[al_dia]\ntraer = true\n', '[al_dia]\ntraer = [1]\n', '[al_dia]\notra = 1\n', '[al_dia]\ntope = 0\n', '[al_dia]\ncada = "pronto"\n', '[al_dia]\nsincronizar = 1\n'):
            ruta.write_text(malo)
            with self.subTest(malo=malo), self.assertRaises(cfg.ErrorDeConfig):
                cfg.cargar(ruta)


class LaApi(ConRepos):
    @unittest.skipUnless(HAY_FASTAPI, "sin fastapi")
    def test_la_api(self):
        from fastapi.testclient import TestClient

        from telar import api

        self.subir_alla(1)
        rad.revisar_ya(self.config(), forzar=True)
        c = TestClient(api.app)
        d = c.get("/repos/al-dia").json()
        equipo = next(r for r in d["repos"] if r["nombre"] == "equipo")
        self.assertEqual((equipo["atras"], equipo["maquina"]), (1, ""))
        self.assertEqual(d["sincronizar"]["tecla"], "n")
        r = c.post("/repos/traer", json={"repo": "equipo"})
        self.assertEqual((r.status_code, r.json()["estado"]), (200, "traido"), r.text)
        self.assertEqual(c.post("/repos/traer", json={"repo": "otro"}).json()["estado"], "fallo")


if __name__ == "__main__":
    unittest.main()
