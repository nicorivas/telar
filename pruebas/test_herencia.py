"""Lo que heredan las tareas de una unidad (telar.herencia): la que no dice de quién es toma el responsable que rige en su
unidad (`de_sus_tareas`), al leerla y sin escribirlo; quién no lo hereda; y nacer sin dueño donde el repositorio lo acepta
(`hereda_dueno: true`)."""

from __future__ import annotations

import os
import sys
from datetime import date
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_exigir_al_crear import CIERRA, FARO, Exige  # noqa: E402
from test_tareas_de_carpeta import Dos  # noqa: E402

from telar import capas, objetos, tareas_de_carpeta  # noqa: E402
from telar.ordenes import _comun, pendientes  # noqa: E402
from telar.servicios import tipos as st  # noqa: E402
from telar.servicios import validar_tareas  # noqa: E402

PERFIL = """version: 1
nombre: casa
arquetipos:
  obra:
    ruta: "obras/proyectos/*/"
    campos:
      lleva: {tipo: persona, vacio: nadie, capas: [asignado, propietario], de_sus_tareas: true}
      asignado: {tipo: persona, nombre: "agenda: asignado a", vacio: nadie}
      propietario: {tipo: persona, nombre: "agenda: propietario", vacio: nadie}
"""

#: (cómo es la tarea, de quién es al leerla, de dónde salió)
CASOS = {
    "no dice nada": ("", "Leo Ruiz", "unidad"),
    "de una persona, sin decir cuál": ("quien_la_tiene: persona\n", "Leo Ruiz", "unidad"),
    "espera a otra tarea": ("estado: espera\nespera: tarea:T7\nquien_la_tiene: nadie\n", "Leo Ruiz", "unidad"),
    "espera una decisión": ("estado: espera\nespera: pregunta:casa/x\n", "Leo Ruiz", "unidad"),
    "con dueño": ("dueno: Mar Soto\nquien_la_tiene: persona\n", "Mar Soto", ""),
    "de un agente": ("dueno: Faro\nquien_la_tiene: agente\n", "Faro", ""),
    "de un agente, sin decir cuál": ("quien_la_tiene: agente\n", "", ""),
    "la tiene un tercero": ("estado: espera\nespera: El municipio\nquien_la_tiene: tercero\n", "", ""),
    "espera a alguien, de antes": ("estado: espera\nespera: El municipio\n", "", ""),
}


