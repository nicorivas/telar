"""Los tipos de la pantalla de proyectos (telar.listas): se declaran en la raíz, una carpeta va en uno solo, una unidad puede
decir otro en su documento, cada cambio de ⚙ proyectos escribe su línea y nada más, y `telar proyectos --migrar` pasa lo que
decían los modos, con respaldo."""

from __future__ import annotations

import contextlib
import io
import json
import shutil
import subprocess
import tempfile
import tomllib
import unittest
from pathlib import Path
from unittest import mock

from comun import HAY_FASTAPI, Prueba  # noqa: E402  (pone src/ en el camino)

from telar import campos, columnas_raiz, listas, modos
from telar import config as cfg
from telar.cli import Contexto
from telar.listas import Lista
from telar.ordenes import doctor
from telar.ordenes import proyectos as orden
from telar.servicios import ErrorDeServicio
from telar.servicios import proyectos as servicio

RAIZ = """nombre: casa
arquetipos:
  proyecto: {ruta: "proyectos/*/", descripcion: "un proyecto"}
  curso: {ruta: "cursos/*/"}
  servicio: {ruta: "servicios/*/"}
"""
EQUIPO = """nombre: equipo
arquetipos:
  trato: {ruta: "tratos/*/"}
  proyecto: {ruta: "proyectos/*/"}
  mejora: {ruta: "mejoras/*/"}
  programa: {ruta: "programas/*/", programa: true}
"""
CONFIG = """raiz = "{raiz}"
estado = "{estado}"

[repos.equipo]
ruta = "equipo"
"""
MODOS = """
[modos.tactica]
# qué se lista
proyectos = "proyecto, curso"
negocios = "trato"
iniciativas = "mejora"
columnas = 120

[modos.foco]
proyectos = "proyecto"
"""
TIPOS = """# mío
[dashboard.listas.obras]
nombre = "obras"     # las grandes
forma = "proyectos"
carpetas = ["proyectos/*/", "equipo/proyectos/*/"]

[dashboard.listas.ventas]
nombre = "ventas"
icono = "etiqueta"
forma = "negocios"
carpetas = ["equipo/tratos/*/"]

[dashboard.columnas]
proyectos = ["plazo"]
"""


class Leer(unittest.TestCase):
    def test_lo_que_no_vale_se_niega_con_su_nombre(self):
        for malo, dice in (({"a": {"forma": "lista"}}, "dashboard.listas.a.forma"),
                           ({"a": {"color": "x"}}, "dashboard.listas.a.color: no existe"),
                           ({"A b": {}}, "la clave va en minúsculas"),
                           ({"tabla": {}}, "la clave va en minúsculas"),
                           ({"a": {"nombre": "Ninguna"}}, "dashboard.listas.a.nombre"),
                           ({"a": {"nombre": " "}}, "dashboard.listas.a.nombre"),
                           ({"a": {"icono": "<b>"}}, "dashboard.listas.a.icono"),
                           ({"a": {"carpetas": "x"}}, "dashboard.listas.a.carpetas"),
                           ({"a": {"nombre": "Obras"}, "b": {"nombre": "obras"}}, "ya hay un tipo que se llama"),
                           ({"a": {"carpetas": ["x/*/"]}, "b": {"carpetas": ["x/*/"]}}, "ya es de «a»")):
            with self.subTest(malo=malo), self.assertRaises(cfg.ErrorDeConfig) as e:
                cfg.desde_dict({"dashboard": {"listas": malo}})
            self.assertIn(dice, str(e.exception))

    def test_el_icono_de_fabrica_es_el_de_su_forma(self):
        self.assertEqual([x.icono for x in listas.leer({"a": {}, "b": {"forma": "negocios"}})], ["tabla", "etiqueta"])


