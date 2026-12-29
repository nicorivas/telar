"""Archivar solo el hilo de un proyecto que lleva días quieto (telar.archivar): a cuál, qué lo protege, su copia antes de
cerrarlo, y que abrir su unidad lo retoma. Con un multiplexor falso y una tabla de procesos de juguete."""

from __future__ import annotations

import contextlib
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

import test_hilo_unidad  # noqa: E402
from test_copias import ConCopia  # noqa: E402
from test_dormir import ESCRITO, QUIETA  # noqa: E402
from test_hilo_unidad import FARO  # noqa: E402

from telar import archivar, casilla, copias, dormir, efimeros, lectura  # noqa: E402
from telar import config as mod_config  # noqa: E402
from telar.modelo import Atencion  # noqa: E402
from telar.ordenes import hilo as orden  # noqa: E402

DIAS = 86400.0
ESPERA = "◌ «Faro» duerme desde las 10:00\n\n  ⏎ lo despierta. Lo que escribas antes le llega como primer mensaje.\n"


class Mux(test_hilo_unidad.FalsoMux):
    def __init__(self):
        super().__init__()
        self.pantallas: dict[str, str] = {}
        self.cerrados: list[str] = []

    def panes(self, tab=None):
        return [SimpleNamespace(id=f"%{v[1:]}", tab=v, pid=100 * int(v[1:]), flotante=False, terminado=False)
                for v in self.ventanas if tab in (None, v)]

    def capturar_pane_con_escapes(self, panel, lineas=60):
        return self.pantallas.get(panel, "")

    def cerrar(self, id):
        self.cerrados.append(self.ventanas.pop(id))


class Quieto(ConCopia):
    """Un hilo de proyecto, «Faro», que duerme y que nadie toca hace nueve días."""

    def setUp(self):
        super().setUp()
        self.mux = Mux()
        parche = mock.patch("telar.ordenes._comun.obtener_mux", return_value=self.mux)
        parche.start()
        self.addCleanup(parche.stop)
        for d in (archivar._MIRADOS, archivar._FALLAS, dormir._LEIDAS):
            d.clear()
        self.tabla: dict = {}
        self.unidades = lambda: lectura.indice(self.ctx.perfil, self.config.raiz)
        self.poner("Faro", "s-faro")

    def poner(self, nombre: str, sid: str, *, dias: float = 9, duerme: bool = True, ruta: str = FARO) -> int:
        cuando = datetime.now() - timedelta(days=dias)
        self.hilo(nombre, sid=sid, vivo=True, ruta=ruta)
        n = len(self.mux.ventanas)
        os.utime(self.en_disco(sid), (cuando.timestamp(), cuando.timestamp()))
        self.est.anotar_atencion(nombre, Atencion.TERMINO, cuando)
        self.est.anotar_actividad(nombre, cuando)
        self.est.anotar_visto(nombre, cuando + timedelta(minutes=1))
        inicio = cuando.timestamp()
        if duerme:
            self.est.anotar_dormido(nombre, {"desde": (cuando + timedelta(minutes=30)).isoformat(timespec="seconds"),
                                             "panel": f"%{n}", "conversacion": sid, "atencion": "termino"})
            self.mux.pantallas[f"%{n}"] = ESPERA
            self.tabla[100 * n] = dormir.Proceso(100 * n, 1, inicio, tuple(dormir.programa(nombre)))
        else:
            self.mux.pantallas[f"%{n}"] = QUIETA
            self.tabla[100 * n] = dormir.Proceso(100 * n, 1, inicio, ("sh", "-c", "claude …"))
            self.tabla[100 * n + 1] = dormir.Proceso(100 * n + 1, 100 * n, inicio, ("claude", "--resume", sid))
        return n

    def mirar(self, vistos=None, ahora=None) -> list[str]:
        return archivar.mirar(self.config, self.tel(), ahora, unidades=self.unidades, tabla=self.tabla, vistos=vistos or {})

    def porque(self, nombre: str = "Faro", vistos=None) -> str:
        """Lo que dice el --seco, y que el nodo hace eso mismo."""
        tel = self.tel()
        obs = dormir.observar(self.config, tel, tabla=self.tabla, vistos=vistos or {}, completo=True)
        d = archivar.explicar(self.config, tel, obs, unidades=self.unidades)[nombre]
        self.assertEqual(d["archivaria"], not d["motivo"])
        if d["motivo"]:
            self.assertEqual(self.mirar(vistos=vistos), [])
            self.assertNotIn(nombre, self.est.archivados())
            self.assertIn(nombre, self.mux.ventanas.values())
        return d["motivo"]

    def con(self, **hilos) -> None:
        self.config = self.ctx.config = dataclasses.replace(
            self.config, hilos=dataclasses.replace(self.config.hilos, **hilos))


