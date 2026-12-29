"""Las columnas de la lista de proyectos (`[dashboard.columnas]`): cómo se leen, qué se niega y lo que escribe
`PUT /config/columnas` (el ícono «columnas» de la pantalla), en la raíz para todas las máquinas (telar.columnas_raiz). Qué columnas hay lo sabe la página
(vistas/dashboard/columnas-proyecto.ts, `npm run prueba:proyectos`)."""

from __future__ import annotations

import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import columnas_raiz
from telar import config as mod_config

try:
    from fastapi.testclient import TestClient

    from telar import api
except ImportError:  # sin el extra «serve»
    api = None


class LaTabla(Prueba):
    def test_sin_tabla_las_de_fabrica(self):
        self.assertEqual(mod_config.desde_dict({}).dashboard_columnas, {})
        self.assertEqual(mod_config.desde_dict({"dashboard": {"orden": ["ahora"]}}).dashboard_columnas, {})

    def test_cada_lista_en_su_orden_sin_repetir(self):
        cfg = mod_config.desde_dict({"dashboard": {"columnas": {
            "proyectos": ["plazo", "campo:gestor", "plazo", " pendientes "], "proyectos_tabla": []}}})
        self.assertEqual(cfg.dashboard_columnas, {"proyectos": ("plazo", "campo:gestor", "pendientes"), "proyectos_tabla": ()})

    def test_lo_que_no_vale_se_niega_con_su_nombre(self):
        for malo, dice in (({"tareas": ["plazo"]}, "dashboard.columnas.tareas: no existe"),
                           ({"proyectos": "plazo"}, "dashboard.columnas.proyectos: se esperaba"),
                           ({"proyectos": ["Plazo"]}, "dashboard.columnas.proyectos: se esperaba"),
                           ({"proyectos": ["a,b"]}, "dashboard.columnas.proyectos: se esperaba")):
            with self.subTest(malo=malo), self.assertRaises(mod_config.ErrorDeConfig) as e:
                mod_config.desde_dict({"dashboard": {"columnas": malo}})
            self.assertIn(dice, str(e.exception))

    def test_comercial_e_interno_tienen_la_suya(self):
        cfg = mod_config.desde_dict({"dashboard": {"columnas": {"comercial": ["monto", "nombre", "etapa"], "interno": ["estado"]}}})
        self.assertEqual(cfg.dashboard_columnas, {"comercial": ("monto", "nombre", "etapa"), "interno": ("estado",)})

    def test_se_escribe_en_su_tabla_y_se_vuelve_a_leer(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = Path(d) / "config.toml"
            ruta.write_text('# mío\n[dashboard]\norden = ["ahora"]\n', encoding="utf-8")
            mod_config.escribir_clave("dashboard.columnas", "proyectos", ["plazo", "campo:gestor"], ruta)
            texto = ruta.read_text(encoding="utf-8")
            self.assertIn('# mío\n[dashboard]\norden = ["ahora"]\n', texto)
            self.assertIn('[dashboard.columnas]\nproyectos = ["plazo", "campo:gestor"]', texto)
            cfg = mod_config.desde_dict(__import__("tomllib").loads(texto))
            self.assertEqual((cfg.dashboard_orden, cfg.dashboard_columnas), (("ahora",), {"proyectos": ("plazo", "campo:gestor")}))


@unittest.skipIf(api is None, "sin fastapi")
class LaApi(Prueba):
    def setUp(self):
        super().setUp()
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.cfg = Path(d.name) / "config.toml"
        self.cfg.write_text('[dashboard]\norden = ["ahora"]\n', encoding="utf-8")
        api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=SimpleNamespace(origen=self.cfg))
        self.addCleanup(api.app.dependency_overrides.clear)
        self.c = TestClient(api.app)

    def test_elegir_quitar_todas_y_volver_a_las_de_fabrica(self):
        r = self.c.put("/config/columnas", json={"lista": "proyectos", "columnas": ["responsable", "plazo"]})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["columnas"], {"proyectos": ["responsable", "plazo"]})
        r = self.c.put("/config/columnas", json={"lista": "proyectos_tabla", "columnas": []})
        self.assertEqual(r.json()["columnas"], {"proyectos": ["responsable", "plazo"], "proyectos_tabla": []}, "ninguna: una lista vacía")
        r = self.c.put("/config/columnas", json={"lista": "proyectos", "columnas": None})
        self.assertEqual(r.json()["columnas"], {"proyectos_tabla": []}, "null: de vuelta a las de fábrica")
        self.assertNotIn("proyectos =", self.cfg.read_text(encoding="utf-8"))
        self.assertIn('orden = ["ahora"]', self.cfg.read_text(encoding="utf-8"), "lo demás, como estaba")

    def test_cada_subvista_por_su_clave(self):
        r = self.c.put("/config/columnas", json={"lista": "comercial", "columnas": ["monto", "tocado"]})
        self.assertEqual(r.status_code, 200, r.text)
        r = self.c.put("/config/columnas", json={"lista": "interno", "columnas": ["campo:codigo", "nombre", "estado"]})
        self.assertEqual(r.json()["columnas"], {"comercial": ["monto", "tocado"], "interno": ["campo:codigo", "nombre", "estado"]})

    def test_lo_que_no_vale_no_escribe_nada(self):
        antes = self.cfg.read_text(encoding="utf-8")
        self.assertEqual(self.c.put("/config/columnas", json={"lista": "tareas", "columnas": ["plazo"]}).status_code, 422)
        self.assertEqual(self.c.put("/config/columnas", json={"lista": "proyectos", "columnas": ["a b"]}).status_code, 422)
        self.assertEqual(self.cfg.read_text(encoding="utf-8"), antes)


