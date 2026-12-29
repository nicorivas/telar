"""El hilo de una unidad (telar.hilo_unidad) y abrirla: ir a él, retomarlo con su conversación, aquí o en su máquina, o
abrirle uno que arranca con sus tareas. Con un multiplexor falso y las conversaciones en una carpeta de juguete."""

from __future__ import annotations

import dataclasses
import io
import json
import os
import sys
import time
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_tareas_de_carpeta import Dos  # noqa: E402

from telar import efimeros, hilo_unidad  # noqa: E402
from telar import config as mod_config  # noqa: E402
from telar import estado as mod_estado  # noqa: E402
from telar.modelo import Hilo  # noqa: E402
from telar.ordenes import _comun, proyectos  # noqa: E402
from telar.servicios import ErrorDeServicio, actuar, atajos, mandar  # noqa: E402

FARO = "obras/proyectos/faro"


class FalsoMux:
    """Una ventana por hilo: lo que se abre y adónde se va queda anotado."""

    nombre = "falso"

    def __init__(self):
        self.ventanas: dict[str, str] = {}
        self.abiertos: list[tuple[str, str]] = []
        self.idas: list[str] = []
        self.escritos: list[tuple] = []

    def viva(self):
        return True

    def huella(self):
        return ""

    def hilos(self):
        return [Hilo(id=v, nombre=n) for v, n in self.ventanas.items()]

    def activo(self):
        return None

    def panes(self, tab=None):
        return [SimpleNamespace(id=f"%{v[1:]}", tab=v, pid=None, flotante=False, terminado=False) for v in self.ventanas
                if tab in (None, v)]

    def crear_tab(self, nombre, ruta=None, comando=None, foco=True):
        id = f"@{len(self.ventanas) + 1}"
        self.ventanas[id] = nombre
        self.abiertos.append((nombre, " ".join(comando or [])))
        return Hilo(id=id, nombre=nombre)

    def crear(self, nombre, ruta=None, comando=None):
        return self.crear_tab(nombre, ruta=ruta, comando=comando)

    def ir(self, id):
        self.idas.append(self.ventanas[id])

    def escribir(self, id, texto, enviar=False):
        self.escritos.append((self.ventanas[id], texto, enviar))


class Unidad(Dos):
    def setUp(self):
        super().setUp()
        self.claude = self.casa.parent / "claude"
        entorno = mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": str(self.claude)})
        entorno.start()
        self.addCleanup(entorno.stop)
        self.ctx.config = dataclasses.replace(self.ctx.config, agente=dataclasses.replace(
            self.ctx.config.agente, nombre="claude-code"))
        self.est = mod_estado.abrir(self.ctx.config)
        self.mux = FalsoMux()
        parche = mock.patch.object(_comun, "obtener_mux", return_value=self.mux)
        parche.start()
        self.addCleanup(parche.stop)

    def conversacion(self, sid: str) -> None:
        archivo = self.claude / "projects" / "p" / f"{sid}.jsonl"
        archivo.parent.mkdir(parents=True, exist_ok=True)
        archivo.write_text('{"type":"user","message":{"content":"hola"}}\n')

    def hilo(self, nombre: str, *, sid: str = "", vivo: bool = False, archivado: bool = False, hace: float = 0,
             ruta: str = FARO) -> None:
        """Un hilo vinculado a la unidad, con su conversación en disco si se da, usado hace `hace` horas."""
        self.est.vincular(nombre, ruta)
        if sid:
            self.conversacion(sid)
            self.est.anotar_sesion(nombre, sid)
        if hace:
            self.est.anotar_actividad(nombre, datetime.now() - timedelta(hours=hace))
        if vivo:
            self.mux.ventanas[f"@{len(self.mux.ventanas) + 1}"] = nombre
        if archivado:
            self.est.archivar(nombre)

    def con_bus(self, **ajenos) -> None:
        """Con bus, y lo que las otras máquinas publican de sus hilos."""
        self.ctx.config = dataclasses.replace(self.ctx.config, bus=mod_config.Bus(url="nats://ejemplo:4222", maquina="laptop"))
        self.est.guardar_ajenos(ajenos)

    def tel(self):
        return _comun.tejer(self.ctx, con_ficha=False)

    def abrir(self, **kw) -> dict:
        return proyectos.abrir(self.ctx, self.tel(), FARO, **kw)

    def fila(self) -> dict:
        return next(p for p in proyectos.listar(self.ctx, self.tel()) if p["ruta"] == FARO)


