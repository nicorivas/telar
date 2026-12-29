"""`telar serve` (telar.api): las rutas son cáscaras de telar.servicios, con el mismo contrato que la CLI."""

from __future__ import annotations

import io
import json
import os
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

try:
    from fastapi.testclient import TestClient

    from telar import api
    from telar.servicios import hoy as servicio
except ImportError:  # sin el extra «serve»
    api = None


def un_dia(**extra):
    return servicio.Hoy(ahora="2026-10-19T09:00:00", dia="lunes", fecha="2026-10-19", semana=43, local=False,
                        agenda=[servicio.Fila(texto="Comité", cuando="2026-10-19T09:30:00", clase="evento", lugar="sala 3")],
                        atencion=[], pendientes=[servicio.Fila(texto="T84 · medir", ref="T84")],
                        tiempo=servicio.Tiempo(), proveedores=servicio.Proveedores(declarados=["calendario"]), **extra)


@unittest.skipIf(api is None, "sin fastapi")
class LaApi(Prueba):
    """Cada prueba apaga la tarea de fondo (`_refrescar`): pediría el día de verdad."""

    def test_hoy_devuelve_lo_que_da_el_servicio_con_sus_campos_propios(self):
        with mock.patch.object(api.servicio_hoy, "hoy", return_value=un_dia()) as hoy, mock.patch.object(api, "_refrescar", mock.AsyncMock()):
            r = TestClient(api.app).get("/hoy", params={"dia": "2026-10-19", "local": "true"})
        self.assertEqual(r.status_code, 200)
        d = r.json()
        self.assertEqual(d["agenda"][0]["lugar"], "sala 3")      # lo que agrega el proveedor viaja
        self.assertNotIn("hecho", d["pendientes"][0])              # lo que el servicio no puso, no aparece
        self.assertEqual(hoy.call_args.kwargs, {"dia": __import__("datetime").date(2026, 10, 19), "local": True})

    def test_un_dia_mal_escrito_es_un_422_sin_llamar_al_servicio(self):
        with mock.patch.object(api.servicio_hoy, "hoy") as hoy, mock.patch.object(api, "_refrescar", mock.AsyncMock()):
            r = TestClient(api.app).get("/hoy", params={"dia": "ayer"})
        self.assertEqual(r.status_code, 422)
        hoy.assert_not_called()

    def test_la_cli_y_la_api_dicen_lo_mismo(self):
        from telar.ordenes import hoy as orden

        with mock.patch.object(servicio, "hoy", return_value=un_dia()), mock.patch.object(api, "_refrescar", mock.AsyncMock()):
            salida = io.StringIO()
            with redirect_stdout(salida):
                orden.main(["--json"], SimpleNamespace())
            de_la_api = TestClient(api.app).get("/hoy").json()
        self.assertEqual(json.loads(salida.getvalue()), de_la_api)

    def test_la_configuracion_se_relee_cuando_cambia(self):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = Path(tmp) / "config.toml"
            ruta.write_text('sesion = "una"\n')
            with mock.patch.dict(os.environ, {"TELAR_CONFIG": str(ruta)}):
                ctx = api._Contexto()
                self.assertEqual(ctx().config.sesion, "una")
                ruta.write_text('sesion = "otra"\n')
                os.utime(ruta, (1, 1))  # otra marca de tiempo, aunque el reloj no haya avanzado
                self.assertEqual(ctx().config.sesion, "otra")


