"""Los valores de un campo (y las `areas`) que salen de un YAML del repositorio (telar.vocabularios): leerlos, lo que pasa si
no se leen, cambiarlos en ese archivo sin tocar lo demás (telar.perfil_yaml.con_lista, telar.perfil_campos) y que la página se
entere si cambia. Todo con un repositorio de juguete."""

from __future__ import annotations

import contextlib
import io
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import yaml
from comun import HAY_FASTAPI, Prueba  # (pone src/ en el camino)

from telar import cambios, campos, perfil, perfil_campos, perfil_yaml, vigilancia
from telar import config as cfg
from telar.ordenes import doctor
from telar.servicios import ErrorDeServicio

#: en bloque y en línea, textos y mapas, con claves que no son de telar, comentarios y líneas en blanco
LISTAS = """\
# Las listas del huerto.   (las validan sus scripts)

areas:   # en su orden
- valor: Norte
  nombre: Cerros del norte
  descripcion: la ladera, con sombra   # de los scripts
  encargados: [Ines, Leo]

# la de abajo
- valor: Sur
  descripcion: 'el bajo'
- valor: "Vivero"

estados: [idea, 'agendada',  dada]   # los de una charla
clases:
  # parte aquí
  - idea
  - { valor: en curso,  clase: curso, color: verde }   # con su clase
  - {valor: dada, nombre: ya se dio}
turnos:
  - { valor: mañana, sinonimos: [am, temprano], horas: 4 }
  - { valor: tarde, sinonimos: [pm] }
  - valor: noche   # solo el riego
    sinonimos: [oscuro]
  - { valor: feriado }
otra: { x: 1 }
"""
PERFIL = """\
version: 1
nombre: huerto
areas: { de: docs/listas.yaml, lista: areas }   # del repositorio
arquetipos:
  charla:
    ruta: "charlas/*/"
    campos:
      # cómo va
      estado: { tipo: lista, valores: { de: docs/listas.yaml, lista: estados }, sinonimos: { hecha: dada }, vacio: sin estado }
      fase:
        tipo: lista
        valores:
          - uno
          - dos
        vacio: sin fase
      sala: { tipo: lista, valores: [chica, grande], vacio: sin sala }
  obra:
    ruta: "obras/*/"
"""


def valores(texto: str, lista: str) -> list:
    return yaml.safe_load(texto)[lista]


def dichos(texto: str, lista: str) -> list[dict]:
    """Los valores de una lista como los manda la página: solo lo de telar."""
    return [perfil_yaml._dice(x) for x in valores(texto, lista)]


