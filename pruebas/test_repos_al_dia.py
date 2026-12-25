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


class TraerSolo(ConRepos):
    """`[al_dia] traer`: lo del botón, después de cada fetch y sin que nadie lo pida."""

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
