"""Qué hilo trabaja cada tarea (telar.trabajos): se anota al mandar, su estado sale de la bandeja de ese hilo, viaja en la
foto de cada máquina y se olvida cuando la persona vio la respuesta. Con el multiplexor falso de test_hilo_unidad."""

from __future__ import annotations

import json
import sys
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_hilo_unidad import Unidad  # noqa: E402

from telar import espejo, trabajos  # noqa: E402
from telar.modelo import Atencion  # noqa: E402
from telar.ordenes import nodo  # noqa: E402
from telar.servicios import actuar  # noqa: E402
from telar.servicios import hilos as servicio  # noqa: E402
from telar.servicios import mandar as servicio_mandar  # noqa: E402

TAREA = "tarea:far-3f9a"
AHORA = datetime.now().replace(microsecond=0)


def hace(**kw) -> datetime:
    return AHORA - timedelta(**kw)


class ElEstado(unittest.TestCase):
    def uno(self, estado="quieto", por=(), desde=None, **fila) -> tuple[str, list[str]]:
        t = {"hilo": "Faro", "maquina": "", "cuando": hace(minutes=10).isoformat(), "fin": ""}
        return trabajos.estado_de(t, {"bandeja": {"estado": estado, "por": list(por)},
                                      "atencion_desde": desde.isoformat() if desde else None, **fila})

    def test_sale_de_la_bandeja_de_su_hilo(self):
        despues, antes = hace(minutes=5), hace(minutes=20)
        self.assertEqual(self.uno("trabaja", desde=antes), ("trabaja", []), "ya trabajaba: lo recibe al terminar el turno")
        self.assertEqual(self.uno("espera", ["permiso"], despues), ("espera", ["permiso"]))
        self.assertEqual(self.uno("espera", ["decision", "respuesta"], despues), ("espera", ["decision"]))
        self.assertEqual(self.uno("espera", ["respuesta"], despues), ("termino", []))
        self.assertEqual(self.uno("espera", ["respuesta", "escrito"], despues), ("termino", []))
        self.assertEqual(self.uno("espera", ["escrito"], despues, atencion="trabajando"), ("trabaja", []))
        self.assertEqual(self.uno("quieto", desde=despues), ("", []), "vista")

    def test_lo_de_antes_de_mandarla_no_es_de_ella(self):
        self.assertEqual(self.uno("quieto"), ("mandada", []))
        self.assertEqual(self.uno("quieto", desde=hace(minutes=20)), ("mandada", []))
        self.assertEqual(self.uno("espera", ["respuesta"], hace(minutes=20)), ("mandada", []), "una respuesta vieja sin ver")

    def test_archivado_fuera_de_linea_o_sin_encontrar(self):
        self.assertEqual(self.uno("trabaja", archivado=True), ("", []))
        self.assertEqual(self.uno("quieto", desde=hace(minutes=5), alcanzable=False), ("fuera", []))
        self.assertEqual(self.uno("espera", ["decision"], alcanzable=False), ("espera", ["decision"]))
        self.assertEqual(trabajos.estado_de({"cuando": AHORA.isoformat()}, None), ("mandada", []))

    def test_lo_que_llega_por_la_red(self):
        bueno = {"hilo": "Faro", "maquina": "laptop", "cuando": AHORA.isoformat(), "fin": ""}
        self.assertEqual(trabajos.limpios({"tarea:T1": {**bueno, "mas": 1}, "proyecto:x": bueno, "tarea:T2": {"hilo": "x"},
                                           "tarea:T3": {**bueno, "hilo": 3}, "tarea:T4": "x"}), {"tarea:T1": bueno})
        for malo in (None, [], "x"):
            self.assertEqual(trabajos.limpios(malo), {})


class ConLaLista(Unidad):
    def setUp(self):
        super().setUp()
        self.mux.clientes = lambda: []
        trabajos._FOTOS.clear()

    def dice(self, tarea: str = TAREA) -> dict | None:
        return (servicio.hilos(self.ctx, con_ficha=False).trabajos or {}).get(tarea)

    def filas(self) -> list[dict]:
        return servicio.con_bandeja(self.ctx, self.tel())


