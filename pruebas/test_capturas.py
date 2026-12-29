"""`telar mostrar`: las capturas que un agente le muestra a su persona. Se copian a un lugar que dura, con su pie, viajan
enteras a la máquina que no se apaga (con un bus de juguete que es otra carpeta), se traen de otra si aquí no están, se
borran solas, y se sirven detrás de la llave. Y una imagen, en el visor de archivos, es una imagen."""

from __future__ import annotations

import contextlib
import io
import json
import os
import stat
import struct
import tempfile
import time
import zlib
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import HAY_FASTAPI, Prueba  # noqa: E402  (pone src/ en el camino)

from telar import config as mod_config
from telar import objetos
from telar.ordenes import mostrar as orden
from telar.servicios import ErrorDeServicio, capturas


def png(ancho: int = 3, alto: int = 2, relleno: int = 0) -> bytes:
    """Un PNG de verdad; `relleno`, bytes al azar en un trozo de texto, para que pese."""
    def trozo(tipo: bytes, datos: bytes) -> bytes:
        return struct.pack(">I", len(datos)) + tipo + datos + struct.pack(">I", zlib.crc32(tipo + datos))

    filas = b"".join(b"\0" + b"\x40\x80\xc0" * ancho for _ in range(alto))
    return (b"\x89PNG\r\n\x1a\n" + trozo(b"IHDR", struct.pack(">IIBBBBB", ancho, alto, 8, 2, 0, 0, 0))
            + (trozo(b"tEXt", b"x\0" + os.urandom(relleno)) if relleno else b"")
            + trozo(b"IDAT", zlib.compress(filas)) + trozo(b"IEND", b""))


JPG = (b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
       + b"\xff\xc0\x00\x11\x08" + struct.pack(">HH", 40, 60) + b"\x03\x01\x22\x00\x02\x11\x01\x03\x11\x01" + b"\xff\xd9")
GIF = b"GIF89a" + struct.pack("<HH", 7, 5) + b"\x00\x00\x00;"
WEBP = b"RIFF\x1a\x00\x00\x00WEBPVP8X\x0a\x00\x00\x00\x00\x00\x00\x00" + (99).to_bytes(3, "little") + (49).to_bytes(3, "little")


class ConMaquinas(Prueba):
    """El laptop (esta) y el servidor, cada uno con su carpeta de datos, unidos por un bus de juguete que contesta con lo
    mismo que el nodo (`capturas.recibir` y `para_otra`)."""

    def setUp(self):
        super().setUp()
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.base = Path(d.name).resolve()
        self.maquina, self.dormidas, self.cortar = "laptop", set(), 0
        self.pedidos: list[tuple[str, str, dict]] = []
        self.entradas: dict[str, str] = {}  # las máquinas con puerta, y su dirección
        # `en` cambia dónde viven los datos: se devuelve al terminar, para las pruebas que vienen después
        entorno = mock.patch.dict(os.environ)
        entorno.start()
        self.addCleanup(entorno.stop)
        self.en("laptop")
        from telar import bus, entrega, espejo

        for parche in (mock.patch.object(bus, "hay_bus", return_value=True),
                       mock.patch.object(bus, "maquina", side_effect=lambda c: self.maquina),
                       mock.patch.object(bus, "pedir", side_effect=self.pedir),
                       mock.patch.object(espejo, "leer_todos", side_effect=lambda c, ahora=None: [
                           {"nombre": m, "en_linea": m not in self.dormidas, "web": f"https://{m}.ejemplo",
                            **({"entrada": self.entradas[m]} if m in self.entradas else {})}
                           for m in ("laptop", "servidor")]),
                       mock.patch.object(entrega, "_salud", side_effect=lambda: {
                           "web": f"http://{self.maquina}:8780", "entrada": self.entradas.get(self.maquina, "")})):
            parche.start()
            self.addCleanup(parche.stop)

    def config(self, **c):
        return SimpleNamespace(capturas=mod_config.Capturas(**c), periodicos_en="servidor")

    def en(self, maquina: str) -> None:
        """Desde aquí se es esa máquina: su nombre y sus datos."""
        self.maquina = maquina
        os.environ["XDG_DATA_HOME"] = str(self.base / maquina)

    def pedir(self, config, a, verbo, datos, *, espera=30, escribe=None):
        self.pedidos.append((a, verbo, datos))
        if a in self.dormidas:
            return {"ok": False, "error": f"{a} no respondió a tiempo (¿está apagada o sin su nodo?)"}
        if self.cortar and datos.get("paso") == "trozo":
            self.cortar -= 1
            if not self.cortar:
                self.dormidas.add(a)
        desde = self.maquina
        self.en(a)
        try:
            # por el bus va como JSON
            p = json.loads(json.dumps(datos))
            r = capturas.recibir(self.config(), p) if verbo == "capturas-escribir" else capturas.para_otra(p)
            return json.loads(json.dumps(r))
        finally:
            self.en(desde)

    def imagen(self, nombre: str, datos: bytes | None = None) -> Path:
        p = self.base / nombre
        p.write_bytes(png() if datos is None else datos)
        return p

    def ids(self) -> list[str]:
        return [g.id for g in capturas.lista()]


