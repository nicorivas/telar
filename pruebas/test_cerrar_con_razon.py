"""Cerrar con razón (docs/contratos.md, «Quién cierra»): un agente dice con qué se sabe, o por qué, por cada camino por el que
se cierra una tarea; a la persona no se le exige; y la que se dedujo queda marcada y se encuentra."""

from __future__ import annotations

import contextlib
import io
import json
import os
import shlex
import sys
import unittest
from datetime import date
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_tareas_de_carpeta import Dos  # noqa: E402

from comun import Prueba  # noqa: E402
from telar import alla, cambios, objetos  # noqa: E402
from telar import bus as mod_bus  # noqa: E402
from telar.servicios import ErrorDeServicio, hoy, pendientes  # noqa: E402
from telar.servicios import tareas as fichas  # noqa: E402
from telar.servicios import tipos as st  # noqa: E402
from telar.tipos import validar  # noqa: E402

try:
    from fastapi.testclient import TestClient

    from telar import api
except ImportError:  # sin el extra «serve»
    api = None

AGENTE = {"TELAR_HILO": "Faro"}


def un_agente():
    """Lo que se hace adentro lo hace el agente de un hilo."""
    return mock.patch.dict(os.environ, AGENTE)


def la_persona():
    return cambios.como("persona")


class QuienCierra(Prueba):
    """Lo que se puede saber de quién lo hace; lo que no, un agente."""

    def es(self, entorno: dict[str, str], *, terminal: bool = False, dicho: str = "") -> bool:
        with mock.patch.dict(os.environ, entorno), mock.patch.object(sys, "stdin", SimpleNamespace(isatty=lambda: terminal)):
            if "TELAR_CAMBIO_QUIEN" not in entorno:
                os.environ.pop("TELAR_CAMBIO_QUIEN", None)
            with cambios.como(dicho):
                return cambios.es_persona()

    def test_lo_dicho_manda(self):
        # la página, aunque el servidor se haya arrancado desde la sesión de un agente
        self.assertTrue(self.es({**AGENTE, "CLAUDECODE": "1"}, dicho="persona"))
        for quien in ("hilo:Faro", "periodico:pasada", "telar"):
            self.assertFalse(self.es({}, terminal=True, dicho=quien), quien)

    def test_por_el_entorno(self):
        self.assertFalse(self.es(AGENTE, terminal=True))
        self.assertFalse(self.es({"CLAUDECODE": "1"}, terminal=True))
        self.assertFalse(self.es({"CLAUDECODE": "1", "TELAR_CAMBIO_QUIEN": "persona"}))
        self.assertTrue(self.es({"TELAR_CAMBIO_QUIEN": "persona"}))
        self.assertFalse(self.es({"TELAR_CAMBIO_QUIEN": "hilo:Faro"}, terminal=True))

    def test_sin_nada_dicho_solo_si_se_escribio_en_una_terminal(self):
        self.assertTrue(self.es({}, terminal=True))
        self.assertFalse(self.es({}))


class LoQueNoDiceNada(unittest.TestCase):
    def test_sin_razon(self):
        for nota in ("", "  ", "prueba:", "inferida: ", "listo", "Hecha.", "✓", "ya está", "prueba: ok", "la prueba",
                     "prueba: <commit, correo, ruta, evento, o quién lo dijo y cuándo>", "inferida: <de qué lo deduces>", "…"):
            self.assertTrue(validar.sin_razon(nota), nota)
        for nota in ("prueba: a1b2c3d", "a1b2c3d", "lo dijo Ana el 3-oct", "inferida: el README ya no la nombra", "T12",
                     "prueba: <https://ejemplo.invalid/acta>", "docs/acta.md", "hecha: la foto está en la carpeta"):
            self.assertFalse(validar.sin_razon(nota), nota)


