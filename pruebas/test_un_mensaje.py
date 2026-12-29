"""Un mensaje (docs/propuestas/primitivas-revision.md, paso 4): `telar mensaje` a una dirección, a lo que hay que hacer, a
un hilo nuevo o a otra persona; el modo, que avisa o se niega; lo que un agente no puede hacer sin que su persona lo
apruebe; y las órdenes que reemplaza, que hacen lo mismo de siempre y avisan por stderr. Nada sale: el bus y el
multiplexor son de mentira, y los hilos y las personas, de juguete."""

from __future__ import annotations

import ast
import io
import json
import os
import re
import shlex
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import RAIZ  # noqa: E402  (pone src/ en el camino)
from test_tarea_dos_lugares import Lugares

from telar import bus as mod_bus
from telar.ordenes import _comun
from telar.ordenes import mensaje as orden
from telar.servicios import actuar, atajos, mandar, mensajes, notas_hilo
from telar.servicios.actuar import Actuado, Adonde

SRC = RAIZ / "src" / "telar"


class Mensajes(Lugares):
    """La raíz de juguete con un bus de mentira: `self.enviado` junta lo que iría a una casilla, y `self.a_otros`, lo que
    iría a otra persona."""

    def setUp(self):
        super().setUp()
        os.environ.pop("CLAUDECODE", None)
        self.enviado, self.a_otros, self.abierto = [], [], []

        def enviar(config, para, texto, **kw):
            self.enviado.append({"para": para, "texto": texto, **kw})
            r = {"id": f"m{len(self.enviado)}", "de": kw.get("de", ""), "para": para, "texto": texto}
            return {**r, "estado": "retenido", "motivo": kw["retener"]} if kw.get("retener") else r

        def escribir_a(config, usuario, ext, cuerpo, **kw):
            self.a_otros.append({"usuario": usuario, "ext": ext, "cuerpo": cuerpo, **kw})
            return {"id": "p1"}

        def hacer(ctx, direccion="", **kw):
            self.abierto.append({"direccion": direccion, **kw})
            return Actuado(destino=kw.get("nombre") or kw.get("a") or "faro", como="escrito" if kw.get("escribir") else "abierto",
                           prompt="lo que le llega")

        for donde, que, doble in (
                (mod_bus, "hay_bus", lambda c: True), (mod_bus, "enviar", enviar), (mod_bus, "escribir_a", escribir_a),
                (mod_bus, "maquina_de", lambda *a: ""), (mod_bus, "registro", lambda *a, **k: []),
                (orden, "_alguien_lee", lambda *a: None), (orden, "_exacto", lambda ctx, n: n),
                (orden, "despertar", lambda *a: {}), (actuar, "actuar", hacer), (actuar, "_anotar", lambda *a, **k: ""),
                (mandar, "_con_entrada_aqui", lambda *a: None),
                (actuar, "adonde", lambda ctx, d, **k: Adonde(destino="faro", como="hilo", carpeta="proyectos/faro"))):
            p = mock.patch.object(donde, que, side_effect=doble)
            p.start()
            self.addCleanup(p.stop)

    def config(self, mas: str) -> None:
        ruta = Path(os.environ["TELAR_CONFIG"])
        ruta.write_text(ruta.read_text(encoding="utf-8") + mas, encoding="utf-8")

    def agente(self, hilo: str = "molino") -> None:
        """Lo que sigue lo corre el agente de un hilo."""
        os.environ["TELAR_HILO"] = hilo
        self.addCleanup(os.environ.pop, "TELAR_HILO", None)

    def sin_proyecto(self) -> None:
        """`tarea:T9`, que no es de ningún proyecto."""
        (self.tareas / "T9.md").write_text("---\ntitulo: Comprar pan\nestado: activa\n---\n", encoding="utf-8")

    def entra(self, texto: str) -> None:
        p = mock.patch("sys.stdin", io.StringIO(texto))
        p.start()
        self.addCleanup(p.stop)

    def bien(self, *argv: str) -> str:
        codigo, salida, error = self.correr(*argv)
        self.assertEqual(codigo, 0, error)
        return salida


class ElDestino(Mensajes):
    def test_un_hilo_por_su_nombre(self):
        self.assertIn("«faro»: en su casilla", self.bien("mensaje", "faro", "¿quedó?", "--modo", "pedido"))
        self.assertEqual([(m["para"], m["texto"]) for m in self.enviado], [("faro", "¿quedó?")])

    def test_las_opciones_van_donde_sea(self):
        self.bien("mensaje", "faro", "--modo", "aviso", "ya está")
        self.bien("mensaje", "--modo", "aviso", "faro", "ya está")
        self.assertEqual([(m["texto"], m["modo"]) for m in self.enviado], [("ya está", "aviso")] * 2)

    def test_una_tarea_va_a_la_casilla_de_su_hilo_con_su_contexto(self):
        r = self.json_de("mensaje", "tarea:T1", "empieza por el índice", "--modo", "encargo", "--json")
        self.assertEqual((r["destino"], r["como"]), ("faro", "en su casilla"))
        (m,) = self.enviado
        self.assertEqual((m["para"], m["modo"]), ("faro", "encargo"))
        self.assertTrue(m["texto"].startswith("empieza por el índice [contexto: "), m["texto"])
        self.assertIn("tarea:T1", m["texto"])

    def test_lo_que_hay_que_hacer_con_la_direccion_adentro(self):
        self.bien("mensaje", "trabajar en tarea:T1", "--modo", "pedido")
        self.assertTrue(self.enviado[0]["texto"].startswith("trabajar en tarea:T1 [contexto: "), self.enviado[0]["texto"])
        self.bien("mensaje", "trabajar en tarea:T1", "y avísame", "--modo", "pedido")
        self.assertTrue(self.enviado[1]["texto"].startswith("trabajar en tarea:T1: y avísame [contexto: "))

    def test_una_intencion_con_dos_direcciones_no_se_adivina(self):
        codigo, _, error = self.correr("mensaje", "compara tarea:T1 con tarea:T2", "--modo", "pedido")
        self.assertEqual(codigo, 2)
        self.assertIn("el destino es uno solo", error)
        self.assertEqual(self.enviado, [])

    def test_a_un_hilo_sobre_una_tarea_con_una_skill(self):
        self.bien("mensaje", "molino", "¿quedó?", "--sobre", "tarea:T1", "--skill", "revisar", "--modo", "pedido")
        self.assertEqual(self.enviado[0]["para"], "molino")
        self.assertTrue(self.enviado[0]["texto"].startswith("/revisar ¿quedó? [contexto: "), self.enviado[0]["texto"])

    def test_donde_no_manda_nada(self):
        r = self.json_de("mensaje", "tarea:T1", "--donde", "--json")
        self.assertEqual((r["destino"], r["como"]), ("faro", "hilo"))
        self.assertIn("«faro»", self.bien("mensaje", "trabajar en tarea:T1", "--donde"))
        self.assertIn("otra persona", self.bien("mensaje", "ana+faro@casa", "--donde"))
        self.assertEqual((self.enviado, self.a_otros, self.abierto), ([], [], []))

    def test_escribir_la_deja_en_su_entrada(self):
        self.assertIn("escrito", self.bien("mensaje", "tarea:T1", "--escribir"))
        self.bien("mensaje", "molino", "mira esto", "--escribir")
        self.assertEqual([(a["direccion"], a["escribir"]) for a in self.abierto], [("tarea:T1", True), ("", True)])
        self.assertEqual(self.enviado, [])

    def test_nuevo_abre_un_hilo(self):
        self.bien("mensaje", "tarea:T1", "empieza", "--nuevo")
        self.bien("mensaje", "✉ el informe", "/correo 1a0d9", "--nuevo")
        uno, dos = self.abierto
        self.assertEqual((uno["direccion"], uno["nuevo"], uno["nota"]), ("tarea:T1", True, "empieza"))
        self.assertEqual((dos["direccion"], dos["nuevo"], dos["nombre"], dos["nota"]), ("", True, "✉ el informe", "/correo 1a0d9"))

    def test_nuevo_y_escribir_no_van_juntos_ni_con_otro_modo(self):
        for mas in (["--escribir"], ["--modo", "aviso"], ["--modo", "encargo"]):
            with self.subTest(mas):
                self.assertEqual(self.correr("mensaje", "tarea:T1", "x", "--nuevo", *mas)[0], 2)
        self.assertEqual(self.abierto, [])

    def test_una_tarea_sin_proyecto_le_abre_uno_si_es_un_pedido(self):
        self.sin_proyecto()
        with mock.patch.object(actuar, "adonde", return_value=Adonde(como="abrir", carpeta="proyectos/faro", nuevo=True)):
            self.assertEqual(self.correr("mensaje", "tarea:T9", "x", "--modo", "aviso")[0], 2)
            self.assertEqual(self.abierto, [])
            self.bien("mensaje", "tarea:T9", "x", "--modo", "pedido")
        self.assertEqual(self.abierto[0]["direccion"], "tarea:T9")