class LaLista(Prueba):
    """El escritor (telar.perfil_yaml.con_lista): solo las líneas de lo que cambia."""

    def test_agregar(self):
        t = perfil_yaml.con_lista(LISTAS, "areas", [*dichos(LISTAS, "areas"), {"valor": "Río"}])
        self.assertEqual(t, LISTAS.replace('- valor: "Vivero"\n', '- valor: "Vivero"\n- valor: Río\n'), "un mapa, como sus vecinos")
        t = perfil_yaml.con_lista(LISTAS, "estados", [*dichos(LISTAS, "estados"), {"valor": "a: b"}])
        self.assertEqual(t, LISTAS.replace("dada]   #", 'dada, "a: b"]   #'))
        t = perfil_yaml.con_lista(LISTAS, "clases", [{"valor": "nueva"}, *dichos(LISTAS, "clases")])
        self.assertEqual(valores(t, "clases")[0], "nueva")
        self.assertEqual(len(t.splitlines()), len(LISTAS.splitlines()) + 1)

    def test_quitar_se_lleva_lo_suyo(self):
        a = dichos(LISTAS, "areas")
        t = perfil_yaml.con_lista(LISTAS, "areas", [a[0], a[2]])
        self.assertEqual(t, LISTAS.replace("\n# la de abajo\n- valor: Sur\n  descripcion: 'el bajo'\n", ""))

    def test_renombrar_conserva_lo_demas_que_dice(self):
        a = dichos(LISTAS, "areas")
        t = perfil_yaml.con_lista(LISTAS, "areas", [{**a[0], "valor": "Cerro"}, *a[1:]], {"Norte": "Cerro"})
        self.assertEqual(t, LISTAS.replace("- valor: Norte", "- valor: Cerro"))
        t = perfil_yaml.con_lista(LISTAS, "areas", [*a[:2], {"valor": "VIVERO"}])
        self.assertEqual(t, LISTAS.replace('"Vivero"', '"VIVERO"'), "solo en mayúsculas es el mismo, con sus comillas")
        e = dichos(LISTAS, "estados")
        t = perfil_yaml.con_lista(LISTAS, "estados", [e[0], {"valor": "con fecha"}, e[2]], {"agendada": "con fecha"})
        self.assertEqual(t, LISTAS.replace("'agendada'", "'con fecha'"))

    def test_sin_decir_que_se_renombra_es_otro(self):
        a = dichos(LISTAS, "areas")
        t = perfil_yaml.con_lista(LISTAS, "areas", [{"valor": "Cerro"}, *a[1:]])
        self.assertEqual(valores(t, "areas")[0], {"valor": "Cerro"}, "no hereda la descripción del que se fue")

    def test_ordenar(self):
        a = dichos(LISTAS, "areas")
        t = perfil_yaml.con_lista(LISTAS, "areas", [a[2], a[0], a[1]])
        self.assertEqual(valores(t, "areas"), [valores(LISTAS, "areas")[i] for i in (2, 0, 1)])
        self.assertEqual(sorted(t.splitlines()), sorted(LISTAS.splitlines()), "las mismas líneas")
        self.assertEqual(perfil_yaml.con_lista(t, "areas", a), LISTAS, "y de vuelta, byte a byte")

    def test_el_nombre_y_la_clase(self):
        a = dichos(LISTAS, "areas")
        t = perfil_yaml.con_lista(LISTAS, "areas", [{"valor": "Norte"}, {**a[1], "clase": "curso"}, a[2]])
        self.assertEqual(t, LISTAS.replace("  nombre: Cerros del norte\n", "").replace("'el bajo'\n", "'el bajo'\n  clase: curso\n"))
        c = dichos(LISTAS, "clases")
        t = perfil_yaml.con_lista(LISTAS, "clases", [{**c[0], "clase": "idea"}, {**c[1], "clase": "pausa"}, {"valor": "dada"}])
        self.assertEqual(t, LISTAS.replace("  - idea\n", "  - { valor: idea, clase: idea }\n").replace("clase: curso,", "clase: pausa,")
                         .replace("{valor: dada, nombre: ya se dio}", "{valor: dada}"))

    def test_varios_a_la_vez(self):
        a = dichos(LISTAS, "areas")
        t = perfil_yaml.con_lista(LISTAS, "areas", [{"valor": "Río"}, {**a[1], "valor": "Bajo"}, a[0]], {"Sur": "Bajo"})
        norte, sur, _ = valores(LISTAS, "areas")
        self.assertEqual(valores(t, "areas"), [{"valor": "Río"}, {**sur, "valor": "Bajo"}, norte])
        self.assertEqual(t[t.index("estados:"):], LISTAS[LISTAS.index("estados:"):])

    def test_las_formas_del_archivo(self):
        for texto in (LISTAS.replace("\n", "\r\n"), LISTAS.rstrip("\n"), "estados:\n- idea\n- dada"):
            e = dichos(texto, "estados")
            t = perfil_yaml.con_lista(texto, "estados", [*e, {"valor": "x"}])
            self.assertEqual(perfil_yaml.con_lista(t, "estados", e), texto)

    def test_lo_que_no_sabe_se_niega(self):
        ancla = "a: &a [x, y]\nb: *a\n"
        comentada = "a: [x, # uno\n  y]\n"
        for texto, lista in ((ancla, "b"), (ancla, "nada"), (comentada, "a"), ("a: []\n", "a"), ("a: {x: 1}\n", "a"), ("- x\n", "a")):
            with self.subTest(texto=texto), self.assertRaises(perfil.ErrorDePerfil):
                perfil_yaml.con_lista(texto, lista, [{"valor": "x"}, {"valor": "z"}])
        with self.assertRaises(perfil.ErrorDePerfil):
            perfil_yaml.con_lista(LISTAS, "estados", [])


class ConRepositorio(Prueba):
    """La raíz es un repositorio de juguete, con su perfil y sus listas."""

    def setUp(self):
        super().setUp()
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.addCleanup(self.sin_commits_que_esperen)
        self.raiz = Path(t.name).resolve() / "huerto"
        self.listas, self.perfil = self.raiz / "docs/listas.yaml", self.raiz / ".telar/perfil.yaml"
        for ruta, texto in ((self.listas, LISTAS), (self.perfil, PERFIL), (self.raiz / "obras/x/README.md", "# X\n"),
                            *((self.raiz / f"charlas/{n}/README.md", f"---\nestado: {e}\narea: {a}\n---\n\n# {n}\n")
                              for n, e, a in (("uno", "idea", "Norte"), ("dos", "dada", "Sur"), ("tres", "hecha", "Otra")))):
            ruta.parent.mkdir(parents=True, exist_ok=True)
            ruta.write_text(texto)
        (self.raiz.parent / "c.toml").write_text(f'raiz = "{self.raiz}"\nestado = "{self.raiz.parent / "estado"}"\n')
        git = {"GIT_AUTHOR_NAME": "a", "GIT_AUTHOR_EMAIL": "a@x", "GIT_COMMITTER_NAME": "a", "GIT_COMMITTER_EMAIL": "a@x",
               "TELAR_CONFIG": str(self.raiz.parent / "c.toml")}
        parche = mock.patch.dict(os.environ, git)
        parche.start()
        self.addCleanup(parche.stop)
        self.sh("init", "-q", "-b", "main")
        self.sh("add", ".")
        self.sh("commit", "-qm", "el huerto")

    @staticmethod
    def sin_commits_que_esperen() -> None:
        with campos._candado_pendientes:
            for p in campos._pendientes.values():
                p.reloj.cancel()
            campos._pendientes.clear()

    def sh(self, *a: str) -> str:
        return subprocess.run(["git", "-C", str(self.raiz), *a], check=True, capture_output=True, text=True).stdout

    def ctx(self):
        from telar.cli import Contexto

        return Contexto(config=cfg.cargar(self.raiz.parent / "c.toml"))

    def campo(self, clave: str, arquetipo: str = "charla") -> dict:
        (repo,) = perfil_campos.para_la_configuracion(self.ctx())
        return next(c for a in repo["carpetas"] if a["arquetipo"] == arquetipo for c in a["campos"] if c["clave"] == clave)

    def cambiar(self, clave: str, valores_: list, version: str = "", **kw) -> dict:
        kw.setdefault("subir", False)
        return perfil_campos.cambiar(self.ctx(), "", "charla", clave, {"valores": valores_}, version, **kw)

    def negado(self, codigo: int, hacer, dice: str = "") -> ErrorDeServicio:
        with self.assertRaises(ErrorDeServicio) as e:
            hacer()
        self.assertEqual(e.exception.codigo, codigo, str(e.exception))
        self.assertIn(dice, str(e.exception))
        return e.exception


