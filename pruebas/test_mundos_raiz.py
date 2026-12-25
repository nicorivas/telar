"""Los mundos en la raíz (`<raiz>/.telar/mundos.toml`, telar.mundos_raiz): los define para todas las máquinas. Se leen con la
configuración, que en cada máquina suma rutas y etiquetas y pisa lo demás campo por campo; ⚙ mundos escribe en la raíz y saca
de la máquina lo que lo taparía (una ruta absoluta, al revés), sin escribir un horario que no se entiende o que se pisa con el
de otro mundo (422 con el porqué); un mundo se crea, se renombra (sin que lo que dice el nombre de antes salga de él) y se
borra; las carpetas se reparten; lo escrito se commitea solo (ese archivo, nada más) y se sube; y `telar mundos migrar` pasa
los de una máquina a la raíz con respaldo, sin cambiar lo que rige. Y la cuenta de los choques
(telar.horario.choques), la misma que dibuja la vista previa de la semana en la página."""

from __future__ import annotations

import contextlib
import io
import shutil
import subprocess
import tempfile
import time
import tomllib
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import HAY_FASTAPI, Prueba  # noqa: E402  (pone src/ en el camino)

from telar import config as cfg
from telar import horario, mundos, mundos_raiz

MAQUINA = """# la configuración de esta máquina
raiz = "{raiz}"
estado = "{estado}"

[mundos]
fuera = "personal"

[mundos.trabajo]
rutas = ["empresa/"]
horario = "lun-vie 9:00-19:00"   # el de siempre

[mundos.personal]
rutas = ["casa/"]
color = "verde"
"""


def sh(carpeta: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(carpeta), *args], check=True, capture_output=True, text=True).stdout


def forma(m) -> list:
    return [(t.dias, t.desde, t.hasta) for t in m.horario]


class Choques(unittest.TestCase):
    def tramos(self, *textos):
        return tuple(horario.leer_tramo(t) for t in textos)

    def test_dos_que_se_pisan_dicen_donde_por_dia(self):
        c = horario.choques({"trabajo": self.tramos("lun-vie 9-19"), "estudio": self.tramos("lun,mié 18-20")})
        self.assertEqual(c, [{"mundos": ["trabajo", "estudio"], "dia": 1, "desde": 1080, "hasta": 1140},
                             {"mundos": ["trabajo", "estudio"], "dia": 3, "desde": 1080, "hasta": 1140}])
        self.assertEqual(horario.decir_choque(c[0]), "«trabajo» y «estudio» se pisan el lunes de 18:00 a 19:00")

    def test_los_que_se_tocan_no_se_pisan_ni_los_de_un_mismo_mundo(self):
        self.assertEqual(horario.choques({"trabajo": self.tramos("lun-vie 9-13", "lun-vie 12-19"),
                                          "noche": self.tramos("lun-vie 19-23")}), [])

    def test_la_medianoche_del_sabado_sigue_el_domingo(self):
        c = horario.choques({"fiesta": self.tramos("sáb 22:00-2:00"), "domingo": self.tramos("dom")})
        self.assertEqual(c, [{"mundos": ["fiesta", "domingo"], "dia": 0, "desde": 0, "hasta": 120}])
        self.assertEqual(horario.hora(1440), "24:00")


class Base(Prueba):
    def setUp(self):
        super().setUp()
        self.raiz = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.raiz, ignore_errors=True)
        self.ruta = self.raiz / "config" / "config.toml"
        self.ruta.parent.mkdir()
        self.ruta.write_text(MAQUINA.format(raiz=self.raiz, estado=self.raiz / "estado"))
        self.archivo = self.raiz / ".telar" / "mundos.toml"

    def config(self) -> cfg.Config:
        return cfg.cargar(self.ruta)

    def de(self, archivo: Path) -> dict:
        return tomllib.loads(archivo.read_text()).get("mundos", {}) if archivo.exists() else {}


