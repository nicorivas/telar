"""«Exigir al crear» (telar.servicios.exigir): un repositorio con `rige: true` en su `.telar/tareas.yaml` rechaza una tarea que
no dice quién la tiene y qué la cierra, por todos los caminos que crean una; con un 422 que enseña a pedirla."""

from __future__ import annotations

import contextlib
import io
import json
import os
import shlex
import sys
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_tareas_de_carpeta import Dos  # noqa: E402

from telar import objetos, tareas_de_carpeta  # noqa: E402
from telar.servicios import ErrorDeServicio, exigir, validar_tareas  # noqa: E402
from telar.servicios import tipos as st  # noqa: E402

try:
    from fastapi.testclient import TestClient

    from telar import api
except ImportError:  # sin el extra «serve»
    api = None

FARO, CIERRA = "obras/proyectos/faro", "hay una foto en la carpeta"
#: cada fila de la convención, como se pide al crear, y el estado con que nace
VALIDAS = {
    "un agente": ({"quien_la_tiene": "agente", "dueno": "Faro"}, "activa"),
    "una persona, con impedimento": ({"quien_la_tiene": "persona", "dueno": "ana", "impedimento": "firma: la carta"}, "activa"),
    "otra persona, con impedimento": ({"quien_la_tiene": "persona", "dueno": "Leo Ruiz", "impedimento": "firma · la carta"}, "activa"),
    "el trabajo propio de una del equipo": ({"quien_la_tiene": "persona", "dueno": "Leo Ruiz"}, "activa"),
    "un tercero": ({"quien_la_tiene": "tercero", "espera": "El municipio"}, "espera"),
    "algún día": ({"quien_la_tiene": "nadie", "estado": "algun-dia"}, "algun-dia"),
    "espera a otra": ({"quien_la_tiene": "nadie", "espera": "tarea:far-3f9a"}, "espera"),
}
#: lo que no vale, lo que dice, y los campos que faltan
MALAS = {
    "nada": ({}, "falta quien_la_tiene y cierra_cuando", ["quien_la_tiene", "cierra_cuando"]),
    "sin quién": ({"dueno": "Faro", "cierra_cuando": CIERRA}, "falta quien_la_tiene", ["quien_la_tiene"]),
    "sin qué la cierra": ({"quien_la_tiene": "agente", "dueno": "Faro"}, "falta cierra_cuando", ["cierra_cuando"]),
    "el hueco sin llenar": ({"quien_la_tiene": "agente", "dueno": "<el agente que la hace>", "cierra_cuando": "<qué hecho>"},
                            "falta cierra_cuando y dueno", ["cierra_cuando", "dueno"]),
    "un agente sin nombre": ({"quien_la_tiene": "agente", "cierra_cuando": CIERRA}, "falta dueno", ["dueno"]),
    "un agente que es la persona": ({"quien_la_tiene": "agente", "dueno": "ana", "cierra_cuando": CIERRA}, "es una persona", []),
    "la persona, sin impedimento": ({"quien_la_tiene": "persona", "dueno": "ana", "cierra_cuando": CIERRA}, "no dice qué le impide", []),
    "una persona que es un agente": ({"quien_la_tiene": "persona", "dueno": "Faro", "cierra_cuando": CIERRA}, "que es un agente", []),
    "un impedimento sin su dueño": ({"quien_la_tiene": "persona", "impedimento": "pago · x", "cierra_cuando": CIERRA}, "falta dueno", ["dueno"]),
    "un impedimento que no es": ({"quien_la_tiene": "persona", "dueno": "ana", "impedimento": "pereza", "cierra_cuando": CIERRA},
                                 "no es un impedimento", []),
    "un impedimento con el hueco": ({"quien_la_tiene": "persona", "dueno": "ana", "impedimento": "pago · <cuál>", "cierra_cuando": CIERRA},
                                    "el impedimento no dice cuál", []),
    "un tercero, activa": ({"quien_la_tiene": "tercero", "cierra_cuando": CIERRA}, "la tiene un tercero, y está «activa»", []),
    "un tercero que es otra tarea": ({"quien_la_tiene": "tercero", "espera": "tarea:T7", "cierra_cuando": CIERRA}, "espera a otra tarea", []),
    "nadie, activa": ({"quien_la_tiene": "nadie", "cierra_cuando": CIERRA}, "la tiene nadie, y está «activa»", []),
    "nadie, y espera a alguien": ({"quien_la_tiene": "nadie", "espera": "Leo", "cierra_cuando": CIERRA}, "solo si espera a otra tarea", []),
    "un valor que no es": ({"quien_la_tiene": "todos", "cierra_cuando": CIERRA}, "«todos» no dice quién la tiene", []),
    "una decisión, al nacer": ({"quien_la_tiene": "persona", "espera": "pregunta:casa/x", "cierra_cuando": CIERRA}, "una decisión se plantea", []),
}


