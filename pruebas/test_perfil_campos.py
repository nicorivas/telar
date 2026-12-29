"""Declarar campos sin abrir el perfil: el escritor de una línea de un `perfil.yaml` (telar.perfil_yaml), que deja el resto
byte a byte; agregar, cambiar y quitar con versión, validando antes, y el commit de solo ese archivo (telar.perfil_campos);
`telar campos` y la API.

Todo con perfiles de juguete, en repositorios de juguete."""

from __future__ import annotations

import contextlib
import difflib
import io
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import yaml
from comun import HAY_FASTAPI, Prueba  # (pone src/ en el camino)

from telar import cambios, campos, perfil, perfil_campos, perfil_yaml
from telar import config as cfg
from telar.servicios import ErrorDeServicio

#: comentarios en todas partes, comillas de las tres, flujo y bloque, un ancla, columnas alineadas a mano, y arquetipos
#: sin campos, con `campos: {}` y en una línea
PERFIL = """\
# El perfil del taller.   (con   espacios)
version: 1
nombre: 'taller'     # con comillas

arquetipos:

  charla:   # una actividad
    descripcion: "Una charla: abierta, sin costo."
    ruta: "charlas/*/"
    documento: README.md
    # lo que se lee
    secciones:
      titulo:   { tipo: linea,   encabezado: '^#\\s+(.+)$' }
      estado:   { tipo: parrafo, encabezado: '^##\\s+Estado' }


  obra:
    ruta: 'obras/*/'
    campos:
      # el estado, a mano
      estado:
        tipo: lista
        valores:          # en su orden
          - por partir
          # lo de todos los días
          - { valor: en obra,   clase: curso }   # con su clase
          - "entregada"
        sinonimos: { activa: en obra, lista: entregada }
        vacio: 'sin estado'
        desde: estado_desde   # el día
      codigo: &codigo { tipo: texto, nombre: código, en: "{campo:Código}", vacios: [Pendiente, —] }
      horas: numero
      gestor: { tipo: persona, en: "{campo:Gestor}", manda: el PMO }
      # el último comentario
    secciones: {}

  nota: { ruta: "notas/*/", campos: { codigo: *codigo } }
  vacia:
    ruta: "vacias/*/"
    campos: {}   # todavía nada
  nula:
    campos:
    ruta: "nulas/*/"

acciones:
  - nombre: contar
    comando: ["sh", "-c", "ls | wc -l"]
"""
ESTADO = {"tipo": "lista", "valores": ["idea", "agendada", "dada"], "vacio": "sin estado", "desde": "estado_desde"}


def cambia(antes: str, despues: str) -> tuple[list[str], list[str]]:
    """(las líneas que salieron, las que entraron)."""
    d = [x for x in difflib.unified_diff(antes.split("\n"), despues.split("\n"), n=0, lineterm="")][2:]
    return [x[1:] for x in d if x.startswith("-")], [x[1:] for x in d if x.startswith("+")]


def campo(texto: str, arquetipo: str, clave: str):
    return yaml.safe_load(texto)["arquetipos"][arquetipo]["campos"][clave]