class Leer(ConRepositorio):
    def test_textos_y_mapas(self):
        ctx = self.ctx()
        eds, _ = campos.de_unidad(ctx, "charlas/uno")
        self.assertEqual([v["valor"] for v in eds["estado"]["valores"]], ["idea", "agendada", "dada"])
        self.assertEqual(eds["area"]["valores"][:3], [{"valor": "Norte", "nombre": "Cerros del norte"}, {"valor": "Sur"}, {"valor": "Vivero"}])
        self.assertIn({"valor": "Otra"}, eds["area"]["valores"], "las áreas siguen abiertas: ofrece lo que ya se usa")
        self.assertEqual(ctx.perfil.areas, ("Norte", "Sur", "Vivero"))
        self.assertNotIn("solo_lectura", eds["estado"])

    def test_la_clase_de_un_valor(self):
        self.perfil.write_text(PERFIL.replace("lista: estados }", "lista: clases }"))
        eds, _ = campos.de_unidad(self.ctx(), "charlas/uno")
        self.assertEqual(eds["estado"]["valores"], [{"valor": "idea", "clase": "idea"}, {"valor": "en curso", "clase": "curso"},
                                                    {"valor": "dada", "nombre": "ya se dio"}])

    def test_solo_se_escribe_uno_de_la_lista(self):
        self.negado(422, lambda: campos.cambiar_unidad(self.ctx(), "charlas/uno", "estado", "volando"), "idea, agendada, dada")
        campos.cambiar_unidad(self.ctx(), "charlas/uno", "estado", "hecha", diferido=False)
        self.assertIn("estado: dada\n", (self.raiz / "charlas/uno/README.md").read_text(), "el sinónimo es del perfil")

    def test_lo_que_falta_o_no_calza(self):
        casos = {"no está ese archivo": None, "YAML mal formado": "estados: [", "se esperaba un mapa": "- idea\n",
                 "no tiene una lista «estados» (tiene fases)": "fases: [x]\n", "«estados» no es una lista": "estados: idea\n",
                 "«estados» está vacía": "estados: []\n", "estados[1]: le falta `valor`": "estados: [idea, {nombre: x}]\n",
                 "estados[0]: se esperaba un texto": "estados: [yes]\n", "«Idea» va dos veces": "estados: [idea, Idea]\n",
                 "estados[0].clase": "estados: [{valor: idea, clase: rara}]\n"}
        uno = self.raiz / "charlas/uno/README.md"
        antes = uno.read_text()
        for dice, texto in casos.items():
            with self.subTest(dice=dice):
                self.listas.unlink(missing_ok=True) if texto is None else self.listas.write_text(texto)
                ctx = self.ctx()
                eds, _ = campos.de_unidad(ctx, "charlas/uno")
                self.assertEqual((eds["estado"]["valores"], eds["estado"]["valor"]), ([], "idea"), "lo escrito se ve")
                self.assertIn(dice, eds["estado"]["solo_lectura"])
                self.assertIn("docs/listas.yaml", eds["estado"]["solo_lectura"])
                self.negado(403, lambda: campos.cambiar_unidad(ctx, "charlas/uno", "estado", "dada"), dice)
                (r,) = [x for x in doctor._vocabularios(ctx) if "charla.estado" in x["dice"]]
                self.assertEqual(r["estado"], doctor.FALLA)
                self.assertIn(dice, r["dice"])
                self.assertIn(str(self.listas), r["arreglo"])
                f = self.campo("estado")["fuente"]
                self.assertEqual((f["se_cambia"], dice in f["error"]), (False, True))
        self.assertEqual(uno.read_text(), antes)

    def test_las_areas_sin_archivo_no_ofrecen_ni_aceptan_nada(self):
        self.listas.unlink()
        ctx = self.ctx()
        eds, _ = campos.de_unidad(ctx, "charlas/uno")
        self.assertEqual((eds["area"]["valores"], eds["area"]["valor"]), ([], "Norte"), "ni lo que ya se usa")
        self.negado(403, lambda: campos.cambiar_unidad(ctx, "charlas/uno", "area", "Nueva"), "no está ese archivo")
        self.assertEqual((ctx.perfil.areas, "fase" in eds), ((), True), "y el resto del perfil sirve")

    def test_una_declaracion_mal_escrita_es_un_error_del_perfil(self):
        for mala in ("{ de: docs/listas.yaml }", "{ de: /etc/x.yaml, lista: a }", "{ de: ../x.yaml, lista: a }", "{ de: x, lista: a, y: 1 }",
                     "{ de: x, lista: 3 }"):
            for texto in (PERFIL.replace("{ de: docs/listas.yaml, lista: estados }", mala), PERFIL.replace("{ de: docs/listas.yaml, lista: areas }", mala)):
                self.perfil.write_text(texto)
                with self.subTest(mala=mala), self.assertRaises(perfil.ErrorDePerfil):
                    self.ctx().perfil
        with self.assertRaisesRegex(campos.ErrorDeCampos, "solo un campo del perfil"):
            campos.leer({"x": {"tipo": "lista", "valores": {"de": "x.yaml", "lista": "a"}}})

    def test_un_enlace_que_sale_del_repositorio_no_se_lee(self):
        fuera = self.raiz.parent / "fuera.yaml"
        fuera.write_text("estados: [x]\n")
        self.listas.unlink()
        self.listas.symlink_to(fuera)
        self.assertIn("sale del repositorio", self.campo("estado")["fuente"]["error"])

    def test_un_sinonimo_suelto_no_rompe_el_perfil(self):
        self.listas.write_text(LISTAS.replace("  dada]", "  contada]"))
        (r,) = doctor._vocabularios(self.ctx())
        self.assertEqual(r["estado"], doctor.AVISO)
        self.assertIn("hecha → dada", r["dice"])
        eds, _ = campos.de_unidad(self.ctx(), "charlas/tres")
        self.assertEqual(eds["estado"]["valor"], "hecha")

    def test_la_vigilancia_ve_que_el_archivo_cambio(self):
        vistas: dict = {}
        config = self.ctx().config
        mirar = lambda: vigilancia._perfiles(config, vistas)  # noqa: E731
        antes = mirar()
        with mock.patch.object(perfil_campos, "fuentes", side_effect=AssertionError("el perfil no cambió: no se relee")):
            self.assertEqual(mirar(), antes)
            self.listas.write_text(LISTAS + "# más\n")
            ahora = mirar()
            self.assertEqual(cambios.tocadas(antes, ahora), [""])
            self.listas.unlink()
            self.assertEqual(cambios.tocadas(ahora, mirar()), [""], "y que ya no está")
        self.perfil.write_text(PERFIL.replace("docs/listas.yaml", "docs/otra.yaml"))
        antes = mirar()
        (self.raiz / "docs/otra.yaml").write_text(LISTAS)
        self.assertEqual(cambios.tocadas(antes, mirar()), [""], "y que aparece el que faltaba")


