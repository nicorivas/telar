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


class LaFilaQueFalta(Prueba):
    """`con_celda` con `hermanas`: la fila que falta se agrega a la tabla de campos, y el resto queda byte a byte."""

    def agrega(self, antes: str, despues: str, fila: str, valor="Ana", hermanas=("Estado",), clave="Gestor") -> None:
        """Que el texto `antes + despues` quede con `fila` entremedio, y que se lea."""
        self.assertEqual(frontmatter.sin_fila(antes + despues, clave, hermanas), "")
        nuevo, decia = frontmatter.con_celda(antes + despues, clave, valor, hermanas)
        self.assertEqual((nuevo, decia), (antes + fila + despues, ""))
        self.assertEqual(frontmatter.celda(nuevo, clave), valor)

    def no_agrega(self, texto: str, porque: str, hermanas=("Estado",)) -> None:
        self.assertIn(porque, frontmatter.sin_fila(texto, "Gestor", hermanas))
        with self.assertRaises(frontmatter.ErrorDeFrontmatter) as e:
            frontmatter.con_celda(texto, "Gestor", "Ana", hermanas)
        self.assertIn(porque, str(e.exception))

    def test_se_escribe_como_las_otras(self):
        resto = "\n## Notas\n\n- [ ] algo  \n\n| Día | Sala |\n|---|---|\n| lunes | 2 |\n"
        cabeza = "---\nt: x   # nota\n---\n# Faro\n\n| Campo | Valor |\n|---|---|\n"
        self.agrega(cabeza + "| **Estado** | Activo |\n| **Cliente** | Alero |\n", resto, "| **Gestor** | Ana |\n")
        self.agrega(cabeza + "| Estado | Activo |\n", resto, "| Gestor | Ana |\n")
        self.agrega(cabeza, resto, "| Gestor | Ana |\n")
        self.agrega("|Campo|Valor|\n|---|---|\n|Estado|Activo|\n", "", "|Gestor|Ana|\n")
        self.agrega("| Campo   | Valor  |\n|---------|--------|\n| Estado  | Activo |\n| Cliente | Alero  |\n", "",
                    "| Gestor  | Ana    |\n")
        self.agrega("\ufeff" + (cabeza + "| Estado | Activo |\n").replace("\n", "\r\n"), resto.replace("\n", "\r\n"), "| Gestor | Ana |\r\n")
        self.agrega(cabeza + "| Estado | Activo |", "", "\n| Gestor | Ana |")

    def test_cual_es_la_tabla_de_campos(self):
        otra = "| Día | Sala |\n|---|---|\n| lunes | 2 |\n\n"
        campo = "| Campo | Valor |\n|---|---|\n| Cliente | Alero |\n"
        self.agrega(otra + campo, "\n" + otra, "| Gestor | Ana |\n")
        sin_nombre = "| | |\n|---|---|\n| Estado | Activo |\n"
        self.agrega(otra + sin_nombre, "", "| Gestor | Ana |\n")
        self.agrega(campo + "\n" + sin_nombre, "", "| Gestor | Ana |\n")  # la que ya tiene una fila de otro campo manda
        self.no_agrega(sin_nombre, "no tiene tabla de campos", hermanas=())
        self.no_agrega(campo + "\n" + campo, "tiene 2 tablas")
        self.no_agrega(sin_nombre + "\n" + campo + "| Estado | Activo |\n", "tiene 2 tablas")
        self.no_agrega("| Estado | Cantidad |\n|---|---|\n| Activo | 3 |\n", "no tiene tabla de campos")
        self.no_agrega("| Campo | Valor | Nota |\n|---|---|---|\n| Estado | Activo | x |\n", "no tiene tabla de campos")
        self.no_agrega(campo + "| Gestor | Ana\n", "no tiene tabla de campos")  # una fila a medias no se entiende

    def test_lo_que_no_cuenta_como_tabla(self):
        campo = "| Campo | Valor |\n|---|---|\n| Estado | Activo |\n"
        self.no_agrega("# Faro\n\nSin tabla.\n", "no tiene tabla de campos")
        codigo = f"```\n{campo}```\n"
        for nada in (codigo, f"~~~md\n```\n{campo}~~~\n", f"<!--\n{campo}-->\n", f"---\nx: |\n  a\n{campo}---\n",
                     "".join("    " + x + "\n" for x in campo.splitlines())):
            with self.subTest(nada=nada):
                self.no_agrega(nada, "no tiene tabla de campos")
        self.agrega(codigo + "\n" + campo, "\n" + codigo, "| Gestor | Ana |\n")

    def test_lo_que_no_se_escribe(self):
        texto = "| Campo | Valor |\n|---|---|\n| Estado | Activo |\n"
        for malo in ("a | b", "a\nb"):
            with self.subTest(malo=malo), self.assertRaises(frontmatter.ErrorDeFrontmatter):
                frontmatter.con_celda(texto, "Gestor", malo, ["Estado"])
        self.assertEqual(frontmatter.con_celda(texto, "Gestor", "", ["Estado"]), (texto, ""), "vacío no agrega la fila")
        with self.assertRaises(frontmatter.ErrorDeFrontmatter):
            frontmatter.con_celda(texto, "Gestor", "Ana")
        dos = texto + "| Gestor | Ana |\n| Gestor | Bruno |\n"
        self.no_agrega(dos, "tiene 2 filas")
        con, _ = frontmatter.con_celda(texto, "Gestor", "Ana", ["Estado"])
        vacia, _ = frontmatter.con_celda(con, "Gestor", "", ["Estado"])
        self.assertEqual(vacia, texto + "| Gestor |  |\n", "vaciarla deja la fila")
        self.assertEqual(frontmatter.con_celda(vacia, "Gestor", "Ana", ["Estado"])[0], con, "y llenarla de nuevo no la ensancha")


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

    def test_una_lista_abierta(self):
        (c,) = campos.leer({"sala": {"tipo": "lista", "abierta": True, "valores": ["Norte"], "vacio": "sin sala"}})
        c = campos.con_valores(c, ["sur", "Sur", "Sur", "norte", "Este"])
        self.assertEqual([o.valor for o in c.valores], ["Norte", "Sur", "Este"], "lo más usado primero, y cada uno una vez")
        self.assertEqual((campos.valor_de(c, "SUR"), campos.valor_de(c, "Oeste"), campos.valor_de(c, "")), ("Sur", "Oeste", ""))
        self.assertEqual(campos.leer({"sala": {"tipo": "lista", "abierta": True}})[0].valores, (), "sin valores: solo lo que se usa")

    def test_lo_que_no_se_entiende(self):
        malos = [{"x": {"tipo": "color"}}, {"x": {"tipo": "lista"}}, {"x": {"tipo": "lista", "valores": ["a", "A"]}},
                 {"x": {"tipo": "lista", "valores": ["a"], "sinonimos": {"b": "c"}}}, {"x": {"otra": 1}},
                 {"x": {"tipo": "numero", "min": 5, "max": 1}}, {"x": {"tipo": "texto", "abierta": True}},
                 {"x": {"tipo": "lista", "valores": [{"valor": "a", "clase": "rara"}]}},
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
        self.assertEqual(campos.leer_valor(c, ficha.format("FARO3")), ("FARO3", ""))
        for relleno in ("por asignar", "Pendiente", "—"):
            with self.subTest(relleno=relleno):
                self.assertEqual(campos.leer_valor(c, ficha.format(relleno)), ("", ""), "cuenta como sin código")
        d = campos.declaracion(c)
        self.assertEqual((d["columna"], d["vacios"]), ("antes", ["Pendiente", "Por asignar", "—"]))
        self.assertEqual(campos.editable(c, "FARO3")["columna"], "antes", "la página sabe dónde va de fábrica")
        nuevo, antes = campos._con_valor(c, ficha.format("Por asignar"), "FAR", "2026-11-27")
        self.assertEqual((antes, campos.leer_valor(c, nuevo)[0]), ("Por asignar", "FAR"), "y se escribe en su celda")
        (despues,) = campos.leer({"estado": {"tipo": "lista", "valores": ["a"], "columna": "despues"}})
        self.assertEqual(campos.editable(despues, "a")["columna"], "despues", "o después del nombre, en toda vista")
        for mala in ({"columna": "medio"}, {"vacios": {"x": 1}}):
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
        self.assertEqual(list(e), ["estado", "responsable", "plazo", "horas", "funcion", "prioridad"],
                         "el estado de [iniciativas], los del perfil y los que telar ya conoce")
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
        # sale de su carpeta: se lee de ahí, y no se cambia
        self.assertEqual((alero["cliente"]["valor"], alero["cliente"]["solo_lectura"]), ("alero", "sale de su carpeta: se ve, no se cambia"))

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

    # ── las `areas` del perfil, que son un campo más; y los de la ficha de una iniciativa ──

    def con_areas(self) -> None:
        (self.raiz / ".telar" / "perfil.yaml").write_text(PERFIL + "areas: [Taller, Huerto]\n")
        for ruta, area in (("iniciativas/faro", "Obras"), ("iniciativas/encuesta", "Obras"), ("iniciativas/molino", "taller")):
            f = self.raiz / ruta / "README.md"
            f.write_text(f.read_text().replace("---\n", f"---\narea: {area}\n", 1))

    def test_el_area_ofrece_las_del_perfil_y_las_que_se_usan(self):
        from telar import objetos
        from telar.servicios import proyectos

        self.con_areas()
        a = objetos.ver(self.ctx(), "proyecto:proyectos/alero").editables["area"]
        self.assertEqual((a["tipo"], a["nombre"], a["valor"], a["vacio"], a["abierta"]), ("lista", "área", "", "sin área", True))
        self.assertEqual([v["valor"] for v in a["valores"]], ["Taller", "Huerto", "Obras"],
                         "las del perfil en su orden, y después las que se usan; «taller» ya está")
        r = proyectos.lista(self.ctx())
        self.assertEqual({k: [v["valor"] for v in c["area"]["valores"]] for k, c in r.campos.items()},
                         {"iniciativa": ["Taller", "Huerto", "Obras"], "proyecto": ["Taller", "Huerto", "Obras"]})

    def test_el_area_es_el_mismo_campo_que_declarado_a_mano(self):
        """Nada propio del área: otro campo declarado igual, con otro nombre, ofrece y escribe lo mismo; y sin `areas`, no hay."""
        from telar import objetos
        from telar.servicios import proyectos

        self.assertNotIn("area", objetos.ver(self.ctx(), "proyecto:proyectos/alero").editables, "un perfil sin `areas` no tiene ese campo")
        self.con_areas()
        area = campos.de_areas(["Taller", "Huerto"])
        self.assertEqual(area, campos.leer({"area": {"tipo": "lista", "nombre": "área", "plural": "áreas", "vacio": "sin área", "abierta": True,
                                                     "valores": ["Taller", "Huerto"]}}))
        zona = "{tipo: lista, nombre: zona, vacio: sin zona, abierta: true, valores: [Norte]}"
        perfil = (PERFIL.replace('      cliente: {tipo: texto, en: "{ruta:-1}"}\n', f'      cliente: {{tipo: texto, en: "{{ruta:-1}}"}}\n      zona: {zona}\n'))
        i = perfil.index("campos:", perfil.index("  iniciativa:")) + len("campos:\n")
        (self.raiz / ".telar" / "perfil.yaml").write_text(perfil[:i] + f"      zona: {zona}\n" + perfil[i:])
        f = self.raiz / "iniciativas/faro/README.md"
        f.write_text(f.read_text().replace("---\n", "---\nzona: Costa\n", 1))
        r = proyectos.lista(self.ctx())
        self.assertEqual({k: [v["valor"] for v in c["zona"]["valores"]] for k, c in r.campos.items()},
                         {"iniciativa": ["Norte", "Costa"], "proyecto": ["Norte", "Costa"]}, "declarado igual en dos arquetipos: lo usado en los dos")
        self.assertEqual(self.cambiar("proyectos/alero", "zona", "costa")["valor"], "Costa")
        self.assertTrue(self.ficha("proyectos/alero").startswith("---\nzona: Costa\n---\n"))

    def test_asignar_un_area_a_quien_no_la_tiene(self):
        self.con_areas()
        antes = self.ficha("proyectos/alero")
        r = self.cambiar("proyectos/alero", "area", "obras")
        self.assertEqual(r["valor"], "Obras", "una que ya hay se escribe como está, no nace otra igual")
        self.assertEqual(self.ficha("proyectos/alero"), "---\narea: Obras\n---\n" + antes)
        self.assertEqual(self.cambiar("proyectos/alero", "area", "")["deshecho"], True)
        self.assertEqual(self.ficha("proyectos/alero"), antes, "deshacer lo deja como estaba, sin frontmatter")
        self.assertEqual(self.cambiar("proyectos/alero", "area", " Mar  adentro ")["valor"], "Mar adentro", "una nueva, escrita a mano")
        self.assertEqual(self.cambiar("iniciativas/molino", "area", "Taller")["antes"], "taller")
        self.assertIn("area: Taller\n", self.ficha("iniciativas/molino"), "elegir la misma, bien escrita, la corrige")
        with self.assertRaises(ErrorDeServicio) as e:
            self.cambiar("proyectos/alero", "area", "x" * 61)
        self.assertEqual(e.exception.codigo, 422)

    def test_el_arquetipo_que_declara_la_suya_manda(self):
        from telar import objetos

        con = PERFIL.replace('      cliente: {tipo: texto, en: "{ruta:-1}"}\n',
                             '      cliente: {tipo: texto, en: "{ruta:-1}"}\n      zona: {tipo: texto, en: "{frontmatter:area}", manda: la oficina}\n')
        con += "areas: [Taller]\n"
        (self.raiz / ".telar" / "perfil.yaml").write_text(con)
        e = objetos.ver(self.ctx(), "proyecto:proyectos/alero").editables
        self.assertNotIn("area", e, "su misma línea, con otro nombre: una sola manera de cambiarla")
        self.assertIn("la oficina", e["zona"]["solo_lectura"])
        (self.raiz / ".telar" / "perfil.yaml").write_text(con.replace("zona: {tipo: texto", "area: {tipo: texto"))
        with self.assertRaises(ErrorDeServicio) as x:
            self.cambiar("proyectos/alero", "area", "Obras")
        self.assertEqual(x.exception.codigo, 403)

    def test_proxima_decision_es_un_campo_solo_si_el_perfil_lo_declara(self):
        with self.assertRaises(ErrorDeServicio) as e:
            self.cambiar("iniciativas/faro", "proxima_decision", "si se abre en marzo")
        self.assertEqual(e.exception.codigo, 404)
        perfil = self.raiz / ".telar" / "perfil.yaml"
        con = PERFIL.replace("      funcion:", "      proxima_decision: {tipo: texto, nombre: próxima decisión}\n      funcion:", 1)
        self.assertNotEqual(con, PERFIL)
        perfil.write_text(con)
        self.cambiar("iniciativas/faro", "proxima_decision", "si se abre en marzo")
        self.assertIn("proxima_decision: si se abre en marzo\n---\n", self.ficha("iniciativas/faro"))

    # ── la prioridad: la tiene toda unidad, sin declararla ──

    def test_la_prioridad_se_escribe_con_palabras(self):
        from telar import objetos

        for ruta in ("iniciativas/molino", "proyectos/alero"):
            with self.subTest(ruta=ruta):
                antes = self.ficha(ruta)
                e = objetos.ver(self.ctx(), f"proyecto:{ruta}").editables["prioridad"]
                self.assertEqual((e["tipo"], e["valor"], e["vacio"], e["en"]), ("lista", "", "sin prioridad", "{frontmatter:prioridad}"))
                self.assertEqual(e["valores"], [{"valor": "alta"}, {"valor": "media"}, {"valor": "baja"}])
                self.assertEqual(self.cambiar(ruta, "prioridad", "Alta")["valor"], "alta")
                self.assertIn("\nprioridad: alta\n", self.ficha(ruta))
                self.assertEqual(self.cambiar(ruta, "prioridad", "3")["valor"], "baja", "el número del hilo se escribe con su palabra")
                self.assertIn("\nprioridad: baja\n", self.ficha(ruta))
                self.assertEqual(self.cambiar(ruta, "prioridad", "")["deshecho"], True)
                self.assertEqual(self.ficha(ruta), antes, "quitarla lo deja como estaba")
        for malo in ("P1", "0", "4", "alto"):
            with self.subTest(malo=malo), self.assertRaises(ErrorDeServicio) as x:
                self.cambiar("proyectos/alero", "prioridad", malo)
            self.assertEqual(x.exception.codigo, 422)

    def test_la_prioridad_escrita_con_numero_vale_lo_mismo(self):
        from telar.servicios import proyectos

        f = self.raiz / "iniciativas/molino/README.md"
        f.write_text(f.read_text().replace("---\n", "---\nprioridad: 1   # como en un hilo\n", 1))
        r = proyectos.lista(self.ctx())
        c = campos.PRIORIDAD
        for k in ("iniciativa", "proyecto"):
            self.assertEqual(r.campos[k]["prioridad"]["sinonimos"], {"1": "alta", "2": "media", "3": "baja"}, "la página la lee igual")
        molino = next(p.model_dump() for p in r.proyectos if p.model_dump()["ruta"] == "iniciativas/molino")
        self.assertEqual((molino["valores"]["prioridad"], campos.canonico(c, "1")), ("1", "alta"))
        self.assertEqual([campos.canonico(c, x) for x in ("2", "Media", "3", "baja", "")], ["media", "media", "baja", "baja", ""])
        self.assertEqual(self.cambiar("iniciativas/molino", "prioridad", "media")["antes"], "1")
        self.assertIn("prioridad: media   # como en un hilo\n", self.ficha("iniciativas/molino"))

    def test_el_arquetipo_declara_la_suya_o_la_apaga(self):
        from telar import objetos

        def con(suya: str) -> dict:
            (self.raiz / ".telar" / "perfil.yaml").write_text(PERFIL.replace(
                '      cliente: {tipo: texto, en: "{ruta:-1}"}\n', f'      cliente: {{tipo: texto, en: "{{ruta:-1}}"}}\n{suya}'))
            return objetos.ver(self.ctx(), "proyecto:proyectos/alero").editables

        e = con("      prioridad: {tipo: lista, valores: [urgente, normal], vacio: sin decidir}\n")
        self.assertEqual([x["valor"] for x in e["prioridad"]["valores"]], ["urgente", "normal"])
        e = con('      apuro: {tipo: numero, en: "{frontmatter:prioridad}"}\n')
        self.assertNotIn("prioridad", e, "su misma línea, con otro nombre")
        self.assertNotIn("prioridad", con("      prioridad: false\n"))
        with self.assertRaises(ErrorDeServicio) as x:
            self.cambiar("proyectos/alero", "prioridad", "alta")
        self.assertEqual(x.exception.codigo, 404)
        self.assertIn("prioridad", objetos.ver(self.ctx(), "proyecto:iniciativas/faro").editables, "la apaga ese arquetipo, y no los demás")
        for malo in ("cliente", "otro"):
            with self.subTest(malo=malo), self.assertRaises(campos.ErrorDeCampos):
                campos.apagados({malo: False})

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

    def test_la_fila_que_falta_se_agrega_al_escribirla(self):
        from telar import objetos
        from telar.servicios import proyectos

        perfil = PERFIL.replace('      cliente: {tipo: texto, en: "{ruta:-1}"}\n', '      gestor: {tipo: persona, en: "{campo:Gestor}", vacio: sin gestor}\n')
        (self.raiz / ".telar" / "perfil.yaml").write_text(perfil)
        (self.raiz / "proyectos/nuevo").mkdir()
        (self.raiz / "proyectos/nuevo/README.md").write_text("# Nuevo\n")
        antes = self.ficha("proyectos/alero")
        e = objetos.ver(self.ctx(), "proyecto:proyectos/alero").editables["gestor"]
        self.assertEqual((e["valor"], e["vacio"], e.get("solo_lectura")), ("", "sin gestor", None))
        r = {p.model_dump()["ruta"]: p.model_dump() for p in proyectos.lista(self.ctx()).proyectos}
        self.assertFalse(r["proyectos/alero"].get("bloqueados"))
        self.assertIn("no tiene tabla de campos", r["proyectos/nuevo"]["bloqueados"]["gestor"])
        with self.assertRaises(ErrorDeServicio) as x:
            self.cambiar("proyectos/nuevo", "gestor", "Ana")
        self.assertEqual(x.exception.codigo, 403)
        self.assertEqual(self.ficha("proyectos/nuevo"), "# Nuevo\n")

        r = self.cambiar("proyectos/alero", "gestor", "Carla", campos.version_de(antes))
        self.assertEqual((r["valor"], r["antes"], r["cambio"]), ("Carla", "", True))
        self.assertEqual(self.ficha("proyectos/alero"), antes + "| Gestor | Carla |\n")
        self.assertEqual(objetos.ver(self.ctx(), "proyecto:proyectos/alero").editables["gestor"]["valor"], "Carla")
        self.assertTrue(self.cambiar("proyectos/alero", "gestor", "")["deshecho"])
        self.assertEqual(self.ficha("proyectos/alero"), antes, "deshacer dentro de la ventana se lleva la fila")

        from telar.ordenes import objeto

        with contextlib.redirect_stdout(io.StringIO()) as dicho:
            self.assertEqual(objeto.main(["proyecto:proyectos/alero", "campo", "gestor", "Carla"], self.ctx()), 0)
            self.assertEqual(objeto.main(["proyecto:proyectos/alero"], self.ctx()), 0)
        self.assertIn("campo gestor: Carla", dicho.getvalue())
        self.assertEqual(sh(self.raiz, "show", "HEAD:proyectos/alero/README.md"), antes + "| Gestor | Carla |\n")
        self.cambiar("proyectos/alero", "gestor", "", diferido=False)
        self.assertEqual(self.ficha("proyectos/alero"), antes + "| Gestor |  |\n", "vaciarla después deja la fila")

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


CRM = """import json, os, sys, time
documento, campo, valor, antes, llave = sys.argv[1:6]
with open(os.environ["CRM_LOG"], "a") as f:
    f.write(json.dumps({"cwd": os.getcwd(), "args": sys.argv[1:]}) + "\\n")
if valor == "Rechazada":
    print("pidiendo al CRM…")
    sys.exit("el CRM no lo acepta: Rechazada")
if valor == "Lenta":
    time.sleep(5)
print("pidiendo al CRM…")
print(f"CRM {llave}: {campo} = {valor or '(nada)'}")
"""

PERFIL_INFO = r"""version: 1
nombre: casa
arquetipos:
  charla:
    ruta: "charlas/*/"
    secciones:
      titulo: {tipo: linea, encabezado: '^#\s+(.+)$'}
      info: {tipo: tabla, encabezado: '^##\s+\**\s*Info(?:rmación)?\s+[Gg]eneral'}
    campos:
      estado: {tipo: lista, valores: [En ejecución, Terminado], en: "{campo:Estado}"}
      gestor: {tipo: persona, en: "{campo:Gestor}", vacio: sin gestor}
"""

TABLA = "| Campo | Valor |\n|---|---|\n"
#: los documentos de juguete de la regla de `{campo:X}`: (el documento, lo que debe leer el editor y la lista, o None si
#: el editor dice que es de solo lectura y por qué)
CHARLAS = {
    "bajo-el-encabezado": ("# Bajo\n\n## Info General\n\n" + TABLA + "| Estado | En ejecución |\n| Gestor | Ana |\n",
                           "En ejecución", None),
    "sin-encabezado": ("# Sin\n\n" + TABLA + "| Estado | En ejecución |\n| Gestor | Ana |\n",
                       "", "su tabla de campos no está bajo el encabezado de la sección `info` de su arquetipo: se cambia a mano"),
    "en-otra-tabla": ("# Otra\n\n## Info General\n\n" + TABLA + "| Gestor | Ana |\n\n## Notas\n\n" + TABLA
                      + "| Estado | En ejecución |\n",
                      "", "su fila «Estado» está en otra tabla, no en la de la sección `info` de su arquetipo: se cambia a mano"),
    "sin-fila": ("# Falta\n\n## Info General\n\n" + TABLA + "| Gestor | Ana |\n", "", ""),
    "dos-tablas": ("# Dos\n\n## Info General\n\n" + TABLA + "| Estado | En ejecución |\n\nOtra más abajo:\n\n" + TABLA
                   + "| Estado | Terminado |\n", "En ejecución", None),
}


class LaTablaDeLaFicha(Prueba):
    """`{campo:X}` con una sola regla (telar.lectura.tablas_de_campos): en un arquetipo que declara secciones `tabla`, la
    fila X de esas tablas y nada más, para leer, escribir y agregar la fila que falta. Sin repositorio: el texto."""

    def arquetipo(self):
        import yaml

        from telar import perfil

        return perfil.desde_dict(yaml.safe_load(PERFIL_INFO)).arquetipos[0]

    def test_las_tablas_de_la_ficha_son_las_del_editor(self):
        from telar import lectura

        a = self.arquetipo()
        c = next(x for x in a.campos if x.clave == "estado")
        for nombre, (texto, valor, porque) in CHARLAS.items():
            with self.subTest(nombre):
                ficha = lectura.parsear(texto, a)
                dice, bloqueo = campos.leer_valor(c, texto, arquetipo=a)
                self.assertEqual(ficha.secciones.get("info", {}).get("Estado", ""), valor, "lo que lee la ficha")
                self.assertEqual(dice, valor, "lo que lee el editor")
                if porque is not None:
                    self.assertEqual(bloqueo, porque)
                else:
                    self.assertEqual(bloqueo, "")

    def test_escribir_solo_en_la_tabla_declarada(self):
        a = self.arquetipo()
        c = next(x for x in a.campos if x.clave == "estado")
        texto = CHARLAS["dos-tablas"][0]
        nuevo, antes = campos._con_valor(c, texto, "Terminado", "2026-11-26", ("Estado", "Gestor"), a)
        self.assertEqual(antes, "En ejecución")
        self.assertEqual(nuevo, texto.replace("| Estado | En ejecución |", "| Estado | Terminado |"),
                         "la primera tabla bajo el encabezado, la que lee la ficha; la de más abajo no se toca")
        for malo in ("sin-encabezado", "en-otra-tabla"):
            with self.subTest(malo), self.assertRaises(frontmatter.ErrorDeFrontmatter):
                campos._con_valor(c, CHARLAS[malo][0], "Terminado", "2026-11-26", ("Estado", "Gestor"), a)

    def test_la_fila_que_falta_va_a_la_tabla_declarada(self):
        a = self.arquetipo()
        c = next(x for x in a.campos if x.clave == "estado")
        texto = CHARLAS["sin-fila"][0] + "\n## Notas\n\n" + TABLA + "| Sala | 2 |\n"
        nuevo, antes = campos._con_valor(c, texto, "Terminado", "2026-11-26", ("Estado", "Gestor"), a)
        self.assertEqual((nuevo, antes), (texto.replace("| Gestor | Ana |\n", "| Gestor | Ana |\n| Estado | Terminado |\n"), ""))
        # con la regla de antes (sin arquetipo), dos tablas de campos: no sabía cuál
        self.assertIn("tablas", campos.leer_valor(c, texto)[1])
        # sin la sección en el documento, ni la tabla «Campo» de antes sirve: no se agrega en otra parte
        sin = "# Sin\n\n" + TABLA + "| Gestor | Ana |\n"
        self.assertIn("no está bajo el encabezado", campos.leer_valor(c, sin, arquetipo=a)[1])
        with self.assertRaises(frontmatter.ErrorDeFrontmatter):
            campos._con_valor(c, sin, "Terminado", "2026-11-26", ("Estado", "Gestor"), a)

    def test_lo_que_manda_otra_fuente_se_ve_aunque_este_en_otra_tabla(self):
        from dataclasses import replace

        a = self.arquetipo()
        gestor = next(x for x in a.campos if x.clave == "gestor")
        texto = ("# Otra\n\n## Info General\n\n" + TABLA + "| Estado | En ejecución |\n\n## Resumen de su fuente\n\n"
                 + TABLA + "| Gestor | Ana |\n")
        self.assertEqual(campos.leer_valor(gestor, texto, arquetipo=a)[0], "", "sin `manda`, la fila de otra tabla no es suya")
        self.assertIn("está en otra tabla", campos.leer_valor(gestor, texto, arquetipo=a)[1])
        manda = replace(gestor, manda="la fuente")
        self.assertEqual(campos.leer_valor(manda, texto, arquetipo=a), ("Ana", ""),
                         "con `manda` nunca se escribe aquí: se muestra (y el editor lo bloquea por `manda`)")

    def test_sin_secciones_tabla_la_regla_de_antes(self):
        from telar import lectura

        a = campos.con_campos(self.arquetipo(), self.arquetipo().campos)
        from dataclasses import replace

        a = replace(a, secciones=tuple(s for s in a.secciones if s.tipo != "tabla"))
        self.assertEqual(lectura.tablas_de_campos(CHARLAS["sin-encabezado"][0], a), [])
        c = next(x for x in a.campos if x.clave == "estado")
        self.assertEqual(campos.leer_valor(c, CHARLAS["sin-encabezado"][0], arquetipo=a), ("En ejecución", ""))

    def test_sin_encabezado_la_seccion_es_la_primera_tabla(self):
        from dataclasses import replace

        from telar import lectura

        a = self.arquetipo()
        a = replace(a, secciones=tuple(replace(s, encabezado=None) if s.tipo == "tabla" else s for s in a.secciones))
        texto = CHARLAS["sin-encabezado"][0]
        c = next(x for x in a.campos if x.clave == "estado")
        self.assertEqual(lectura.parsear(texto, a).secciones["info"]["Estado"], "En ejecución")
        self.assertEqual(campos.leer_valor(c, texto, arquetipo=a), ("En ejecución", ""))
        self.assertIn("no tiene la tabla de la sección `info`", campos.leer_valor(c, "# Nada\n", arquetipo=a)[1])

    def test_los_numeros_de_linea_con_front_matter_y_crlf(self):
        from telar import lectura

        a = self.arquetipo()
        texto = "---\nresponsable: Ana\n---\n# X\n\n## Info General\n\n" + TABLA + "| Estado | En ejecución |\n"
        for t in (texto, "\ufeff" + texto, texto.replace("\n", "\r\n")):
            with self.subTest(t=t[:6]):
                (seccion, _, lugar), = lectura.tablas_de_campos(t, a)
                lineas = t.lstrip("\ufeff").split("\n")
                self.assertEqual(seccion, "info")
                if t.startswith("\ufeff"):
                    # con la marca, el front matter no se reconoce como tal, pero las líneas cuentan igual
                    self.assertEqual(lineas[lugar[0]].rstrip("\r"), "| Campo | Valor |")
                else:
                    self.assertEqual([x.rstrip("\r") for x in lineas[lugar[0]:lugar[1]]],
                                     ["| Campo | Valor |", "|---|---|", "| Estado | En ejecución |"])


@unittest.skipUnless(shutil.which("git"), "sin git")
class LaTablaDeLaFichaEnLaLista(Prueba):
    """Lo de arriba de punta a punta: lo que muestra el editor es lo que lee `telar proyectos` (`listar`), o el editor
    dice que es de solo lectura; y escribir «Terminado» bajo el encabezado cambia el estado y el grupo de la unidad.
    Un repositorio de juguete con su origen desnudo, como `EnUnRepositorio`."""

    ctx, ficha, cambiar = EnUnRepositorio.ctx, EnUnRepositorio.ficha, EnUnRepositorio.cambiar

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
        (self.raiz / ".telar" / "perfil.yaml").write_text(PERFIL_INFO)
        for nombre, (texto, _, _) in CHARLAS.items():
            (self.raiz / "charlas" / nombre).mkdir(parents=True)
            (self.raiz / "charlas" / nombre / "README.md").write_text(texto)
        sh(self.raiz, "add", "."), sh(self.raiz, "commit", "-qm", "inicio"), sh(self.raiz, "push", "-q", "-u", "origin", "main")
        self.estado = self.base / "estado"
        self.config_ruta = self.base / "config.toml"
        self.config_ruta.write_text(CONFIG.format(raiz=self.raiz, estado=self.estado))
        os.environ["TELAR_CONFIG"] = str(self.config_ruta)
        self.addCleanup(campos.commitear_ya)

    def lista(self) -> dict[str, dict]:
        from telar.servicios import proyectos

        return {p.model_dump()["ruta"]: p.model_dump() for p in proyectos.lista(self.ctx()).proyectos}

    def test_el_editor_y_la_lista_dicen_lo_mismo(self):
        r = self.lista()
        for nombre, (_, valor, porque) in CHARLAS.items():
            with self.subTest(nombre):
                u = r[f"charlas/{nombre}"]
                bloqueo = (u.get("bloqueados") or {}).get("estado", "")
                self.assertEqual(u["estado_completo"], valor, "lo que lee la lista")
                if bloqueo:
                    self.assertEqual(bloqueo, porque)
                else:
                    self.assertEqual(u["valores"]["estado"], u["estado_completo"], "lo que muestra el editor")

    def test_con_el_encabezado_terminar_cambia_el_grupo(self):
        antes = self.lista()["charlas/bajo-el-encabezado"]
        self.assertEqual(campos.clase_de(antes["estado"]), "curso")
        self.cambiar("charlas/bajo-el-encabezado", "estado", "Terminado")
        despues = self.lista()["charlas/bajo-el-encabezado"]
        self.assertEqual((despues["estado"], despues["valores"]["estado"]), ("Terminado", "Terminado"))
        self.assertEqual(campos.clase_de(despues["estado"]), "terminada", "y la unidad cambia de grupo")

    def test_sin_el_encabezado_no_se_toca(self):
        texto = self.ficha("charlas/sin-encabezado")
        with self.assertRaises(ErrorDeServicio) as x:
            self.cambiar("charlas/sin-encabezado", "estado", "Terminado")
        self.assertEqual(x.exception.codigo, 403)
        self.assertIn("no está bajo el encabezado de la sección `info`", str(x.exception))
        self.assertEqual(self.ficha("charlas/sin-encabezado"), texto, "el documento no se toca")
        self.assertEqual(self.lista()["charlas/sin-encabezado"]["estado"], "")

    def test_la_fila_que_falta_la_lee_la_lista(self):
        self.cambiar("charlas/sin-fila", "estado", "Terminado")
        self.assertIn("| Gestor | Ana |\n| Estado | Terminado |\n", self.ficha("charlas/sin-fila"))
        self.assertEqual(self.lista()["charlas/sin-fila"]["estado"], "Terminado")


PERFIL_ORDEN = """version: 1
nombre: casa
arquetipos:
  deal:
    ruta: "negocios/*/"
    campos:
      propuesta:
        tipo: persona
        vacio: sin asignar
        en: "{{frontmatter:propuesta_responsable}}"
        al_cambiar: ["{python}", "bin/crm.py", "{{documento}}", "{{campo}}", "{{valor}}", "{{antes}}", "{{frontmatter:crm}}"]
      nota: {{tipo: texto, vacio: sin nota}}
"""


@unittest.skipUnless(shutil.which("git"), "sin git")
class LaOrdenAlCambiar(Prueba):
    """Un campo que declara `al_cambiar`: la orden corre antes de escribir, con sus marcadores, en el repositorio del
    documento; si sale bien, se escribe; si falla o no contesta, el documento no cambia y se dice por qué."""

    def setUp(self):
        import sys

        super().setUp()
        self.base = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.base, ignore_errors=True)
        self.raiz = self.base / "casa"
        self.raiz.mkdir()
        sh(self.raiz, "init", "-q", "-b", "main")
        sh(self.raiz, "config", "user.email", "x@x"), sh(self.raiz, "config", "user.name", "Ana")
        (self.raiz / ".telar").mkdir()
        (self.raiz / ".telar" / "perfil.yaml").write_text(PERFIL_ORDEN.format(python=sys.executable))
        (self.raiz / "bin").mkdir()
        (self.raiz / "bin" / "crm.py").write_text(CRM)
        (self.raiz / "negocios" / "faro").mkdir(parents=True)
        self.doc = self.raiz / "negocios" / "faro" / "README.md"
        self.doc.write_text("---\ncrm: 4949\n---\n# Faro\n")
        sh(self.raiz, "add", "."), sh(self.raiz, "commit", "-qm", "inicio")
        self.log = self.base / "crm.log"
        os.environ["CRM_LOG"] = str(self.log)
        self.addCleanup(os.environ.pop, "CRM_LOG", None)
        self.config_ruta = self.base / "config.toml"
        self.config_ruta.write_text(f'raiz = "{self.raiz}"\nestado = "{self.base / "estado"}"\n')
        os.environ["TELAR_CONFIG"] = str(self.config_ruta)
        self.addCleanup(campos.commitear_ya)

    def ctx(self):
        from telar.cli import Contexto

        return Contexto(config=cfg.cargar(self.config_ruta))

    def llamadas(self) -> list[dict]:
        return [json.loads(x) for x in self.log.read_text().splitlines()] if self.log.exists() else []

    def cambiar(self, campo, valor, **kw):
        return campos.cambiar_unidad(self.ctx(), "negocios/faro", campo, valor, hoy=HOY, **kw)

    def test_sale_bien_y_se_escribe(self):
        r = self.cambiar("propuesta", "Ana Pérez")
        self.assertEqual((r["valor"], r["cambio"], r["orden"]), ("Ana Pérez", True, "CRM 4949: propuesta = Ana Pérez"),
                         "lo último que dijo la orden")
        self.assertIn("propuesta_responsable: Ana Pérez", self.doc.read_text())
        (llamada,) = self.llamadas()
        self.assertEqual(llamada["args"], [str(self.doc.resolve()), "propuesta", "Ana Pérez", "", "4949"],
                         "con sus marcadores: el documento, el campo, el valor, lo de antes y una clave de su frontmatter")
        self.assertEqual(Path(llamada["cwd"]).resolve(), self.raiz.resolve(), "en el repositorio del documento")
        # quitarlo también pasa por la orden; lo mismo, no
        self.cambiar("propuesta", "Ana Pérez")
        self.assertEqual(len(self.llamadas()), 1, "lo mismo no la corre")
        self.cambiar("propuesta", "")
        self.assertEqual(self.llamadas()[-1]["args"][2:4], ["", "Ana Pérez"])
        # un campo sin orden se escribe como siempre
        self.assertNotIn("orden", self.cambiar("nota", "algo"))
        self.assertEqual(len(self.llamadas()), 2)

    def test_si_falla_no_se_escribe_y_se_dice(self):
        antes = self.doc.read_text()
        with self.assertRaises(ErrorDeServicio) as e:
            self.cambiar("propuesta", "Rechazada")
        self.assertEqual(e.exception.codigo, 502)
        self.assertEqual(str(e.exception), "propuesta: el CRM no lo acepta: Rechazada", "lo último que dijo")
        self.assertEqual(e.exception.datos["orden"], {"codigo": 1, "dijo": "el CRM no lo acepta: Rechazada"})
        self.assertEqual(self.doc.read_text(), antes, "el documento no cambia")
        self.assertEqual(campos.esperando(), [], "y no queda nada por commitear")

    def test_si_no_contesta_no_se_escribe(self):
        from unittest import mock

        antes = self.doc.read_text()
        with mock.patch.object(campos, "ESPERA_ORDEN", 0.5), self.assertRaises(ErrorDeServicio) as e:
            self.cambiar("propuesta", "Lenta")
        self.assertEqual(e.exception.codigo, 504)
        self.assertIn("no contestó", str(e.exception))
        self.assertIn("crm.py", str(e.exception), "con un intérprete, se nombra el script, no solo python")
        self.assertEqual(self.doc.read_text(), antes)

    def test_si_no_esta_el_programa(self):
        from dataclasses import replace

        (c,) = [x for x in self.ctx().perfil.arquetipos[0].campos if x.clave == "propuesta"]
        with self.assertRaises(ErrorDeServicio) as e:
            campos.correr_al_cambiar(replace(c, al_cambiar=("/no/existe/crm",)), self.doc, self.doc.read_text(), "x", "")
        self.assertEqual(e.exception.codigo, 502)
        self.assertIn("no encuentro «/no/existe/crm»", str(e.exception))

    def test_deshacer_tambien_pasa_por_la_orden(self):
        antes = self.doc.read_text()
        self.cambiar("propuesta", "Bruno")
        r = self.cambiar("propuesta", "")
        self.assertTrue(r["deshecho"])
        self.assertEqual(self.doc.read_text(), antes, "byte a byte como estaba")
        self.assertEqual([x["args"][2:4] for x in self.llamadas()], [["Bruno", ""], ["", "Bruno"]], "la otra fuente vuelve también")

    def test_la_declaracion(self):
        (c,) = campos.leer({"p": {"tipo": "persona", "al_cambiar": ["crm", "{documento}", "{valor}", "{frontmatter: crm}"]}})
        self.assertEqual(campos.declaracion(c)["al_cambiar"], ["crm", "{documento}", "{valor}", "{frontmatter: crm}"])
        for malo in ({"al_cambiar": "crm {valor}"}, {"al_cambiar": []}, {"al_cambiar": ["crm", "{otra}"]},
                     {"al_cambiar": ["crm"], "manda": "el CRM"}, {"al_cambiar": ["crm", 3]}):
            with self.subTest(malo=malo), self.assertRaises(campos.ErrorDeCampos):
                campos.leer({"p": {"tipo": "persona", **malo}})

    @unittest.skipUnless(HAY_FASTAPI, "sin fastapi")
    def test_la_api_dice_por_que(self):
        from fastapi.testclient import TestClient

        from telar import api

        c = TestClient(api.app)
        r = c.post("/objetos/proyecto:negocios/faro/campos/propuesta", json={"valor": "Rechazada"})
        self.assertEqual(r.status_code, 502)
        self.assertEqual(r.json()["detail"], "propuesta: el CRM no lo acepta: Rechazada")
        r = c.post("/objetos/proyecto:negocios/faro/campos/propuesta", json={"valor": "Carla"})
        self.assertEqual((r.status_code, r.json()["orden"]), (200, "CRM 4949: propuesta = Carla"))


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
        self.assertEqual(list(e), ["estado", "estado_por", "gestor", "plazo", "prioridad"])
        self.assertEqual((e["estado"]["valor"], e["estado"]["nombre"], e["estado"]["vacio"]), ("terminado", "estado a mano", "el del PMO"))
        self.assertEqual(e["estado_por"]["valor"], "entregado; falta cerrarlo en el PMO")
        self.assertEqual((e["gestor"]["valor"], e["gestor"]["solo_lectura"]), ("Ana Pérez", "lo manda el PMO: se cambia allá"))
        self.assertEqual((e["plazo"]["valor"], e["plazo"]["solo_lectura"]), ("2026-12-18", "lo manda el PMO: se cambia allá"))
        m = objetos.ver(self.ctx(), "proyecto:equipo/operacion/proyectos/molino").editables
        self.assertEqual(m["estado"]["valor"], "", "sin corrección: rige el del PMO")
        i = objetos.ver(self.ctx(), "proyecto:equipo/operacion/iniciativas/club").editables
        self.assertEqual(list(i), ["estado", "dueno", "plazo", "prioridad"], "el estado de [iniciativas]; funcion no")
        self.assertEqual([x["valor"] for x in i["dueno"]["valores"]], ["Carla Soto"], "una explicación larga no es una persona")

    def test_las_areas_son_de_las_unidades_del_perfil_que_las_declara(self):
        """Con varios repositorios: ni el campo ni sus valores pasan a las unidades de otro perfil, aunque llame igual a un arquetipo."""
        from telar import objetos
        from telar.servicios import proyectos

        (self.raiz / ".telar" / "perfil.yaml").write_text(PERFIL_EQUIPO + "areas: [Taller, Huerto]\n")
        (self.base / ".telar").mkdir()
        (self.base / ".telar" / "perfil.yaml").write_text('version: 1\nnombre: casa\narquetipos:\n  proyecto:\n    ruta: "propios/*/"\n')
        (self.base / "propios" / "huerta").mkdir(parents=True)
        (self.base / "propios" / "huerta" / "README.md").write_text("---\narea: Casa\n---\n# Huerta\n")
        self.assertNotIn("area", objetos.ver(self.ctx(), "proyecto:propios/huerta").editables)
        with self.assertRaises(ErrorDeServicio) as e:
            campos.cambiar_unidad(self.ctx(), "propios/huerta", "area", "Taller")
        self.assertEqual(e.exception.codigo, 404)
        a = objetos.ver(self.ctx(), "proyecto:equipo/operacion/proyectos/molino").editables["area"]
        self.assertEqual([v["valor"] for v in a["valores"]], ["Taller", "Huerto"], "sin la que usa una unidad de otro perfil")
        r = proyectos.lista(self.ctx())
        por = {u["ruta"]: u for u in (p.model_dump() for p in r.proyectos)}
        self.assertIn("area", r.campos["proyecto"], "los dos llaman igual a su arquetipo")
        self.assertIn("area", por["equipo/operacion/proyectos/molino"]["valores"])
        self.assertNotIn("area", por["propios/huerta"]["valores"], "y cada unidad dice los suyos")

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
