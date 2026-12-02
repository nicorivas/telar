"""Eliminar a un agente y traerlo de vuelta (telar.agentes.eliminar, restaurar): nada se borra."""

from __future__ import annotations

import tempfile
from pathlib import Path

from comun import Prueba  # noqa: E402  (pone src/ en el camino)
from types import SimpleNamespace

from telar import agentes, config


class EliminarAgentes(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        raiz = Path(self.tmp.name)
        self.ruta = raiz / "config.toml"
        self.ruta.write_text(f'raiz = "{raiz}"\nestado = "{raiz}/estado"\n\n[agentes]\ncarpeta = "agentes"\n\n[agentes.faro]\nen = "servidor"\n\n[terminal]\ncolumnas = 100\n')
        self.config = config.cargar(self.ruta)
        agentes.crear(self.config, self.ruta, "Faro", para="cuidar la costa")
        agentes.crear(self.config, self.ruta, "Secretaría")

    def test_eliminar_aparta_su_carpeta_y_su_config_y_restaurar_los_devuelve(self):
        self.assertEqual(sorted(a.clave for a in agentes.descubrir(self.config)), ["faro", "secretaria"])
        r = agentes.eliminar(self.config, self.ruta, "faro")
        self.assertTrue(r["config_guardada"])
        self.assertEqual([a.clave for a in agentes.descubrir(config.cargar(self.ruta))], ["secretaria"])
        self.assertNotIn("[agentes.faro]", self.ruta.read_text())
        self.assertIn("columnas = 100", self.ruta.read_text())   # lo demás no se toca
        self.assertTrue((Path(r["carpeta"]) / "CLAUDE.md").is_file())
        self.assertEqual([x["clave"] for x in agentes.eliminados(self.config)], ["faro"])

        agentes.restaurar(self.config, self.ruta, "faro")
        c = config.cargar(self.ruta)
        self.assertEqual(sorted(a.clave for a in agentes.descubrir(c)), ["faro", "secretaria"])
        self.assertIn('[agentes.faro]\nen = "servidor"', self.ruta.read_text())
        self.assertEqual(agentes.eliminados(c), [])
        # lo de esta máquina se guardó en su estado, no en la carpeta (que va al repositorio)
        self.assertFalse((Path(r["carpeta"]) / agentes.CONFIG_GUARDADA).exists())

    def test_uno_nuevo_con_la_carpeta_de_un_eliminado_se_ve(self):
        agentes.eliminar(self.config, self.ruta, "faro")
        agentes.crear(self.config, self.ruta, "Faro")
        self.assertEqual(sorted(a.clave for a in agentes.descubrir(self.config)), ["faro", "secretaria"])

    def test_la_config_guardada_de_antes_junto_a_la_carpeta_tambien_vuelve(self):
        r = agentes.eliminar(self.config, self.ruta, "faro")
        nueva = agentes.ruta_config_guardada(self.config, "faro")
        (Path(r["carpeta"]) / agentes.CONFIG_GUARDADA).write_text(nueva.read_text())   # como lo dejaba un telar de antes
        nueva.unlink()
        agentes.restaurar(self.config, self.ruta, "faro")
        self.assertIn('[agentes.faro]\nen = "servidor"', self.ruta.read_text())
        self.assertFalse((Path(self.tmp.name) / "agentes" / "faro" / agentes.CONFIG_GUARDADA).exists())

    def test_por_su_nombre_y_lo_que_no_existe(self):
        agentes.eliminar(self.config, self.ruta, "SECRETARIA")
        with self.assertRaises(ValueError):
            agentes.eliminar(self.config, self.ruta, "nadie")
        with self.assertRaises(ValueError):
            agentes.restaurar(self.config, self.ruta, "nadie")


class AbrirSinMotor(Prueba):
    """Abrir a un agente sin motor elegido lo dice (y cómo elegirlo); el nodo nota cuando se elige."""

    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        raiz = Path(self.tmp.name)
        self.ruta = raiz / "config.toml"
        self.ruta.write_text(f'raiz = "{raiz}"\nestado = "{raiz}/estado"\n\n[agentes]\ncarpeta = "agentes"\n')
        self.config = config.cargar(self.ruta)
        agentes.crear(self.config, self.ruta, "Faro")

    def test_sin_motor_dice_como_elegirlo(self):
        from types import SimpleNamespace

        from telar.servicios import ErrorDeServicio
        from telar.servicios import agentes as servicio

        with self.assertRaises(ErrorDeServicio) as e:
            servicio.abrir_aqui(SimpleNamespace(config=config.cargar(self.ruta)), "faro")
        self.assertEqual(e.exception.codigo, 409)
        self.assertIn("motor", str(e.exception))

    def test_el_nodo_relee_la_configuracion_y_nota_el_motor(self):
        import os
        from types import SimpleNamespace
        from unittest import mock

        from telar.cli import Contexto
        from telar.ordenes import nodo as mod_nodo

        n = mod_nodo.Nodo.__new__(mod_nodo.Nodo)
        n.ctx = Contexto(config=config.cargar(self.ruta))
        n.config = n.ctx.config
        n.anotar = lambda *_: None
        self.assertFalse(n.releer_config())   # la primera vez solo mira
        self.ruta.write_text(self.ruta.read_text() + '\n[agente]\nnombre = "claude-code"\n')
        os.utime(self.ruta, (1e9, 1e9 + 5))
        with mock.patch.object(n, "_agentes_de_aqui", return_value=[]):
            self.assertTrue(n.releer_config())
        self.assertEqual(n.config.agente.nombre, "claude-code")
        self.assertEqual(n.ctx.config.agente.nombre, "claude-code")
        self.assertEqual(n.abiertos_siempre, {})


class SoloAqui(Prueba):
    """Un agente con su carpeta aquí que vive en otra máquina, donde no está: abrirlo o eliminarlo lo dice así (y qué
    hacer), no con el «no hay un agente» de allá; la vista de agentes lo marca."""

    def setUp(self):
        super().setUp()
        from types import SimpleNamespace

        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        raiz = Path(self.tmp.name)
        self.ruta = raiz / "config.toml"
        self.ruta.write_text(f'raiz = "{raiz}"\nestado = "{raiz}/estado"\n\n[agentes]\ncarpeta = "agentes"\nen = "servidor"\n')
        agentes.crear(config.cargar(self.ruta), self.ruta, "Faro")
        self.ctx = SimpleNamespace(config=config.cargar(self.ruta))

    def _alla(self, respuesta):
        from unittest import mock

        return mock.patch("telar.bus.pedir", return_value=respuesta)

    def test_el_texto_dice_donde_esta_por_que_y_que_hacer(self):
        from telar.servicios import agentes as servicio

        texto = servicio.solo_aqui(self.ctx, "faro", "servidor")
        self.assertIn("su carpeta está solo en esta máquina y los agentes viven en servidor", texto)
        self.assertIn("no se puede abrir ni encargarle nada", texto)
        self.assertIn("commit y push", texto)
        self.assertIn("elimínalo", texto)
        # la configuración a mano no es la primera respuesta: no va en la línea
        self.assertNotIn("[agentes.", texto)
        self.assertEqual(servicio.solo_aqui(self.ctx, "nadie", "servidor"), "")

    def test_abrir_lo_explica_con_el_ultimo_recurso_al_final(self):
        from telar.servicios import ErrorDeServicio
        from telar.servicios import agentes as servicio

        with self._alla({"ok": False, "error": "no hay un agente «faro»", "codigo": 404}), \
                self.assertRaises(ErrorDeServicio) as e:
            servicio.abrir(self.ctx, "faro", "servidor")
        self.assertEqual(e.exception.codigo, 409)
        texto = str(e.exception)
        self.assertTrue(texto.startswith("Faro: su carpeta está solo en esta máquina"), texto)
        self.assertLess(texto.index("commit y push"), texto.index('[agentes.faro] en = "aqui"'))
        # la respuesta de un telar de antes (409 con el texto) también
        with self._alla({"ok": False, "error": "no hay un agente «faro»", "codigo": 409}), \
                self.assertRaises(ErrorDeServicio) as e:
            servicio.abrir(self.ctx, "faro")
        self.assertIn("solo en esta máquina", str(e.exception))
        self.assertTrue((Path(self.tmp.name) / "agentes" / "faro").is_dir())   # aquí no se tocó nada

    def test_otra_falla_de_alla_pasa_tal_cual(self):
        from telar.servicios import ErrorDeServicio
        from telar.servicios import agentes as servicio

        with self._alla({"ok": False, "error": "servidor no respondió", "codigo": 504}), \
                self.assertRaises(ErrorDeServicio) as e:
            servicio.abrir(self.ctx, "faro", "servidor")
        self.assertEqual((e.exception.codigo, str(e.exception)), (504, "servidor no respondió"))

    def test_eliminar_aqui_lo_que_no_esta_es_404(self):
        from telar.servicios import ErrorDeServicio
        from telar.servicios import agentes as servicio

        with self.assertRaises(ErrorDeServicio) as e:
            servicio.eliminar_aqui(self.ctx, "nadie")
        self.assertEqual(e.exception.codigo, 404)

    def test_la_vista_de_agentes_lo_marca(self):
        from unittest import mock

        from telar.servicios import agentes as servicio

        with mock.patch.object(servicio, "estado_local", side_effect=lambda ctx: []), \
                mock.patch("telar.bus.hay_bus", return_value=True):
            with self._alla({"ok": True, "agentes": []}):
                x = servicio.lista(self.ctx).model_dump()["agentes"][0]
            self.assertIn("solo en esta máquina", x["solo_aqui"])
            self.assertNotIn("sin_noticias", x)
            with self._alla({"ok": False, "error": "no respondió"}):
                x = servicio.lista(self.ctx).model_dump()["agentes"][0]
            self.assertTrue(x["sin_noticias"])
            self.assertNotIn("solo_aqui", x)


class DosMaquinas(Prueba):
    """Dos copias del mismo repositorio (un remoto desnudo y dos clones: el laptop y el servidor), cada una con su
    configuración y su estado, y las fotos que el nodo de cada una le manda a la otra (telar.espejo). Los agentes viven en
    el servidor (`[agentes] en`)."""

    def setUp(self):
        super().setUp()
        import subprocess

        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        d = Path(self.tmp.name)
        git = lambda *a, cwd=d: subprocess.run(["git", *a], cwd=cwd, check=True, capture_output=True, text=True)  # noqa: E731
        self.git = git
        git("init", "-q", "--bare", "-b", "main", "remoto.git")
        self.raices, self.rutas, self.configs = {}, {}, {}
        for m in ("servidor", "laptop"):
            git("clone", "-q", str(d / "remoto.git"), m) if m == "laptop" else git("init", "-q", "-b", "main", m)
            git("config", "user.email", "prueba@example.com", cwd=d / m)
            git("config", "user.name", "Prueba", cwd=d / m)
            self.raices[m] = d / m
            self.rutas[m] = d / f"{m}.toml"
            self.rutas[m].write_text(f'raiz = "{d / m}"\nestado = "{d / ("estado-" + m)}"\n\n[agentes]\ncarpeta = "agentes"\n'
                                     f'en = "servidor"\n\n[bus]\nmaquina = "{m}"\n')
            if m == "servidor":
                c = config.cargar(self.rutas[m])
                agentes.crear(c, self.rutas[m], "Faro", para="cuidar la costa")
                agentes.crear(c, self.rutas[m], "Eco")
                git("add", "-A", cwd=d / m)
                git("commit", "-qm", "los agentes", cwd=d / m)
                git("remote", "add", "origin", str(d / "remoto.git"), cwd=d / m)
                git("push", "-q", "-u", "origin", "main", cwd=d / m)
        git("pull", "-q", cwd=d / "laptop")

    def cfg(self, m):
        return config.cargar(self.rutas[m])

    def foto(self, de, a):
        """La foto de la máquina `de`, guardada en `a` como la guarda su nodo."""
        import json

        from telar import espejo

        c = self.cfg(de)
        crudo = {"version": espejo.VERSION, "maquina": de, "hilos": [], "agentes": espejo.agentes_de(c)}
        if marcas := espejo.marcas_de(c):
            crudo["agentes_marcas"] = marcas
        espejo.guardar(self.cfg(a), de, json.dumps(crudo))

    def en_la_lista(self, m):
        """Lo que la página de `m` pone en AGENTES (las secciones del grupo agentes), y `telar agentes`."""
        from telar.servicios import config as servicio_config

        c = self.cfg(m)
        return sorted(s["clave"].removeprefix(agentes.PREFIJO) for s in servicio_config._agentes(c)), \
            sorted(a.clave for a in agentes.descubrir(c))

    def eliminar(self, m, quien):
        import io
        import json
        from contextlib import redirect_stdout

        from telar.cli import Contexto
        from telar.ordenes import agentes as orden

        salida = io.StringIO()
        with redirect_stdout(salida):
            codigo = orden.main(["eliminar", quien, "--si", "--json"], Contexto(config=self.cfg(m)))
        self.assertEqual(codigo, 0, salida.getvalue())
        return json.loads(salida.getvalue())


class EliminarEnDosMaquinas(DosMaquinas):
    """Eliminar es eliminar en todas las máquinas. Dos copias del mismo repositorio (un remoto desnudo y dos clones: el
    laptop y el servidor), cada una con su configuración y su estado, y las fotos que el nodo de cada una le manda a la
    otra (telar.espejo). El agente vive en el servidor y se elimina allá: el movimiento se commitea y se sube, y la
    marca «eliminado» viaja en la foto, así que el laptop deja de mostrarlo antes de traer el movimiento (y el
    servidor no lo devuelve desde la foto del laptop, que todavía tiene su carpeta). Restaurar lo trae de vuelta en
    las dos."""

    def test_eliminar_en_su_maquina_y_la_otra_deja_de_mostrarlo(self):
        self.foto("laptop", "servidor")
        self.foto("servidor", "laptop")
        self.assertEqual(self.en_la_lista("laptop"), (["eco", "faro"], ["eco", "faro"]))

        r = self.eliminar("servidor", "faro")
        # el movimiento, commiteado y subido: solo esas rutas
        self.assertEqual(r["commit"]["estado"], "subido", r["commit"])
        cambiados = self.git("show", "--name-status", "--format=", "HEAD", cwd=self.raices["servidor"]).stdout
        self.assertIn("agentes/_eliminados/faro/CLAUDE.md", cambiados)
        self.assertNotIn("eco", cambiados)
        self.assertEqual(self.git("status", "--porcelain", cwd=self.raices["servidor"]).stdout, "")

        # el servidor no lo devuelve desde la foto del laptop, que todavía tiene su carpeta (el gris de antes)
        self.foto("laptop", "servidor")
        self.assertEqual(self.en_la_lista("servidor"), (["eco"], ["eco"]))
        # y el laptop, que todavía no trae el movimiento, lo deja de mostrar al llegarle la foto del servidor
        self.assertTrue((self.raices["laptop"] / "agentes" / "faro" / "CLAUDE.md").is_file())
        self.foto("servidor", "laptop")
        self.assertEqual(self.en_la_lista("laptop"), (["eco"], ["eco"]))
        # en el laptop sale entre los eliminados, para traerlo de vuelta allá
        self.assertEqual([(x["clave"], x["maquina"]) for x in agentes.eliminados(self.cfg("laptop"))], [("faro", "servidor")])
        # al traer el movimiento, igual
        self.git("pull", "-q", cwd=self.raices["laptop"])
        self.assertFalse((self.raices["laptop"] / "agentes" / "faro").exists())
        self.assertEqual(self.en_la_lista("laptop"), (["eco"], ["eco"]))

    def test_restaurar_lo_trae_de_vuelta_en_las_dos(self):
        from telar.servicios import agentes as servicio

        self.eliminar("servidor", "faro")
        self.foto("servidor", "laptop")
        self.assertEqual(self.en_la_lista("laptop"), (["eco"], ["eco"]))

        r = servicio.restaurar_aqui(SimpleNamespace(config=self.cfg("servidor")), "faro")
        self.assertEqual(r["commit"]["estado"], "subido", r["commit"])
        self.assertEqual(self.en_la_lista("servidor"), (["eco", "faro"], ["eco", "faro"]))
        # el laptop, sin traer nada todavía: la marca «vivo» es más nueva que la «eliminado»
        self.foto("servidor", "laptop")
        self.assertEqual(self.en_la_lista("laptop"), (["eco", "faro"], ["eco", "faro"]))
        self.git("pull", "-q", cwd=self.raices["laptop"])
        self.assertEqual(self.en_la_lista("laptop"), (["eco", "faro"], ["eco", "faro"]))
        self.assertEqual(agentes.eliminados(self.cfg("laptop")), [])

    def test_restaurar_desde_la_otra_maquina_se_le_pide_por_el_bus(self):
        from unittest import mock

        from telar.servicios import agentes as servicio

        self.eliminar("servidor", "faro")
        self.foto("servidor", "laptop")
        laptop = SimpleNamespace(config=self.cfg("laptop"))
        pedidos = []

        def pedir(cfg, maquina, tema, datos, espera=0):
            pedidos.append((maquina, tema, datos))
            return servicio.restaurar_aqui(SimpleNamespace(config=self.cfg(maquina)), datos["restaurar"])

        with mock.patch("telar.bus.hay_bus", return_value=True), mock.patch("telar.bus.pedir", side_effect=pedir):
            r = servicio.restaurar(laptop, "faro")
        self.assertEqual(pedidos, [("servidor", "agentes", {"restaurar": "faro"})])
        self.assertTrue(r["ok"])
        # aquí también quedó la marca «vivo», sin esperar la foto de allá
        self.assertEqual(self.en_la_lista("laptop"), (["eco", "faro"], ["eco", "faro"]))

    def test_eliminar_pedido_desde_la_otra_maquina_marca_aqui_tambien(self):
        from unittest import mock

        from telar.servicios import agentes as servicio

        respuesta = {"ok": True, "clave": "faro", "nombre": "Faro", "carpeta": "…", "archivados": [], "sin_archivar": []}
        with mock.patch("telar.bus.hay_bus", return_value=True), mock.patch("telar.bus.pedir", return_value=respuesta):
            servicio.eliminar(SimpleNamespace(config=self.cfg("laptop")), "faro", "servidor")
        # sin ninguna foto ni pull: la página de aquí ya no lo muestra
        self.assertEqual(self.en_la_lista("laptop"), (["eco"], ["eco"]))
        self.assertEqual(agentes.marcas_propias(self.cfg("laptop"))["faro"]["maquina"], "servidor")

    def test_la_vista_de_agentes_no_lo_trae_de_la_otra_maquina(self):
        from unittest import mock

        from telar.servicios import agentes as servicio

        self.eliminar("servidor", "faro")
        self.foto("servidor", "laptop")
        # el servidor contesta con lo suyo; el laptop (sin traer el movimiento) no lo muestra, ni como «solo aquí»
        de_alla = [{"agente": {"clave": "eco", "nombre": "Eco"}, "vivo": False}]
        with mock.patch.object(servicio, "estado_local", side_effect=lambda ctx: []), \
                mock.patch("telar.bus.hay_bus", return_value=True), \
                mock.patch("telar.bus.pedir", return_value={"ok": True, "agentes": de_alla}):
            lista = servicio.lista(SimpleNamespace(config=self.cfg("laptop"))).model_dump()["agentes"]
        self.assertEqual([x["agente"]["clave"] for x in lista], ["eco"])

    def test_sus_periodicos_no_corren(self):
        from telar import periodicos

        self.eliminar("servidor", "faro")
        p = periodicos.Proceso(nombre="faro-diario", cuando="08:00", mensaje="/ronda", agente="faro")
        codigo, resultado, hilo = periodicos._encargar(SimpleNamespace(config=self.cfg("servidor")), p)
        self.assertEqual((codigo, hilo), (0, ""))
        self.assertIn("está eliminado", resultado)
        # en el laptop también, por la marca, aunque su carpeta siga ahí
        self.foto("servidor", "laptop")
        self.assertIn("está eliminado", periodicos._encargar(SimpleNamespace(config=self.cfg("laptop")), p)[1])

    def test_lo_que_git_no_seguia_no_entra_al_commit(self):
        # como `git mv`: lo seguido viaja; unas notas que a propósito no entraron se mueven con la carpeta, sin seguir,
        # al eliminar y al traerlo de vuelta
        from telar.servicios import agentes as servicio

        raiz = self.raices["servidor"]
        (raiz / "agentes" / "faro" / "notas-privadas.md").write_text("no va al repositorio\n")
        r = self.eliminar("servidor", "faro")
        self.assertEqual(r["commit"]["estado"], "subido", r["commit"])
        en_el_commit = self.git("show", "--name-only", "--format=", "HEAD", cwd=raiz).stdout
        self.assertIn("agentes/_eliminados/faro/CLAUDE.md", en_el_commit)
        self.assertNotIn("notas-privadas", en_el_commit)
        self.assertEqual(self.git("status", "--porcelain", cwd=raiz).stdout, "?? agentes/_eliminados/faro/notas-privadas.md\n")
        self.assertTrue((raiz / "agentes" / "_eliminados" / "faro" / "notas-privadas.md").is_file())

        r = servicio.restaurar_aqui(SimpleNamespace(config=self.cfg("servidor")), "faro")
        self.assertEqual(r["commit"]["estado"], "subido", r["commit"])
        self.assertNotIn("notas-privadas", self.git("show", "--name-only", "--format=", "HEAD", cwd=raiz).stdout)
        self.assertEqual(self.git("status", "--porcelain", cwd=raiz).stdout, "?? agentes/faro/notas-privadas.md\n")
        self.assertNotIn("notas-privadas", self.git("log", "--all", "--name-only", "--format=", cwd=raiz).stdout)

    def test_uno_seguido_que_se_borro_a_mano_solo_se_da_de_baja(self):
        raiz = self.raices["servidor"]
        (raiz / "agentes" / "faro" / "bitacora.md").unlink()
        r = self.eliminar("servidor", "faro")
        self.assertEqual(r["commit"]["estado"], "subido", r["commit"])
        self.assertEqual(self.git("status", "--porcelain", cwd=raiz).stdout, "")

    def test_una_carpeta_sin_versionar_no_commitea_nada(self):
        c = self.cfg("servidor")
        agentes.crear(c, self.rutas["servidor"], "Suelto")
        antes = self.git("rev-parse", "HEAD", cwd=self.raices["servidor"]).stdout
        r = self.eliminar("servidor", "suelto")
        self.assertNotIn("commit", r)
        self.assertEqual(self.git("rev-parse", "HEAD", cwd=self.raices["servidor"]).stdout, antes)

    def test_un_eliminado_por_un_telar_de_antes_tambien_viaja(self):
        # el servidor lo eliminó sin marca y sin commitear (como antes): su foto igual lo dice, y el laptop deja de
        # mostrarlo; uno nuevo con la misma clave, vivo allá, no se esconde
        import shutil

        raiz = self.raices["servidor"] / "agentes"
        (raiz / agentes.ELIMINADOS).mkdir()
        shutil.move(str(raiz / "faro"), str(raiz / agentes.ELIMINADOS / "faro"))
        self.assertEqual(agentes.marcas_propias(self.cfg("servidor")), {})
        self.foto("servidor", "laptop")
        self.assertEqual(self.en_la_lista("laptop"), (["eco"], ["eco"]))
        # y el servidor no lo devuelve desde la foto del laptop, que todavía tiene su carpeta
        self.foto("laptop", "servidor")
        self.assertEqual(self.en_la_lista("servidor"), (["eco"], ["eco"]))
        self.assertTrue(agentes.marcas_para_la_foto(self.cfg("servidor"))["faro"]["deducida"])
        # restaurado en el laptop (su marca «vivo», más vieja que la carpeta de allá): le gana a la deducida igual
        agentes.marcar(self.cfg("laptop"), "faro", "vivo")
        import os
        import time

        os.utime(raiz / agentes.ELIMINADOS / "faro", (time.time() + 3600, time.time() + 3600))
        self.foto("servidor", "laptop")
        self.assertEqual(self.en_la_lista("laptop"), (["eco", "faro"], ["eco", "faro"]))
        agentes.crear(self.cfg("servidor"), self.rutas["servidor"], "Faro")
        self.assertNotIn("faro", agentes.marcas_para_la_foto(self.cfg("servidor")))

    def test_una_foto_con_marcas_malas_se_limpia(self):
        import json

        from telar import espejo

        crudo = {"version": espejo.VERSION, "hilos": [], "agentes_marcas": {
            "faro": {"estado": "eliminado", "cuando": "2026-12-01T10:00:00-03:00", "maquina": "servidor"},
            "../x": {"estado": "eliminado", "cuando": "2026-12-01T10:00:00-03:00"},
            "eco": {"estado": "borrado", "cuando": "2026-12-01T10:00:00-03:00"},
            "otro": "eliminado"}}
        limpia = espejo.guardar(self.cfg("laptop"), "servidor", json.dumps(crudo))
        self.assertEqual(list(limpia["agentes_marcas"]), ["faro"])
        self.assertEqual(self.en_la_lista("laptop"), (["eco"], ["eco"]))


class SoloEnUnaMaquina(DosMaquinas):
    """Un agente creado en el laptop que nunca se versionó (su carpeta está solo ahí), con los agentes viviendo en el
    servidor (`[agentes] en`). Eliminarlo y traerlo de vuelta funcionan donde está su carpeta, sin mudarlo primero y sin
    commitear nada; pedido desde el servidor, va al laptop. Abrirlo y encargarle algo no pueden funcionar: la fila de
    AGENTES lo dice y no se ofrece encargarle."""

    def setUp(self):
        super().setUp()
        agentes.crear(self.cfg("laptop"), self.rutas["laptop"], "Nota")
        self.pedidos = []

    def ctx(self, m):
        from telar.cli import Contexto

        return Contexto(config=self.cfg(m))

    def bus(self):
        """El bus entre las dos: lo que una le pide a la otra lo atiende la otra como su nodo (`_agentes`)."""
        from contextlib import ExitStack
        from unittest import mock

        from telar.servicios import ErrorDeServicio
        from telar.servicios import agentes as servicio

        def pedir(cfg, maquina, tema, datos, espera=0):
            self.pedidos.append((maquina, tema, datos))
            ctx = self.ctx(maquina)
            try:
                for verbo, hacer in (("eliminar", servicio.eliminar_aqui), ("restaurar", servicio.restaurar_aqui),
                                     ("abrir", servicio.abrir_aqui)):
                    if datos.get(verbo):
                        return hacer(ctx, datos[verbo])
                return {"ok": True, "agentes": []}
            except ErrorDeServicio as e:
                return {"ok": False, "error": str(e), "codigo": e.codigo}

        pila = ExitStack()
        pila.enter_context(mock.patch("telar.bus.hay_bus", return_value=True))
        pila.enter_context(mock.patch("telar.bus.pedir", side_effect=pedir))
        return pila

    def head(self, m):
        return self.git("rev-parse", "HEAD", cwd=self.raices[m]).stdout

    def test_eliminar_y_restaurar_desde_su_maquina(self):
        from telar.servicios import agentes as servicio

        laptop = self.raices["laptop"] / "agentes"
        antes = self.head("laptop")
        self.assertEqual(self.git("status", "--porcelain", cwd=self.raices["laptop"]).stdout, "?? agentes/nota/\n")
        with self.bus():
            r = servicio.eliminar(self.ctx("laptop"), "nota")
        # se le preguntó al servidor (donde viven los agentes), allá no estaba, y se eliminó aquí
        self.assertEqual(self.pedidos, [("servidor", "agentes", {"eliminar": "nota"})])
        self.assertTrue(r["ok"])
        self.assertEqual(r["clave"], "nota")
        self.assertFalse((laptop / "nota").exists())
        self.assertTrue((laptop / agentes.ELIMINADOS / "nota" / "CLAUDE.md").is_file())
        # sin commit: nunca estuvo versionada
        self.assertNotIn("commit", r)
        self.assertEqual(self.head("laptop"), antes)
        # la marca, de aquí; y ya no sale en AGENTES
        self.assertEqual(agentes.marcas_propias(self.cfg("laptop"))["nota"]["estado"], "eliminado")
        self.assertEqual(agentes.marcas_propias(self.cfg("laptop"))["nota"]["maquina"], "laptop")
        self.assertEqual(self.en_la_lista("laptop"), (["eco", "faro"], ["eco", "faro"]))
        self.assertEqual([(x["clave"], x["maquina"]) for x in agentes.eliminados(self.cfg("laptop"))], [("nota", "")])

        # traerlo de vuelta: aquí, donde quedó su carpeta, sin preguntarle a nadie
        self.pedidos.clear()
        with self.bus():
            r = servicio.restaurar(self.ctx("laptop"), "nota")
        self.assertEqual(self.pedidos, [])
        self.assertTrue(r["ok"])
        self.assertNotIn("commit", r)
        self.assertTrue((laptop / "nota" / "CLAUDE.md").is_file())
        self.assertEqual(self.head("laptop"), antes)
        self.assertEqual(agentes.marcas_propias(self.cfg("laptop"))["nota"]["estado"], "vivo")
        self.assertEqual(self.en_la_lista("laptop"), (["eco", "faro", "nota"], ["eco", "faro", "nota"]))

    def test_si_esta_en_las_dos_manda_donde_vive(self):
        # la misma carpeta también en el servidor: se elimina allá, como siempre, y aquí no se toca
        from telar.servicios import agentes as servicio

        agentes.crear(self.cfg("servidor"), self.rutas["servidor"], "Nota")
        with self.bus():
            servicio.eliminar(self.ctx("laptop"), "nota")
        self.assertEqual(self.pedidos, [("servidor", "agentes", {"eliminar": "nota"})])
        self.assertTrue((self.raices["servidor"] / "agentes" / agentes.ELIMINADOS / "nota").is_dir())
        self.assertTrue((self.raices["laptop"] / "agentes" / "nota").is_dir())

    def test_pedido_desde_la_maquina_sin_su_carpeta_va_a_la_que_la_tiene(self):
        # en la página del servidor sale por la foto del laptop; eliminarlo y traerlo de vuelta desde ahí van al laptop
        from telar.servicios import agentes as servicio

        self.foto("laptop", "servidor")
        with self.bus():
            r = servicio.eliminar(self.ctx("servidor"), "nota")
        self.assertEqual(self.pedidos, [("laptop", "agentes", {"eliminar": "nota"})])
        self.assertTrue(r["ok"])
        self.assertTrue((self.raices["laptop"] / "agentes" / agentes.ELIMINADOS / "nota").is_dir())
        # el servidor ya no lo muestra (la marca, también allá), y lo trae de vuelta pidiéndoselo al laptop
        self.assertEqual(self.en_la_lista("servidor"), (["eco", "faro"], ["eco", "faro"]))
        self.assertEqual([(x["clave"], x["maquina"]) for x in agentes.eliminados(self.cfg("servidor"))], [("nota", "laptop")])
        self.pedidos.clear()
        with self.bus():
            servicio.restaurar(self.ctx("servidor"), "nota")
        self.assertEqual(self.pedidos, [("laptop", "agentes", {"restaurar": "nota"})])
        self.assertTrue((self.raices["laptop"] / "agentes" / "nota" / "CLAUDE.md").is_file())

    def test_la_fila_de_agentes_lo_dice_y_no_se_le_encarga(self):
        from telar import objetos
        from telar.servicios import ErrorDeServicio
        from telar.servicios import config as servicio_config
        from telar.servicios import encargos

        # sin la foto del servidor no se sabe: la fila de siempre
        filas = {s["clave"]: s for s in servicio_config._agentes(self.cfg("laptop"))}
        self.assertNotIn("solo_aqui", filas["agente:nota"])
        self.foto("servidor", "laptop")
        filas = {s["clave"]: s for s in servicio_config._agentes(self.cfg("laptop"))}
        self.assertIn("su carpeta está solo en esta máquina y los agentes viven en servidor", filas["agente:nota"]["solo_aqui"])
        self.assertEqual(filas["agente:nota"]["vive_en"], "servidor")
        self.assertNotIn("solo_aqui", filas["agente:faro"])
        # la vista de agentes, sin respuesta del servidor: lo dice igual, por su foto (los demás, sin noticias)
        from unittest import mock

        from telar.servicios import agentes as servicio

        with mock.patch.object(servicio, "estado_local", side_effect=lambda ctx: []), \
                mock.patch("telar.bus.hay_bus", return_value=False):
            vista = {x["agente"]["clave"]: x for x in servicio.lista(self.ctx("laptop")).model_dump()["agentes"]}
        self.assertIn("solo en esta máquina", vista["nota"]["solo_aqui"])
        self.assertTrue(vista["faro"]["sin_noticias"])
        # encargarle algo: no, y por qué (en vez de un encargo que nadie abriría)
        with self.bus(), self.assertRaises(ErrorDeServicio) as e:
            encargos.encargar(self.ctx("laptop"), "nota", "hola")
        self.assertEqual(e.exception.codigo, 409)
        self.assertIn("no se puede abrir ni encargarle nada", str(e.exception))
        self.assertEqual(self.pedidos, [])
        # y su objeto no ofrece «encargar» (el ⋯ de su fila); el de los demás, sí
        tipo = objetos.Agente()
        acciones = {o.id: [a.nombre for a in o.acciones] for o in tipo.listar(self.ctx("laptop")).objetos}
        self.assertEqual(acciones["nota"], [])
        self.assertEqual(acciones["faro"], ["encargar"])
