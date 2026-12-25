"""Una vista (docs/propuestas/primitivas-revision.md, paso 5): `[vistas]` en un `modulo.toml`, la orden `telar vista` y
sus cuatro alias, el interruptor `[vistas] antes`, y `telar vista --migrar`. La lectura de `[vistas]` en la
configuración está en test_vistas_config.py."""

from __future__ import annotations

import contextlib
import io
import json
import os
import subprocess
import sys
import tempfile
import tomllib
import unittest
import unittest.mock
from pathlib import Path

from comun import EJEMPLO, Prueba  # noqa: E402  (pone src/ en el camino)

from telar import cli, modulos, vistas_migrar
from telar import config as mod_config
from telar.cli import Contexto
from telar.config import ErrorDeConfig
from telar.ordenes import doctor
from telar.vistas_migrar import ErrorDeMigrar


def py(codigo: str) -> str:
    """Un comando de juguete, en TOML: python con ese código."""
    return f"[{json.dumps(sys.executable)}, '-c', {json.dumps(codigo)}]"


PAGINA = "import json, sys; print(json.dumps({'titulo': 'la página', 'bloques': [{'items': [{'titulo': 'una', 'id': '1'}]}]}" \
         " if '--item' not in sys.argv else {'texto': 'detalle de ' + sys.argv[-1]}))"


class Casa(Prueba):
    """Una configuración y unos módulos de juguete, en un temporal."""

    def setUp(self):
        super().setUp()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name).resolve()
        self.archivo = self.dir / "config.toml"
        os.environ["TELAR_ESTADO"] = str(self.dir / "estado")
        os.environ["TELAR_RAIZ"] = str(EJEMPLO)
        os.environ["TELAR_CONFIG"] = str(self.archivo)
        os.environ.pop("TELAR_SIN_AVISO_DE_ALIAS", None)

    def escribir(self, texto: str) -> None:
        self.archivo.write_text(texto, encoding="utf-8")

    def modulo(self, texto: str, nombre: str = "faro") -> str:
        """Un módulo con ese manifiesto; devuelve su `[modulos.x]`."""
        carpeta = self.dir / nombre
        carpeta.mkdir(exist_ok=True)
        (carpeta / "modulo.toml").write_text(texto, encoding="utf-8")
        return f'[modulos.{nombre}]\ncarpeta = "{carpeta}"\n'

    def leer(self, texto: str, rotos=None):
        return mod_config.desde_dict(tomllib.loads(texto), rotos=rotos)

    def correr(self, *argv: str, entrada: str = "") -> tuple[int, str, str]:
        salida, error = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(error), \
                unittest.mock.patch("sys.stdin", io.StringIO(entrada)):
            codigo = cli.main(list(argv))
        return codigo, salida.getvalue(), error.getvalue()

    def json(self, *argv: str):
        codigo, salida, error = self.correr(*argv)
        self.assertEqual(codigo, 0, error)
        return json.loads(salida)


ANTES = {
    "pestana": '[pestana]\nnombre = "el faro"\ncomando = ["bin/faro", "pagina"]\ncolor = "rojo"\n',
    "app": '[app]\npagina = ["bin/faro", "app"]\n',
    "app de un archivo": '[app]\nnombre = "Faro"\narchivo = "dist/app.html"\nmemoria = "estado.json"\n',
    "resultado": '[resultado]\ncarpeta = "~/.local/state/faro"\n',
}
AHORA = {
    "pestana": '[vistas.pestana]\naparece = "pestana"\nnombre = "el faro"\ncomando = ["bin/faro", "pagina"]\ncolor = "rojo"\n',
    "app": '[vistas.apps]\naparece = "apps"\ncomando = ["bin/faro", "app"]\n',
    "app de un archivo": '[vistas.apps]\naparece = "apps"\nnombre = "Faro"\narchivo = "dist/app.html"\nmemoria = "estado.json"\n',
    "resultado": '[vistas.dia]\naparece = "dia"\ncarpeta = "~/.local/state/faro"\n',
}
LISTAS = ("bloques", "apps", "secciones", "resultados")