class Texto(unittest.TestCase):
    def cambiar(self, f, texto=TIPOS):
        ls = list(listas.leer(tomllib.loads(texto)["dashboard"]["listas"]))
        nuevo = listas.con_listas(texto, tuple(f(ls)))
        return nuevo, tomllib.loads(nuevo)["dashboard"]

    def test_sin_cambios_de_fondo_lo_escrito_queda(self):
        nuevo, _ = self.cambiar(lambda ls: ls)
        self.assertIn('nombre = "obras"     # las grandes', nuevo)
        self.assertIn('carpetas = ["proyectos/*/", "equipo/proyectos/*/"]', nuevo)
        self.assertEqual(listas.con_listas(nuevo, listas.leer(tomllib.loads(nuevo)["dashboard"]["listas"])), nuevo)

    def test_borrar_y_ordenar_no_tocan_lo_demas(self):
        nuevo, d = self.cambiar(lambda ls: ls[1:])
        self.assertEqual((list(d["listas"]), d["columnas"]), (["ventas"], {"proyectos": ["plazo"]}))
        nuevo, d = self.cambiar(lambda ls: ls[::-1])
        self.assertEqual((list(d["listas"]), d["columnas"]), (["ventas", "obras"], {"proyectos": ["plazo"]}))
        self.assertTrue(nuevo.startswith("# mío\n"))

    def test_un_arreglo_de_varias_lineas_se_reemplaza_entero(self):
        largo = '[dashboard.listas.a]\ncarpetas = [\n    "[x]/*/",  # una\n    "y/*/",\n]\nnombre = "A"\n'
        _, d = self.cambiar(lambda ls: [Lista("a", "A", "tabla", "proyectos", ("z/*/",))], largo)
        self.assertEqual(d["listas"]["a"]["carpetas"], ["z/*/"])


class Base(Prueba):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp()).resolve()
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.raiz = self.tmp / "raiz"
        self.equipo = self.raiz / "equipo"
        for base, texto in ((self.raiz, RAIZ), (self.equipo, EQUIPO)):
            (base / ".telar").mkdir(parents=True)
            (base / ".telar" / "perfil.yaml").write_text(texto, encoding="utf-8")
        for u in ("proyectos/huerto", "cursos/ceramica", "servicios/riego", "equipo/tratos/puerto", "equipo/proyectos/faro",
                  "equipo/mejoras/inventario", "equipo/programas/norte"):
            self.unidad(u)
        self.config = self.tmp / "config.toml"
        self.config.write_text(CONFIG.format(raiz=self.raiz, estado=self.tmp / "estado"), encoding="utf-8")
        self.archivo = self.raiz / ".telar" / "dashboard.toml"
        # los servicios son un tipo de producto (telar.productos): sin tipos declarados, van en «productos» y en ningún otro
        (self.raiz / ".telar" / "productos.yaml").write_text("productos:\n  arquetipo: servicio\n  nombre: servicios\n",
                                                             encoding="utf-8")

    def unidad(self, ruta, lista=""):
        (self.raiz / ruta).mkdir(parents=True, exist_ok=True)
        (self.raiz / ruta / "README.md").write_text((f"---\nlista: {lista}\n---\n" if lista else "") + "# X\n", encoding="utf-8")

    def con_modos(self):
        self.config.write_text(self.config.read_text() + MODOS, encoding="utf-8")

    def con_tipos(self):
        self.archivo.write_text(TIPOS, encoding="utf-8")

    def ctx(self):
        return Contexto(config=cfg.cargar(self.config))

    def de_cada(self):
        return {p["ruta"]: p.get("lista") for p in servicio.lista(self.ctx()).model_dump()["proyectos"]}


