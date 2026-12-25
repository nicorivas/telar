"""Comentar un .html dibujado: el texto que se ve (telar.dibujado), el ancla sobre ese texto (telar.comentarios, `"sobre":
"dibujado"`), lo que un script dibuja desde sus datos (anclado en el archivo), el servicio y la API, el script que
`/api/archivos/ver` le inyecta al .html, la pestaña propia (`/ver`) y `telar abrir` (telar.entrega), aquí y por el bus."""

from __future__ import annotations

import contextlib
import io
import json
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import HAY_FASTAPI, Prueba  # noqa: E402  (pone src/ en el camino)

from telar import comentarios as mod
from telar import dibujado, entrega
from telar.config import Config
from telar.servicios import comentarios as servicio

GANTT = """<!doctype html>
<html><head><meta charset="utf-8"><title>Plan de la casa</title>
<style>.barra { color: red }</style></head>
<body>
<h1>Plan &amp; fases</h1>
<p>Las fechas son <b>estimadas</b>: dependen del permiso.</p>
<div class="fila"><span>Diseño</span><div class="barra">ene&ndash;feb</div></div>
<div class="fila"><span>Obra gruesa</span><div class="barra">mar–jun</div></div>
<svg><title>hitos</title><text>Entrega de llaves</text></svg>
<div id="js"></div>
<script>
  const fases = [{ nombre: "Terminaciones", de: "jul" }];
  document.getElementById("js").textContent = fases[0].nombre + " · " + (8 + 18) + " semanas";
</script>
</body></html>
"""


def linea(texto: str, que: str) -> int:
    return next(i for i, l in enumerate(texto.splitlines(), 1) if que in l)


class ElTextoDibujado(Prueba):
    def test_sin_lo_que_no_se_dibuja_y_con_las_entidades_convertidas(self):
        d = dibujado.extraer(GANTT)
        self.assertIn("Plan & fases", d.texto)
        self.assertIn("Las fechas son estimadas: dependen del permiso.", d.texto)
        self.assertIn("Diseñoene–feb", d.texto)
        self.assertIn("Entrega de llaves", d.texto)
        for fuera in ("Plan de la casa", "color: red", "hitos", "Terminaciones", "fases[0]"):
            self.assertNotIn(fuera, d.texto)

    def test_la_linea_del_archivo_de_cada_tramo(self):
        d = dibujado.extraer(GANTT)
        for que, en in (("Obra gruesa", "<span>Obra gruesa"), ("estimadas", "estimadas"), ("Entrega", "Entrega"),
                        ("mar–jun", "mar–jun")):
            self.assertEqual(d.linea(d.texto.index(que)), linea(GANTT, en), que)
        # un tramo que cruza líneas: la de donde va
        d = dibujado.extraer("<p>uno\ndos\ntres</p>")
        self.assertEqual(d.linea(d.texto.index("tres")), 3)

    def test_pre_y_textarea_sin_su_primer_salto_y_un_html_roto(self):
        self.assertEqual(dibujado.extraer("<pre>\nhola\n</pre>").texto, "hola\n")
        self.assertEqual(dibujado.extraer("<textarea>\nx</textarea>").texto, "x")
        self.assertEqual(dibujado.extraer("<p>sin cerrar <b>nada").texto, "sin cerrar nada")
        self.assertEqual(dibujado.extraer("").texto, "")
        # un head sin cerrar termina en el body; una plantilla no se dibuja
        self.assertEqual(dibujado.extraer("<head><title>t</title><body><template>no</template>sí").texto, "sí")
        self.assertTrue(dibujado.es_html("a/b.HTM") and not dibujado.es_html("a.md"))


