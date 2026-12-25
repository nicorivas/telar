"""Los comentarios de la persona sobre las respuestas del agente (telar.respuestas): qué es una respuesta y su identidad,
comentar un tramo, reubicarlo cuando su id cambia o su respuesta sigue, entregarlos con el próximo mensaje de la persona
por el gancho (no con el «↯», lo que teclea telar ni Stop; nunca dos veces; en camino hasta verlos entrar), editar y
borrar, y el hilo que se renombra. Todo de juguete, en carpetas temporales."""

from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import casilla
from telar import conversacion
from telar import respuestas as r

SID = "11111111-2222-3333-4444-555555555555"
OTRA = "99999999-8888-7777-6666-555555555555"

LISTA = "Te propongo tres caminos:\n\n1. Guardarlo en una base.\n2. Un archivo por hilo.\n3. Dejarlo en el navegador."


def msj(quien, texto, id_=""):
    d = {"quien": quien, "hora": "2026-12-01T10:00:00Z", "texto": texto}
    if id_:
        d["id"] = id_
    return d


def conversacion_de_juguete(con_ids=True):
    """Dos turnos: el segundo, con una herramienta y la lista de tres puntos después."""
    i = (lambda x: x) if con_ids else (lambda x: "")
    return [msj("usuario", "hola", i("u1")), msj("agente", "Hola: ¿qué hacemos?", i("a1")),
            msj("usuario", "¿dónde guardo esto?", i("u2")), msj("agente", "Miro el código.", i("a2")),
            msj("herramienta", "Read · x.py", i("t1")), msj("agente", LISTA, i("a3"))]


