"""Los campos editables (telar.campos, docs/propuestas/campos-editables.md): la declaración (el perfil por arquetipo,
`[iniciativas]`), lo que entrega telar (`editables` y `version` de un objeto, `telar proyectos --json`), escribir una
línea del frontmatter o una celda (telar.frontmatter) con versión, el commit de solo ese archivo cuando se cierra la
ventana de deshacer (y ninguno si se deshizo), subirlo solo donde telar ya sube solo, lo que no subió, la CLI y la API.

Todo sobre repositorios de juguete con su origen desnudo: nada de lo de verdad se lee ni se escribe."""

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

from comun import HAY_FASTAPI, Prueba  # noqa: E402  (pone src/ en el camino)

from telar import campos
from telar import config as cfg
from telar import frontmatter
from telar.servicios import ErrorDeServicio

HOY = date(2026, 11, 26)


def sh(carpeta: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(carpeta), *args], check=True, capture_output=True, text=True).stdout


class ElFrontmatter(Prueba):
    """telar.frontmatter: una línea, y el resto del archivo byte a byte."""

    def test_cambia_y_agrega_junto_a_la_anterior(self):
        texto = "---\ntitulo: Faro\ndueno: Ana   # la que decide\nestado: idea\n---\n# Faro\n"
        nuevo, antes = frontmatter.con_valores(texto, [("dueno", "Bruno")])
        self.assertEqual((nuevo, antes), ("---\ntitulo: Faro\ndueno: Bruno   # la que decide\nestado: idea\n---\n# Faro\n", {"dueno": "Ana"}))
        nuevo, _ = frontmatter.con_valores(texto, [("estado", "en curso"), ("estado_desde", "2026-11-26")])
        self.assertEqual(nuevo, "---\ntitulo: Faro\ndueno: Ana   # la que decide\nestado: en curso\nestado_desde: 2026-11-26\n---\n# Faro\n")
        nuevo, _ = frontmatter.con_valores(texto, [("plazo", "2026-12-04")])
        self.assertEqual(nuevo, "---\ntitulo: Faro\ndueno: Ana   # la que decide\nestado: idea\nplazo: 2026-12-04\n---\n# Faro\n")

    def test_vacio_no_agrega_y_quita_con_comillas(self):
        texto = "---\ntitulo: Faro\n---\n"
        self.assertEqual(frontmatter.con_valores(texto, [("dueno", "")])[0], texto, "quitar lo que no está: nada")
        self.assertEqual(frontmatter.con_valores("---\ndueno: Ana\n---\n", [("dueno", "")])[0], '---\ndueno: ""\n---\n')

    def test_los_valores_y_lo_que_no_es_de_una_linea(self):
        texto = "---\nt: 'a # b'\nlista:\n  - x\nb: |\n  y\nc: [1, 2]\nd:   # sin valor\ne: \"x\" # nota\n---\n"
        self.assertEqual(frontmatter.valores(texto), {"t": "a # b", "lista": None, "b": None, "c": None, "d": "", "e": "x"})
        for clave in ("lista", "b", "c"):
            with self.subTest(clave=clave), self.assertRaises(frontmatter.ErrorDeFrontmatter):
                frontmatter.con_valores(texto, [(clave, "z")])
        self.assertEqual(frontmatter.valores("# sin\n"), {})

    def test_la_celda_de_la_tabla_de_campos(self):
        texto = ("# Faro\n\n| Campo | Valor |\n|---|---|\n| **Estado** | Activo · PMO: pista |\n| Cliente | Alero |\n\n"
                 "```\n| Estado | no |\n```\n")
        self.assertEqual(frontmatter.celda(texto, "estado"), "Activo · PMO: pista")
        nuevo, antes = frontmatter.con_celda(texto, "Estado", "Pausado")
        self.assertEqual(antes, "Activo · PMO: pista")
        self.assertEqual(nuevo, texto.replace("| Activo · PMO: pista |", "| Pausado |"), "solo esa celda; el bloque de código no cuenta")
        with self.assertRaises(frontmatter.ErrorDeFrontmatter):
            frontmatter.con_celda(texto, "Estado", "a | b")
        with self.assertRaises(frontmatter.ErrorDeFrontmatter):
            frontmatter.con_celda(texto + "| Estado | otra |\n", "Estado", "x")
        self.assertIsNone(frontmatter.celda(texto, "Dueño"))


class LaDeclaracion(Prueba):
    def test_una_declaracion_entera(self):
        cs = campos.leer({
            "estado": {"tipo": "lista", "valores": ["idea", {"valor": "en curso", "clase": "curso"}], "sinonimos": {"activo": "en curso"}},
            "responsable": {"tipo": "persona", "vacio": "sin responsable", "en": "{frontmatter:dueno}"},
            "plazo": {"tipo": "fecha", "manda": "el PMO"},
            "horas": {"tipo": "numero", "min": 0, "max": 400, "unidad": "h"},
            "paso": "texto",
        })
        self.assertEqual([c.clave for c in cs], ["estado", "responsable", "plazo", "horas", "paso"])
        self.assertEqual(cs[1].donde, ("frontmatter", "dueno"))
        self.assertEqual(cs[0].donde, ("frontmatter", "estado"))
        self.assertEqual(campos.opcion_de(cs[0], "Activo").valor, "en curso")
        self.assertEqual(campos.leer({"e": {"en": "{campo:Estado}"}})[0].donde, ("campo", "Estado"))
        self.assertEqual(campos.leer({"a": {"en": "{ruta:-2}"}})[0].donde, ("otro", "{ruta:-2}"))

    def test_lo_que_no_se_entiende(self):
        malos = [{"x": {"tipo": "color"}}, {"x": {"tipo": "lista"}}, {"x": {"tipo": "lista", "valores": ["a", "A"]}},
                 {"x": {"tipo": "lista", "valores": ["a"], "sinonimos": {"b": "c"}}}, {"x": {"otra": 1}},
                 {"x": {"tipo": "numero", "min": 5, "max": 1}}, {"x": {"tipo": "lista", "valores": [{"valor": "a", "clase": "rara"}]}},
                 {"mal nombre": "texto"}, ["x"]]
        for d in malos:
            with self.subTest(d=d), self.assertRaises(campos.ErrorDeCampos):
                campos.leer(d)

    def test_el_perfil_y_la_configuracion(self):
        from telar import perfil

        p = perfil.desde_dict({"arquetipos": {"x": {"ruta": "x/*/", "campos": {"paso": "texto"}}}})
        self.assertEqual(p.arquetipos[0].campos[0].clave, "paso")
        with self.assertRaises(perfil.ErrorDePerfil):
            perfil.desde_dict({"arquetipos": {"x": {"ruta": "x/*/", "campos": {"paso": "color"}}}})
        with tempfile.TemporaryDirectory() as tmp:
            ruta = Path(tmp) / "c.toml"
            ruta.write_text('[repos.equipo]\nruta = "/x"\nsubir = true\n[repos.otro]\nruta = "/y"\n')
            c = cfg.cargar(ruta)
            self.assertEqual([(r.nombre, r.subir) for r in c.repos], [("equipo", True), ("otro", None)])
            ruta.write_text('[repos.equipo]\nruta = "/x"\nsubir = "si"\n')
            with self.assertRaises(cfg.ErrorDeConfig):
                cfg.cargar(ruta)

    def test_las_clases_de_un_estado(self):
        self.assertEqual([campos.clase_de(e) for e in ("idea", "diseño", "en curso", "en pausa", "terminada", "descartada", "revisión")],
                         ["idea", "preparacion", "curso", "pausa", "terminada", "descartada", ""])
        self.assertEqual(campos.clase_de("revisión", {"revisión": "pausa"}), "pausa")


