"""Los archivos grandes en el visor: un .html se ve entero pese lo que pese (el documento no lo trae; `/archivos/ver` lo
manda de a poco, con el script de comentar), lo que nombra con rutas relativas se carga con el boleto de su carpeta,
un archivo de otra máquina llega por trozos del bus (con un bus de juguete que es otra carpeta), un .md o un texto
grande se muestra entero hasta TOPE_MOSTRAR y su comienzo después, y un binario es el estado de lo que no se muestra."""

from __future__ import annotations

import hashlib
import io
import os
import random
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest import mock
from urllib.parse import urljoin

from comun import HAY_FASTAPI, Prueba  # noqa: E402  (pone src/ en el camino)

from telar.servicios import ErrorDeServicio, archivos, documentos


def html_grande(destino: Path, mb: float) -> str:
    """Un .html autocontenido de juguete de más de `mb` MB: imágenes en base64 hechas al azar y un script propio."""
    import base64

    r = random.Random(7)
    partes = ["<!doctype html><html><head><meta charset='utf-8'><title>juguete</title></head><body><h1>Informe</h1>"]
    n = 0
    while sum(map(len, partes)) < mb * 1_000_000:
        n += 1
        img = base64.b64encode(r.randbytes(150_000)).decode()
        partes.append(f"<h2>Sección {n}</h2><p>Texto de la sección {n}.</p><img src='data:image/png;base64,{img}'>")
    partes.append("<script>document.title = 'corrió';</script></body></html>\n")
    texto = "".join(partes)
    destino.write_text(texto, encoding="utf-8")
    return texto


def md_grande(destino: Path, mb: float) -> bytes:
    r = random.Random(3)
    palabras = "telar hilo carpeta archivo visor página texto grande comentario sección dato línea".split()
    bloques, total, n = ["# Notas\n\n"], 0, 0
    while total < mb * 1_000_000:
        n += 1
        b = f"## Sección {n}\n\n" + " ".join(r.choice(palabras) for _ in range(80)) + ".\n\n"
        bloques.append(b)
        total += len(b.encode())
    datos = "".join(bloques).encode()
    destino.write_bytes(datos)
    return datos


class ConDosMaquinas(Prueba):
    """Esta máquina (laptop, `self.raiz`) y otra (servidor, `self.alla`), unidas por un bus de juguete: lo que se le
    pide al servidor lo contesta su nodo (`archivos.leer_para_otra`) sobre su carpeta, como por el bus de verdad."""

    def setUp(self):
        super().setUp()
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        base = Path(d.name).resolve()
        self.raiz, self.alla = base / "aqui", base / "alla"
        self.raiz.mkdir()
        self.alla.mkdir()
        bus = lambda: SimpleNamespace(url="nats://x", maquina="laptop", no_leer=("privado", "proyecto/privado"), entrada="")  # noqa: E731
        self.ctx = SimpleNamespace(config=SimpleNamespace(raiz=self.raiz, apps=(), bus=bus(), repos=(),
                                                          puerta=SimpleNamespace(entrada="", no_leer=())))
        self.ctx_alla = SimpleNamespace(config=SimpleNamespace(raiz=self.alla, apps=(), bus=bus(), repos=(),
                                                               puerta=SimpleNamespace(entrada="", no_leer=())))
        self.pedidos: list[dict] = []
        from telar import bus as mod_bus

        def pedir(config, maquina, verbo, datos, espera=30):
            self.pedidos.append(datos)
            if maquina != "servidor" or verbo != "archivo-leer":
                return {"ok": False, "error": f"{maquina} no respondió a tiempo"}
            return archivos.leer_para_otra(self.ctx_alla, datos)

        for parche in (mock.patch.object(mod_bus, "hay_bus", return_value=True),
                       mock.patch.object(mod_bus, "maquina", return_value="laptop"),
                       mock.patch.object(mod_bus, "pedir", side_effect=pedir),
                       mock.patch("telar.servicios.archivos.carpetas_de_hilos", return_value=[])):
            parche.start()
            self.addCleanup(parche.stop)


