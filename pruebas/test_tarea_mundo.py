"""El mundo de una tarea: lo que dice su archivo (`mundo:`), uno de los declarados en `[mundos]`. Y el `area` de antes: se
lee, se traduce con las `areas` de cada mundo, avisa, y `telar mundos migrar-tareas` la reescribe."""

from __future__ import annotations

import contextlib
import io
import json
import os
import shutil
import subprocess
import tempfile
import tomllib
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import HAY_FASTAPI, Prueba  # noqa: E402  (pone src/ en el camino)

from telar import config as cfg
from telar import mundos, objetos
from telar.servicios import ErrorDeServicio
from telar.servicios import tareas as servicio_fichas
from telar.servicios import tipos as servicio
from telar.tipos import tarea as tipo

MUNDOS = """
[mundos.trabajo]
areas = ["equipo", "cliente"]
rutas = ["empresa/"]
[mundos.personal]
areas = ["personal"]
rutas = ["casa/"]
"""

ANTES = """---
titulo: Pagar la luz
estado: activa
prioridad: 2
area: {area}
etiquetas: casa
creada: 2026-10-01
---
Con la cuenta de octubre.

## Historia
- 2026-10-01 [creada] a mano
"""


class ElArchivo(Prueba):
    def test_se_lee_y_se_escribe_en_su_lugar(self):
        texto = ANTES.replace("area: {area}\n", "")
        t = tipo.ARCHIVO.leer(texto, "T1")
        self.assertEqual((t.mundo, t.area), ("", ""))
        salida = tipo.ARCHIVO.escribir(texto, t, tipo.editar(t, mundo="trabajo"))
        self.assertIn("prioridad: 2\nmundo: trabajo\netiquetas: casa\n", salida)
        self.assertRegex(salida, r"\[edita\] mundo\n")
        self.assertEqual(tipo.ARCHIVO.leer(salida, "T1").mundo, "trabajo")

    def test_escribir_el_mundo_se_lleva_el_area(self):
        texto = ANTES.format(area="cliente")
        t = tipo.ARCHIVO.leer(texto, "T1")
        self.assertEqual((t.mundo, t.area), ("", "cliente"))
        self.assertEqual(tipo.ARCHIVO.escribir(texto, t, t), texto, "sin cambios, los mismos bytes")
        salida = tipo.ARCHIVO.escribir(texto, t, tipo.editar(t, mundo="personal"))
        self.assertNotIn("area:", salida)
        self.assertRegex(salida, r"\[edita\] mundo\n", "la historia dice el mundo, no el área")

    def test_otra_accion_no_toca_el_area(self):
        texto = ANTES.format(area="cliente")
        t = tipo.ARCHIVO.leer(texto, "T1")
        self.assertIn("area: cliente\n", tipo.ARCHIVO.escribir(texto, t, tipo.editar(t, prioridad=0)))

    def test_del_area_cambia_una_linea_y_nada_mas(self):
        texto = ANTES.format(area="cliente")
        t = tipo.ARCHIVO.leer(texto, "T1")
        self.assertEqual(tipo.ARCHIVO.escribir(texto, t, tipo.del_area(t, "trabajo")), texto.replace("area: cliente", "mundo: trabajo"))

    def test_una_casilla_no_lo_guarda(self):
        t = tipo.CASILLA.leer("- [ ] Regar")
        with self.assertRaises(tipo.ErrorDeFormato):
            tipo.CASILLA.escribir("- [ ] Regar", t, t.model_copy(update={"mundo": "trabajo"}))


class ConTareas(Prueba):
    """Una casa con dos mundos y sus tareas en una carpeta: T1 y T2 de antes, T3 que ya dice su mundo, T4 sin nada."""

    MUNDOS = MUNDOS

    def setUp(self):
        super().setUp()
        self.raiz = Path(tempfile.mkdtemp()).resolve()
        self.addCleanup(shutil.rmtree, self.raiz, ignore_errors=True)
        self.dir = self.raiz / "tareas"
        self.dir.mkdir()
        self.poner("T1", ANTES.format(area="cliente"))
        self.poner("T2", ANTES.format(area="personal").replace("estado: activa", "estado: hecha\ncerrada: 2026-10-03"))
        self.poner("T3", ANTES.replace("area: {area}", "mundo: personal\nproyecto: empresa/faro"))
        self.poner("T4", ANTES.replace("area: {area}", "proyecto: empresa/faro"))
        self.ctx = SimpleNamespace(config=self.config())
        parche = mock.patch.object(servicio, "subir")
        self.subir = parche.start()
        self.addCleanup(parche.stop)

    def poner(self, id, texto):
        (self.dir / f"{id}.md").write_text(texto, encoding="utf-8")

    def leer(self, id):
        return (self.dir / f"{id}.md").read_text(encoding="utf-8")

    def config(self, mas="", mundos=None):
        return cfg.desde_dict({"raiz": str(self.raiz), "estado": str(self.raiz / "estado"), **tomllib.loads(
            (self.MUNDOS if mundos is None else mundos) + f'\n[tipos.tarea]\ncarpeta = "{self.dir}"\n'
            f'[proveedores.tareas]\ntipo = "tipo"\ncarpeta = "{self.dir}"\n' + mas)})