class Leerlos(Base):
    def test_sin_archivo_de_la_raiz_rige_lo_de_la_maquina(self):
        c = self.config()
        self.assertEqual(c.mundos_archivo, self.archivo)
        self.assertEqual(forma(c.mundos[0]), [((1, 2, 3, 4, 5), 540, 1140)])
        self.assertEqual(c.mundos_donde, {
            "mundos": {"trabajo": "maquina", "personal": "maquina"}, "fuera": "maquina",
            "campos": {"trabajo": {"rutas": "maquina", "horario": "maquina"}, "personal": {"rutas": "maquina", "color": "maquina"}},
            "aqui": {"trabajo": {"rutas": ["empresa/"]}, "personal": {"rutas": ["casa/"]}}})

    def test_la_raiz_debajo_y_la_maquina_pisa_mundo_por_mundo(self):
        self.archivo.parent.mkdir()
        self.archivo.write_text('[mundos]\nfuera = "trabajo"\n\n[mundos.trabajo]\nhorario = "lun-jue 8-17"\n\n'
                             '[mundos.personal]\nhorario = ["sáb-dom"]\n')
        c = self.config()
        trabajo, personal = c.mundos
        self.assertEqual(forma(trabajo), [((1, 2, 3, 4, 5), 540, 1140)], "trabajo: el de la máquina")
        self.assertEqual(forma(personal), [((0, 6), 0, 1440)], "personal: el de la raíz")
        self.assertEqual(c.mundos_fuera, "personal", "fuera: el de la máquina")
        self.assertEqual((c.mundos_donde["campos"]["trabajo"]["horario"], c.mundos_donde["campos"]["personal"]["horario"],
                          c.mundos_donde["fuera"]), ("maquina", "raiz", "maquina"))
        d = mundos.para_la_configuracion(c, etiquetas={})
        self.assertEqual([(m["vive"], m["pisa"], m["solo_aqui"]) for m in d["mundos"]],
                         [("raiz", ["horario"], {"rutas": ["empresa/"]}), ("raiz", ["color"], {"rutas": ["casa/"]})])
        # sin lo de la máquina, rige la raíz
        cfg.escribir_clave("mundos.trabajo", "horario", None, self.ruta)
        cfg.escribir_clave("mundos", "fuera", None, self.ruta)
        c = self.config()
        self.assertEqual(forma(c.mundos[0]), [((1, 2, 3, 4), 480, 1020)])
        self.assertEqual((c.mundos_fuera, c.mundos_donde["fuera"]), ("trabajo", "raiz"))
        d = mundos.para_la_configuracion(c, etiquetas={})
        self.assertEqual([m["pisa"] for m in d["mundos"]], [[], ["color"]])
        self.assertEqual((d["fuera_vive"], d["raiz"]), ("raiz", str(self.archivo)))

    def test_un_horario_vacio_en_la_maquina_tapa_el_de_la_raiz(self):
        self.archivo.parent.mkdir()
        self.archivo.write_text('[mundos.personal]\nhorario = "sáb-dom"\n')
        cfg.escribir_clave("mundos.personal", "horario", [], self.ruta)
        self.assertEqual({m.nombre: m.horario for m in self.config().mundos}["personal"], ())

    def test_la_raiz_dice_que_mundos_hay_aunque_la_maquina_no_los_nombre(self):
        self.archivo.parent.mkdir()
        self.archivo.write_text('[mundos]\nfuera = "estudio"\n\n[mundos.estudio]\nrutas = ["libros/"]\nhorario = "sáb 9-13"\n')
        self.ruta.write_text(f'raiz = "{self.raiz}"\n')
        c = self.config()
        self.assertEqual(([m.nombre for m in c.mundos], c.mundos_fuera, c.mundos_sobran), (["estudio"], "estudio", ()))
        self.assertEqual(mundos.de_ruta(c, "libros/uno.md"), "estudio")
        # con los de la máquina: primero los de la raíz, y después los que solo hay aquí
        self.ruta.write_text(MAQUINA.format(raiz=self.raiz, estado=self.raiz / "estado"))
        c = self.config()
        self.assertEqual([m.nombre for m in c.mundos], ["estudio", "trabajo", "personal"])
        self.assertEqual(c.mundos_donde["mundos"], {"estudio": "raiz", "trabajo": "maquina", "personal": "maquina"})

    def test_las_rutas_y_las_etiquetas_se_suman(self):
        self.archivo.parent.mkdir()
        self.archivo.write_text('[mundos.trabajo]\nrutas = ["empresa", "clientes/"]\netiquetas = ["faro"]\n\n[mundos.personal]\n')
        self.ruta.write_text(self.ruta.read_text().replace('["empresa/"]', '["empresa/", "~/worktrees/x-"]\netiquetas = ["aqui"]'))
        trabajo = self.config().mundos[0]
        self.assertEqual(trabajo.rutas, ("empresa", "clientes/", "~/worktrees/x-"), "con barra o sin ella es la misma")
        self.assertEqual(trabajo.etiquetas, ("faro", "aqui"))

    def test_lo_que_cada_una_le_da_a_otro_es_aqui_del_que_dice_la_maquina(self):
        self.archivo.parent.mkdir()
        self.archivo.write_text('[mundos.trabajo]\nrutas = ["casa/", "clientes/"]\n\n[mundos.personal]\n')
        c = self.config()
        self.assertEqual((c.mundos[0].rutas, c.mundos[1].rutas), (("clientes/", "empresa/"), ("casa/",)), "y no tumba la carga")
        self.assertIn("«casa/» es de «trabajo» en la raíz y de «personal» en esta máquina", c.mundos_sobran[0])

    def test_un_tema_que_la_raiz_nombra_y_no_hay_no_tumba_la_carga(self):
        self.archivo.parent.mkdir()
        self.archivo.write_text('[mundos.personal]\ntema = "atardecer"\n')
        c = self.config()
        self.assertEqual((c.mundos_error, c.temas_faltan), ("", ("atardecer",)))

    def test_un_fuera_de_la_maquina_que_ya_no_hay_no_tumba_la_carga(self):
        self.archivo.parent.mkdir()
        self.archivo.write_text('[mundos.trabajo]\n')
        self.ruta.write_text(f'raiz = "{self.raiz}"\n[mundos]\nfuera = "huerta"\n')
        c = self.config()
        self.assertEqual(c.mundos_fuera, "")
        self.assertIn("huerta", c.mundos_sobran[0])

    def test_un_archivo_roto_no_tumba_nada_y_no_se_escribe_encima(self):
        self.archivo.parent.mkdir()
        for roto, dice in (('[mundos.trabajo]\n<<<<<<< HEAD\nhorario = "lun"\n', "no se lee"),
                           ('[mundos.trabajo]\nhorario = "lunes a viernes"\n', "mundos.trabajo.horario"),
                           ('[mundos.trabajo]\nrutas = ["~/x/"]\n', "absoluta"),
                           ('[mundos.trabajo]\nareas = ["x"]\n', "mundos.trabajo.areas"),
                           ('[antes]\nx = 3\n', "antes:"),
                           ('[hilos]\ntope = 3\n', "sobra «hilos»")):
            self.archivo.write_text(roto)
            c = self.config()
            self.assertIn(dice, c.mundos_error)
            self.assertEqual(forma(c.mundos[0]), [((1, 2, 3, 4, 5), 540, 1140)], "queda lo de la máquina")
            with self.assertRaises(cfg.ErrorDeConfig):
                mundos_raiz.cambiar(c, "trabajo", {"horario": "lun-vie 9-18"})
            self.assertEqual(self.archivo.read_text(), roto)

    def test_sin_raiz_todo_en_la_maquina(self):
        c = cfg.desde_dict({"mundos": {"trabajo": {"horario": "lun-vie 9-19"}}})
        self.assertIsNone(c.mundos_archivo)
        self.assertEqual(forma(c.mundos[0]), [((1, 2, 3, 4, 5), 540, 1140)])


