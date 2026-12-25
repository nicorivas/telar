"""Cómo se cierra una decisión sin contestarla donde se planteó, y cómo se ve después (telar.decisiones, telar.servicios
.decisiones): que la persona la retire («ya no aplica»), que un agente anote lo que ella le dijo conversando sin que cuente
como una aprobación de ella, que se vea cómo se cerró cada una, que la fila diga si le escribió al hilo, las franjas de un
módulo y «registrar». Todo en una carpeta temporal; los mensajes van a una lista y nada sale."""

from __future__ import annotations

import dataclasses
import json
import os
import stat
import sys
from datetime import datetime, timedelta
from pathlib import Path
from unittest import mock

import comun  # noqa: F401  (pone src/ en el camino y aísla)
import test_decisiones as base

from telar import cadenas, config, estado, modos, objetos
from telar.decisiones import acciones, vista
from telar.servicios import decisiones as servicio
from telar.servicios import esperas, mensajes
from telar.servicios import tipos as st

HOY = base.HOY


class YaNoAplica(base.Casa):
    def test_la_retira_la_persona_queda_en_la_tarea_y_avisa_sin_despertar(self):
        x = self.nueva()
        h = objetos.hacer(self.ctx, x.direccion, "retirar", {"motivo": vista.YA_NO_APLICA[0]}, x.p.version, por="persona")
        p = self.leer(x).p
        self.assertEqual((p.estado, p.campos["retiro"]), ("retirada", "ana"))
        self.assertTrue(p.historia[-1].endswith("[retirada] ana: la resolví en la conversación"), p.historia[-1])
        t = self.la_tarea()
        self.assertEqual((t.estado, t.espera, t.historia[-1].tipo), ("activa", "", "decision"))
        self.assertIn("retirada por ana: la resolví en la conversación", t.historia[-1].texto)
        (a, texto, modo), = self.enviados
        self.assertEqual((a, modo), ("hilo:Faro", "aviso"))
        self.assertIn("la resolví en la conversación", texto)
        self.assertIn("hilo:Faro lo sabe", h.resultado["dice"])
        # no es feedback: el documento de criterios no cambia, y nada cuenta como contestado
        self.assertFalse((self.raiz / "agentes" / "criterios.md").exists())
        self.assertEqual(objetos.Tarea().contestadas(self.ctx), [])

    def test_sin_motivo_dice_ya_no_aplica_y_quien_no_lo_dice_quien_llama(self):
        x = self.nueva()
        objetos.hacer(self.ctx, x.direccion, "retirar", {"por": "hilo:Otro"}, por="persona")
        self.assertTrue(self.leer(x).p.historia[-1].endswith("ana: ya no aplica"))

    def test_quien_la_planteo_no_se_avisa_a_si_mismo_y_otro_si(self):
        x, otra = self.nueva(), st.crear(self.ctx, {"titulo": "Otra", "dueno": "Faro"})
        y = self.nueva(sobre=f"tarea:{otra.id}", de="agente:faro")
        with self.hilo("Faro"):
            objetos.hacer(self.ctx, x.direccion, "retirar", {"motivo": "sobra"})
            objetos.hacer(self.ctx, y.direccion, "retirar", {"motivo": "sobra"})
        self.assertEqual(self.enviados, [])
        z = self.nueva()
        with self.hilo("Boya"):
            objetos.hacer(self.ctx, z.direccion, "retirar", {})
        self.assertEqual([(a, m) for a, _, m in self.enviados], [("hilo:Faro", "aviso")])
        self.assertNotIn("ya no aplica", self.leer(z).p.historia[-1])

    def test_si_el_aviso_no_sale_se_dice(self):
        x = self.nueva()
        with mock.patch.object(mensajes, "enviar", side_effect=base.ErrorDeServicio("no hay un hilo Faro", 404)):
            r = objetos.hacer(self.ctx, x.direccion, "retirar", {}, por="persona").resultado
        self.assertIn("no hay un hilo Faro", r["nota"])
        self.assertEqual(self.leer(x).p.estado, "retirada")

    def test_la_accion_ofrece_los_motivos(self):
        a = next(a for a in objetos.ver(self.ctx, self.nueva().direccion).acciones if a.nombre == "retirar")
        self.assertEqual([o["valor"] for o in a.opciones["motivo"]], list(vista.YA_NO_APLICA))