class UnaIdea(Unidad):
    """Una idea es un archivo del backlog de su producto, que el perfil no declara: se abre igual."""

    ARCHIVO = f"{FARO}/backlog/I01.md"

    def setUp(self):
        super().setUp()
        self.escribir({"casa/.telar/productos.yaml": "productos:\n  arquetipo: proyecto\n  nombre: obras\n",
                       f"casa/{self.ARCHIVO}": "---\ntitulo: Lámpara nueva\nestado: idea\n---\nMás luz.\n"})

    def abrir_idea(self, cual: str = f"idea:{FARO}/I01", **kw) -> dict:
        return proyectos.abrir(self.ctx, self.tel(), cual, **kw)

    def idea(self) -> dict:
        from telar import productos

        return next(i for p in productos.listar(self.ctx)["productos"] for i in p["ideas"])

    def test_sin_hilo_uno_nuevo_en_la_carpeta_de_su_producto(self):
        self.assertEqual((self.idea()["hilo"], self.idea()["vivo"]), ("", False))
        with mock.patch.object(self.mux, "crear_tab", wraps=self.mux.crear_tab) as crear:
            r = self.abrir_idea()
        self.assertEqual((r["hilo"], r["hecho"], r["ruta"]), ("I01 Lámpara nueva", "abierto", self.ARCHIVO))
        self.assertEqual(crear.call_args.kwargs["ruta"], self.faro)
        self.assertTrue(r["mensaje"].startswith(f"Carga la idea «Lámpara nueva» (idea:{FARO}/I01): lee "), r["mensaje"])
        self.assertEqual(self.est.vinculos()["I01 Lámpara nueva"], self.ARCHIVO)
        # es el de la idea, y no el de su producto
        self.assertEqual((self.idea()["hilo"], self.idea()["vivo"], self.idea()["hilo_en"]), ("I01 Lámpara nueva", True, ""))
        self.assertEqual(self.fila()["hilo"], "")
        self.assertEqual(self.abrir_idea()["hecho"], "ya estaba")
        self.assertEqual(self.abrir_idea(self.ARCHIVO)["hecho"], "ya estaba", "por su archivo es la misma")

    def test_el_cerrado_se_retoma_en_la_carpeta_de_su_producto(self):
        self.hilo("Lámpara", sid="s-lampara", archivado=True, ruta=self.ARCHIVO)
        self.assertEqual((self.idea()["hilo"], self.idea()["vivo"]), ("Lámpara", False))
        with mock.patch.object(self.mux, "crear_tab", wraps=self.mux.crear_tab) as crear:
            r = self.abrir_idea()
        self.assertEqual((r["hilo"], r["hecho"]), ("Lámpara", "retomado"))
        self.assertIn("--resume s-lampara", self.mux.abiertos[0][1])
        self.assertEqual(crear.call_args.kwargs["ruta"], self.faro)

    def test_donde_trabaja(self):
        from telar import dormir

        self.hilo("Lámpara", ruta=self.ARCHIVO)
        self.assertEqual(dormir._carpeta_hilo(self.ctx.config, self.est, "Lámpara"), self.faro)
        raiz = Path(self.ctx.config.raiz)
        self.assertEqual(hilo_unidad.carpeta(self.ctx.config, self.faro), self.faro)
        self.assertIsNone(hilo_unidad.carpeta(self.ctx.config, raiz / "docs/borrador.md"), "un archivo que no es una idea")
        self.assertIsNone(hilo_unidad.carpeta(self.ctx.config, None))
        self.assertEqual(hilo_unidad.relativa_de_trabajo(self.ctx.config, self.ARCHIVO), FARO)
        self.assertEqual(hilo_unidad.relativa_de_trabajo(self.ctx.config, "docs/borrador.md"), "docs/borrador.md")

    def test_una_que_no_existe(self):
        for cual in (f"idea:{FARO}/I09", "idea:docs/I01", f"{FARO}/backlog/I09.md", "idea:"):
            with self.subTest(cual), self.assertRaises(ValueError):
                self.abrir_idea(cual)

    def test_el_doctor_no_avisa_de_su_vinculo(self):
        from telar.ordenes import doctor

        self.hilo("Lámpara", ruta=self.ARCHIVO, vivo=True)
        self.assertFalse([r for r in doctor._vinculos(self.ctx) if "no declara" in str(r)])


