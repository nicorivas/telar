"""Las tareas que viven junto a lo suyo (telar.tareas_de_carpeta): un repositorio que las declara, adentro de la raíz de
telar, que tiene las suyas en su carpeta única. Dos repositorios de git de juguete."""

from __future__ import annotations

import contextlib
import datetime as dt
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_ordenes import Orden  # noqa: E402

from telar import objetos, tareas_de_carpeta as mod  # noqa: E402
from telar.decisiones import acciones, vista  # noqa: E402
from telar.servicios import ErrorDeServicio, indice_tareas, mensajes, tareas as fichas, validar_tareas  # noqa: E402
from telar.servicios import tipos as st  # noqa: E402

try:
    from fastapi.testclient import TestClient

    from telar import api
except ImportError:  # sin el extra «serve»
    api = None

SUBIR = st.subir  # el de verdad: `Dos` pone un doble
PERFIL = '''version: 1
nombre: {nombre}
arquetipos:
  proyecto:
    ruta: "{ruta}"
    documento: README.md
    secciones:
      titulo: {{ tipo: linea, encabezado: '^#\\s+(.+)$' }}
      pendientes: {{ tipo: casillas, encabezado: '^##\\s+Pendientes' }}
'''
FARO = """---
prefijo_tareas: far
responsable: Leo Ruiz
---
# Faro

Un faro que se reforma.

## Pendientes

- [ ] @Ana Pérez: medir el alcance @deadline(2026-10-10) <!-- id: c-1a2b3c -->
- [ ] Pedir el plano al municipio. Lo tiene la oficina de obras, que atiende los martes; hay que llevar la carta \
firmada y el [acta](reuniones/acta.md) @owner(Leo Ruiz)
  - el teléfono está en [la ficha](#ficha)
- [x] Cambiar la lámpara: quedó el 3-oct, con la factura 118 @owner(Leo Ruiz)

## Estado

En obra.
"""
UNA = """---
titulo: Pintar la torre: dos manos
estado: activa
quien_la_tiene: agente
cierra_cuando: hay una foto de la torre pintada en la carpeta
dueno: Faro
sobre: proyectos/faro
creada: 2026-10-01
prioridad: 1
color: blanco
---
La pintura está comprada.

## Conexiones
- `informa` [El acta](../reuniones/acta.md) · ahí se acordó el color

## Historia
- 2026-10-01 [creada] del acta
"""


def git(donde: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(donde), *args], check=True, capture_output=True, text=True).stdout


class Dos(Orden):
    """`casa` (la raíz, con la carpeta única y las decisiones) y `casa/obras` (el que declara sus tareas)."""

    declara = "version: 1\ncarpetas: [\"**/tareas\"]\nfuera: [archivo/tareas]\n"
    tipos = True

    def setUp(self):
        super().setUp()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.casa = Path(tmp.name).resolve() / "casa"
        self.obras = self.casa / "obras"
        self.faro = self.obras / "proyectos" / "faro"
        self.estado = self.casa.parent / "estado"
        self.escribir({
            "casa/.telar/preguntas.yaml": "version: 1\ncarpetas: [preguntas]\nresponde: ana\n",
            "casa/.telar/perfil.yaml": PERFIL.format(nombre="casa", ruta="obras/proyectos/*/"),
            "casa/.gitignore": "obras/\n", "casa/docs/borrador.md": "# Borrador\n", "casa/preguntas/README.md": "# Preguntas\n",
            "casa/tareas/T7.md": "---\ntitulo: Comprar pan\nestado: activa\n---\n",
            "casa/obras/.telar/tareas.yaml": self.declara,
            "casa/obras/proyectos/faro/README.md": FARO, "casa/obras/proyectos/faro/reuniones/acta.md": "# Acta\n",
            "casa/obras/proyectos/faro/tareas/far-3f9a.md": UNA,
            "casa/obras/archivo/tareas/far-0000.md": UNA, "casa/obras/node_modules/x/tareas/far-0001.md": UNA,
            "casa/obras/proyectos/molino/README.md": "# Molino\n"})
        for repo in (self.casa, self.obras):
            git(repo, "init", "-q", "-b", "main")
            git(repo, "add", "-A")
            git(repo, "-c", "user.name=ana", "-c", "user.email=ana@ejemplo.invalid", "commit", "-qm", "inicio",
                "--date", "2026-10-05T10:00:00")
        config = self.casa.parent / "config.toml"
        unica = f'[tipos.tarea]\ncarpeta = "{self.casa / "tareas"}"\n[proveedores.tareas]\ntipo = "tipo"\ncarpeta = "{self.casa / "tareas"}"\n'
        config.write_text(f'raiz = "{self.casa}"\nestado = "{self.estado}"\n[repos.obras]\nruta = "obras"\n'
                          '[mundos.trabajo]\nrutas = ["obras"]\n[mundos.casa]\nrutas = ["docs"]\n' + (unica if self.tipos else ""))
        os.environ.update(TELAR_CONFIG=str(config), TELAR_PERSONA="ana", TELAR_RAIZ=str(self.casa), TELAR_ESTADO=str(self.estado))
        from telar.cli import Contexto
        from telar.config import cargar

        self.ctx = Contexto(config=cargar(None))
        self.enviados: list = []
        mod._recorridos.clear()
        st._UNIDADES.clear()
        self.addCleanup(setattr, objetos.Tarea, "_reciente", {})
        self.subidas: list = []
        # Faro, el dueño de las de juguete, es un hilo: un agente, y no una persona del equipo
        for parche in (mock.patch.object(st, "subir", side_effect=lambda *a, **k: self.subidas.append((a, k))),
                       mock.patch.object(mensajes, "enviar", side_effect=self._enviar),
                       mock.patch.object(acciones, "subir", return_value={"estado": "commiteado"}),
                       mock.patch.object(st, "es_agente", side_effect=lambda ctx, n: n.strip() == "Faro")):
            parche.start()
            self.addCleanup(parche.stop)

    def _enviar(self, ctx, a, texto, *, modo="", **k):
        self.enviados.append((a, texto, modo))
        return SimpleNamespace(estado="enviado")

    def escribir(self, archivos: dict[str, str]) -> None:
        for ruta, texto in archivos.items():
            p = self.casa.parent / ruta
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(texto, encoding="utf-8")

    @contextlib.contextmanager
    def codigo(self, codigo: int, dice: str = ""):
        with self.assertRaises(ErrorDeServicio) as e:
            yield
        self.assertEqual(e.exception.codigo, codigo, str(e.exception))
        self.assertIn(dice, str(e.exception))

    def ids(self, **filtros) -> list[str]:
        r = st.lista(self.ctx, **filtros)
        self.assertEqual(r.fallas, {})
        return [t.id for t in r.tareas]

    def leeme(self) -> str:
        return (self.faro / "README.md").read_text(encoding="utf-8")

    def archivo(self, id: str) -> str:
        return (self.faro / "tareas" / f"{id}.md").read_text(encoding="utf-8")


class Leer(Dos):
    def test_una_lista_mira_una_vez_por_repositorio_y_por_carpeta(self):
        """Lo que no cambia de una tarea a otra (quién es cada dueño en su repositorio, las unidades del perfil, el
        proyecto de una carpeta) se mira una vez por lista, no una vez por tarea."""
        from telar import lectura

        self.escribir({f"casa/obras/proyectos/faro/tareas/far-{i:04x}.md": UNA for i in range(10, 40)})
        with mock.patch.object(st, "quien_es", wraps=st.quien_es) as quien, \
                mock.patch.object(st, "_proyecto_de", wraps=st._proyecto_de) as proyecto, \
                mock.patch.object(lectura, "indice", wraps=lectura.indice) as resolver:
            tareas, fallas = st.lista_de_carpetas(self.ctx)
        self.assertEqual(fallas, {})
        self.assertEqual(len(tareas), 31)
        self.assertEqual({t.proyecto for t in tareas}, {"obras/proyectos/faro"})
        self.assertEqual((quien.call_count, proyecto.call_count, resolver.call_count), (1, 1, 1))

    def test_se_suman_a_las_de_la_carpeta_unica(self):
        self.assertEqual(self.ids(), ["T7", "far-3f9a"])
        t = st.obtener(self.ctx, "far-3f9a")
        self.assertEqual((t.titulo, t.quien_la_tiene, t.dueno, t.sobre), ("Pintar la torre: dos manos", "agente", "Faro", ["proyectos/faro"]))
        # de qué proyecto es y su mundo se deducen de dónde está, como los dice telar: desde su raíz
        self.assertEqual((t.proyecto, t.mundo, t.repo), ("obras/proyectos/faro", "trabajo", "obras"))
        self.assertEqual((t.archivo, t.direccion, t.fuera_de_formato), ("obras/proyectos/faro/tareas/far-3f9a.md", "tarea:far-3f9a", ""))
        self.assertEqual(self.ids(proyecto="obras/proyectos/faro"), ["far-3f9a"])
        self.assertEqual(self.ids(mundos=("trabajo",)), ["far-3f9a"])

    def test_la_de_antes_sigue_igual(self):
        t = st.obtener(self.ctx, "T7")
        self.assertEqual((t.quien_la_tiene, t.sobre, t.fuera_de_formato, t.repo, t.aviso), ("", [], "", "", ""))
        st.aplicar(self.ctx, "T7", "asignar", {"persona": "Leo"})
        texto = (self.casa / "tareas" / "T7.md").read_text()
        self.assertIn("dueño: Leo", texto)
        self.assertNotIn("quien_la_tiene", texto)

    def test_sin_declaracion_un_tareas_es_una_carpeta_cualquiera(self):
        (self.obras / ".telar" / "tareas.yaml").unlink()
        self.assertEqual(self.ids(), ["T7"])
        with self.codigo(404):
            st.obtener(self.ctx, "far-3f9a")

    def test_una_que_no_se_lee_se_dice_y_las_demas_salen(self):
        self.escribir({"casa/obras/proyectos/faro/tareas/far-0bad.md": "# Notas sueltas\n",
                       "casa/obras/proyectos/faro/tareas/notas.md": UNA, "casa/obras/proyectos/faro/tareas/T672.md": UNA,
                       "casa/obras/proyectos/faro/tareas/README.md": "# Las tareas del faro\n"})
        r = st.lista(self.ctx)
        self.assertEqual([t.id for t in r.tareas], ["T7", "far-3f9a"])
        donde = "obras/proyectos/faro/tareas/"
        self.assertIn("no empieza con el encabezado", r.fallas[donde + "far-0bad.md"])
        # solo se lee lo que se llama como una tarea: un T### es de la carpeta única, y no se lee aquí
        self.assertIn("no se llama como una tarea", r.fallas[donde + "notas.md"])
        self.assertIn("guarda el viejo en `antes`", r.fallas[donde + "T672.md"])
        self.assertNotIn(donde + "README.md", r.fallas)
        with self.codigo(404):
            st.obtener(self.ctx, "T672")
        hallazgos = {h.archivo: h.comprobacion for h in validar_tareas.validar(self.ctx, "obras").hallazgos}
        self.assertEqual((hallazgos[donde + "T672.md"], hallazgos[donde + "notas.md"]), (1, 1))

    def test_el_mismo_id_en_dos_carpetas_no_se_adivina(self):
        self.escribir({"casa/obras/proyectos/molino/tareas/far-3f9a.md": UNA})
        mod._recorridos.clear()
        (self.estado / "tareas" / "carpetas.json").unlink(missing_ok=True)
        self.assertIn("hay dos tareas con ese id", st.lista(self.ctx).fallas["far-3f9a"])
        with self.codigo(409, "proyectos/molino/tareas/far-3f9a.md"):
            st.aplicar(self.ctx, "far-3f9a", "completar", {})

    def test_lo_que_dice_la_declaracion_y_no_sirve_se_dice(self):
        for declara, dice in (("carpetas: [proyectos/*]\n", "termina en un comodín"), ("carpetas: [/x/tareas]\n", "no es una ruta"),
                              ("carpetas: [../x/tareas]\n", "no es una ruta"), ("version: 1\n", "no dice `carpetas`")):
            with self.subTest(declara):
                (self.obras / ".telar" / "tareas.yaml").write_text(declara)
                self.assertIn(dice, " ".join(mod.lugares(self.ctx.config)[1]))
                self.assertTrue(any(dice in f"{k}: {v}" for k, v in st.lista(self.ctx).fallas.items()))

    def test_la_lista_de_otra_maquina_no_las_trae(self):
        from telar import pedidos

        with mock.patch("builtins.print") as dice:
            pedidos.tipo(["tarea", "lista", "--json"], self.ctx)
        self.assertNotIn("far-3f9a", str(dice.call_args_list))

    def test_salen_en_el_dia_y_su_ficha_es_la_misma(self):
        from telar.servicios.hoy import hoy

        filas = {f.id: f.model_dump() for f in hoy(self.ctx).pendientes if f.model_dump().get("proveedor")}
        self.assertEqual(set(filas), {"T7", "far-3f9a"})
        f = filas["far-3f9a"]
        self.assertEqual((f["proveedor"], f["direccion"], f["proyecto"], f["mundo"], f["ficha"]),
                         ("tareas", "tarea:far-3f9a", "obras/proyectos/faro", "trabajo", True))
        p = fichas.ficha(self.ctx, "far-3f9a")
        self.assertEqual(p.direccion, "tarea:far-3f9a")
        roles = {a.get("rol") for a in p.acciones}
        self.assertTrue({"hecha", "dueno", "fecha"} <= roles)
        self.assertNotIn("mundo", roles)  # sale de su carpeta
        self.assertIn("mundo", {a.get("rol") for a in fichas.ficha(self.ctx, "T7").acciones})
        fichas.accion(self.ctx, "far-3f9a", rol="hecha")
        self.assertEqual(st.obtener(self.ctx, "far-3f9a").estado, "hecha")

    def test_vence_en_las_fechas_y_se_encuentra(self):
        from telar.servicios import buscar, fechas

        st.aplicar(self.ctx, "far-3f9a", "reagendar", {"fecha": "2026-12-30"})
        leidas = fechas._de_tareas(self.ctx, {"obras/proyectos/faro"}, [])
        self.assertEqual([(f.id, f.proyecto, f.editable) for f in leidas.fechas], [("tareas:far-3f9a", "obras/proyectos/faro", ("inicio",))])
        self.assertIn("far-3f9a", [h.id for h, _ in buscar._tareas(self.ctx)])
        # moverla en el tiempo escribe su archivo
        nueva = fechas.escribir(self.ctx, "tareas:far-3f9a", inicio=dt.date(2027, 1, 8))
        self.assertEqual((nueva.model_dump()["id"], st.obtener(self.ctx, "far-3f9a").vence), ("tareas:far-3f9a", "2027-01-08"))

    def test_un_objeto_mas_de_la_coleccion(self):
        o = objetos.ver(self.ctx, "tarea:far-3f9a")
        self.assertEqual((o.campos["lugar"], o.campos["cierra_cuando"][:12], o.campos["archivo"]),
                         ("archivo", "hay una foto", "obras/proyectos/faro/tareas/far-3f9a.md"))
        # los parámetros que pone telar no se ofrecen
        self.assertEqual({a.nombre: a.params for a in o.acciones}["asignar"], {"persona": ""})
        self.assertNotIn("dueno", {a.nombre: a.params for a in o.acciones}["pasar"])
        # lo que no calza se dice en ella, y se puede pedir solo eso; pedirlo sin decir de cuáles sigue siendo de las casillas
        self.escribir({"casa/obras/proyectos/faro/tareas/far-3f9a.md": UNA.replace("estado: activa", "estado: espera\nespera: Leo")})
        self.assertIn("la tiene un agente, y está «espera»", objetos.ver(self.ctx, "tarea:far-3f9a").campos["fuera_de_formato"])
        r = objetos.listar(self.ctx, "tarea", lugar="archivo", fuera_de_formato=True)
        self.assertEqual([x.id for x in r.objetos], ["far-3f9a"])
        self.assertIn("far-3f9a", [x.id for x in objetos.listar(self.ctx, "tarea").objetos])
        self.assertEqual({x.campos["lugar"] for x in objetos.listar(self.ctx, "tarea", fuera_de_formato=True).objetos} - {"casilla"}, set())