class ElAncla(Prueba):
    def setUp(self):
        super().setUp()
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.html = Path(d.name) / "plan.html"
        self.html.write_text(GANTT, encoding="utf-8")

    def comentar(self, cita: str, cuerpo="mover", **kw):
        texto = dibujado.extraer(self.html.read_text(encoding="utf-8")).texto
        i = texto.find(cita)
        return mod.comentar(self.html, i, i + len(cita), cuerpo, "Persona", cita=cita, antes=texto[max(0, i - 48):i],
                            despues=texto[i + len(cita):i + len(cita) + 48], **kw)

    def test_sobre_lo_que_se_ve_con_la_linea_del_archivo(self):
        h = self.comentar("Obra gruesa")
        self.assertEqual((h["sobre"], h["metodo"], h["linea"], h["cita"]), ("dibujado", "exacto", linea(GANTT, "<span>Obra"), "Obra gruesa"))
        guardado = json.loads(mod.lateral(self.html).read_text(encoding="utf-8"))["hilos"][0]["ancla"]
        self.assertEqual(guardado["sobre"], "dibujado")
        # una cita que cruza etiquetas y entidades: está entera en lo dibujado, no en el archivo
        h = self.comentar("son estimadas: dependen")
        self.assertEqual((h["sobre"], h["linea"]), ("dibujado", linea(GANTT, "estimadas")))
        self.assertNotIn("son estimadas: dependen", GANTT)

    def test_las_posiciones_de_la_pagina_pueden_no_calzar_la_cita_manda(self):
        h = mod.comentar(self.html, 3, 9, "x", "Persona", cita="Obra gruesa")
        self.assertEqual((h["sobre"], h["actual"], h["metodo"]), ("dibujado", None, "exacto"))
        # con otros blancos de por medio (los de entre etiquetas, que el navegador cuenta distinto)
        h = mod.comentar(self.html, 0, 0, "x", "Persona", cita="fechas  son\n   estimadas")
        self.assertEqual((h["sobre"], h["cita"]), ("dibujado", "fechas son estimadas"))

    def test_reubicar_despues_de_editar_el_html(self):
        self.comentar("Obra gruesa")
        nuevo = GANTT.replace("<h1>", "<p>Versión 2.</p>\n<p>Con permiso.</p>\n<h1>")
        self.html.write_text(nuevo, encoding="utf-8")
        [h] = mod.ubicar(self.html)
        self.assertEqual((h["anclado"], h["metodo"], h["linea"]), (True, "exacto", linea(nuevo, "<span>Obra")))

    def test_sin_ancla_cuando_la_cita_desaparece(self):
        self.comentar("Obra gruesa")
        lineas = GANTT.splitlines()
        i = linea(GANTT, "<span>Diseño") - 1
        lineas[i:i + 2] = ['<div class="fila"><span>Todo de una vez</span><div class="barra">ene–jun</div></div>']
        self.html.write_text("\n".join(lineas), encoding="utf-8")
        [h] = mod.ubicar(self.html)
        self.assertEqual((h["anclado"], h["linea"], h["inicio"]), (False, None, None))

    def test_lo_que_dibuja_un_script_desde_sus_datos_se_ancla_en_el_archivo(self):
        h = mod.comentar(self.html, 500, 513, "son diez", "Persona", cita="Terminaciones", antes="Entrega de llaves\n\n")
        self.assertEqual((h["sobre"], h["metodo"], h["linea"]), ("", "exacto", linea(GANTT, '"Terminaciones"')))
        self.assertNotIn("sobre", json.loads(mod.lateral(self.html).read_text(encoding="utf-8"))["hilos"][0]["ancla"])
        # los dos juntos, en el orden del archivo
        self.comentar("Obra gruesa")
        self.assertEqual([h["id"] for h in mod.ubicar(self.html)], ["h2", "h1"])

    def test_lo_que_un_script_calcula_no_se_comenta(self):
        with self.assertRaises(mod.ErrorDeComentarios) as e:
            mod.comentar(self.html, 0, 10, "¿y esto?", "Persona", cita="Terminaciones · 26 semanas")
        self.assertEqual(e.exception.codigo, 409)
        self.assertIn("script", str(e.exception))
        self.assertFalse(mod.lateral(self.html).exists())

    def test_responder_y_resolver_ubican_igual(self):
        self.comentar("Obra gruesa")
        h = mod.resolver(self.html, "h1", "listo", "agente")
        self.assertEqual((h["sobre"], h["linea"], h["estado"]), ("dibujado", linea(GANTT, "<span>Obra"), "resuelto"))

    def test_un_md_sigue_igual(self):
        md = self.html.with_name("nota.md")
        md.write_text("# Nota\n\nObra gruesa en marzo.\n", encoding="utf-8")
        h = mod.comentar(md, 9, 20, "x", "Persona", cita="Obra gruesa")
        self.assertEqual((h["sobre"], h["linea"]), ("", 3))
        self.assertNotIn("sobre", json.loads(mod.lateral(md).read_text(encoding="utf-8"))["hilos"][0]["ancla"])


class ElServicioYLaOrden(Prueba):
    def setUp(self):
        super().setUp()
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.raiz = Path(d.name).resolve()
        (self.raiz / "planes").mkdir()
        (self.raiz / "planes" / "plan.html").write_text(GANTT, encoding="utf-8")
        self.ctx = SimpleNamespace(config=Config(raiz=self.raiz, estado=self.raiz / ".estado"))

    def test_comentar_y_ver_con_sobre(self):
        c = servicio.hacer(self.ctx, servicio.Pedido(ruta="planes/plan.html", accion="comentar", inicio=0, fin=0,
                                                     cita="Obra gruesa", texto="mover", autor="Persona"), subir="no")
        self.assertEqual((c.hilos[0].sobre, c.hilos[0].linea), ("dibujado", linea(GANTT, "<span>Obra")))
        self.assertEqual(servicio.ver(self.ctx, "planes/plan.html").hilos[0].sobre, "dibujado")
        # lo que lee un agente: dice que es sobre lo dibujado, y la línea del archivo
        from telar.ordenes import comentarios as orden

        salida = io.StringIO()
        with contextlib.redirect_stdout(salida), mock.patch("pathlib.Path.cwd", return_value=self.raiz):
            orden.main(["ver", "planes/plan.html"], self.ctx)
        self.assertIn(f"[h1] línea {linea(GANTT, '<span>Obra')} · sobre lo dibujado", salida.getvalue())

    def test_la_skill_dice_como_buscar_la_cita_de_un_html(self):
        from telar.agente import skill

        self.assertIn("sobre lo dibujado", skill.SKILL_COMENTARIOS)
        self.assertIn("telar abrir", skill.SKILL_COMENTARIOS)