class Exige(Dos):
    declara = Dos.declara + "rige: true\n"

    def rechazo(self, fn, *args, **kwargs) -> ErrorDeServicio:
        antes = sorted(self.casa.rglob("*.md"))
        with self.assertRaises(ErrorDeServicio) as e:
            fn(*args, **kwargs)
        self.assertEqual(e.exception.codigo, 422, str(e.exception))
        self.assertEqual(sorted(self.casa.rglob("*.md")), antes, "no se escribió nada")
        return e.exception

    def la_orden(self, e: ErrorDeServicio) -> tuple[list[str], dict]:
        """La orden de ejemplo del mensaje: (lo de antes de --params, los params)."""
        linea = next(x for x in str(e).splitlines() if x.startswith("  telar objeto "))
        partes = shlex.split(linea)
        return partes[2:partes.index("--params")], json.loads(partes[partes.index("--params") + 1])

    def llenar(self, params: dict) -> dict:
        """El ejemplo, con sus huecos llenos: lo que hace quien lo copia."""
        con = {"<el agente que la hace>": "Faro", "<nombre y apellido>": "ana", "<categoría> · <cuál>": "firma · la carta",
               "<a quién>": "El municipio", "<qué hecho la da por terminada>": CIERRA}
        return {k: con.get(v, v) if isinstance(v, str) else v for k, v in params.items()}