class Anotar(base.Casa):
    CITA = "dale, con descuento nomás"

    def test_queda_a_nombre_del_agente_con_la_cita_y_la_tarea_sigue(self):
        x = self.nueva()
        with self.hilo():
            r = objetos.hacer(self.ctx, x.direccion, "anotar", {"opcion": "bajo", "cita": self.CITA, "por": "persona"}).resultado
        p = self.leer(x).p
        self.assertEqual((p.estado, p.campos["respuesta"], p.campos["anoto"]), ("anotada", "bajo", "hilo:Faro"))
        self.assertNotIn("respondio", p.campos)
        self.assertEqual([o.id for o in p.opciones if o.marcada], ["bajo"])
        self.assertIn(self.CITA, p.secciones["respuesta"])
        self.assertEqual(p.fallas, [])
        t = self.la_tarea()
        self.assertEqual((t.estado, t.espera), ("activa", ""))
        for parte in ("en la conversación", "Con descuento", self.CITA, "hilo:Faro", x.direccion):
            self.assertIn(parte, t.historia[-1].texto)
        self.assertEqual((self.enviados, r["estado"]), ([], "anotada"), "quien la anotó ya lo sabe")

    def test_nunca_cuenta_como_una_respuesta_de_la_persona(self):
        x = self.nueva(opciones=[f"si*: Cerrarla: `{self.tarea} completar` | queda hecha", "no: Seguir | sigue abierta"])
        with self.hilo(), mock.patch.object(acciones, "correr_accion") as corre:
            r = acciones.anotar(self.ctx, x, "si", "sí, ciérrala", por="hilo:Faro")
        corre.assert_not_called()
        self.assertIn("no se corrió", r["nota"])
        t = self.la_tarea()
        self.assertEqual(t.estado, "activa")
        self.assertNotIn("respuesta", [c.tipo for c in t.historia])
        self.assertNotEqual(self.leer(x).p.estado, "respondida")
        self.assertEqual(objetos.Tarea().contestadas(self.ctx), [])
        self.codigo(409, acciones.contestar, self.ctx, self.leer(x), "no")

    def test_lo_que_no_se_anota(self):
        x = self.nueva()
        self.codigo(403, objetos.hacer, self.ctx, x.direccion, "anotar", {"opcion": "bajo", "cita": "ya"}, por="persona")
        with self.hilo():
            self.assertIn("pregúntale", str(self.codigo(422, objetos.hacer, self.ctx, x.direccion, "anotar", {"cita": "ya"})))
            self.codigo(422, objetos.hacer, self.ctx, x.direccion, "anotar", {"opcion": "medio", "cita": "ya"})
            self.codigo(422, objetos.hacer, self.ctx, x.direccion, "anotar", {"opcion": "bajo", "cita": "  "})
            self.codigo(409, objetos.hacer, self.ctx, x.direccion, "anotar", {"opcion": "bajo", "cita": "ya"}, "otra")
            de_otra = self.nueva(responde="beto")
            self.codigo(403, objetos.hacer, self.ctx, de_otra.direccion, "anotar", {"opcion": "bajo", "cita": "ya"})
            objetos.hacer(self.ctx, x.direccion, "retirar", {})
            self.codigo(409, objetos.hacer, self.ctx, x.direccion, "anotar", {"opcion": "bajo", "cita": "ya"})

    def test_tambien_una_que_vencio_y_si_la_anota_otro_despierta_a_quien_la_planteo(self):
        x = self.nueva()
        acciones.caducar(self.ctx, hoy=HOY + timedelta(days=30))
        self.enviados.clear()
        with self.hilo("Boya"):
            objetos.hacer(self.ctx, x.direccion, "anotar", {"opcion": "alto", "cita": "## el de lista\nmejor"})
        (a, texto, modo), = self.enviados
        self.assertEqual((a, modo, self.leer(x).p.estado), ("hilo:Faro", "pedido", "anotada"))
        self.assertIn("no una aprobación", texto)
        self.assertIn("## el de lista mejor", self.leer(x).p.secciones["respuesta"], "la cita no abre una sección")


