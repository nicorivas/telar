"""Los periódicos que corren al cambiar algo (`al = "cambio:<colección>"`, telar.al_cambiar): cómo se declaran, qué
filtran, que lo suyo no los dispara, el freno, y el nodo que los corre. Ninguno abre un agente ni toca un bus o un crontab:
el nodo se arma sin conectar, y lo que corre es un comando de juguete o un doble."""

from __future__ import annotations

import asyncio
import io
import json
import os
import shlex
import sys
import tempfile
import threading
import time
import tomllib
from contextlib import redirect_stderr, redirect_stdout
from dataclasses import replace
from datetime import date, datetime
from pathlib import Path
from types import SimpleNamespace
from unittest import mock
from zoneinfo import ZoneInfo

from comun import RAIZ, Prueba  # noqa: E402  (pone src/ en el camino)

from telar import al_cambiar as mod
from telar import cambios
from telar import config as mod_config
from telar import estado as mod_estado
from telar import periodicos
from telar.ordenes import nodo as mod_nodo

P = periodicos.Proceso


def cfg(toml: str = "", **extra) -> mod_config.Config:
    return replace(mod_config.desde_dict(tomllib.loads(toml)), **extra)


def cambio(direccion="tarea:T84", que="completar", quien="persona") -> dict:
    return {"n": 1, "direccion": direccion, "que": que, "quien": quien}


class ConCarpeta(Prueba):
    def setUp(self):
        super().setUp()
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.base = Path(t.name)
        self.archivo = self.base / "periodicos.toml"

    def config(self, toml='[bus]\nurl = "nats://bus"\nmaquina = "faro"\n', **extra):
        return cfg(toml, **{"estado": self.base / "estado", "raiz": self.base, "origen": self.base / "config.toml", **extra})


class SeDeclara(ConCarpeta):
    def test_solo_o_junto_a_su_horario_y_de_ida_y_vuelta(self):
        a = periodicos.Archivo(procesos=[
            P(nombre="tablero", al="cambio:tareas", comando="rehacer"),
            P(nombre="resumen", cuando="30 8 * * *", al="cambio:proyectos", que=("estado",), direccion=("proyecto:*",),
              quien=("!telar", "!hilo:Faro"), pausa=60, por_hora=2, mensaje="/resumen")])
        periodicos.escribir(self.archivo, a)
        self.assertEqual(periodicos.leer(self.archivo).procesos, a.procesos)
        texto = self.archivo.read_text()
        self.assertNotIn('cuando = ""', texto)
        self.assertEqual(texto.count("pausa"), 1, "el freno de fábrica no se escribe")

    def test_un_filtro_de_uno_solo_va_sin_corchetes(self):
        self.archivo.write_text('[x]\nal = "cambio:tareas"\nque = "completar"\ncomando = "a"\n')
        self.assertEqual(periodicos.leer(self.archivo).procesos[0].que, ("completar",))

    def test_lo_que_no_vale_dice_por_que(self):
        for cuerpo, dice in {
            'comando = "a"': "¿cuándo corre?",
            'al = "tareas"\ncomando = "a"': "cambio:<colección>",
            'al = "cambio:Las Tareas"\ncomando = "a"': "cambio:<colección>",
            'cuando = "@daily"\nque = "completar"\ncomando = "a"': "`que` va con `al`",
            'cuando = "@daily"\npausa = 5\ncomando = "a"': "`pausa` va con `al`",
            'al = "cambio:tareas"\ndireccion = "T84"\ncomando = "a"': "tarea:T84",
            'al = "cambio:tareas"\nquien = ["!"]\ncomando = "a"': "`quien`",
            'al = "cambio:tareas"\nque = 3\ncomando = "a"': "`que` es una lista de textos",
            'al = "cambio:tareas"\npausa = -1\ncomando = "a"': "pausa es un número entero desde 0",
            'al = "cambio:tareas"\npor_hora = 0\ncomando = "a"': "por_hora es un número entero desde 1",
            'al = "cambio:tareas"\npor_hora = true\ncomando = "a"': "por_hora es un número",
            'al = "cambio:tareas"\ncuando = "nunca"\ncomando = "a"': "horario cron",
        }.items():
            self.archivo.write_text(f"[x]\n{cuerpo}\n")
            with self.assertRaises(periodicos.ErrorDePeriodicos, msg=cuerpo) as e:
                periodicos.leer(self.archivo)
            self.assertIn(dice, str(e.exception))

    def test_al_crontab_va_solo_el_que_tiene_horario(self):
        a = periodicos.Archivo(procesos=[P(nombre="tablero", al="cambio:tareas", comando="x"),
                                         P(nombre="resumen", cuando="@daily", al="cambio:tareas", comando="x")])
        bloque = "\n".join(periodicos.bloque(a, "/bin/telar"))
        self.assertIn("0 0 * * * /bin/telar periodicos correr resumen --en aqui", bloque)
        self.assertNotIn("tablero", bloque)

    def test_uno_de_un_modulo_tambien(self):
        m = SimpleNamespace(nombre="eco", carpeta=self.base, descripcion="", periodicos={
            "eco-rehacer": {"al": "cambio:tareas", "que": "completar", "comando": "bin/eco"}})
        (p,) = periodicos.con_modulos(periodicos.Archivo(), SimpleNamespace(modulos=(m,))).procesos
        self.assertEqual((p.al, p.que, p.modulo), ("cambio:tareas", ("completar",), "eco"))

    def test_cuales_corren_aqui(self):
        self.archivo.write_text('[a]\nal = "cambio:tareas"\ncomando = "x"\n[b]\nal = "cambio:tareas"\ncomando = "x"\nactivo = false\n'
                                '[c]\ncuando = "@daily"\ncomando = "x"\n')
        c = self.config('[disparadores.d]\nal = "cambio:tareas"\ncomando = "x"\n[disparadores.a]\nal = "cambio:tareas"\ncomando = "y"\n')
        hay = mod.los_de_aqui(c, "faro")
        self.assertEqual([(p.nombre, p.comando) for p in hay], [("a", "x"), ("d", "x")], "la forma de antes, también")
        self.assertEqual(mod.los_de_aqui(replace(c, periodicos_en="puerto"), "faro"), [])