class ElServicio(ConTareas):
    def test_cada_una_el_suyo(self):
        r = servicio.lista(self.ctx, todas=True)
        self.assertEqual({t.id: t.mundo for t in r.tareas}, {"T1": "trabajo", "T2": "personal", "T3": "personal", "T4": "trabajo"})

    def test_el_filtro_de_antes_se_traduce(self):
        self.assertEqual([t.id for t in servicio.lista(self.ctx, area="equipo").tareas], ["T1", "T4"])
        self.assertEqual([t.id for t in servicio.lista(self.ctx, area="personal").tareas], ["T3"])
        for kw, codigo in (({"area": "otra"}, 404), ({"area": "equipo", "mundos": ("trabajo",)}, 422)):
            with self.assertRaises(ErrorDeServicio) as e:
                servicio.lista(self.ctx, **kw)
            self.assertEqual(e.exception.codigo, codigo)

    def test_crear_con_su_mundo_con_el_area_de_antes_y_sin_nada(self):
        a = servicio.crear(self.ctx, {"titulo": "a", "mundo": "trabajo"})
        self.assertIn("\nmundo: trabajo\n", self.leer(a.id))
        b = servicio.crear(self.ctx, {"titulo": "b", "area": "cliente"})
        self.assertIn("\nmundo: trabajo\n", self.leer(b.id))
        self.assertNotIn("area", self.leer(b.id))
        c = servicio.crear(self.ctx, {"titulo": "c", "proyecto": "casa/jardin"})
        self.assertNotIn("mundo", self.leer(c.id), "no lo dice: es el de su carpeta")
        self.assertEqual(c.mundo, "personal")

    def test_uno_que_no_hay_no_se_escribe(self):
        for params in ({"mundo": "ocio"}, {"area": "otra"}):
            with self.assertRaises(ErrorDeServicio) as e:
                servicio.crear(self.ctx, {"titulo": "x", **params})
            self.assertEqual(e.exception.codigo, 422)
            self.assertIn("trabajo, personal", str(e.exception))
            with self.assertRaises(ErrorDeServicio):
                servicio.aplicar(self.ctx, "T1", "editar", params)
        self.assertEqual(self.leer("T1"), ANTES.format(area="cliente"))

    def test_editarlo_y_quitarlo(self):
        self.assertEqual(servicio.aplicar(self.ctx, "T1", "editar", {"mundo": "personal"}).mundo, "personal")
        self.assertNotIn("area:", self.leer("T1"))
        self.assertEqual(servicio.aplicar(self.ctx, "T3", "editar", {"mundo": "none"}).mundo, "trabajo", "el de su carpeta")
        self.assertNotIn("mundo:", self.leer("T3"))

    def test_sin_mundos_no_hay_campo(self):
        ctx = SimpleNamespace(config=self.config(mundos=""))
        with self.assertRaises(ErrorDeServicio):
            servicio.crear(ctx, {"titulo": "x", "mundo": "trabajo"})
        t = servicio.crear(ctx, {"titulo": "x", "area": "cliente"})  # lo de antes no rompe: se va
        self.assertNotIn("area", self.leer(t.id))
        self.assertEqual(servicio.obtener(ctx, "T3").mundo, "")

    def test_el_objeto_dice_el_mundo_y_no_el_area(self):
        campos = objetos.ver(self.ctx, "tarea:T1").campos
        self.assertEqual(campos["mundo"], "trabajo")
        self.assertNotIn("area", campos)


