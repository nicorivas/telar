"""Las rutinas de los repositorios (telar.rutinas): dónde se declaran, cómo se busca cada prueba, quién las hace, sus acciones y
la tarea de una edición; por la orden, por su dirección y por la API. Todo inventado."""

from __future__ import annotations

import contextlib
import io
import json
import os
import subprocess
import tempfile
from datetime import date
from pathlib import Path
from unittest import mock

from comun import Prueba

from telar import objetos, rutinas
from telar.servicios import ErrorDeServicio
from telar.servicios import tipos as st

try:
    from fastapi.testclient import TestClient

    from telar import api
except ImportError:  # sin el extra «serve»
    api = None

#: un lunes
HOY = date(2026, 12, 28)
RUTINAS = {
    "plan": ("día hábil", "yo", "archivo planes/{fecha}*.md", "2026-12-24"),
    "tablero": ("lunes", "Ana Pérez", "archivo tablero/{semana}.csv", "2026-12-14"),
    "resumen": ("14 días", "agente:Norte", "tarea #resumen", "2026-12-07"),
    "diagnostico": ("mes", "Leo Ruiz", "archivo diagnosticos/{mes}-*.md", "2026-11-01"),
    "bitacora": ("viernes", "yo", "linea bitacora.md", "2026-12-18"),
    "semana": ("semana", "yo", "resultado semana", "2026-12-21"),
    "retro": ("viernes", "yo", "", "2026-12-18"),
    "daily": ("día hábil", "yo", "minuta reuniones/", "2026-12-01"),
    "taller": ("lunes", "yo", "archivo talleres/{fecha}.md", "2027-01-04"),
}


def escribir(ruta: Path, texto: str = "x\n") -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(texto, encoding="utf-8")


class ConRutinas(Prueba):
    def setUp(self):
        super().setUp()
        os.environ["TELAR_PERSONA"] = "ana"  # quién es «yo» aquí; `Prueba` la quita al terminar
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name).resolve()
        self.raiz, self.obras = self.base / "casa", self.base / "casa" / "obras"
        for r in (self.raiz, self.obras):
            r.mkdir(parents=True)
            subprocess.run(["git", "init", "-q", str(r)], check=True)
        escribir(self.obras / ".telar/rutinas.yaml", "carpeta: operacion/rutinas   # una por archivo\n")
        escribir(self.obras / ".telar/equipo.yaml", "personas: [Ana Pérez, Leo Ruiz]\n")
        escribir(self.obras / "operacion/rutinas/README.md", "# Rutinas\n")
        for slug, (cada, quien, prueba, desde) in RUTINAS.items():
            escribir(self.archivo(slug), f"---\nnombre: {slug.capitalize()}\ncada: {cada}\nquien: {quien}\nprepara: skill:{slug}\n"
                     + (f"prueba: {prueba}\n" if prueba else "") + f"desde: {desde}\n---\nQué es.\n\n## Historia\n- {desde} [creada] a mano\n")
        for f in ("planes/2026-12-28-lunes.md", "planes/2026-13-45.md", "tablero/2026-W52.csv", "diagnosticos/2026-11-norte.md"):
            escribir(self.obras / f)
        escribir(self.obras / "bitacora.md", "# Bitácora\n\n- 2026-12-25: se revisó\n- 2027-01-15: vence el permiso\n")
        escribir(self.base / "planes/semana-2026-12-22.md")
        self.configurar()
        for donde in ("telar.tipos.rutina._hoy",):
            p = mock.patch(donde, return_value=HOY)
            p.start()
            self.addCleanup(p.stop)

    def archivo(self, slug: str) -> Path:
        return self.obras / f"operacion/rutinas/{slug}.md"

    def configurar(self, mas: str = "") -> None:
        ruta = self.base / "config.toml"
        ruta.write_text(f'raiz = "{self.raiz}"\nestado = "{self.base}/estado"\n'
                        f'[repos.obras]\nruta = "obras"\n[tipos.tarea]\ncarpeta = "{self.raiz}/tareas"\n'
                        f'[vistas.semana]\ncarpeta = "{self.base}/planes"\nprefijo = "semana-"\naparece = "dia"\n{mas}', encoding="utf-8")
        os.environ["TELAR_CONFIG"] = str(ruta)
        from telar.cli import Contexto
        from telar.config import cargar

        self.ctx = Contexto(config=cargar(None))

    def todas(self) -> dict[str, dict]:
        r = rutinas.listar(self.ctx)
        self.assertEqual(r["fallas"], [])
        return {x["slug"]: x for x in r["rutinas"]}

    def correr(self, *argv: str) -> tuple[int, str]:
        from telar import cli

        salida, error = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(error):
            codigo = cli.main(list(argv))
        return codigo, salida.getvalue() or error.getvalue()


