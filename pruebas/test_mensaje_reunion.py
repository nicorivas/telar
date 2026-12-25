"""`telar mensaje reunion:"<título>"`: de qué proyecto es una reunión y a quién le llega lo que se le manda, contra un
calendario, unos proyectos y unos hilos de juguete. Deduce lo mismo que `telar reunion` (el alias) y que la página, porque
es el mismo servicio (telar.servicios.reuniones)."""

from __future__ import annotations

import datetime as dt
import json
import os
import shlex
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402,F401  (pone src/ en el camino)
from test_un_mensaje import Mensajes

from telar import agentes, reuniones as datos
from telar.ordenes import pendiente
from telar.servicios import mandar, reuniones
from telar.servicios.mandar import leer_destino

HOY = dt.date.today()
AYER = HOY - dt.timedelta(days=1)
#: el id del evento de hoy, como lo da el calendario: con su día
GIRO = f"e-giro@{HOY}"


def evento(uid: str, titulo: str, dia: dt.date, hora: str, *mas: str) -> str:
    d, h = dia.strftime("%Y%m%d"), hora.replace(":", "")
    return "\n".join(["BEGIN:VEVENT", f"UID:{uid}", f"DTSTART:{d}T{h}00", f"DTEND:{d}T235900", f"SUMMARY:{titulo}", *mas, "END:VEVENT"])


AGENDA = "\n".join([
    "BEGIN:VCALENDAR",
    evento("e-giro", "Revisión semanal", HOY, "23:58", "ATTENDEE;CN=Rosa Vidal:mailto:rosa@vidal.example"),
    evento("e-ayer", "Cierre del acta", AYER, "09:30"),
    evento("e-dos-a", "Daily", HOY, "09:00"), evento("e-dos-b", "Daily", HOY, "23:57"),
    "END:VCALENDAR", ""])


class Reuniones(Mensajes):
    """Los proyectos del ejemplo; Rosa Vidal está en el README del faro, y no en otro."""

    def setUp(self):
        super().setUp()
        self.doc.write_text(self.doc.read_text(encoding="utf-8") + "\nCon Rosa Vidal <rosa@vidal.example>.\n", encoding="utf-8")
        self.ics = Path(self.tmp.name) / "agenda.ics"
        self.ics.write_text(AGENDA, encoding="utf-8")
        self.config(f'\n[agente]\nnombre = "claude-code"\n[proveedores.calendario]\ntipo = "ics"\narchivo = "{self.ics}"\n')

    def donde(self, *argv: str) -> dict:
        return self.json_de("mensaje", *argv, "--donde", "--json")

    def con_hilo(self, **mas):
        """El faro tiene su hilo, abierto."""
        h = SimpleNamespace(nombre="faro", ruta=self.raiz / "proyectos/faro", remoto="", archivado=False, sesiones=(), **mas)
        for donde, que, doble in ((pendiente, "_destino", lambda tel, fila: h if fila["ruta"] == "proyectos/faro" else None),):
            p = mock.patch.object(donde, que, side_effect=doble)
            p.start()
            self.addCleanup(p.stop)
        from telar.ordenes import _comun

        p = mock.patch.object(_comun.Telar, "vivo", lambda tel, x: True)
        p.start()
        self.addCleanup(p.stop)

    def con_general(self):
        """Hay un agente que recibe lo sin proyecto."""
        vigia = SimpleNamespace(clave="vigia", nombre="Vigía", en="", publico=False, hilos=(), icono="")
        for donde, que in ((pendiente, "_agente_general"), ):
            p = mock.patch.object(donde, que, return_value=vigia)
            p.start()
            self.addCleanup(p.stop)
        p = mock.patch.object(agentes, "descubrir", return_value=[vigia])
        p.start()
        self.addCleanup(p.stop)


