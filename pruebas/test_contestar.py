"""Una decisión, una forma (docs/propuestas/primitivas-revision.md, paso 1): la forma común de lo que espera a la persona
(opciones, la recomendada, lo que destraba, cuándo vence, de qué trata) en cada fuente de fábrica y en la de un módulo, y
el único verbo para contestarla, `contestar`, por la CLI (`telar contestar`) y por la API
(`POST /objetos/<dirección>/contestar`), que llega a quien preguntó. También las dos fuentes que entraron: lo que un
módulo pidió hacer por su página (`concesion:`) y la ventana de un módulo que pide decidir (`ventana:`). Y los alias que
avisan en una línea. Todo con datos de juguete: nada sale de aquí."""

from __future__ import annotations

import contextlib
import io
import json
import os
import stat
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import modulos, objetos
from telar.servicios import ErrorDeServicio


def tarea(id, avance="", historia=(), **mas):
    from telar.servicios import tipos as st
    from telar.tipos.tarea import Cambio

    return st.TareaConVersion(id=id, titulo=f"la {id}", avance=avance, version="v",
                              historia=[Cambio(**c) for c in historia], **mas)


class LoDeclarado(Prueba):
    def test_lo_del_principio_hasta_lo_que_no_es(self):
        dicho, resto = objetos.declarado("pide=decidir · opciones=el 12% | el 8%* · destraba=mando la oferta · "
                                         "vence=2026-12-20 · ¿cuál? · algo=que no es")
        self.assertEqual(dicho, {"pide": "decidir", "opciones": "el 12% | el 8%*", "destraba": "mando la oferta",
                                 "vence": "2026-12-20"})
        self.assertEqual(resto, "¿cuál? · algo=que no es")
        self.assertEqual(objetos.declarado("¿solo la pregunta?"), ({}, "¿solo la pregunta?"))

    def test_las_opciones_con_su_recomendada(self):
        ops, rec = objetos.opciones_declaradas("a | b* |  | c*")
        self.assertEqual([(o.id, o.texto) for o in ops], [("1", "a"), ("2", "b"), ("3", "c")])
        self.assertEqual(rec, "2")  # la primera marcada

    def test_la_forma_comun_nunca_deja_sobre_vacio_ni_una_recomendada_que_no_es(self):
        e = objetos.forma_comun(objetos.Espera(direccion="x:1", tipo="x", clase="x", recomendada="z",
                                               opciones=[objetos.Opcion(id="a")], vence="2026-12-20T10:00:00+00:00"))
        self.assertEqual((e.sobre, e.recomendada), ("x:1", ""))
        self.assertTrue(e.vence.startswith("2026-12-20"))
        self.assertNotIn("+", e.vence)  # la hora de esta máquina, sin zona