class ElModo(Mensajes):
    def test_sin_modo_va_como_pedido_y_avisa(self):
        codigo, salida, error = self.correr("mensaje", "faro", "hola", "--json")
        self.assertEqual(codigo, 0)
        self.assertNotIn("sin_modo", json.loads(salida))  # lo que imprime es lo de siempre
        self.assertIn("un mensaje dice su modo", error)
        self.assertEqual(error.strip().count("\n"), 0)
        self.assertNotIn("modo", self.enviado[0])  # un pedido, como siempre

    def test_con_modo_no_avisa(self):
        for modo in ("aviso", "pedido", "encargo"):
            self.assertEqual(self.correr("mensaje", "faro", "hola", "--modo", modo)[2], "")

    def test_negar_lo_niega_y_dice_los_modos(self):
        self.config('\n[mensaje]\nsin_modo = "negar"\n')
        for destino in ("faro", "tarea:T1", "trabajar en tarea:T1"):
            with self.subTest(destino):
                codigo, _, error = self.correr("mensaje", destino, "hola")
                self.assertEqual(codigo, 2)
                for modo in ("aviso", "pedido", "encargo"):
                    self.assertIn(modo, error)
        self.assertEqual(self.enviado, [])
        self.bien("mensaje", "faro", "hola", "--modo", "pedido")

    def test_negar_no_toca_lo_que_no_lleva_modo(self):
        self.config('\n[mensaje]\nsin_modo = "negar"\n')
        self.bien("mensaje", "tarea:T1", "--escribir")
        self.bien("mensaje", "tarea:T1", "--donde")
        self.bien("mensaje", "tarea:T1", "x", "--nuevo")
        self.bien("mensaje", "faro", "hola", "--tipo", "persona")  # lo escribe la persona desde otra parte
        self.entra("el cuerpo")
        self.bien("mensaje", "ana+faro@casa", "-s", "el plano", "-")

    def test_la_accion_mensaje_de_un_hilo_es_lo_mismo(self):
        from telar.servicios import ErrorDeServicio

        ctx = lambda modo: SimpleNamespace(config=SimpleNamespace(mensaje_sin_modo=modo))  # noqa: E731
        self.assertEqual(mensajes.con_modo(ctx("avisar"), "")[0], "pedido")
        with self.assertRaises(ErrorDeServicio) as e:
            mensajes.con_modo(ctx("negar"), "")
        self.assertEqual(e.exception.codigo, 422)
        fuente = (SRC / "objetos.py").read_text(encoding="utf-8")
        self.assertIn('modo=str(params.get("modo") or "")', fuente)

    def test_la_config_se_lee_y_se_valida(self):
        from telar import cadenas
        from telar.config import ErrorDeConfig, desde_dict

        self.assertEqual(desde_dict({}).mensaje_sin_modo, "avisar")
        self.assertEqual(desde_dict({"mensaje": {"sin_modo": "negar"}}).mensaje_sin_modo, "negar")
        c = desde_dict({"mensaje": {"rondas": 10, "presupuesto": 500}})
        self.assertEqual((c.mensaje_sin_modo, c.mensaje_rondas, c.mensaje_presupuesto, c.mensaje_por_hora), ("avisar", 10, 500, 120))
        self.assertEqual(cadenas.topes(desde_dict({})), (cadenas.RONDAS, cadenas.PRESUPUESTO, cadenas.POR_HORA))
        for mala in ({"sin_modo": "a veces"}, {"sinmodo": "negar"}, "negar", {"rondas": 0}, {"presupuesto": "mucho"}, {"por_hora": True}):
            with self.subTest(mala), self.assertRaises(ErrorDeConfig):
                desde_dict({"mensaje": mala})