class Abrir(Unidad):
    def test_uno_abierto_se_va_a_el(self):
        self.hilo("Faro", sid="s1", vivo=True)
        r = self.abrir(texto="revisa el plano")
        self.assertEqual((r["hilo"], r["hecho"], r["mensaje"], r["maquina"]), ("Faro", "ya estaba", "", ""))
        self.assertEqual((self.mux.idas, self.mux.abiertos, self.mux.escritos), (["Faro"], [], []))

    def test_uno_dormido_esta_abierto(self):
        self.hilo("Faro", sid="s1", vivo=True)
        self.est.anotar_dormido("Faro", {"desde": "2026-12-01T10:00:00", "conversacion": "s1"})
        r = self.abrir()
        self.assertEqual((r["hilo"], r["hecho"]), ("Faro", "ya estaba"))
        self.assertEqual((self.mux.idas, self.mux.abiertos), (["Faro"], []))

    def test_uno_archivado_se_retoma_con_su_conversacion_y_no_se_le_dice_nada(self):
        self.hilo("El faro viejo", sid="s-faro", archivado=True)
        r = self.abrir()
        self.assertEqual((r["hilo"], r["hecho"], r["mensaje"]), ("El faro viejo", "retomado", ""))
        (nombre, comando), = self.mux.abiertos
        self.assertEqual(nombre, "El faro viejo")
        self.assertIn("--resume s-faro", comando)
        self.assertNotIn("--session-id", comando)
        self.assertNotIn("Carga el proyecto", comando)
        self.assertNotIn("tareas abiertas", comando)
        self.assertNotIn("El faro viejo", self.est.archivados())
        self.assertEqual(self.est.sesiones()["El faro viejo"], ("s-faro",))
        self.assertEqual(self.mux.idas[-1], "El faro viejo")

    def test_uno_cerrado_sin_archivar_tambien(self):
        self.hilo("Faro", sid="s-faro")
        self.assertEqual(self.abrir()["hecho"], "retomado")
        self.assertIn("--resume s-faro", self.mux.abiertos[0][1])

    def test_con_texto_es_el_primer_mensaje_del_que_se_retoma(self):
        self.hilo("Faro", sid="s-faro", archivado=True)
        r = self.abrir(texto="--revisa el plano")
        self.assertEqual((r["hecho"], r["mensaje"]), ("retomado", "--revisa el plano"))
        self.assertIn("--resume s-faro '--revisa el plano'", self.mux.abiertos[0][1].replace("'\"'\"'", "'"))

    def test_sin_ninguno_uno_nuevo_con_las_tareas_abiertas(self):
        r = self.abrir()
        self.assertEqual((r["hilo"], r["hecho"]), ("faro", "abierto"))
        self.assertTrue(r["mensaje"].startswith("Carga el proyecto Faro: lee "), r["mensaje"])
        # la suya, y no la que no es de ninguna unidad (T7)
        self.assertTrue(r["mensaje"].endswith("\n\nSus tareas abiertas: far-3f9a «Pintar la torre: dos manos»."), r["mensaje"])
        self.assertIn("--session-id", self.mux.abiertos[0][1])
        self.assertIn("far-3f9a", self.mux.abiertos[0][1])
        self.assertEqual(self.est.vinculos()["faro"], FARO)
        # y es el de la unidad desde ahora
        self.assertEqual((self.fila()["hilo"], self.fila()["vivo"]), ("faro", True))

    def test_uno_sin_conversacion_no_se_retoma(self):
        self.hilo("faro", archivado=True)
        r = self.abrir()
        self.assertEqual((r["hilo"], r["hecho"]), ("faro", "abierto"), "con su mismo nombre: es el mismo hilo volviendo")
        self.assertIn("Sus tareas abiertas", r["mensaje"])
        self.assertNotIn("faro", self.est.archivados())

    def test_una_anotada_que_ya_no_esta_en_disco_es_como_no_tenerla(self):
        self.est.vincular("faro", FARO)
        self.est.anotar_sesion("faro", "s-perdida")
        self.assertEqual(self.fila()["hilo"], "", "la lista no promete retomar lo que no está")
        r = self.abrir()
        self.assertEqual((r["hilo"], r["hecho"]), ("faro", "abierto"))
        self.assertIn("Sus tareas abiertas", r["mensaje"])

    def test_con_texto_el_nuevo_arranca_con_eso_y_nada_mas(self):
        self.assertEqual(self.abrir(texto="mide la torre")["mensaje"], "mide la torre")

    def test_un_pedido_va_despues_del_primer_mensaje_de_siempre(self):
        """El pedido de otro hilo (telar.servicios.mandar) no reemplaza el mensaje que carga la unidad: va después. Sin
        foco, la ventana de la persona no se mueve."""
        with mock.patch.object(self.mux, "crear_tab", wraps=self.mux.crear_tab) as crear:
            r = self.abrir(pedido="[pedido de molino]\nmide la torre", foco=False)
        self.assertEqual((r["hilo"], r["hecho"]), ("faro", "abierto"))
        self.assertTrue(r["mensaje"].startswith("Carga el proyecto Faro"), r["mensaje"])
        self.assertTrue(r["mensaje"].endswith("\n\n[pedido de molino]\nmide la torre"), r["mensaje"])
        self.assertFalse(crear.call_args.kwargs["foco"])
        self.assertEqual(self.mux.idas, [])

    def test_un_pedido_retoma_el_archivado_con_el_pedido(self):
        self.hilo("Faro", sid="s1", archivado=True)
        with mock.patch.object(proyectos, "_retomar") as retomar:
            r = self.abrir(pedido="mide la torre", foco=False)
        self.assertEqual((r["hilo"], r["hecho"], r["mensaje"]), ("Faro", "retomado", "mide la torre"))
        self.assertEqual(retomar.call_args.args[1:], ("Faro", "mide la torre"))

    def test_abrir_la_unidad_de_un_pedido_la_deja_sin_padre(self):
        """`actuar.abrir_unidad`, lo que usa un pedido a `proyecto:…` sin hilo: el de la unidad, sin colgar del hilo que
        lo pidió, aunque se sepa quién lo abrió."""
        os.environ["TELAR_HILO"] = "molino"
        self.addCleanup(os.environ.pop, "TELAR_HILO", None)
        hecho = actuar.abrir_unidad(self.ctx, f"proyecto:{FARO}", "mide la torre", foco=False)
        self.assertEqual((hecho.destino, hecho.como), ("faro", "abierto"))
        self.assertTrue(hecho.prompt.endswith("mide la torre"))
        self.assertEqual(self.est.padre("faro"), "")
        self.assertEqual(self.est.abiertos_por()["faro"]["por"], "molino")
        self.assertEqual(hilo_unidad.elegir(self.ctx, self.tel(), FARO).hilo, "faro", "es el de la unidad")
        # ya abierto: se dice, y lo pedido se le manda aparte
        self.assertEqual(actuar.abrir_unidad(self.ctx, f"proyecto:{FARO}", "otra", foco=False).como, "hilo")
        with self.assertRaises(ErrorDeServicio):
            actuar.abrir_unidad(self.ctx, "tarea:T7", "x")  # una tarea sin proyecto

    def test_sin_poder_leer_las_tareas_se_abre_igual(self):
        with mock.patch.object(proyectos, "tareas_de", side_effect=OSError("no se pudo")):
            r = self.abrir()
        self.assertEqual(r["hecho"], "abierto")
        self.assertTrue(r["mensaje"].startswith("Carga el proyecto Faro"))
        self.assertNotIn("tareas", r["mensaje"])

    def test_nuevo_abre_otro_aparte_y_no_tapa_la_conversacion_del_suyo(self):
        self.hilo("faro", sid="s-faro", archivado=True)
        r = self.abrir(nuevo=True)
        self.assertEqual((r["hilo"], r["hecho"]), ("faro 2", "abierto"))
        self.assertEqual(self.est.sesiones()["faro"], ("s-faro",))
        self.assertIn("faro", self.est.archivados())

    def test_el_que_abrio_un_agente_es_el_de_la_unidad(self):
        """`telar mensaje proyecto:…` desde otro hilo (también con `--abrir`, o la página) anota quién lo abrió, pero no lo
        cuelga: es de primer nivel, y la próxima vez es ese, no otro."""
        os.environ["TELAR_HILO"] = "molino"
        self.addCleanup(os.environ.pop, "TELAR_HILO", None)
        self.assertEqual(self.abrir()["hecho"], "abierto")
        self.assertEqual((self.est.padre("faro"), self.est.abiertos_por()["faro"]["por"]), ("", "molino"))
        # la barra y la ficha (`telar hilos --json`) no lo muestran como su hijo, y lo que viaja a otras máquinas tampoco
        tel = self.tel()
        fila = _comun.json_hilo(tel.por_nombre("faro"), tel, con_ficha=False)
        self.assertEqual((fila["padre"], fila["abierto_por"]["por"]), ("", "molino"))
        self.assertNotIn("faro", self.est.padres_efectivos())
        self.assertNotIn("faro", self.est.hijos("molino"))
        # uno efímero que abrió (un trabajo suyo, no el de la unidad) sí cuelga de él
        self.est.vincular("Pintar", FARO)
        self.est.anotar_abierto_por("Pintar", "molino")
        efimeros.anotar(self.est, "Pintar", por="molino")
        self.assertEqual(self.est.padre("Pintar"), "molino")
        self.assertEqual((self.abrir()["hilo"], self.abrir()["hecho"]), ("faro", "ya estaba"))

    def test_algo_que_no_es_una_unidad(self):
        with self.assertRaises(ValueError):
            proyectos.abrir(self.ctx, self.tel(), "obras/nada")