class Guardar(ConMaquinas):
    def test_copia_con_su_pie_y_sus_medidas(self):
        rutas = [self.imagen("a.png"), self.imagen("b.jpg", JPG), self.imagen("c.gif", GIF), self.imagen("d.webp", WEBP)]
        g = capturas.guardar(self.config(), rutas, " Los cuatro ", ["uno", "dos"], hilo="Faro", maquina="laptop")
        for r in rutas:
            r.unlink()  # el temporal se borra
        leida = capturas.leer(g.id)
        self.assertEqual((leida.titulo, leida.hilo, leida.maquina), ("Los cuatro", "Faro", "laptop"))
        self.assertEqual([(i.pie, i.nombre, i.tipo, i.ancho, i.alto) for i in leida.imagenes],
                         [("uno", "a.png", ".png", 3, 2), ("dos", "b.jpg", ".jpg", 60, 40), ("", "c.gif", ".gif", 7, 5),
                          ("", "d.webp", ".webp", 100, 50)])
        p, tipo = capturas.imagen(g.id, 2)
        self.assertEqual((p.read_bytes(), tipo), (JPG, "image/jpeg"))

    def test_solo_la_persona_las_lee(self):
        g = capturas.guardar(self.config(), [self.imagen("a.png")])
        c = capturas.carpeta()
        self.assertEqual([stat.S_IMODE(p.stat().st_mode) for p in (c, c / g.id)], [0o700, 0o700])
        self.assertEqual({stat.S_IMODE(p.stat().st_mode) for p in (c / g.id).iterdir()}, {0o600})

    def test_todo_o_nada(self):
        casos = [([self.imagen("a.png"), self.imagen("x.png", b"<svg onload='x'>")], [], "no es una imagen"),
                 ([self.imagen("a.png"), self.base / "no-esta.png"], [], "no se pudo leer"),
                 ([self.imagen("a.png")], ["uno", "dos"], "2 pies para 1"),
                 ([], [], "qué imágenes")]
        for rutas, pies, dice in casos:
            with self.subTest(dice), self.assertRaises(ErrorDeServicio) as e:
                capturas.guardar(self.config(), rutas, "", pies)
            self.assertIn(dice, str(e.exception))
        self.assertEqual(self.ids(), [])
        aparte = capturas.carpeta() / capturas.LLEGANDO
        self.assertEqual(list(aparte.iterdir()) if aparte.is_dir() else [], [])

    def test_el_tope_de_una_imagen(self):
        with mock.patch.object(capturas, "MAX_IMAGEN", 100), self.assertRaises(ErrorDeServicio) as e:
            capturas.guardar(self.config(), [self.imagen("a.png", png(relleno=500))])
        self.assertEqual(e.exception.codigo, 413)

    def test_un_id_no_sale_de_su_carpeta(self):
        for malo in ("../../etc", "20261228-abc12", "", "20261228-abc123/.."):
            with self.subTest(malo), self.assertRaises(ErrorDeServicio):
                capturas.leer(malo)