class SinonimosYExcepto(ConRepositorio):
    """Los sinónimos que dice el archivo, y un campo que deja afuera algunos valores de la lista."""

    def setUp(self):
        super().setUp()
        self.perfil.write_text(PERFIL.replace("valores: [chica, grande], vacio: sin sala }",
            "valores: { de: docs/listas.yaml, lista: turnos, excepto: [Noche, feriado] }, sinonimos: { siesta: tarde, am: tarde }, vacio: sin sala }"))
        self.sh("commit", "-qam", "los turnos")

    def test_se_ofrecen_los_demas_y_se_suman_los_sinonimos(self):
        eds, _ = campos.de_unidad(self.ctx(), "charlas/uno")
        self.assertEqual([v["valor"] for v in eds["sala"]["valores"]], ["mañana", "tarde"])
        self.assertEqual(eds["sala"]["sinonimos"], {"am": "tarde", "temprano": "mañana", "pm": "tarde", "siesta": "tarde"}, "manda el del perfil")
        for escrito, queda in (("temprano", "mañana"), ("AM", "tarde"), ("siesta", "tarde")):
            campos.cambiar_unidad(self.ctx(), "charlas/uno", "sala", escrito, diferido=False)
            self.assertIn(f"sala: {queda}\n", (self.raiz / "charlas/uno/README.md").read_text())
        for fuera in ("noche", "oscuro", "feriado"):
            self.negado(422, lambda: campos.cambiar_unidad(self.ctx(), "charlas/uno", "sala", fuera), "mañana, tarde")  # noqa: B023

    def test_un_valor_nuevo_del_archivo_se_ofrece_solo(self):
        self.listas.write_text(LISTAS.replace("  - { valor: feriado }", "  - { valor: feriado }\n  - siesta larga"))
        self.assertEqual([v["valor"] for v in self.campo("sala")["valores"]], ["mañana", "tarde", "siesta larga"])

    def test_cambiar_lo_que_se_ve_no_toca_lo_que_queda_afuera(self):
        r = self.cambiar("sala", ["mañana", "tarde", "madrugada"], seco=True)
        self.assertIn("+  - { valor: madrugada }", r["diff"])
        self.cambiar("sala", ["tarde", "mañana"])
        self.assertEqual([x["valor"] for x in valores(self.listas.read_text(), "turnos")], ["tarde", "noche", "feriado", "mañana"])
        self.cambiar("sala", ["mañana", "tarde"])
        self.assertEqual(self.listas.read_text(), LISTAS, "y de vuelta")
        self.cambiar("sala", ["mañana", "ocaso"], renombra={"tarde": "ocaso"})
        self.assertEqual(self.listas.read_text(), LISTAS.replace("{ valor: tarde,", "{ valor: ocaso,"), "con sus sinónimos")
        self.negado(422, lambda: self.cambiar("sala", ["mañana", "noche"]), "`excepto`")

    def test_quitar_el_de_adelante_deja_al_que_no_se_ve(self):
        self.cambiar("sala", ["mañana"])
        self.assertEqual([x["valor"] for x in valores(self.listas.read_text(), "turnos")], ["mañana", "noche", "feriado"])

    def test_lo_que_sobra_lo_dice_el_doctor(self):
        self.listas.write_text(LISTAS.replace("valor: noche ", "valor: velada "))
        dichos_ = [x["dice"] for x in doctor._vocabularios(self.ctx())]
        self.assertTrue(any("`excepto` nombra lo que no está" in x and "Noche" in x for x in dichos_), dichos_)
        self.assertIn("velada", [v["valor"] for v in self.campo("sala")["valores"]])

    def test_lo_que_no_calza(self):
        for dice, texto in (("«am» es sinónimo de «mañana» y de «tarde»", LISTAS.replace("[pm]", "[pm, AM]").replace("«AM»", "«am»")),
                            ("turnos[1].sinonimos: se esperaba una lista", LISTAS.replace("[pm]", "pm"))):
            self.listas.write_text(texto)
            self.assertIn(dice.lower(), self.campo("sala")["fuente"]["error"].lower())
        self.listas.write_text(LISTAS)
        self.perfil.write_text(self.perfil.read_text().replace("[Noche, feriado]", "[mañana, tarde, noche, feriado]"))
        self.assertIn("no deja ningún valor", self.campo("sala")["fuente"]["error"])
        self.perfil.write_text(self.perfil.read_text().replace("[mañana, tarde, noche, feriado]", "noche"))
        with self.assertRaisesRegex(perfil.ErrorDePerfil, "excepto"):
            self.ctx().perfil

    def test_copiarlo_y_cambiar_el_excepto(self):
        f = {"de": "docs/listas.yaml", "lista": "turnos", "excepto": ["Noche", "feriado"]}
        self.assertEqual(perfil_campos.copia(self.ctx(), "", "charla", "sala")["valores"], f)
        self.assertEqual(self.campo("sala")["fuente"]["excepto"], ["Noche", "feriado"])
        antes = self.perfil.read_text()
        perfil_campos.cambiar(self.ctx(), "", "charla", "sala", {"valores": {**f, "excepto": ["noche"]}}, subir=False)
        self.assertEqual(self.perfil.read_text(), antes.replace("[Noche, feriado]", "[noche]"))
        perfil_campos.cambiar(self.ctx(), "", "charla", "sala", {"valores": {k: f[k] for k in ("de", "lista")}}, subir=False)
        self.assertEqual(self.perfil.read_text(), antes.replace(", excepto: [Noche, feriado]", ""))


