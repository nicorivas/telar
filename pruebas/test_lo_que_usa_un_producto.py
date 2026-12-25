"""Los productos con ficha propia y lo que los usa: varios tipos de producto en `.telar/productos.yaml` (telar.productos),
la vista inversa de los campos `referencia` (telar.programas.apuntan), los repositorios de código que declara una unidad
(telar.repositorios), y en qué tipo de la pantalla de proyectos van sus fichas (telar.listas): sin tipos declarados, en
uno propio, «productos», y en ningún otro; con tipos declarados, donde digan sus carpetas.

Sobre una raíz de juguete con el repositorio de un equipo adentro (de `[repos]`): un observatorio de entorno y una
plataforma de casos de uso, inventados; nada de lo de verdad se lee ni se escribe."""

from __future__ import annotations

import contextlib
import io
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import config as cfg
from telar import listas, programas, repositorios
from telar import perfil as mod_perfil
from telar.cli import Contexto
from telar.servicios import proyectos as servicio

RAIZ = """nombre: casa
arquetipos:
  nota: {ruta: "notas/*/"}
"""
EQUIPO = """nombre: equipo
montaje: "plataformas/{nombre}"
arquetipos:
  producto:
    ruta: "negocio/productos/*/"
    etiqueta: "{titulo}"
    secciones: &secciones
      titulo: {tipo: linea, encabezado: '^#\\s+(.+)$'}
  programa:
    ruta: "programas/*/"
    programa: true
    secciones: *secciones
  servicio:
    ruta: "negocio/servicios/*/*/"
    secciones: *secciones
    campos: &producto
      producto: {tipo: referencia, a: producto, vacio: sin producto}
  deal:
    ruta: "ventas/*/"
    secciones: *secciones
    campos: *producto
  proyecto:
    ruta: "proyectos/*/"
    secciones: *secciones
    campos:
      producto: {tipo: referencia, a: producto, vacio: sin producto}
      programa: {tipo: referencia, vacio: sin programa}
  iniciativa:
    ruta: "iniciativas/*/"
    secciones: *secciones
    campos: *producto
"""
PRODUCTOS = """productos:
  - arquetipo: servicio
    nombre: servicios
    campos: {area: "{ruta:-2}"}
  - arquetipo: producto
    nombre: productos
    campos: {estado: "{frontmatter:estado}"}
"""
OBSERVATORIO = """---
estado: piloto
dueno: Ana Pérez
repositorios: "acme/observatorio, acme/radar, https://git.example.org/acme/observatorio-api.git"
---
# Observatorio de entorno

Lo que pasa afuera, cada semana.
"""
FICHAS = {
    "negocio/productos/observatorio": OBSERVATORIO,
    "negocio/productos/casos": "---\nestado: en desarrollo\nrepositorios: [{ruta: clones/casos/, remoto: acme/casos}]\n---\n"
                               "# Plataforma de casos de uso\n",
    "programas/huerta": "# Huerta comunitaria\n",
    "negocio/servicios/datos/vigia": "---\nproducto: observatorio\n---\n# Vigía de mercado\n",
    "negocio/servicios/datos/tablero": "# Tablero\n",
    "ventas/molino": "---\nproducto: observatorio\n---\n# Molino · observatorio\n",
    "ventas/norte": "---\nproducto: negocio/productos/casos\n---\n# Norte · casos de uso\n",
    "proyectos/faro": "---\nproducto: observatorio\nprograma: huerta\n---\n# Faro\n",
    "proyectos/cerco": "---\nproducto: no-existe\n---\n# Cerco\n",
    "iniciativas/pulso": "---\nproducto: Observatorio de entorno\n---\n# Pulso interno\n",
}
CONFIG = """raiz = "{raiz}"
estado = "{estado}"

[repos.equipo]
ruta = "equipo"
"""


class LaDeclaracion(unittest.TestCase):
    def test_listar_ya_no_existe(self):
        # se retiró antes de publicarse (lo reemplaza el tipo «productos»): un perfil que lo diga carga, con su aviso
        p = mod_perfil.desde_dict({"arquetipos": {"producto": {"ruta": "p/*/", "listar": False},
                                                  "programa": {"ruta": "g/*/", "programa": True}}})
        self.assertEqual([(a.nombre, a.fuera_de_listas) for a in p.arquetipos], [("producto", False), ("programa", True)])
        self.assertEqual(len(p.avisos), 1)
        self.assertIn("listar", p.avisos[0])