class Listar(ConRutinas):
    def test_cada_una_con_su_estado(self):
        t = self.todas()
        self.assertEqual({k: v["estado"] for k, v in t.items()}, {
            "plan": "aldia", "tablero": "hoy", "resumen": "atrasada", "diagnostico": "mes", "bitacora": "semana", "semana": "semana",
            "retro": "sinprueba", "daily": "sincomprobar", "taller": "porempezar"})
        self.assertEqual({k: v["ultima"] and v["ultima"]["dia"] for k, v in t.items() if v["ultima"]},
                         {"plan": "2026-12-28", "tablero": "2026-12-21", "diagnostico": "2026-11-01", "bitacora": "2026-12-25", "semana": "2026-12-22"})
        # la de un mes o una semana no dice un día que no se sabe
        self.assertEqual([t[k]["ultima"]["nombre"] for k in ("plan", "tablero", "diagnostico")],
                         ["lunes 28 de diciembre", "semana del 21 de diciembre", "noviembre de 2026"])
        self.assertEqual(t["plan"]["ultima"]["ver"], "archivo:obras/planes/2026-12-28-lunes.md")
        self.assertEqual(t["bitacora"]["ultima"]["ver"], "archivo:obras/bitacora.md#L3")
        self.assertIn("la minuta", t["daily"]["por_que"])
        self.assertEqual((t["resumen"]["direccion"], t["resumen"]["archivo"]), ("rutina:obras/resumen", "obras/operacion/rutinas/resumen.md"))

    def test_de_quien_es_cada_una_y_que_atrasos_son_de_la_persona(self):
        t = self.todas()
        self.assertEqual({k: v["quien"]["tipo"] for k, v in t.items() if k in ("plan", "tablero", "resumen", "diagnostico")},
                         {"plan": "yo", "tablero": "yo", "resumen": "agente", "diagnostico": "persona"})
        (self.obras / "diagnosticos/2026-11-norte.md").unlink()   # la de otra persona, atrasada
        r = rutinas.listar(self.ctx)
        self.assertEqual({x["slug"] for x in r["rutinas"] if x["estado"] == "atrasada"}, {"resumen", "diagnostico"})
        self.assertEqual((r["atrasadas"], r["cuentas"]["persona"]), (0, {"atrasada": 1}))
        (self.obras / "tablero/2026-W52.csv").unlink()            # la suya
        self.assertEqual(rutinas.listar(self.ctx)["atrasadas"], 1)

    def test_lo_mal_escrito_se_dice_y_no_esconde_lo_demas(self):
        escribir(self.archivo("rota"), "---\nnombre: Rota\n")
        escribir(self.archivo("rara"), "---\nnombre: Rara\ncada: a veces\n---\n")
        r = rutinas.listar(self.ctx)
        self.assertEqual(len(r["rutinas"]), len(RUTINAS) + 1)
        self.assertIn("rota.md", " ".join(r["fallas"]))
        rara = next(x for x in r["rutinas"] if x["slug"] == "rara")
        self.assertEqual(rara["estado"], "sinprueba")
        self.assertIn("no entiendo cada cuánto", rara["por_que"])
        for mal in ("carpeta: ../afuera\n", "otra: x\n", "carpeta: no/esta\n", "{{\n"):
            escribir(self.obras / ".telar/rutinas.yaml", mal)
            r = rutinas.listar(self.ctx)
            self.assertEqual((r["rutinas"], len(r["fallas"])), ([], 1), mal)

    def test_una_prueba_que_no_se_pudo_leer_no_es_un_atraso(self):
        self.configurar()
        with mock.patch.object(st, "lista", side_effect=ErrorDeServicio("viven en puerto y no respondió", 502)):
            r = rutinas.listar(self.ctx)
        resumen = next(x for x in r["rutinas"] if x["slug"] == "resumen")
        self.assertEqual((resumen["estado"], resumen["atrasos"]), ("sincomprobar", []))
        self.assertIn("no respondió", resumen["por_que"])
        self.assertTrue(r["fallas"])

    def test_la_tarea_cerrada_como_hecha_es_la_prueba(self):
        for como, estado in (("descartada", "atrasada"), ("hecha", "aldia")):
            t = st.crear(self.ctx, {"titulo": "Enviar el resumen", "etiquetas": ["Resumen"]})
            st.aplicar(self.ctx, t.id, "cerrar", {"como": como, "nota": "prueba: enviado"})
            with mock.patch("telar.tipos.rutina._hoy", return_value=date.today()):
                self.assertEqual(self.todas()["resumen"]["estado"], estado)
        with mock.patch("telar.tipos.rutina._hoy", return_value=date.today()):
            self.assertEqual(self.todas()["resumen"]["ultima"]["ver"], f"tarea:{t.id}")

    def test_sin_declarar_no_hay(self):
        (self.obras / ".telar/rutinas.yaml").unlink()
        self.assertEqual(rutinas.listar(self.ctx)["rutinas"], [])
        self.assertIn("ningún repositorio declara rutinas", self.correr("rutinas")[1])


