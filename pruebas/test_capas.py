"""Un campo en capas (telar.capas): el que, vacío, vale lo que dice otro de su arquetipo. Lo que rige y de dónde sale, el
conflicto entre lo dicho a mano y la otra fuente, resolverlo (llevarlo allá, o dejarlo a propósito) y lo que cuenta el doctor;
y que un campo con una clave que este telar no conoce se ignora sin dejar de leer el perfil.

Todo sobre un repositorio de juguete, con un «CRM» que es un script que anota lo que le piden: nada sale de la carpeta."""

from __future__ import annotations

import contextlib
import io
import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

from comun import HAY_FASTAPI, Prueba  # noqa: E402  (pone src/ en el camino)
from test_campos import CRM, sh

from telar import campos, capas
from telar import config as cfg
from telar import perfil as mod_perfil
from telar.servicios import ErrorDeServicio

PERFIL = """version: 1
nombre: casa
arquetipos:
  negocio:
    ruta: "negocios/*/"
    campos:
      responsable: {{tipo: persona, vacio: sin responsable, columna: despues, capas: [asignado, propietario], de_sus_tareas: true}}
      asignado:
        tipo: persona
        nombre: "CRM: asignado a"
        vacio: sin asignar
        al_cambiar: ["{python}", "bin/crm.py", "{{documento}}", "{{campo}}", "{{valor}}", "{{antes}}", "{{frontmatter:crm}}"]
      propietario: {{tipo: persona, nombre: "CRM: propietario", vacio: sin propietario, manda: el CRM}}
  nota:
    ruta: "notas/*/"
"""

NEGOCIOS = {
    "coincide": "responsable: José Soto\nasignado: jose  soto\npropietario: Carla Díaz\n",
    "difiere": "responsable: Ana Pérez   # lo dijo en la reunión\nasignado: Bruno Soto\npropietario: Carla Díaz\n",
    "silenciado": "responsable: Ana Pérez\nresponsable_a_proposito: Ana Pérez en vez de Bruno Soto\nasignado: Bruno Soto\n",
    "sin-ninguna": "",
    "del-crm": "asignado: Bruno Soto\npropietario: Carla Díaz\n",
    "del-propietario": "propietario: Carla Díaz\n",
    "sin-asignar": "responsable: Ana Pérez\npropietario: Carla Díaz\n",
}


def declarar(**cs):
    avisos: list[str] = []
    return campos.de_perfil(cs, "arquetipos.x.campos", None, avisos), avisos


class LaDeclaracion(Prueba):
    CAPA = {"tipo": "persona", "vacio": "nadie"}

    def test_las_capas_saben_de_quien_son(self):
        (cs, ignorados), avisos = declarar(r={**self.CAPA, "capas": ["a", "b"]}, a=self.CAPA, b=self.CAPA)
        self.assertEqual(([c.capa_de for c in cs], ignorados, avisos), (["", "r", "r"], (), []))
        self.assertEqual(campos.declaracion(cs[0])["capas"], ["a", "b"])

    def test_lo_que_no_se_entiende(self):
        for dice, cs in {
            "`vacio`": {"r": {"tipo": "persona", "capas": ["a"]}, "a": self.CAPA},
            "no lleva `al_cambiar`": {"r": {**self.CAPA, "capas": ["a"], "manda": "otro"}, "a": self.CAPA},
            "no es otro campo": {"r": {**self.CAPA, "capas": ["z"]}, "a": self.CAPA},
            "sin repetir": {"r": {**self.CAPA, "capas": ["a", "a"]}, "a": self.CAPA},
            "capas propias": {"r": {**self.CAPA, "capas": ["s"]}, "s": {**self.CAPA, "capas": ["a"]}, "a": self.CAPA},
            "es de tipo fecha": {"r": {**self.CAPA, "capas": ["a"]}, "a": {"tipo": "fecha"}},
            "ya es una capa": {"r": {**self.CAPA, "capas": ["a"]}, "s": {**self.CAPA, "capas": ["a"]}, "a": self.CAPA},
            "solo un campo": {"r": {**self.CAPA, "de_sus_tareas": True}, "a": {**self.CAPA, "de_sus_tareas": True}},
            "solo en una persona": {"r": {"tipo": "texto", "de_sus_tareas": True}},
        }.items():
            with self.subTest(dice=dice), self.assertRaises(campos.ErrorDeCampos) as e:
                declarar(**cs)
            self.assertIn(dice, str(e.exception))
        with self.assertRaises(campos.ErrorDeCampos):
            campos.leer({"r": {**self.CAPA, "capas": ["a"]}, "a": self.CAPA})  # los de un módulo o una idea no tienen