class LaApi(Prueba):
    def setUp(self):
        super().setUp()
        if not HAY_FASTAPI:
            self.skipTest("sin el extra «serve»")
        from fastapi.testclient import TestClient

        from telar import api

        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.raiz = Path(d.name).resolve()
        (self.raiz / "plan.html").write_text(GANTT, encoding="utf-8")
        (self.raiz / "suelto.html").write_text("<p>sin body</p>", encoding="utf-8")
        api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=Config(raiz=self.raiz, estado=self.raiz / ".estado"))
        self.addCleanup(api.app.dependency_overrides.clear)
        self.c = TestClient(api.app)
        p = mock.patch("telar.temas.subir_luego")
        p.start()
        self.addCleanup(p.stop)

    def test_ver_le_inyecta_el_script_al_final_del_body_y_sigue_aislado(self):
        from telar import api

        if not api.COMENTAR_HTML.is_file():
            self.skipTest("sin src/telar/web/comentar-html.js (npm run navegador)")
        r = self.c.get("/archivos/ver", params={"ruta": "plan.html"})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.headers["content-security-policy"].startswith("sandbox allow-scripts"))
        self.assertNotIn("allow-same-origin", r.headers["content-security-policy"])
        i = r.text.index('<script data-telar="comentar">')
        self.assertEqual(r.text[:i], GANTT[:GANTT.rindex("</body>")])
        self.assertTrue(r.text.endswith("</script></body></html>\n"))
        self.assertIn("postMessage", r.text[i:])
        # sin body, al final; y nada del archivo cambia
        r = self.c.get("/archivos/ver", params={"ruta": "suelto.html"})
        self.assertTrue(r.text.startswith("<p>sin body</p><script data-telar=\"comentar\">"))
        self.assertEqual(api.inyectar_comentar("<p>x</p></BODY>").count("</BODY>"), 1)

    def test_lo_de_adentro_no_cierra_la_etiqueta(self):
        from telar import api

        with mock.patch.object(api, "COMENTAR_HTML") as js:
            js.read_text.return_value = 'var s = "</script><b>";'
            self.assertEqual(api.inyectar_comentar("<body></body>"),
                             '<body><script data-telar="comentar">var s = "<\\/script><b>";</script></body>')
            js.read_text.side_effect = OSError("no está")
            self.assertEqual(api.inyectar_comentar("<body></body>"), "<body></body>")

    def test_comentar_por_la_api(self):
        r = self.c.post("/comentarios", json={"ruta": "plan.html", "accion": "comentar", "inicio": 2, "fin": 4,
                                              "cita": "Obra gruesa", "antes": "", "despues": "", "texto": "mover"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["hilos"][0]["sobre"], "dibujado")
        r = self.c.post("/comentarios", json={"ruta": "plan.html", "accion": "comentar", "inicio": 2, "fin": 4,
                                              "cita": "26 semanas", "texto": "?"})
        self.assertEqual(r.status_code, 409)


class LaPestanaPropia(Prueba):
    def test_ver_es_la_pagina_con_la_llave(self):
        if not HAY_FASTAPI:
            self.skipTest("sin el extra «serve»")
        from fastapi import FastAPI
        from fastapi.testclient import TestClient

        from telar import api_web

        c = TestClient(api_web.crear(FastAPI(), clave="llave", config=SimpleNamespace(modulos=())), base_url="http://telar:8780")
        self.assertEqual(c.get("/ver", params={"ruta": "plan.html"}).status_code, 403)
        c.cookies.set(api_web.COOKIE, "llave")
        r = c.get("/ver", params={"ruta": "plan.html"})
        self.assertEqual(r.status_code, 200)
        self.assertIn("/estatico/app.js", r.text)
        self.assertIn("ver)$/.test(location.pathname)", r.text)


class Abrir(Prueba):
    """`telar abrir`: el visor del archivo en el navegador de la persona; aquí si hay escritorio, si no por el bus. Lo
    que pide otra máquina es una ruta, nunca una dirección."""

    def config(self):
        return SimpleNamespace(bus=SimpleNamespace(url="nats://x", maquina="servidor"), puerta=SimpleNamespace(entrada=""))

    def test_aqui_con_escritorio(self):
        with mock.patch.object(entrega, "escritorio", return_value=True), \
                mock.patch.object(entrega, "pagina_de_aqui", return_value="http://100.1.2.3:8780"), \
                mock.patch("telar.bus.hay_bus", return_value=False), \
                mock.patch("subprocess.run", return_value=SimpleNamespace(returncode=0, stderr="")) as run:
            r = entrega.abrir(SimpleNamespace(bus=SimpleNamespace(url="")), "/casa/planes/plan de obra.html")
        url = "http://100.1.2.3:8780/ver?ruta=/casa/planes/plan%20de%20obra.html"
        self.assertEqual(list(r.values()), [{"url": url}])
        self.assertEqual(run.call_args[0][0][-1], url)
        self.assertIn(run.call_args[0][0][0], ("open", "xdg-open"))

    def test_sin_escritorio_por_el_bus_en_las_otras(self):
        from telar import bus as mod_bus

        with mock.patch.object(entrega, "escritorio", return_value=False), \
                mock.patch.object(mod_bus, "hay_bus", return_value=True), \
                mock.patch.object(mod_bus, "maquina", return_value="servidor"), \
                mock.patch.object(entrega, "_otras_en_linea", return_value=["laptop", "tele"]), \
                mock.patch.object(mod_bus, "pedir", side_effect=[{"ok": True, "url": "http://l/ver?ruta=servidor:/x.html"},
                                                                 {"ok": False, "error": "sin escritorio"}]) as pedir:
            r = entrega.abrir(self.config(), "/x.html")
        self.assertEqual(r, {"laptop": {"url": "http://l/ver?ruta=servidor:/x.html"}, "tele": {"error": "sin escritorio"}})
        self.assertEqual(pedir.call_args_list[0][0][1:4], ("laptop", "abrir", {"ruta": "/x.html", "maquina": "servidor"}))

    def test_lo_que_responde_el_nodo_es_su_propia_pagina(self):
        with mock.patch.object(entrega, "escritorio", return_value=True), \
                mock.patch.object(entrega, "pagina_de_aqui", return_value="http://laptop:8780"), \
                mock.patch("telar.bus.maquina", return_value="laptop"), \
                mock.patch("subprocess.run", return_value=SimpleNamespace(returncode=0, stderr="")) as run:
            r = entrega.recibir_abrir(self.config(), {"ruta": "/srv/x.html", "maquina": "servidor"})
            self.assertEqual(r, {"ok": True, "url": "http://laptop:8780/ver?ruta=servidor:/srv/x.html"})
            # un archivo de la máquina misma: sin «máquina:»
            r = entrega.recibir_abrir(self.config(), {"ruta": "/home/x.html", "maquina": "laptop"})
            self.assertEqual(r["url"], "http://laptop:8780/ver?ruta=/home/x.html")
            self.assertEqual(run.call_count, 2)
            self.assertFalse(entrega.recibir_abrir(self.config(), {"ruta": ""})["ok"])
        with mock.patch.object(entrega, "escritorio", return_value=False):
            self.assertIn("escritorio", entrega.recibir_abrir(self.config(), {"ruta": "/x.html"})["error"])

    def test_la_orden(self):
        from telar.ordenes import abrir as orden

        with tempfile.TemporaryDirectory() as d:
            raiz = Path(d).resolve()
            (raiz / "plan.html").write_text(GANTT, encoding="utf-8")
            ctx = SimpleNamespace(config=Config(raiz=raiz, estado=raiz / ".estado"))
            salida = io.StringIO()
            with contextlib.redirect_stdout(salida), mock.patch("pathlib.Path.cwd", return_value=raiz), \
                    mock.patch.object(entrega, "abrir", return_value={"laptop": {"url": "http://l/ver?ruta=x"}}) as abrir:
                self.assertEqual(orden.main(["plan.html"], ctx), 0)
            self.assertEqual(abrir.call_args[0][1:3], (str(raiz / "plan.html"), ""))
            self.assertIn("abierto en laptop: http://l/ver?ruta=x", salida.getvalue())
            # de otra máquina: tal cual, con su máquina
            with contextlib.redirect_stdout(io.StringIO()), \
                    mock.patch.object(entrega, "abrir", return_value={"laptop": {"url": "u"}}) as abrir:
                orden.main(["servidor:docs/plan.html", "--en", "laptop"], ctx)
            self.assertEqual((abrir.call_args[0][1:3], abrir.call_args[1]), (("docs/plan.html", "servidor"), {"en": "laptop"}))
            with contextlib.redirect_stderr(io.StringIO()):
                self.assertNotEqual(orden.main(["no.html"], ctx), 0)