def sh(carpeta: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(carpeta), *args], check=True, capture_output=True, text=True).stdout


class ConDosMaquinas(Prueba):
    """Dos clones de la misma raíz, cada uno con su configuración."""

    def setUp(self):
        super().setUp()
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.base = Path(d.name)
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
        self.cfg_a, self.cfg_b = self.base / "cfg-a.toml", self.base / "cfg-b.toml"
        self.cfg_a.write_text(f'raiz = "{self.a}"\nestado = "{self.base / "estado-a"}"\n')
        self.cfg_b.write_text(f'raiz = "{self.b}"\nestado = "{self.base / "estado-b"}"\n')
        self.archivo = self.a / ".telar" / "dashboard.toml"

    def de(self, ruta: Path) -> mod_config.Config:
        return mod_config.cargar(ruta)


class EnLaRaiz(ConDosMaquinas):
    """La elección va en `<raiz>/.telar/dashboard.toml`: lo elegido en la página de una máquina se ve en la de la otra."""

    def test_lo_elegido_en_una_se_ve_en_la_otra(self):
        (self.a / "suelto.md").write_text("de otro\n")
        ahora, donde = columnas_raiz.cambiar(self.de(self.cfg_a), "proyectos_tabla", ["estado", "area"])
        self.assertEqual((ahora, donde), ({"proyectos_tabla": ("estado", "area")}, self.archivo))
        self.assertNotIn("columnas", self.cfg_a.read_text(), "nada en la de la máquina")
        self.assertEqual(self.de(self.cfg_b).dashboard_columnas, {}, "todavía no llega")
        columnas_raiz.subir_luego(self.de(self.cfg_a), espera=0.1)
        limite = time.time() + 20
        while time.time() < limite and "columnas:" not in sh(self.a, "log", "-1", "--format=%s", "origin/main"):
            time.sleep(0.1)
        self.assertIn("columnas: la tabla de proyectos (", sh(self.a, "log", "-1", "--format=%s", "origin/main"))
        self.assertEqual(sh(self.a, "show", "--name-only", "--format=", "HEAD").split(), [".telar/dashboard.toml"])
        self.assertIn("?? suelto.md", sh(self.a, "status", "--porcelain"), "lo de otros queda como estaba")
        sh(self.b, "pull", "-q")
        self.assertEqual(self.de(self.cfg_b).dashboard_columnas, {"proyectos_tabla": ("estado", "area")})

    def test_el_mensaje_dice_las_listas_que_cambiaron(self):
        columnas_raiz.cambiar(self.de(self.cfg_a), "proyectos", ["plazo"])
        columnas_raiz.cambiar(self.de(self.cfg_a), "interno", ["estado"])
        self.assertTrue(columnas_raiz.mensaje_de(self.archivo).startswith("columnas: la lista de proyectos, las iniciativas ("))
        sh(self.a, "add", "."), sh(self.a, "commit", "-qm", "x")
        columnas_raiz.cambiar(self.de(self.cfg_a), "proyectos", None)
        self.assertTrue(columnas_raiz.mensaje_de(self.archivo).startswith("columnas: la lista de proyectos ("))

    def test_la_maquina_pisa_lista_por_lista_hasta_que_se_elige(self):
        columnas_raiz.cambiar(self.de(self.cfg_a), "proyectos", ["plazo"])
        columnas_raiz.cambiar(self.de(self.cfg_a), "comercial", ["monto"])
        self.cfg_a.write_text(self.cfg_a.read_text() + '\n[dashboard.columnas]\nproyectos = ["area"]\n')
        c = self.de(self.cfg_a)
        self.assertEqual(c.dashboard_columnas, {"proyectos": ("area",), "comercial": ("monto",)})
        self.assertEqual(c.columnas_donde, {"proyectos": "maquina", "comercial": "raiz"})
        ahora, _ = columnas_raiz.cambiar(c, "proyectos", ["area", "plazo"])
        self.assertEqual(ahora, {"proyectos": ("area", "plazo"), "comercial": ("monto",)})
        self.assertNotIn("proyectos", self.cfg_a.read_text(), "sale de la máquina: si no, la taparía")
        self.assertEqual(self.de(self.cfg_a).columnas_donde, {"proyectos": "raiz", "comercial": "raiz"})
        self.assertEqual(columnas_raiz.cambiar(self.de(self.cfg_a), "proyectos", None)[0], {"comercial": ("monto",)}, "las de fábrica")

    def test_un_archivo_roto_no_se_aplica_ni_se_escribe_encima(self):
        self.archivo.parent.mkdir()
        for roto in ('<<<<<<< HEAD\n[dashboard.columnas]\n', '[dashboard]\norden = ["ahora"]\n', '[dashboard.columnas]\ntareas = []\n'):
            with self.subTest(roto=roto):
                self.archivo.write_text(roto)
                c = self.de(self.cfg_a)
                self.assertEqual(c.dashboard_columnas, {})
                self.assertIn("dashboard.toml", c.columnas_error)
                with self.assertRaises(mod_config.ErrorDeConfig):
                    columnas_raiz.cambiar(c, "proyectos", ["plazo"])
                self.assertEqual(self.archivo.read_text(), roto)

    def test_lo_que_no_vale_no_crea_el_archivo(self):
        with self.assertRaises(mod_config.ErrorDeConfig):
            columnas_raiz.cambiar(self.de(self.cfg_a), "proyectos", ["a b"])
        self.assertFalse(self.archivo.exists())

    def test_doctor_dice_lo_que_no_se_lee_y_lo_que_solo_esta_aqui(self):
        from telar.ordenes import doctor

        self.assertEqual(doctor._columnas(SimpleNamespace(config=self.de(self.cfg_a))), [], "sin elegir nada, nada")
        self.cfg_a.write_text(self.cfg_a.read_text() + '\n[dashboard.columnas]\nproyectos = ["area"]\n')
        (r,) = doctor._columnas(SimpleNamespace(config=self.de(self.cfg_a)))
        self.assertIn("solo en esta máquina: la lista de proyectos", str(r))
        self.archivo.parent.mkdir()
        self.archivo.write_text("<<<<<<< HEAD\n")
        self.assertIn("no se leen", str(doctor._columnas(SimpleNamespace(config=self.de(self.cfg_a)))))


