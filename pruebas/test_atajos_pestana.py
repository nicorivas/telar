"""El atajo de teclado de una pestaña del dashboard (telar.atajos_pestana): la forma, lo que no vale, dónde se declara
(un bloque, una vista, un proveedor, un módulo instalado), lo que recibe la página y lo que dice telar doctor."""

from __future__ import annotations

import shutil
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import atajos_pestana as ap
from telar import config as cfg
from telar.ordenes import doctor
from telar.servicios import config as servicio_config

MODULO = """nombre = "chats"
descripcion = "los chats"

[pestana]
nombre = "chats"
comando = ["bin/pagina"]
"""


class LaForma(unittest.TestCase):
    def test_normaliza_el_orden_y_la_mayuscula(self):
        self.assertEqual(ap.normalizar("⌥W"), "⌥W")
        self.assertEqual(ap.normalizar(" w⌥ "), "⌥W")
        self.assertEqual(ap.normalizar("⌘⇧⌥e"), "⌥⇧⌘E")
        self.assertEqual(ap.normalizar("⌃3"), "⌃3")

    def test_lo_que_no_es_un_atajo(self):
        for malo in ("", "⌥", "⌥WE", "alt+w", "⌥∑", 7, None):
            self.assertIsNone(ap.normalizar(malo), malo)
            self.assertIn("no es un atajo", ap.problema(malo))

    def test_sin_modificador_no_vale(self):
        self.assertIn("no tiene modificador", ap.problema("w"))
        self.assertIn("no tiene modificador", ap.problema("⇧W"))

    def test_los_del_navegador_y_los_de_telar_no_valen(self):
        for del_navegador in ("⌘W", "⌘T", "⌘N", "⌘Q", "⌘L", "⌘R"):
            self.assertIn("navegador", ap.problema(del_navegador), del_navegador)
        self.assertIn("las notas del hilo", ap.problema("⌥B"))
        self.assertIn("el buscador", ap.problema("⌘K"))
        self.assertIn("cambiar de modo", ap.problema("⇧⌥2"))
        self.assertEqual(ap.problema("⌥W"), "")