class Acciones(ConRutinas):
    def test_marcar_solo_la_que_no_tiene_prueba(self):
        r = rutinas.aplicar(self.ctx, "rutina:obras/retro", "marcar", {})
        self.assertEqual((r["historia"][-1], r["ultima"]["dia"], r["estado"]), ("2026-12-28 [hecha] a mano", "2026-12-28", "sinprueba"))
        with self.assertRaises(ErrorDeServicio) as e:
            rutinas.aplicar(self.ctx, "rutina:obras/plan", "marcar", {})
        self.assertEqual(e.exception.codigo, 409)

    def test_saltar_el_que_se_pide_o_el_que_se_diga(self):
        r = rutinas.aplicar(self.ctx, "obras/tablero", "saltar", {"razon": "feriado"})
        self.assertEqual((r["estado"], r["saltada"]["clave"], r["saltada"]["razon"]), ("aldia", "2026-12-28", "feriado"))
        self.assertTrue(self.archivo("tablero").read_text().endswith("- 2026-12-28 [saltada] 2026-12-28 · feriado\n"))
        # por un día de su ventana, y uno más adelante
        r = rutinas.aplicar(self.ctx, "obras/diagnostico", "saltar", {"periodo": "2026-12-15", "razon": "cierre"})
        self.assertEqual(r["saltada"]["clave"], "2026-12")
        rutinas.aplicar(self.ctx, "obras/diagnostico", "saltar", {"periodo": "2027-02", "razon": "vacaciones"})
        rutinas.aplicar(self.ctx, "obras/tablero", "saltar", {"periodo": "2027-02-01", "razon": "vacaciones"})
        for slug, params, codigo in (("tablero", {"periodo": "2026-12-28", "razon": "otra"}, 409), ("tablero", {"periodo": "2026-12-29", "razon": "x"}, 422),
                                     ("tablero", {"periodo": "2027-02-02", "razon": "x"}, 422), ("tablero", {"periodo": "2027-01-04"}, 422),
                                     ("plan", {"periodo": "2026-12-28", "razon": "x"}, 409)):
            with self.assertRaises(ErrorDeServicio) as e:
                rutinas.aplicar(self.ctx, f"obras/{slug}", "saltar", params)
            self.assertEqual(e.exception.codigo, codigo, (slug, params, str(e.exception)))

    def test_saltar_con_varios_atrasos_pide_cual(self):
        (self.obras / "tablero/2026-W52.csv").unlink()
        with self.assertRaises(ErrorDeServicio) as e:
            rutinas.aplicar(self.ctx, "obras/tablero", "saltar", {"razon": "x"})
        self.assertIn("2026-12-14, 2026-12-21, 2026-12-28", str(e.exception))

    def test_pausar_reanudar_y_editar(self):
        self.assertEqual(rutinas.aplicar(self.ctx, "obras/tablero", "pausar", {"razon": "vacaciones"})["pausada"],
                         {"desde": "2026-12-28", "razon": "vacaciones"})
        self.assertEqual(rutinas.aplicar(self.ctx, "obras/tablero", "reanudar")["estado"], "hoy")
        r = rutinas.aplicar(self.ctx, "obras/tablero", "editar", {"cada": "mes"})
        self.assertEqual((r["cada"], r["historia"][-1]), ("mes", "2026-12-28 [cadencia] lunes → mes, desde 2026-12-28"))
        with self.assertRaises(ErrorDeServicio) as e:
            rutinas.aplicar(self.ctx, "obras/tablero", "bailar")
        self.assertEqual(e.exception.codigo, 404)

    def test_con_la_version_de_antes_no_se_escribe(self):
        v = rutinas.ver(self.ctx, "obras/tablero")["version"]
        rutinas.aplicar(self.ctx, "obras/tablero", "pausar", version=v)
        with self.assertRaises(ErrorDeServicio) as e:
            rutinas.aplicar(self.ctx, "obras/tablero", "reanudar", version=v)
        self.assertEqual(e.exception.codigo, 409)

    def test_escribir_commitea_y_se_numera(self):
        from telar import cambios

        rutinas.aplicar(self.ctx, "obras/tablero", "pausar")
        args, k = st.subir.call_args
        self.assertEqual((args[0], k), (self.archivo("tablero"), {"local": True}))  # el de un equipo no se sube solo
        self.assertIn("rutinas", cambios.numeros(self.ctx.config))

    def test_por_su_nombre_solo_si_es_una(self):
        self.assertEqual(rutinas.ver(self.ctx, "plan")["repo"], "obras")
        escribir(self.raiz / ".telar/rutinas.yaml", "carpeta: rutinas\n")
        escribir(self.raiz / "rutinas/plan.md", "---\nnombre: Otro\ncada: lunes\n---\n")
        for cual, codigo in (("plan", 409), ("nada", 404), ("obras/../plan", 404)):
            with self.assertRaises(ErrorDeServicio) as e:
                rutinas.ver(self.ctx, cual)
            self.assertEqual(e.exception.codigo, codigo)


