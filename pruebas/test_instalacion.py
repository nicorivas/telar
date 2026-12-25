"""Lo que escribe `telar instalar` (telar.instalacion): el servicio de telar serve y el [bus]."""

from __future__ import annotations

import contextlib
import io
import json
import plistlib
import tempfile
import tomllib
import unittest
from pathlib import Path
from types import SimpleNamespace as N
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import instalacion


class LoQueEscribe(Prueba):
    def test_argumentos(self):
        self.assertEqual(instalacion.argumentos(), ["serve", "--web"])
        self.assertEqual(instalacion.argumentos(nodo=True, equipo=True), ["serve", "--equipo", "--nodo", "--web"])

    def test_path_sin_repetir_y_con_lo_basico(self):
        donde = {"telar": "/h/.local/bin/telar", "tmux": "/usr/bin/tmux", "claude": "/h/.local/bin/claude"}
        path = instalacion.ruta_path(donde.get).split(":")
        self.assertEqual(path[0], "/h/.local/bin")
        self.assertEqual((path.count("/h/.local/bin"), path.count("/usr/bin")), (1, 1))
        self.assertLessEqual({"/usr/local/bin", "/usr/bin", "/bin"}, set(path))

    def test_unidad_systemd(self):
        u = instalacion.unidad_systemd("/h/.local/bin/telar", ["serve", "--nodo", "--web"], "/h/.local/bin:/bin",
                                       esperar_tailscale=True)
        self.assertIn("ExecStart=/h/.local/bin/telar serve --nodo --web\n", u)
        self.assertIn("Environment=PATH=/h/.local/bin:/bin\n", u)
        self.assertIn("KillMode=process", u)
        self.assertIn("ExecStartPre=", u)
        sin = instalacion.unidad_systemd("/t", ["serve", "--web"], "/bin", esperar_tailscale=False)
        self.assertNotIn("ExecStartPre", sin)

    def test_plist_es_valido(self):
        texto = instalacion.plist_launchd("/Users/a b/telar", ["serve", "--web"], "/x:/bin", "/Users/a/l.log")
        d = plistlib.loads(texto.encode())
        self.assertEqual(d["Label"], instalacion.ETIQUETA)
        self.assertEqual(d["ProgramArguments"], ["/Users/a b/telar", "serve", "--web"])
        self.assertEqual(d["EnvironmentVariables"]["PATH"], "/x:/bin")
        self.assertIs(d["KeepAlive"], True)
        # sin esto, launchd le frena el disco y `/proyectos` tarda de 1 a 60 s
        self.assertEqual(d["ProcessType"], "Interactive")
        self.assertEqual(d["StandardOutPath"], "/Users/a/l.log")

    def test_doctor_avisa_del_plist_de_antes(self):
        from telar.ordenes import doctor

        nuevo = instalacion.plist_launchd("/x/telar", ["serve"], "/bin", "/l.log")
        viejo = nuevo.replace("  <key>ProcessType</key><string>Interactive</string>\n", "")
        self.assertNotEqual(nuevo, viejo)
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp) / "telar.plist"
            with mock.patch.object(instalacion, "ruta_servicio", return_value=f):
                self.assertEqual(doctor._disco_frenado(), [], "sin servicio, nada")
                f.write_text(nuevo, encoding="utf-8")
                self.assertEqual(doctor._disco_frenado(), [])
                f.write_text(viejo, encoding="utf-8")
                (r,) = doctor._disco_frenado()
                self.assertEqual((r["estado"], r["arreglo"].startswith("telar instalar")), (doctor.AVISO, True))

    def test_bloque_bus_es_toml(self):
        base = 'raiz = "~/x"\n'
        datos = tomllib.loads(base + instalacion.bloque_bus("nats://100.1.2.3:4222", "~/.config/telar/bus.token", "ana"))
        self.assertEqual(datos["bus"], {"url": "nats://100.1.2.3:4222", "token": "~/.config/telar/bus.token", "persona": "ana"})
        self.assertNotIn("persona", tomllib.loads(instalacion.bloque_bus("nats://h:4222", "t"))["bus"])

    def test_escribir_si_cambia(self):
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp) / "a" / "s.service"
            self.assertTrue(instalacion.escribir_si_cambia(f, "x\n"))
            self.assertFalse(instalacion.escribir_si_cambia(f, "x\n"))
            self.assertTrue(instalacion.escribir_si_cambia(f, "y\n"))
            self.assertEqual(f.read_text(), "y\n")


