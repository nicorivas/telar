"""Las decisiones (telar.decisiones): una elección de la persona que cuelga de una tarea y trae su contexto entero. Que
no se acepte sin tarea ni a medias, que contestarla quede en la tarea y despierte, que cerrar la tarea la retire, que
vencer no elija, que el feedback quede donde lo lean todos, y que las de antes (sin tarea, sin contexto) se sigan leyendo
y contestando. Todo en una carpeta temporal; los mensajes van a una lista y nada sale."""

from __future__ import annotations

import contextlib
import dataclasses
import io
import json
import os
import subprocess
import tempfile
from datetime import date, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import objetos
from telar.decisiones import acciones, contexto, criterios, vista
from telar.decisiones import archivo as A
from telar.servicios import ErrorDeServicio, esperas, mensajes
from telar.servicios import tipos as st

HOY = date.today()
AYER = (HOY - timedelta(days=1)).isoformat()
EN_UNA_SEMANA = (HOY + timedelta(days=7)).isoformat()

#: una como las escribía el módulo de preguntas: sin tarea, sin motivos, sin lo que cambia ni material
VIEJA = f"""---
de: agente:biblioteca
asunto: ¿Dónde va el informe?
estado: abierta                 # abierta · respondida · caducada · retirada
urgencia: media
vence: {EN_UNA_SEMANA}
toca: notas/informe.md
recomendada: papers
---
## Resumen
Dónde va el informe.

## Por qué
Porque sí.

## Opciones
- [ ] En papers <!-- id: papers -->
- [ ] En artículos <!-- id: articulos -->

## Historia
- 2026-11-10 09:30 [creada] agente:biblioteca
"""


class Casa(Prueba):
    """Una raíz con decisiones y tareas, en una carpeta temporal; la persona es «ana»."""

    declara = "version: 1\ncarpetas: [agentes/*/preguntas, preguntas]\nresponde: ana\ncriterios: agentes/criterios.md\n"

    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.raiz = Path(self.tmp.name).resolve() / "casa"
        for d in (".telar", "preguntas", "agentes/biblioteca", "tareas", "docs"):
            (self.raiz / d).mkdir(parents=True)
        (self.raiz / ".telar" / "preguntas.yaml").write_text(self.declara)
        (self.raiz / "docs" / "borrador.md").write_text("# El borrador\n")
        ruta = self.raiz.parent / "config.toml"
        ruta.write_text(f'raiz = "{self.raiz}"\nestado = "{self.raiz.parent / "estado"}"\n'
                        f'[tipos.tarea]\ncarpeta = "{self.raiz / "tareas"}"\n')
        os.environ["TELAR_CONFIG"] = str(ruta)
        os.environ["TELAR_PERSONA"] = "ana"
        from telar.cli import Contexto
        from telar.config import cargar

        self.ctx = Contexto(config=cargar(None))
        self.enviados: list = []
        for parche in (mock.patch.object(mensajes, "enviar", side_effect=self._enviar),
                       mock.patch.object(st, "subir"), mock.patch.object(acciones, "subir", return_value={"estado": "commiteado"})):
            parche.start()
            self.addCleanup(parche.stop)
        self.addCleanup(setattr, objetos.Tarea, "_reciente", {})
        self.t = st.crear(self.ctx, {"titulo": "Mandar la propuesta", "dueno": "Faro"})
        self.tarea = f"tarea:{self.t.id}"

    def _enviar(self, ctx, a, texto, *, modo="", **k):
        self.enviados.append((a, texto, modo))
        return SimpleNamespace(estado="enviado")

    @contextlib.contextmanager
    def hilo(self, nombre="Faro"):
        with mock.patch.dict(os.environ, {"TELAR_HILO": nombre}):
            yield

    def entera(self, **mas) -> dict:
        return {"asunto": "¿Con qué precio sale?", "de": "hilo:Faro", "sobre": self.tarea, "motivos": "terceros, compromiso",
                "que_pasa": "El cliente pidió la propuesta para el lunes. Está lista, salvo el precio.",
                "opciones": ["alto: El de lista | se arriesga la venta", "bajo*!: Con descuento | el margen baja a la mitad"],
                "por_que": "Es un cliente que vuelve.", "material": ["docs/borrador.md · la propuesta", "https://ejemplo.invalid/x"],
                **mas}

    def nueva(self, **mas) -> vista.Leida:
        r = acciones.nueva(self.ctx, **self.entera(**mas))
        return vista.buscar(vista.todas(self.ctx.config), r["direccion"])

    def leer(self, x) -> vista.Leida:
        return vista.buscar(vista.todas(self.ctx.config), x if isinstance(x, str) else x.id)

    def la_tarea(self):
        return st.obtener(self.ctx, self.t.id)

    def codigo(self, codigo, f, *a, **k) -> ErrorDeServicio:
        with self.assertRaises(ErrorDeServicio) as e:
            f(*a, **k)
        self.assertEqual(e.exception.codigo, codigo, str(e.exception))
        return e.exception

    def vieja(self, nombre="informe", texto=VIEJA) -> Path:
        p = self.raiz / "preguntas" / f"{nombre}.md"
        p.write_text(texto)
        return p