@unittest.skipIf(api is None, "sin fastapi")
class HilosYConfig(Prueba):
    """`/hilos` y `/config`: lo mismo que la CLI, con los parámetros validados."""

    def setUp(self):
        super().setUp()
        p = mock.patch.object(api, "_refrescar", mock.AsyncMock())
        p.start()
        self.addCleanup(p.stop)

    def test_hilos_pasa_sus_parametros_y_rechaza_un_orden_que_no_existe(self):
        from telar.servicios import hilos as sh

        vacio = sh.Hilos(sesion="s", viva=True, raiz="/r", multiplexor="tmux", orden="mux", hilos=[])
        with mock.patch.object(api.servicio_hilos, "hilos", return_value=vacio) as h:
            r = TestClient(api.app).get("/hilos", params={"ficha": "false", "red": "true"})
            self.assertEqual(r.status_code, 200)
            self.assertEqual(h.call_args.kwargs, {"vivos": False, "red": True, "con_ficha": False, "orden": ""})
            self.assertEqual(TestClient(api.app).get("/hilos", params={"orden": "al-azar"}).status_code, 422)

    def test_la_cli_y_la_api_dicen_lo_mismo_de_los_hilos(self):
        from telar.ordenes import hilos as orden
        from telar.servicios import hilos as sh

        uno = sh.Hilos(sesion="s", viva=True, raiz="/r", multiplexor="tmux", orden="mux",
                       hilos=[sh.Hilo(id="@1", nombre="Faro", vivo=True, relativa="faro", extra_de_alguien=1)])
        with mock.patch.object(sh, "hilos", return_value=uno):
            salida = io.StringIO()
            with redirect_stdout(salida):
                orden.main(["--json"], SimpleNamespace())
            self.assertEqual(json.loads(salida.getvalue()), TestClient(api.app).get("/hilos").json())

    def test_config_es_la_de_la_cli(self):
        from telar.ordenes import config as orden
        from telar.servicios import config as sc

        r = sc.ConfigResuelta(multiplexor="tmux", sesion="s", raiz="/r", estado="/e", persona="ana")
        with mock.patch.object(sc, "resuelta", return_value=r):
            salida = io.StringIO()
            with redirect_stdout(salida):
                orden.main(["--json"], SimpleNamespace(config=SimpleNamespace(origen=None)))
            self.assertEqual(json.loads(salida.getvalue()), TestClient(api.app).get("/config").json())


@unittest.skipIf(api is None, "sin fastapi")
class EspejosProyectosPendientes(Prueba):
    """`/espejos`, `/proyectos` y `/pendientes`: el mismo JSON que la CLI, campos extra incluidos."""

    def setUp(self):
        super().setUp()
        p = mock.patch.object(api, "_refrescar", mock.AsyncMock())
        p.start()
        self.addCleanup(p.stop)

    def igual(self, mod, fn, valor, argv, ruta, orden_mod):
        with mock.patch.object(mod, fn, return_value=valor):
            salida = io.StringIO()
            with redirect_stdout(salida):
                orden_mod.main(argv, SimpleNamespace(config=SimpleNamespace()))
            self.assertEqual(json.loads(salida.getvalue()), TestClient(api.app).get(ruta).json())

    def test_los_tres_dicen_lo_mismo_por_la_cli_y_la_api(self):
        from telar.ordenes import espejo, pendientes, proyectos
        from telar.servicios import espejos as se
        from telar.servicios import pendientes as sp
        from telar.servicios import proyectos as spr

        self.igual(se, "ver", se.Espejos(espejos=[{"nombre": "laptop", "en_linea": True, "edad": 3, "hilos": [{"nombre": "x"}],
                                                   "sesion": "s"}], vigente=120), ["ver", "--json"], "/espejos", espejo)
        self.igual(spr, "lista", spr.Proyectos(raiz="/r", proyectos=[{"ruta": "a/b", "nombre": "B", "hilo": "", "vivo": False}]),
                   ["--json"], "/proyectos", proyectos)
        self.igual(sp, "pendientes", sp.Pendientes(dia="2026-10-19", raiz="/r", pendientes=[{"ref": "a#1", "hilo": "",
                   "cuando": None, "en_curso": False}]), ["--json"], "/pendientes", pendientes)

    def test_pendientes_pasa_sus_parametros(self):
        from telar.servicios import pendientes as sp

        with mock.patch.object(sp, "pendientes", return_value=sp.Pendientes(dia="d", raiz="/r")) as p:
            TestClient(api.app).get("/pendientes", params={"repo": "true", "limite": 3, "mundo": ["trabajo", "sin-clasificar"]})
        self.assertEqual(p.call_args.kwargs, {"repo": True, "hechos": False, "proveedores": False, "hilo": "", "limite": 3,
                                              "mundos": ("trabajo", "sin-clasificar"), "fuera_de_formato": False,
                                              "sin_marca": False})
        # las casillas fuera de formato y las que heredan su responsable, también por la API
        with mock.patch.object(sp, "pendientes", return_value=sp.Pendientes(dia="d", raiz="/r")) as p:
            TestClient(api.app).get("/pendientes", params={"fuera_de_formato": "true", "sin_marca": "true"})
        self.assertTrue(p.call_args.kwargs["fuera_de_formato"] and p.call_args.kwargs["sin_marca"])


