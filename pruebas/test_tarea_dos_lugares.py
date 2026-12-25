"""Una tarea, un tipo, en uno de dos lugares (docs/propuestas/primitivas-revision.md, paso 2): su archivo (`tarea:T1`) o
una casilla de un documento (`tarea:c-1a2b3c`). `telar objeto tarea:` las lista juntas, con sus filtros; una casilla se
abre por su dirección de hoy y por la de antes (`pendiente:…`, que avisa), y lo que no tiene lo dice. Las órdenes que esto
reemplaza (`pendientes`, `pendiente`, `tarea`, `tipo`) siguen entregando lo mismo y avisan por stderr."""

from __future__ import annotations

import json
import os
import shutil
import unittest
from pathlib import Path
from unittest import mock

from comun import Prueba  # noqa: E402,F401  (pone src/ en el camino)
from test_ordenes import EJEMPLO, Orden

from telar import cli, objetos
from telar import config as mod_config
from telar.ordenes import _comun

DOCUMENTO = """---
tipo: proyecto
titulo: Faro
responsable: Ana Pérez
---

# Faro

## Pendientes

- [x] Desmontar la lámpara vieja <!-- id: c-000001 -->
- [ ] @Leo Ruiz: ajustar el giro @deadline(2026-10-20) <!-- id: c-1a2b3c -->
- [ ] medir el alcance
"""


class Lugares(Orden):
    """Una raíz de juguete (la del ejemplo, con el documento del faro de arriba) y tres tareas con su archivo."""

    def setUp(self):
        super().setUp()
        base = Path(self.tmp.name)
        self.raiz, self.tareas = base / "raiz", base / "tareas"
        shutil.copytree(EJEMPLO, self.raiz)
        self.doc = self.raiz / "proyectos" / "faro" / "README.md"
        self.doc.write_text(DOCUMENTO, encoding="utf-8")
        self.tareas.mkdir()
        for id, cabeza, cuerpo in (
                ("T1", "titulo: Pedir el plano\nestado: activa\nvence: 2026-10-10\nproyecto: proyectos/faro\ndueno: Ana Pérez",
                 "El plano viejo no sirve.\n\n## Historia\n- 2026-10-01 [creada] a mano\n- 2026-10-02 09:30 [nota] lo tiene Leo\n"),
                ("T2", "titulo: Comprar pintura\nestado: activa\nvence: 2026-10-30\nproyecto: proyectos/molino", "Blanca.\n"),
                ("T3", "titulo: Cerrar el acta\nestado: hecha\nproyecto: proyectos/faro", "")):
            (self.tareas / f"{id}.md").write_text(f"---\n{cabeza}\n---\n{cuerpo}", encoding="utf-8")
        config = base / "config.toml"
        config.write_text(f'''
[tipos.tarea]
carpeta = "{self.tareas}"
[mundos.trabajo]
rutas = ["proyectos/faro"]
[mundos.casa]
rutas = ["proyectos/molino"]
''', encoding="utf-8")
        os.environ.update(TELAR_RAIZ=str(self.raiz), TELAR_CONFIG=str(config))
        os.environ.pop(_comun.SIN_AVISO_DE_ALIAS, None)
        from telar.servicios import tipos as servicio

        for donde, que in ((_comun, "_mux"), (servicio, "subir")):
            p = mock.patch.object(donde, que, return_value=(None, "sin multiplexor en las pruebas"))
            p.start()
            self.addCleanup(p.stop)

    def lista(self, *filtros: str) -> dict:
        r = self.json_de("objeto", "tarea:", *filtros, "--json")
        self.assertEqual((r["tipo"], r["fallas"]), ("tarea", []))
        return r

    def titulos(self, *filtros: str) -> list[str]:
        """Las del faro y las de archivo (las demás unidades del ejemplo traen las suyas)."""
        return [o["titulo"] for o in self.lista(*filtros)["objetos"]
                if o["campos"]["lugar"] == "archivo" or "proyectos/faro/" in o["campos"]["documento"]]