class Escribirlos(Base):
    def test_el_horario_va_a_la_raiz_y_sale_de_la_maquina(self):
        mundos_raiz.cambiar(self.config(), "trabajo", {"horario": ["lun-vie 9:00-13:00", "lun-vie 14:00-18:30"]})
        self.assertEqual(self.de(self.archivo)["trabajo"], {"horario": ["lun-vie 9:00-13:00", "lun-vie 14:00-18:30"]})
        self.assertTrue(self.archivo.read_text().startswith("# Los mundos de telar"), "con su cabeza")
        aqui = self.de(self.ruta)
        self.assertNotIn("horario", aqui["trabajo"], "lo que lo taparía sale de la máquina")
        self.assertEqual(aqui["trabajo"]["rutas"], ["empresa/"], "lo demás queda")
        self.assertIn("# la configuración de esta máquina", self.ruta.read_text(), "los comentarios quedan")
        c = self.config()
        self.assertEqual(forma(c.mundos[0]), [((1, 2, 3, 4, 5), 540, 780), ((1, 2, 3, 4, 5), 840, 1110)])
        self.assertEqual(c.mundos_donde["campos"]["trabajo"], {"horario": "raiz", "rutas": "maquina"})

    def test_lo_demas_tambien_y_vacio_sale_de_los_dos(self):
        mundos_raiz.cambiar(self.config(), "personal", {"horario": "sáb-dom", "color": "azul", "rutas": ["casa/", "jardin"]})
        self.assertEqual(self.de(self.archivo)["personal"], {"horario": "sáb-dom", "color": "azul", "rutas": ["casa/", "jardin"]})
        self.assertEqual(self.de(self.ruta)["personal"], {}, "vacía: guarda el orden mientras «trabajo» solo esté aquí")
        self.assertEqual([m.nombre for m in self.config().mundos], ["trabajo", "personal"])
        mundos_raiz.cambiar(self.config(), "trabajo", {"horario": "lun-vie 9-18", "rutas": ["empresa/"]})
        self.assertEqual(self.de(self.ruta), {"fuera": "personal"}, "con todos en la raíz, las tablas vacías se van")
        self.assertEqual([m.nombre for m in self.config().mundos], ["trabajo", "personal"])
        mundos_raiz.cambiar(self.config(), "personal", {"horario": None, "color": ""})
        self.assertEqual(self.de(self.archivo)["personal"], {"rutas": ["casa/", "jardin"]})

    def test_una_ruta_absoluta_y_las_areas_van_a_la_maquina(self):
        mundos_raiz.cambiar(self.config(), "trabajo",
                            {"rutas": ["empresa/", "~/worktrees/x-", f"{self.raiz}/clientes/"], "areas": ["obra"]})
        self.assertEqual(self.de(self.archivo)["trabajo"]["rutas"], ["empresa/", "clientes/"], "la de dentro de la raíz, relativa")
        self.assertEqual(self.de(self.ruta)["trabajo"],
                         {"rutas": ["~/worktrees/x-"], "areas": ["obra"], "horario": "lun-vie 9:00-19:00"})
        self.assertEqual(self.config().mundos_error, "")

    def test_la_cabeza_de_cuando_decia_solo_el_horario_se_cambia(self):
        self.archivo.parent.mkdir()
        self.archivo.write_text(mundos_raiz.CABEZA_DE_ANTES + '\n[mundos.trabajo]\nhorario = "lun"  # corto\n')
        mundos_raiz.cambiar(self.config(), "trabajo", {"color": "azul"})
        texto = self.archivo.read_text()
        self.assertTrue(texto.startswith(mundos_raiz.CABEZA))
        self.assertNotIn("Cuándo rige cada mundo", texto)
        self.assertIn('horario = "lun"  # corto', texto, "lo que no se toca queda igual")

    def test_si_la_maquina_no_se_puede_escribir_la_raiz_queda_como_estaba(self):
        self.archivo.parent.mkdir()
        self.archivo.write_text('[mundos.trabajo]\n')
        antes = self.archivo.read_text()
        with mock.patch.object(cfg, "revisar_antes_de_escribir", side_effect=cfg.ErrorDeConfig("no")):
            with self.assertRaises(cfg.ErrorDeConfig):
                mundos_raiz.cambiar(self.config(), "trabajo", {"rutas": ["empresa/", "~/x/"]})
        self.assertEqual(self.archivo.read_text(), antes)

    def test_un_horario_que_se_pisa_no_se_escribe_y_dice_donde(self):
        antes = self.ruta.read_text()
        with self.assertRaises(cfg.ErrorDeConfig) as e:
            mundos_raiz.cambiar(self.config(), "personal", {"horario": "vie 18:00-23:00", "color": "azul"})
        self.assertIn("«personal» y «trabajo» se pisan el viernes de 18:00 a 19:00", str(e.exception))
        self.assertEqual(self.ruta.read_text(), antes, "ni el color: nada")
        self.assertFalse(self.archivo.exists())
        # el mismo mundo puede cambiar el suyo encima de lo que tenía
        mundos_raiz.cambiar(self.config(), "trabajo", {"horario": "lun-vie 10-20"})

    def test_un_horario_que_no_se_entiende_no_se_escribe(self):
        for malo in ("lunes a viernes", "lun 9-9", "lun 25-26", ["lun 9-12", "mar 7"]):
            with self.assertRaises(cfg.ErrorDeConfig, msg=malo):
                mundos_raiz.cambiar(self.config(), "trabajo", {"horario": malo})
        self.assertFalse(self.archivo.exists())

    def test_un_mundo_que_no_hay(self):
        with self.assertRaises(KeyError):
            mundos_raiz.cambiar(self.config(), "estudio", {"horario": "sáb 9-13"})

    def test_fuera_a_la_raiz_y_ambos_sale_de_los_dos(self):
        mundos_raiz.cambiar_fuera(self.config(), "trabajo")
        self.assertEqual(self.de(self.archivo)["fuera"], "trabajo")
        self.assertNotIn("fuera", self.de(self.ruta))
        self.assertEqual(self.config().mundos_fuera, "trabajo")
        with self.assertRaises(cfg.ErrorDeConfig):
            mundos_raiz.cambiar_fuera(self.config(), "estudio")
        mundos_raiz.cambiar_fuera(self.config(), "")
        self.assertNotIn("fuera", self.de(self.archivo))
        self.assertEqual(self.config().mundos_fuera, "")

    def test_sin_raiz_todo_en_la_maquina_como_antes(self):
        self.ruta.write_text(self.ruta.read_text().replace(f'raiz = "{self.raiz}"\n', ""))
        mundos_raiz.cambiar(self.config(), "trabajo", {"horario": "lun-vie 8-17"})
        mundos_raiz.cambiar_fuera(self.config(), "trabajo")
        self.assertEqual(self.de(self.ruta)["trabajo"]["horario"], "lun-vie 8-17")
        self.assertEqual(self.de(self.ruta)["fuera"], "trabajo")
        self.assertFalse(self.archivo.exists())
        with self.assertRaises(cfg.ErrorDeConfig):   # el choque se revisa igual
            mundos_raiz.cambiar(self.config(), "personal", {"horario": "lun 16-20"})