class UnaClaveNueva(Prueba):
    """Un campo con una clave de un telar más nuevo se ignora, y el perfil se lee."""

    def perfil(self, cs: dict, **mas):
        return mod_perfil.desde_dict({"arquetipos": {"x": {"ruta": "x/*/", "campos": cs}}, **mas})

    def test_se_ignora_ese_campo_y_se_dice(self):
        p = self.perfil({"nuevo": {"tipo": "texto", "color": "azul"}, "nota": "texto"})
        a = p.arquetipos[0]
        self.assertEqual(([c.clave for c in a.campos], a.ignorados), (["nota"], ("nuevo",)))
        self.assertEqual(len(p.avisos), 1)
        self.assertIn("arquetipos.x.campos.nuevo", p.avisos[0])
        self.assertIn("color", p.avisos[0])

    def test_no_aparece_en_su_lugar_el_de_fabrica(self):
        from types import SimpleNamespace

        p = self.perfil({"area": {"tipo": "texto", "manda": "otro", "color": "azul"}}, areas=["Taller"])
        ctx = SimpleNamespace(config=cfg.Config(), perfil=p)
        self.assertNotIn("area", [c.clave for c in campos.declarados(ctx, p.arquetipos[0])])

    def test_el_que_se_apoya_en_uno_ignorado_tampoco_se_lee(self):
        p = self.perfil({"r": {"tipo": "persona", "vacio": "nadie", "capas": ["a"]}, "a": {"tipo": "persona", "color": "azul"}})
        self.assertEqual((p.arquetipos[0].campos, p.arquetipos[0].ignorados, len(p.avisos)), ((), ("a", "r"), 2))

    def test_un_valor_que_no_sirve_sigue_siendo_un_error(self):
        with self.assertRaises(mod_perfil.ErrorDePerfil):
            self.perfil({"nuevo": {"tipo": "color"}})


@unittest.skipUnless(shutil.which("git"), "sin git")
class EnUnRepositorio(Prueba):
    def setUp(self):
        super().setUp()
        base = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, base, ignore_errors=True)
        self.raiz = base / "casa"
        (self.raiz / ".telar").mkdir(parents=True)
        (self.raiz / ".telar" / "perfil.yaml").write_text(PERFIL.format(python=sys.executable))
        (self.raiz / "bin").mkdir()
        (self.raiz / "bin" / "crm.py").write_text(CRM)
        for nombre, fm in NEGOCIOS.items():
            (self.raiz / "negocios" / nombre).mkdir(parents=True)
            self.doc(nombre).write_text(f"---\ncrm: 4949\n{fm}---\n# {nombre}\n")
        sh(self.raiz, "init", "-q", "-b", "main")
        sh(self.raiz, "config", "user.email", "x@x"), sh(self.raiz, "config", "user.name", "Ana")
        sh(self.raiz, "add", "."), sh(self.raiz, "commit", "-qm", "inicio")
        self.log = base / "crm.log"
        self.config_ruta = base / "config.toml"
        self.config_ruta.write_text(f'raiz = "{self.raiz}"\nestado = "{base / "estado"}"\n')
        os.environ["CRM_LOG"], os.environ["TELAR_CONFIG"] = str(self.log), str(self.config_ruta)
        self.addCleanup(os.environ.pop, "CRM_LOG", None)
        self.addCleanup(campos.commitear_ya)

    def ctx(self):
        from telar.cli import Contexto

        return Contexto(config=cfg.cargar(self.config_ruta))

    def doc(self, nombre: str) -> Path:
        return self.raiz / "negocios" / nombre / "README.md"

    def ver(self, nombre: str) -> dict:
        return campos.de_unidad(self.ctx(), f"negocios/{nombre}")[0]["responsable"]

    def llamadas(self) -> list[dict]:
        return [json.loads(x) for x in self.log.read_text().splitlines()] if self.log.exists() else []

    def cambiar(self, nombre, campo, valor, **kw):
        return campos.cambiar_unidad(self.ctx(), f"negocios/{nombre}", campo, valor, **kw)

    def resolver(self, nombre, hacer, mano="Ana Pérez", capa="Bruno Soto", **kw):
        return capas.resolver(self.ctx(), f"negocios/{nombre}", "responsable", hacer, mano, capa, **kw)