class UnHtmlGrande(ConDosMaquinas):
    def test_el_documento_no_lo_trae_y_no_se_niega(self):
        html_grande(self.raiz / "informe.html", 3)
        d = documentos.documento(self.ctx, "", "informe.html")
        self.assertEqual((d.error, d.texto, d.markdown, d.descarga, d.falla), ("", "", "", "", None))
        self.assertEqual(d.bytes, (self.raiz / "informe.html").stat().st_size)
        self.assertGreater(d.bytes, 2 * 1024 * 1024)

    def test_de_otra_maquina_tampoco_viaja_en_el_documento(self):
        html_grande(self.alla / "informe.html", 3)
        d = documentos.documento(self.ctx, "", "servidor:informe.html")
        self.assertEqual((d.error, d.texto, d.maquina, d.archivo), ("", "", "servidor", "servidor:informe.html"))
        self.assertEqual(d.bytes, (self.alla / "informe.html").stat().st_size)
        # un solo pedido, el del documento: el .html lo pide el iframe
        self.assertEqual(len(self.pedidos), 1)

    def test_un_binario_es_su_estado_con_bajar(self):
        (self.raiz / "plano.pdf").write_bytes(b"%PDF-1.7\x00" + os.urandom(5000))
        d = documentos.documento(self.ctx, "", "plano.pdf")
        self.assertEqual((d.falla.caso, d.texto, d.descarga), ("binario", "", str(self.raiz / "plano.pdf")))
        # de otra máquina, se baja desde aquí, que lo trae por trozos
        (self.alla / "foto.png").write_bytes(b"\x89PNG\x00" + os.urandom(5000))
        d = documentos.documento(self.ctx, "", "servidor:foto.png")
        self.assertEqual((d.falla.caso, d.falla.ruta, d.descarga), ("binario", "servidor:foto.png", f"servidor:{self.alla}/foto.png"))