class Cual(Unidad):
    def test_dos_abiertos_gana_el_de_actividad_mas_reciente_y_doctor_avisa(self):
        self.hilo("Faro uno", sid="s1", vivo=True, hace=5)
        self.hilo("Faro dos", sid="s2", vivo=True, hace=1)
        self.assertEqual(self.abrir()["hilo"], "Faro dos")
        self.assertEqual(self.fila()["hilo"], "Faro dos")
        from telar.ordenes import doctor

        (r,) = doctor._hilos_por_unidad(self.ctx)
        self.assertEqual(r["estado"], doctor.AVISO)
        self.assertEqual(r["dice"], f"la unidad {FARO} tiene 2 hilos: «Faro dos», «Faro uno»")
        self.assertEqual(len(self.mux.ventanas), 2, "no cierra ninguno")

    def test_con_uno_solo_doctor_no_avisa(self):
        self.hilo("Faro", sid="s1", vivo=True)
        self.hilo("Faro viejo", sid="s2", archivado=True)
        from telar.ordenes import doctor

        self.assertEqual([r["estado"] for r in doctor._hilos_por_unidad(self.ctx)], [doctor.OK])

    def test_dos_archivados_el_usado_mas_recientemente_que_tenga_conversacion(self):
        self.hilo("Faro uno", sid="s1", archivado=True, hace=50)
        self.hilo("Faro dos", sid="s2", archivado=True, hace=20)
        self.hilo("Faro tres", archivado=True, hace=1)
        self.assertEqual((self.fila()["hilo"], self.fila()["vivo"]), ("Faro dos", False))
        self.assertEqual(self.abrir()["hilo"], "Faro dos")

    def test_el_abierto_gana_al_archivado_aunque_sea_mas_viejo(self):
        self.hilo("Faro uno", sid="s1", vivo=True, hace=50)
        self.hilo("Faro dos", sid="s2", archivado=True, hace=1)
        self.assertEqual(self.abrir()["hilo"], "Faro uno")

    def test_no_cuentan_los_hijos_las_ramas_los_efimeros_ni_los_de_un_agente(self):
        for nombre in ("Hijo", "Con rama", "Efímero", "De un agente"):
            self.hilo(nombre, sid=f"s-{nombre[0]}", vivo=True, hace=1)
        self.est.colgar("Hijo", "Molino")
        self.est.anotar_rama("Con rama", {"rama": "pintura", "base": "main", "ruta": "/x", "carpeta": "/x"})
        efimeros.anotar(self.est, "Efímero", por="Molino")
        agente = SimpleNamespace(clave="vigia", icono="V", publico=False, hilos=("De un agente",), nombre="Vigía",
                                 carpeta=self.casa / "agentes" / "vigia")
        with mock.patch("telar.agentes.descubrir", return_value=[agente]):
            tel = self.tel()
            self.assertEqual(hilo_unidad.candidatos(self.ctx, tel), {})
            self.assertEqual({h.nombre: _comun.json_hilo(h, tel, con_ficha=False)["de_unidad"] for h in tel.hilos},
                             {"Hijo": False, "Con rama": False, "Efímero": False, "De un agente": False})
            # con el suyo archivado, es ese el que se retoma: el hijo abierto en la misma carpeta no lo tapa
            self.hilo("Faro", sid="s-faro", archivado=True, hace=90)
            self.assertEqual((self.fila()["hilo"], self.fila()["vivo"]), ("Faro", False))
            self.assertEqual((self.abrir()["hilo"], self.mux.abiertos[0][0]), ("Faro", "Faro"))

    def test_un_hijo_con_el_nombre_de_la_carpeta_no_le_presta_el_nombre(self):
        self.hilo("faro", archivado=True)
        self.est.colgar("faro", "Molino")
        self.assertEqual(self.abrir()["hilo"], "faro 2")


