"""La jerarquía de los hilos (telar.jerarquia): la migración de los hijos de los agentes residentes (`telar hilo migrar`),
regla por regla, aplicada y deshecha. Con un multiplexor falso y conversaciones de juguete, y el que se cierra y se
devuelve, además, en un tmux de verdad y propio."""

from __future__ import annotations

import contextlib
import dataclasses
import io
import json
import os
import shutil
import sys
import tempfile
import time
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

import comun  # noqa: E402
from test_efimeros import AGENTE, QUIETA  # noqa: E402
from test_hilo_unidad import FARO, FalsoMux, Unidad  # noqa: E402

from telar import config as mod_config  # noqa: E402
from telar import dormir, efimeros, espejo, hijos, hilo_unidad, jerarquia  # noqa: E402
from telar import estado as mod_estado  # noqa: E402
from telar.modelo import Atencion  # noqa: E402
from telar.ordenes import _comun  # noqa: E402
from telar.ordenes import hilo as orden_hilo  # noqa: E402
from telar.servicios import ErrorDeServicio  # noqa: E402

MOLINO = "obras/proyectos/molino"
ARCHIVOS = ("padres", "vinculos", "archivados", "archivados_en", "dormidos")


class Mux(FalsoMux):
    def __init__(self):
        super().__init__()
        self.cerrados: list[str] = []
        self.falla = False

    def cerrar(self, id):
        if self.falla:
            raise RuntimeError("tmux no quiso")
        self.cerrados.append(self.ventanas.pop(id))

    def hilos(self):
        # como tmux: el panel dice dónde corre
        return [dataclasses.replace(h, ruta=self.donde.get(h.nombre)) for h in super().hilos()]

    donde: dict = {}


class Jerarquia(Unidad):
    def setUp(self):
        super().setUp()
        self.escribir({"casa/agentes/secretaria/CLAUDE.md": "La agenda.\n", "casa/agentes/secretaria/README.md": "# Secretaría\n",
                       "casa/agentes/secretaria/plan/notas.md": "x\n",
                       "casa/agentes/vigia/CLAUDE.md": "Mira.\n", "casa/agentes/vigia/README.md": "# Vigía\n"})
        # el agente arranca siempre en la raíz: vincular un hilo no cambia dónde se busca su conversación
        self.ctx.config = dataclasses.replace(self.ctx.config, agentes_carpeta="agentes", agente=dataclasses.replace(
            self.ctx.config.agente, carpeta="raiz"))
        self.mux = Mux()
        self.mux.donde = {}
        parche = mock.patch.object(_comun, "obtener_mux", return_value=self.mux)
        parche.start()
        self.addCleanup(parche.stop)
        self.observado: dict[str, dict] = {}
        parche = mock.patch.object(jerarquia._Mirar, "observar", lambda _, hilo: self._observar(hilo))
        parche.start()
        self.addCleanup(parche.stop)

    def _observar(self, hilo):
        """Uno quieto, con su agente y su conversación en disco; cada prueba le cambia lo suyo (`observado`)."""
        o = dormir.Observacion(nombre=hilo, id="@1", paneles=1, panel="%1", agente=dormir.Proceso(11, 10, 0.0, ("claude",)),
                               conversacion="s1", archivo=Path("/x/s1.jsonl"), pantalla=dormir.leer_pantalla(QUIETA),
                               programado="", dormido=hilo in self.est.dormidos())
        return dataclasses.replace(o, **self.observado.get(hilo, {}))

    def hijo(self, nombre: str, *, de: str = "Secretaría", ruta: str = FARO, **kw) -> None:
        kw.setdefault("sid", f"s-{nombre}")
        self.hilo(nombre, ruta=ruta or "x", **kw)
        if not ruta:
            self.est.desvincular(nombre)
        self.est.colgar(nombre, de)

    def proponer(self, **kw) -> dict[str, jerarquia.Fila]:
        return {f.hilo: f for f in jerarquia.proponer(self.ctx, **kw)}

    def aplicar(self, **kw) -> dict[str, jerarquia.Fila]:
        filas = {f.hilo: f for f in jerarquia.aplicar(self.ctx, **kw)}
        self.assertEqual({h: f.error for h, f in filas.items() if f.error}, {})
        return filas

    def foto(self) -> dict:
        """Los archivos del estado que toca la migración, tal cual (las listas, sin su orden)."""
        salida = {n: self.est._leer(n, [] if n == "archivados" else {}) for n in ARCHIVOS}
        salida["archivados"] = sorted(salida["archivados"])
        return salida

    def orden(self, *argv: str) -> tuple[int, str, str]:
        with mock.patch("sys.stdout", new_callable=io.StringIO) as out, mock.patch("sys.stderr", new_callable=io.StringIO) as err:
            codigo = orden_hilo.main(["migrar", *argv], self.ctx)
        return codigo, out.getvalue(), err.getvalue()