@unittest.skipIf(api is None, "sin fastapi")
class PaginasFichaNotas(Prueba):
    """`/secciones`, `/apps`, `/ficha` y `/notas`: lo de la CLI, con los errores como códigos."""

    def setUp(self):
        super().setUp()
        p = mock.patch.object(api, "_refrescar", mock.AsyncMock())
        p.start()
        self.addCleanup(p.stop)
        from telar.config import App, Config
        cfg = Config(raiz=Path("/r"), estado=Path("/e"), apps=(App(clave="vivero", nombre="Vivero", pagina=("/no/existe",)),))
        api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=cfg)
        self.addCleanup(api.app.dependency_overrides.clear)
        self.c = TestClient(api.app)

    def test_lo_que_no_existe_es_404_y_una_pagina_rota_502(self):
        self.assertEqual(self.c.get("/secciones/correo").status_code, 404)
        self.assertEqual(self.c.get("/apps/otra").status_code, 404)
        self.assertEqual(self.c.get("/apps/vivero").status_code, 502)
        self.assertEqual(self.c.get("/apps").json(), {"apps": [{"clave": "vivero", "nombre": "Vivero", "descripcion": "", "fuente": "pagina"}]})

    def test_una_pagina_sale_como_vino(self):
        from telar.servicios import Pagina
        from telar.servicios import paginas
        p = Pagina(titulo="Vivero", bloques=[{"titulo": "x", "items": []}], extra_de_alguien=1)
        with mock.patch.object(paginas, "app", return_value=p):
            self.assertEqual(self.c.get("/apps/vivero").json(), {"titulo": "Vivero", "bloques": [{"titulo": "x", "items": []}], "extra_de_alguien": 1})

    def test_notas_pasa_el_dia(self):
        from telar.servicios import notas
        with mock.patch.object(notas, "notas", return_value=notas.Notas(ok=True, dia="2026-10-19", eventos={})) as n:
            self.assertEqual(self.c.get("/notas", params={"dia": "2026-10-19"}).json(), {"ok": True, "dia": "2026-10-19", "eventos": {}})
        self.assertEqual(n.call_args[0][1], "2026-10-19")


@unittest.skipIf(api is None, "sin fastapi")
class LoQueEscribe(Prueba):
    """`POST /mensajes`, `/mensajes/{id}/soltar`, `/notas` y `PUT /config/pestanas`: lo mismo que la CLI."""

    def setUp(self):
        super().setUp()
        p = mock.patch.object(api, "_refrescar", mock.AsyncMock())
        p.start()
        self.addCleanup(p.stop)
        self.c = TestClient(api.app)

    def test_un_mensaje_va_con_quien_lo_manda_y_sin_texto_no(self):
        from telar.ordenes import mensaje
        enviado = {"id": "m1", "para": "Secretaría", "estado": "enviado"}
        with mock.patch.object(mensaje, "enviar", return_value=enviado) as env:
            r = self.c.post("/mensajes", json={"para": "Secretaría", "texto": "hola", "tipo": "persona", "de": "el panel"})
        self.assertEqual(r.json(), enviado)
        self.assertEqual(env.call_args.kwargs, {"tipo": "persona", "de": "el panel"})
        self.assertEqual(self.c.post("/mensajes", json={"para": "Secretaría", "texto": " "}).status_code, 422)

    def test_soltar_uno_que_no_esta_es_404_y_el_bus_caido_502(self):
        from telar import bus as mod_bus
        from telar.ordenes import mensaje
        with mock.patch.object(mensaje, "soltar", side_effect=mod_bus.ErrorDeBus("no hay un mensaje retenido con id x")):
            self.assertEqual(self.c.post("/mensajes/x/soltar").status_code, 404)
        with mock.patch.object(mensaje, "soltar", side_effect=mod_bus.ErrorDeBus("el bus no responde")):
            self.assertEqual(self.c.post("/mensajes/x/soltar").status_code, 502)

    def test_una_nota_y_las_pestanas(self):
        from telar import notas
        with mock.patch.object(notas, "agregar", return_value={"ok": True, "dia": "2026-10-19"}) as ag:
            r = self.c.post("/notas", json={"evento": "e1", "texto": "llevar el deck", "de": "Ana", "dia": "2026-10-19"})
        self.assertEqual(r.json(), {"ok": True, "dia": "2026-10-19"})
        self.assertEqual(ag.call_args.args[1:], ("2026-10-19", "e1", "llevar el deck"))
        with tempfile.TemporaryDirectory() as d:
            cfg = Path(d) / "config.toml"
            cfg.write_text("[dashboard]\norden = [\"hoy\"]\n", encoding="utf-8")
            api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=SimpleNamespace(origen=cfg))
            self.addCleanup(api.app.dependency_overrides.clear)
            r = self.c.put("/config/pestanas", json={"valor": "plan,hoy,-correo"})
            self.assertEqual(r.json()["dashboard"], {"orden": ["plan", "hoy", "correo"], "ocultas": ["correo"]})
            self.assertIn('"plan"', cfg.read_text())