class ConDatos(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        p = mock.patch.dict(os.environ, {"XDG_DATA_HOME": str(Path(self.tmp.name) / "datos")})
        p.start()
        self.addCleanup(p.stop)
        self.config = SimpleNamespace(estado=Path(self.tmp.name) / "estado")

    def comentar_segundo_punto(self, mensajes=None, texto="esto no, prefiero lo otro", sid=SID):
        mensajes = mensajes or conversacion_de_juguete()
        rr = r.respuestas(mensajes)[-1]
        cita = "2. Un archivo por hilo."
        i = rr.texto.index(cita)
        return r.comentar("Faro", sid, mensajes, rr.id, i, i + len(cita), texto, "persona", cita=cita,
                          antes=rr.texto[max(0, i - 48):i], despues=rr.texto[i + len(cita):i + len(cita) + 48])


class QueEsUnaRespuesta(ConDatos):
    def test_lo_que_escribio_despues_de_su_ultima_herramienta(self):
        rs = r.respuestas(conversacion_de_juguete())
        self.assertEqual([x.texto for x in rs], ["Hola: ¿qué hacemos?", LISTA])
        self.assertEqual([x.id for x in rs], ["a1", "a3"])
        self.assertEqual(rs[1].pregunta, "¿dónde guardo esto?")
        self.assertEqual(rs[1].numero, 2)

    def test_la_huella_es_la_misma_se_lea_de_donde_se_lea(self):
        del_registro = r.respuestas(conversacion_de_juguete())[-1]
        del_mod = r.respuestas(conversacion.con_ids(conversacion_de_juguete(con_ids=False)))[-1]
        self.assertNotEqual(del_registro.id, del_mod.id)
        self.assertEqual(del_registro.huella, del_mod.huella)

    def test_cada_mensaje_tiene_id_y_dos_iguales_no_lo_comparten(self):
        con = conversacion.con_ids([msj("agente", "Listo."), msj("agente", "Listo."), msj("agente", "x", "u-9")])
        self.assertEqual(con[2]["id"], "u-9")
        self.assertTrue(con[0]["id"].startswith("t-"))
        self.assertEqual(con[1]["id"], con[0]["id"] + "-2")

    def test_el_registro_de_claude_code_trae_el_uuid(self):
        from telar.agente import claude_code

        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / f"{SID}.jsonl"
            f.write_text("\n".join(json.dumps(x) for x in [
                {"type": "user", "uuid": "u-1", "timestamp": "t", "message": {"content": "hola"}},
                {"type": "assistant", "uuid": "a-1", "timestamp": "t", "message": {"content": [{"type": "text", "text": "chao"}]}},
            ]), encoding="utf-8")
            agente = claude_code.ClaudeCode(self.config)
            with mock.patch.object(claude_code.ClaudeCode, "archivo_de", return_value=f):
                ms = agente.mensajes(SID)
        self.assertEqual([m.get("id") for m in ms], ["u-1", "a-1"])


class Comentar(ConDatos):
    def test_queda_en_su_respuesta_con_su_tramo(self):
        nuevo = self.comentar_segundo_punto()
        self.assertEqual(nuevo["id"], f"{SID}:h1")
        hilos = r.de_hilo("Faro", actual=SID, mensajes_de=lambda s: conversacion_de_juguete())
        self.assertEqual(len(hilos), 1)
        h = hilos[0]
        self.assertTrue(h["anclado"])
        self.assertEqual(LISTA[h["inicio"]:h["fin"]], "2. Un archivo por hilo.")
        self.assertEqual(h["respuesta"]["numero"], 2)
        self.assertTrue(h["respuesta"]["actual"])
        self.assertEqual((h["estado"], h["entregado"]), ("abierto", ""))
        # en el formato de los comentarios de un archivo, fuera del estado
        crudo = json.loads(r.archivo(SID).read_text(encoding="utf-8"))
        self.assertEqual(crudo["hilo"], "Faro")
        self.assertEqual(crudo["hilos"][0]["ancla"]["cita"], "2. Un archivo por hilo.")
        self.assertFalse(str(r.archivo(SID)).startswith(str(self.config.estado)))

    def test_lo_que_ya_no_esta_no_se_comenta(self):
        rr = r.respuestas(conversacion_de_juguete())[-1]
        with self.assertRaises(r.ErrorDeRespuestas) as e:
            r.comentar("Faro", SID, conversacion_de_juguete(), rr.id, 0, 5, "x", "persona", cita="no está esto")
        self.assertEqual(e.exception.codigo, 409)
        with self.assertRaises(r.ErrorDeRespuestas) as e:
            r.comentar("Faro", SID, conversacion_de_juguete(), "otra", 0, 5, "x", "persona", cita="Te p")
        self.assertEqual(e.exception.codigo, 404)


class SeReubica(ConDatos):
    def test_por_la_huella_si_el_id_cambio(self):
        self.comentar_segundo_punto()
        sin_uuid = conversacion.con_ids(conversacion_de_juguete(con_ids=False))   # la del mod: otros ids
        h = r.de_hilo("Faro", actual=SID, mensajes_de=lambda s: sin_uuid)[0]
        self.assertTrue(h["anclado"])
        self.assertEqual(h["respuesta"]["id"], r.respuestas(sin_uuid)[-1].id)
        self.assertEqual(LISTA[h["inicio"]:h["fin"]], "2. Un archivo por hilo.")

    def test_por_su_cita_si_la_respuesta_siguio(self):
        self.comentar_segundo_punto()
        siguio = conversacion_de_juguete(con_ids=False)
        # la respuesta cambió de comienzo (otra huella) y de id, y la cita sigue en ella
        siguio[-1] = msj("agente", "Lo pensé mejor. " + LISTA, "b9")
        siguio.append(msj("usuario", "ok"))
        siguio.append(msj("agente", "Hecho: sin listas.", "b10"))
        h = r.de_hilo("Faro", actual=SID, mensajes_de=lambda s: conversacion.con_ids(siguio))[0]
        self.assertTrue(h["anclado"])
        self.assertEqual(h["respuesta"]["id"], "b9")
        self.assertEqual(h["respuesta"]["numero"], 2)

    def test_sin_su_conversacion_queda_sin_ancla_y_dice_cual_era(self):
        self.comentar_segundo_punto()
        h = r.de_hilo("Faro", actual=OTRA, mensajes_de=lambda s: None)[0]
        self.assertFalse(h["anclado"])
        self.assertFalse(h["respuesta"]["actual"])
        self.assertTrue(h["respuesta"]["inicio"].startswith("Te propongo tres caminos"))


class ElGancho(ConDatos):
    """El gancho de la casilla (telar.casilla.para_gancho), sin registro de conversación salvo donde se dice."""

    def gancho(self, evento="UserPromptSubmit", prompt="considera los comentarios", conversacion=""):
        salida = casilla.para_gancho(self.config, "Faro", evento, prompt, conversacion=conversacion)
        if not salida:
            return ""
        d = json.loads(salida)
        return d.get("reason") or d["hookSpecificOutput"]["additionalContext"]

    def test_van_con_el_mensaje_de_la_persona_y_no_dos_veces(self):
        self.comentar_segundo_punto()
        texto = self.gancho()
        self.assertIn("comentarios de tu persona sobre tus respuestas", texto)
        self.assertIn("⟦2. Un archivo por hilo.⟧", texto)
        self.assertIn("Comentario: esto no, prefiero lo otro", texto)
        self.assertIn("empieza «Te propongo tres caminos", texto)
        h = r.de_hilo("Faro", actual=SID, mensajes_de=lambda s: conversacion_de_juguete())[0]
        self.assertEqual(h["estado"], "resuelto")
        self.assertTrue(h["entregado"])
        self.assertEqual(self.gancho(prompt="y otra cosa"), "")

    def test_no_con_el_aviso_de_la_casilla_lo_que_teclea_telar_ni_stop(self):
        self.comentar_segundo_punto()
        self.assertEqual(self.gancho(prompt=casilla.AVISO), "")
        self.assertEqual(self.gancho(prompt="[telar] Conversación nueva: la anterior se cerró con /relevo."), "")
        self.assertEqual(self.gancho(prompt="/clear"), "")
        self.assertEqual(self.gancho(evento="Stop", prompt=""), "")
        # siguen esperando a la persona
        self.assertIn("esto no, prefiero lo otro", self.gancho())

    def test_el_aviso_de_otro_hilo_no_los_lleva_y_el_mensaje_de_la_persona_desde_la_web_si(self):
        self.comentar_segundo_punto()
        casilla.dejar(self.config, "Faro", {"id": "m1", "de": "Otro", "texto": "una cosa"})
        texto = self.gancho(prompt=casilla.AVISO)
        self.assertIn("una cosa", texto)
        self.assertNotIn("prefiero lo otro", texto)
        casilla.dejar(self.config, "Faro", {"id": "m2", "de": "web", "tipo": "persona", "texto": "considéralos"})
        texto = self.gancho(prompt=casilla.AVISO)
        self.assertIn("considéralos", texto)
        self.assertIn("prefiero lo otro", texto)

    def test_en_camino_hasta_verlos_entrar(self):
        self.comentar_segundo_punto()
        with tempfile.TemporaryDirectory() as d:
            registro = Path(d) / f"{SID}.jsonl"
            registro.write_text('{"type": "user"}\n', encoding="utf-8")
            texto = self.gancho(conversacion=str(registro))
            self.assertIn("prefiero lo otro", texto)
            h = r.de_hilo("Faro")[0]
            self.assertTrue(h["en_camino"])
            self.assertEqual(h["entregado"], "")
            # mientras su gancho vive (este proceso), no se vuelve a mandar
            self.assertEqual(self.gancho(prompt="otra", conversacion=str(registro)), "")
            # la conversación muestra su cabecera: entregado
            cabecera = texto.splitlines()[0]
            with open(registro, "a", encoding="utf-8") as f:
                f.write(json.dumps({"type": "user", "message": {"content": cabecera}}) + "\n")
            r.revisar("Faro")
            h = r.de_hilo("Faro")[0]
            self.assertTrue(h["entregado"])
            self.assertFalse(h["en_camino"])

    def test_lo_que_el_gancho_perdio_vuelve_marcado_otra_vez(self):
        self.comentar_segundo_punto()
        with tempfile.TemporaryDirectory() as d:
            registro = Path(d) / f"{SID}.jsonl"
            registro.write_text("{}\n", encoding="utf-8")
            self.gancho(conversacion=str(registro))
            # el gancho que lo llevaba ya no vive y pasó la gracia: no se ve en la conversación
            datos = json.loads(r.archivo(SID).read_text(encoding="utf-8"))
            datos["hilos"][0]["entrega"].update(pid=999999999, hora=0)
            r.archivo(SID).write_text(json.dumps(datos), encoding="utf-8")
            texto = self.gancho(prompt="sigue", conversacion=str(registro))
        self.assertIn("otra vez", texto)
        self.assertIn("prefiero lo otro", texto)

    def test_los_de_una_conversacion_anterior_dicen_que_ya_no_la_tiene(self):
        self.comentar_segundo_punto(sid=OTRA)
        texto = self.gancho(conversacion=f"/no/existe/{SID}.jsonl")
        self.assertIn("conversación anterior de este hilo", texto)
        self.assertIn("⟦2. Un archivo por hilo.⟧", texto)

    def test_dice_cual_de_sus_respuestas_es(self):
        self.comentar_segundo_punto()
        with mock.patch("telar.conversacion.leer", return_value=(conversacion_de_juguete(), 0)):
            texto = self.gancho(conversacion=f"/no/existe/{SID}.jsonl")
        self.assertIn("En tu última respuesta (a «¿dónde guardo esto?»; empieza «Te propongo tres caminos", texto)


class EditarYBorrar(ConDatos):
    def test_se_edita_antes_de_entregarse_y_no_despues(self):
        nuevo = self.comentar_segundo_punto()
        r.editar(nuevo["id"], "mejor la tercera")
        self.assertEqual(r.de_hilo("Faro")[0]["comentarios"][0]["cuerpo"], "mejor la tercera")
        r.entregar("Faro")
        with self.assertRaises(r.ErrorDeRespuestas) as e:
            r.editar(nuevo["id"], "otra cosa")
        self.assertEqual(e.exception.codigo, 409)
        r.borrar(nuevo["id"])
        self.assertEqual(r.de_hilo("Faro"), [])
        self.assertFalse(r.archivo(SID).exists())   # sin hilos, sin archivo

    def test_un_hilo_renombrado_se_lleva_sus_comentarios(self):
        self.comentar_segundo_punto()
        self.assertEqual(r.mudar("Faro", "Faro Norte"), 1)
        self.assertEqual(r.de_hilo("Faro"), [])
        self.assertEqual(len(r.de_hilo("Faro Norte")), 1)

    def test_que_es_un_mensaje_de_la_persona(self):
        self.assertTrue(r.de_la_persona("considera los comentarios"))
        self.assertTrue(r.de_la_persona("/revisar esto"))
        for no in ("", "  ", casilla.AVISO + " · Otro", "[telar] Tu conversación pesa…", "/relevo", "/clear", "/compact"):
            self.assertFalse(r.de_la_persona(no), no)


class LaApi(ConDatos):
    """`GET|POST /hilos/comentarios`: comentar desde la lectura, verlos ubicados, editar y borrar (el hilo y su
    conversación, de mentira)."""

    def setUp(self):
        super().setUp()
        try:
            from fastapi.testclient import TestClient
        except ImportError:  # pragma: no cover - sin el extra serve
            self.skipTest("sin fastapi")
        from telar import api, historia
        from telar.ordenes import _comun
        from telar.servicios import respuestas as servicio

        hilo = SimpleNamespace(id="@1", nombre="Faro", sesiones=[SID])
        tel = SimpleNamespace(estado=SimpleNamespace(vinculos=lambda: {}))
        for p in (mock.patch.object(api, "_refrescar", mock.AsyncMock()),
                  mock.patch.object(_comun, "tejer", lambda *a, **k: tel),
                  mock.patch.object(_comun, "resolver", lambda t, n: (hilo, "") if n == "Faro" else (None, f"no hay «{n}»")),
                  mock.patch.object(historia, "conversacion_de", lambda c, h: (SID, conversacion.con_ids(conversacion_de_juguete()), "registro")),
                  mock.patch.object(servicio, "_autor", lambda ctx: "persona"),
                  mock.patch.object(servicio, "_gancho", lambda ctx: True)):
            p.start()
            self.addCleanup(p.stop)
        self.config.bus = SimpleNamespace(no_leer=())
        self.config.puerta = SimpleNamespace(no_leer=())
        api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=self.config)
        self.addCleanup(api.app.dependency_overrides.clear)
        self.web = TestClient(api.app)

    def test_comentar_ver_editar_y_borrar(self):
        cita = "2. Un archivo por hilo."
        i = LISTA.index(cita)
        d = self.web.post("/hilos/comentarios", json={"hilo": "Faro", "accion": "comentar", "conversacion": SID,
                                                      "respuesta": "a3", "texto": "esto no, prefiero lo otro",
                                                      "inicio": i, "fin": i + len(cita), "cita": cita}).json()
        self.assertEqual(d["hecho"], f"{SID}:h1")
        h = d["hilos"][0]
        self.assertEqual((h["anclado"], h["inicio"], h["fin"], h["estado"]), (True, i, i + len(cita), "abierto"))
        self.assertEqual((h["respuesta"]["id"], h["respuesta"]["numero"], h["respuesta"]["actual"]), ("a3", 2, True))
        self.assertTrue(d["gancho"])
        d = self.web.post("/hilos/comentarios", json={"hilo": "Faro", "accion": "editar", "id": h["id"], "texto": "mejor el otro"}).json()
        self.assertEqual(d["hilos"][0]["comentarios"][0]["cuerpo"], "mejor el otro")
        self.assertEqual(self.web.get("/hilos/comentarios", params={"hilo": "Faro"}).json()["hilos"][0]["id"], h["id"])
        # una cita que no está: 409; una respuesta que no está: 404
        r1 = self.web.post("/hilos/comentarios", json={"hilo": "Faro", "accion": "comentar", "conversacion": SID,
                                                       "respuesta": "a3", "texto": "x", "inicio": 0, "fin": 3, "cita": "no está"})
        self.assertEqual(r1.status_code, 409)
        r2 = self.web.post("/hilos/comentarios", json={"hilo": "Faro", "accion": "comentar", "conversacion": SID,
                                                       "respuesta": "zz", "texto": "x", "inicio": 0, "fin": 3, "cita": "Te p"})
        self.assertEqual(r2.status_code, 404)
        d = self.web.post("/hilos/comentarios", json={"hilo": "Faro", "accion": "borrar", "id": h["id"]}).json()
        self.assertEqual(d["hilos"], [])

    def _por_el_bus(self, *, viejo=False):
        """Lo que pide la página de aquí a «servidor»: su nodo contesta (aquí, lo mismo). Con `viejo`, allá corre un
        telar que no conoce el verbo `hilo-comentarios`."""
        from telar import bus as mod_bus
        from telar.servicios import respuestas as servicio

        pedidos = []

        def pedir(config, maquina, verbo, datos, espera=30):
            pedidos.append((maquina, verbo, datos.get("accion")))
            self.assertEqual(verbo, "hilo-comentarios")
            if viejo:
                return {"ok": False, "sin_servicio": True, "error": "nadie atiende"}
            return servicio.para_otra(SimpleNamespace(config=self.config), json.loads(json.dumps(datos)))

        return pedidos, mock.patch.multiple(mod_bus, hay_bus=mock.Mock(return_value=True),
                                            maquina=mock.Mock(return_value="laptop"), pedir=mock.Mock(side_effect=pedir))

    def test_un_hilo_de_otra_maquina_se_comenta_por_el_bus(self):
        pedidos, parche = self._por_el_bus()
        cita = "2. Un archivo por hilo."
        i = LISTA.index(cita)
        with parche:
            d = self.web.post("/hilos/comentarios", json={"hilo": "Faro", "maquina": "servidor", "accion": "comentar",
                                                          "conversacion": SID, "respuesta": "a3", "texto": "allá",
                                                          "inicio": i, "fin": i + len(cita), "cita": cita}).json()
            self.assertEqual((d["maquina"], d["hilos"][0]["cita"]), ("servidor", cita))
            d = self.web.get("/hilos/comentarios", params={"hilo": "Faro", "maquina": "servidor"}).json()
            self.assertEqual(len(d["hilos"]), 1)
        self.assertEqual(pedidos, [("servidor", "hilo-comentarios", "comentar"), ("servidor", "hilo-comentarios", "ver")])

    def test_una_maquina_con_un_telar_de_antes_lo_dice(self):
        _, parche = self._por_el_bus(viejo=True)
        with parche:
            r = self.web.get("/hilos/comentarios", params={"hilo": "Faro", "maquina": "servidor"})
        self.assertEqual(r.status_code, 502)
        self.assertIn("telar de antes", r.json()["detail"])