class LaTareaDeUnaEdicion(ConRutinas):
    def test_preparar_crea_la_de_la_edicion_en_curso(self):
        r = rutinas.preparar(self.ctx, "obras/resumen")
        t = st.obtener(self.ctx, r["tarea"]["id"])
        self.assertEqual((t.clase, t.origen, t.etiquetas, t.dueno, t.quien_la_tiene, t.vence),
                         ("cadencia", "rutina:obras/resumen#2026-12-07", ["resumen"], "Norte", "agente", ""))  # ya venció: nace sin plazo
        self.assertEqual(self.todas()["resumen"]["tarea"]["id"], t.id)
        with self.assertRaises(ErrorDeServicio) as e:
            rutinas.preparar(self.ctx, "obras/resumen")
        self.assertEqual((e.exception.codigo, e.exception.datos), (409, {"tarea": f"tarea:{t.id}"}))
        # cerrarla como hecha es la prueba, y la próxima edición no tiene tarea
        st.aplicar(self.ctx, t.id, "cerrar", {"como": "hecha", "nota": "prueba: enviado"})
        with mock.patch("telar.tipos.rutina._hoy", return_value=date.today()):
            x = self.todas()["resumen"]
        self.assertEqual((x["estado"], x["tarea"]), ("aldia", None))

    def test_su_origen_abre_la_rutina(self):
        r = rutinas.preparar(self.ctx, "obras/tablero", {"titulo": "Mirar el tablero"})
        t = st.obtener(self.ctx, r["tarea"]["id"])
        self.assertEqual((t.titulo, t.vence), ("Mirar el tablero", "2026-12-28"))
        self.assertEqual(objetos.ver(self.ctx, t.origen).direccion, "rutina:obras/tablero")

    def test_la_que_prepara_un_agente_es_suya(self):
        with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}):
            r = rutinas.preparar(self.ctx, "obras/tablero")
        self.assertEqual((r["tarea"]["dueno"], st.obtener(self.ctx, r["tarea"]["id"]).quien_la_tiene), ("Faro", "agente"))

    def test_nada_que_preparar(self):
        rutinas.aplicar(self.ctx, "obras/tablero", "pausar")
        for slug, params, codigo in (("tablero", {}, 409), ("plan", {"color": "rojo"}, 422)):
            with self.assertRaises(ErrorDeServicio) as e:
                rutinas.preparar(self.ctx, f"obras/{slug}", params)
            self.assertEqual(e.exception.codigo, codigo)


