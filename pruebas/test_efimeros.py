"""Hilos efímeros (telar.efimeros): las reglas de «terminó», quién deja de ser efímero, lo que queda pendiente, cómo
se declara (periódicos, disparadores, `telar hilo hijo --efimero`, `telar hilo efimero`), lo que dice el JSON, y todo
eso en un tmux de verdad, en un servidor propio (`TMUX_TMPDIR` aparte, matado con `-S`), con un agente de mentira:
uno que termina se archiva, uno que pregunta no, uno al que la persona le escribió no, y uno que se mira espera."""

from __future__ import annotations

import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import comun
from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import casilla
from telar import config as mod_config
from telar import disparadores
from telar import dormir
from telar import efimeros
from telar import encargo as mod_encargo
from telar import estado as mod_estado
from telar import periodicos
from telar.modelo import Atencion, Hilo

E = "\x1b"
REGLA = "─" * 60
QUIETA = (f"{E}[38;5;246m⏺ Listo.{E}[39m\n\n{E}[38;5;244m{REGLA}\n{E}[39m❯ \n{E}[38;5;244m{REGLA}\n"
          "  Faro   ctx 9%\n  ⏵⏵ auto mode on\n\n")
ESCRITO = QUIETA.replace("❯ \n", "❯ hola\n")
AHORA = 1_800_000_000.0


def config_de(tmp: Path, tras: float = 1800) -> mod_config.Config:
    return mod_config.Config(raiz=tmp, estado=tmp / "estado", agente=mod_config.Agente(nombre="claude-code", carpeta="hilo"),
                             hilos=mod_config.Hilos(dormir_tras=tras))


def terminado(**kw) -> dormir.Observacion:
    """Un efímero que se cierra: terminó su turno hace cinco minutos y todo está quieto. Cada prueba le cambia una."""
    hace = datetime.fromtimestamp(AHORA - 300)
    o = dormir.Observacion(nombre="✉ correo 12/04 09:00", id="@1", paneles=1, panel="%1",
                           agente=dormir.Proceso(11, 10, AHORA - 600, ("claude",)), conversacion="s1",
                           archivo=Path("/x/s1.jsonl"), atencion=Atencion.TERMINO, atencion_desde=hace, actividad=hace,
                           escrito_en=AHORA - 300, pantalla=dormir.leer_pantalla(QUIETA), programado="")
    for k, v in kw.items():
        setattr(o, k, v)
    return o


REGISTRO = {"desde": "2027-01-15T09:00:00", "por": "periódico correo", "arranco": True}


# ── las reglas ───────────────────────────────────────────────────────────────

class Reglas(unittest.TestCase):
    def no(self, o, *palabras, registro=REGISTRO, pendiente=""):
        motivo = efimeros.por_que_no(o, registro, pendiente, AHORA)
        self.assertTrue(motivo, "debía no cerrarse")
        for p in palabras:
            self.assertIn(p, motivo)

    def test_el_que_termino_y_esta_quieto_se_cierra(self):
        self.assertEqual(efimeros.por_que_no(terminado(), REGISTRO, "", AHORA), "")

    def test_solo_el_efimero(self):
        self.no(terminado(), "no es efímero", registro=None)
        dejo = {**REGISTRO, "deja": {"cuando": "2027-01-15T09:03:00", "porque": "la persona le escribió"}}
        self.no(terminado(), "dejó de ser efímero", "la persona le escribió", "09:03", registro=dejo)

    def test_terminar_es_termino_y_un_rato_quieto(self):
        self.no(terminado(atencion=Atencion.TRABAJANDO), "trabajando")
        self.no(terminado(atencion=Atencion.ESPERA), "te espera", "preguntó")
        self.no(terminado(atencion=Atencion.NINGUNA), "no ha terminado")
        hace = datetime.fromtimestamp(AHORA - 30)
        self.no(terminado(atencion_desde=hace), "quieto hace 30 s", "2 min")
        # mirarlo también lo atrasa: su último foco cuenta como señal de vida
        self.no(terminado(visto=hace), "quieto hace 30 s")
        self.no(terminado(escrito_en=AHORA - 60), "quieto hace 60 s")

    def test_lo_que_se_mira_no_se_cierra(self):
        self.no(terminado(vista="una terminal enganchada (telar)"), "a la vista", "enganchada")

    def test_lo_que_no_es_de_aqui_o_no_se_puede_retomar(self):
        self.no(terminado(remoto="servidor"), "otra máquina")
        self.no(terminado(archivado=True), "archivado")
        self.no(terminado(dormido=True), "duerme")
        self.no(terminado(paneles=2), "2 paneles")
        self.no(terminado(agente=None), "agente")
        self.no(terminado(conversacion=""), "retomar")

    def test_lo_que_corre_o_espera_en_su_pantalla(self):
        self.no(terminado(hijos=["zsh"]), "segundo plano", "zsh")
        # caffeinate no: Claude Code lo deja un rato después de terminar
        self.assertEqual(efimeros.por_que_no(terminado(hijos=["caffeinate"]), REGISTRO, "", AHORA), "")
        self.no(terminado(pantalla=dormir.leer_pantalla(ESCRITO)), "sin enviar")
        self.no(terminado(pantalla=None), "pantalla")
        self.no(terminado(programado="un cron de la sesión (CronCreate) sin borrar"), "cron")
        self.no(terminado(rotando=True), "rotando")

    def test_lo_pendiente(self):
        self.no(terminado(), "2 mensaje(s)", pendiente="2 mensaje(s) en su casilla")
        self.no(terminado(), "pendiente", pendiente=None)