class OtraPersona(Mensajes):
    """A otra persona, lo mismo que `correo enviar`: lo que se exige se prueba por los dos caminos."""

    def caminos(self, direccion, *mas, antes=()):
        """(nombre, código, stderr) de escribirle por cada uno, con lo que le llegó."""
        for nombre, argv in (("mensaje", [*antes, "mensaje", direccion, *mas, "-"]),
                             ("correo enviar", [*antes, "correo", "enviar", direccion, *mas])):
            self.a_otros.clear()
            with mock.patch("sys.stdin", io.StringIO("va el plano\n")), self.subTest(nombre):
                codigo, _, error = self.correr(*argv)
                yield nombre, codigo, error, list(self.a_otros)

    def test_lo_mismo_por_los_dos_caminos(self):
        llego = [a for _, codigo, _, a in self.caminos("ana+faro@casa", "-s", "el plano") if codigo == 0]
        self.assertEqual(len(llego), 2)
        self.assertEqual(llego[0], llego[1])
        self.assertEqual((llego[0][0]["usuario"], llego[0][0]["ext"], llego[0][0]["asunto"]), ("ana", "faro", "el plano"))
        self.assertEqual(self.enviado, [])

    def test_el_json_es_el_de_siempre(self):
        self.entra("va")
        r = self.json_de("mensaje", "ana+faro@casa", "-s", "el plano", "-", "--json")
        self.assertEqual(set(r), {"enviado", "a", "via"})

    def test_el_asunto_es_obligatorio_y_en_una_linea(self):
        self.entra("va")
        self.assertIn("asunto", self.correr("mensaje", "ana+faro@casa", "hola")[2])
        for _, codigo, error, llego in self.caminos("ana+faro@casa", "-s", "uno\nBcc: x@casa"):
            self.assertNotEqual(codigo, 0)
            self.assertIn("una sola línea", error)
            self.assertEqual(llego, [])

    def test_un_message_id_malo_no_sale(self):
        for _, codigo, _, llego in self.caminos("ana+faro@casa", "-s", "x", "--responde", "sin ángulos"):
            self.assertNotEqual(codigo, 0)
            self.assertEqual(llego, [])

    def test_si_alla_no_lo_aceptan_no_cae_al_correo(self):
        with mock.patch.object(mod_bus, "escribir_a", side_effect=mod_bus.ErrorDeBus("no lo aceptó: ese hilo no es público")), \
                mock.patch("subprocess.run", side_effect=AssertionError("no debía salir por correo")):
            for _, codigo, error, _ in self.caminos("ana+faro@casa", "-s", "x"):
                self.assertNotEqual(codigo, 0)
                self.assertIn("no lo aceptó", error)

    def test_no_lleva_modo_ni_lo_de_los_hilos_propios(self):
        self.entra("va")
        for mas in (["--modo", "aviso"], ["--modo", "encargo"], ["--nuevo"], ["--escribir"], ["--skill", "x"],
                    ["--sobre", "tarea:T1"], ["--tipo", "persona"]):
            with self.subTest(mas):
                self.assertEqual(self.correr("mensaje", "ana+faro@casa", "-s", "x", "hola", *mas)[0], 2)
        self.assertEqual(self.a_otros, [])

    def test_desde_un_hilo_se_niega_sin_la_bandera(self):
        self.agente()
        for nombre, codigo, error, llego in self.caminos("ana+faro@casa", "-s", "el plano"):
            self.assertEqual((codigo, llego), (2, []), nombre)
            self.assertIn("telar --otra-persona mensaje ana+faro@casa -s 'el plano' -", error)
        for nombre, codigo, error, llego in self.caminos("ana+faro@casa", "-s", "el plano", antes=("--otra-persona",)):
            self.assertEqual((codigo, len(llego)), (0, 1), f"{nombre}: {error}")

    def test_una_sesion_del_motor_sin_hilo_tambien_es_un_agente(self):
        with mock.patch.dict(os.environ, {"CLAUDECODE": "1"}):
            self.assertEqual(self.correr("mensaje", "ana+faro@casa", "-s", "x", "hola")[0], 2)
        self.assertEqual(self.a_otros, [])

    def test_la_forma_que_dice_la_negativa_es_la_que_sirve(self):
        self.agente()
        error = self.correr("mensaje", "ana+faro@casa", "-s", "el plano nuevo", "va el de la torre")[2]
        linea = error.strip().splitlines()[-1].strip()
        self.assertTrue(linea.startswith("telar --otra-persona mensaje "), linea)
        self.bien(*shlex.split(linea)[1:])
        self.assertEqual(self.a_otros[0]["cuerpo"], "va el de la torre")

    def test_una_intencion_que_nombra_a_una_persona_no_le_llega(self):
        # dentro de una frase no se resuelve: no hay un camino que llegue a otra persona sin su dirección entera
        self.agente()
        with mock.patch.object(orden, "_alguien_lee", side_effect=orden.NadieLee("no es de ningún hilo")):
            self.assertEqual(self.correr("mensaje", "escríbele a ana+faro@casa", "hola", "--modo", "pedido")[0], 2)
        self.assertEqual((self.a_otros, self.enviado), ([], []))

    def test_un_hilo_propio_escrito_como_correo_es_un_mensaje_entre_hilos(self):
        from telar.ordenes import correo

        self.agente()
        with mock.patch.object(correo, "es_propio", return_value=True):
            self.bien("mensaje", "yo+faro@casa", "-s", "x", "hola", "--modo", "aviso")
            self.assertIn("dice su modo", self.correr("mensaje", "yo+faro@casa", "-s", "x", "hola")[2])
        self.assertEqual([(m["para"], m.get("modo", "")) for m in self.enviado], [("faro", "aviso"), ("faro", "")])
        self.assertEqual(self.a_otros, [])


class LoQueEscribeLaPersona(Mensajes):
    """`--tipo persona` llega como escrito por ella y reinicia la cadena de mensajes: un agente no lo puede decir."""

    def test_a_un_agente_se_le_niega_y_la_forma_que_dice_sirve(self):
        casos = ((["faro", "¿va el de la torre?", "--tipo", "persona", "--de", "el panel"], "pedido"),
                 (["--tipo=persona", "--de=el panel", "faro", "ya está", "--modo", "aviso"], "aviso"),
                 (["tarea:T1", "empieza", "--tip", "persona"], "pedido"))
        for entorno in ({"TELAR_HILO": "molino"}, {"CLAUDECODE": "1"}):
            for argv, modo in casos:
                with self.subTest((entorno, argv)), mock.patch.dict(os.environ, entorno):
                    self.enviado.clear()
                    codigo, _, error = self.correr("mensaje", *argv)
                    self.assertEqual((codigo, self.enviado), (2, []))
                    self.assertIn("lo corre un agente", error)
                    forma = error.strip().splitlines()[-1].strip()
                    self.assertTrue(forma.startswith("telar mensaje "), forma)
                    self.assertNotIn("el panel", forma)
                    self.bien(*shlex.split(forma)[1:])
                    (m,) = self.enviado
                    self.assertEqual((m["tipo"], m.get("modo", "pedido")), ("mensaje", modo))

    def test_la_persona_en_su_terminal_si(self):
        self.bien("mensaje", "faro", "hola", "--tipo", "persona", "--de", "el panel")
        self.assertEqual((self.enviado[0]["tipo"], self.enviado[0]["de"]), ("persona", "el panel"))

    def test_lo_que_corre_telar_por_ella_va_sin_las_marcas_de_quien_lo_disparo(self):
        """El comando de un periódico, aunque el nodo haya arrancado en el panel de un hilo."""
        from telar import periodicos

        with mock.patch.dict(os.environ, {"TELAR_HILO": "molino", "CLAUDECODE": "1"}):
            limpio = periodicos._entorno()
        with mock.patch.dict(os.environ, limpio, clear=True):
            self.bien("mensaje", "faro", "hola", "--tipo", "persona")
        self.assertEqual(self.enviado[0]["tipo"], "persona")

    def test_la_pagina_es_la_persona_aunque_telar_serve_corra_en_un_hilo(self):
        try:
            from fastapi.testclient import TestClient

            from telar import api
        except ImportError:
            self.skipTest("sin fastapi")
        with mock.patch.dict(os.environ, {"TELAR_HILO": "molino", "CLAUDECODE": "1"}), \
                mock.patch.object(api, "_refrescar", mock.AsyncMock()):
            r = TestClient(api.app).post("/mensajes", json={"para": "faro", "texto": "hola", "tipo": "persona", "de": "el panel"})
            self.assertEqual(r.status_code, 200, r.text)
            # y lo que manda un clic a un hilo de otra máquina
            actuar._por_el_bus(SimpleNamespace(config=None), "faro", "servidor", "revisa esto")
        self.assertEqual([m["tipo"] for m in self.enviado], ["persona", "persona"])


