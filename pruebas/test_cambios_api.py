"""Los cambios numerados hacia la página: `GET /cambios?desde=`, la cabecera `X-Telar-Cambios`, las filas del día que
cambiaron (iguales a las de `/hoy`), y lo que el servicio vigila porque nadie lo escribe (telar.vigilancia)."""

from __future__ import annotations

import os
import shutil
import tempfile
import unittest
import uuid
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import EJEMPLO, Prueba

from telar import cambios, vigilancia
from telar import config as mod_config
from telar.cli import Contexto

try:
    from fastapi.testclient import TestClient

    from telar import api
except ImportError:  # sin el extra «serve»
    api = None


def numeros_de(r) -> dict[str, str]:
    """La cabecera `X-Telar-Cambios` de una respuesta: {"tareas": "3:9f2c41ab"}."""
    return dict(x.split("=") for x in r.headers[api.CABECERA].split(",") if x)


@unittest.skipIf(api is None, "sin fastapi")
class LaApi(Prueba):
    def setUp(self):
        super().setUp()
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.raiz, self.estado = Path(t.name) / "raiz", Path(t.name) / "estado"
        shutil.copytree(EJEMPLO, self.raiz)
        self.tareas = self.raiz / "tareas"
        self.tareas.mkdir()
        for n in (1, 2, 3):
            self.tarea(n, f"Tarea {n}")
        ruta = Path(t.name) / "config.toml"
        ruta.write_text(f'raiz = "{self.raiz}"\nestado = "{self.estado}"\nsesion = "telar-pruebas-{uuid.uuid4().hex[:8]}"\n'
                        f'[tipos.tarea]\ncarpeta = "{self.tareas}"\n'
                        f'[proveedores.tareas]\ntipo = "tipo"\ncarpeta = "{self.tareas}"\n', encoding="utf-8")
        for k in ("TELAR_ESTADO", "TELAR_RAIZ", "TELAR_SESION"):
            os.environ.pop(k, None)
        self.config = mod_config.cargar(ruta)
        for p in (mock.patch.object(api, "_refrescar", mock.AsyncMock()),
                  mock.patch.object(api, "contexto", lambda: Contexto(self.config)),
                  mock.patch("telar.servicios.tipos.subir")):
            p.start()
            self.addCleanup(p.stop)
        api.app.dependency_overrides[self._contexto_de_la_api()] = lambda: Contexto(self.config)
        self.addCleanup(api.app.dependency_overrides.clear)
        self.c = TestClient(api.app)

    @staticmethod
    def _contexto_de_la_api():
        # el objeto que las rutas guardaron al declararse, no el que se parcha arriba
        ruta = next(r for r in api.app.routes if getattr(r, "path", "") == "/hoy")
        return next(d.call for d in ruta.dependant.dependencies)

    def tarea(self, n: int, titulo: str, estado: str = "activa") -> None:
        (self.tareas / f"T{n}.md").write_text(f"---\ntitulo: {titulo}\nestado: {estado}\n---\n", encoding="utf-8")

    def filas(self, dia: dict) -> dict[str, dict]:
        return {f["direccion"]: f for f in dia["pendientes"] if f.get("proveedor") == "tareas"}

    def test_marcar_una_hecha_trae_solo_esa_fila(self):
        r = self.c.get("/hoy")
        self.assertEqual(sorted(self.filas(r.json())), ["tarea:T1", "tarea:T2", "tarea:T3"])
        self.assertNotIn("tareas", numeros_de(r), "nada cambió todavía")
        hecha = self.c.post("/tipos/tarea/T2/completar", json={})
        self.assertEqual(hecha.status_code, 200, hecha.text)
        n, serie = numeros_de(hecha)["tareas"].split(":")
        self.assertEqual(n, "1")
        r = self.c.get("/cambios", params={"coleccion": "tareas", "desde": 0, "con": "filas"}).json()
        self.assertEqual([(c["n"], c["direccion"], c["que"], c["quien"]) for c in r["cambios"]],
                         [(1, "tarea:T2", "completar", "persona")])
        self.assertEqual((r["todo"], r["hasta"], r["serie"], r["filas"], r["casillas"]), (False, 1, serie, [], None))

    def test_la_fila_es_la_misma_de_hoy(self):
        self.c.get("/hoy")
        self.c.post("/tipos/tarea/T2/anotar", json={"params": {"texto": "algo"}})
        self.c.post("/tipos/tarea/T3/retitular", json={"params": {"titulo": "Otra cosa"}})
        r = self.c.get("/cambios", params={"coleccion": "tareas", "desde": 0, "con": "filas"}).json()
        cambiadas = {c["direccion"] for c in r["cambios"]}
        dia = self.filas(self.c.get("/hoy").json())
        self.assertTrue(cambiadas)
        self.assertEqual({f["direccion"]: f for f in r["filas"]}, {d: dia[d] for d in cambiadas})

    def test_una_casilla_trae_las_de_los_documentos(self):
        dia = self.c.get("/hoy").json()
        casillas = [f for f in dia["pendientes"] if not f.get("proveedor")]
        self.assertTrue(casillas)
        cambios.anotar(self.config, "tareas", "tarea:c-0a1b2c", "hecha")
        r = self.c.get("/cambios", params={"coleccion": "tareas", "desde": 0, "con": "filas"}).json()
        self.assertEqual((r["filas"], r["casillas"]), ([], casillas))

    def test_desde_el_ultimo_no_hay_nada_que_leer(self):
        cambios.anotar(self.config, "tareas", "tarea:T1", "crear")
        with mock.patch("telar.servicios.hoy.filas_de") as leer:
            r = self.c.get("/cambios", params={"coleccion": "tareas", "desde": 1, "con": "filas"}).json()
        self.assertEqual((r["cambios"], r["filas"], r["todo"]), ([], [], False))
        leer.assert_not_called()

    def test_un_cambio_que_no_dice_que_pide_todo(self):
        cambios.anotar(self.config, "tareas", "", "")
        r = self.c.get("/cambios", params={"coleccion": "tareas", "desde": 0, "con": "filas"}).json()
        self.assertTrue(r["todo"])
        self.assertIsNone(r["filas"])

    def test_un_numero_del_futuro_pide_todo_una_vez(self):
        """El nodo se reinició sin su archivo, y la página trae el 812 de antes."""
        cambios.anotar(self.config, "tareas", "tarea:T1", "crear")
        r = self.c.get("/cambios", params={"coleccion": "tareas", "desde": 812, "serie": "vieja", "con": "filas"}).json()
        self.assertTrue(r["todo"])
        self.assertTrue(r["motivo"])
        # desde lo que contestó, ya no
        r = self.c.get("/cambios", params={"coleccion": "tareas", "desde": r["hasta"], "serie": r["serie"], "con": "filas"}).json()
        self.assertEqual((r["todo"], r["cambios"]), (False, []))

    def test_lo_de_otra_maquina_por_su_nombre(self):
        cambios.recibir(self.config, "puerto", "tareas", "abc", [{"n": 1, "direccion": "tarea:T1", "quien": "hilo:Faro"}])
        r = self.c.get("/cambios", params={"coleccion": "tareas", "maquina": "puerto", "desde": 0}).json()
        self.assertEqual([c["quien"] for c in r["cambios"]], ["hilo:Faro"])
        self.assertEqual(self.c.get("/cambios").json()["numeros"], {"tareas@puerto": {"n": 1, "serie": "abc"}})

    def test_lo_que_no_se_entiende(self):
        for params in ({"coleccion": "../x"}, {"coleccion": "tareas", "maquina": "../x"}, {"coleccion": "tareas", "desde": -1},
                       {"coleccion": "hilos", "con": "filas"}):
            with self.subTest(params):
                self.assertEqual(self.c.get("/cambios", params=params).status_code, 422)

    def test_la_cabecera_dice_los_numeros_de_antes_de_leer(self):
        """Lo leído trae al menos eso: si algo cambia mientras se lee, se vuelve a pedir, y no se pierde."""
        cambios.anotar(self.config, "tareas", "tarea:T1", "crear")
        real = api.servicio_hoy.hoy

        def hoy(*a, **k):
            r = real(*a, **k)
            cambios.anotar(self.config, "tareas", "tarea:T2", "crear")
            return r

        with mock.patch.object(api.servicio_hoy, "hoy", hoy):
            self.assertTrue(numeros_de(self.c.get("/hoy"))["tareas"].startswith("1:"))
        self.assertNotIn(api.CABECERA, self.c.get("/config").headers)

    def test_los_agentes_dicen_sus_numeros_y_leen_los_encargos_una_vez(self):
        """La pantalla de agentes sigue `agentes` y `encargos`: los números van en su lectura, que no abre el archivo de cada
        encargo una vez por agente."""
        from telar import agentes, encargo

        ruta = self.raiz.parent / "config.toml"
        for nombre in ("Huerta", "Archivo"):
            agentes.crear(self.config, ruta, nombre)
            self.config = mod_config.cargar(ruta)
        for i, para in enumerate(("Huerta", "Archivo", "Huerta", "Un hilo cualquiera")):
            encargo.recibir(self.config, {"encargo": f"e-0000000{i}", "texto": f"encargo {i}", "hilo": para, "creado": f"2026-12-0{i + 1}"})
        with mock.patch.object(encargo, "lista", wraps=encargo.lista) as lista:
            r = self.c.get("/agentes")
        self.assertEqual(lista.call_count, 1)
        self.assertEqual({x["agente"]["nombre"]: [e["id"] for e in x["encargos"]] for x in r.json()["agentes"]},
                         {"Huerta": ["e-00000002", "e-00000000"], "Archivo": ["e-00000001"], "Vigía": []})
        self.assertEqual({c: v.split(":")[0] for c, v in numeros_de(r).items() if c in ("agentes", "encargos")},
                         {"agentes": "2", "encargos": "4"})

    def test_proyectos_solo_los_que_se_piden_iguales_a_los_de_la_lista(self):
        todo = self.c.get("/proyectos")
        self.assertIn(api.CABECERA, todo.headers)
        filas = {p["direccion"]: p for p in todo.json()["proyectos"]}
        una, otra, *_ = filas
        r = self.c.get("/proyectos", params={"solo": [una, "proyecto:no/hay"]}).json()
        self.assertEqual(r["proyectos"], [filas[una]], "la que no hay, no viene")
        self.assertEqual(r["programas"], todo.json()["programas"])
        for arquetipo, campos in r["campos"].items():
            self.assertEqual(campos, todo.json()["campos"][arquetipo])
        self.assertEqual(len(self.c.get("/proyectos", params={"solo": [una, otra]}).json()["proyectos"]), 2)
        self.assertEqual(self.c.get("/proyectos", params={"solo": "nada"}).status_code, 422)