class LaColeccion(Lugares):
    def test_los_dos_lugares_juntos_por_lo_que_vence(self):
        self.assertEqual(self.titulos(), ["Pedir el plano", "ajustar el giro", "Comprar pintura", "medir el alcance"])
        por_titulo = {o["titulo"]: o for o in self.lista()["objetos"]}
        archivo, casilla = por_titulo["Pedir el plano"], por_titulo["ajustar el giro"]
        self.assertEqual((archivo["direccion"], archivo["campos"]["lugar"]), ("tarea:T1", "archivo"))
        self.assertEqual((casilla["direccion"], casilla["campos"]["lugar"]), ("tarea:c-1a2b3c", "casilla"))
        self.assertEqual({o["campos"]["proyecto"] for o in (archivo, casilla)}, {"proyectos/faro"})
        # el mismo tipo: lo mismo se llama igual en los dos lugares
        for o, dueno, vence in ((archivo, "Ana Pérez", "2026-10-10"), (casilla, "Leo Ruiz", "2026-10-20")):
            self.assertEqual((o["tipo"], o["estado"], o["campos"]["dueno"], o["campos"]["vence"], o["campos"]["mundo"]),
                             ("tarea", "activa", dueno, vence, "trabajo"))
            # la lista no trae lo que pesa: se lee al abrir una
            self.assertEqual((o["acciones"], "historia" in o["campos"], "contexto" in o["campos"]), ([], False, False))
        # la que telar no ha escrito no tiene id: su dirección es su lugar, y lo dice
        self.assertTrue(por_titulo["medir el alcance"]["campos"]["por_lugar"])
        abierta = self.json_de("objeto", por_titulo["medir el alcance"]["direccion"], "--json")
        self.assertEqual(abierta["titulo"], "medir el alcance")

    def test_enteras_trae_lo_mismo_que_al_abrirla(self):
        pelada = {o["direccion"]: o for o in self.lista("--todas")["objetos"]}
        enteras = {o["direccion"]: o for o in self.lista("--todas", "--enteras")["objetos"]}
        self.assertEqual(list(enteras), list(pelada))  # no filtra ni reordena
        for direccion in ("tarea:T1", "tarea:T2", "tarea:T3"):
            with self.subTest(direccion):
                sola = self.json_de("objeto", direccion, "--json")
                self.assertEqual(enteras[direccion], {**sola, "acciones": []})
        self.assertEqual([h["texto"] for h in enteras["tarea:T1"]["campos"]["historia"]], ["a mano", "lo tiene Leo"])
        self.assertIn("El plano viejo no sirve.", enteras["tarea:T1"]["campos"]["contexto"])
        # una casilla no inventa lo que no guarda: lo dice, y sale igual que sin la opción
        casilla = enteras["tarea:c-1a2b3c"]
        self.assertEqual(casilla, pelada["tarea:c-1a2b3c"])
        self.assertEqual(casilla["sin"]["historia"], "sin historia: es una casilla")
        self.assertFalse({"historia", "contexto"} & set(casilla["campos"]))
        # la prioridad P0 es un 0, y no se calla: quien la lee supondría la de siempre
        (self.tareas / "T2.md").write_text("---\ntitulo: Comprar pintura\nestado: activa\nprioridad: 0\n---\n", encoding="utf-8")
        (una,) = [o for o in self.lista("--enteras")["objetos"] if o["direccion"] == "tarea:T2"]
        self.assertEqual((una["campos"]["prioridad"], self.json_de("objeto", "tarea:T2", "--json")["campos"]["prioridad"]), (0, 0))
        # es de las tareas: otro tipo no lo entiende
        self.assertNotEqual(self.correr("objeto", "hilo:", "--enteras", "--json")[0], 0)

    def test_los_filtros(self):
        for filtros, titulos in (
                (("--lugar", "archivo"), ["Pedir el plano", "Comprar pintura"]),
                (("--lugar", "casilla"), ["ajustar el giro", "medir el alcance"]),
                (("--todas", "--proyecto", "proyectos/faro/"), ["Pedir el plano", "ajustar el giro", "Cerrar el acta",
                                                                "Desmontar la lámpara vieja", "medir el alcance"]),
                (("--mundo", "trabajo"), ["Pedir el plano", "ajustar el giro", "medir el alcance"]),
                (("--mundo", "casa"), ["Comprar pintura"]),
                (("--dueno", "Ana Pérez"), ["Pedir el plano", "medir el alcance"]),
                (("--dueno", "Leo Ruiz"), ["ajustar el giro"]),
                (("--vence-hasta", "2026-10-20"), ["Pedir el plano", "ajustar el giro"]),
                (("--sin-marca",), ["medir el alcance"]),
                (("--limite", "1"), ["Pedir el plano"])):
            with self.subTest(filtros=filtros):
                self.assertEqual(sorted(self.titulos(*filtros)), sorted(titulos))
        self.assertEqual(self.correr("vincular", "proyectos/faro", "--hilo", "faro")[0], 0)
        self.assertEqual(self.titulos("--hilo", "faro"), ["Pedir el plano", "ajustar el giro", "medir el alcance"])
        for mal in (("--hilo", "no-hay"), ("--mundo", "no-hay"), ("--lugar", "archivo", "--sin-marca")):
            self.assertNotEqual(self.correr("objeto", "tarea:", *mal, "--json")[0], 0, mal)

    def test_sin_tareas_con_archivo_quedan_las_casillas(self):
        Path(os.environ["TELAR_CONFIG"]).write_text("", encoding="utf-8")
        self.assertIn("ajustar el giro", self.titulos())
        # y si las de archivo no se pueden leer, se dice y las casillas salen igual
        Path(os.environ["TELAR_CONFIG"]).write_text(f'[tipos.tarea]\ncarpeta = "{self.tareas}"\n', encoding="utf-8")
        from telar.servicios import ErrorDeServicio, tipos as servicio

        with mock.patch.object(servicio, "lista", side_effect=ErrorDeServicio("la otra máquina no contestó", 502)):
            r = self.json_de("objeto", "tarea:", "--json")
            self.assertEqual(r["fallas"], ["archivo: la otra máquina no contestó"])
            self.assertIn("tarea:c-1a2b3c", [o["direccion"] for o in r["objetos"]])
            self.assertNotEqual(self.correr("objeto", "tarea:", "--lugar", "archivo", "--json")[0], 0)

    def test_crear_y_borrar(self):
        h = self.json_de("objeto", "tarea:", "crear", "--params", '{"titulo": "Barnizar la puerta"}', "--json")
        self.assertEqual((h["direccion"], h["objeto"]["titulo"]), ("tarea:T04", "Barnizar la puerta"))
        self.assertNotIn("borrar", [a["nombre"] for a in h["objeto"]["acciones"]])
        self.json_de("objeto", "tarea:T04", "borrar", "--version", h["objeto"]["version"], "--json")
        self.assertFalse((self.tareas / "T04.md").exists())