class Plantear(Casa):
    def test_entera_queda_en_su_archivo_y_la_tarea_la_espera(self):
        x = self.nueva()
        self.assertRegex(x.direccion, r"^pregunta:casa/")
        self.assertEqual((vista.tarea(x), [m["id"] for m in vista.motivos(x)]), (self.tarea, ["terceros", "compromiso"]))
        self.assertEqual([(o.id, o.cambia, o.irreversible) for o in x.p.opciones],
                         [("alto", "se arriesga la venta", False), ("bajo", "el margen baja a la mitad", True)])
        self.assertEqual(x.p.campos["recomendada"], "bajo")
        self.assertEqual(x.p.material, [{"direccion": "archivo:docs/borrador.md", "texto": "la propuesta"},
                                        {"direccion": "https://ejemplo.invalid/x", "texto": ""}])
        t = self.la_tarea()
        self.assertEqual((t.estado, t.espera, t.decision_que_espera), ("espera", x.direccion, x.direccion))
        self.assertEqual(t.historia[-1].tipo, "decision")

    def test_sin_tarea_dice_con_que_orden_se_crea(self):
        e = self.codigo(422, acciones.nueva, self.ctx, **self.entera(sobre=""))
        self.assertEqual(e.datos["falta"], ["tarea"])
        self.assertIn("telar objeto tarea: crear --params '", str(e))
        self.assertIn('"dueno": "Faro"', str(e))
        self.assertEqual(vista.todas(self.ctx.config), [])

    def test_sin_contexto_dice_todo_lo_que_falta_de_una_vez(self):
        e = self.codigo(422, acciones.nueva, self.ctx, asunto="¿a o b?", de="hilo:Faro", opciones=["a: una", "b: otra"])
        self.assertEqual(e.datos["falta"], ["tarea", "motivo", "que-pasa", "cambia", "recomendada", "por-que", "material"])
        self.assertIn("es tuya: hazla y anótala", str(e))
        for falta, mas in ({"motivo": {"motivos": ""}, "que-pasa": {"que_pasa": "Una sola frase."}, "por-que": {"por_que": " "},
                            "material": {"material": []}, "opciones": {"opciones": ["a*: una | cambia"]}}).items():
            with self.subTest(falta):
                self.assertEqual(self.codigo(422, acciones.nueva, self.ctx, **self.entera(**mas)).datos["falta"], [falta])
        self.assertEqual(self.la_tarea().estado, "activa")

    def test_lo_que_no_sirve(self):
        for mas, dice in (({"motivos": "porque sí"}, "no es un motivo"), ({"material": ["docs/no-esta.md"]}, "no está"),
                          ({"sobre": "proyecto:docs"}, "cuelga de una tarea"), ({"sobre": "tarea:T999"}, "T999"),
                          ({"sobre": "tarea:c-1a2b3c"}, "casilla"), ({"vence": AYER}, "ya pasó"),
                          ({"opciones": ["a*: x | y", "b*: x | y"]}, "una sola recomendada"), ({"de": "archivo:x"}, "a quién avisar")):
            with self.subTest(dice):
                self.assertIn(dice, str(self.codigo(422, acciones.nueva, self.ctx, **self.entera(**mas))))
        st.aplicar(self.ctx, self.t.id, "completar", {})
        self.codigo(409, acciones.nueva, self.ctx, **self.entera())

    def test_un_titulo_adentro_del_texto_no_rompe_el_archivo(self):
        x = self.nueva(detalle="Más.\n\n## Opciones\n- [ ] otra <!-- id: colada -->")
        self.assertEqual([o.id for o in x.p.opciones], ["alto", "bajo"])

    def test_las_frases(self):
        self.assertEqual([contexto.frases(x) for x in ("", "Una.", "Está en docs/informe.md v1.2 listo", "Una. Dos.", "¿Una? Dos")],
                         [0, 1, 1, 2, 2])

    def test_dos_sobre_la_misma_tarea(self):
        a, b = self.nueva(asunto="¿Una?"), self.nueva(asunto="¿Otra?")
        self.assertEqual(self.la_tarea().espera, a.direccion)
        acciones.contestar(self.ctx, a, "alto")
        self.assertEqual((self.la_tarea().estado, self.la_tarea().espera), ("espera", b.direccion))
        acciones.contestar(self.ctx, b, "alto")
        self.assertEqual((self.la_tarea().estado, self.la_tarea().espera), ("activa", ""))

    def test_si_la_tarea_ya_esperaba_a_otra_persona_la_sigue_esperando(self):
        st.aplicar(self.ctx, self.t.id, "esperar", {"quien": "Beto"})
        x = self.nueva()
        self.assertEqual(self.la_tarea().espera, "Beto")
        acciones.contestar(self.ctx, x, "alto")
        self.assertEqual((self.la_tarea().estado, self.la_tarea().espera), ("espera", "Beto"))

    def test_en_la_casa_del_agente_y_la_de_quien_no_declara_en_la_raiz(self):
        self.assertIn("agentes/biblioteca/preguntas/", str(self.nueva(de="agente:biblioteca").p.ruta))
        otro = self.raiz.parent / "otro"
        otro.mkdir()
        subprocess.run(["git", "init", "-q", str(otro)], check=True)
        (otro / "x.md").write_text("x")
        r = acciones.nueva(self.ctx, **self.entera(carpeta=otro, material=["x.md"]))
        self.assertTrue(r["direccion"].startswith("pregunta:otro/"))
        self.assertIn(str(self.raiz / ".telar" / "preguntas" / "otro"), r["archivo"])
        self.assertEqual(sorted(p.name for p in otro.iterdir()), [".git", "x.md"])  # al otro no le deja nada

    def test_por_el_tipo_como_lo_pide_la_api(self):
        with self.hilo():
            h = objetos.hacer(self.ctx, "pregunta:", "crear", {k: v for k, v in self.entera().items() if k != "de"})
        self.assertEqual((h.objeto.tipo, h.objeto.campos["de"]), ("pregunta", "hilo:Faro"))
        self.assertEqual(h.objeto.enlaces[0], self.tarea)