class LaFicha(ConTareas):
    def accion(self, id, ctx=None):
        return next((a for a in servicio_fichas.ficha(ctx or self.ctx, id).model_dump()["acciones"] if a.get("rol") == "mundo"), None)

    def test_ofrece_los_declarados_con_el_de_ahora(self):
        a = self.accion("T1")
        self.assertEqual((a["opciones"], a["valor"]), (["trabajo", "personal"], "trabajo"))
        self.assertIsNone(self.accion("T1", SimpleNamespace(config=self.config(mundos=""))), "sin [mundos] no hay campo")

    def test_cambiarlo_y_volver_al_de_su_carpeta(self):
        with mock.patch.object(servicio_fichas, "_subir"):
            servicio_fichas.accion(self.ctx, "T1", rol="mundo", texto="personal")
            self.assertIn("\nmundo: personal\n", self.leer("T1"))
            servicio_fichas.accion(self.ctx, "T3", rol="mundo", texto="none")
            self.assertNotIn("mundo:", self.leer("T3"))
            with self.assertRaises(ErrorDeServicio) as e:
                servicio_fichas.accion(self.ctx, "T1", rol="mundo", texto="ocio")
        self.assertEqual(e.exception.codigo, 422)

    def test_el_correo_se_abre_con_la_cuenta_de_su_mundo(self):
        ctx = SimpleNamespace(config=self.config('gmail = { trabajo = "t@x.com", "*" = "otra@x.com" }\n'))
        for id in ("T1", "T3"):
            self.poner(id, self.leer(id).replace("etiquetas: casa", "etiquetas: casa\norigen: gmail:abc"))
        enlaces = {id: json.dumps(servicio_fichas.ficha(ctx, id).model_dump()) for id in ("T1", "T3")}
        self.assertIn("authuser=t@x.com", enlaces["T1"])
        self.assertIn("authuser=otra@x.com", enlaces["T3"])


class LaMigracion(ConTareas):
    def test_ver_cuenta_y_no_escribe(self):
        self.poner("T5", ANTES.format(area="otra"))
        antes = {p.name: p.read_text() for p in self.dir.glob("*.md")}
        r = mundos.migrar_tareas(self.ctx.config, ver=True)
        self.assertEqual((r["total"], r["ya"], r["archivos"], r["fallas"]), (5, 2, [], {}))
        self.assertEqual(r["pasan"], {"cliente": {"mundo": "trabajo", "abiertas": 1, "cerradas": 0},
                                      "personal": {"mundo": "personal", "abiertas": 0, "cerradas": 1}})
        self.assertEqual(r["sin_mundo"], {"otra": ["T5"]})
        self.assertEqual({p.name: p.read_text() for p in self.dir.glob("*.md")}, antes)

    def test_reescribe_esa_linea_y_se_puede_repetir(self):
        mundo_antes = {t.id: t.mundo for t in servicio.lista(self.ctx, todas=True).tareas}
        r = mundos.migrar_tareas(self.ctx.config)
        self.assertEqual(sorted(Path(x).name for x in r["archivos"]), ["T1.md", "T2.md"])
        self.assertEqual(self.leer("T1"), ANTES.format(area="cliente").replace("area: cliente", "mundo: trabajo"))
        self.assertEqual({t.id: t.mundo for t in servicio.lista(self.ctx, todas=True).tareas}, mundo_antes, "cada una sigue en el suyo")
        otra = mundos.migrar_tareas(self.ctx.config)
        self.assertEqual((otra["archivos"], otra["pasan"], otra["ya"]), ([], {}, 4))

    def test_un_mundo_que_no_se_declara_no_le_gana_al_area(self):
        self.poner("T1", ANTES.format(area="cliente").replace("area:", "mundo: ocio\narea:"))
        mundos.migrar_tareas(self.ctx.config)
        self.assertIn("\nmundo: trabajo\n", self.leer("T1"))

    def test_solo_donde_viven_y_con_mundos(self):
        alla = cfg.desde_dict({"raiz": str(self.raiz), **tomllib.loads(MUNDOS + '[tipos.tarea]\nen = "servidor"\n')})
        for c, codigo in ((alla, 409), (self.config(mundos=""), 422), (cfg.desde_dict(tomllib.loads(MUNDOS)), 404)):
            with self.assertRaises(ErrorDeServicio) as e:
                mundos.migrar_tareas(c)
            self.assertEqual(e.exception.codigo, codigo)

    def test_la_orden_deja_un_solo_commit_con_esos_archivos(self):
        from telar.ordenes import mundos as orden

        def git(*a):
            return subprocess.run(["git", "-C", str(self.raiz), *a], capture_output=True, text=True, check=True).stdout

        git("init", "-q")
        git("config", "user.email", "a@b.c")
        git("config", "user.name", "Ana")
        git("add", "-A")
        git("commit", "-qm", "antes")
        self.poner("T4", self.leer("T4") + "- 2026-10-02 [nota] a medias\n")  # lo de otro, sin commitear
        with contextlib.redirect_stdout(io.StringIO()) as salida:
            self.assertEqual(orden.main(["migrar-tareas", "--ver"], self.ctx), 0)
        self.assertIn("area: cliente → mundo: trabajo  1", salida.getvalue())
        self.assertEqual(git("rev-list", "--count", "HEAD").strip(), "1")
        with contextlib.redirect_stdout(io.StringIO()) as salida:
            self.assertEqual(orden.main(["migrar-tareas", "--local", "--json"], self.ctx), 0)
        self.assertEqual(json.loads(salida.getvalue())["archivos"], 2)
        self.assertEqual(git("rev-list", "--count", "HEAD").strip(), "2")
        self.assertEqual(git("show", "--name-only", "--format=", "HEAD").split(), ["tareas/T1.md", "tareas/T2.md"])
        self.assertIn("tareas/T4.md", git("status", "--porcelain"))