class LasVistasDeUnModulo(Casa):
    def listas(self, manifiesto: str) -> dict:
        cfg = self.leer(self.modulo('descripcion = "un faro"\n' + manifiesto))
        return {x: getattr(cfg, x) for x in LISTAS}

    def test_cada_forma_de_antes_y_su_vista_dan_lo_mismo(self):
        for caso in ANTES:
            with self.subTest(caso):
                antes, ahora = self.listas(ANTES[caso]), self.listas(AHORA[caso])
                self.assertEqual(antes, ahora)
                self.assertEqual([x.clave for lista in ahora.values() for x in lista], ["faro"])

    def test_la_forma_de_antes_queda_anotada_y_la_nueva_no(self):
        self.leer(self.modulo(ANTES["pestana"] + ANTES["app"]))
        m = modulos.leer("faro", self.dir / "faro")
        self.assertEqual(m.de_antes, ("pestana", "app"))
        self.modulo(AHORA["pestana"])
        self.assertEqual(modulos.leer("faro", self.dir / "faro").de_antes, ())

    def test_varias_de_un_lugar_llevan_el_nombre_del_modulo_por_delante(self):
        cfg = self.leer(self.modulo(
            AHORA["pestana"] + '[vistas.mareas]\naparece = "pestana"\ncomando = ["bin/mareas"]\n'
            '[vistas.hilos]\nhilos = ["faro*"]\n[vistas.mapa]\nurl = "http://mapa"\n'))
        self.assertEqual([(b.clave, b.nombre) for b in cfg.bloques], [("faro", "el faro"), ("faro-mareas", "faro-mareas")])
        self.assertEqual([s.clave for s in cfg.secciones], ["faro"])
        self.assertEqual([a.clave for a in cfg.apps], ["faro-mapa"])
        self.assertEqual({(v.clave, v.aparece, v.modulo) for v in cfg.vistas},
                         {("faro", "pestana", "faro"), ("faro-mareas", "pestana", "faro"), ("faro", "hilos", "faro"),
                          ("faro-mapa", "apps", "faro")})
        self.assertEqual(cfg.modulos[0].aporta, ["pestaña", "pestaña faro-mareas", "app faro-mapa", "grupo de hilos"])
        # todas corren con el entorno del módulo; y las rutas son de su carpeta
        self.assertEqual(modulos.entorno_de(cfg, "faro-mareas", "pestana")["TELAR_MODULO"], str(self.dir / "faro"))
        self.assertIsNone(modulos.entorno_de(cfg, "faro-mareas", "apps"))

    def test_se_llama_como_se_instalo(self):
        self.modulo(AHORA["pestana"])
        m = modulos.leer("otro", self.dir / "faro")
        self.assertEqual([x.vista.clave for x in m.vistas], ["otro"])

    def test_los_errores_nombran_la_seccion_como_esta_escrita(self):
        for caso, (manifiesto, patron) in {
            "de antes": ('[app]\npagina = "x"\n', r"modulos\.faro: la \[app\] de su modulo\.toml no vale: app\.pagina: "),
            "una clave que no existe": ('[vistas.pestana]\naparece = "pestana"\nzzz = 1\n', r"la \[vistas\.pestana\].*zzz: no existe"),
            "la clave dice otro lugar": ('[vistas.apps]\naparece = "pestana"\ncomando = ["a"]\n',
                                         r"la clave dice «apps» y aparece en «pestana»"),
            "el nombre del módulo": ('[vistas.faro]\naparece = "pestana"\ncomando = ["a"]\n', r"lleva de clave su lugar: \[vistas\.pestana\]"),
            "las dos formas": (ANTES["pestana"] + AHORA["pestana"], r"ya está declarada como \[pestana\], la forma de antes"),
            "no es una tabla": ("vistas = 3\n", r"\[vistas\] tiene que ser una tabla"),
            "una que no es una tabla": ('[vistas]\nantes = "no"\n', r"vistas\.antes: se esperaba una tabla"),
        }.items():
            with self.subTest(caso), self.assertRaisesRegex(ErrorDeConfig, patron):
                self.leer(self.modulo(manifiesto))

    def test_dos_modulos_con_la_misma_clave(self):
        uno = self.modulo('[vistas.mapa]\nurl = "http://a"\n', "faro")
        otro = self.modulo('[vistas.apps]\nurl = "http://b"\n', "faro-mapa")
        with self.assertRaisesRegex(ErrorDeConfig, r"modulos\.faro-mapa: ya hay un «faro-mapa» del módulo faro"):
            self.leer(uno + otro)

    def test_choca_con_una_de_antes_solo_en_su_lugar(self):
        m = self.modulo(AHORA["pestana"])
        with self.assertRaisesRegex(ErrorDeConfig, r"ya hay un \[bloques\.faro\] declarado a mano"):
            self.leer(m + '[bloques.faro]\ncomando = ["a"]\n')
        self.assertEqual([a.clave for a in self.leer(m + '[apps.faro]\nurl = "http://a"\n').apps], ["faro"])

    def test_el_atajo_de_la_persona_va_a_su_primera_pestana(self):
        m = self.modulo(AHORA["pestana"] + '[vistas.b]\naparece = "pestana"\ncomando = ["b"]\n') + 'atajo = "⌥F"\n'
        self.assertEqual([b.atajo for b in self.leer(m).bloques], ["⌥F", ""])

    def test_el_resultado_se_lee_donde_corren_los_periodicos(self):
        cfg = self.leer(self.modulo(AHORA["resultado"]) + '[periodicos]\nen = "servidor"\n[remotos.servidor]\ndestino = "s"\n')
        self.assertEqual((cfg.resultados[0].en, cfg.resultados[0].nombre), ("servidor", "faro"))