class DeOtraMaquina(Unidad):
    def publicado(self, **mas) -> dict:
        return {"maquina": "servidor", "dueno": "servidor", "vinculo": FARO, "conversacion": "s-alla", "archivado": True,
                "padre": "", **mas}

    def alcance(self, *, fuera: bool):
        from telar import alcance

        return mock.patch("telar.alcance.de", return_value=alcance.Alcance(
            maquina="servidor", conocida=True, en_linea=not fuera, recibido=time.time() - 900))

    def test_se_retoma_alla(self):
        """El archivado aquí, y el que aquí no se conoce más que por lo que publica su dueño."""
        for conocido in (True, False):
            with self.subTest(conocido=conocido):
                self.con_bus(Faro=self.publicado())
                if conocido:
                    self.est.vincular("Faro", FARO)
                    self.est.archivar("Faro")
                else:
                    self.est.desvincular("Faro")
                self.assertEqual((self.fila()["hilo"], self.fila()["vivo"], self.fila()["hilo_en"]), ("Faro", False, "servidor"))
                with self.alcance(fuera=False), mock.patch("telar.bus.pedir", return_value={"ok": True, "codigo": 0}) as pedir:
                    r = self.abrir()
                self.assertEqual((r["hilo"], r["hecho"], r["maquina"], r["mensaje"]), ("Faro", "retomado", "servidor", ""))
                self.assertEqual(pedir.call_args.args[1:], ("servidor", "hilo", {"argv": ["retomar", "--hilo", "Faro"]}))
                self.assertEqual(self.mux.abiertos, [], "aquí no se abre nada")

    def test_con_su_maquina_fuera_dice_que_se_puede_seguir_aqui(self):
        self.con_bus(Faro=self.publicado())
        for aqui, dice in (({"bytes": 1}, "telar hilo seguir «Faro»"), (None, "vuelve cuando vuelva servidor")):
            with self.alcance(fuera=True), mock.patch("telar.seguir.revisar", return_value={"aqui": aqui}), \
                    mock.patch("telar.bus.pedir") as pedir, self.assertRaises(ErrorDeServicio) as e:
                atajos.abrir_unidad(self.ctx, FARO)
            self.assertEqual(e.exception.codigo, 409)
            self.assertIn(dice, str(e.exception))
            pedir.assert_not_called()
        self.assertEqual(self.mux.abiertos, [])

    def test_un_hijo_de_alla_no_cuenta(self):
        self.con_bus(Faro=self.publicado(padre="Molino"))
        self.assertEqual((self.fila()["hilo"], self.fila()["hilo_en"]), ("", ""))

    def test_lo_que_se_le_pide_va_a_su_casilla(self):
        self.con_bus(Faro=self.publicado())
        a = actuar.adonde(self.ctx, f"proyecto:{FARO}")
        self.assertEqual((a.destino, a.como, a.maquina), ("Faro", "bus", "servidor"))
        with mock.patch("telar.bus.enviar") as enviar, \
                mock.patch("telar.ordenes.mensaje.despertar", return_value={"despertado": "archivado"}):
            r = actuar.actuar(self.ctx, f"proyecto:{FARO}", nota="mide la torre")
        self.assertEqual((r.destino, r.como, r.maquina), ("Faro", "retomado", "servidor"))
        self.assertEqual(enviar.call_args.args[1], "Faro")