class ElFiltro(Prueba):
    def test_que_direccion_y_quien(self):
        casos = [
            ({}, cambio(), True),
            ({}, cambio("", "", ""), True),
            ({"que": ("completar",)}, cambio(), True),
            ({"que": ("completar", "reabrir")}, cambio(que="reabrir"), True),
            ({"que": ("completar",)}, cambio(que="reagendar"), False),
            ({"que": ("completar",)}, cambio(que=""), False),              # no dice qué: no se adivina
            ({"direccion": ("tarea:*", "!tarea:c-*")}, cambio(), True),
            ({"direccion": ("tarea:*", "!tarea:c-*")}, cambio("tarea:c-1a2b3c"), False),
            ({"direccion": ("tarea:T84",)}, cambio(""), False),
            ({"quien": ("persona",)}, cambio(quien="hilo:Faro"), False),
            ({"quien": ("!hilo:Faro",)}, cambio(quien="hilo:Faro"), False),
            ({"quien": ("!hilo:Faro",)}, cambio(quien="hilo:Molino"), True),
            ({"quien": ("!hilo:Faro",)}, cambio(quien=""), True),
            ({"que": ("completar",), "quien": ("!telar",)}, cambio(quien="telar"), False),
        ]
        for filtro, c, pasa in casos:
            p = P(nombre="x", al="cambio:tareas", comando="a", **filtro)
            p.validar()
            self.assertEqual(mod.pasa(p, c), pasa, (filtro, c))

    def test_en_palabras(self):
        self.assertEqual(mod.en_palabras(cambio()), "tarea:T84 completar, persona")
        self.assertEqual(mod.en_palabras(cambio(), 3), "tarea:T84 completar, persona (y 2 más)")
        self.assertEqual(mod.en_palabras(cambio("", "", "")), "un cambio")