class ElCodigo(Prueba):
    """Un código (un campo de texto en una celda de su tabla): lo escrito de relleno cuenta como sin valor (`vacios`), y
    su columna se ve de fábrica antes del nombre (`columna: antes`)."""

    def test_el_relleno_es_sin_valor_y_su_columna_va_antes(self):
        (c,) = campos.leer({"codigo": {"tipo": "texto", "nombre": "código", "en": "{campo:Código}", "columna": "antes",
                                       "vacios": ["Pendiente", "Por asignar", "—"]}})
        ficha = "# Faro\n\n| Campo | Valor |\n|---|---|\n| **Código** | {} |\n"
        self.assertEqual(campos.leer_valor(c, ficha.format("AFPC3")), ("AFPC3", ""))
        for relleno in ("por asignar", "Pendiente", "—"):
            with self.subTest(relleno=relleno):
                self.assertEqual(campos.leer_valor(c, ficha.format(relleno)), ("", ""), "cuenta como sin código")
        d = campos.declaracion(c)
        self.assertEqual((d["columna"], d["vacios"]), ("antes", ["Pendiente", "Por asignar", "—"]))
        self.assertEqual(campos.editable(c, "AFPC3")["columna"], "antes", "la página sabe dónde va de fábrica")
        nuevo, antes = campos._con_valor(c, ficha.format("Por asignar"), "AFP", "2026-11-27")
        self.assertEqual((antes, campos.leer_valor(c, nuevo)[0]), ("Por asignar", "AFP"), "y se escribe en su celda")
        for mala in ({"columna": "despues"}, {"vacios": {"x": 1}}):
            with self.subTest(mala=mala), self.assertRaises(campos.ErrorDeCampos):
                campos.leer({"codigo": {"tipo": "texto", **mala}})


class LosValores(Prueba):
    def test_cada_tipo(self):
        lista, persona, fecha, numero, texto = campos.leer({
            "e": {"tipo": "lista", "valores": ["idea", "en curso"], "sinonimos": {"activo": "en curso"}},
            "p": {"tipo": "persona", "vacio": "sin nadie"}, "f": {"tipo": "fecha"},
            "n": {"tipo": "numero", "min": 0, "max": 400, "unidad": "h", "entero": False}, "t": {"tipo": "texto", "largo": 10}})
        self.assertEqual(campos.valor_de(lista, "EN CURSO"), "en curso")
        self.assertEqual(campos.valor_de(lista, "activo"), "en curso")
        with self.assertRaises(ErrorDeServicio) as e:
            campos.valor_de(lista, "pausa")
        self.assertEqual((e.exception.codigo, e.exception.datos), (422, {"valores": ["idea", "en curso"]}))
        self.assertEqual(campos.valor_de(persona, "  Ana  María "), "Ana María")
        self.assertEqual(campos.valor_de(persona, ""), "", "con vacio se quita")
        self.assertEqual(campos.valor_de(fecha, "2026-12-04"), "2026-12-04")
        for malo in ("2026-11-31", "4 dic", ""):
            with self.subTest(malo=malo), self.assertRaises(ErrorDeServicio):
                campos.valor_de(fecha, malo)
        self.assertEqual([campos.valor_de(numero, x) for x in ("12", "2,5", "12.0")], ["12", "2.5", "12"])
        for malo in ("500", "-1", "doce"):
            with self.subTest(malo=malo), self.assertRaises(ErrorDeServicio):
                campos.valor_de(numero, malo)
        with self.assertRaises(ErrorDeServicio):
            campos.valor_de(texto, "más de diez letras")
        with self.assertRaises(ErrorDeServicio):
            campos.valor_de(texto, "dos\nlíneas")

    def test_las_personas(self):
        c = campos.leer({"p": {"tipo": "persona", "valores": [{"valor": "ana", "nombre": "Ana"}]}})[0]
        self.assertEqual(campos.personas(c, ["Bruno", "ANA", "none", "bruno"], ["Carla"]),
                         [{"valor": "ana", "nombre": "Ana"}, {"valor": "Bruno"}, {"valor": "Carla"}])


PERFIL = """version: 1
nombre: casa
arquetipos:
  iniciativa:
    ruta: "iniciativas/*/"
    campos:
      responsable: {tipo: persona, vacio: sin responsable, en: "{frontmatter:dueno}"}
      plazo: {tipo: fecha, vacio: sin plazo}
      horas: {tipo: numero, min: 0, max: 400, unidad: h}
      funcion: {tipo: texto, manda: la persona}
  proyecto:
    ruta: "proyectos/*/"
    campos:
      estado: {tipo: lista, valores: [Activo, Pausado, Terminado], en: "{campo:Estado}"}
      cliente: {tipo: texto, en: "{ruta:-1}"}
"""

CONFIG = """raiz = "{raiz}"
estado = "{estado}"

[modos.tactica]
iniciativas = "iniciativa"

[iniciativas]
estados = ["idea", "diseño", "en curso", "en pausa", "terminada"]
sinonimos = {{ activo = "en curso" }}
fuentes = {{ sheet = "Planilla" }}
"""

