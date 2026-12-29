"""Las fallas del bus: el registro del nodo con tope, las suscripciones que no se atrasan y los reintentos.

Lo que se veía antes: el registro de `telar serve` en el laptop crecía sin fin (cien mil líneas, casi todas
la traza de un `nats: timeout`), los pedidos a un mismo verbo esperaban en fila hasta pasarse de su plazo, y
el vigía del estado hacía tmux y archivos evento por evento. Nada de esto toca un NATS de verdad: el cliente
es un falso (los módulos `nats` y la conexión), y el nodo se arma sin conectarse.
"""

from __future__ import annotations

import asyncio
import io
import json
import os
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from contextlib import redirect_stdout
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import bus as mod_bus
from telar import salida
from telar.ordenes import nodo as mod_nodo


class KeyNotFoundError(Exception):
    """La de nats-py cuando una clave del estado no está (aquí sin nats-py instalado)."""


class EstadoVacio:
    """El almacén del estado sin ninguna clave: quien publica busca ahí la ficha apartada del hilo (bus.ficha_para)."""

    async def get(self, clave):
        raise KeyNotFoundError(clave)


class FalsoTimeoutError(Exception):
    """Como `nats.errors.TimeoutError`: lo que levanta un pedido al bus que no volvió a tiempo."""


def config_con_bus():
    return SimpleNamespace(bus=SimpleNamespace(url="nats://bus", persona="ana", maquina="laptop", token=""))


# ── el registro del nodo ─────────────────────────────────────────────────────


class LasFallasEnUnaLinea(Prueba):
    def avisador(self):
        lineas, ahora = [], [1000.0]
        a = mod_bus.Avisador(lineas.append, cada=600, reloj=lambda: ahora[0])
        return a, lineas, ahora

    def test_la_misma_falla_se_escribe_una_vez_y_las_demas_se_cuentan(self):
        a, lineas, ahora = self.avisador()
        for _ in range(50):
            asyncio.run(a(FalsoTimeoutError("nats: timeout")))
        self.assertEqual(lineas, ["bus: FalsoTimeoutError: nats: timeout"])
        ahora[0] += 601
        asyncio.run(a(FalsoTimeoutError("nats: timeout")))
        self.assertEqual(len(lineas), 2)
        self.assertIn("y 49 iguales desde la anterior", lineas[1])
        # una sola línea cada una: nada de trazas
        self.assertTrue(all("\n" not in x and "Traceback" not in x for x in lineas))

    def test_fallas_distintas_se_escriben_cada_una(self):
        a, lineas, _ = self.avisador()
        asyncio.run(a(FalsoTimeoutError("nats: timeout")))
        asyncio.run(a(ConnectionRefusedError("Connect call failed")))
        self.assertEqual(len(lineas), 2)
        self.assertIn("ConnectionRefusedError", lineas[1])

    def test_una_slow_consumer_se_agrupa_por_su_tema(self):
        class SlowConsumerError(Exception):
            def __init__(self, subject, sid):
                super().__init__(f"nats: slow consumer, messages dropped subject: {subject}, sid: {sid}")
                self.subject, self.sid = subject, sid

        a, lineas, _ = self.avisador()
        for sid in range(5):
            asyncio.run(a(SlowConsumerError("cambio.ana.hoy", sid)))
        asyncio.run(a(SlowConsumerError("directorio.beto", 9)))
        self.assertEqual(len(lineas), 2)
        self.assertIn("cambio.ana.hoy", lineas[0])
        self.assertNotIn("sid", lineas[0])

    def test_no_guarda_fallas_distintas_sin_fin(self):
        a, lineas, _ = self.avisador()
        for i in range(mod_bus.Avisador.MAX_DISTINTAS + 10):
            a.anotar(ValueError(f"falla {i}"))
        self.assertLessEqual(len(a.vistas), mod_bus.Avisador.MAX_DISTINTAS)
        self.assertEqual(len(lineas), mod_bus.Avisador.MAX_DISTINTAS + 10)

    def test_el_corte_y_la_vuelta_son_una_linea(self):
        a, lineas, _ = self.avisador()
        asyncio.run(a.cortado())
        asyncio.run(a.de_vuelta())
        self.assertEqual(lineas, ["bus: se cortó la conexión; reintentando", "bus: conectado de nuevo"])


class FalsoNats:
    """El módulo `nats`: `connect` anota con qué se llamó."""

    def __init__(self):
        self.llamadas = []

    async def connect(self, url, **opciones):
        self.llamadas.append(opciones)
        return SimpleNamespace(url=url)


class LaConexionDelNodo(Prueba):
    def conectar(self, **kw):
        falso = FalsoNats()
        with mock.patch.dict(sys.modules, {"nats": falso}):
            asyncio.run(mod_bus.conectar(config_con_bus(), **kw))
        return falso.llamadas[-1]

    def test_la_del_nodo_cuenta_sus_fallas_con_el_avisador(self):
        opciones = self.conectar(para_siempre=True)
        self.assertIsInstance(opciones["error_cb"].__self__, mod_bus.Avisador)
        self.assertEqual(opciones["disconnected_cb"], opciones["error_cb"].__self__.cortado)
        self.assertEqual(opciones["reconnected_cb"], opciones["error_cb"].__self__.de_vuelta)
        self.assertEqual(opciones["max_reconnect_attempts"], -1)

    def test_la_de_una_orden_sigue_callada(self):
        opciones = self.conectar()
        self.assertIs(opciones["error_cb"], mod_bus._callar)
        self.assertNotIn("disconnected_cb", opciones)


class NatsQueRechazaPrimero(FalsoNats):
    """Un bus que rechaza las primeras `n` conexiones como el servidor a una cuenta sin aprobar."""

    def __init__(self, n: int, motivo: str = "nats: 'Authorization Violation'"):
        super().__init__()
        self.n, self.motivo = n, motivo

    async def connect(self, url, **opciones):
        self.llamadas.append(opciones)
        if len(self.llamadas) <= self.n:
            raise Exception(self.motivo)
        return SimpleNamespace(url=url)


class LaPrimeraConexion(Prueba):
    """El demonio no se rinde tampoco en la primera conexión: con la cuenta todavía sin aprobar, o el bus caído,
    reintenta con esperas que crecen y entra cuando puede (antes, el nodo moría callado y no volvía)."""

    def config(self):
        import tempfile

        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        token = Path(tmp.name) / "bus.token"
        token.write_text("secreto-de-ana\n")
        return SimpleNamespace(bus=SimpleNamespace(url="nats://bus", persona="ana", maquina="laptop", token=str(token)))

    def correr(self, falso, **kw):
        esperas = []

        async def dormir(s):
            esperas.append(s)

        with mock.patch.dict(sys.modules, {"nats": falso}), redirect_stdout(io.StringIO()):
            nc = asyncio.run(mod_bus.conectar(self.config(), dormir=dormir, **kw))
        return nc, esperas

    def test_reintenta_hasta_que_la_aprueban(self):
        falso = NatsQueRechazaPrimero(7)
        nc, esperas = self.correr(falso, para_siempre=True)
        self.assertEqual(nc.url, "nats://bus")
        self.assertEqual(len(falso.llamadas), 8)
        self.assertEqual(esperas, [2, 5, 10, 30, 60, 60, 60])  # crecen y se quedan en el tope
        # siempre con la cuenta: un rechazo no la cambia por el token de antes
        self.assertTrue(all(o.get("user") == "ana" and o.get("password") == "secreto-de-ana" and "token" not in o
                            for o in falso.llamadas))

    def test_una_orden_no_espera(self):
        falso = NatsQueRechazaPrimero(1)
        with mock.patch.dict(sys.modules, {"nats": falso}):
            with self.assertRaises(mod_bus.ErrorDeBus):
                asyncio.run(mod_bus.conectar(self.config()))
        self.assertEqual(len(falso.llamadas), 1)