class ElInterruptor(Casa):
    def test_de_fabrica_se_lee(self):
        self.assertEqual(self.leer("").vistas_antes, "leer")
        self.assertEqual(self.leer('[vistas]\nantes = "leer"\n[bloques.a]\ncomando = ["a"]\n').bloques[0].clave, "a")

    def test_con_no_no_se_lee_ni_la_configuracion_ni_los_modulos(self):
        cfg = self.leer('[vistas]\nantes = "no"\n[vistas.b]\naparece = "pestana"\ncomando = ["b"]\n'
                        '[bloques.a]\ncomando = ["a"]\n' + self.modulo(ANTES["pestana"] + AHORA["app"]))
        self.assertEqual([b.clave for b in cfg.bloques], ["b"])
        self.assertEqual([a.clave for a in cfg.apps], ["faro"])
        self.assertEqual((cfg.vistas_antes, cfg.vistas_de_antes), ("no", (("bloques", "a"),)))
        dice = [r["dice"] for r in doctor._vistas(Contexto(config=cfg))]
        self.assertEqual(len(dice), 2, dice)
        self.assertTrue(all("ya no la lee" in x for x in dice), dice)

    def test_con_no_lo_de_antes_no_rompe_nada(self):
        # mal escrito, o con el nombre de una vista: no se lee, así que no es un error
        self.leer('[vistas]\nantes = "no"\n[bloques.a]\ncomando = 3\n')
        cfg = self.leer('[vistas]\nantes = "no"\n[vistas.a]\nurl = "http://a"\n[bloques.a]\ncomando = ["a"]\n')
        self.assertEqual((len(cfg.apps), len(cfg.bloques)), (1, 0))

    def test_otro_valor_es_un_error_y_una_vista_se_puede_llamar_antes(self):
        with self.assertRaisesRegex(ErrorDeConfig, r'vistas\.antes: "leer" .* o "no"; llegó \'quizás\''):
            self.leer('[vistas]\nantes = "quizás"\n')
        self.assertEqual(self.leer('[vistas.antes]\nurl = "http://a"\n').apps[0].clave, "antes")