class DeQueProyecto(Reuniones):
    def test_lo_que_falta_sale_del_calendario(self):
        # el título no dice nada: lo dicen los invitados, y la hora también es la del evento
        r = self.donde("reunion:Revisión semanal")
        self.assertEqual((r["proyecto"], r["hora"], r["fecha"], r["evento"], r["como"], r["recordado"], r["aviso"]),
                         ("proyectos/faro", "23:58", HOY.isoformat(), GIRO, "abrir", False, ""))
        self.assertIn("Rosa Vidal aparece en su README", r["candidatos"][0]["motivos"])
        self.assertIn("reunión «Revisión semanal»", r["contexto"])
        self.assertEqual(self.donde("reunion:revision  SEMANAL")["evento"], GIRO)  # sin tildes ni mayúsculas
        self.assertEqual((self.enviado, self.abierto), ([], []))

    def test_dicho_a_mano_no_mira_el_calendario(self):
        with mock.patch.object(reuniones, "_del_calendario", side_effect=AssertionError("no hacía falta")):
            r = self.donde("reunion:Otra cosa", "--hora", "10:00", "--fecha", "2026-10-24", "--asistentes",
                           "Rosa Vidal <rosa@vidal.example>, leo@otra.example")
        self.assertEqual((r["proyecto"], r["hora"], r["fecha"], r["evento"]), ("proyectos/faro", "10:00", "2026-10-24", ""))

    def test_lo_que_no_esta_claro_se_dice_y_no_se_adivina(self):
        r = self.donde("reunion:Charla del faro", "--hora", "10:00")
        self.assertEqual((r["proyecto"], r["como"], r["carpeta"]), ("", "abrir", "proyectos/faro"))
        self.assertEqual([c["ruta"] for c in r["candidatos"]][:1], ["proyectos/faro"])
        self.assertIn("no está en el calendario", r["aviso"])
        codigo, salida, error = self.correr("mensaje", "reunion:Charla del faro", "--donde")
        self.assertEqual(codigo, 0)
        self.assertIn("podría ser de: proyectos/faro («faro» en el título)", salida)
        self.assertIn("no está en el calendario", error)

    def test_un_calendario_que_no_se_lee_no_lo_detiene(self):
        self.ics.unlink()
        r = self.donde("reunion:Revisión semanal")
        self.assertEqual((r["proyecto"], r["hora"]), ("", ""))
        self.assertIn("no se pudo leer", r["aviso"])

    def test_dos_con_el_mismo_titulo(self):
        self.assertIn("hay 2 «Daily»", self.donde("reunion:Daily")["aviso"])
        self.assertEqual(self.donde("reunion:Daily", "--hora", "23:57")["evento"], f"e-dos-b@{HOY}")

    def test_lo_que_se_eligio_se_recuerda_para_la_serie_y_donde_no_lo_guarda(self):
        self.con_hilo()
        sobre = ("--sobre", "proyecto:proyectos/faro")
        self.assertEqual(self.donde("reunion:Daily 7-oct", *sobre)["proyecto"], "proyectos/faro")
        self.assertEqual(self.donde("reunion:Daily 14-oct")["proyecto"], "")
        self.bien("mensaje", "reunion:Daily 7-oct", "va", "--modo", "aviso", *sobre)
        r = self.donde("reunion:Daily 14-oct")
        self.assertEqual((r["proyecto"], r["recordado"]), ("proyectos/faro", True))
        for mal in ("tarea:T1", "proyecto:no/hay"):
            self.assertEqual(self.correr("mensaje", "reunion:Daily", "--donde", "--sobre", mal)[0], 2, mal)

    def test_dice_lo_mismo_que_el_alias(self):
        for titulo, mas in (("Otra cosa", ("--asistentes", "Rosa Vidal <rosa@vidal.example>")),
                            ("Charla del faro", ("--asistentes", "leo@otra.example")), ("Daily", ("--asistentes", "leo@otra.example"))):
            with self.subTest(titulo):
                codigo, salida, error = self.correr("reunion", titulo, "10:00", *mas, "--preguntar", "--donde", "--json")
                self.assertEqual(codigo, 0, error)
                antes, ahora = json.loads(salida), self.donde(f"reunion:{titulo}", "--hora", "10:00", *mas)
                self.assertEqual((antes.get("destino", ""), antes["candidatos"]), (ahora["proyecto"], ahora["candidatos"]))
                # la orden que aconseja es esa misma
                self.assertEqual(self.json_de(*shlex.split(error.split("«")[2].split("»")[0])[1:], "--json"), ahora)

    def test_el_destino(self):
        ctx = SimpleNamespace(config=SimpleNamespace())
        d = leer_destino(ctx, "reunion:Comité @ sala 2, sobre tarea:T1")
        self.assertEqual((d.clase, d.valor), ("reunion", "Comité @ sala 2, sobre tarea:T1"))
        self.assertEqual(leer_destino(ctx, "reunion:Comit%C3%A9%20A").valor, "Comité A")
        for mal in (("reunion:",), ("reunion:Daily", "--hora", "25:00"), ("reunion:Daily", "--hora", "nueve"),
                    ("reunion:Daily", "--fecha", "mañana"), ("faro", "--hora", "10:00"), ("tarea:T1", "--fecha", "2026-10-24")):
            with self.subTest(mal):
                codigo, _, error = self.correr("mensaje", *mal, "--donde")
                self.assertEqual(codigo, 2)
                self.assertNotIn("Traceback", error)