FICHAS = {
    "iniciativas/faro": '---\ntitulo: Faro\nestado: "activo"   # desde la reunión\nestado_desde: 2026-11-18\ndueno: Ana\n---\n# Faro\n',
    "iniciativas/molino": "---\nestado: idea\ndueno: Bruno\nplazo: 2026-12-04\n---\n# Molino\n",
    "iniciativas/encuesta": "---\nestado: idea\nestado_fuente: sheet\n---\n# Encuesta\n",
    "proyectos/alero": "# Alero\n\n| Campo | Valor |\n|---|---|\n| Estado | Activo |\n",
}


@unittest.skipUnless(shutil.which("git"), "sin git")
class EnUnRepositorio(Prueba):
    """Un repositorio de juguete con su origen desnudo, y dentro otro (el de un equipo) con el suyo."""

    def setUp(self):
        super().setUp()
        self.base = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.base, ignore_errors=True)
        self.origen, self.raiz = self.base / "origen.git", self.base / "casa"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(self.origen)], check=True)
        subprocess.run(["git", "clone", "-q", str(self.origen), str(self.raiz)], check=True, capture_output=True)
        sh(self.raiz, "config", "user.email", "x@x"), sh(self.raiz, "config", "user.name", "Ana")
        sh(self.raiz, "checkout", "-q", "-b", "main")
        (self.raiz / ".telar").mkdir()
        (self.raiz / ".telar" / "perfil.yaml").write_text(PERFIL)
        (self.raiz / ".telar" / "equipo.yaml").write_text("nombre: casa\npersonas: [Carla, Diego]\n")
        for ruta, texto in FICHAS.items():
            (self.raiz / ruta).mkdir(parents=True)
            (self.raiz / ruta / "README.md").write_text(texto)
        sh(self.raiz, "add", "."), sh(self.raiz, "commit", "-qm", "inicio"), sh(self.raiz, "push", "-q", "-u", "origin", "main")
        self.estado = self.base / "estado"
        self.config_ruta = self.base / "config.toml"
        self.config_ruta.write_text(CONFIG.format(raiz=self.raiz, estado=self.estado))
        os.environ["TELAR_CONFIG"] = str(self.config_ruta)
        self.addCleanup(campos.commitear_ya)

    def ctx(self):
        from telar.cli import Contexto

        return Contexto(config=cfg.cargar(self.config_ruta))

    def ficha(self, ruta: str) -> str:
        return (self.raiz / ruta / "README.md").read_text()

    def cambiar(self, ruta, campo, valor, version="", **kw):
        return campos.cambiar_unidad(self.ctx(), ruta, campo, valor, version, hoy=HOY, **kw)

    # ── lo que entrega ──

    def test_el_objeto_trae_sus_editables_y_su_version(self):
        from telar import objetos

        o = objetos.ver(self.ctx(), "proyecto:iniciativas/faro")
        self.assertEqual(o.version, campos.version_de(self.ficha("iniciativas/faro")))
        e = o.editables
        self.assertEqual(list(e), ["estado", "responsable", "plazo", "horas", "funcion"], "el estado de [iniciativas], y los del perfil")
        self.assertEqual(e["estado"]["valor"], "activo")
        self.assertEqual(e["estado"]["valores"][2], {"valor": "en curso", "clase": "curso"})
        self.assertEqual(e["estado"]["sinonimos"], {"activo": "en curso"})
        self.assertEqual([p["valor"] for p in e["responsable"]["valores"]], ["Ana", "Bruno", "Carla", "Diego"],
                         "las que ya son responsables de una, y las de .telar/equipo.yaml")
        self.assertEqual((e["plazo"]["valor"], e["plazo"]["vacio"]), ("", "sin plazo"))
        self.assertEqual((e["horas"]["min"], e["horas"]["max"], e["horas"]["unidad"]), (0, 400, "h"))
        self.assertEqual(e["funcion"]["solo_lectura"], "lo manda la persona: se cambia allá")
        enc = objetos.ver(self.ctx(), "proyecto:iniciativas/encuesta").editables
        self.assertIn("Planilla", enc["estado"]["solo_lectura"])
        alero = objetos.ver(self.ctx(), "proyecto:proyectos/alero").editables
        self.assertEqual(alero["estado"]["valor"], "Activo")
        self.assertIn("sale de {ruta:-1}", alero["cliente"]["solo_lectura"])

    def test_la_lista_de_proyectos_lleva_las_columnas_por_tipo(self):
        from telar.servicios import proyectos

        r = proyectos.lista(self.ctx())
        self.assertEqual(sorted(r.campos), ["iniciativa", "proyecto"])
        self.assertNotIn("valor", r.campos["iniciativa"]["estado"])
        faro = next(p.model_dump() for p in r.proyectos if p.model_dump()["ruta"] == "iniciativas/faro")
        self.assertEqual(faro["valores"]["responsable"], "Ana")
        self.assertEqual(faro["version"], campos.version_de(self.ficha("iniciativas/faro")))
        enc = next(p.model_dump() for p in r.proyectos if p.model_dump()["ruta"] == "iniciativas/encuesta")
        self.assertIn("estado", enc["bloqueados"])

    # ── escribir ──

    def test_escribe_solo_esa_linea_con_la_fecha_del_cambio(self):
        antes = self.ficha("iniciativas/faro")
        r = self.cambiar("iniciativas/faro", "estado", "En pausa", campos.version_de(antes))
        self.assertEqual((r["valor"], r["antes"], r["cambio"], r["deshecho"], r["subir"], r["espera"]),
                         ("en pausa", "activo", True, False, True, campos.ESPERA))
        self.assertEqual(self.ficha("iniciativas/faro"),
                         antes.replace('estado: "activo"', 'estado: "en pausa"').replace("2026-11-18", "2026-11-26"))
        self.assertEqual(r["version"], campos.version_de(self.ficha("iniciativas/faro")))
        self.assertEqual(r["archivo"], "iniciativas/faro/README.md")
        r = self.cambiar("iniciativas/faro", "responsable", "")
        self.assertIn('dueno: ""', self.ficha("iniciativas/faro"))
        self.cambiar("proyectos/alero", "estado", "pausado")
        self.assertIn("| Estado | Pausado |", self.ficha("proyectos/alero"))

    def test_lo_que_no_se_puede(self):
        v = campos.version_de(self.ficha("iniciativas/faro"))
        with self.assertRaises(ErrorDeServicio) as e:
            self.cambiar("iniciativas/faro", "estado", "rara", v)
        self.assertEqual(e.exception.codigo, 422)
        with self.assertRaises(ErrorDeServicio) as e:
            self.cambiar("iniciativas/encuesta", "estado", "terminada")
        self.assertEqual(e.exception.codigo, 403, "lo manda la planilla")
        with self.assertRaises(ErrorDeServicio) as e:
            self.cambiar("iniciativas/faro", "funcion", "x")
        self.assertEqual(e.exception.codigo, 403)
        with self.assertRaises(ErrorDeServicio) as e:
            self.cambiar("iniciativas/faro", "color", "x")
        self.assertEqual(e.exception.codigo, 404)
        with self.assertRaises(ErrorDeServicio) as e:
            self.cambiar("iniciativas/nada", "estado", "idea")
        self.assertEqual(e.exception.codigo, 404)
        # otro lo cambió mientras se miraba: nada se pisa, y se dice qué dice ahora y de quién
        f = self.raiz / "iniciativas/faro/README.md"
        f.write_text(f.read_text().replace('"activo"', '"terminada"'))
        with self.assertRaises(ErrorDeServicio) as e:
            self.cambiar("iniciativas/faro", "estado", "en pausa", v)
        self.assertEqual(e.exception.codigo, 409)
        self.assertEqual(e.exception.datos["valor"], "terminada")
        self.assertEqual(e.exception.datos["version"], campos.version_de(f.read_text()))
        self.assertEqual(e.exception.datos["quien"], "un cambio sin commitear en esta máquina")
        self.assertIn('"terminada"', f.read_text())
        f.chmod(0o444)
        try:
            with self.assertRaises(ErrorDeServicio) as e:
                self.cambiar("iniciativas/faro", "estado", "idea")
            self.assertEqual(e.exception.codigo, 403)
        finally:
            f.chmod(0o644)

    def test_lo_mismo_no_escribe(self):
        antes = self.ficha("iniciativas/faro")
        r = self.cambiar("iniciativas/faro", "estado", "en curso")
        self.assertEqual((r["cambio"], self.ficha("iniciativas/faro")), (False, antes), "«activo» ya es «en curso»")
        self.assertEqual(campos.esperando(), [])

    # ── el commit ──

    def test_el_commit_es_de_ese_archivo_y_se_sube_en_la_raiz(self):
        (self.raiz / "suelto.md").write_text("de otro\n")
        f = self.raiz / "iniciativas/molino/README.md"
        f2 = self.raiz / "iniciativas/faro/README.md"
        f2.write_text(f2.read_text() + "\nmedio escrito por otro\n")
        self.cambiar("iniciativas/molino", "estado", "en curso")
        self.cambiar("iniciativas/molino", "plazo", "2026-12-11")
        self.assertEqual(campos.esperando(), [str(f.resolve())], "un solo reloj por archivo")
        self.assertEqual(sh(self.raiz, "log", "--format=%s").count("campos:"), 0, "el commit espera la ventana")
        campos.commitear_ya()
        self.assertEqual(sh(self.raiz, "show", "--name-only", "--format=", "HEAD").split(), ["iniciativas/molino/README.md"])
        asunto = sh(self.raiz, "log", "-1", "--format=%s")
        self.assertIn("proyecto:iniciativas/molino · estado: idea → en curso", asunto)
        self.assertIn("plazo: 2026-12-04 → 2026-12-11", asunto)
        self.assertIn("plazo: 2026-12-11", sh(self.raiz, "show", "origin/main:iniciativas/molino/README.md"), "subido")
        estado = sh(self.raiz, "status", "--porcelain")
        self.assertIn("?? suelto.md", estado)
        self.assertIn(" M iniciativas/faro/README.md", estado, "lo de otros queda sin commitear")

    def test_deshacer_en_la_ventana_no_deja_commit(self):
        antes = self.ficha("iniciativas/faro")
        r = self.cambiar("iniciativas/faro", "estado", "en pausa")
        r2 = self.cambiar("iniciativas/faro", "estado", r["antes"], r["version"])
        self.assertTrue(r2["deshecho"])
        self.assertEqual(self.ficha("iniciativas/faro"), antes, "byte a byte, con su estado_desde de antes")
        self.assertEqual(campos.esperando(), [])
        campos.commitear_ya()
        self.assertEqual(sh(self.raiz, "log", "--format=%s").count("campos:"), 0)
        # un valor fuera de la lista se deshace igual (es lo que decía), aunque no se pueda elegir
        f = self.raiz / "iniciativas/molino/README.md"
        f.write_text(f.read_text().replace("estado: idea", "estado: revisión"))
        sh(self.raiz, "commit", "-qam", "revisión")
        r = self.cambiar("iniciativas/molino", "estado", "terminada")
        self.assertTrue(self.cambiar("iniciativas/molino", "estado", "revisión", r["version"])["deshecho"])
        with self.assertRaises(ErrorDeServicio):
            self.cambiar("iniciativas/molino", "estado", "revisión")

    def test_dos_campos_y_deshacer_uno_si_deja_commit(self):
        self.cambiar("iniciativas/molino", "estado", "en curso")
        r = self.cambiar("iniciativas/molino", "plazo", "2026-12-11")
        r2 = self.cambiar("iniciativas/molino", "plazo", r["antes"], r["version"])
        self.assertFalse(r2["deshecho"])
        campos.commitear_ya()
        asunto = sh(self.raiz, "log", "-1", "--format=%s")
        self.assertIn("estado: idea → en curso", asunto)
        self.assertNotIn("plazo", asunto, "lo que volvió no se dice")

    def test_el_reloj_commitea_solo(self):
        import time

        self.cambiar("iniciativas/molino", "estado", "en curso", espera=0.2)
        limite = time.time() + 20
        while time.time() < limite and "campos:" not in sh(self.raiz, "log", "-1", "--format=%s"):
            time.sleep(0.1)
        self.assertIn("campos:", sh(self.raiz, "log", "-1", "--format=%s"))

    def test_en_un_repositorio_de_equipo_queda_commiteado_sin_subir(self):
        equipo, origen = self.raiz / "equipo", self.base / "equipo.git"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(origen)], check=True)
        subprocess.run(["git", "clone", "-q", str(origen), str(equipo)], check=True, capture_output=True)
        sh(equipo, "config", "user.email", "x@x"), sh(equipo, "config", "user.name", "Ana"), sh(equipo, "checkout", "-q", "-b", "main")
        (equipo / ".telar").mkdir()
        (equipo / ".telar" / "perfil.yaml").write_text('version: 1\narquetipos:\n  iniciativa:\n    ruta: "ini/*/"\n')
        (equipo / "ini" / "roble").mkdir(parents=True)
        (equipo / "ini" / "roble" / "README.md").write_text("---\nestado: idea\n---\n# Roble\n")
        (equipo / "otro.md").write_text("de un compañero\n")
        sh(equipo, "add", "ini", ".telar"), sh(equipo, "commit", "-qm", "inicio"), sh(equipo, "push", "-q", "-u", "origin", "main")
        self.config_ruta.write_text(self.config_ruta.read_text() + f'\n[repos.equipo]\nruta = "{equipo}"\n')
        r = self.cambiar("equipo/ini/roble", "estado", "en curso")
        self.assertFalse(r["subir"], "en el de un equipo, lo sube su sincronización")
        campos.commitear_ya()
        self.assertIn("campos:", sh(equipo, "log", "-1", "--format=%s"))
        self.assertEqual(sh(equipo, "show", "--name-only", "--format=", "HEAD").split(), ["ini/roble/README.md"])
        self.assertEqual(sh(equipo, "rev-list", "--count", "origin/main..HEAD").strip(), "1", "commiteado, sin subir")
        self.assertIn("?? otro.md", sh(equipo, "status", "--porcelain"))
        self.assertEqual(sh(equipo, "stash", "list"), "", "nada de lo ajeno a un stash")
        # con `subir = true`, se sube
        self.config_ruta.write_text(self.config_ruta.read_text() + "subir = true\n")
        r = self.cambiar("equipo/ini/roble", "estado", "en pausa")
        self.assertTrue(r["subir"])

    def test_lo_que_choca_al_subir_queda_dicho(self):
        otra = self.base / "otra"
        subprocess.run(["git", "clone", "-q", str(self.origen), str(otra)], check=True, capture_output=True)
        sh(otra, "config", "user.email", "x@x"), sh(otra, "config", "user.name", "Bruno")
        f = otra / "iniciativas/molino/README.md"
        f.write_text(f.read_text().replace("estado: idea", "estado: terminada"))
        sh(otra, "commit", "-qam", "de otra máquina"), sh(otra, "push", "-q")
        self.cambiar("iniciativas/molino", "estado", "en curso")
        campos.commitear_ya()
        lista = campos.subidas(self.ctx().config)
        self.assertEqual([(x["relativa"], x["estado"]) for x in lista], [("iniciativas/molino/README.md", "choque")])
        self.assertIn("campos:", sh(self.raiz, "log", "-1", "--format=%s"), "el commit queda en esta máquina")
        self.assertTrue(campos.visto(self.ctx().config, lista[0]["archivo"]))
        self.assertEqual(campos.subidas(self.ctx().config), [])
        self.assertFalse(campos.visto(self.ctx().config, lista[0]["archivo"]))

    # ── la CLI y la API ──

    def test_la_cli_commitea_al_tiro(self):
        from telar.ordenes import objeto

        with contextlib.redirect_stdout(io.StringIO()) as dicho:
            self.assertEqual(objeto.main(["proyecto:iniciativas/molino", "campo", "estado", "en curso", "--json"], self.ctx()), 0)
        r = json.loads(dicho.getvalue())
        self.assertEqual((r["valor"], r["antes"], r["commit"]), ("en curso", "idea", "subido"))
        self.assertIn("estado: en curso", sh(self.raiz, "show", "origin/main:iniciativas/molino/README.md"))
        with contextlib.redirect_stdout(io.StringIO()) as dicho:
            self.assertEqual(objeto.main(["proyecto:iniciativas/molino"], self.ctx()), 0)
        self.assertIn("campo estado: en curso", dicho.getvalue())
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.assertNotEqual(objeto.main(["proyecto:iniciativas/molino", "campo", "estado"], self.ctx()), 0)

    @unittest.skipUnless(HAY_FASTAPI, "sin fastapi")
    def test_la_api(self):
        from fastapi.testclient import TestClient

        from telar import api

        c = TestClient(api.app)
        o = c.get("/objetos/proyecto:iniciativas/faro").json()
        self.assertIn("estado", o["editables"])
        r = c.post("/objetos/proyecto:iniciativas/faro/campos/estado", json={"valor": "en pausa", "version": o["version"]})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual((r.json()["antes"], r.json()["espera"]), ("activo", campos.ESPERA))
        r = c.post("/objetos/proyecto:iniciativas/faro/campos/estado", json={"valor": "idea", "version": o["version"]})
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.json()["valor"], "en pausa")
        r = c.post("/objetos/proyecto:iniciativas/faro/campos/estado", json={"valor": "rara"})
        self.assertEqual((r.status_code, r.json()["valores"][0]), (422, "idea"))
        self.assertEqual(c.post("/objetos/proyecto:iniciativas/encuesta/campos/estado", json={"valor": "idea"}).status_code, 403)
        self.assertEqual(c.post("/objetos/proyecto:iniciativas/faro/campos/color", json={"valor": "x"}).status_code, 404)
        self.assertEqual(c.post("/objetos/hilo:Faro/campos/estado", json={"valor": "x"}).status_code, 404)
        self.assertEqual(c.get("/campos/subidas").json(), {"subidas": []})
        self.assertEqual(c.post("/campos/subidas/visto", json={"archivo": "/nada"}).status_code, 404)