class Fijos(ConRepositorio):
    """Los que el archivo declara `fijo`: no se quitan ni se renombran desde telar."""

    FIJAS = LISTAS.replace("clase: curso, color", "clase: curso, fijo: lo usan los scripts, color").replace("nombre: ya se dio", "nombre: ya se dio, fijo: true")

    def setUp(self):
        super().setUp()
        self.listas.write_text(self.FIJAS)
        self.perfil.write_text(PERFIL.replace("lista: estados }", "lista: clases }"))
        self.sh("commit", "-qam", "fijos")

    def test_leer(self):
        self.assertEqual(self.campo("estado")["valores"], [{"valor": "idea"}, {"valor": "en curso", "clase": "curso", "fijo": "lo usan los scripts"},
                                                          {"valor": "dada", "nombre": "ya se dio", "fijo": True}])
        self.assertNotIn("fijo", json.dumps(campos.de_unidad(self.ctx(), "charlas/uno")[0]["estado"]["valores"]))
        self.listas.write_text(self.FIJAS.replace("fijo: true", "fijo: false"))
        self.assertNotIn("fijo", self.campo("estado")["valores"][2])
        self.listas.write_text(self.FIJAS.replace("fijo: true", "fijo: [x]"))
        self.assertIn("clases[2].fijo: true, o por qué", self.campo("estado")["fuente"]["error"])

    def test_no_se_quita_ni_se_renombra(self):
        self.negado(403, lambda: self.cambiar("estado", ["idea", "dada"]), "«en curso» es fijo en docs/listas.yaml (lo usan los scripts)")
        self.negado(403, lambda: self.cambiar("estado", ["idea", "en curso"], seco=True), "«dada» es fijo en docs/listas.yaml: no se quita")
        for ahora in ("contada", "Dada"):
            self.negado(403, lambda: self.cambiar("estado", ["idea", "en curso", ahora], renombra={"dada": ahora}), "«dada» es fijo")  # noqa: B023
        self.assertEqual((self.listas.read_text(), self.sh("status", "--porcelain")), (self.FIJAS, ""))

    def test_lo_demas_si(self):
        self.cambiar("estado", ["dada", {"valor": "en curso", "clase": "pausa"}, "nueva"])
        self.assertEqual(valores(self.listas.read_text(), "clases"), [{"valor": "dada", "fijo": True},
            {"valor": "en curso", "clase": "pausa", "fijo": "lo usan los scripts", "color": "verde"}, "nueva"])
        self.assertEqual([(v["valor"], v.get("fijo")) for v in self.campo("estado")["valores"]],
                         [("dada", True), ("en curso", "lo usan los scripts"), ("nueva", None)])

    def test_una_lista_mixta_con_claves_ajenas(self):
        mixta = """\
vigencias:   # textos y mapas
  - { valor: vigente, orden_indice: 1,  fijo: lo usa el índice }   # el primero
  - por sembrar
  - valor: cosechado
    orden_indice: 3   # al final
    cerrado: true
    fijo: true
  - 'en pausa'
  - { valor: perdido, cerrado: true }
"""
        self.listas.write_text(LISTAS + mixta)
        self.perfil.write_text(PERFIL.replace("lista: estados }", "lista: vigencias }"))
        V = ["vigente", "por sembrar", "cosechado", "en pausa", "perdido"]
        for ahora, renombra, antes, despues in (
                (["vigente", "sembrado", *V[2:]], {"por sembrar": "sembrado"}, "- por sembrar", "- sembrado"),
                ([*V[:3], "detenido", "perdido"], {"en pausa": "detenido"}, "'en pausa'", "'detenido'"),
                ([*V[:4], "helado"], {"perdido": "helado"}, "valor: perdido", "valor: helado"),
                ([V[0], *V[2:]], {}, "  - por sembrar\n", ""),
                ([*V, "nuevo"], {}, "perdido, cerrado: true }\n", "perdido, cerrado: true }\n  - nuevo\n"),
                ([V[0], {"valor": V[1], "clase": "idea"}, *V[2:]], {}, "- por sembrar", "- { valor: por sembrar, clase: idea }")):
            with self.subTest(ahora=ahora):
                self.listas.write_text(LISTAS + mixta)
                self.cambiar("estado", ahora, renombra=renombra)
                self.assertEqual(self.listas.read_text(), LISTAS + mixta.replace(antes, despues), "lo demás, byte a byte")
        self.listas.write_text(LISTAS + mixta)
        self.cambiar("estado", [V[2], V[1], V[0], *V[3:]])
        self.assertEqual(sorted(self.listas.read_text().splitlines()), sorted((LISTAS + mixta).splitlines()), "al ordenar, las mismas líneas")
        self.negado(403, lambda: self.cambiar("estado", V[:2] + V[3:]), "«cosechado» es fijo")

    def test_uno_que_el_campo_deja_afuera(self):
        self.perfil.write_text(PERFIL.replace("lista: estados }", "lista: clases, excepto: [Dada] }"))
        self.assertEqual([v["valor"] for v in self.campo("estado")["valores"]], ["idea", "en curso"])
        self.cambiar("estado", ["en curso"])
        self.assertEqual(perfil_yaml._dice(valores(self.listas.read_text(), "clases")[-1])["valor"], "dada")

    def test_la_orden(self):
        from telar.ordenes import campos as orden

        def cli(*args: str) -> tuple[int, str]:
            with contextlib.redirect_stdout(io.StringIO()) as fuera, contextlib.redirect_stderr(fuera):
                return orden.main(list(args), self.ctx()), fuera.getvalue()
        self.assertIn("idea, en curso (fijo), ya se dio (fijo)", cli()[1])
        for args in (("valores=idea, dada",), ("valores=idea, andando, dada", "--renombrar", "en curso=andando")):
            codigo, dicho = cli("cambiar", "charla", "estado", *args, "--si", "--local")
            self.assertEqual(codigo, 2)
            self.assertIn("lo usan los scripts", dicho)
        self.assertEqual(self.listas.read_text(), self.FIJAS)

    @unittest.skipUnless(HAY_FASTAPI, "sin fastapi")
    def test_la_api(self):
        from fastapi.testclient import TestClient

        from telar import api

        for valores_, renombra in ((["idea", "dada"], {}), (["idea", "andando", "dada"], {"en curso": "andando"})):
            r = TestClient(api.app).patch("/campos", json={"repo": "", "arquetipo": "charla", "campo": "estado", "renombra": renombra,
                                                           "version": campos.version_de(self.FIJAS), "declaracion": {"valores": valores_}})
            self.assertEqual(r.status_code, 403, r.text)
            self.assertIn("lo usan los scripts", r.text)
        self.assertEqual(self.listas.read_text(), self.FIJAS)