@unittest.skipIf(api is None, "sin el extra «serve»")
class PorLaApi(Dos):
    """Lo mismo que pide la página: la lista, el día, una entera, y una acción con la versión que se leyó."""

    def test_la_lista_el_dia_y_una_accion(self):
        c = TestClient(api.app)
        lista = c.get("/objetos/tarea:", params={"lugar": "archivo"}).json()
        self.assertEqual((sorted(o["id"] for o in lista["objetos"]), lista["fallas"]), (["T7", "far-3f9a"], []))
        self.assertIn("tarea:far-3f9a", [f.get("direccion") for f in c.get("/hoy").json()["pendientes"]])
        una = c.get("/objetos/tarea:far-3f9a").json()
        self.assertEqual((una["campos"]["quien_la_tiene"], una["campos"]["proyecto"]), ("agente", "obras/proyectos/faro"))
        ruta = "/objetos/tarea:far-3f9a/acciones/reagendar"
        self.assertEqual(c.post(ruta, json={"params": {"fecha": "2026-12-30"}, "version": "vieja"}).status_code, 409)
        r = c.post(ruta, json={"params": {"fecha": "2026-12-30"}, "version": una["version"]})
        self.assertEqual((r.status_code, r.json()["objeto"]["campos"]["vence"]), (200, "2026-12-30"))
        r = c.post("/objetos/tarea:c-1a2b3c/acciones/a_archivo", json={"params": {}})
        self.assertEqual((r.status_code, r.json()["objeto"]["titulo"]), (200, "medir el alcance"))
        r = c.post("/objetos/tarea:/acciones/crear", json={"params": {"titulo": "Barrer", "dueno": "Leo", "sobre": "obras/proyectos/faro"}})
        self.assertRegex(r.json()["objeto"]["direccion"], r"^tarea:far-[0-9a-f]{4}$")


class SinCarpetaUnica(Dos):
    """Una máquina que no declara `[tipos.tarea]` ni proveedor: las del repositorio bastan."""

    tipos = False

    def test_se_leen_se_cambian_y_salen_en_el_dia(self):
        from telar.servicios.hoy import hoy

        self.assertEqual(self.ids(), ["far-3f9a"])
        self.assertIn("tarea:far-3f9a", [f.model_dump().get("direccion") for f in hoy(self.ctx).pendientes])
        self.assertIn("far-3f9a", [o.id for o in objetos.listar(self.ctx, "tarea").objetos])
        from telar.servicios import fechas

        fechas.escribir(self.ctx, "tareas:far-3f9a", inicio=dt.date(2027, 1, 8))
        self.assertEqual(st.obtener(self.ctx, "far-3f9a").vence, "2027-01-08")
        self.assertEqual(st.aplicar(self.ctx, "far-3f9a", "completar").estado, "hecha")

    def test_crear_dice_por_que_no_hay_donde(self):
        with self.codigo(404, "di de qué trata"):
            st.crear(self.ctx, {"titulo": "Barrer", "dueno": "Leo"})
        with self.codigo(422, "prefijo"):
            st.crear(self.ctx, {"titulo": "Barrer", "dueno": "Leo", "sobre": "obras/proyectos/molino"})
        self.assertTrue(st.crear(self.ctx, {"titulo": "Barrer", "dueno": "Leo", "sobre": "obras/proyectos/faro"}).id.startswith("far-"))


class Escribir(Dos):
    def test_cerrar_no_la_mueve_y_la_saca_del_indice(self):
        st.aplicar(self.ctx, "far-3f9a", "editar", {"prioridad": "P0"})
        linea = "- [Pintar la torre: dos manos](tareas/far-3f9a.md) · Faro"
        self.assertIn(linea + "\n", self.leeme())  # no estaba en el índice: al tocarla, entra
        st.aplicar(self.ctx, "far-3f9a", "reagendar", {"fecha": "2026-12-30"})
        self.assertIn(linea + " · vence 2026-12-30\n", self.leeme())
        t = st.aplicar(self.ctx, "far-3f9a", "completar", {"nota": "la foto está en fotos/"})
        self.assertEqual((t.estado, t.quien_la_tiene, t.archivo), ("hecha", "", "obras/proyectos/faro/tareas/far-3f9a.md"))
        texto = self.archivo("far-3f9a")
        self.assertNotIn("quien_la_tiene", texto)
        self.assertIn("color: blanco\n", texto)  # una clave que no conoce se queda
        self.assertIn("[cierre] hecha: la foto está en fotos/", texto)
        self.assertNotIn("far-3f9a", self.leeme())
        self.assertEqual(self.leeme(), FARO)  # y el resto del documento, byte a byte
        # cada una, un commit del archivo y del índice; el repositorio de otros no se sube solo
        (args, k) = self.subidas[-1]
        self.assertEqual((args, k), ((self.faro / "tareas" / "far-3f9a.md", "tareas: far-3f9a completar"),
                                     {"mas": (self.faro / "README.md",), "local": True}))
        st.aplicar(self.ctx, "far-3f9a", "reabrir")
        self.assertIn(linea, self.leeme())
        self.assertEqual(st.obtener(self.ctx, "far-3f9a").quien_la_tiene, "agente")

    def test_una_linea_del_indice_que_alguien_escribio_se_deja(self):
        propia = "- [La torre](tareas/far-3f9a.md): ojo con el viento"
        self.escribir({"casa/obras/proyectos/faro/README.md": FARO.replace("## Pendientes\n\n", f"## Pendientes\n\n{propia}\n")})
        st.aplicar(self.ctx, "far-3f9a", "reagendar", {"fecha": "2026-12-30"})
        self.assertIn(propia + "\n", self.leeme())
        self.assertEqual(self.leeme().count("far-3f9a"), 1)

    def test_sin_indice_no_se_inventa_y_se_dice(self):
        self.escribir({"casa/obras/proyectos/faro/README.md": "# Faro\n"})
        self.assertIn("no tiene la sección «Pendientes»", st.aplicar(self.ctx, "far-3f9a", "anotar", {"texto": "x"}).aviso)
        self.assertEqual(self.leeme(), "# Faro\n")
        (self.faro / "README.md").unlink()
        self.assertIn("no tiene README.md", st.aplicar(self.ctx, "far-3f9a", "anotar", {"texto": "y"}).aviso)

    def test_quien_la_tiene_sigue_a_lo_que_pasa(self):
        def hacer(accion, **params):
            t = st.aplicar(self.ctx, "far-3f9a", accion, params)
            self.assertEqual(t.fuera_de_formato, "", (accion, params))
            return (t.estado, t.quien_la_tiene, t.dueno)

        self.assertEqual(hacer("esperar", quien="Leo"), ("espera", "tercero", "Faro"))
        self.assertEqual(hacer("esperar", quien="tarea:T7"), ("espera", "nadie", "Faro"))
        self.assertEqual(hacer("esperar", quien=""), ("activa", "agente", "Faro"))
        self.assertEqual(hacer("algun_dia"), ("algun-dia", "nadie", "Faro"))
        self.assertEqual(hacer("reabrir"), ("activa", "agente", "Faro"))
        # a la persona, con lo que lo impide: el dueño es ella, por su nombre
        self.assertEqual(hacer("pasar", impedimento="firma", detalle="la carta al municipio"), ("activa", "persona", "ana"))
        self.assertEqual(st.obtener(self.ctx, "far-3f9a").impedimento, "firma · la carta al municipio")
        with mock.patch.object(st, "es_agente", side_effect=lambda ctx, n: n == "Faro"):
            self.assertEqual(hacer("asignar", persona="Faro"), ("activa", "agente", "Faro"))
            # el trabajo propio de una persona del equipo: la tiene ella, sin impedimento
            self.assertEqual(hacer("asignar", persona="Leo Ruiz"), ("activa", "persona", "Leo Ruiz"))
            # a la persona de la instalación no: a ella se le pasa con lo que lo impide, o con una decisión
            t = st.aplicar(self.ctx, "far-3f9a", "asignar", {"persona": "ana"})
        self.assertEqual((t.quien_la_tiene, "impedimento" in t.fuera_de_formato), ("persona", True))
        with self.codigo(409, "esperar, algun_dia, reabrir"):
            st.aplicar(self.ctx, "far-3f9a", "editar", {"quien_la_tiene": "tercero"})
        self.assertEqual(hacer("editar", quien_la_tiene="agente")[1], "agente")

    def test_lo_que_sale_de_su_carpeta_no_se_edita(self):
        for params in ({"proyecto": "docs"}, {"mundo": "casa"}, {"sobre": "proyectos/molino"}, {"sobre": "pmo:98"}):
            with self.subTest(params), self.codigo(409):
                st.aplicar(self.ctx, "far-3f9a", "editar", params)
        t = st.aplicar(self.ctx, "far-3f9a", "editar", {"sobre": ["proyectos/faro/reuniones/../README.md", "https://ejemplo.invalid/a,b"]})
        self.assertEqual(t.sobre[1], "https://ejemplo.invalid/a%2Cb")

    def test_borrar_la_saca_del_indice(self):
        st.aplicar(self.ctx, "far-3f9a", "anotar", {"texto": "x"})
        st.borrar(self.ctx, "far-3f9a")
        self.assertFalse((self.faro / "tareas" / "far-3f9a.md").exists())
        self.assertEqual(self.leeme(), FARO)

    def test_la_version_y_un_final_de_linea_de_windows(self):
        (self.faro / "tareas" / "far-3f9a.md").write_bytes(UNA.replace("\n", "\r\n").encode())
        (self.faro / "README.md").write_bytes(FARO.replace("\n", "\r\n").encode())
        v = st.obtener(self.ctx, "far-3f9a").version
        st.aplicar(self.ctx, "far-3f9a", "anotar", {"texto": "x"}, version=v)
        self.assertNotIn(b"\n", (self.faro / "README.md").read_bytes().replace(b"\r\n", b""))
        self.assertNotIn(b"\n", (self.faro / "tareas" / "far-3f9a.md").read_bytes().replace(b"\r\n", b""))
        with self.codigo(409):
            st.aplicar(self.ctx, "far-3f9a", "completar", {}, version=v)

    def test_unir_una_de_cada_lado(self):
        st.unir(self.ctx, "far-3f9a", "T7")
        self.assertIn("[T7](tarea:T7)", self.archivo("far-3f9a"))
        self.assertNotIn("proyecto:", self.archivo("far-3f9a"))
        self.assertEqual(st.obtener(self.ctx, "T7").estado, "descartada")

    def test_el_commit_de_verdad_lleva_los_dos_archivos_y_no_sube(self):
        corridas, abrir = [], subprocess.Popen
        with mock.patch.object(st, "subir", SUBIR), \
                mock.patch.object(subprocess, "Popen", side_effect=lambda argv, *a, **k: corridas.append(argv) if "telar" in argv else abrir(argv, *a, **k)):
            st.aplicar(self.ctx, "far-3f9a", "anotar", {"texto": "x"})
        (argv,) = corridas
        self.assertIn("--local", argv)
        subprocess.run(argv, check=True, capture_output=True, env={**os.environ, "PYTHONPATH": str(Path(mod.__file__).parents[1])})
        self.assertEqual(sorted(git(self.obras, "show", "--name-only", "--format=", "HEAD").split()),
                         ["proyectos/faro/README.md", "proyectos/faro/tareas/far-3f9a.md"])
        self.assertEqual(git(self.obras, "status", "--porcelain"), "")