class LasDeUnTipo(ConDosMaquinas):
    """Un tipo puede tener sus columnas (`[dashboard.columnas.tipos.<clave>]`, `lista` y `tabla`): las de su forma no lo
    tocan, y un tipo sin las suyas sigue con ellas. Dentro de telar se nombran `tipos.<clave>.lista`."""

    def test_se_leen_por_su_camino_y_lo_que_no_vale_se_niega(self):
        cfg = mod_config.desde_dict({"dashboard": {"columnas": {"proyectos": ["plazo"], "tipos": {
            "proyectos": {"lista": ["estado", "estado"]}, "experimentos": {"lista": ["campo:estado", "campo:publico"], "tabla": []}}}}})
        self.assertEqual(cfg.dashboard_columnas, {"proyectos": ("plazo",), "tipos.proyectos.lista": ("estado",),
                                                  "tipos.experimentos.lista": ("campo:estado", "campo:publico"), "tipos.experimentos.tabla": ()},
                         "el tipo «proyectos» y la forma `proyectos` no se confunden")
        for malo, dice in (({"tipos": {"x": {"tablero": []}}}, "dashboard.columnas.tipos.x.tablero: no existe"),
                           ({"tipos": {"X y": {"lista": []}}}, "no es la clave de un tipo"),
                           ({"tipos": {"x": {"lista": "plazo"}}}, "dashboard.columnas.tipos.x.lista: se esperaba"),
                           ({"tipos": ["x"]}, "dashboard.columnas.tipos: se esperaba una tabla")):
            with self.subTest(malo=malo), self.assertRaises(mod_config.ErrorDeConfig) as e:
                mod_config.desde_dict({"dashboard": {"columnas": malo}})
            self.assertIn(dice, str(e.exception))

    def test_se_escriben_en_su_subtabla_y_al_volver_se_va(self):
        columnas_raiz.cambiar(self.de(self.cfg_a), "proyectos", ["plazo"])
        ahora, _ = columnas_raiz.cambiar(self.de(self.cfg_a), "tipos.experimentos.lista", ["campo:estado", "campo:repositorio"])
        self.assertEqual(ahora, {"proyectos": ("plazo",), "tipos.experimentos.lista": ("campo:estado", "campo:repositorio")})
        texto = self.archivo.read_text()
        self.assertIn('[dashboard.columnas.tipos.experimentos]\nlista = ["campo:estado", "campo:repositorio"]', texto)
        self.assertEqual(self.de(self.cfg_a).dashboard_columnas, ahora, "se vuelve a leer igual")
        self.assertTrue(columnas_raiz.mensaje_de(self.archivo).startswith("columnas: la lista de proyectos, la lista de experimentos ("))
        ahora, _ = columnas_raiz.cambiar(self.de(self.cfg_a), "tipos.experimentos.tabla", ["campo:publico"])
        ahora, _ = columnas_raiz.cambiar(self.de(self.cfg_a), "tipos.experimentos.lista", None)
        self.assertEqual(ahora, {"proyectos": ("plazo",), "tipos.experimentos.tabla": ("campo:publico",)})
        ahora, _ = columnas_raiz.cambiar(self.de(self.cfg_a), "tipos.experimentos.tabla", None)
        self.assertEqual(ahora, {"proyectos": ("plazo",)}, "de vuelta a las de su forma")
        self.assertNotIn("[dashboard.columnas.tipos", self.archivo.read_text(), "sin una subtabla vacía")

    def test_sin_raiz_en_la_maquina(self):
        cfg = self.base / "sola.toml"
        cfg.write_text('[dashboard]\norden = ["ahora"]\n')
        ahora, donde = columnas_raiz.cambiar(mod_config.cargar(cfg), "tipos.juegos.lista", ["campo:estado"])
        self.assertEqual((ahora, donde), ({"tipos.juegos.lista": ("campo:estado",)}, cfg))
        self.assertEqual(mod_config.cargar(cfg).dashboard_columnas, ahora)
        columnas_raiz.cambiar(mod_config.cargar(cfg), "tipos.juegos.lista", None)
        self.assertEqual(cfg.read_text(), '[dashboard]\norden = ["ahora"]\n')

    def test_doctor_las_nombra(self):
        from telar.ordenes import doctor

        self.cfg_a.write_text(self.cfg_a.read_text() + '\n[dashboard.columnas.tipos.juegos]\nlista = ["area"]\n')
        (r,) = doctor._columnas(SimpleNamespace(config=self.de(self.cfg_a)))
        self.assertIn("solo en esta máquina: la lista de juegos", str(r))

    @unittest.skipIf(api is None, "sin fastapi")
    def test_la_api(self):
        api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=self.de(self.cfg_a))
        self.addCleanup(api.app.dependency_overrides.clear)
        c = TestClient(api.app)
        r = c.put("/config/columnas", json={"lista": "tipos.juegos.lista", "columnas": ["campo:estado", "nombre"]})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["columnas"], {"tipos.juegos.lista": ["campo:estado", "nombre"]})
        for mala in ("tipos.juegos.tablero", "tipos.Juegos.lista", "tipos.juegos"):
            self.assertEqual(c.put("/config/columnas", json={"lista": mala, "columnas": []}).status_code, 422, mala)