class Cambiar(ConRepositorio):
    def test_lo_que_se_ve(self):
        e, a = self.campo("estado"), self.campo("area")
        self.assertEqual(e["fuente"], {"de": "docs/listas.yaml", "lista": "estados", "archivo": str(self.listas),
                                       "version": campos.version_de(LISTAS), "se_cambia": True})
        self.assertNotIn("fijo", e)
        self.assertEqual((a["de"], a["fuente"]["se_cambia"], "fijo" in a), ("areas", True, True), "de un área, solo sus valores")
        self.assertNotIn("fuente", self.campo("sala"))
        self.assertEqual(e["valores"], [{"valor": "idea"}, {"valor": "agendada"}, {"valor": "dada"}], "sin la clase que telar deduce")

    def test_cambia_el_archivo_y_no_el_perfil(self):
        v = campos.version_de(LISTAS)
        r = self.cambiar("estado", ["idea", "agendada", "dada", "publicada"], v)
        self.assertEqual((r["cambio"], r["archivo"], r["huerfanas"], r["espera"]), (True, str(self.listas), 0, campos.ESPERA))
        self.assertEqual(self.listas.read_text(), LISTAS.replace("dada]   #", "dada, publicada]   #"))
        self.assertEqual(r["version"], campos.version_de(self.listas.read_text()))
        self.assertIn("(docs/listas.yaml)", r["aviso"])
        self.negado(409, lambda: self.cambiar("estado", ["idea"], v), "docs/listas.yaml")
        self.cambiar("area", [{"valor": "Norte", "nombre": "Cerros del norte"}, "Sur"])
        campos.commitear_ya()
        self.assertEqual(self.perfil.read_text(), PERFIL)
        self.assertEqual(self.sh("show", "--name-only", "--format=", "HEAD").split(), ["docs/listas.yaml"])
        self.assertEqual(self.sh("log", "-1", "--format=%s").strip(), "listas.yaml, areas: − Vivero")
        self.assertGreater(cambios.ultimo(self.ctx().config, perfil_campos.COLECCION).n, 0, "la página se entera")

    def test_renombrar_dice_quien_queda_con_el_de_antes(self):
        r = self.cambiar("estado", ["idea", "agendada", "contada"], renombra={"dada": "contada"}, seco=True)
        self.assertEqual((r["huerfanas"], self.listas.read_text()), (2, LISTAS), "la que dice «dada» y la del sinónimo; en seco, nada")
        self.assertIn("2 documentos dicen algo que ya no está en la lista", r["aviso"])
        r = self.cambiar("area", [{"valor": "Cerro", "nombre": "Cerros del norte"}, "Sur", "Vivero"], renombra={"Norte": "Cerro"})
        self.assertEqual((r["huerfanas"], self.listas.read_text()), (1, LISTAS.replace("- valor: Norte", "- valor: Cerro")))

    def test_volver_a_como_estaba_no_deja_commit(self):
        self.cambiar("estado", ["dada", "idea", "agendada"])
        r = self.cambiar("estado", ["idea", "agendada", "dada"])
        self.assertTrue(r["deshecho"])
        self.assertEqual((self.listas.read_text(), campos.esperando()), (LISTAS, []))

    def test_lo_que_no_se_puede(self):
        m, ctx = perfil_campos, self.ctx()
        self.negado(422, lambda: self.cambiar("estado", []), "quedaría sin valores")
        self.negado(422, lambda: self.cambiar("estado", ["x", "X"]), "va dos veces")
        self.negado(422, lambda: m.cambiar(ctx, "", "charla", "estado", {"valores": ["x"], "nombre": "y"}), "por separado")
        self.negado(422, lambda: self.cambiar("sala", ["x"], renombra={"chica": "x"}), "renombra")
        self.negado(404, lambda: m.cambiar(ctx, "", "charla", "area", {"nombre": "zona"}), "area")
        self.negado(422, lambda: m.cambiar(ctx, "", "charla", "sala", {"valores": {"de": "docs/listas.yaml", "lista": "nada"}}), "nada")
        self.negado(422, lambda: m.agregar(ctx, "", "obra", "x", {"tipo": "lista", "valores": {"de": "no.yaml", "lista": "a"}}), "no.yaml")
        self.perfil.write_text(PERFIL.replace("vacio: sin estado }", "vacio: sin estado, manda: el PMO }"))
        self.negado(403, lambda: self.cambiar("estado", ["x"]), "el PMO")
        self.perfil.with_name("local.yaml").write_text("areas: { de: docs/listas.yaml, lista: estados }\n")
        self.negado(403, lambda: self.cambiar("area", ["x"]), "local.yaml")
        self.assertEqual(self.listas.read_text(), LISTAS)

    def test_lo_de_otro_sin_commitear_no_se_mezcla(self):
        self.listas.write_text(LISTAS + "# a medias\n")
        self.assertIn("sin commitear", self.cambiar("estado", ["idea"])["aviso"])
        self.assertEqual((campos.esperando(), self.sh("rev-list", "--count", "HEAD").strip()), ([], "1"))

    def test_lo_demas_del_campo_sigue_en_el_perfil(self):
        perfil_campos.cambiar(self.ctx(), "", "charla", "estado", {"nombre": "cómo va"}, subir=False)
        self.assertEqual(self.perfil.read_text(), PERFIL.replace("vacio: sin estado }", "vacio: sin estado, nombre: cómo va }"))
        self.assertEqual(self.listas.read_text(), LISTAS)

    def test_apuntar_un_campo_a_un_archivo(self):
        que = {"valores": {"de": "docs/listas.yaml", "lista": "clases"}}
        perfil_campos.cambiar(self.ctx(), "", "charla", "sala", que, subir=False)
        perfil_campos.cambiar(self.ctx(), "", "charla", "fase", que, subir=False)
        t = "valores: { de: docs/listas.yaml, lista: clases }"
        self.assertEqual(self.perfil.read_text(), PERFIL.replace("valores: [chica, grande]", t).replace("valores:\n          - uno\n          - dos", t))
        self.assertEqual([v["valor"] for v in self.campo("fase")["valores"]], ["idea", "en curso", "dada"])
        # y copiarlo a otro arquetipo copia de dónde salen, no los valores
        self.assertEqual(perfil_campos.copia(self.ctx(), "", "charla", "estado")["valores"], {"de": "docs/listas.yaml", "lista": "estados"})

    def cli(self, *args: str) -> tuple[int, str]:
        from telar.ordenes import campos as orden

        with contextlib.redirect_stdout(io.StringIO()) as fuera, contextlib.redirect_stderr(fuera):
            return orden.main(list(args), self.ctx()), fuera.getvalue()

    def test_la_cli(self):
        self.assertIn("idea, agendada, dada · de docs/listas.yaml › estados", self.cli()[1])
        codigo, dicho = self.cli("cambiar", "charla", "estado", "valores=idea, dada")
        self.assertEqual((codigo, self.listas.read_text()), (0, LISTAS))
        self.assertIn("-estados: [idea, 'agendada',  dada]", dicho)
        codigo, dicho = self.cli("cambiar", "charla", "area", "valores=[{valor: Cerro, nombre: Cerros del norte}, Sur, Vivero]",
                                 "--renombrar", "Norte=Cerro", "--si", "--local", "--json")
        self.assertEqual((codigo, json.loads(dicho)["commit"]), (0, "commiteado"), dicho)
        self.assertEqual(self.listas.read_text(), LISTAS.replace("- valor: Norte", "- valor: Cerro"))
        codigo, _ = self.cli("cambiar", "charla", "sala", "valores={de: docs/listas.yaml, lista: clases}", "--si", "--local")
        self.assertEqual((codigo, self.campo("sala")["fuente"]["lista"]), (0, "clases"))
        self.assertEqual(self.cli("cambiar", "charla", "area", "valores=x", "--renombrar", "Norte")[0], 2)
        self.listas.unlink()
        self.assertIn("y no se lee: docs/listas.yaml: no está ese archivo", self.cli()[1])

    @unittest.skipUnless(HAY_FASTAPI, "sin fastapi")
    def test_la_api(self):
        from fastapi.testclient import TestClient

        from telar import api

        c = TestClient(api.app)
        leer = lambda r: next(x for x in r.json()["repositorios"][0]["carpetas"][0]["campos"] if x["clave"] == "area")  # noqa: E731
        area = leer(c.get("/campos"))
        pedido = {"repo": "", "arquetipo": "charla", "campo": "area", "version": area["fuente"]["version"], "renombra": {"Sur": "Bajo"},
                  "declaracion": {"valores": ["Vivero", "Bajo"]}}
        r = c.patch("/campos", json=pedido)
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual([v["valor"] for v in leer(r)["valores"]], ["Vivero", "Bajo"])
        self.assertEqual((leer(r)["fuente"]["version"], r.json()["huerfanas"]), (r.json()["version"], 2))
        self.assertIn("- valor: Bajo\n  descripcion: 'el bajo'\n", self.listas.read_text())
        self.assertEqual(c.patch("/campos", json=pedido).status_code, 409)


if __name__ == "__main__":
    unittest.main()