class DeCadaUnidad(Base):
    def test_sin_declarar_no_viene(self):
        r = servicio.lista(self.ctx())
        self.assertEqual(r.listas, [])
        self.assertTrue(all("lista" not in p for p in r.model_dump()["proyectos"]))

    def test_la_de_su_carpeta_y_la_excepcion(self):
        self.con_tipos()
        self.unidad("proyectos/huerto", "ventas")
        self.unidad("equipo/proyectos/faro", "ninguna")
        self.unidad("cursos/ceramica", "Obras")  # por su nombre, y desde una carpeta sin tipo
        self.unidad("equipo/tratos/puerto", "no-hay")  # una que no existe: la de su carpeta
        self.assertEqual(self.de_cada(), {
            "proyectos/huerto": "ventas", "equipo/proyectos/faro": "", "cursos/ceramica": "obras",
            "equipo/tratos/puerto": "ventas", "servicios/riego": "", "equipo/mejoras/inventario": ""})
        self.assertEqual(servicio.lista(self.ctx()).listas[1],
                         {"clave": "ventas", "nombre": "ventas", "icono": "etiqueta", "forma": "negocios"})

    def test_la_maquina_tapa_a_la_raiz(self):
        self.con_tipos()
        self.config.write_text(self.config.read_text() + '\n[dashboard.listas.todo]\ncarpetas = ["proyectos/*/"]\n')
        c = self.ctx().config
        self.assertEqual(([x.clave for x in c.dashboard_listas], c.listas_donde), (["todo"], "maquina"))
        self.assertEqual(c.dashboard_columnas, {"proyectos": ("plazo",)})

    def test_un_archivo_que_no_se_lee_no_se_aplica_y_se_dice(self):
        self.archivo.write_text('[dashboard.listas.a]\nforma = "x"\n')
        c = self.ctx().config
        self.assertEqual(c.dashboard_listas, ())
        self.assertIn("dashboard.listas.a.forma", c.columnas_error)
        with self.assertRaises(cfg.ErrorDeConfig):
            listas.crear(self.ctx(), "otra")

    def test_se_cambia_como_un_campo(self):
        self.con_tipos()
        c = campos.de_unidad(self.ctx(), "proyectos/huerto")[0]["lista"]
        self.assertEqual((c["nombre"], c["valor"], c["vacio"]), ("tipo", "", "el de su carpeta"))
        campos.cambiar_unidad(self.ctx(), "proyectos/huerto", "lista", "ventas", diferido=False)
        self.assertIn("lista: ventas", (self.raiz / "proyectos/huerto/README.md").read_text())
        self.assertEqual(self.de_cada()["proyectos/huerto"], "ventas")
        campos.cambiar_unidad(self.ctx(), "proyectos/huerto", "lista", "", diferido=False)
        self.assertEqual(self.de_cada()["proyectos/huerto"], "obras")
        with self.assertRaises(ErrorDeServicio):
            campos.cambiar_unidad(self.ctx(), "proyectos/huerto", "lista", "no-hay", diferido=False)

    def test_sin_tipos_no_hay_campo(self):
        self.assertNotIn("lista", campos.de_unidad(self.ctx(), "proyectos/huerto")[0])

    def test_que_es_una_iniciativa(self):
        self.con_modos()
        hay = {a.nombre: a for a in self.ctx().perfil.arquetipos}
        c = self.ctx().config
        self.assertTrue(listas.es_iniciativa(c, hay["mejora"]))
        self.con_tipos()
        c = self.ctx().config
        self.assertFalse(listas.es_iniciativa(c, hay["mejora"]))
        listas.crear(self.ctx(), "propias", forma="iniciativas")
        listas.asignar(self.ctx(), "equipo/mejoras/*/", "propias")
        c = self.ctx().config
        self.assertTrue(listas.es_iniciativa(c, hay["mejora"]))
        self.assertFalse(listas.es_iniciativa(c, hay["mejora"], {"lista": "ventas"}))
        self.assertTrue(listas.es_iniciativa(c, hay["trato"], {"lista": "propias"}))