class PorQueSeAgrupa(ConDosMaquinas):
    """`[dashboard.agrupar]`: por qué campo se agrupa cada lista, al lado de sus columnas."""

    def test_se_lee_se_niega_y_se_guarda_con_las_columnas(self):
        c = self.de(self.cfg_a)
        columnas_raiz.cambiar(c, "proyectos", ["plazo"])
        ahora, donde = columnas_raiz.cambiar(c, "proyectos", "campo:area", "agrupar")
        self.assertEqual((ahora, donde), ({"proyectos": "campo:area"}, self.archivo))
        c = self.de(self.cfg_a)
        self.assertEqual((c.dashboard_columnas, c.dashboard_agrupar, c.agrupar_donde), ({"proyectos": ("plazo",)}, {"proyectos": "campo:area"}, {"proyectos": "raiz"}))
        self.assertTrue(columnas_raiz.mensaje_de(self.archivo).startswith("columnas: la lista de proyectos; agrupar: la lista de proyectos ("))
        self.assertEqual(columnas_raiz.cambiar(c, "proyectos", None, "agrupar")[0], {}, "como siempre")
        self.assertEqual(self.de(self.cfg_a).dashboard_columnas, {"proyectos": ("plazo",)}, "las columnas quedan")
        for lista, valor in (("tareas", "campo:area"), ("proyectos", "area"), ("proyectos", "campo:"), ("proyectos", ["campo:area"])):
            with self.subTest(valor=valor), self.assertRaises(mod_config.ErrorDeConfig):
                columnas_raiz.cambiar(c, lista, valor, "agrupar")

    def test_la_de_la_maquina_pisa_hasta_que_se_elige(self):
        self.cfg_a.write_text(self.cfg_a.read_text() + '\n[dashboard.agrupar]\ninterno = "nada"\n')
        c = self.de(self.cfg_a)
        self.assertEqual((c.dashboard_agrupar, c.agrupar_donde), ({"interno": "nada"}, {"interno": "maquina"}))
        self.assertEqual(columnas_raiz.cambiar(c, "interno", "campo:programa", "agrupar")[0], {"interno": "campo:programa"})
        self.assertNotIn("interno", self.cfg_a.read_text())

    @unittest.skipIf(api is None, "sin fastapi")
    def test_la_api(self):
        api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=self.de(self.cfg_a))
        self.addCleanup(api.app.dependency_overrides.clear)
        c = TestClient(api.app)
        from unittest import mock

        with mock.patch.object(columnas_raiz, "subir_luego") as subir:
            r = c.put("/config/agrupar", json={"lista": "proyectos_tabla", "por": "campo:area"})
            self.assertEqual((r.status_code, r.json()["agrupar"]), (200, {"proyectos_tabla": "campo:area"}), r.text)
            self.assertEqual(c.put("/config/agrupar", json={"lista": "proyectos_tabla", "por": None}).json()["agrupar"], {})
            self.assertEqual(subir.call_count, 2)
            self.assertEqual(c.put("/config/agrupar", json={"lista": "proyectos", "por": "a b"}).status_code, 422)