class LoQueSeLePide(Unidad):
    def test_a_uno_archivado_llega_una_vez_como_su_primer_mensaje(self):
        self.hilo("Faro", sid="s-faro", archivado=True)
        a = actuar.adonde(self.ctx, f"proyecto:{FARO}")
        self.assertEqual((a.destino, a.como, a.carpeta), ("Faro", "dormido", FARO))
        r = actuar.actuar(self.ctx, f"proyecto:{FARO}", nota="mide la torre")
        self.assertEqual((r.destino, r.como), ("Faro", "retomado"))
        self.assertIn("mide la torre", self.mux.abiertos[0][1])
        self.assertEqual((len(self.mux.abiertos), self.mux.escritos), (1, []), "no se le escribe además")

    def test_sin_pedirle_nada_telar_mensaje_dice_que_lo_retomo(self):
        self.hilo("Faro", sid="s-faro", archivado=True)
        r = mandar._ir_al_proyecto(self.ctx, f"proyecto:{FARO}", "", nuevo=False, abrir=True)
        self.assertEqual((r.destino, r.como, r.prompt, r.maquina), ("Faro", "retomado", "", ""))


class UnaTarea(Unidad):
    """Lo que se pide sobre una tarea de una unidad va al hilo de esa unidad (`[mensaje] pedido_abre_hilo`), desde donde
    sea: la página (`actuar`, con su dirección o con su fila) y `telar pendiente` (`llevar`)."""

    TAREA = "tarea:far-3f9a"

    def apagar(self):
        self.ctx.config = dataclasses.replace(self.ctx.config, mensaje_pedido_abre_hilo=False)

    def test_sin_hilo_le_abre_el_de_su_proyecto(self):
        os.environ["TELAR_HILO"] = "molino"
        self.addCleanup(os.environ.pop, "TELAR_HILO", None)
        general = SimpleNamespace(nombre="Secretaría", clave="secretaria")
        with mock.patch("telar.ordenes.pendiente._agente_general", return_value=general):  # ya no va a él
            a = actuar.adonde(self.ctx, self.TAREA)
            self.assertEqual((a.destino, a.como, a.carpeta), ("", "abrir", FARO))
            r = actuar.actuar(self.ctx, self.TAREA, nota="mide la torre")
        self.assertEqual((r.destino, r.como), ("faro", "abierto"))
        (nombre, comando), = self.mux.abiertos
        self.assertIn("Carga el proyecto Faro", comando)
        self.assertIn("mide la torre [contexto: Pintar la torre: dos manos · tarea:far-3f9a", comando)
        self.assertEqual((self.est.padre("faro"), self.est.vinculos()["faro"], self.mux.escritos), ("", FARO, []))
        self.assertEqual(hilo_unidad.elegir(self.ctx, self.tel(), FARO).hilo, "faro")
        self.assertIn("instrucción a «faro»: mide la torre", self.archivo("far-3f9a"))

    def test_llevarla_desde_la_pagina_con_su_fila(self):
        """«Veamos T84»: la página manda la fila, sin dirección y con `escribir`."""
        from telar.ordenes import pendiente

        fila = pendiente._buscar(self.ctx, self.tel(), "far-3f9a")
        r = actuar.actuar(self.ctx, "", fila=fila, escribir=True)
        self.assertEqual((r.destino, r.como), ("faro", "abierto"))
        self.assertIn("Carga el proyecto Faro", self.mux.abiertos[0][1])
        # ya abierto: se le escribe, sin mandar
        r = actuar.actuar(self.ctx, "", fila=fila, escribir=True)
        self.assertEqual((r.destino, r.como), ("faro", "escrito"))
        self.assertEqual((len(self.mux.abiertos), self.mux.escritos), (1, [("faro", "Pintar la torre: dos manos", False)]))

    def test_archivado_lo_retoma(self):
        self.hilo("El faro viejo", sid="s-faro", archivado=True)
        self.assertEqual(actuar.adonde(self.ctx, self.TAREA).como, "dormido")
        r = actuar.actuar(self.ctx, self.TAREA, nota="mide la torre")
        self.assertEqual((r.destino, r.como), ("El faro viejo", "retomado"))
        (_, comando), = self.mux.abiertos
        self.assertIn("--resume s-faro", comando)
        self.assertIn("mide la torre", comando)
        self.assertNotIn("El faro viejo", self.est.archivados())

    def test_en_otra_maquina_va_a_su_casilla_y_lo_despierta(self):
        self.con_bus(Faro={"maquina": "servidor", "vivo": False, "vinculo": FARO, "conversacion": "s-alla"})
        a = actuar.adonde(self.ctx, self.TAREA)
        self.assertEqual((a.destino, a.como, a.maquina), ("Faro", "bus", "servidor"))
        with mock.patch("telar.bus.enviar") as enviar, \
                mock.patch("telar.ordenes.mensaje.despertar", return_value={"despertado": "archivado"}) as despertar:
            r = actuar.actuar(self.ctx, self.TAREA, nota="mide la torre")
        self.assertEqual((r.destino, r.como, r.maquina), ("Faro", "retomado", "servidor"))
        self.assertEqual((enviar.call_args.args[1], despertar.call_args.args[1]), ("Faro", "Faro"))
        # con esa máquina fuera de línea, el aviso dice que espera: de la tarea y del proyecto
        for direccion in (self.TAREA, f"proyecto:{FARO}"):
            with self.subTest(direccion), mock.patch("telar.bus.enviar"), \
                    mock.patch("telar.ordenes.mensaje.despertar", return_value={"en_cola": "servidor fuera de línea"}):
                self.assertIn("fuera de línea", actuar.actuar(self.ctx, direccion, nota="mide la torre").aviso)
        self.assertEqual(self.mux.abiertos, [])

    def test_vivo_se_le_escribe(self):
        self.hilo("Faro", sid="s1", vivo=True)
        r = actuar.actuar(self.ctx, self.TAREA, nota="mide la torre")
        self.assertEqual((r.destino, r.como, self.mux.abiertos), ("Faro", "enviado", []))
        self.assertEqual(self.mux.escritos[0][0], "Faro")

    def test_una_casilla_es_de_la_unidad_de_su_documento(self):
        self.assertEqual(actuar.unidad_de(self.ctx, actuar._objeto(self.ctx, "tarea:c-1a2b3c", None)), FARO)

    def test_sin_proyecto_de_un_agente_o_apagada_como_antes(self):
        self.assertEqual(actuar.unidad_de(self.ctx, actuar._objeto(self.ctx, "tarea:T7", None)), "")
        objeto = actuar._objeto(self.ctx, self.TAREA, None)
        self.assertEqual(actuar.unidad_de(self.ctx, objeto), FARO)
        antes = self.ctx.config
        self.ctx.config = dataclasses.replace(antes, agentes_carpeta="obras/proyectos")
        self.assertEqual(actuar.unidad_de(self.ctx, objeto), "", "la carpeta de un agente no es un proyecto")
        self.ctx.config = antes
        self.apagar()
        self.assertEqual(actuar.unidad_de(self.ctx, objeto), "")
        with mock.patch("telar.ordenes.pendiente._agente_general", return_value=SimpleNamespace(nombre="Secretaría")):
            self.assertEqual(actuar.adonde(self.ctx, self.TAREA).destino, "Secretaría")

    def test_nuevo_es_un_hilo_aparte(self):
        self.hilo("Faro", sid="s1", vivo=True)
        r = actuar.actuar(self.ctx, self.TAREA, nota="mide la torre", nuevo=True)
        self.assertNotEqual(r.destino, "Faro")
        self.assertNotIn("Carga el proyecto", self.mux.abiertos[0][1])