class Proponer(Jerarquia):
    def test_sin_hijos_de_agentes_no_hay_nada(self):
        self.hilo("Faro", sid="s1", vivo=True)
        self.hilo("Torre", sid="s2", vivo=True)
        self.est.colgar("Torre", "Faro")  # el subhilo de un proyecto no es de esta migración
        self.assertEqual(self.proponer(), {})

    def test_el_de_una_unidad_sin_hilo_pasa_a_pm(self):
        self.hijo("Obra del faro", vivo=True)
        f = self.proponer()["Obra del faro"]
        self.assertEqual((f.propuesta, f.unidad, f.cambia, f.estado, f.padre, f.agente),
                         ("pm", FARO, True, "abierto", "Secretaría", "secretaria"))
        self.assertIn(f"vinculado a {FARO}", f.razon)

    def test_tambien_uno_dentro_de_su_carpeta_y_uno_archivado(self):
        self.hijo("Actas", ruta=f"{FARO}/reuniones", archivado=True)
        f = self.proponer()["Actas"]
        self.assertEqual((f.propuesta, f.unidad, f.estado), ("pm", FARO, "archivado"))
        self.assertIn("dentro de", f.razon)

    def test_sin_vinculo_vale_la_carpeta_donde_corre(self):
        self.hijo("Suelto", ruta="", vivo=True)
        self.mux.donde["Suelto"] = self.faro
        self.assertEqual((self.proponer()["Suelto"].propuesta, self.proponer()["Suelto"].unidad), ("pm", FARO))

    def test_si_la_unidad_ya_tiene_el_suyo_cuelga_de_el(self):
        self.hilo("Faro", sid="s1", archivado=True, hace=100)
        self.hijo("Pintar", vivo=True)
        f = self.proponer()["Pintar"]
        self.assertEqual((f.propuesta, f.pm, f.cambia), ("subhilo", "Faro", True))

    def test_de_varios_de_la_misma_unidad_uno_es_el_pm_y_los_demas_cuelgan_de_el(self):
        self.hijo("Viejo", archivado=True, hace=50)
        self.hijo("Nuevo", archivado=True, hace=5)
        self.hijo("Otro", de="Vigía", archivado=True, hace=80)
        fs = self.proponer()
        self.assertEqual({h: (f.propuesta, f.pm) for h, f in fs.items()},
                         {"Nuevo": ("pm", ""), "Viejo": ("subhilo", "Nuevo"), "Otro": ("subhilo", "Nuevo")})
        self.hijo("Vivo", vivo=True, hace=200)  # uno abierto, antes que cualquiera cerrado
        self.assertEqual(self.proponer()["Vivo"].propuesta, "pm")

    def test_el_que_abrio_el_agente_sin_colgarlo_ya_es_el_pm_y_no_cuelga_de_el(self):
        """Quién abrió el hilo de una unidad se sabe, pero no lo cuelga (telar.estado.de_unidad): no hay nada que soltar."""
        self.hilo("Faro", sid="s1", vivo=True)
        self.est.anotar_abierto_por("Faro", "Secretaría", "secretaria")
        self.hijo("Pintar", vivo=True)
        fs = self.proponer()
        self.assertEqual({h: (f.propuesta, f.pm) for h, f in fs.items()}, {"Pintar": ("subhilo", "Faro")})
        self.assertEqual(self.est.padre("Faro"), "")

    def test_lo_transversal_va_al_archivo(self):
        self.hijo("Agenda", ruta="agentes/secretaria/plan", vivo=True)
        self.hijo("Correo", ruta="", sid="s9")
        self.hijo("Antiguo", ruta="", archivado=True)
        self.hijo("Worktree viejo", ruta="ya/no/existe", archivado=True)
        fs = self.proponer()
        self.assertEqual({h: (f.propuesta, f.cambia) for h, f in fs.items()},
                         {"Agenda": ("archivo", True), "Correo": ("archivo", True), "Antiguo": ("archivo", False),
                          "Worktree viejo": ("archivo", False)})

    def test_un_hijo_por_su_nombre_tambien_cuenta(self):
        self.hilo("Secretaría › T7 Comprar pan", sid="s1", ruta="agentes/secretaria", vivo=True)
        self.est.anotar_abierto_por("Secretaría › T7 Comprar pan", "Secretaría", "secretaria")
        self.est.anotar_agente("Secretaría › T7 Comprar pan", "secretaria")
        self.hilo("Vigía › T8 Mirar", sid="s2", ruta="agentes/vigia", vivo=True)  # nadie anotó quién lo abrió
        fs = self.proponer()
        self.assertEqual({h: (f.propuesta, f.padre) for h, f in fs.items()},
                         {"Secretaría › T7 Comprar pan": ("archivo", "Secretaría"), "Vigía › T8 Mirar": ("archivo", "Vigía")})

    def test_el_hilo_del_agente_no_es_hijo_de_nadie(self):
        self.hilo("Secretaría", sid="s1", ruta="agentes/secretaria", vivo=True)
        self.est.anotar_abierto_por("Secretaría", "Vigía", "vigia")
        self.assertEqual(self.proponer(), {})

    def test_lo_que_no_calza_se_dice(self):
        self.hijo("Varias", ruta="obras/proyectos", vivo=True)
        self.hijo("Papeles", ruta="docs", vivo=True)
        self.hijo("Con rama", ruta="docs", vivo=True)
        self.est.anotar_rama("Con rama", {"ruta": "/w/x", "carpeta": f"/w/x/{MOLINO}", "rama": "pintar", "base": "main",
                                          "repo": str(self.casa), "desde": str(self.casa)})
        fs = self.proponer()
        self.assertEqual({(f.propuesta, f.cambia) for f in fs.values()}, {("no-calza", False)})
        self.assertIn("2 unidades", fs["Varias"].razon)
        self.assertIn("no es una unidad", fs["Papeles"].razon)
        self.assertEqual(fs["Con rama"].unidad, MOLINO)  # la de la carpeta de donde salió su worktree
        self.assertIn("rama propia", fs["Con rama"].razon)
        self.hilo("Molino", sid="s-m", vivo=True, ruta=MOLINO)
        self.assertEqual((self.proponer()["Con rama"].propuesta, self.proponer()["Con rama"].pm), ("subhilo", "Molino"))

    def test_no_se_vincula_si_su_agente_arrancaria_en_otra_carpeta(self):
        self.ctx.config = dataclasses.replace(self.ctx.config, agente=dataclasses.replace(self.ctx.config.agente, carpeta="hilo"))
        self.hijo("Actas", ruta=f"{FARO}/reuniones", vivo=True)
        self.hijo("Obra", ruta=MOLINO, vivo=True)
        fs = self.proponer()
        self.assertEqual((fs["Actas"].propuesta, fs["Obra"].propuesta), ("no-calza", "pm"))
        self.assertIn("otra carpeta", fs["Actas"].razon)

    def test_el_pm_que_abrio_otro_hilo_no_cuelga_de_el_y_no_hay_circulo(self):
        """El hilo de la unidad lo abrió otro hilo de la misma carpeta, que cuelga de un agente: el de la unidad es de
        primer nivel (quién lo abrió no lo cuelga), y el otro pasa a colgar de él, sin círculo."""
        self.hijo("Pintar", vivo=True)
        self.hilo("Faro", sid="s1", vivo=True)
        self.est.anotar_abierto_por("Faro", "Pintar")
        fs = self.proponer()
        self.assertEqual({h: (f.propuesta, f.pm, f.padre, f.cambia) for h, f in fs.items()},
                         {"Pintar": ("subhilo", "Faro", "Secretaría", True)})

    def test_el_pm_que_cuelga_de_otro_hilo_se_suelta(self):
        """Si el hilo de una unidad sigue colgando del que lo abrió (lo publica así un telar de antes, o vive en la carpeta
        de un agente, que `de_unidad` no cuenta), se suelta primero, de primer nivel, aunque ningún agente tenga hijos."""
        with mock.patch.object(self.est.__class__, "de_unidad", lambda est: set()):
            self.hilo("Faro", sid="s1", vivo=True)
            self.hilo("Notas", sid="s2", vivo=True, ruta=MOLINO)
            self.est.anotar_abierto_por("Faro", "Notas")
            fs = self.proponer()
        self.assertEqual({h: (f.propuesta, f.padre, f.agente) for h, f in fs.items()}, {"Faro": ("pm", "Notas", "")})
        self.assertIn("primer nivel", fs["Faro"].razon)

    def test_el_colgado_a_mano_no_es_el_de_su_unidad_y_no_se_suelta(self):
        self.hijo("Pintar", vivo=True)
        self.hilo("Faro", sid="s1", vivo=True)
        self.hilo("Medio", sid="s2", vivo=True, ruta=MOLINO)
        self.est.colgar("Medio", "Pintar")
        self.est.anotar_abierto_por("Faro", "Medio")
        self.est.colgar("Faro", "Medio")  # colgado a mano: ya no es el hilo de su unidad, y Pintar pasa a serlo
        fs = self.proponer()
        self.assertEqual(fs["Pintar"].propuesta, "pm")
        self.assertNotIn("Faro", fs)

    def test_uno_sin_conversacion_no_es_el_pm(self):
        self.hijo("Vacío", archivado=True, sid="")
        self.assertEqual((self.proponer()["Vacío"].propuesta, self.proponer()["Vacío"].cambia), ("archivo", False))