class LoSuyoNoLoDispara(ConCarpeta):
    def suyo(self, p, c, config=None, agentes=()):
        with mock.patch.object(periodicos, "agentes_de", return_value=list(agentes)):
            return mod.Suyo(config or self.config())(p, c)

    def test_lo_que_lleva_su_firma(self):
        p = P(nombre="tablero", al="cambio:tareas", comando="x")
        self.assertTrue(self.suyo(p, cambio(quien="periodico:tablero")))
        self.assertFalse(self.suyo(p, cambio(quien="periodico:otro")))
        self.assertFalse(self.suyo(p, cambio(quien="telar")))

    def test_lo_del_hilo_que_abre_y_de_los_que_cuelgan_de_el(self):
        p = P(nombre="correo", al="cambio:tareas", mensaje="/correo", hilo="✉ correo")
        self.assertTrue(self.suyo(p, cambio(quien="hilo:✉ correo 12/16 09:00")))
        for otro in ("hilo:✉ correo", "hilo:✉ correo de Ana", "hilo:Faro"):
            self.assertFalse(self.suyo(p, cambio(quien=otro)), otro)
        c = self.config()
        est = mod_estado.abrir(c)
        est.anotar_abierto_por("Renombrado", "periódico correo")
        est.anotar_abierto_por("Nieto", "Renombrado")
        est.anotar_abierto_por("Ajeno", "Faro")
        self.assertEqual([self.suyo(p, cambio(quien=f"hilo:{h}"), c) for h in ("Renombrado", "Nieto", "Ajeno")], [True, True, False])

    def test_lo_del_agente_al_que_le_encarga(self):
        hay = [{"clave": "secretaria", "nombre": "Secretaría"}]
        p = P(nombre="plan", al="cambio:tareas", mensaje="/plan", agente="secretaria")
        self.assertTrue(self.suyo(p, cambio(quien="hilo:Secretaría"), agentes=hay))
        self.assertFalse(self.suyo(p, cambio(quien="hilo:Faro"), agentes=hay))
        # también si se lo encarga su comando
        self.assertTrue(self.suyo(replace(p, mensaje="", agente="", comando="telar encargar secretaria /plan"),
                                  cambio(quien="hilo:Secretaría"), agentes=hay))

    def test_lo_que_telar_mueve_para_que_corra(self):
        for al in sorted(mod.DE_CORRER):
            p = P(nombre="x", al=f"cambio:{al}", mensaje="/x")
            self.assertTrue(self.suyo(p, cambio("mensaje:1", "llegar", "telar")), al)
            self.assertFalse(self.suyo(p, cambio("mensaje:1", "llegar", "persona")), al)

    def test_un_comando_que_escribe_con_telar_lo_hace_con_su_firma(self):
        # el de verdad: un proceso aparte que numera un cambio, con TELAR_HILO de quien lo pidió en el entorno
        c = self.config()
        dice = (f"import sys; sys.path.insert(0, {str(RAIZ / 'src')!r}); from telar import cambios; "
                f"cambios.anotar({str(c.estado)!r}, 'tareas', 'tarea:T1', 'completar')")
        p = P(nombre="tablero", al="cambio:tareas", comando=f"{shlex.quote(sys.executable)} -c {shlex.quote(dice)}")
        with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}):
            r = periodicos.correr(SimpleNamespace(config=c), p, por="tarea:T9 crear, persona")
        self.assertEqual((r["codigo"], r["por"]), (0, "tarea:T9 crear, persona"), periodicos.log(c, "tablero"))
        (hecho,) = cambios.ultimos(c, "tareas")
        self.assertEqual(hecho["quien"], "periodico:tablero")
        self.assertTrue(mod.Suyo(c)(p, hecho))
        self.assertEqual({x["quien"] for x in cambios.ultimos(c, "periodicos")}, {"periodico:tablero"})


