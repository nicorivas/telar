"""El nombre en pantalla de una unidad: `etiqueta` en el perfil, armada con la ficha."""

from __future__ import annotations

import unittest
from types import SimpleNamespace

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar.lectura import etiqueta

PLANTILLA = "{campo:Cliente} · {titulo}"


def ficha(titulo="", **campos):
    return SimpleNamespace(titulo=titulo, secciones={"campos": campos})


class LaEtiqueta(Prueba):
    def test_cliente_y_titulo(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Adopción IA", Cliente="Grupo Arrayán")),
                         "Grupo Arrayán · Adopción IA")

    def test_sin_parentesis_ni_lo_que_sigue_a_una_raya_o_coma(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Reportes", Cliente="Aguas del Valle (agua desalada; Puerto Sur)")),
                         "Aguas del Valle · Reportes")
        self.assertEqual(etiqueta(PLANTILLA, ficha("Ideas", Cliente="Minera del Norte — grupo minero")),
                         "Minera del Norte · Ideas")

    def test_parentesis_simple(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Ideas", Cliente="Casa Lumbre (interno)")),
                         "Casa Lumbre · Ideas")

    def test_parentesis_con_un_enlace_adentro_se_quita_entero(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Ideas", Cliente="Faro (firma digital; [faro.example](https://faro.example/))")),
                         "Faro · Ideas")
        self.assertEqual(etiqueta(PLANTILLA, ficha("Ideas", Cliente="Faro (ya cliente: [Programa de IA, Faro](../faro/README.md))")),
                         "Faro · Ideas")

    def test_un_enlace_sin_parentesis_se_lee_como_su_texto(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Ideas", Cliente="[Faro Sur](https://faro.example/sur)")),
                         "Faro Sur · Ideas")
        self.assertEqual(etiqueta(PLANTILLA, ficha("Ideas", Cliente="[Faro](https://x.example/a_(b)) del Valle")),
                         "Faro del Valle · Ideas")

    def test_dos_parentesis_y_anidados(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Ideas", Cliente="Caja Norte (Caja de Ahorro) (CN)")),
                         "Caja Norte · Ideas")
        self.assertEqual(etiqueta(PLANTILLA, ficha("Ideas", Cliente="Molino (grupo (Trigal)) Sur")),
                         "Molino Sur · Ideas")

    def test_un_parentesis_sin_cerrar_se_lleva_lo_que_sigue(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Ideas", Cliente="Molino (grupo Trigal, sin cerrar")),
                         "Molino · Ideas")
        self.assertEqual(etiqueta(PLANTILLA, ficha("Ideas", Cliente="Molino (grupo [Trigal](https://t.example)")),
                         "Molino · Ideas")

    def test_si_el_titulo_ya_nombra_al_cliente_va_primero_y_no_se_repite(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Molino — Campaña de Ideas", Cliente="Molino")),
                         "Molino · Campaña de Ideas")
        self.assertEqual(etiqueta(PLANTILLA, ficha("Reportabilidad con IA — Mar Azul", Cliente="Mar Azul")),
                         "Mar Azul · Reportabilidad con IA")

    def test_el_cliente_escrito_distinto_en_el_titulo_tampoco_se_repite(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Plan de datos — Banco Faro", Cliente="Banco Faro Sur")),
                         "Banco Faro Sur · Plan de datos")
        self.assertEqual(etiqueta(PLANTILLA, ficha("Gestión del conocimiento para Faro", Cliente="Faro")),
                         "Faro · Gestión del conocimiento")

    def test_el_cliente_con_una_aclaracion_entre_parentesis_tambien_se_quita(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Licitación de cursos — Faro (vía OTIC)", Cliente="Faro")),
                         "Faro · Licitación de cursos")

    def test_el_cliente_con_dos_puntos_al_comienzo_o_con_coma_al_final(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Faro: Jornadas de Finanzas", Cliente="Faro")),
                         "Faro · Jornadas de Finanzas")
        self.assertEqual(etiqueta(PLANTILLA, ficha("Coaching IA en Procesos, Faro", Cliente="Faro")),
                         "Faro · Coaching IA en Procesos")

    def test_un_titulo_que_es_solo_el_cliente_no_se_repite(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Faro", Cliente="Faro")), "Faro")

    def test_una_palabra_suelta_del_cliente_no_se_come_el_titulo(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Faro de IA — Diagnóstico", Cliente="Faro")),
                         "Faro · Faro de IA — Diagnóstico")

    def test_sin_cliente_queda_el_titulo_sin_separador_colgando(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Club de lectura")), "Club de lectura")

    def test_lo_de_la_casa_es_solo_el_titulo(self):
        casa = ("Taller", "Interno")
        self.assertEqual(etiqueta(PLANTILLA, ficha("Plan anual", Cliente="Taller"), casa), "Plan anual")
        self.assertEqual(etiqueta(PLANTILLA, ficha("Plan anual", Cliente="taller (área de gestión)"), casa), "Plan anual")
        # la casa tampoco se repite en el título, salvo que sea todo el título
        self.assertEqual(etiqueta(PLANTILLA, ficha("Plan anual — Taller", Cliente="Taller"), casa), "Plan anual")
        self.assertEqual(etiqueta(PLANTILLA, ficha("Taller", Cliente="Taller"), casa), "Taller")
        # una palabra suelta no es la casa: «Taller de verano» queda entero
        self.assertEqual(etiqueta(PLANTILLA, ficha("Taller de verano", Cliente="Taller"), casa), "Taller de verano")
        # sin título, vacío: quien dibuja usa el nombre de la carpeta
        self.assertEqual(etiqueta(PLANTILLA, ficha("", Cliente="Taller"), casa), "")

    def test_un_cliente_de_afuera_sigue_delante(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha("Muelle nuevo", Cliente="Puerto Sur"), ("Taller",)),
                         "Puerto Sur · Muelle nuevo")

    def test_sin_plantilla_el_titulo(self):
        self.assertEqual(etiqueta("", ficha("Faro")), "Faro")

    def test_sin_nada_vacia(self):
        self.assertEqual(etiqueta(PLANTILLA, ficha()), "")
        self.assertEqual(etiqueta(PLANTILLA, None), "")


class ElPerfilLaDeclara(Prueba):
    def test_se_lee_del_arquetipo(self):
        from telar.perfil import desde_dict
        per = desde_dict({"version": 1, "arquetipos": {"proyecto": {"ruta": "p/*/", "etiqueta": PLANTILLA}}})
        self.assertEqual(per.arquetipos[0].etiqueta, PLANTILLA)


if __name__ == "__main__":
    unittest.main()