class Crear(Dos):
    def test_nace_junto_a_lo_que_trata_con_el_prefijo_de_su_carpeta(self):
        t = st.crear(self.ctx, {"titulo": "Llamar al electricista", "cierra_cuando": "dio una fecha", "espera": "Leo Ruiz",
                                "sobre": ["obras/proyectos/faro/reuniones/acta.md", "pmo:98"]})
        self.assertRegex(t.id, r"^far-[0-9a-f]{4}$")
        # la carpeta del archivo que nombra: `reuniones`, que hereda el prefijo del faro
        self.assertEqual(t.archivo, f"obras/proyectos/faro/reuniones/tareas/{t.id}.md")
        self.assertEqual((t.proyecto, t.mundo, t.estado, t.quien_la_tiene, t.espera), ("obras/proyectos/faro", "trabajo", "espera", "tercero", "Leo Ruiz"))
        texto = (self.casa / t.archivo).read_text()
        self.assertEqual(texto.split("---")[1].strip().splitlines(), [
            "titulo: Llamar al electricista", "estado: espera", "quien_la_tiene: tercero", "cierra_cuando: dio una fecha",
            "espera: Leo Ruiz", "sobre: proyectos/faro/reuniones/acta.md, pmo:98", f"creada: {t.creada}", "prioridad: 2"])
        self.assertIn(t.id, self.ids())  # al tiro, aunque la carpeta no existía

    def test_por_su_proyecto_como_siempre_y_con_su_linea_en_el_indice(self):
        ids, real = iter(["75ce", "2a34", "ffff"]), mod.secrets.token_hex
        azar = mock.patch.object(mod.secrets, "token_hex", side_effect=lambda n=None: next(ids) if n == 2 else real(n))
        azar.start()
        self.addCleanup(azar.stop)
        t = st.crear(self.ctx, {"titulo": "Barrer [la] torre", "dueno": "Leo", "proyecto": "obras/proyectos/faro", "vence": "2026-12-30"})
        self.assertEqual((t.sobre, t.proyecto), (["proyectos/faro"], "obras/proyectos/faro"))
        self.assertNotIn("proyecto:", self.archivo(t.id))
        lineas = self.leeme().splitlines()
        self.assertEqual(lineas[lineas.index("## Pendientes") + 1:][:4], ["", f"- [Barrer (la) torre](tareas/{t.id}.md) · Leo · vence 2026-12-30",
                                                                         "", lineas[lineas.index("## Pendientes") + 4]])
        # las que siguen, en su lugar por id: antes de la primera con un id mayor, o al final
        st.crear(self.ctx, {"titulo": "Otra", "dueno": "Leo", "sobre": "obras/proyectos/faro"})
        st.crear(self.ctx, {"titulo": "Última", "dueno": "Leo", "sobre": "obras/proyectos/faro"})
        self.assertIn("## Pendientes\n\n- [Otra](tareas/far-2a34.md) · Leo\n- [Barrer (la) torre](tareas/far-75ce.md) · Leo · vence "
                      "2026-12-30\n- [Última](tareas/far-ffff.md) · Leo\n\n", self.leeme())

    def test_un_id_no_se_repite_ni_con_las_cerradas_ni_con_otra_carpeta(self):
        st.aplicar(self.ctx, "far-3f9a", "completar")
        with mock.patch.object(mod.secrets, "token_hex", side_effect=["3f9a", "3f9a", "00ff"]):
            t = st.crear(self.ctx, {"titulo": "x", "dueno": "Leo", "sobre": "obras/proyectos/faro/reuniones"})
        self.assertEqual(t.id, "far-00ff")

    def test_a_la_unica_y_por_que(self):
        for params, dice in (({}, ""), ({"sobre": "docs/borrador.md"}, "no declara dónde van sus tareas"),
                             ({"sobre": "obras/proyectos/molino"}, "prefijo_tareas"), ({"proyecto": "obras/no-esta"}, "no encuentro"),
                             ({"sobre": "https://ejemplo.invalid"}, "")):
            with self.subTest(params):
                t = st.crear(self.ctx, {"titulo": "Barrer", "dueno": "Leo", **params})
                self.assertRegex(t.id, r"^T\d+$")
                self.assertIn(dice, t.aviso) if dice else self.assertEqual(t.aviso, "")
        # ahí `sobre` es una referencia: el proyecto se deduce de él, y el archivo no se muda
        t = st.crear(self.ctx, {"titulo": "Barrer", "dueno": "Leo", "sobre": "obras/proyectos/molino"})
        self.assertEqual((st.obtener(self.ctx, t.id).proyecto, t.mundo), ("obras/proyectos/molino", "trabajo"))
        st.aplicar(self.ctx, t.id, "editar", {"sobre": "obras/proyectos/faro"})
        self.assertEqual(st.obtener(self.ctx, t.id).proyecto, "obras/proyectos/faro")
        self.assertTrue((self.casa / "tareas" / f"{t.id}.md").exists())

    def test_la_raiz_del_repositorio_que_se_nombra(self):
        with self.codigo(422, "obras"):
            st.crear(self.ctx, {"titulo": "x", "dueno": "Leo", "repo": "otro"})
        self.escribir({"casa/obras/README.md": "---\nprefijo_tareas: obr\n---\n# Obras\n\n## Pendientes\n"})
        t = st.crear(self.ctx, {"titulo": "Barrer", "dueno": "Leo", "repo": "obras", "sobre": "pmo:98"})
        self.assertEqual((t.archivo, t.proyecto), (f"obras/tareas/{t.id}.md", ""))
        self.assertTrue((self.obras / "README.md").read_text().endswith(f"## Pendientes\n\n- [Barrer](tareas/{t.id}.md) · Leo\n"))
        # y ahora el molino hereda ese prefijo, el más cercano hacia arriba
        self.assertTrue(st.crear(self.ctx, {"titulo": "x", "dueno": "Leo", "sobre": "obras/proyectos/molino"}).id.startswith("obr-"))

    def test_un_prefijo_que_no_sirve(self):
        for malo in ("FAR", "f", "faros1", "faroles"):
            self.escribir({"casa/obras/proyectos/faro/README.md": FARO.replace("prefijo_tareas: far", f"prefijo_tareas: {malo}")})
            with self.subTest(malo), self.codigo(422, "de 2 a 5 letras"):
                st.crear(self.ctx, {"titulo": "x", "dueno": "Leo", "sobre": "obras/proyectos/faro"})

    def test_con_impedimento_la_tiene_la_persona(self):
        t = st.crear(self.ctx, {"titulo": "Firmar", "impedimento": "firma · la carta", "sobre": "obras/proyectos/faro"})
        self.assertEqual((t.quien_la_tiene, t.dueno, "dueno" in t.fuera_de_formato), ("persona", "", True))
        t = st.crear(self.ctx, {"titulo": "Firmar", "impedimento": "firma · la carta", "quien_la_tiene": "persona", "dueno": "ana",
                                "sobre": "obras/proyectos/faro"})
        self.assertEqual((t.quien_la_tiene, t.dueno, t.fuera_de_formato), ("persona", "ana", ""))
        with self.codigo(422):
            st.crear(self.ctx, {"titulo": "x", "dueno": "Leo", "quien_la_tiene": "todos", "sobre": "obras/proyectos/faro"})


class DondeHayTareas(Dos):
    def test_no_se_recorre_el_repositorio_en_cada_lectura(self):
        with mock.patch.object(mod, "_recorrer", side_effect=mod._recorrer) as recorre:
            for _ in range(3):
                self.assertEqual([x.relativa for x in mod.lugares(self.ctx.config)[0]], ["proyectos/faro"])
            self.assertEqual(recorre.call_count, 1)
            mod._recorridos.clear()  # otro proceso: lo lee del estado
            mod.lugares(self.ctx.config)
            self.assertEqual(recorre.call_count, 1)
            # una que llega por git: cambia el índice
            self.escribir({"casa/obras/proyectos/molino/tareas/mol-0001.md": UNA})
            git(self.obras, "add", "-A")
            self.assertEqual(len(mod.lugares(self.ctx.config)[0]), 1)  # recién mirado
            with mock.patch.object(mod, "MINIMO", 0):
                self.assertEqual([x.relativa for x in mod.lugares(self.ctx.config)[0]], ["proyectos/faro", "proyectos/molino"])
            self.assertEqual(recorre.call_count, 2)

    def test_un_glob_sin_dos_asteriscos_no_recorre_nada(self):
        (self.obras / ".telar" / "tareas.yaml").write_text("carpetas: [proyectos/*/tareas, tareas]\n")
        with mock.patch.object(mod, "_recorrer") as recorre:
            self.assertEqual([x.relativa for x in mod.lugares(self.ctx.config)[0]], ["proyectos/faro"])
            self.escribir({"casa/obras/tareas/far-0002.md": UNA})
            self.assertEqual([x.relativa for x in mod.lugares(self.ctx.config)[0]], ["proyectos/faro", ""])
        recorre.assert_not_called()

    def test_la_carpeta_unica_nunca_es_una_de_estas(self):
        self.escribir({"casa/.telar/tareas.yaml": 'carpetas: ["**/tareas"]\n'})
        self.assertEqual([(x.repo, x.relativa) for x in mod.lugares(self.ctx.config)[0]], [("obras", "proyectos/faro")])
        self.assertEqual(self.ids(), ["T7", "far-3f9a"])

    def test_los_patrones(self):
        for patron, ruta, si in (("**/tareas", "tareas", True), ("**/tareas", "a/b/tareas", True), ("**/tareas", "a/mis-tareas", False),
                                 ("proyectos/*/tareas", "proyectos/faro/tareas", True), ("proyectos/*/tareas", "proyectos/a/b/tareas", False),
                                 ("a/**/tareas", "a/tareas", True), ("a.b/tareas", "axb/tareas", False)):
            self.assertEqual(mod._calza(patron, ruta), si, (patron, ruta))


class UnaDecisionDesdeElOtro(Dos):
    """Una decisión de `casa` que cuelga de una tarea de `obras`."""

    def plantear(self):
        r = acciones.nueva(self.ctx, asunto="¿Blanco o crema?", de="hilo:Faro", sobre="tarea:far-3f9a", motivos="criterio",
                           que_pasa="La torre se puede pintar de dos colores. Hay que elegir antes de comprar la pintura.",
                           opciones=["blanco*: Blanco | se ve de lejos", "crema: Crema | se ensucia menos"],
                           por_que="La pintura se compra una vez.", material=["docs/borrador.md · los colores"])
        self.assertTrue(r["archivo"] if "archivo" in r else r["direccion"])
        return vista.buscar(vista.todas(self.ctx.config), r["direccion"])

    def test_la_detiene_y_al_contestarla_sigue(self):
        x = self.plantear()
        t = st.obtener(self.ctx, "far-3f9a")
        self.assertEqual((t.estado, t.quien_la_tiene, t.espera, t.fuera_de_formato), ("espera", "persona", x.direccion, ""))
        self.assertIn(f"[decision]", self.archivo("far-3f9a"))
        self.assertTrue((self.casa / "preguntas").glob("*.md"))
        # lo que espera a la persona trae su tarea, con su proyecto y su mundo
        from telar.servicios.esperas import esperas

        (e,) = [e for e in esperas(self.ctx).esperas if e.tipo == "pregunta"]
        self.assertEqual((e.campos["tarea"]["titulo"], e.campos["tarea"]["proyecto"], e.mundo),
                         ("Pintar la torre: dos manos", "obras/proyectos/faro", "trabajo"))
        objetos.contestar(self.ctx, x.direccion, "crema", por="persona")
        t = st.obtener(self.ctx, "far-3f9a")
        self.assertEqual((t.estado, t.quien_la_tiene, t.espera, t.fuera_de_formato), ("activa", "agente", "", ""))
        self.assertIn("Crema", self.archivo("far-3f9a"))
        self.assertTrue(self.enviados)

    def test_si_guarda_un_impedimento_vuelve_a_la_persona(self):
        st.aplicar(self.ctx, "far-3f9a", "pasar", {"impedimento": "presencia", "detalle": "subir a la torre"})
        x = self.plantear()
        self.assertEqual(st.obtener(self.ctx, "far-3f9a").quien_la_tiene, "persona")
        objetos.contestar(self.ctx, x.direccion, "blanco", por="persona")
        t = st.obtener(self.ctx, "far-3f9a")
        self.assertEqual((t.estado, t.quien_la_tiene, t.impedimento), ("activa", "persona", "presencia · subir a la torre"))

    def test_cerrar_la_tarea_la_retira(self):
        x = self.plantear()
        st.aplicar(self.ctx, "far-3f9a", "cerrar", {"como": "descartada", "nota": "no se pinta"})
        self.assertEqual(vista.buscar(vista.todas(self.ctx.config), x.direccion).p.estado, "retirada")
        self.assertEqual(acciones.cerradas(self.ctx, {"tarea:far-3f9a"}), {"tarea:far-3f9a": "descartada"})
        with self.codigo(409, "cerrada"):
            self.plantear()

    def test_dejarla_para_despues_es_de_aqui(self):
        from telar import despues

        self.assertEqual(despues.donde(self.ctx, "tarea:far-3f9a"), "")