class Protegidos(Jerarquia):
    def espera(self, hilo: str, *palabras: str, seria: str = "") -> None:
        f = self.proponer()[hilo]
        self.assertEqual((f.propuesta, f.cambia), ("despues", False), f.razon)
        for p in palabras:
            self.assertIn(p, f.razon)
        if seria:
            self.assertEqual(f.seria, seria)

    def test_el_que_trabaja_espera_o_corre_algo(self):
        self.hijo("Obra", vivo=True)
        self.est.anotar_atencion("Obra", Atencion.TRABAJANDO)
        self.espera("Obra", "trabajando", seria="pm")
        self.est.anotar_atencion("Obra", Atencion.ESPERA)
        self.espera("Obra", "te espera")
        self.est.anotar_atencion("Obra", Atencion.TERMINO)
        self.assertEqual(self.proponer()["Obra"].propuesta, "pm")
        self.observado["Obra"] = {"hijos": ["zsh"]}
        self.espera("Obra", "segundo plano")
        self.observado["Obra"] = {"pantalla": dormir.leer_pantalla(QUIETA.replace("❯ \n", "❯ hola\n"))}
        self.espera("Obra", "sin enviar")

    def test_el_que_tiene_algo_pendiente(self):
        self.hijo("Obra", archivado=True)
        self.est.crear_nota("Obra", "falta la foto")
        self.espera("Obra", "nota", seria="pm")

    def test_los_que_dependen_de_un_pm_que_espera_tambien_esperan(self):
        self.hijo("Obra", vivo=True)
        self.hijo("Pintar", archivado=True)
        self.est.anotar_atencion("Obra", Atencion.TRABAJANDO)
        self.espera("Pintar", "primero", "«Obra»", seria="subhilo")
        antes = self.foto()
        self.aplicar()
        self.assertEqual(self.foto(), antes)

    def test_archivar_pide_ademas_que_nadie_lo_mire_y_que_se_pueda_retomar(self):
        self.hijo("Agenda", ruta="", vivo=True)
        self.assertEqual(self.proponer()["Agenda"].propuesta, "archivo")
        self.observado["Agenda"] = {"vista": "una terminal enganchada"}
        self.espera("Agenda", "a la vista", seria="archivo")
        self.observado["Agenda"] = {"archivo": None}
        self.espera("Agenda", "perdería")
        self.observado["Agenda"] = {}
        self.est.anotar_atencion("Agenda", Atencion.TERMINO)
        self.espera("Agenda", "no lo has visto")
        self.est.anotar_visto("Agenda", datetime.now() + timedelta(seconds=5))
        self.assertEqual(self.proponer()["Agenda"].propuesta, "archivo")
        self.hilo("Nieto", sid="s7", vivo=True, ruta="docs")
        self.est.colgar("Nieto", "Agenda")
        self.espera("Agenda", "hijo(s) abierto(s)")

    def test_un_efimero_abierto_se_cierra_solo(self):
        self.hijo("◌ ronda 12/04", ruta="", vivo=True)
        efimeros.anotar(self.est, "◌ ronda 12/04", por="periódico ronda")
        self.espera("◌ ronda 12/04", "efímero")

    def test_salvo(self):
        self.hijo("Obra", vivo=True)
        f = self.proponer(salvo=["Obra"])["Obra"]
        self.assertEqual((f.propuesta, f.seria), ("despues", "pm"))


class LaTareaSinProyecto(Jerarquia):
    """Una tarea sin proyecto (telar.hijos) abre un hilo del agente que no cuelga de él, y se cierra solo."""

    NOMBRE = "Secretaría › T45 Comprar pan"

    def llevar(self, texto: str = "/tarea T45") -> dict:
        return hijos.abrir_aqui(self.ctx, "secretaria", self.NOMBRE, "T45", texto)

    def fila(self) -> dict:
        tel = self.tel()
        return _comun.json_hilo(tel.por_nombre(self.NOMBRE), tel, con_ficha=False)

    def test_nace_suelto_efimero_y_del_agente(self):
        self.hilo("Secretaría", sid="s1", ruta="agentes/secretaria", vivo=True)
        self.est.etiquetar("Secretaría", ["casa"])
        self.assertEqual(self.llevar(), {"ok": True, "hilo": self.NOMBRE, "nuevo": True})
        f = self.fila()
        self.assertEqual((f["padre"], f["agente"], f["etiquetas"]), ("", "secretaria", ["casa"]))
        self.assertEqual((f["abierto_por"]["por"], f["abierto_por"]["agente"]), ("tarea T45", "secretaria"))
        self.assertEqual((f["efimero"]["por"], f["de_unidad"]), ("tarea T45", False))
        self.assertFalse(efimeros.todos(self.est)[self.NOMBRE]["arranco"], "su primer prompt es la tarea, no la persona")
        self.assertEqual(orden_hilo.padre_que_lee(self.est, self.NOMBRE), "", "a nadie le llega el fin de su turno")
        self.assertEqual(self.est.hijos("Secretaría"), [])
        self.assertEqual(self.proponer(), {}, "la migración no lo toma")
        from telar.ordenes import agente as orden_agente

        self.assertEqual(orden_agente._familia(self.est, self.NOMBRE), [])

    def test_otra_vez_con_el_abierto_se_le_escribe_a_ese(self):
        self.llevar()
        with mock.patch("telar.dormir.escribir") as escribir:
            self.assertEqual(self.llevar("sigue"), {"ok": True, "hilo": self.NOMBRE, "nuevo": False})
        self.assertEqual(escribir.call_args.args[3], "sigue")

    def test_el_que_se_cerro_vuelve_del_archivo_y_uno_de_antes_ya_no_cuelga(self):
        self.hijo(self.NOMBRE, ruta="agentes/secretaria", archivado=True)
        self.est.anotar_abierto_por(self.NOMBRE, "Secretaría", "secretaria")
        self.assertEqual(self.proponer()[self.NOMBRE].propuesta, "archivo")
        self.llevar()
        self.assertNotIn(self.NOMBRE, self.est.archivados())
        self.assertIn(f"--resume s-{self.NOMBRE}", self.mux.abiertos[-1][1].replace("'", ""))
        self.assertEqual((self.fila()["padre"], self.fila()["agente"]), ("", "secretaria"))
        self.assertEqual(self.proponer(), {})

    def test_si_no_se_abre_no_queda_nada(self):
        with mock.patch.object(self.mux, "crear_tab", side_effect=RuntimeError("tmux no quiso")), \
                self.assertRaises(ErrorDeServicio):
            self.llevar()
        self.assertEqual((efimeros.todos(self.est), self.est.abiertos_por()), ({}, {}))