class AlMandar(ConLaLista):
    def test_por_la_pagina_y_por_telar_mensaje(self):
        self.hilo("Faro", sid="s1", vivo=True)
        actuar.actuar(self.ctx, TAREA, nota="mide la torre")
        t = self.dice()
        self.assertEqual((t["hilo"], t["maquina"], t["direccion"], t["estado"]), ("Faro", "", "hilo:Faro", "mandada"))
        self.est.poner_trabajos({}, quitar=[TAREA])
        servicio_mandar.mandar(self.ctx, servicio_mandar.Destino("entidad", TAREA), "mide la torre", modo="pedido")
        self.assertEqual(self.dice()["hilo"], "Faro")

    def test_al_hilo_que_se_abre_para_ella(self):
        servicio_mandar.mandar(self.ctx, servicio_mandar.Destino("entidad", TAREA), "mide la torre", modo="pedido")
        self.assertEqual(self.dice()["hilo"], "faro")

    def test_dejarla_escrita_no_es_mandarla(self):
        self.hilo("Faro", sid="s1", vivo=True)
        actuar.actuar(self.ctx, TAREA, nota="mide la torre", escribir=True)
        self.assertIsNone(self.dice())

    def test_a_un_hilo_o_un_agente_con_sobre(self):
        self.con_bus()
        self.hilo("Faro", vivo=True)
        enviado = SimpleNamespace(estado="", para="Faro", model_dump=dict)
        for modo, queda in (("aviso", False), ("pedido", True)):
            with mock.patch("telar.servicios.mensajes.enviar", return_value=enviado), \
                    mock.patch.object(servicio_mandar, "_nombre", return_value="Faro"):
                servicio_mandar.mandar(self.ctx, servicio_mandar.Destino("hilo", "Faro"), "mira", modo=modo, sobre=TAREA)
            self.assertEqual(self.dice() is not None, queda, modo)

    def test_que_no_se_pueda_anotar_no_deshace_lo_mandado(self):
        self.hilo("Faro", sid="s1", vivo=True)
        with mock.patch.object(trabajos, "anotar", side_effect=OSError):
            self.assertEqual(actuar.actuar(self.ctx, TAREA, nota="mide").destino, "Faro")

    def test_una_casilla_por_su_id_y_no_por_su_lugar(self):
        for direccion, queda in (("tarea:c-1a2b3c", True), ("tarea:faro:2", False), ("proyecto:x", False), ("", False)):
            trabajos.anotar(self.ctx, direccion, "Faro")
            self.assertEqual(direccion in self.est.trabajos(), queda, direccion)
        trabajos.anotar(self.ctx, "tarea:T9@laptop", "Faro")
        self.assertIn("tarea:T9", self.est.trabajos())

    def test_de_mandada_a_vista(self):
        self.hilo("Faro", vivo=True)
        trabajos.anotar(self.ctx, TAREA, "Faro", cuando=hace(minutes=10))
        self.assertEqual(self.dice()["estado"], "mandada")
        self.est.anotar_atencion("Faro", Atencion.TRABAJANDO, hace(minutes=9))
        self.assertEqual(self.dice()["estado"], "trabaja")
        self.est.anotar_atencion("Faro", Atencion.TERMINO, hace(minutes=5))
        self.assertEqual(self.dice()["estado"], "termino")
        self.assertEqual(trabajos.pasada(self.ctx, self.est, self.filas()), [], "sin ver, no se apaga sola")
        self.est.anotar_visto("Faro", hace(minutes=4))
        self.assertIsNone(self.dice())
        self.assertEqual(trabajos.pasada(self.ctx, self.est, self.filas()), [TAREA])
        self.est.anotar_atencion("Faro", Atencion.TRABAJANDO)
        self.assertIsNone(self.dice(), "lo que haga después es otra cosa")
        trabajos.anotar(self.ctx, TAREA, "Faro", cuando=AHORA + timedelta(seconds=1))
        self.assertEqual(self.dice()["estado"], "trabaja", "se le mandó otra vez")

    def test_entre_dos_turnos_seguidos_no_se_olvida(self):
        self.hilo("Faro", vivo=True)
        trabajos.anotar(self.ctx, TAREA, "Faro", cuando=hace(minutes=10))
        self.est.anotar_atencion("Faro", Atencion.TERMINO, hace(seconds=10))
        self.est.anotar_visto("Faro", AHORA)
        self.assertEqual(trabajos.pasada(self.ctx, self.est, self.filas(), AHORA), [])

    def test_se_olvida_si_el_hilo_se_archiva_si_no_aparece_o_si_se_cierra_la_tarea(self):
        self.hilo("Faro", vivo=True)
        trabajos.anotar(self.ctx, TAREA, "Faro", cuando=hace(minutes=10))
        self.est.archivar("Faro")
        self.assertIsNone(self.dice())
        self.assertEqual(trabajos.pasada(self.ctx, self.est, self.filas()), [TAREA])
        trabajos.anotar(self.ctx, TAREA, "Nadie", cuando=hace(minutes=10))
        self.assertEqual(trabajos.pasada(self.ctx, self.est, self.filas()), [])
        self.assertEqual(trabajos.pasada(self.ctx, self.est, self.filas(), AHORA + timedelta(days=2)), [TAREA])
        trabajos.anotar(self.ctx, TAREA, "Nadie")
        trabajos.cerrar(self.ctx.config, TAREA)
        self.assertIsNone(self.dice())
        trabajos.pasada(self.ctx, self.est, self.filas(), AHORA + timedelta(days=40))
        self.assertEqual(self.est.trabajos(), {}, "lo olvidado no se guarda para siempre")

    def test_sigue_al_renombrar_el_hilo(self):
        self.hilo("Faro", vivo=True)
        trabajos.anotar(self.ctx, TAREA, "Faro")
        self.est.renombrar("Faro", "Molino")
        self.assertEqual(self.est.trabajos()[TAREA]["hilo"], "Molino")

    def test_es_un_cambio_de_los_hilos(self):
        from telar import cambios

        trabajos.anotar(self.ctx, TAREA, "Faro")
        ultimo = cambios.desde(self.ctx.config, "hilos", 0).cambios[-1]
        self.assertEqual((ultimo["direccion"], ultimo["que"]), ("hilo:Faro", "trabajos"))

    def test_para_una_lista_de_tareas_solo_mira_los_hilos_nombrados(self):
        self.hilo("Faro", vivo=True)
        self.hilo("Molino", vivo=True)
        self.assertEqual(servicio.trabajos_de(self.ctx, self.tel()), {})
        trabajos.anotar(self.ctx, TAREA, "Faro")
        self.assertEqual(servicio.trabajos_de(self.ctx, self.tel()), {TAREA: self.dice()})
        self.assertEqual([f["nombre"] for f in servicio.con_bandeja(self.ctx, self.tel(), {"Faro"})], ["Faro"])

    def test_el_paso_del_nodo(self):
        n = SimpleNamespace(config=self.ctx.config, ctx=self.ctx)
        self.assertEqual(nodo.Nodo.mirar_trabajos(n), [])
        self.hilo("Faro", vivo=True)
        trabajos.anotar(self.ctx, TAREA, "Faro", cuando=hace(minutes=10))
        self.est.anotar_atencion("Faro", Atencion.TERMINO, hace(minutes=5))
        self.assertEqual(nodo.Nodo.mirar_trabajos(n), [])
        self.est.anotar_visto("Faro", hace(minutes=4))
        self.assertEqual(nodo.Nodo.mirar_trabajos(n), [TAREA])