# ── quién deja de ser efímero ────────────────────────────────────────────────

class Prompt(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = Path(tempfile.mkdtemp(prefix="telar-efimeros-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.config = config_de(self.tmp)
        self.est = mod_estado.abrir(self.config)

    def registro(self, hilo="Faro"):
        return efimeros.todos(self.est).get(hilo)

    def test_el_primero_es_el_encargo_y_el_siguiente_la_persona(self):
        efimeros.anotar(self.est, "Faro", por="periódico correo", con_encargo=True)
        self.assertEqual(efimeros.al_prompt(self.config, "Faro", "/correo"), "arrancó")
        self.assertTrue(efimeros.es(self.registro()))
        # lo que manda otro hilo (o el nodo, con lo de su casilla) no es la persona
        self.assertEqual(efimeros.al_prompt(self.config, "Faro", "↯ mensaje nuevo · 1 de Telar"), "")
        self.assertEqual(efimeros.al_prompt(self.config, "Faro", "   "), "")
        self.assertTrue(efimeros.es(self.registro()))
        self.assertEqual(efimeros.al_prompt(self.config, "Faro", "y lo de ayer?"), "dejó de ser efímero")
        r = self.registro()
        self.assertFalse(efimeros.es(r))
        self.assertEqual(r["deja"]["porque"], "la persona le escribió")
        self.assertIsNone(efimeros.json_efimero(r))
        self.assertEqual(efimeros.al_prompt(self.config, "Faro", "otra"), "")

    def test_lo_que_claude_code_manda_solo_no_es_la_persona(self):
        efimeros.anotar(self.est, "Faro", por="a mano")
        for prompt in ("<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n</task-notification>",
                       "Another Claude session sent a message:\n<agent-message from=\"a1\">listo</agent-message>",
                       "<agent-message from=\"a1\">listo</agent-message>",
                       "<cross-session-message from=\"x\">hola</cross-session-message>"):
            self.assertEqual(efimeros.al_prompt(self.config, "Faro", prompt), "", prompt)
            self.assertTrue(efimeros.es(self.registro()), prompt)
        self.assertEqual(efimeros.al_prompt(self.config, "Faro", "qué es <task-notification>?"), "dejó de ser efímero")

    def test_un_cron_o_un_loop_que_suena_no_es_la_persona(self):
        from telar.ordenes import agente as orden_agente

        archivo = self.tmp / "s1.jsonl"
        archivo.write_text("".join(json.dumps(
            {"type": "assistant", "timestamp": "2027-01-15T12:00:00Z", "message": {"content": [
                {"type": "tool_use", "name": nombre, "input": {"prompt": prompt}}]}}) + "\n"
            for nombre, prompt in (("CronCreate", "mira el faro"), ("ScheduleWakeup", "/loop mira la lámpara"))),
            encoding="utf-8")
        efimeros.anotar(self.est, "Faro", por="a mano")
        ctx = SimpleNamespace(config=self.config)
        for prompt, sigue in (("mira el faro", True), ("/loop mira la lámpara", True), ("mira el muelle", False)):
            carga = json.dumps({"hook_event_name": "UserPromptSubmit", "prompt": prompt, "transcript_path": str(archivo)})
            with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}), mock.patch("sys.stdin", io.StringIO(carga)), \
                    mock.patch("sys.stdout", new_callable=io.StringIO):
                orden_agente._casilla(ctx)
            self.assertEqual(efimeros.es(self.registro()), sigue, prompt)

    def test_el_aviso_es_el_de_la_casilla(self):
        self.assertEqual(efimeros._AVISO, casilla.AVISO)

    def test_sin_encargo_el_primero_ya_es_la_persona(self):
        efimeros.anotar(self.est, "Faro", por="a mano")
        self.assertEqual(efimeros.al_prompt(self.config, "Faro", "hola"), "dejó de ser efímero")

    def test_el_que_no_es_efimero_no_cambia(self):
        self.assertEqual(efimeros.al_prompt(self.config, "Faro", "hola"), "")
        self.assertEqual(efimeros.todos(self.est), {})

    def test_el_gancho_de_la_casilla_lo_anota(self):
        from telar.ordenes import agente as orden_agente

        efimeros.anotar(self.est, "Faro", por="Telar", con_encargo=True)
        ctx = SimpleNamespace(config=self.config)
        for prompt in ("Eres un hilo hijo de «Telar»…", "sigue, pero sin tocar main"):
            carga = json.dumps({"hook_event_name": "UserPromptSubmit", "prompt": prompt})
            with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}), mock.patch("sys.stdin", io.StringIO(carga)), \
                    mock.patch("sys.stdout", new_callable=io.StringIO):
                orden_agente._casilla(ctx)
        self.assertEqual(self.registro()["deja"]["porque"], "la persona le escribió")

    def test_lo_que_la_persona_le_manda_desde_otra_maquina_llega_a_su_casilla(self):
        efimeros.anotar(self.est, "Faro", por="tarea T45", con_encargo=True)
        casilla.dejar(self.config, "Faro", {"id": "m1", "texto": "hola", "de": "Telar"})
        self.assertTrue(efimeros.es(self.registro()), "un mensaje de otro hilo no es la persona")
        casilla.dejar(self.config, "Faro", {"id": "m2", "texto": "hola", "de": "el dashboard", "tipo": "persona"})
        self.assertEqual(self.registro()["deja"]["porque"], "la persona le escribió")

    def test_renombrar_y_olvidar_lo_llevan(self):
        efimeros.anotar(self.est, "Faro", por="a mano")
        self.est.renombrar("Faro", "Faro 2")
        self.assertIn("Faro 2", efimeros.todos(self.est))
        self.est.olvidar("Faro 2")
        self.assertEqual(efimeros.todos(self.est), {})


