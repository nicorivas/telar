"""Un campo del perfil que sale de la carpeta de su unidad (`en: "{ruta:N}"`, telar.campos): `telar proyectos` lo lee de la
ruta, contada desde el repositorio de su arquetipo; una lista lo entrega como el valor que dice (su valor, su nombre o un
sinónimo, del perfil o del archivo de sus valores); se ve y no se cambia. Y en la misma pestaña conviven las dos fuentes
de un mismo campo: la carpeta para un arquetipo, el frontmatter para otro.

Sobre una raíz de juguete con el repositorio de un equipo adentro (de `[repos]`), con servicios por área en dos niveles
(`negocio/servicios/<área>/<servicio>/`) y productos con su área escrita; todo inventado."""

from __future__ import annotations

import shutil
import tempfile
from pathlib import Path

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import campos
from telar import config as cfg
from telar.cli import Contexto
from telar.servicios import ErrorDeServicio
from telar.servicios import proyectos as servicio

RAIZ = """nombre: casa
arquetipos:
  nota: {ruta: "notas/*/"}
"""
EQUIPO = """nombre: equipo
areas: { de: docs/vocabularios.yaml, lista: areas }
arquetipos:
  servicio:
    ruta: "negocio/servicios/*/*/"
    secciones: &secciones
      titulo: {tipo: linea, encabezado: '^#\\s+(.+)$'}
    campos:
      area: { tipo: lista, en: "{ruta:-2}", valores: { de: docs/vocabularios.yaml, lista: areas }, sinonimos: { ia: Datos } }
      seccion: { tipo: texto, en: "{ruta:0}" }
      lejos: { tipo: texto, en: "{ruta:-9}" }
  producto:
    ruta: "negocio/productos/*/"
    secciones: *secciones
"""
VOCABULARIOS = """areas:
  - valor: Datos
    descripcion: lo que se mide
  - valor: Obras
  - { valor: Tierra, sinonimos: [suelos] }
"""
FICHAS = {
    "negocio/servicios/ia/vigia": "# Vigía\n",
    "negocio/servicios/obras/taller": "# Taller\n",
    "negocio/servicios/suelos/analisis": "# Análisis\n",
    "negocio/servicios/otra/suelto": "# Suelto\n",
    "negocio/productos/radar": "---\narea: Datos\n---\n# Radar\n",
    "negocio/productos/mapa": "# Mapa\n",
}
CONFIG = """raiz = "{raiz}"
estado = "{estado}"

[repos.equipo]
ruta = "equipo"
"""


class LaDeclaracion(Prueba):
    def test_de_que_parte_sale(self):
        self.assertEqual(campos.uno("a", {"en": "{ruta:-2}"}, "x").parte, -2)
        self.assertEqual(campos.uno("a", {"en": "{ ruta : 0 }"}, "x").parte, 0)
        self.assertIsNone(campos.uno("a", {"en": "{frontmatter:a}"}, "x").parte)
        self.assertIsNone(campos.uno("a", {}, "x").parte)
        self.assertIsNone(campos.uno("a", {"en": "{plantilla}"}, "x").parte)

    def test_sin_partes_no_dice_nada(self):
        c = campos.uno("a", {"en": "{ruta:-2}"}, "x")
        self.assertEqual(campos.leer_valor(c, "# X\n"), ("", "sale de su carpeta: se ve, no se cambia"))


class EnElEquipo(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = Path(tempfile.mkdtemp()).resolve()
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.raiz = self.tmp / "raiz"
        self.equipo = self.raiz / "equipo"
        for base, texto in ((self.raiz, RAIZ), (self.equipo, EQUIPO)):
            (base / ".telar").mkdir(parents=True)
            (base / ".telar" / "perfil.yaml").write_text(texto, encoding="utf-8")
        (self.equipo / "docs").mkdir()
        (self.equipo / "docs" / "vocabularios.yaml").write_text(VOCABULARIOS, encoding="utf-8")
        for ruta, texto in FICHAS.items():
            (self.equipo / ruta).mkdir(parents=True)
            (self.equipo / ruta / "README.md").write_text(texto, encoding="utf-8")
        self.config = self.tmp / "config.toml"
        self.config.write_text(CONFIG.format(raiz=self.raiz, estado=self.tmp / "estado"), encoding="utf-8")

    def ctx(self):
        return Contexto(config=cfg.cargar(self.config))

    def lista(self):
        d = servicio.lista(self.ctx()).model_dump()
        return {p["ruta"].removeprefix("equipo/"): p for p in d["proyectos"]}, d

    def test_se_lee_de_su_carpeta_como_el_valor_que_dice(self):
        filas, _ = self.lista()
        area = {r: f["valores"]["area"] for r, f in filas.items() if r.startswith("negocio/servicios/")}
        self.assertEqual(area, {
            "negocio/servicios/ia/vigia": "Datos",          # un sinónimo del perfil
            "negocio/servicios/obras/taller": "Obras",          # su valor, sin mayúsculas
            "negocio/servicios/suelos/analisis": "Tierra",  # un sinónimo del archivo de sus valores
            "negocio/servicios/otra/suelto": "otra",        # ninguno: tal cual, como un valor escrito que no está
        })

    def test_se_cuenta_desde_su_repositorio(self):
        filas, _ = self.lista()
        vigia = filas["negocio/servicios/ia/vigia"]["valores"]
        self.assertEqual(vigia["seccion"], "negocio", "la parte 0 es la del repositorio del equipo, no la de la raíz")
        self.assertEqual(vigia["lejos"], "", "una parte que no hay no dice nada")

    def test_se_ve_y_no_se_cambia(self):
        filas, d = self.lista()
        self.assertEqual(filas["negocio/servicios/obras/taller"]["bloqueados"]["area"], "sale de su carpeta: se ve, no se cambia")
        decl = d["campos"]["servicio"]["area"]
        self.assertEqual((decl["tipo"], decl["en"]), ("lista", "{ruta:-2}"))
        self.assertEqual(decl["sinonimos"], {"suelos": "Tierra", "ia": "Datos"})
        with self.assertRaises(ErrorDeServicio) as e:
            campos.cambiar_unidad(self.ctx(), "equipo/negocio/servicios/obras/taller", "area", "Datos", diferido=False)
        self.assertEqual(e.exception.codigo, 403)
        self.assertEqual((self.equipo / "negocio/servicios/obras/taller/README.md").read_text(encoding="utf-8"), "# Taller\n")

    def test_su_objeto_dice_lo_mismo(self):
        eds, _ = campos.de_unidad(self.ctx(), "equipo/negocio/servicios/ia/vigia")
        self.assertEqual((eds["area"]["valor"], eds["area"]["solo_lectura"]), ("Datos", "sale de su carpeta: se ve, no se cambia"))

    def test_conviven_la_carpeta_y_el_frontmatter(self):
        # el producto no declara `area`: tiene la de las `areas` del perfil, en su frontmatter, y esa se cambia
        filas, d = self.lista()
        self.assertEqual(filas["negocio/productos/radar"]["valores"]["area"], "Datos")
        self.assertEqual(filas["negocio/productos/mapa"]["valores"]["area"], "")
        self.assertNotIn("area", filas["negocio/productos/radar"].get("bloqueados", {}))
        self.assertEqual(d["campos"]["producto"]["area"]["en"], "{frontmatter:area}")
        r = campos.cambiar_unidad(self.ctx(), "equipo/negocio/productos/mapa", "area", "Obras", diferido=False)
        self.assertEqual(r["campo"], "area")
        filas, _ = self.lista()
        self.assertEqual(filas["negocio/productos/mapa"]["valores"]["area"], "Obras")