class Hereda(Dos):
    def setUp(self):
        super().setUp()
        self.escribir({"casa/.telar/perfil.yaml": PERFIL})
        self.dice("asignado: Leo Ruiz\npropietario: Mar Soto\n")
        self.escribir({f"casa/obras/proyectos/faro/tareas/far-{0xb000 + i:04x}.md": f"---\ntitulo: {n}\nsobre: proyectos/faro\n"
                       + ("" if "estado:" in c else "estado: activa\n") + c + "---\n" for i, (n, (c, _, _)) in enumerate(CASOS.items())})
        self.id = {n: f"far-{0xb000 + i:04x}" for i, n in enumerate(CASOS)}
        self.una = self.id["no dice nada"]

    def dice(self, frontmatter: str, unidad: str = "faro") -> None:
        self.escribir({f"casa/obras/proyectos/{unidad}/README.md": f"---\nprefijo_tareas: {unidad[:3]}\n{frontmatter}---\n# {unidad}\n\n## Pendientes\n"})

    def filas(self) -> dict[str, dict]:
        filas, fallas = pendientes.de_proveedores(self.ctx, _comun.tejer(self.ctx), date.today())
        self.assertEqual(fallas, [])
        return {f["id"]: f for f in filas}

    def test_quien_la_hereda_en_la_lista_y_en_el_dia(self):
        lista, filas = {t.id: t for t in st.lista(self.ctx).tareas}, self.filas()
        for nombre, (_, de, de_donde) in CASOS.items():
            t, f = lista[self.id[nombre]], filas[self.id[nombre]]
            with self.subTest(nombre):
                self.assertEqual((t.dueno or t.hereda, bool(t.hereda)), (de, de_donde == "unidad"))
                self.assertEqual((f["dueno"], f.get("dueno_de", "")), (de, de_donde))
                self.assertEqual(st.obtener(self.ctx, t.id).hereda, t.hereda)

    def test_cambia_con_el_responsable_y_no_se_escribe(self):
        archivo = self.faro / "tareas" / f"{self.una}.md"
        antes = archivo.read_text()
        for frontmatter, de in (("lleva: Ana Pérez\nasignado: Leo Ruiz\n", "Ana Pérez"), ("propietario: Mar Soto\n", "Mar Soto"), ("", "")):
            self.dice(frontmatter)
            with self.subTest(de):
                self.assertEqual((st.obtener(self.ctx, self.una).hereda, self.filas()[self.una]["dueno"]), (de, de))
        self.dice("lleva: Ana Pérez\n")
        st.aplicar(self.ctx, self.una, "editar", {"prioridad": "1"})
        self.assertNotIn("Ana Pérez", archivo.read_text())
        self.assertNotIn("hereda", archivo.read_text())
        self.assertNotEqual(archivo.read_text(), antes)
        self.assertEqual(st.aplicar(self.ctx, self.una, "cerrar", {"como": "caduca", "nota": "ya no se hace"}).hereda, "")

    def test_se_busca_por_el_heredado(self):
        suyas = {self.id[n] for n, (_, de, _) in CASOS.items() if de == "Leo Ruiz"}
        self.assertEqual({t.id for t in st.lista(self.ctx, dueno="Leo Ruiz").tareas}, suyas)
        self.assertFalse(suyas & {t.id for t in st.lista(self.ctx, dueno="").tareas}, "la que hereda no está sin dueño")

    def test_la_fila_dice_el_de_su_unidad_y_si_difiere(self):
        self.dice("lleva: Leo Ruiz\nasignado: Mar Soto\n")
        filas = self.filas()
        self.assertEqual(filas[self.una]["unidad"], {"arquetipo": "obra", "responsable": "Leo Ruiz", "difiere": False, "conflicto": True})
        self.assertTrue(filas[self.id["con dueño"]]["unidad"]["difiere"])
        self.assertNotIn("unidad", filas["T7"], "una que no es de ninguna unidad")
        self.dice(f"lleva: Leo\n{capas.marca('lleva')}: {capas.frase('Leo', 'Mar Soto')}\nasignado: Mar Soto\n")
        self.assertFalse(self.filas()[self.una]["unidad"]["conflicto"], "a propósito")

    def test_es_mia_si_su_unidad_es_mia(self):
        self.escribir({"casa/obras/proyectos/faro/tareas/far-c000.md": "---\ntitulo: firmar\nestado: activa\nsobre: proyectos/faro\n"
                       "quien_la_tiene: persona\nimpedimento: firma · la carta\n---\n",
                       "casa/tareas/T8.md": "---\ntitulo: firmar\nestado: activa\nproyecto: obras/proyectos/faro\nimpedimento: firma · x\n---\n"})
        for lleva, es in (("Ana Pérez", True), ("Leo Ruiz", False)):
            self.dice(f"lleva: {lleva}\n")
            with self.subTest(lleva):
                self.assertEqual((st.obtener(self.ctx, "far-c000").mia, self.filas()["far-c000"]["mia"]), (es, es))
                # en la carpeta única, una con impedimento es de la persona aunque no lo diga: no se la lleva otro
                self.assertEqual((st.obtener(self.ctx, "T8").mia, self.filas()["T8"]["mia"], st.obtener(self.ctx, "T8").hereda), (True, True, ""))

    def test_en_la_carpeta_unica_heredarlo_basta(self):
        self.escribir({"casa/tareas/T9.md": "---\ntitulo: pintar\nestado: activa\nproyecto: obras/proyectos/faro\nquien_la_tiene: persona\n---\n"})
        t = st.obtener(self.ctx, "T9")
        self.assertEqual((t.hereda, t.fuera_de_formato), ("Leo Ruiz", ""))

    def test_cada_documento_se_lee_una_vez_por_lista(self):
        self.dice("lleva: Ana Pérez\n", "molino")
        with mock.patch.object(capas, "de_sus_tareas", side_effect=capas.de_sus_tareas) as leer:
            st.lista(self.ctx)
            self.assertEqual(leer.call_count, 1, "nueve tareas, un documento; el de otra unidad, ninguno")
            leer.reset_mock()
            self.filas()
            self.assertLessEqual(leer.call_count, 2)

    def test_sin_declararlo_nada_cambia(self):
        self.escribir({"casa/.telar/perfil.yaml": PERFIL.replace(", de_sus_tareas: true", "")})
        with mock.patch.object(capas, "de_sus_tareas") as leer:
            self.assertFalse([t for t in st.lista(self.ctx).tareas if t.hereda])
            self.assertFalse([f for f in self.filas().values() if "unidad" in f or "dueno_de" in f])
            leer.assert_not_called()