@unittest.skipIf(api is None, "sin fastapi")
class AjustesCompartirLeer(Prueba):
    """`PUT /config/{ajuste}`, `/compartir` y `/hilos/leer`: lo de la CLI, con los errores como códigos."""

    def setUp(self):
        super().setUp()
        p = mock.patch.object(api, "_refrescar", mock.AsyncMock())
        p.start()
        self.addCleanup(p.stop)
        self.dir = Path(tempfile.mkdtemp())
        (self.dir / "proyectos").mkdir()
        self.cfg = self.dir / "config.toml"
        self.cfg.write_text("[agente]\nnombre = \"claude-code\"\n", encoding="utf-8")
        api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=SimpleNamespace(origen=self.cfg, raiz=self.dir))
        self.addCleanup(api.app.dependency_overrides.clear)
        self.c = TestClient(api.app)

    def test_los_ajustes_se_escriben_y_lo_que_no_calza_no(self):
        self.assertEqual(self.c.put("/config/directorios", json={"valor": "proyectos"}).json()["archivo"], str(self.cfg))
        self.assertIn('directorios = ["proyectos"]', self.cfg.read_text())
        self.assertEqual(self.c.put("/config/directorios", json={"valor": "no-hay"}).status_code, 422)
        self.assertEqual(self.c.put("/config/reunion", json={"valor": "/preparar {titulo}"}).json()["reunion"], "/preparar {titulo}")
        self.assertIn("/preparar-reunion", self.c.put("/config/reunion", json={"valor": ""}).json()["reunion"])
        self.assertEqual(self.c.put("/config/calendario", json={"valor": ""}).status_code, 422)
        self.assertEqual(self.c.put("/config/volar", json={"valor": "x"}).status_code, 404)

    def test_compartir_dice_lo_mismo_que_la_cli_aunque_no_salga(self):
        r = self.c.post("/compartir", json={"a": "", "texto": "x"})
        self.assertEqual(r.status_code, 200)
        self.assertFalse(r.json()["ok"])
        self.assertIn("¿a dónde?", r.json()["error"])

    def test_leer_un_hilo_que_no_existe_es_404(self):
        from telar.servicios import historias
        with mock.patch.object(historias, "leer", side_effect=api.ErrorDeServicio("no hay un hilo «x»", 404)):
            self.assertEqual(self.c.get("/hilos/leer", params={"hilo": "x"}).status_code, 404)


class CuentaDeGws(Prueba):
    """La cuenta de gws se pregunta una vez y vale 10 minutos: la pregunta puede tardar."""

    def test_la_segunda_vez_no_se_pregunta(self):
        from telar.servicios import config as sc

        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict(os.environ, {"XDG_CACHE_HOME": tmp}), \
                mock.patch.object(sc, "_preguntar_gws", return_value=("yo@ejemplo.org", True)) as preguntar:
            self.assertEqual(sc._cuenta_gws("gws"), ("yo@ejemplo.org", True))
            self.assertEqual(sc._cuenta_gws("gws"), ("yo@ejemplo.org", True))
            self.assertEqual(preguntar.call_count, 1)
            self.assertEqual(sc._cuenta_gws("otro-gws"), ("yo@ejemplo.org", True))  # otro programa: se pregunta
            self.assertEqual(preguntar.call_count, 2)