class Contestar(Casa):
    def test_queda_en_la_decision_y_en_la_tarea_y_despierta(self):
        x = self.nueva()
        c = objetos.contestar(self.ctx, x.direccion, "bajo", "pero solo este mes", x.p.version, por="persona")
        self.assertEqual((c.opcion, c.a), ("bajo", "hilo:Faro"))
        p = self.leer(x).p
        self.assertEqual((p.estado, p.campos["respuesta"], p.campos["respondio"]), ("respondida", "bajo", "ana"))
        t = self.la_tarea()
        self.assertEqual((t.estado, t.espera, t.historia[-1].tipo), ("activa", "", "respuesta"))
        for parte in ("ana", "Con descuento", "pero solo este mes", x.direccion):
            self.assertIn(parte, t.historia[-1].texto)
        (a, texto, modo), = self.enviados
        self.assertEqual((a, modo), ("hilo:Faro", "pedido"))
        self.assertIn(self.tarea, texto)
        # y es de las contestadas que esperan al agente
        self.assertEqual([y.direccion for y in objetos.Tarea().contestadas(self.ctx)], [self.tarea])

    def test_solo_con_texto(self):
        x = self.nueva()
        c = objetos.contestar(self.ctx, x.direccion, "", "ninguna: no la mandes", por="persona")
        self.assertEqual((c.opcion, self.leer(x).p.campos["respuesta"]), ("", A.OTRA))
        self.assertIn("ninguna: no la mandes", self.la_tarea().historia[-1].texto)

    def test_un_agente_no_la_contesta_por_la_persona(self):
        x = self.nueva()
        with self.hilo():
            self.codigo(403, objetos.contestar, self.ctx, x.direccion, "bajo", extra={"por": "persona"})
            self.codigo(403, objetos.hacer, self.ctx, x.direccion, "responder", {"opcion": "bajo", "por": "persona"})
            self.codigo(403, objetos.hacer, self.ctx, x.direccion, "feedback", {"que": "no-debiste", "por": "persona"})
        self.assertEqual(self.leer(x).p.estado, "abierta")

    def test_lo_que_no_se_contesta(self):
        x = self.nueva()
        self.codigo(422, acciones.contestar, self.ctx, x)
        self.codigo(422, acciones.contestar, self.ctx, x, "medio")
        self.codigo(409, acciones.contestar, self.ctx, x, "bajo", version="otra")
        acciones.contestar(self.ctx, x, "bajo")
        self.codigo(409, acciones.contestar, self.ctx, self.leer(x), "alto")
        self.codigo(404, objetos.contestar, self.ctx, "pregunta:casa/no-esta", "a", por="persona")

    def test_si_la_tarea_o_el_aviso_fallan_la_respuesta_no_se_pierde(self):
        x = self.nueva()
        with mock.patch.object(st, "aplicar", side_effect=ErrorDeServicio("la otra máquina no contesta", 502)), \
                mock.patch.object(mensajes, "enviar", side_effect=ErrorDeServicio("no hay un hilo Faro", 404)):
            r = acciones.contestar(self.ctx, x, "bajo")
        self.assertIn("la otra máquina no contesta", r["dice"])
        p = self.leer(x).p
        self.assertEqual(p.estado, "respondida")
        self.assertTrue(any("[sin tarea]" in h for h in p.historia) and any("[sin aviso]" in h for h in p.historia), p.historia)

    def test_la_accion_que_nombra_la_opcion_corre_despues_de_anotarla(self):
        x = self.nueva(opciones=[f"si*: Cerrarla: `{self.tarea} completar` | queda hecha", "no: Seguir | sigue abierta"])
        r = acciones.contestar(self.ctx, x, "si")
        self.assertTrue(r["efecto"]["ok"], r)
        self.assertEqual(self.la_tarea().estado, "hecha")
        self.assertIn("respuesta", [c.tipo for c in self.la_tarea().historia])

    def test_retirar_y_replantear(self):
        x = self.nueva()
        with self.hilo():
            objetos.hacer(self.ctx, x.direccion, "replantear", {"dias": 3})
            self.assertEqual(self.leer(x).p.campos["vence"], (HOY + timedelta(days=3)).isoformat())
            objetos.hacer(self.ctx, x.direccion, "retirar", {"motivo": "ya lo dijo por otro lado"})
        self.assertEqual(self.leer(x).p.estado, "retirada")
        self.assertIn("hilo:Faro", self.leer(x).p.historia[-1])
        self.assertEqual((self.la_tarea().estado, self.la_tarea().espera), ("activa", ""))
        self.codigo(409, acciones.replantear, self.ctx, self.leer(x))
        self.codigo(404, objetos.hacer, self.ctx, x.direccion, "borrar")