class NacerSinDueno(Exige):
    declara = Exige.declara + "hereda_dueno: true\n"
    PIDE = {"titulo": "Pintar", "sobre": FARO, "quien_la_tiene": "persona", "cierra_cuando": CIERRA}

    def setUp(self):
        super().setUp()
        self.escribir({"casa/.telar/perfil.yaml": PERFIL})
        self.lleva("Leo Ruiz")

    def lleva(self, quien: str) -> None:
        self.escribir({"casa/obras/proyectos/faro/README.md": f"---\nprefijo_tareas: far\nlleva: {quien}\n---\n# Faro\n\n## Pendientes\n"})

    def test_nace_y_vale(self):
        t = st.crear(self.ctx, self.PIDE)
        self.assertEqual((t.dueno, t.hereda, t.fuera_de_formato), ("", "Leo Ruiz", ""))
        self.assertNotIn("dueno", (self.faro / "tareas" / f"{t.id}.md").read_text())
        self.assertFalse([h for h in validar_tareas.validar(self.ctx, FARO).hallazgos if h.id == t.id])
        # si vuelve a estar activa, la tiene la persona, y no un agente
        st.aplicar(self.ctx, t.id, "algun_dia")
        self.assertEqual(st.aplicar(self.ctx, t.id, "esperar", {"quien": ""}).quien_la_tiene, "persona")
        # y sin responsable en la unidad, deja de valer: no se sabe de quién es
        self.lleva("")
        self.assertNotEqual(st.obtener(self.ctx, t.id).fuera_de_formato, "")
        self.assertTrue([h for h in validar_tareas.validar(self.ctx, FARO).hallazgos if h.id == t.id])

    def test_lo_que_se_sigue_exigiendo(self):
        e = self.rechazo(st.crear, self.ctx, {**self.PIDE, "cierra_cuando": ""})
        self.assertIn("sin dueno, si su proyecto tiene un responsable: es de esa persona (aquí, Leo Ruiz)", str(e))
        self.assertNotIn("dueno", self.la_orden(e)[1], "el ejemplo no pide lo que ya se sabe")
        self.rechazo(st.crear, self.ctx, {**self.PIDE, "quien_la_tiene": "agente"})
        # a quien no le vale el trabajo propio, tampoco si lo hereda
        self.lleva("Ana Pérez")
        self.assertIn("no dice qué le impide", str(self.rechazo(st.crear, self.ctx, self.PIDE)))
        self.lleva("")
        self.assertIn("falta dueno", str(self.rechazo(st.crear, self.ctx, {**self.PIDE, "impedimento": "firma · x"})))

    def test_sin_la_opcion_como_siempre(self):
        for dice in ("", "hereda_dueno: quizás\n"):
            self.escribir({"casa/obras/.telar/tareas.yaml": Exige.declara + dice})
            with self.subTest(dice):
                e = self.rechazo(st.crear, self.ctx, {**self.PIDE, "impedimento": "firma · x"})
                self.assertIn("falta dueno", str(e))
                self.assertNotIn("sin dueno, si", str(e))
        self.assertIn("`hereda_dueno` es true o false", tareas_de_carpeta.declaraciones(self.ctx.config)[1][0])
