"""Lo que muestra el visor de la página: la carpeta de un hilo y sus archivos (`doc:<hilo>`), un archivo de la raíz o de
fuera de ella (`arch:<ruta>`, de solo lectura), lo secreto que no, el de otra máquina y lo que no está donde se pidió,
buscado en las otras."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar.servicios import documentos


class LaCarpetaDeUnHilo(Prueba):
    def setUp(self):
        super().setUp()
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        raiz = Path(d.name)
        self.base = raiz / "faro"
        (self.base / "docs").mkdir(parents=True)
        (self.base / "README.md").write_text("# Faro\n")
        (self.base / "docs" / "notas.txt").write_text("hola")
        (self.base / ".oculto").write_text("no")
        (self.base / "foto.bin").write_bytes(b"\x00\x01")
        (raiz / "secreto.txt").write_text("no")
        os.symlink(raiz / "secreto.txt", self.base / "atajo.txt")
        hilo = {"ruta": str(self.base), "vinculado": True, "ficha": {"titulo": "Faro", "documento": str(self.base / "README.md")}}
        p = mock.patch("telar.servicios.fichas.ficha", return_value=SimpleNamespace(hilo=hilo))
        p.start()
        self.addCleanup(p.stop)

    def test_su_documento_y_la_lista_sin_ocultos(self):
        d = documentos.documento(None, "faro")
        self.assertEqual((d.titulo, d.archivo, d.markdown, d.subir), ("Faro", "README.md", "# Faro\n", None))
        self.assertEqual([a.nombre for a in d.archivos], ["docs/", "atajo.txt", "foto.bin", "README.md"])

    def test_otra_carpeta_un_texto_y_un_binario(self):
        d = documentos.documento(None, "faro", "docs/notas.txt")
        self.assertEqual((d.carpeta, d.archivo, d.texto, d.subir), ("docs", "docs/notas.txt", "hola", "."))
        b = documentos.documento(None, "faro", "foto.bin")
        # un binario es el estado de lo que no se muestra, con qué bajarlo, y no un texto que lo dice
        self.assertEqual((b.falla.caso, b.texto, b.bytes), ("binario", "", 2))
        self.assertIn("binario", b.error)
        self.assertEqual(b.descarga, str((self.base / "foto.bin").resolve()))

    def test_lo_que_sale_de_la_carpeta_se_lee_como_cualquier_archivo(self):
        ctx = SimpleNamespace(config=SimpleNamespace(raiz=self.base.parent / "no-hay", apps=()))
        for ruta in ("../secreto.txt", "docs/../../secreto.txt", "atajo.txt"):
            d = documentos.documento(ctx, "faro", ruta)
            self.assertEqual((d.error, d.texto, d.hilo), ("", "no", ""), ruta)

    def test_uno_que_no_esta(self):
        d = documentos.documento(None, "faro", "docs/no-hay/nada.md")
        self.assertEqual((d.error, d.falla.caso, d.falla.ruta, d.falla.carpeta), ("docs no tiene no-hay/", "no-existe", "docs/no-hay/nada.md", "docs"))


class UnArchivoDeLaRaiz(Prueba):
    """Sin hilo: un archivo o una carpeta cualquiera del repositorio (lo que abre el dashboard), sin salir de él."""

    def setUp(self):
        super().setUp()
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.raiz = Path(d.name) / "repo"
        (self.raiz / "proyectos" / "faro").mkdir(parents=True)
        (self.raiz / "proyectos" / "faro" / "README.md").write_text("# Faro\n")
        (self.raiz / "proyectos" / "faro" / "plano.pdf").write_bytes(b"%PDF\x00binario")
        (Path(d.name) / "secreto.txt").write_text("no")
        self.ctx = SimpleNamespace(config=SimpleNamespace(raiz=self.raiz, apps=()))

    def test_un_archivo_por_su_ruta_absoluta_o_relativa(self):
        for ruta in (str(self.raiz / "proyectos" / "faro" / "README.md"), "proyectos/faro/README.md"):
            d = documentos.documento(self.ctx, "", ruta)
            self.assertEqual((d.titulo, d.archivo, d.markdown, d.error), ("proyectos/faro/README.md", "proyectos/faro/README.md", "# Faro\n", ""))

    def test_una_carpeta_y_lo_que_no_es_texto_se_baja(self):
        d = documentos.documento(self.ctx, "", "proyectos/faro")
        self.assertEqual([a.nombre for a in d.archivos], ["plano.pdf", "README.md"])
        b = documentos.documento(self.ctx, "", "proyectos/faro/plano.pdf")
        self.assertEqual(b.descarga, str((self.raiz / "proyectos" / "faro" / "plano.pdf").resolve()))
        from telar.servicios import archivos
        self.assertEqual(archivos.para_bajar(self.ctx, b.descarga).name, "plano.pdf")

    def test_fuera_de_la_raiz_se_lee_y_no_se_guarda(self):
        (self.raiz.parent / "notas.md").write_text("# Notas\n")
        d = documentos.documento(self.ctx, "", "../notas.md")
        self.assertEqual((d.error, d.markdown, d.titulo, d.archivo), ("", "# Notas\n", "notas.md", documentos._nombrar(self.raiz.parent.resolve() / "notas.md")))
        self.assertIn("fuera de la raíz", d.solo_lectura)
        self.assertTrue(d.version)
        # se recorre desde su carpeta, y hacia arriba
        self.assertEqual(d.carpeta, documentos._nombrar(self.raiz.parent.resolve()))
        self.assertEqual(d.subir, documentos._nombrar(self.raiz.parent.resolve().parent))
        self.assertIn("repo/", [a.nombre for a in d.archivos])
        from telar.servicios import archivos
        self.assertEqual(archivos.para_bajar(self.ctx, str(self.raiz.parent / "secreto.txt")).name, "secreto.txt")

    def test_lo_secreto_no(self):
        casa = self.raiz.parent / "casa"
        (casa / ".ssh").mkdir(parents=True)
        (casa / ".ssh" / "id_ed25519").write_text("llave")
        (self.raiz / ".env").write_text("A=1")
        with mock.patch.dict(os.environ, {"HOME": str(casa)}):
            for ruta in ("~/.ssh/id_ed25519", "~/.ssh", ".env"):
                d = documentos.documento(self.ctx, "", ruta)
                self.assertEqual((d.falla.caso, d.markdown, d.texto, d.archivos), ("secreto", "", "", []), ruta)
            self.assertIn("~/.ssh", documentos.documento(self.ctx, "", "~/.ssh/id_ed25519").error)
            # la carpeta personal no lista la de las llaves (está oculta)
            d = documentos.documento(self.ctx, "", str(casa))
            self.assertNotIn(".ssh/", [a.nombre for a in d.archivos])

    def test_uno_que_no_esta_dice_la_carpeta_mas_cercana(self):
        d = documentos.documento(self.ctx, "", "proyectos/faro/borradores/x.md")
        self.assertEqual((d.error, d.falla.caso, d.falla.ruta, d.falla.carpeta),
                         ("proyectos/faro no tiene borradores/", "no-existe", "proyectos/faro/borradores/x.md", "proyectos/faro"))
        d = documentos.documento(self.ctx, "", "proyectos/faro/x.md")
        self.assertEqual(d.error, "proyectos/faro no tiene un archivo con ese nombre")
        self.assertEqual(documentos.documento(self.ctx, "", "nada.md").error, "la raíz no tiene un archivo con ese nombre")
        d = documentos.documento(self.ctx, "", "/no-hay-esto/x.md")
        self.assertEqual((d.falla.caso, d.falla.carpeta), ("no-existe", "/"))


class LaCarpetaDeUnHiloFueraDeLaRaiz(Prueba):
    """Sin hilo, una ruta que escribió el agente de un hijo con rama: en su worktree, fuera de la raíz. Se muestra y
    se recorre sin salir del worktree; las rutas vuelven enteras, para pedirlas de nuevo."""

    def setUp(self):
        super().setUp()
        from telar import estado as mod_estado

        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        base = Path(d.name).resolve()
        self.raiz = base / "vida"
        (self.raiz / "docs").mkdir(parents=True)
        (self.raiz / "docs" / "oauth.md").write_text("el de la raíz")
        self.wt = base / "worktrees" / "faro-base"
        (self.wt / "docs").mkdir(parents=True)
        (self.wt / "README.md").write_text("# Faro\n")
        (self.wt / "docs" / "oauth.md").write_text("# OAuth\n")
        (base / "secreto.txt").write_text("no")
        os.symlink(base / "secreto.txt", self.wt / "docs" / "atajo.txt")
        self.ctx = SimpleNamespace(config=SimpleNamespace(raiz=self.raiz, apps=(), estado=base / "estado"))
        mod_estado.abrir(self.ctx.config).anotar_rama("Base", {"rama": "base", "base": "main", "ruta": str(self.wt)})
        self.afuera = base / "secreto.txt"

    def test_absoluta_o_relativa_desde_la_raiz(self):
        for ruta in (str(self.wt / "docs" / "oauth.md"), "../worktrees/faro-base/docs/oauth.md"):
            d = documentos.documento(self.ctx, "", ruta)
            self.assertEqual((d.error, d.titulo, d.markdown), ("", "faro-base/docs/oauth.md", "# OAuth\n"), ruta)
            self.assertEqual((d.carpeta, d.archivo, d.subir), (str(self.wt / "docs"), str(self.wt / "docs" / "oauth.md"), str(self.wt)))
            self.assertEqual([a.ruta for a in d.archivos], [str(self.wt / "docs" / "atajo.txt"), str(self.wt / "docs" / "oauth.md")])

    def test_se_sube_hasta_el_worktree_y_no_mas(self):
        d = documentos.documento(self.ctx, "", str(self.wt))
        self.assertEqual((d.titulo, d.subir, [a.nombre for a in d.archivos]), ("faro-base", None, ["docs/", "README.md"]))
        # lo de la raíz sigue como siempre: relativo a ella
        r = documentos.documento(self.ctx, "", "docs/oauth.md")
        self.assertEqual((r.titulo, r.archivo, r.markdown), ("docs/oauth.md", "docs/oauth.md", "el de la raíz"))

    def test_afuera_y_un_enlace_que_sale_se_leen_desde_su_carpeta(self):
        for ruta in (str(self.afuera), str(self.wt / "docs" / "atajo.txt")):
            d = documentos.documento(self.ctx, "", ruta)
            self.assertEqual((d.error, d.texto, d.archivo, d.titulo), ("", "no", str(self.afuera), "secreto.txt"), ruta)
        d = documentos.documento(self.ctx, "", str(self.wt.parent))
        self.assertEqual((d.error, [a.nombre for a in d.archivos], d.subir), ("", ["faro-base/"], str(self.wt.parent.parent)))
        self.assertEqual(documentos.documento(self.ctx, "", "/").subir, None)


class UnDocumentoDeOtraMaquina(Prueba):
    """«servidor:ruta»: lo arma el nodo de allá, y sus rutas vuelven con la máquina delante."""

    def setUp(self):
        super().setUp()
        self.ctx = SimpleNamespace(config=SimpleNamespace(raiz=Path("/no-existe"), apps=(),
                                                          bus=SimpleNamespace(url="nats://x", maquina="laptop")))

    def _con(self, respuesta):
        from telar import bus

        return mock.patch.object(bus, "hay_bus", return_value=True), mock.patch.object(bus, "pedir", return_value=respuesta)

    def test_con_su_carpeta(self):
        alla = documentos.Documento(hilo="", titulo="faro-base/docs/oauth.md", carpeta="~/worktrees/faro-base/docs",
                                    archivo="~/worktrees/faro-base/docs/oauth.md", subir="~/worktrees/faro-base",
                                    archivos=[documentos.Entrada(nombre="oauth.md", ruta="~/worktrees/faro-base/docs/oauth.md")],
                                    markdown="# OAuth\n", descarga="/home/n/x.bin")
        hay, pedir = self._con({"ok": True, "documento": alla.model_dump()})
        with hay, pedir as p:
            d = documentos.documento(self.ctx, "", "servidor:../worktrees/faro-base/docs/oauth.md")
        self.assertEqual(p.call_args.args[1:4], ("servidor", "archivo-leer", {"ruta": "../worktrees/faro-base/docs/oauth.md", "documento": True}))
        self.assertEqual((d.titulo, d.maquina, d.archivo, d.subir, d.descarga),
                         ("faro-base/docs/oauth.md · en servidor", "servidor", "servidor:~/worktrees/faro-base/docs/oauth.md",
                          "servidor:~/worktrees/faro-base", "servidor:/home/n/x.bin"))
        self.assertEqual([a.ruta for a in d.archivos], ["servidor:~/worktrees/faro-base/docs/oauth.md"])

    def test_un_nodo_de_antes_da_solo_el_archivo(self):
        hay, pedir = self._con({"ok": True, "archivo": {"ruta": "/home/n/vida/docs/x.md", "texto": "lejos", "mtime": 1.0, "recortado": True}})
        with hay, pedir:
            d = documentos.documento(self.ctx, "", "servidor:docs/x.md")
        self.assertEqual((d.titulo, d.archivo, d.markdown, d.archivos, d.subir),
                         ("x.md · en servidor", "servidor:/home/n/vida/docs/x.md", "lejos", [], None))
        self.assertIn("más largo", d.aviso)

    def test_lo_que_no_pudo_leer_lo_dice(self):
        hay, pedir = self._con({"ok": False, "error": "fuera", "codigo": 403})
        with hay, pedir:
            self.assertEqual(documentos.documento(self.ctx, "", "servidor:/etc/passwd").error, "fuera")


class LaEntradaDeTelar(Prueba):
    """La carpeta de entrada (`[bus] entrada`: lo que llega por `telar archivo` y por arrastre) es una carpeta de telar:
    se lee y se recorre siempre, aunque esté fuera de la raíz."""

    def setUp(self):
        super().setUp()
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        base = Path(d.name).resolve()
        self.raiz = base / "vida"
        self.raiz.mkdir()
        self.entrada = base / "entrada"
        self.entrada.mkdir()
        (self.entrada / "informe.html").write_text("<p>hola</p>")
        (self.entrada / "notas.md").write_text("# Notas\n")
        self.ctx = SimpleNamespace(config=SimpleNamespace(raiz=self.raiz, apps=(),
                                                          bus=SimpleNamespace(entrada=str(self.entrada), no_leer=()),
                                                          puerta=SimpleNamespace(entrada="", no_leer=())))

    def test_se_lee_y_se_recorre_sin_guardar(self):
        from telar.servicios import archivos

        self.assertIn(self.entrada, archivos.carpetas_de_telar(self.ctx))
        self.assertEqual(archivos.base_de(self.ctx, self.entrada / "notas.md"), self.entrada)
        self.assertEqual(archivos.leer(self.ctx, str(self.entrada / "informe.html")).texto, "<p>hola</p>")
        d = documentos.documento(self.ctx, "", str(self.entrada / "notas.md"))
        self.assertEqual((d.error, d.markdown, d.titulo, d.subir), ("", "# Notas\n", "entrada/notas.md", None))
        self.assertEqual([a.nombre for a in d.archivos], ["informe.html", "notas.md"])
        self.assertIn("fuera de la raíz", d.solo_lectura)
        # la carpeta misma, sin subir más arriba
        self.assertEqual(documentos.documento(self.ctx, "", str(self.entrada)).subir, None)

    def test_la_de_fabrica_tambien(self):
        from telar.servicios import archivos

        with mock.patch.dict(os.environ, {"HOME": str(self.raiz.parent)}):
            self.assertIn((self.raiz.parent / "telar-entrada").resolve(), archivos.carpetas_de_telar(self.ctx))


class LoQueNoEstaDondeSePidio(Prueba):
    """Un agente de una máquina escribe la ruta de un archivo que está en otra (lo que dejó con `telar archivo` en la
    entrada de allá): si no está donde se pidió, se busca en esta y en las otras, con un bus de juguete."""

    def setUp(self):
        super().setUp()
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        base = Path(d.name).resolve()
        self.raiz = base / "vida"
        self.raiz.mkdir()
        self.casa = base / "casa"
        (self.casa / "telar-entrada").mkdir(parents=True)
        (self.casa / "telar-entrada" / "x.html").write_text("<p>la nueva</p>")
        self.ctx = SimpleNamespace(config=SimpleNamespace(raiz=self.raiz, apps=(),
                                                          bus=SimpleNamespace(url="nats://x", maquina="laptop", no_leer=()),
                                                          puerta=SimpleNamespace(entrada="", no_leer=())))
        from telar import alcance, bus

        self.alla: dict[str, dict] = {}
        self.pedidos: list[tuple] = []

        def pedir(config, maquina, verbo, datos, espera=30):
            self.pedidos.append((maquina, verbo, datos.get("ruta"), espera))
            return self.alla.get(maquina) or {"ok": False, "error": f"{maquina} no respondió a tiempo"}

        en_linea = lambda m: alcance.Alcance(maquina=m, conocida=True)  # noqa: E731
        fuera = alcance.Alcance(maquina="viejo", conocida=True, en_linea=False)
        for parche in (mock.patch.object(bus, "hay_bus", return_value=True), mock.patch.object(bus, "pedir", side_effect=pedir),
                       mock.patch.object(alcance, "todas", return_value={"servidor": en_linea("servidor"), "taller": en_linea("taller"),
                                                                          "viejo": fuera}),
                       mock.patch.dict(os.environ, {"HOME": str(self.casa)})):
            parche.start()
            self.addCleanup(parche.stop)

    def _no_esta(self, ruta="~/telar-entrada/x.html"):
        return {"ok": True, "documento": documentos.Documento(
            hilo="", titulo=ruta.rsplit("/", 1)[-1], error="no existe",
            falla=documentos.Falla(caso="no-existe", ruta=ruta, carpeta="~/telar-entrada")).model_dump()}

    def test_pedido_en_el_servidor_esta_en_esta_maquina(self):
        self.alla["servidor"] = self._no_esta()
        d = documentos.documento(self.ctx, "", "servidor:~/telar-entrada/x.html")
        # un .html no viene en el documento: el visor lo pide entero a /archivos/ver
        self.assertEqual((d.error, d.texto, d.bytes, d.hallado_en, d.maquina), ("", "", 15, "laptop", ""))
        self.assertEqual(d.archivo, "~/telar-entrada/x.html")
        self.assertIn("en laptop", d.titulo)
        self.assertIn("no está en servidor", d.aviso)
        # solo se le preguntó al servidor: esta máquina, sin el bus
        self.assertEqual([x[0] for x in self.pedidos], ["servidor"])

    def test_pedido_aqui_esta_en_otra(self):
        alla = documentos.Documento(hilo="", titulo="y.md", archivo="~/telar-entrada/y.md", markdown="# Y\n", version="v")
        self.alla["servidor"] = self._no_esta()
        self.alla["taller"] = {"ok": True, "documento": alla.model_dump()}
        d = documentos.documento(self.ctx, "", "~/telar-entrada/y.md")
        self.assertEqual((d.error, d.markdown, d.hallado_en, d.maquina, d.archivo),
                         ("", "# Y\n", "taller", "taller", "taller:~/telar-entrada/y.md"))
        self.assertIn("no está en laptop: este es el de taller", d.aviso)
        # en orden, con la espera corta de buscar; la que está fuera de línea no se pregunta
        self.assertEqual([(x[0], x[3]) for x in self.pedidos], [("servidor", documentos.ESPERA_BUSCAR), ("taller", documentos.ESPERA_BUSCAR)])

    def test_en_ninguna_dice_donde_se_busco(self):
        self.alla["servidor"] = self._no_esta("~/telar-entrada/z.html")
        self.alla["taller"] = self._no_esta("~/telar-entrada/z.html")
        d = documentos.documento(self.ctx, "", "servidor:~/telar-entrada/z.html")
        self.assertEqual((d.falla.caso, d.falla.ruta, d.falla.maquina, d.falla.buscado, d.falla.carpeta),
                         ("no-existe", "servidor:~/telar-entrada/z.html", "servidor", ["laptop", "taller"], "servidor:~/telar-entrada"))
        self.assertEqual(d.error, "no existe en servidor ni en laptop, taller")

    def test_un_nodo_de_antes_que_no_lo_tiene(self):
        self.alla["servidor"] = {"ok": True, "documento": documentos.Documento(
            hilo="", titulo="w.md", carpeta="docs", archivo="docs/w.md", texto="no existe").model_dump()}
        self.alla["taller"] = self._no_esta("docs/w.md")
        d = documentos.documento(self.ctx, "", "servidor:docs/w.md")
        self.assertEqual((d.falla.caso, d.texto, d.falla.buscado), ("no-existe", "", ["laptop", "taller"]))

    def test_una_que_no_contesta(self):
        d = documentos.documento(self.ctx, "", "servidor:docs/x.md")
        self.assertEqual((d.falla.caso, d.falla.maquina, d.falla.ruta), ("no-contesta", "servidor", "servidor:docs/x.md"))
        self.assertIn("no respondió", d.error)
        # no contestar no es no estar: no se busca en las otras
        self.assertEqual([x[0] for x in self.pedidos], ["servidor"])

    def test_lo_secreto_alla_no_se_busca_aca(self):
        self.alla["servidor"] = {"ok": True, "documento": documentos.Documento(
            hilo="", titulo="diario.md", error="no se lee desde otra máquina ([bus] no_leer)",
            falla=documentos.Falla(caso="secreto", ruta="personal/diario.md")).model_dump()}
        d = documentos.documento(self.ctx, "", "servidor:personal/diario.md")
        self.assertEqual((d.falla.caso, d.falla.ruta), ("secreto", "servidor:personal/diario.md"))
        self.assertEqual(len(self.pedidos), 1)