class LosFiltros(ConDosMaquinas):
    """`[dashboard.filtros]`: qué filtros se ven en la barra de cada lista, al lado de sus columnas; y agrupar por mundo."""

    def test_se_leen_se_niegan_y_se_guardan_con_las_columnas(self):
        c = self.de(self.cfg_a)
        self.assertEqual(c.dashboard_filtros, {}, "sin elegir, los que parten la lista (lo sabe la página)")
        columnas_raiz.cambiar(c, "proyectos", ["plazo"])
        ahora, donde = columnas_raiz.cambiar(c, "proyectos", ["mundo", "campo:area", "mundo", "cerrados"], "filtros")
        self.assertEqual((ahora, donde), ({"proyectos": ("mundo", "campo:area", "cerrados")}, self.archivo))
        columnas_raiz.cambiar(c, "interno", [], "filtros")
        c = self.de(self.cfg_a)
        self.assertEqual(c.dashboard_filtros, {"proyectos": ("mundo", "campo:area", "cerrados"), "interno": ()}, "ninguno: una lista vacía")
        self.assertEqual((c.filtros_donde, c.columnas_error), ({"proyectos": "raiz", "interno": "raiz"}, ""))
        self.assertTrue(columnas_raiz.mensaje_de(self.archivo).startswith(
            "columnas: la lista de proyectos; filtros: la lista de proyectos, las iniciativas ("))
        self.assertEqual(columnas_raiz.cambiar(c, "proyectos", None, "filtros")[0], {"interno": ()}, "como siempre")
        self.assertEqual(self.de(self.cfg_a).dashboard_columnas, {"proyectos": ("plazo",)}, "las columnas quedan")
        for lista, valor in (("proyectos_tabla", ["mundo"]), ("tareas", ["mundo"]), ("proyectos", ["a b"]), ("proyectos", "mundo")):
            with self.subTest(lista=lista, valor=valor), self.assertRaises(mod_config.ErrorDeConfig):
                columnas_raiz.cambiar(c, lista, valor, "filtros")

    def test_los_de_la_maquina_pisan_hasta_que_se_eligen_y_doctor_lo_dice(self):
        from telar.ordenes import doctor

        self.cfg_a.write_text(self.cfg_a.read_text() + '\n[dashboard.filtros]\ncomercial = ["campo:area"]\n')
        c = self.de(self.cfg_a)
        self.assertEqual((c.dashboard_filtros, c.filtros_donde), ({"comercial": ("campo:area",)}, {"comercial": "maquina"}))
        self.assertIn("solo en esta máquina: los negocios", str(doctor._columnas(SimpleNamespace(config=c))))
        self.assertEqual(columnas_raiz.cambiar(c, "comercial", ["mundo"], "filtros")[0], {"comercial": ("mundo",)})
        self.assertNotIn("comercial", self.cfg_a.read_text())

    def test_agrupar_por_mundo(self):
        self.assertEqual(columnas_raiz.cambiar(self.de(self.cfg_a), "proyectos", "mundo", "agrupar")[0], {"proyectos": "mundo"})

    @unittest.skipIf(api is None, "sin fastapi")
    def test_la_api(self):
        from unittest import mock

        from telar.servicios import config as servicio

        api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=self.de(self.cfg_a))
        self.addCleanup(api.app.dependency_overrides.clear)
        c = TestClient(api.app)
        with mock.patch.object(columnas_raiz, "subir_luego") as subir:
            r = c.put("/config/filtros", json={"lista": "proyectos", "filtros": ["mundo", "cerrados"]})
            self.assertEqual((r.status_code, r.json()["filtros"]), (200, {"proyectos": ["mundo", "cerrados"]}), r.text)
            self.assertEqual(servicio.Filtros(**r.json()).archivo, str(self.archivo))
            self.assertEqual(c.put("/config/filtros", json={"lista": "proyectos", "filtros": None}).json()["filtros"], {})
            self.assertEqual(subir.call_count, 2)
            for malo in ({"lista": "proyectos_tabla", "filtros": []}, {"lista": "proyectos", "filtros": ["a b"]}):
                self.assertEqual(c.put("/config/filtros", json=malo).status_code, 422)