class AlCrear(Exige):
    def test_una_fila_valida_nace(self):
        for nombre, (campos, estado) in VALIDAS.items():
            with self.subTest(nombre):
                t = st.crear(self.ctx, {"titulo": "Pintar", "sobre": FARO, "cierra_cuando": CIERRA, **campos})
                self.assertEqual((t.id[:4], t.estado, t.quien_la_tiene, t.cierra_cuando), ("far-", estado, campos["quien_la_tiene"], CIERRA))
                self.assertEqual(t.fuera_de_formato, "")

    def test_lo_que_no_vale_se_rechaza_y_el_ejemplo_sirve(self):
        for nombre, (campos, dice, faltan) in MALAS.items():
            with self.subTest(nombre):
                e = self.rechazo(st.crear, self.ctx, {"titulo": "Pintar", "sobre": FARO, "vence": "2026-12-30", **campos})
                self.assertIn(dice, str(e))
                self.assertEqual(e.datos["falta"], faltan)
                for x in ("agente", "persona", "tercero", "nadie", "algun-dia", "tarea:<id>", "acceso, presencia, firma", "cierra_cuando es"):
                    self.assertIn(x, str(e))
                orden, params = self.la_orden(e)
                self.assertEqual((orden, params["titulo"], params["sobre"], params["vence"]), (["tarea:", "crear"], "Pintar", FARO, "2026-12-30"))
                t = st.crear(self.ctx, self.llenar(params))
                self.assertEqual((t.id[:4], t.fuera_de_formato), ("far-", ""))

    def test_un_agente_recibe_el_ejemplo_a_su_nombre_y_una_sola_pregunta(self):
        with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}):
            e = self.rechazo(st.crear, self.ctx, {"titulo": "Pintar", "sobre": FARO})
            self.assertNotIn("¿de quién es esta tarea?", str(e))
            params = self.la_orden(e)[1]
            self.assertEqual((params["quien_la_tiene"], params["dueno"]), ("agente", "Faro"))
            self.assertEqual(st.crear(self.ctx, self.llenar(params)).dueno, "Faro")

    def test_a_la_persona_tambien_se_le_exige(self):
        with mock.patch.dict(os.environ, {"TELAR_CAMBIO_QUIEN": "persona"}):
            self.rechazo(st.crear, self.ctx, {"titulo": "Pintar", "sobre": FARO})

    def test_un_contexto_largo_no_se_repite(self):
        e = self.rechazo(st.crear, self.ctx, {"titulo": "Pintar", "sobre": FARO, "contexto": "palabra " * 60})
        self.assertNotIn("palabra palabra", str(e))
        self.assertIn("con el mismo contexto", str(e))
        self.assertIn('"contexto": "corto"', str(self.rechazo(st.crear, self.ctx, {"titulo": "x", "sobre": FARO, "contexto": "corto"})))

    def test_por_el_proyecto_tambien_como_la_pide_un_cli_de_tareas(self):
        pedido = {"titulo": "Pintar", "contexto": "", "prioridad": 2, "vence": "", "etiquetas": [], "dueno": "Faro", "proyecto": FARO,
                  "mundo": "trabajo", "origen": "", "trabajo": "", "desde": "", "estado": "activa"}
        params = self.la_orden(self.rechazo(st.crear, self.ctx, pedido))[1]
        self.assertEqual(params, {"titulo": "Pintar", "prioridad": 2, "proyecto": FARO, "mundo": "trabajo", "quien_la_tiene": "agente",
                                  "dueno": "Faro", "cierra_cuando": "<qué hecho la da por terminada>"})
        self.assertTrue(st.crear(self.ctx, self.llenar(params)).id.startswith("far-"))

    def test_en_la_carpeta_unica_como_siempre(self):
        self.assertTrue(st.crear(self.ctx, {"titulo": "Comprar leche", "dueno": "Leo"}).id.startswith("T"))
        with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}), self.assertRaises(ErrorDeServicio) as e:
            st.crear(self.ctx, {"titulo": "Comprar leche"})
        self.assertIn("¿de quién es esta tarea?", str(e.exception))

    def test_lo_escrito_a_mano_lo_dice_validar(self):
        self.escribir({"casa/obras/proyectos/faro/tareas/far-00aa.md": "---\ntitulo: A mano\nestado: activa\nsobre: proyectos/faro\n---\n"})
        self.assertIn("quien_la_tiene", validar_tareas.validar(self.ctx, "").model_dump_json())
        self.assertEqual(st.obtener(self.ctx, "far-00aa").titulo, "A mano")

    def test_por_la_terminal(self):
        from telar.ordenes import objeto

        def correr(*argv):
            with contextlib.redirect_stdout(io.StringIO()) as sale, contextlib.redirect_stderr(io.StringIO()) as error:
                return objeto.main(["tarea:", "crear", *argv], self.ctx), sale.getvalue(), error.getvalue()

        codigo, _, error = correr("--params", json.dumps({"titulo": "Pintar", "sobre": FARO}))
        self.assertNotEqual(codigo, 0)
        self.assertIn("falta quien_la_tiene y cierra_cuando", error)
        codigo, sale, _ = correr("--params", json.dumps({"titulo": "Pintar", "sobre": FARO, "quien_la_tiene": "agente", "dueno": "Faro",
                                                       "cierra_cuando": CIERRA}), "--json")
        self.assertEqual((codigo, json.loads(sale)["objeto"]["campos"]["quien_la_tiene"]), (0, "agente"))

    def test_por_la_api_dice_que_pedir(self):
        if api is None:
            self.skipTest("sin el extra «serve»")
        api.app.dependency_overrides[api.contexto] = lambda: self.ctx
        self.addCleanup(api.app.dependency_overrides.clear)
        c = TestClient(api.app)
        for ruta in ("/objetos/tarea:/acciones/crear", "/tipos/tarea"):
            r = c.post(ruta, json={"params": {"titulo": "Pintar", "sobre": FARO}})
            self.assertEqual((r.status_code, r.json()["falta"]), (422, ["quien_la_tiene", "cierra_cuando"]))
            exige = r.json()["exige"]
            self.assertEqual((exige["repo"], exige["persona"], list(exige["impedimentos"])[:2]), ("obras", "ana", ["acceso", "presencia"]))