class LaTarea(Prueba):
    """El avance de una tarea: su forma común y contestarla."""

    def setUp(self):
        super().setUp()
        self.ctx = SimpleNamespace(config=SimpleNamespace(tipos=(SimpleNamespace(clave="tarea", en="", carpeta="x"),)))
        self.addCleanup(setattr, objetos.Tarea, "_reciente", {})

    def test_las_opciones_que_declara_y_las_de_su_clase(self):
        from telar.servicios import tipos as st

        t1 = tarea("T1", "pregunta 2026-12-10", [{"fecha": "2026-12-10", "tipo": "avance", "texto":
                   "pregunta: opciones=aceptar el 12% | contraofertar un 8%* · destraba=mando la respuesta al colegio · "
                   "vence=2026-12-20 · ¿qué le contesto?"}], proyecto="proyectos/faro")
        t2 = tarea("T2", "cerrar:caduca 2026-12-11", [{"fecha": "2026-12-11", "tipo": "avance", "texto": "cerrar:caduca: ya pasó"}])
        t3 = tarea("T3", "preparado 2026-12-11", [{"fecha": "2026-12-11", "tipo": "avance", "texto": "preparado: pide=aprobar · el correo"}])
        with mock.patch.object(st, "lista", return_value=st.Tareas(tareas=[t1, t2, t3])):
            por = {e.direccion: e for e in objetos.Tarea().esperando(self.ctx)}
        e = por["tarea:T1"]
        self.assertEqual([(o.id, o.texto) for o in e.opciones], [("1", "aceptar el 12%"), ("2", "contraofertar un 8%")])
        self.assertEqual((e.recomendada, e.destraba, e.vence, e.sobre, e.libre, e.contestable),
                         ("2", "mando la respuesta al colegio", "2026-12-20", "tarea:T1", True, True))
        self.assertEqual(e.enlaces, ["proyecto:proyectos/faro"])
        e = por["tarea:T2"]
        self.assertEqual(([o.id for o in e.opciones], e.recomendada, e.destraba), (["cerrar"], "cerrar", "la tarea queda caduca"))
        self.assertEqual(([o.id for o in por["tarea:T3"].opciones], por["tarea:T3"].recomendada), (["aprobar"], "aprobar"))

    def test_contestar_con_una_opcion_queda_como_su_respuesta(self):
        from telar.servicios import tipos as st

        t = tarea("T1", "pregunta 2026-12-10", [{"fecha": "2026-12-10", "tipo": "avance", "texto": "pregunta: opciones=a | b* · ¿cuál?"}])
        with mock.patch.object(st, "obtener", return_value=t), mock.patch.object(st, "aplicar") as aplicar:
            c = objetos.contestar(self.ctx, "tarea:T1", "2", "", "v")
            self.assertEqual(aplicar.call_args.args[1:4], ("T1", "responder", {"texto": "b"}))
            self.assertEqual(aplicar.call_args.kwargs["version"], "v")
            self.assertEqual((c.opcion, c.direccion), ("2", "tarea:T1"))
            # por su texto, y con algo más escrito
            objetos.contestar(self.ctx, "tarea:T1", "A", "pero hoy")
            self.assertEqual(aplicar.call_args.args[3], {"texto": "a: pero hoy"})
            # solo con texto
            objetos.contestar(self.ctx, "tarea:T1", "", "ninguna de las dos")
            self.assertEqual(aplicar.call_args.args[3], {"texto": "ninguna de las dos"})
            # también como acción de un objeto (POST /objetos/…/acciones/contestar)
            h = objetos.hacer(self.ctx, "tarea:T1", "contestar", {"opcion": "1"}, "v")
            self.assertEqual((h.accion, h.resultado["opcion"]), ("contestar", "1"))
            # lo que no es una opción, 422; nada, 422
            for opcion, texto in (("c", ""), ("", " ")):
                with self.subTest(opcion=opcion), self.assertRaises(ErrorDeServicio) as e:
                    objetos.contestar(self.ctx, "tarea:T1", opcion, texto)
                self.assertEqual(e.exception.codigo, 422)

    def test_cerrar_la_cierra_como_propone(self):
        from telar.servicios import tipos as st

        t = tarea("T2", "cerrar:caduca 2026-12-11", [{"fecha": "2026-12-11", "tipo": "avance", "texto": "cerrar:caduca: ya pasó"}])
        with mock.patch.object(st, "obtener", return_value=t), mock.patch.object(st, "aplicar") as aplicar:
            c = objetos.contestar(self.ctx, "tarea:T2", "cerrar", "", "v")
        self.assertEqual(aplicar.call_args.args[1:4], ("T2", "cerrar", {"como": "caduca", "nota": ""}))
        self.assertEqual(c.dice, "cerrada: caduca")

    def test_sin_propuesta_no_espera(self):
        from telar.servicios import tipos as st

        with mock.patch.object(st, "obtener", return_value=tarea("T9")), self.assertRaises(ErrorDeServicio) as e:
            objetos.contestar(self.ctx, "tarea:T9", "", "hola")
        self.assertEqual(e.exception.codigo, 409)