class SeArchiva(Quieto):
    def test_el_que_duerme_hace_dias_con_su_copia_y_sin_avisar(self):
        self.assertEqual(self.porque(), "")
        with mock.patch("telar.ordenes.mensaje.enviar") as enviar:
            hecho, = self.mirar()
        enviar.assert_not_called()
        self.assertIn("«Faro» se archivó tras 9 días quieto", hecho)
        self.assertIn("Faro", self.est.archivados())
        self.assertEqual((self.mux.cerrados, self.est.dormidos()), (["Faro"], {}))
        self.assertTrue(copias.al_dia(self.config, self.agente, "s-faro"))
        # la lista de proyectos lo sigue nombrando, y abrirlo lo retoma aunque su agente haya borrado su conversación
        self.borrar("s-faro")
        self.assertEqual((self.fila()["hilo"], self.fila()["vivo"]), ("Faro", False))
        self.assertEqual(self.abrir()["hecho"], "retomado")
        self.assertNotIn("Faro", self.est.archivados())

    def test_uno_despierto_tambien(self):
        self.poner("Otro", "s-otro", duerme=False)
        self.assertEqual(self.porque("Otro"), "")

    def test_el_de_una_idea_tambien(self):
        self.escribir({"casa/.telar/productos.yaml": "productos:\n  arquetipo: proyecto\n  nombre: obras\n",
                       f"casa/{FARO}/backlog/I01.md": "---\ntitulo: Lámpara nueva\nestado: idea\n---\n"})
        self.est.archivar("Faro")
        self.poner("Sin archivo", "s-otra", ruta=f"{FARO}/backlog/I09.md")
        self.assertIn("no es una unidad", self.porque("Sin archivo"))
        self.poner("Lámpara", "s-lampara", ruta=f"{FARO}/backlog/I01.md")
        self.assertIn("«Lámpara» se archivó", self.mirar()[0])

    def test_a_lo_mas_uno_por_vuelta(self):
        self.poner("Otro", "s-otro")
        self.assertEqual((len(self.mirar()), len(self.mirar()), len(self.mirar())), (1, 1, 0))
        self.assertEqual(sorted(self.mux.cerrados), ["Faro", "Otro"])

    def test_lo_hace_el_paso_del_nodo_aunque_no_se_duerma_a_nadie(self):
        self.con(dormir_tras=0)
        cambios = dormir.mirar(self.config, self.tel(), tabla=self.tabla, vistos={}, unidades=self.unidades)
        self.assertIn("se archivó", " ".join(cambios))

    def test_sin_saber_las_unidades_a_ninguno(self):
        self.assertEqual(dormir.mirar(self.config, self.tel(), tabla=self.tabla, vistos={}), [])

    def test_si_no_se_puede_cerrar_no_queda_archivado(self):
        self.mux.cerrar = mock.Mock(side_effect=RuntimeError("tmux no contesta"))
        self.assertEqual(self.mirar(), [])
        self.assertNotIn("Faro", self.est.archivados())
        self.assertIn("Faro", self.est.dormidos())

    def test_sin_poder_guardar_la_copia_no_se_cierra_y_se_dice_una_vez(self):
        ahora = time.time()
        with mock.patch.object(copias, "guardar", side_effect=copias.ErrorDeCopia("no queda espacio")):
            self.assertIn("no queda espacio", self.mirar(ahora=ahora)[0])
            self.assertEqual(self.mirar(ahora=ahora + archivar.CADA + 1), [])
        self.assertEqual((self.mux.cerrados, self.est.archivados()), ([], type(self.est.archivados())()))
        self.assertEqual(len(self.mirar(ahora=ahora + 2 * archivar.CADA + 2)), 1)

    def test_si_crece_mientras_se_copia_no_se_cierra(self):
        del_hilo = copias.del_hilo

        def y_crece(*a):
            hechas = del_hilo(*a)
            with open(self.en_disco("s-faro"), "a") as f:
                f.write('{"type":"user","message":{"content":"otra"}}\n')
            return hechas

        with mock.patch.object(copias, "del_hilo", y_crece):
            self.assertEqual(self.mirar(), [])
        self.assertEqual(self.mux.cerrados, [])

    def test_a_uno_protegido_se_lo_vuelve_a_mirar_despues(self):
        ahora = time.time()
        self.assertEqual(self.mirar(vistos={"Faro": "abierto en la página"}, ahora=ahora), [])
        self.assertEqual(self.mirar(ahora=ahora + 30), [])
        self.assertEqual(len(self.mirar(ahora=ahora + archivar.CADA + 1)), 1)