class UnaCasilla(Lugares):
    def test_por_la_direccion_de_hoy_y_por_la_de_antes(self):
        hoy = self.json_de("objeto", "tarea:c-1a2b3c", "--json")
        self.assertEqual((hoy["direccion"], hoy["titulo"], hoy["campos"]["documento"]),
                         ("tarea:c-1a2b3c", "ajustar el giro", "proyectos/faro/README.md"))
        self.assertEqual(self.correr("objeto", "tarea:c-1a2b3c")[2], "")
        codigo, salida, error = self.correr("objeto", "pendiente:c-1a2b3c", "--json")
        self.assertEqual((codigo, json.loads(salida)), (0, hoy))
        self.assertEqual(len(error.strip().splitlines()), 1)
        self.assertIn("tarea:c-1a2b3c", error)

    def test_lo_que_no_tiene_lo_dice(self):
        o = self.json_de("objeto", "tarea:c-1a2b3c", "--json")
        self.assertEqual(o["sin"]["historia"], "sin historia: es una casilla")
        self.assertIn("sin historia: es una casilla", self.correr("objeto", "tarea:c-1a2b3c")[1])
        # y la de un archivo la muestra
        self.assertEqual(self.json_de("objeto", "tarea:T1", "--json")["sin"], {})
        self.assertIn("lo tiene Leo", self.correr("objeto", "tarea:T1")[1])
        antes = self.doc.read_bytes()
        for accion, params, dice in (("anotar", '{"texto": "hola"}', "sin historia"), ("completar", '{"nota": "listo"}', "sin historia"),
                                     ("reagendar", '{"vence": "2026-12-01"}', "es una casilla"), ("proponer", "{}", "es una casilla")):
            codigo, salida, _ = self.correr("objeto", "tarea:c-1a2b3c", accion, "--params", params, "--json")
            self.assertNotEqual(codigo, 0, accion)
            self.assertEqual(json.loads(salida)["codigo"], 409, accion)
            self.assertIn(dice, json.loads(salida)["error"], accion)
        self.assertEqual(self.doc.read_bytes(), antes)

    def test_completar_y_asignar(self):
        h = self.json_de("objeto", "tarea:c-1a2b3c", "asignar", "--params", '{"persona": "Eva Soto"}', "--json")
        self.assertEqual(h["objeto"]["campos"]["dueno"], "Eva Soto")
        self.assertIn("@owner(Eva Soto)", self.doc.read_text())
        h = self.json_de("objeto", "tarea:c-1a2b3c", "completar", "--json")
        self.assertEqual((h["objeto"]["estado"], h["resultado"]["hecho"]), ("hecha", "marcada hecha"))
        self.assertRegex(self.doc.read_text(), r"- \[x\] .*ajustar el giro.*<!-- id: c-1a2b3c -->")

    def test_lo_que_le_paso_se_llama_igual_en_los_dos_lugares(self):
        # lo que filtra un periódico que corre al cambiar (`que = "completar"`, telar.al_cambiar)
        from telar import cambios

        for id in ("c-1a2b3c", "T1"):
            self.json_de("objeto", f"tarea:{id}", "asignar", "--params", '{"persona": "Eva Soto"}', "--json")
            self.json_de("objeto", f"tarea:{id}", "completar", "--json")
        hechos = [(c["direccion"], c["que"]) for c in cambios.ultimos(mod_config.cargar(Path(os.environ["TELAR_CONFIG"])), "tareas")]
        self.assertEqual(hechos, [(f"tarea:{id}", que) for id in ("c-1a2b3c", "T1") for que in ("asignar", "completar")])

    def test_las_acciones_de_antes_avisan(self):
        codigo, _, error = self.correr("objeto", "tarea:c-1a2b3c", "responsable", "--params", '{"nombre": "Eva Soto"}')
        self.assertEqual(codigo, 0, error)
        self.assertIn("telar objeto tarea:c-1a2b3c asignar", error)
        codigo, _, error = self.correr("objeto", "tarea:c-1a2b3c", "hecho")
        self.assertEqual(codigo, 0, error)
        self.assertIn("telar objeto tarea:c-1a2b3c completar", error)

    def test_lo_que_se_vio_ya_no_dice_eso(self):
        antes = self.doc.read_bytes()
        codigo, salida, _ = self.correr("objeto", "tarea:c-1a2b3c", "completar", "--params", '{"esperado": "otra cosa"}', "--json")
        self.assertNotEqual(codigo, 0)
        self.assertEqual(json.loads(salida)["codigo"], 409)
        self.assertEqual(self.doc.read_bytes(), antes)