class LoQueRige(EnUnRepositorio):
    def test_el_valor_y_su_origen(self):
        for nombre, espera in {
            "coincide": ("José Soto", "mano", "a mano", None),
            "difiere": ("Ana Pérez", "mano", "a mano", ("asignado", "Bruno Soto", "asignado", False)),
            "silenciado": ("Ana Pérez", "mano", "a mano", ("asignado", "Bruno Soto", "asignado", True)),
            "sin-ninguna": ("", "", "", None),
            "del-crm": ("Bruno Soto", "asignado", "CRM: asignado a", None),
            "del-propietario": ("Carla Díaz", "propietario", "CRM: propietario", None),
            # difiere el propietario, que no se actualiza: se lleva a la capa de más arriba que sí
            "sin-asignar": ("Ana Pérez", "mano", "a mano", ("propietario", "Carla Díaz", "asignado", False)),
        }.items():
            with self.subTest(nombre=nombre):
                e = self.ver(nombre)
                x = e["capas"].get("conflicto")
                self.assertEqual((e["valor"], e["capas"]["de"], e["capas"]["origen"],
                                  x and (x["campo"], x["valor"], x["actualiza"], x["a_proposito"])), espera)

    def test_ofrece_a_quienes_dicen_las_capas(self):
        hay = [x["valor"] for x in self.ver("sin-ninguna")["valores"]]
        self.assertTrue({"Ana Pérez", "Bruno Soto", "Carla Díaz"} <= set(hay), hay)
        self.assertEqual(len([x for x in hay if campos._norma(x).startswith("jose")]), 1, "sin repetir por las tildes")

    def test_la_lista_dice_lo_que_rige_sin_leer_de_mas(self):
        from unittest import mock

        from telar import vinetas

        ctx = self.ctx()
        unidades = [{"ruta": f"negocios/{n}"} for n in NEGOCIOS]
        with mock.patch.object(vinetas, "_leer", side_effect=vinetas._leer) as leer:
            decl = campos.por_tipo(ctx, unidades)
        self.assertEqual(leer.call_count, len(NEGOCIOS), "un documento, una lectura")
        por = {u["ruta"].split("/")[1]: u for u in unidades}
        self.assertEqual(por["del-crm"]["valores"]["responsable"], "Bruno Soto")
        self.assertEqual(por["del-crm"]["capas"]["responsable"]["mano"], "")
        self.assertNotIn("capas", decl["negocio"]["responsable"], "lo de una unidad no va en la declaración")
        self.assertEqual(decl["negocio"]["asignado"]["capa_de"], "responsable")

    def test_el_doctor_los_cuenta(self):
        from telar.ordenes import doctor

        (r,) = doctor._capas(self.ctx())
        self.assertEqual(r["estado"], doctor.AVISO)
        for x in ("negocio.responsable: 2 con", "negocios/difiere", "negocios/sin-asignar", "(1 a propósito)"):
            self.assertIn(x, r["dice"])
        for n in ("difiere", "sin-asignar"):
            self.cambiar(n, "responsable", "")
        (r,) = doctor._capas(self.ctx())
        self.assertEqual(r["estado"], doctor.OK)


class Cambiarlo(EnUnRepositorio):
    def test_lo_dicho_a_mano_no_sale_de_aqui(self):
        r = self.cambiar("del-crm", "responsable", "Ana Pérez")
        self.assertEqual((r["valor"], r["antes"], r["capas"]["conflicto"]["valor"]), ("Ana Pérez", "", "Bruno Soto"))
        self.assertIn("asignado: Bruno Soto", self.doc("del-crm").read_text())
        r = self.cambiar("del-crm", "responsable", "")
        self.assertTrue(r["deshecho"], "deshacer lo deja como estaba")
        self.assertEqual((r["capas"]["de"], self.llamadas()), ("asignado", []))

    def test_escribir_a_mano_lo_mismo_que_la_capa_vale(self):
        r = self.cambiar("del-crm", "responsable", "Bruno Soto")
        self.assertEqual((r["cambio"], r["capas"]["de"], r["capas"].get("conflicto")), (True, "mano", None))

    def test_una_capa_no_se_cambia_por_su_cuenta(self):
        for campo, dice in (("asignado", "una capa de «responsable»"), ("propietario", "lo manda el CRM")):
            with self.subTest(campo=campo), self.assertRaises(ErrorDeServicio) as e:
                self.cambiar("difiere", campo, "Ana Pérez")
            self.assertEqual(e.exception.codigo, 403)
            self.assertIn(dice, str(e.exception))
        self.assertEqual(self.llamadas(), [])