class EnLasListas(ConLaLista):
    FILA = {"direccion": TAREA, "texto": "medir la torre", "ref": "far-3f9a"}

    def test_la_fila_dice_que_hilo_la_tiene(self):
        self.hilo("Faro", sid="s1", vivo=True)
        filas = [dict(self.FILA), {"direccion": "", "texto": "otra", "ref": "x:1"}]
        servicio.con_trabajo(self.ctx, self.tel(), filas)
        self.assertNotIn("trabajo", filas[0])
        trabajos.anotar(self.ctx, TAREA, "Faro")
        servicio.con_trabajo(self.ctx, self.tel(), filas)
        self.assertEqual((filas[0]["trabajo"]["hilo"], filas[0]["trabajo"]["estado"]), ("Faro", "mandada"))
        self.assertNotIn("trabajo", filas[1])

    def test_en_palabras(self):
        self.assertEqual([trabajos.texto({"hilo": "Faro", "estado": e}) for e in trabajos.ESTADOS],
                         ["en camino a Faro", "en curso en Faro", "Faro te espera", "terminó: revisa · Faro", "Faro, sin conexión"])
        self.assertEqual(trabajos.texto(None), "")

    def test_cerrar_la_tarea_la_suelta(self):
        from telar.servicios import tipos

        self.hilo("Faro", sid="s1", vivo=True)
        hecho = SimpleNamespace(direccion=TAREA, id="far-3f9a")
        with mock.patch.object(tipos, "_aplicar", return_value=hecho):
            for accion, queda in (("reagendar", True), ("cerrar", False), ("completar", False)):
                trabajos.anotar(self.ctx, TAREA, "Faro")
                self.assertIs(tipos.aplicar(self.ctx, "far-3f9a", accion, {}), hecho)
                self.assertEqual(self.dice() is not None, queda, accion)
                self.est.poner_trabajos({}, quitar=[TAREA])
            trabajos.anotar(self.ctx, TAREA, "Faro")
            with mock.patch.object(trabajos, "cerrar", side_effect=OSError("disco")), self.assertLogs("telar", "WARNING"):
                self.assertIs(tipos.aplicar(self.ctx, "far-3f9a", "cerrar", {}), hecho)