class CerrarYVencer(Casa):
    def test_cerrar_la_tarea_retira_sus_decisiones_y_avisa_sin_despertar(self):
        x, otra = self.nueva(), st.crear(self.ctx, {"titulo": "Otra", "dueno": "Faro"})
        y = self.nueva(sobre=f"tarea:{otra.id}")
        st.aplicar(self.ctx, self.t.id, "cerrar", {"como": "caduca", "nota": "el cliente se fue"})
        self.assertEqual((self.leer(x).p.estado, self.leer(y).p.estado), ("retirada", "abierta"))
        self.assertIn(f"se cerró {self.tarea} (caduca)", self.leer(x).p.historia[-1])
        self.assertEqual([(a, m) for a, _, m in self.enviados], [("hilo:Faro", "aviso")])
        self.assertEqual(self.la_tarea().estado, "caduca")

    def test_vencer_no_elige_y_despierta(self):
        x = self.nueva()
        r = acciones.caducar(self.ctx, hoy=HOY + timedelta(days=30))
        self.assertEqual((r["caducadas"], r["fallas"]), ([x.direccion], []))
        p = self.leer(x).p
        self.assertEqual((p.estado, p.campos.get("respuesta", "")), ("caducada", ""))
        self.assertFalse(any(o.marcada for o in p.opciones))
        self.assertEqual((self.la_tarea().estado, self.la_tarea().espera), ("activa", ""))
        (a, texto, modo), = self.enviados
        self.assertEqual((a, modo), ("hilo:Faro", "pedido"))
        self.assertIn("telar decisiones replantear", texto)
        self.codigo(409, acciones.contestar, self.ctx, self.leer(x), "bajo")
        # y replantearla la vuelve a abrir, y la tarea a esperarla
        acciones.replantear(self.ctx, self.leer(x))
        self.assertEqual((self.leer(x).p.estado, self.la_tarea().espera), ("abierta", x.direccion))

    def test_en_seco_no_toca_nada(self):
        x = self.nueva()
        self.assertEqual(acciones.caducar(self.ctx, hoy=HOY + timedelta(days=30), seco=True)["caducadas"], [x.direccion])
        self.assertEqual((self.leer(x).p.estado, self.enviados), ("abierta", []))

    def test_la_de_una_tarea_cerrada_en_otra_parte_no_se_muestra_y_la_pasada_la_retira(self):
        x = self.nueva()
        with mock.patch.object(st, "_retirar_decisiones"):
            st.aplicar(self.ctx, self.t.id, "completar", {})
        self.assertEqual(self.leer(x).p.estado, "abierta")
        self.assertEqual([e for e in esperas.esperas(self.ctx).esperas if e.tipo == "pregunta"], [])
        self.assertEqual(acciones.caducar(self.ctx)["retiradas"], [x.direccion])
        self.assertEqual(self.leer(x).p.estado, "retirada")