class ResolverUnConflicto(EnUnRepositorio):
    def test_actualizar_lleva_lo_dicho_a_mano_y_lo_deja(self):
        r = self.resolver("difiere", "actualizar")
        self.assertEqual((r["campo"], r["valor"], r["orden"]), ("asignado", "Ana Pérez", "CRM 4949: asignado = Ana Pérez"))
        self.assertEqual((r["capas"]["de"], r["capas"].get("conflicto")), ("mano", None))
        self.assertEqual(self.llamadas()[0]["args"][1:4], ["asignado", "Ana Pérez", "Bruno Soto"])
        self.assertIn("responsable: Ana Pérez   # lo dijo en la reunión\nasignado: Ana Pérez\n", self.doc("difiere").read_text())
        # allá cambia después: un conflicto nuevo, y no un cambio callado
        self.doc("difiere").write_text(self.doc("difiere").read_text().replace("asignado: Ana Pérez", "asignado: Dora Gil"))
        self.assertEqual(self.ver("difiere")["capas"]["conflicto"]["valor"], "Dora Gil")

    def test_si_difiere_el_propietario_se_actualiza_la_que_va_arriba(self):
        r = self.resolver("sin-asignar", "actualizar", capa="Carla Díaz")
        self.assertEqual((r["campo"], r["capas"].get("conflicto")), ("asignado", None))
        self.assertIn("propietario: Carla Díaz", self.doc("sin-asignar").read_text())

    def test_si_la_otra_fuente_no_lo_toma_nada_cambia(self):
        self.cambiar("difiere", "responsable", "Rechazada")
        antes = self.doc("difiere").read_text()
        with self.assertRaises(ErrorDeServicio) as e:
            self.resolver("difiere", "actualizar", mano="Rechazada")
        self.assertEqual((e.exception.codigo, self.doc("difiere").read_text()), (502, antes))
        self.assertIn("el CRM no lo acepta", str(e.exception))

    def test_a_proposito_y_vuelve_si_algo_cambia(self):
        antes = self.doc("difiere").read_text()
        r = self.resolver("difiere", "a_proposito")
        self.assertTrue(r["capas"]["conflicto"]["a_proposito"])
        self.assertIn("lo dijo en la reunión\nresponsable_a_proposito: Ana Pérez en vez de Bruno Soto\nasignado:", self.doc("difiere").read_text(),
                      "al lado de su campo, y se lee")
        self.assertTrue(self.resolver("difiere", "avisar")["deshecho"])
        self.assertEqual(self.doc("difiere").read_text(), antes)
        self.resolver("difiere", "a_proposito")
        self.cambiar("difiere", "responsable", "Dora Gil")
        self.assertFalse(self.ver("difiere")["capas"]["conflicto"]["a_proposito"], "cambió lo dicho a mano")
        self.cambiar("difiere", "responsable", "Ana Pérez")
        self.doc("difiere").write_text(self.doc("difiere").read_text().replace("asignado: Bruno Soto", "asignado: Dora Gil"))
        self.assertFalse(self.ver("difiere")["capas"]["conflicto"]["a_proposito"], "cambió la otra fuente")
        self.assertEqual(self.llamadas(), [])

    def test_con_otro_par_no_se_hace_nada(self):
        version = campos.de_unidad(self.ctx(), "negocios/difiere")[1]
        self.doc("difiere").write_text(self.doc("difiere").read_text().replace("Bruno Soto", "Dora Gil"))
        for kw in ({}, {"capa": "Dora Gil", "version": version}, {"mano": "Otra", "capa": "Dora Gil"}):
            with self.subTest(kw=kw), self.assertRaises(ErrorDeServicio) as e:
                self.resolver("difiere", "actualizar", **kw)
            self.assertEqual((e.exception.codigo, e.exception.datos["capas"]["conflicto"]["valor"]), (409, "Dora Gil"))
        with self.assertRaises(ErrorDeServicio) as e:
            self.resolver("coincide", "a_proposito", mano="José Soto")
        self.assertEqual((e.exception.codigo, self.llamadas()), (409, []))

    def test_lo_que_no_se_puede(self):
        with self.assertRaises(ErrorDeServicio) as e:
            self.resolver("difiere", "borrar")
        self.assertEqual(e.exception.codigo, 422)
        ruta = self.raiz / ".telar" / "perfil.yaml"
        ruta.write_text("\n".join(x for x in ruta.read_text().splitlines() if "al_cambiar" not in x) + "\n")
        self.assertEqual(self.ver("difiere")["capas"]["conflicto"]["actualiza"], "")
        with self.assertRaises(ErrorDeServicio) as e:
            self.resolver("difiere", "actualizar")
        self.assertEqual(e.exception.codigo, 422)
        self.assertTrue(self.resolver("difiere", "a_proposito")["cambio"])

    def test_el_commit_es_de_ese_archivo(self):
        r = self.resolver("difiere", "a_proposito", diferido=False)
        self.assertIn(r["commit"], ("commiteado", "subido"))
        self.assertEqual(sh(self.raiz, "show", "--name-only", "--format=", "HEAD").split(), ["negocios/difiere/README.md"])


