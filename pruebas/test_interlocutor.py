"""El interlocutor de cada mundo (`[mundos.<n>] interlocutor`, telar.mundos.interlocutor): el agente residente con que habla
la persona, y su dirección, `interlocutor:` (telar.objetos.Interlocutor), que es otro nombre de su hilo."""

from __future__ import annotations

import tempfile
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import config as cfg
from telar import horario, mundos, objetos
from telar.servicios import ErrorDeServicio, mandar

MARTES_10 = datetime(2026, 11, 17, 10, 0)
MARTES_22 = datetime(2026, 11, 17, 22, 0)
SABADO_1 = datetime(2026, 11, 21, 1, 0)

ARCHIVO = """raiz = "{raiz}"
estado = "{raiz}/estado"

[agentes]
carpeta = "agentes"

[mundos]
fuera = "{fuera}"

[mundos.estudio]
rutas = ["estudio/"]

[mundos.trabajo]
rutas = ["empresa/"]
horario = "lun-vie 9:00-19:00"
{trabajo}

[mundos.personal]
rutas = ["casa/"]
{personal}
"""


class Base(Prueba):
    def setUp(self):
        super().setUp()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz = Path(tmp.name).resolve()
        for clave, toml in (("oficina", 'nombre = "Oficina"\nmundo = "trabajo"\n'), ("huerta", 'nombre = "La huerta"\n')):
            d = self.raiz / "agentes" / clave
            d.mkdir(parents=True)
            (d / "CLAUDE.md").write_text(f"# {clave}\n")
            (d / "agente.toml").write_text(toml)

    def config(self, trabajo='interlocutor = "oficina"', personal='interlocutor = "La Huerta"', fuera="personal") -> cfg.Config:
        ruta = self.raiz / "config.toml"
        ruta.write_text(ARCHIVO.format(raiz=self.raiz, trabajo=trabajo, personal=personal, fuera=fuera))
        return cfg.cargar(ruta)

    def ctx(self, **kw):
        return SimpleNamespace(config=self.config(**kw))


class ElDeCadaMundo(Base):
    def test_por_su_carpeta_o_su_nombre(self):
        c = self.config()
        self.assertEqual({k: tuple(v) for k, v in mundos.interlocutores(c).items()},
                         {"trabajo": ("trabajo", "oficina", "Oficina"), "personal": ("personal", "huerta", "La huerta")})
        self.assertEqual({m["nombre"]: m["interlocutor"] for m in mundos.para_la_pagina(c)},
                         {"estudio": "", "trabajo": "oficina", "personal": "huerta"}, "la página, siempre por su carpeta")

    def test_lo_que_no_es_el_nombre_de_un_agente_es_un_error(self):
        for malo in ("3", '["oficina"]', '"agentes/oficina"', '"agente:oficina"'):
            with self.assertRaises(cfg.ErrorDeConfig, msg=malo) as e:
                self.config(trabajo=f"interlocutor = {malo}")
            self.assertIn("mundos.trabajo.interlocutor", str(e.exception))

    def test_sin_decir_cual_el_que_rige(self):
        c = self.config()
        self.assertEqual(mundos.interlocutor(c, ahora=MARTES_10).clave, "oficina")
        self.assertEqual(mundos.interlocutor(c, ahora=MARTES_22).clave, "huerta", "el de fuera de todo horario")
        self.assertEqual(mundos.interlocutor(c, "trabajo", MARTES_22).clave, "oficina", "dicho, ese")

    def test_si_rigen_todos_el_primero_que_tenga(self):
        c = self.config(fuera="")
        self.assertEqual(mundos.segun_horario(c, MARTES_22), "")
        self.assertEqual(mundos.interlocutor(c, ahora=MARTES_22).clave, "oficina")

    def test_sin_uno_dice_que_falta(self):
        for kw, mundo, dice in (({}, "estudio", "«estudio» no tiene interlocutor"), ({}, "luna", "no hay un mundo «luna»"),
                                ({"trabajo": 'interlocutor = "nadie"'}, "trabajo", "es «nadie», y no hay un agente"),
                                ({"trabajo": "", "personal": "", "fuera": ""}, "", "ningún mundo tiene interlocutor")):
            with self.assertRaises(LookupError) as e:
                mundos.interlocutor(self.config(**kw), mundo, MARTES_22)
            self.assertIn(dice, str(e.exception))
        with self.assertRaises(LookupError):
            mundos.interlocutor(SimpleNamespace(mundos=()))

    def test_rige(self):
        t = horario.leer_horario(["vie 22:00-2:00"])
        self.assertTrue(horario.rige(t, SABADO_1), "pasada la medianoche")
        self.assertFalse(horario.rige(t, SABADO_1.replace(hour=2)), "el final no se incluye")
        self.assertFalse(horario.rige((), MARTES_10))

    def test_se_cambia_como_lo_demas_de_un_mundo(self):
        self.config()
        ruta = self.raiz / "config.toml"
        mundos.ajustar(ruta, "estudio", {"interlocutor": "huerta"})
        self.assertEqual(mundos.interlocutor(cfg.cargar(ruta), "estudio").nombre, "La huerta")
        mundos.ajustar(ruta, "estudio", {"interlocutor": ""})
        self.assertNotIn("estudio", mundos.interlocutores(cfg.cargar(ruta)))