class ElFreno(Prueba):
    def despacho(self, *nombres, a_la_vez=mod.A_LA_VEZ, **campos):
        return mod.Despacho([P(nombre=n, al="cambio:tareas", comando="x", **campos) for n in nombres], a_la_vez=a_la_vez)

    @staticmethod
    def nombres(salen):
        return [x.proceso.nombre for x in salen]

    def test_de_fabrica_30_segundos_y_12_por_hora(self):
        p = P(nombre="x", al="cambio:tareas", comando="a")
        self.assertEqual((p.pausa, p.por_hora), (30, 12))

    def test_una_rafaga_mientras_corre_deja_una_sola_corrida_pendiente(self):
        d = self.despacho("tablero")
        self.assertEqual(self.nombres(d.llego("tareas", [cambio()], 0)), ["tablero"])
        for t in range(10):
            self.assertEqual(d.llego("tareas", [cambio(f"tarea:T{t}")], 1 + t), [])
        d.termino("tablero")
        self.assertEqual(d.listos(10), [])          # la pausa
        (x,) = d.listos(30)
        self.assertEqual(x.por, "tarea:T9 completar, persona (y 9 más)")
        d.termino("tablero")
        self.assertEqual(d.listos(1000), [])        # no quedó nada más

    def test_otra_coleccion_o_lo_que_no_pasa_el_filtro_no_lo_dispara(self):
        d = self.despacho("tablero", que=("completar",))
        self.assertEqual(d.llego("proyectos", [cambio()], 0), [])
        self.assertEqual(d.llego("tareas", [cambio(que="reagendar"), cambio(quien="periodico:tablero")], 0), [])
        self.assertEqual(d.pendientes, {})
        # de varios juntos, basta uno
        self.assertEqual(self.nombres(d.llego("tareas", [cambio(que="reagendar"), cambio()], 0)), ["tablero"])

    def test_el_tope_por_hora_lo_frena_una_vez_y_lo_suelta(self):
        d = self.despacho("tablero", pausa=0, por_hora=3)
        for t in range(3):
            self.assertEqual(len(d.llego("tareas", [cambio()], t)), 1)
            d.termino("tablero")
        self.assertEqual(d.llego("tareas", [cambio()], 10), [])
        self.assertEqual(d.llego("tareas", [cambio()], 11), [])
        self.assertEqual(len(d.avisos), 1)
        self.assertIn("¿se dispara a sí mismo?", d.avisos[0])
        self.assertEqual(self.nombres(d.listos(3600)), ["tablero"])  # la primera ya salió de la hora

    def test_cada_uno_con_su_freno(self):
        d = mod.Despacho([P(nombre="a", al="cambio:tareas", comando="x", pausa=5), P(nombre="b", al="cambio:tareas", comando="x", pausa=50)])
        self.assertEqual(self.nombres(d.llego("tareas", [cambio()], 0)), ["a", "b"])
        d.termino("a"), d.termino("b")
        self.assertEqual(self.nombres(d.llego("tareas", [cambio()], 10)), ["a"])
        self.assertEqual(self.nombres(d.listos(50)), ["b"])

    def test_no_mas_de_dos_a_la_vez_en_el_nodo(self):
        d = self.despacho("uno", "dos", "tres")
        self.assertEqual(self.nombres(d.llego("tareas", [cambio()], 0)), ["uno", "dos"])
        d.termino("uno")
        self.assertEqual(self.nombres(d.listos(1)), ["tres"])

    def test_pausarlo_lo_para_y_activarlo_no_borra_su_cuenta(self):
        d = self.despacho("tablero", pausa=0, por_hora=1)
        hay = list(d.por_nombre.values())
        d.llego("tareas", [cambio()], 0), d.termino("tablero"), d.llego("tareas", [cambio()], 1)
        self.assertEqual(list(d.pendientes), ["tablero"])
        d.declarar([])
        self.assertEqual((d.pendientes, bool(d), d.llego("tareas", [cambio()], 2)), ({}, False, []))
        d.declarar(hay)
        self.assertEqual(d.llego("tareas", [cambio()], 3), [])


def nodo(config):
    n = mod_nodo.Nodo.__new__(mod_nodo.Nodo)
    n.config, n.yo, n.persona, n.ctx = config, "faro", "ana", SimpleNamespace(config=config)
    n.anotado = []
    n.anotar = n.anotado.append
    return n