class Validar(Dos):
    def hallazgos(self, carpeta="obras/proyectos/faro") -> list[tuple[str, int, str]]:
        r = validar_tareas.validar(self.ctx, carpeta)
        self.assertEqual(r.sin_comprobar, [])
        return [(h.id, h.comprobacion, h.motivo) for h in r.hallazgos]

    def poner(self, **cambios) -> None:
        texto = UNA
        for k, v in cambios.items():
            texto = re.sub(rf"^{k}: .*\n", f"{k}: {v}\n" if v else "", texto, flags=re.M) if re.search(rf"^{k}: ", texto, re.M) \
                else texto.replace("prioridad: 1\n", f"prioridad: 1\n{k}: {v}\n")
        self.escribir({"casa/obras/proyectos/faro/tareas/far-3f9a.md": texto})

    def con_indice(self, *lineas: str) -> None:
        self.escribir({"casa/obras/proyectos/faro/README.md": "# Faro\n\n## Pendientes\n\n" + "".join(f"{x}\n" for x in lineas)})

    def setUp(self):
        super().setUp()
        self.con_indice("- [La torre](tareas/far-3f9a.md) · Faro")

    def test_una_como_debe_ser(self):
        self.assertEqual(self.hallazgos(), [])
        for carpeta in ("", "obras", str(self.faro), str(self.faro / "tareas")):
            r = validar_tareas.validar(self.ctx, carpeta)
            self.assertEqual((r.carpetas, r.revisadas, r.hallazgos), (["obras/proyectos/faro/tareas"], 1, []))
        with self.codigo(404):
            validar_tareas.validar(self.ctx, "obras/no-esta")
        with self.codigo(404, "no tiene tareas todavía"):
            validar_tareas.validar(self.ctx, "obras/proyectos/molino")
        with self.codigo(404, "no declara"):
            validar_tareas.validar(self.ctx, "docs")

    def test_las_seis(self):
        for cambios, n, dice in (
                ({"cierra_cuando": ""}, 1, "no dice `cierra_cuando`"), ({"sobre": ""}, 1, "no dice `sobre`"),
                ({"creada": ""}, 1, "no dice `creada`"), ({"dueno": ""}, 1, "no dice `dueno`"), ({"vence": "mañana"}, 1, "no es una fecha"),
                ({"sobre": "proyectos/faro, proyectos/nada"}, 1, "proyectos/nada, que no existe"),
                ({"sobre": "proyectos/molino"}, 1, "es de proyectos/molino"), ({"sobre": "pmo:98"}, 1, "no nombra ninguna ruta"),
                ({"quien_la_tiene": ""}, 2, "no dice quién la tiene"), ({"quien_la_tiene": "ella"}, 2, "«ella» no dice"),
                ({"quien_la_tiene": "tercero"}, 2, "va con espera"), ({"estado": "pausada"}, 2, "el estado «pausada»"),
                ({"quien_la_tiene": "persona", "dueno": "ana"}, 3, "no dice qué le impide"),
                ({"quien_la_tiene": "persona", "dueno": "Ana Pérez"}, 3, "no dice qué le impide"),
                ({"quien_la_tiene": "persona", "dueno": ""}, 3, "no dice qué le impide"),
                ({"quien_la_tiene": "persona", "impedimento": "flojera · mucha"}, 3, "no empieza con una categoría"),
                ({"quien_la_tiene": "persona", "impedimento": "firma"}, 3, "no dice cuál"),
                ({"quien_la_tiene": "tercero", "estado": "espera"}, 3, "no dice a quién"),
                ({"quien_la_tiene": "nadie", "estado": "espera", "espera": "Leo"}, 3, "solo si espera a otra tarea"),
                ({"quien_la_tiene": "persona", "estado": "espera", "espera": "Leo"}, 3, "si decide ella"),
                ({"cerrada": "2026-10-02"}, 4, "está «activa»"),
                ({"estado": "hecha", "quien_la_tiene": ""}, 4, "no dice cuándo"),
                ({"estado": "hecha", "cerrada": "2026-10-02"}, 4, "todavía dice quién la tiene"),
                ({"estado": "caduca", "quien_la_tiene": "", "cerrada": "2026-10-02"}, 4, "no tiene la línea [cierre]"),
                ({"estado": "hecha", "quien_la_tiene": "", "cerrada": "2026-10-02"}, 5, "ya está cerrada"),
                ({"origen": "tarea:T99"}, 6, "tarea:T99"), ({"origen": "tarea:far-0000"}, 6, "tarea:far-0000"),
                ({"origen": "tarea:c-ffffff"}, 6, "tarea:c-ffffff")):
            with self.subTest(cambios):
                self.poner(**cambios)
                suyos = [m for _, c, m in self.hallazgos() if c == n]
                self.assertTrue(any(dice in m for m in suyos), self.hallazgos())
        # lo que sí vale
        for cambios in ({"origen": "tarea:T7"}, {"sobre": "proyectos/faro, https://ejemplo.invalid, pmo:98"},
                        {"quien_la_tiene": "tercero", "estado": "espera", "espera": "Leo Ruiz"},
                        {"quien_la_tiene": "nadie", "estado": "espera", "espera": "tarea:T7"},
                        {"quien_la_tiene": "nadie", "estado": "algun-dia"},
                        {"quien_la_tiene": "persona", "impedimento": "firma · la carta", "dueno": "ana"},
                        {"quien_la_tiene": "persona", "dueno": "Leo Ruiz"}):
            with self.subTest(cambios):
                self.poner(**cambios)
                self.assertEqual(self.hallazgos(), [])
        # una decisión que no está aquí puede vivir en otro repositorio: se avisa, y la tarea es válida
        self.poner(quien_la_tiene="persona", estado="espera", espera="pregunta:casa/nada")
        r = validar_tareas.validar(self.ctx, "obras/proyectos/faro")
        self.assertEqual(r.hallazgos, [])
        self.assertEqual([(a.id, a.comprobacion) for a in r.avisos], [("far-3f9a", 6)])
        self.assertIn("pregunta:casa/nada", r.avisos[0].motivo)
        codigo, salida, _ = self.correr("tareas", "validar", "obras")
        self.assertEqual(codigo, 0)
        self.assertIn("aviso:", salida)

    def test_la_razon_de_lo_que_no_se_hizo(self):
        st.aplicar(self.ctx, "far-3f9a", "cerrar", {"como": "caduca"})
        self.assertEqual([(n, m) for _, n, m in self.hallazgos()], [(4, "está «caduca», y su línea [cierre] no dice por qué")])
        st.aplicar(self.ctx, "far-3f9a", "reabrir")
        st.aplicar(self.ctx, "far-3f9a", "cerrar", {"como": "caduca", "nota": "la torre se demolió"})
        self.assertEqual(self.hallazgos(), [])
        st.aplicar(self.ctx, "far-3f9a", "reabrir")
        st.aplicar(self.ctx, "far-3f9a", "completar")  # de una hecha la razón es opcional
        self.assertEqual(self.hallazgos(), [])

    def test_el_indice(self):
        self.con_indice("- [Otra](tareas/far-9999.md)")
        self.assertEqual(self.hallazgos(), [("far-9999", 5, "línea 5: el índice nombra far-9999, que no existe"),
                                            ("far-3f9a", 5, "está abierta, y no está en el índice (README.md, «Pendientes»)")])
        # un README sin «## Pendientes» no lleva índice: no se le exige
        self.escribir({"casa/obras/proyectos/faro/README.md": "# Faro\n"})
        self.assertEqual(self.hallazgos(), [])

    def test_la_orden_no_escribe_y_sale_con_1(self):
        antes = {p: p.read_bytes() for p in self.casa.rglob("*") if p.is_file() and ".git" not in p.parts}
        self.assertEqual(self.correr("tareas", "validar", "obras")[0], 0)
        self.poner(cierra_cuando="")
        antes[self.faro / "tareas" / "far-3f9a.md"] = (self.faro / "tareas" / "far-3f9a.md").read_bytes()
        codigo, salida, _ = self.correr("tareas", "validar", "obras")
        self.assertEqual(codigo, 1)
        self.assertIn("  1  no dice `cierra_cuando`", salida)
        self.assertIn("1 tarea en 1 carpeta: 1 hallazgo en 1 archivos", salida)
        import json

        codigo, salida, _ = self.correr("tareas", "validar", "--json")
        self.assertEqual((codigo, json.loads(salida)["hallazgos"][0]["comprobacion"]), (1, 1))
        self.assertEqual(self.correr("tareas", "validar", "no-esta")[0], 2)
        self.assertEqual(antes, {p: p.read_bytes() for p in self.casa.rglob("*") if p.is_file() and ".git" not in p.parts})

    def test_lo_que_no_se_puede_mirar_no_es_un_hallazgo(self):
        self.poner(origen="tarea:T99")
        with mock.patch.object(st, "lista", side_effect=ErrorDeServicio("las tareas viven en otra y no respondió", 502)):
            r = validar_tareas.validar(self.ctx, "obras")
        self.assertEqual((r.hallazgos, len(r.sin_comprobar)), ([], 1))
        self.assertIn("no respondió", r.sin_comprobar[0])


class CasillasSueltas(Dos):
    """Donde las tareas tienen su archivo, una casilla abierta sin enlace a una no es una tarea: se avisa, y no es una falla."""

    README = """# Molino

- [ ] **Medir** el aspa <!-- id: c-aaaaaa -->
- [x] comprar la tela
- [>] coser la tela
- [ ] [Pintar](../faro/tareas/far-3f9a.md)
- [ ] [Se perdió](tareas/mol-0000.md)

```
- [ ] un ejemplo
```

<!-- no son tareas -->

- [ ] el eje gira
  - [ ] sin ruido

  sigue la lista
- [ ] el freno agarra

## Después

- [ ] aceitar
"""

    def sueltas(self, carpeta=""):
        return {c.carpeta: [(x.archivo.rpartition("/")[2], x.linea, x.texto) for x in c.lista]
                for c in validar_tareas.casillas(self.ctx, carpeta)}

    def poner(self, texto: str, ruta="molino/README.md") -> None:
        self.escribir({f"casa/obras/proyectos/{ruta}": texto})

    def test_cuales_y_donde(self):
        self.poner(self.README)
        self.poner("- [ ] revisar el viento\n", "molino/HANDOFF.md")
        self.poner("- [ ] no es de los que se miran\n", "molino/notas.md")
        molino = [("HANDOFF.md", 1, "revisar el viento"), ("README.md", 3, "Medir el aspa"), ("README.md", 5, "coser la tela"),
                  ("README.md", 6, "Pintar"), ("README.md", 7, "Se perdió"), ("README.md", 23, "aceitar")]
        # el molino no tiene `tareas/` todavía, y se dice igual
        self.assertEqual(self.sueltas("obras/proyectos/molino"), {"obras/proyectos/molino": molino})
        self.assertEqual(self.sueltas()["obras/proyectos/molino"], molino)
        self.assertEqual(set(self.sueltas("obras")), {"obras/proyectos/molino", "obras/proyectos/faro"})
        self.assertEqual(set(self.sueltas("obras/proyectos/faro/tareas")), {"obras/proyectos/faro"})
        r = validar_tareas.validar(self.ctx, "obras/proyectos/molino")
        self.assertEqual((r.carpetas, r.hallazgos, r.casillas[0].cuantas), ([], [], 6))

    def test_la_que_enlaza_a_su_tarea_no(self):
        self.poner("- [ ] [Pintar la torre](tareas/far-3f9a.md) · Faro\n- [ ] ver [esta](./tareas/far-3f9a.md#historia)\n",
                   "faro/README.md")
        self.poner("- [ ] [Pintar la torre](../tareas/far-3f9a.md)\n", "faro/reuniones/README.md")
        self.assertEqual(self.sueltas("obras/proyectos/faro"), {})

    def test_la_marca_vale_solo_para_la_lista_que_sigue(self):
        marca = mod.MARCA_NO_TAREAS
        for texto, quedan in ((f"{marca}\n- [ ] una\n- [ ] dos\n", []), (f"{marca}\n\nAntes de abrir:\n\n- [ ] una\n", ["una"]),
                              (f"{marca}\n- [ ] una\n\nOtra:\n\n- [ ] dos\n", ["dos"]),
                              (f"{marca}\n- [ ] una\n  ```\n  algo\n  ```\n- [ ] dos\n", []),
                              (f"```\n{marca}\n```\n- [ ] una\n", ["una"]), ("<!-- No son tareas -->\r\n- [ ] una\r\n", [])):
            with self.subTest(texto):
                self.poner(texto)
                self.assertEqual([t for *_, t in self.sueltas("obras/proyectos/molino").get("obras/proyectos/molino", [])], quedan)

    def test_sin_tareas_de_carpeta_no_dice_nada(self):
        self.escribir({"casa/docs/README.md": "- [ ] un pendiente de siempre\n", "casa/README.md": "- [ ] otro\n"})
        self.assertEqual([c for c in self.sueltas() if not c.startswith("obras")], [])
        self.assertEqual(self.sueltas("docs"), {})
        # ni en las carpetas que la declaración no nombra
        self.poner(self.README)
        self.escribir({"casa/obras/.telar/tareas.yaml": "version: 1\ncarpetas: [proyectos/faro/tareas]\n"})
        self.assertEqual(set(self.sueltas()), {"obras/proyectos/faro"})
        (self.obras / ".telar" / "tareas.yaml").unlink()
        self.assertEqual(self.sueltas(), {})

    def test_la_orden_avisa_y_sale_con_0(self):
        import json

        self.poner("- [ ] " + "medir el aspa " * 12 + "\n")
        self.poner("# Faro\n", "faro/README.md")
        codigo, salida, _ = self.correr("tareas", "validar", "obras")
        self.assertEqual(codigo, 0)
        self.assertIn("1 casilla abierta sin su tarea en 1 carpeta.", salida)
        self.assertIn("README.md:1  medir el aspa", salida)
        codigo, salida, _ = self.correr("tareas", "validar", "obras", "--json")
        (c,) = json.loads(salida)["casillas"]
        self.assertEqual((codigo, c["carpeta"], c["cuantas"]), (0, "obras/proyectos/molino", 1))
        self.assertEqual((c["lista"][0]["archivo"], c["lista"][0]["linea"]), ("obras/proyectos/molino/README.md", 1))
        self.assertLessEqual(len(c["lista"][0]["texto"]), validar_tareas.LARGO)
        self.assertTrue(c["lista"][0]["texto"].endswith("…"))

    def test_el_doctor_tambien_lo_dice(self):
        from telar.ordenes import doctor

        def avisos():
            return [r for r in doctor._tareas_de_carpeta(self.ctx) if "casilla" in r["dice"]]

        self.poner("- [ ] medir el aspa\n")
        self.poner("# Faro\n", "faro/README.md")
        (r,) = avisos()
        self.assertEqual(r["estado"], doctor.AVISO)
        self.assertIn("1 casilla abierta sin su tarea en 1 carpeta", r["dice"])
        self.poner("# Molino\n")
        self.assertEqual(avisos(), [])


class DeCasillaAArchivo(Dos):
    def a_archivo(self, direccion: str, **params):
        return objetos.hacer(self.ctx, direccion, "a_archivo", params)

    def test_una_abierta_deja_su_enlace_en_el_mismo_lugar(self):
        self.assertIn("a_archivo", [a.nombre for a in objetos.ver(self.ctx, "tarea:c-1a2b3c").acciones])
        h = self.a_archivo("tarea:c-1a2b3c", quien_la_tiene="agente", cierra_cuando="hay una medida en la ficha")
        t = h.objeto
        self.assertRegex(t.id, r"^far-[0-9a-f]{4}$")
        self.assertEqual((h.direccion, h.resultado["direccion"], h.resultado["faltan"], h.resultado["aviso"]), ("tarea:c-1a2b3c", t.direccion, [], ""))
        self.assertEqual((t.titulo, t.estado), ("medir el alcance", "activa"))
        self.assertEqual({k: t.campos.get(k) for k in ("dueno", "vence", "quien_la_tiene", "sobre", "creada", "proyecto")},
                         {"dueno": "Ana Pérez", "vence": "2026-10-10", "quien_la_tiene": "agente", "sobre": ["proyectos/faro"],
                          "creada": "2026-10-05", "proyecto": "obras/proyectos/faro"})
        self.assertIn("desde la casilla c-1a2b3c de proyectos/faro/README.md, con la fecha del último cambio", self.archivo(t.id))
        esperado = FARO.splitlines(keepends=True)
        i = next(i for i, l in enumerate(esperado) if "c-1a2b3c" in l)
        esperado[i] = f"- [medir el alcance](tareas/{t.id}.md) · Ana Pérez · vence 2026-10-10\n"
        self.assertEqual(self.leeme(), "".join(esperado))
        ((args, k),) = self.subidas
        self.assertEqual((k["mas"], k["local"]), ((self.faro / "README.md",), True))
        self.assertEqual([h for h in validar_tareas.validar(self.ctx, "obras").hallazgos if h.id == t.id], [])
        with self.codigo(404):
            objetos.ver(self.ctx, "tarea:c-1a2b3c")

    def test_una_larga_con_lo_que_cuelga(self):
        h = self.a_archivo("tarea:obras/proyectos/faro:2")
        self.assertEqual(h.objeto.titulo, "Pedir el plano al municipio")
        self.assertEqual(sorted(h.resultado["faltan"]), ["cierra_cuando", "quien_la_tiene"])
        contexto = h.objeto.campos["contexto"]
        self.assertIn("la oficina de obras, que atiende los martes", contexto)
        self.assertIn("[acta](../reuniones/acta.md)", contexto)
        self.assertIn("- el teléfono está en [la ficha](../README.md#ficha)", contexto)
        self.assertNotIn("el teléfono", self.leeme())
        self.assertEqual(h.objeto.campos["dueno"], "Leo Ruiz")

    def test_una_hecha_no_pierde_la_prueba_y_sale_del_indice(self):
        h = self.a_archivo("tarea:obras/proyectos/faro:3", cierra_cuando="la lámpara alumbra")
        t = st.obtener(self.ctx, h.objeto.id)
        self.assertEqual((t.estado, t.cerrada, t.quien_la_tiene, t.dueno), ("hecha", "2026-10-05", "", "Leo Ruiz"))
        self.assertIn("quedó el 3-oct, con la factura 118", t.contexto)
        self.assertEqual(t.historia[-1].tipo, "cierre")
        self.assertIn("último cambio de esa línea en git", t.historia[-1].texto)
        self.assertNotIn("lámpara", self.leeme())
        self.assertNotIn(t.id, self.leeme())
        self.assertEqual([x for x in validar_tareas.validar(self.ctx, "obras").hallazgos if x.id == t.id], [])
        # con lo que se sabe, dicho
        self.escribir({"casa/obras/proyectos/faro/README.md": FARO})
        h = self.a_archivo("tarea:obras/proyectos/faro:3", como="descartada", prueba="se cayó sola", cerrada="2026-10-03", creada="2026-09-01")
        t = st.obtener(self.ctx, h.objeto.id)
        self.assertEqual((t.estado, t.cerrada, t.creada, t.historia[-1].texto), ("descartada", "2026-10-03", "2026-09-01", "descartada: se cayó sola"))
        self.assertEqual(t.historia[0].texto, "desde la casilla de proyectos/faro/README.md")

    def test_con_casillas_adentro(self):
        dentro = "# Faro\n\n## Pendientes\n\n- [{}] la grande\n  detalle de la grande\n  - [ ] la chica\n    de la chica\n- [ ] otra\n"
        cabeza = "---\nprefijo_tareas: far\n---\n"
        self.escribir({"casa/obras/proyectos/faro/README.md": cabeza + dentro.format(" ")})
        h = self.a_archivo("tarea:obras/proyectos/faro:1")
        self.assertEqual(self.leeme(), cabeza + f"# Faro\n\n## Pendientes\n\n- [la grande](tareas/{h.objeto.id}.md)\n  - [ ] la chica\n    de la chica\n- [ ] otra\n")
        self.assertIn("detalle de la grande", h.objeto.campos["contexto"])
        self.escribir({"casa/obras/proyectos/faro/README.md": cabeza + dentro.format("x")})
        n = len(list((self.faro / "tareas").iterdir()))
        with self.codigo(409, "tiene casillas adentro"):
            self.a_archivo("tarea:obras/proyectos/faro:1")
        self.assertEqual(len(list((self.faro / "tareas").iterdir())), n)

    def test_o_todo_o_nada(self):
        from telar import vinetas

        n = len(list((self.faro / "tareas").iterdir()))
        with mock.patch.object(vinetas, "_guardar", side_effect=PermissionError("de solo lectura")), self.codigo(409, "solo lectura"):
            self.a_archivo("tarea:c-1a2b3c")
        self.assertEqual((len(list((self.faro / "tareas").iterdir())), self.leeme(), self.subidas), (n, FARO, []))

    def test_donde_no_se_puede_dice_que_falta(self):
        self.escribir({"casa/obras/proyectos/molino/README.md": "# Molino\n\n## Pendientes\n\n- [ ] moler\n"})
        with self.codigo(409, "declara `prefijo_tareas` en el frontmatter de obras/proyectos/molino/README.md"):
            self.a_archivo("tarea:obras/proyectos/molino:1")
        for params, codigo in (({"color": "rojo"}, 422), ({"como": "rota"}, 422), ({"vence": "mañana"}, 422), ({"prioridad": "9"}, 422),
                               ({"quien_la_tiene": "todos"}, 422), ({"impedimento": "firma · x", "quien_la_tiene": "agente"}, 422),
                               ({"esperado": "otra cosa"}, 409)):
            with self.subTest(params), self.codigo(codigo):
                self.a_archivo("tarea:c-1a2b3c", **params)
        self.assertEqual(self.leeme(), FARO)
        (self.obras / ".telar" / "tareas.yaml").unlink()
        self.assertNotIn("a_archivo", [a.nombre for a in objetos.ver(self.ctx, "tarea:c-1a2b3c").acciones])
        with self.codigo(409, "no declara dónde van sus tareas"):
            self.a_archivo("tarea:c-1a2b3c")

    def test_a_quien_espera_y_quien_no(self):
        h = self.a_archivo("tarea:c-1a2b3c", espera="el municipio", dueno="", cierra_cuando="contestó")
        self.assertEqual((h.objeto.estado, h.objeto.campos["quien_la_tiene"], h.objeto.campos.get("dueno"), h.resultado["faltan"]),
                         ("espera", "tercero", None, []))
        self.assertEqual(st.obtener(self.ctx, h.objeto.id).fuera_de_formato, "")


