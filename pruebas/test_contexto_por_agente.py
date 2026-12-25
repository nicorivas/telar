"""Lo que cada módulo les explica a los agentes (`[contexto]` de su modulo.toml): una línea de fábrica, y el texto entero
a quien lo pide (`contexto` en su agente.toml) o a todos (`[agente] contexto_modulos`)."""

from __future__ import annotations

import os
from dataclasses import replace
from types import SimpleNamespace
from unittest import mock

from test_agente_toml import ConAgentes, _cli  # noqa: E402  (pone src/ en el camino)

from telar import config as mod_config
from telar.modulos import Modulo
from telar.ordenes import agente as orden
from telar.ordenes import doctor

REGISTRO = "Las decisiones: `telar registro cola` dice qué revisar. " + "Y más. " * 20 + "Fin."
TABLERO = "Los números: `telar tablero semana`. " + "Y más. " * 20 + "Fin."
GRAFO = "Antes de buscar por texto: `telar grafo buscar <tema>`. " + "Y más. " * 20 + "Fin."


class ConModulos(ConAgentes):
    def setUp(self):
        super().setUp()
        self.config = replace(self.config, modulos=(
            Modulo(nombre="registro", carpeta=self.raiz, descripcion="El registro\nde decisiones.", contexto=REGISTRO),
            Modulo(nombre="tablero", carpeta=self.raiz, contexto=TABLERO),
            Modulo(nombre="grafo", carpeta=self.raiz, descripcion="El grafo", contexto=GRAFO),
            Modulo(nombre="mudo", carpeta=self.raiz, descripcion="Sin nada que explicar")))

    def para_todos(self, *nombres):
        self.config = replace(self.config, agente=replace(self.config.agente, contexto_modulos=nombres))

    def lineas(self, hilo):
        with mock.patch.dict(os.environ, {"TELAR_HILO": hilo, "CLAUDE_CODE_ENTRYPOINT": "cli"}), \
                mock.patch.object(orden, "_cartero_aqui", return_value=False):
            return orden.contexto(SimpleNamespace(config=self.config)).splitlines()


class ElContexto(ConModulos):
    def test_sin_declarar_una_linea_por_modulo(self):
        self.assertEqual(self.lineas("Faro")[-3:], [
            "Módulo registro: El registro de decisiones. Cómo se usa: `telar modulos contexto registro`.",
            "Módulo tablero. Cómo se usa: `telar modulos contexto tablero`.",
            "Módulo grafo: El grafo. Cómo se usa: `telar modulos contexto grafo`."])
        self.assertFalse([l for l in self.lineas("Faro") if "mudo" in l])

    def test_un_texto_mas_corto_que_su_linea_va_tal_cual(self):
        self.config = replace(self.config, modulos=(
            Modulo(nombre="breve", carpeta=self.raiz, descripcion="Una descripción", contexto="Usa `telar breve`."),))
        self.assertEqual(self.lineas("Faro")[-1], "Usa `telar breve`.")

    def test_el_modulo_de_preguntas_de_antes_no_dice_nada(self):
        """telar lo absorbió (telar.decisiones): ni su línea ni su texto, aunque la configuración lo nombre."""
        self.config = replace(self.config, modulos=(*self.config.modulos, Modulo(
            nombre="preguntas", carpeta=self.raiz, contexto="La orden de antes.", objetos={"pregunta": {}})))
        self.para_todos("preguntas")
        self.assertFalse([l for l in self.lineas("Faro") if "La orden de antes" in l or "contexto preguntas" in l])

    def test_el_que_declara_los_recibe_enteros_y_los_demas_no(self):
        self.definir("faro", 'contexto = ["registro", "tablero"]\n')
        tres = self.lineas("Faro")[-3:]
        self.assertEqual(tres[:2], [REGISTRO, TABLERO])
        self.assertIn("telar modulos contexto grafo", tres[2])
        for otro in ("Cronista", "Un hilo cualquiera"):
            self.assertNotIn(REGISTRO, self.lineas(otro))

    def test_lo_de_todos_llega_entero_a_todos_y_se_suma_a_lo_suyo(self):
        self.para_todos("grafo")
        self.definir("faro", 'contexto = ["registro"]\n')
        self.assertIn(GRAFO, self.lineas("Un hilo cualquiera"))
        self.assertNotIn(REGISTRO, self.lineas("Un hilo cualquiera"))
        self.assertIn(GRAFO, self.lineas("Faro"))
        self.assertIn(REGISTRO, self.lineas("Faro"))

    def test_un_nombre_desconocido_o_un_archivo_malo_no_rompen_el_arranque(self):
        self.para_todos("nadie")
        for texto in ('contexto = ["ninguno", "registro"]\n', "contexto = 3\n", "contexto = [\n"):
            self.definir("faro", texto)
            self.assertEqual(len(self.lineas("Faro")[-3:]), 3)
            self.assertIn("telar modulos contexto grafo", self.lineas("Faro")[-1])


class LaDeclaracion(ConModulos):
    def test_se_lee_y_se_muestra(self):
        self.definir("faro", 'contexto = ["registro"]\n')
        a = self.agente("faro")
        self.assertEqual((a.contexto, a.problemas), (("registro",), ()))
        self.assertIn("registro", _cli(self.config, "agentes", "faro")[1])
        self.definir("faro", 'contexto = "registro"\n')
        self.assertEqual(self.agente("faro").contexto, ())
        self.assertIn("contexto: se esperaba una lista", self.agente("faro").problemas[0])

    def test_la_configuracion(self):
        c = mod_config.desde_dict({"agente": {"contexto_modulos": ["grafo"]}})
        self.assertEqual(c.agente.contexto_modulos, ("grafo",))
        self.assertEqual(mod_config.desde_dict({"agente": {}}).agente.contexto_modulos, ())
        for malo in ("grafo", [3], [""]):
            with self.assertRaises(mod_config.ErrorDeConfig):
                mod_config.desde_dict({"agente": {"contexto_modulos": malo}})


class LaOrden(ConModulos):
    def test_imprime_el_texto_entero(self):
        self.assertEqual(_cli(self.config, "modulos", "contexto", "registro"), (0, REGISTRO + "\n", ""))

    def test_uno_que_no_esta_o_no_dice_nada(self):
        codigo, _, error = _cli(self.config, "modulos", "contexto", "nadie")
        self.assertEqual(codigo, 2)
        self.assertIn("registro, tablero, grafo, mudo", error)
        self.assertEqual(_cli(self.config, "modulos", "contexto", "mudo")[0], 1)


class ElDoctorAvisa(ConModulos):
    def avisos(self, revisar):
        return [r["dice"] for r in revisar(SimpleNamespace(config=self.config)) if r["estado"] == "aviso"]

    def test_lo_de_todos(self):
        self.para_todos("grafo", "nadie")
        (dice,) = self.avisos(doctor._modulos)
        self.assertIn("«nadie»", dice)
        self.assertNotIn("grafo", dice)
        self.config = replace(self.config, modulos_rotos=(("nadie", "nadie: no se lee"),))
        self.assertEqual(self.avisos(doctor._modulos), [])  # roto: ya es una falla

    def test_lo_de_un_agente_en_su_maquina(self):
        self.definir("faro", 'contexto = ["registro", "nadie"]\n')
        (dice,) = self.avisos(doctor._agentes)
        self.assertIn("faro/agente.toml", dice)
        self.assertIn("«nadie»", dice)
        self.config = replace(self.config, agentes_en="otra-maquina")  # arranca allá, con los módulos de allá
        self.assertEqual(self.avisos(doctor._agentes), [])