class LasDeAntes(Casa):
    def test_se_leen_esperan_y_se_contestan_igual(self):
        self.vieja()
        (e,), fallas = (r := esperas.esperas(self.ctx, tipos=("pregunta",))).esperas, r.fallas
        self.assertEqual((e.direccion, e.clase, e.via, e.recomendada, e.desde, fallas),
                         ("pregunta:casa/informe", "decide", "decidir", "papers", "2026-11-10T09:30:00", {}))
        self.assertTrue(e.campos["sin_contexto"])
        c = objetos.contestar(self.ctx, e.direccion, "articulos", por="persona")
        self.assertEqual(c.a, "agente:biblioteca")
        self.assertEqual(self.leer("informe").p.estado, "respondida")
        self.assertEqual(self.la_tarea().estado, "activa")  # no toca ninguna

    def test_lo_que_no_se_lee_se_dice_y_lo_demas_sale(self):
        self.vieja()
        self.vieja("rota", "sin encabezado\n")
        r = esperas.esperas(self.ctx, tipos=("pregunta",))
        self.assertEqual(len(r.esperas), 1)
        self.assertIn("rota", r.fallas["pregunta"])

    def test_la_de_otra_persona_no_espera_a_esta(self):
        self.vieja(texto=VIEJA.replace("urgencia: media", "urgencia: media\nresponde: beto"))
        self.assertEqual(objetos.Pregunta().esperando(self.ctx), [])
        self.codigo(403, objetos.contestar, self.ctx, "pregunta:casa/informe", "papers", por="persona")

    def test_la_coleccion(self):
        self.vieja()
        self.vieja("hecha", VIEJA.replace("estado: abierta ", "estado: retirada "))
        self.assertEqual([o.id for o in objetos.listar(self.ctx, "pregunta:").objetos], ["casa/informe"])
        self.assertEqual(len(objetos.listar(self.ctx, "pregunta:", todas=True).objetos), 2)


class EnLasEsperas(Casa):
    def test_trae_su_contexto_y_su_tarea(self):
        x = self.nueva()
        (e,) = esperas.esperas(self.ctx).esperas
        self.assertEqual((e.direccion, e.sobre, e.enlaces[0], e.via), (x.direccion, self.tarea, self.tarea, "decidir"))
        self.assertEqual((e.campos["tarea"]["direccion"], e.campos["tarea"]["titulo"]), (self.tarea, "Mandar la propuesta"))
        self.assertEqual([m["id"] for m in e.campos["motivos"]], ["terceros", "compromiso"])
        self.assertEqual((e.opciones[1].cambia, e.opciones[1].irreversible), ("el margen baja a la mitad", True))
        self.assertNotIn("sin_contexto", e.campos)
        self.assertEqual(len(e.campos["material"]), 2)

    def test_la_lista_de_tareas_dice_que_espera_tu_decision(self):
        x = self.nueva()
        from telar.proveedores.tareas import DeTipo

        p = DeTipo(SimpleNamespace(nombre="tareas", opciones={"carpeta": str(self.raiz / "tareas")}))
        (t,) = p.activas(HOY)
        self.assertEqual((t.espera, t.decision), ("tu decisión", x.direccion))
        pagina, _ = p.ficha(self.t.id)
        self.assertIn("espera tu decisión", pagina["subtitulo"])
        self.assertIn(x.direccion, json.dumps(pagina["bloques"], ensure_ascii=False))