class LoQueApruebaLaPersona(Mensajes):
    """Desde un hilo, abrir otro o escribir en la entrada de otro pide `--abrir` antes de la orden."""

    CASOS = (["tarea:T1", "x", "--nuevo"], ["✉ el informe", "x", "--nuevo"], ["tarea:T1", "--escribir"],
             ["faro", "x", "--escribir"], ["proyecto:proyectos/faro"])

    def test_sin_la_bandera_se_niega_y_dice_la_forma(self):
        self.agente()
        with mock.patch.object(atajos, "abrir_unidad", side_effect=AssertionError("no debía abrir")):
            for argv in self.CASOS:
                with self.subTest(argv):
                    codigo, _, error = self.correr("mensaje", *argv)
                    self.assertEqual(codigo, 2)
                    self.assertEqual(shlex.split(error.strip().splitlines()[-1]), ["telar", "--abrir", "mensaje", *argv])
        self.assertEqual((self.abierto, self.enviado), ([], []))

    def test_con_la_bandera_lo_hace(self):
        self.agente()
        for argv in self.CASOS[:-1]:
            self.bien("--abrir", "mensaje", *argv)
        self.assertEqual(len(self.abierto), len(self.CASOS) - 1)

    def test_una_tarea_sin_proyecto_abriria_uno(self):
        self.sin_proyecto()
        self.agente()
        with mock.patch.object(actuar, "adonde", return_value=Adonde(como="abrir", carpeta="proyectos/faro", nuevo=True)):
            self.assertEqual(self.correr("mensaje", "tarea:T9", "x", "--modo", "pedido")[0], 2)
        self.assertEqual(self.abierto, [])

    def test_una_nota_de_otro_hilo_tambien(self):
        self.agente()
        with mock.patch.object(notas_hilo, "mandar", side_effect=AssertionError("no debía mandarla")):
            codigo, _, error = self.correr("mensaje", "faro", "--nota", "1", "--modo", "pedido")
        self.assertEqual(codigo, 2)
        self.assertIn("telar --abrir mensaje faro --nota 1", error)

    def test_una_bandera_no_vale_por_la_otra_ni_con_otra_orden(self):
        self.agente()
        self.assertEqual(self.correr("--abrir", "mensaje", "ana+faro@casa", "-s", "x", "hola")[0], 2)
        self.assertEqual(self.correr("--otra-persona", "mensaje", "tarea:T1", "x", "--nuevo")[0], 2)
        self.assertEqual(self.correr("--abrir", "hilos")[0], 2)
        self.assertEqual((self.a_otros, self.abierto), ([], []))

    def test_las_banderas_no_van_despues_de_la_orden(self):
        # ahí calzarían con el permiso del agente, y su motor no preguntaría
        self.agente()
        for bandera in ("--otra-persona", "--abrir"):
            self.assertEqual(self.correr("mensaje", "ana+faro@casa", "-s", "x", "hola", bandera)[0], 2)
        self.assertEqual(self.a_otros, [])

    def test_ningun_permiso_instalado_deja_pasar_las_banderas(self):
        from telar.agente.claude_code import PERMISOS
        from telar.cli import PERMITE

        formas = [f"telar {b} mensaje ana+faro@casa -s x -" for b in
                  ("--otra-persona", "--abrir", "--otra-persona --abrir", "-c otra.toml --otra-persona", "-r . --abrir")]
        formas += ["telar --otra-persona correo enviar ana+faro@casa -s x"]
        self.assertEqual(set(PERMITE), {"otra-persona", "abrir"})
        for permiso in PERMISOS:
            dentro = re.fullmatch(r"Bash\((.*)\)", permiso)
            self.assertIsNotNone(dentro, f"{permiso}: no sé leerlo, y esta prueba tiene que saber qué deja pasar")
            # `telar mensaje:*` es un prefijo; un `*` en otra parte calza con lo que sea
            patron = re.escape(dentro.group(1).removesuffix(":*")).replace(r"\*", ".*") + ".*"
            for forma in formas:
                self.assertIsNone(re.match(patron, forma), f"{permiso} deja pasar «{forma}» sin preguntarle a la persona")