class ElEscritor(Prueba):
    def test_un_campo_nuevo_va_antes_de_las_secciones(self):
        t = perfil_yaml.con_campo(PERFIL, "charla", "estado", ESTADO)
        self.assertEqual(cambia(PERFIL, t), ([], ["    campos:",
                         "      estado: { tipo: lista, valores: [idea, agendada, dada], vacio: sin estado, desde: estado_desde }"]))
        self.assertIn("    documento: README.md\n    campos:\n", t)
        self.assertIn("desde: estado_desde }\n    # lo que se lee\n    secciones:", t, "el comentario sigue con lo suyo")
        dos = perfil_yaml.con_campo(t, "charla", "plazo", {"tipo": "fecha", "vacio": "sin plazo"})
        self.assertEqual(cambia(t, dos), ([], ["      plazo: { tipo: fecha, vacio: sin plazo }"]))

    def test_agregar_y_quitar_lo_deja_byte_a_byte(self):
        for texto in (PERFIL, PERFIL.replace("\n", "\r\n"), PERFIL.rstrip("\n")):
            for a in ("charla", "obra", "nota", "nula"):
                with self.subTest(a=a, fin=repr(texto[-2:])):
                    dos = perfil_yaml.con_campo(perfil_yaml.con_campo(texto, a, "zeta", ESTADO), a, "eta", {"tipo": "fecha"})
                    self.assertNotIn("\n", dos.replace("\r\n", "") if "\r\n" in texto else "", "los finales de línea, los suyos")
                    vuelta = perfil_yaml.sin_campo(perfil_yaml.sin_campo(dos, a, "eta"), a, "zeta")
                    # `campos:` sin nada, al quitar el último, se va: vale lo mismo
                    self.assertEqual(vuelta, texto if a != "nula" else texto.replace("    campos:\r\n    ruta" if "\r" in texto else "    campos:\n    ruta", "    ruta"))

    def test_al_final_de_un_archivo_sin_salto(self):
        texto = "arquetipos:\n  a:\n    ruta: a/*/"
        t = perfil_yaml.con_campo(texto, "a", "plazo", {"tipo": "fecha"})
        self.assertEqual(t, texto + "\n    campos:\n      plazo: { tipo: fecha }")
        self.assertEqual(perfil_yaml.sin_campo(t, "a", "plazo"), texto)

    def test_donde_ya_hay_campos_vacio_o_en_una_linea(self):
        t = perfil_yaml.con_campo(PERFIL, "vacia", "horas", {"tipo": "numero", "min": 0})
        self.assertEqual(cambia(PERFIL, t), (["    campos: {}   # todavía nada"], ["    campos:   # todavía nada", "      horas: { tipo: numero, min: 0 }"]))
        t = perfil_yaml.con_campo(PERFIL, "nota", "horas", {"tipo": "numero"})
        self.assertEqual(cambia(PERFIL, t)[1], ['  nota: { ruta: "notas/*/", campos: { codigo: *codigo, horas: { tipo: numero } } }'])
        t = perfil_yaml.con_campo(PERFIL, "obra", "plazo", {"tipo": "fecha"})
        self.assertIn("manda: el PMO }\n      plazo: { tipo: fecha }\n      # el último comentario\n", t)

    def test_uno_largo_va_en_varias_lineas(self):
        largo = {**ESTADO, "valores": [{"valor": f"una etapa de nombre largo {n}", "clase": "curso"} for n in range(4)]}
        t = perfil_yaml.con_campo(PERFIL, "charla", "estado", largo)
        self.assertEqual(campo(t, "charla", "estado"), largo)
        self.assertLessEqual(max(map(len, cambia(PERFIL, t)[1])), perfil_yaml.ANCHO)
        self.assertEqual(cambia(PERFIL, t)[1][:4], ["    campos:", "      estado:", "        tipo: lista", "        valores:"])

    def test_lo_que_yaml_leeria_distinto_va_entre_comillas(self):
        raros = ["no", "2026-12-01", "12", "a: b", "a, b", "con # gato", "{x}", "- guion", '"cita"', "l'alba", "null", "año ñandú", "c\\d", "*x", "="]
        t = perfil_yaml.con_campo(PERFIL, "charla", "x", {"tipo": "lista", "valores": raros, "vacio": "sí: no"})
        self.assertEqual(campo(t, "charla", "x"), {"tipo": "lista", "valores": raros, "vacio": "sí: no"})

    def test_cambiar_toca_solo_su_valor(self):
        casos = [({"vacio": "nada aún"}, ["        vacio: 'sin estado'"], ["        vacio: 'nada aún'"]),
                 ({"desde": "cuando"}, ["        desde: estado_desde   # el día"], ["        desde: cuando   # el día"]),
                 ({"vacio": None}, ["        vacio: 'sin estado'"], []),
                 ({"nombre": "cómo va"}, [], ["        nombre: cómo va"]),
                 ({"sinonimos": {"activa": "en obra", "fin": "entregada"}}, ["        sinonimos: { activa: en obra, lista: entregada }"],
                  ["        sinonimos: { activa: en obra, fin: entregada }"])]
        for pedido, salen, entran in casos:
            with self.subTest(pedido=pedido):
                self.assertEqual(cambia(PERFIL, perfil_yaml.con_cambios(PERFIL, "obra", "estado", pedido)), (salen, entran))
        self.assertEqual(perfil_yaml.con_cambios(PERFIL, "obra", "estado", {"vacio": "sin estado", "largo": None}), PERFIL, "lo mismo: ni una letra")
        t = perfil_yaml.con_cambios(PERFIL, "obra", "horas", {"unidad": "h"})
        self.assertEqual(cambia(PERFIL, t), (["      horas: numero"], ["      horas: { tipo: numero, unidad: h }"]))
        t = perfil_yaml.con_cambios(PERFIL, "nota", "codigo", {"nombre": None})
        self.assertEqual(campo(t, "nota", "codigo"), {"tipo": "texto", "en": "{campo:Código}", "vacios": ["Pendiente", "—"]}, "un alias pasa a ser suyo")
        self.assertEqual(campo(t, "obra", "codigo")["nombre"], "código", "y el otro arquetipo no cambia")

    def test_los_valores_se_ordenan_con_su_comentario(self):
        v = [{"valor": "en obra", "clase": "curso"}, "en pausa", "entregada", "por partir"]
        t = perfil_yaml.con_cambios(PERFIL, "obra", "estado", {"valores": v})
        self.assertEqual(campo(t, "obra", "estado")["valores"], v)
        self.assertIn("        valores:          # en su orden\n          # lo de todos los días\n"
                      "          - { valor: en obra,   clase: curso }   # con su clase\n          - en pausa\n"
                      '          - "entregada"\n          - por partir\n        sinonimos:', t)
        solo = PERFIL.replace("*codigo", "texto")
        t = perfil_yaml.con_cambios(solo, "obra", "codigo", {"vacios": ["—", "Nada"]})
        self.assertEqual(cambia(solo, t)[1][0].split("vacios: ")[1], "[—, Nada] }")

    def test_quitar_deja_los_comentarios(self):
        t = perfil_yaml.sin_campo(PERFIL, "obra", "gestor")
        self.assertEqual(cambia(PERFIL, t), (['      gestor: { tipo: persona, en: "{campo:Gestor}", manda: el PMO }'], []))
        t = perfil_yaml.sin_campo(PERFIL, "obra", "estado")
        self.assertIn("    campos:\n      # el estado, a mano\n      codigo:", t)

    def test_lo_que_tocaria_otra_cosa_se_niega(self):
        # el ancla la usa otro arquetipo: cambiarla lo cambiaría también, y quitarla lo rompería
        for hacer in (lambda: perfil_yaml.con_cambios(PERFIL, "obra", "codigo", {"nombre": "cód."}), lambda: perfil_yaml.sin_campo(PERFIL, "obra", "codigo")):
            with self.assertRaisesRegex(perfil.ErrorDePerfil, "a mano"):
                hacer()
        comunes = ("comun: &c\n  campos: { horas: numero }\narquetipos:\n  a:\n    <<: *c\n    ruta: a/*/\n  b:\n    ruta: b/*/\n    campos: &d\n      x: texto\n"
                   "  c:\n    ruta: c/*/\n    campos: *d\n")
        for a in ("a", "b", "c"):
            with self.subTest(a=a), self.assertRaisesRegex(perfil.ErrorDePerfil, "a mano"):
                perfil_yaml.con_campo(comunes, a, "y", {"tipo": "texto"})
        en_medio = "arquetipos:\n  a:\n    ruta: a/*/\n    campos:\n      x: { tipo: lista, valores: [uno, # el primero\n        dos] }\n"
        with self.assertRaisesRegex(perfil.ErrorDePerfil, "comentario"):
            perfil_yaml.con_cambios(en_medio, "a", "x", {"valores": ["dos"]})
        for malo in ("arquetipos: [", "- a\n", "nombre: x\n"):
            with self.subTest(malo=malo), self.assertRaises(perfil.ErrorDePerfil):
                perfil_yaml.con_campo(malo, "a", "x", {"tipo": "texto"})
        with self.assertRaisesRegex(perfil.ErrorDePerfil, "ya declara"):
            perfil_yaml.con_campo(PERFIL, "obra", "horas", {"tipo": "numero"})