class ElRegistroConTope(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.ruta = Path(self.tmp.name) / "telar-serve.log"
        self.ruta.write_text("".join(f"línea {i}\n" for i in range(3000)), encoding="utf-8")

    def abrir(self, flags):
        fd = os.open(self.ruta, flags)
        self.addCleanup(os.close, fd)
        return fd

    def test_uno_que_pasa_del_tope_queda_con_su_ultima_mitad(self):
        fd = self.abrir(os.O_WRONLY | os.O_APPEND)
        self.assertTrue(salida.recortar_registro(fd, maximo=8000))
        os.write(fd, b"lo que sigue\n")
        lineas = self.ruta.read_text(encoding="utf-8").splitlines()
        self.assertIn("registro recortado", lineas[0])
        self.assertTrue(lineas[1].startswith("línea "))  # desde un salto de línea, no a media línea
        self.assertEqual(lineas[-2:], ["línea 2999", "lo que sigue"])
        self.assertLess(self.ruta.stat().st_size, 8000)

    def test_uno_bajo_el_tope_no_se_toca(self):
        fd = self.abrir(os.O_WRONLY | os.O_APPEND)
        antes = self.ruta.read_bytes()
        self.assertFalse(salida.recortar_registro(fd, maximo=len(antes) + 1))
        self.assertEqual(self.ruta.read_bytes(), antes)

    def test_sin_o_append_no_se_toca(self):
        # abierto con `>`: después de vaciarlo seguiría escribiendo en su posición vieja, con un hueco
        fd = self.abrir(os.O_WRONLY)
        antes = self.ruta.read_bytes()
        self.assertFalse(salida.recortar_registro(fd, maximo=100))
        self.assertEqual(self.ruta.read_bytes(), antes)

    def test_una_tuberia_no_se_toca(self):
        r, w = os.pipe()
        self.addCleanup(os.close, r)
        self.addCleanup(os.close, w)
        self.assertFalse(salida.recortar_registro(w, maximo=0))

    def test_movido_se_recorta_el_suyo_y_no_el_que_quedo_en_su_lugar(self):
        # la ruta se pide al archivo abierto, no se arma: uno nuevo con el nombre de antes no es el suyo
        fd = self.abrir(os.O_WRONLY | os.O_APPEND)
        viejo = self.ruta.with_suffix(".viejo")
        self.ruta.rename(viejo)
        self.ruta.write_text("otro\n", encoding="utf-8")
        self.assertTrue(salida.recortar_registro(fd, maximo=8000))
        self.assertEqual(self.ruta.read_text(encoding="utf-8"), "otro\n")
        self.assertLess(viejo.stat().st_size, 8000)

    def test_si_no_se_sabe_su_ruta_no_se_toca(self):
        fd = self.abrir(os.O_WRONLY | os.O_APPEND)
        antes = self.ruta.read_bytes()
        with mock.patch.object(salida, "_ruta_de", return_value=""):
            self.assertFalse(salida.recortar_registro(fd, maximo=100))
        # ni si la ruta que da es de otro archivo
        otro = Path(self.tmp.name) / "otro.log"
        otro.write_text("otro\n", encoding="utf-8")
        with mock.patch.object(salida, "_ruta_de", return_value=str(otro)):
            self.assertFalse(salida.recortar_registro(fd, maximo=100))
        self.assertEqual(self.ruta.read_bytes(), antes)
        self.assertEqual(otro.read_text(encoding="utf-8"), "otro\n")

    def test_el_nodo_lo_anota_cuando_recorta(self):
        n = mod_nodo.Nodo.__new__(mod_nodo.Nodo)
        anotado = []
        n.anotar = anotado.append
        with mock.patch.object(salida, "recortar_registro", return_value=True):
            self.assertTrue(n.recortar_registro())
        with mock.patch.object(salida, "recortar_registro", return_value=False):
            self.assertFalse(n.recortar_registro())
        self.assertEqual(len(anotado), 1)


# ── los reintentos ───────────────────────────────────────────────────────────


class LosReintentos(Prueba):
    def test_un_plazo_agotado_se_intenta_otra_vez(self):
        intentos = []

        async def leer():
            intentos.append(1)
            if len(intentos) == 1:
                raise FalsoTimeoutError("nats: timeout")
            return "ok"

        self.assertEqual(mod_bus._con_reintento(leer, 5), "ok")
        self.assertEqual(len(intentos), 2)

    def test_solo_una_vez(self):
        intentos = []

        async def leer():
            intentos.append(1)
            raise asyncio.TimeoutError()

        with self.assertRaises(asyncio.TimeoutError):
            mod_bus._con_reintento(leer, 5)
        self.assertEqual(len(intentos), 2)

    def test_si_no_conecto_no_se_insiste(self):
        intentos = []

        async def leer():
            intentos.append(1)
            raise mod_bus.ErrorDeBus("el bus no responde")

        with self.assertRaises(mod_bus.ErrorDeBus):
            mod_bus._con_reintento(leer, 5)
        self.assertEqual(len(intentos), 1)

    def test_otra_falla_tampoco(self):
        intentos = []

        async def leer():
            intentos.append(1)
            raise ValueError("no es JSON")

        with self.assertRaises(ValueError):
            mod_bus._con_reintento(leer, 5)
        self.assertEqual(len(intentos), 1)

    def test_donde_vive_un_hilo_se_pregunta_otra_vez(self):
        pedidos = []

        class Kv:
            async def get(self, clave):
                return SimpleNamespace(value=json.dumps({"maquina": "servidor"}).encode())

        class Js:
            async def key_value(self, nombre):
                pedidos.append(nombre)
                if len(pedidos) == 1:
                    raise FalsoTimeoutError("nats: timeout")
                return Kv()

        class Nc:
            def jetstream(self):
                return Js()

            async def close(self):
                pass

        async def conectar(_config):
            return Nc()

        with mock.patch.object(mod_bus, "conectar", conectar):
            self.assertEqual(mod_bus.maquina_de(config_con_bus(), "Faro"), "servidor")
        self.assertEqual(len(pedidos), 2)


class ElEnvioSeRepiteSinDuplicar(Prueba):
    def enviar(self, fallas: int, **kw):
        publicados = []

        class Js:
            async def key_value(self, nombre):
                return EstadoVacio()

            async def publish(self, tema, datos, headers=None, timeout=None):
                publicados.append((tema, json.loads(datos), dict(headers or {})))
                if len(publicados) <= fallas:
                    raise FalsoTimeoutError("nats: timeout")
                # el bus descarta el repetido: el mismo id que ya había llegado
                ids = [h.get("Nats-Msg-Id") for t, _, h in publicados[:-1] if t == tema]
                return SimpleNamespace(seq=len(publicados), duplicate=headers.get("Nats-Msg-Id") in ids)

        class Nc:
            def jetstream(self):
                return Js()

            async def close(self):
                pass

        async def conectar(_config):
            return Nc()

        async def asegurar(_js):
            return None

        with mock.patch.object(mod_bus, "conectar", conectar), mock.patch.object(mod_bus, "asegurar", asegurar):
            r = mod_bus.enviar(config_con_bus(), "Faro", "hola", de="Ana", **kw)
        return r, publicados

    def test_la_copia_del_registro_lleva_id_con_su_estado(self):
        r, publicados = self.enviar(0)
        (t1, _, h1), (t2, copia, h2) = publicados
        self.assertEqual(t1, "casilla.ana.faro")
        self.assertEqual(h1["Nats-Msg-Id"], r["id"])
        self.assertEqual(t2, "registro.ana")
        self.assertEqual(h2["Nats-Msg-Id"], f"{r['id']}.enviado")
        self.assertEqual(copia["estado"], "enviado")
        self.assertFalse(r["duplicado"])

    def test_un_retenido_lleva_otro_id_que_el_que_lo_suelta(self):
        _, publicados = self.enviar(0, retener="cadena larga")
        ((tema, copia, h),) = publicados  # no va a la casilla
        self.assertEqual(tema, "registro.ana")
        self.assertTrue(h["Nats-Msg-Id"].endswith(".retenido"))

    def test_si_el_bus_no_confirmo_se_manda_otra_vez_con_el_mismo_id(self):
        r, publicados = self.enviar(1)
        casillas = [h["Nats-Msg-Id"] for t, _, h in publicados if t.startswith("casilla.")]
        self.assertEqual(casillas, [r["id"], r["id"]])
        self.assertEqual(len([t for t, _, _ in publicados if t.startswith("registro.")]), 1)
        # repetido en el reintento es el primero que sí había llegado: no estaba antes
        self.assertFalse(r["duplicado"])

    def test_dos_veces_sin_confirmar_es_un_error_para_la_persona(self):
        with self.assertRaises(mod_bus.ErrorDeBus):
            self.enviar(5)


# ── las suscripciones del nodo ───────────────────────────────────────────────


def nodo():
    n = mod_nodo.Nodo.__new__(mod_nodo.Nodo)
    n.config, n.yo, n.persona = config_con_bus(), "laptop", "ana"
    n.atendiendo = set()
    n.anotado = []
    n.anotar = n.anotado.append
    return n


class Pedido:
    def __init__(self, n=0, reply="_INBOX.1", subject="rpc.ana.laptop.tarea"):
        self.n, self.reply, self.subject = n, reply, subject
        self.respuestas = []

    async def respond(self, datos):
        self.respuestas.append(json.loads(datos))


class LosPedidosNoEsperanEnFila(Prueba):
    def test_uno_lento_no_atrasa_al_siguiente(self):
        n, orden = nodo(), []

        async def cb(m):
            if m.n == 0:
                await asyncio.sleep(0.2)
            orden.append(m.n)

        async def correr():
            atender = n._aparte(cb)
            await atender(Pedido(0))
            await atender(Pedido(1))
            await asyncio.gather(*list(n.atendiendo))

        asyncio.run(correr())
        self.assertEqual(orden, [1, 0])

    def test_en_fila_van_de_a_uno_y_en_orden_sin_que_nats_espere(self):
        n, orden, a_la_vez, maximo = nodo(), [], [0], [0]

        async def cb(m):
            a_la_vez[0] += 1
            maximo[0] = max(maximo[0], a_la_vez[0])
            await asyncio.sleep(0.05 if m.n == 0 else 0.001)
            orden.append(m.n)
            a_la_vez[0] -= 1

        async def correr():
            atender = n._aparte(cb, asyncio.Lock())
            antes = asyncio.get_running_loop().time()
            for i in range(3):
                await atender(Pedido(i))
            # el callback de nats-py volvió al tiro: la espera es de la tarea, no de su lectura
            self.assertLess(asyncio.get_running_loop().time() - antes, 0.04)
            await asyncio.gather(*list(n.atendiendo))

        asyncio.run(correr())
        self.assertEqual(orden, [0, 1, 2])
        self.assertEqual(maximo[0], 1)

    def test_no_mas_de_los_que_se_atienden_a_la_vez(self):
        n, a_la_vez, maximo = nodo(), [0], [0]

        async def cb(m):
            a_la_vez[0] += 1
            maximo[0] = max(maximo[0], a_la_vez[0])
            await asyncio.sleep(0.01)
            a_la_vez[0] -= 1

        async def correr():
            atender = n._aparte(cb)
            for i in range(mod_nodo.PEDIDOS_A_LA_VEZ * 3):
                await atender(Pedido(i))
            await asyncio.gather(*list(n.atendiendo))

        asyncio.run(correr())
        self.assertEqual(maximo[0], mod_nodo.PEDIDOS_A_LA_VEZ)
        self.assertEqual(n.atendiendo, set())

    def test_con_la_fila_llena_contesta_que_esta_ocupada(self):
        n, suelta = nodo(), None

        async def correr():
            nonlocal suelta
            suelta = asyncio.Event()

            async def cb(m):
                await suelta.wait()

            atender = n._aparte(cb)
            for i in range(mod_nodo.PEDIDOS_EN_ESPERA):
                await atender(Pedido(i))
            de_mas = Pedido(99)
            await atender(de_mas)
            sin_respuesta = Pedido(100, reply="")
            await atender(sin_respuesta)
            suelta.set()
            await asyncio.gather(*list(n.atendiendo))
            return de_mas, sin_respuesta

        de_mas, sin_respuesta = asyncio.run(correr())
        self.assertEqual(len(de_mas.respuestas), 1)
        self.assertFalse(de_mas.respuestas[0]["ok"])
        self.assertTrue(de_mas.respuestas[0]["ocupada"])
        self.assertIn("laptop está ocupada", de_mas.respuestas[0]["error"])
        self.assertEqual(sin_respuesta.respuestas, [])

    def test_uno_que_falla_se_anota_y_no_tumba_a_los_demas(self):
        n, hechos = nodo(), []

        async def cb(m):
            if m.n == 0:
                raise RuntimeError("se cayó")
            hechos.append(m.n)

        async def correr():
            atender = n._aparte(cb)
            await atender(Pedido(0))
            await atender(Pedido(1))
            await asyncio.gather(*list(n.atendiendo))

        asyncio.run(correr())
        self.assertEqual(hechos, [1])
        self.assertEqual(len(n.anotado), 1)
        self.assertIn("se cayó", n.anotado[0])


class FalsaConexion:
    def __init__(self):
        self.suscritas = []

    async def subscribe(self, tema, cb=None, **opciones):
        self.suscritas.append((tema, cb, opciones))


class LasSuscripcionesDelNodo(Prueba):
    def suscritas(self):
        n, nc = nodo(), FalsaConexion()
        asyncio.run(n.suscribirse(nc))
        return n, {tema: (cb, opciones) for tema, cb, opciones in nc.suscritas}

    def test_todas_tienen_tope_de_lo_que_espera(self):
        _, suscritas = self.suscritas()
        for tema, (_, opciones) in suscritas.items():
            self.assertEqual(opciones["pending_msgs_limit"], mod_nodo.PENDIENTES_MSGS, tema)
            self.assertEqual(opciones["pending_bytes_limit"], mod_nodo.PENDIENTES_BYTES, tema)

    def test_los_mismos_temas_que_antes(self):
        _, suscritas = self.suscritas()
        verbos = {t.rsplit(".", 1)[-1] for t in suscritas if t.startswith("rpc.ana.laptop.")}
        self.assertEqual(verbos, {"ping", "leer", "responder", "resultado", "resultado-comentar", "resultado-agregar",
                                  "resultado-visto", "resultado-sin-ver", "resultado-pasadas", "proveedor", "tarea", "tipo",
                                  "periodicos", "hilo", "equipo", "aviso", "abrir", "archivo", "archivo-leer", "archivo-escribir", "archivo-fragmento", "modulo",
                                  "notas", "nota", "serie", "serie-recordar", "encargo", "agentes", "hilo-llegar", "hilo-traer",
                                  "hilo-revisar", "hilo-hijo", "hilo-despertar", "codigos", "contexto", "contexto-pieza",
                                  "avisos-archivo", "cambios",
                                  "avisos-visto", "comentarios", "mudanza-progreso", "replica-estado", "replica-escribir",
                                  "replica-cerrar", "hilo-notas", "borradores", "repos-al-dia", "repos-traer", "tareas-mias",
                                  "para-despues", "hilo-comentarios", "capturas-leer", "capturas-escribir"})
        self.assertIn("cambio.ana.*", suscritas)
        from telar import cuentas

        self.assertEqual(suscritas[cuentas.CORREO.format("ana")][1]["queue"], "correo")
        self.assertIn(cuentas.DIRECTORIO.format("*"), suscritas)

    def test_el_ping_y_los_avisos_se_atienden_en_orden_y_los_pedidos_aparte(self):
        n, suscritas = self.suscritas()
        from telar import cuentas

        # en orden: el callback es el método mismo
        self.assertEqual(suscritas["rpc.ana.laptop.ping"][0], n._ping)
        self.assertEqual(suscritas["cambio.ana.*"][0], n._cambio)
        self.assertEqual(suscritas[cuentas.DIRECTORIO.format("*")][0], n._directorio)
        # aparte: el envoltorio de `_aparte`
        for verbo in ("leer", "tarea", "tipo", "hilo", "archivo-leer"):
            self.assertEqual(suscritas[f"rpc.ana.laptop.{verbo}"][0].__qualname__, "Nodo._aparte.<locals>.atender")
        self.assertEqual(suscritas[cuentas.CORREO.format("ana")][0].__qualname__, "Nodo._aparte.<locals>.atender")

    def test_los_que_escriben_van_en_fila_y_los_que_leen_no(self):
        import inspect

        _, suscritas = self.suscritas()

        def fila(tema):
            return inspect.getclosurevars(suscritas[tema][0]).nonlocals["fila"]

        for verbo in mod_nodo.SOLO_LEEN:
            self.assertIsNone(fila(f"rpc.ana.laptop.{verbo}"), verbo)
        # `modulo` hace su propia fila, por módulo y verbo (`Nodo._modulo`, LasConsultasDeModulos)
        for verbo in mod_nodo.FILA_PROPIA:
            self.assertIsNone(fila(f"rpc.ana.laptop.{verbo}"), verbo)
        for verbo in ("hilo", "tarea", "tipo", "periodicos", "equipo", "nota", "serie-recordar", "resultado-comentar",
                      "resultado-agregar", "resultado-visto", "archivo", "aviso",
                      # cada pedazo de una conversación va al final del anterior: en orden
                      "replica-escribir", "replica-cerrar"):
            self.assertIsInstance(fila(f"rpc.ana.laptop.{verbo}"), asyncio.Lock, verbo)
        # una fila por verbo, no una para todos
        self.assertIsNot(fila("rpc.ana.laptop.hilo"), fila("rpc.ana.laptop.tarea"))


# ── el vigía del estado ──────────────────────────────────────────────────────


class Vigia:
    """`kv.watch`: entrega los eventos con una pausa entre uno y otro, y avisa cuando entregó todos."""

    def __init__(self, eventos):
        self.eventos = list(eventos)
        self.entregados = threading.Event()

    def __aiter__(self):
        return self

    async def __anext__(self):
        await asyncio.sleep(0.02)
        if not self.eventos:
            self.entregados.set()
            raise StopAsyncIteration
        return self.eventos.pop(0)


def evento(nombre, **d):
    return SimpleNamespace(key=f"ana.{nombre.lower()}", value=json.dumps({"nombre": nombre, "maquina": "servidor",
                                                                         **d}).encode())


class ElVigiaNoSeAtrasa(Prueba):
    def test_una_ventana_lenta_no_frena_al_vigia_y_una_rafaga_se_atiende_con_lo_ultimo(self):
        vistas = []

        def ventana_de(d):
            # la primera tarda hasta que el vigía entregó todo: si el vigía la esperara, no terminaría nunca
            if not vistas:
                self.assertTrue(vigia_ref[0].entregados.wait(5), "el vigía esperó a la ventana")
            vistas.append((d["nombre"], d["atencion"]))

        vigia_ref = []
        eventos = [evento("Faro", atencion="trabajando"), evento("Faro", atencion="espera"),
                   evento("Faro", atencion="termino"), evento("Molino", atencion="trabajando")]
        n = nodo()
        n.vistos, n.ajenos_listos, n.ajenos_escritos = {}, False, None
        n.ventana_de = ventana_de
        vigia = Vigia(eventos)
        vigia_ref.append(vigia)

        async def watch(_):
            return vigia

        with mock.patch("telar.estado.abrir", return_value=SimpleNamespace(remotos=lambda: {})):
            asyncio.run(n._vigilar(SimpleNamespace(watch=watch)))
        # la primera, después lo último de Faro (la del medio se la saltó), y Molino
        self.assertEqual(vistas, [("Faro", "trabajando"), ("Faro", "termino"), ("Molino", "trabajando")])
        # y lo que el nodo sabe de cada uno es lo último, al instante
        self.assertEqual(n.vistos["ana.faro"]["atencion"], "termino")
        self.assertEqual(n.por_atender, {})

    def test_un_hilo_que_se_borro_antes_de_atenderlo_no_se_atiende(self):
        vistas = []

        def ventana_de(d):
            if not vistas:
                self.assertTrue(vigia_ref[0].entregados.wait(5))
            vistas.append(d["nombre"])

        vigia_ref = []
        borrado = SimpleNamespace(key="ana.molino", value=b"")
        n = nodo()
        n.vistos, n.ajenos_listos, n.ajenos_escritos = {}, False, None
        n.ventana_de = ventana_de
        vigia = Vigia([evento("Faro", atencion="trabajando"), evento("Molino", atencion="trabajando"), borrado])
        vigia_ref.append(vigia)

        async def watch(_):
            return vigia

        with mock.patch("telar.estado.abrir", return_value=SimpleNamespace(remotos=lambda: {})):
            asyncio.run(n._vigilar(SimpleNamespace(watch=watch)))
        self.assertEqual(vistas, ["Faro"])
        self.assertNotIn("ana.molino", n.vistos)

    def test_una_atencion_que_no_se_pudo_anotar_no_tumba_al_vigia(self):
        vistas = []
        n = nodo()
        n.vistos, n.ajenos_listos, n.ajenos_escritos = {}, False, None
        n.ventana_de = lambda d: vistas.append(d["nombre"])
        vigia = Vigia([evento("Faro", atencion="trabajando"), evento("Molino", atencion="trabajando")])

        async def watch(_):
            return vigia

        with mock.patch("telar.estado.abrir", side_effect=OSError("disco lleno")):
            asyncio.run(n._vigilar(SimpleNamespace(watch=watch)))
        self.assertEqual(sorted(vistas), ["Faro", "Molino"])
        self.assertTrue(any("disco lleno" in x for x in n.anotado))


# ── lo que encontró la revisión ──────────────────────────────────────────────


class ElCorteYLaVuelta(Prueba):
    def avisador(self):
        lineas, ahora = [], [1000.0]
        a = mod_bus.Avisador(lineas.append, cada=600, reloj=lambda: ahora[0])
        return a, lineas, ahora

    def test_un_cierre_ordenado_no_dice_que_se_corto(self):
        # nats-py llama al mismo aviso al cerrar la conexión (`nc.close()` al apagar el nodo)
        a, lineas, _ = self.avisador()
        a.nc = SimpleNamespace(is_closed=True)
        asyncio.run(a.cortado())
        self.assertEqual(lineas, [])

    def test_la_conexion_del_nodo_queda_en_su_avisador(self):
        falso = FalsoNats()
        with mock.patch.dict(sys.modules, {"nats": falso}):
            nc = asyncio.run(mod_bus.conectar(config_con_bus(), para_siempre=True))
        self.assertIs(falso.llamadas[-1]["error_cb"].__self__.nc, nc)

    def test_cortes_seguidos_se_cuentan_y_quedan_en_pares(self):
        a, lineas, ahora = self.avisador()
        for _ in range(3):
            asyncio.run(a.cortado())
            ahora[0] += 5
            asyncio.run(a.de_vuelta())
        self.assertEqual(lineas, ["bus: se cortó la conexión; reintentando", "bus: conectado de nuevo (tras 5 s)"])
        ahora[0] += 601
        asyncio.run(a.cortado())
        self.assertIn("y 2 iguales desde la anterior", lineas[-1])
        asyncio.run(a.de_vuelta())
        self.assertTrue(lineas[-1].startswith("bus: conectado de nuevo"))

    def test_una_vuelta_despues_de_un_corte_largo_se_escribe_aunque_el_corte_se_callara(self):
        a, lineas, ahora = self.avisador()
        asyncio.run(a.cortado())
        asyncio.run(a.de_vuelta())
        ahora[0] += 10
        asyncio.run(a.cortado())  # callado: el anterior fue hace diez segundos
        ahora[0] += 300
        asyncio.run(a.de_vuelta())
        self.assertEqual(len(lineas), 3)
        self.assertEqual(lineas[-1], "bus: conectado de nuevo (tras 300 s)")

    def test_con_otro_prefijo(self):
        lineas = []
        a = mod_bus.Avisador(lineas.append, prefijo="vuelta con error")
        a.anotar(FalsoTimeoutError("nats: timeout"))
        self.assertEqual(lineas, ["vuelta con error: FalsoTimeoutError: nats: timeout"])


class ElReintentoDentroDelPlazo(Prueba):
    def test_el_reintento_no_pasa_del_plazo_de_antes(self):
        intentos = []

        async def leer():
            intentos.append(1)
            if len(intentos) == 1:
                await asyncio.sleep(0.3)
                raise FalsoTimeoutError("nats: timeout")
            await asyncio.sleep(10)

        import time

        reloj = time.monotonic
        with mock.patch.object(mod_bus, "REINTENTO_MINIMO", 0.05, create=True):
            antes = reloj()
            with self.assertRaises(asyncio.TimeoutError):
                mod_bus._con_reintento(leer, 0.5)
        self.assertEqual(len(intentos), 2)
        self.assertLess(reloj() - antes, 0.7)

    def test_sin_tiempo_para_otro_no_se_intenta(self):
        intentos = []

        async def leer():
            intentos.append(1)
            await asyncio.sleep(0.3)
            raise FalsoTimeoutError("nats: timeout")

        with self.assertRaises(FalsoTimeoutError):
            mod_bus._con_reintento(leer, 0.5)  # quedan 0,2 s: menos que REINTENTO_MINIMO
        self.assertEqual(len(intentos), 1)

    def test_si_el_plazo_se_cumplio_conectando_no_se_insiste(self):
        intentos = []

        async def leer():
            intentos.append(1)
            await asyncio.sleep(10)  # conectando: el plazo de afuera se cumple antes

        with self.assertRaises(asyncio.TimeoutError):
            mod_bus._con_reintento(leer, 0.2)
        self.assertEqual(len(intentos), 1)


class Lote:
    """Lo que devuelve `fetch` en las lecturas del bus: un registro, y nada más pendiente."""

    def __init__(self, datos: dict, tema: str):
        self.data, self.subject, self.headers = json.dumps(datos).encode(), tema, {}
        self.metadata = SimpleNamespace(num_pending=0)


class LasLecturasSeRepiten(Prueba):
    def leer(self, funcion, falla_en: str, lote: Lote):
        pedidos = []

        class Sub:
            async def fetch(self, batch, timeout):
                return [lote]

            async def unsubscribe(self):
                pass

        class Js:
            async def _falla(self, que):
                pedidos.append(que)
                if que == falla_en and pedidos.count(que) == 1:
                    raise FalsoTimeoutError("nats: timeout")

            async def key_value(self, nombre):
                await self._falla("key_value")

            async def stream_info(self, nombre):
                await self._falla("stream_info")
                return SimpleNamespace(state=SimpleNamespace(last_seq=3, first_seq=1))

            async def pull_subscribe(self, *a, **kw):
                await self._falla("pull_subscribe")
                return Sub()

        class Nc:
            def jetstream(self):
                return Js()

            async def close(self):
                pass

        async def conectar(_config):
            return Nc()

        async def asegurar(_js):
            return None

        # lo que se importa de nats-py (que las pruebas no necesitan instalado)
        import types

        api = types.ModuleType("nats.js.api")
        api.AckPolicy = SimpleNamespace(NONE="none")
        api.DeliverPolicy = SimpleNamespace(LAST_PER_SUBJECT="last_per_subject", BY_START_SEQUENCE="by_start_sequence")
        api.ConsumerConfig = lambda **kw: SimpleNamespace(**kw)
        falsos = {"nats": types.ModuleType("nats"), "nats.js": types.ModuleType("nats.js"), "nats.js.api": api}
        with mock.patch.object(mod_bus, "conectar", conectar), mock.patch.object(mod_bus, "asegurar", asegurar), \
                mock.patch.dict(sys.modules, falsos):
            r = funcion(config_con_bus())
        return r, pedidos

    def test_el_estado_se_pide_otra_vez(self):
        r, pedidos = self.leer(mod_bus.estados, "key_value",
                               Lote({"nombre": "Faro", "maquina": "servidor"}, f"$KV.{mod_bus.ESTADO}.ana.faro"))
        self.assertEqual(r, {"Faro": {"nombre": "Faro", "maquina": "servidor"}})
        self.assertEqual(pedidos.count("key_value"), 2)

    def test_el_registro_se_pide_otra_vez(self):
        r, pedidos = self.leer(mod_bus.registro, "stream_info", Lote({"id": "m1", "texto": "hola"}, "registro.ana"))
        self.assertEqual(r, [{"id": "m1", "texto": "hola"}])
        self.assertEqual(pedidos.count("stream_info"), 2)


class UnDuplicadoDeVerdad(Prueba):
    def test_si_el_primero_no_alcanzo_a_publicar_el_duplicado_es_de_antes(self):
        # el mismo id ya se había mandado (otro `telar mensaje` con ese --id): el reintento no lo esconde
        asegurados = []

        class Js:
            async def key_value(self, nombre):
                return EstadoVacio()

            async def publish(self, tema, datos, headers=None, timeout=None):
                return SimpleNamespace(seq=7, duplicate=True)

        class Nc:
            def jetstream(self):
                return Js()

            async def close(self):
                pass

        async def conectar(_config):
            return Nc()

        async def asegurar(_js):
            asegurados.append(1)
            if len(asegurados) == 1:
                raise FalsoTimeoutError("nats: timeout")  # antes de publicar nada

        with mock.patch.object(mod_bus, "conectar", conectar), mock.patch.object(mod_bus, "asegurar", asegurar):
            r = mod_bus.enviar(config_con_bus(), "Faro", "hola", de="Ana", mid="m-7")
        self.assertEqual(len(asegurados), 2)
        self.assertTrue(r["duplicado"])


def esperar_todos(n):
    async def esperar():
        while n.atendiendo:
            await asyncio.gather(*list(n.atendiendo))

    return esperar()


class UnVerboNoFrenaAOtro(Prueba):
    def test_los_lentos_de_otros_verbos_no_atrasan_una_lectura(self):
        n, hechos = nodo(), []

        async def correr():
            suelta = asyncio.Event()

            async def lento(m):
                await suelta.wait()
                hechos.append(m.subject)

            async def leer(m):
                hechos.append(m.subject)

            for verbo in ("tarea", "tipo", "hilo", "equipo", "periodicos"):
                setattr(n, f"_{verbo}", lento)
            n._leer = leer
            nc = FalsaConexion()
            await n.suscribirse(nc)
            cbs = {tema: cb for tema, cb, _ in nc.suscritas}
            for verbo in ("tarea", "tipo", "hilo", "equipo", "periodicos"):
                await cbs[f"rpc.ana.laptop.{verbo}"](Pedido(subject=f"rpc.ana.laptop.{verbo}"))
            await cbs["rpc.ana.laptop.leer"](Pedido(subject="rpc.ana.laptop.leer"))
            for _ in range(20):
                await asyncio.sleep(0.005)
            leido = list(hechos)
            suelta.set()
            await esperar_todos(n)
            return leido

        self.assertEqual(asyncio.run(correr()), ["rpc.ana.laptop.leer"])
        self.assertEqual(len(hechos), 6)

    def test_un_verbo_con_la_fila_llena_no_ocupa_a_los_demas(self):
        n, tareas = nodo(), []
        hilo, tarea = "rpc.ana.laptop.hilo", "rpc.ana.laptop.tarea"

        async def correr():
            suelta = asyncio.Event()

            async def lento(m):
                await suelta.wait()

            async def hacer_tarea(m):
                tareas.append("hecha")

            n._hilo, n._tarea = lento, hacer_tarea
            nc = FalsaConexion()
            await n.suscribirse(nc)
            cbs = {tema: cb for tema, cb, _ in nc.suscritas}
            for i in range(mod_nodo.PEDIDOS_EN_ESPERA):
                await cbs[hilo](Pedido(i, subject=hilo))
            de_mas, otro = Pedido(99, subject=hilo), Pedido(subject=tarea)
            await cbs[hilo](de_mas)
            await cbs[tarea](otro)
            for _ in range(10):
                await asyncio.sleep(0.005)
            hecho_antes = list(tareas)
            suelta.set()
            await esperar_todos(n)
            return de_mas, otro, hecho_antes

        de_mas, otro, hecho_antes = asyncio.run(correr())
        self.assertTrue(de_mas.respuestas[0]["ocupada"])
        self.assertEqual(otro.respuestas, [])  # no le contestó «ocupada»
        self.assertEqual(hecho_antes, ["hecha"])  # y se hizo sin esperar a los del otro verbo


class ElCorreoEntrePersonas(Prueba):
    def correos(self, demoras):
        """Dos correos seguidos de Beto a hilos de Ana; el primero tarda más en saber si el hilo existe."""
        n, publicados = nodo(), []
        pendientes = list(demoras)

        class Kv:
            async def get(self, clave):
                await asyncio.sleep(pendientes.pop(0))
                # el hilo existe y es público: a uno privado no le llega correo de otra persona
                return SimpleNamespace(value=b'{"publico": true}')

        class Js:
            async def publish(self, tema, datos, headers=None, timeout=None):
                publicados.append((tema, json.loads(datos), dict(headers or {})))

        n.kv, n.js = Kv(), Js()

        class Correo(Pedido):
            def __init__(self, texto):
                super().__init__(subject="correo.ana")
                self.data = json.dumps({"para": "faro", "texto": texto}).encode()
                self.headers = {"Nats-Request-Info": json.dumps({"acc": "beto"})}

        async def correr():
            nc = FalsaConexion()
            await n.suscribirse(nc)
            from telar import cuentas

            cb = {tema: cb for tema, cb, _ in nc.suscritas}[cuentas.CORREO.format("ana")]
            primero, segundo = Correo("uno"), Correo("dos")
            await cb(primero)
            await cb(segundo)
            await esperar_todos(n)
            return primero, segundo

        primero, segundo = asyncio.run(correr())
        return publicados, primero, segundo

    def test_dos_correos_seguidos_quedan_en_orden(self):
        publicados, primero, segundo = self.correos([0.1, 0.0])
        casillas = [d["texto"] for t, d, _ in publicados if t.startswith("casilla.")]
        self.assertEqual(casillas, ["uno", "dos"])
        self.assertTrue(primero.respuestas[0]["ok"] and segundo.respuestas[0]["ok"])

    def test_la_copia_del_registro_lleva_id(self):
        publicados, primero, _ = self.correos([0.0, 0.0])
        registro = [(d, h) for t, d, h in publicados if t == "registro.ana"]
        self.assertEqual(registro[0][1]["Nats-Msg-Id"], f"{primero.respuestas[0]['id']}.enviado")


class LasVueltasDelNodo(Prueba):
    def girar(self, vuelta, vueltas: int):
        n, recortes, hechas = nodo(), [], []

        async def _vuelta(js, kv):
            hechas.append(1)
            if len(hechas) > vueltas:
                raise asyncio.CancelledError
            await vuelta()

        n._vuelta = _vuelta
        n.recortar_registro = lambda: recortes.append(1) or False
        with mock.patch.object(mod_nodo, "VUELTA", 0):
            with self.assertRaises(asyncio.CancelledError):
                asyncio.run(n._girar(None, None))
        return n, recortes

    def test_con_el_bus_caido_el_registro_se_recorta_igual(self):
        async def falla():
            raise FalsoTimeoutError("nats: timeout")

        _, recortes = self.girar(falla, mod_nodo.ESPEJO_CADA * 3)
        self.assertEqual(len(recortes), 3)

    def test_la_misma_falla_de_cada_vuelta_es_una_linea(self):
        async def falla():
            raise FalsoTimeoutError("nats: timeout")

        n, _ = self.girar(falla, 40)
        self.assertEqual(n.anotado, ["vuelta con error: FalsoTimeoutError: nats: timeout"])


class LasCasillasDeUnaVuelta(Prueba):
    def test_se_piden_a_la_vez_y_se_dejan_fuera_del_bucle(self):
        n, hilos_de_dejar = nodo(), []
        n.ctx = None
        principal = threading.current_thread()

        class Sub:
            def __init__(self, nombre):
                self.nombre = nombre

            async def fetch(self, cuantos, timeout):
                await asyncio.sleep(0.2)
                return [SimpleNamespace(data=json.dumps({"id": self.nombre}).encode(), ack=_ack)]

        async def _ack():
            pass

        def dejar(config, nombre, datos):
            hilos_de_dejar.append(threading.current_thread() is not principal)
            return True

        n.subs = {mod_bus.ficha(x): Sub(x) for x in ("Faro", "Molino", "Puente")}
        n.avisar = lambda nombre, info, encargo=False: "avisado"

        async def correr():
            reloj = asyncio.get_running_loop().time
            antes = reloj()
            await n._recoger({"Faro": {}, "Molino": {}, "Puente": {}})
            return reloj() - antes

        with mock.patch("telar.casilla.dejar", dejar):
            demora = asyncio.run(correr())
        self.assertLess(demora, 0.45)  # una tras otra serían 0,6 s
        self.assertEqual(hilos_de_dejar, [True, True, True])
        self.assertEqual(len([x for x in n.anotado if "1 mensaje(s)" in x]), 3)


class LaAtencionDeUnHiloAjeno(Prueba):
    def test_el_vigia_anota_la_ultima_atencion_de_un_hilo_ajeno(self):
        anotadas = []
        est = SimpleNamespace(remotos=lambda: {"Faro": "servidor"},
                              anotar_atencion=lambda nombre, at, desde: anotadas.append((nombre, at, desde)))
        n = nodo()
        n.vistos, n.ajenos_listos, n.ajenos_escritos = {}, False, None
        n.ventana_de = lambda d: None
        vigia = Vigia([evento("Faro", atencion="espera", desde="2026-10-22T10:00:00-03:00"),
                       evento("Molino", atencion="trabajando")])

        async def watch(_):
            return vigia

        with mock.patch("telar.estado.abrir", return_value=est):
            asyncio.run(n._vigilar(SimpleNamespace(watch=watch)))
        from telar.modelo import Atencion

        self.assertEqual(len(anotadas), 1)  # Molino no es de los remotos de aquí
        nombre, atencion, desde = anotadas[0]
        self.assertEqual((nombre, atencion), ("Faro", Atencion.ESPERA))
        self.assertEqual(desde.hour, 10)


class ElVigiaDelEspejo(Prueba):
    def test_una_foto_lenta_no_frena_al_vigia_y_queda_la_ultima_de_cada_maquina(self):
        from telar import espejo

        guardadas = []

        def guardar(config, de, valor, formato):
            if not guardadas:
                self.assertTrue(vigia.entregados.wait(5), "el vigía esperó a la foto")
            guardadas.append((de, formato, json.loads(espejo.abrir(valor))["n"]))

        def guardar_archivados(config, de, valor):
            guardadas.append((de, "archivados", json.loads(espejo.abrir(valor))["n"]))

        def foto(de, i):  # la de un telar de antes: entera, sin comprimir, en `<persona>.<maquina>`
            return SimpleNamespace(key=f"ana.{de}", value=json.dumps({"n": i}).encode())

        def liviana(de, i, parte="foto"):
            return SimpleNamespace(key=f"{parte}.ana.{de}", value=espejo.empacar({"n": i}))

        vigia = Vigia([foto("servidor", 1), foto("servidor", 2), foto("servidor", 3), foto("laptop", 9),
                       foto("oficina", 4), liviana("oficina", 5), liviana("oficina", 6, "archivados"),
                       liviana("laptop", 7), SimpleNamespace(key="foto.otra.x", value=b"de otra persona")])
        n = nodo()

        async def watch(claves):
            self.assertEqual(claves, ">", "todas: la de antes, la liviana y los archivados")
            return vigia

        n.espejo = SimpleNamespace(watch=watch)
        with mock.patch("telar.espejo.guardar", guardar), mock.patch("telar.espejo.guardar_archivados", guardar_archivados):
            asyncio.run(n._vigilar_espejo())
        # la primera, después la última del servidor (la del medio se la saltó), y las de oficina, cada una por su
        # clave; las propias no, ni las de otra persona
        self.assertEqual(guardadas, [("servidor", 1, 1), ("servidor", 1, 3), ("oficina", 1, 4), ("oficina", 2, 5),
                                     ("oficina", "archivados", 6)])



class LaFotoQueSePublica(Prueba):
    """La foto del espejo sale liviana (comprimida, sin los archivados), los archivados solo cuando cambian, y la
    entera de antes solo mientras alguna máquina en línea sea de antes; cuando ya no, se borra una vez."""

    class Almacen:
        def __init__(self):
            self.hecho = []

        async def put(self, clave, valor):
            self.hecho.append(("put", clave, valor))

        async def delete(self, clave):
            self.hecho.append(("delete", clave, None))

    def publicar(self, n, foto, de_antes=False):
        n.espejo = self.Almacen()
        with mock.patch("telar.espejo.hace_falta_la_vieja", return_value=de_antes):
            asyncio.run(n.publicar_foto(foto))
        return n.espejo.hecho

    def test_liviana_los_archivados_cuando_cambian_y_la_vieja_solo_si_hace_falta(self):
        from telar import espejo

        n = nodo()
        foto = {"version": 1, "maquina": "laptop", "publicado": "t1", "hilos": [{"nombre": "A"}],
                "archivados": [{"nombre": f"Viejo {i}", "relativa": f"p/{i}"} for i in range(200)]}
        hecho = self.publicar(n, foto)
        self.assertEqual([(q, k) for q, k, _ in hecho],
                         [("put", "archivados.ana.laptop"), ("put", "foto.ana.laptop"), ("delete", "ana.laptop")])
        self.assertEqual(json.loads(espejo.abrir(hecho[0][2]))["archivados"], foto["archivados"])
        liviana = json.loads(espejo.abrir(hecho[1][2]))
        self.assertNotIn("archivados", liviana)
        self.assertEqual(liviana["hilos"], [{"nombre": "A"}])
        self.assertLess(len(hecho[1][2]), 200)
        # la siguiente, con los mismos archivados: solo la liviana, y la vieja ya se borró
        self.assertEqual([k for _, k, _ in self.publicar(n, {**foto, "publicado": "t2"})], ["foto.ana.laptop"])
        # con un archivado más, otra vez
        otra = {**foto, "archivados": foto["archivados"] + [{"nombre": "Nuevo"}]}
        self.assertEqual([k for _, k, _ in self.publicar(n, otra)], ["archivados.ana.laptop", "foto.ana.laptop"])
        # con una máquina de antes en línea, también la entera, como siempre: JSON sin comprimir, con sus archivados
        hecho = self.publicar(n, otra, de_antes=True)
        self.assertEqual([k for _, k, _ in hecho], ["foto.ana.laptop", "ana.laptop"])
        self.assertEqual(json.loads(hecho[1][2]), otra)
        # y cuando se va, la entera se borra, una vez
        self.assertEqual([(q, k) for q, k, _ in self.publicar(n, otra)], [("put", "foto.ana.laptop"), ("delete", "ana.laptop")])
        self.assertEqual([(q, k) for q, k, _ in self.publicar(n, otra)], [("put", "foto.ana.laptop")])


class Encabezados(Pedido):
    def __init__(self, n=0, vence=None, **k):
        super().__init__(n, **k)
        self.headers = {} if vence is None else {mod_bus.VENCE: f"{vence:.3f}"}


class UnPedidoVencidoNoSeAtiende(Prueba):
    """Un pedido que llega, o que espera su turno, pasado el plazo que trae (`Telar-Vence`) no se atiende: quien lo
    pidió ya dijo que no se pudo. El 14-dic-2026 la pestaña de WhatsApp se rendía a los 30 s, el pedido seguía en la
    cola de la red y llegaba después: un `salida accion=enviar` salía aunque la pestaña dijo «no pude enviar»."""

    def test_el_que_llega_vencido_no_se_hace_y_se_dice(self):
        import time

        n, hechos = nodo(), []

        async def cb(m):
            hechos.append(m.n)

        async def correr():
            atender = n._aparte(cb, asyncio.Lock())
            vencido = Encabezados(0, vence=time.time() - 40, subject="rpc.ana.laptop.modulo")
            await atender(vencido)
            await atender(Encabezados(1, vence=time.time() + 30))
            await atender(Encabezados(2))  # de un telar de antes: sin plazo, se atiende como siempre
            await asyncio.gather(*list(n.atendiendo))
            return vencido

        vencido = asyncio.run(correr())
        self.assertEqual(hechos, [1, 2])
        self.assertEqual(len(vencido.respuestas), 1)
        self.assertTrue(vencido.respuestas[0]["vencido"])
        self.assertFalse(vencido.respuestas[0]["ok"])
        self.assertIn("después de su plazo", vencido.respuestas[0]["error"])
        self.assertEqual(len(n.anotado), 1)
        self.assertIn("rpc.ana.laptop.modulo llegó 40 s después de su plazo", n.anotado[0])

    def test_el_que_vence_esperando_su_turno_tampoco(self):
        import time

        n, hechos = nodo(), []

        async def cb(m):
            if m.n == 0:
                await asyncio.sleep(0.3)
            hechos.append(m.n)

        async def correr():
            atender = n._aparte(cb, asyncio.Lock())
            await atender(Encabezados(0, vence=time.time() + 30))
            await atender(Encabezados(1, vence=time.time() + 0.1))  # llega a tiempo, y vence en la fila
            await asyncio.gather(*list(n.atendiendo))

        asyncio.run(correr())
        self.assertEqual(hechos, [0])

    def test_pedir_dice_su_plazo_y_no_espera_mas(self):
        import threading
        import time

        vistos = []

        class Colgada:
            is_connected = True

            async def request(self, tema, cuerpo, timeout, headers=None):
                vistos.append((timeout, headers))
                await asyncio.sleep(60)

        bucle = asyncio.new_event_loop()
        hilo = threading.Thread(target=bucle.run_forever, daemon=True)
        hilo.start()
        try:
            mod_bus.registrar_conexion(Colgada(), bucle)
            antes = time.time()
            r = mod_bus.pedir(config_con_bus(), "servidor", "modulo", {}, espera=0.5)
            duro = time.time() - antes
        finally:
            mod_bus.registrar_conexion(None, None)
            bucle.call_soon_threadsafe(bucle.stop)
            hilo.join(2)
            bucle.close()
        self.assertFalse(r["ok"])
        self.assertLess(duro, 1.5, "el plazo es todo: no espera de más")
        timeout, headers = vistos[0]
        self.assertLessEqual(timeout, 0.5)
        self.assertAlmostEqual(float(headers[mod_bus.VENCE]), antes + 0.5, delta=0.2)

    def test_la_de_pedidos_no_es_la_del_nodo(self):
        """La API pide por la conexión de pedidos; la réplica y el traspaso (mucho, o JetStream), por la del nodo. Sin
        la de pedidos, un pedido abre la suya: no se cuela por la del nodo."""
        import threading

        bucle = asyncio.new_event_loop()
        hilo = threading.Thread(target=bucle.run_forever, daemon=True)
        hilo.start()
        del_nodo, de_pedidos = SimpleNamespace(is_connected=True), SimpleNamespace(is_connected=True)
        try:
            mod_bus.registrar_conexion(del_nodo, bucle, para="nodo")
            self.assertIsNone(mod_bus._conexion_viva())
            self.assertIs(mod_bus._conexion_viva("nodo")[0], del_nodo)
            mod_bus.registrar_conexion(de_pedidos, bucle)
            self.assertIs(mod_bus._conexion_viva()[0], de_pedidos)
        finally:
            mod_bus.registrar_conexion(None, None, para="nodo")
            mod_bus.registrar_conexion(None, None)
            bucle.call_soon_threadsafe(bucle.stop)
            hilo.join(2)
            bucle.close()
        self.assertIsNone(mod_bus._conexion_viva("nodo"))


class LasConsultasDeModulos(Prueba):
    """`modulo` en el nodo: las de distinto módulo o verbo, a la vez; las del mismo verbo de un módulo, de a una y en
    orden (dos envíos salen en el orden en que se pidieron). Lo que corre tiene el plazo del pedido, menos el margen
    para que la respuesta vuelva."""

    def test_a_la_vez_salvo_el_mismo_verbo_y_con_el_plazo_del_pedido(self):
        import time

        n, a_la_vez, maximo, orden, plazos = nodo(), [0], [0], [], []
        n.ctx = None

        def para_otra(ctx, p, plazo=None):
            a_la_vez[0] += 1
            maximo[0] = max(maximo[0], a_la_vez[0])
            time.sleep(0.05)
            orden.append(p["n"])
            plazos.append(plazo)
            a_la_vez[0] -= 1
            return {"ok": True}

        def pedido(i, verbo, vence=None):
            p = Encabezados(i, vence=vence, subject="rpc.ana.laptop.modulo")
            p.data = json.dumps({"modulo": "whatsapp", "verbo": verbo, "n": i}).encode()
            return p

        async def correr():
            atender = n._aparte(n._modulo)
            for i, verbo in enumerate(("salida", "salida", "estado", "chats")):
                await atender(pedido(i, verbo, time.time() + 20 if i == 2 else None))
            await asyncio.gather(*list(n.atendiendo))

        with mock.patch("telar.servicios.modulos.para_otra", para_otra):
            asyncio.run(correr())
        self.assertEqual(maximo[0], 3, "salida, estado y chats a la vez; la segunda salida, después de la primera")
        self.assertLess(orden.index(0), orden.index(1))
        self.assertEqual(plazos.count(None), 3, "sin plazo (un telar de antes): el de siempre")
        self.assertAlmostEqual([p for p in plazos if p is not None][0], 20 - mod_bus.MARGEN_RESPUESTA, delta=0.5)


class LosTopes(Prueba):
    """Lo de adentro vence antes que lo de afuera (docs/contratos.md, «Los topes»): lo que corre allá, antes que la
    espera del bus; la espera del bus, antes que la consulta de aquí (la de un módulo que le pregunta a la suya de
    otra máquina); y la consulta, antes que la página."""

    def test_en_orden(self):
        import re

        from telar import modulos

        pagina = (Path(__file__).resolve().parents[1] / "pagina" / "src" / "cli.ts").read_text(encoding="utf-8")
        lienzo = int(re.search(r"'/lienzo/pedir', (\d+)", pagina).group(1)) / 1000
        consulta = int(re.search(r"/modulos/\$\{encodeURIComponent\(modulo\)\}/\$\{encodeURIComponent\(verbo\)\}`, (\d+)",
                                 pagina).group(1)) / 1000
        alla = modulos.ESPERA_CONSULTA_OTRA - mod_bus.MARGEN_RESPUESTA
        self.assertLess(alla, modulos.ESPERA_CONSULTA_OTRA)
        self.assertLess(modulos.ESPERA_CONSULTA_OTRA, modulos.ESPERA_CONSULTA)
        self.assertLess(modulos.ESPERA_CONSULTA, min(lienzo, consulta))

    def test_la_consulta_a_otra_maquina_espera_menos_que_una_de_aqui(self):
        from telar import bus
        from telar import modulos
        from telar.servicios import modulos as servicio

        ctx = SimpleNamespace(config=config_con_bus())
        with mock.patch.object(bus, "pedir", return_value={"ok": True, "respuesta": {}}) as pedir:
            servicio.consultar(ctx, "whatsapp", "estado", {}, "servidor")
        self.assertEqual(pedir.call_args.kwargs["espera"], modulos.ESPERA_CONSULTA_OTRA)
        # la de aquí, con el plazo de quien la pidió por el bus; sin plazo que alcance, ni se corre
        with mock.patch.object(modulos, "consultar", return_value={"ok": 1}) as local, \
                mock.patch.object(modulos, "buscar", return_value=object()):
            servicio.consultar(ctx, "whatsapp", "estado", {}, plazo=12.5)
            self.assertEqual(local.call_args.kwargs["espera"], 12.5)
            servicio.consultar(ctx, "whatsapp", "estado", {}, plazo=99)
            self.assertEqual(local.call_args.kwargs["espera"], modulos.ESPERA_CONSULTA)
            r = servicio.para_otra(ctx, {"modulo": "whatsapp", "verbo": "estado"}, plazo=0.2)
        self.assertEqual((r["ok"], r["codigo"]), (False, 504))
        self.assertEqual(local.call_count, 2)


class LosAvisosLosAceptaNats(Prueba):
    """nats-py rechaza al conectar un callback que no sea una función async (inspect.iscoroutinefunction): un
    objeto con __call__ async no pasa, y el nodo no arrancaba («callbacks must be coroutine functions»)."""

    def test_los_callbacks_que_recibe_conectar_son_funciones_async(self):
        import inspect

        from telar import bus

        avisos = bus.Avisador()
        for cb in (avisos.__call__, avisos.cortado, avisos.de_vuelta):
            self.assertTrue(inspect.iscoroutinefunction(cb), cb)
        self.assertFalse(inspect.iscoroutinefunction(avisos))  # el objeto no: por eso va avisos.__call__
        fuente = inspect.getsource(bus.conectar)
        self.assertIn("error_cb=avisos.__call__", fuente)
        self.assertNotIn("error_cb=avisos,", fuente)