@unittest.skipIf(api is None, "sin fastapi")
class TareasBloquesResultados(Prueba):
    """Las rutas de tareas, bloques y resultados: cáscaras de sus servicios, y los errores con su código."""

    def setUp(self):
        super().setUp()
        p = mock.patch.object(api, "_refrescar", mock.AsyncMock())
        p.start()
        self.addCleanup(p.stop)
        self.c = TestClient(api.app)

    def test_la_ficha_y_sus_acciones_por_la_direccion_de_la_tarea(self):
        """`/objetos/tarea:<id>/ficha` y su acción `ficha`: lo que daban `/tareas/<id>` y `/tareas/<id>/accion`, que
        quedan como alias y dicen en una cabecera qué los reemplaza."""
        from telar.servicios import Pagina
        from telar.servicios import tareas as st

        with mock.patch.object(api.servicio_tareas, "ficha", return_value=Pagina(titulo="T7 · algo")) as ficha:
            r = self.c.get("/objetos/tarea:T7/ficha")
            rara = self.c.get("/objetos/tarea:2026-10-05%2520lectura·rara/ficha", params={"proveedor": "lecturas"})
            antes = self.c.get("/tareas/2026-10-05 lectura·rara", params={"proveedor": "lecturas"})
        self.assertEqual((r.json(), api.ALIAS in r.headers), ({"titulo": "T7 · algo"}, False))
        self.assertEqual(rara.json(), antes.json())
        self.assertIn("/objetos/tarea:", antes.headers[api.ALIAS])
        self.assertEqual([c.args[1:] for c in ficha.call_args_list],
                         [("T7", "tareas"), *[("2026-10-05 lectura·rara", "lecturas")] * 2])
        with mock.patch.object(api.servicio_tareas, "accion", return_value=st.AccionHecha(tipo="comando", hecho="✓ hecha")) as accion:
            r = self.c.post("/objetos/tarea:T7/acciones/ficha",
                            json={"params": {"rol": "hecha", "texto": "sigue viva", "proveedor": "lecturas"}, "version": "abc"})
            self.assertEqual(self.c.post("/objetos/tarea:T7/acciones/ficha", json={"params": {"accion": "dos"}}).status_code, 422)
        self.assertEqual((r.json()["accion"], r.json()["resultado"]["hecho"]), ("ficha", "✓ hecha"))
        self.assertEqual(accion.call_args.args[1:], ("T7", "lecturas"))
        self.assertEqual(accion.call_args.kwargs, {"n": None, "rol": "hecha", "texto": "sigue viva", "version": "abc",
                                                   "hilo": "", "conexiones": None})

    def test_un_error_del_servicio_es_su_codigo_con_el_mensaje_de_la_cli(self):
        from telar.servicios import ErrorDeServicio

        with mock.patch.object(api.servicio_tareas, "ficha", side_effect=ErrorDeServicio("no hay proveedor activo «x»", 404)):
            r = self.c.get("/tareas/T7", params={"proveedor": "x"})
        self.assertEqual((r.status_code, r.json()), (404, {"detail": "no hay proveedor activo «x»"}))

    def test_un_id_con_lo_que_sea_llega_entero(self):
        from telar.servicios import Pagina

        with mock.patch.object(api.servicio_tareas, "ficha", return_value=Pagina(titulo="x")) as ficha:
            self.c.get("/tareas/2026-10-05 lectura·rara", params={"proveedor": "lecturas"})
        self.assertEqual(ficha.call_args[0][1:], ("2026-10-05 lectura·rara", "lecturas"))

    def test_una_accion_llega_con_su_rol_o_su_numero_y_su_texto(self):
        from telar.servicios import tareas as st

        hecha = st.AccionHecha(tipo="comando", hecho="✓ hecha")
        with mock.patch.object(api.servicio_tareas, "accion", return_value=hecha) as accion:
            r = self.c.post("/tareas/T7/accion", json={"rol": "hecha"})
            self.c.post("/tareas/T7/accion", json={"n": 2, "texto": "sigue viva", "proveedor": "tareas"})
            self.c.post("/tareas/T7/accion", json={"n": 3, "conexiones": [{"nota": "a.md", "tipo": "informa", "porque": "x"}]})
        self.assertEqual(r.json()["hecho"], "✓ hecha")
        self.assertEqual(accion.call_args_list[0].kwargs, {"n": None, "rol": "hecha", "texto": "", "version": None, "hilo": "", "conexiones": None})
        self.assertEqual(accion.call_args_list[1].kwargs, {"n": 2, "rol": "", "texto": "sigue viva", "version": None, "hilo": "", "conexiones": None})
        # las relaciones elegidas para `{conexiones}` (la ficha de una lectura) llegan tal cual
        self.assertEqual(accion.call_args_list[2].kwargs["conexiones"], [{"nota": "a.md", "tipo": "informa", "porque": "x"}])

    def test_una_instruccion_llega_entera_con_el_nombre_de_su_hilo_nuevo(self):
        from telar.servicios import actuar as sa

        hecho = sa.Actuado(destino="✉ el informe", como="abierto", prompt="/correo 1a")
        with mock.patch.object(api.servicio_actuar, "actuar", return_value=hecho) as actuar:
            r = self.c.post("/actuar", json={"nuevo": True, "nota": "/correo 1a", "nombre": "✉ el informe"})
        self.assertEqual(r.json(), {"destino": "✉ el informe", "como": "abierto", "prompt": "/correo 1a", "maquina": "", "aviso": ""})
        self.assertEqual(actuar.call_args.args[1], "")
        self.assertEqual(actuar.call_args.kwargs, {"a": "", "nuevo": True, "skill": "", "nota": "/correo 1a", "escribir": False,
                                                   "fila": None, "nombre": "✉ el informe", "contexto": None})

    def test_una_instruccion_con_un_contexto_libre_lo_lleva_entero(self):
        from telar.servicios import actuar as sa

        texto = "\n".join(f"mensaje {i}" for i in range(80))
        hecho = sa.Actuado(destino="Vigía", como="encargado", prompt="…")
        with mock.patch.object(api.servicio_actuar, "actuar", return_value=hecho) as actuar:
            r = self.c.post("/actuar", json={"a": "Vigía", "contexto": {"texto": texto, "titulo": "Chat", "origen": "la pestaña «chats»"}})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(actuar.call_args.kwargs["contexto"], sa.ContextoLibre(texto=texto, titulo="Chat", origen="la pestaña «chats»"))
        # sin texto, el contexto no es tal: 422
        self.assertEqual(self.c.post("/actuar", json={"a": "Vigía", "contexto": {"titulo": "Chat"}}).status_code, 422)

    def test_la_cli_y_la_api_dan_la_misma_pagina_de_un_bloque(self):
        from telar.ordenes import bloque as orden
        from telar.servicios import Pagina
        from telar.servicios import bloques as sb

        pagina = Pagina(titulo="correo", bloques=[{"titulo": "hoy", "items": [{"texto": "hola", "id": "1a"}]}], extra=True)
        with mock.patch.object(sb, "pagina", return_value=pagina):
            salida = io.StringIO()
            with redirect_stdout(salida):
                orden.main(["correo", "--json"], SimpleNamespace(config=SimpleNamespace(bloques=())))
            self.assertEqual(json.loads(salida.getvalue()), self.c.get("/bloques/correo").json())

    def test_un_comentario_va_al_servicio_con_su_dia(self):
        from telar.servicios import resultados as sr

        with mock.patch.object(api.servicio_resultados, "comentar", return_value=sr.Comentario(ok=True, abrio="✎ plan")) as comentar:
            r = self.c.post("/resultados/plan/comentario", json={"dia": "2026-10-19", "texto": "falta algo"})
        self.assertEqual(r.json(), {"ok": True, "abrio": "✎ plan"})
        self.assertEqual(comentar.call_args[0][1:], ("plan", "2026-10-19", "falta algo"))


