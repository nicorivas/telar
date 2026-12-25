"""La página por https en macOS (21-dic-2026): `tailscale serve` hacia la IP de Tailscale del laptop conectaba y no
contestaba nunca, porque la extensión de Tailscale no alcanza la IP de su propia máquina, y la página escuchaba solo ahí.
Ahora escucha además en 127.0.0.1. Por esa entrada todo pedido parece de esta máquina, venga de quien venga: tiene que
pedir la llave igual, y no creer lo que diga `X-Forwarded-For`."""

from __future__ import annotations

import asyncio
import contextlib
import http.client
import io
import json
import socket
import tempfile
import threading
import time
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import instalacion
from telar.ordenes import serve

try:
    import uvicorn
    import websockets
    from websockets.asyncio.client import connect

    from telar import api, api_web
except ImportError:  # sin el extra «serve»
    uvicorn = None

LLAVE = "llave-de-prueba"
NOMBRE = "faro.ejemplo.ts.net"
#: lo que `tailscale serve` le agrega a cada pedido hacia un puerto (deja el `Host` como llegó; ipn/ipnlocal/serve.go, 1.102.4)
DE_TAILSCALE = {"Host": NOMBRE, "X-Forwarded-Host": NOMBRE, "X-Forwarded-Proto": "https", "X-Forwarded-For": "100.70.1.2"}