class LasFilasDeUnNegocio(Prueba):
    """Lo que leen las columnas de los negocios (proyectos › comercial): las filas de sus tablas, la de campos y la que
    deja su CRM, en `telar proyectos --json` (`filas`)."""

    def test_de_sus_tablas_por_su_nombre(self):
        from telar.ordenes.proyectos import filas_de

        with tempfile.TemporaryDirectory() as d:
            doc = Path(d) / "README.md"
            doc.write_text(
                "# Una venta\n\n| Campo | Valor |\n|---|---|\n| **Cliente** | Cliente Uno |\n| **Etapa** | Propuesta |\n"
                "| **Dueño comercial** | Ana |\n| Probabilidad | — |\n\n```\n| Monto | 1 USD |\n```\n\n"
                "<!-- CRM:START -->\n| CRM | Valor |\n|---|---|\n| Monto | **4.780 CLF** |\n"
                "| Etapa | En negociación |\n| Organización | [Cliente Uno](https://crm.example/org/1) |\n"
                "| Última actividad | 2026-11-20 |\n<!-- CRM:END -->\n", encoding="utf-8")
            self.assertEqual(filas_de(doc), {
                "etapa": "En negociación", "dueno comercial": "Ana", "monto": "4.780 CLF", "organizacion": "Cliente Uno",
                "ultima actividad": "2026-11-20"})
            doc.write_text("# Sin tablas\n", encoding="utf-8")
            self.assertEqual(filas_de(doc), {})
            self.assertEqual(filas_de(Path(d) / "no-hay.md"), {})