class ConHttpsDelante(Prueba):
    """`--web-url` sin `--web-socket`: un `tailscale serve` que pasa la página a su puerto, en un laptop o un servidor. No
    es la puerta de un servidor con alojados (`--web-socket`), que deja a la página sin puerto propio."""

    URL = "https://faro.ejemplo.ts.net"

    def setUp(self):
        super().setUp()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.servicio = Path(tmp.name) / "telar-serve.service"
        (Path(tmp.name) / "panel.llave").write_text("la-llave\n")
        for parche in (mock.patch.object(instalacion, "ruta_servicio", return_value=self.servicio),
                       mock.patch.object(instalacion, "HTTPS_POR_LOCALHOST", False),  # Linux; macOS, en su prueba
                       mock.patch("telar.ordenes.equipo.ip_de_tailscale", return_value="100.1.2.3"),
                       mock.patch("telar.api_web.ruta_llave", return_value=Path(tmp.name) / "panel.llave")):
            parche.start()
            self.addCleanup(parche.stop)

    def escribir(self, **como):
        self.servicio.write_text(instalacion.unidad_systemd("/x/telar", instalacion.argumentos(nodo=True, **como), "/bin",
                                                            esperar_tailscale=False), encoding="utf-8")

    def test_sigue_en_su_puerto(self):
        self.assertEqual(instalacion.argumentos(web_url=self.URL), ["serve", "--web", "--web-url", self.URL])
        self.assertEqual(instalacion.argumentos(web_puerto=8790, web_url=self.URL),
                         ["serve", "--web", "--web-puerto", "8790", "--web-url", self.URL])
        self.assertNotIn("--web", instalacion.argumentos(web_socket="/run/x.sock", web_url=self.URL), "detrás de la puerta, no")

    def test_instalar_de_nuevo_la_conserva_y_no_la_quita(self):
        from telar.ordenes import instalar

        self.assertEqual(instalar._como_sirve(N(web_url=self.URL + "/")), ("", self.URL, 0))
        self.escribir(web_url=self.URL, web_puerto=8790)
        self.assertEqual(instalar._como_sirve(N()), ("", self.URL, 8790))
        self.assertEqual(instalar._como_sirve(N(web_url="no")), ("", "", 8790))

    def test_el_plan_escribe_el_servicio_y_niega_una_direccion_con_ruta(self):
        from telar.ordenes import instalar

        def plan(url):
            o = N(bus="", token="", persona="", sin_servicio=False, sin_agente=True, unirse=None, servidor="", web_puerto=0,
                  web_socket="", web_url=url)
            with mock.patch.object(instalar, "_servicio") as escribe, mock.patch.object(instalar, "version_corriendo", return_value=""):
                for hacer, que in instalar._plan(N(config=N(bus=N(url="", persona=""), repos=(), modulos=())), o, self.servicio):
                    if "servicio" in que:
                        hacer()
            return escribe.call_args[0][1]

        self.assertIn(self.URL, plan(self.URL))
        with self.assertRaises(instalar.ErrorDeUso):
            plan(self.URL + "/telar")

    def test_al_final_dice_por_donde_se_entra_con_la_llave(self):
        from telar.ordenes import instalar

        def dice(**o):
            salida = io.StringIO()
            with contextlib.redirect_stdout(salida):
                instalar._decir_pagina(N(sin_servicio=False, **o))
            return salida.getvalue()

        self.assertIn(f"{self.URL}/?k=la-llave", dice(web_url=self.URL))
        self.escribir(web_url=self.URL)
        self.assertIn(f"{self.URL}/?k=la-llave", dice(), "también si ya estaba, y no se dijo ahora")
        self.escribir(web_socket="/run/x.sock", web_url=self.URL)
        self.assertNotIn("la-llave", dice(), "la puerta sabe quién es")

    def test_telar_abrir_la_prefiere_a_la_del_puerto(self):
        from telar import entrega

        def abre(salud):
            r = N(status=200, read=lambda: json.dumps(salud).encode())
            with mock.patch("http.client.HTTPConnection.request"), \
                    mock.patch("http.client.HTTPConnection.getresponse", return_value=r):
                return entrega.pagina_de_aqui()

        self.assertEqual(abre({"web": "http://100.1.2.3:8780", "web_url": self.URL}), self.URL)
        self.assertEqual(abre({"web": "http://100.1.2.3:8780", "web_url": ""}), "http://100.1.2.3:8780")
        self.assertEqual(abre({"web": "http://100.1.2.3:8790"}), "http://100.1.2.3:8790", "un telar serve de antes")
        # telar serve no contesta: la del servicio, o la de siempre
        with mock.patch("http.client.HTTPConnection.request", side_effect=OSError):
            self.assertEqual(entrega.pagina_de_aqui(), "http://100.1.2.3:8780")
            self.escribir(web_url=self.URL)
            self.assertEqual(entrega.pagina_de_aqui(), self.URL)

    def test_doctor_mira_que_tailscale_la_sirva(self):
        from telar.ordenes import doctor

        def revisa(dice, codigo=0):
            with mock.patch.object(doctor.subprocess, "run", return_value=N(returncode=codigo, stdout=dice)) as run:
                return doctor._https_delante(), run

        def sirve(destino, sitio="faro.ejemplo.ts.net:443"):
            return json.dumps({"Web": {sitio: {"Handlers": {"/": {"Proxy": destino}}}}})

        self.assertEqual(revisa("{}")[0], [], "sin servicio, nada")
        for como in ({}, {"web_url": "https://otra.example"}, {"web_url": self.URL, "web_socket": "/run/x.sock"}):
            self.escribir(**como)
            r, run = revisa("{}")
            self.assertEqual((r, run.called), ([], False), como)
        self.escribir(web_url=self.URL)
        ((r,), _) = revisa(sirve("http://100.1.2.3:8780"))
        self.assertEqual(r["estado"], doctor.OK)
        ((r,), _) = revisa("{}")
        self.assertEqual((r["estado"], "no la sirve" in r["dice"]), (doctor.AVISO, True))
        self.assertIn("tailscale serve --bg --https=443 http://100.1.2.3:8780", r["arreglo"])
        ((r,), _) = revisa(sirve("http://100.1.2.3:9999"))
        self.assertEqual((r["estado"], "9999" in r["dice"]), (doctor.AVISO, True))
        for salida, codigo in (("", 1), ("no es json", 0), ("[]", 0)):
            ((r,), _) = revisa(salida, codigo)
            self.assertEqual((r["estado"], "no pude" in r["dice"]), (doctor.AVISO, True))
        # otro puerto de entrada, y otro de la página
        self.escribir(web_url=self.URL + ":8443", web_puerto=8790)
        ((r,), _) = revisa(sirve("http://100.1.2.3:8790", "faro.ejemplo.ts.net:8443"))
        self.assertEqual(r["estado"], doctor.OK)

    def test_doctor_en_macos_pide_que_vaya_a_localhost(self):
        from telar.ordenes import doctor

        def revisa(destino, salud):
            dice = json.dumps({"Web": {"faro.ejemplo.ts.net:443": {"Handlers": {"/": {"Proxy": destino}}}}} if destino else {})
            with mock.patch.object(doctor.subprocess, "run", return_value=N(returncode=0, stdout=dice)), \
                    mock.patch("telar.ordenes.instalar.salud_corriendo", return_value=salud), \
                    mock.patch.object(instalacion, "HTTPS_POR_LOCALHOST", True):
                (r,) = doctor._https_delante()
            return r

        bien = {"version": "1", "web_local": "http://127.0.0.1:8780"}
        orden = "tailscale serve --bg --https=443 http://127.0.0.1:8780"
        self.escribir(web_url=self.URL)
        # a la IP propia: conecta y no contesta nunca
        r = revisa("http://100.1.2.3:8780", bien)
        self.assertEqual((r["estado"], "no llega" in r["dice"], orden in r["arreglo"]), (doctor.AVISO, True, True))
        r = revisa("", bien)
        self.assertEqual((r["estado"], "no la sirve" in r["dice"], orden in r["arreglo"]), (doctor.AVISO, True, True))
        for destino in ("http://127.0.0.1:8780", "http://localhost:8780/"):
            self.assertEqual(revisa(destino, bien)["estado"], doctor.OK, destino)
        # bien apuntado, y el servicio que corre no escucha ahí: es de antes, o el puerto está ocupado
        r = revisa("http://127.0.0.1:8780", {"version": "1"})
        self.assertEqual((r["estado"], "no escucha" in r["dice"]), (doctor.AVISO, True))
        # el servicio no contesta (recién reiniciado): eso lo dice otra revisión
        self.assertEqual(revisa("http://127.0.0.1:8780", {})["estado"], doctor.OK)


if __name__ == "__main__":
    unittest.main()