@unittest.skipIf(api is None, "sin fastapi")
class TiposTarea(Prueba):
    """`/tipos/tarea`: las tareas desde el índice, y las acciones con su versión."""

    def setUp(self):
        super().setUp()
        p = mock.patch.object(api, "_refrescar", mock.AsyncMock())
        p.start()
        self.addCleanup(p.stop)
        import shutil
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        (self.dir / "T1.md").write_text("---\ntitulo: Una\nestado: activa\narea: trabajo\n---\n", encoding="utf-8")
        (self.dir / "T2.md").write_text("---\ntitulo: Otra\nestado: hecha\ncerrada: 2026-10-01\n---\n", encoding="utf-8")
        from telar.config import Config, Tipo
        cfg = Config(raiz=self.dir, estado=self.dir / "estado", tipos=(Tipo(clave="tarea", carpeta=str(self.dir)),))
        api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=cfg)
        self.addCleanup(api.app.dependency_overrides.clear)
        from telar.servicios import tipos as servicio_tipos
        sube = mock.patch.object(servicio_tipos, "subir")
        self.subir = sube.start()
        self.addCleanup(sube.stop)
        self.c = TestClient(api.app)

    def test_lista_las_abiertas_con_su_version(self):
        r = self.c.get("/tipos/tarea").json()
        self.assertEqual([t["id"] for t in r["tareas"]], ["T1"])
        self.assertEqual(len(r["tareas"][0]["version"]), 16)
        self.assertEqual(len(self.c.get("/tipos/tarea", params={"abiertas": "false"}).json()["tareas"]), 2)

    def test_una_accion_con_la_version_leida_escribe_y_devuelve_la_nueva(self):
        v = self.c.get("/tipos/tarea/T1").json()["version"]
        r = self.c.post("/tipos/tarea/T1/completar", json={"version": v, "params": {"nota": "listo"}})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["estado"], "hecha")
        self.assertNotEqual(r.json()["version"], v)
        self.assertIn("estado: hecha", (self.dir / "T1.md").read_text())

    def test_con_una_version_vieja_409_y_la_de_ahora(self):
        v = self.c.get("/tipos/tarea/T1").json()["version"]
        (self.dir / "T1.md").write_text("---\ntitulo: Una, editada a mano\nestado: activa\n---\n", encoding="utf-8")
        r = self.c.post("/tipos/tarea/T1/completar", json={"version": v})
        self.assertEqual(r.status_code, 409)
        self.assertNotEqual(r.json()["version"], v)
        self.assertIn("estado: activa", (self.dir / "T1.md").read_text())

    def test_lo_mismo_por_su_direccion(self):
        """`/objetos/tarea:` hace lo de `/tipos/tarea`, que queda como alias: lo dice en una cabecera."""
        antes = self.c.get("/tipos/tarea")
        self.assertEqual(antes.headers[api.ALIAS], "GET /objetos/tarea:?lugar=archivo")
        r = self.c.get("/objetos/tarea:", params={"lugar": "archivo"})
        self.assertNotIn(api.ALIAS, r.headers)
        self.assertEqual([(o["id"], o["version"]) for o in r.json()["objetos"]],
                         [(t["id"], t["version"]) for t in antes.json()["tareas"]])
        self.assertEqual(len(self.c.get("/objetos/tarea:", params={"lugar": "archivo", "todas": "true"}).json()["objetos"]), 2)
        (self.dir / "T1.md").write_text("---\ntitulo: Una\nestado: activa\n---\nEl porqué.\n", encoding="utf-8")
        for enteras, trae in (("true", True), ("false", False)):
            (una,) = self.c.get("/objetos/tarea:", params={"lugar": "archivo", "enteras": enteras}).json()["objetos"]
            self.assertEqual("El porqué." in una["campos"].get("contexto", ""), trae)
        nueva = self.c.post("/objetos/tarea:/acciones/crear", json={"params": {"titulo": "Llamar a Ana"}}).json()
        self.assertEqual((nueva["direccion"], nueva["objeto"]["titulo"]), ("tarea:T03", "Llamar a Ana"))
        v = nueva["objeto"]["version"]
        vieja = self.c.post("/objetos/tarea:T03/acciones/completar", json={"version": "0" * 16})
        self.assertEqual((vieja.status_code, vieja.json()["version"]), (409, v))
        hecha = self.c.post("/objetos/tarea:T03/acciones/completar", json={"version": v, "params": {"nota": "listo"}}).json()
        self.assertEqual((hecha["objeto"]["estado"], hecha["objeto"]["campos"]["historia"][-1]["texto"]), ("hecha", "hecha: listo"))
        self.assertEqual(self.c.post("/objetos/tarea:T03/acciones/borrar", json={}).json()["resultado"]["borrada"], True)
        self.assertEqual(self.c.post("/objetos/agente:/acciones/crear", json={}).status_code, 404)
        self.assertEqual(self.c.get("/objetos/agente:", params={"mundo": "trabajo"}).status_code, 422)

    def test_crear_le_da_el_numero_que_sigue_y_la_commitea(self):
        r = self.c.post("/tipos/tarea", json={"params": {"titulo": "Llamar a Ana", "prioridad": 1}})
        self.assertEqual(r.status_code, 200)
        self.assertEqual((r.json()["id"], r.json()["prioridad"]), ("T03", 1))
        self.assertIn("titulo: Llamar a Ana", (self.dir / "T03.md").read_text())
        self.assertEqual(self.subir.call_args[0][0], self.dir / "T03.md")
        self.assertEqual(self.c.post("/tipos/tarea", json={"params": {"titulo": ""}}).status_code, 409)
        self.assertEqual(self.c.post("/tipos/tarea", json={"params": {"titulo": "x", "volar": 1}}).status_code, 422)

    def test_borrar_con_version(self):
        v, era = self.c.get("/tipos/tarea/T1").json()["version"], (self.dir / "T1.md").read_text()
        self.assertEqual(self.c.delete("/tipos/tarea/T1", params={"version": "0" * 16}).status_code, 409)
        self.assertEqual(self.c.delete("/tipos/tarea/T1", params={"version": v}).json(), {"id": "T1", "direccion": "tarea:T1", "borrada": True, "contenido": era})
        self.assertFalse((self.dir / "T1.md").exists())

    def test_una_accion_que_no_cambia_nada_no_commitea(self):
        self.c.post("/tipos/tarea/T1/asignar", json={"params": {"persona": ""}})
        self.subir.assert_not_called()
        self.c.post("/tipos/tarea/T1/anotar", json={"params": {"texto": "algo"}})
        self.subir.assert_called_once()

    def test_lo_que_no_se_puede_y_lo_que_no_existe(self):
        self.assertEqual(self.c.post("/tipos/tarea/T2/completar", json={}).status_code, 409)   # ya cerrada
        self.assertEqual(self.c.post("/tipos/tarea/T9/completar", json={}).status_code, 404)
        self.assertEqual(self.c.post("/tipos/tarea/T1/volar", json={}).status_code, 422)
        self.assertEqual(self.c.post("/tipos/tarea/T1/reagendar", json={"params": {"cuando": "mañana"}}).status_code, 422)