class Viajar(ConMaquinas):
    def hacer(self, *datos: bytes) -> str:
        rutas = [self.imagen(f"{n}.png", d) for n, d in enumerate(datos)]
        return capturas.guardar(self.config(), rutas, "Viaje", ["pie"], maquina="laptop").id

    def test_llegan_enteras_y_se_ven_con_el_laptop_dormido(self):
        grande = png(relleno=2 * capturas.TROZO + 77)
        r = capturas.mostrar(self.config(), [self.imagen("a.png"), self.imagen("b.png", grande)], "Viaje", ["uno", "dos"])
        self.assertEqual((r["url"], r["maquina"], r["aviso"]),
                         (f"https://servidor.ejemplo/?abrir=capturas:{r['id']}", "servidor", ""))
        self.assertEqual(capturas.leer(r["id"]).en, ["servidor"])
        self.dormidas.add("laptop")
        self.en("servidor")
        g = capturas.abrir(self.config(), r["id"])
        self.assertEqual((g.maquina, [i.pie for i in g.imagenes]), ("laptop", ["uno", "dos"]))
        self.assertEqual(capturas.imagen(r["id"], 2)[0].read_bytes(), grande)

    def test_con_puerta_el_enlace_es_el_de_la_puerta(self):
        self.entradas["servidor"] = "https://puerta.ejemplo"
        r = capturas.mostrar(self.config(), [self.imagen("a.png")])
        self.assertEqual((r["url"], r["maquina"]), (f"https://puerta.ejemplo/?abrir={r['direccion']}", "servidor"))
        self.en("servidor")  # y las hechas en el servidor mismo
        r = capturas.mostrar(self.config(), [self.imagen("a.png")])
        self.assertEqual((r["url"], r["aviso"]), (f"https://puerta.ejemplo/?abrir={r['direccion']}", ""))

    def test_si_no_contesta_quedan_aqui_y_lo_dice(self):
        self.dormidas.add("servidor")
        r = capturas.mostrar(self.config(), [self.imagen("a.png")])
        self.assertEqual((r["url"], r["maquina"]), (f"http://laptop:8780/?abrir=capturas:{r['id']}", "laptop"))
        self.assertIn("quedaron solo en esta máquina", r["aviso"])
        self.assertIn("servidor no respondió", r["aviso"])
        # y se pueden llevar después
        self.dormidas.clear()
        h = objetos.hacer(SimpleNamespace(config=self.config()), r["direccion"], "llevar")
        self.assertEqual(h.resultado["url"], f"https://servidor.ejemplo/?abrir={r['direccion']}")

    def test_cortado_a_medias_no_aparece_y_sigue_donde_iba(self):
        ident = self.hacer(png(relleno=3 * capturas.TROZO))
        self.cortar = 2
        self.assertIn("no respondió", capturas.llevar(self.config(), ident))
        self.en("servidor")
        self.assertEqual(self.ids(), [])
        self.en("laptop")
        self.dormidas.clear()
        self.pedidos.clear()
        self.assertEqual(capturas.llevar(self.config(), ident), "")
        desde = [d["desde"] for _, _, d in self.pedidos if d.get("paso") == "trozo"]
        self.assertEqual(desde[0], 2 * capturas.TROZO, "lo que ya había llegado no se manda de nuevo")
        self.en("servidor")
        self.assertEqual(self.ids(), [ident])

    def test_llevarlas_dos_veces_no_manda_nada(self):
        ident = self.hacer(png())
        capturas.llevar(self.config(), ident)
        self.pedidos.clear()
        self.assertEqual(capturas.llevar(self.config(), ident), "")
        self.assertEqual([d["paso"] for _, _, d in self.pedidos], ["empezar"])

    def test_la_pagina_de_otra_las_trae_y_se_queda_con_la_copia(self):
        grande = png(relleno=capturas.TROZO + 9)
        ident = self.hacer(grande)
        self.en("servidor")
        self.assertEqual(capturas.abrir(self.config(), ident).titulo, "Viaje")
        self.dormidas.add("laptop")
        self.assertEqual(capturas.imagen(ident, 1)[0].read_bytes(), grande)

    def test_la_que_no_esta_en_ninguna_lo_explica(self):
        self.dormidas.add("laptop")
        self.en("servidor")
        with self.assertRaises(ErrorDeServicio) as e:
            capturas.abrir(self.config(), "20261228-abc123")
        self.assertEqual(e.exception.codigo, 404)
        self.assertIn("fuera de línea: laptop", str(e.exception))
        self.assertIn("30 días", str(e.exception))

    def test_lo_que_llega_se_comprueba(self):
        ident = self.hacer(png())
        m = capturas.leer(ident).model_dump()
        self.en("servidor")
        c = self.config()
        malos = [{**m, "id": "../x"}, {**m, "imagenes": []}, {**m, "imagenes": [{**m["imagenes"][0], "tipo": "/../x.sh"}]},
                 {**m, "cuando": "ayer"}, None]
        for malo in malos:
            self.assertFalse(capturas.recibir(c, {"paso": "empezar", "id": ident, "manifiesto": malo})["ok"], malo)
        self.assertEqual(capturas.recibir(c, {"paso": "trozo", "id": ident, "n": 1, "desde": 0, "datos": "aa"})["codigo"], 409)
        self.assertTrue(capturas.recibir(c, {"paso": "empezar", "id": ident, "manifiesto": m})["ok"])
        self.assertFalse(capturas.recibir(c, {"paso": "terminar", "id": ident})["ok"], "sin la imagen no se termina")
        self.assertFalse(capturas.recibir(c, {"paso": "trozo", "id": ident, "n": 1, "desde": 5, "datos": "YWFh"})["ok"], "saltarse")
        self.assertFalse(capturas.recibir(c, {"paso": "trozo", "id": ident, "n": 2, "desde": 0, "datos": "YWFh"})["ok"])
        self.assertTrue(capturas.recibir(c, {"paso": "trozo", "id": ident, "n": 1, "desde": 0, "datos": "YWFh"})["ok"])
        self.assertIn("no llegó completa", capturas.recibir(c, {"paso": "terminar", "id": ident})["error"])
        self.assertEqual(self.ids(), [])

    def test_borrar_las_borra_en_todas(self):
        ident = self.hacer(png())
        capturas.llevar(self.config(), ident)
        self.assertEqual(capturas.borrar(self.config(), ident), {"laptop": "", "servidor": ""})
        self.assertEqual(self.ids(), [])
        self.en("servidor")
        self.assertEqual(self.ids(), [])

    def test_adonde_van(self):
        self.assertEqual(capturas.destino(self.config()), "servidor")
        self.assertEqual(capturas.destino(self.config(en="otra")), "otra")
        self.en("servidor")
        self.assertEqual(capturas.destino(self.config()), "", "hechas en el servidor, ahí se quedan")
        r = capturas.mostrar(self.config(), [self.imagen("a.png")])
        self.assertEqual((r["url"], r["aviso"]), (f"http://servidor:8780/?abrir={r['direccion']}", ""))