class ElNodo(ConCarpeta):
    TABLERO = '[tablero]\nal = "cambio:tareas"\ncomando = "rehacer"\n'

    def correr(self, n, *pasos, correr=None, espera=0.2):
        """Los pasos, con `periodicos.correr` de mentira. Devuelve (nombre, por) de cada corrida."""
        corridos = []

        def uno(ctx, p, por=""):
            corridos.append((p.nombre, por))
            return (correr(p) if correr else None) or {"resultado": "ok", "codigo": 0}

        async def todo():
            for paso in pasos:
                r = paso()
                if asyncio.iscoroutine(r):
                    await r
            await asyncio.sleep(espera)
            for _ in range(50):
                if not getattr(n, "corridas", None):
                    break
                await asyncio.sleep(0.02)

        with mock.patch.object(periodicos, "correr", side_effect=uno):
            asyncio.run(todo())
        return corridos

    @staticmethod
    def llega(n, coleccion, *lista):
        """El aviso de otra máquina, como lo entrega el bus."""
        datos = {"de": "puerto", "serie": "abc", "hasta": len(lista), "cambios": [{**c, "n": i} for i, c in enumerate(lista, 1)]}
        return lambda: n._cambio(SimpleNamespace(subject=f"cambio.ana.{coleccion}", data=json.dumps(datos).encode()))

    def test_lo_de_otra_maquina_y_lo_de_aqui_con_su_filtro(self):
        self.archivo.write_text(self.TABLERO + 'que = "completar"\npausa = 0\n')
        n = nodo(self.config())
        nc = SimpleNamespace(publish=mock.AsyncMock())
        corridos = self.correr(
            n, self.llega(n, "tareas", cambio(que="reagendar"), cambio("tarea:T5", quien="hilo:Molino")), lambda: asyncio.sleep(0.1),
            lambda: n._reparto().repartir(nc), lambda: cambios.anotar(n.config, "tareas", "tarea:T7", "reagendar"),
            lambda: n._reparto().repartir(nc), lambda: cambios.anotar(n.config, "tareas", "tarea:T8", "completar"),
            lambda: n._reparto().repartir(nc))
        self.assertEqual(corridos, [("tablero", "tarea:T5 completar, hilo:Molino"), ("tablero", "tarea:T8 completar, persona")])
        self.assertIn("periódico «tablero» (por tarea:T5 completar, hilo:Molino): ok", n.anotado)

    def test_de_una_maquina_con_un_telar_de_antes_que_no_numera(self):
        self.archivo.write_text(self.TABLERO + '[solo-hechas]\nal = "cambio:tareas"\nque = "completar"\ncomando = "x"\n')
        n = nodo(self.config())
        llega = SimpleNamespace(subject="cambio.ana.tareas", data=b'{"de": "puerto"}')
        self.assertEqual(self.correr(n, lambda: n._cambio(llega)), [("tablero", "un cambio")])

    def test_lo_que_escribe_la_corrida_no_la_vuelve_a_disparar(self):
        self.archivo.write_text(self.TABLERO + "pausa = 0\n")
        n = nodo(self.config())
        nc = SimpleNamespace(publish=mock.AsyncMock())

        def escribe(p):
            with cambios.como(periodicos.firma(p.nombre)):
                cambios.anotar(n.config, "tareas", "tarea:T2", "crear")

        corridos = self.correr(n, lambda: n._reparto().repartir(nc), lambda: cambios.anotar(n.config, "tareas", "tarea:T1", "crear"),
                               lambda: n._reparto().repartir(nc), lambda: asyncio.sleep(0.1), lambda: n._reparto().repartir(nc),
                               correr=escribe)
        self.assertEqual(len(corridos), 1)
        self.assertEqual(cambios.ultimo(n.config, "tareas").n, 2)

    def test_una_rafaga_mientras_corre_es_una_corrida_mas(self):
        self.archivo.write_text(self.TABLERO + "pausa = 0\n")
        n, suelta = nodo(self.config()), threading.Event()

        def llegan():
            for i in range(5):
                n.cambio_de("tareas", [cambio(f"tarea:T{i}")])

        corridos = self.correr(n, llegan, lambda: asyncio.sleep(0.1), suelta.set, correr=lambda p: suelta.wait(2) and None)
        self.assertEqual([por for _, por in corridos], ["tarea:T0 completar, persona", "tarea:T4 completar, persona (y 3 más)"])

    def test_corre_en_un_hilo_que_no_retiene_la_salida_y_uno_que_falla_no_tumba_el_nodo(self):
        # Python espera a los hilos de un ThreadPoolExecutor al salir: un `sleep 600` retenía el reinicio del nodo
        self.archivo.write_text(self.TABLERO)
        n, vistos = nodo(self.config()), []

        def falla(p):
            vistos.append(threading.current_thread().daemon)
            raise OSError("no hay disco")

        self.correr(n, lambda: n.cambio_de("tareas", [cambio()]), correr=falla)
        self.assertEqual(vistos, [True])
        self.assertIn("periódico «tablero» (por tarea:T84 completar, persona): OSError: no hay disco", n.anotado)

    def test_se_entera_de_uno_nuevo_o_pausado_sin_reiniciar(self):
        n = nodo(self.config())
        llega = lambda: n.cambio_de("tareas", [cambio()])  # noqa: E731
        corridos = self.correr(n, llega, lambda: self.archivo.write_text(self.TABLERO + "pausa = 0\n"), llega,
                               lambda: asyncio.sleep(0.1),
                               lambda: self.archivo.write_text(self.TABLERO + "pausa = 0\nactivo = false\n"), llega)
        self.assertEqual(len(corridos), 1)

    def test_si_el_archivo_no_se_entiende_siguen_los_de_antes(self):
        self.archivo.write_text(self.TABLERO + "pausa = 0\n")
        n = nodo(self.config())
        llega = lambda: n.cambio_de("tareas", [cambio()])  # noqa: E731
        corridos = self.correr(n, llega, lambda: asyncio.sleep(0.1), lambda: self.archivo.write_text("[tablero\n"), llega,
                               lambda: asyncio.sleep(0.1), llega)
        self.assertEqual(len(corridos), 3)
        self.assertEqual(len([x for x in n.anotado if "no se pudieron leer" in x]), 1)

    def test_en_otra_maquina_que_la_de_los_periodicos_no_corre(self):
        self.archivo.write_text(self.TABLERO)
        n = nodo(self.config(periodicos_en="puerto"))
        self.assertEqual(self.correr(n, lambda: n.cambio_de("tareas", [cambio()])), [])

    def test_la_vuelta_suelta_lo_que_esperaba_su_pausa(self):
        self.archivo.write_text(self.TABLERO)
        n = nodo(self.config())
        n._despacho().pendientes["tablero"] = (cambio(), 1)
        n.locales = lambda: (_ for _ in ()).throw(RuntimeError("basta"))  # corta la vuelta después

        async def vuelta():
            with self.assertRaises(RuntimeError):
                await n._vuelta(None, None)

        self.assertEqual([x for x, _ in self.correr(n, vuelta)], ["tablero"])