class UnPedidoAUnaUnidad(Mensajes):
    """`[mensaje] pedido_abre_hilo`: un pedido o un encargo a la dirección de una unidad (`proyecto:`, `idea:`), o a
    una tarea suya, retoma o abre su hilo sin `--abrir`; un aviso no despierta a nadie; lo aparte y las tareas sin proyecto,
    como siempre."""

    def setUp(self):
        super().setUp()
        self.abiertos, self.despertados = [], []

        def abrir_unidad(ctx, direccion, pedido, *, foco=True):
            self.abiertos.append({"direccion": direccion, "pedido": pedido, "foco": foco})
            return Actuado(destino="faro", como="abierto", prompt=pedido)

        for donde, que, doble in ((actuar, "abrir_unidad", abrir_unidad),
                                  (orden, "despertar", lambda ctx, hilo: self.despertados.append(hilo) or {})):
            p = mock.patch.object(donde, que, side_effect=doble)
            p.start()
            self.addCleanup(p.stop)

    def donde(self, como: str, destino: str = ""):
        return mock.patch.object(actuar, "adonde", return_value=Adonde(destino=destino, como=como, carpeta="proyectos/faro",
                                                                       nuevo=True))

    def test_sin_hilo_un_pedido_le_abre_el_suyo_sin_la_bandera(self):
        self.agente()
        for direccion in ("proyecto:proyectos/faro", "idea:prod/I01"):
            with self.subTest(direccion), self.donde("abrir"):
                r = self.json_de("mensaje", direccion, "revisa el plano", "--modo", "pedido", "--json")
            self.assertEqual((r["destino"], r["como"]), ("faro", "abierto"))
        uno, dos = self.abiertos
        self.assertEqual([a["direccion"] for a in self.abiertos], ["proyecto:proyectos/faro", "idea:prod/I01"])
        # el pedido va dentro de su primer mensaje, dicho de quién es y cómo contestarle; y no le mueve la ventana a nadie
        self.assertTrue(uno["pedido"].startswith("[pedido de molino"), uno["pedido"])
        self.assertIn("revisa el plano", uno["pedido"])
        self.assertIn('telar mensaje "molino"', uno["pedido"])
        self.assertFalse(uno["foco"])
        self.assertEqual((self.enviado, self.abierto), ([], []))

    def test_un_encargo_le_abre_el_suyo_y_le_llega_a_su_casilla(self):
        self.agente()
        with self.donde("abrir"):
            r = self.json_de("mensaje", "proyecto:proyectos/faro", "el informe", "--modo", "encargo", "--json")
        (a,) = self.abiertos
        self.assertEqual(a["pedido"], "")  # arranca con lo de siempre; el encargo, aparte, con su Encargo
        (m,) = self.enviado
        self.assertEqual((m["texto"], m["modo"]), ("el informe", "encargo"))
        self.assertIn("faro", m["para"])
        self.assertTrue(r["encargo"])

    def test_un_aviso_no_abre_ni_despierta(self):
        self.agente()
        with self.donde("abrir"):
            codigo, _, error = self.correr("mensaje", "proyecto:proyectos/faro", "ya está", "--modo", "aviso")
        self.assertEqual(codigo, 2)
        self.assertIn("--modo pedido", error)
        self.assertIn("escríbele a otro", error)
        for como in ("dormido", "bus"):
            with self.subTest(como), self.donde(como, "faro"):
                self.bien("mensaje", "proyecto:proyectos/faro", "ya está", "--modo", "aviso")
        self.assertEqual([m["modo"] for m in self.enviado], ["aviso", "aviso"])
        self.assertEqual((self.abiertos, self.despertados), ([], []))

    def test_con_hilo_archivado_un_pedido_lo_retoma(self):
        self.agente()
        for como in ("dormido", "bus"):
            with self.subTest(como), self.donde(como, "faro"):
                r = self.json_de("mensaje", "proyecto:proyectos/faro", "sigue", "--modo", "pedido", "--json")
            self.assertEqual((r["destino"], r["como"]), ("faro", "en su casilla"))
        self.assertEqual(self.despertados, ["faro", "faro"])
        self.assertEqual(self.abiertos, [])

    def test_lo_aparte_sigue_pidiendo_la_bandera(self):
        self.agente()
        for argv in (["proyecto:proyectos/faro", "x", "--nuevo"], ["proyecto:proyectos/faro", "x", "--escribir"],
                     ["proyecto:proyectos/faro"]):
            with self.subTest(argv), self.donde("abrir"), \
                    mock.patch.object(atajos, "abrir_unidad", side_effect=AssertionError("no debía abrir")):
                codigo, _, error = self.correr("mensaje", *argv)
                self.assertEqual(codigo, 2)
                self.assertEqual(shlex.split(error.strip().splitlines()[-1]), ["telar", "--abrir", "mensaje", *argv])
        self.assertEqual((self.abiertos, self.abierto, self.enviado), ([], [], []))

    def test_una_tarea_de_un_proyecto_sin_hilo_le_abre_el_suyo(self):
        """Con el contexto de la tarea, y en su historia; una casilla, por su documento; sin decir qué, lo de siempre."""
        self.agente()
        anotadas = []
        with self.donde("abrir"), mock.patch.object(actuar, "_anotar", side_effect=lambda ctx, o, h, p: anotadas.append(
                (o["direccion"], h.destino, p)) or ""), mock.patch.object(actuar, "lo_de_siempre", return_value="Veamos T1"):
            for direccion in ("tarea:T1", "tarea:c-1a2b3c"):
                r = self.json_de("mensaje", direccion, "revisa el plano", "--modo", "pedido", "--json")
                self.assertEqual((r["destino"], r["como"]), ("faro", "abierto"))
            self.bien("mensaje", "tarea:T1", "--modo", "pedido")
        self.assertEqual([a["direccion"] for a in self.abiertos], ["tarea:T1", "tarea:c-1a2b3c", "tarea:T1"])
        uno, _, tres = (a["pedido"] for a in self.abiertos)
        self.assertTrue(uno.startswith("[pedido de molino"), uno)
        self.assertIn("revisa el plano [contexto: Pedir el plano · tarea:T1", uno)
        self.assertIn("\nVeamos T1\n", tres)
        self.assertFalse(any(a["foco"] for a in self.abiertos))
        self.assertEqual(anotadas, [("tarea:T1", "faro", "revisa el plano"), ("tarea:c-1a2b3c", "faro", "revisa el plano"),
                                    ("tarea:T1", "faro", "Veamos T1")])
        self.assertEqual((self.enviado, self.abierto), ([], []))

    def test_un_encargo_sobre_una_tarea_le_llega_a_la_casilla_del_que_se_abre(self):
        self.agente()
        with self.donde("abrir"):
            r = self.json_de("mensaje", "tarea:T1", "el informe", "--modo", "encargo", "--json")
        self.assertEqual([a["pedido"] for a in self.abiertos], [""])
        (m,) = self.enviado
        self.assertEqual(m["modo"], "encargo")
        self.assertTrue(m["texto"].startswith("el informe [contexto: Pedir el plano · tarea:T1"), m["texto"])
        self.assertTrue(r["encargo"])

    def test_una_tarea_con_el_hilo_de_su_proyecto(self):
        """Vivo, a su casilla; cerrado o archivado, un pedido lo retoma y un aviso espera."""
        self.agente()
        for como in ("hilo", "dormido", "bus"):
            with self.donde(como, "faro"):
                r = self.json_de("mensaje", "tarea:T1", "sigue", "--modo", "pedido", "--json")
                self.assertEqual((r["destino"], r["como"]), ("faro", "en su casilla"))
        self.assertEqual(len(self.despertados), 3)
        with self.donde("dormido", "faro"):
            self.bien("mensaje", "tarea:T1", "ya está", "--modo", "aviso")
        self.assertEqual((len(self.despertados), len(self.enviado), self.abiertos), (3, 4, []))

    def test_un_aviso_sobre_una_tarea_no_abre(self):
        self.agente()
        with self.donde("abrir"):
            codigo, _, error = self.correr("mensaje", "tarea:T1", "ya está", "--modo", "aviso")
        self.assertEqual(codigo, 2)
        self.assertIn("el proyecto de tarea:T1 no tiene un hilo", error)
        self.assertIn("--sobre tarea:T1", error)
        self.assertEqual((self.abiertos, self.enviado, self.abierto), ([], [], []))

    def test_lo_aparte_de_una_tarea_y_la_que_no_tiene_proyecto_piden_la_bandera(self):
        self.sin_proyecto()
        self.agente()
        for argv in (["tarea:T1", "x", "--nuevo"], ["tarea:T1", "--escribir"], ["tarea:T9", "x", "--modo", "pedido"]):
            with self.subTest(argv), self.donde("abrir"):
                codigo, _, error = self.correr("mensaje", *argv)
                self.assertEqual(codigo, 2)
                self.assertEqual(shlex.split(error.strip().splitlines()[-1]), ["telar", "--abrir", "mensaje", *argv])
        self.assertEqual((self.abiertos, self.abierto, self.enviado), ([], [], []))

    def test_lo_que_corta_el_freno_no_abre_nada(self):
        from telar import cadenas

        self.agente()
        with self.donde("abrir"), mock.patch.object(cadenas, "corte", return_value=("hora", "«molino» ya mandó 120")):
            codigo, _, error = self.correr("mensaje", "proyecto:proyectos/faro", "x", "--modo", "pedido")
            self.assertEqual(codigo, 2)
            self.assertIn("ya mandó 120", error)
            self.assertEqual(shlex.split(error.strip().splitlines()[-1])[:3], ["telar", "--abrir", "mensaje"])
            self.assertEqual(self.abiertos, [])
            # lo aprueba la persona: con la bandera, se abre
            self.bien("--abrir", "mensaje", "proyecto:proyectos/faro", "x", "--modo", "pedido")
        self.assertEqual([a["foco"] for a in self.abiertos], [True])

    def test_la_persona_en_su_terminal_lo_abre_y_va_a_el(self):
        with self.donde("abrir"):
            self.bien("mensaje", "proyecto:proyectos/faro", "x", "--modo", "pedido")
        self.assertEqual([(a["foco"], a["pedido"]) for a in self.abiertos], [(True, "x")])

    def test_apagada_todo_como_antes(self):
        self.config("\n[mensaje]\npedido_abre_hilo = false\n")
        self.agente()
        with self.donde("abrir"):
            codigo, _, error = self.correr("mensaje", "proyecto:proyectos/faro", "x", "--modo", "pedido")
            self.assertEqual(codigo, 2)
            self.assertIn("telar --abrir mensaje", error)
            self.assertEqual(self.correr("mensaje", "proyecto:proyectos/faro", "x", "--modo", "encargo")[0], 2)
            codigo, _, error = self.correr("mensaje", "tarea:T1", "x", "--modo", "pedido")
            self.assertEqual(codigo, 2)
            self.assertIn("telar --abrir mensaje", error)
            self.bien("--abrir", "mensaje", "proyecto:proyectos/faro", "x", "--modo", "pedido")
        self.assertEqual(self.abiertos, [])
        self.assertEqual(self.abierto[0]["direccion"], "proyecto:proyectos/faro")  # por actuar, como siempre

    def test_la_config_se_lee_y_se_valida(self):
        from telar.config import ErrorDeConfig, desde_dict

        self.assertTrue(desde_dict({}).mensaje_pedido_abre_hilo)
        self.assertFalse(desde_dict({"mensaje": {"pedido_abre_hilo": False}}).mensaje_pedido_abre_hilo)
        with self.assertRaises(ErrorDeConfig):
            desde_dict({"mensaje": {"pedido_abre_hilo": "no"}})