class ElRetenido(Prueba):
    def setUp(self):
        super().setUp()
        self.ctx = SimpleNamespace(config=SimpleNamespace())
        self.m = {"id": "m1", "de": "Faro", "para": "Telar", "texto": "hola", "creado": "2026-12-10T10:00:00", "motivo": "cadena"}

    def test_su_forma_y_soltarlo_o_descartarlo(self):
        from telar.ordenes import mensaje as om
        from telar.servicios import mensajes

        e = objetos.Mensaje()._espera(self.m)
        self.assertEqual([o.id for o in e.opciones], ["soltar", "descartar"])
        self.assertEqual((e.libre, e.destraba), (False, "soltarlo se lo entrega a «Telar»"))
        with mock.patch.object(objetos.Mensaje, "_registro", return_value=[self.m]), \
                mock.patch.object(om, "retenidos", side_effect=lambda lista: lista), \
                mock.patch.object(mensajes, "soltar", return_value=mensajes.Enviado(id="m1")) as soltar, \
                mock.patch.object(mensajes, "descartar", return_value=mensajes.Enviado(id="m1")) as descartar:
            c = objetos.contestar(self.ctx, "mensaje:m1", "soltar")
            soltar.assert_called_once_with(self.ctx, "m1", por="persona")
            self.assertEqual(c.a, "hilo:Telar")
            c = objetos.contestar(self.ctx, "mensaje:m1", "descartar")
            self.assertEqual((descartar.call_args.args[1], c.a), ("m1", "hilo:Faro"))
            with self.assertRaises(ErrorDeServicio) as e:
                objetos.contestar(self.ctx, "mensaje:m1", "", "un texto")
            self.assertEqual(e.exception.codigo, 422)
        with mock.patch.object(objetos.Mensaje, "_registro", return_value=[]), self.assertRaises(ErrorDeServicio) as e:
            objetos.contestar(self.ctx, "mensaje:m1", "soltar")
        self.assertEqual(e.exception.codigo, 409)

    def test_un_agente_no_lo_decide(self):
        """Ni soltarlo ni descartarlo, diga lo que diga en los parámetros: el freno es para que mire la persona."""
        from telar.ordenes import mensaje as om

        nada = AssertionError("no debía llegar al bus")
        with mock.patch.object(objetos.Mensaje, "_registro", return_value=[self.m]), \
                mock.patch.object(om, "soltar", side_effect=nada), mock.patch.object(om, "descartar", side_effect=nada), \
                mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}):
            for opcion in ("soltar", "descartar"):
                with self.subTest(opcion):
                    for hacer in (lambda: objetos.contestar(self.ctx, "mensaje:m1", opcion, extra={"por": "persona"}),
                                  lambda: objetos.hacer(self.ctx, "mensaje:m1", "contestar", {"opcion": opcion, "por": "persona"})):
                        with self.assertRaises(ErrorDeServicio) as e:
                            hacer()
                        self.assertEqual(e.exception.codigo, 403)
                        self.assertIn("hilo:Faro", str(e.exception))


class LaPreguntaEnVivo(Prueba):
    PREGUNTAS = [{"pregunta": "¿Qué tema?", "opciones": [{"etiqueta": "Oscuro", "descripcion": "de noche"}, {"etiqueta": "Claro"}]}]

    def test_su_forma_y_contestarla_llega_a_su_dialogo(self):
        from telar.servicios import historias

        e = objetos.Permiso()._espera({"nombre": "Faro", "atencion_desde": ""}, "", "", "pregunta", self.PREGUNTAS, "p1")
        self.assertEqual([(o.id, o.nota) for o in e.opciones], [("Oscuro", "de noche"), ("Claro", "")])
        self.assertEqual((e.sobre, e.contestable, e.libre), ("hilo:Faro", True, True))
        ctx = SimpleNamespace(config=SimpleNamespace())
        with mock.patch.object(objetos, "_lo_que_pide", return_value=("", "pregunta", self.PREGUNTAS, "p1")), \
                mock.patch.object(historias, "responder", return_value=historias.Respondido(ok=True, tomada=True)) as r:
            c = objetos.contestar(ctx, "permiso:Faro", "oscuro")
        self.assertEqual(r.call_args.args[1:], ("Faro", "p1", {"¿Qué tema?": "Oscuro"}))
        self.assertEqual((c.dice, c.a), ("respondida: el agente sigue", "hilo:Faro"))

    def test_el_permiso_del_motor_no_se_contesta_aqui(self):
        e = objetos.Permiso()._espera({"nombre": "Faro", "atencion_desde": ""}, "", "Bash: rm", "", [], "")
        self.assertFalse(e.contestable)
        with mock.patch.object(objetos, "_lo_que_pide", return_value=("Bash: rm", "", [], "")), \
                self.assertRaises(ErrorDeServicio) as x:
            objetos.contestar(SimpleNamespace(config=SimpleNamespace()), "permiso:Faro", "", "sí")
        self.assertEqual(x.exception.codigo, 409)
        self.assertIn("terminal", str(x.exception))