class Limpiar(ConMaquinas):
    def hacer(self, dias: float, peso: int = 0) -> str:
        g = capturas.guardar(self.config(dias=0, tope_mb=0), [self.imagen("a.png", png(relleno=peso))])
        from datetime import datetime, timedelta

        cuando = (datetime.now().astimezone() - timedelta(days=dias)).isoformat(timespec="seconds")
        capturas._anotar(capturas.carpeta() / g.id, g.model_copy(update={"cuando": cuando}))
        return g.id

    def test_por_dias(self):
        vieja, nueva = self.hacer(31), self.hacer(29)
        self.assertEqual(capturas.limpiar(self.config()), [vieja])
        self.assertEqual(self.ids(), [nueva])

    def test_cero_es_sin_limite(self):
        self.hacer(4000)
        self.assertEqual(capturas.limpiar(self.config(dias=0, tope_mb=0)), [])

    def test_por_tamano_las_mas_viejas_primero(self):
        a, b, c = self.hacer(3, 600_000), self.hacer(2, 600_000), self.hacer(1, 600_000)
        self.assertEqual(capturas.limpiar(self.config(tope_mb=1)), [a, b])
        self.assertEqual(self.ids(), [c])

    def test_las_recien_hechas_no_se_borran_y_limpian_a_las_demas(self):
        vieja = self.hacer(31)
        g = capturas.guardar(self.config(tope_mb=1), [self.imagen("b.png", png(relleno=2_000_000))])
        self.assertEqual(self.ids(), [g.id])
        self.assertNotIn(vieja, self.ids())

    def test_lo_que_quedo_a_medio_llegar(self):
        aparte = capturas.carpeta() / capturas.LLEGANDO / "20261228-abc123"
        aparte.mkdir(parents=True)
        capturas.limpiar(self.config())
        self.assertTrue(aparte.is_dir())
        capturas.limpiar(self.config(), ahora=time.time() + capturas.ABANDONADO + 60)
        self.assertFalse(aparte.is_dir())