class LosAlias(Lugares):
    """Cada orden reemplazada entrega lo mismo que antes (su contrato JSON) y avisa en una línea de stderr."""

    def alias(self, *argv: str, nuevo: str) -> dict:
        codigo, salida, error = self.correr(*argv)
        self.assertEqual(codigo, 0, salida + error)
        self.assertEqual(len(error.strip().splitlines()), 1, error)
        self.assertIn(f"es ahora «{nuevo}", error)
        # un programa que las llama puede callarlo
        with mock.patch.dict(os.environ, {_comun.SIN_AVISO_DE_ALIAS: "1"}):
            codigo, _, error = self.correr(*argv)
            self.assertEqual(error, "")
        return json.loads(salida)

    def test_pendientes(self):
        r = self.alias("pendientes", "--repo", "--json", nuevo="telar objeto tarea: --lugar casilla»")
        fila = next(f for f in r["pendientes"] if f["texto"] == "ajustar el giro")
        self.assertEqual((fila["direccion"], fila["ref"], fila["dueno"], fila["cuando"][:10], fila["ruta"], fila["hecho"]),
                         ("tarea:c-1a2b3c", "proyectos/faro:c-1a2b3c", "Leo Ruiz", "2026-10-20", "proyectos/faro", False))

    def test_pendiente(self):
        r = self.alias("pendiente", "c-1a2b3c", "--linea", "--json", nuevo="telar objeto tarea:c-1a2b3c»")
        self.assertEqual((r["relativa"], self.doc.read_text().splitlines()[r["linea"] - 1][:16], r["hecho"]),
                         ("proyectos/faro/README.md", "- [ ] @Leo Ruiz:", ""))
        codigo, salida, error = self.correr("pendiente", "c-1a2b3c", "--hecho", "--json")
        self.assertEqual((codigo, json.loads(salida)["direccion"], json.loads(salida)["hecho"]), (0, "tarea:c-1a2b3c", "marcada hecha"))
        self.assertIn("telar objeto tarea:c-1a2b3c completar", error)

    def test_tipo(self):
        r = self.alias("tipo", "tarea", "lista", "--json", nuevo="telar objeto tarea: --lugar archivo --enteras»")
        self.assertEqual([(t["id"], t["direccion"]) for t in r["tareas"]], [("T1", "tarea:T1"), ("T2", "tarea:T2")])
        r = self.alias("tipo", "tarea", "ver", "T1", "--json", nuevo="telar objeto tarea:T1»")
        self.assertEqual((r["titulo"], r["historia"][-1]["texto"]), ("Pedir el plano", "lo tiene Leo"))
        codigo, salida, error = self.correr("tipo", "tarea", "anotar", "T1", "--params", '{"texto": "llamé"}', "--json")
        self.assertEqual((codigo, json.loads(salida)["historia"][-1]["texto"]), (0, "llamé"))
        self.assertIn("telar objeto tarea:T1 anotar --params", error)

    def test_tarea(self):
        from telar.servicios import Pagina, tareas as servicio

        pagina = Pagina.model_validate({"titulo": "T1 · Pedir el plano", "acciones": [{"nombre": "hecha", "rol": "hecha"}]})
        with mock.patch.object(servicio, "ficha", return_value=pagina) as ficha:
            r = self.alias("tarea", "T1", "--json", nuevo="telar objeto tarea:T1 ficha»")
            self.assertEqual(r["titulo"], "T1 · Pedir el plano")
            # la forma nueva da la misma página
            self.assertEqual(self.json_de("objeto", "tarea:T1", "ficha", "--json")["resultado"], r)
            self.assertEqual({c.args[1:] for c in ficha.call_args_list}, {("T1", "tareas")})
            self.assertIn("hecha", self.correr("objeto", "tarea:T1", "ficha")[1])

    def test_listar(self):
        r = self.alias("objeto", "tarea", "--listar", "--json", nuevo="telar objeto tarea:»")
        self.assertEqual(r, self.lista())

    def test_la_ayuda_los_separa(self):
        self.assertEqual(cli.ALIAS, {"pendientes", "pendiente", "tarea", "tipo", "encargar", "actuar", "correo", "reunion",
                                     "bloque", "app", "seccion", "resultado",
                                     "disparadores", "atajo", "preguntas"})
        ordenes, alias = cli.AYUDA.split("Alias, que siguen andando")
        for orden in cli.ALIAS:
            self.assertNotRegex(ordenes, rf"(?m)^  {orden} ")
            self.assertRegex(alias, rf"(?m)^  {orden} .*telar (objeto|mensaje|vista|periodicos|decisiones)")


class LosTextos(Prueba):
    def test_una_direccion_de_antes_se_sigue_encontrando(self):
        from types import SimpleNamespace

        ctx = SimpleNamespace(config=SimpleNamespace(modulos=()))
        self.assertEqual([str(d) for d in objetos.buscar(ctx, "mira pendiente:c-1a2b3c, o tarea:T84")],
                         ["pendiente:c-1a2b3c", "tarea:T84"])


if __name__ == "__main__":
    unittest.main()