class LoGuardado(Mensajes):
    """`--guardado`: un `[atajos.x]` de la configuración es un mensaje que ya dice a quién y qué (paso 6)."""

    def setUp(self):
        super().setUp()
        self.config('[atajos.m]\nnombre = "⚑ correo"\nmensaje = "/correo"\ndescripcion = "el de hoy"\n'
                    '[atajos.v]\nnombre = "vigía"\nmensaje = "/mirar"\nagente = "vigia"\n')
        self.hilos = []
        from telar.ordenes import atajo

        p = mock.patch.object(atajo, "abrir", side_effect=lambda ctx, nombre, texto: self.hilos.append((nombre, texto)) or "")
        p.start()
        self.addCleanup(p.stop)

    def test_sin_clave_la_lista(self):
        r = self.json_de("mensaje", "--guardado", "--json")
        self.assertEqual([(a["tecla"], a["mensaje"]) for a in r["atajos"]], [("m", "/correo"), ("v", "/mirar")])
        self.assertIn("m  ⚑ correo", self.bien("mensaje", "--guardado"))
        self.assertEqual(self.hilos, [])

    def test_con_su_clave_abre_un_hilo_con_lo_guardado(self):
        r = self.json_de("mensaje", "--guardado", "m", "--json")
        self.assertRegex(r["hilo"], r"^⚑ correo \d\d/\d\d \d\d:\d\d$")
        self.assertEqual(self.hilos, [(r["hilo"], "/correo")])

    def test_el_de_un_agente_se_le_encarga(self):
        from telar import agentes
        from telar.servicios import encargos

        vigia = SimpleNamespace(clave="vigia", nombre="Vigía")
        with mock.patch.object(agentes, "descubrir", return_value=[vigia]), \
                mock.patch.object(encargos, "encargar_y_ir", return_value=SimpleNamespace(estado="pedido")) as va:
            r = self.json_de("mensaje", "--guardado", "v", "--json")
        self.assertEqual((r, va.call_args.args[2]), ({"hilo": "Vigía", "mensaje": "/mirar", "encargo": "pedido"}, "/mirar"))
        self.assertEqual(self.hilos, [])

    def test_uno_que_no_hay_y_lo_que_sobra(self):
        codigo, _, error = self.correr("mensaje", "--guardado", "z")
        self.assertNotEqual(codigo, 0)
        self.assertIn("telar mensaje --guardado", error)
        for mas in (("faro",), ("--nuevo",), ("--modo", "aviso")):
            codigo, _, error = self.correr("mensaje", *mas, "--guardado", "m")
            self.assertNotEqual(codigo, 0, mas)
            self.assertIn("va solo", error)
        self.assertEqual(self.hilos, [])

    def test_desde_un_agente_pide_la_bandera(self):
        self.agente()
        for clave in ("m", "v"):
            codigo, _, error = self.correr("mensaje", "--guardado", clave)
            self.assertNotEqual(codigo, 0)
            self.assertIn(f"telar --abrir mensaje --guardado {clave}", error)
        self.assertEqual(self.hilos, [])
        self.bien("--abrir", "mensaje", "--guardado", "m")
        self.assertEqual(len(self.hilos), 1)
        self.bien("mensaje", "--guardado")  # la lista no abre nada

    def test_atajo_es_un_alias_con_su_mismo_json(self):
        lista = self.json_de("mensaje", "--guardado", "--json")
        for argv, hoy in (((), "telar mensaje --guardado»"), (("m",), "telar mensaje --guardado m»")):
            codigo, salida, error = self.correr("atajo", *argv, "--json")
            self.assertEqual(codigo, 0, error)
            self.assertEqual(len(error.strip().splitlines()), 1, error)
            self.assertIn(hoy, error)
            self.assertEqual(json.loads(salida) if not argv else sorted(json.loads(salida)), lista if not argv else ["hilo", "mensaje"])
        self.assertEqual([texto for _, texto in self.hilos], ["/correo"])