class Cambiar(Base):
    def claves(self):
        return [(x.clave, x.nombre, x.carpetas) for x in self.ctx().config.dashboard_listas]

    def test_el_primer_cambio_parte_de_lo_que_se_veia(self):
        self.con_modos()
        listas.cambiar(self.ctx(), "negocios", nombre="ventas")
        self.assertEqual(self.claves(), [("proyectos", "proyectos", ("equipo/proyectos/*/", "proyectos/*/", "cursos/*/")),
                                         ("negocios", "ventas", ("equipo/tratos/*/",)),
                                         ("iniciativas", "iniciativas", ("equipo/mejoras/*/",)),
                                         ("productos", "productos", ("servicios/*/",))])
        self.assertTrue(self.archivo.read_text().startswith(columnas_raiz.CABEZA))

    def test_sin_modos_una_sola_con_todo_y_los_productos_aparte(self):
        self.assertEqual([(x.clave, x.forma, x.carpetas) for x in listas.actuales(self.ctx())],
                         [("proyectos", "proyectos", ("equipo/tratos/*/", "equipo/proyectos/*/", "equipo/mejoras/*/",
                                                      "proyectos/*/", "cursos/*/")),
                          ("productos", "productos", ("servicios/*/",))])

    def test_sin_productos_declarados_un_servicio_es_uno_mas(self):
        # ya no hay una excepción por el nombre «servicio»: lo que lo saca de proyectos es declararlo tipo de producto
        (self.raiz / ".telar" / "productos.yaml").unlink()
        self.assertEqual([(x.clave, x.carpetas) for x in listas.actuales(self.ctx())],
                         [("proyectos", ("equipo/tratos/*/", "equipo/proyectos/*/", "equipo/mejoras/*/", "proyectos/*/",
                                         "cursos/*/", "servicios/*/"))])

    def test_con_modos_los_productos_tampoco_van_en_otro(self):
        # aunque un modo los nombre entre sus proyectos
        self.config.write_text(self.config.read_text() + '\n[modos.tactica]\nproyectos = "proyecto, servicio"\n',
                               encoding="utf-8")
        hay = {x.clave: x.carpetas for x in listas.actuales(self.ctx())}
        self.assertEqual(hay["productos"], ("servicios/*/",))
        self.assertNotIn("servicios/*/", hay["proyectos"])

    def test_crear_asignar_ordenar_y_borrar(self):
        self.con_tipos()
        self.assertEqual(listas.crear(self.ctx(), "Años de estudio"), "anos-de-estudio")
        listas.asignar(self.ctx(), "cursos/*/", "anos-de-estudio")
        listas.asignar(self.ctx(), "proyectos/*/", "anos-de-estudio")  # la saca de la que la tenía
        listas.cambiar(self.ctx(), "anos-de-estudio", lugar=0, icono="libro")
        self.assertEqual(self.claves(), [("anos-de-estudio", "Años de estudio", ("cursos/*/", "proyectos/*/")),
                                         ("obras", "obras", ("equipo/proyectos/*/",)), ("ventas", "ventas", ("equipo/tratos/*/",))])
        listas.asignar(self.ctx(), "cursos/*/", "")
        listas.borrar(self.ctx(), "obras")
        listas.borrar(self.ctx(), "ventas")
        self.assertEqual(self.claves(), [("anos-de-estudio", "Años de estudio", ("proyectos/*/",))])
        with self.assertRaises(cfg.ErrorDeConfig):
            listas.borrar(self.ctx(), "anos-de-estudio")
        self.assertEqual(self.ctx().config.dashboard_columnas, {"proyectos": ("plazo",)})

    def test_lo_que_se_niega_no_escribe(self):
        self.con_tipos()
        for f in (lambda c: listas.asignar(c, "no/*/", "obras"), lambda c: listas.asignar(c, "cursos/*/", "no"),
                  lambda c: listas.asignar(c, "equipo/programas/*/", "obras"), lambda c: listas.cambiar(c, "no", nombre="x"),
                  lambda c: listas.borrar(c, "no")):
            self.assertRaises(KeyError, f, self.ctx())
        for f in (lambda c: listas.crear(c, "Obras"), lambda c: listas.crear(c, ""), lambda c: listas.crear(c, "ninguna"),
                  lambda c: listas.cambiar(c, "obras", nombre="ventas"), lambda c: listas.cambiar(c, "obras", forma="x")):
            self.assertRaises(cfg.ErrorDeConfig, f, self.ctx())
        self.assertEqual(self.archivo.read_text(), TIPOS)

    def test_sin_raiz_de_verdad_en_la_maquina(self):
        self.config.write_text(self.config.read_text() + '\n[dashboard.listas.todo]\n# lo mío\ncarpetas = ["proyectos/*/"]\n')
        listas.cambiar(self.ctx(), "todo", nombre="todo lo mío")
        self.assertFalse(self.archivo.exists())
        self.assertIn('# lo mío\ncarpetas = ["proyectos/*/"]\nnombre = "todo lo mío"', self.config.read_text())

    def test_lo_que_muestra_la_configuracion(self):
        self.con_tipos()
        self.unidad("proyectos/huerto", "ventas")
        listas.asignar(self.ctx(), "cursos/*/", "obras")
        (self.raiz / ".telar" / "perfil.yaml").write_text(RAIZ.replace("cursos/*/", "clases/*/"))
        d = listas.para_la_configuracion(self.ctx())
        self.assertTrue(d["declaradas"])
        self.assertEqual((d["vive"], d["archivo"]), ("raiz", str(self.archivo)))
        self.assertEqual(d["perdidas"], [{"ruta": "cursos/*/", "lista": "obras"}])
        self.assertEqual([(x["clave"], x["unidades"]) for x in d["listas"]], [("obras", 1), ("ventas", 2)])
        self.assertEqual([(c["ruta"], c["unidades"], c["excepciones"], c["lista"]) for c in d["carpetas"]], [
            ("equipo/tratos/*/", 1, 0, "ventas"), ("equipo/proyectos/*/", 1, 0, "obras"), ("equipo/mejoras/*/", 1, 0, ""),
            ("proyectos/*/", 1, 1, "obras"), ("clases/*/", 0, 0, ""), ("servicios/*/", 1, 0, "")])
        listas.asignar(self.ctx(), "cursos/*/", "")  # una perdida se puede sacar
        self.assertEqual(listas.para_la_configuracion(self.ctx())["perdidas"], [])