class NoSeArchiva(Quieto):
    def test_apagado(self):
        self.con(archivar_tras=0)
        self.assertIn("nunca", self.porque())

    def test_con_actividad_reciente(self):
        self.est.anotar_actividad("Faro", datetime.now() - timedelta(days=6))
        self.assertIn("activo hace 6 días", self.porque())

    def test_mirarlo_es_actividad(self):
        self.est.anotar_visto("Faro", datetime.now() - timedelta(days=1))
        self.assertIn("activo hace", self.porque())

    def test_los_que_no_son_de_un_proyecto(self):
        self.poner("Hijo", "s2")
        self.est.colgar("Hijo", "Faro")
        self.poner("Efímero", "s3")
        efimeros.anotar(self.est, "Efímero")
        self.poner("En otra carpeta", "s4", ruta="obras")
        self.poner("Suelto", "s5")
        self.est._actualizar("vinculos", lambda d: d.pop("Suelto"), {})
        self.poner("Con rama", "s6")
        self.est._actualizar("ramas", lambda d: d.update({"Con rama": {"rama": "plano", "base": "main", "ruta": "/x"}}), {})
        for nombre, motivo in (("Hijo", "hijo"), ("Efímero", "efímero"), ("En otra carpeta", "no es una unidad"),
                               ("Suelto", "no tiene carpeta"), ("Con rama", "rama propia")):
            with self.subTest(nombre):
                self.est.archivar("Faro")  # para que el nodo no tenga otro que archivar
                self.assertIn(motivo, self.porque(nombre))

    def test_el_de_un_agente_residente(self):
        tel = self.tel()
        tel.de_agente["Faro"] = ("farero", "")
        self.assertIn("agente residente", archivar.sin_unidad(self.config, tel, tel.por_nombre("Faro"), self.unidades))

    def test_trabajando_o_te_espera(self):
        hace = datetime.now() - timedelta(days=9)
        for atencion, motivo in ((Atencion.TRABAJANDO, "trabajando"), (Atencion.ESPERA, "te espera")):
            self.est.anotar_atencion("Faro", atencion, hace)
            archivar._MIRADOS.clear()
            self.assertEqual(self.porque(), motivo)

    def test_lo_que_termino_y_nadie_vio(self):
        self.est.anotar_atencion("Faro", Atencion.TERMINO, datetime.now() - timedelta(days=8))
        self.assertIn("no lo has visto", self.porque())

    def test_el_que_se_mira(self):
        self.assertIn("a la vista", self.porque(vistos={"Faro": "abierto en la página"}))

    def test_algo_escrito_en_la_ventana_del_que_duerme(self):
        self.mux.pantallas["%1"] = ESPERA + "revisa la lámp"
        self.assertIn("algo escrito", self.porque())
        self.mux.pantallas["%1"] = ESPERA + "  no se pudo despertar: ⏎ para intentar de nuevo\n"
        archivar._MIRADOS.clear()
        self.assertEqual(self.porque(), "")

    def test_uno_despierto_con_texto_o_algo_corriendo(self):
        self.est.archivar("Faro")
        n = self.poner("Otro", "s-otro", duerme=False)
        self.mux.pantallas[f"%{n}"] = ESCRITO
        self.assertIn("texto escrito", self.porque("Otro"))
        self.mux.pantallas[f"%{n}"] = QUIETA
        self.tabla[9999] = dormir.Proceso(9999, 100 * n + 1, time.time() - 9 * DIAS, ("zsh", "-c", "sleep 1"))
        archivar._MIRADOS.clear()
        self.assertIn("segundo plano", self.porque("Otro"))

    def test_un_mensaje_en_su_casilla(self):
        casilla.dejar(self.config, "Faro", {"id": "m1", "texto": "hola", "de": "Telar", "para": "Faro", "modo": "aviso"})
        self.assertIn("en su casilla", self.porque())

    def test_un_encargo_sin_cerrar(self):
        with mock.patch("telar.encargo.de_hilo", return_value=[{"id": "e-1"}]):
            self.assertIn("encargo sin cerrar", self.porque())

    def test_una_nota_sin_mandar(self):
        with mock.patch.object(type(self.est), "notas", return_value=[{"autor": "persona", "texto": "x"}]):
            self.assertIn("sin mandar", self.porque())

    def test_el_que_se_va_a_otra_maquina(self):
        self.est.anotar_dormido("Faro", {**self.est.dormidos()["Faro"], "cede": "servidor"})
        self.assertIn("servidor", self.porque())

    def test_sin_conversacion_ni_copia(self):
        self.borrar("s-faro")
        self.assertIn("ni hay copia", self.porque())