class PorTrozos(ConDosMaquinas):
    def test_traer_junta_el_archivo_entero(self):
        datos = os.urandom(3 * archivos.TROZO + 1234)
        (self.alla / "x.bin").write_bytes(datos)
        f = io.BytesIO()
        alla, total = archivos.traer(self.ctx, "servidor", "x.bin", f)
        self.assertEqual((alla, total, f.getvalue()), (str(self.alla / "x.bin"), len(datos), datos))
        self.assertEqual(sorted(p["trozo"]["desde"] for p in self.pedidos), [0, archivos.TROZO, 2 * archivos.TROZO,
                                                                              3 * archivos.TROZO])

    def test_un_texto_viaja_comprimido(self):
        datos = md_grande(self.alla / "notas.md", 1)
        r = archivos.leer_para_otra(self.ctx_alla, {"ruta": "notas.md", "trozo": {"desde": 0}})
        self.assertTrue(r["trozo"]["zlib"])
        self.assertLess(len(r["trozo"]["datos"]), archivos.TROZO // 2)
        f = io.BytesIO()
        archivos.traer(self.ctx, "servidor", "notas.md", f)
        self.assertEqual(f.getvalue(), datos)

    def test_lo_que_no_se_trae(self):
        (self.alla / ".env").write_text("llave")
        (self.alla / "privado").mkdir()
        (self.alla / "privado" / "diario.md").write_text("hoy")
        for ruta, codigo in ((".env", 403), ("privado/diario.md", 403), ("no-hay.md", 404)):
            with self.assertRaises(ErrorDeServicio) as e:
                archivos.traer(self.ctx, "servidor", ruta, io.BytesIO())
            self.assertEqual(e.exception.codigo, codigo, ruta)
            self.assertEqual(archivos.caso_de(e.exception.codigo), "secreto" if codigo == 403 else "no-existe")
        (self.alla / "grande.bin").write_bytes(os.urandom(2 * archivos.TROZO))
        with self.assertRaises(ErrorDeServicio) as e:
            archivos.traer(self.ctx, "servidor", "grande.bin", io.BytesIO(), tope=archivos.TROZO)
        self.assertEqual(e.exception.codigo, 413)

    def test_si_cambia_mientras_llega_se_dice(self):
        (self.alla / "x.bin").write_bytes(os.urandom(2 * archivos.TROZO))
        real = archivos.leer_para_otra

        def cambia(ctx, pedido):
            if pedido.get("trozo", {}).get("desde"):
                os.utime(self.alla / "x.bin", (1, 1))
            return real(ctx, pedido)

        with mock.patch.object(archivos, "leer_para_otra", side_effect=cambia):
            with self.assertRaises(ErrorDeServicio) as e:
                archivos.traer(self.ctx, "servidor", "x.bin", io.BytesIO())
        self.assertEqual(e.exception.codigo, 409)

    def test_una_maquina_que_no_contesta_y_un_nodo_de_antes(self):
        with self.assertRaises(ErrorDeServicio) as e:
            archivos.traer(self.ctx, "taller", "x.html", io.BytesIO())
        self.assertEqual((e.exception.codigo, archivos.caso_de(e.exception.codigo)), (504, "no-contesta"))
        from telar import bus as mod_bus

        viejo = {"ok": True, "archivo": {"ruta": "/h/x.html", "texto": "<p>chico</p>", "mtime": 1.0, "recortado": False}}
        with mock.patch.object(mod_bus, "pedir", return_value=viejo):
            f = io.BytesIO()
            self.assertEqual(archivos.traer(self.ctx, "servidor", "x.html", f), ("/h/x.html", 12))
            self.assertEqual(f.getvalue(), b"<p>chico</p>")
        with mock.patch.object(mod_bus, "pedir", return_value={"ok": True, "archivo": {**viejo["archivo"], "recortado": True}}):
            with self.assertRaises(ErrorDeServicio) as e:
                archivos.traer(self.ctx, "servidor", "x.html", io.BytesIO())
            self.assertEqual(e.exception.codigo, 501)
            self.assertIn("telar de antes", str(e.exception))


class UnMdGrande(ConDosMaquinas):
    def test_entero_hasta_el_tope_y_se_guarda(self):
        datos = md_grande(self.raiz / "notas.md", 3)
        d = documentos.documento(self.ctx, "", "notas.md")
        self.assertEqual((d.markdown.encode(), d.aviso, d.solo_lectura, d.descarga), (datos, "", "", ""))
        self.assertEqual(d.version, hashlib.sha256(datos).hexdigest())
        # y se guarda: más de los 2 MB de antes
        e = archivos.escribir_md(self.ctx, "notas.md", d.markdown + "\nfin\n", d.version)
        self.assertEqual(e.bytes, len(datos) + 5)

    def test_mas_grande_que_el_tope_su_comienzo_sin_guardar(self):
        md_grande(self.raiz / "notas.md", 0.2)
        with mock.patch.object(documentos, "TOPE_MOSTRAR", 100_000), mock.patch.object(documentos, "COMIENZO", 50_000):
            d = documentos.documento(self.ctx, "", "notas.md")
            self.assertTrue(d.markdown.endswith("\n"))
            self.assertLessEqual(len(d.markdown.encode()), 50_000)
            self.assertIn("se muestran los primeros", d.aviso)
            self.assertEqual((d.version, d.descarga), ("", str(self.raiz / "notas.md")))
            self.assertIn("su comienzo", d.solo_lectura)
            with self.assertRaises(ErrorDeServicio) as e:
                archivos.escribir_md(self.ctx, "notas.md", "x" * 120_000, "v")
            self.assertEqual(e.exception.codigo, 413)
            # el de otra máquina: se trae solo su comienzo, no el archivo entero
            md_grande(self.alla / "largo.md", 3 * archivos.TROZO / 1_000_000)
            with mock.patch.object(documentos, "COMIENZO", archivos.TROZO):
                d = documentos.documento(self.ctx, "", "servidor:largo.md")
            self.assertIn("se muestran los primeros", d.aviso)
            self.assertEqual(d.descarga, "servidor:largo.md")
            self.assertEqual(sorted(p["trozo"]["desde"] for p in self.pedidos if "trozo" in p), [0])

    def test_de_otra_maquina_llega_entero_por_trozos(self):
        datos = md_grande(self.alla / "notas.md", 2)
        d = documentos.documento(self.ctx, "", "servidor:notas.md")
        self.assertEqual((d.error, d.markdown.encode(), d.bytes), ("", datos, len(datos)))
        self.assertEqual(d.version, hashlib.sha256(datos).hexdigest())
        # guardar va al nodo de allá en un solo pedido del bus, que no lo lleva
        self.assertIn("por el bus se guarda hasta", d.solo_lectura)
        self.assertTrue(any("trozo" in p for p in self.pedidos))
        # uno chico va en el documento mismo, como siempre
        (self.alla / "corta.md").write_text("# corta\n")
        self.pedidos.clear()
        d = documentos.documento(self.ctx, "", "servidor:corta.md")
        self.assertEqual((d.markdown, d.solo_lectura, len(self.pedidos)), ("# corta\n", "", 1))


class LaApi(ConDosMaquinas):
    def setUp(self):
        super().setUp()
        if not HAY_FASTAPI:
            self.skipTest("sin el extra «serve»")
        from fastapi.testclient import TestClient

        from telar import api

        api.app.dependency_overrides[api.contexto] = lambda: self.ctx
        self.addCleanup(api.app.dependency_overrides.clear)
        self.api = api
        self.c = TestClient(api.app)
        p = mock.patch.object(api, "etiqueta_comentar", return_value='<script data-telar="comentar">c()</script>')
        p.start()
        self.addCleanup(p.stop)

    def _ver(self, ruta: str):
        """Lo que carga el iframe: `/archivos/ver`, y la dirección con boleto adonde lo manda."""
        r = self.c.get("/archivos/ver", params={"ruta": ruta}, follow_redirects=False)
        if r.status_code != 303:
            return r, ""
        destino = urljoin("http://x/archivos/ver", r.headers["location"]).removeprefix("http://x")
        return self.c.get(destino), destino

    def test_ver_manda_el_html_entero_con_el_script(self):
        texto = html_grande(self.raiz / "informe.html", 3)
        r, destino = self._ver("informe.html")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(destino.startswith("/archivos/carpeta/") and destino.endswith("/informe.html?comentar=1"))
        i = r.text.index('<script data-telar="comentar">')
        self.assertEqual(r.text[:i], texto[:texto.rindex("</body>")])
        self.assertEqual(r.text[i:], '<script data-telar="comentar">c()</script></body></html>\n')
        self.assertTrue(r.headers["content-security-policy"].startswith("sandbox allow-scripts"))
        self.assertNotIn("allow-same-origin", r.headers["content-security-policy"])
        # su código, tal cual y sin el script
        r = self.c.get("/archivos/ver", params={"ruta": "informe.html", "codigo": True})
        self.assertEqual((r.text, r.headers["content-type"]), (texto, "text/plain; charset=utf-8"))

    def test_de_otra_maquina_tambien_entero(self):
        texto = html_grande(self.alla / "informe.html", 3)
        r, destino = self._ver("servidor:informe.html")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.text.startswith(texto[:texto.rindex("</body>")]))
        self.assertIn('<script data-telar="comentar">', r.text)

    def test_lo_que_no_llega_se_lo_dice_al_visor(self):
        for ruta, caso in (("no-hay.html", "no-existe"), ("servidor:no-hay.html", "no-existe"),
                           ("taller:x.html", "no-contesta")):
            r, _ = self._ver(ruta)
            self.assertIn(r.status_code, (404, 504), ruta)
            self.assertIn('"tipo": "falla"', r.text)
            self.assertIn(f'"caso": "{caso}"', r.text)
            self.assertTrue(r.headers["content-security-policy"].startswith("sandbox"))
        self.assertEqual(self.c.get("/archivos/ver", params={"ruta": "nota.md"}).status_code, 415)
        # dice cuál faltó, como se pidió: el visor lo nombra en el título
        r, _ = self._ver("proyecto/ya-no-esta.html")
        self.assertIn('"ruta": "proyecto/ya-no-esta.html", "navego": false', r.text)

    def test_si_el_html_navega_a_lo_que_no_esta_se_dice_cual(self):
        for raiz, ruta, maquina in ((self.raiz, "proyecto/laminas/index.html", ""),
                                    (self.alla, "servidor:proyecto/laminas/index.html", "servidor:")):
            self._laminas(raiz)
            _, destino = self._ver(ruta)
            # un enlace suyo, que el iframe sigue (una navegación: Sec-Fetch-Dest iframe), a una página que no está
            url = urljoin("http://x" + destino, "otra.html").removeprefix("http://x")
            r = self.c.get(url, headers={"Sec-Fetch-Dest": "iframe"})
            self.assertEqual(r.status_code, 404, ruta)
            falta = f"{maquina}{(raiz / 'proyecto' / 'laminas' / 'otra.html').resolve()}"
            self.assertIn('"tipo": "falla"', r.text)
            self.assertIn(f'"ruta": "{falta}", "navego": true', r.text)
            # una imagen que no está, en cambio, es un error y nada más
            self.assertNotIn("falla", self.c.get(url.replace("otra.html", "otra.png"), headers={"Sec-Fetch-Dest": "image"}).text)

    def _laminas(self, raiz: Path) -> Path:
        """Unas láminas de juguete: un index.html con assets/ (PNG, CSS y JS) y un ../comun/ de al lado."""
        lam = raiz / "proyecto" / "laminas"
        (lam / "assets").mkdir(parents=True)
        (raiz / "proyecto" / "comun").mkdir()
        (lam / "index.html").write_text("<!doctype html><link rel=stylesheet href='../comun/estilo.css'>"
                                        "<body><img src='assets/foto.png'><script src='assets/app.js'></script></body>")
        (lam / "assets" / "foto.png").write_bytes(b"\x89PNG\r\n\x1a\n" + os.urandom(300))
        (lam / "assets" / "app.js").write_text("document.body.dataset.ok = '1';")
        (raiz / "proyecto" / "comun" / "estilo.css").write_text("body { color: red }")
        (raiz / "proyecto" / ".env").write_text("CLAVE-123")
        (raiz / "proyecto" / "privado").mkdir()
        (raiz / "proyecto" / "privado" / "diario.md").write_text("DIARIO-456")
        (raiz / "afuera.txt").write_text("de otra carpeta")
        return lam

    def _cargar(self, destino: str, rel: str):
        return self.c.get(urljoin("http://x" + destino, rel).removeprefix("http://x"))

    def test_lo_que_nombra_con_rutas_relativas_se_carga(self):
        for raiz, ruta in ((self.raiz, "proyecto/laminas/index.html"), (self.alla, "servidor:proyecto/laminas/index.html")):
            self._laminas(raiz)
            r, destino = self._ver(ruta)
            self.assertEqual(r.status_code, 200, ruta)
            self.assertIn("assets/foto.png", r.text)
            for rel, tipo in (("assets/foto.png", "image/png"), ("assets/app.js", "text/javascript; charset=utf-8"),
                              ("../comun/estilo.css", "text/css; charset=utf-8")):
                a = self._cargar(destino, rel)
                self.assertEqual((a.status_code, a.headers["content-type"]), (200, tipo), (ruta, rel))
                self.assertEqual(a.headers["access-control-allow-origin"], "*")
                self.assertNotIn("comentar", a.text if tipo.startswith("text") else "")
            self.assertEqual(self._cargar(destino, "assets/foto.png").content,
                             (raiz / "proyecto" / "laminas" / "assets" / "foto.png").read_bytes())

    def test_ni_lo_secreto_ni_lo_que_no_se_lee_ni_lo_de_afuera(self):
        for raiz, ruta in ((self.raiz, "proyecto/laminas/index.html"), (self.alla, "servidor:proyecto/laminas/index.html")):
            self._laminas(raiz)
            _, destino = self._ver(ruta)
            for rel in ("../.env", "../privado/diario.md", "../../afuera.txt", "../../../afuera.txt", "assets/no-hay.png"):
                a = self._cargar(destino, rel)
                self.assertIn(a.status_code, (403, 404), (ruta, rel))
                self.assertNotIn(b"CLAVE-123", a.content)
                self.assertNotIn(b"DIARIO-456", a.content)
            # un tramo escrito a mano que sale de la carpeta tampoco
            boleto = destino.split("/")[3]
            self.assertIn(self.c.get(f"/archivos/carpeta/{boleto}/..%2F..%2Fafuera.txt").status_code, (403, 404))

    def test_el_boleto_firmado_y_con_plazo(self):
        self._laminas(self.raiz)
        _, destino = self._ver("proyecto/laminas/index.html")
        boleto = destino.split("/")[3]
        datos, _, firma = boleto.partition(".")
        # otra carpeta con la misma firma: no vale
        import base64
        import json

        otro = base64.urlsafe_b64encode(json.dumps(["", "/", 9999999999]).encode()).decode().rstrip("=")
        self.assertEqual(self.c.get(f"/archivos/carpeta/{otro}.{firma}/etc/hosts").status_code, 403)
        # vencido
        viejo = self.api.boleto_carpeta("", str(self.raiz / "proyecto"), ahora=0)
        self.assertEqual(self.c.get(f"/archivos/carpeta/{viejo}/laminas/assets/foto.png").status_code, 403)
        # en la raíz de una carpeta conocida no sube: solo su carpeta
        self.assertEqual(archivos.alcance_html(self.ctx, (self.raiz / "proyecto" / "laminas" / "index.html")),
                         self.raiz / "proyecto")
        (self.raiz / "sueltas").mkdir()
        self.assertEqual(archivos.alcance_html(self.ctx, self.raiz / "sueltas" / "x.html"), self.raiz / "sueltas")

    def test_bajar_de_otra_maquina_y_ver_en_pestana(self):
        datos = b"\x89PNG\r\n\x1a\n" + os.urandom(2 * archivos.TROZO)
        (self.alla / "foto.png").write_bytes(datos)
        r = self.c.get("/archivos/bajar", params={"ruta": "servidor:foto.png"})
        self.assertEqual((r.status_code, r.content), (200, datos))
        self.assertTrue(r.headers["content-disposition"].startswith("attachment"))
        r = self.c.get("/archivos/bajar", params={"ruta": "servidor:foto.png", "ver": True})
        self.assertEqual((r.headers["content-type"], r.headers["content-security-policy"]), ("image/png", "sandbox"))
        self.assertTrue(r.headers["content-disposition"].startswith("inline"))
        # lo que el navegador no muestra solo se baja siempre, aunque se pida verlo
        (self.raiz / "pagina.html").write_text("<script>x</script>")
        r = self.c.get("/archivos/bajar", params={"ruta": "pagina.html", "ver": True})
        self.assertTrue(r.headers["content-disposition"].startswith("attachment"))

    def test_un_html_grande_se_comenta(self):
        html_grande(self.raiz / "informe.html", 3)
        with mock.patch("telar.temas.subir_luego"):
            r = self.c.post("/comentarios", json={"ruta": "informe.html", "accion": "comentar", "inicio": 0, "fin": 0,
                                                  "cita": "Texto de la sección 3", "texto": "revisar"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["hilos"][0]["sobre"], "dibujado")