class LoQueNadieEscribe(Prueba):
    """telar.vigilancia: una ventana que se cierra sola, una máquina que se fue."""

    def setUp(self):
        super().setUp()
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.config = mod_config.Config(raiz=Path(t.name), estado=Path(t.name) / "estado")
        self.ctx = Contexto(self.config)

    def mirar(self, vigia, hilos, maquinas=None):
        with mock.patch.object(vigilancia, "_hilos", return_value=hilos), \
                mock.patch.object(vigilancia, "_maquinas", return_value=maquinas or {}):
            vigia.revisar(self.ctx)

    def test_la_primera_mirada_es_la_base_y_despues_numera_lo_distinto(self):
        v = vigilancia.Vigia()
        self.mirar(v, {"Faro": (True, True), "Molino": (True, False)}, {"puerto": (True, True)})
        self.mirar(v, {"Faro": (True, True), "Molino": (True, False)}, {"puerto": (True, True)})
        self.assertEqual(cambios.numeros(self.config), {})
        self.mirar(v, {"Faro": (True, True), "Molino": (False, False)}, {"puerto": (False, True)})
        self.assertEqual([c["direccion"] for c in cambios.ultimos(self.config, "hilos")], ["hilo:Molino"])
        self.assertEqual([(c["direccion"], c["quien"]) for c in cambios.ultimos(self.config, "espejos")],
                         [("maquina:puerto", "telar")])

    def test_sin_ver_a_tmux_nadie_murio(self):
        v = vigilancia.Vigia()
        self.mirar(v, {"Faro": (True, True)})
        self.mirar(v, None)
        self.mirar(v, {"Faro": (True, True)})
        self.assertEqual(cambios.numeros(self.config), {})

    def test_la_sesion_que_aparece_o_se_deja_de_ver(self):
        from telar.mux.base import Ciego

        def tejido(viva, *nombres):
            return SimpleNamespace(viva=viva, vivo=lambda h: True, hilos=[SimpleNamespace(nombre=n, activo=False) for n in nombres])

        v = vigilancia.Vigia()
        with mock.patch.object(vigilancia, "_maquinas", return_value={}), \
                mock.patch("telar.ordenes._comun.exigir_vista") as ver, \
                mock.patch("telar.ordenes._comun.tejer", return_value=tejido(False)) as tejer:
            v.revisar(self.ctx)
            tejer.return_value = tejido(True, "Faro")
            v.revisar(self.ctx)
            self.assertEqual({c["direccion"] for c in cambios.ultimos(self.config, "hilos")}, {"", "hilo:Faro"})
            # dejar de verla es un cambio; que Faro muriera no se sabe
            ver.side_effect = Ciego("sin permiso")
            v.revisar(self.ctx)
            v.revisar(self.ctx)
            self.assertEqual(cambios.numeros(self.config)["hilos"].n, 3)
            ver.side_effect = None
            v.revisar(self.ctx)
        self.assertEqual([c["direccion"] for c in cambios.ultimos(self.config, "hilos")][2:], ["", ""])

    def test_una_foto_que_envejece_se_nota(self):
        from telar import espejo

        recibido = datetime.now().timestamp()
        carpeta = espejo.carpeta(self.config)
        carpeta.mkdir(parents=True)
        foto = {"version": espejo.VERSION, "maquina": "puerto", "hilos": [], "recibido": recibido}
        (carpeta / "puerto.json").write_text(__import__("json").dumps(foto), encoding="utf-8")
        with mock.patch("telar.bus.hay_bus", return_value=True), mock.patch("telar.bus.maquina", return_value="faro"):
            antes = vigilancia._maquinas(self.config)
            with mock.patch("time.time", return_value=recibido + espejo.VIGENTE + 5):
                despues = vigilancia._maquinas(self.config)
        self.assertEqual((antes["puerto"][0], despues["puerto"][0]), (True, False))