class CorreDeAUno(ConCarpeta):
    def test_el_horario_y_el_cambio_a_la_vez_esperan_su_turno(self):
        c, marcas = self.config(), self.base / "marcas"
        p = P(nombre="tablero", cuando="@daily", al="cambio:tareas", comando=f"echo entra >> {marcas}; sleep 0.2; echo sale >> {marcas}")
        hilos = [threading.Thread(target=periodicos.correr, args=(SimpleNamespace(config=c), p)) for _ in range(2)]
        for h in hilos:
            h.start()
            time.sleep(0.02)
        for h in hilos:
            h.join()
        self.assertEqual(marcas.read_text().split(), ["entra", "sale", "entra", "sale"])


class LoQueMuestra(ConCarpeta):
    def test_el_calendario_no_lo_confunde_con_su_horario_ni_con_uno_a_mano(self):
        c = self.config()
        tz = ZoneInfo("America/Santiago")
        a = periodicos.Archivo(zona="America/Santiago", procesos=[
            P(nombre="tablero", al="cambio:tareas", comando="true"), P(nombre="resumen", cuando="0 9 * * *", al="cambio:tareas", comando="true")])
        ctx = SimpleNamespace(config=c)
        for p in a.procesos:
            periodicos.correr(ctx, p, ahora=datetime(2026, 10, 2, 9, 3, tzinfo=tz), por="tarea:T1 crear, persona")
        r = periodicos.corridas(ctx, a, date(2026, 10, 2), 1, ahora=datetime(2026, 10, 2, 12, 0, tzinfo=tz))
        self.assertEqual([(x["estado"], x["por"], "manual" in x) for x in r["tablero"]], [("bien", "tarea:T1 crear, persona", False)])
        self.assertEqual([(x["en"][11:16], x.get("por", "")) for x in r["resumen"]], [("09:00", ""), ("09:03", "tarea:T1 crear, persona")])


    def test_una_corrida_no_se_repite_si_su_hora_vino_en_otra_zona_que_la_de_la_maquina(self):
        """El log dice la hora sin zona: con la de quien llamó, la misma corrida salía dos veces (una del historial, otra
        del log) en una máquina en UTC, como el CI."""
        self.addCleanup(time.tzset)  # corre después de volver TZ (el parche, adentro)
        for zona in ("UTC", "America/Santiago", "Asia/Tokyo"):
            with self.subTest(zona), mock.patch.dict(os.environ, {"TZ": zona}):
                time.tzset()
                c = self.config(estado=self.base / zona.replace("/", "-"))
                p, tz = P(nombre="tablero", al="cambio:tareas", comando="true"), ZoneInfo("America/Santiago")
                ctx = SimpleNamespace(config=c)
                periodicos.correr(ctx, p, ahora=datetime(2026, 10, 2, 9, 3, tzinfo=tz), por="tarea:T1 crear, persona")
                r = periodicos.corridas(ctx, periodicos.Archivo(zona="America/Santiago", procesos=[p]), date(2026, 10, 2), 1,
                                        ahora=datetime(2026, 10, 2, 12, 0, tzinfo=tz))
                self.assertEqual([x["en"][11:16] for x in r["tablero"]], ["09:03"])