class Migrar(Base):
    def correr(self, *args):
        fuera, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(fuera), contextlib.redirect_stderr(err):
            codigo = orden.main(list(args), self.ctx())
        return codigo, fuera.getvalue() + err.getvalue()

    def test_sin_si_muestra_y_no_escribe(self):
        self.con_modos()
        antes = self.config.read_text()
        codigo, dice = self.correr("--migrar")
        self.assertEqual(codigo, 0)
        for x in ("[dashboard.listas.negocios]", '"equipo/tratos/*/"', "[modos.tactica] proyectos, negocios, iniciativas",
                  "servicios/*/", "nada escrito", "el modo «foco» decía otra cosa: trato, sin listar; mejora, sin listar; curso, sin listar"):
            self.assertIn(x, dice)
        self.assertFalse(self.archivo.exists())
        self.assertEqual(self.config.read_text(), antes)

    def test_con_si_cada_carpeta_queda_donde_estaba(self):
        self.con_modos()
        antes = self.config.read_text()
        self.assertEqual(self.correr("--migrar", "--si", "--local")[0], 0)
        self.assertEqual(self.de_cada(), {
            "proyectos/huerto": "proyectos", "cursos/ceramica": "proyectos", "servicios/riego": "productos",
            "equipo/proyectos/faro": "proyectos", "equipo/tratos/puerto": "negocios", "equipo/mejoras/inventario": "iniciativas"})
        quedo = tomllib.loads(self.config.read_text())["modos"]
        self.assertEqual(quedo, {"tactica": {"columnas": 120}, "foco": {}})
        self.assertEqual([p.read_text() for p in self.tmp.glob("config.toml.antes-de-tipos-*")], [antes])
        self.assertIn("no hay nada que migrar", self.correr("--migrar", "--si")[1])

    def test_en_la_segunda_maquina_solo_salen_las_lineas_de_los_modos(self):
        self.con_modos()
        self.con_tipos()
        codigo, dice = self.correr("--migrar", "--si")
        self.assertEqual((codigo, self.archivo.read_text()), (0, TIPOS))
        self.assertIn("se quedan como están", dice)
        self.assertEqual(listas.en_modos(self.ctx().config), {})

    def test_si_falla_a_medias_todo_vuelve(self):
        self.con_modos()
        antes = self.config.read_text()
        ctx, escribir, veces = self.ctx(), cfg.escribir_clave, []

        def falla(*a, **k):
            veces.append(a)
            if len(veces) == 2:
                raise OSError("sin disco")
            return escribir(*a, **k)

        with mock.patch.object(cfg, "escribir_clave", falla), self.assertRaises(OSError):
            listas.migrar(ctx)
        self.assertEqual((self.config.read_text(), self.archivo.exists()), (antes, False))

    def test_unos_ajustes_vacios_no_dicen_nada(self):
        self.config.write_text(self.config.read_text() + '\n[modos.tactica]\nnegocios = ""\n')
        self.assertEqual(listas.en_modos(self.ctx().config), {})

    def test_si_y_local_van_con_migrar(self):
        self.assertEqual(self.correr("--si")[0], 2)

    def test_doctor_avisa_hasta_que_se_migra(self):
        self.assertEqual(doctor._listas(self.ctx()), [])
        self.con_modos()
        r = doctor._listas(self.ctx())
        self.assertEqual([x["estado"] for x in r], [doctor.AVISO])
        self.assertIn("--migrar", r[0]["arreglo"])
        listas.migrar(self.ctx())
        self.assertEqual([x["estado"] for x in doctor._listas(self.ctx())], [doctor.OK])
        (self.raiz / ".telar" / "perfil.yaml").write_text(RAIZ.replace("cursos/*/", "clases/*/"))
        self.assertIn("cursos/*/ («proyectos»)", doctor._listas(self.ctx())[0]["dice"])

    def test_el_commit_es_de_ese_archivo_y_dice_que_cambio(self):
        def g(*a):
            return subprocess.run(["git", "-C", str(self.raiz), *a], check=True, capture_output=True, text=True).stdout

        g("init", "-q", "-b", "main")
        g("config", "user.email", "a@b.c")
        g("config", "user.name", "x")
        g("add", ".")
        g("commit", "-qm", "base")
        (self.raiz / "suelto.md").write_text("ajeno")
        listas.crear(self.ctx(), "otra")
        self.assertEqual(columnas_raiz.subir(self.archivo, empujar=False).estado, "commiteado")
        self.assertEqual(g("show", "--name-only", "--format=").split(), [".telar/dashboard.toml"])
        self.assertTrue(g("log", "-1", "--format=%s").startswith("proyectos: los tipos ("))

    def test_los_tipos_lo_agrupado_y_las_columnas_comparten_el_archivo(self):
        self.con_tipos()
        columnas_raiz.cambiar(self.ctx().config, "proyectos", "campo:area", "agrupar")
        listas.crear(self.ctx(), "cursos")
        columnas_raiz.cambiar(self.ctx().config, "comercial", ["nombre"])
        c = self.ctx().config
        self.assertEqual([x.clave for x in c.dashboard_listas], ["obras", "ventas", "cursos"])
        self.assertEqual(c.dashboard_agrupar, {"proyectos": "campo:area"})
        self.assertEqual(c.dashboard_columnas, {"proyectos": ("plazo",), "comercial": ("nombre",)})
        self.assertEqual(c.columnas_error, "")