class SinBus(Lugares):
    """Sin bus ni multiplexor, con lo de verdad debajo: adónde iría cada cosa, y lo que se niega."""

    def setUp(self):
        super().setUp()
        os.environ.pop("CLAUDECODE", None)

    def test_donde_es_lo_mismo_que_decia_actuar(self):
        for direccion in ("tarea:c-1a2b3c", "proyecto:proyectos/faro"):
            with self.subTest(direccion):
                ahora = self.json_de("mensaje", direccion, "--donde", "--json")
                self.assertEqual(ahora, self.json_de("actuar", direccion, "--donde", "--json"))
                self.assertEqual((ahora["como"], ahora["carpeta"], ahora["falta"]), ("abrir", "proyectos/faro", ""))

    def test_a_un_hilo_sin_bus_se_dice(self):
        codigo, _, error = self.correr("mensaje", "faro", "hola", "--modo", "pedido")
        self.assertEqual(codigo, 2)
        self.assertNotIn("Traceback", error)

    def test_escribir_donde_no_hay_un_hilo_se_niega(self):
        self.assertEqual(self.correr("mensaje", "nadie", "hola", "--escribir")[0], 2)

    def test_un_encargo_a_un_agente_va_por_el_camino_de_siempre(self):
        from telar.ordenes import agentes

        agente = SimpleNamespace(clave="secretaria", nombre="Secretaría", en="")
        with mock.patch.object(agentes.mod_agentes, "descubrir", return_value=[agente]), \
                mock.patch.object(agentes.encargos, "encargar", return_value={"estado": "pedido", "direccion": "encargo:e-1"}) as va:
            r = self.json_de("mensaje", "secretaria", "revisa", "--modo", "encargo", "--json")
        self.assertEqual((r["direccion"], va.call_args.args[2]), ("encargo:e-1", "revisa"))

    def test_y_si_vive_en_otra_maquina_alla_corre_la_orden_de_hoy(self):
        ruta = Path(os.environ["TELAR_CONFIG"])
        ruta.write_text(ruta.read_text(encoding="utf-8") + '[agentes]\nen = "srv"\n[remotos.srv]\ndestino = "u@srv"\n'
                        '[bus]\nmaquina = "casa"\n', encoding="utf-8")
        from telar.ordenes import agentes

        agente = SimpleNamespace(clave="secretaria", nombre="Secretaría", en="")
        hecho = SimpleNamespace(returncode=0, stdout='{"id": "m1"}\n', stderr="")
        with mock.patch.object(agentes.mod_agentes, "descubrir", return_value=[agente]), \
                mock.patch("telar.ordenes.periodicos.subprocess.run", return_value=hecho) as va:
            self.assertEqual(self.json_de("mensaje", "secretaria", "revisa el acta", "--modo", "encargo", "--json"), {"id": "m1"})
            self.json_de("agentes", "liberar", "--json")
        mensaje, liberar = (shlex.split(shlex.split(c.args[0][-1])[2]) for c in va.call_args_list)
        i = mensaje.index("telar")
        self.assertEqual(mensaje[i:i + 6], ["telar", "mensaje", "secretaria", "revisa el acta", "--modo", "encargo"])
        self.assertNotIn("--en", mensaje)
        self.assertEqual(liberar[liberar.index("telar"):], ["telar", "agentes", "liberar", "--json", "--en", "aqui"])
        # y la máquina que lo recibe, aunque su configuración la nombre a ella, no lo manda de vuelta
        ruta.write_text(ruta.read_text(encoding="utf-8").replace('maquina = "casa"', 'maquina = "srv"'), encoding="utf-8")
        with mock.patch.object(agentes.encargos, "liberar", return_value=[]) as aqui:
            self.json_de("agentes", "liberar", "--json")
        aqui.assert_called_once()


class LosAlias(Mensajes):
    """Cada orden retirada: lo mismo que antes, y una línea por stderr con la que la reemplaza."""

    def alias(self, *argv: str, nuevo: str, entra: str = "") -> str:
        with mock.patch("sys.stdin", io.StringIO(entra)):
            codigo, salida, error = self.correr(*argv)
        self.assertEqual(codigo, 0, error)
        self.assertEqual(error.strip().count("\n"), 0, error)
        self.assertIn(f"» es ahora «{nuevo}", error)
        os.environ[_comun.SIN_AVISO_DE_ALIAS] = "1"
        self.addCleanup(os.environ.pop, _comun.SIN_AVISO_DE_ALIAS, None)
        with mock.patch("sys.stdin", io.StringIO(entra)):
            self.assertEqual(self.correr(*argv)[2], "")
        os.environ.pop(_comun.SIN_AVISO_DE_ALIAS)
        return salida

    def test_encargar(self):
        from telar.servicios import encargos

        hecho = mensajes.Enviado(id="m1", estado="enviado", hilo="Secretaría", direccion="encargo:e-1")
        with mock.patch.object(encargos, "por_el_bus", return_value=hecho) as va:
            r = json.loads(self.alias("encargar", "secretaria", "revisa", "--json",
                                      nuevo='telar mensaje secretaria "…" --modo encargo'))
        self.assertEqual(va.call_args.args[1:], ("secretaria", "revisa"))
        self.assertEqual(r["direccion"], "encargo:e-1")

    def test_encargar_liberar(self):
        from telar.ordenes import agentes

        with mock.patch.object(agentes.encargos, "liberar", return_value=["Faro"]):
            antes = self.alias("encargar", "--liberar", "--json", nuevo="telar agentes liberar")
            self.assertEqual(json.loads(antes), self.json_de("agentes", "liberar", "--json"))

    def test_actuar(self):
        r = json.loads(self.alias("actuar", "tarea:T1", "--nota", "revisa", "--json",
                                  nuevo='telar mensaje tarea:T1 "…" --modo pedido'))
        self.assertEqual(set(r), {"destino", "como", "prompt", "maquina", "aviso"})
        self.alias("actuar", "tarea:T1", "--escribir", nuevo="telar mensaje tarea:T1 --escribir")
        self.alias("actuar", "tarea:T1", "--nuevo", nuevo="telar mensaje tarea:T1 --nuevo")
        self.alias("actuar", "tarea:T1", "--a", "molino", "--nota", "x",
                   nuevo='telar mensaje molino "…" --sobre tarea:T1 --modo pedido')
        self.alias("actuar", "--nuevo", "--nombre", "✉ el informe", "--nota", "x",
                   nuevo="telar mensaje '✉ el informe' \"…\" --nuevo")
        self.assertEqual(json.loads(self.alias("actuar", "tarea:T1", "--donde", "--json", nuevo="telar mensaje tarea:T1 --donde")),
                         self.json_de("mensaje", "tarea:T1", "--donde", "--json"))

    def test_correo_enviar(self):
        r = json.loads(self.alias("correo", "enviar", "ana+faro@casa", "-s", "el plano", "--json", entra="va",
                                  nuevo='telar mensaje ana+faro@casa -s "…" -'))
        self.assertEqual((r["enviado"], r["a"]), (True, "ana+faro@casa"))
        self.assertEqual(self.a_otros[0]["cuerpo"], "va")

    def test_compartir_a_un_hilo(self):
        r = json.loads(self.alias("compartir", "--a", "hilo:faro", "--texto", "mira", "--json",
                                  nuevo='telar mensaje hilo:faro "…" --modo pedido'))
        self.assertTrue(r["ok"])
        self.assertIn("mira", self.enviado[0]["texto"])

    def test_el_mandar_de_una_nota(self):
        ficha = SimpleNamespace(notas=[SimpleNamespace(id="n1a2b3c", mandada="")])
        hecha = notas_hilo.Mandada(**{k: v for k, v in (("hilo", "faro"), ("id", "n1a2b3c"), ("como", "enviado"))
                                      if k in notas_hilo.Mandada.model_fields})
        from telar.ordenes import nota

        with mock.patch.object(nota, "_id_de", return_value="n1a2b3c"), mock.patch.object(notas_hilo, "de_hilo", return_value=ficha), \
                mock.patch.object(nota, "_maquina_de", return_value=""), \
                mock.patch.object(notas_hilo, "mandar", return_value=hecha) as va:
            antes = self.alias("nota", "--hilo", "faro", "--mandar", "1", "--enviar", "--json",
                               nuevo="telar mensaje faro --nota 1 --modo pedido")
            de_antes = va.call_args
            ahora = self.json_de("mensaje", "faro", "--nota", "1", "--modo", "pedido", "--json")
            self.assertEqual(json.loads(antes), ahora)
            self.assertEqual((de_antes.args[1:], de_antes.kwargs), (va.call_args.args[1:], va.call_args.kwargs))
            self.alias("nota", "--hilo", "faro", "--mandar", "1", nuevo="telar mensaje faro --nota 1 --escribir")

    def test_reunion(self):
        self.config('\n[agente]\nnombre = "claude-code"\n')
        r = json.loads(self.alias("reunion", "Revisión del faro", "12:00", "--proyecto", "proyectos/faro", "--donde", "--json",
                                  nuevo="telar mensaje 'reunion:Revisión del faro' --hora 12:00 --sobre proyecto:proyectos/faro --donde"))
        self.assertEqual(r["proyecto"], "proyectos/faro")

    def test_proyectos_abrir(self):
        abierto = atajos.Abierto(hilo="faro", ruta="proyectos/faro", mensaje="Carga el faro", hecho="abierto")
        with mock.patch.object(atajos, "abrir_unidad", return_value=abierto) as va:
            self.alias("proyectos", "abrir", "proyectos/faro", "--json", nuevo="telar mensaje proyecto:proyectos/faro")
            self.bien("mensaje", "proyecto:proyectos/faro")
            self.assertEqual(va.call_args.args[1], "proyectos/faro")
            self.assertFalse(va.call_args.kwargs["nuevo"])
            self.bien("mensaje", "proyecto:proyectos/faro", "--nuevo")
            self.assertTrue(va.call_args.kwargs["nuevo"])