# ── si termina pidiéndole algo a la persona ──────────────────────────────────

class PideAlgo(unittest.TestCase):
    def test_lo_que_pide(self):
        for texto in ("Lo dejé listo.\n\n¿Lo mando?", "Hay dos panaderías abiertas. Si me dices «sí», encargo en la primera.",
                      "¿Cuál prefieres?\n\n- la primera\n- la segunda\n\nLas dos abren a las ocho.",
                      "Falta la dirección: respóndeme con ella y sigo.", "**¿La cierro?**"):
            self.assertTrue(efimeros.pide_algo(texto), texto)

    def test_lo_que_no(self):
        for texto in ("", "Revisé el correo: nada nuevo.", "Cerré la tarea y la anoté en su historia.",
                      "Dejé este borrador:\n\n> Hola, ¿puedes venir el martes?\n\nEstá sin enviar.",
                      "Lo busqué con `https://ejemplo.com/?q=pan` y https://ejemplo.com/?q=pan y no está.",
                      "Quedó así:\n\n```\n¿seguro? [s/n]\n```",
                      "¿Qué cambió? Tres archivos.\n\nEl primero, el índice.\n\nEl segundo, la portada.\n\nEl tercero, el pie."):
            self.assertFalse(efimeros.pide_algo(texto), texto)


# ── lo que queda pendiente ───────────────────────────────────────────────────