class TrabajoPropio(Dos):
    """`quien_la_tiene: persona` y `activa`, sin impedimento: el trabajo propio de una persona del equipo. No el de la persona
    de la instalación, que es la del criterio de «mías» (sin dueño, o su nombre)."""

    def poner(self, dueno: str) -> None:
        self.escribir({"casa/obras/proyectos/faro/tareas/far-3f9a.md":
                       UNA.replace("quien_la_tiene: agente", "quien_la_tiene: persona").replace("dueno: Faro", f"dueno: {dueno}")})

    def motivos(self) -> list[str]:
        self.escribir({"casa/obras/proyectos/faro/README.md": "# Faro\n\n## Pendientes\n\n- [La torre](tareas/far-3f9a.md)\n"})
        return [h.motivo for h in validar_tareas.validar(self.ctx, "obras").hallazgos]

    def test_la_de_una_persona_del_equipo_vale(self):
        self.poner("Leo Ruiz")
        self.assertEqual((st.obtener(self.ctx, "far-3f9a").fuera_de_formato, self.motivos()), ("", []))
        self.assertEqual([x.id for x in objetos.listar(self.ctx, "tarea", lugar="archivo", fuera_de_formato=True).objetos], [])

    def test_la_de_la_persona_de_la_instalacion_pide_impedimento(self):
        for dueno in ("ana", "Ana Pérez"):
            with self.subTest(dueno):
                self.poner(dueno)
                self.assertIn("impedimento", st.obtener(self.ctx, "far-3f9a").fuera_de_formato)
                self.assertTrue(any("no dice qué le impide" in m for m in self.motivos()))
        # quién es la de la instalación lo dice la configuración, no un nombre escrito en el código
        self.poner("Leo Ruiz")
        with mock.patch.dict(os.environ, TELAR_PERSONA="leo"):
            self.assertIn("impedimento", st.obtener(self.ctx, "far-3f9a").fuera_de_formato)

    def test_un_agente_no_es_una_persona(self):
        self.poner("Faro")
        with mock.patch.object(st, "es_agente", side_effect=lambda ctx, n: n == "Faro"):
            self.assertIn("«Faro», que es un agente", st.obtener(self.ctx, "far-3f9a").fuera_de_formato)
            self.assertTrue(any("que es un agente" in m for m in self.motivos()))

    def test_con_directorio_del_equipo_es_del_equipo_quien_esta_ahi(self):
        self.escribir({"casa/obras/.telar/equipo.yaml": "nombre: obras\npersonas: [Leo Ruiz, {nombre: Mar Soto}]\n"})
        for dueno, vale in (("Leo Ruiz", True), ("Mar", True), ("Gil Paz", False)):
            with self.subTest(dueno):
                self.poner(dueno)
                self.assertEqual(st.obtener(self.ctx, "far-3f9a").fuera_de_formato == "", vale)
                self.assertEqual(self.motivos() == [], vale)
        # un equipo.yaml sin `personas:` no es un directorio: vale el criterio de siempre
        self.escribir({"casa/obras/.telar/equipo.yaml": "nombre: obras\nbus: nats://bus.invalid:4222\n"})
        self.assertEqual(st.obtener(self.ctx, "far-3f9a").fuera_de_formato, "")

    def test_al_volver_a_activa_la_tiene_la_persona_del_equipo(self):
        self.poner("Leo Ruiz")
        st.aplicar(self.ctx, "far-3f9a", "esperar", {"quien": "el municipio"})
        t = st.aplicar(self.ctx, "far-3f9a", "esperar", {"quien": ""})
        self.assertEqual((t.estado, t.quien_la_tiene, t.fuera_de_formato), ("activa", "persona", ""))
        # la de un agente, o la de la persona de la instalación sin impedimento, vuelve a un agente
        for dueno in ("Faro", "ana"):
            with self.subTest(dueno), mock.patch.object(st, "es_agente", side_effect=lambda ctx, n: n == "Faro"):
                self.poner(dueno)
                st.aplicar(self.ctx, "far-3f9a", "algun_dia")
                self.assertEqual(st.aplicar(self.ctx, "far-3f9a", "esperar", {"quien": ""}).quien_la_tiene,
                                 "agente")


SIN_QUIEN = """---
titulo: Pedir el permiso de obra
estado: activa
sobre: proyectos/faro
creada: 2026-10-01
{mas}---

## Historia
- 2026-10-01 [creada] a mano
"""


class QuienSinElCampo(Dos):
    """Una tarea de proyecto que nació sin `quien_la_tiene` (la escribió una persona, u otra herramienta): telar lo pone al
    moverla, porque su convención lo pide. Una de la carpeta única no lo gana."""

    def setUp(self):
        super().setUp()
        self.escribir({"casa/obras/proyectos/faro/tareas/far-0abc.md": SIN_QUIEN.format(mas="")})

    def plantear(self, sobre: str):
        r = acciones.nueva(self.ctx, asunto="¿Por la mañana o por la tarde?", de="hilo:Faro", sobre=sobre, motivos="criterio",
                           que_pasa="El municipio atiende en dos horarios. Hay que elegir uno antes de pedir la hora.",
                           opciones=["manana*: Mañana | hay menos gente", "tarde: Tarde | el arquitecto puede ir"],
                           por_que="Hay menos gente.", material=["docs/borrador.md · los horarios"])
        return vista.buscar(vista.todas(self.ctx.config), r["direccion"])

    def test_plantear_y_contestar(self):
        x = self.plantear("tarea:far-0abc")
        t = st.obtener(self.ctx, "far-0abc")
        self.assertEqual((t.estado, t.quien_la_tiene), ("espera", "persona"))
        self.assertIn("quien_la_tiene: persona\n", (self.faro / "tareas" / "far-0abc.md").read_text())
        objetos.contestar(self.ctx, x.direccion, "tarde", por="persona")
        t = st.obtener(self.ctx, "far-0abc")
        self.assertEqual((t.estado, t.quien_la_tiene, t.espera), ("activa", "agente", ""))

    def test_contestada_la_de_una_persona_del_equipo_vuelve_a_ella(self):
        self.escribir({"casa/obras/proyectos/faro/tareas/far-0abc.md": SIN_QUIEN.format(mas="dueno: Leo Ruiz\n")})
        x = self.plantear("tarea:far-0abc")
        objetos.contestar(self.ctx, x.direccion, "tarde", por="persona")
        t = st.obtener(self.ctx, "far-0abc")
        self.assertEqual((t.estado, t.quien_la_tiene, t.fuera_de_formato), ("activa", "persona", ""))

    def test_con_impedimento_vuelve_a_la_persona(self):
        self.escribir({"casa/obras/proyectos/faro/tareas/far-0abc.md": SIN_QUIEN.format(
            mas="dueno: ana\nimpedimento: presencia · ir al municipio\n")})
        x = self.plantear("tarea:far-0abc")
        self.assertEqual(st.obtener(self.ctx, "far-0abc").quien_la_tiene, "persona")
        objetos.contestar(self.ctx, x.direccion, "manana", por="persona")
        t = st.obtener(self.ctx, "far-0abc")
        self.assertEqual((t.estado, t.quien_la_tiene, t.fuera_de_formato), ("activa", "persona", ""))

    def test_las_demas_acciones_tambien(self):
        self.assertEqual(st.aplicar(self.ctx, "far-0abc", "esperar", {"quien": "el municipio"}).quien_la_tiene, "tercero")
        self.assertEqual(st.aplicar(self.ctx, "far-0abc", "algun_dia").quien_la_tiene, "nadie")

    def test_una_de_la_carpeta_unica_no_lo_gana(self):
        x = self.plantear("tarea:T7")
        self.assertEqual(st.obtener(self.ctx, "T7").estado, "espera")
        objetos.contestar(self.ctx, x.direccion, "tarde", por="persona")
        self.assertEqual(st.obtener(self.ctx, "T7").estado, "activa")
        self.assertNotIn("quien_la_tiene", (self.casa / "tareas" / "T7.md").read_text())


class VuelveSola(Dos):
    """Cerrar una tarea despierta a las que la esperaban (`espera: tarea:<id>`)."""

    def esperando(self, id: str, a: str, mas: str = "") -> None:
        self.escribir({f"casa/obras/proyectos/faro/tareas/{id}.md":
                       f"---\ntitulo: Después de {a}\nestado: espera\nquien_la_tiene: nadie\ncierra_cuando: está hecha\n"
                       f"dueno: Faro\nespera: {a}\n{mas}sobre: proyectos/faro\ncreada: 2026-10-01\n---\n"})

    def test_las_de_proyecto_y_las_de_la_carpeta_unica(self):
        self.esperando("far-1111", "tarea:far-3f9a")
        self.esperando("far-2222", "tarea:far-3f9a", "impedimento: firma · la carta\n")
        self.esperando("far-3333", "tarea:far-9999")
        self.escribir({"casa/obras/proyectos/faro/tareas/far-4444.md": open(self.faro / "tareas" / "far-1111.md").read()
                       .replace("dueno: Faro", "dueno: Leo Ruiz")})
        self.escribir({"casa/tareas/T8.md": "---\ntitulo: Pagar la pintura\nestado: espera\nespera: tarea:far-3f9a\n---\n"})
        st.aplicar(self.ctx, "far-3f9a", "completar", {"nota": "la foto está"})
        t = st.obtener(self.ctx, "far-1111")
        self.assertEqual((t.estado, t.quien_la_tiene, t.espera, t.fuera_de_formato), ("activa", "agente", "", ""))
        self.assertEqual((t.historia[-1].tipo, t.historia[-1].texto), ("espera", "vuelve: se cerró tarea:far-3f9a (hecha)"))
        self.assertIn("tareas/far-1111.md", self.leeme())  # vuelve a estar abierta: está en el índice
        self.assertEqual(st.obtener(self.ctx, "far-2222").quien_la_tiene, "persona")
        self.assertEqual(st.obtener(self.ctx, "far-4444").quien_la_tiene, "persona")  # la hace una persona del equipo
        self.assertEqual(st.obtener(self.ctx, "far-3333").estado, "espera")
        # una de la carpeta única vuelve igual, y no gana el campo
        self.assertEqual(st.obtener(self.ctx, "T8").estado, "activa")
        self.assertNotIn("quien_la_tiene", (self.casa / "tareas" / "T8.md").read_text())

    def test_una_t_que_espera_a_otra_t(self):
        self.escribir({"casa/tareas/T9.md": "---\ntitulo: Hornear\nestado: espera\nespera: tarea:T7\n---\n"})
        self.esperando("far-1111", "tarea:T7")
        st.aplicar(self.ctx, "T7", "cerrar", {"como": "caduca", "nota": "ya hay pan"})
        t = st.obtener(self.ctx, "T9")
        self.assertEqual((t.estado, t.historia[-1].texto), ("activa", "vuelve: se cerró tarea:T7 (caduca)"))
        self.assertNotIn("quien_la_tiene", (self.casa / "tareas" / "T9.md").read_text())
        self.assertEqual(st.obtener(self.ctx, "far-1111").estado, "activa")

    def test_desde_la_ficha_tambien(self):
        from telar.servicios import tareas as fichas

        self.esperando("far-1111", "tarea:T7")
        fichas.accion(self.ctx, "T7", "tareas", rol="hecha")
        self.assertEqual(st.obtener(self.ctx, "T7").estado, "hecha")
        self.assertEqual(st.obtener(self.ctx, "far-1111").estado, "activa")

    def test_la_que_espera_por_su_id_de_antes(self):
        self.escribir({"casa/obras/proyectos/faro/tareas/far-4444.md": UNA.replace("prioridad: 1\n", "prioridad: 1\nantes: T50\n")})
        self.esperando("far-5555", "tarea:T50")
        st.aplicar(self.ctx, "far-4444", "cerrar", {"como": "descartada", "nota": "no va"})
        t = st.obtener(self.ctx, "far-5555")
        self.assertEqual((t.estado, t.historia[-1].texto),
                         ("activa", "vuelve: se cerró tarea:far-4444 (la que esperaba como tarea:T50) (descartada)"))

    def test_unir_no_despierta_las_pasa_a_la_que_queda(self):
        self.escribir({"casa/obras/proyectos/faro/tareas/far-4444.md": UNA.replace("Pintar la torre", "Pintar el faro")})
        self.esperando("far-1111", "tarea:far-4444")
        st.aplicar(self.ctx, "far-4444", "unir", {"con": "far-3f9a"})
        t = st.obtener(self.ctx, "far-1111")
        self.assertEqual((t.estado, t.espera, t.quien_la_tiene), ("espera", "tarea:far-3f9a", "nadie"))
        self.assertIn("far-4444 se unió a far-3f9a", t.historia[-1].texto)
        st.aplicar(self.ctx, "far-3f9a", "completar")
        self.assertEqual(st.obtener(self.ctx, "far-1111").estado, "activa")

    def test_la_de_otra_maquina_no_y_el_cierre_queda(self):
        self.escribir({"casa/tareas/T8.md": "---\ntitulo: Pagar\nestado: espera\nespera: tarea:far-3f9a\n---\n"})
        self.esperando("far-1111", "tarea:far-3f9a")
        with mock.patch.object(st, "_alla", return_value="servidor"), \
                mock.patch.object(st, "_aplicar", side_effect=st._aplicar) as aplica:
            st.aplicar(self.ctx, "far-3f9a", "completar")
        self.assertEqual([c.args[1] for c in aplica.call_args_list if c.args[2] == "vuelve"], ["far-1111"])
        self.assertEqual(st.obtener(self.ctx, "T8").estado, "espera")
        # que una no pueda volver no deshace el cierre
        st.aplicar(self.ctx, "far-1111", "esperar", {"quien": "tarea:far-3f9a"})
        st.aplicar(self.ctx, "far-3f9a", "reabrir")
        with mock.patch("telar.tipos.tarea.vuelve", side_effect=RuntimeError("roto")), \
                mock.patch.dict(st.tipo_tarea.INTERNAS, vuelve=mock.Mock(side_effect=RuntimeError("roto"))):
            self.assertEqual(st.aplicar(self.ctx, "far-3f9a", "completar").estado, "hecha")
        self.assertEqual(st.obtener(self.ctx, "far-1111").estado, "espera")