class LosAvisos(Casa):
    def test_doctor_nombra_el_modulo_y_la_orden(self):
        cfg = self.leer(self.modulo(ANTES["pestana"] + ANTES["app"]))
        (r,) = doctor._vistas(Contexto(config=cfg))
        self.assertEqual(r["estado"], doctor.AVISO)
        self.assertIn("el módulo «faro» declara [pestana], [app]", r["dice"])
        self.assertIn("telar vista --migrar faro", r["arreglo"])

    def test_modulos_lo_dice_en_una_linea_y_en_json(self):
        self.escribir(self.modulo(ANTES["pestana"]) + self.modulo(AHORA["app"], "otro"))
        _, salida, _ = self.correr("modulos")
        self.assertEqual(salida.count("forma de antes"), 1)
        self.assertIn("telar vista --migrar faro", salida)
        self.assertEqual([m["de_antes"] for m in self.json("modulos", "--json")["modulos"]], [["pestana"], []])

    def test_revisar_avisa_sin_impedir_publicarlo(self):
        from telar.ordenes.modulos_publicar import revisar_carpeta

        self.modulo(ANTES["pestana"])
        avisos = [q for g, q in revisar_carpeta(self.dir / "faro") if g == "aviso"]
        self.assertTrue(any("la forma de antes" in q and "telar vista --migrar" in q for q in avisos), avisos)

    def test_el_modulo_nuevo_ensena_solo_la_forma_nueva(self):
        self.escribir("")
        codigo, _, error = self.correr("modulos", "nuevo", "boya", "--carpeta", str(self.dir / "telar-boya"))
        self.assertEqual(codigo, 0, error)
        texto = (self.dir / "telar-boya" / "modulo.toml").read_text(encoding="utf-8")
        self.assertIn("# [vistas.pestana]", texto)
        for vieja in ("[pestana]", "[app]", "[resultado]"):
            self.assertNotIn(vieja, texto)
        # el ejemplo comentado vale al descomentarlo
        ejemplo = texto.replace("# [vistas.pestana]", "[vistas.pestana]").replace('# aparece', 'aparece').replace(
            '# comando = ["python3", "bin/pagina.py"]', 'comando = ["python3", "bin/pagina.py"]')
        m = modulos.leer("boya", self.dir / "telar-boya", texto=ejemplo)
        self.assertEqual([x.vista.clave for x in m.vistas], ["boya"])


class LaOrden(Casa):
    def setUp(self):
        super().setUp()
        (self.dir / "planes").mkdir()
        (self.dir / "planes" / "2026-10-06.json").write_text('{"bloques": 3}', encoding="utf-8")
        self.escribir(
            f"[vistas.correo]\naparece = 'pestana'\ncomando = {py(PAGINA)}\n"
            f"[vistas.juego]\naparece = 'apps'\ndescripcion = 'un juego'\ncomando = {py(PAGINA)}\n"
            f"[vistas.diario]\nhilos = ['notas']\ncomando = {py(PAGINA)}\n"
            f"[vistas.plan]\ncarpeta = '{self.dir / 'planes'}'\n"
            + self.modulo(f"[vistas.pestana]\naparece = 'pestana'\ncomando = {py(PAGINA)}\n"
                          "[vistas.apps]\nurl = 'http://faro'\n"))

    def test_la_lista(self):
        v = self.json("vista", "--json")["vistas"]
        self.assertEqual([(x["clave"], x["aparece"], x["fuente"], x["modulo"]) for x in v],
                         [("correo", "pestana", "comando", ""), ("faro", "pestana", "comando", "faro"),
                          ("juego", "apps", "comando", ""), ("faro", "apps", "url", "faro"),
                          ("diario", "hilos", "comando", ""), ("plan", "dia", "carpeta", "")])
        self.assertEqual([x["clave"] for x in self.json("vista", "--aparece", "dia", "--json")["vistas"]], ["plan"])
        self.assertIn("módulo faro", self.correr("vista")[1])

    def test_muestra_la_de_cada_lugar(self):
        for clave in ("correo", "juego", "diario"):
            with self.subTest(clave):
                self.assertEqual(self.json("vista", clave, "--json")["titulo"], "la página")
                self.assertIn("una", self.correr("vista", clave)[1])
        self.assertEqual(self.json("vista", "plan", "2026-10-06", "--json")["contenido"], {"bloques": 3})
        self.assertEqual(self.json("vista", "correo", "--item", "1", "--json"), {"texto": "detalle de 1"})

    def test_dos_que_se_llaman_igual_piden_el_lugar(self):
        codigo, _, error = self.correr("vista", "faro", "--json")
        self.assertEqual(codigo, 2)
        self.assertIn("hay 2 vistas «faro» (pestana, apps)", error)
        self.assertEqual(self.json("vista", "faro", "--aparece", "apps", "--json")["bloques"][0]["marco"]["url"], "http://faro")

    def test_lo_que_no_va_se_dice(self):
        for argv, dice in ((("nada",), "no hay una vista «nada»"), (("correo", "--sin-ver"), 'es de una con aparece = "dia"'),
                           (("plan", "--item", "1"), 'es de una con aparece = "pestana"'), (("correo", "2026-10-06"), "un día"),
                           (("--visto",), "¿de qué vista?"), (("correo", "--si"), "van con --migrar"),
                           (("correo", "--migrar"), "--migrar lleva lo que se migra al lado")):
            with self.subTest(argv):
                codigo, _, error = self.correr("vista", *argv)
                self.assertEqual(codigo, 2)
                self.assertIn(dice, error)