def _puerto_libre() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class PorLocalhost(Prueba):
    def setUp(self):
        super().setUp()
        if uvicorn is None:
            self.skipTest("sin el extra «serve»")
        self.puerto = _puerto_libre()
        for clave in ("web", "web_url", "web_local"):
            self.addCleanup(lambda c=clave: hasattr(api.app.state, c) and delattr(api.app.state, c))

    def servidores(self, *argv, macos=True, ip="100.1.2.3"):
        """Los servidores de más que arma `telar serve --web …`, sin correrlos; y lo que dijo por stderr."""
        armados, err = [], io.StringIO()
        config = SimpleNamespace(modulos=(), estado=tempfile.mkdtemp(), bus=SimpleNamespace(url=""))
        with mock.patch.object(instalacion, "HTTPS_POR_LOCALHOST", macos), \
                mock.patch("telar.ordenes.equipo.ip_de_tailscale", return_value=ip), \
                mock.patch.object(api_web, "llave", return_value=LLAVE), \
                mock.patch("telar.salida.recortar_registro"), \
                mock.patch.object(serve, "_correr", side_effect=lambda uv, p, otros, nodo=None: armados.extend(otros) or 0), \
                contextlib.redirect_stderr(err), contextlib.redirect_stdout(io.StringIO()):
            codigo = serve.main(["--puerto", "8771", "--web", "--web-puerto", str(self.puerto), *argv],
                                SimpleNamespace(config=config))
        self.assertEqual(codigo, 0)
        return armados, err.getvalue()

    CON_HTTPS = ("--web-url", f"https://{NOMBRE}")

    def donde(self, armados):
        return [(c.host, c.port) for c in armados]

    def test_en_macos_con_https_delante_escucha_ademas_en_localhost(self):
        armados, err = self.servidores(*self.CON_HTTPS)
        self.assertEqual(self.donde(armados), [("100.1.2.3", self.puerto), ("127.0.0.1", self.puerto)])
        self.assertIs(armados[0].app, armados[1].app, "la misma: un boleto para entrar sirve una vez")
        self.assertEqual([c.proxy_headers for c in armados], [False, False])
        self.assertEqual((api.app.state.web, api.app.state.web_local, err),
                         (f"http://100.1.2.3:{self.puerto}", f"http://127.0.0.1:{self.puerto}", ""))

    def test_sin_https_delante_o_en_linux_no(self):
        for argv, macos in (((), True), (self.CON_HTTPS, False)):
            armados, _ = self.servidores(*argv, macos=macos)
            self.assertEqual(self.donde(armados), [("100.1.2.3", self.puerto)], (argv, macos))
            self.assertFalse(hasattr(api.app.state, "web_local"))

    def test_sin_tailscale_ya_esta_en_localhost(self):
        armados, _ = self.servidores(*self.CON_HTTPS, ip="")
        self.assertEqual(self.donde(armados), [("127.0.0.1", self.puerto)])
        self.assertEqual(api.app.state.web_local, f"http://127.0.0.1:{self.puerto}")

    def test_con_el_puerto_ocupado_lo_dice_y_sigue(self):
        with socket.socket() as otro:
            otro.bind(("127.0.0.1", self.puerto))
            otro.listen()
            armados, err = self.servidores(*self.CON_HTTPS)
        self.assertEqual(self.donde(armados), [("100.1.2.3", self.puerto)])
        self.assertIn("ocupado", err)
        self.assertFalse(hasattr(api.app.state, "web_local"))

    # ── con el servidor de verdad, y los pedidos como los manda tailscale serve ──

    def levantar(self):
        armados, _ = self.servidores(*self.CON_HTTPS)
        servidor = uvicorn.Server(armados[1])
        hilo = threading.Thread(target=servidor.run, daemon=True)
        hilo.start()

        def apagar():
            servidor.should_exit = True
            hilo.join(10)

        self.addCleanup(apagar)
        for _ in range(200):
            if servidor.started:
                return
            time.sleep(0.05)
        self.fail("no arrancó")

    def pedir(self, metodo, ruta, cuerpo=None, **cabeceras):
        c = http.client.HTTPConnection("127.0.0.1", self.puerto, timeout=10)
        self.addCleanup(c.close)
        c.request(metodo, ruta, body=cuerpo, headers={**DE_TAILSCALE, **cabeceras})
        r = c.getresponse()
        r.read()
        return r

    def test_pide_la_llave_igual(self):
        self.levantar()
        for metodo, ruta in (("GET", "/"), ("GET", "/api/salud"), ("GET", "/maquinas.json"), ("GET", "/eventos"),
                             ("POST", "/servidores/quitar"), ("GET", "/?k=otra")):
            for mas in ({}, {"Host": f"127.0.0.1:{self.puerto}", "X-Forwarded-For": "127.0.0.1"}, {"Cookie": "telar_panel=otra"}):
                self.assertEqual(self.pedir(metodo, ruta, **mas).status, 403, (metodo, ruta, mas))
        r = self.pedir("GET", f"/?k={LLAVE}")
        self.assertEqual((r.status, r.headers["location"]), (302, "/"))
        self.assertEqual(self.pedir("GET", "/api/salud", Cookie=r.headers["set-cookie"].split(";")[0]).status, 200)

    def test_escribir_solo_desde_la_direccion_https(self):
        self.levantar()
        cuerpo = json.dumps({"url": "http://100.70.9.9:8780"})
        for origen, codigo in ((f"https://{NOMBRE}", 200), ("https://malo.example", 403),
                               (f"http://127.0.0.1:{self.puerto}", 403)):
            r = self.pedir("POST", "/servidores/quitar", cuerpo, Cookie=f"telar_panel={LLAVE}", Origin=origen)
            self.assertEqual(r.status, codigo, origen)

    def test_pedir_entrar_al_bus_no_le_cree_a_x_forwarded_for(self):
        self.levantar()
        with mock.patch("telar.unirse.administra_aqui", return_value=True), mock.patch("telar.unirse.quien_es") as quien:
            self.assertEqual(self.pedir("POST", "/unirse", "{}").status, 403)
            self.assertEqual(self.pedir("GET", "/unirse/servidor").status, 404)
        quien.assert_not_called()

    def test_los_websocket_con_llave_y_desde_la_direccion_https(self):
        self.levantar()

        async def abre(ruta, origen, llave):
            cabeceras = {k: v for k, v in DE_TAILSCALE.items() if k != "Host"}
            if llave:
                cabeceras["Cookie"] = f"telar_panel={llave}"
            # la dirección es la de fuera (de ahí sale el `Host`); la conexión, a localhost, como la del proxy
            try:
                async with connect(f"ws://{NOMBRE}{ruta}", host="127.0.0.1", port=self.puerto, origin=origen,
                                   additional_headers=cabeceras, open_timeout=10):
                    return True
            except websockets.InvalidStatus as e:
                self.assertEqual(e.response.status_code, 403)
                return False

        propio = f"https://{NOMBRE}"

        async def puente(ws, *_):
            await ws.close()

        with mock.patch("telar.terminal.puente", side_effect=puente), mock.patch.object(api_web, "_anotar_visto"):
            for ruta in ("/eventos", "/pty?hilo=uno"):
                for origen, llave, entra in ((propio, LLAVE, True), (propio, "", False), (propio, "otra", False),
                                             ("https://malo.example", LLAVE, False), (None, LLAVE, False)):
                    self.assertEqual(asyncio.run(abre(ruta, origen, llave)), entra, (ruta, origen, llave))


if __name__ == "__main__":
    import unittest

    unittest.main()