# un módulo de mentira con una consulta como las de antes (sus opciones en `campos`), y otro que ya da
# la forma común arriba y declara `contestar`
PROGRAMA = r"""#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
aqui = Path(os.environ["TELAR_MODULO"])
p = json.load(sys.stdin)
with open(aqui / "pedidos.log", "a") as f:
    f.write(json.dumps({"verbo": sys.argv[1], "p": p}) + "\n")
if sys.argv[1] == "esperan":
    print(json.dumps({"esperas": [
        {"id": "r/1", "clase": "decide", "titulo": "¿Cuál?", "campos": {"recomendada": "b", "vence": "2026-12-20",
         "opciones": [{"id": "a", "texto": "la a", "accion": ""}, {"id": "b", "texto": "la b", "recomendada": True}]}},
        {"id": "r/2", "titulo": "¿Y esta?", "opciones": [{"id": "si", "texto": "sí"}], "recomendada": "si",
         "destraba": "el agente sigue", "sobre": "tarea:T84", "libre": False}]}))
elif sys.argv[1] == "ver":
    print(json.dumps({"titulo": "la " + p["id"]}))
else:
    print(json.dumps({"dice": "le avisé a quien preguntó", "a": "hilo:Faro"}))
"""

MANIFIESTO = """nombre = "consultas"
[ordenes.ver]
comando = ["bin/p", "ver"]
consulta = true
[ordenes.esperan]
comando = ["bin/p", "esperan"]
consulta = true
[ordenes.{verbo}]
comando = ["bin/p", "{verbo}"]
consulta = true
[objetos.consulta]
ver = "ver"
esperando = "esperan"
acciones = ["{verbo}"]
"""


