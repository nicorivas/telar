"""Los programas (telar.programas): unidades que juntan proyectos y no son uno. Cómo los declara el perfil (`programa:
true` en un arquetipo; uno solo, con un arquetipo cuya ruta es su carpeta, antes del que también la abarca), que no
salgan en la lista de proyectos (`telar proyectos`, `GET /proyectos`) y sigan siendo objetos (`telar objeto`, ⌘K), y el
campo `referencia` con que cada proyecto dice el suyo: sus valores, lo que se escribe (el nombre de su carpeta) y lo
que se muestra (su nombre).

Sobre un repositorio de juguete, con otro adentro (el de un equipo, de `[repos]`): nada de lo de verdad se lee ni se
escribe."""

from __future__ import annotations

import contextlib
import io
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from datetime import date
from pathlib import Path

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import campos
from telar import config as cfg
from telar import perfil as mod_perfil
from telar.servicios import ErrorDeServicio

HOY = date(2026, 11, 27)

#: el perfil del repositorio del equipo: un programa suelto (su carpeta, entre las iniciativas), otro arquetipo entero
#: de programas, y el campo `programa` en las iniciativas y los proyectos
PERFIL = """version: 1
nombre: equipo
arquetipos:
  programa:
    ruta: "iniciativas/huerta/"
    programa: true
    etiqueta: "{titulo}"
    secciones: &secciones
      titulo: {tipo: linea, encabezado: '^#\\s+(.+)$'}
  iniciativa:
    ruta: "iniciativas/*/"
    secciones: *secciones
    campos:
      programa: {tipo: referencia, vacio: sin programa}
  plan:
    ruta: "planes/*/"
    programa: true
    secciones: *secciones
  proyecto:
    ruta: "proyectos/*/"
    secciones: *secciones
    campos:
      programa: {tipo: referencia, vacio: sin programa}
      plan: {tipo: referencia, a: plan, nombre: plan}
"""

FICHAS = {
    "iniciativas/huerta": "# Huerta comunitaria\n\nUn programa: junta las iniciativas del huerto.\n",
    "iniciativas/riego": '---\nprograma: "huerta"\n---\n# Riego por goteo\n',
    "iniciativas/semillas": "---\nestado: idea\n---\n# Banco de semillas\n",
    "iniciativas/compost": "---\nprograma: iniciativas/huerta\n---\n# Compostera\n",
    "planes/invierno": "# Plan de invierno\n",
    "planes/verano": "# Plan de verano\n",
    "proyectos/cerco": "---\nprograma: sin-esto\n---\n# Cerco\n",
}


def sh(carpeta: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(carpeta), *args], check=True, capture_output=True, text=True).stdout


class LaDeclaracion(Prueba):
    def test_programa_en_un_arquetipo(self):
        p = mod_perfil.desde_dict({"arquetipos": {"programa": {"ruta": "a/b/", "programa": True}, "x": {"ruta": "a/*/"}}})
        self.assertTrue(p.arquetipo("programa").programa)
        self.assertFalse(p.arquetipo("x").programa)
        with self.assertRaises(mod_perfil.ErrorDePerfil):
            mod_perfil.desde_dict({"arquetipos": {"x": {"ruta": "a/*/", "programa": "sí"}}})

    def test_una_referencia(self):
        (c,) = campos.leer({"programa": {"tipo": "referencia", "vacio": "sin programa"}})
        self.assertEqual((c.tipo, c.a, c.valores), ("referencia", (), ()))
        (c,) = campos.leer({"plan": {"tipo": "referencia", "a": "plan"}})
        self.assertEqual(c.a, ("plan",))
        for mala in ({"tipo": "referencia", "valores": ["x"]}, {"tipo": "lista", "valores": ["x"], "a": "plan"},
                     {"tipo": "referencia", "a": [""]}):
            with self.subTest(mala=mala), self.assertRaises(campos.ErrorDeCampos):
                campos.leer({"programa": mala})
        e = campos.declaracion(c)
        self.assertEqual((e["tipo"], e["a"], e["valores"]), ("referencia", ["plan"], []))

    def test_sin_resolver_no_hay_a_que_apuntar(self):
        (c,) = campos.leer({"programa": {"tipo": "referencia", "vacio": "sin programa"}})
        with self.assertRaises(ErrorDeServicio) as e:
            campos.valor_de(c, "huerta")
        self.assertEqual(e.exception.codigo, 422)
        self.assertEqual(campos.valor_de(c, ""), "", "con `vacio`, se quita")