class LosAlias(LaOrden):
    """Cada orden de antes avisa en una línea qué orden la reemplaza, y entrega su mismo JSON."""

    def alias(self, argv: tuple, nueva: str, datos=None):
        codigo, salida, error = self.correr(*argv)
        self.assertEqual(codigo, 0, error)
        self.assertEqual(error.count("\n"), 1, error)
        self.assertIn(f"«telar {argv[0]}» es ahora «{nueva}»", error)
        if datos is None:  # lo mismo que la orden que nombra el aviso
            import shlex

            datos = self.json(*shlex.split(nueva)[1:])
        self.assertEqual(json.loads(salida), datos)

    def test_bloque(self):
        self.alias(("bloque", "correo", "--json"), "telar vista correo --json")
        self.alias(("bloque", "correo", "--item", "1", "--json"), "telar vista correo --item 1 --json")
        # si hay otra con su nombre en otro lugar, la orden que se sugiere dice cuál
        self.alias(("bloque", "faro", "--json"), "telar vista faro --json --aparece pestana")

    def test_app(self):
        self.alias(("app", "juego", "--json"), "telar vista juego --json")
        self.alias(("app", "--json"), "telar vista --json --aparece apps",
                   {"apps": [{"clave": "juego", "nombre": "juego", "descripcion": "un juego", "fuente": "pagina"},
                             {"clave": "faro", "nombre": "faro", "descripcion": "", "fuente": "url"}]})

    def test_seccion(self):
        self.alias(("seccion", "diario", "--json"), "telar vista diario --json")

    def test_resultado(self):
        self.alias(("resultado", "plan", "2026-10-06", "--json"), "telar vista plan 2026-10-06 --json")
        self.alias(("resultado", "--json"), "telar vista --json --aparece dia",
                   {"resultados": [{"clave": "plan", "nombre": "plan", "en": "", "carpeta": str(self.dir / "planes")}]})

    def test_el_aviso_se_puede_callar_y_no_se_ensenan(self):
        os.environ["TELAR_SIN_AVISO_DE_ALIAS"] = "1"
        self.addCleanup(os.environ.pop, "TELAR_SIN_AVISO_DE_ALIAS", None)
        self.assertEqual(self.correr("bloque", "correo", "--json")[2], "")
        self.assertLessEqual({"bloque", "app", "seccion", "resultado"}, cli.ALIAS)
        self.assertNotIn("vista", cli.ALIAS)


CONFIG = '''# mi telar
[bus]  # nada todavía

# ── lo que se mira todos los días ──
[bloques.correo]     # la pestaña del correo
nombre = 'el correo'
comando = [          # en varias líneas
    "mi-correo",     # con comentarios
    "--json",
]
color = "rojo"
tecla = "e"   # de antes

  [apps."mi juego"]
  pagina = ["/ruta/casa"]     # la casa
  descripcion = "pagina = no es una clave"

[apps.jardin]
archivo = "/ruta/jardin.html"
memoria = "/ruta/jardin.json"

[secciones.diario]
hilos = ["notas"]
home=["mi-diario"]

[resultados.plan]
carpeta = "/ruta/planes"
en = "servidor"

[atajos.m]
nombre = "correo"
mensaje = "/correo"
en = "correo"
'''