def sh(carpeta: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(carpeta), *args], check=True, capture_output=True, text=True).stdout


@unittest.skipUnless(shutil.which("git"), "sin git")
class ElPerfilDeUnRepositorio(Prueba):
    """La raíz (`casa`) con un repositorio adentro (`taller`), cada uno con su origen."""

    def setUp(self):
        super().setUp()
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.base = Path(self._tmp.name).resolve()
        self._casa = {k: os.environ.get(k) for k in ("HOME", "TELAR_CONFIG", "GIT_CONFIG_GLOBAL")}
        os.environ.update(HOME=str(self.base), GIT_CONFIG_GLOBAL=str(self.base / "gitconfig"), TELAR_CONFIG=str(self.base / "c.toml"))
        (self.base / "gitconfig").write_text("[user]\nname = Ana\nemail = ana@ejemplo.cl\n[init]\ndefaultBranch = main\n")
        self.raiz, self.taller = self.base / "casa", self.base / "casa" / "taller"
        self.repo(self.raiz, "casa", "version: 1\narquetipos:\n  cosa:\n    ruta: cosas/*/\n    campos: { horas: numero }\n")
        self.repo(self.taller, "taller", PERFIL)
        for n, fm in (("uno", "estado: idea\n"), ("dos", ""), ("tres", "estado: dada\n")):
            d = self.taller / "charlas" / n
            d.mkdir(parents=True)
            (d / "README.md").write_text(f"---\ntitulo: {n}\n{fm}---\n# {n}\n")
        (self.base / "c.toml").write_text(f'raiz = "{self.raiz}"\nestado = "{self.base / "estado"}"\n[repos.taller]\nruta = "taller"\n')
        self.archivo = self.taller / ".telar" / "perfil.yaml"

    def tearDown(self):
        for k, v in self._casa.items():
            os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
        with campos._candado_pendientes:
            for p in campos._pendientes.values():
                p.reloj.cancel()
            campos._pendientes.clear()
        super().tearDown()

    def repo(self, carpeta: Path, nombre: str, texto: str) -> None:
        origen = self.base / f"{nombre}.git"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(origen)], check=True)
        carpeta.mkdir(parents=True, exist_ok=True)
        subprocess.run(["git", "init", "-q", "-b", "main", str(carpeta)], check=True)
        (carpeta / ".telar").mkdir()
        (carpeta / ".telar" / "perfil.yaml").write_text(texto)
        sh(carpeta, "add", ".telar")
        sh(carpeta, "commit", "-qm", "el perfil")
        sh(carpeta, "remote", "add", "origin", str(origen))
        sh(carpeta, "push", "-qu", "origin", "main")

    def ctx(self):
        from telar.cli import Contexto

        return Contexto(config=cfg.cargar(self.base / "c.toml"))

    def agregar(self, *a, **kw):
        return perfil_campos.agregar(self.ctx(), "taller", "charla", *a, **kw)

    def carpeta(self, nombre: str, repo: str = "taller") -> dict:
        r = next(r for r in perfil_campos.para_la_configuracion(self.ctx()) if r["repo"] == repo)
        return next(c for c in r["carpetas"] if c["arquetipo"] == nombre)

    def test_lo_que_se_ve(self):
        casa, taller = perfil_campos.para_la_configuracion(self.ctx())
        self.assertEqual((casa["repo"], casa["nombre"], casa["sube"]), ("", "casa", True))
        self.assertEqual((taller["repo"], taller["sube"], taller["archivo"]), ("taller", False, str(self.archivo)))
        self.assertEqual(taller["version"], campos.version_de(self.archivo.read_text()))
        charla, obra = self.carpeta("charla"), self.carpeta("obra")
        self.assertEqual((charla["ruta"], charla["unidades"], charla["campos"], charla["estado_propio"]), ("taller/charlas/*/", 3, [], False))
        self.assertTrue(charla["descripcion"].startswith("Una charla"))
        self.assertTrue(obra["estado_propio"])
        self.assertEqual({c["clave"]: c.get("fijo") for c in obra["campos"]}, {"estado": None, "codigo": None, "horas": None, "gestor": "lo manda el PMO"})

    def test_declarar_y_que_se_pueda_cambiar(self):
        v = campos.version_de(self.archivo.read_text())
        r = self.agregar("estado", ESTADO, v)
        self.assertEqual((r["cambio"], r["sube"], r["espera"]), (True, False, campos.ESPERA))
        self.assertIn("«taller», en esta máquina: lo sube la próxima sincronización", r["aviso"])
        self.assertEqual(r["version"], campos.version_de(self.archivo.read_text()))
        self.agregar("plazo", {"tipo": "fecha", "vacio": "sin plazo"}, r["version"])
        self.assertTrue(self.carpeta("charla")["plazo_propio"])
        eds, _ = campos.de_unidad(self.ctx(), "taller/charlas/uno")
        self.assertEqual((eds["estado"]["valor"], eds["plazo"]["valor"]), ("idea", ""))
        campos.cambiar_unidad(self.ctx(), "taller/charlas/uno", "estado", "agendada", diferido=False)
        self.assertIn("estado: agendada\n", (self.taller / "charlas/uno/README.md").read_text())
        self.assertGreater(cambios.ultimo(self.ctx().config, perfil_campos.COLECCION).n, 0, "la página se entera")

    def test_un_commit_de_solo_el_perfil_y_sin_subir(self):
        (self.taller / "ajeno.md").write_text("a medias")
        (self.taller / "puesto.md").write_text("en el índice")
        sh(self.taller, "add", "puesto.md")
        self.agregar("estado", ESTADO)
        self.agregar("plazo", {"tipo": "fecha"})
        perfil_campos.cambiar(self.ctx(), "taller", "obra", "horas", {"unidad": "h"})
        campos.commitear_ya()
        self.assertEqual(sh(self.taller, "log", "-1", "--format=%s").strip(), "perfil, campos: charla: + estado, + plazo; obra: cambia horas")
        self.assertEqual(sh(self.taller, "show", "--name-only", "--format=", "HEAD").split(), [".telar/perfil.yaml"])
        self.assertIn("A  puesto.md", sh(self.taller, "status", "--porcelain"))
        self.assertIn("?? ajeno.md", sh(self.taller, "status", "--porcelain"))
        self.assertEqual(sh(self.taller, "rev-list", "--count", "origin/main..HEAD").strip(), "1", "lo sube la sincronización")

    def test_el_de_la_raiz_sube_solo(self):
        r = perfil_campos.agregar(self.ctx(), "", "cosa", "plazo", {"tipo": "fecha"}, diferido=False)
        self.assertEqual((r["commit"], r["aviso"]), ("subido", "queda commiteado en «casa», y sube solo"))
        self.assertIn("plazo: { tipo: fecha }", sh(self.raiz, "show", "origin/main:.telar/perfil.yaml"))

    def test_la_prioridad_se_declara_salvo_donde_esta_apagada(self):
        suya = {"tipo": "lista", "valores": ["urgente", "puede esperar"]}
        apagada = PERFIL.replace('    ruta: "charlas/*/"\n', '    ruta: "charlas/*/"\n    campos: { prioridad: false }\n')
        self.assertNotEqual(apagada, PERFIL)
        self.archivo.write_text(apagada)
        with self.assertRaisesRegex(ErrorDeServicio, "tiene apagado «prioridad»") as e:
            self.agregar("prioridad", suya)
        self.assertEqual(e.exception.codigo, 409)
        self.assertEqual(self.archivo.read_text(), apagada, "no escribió nada")
        self.archivo.write_text(PERFIL)
        self.assertTrue(self.agregar("prioridad", suya)["cambio"], "la de fábrica no cuenta como declarada")

    def test_volver_a_como_estaba_no_deja_commit(self):
        self.agregar("estado", ESTADO)
        r = perfil_campos.quitar(self.ctx(), "taller", "charla", "estado")
        self.assertTrue(r["deshecho"])
        self.assertEqual((self.archivo.read_text(), campos.esperando()), (PERFIL, []))

    def test_lo_sin_commitear_de_otro_no_se_mezcla(self):
        self.archivo.write_text(PERFIL + "# a medias\n")
        r = self.agregar("estado", ESTADO)
        self.assertIn("sin commitear", r["aviso"])
        self.assertEqual(campos.esperando(), [])
        self.assertIn("# a medias", self.archivo.read_text())
        self.assertEqual(sh(self.taller, "rev-list", "--count", "HEAD").strip(), "1")

    def test_un_cambio_ajeno_no_se_pisa(self):
        v = campos.version_de(PERFIL)
        ajeno = PERFIL.replace("nombre: 'taller'", "nombre: 'otro'")
        self.archivo.write_text(ajeno)
        with self.assertRaises(ErrorDeServicio) as e:
            self.agregar("estado", ESTADO, v)
        self.assertEqual((e.exception.codigo, e.exception.datos["version"]), (409, campos.version_de(ajeno)))
        self.assertEqual(self.archivo.read_text(), ajeno)

    def test_lo_que_no_sirve_no_se_escribe(self):
        ctx, m = self.ctx(), perfil_campos
        casos = [(422, lambda: self.agregar("estado", {"tipo": "lista"})), (422, lambda: self.agregar("mal nombre", {})),
                 (422, lambda: self.agregar("x", {"tipo": "color"})), (422, lambda: self.agregar("x", {"rara": 1})),
                 (422, lambda: self.agregar("x", {"al_cambiar": ["rm"]})), (409, lambda: m.agregar(ctx, "taller", "obra", "horas", {})),
                 (404, lambda: m.agregar(ctx, "otro", "obra", "x", {})), (404, lambda: m.agregar(ctx, "taller", "nave", "x", {})),
                 (404, lambda: m.cambiar(ctx, "taller", "obra", "nada", {"nombre": "x"})), (404, lambda: m.quitar(ctx, "taller", "charla", "x")),
                 (422, lambda: m.cambiar(ctx, "taller", "obra", "estado", {"valores": []})),
                 (422, lambda: m.cambiar(ctx, "taller", "obra", "horas", {"min": 5, "max": 1})),
                 (403, lambda: m.cambiar(ctx, "taller", "obra", "gestor", {"nombre": "quién"}))]
        for n, (codigo, hacer) in enumerate(casos):
            with self.subTest(n=n), self.assertRaises(ErrorDeServicio) as e:
                hacer()
            self.assertEqual(e.exception.codigo, codigo, str(e.exception))
        self.assertEqual(self.archivo.read_text(), PERFIL)

    def test_un_perfil_que_ya_no_se_lee_no_se_escribe(self):
        ctx = self.ctx()
        ctx.perfil  # leído antes de romperse
        roto = PERFIL + "  mal: [\n"
        self.archivo.write_text(roto)
        with self.assertRaisesRegex(ErrorDeServicio, "no escribí nada"):
            perfil_campos.agregar(ctx, "taller", "charla", "estado", ESTADO)
        self.archivo.write_text(PERFIL.replace("version: 1", "version: 9"))
        with self.assertRaisesRegex(ErrorDeServicio, "no escribí nada: version"):
            perfil_campos.agregar(ctx, "taller", "charla", "estado", ESTADO)

    def test_lo_que_manda_otro_se_quita_y_no_toca_los_documentos(self):
        self.assertTrue(perfil_campos.quitar(self.ctx(), "taller", "obra", "gestor")["cambio"])
        self.agregar("estado", ESTADO)
        antes = (self.taller / "charlas/uno/README.md").read_text()
        seco = perfil_campos.quitar(self.ctx(), "taller", "charla", "estado", seco=True)
        self.assertEqual((seco["escritas"], seco["seco"]), (2, True))
        self.assertIn("      estado:", self.archivo.read_text(), "en seco, nada")
        perfil_campos.quitar(self.ctx(), "taller", "charla", "estado")
        self.assertEqual((self.taller / "charlas/uno/README.md").read_text(), antes)

    def test_quitar_un_valor_se_lleva_sus_sinonimos(self):
        perfil_campos.cambiar(self.ctx(), "taller", "obra", "estado", {"valores": ["por partir", "entregada"]})
        e = campo(self.archivo.read_text(), "obra", "estado")
        self.assertEqual((e["valores"], e["sinonimos"]), (["por partir", "entregada"], {"lista": "entregada"}))

    def test_lo_del_local_se_cambia_ahi(self):
        (self.archivo.with_name("local.yaml")).write_text("arquetipos:\n  charla:\n    campos: { sala: texto }\n")
        (c,) = self.carpeta("charla")["campos"]
        self.assertEqual((c["clave"], c["de"]), ("sala", "local"))
        with self.assertRaises(ErrorDeServicio) as e:
            perfil_campos.quitar(self.ctx(), "taller", "charla", "sala")
        self.assertEqual(e.exception.codigo, 403)
        self.agregar("estado", ESTADO)
        self.assertEqual([c["clave"] for c in self.carpeta("charla")["campos"]], ["estado", "sala"])

    # ── un perfil editado a mano ──

    def test_la_vigilancia_ve_un_perfil_que_cambio(self):
        from telar import vigilancia

        antes = vigilancia._perfiles(self.ctx().config)
        self.assertEqual(set(antes), {"", "taller"})
        self.archivo.write_text(PERFIL + "# más\n")
        self.assertEqual(cambios.tocadas(antes, vigilancia._perfiles(self.ctx().config)), ["taller"])

    # ── la CLI y la API ──

    def cli(self, *args: str) -> tuple[int, str]:
        from telar.ordenes import campos as orden

        with contextlib.redirect_stdout(io.StringIO()) as fuera, contextlib.redirect_stderr(fuera):
            return orden.main(list(args), self.ctx()), fuera.getvalue()

    def test_la_cli(self):
        codigo, dicho = self.cli()
        self.assertEqual(codigo, 0)
        self.assertIn("charla  taller/charlas/*/  (3 unidades)\n    no declara campos", dicho)
        codigo, dicho = self.cli("agregar", "charla", "estado", "tipo=lista", "valores=idea, agendada, dada", "vacio=sin estado")
        self.assertEqual((codigo, self.archivo.read_text()), (0, PERFIL), "en seco de fábrica")
        self.assertIn("+      estado: { tipo: lista, valores: [idea, agendada, dada], vacio: sin estado }", dicho)
        self.assertIn("nada escrito · con --si", dicho)
        codigo, dicho = self.cli("agregar", "charla", "estado", "--como", "obra", "vacio=sin nada", "--si", "--json")
        self.assertEqual((codigo, json.loads(dicho)["commit"]), (0, "commiteado"))
        self.assertEqual(campo(self.archivo.read_text(), "charla", "estado"), {**campo(PERFIL, "obra", "estado"), "vacio": "sin nada"})
        self.assertEqual(self.cli("cambiar", "charla", "estado", "nombre=cómo va", "vacio=", "--si")[0], 0)
        e = campo(self.archivo.read_text(), "charla", "estado")
        self.assertEqual((e["nombre"], "vacio" in e), ("cómo va", False))
        codigo, dicho = self.cli("quitar", "charla", "estado", "--si")
        self.assertIn("2 documentos dicen algo en «estado»", dicho)
        self.assertEqual((codigo, self.archivo.read_text()), (0, PERFIL))
        self.assertEqual([self.cli(*a)[0] for a in (("agregar", "charla"), ("agregar", "nave", "x"), ("agregar", "charla", "x", "rara=1"),
                                                    ("cambiar", "obra", "gestor", "nombre=x"))], [2, 2, 2, 2])
        codigo, dicho = self.cli("agregar", "cosa", "plazo", "tipo=fecha", "--si", "--local", "--json")
        self.assertEqual((codigo, json.loads(dicho)["commit"]), (0, "commiteado"), "--local no sube ni el de la raíz")

    @unittest.skipUnless(HAY_FASTAPI, "sin fastapi")
    def test_la_api(self):
        from fastapi.testclient import TestClient

        from telar import api

        c = TestClient(api.app)
        taller = c.get("/campos").json()["repositorios"][1]
        pedido = {"repo": "taller", "arquetipo": "charla", "campo": "estado", "version": taller["version"]}
        r = c.post("/campos", json={**pedido, "declaracion": ESTADO})
        self.assertEqual(r.status_code, 200, r.text)
        (suyo,) = r.json()["repositorios"][1]["carpetas"][0]["campos"]
        self.assertEqual((suyo["clave"], r.json()["repositorios"][1]["version"]), ("estado", r.json()["version"]), "contesta cómo quedó")
        self.assertEqual(c.post("/campos", json={**pedido, "campo": "x"}).status_code, 409, "con la versión de antes")
        pedido["version"] = r.json()["version"]
        r = c.patch("/campos", json={**pedido, "declaracion": {"nombre": "cómo va", "vacio": None}})
        self.assertEqual(r.json()["repositorios"][1]["carpetas"][0]["campos"][0]["nombre"], "cómo va")
        pedido["version"] = r.json()["version"]
        r = c.post("/campos/quitar", json={**pedido, "seco": True}).json()
        self.assertEqual((r["escritas"], "repositorios" in r), (2, False))
        self.assertEqual(c.post("/campos/quitar", json=pedido).status_code, 200)
        self.assertEqual(self.archivo.read_text(), PERFIL)


if __name__ == "__main__":
    unittest.main()