class LaDeUnModulo(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.carpeta = Path(self.tmp.name) / "consultas"
        (self.carpeta / "bin").mkdir(parents=True)
        b = self.carpeta / "bin" / "p"
        b.write_text(PROGRAMA)
        b.chmod(b.stat().st_mode | stat.S_IEXEC)

    def ctx(self, verbo):
        (self.carpeta / "modulo.toml").write_text(MANIFIESTO.replace("{verbo}", verbo))
        m = modulos.leer("consultas", self.carpeta)
        return SimpleNamespace(config=SimpleNamespace(raiz=Path(self.tmp.name), modulos=(m,), repos=(), bus=None, origen=None))

    def pedidos(self):
        return [json.loads(x) for x in (self.carpeta / "pedidos.log").read_text().splitlines()]

    def test_la_forma_comun_de_arriba_o_de_sus_campos(self):
        ctx = self.ctx("responder")
        a, b = objetos.tipos(ctx)["consulta"].esperando(ctx)
        self.assertEqual(([o.id for o in a.opciones], a.recomendada, a.vence, a.sobre, a.libre),
                         (["a", "b"], "b", "2026-12-20", "consulta:r/1", True))
        self.assertEqual((b.recomendada, b.destraba, b.sobre, b.libre), ("si", "el agente sigue", "tarea:T84", False))

    def test_contestar_corre_su_responder_si_no_declara_contestar(self):
        ctx = self.ctx("responder")
        c = objetos.contestar(ctx, "consulta:r/1", "b", "", "v3", por="persona")
        self.assertEqual(self.pedidos()[-1], {"verbo": "responder", "p": {"id": "r/1", "opcion": "b", "version": "v3"}})
        self.assertEqual((c.dice, c.a), ("le avisé a quien preguntó", "hilo:Faro"))

    def test_y_su_contestar_si_lo_declara_con_quien_contesta(self):
        ctx = self.ctx("contestar")
        objetos.contestar(ctx, "consulta:r/2", "si", "", "", por="hilo:Faro")
        self.assertEqual(self.pedidos()[-1]["p"], {"id": "r/2", "opcion": "si", "texto": "", "version": "", "por": "hilo:Faro"})


class LaConcesion(Prueba):
    """Lo que un módulo pidió hacer por su página: espera a la persona aunque se cierre la página."""

    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        m = modulos.leer("gantt", Path(self.tmp.name), texto='[vistas.pestana]\naparece = "pestana"\ncomando = ["x"]\n'
                                                             '[permisos]\nordenes = ["fecha"]\n')
        self.ctx = SimpleNamespace(config=SimpleNamespace(estado=Path(self.tmp.name), modulos=(m,)))

    def test_pedida_espera_y_contestarla_la_anota(self):
        from telar import concesiones
        from telar.servicios import lienzos

        with self.assertRaises(ErrorDeServicio) as e:
            lienzos.pedir(self.ctx, "bloque:gantt", "fecha", {})
        self.assertEqual((e.exception.codigo, e.exception.datos["permiso"]["direccion"]), (403, "concesion:gantt/fecha"))
        (x,) = objetos.Concesion().esperando(self.ctx)
        self.assertEqual((x.direccion, [o.id for o in x.opciones], x.enlaces), ("concesion:gantt/fecha",
                                                                              ["concedido", "negado"], ["bloque:gantt"]))
        c = objetos.contestar(self.ctx, "concesion:gantt/fecha", "concedido")
        self.assertEqual(concesiones.decision(self.ctx.config, "gantt", "fecha"), "concedido")
        self.assertEqual((objetos.Concesion().esperando(self.ctx), c.opcion), ([], "concedido"))
        with self.assertRaises(ErrorDeServicio) as e:
            objetos.contestar(self.ctx, "concesion:gantt/fecha", "negado")
        self.assertEqual(e.exception.codigo, 409)

    def test_el_dialogo_de_la_pagina_tambien_la_saca(self):
        from telar import concesiones
        from telar.servicios import lienzos

        concesiones.pedir(self.ctx.config, "gantt", "fecha", "bloque:gantt", "cambiar fechas")
        lienzos.conceder(self.ctx, "gantt", "fecha", "olvidar")  # «solo esta vez»
        self.assertEqual(objetos.Concesion().esperando(self.ctx), [])

    def test_una_negada_no_vuelve_a_esperar(self):
        from telar import concesiones
        from telar.servicios import lienzos

        concesiones.decidir(self.ctx.config, "gantt", "fecha", "negado")
        with self.assertRaises(ErrorDeServicio):
            lienzos.pedir(self.ctx, "bloque:gantt", "fecha", {})
        self.assertEqual(objetos.Concesion().esperando(self.ctx), [])


VENTANAS = """nombre = "avisos"
[ordenes.esperan]
comando = ["bin/a", "esperan"]
consulta = true
[ordenes.elegir]
comando = ["bin/a", "elegir"]
consulta = true
[ventanas]
consulta = "esperan"
acciones = ["elegir"]
"""

PROGRAMA_VENTANAS = r"""#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
aqui = Path(os.environ["TELAR_MODULO"])
p = json.load(sys.stdin)
with open(aqui / "pedidos.log", "a") as f:
    f.write(json.dumps({"verbo": sys.argv[1], "p": p}) + "\n")
if sys.argv[1] == "esperan":
    print(json.dumps({"ventanas": json.loads((aqui / "ventanas.json").read_text())}))
else:
    print(json.dumps({"dice": "elegido"}))
"""


class LaVentana(Prueba):
    def setUp(self):
        super().setUp()
        from telar.servicios import ventanas

        self.v = ventanas
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.carpeta = Path(self.tmp.name) / "avisos"
        (self.carpeta / "bin").mkdir(parents=True)
        a = self.carpeta / "bin" / "a"
        a.write_text(PROGRAMA_VENTANAS)
        a.chmod(a.stat().st_mode | stat.S_IEXEC)
        (self.carpeta / "modulo.toml").write_text(VENTANAS)
        m = modulos.leer("avisos", self.carpeta)
        estado = Path(self.tmp.name) / "estado"
        estado.mkdir()
        self.ctx = SimpleNamespace(config=SimpleNamespace(raiz=Path(self.tmp.name), modulos=(m,), repos=(), bus=None,
                                                          origen=None, estado=estado, mundos=()))
        self.limpiar()
        self.addCleanup(self.limpiar)

    def limpiar(self):
        self.v._cache.clear()
        self.v._decisiones = (0.0, [])

    def poner(self, ventanas):
        (self.carpeta / "ventanas.json").write_text(json.dumps(ventanas, ensure_ascii=False))
        self.limpiar()

    def test_la_que_pide_decidir_es_una_decision_y_contestarla_corre_su_opcion(self):
        self.poner([
            {"id": "c1", "version": "7", "titulo": "chat con Ana", "mundo": "trabajo", "desde": "2026-12-10T10:00:00",
             "decision": {"pregunta": "¿Le confirmo la hora?", "recomendada": "si", "destraba": "Ana recibe la respuesta",
                          "vence": "2026-12-12", "sobre": "whatsapp:ana",
                          "opciones": [{"id": "si", "texto": "confirmarla", "verbo": "elegir", "params": {"r": "si"}},
                                       {"id": "no", "texto": "otra hora", "verbo": "elegir", "params": {"r": "no"}}],
                          "libre": {"verbo": "elegir", "params": {"r": "otra"}, "campo": "nota"}}},
            {"id": "c2", "titulo": "solo avisa"}])
        (e,) = objetos.Ventana().esperando(self.ctx)
        self.assertEqual((e.direccion, e.titulo, e.recomendada, e.destraba, e.vence, e.sobre, e.mundo, e.libre),
                         ("ventana:avisos/c1", "¿Le confirmo la hora?", "si", "Ana recibe la respuesta", "2026-12-12",
                          "whatsapp:ana", "trabajo", True))
        c = objetos.contestar(self.ctx, "ventana:avisos/c1", "no", "a las 16", "7")
        pedido = [x for x in (json.loads(y) for y in (self.carpeta / "pedidos.log").read_text().splitlines())
                  if x["verbo"] == "elegir"][-1]
        self.assertEqual(pedido["p"], {"r": "no", "nota": "a las 16", "por": "persona"})
        self.assertEqual(c.dice, "elegido")
        with self.assertRaises(ErrorDeServicio) as x:
            objetos.contestar(self.ctx, "ventana:avisos/c1", "si", "", "6")
        self.assertEqual(x.exception.codigo, 409)
        # la página la recibe igual, con lo que pide decidir revisado
        (pag,) = [w for w in self.v.listar(self.ctx)["ventanas"] if w["id"] == "c1"]
        self.assertEqual([o["id"] for o in pag["decision"]["opciones"]], ["si", "no"])

    def test_una_opcion_que_no_es_un_boton_suyo_no_sale(self):
        self.poner([{"id": "c1", "decision": {"opciones": [{"id": "x", "verbo": "borrar", "params": {}}]}}])
        self.assertEqual(objetos.Ventana().esperando(self.ctx), [])
        self.assertIn("decision.opciones[0]", self.v.listar(self.ctx)["fallas"][0]["error"])


class LaOrden(Prueba):
    def correr(self, *args, entorno=None):
        from telar.ordenes import contestar

        salida, error = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(error), \
                mock.patch.dict("os.environ", entorno or {}, clear=False):
            codigo = contestar.main(list(args), SimpleNamespace(config=SimpleNamespace()))
        return codigo, salida.getvalue(), error.getvalue()

    def test_contesta_y_dice_quien(self):
        hecho = objetos.Contestado(direccion="tarea:T1", opcion="2", dice="respondida", a="hilo:Faro")
        with mock.patch.object(objetos, "contestar", return_value=hecho) as c:
            codigo, texto, _ = self.correr("tarea:T1", "2", "--version", "v", entorno={"TELAR_HILO": ""})
            self.assertEqual((codigo, c.call_args.args[1:5]), (0, ("tarea:T1", "2", "", "v")))
            # quién contesta no lo dice la orden: lo fija objetos.contestar con el entorno (LoFijaTelar)
            self.assertEqual((c.call_args.args[5], c.call_args.kwargs.get("por")), ({}, None))
            self.assertIn("respondida", texto)
            codigo, texto, _ = self.correr("permiso:Faro", "--respuesta", "¿Qué?=Esto", "--json", entorno={"TELAR_HILO": "Telar"})
            self.assertEqual(c.call_args.args[5], {"respuestas": {"¿Qué?": "Esto"}})
            self.assertEqual(json.loads(texto)["dice"], "respondida")

    def test_sin_opcion_la_muestra(self):
        from telar.ordenes import contestar

        e = objetos.forma_comun(objetos.Espera(direccion="tarea:T1", tipo="tarea", clase="avance:pregunta", titulo="¿Cuál?",
                                               opciones=[objetos.Opcion(id="1", texto="a"), objetos.Opcion(id="2", texto="b")],
                                               recomendada="2", destraba="mando la oferta", vence="2026-12-20", libre=True))
        with mock.patch.object(contestar, "la_espera", return_value=e):
            codigo, texto, _ = self.correr("tarea:T1")
        self.assertEqual(codigo, 0)
        self.assertIn("★ 2", texto)
        self.assertIn("destraba: mando la oferta", texto)
        self.assertIn("telar contestar tarea:T1 2", texto)

    def test_lo_que_no_sirve(self):
        with mock.patch.object(objetos, "contestar", side_effect=ErrorDeServicio("no es una opción", 422)):
            codigo, _, error = self.correr("tarea:T1", "9")
        self.assertEqual(codigo, 1)
        self.assertIn("no es una opción", error)

    def test_esta_en_la_ayuda(self):
        from telar import cli

        self.assertIn("contestar", cli.ORDENES)


class LosAlias(Prueba):
    """Lo reemplazado sigue andando y avisa en una línea qué lo reemplaza."""

    def test_soltar_un_retenido(self):
        from telar.ordenes import mensaje
        from telar.servicios import mensajes

        error = io.StringIO()
        with contextlib.redirect_stderr(error), contextlib.redirect_stdout(io.StringIO()), \
                mock.patch.object(mensajes, "soltar", return_value=mensajes.Enviado(id="m1", para="Telar")):
            self.assertEqual(mensaje.main(["--soltar", "m1"], SimpleNamespace(config=SimpleNamespace())), 0)
        self.assertEqual(error.getvalue().strip().count("\n"), 0)
        self.assertIn("telar contestar mensaje:m1 soltar", error.getvalue())

    def test_responder_una_tarea(self):
        from telar.ordenes import objeto

        error = io.StringIO()
        hecho = objetos.Hecho(direccion="tarea:T1", accion="responder")
        with contextlib.redirect_stderr(error), contextlib.redirect_stdout(io.StringIO()), \
                mock.patch.object(objetos, "hacer", return_value=hecho):
            objeto.main(["tarea:T1", "responder", "--params", '{"texto": "sí"}', "--json"], SimpleNamespace(config=SimpleNamespace()))
        self.assertIn("telar contestar tarea:T1", error.getvalue())


try:
    from fastapi.testclient import TestClient

    from telar import api
except ImportError:  # sin el extra «serve»
    api = None


@unittest.skipIf(api is None, "sin fastapi")
class LaApi(Prueba):
    def setUp(self):
        super().setUp()
        api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=SimpleNamespace(modulos=()))
        self.addCleanup(api.app.dependency_overrides.clear)

    def test_contestar_contesta_la_persona(self):
        hecho = objetos.Contestado(direccion="tarea:T1", opcion="2", dice="respondida")
        with mock.patch.object(objetos, "contestar", return_value=hecho) as c:
            r = TestClient(api.app).post("/objetos/tarea:T1/contestar", json={"opcion": "2", "version": "v"})
        self.assertEqual((r.status_code, r.json()["dice"]), (200, "respondida"))
        self.assertEqual((c.call_args.args[1:6], c.call_args.kwargs), (("tarea:T1", "2", "", "v", {}), {"por": "persona"}))
        with mock.patch.object(objetos, "contestar", side_effect=ErrorDeServicio("ya no espera", 409)):
            self.assertEqual(TestClient(api.app).post("/objetos/tarea:T1/contestar", json={}).status_code, 409)

    def test_las_rutas_de_antes_avisan(self):
        from telar.servicios import mensajes

        with mock.patch.object(mensajes, "soltar", return_value=mensajes.Enviado(id="m1")):
            r = TestClient(api.app).post("/mensajes/m1/soltar")
        self.assertEqual(r.status_code, 200)
        self.assertIn("/objetos/mensaje:m1/contestar", r.headers[api.ALIAS])


if __name__ == "__main__":  # pragma: no cover
    unittest.main()