class PorFuera(EnUnRepositorio):
    def orden(self, *args) -> tuple[int, str]:
        from telar.ordenes import objeto

        salida = io.StringIO()
        with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(salida):
            codigo = objeto.main(list(args), self.ctx())
        return codigo, salida.getvalue()

    def test_la_cli(self):
        codigo, dice = self.orden("proyecto:negocios/difiere")
        self.assertEqual(codigo, 0, dice)
        self.assertIn("campo responsable: Ana Pérez  (a mano)  · CRM: asignado a dice «Bruno Soto»", dice)
        codigo, dice = self.orden("proyecto:negocios/difiere", "campo", "responsable", "--a-proposito")
        self.assertEqual(codigo, 0, dice)
        self.assertTrue(self.ver("difiere")["capas"]["conflicto"]["a_proposito"])
        self.assertNotEqual(self.orden("proyecto:negocios/coincide", "campo", "responsable", "--a-proposito")[0], 0, "sin conflicto")
        self.assertNotEqual(self.orden("proyecto:negocios/difiere", "campo", "responsable", "Ana", "--a-proposito")[0], 0)

    def test_desde_la_configuracion_no_se_pierden(self):
        from telar import perfil_campos

        ruta = self.raiz / ".telar" / "perfil.yaml"
        perfil_campos.cambiar(self.ctx(), "", "negocio", "responsable", {"vacio": "nadie"}, diferido=False)
        self.assertIn("vacio: nadie", ruta.read_text())
        self.assertIn("capas: [asignado, propietario]", ruta.read_text())
        antes = ruta.read_text()
        with self.assertRaises(ErrorDeServicio) as e:
            perfil_campos.quitar(self.ctx(), "", "negocio", "asignado", diferido=False)
        self.assertIn("«asignado» no es otro campo", str(e.exception))
        self.assertEqual(ruta.read_text(), antes, "quitar una capa que otro usa no se escribe")

    @unittest.skipUnless(HAY_FASTAPI, "sin fastapi")
    def test_la_api(self):
        from fastapi.testclient import TestClient

        from telar import api

        c = TestClient(api.app)
        u = {x["ruta"]: x for x in c.get("/proyectos").json()["proyectos"]}["negocios/difiere"]
        self.assertEqual((u["valores"]["responsable"], u["capas"]["responsable"]["conflicto"]["actualiza"]), ("Ana Pérez", "asignado"))
        ruta = "/objetos/proyecto:negocios/difiere/campos/responsable/conflicto"
        r = c.post(ruta, json={"hacer": "actualizar", "mano": "Ana Pérez", "capa": "Otro", "version": u["version"]})
        self.assertEqual((r.status_code, r.json()["capas"]["conflicto"]["valor"], self.llamadas()), (409, "Bruno Soto", []))
        r = c.post(ruta, json={"hacer": "actualizar", "mano": "Ana Pérez", "capa": "Bruno Soto", "version": u["version"]})
        self.assertEqual((r.status_code, r.json()["orden"]), (200, "CRM 4949: asignado = Ana Pérez"), r.text)
        self.assertEqual(c.post("/objetos/hilo:Faro/campos/x/conflicto", json={"hacer": "avisar"}).status_code, 404)


if __name__ == "__main__":
    unittest.main()