@unittest.skipUnless(shutil.which("git"), "sin git")
class EnUnRepositorio(Prueba):
    """La casa, y adentro el repositorio de un equipo (de `[repos]`) con su perfil."""

    def setUp(self):
        super().setUp()
        self.base = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.base, ignore_errors=True)
        origen, self.equipo = self.base / "equipo.git", self.base / "casa" / "equipo"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(origen)], check=True)
        subprocess.run(["git", "clone", "-q", str(origen), str(self.equipo)], check=True, capture_output=True)
        sh(self.equipo, "config", "user.email", "x@x"), sh(self.equipo, "config", "user.name", "x")
        sh(self.equipo, "checkout", "-q", "-b", "main")
        (self.equipo / ".telar").mkdir()
        (self.equipo / ".telar" / "perfil.yaml").write_text(PERFIL)
        for ruta, texto in FICHAS.items():
            (self.equipo / ruta).mkdir(parents=True)
            (self.equipo / ruta / "README.md").write_text(texto)
        sh(self.equipo, "add", "."), sh(self.equipo, "commit", "-qm", "inicio"), sh(self.equipo, "push", "-q", "-u", "origin", "main")
        self.config_ruta = self.base / "config.toml"
        self.config_ruta.write_text(f'raiz = "{self.base / "casa"}"\nestado = "{self.base / "estado"}"\n\n'
                                    f'[repos.equipo]\nruta = "{self.equipo}"\n')
        os.environ["TELAR_CONFIG"] = str(self.config_ruta)
        self.addCleanup(campos.commitear_ya)

    def ctx(self):
        from telar.cli import Contexto

        return Contexto(config=cfg.cargar(self.config_ruta))

    def ficha(self, ruta: str) -> str:
        return (self.equipo / ruta / "README.md").read_text()

    def test_el_programa_suelto_gana_a_las_iniciativas(self):
        from telar import lectura

        ctx = self.ctx()
        unidades = lectura.indice(ctx.perfil, ctx.config.raiz)
        self.assertEqual(unidades["equipo/iniciativas/huerta"][0].nombre, "programa", "su arquetipo va antes: gana")
        self.assertEqual(unidades["equipo/iniciativas/riego"][0].nombre, "iniciativa")

    def test_los_programas_no_van_en_la_lista(self):
        from telar.servicios import proyectos

        r = proyectos.lista(self.ctx())
        rutas = [p.model_dump()["ruta"] for p in r.proyectos]
        self.assertEqual(sorted(rutas), ["equipo/iniciativas/compost", "equipo/iniciativas/riego", "equipo/iniciativas/semillas",
                                         "equipo/proyectos/cerco"], "ni el suelto ni los del arquetipo de programas")
        self.assertEqual([(p["ruta"], p["clave"], p["nombre"], p["arquetipo"]) for p in r.programas], [
            ("equipo/iniciativas/huerta", "huerta", "Huerta comunitaria", "programa"),
            ("equipo/planes/invierno", "invierno", "Plan de invierno", "plan"),
            ("equipo/planes/verano", "verano", "Plan de verano", "plan"),
        ])
        self.assertEqual(r.programas[0]["direccion"], "proyecto:equipo/iniciativas/huerta")
        # su columna: la declaración, con los programas por valores, y lo que dice cada uno
        decl = r.campos["iniciativa"]["programa"]
        self.assertEqual(decl["tipo"], "referencia")
        self.assertEqual(decl["valores"], [{"valor": "huerta", "nombre": "Huerta comunitaria"},
                                           {"valor": "invierno", "nombre": "Plan de invierno"},
                                           {"valor": "verano", "nombre": "Plan de verano"}])
        self.assertEqual(decl["sinonimos"]["iniciativas/huerta"], "huerta", "su ruta en su repositorio también vale")
        self.assertEqual(decl["sinonimos"]["equipo/iniciativas/huerta"], "huerta", "y la de la raíz")
        self.assertEqual((decl["vacio"], decl["plural"]), ("sin programa", "programas"))
        valores = {p.model_dump()["ruta"]: p.model_dump()["valores"] for p in r.proyectos}
        self.assertEqual(valores["equipo/iniciativas/riego"]["programa"], "huerta")
        self.assertEqual(valores["equipo/iniciativas/semillas"]["programa"], "")
        # `a`: solo las unidades de ese arquetipo
        self.assertEqual([v["valor"] for v in r.campos["proyecto"]["plan"]["valores"]], ["invierno", "verano"])
        self.assertEqual(r.campos["proyecto"]["plan"]["a"], ["plan"])

    def test_la_cli_los_cuenta_aparte(self):
        from telar.ordenes import proyectos

        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            proyectos.main([], self.ctx())
        texto = salida.getvalue()
        self.assertNotIn("Huerta comunitaria", texto)
        self.assertIn("4 unidades · 3 programas aparte", texto)

    def test_siguen_siendo_objetos(self):
        from telar import objetos
        from telar.servicios import buscar

        o = objetos.ver(self.ctx(), "proyecto:equipo/iniciativas/huerta")
        self.assertEqual(o.titulo, "Huerta comunitaria")
        hallados = [d for d, _ in [(c[0].direccion, c[1]) for c in buscar._proyectos(self.ctx())]]
        self.assertIn("proyecto:equipo/iniciativas/huerta", hallados, "⌘K los encuentra")

    def test_cambiar_el_programa_escribe_el_nombre_de_su_carpeta(self):
        ctx = self.ctx()
        r = campos.cambiar_unidad(ctx, "equipo/iniciativas/semillas", "programa", "Huerta comunitaria", hoy=HOY, diferido=False)
        self.assertEqual((r["valor"], r["antes"]), ("huerta", ""))
        self.assertIn("\nprograma: huerta\n", self.ficha("iniciativas/semillas"), "por su nombre, se escribe su clave")
        r = campos.cambiar_unidad(self.ctx(), "equipo/iniciativas/semillas", "programa", "iniciativas/huerta", hoy=HOY, diferido=False)
        self.assertFalse(r["cambio"], "su ruta vale lo mismo")
        r = campos.cambiar_unidad(self.ctx(), "equipo/iniciativas/semillas", "programa", "", hoy=HOY, diferido=False)
        self.assertEqual(r["valor"], "")
        with self.assertRaises(ErrorDeServicio) as e:
            campos.cambiar_unidad(self.ctx(), "equipo/iniciativas/semillas", "programa", "otoño", hoy=HOY, diferido=False)
        self.assertEqual(e.exception.codigo, 422)
        self.assertEqual(e.exception.datos["valores"], ["huerta", "invierno", "verano"])
        with self.assertRaises(ErrorDeServicio):
            campos.cambiar_unidad(self.ctx(), "equipo/proyectos/cerco", "plan", "huerta", hoy=HOY, diferido=False)

    def test_el_objeto_lo_muestra_con_su_nombre(self):
        from telar import objetos

        e = objetos.ver(self.ctx(), "proyecto:equipo/iniciativas/compost").editables["programa"]
        self.assertEqual(e["valor"], "iniciativas/huerta", "lo escrito, tal cual: la página lo lee por su sinónimo")
        self.assertEqual(e["sinonimos"]["iniciativas/huerta"], "huerta")
        fuera = objetos.ver(self.ctx(), "proyecto:equipo/proyectos/cerco").editables["programa"]
        self.assertEqual(fuera["valor"], "sin-esto", "uno que no es un programa se ve como está")

    def test_dos_carpetas_que_se_llaman_igual_van_por_su_ruta(self):
        (self.equipo / "planes" / "huerta").mkdir()
        (self.equipo / "planes" / "huerta" / "README.md").write_text("# Otra huerta\n")
        from telar import programas

        claves = {p["ruta"]: p["clave"] for p in programas.de(self.ctx())}
        self.assertEqual(claves["equipo/iniciativas/huerta"], "iniciativas/huerta")
        self.assertEqual(claves["equipo/planes/huerta"], "planes/huerta")
        self.assertEqual(claves["equipo/planes/verano"], "verano")

    def test_el_perfil_lo_dice(self):
        from telar.ordenes import perfil

        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            perfil.main(["--json"], self.ctx())
        datos = json.loads(salida.getvalue())
        de_cada = {a["nombre"]: a["programa"] for a in datos["arquetipos"]}
        self.assertEqual({k: de_cada[k] for k in ("programa", "iniciativa", "plan", "proyecto")},
                         {"programa": True, "iniciativa": False, "plan": True, "proyecto": False})


if __name__ == "__main__":
    unittest.main()