@unittest.skipIf(api is None, "sin fastapi")
class LaEntrada(Prueba):
    """`POST /archivos/entrada`: lo que se arrastra a un hilo, subido (multipart) o nombrado por su ruta (JSON)."""

    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.entrada = Path(self.tmp.name) / "entrada"
        config = SimpleNamespace(bus=SimpleNamespace(maquina="laptop", entrada=str(self.entrada)),
                                 puerta=SimpleNamespace(entrada=""),
                                 remotos=[SimpleNamespace(nombre="servidor", destino="ana@servidor")])
        api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=config)
        self.addCleanup(api.app.dependency_overrides.clear)
        self.c = TestClient(api.app)

    def test_subido_queda_en_la_entrada_de_aqui(self):
        r = self.c.post("/archivos/entrada", data={"hilo": "Faro", "maquina": ""},
                        files={"archivo": ("captura de pantalla.png", b"\x89PNG", "image/png")})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json(), {"ruta": str(self.entrada / "captura de pantalla.png"), "maquina": "", "bytes": 4})
        self.assertEqual((self.entrada / "captura de pantalla.png").read_bytes(), b"\x89PNG")
        sin = self.c.post("/archivos/entrada", data={"hilo": "Faro"})
        self.assertEqual(sin.status_code, 422)

    def test_una_ruta_va_a_la_otra_maquina(self):
        from telar.ordenes import imagen

        f = Path(self.tmp.name) / "notas.md"
        f.write_text("# notas")
        with mock.patch.object(imagen, "subir", return_value=("/home/ana/telar-entrada/notas.md", "")) as subir:
            r = self.c.post("/archivos/entrada", json={"hilo": "Faro", "maquina": "servidor", "ruta": str(f)})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["ruta"], "/home/ana/telar-entrada/notas.md")
        self.assertEqual(subir.call_args.args[2], "notas.md")
        self.assertEqual(self.c.post("/archivos/entrada", json={"hilo": "Faro"}).status_code, 422)

    def test_sin_python_multipart_se_dice_y_no_se_cae(self):
        import starlette.requests

        with mock.patch.object(starlette.requests, "parse_options_header", None):
            r = self.c.post("/archivos/entrada", data={"hilo": "Faro"}, files={"archivo": ("a.txt", b"a", "text/plain")})
        self.assertEqual(r.status_code, 501)
        self.assertIn("python-multipart", r.json()["detail"])