class VuelveSolaPorElBus(Dos):
    """La carpeta única vive en otra máquina: allá se despiertan las suyas, y aquí las de la copia de los proyectos."""

    def esperando(self, id: str, a: str) -> None:
        VuelveSola.esperando(self, id, a)

    def test_quien_pide_despierta_las_de_su_copia_y_alla_no_las_toca(self):
        self.esperando("far-1111", "tarea:T7")
        cerrada = {**st.obtener(self.ctx, "T7").model_dump(mode="json"), "estado": "hecha", "quien_la_tiene": ""}
        with mock.patch.object(st, "_alla", side_effect=lambda ctx, t: "servidor" if t is not None else ""), \
                mock.patch.object(st, "_pedir_alla", return_value=cerrada) as pide:
            st.aplicar(self.ctx, "T7", "completar")
        self.assertEqual(pide.call_args.args[2][:3], ["tarea", "completar", "T7"])
        self.assertEqual(st.obtener(self.ctx, "far-1111").estado, "activa")
        # y lo que llega por el bus a la máquina de la carpeta única no toca su copia de los proyectos
        self.esperando("far-2222", "tarea:T7")
        from telar import pedidos
        self.assertEqual(pedidos.tipo(["tarea", "completar", "T7", "--json"], self.ctx), 0)
        self.assertEqual(st.obtener(self.ctx, "far-2222").estado, "espera")

    def test_si_la_otra_no_contesta_se_dan_las_de_aqui_y_se_dice(self):
        with mock.patch.object(st, "_alla", side_effect=lambda ctx, t: "servidor" if t is not None else ""), \
                mock.patch.object(st, "_pedir_alla", side_effect=ErrorDeServicio("viven en servidor y no contestó", 502)):
            r = st.lista(self.ctx)
        self.assertIn("far-3f9a", [t.id for t in r.tareas])
        self.assertEqual(r.fallas, {"[tipos.tarea]": "viven en servidor y no contestó"})


class IdsDeAntes(Dos):
    """Una tarea que se mudó guarda el id que tenía (`antes: T672`), y por él se la sigue encontrando."""

    def setUp(self):
        super().setUp()
        self.escribir({"casa/obras/proyectos/faro/tareas/far-4444.md": UNA.replace("prioridad: 1\n", "prioridad: 1\nantes: T672\n")})

    def test_la_direccion_vieja_lleva_a_la_nueva(self):
        self.assertEqual(st.obtener(self.ctx, "T672").id, "far-4444")
        self.assertEqual(st.obtener(self.ctx, "far-4444").antes, ["T672"])
        self.assertEqual(objetos.ver(self.ctx, "tarea:T672").id, "far-4444")
        t = st.aplicar(self.ctx, "T672", "anotar", {"texto": "llegó la pintura"})
        self.assertEqual((t.id, t.historia[-1].texto), ("far-4444", "llegó la pintura"))
        # la que existe con ese id manda: un `antes` no tapa a la T7 de verdad
        self.escribir({"casa/obras/proyectos/faro/tareas/far-4444.md": UNA.replace("prioridad: 1\n", "prioridad: 1\nantes: T672, T7\n")})
        self.assertEqual(st.obtener(self.ctx, "T7").titulo, "Comprar pan")
        with self.codigo(404):
            st.obtener(self.ctx, "T673")
        # dos que dicen haber sido la misma: no se adivina
        self.escribir({"casa/obras/proyectos/faro/tareas/far-5555.md": UNA.replace("prioridad: 1\n", "prioridad: 1\nantes: T672\n")})
        with self.codigo(409, "far-4444"):
            st.obtener(self.ctx, "T672")

    def test_existe_para_validar_y_para_las_casillas(self):
        self.escribir({"casa/obras/proyectos/faro/tareas/far-3f9a.md": UNA.replace("prioridad: 1\n", "prioridad: 1\norigen: tarea:T672\n"),
                       "casa/obras/proyectos/faro/README.md": "# Faro\n\n## Pendientes\n\n- [a](tareas/far-3f9a.md)\n- [b](tareas/far-4444.md)\n"})
        self.assertEqual(validar_tareas.validar(self.ctx, "obras").hallazgos, [])
        self.assertIn("T672", st.ids(self.ctx, red=False))

    def test_una_decision_sobre_la_direccion_vieja(self):
        r = acciones.nueva(self.ctx, asunto="¿Blanco o crema?", de="hilo:Faro", sobre="tarea:T672", motivos="criterio",
                           que_pasa="La torre se puede pintar de dos colores. Hay que elegir antes de comprar la pintura.",
                           opciones=["blanco*: Blanco | se ve de lejos", "crema: Crema | se ensucia menos"],
                           por_que="La pintura se compra una vez.", material=["docs/borrador.md · los colores"])
        self.assertEqual(st.obtener(self.ctx, "far-4444").estado, "espera")
        objetos.contestar(self.ctx, r["direccion"], "crema", por="persona")
        self.assertEqual(st.obtener(self.ctx, "far-4444").estado, "activa")

    def test_telar_codigos_las_reconoce(self):
        from telar.servicios import codigos

        hilo = SimpleNamespace(nombre="Faro", vinculo=None, sesiones=("s1",))
        mensajes = [{"quien": "agente", "texto": "Cerré far-3f9a; sigue T672. Nada de mal-face, far-0001 ni ab-12345."}]
        with mock.patch("telar.ordenes._comun.tejer", return_value=SimpleNamespace(estado=SimpleNamespace(vinculos=dict))), \
                mock.patch("telar.ordenes._comun.resolver", return_value=(hilo, "")), \
                mock.patch("telar.conversacion.mensajes_del_hilo", return_value=("s1", mensajes, 0)):
            r = codigos.de_hilo(self.ctx, "Faro")
            d = codigos.de_hilo(self.ctx, "Faro", codigo="T672").detalle
        self.assertEqual({x["codigo"]: (x["direccion"], x["titulo"]) for x in r.conversacion},
                         {"far-3f9a": ("tarea:far-3f9a", "Pintar la torre: dos manos"), "T672": ("tarea:far-4444", "Pintar la torre: dos manos")})
        self.assertEqual((d["tipo"], d["direccion"]), ("tarea", "tarea:far-4444"))

    def test_telar_codigos_no_busca_lo_que_no_es_una_tarea(self):
        """Cada código con forma de tarea se buscaba en todas las carpetas de tareas, uno por uno, y la página de la
        otra máquina lo pide a cada rato: los que no son de ninguna se descartan con los ids de una sola lectura."""
        from telar.servicios import codigos

        hilo = SimpleNamespace(nombre="Faro", vinculo=None, sesiones=("s1",))
        mensajes = [{"quien": "agente", "texto": "far-3f9a, T672, " + ", ".join(f"far-{i:04x}" for i in range(100, 140))}]
        with mock.patch("telar.ordenes._comun.tejer", return_value=SimpleNamespace(estado=SimpleNamespace(vinculos=dict))), \
                mock.patch("telar.ordenes._comun.resolver", return_value=(hilo, "")), \
                mock.patch("telar.conversacion.mensajes_del_hilo", return_value=("s1", mensajes, 0)), \
                mock.patch.object(mod, "buscar", wraps=mod.buscar) as buscar:
            r = codigos.de_hilo(self.ctx, "Faro")
        self.assertEqual({x["codigo"] for x in r.conversacion if x.get("direccion")}, {"far-3f9a", "T672"})
        self.assertNotIn("far-0064", {c.args[1] for c in buscar.call_args_list})
        self.assertLessEqual(buscar.call_count, 6)


def tarea(titulo: str, *, estado: str = "activa", creada: str = "2026-10-01", dueno: str = "Faro") -> str:
    cierre = "cerrada: 2026-10-20\n" if estado != "activa" else ""
    quien = "" if estado != "activa" else "quien_la_tiene: agente\n"
    return (f"---\ntitulo: {titulo}\nestado: {estado}\n{quien}cierra_cuando: está\ndueno: {dueno}\nsobre: proyectos/faro\n"
            f"creada: {creada}\n{cierre}---\n\n## Historia\n- {creada} [creada] a mano\n")