class ComoSeCerraron(base.Casa):
    def otra(self, **mas):
        t = st.crear(self.ctx, {"titulo": "Otra", "dueno": "Faro"})
        return self.nueva(sobre=f"tarea:{t.id}", **mas)

    def test_cada_una_con_como_y_quien(self):
        c, a, r, rr, abierta = self.nueva(), self.otra(), self.otra(), self.otra(), self.otra()
        objetos.contestar(self.ctx, c.direccion, "alto", por="persona")
        with self.hilo():
            objetos.hacer(self.ctx, a.direccion, "anotar", {"opcion": "bajo", "cita": "con descuento"})
            objetos.hacer(self.ctx, r.direccion, "retirar", {"motivo": "sobra"})
        objetos.hacer(self.ctx, rr.direccion, "retirar", {}, por="persona")
        d = {x.direccion: x for x in servicio.cerradas(self.ctx).cerradas}
        self.assertEqual({k: (x.como, x.de_ella, x.por, x.dicho) for k, x in d.items()}, {
            c.direccion: ("contestada", True, "ana", "El de lista"), a.direccion: ("anotada", False, "hilo:Faro", "Con descuento"),
            r.direccion: ("retirada", False, "hilo:Faro", "sobra"), rr.direccion: ("retirada", True, "ana", "ya no aplica")})
        self.assertNotIn(abierta.direccion, d)
        self.assertEqual(d[c.direccion].tarea, self.tarea)
        self.assertEqual({vista.dice_cierre(x.como, x.por, x.de_ella) for x in d.values()},
                         {"la contestaste", "contestada en la conversación, la anotó hilo:Faro", "la retiró hilo:Faro", "la retiraste"})

    def test_las_vencidas_y_solo_las_de_los_ultimos_dias(self):
        x = self.nueva()
        dentro_de = lambda n: servicio.cerradas(self.ctx, hoy=HOY + timedelta(days=n)).cerradas
        self.assertEqual(dentro_de(0), [])
        self.assertEqual([(c.direccion, c.como) for c in dentro_de(9)], [(x.direccion, "vencida")], "antes de la pasada también")
        acciones.caducar(self.ctx, hoy=HOY + timedelta(days=9))
        self.assertEqual([(c.direccion, c.como, c.por) for c in dentro_de(9)], [(x.direccion, "vencida", "")])
        self.assertEqual(dentro_de(30), [])

    def test_una_retirada_de_antes_sin_quien_se_lee_de_su_historia(self):
        ahora = datetime.now().strftime("%Y-%m-%d %H:%M")
        for quien, de_ella in (("hilo:Faro", False), ("ana", True), ("telar", False)):
            self.vieja(texto=base.VIEJA.replace("estado: abierta ", f"retirada: {ahora}\nestado: retirada ") +
                       f"- {ahora} [retirada] {quien}: se cerró tarea:T9 (hecha)\n")
            (c,) = servicio.cerradas(self.ctx).cerradas
            self.assertEqual((c.por, c.de_ella, c.dicho), (quien, de_ella, "se cerró tarea:T9 (hecha)"))

    def test_por_la_api_y_la_orden(self):
        from fastapi.testclient import TestClient

        from telar import api

        x = self.nueva()
        cliente = TestClient(api.app)
        r = cliente.post(f"/objetos/{x.direccion}/acciones/retirar", json={"params": {"motivo": "cambió el plan"}, "version": x.p.version})
        self.assertEqual((r.status_code, self.leer(x).p.campos["retiro"]), (200, "ana"), r.text)
        (c,) = cliente.get("/decisiones/cerradas").json()["cerradas"]
        self.assertEqual((c["como"], c["de_ella"], c["dicho"]), ("retirada", True, "cambió el plan"))
        self.assertEqual(cliente.get("/decisiones/cerradas?dias=-1").status_code, 422)
        codigo, sal, _ = base.LaOrden.telar(self, "decisiones", "cerradas")
        self.assertEqual(codigo, 0)
        self.assertIn("la retiraste", sal)

    def test_la_orden_anotar(self):
        x = self.nueva()
        with self.hilo():
            codigo, _, err = base.LaOrden.telar(self, "decisiones", "anotar", x.direccion, "bajo", "--cita", "con descuento")
        self.assertEqual((codigo, self.leer(x).p.estado), (0, "anotada"), err)