class EntreMaquinas(ConLaLista):
    def foto(self, trabajos_de_alla=None, hilos=(), archivados=(), maquina="servidor") -> None:
        """La foto que llegó de otra máquina, como la guarda telar.espejo."""
        datos = {"version": espejo.VERSION, "hilos": list(hilos), "archivados": list(archivados),
                 "trabajos": trabajos_de_alla or {}}
        espejo.guardar(self.ctx.config, maquina, json.dumps(datos), formato=espejo.FORMATO_LIVIANO)

    def alla(self, bandeja: dict, desde: datetime, **mas) -> dict:
        return {"nombre": "Molino", "vivo": True, "bandeja": bandeja, "atencion_desde": desde.isoformat(), **mas}

    def test_a_un_hilo_de_otra_su_estado_sale_de_su_foto(self):
        self.con_bus(Molino={"maquina": "servidor"})
        trabajos.anotar(self.ctx, TAREA, "Molino", cuando=hace(minutes=10))
        self.assertEqual(self.dice()["estado"], "mandada", "su foto todavía no llega")
        self.foto(hilos=[self.alla({"estado": "espera", "por": ["respuesta"]}, hace(minutes=2), agente="molinera")])
        t = self.dice()
        self.assertEqual((t["estado"], t["maquina"], t["direccion"], t["agente"]),
                         ("termino", "servidor", "hilo:Molino@servidor", "molinera"))
        with mock.patch.object(espejo, "VIGENTE", 0), mock.patch("telar.alcance.al_dia", return_value=True):
            self.assertEqual(self.dice()["estado"], "fuera")
        self.foto(archivados=[{"nombre": "Molino"}])
        self.assertIsNone(self.dice())

    def test_lo_mandado_desde_otra_se_ve_aqui_y_lo_visto_aqui_no_vuelve(self):
        self.con_bus()
        self.hilo("Faro", vivo=True)
        self.foto({TAREA: {"hilo": "Faro", "maquina": "laptop", "cuando": hace(minutes=10).isoformat()}})
        self.est.anotar_atencion("Faro", Atencion.TRABAJANDO, hace(minutes=9))
        self.assertEqual((self.dice()["estado"], self.dice()["maquina"]), ("trabaja", ""))
        self.est.anotar_atencion("Faro", Atencion.TERMINO, hace(minutes=5))
        self.est.anotar_visto("Faro", hace(minutes=4))
        self.assertEqual(trabajos.pasada(self.ctx, self.est, self.filas()), [TAREA])
        self.est.anotar_atencion("Faro", Atencion.TRABAJANDO)
        self.assertIsNone(self.dice(), "la foto de allá todavía lo trae, y aquí ya se olvidó")
        self.foto({TAREA: {"hilo": "Faro", "maquina": "laptop", "cuando": AHORA.isoformat()}})
        self.assertEqual(self.dice()["estado"], "trabaja", "se le mandó de nuevo, desde allá")

    def test_va_en_la_foto_y_se_lee_limpia(self):
        self.hilo("Faro", vivo=True)
        tel = self.tel()
        self.assertNotIn("trabajos", espejo.foto(tel, maquina="laptop", trabajos=trabajos.para_la_foto(self.est)))
        trabajos.anotar(self.ctx, TAREA, "Faro")
        limpia = espejo.validar(espejo.foto(tel, maquina="laptop", trabajos=trabajos.para_la_foto(self.est)), "laptop")
        self.assertEqual(limpia["trabajos"][TAREA]["hilo"], "Faro")

    def test_sin_nada_mandado_no_se_abren_las_fotos(self):
        self.foto(hilos=[self.alla({"estado": "trabaja", "por": []}, AHORA)])
        self.hilo("Faro", vivo=True)
        filas = self.filas()
        with mock.patch.object(espejo, "leer_todos", side_effect=AssertionError("no hacía falta")):
            self.assertEqual(trabajos.de_cada(self.ctx, self.est, filas), {})
            trabajos.anotar(self.ctx, TAREA, "Faro")
            filas[0]["maquina"] = self.est.trabajos()[TAREA]["maquina"]
            self.assertIn(TAREA, trabajos.de_cada(self.ctx, self.est, filas), "su hilo es de aquí")

    def test_una_foto_rota_no_quita_lo_de_las_demas(self):
        self.foto({TAREA: {"hilo": "Faro", "maquina": "laptop", "cuando": AHORA.isoformat()}})
        (espejo.carpeta(self.ctx.config) / "rota.json").write_text("{")
        self.assertIn(TAREA, trabajos.juntos(self.ctx.config, self.est))


if __name__ == "__main__":
    unittest.main()