class Mover(Dos):
    """`mover`: una tarea se muda a otra carpeta de tareas, con el prefijo de allá; su id de antes la sigue nombrando."""

    MOLINO = "---\nprefijo_tareas: mol\n---\n# Molino\n\n## Pendientes\n\n- [Moler](tareas/mol-0001.md) · Faro\n"

    def setUp(self):
        super().setUp()
        self.molino = self.obras / "proyectos" / "molino"
        self.escribir({"casa/obras/proyectos/molino/README.md": self.MOLINO,
                       "casa/obras/proyectos/molino/tareas/mol-0001.md": tarea("Moler").replace("proyectos/faro", "proyectos/molino"),
                       "casa/obras/proyectos/faro/anexo/README.md": "# Anexo\n\n## Pendientes\n",
                       "casa/obras/proyectos/faro/README.md": FARO.replace("## Estado", "- [La torre](tareas/far-3f9a.md) · Faro\n\n## Estado")})
        mod.olvidar(self.ctx.config, self.obras)

    def mover(self, id: str, a: str, motivo: str = "es del molino", **k):
        return st.mover(self.ctx, id, {"a": a, "motivo": motivo}, **k)

    def test_a_otra_carpeta_con_otro_prefijo(self):
        t = self.mover("far-3f9a", "obras/proyectos/molino")
        self.assertRegex(t.id, r"^mol-[0-9a-f]{4}$")
        self.assertEqual((t.antes, t.sobre, t.repo, t.aviso), (["far-3f9a"], ["proyectos/molino"], "obras", ""))
        self.assertEqual(t.historia[-1].tipo, "mover")
        self.assertEqual(t.historia[-1].texto, "de proyectos/faro (obras) (far-3f9a) a proyectos/molino (obras): es del molino")
        self.assertFalse((self.faro / "tareas" / "far-3f9a.md").exists())
        texto = (self.molino / "tareas" / f"{t.id}.md").read_text()
        self.assertIn("[El acta](../../faro/reuniones/acta.md)", texto)  # el enlace, desde donde vive ahora
        self.assertIn("La pintura está comprada.", texto)
        self.assertNotIn("far-3f9a", self.leeme())
        self.assertIn(f"- [Pintar la torre: dos manos](tareas/{t.id}.md) · Faro\n", (self.molino / "README.md").read_text())
        # un solo commit, con los dos archivos y los dos README
        (archivo, mensaje), k = self.subidas[-1]
        self.assertEqual(len(self.subidas), 1)
        self.assertEqual(Path(archivo), self.molino / "tareas" / f"{t.id}.md")
        self.assertEqual(set(map(Path, k["mas"])), {self.faro / "tareas" / "far-3f9a.md", self.faro / "README.md", self.molino / "README.md"})
        self.assertEqual(mensaje, f"tareas: far-3f9a → {t.id} (de proyectos/faro (obras) a proyectos/molino (obras))")
        # la dirección vieja la sigue nombrando
        self.assertEqual(st.obtener(self.ctx, "far-3f9a").id, t.id)
        self.assertEqual(objetos.ver(self.ctx, "tarea:far-3f9a").id, t.id)
        self.assertEqual(validar_tareas.validar(self.ctx, "obras/proyectos/molino").hallazgos, [])

    def test_con_el_mismo_prefijo_conserva_su_id(self):
        t = self.mover("far-3f9a", "obras/proyectos/faro/anexo", "")
        self.assertEqual((t.id, t.antes, t.sobre), ("far-3f9a", [], ["proyectos/faro/anexo"]))
        self.assertEqual(t.historia[-1].texto, "de proyectos/faro (obras) (far-3f9a) a proyectos/faro/anexo (obras)")
        self.assertTrue((self.faro / "anexo" / "tareas" / "far-3f9a.md").is_file())
        self.assertFalse((self.faro / "tareas" / "far-3f9a.md").exists())
        self.assertEqual(st.obtener(self.ctx, "far-3f9a").archivo, "obras/proyectos/faro/anexo/tareas/far-3f9a.md")

    def test_la_que_vuelve_recupera_su_id(self):
        original = (self.faro / "tareas" / "far-3f9a.md").read_text()
        alla = self.mover("far-3f9a", "obras/proyectos/molino")
        t = self.mover(alla.id, "obras/proyectos/faro", "se deshizo")
        self.assertEqual((t.id, t.antes, t.sobre), ("far-3f9a", [alla.id], ["proyectos/faro"]))
        self.assertEqual((self.faro / "tareas" / "far-3f9a.md").read_text().partition("## Historia")[0].replace(f"antes: {alla.id}\n", ""),
                         original.partition("## Historia")[0])
        self.assertFalse((self.molino / "tareas" / f"{alla.id}.md").exists())
        self.assertEqual(st.obtener(self.ctx, alla.id).id, "far-3f9a")  # la de allá la sigue nombrando
        # y una acción pedida con ese nombre le llega
        self.assertEqual(st.aplicar(self.ctx, alla.id, "editar", {"prioridad": "P1"}).id, "far-3f9a")

    #: lo que telar no conoce de un archivo: claves, una de varias líneas, un comentario, y una sección después de la historia
    RARA = ("---\n# lo de la obra\ntitulo: Pintar el muro\ncolor: blanco\nManos: 2\nestado: activa\n{quien}materiales:\n  - cal\n  - agua\n"
            "{dueno}: Faro\ncreada: 2026-10-01\n---\n\nVa con cal.\n\n\n<!-- medir antes -->\n\n## Historia\n\n- 2026-10-01 [creada] a mano\n\n## Medidas\n\n| alto | 3 |\n")
    QUIEN = "quien_la_tiene: agente\ncierra_cuando: está pintado\n"

    def lo_ajeno(self, texto: str) -> list[str]:
        return [x for x in texto.splitlines() if x.startswith(("# lo", "color", "Manos", "materiales", "  -", "<!--", "## Medidas", "| alto"))]

    def test_lo_que_telar_no_conoce_llega_igual_ida_y_vuelta(self):
        rara = self.RARA.format(quien=self.QUIEN + "sobre: proyectos/faro\n", dueno="dueno")
        for final in ("\n", "\r\n"):
            with self.subTest(final=final):
                archivo = self.faro / "tareas" / "far-aaaa.md"
                archivo.write_bytes(rara.replace("\n", final).encode())
                alla = self.mover("far-aaaa", "obras/proyectos/molino")
                texto = (self.molino / "tareas" / f"{alla.id}.md").read_bytes().decode()
                self.assertEqual(texto.count("\n"), texto.count(final))
                self.assertEqual(self.lo_ajeno(texto), self.lo_ajeno(rara))
                self.assertEqual(len(self.lo_ajeno(rara)), 9)
                self.assertEqual(self.mover(alla.id, "obras/proyectos/faro").id, "far-aaaa")
                vuelta = archivo.read_bytes().decode().replace("\r\n", "\n")
                # igual que antes, línea por línea, salvo por dónde estuvo y las dos mudanzas en su historia
                self.assertEqual([x for x in vuelta.splitlines() if not x.startswith("antes:") and "[mover]" not in x], rara.splitlines())
                self.assertEqual(vuelta.count("[mover]"), 2)

    def test_lo_que_telar_no_conoce_llega_de_la_carpeta_unica(self):
        rara = self.RARA.format(quien="", dueno="dueño")
        self.escribir({"casa/tareas/T8.md": rara})
        t = self.mover("T8", "obras/proyectos/molino")
        texto = (self.molino / "tareas" / f"{t.id}.md").read_text()
        self.assertEqual(self.lo_ajeno(texto), self.lo_ajeno(rara))
        self.assertIn("\ndueno: Faro\n", texto)  # las suyas, con el nombre que tienen en un proyecto
        # la que vive en otra máquina: el texto llega al borrarla
        self.escribir({"casa/tareas/T8.md": rara})
        vista = st.TareaConVersion(**{**st.obtener(self.ctx, "T8").model_dump(), "id": "T9"}).model_dump(mode="json")
        for borrada, aviso in (({"id": "T9", "contenido": rara}, ""), ({"id": "T9"}, "está en el git de servidor")):
            with self.subTest(aviso=aviso), \
                    mock.patch.object(st, "_alla", side_effect=lambda ctx, t: "servidor" if t is not None else ""), \
                    mock.patch.object(st, "_pedir_alla", side_effect=lambda ctx, en, argv, **k: vista if argv[1] == "ver" else borrada):
                t = self.mover("T9", "obras/proyectos/molino")
                texto = (self.molino / "tareas" / f"{t.id}.md").read_text()
                self.assertEqual(self.lo_ajeno(texto), ["<!-- medir antes -->"] if aviso else self.lo_ajeno(rara))
                self.assertEqual((bool(t.aviso), t.version), (bool(aviso), st.obtener(self.ctx, t.id).version))
                self.assertIn(aviso, t.aviso)

    def test_si_otra_tomo_su_id_tiene_uno_nuevo(self):
        alla = self.mover("far-3f9a", "obras/proyectos/molino")
        self.escribir({"casa/obras/proyectos/faro/tareas/far-3f9a.md": tarea("Otra")})
        t = self.mover(alla.id, "obras/proyectos/faro")
        self.assertRegex(t.id, r"^far-[0-9a-f]{4}$")
        self.assertNotEqual(t.id, "far-3f9a")

    def test_las_unidades_adonde_no_se_muda_ninguna(self):
        """`sin_tareas` de cada unidad: lo que la página dice antes de elegirla es lo que `mover` rechazaría."""
        self.escribir({"casa/obras/proyectos/pozo/README.md": "# Pozo\n", "casa/docs/README.md": "# Docs\n",
                       "casa/obras/archivo/README.md": "---\nprefijo_tareas: arc\n---\n# Archivo\n"})
        rutas = ["obras/proyectos/faro", "obras/proyectos/molino", "obras/proyectos/faro/anexo", "obras/proyectos/faro/README.md",
                 "obras/proyectos/pozo", "obras/archivo", "docs"]
        no = mod.sin_tareas(self.ctx.config, rutas)
        self.assertEqual(no, {"obras/proyectos/pozo": "falta el prefijo en su README",
                              "obras/archivo": "su carpeta no lleva tareas", "docs": "su repositorio no lleva tareas"})
        for ruta in no:
            with self.subTest(ruta), self.codigo(422):
                self.mover("far-3f9a", ruta)
        from telar.servicios import proyectos

        self.assertEqual({p.ruta: getattr(p, "sin_tareas", "") for p in proyectos.lista(self.ctx).proyectos},
                         {"obras/proyectos/faro": "", "obras/proyectos/molino": "", "obras/proyectos/pozo": no["obras/proyectos/pozo"]})

    def test_su_fila_dice_donde_vive_y_como_se_llamaba(self):
        from telar.ordenes import _comun, pendientes

        def filas():
            return {f["id"]: f for f in pendientes.de_proveedores(self.ctx, _comun.tejer(self.ctx), __import__("datetime").date.today())[0]}

        f = filas()
        self.assertEqual((f["far-3f9a"]["carpeta"], f["far-3f9a"].get("antes")), ("obras/proyectos/faro", None))
        self.assertNotIn("carpeta", f["T7"])  # la de la carpeta única dice su proyecto: se escribe
        t = self.mover("far-3f9a", "obras/proyectos/molino")
        self.assertEqual({k: filas()[t.id][k] for k in ("carpeta", "antes", "proyecto")},
                         {"carpeta": "obras/proyectos/molino", "antes": ["far-3f9a"], "proyecto": "obras/proyectos/molino"})

    def test_desde_la_carpeta_unica(self):
        t = self.mover("T7", "obras/proyectos/molino", "es del molino")
        self.assertEqual((t.antes, t.titulo, t.sobre), (["T7"], "Comprar pan", ["proyectos/molino"]))
        self.assertFalse((self.casa / "tareas" / "T7.md").exists())
        self.assertEqual(st.obtener(self.ctx, "T7").id, t.id)
        # dos repositorios: un commit en cada uno, con el mismo mensaje
        self.assertEqual([Path(a[0]) for a, _ in self.subidas], [self.molino / "tareas" / f"{t.id}.md", self.casa / "tareas" / "T7.md"])
        self.assertEqual(len({a[1] for a, _ in self.subidas}), 1)

    def test_desde_la_carpeta_unica_de_otra_maquina(self):
        vista = st.obtener(self.ctx, "T7").model_dump(mode="json")
        for respuesta, aviso in ((None, ""), (ErrorDeServicio("viven en servidor y no respondió", 502), "T7 sigue viva en servidor")):
            with self.subTest(aviso=aviso), \
                    mock.patch.object(st, "_alla", side_effect=lambda ctx, t: "servidor" if t is not None else ""), \
                    mock.patch.object(st, "_pedir_alla", side_effect=lambda ctx, en, argv, **k: vista if argv[1] == "ver" else (
                        _ for _ in ()).throw(respuesta) if respuesta else {"id": "T7", "direccion": "tarea:T7"}) as pide:
                t = self.mover("T7", "obras/proyectos/molino")
                self.assertEqual(pide.call_args.args[2][:3], ["tarea", "borrar", "T7"])  # el borrar de siempre, por el bus
                self.assertIn(aviso, t.aviso)
                self.assertEqual(t.antes, ["T7"])
        # si allá cambió desde que se leyó, no se muda: no quedan dos
        antes = set((self.molino / "tareas").iterdir())
        with mock.patch.object(st, "_alla", side_effect=lambda ctx, t: "servidor" if t is not None else ""), \
                mock.patch.object(st, "_pedir_alla", side_effect=lambda ctx, en, argv, **k: vista if argv[1] == "ver" else (
                    _ for _ in ()).throw(ErrorDeServicio("cambió", 409))), self.codigo(409, "no se mudó"):
            self.mover("T7", "obras/proyectos/molino")
        self.assertEqual(set((self.molino / "tareas").iterdir()), antes)

    def test_a_otro_repositorio(self):
        otro = self.casa / "otro"
        self.escribir({"casa/otro/.telar/tareas.yaml": "version: 1\ncarpetas: [\"**/tareas\"]\n",
                       "casa/otro/proyectos/pozo/README.md": "---\nprefijo_tareas: poz\n---\n# Pozo\n\n## Pendientes\n",
                       "casa/obras/proyectos/faro/tareas/far-3f9a.md": UNA.replace(
                           "sobre: proyectos/faro", "sobre: proyectos/faro, proyectos/faro/reuniones/acta.md, pipedrive:12")})
        git(otro, "init", "-q", "-b", "main")
        config = Path(os.environ["TELAR_CONFIG"])
        config.write_text(config.read_text().replace('[repos.obras]\nruta = "obras"\n', '[repos.obras]\nruta = "obras"\n[repos.otro]\nruta = "otro"\n'))
        from telar.cli import Contexto
        from telar.config import cargar

        self.ctx = Contexto(config=cargar(None))
        t = self.mover("far-3f9a", "otro/proyectos/pozo")
        self.assertRegex(t.id, r"^poz-")
        self.assertEqual((t.repo, t.sobre), ("otro", ["proyectos/pozo", "pipedrive:12"]))
        self.assertIn("sin proyectos/faro/reuniones/acta.md en sobre: no están en otro", t.historia[-1].texto)
        self.assertEqual([Path(a[0]) for a, _ in self.subidas],
                         [otro / "proyectos" / "pozo" / "tareas" / f"{t.id}.md", self.faro / "tareas" / "far-3f9a.md"])
        self.assertEqual([tuple(map(Path, k["mas"])) for _, k in self.subidas],
                         [(otro / "proyectos" / "pozo" / "README.md",), (self.faro / "README.md",)])

    def test_si_el_origen_no_se_puede_borrar_no_quedan_dos(self):
        from telar.tipos.carpeta import ErrorDeVersion

        borrar = mod.CarpetaDeTareas.borrar

        def falla(carpeta, id, **k):
            if id == "far-3f9a":
                raise ErrorDeVersion(id, "a", "b")
            return borrar(carpeta, id, **k)

        antes = {p: p.read_bytes() for p in self.obras.rglob("*") if p.is_file() and ".git" not in p.parts}
        with mock.patch.object(mod.CarpetaDeTareas, "borrar", falla), self.codigo(409):
            self.mover("far-3f9a", "obras/proyectos/molino")
        self.assertEqual(antes, {p: p.read_bytes() for p in self.obras.rglob("*") if p.is_file() and ".git" not in p.parts})
        self.assertEqual(self.subidas, [])

    def test_lo_que_no_se_muda(self):
        version = st.obtener(self.ctx, "far-3f9a").version
        for a, codigo, dice in (("", 422, "¿adónde?"), ("no/esta", 422, "no encuentro"), ("docs", 422, "no declara"),
                                ("obras/proyectos/faro", 409, "ya vive en proyectos/faro")):
            with self.subTest(a=a), self.codigo(codigo, dice):
                self.mover("far-3f9a", a)
        with self.codigo(409, "cambió desde que se leyó"):
            self.mover("far-3f9a", "obras/proyectos/molino", version="otra")
        with self.codigo(422, "no otra"):
            st.mover(self.ctx, "far-3f9a", {"a": "obras/proyectos/molino", "otra": 1})
        self.assertEqual(st.obtener(self.ctx, "far-3f9a").version, version)

    def test_por_su_direccion(self):
        o = objetos.ver(self.ctx, "tarea:far-3f9a")
        self.assertIn("mover", [x.nombre for x in o.acciones])
        h = objetos.hacer(self.ctx, "tarea:far-3f9a", "mover", {"a": "obras/proyectos/molino"})
        self.assertTrue(h.objeto.id.startswith("mol-"))
        self.assertEqual(h.resultado["texto"], f"far-3f9a es ahora tarea:{h.objeto.id}")
        with self.codigo(409, "es una casilla"):
            objetos.hacer(self.ctx, "tarea:c-1a2b3c", "mover", {"a": "obras/proyectos/molino"})