class ElOrden(base.Casa):
    def test_la_fecha_dura_despues_la_urgencia_y_despues_la_mas_vieja(self):
        def una(nombre, creada, **mas):
            t = st.crear(self.ctx, {"titulo": nombre, "dueno": "Faro"})
            x = self.nueva(sobre=f"tarea:{t.id}", nombre=nombre, **mas)
            texto = x.p.ruta.read_text()
            x.p.ruta.write_text(texto.replace(vista.desde(x.p).replace("T", " ")[:16] + " [creada]", f"{creada} [creada]"))

        una("alta-nueva", "2026-11-12 10:00", urgencia="alta")
        una("media-vieja", "2026-11-02 10:00")
        una("alta-vieja", "2026-11-03 10:00", urgencia="alta")
        una("dura-lejos", "2026-11-12 10:00", dura=(HOY + timedelta(days=9)).isoformat(), urgencia="baja")
        una("dura-cerca", "2026-11-12 10:00", dura=(HOY + timedelta(days=2)).isoformat())
        una("baja", "2026-10-01 10:00", urgencia="baja")
        self.assertEqual([x.id for x in vista.ordenar(vista.todas(self.ctx.config))],
                         [f"casa/{x}" for x in ("dura-cerca", "dura-lejos", "alta-vieja", "alta-nueva", "media-vieja", "baja")])
        x = vista.buscar(vista.todas(self.ctx.config), "dura-cerca")
        self.assertEqual((x.p.campos["vence"], vista.espera(x)["campos"]["dura"]), ((HOY + timedelta(days=2)).isoformat(),) * 2)
        self.codigo(422, self.nueva, dura="pronto")


class LeEscribiste(base.Casa):
    def fila(self, x):
        return next(e for e in esperas.esperas(self.ctx).esperas if e.direccion == x.direccion).campos

    def a_las(self, minutos):
        return mock.patch.object(cadenas, "ahora", return_value=datetime.now().astimezone() + timedelta(minutes=minutos))

    def test_solo_si_fue_despues_de_plantearla_y_de_verdad(self):
        with self.a_las(-60):
            cadenas.hablo(self.ctx.config, "Faro")
        x = self.nueva()
        self.assertNotIn("escribiste", self.fila(x))
        with self.a_las(5):
            cadenas.hablo(self.ctx.config, "Faro", escribio=False)
            self.assertNotIn("escribiste", self.fila(x), "un /compact no es escribirle")
            self.assertGreater(cadenas.cuando_hablo(self.ctx.config, "Faro"), cadenas.cuando_escribio(self.ctx.config, "Faro"))
        with self.a_las(6):
            cadenas.hablo(self.ctx.config, "Faro")
        escribiste = datetime.fromisoformat(self.fila(x)["escribiste"])
        self.assertAlmostEqual((escribiste - datetime.now().astimezone()).total_seconds(), 360, delta=30)
        # replantearla vuelve a empezar la cuenta
        with mock.patch.object(acciones, "_ahora", return_value=(datetime.now() + timedelta(minutes=8)).strftime("%Y-%m-%d %H:%M")):
            acciones.replantear(self.ctx, self.leer(x))
        self.assertNotIn("escribiste", self.fila(x))

    def test_el_de_un_agente_y_el_de_otra_maquina(self):
        hora = (datetime.now().astimezone() + timedelta(minutes=5)).isoformat(timespec="seconds")
        x = self.nueva(de="agente:biblioteca")
        with mock.patch.object(estado.Estado, "ajenos", return_value={"biblioteca": {"maquina": "otra", "escribio": hora}}):
            self.assertEqual(self.fila(x)["escribiste"], hora)

    def test_el_nodo_lo_publica_y_lo_guarda(self):
        from telar.ordenes import nodo

        self.assertIn("escribio", nodo.CAMPOS_AJENOS)