class AQuienLeLlega(Reuniones):
    def test_al_hilo_de_su_proyecto_con_su_modo_y_de_que_reunion_se_trata(self):
        self.con_hilo()
        self.agente()  # a un hilo propio no hace falta la bandera
        r = self.json_de("mensaje", "reunion:Revisión semanal", "lleva el plano", "--modo", "aviso", "--json")
        self.assertEqual((r["destino"], r["como"], r["proyecto"]), ("faro", "en su casilla", "proyectos/faro"))
        (m,) = self.enviado
        self.assertEqual((m["para"], m["modo"]), ("faro", "aviso"))
        self.assertEqual(m["texto"], f"lleva el plano [contexto: reunión «Revisión semanal» · {HOY} 23:58 · "
                                     f"proyecto proyectos/faro · evento {GIRO}]")

    def test_sin_texto_la_prepara_o_hace_su_minuta(self):
        self.con_hilo()
        self.bien("mensaje", "reunion:Revisión semanal", "--modo", "pedido")
        self.assertEqual(self.enviado[-1]["texto"], "/preparar-reunion Revisión semanal (hoy 23:58) · proyecto: proyectos/faro"
                                                    f" · evento: {GIRO}")
        self.bien("mensaje", "reunion:Cierre del acta", "--fecha", AYER.isoformat(), "--sobre", "proyecto:proyectos/faro")
        self.assertTrue(self.enviado[-1]["texto"].startswith(f"/minuta Cierre del acta ({AYER} 09:30)"), self.enviado[-1]["texto"])
        # sin la hora no se sabe cuál de las dos: se pide, y con algo que decir no hace falta
        codigo, _, error = self.correr("mensaje", "reunion:Sin evento", "--sobre", "proyecto:proyectos/faro", "--modo", "pedido")
        self.assertEqual((codigo, len(self.enviado)), (2, 2))
        self.assertIn("--hora", error)
        self.assertEqual(self.correr("mensaje", "reunion:Revisión semanal", "--modo", "encargo")[0], 2)

    def test_sin_proyecto_claro_al_agente_de_lo_sin_proyecto(self):
        self.con_general()
        r = self.donde("reunion:Daily", "--hora", "09:00")
        self.assertEqual((r["destino"], r["como"], r["proyecto"]), ("Vigía", "agente", ""))
        self.bien("mensaje", "reunion:Daily", "haz la minuta", "--hora", "09:00", "--modo", "encargo")
        self.assertEqual((self.enviado[0]["para"], self.enviado[0]["modo"]), ("Vigía", "encargo"))
        self.assertIn("sin proyecto claro", self.enviado[0]["texto"])

    def test_sin_hilo_se_le_abre_uno_y_desde_un_agente_lo_aprueba_la_persona(self):
        pedido = ("mensaje", "reunion:Revisión semanal", "empieza", "--modo", "pedido")
        with mock.patch.object(reuniones, "abrir", return_value="faro") as va:
            self.assertEqual(self.correr(*pedido[:-1], "aviso")[0], 2)
            self.agente()
            codigo, _, error = self.correr(*pedido)
            self.assertEqual((codigo, va.call_count), (2, 0))
            self.assertIn("telar --abrir mensaje 'reunion:Revisión semanal'", error)
            self.bien("--abrir", *pedido)
        self.assertFalse(va.call_args.kwargs["propio"])
        self.assertTrue(va.call_args.args[2].startswith("empieza [contexto: "))
        self.assertEqual(self.enviado, [])

    def test_escribir_y_nuevo(self):
        self.con_hilo()
        self.bien("mensaje", "reunion:Revisión semanal", "--escribir")
        self.assertEqual((self.abierto[0]["a"], self.abierto[0]["escribir"]), ("faro", True))
        with mock.patch.object(reuniones, "abrir", return_value="◷ 23:58 x") as va:
            self.bien("mensaje", "reunion:Revisión semanal", "--nuevo")
        self.assertTrue(va.call_args.kwargs["propio"])

    def test_sin_bus(self):
        self.con_hilo()
        with mock.patch.object(mandar, "con_modo", return_value=("pedido", "")), \
                mock.patch("telar.bus.hay_bus", return_value=False):
            self.bien("mensaje", "reunion:Revisión semanal", "empieza", "--modo", "pedido")
        self.assertEqual((self.enviado, self.abierto[0]["a"]), ([], "faro"))