class CasillasQueCopian(Dos):
    """Una casilla que copia una tarea con archivo (por su id o por el código con que empieza): a_archivo se niega, y se
    marca o se une a mano (telar.casilla_copia)."""

    LEEME = ("---\nprefijo_tareas: far\n---\n# Faro\n\n## Pendientes\n\n"
             "- [Pintar la torre: dos manos](tareas/far-3f9a.md) · Faro\n"
             "- [ ] @Ana Pérez: T12: Llamar al herrero\n"
             "  el número está en la ficha\n"
             "- [ ] @Ana Pérez: Pintar la torre: dos manos <!-- id: far-3f9a -->\n"
             "- [ ] @Ana Pérez: medir el alcance <!-- id: c-1a2b3c -->\n"
             "- [ ] @Ana Pérez: Comprar pan, el integral <!-- id: T7 -->\n"
             "\n## Notas\n\nNada.\n")
    T12 = "tarea:obras/proyectos/faro:1"
    FAR = "tarea:obras/proyectos/faro:far-3f9a"
    T7 = "tarea:obras/proyectos/faro:T7"

    def setUp(self):
        super().setUp()
        self.escribir({"casa/tareas/T12.md": "---\ntitulo: Llamar al herrero\nestado: hecha\ncerrada: 2026-10-02\n---\n",
                       "casa/obras/proyectos/faro/README.md": self.LEEME})

    def hacer(self, direccion: str, accion: str, **params):
        return objetos.hacer(self.ctx, direccion, accion, params)

    def test_se_ven_y_no_ofrecen_pasar_a_un_archivo(self):
        for direccion, motivo in ((self.T12, "copia la tarea T12"), (self.FAR, "copia la tarea far-3f9a"),
                                  (self.T7, "copia la tarea T7"), ("tarea:c-1a2b3c", None)):
            with self.subTest(direccion):
                o = objetos.ver(self.ctx, direccion)
                nombres = [a.nombre for a in o.acciones]
                self.assertEqual(o.campos.get("fuera_de_formato"), motivo)
                self.assertEqual(("unir" in nombres, "a_archivo" in nombres), (motivo is not None, motivo is None))
        # una que se mudó: su id de antes también es una copia
        self.escribir({"casa/obras/proyectos/faro/tareas/far-4444.md": UNA.replace("prioridad: 1\n", "prioridad: 1\nantes: T672\n"),
                       "casa/obras/proyectos/faro/README.md": self.LEEME.replace("id: T7", "id: T672")})
        self.assertEqual(objetos.ver(self.ctx, "tarea:obras/proyectos/faro:T672").campos["fuera_de_formato"], "copia la tarea T672")

    def test_a_archivo_se_niega_sin_escribir(self):
        n = len(list((self.faro / "tareas").iterdir()))
        with self.codigo(409, "copia tarea:T12 (hecha): pasarla a un archivo haría otra igual. Márcala (completar) o únela"):
            self.hacer(self.T12, "a_archivo")
        with self.codigo(409, "copia tarea:far-3f9a (activa)"):
            self.hacer(self.FAR, "a_archivo")
        self.assertEqual((self.leeme(), len(list((self.faro / "tareas").iterdir())), self.subidas), (self.LEEME, n, []))

    def test_completar_solo_si_la_tarea_ya_se_cerro(self):
        with self.codigo(409, "copia tarea:far-3f9a (activa), que sigue abierta: marcarla diría que se hizo"):
            self.hacer(self.FAR, "completar")
        self.assertEqual(self.leeme(), self.LEEME)
        self.hacer(self.T12, "completar")
        self.assertIn("- [x] @Ana Pérez: T12: Llamar al herrero", self.leeme())

    def test_unir_una_cerrada_la_saca_y_lo_suyo_va_a_la_historia(self):
        h = self.hacer(self.T12, "unir")
        self.assertEqual((h.objeto.id, h.resultado["nota"], h.resultado["linea"]), ("T12", True, ""))
        t = st.obtener(self.ctx, "T12")
        self.assertEqual((t.historia[-1].tipo, t.historia[-1].texto),
                         ("nota", "de la casilla de obras/proyectos/faro/README.md: el número está en la ficha"))
        self.assertEqual(self.leeme(), self.LEEME.replace("- [ ] @Ana Pérez: T12: Llamar al herrero\n  el número está en la ficha\n", ""))
        self.assertEqual([a[1] for a, _ in self.subidas][-1], "tareas: una casilla de obras/proyectos/faro/README.md se une a T12")

    def test_unir_una_abierta_deja_el_indice(self):
        # el índice ya la tiene: la casilla sale, y como dice lo mismo que la tarea, nada va a la historia
        antes = st.obtener(self.ctx, "far-3f9a").historia
        h = self.hacer(self.FAR, "unir")
        self.assertEqual((h.resultado["nota"], h.resultado["linea"]), (False, ""))
        self.assertEqual(st.obtener(self.ctx, "far-3f9a").historia, antes)
        self.assertEqual(self.leeme(), self.LEEME.replace("- [ ] @Ana Pérez: Pintar la torre: dos manos <!-- id: far-3f9a -->\n", ""))
        # sin su línea en el índice, la casilla se vuelve esa línea
        self.escribir({"casa/obras/proyectos/faro/README.md": self.LEEME.replace("- [Pintar la torre: dos manos](tareas/far-3f9a.md) · Faro\n", "")})
        h = self.hacer(self.FAR, "unir")
        self.assertEqual(h.resultado["linea"], "- [Pintar la torre: dos manos](tareas/far-3f9a.md) · Faro")
        self.assertEqual(self.leeme(), self.LEEME.replace("- [Pintar la torre: dos manos](tareas/far-3f9a.md) · Faro\n", "").replace(
            "- [ ] @Ana Pérez: Pintar la torre: dos manos <!-- id: far-3f9a -->", "- [Pintar la torre: dos manos](tareas/far-3f9a.md) · Faro"))

    def test_unir_fuera_de_su_readme_la_nombra(self):
        h = self.hacer(self.T7, "unir")
        self.assertEqual(h.resultado["linea"], "- Comprar pan · tarea:T7")
        self.assertIn("<!-- id: c-1a2b3c -->\n- Comprar pan · tarea:T7\n\n## Notas", self.leeme())
        self.assertEqual(st.obtener(self.ctx, "T7").historia[-1].texto,
                         "de la casilla de obras/proyectos/faro/README.md: Comprar pan, el integral")
        # la de un proyecto, en el README de otro
        molino = "---\nprefijo_tareas: mol\n---\n# Molino\n\n## Pendientes\n\n- [ ] @Ana Pérez: far-3f9a: la torre del molino\n"
        self.escribir({"casa/obras/proyectos/molino/README.md": molino})
        h = self.hacer("tarea:obras/proyectos/molino:1", "unir")
        self.assertEqual((self.obras / "proyectos" / "molino" / "README.md").read_text(),
                         molino.replace("- [ ] @Ana Pérez: far-3f9a: la torre del molino", "- Pintar la torre: dos manos · tarea:far-3f9a"))
        self.assertEqual(st.obtener(self.ctx, "far-3f9a").historia[-1].texto,
                         "de la casilla de obras/proyectos/molino/README.md: la torre del molino")

    def test_lo_que_no_se_une(self):
        with self.codigo(422, "no copia ninguna tarea"):
            self.hacer("tarea:c-1a2b3c", "unir")
        with self.codigo(422, "lleva con"):
            self.hacer(self.T12, "unir", otra="x")
        self.escribir({"casa/obras/proyectos/faro/README.md": self.LEEME.replace("  el número está en la ficha\n", "  - [ ] una adentro\n")})
        with self.codigo(409, "tiene casillas adentro"):
            self.hacer(self.T12, "unir")
        self.assertEqual(st.obtener(self.ctx, "T12").historia, [])

    def test_validar_las_dice(self):
        r = validar_tareas.validar(self.ctx, "obras/proyectos/faro")
        self.assertEqual([(h.id, h.comprobacion, h.motivo) for h in r.hallazgos if h.motivo.startswith("línea")], [
            ("T12", 5, "línea 9: una casilla copia tarea:T12 (hecha): márcala (completar) o únela (unir)"),
            ("far-3f9a", 5, "línea 11: una casilla copia tarea:far-3f9a (activa): únela (unir): la tarea sigue abierta"),
            ("T7", 5, "línea 13: una casilla copia tarea:T7 (activa): únela (unir): la tarea sigue abierta")])
        self.assertEqual(r.sin_comprobar, [])


class IndiceEntero(Dos):
    """`telar tareas indice`: el índice de cada README, al día desde los archivos de sus tareas."""

    BLOQUE = ("- [ ] @Ana Pérez: medir el alcance <!-- id: c-1a2b3c -->\n"
              "- [La torre vieja](tareas/far-3f9a.md) · Faro\n"
              "- [Lámpara](tareas/far-0001.md) — la de la punta, ver el acta\n"
              "\n- [Vieja](tareas/far-0002.md)\n\n"
              "- [Fantasma](tareas/far-9999.md)\n")

    def setUp(self):
        super().setUp()
        self.escribir({
            "casa/obras/proyectos/faro/tareas/far-0001.md": tarea("Lámpara nueva"),
            "casa/obras/proyectos/faro/tareas/far-0002.md": tarea("Vieja", estado="hecha"),
            "casa/obras/proyectos/faro/tareas/far-0004.md": tarea("Cuarta", creada="2026-10-04"),
            "casa/obras/proyectos/faro/tareas/far-0003.md": tarea("Tercera", creada="2026-10-03"),
            "casa/obras/proyectos/faro/README.md": self.readme(self.BLOQUE)})

    def readme(self, bloque: str) -> str:
        return f"---\nprefijo_tareas: far\n---\n# Faro\n\nUn faro.\n\n## Pendientes\n\n{bloque}\n## Estado\n\nEn obra.\n"

    def test_lo_rehace_desde_los_archivos(self):
        codigo, salida, _ = self.correr("tareas", "indice", "obras")
        self.assertEqual(codigo, 0, salida)
        self.assertEqual(self.leeme(), self.readme(
            "- [ ] @Ana Pérez: medir el alcance <!-- id: c-1a2b3c -->\n"
            "- [Tercera](tareas/far-0003.md) · Faro\n"                          # las que faltaban, en su lugar por id: antes
            "- [Cuarta](tareas/far-0004.md) · Faro\n"                           # de la primera mayor, sin reordenar lo demás
            "- [Pintar la torre: dos manos](tareas/far-3f9a.md) · Faro\n"   # con la forma de telar: desde su archivo
            "- [Lámpara](tareas/far-0001.md) — la de la punta, ver el acta\n"  # escrita a mano: se queda donde está
            "\n"                                                                # la cerrada sale, sin dos líneas en blanco
            "- [Fantasma](tareas/far-9999.md)\n"))                              # no es de ninguna: se deja, y se dice
        self.assertIn("2 agregadas, 1 quitadas, 1 reescritas", salida)
        self.assertIn("far-9999", salida)
        self.assertEqual([a[1] for a, _ in self.subidas], ["tareas: el índice de proyectos/faro"])
        # otra vez: ya está al día, y no escribe nada
        self.subidas.clear()
        self.assertIn("al día", self.correr("tareas", "indice", "obras")[1])
        self.assertEqual(self.subidas, [])
        self.assertEqual(validar_tareas.validar(self.ctx, "obras/proyectos/faro").hallazgos[0].id, "far-9999")

    def test_un_choque_de_git_dentro_del_indice_se_resuelve(self):
        self.escribir({"casa/obras/proyectos/faro/README.md": self.readme(
            "- [La torre](tareas/far-3f9a.md) · Faro\n<<<<<<< HEAD\n- [Tercera](tareas/far-0003.md) · Faro\n"
            "||||||| base\n=======\n- [Cuarta](tareas/far-0004.md) · Faro\n- [La torre](tareas/far-3f9a.md) · Faro\n"
            ">>>>>>> otra\n")})
        (self.obras / ".git" / "MERGE_HEAD").write_text("0" * 40 + "\n")  # a medias de un merge: solo escribe
        r = indice_tareas.regenerar(self.ctx, "obras/proyectos/faro")
        x = r.indices[0]
        self.assertEqual((x.estado, x.choques), ("reescrito", "resueltos"))
        self.assertEqual(self.leeme(), self.readme(
            "- [Lámpara nueva](tareas/far-0001.md) · Faro\n- [Pintar la torre: dos manos](tareas/far-3f9a.md) · Faro\n"
            "- [Tercera](tareas/far-0003.md) · Faro\n- [Cuarta](tareas/far-0004.md) · Faro\n"))
        self.assertEqual(x.sigue, "está a medias de un merge: git add proyectos/faro/README.md y git commit")
        self.assertEqual(self.subidas, [])

    def test_en_un_indice_ordenado_cada_una_entra_en_su_lugar(self):
        self.escribir({"casa/obras/proyectos/faro/tareas/far-0001.md": tarea("Primera"),
                       "casa/obras/proyectos/faro/tareas/far-0002.md": tarea("Segunda"),
                       "casa/obras/proyectos/faro/README.md": self.readme(
                           "- [ ] @Ana Pérez: medir el alcance <!-- id: c-1a2b3c -->\n"
                           "- [Primera](tareas/far-0001.md) · Faro\n- [Pintar la torre: dos manos](tareas/far-3f9a.md) · Faro\n")})
        indice_tareas.regenerar(self.ctx, "obras/proyectos/faro")
        self.assertEqual(self.leeme(), self.readme(
            "- [ ] @Ana Pérez: medir el alcance <!-- id: c-1a2b3c -->\n"
            "- [Primera](tareas/far-0001.md) · Faro\n- [Segunda](tareas/far-0002.md) · Faro\n"
            "- [Tercera](tareas/far-0003.md) · Faro\n- [Cuarta](tareas/far-0004.md) · Faro\n"
            "- [Pintar la torre: dos manos](tareas/far-3f9a.md) · Faro\n"))
        self.assertEqual(validar_tareas.validar(self.ctx, "obras/proyectos/faro").hallazgos, [])

    def test_un_choque_fuera_o_sin_bloque_no_se_toca(self):
        fuera = self.readme(self.BLOQUE).replace("Un faro.", "<<<<<<< HEAD\nUn faro.\n=======\nEl faro.\n>>>>>>> otra")
        self.escribir({"casa/obras/proyectos/faro/README.md": fuera})
        codigo, salida, _ = self.correr("tareas", "indice", "obras/proyectos/faro")
        self.assertEqual((codigo, self.leeme()), (1, fuera))
        self.assertIn("choques de git fuera del índice", salida)
        self.escribir({"casa/obras/proyectos/faro/README.md": "# Faro\n\nSin índice.\n"})
        self.assertEqual(indice_tareas.regenerar(self.ctx, "obras/proyectos/faro").indices[0].estado, "sin-bloque")
        self.assertEqual(self.leeme(), "# Faro\n\nSin índice.\n")
        self.assertEqual(self.subidas, [])

    def test_doctor_avisa_si_el_repositorio_no_marca_el_driver(self):
        from telar.ordenes import doctor

        avisos = doctor._indice_sin_driver(mod.lugares(self.ctx.config)[0])
        self.assertEqual(len(avisos), 1)
        self.assertIn("merge=telar-indice", json.dumps(avisos, ensure_ascii=False))
        self.escribir({"casa/obras/.gitattributes": "README.md merge=telar-indice\n"})
        self.assertEqual(doctor._indice_sin_driver(mod.lugares(self.ctx.config)[0]), [])

    def test_doctor_avisa_si_las_tareas_no_marcan_el_suyo(self):
        from telar.ordenes import doctor

        self.escribir({"casa/obras/.gitattributes": "README.md merge=telar-indice\n"})
        avisos = doctor._tareas_sin_driver(mod.lugares(self.ctx.config)[0])
        self.assertEqual(len(avisos), 1)
        self.assertIn("agrega `**/tareas/*-????.md merge=telar-tarea` al .gitattributes", avisos[0]["arreglo"])
        # la línea que propone marca las tareas y no el README, venga antes o después de la suya
        self.escribir({"casa/obras/.gitattributes": "README.md merge=telar-indice\n**/tareas/*-????.md merge=telar-tarea\n"})
        self.assertEqual(doctor._tareas_sin_driver(mod.lugares(self.ctx.config)[0]), [])
        self.assertEqual(doctor._indice_sin_driver(mod.lugares(self.ctx.config)[0]), [])


if __name__ == "__main__":
    unittest.main()