class LasTareasDeLaPersona(Casa):
    """Sin una decisión detrás, una tarea es de la persona solo por un impedimento."""

    def test_un_agente_no_se_la_deja_sin_decirlo(self):
        with self.hilo():
            e = self.codigo(422, st.crear, self.ctx, {"titulo": "Pagar la patente"})
            self.assertIn('"dueno": "Faro"', str(e))
            self.assertIn("impedimento", str(e))
            self.codigo(422, st.crear, self.ctx, {"titulo": "Pagar la patente", "dueno": "Ana"})
            for accion, params in (("asignar", {"persona": ""}), ("asignar", {"persona": "Ana"}), ("esperar", {"quien": "ana"})):
                with self.subTest(accion):
                    self.assertIn(f"tarea:{self.t.id} pasar", str(self.codigo(422, st.aplicar, self.ctx, self.t.id, accion, params)))
            self.codigo(422, st.aplicar, self.ctx, self.t.id, "pasar", {"impedimento": "pago"})
            t = st.aplicar(self.ctx, self.t.id, "pasar", {"impedimento": "pago", "detalle": "la patente"})
            self.assertEqual((t.dueno, t.impedimento), ("", "pago · la patente"))
            st.crear(self.ctx, {"titulo": "Ir al notario", "impedimento": "presencia: el notario"})
            st.crear(self.ctx, {"titulo": "Lo mío", "dueno": "Faro"})
            st.aplicar(self.ctx, self.t.id, "asignar", {"persona": "Beto"})  # a otra persona, como siempre

    def test_a_la_persona_no_se_le_pregunta(self):
        t = st.crear(self.ctx, {"titulo": "Comprar pan"})
        st.aplicar(self.ctx, t.id, "asignar", {"persona": "Ana"})

    def test_se_listan_por_su_impedimento_tambien_las_hechas(self):
        a = st.crear(self.ctx, {"titulo": "Pagar", "impedimento": "pago: la luz"})
        b = st.crear(self.ctx, {"titulo": "Firmar", "impedimento": "firma: el contrato"})
        st.aplicar(self.ctx, a.id, "completar", {})
        ids = lambda **k: {o.id for o in objetos.listar(self.ctx, "tarea:", **k).objetos}  # noqa: E731
        self.assertEqual(ids(impedimento="*"), {b.id})
        self.assertEqual(ids(impedimento="*", todas=True), {a.id, b.id})
        self.assertEqual(ids(impedimento="pago", todas=True), {a.id})
        self.codigo(422, objetos.listar, self.ctx, "tarea:", impedimento="flojera")

    def test_proponer_ya_no_esta_y_dice_a_donde_ir(self):
        e = self.codigo(422, objetos.hacer, self.ctx, self.tarea, "proponer", {"que": "preparado", "texto": "x"})
        for pieza in ("telar decisiones nueva", "pasar", "cerrar"):
            self.assertIn(pieza, str(e))

    def test_un_avance_de_antes_se_lee_y_va_a_su_via(self):
        for i, (avance, texto, via) in enumerate((
                ("pregunta 2026-11-10", "pregunta: opciones=a | b* · ¿cuál?", "decidir"), ("choca 2026-11-10", "choca: cambió allá", "decidir"),
                ("cerrar:hecha 2026-11-10", "cerrar:hecha: ya se hizo", "decidir"),
                ("preparado 2026-11-10", "preparado: falta que entregues el comprobante", "hacer"),
                ("preparado 2026-11-10", "preparado: pide=hacer-tu · transfiérelo", "hacer"),
                ("preparado 2026-11-10", "preparado: pide=aprobar · el correo", "decidir"))):
            (self.raiz / "tareas" / f"T{50 + i}.md").write_text(
                f"---\ntitulo: La {i}\nestado: activa\nprioridad: 2\navance: {avance}\n---\n\n## Historia\n\n- 2026-11-10 [avance] {texto}\n")
            with self.subTest(texto):
                e = next(x for x in esperas.esperas(self.ctx, tipos=("tarea",)).esperas if x.direccion == f"tarea:T{50 + i}")
                self.assertEqual(e.via, via)
        # y contestarla sigue siendo el mismo verbo
        objetos.contestar(self.ctx, "tarea:T50", "2", por="persona")
        self.assertEqual((st.obtener(self.ctx, "T50").avance, st.obtener(self.ctx, "T50").historia[-1].texto), ("", "b"))


