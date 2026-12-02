"""Crear un agente deja uno que funciona (telar.servicios.agentes.nuevo): donde viven los agentes, con su carpeta
commiteada y subida, y en AGENTES al tiro en las dos máquinas. Si los agentes viven en otra máquina, se le pide a ella
por el bus; si no responde, no se crea nada (uno creado aquí quedaría «solo aquí»: no se abre ni se le encarga nada)."""

from __future__ import annotations

import io
import json
from contextlib import ExitStack, redirect_stdout
from unittest import mock

from test_agentes_eliminar import DosMaquinas  # noqa: E402  (y con eso, src/ en el camino)

from telar import agentes


class CrearEnDosMaquinas(DosMaquinas):
    """Los dos clones de DosMaquinas (el laptop y el servidor, con `[agentes] en = "servidor"`), y el bus entre ellos:
    lo que una le pide a la otra lo atiende la otra como su nodo (telar.servicios.agentes.atender)."""

    def setUp(self):
        super().setUp()
        self.pedidos = []
        self.respuesta = None   # una respuesta fija del bus (la otra máquina caída, un telar de antes)

    def ctx(self, m):
        from telar.cli import Contexto

        return Contexto(config=self.cfg(m))

    def bus(self):
        from telar.servicios import agentes as servicio

        def pedir(cfg, maquina, tema, datos, espera=0):
            self.pedidos.append((maquina, tema, datos))
            if self.respuesta is not None:
                return self.respuesta
            return servicio.atender(self.ctx(maquina), datos)

        pila = ExitStack()
        pila.enter_context(mock.patch("telar.bus.hay_bus", return_value=True))
        pila.enter_context(mock.patch("telar.bus.pedir", side_effect=pedir))
        return pila

    def nuevo(self, m, nombre, **kw):
        from telar.servicios import agentes as servicio

        with self.bus():
            return servicio.nuevo(self.ctx(m), nombre, **kw)

    def head(self, m):
        return self.git("rev-parse", "HEAD", cwd=self.raices[m]).stdout.strip()

    def arriba(self):
        return self.git("rev-parse", "main", cwd=self.raices["servidor"].parent / "remoto.git").stdout.strip()

    def del_commit(self, m):
        return sorted(self.git("show", "--name-only", "--format=", "HEAD", cwd=self.raices[m]).stdout.split())

    def filas(self, m):
        from telar.servicios import config as servicio_config

        return {s["clave"].removeprefix(agentes.PREFIJO): s for s in servicio_config._agentes(self.cfg(m))}

    def test_crear_desde_la_que_no_es_lo_crea_alla(self):
        from telar.servicios import agentes as servicio

        # la foto del servidor que tiene el laptop es de antes de crearlo
        self.foto("servidor", "laptop")
        r = self.nuevo("laptop", "Nota", para="tomar notas")
        self.assertEqual(self.pedidos, [("servidor", "agentes", {"nuevo": {"nombre": "Nota", "para": "tomar notas", "icono": ""}})])
        self.assertTrue(r["ok"])
        self.assertEqual((r["clave"], r["maquina"]), ("nota", "servidor"))
        # su carpeta, en el servidor; en el laptop, nada todavía
        self.assertTrue((self.raices["servidor"] / "agentes" / "nota" / "CLAUDE.md").is_file())
        self.assertFalse((self.raices["laptop"] / "agentes" / "nota").exists())
        self.assertEqual(self.git("status", "--porcelain", cwd=self.raices["laptop"]).stdout, "")
        # commiteada y subida, en el servidor
        self.assertEqual(r["commit"]["estado"], "subido")
        self.assertEqual(self.head("servidor"), self.arriba())

        # AGENTES, en las dos: en el servidor, de aquí; en el laptop, al tiro (sin esperar la foto de allá), con su
        # máquina, sin ⚠
        self.assertIn("nota", self.en_la_lista("servidor")[0])
        fila = self.filas("laptop")["nota"]
        self.assertEqual((fila["nombre"], fila["maquina"], fila.get("recien")), ("Nota", "servidor", True))
        self.assertNotIn("solo_aqui", fila)
        # y abrirlo desde el laptop va al servidor (allá falta el motor: lo dice allá, no «no hay un agente»)
        self.pedidos.clear()
        from telar.servicios import ErrorDeServicio

        with self.bus(), self.assertRaises(ErrorDeServicio) as e:
            servicio.abrir(self.ctx("laptop"), "nota")
        self.assertEqual(self.pedidos, [("servidor", "agentes", {"abrir": "nota"})])
        self.assertIn("motor", str(e.exception))

        # el laptop trae la carpeta: de aquí, sin ⚠ aunque la foto del servidor (de antes) no lo traiga
        self.git("pull", "-q", cwd=self.raices["laptop"])
        fila = self.filas("laptop")["nota"]
        self.assertNotIn("solo_aqui", fila)
        self.assertNotIn("maquina", fila)
        self.assertEqual(agentes.creados_alla(self.cfg("laptop")), {})
        # y con la foto nueva del servidor, lo mismo
        self.foto("servidor", "laptop")
        self.assertNotIn("solo_aqui", self.filas("laptop")["nota"])

    def test_la_foto_de_alla_lo_reemplaza(self):
        self.nuevo("laptop", "Nota")
        self.foto("servidor", "laptop")
        # la foto ya lo trae: sale por ella (una sola fila), no por la marca
        self.assertEqual(agentes.creados_alla(self.cfg("laptop")), {})
        fila = self.filas("laptop")["nota"]
        self.assertEqual(fila["maquina"], "servidor")
        self.assertNotIn("recien", fila)
        self.assertEqual(sorted(self.filas("laptop")), ["eco", "faro", "nota"])

    def test_una_foto_de_bastante_despues_que_no_lo_trae_manda(self):
        import os
        import time

        from telar import espejo

        self.nuevo("laptop", "Nota")
        self.assertIn("nota", agentes.creados_alla(self.cfg("laptop")))
        # una foto del servidor sin él (se borró a mano allá), llegada mucho después de crearlo
        (self.raices["servidor"] / "agentes" / "nota" / "CLAUDE.md").unlink()
        self.foto("servidor", "laptop")
        ruta = espejo.carpeta(self.cfg("laptop")) / "servidor.json"
        datos = json.loads(ruta.read_text())
        datos["recibido"] = time.time() + 10 * agentes.CREADO_HACE
        ruta.write_text(json.dumps(datos))
        os.utime(ruta, None)
        self.assertEqual(agentes.creados_alla(self.cfg("laptop")), {})
        self.assertNotIn("nota", self.filas("laptop"))

    def test_el_commit_lleva_solo_su_carpeta(self):
        servidor = self.raices["servidor"]
        # lo que había sin commitear en el servidor se queda así
        (servidor / "agentes" / "faro" / "bitacora.md").write_text("# a medias\n")
        (servidor / "suelto.md").write_text("nada que ver\n")
        r = self.nuevo("laptop", "Nota")
        self.assertEqual(self.del_commit("servidor"), [f"agentes/nota/{x}" for x in
                                                       ("CLAUDE.md", "README.md", "agente.toml", "bitacora.md", "memoria/MEMORY.md")])
        self.assertIn("Nota", self.git("log", "-1", "--format=%s", cwd=servidor).stdout)
        self.assertEqual(sorted(self.git("status", "--porcelain", cwd=servidor).stdout.splitlines()),
                         [" M agentes/faro/bitacora.md", "?? suelto.md"])
        self.assertTrue(r["commit"]["subido"])

    def test_si_la_otra_no_responde_no_se_crea_nada(self):
        from telar.servicios import ErrorDeServicio

        antes = {m: self.head(m) for m in ("laptop", "servidor")}
        self.respuesta = {"ok": False, "error": "servidor no respondió a tiempo (¿está apagada o sin su nodo?)"}
        with self.assertRaises(ErrorDeServicio) as e:
            self.nuevo("laptop", "Nota")
        self.assertEqual(e.exception.codigo, 503)
        texto = str(e.exception)
        self.assertIn("no se creó nada, ni allá ni aquí", texto)
        self.assertIn('[agentes.nota] en = "aqui"', texto)
        for m in ("laptop", "servidor"):
            self.assertFalse((self.raices[m] / "agentes" / "nota").exists(), m)
            self.assertEqual(self.head(m), antes[m])
        self.assertEqual(agentes.marcas_propias(self.cfg("laptop")), {})
        self.assertNotIn("nota", self.filas("laptop"))

    def test_sin_bus_tampoco(self):
        from telar.servicios import ErrorDeServicio
        from telar.servicios import agentes as servicio

        with self.assertRaises(ErrorDeServicio) as e:
            servicio.nuevo(self.ctx("laptop"), "Nota")
        self.assertIn("aquí no hay bus", str(e.exception))
        self.assertFalse((self.raices["laptop"] / "agentes" / "nota").exists())

    def test_un_telar_de_antes_alla_no_sabe_crear(self):
        from telar.servicios import ErrorDeServicio

        self.respuesta = {"ok": True, "agentes": []}   # lo que responde un nodo que no conoce «nuevo»
        with self.assertRaises(ErrorDeServicio) as e:
            self.nuevo("laptop", "Nota")
        self.assertIn("actualízalo", str(e.exception))
        self.assertEqual(agentes.marcas_propias(self.cfg("laptop")), {})

    def test_lo_que_dice_alla_y_lo_que_choca_aqui(self):
        from telar.servicios import ErrorDeServicio

        # allá ya hay uno con ese nombre (aquí todavía no llegó): el error de allá, tal cual
        agentes.crear(self.cfg("servidor"), self.rutas["servidor"], "Vela")
        with self.assertRaises(ErrorDeServicio) as e:
            self.nuevo("laptop", "Vela")
        self.assertEqual(e.exception.codigo, 409)
        self.assertIn("ya hay un agente", str(e.exception))
        # aquí hay uno (solo aquí): ni se pregunta, chocaría al traer la carpeta
        self.pedidos.clear()
        agentes.crear(self.cfg("laptop"), self.rutas["laptop"], "Nota")
        with self.assertRaises(ErrorDeServicio):
            self.nuevo("laptop", "nota")
        self.assertEqual(self.pedidos, [])

    def test_donde_viven_se_crea_aqui_y_se_sube(self):
        r = self.nuevo("servidor", "Nota")
        self.assertEqual(self.pedidos, [])
        self.assertNotIn("maquina", r)
        self.assertEqual(r["commit"]["estado"], "subido")
        self.assertEqual(self.head("servidor"), self.arriba())
        self.assertTrue(all(x.startswith("agentes/nota/") for x in self.del_commit("servidor")))

    def test_con_en_aqui_se_respeta(self):
        # esta configuración dice que ese agente vive aquí: se crea aquí, sin preguntarle a nadie, y se sube
        ruta = self.rutas["laptop"]
        ruta.write_text(ruta.read_text() + '\n[agentes.nota]\nen = "aqui"\n')
        r = self.nuevo("laptop", "Nota")
        self.assertEqual(self.pedidos, [])
        self.assertTrue((self.raices["laptop"] / "agentes" / "nota" / "CLAUDE.md").is_file())
        self.assertEqual(r["commit"]["estado"], "subido")
        self.assertTrue(all(x.startswith("agentes/nota/") for x in self.del_commit("laptop")))
        self.assertNotIn("solo_aqui", self.filas("laptop")["nota"])

    def test_la_orden_tambien_va_donde_viven(self):
        from telar.cli import Contexto
        from telar.ordenes import agentes as orden

        salida = io.StringIO()
        with self.bus(), redirect_stdout(salida):
            codigo = orden.main(["nuevo", "Nota", "--json"], Contexto(config=self.cfg("laptop")))
        self.assertEqual(codigo, 0, salida.getvalue())
        self.assertEqual(json.loads(salida.getvalue())["maquina"], "servidor")
        self.assertEqual([p[2] for p in self.pedidos], [{"nuevo": {"nombre": "Nota", "para": "", "icono": ""}}])
        self.assertTrue((self.raices["servidor"] / "agentes" / "nota").is_dir())