class LaOrden(ConMaquinas):
    def correr(self, *argv: str) -> tuple[int, str, str]:
        ctx = SimpleNamespace(config=self.config())
        fuera, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(fuera), contextlib.redirect_stderr(err):
            r = orden.main(list(argv), ctx)
        return r, fuera.getvalue(), err.getvalue()

    def test_la_url_va_en_su_propia_linea(self):
        a, b = str(self.imagen("a.png")), str(self.imagen("b.png"))
        r, salida, _ = self.correr(a, "--pie", "Antes", b, "--pie", "Después", "--titulo", "La barra")
        self.assertEqual(r, 0)
        g = capturas.lista()[0]
        self.assertEqual(salida.splitlines(), [f"La barra · 2 capturas · capturas:{g.id}",
                                               f"https://servidor.ejemplo/?abrir=capturas:{g.id}"])
        self.assertEqual([i.pie for i in g.imagenes], ["Antes", "Después"])

    def test_json_y_los_pies_de_un_archivo(self):
        pies = self.base / "pies.txt"
        pies.write_text("uno\n\ntres\n", encoding="utf-8")
        imagenes = [str(self.imagen(f"{n}.png")) for n in range(3)]
        r, salida, _ = self.correr(*imagenes, "--pies", str(pies), "--json")
        d = json.loads(salida)
        self.assertEqual((r, d["imagenes"], sorted(d)), (0, 3, ["aviso", "direccion", "id", "imagenes", "maquina", "titulo", "url"]))
        self.assertEqual([i.pie for i in capturas.leer(d["id"]).imagenes], ["uno", "", "tres"])

    def test_sin_pie_lo_dice_y_lo_que_no_sirve_es_un_error(self):
        self.assertIn("sin pie", self.correr(str(self.imagen("a.png")))[1])
        r, salida, err = self.correr(str(self.imagen("notas.png", b"# hola")))
        self.assertEqual((r, salida), (2, ""))
        self.assertIn("no es una imagen", err)


