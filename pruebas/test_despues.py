"""Lo que la persona dejó para después («ahora no» en Táctica, telar.despues): se guarda con la versión que se vio y vence
mañana a primera hora; otra versión vuelve; «volver a táctica» lo olvida; se guarda donde vive la espera (la de otra
máquina, allá por el bus); `telar esperas` dice de cada una hasta cuándo, y `POST /esperas/despues`."""

from __future__ import annotations

import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import HAY_FASTAPI, Prueba  # noqa: E402  (pone src/ en el camino)

from telar import bus as mod_bus
from telar import despues, objetos
from telar.servicios import esperas as servicio

ZONA = datetime.now().astimezone().tzinfo


def momento(texto: str) -> datetime:
    return datetime.fromisoformat(texto).replace(tzinfo=ZONA)


def espera(direccion: str, version: str = "v1", maquina: str = "") -> objetos.Espera:
    return objetos.Espera(direccion=direccion, tipo=direccion.split(":")[0], clase="avance:preparado",
                          campos={"version": version} if version else {}, maquina=maquina)


class _ConEstado(Prueba):
    def setUp(self):
        super().setUp()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)

    def ctx(self, tareas_en: str = "", bus: bool = False):
        return SimpleNamespace(config=SimpleNamespace(
            estado=str(self.dir), modulos=(),
            tipos=(SimpleNamespace(clave="tarea", en=tareas_en),),
            bus=SimpleNamespace(url="nats://127.0.0.1:1" if bus else "", maquina="laptop", persona="ana")))


class Manana(unittest.TestCase):
    def test_a_primera_hora(self):
        self.assertEqual(despues.hasta_manana(momento("2026-12-03T15:20:00")), momento("2026-12-04T06:00:00"))
        self.assertEqual(despues.hasta_manana(momento("2026-12-03T23:59:00")), momento("2026-12-04T06:00:00"))

    def test_de_madrugada_es_la_de_hoy_y_justo_antes_la_de_manana(self):
        self.assertEqual(despues.hasta_manana(momento("2026-12-03T01:00:00")), momento("2026-12-03T06:00:00"))
        self.assertEqual(despues.hasta_manana(momento("2026-12-03T05:30:00")), momento("2026-12-04T06:00:00"))

    def test_la_llave_es_la_direccion_sin_maquina_y_la_version(self):
        self.assertEqual(despues.llave("tarea:T84@servidor", "v7"), "tarea:T84|v7")
        self.assertEqual(despues.llave("tarea:T84", ""), "tarea:T84|")


class Aqui(_ConEstado):
    def test_poner_leer_y_vencer(self):
        c = self.ctx().config
        r = despues.poner_local(c, "tarea:T84", "v7", momento("2026-12-03T15:00:00"))
        self.assertEqual(r, {"ok": True, "hasta": momento("2026-12-04T06:00:00").isoformat()})
        self.assertEqual(set(despues.leer_local(c, momento("2026-12-04T05:59:00"))), {"tarea:T84|v7"})
        self.assertEqual(despues.leer_local(c, momento("2026-12-04T06:00:00")), {}, "a primera hora vuelve")
        # lo vencido se va del archivo al escribir de nuevo
        despues.poner_local(c, "tarea:T90", "v1", momento("2026-12-05T10:00:00"))
        self.assertEqual(set(despues.leer_local(c, momento("2026-12-05T10:00:00"))), {"tarea:T90|v1"})

    def test_volver_a_tactica_olvida_todas_sus_versiones(self):
        c = self.ctx().config
        despues.poner_local(c, "tarea:T84", "v7")
        despues.poner_local(c, "tarea:T84", "v8")
        despues.poner_local(c, "tarea:T90", "v1")
        self.assertEqual(despues.quitar_local(c, "tarea:T84@servidor"), {"ok": True, "quitadas": 2})
        self.assertEqual(set(despues.leer_local(c)), {"tarea:T90|v1"})

    def test_lo_que_no_es_una_direccion_no_se_guarda(self):
        self.assertFalse(despues.poner_local(self.ctx().config, "  ", "v1")["ok"])
        self.assertFalse((self.dir / despues.ARCHIVO).exists())

    def test_un_archivo_roto_es_nada(self):
        (self.dir / despues.ARCHIVO).write_text("{no es json")
        self.assertEqual(despues.leer_local(self.ctx().config), {})
        self.assertEqual(despues.leer_local(SimpleNamespace()), {}, "sin carpeta de estado, nada")

    def test_lo_que_responde_el_nodo(self):
        c = self.ctx().config
        self.assertTrue(despues.para_otra(c, {"accion": "poner", "direccion": "tarea:T84", "version": "v7"})["ok"])
        self.assertEqual(set(despues.para_otra(c, {"accion": "leer"})["despues"]), {"tarea:T84|v7"})
        self.assertEqual(despues.para_otra(c, {"accion": "quitar", "direccion": "tarea:T84"})["quitadas"], 1)
        self.assertFalse(despues.para_otra(c, {"accion": "borrar"})["ok"])


