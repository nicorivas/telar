"""Lo que hacía lento a `telar serve` (26-nov-2026) y no tiene que volver: resolver la misma ruta decenas de miles de
veces por pedido (enrutar los pendientes del día: 16 de los 21 s de `GET /hoy`), y leer el YAML de los mismos cientos
de frontmatters en cada lista de proyectos. Lo guardado nunca sirve lo de antes: el YAML se guarda por su texto, y las
rutas resueltas viven lo que vive el pedido."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import mapas, perfil
from telar.modelo import Hilo
from telar.ordenes import _comun


class ElYamlDeUnFrontmatter(Prueba):
    def setUp(self):
        super().setUp()
        mapas._yaml.cache_clear()

    def test_el_mismo_texto_se_lee_una_vez(self):
        texto = "---\nmapa: pmo\nfechas: [1, 2]\n---\n# Faro\n"
        with mock.patch("yaml.safe_load", wraps=mapas.yaml.safe_load) as leer:
            self.assertEqual(mapas.frontmatter(texto), {"mapa": "pmo", "fechas": [1, 2]})
            self.assertEqual(mapas.frontmatter(texto + "más cuerpo\n"), {"mapa": "pmo", "fechas": [1, 2]})
        self.assertEqual(leer.call_count, 1)

    def test_un_documento_que_cambio_se_lee_de_nuevo(self):
        self.assertEqual(mapas.frontmatter("---\nmapa: pmo\n---\n"), {"mapa": "pmo"})
        self.assertEqual(mapas.frontmatter("---\nmapa: otro\n---\n"), {"mapa": "otro"})

    def test_lo_que_uno_cambia_no_le_llega_al_siguiente(self):
        texto = "---\nfechas: [1, 2]\n---\n"
        primero = mapas.frontmatter(texto)
        primero["fechas"].append(3)
        primero["nuevo"] = True
        self.assertEqual(mapas.frontmatter(texto), {"fechas": [1, 2]})

    def test_lo_que_no_se_entiende_sigue_siendo_vacio(self):
        self.assertEqual(mapas.frontmatter("---\n: : :\n  - [\n---\n"), {})
        self.assertEqual(mapas.frontmatter("---\n- una lista\n---\n"), {})
        self.assertEqual(mapas.frontmatter("sin frontmatter"), {})


class LasRutasDeUnPedido(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.raiz = Path(self.tmp.name)
        for c in ("proyectos/faro", "proyectos/norte", "areas/caja"):
            (self.raiz / c).mkdir(parents=True)
        self.hilos = tuple(Hilo(id=f"@{i}", nombre=n, ruta=self.raiz / c)
                           for i, (n, c) in enumerate((("Faro", "proyectos/faro"), ("Norte", "proyectos/norte"),
                                                       ("Caja", "areas/caja"))))
        self.tel = _comun.Telar(hilos=self.hilos, raiz=self.raiz)

    def test_cada_ruta_se_resuelve_una_vez_por_telar(self):
        textos = [f"revisar proyectos/faro #norte {i}" for i in range(50)]
        with mock.patch.object(_comun, "ruta_relativa", wraps=_comun.ruta_relativa) as resolver:
            elegidos = {_comun.enrutar(self.tel, t).nombre for t in textos}
        self.assertEqual(elegidos, {"Faro"})
        self.assertLessEqual(resolver.call_count, len(self.hilos))

    def test_la_relativa_es_la_de_siempre(self):
        for h in self.hilos:
            self.assertEqual(self.tel.relativa(h.ruta), _comun.ruta_relativa(h.ruta, self.raiz))
        self.assertEqual(self.tel.relativa(None), "")
        afuera = Path(tempfile.gettempdir())
        self.assertEqual(self.tel.relativa(afuera), _comun.ruta_relativa(afuera, self.raiz))

    def test_un_telar_nuevo_no_trae_lo_de_otro(self):
        self.tel.relativa(self.hilos[0].ruta)
        otro = _comun.Telar(hilos=self.hilos, raiz=self.raiz / "proyectos")
        self.assertEqual(otro.relativa(self.hilos[0].ruta), "faro")

    def test_el_repo_de_una_carpeta_con_las_carpetas_ya_resueltas(self):
        from telar import config as mod_config

        (self.raiz / "empresa").mkdir()
        (self.raiz / "empresa/operacion").mkdir()
        cfg = mod_config.Config(raiz=self.raiz, estado=self.raiz / "e",
                                repos=[mod_config.Repo(nombre="empresa", ruta="empresa"), mod_config.Repo(nombre="vida", ruta=".")])
        carpetas = perfil.carpetas_de_repos(cfg)
        for ruta in ("empresa/operacion", "proyectos/faro", str(self.raiz / "empresa")):
            self.assertEqual(perfil.repo_de(cfg, ruta, carpetas), perfil.repo_de(cfg, ruta))
        self.assertEqual(perfil.repo_de(cfg, "empresa/operacion", carpetas), "empresa")


class ElProcesoAparte(Prueba):
    """En el servicio, la lista de proyectos y los pendientes de todo el repositorio se calculan en un proceso aparte
    (telar.aparte): su CPU no le quita turno a la lista de hilos. Lo que contesta es lo mismo que calculado aquí."""

    def setUp(self):
        super().setUp()
        import os
        import uuid

        from comun import EJEMPLO
        from telar import aparte

        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        base = Path(self.tmp.name)
        config = base / "config.toml"
        config.write_text("", encoding="utf-8")
        for clave, valor in (("TELAR_ESTADO", str(base / "estado")), ("TELAR_RAIZ", str(EJEMPLO)),
                             ("TELAR_SESION", f"telar-pruebas-{uuid.uuid4().hex[:8]}"), ("TELAR_CONFIG", str(config))):
            antes = os.environ.get(clave)
            os.environ[clave] = valor
            self.addCleanup(lambda c=clave, a=antes: os.environ.pop(c, None) if a is None else os.environ.__setitem__(c, a))
        self.aparte = aparte
        self.addCleanup(setattr, aparte, "ACTIVO", aparte.ACTIVO)
        self.addCleanup(aparte.apagar)
        self.ctx = aparte.ContextoDelServicio()()

    def correr(self, nombre, **opciones):
        import asyncio

        r = asyncio.run(self.aparte.correr(nombre, self.ctx, **opciones))
        return r if isinstance(r, dict) else r.model_dump(mode="json")

    def test_lo_de_alla_es_lo_mismo_que_lo_de_aqui(self):
        self.aparte.ACTIVO = False
        aqui = (self.correr("proyectos"), self.correr("pendientes", repo=True))
        self.aparte.ACTIVO = True
        with mock.patch("telar.servicios.proyectos.lista", side_effect=AssertionError("se calculó aquí")):
            alla = (self.correr("proyectos"), self.correr("pendientes", repo=True))
        self.assertTrue(aqui[0]["proyectos"])
        self.assertEqual(alla, aqui)

    def test_si_el_proceso_aparte_se_cae_se_calcula_aqui(self):
        import concurrent.futures

        self.aparte.ACTIVO = True
        roto = mock.Mock()
        roto.submit.side_effect = concurrent.futures.process.BrokenProcessPool("se cayó")
        with mock.patch.object(self.aparte, "_el_pool", return_value=roto), self.assertLogs("telar.aparte", "WARNING"):
            r = self.correr("proyectos")
        self.assertTrue(r["proyectos"])
        roto.shutdown.assert_called_once()

    def test_solo_el_servicio_corriendo_lo_enciende(self):
        """`telar serve` lo enciende mientras corre, y lo deja como estaba al terminar: una prueba que llama a su `main`
        (o la CLI) no se queda mandando lo pesado al proceso aparte ni guardando lo de los proveedores."""
        from telar import alla
        from telar.ordenes import serve

        self.aparte.ACTIVO = False
        durante = []
        with mock.patch.object(serve, "_correr", lambda *a, **k: durante.append((alla.MEMORIA, self.aparte.ACTIVO))):
            serve.main(["--puerto", "8799"], mock.Mock())
        self.assertEqual(durante, [(0, False)])
        self.assertEqual((alla.MEMORIA, self.aparte.ACTIVO), (0, False))
        with mock.patch("asyncio.run", lambda c: (c.close(), durante.append((alla.MEMORIA, self.aparte.ACTIVO)))):
            serve._correr(mock.Mock(Server=mock.Mock()), mock.Mock(), [])
        self.assertEqual(durante[-1], (alla.MEMORIA_SERVE, True))
        self.assertEqual((alla.MEMORIA, self.aparte.ACTIVO), (0, False))


PERFIL = '''version: 1
nombre: casa
arquetipos:
  proyecto:
    ruta: "proyectos/*/"
    documento: README.md
    secciones:
      titulo: { tipo: linea, encabezado: '^#\\s+(.+)$' }
'''


class _ConUnaRaiz(Prueba):
    """Una raíz de juguete con un perfil y dos proyectos, y la configuración que la nombra."""

    def setUp(self):
        super().setUp()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name).resolve()
        self.raiz = base / "raiz"
        for p in ("faro", "norte"):
            (self.raiz / "proyectos" / p).mkdir(parents=True)
            (self.raiz / "proyectos" / p / "README.md").write_text(f"# {p}\n", encoding="utf-8")
        self.perfil = self.raiz / ".telar" / "perfil.yaml"
        self.perfil.parent.mkdir()
        self.perfil.write_text(PERFIL, encoding="utf-8")
        config = base / "config.toml"
        config.write_text(f'raiz = "{self.raiz}"\nestado = "{base / "estado"}"\n', encoding="utf-8")
        os.environ.update(TELAR_CONFIG=str(config), TELAR_RAIZ=str(self.raiz), TELAR_ESTADO=str(base / "estado"))

    def tocar(self, archivo: Path, texto: str) -> None:
        """Lo escribe con otra fecha: dos escrituras en el mismo instante no se distinguen por la fecha."""
        archivo.write_text(texto, encoding="utf-8")
        st = archivo.stat()
        os.utime(archivo, ns=(st.st_atime_ns, st.st_mtime_ns + 10**9))


class ElPerfilDelServicio(_ConUnaRaiz):
    """El servicio lee el perfil una vez y no en cada pedido (27-dic-2026): leerlo costaba decenas de milisegundos, y
    lo que se guarda por perfil (las unidades, para el proyecto de cada tarea) se perdía con cada pedido. Se lee de
    nuevo si cambia uno de los archivos de que sale, también uno que antes no estaba."""

    def setUp(self):
        super().setUp()
        from telar import aparte

        self.servicio = aparte.ContextoDelServicio()

    def test_dos_pedidos_un_perfil(self):
        with mock.patch.object(perfil, "cargar_todos", wraps=perfil.cargar_todos) as leer:
            primero = self.servicio().perfil
            for _ in range(5):
                self.assertIs(self.servicio().perfil, primero)
        self.assertEqual(leer.call_count, 1)
        self.assertEqual([a.ruta for a in primero.arquetipos], ["proyectos/*/"])

    def test_si_cambia_su_archivo_se_lee_de_nuevo(self):
        antes = self.servicio().perfil
        self.tocar(self.perfil, PERFIL.replace("proyectos/*/", "obras/*/"))
        despues = self.servicio().perfil
        self.assertIsNot(despues, antes)
        self.assertEqual([a.ruta for a in despues.arquetipos], ["obras/*/"])

    def test_uno_que_no_estaba_tambien_cuenta(self):
        antes = self.servicio().perfil
        self.tocar(self.perfil.parent / "local.yaml", "nombre: otra\n")
        self.assertEqual(self.servicio().perfil.nombre, "otra")
        self.assertEqual(antes.nombre, "casa")

    def test_la_configuracion_no_se_lee_dos_veces_al_arrancar(self):
        from telar import aparte

        with mock.patch.object(aparte, "cargar_config", wraps=aparte.cargar_config) as leer:
            uno, dos = self.servicio(), self.servicio()
        self.assertIs(uno.config, dos.config)
        self.assertEqual(leer.call_count, 1)


class ElProyectoDeCadaTarea(_ConUnaRaiz):
    """El proyecto de cada tarea sale de las unidades del perfil, que se guardan un momento. Se guardaban por perfil y
    cada pedido traía el suyo: dos pedidos a la vez se borraban lo guardado y resolvían los globs del perfil tarea por
    tarea (27-dic-2026: 214 veces en tres listas a la vez, 26 s, contra una vez y 1 s de a una)."""

    def setUp(self):
        super().setUp()
        from telar.servicios import tipos

        self.tipos = tipos
        tipos._UNIDADES.clear()
        self.addCleanup(tipos._UNIDADES.clear)

    def test_dos_pedidos_intercalados_resuelven_una_vez(self):
        from telar import lectura
        from telar.cli import Contexto
        from telar.config import cargar

        uno, otro = Contexto(config=cargar(None)), Contexto(config=cargar(None))
        self.assertIsNot(uno.perfil, otro.perfil)
        with mock.patch.object(lectura, "indice", wraps=lectura.indice) as resolver:
            for i in range(20):
                ctx = (uno, otro)[i % 2]
                self.assertEqual(self.tipos._proyecto_de(ctx, "proyectos/faro/notas"), "proyectos/faro")
                self.assertEqual(self.tipos._proyecto_de(ctx, "otra/cosa"), "")
        self.assertEqual(resolver.call_count, 1)

    def test_otro_perfil_no_usa_lo_del_anterior(self):
        from telar.cli import Contexto
        from telar.config import cargar

        self.assertEqual(self.tipos._proyecto_de(Contexto(config=cargar(None)), "proyectos/faro"), "proyectos/faro")
        self.tocar(self.perfil, PERFIL.replace("proyectos/*/", "obras/*/"))
        (self.raiz / "obras" / "faro").mkdir(parents=True)
        (self.raiz / "obras" / "faro" / "README.md").write_text("# faro\n", encoding="utf-8")
        nuevo = Contexto(config=cargar(None))
        self.assertEqual(self.tipos._proyecto_de(nuevo, "proyectos/faro"), "")
        self.assertEqual(self.tipos._proyecto_de(nuevo, "obras/faro/x"), "obras/faro")

    def test_la_ruta_desde_la_raiz(self):
        from telar.config import cargar

        config = cargar(None)
        self.assertEqual(self.tipos._desde_la_raiz(config, self.raiz / "proyectos" / "faro"), "proyectos/faro")
        self.assertEqual(self.tipos._desde_la_raiz(config, self.raiz), ".")
        hermana = self.raiz.parent / (self.raiz.name + "-otra") / "x"
        self.assertEqual(self.tipos._desde_la_raiz(config, hermana), str(hermana))


class LaConversacionDeUnHilo(Prueba):
    """Sin su carpeta, la conversación de un hilo se busca en todas las carpetas de proyecto de Claude Code (en una
    máquina con años de uso, más de mil), y la foto la pide por cada hilo vivo cada vez: se busca una vez y se recuerda
    dónde estaba, mientras siga ahí."""

    def setUp(self):
        super().setUp()
        from telar import rutas

        self.rutas = rutas
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name).resolve()
        for i in range(30):
            (self.base / "projects" / f"-otra-{i}").mkdir(parents=True)
        self.addCleanup(rutas._HALLADAS.clear)
        antes = os.environ.get("CLAUDE_CONFIG_DIR")
        os.environ["CLAUDE_CONFIG_DIR"] = str(self.base)
        self.addCleanup(lambda: os.environ.pop("CLAUDE_CONFIG_DIR", None) if antes is None
                        else os.environ.__setitem__("CLAUDE_CONFIG_DIR", antes))

    def poner(self, carpeta: str, sid: str = "abc") -> Path:
        ruta = self.base / "projects" / carpeta / f"{sid}.jsonl"
        ruta.parent.mkdir(parents=True, exist_ok=True)
        ruta.write_text("{}\n", encoding="utf-8")
        return ruta

    def test_se_busca_una_vez(self):
        ruta = self.poner("-casa-faro")
        with mock.patch.object(Path, "glob", autospec=True, side_effect=Path.glob) as buscar:
            for _ in range(5):
                self.assertEqual(self.rutas.conversacion("abc"), ruta)
        self.assertEqual(buscar.call_count, 1)

    def test_si_ya_no_esta_ahi_se_busca_de_nuevo(self):
        vieja = self.poner("-casa-faro")
        self.assertEqual(self.rutas.conversacion("abc"), vieja)
        vieja.unlink()
        self.assertIsNone(self.rutas.conversacion("abc"))
        nueva = self.poner("-casa-norte")
        self.assertEqual(self.rutas.conversacion("abc"), nueva)

    def test_la_preferida_manda(self):
        self.poner("-casa-faro")
        suya = self.poner("-casa-norte")
        self.assertEqual(self.rutas.conversacion("abc"), self.rutas.conversacion("abc"))
        self.assertEqual(self.rutas.conversacion("abc", suya.parent), suya)


class LosHilosDeOtrasMaquinas(Prueba):
    """`ajenos.json` (lo que publican las otras máquinas de sus hilos) es el archivo más grande del estado, y cada lista
    de hilos lo pedía varias veces: se lee una vez mientras no cambia."""

    def setUp(self):
        super().setUp()
        from telar import estado

        self.estado_mod = estado
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.est = estado.Estado(Path(tmp.name))
        self.est.guardar_ajenos({"Faro": {"maquina": "laptop", "vinculo": "proyectos/faro", "etiquetas": ["a"]},
                                 "Roto": {"maquina": ""}})

    def test_se_lee_una_vez_mientras_no_cambia(self):
        with mock.patch.object(self.estado_mod.Estado, "_leer", autospec=True,
                               side_effect=self.estado_mod.Estado._leer) as leer:
            for _ in range(4):
                self.assertEqual(set(self.est.ajenos()), {"Faro"})
        self.assertEqual([c.args[1] for c in leer.call_args_list], ["ajenos"])

    def test_lo_que_uno_cambia_no_le_llega_al_siguiente(self):
        self.est.ajenos()["Faro"]["vinculo"] = "otra/cosa"
        self.assertEqual(self.est.ajenos()["Faro"]["vinculo"], "proyectos/faro")

    def test_lo_que_cambia_se_lee(self):
        self.assertEqual(self.est.ajenos()["Faro"]["maquina"], "laptop")
        self.est.guardar_ajenos({"Faro": {"maquina": "servidor"}, "Norte": {"maquina": "laptop"}})
        r = self.est.ajenos()
        self.assertEqual((r["Faro"]["maquina"], set(r)), ("servidor", {"Faro", "Norte"}))


class LasCasillasDeLosDocumentos(_ConUnaRaiz):
    """`telar hoy` junta las casillas de todos los documentos de unidad en cada pedido: cientos de documentos, casi
    ninguno cambiado desde el anterior. Las de uno se leen de nuevo solo si cambió, o si cambió con qué se lee."""

    def setUp(self):
        super().setUp()
        from dataclasses import replace

        from telar.cli import Contexto
        from telar.config import cargar
        from telar.ordenes import pendientes

        self.pendientes = pendientes
        self.addCleanup(pendientes._PENDIENTES.clear)
        self.tocar(self.perfil, PERFIL + "      pendientes: { tipo: casillas, encabezado: '^##\\s+Pendientes' }\n")
        self.ctx = Contexto(config=cargar(None))
        self.arquetipo = self.ctx.perfil.arquetipos[0]
        self.otro = replace(self.arquetipo)
        self.doc = self.raiz / "proyectos" / "faro" / "README.md"
        self.doc.write_text("# faro\n\n## Pendientes\n\n- [ ] Pintar la torre\n", encoding="utf-8")

    def casillas(self, arquetipo=None) -> list[str]:
        return [p.texto for p in self.pendientes._pendientes_de(self.ctx.config, self.doc, arquetipo or self.arquetipo,
                                                               _comun.fuente_ficha(self.ctx.config))]

    def test_un_documento_que_no_cambia_se_lee_una_vez(self):
        with mock.patch.object(_comun, "leer_ficha", wraps=_comun.leer_ficha) as leer:
            for _ in range(4):
                self.assertEqual(self.casillas(), ["Pintar la torre"])
        self.assertEqual(leer.call_count, 1)

    def test_el_que_cambia_y_otro_arquetipo_se_leen_de_nuevo(self):
        self.assertEqual(self.casillas(), ["Pintar la torre"])
        self.tocar(self.doc, "# faro\n\n## Pendientes\n\n- [ ] Pintar la torre\n- [ ] Comprar pintura\n")
        self.assertEqual(self.casillas(), ["Pintar la torre", "Comprar pintura"])
        with mock.patch.object(_comun, "leer_ficha", wraps=_comun.leer_ficha) as leer:
            self.casillas(self.otro)
        self.assertEqual(leer.call_count, 1)