class PorFuera(ConRutinas):
    def test_la_orden(self):
        codigo, texto = self.correr("rutinas")
        self.assertEqual(codigo, 0)
        self.assertLess(texto.index("atrasadas  1"), texto.index("toca hoy  1"))
        self.assertIn("todavía no empiezan  1", texto)
        d = json.loads(self.correr("rutinas", "--quien", "agente", "--json")[1])
        self.assertEqual([x["slug"] for x in d["rutinas"]], ["resumen"])
        self.assertEqual(self.correr("rutina", "saltar", "tablero", "--razon", "feriado")[0], 0)
        self.assertNotEqual(self.correr("rutina", "saltar", "tablero", "2027-01-04")[0], 0)
        self.assertEqual(json.loads(self.correr("rutina", "editar", "tablero", "--campo", "cada=viernes", "--json")[1])["cada"], "viernes")
        self.assertNotEqual(self.correr("rutina", "marcar", "tablero")[0], 0)
        self.assertIn("[creada] a mano", self.correr("rutina", "ver", "tablero")[1])

    def test_por_su_direccion(self):
        o = objetos.ver(self.ctx, "rutina:obras/tablero")
        self.assertEqual((o.titulo, o.estado, [a.nombre for a in o.acciones]), ("Tablero", "hoy", ["saltar", "pausar", "preparar", "editar"]))
        # sus campos, en palabras: es lo que muestra su página
        self.assertEqual((o.campos["quien"], o.campos["prepara"], o.campos["edicion"]), ("Ana Pérez", "skill:tablero", "lunes 28 de diciembre: pendiente"))
        self.assertTrue(all(isinstance(x, str) for v in o.campos.values() for x in (v if isinstance(v, list) else [v])), o.campos)
        self.assertIn("marcar", [a.nombre for a in objetos.ver(self.ctx, "rutina:obras/retro").acciones])
        h = objetos.hacer(self.ctx, "rutina:obras/tablero", "saltar", {"periodo": "2026-12-28", "razon": "feriado"}, o.version)
        self.assertEqual((h.objeto.estado, h.resultado["texto"]), ("aldia", "Tablero: [saltada] 2026-12-28 · feriado"))
        self.assertEqual(len(objetos.listar(self.ctx, "rutina:").objetos), len(RUTINAS))
        h = objetos.hacer(self.ctx, "rutina:obras/resumen", "preparar")
        self.assertTrue(h.resultado["direccion"].startswith("tarea:T"))

    def test_por_la_api(self):
        if api is None:
            self.skipTest("sin el extra «serve»")
        api.app.dependency_overrides[api.contexto] = lambda: self.ctx
        self.addCleanup(api.app.dependency_overrides.clear)
        cliente = TestClient(api.app)
        r = cliente.get("/rutinas")
        self.assertEqual((r.status_code, len(r.json()["rutinas"])), (200, len(RUTINAS)))
        r = cliente.post("/objetos/rutina:obras/tablero/acciones/pausar", json={"params": {"razon": "x"}})
        self.assertEqual((r.status_code, r.json()["objeto"]["estado"]), (200, "pausada"))