class UnAgente(Dos):
    def cerrada(self, id: str, estado: str, dice: str) -> None:
        t = st.obtener(self.ctx, id)
        self.assertEqual((t.estado, t.historia[-1].tipo), (estado, "cierre"))
        self.assertIn(dice, t.historia[-1].texto)

    def test_sin_razon_se_rechaza_en_los_dos_lugares(self):
        for id in ("T7", "far-3f9a"):
            for accion, params, falta in (("completar", {}, "la prueba"), ("cerrar", {}, "la prueba"), ("cerrar", {"nota": "listo"}, "la prueba"),
                                          ("cerrar", {"como": "caduca"}, "la razón"), ("cerrar", {"como": "descartada", "nota": " "}, "la razón")):
                with self.subTest(id=id, accion=accion, params=params), un_agente(), self.codigo(422, f"tarea:{id} no se cerró: falta {falta}"):
                    objetos.hacer(self.ctx, f"tarea:{id}", accion, params)
            self.assertEqual(st.obtener(self.ctx, id).estado, "activa")
        self.assertEqual(self.subidas, [])

    def test_la_orden_del_rechazo_sirve_tal_cual(self):
        """Lo que el mensaje dice que se escriba, con el hueco lleno, la cierra; copiada sin llenar, no."""
        for id, como in (("T7", "hecha"), ("far-3f9a", "descartada")):
            with un_agente(), self.assertRaises(ErrorDeServicio) as e:
                objetos.hacer(self.ctx, f"tarea:{id}", "cerrar", {"como": como})
            self.assertEqual(e.exception.datos, {"falta": ["nota"]})
            ordenes = [shlex.split(x) for x in str(e.exception).splitlines() if x.startswith("  telar objeto ")]
            self.assertEqual(len(ordenes), 2)
            for orden in ordenes:
                self.assertEqual(orden[:5], ["telar", "objeto", f"tarea:{id}", "cerrar", "--params"])
                with un_agente(), self.codigo(422, "no dice eso"):
                    objetos.hacer(self.ctx, f"tarea:{id}", "cerrar", json.loads(orden[5]))
            params = json.loads(ordenes[0][5])
            params["nota"] = params["nota"].split("<")[0] + "docs/acta.md"
            with un_agente():
                objetos.hacer(self.ctx, f"tarea:{id}", "cerrar", params)
            self.cerrada(id, como, "docs/acta.md")

    def test_por_la_ficha(self):
        """`ficha` con un rol escribe directo en la carpeta única: también pasa por la regla, y la razón va en `texto`."""
        for id in ("T7", "far-3f9a"):
            for rol in ("hecha", "descartar"):
                with un_agente(), self.codigo(422, "no se cerró"):
                    objetos.hacer(self.ctx, f"tarea:{id}", "ficha", {"rol": rol})
            with un_agente():
                objetos.hacer(self.ctx, f"tarea:{id}", "ficha", {"rol": "hecha", "texto": "prueba: el acta"})
            self.cerrada(id, "hecha", "hecha: prueba: el acta")

    def test_al_contestar_una_propuesta_de_antes(self):
        self.escribir({"casa/tareas/T8.md": "---\ntitulo: Barrer\nestado: activa\navance: cerrar:hecha 2026-10-01\n---\n"})
        with un_agente(), self.codigo(422, "tarea:T8 no se cerró"):
            objetos.contestar(self.ctx, "tarea:T8", "cerrar")
        with un_agente():
            objetos.contestar(self.ctx, "tarea:T8", "cerrar", "lo dijo Ana el lunes")
        self.cerrada("T8", "hecha", "lo dijo Ana el lunes")

    def test_como_un_periodico(self):
        with cambios.como("periodico:pasada"), self.codigo(422, "no se cerró"):
            st.aplicar(self.ctx, "T7", "completar")

    def test_unir_la_escribe_telar(self):
        """Unir descarta una de las dos, y la razón ya se sabe: cuál es la otra."""
        self.escribir({"casa/tareas/T8.md": "---\ntitulo: Comprar el pan\nestado: activa\n---\n"})
        with un_agente():
            objetos.hacer(self.ctx, "tarea:T8", "unir", {"con": "T7"})
        cerradas = [t for t in st.lista(self.ctx, todas=True).tareas if t.estado == "descartada"]
        self.assertEqual(len(cerradas), 1)
        self.assertIn("unida a", cerradas[0].historia[-1].texto)

    def test_una_casilla_que_se_cierra_al_pasarla_a_su_archivo(self):
        for como in ("hecha", "caduca"):
            with un_agente(), self.assertRaises(ErrorDeServicio) as e:
                objetos.hacer(self.ctx, "tarea:c-1a2b3c", "a_archivo", {"como": como, "cierra_cuando": "hay una medida"})
            self.assertEqual((e.exception.codigo, e.exception.datos), (422, {"falta": ["prueba"]}))
            orden = shlex.split(next(x for x in str(e.exception).splitlines() if x.startswith("  telar objeto ")))
            params = json.loads(orden[5])
            self.assertEqual((orden[2:4], params["como"], params["cierra_cuando"]), (["tarea:c-1a2b3c", "a_archivo"], como, "hay una medida"))
        with un_agente():
            h = objetos.hacer(self.ctx, "tarea:c-1a2b3c", "a_archivo", {"como": "hecha", "prueba": "la medida, en la ficha"})
            self.cerrada(h.objeto.id, "hecha", "hecha: la medida, en la ficha")
            # la que ya estaba marcada no se cierra aquí: su prueba es lo que decía
            h = objetos.hacer(self.ctx, "tarea:obras/proyectos/faro:2", "a_archivo", {})
        self.cerrada(h.objeto.id, "hecha", "estaba marcada en")

    def test_una_casilla_no_la_guarda_y_no_la_pide(self):
        with un_agente():
            objetos.hacer(self.ctx, "tarea:c-1a2b3c", "completar", {})
        self.assertIn("- [x] @Ana Pérez: medir el alcance", self.leeme())