class Migrar(Casa):
    def vistas(self, texto: str):
        cfg = self.leer(texto)
        return {x: {c.clave: c for c in getattr(cfg, x)} for x in LISTAS}, cfg.atajos

    def test_la_configuracion_conserva_lo_que_no_toca(self):
        ahora, cambios, a_mano = vistas_migrar.migrar_texto(CONFIG, modulo=False)
        self.assertEqual(a_mano, [])
        self.assertEqual([a for a, _ in cambios],
                         ["[bloques.correo]", '[apps."mi juego"]', "[apps.jardin]", "[secciones.diario]", "[resultados.plan]"])
        self.assertEqual(self.vistas(ahora), self.vistas(CONFIG))
        self.assertEqual(self.leer(ahora).vistas_de_antes, ())
        # todo lo demás, línea por línea y en su orden: solo cambian cinco cabeceras y dos claves, y se agregan cinco líneas
        antes, despues = CONFIG.splitlines(), ahora.splitlines()
        self.assertEqual(len(despues), len(antes) + 5)
        self.assertEqual([x for x in antes if x not in despues],
                         ["[bloques.correo]     # la pestaña del correo", '  [apps."mi juego"]',
                          '  pagina = ["/ruta/casa"]     # la casa', "[apps.jardin]", "[secciones.diario]", 'home=["mi-diario"]',
                          "[resultados.plan]"])
        for linea in ("[vistas.correo]     # la pestaña del correo", '  [vistas."mi juego"]', '  aparece = "apps"',
                      '  comando = ["/ruta/casa"]     # la casa', 'comando=["mi-diario"]'):
            self.assertIn(linea, despues)
        # migrar lo migrado no cambia nada
        self.assertEqual(vistas_migrar.migrar_texto(ahora, modulo=False), (ahora, [], []))

    def test_cada_seccion_de_un_modulo(self):
        for caso in ANTES:
            with self.subTest(caso):
                antes = "# arriba\n" + ANTES[caso].replace("\n", "   # al lado\n", 1) + "\n[ordenes.ver]   # otra\ncomando = [\"x\"]\n"
                ahora, cambios, a_mano = vistas_migrar.migrar_texto(antes, modulo=True)
                self.assertEqual((len(cambios), a_mano), (1, []))
                self.assertEqual(ahora, "# arriba\n" + AHORA[caso].replace("\n", "   # al lado\n", 1)
                                 + "\n[ordenes.ver]   # otra\ncomando = [\"x\"]\n")

    def test_sin_si_no_escribe_y_con_si_escribe_y_deja_una_copia(self):
        self.escribir(CONFIG)
        self.archivo.chmod(0o600)
        codigo, salida, _ = self.correr("vista", "--migrar")
        self.assertEqual(codigo, 0)
        self.assertIn("-[apps.jardin]\n+[vistas.jardin]\n+aparece = \"apps\"\n", salida)
        self.assertIn("no escribí nada", salida)
        _, seco, _ = self.correr("vista", "--migrar", "--seco", "--si")
        self.assertIn("[apps.jardin] → [vistas.jardin]", seco)
        self.assertNotIn("+[vistas.jardin]", seco)
        self.assertEqual(self.archivo.read_text(encoding="utf-8"), CONFIG)
        antes = self.json("config", "--json")
        codigo, salida, _ = self.correr("vista", "--migrar", "--si")
        self.assertEqual(codigo, 0)
        self.assertIn("✓ escrito", salida)
        self.assertEqual(self.json("config", "--json"), antes, "se ve lo mismo")
        self.assertEqual((self.dir / "config.toml.antes-vistas").read_text(encoding="utf-8"), CONFIG)
        self.assertEqual(self.archivo.stat().st_mode & 0o777, 0o600)
        self.assertIn("nada que migrar", self.correr("vista", "--migrar")[1])
        self.assertEqual(sorted(x.name for x in self.dir.iterdir()), ["config.toml", "config.toml.antes-vistas"])

    def test_un_modulo_por_su_nombre_o_su_carpeta_se_ve_igual(self):
        manifiesto = 'descripcion = "un faro"\n' + ANTES["pestana"] + ANTES["app"] + ANTES["resultado"]
        self.escribir(self.modulo(manifiesto))
        antes = self.json("config", "--json")
        self.assertFalse(self.json("vista", "--migrar", "faro", "--json")["escrito"])
        self.assertEqual(self.json("vista", "--migrar", str(self.dir / "faro"), "--json")["cambios"],
                         self.json("vista", "--migrar", str(self.dir / "faro" / "modulo.toml"), "--json")["cambios"])
        r = self.json("vista", "--migrar", "faro", "--si", "--json")
        self.assertEqual((r["escrito"], len(r["cambios"]), r["a_mano"], r["avisos"]), (True, 3, [], []))
        self.assertEqual(self.json("config", "--json"), antes)
        self.assertEqual(self.json("modulos", "--json")["modulos"][0]["de_antes"], [])

    def test_en_git_y_commiteado_no_deja_copia(self):
        self.modulo(ANTES["app"])
        carpeta = self.dir / "faro"
        self.escribir("")
        git = ["git", "-C", str(carpeta), "-c", "user.name=x", "-c", "user.email=x@example.org"]
        for orden in (["init", "-q"], ["add", "."], ["commit", "-qm", "uno"]):
            subprocess.run([*git, *orden], check=True, capture_output=True)
        self.assertEqual(self.json("vista", "--migrar", str(carpeta), "--si", "--json")["respaldo"], "")
        self.assertFalse((carpeta / "modulo.toml.antes-vistas").exists())

    def test_la_copia_que_bajo_telar_no_se_toca(self):
        self.modulo(ANTES["app"])
        self.escribir("")
        (self.dir / "modulos.toml").write_text(
            f'[faro]\ncarpeta = "{self.dir / "faro"}"\nfuente = "https://example.org/telar-faro"\n', encoding="utf-8")
        _, salida, error = self.correr("vista", "--migrar", "faro")
        self.assertIn("+[vistas.apps]", salida, error)  # mirar, sí
        codigo, _, error = self.correr("vista", "--migrar", "faro", "--si")
        self.assertEqual(codigo, 1)
        self.assertIn("Migra su repositorio (https://example.org/telar-faro)", error)
        self.assertEqual((self.dir / "faro" / "modulo.toml").read_text(encoding="utf-8"), ANTES["app"])

    def test_un_enlace_simbolico_sigue_siendolo(self):
        real = self.dir / "real.toml"
        real.write_text(CONFIG, encoding="utf-8")
        self.archivo.symlink_to(real)
        self.assertEqual(self.correr("vista", "--migrar", "--si")[0], 0)
        self.assertTrue(self.archivo.is_symlink())
        self.assertIn("[vistas.correo]", real.read_text(encoding="utf-8"))

    def test_lo_que_queda_a_mano(self):
        for caso, (texto, dice) in {
            "en línea": ('bloques = { a = { comando = ["a"] } }\n', "está en línea"),
            "con puntos": ('apps.a.url = "http://a"\n', "está en línea"),
            "debajo de su tabla": ('[bloques]\na = { comando = ["a"] }\n', "está en línea"),
            "en dos tablas": ('[bloques.a]\ncomando = ["a"]\n[apps.a]\npagina = ["a"]\n', "[bloques.a] y [apps.a]"),
            "una pestaña que ya no está": ('[bloques.a]\ncomando = ["a"]\nen = "plan"\n', 'su en = "plan"'),
        }.items():
            with self.subTest(caso):
                ahora, _, a_mano = vistas_migrar.migrar_texto(texto, modulo=False)
                self.assertEqual(ahora, texto)
                self.assertIn(dice, "\n".join(a_mano))
                self.escribir(texto + '\n[resultados.plan]\ncarpeta = "/p"\n' if caso != "con puntos" else texto)
                codigo, salida, _ = self.correr("vista", "--migrar", "--si")
                self.assertEqual(codigo, 1, "dice que queda algo")
                self.assertIn(dice, salida)
                if caso != "con puntos":
                    self.assertIn("[vistas.plan]", self.archivo.read_text(encoding="utf-8"), "lo demás se migra igual")

    def test_una_tabla_vacia_se_quita_y_otra_no_se_confunde(self):
        texto = '[bloques]\n[bloques.a]\ncomando = ["a"]\n[[otra]]\npagina = 1\n[apps]\n[apps.b]\npagina = ["b"]\n[otra2]\npagina = 2\n'
        ahora, _, _ = vistas_migrar.migrar_texto(texto, modulo=False)
        self.assertEqual(ahora, '[vistas.a]\naparece = "pestana"\ncomando = ["a"]\n[[otra]]\npagina = 1\n'
                                '[vistas.b]\naparece = "apps"\ncomando = ["b"]\n[otra2]\npagina = 2\n')

    def test_si_cambia_el_orden_lo_dice(self):
        self.escribir('[vistas.z]\naparece = "pestana"\ncomando = ["z"]\n[bloques.a]\ncomando = ["a"]\n')
        (aviso,) = self.json("vista", "--migrar", "--json")["avisos"]
        self.assertIn("las pestañas cambian de orden (z, a)", aviso)

    def test_migra_aunque_ya_no_se_lea(self):
        self.escribir('[vistas]\nantes = "no"\n\n[apps.a]\npagina = ["a"]\n')
        self.assertEqual(self.correr("vista", "--migrar", "--si")[0], 0)
        self.assertEqual(self.archivo.read_text(encoding="utf-8"),
                         '[vistas]\nantes = "no"\n\n[vistas.a]\naparece = "apps"\ncomando = ["a"]\n')
        self.assertEqual([x["clave"] for x in self.json("vista", "--json")["vistas"]], ["a"])

    def test_si_chocara_con_un_modulo_no_escribe(self):
        self.escribir(self.modulo(AHORA["pestana"]) + '[apps.faro]\nurl = "http://a"\n')
        codigo, _, error = self.correr("vista", "--migrar", "--si")
        self.assertEqual(codigo, 1)
        self.assertIn("choca con un módulo", error)
        self.assertIn("[apps.faro]", self.archivo.read_text(encoding="utf-8"))

    def test_si_no_mostrara_lo_mismo_no_escribe(self):
        self.escribir(CONFIG)
        cfg = mod_config.cargar()
        real = vistas_migrar.migrar_texto
        with unittest.mock.patch.object(vistas_migrar, "migrar_texto",
                                        side_effect=lambda t, modulo: (real(t, modulo=modulo)[0].replace('"rojo"', '"azul"'), [], [])):
            with self.assertRaisesRegex(ErrorDeMigrar, "no mostraría lo mismo"):
                vistas_migrar.preparar(cfg)

    def test_si_el_archivo_cambio_mientras_tanto_no_escribe(self):
        self.escribir(CONFIG)
        m = vistas_migrar.preparar(mod_config.cargar())
        self.escribir(CONFIG + "# otra cosa\n")
        with self.assertRaisesRegex(ErrorDeMigrar, "cambió mientras tanto"):
            vistas_migrar.escribir(m)
        self.assertTrue(self.archivo.read_text(encoding="utf-8").endswith("# otra cosa\n"))

    def test_lo_que_no_se_encuentra(self):
        self.escribir("")
        codigo, _, error = self.correr("vista", "--migrar", "nada")
        self.assertEqual(codigo, 1)
        self.assertIn("«nada» no es un módulo instalado", error)

    def test_los_fines_de_linea_de_windows_se_conservan(self):
        ahora, _, _ = vistas_migrar.migrar_texto('[app]\r\npagina = ["a"]\r\n', modulo=True)
        self.assertEqual(ahora, '[vistas.apps]\r\naparece = "apps"\r\ncomando = ["a"]\r\n')


if __name__ == "__main__":
    unittest.main()