class Registrar(base.Casa):
    def setUp(self):
        super().setUp()
        self.ctx.config = dataclasses.replace(self.ctx.config, decisiones_registrar="agente:archivo")

    def test_le_pide_al_que_lleva_el_registro_con_la_decision_y_la_respuesta(self):
        x = self.nueva()
        c = objetos.contestar(self.ctx, x.direccion, "bajo", "solo este mes", extra={"registrar": True}, por="persona")
        (_, _, _), (a, texto, modo) = self.enviados
        self.assertEqual((a, modo), ("archivo", "pedido"))
        for parte in (x.direccion, "Con descuento", "solo este mes", self.tarea):
            self.assertIn(parte, texto)
        self.assertIn("la registra", c.dice)
        self.assertIn("[registrar] pedido a archivo", self.leer(x).p.historia[-1])

    def test_sin_marcarla_no_se_pide_y_un_agente_no_la_marca(self):
        x = self.nueva()
        objetos.contestar(self.ctx, x.direccion, "bajo", por="persona")
        self.assertEqual([a for a, _, _ in self.enviados], ["hilo:Faro"])
        y = self.nueva(responde="hilo:Faro")
        self.codigo(403, objetos.contestar, self.ctx, y.direccion, "bajo", extra={"registrar": True}, por="hilo:Faro")
        self.codigo(422, objetos.contestar, self.ctx, self.tarea, "bajo", extra={"registrar": True}, por="persona")
        self.ctx.config = dataclasses.replace(self.ctx.config, decisiones_registrar="")
        z = self.nueva()
        self.codigo(422, objetos.contestar, self.ctx, z.direccion, "bajo", extra={"registrar": True}, por="persona")
        self.assertEqual(self.leer(z).p.estado, "abierta")

    def test_la_configuracion(self):
        c = config.desde_dict({"decisiones": {"registrar": "hilo:Archivo", "registrar_ayuda": "si cambia  un rumbo"}})
        self.assertEqual((c.decisiones_registrar, c.decisiones_registrar_ayuda), ("hilo:Archivo", "si cambia un rumbo"))
        from telar.servicios.config import _registrar

        self.assertEqual((_registrar(c), _registrar(config.desde_dict({}))), ({"a": "hilo:Archivo", "ayuda": "si cambia un rumbo"}, {}))
        for malo in ({"registrar": "Archivo"}, {"registrar": 3}, {"registrar_ayuda": "sin a quién"}, {"otra": "x"}):
            with self.assertRaises(config.ErrorDeConfig, msg=malo):
                config.desde_dict({"decisiones": malo})


class Franjas(base.Casa):
    """Un módulo de juguete con una pestaña que se llama como la de fábrica y una línea en ella."""

    def modulo(self, imprime='{"cuantas": 3, "texto": "hipótesis vencidas"}', extra=""):
        m = self.raiz.parent / "bitacora"
        (m / "bin").mkdir(parents=True, exist_ok=True)
        (m / "bin" / "f").write_text(f"#!{sys.executable}\nprint({imprime!r})\n")
        os.chmod(m / "bin" / "f", stat.S_IRWXU)
        (m / "modulo.toml").write_text('nombre = "bitacora"\n[vistas.pestana]\naparece = "pestana"\ncomando = ["bin/f"]\nnombre = "Decisiones"\n'
                                       '[vistas.decisiones]\naparece = "decisiones"\ncomando = ["bin/f"]\n' + extra)
        self.ctx.config = config.desde_dict({"raiz": str(self.raiz), "estado": str(self.raiz.parent / "estado"),
                                             "modulos": {"bitacora": {"carpeta": str(m)}}})
        return m

    def test_cuantas_y_a_que_pestana_va(self):
        self.modulo()
        r = servicio.franjas(self.ctx)
        self.assertEqual([(f.clave, f.modulo, f.cuantas, f.texto, f.pestana) for f in r.franjas],
                         [("bitacora", "bitacora", 3, "hipótesis vencidas", "bloque:bitacora")])
        self.assertEqual(r.fallas, {})

    def test_con_ninguna_no_sale_y_la_que_falla_se_dice(self):
        self.modulo('{"cuantas": 0}')
        self.assertEqual((servicio.franjas(self.ctx).franjas, servicio.franjas(self.ctx).fallas), ([], {}))
        for malo in ('[]', 'nada', '{"cuantas": "3"}', '{"cuantas": true}', '{"cuantas": -1}'):
            self.modulo(malo)
            r = servicio.franjas(self.ctx)
            self.assertEqual((r.franjas, list(r.fallas)), ([], ["bitacora"]), malo)

    def test_dos_pestanas_con_el_mismo_titulo_se_avisan(self):
        from telar.ordenes import doctor

        self.modulo()
        self.assertEqual(modos.pestanas_repetidas(self.ctx.config), [("bloque:bitacora", "Decisiones", "de fábrica")])
        (a,) = doctor._pestanas_repetidas(self.ctx)
        self.assertIn("bitacora", json.dumps(a, ensure_ascii=False))
        self.assertEqual(modos.pestanas_repetidas(config.desde_dict({"vistas": {"x": {"aparece": "pestana", "comando": ["x"]}}})), [])


if __name__ == "__main__":
    import unittest

    unittest.main()