class LosTextos(unittest.TestCase):
    """Lo que telar le muestra a un agente dice el modo, y no enseña una orden retirada."""

    #: donde se nombra una orden retirada a propósito: el alias mismo, y lo que dice que es uno
    DE_ALIAS = {"ordenes/encargar.py", "ordenes/actuar.py", "ordenes/correo.py", "ordenes/reunion.py", "ordenes/proyectos.py",
                "ordenes/nota.py", "ordenes/compartir.py"}

    RETIRADAS = re.compile(r"telar (?:encargar|actuar|correo enviar|proyectos abrir|reunion \"|nota --mandar)")

    def cadenas(self):
        """(archivo, línea, texto) de cada cadena de src/telar que no es un docstring: lo que telar escribe o enseña."""
        for ruta in sorted(SRC.rglob("*.py")):
            arbol = ast.parse(ruta.read_text(encoding="utf-8"))
            docs = {id(n.body[0].value) for n in ast.walk(arbol)
                    if isinstance(n, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)) and n.body
                    and isinstance(n.body[0], ast.Expr) and isinstance(n.body[0].value, ast.Constant)}
            dentro = {id(v) for n in ast.walk(arbol) if isinstance(n, ast.JoinedStr) for v in n.values}
            for n in ast.walk(arbol):
                if isinstance(n, ast.JoinedStr):
                    texto = "".join(str(v.value) if isinstance(v, ast.Constant) else "X" for v in n.values)
                elif isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in docs | dentro:
                    texto = n.value
                else:
                    continue
                yield str(ruta.relative_to(SRC)), n.lineno, texto

    def test_cada_mensaje_que_se_ensena_dice_su_modo(self):
        # `telar mensaje <a quién> "…"`: con lo que se dice a la vista, el modo también. A otra persona (-s) no lleva
        ejemplo = re.compile(r"telar (?:--[\w-]+ )?mensaje\s+(?:\"[^\"]+\"|«[^»]+»|<[^>]+>|[\w:@{}.…-]+)\s+(?:\"|«|-\s)")
        sueltos = []
        for archivo, linea, texto in self.cadenas():
            for m in ejemplo.finditer(texto):
                resto = re.split(r"`|\n\n", texto[m.start():], maxsplit=1)[0]
                if not re.search(r"--modo|--nuevo|--escribir|--donde|--nota|-s ", resto):
                    sueltos.append(f"{archivo}:{linea}: {resto[:90]}")
        self.assertEqual(sueltos, [])

    def test_no_se_ensenan_las_retiradas(self):
        viejas = [f"{a}:{n}: {t[:80]}" for a, n, t in self.cadenas()
                  if a not in self.DE_ALIAS and self.RETIRADAS.search(t) and t != "Bash(telar encargar:*)"]  # el que quita desinstalar
        self.assertEqual(viejas, [])

    def test_la_casilla_le_dice_como_contestar_con_modo(self):
        fuente = (SRC / "casilla.py").read_text(encoding="utf-8")
        self.assertRegex(fuente, r'telar mensaje \\"<quien te escribe>\\" \\"…\\" --modo aviso')

    def test_la_skill_de_los_hilos(self):
        from telar.agente.skill import SKILL

        for modo in ("--modo aviso", "--modo pedido", "--modo encargo"):
            self.assertIn(modo, SKILL)
        self.assertIn("telar --otra-persona mensaje usuario+hilo@servidor", SKILL)
        self.assertIn("telar --abrir mensaje", SKILL)

    def test_lo_que_manda_telar_dice_su_modo(self):
        """Toda llamada de telar a `mensaje.enviar` dice `modo`: nada sale adivinado cuando la casa lo niega."""
        sin = []
        for ruta in sorted(SRC.rglob("*.py")):
            for n in ast.walk(ast.parse(ruta.read_text(encoding="utf-8"))):
                if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr == "enviar" \
                        and isinstance(n.func.value, ast.Name) and n.func.value.id in ("mensaje", "mensajes"):
                    if "modo" not in {k.arg for k in n.keywords}:
                        sin.append(f"{ruta.relative_to(SRC)}:{n.lineno}")
        self.assertEqual(sin, [])


if __name__ == "__main__":
    unittest.main()