class LaOrdenYLaConfiguracion(Quieto):
    def seco(self, *mas) -> str:
        fuera = io.StringIO()
        with contextlib.redirect_stdout(fuera), mock.patch.object(dormir, "procesos", return_value=self.tabla), \
                mock.patch.object(dormir, "a_la_vista", return_value={}):
            self.assertEqual(orden.main(["dormir", "--seco", *mas], self.ctx), 0)
        return fuera.getvalue()

    def test_el_seco_dice_cuales_y_por_que_no_los_otros(self):
        self.poner("Nuevo", "s-nuevo", dias=2)
        texto = self.seco()
        self.assertIn("⏸ Faro: se archivaría", texto)
        self.assertRegex(texto, r"Nuevo: ya duerme.* no se archiva: activo hace 2 días \(se archiva tras 7 días\)")
        self.assertEqual((self.mux.cerrados, copias.hay(self.config, "s-faro")), ([], False), "no toca nada")
        d = json.loads(self.seco("--json"))
        self.assertEqual(d["archivar_tras"], 7 * DIAS)
        self.assertEqual({f["hilo"]: f["archivo"]["archivaria"] for f in d["hilos"]}, {"Faro": True, "Nuevo": False})

    def test_la_duracion(self):
        self.assertEqual(mod_config.Hilos().archivar_tras, 7 * DIAS)
        for escrito, segundos in (("3d", 3 * DIAS), ("1d12h", 1.5 * DIAS), ("nunca", 0), (0, 0)):
            self.assertEqual(mod_config.desde_dict({"hilos": {"archivar_tras": escrito}}).hilos.archivar_tras, segundos)
        with self.assertRaisesRegex(mod_config.ErrorDeConfig, "hilos.archivar_tras"):
            mod_config.desde_dict({"hilos": {"archivar_tras": "una semana"}})