class LosDemasCaminos(Exige):
    def test_a_archivo(self):
        for params, dice in (({}, "falta quien_la_tiene y cierra_cuando"), ({"impedimento": "firma · x", "cierra_cuando": CIERRA}, "falta quien_la_tiene"),
                             ({"quien_la_tiene": "todos", "cierra_cuando": CIERRA}, "«todos»")):
            with self.subTest(params):
                e = self.rechazo(objetos.hacer, self.ctx, "tarea:c-1a2b3c", "a_archivo", params)
                self.assertIn(dice, str(e))
                self.assertIn("no pasó a su archivo", str(e))
        orden, params = self.la_orden(self.rechazo(objetos.hacer, self.ctx, "tarea:c-1a2b3c", "a_archivo", {"vence": "2026-12-30"}))
        self.assertEqual((orden, params["vence"]), (["tarea:c-1a2b3c", "a_archivo"], "2026-12-30"))
        h = objetos.hacer(self.ctx, "tarea:c-1a2b3c", "a_archivo", self.llenar(params))
        self.assertEqual((h.objeto.campos.get("fuera_de_formato", ""), h.resultado["faltan"]), ("", []))

    def test_a_archivo_para_algun_dia_no_lleva_estado(self):
        e = self.rechazo(objetos.hacer, self.ctx, "tarea:c-1a2b3c", "a_archivo", {"quien_la_tiene": "nadie"})
        params = self.la_orden(e)[1]
        self.assertNotIn("estado", params)
        self.assertNotIn("estado:", str(e))
        self.assertEqual(objetos.hacer(self.ctx, "tarea:c-1a2b3c", "a_archivo", self.llenar(params)).objeto.estado, "algun-dia")

    def test_una_casilla_ya_hecha_pasa_igual(self):
        """No la tiene nadie: la fila es de las abiertas."""
        self.assertEqual(objetos.hacer(self.ctx, "tarea:obras/proyectos/faro:3", "a_archivo", {}).objeto.estado, "hecha")

    def test_mover_desde_la_carpeta_unica(self):
        e = self.rechazo(objetos.hacer, self.ctx, "tarea:T7", "mover", {"a": FARO, "motivo": "es del faro"})
        self.assertIn("tarea:T7 no se mudó", str(e))
        orden, params = self.la_orden(e)
        self.assertEqual((orden, params["a"], params["motivo"]), (["tarea:T7", "mover"], FARO, "es del faro"))
        h = objetos.hacer(self.ctx, "tarea:T7", "mover", self.llenar(params))
        self.assertEqual((h.objeto.campos["quien_la_tiene"], h.objeto.campos["cierra_cuando"], h.objeto.campos.get("fuera_de_formato", "")),
                         ("agente", CIERRA, ""))
        self.assertIn("con quien_la_tiene, cierra_cuando", st.obtener(self.ctx, h.resultado["id"]).historia[-1].texto)

    def test_mover_a_cada_fila(self):
        for i, (nombre, (campos, estado)) in enumerate(VALIDAS.items()):
            with self.subTest(nombre):
                self.escribir({f"casa/tareas/T{20 + i}.md": "---\ntitulo: Barrer\nestado: activa\n---\n"})
                campos = {k: v for k, v in campos.items() if k != "estado"}
                h = objetos.hacer(self.ctx, f"tarea:T{20 + i}", "mover", {"a": FARO, "cierra_cuando": CIERRA, **campos})
                self.assertEqual((h.objeto.estado, h.objeto.campos.get("fuera_de_formato", "")), (estado, ""))

    def test_mover_una_que_espera_una_decision(self):
        self.escribir({"casa/tareas/T9.md": "---\ntitulo: Elegir\nestado: espera\nespera: pregunta:casa/x\ndueno: Faro\n---\n"})
        params = self.la_orden(self.rechazo(objetos.hacer, self.ctx, "tarea:T9", "mover", {"a": FARO}))[1]
        self.assertEqual(params, {"a": FARO, "quien_la_tiene": "persona", "cierra_cuando": "<qué hecho la da por terminada>"})
        self.rechazo(objetos.hacer, self.ctx, "tarea:T9", "mover", {"a": FARO, "quien_la_tiene": "agente", "cierra_cuando": CIERRA})
        t = objetos.hacer(self.ctx, "tarea:T9", "mover", self.llenar(params)).objeto
        self.assertEqual((t.estado, t.campos["espera"], t.campos.get("fuera_de_formato", "")), ("espera", "pregunta:casa/x", ""))

    def test_mover_una_cerrada_y_dentro_del_mismo_repositorio(self):
        self.escribir({"casa/tareas/T9.md": "---\ntitulo: Ya fue\nestado: hecha\ncerrada: 2026-12-01\n---\n",
                       "casa/obras/proyectos/molino/README.md": "---\nprefijo_tareas: mol\n---\n# Molino\n",
                       "casa/obras/proyectos/faro/tareas/far-00aa.md": "---\ntitulo: A mano\nestado: activa\nsobre: proyectos/faro\n---\n"})
        tareas_de_carpeta._recorridos.clear()
        self.assertEqual(objetos.hacer(self.ctx, "tarea:T9", "mover", {"a": FARO}).objeto.estado, "hecha")
        self.assertTrue(objetos.hacer(self.ctx, "tarea:far-00aa", "mover", {"a": "obras/proyectos/molino"}).resultado["id"].startswith("mol-"))

    def test_mover_dice_que_lleva(self):
        e = self.rechazo(objetos.hacer, self.ctx, "tarea:T7", "mover", {"a": FARO, "color": "azul"})
        self.assertIn("quien_la_tiene", str(e))
        self.assertEqual(set(exigir.CAMPOS) - set(next(a for a in objetos.ver(self.ctx, "tarea:T7").acciones if a.nombre == "mover").params), set())