class ElObjeto(ConMaquinas):
    def test_verlo_listarlo_y_borrarlo(self):
        ctx = SimpleNamespace(config=self.config(), modulos=())
        r = capturas.mostrar(self.config(), [self.imagen("a.png")], "La barra", ["Antes"], hilo="Faro")
        o = objetos.ver(ctx, r["direccion"])
        self.assertEqual((o.titulo, o.enlaces, [a.nombre for a in o.acciones]), ("La barra", ["hilo:Faro"], ["llevar", "borrar"]))
        self.assertEqual(o.campos["imagenes"], [{"n": 1, "pie": "Antes", "nombre": "a.png", "ancho": 3, "alto": 2,
                                                 "bytes": len(png()), "url": f"/capturas/{r['id']}/1"}])
        self.assertEqual([x.direccion for x in objetos.listar(ctx, "capturas:").objetos], [r["direccion"]])
        self.dormidas.add("servidor")
        h = objetos.hacer(ctx, r["direccion"], "borrar")
        self.assertIn("en servidor quedaron", h.resultado["aviso"])
        self.assertEqual(self.ids(), [])


class Configuracion(Prueba):
    def leer(self, texto: str):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "config.toml"
            p.write_text(texto, encoding="utf-8")
            return mod_config.cargar(p).capturas

    def test_la_tabla(self):
        self.assertEqual(self.leer(""), mod_config.Capturas("", 30, 500))
        self.assertEqual(self.leer('[capturas]\nen = "servidor"\ndias = 0\ntope_mb = 90\n'), mod_config.Capturas("servidor", 0, 90))
        for mala in ("dias = -1", 'dias = "30"', "tope_mb = true", "en = 3", "otra = 1"):
            with self.subTest(mala), self.assertRaises(mod_config.ErrorDeConfig):
                self.leer(f"[capturas]\n{mala}\n")


class ElVisor(Prueba):
    """Una imagen, en el visor de archivos (`GET /hilos/documento`): por su contenido, no por su nombre."""

    def test_una_imagen_no_es_un_binario(self):
        from telar.servicios import documentos

        with tempfile.TemporaryDirectory() as d:
            raiz = Path(d).resolve()
            ctx = SimpleNamespace(config=SimpleNamespace(raiz=raiz, apps=(), repos=(), bus=SimpleNamespace(
                url="", maquina="laptop", no_leer=(), entrada=""), puerta=SimpleNamespace(entrada="", no_leer=())))
            (raiz / "foto.png").write_bytes(png())
            (raiz / "falsa.png").write_bytes(b"\0\1\2")
            with mock.patch("telar.servicios.archivos.carpetas_de_hilos", return_value=[]):
                foto, falsa = (documentos.documento(ctx, "", f"{n}.png") for n in ("foto", "falsa"))
        self.assertEqual((foto.imagen, foto.falla, foto.error, foto.bytes), (str(raiz / "foto.png"), None, "", len(png())))
        self.assertEqual((falsa.imagen, falsa.falla.caso), ("", "binario"))


if HAY_FASTAPI:
    class LaApi(ConMaquinas):
        def test_la_imagen_no_queda_en_una_cache_de_paso(self):
            from fastapi.testclient import TestClient

            from telar import api

            ident = capturas.guardar(self.config(), [self.imagen("a.png")]).id
            ctx = SimpleNamespace(config=self.config())
            api.app.dependency_overrides[api.contexto] = lambda: ctx
            self.addCleanup(api.app.dependency_overrides.clear)
            with TestClient(api.app) as c:
                r = c.get(f"/capturas/{ident}/1")
                self.assertEqual((r.status_code, r.content, r.headers["content-type"]), (200, png(), "image/png"))
                self.assertIn("private", r.headers["cache-control"])
                self.assertEqual(c.get(f"/capturas/{ident}/2").status_code, 404)
                self.assertEqual(c.get("/capturas/20261228-abc123/1").status_code, 404)

        def test_sin_la_llave_no_se_sirve(self):
            from fastapi.testclient import TestClient

            from telar import api, api_web

            ident = capturas.guardar(self.config(), [self.imagen("a.png")]).id
            web = api_web.crear(api.app, clave="la-llave")
            with TestClient(web) as c:
                self.assertEqual(c.get(f"/api/capturas/{ident}/1").status_code, 403)


if __name__ == "__main__":
    import unittest

    unittest.main()