class SuDireccion(Base):
    def test_leerla(self):
        self.assertEqual(objetos.leer("interlocutor:"), ("interlocutor", "", ""))
        self.assertEqual(objetos.leer("interlocutor:trabajo"), ("interlocutor", "trabajo", ""))
        self.assertEqual(objetos.es_tipo("interlocutor:"), "", "no es una colección")
        self.assertEqual(objetos.es_tipo("tarea:"), "tarea")

    def test_es_su_hilo_y_sin_hilo_el_agente(self):
        ctx = self.ctx()
        hilo = objetos.Objeto(direccion="hilo:Oficina", tipo="hilo", id="Oficina", titulo="Oficina")
        with mock.patch.object(objetos.Hilo, "ver", return_value=hilo) as ver:
            self.assertEqual(objetos.ver(ctx, "interlocutor:trabajo").direccion, "hilo:Oficina")
            self.assertEqual(ver.call_args.args[1], ("hilo", "Oficina", ""))
            with mock.patch.object(objetos.Hilo, "hacer", return_value="hecho") as hacer:
                self.assertEqual(objetos.hacer(ctx, "interlocutor:trabajo", "leer", {"ultimos": "2"}), "hecho")
                self.assertEqual(hacer.call_args.args[1:4], (("hilo", "Oficina", ""), "leer", {"ultimos": "2"}))
        with mock.patch.object(objetos.Hilo, "ver", side_effect=ErrorDeServicio("no está", 404)):
            self.assertEqual(objetos.ver(ctx, "interlocutor:personal").direccion, "agente:huerta")
        with self.assertRaises(ErrorDeServicio) as e:
            objetos.ver(ctx, "interlocutor:estudio")
        self.assertEqual(e.exception.codigo, 404)

    def test_un_mensaje_va_a_su_casilla(self):
        ctx = self.ctx()
        self.assertEqual(mandar.leer_destino(ctx, "interlocutor:personal")[:2], ("hilo", "huerta"))
        with mock.patch.object(mundos, "segun_horario", return_value="trabajo"):
            self.assertEqual(mandar.leer_destino(ctx, "interlocutor:")[:2], ("hilo", "oficina"))
        with self.assertRaises(ErrorDeServicio):
            mandar.leer_destino(ctx, "interlocutor:estudio")


class Doctor(Base):
    def dice(self, **kw):
        from telar.ordenes import doctor

        return doctor._interlocutores(self.ctx(**kw))

    def test_uno_que_no_hay(self):
        r = self.dice(trabajo='interlocutor = "nadie"')
        self.assertEqual([x["estado"] for x in r], ["aviso"])
        self.assertIn("no hay un agente", r[0]["dice"])

    def test_uno_de_otro_mundo_que_no_se_ve_en_este(self):
        r = self.dice(personal='interlocutor = "oficina"')
        self.assertIn("es de «trabajo» y no se ve fuera de él", r[0]["dice"])
        d = self.raiz / "agentes" / "oficina" / "agente.toml"
        d.write_text(d.read_text() + 'fuera_de_su_mundo = "ver"\n')
        self.assertEqual([x["estado"] for x in self.dice(personal='interlocutor = "oficina"')], ["ok"])

    def test_sin_ninguno_nada(self):
        self.assertEqual(self.dice(trabajo="", personal=""), [])