class DesdeUnaIdea(Exige):
    """La tarea que nace de una idea, si el producto vive en un repositorio que exige."""

    def test_acepta_los_campos_y_dice_como(self):
        from telar import productos

        self.escribir({"casa/.telar/productos.yaml": "productos:\n  arquetipo: proyecto\n"})
        i = productos.crear(self.ctx, FARO, "Una lámpara LED")["direccion"]
        e = self.rechazo(objetos.hacer, self.ctx, i, "tarea", {"titulo": "Cotizar la lámpara"})
        orden, params = self.la_orden(e)
        self.assertEqual((orden, params["titulo"], e.datos["exige"]["repo"]), ([i, "tarea"], "Cotizar la lámpara", "obras"))
        h = objetos.hacer(self.ctx, i, "tarea", self.llenar(params))
        t = st.obtener(self.ctx, h.resultado["tarea"])
        self.assertEqual((t.id[:4], t.dueno, t.origen, t.fuera_de_formato), ("far-", "Faro", i, ""))
        with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}):  # la abre un agente, y es de otro: no se la queda
            h = objetos.hacer(self.ctx, i, "tarea", {"quien_la_tiene": "tercero", "espera": "El municipio", "cierra_cuando": CIERRA})
            self.assertEqual(st.obtener(self.ctx, h.resultado["tarea"]).dueno, "")
        with self.assertRaises(ErrorDeServicio) as e:
            objetos.hacer(self.ctx, i, "tarea", {"color": "azul"})
        self.assertIn("quien_la_tiene", str(e.exception))