class Feedback(Casa):
    def test_queda_en_la_decision_y_en_los_criterios(self):
        x = self.nueva()
        h = objetos.hacer(self.ctx, x.direccion, "feedback", {"que": "falto-contexto", "texto": "no decía el costo"}, por="persona")
        self.assertEqual(h.resultado["criterios"], "archivo:agentes/criterios.md")
        p = self.leer(x).p
        self.assertEqual((p.estado, vista.feedback(p)), ("abierta", ["ana: faltó contexto: no decía el costo"]))
        doc = (self.raiz / "agentes" / "criterios.md").read_text()
        linea = next(l for l in doc.splitlines() if l.startswith("- "))
        for parte in (HOY.isoformat(), x.direccion, "¿Con qué precio sale?", "hilo:Faro", "faltó contexto: no decía el costo"):
            self.assertIn(parte, linea)
        self.assertEqual([(a, m) for a, _, m in self.enviados], [("hilo:Faro", "aviso")])
        # otro, sobre una ya contestada: arriba en la misma sección
        acciones.contestar(self.ctx, self.leer(x), "alto")
        acciones.feedback(self.ctx, self.leer(x), "no-debiste")
        lineas = [l for l in (self.raiz / "agentes" / "criterios.md").read_text().splitlines() if l.startswith("- ")]
        self.assertEqual((len(lineas), lineas[1]), (2, linea))
        self.assertTrue(lineas[0].endswith("no debiste preguntarme"))

    def test_lo_que_no_es_feedback(self):
        x = self.nueva()
        for que, texto in (("", ""), ("bien", ""), ("falto-contexto", " "), ("otro", ""), ("debiste-preguntar", "")):
            with self.subTest(que):
                self.codigo(422, acciones.feedback, self.ctx, x, que, texto)

    def test_debiste_preguntarmelo_sobre_algo_hecho(self):
        """La forma lista para lo que se dice de algo ya hecho: no hay decisión, hay la dirección de lo hecho."""
        r = criterios.anotar(self.ctx, "debiste-preguntar", "borraste la carpeta", sobre=self.tarea, agente="hilo:Faro")
        self.assertIn(f"{self.tarea} · hilo:Faro · debiste preguntármelo: borraste la carpeta", r["linea"])

    def test_se_respeta_lo_que_hay_en_el_documento(self):
        doc = self.raiz / "agentes" / "criterios.md"
        doc.write_text("# Criterios\n\nTexto de la persona.\n\n## Registro\n\n- 2026-01-01 · una\n\n## Principios\n\nUno.\n")
        criterios.anotar(self.ctx, "otro", "dos", sobre="tarea:T1")
        self.assertRegex(doc.read_text(), r"(?s)^# Criterios\n\nTexto de la persona\.\n\n## Registro\n\n- [^\n]*dos\n"
                                          r"- 2026-01-01 · una\n\n## Principios\n\nUno\.\n$")
        doc.write_text("# Criterios\n")
        criterios.anotar(self.ctx, "otro", "tres", sobre="tarea:T1")
        self.assertRegex(doc.read_text(), r"^# Criterios\n\n## Registro\n\n- [^\n]*tres\n$")

    def test_va_en_el_contexto_de_cada_agente(self):
        from telar.ordenes import agente

        with self.hilo():
            antes = agente.contexto(self.ctx)
            criterios.anotar(self.ctx, "no-debiste", "eso lo decides tú", sobre="pregunta:casa/x")
            despues = agente.contexto(self.ctx)
        self.assertIn("telar decisiones nueva", antes)
        self.assertNotIn("Los criterios de tu persona", antes)
        self.assertIn("no debiste preguntarme: eso lo decides tú", despues)
        # muy largo: el comienzo y lo último del registro
        doc = self.raiz / "agentes" / "criterios.md"
        doc.write_text("# Criterios\n\nEl principio.\n\n## Registro\n\n" + "".join(f"- línea {i} {'x' * 90}\n" for i in range(300)))
        texto = criterios.para_contexto(self.ctx.config)
        self.assertLess(len(texto), criterios.TOPE_CONTEXTO + 600)
        self.assertTrue("El principio." in texto and "línea 0 " in texto and "línea 299 " not in texto)

    def test_sin_declararlo_queda_en_la_decision_y_se_dice(self):
        (self.raiz / ".telar" / "preguntas.yaml").write_text("carpeta: preguntas\n")
        x = self.nueva()
        r = acciones.feedback(self.ctx, x, "no-debiste")
        self.assertIn("criterios: <ruta>", r["nota"])
        self.assertEqual(vista.feedback(self.leer(x).p), ["ana: no debiste preguntarme"])


class LaOrden(Casa):
    def telar(self, *argv, cwd=None):
        from telar import cli

        antes, sal, err = os.getcwd(), io.StringIO(), io.StringIO()
        os.chdir(cwd or self.raiz)
        try:
            with contextlib.redirect_stdout(sal), contextlib.redirect_stderr(err):
                codigo = cli.main(list(argv))
        finally:
            os.chdir(antes)
        return codigo, sal.getvalue(), err.getvalue()

    def argv(self):
        return ["¿Con qué precio?", "alto: El de lista | se arriesga la venta", "bajo*: Con descuento | baja el margen", "--sobre",
                self.tarea, "--motivo", "terceros", "--motivo", "criterio", "--que-pasa", "Pidieron la propuesta. Falta el precio.",
                "--por-que", "Vuelve.", "--material", "docs/borrador.md"]

    def test_nueva_ver_y_contestar(self):
        with self.hilo():
            c, s, e = self.telar("decisiones", "nueva", *self.argv(), "--json")
        self.assertEqual(c, 0, e)
        direccion = json.loads(s)["direccion"]
        c, s, _ = self.telar("decisiones")
        self.assertIn(direccion, s)
        c, s, _ = self.telar("decisiones", "ver", direccion)
        self.assertIn("cambia: baja el margen", s)
        c, s, _ = self.telar("contestar", direccion)
        for parte in ("Pidieron la propuesta", "baja el margen", "docs/borrador.md", "Vuelve."):
            self.assertIn(parte, s)
        c, s, _ = self.telar("decisiones", "feedback", direccion, "falto-contexto", "--texto", "el costo", "--json")
        self.assertEqual((c, json.loads(s)["feedback"]), (0, "faltó contexto: el costo"))
        c, s, e = self.telar("contestar", direccion, "bajo")
        self.assertEqual(c, 0, e)

    def test_lo_que_falta_en_json(self):
        with self.hilo():
            c, s, _ = self.telar("decisiones", "nueva", "¿a o b?", "a: una", "b: otra", "--json")
        d = json.loads(s)
        self.assertEqual((c, d["codigo"]), (1, 422))
        self.assertIn("material", d["falta"])

    def test_preguntas_es_el_nombre_de_antes(self):
        self.vieja()
        c, s, e = self.telar("preguntas", "lista")
        self.assertEqual((c, "pregunta:casa/informe" in s), (0, True))
        self.assertIn("«telar preguntas lista» es ahora «telar decisiones lista»", e)
        c, s, e = self.telar("preguntas", "caducar")  # el periódico del módulo de antes
        self.assertEqual((c, e), (0, ""))
        c, _, e = self.telar("preguntas", "responder", "casa/informe", "papers")
        self.assertEqual(c, 0, e)
        self.assertIn("telar contestar pregunta:casa/informe", e)