class LaPersona(Dos):
    def test_la_cierra_sin_razon(self):
        st.aplicar(self.ctx, "T7", "completar")
        st.aplicar(self.ctx, "far-3f9a", "cerrar", {"como": "caduca"})
        self.assertEqual([st.obtener(self.ctx, x).historia[-1].texto for x in ("T7", "far-3f9a")], ["hecha", "caducó"])
        h = objetos.hacer(self.ctx, "tarea:c-1a2b3c", "a_archivo", {"como": "caduca"})
        self.assertRegex(h.objeto.campos["historia"][-1]["texto"], r"^caducó \(")

    @unittest.skipIf(api is None, "sin el extra «serve»")
    def test_el_clic_de_la_pagina(self):
        """El ✓ de la lista (por su rol, sin texto) y la ventana con su campo; el servidor pudo arrancar desde un agente."""
        c = TestClient(api.app)
        with mock.patch.dict(os.environ, {**AGENTE, "CLAUDECODE": "1"}):
            ficha = c.get("/objetos/tarea:T7/ficha").json()
            for rol in ("hecha", "descartar"):
                a = next(a for a in ficha["acciones"] if a.get("rol") == rol)
                self.assertIn("(opcional)", a["opcional"])
                self.assertNotIn("pide", a)
            r = c.post("/objetos/tarea:T7/acciones/ficha", json={"params": {"rol": "hecha"}})
            self.assertEqual(r.status_code, 200, r.text)
            r = c.post("/objetos/tarea:far-3f9a/acciones/ficha", json={"params": {"rol": "descartar", "texto": "ya no se pinta"}})
            self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual([st.obtener(self.ctx, x).historia[-1].texto for x in ("T7", "far-3f9a")], ["hecha", "descartada: ya no se pinta"])


class Inferida(Dos):
    def setUp(self):
        super().setUp()
        with un_agente():
            st.aplicar(self.ctx, "far-3f9a", "cerrar", {"nota": "inferida: el acta del 3 ya no la nombra"})
            st.aplicar(self.ctx, "T7", "cerrar", {"como": "caduca", "nota": "la feria pasó el 1-oct"})

    def test_queda_marcada_y_se_encuentra(self):
        self.assertEqual({t.id: t.inferida for t in st.lista(self.ctx, todas=True).tareas}, {"T7": False, "far-3f9a": True})
        self.assertEqual(self.ids(inferidas=True), ["far-3f9a"])
        r = objetos.listar(self.ctx, "tarea", inferidas=True)
        self.assertEqual([(o.id, o.campos["inferida"], o.estado) for o in r.objetos], [("far-3f9a", True, "hecha")])
        self.assertNotIn("inferida", objetos.ver(self.ctx, "tarea:T7").campos)
        with self.codigo(422, "una casilla no guarda cómo se cerró"):
            objetos.listar(self.ctx, "tarea", inferidas=True, lugar="casilla")
        from telar.ordenes import objeto

        with contextlib.redirect_stdout(io.StringIO()) as dice:
            self.assertEqual(objeto.main(["tarea:", "--inferidas"], self.ctx), 0)
        self.assertIn("cierre inferido", dice.getvalue())
        self.assertNotIn("T7", dice.getvalue())

    def test_la_ficha_lo_dice_y_la_reabre(self):
        p = fichas.ficha(self.ctx, "far-3f9a").model_dump()
        self.assertIn("cierre inferido", p["bloques"][0]["titulo"])
        n = next(i for i, a in enumerate(p["acciones"]) if a["nombre"] == "reabrir")
        fichas.accion(self.ctx, "far-3f9a", n=n)
        t = st.obtener(self.ctx, "far-3f9a")
        self.assertEqual((t.estado, t.inferida), ("activa", False))
        self.assertEqual(self.ids(inferidas=True), [])
        self.assertNotIn("reabrir", [a["nombre"] for a in fichas.ficha(self.ctx, "T7").model_dump()["acciones"]])

    @unittest.skipIf(api is None, "sin el extra «serve»")
    def test_en_la_api(self):
        r = TestClient(api.app).get("/objetos/tarea:", params={"inferidas": True}).json()
        self.assertEqual([o["id"] for o in r["objetos"]], ["far-3f9a"])

    def test_las_formas_de_la_linea(self):
        from telar.tipos.tarea import Cambio, Tarea

        def es(texto: str, estado: str = "hecha") -> bool:
            return Tarea(estado=estado, historia=[Cambio(fecha="2026-10-01", tipo="cierre", texto=texto)]).cierre_inferido

        for texto in ("hecha: inferida: x", "Inferida: x", "caducó: inferida: x", "descartada · inferida: x"):
            self.assertTrue(es(texto), texto)
        self.assertFalse(es("hecha: prueba: no es inferida: x"))
        self.assertFalse(es("hecha: inferida: x", "activa"))