class ElRegistro(Prueba):
    def test_un_cambio_deja_el_comentario_del_final(self):
        from telar.tipos.registro import REGISTRO, cambiar

        texto = "---\ntitulo: Idea\nestado: idea   # idea · evaluando\nvalor: 'alto'\n---\nCuerpo.\n"
        antes = REGISTRO.leer(texto)
        despues = cambiar(antes, {"estado": "evaluando", "valor": "medio"})
        nuevo = REGISTRO.escribir(texto, antes, despues)
        self.assertIn("estado: evaluando   # idea · evaluando\n", nuevo)
        self.assertIn("valor: 'medio'\n", nuevo)


PERFIL_EQUIPO = """version: 1
arquetipos:
  proyecto:
    ruta: "operacion/proyectos/*/"
    campos:
      estado:
        tipo: lista
        nombre: estado a mano
        valores: [por partir, en ejecución, pausado, terminado, cerrado]
        sinonimos: { activo: en ejecución }
        vacio: el del PMO
        desde: estado_desde
      estado_por: { tipo: texto, nombre: por qué, largo: 120, vacio: sin razón }
      gestor: { tipo: persona, en: "{campo:Gestor}", manda: el PMO }
      plazo: { tipo: fecha, en: "{campo:Fin}", manda: el PMO }
  iniciativa:
    ruta: "operacion/iniciativas/*/"
    campos:
      dueno: { tipo: persona, nombre: dueño, vacio: sin dueño }
      plazo: { tipo: fecha, vacio: sin plazo }
"""