class SoloConImpedimento(Exige):
    """`solo_con_impedimento` dice a quiénes no les vale el trabajo propio, y manda sobre la persona de la instalación."""
    declara = Exige.declara + "solo_con_impedimento: [Ana Pérez, Mar Soto]\n"

    def propio(self, dueno: str) -> dict:
        return {"titulo": "Pintar", "sobre": FARO, "quien_la_tiene": "persona", "dueno": dueno, "cierra_cuando": CIERRA}

    def test_una_del_equipo_en_su_maquina_crea_su_trabajo_propio(self):
        with mock.patch.dict(os.environ, TELAR_PERSONA="leo"):
            for dueno in ("leo", "Leo Ruiz"):
                with self.subTest(dueno):
                    t = st.crear(self.ctx, self.propio(dueno))
                    self.assertEqual((t.quien_la_tiene, t.estado, t.fuera_de_formato), ("persona", "activa", ""))
            self.assertNotIn("no dice qué le impide", validar_tareas.validar(self.ctx, "").model_dump_json())
            # y como agente no: es una persona, aunque el repositorio no la nombre
            self.assertIn("es una persona", str(self.rechazo(st.crear, self.ctx, {**self.propio("leo"), "quien_la_tiene": "agente"})))

    def test_la_declarada_no_puede_en_ninguna_maquina(self):
        for aqui in ("ana", "leo"):
            for dueno in ("Ana Pérez", "ana", "Mar Soto"):
                with self.subTest(aqui=aqui, dueno=dueno), mock.patch.dict(os.environ, TELAR_PERSONA=aqui):
                    e = self.rechazo(st.crear, self.ctx, self.propio(dueno))
                    self.assertIn("no dice qué le impide", str(e))
                    self.assertIn("(no vale para Ana Pérez ni Mar Soto)", str(e))
                    self.assertEqual((e.datos["exige"]["solo_con_impedimento"], e.datos["exige"]["persona"]), (["Ana Pérez", "Mar Soto"], aqui))
                    self.assertEqual(st.crear(self.ctx, {**self.propio(dueno), "impedimento": "firma · la carta"}).fuera_de_formato, "")
        # otra que se llama igual no es ella
        self.assertEqual(st.crear(self.ctx, self.propio("Ana Soto")).fuera_de_formato, "")

    def test_lo_dice_la_lista_y_validar(self):
        self.escribir({"casa/obras/proyectos/faro/tareas/far-00aa.md": "---\ntitulo: x\nestado: activa\nquien_la_tiene: persona\ndueno: Mar Soto\n"
                       f"cierra_cuando: {CIERRA}\nsobre: proyectos/faro\ncreada: 2026-10-01\n---\n"})
        self.assertIn("no dice qué le impide", st.obtener(self.ctx, "far-00aa").fuera_de_formato)
        self.assertIn("no dice qué le impide", validar_tareas.validar(self.ctx, "").model_dump_json())
        self.escribir({"casa/obras/.telar/tareas.yaml": Exige.declara})  # sin la clave, el criterio de siempre: es otra del equipo
        self.assertEqual(st.obtener(self.ctx, "far-00aa").fuera_de_formato, "")

    def test_al_volver_a_activa(self):
        with mock.patch.dict(os.environ, TELAR_PERSONA="leo"):
            for dueno, quien in (("Leo Ruiz", "persona"), ("Ana Pérez", "agente")):
                with self.subTest(dueno):
                    id = st.crear(self.ctx, {**self.propio(dueno), "impedimento": "firma · x"}).id
                    archivo = self.faro / "tareas" / f"{id}.md"
                    archivo.write_text("".join(x for x in archivo.read_text().splitlines(True) if not x.startswith("impedimento")))
                    st.aplicar(self.ctx, id, "algun_dia")
                    self.assertEqual(st.aplicar(self.ctx, id, "esperar", {"quien": ""}).quien_la_tiene, quien)

    def test_vacia_vale_para_todas(self):
        self.escribir({"casa/obras/.telar/tareas.yaml": Exige.declara + "solo_con_impedimento: []\n"})
        self.assertEqual(st.crear(self.ctx, self.propio("ana")).fuera_de_formato, "")
        self.assertNotIn("no vale para", str(self.rechazo(st.crear, self.ctx, {"titulo": "x", "sobre": FARO})))

    def test_con_directorio_manda_el_directorio(self):
        self.escribir({"casa/obras/.telar/equipo.yaml": "nombre: obras\npersonas: [Leo Ruiz, Ana Pérez]\n"})
        self.assertEqual(st.crear(self.ctx, self.propio("Leo Ruiz")).fuera_de_formato, "")
        with mock.patch.dict(os.environ, TELAR_PERSONA="gil"):  # no está: igual que en las demás máquinas, y dice qué falta
            self.assertIn("falta en `personas:` de .telar/equipo.yaml", str(self.rechazo(st.crear, self.ctx, self.propio("Gil Paz"))))
        # el ejemplo no propone de agente a una persona
        params = self.la_orden(self.rechazo(st.crear, self.ctx, {**self.propio("Leo Ruiz"), "quien_la_tiene": "agente"}))[1]
        self.assertEqual((params["quien_la_tiene"], params["dueno"]), ("agente", "<el agente que la hace>"))

    def test_lo_que_no_son_nombres_se_avisa(self):
        self.escribir({"casa/obras/.telar/tareas.yaml": Exige.declara + "solo_con_impedimento: [{nombre: Mar Soto}]\n"})
        fallas = tareas_de_carpeta.declaraciones(self.ctx.config)[1]
        self.assertEqual(len(fallas), 1)
        self.assertIn("es una lista de nombres", fallas[0])
        self.assertIn("(no vale para ana)", str(self.rechazo(st.crear, self.ctx, self.propio("ana"))))


class SinRige(Dos):
    """Sin `rige`, o con `rige: false`, como siempre: se escribe, y validar lo avisa."""

    def test_como_siempre(self):
        for declara in ("", "rige: false\n"):
            with self.subTest(declara):
                self.escribir({"casa/obras/.telar/tareas.yaml": Dos.declara + declara})
                t = st.crear(self.ctx, {"titulo": "Barrer", "dueno": "Leo", "sobre": FARO})
                self.assertTrue(t.id.startswith("far-") and t.fuera_de_formato)
        h = objetos.hacer(self.ctx, "tarea:c-1a2b3c", "a_archivo", {})
        self.assertIn("cierra_cuando", h.resultado["faltan"])
        self.assertTrue(objetos.hacer(self.ctx, "tarea:T7", "mover", {"a": FARO}).resultado["id"].startswith("far-"))

    def test_un_valor_que_no_es_si_o_no_se_avisa(self):
        self.escribir({"casa/obras/.telar/tareas.yaml": Dos.declara + "rige: quizás\n"})
        decl, fallas = tareas_de_carpeta.declaraciones(self.ctx.config)
        self.assertEqual(([d.rige for d in decl if d.repo == "obras"], len(fallas)), ([False], 1))
        self.assertIn("`rige` es true o false, no «quizás»", fallas[0])