class Confirmar(Dos):
    """Un cierre inferido se confirma contra una fuente (`revisada`) o se reabre; mientras, el día lo da aparte."""

    def setUp(self):
        super().setUp()
        with un_agente():
            st.aplicar(self.ctx, "far-3f9a", "cerrar", {"nota": "inferida: el acta del 3 ya no la nombra"})
            st.aplicar(self.ctx, "T7", "cerrar", {"como": "caduca", "nota": "inferida: la feria ya pasó"})

    def test_la_persona_no_dice_con_que_y_su_nota_queda(self):
        antes = st.obtener(self.ctx, "far-3f9a")
        with la_persona():
            t = st.aplicar(self.ctx, "far-3f9a", "confirmar")
            otra = st.aplicar(self.ctx, "T7", "confirmar", {"nota": "lo vi en el calendario"})
        self.assertEqual((t.estado, t.cerrada, t.revisada, t.inferida), (antes.estado, antes.cerrada, date.today().isoformat(), False))
        self.assertEqual([(x.historia[-1].tipo, x.historia[-1].texto) for x in (t, otra)],
                         [("revisada", "cierre confirmado"), ("revisada", "cierre confirmado: lo vi en el calendario")])
        self.assertEqual(self.ids(inferidas=True), [])
        with self.codigo(409, "no tiene un cierre inferido"):
            st.aplicar(self.ctx, "T7", "confirmar")

    def test_a_un_agente_se_le_pide_la_fuente(self):
        with un_agente():
            for nota in ("", "listo", "inferida: tampoco sale en el acta del 10"):
                with self.subTest(nota=nota), self.codigo(422, "falta la prueba"):
                    st.aplicar(self.ctx, "T7", "confirmar", {"nota": nota})
            self.assertFalse(st.aplicar(self.ctx, "T7", "confirmar", {"nota": "prueba: el correo del 3-oct"}).inferida)

    def test_cuando_vale_lo_revisado(self):
        from telar.tipos.tarea import Cambio, Tarea

        cierre, revisada = Cambio(fecha="2026-10-05", tipo="cierre", texto="hecha: inferida: x"), Cambio(fecha="2026-10-05", tipo="revisada")

        def falta(cuando: str, *historia) -> bool:
            return Tarea(estado="hecha", cerrada="2026-10-05", revisada=cuando, historia=list(historia)).cierre_inferido

        self.assertTrue(falta("", cierre))
        self.assertTrue(falta("2026-10-04", cierre), "se revisó antes de cerrarla")
        self.assertFalse(falta("2026-10-06", cierre))
        self.assertTrue(falta("2026-10-05", cierre), "el mismo día, pero nada dice que fue después")
        self.assertFalse(falta("2026-10-05", cierre, revisada))
        self.assertTrue(falta("2026-10-05", cierre, revisada, cierre.model_copy()), "confirmada, reabierta y cerrada otra vez por deducción")

    def test_el_dia_las_da_aparte(self):
        r = hoy.hoy(self.ctx)
        self.assertEqual({f.id for f in r.pendientes} & {"T7", "far-3f9a"}, set())
        filas = {f.id: f.model_dump() for f in r.cierres}
        self.assertEqual(set(filas), {"T7", "far-3f9a"})
        f = filas["T7"]
        self.assertEqual((f["hecho"], f["mia"], f["cierre"]),
                         (True, False, {"como": "caduca", "razon": "caducó: inferida: la feria ya pasó", "fecha": date.today().isoformat()}))
        self.assertEqual([x["id"] for x in hoy.filas_de(self.ctx, ["tarea:T7"])[0]], ["T7"], "lo que cambió también la trae")
        self.assertNotIn("T7", {x.id for x in pendientes.pendientes(self.ctx, proveedores=True).pendientes}, "las demás listas, no")
        with la_persona():
            st.aplicar(self.ctx, "T7", "confirmar")
            st.aplicar(self.ctx, "far-3f9a", "reabrir")
        r = hoy.hoy(self.ctx)
        self.assertEqual((r.cierres, {f.id for f in r.pendientes} & {"T7", "far-3f9a"}), ([], {"far-3f9a"}))

    def test_la_ficha_lo_ofrece(self):
        with la_persona():
            fichas.accion(self.ctx, "far-3f9a", rol="confirmar", texto="lo dijo Ana")
        self.assertEqual(st.obtener(self.ctx, "far-3f9a").historia[-1].texto, "cierre confirmado: lo dijo Ana")