class LosDocumentos(Prueba):
    """telar.vigilancia: el documento de una unidad que cambió sin que telar lo escribiera."""

    def setUp(self):
        super().setUp()
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.raiz = Path(t.name) / "raiz"
        for n in range(5):
            self.escribir(f"u{n}", "# Uno\n")
        self.ctx = Contexto(mod_config.Config(raiz=self.raiz, estado=Path(t.name) / "estado"))
        self.vigia = vigilancia.Vigia()
        self.mirar()

    def escribir(self, unidad: str, texto: str) -> Path:
        doc = self.raiz / unidad / "README.md"
        doc.parent.mkdir(parents=True, exist_ok=True)
        doc.write_text(texto, encoding="utf-8")
        return doc

    def mirar(self, **como):
        """Una mirada, y lo que numeró: [(dirección, qué, quién)]."""
        n = cambios.ultimo(self.ctx.config, "proyectos").n
        self.vigia._revisar_documentos(self.ctx, **como)
        return [(c["direccion"], c["que"], c["quien"]) for c in cambios.desde(self.ctx.config, "proyectos", n).cambios]

    def test_solo_el_que_cambio_y_una_vez(self):
        self.assertEqual(self.mirar(), [], "la primera mirada es la base")
        self.escribir("u1", "# Uno, de otra forma\n")
        self.assertEqual(self.mirar(), [("proyecto:u1", "documento", "telar")])
        self.assertEqual(self.mirar(), [])

    def test_una_tanda_sale_en_una_pasada(self):
        for n in range(4):
            self.escribir(f"u{n}", "# Lo que trajo un pull\n")
        with mock.patch.object(cambios, "anotar_varios", wraps=cambios.anotar_varios) as anotar:
            self.assertEqual(len(self.mirar()), 4)
        self.assertEqual(anotar.call_count, 1)

    def test_una_nueva_y_una_que_se_fue(self):
        self.escribir("nueva", "# Nueva\n")
        self.assertEqual(self.mirar(), [("proyecto:nueva", "documento", "telar")])
        shutil.rmtree(self.raiz / "u2")
        self.assertEqual(self.mirar(), [("proyecto:u2", "documento", "telar")])
        self.assertEqual(self.mirar(), [])

    def test_el_que_no_se_pudo_leer_no_concluye_nada(self):
        doc = self.raiz / "u3" / "README.md"
        real = Path.stat

        def stat(ruta, **k):
            if ruta == doc:
                raise PermissionError(13, "no")
            return real(ruta, **k)

        with mock.patch.object(Path, "stat", stat):
            self.assertEqual(self.mirar(), [])
        self.assertEqual(self.mirar(), [])

    def test_lo_que_escribio_telar_no_se_numera_dos_veces(self):
        self.escribir("u1", "# Un campo\n")
        cambios.anotar(self.ctx.config, "proyectos", "proyecto:u1", "estado")
        self.assertEqual(self.mirar(), [])
        # y lo que alguien escribe encima, sí, aunque sea en el mismo segundo
        doc = self.escribir("u1", "# Un campo, y lo de alguien\n")
        luego = doc.stat().st_mtime_ns + 5 * 10**6
        cambios.anotar(self.ctx.config, "proyectos", "proyecto:u2", "estado")
        os.utime(doc, ns=(luego, luego))
        self.assertEqual(self.mirar(), [("proyecto:u1", "documento", "telar")])

    def test_sin_paginas_no_se_mira_y_al_volver_sale_lo_que_cambio(self):
        self.vigia.olvidar()
        self.escribir("u4", "# Mientras no había nadie\n")
        self.assertEqual(self.mirar(), [("proyecto:u4", "documento", "telar")])

    def test_con_otro_perfil_se_empieza_de_nuevo(self):
        self.escribir("u1", "# Otra cosa\n")
        self.assertEqual(self.mirar(otro_perfil=True), [], "eso lo dice `perfiles`, y se relee todo")
        self.escribir("u2", "# Otra cosa\n")
        self.assertEqual(len(self.mirar()), 1)

    def test_no_rehace_la_lista_en_cada_mirada(self):
        with mock.patch("telar.lectura.indice", wraps=__import__("telar.lectura").lectura.indice) as indice:
            for _ in range(vigilancia.LISTAR):
                self.mirar()
            self.assertEqual(indice.call_count, 0)
            self.mirar()
            self.assertEqual(indice.call_count, 1)


if __name__ == "__main__":
    unittest.main()