class UnaTareaDeUnaIdea(UnaIdea):
    """La que nació de una idea va al hilo de esa idea, y no al de su producto."""

    def test_va_al_hilo_de_la_idea(self):
        from telar.ordenes import pendiente

        self.escribir({"casa/tareas/T8.md": f"---\ntitulo: Comprar la lámpara\nestado: activa\nproyecto: {FARO}\n"
                                            f"origen: idea:{FARO}/I01\n---\n"})
        self.hilo("Faro", sid="s1", vivo=True)
        fila = pendiente._buscar(self.ctx, self.tel(), "T8")
        self.assertEqual(fila["idea"], f"idea:{FARO}/I01")
        for a in (actuar.adonde(self.ctx, "tarea:T8"), actuar.adonde(self.ctx, "", fila=fila)):
            self.assertEqual((a.destino, a.como, a.carpeta), ("", "abrir", FARO))
        r = actuar.actuar(self.ctx, "tarea:T8", nota="cotízala")
        self.assertEqual((r.destino, r.como), ("I01 Lámpara nueva", "abierto"))
        self.assertIn("Carga la idea", self.mux.abiertos[0][1])


class LaUltimaConversacion(Unidad):
    def evento(self, nombre: str, sid: str, **mas) -> None:
        """Lo que el gancho de Claude Code le avisa a telar desde el panel del hilo."""
        from telar.ordenes import agente as orden

        carga = json.dumps({"hook_event_name": nombre, "session_id": sid, **mas})
        with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}), mock.patch("sys.stdin", io.StringIO(carga)), \
                mock.patch("sys.stdout", io.StringIO()):
            self.assertEqual(orden.main(["evento", "--panel", "%1"], self.ctx), 0)

    def test_despues_de_un_clear_se_retoma_la_ultima(self):
        """`/clear` (y `/relevo`, que lo manda) cierra una conversación y abre otra en el mismo panel."""
        self.hilo("Faro", vivo=True)
        self.conversacion("s-antes")
        self.evento("SessionStart", "s-antes", source="startup")
        self.evento("SessionEnd", "s-antes", reason="clear")
        self.evento("SessionStart", "s-ahora", source="clear")
        self.conversacion("s-ahora")
        self.evento("UserPromptSubmit", "s-ahora")
        self.evento("SessionEnd", "s-ahora", reason="other")
        self.mux.ventanas.clear()
        self.est.archivar("Faro")
        r = self.abrir()
        self.assertEqual((r["hilo"], r["hecho"]), ("Faro", "retomado"))
        self.assertIn("--resume s-ahora", self.mux.abiertos[0][1])
        self.assertNotIn("s-antes", self.mux.abiertos[0][1])


class LasTareas(unittest.TestCase):
    def test_la_linea_tiene_un_tope_y_dice_cuantas_faltan(self):
        filas = [{"id": f"T{i}", "texto": f"Pintar  la\npuerta {i}"} for i in range(1, 11)]
        linea = proyectos.linea_tareas(filas)
        self.assertTrue(linea.startswith("Sus tareas abiertas: T1 «Pintar la puerta 1»; T2 «"), linea)
        self.assertTrue(linea.endswith("T8 «Pintar la puerta 8»; y 2 más."), linea)
        self.assertNotIn("\n", linea)
        self.assertEqual(proyectos.linea_tareas([]), "")
        larga = proyectos.linea_tareas([{"id": "", "texto": "x" * 300}])
        self.assertLess(len(larga), 120)
        self.assertIn("…»", larga)


if __name__ == "__main__":
    unittest.main()