class ElDoctor(ConTareas):
    def dice(self, config=None):
        from telar.ordenes import doctor

        return [r["dice"] for r in doctor._mundos_de_las_tareas(SimpleNamespace(config=config or self.config()))]

    def test_primero_migrar_y_despues_las_areas_ya_no_hacen_falta(self):
        self.assertEqual(len(self.dice()), 1)
        self.assertIn("2 tareas dicen `area:`", self.dice()[0])
        mundos.migrar_tareas(self.ctx.config)
        self.assertIn("las `areas` de trabajo, personal no hacen falta", self.dice()[0])
        sin = self.config(mundos='[mundos.trabajo]\nrutas = ["empresa/"]\n[mundos.personal]\nrutas = ["casa/"]\n')
        self.assertEqual(self.dice(sin), [])
        self.assertEqual(self.dice(self.config(mundos="")), [])

    def test_un_mundo_que_no_se_declara_y_el_area_de_un_proveedor(self):
        mundos.migrar_tareas(self.ctx.config)
        self.poner("T9", ANTES.format(area="x").replace("area: x", "mundo: ocio"))
        dichos = self.dice(self.config('[proveedores.cal]\narea = "equipo"\n'))
        self.assertTrue(any("no se declara: ocio" in d for d in dichos), dichos)
        self.assertTrue(any("[proveedores.cal]" in d for d in dichos), dichos)


class LoDeAntesAvisa(ConTareas):
    def correr(self, *argv):
        from telar.ordenes import objeto

        with mock.patch.dict(os.environ), contextlib.redirect_stdout(io.StringIO()) as s, contextlib.redirect_stderr(io.StringIO()) as e:
            os.environ.pop("TELAR_SIN_AVISO_DE_ALIAS", None)
            codigo = objeto.main([*argv, "--json"], self.ctx)
        return codigo, json.loads(s.getvalue()), e.getvalue()

    def test_en_la_orden(self):
        codigo, datos, aviso = self.correr("tarea:", "--lugar", "archivo", "--area", "equipo")
        self.assertEqual((codigo, [o["id"] for o in datos["objetos"]]), (0, ["T1", "T4"]))
        self.assertIn("«--area equipo» es ahora «--mundo trabajo»", aviso)
        _, _, aviso = self.correr("tarea:", "crear", "--params", '{"titulo": "x", "area": "equipo"}')
        self.assertIn("«area: equipo» es ahora «mundo: trabajo»", aviso)
        _, _, aviso = self.correr("tarea:", "--lugar", "archivo", "--mundo", "trabajo")
        self.assertEqual(aviso, "")

    @unittest.skipUnless(HAY_FASTAPI, "sin fastapi")
    def test_en_la_api(self):
        from fastapi.testclient import TestClient

        from telar import api

        api.app.dependency_overrides[api.contexto] = lambda: self.ctx
        self.addCleanup(api.app.dependency_overrides.clear)
        c = TestClient(api.app)
        r = c.get("/objetos/tarea:", params={"lugar": "archivo", "area": "equipo"})
        self.assertEqual([o["id"] for o in r.json()["objetos"]], ["T1", "T4"])
        self.assertIn("mundo=trabajo", r.headers["X-Telar-Alias"])
        r = c.post("/objetos/tarea:T3/acciones/editar", json={"params": {"area": "equipo"}})
        self.assertEqual((r.status_code, r.json()["objeto"]["campos"]["mundo"]), (200, "trabajo"))
        self.assertIn("mundo", r.headers["X-Telar-Alias"])
        self.assertNotIn("X-Telar-Alias", c.get("/objetos/tarea:", params={"lugar": "archivo", "mundo": "trabajo"}).headers)


if __name__ == "__main__":
    unittest.main()