class PorElBus(Dos):
    """La carpeta única vive en otra máquina: el pedido viaja de verdad (el nodo lo corre en un proceso aparte, a nombre de
    quien lo pidió) y el rechazo vuelve entero a quien lo pidió."""

    def setUp(self):
        super().setUp()
        from telar.config import Bus, Config, Proveedor, Tipo

        self.pedidos: list = []
        self.alla = SimpleNamespace(perfil=None, config=Config(
            raiz=self.casa, estado=self.estado, bus=Bus(url="nats://x", maquina="laptop"), tipos=(Tipo(clave="tarea", en="servidor"),),
            proveedores={"tareas": Proveedor(nombre="tareas", opciones={"tipo": "tipo", "en": "servidor"})}))
        entorno = mock.patch.dict(os.environ, {"PYTHONPATH": str(Path(alla.__file__).resolve().parents[1])})
        entorno.start()
        self.addCleanup(entorno.stop)
        p = mock.patch.object(mod_bus, "pedir", side_effect=self.pedir)
        p.start()
        self.addCleanup(p.stop)

    def pedir(self, config, en, que, datos, **k):
        self.pedidos.append((que, datos["argv"]))
        quien = cambios.quien()  # la cabecera Telar-Quien
        # el nodo de allá pudo arrancar desde la sesión de un agente: sus marcas no son de quien pide
        with mock.patch.dict(os.environ, {"TELAR_HILO": "Otro", "CLAUDECODE": "1"}), cambios.como(quien):
            return alla.tarea_aqui(datos["argv"], que)

    def test_se_rechaza_aqui_antes_de_viajar(self):
        with un_agente(), self.codigo(422, "falta la prueba"):
            st.aplicar(self.alla, "T7", "completar")
        self.assertEqual(self.pedidos, [])

    def test_un_telar_de_antes_que_no_lo_revisa_recibe_el_rechazo_entero(self):
        argv = ["tarea", "completar", "T7", "--params", "{}"]
        with un_agente(), self.assertRaises(ErrorDeServicio) as e:
            st._pedir_alla(self.alla, "servidor", argv)
        self.assertEqual((e.exception.codigo, e.exception.datos), (422, {"falta": ["nota"]}))
        self.assertIn("telar objeto tarea:T7 cerrar --params", str(e.exception))
        with un_agente(), self.assertRaises(ErrorDeServicio) as e:
            fichas.accion(self.alla, "T7", rol="hecha")
        self.assertEqual(e.exception.codigo, 422)
        self.assertIn("tarea:T7 no se cerró: falta la prueba", str(e.exception))
        self.assertIn("telar objeto tarea:T7 cerrar --params", str(e.exception))
        self.assertEqual(st.obtener(self.ctx, "T7").estado, "activa")

    def test_con_su_prueba_la_cierra(self):
        with un_agente():
            t = st.aplicar(self.alla, "T7", "cerrar", {"nota": "inferida: ya hay pan"})
        self.assertEqual((t.estado, t.inferida), ("hecha", True))
        self.assertEqual([x.id for x in st.lista(self.alla, inferidas=True, de_carpeta=False).tareas], ["T7"])

    def test_el_clic_de_la_persona_no_la_necesita(self):
        with mock.patch.dict(os.environ, AGENTE), cambios.como("persona"):
            fichas.accion(self.alla, "T7", rol="hecha")
        self.assertEqual(st.obtener(self.ctx, "T7").estado, "hecha")


if __name__ == "__main__":
    unittest.main()
