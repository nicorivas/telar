"""Leer y escribir archivos desde la página: se lee todo menos lo secreto (y, a otra máquina, menos lo que veta
`[bus] no_leer`); se escribe solo bajo la raíz o lo que declaran las apps."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path
from types import SimpleNamespace

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar.servicios import ErrorDeServicio
from telar.servicios import archivos


class LosArchivos(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        base = Path(self.tmp.name)
        self.raiz = base / "repo"
        (self.raiz / "proyectos" / "faro" / "reuniones").mkdir(parents=True)
        (self.raiz / "proyectos" / "faro" / "README.md").write_text("# Faro\n")
        (self.raiz / "proyectos" / "faro" / "reuniones" / "preparacion-1.md").write_text("prep")
        (self.raiz / "proyectos" / "faro" / ".oculto.md").write_text("no")
        self.afuera = base / "secreto.txt"
        self.afuera.write_text("no")
        self.app = base / "vivero.html"
        self.app.write_text("<p>vivero</p>")
        self.memoria = base / "vivero.json"
        self.ctx = SimpleNamespace(config=SimpleNamespace(raiz=self.raiz, apps=(
            SimpleNamespace(archivo=str(self.app), memoria=str(self.memoria)),)))

    def test_leer_dentro_y_fuera_de_la_raiz(self):
        self.assertEqual(archivos.leer(self.ctx, "proyectos/faro/README.md").texto, "# Faro\n")
        self.assertEqual(archivos.leer(self.ctx, str(self.app)).texto, "<p>vivero</p>")
        # fuera de la raíz: el clic de la persona ya es la decisión, y se lee
        for ruta in (str(self.afuera), "../secreto.txt", "proyectos/../../secreto.txt"):
            self.assertEqual(archivos.leer(self.ctx, ruta).texto, "no", ruta)
        with self.assertRaises(ErrorDeServicio) as e:
            archivos.leer(self.ctx, "proyectos/faro/NO.md")
        self.assertEqual(e.exception.codigo, 404)

    def test_lo_secreto_no_se_lee_en_ninguna_parte(self):
        from unittest import mock

        casa = Path(self.tmp.name) / "casa"
        (casa / ".ssh").mkdir(parents=True)
        (casa / ".ssh" / "config").write_text("Host x")
        (casa / ".config" / "gh").mkdir(parents=True)
        (casa / ".config" / "gh" / "hosts.yml").write_text("token")
        token = Path(self.tmp.name) / "bus-token"
        token.write_text("t")
        for n in (".env", ".env.local", "id_ed25519", "servidor.pem", "panel.llave"):
            (self.raiz / n).write_text("llave")
        (self.raiz / ".env.example").write_text("A=")
        (self.raiz / "id_ed25519.pub").write_text("publica")
        os.symlink(casa / ".ssh" / "config", self.raiz / "atajo-a-ssh")
        self.ctx.config.bus = SimpleNamespace(token=str(token), no_leer=())
        with mock.patch.dict(os.environ, {"HOME": str(casa)}):
            for ruta in (str(casa / ".ssh" / "config"), str(casa / ".ssh"), "~/.config/gh/hosts.yml", str(token),
                         ".env", ".env.local", "id_ed25519", "servidor.pem", "panel.llave", "atajo-a-ssh"):
                with self.assertRaises(ErrorDeServicio) as e:
                    archivos.leer(self.ctx, ruta)
                self.assertEqual(e.exception.codigo, 403, ruta)
                with self.assertRaises(ErrorDeServicio):
                    archivos.para_bajar(self.ctx, ruta)
            # lo de muestra y la llave pública, sí
            self.assertEqual(archivos.leer(self.ctx, ".env.example").texto, "A=")
            self.assertEqual(archivos.leer(self.ctx, "id_ed25519.pub").texto, "publica")
            self.assertIn("~/.ssh", archivos.secreto(self.ctx, (casa / ".ssh" / "config").resolve()))

    def test_un_enlace_se_sigue_y_cuenta_lo_que_apunta(self):
        os.symlink(self.afuera, self.raiz / "atajo.txt")
        self.assertEqual(archivos.leer(self.ctx, "atajo.txt").texto, "no")

    def test_buscar_md_sin_ocultos(self):
        r = archivos.buscar_md(self.ctx, "proyectos/faro")
        self.assertEqual(sorted(Path(x.ruta).name for x in r.archivos), ["README.md", "preparacion-1.md"])

    def test_escribir_solo_la_memoria_de_un_lienzo(self):
        archivos.escribir(self.ctx, str(self.memoria), '{"a": 1}')
        self.assertEqual(self.memoria.read_text(), '{"a": 1}')
        archivos.escribir(self.ctx, "proyectos/faro/lienzo.json", "[]")
        for ruta, texto, codigo in ((str(self.afuera), "{}", 403), ("proyectos/faro/README.md", "{}", 403),
                                    (str(self.memoria), "no es json", 422)):
            with self.assertRaises(ErrorDeServicio) as e:
                archivos.escribir(self.ctx, ruta, texto)
            self.assertEqual(e.exception.codigo, codigo, ruta)

    def test_el_lienzo_de_una_pagina_entregada(self):
        estado = Path(self.tmp.name) / "estado"
        estado.mkdir()
        (estado / "babel.html").write_text("<p>babel</p>")
        archivos._de_paginas["archivo"].clear()
        archivos._de_paginas["memoria"].clear()
        self.addCleanup(archivos._de_paginas["archivo"].clear)
        self.addCleanup(archivos._de_paginas["memoria"].clear)
        from telar.servicios import Pagina
        archivos.anotar_lienzos(Pagina(bloques=[{"lienzo": {"archivo": str(estado / "babel.html"),
                                                             "memoria": str(estado / "babel.json")}}]))
        self.assertEqual(archivos.leer(self.ctx, str(estado / "babel.html")).texto, "<p>babel</p>")
        archivos.escribir(self.ctx, str(estado / "babel.json"), '{"nivel": 2}')
        self.assertEqual((estado / "babel.json").read_text(), '{"nivel": 2}')
        # la memoria se escribe solo si una página la nombró
        with self.assertRaises(ErrorDeServicio):
            archivos.escribir(self.ctx, str(estado / "otra.json"), "{}")

    def test_un_repo_de_la_configuracion_se_lee_y_no_se_escribe(self):
        otro = Path(self.tmp.name) / "empresa"
        otro.mkdir()
        (otro / "nota.md").write_text("de la empresa")
        (otro / "x.json").write_text("{}")
        self.ctx.config.repos = (SimpleNamespace(nombre="empresa", ruta=otro),)
        self.assertEqual(archivos.leer(self.ctx, str(otro / "nota.md")).texto, "de la empresa")
        with self.assertRaises(ErrorDeServicio):
            archivos.escribir(self.ctx, str(otro / "x.json"), "[]")

    def test_en_otra_maquina_se_le_pide_a_su_nodo(self):
        from unittest import mock

        from telar import bus

        self.ctx.config.bus = SimpleNamespace(url="nats://x", maquina="laptop")
        lejos = {"ruta": "/home/n/vida/docs/x.md", "texto": "lejos", "mtime": 1.0, "recortado": False}
        with mock.patch.object(bus, "hay_bus", return_value=True), \
                mock.patch.object(bus, "pedir", return_value={"ok": True, "archivo": lejos}) as pedir:
            a = archivos.leer_en(self.ctx, "servidor:docs/x.md")
            self.assertEqual((a.texto, a.maquina), ("lejos", "servidor"))
            self.assertEqual(pedir.call_args.args[1:4], ("servidor", "archivo-leer", {"ruta": "docs/x.md"}))
            # la propia máquina, o sin máquina, se lee aquí
            self.assertEqual(archivos.leer_en(self.ctx, "laptop:proyectos/faro/README.md").texto, "# Faro\n")
            self.assertEqual(archivos.leer_en(self.ctx, "proyectos/faro/README.md").texto, "# Faro\n")
            self.assertEqual(pedir.call_count, 1)
        with mock.patch.object(bus, "hay_bus", return_value=True), \
                mock.patch.object(bus, "pedir", return_value={"ok": False, "error": "fuera", "codigo": 403}):
            with self.assertRaises(ErrorDeServicio) as e:
                archivos.leer_en(self.ctx, "docs/x.md", "servidor")
            self.assertEqual(e.exception.codigo, 403)

    def test_lo_que_responde_el_nodo(self):
        self.assertTrue(archivos.leer_para_otra(self.ctx, {"ruta": "proyectos/faro/README.md"})["ok"])
        self.assertTrue(archivos.leer_para_otra(self.ctx, {"ruta": str(self.afuera)})["ok"])
        (self.raiz / ".env").write_text("llave")
        r = archivos.leer_para_otra(self.ctx, {"ruta": ".env"})
        self.assertEqual((r["ok"], r["codigo"]), (False, 403))

    def test_lo_que_veta_no_leer_no_se_lo_da_a_otra_maquina(self):
        (self.raiz / "personal").mkdir()
        (self.raiz / "personal" / "diario.md").write_text("hoy")
        self.ctx.config.bus = SimpleNamespace(no_leer=("personal",))
        # aquí, se lee: no_leer es lo que no lee otra máquina
        self.assertEqual(archivos.leer(self.ctx, "personal/diario.md").texto, "hoy")
        for pedido in ({"ruta": "personal/diario.md"}, {"ruta": str(self.raiz / "personal" / "diario.md")}):
            r = archivos.leer_para_otra(self.ctx, pedido)
            self.assertEqual((r["ok"], r["codigo"]), (False, 403), pedido)
            self.assertIn("no_leer", r["error"])
        d = archivos.leer_para_otra(self.ctx, {"ruta": "personal/diario.md", "documento": True})["documento"]
        self.assertEqual((d["falla"]["caso"], d["markdown"]), ("secreto", ""))
        r = archivos.escribir_para_otra(self.ctx, {"ruta": "personal/diario.md", "texto": "x", "version": "v"})
        self.assertEqual((r["ok"], r["codigo"]), (False, 403))
        self.assertEqual((self.raiz / "personal" / "diario.md").read_text(), "hoy")
        # lo demás, sí
        self.assertTrue(archivos.leer_para_otra(self.ctx, {"ruta": "proyectos/faro/README.md"})["ok"])


class LaCarpetaDeUnHilo(Prueba):
    """La carpeta de un hilo de aquí es una carpeta conocida aunque esté fuera de la raíz (el worktree de un hijo con
    rama, un repo aparte): el visor la recorre y ahí se comenta. Una que abarca demasiado (la carpeta personal), no."""

    def setUp(self):
        super().setUp()
        from telar import estado as mod_estado

        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        base = Path(self.tmp.name).resolve()
        self.raiz = base / "vida"
        self.raiz.mkdir()
        self.worktree = base / "worktrees" / "faro-calendario"
        (self.worktree / "docs").mkdir(parents=True)
        (self.worktree / "docs" / "oauth.md").write_text("# OAuth\n")
        self.aparte = base / "aparte"
        self.aparte.mkdir()
        (self.aparte / "nota.md").write_text("aparte")
        self.ajeno = base / "ajeno"
        self.ajeno.mkdir()
        (self.ajeno / "nota.md").write_text("de otra máquina")
        self.afuera = base / "secreto.txt"
        self.afuera.write_text("no")
        os.symlink(self.afuera, self.worktree / "atajo.txt")
        self.ctx = SimpleNamespace(config=SimpleNamespace(raiz=self.raiz, apps=(), estado=base / "estado"))
        est = mod_estado.abrir(self.ctx.config)
        est.anotar_rama("Calendario", {"rama": "calendario", "base": "main", "ruta": str(self.worktree)})
        est.vincular("Aparte", str(self.aparte))
        # uno de otra máquina se llama igual que una carpeta de aquí: esa ruta es de allá
        est.vincular("Lejano", str(self.ajeno))
        est.anotar_remoto("Lejano", "servidor", "telar")
        # uno vinculado a la carpeta personal abarca demasiado
        est.vincular("Casa", str(Path.home()))

    def test_absoluta_y_relativa_desde_la_raiz(self):
        self.assertEqual(archivos.leer(self.ctx, str(self.worktree / "docs" / "oauth.md")).texto, "# OAuth\n")
        # la que manda la página para un hilo de otra máquina: relativa a la raíz de allá, con ../ delante
        self.assertEqual(archivos.leer(self.ctx, "../worktrees/faro-calendario/docs/oauth.md").texto, "# OAuth\n")
        self.assertEqual(archivos.leer(self.ctx, str(self.aparte / "nota.md")).texto, "aparte")
        self.assertEqual(archivos.base_de(self.ctx, self.worktree / "docs" / "oauth.md"), self.worktree)

    def test_lo_de_afuera_se_lee_pero_no_es_una_carpeta_conocida(self):
        for ruta in (str(self.afuera), "../secreto.txt", str(self.worktree / "atajo.txt"), "../worktrees/faro-calendario/atajo.txt",
                     str(self.ajeno / "nota.md")):
            self.assertTrue(archivos.leer(self.ctx, ruta).texto, ruta)
            self.assertTrue(archivos.para_bajar(self.ctx, ruta).is_file())
        self.assertIsNone(archivos.base_de(self.ctx, self.afuera.resolve()))
        self.assertIsNone(archivos.base_de(self.ctx, (self.ajeno / "nota.md").resolve()))
        # la carpeta personal no es la de un hilo, aunque uno esté vinculado a ella
        self.assertNotIn(Path.home().resolve(), archivos.carpetas_de_hilos(self.ctx))

    def test_se_lee_y_no_se_escribe(self):
        self.assertEqual(archivos.para_bajar(self.ctx, str(self.worktree / "docs" / "oauth.md")).name, "oauth.md")
        with self.assertRaises(ErrorDeServicio) as e:
            archivos.escribir(self.ctx, str(self.worktree / "x.json"), "{}")
        self.assertEqual(e.exception.codigo, 403)

    def test_lo_que_responde_el_nodo_con_documento(self):
        r = archivos.leer_para_otra(self.ctx, {"ruta": "../worktrees/faro-calendario/docs/oauth.md", "documento": True})
        self.assertTrue(r["ok"])
        self.assertEqual((r["documento"]["markdown"], r["documento"]["subir"]), ("# OAuth\n", str(self.worktree)))


class LaEntrada(Prueba):
    """Lo que se arrastra a un hilo y queda en la carpeta de entrada de su máquina: aquí se escribe; a otra máquina
    se copia con `imagen.subir`, que en las pruebas es un doble (nada de ssh)."""

    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        base = Path(self.tmp.name)
        self.entrada = base / "entrada"
        self.ctx = SimpleNamespace(config=SimpleNamespace(
            bus=SimpleNamespace(maquina="laptop", entrada=str(self.entrada)), puerta=SimpleNamespace(entrada=""),
            remotos=[SimpleNamespace(nombre="servidor", destino="ana@servidor")]))
        self.archivo = base / "informe final.pdf"
        self.archivo.write_bytes(b"%PDF-1.7")

    def test_el_nombre_queda_en_su_ultimo_tramo(self):
        self.assertEqual(archivos.nombre_seguro("../../etc/passwd"), "passwd")
        self.assertEqual(archivos.nombre_seguro("C:\\Users\\ana\\informe final.pdf"), "informe final.pdf")
        self.assertEqual(archivos.nombre_seguro("año\x07 2026.txt"), "año 2026.txt")
        largo = archivos.nombre_seguro("a" * 300 + ".pdf")
        self.assertTrue(largo.endswith(".pdf"))
        self.assertLessEqual(len(largo.encode()), archivos.LARGO_NOMBRE)
        for malo in ("", "..", ".", "  ", "carpeta/", "\x00"):
            with self.assertRaises(ErrorDeServicio, msg=repr(malo)) as e:
                archivos.nombre_seguro(malo)
            self.assertEqual(e.exception.codigo, 422)

    def test_aqui_se_escribe_sin_pisar_el_que_ya_estaba(self):
        import io

        uno = archivos.desde_bytes(self.ctx, "", "nota.txt", io.BytesIO(b"uno"))
        dos = archivos.desde_bytes(self.ctx, "laptop", "../nota.txt", io.BytesIO(b"dos"))
        tres = archivos.desde_bytes(self.ctx, "", "nota.txt", io.BytesIO(b"tres"))
        self.assertEqual([Path(x.ruta).name for x in (uno, dos, tres)], ["nota.txt", "nota-2.txt", "nota-3.txt"])
        self.assertEqual((self.entrada / "nota.txt").read_bytes(), b"uno")
        self.assertEqual((self.entrada / "nota-2.txt").read_bytes(), b"dos")
        self.assertEqual((uno.maquina, uno.bytes), ("", 3))
        # sin temporales que queden atrás
        self.assertEqual(sorted(p.name for p in self.entrada.iterdir()), ["nota-2.txt", "nota-3.txt", "nota.txt"])

    def test_lo_que_pasa_del_tope_no_queda(self):
        import io
        from unittest import mock

        with mock.patch.object(archivos, "TOPE_ENTRADA", 10):
            with self.assertRaises(ErrorDeServicio) as e:
                archivos.desde_bytes(self.ctx, "", "grande.bin", io.BytesIO(b"x" * 11))
            self.assertEqual(e.exception.codigo, 413)
            with self.assertRaises(ErrorDeServicio) as e:
                archivos.desde_ruta(self.ctx, "servidor", str(self.archivo.with_name("grande.bin")))
            self.assertEqual(e.exception.codigo, 404)
            (Path(self.tmp.name) / "grande.bin").write_bytes(b"x" * 11)
            with self.assertRaises(ErrorDeServicio) as e:
                archivos.desde_ruta(self.ctx, "servidor", str(Path(self.tmp.name) / "grande.bin"))
            self.assertEqual(e.exception.codigo, 413)
        self.assertEqual(list(self.entrada.iterdir()), [])

    def test_a_otra_maquina_se_copia_con_subir(self):
        import io
        from unittest import mock

        from telar.ordenes import imagen

        vistos = []

        def subir(remoto, ruta, nombre, espera=60):
            vistos.append((remoto.destino, Path(ruta).read_bytes(), nombre))
            return f"/home/ana/telar-entrada/{nombre}", ""

        with mock.patch.object(imagen, "subir", side_effect=subir):
            r = archivos.desde_ruta(self.ctx, "servidor", str(self.archivo))
            s = archivos.desde_bytes(self.ctx, "servidor", "captura.png", io.BytesIO(b"\x89PNG"))
        self.assertEqual((r.ruta, r.maquina, r.bytes), ("/home/ana/telar-entrada/informe final.pdf", "servidor", 8))
        self.assertEqual(s.ruta, "/home/ana/telar-entrada/captura.png")
        self.assertEqual(vistos, [("ana@servidor", b"%PDF-1.7", "informe final.pdf"),
                                  ("ana@servidor", b"\x89PNG", "captura.png")])
        self.assertFalse(self.entrada.exists())   # nada quedó aquí

    def test_con_bus_va_por_el_bus_aunque_no_este_en_remotos(self):
        """Quien se unió a un equipo no tiene [remotos] (su lugar en el servidor es otra máquina suya, por el bus):
        lo arrastrado le llega igual, con `telar archivo`; lo que pasa de lo que lleva el bus, por ssh si hay cómo."""
        import io
        from unittest import mock

        from telar import entrega
        from telar.ordenes import imagen

        self.ctx.config.bus.url = "nats://bus:4222"
        self.ctx.config.remotos = []
        mandados = []

        def archivo(config, ruta, *, a, nombre=""):
            mandados.append((a, Path(ruta).read_bytes(), nombre))
            return {"ruta": f"/home/ana/telar-entrada/{nombre}", "bytes": Path(ruta).stat().st_size}

        with mock.patch.object(entrega, "archivo", side_effect=archivo), \
                mock.patch.object(imagen, "subir", side_effect=AssertionError("no por ssh")):
            r = archivos.desde_bytes(self.ctx, "servidor", "captura.png", io.BytesIO(b"\x89PNG"))
        self.assertEqual((r.ruta, r.maquina, r.bytes), ("/home/ana/telar-entrada/captura.png", "servidor", 4))
        self.assertEqual(mandados, [("servidor", b"\x89PNG", "captura.png")])
        # más grande que lo que lleva el bus, y sin [remotos]: lo dice
        with mock.patch.object(entrega, "MAX_TOTAL", 2), mock.patch.object(entrega, "archivo", side_effect=archivo):
            with self.assertRaises(ErrorDeServicio) as e:
                archivos.desde_bytes(self.ctx, "servidor", "captura.png", io.BytesIO(b"\x89PNG"))
        self.assertEqual(e.exception.codigo, 413)

    def test_una_copia_que_falla_lo_dice(self):
        from unittest import mock

        from telar.ordenes import imagen

        with mock.patch.object(imagen, "subir", return_value=("", "Permission denied")):
            with self.assertRaises(ErrorDeServicio) as e:
                archivos.desde_ruta(self.ctx, "servidor", str(self.archivo))
        self.assertEqual(e.exception.codigo, 502)
        self.assertIn("Permission denied", str(e.exception))

    def test_lo_que_no_se_puede_copiar(self):
        from unittest import mock

        from telar.ordenes import imagen

        with mock.patch.object(imagen, "subir") as subir:
            for maquina, ruta, codigo in (("nadie", str(self.archivo), 404),           # no está en [remotos]
                                          ("servidor", "informe.pdf", 422),            # sin la ruta entera
                                          ("servidor", self.tmp.name, 404),            # una carpeta
                                          ("servidor", str(self.archivo) + "x", 404)):  # no existe
                with self.assertRaises(ErrorDeServicio, msg=(maquina, ruta)) as e:
                    archivos.desde_ruta(self.ctx, maquina, ruta)
                self.assertEqual(e.exception.codigo, codigo, (maquina, ruta))
        subir.assert_not_called()
        # para un hilo de esta máquina no hay nada que copiar: la ruta, tal cual
        self.assertEqual(archivos.desde_ruta(self.ctx, "laptop", str(self.archivo)).ruta, str(self.archivo.resolve()))