class LoQueViene(Prueba):
    """Lo próximo de cada proyecto (`proximos` de `GET /proyectos`), de la misma lectura de `telar fechas` que sus
    plazos: la próxima reunión (un evento de su cronograma) y la próxima clase (una sesión), lo primero desde hoy que no
    está hecho ni cancelado."""

    def test_la_primera_que_viene_de_cada_clase(self):
        from datetime import date
        from unittest import mock

        from telar.servicios import fechas, proyectos

        def f(clase, inicio, hora="", estado="pendiente", proyecto="casa/uno", titulo="algo", responsable=""):
            d = {"clase": clase, "inicio": inicio, "fin": inicio, "hora": hora, "estado": estado, "proyecto": proyecto,
                 "titulo": titulo, "responsable": responsable}
            return SimpleNamespace(model_dump=lambda: d)

        lectura = SimpleNamespace(fallas=[], fechas=[
            f("evento", "2026-11-20", titulo="ya pasó"),
            f("evento", "2026-12-03", titulo="después"),
            f("evento", "2026-12-01", titulo="Taller ([agenda](agenda.md))"),
            f("evento", "2026-11-30", estado="hecho", titulo="hecha antes de tiempo"),
            f("sesion", "2026-12-01", "10:00", estado="cancelado", titulo="cancelada"),
            f("sesion", "2026-12-01", "15:00", titulo="Curso · 2 de 4", responsable="Ana Pérez"),
            f("sesion", "2026-12-01", "11:00", titulo="Curso · 1 de 4", responsable="Ana Pérez"),
            f("sesion", "2026-12-05", proyecto="", titulo="sin proyecto"),
            f("hito", "2026-12-01", proyecto="casa/dos"),
        ])
        proximos: dict = {}
        with mock.patch.object(fechas, "lista", return_value=lectura):
            proyectos.plazos(SimpleNamespace(), proximos, hoy=date(2026, 11, 27))
        self.assertEqual(proximos, {"casa/uno": {
            "reunion": {"inicio": "2026-12-01", "hora": "", "titulo": "Taller (agenda)", "responsable": ""},
            "clase": {"inicio": "2026-12-01", "hora": "11:00", "titulo": "Curso · 1 de 4", "responsable": "Ana Pérez"}}})


if __name__ == "__main__":
    unittest.main()