class DondeSeDeclara(Prueba):
    def setUp(self):
        super().setUp()
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, True)

    def cargar(self, texto: str, instalados: str = "") -> cfg.Config:
        (self.dir / "config.toml").write_text(texto, encoding="utf-8")
        if instalados:
            (self.dir / "modulos.toml").write_text(instalados, encoding="utf-8")
        return cfg.cargar(self.dir / "config.toml")

    def modulo(self) -> Path:
        carpeta = self.dir / "chats"
        (carpeta / "bin").mkdir(parents=True)
        (carpeta / "modulo.toml").write_text(MODULO, encoding="utf-8")
        (carpeta / "bin" / "pagina").write_text("#!/bin/sh\n", encoding="utf-8")
        return carpeta

    def test_un_bloque_y_una_vista(self):
        c = self.cargar('[bloques.correo]\ncomando = ["x"]\natajo = "⌥E"\n'
                        '[vistas.gantt]\naparece = "pestana"\ncomando = ["y"]\natajo = "⌥G"\n')
        self.assertEqual({b.clave: b.atajo for b in c.bloques}, {"correo": "⌥E", "gantt": "⌥G"})
        self.assertEqual(ap.para_la_pagina(c), {"bloque:correo": "⌥E", "bloque:gantt": "⌥G"})

    def test_el_atajo_no_es_texto(self):
        with self.assertRaisesRegex(cfg.ErrorDeConfig, "bloques.correo.atajo"):
            self.cargar('[bloques.correo]\ncomando = ["x"]\natajo = 3\n')

    def test_un_modulo_instalado_se_ajusta_sin_carpeta(self):
        carpeta = self.modulo()
        c = self.cargar('[modulos.chats]\natajo = "⌥W"\n', f'[chats]\ncarpeta = "{carpeta}"\n')
        self.assertEqual([m.nombre for m in c.modulos], ["chats"])
        self.assertEqual(ap.para_la_pagina(c), {"bloque:chats": "⌥W"})

    def test_un_modulo_declarado_a_mano_con_su_atajo(self):
        carpeta = self.modulo()
        c = self.cargar(f'[modulos.chats]\ncarpeta = "{carpeta}"\natajo = "⌥W"\n')
        self.assertEqual(ap.para_la_pagina(c), {"bloque:chats": "⌥W"})

    def test_el_ajuste_de_uno_que_no_esta_instalado_no_rompe_nada(self):
        c = self.cargar('[modulos.chats]\natajo = "⌥W"\n')
        self.assertEqual(c.modulos, ())
        self.assertEqual(ap.para_la_pagina(c), {})
        # doctor sí lo dice
        tolerada = cfg.cargar(self.dir / "config.toml", tolerar_modulos=True)
        self.assertIn("no hay un módulo «chats» instalado", dict(tolerada.modulos_rotos)["chats"])

    def test_la_pagina_recibe_solo_los_que_valen(self):
        c = self.cargar('[bloques.a]\ncomando = ["x"]\natajo = "a"\n'
                        '[bloques.b]\ncomando = ["x"]\natajo = "⌥W"\n'
                        '[bloques.c]\ncomando = ["x"]\natajo = "⌥W"\n'
                        '[bloques.d]\ncomando = ["x"]\natajo = "⌘W"\n'
                        '[proveedores.lecturas]\npestana = "leer"\natajo = "⌥R"\n')
        self.assertEqual(ap.para_la_pagina(c), {"bloque:b": "⌥W", "pestana:leer": "⌥R"})
        r = servicio_config.resuelta(SimpleNamespace(config=c)).model_dump()
        self.assertEqual({b["clave"]: b["atajo"] for b in r["bloques"]}, {"a": "", "b": "⌥W", "c": "", "d": ""})
        self.assertEqual(r["pestanas"][0]["atajo"], "⌥R")

    def test_doctor_falla_lo_que_no_vale_y_lo_repetido(self):
        c = self.cargar('[bloques.a]\ncomando = ["x"]\natajo = "a"\n'
                        '[bloques.b]\ncomando = ["x"]\natajo = "⌥W"\n'
                        '[bloques.c]\ncomando = ["x"]\natajo = "w⌥"\n'
                        '[bloques.d]\ncomando = ["x"]\natajo = "⌘T"\n'
                        '[bloques.e]\ncomando = ["x"]\natajo = "⌥B"\n')
        r = doctor._atajos_de_pestanas(SimpleNamespace(config=c))
        dicen = [x["dice"] for x in r]
        self.assertTrue(all(x["estado"] == doctor.FALLA for x in r))
        self.assertEqual(len(r), 4)
        self.assertIn("[bloques.a] atajo: «A» no tiene modificador", dicen[0])
        self.assertIn("«⌥W» ya es de [bloques.b]", dicen[1])
        self.assertIn("navegador", dicen[2])
        self.assertIn("ya es de telar", dicen[3])

    def test_doctor_bien_y_sin_atajos(self):
        c = self.cargar('[bloques.b]\ncomando = ["x"]\natajo = "⌥W"\n')
        self.assertEqual(doctor._atajos_de_pestanas(SimpleNamespace(config=c)),
                         [doctor._r("atajos", doctor.OK, "⌥W b")])
        self.assertEqual(doctor._atajos_de_pestanas(SimpleNamespace(config=self.cargar(""))), [])

    def test_doctor_sugiere_la_vista_con_su_atajo(self):
        c = self.cargar('[bloques.b]\ncomando = ["x"]\natajo = "⌥W"\n')
        from telar.vistas import como_vista

        self.assertEqual(como_vista("bloques", c.bloques[0])["atajo"], "⌥W")


if __name__ == "__main__":
    unittest.main()