@unittest.skipIf(api is None, "sin fastapi")
class LeerSiHay(Prueba):
    """`GET /archivos?si_hay=true`: lo que no está (la memoria de un lienzo que todavía no guarda nada) no es un error."""

    def test_lo_que_no_esta_es_un_204_y_no_un_404(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            (raiz / "memoria.json").write_text("{}")
            api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=SimpleNamespace(raiz=raiz, apps=()))
            self.addCleanup(api.app.dependency_overrides.clear)
            c = TestClient(api.app)
            self.assertEqual(c.get("/archivos", params={"ruta": "falta.json"}).status_code, 404)
            r = c.get("/archivos", params={"ruta": "falta.json", "si_hay": "true"})
            self.assertEqual((r.status_code, r.content), (204, b""))
            r = c.get("/archivos", params={"ruta": "memoria.json", "si_hay": "true"})
            self.assertEqual((r.status_code, r.json()["texto"]), (200, "{}"))
            # lo que no se puede leer (lo secreto) sigue siendo un error
            (raiz / ".env").write_text("CLAVE=x")
            self.assertEqual(c.get("/archivos", params={"ruta": ".env", "si_hay": "true"}).status_code, 403)


@unittest.skipIf(api is None, "sin fastapi")
class VerUnHtml(Prueba):
    def test_un_html_se_entrega_dibujado_y_aislado(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            (raiz / "lamina.html").write_text("<h1>hola</h1>")
            (raiz / "nota.md").write_text("# no")
            api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=SimpleNamespace(raiz=raiz, apps=()))
            self.addCleanup(api.app.dependency_overrides.clear)
            r = TestClient(api.app).get("/archivos/ver", params={"ruta": "lamina.html"})
            # tal cual, con el script de comentar al final (pruebas/test_html_comentarios.py)
            self.assertEqual((r.status_code, r.text[:13]), (200, "<h1>hola</h1>"))
            self.assertTrue(r.headers["content-type"].startswith("text/html"))
            self.assertTrue(r.headers["content-security-policy"].startswith("sandbox"))
            self.assertEqual(TestClient(api.app).get("/archivos/ver", params={"ruta": "nota.md"}).status_code, 415)