class LaApi(Base):
    def setUp(self):
        super().setUp()
        if not HAY_FASTAPI:
            self.skipTest("sin el extra «serve»")
        from fastapi.testclient import TestClient

        from telar import api

        api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=cfg.cargar(self.ruta), perfil=None)
        self.addCleanup(api.app.dependency_overrides.clear)
        self.subidos = []
        viejo = mundos_raiz.subir_luego
        mundos_raiz.subir_luego = lambda config, **_: self.subidos.append(config.mundos_archivo)
        self.addCleanup(setattr, mundos_raiz, "subir_luego", viejo)
        self.c = TestClient(api.app)

    def test_patch_del_horario_a_la_raiz_y_dice_donde_vive(self):
        r = self.c.patch("/mundos/trabajo", json={"valores": {"horario": ["lun-vie 9:00-18:00"]}})
        self.assertEqual(r.status_code, 200, r.text)
        trabajo = r.json()["mundos"][0]
        self.assertEqual((trabajo["horario"][0]["texto"], trabajo["vive"], trabajo["pisa"]), ("lun-vie 9:00-18:00", "raiz", []))
        self.assertEqual((r.json()["raiz"], r.json()["choques"]), (str(self.archivo), []))
        self.assertEqual(self.subidos, [self.archivo], "lo escrito en la raíz se sube")

    def test_un_choque_es_422_con_el_porque_y_no_se_sube(self):
        r = self.c.patch("/mundos/personal", json={"valores": {"horario": "sáb-dom; lun 18:30-20"}})
        self.assertEqual(r.status_code, 422)
        self.assertIn("se pisan el lunes de 18:30 a 19:00", r.text)
        self.assertEqual(self.c.patch("/mundos/trabajo", json={"valores": {"horario": "lunes"}}).status_code, 200)
        self.assertEqual(self.c.patch("/mundos/trabajo", json={"valores": {"horario": "lun 9-25"}}).status_code, 422)
        self.assertEqual(self.c.patch("/mundos/trabajo", json={"horario": "lun 9-12"}).status_code, 422, "otra forma")
        self.assertEqual(self.subidos, [self.archivo])

    def test_crear_renombrar_repartir_y_borrar(self):
        for d in ("libros/viejos", "casa/taller", "empresa"):
            (self.raiz / d).mkdir(parents=True)
        self.assertEqual(self.c.put("/mundos/estudio").status_code, 200)
        self.assertEqual(self.c.put("/mundos/estudio").status_code, 409)
        self.assertEqual(self.c.put("/mundos/fuera").status_code, 422)
        self.assertEqual(self.c.post("/mundos/carpetas", json={"ruta": "libros", "mundo": "estudio"}).status_code, 200)
        self.assertEqual(self.c.post("/mundos/carpetas", json={"ruta": "libros", "mundo": "huerta"}).status_code, 404)
        self.assertEqual(self.c.post("/mundos/carpetas", json={"ruta": "nada", "mundo": "estudio"}).status_code, 422)
        self.assertEqual(self.c.post("/mundos/carpetas", json={"ruta": "../x", "mundo": "estudio"}).status_code, 422)
        r = self.c.get("/mundos/carpetas", params={"en": ["", "libros"]}).json()["carpetas"]
        self.assertEqual({x["ruta"]: (x["mundo"], x["por"]) for x in r[""]},
                         {"casa": ("personal", "suya"), "empresa": ("trabajo", "suya"), "libros": ("estudio", "suya"),
                          "config": ("", "")})
        self.assertEqual([(x["ruta"], x["mundo"], x["por"], x["de"]) for x in r["libros"]],
                         [("libros/viejos", "estudio", "heredada", "libros/")])
        r = self.c.post("/mundos/estudio/nombre", json={"nombre": "taller"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual([m["nombre"] for m in r.json()["mundos"]], ["trabajo", "personal", "taller"])
        self.assertEqual(r.json()["pasaron"], {"agentes": [], "tareas": 0, "en": "", "fallas": {}})
        self.assertEqual(self.c.post("/mundos/taller/nombre", json={"nombre": "trabajo"}).status_code, 409)
        self.assertEqual(self.c.post("/mundos/estudio/nombre", json={"nombre": "otro"}).status_code, 404)
        self.assertEqual(self.c.delete("/mundos/taller").status_code, 200)
        self.assertEqual(self.c.delete("/mundos/taller").status_code, 404)
        self.assertEqual(set(self.subidos), {self.archivo})

    def test_fuera_a_la_raiz(self):
        r = self.c.patch("/mundos", json={"fuera": "trabajo"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual((r.json()["fuera"], r.json()["fuera_vive"]), ("trabajo", "raiz"))
        self.assertEqual(self.subidos, [self.archivo])


class Migrar(Base):
    def setUp(self):
        super().setUp()
        self.ruta.write_text(self.ruta.read_text().replace('["empresa/"]', '["empresa/", "~/worktrees/x-"]\nareas = ["obra"]')
                             + '\n[mundos.estudio]\nrutas = ["libros/"]\nhorario = "sáb 9-13"\n')
        self.archivo.parent.mkdir()
        self.archivo.write_text('[mundos.trabajo]\nhorario = "lunes-viernes 9-19"\n\n[mundos.personal]\n\n'
                                '[mundos.estudio]\nhorario = "sáb 10-13"\n')

    def test_ver_no_escribe(self):
        antes = (self.ruta.read_text(), self.archivo.read_text())
        plan = mundos_raiz.migrar(self.config(), ver=True)
        self.assertEqual([(p["mundo"], p["clave"]) for p in plan["pasan"]],
                         [("trabajo", "rutas"), ("personal", "rutas"), ("personal", "color"), ("estudio", "rutas"),
                          ("", "fuera")])
        self.assertEqual([(p["mundo"], p["clave"], p["valor"]) for p in plan["de_aqui"]],
                         [("trabajo", "rutas", ["~/worktrees/x-"]), ("trabajo", "areas", ["obra"])])
        self.assertIn('+rutas = ["libros/"]', plan["diffs"]["raiz"])
        self.assertIn('-rutas = ["libros/"]', plan["diffs"]["maquina"])
        self.assertEqual([(p["mundo"], p["clave"]) for p in plan["iguales"]], [("trabajo", "horario")],
                         "los mismos días y horas, aunque escritos de otra forma")
        self.assertEqual([(p["mundo"], p["aqui"], p["raiz"]) for p in plan["quedan"]], [("estudio", "sáb 9-13", "sáb 10-13")])
        self.assertFalse(plan["escrito"])
        self.assertEqual((self.ruta.read_text(), self.archivo.read_text()), antes)

    def test_pasa_lo_que_falta_con_respaldo_sin_cambiar_lo_que_rige(self):
        original = self.ruta.read_text()
        c = self.config()
        antes = ([forma(m) for m in c.mundos], c.mundos_fuera)
        plan = mundos_raiz.migrar(c)
        self.assertTrue(plan["escrito"])
        self.assertEqual(Path(plan["respaldo"]).read_text(), original, "el respaldo es la configuración de antes")
        self.assertTrue(plan["respaldo"].startswith(str(self.ruta) + ".antes-de-mundos-en-raiz-"))
        c = self.config()
        self.assertEqual(([forma(m) for m in c.mundos], c.mundos_fuera), antes, "rige lo mismo")
        self.assertEqual(self.de(self.archivo)["fuera"], "personal")
        aqui = self.de(self.ruta)
        self.assertEqual(aqui, {"trabajo": {"rutas": ["~/worktrees/x-"], "areas": ["obra"]}, "estudio": {"horario": "sáb 9-13"}},
                         "lo distinto, las rutas absolutas y las áreas de antes se quedan en la máquina")
        self.assertIn("# la configuración de esta máquina", self.ruta.read_text())
        self.assertEqual(self.de(self.archivo)["personal"], {"rutas": ["casa/"], "color": "verde"})
        plan = mundos_raiz.migrar(self.config())
        self.assertEqual((plan["pasan"], plan["iguales"], plan["escrito"]), ([], [], False), "otra vez: nada")

    def test_el_orden_no_cambia(self):
        self.archivo.write_text('[mundos.personal]\ncolor = "azul"\n')
        self.assertEqual([m.nombre for m in self.config().mundos], ["trabajo", "personal", "estudio"],
                         "los de la máquina, donde ella los puso")
        mundos_raiz.migrar(self.config())
        self.assertEqual([m.nombre for m in self.config().mundos], ["trabajo", "personal", "estudio"])
        self.assertEqual(list(self.de(self.archivo)), ["fuera", "trabajo", "personal", "estudio"])

    def test_lo_que_la_raiz_dice_igual_no_es_solo_de_esta_maquina(self):
        self.archivo.write_text('[mundos.trabajo]\nrutas = ["empresa/"]\n')
        c = self.config()
        aqui = next(m for m in mundos.para_la_configuracion(c)["mundos"] if m["nombre"] == "trabajo")["solo_aqui"]
        self.assertNotIn("empresa/", aqui.get("rutas", []))
        self.assertEqual(mundos_raiz.juntar({"trabajo": {"rutas": ["empresa", "~/obras/"]}}, mundos_raiz.leer_raiz(self.archivo)[0])[1]["aqui"],
                         {"trabajo": {"rutas": ["~/obras/"]}})

    def test_renombrar_uno_que_solo_dice_la_maquina_no_lo_mueve(self):
        self.archivo.write_text('[mundos.personal]\ncolor = "azul"\n')
        mundos_raiz.renombrar(self.config(), "trabajo", "oficina")
        self.assertEqual([m.nombre for m in self.config().mundos], ["oficina", "personal", "estudio"])

    def test_si_no_rige_igual_lo_devuelve_todo(self):
        original, de_raiz = self.ruta.read_text(), self.archivo.read_text()
        real = mundos_raiz._lo_que_rige
        cuenta = iter(range(10))
        mundos_raiz._lo_que_rige = lambda config: next(cuenta)   # «antes» y «después» nunca iguales
        self.addCleanup(setattr, mundos_raiz, "_lo_que_rige", real)
        with self.assertRaises(cfg.ErrorDeConfig):
            mundos_raiz.migrar(self.config())
        self.assertEqual((self.ruta.read_text(), self.archivo.read_text()), (original, de_raiz))

    def test_sin_raiz_no_hay_adonde(self):
        self.ruta.write_text('[mundos.trabajo]\nhorario = "lun-vie 9-19"\n')
        with self.assertRaises(cfg.ErrorDeConfig):
            mundos_raiz.migrar(self.config())


@unittest.skipUnless(shutil.which("git"), "sin git")
class Git(Base):
    """Commitear solo el archivo de la raíz, subirlo, y que la otra máquina rija igual al traer lo de arriba."""

    def setUp(self):
        super().setUp()
        self.base = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.base, ignore_errors=True)
        origen = self.base / "origen.git"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(origen)], check=True)
        self.a, self.b = self.base / "laptop", self.base / "servidor"
        for c in (self.a, self.b):
            subprocess.run(["git", "clone", "-q", str(origen), str(c)], check=True, capture_output=True)
            sh(c, "config", "user.email", "x@x"), sh(c, "config", "user.name", "x")
            sh(c, "checkout", "-q", "-b", "main")
        (self.a / "diario.md").write_text("hoy\n")
        sh(self.a, "add", "."), sh(self.a, "commit", "-qm", "inicio"), sh(self.a, "push", "-q", "-u", "origin", "main")
        sh(self.b, "pull", "-q", "origin", "main"), sh(self.b, "branch", "-q", "-u", "origin/main")
        mundos_de = '\n[mundos.trabajo]\nrutas = ["empresa/"]\n\n[mundos.personal]\nrutas = ["casa/"]\n'
        self.cfg_a, self.cfg_b = self.base / "cfg-a.toml", self.base / "cfg-b.toml"
        self.cfg_a.write_text(f'raiz = "{self.a}"\nestado = "{self.base / "estado-a"}"\n{mundos_de}')
        self.cfg_b.write_text(f'raiz = "{self.b}"\nestado = "{self.base / "estado-b"}"\n{mundos_de}')

    def test_lo_cambiado_en_una_rige_en_la_otra(self):
        (self.a / "suelto.md").write_text("de otro\n")
        mundos_raiz.cambiar(cfg.cargar(self.cfg_a), "trabajo", {"horario": "lun-vie 9-19"})
        mundos_raiz.cambiar_fuera(cfg.cargar(self.cfg_a), "personal")
        res = mundos_raiz.subir(cfg.cargar(self.cfg_a).mundos_archivo, estado=self.base / "estado-a")
        self.assertEqual(res.estado, "subido", res.detalle)
        self.assertEqual(sh(self.a, "show", "--name-only", "--format=", "HEAD").split(), [".telar/mundos.toml"])
        self.assertIn("?? suelto.md", sh(self.a, "status", "--porcelain"), "lo de otros queda como estaba")
        self.assertIn("mundos:", sh(self.a, "log", "-1", "--format=%s"))
        self.assertEqual(cfg.cargar(self.cfg_b).mundos[0].horario, ())
        sh(self.b, "pull", "-q")
        b = cfg.cargar(self.cfg_b)
        self.assertEqual((forma(b.mundos[0]), b.mundos_fuera), ([((1, 2, 3, 4, 5), 540, 1140)], "personal"))

    def test_subir_luego_junta_varios_cambios_en_un_commit(self):
        for h in ("lun-vie 9-17", "lun-vie 9-18", "lun-vie 9-19"):
            mundos_raiz.cambiar(cfg.cargar(self.cfg_a), "trabajo", {"horario": h})
            mundos_raiz.subir_luego(cfg.cargar(self.cfg_a), espera=0.3)
        limite = time.time() + 20
        while time.time() < limite and "mundos" not in sh(self.a, "log", "-1", "--format=%s"):
            time.sleep(0.1)
        time.sleep(0.5)
        self.assertEqual(sh(self.a, "log", "--format=%s").count("mundos:"), 1)
        self.assertIn("9-19", sh(self.a, "show", "origin/main:.telar/mundos.toml"))

    def test_la_orden_migrar_y_la_lista(self):
        from telar.ordenes import mundos as orden

        self.cfg_a.write_text(self.cfg_a.read_text().replace('rutas = ["empresa/"]\n', 'rutas = ["empresa/"]\nhorario = "lun-vie 9-19"\n'))
        ctx = SimpleNamespace(config=cfg.cargar(self.cfg_a))
        with contextlib.redirect_stdout(io.StringIO()) as dicho:
            self.assertEqual(orden.main(["migrar"], ctx), 0)
        self.assertIn("trabajo.horario", dicho.getvalue())
        self.assertFalse((self.a / ".telar" / "mundos.toml").exists(), "sin --si no escribe")
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(orden.main(["migrar", "--ver", "--si"], ctx), 2)
        with contextlib.redirect_stdout(io.StringIO()) as dicho:
            self.assertEqual(orden.main(["migrar", "--si"], ctx), 0, dicho.getvalue())
        self.assertIn("subido", dicho.getvalue())
        self.assertIn('horario = "lun-vie 9-19"', sh(self.a, "show", "origin/main:.telar/mundos.toml"))
        self.assertNotIn("mundos", self.cfg_a.read_text())
        self.assertEqual(len(list(self.base.glob("cfg-a.toml.antes-de-mundos-en-raiz-*"))), 1)
        with contextlib.redirect_stdout(io.StringIO()) as dicho:
            self.assertEqual(orden.main([], SimpleNamespace(config=cfg.cargar(self.cfg_a))), 0)
        self.assertIn("en laptop, todas las máquinas", dicho.getvalue())

    def test_atrasado_no_migra(self):
        mundos_raiz.cambiar(cfg.cargar(self.cfg_a), "trabajo", {"horario": "lun-vie 9-19"})
        mundos_raiz.subir(cfg.cargar(self.cfg_a).mundos_archivo)
        self.assertIn("cambió arriba", mundos_raiz.atrasado(self.b / ".telar" / "mundos.toml"))


    def test_un_archivo_a_medio_resolver_vale_como_estaba_commiteado(self):
        archivo = self.a / ".telar" / "mundos.toml"
        mundos_raiz.crear(cfg.cargar(self.cfg_a), "estudio")
        mundos_raiz.subir(archivo, empujar=False)
        archivo.write_text("<<<<<<< HEAD\n" + archivo.read_text())
        c = cfg.cargar(self.cfg_a)
        self.assertIn("estudio", mundos.declarados(c))
        self.assertIn("vale la última versión commiteada", c.mundos_error)
        with self.assertRaises(cfg.ErrorDeConfig):
            mundos_raiz.crear(c, "huerta")


class Doctor(Base):
    def test_avisa_lo_solo_de_aqui_los_choques_y_lo_que_sobra(self):
        from telar.ordenes import doctor

        self.ruta.write_text(self.ruta.read_text() + '\n[mundos.estudio]\nhorario = "lun 18-20"\n')
        self.archivo.parent.mkdir()
        self.archivo.write_text('[mundos.trabajo]\nrutas = ["casa/"]\n')
        dichos = [r.get("detalle", "") or str(r) for r in doctor._horarios(SimpleNamespace(config=self.config()))]
        texto = "\n".join(map(str, dichos))
        self.assertIn("se pisan el lunes de 18:00 a 19:00", texto)
        self.assertIn("«casa/» es de «trabajo» en la raíz y de «personal» en esta máquina", texto)
        self.assertIn("solo existen en esta máquina (personal, estudio)", texto)
        self.assertIn("esta máquina dice lo suyo (horario de trabajo, fuera)", texto)


class CrearRenombrarYBorrar(Base):
    def setUp(self):
        super().setUp()
        self.archivo.parent.mkdir()
        self.archivo.write_text('[mundos.trabajo]\nrutas = ["empresa/"]   # lo del día\n\n[mundos.personal]\nrutas = ["casa/"]\n')
        self.tareas = self.raiz / "tareas"
        self.tareas.mkdir()
        (self.raiz / "agentes" / "cocina").mkdir(parents=True)
        (self.raiz / "agentes" / "cocina" / "CLAUDE.md").write_text("# Cocina\n")
        self.toml = self.raiz / "agentes" / "cocina" / "agente.toml"
        self.toml.write_text('para = "cocinar"\nmundo = "trabajo"  # el suyo\n')
        self.ruta.write_text(f"""raiz = "{self.raiz}"
estado = "{self.raiz / "estado"}"
[agentes]
carpeta = "agentes"
[tipos.tarea]
carpeta = "{self.tareas}"
[modos.faena]
base = "todo"
mundo = "trabajo"
[mundos]
fuera = "trabajo"
[mundos.trabajo]
areas = ["obra"]
""")

    def tarea(self, id: str, **campos) -> None:
        filas = "".join(f"{k}: {v}\n" for k, v in campos.items())
        (self.tareas / f"{id}.md").write_text(f"---\nestado: abierta\n{filas}creada: 2026-12-01\n---\n# Una\n")

    def test_crear(self):
        self.assertEqual(mundos_raiz.crear(self.config(), " estudio "), "estudio")
        self.assertEqual([m.nombre for m in self.config().mundos], ["trabajo", "personal", "estudio"])
        self.assertNotIn("estudio", self.ruta.read_text(), "es de la raíz")
        with self.assertRaises(FileExistsError):
            mundos_raiz.crear(self.config(), "estudio")
        for malo in ("", "con espacio", "a.b", "fuera", "sin-clasificar"):
            with self.subTest(malo=malo), self.assertRaises(cfg.ErrorDeConfig):
                mundos_raiz.crear(self.config(), malo)

    def test_renombrar_y_lo_que_dice_el_nombre_de_antes_sigue_en_el(self):
        self.tarea("T1", mundo="trabajo"), self.tarea("T2", mundo="personal"), self.tarea("T3", area="obra")
        mundos_raiz.renombrar(self.config(), "trabajo", "oficina")
        texto = self.archivo.read_text()
        self.assertIn('[mundos.oficina]\nrutas = ["empresa/"]   # lo del día', texto)
        self.assertEqual(tomllib.loads(texto)["antes"], {"trabajo": "oficina"})
        aqui = tomllib.loads(self.ruta.read_text())
        self.assertEqual(aqui["mundos"], {"fuera": "oficina", "oficina": {"areas": ["obra"]}})
        self.assertEqual(aqui["modos"]["faena"]["mundo"], "oficina")
        c = self.config()
        # antes de pasar nada, todo se lee en el mundo de hoy
        self.assertEqual(mundos.de_tarea(c, "trabajo"), "oficina")
        self.assertEqual(mundos.de_ruta(c, "agentes/cocina/nota.md"), "oficina")
        self.assertEqual(mundos.pedidos(c, ["trabajo"]), {"oficina"})
        self.assertEqual(mundos.params_de_tarea(c, {"mundo": "trabajo"}), {"mundo": "oficina"})
        r = mundos.pasar_al_nombre_de_hoy(c)
        self.assertEqual((r["agentes"], r["tareas"], r["en"], r["fallas"]), (["cocina"], 2, "", {}))
        self.assertEqual(tomllib.loads(self.toml.read_text()), {"para": "cocinar", "mundo": "oficina"})
        self.assertIn("mundo: oficina\n", (self.tareas / "T1.md").read_text())
        self.assertIn("mundo: personal\n", (self.tareas / "T2.md").read_text())
        r = mundos.pasar_al_nombre_de_hoy(self.config())
        self.assertEqual((r["agentes"], r["tareas"]), ([], 0), "otra vez: nada")

    def test_la_otra_maquina_que_todavia_dice_el_nombre_de_antes(self):
        suya = self.ruta.read_text()
        mundos_raiz.renombrar(self.config(), "trabajo", "oficina")
        mundos_raiz.renombrar(self.config(), "oficina", "taller")
        self.ruta.write_text(suya)
        c = self.config()
        self.assertEqual([m.nombre for m in c.mundos], ["taller", "personal"], "«trabajo» no vuelve")
        self.assertEqual((c.mundos[0].areas, c.mundos_fuera), (("obra",), "taller"))
        self.assertEqual(c.modos["faena"]["valores"]["mundo"], "taller")
        self.assertEqual(mundos.vigente(c, "oficina"), "taller")
        # y al cambiar algo ahí, su tabla toma el nombre de hoy
        mundos_raiz.cambiar(c, "taller", {"rutas": ["empresa/", "~/x/"]})
        self.assertEqual(self.de(self.ruta)["taller"], {"areas": ["obra"], "rutas": ["~/x/"]})

    def test_tareas_en_otra_maquina(self):
        self.ruta.write_text(self.ruta.read_text().replace(f'carpeta = "{self.tareas}"', 'en = "servidor"'))
        mundos_raiz.renombrar(self.config(), "trabajo", "oficina")
        r = mundos.pasar_al_nombre_de_hoy(self.config())
        self.assertEqual((r["tareas"], r["en"], r["fallas"]), (0, "servidor", {}))

    def test_no_se_renombra_a_uno_que_hay(self):
        antes = self.archivo.read_text()
        with self.assertRaises(FileExistsError):
            mundos_raiz.renombrar(self.config(), "trabajo", "personal")
        with self.assertRaises(KeyError):
            mundos_raiz.renombrar(self.config(), "huerta", "x")
        self.assertEqual(self.archivo.read_text(), antes)

    def test_borrar_y_no_vuelve_porque_otra_maquina_lo_diga(self):
        suya = self.ruta.read_text()
        self.assertTrue(mundos_raiz.borrar(self.config(), "trabajo"))
        self.assertFalse(mundos_raiz.borrar(self.config(), "trabajo"))
        self.assertEqual(tomllib.loads(self.archivo.read_text()), {"mundos": {"personal": {"rutas": ["casa/"]}}, "antes": {"trabajo": ""}})
        self.assertEqual(tomllib.loads(self.ruta.read_text())["mundos"], {})
        self.ruta.write_text(suya)
        c = self.config()
        self.assertEqual((mundos.declarados(c), c.mundos_fuera), (("personal",), ""))
        self.assertEqual(mundos.de_tarea(c, "trabajo", "casa/x"), "personal", "por la carpeta de su proyecto")
        # crearlo de nuevo lo saca de los de antes
        mundos_raiz.crear(c, "trabajo")
        self.assertNotIn("antes", tomllib.loads(self.archivo.read_text()))
        self.assertIn("trabajo", mundos.declarados(self.config()))

    def test_un_nombre_que_vuelve_a_usarse_no_arrastra_a_los_que_apuntaban_a_el(self):
        mundos_raiz.crear(self.config(), "estudio")
        mundos_raiz.renombrar(self.config(), "estudio", "libros")
        mundos_raiz.renombrar(self.config(), "libros", "lectura")
        mundos_raiz.crear(self.config(), "libros")
        self.assertEqual(tomllib.loads(self.archivo.read_text())["antes"], {"estudio": ""})

    def test_un_circulo_en_antes_no_se_queda_dando_vueltas(self):
        self.assertEqual(mundos_raiz.hoy({"a": "b", "b": "a"}, "a"), "")

    def test_las_pasadas_de_antes_se_leen_con_el_nombre_de_hoy(self):
        from telar import pasadas

        mundos_raiz.renombrar(self.config(), "trabajo", "oficina")
        c = self.config()
        p = {"te_esperan": [{"mundo": "trabajo"}, {"mundo": "personal"}], "resumenes": {"trabajo": "x", "": "y"}}
        self.assertEqual(pasadas._con_los_nombres_de_hoy(c, p),
                         {"te_esperan": [{"mundo": "oficina"}, {"mundo": "personal"}], "resumenes": {"oficina": "x", "": "y"}})
        m = {"id": "2026-12-01T10:00", "dia": "2026-12-01", "cuando": "x"}
        r = cfg.Resultado(clave="pulso", carpeta=str(self.raiz / "pulso"), pasadas="pulso")
        # `hasta`, por dónde va en el registro: de una pasada sin su llegada, su id
        self.assertEqual(pasadas._marcas(c, r, {"mundos": {"trabajo": m}}), {"oficina": {**m, "hasta": m["id"]}})

    def test_un_modo_que_un_mundo_de_la_raiz_tiene_no_se_borra(self):
        from telar import modos

        mundos_raiz.cambiar(self.config(), "personal", {"modos": ["faena"]})
        with self.assertRaises(cfg.ErrorDeConfig):
            modos.borrar(self.ruta, "faena")


class Carpetas(Base):
    def setUp(self):
        super().setUp()
        for d in ("empresa/norte/uno", "empresa/sur", "casa", "consultoria", ".oculta", "node_modules", "agentes/cocina", "clientes/acme-a"):
            (self.raiz / d).mkdir(parents=True)
        (self.raiz / "agentes" / "cocina" / "agente.toml").write_text('mundo = "personal"\n')
        self.archivo.parent.mkdir()
        self.archivo.write_text('[mundos.trabajo]\nrutas = ["empresa/", "clientes/acme-", "se-fue/"]\n\n'
                                '[mundos.personal]\nrutas = ["casa/", "empresa/norte/"]\n')
        self.ruta.write_text(f'raiz = "{self.raiz}"\n[agentes]\ncarpeta = "agentes"\n[mundos.trabajo]\nrutas = ["~/worktrees/x/"]\n')

    def rutas(self) -> dict:
        return {m.nombre: list(m.rutas) for m in self.config().mundos}

    def test_de_que_mundo_es_cada_una_y_por_que(self):
        from telar import mundos_carpetas
        from telar.perfil import Arquetipo, Perfil

        for d in ("empresa/sur", "empresa/norte/uno", "consultoria"):
            (self.raiz / d / "README.md").write_text("# x\n")
        perfil = Perfil(arquetipos=(Arquetipo(nombre="proyecto", ruta="**/README.md"),))
        r = mundos_carpetas.ver(self.config(), perfil, ("", "empresa", "agentes", "clientes", "../x"))
        arriba = {x["ruta"]: x for x in r["carpetas"][""]}
        self.assertEqual(list(arriba), ["agentes", "casa", "clientes", "config", "consultoria", "empresa"], "sin ocultas ni ajenas")
        self.assertEqual((arriba["empresa"]["mundo"], arriba["empresa"]["por"]), ("trabajo", "suya"))
        self.assertEqual(arriba["empresa"]["dentro"], [{"ruta": "empresa/norte/", "mundo": "personal"}])
        self.assertEqual(arriba["empresa"]["unidades"], {"trabajo": 1, "personal": 1})
        self.assertEqual((arriba["consultoria"]["mundo"], arriba["consultoria"]["unidades"]), ("", {"": 1}))
        self.assertEqual([(x["nombre"], x["mundo"], x["por"], x["tiene"]) for x in r["carpetas"]["empresa"]],
                         [("norte", "personal", "suya", True), ("sur", "trabajo", "heredada", False)])
        self.assertEqual([(x["mundo"], x["por"]) for x in r["carpetas"]["agentes"]], [("personal", "agente")])
        self.assertEqual([(x["mundo"], x["por"], x["de"]) for x in r["carpetas"]["clientes"]],
                         [("trabajo", "heredada", "clientes/acme-")])
        self.assertEqual(r["carpetas"]["../x"], [])
        self.assertEqual([(x["ruta"], x["mundo"], x["que"]) for x in r["sueltas"]],
                         [("clientes/acme-", "trabajo", "prefijo"), ("se-fue/", "trabajo", "falta"), ("~/worktrees/x/", "trabajo", "fuera")])

    def test_asignar_quitar_y_pasar_de_un_mundo_a_otro(self):
        a = lambda ruta, mundo: mundos_raiz.asignar(self.config(), ruta, mundo)  # noqa: E731
        self.assertTrue(a("consultoria", "trabajo"))
        self.assertEqual(self.rutas()["trabajo"], ["empresa/", "clientes/acme-", "se-fue/", "consultoria/", "~/worktrees/x/"])
        self.assertEqual(self.de(self.ruta)["trabajo"]["rutas"], ["~/worktrees/x/"], "la absoluta sigue en la máquina")
        self.assertTrue(a("consultoria/", "personal"))
        self.assertEqual(self.rutas()["personal"], ["casa/", "empresa/norte/", "consultoria/"])
        self.assertNotIn("consultoria/", self.rutas()["trabajo"])
        self.assertTrue(a("consultoria", ""))
        self.assertEqual(mundos.de_ruta(self.config(), "consultoria"), "")
        # la que ya es de ese mundo por la de arriba no se escribe de más
        self.assertTrue(a("empresa/norte", "trabajo"))
        self.assertEqual((self.rutas()["personal"], mundos.de_ruta(self.config(), "empresa/norte")), (["casa/"], "trabajo"))
        self.assertNotIn("empresa/norte/", self.rutas()["trabajo"])
        self.assertFalse(a("empresa/sur", "trabajo"))

    def test_lo_de_un_agente_se_cambia_en_su_agente_toml(self):
        with self.assertRaises(cfg.ErrorDeConfig) as e:
            mundos_raiz.asignar(self.config(), "agentes/cocina", "trabajo")
        self.assertIn("agente.toml", str(e.exception))


if __name__ == "__main__":
    unittest.main()