class ElHiloPropio(Reuniones):
    """Lo que se abre de verdad, con un multiplexor de mentira."""

    def setUp(self):
        super().setUp()
        from telar.ordenes import _comun

        self.tabs = []
        mux = mock.Mock()
        mux.crear_tab.side_effect = lambda nombre, **kw: self.tabs.append((nombre, kw))
        mux.hilos.return_value = []
        tejer = _comun.tejer

        def con_mux(ctx, **kw):
            tel = tejer(ctx, **kw)
            tel.mux, tel.viva, tel.vivos = mux, True, [n for n, _ in self.tabs]
            return tel

        p = mock.patch.object(_comun, "tejer", side_effect=con_mux)
        p.start()
        self.addCleanup(p.stop)

    def test_uno_suyo_y_si_ya_esta_se_le_escribe(self):
        r = self.json_de("mensaje", "reunion:Charla del faro", "--hora", "23:55", "--modo", "pedido", "--json")
        self.assertEqual((r["destino"], r["como"]), ("◷ 23:55 Charla del faro"[:len(r["destino"])], "abierto"))
        self.assertEqual([n for n, _ in self.tabs], [r["destino"]])
        # la unidad parecida solo lo vincula: no se dice que sea de ella
        self.assertEqual(r["proyecto"], "")
        self.assertEqual(self.donde("reunion:Charla del faro", "--hora", "23:55")["como"], "hilo")
        self.bien("mensaje", "reunion:Charla del faro", "y el plano", "--hora", "23:55", "--modo", "aviso")
        self.assertEqual((len(self.tabs), len(self.enviado)), (1, 1))
        self.assertEqual(self.correr("mensaje", "reunion:Charla del faro", "x", "--hora", "23:55", "--nuevo")[0], 2)

    def test_el_alias_y_la_pagina_no_abren_otro(self):
        for hecho in ("abierto", "ya estaba"):
            codigo, salida, error = self.correr("reunion", "Daily", "23:55", "--json")
            self.assertEqual((codigo, json.loads(salida)["hecho"]), (0, hecho), error)
        self.assertEqual(len(self.tabs), 1)


class LaEleccionDeLaPagina(Reuniones):
    def test_preguntar_y_elegir(self):
        from telar import cli, config

        ctx = cli.Contexto(config=config.cargar(Path(os.environ["TELAR_CONFIG"])))
        r = reuniones.preparar(ctx, "Charla del faro", "10:00", preguntar=True)
        self.assertEqual((r["hecho"], r["candidatos"][0]["ruta"]), ("preguntar", "proyectos/faro"))
        r = reuniones.preparar(ctx, "Charla del faro", "10:00", proyecto="proyectos/faro", donde=True)
        self.assertEqual((r["destino"], r["hecho"], datos.recordado(ctx.config, "Charla del faro")),
                         ("proyectos/faro", "nada (--donde)", ""))


if __name__ == "__main__":
    unittest.main()