class EntradasMuertas(Quieto):
    """Lo que quedó en el registro de una corrida: un nombre con una conversación anotada que no está en ninguna parte."""

    MUERTA = "☾ ordenar 10/19 03:00"

    def setUp(self):
        super().setUp()
        archivar._MUERTAS.clear()
        self.est.anotar_sesion(self.MUERTA, "s-ida")

    def muertas(self) -> dict[str, str]:
        return archivar.muertas(self.config, self.tel())

    def pasar(self, *cuando) -> list[str]:
        """El nodo, a esas horas."""
        return [linea for t in cuando for linea in archivar.mirar_muertas(self.config, self.tel(), t)]

    def protege(self, dice: str) -> None:
        self.assertIn(dice, self.muertas()[self.MUERTA])
        self.assertEqual(self.pasar(0, archivar.GRACIA, 3 * archivar.GRACIA), [])
        self.assertNotIn(self.MUERTA, self.est.archivados())

    def viva(self) -> None:
        self.assertNotIn(self.MUERTA, self.muertas())
        self.assertEqual(self.pasar(0, archivar.GRACIA), [])

    def test_se_archiva_pasada_la_gracia_y_es_reversible(self):
        self.assertEqual(self.muertas(), {self.MUERTA: ""})
        self.assertEqual(self.pasar(0, archivar.GRACIA - 1), [])
        linea, = self.pasar(archivar.GRACIA)
        self.assertIn(f"«{self.MUERTA}» se archivó", linea)
        self.assertIn(self.MUERTA, self.est.archivados())
        self.assertEqual(self.est.sesiones()[self.MUERTA], ("s-ida",))  # nada se borra
        self.assertEqual(self.muertas(), {})
        self.assertNotIn("Faro", self.est.archivados())

    def test_de_a_una(self):
        self.est.anotar_sesion("☾ ordenar 10/20 03:00", "s-ida2")
        self.assertEqual([len(self.pasar(t)) for t in (0, archivar.GRACIA, archivar.GRACIA + 30, archivar.GRACIA + 60)], [0, 1, 1, 0])

    def test_una_vinculada_y_sin_conversacion_anotada_tambien(self):
        self.est.vincular("Vieja", FARO)
        self.assertEqual(self.muertas()["Vieja"], "")

    def test_lo_hace_el_paso_del_nodo(self):
        for t in (0, archivar.GRACIA):
            hecho = dormir.mirar(self.config, self.tel(), t, tabla=self.tabla, vistos={})
        self.assertTrue(any(self.MUERTA in x for x in hecho), hecho)

    def test_con_su_conversacion_en_disco_o_su_copia_no_esta_muerta(self):
        self.conversacion("s-ida")
        self.viva()
        copias.guardar(self.config, self.agente, "s-ida", hilo=self.MUERTA)
        self.borrar("s-ida")
        self.viva()

    def test_con_ventana_no_esta_muerta(self):
        self.mux.ventanas["@9"] = self.MUERTA
        self.viva()

    def test_si_revive_la_gracia_empieza_de_nuevo(self):
        self.pasar(0)
        self.mux.ventanas["@9"] = self.MUERTA
        self.pasar(100)
        del self.mux.ventanas["@9"]
        self.assertEqual(self.pasar(archivar.GRACIA + 1), [])

    def test_la_que_tiene_mensajes_no(self):
        casilla.dejar(self.config, self.MUERTA, {"id": "m1", "texto": "¿terminaste?", "de": "Torre", "para": self.MUERTA})
        self.protege("mensaje(s) en su casilla")

    def test_la_que_tiene_notas_un_hijo_abierto_o_una_rama_no(self):
        n = self.est.crear_nota(self.MUERTA, "revisar", "persona")
        self.protege("nota(s) de la persona")
        self.est.quitar_nota(self.MUERTA, n["id"])
        self.est.colgar("Faro", self.MUERTA)
        self.protege("hijo(s) abierto(s)")
        self.est.colgar("Faro", "")
        self.est.anotar_rama(self.MUERTA, {"ruta": "/x", "rama": "x", "base": "main"})
        self.protege("su propia rama")

    def test_la_de_un_agente_residente_o_de_otra_maquina_no(self):
        with mock.patch("telar.jerarquia.duenos", return_value={self.MUERTA: object()}):
            self.protege("agente residente")
        with mock.patch("telar.hilo_unidad.de_otras", return_value={self.MUERTA: "servidor"}):
            self.viva()

    def test_sin_ver_a_tmux_o_sin_agente_no_se_sabe(self):
        for campos in ({"ciego": "no se ve"}, {"viva": False}):
            self.assertEqual(archivar.muertas(self.config, dataclasses.replace(self.tel(), **campos)), {})
        sin = dataclasses.replace(self.config, agente=dataclasses.replace(self.config.agente, nombre=""))
        self.assertEqual(archivar.muertas(sin, self.tel()), {})

    def test_el_seco_la_nombra_antes(self):
        casilla.dejar(self.config, "Otra", {"id": "m1", "texto": "hola", "de": "Torre", "para": "Otra"})
        self.est.anotar_sesion("Otra", "s-otra-ida")
        with mock.patch("telar.dormir.observar", return_value=[]):
            _, salida, _ = self.correr(["dormir", "--seco"])
            _, crudo, _ = self.correr(["dormir", "--seco", "--json"])
        self.assertIn(f"⏸ {self.MUERTA}: se archivaría", salida)
        self.assertEqual({m["hilo"]: m["archivaria"] for m in json.loads(crudo)["muertas"]}, {self.MUERTA: True, "Otra": False})
        self.assertEqual(self.est.archivados(), set())


if __name__ == "__main__":
    unittest.main()