class LaTareaQueLlevaLaPersona(Jerarquia):
    """El hilo de una tarea que abre la persona con lo que escribe (`POST /actuar`) no es efímero, ni sigue siéndolo uno que
    ella retoma; el que abre un agente o un periódico, sí. Con lo que contesta adentro, se cerraba sin que nadie lo viera."""

    NOMBRE = "Secretaría › T45 Comprar pan"
    FILA = {"ref": "T45", "id": "T45", "texto": "Comprar pan"}

    def setUp(self):
        super().setUp()
        self.ctx.config = dataclasses.replace(self.ctx.config, agentes_sin_proyecto="secretaria")
        self.hilo("Secretaría", sid="s1", ruta="agentes/secretaria", vivo=True)

    def actuar(self, quien: str = "persona", **kw):
        from telar import cambios
        from telar.servicios import actuar

        with cambios.como(quien):
            return actuar.actuar(self.ctx, "", **{"fila": self.FILA, "nota": "¿alcanza para dos?", **kw})

    def anotado(self) -> dict | None:
        return efimeros.todos(self.est).get(self.NOMBRE)

    def cerrar_solo(self) -> None:
        """Lo que deja efimeros.cerrar_uno: archivado, y sin ventana."""
        self.est.archivar(self.NOMBRE)
        self.mux.ventanas = {v: n for v, n in self.mux.ventanas.items() if n != self.NOMBRE}

    def test_por_la_api_no_es_efimero_y_dice_su_hilo(self):
        try:
            from fastapi.testclient import TestClient
        except ImportError:  # sin el extra serve
            self.skipTest("sin fastapi")
        from telar import api

        api.app.dependency_overrides[api.contexto] = lambda: self.ctx
        self.addCleanup(api.app.dependency_overrides.clear)
        # aunque el servicio se haya abierto desde la terminal de un hilo
        with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}):
            r = TestClient(api.app).post("/actuar", json={"fila": self.FILA, "nota": "¿alcanza para dos?"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual((r.json()["destino"], r.json()["como"]), (self.NOMBRE, "encargado"))
        self.assertIn(self.NOMBRE, self.mux.ventanas.values())
        self.assertIsNone(self.anotado())

    def test_el_de_un_agente_o_un_periodico_si(self):
        for quien in ("hilo:Faro", "periodico:ronda"):
            with self.subTest(quien):
                self.actuar(quien)
                self.assertTrue(efimeros.es(self.anotado()))
                self.cerrar_solo()

    def test_uno_que_se_habia_cerrado_solo_vuelve_y_ya_no_lo_es(self):
        self.actuar("hilo:Faro")
        self.cerrar_solo()
        self.actuar()  # otra vez sobre la tarea: el mismo hilo sale del archivo
        self.assertNotIn(self.NOMBRE, self.est.archivados())
        self.assertFalse(efimeros.es(self.anotado()))

    def test_tampoco_si_lo_elige_a_el(self):
        for vivo in (True, False):
            with self.subTest(vivo=vivo), mock.patch("telar.dormir.escribir"):
                self.actuar("hilo:Faro")
                if not vivo:
                    self.cerrar_solo()
                r = self.actuar(a=self.NOMBRE)
                self.assertEqual(r.destino, self.NOMBRE)
                self.assertFalse(efimeros.es(self.anotado()))
                self.cerrar_solo()
                efimeros.olvidar(self.est, self.NOMBRE)

    def test_uno_abierto_al_que_le_escribe_tampoco(self):
        self.actuar("hilo:Faro")
        with mock.patch("telar.dormir.escribir"):
            self.actuar()
        self.assertEqual(self.anotado()["deja"]["porque"], "la persona le escribió")

    def test_en_otra_maquina_se_le_dice_que_es_de_la_persona(self):
        from telar.servicios import encargos

        for quien, persona in (("persona", True), ("hilo:Faro", False)):
            with mock.patch.object(encargos, "donde_vive", return_value="servidor"), \
                    mock.patch("telar.bus.pedir", return_value={"ok": True, "hilo": self.NOMBRE, "nuevo": True}) as pedir:
                r = self.actuar(quien)
            self.assertIs(pedir.call_args.args[3]["persona"], persona)
            self.assertEqual((r.destino, r.maquina), (self.NOMBRE, "servidor"))

    def test_la_otra_maquina_lo_obedece(self):
        import asyncio

        from telar.ordenes import nodo

        pedido = {"agente": "secretaria", "hilo": self.NOMBRE, "ref": "T45", "texto": "hola"}
        for datos, efimero in ((pedido, True), ({**pedido, "persona": False}, True), ({**pedido, "persona": True}, False)):
            yo, contestado = SimpleNamespace(ctx=self.ctx), []

            async def responder(m, hacer):
                contestado.append(hacer(m))

            yo._responder = responder
            asyncio.run(next(c for c in vars(nodo).values() if hasattr(c, "_hilo_hijo"))._hilo_hijo(yo, datos))
            self.assertTrue(contestado[0]["ok"], contestado)
            self.assertEqual(efimeros.es(self.anotado()), efimero, datos)
            self.cerrar_solo()

    def test_si_la_otra_maquina_no_contesta_se_dice(self):
        from telar.servicios import encargos

        with mock.patch.object(encargos, "donde_vive", return_value="servidor"), \
                mock.patch("telar.bus.pedir", return_value={"ok": False, "error": "servidor no respondió"}), \
                self.assertRaises(ErrorDeServicio) as e:
            self.actuar()
        self.assertEqual((e.exception.codigo, str(e.exception)), (502, "en servidor: servidor no respondió"))


class DosMaquinas(Jerarquia):
    """El laptop (el de siempre en estas pruebas) y el servidor, cada uno con su estado y sus conversaciones, y lo que cada
    uno publica del otro lado: las dos proponen lo mismo."""

    def setUp(self):
        super().setUp()
        self.con_bus()
        self.laptop = SimpleNamespace(ctx=self.ctx, est=self.est, mux=self.mux, claude=self.claude, nombre="laptop")
        config = dataclasses.replace(self.ctx.config, estado=self.casa.parent / "estado-servidor",
                                     bus=mod_config.Bus(url="nats://ejemplo:4222", maquina="servidor"))
        mux = Mux()
        mux.donde = {}
        self.servidor = SimpleNamespace(ctx=SimpleNamespace(config=config, perfil=self.ctx.perfil), est=mod_estado.abrir(config),
                                        mux=mux, claude=self.casa.parent / "claude-servidor", nombre="servidor")
        self.registro: dict[str, dict] = {}  # el del bus: hilo → lo que publicó su dueño la última vez que estuvo abierto

    @contextlib.contextmanager
    def en(self, m):
        antes = self.ctx, self.est, self.mux, self.claude
        self.ctx, self.est, self.mux, self.claude = m.ctx, m.est, m.mux, m.claude
        hilo_unidad._RETOMA.clear()  # cada máquina tiene su proceso
        try:
            with mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": str(m.claude)}), \
                    mock.patch.object(_comun, "obtener_mux", return_value=m.mux):
                yield
        finally:
            self.ctx, self.est, self.mux, self.claude = antes

    def publicar(self, *, unidades: bool = True) -> None:
        """Cada una publica su foto, y su nodo deja en la otra lo del bus. Lo del bus de un hilo cerrado no se refresca."""
        for m, otra in ((self.laptop, self.servidor), (self.servidor, self.laptop)):
            with self.en(m):
                tel = self.tel()
                foto = espejo.foto(tel, maquina=m.nombre, unidades=hilo_unidad.publicado(self.ctx, tel) if unidades else None)
                for h in tel.hilos:
                    if h.nombre not in hilo_unidad.de_otras(self.ctx, self.est) and (tel.vivo(h) or h.nombre not in self.registro):
                        self.registro[h.nombre] = {
                            "maquina": m.nombre, "conversacion": (self.est.sesiones().get(h.nombre) or ("",))[0],
                            "vinculo": self.est.vinculos().get(h.nombre, ""), "archivado": h.nombre in self.est.archivados(),
                            "padre": self.est.padres_efectivos().get(h.nombre, "")}
            espejo.guardar(otra.ctx.config, m.nombre, json.dumps(foto))
        for m in (self.laptop, self.servidor):
            m.est.guardar_ajenos({h: r for h, r in self.registro.items() if r["maquina"] != m.nombre})

    def en_las_dos(self) -> tuple[dict, dict]:
        salida = []
        for m in (self.laptop, self.servidor):
            with self.en(m):
                salida.append(self.proponer())
        return salida[0], salida[1]

    def sin_conversacion(self, m, sid: str) -> None:
        next(m.claude.glob(f"projects/*/{sid}.jsonl")).unlink()

    def test_dos_hijos_de_la_misma_unidad_uno_en_cada_una(self):
        """Uno archivado en cada máquina: cada una proponía colgar el suyo del de la otra."""
        for reciente in ("laptop", "servidor"):
            with self.subTest(reciente=reciente):
                with self.en(self.laptop):
                    self.hijo("Clase", archivado=True, hace=5 if reciente == "laptop" else 90)
                with self.en(self.servidor):
                    self.hijo("Informe", de="Vigía", archivado=True, hace=50)
                self.registro["Informe"] = {"maquina": "servidor", "conversacion": "s-Informe", "vinculo": FARO,
                                            "archivado": True}  # de un telar de antes: sin decir su padre
                self.publicar()
                pm, otro = ("Clase", "Informe") if reciente == "laptop" else ("Informe", "Clase")
                for fs in self.en_las_dos():
                    self.assertEqual(fs[pm].propuesta, "pm")
                    self.assertEqual(fs[otro].pm, pm)
                    self.assertIn(fs[otro].propuesta, ("subhilo", "despues"))

    def test_con_el_mismo_uso_desempata_el_nombre(self):
        cuando = datetime.now() - timedelta(hours=9)
        for m, nombre in ((self.servidor, "Alba"), (self.laptop, "Brisa")):
            with self.en(m):
                self.hijo(nombre, archivado=True)
                self.est.anotar_actividad(nombre, cuando)
        self.publicar()
        self.assertEqual([fs["Alba"].propuesta for fs in self.en_las_dos()], ["pm", "pm"])

    def test_el_que_alla_ya_no_se_puede_retomar_no_es_el_de_la_unidad(self):
        """Uno archivado en el laptop, sin conversación: el servidor lo tomaba por el hilo de proyecto y el laptop no."""
        with self.en(self.laptop):
            self.hilo("Transversal", sid="s-t", archivado=True, hace=5)
        with self.en(self.servidor):
            self.hijo("Clase", vivo=True, hace=50)
        self.publicar()
        for fs in self.en_las_dos():
            self.assertEqual((fs["Clase"].propuesta, fs["Clase"].pm), ("subhilo", "Transversal"))
        self.sin_conversacion(self.laptop, "s-t")
        self.publicar()
        for fs in self.en_las_dos():
            self.assertEqual((fs["Clase"].propuesta, fs["Clase"].maquina in ("", "servidor")), ("pm", True))
        for m in (self.laptop, self.servidor):  # y `telar proyectos` tampoco lo toma por suyo
            with self.en(m):
                self.assertNotIn(FARO, hilo_unidad.cual(self.ctx, self.tel()))

    def test_uno_vivo_alla_sin_ventana_aqui_le_gana_a_uno_cerrado_mas_reciente(self):
        with self.en(self.laptop):
            self.hijo("Clase", archivado=True, hace=1)
        with self.en(self.servidor):
            self.hijo("Informe", vivo=True, hace=70)
        self.publicar()
        self.assertEqual([fs["Informe"].propuesta for fs in self.en_las_dos()], ["pm", "pm"])

    def test_aplicadas_las_dos_nadie_cuelga_en_circulo(self):
        with self.en(self.laptop):
            self.hijo("Clase", archivado=True, hace=5)
        with self.en(self.servidor):
            self.hijo("Informe", de="Vigía", archivado=True, hace=50)
        self.publicar()
        with self.en(self.servidor):
            self.assertIn("en laptop", self.proponer()["Informe"].razon)
            self.assertFalse([f for f in self.aplicar().values() if f.hecho])  # espera al del laptop
        with self.en(self.laptop):
            self.assertTrue(self.aplicar()["Clase"].hecho)
        self.publicar()  # el registro del bus sigue diciendo que «Clase» cuelga de la secretaria; su foto, no
        with self.en(self.servidor):
            self.assertNotIn("Clase", self.proponer())
            self.assertTrue(self.aplicar()["Informe"].hecho)
            self.assertEqual(self.est.padre("Informe"), "Clase")
        self.publicar()
        self.assertEqual(self.en_las_dos(), ({}, {}))

    def test_sin_la_foto_de_la_otra_se_espera(self):
        with self.en(self.laptop):
            self.hijo("Clase", archivado=True, hace=5)
        with self.en(self.servidor):
            self.hijo("Informe", archivado=True, hace=50)
        self.publicar(unidades=False)
        fs = self.en_las_dos()
        for f in (fs[0]["Clase"], fs[1]["Informe"]):
            self.assertEqual((f.propuesta, f.cambia), ("despues", False))
            self.assertIn("la foto de", f.razon)

    def test_una_carpeta_que_solo_la_otra_conoce_no_se_pregunta_aqui(self):
        with self.en(self.laptop):
            self.hijo("Rama vieja", ruta="/ya/no/esta/faro", archivado=True)
            self.assertEqual(self.proponer()["Rama vieja"].propuesta, "archivo")
        self.publicar()
        with self.en(self.servidor):
            f = self.proponer()["Rama vieja"]
            self.assertEqual((f.propuesta, f.maquina, f.cambia), ("alla", "laptop", False))
            _, salida, _ = self.orden()
            self.assertIn("lo que les toca lo dice su máquina (1)", salida)
            self.assertNotIn("hay que preguntarlo", salida)
            self.assertIn("en laptop", salida)

    def test_lo_que_viaja_se_limpia(self):
        bueno = {"vinculo": FARO, "cuenta": True, "retoma": False, "uso": 3}
        self.assertEqual(hilo_unidad.publicado_limpio({**bueno, "otra": 1}), bueno)
        for malo in (None, [], {**bueno, "uso": "3"}, {**bueno, "cuenta": 1}, {"vinculo": FARO}):
            self.assertIsNone(hilo_unidad.publicado_limpio(malo))


class Aplicar(Jerarquia):
    def variados(self) -> None:
        self.hijo("Obra", ruta=f"{FARO}/reuniones", archivado=True, hace=5)
        self.hijo("Pintar", archivado=True, hace=50)
        self.hilo("Molino", sid="s-m", vivo=True, ruta=MOLINO)
        self.hilo("Aspas", sid="s-a", ruta=MOLINO)
        self.est.anotar_abierto_por("Aspas", "Secretaría", "secretaria")  # sin padre puesto: cuelga del que lo abrió
        self.est.colgar("Aspas", "Secretaría")
        self.hijo("Agenda", ruta="", vivo=True)
        self.hijo("Correo", ruta="", vivo=True)
        self.est.anotar_dormido("Correo", {"desde": "2026-12-01T10:00:00", "conversacion": "s-Correo", "panel": "%9",
                                           "ventana": "@9", "tras": 1800, "pedido": False, "atencion": "ninguna"})
        self.hijo("Papeles", ruta="docs", vivo=True)

    def test_cada_uno_a_su_lugar_y_deshacer_lo_devuelve_exacto(self):
        self.variados()
        antes, sesiones = self.foto(), self.est.sesiones()
        fs = self.aplicar()
        self.assertEqual({h for h, f in fs.items() if f.hecho}, {"Obra", "Pintar", "Aspas", "Agenda", "Correo"})
        self.assertEqual({h: self.est.padre(h) for h in ("Obra", "Pintar", "Aspas", "Papeles")},
                         {"Obra": "", "Pintar": "Obra", "Aspas": "Molino", "Papeles": "Secretaría"})
        self.assertEqual(self.est.vinculo("Obra"), FARO)
        self.assertIn("Obra", self.est.archivados())  # archivado estaba: al abrir la unidad se retoma
        suyos = hilo_unidad.cual(self.ctx, self.tel())
        self.assertEqual((suyos[FARO].hilo, suyos[MOLINO].hilo), ("Obra", "Molino"))
        self.assertLessEqual({"Agenda", "Correo"}, self.est.archivados())
        self.assertEqual(sorted(self.mux.cerrados), ["Agenda", "Correo"])
        self.assertEqual(self.est.dormidos(), {})
        self.assertEqual(self.est.sesiones(), sesiones)
        # otra vez: no queda nada que mover
        self.assertFalse([f for f in self.proponer().values() if f.cambia])

        hechos = {x["hilo"]: x for x in jerarquia.deshacer(self.ctx)}
        self.assertEqual({x["error"] for x in hechos.values()}, {""})
        self.assertEqual({h for h, x in hechos.items() if x["ventana"]}, {"Agenda", "Correo"})
        despues = self.foto()
        dormidos, eran = despues.pop("dormidos"), antes.pop("dormidos")
        self.assertEqual(despues, antes)
        # las ventanas que se cerraron vuelven dormidas, con lo que tenían, en su panel nuevo
        self.assertEqual(set(dormidos), {"Agenda", "Correo"})
        nuevo = {"panel", "ventana"}
        self.assertEqual({k: v for k, v in dormidos["Correo"].items() if k not in nuevo},
                         {k: v for k, v in eran["Correo"].items() if k not in nuevo})
        self.assertEqual(dormidos["Agenda"]["conversacion"], "s-Agenda")
        self.assertEqual({n for n, c in self.mux.abiertos if "despertar" in c}, {"Agenda", "Correo"})
        self.assertEqual(jerarquia.deshacer(self.ctx), [])  # una sola vez

    def test_dos_pasadas_se_deshacen_las_dos(self):
        self.hijo("Obra", vivo=True)
        self.hijo("Pintar", archivado=True)
        self.est.anotar_atencion("Obra", Atencion.TRABAJANDO)
        self.hijo("Aspas", ruta=MOLINO, archivado=True)
        antes = self.foto()
        self.assertEqual([h for h, f in self.aplicar().items() if f.hecho], ["Aspas"])
        self.est.anotar_atencion("Obra", Atencion.NINGUNA)
        self.assertEqual({h for h, f in self.aplicar().items() if f.hecho}, {"Obra", "Pintar"})
        self.assertEqual(len(jerarquia.pasadas(self.est)), 2)
        jerarquia.deshacer(self.ctx)
        self.assertEqual(self.foto(), antes)

    def test_lo_que_alguien_cambio_despues_no_se_devuelve(self):
        self.hijo("Obra", ruta=f"{FARO}/reuniones", archivado=True)
        self.aplicar()
        self.est.vincular("Obra", MOLINO)
        (x,) = jerarquia.deshacer(self.ctx)
        self.assertEqual((x["vuelve"], x["quedan"]), (["padre"], ["vinculo"]))
        self.assertEqual((self.est.padre("Obra"), self.est.vinculo("Obra")), ("Secretaría", MOLINO))

    def test_uno_que_se_renombro_se_devuelve_con_su_nombre_nuevo(self):
        self.hijo("Obra", archivado=True, hace=5)
        self.hijo("Pintar", archivado=True, hace=50)
        self.aplicar()
        self.est.renombrar("Obra", "El faro")
        jerarquia.deshacer(self.ctx)
        self.assertEqual({h: self.est.padre(h) for h in ("El faro", "Pintar")}, {"El faro": "Secretaría", "Pintar": "Secretaría"})

    def test_si_su_ventana_no_se_cierra_queda_como_estaba(self):
        self.hijo("Agenda", ruta="", vivo=True)
        antes = self.foto()
        self.mux.falla = True
        (f,) = jerarquia.aplicar(self.ctx)
        self.assertFalse(f.hecho)
        self.assertIn("tmux no quiso", f.error)
        self.assertEqual(self.foto(), antes)
        self.assertEqual(jerarquia.pasadas(self.est), [])

    def test_el_que_empezo_a_trabajar_entre_medio_no_se_cierra(self):
        self.hijo("Agenda", ruta="", vivo=True)
        de_verdad = jerarquia.proponer

        def y_despues_trabaja(*a, **k):
            filas = de_verdad(*a, **k)
            self.est.anotar_atencion("Agenda", Atencion.TRABAJANDO)
            return filas

        with mock.patch.object(jerarquia, "proponer", side_effect=y_despues_trabaja):
            (f,) = jerarquia.aplicar(self.ctx)
        self.assertEqual((f.hecho, f.error, self.mux.cerrados), (False, "está trabajando", []))

    def test_sin_ver_al_multiplexor_no_se_toca_nada(self):
        from telar.mux.base import Ciego

        self.hijo("Agenda", ruta="", vivo=True)
        with mock.patch.object(self.mux, "viva", side_effect=Ciego("tmux no contesta")):
            with self.assertRaises(jerarquia.ErrorDeMigracion):
                jerarquia.aplicar(self.ctx)
            with self.assertRaises(jerarquia.ErrorDeMigracion):
                jerarquia.deshacer(self.ctx)


class LaOrden(Jerarquia):
    def test_por_defecto_solo_dice(self):
        self.hijo("Obra", vivo=True)
        self.hijo("Papeles", ruta="docs", vivo=True)
        antes = self.foto()
        for argv in ([], ["--seco"]):
            codigo, salida, _ = self.orden(*argv)
            self.assertEqual(codigo, 0)
            for x in ("Obra", "pasan a ser el hilo de su proyecto (1)", "Papeles", "no calzan", "nada cambió"):
                self.assertIn(x, salida)
        self.assertEqual(self.foto(), antes)
        d = json.loads(self.orden("--json")[1])
        self.assertEqual((d["aplicado"], d["resumen"]["pm"], d["resumen"]["no-calza"], d["en_otra_maquina"]), (False, 1, 1, 0))
        self.assertEqual({"hilo", "padre", "agente", "maquina", "estado", "carpeta", "unidad", "propuesta", "seria", "pm",
                          "cambia", "razon", "hecho", "error"}, set(d["hilos"][0]))

    def test_si_y_deshacer(self):
        self.hijo("Obra", vivo=True)
        codigo, salida, _ = self.orden("--si")
        self.assertEqual((codigo, self.est.padre("Obra")), (0, ""))
        self.assertIn("1 hilo migrado", salida)
        self.assertIn("vuelve su padre", self.orden("--deshacer", "--seco")[1])
        self.assertEqual(self.est.padre("Obra"), "")
        self.assertEqual(self.orden("--deshacer")[0], 0)
        self.assertEqual(self.est.padre("Obra"), "Secretaría")
        self.assertIn("no hay ninguna", self.orden("--deshacer")[1])

    def test_el_que_abrio_al_pm_cuelga_de_el_en_un_si_y_deshacer_lo_devuelve(self):
        self.hijo("Pintar", vivo=True)
        self.hilo("Faro", sid="s1", vivo=True)
        self.est.anotar_abierto_por("Faro", "Pintar")
        antes = self.foto()
        codigo, salida, error = self.orden("--si")
        self.assertEqual(codigo, 0, error)
        self.assertIn("1 hilo migrado", salida)
        self.assertEqual((self.est.padre("Faro"), self.est.padre("Pintar")), ("", "Faro"))
        self.assertEqual(hilo_unidad.cual(self.ctx, self.tel())[FARO].hilo, "Faro")
        self.assertFalse([f for f in self.proponer().values() if f.cambia])
        self.assertEqual(self.orden("--deshacer")[0], 0)
        self.assertEqual(self.foto(), antes)
        self.assertEqual((self.est.padre("Faro"), self.est.padre("Pintar")), ("", "Secretaría"))

    def test_lo_que_no_va_junto(self):
        for argv in (["--si", "--seco"], ["--si", "--deshacer"], ["--hilo", "Obra"], ["Obra"], ["--deshacer", "--salvo", "x"]):
            self.assertEqual(self.orden(*argv)[0], 2, argv)
        self.assertIn("no es hijo", self.orden("--salvo", "Nadie")[2])


class ElHijoDeUnProyecto(Jerarquia):
    """`telar hilo hijo` desde el hilo de una unidad: el subhilo nace efímero."""

    def setUp(self):
        super().setUp()
        self.hilo("Faro", sid="s1", vivo=True)

    def abrir(self, nombre: str, *argv: str, de: str = "Faro") -> dict:
        with mock.patch("sys.stdout", new_callable=io.StringIO) as out, mock.patch("sys.stderr", new_callable=io.StringIO) as err:
            codigo = orden_hilo.main(["hijo", nombre, "--hilo", de, "--texto", "pinta la torre", "--json", *argv], self.ctx)
        self.assertEqual(codigo, 0, err.getvalue())
        d = json.loads(out.getvalue())
        self.assertEqual(d["efimero"], efimeros.es(efimeros.todos(self.est).get(nombre)))
        self.assertEqual(self.est.padre(nombre), de)
        return d

    def test_nace_efimero_con_su_encargo(self):
        self.assertTrue(self.abrir("Pintar")["efimero"])
        r = efimeros.todos(self.est)["Pintar"]
        self.assertEqual((r["por"], r["arranco"]), ("Faro", False))  # su primer prompt es el encargo, no la persona

    def test_se_puede_pedir_lo_contrario(self):
        self.assertFalse(self.abrir("Pintar", "--no-efimero")["efimero"])

    def test_con_rama_no(self):
        lugar = {"ruta": "/w/x", "carpeta": str(self.faro), "rama": "pintar", "base": "main", "repo": "/r", "desde": "/r"}
        with mock.patch("telar.ramas.crear", return_value=lugar), mock.patch("telar.ramas.sucios", return_value=[]):
            self.assertFalse(self.abrir("Pintar", "--rama")["efimero"])
            self.assertTrue(self.abrir("Lijar", "--rama", "--efimero")["efimero"])

    def test_desde_uno_que_no_es_de_proyecto_como_siempre(self):
        self.hilo("Suelto", sid="s2", vivo=True, ruta="docs")
        self.hilo("Sin nada", sid="s3", vivo=True)
        self.est.desvincular("Sin nada")
        self.assertFalse(self.abrir("A", de="Suelto")["efimero"])
        self.assertFalse(self.abrir("B", de="Sin nada")["efimero"])
        self.assertTrue(self.abrir("C", "--efimero", de="Suelto")["efimero"])
        self.abrir("Pintar")  # y desde un subhilo: cuelga de otro, no es el de la unidad
        self.assertFalse(self.abrir("Lijar", de="Pintar")["efimero"])

    def test_por_la_api(self):
        try:
            from telar import api
        except ImportError:
            self.skipTest("sin el extra serve")
        from telar.servicios import en_proceso

        corrida = en_proceso.Corrida(codigo=0, salida="", error="")
        for dice, espera in ((None, []), (True, ["--efimero"]), (False, ["--no-efimero"])):
            with mock.patch.object(en_proceso, "correr", return_value=corrida) as correr:
                api.post_hilo("hijo", api.PedidoHilo(hilo="Faro", valor="Pintar", efimero=dice), SimpleNamespace(config=None))
            self.assertEqual([a for a in correr.call_args.args[2] if "efimero" in a], espera)


class DesdeUnAgente(Jerarquia):
    """Un agente residente no tiene subhilos: ni los abre ni se le cuelgan."""

    def setUp(self):
        super().setUp()
        self.hilo("Secretaría", sid="s1", ruta="agentes/secretaria", vivo=True)

    def correr(self, *argv: str) -> tuple[int, str]:
        with mock.patch("sys.stdout", new_callable=io.StringIO), mock.patch("sys.stderr", new_callable=io.StringIO) as err:
            codigo = orden_hilo.main([*argv], self.ctx)
        return codigo, err.getvalue()

    def test_hijo_se_niega_y_dice_que_hacer(self):
        codigo, error = self.correr("hijo", "Pintar", "--hilo", "Secretaría", "--texto", "pinta")
        self.assertEqual(codigo, 2)
        self.assertIn("telar mensaje proyecto:<ruta>", error)
        self.assertIn("hazlo tú", error)
        _, error = self.correr("hijo", "Pintar", "--hilo", "Secretaría", "--rama", "--carpeta", FARO)
        self.assertIn(f"proyecto:{FARO} ", error)  # la carpeta de una unidad: se nombra
        self.assertEqual((self.mux.abiertos, self.est.ramas(), efimeros.todos(self.est)), ([], {}, {}))

    def test_tampoco_se_le_cuelga_uno(self):
        self.hilo("Faro", sid="s2", vivo=True)
        self.assertEqual(self.correr("padre", "Secretaría", "--hilo", "Faro")[0], 2)
        self.assertEqual(self.est.padre("Faro"), "")
        self.hijo("Viejo", vivo=True)  # uno de antes de migrar se puede soltar
        self.assertEqual(self.correr("padre", "ninguno", "--hilo", "Viejo")[0], 0)
        self.assertEqual(self.est.padre("Viejo"), "")

    def test_el_de_un_proyecto_y_el_de_una_tarea_del_agente_si(self):
        self.hilo("Faro", sid="s2", vivo=True)
        hijos.abrir_aqui(self.ctx, "secretaria", "Secretaría › T45 Comprar pan", "T45", "/tarea T45")
        for padre in ("Faro", "Secretaría › T45 Comprar pan"):
            self.assertEqual(self.correr("hijo", f"De {padre}", "--hilo", padre, "--texto", "pinta"), (0, ""))
            self.assertEqual(self.est.padre(f"De {padre}"), padre)

    def test_su_contexto_se_lo_dice(self):
        from telar.ordenes import agente as orden_agente

        self.assertIn("No tienes subhilos", "\n".join(orden_agente._como_agente(self.ctx, "Secretaría")))
        hijos.abrir_aqui(self.ctx, "secretaria", "Secretaría › T45 Comprar pan", "T45", "/tarea T45")
        self.assertNotIn("No tienes subhilos", "\n".join(orden_agente._como_agente(self.ctx, "Secretaría › T45 Comprar pan")))

    def test_por_la_api(self):
        try:
            from telar import api
        except ImportError:
            self.skipTest("sin el extra serve")
        with self.assertRaises(ErrorDeServicio) as e:
            api.post_hilo("hijo", api.PedidoHilo(hilo="Secretaría", valor="Pintar", texto="pinta"), self.ctx)
        self.assertIn("no tiene subhilos", str(e.exception))


@unittest.skipUnless(shutil.which("tmux"), "sin tmux")
class EnTmuxDeVerdad(comun.Prueba):
    """Uno transversal, abierto y quieto, se cierra y se archiva; deshacer lo devuelve dormido, y despertarlo retoma su
    conversación. En un tmux propio, con el agente de mentira de test_efimeros."""

    def setUp(self):
        super().setUp()
        self.tmp = Path(tempfile.mkdtemp(prefix="telar-jerarquia-tmux-")).resolve()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        (self.tmp / "tmux").mkdir()
        self.addCleanup(comun.matar_tmux, self.tmp / "tmux")
        agente = self.tmp / "claude"
        agente.write_text(AGENTE)
        agente.chmod(0o755)
        (self.tmp / "agentes" / "secretaria").mkdir(parents=True)
        [(self.tmp / "agentes" / "secretaria" / n).write_text("# Secretaría\n") for n in ("CLAUDE.md", "README.md")]
        ruta = self.tmp / "config.toml"
        ruta.write_text(f'multiplexor = "tmux"\nsesion = "telar-pruebas-jerarquia"\nraiz = "{self.tmp}"\n'
                        f'estado = "{self.tmp / "estado"}"\n[agentes]\ncarpeta = "agentes"\n'
                        f'[agente]\nnombre = "claude-code"\ncarpeta = "{self.tmp}"\n[hilos]\ndormir_tras = "30m"\n')
        entorno = mock.patch.dict(os.environ, {"TMUX_TMPDIR": str(self.tmp / "tmux"), "TELAR_CONFIG": str(ruta),
                                               "CLAUDE_CONFIG_DIR": str(self.tmp / "claude-config"), "TELAR_CLAUDE": str(agente)})
        entorno.start()
        self.addCleanup(entorno.stop)
        os.environ.pop("TMUX", None)
        from telar import perfil as mod_perfil
        from telar.mux.tmux import Tmux

        self.config = mod_config.cargar(ruta)
        self.ctx = SimpleNamespace(config=self.config, perfil=mod_perfil.Perfil())
        self.mux = Tmux(self.config)
        self.mux.tejer()
        self.est = mod_estado.abrir(self.config)
        dormir._LEIDAS.clear()

    def pantalla(self, nombre: str, texto: str, plazo: float = 15) -> None:
        fin, visto = time.time() + plazo, ""
        while time.time() < fin:
            ventana = next((h.id for h in self.mux.hilos() if h.nombre == nombre), None)
            if ventana is not None:
                visto = self.mux.capturar_pane(str(self.mux.panes(ventana)[0].id), 40) or ""
                if texto in visto:
                    return
            time.sleep(0.1)
        self.fail(f"«{texto}» no apareció en «{nombre}»:\n{visto}")

    def test_se_cierra_se_archiva_y_vuelve_dormido(self):
        from telar.agente import lanzar

        lanz = lanzar.para_hilo(self.config, "Agenda", None, "revisa la agenda")
        self.mux.crear_tab("Agenda", ruta=lanz.carpeta, comando=lanz.comando, foco=False)
        lanzar.anotar(self.config, "Agenda", lanz, self.mux)
        self.pantalla("Agenda", "agente:")
        sid = self.est.sesiones()["Agenda"][0]
        archivo = self.tmp / "claude-config" / "projects" / "p" / f"{sid}.jsonl"
        archivo.parent.mkdir(parents=True)
        archivo.write_text('{"type":"user","message":{"content":"revisa la agenda"}}\n')
        self.est.colgar("Agenda", "Secretaría")
        (f,) = jerarquia.aplicar(self.ctx)
        self.assertEqual((f.propuesta, f.hecho, f.error), ("archivo", True, ""), f.razon)
        self.assertNotIn("Agenda", [h.nombre for h in self.mux.hilos()])
        self.assertIn("Agenda", self.est.archivados())
        self.assertTrue(archivo.exists())

        (x,) = jerarquia.deshacer(self.ctx)
        self.assertEqual((x["ventana"], x["error"]), ("dormida", ""))
        self.assertNotIn("Agenda", self.est.archivados())
        self.pantalla("Agenda", "duerme desde")
        self.assertEqual(dormir.ordenar(self.config, _comun.tejer(self.ctx, con_ficha=False)), [])  # el nodo lo reconoce
        self.assertIn(sid[:8], dormir.despertar(self.config, "Agenda", mux=self.mux))
        self.pantalla("Agenda", "agente:")


if __name__ == "__main__":
    unittest.main()