FICHAS_EQUIPO = {
    "operacion/proyectos/faro": ("---\ntitulo: Faro\narea: Taller\nestado: terminado\nestado_desde: 2026-10-29\n"
                                 "estado_por: entregado; falta cerrarlo en el PMO\n---\n# Faro\n\n## Info general\n\n| Campo | Valor |\n"
                                 "|---|---|\n| **Estado** | Terminado · a mano · PMO: cierre |\n| Gestor | Ana Pérez |\n| Fin | 2026-12-18 |\n"),
    "operacion/proyectos/molino": ("---\ntitulo: Molino\n---\n# Molino\n\n| Campo | Valor |\n|---|---|\n| Estado | Activo · PMO: pista |\n"
                                   "| Gestor | Bruno Díaz |\n| Fin | 2027-01-15 |\n"),
    "operacion/iniciativas/club": ("---\ntitulo: Club\ndueno: \"Carla Soto\"\nestado: \"en curso\"\nfuncion: \"la que propuso la IA\"\n"
                                   "---\n# Club\n"),
    "operacion/iniciativas/encuesta": ("---\ntitulo: Encuesta\ndueno: \"Mesa: Ana (visión), Bruno (plazos)\"\nestado: idea\n---\n# Encuesta\n"),
}


@unittest.skipUnless(shutil.which("git"), "sin git")
class UnRepositorioDeEquipo(Prueba):
    """La declaración que se le propone al repositorio de un equipo (su `.telar/perfil.yaml`): en un proyecto, la
    corrección a mano del estado (`estado`, `estado_desde`, `estado_por` del frontmatter), y el gestor y el fin que
    proyecta el PMO, de solo lectura; en una iniciativa, su estado de `[iniciativas]`, su dueño y su plazo, y `funcion`
    no. Lo commiteado queda en la máquina, sin subir."""

    def setUp(self):
        super().setUp()
        self.base = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.base, ignore_errors=True)
        origen, self.raiz = self.base / "equipo.git", self.base / "equipo"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(origen)], check=True)
        subprocess.run(["git", "clone", "-q", str(origen), str(self.raiz)], check=True, capture_output=True)
        sh(self.raiz, "config", "user.email", "x@x"), sh(self.raiz, "config", "user.name", "x"), sh(self.raiz, "checkout", "-q", "-b", "main")
        (self.raiz / ".telar").mkdir()
        (self.raiz / ".telar" / "perfil.yaml").write_text(PERFIL_EQUIPO)
        for ruta, texto in FICHAS_EQUIPO.items():
            (self.raiz / ruta).mkdir(parents=True)
            (self.raiz / ruta / "README.md").write_text(texto)
        sh(self.raiz, "add", "."), sh(self.raiz, "commit", "-qm", "inicio"), sh(self.raiz, "push", "-q", "-u", "origin", "main")
        casa = self.base / "casa"
        casa.mkdir()
        self.config_ruta = self.base / "config.toml"
        self.config_ruta.write_text(f'raiz = "{self.base}"\nestado = "{self.base / "estado"}"\n\n[modos.tactica]\niniciativas = "iniciativa"\n\n'
                                    '[iniciativas]\nestados = ["idea", "diseño", "en curso", "en pausa", "terminada", "descartada"]\n\n'
                                    f'[repos.equipo]\nruta = "{self.raiz}"\n')
        os.environ["TELAR_CONFIG"] = str(self.config_ruta)
        self.addCleanup(campos.commitear_ya)

    def ctx(self):
        from telar.cli import Contexto

        return Contexto(config=cfg.cargar(self.config_ruta))

    def ficha(self, ruta: str) -> str:
        return (self.raiz / ruta / "README.md").read_text()

    def test_lo_que_se_ve_y_lo_que_se_cambia(self):
        from telar import objetos

        e = objetos.ver(self.ctx(), "proyecto:equipo/operacion/proyectos/faro").editables
        self.assertEqual(list(e), ["estado", "estado_por", "gestor", "plazo"])
        self.assertEqual((e["estado"]["valor"], e["estado"]["nombre"], e["estado"]["vacio"]), ("terminado", "estado a mano", "el del PMO"))
        self.assertEqual(e["estado_por"]["valor"], "entregado; falta cerrarlo en el PMO")
        self.assertEqual((e["gestor"]["valor"], e["gestor"]["solo_lectura"]), ("Ana Pérez", "lo manda el PMO: se cambia allá"))
        self.assertEqual((e["plazo"]["valor"], e["plazo"]["solo_lectura"]), ("2026-12-18", "lo manda el PMO: se cambia allá"))
        m = objetos.ver(self.ctx(), "proyecto:equipo/operacion/proyectos/molino").editables
        self.assertEqual(m["estado"]["valor"], "", "sin corrección: rige el del PMO")
        i = objetos.ver(self.ctx(), "proyecto:equipo/operacion/iniciativas/club").editables
        self.assertEqual(list(i), ["estado", "dueno", "plazo"], "el estado de [iniciativas]; funcion no")
        self.assertEqual([x["valor"] for x in i["dueno"]["valores"]], ["Carla Soto"], "una explicación larga no es una persona")

    def test_corregir_el_estado_y_quitar_la_correccion(self):
        doc = "operacion/proyectos/molino"
        r = campos.cambiar_unidad(self.ctx(), f"equipo/{doc}", "estado", "Pausado", hoy=HOY)
        self.assertFalse(r["subir"], "en el de un equipo, lo sube su sincronización")
        self.assertIn("estado: pausado\nestado_desde: 2026-11-26\n", self.ficha(doc))
        campos.cambiar_unidad(self.ctx(), f"equipo/{doc}", "estado_por", "el cliente pidió parar", hoy=HOY)
        self.assertIn("estado_por: el cliente pidió parar\n", self.ficha(doc))
        self.assertIn("| Estado | Activo · PMO: pista |", self.ficha(doc), "la fila que escribe el PMO no se toca")
        with self.assertRaises(ErrorDeServicio) as e:
            campos.cambiar_unidad(self.ctx(), f"equipo/{doc}", "gestor", "Ana Pérez")
        self.assertEqual(e.exception.codigo, 403)
        campos.commitear_ya()
        self.assertEqual(sh(self.raiz, "rev-list", "--count", "origin/main..HEAD").strip(), "1", "un commit, sin subir")
        campos.cambiar_unidad(self.ctx(), f"equipo/{doc}", "estado", "", hoy=HOY)
        self.assertIn('estado: ""\n', self.ficha(doc), "quitar la corrección: vuelve a regir el del PMO")

    def test_el_dueno_y_el_plazo_de_una_iniciativa(self):
        doc = "operacion/iniciativas/club"
        campos.cambiar_unidad(self.ctx(), f"equipo/{doc}", "dueno", "Diego Rojas", hoy=HOY)
        campos.cambiar_unidad(self.ctx(), f"equipo/{doc}", "plazo", "2026-12-15", hoy=HOY)
        texto = self.ficha(doc)
        self.assertIn('dueno: "Diego Rojas"\n', texto, "con sus comillas de antes")
        self.assertIn("plazo: 2026-12-15\n---\n", texto, "una clave nueva, al final del frontmatter")
        self.assertIn('funcion: "la que propuso la IA"', texto)
        with self.assertRaises(ErrorDeServicio) as e:
            campos.cambiar_unidad(self.ctx(), f"equipo/{doc}", "funcion", "otra")
        self.assertEqual(e.exception.codigo, 404, "funcion no se declara")