class LosRepositoriosEscritos(unittest.TestCase):
    def test_las_formas(self):
        texto = ("---\nrepositorios:\n  - clones/a/\n  - ./x/y\n  - acme/b\n  - git@github.com:acme/b.git\n"
                 "  - {ruta: clones/c, remoto: acme/c, nombre: ce}\n  - {otra: x}\n  - ../fuera\n---\n# X\n")
        hay, fallas = repositorios.leer(texto)
        self.assertEqual(hay, [{"nombre": "", "ruta": "clones/a", "remoto": ""},
                               {"nombre": "", "ruta": "x/y", "remoto": ""},
                               {"nombre": "", "ruta": "", "remoto": "acme/b"},
                               {"nombre": "", "ruta": "", "remoto": "git@github.com:acme/b.git"},
                               {"nombre": "ce", "ruta": "clones/c", "remoto": "acme/c"}])
        self.assertEqual(len(fallas), 2, fallas)
        # la forma corta, en una línea: dueño/repo es un remoto
        self.assertEqual(repositorios.leer('---\nrepositorios: "acme/a, https://x.org/b"\n---\n')[0],
                         [{"nombre": "", "ruta": "", "remoto": "acme/a"}, {"nombre": "", "ruta": "", "remoto": "https://x.org/b"}])
        self.assertEqual(repositorios.leer("# sin frontmatter\n"), ([], []))

    def test_los_enlaces_remotos(self):
        self.assertEqual(repositorios.enlace_remoto("acme/b"), "https://github.com/acme/b")
        self.assertEqual(repositorios.enlace_remoto("git@git.example.org:acme/b.git"), "https://git.example.org/acme/b")
        self.assertEqual(repositorios.enlace_remoto("https://git.example.org/acme/b.git"), "https://git.example.org/acme/b")
        self.assertEqual(repositorios.enlace_remoto("no es nada"), "")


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
        (self.equipo / ".telar" / "productos.yaml").write_text(PRODUCTOS, encoding="utf-8")
        for ruta, texto in FICHAS.items():
            (self.equipo / ruta).mkdir(parents=True)
            (self.equipo / ruta / "README.md").write_text(texto, encoding="utf-8")
        (self.raiz / "notas" / "suelta").mkdir(parents=True)
        (self.raiz / "notas" / "suelta" / "README.md").write_text("# Suelta\n", encoding="utf-8")
        # el código del observatorio, montado aquí (un clon aparte, donde dice el `montaje`); el del radar no está en esta
        # máquina; en la carpeta de la API hay otro repositorio que se llama igual; el de casos está en su ruta
        for carpeta, origin in (("plataformas/observatorio", "git@github.com:acme/observatorio.git"),
                                ("plataformas/observatorio-api", "https://git.example.org/otra/observatorio-api"),
                                ("clones/casos", "")):
            montado = self.equipo / carpeta
            montado.mkdir(parents=True)
            (montado / "README.md").write_text("# código\n", encoding="utf-8")
            if shutil.which("git"):
                subprocess.run(["git", "init", "-q", str(montado)], check=True)
                if origin:
                    subprocess.run(["git", "-C", str(montado), "remote", "add", "origin", origin], check=True)
        self.config = self.tmp / "config.toml"
        self.config.write_text(CONFIG.format(raiz=self.raiz, estado=self.tmp / "estado"), encoding="utf-8")

    def ctx(self):
        return Contexto(config=cfg.cargar(self.config))

    def correr(self, *argv):
        import os

        from telar import cli

        os.environ["TELAR_CONFIG"] = str(self.config)
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            codigo = cli.main(list(argv))
        return codigo, (json.loads(salida.getvalue()) if "--json" in argv and codigo == 0 else salida.getvalue())

    # ── en qué tipo de la pantalla de proyectos van ──

    def filas(self):
        return {p["ruta"]: p for p in servicio.lista(self.ctx()).model_dump()["proyectos"]}

    def test_cada_ficha_dice_su_tipo_de_producto(self):
        filas = self.filas()
        self.assertEqual({r: f.get("producto") for r, f in filas.items() if f.get("producto")}, {
            "equipo/negocio/productos/observatorio": "productos", "equipo/negocio/productos/casos": "productos",
            "equipo/negocio/servicios/datos/vigia": "servicios", "equipo/negocio/servicios/datos/tablero": "servicios"})
        self.assertNotIn("producto", filas["equipo/proyectos/faro"], "un proyecto no es un producto")
        self.assertFalse([r for r in filas if "/programas/" in r], "los programas siguen aparte")

    def test_sin_tipos_declarados_van_en_productos_y_en_ningun_otro(self):
        derivadas = {x.clave: x for x in listas.derivadas(self.ctx())}
        self.assertEqual((derivadas["productos"].forma, derivadas["productos"].carpetas),
                         ("productos", ("equipo/negocio/productos/*/", "equipo/negocio/servicios/*/*/")))
        self.assertNotIn("equipo/negocio/productos/*/", derivadas["proyectos"].carpetas)
        self.assertNotIn("equipo/negocio/servicios/*/*/", derivadas["proyectos"].carpetas)
        self.assertIn("equipo/proyectos/*/", derivadas["proyectos"].carpetas)

    def test_con_tipos_declarados_mandan_sus_carpetas(self):
        (self.raiz / ".telar" / "dashboard.toml").write_text(
            '[dashboard.listas.obras]\ncarpetas = ["equipo/proyectos/*/", "equipo/negocio/servicios/*/*/"]\n\n'
            '[dashboard.listas.vende]\nnombre = "lo que se vende"\nforma = "productos"\n'
            'carpetas = ["equipo/negocio/productos/*/"]\n', encoding="utf-8")
        filas = self.filas()
        self.assertEqual(filas["equipo/negocio/productos/casos"]["lista"], "vende")
        self.assertEqual(filas["equipo/negocio/servicios/datos/vigia"]["lista"], "obras", "como siempre: su carpeta")
        self.assertEqual(servicio.lista(self.ctx()).listas[1], {"clave": "vende", "nombre": "lo que se vende",
                                                                "icono": "paquete", "forma": "productos"})

    def test_sigue_siendo_un_objeto(self):
        from telar import objetos

        o = objetos.ver(self.ctx(), "proyecto:equipo/negocio/productos/observatorio")
        self.assertEqual(o.titulo, "Observatorio de entorno")
        self.assertFalse(o.campos.get("fuera_de_listas"))

    # ── lo que apunta a cada unidad ──

    def test_apuntan_por_arquetipo_y_campo(self):
        a = programas.apuntan(self.ctx())
        obs = a["equipo/negocio/productos/observatorio"]
        self.assertEqual(sorted(obs), ["deal", "iniciativa", "proyecto", "servicio"])
        self.assertEqual(obs["servicio"], [{"ruta": "equipo/negocio/servicios/datos/vigia",
                                            "direccion": "proyecto:equipo/negocio/servicios/datos/vigia",
                                            "nombre": "Vigía de mercado", "campo": "producto"}])
        self.assertEqual([x["ruta"] for x in obs["iniciativa"]], ["equipo/iniciativas/pulso"], "por su nombre también")
        self.assertEqual(a["equipo/negocio/productos/casos"], {"deal": [
            {"ruta": "equipo/ventas/norte", "direccion": "proyecto:equipo/ventas/norte", "nombre": "Norte · casos de uso",
             "campo": "producto"}]}, "por su ruta también")
        # es genérico: los proyectos de un programa, con el campo que lo dice
        self.assertEqual(a["equipo/programas/huerta"], {"proyecto": [
            {"ruta": "equipo/proyectos/faro", "direccion": "proyecto:equipo/proyectos/faro", "nombre": "Faro", "campo": "programa"}]})
        self.assertFalse([d for d, g in a.items() for xs in g.values() for x in xs if x["ruta"] == "equipo/proyectos/cerco"],
                         "lo que no nombra ninguna unidad no cuenta")

    def test_en_telar_objeto(self):
        codigo, o = self.correr("objeto", "proyecto:equipo/negocio/productos/observatorio", "--json")
        self.assertEqual(codigo, 0, o)
        self.assertEqual(sorted(o["campos"]["apuntan"]), ["deal", "iniciativa", "proyecto", "servicio"])
        self.assertEqual(len(o["campos"]["repositorios"]), 3)
        codigo, o = self.correr("objeto", "proyecto:equipo/programas/huerta", "--json")
        self.assertEqual([x["nombre"] for x in o["campos"]["apuntan"]["proyecto"]], ["Faro"])
        codigo, o = self.correr("objeto", "proyecto:equipo/proyectos/cerco", "--json")
        self.assertNotIn("apuntan", o["campos"])
        self.assertNotIn("repositorios", o["campos"])

    # ── los productos de dos tipos ──

    def test_telar_productos_con_dos_tipos(self):
        codigo, d = self.correr("productos", "--json")
        self.assertEqual(codigo, 0, d)
        self.assertEqual(d["fallas"], [])
        self.assertEqual([(x["arquetipo"], x["nombre"]) for x in d["declaraciones"]], [("servicio", "servicios"), ("producto", "productos")])
        de = {p["ruta"]: p for p in d["productos"]}
        self.assertEqual({r: (p["arquetipo"], p["tipo"]) for r, p in de.items()}, {
            "equipo/negocio/productos/observatorio": ("producto", "productos"),
            "equipo/negocio/productos/casos": ("producto", "productos"),
            "equipo/negocio/servicios/datos/vigia": ("servicio", "servicios"),
            "equipo/negocio/servicios/datos/tablero": ("servicio", "servicios")})
        obs = de["equipo/negocio/productos/observatorio"]
        self.assertEqual(obs["campos"], {"estado": "piloto"})
        self.assertEqual(sorted(obs["apuntan"]), ["deal", "iniciativa", "proyecto", "servicio"])
        self.assertEqual(de["equipo/negocio/servicios/datos/vigia"]["apuntan"], {})
        repos = {r["nombre"]: r for r in obs["repositorios"]}
        self.assertEqual(repos["observatorio"], {"nombre": "observatorio", "ruta": "equipo/plataformas/observatorio",
                                                 "montado": True, "remoto": "https://github.com/acme/observatorio",
                                                 "abre": "carpeta"}, "un clon donde dice el montaje")
        self.assertEqual(repos["radar"], {"nombre": "radar", "ruta": "", "montado": False,
                                          "remoto": "https://github.com/acme/radar", "abre": "remoto"}, "no está aquí")
        if shutil.which("git"):
            self.assertEqual(repos["observatorio-api"], {"nombre": "observatorio-api", "ruta": "", "montado": False,
                                                         "remoto": "https://git.example.org/acme/observatorio-api",
                                                         "abre": "remoto"}, "otro repositorio que se llama igual no es él")
        (casos,) = de["equipo/negocio/productos/casos"]["repositorios"]
        self.assertEqual((casos["nombre"], casos["ruta"], casos["montado"], casos["remoto"]),
                         ("casos", "equipo/clones/casos", True, "https://github.com/acme/casos"), "en su ruta declarada")

    def test_el_texto_por_tipo(self):
        codigo, texto = self.correr("productos")
        self.assertEqual(codigo, 0, texto)
        self.assertLess(texto.index("servicios"), texto.index("Vigía de mercado"))
        self.assertLess(texto.index("productos\n"), texto.index("Observatorio de entorno"))
        self.assertIn("3 repositorios · lo usan 4", texto)

    def test_las_ideas_valen_para_los_dos(self):
        for producto in ("equipo/negocio/productos/casos", "equipo/negocio/servicios/datos/tablero"):
            codigo, i = self.correr("productos", "crear", producto, "Una idea", "--json")
            self.assertEqual((codigo, i.get("estado")), (0, "idea"), i)
        _, d = self.correr("productos", "--json")
        self.assertEqual(sorted(p["ruta"] for p in d["productos"] if p["ideas"]),
                         ["equipo/negocio/productos/casos", "equipo/negocio/servicios/datos/tablero"])

    def test_un_arquetipo_en_dos_tipos_se_dice(self):
        (self.equipo / ".telar" / "productos.yaml").write_text(
            "productos:\n  - {arquetipo: producto}\n  - {arquetipo: producto, nombre: otros}\n", encoding="utf-8")
        _, d = self.correr("productos", "--json")
        self.assertEqual(d["productos"], [])
        self.assertIn("ya es de otro tipo", d["fallas"][0])
        (self.equipo / ".telar" / "productos.yaml").write_text("productos: []\n", encoding="utf-8")
        _, d = self.correr("productos", "--json")
        self.assertIn("arquetipo", d["fallas"][0])


    def test_cuantas_tareas_abiertas_tiene_lo_que_lo_usa(self):
        import os

        from telar import productos
        from telar.servicios import tipos as st

        self.config.write_text(self.config.read_text(encoding="utf-8")
                               + f'\n[tipos.tarea]\ncarpeta = "{self.tmp / "tareas"}"\n', encoding="utf-8")
        os.environ["TELAR_CONFIG"] = str(self.config)
        ctx = self.ctx()
        sin = productos.listar(ctx)
        obs = next(p for p in sin["productos"] if p["ruta"] == "equipo/negocio/productos/observatorio")
        self.assertEqual({x["tareas"] for xs in obs["apuntan"].values() for x in xs}, {0}, "sin tareas, cero")
        for titulo, proyecto in (("Revisar el tablero", "equipo/negocio/servicios/datos/vigia"),
                                 ("Cotizar", "equipo/negocio/servicios/datos/vigia/anexo"),
                                 ("Ajeno", "equipo/negocio/servicios/datos/vigilancia")):
            st.crear(ctx, {"titulo": titulo, "proyecto": proyecto})
        cerrada = st.crear(ctx, {"titulo": "Ya hecha", "proyecto": "equipo/negocio/servicios/datos/vigia"})
        from telar import objetos

        objetos.hacer(ctx, f"tarea:{cerrada.id}", "cerrar", {"como": "hecha", "nota": "prueba: la de la prueba"})
        obs = next(p for p in productos.listar(ctx)["productos"] if p["ruta"] == "equipo/negocio/productos/observatorio")
        (vigia,) = obs["apuntan"]["servicio"]
        self.assertEqual(vigia["tareas"], 2, "las de su carpeta y las de más adentro, abiertas; no la de otra que empieza igual")


if __name__ == "__main__":
    unittest.main()