class EnOtraMaquina(ConRutinas):
    def setUp(self):
        super().setUp()
        self.configurar('[tipos.rutina]\nen = "puerto"\n')

    def alla(self, respuesta):
        from telar import bus

        for nombre, valor in (("hay_bus", mock.Mock(return_value=True)), ("maquina", mock.Mock(return_value="casa")), ("pedir", respuesta)):
            p = mock.patch.object(bus, nombre, valor)
            p.start()
            self.addCleanup(p.stop)

    def corre(self, config, en, verbo, datos, **_):
        """Lo que haría el nodo de allá: correr el pedido, en esta misma copia."""
        from telar import pedidos

        salida, error = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(error):
            codigo = pedidos.PEDIDOS[verbo](datos["argv"], self.ctx)
        self.pedidos.append(datos["argv"][:2])
        return {"ok": True, "codigo": codigo, "salida": salida.getvalue(), "error_salida": error.getvalue()}

    def test_se_lee_y_se_escribe_alla(self):
        self.pedidos = []
        self.alla(self.corre)
        t = self.todas()
        self.assertEqual((t["plan"]["maquina"], t["plan"]["ultima"]["ver"]), ("puerto", "archivo:obras/planes/2026-12-28-lunes.md@puerto"))
        self.assertEqual(rutinas.aplicar(self.ctx, "obras/tablero", "pausar", {"razon": "x"})["estado"], "pausada")
        self.assertEqual(self.pedidos, [["rutina", "lista"], ["rutina", "pausar"]])
        with self.assertRaises(ErrorDeServicio) as e:
            rutinas.aplicar(self.ctx, "obras/tablero", "pausar")
        self.assertEqual(e.exception.codigo, 409)

    def test_si_no_contesta_se_lee_aqui_y_no_se_escribe(self):
        self.alla(mock.Mock(return_value={"ok": False, "error": "nadie"}))
        r = rutinas.listar(self.ctx)
        self.assertEqual(len(r["rutinas"]), len(RUTINAS))
        self.assertIn("se leyó la copia de aquí", r["fallas"][0])
        with self.assertRaises(ErrorDeServicio) as e:
            rutinas.aplicar(self.ctx, "obras/tablero", "pausar")
        self.assertEqual(e.exception.codigo, 502)
        self.assertNotIn("pausada", self.archivo("tablero").read_text())

    def test_la_configuracion_solo_dice_en(self):
        from telar.config import ErrorDeConfig

        for mal in ('carpeta = "x"', 'carpeta = "x"\nen = "puerto"', "", 'formato = "raro"\nen = "puerto"'):
            with self.assertRaises(ErrorDeConfig):
                self.configurar(f"[tipos.rutina]\n{mal}\n")


if __name__ == "__main__":
    import unittest

    unittest.main()