IDEA = """---
titulo: Versión corta
estado: idea   # idea · evaluando
valor: alto
responsable: Ana
---
Lo que se propone.

## Historia
- 2026-10-29 10:00 [creada]
"""


@unittest.skipUnless(shutil.which("git"), "sin git")
class LasIdeas(Prueba):
    """Los campos de una idea, de `ideas.campos` de .telar/productos.yaml (en lista o como mapa)."""

    def setUp(self):
        super().setUp()
        self.base = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.base, ignore_errors=True)
        self.raiz = self.base / "casa"
        self.raiz.mkdir()
        sh(self.raiz, "init", "-q", "-b", "main"), sh(self.raiz, "config", "user.email", "x@x"), sh(self.raiz, "config", "user.name", "x")
        (self.raiz / ".telar").mkdir()
        (self.raiz / ".telar" / "perfil.yaml").write_text('version: 1\narquetipos:\n  servicio:\n    ruta: "servicios/*/"\n')
        self.productos = self.raiz / ".telar" / "productos.yaml"
        self.productos.write_text("productos:\n  arquetipo: servicio\nideas:\n  campos: [valor, esfuerzo, origen, responsable, nota]\n")
        (self.raiz / "servicios" / "taller" / "backlog").mkdir(parents=True)
        (self.raiz / "servicios" / "taller" / "README.md").write_text("# Taller\n")
        self.idea = self.raiz / "servicios" / "taller" / "backlog" / "I01.md"
        self.idea.write_text(IDEA)
        (self.raiz / "servicios" / "taller" / "backlog" / "I02.md").write_text(IDEA.replace("Ana", "Bruno"))
        sh(self.raiz, "add", "."), sh(self.raiz, "commit", "-qm", "inicio")
        self.config_ruta = self.base / "config.toml"
        self.config_ruta.write_text(f'raiz = "{self.raiz}"\nestado = "{self.base / "estado"}"\n')
        os.environ["TELAR_CONFIG"] = str(self.config_ruta)
        self.addCleanup(campos.commitear_ya)

    def ctx(self):
        from telar.cli import Contexto

        return Contexto(config=cfg.cargar(self.config_ruta))

    def test_de_la_lista_de_siempre(self):
        from telar import objetos

        e = objetos.ver(self.ctx(), "idea:servicios/taller/I01").editables
        self.assertEqual(list(e), ["estado", "titulo", "valor", "esfuerzo", "responsable", "nota"],
                         "el título, sin declararlo; origen lo pone telar")
        self.assertEqual((e["titulo"]["tipo"], e["titulo"]["nombre"], e["titulo"]["valor"], e["titulo"].get("vacio", "")),
                         ("texto", "título", "Versión corta", ""), "un texto que no se puede dejar vacío")
        self.assertEqual((e["estado"]["valor"], e["valor"]["tipo"], e["responsable"]["tipo"], e["nota"]["tipo"]),
                         ("idea", "lista", "persona", "texto"))
        self.assertEqual([x["valor"] for x in e["responsable"]["valores"]], ["Ana", "Bruno"])
        self.assertEqual(e["estado"]["valores"][1], {"valor": "evaluando", "clase": "preparacion"})

    def test_como_mapa(self):
        from telar import productos

        self.productos.write_text("productos:\n  arquetipo: servicio\nideas:\n  campos:\n"
                                  "    estado: {tipo: lista, valores: [idea, lista, hecha]}\n"
                                  "    valor: {tipo: lista, valores: [alto, bajo], vacio: sin valor}\n"
                                  "    responsable: {tipo: persona, vacio: sin responsable, valores: [Carla]}\n")
        decl, fallas = productos.declaraciones(self.ctx().config)
        self.assertEqual(fallas, [])
        self.assertEqual((decl[0].ideas.estados, decl[0].ideas.campos, decl[0].ideas.opciones["valor"]),
                         (["idea", "lista", "hecha"], ["valor", "responsable"], ["alto", "bajo"]))
        self.assertEqual([x["valor"] for x in productos.listar(self.ctx())["declaraciones"][0]["ideas"]["editables"]["responsable"]["valores"]],
                         ["Ana", "Bruno", "Carla"])
        self.productos.write_text("productos:\n  arquetipo: servicio\nideas:\n  campos:\n    valor: {tipo: color}\n")
        self.assertEqual(len(productos.declaraciones(self.ctx().config)[1]), 1, "una declaración que no se entiende es una falla")

    def test_los_datos_de_un_producto(self):
        """Lo que su arquetipo declara (la vigencia de su ficha, quién lo lleva) llega con cada producto, con su valor; y
        se cambia en su README, esa línea y nada más."""
        from telar import objetos, productos

        (self.raiz / ".telar" / "perfil.yaml").write_text(
            'version: 1\narquetipos:\n  servicio:\n    ruta: "servicios/*/"\n    campos:\n'
            '      vigencia: { tipo: lista, valores: [vigente, borrador, obsoleto, archivado] }\n'
            '      dueno: { tipo: persona, nombre: dueño, vacio: sin dueño }\n')
        readme = self.raiz / "servicios" / "taller" / "README.md"
        readme.write_text('---\nvigencia: borrador\ndueno: "Ana Pérez"\nactualizado: 2026-11-01\n---\n# Taller\n')
        (self.raiz / "servicios" / "huerto" / "backlog").mkdir(parents=True)
        (self.raiz / "servicios" / "huerto" / "README.md").write_text("---\nvigencia: vigente\n---\n# Huerto\n")
        p = {x["ruta"]: x for x in productos.listar(self.ctx())["productos"]}
        e = p["servicios/taller"]["editables"]
        self.assertEqual(list(e), ["vigencia", "dueno"])
        self.assertEqual((e["vigencia"]["valor"], [v["valor"] for v in e["vigencia"]["valores"]], e["dueno"]["valor"]),
                         ("borrador", ["vigente", "borrador", "obsoleto", "archivado"], "Ana Pérez"))
        self.assertIn("Ana Pérez", [v["valor"] for v in p["servicios/huerto"]["editables"]["dueno"]["valores"]],
                      "las personas que ya llevan uno, en todos")
        d = p["servicios/taller"]["direccion"] if p["servicios/taller"].get("direccion") else "proyecto:servicios/taller"
        objetos.cambiar(self.ctx(), d, "vigencia", "vigente", p["servicios/taller"]["version"])
        self.assertEqual(readme.read_text(), '---\nvigencia: vigente\ndueno: "Ana Pérez"\nactualizado: 2026-11-01\n---\n# Taller\n',
                         "solo esa línea: actualizado no se toca")
        with self.assertRaises(ErrorDeServicio) as er:
            objetos.cambiar(self.ctx(), d, "vigencia", "activo")
        self.assertEqual(er.exception.codigo, 422, "fuera del vocabulario, no")

    def test_cambiar_y_deshacer(self):
        from telar import objetos

        v = objetos.ver(self.ctx(), "idea:servicios/taller/I01").version
        r = objetos.cambiar(self.ctx(), "idea:servicios/taller/I01", "estado", "evaluando", v)
        self.assertEqual((r.valor, r.antes, r.subir), ("evaluando", "idea", True))
        texto = self.idea.read_text()
        self.assertIn("estado: evaluando   # idea · evaluando\n", texto, "el comentario se queda")
        self.assertRegex(texto, r"\[cambio\] estado: idea → evaluando\n$")
        r2 = objetos.cambiar(self.ctx(), "idea:servicios/taller/I01", "estado", "idea", r.version)
        self.assertTrue(r2.deshecho)
        self.assertEqual(self.idea.read_text(), IDEA, "sin la línea de la historia")
        with self.assertRaises(ErrorDeServicio) as e:
            objetos.cambiar(self.ctx(), "idea:servicios/taller/I01", "valor", "enorme")
        self.assertEqual(e.exception.codigo, 422)
        with self.assertRaises(ErrorDeServicio) as e:
            objetos.cambiar(self.ctx(), "idea:servicios/taller/I01", "estado", "evaluando", v[:-1] + "0")
        self.assertEqual(e.exception.codigo, 409)
        objetos.cambiar(self.ctx(), "idea:servicios/taller/I01", "responsable", "Carla")
        # el título: esa línea y nada más; vacío, no
        objetos.cambiar(self.ctx(), "idea:servicios/taller/I01", "titulo", "Versión larga, con un caso")
        self.assertIn("titulo: Versión larga, con un caso\n", self.idea.read_text())
        with self.assertRaises(ErrorDeServicio) as e:
            objetos.cambiar(self.ctx(), "idea:servicios/taller/I01", "titulo", "  ")
        self.assertEqual(e.exception.codigo, 422)
        campos.commitear_ya()
        self.assertEqual(sh(self.raiz, "show", "--name-only", "--format=", "HEAD").split(), ["servicios/taller/backlog/I01.md"])