class LaOrden(ConCarpeta):
    def setUp(self):
        super().setUp()
        (self.base / "config.toml").write_text("")
        for p in (mock.patch.dict(os.environ, {"TELAR_CONFIG": str(self.base / "config.toml")}),
                  mock.patch.object(periodicos, "aplicar", return_value="")):
            p.start()
            self.addCleanup(p.stop)
        self.ctx = SimpleNamespace(config=self.config())

    def orden(self, *argv):
        from telar.ordenes import periodicos as orden

        salida = io.StringIO()
        with redirect_stdout(salida), redirect_stderr(salida):
            codigo = orden.main(list(argv), self.ctx)
        return codigo, salida.getvalue()

    def uno(self):
        return periodicos.leer(self.archivo).procesos[0]

    def test_crearlo_cambiarlo_y_verlo(self):
        self.assertEqual(self.orden("nuevo", "tablero", "--al", "cambio:tareas", "--que", "completar", "--que", "reabrir",
                                    "--quien", "!hilo:Faro", "--por-hora", "4", "--comando", "rehacer"), (0, "tablero: creado\n"))
        p = self.uno()
        self.assertEqual((p.cuando, p.al, p.que, p.quien, p.pausa, p.por_hora),
                         ("", "cambio:tareas", ("completar", "reabrir"), ("!hilo:Faro",), 30, 4))
        codigo, salida = self.orden("ver")
        self.assertEqual(codigo, 0)
        self.assertIn("al cambiar tareas, que completar reabrir, quien !hilo:Faro", salida)
        (d,) = json.loads(self.orden("ver", "--json")[1])["procesos"]
        self.assertEqual((d["cuando"], d["al"], d["que"], d["direccion"], d["quien"], d["pausa"], d["por_hora"], d["proxima"]),
                         ("", "cambio:tareas", ["completar", "reabrir"], [], ["!hilo:Faro"], 30, 4, ""))
        self.assertEqual(self.orden("editar", "tablero", "--cuando", "@daily", "--quien", "")[0], 0)
        self.assertEqual((self.uno().cuando, self.uno().quien, self.uno().que), ("@daily", (), ("completar", "reabrir")))
        # sin `al`, su filtro y su freno se van con él
        self.assertEqual(self.orden("editar", "tablero", "--al", "")[0], 0)
        self.assertEqual(self.uno(), P(nombre="tablero", cuando="@daily", comando="rehacer"))
        self.assertIn("¿cuándo corre?", self.orden("editar", "tablero", "--cuando", "")[1])

    def test_dice_si_al_cambiar_no_va_a_correr(self):
        self.ctx = SimpleNamespace(config=self.config(""))
        self.assertIn("sin bus", self.orden("nuevo", "a", "--al", "cambio:tareas", "--comando", "x")[1])
        self.ctx = SimpleNamespace(config=self.config(periodicos_en="puerto"))
        self.assertIn("corren en puerto", self.orden("nuevo", "b", "--al", "cambio:tareas", "--comando", "x", "--en", "aqui")[1])
        self.assertNotIn("ojo", self.orden("nuevo", "c", "--cuando", "@daily", "--comando", "x", "--en", "aqui")[1])


if __name__ == "__main__":
    import unittest

    unittest.main()