class Pendiente(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = Path(tempfile.mkdtemp(prefix="telar-efimeros-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.config = config_de(self.tmp)
        self.est = mod_estado.abrir(self.config)
        efimeros.anotar(self.est, "Faro", por="a mano")
        self.reg = efimeros.todos(self.est)["Faro"]

    def falta(self):
        return efimeros.pendiente(self.config, self.est, "Faro", self.reg)

    def test_nada(self):
        self.assertEqual(self.falta(), "")

    def test_mensajes_en_su_casilla(self):
        casilla.dejar(self.config, "Faro", {"id": "m1", "texto": "hola", "de": "Telar", "modo": "aviso"})
        self.assertIn("1 mensaje(s) en su casilla", self.falta())

    def test_un_encargo_recibido_sin_cerrar(self):
        mod_encargo._escribir(mod_encargo._ruta(self.config, "objetos", "e-0000abcd"),
                              {"id": "e-0000abcd", "para": "Faro", "estado": "corriendo", "texto": "x", "creado": "1"})
        self.assertIn("encargo:e-0000abcd", self.falta())

    def test_un_encargo_que_mando_sin_respuesta(self):
        mod_encargo.anotar_enviado(self.config, "e-1111abcd", para="Molino", texto="x", de="Faro")
        self.assertIn("1 encargo(s) que mandó", self.falta())
        # la respuesta llegó a su casilla y se le entregó: ya no
        d = casilla.carpeta(self.config, "Faro") / "entregados"
        d.mkdir(parents=True)
        (d / "m9.json").write_text(json.dumps({"id": "m9", "texto": "«Molino» terminó `encargo:e-1111abcd` (hecho)."}))
        self.assertEqual(self.falta(), "")

    def test_lo_que_mando_antes_de_ser_efimero_no_cuenta(self):
        mod_encargo.anotar_enviado(self.config, "e-2222abcd", para="Molino", texto="x", de="Faro")
        nota = mod_encargo._ruta(self.config, "enviados", "e-2222abcd")
        datos = json.loads(nota.read_text())
        nota.write_text(json.dumps({**datos, "creado": "2020-01-01T00:00:00"}))
        self.assertEqual(self.falta(), "")

    def test_notas(self):
        n = self.est.crear_nota("Faro", "pregúntale por el informe")
        self.assertIn("1 nota(s) de la persona sin mandar", self.falta())
        self.est.quitar_nota("Faro", n["id"])
        self.est.crear_nota("Faro", "dejé el resumen en informe.md", autor="Faro")
        self.assertIn("sin ver", self.falta())
        self.est.ver_notas("Faro")
        self.assertEqual(self.falta(), "")


# ── cómo se declara ──────────────────────────────────────────────────────────

class Declarar(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = Path(tempfile.mkdtemp(prefix="telar-efimeros-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def test_en_periodicos_toml(self):
        ruta = self.tmp / "periodicos.toml"
        ruta.write_text('[correo]\ncuando = "0 9 * * *"\nmensaje = "/correo"\nefimero = true\n')
        a = periodicos.leer(ruta)
        self.assertTrue(a.procesos[0].efimero)
        periodicos.escribir(ruta, a)
        self.assertIn("efimero = true", ruta.read_text())
        self.assertTrue(periodicos.leer(ruta).procesos[0].efimero)
        # cambiarlo a un comando deja de abrir hilos, y con eso de ser efímero
        self.assertFalse(periodicos.cambiar(a, "correo", comando="ls").efimero)
        for malo, dice in (('mensaje = "/correo"\nefimero = "si"', "true o false"),
                           ('comando = "ls"\nefimero = true', "abren un hilo nuevo"),
                           ('mensaje = "/correo"\nagente = "secretaria"\nefimero = true', "abren un hilo nuevo")):
            ruta.write_text(f'[x]\ncuando = "0 9 * * *"\n{malo}\n')
            with self.assertRaises(periodicos.ErrorDePeriodicos) as e:
                periodicos.leer(ruta)
            self.assertIn(dice, str(e.exception))

    def test_de_fabrica_es_efimero_el_que_abre_un_hilo(self):
        ruta = self.tmp / "periodicos.toml"
        cron = 'cuando = "0 9 * * *"\n'
        ruta.write_text(f'[calla]\n{cron}mensaje = "/x"\n\n[si]\n{cron}mensaje = "/x"\nefimero = true\n\n'
                        f'[no]\n{cron}mensaje = "/x"\nefimero = false\n\n[orden]\n{cron}comando = "ls"\n\n'
                        f'[encarga]\n{cron}mensaje = "/x"\nagente = "secretaria"\n')
        a = periodicos.leer(ruta)
        espera = {"calla": True, "si": True, "no": False, "orden": False, "encarga": False}
        self.assertEqual({p.nombre: p.se_cierra for p in a.procesos}, espera)
        # lo que se dijo queda escrito, y lo que no, tampoco: guardar otro proceso no lo decide por la persona
        periodicos.escribir(ruta, a)
        self.assertEqual({p.nombre: p.efimero for p in periodicos.leer(ruta).procesos},
                         {"calla": None, "si": True, "no": False, "orden": None, "encarga": None})
        ctx = SimpleNamespace(config=config_de(self.tmp))
        self.assertEqual({p["nombre"]: p["efimero"] for p in periodicos.resumen(ctx, a)}, espera)
        # de encargar a un agente a abrir un hilo, y de vuelta
        self.assertTrue(periodicos.cambiar(a, "encarga", agente="").se_cierra)
        self.assertFalse(periodicos.cambiar(a, "si", agente="secretaria").se_cierra)
        for cuerpo, vale in (({"mensaje": "/x"}, True), ({"mensaje": "/x", "efimero": False}, False), ({"comando": "ls"}, False)):
            self.assertEqual(disparadores.uno("x", {"cuando": "0 9 * * *", **cuerpo}).proceso().se_cierra, vale)

    def test_el_periodico_que_dice_que_no_queda_abierto(self):
        config = config_de(self.tmp)
        ctx, ahora = SimpleNamespace(config=config), datetime(2027, 1, 15, 9, 0)
        for efimero, anotado in ((None, True), (False, False)):
            p = periodicos.Proceso(nombre="correo", cuando="0 9 * * *", mensaje="/correo", hilo=f"✉ {efimero}", efimero=efimero)
            with mock.patch("telar.movil.hilos", return_value=[]), mock.patch("telar.movil.crear"), \
                    mock.patch("telar.encargos.liberar"), mock.patch("telar.agente.lanzar.anotar"):
                codigo, dice, nombre = periodicos._abrir_hilo(ctx, p, self.tmp, ahora)
            self.assertEqual((codigo, "efímero" in dice), (0, anotado), dice)
            self.assertEqual(nombre in efimeros.todos(mod_estado.abrir(config)), anotado)

    def test_en_los_disparadores_de_reloj_y_de_cambio(self):
        from telar.config import ErrorDeConfig

        d = disparadores.uno("correo", {"cuando": "0 9 * * *", "mensaje": "/correo", "efimero": True})
        self.assertTrue(d.efimero and d.proceso().efimero)
        self.assertTrue(disparadores.uno("t", {"al": "cambio:tareas", "mensaje": "/tablero", "efimero": True}).efimero)
        for cuerpo, dice in (({"tecla": "m", "mensaje": "/correo", "efimero": True}, "no va con tecla"),
                             ({"cuando": "0 9 * * *", "comando": "ls", "efimero": True}, "abren un hilo nuevo"),
                             ({"cuando": "0 9 * * *", "mensaje": "/x", "efimero": "si"}, "true o false")):
            with self.assertRaises(ErrorDeConfig) as e:
                disparadores.uno("x", cuerpo)
            self.assertIn(dice, str(e.exception))

    def test_el_periodico_lo_anota_antes_de_abrir_su_ventana(self):
        config = config_de(self.tmp)
        est = mod_estado.abrir(config)
        p = periodicos.Proceso(nombre="correo", cuando="0 9 * * *", mensaje="/correo", hilo="✉ correo", efimero=True)
        visto = {}

        def crear(nombre, carpeta, comando, sesion):
            visto["anotado"] = efimeros.todos(est).get(nombre)
            return SimpleNamespace(nombre=nombre)

        ctx = SimpleNamespace(config=config)
        ahora = datetime(2027, 1, 15, 9, 0)
        with mock.patch("telar.movil.hilos", return_value=[]), mock.patch("telar.movil.crear", side_effect=crear), \
                mock.patch("telar.encargos.liberar"), mock.patch("telar.agente.lanzar.anotar"):
            codigo, dice, nombre = periodicos._abrir_hilo(ctx, p, self.tmp, ahora)
        self.assertEqual(codigo, 0, dice)
        self.assertIn("efímero", dice)
        self.assertEqual(visto["anotado"]["por"], "periódico correo")
        self.assertFalse(visto["anotado"]["arranco"])  # su primer prompt es el mensaje del periódico
        # si no se pudo abrir, no queda anotado
        with mock.patch("telar.movil.hilos", return_value=[]), mock.patch("telar.movil.crear", side_effect=RuntimeError("no")), \
                mock.patch("telar.encargos.liberar"):
            codigo, _, _ = periodicos._abrir_hilo(ctx, p, self.tmp, ahora + timedelta(hours=1))
        self.assertEqual(codigo, 1)
        self.assertNotIn("✉ correo 01/15 10:00", efimeros.todos(est))


# ── cerrarlo, con un multiplexor falso ───────────────────────────────────────

class FalsoMux:
    def __init__(self, nombres):
        self.ventanas = {f"@{i}": n for i, n in enumerate(nombres, 1)}
        self.pantallas = {f"%{i}": QUIETA for i in range(1, len(nombres) + 1)}
        self.cerrados = []

    def hilos(self):
        return [Hilo(id=v, nombre=n) for v, n in self.ventanas.items()]

    def panes(self, tab=None):
        return [SimpleNamespace(id=f"%{v[1:]}", tab=v, pid=100 * int(v[1:]), flotante=False, terminado=False)
                for v in self.ventanas if tab in (None, v)]

    def capturar_pane_con_escapes(self, panel, lineas=60):
        return self.pantallas.get(panel, "")

    def cerrar(self, ventana):
        self.cerrados.append(ventana)
        self.ventanas.pop(ventana)


class ConMux(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = Path(tempfile.mkdtemp(prefix="telar-efimeros-mux-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        claude = self.tmp / "claude-config"
        entorno = mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": str(claude)})
        entorno.start()
        self.addCleanup(entorno.stop)
        dormir._LEIDAS.clear()
        self.config = config_de(self.tmp)
        self.est = mod_estado.abrir(self.config)
        self.mux = FalsoMux(["Faro", "Molino"])
        self.tabla = {}
        hace = datetime.now() - timedelta(minutes=10)
        for i, (nombre, sid) in enumerate([("Faro", "s-faro"), ("Molino", "s-molino")], 1):
            self.est.anotar_sesion(nombre, sid, panel=f"%{i}")
            self.est.anotar_atencion(nombre, Atencion.TERMINO, hace)
            archivo = claude / "projects" / "p" / f"{sid}.jsonl"
            archivo.parent.mkdir(parents=True, exist_ok=True)
            archivo.write_text('{"type":"user","message":{"content":"hola"}}\n')
            os.utime(archivo, (time.time() - 600, time.time() - 600))
            self.tabla[100 * i] = dormir.Proceso(100 * i, 1, time.time() - 600, ("sh", "-c", "claude …"))
            self.tabla[100 * i + 1] = dormir.Proceso(100 * i + 1, 100 * i, time.time() - 600, ("claude", "--resume", sid))
        efimeros.anotar(self.est, "Faro", por="Telar")
        self.est.colgar("Faro", "Telar")

    def telar(self):
        hilos = [Hilo(id=v, nombre=n, archivado=n in self.est.archivados()) for v, n in self.mux.ventanas.items()]
        return SimpleNamespace(mux=self.mux, estado=self.est, hilos=hilos, vivo=lambda h: True, ciego="",
                               por_nombre=lambda n: next((h for h in hilos if h.nombre == n), None))

    def test_se_cierra_queda_archivado_y_no_avisa_a_nadie(self):
        with mock.patch("telar.ordenes.mensaje.enviar") as enviar:
            cambios = dormir.mirar(self.config, self.telar(), tabla=self.tabla, vistos={})
        self.assertEqual(len(cambios), 1, cambios)
        self.assertIn("«Faro» era efímero y terminó", cambios[0])
        self.assertEqual(self.mux.cerrados, ["@1"])
        self.assertIn("Faro", self.est.archivados())
        self.assertTrue(efimeros.todos(self.est)["Faro"]["cerrado"])
        enviar.assert_not_called()
        # Molino no es efímero: el mismo rato quieto no lo cierra (dormirlo es cosa de `dormir_tras`)
        self.assertNotIn("Molino", self.est.archivados())
        # el archivo dice que se cerró solo, y cuándo
        from telar.ordenes import _comun

        tel = SimpleNamespace(efimeros=efimeros.todos(self.est))
        hilo = Hilo(id="Faro", nombre="Faro", archivado=True)
        self.assertEqual(_comun._efimero(tel, hilo)["cerrado"], efimeros.todos(self.est)["Faro"]["cerrado"])
        self.assertEqual(_comun._efimero(tel, Hilo(id="@1", nombre="Faro"))["cerrado"], "")  # retomado: abierto

    def test_con_dormir_tras_cero_igual_se_cierra(self):
        self.config = config_de(self.tmp, tras=0)
        self.assertEqual(len(dormir.mirar(self.config, self.telar(), tabla=self.tabla, vistos={})), 1)

    def test_lo_que_se_mira_o_tiene_pendiente_no(self):
        self.assertEqual(dormir.mirar(self.config, self.telar(), tabla=self.tabla, vistos={"Faro": "abierto en la página"}), [])
        casilla.dejar(self.config, "Faro", {"id": "m1", "texto": "hola", "de": "Telar", "modo": "aviso"})
        self.assertEqual(dormir.mirar(self.config, self.telar(), tabla=self.tabla, vistos={}), [])
        self.assertEqual(self.mux.cerrados, [])
        r = efimeros.explicar(self.config, self.telar(), observaciones=dormir.observar(
            self.config, self.telar(), tabla=self.tabla, vistos={}, completo=True))
        self.assertEqual(r["Faro"], {"cerraria": False, "motivo": "1 mensaje(s) en su casilla"})
        self.assertNotIn("Molino", r)

    def con_respuesta(self, texto: str, por: str = "tarea T45") -> None:
        """«Faro», que abrió `por`, terminó con esta respuesta, en una conversación con un id de verdad."""
        self.est.colgar("Faro", "")
        efimeros.anotar(self.est, "Faro", por=por)
        sid = "0000aaaa-faro"
        self.est.anotar_sesion("Faro", sid, panel="%1")
        self.est.anotar_atencion("Faro", Atencion.TERMINO, datetime.now() - timedelta(minutes=10))
        archivo = self.tmp / "claude-config" / "projects" / "p" / f"{sid}.jsonl"
        archivo.write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in (
            {"type": "user", "message": {"content": "¿alcanza para dos?"}},
            {"type": "assistant", "message": {"content": [{"type": "text", "text": texto}]}})), encoding="utf-8")
        os.utime(archivo, (time.time() - 600, time.time() - 600))
        self.tabla[101] = dormir.Proceso(101, 100, time.time() - 600, ("claude", "--resume", sid))

    def test_el_que_termina_pidiendole_algo_a_la_persona_se_queda_y_la_lista_lo_muestra(self):
        from telar import bandeja

        self.con_respuesta("Alcanza para uno.\n\nSi me dices «sí», encargo otro.")
        explica = lambda: efimeros.explicar(self.config, self.telar(), observaciones=dormir.observar(  # noqa: E731
            self.config, self.telar(), tabla=self.tabla, vistos={}, completo=True))["Faro"]
        self.assertEqual(explica(), {"cerraria": False, "motivo": efimeros.PIDIO})
        self.assertTrue(efimeros.es(efimeros.todos(self.est)["Faro"]), "explicarlo no cambia nada")
        cambios = efimeros.mirar(self.config, self.telar(), tabla=self.tabla, vistos={})
        self.assertEqual(cambios, [f"«Faro» ya no es efímero: {efimeros.PIDIO}. Se queda abierto"])
        self.assertEqual((self.mux.cerrados, "Faro" in self.est.archivados()), ([], False))
        registro = efimeros.todos(self.est)["Faro"]
        self.assertEqual(registro["deja"]["porque"], efimeros.PIDIO)
        # terminó y ella no lo ha visto: ahora sí espera
        fila = {"nombre": "Faro", "atencion": "termino", "sin_ver": True, "vivo": True}
        self.assertEqual(bandeja.de_uno({**fila, "efimero": efimeros.json_efimero(registro)})["por"], ["respuesta"])
        self.assertEqual(efimeros.mirar(self.config, self.telar(), tabla=self.tabla, vistos={}), [], "una sola vez")

    def test_el_que_no_le_pide_nada_se_cierra(self):
        self.con_respuesta("Alcanza para dos.")
        self.assertEqual(len(efimeros.mirar(self.config, self.telar(), tabla=self.tabla, vistos={})), 1)
        self.assertEqual(self.mux.cerrados, ["@1"])

    def test_solo_el_de_una_tarea_el_de_un_periodico_o_un_hijo_se_cierra_igual(self):
        for por in ("periódico ronda", "Telar"):
            with self.subTest(por):
                self.mux.ventanas["@1"] = "Faro"
                self.mux.cerrados.clear()
                self.est.desarchivar("Faro")
                self.con_respuesta("¿Qué quedó sin mirar hoy?", por=por)
                cambios = efimeros.mirar(self.config, self.telar(), tabla=self.tabla, vistos={})
                self.assertEqual((len(cambios), self.mux.cerrados), (1, ["@1"]), cambios)
                self.assertIn("Faro", self.est.archivados())

    def test_su_contexto_le_dice_donde_dejar_lo_que_necesite(self):
        from telar.ordenes import agente as orden_agente

        self.assertEqual(orden_agente._como_efimero(self.est, "Faro"), [], "el de un hijo lo lee su padre")
        self.est.colgar("Faro", "")
        self.assertIn("telar decisiones nueva", orden_agente._como_efimero(self.est, "Faro")[0])
        self.assertEqual(orden_agente._como_efimero(self.est, "Molino"), [])

    def test_telar_hilo_efimero_y_no(self):
        from telar.ordenes import hilo as orden_hilo

        with mock.patch("sys.stdout", new_callable=io.StringIO) as salida:
            self.assertEqual(orden_hilo._efimero(self.est, SimpleNamespace(nombre="Molino"), ""), 0)
            self.assertTrue(efimeros.es(efimeros.todos(self.est)["Molino"]))
            self.assertEqual(orden_hilo._efimero(self.est, SimpleNamespace(nombre="Molino"), "no"), 0)
        self.assertIn("ya no es efímero", salida.getvalue())
        self.assertFalse(efimeros.es(efimeros.todos(self.est)["Molino"]))
        with mock.patch("sys.stderr", new_callable=io.StringIO):
            self.assertNotEqual(orden_hilo._efimero(self.est, SimpleNamespace(nombre="Molino"), "quizás"), 0)


# ── en un tmux de verdad ──────────────────────────────────────────────────────

#: el agente de mentira: dice con qué lo abrieron y dibuja la caja quieta de Claude Code
AGENTE = """#!/bin/sh
echo "agente: $*"
printf '%s\\n' "────────────────────────────────────────" "❯ " "────────────────────────────────────────" "  faro   ctx 1%"
while :; do read x || sleep 1; done
"""


@unittest.skipUnless(shutil.which("tmux"), "sin tmux instalado")
class EnTmuxDeVerdad(Prueba):
    """Cuatro efímeros abiertos como los abre `telar hilo hijo --efimero` (su encargo de primer prompt), en un tmux
    propio, con un estado de juguete y el agente de mentira: el que terminó se cierra y queda archivado; el que
    preguntó, el que la persona siguió y el que se está mirando, no."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="telar-efimeros-tmux-"))
        cls.entorno = {k: os.environ.get(k) for k in ("TMUX_TMPDIR", "TMUX", "PATH", "CLAUDE_CONFIG_DIR", "TELAR_ESTADO")}
        os.environ["TMUX_TMPDIR"] = str(cls.tmp / "tmux")
        (cls.tmp / "tmux").mkdir()
        os.environ.pop("TMUX", None)
        cls.claude_config = cls.tmp / "claude-config"
        os.environ["CLAUDE_CONFIG_DIR"] = str(cls.claude_config)
        cls.agente = cls.tmp / "claude"
        cls.agente.write_text(AGENTE)
        cls.agente.chmod(0o755)
        cls.ruta_config = cls.tmp / "config.toml"
        cls.ruta_config.write_text(
            f'multiplexor = "tmux"\nsesion = "telar-pruebas-efimeros"\nraiz = "{cls.tmp}"\nestado = "{cls.tmp / "estado"}"\n'
            f'[agente]\nnombre = "claude-code"\ncarpeta = "{cls.tmp}"\n[hilos]\ndormir_tras = "30m"\n')

    @classmethod
    def tearDownClass(cls):
        comun.matar_tmux(cls.tmp / "tmux")
        for k, v in cls.entorno.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def setUp(self):
        super().setUp()
        os.environ["TELAR_CONFIG"] = str(self.ruta_config)
        os.environ["TELAR_CLAUDE"] = str(self.agente)
        from telar.mux.tmux import Tmux

        self.config = mod_config.cargar(self.ruta_config)
        self.mux = Tmux(self.config)
        if not self.mux.viva():
            self.mux.tejer()
        self.est = mod_estado.abrir(self.config)
        dormir._LEIDAS.clear()

    def tel(self):
        from telar.ordenes import _comun

        return _comun.tejer(SimpleNamespace(config=self.config, perfil=None), con_ficha=False)

    def esperar(self, nombre: str, texto: str, plazo: float = 15) -> None:
        fin, visto = time.time() + plazo, ""
        while time.time() < fin:
            try:
                ventana = next(h.id for h in self.mux.hilos() if h.nombre == nombre)
                visto = self.mux.capturar_pane(str(self.mux.panes(ventana)[0].id), 40) or ""
            except (StopIteration, IndexError, Exception):  # noqa: BLE001 - se está abriendo
                visto = ""
            if texto in visto:
                return
            time.sleep(0.1)
        self.fail(f"«{texto}» no apareció en «{nombre}»:\n{visto}")

    def hijo(self, nombre: str) -> None:
        """Lo abre `telar hilo hijo «nombre» --efimero --texto …` desde «Padre», y le corre su turno: el gancho ve su
        primer prompt (el encargo) y su agente termina."""
        from telar.ordenes import hilo as orden_hilo

        padre = Hilo(id="Padre", nombre="Padre")
        o = SimpleNamespace(valor=nombre, texto="revisa el correo", carpeta="", rama="", esfuerzo="", efimero=True,
                            json=True)
        ctx = SimpleNamespace(config=self.config, perfil=None)
        with mock.patch("sys.stdout", new_callable=io.StringIO) as salida:
            self.assertEqual(orden_hilo._hijo(ctx, self.tel(), padre, o), 0, salida.getvalue())
        self.assertTrue(json.loads(salida.getvalue())["efimero"])
        self.esperar(nombre, "agente:")
        sid = (self.est.sesiones().get(nombre) or ("",))[0]
        self.assertTrue(sid)
        archivo = self.claude_config / "projects" / "p" / f"{sid}.jsonl"
        archivo.parent.mkdir(parents=True, exist_ok=True)
        archivo.write_text('{"type":"user","message":{"content":"revisa el correo"}}\n')
        os.utime(archivo, (time.time() - 600, time.time() - 600))
        self.prompt(nombre, "Eres un hilo hijo de «Padre», que te encarga esto…")
        self.est.anotar_atencion(nombre, Atencion.TERMINO, datetime.now() - timedelta(minutes=10))

    def prompt(self, nombre: str, texto: str) -> None:
        """Lo que corre el gancho de la casilla cuando llega un prompt a su agente."""
        from telar.ordenes import agente as orden_agente

        carga = json.dumps({"hook_event_name": "UserPromptSubmit", "prompt": texto})
        with mock.patch.dict(os.environ, {"TELAR_HILO": nombre}), mock.patch("sys.stdin", io.StringIO(carga)), \
                mock.patch("sys.stdout", new_callable=io.StringIO):
            orden_agente._casilla(SimpleNamespace(config=self.config, perfil=None))

    def test_el_que_termino_se_cierra_y_los_otros_no(self):
        for nombre in ("Termina", "Pregunta", "Conversa", "Mirado"):
            self.hijo(nombre)
        # «Pregunta» le preguntó algo a la persona; a «Conversa» la persona le escribió (un prompt suyo, no el encargo)
        self.est.anotar_atencion("Pregunta", Atencion.ESPERA, datetime.now() - timedelta(minutes=10))
        self.prompt("Conversa", "y lo de ayer, ¿también?")
        self.est.anotar_atencion("Conversa", Atencion.TERMINO, datetime.now() - timedelta(minutes=10))
        # a «Mirado» lo mira una terminal: un cliente de tmux enganchado a su ventana
        mirado = next(h.id for h in self.mux.hilos() if h.nombre == "Mirado")
        sin_tmux = {k: v for k, v in os.environ.items() if k != "TMUX"}
        cliente = subprocess.Popen(["tmux", "-C", "attach-session", "-t", f"{self.config.sesion}:{mirado}"],
                                   stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=sin_tmux)
        self.addCleanup(cliente.kill)
        fin = time.time() + 10
        while time.time() < fin and "Mirado" not in dormir.a_la_vista(self.config, self.tel(), lo_de_paginas=[], fotos=[]):
            time.sleep(0.1)
        ahora = time.time() + 300  # sus agentes arrancaron recién: cinco minutos más de reloj

        # `telar hilo dormir --seco` dice de cada uno por qué
        explicado = efimeros.explicar(self.config, self.tel(), ahora)
        self.assertEqual(explicado["Termina"], {"cerraria": True, "motivo": ""}, explicado)
        self.assertIn("te espera", explicado["Pregunta"]["motivo"])
        self.assertIn("la persona le escribió", explicado["Conversa"]["motivo"])
        self.assertIn("a la vista", explicado["Mirado"]["motivo"])

        with mock.patch("telar.ordenes.mensaje.enviar") as enviar:
            cambios = dormir.mirar(self.config, self.tel(), ahora)
        enviar.assert_not_called()
        self.assertEqual([c for c in cambios if "efímero" in c and "se cerró" in c],
                         [c for c in cambios if c.startswith("«Termina» era efímero")], cambios)
        self.assertEqual(len([c for c in cambios if "se cerró y quedó archivado" in c]), 1, cambios)
        vivos = {h.nombre for h in self.mux.hilos()}
        self.assertNotIn("Termina", vivos)
        self.assertTrue({"Pregunta", "Conversa", "Mirado"} <= vivos, vivos)
        self.assertIn("Termina", self.est.archivados())
        # su conversación se retoma desde el archivo, y el JSON dice que se cerró solo
        from telar.ordenes import _comun

        tel = self.tel()
        termina = tel.por_nombre("Termina")
        self.assertIsNotNone(termina)
        j = _comun.json_hilo(termina, tel, con_ficha=False)
        self.assertTrue(j["archivado"])
        self.assertTrue(j["sesiones"])
        self.assertTrue(j["efimero"]["cerrado"])
        self.assertEqual(j["efimero"]["por"], "Padre")
        self.assertIsNone(_comun.json_hilo(tel.por_nombre("Conversa"), tel, con_ficha=False)["efimero"])

        # el que se miraba: cuando lo dejan, se cierra
        cliente.kill()
        cliente.wait(5)
        fin = time.time() + 10
        while time.time() < fin and "Mirado" in dormir.a_la_vista(self.config, self.tel(), lo_de_paginas=[], fotos=[]):
            time.sleep(0.1)
        cambios = dormir.mirar(self.config, self.tel(), ahora)
        self.assertTrue(any(c.startswith("«Mirado» era efímero") for c in cambios), cambios)
        self.assertNotIn("Mirado", {h.nombre for h in self.mux.hilos()})


if __name__ == "__main__":
    unittest.main()