MANIFIESTO = """nombre = "correo"
[ordenes.ver]
comando = ["bin/c", "ver"]
consulta = true
[ordenes.poner]
comando = ["bin/c", "poner"]
consulta = true
[objetos.correo]
ver = "ver"
[objetos.correo.campos.carpeta]
tipo = "lista"
valores = ["entrada", "hecho"]
escribir = "poner"
[objetos.correo.campos.de]
tipo = "texto"
"""

BIN = """#!/usr/bin/env python3
import json, sys
p = json.loads(sys.stdin.read() or "{}")
if sys.argv[1] == "ver":
    print(json.dumps({"titulo": "un correo", "campos": {"carpeta": "entrada", "de": "ana"}, "version": "v1"}))
else:
    print(json.dumps({"antes": "entrada", "valor": p["valor"], "version": "v2", "recibido": p}))
"""


class UnModulo(Prueba):
    def setUp(self):
        super().setUp()
        import stat

        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.carpeta = self.tmp / "correo"
        (self.carpeta / "bin").mkdir(parents=True)
        (self.carpeta / "modulo.toml").write_text(MANIFIESTO)
        c = self.carpeta / "bin" / "c"
        c.write_text(BIN)
        c.chmod(c.stat().st_mode | stat.S_IEXEC)

    def test_sus_campos_por_su_consulta(self):
        from types import SimpleNamespace

        from telar import modulos, objetos

        m = modulos.leer("correo", self.carpeta)
        ctx = SimpleNamespace(config=SimpleNamespace(raiz=self.tmp, modulos=(m,), repos=(), bus=None, origen=None,
                                                     ruta=self.tmp / "no-hay.toml"))
        o = objetos.ver(ctx, "correo:1a")
        self.assertEqual(o.editables["carpeta"]["valor"], "entrada")
        self.assertEqual(o.editables["de"]["solo_lectura"], "su módulo no dice cómo se escribe")
        r = objetos.cambiar(ctx, "correo:1a", "carpeta", "HECHO", "v1")
        self.assertEqual((r.valor, r.antes, r.version), ("hecho", "entrada", "v2"))
        with self.assertRaises(ErrorDeServicio) as e:
            objetos.cambiar(ctx, "correo:1a", "carpeta", "otra")
        self.assertEqual(e.exception.codigo, 422)
        with self.assertRaises(ErrorDeServicio) as e:
            objetos.cambiar(ctx, "correo:1a", "de", "bruno")
        self.assertEqual(e.exception.codigo, 403)
        (self.carpeta / "modulo.toml").write_text(MANIFIESTO.replace('escribir = "poner"', 'escribir = "nada"'))
        with self.assertRaises(modulos.ErrorDeModulo):
            modulos.leer("correo", self.carpeta)


if __name__ == "__main__":
    unittest.main()
