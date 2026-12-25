"""Leer lo último de un hilo: turnos, topes, el respaldo del panel y lo que la puerta no entrega."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import conversacion
from telar import historia as h


def m(quien, texto, hora="2026-10-01T12:00:00.000Z"):
    return {"quien": quien, "hora": hora, "texto": texto}


class Turnos(Prueba):
    def test_un_turno_nuevo_con_cada_mensaje_de_la_persona(self):
        msgs = [m("agente", "hola de antes"), m("usuario", "a"), m("herramienta", "Bash · x"),
                m("agente", "b"), m("usuario", "c"), m("agente", "d")]
        self.assertEqual([[x["texto"] for x in t] for t in h.turnos(msgs)],
                         [["hola de antes"], ["a", "Bash · x", "b"], ["c", "d"]])

    def test_los_ultimos_n(self):
        todos = h.turnos([m("usuario", str(i)) for i in range(10)])
        elegidos, cortado = h.recortar(todos, 3)
        self.assertEqual([t[0]["texto"] for t in elegidos], ["7", "8", "9"])
        self.assertFalse(cortado)


class Topes(Prueba):
    def test_un_mensaje_largo_se_corta_y_lo_dice(self):
        elegidos, cortado = h.recortar([[m("agente", "x" * (h.MAX_MENSAJE + 50))]], 1)
        self.assertTrue(cortado)
        self.assertIn("50 caracteres más", elegidos[0][0]["texto"])

    def test_al_pasarse_del_total_se_sueltan_los_mas_viejos(self):
        grande = [m("usuario", "u")] + [m("agente", "y" * h.MAX_MENSAJE) for _ in range(5)]
        todos = [list(grande) for _ in range(10)]
        elegidos, cortado = h.recortar(todos, 10)
        self.assertTrue(cortado)
        self.assertLess(len(elegidos), 10)
        self.assertLessEqual(sum(len(x["texto"]) for t in elegidos for x in t), h.MAX_TOTAL)

    def test_un_turno_solo_que_no_cabe_se_reparte(self):
        turno = [m("usuario", "u")] + [m("agente", "z" * h.MAX_MENSAJE) for _ in range(40)]
        elegidos, cortado = h.recortar([turno], 1)
        self.assertTrue(cortado)
        self.assertEqual(len(elegidos), 1)
        self.assertLessEqual(sum(len(x["texto"]) for x in elegidos[0]), h.MAX_TOTAL + 41 * 40)


class DeDondeSeLee(Prueba):
    def ctx(self, agente="claude-code"):
        return SimpleNamespace(config=SimpleNamespace(agente=SimpleNamespace(nombre=agente)))

    def test_la_primera_conversacion_con_archivo(self):
        agente = SimpleNamespace(archivo_de=lambda sid: None if sid == "sin-archivo" else Path(f"/x/{sid}.jsonl"),
                                 mensajes=lambda sid: [m("usuario", sid)])
        hilo = SimpleNamespace(nombre="Faro", id="@1", sesiones=("sin-archivo", "con-archivo"))
        with mock.patch("telar.conversacion._agente", return_value=agente), \
                mock.patch.object(Path, "stat", return_value=SimpleNamespace(st_mtime_ns=1, st_size=1)):
            conversacion._cache.clear()
            d = h.leer(self.ctx(), SimpleNamespace(mux=None), hilo)
        self.assertEqual((d["fuente"], d["conversacion"]), ("conversacion", "con-archivo"))

    def test_sin_conversacion_el_panel_sin_relleno(self):
        mux = SimpleNamespace(pane_de=lambda i: SimpleNamespace(id="%1"),
                              capturar_pane=lambda p, n: "linea uno      \nlinea dos   \n\n")
        hilo = SimpleNamespace(nombre="Faro", id="@1", sesiones=())
        d = h.leer(self.ctx(""), SimpleNamespace(mux=mux, vivo=lambda x: True), hilo)
        self.assertEqual((d["fuente"], d["texto"]), ("panel", "linea uno\nlinea dos"))

    def test_sin_nada_que_leer_es_un_error_que_se_entiende(self):
        hilo = SimpleNamespace(nombre="Faro", id="@1", sesiones=())
        with self.assertRaises(h.ErrorDeHistoria):
            h.leer(self.ctx(""), SimpleNamespace(mux=None), hilo)


class DelMod(Prueba):
    """La conversación que deja el mod de telar en la casilla (telar/mod/)."""

    def setUp(self):
        super().setUp()
        import tempfile

        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.config = SimpleNamespace(estado=Path(self.tmp.name), agente=SimpleNamespace(nombre="claude-code"))
        self.hilo = SimpleNamespace(nombre="Faro", id="@1", sesiones=("s-actual", "s-vieja"))

    def dejar(self, sesion="s-actual", vivo=True):
        import json

        from telar import casilla

        d = casilla.carpeta(self.config, "Faro")
        d.mkdir(parents=True, exist_ok=True)
        if vivo:
            (d / casilla.MOD).write_text("1")
        (d / "mod").mkdir(exist_ok=True)
        (d / "mod" / "conversacion.json").write_text(json.dumps({"sesion": sesion, "mensajes": [
            {"role": "user", "text": "¿cómo va?<system-reminder>ruido</system-reminder>", "tools": []},
            {"role": "assistant", "text": "Miro.", "tools": [{"tool": "Bash", "input": {"command": "git   status"}}]},
            {"role": "user", "text": "", "tools": []},
            {"role": "assistant", "text": "Va bien.", "tools": []},
        ]}))

    def leer(self):
        return h.leer(SimpleNamespace(config=self.config), SimpleNamespace(mux=None), self.hilo)

    def test_se_lee_del_mod_con_la_forma_de_siempre(self):
        self.dejar()
        d = self.leer()
        self.assertEqual((d["origen"], d["conversacion"]), ("mod", "s-actual"))
        self.assertEqual([(x["quien"], x["texto"]) for x in d["turnos"][0]], [
            ("usuario", "¿cómo va?"), ("agente", "Miro."), ("herramienta", "Bash · git status"), ("agente", "Va bien.")])

    def test_lo_del_mod_no_cuenta_como_un_mensaje_pendiente(self):
        from telar import casilla

        self.dejar()
        self.assertEqual(casilla.pendientes(self.config, "Faro"), [])

    def test_de_otra_conversacion_o_con_el_mod_muerto_no(self):
        for sesion, vivo in (("s-vieja", True), ("s-actual", False)):
            with self.subTest(sesion=sesion, vivo=vivo):
                import shutil

                shutil.rmtree(Path(self.tmp.name) / "casillas", ignore_errors=True)
                self.dejar(sesion, vivo)
                with self.assertRaises(h.ErrorDeHistoria):  # sin registro ni panel: no hay de dónde leer
                    self.leer()


class Vetado(Prueba):
    def test_por_nombre_o_por_carpeta_y_lo_de_abajo(self):
        self.assertTrue(h.vetado(["diario"], "Diario", ""))
        self.assertTrue(h.vetado(["personal"], "Recetas", "personal/recetas"))
        self.assertTrue(h.vetado(["archivo*"], "x", "archivo-viejo"))
        self.assertFalse(h.vetado(["personal"], "Faro", "proyectos/faro"))
        self.assertFalse(h.vetado([], "Diario", "personal"))
        self.assertFalse(h.vetado(["personal"], "Faro", "personales"))


class ComoTexto(Prueba):
    def test_dice_cuantos_de_cuantos_y_las_herramientas_en_una_linea(self):
        d = {"hilo": "Faro", "fuente": "conversacion", "conversacion": "abcdef123", "total_turnos": 9,
             "turnos": [[m("usuario", "¿y?"), m("herramienta", "Bash · ls"), m("agente", "listo")]], "recortado": True}
        t = h.como_texto(d)
        self.assertIn("1 de 9 turno(s) · conversación abcdef12 · recortado", t)
        self.assertIn("  › Bash · ls", t)


class Enteras(Prueba):
    """Con `enteras` (la página, donde se comentan) la respuesta de cada turno no se corta por mensaje: lo que viene
    después del corte no se podría comentar. Lo demás del turno, y sin `enteras`, se corta como siempre."""

    def test_la_respuesta_llega_entera_y_lo_de_antes_cortado(self):
        largo = "r" * (h.MAX_MENSAJE + 900)
        turno = [m("usuario", "u"), m("agente", "p" * (h.MAX_MENSAJE + 50)), m("herramienta", "Bash · x"),
                 m("agente", largo)]
        (enteras,), _ = h.recortar([turno], 1, enteras=True)
        self.assertEqual(enteras[3]["texto"], largo)
        self.assertIn("50 caracteres más", enteras[1]["texto"])
        (cortadas,), cortado = h.recortar([turno], 1)
        self.assertTrue(cortado)
        self.assertIn("900 caracteres más", cortadas[3]["texto"])

    def test_la_respuesta_es_lo_de_despues_de_la_ultima_herramienta(self):
        turno = [m("usuario", "u"), m("agente", "a"), m("herramienta", "Read"), m("agente", "b"), m("agente", "c")]
        self.assertEqual(h.finales(turno), [3, 4])
        self.assertEqual(h.finales([m("usuario", "u"), m("agente", "a"), m("herramienta", "Read")]), [1])
        self.assertEqual(h.finales([m("usuario", "u")]), [])


class AvisosDelArnes(Prueba):
    """Lo que Claude Code guarda como mensaje de la persona y no escribió ella: un recordatorio solo no queda; el fin
    de una tarea de fondo abre su turno, marcado `arnes`, en una línea; lo escrito con un recordatorio adentro, sin
    él."""

    def test_del_registro_y_del_mod(self):
        import json
        import tempfile

        from telar.agente.claude_code import ClaudeCode, mensajes_del_mod

        aviso = ("<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n"
                 "<summary>Background command \"npm test\" completed (exit code 0)</summary>\n</task-notification>")
        textos = ["arregla esto<system-reminder>ruido</system-reminder>",
                  "<system-reminder>solo ruido</system-reminder>", aviso]
        esperado = [{"texto": "arregla esto"},
                    {"texto": '[aviso: Background command "npm test" completed (exit code 0)]', "arnes": True}]
        def limpio(ms):
            return [{k: x[k] for k in ("texto", "arnes") if k in x} for x in ms if x["quien"] == "usuario"]

        del_mod = mensajes_del_mod({"mensajes": [{"role": "user", "text": t, "tools": []} for t in textos]})
        self.assertEqual(limpio(del_mod), esperado)
        with tempfile.TemporaryDirectory() as tmp:
            archivo = Path(tmp) / "c.jsonl"
            archivo.write_text("\n".join(json.dumps({"type": "user", "uuid": f"u{i}", "message": {"content": t}})
                                         for i, t in enumerate(textos)), encoding="utf-8")
            agente = ClaudeCode.__new__(ClaudeCode)
            with mock.patch.object(ClaudeCode, "archivo_de", return_value=archivo):
                self.assertEqual(limpio(agente.mensajes("c")), esperado)

    def test_un_aviso_abre_su_turno_pero_no_es_lo_que_se_pregunto(self):
        from telar import respuestas

        msgs = [m("usuario", "arma el borrador"), m("agente", "Listo."),
                {**m("usuario", "[aviso: tarea terminada]"), "arnes": True}, m("agente", "La tarea de fondo pasó.")]
        rs = respuestas.respuestas(msgs)
        self.assertEqual([(r.texto, r.pregunta) for r in rs],
                         [("Listo.", "arma el borrador"), ("La tarea de fondo pasó.", "")])


class DeOtraMaquina(Prueba):
    """Un hilo pedido sin máquina que no corre aquí se lee de la que lo tiene, según su foto en el espejo: leído
    aquí, sería el texto de una pantalla («panel»), no su conversación (la página lo pedía así si se montaba antes de
    saber la máquina)."""

    def setUp(self):
        super().setUp()
        from telar.servicios import historias

        self.historias = historias
        self.ctx = SimpleNamespace(config=SimpleNamespace())
        self.fotos = [{"nombre": "laptop", "en_linea": True, "hilos": [{"nombre": "Faro"}]},
                      {"nombre": "servidor", "en_linea": True, "hilos": [{"nombre": "Telar"}]}]
        from telar import bus, espejo

        for p in (mock.patch.object(bus, "hay_bus", return_value=True),
                  mock.patch.object(bus, "maquina", return_value="laptop"),
                  mock.patch.object(espejo, "leer_todos", side_effect=lambda config: self.fotos)):
            p.start()
            self.addCleanup(p.stop)

    def tel(self, *hilos):
        return SimpleNamespace(hilos=[SimpleNamespace(nombre=n, id=f"@{i}", remoto=r)
                                      for i, (n, r) in enumerate(hilos)])

    def test_de_que_maquina(self):
        donde = self.historias.maquina_del_hilo
        self.assertEqual(donde(self.ctx, self.tel(), "Telar"), "servidor", "no está aquí: la del espejo")
        self.assertEqual(donde(self.ctx, self.tel(("Telar", "?")), "Telar"), "servidor",
                         "aquí, solo la ventana que mira allá")
        self.assertEqual(donde(self.ctx, self.tel(("Telar", "")), "Telar"), "", "corre aquí: aquí")
        self.assertEqual(donde(self.ctx, self.tel(("Telarcito", "")), "Telar"), "servidor", "un nombre parecido no es él")
        self.assertEqual(donde(self.ctx, self.tel(), "Faro"), "", "la foto de esta máquina no cuenta")
        self.assertEqual(donde(self.ctx, self.tel(), "Nadie"), "")

    def test_leer_sin_maquina_pide_por_el_bus_a_la_que_lo_tiene(self):
        from telar import bus
        from telar.ordenes import _comun

        conv = {"hilo": "Telar", "fuente": "conversacion", "turnos": [], "conversacion": "c"}
        with mock.patch.object(_comun, "tejer", return_value=self.tel(("Telar", "?"))), \
                mock.patch.object(bus, "pedir", return_value={"ok": True, "historia": conv}) as pedir:
            d = self.historias.leer(self.ctx, "Telar", ultimos=20, enteras=True)
        self.assertEqual((d.fuente, d.maquina), ("conversacion", "servidor"))
        self.assertEqual(pedir.call_args.args[1:4], ("servidor", "leer", {"hilo": "Telar", "ultimos": 20, "enteras": True}))