class DondeVive(_ConEstado):
    def test_una_tarea_donde_viven_las_tareas(self):
        self.assertEqual(despues.donde(self.ctx("servidor", bus=True), "tarea:T84"), "servidor")
        self.assertEqual(despues.donde(self.ctx("laptop", bus=True), "tarea:T84"), "", "aquí")
        self.assertEqual(despues.donde(self.ctx("servidor", bus=False), "tarea:T84"), "", "sin bus, aquí")

    def test_lo_demas_por_su_direccion_o_su_maquina(self):
        ctx = self.ctx(bus=True)
        self.assertEqual(despues.donde(ctx, "decide:x/1@servidor"), "servidor")
        self.assertEqual(despues.donde(ctx, "decide:x/1", "servidor"), "servidor")
        self.assertEqual(despues.donde(ctx, "decide:x/1@laptop"), "")

    def test_la_de_otra_maquina_va_por_el_bus(self):
        ctx = self.ctx("servidor", bus=True)
        with mock.patch.object(mod_bus, "pedir", return_value={"ok": True, "hasta": "x"}) as pedir:
            r = despues.poner(ctx, "tarea:T84@servidor", "v7")
        self.assertEqual(r, {"ok": True, "hasta": "x", "desde": "servidor"})
        self.assertEqual(pedir.call_args.args[1:], ("servidor", "para-despues", {"accion": "poner", "direccion": "tarea:T84", "version": "v7"}))
        self.assertFalse((self.dir / despues.ARCHIVO).exists(), "aquí no se guarda nada")
        with mock.patch.object(mod_bus, "pedir", return_value={"ok": False, "error": "nadie atiende"}):
            self.assertEqual(despues.quitar(ctx, "tarea:T84"), {"ok": False, "error": "nadie atiende", "desde": "servidor"})

    def test_la_de_aqui_aqui(self):
        r = despues.poner(self.ctx(), "tarea:T84", "v7")
        self.assertEqual((r["ok"], r["desde"]), (True, "aquí"))
        self.assertEqual(despues.quitar(self.ctx(), "tarea:T84")["quitadas"], 1)


class LoQueDiceTelarEsperas(_ConEstado):
    def fuentes(self, por_tipo):
        class Falso(objetos.Tipo):
            def __init__(self, n):
                self.nombre = n

            def esperando(self, ctx):
                return por_tipo[self.nombre]

        return mock.patch.object(objetos, "tipos", return_value={n: Falso(n) for n in por_tipo})

    def test_marca_la_version_que_se_vio_y_no_otra(self):
        ctx = self.ctx()
        despues.poner(ctx, "tarea:T84", "v7")
        despues.poner(ctx, "tarea:T90", "v1")
        with self.fuentes({"tarea": [espera("tarea:T84", "v7"), espera("tarea:T90", "v2"), espera("tarea:T91")]}):
            r = servicio.esperas(ctx)
        self.assertEqual({e.direccion: bool(e.despues) for e in r.esperas}, {"tarea:T84": True, "tarea:T90": False, "tarea:T91": False},
                         "T90 cambió de versión (el agente dejó otra cosa): vuelve")
        self.assertEqual(r.fallas, {})

    def test_lo_de_donde_viven_las_tareas_por_el_bus_y_si_no_contesta_se_dice(self):
        ctx = self.ctx("servidor", bus=True)
        alla = {"tarea:T84|v7": {"direccion": "tarea:T84", "version": "v7", "hasta": "2026-12-04T06:00:00-03:00"}}
        with self.fuentes({"tarea": [espera("tarea:T84", "v7")]}), \
                mock.patch.object(mod_bus, "pedir", return_value={"ok": True, "despues": alla}) as pedir:
            r = servicio.esperas(ctx)
        self.assertEqual(r.esperas[0].despues, "2026-12-04T06:00:00-03:00")
        self.assertEqual(pedir.call_count, 1, "una vez, a la par con las fuentes")
        with self.fuentes({"tarea": [espera("tarea:T84", "v7")]}), \
                mock.patch.object(mod_bus, "pedir", return_value={"ok": False, "error": "nadie atiende"}):
            r = servicio.esperas(ctx)
        self.assertEqual(r.esperas[0].despues, "", "sin saberlo, sale como si no")
        self.assertIn("nadie atiende", r.fallas["para-después"])


@unittest.skipUnless(HAY_FASTAPI, "sin el extra serve")
class LaApi(_ConEstado):
    def test_post_esperas_despues(self):
        from fastapi import HTTPException

        from telar import api

        ctx = self.ctx()
        r = api.post_esperas_despues(direccion="tarea:T84", version="v7", maquina="", quitar=False, ctx=ctx)
        self.assertTrue(r["ok"])
        self.assertEqual(set(despues.leer_local(ctx.config)), {"tarea:T84|v7"})
        self.assertEqual(api.post_esperas_despues(direccion="tarea:T84", version="", maquina="", quitar=True, ctx=ctx)["quitadas"], 1)
        with self.assertRaises(HTTPException) as e:
            api.post_esperas_despues(direccion="", version="", maquina="", quitar=False, ctx=ctx)
        self.assertEqual(e.exception.status_code, 400)


if __name__ == "__main__":
    unittest.main()