MODULO = """nombre = "preguntas"
[ordenes.ver]
comando = ["bin/p", "ver"]
consulta = true
[ordenes.caducar]
comando = ["bin/p", "caducar"]
[objetos.pregunta]
ver = "ver"
[periodicos.caducar]
cuando = "10 6 * * *"
comando = "telar preguntas caducar"
[contexto]
texto = "lo que decía el módulo de antes"
"""


class ElModuloDeAntes(Casa):
    def setUp(self):
        super().setUp()
        from telar import modulos

        self.m = modulos.leer("preguntas", self.raiz.parent, texto=MODULO)
        self.config = SimpleNamespace(modulos=(self.m,), raiz=self.raiz, origen=None, bus=None)

    def test_telar_no_lo_usa_y_doctor_lo_dice(self):
        from telar.ordenes import agente, doctor

        self.vieja()
        self.assertIsInstance(objetos.tipos(SimpleNamespace(config=self.config))["pregunta"], objetos.Pregunta)
        (f,) = doctor._tapados(SimpleNamespace(config=self.config), (self.m,))
        self.assertIn("ya no hace falta", f["dice"])
        self.assertIn("telar modulos quitar preguntas", f["arreglo"])
        with self.hilo():
            texto = agente.contexto(SimpleNamespace(config=dataclasses.replace(self.ctx.config, modulos=(self.m,))))
        self.assertIn("telar decisiones nueva", texto)
        self.assertNotIn("módulo de antes", texto)

    def test_el_periodico(self):
        from telar import periodicos

        sin = SimpleNamespace(modulos=(), raiz=self.raiz, origen=None, bus=None)
        self.assertEqual([p.nombre for p in periodicos.completo(periodicos.Archivo(), sin).procesos], ["decisiones"])
        # con el módulo todavía puesto, vence el suyo, que corre lo mismo: no dos
        self.assertEqual([p.nombre for p in periodicos.completo(periodicos.Archivo(), self.config).procesos], ["preguntas-caducar"])
        # sin decisiones en la raíz, ninguno
        self.assertEqual(periodicos.completo(periodicos.Archivo(), SimpleNamespace(modulos=(), raiz=self.raiz / "docs")).procesos, [])


class EnDosCopias(Casa):
    """El mismo repositorio en dos máquinas: si la contestaron allá, aquí no se escribe encima."""

    def git(self, donde, *a):
        return subprocess.run(["git", "-C", str(donde), *a], check=True, capture_output=True, text=True).stdout

    def test_si_cambio_arriba_es_un_409(self):
        x = self.nueva()
        arriba, otra = self.raiz.parent / "arriba.git", self.raiz.parent / "otra"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(arriba)], check=True)
        self.git(self.raiz, "init", "-q", "-b", "main")
        for k, v in (("user.name", "prueba"), ("user.email", "prueba@ejemplo.invalid")):
            self.git(self.raiz, "config", k, v)
        self.git(self.raiz, "add", "-A")
        self.git(self.raiz, "commit", "-qm", "inicio")
        self.git(self.raiz, "remote", "add", "origin", str(arriba))
        self.git(self.raiz, "push", "-qu", "origin", "main")
        subprocess.run(["git", "clone", "-q", str(arriba), str(otra)], check=True)
        alla = otra / x.p.ruta.relative_to(self.raiz)
        alla.write_text(alla.read_text().replace("estado: abierta", "estado: respondida"))
        self.git(otra, "-c", "user.name=p", "-c", "user.email=p@ejemplo.invalid", "commit", "-qam", "contestada allá")
        self.git(otra, "push", "-q")
        self.assertIn("arriba", str(self.codigo(409, acciones.contestar, self.ctx, x, "bajo")))
        self.assertEqual(self.leer(x).p.estado, "abierta")


if __name__ == "__main__":
    import unittest

    unittest.main()