@unittest.skipUnless(HAY_FASTAPI, "sin el extra «serve»")
class Api(Base):
    def setUp(self):
        super().setUp()
        self.con_tipos()
        from fastapi.testclient import TestClient

        from telar import api

        api.app.dependency_overrides[api.contexto] = self.ctx
        self.addCleanup(api.app.dependency_overrides.clear)
        self.cliente = TestClient(api.app)
        p = mock.patch("telar.columnas_raiz.subir_luego")
        self.subir = p.start()
        self.addCleanup(p.stop)

    def test_cada_clic_escribe_y_contesta_lo_nuevo(self):
        c = self.cliente
        r = c.post("/listas", json={"nombre": "cursos", "icono": "libro"}).json()
        self.assertEqual((r["clave"], [x["clave"] for x in r["listas"]]), ("cursos", ["obras", "ventas", "cursos"]))
        r = c.put("/listas/carpetas", json={"ruta": "cursos/*/", "lista": "cursos"}).json()
        self.assertEqual(r["listas"][2]["carpetas"], ["cursos/*/"])
        r = c.patch("/listas/cursos", json={"nombre": "clases", "lugar": 0}).json()
        self.assertEqual((r["listas"][0]["nombre"], r["listas"][0]["icono"]), ("clases", "libro"))
        self.assertEqual(len(c.delete("/listas/cursos").json()["listas"]), 2)
        self.assertEqual(self.subir.call_count, 4)
        c.patch("/listas/obras", json={"nombre": "obras"})  # nada cambió: nada que commitear
        self.assertEqual(self.subir.call_count, 4)
        self.assertTrue(c.get("/listas").json()["declaradas"])

    def test_los_errores(self):
        c = self.cliente
        self.assertEqual(c.delete("/listas/no").status_code, 404)
        self.assertEqual(c.put("/listas/carpetas", json={"ruta": "no/*/", "lista": "obras"}).status_code, 404)
        self.assertEqual(c.post("/listas", json={"nombre": "obras"}).status_code, 422)
        self.assertEqual(c.patch("/listas/obras", json={"forma": "x"}).status_code, 422)
        self.assertIn("json", json.dumps(c.get("/openapi.json").json()))


if __name__ == "__main__":
    unittest.main()
