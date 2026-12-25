"""Las notas de un hilo (telar.notas_hilo): lo que conviene recordar de su conversación, de la persona o de un hilo o un
agente. Dónde se guardan (el estado de la máquina del hilo) y cómo pasan ahí los borradores de antes; quién las firma;
mandarlas como prompt (sin ⏎, con ⏎, en espera del fin del turno); la API, la otra máquina por el bus (y una más vieja),
la CLI (`telar nota`, `telar notas` y la de antes) y que viajen con el hilo en la mudanza. Todas las notas son de
juguete."""

from __future__ import annotations

import io
import json
import os
import shutil
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import config as mod_config
from telar import estado as mod_estado
from telar import notas_hilo
from telar.modelo import Atencion, Hilo
from telar.mux import ErrorDeMux


def config_de(tmp: Path) -> mod_config.Config:
    return mod_config.Config(raiz=tmp, estado=tmp / "estado")


class FalsoMux:
    """Lo que `dormir.escribir` usa de un multiplexor: anota lo escrito, o falla si se le pide."""

    def __init__(self):
        self.escritos: list[tuple] = []
        self.falla = False

    def escribir(self, hilo, texto, enviar=False, pegar=False):
        if self.falla:
            raise ErrorDeMux("la ventana se cerró")
        self.escritos.append((hilo, texto, enviar, pegar))


class ConEstado(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = Path(tempfile.mkdtemp(prefix="telar-notas-hilo-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.config = config_de(self.tmp)
        self.est = mod_estado.abrir(self.config)
        self.mux = FalsoMux()
        self.vivos = {"Faro", "Molino"}

    def telar(self):
        hilos = (Hilo(id="@1", nombre="Faro"), Hilo(id="@2", nombre="Molino"), Hilo(id="Cerrado", nombre="Cerrado"))
        return SimpleNamespace(mux=self.mux, estado=self.est, hilos=hilos, vivo=lambda h: h.nombre in self.vivos,
                               por_nombre=lambda n: next((h for h in hilos if h.nombre == n), None))

    def ids(self, hilo="Faro", *, vivas=True):
        return [n["id"] for n in self.est.notas(hilo) if not (vivas and n.get("mandada"))]

    def viejo(self, datos):
        """Un `borradores.json` de antes, inventado, en el estado."""
        self.est.ruta("borradores").parent.mkdir(parents=True, exist_ok=True)
        self.est.ruta("borradores").write_text(json.dumps(datos), encoding="utf-8")


# ── dónde se guardan ──────────────────────────────────────────────────────────

class ElEstado(ConEstado):
    def test_una_nueva_va_al_final_con_su_autor_y_editarla_la_deja_en_su_lugar(self):
        a = self.est.crear_nota("Faro", "primera", cuando=datetime(2026, 11, 25, 10, 0))
        b = self.est.crear_nota("Faro", "segunda", "hilo:Molino")
        self.assertNotEqual(a["id"], b["id"])
        self.assertEqual((a["autor"], a["creado"], a["editado"]), ("persona", "2026-11-25T10:00:00", "2026-11-25T10:00:00"))
        self.assertFalse(a.get("nueva"), "la de la persona no es nueva para ella")
        self.assertTrue(b["nueva"], "la de un hilo llega nueva")
        self.est.editar_nota("Faro", a["id"], "primera, mejor dicho", cuando=datetime(2026, 11, 26, 9, 0))
        lista = self.est.notas("Faro")
        self.assertEqual([x["texto"] for x in lista], ["primera, mejor dicho", "segunda"])
        self.assertEqual((lista[0]["creado"], lista[0]["editado"]), ("2026-11-25T10:00:00", "2026-11-26T09:00:00"))
        self.assertEqual(self.est.notas("Molino"), [])
        with self.assertRaises(KeyError):
            self.est.editar_nota("Faro", "n-no-existe", "x")

    def test_verlas_les_quita_lo_nuevo_y_si_un_agente_la_edita_vuelve_a_serlo(self):
        n = self.est.crear_nota("Faro", "un dato", "agente:asistente")
        self.est.crear_nota("Faro", "otro", "hilo:Molino")
        self.assertEqual(self.est.cuentas_notas()["Faro"], {"notas": 2, "nuevas": 2})
        self.assertEqual(self.est.ver_notas("Faro"), 2)
        self.assertEqual(self.est.ver_notas("Faro"), 0)
        self.assertEqual(self.est.cuentas_notas()["Faro"], {"notas": 2, "nuevas": 0})
        self.est.editar_nota("Faro", n["id"], "un dato corregido", "agente:asistente")
        self.assertEqual(self.est.cuentas_notas()["Faro"]["nuevas"], 1)
        self.est.ver_notas("Faro")
        self.est.editar_nota("Faro", n["id"], "lo corrijo yo")
        self.assertEqual(self.est.cuentas_notas()["Faro"]["nuevas"], 0, "la persona editándola no la vuelve nueva")
        self.assertEqual(self.est.notas("Faro")[0]["autor"], "agente:asistente", "quién la escribió no cambia")

    def test_quitar_esperar_y_la_primera_en_espera(self):
        a = self.est.crear_nota("Faro", "uno")
        b = self.est.crear_nota("Faro", "dos")
        self.assertIsNone(self.est.primera_en_espera("Faro"))
        self.est.esperar_nota("Faro", b["id"], "enviar")
        self.assertEqual(self.est.primera_en_espera("Faro")["id"], b["id"])
        self.est.esperar_nota("Faro", b["id"], "")
        self.assertIsNone(self.est.primera_en_espera("Faro"))
        self.assertEqual(self.est.quitar_nota("Faro", a["id"])["texto"], "uno")
        self.assertIsNone(self.est.quitar_nota("Faro", a["id"]))
        self.est.quitar_nota("Faro", b["id"])
        self.assertNotIn("Faro", self.est.todas_las_notas(), "sin notas, el hilo sale del archivo")

    def test_mandada_dos_veces_a_la_vez_sale_una_y_quedan_las_ultimas(self):
        a = self.est.crear_nota("Faro", "uno")
        temprano = datetime(2026, 12, 1, 9, 0)
        self.assertIsNotNone(self.est.marcar_mandada("Faro", a["id"], "escrito", antes=None, cuando=temprano))
        self.assertIsNone(self.est.marcar_mandada("Faro", a["id"], "escrito", antes=None), "otro ya la mandó")
        for i in range(4):
            n = self.est.crear_nota("Faro", f"m{i}")
            self.est.marcar_mandada("Faro", n["id"], "enviado", antes=None, cuando=datetime(2026, 12, 1, 10, i), tope=3)
        mandadas = [n["texto"] for n in self.est.notas("Faro") if n.get("mandada")]
        self.assertEqual(mandadas, ["m1", "m2", "m3"], "las tres más nuevas")

    def test_renombrar_las_lleva_y_olvidar_no_las_borra(self):
        self.est.crear_nota("Faro", "lo que anoté")
        self.est.renombrar("Faro", "Faro nuevo")
        self.assertEqual([n["texto"] for n in self.est.notas("Faro nuevo")], ["lo que anoté"])
        self.est.olvidar("Faro nuevo")
        self.assertEqual(len(self.est.notas("Faro nuevo")), 1, "lo anotado no se pierde con el tab")

    def test_la_cuenta_de_uno_de_otra_maquina_la_dice_su_dueno(self):
        self.est.crear_nota("Faro", "uno")
        self.est.crear_nota("Llevado", "copia vieja de cuando vivía aquí")
        self.est.guardar_ajenos({"Llevado": {"maquina": "servidor", "notas": 3, "notas_nuevas": 1},
                                 "Viejo": {"maquina": "servidor", "borradores": 2},
                                 "Otro": {"maquina": "servidor", "notas": 0}})
        self.assertEqual(self.est.cuentas_notas(), {"Faro": {"notas": 1, "nuevas": 0}, "Llevado": {"notas": 3, "nuevas": 1},
                                                    "Viejo": {"notas": 2, "nuevas": 0}})

    def test_lo_que_no_tiene_forma_de_nota_no_se_ve(self):
        self.est._escribir("notas_hilos", {"Faro": [{"id": "n1", "texto": "bien"}, {"texto": "sin id"}, "suelto"]})
        self.assertEqual(self.ids(), ["n1"])
        self.assertEqual(self.est.notas("Faro")[0]["autor"], "persona")


class LaMigracion(ConEstado):
    """Los borradores de antes (`borradores.json`, inventados aquí) pasan a ser notas de la persona, sin perder ninguno."""

    def test_los_borradores_pasan_a_notas_de_la_persona_con_lo_que_tenian(self):
        self.viejo({"Faro": [{"id": "b1", "texto": "revisa el plan", "creado": "2026-11-20T10:00:00",
                              "cambiado": "2026-11-21T11:00:00"},
                             {"id": "b2", "texto": "y después\nlo otro", "creado": "2026-11-22T09:00:00",
                              "al_terminar": "enviar"}],
                    "Molino": [{"id": "b3", "texto": "uno"}, {"texto": "sin id: no es un borrador"}]})
        faro = self.est.notas("Faro")
        self.assertEqual([(n["id"], n["texto"], n["autor"]) for n in faro],
                         [("b1", "revisa el plan", "persona"), ("b2", "y después\nlo otro", "persona")])
        self.assertEqual((faro[0]["creado"], faro[0]["editado"]), ("2026-11-20T10:00:00", "2026-11-21T11:00:00"))
        self.assertNotIn("cambiado", faro[0])
        self.assertEqual((faro[1]["editado"], faro[1]["al_terminar"]), ("2026-11-22T09:00:00", "enviar"))
        self.assertFalse(any(n.get("nueva") for n in faro), "eran de la persona: no llegan como nuevas")
        self.assertEqual(self.ids("Molino"), ["b3"])
        self.assertFalse(self.est.ruta("borradores").exists())
        self.assertTrue(self.est.ruta("borradores").with_name("borradores.json.migrado").exists(), "el viejo queda al lado")
        self.assertEqual(self.est.primera_en_espera("Faro")["id"], "b2", "la espera sigue")

    def test_otra_vez_no_duplica_y_lo_que_escriba_un_telar_viejo_despues_se_suma(self):
        self.viejo({"Faro": [{"id": "b1", "texto": "uno"}]})
        self.est.crear_nota("Faro", "nueva")
        # un telar más viejo que sigue corriendo vuelve a escribir el archivo de antes, con lo que ya estaba y uno nuevo
        self.viejo({"Faro": [{"id": "b1", "texto": "uno"}, {"id": "b9", "texto": "del viejo"}]})
        self.assertEqual([n["texto"] for n in self.est.notas("Faro")], ["uno", "nueva", "del viejo"])

    def test_un_archivo_viejo_roto_no_se_toca_ni_se_pierde(self):
        self.viejo({"Faro": []})
        self.est.ruta("borradores").write_text("{a medio escribir", encoding="utf-8")
        self.assertEqual(self.est.notas("Faro"), [])
        self.assertTrue(self.est.ruta("borradores").exists(), "se intenta en la próxima lectura")

    def test_renombrar_primero_las_migra(self):
        self.viejo({"Faro": [{"id": "b1", "texto": "uno"}]})
        self.est.renombrar("Faro", "Faro nuevo")
        self.assertEqual(self.ids("Faro nuevo"), ["b1"])
        self.assertEqual(self.est.notas("Faro"), [])


class QuienEscribe(ConEstado):
    def test_desde_un_hilo_firma_el_hilo_o_su_agente_y_fuera_la_persona(self):
        from telar import agentes

        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("TELAR_HILO", None)
            self.assertEqual(notas_hilo.autor_de_aqui(self.config), "persona")
        with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}), \
                mock.patch.object(agentes, "del_hilo", return_value=None):
            self.assertEqual(notas_hilo.autor_de_aqui(self.config), "hilo:Faro")
        with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}), \
                mock.patch.object(agentes, "del_hilo", return_value=SimpleNamespace(clave="asistente")):
            self.assertEqual(notas_hilo.autor_de_aqui(self.config), "agente:asistente")

    def test_un_autor_que_no_es_ninguno_se_rechaza(self):
        for malo in ("alguien", "agente:", "agente:dos palabras", "hilo:"):
            with self.subTest(autor=malo), self.assertRaises(notas_hilo.ErrorDeNota):
                notas_hilo.crear(self.est, "Faro", "x", malo)
        self.assertEqual(notas_hilo.crear(self.est, "Faro", "x", "hilo:Faro Norte")["autor"], "hilo:Faro Norte")

    def test_vacia_o_de_mas_se_rechaza(self):
        with self.assertRaises(notas_hilo.ErrorDeNota) as e:
            notas_hilo.crear(self.est, "Faro", "  \n")
        self.assertEqual(e.exception.codigo, 422)
        with mock.patch.object(notas_hilo, "TOPE_POR_HILO", 2):
            notas_hilo.crear(self.est, "Faro", "1")
            notas_hilo.crear(self.est, "Faro", "2")
            with self.assertRaises(notas_hilo.ErrorDeNota):
                notas_hilo.crear(self.est, "Faro", "3")


class LaFila(ConEstado):
    """El indicio en la pestaña y en la fila del hilo: cuántas tiene y cuántas nuevas, de aquí y de otra máquina."""

    def test_el_json_del_hilo_y_la_foto_de_otra_maquina_lo_llevan(self):
        from telar import espejo
        from telar.ordenes import _comun

        h = Hilo(id="@1", nombre="Faro")
        self.est.crear_nota("Faro", "uno")
        self.est.crear_nota("Faro", "de un agente", "agente:asistente")
        tel = _comun.Telar(hilos=(h,), raiz=self.tmp, estado=self.est, notas=self.est.cuentas_notas())
        j = _comun.json_hilo(h, tel, con_ficha=False)
        self.assertEqual((j["notas"], j["notas_nuevas"], j["borradores"]), (2, 1, 2))
        j = _comun.json_hilo(Hilo(id="@2", nombre="Molino"), tel, con_ficha=False)
        self.assertEqual((j["notas"], j["notas_nuevas"], j["borradores"]), (0, 0, 0))
        foto = {"version": 1, "hilos": [{"nombre": "Faro", "notas": 2, "notas_nuevas": 1, "borradores": 2},
                                         {"nombre": "Molino", "notas": "dos"}, {"nombre": "Otro", "notas_nuevas": True}]}
        hilos = espejo.validar(foto, "servidor")["hilos"]
        self.assertEqual([(h.get("notas"), h.get("notas_nuevas")) for h in hilos], [(2, 1), (None, None), (None, None)])

    def test_el_nodo_publica_y_guarda_las_cuentas_de_otra_maquina(self):
        from telar.ordenes import nodo

        self.assertIn("notas", nodo.CAMPOS_AJENOS)
        self.assertIn("notas_nuevas", nodo.CAMPOS_AJENOS)
        self.assertIn("borradores", nodo.CAMPOS_AJENOS, "lo que publica un telar más viejo")


# ── mandarlas como prompt ─────────────────────────────────────────────────────

class Mandar(ConEstado):
    def test_por_defecto_queda_escrita_sin_enter_y_queda_entre_las_mandadas(self):
        n = self.est.crear_nota("Faro", "revisa el plan")
        r = notas_hilo.mandar(self.config, self.telar(), "Faro", n["id"])
        self.assertEqual(r["como"], "escrito")
        self.assertEqual(self.mux.escritos, [("@1", "revisa el plan", False, False)])
        self.assertEqual(self.ids(), [], "ya no está a la vista")
        mandada = self.est.notas("Faro")[0]
        self.assertEqual((mandada["texto"], mandada["como"]), ("revisa el plan", "escrito"))
        self.assertTrue(mandada["mandada"])
        # y se puede mandar otra vez (otra conversación, el mismo pedido)
        self.assertEqual(notas_hilo.mandar(self.config, self.telar(), "Faro", n["id"], enviar=True)["como"], "enviado")
        self.assertEqual(len(self.mux.escritos), 2)

    def test_la_de_un_agente_tambien_se_manda(self):
        n = self.est.crear_nota("Faro", "un pendiente que dejó", "agente:asistente")
        self.assertEqual(notas_hilo.mandar(self.config, self.telar(), "Faro", n["id"], enviar=True)["como"], "enviado")
        self.assertEqual(self.mux.escritos, [("@1", "un pendiente que dejó", True, False)])

    def test_varias_lineas_sin_enter_van_pegadas(self):
        n = self.est.crear_nota("Faro", "uno\r\ndos\n")
        notas_hilo.mandar(self.config, self.telar(), "Faro", n["id"])
        self.assertEqual(self.mux.escritos, [("@1", "uno\ndos", False, True)])

    def test_con_el_agente_trabajando_no_se_mezcla_con_su_turno(self):
        n = self.est.crear_nota("Faro", "lo siguiente")
        for atencion, ocupado in ((Atencion.TRABAJANDO, "trabajando"), (Atencion.ESPERA, "espera")):
            with self.subTest(atencion=atencion):
                self.est.anotar_atencion("Faro", atencion)
                with self.assertRaises(notas_hilo.ErrorDeNota) as e:
                    notas_hilo.mandar(self.config, self.telar(), "Faro", n["id"])
                self.assertEqual((e.exception.codigo, e.exception.datos), (409, {"ocupado": ocupado}))
        self.assertEqual(self.mux.escritos, [])
        self.assertEqual(self.ids(), [n["id"]], "sigue a la vista")

    def test_en_espera_sale_cuando_termina_su_turno_y_una_por_turno(self):
        self.est.anotar_atencion("Faro", Atencion.TRABAJANDO)
        a = self.est.crear_nota("Faro", "primera")
        b = self.est.crear_nota("Faro", "segunda")
        r = notas_hilo.mandar(self.config, self.telar(), "Faro", a["id"], enviar=True, esperar=True)
        self.assertEqual((r["como"], r["al_terminar"]), ("en espera", "enviar"))
        notas_hilo.mandar(self.config, self.telar(), "Faro", b["id"], esperar=True)
        self.assertEqual(self.mux.escritos, [])
        self.assertEqual(notas_hilo.pendientes(self.config), ["Faro"])
        self.assertEqual(notas_hilo.soltar(self.config, self.telar(), "Faro", pausa=0), "", "sigue trabajando")
        self.est.anotar_atencion("Faro", Atencion.TERMINO)
        self.assertEqual(notas_hilo.soltar(self.config, self.telar(), "Faro", pausa=0), "enviado")
        self.assertEqual(self.mux.escritos, [("@1", "primera", True, False)])
        self.assertEqual(self.ids(), [b["id"]], "la segunda espera el próximo fin de turno")
        self.est.anotar_atencion("Faro", Atencion.TRABAJANDO)
        self.assertEqual(notas_hilo.soltar(self.config, self.telar(), "Faro", pausa=0), "")
        self.est.anotar_atencion("Faro", Atencion.TERMINO)
        self.assertEqual(notas_hilo.soltar(self.config, self.telar(), "Faro", pausa=0), "escrito")
        self.assertEqual(self.ids(), [])
        self.assertEqual(notas_hilo.pendientes(self.config), [])

    def test_en_espera_de_uno_que_ya_termino_sale_al_tiro(self):
        n = self.est.crear_nota("Faro", "ya")
        r = notas_hilo.mandar(self.config, self.telar(), "Faro", n["id"], esperar=True)
        self.assertEqual(r["como"], "escrito")
        self.assertEqual(len(self.mux.escritos), 1)

    def test_si_no_se_pudo_escribir_vuelve_a_como_estaba(self):
        a = self.est.crear_nota("Faro", "uno")
        b = self.est.crear_nota("Faro", "dos")
        self.mux.falla = True
        with self.assertRaises(notas_hilo.ErrorDeNota) as e:
            notas_hilo.mandar(self.config, self.telar(), "Faro", b["id"])
        self.assertEqual(e.exception.codigo, 502)
        self.assertEqual(self.ids(), [a["id"], b["id"]])
        self.assertFalse(self.est.notas("Faro")[1].get("mandada"))
        # y una en espera que no se pudo escribir vuelve sin la espera, para que la persona la vea
        self.est.esperar_nota("Faro", b["id"], "escribir")
        self.est.anotar_atencion("Faro", Atencion.TERMINO)
        self.assertEqual(notas_hilo.soltar(self.config, self.telar(), "Faro", pausa=0), "")
        vuelta = self.est.notas("Faro")[1]
        self.assertEqual((vuelta["id"], vuelta.get("al_terminar"), vuelta.get("mandada")), (b["id"], None, None))

    def test_cerrado_vacio_o_que_ya_no_esta(self):
        n = self.est.crear_nota("Cerrado", "hola")
        with self.assertRaises(notas_hilo.ErrorDeNota) as e:
            notas_hilo.mandar(self.config, self.telar(), "Cerrado", n["id"])
        self.assertEqual((e.exception.codigo, e.exception.datos), (409, {"cerrado": True}))
        self.est._escribir("notas_hilos", {**self.est._leer("notas_hilos", {}), "Faro": [{"id": "n0", "texto": "  \n"}]})
        with self.assertRaises(notas_hilo.ErrorDeNota) as e:
            notas_hilo.mandar(self.config, self.telar(), "Faro", "n0")
        self.assertEqual(e.exception.codigo, 422)
        with self.assertRaises(notas_hilo.ErrorDeNota) as e:
            notas_hilo.mandar(self.config, self.telar(), "Faro", "n-ya-no")
        self.assertEqual(e.exception.codigo, 404)

    def test_el_fin_del_turno_la_suelta_aparte_solo_si_hay_una_en_espera(self):
        with mock.patch.object(notas_hilo.subprocess, "Popen") as popen:
            self.assertFalse(notas_hilo.al_terminar(self.config, "Faro"))
            n = self.est.crear_nota("Faro", "x")
            self.assertFalse(notas_hilo.al_terminar(self.config, "Faro"), "anotada, pero no en espera")
            self.est.esperar_nota("Faro", n["id"], "escribir")
            self.assertTrue(notas_hilo.al_terminar(self.config, "Faro"))
        argv = popen.call_args.args[0]
        self.assertEqual(argv[-4:], ["nota", "--soltar", "--hilo", "Faro"])
        self.assertTrue(popen.call_args.kwargs["start_new_session"])

    def test_el_evento_de_fin_de_turno_llama_a_soltar(self):
        from telar.ordenes import agente as orden_agente

        with mock.patch.object(notas_hilo, "al_terminar") as al_terminar, \
                mock.patch.object(orden_agente, "_no_interactivo", return_value=False):
            with mock.patch.dict("os.environ", {"TELAR_ESTADO": str(self.config.estado)}):
                ctx = SimpleNamespace(config=self.config)
                for evento in ("empieza", "termina"):
                    orden_agente.main(["evento", "claude-code", "--evento", evento, "--hilo", "Faro"], ctx)
        self.assertEqual(self.est.atenciones()["Faro"][0], Atencion.TERMINO)
        self.assertEqual([c.args[1] for c in al_terminar.call_args_list], ["Faro"])


# ── la API y la otra máquina ──────────────────────────────────────────────────

class LaApi(ConEstado):
    def setUp(self):
        super().setUp()
        try:
            from fastapi.testclient import TestClient
        except ImportError:  # pragma: no cover - sin el extra serve
            self.skipTest("sin fastapi")
        from telar import api
        from telar.ordenes import _comun

        p = mock.patch.object(api, "_refrescar", mock.AsyncMock())
        p.start()
        self.addCleanup(p.stop)
        ctx = SimpleNamespace(config=self.config)
        api.app.dependency_overrides[api.contexto] = lambda: ctx
        self.addCleanup(api.app.dependency_overrides.clear)
        t = mock.patch.object(_comun, "tejer", lambda *a, **k: self.telar())
        t.start()
        self.addCleanup(t.stop)
        self.web = TestClient(api.app)

    def test_crear_editar_ver_mandar_y_borrar(self):
        r = self.web.post("/hilos/notas", json={"hilo": "Faro", "texto": "uno"})
        self.assertEqual(r.status_code, 200)
        uno = r.json()
        self.assertEqual((uno["autor"], uno["nueva"]), ("persona", False))
        r = self.web.patch("/hilos/notas", json={"hilo": "Faro", "id": uno["id"], "texto": "uno más"})
        self.assertEqual(r.json()["texto"], "uno más")
        dos = self.web.post("/hilos/notas", json={"hilo": "Faro", "texto": "dos", "autor": "agente:asistente"}).json()
        self.assertTrue(dos["nueva"])
        d = self.web.get("/hilos/notas", params={"hilo": "Faro"}).json()
        self.assertEqual(([n["texto"] for n in d["notas"]], [n["autor"] for n in d["notas"]], d["ocupado"]),
                         (["uno más", "dos"], ["persona", "agente:asistente"], ""))
        self.assertEqual(self.web.post("/hilos/notas/vistas", json={"hilo": "Faro"}).json()["vistas"], 1)
        r = self.web.post("/hilos/notas/mandar", json={"hilo": "Faro", "id": uno["id"]}).json()
        self.assertEqual(r["como"], "escrito")
        self.assertEqual(self.mux.escritos, [("@1", "uno más", False, False)])
        d = self.web.get("/hilos/notas", params={"hilo": "Faro"}).json()
        self.assertEqual([bool(n["mandada"]) for n in d["notas"]], [True, False], "la mandada sigue en la lista")
        self.assertEqual(self.web.delete("/hilos/notas", params={"hilo": "Faro", "id": dos["id"]}).status_code, 200)
        self.assertEqual(self.web.delete("/hilos/notas", params={"hilo": "Faro", "id": dos["id"]}).status_code, 404)
        self.assertEqual(self.web.patch("/hilos/notas", json={"hilo": "Faro", "texto": "x", "id": dos["id"]}).status_code, 404)
        self.assertEqual(self.web.post("/hilos/notas", json={"hilo": "Faro", "texto": " "}).status_code, 422)
        self.assertEqual(self.web.post("/hilos/notas", json={"hilo": "Faro", "texto": "x", "autor": "nadie"}).status_code, 422)

    def test_ocupado_es_un_409_que_dice_por_que_y_esperar_la_deja_en_espera(self):
        self.est.anotar_atencion("Faro", Atencion.TRABAJANDO)
        id = self.est.crear_nota("Faro", "después")["id"]
        self.assertEqual(self.web.get("/hilos/notas", params={"hilo": "Faro"}).json()["ocupado"], "trabajando")
        r = self.web.post("/hilos/notas/mandar", json={"hilo": "Faro", "id": id, "enviar": True})
        self.assertEqual((r.status_code, r.json()["ocupado"]), (409, "trabajando"))
        r = self.web.post("/hilos/notas/mandar", json={"hilo": "Faro", "id": id, "enviar": True, "esperar": True})
        self.assertEqual(r.json()["como"], "en espera")
        self.assertEqual(self.est.notas("Faro")[0]["al_terminar"], "enviar")
        r = self.web.post("/hilos/notas/mandar", json={"hilo": "Faro", "id": id, "no_esperar": True})
        self.assertEqual(r.json()["al_terminar"], "")

    def test_los_borradores_de_antes_siguen_y_no_ven_las_mandadas(self):
        r = self.web.post("/hilos/borradores", json={"hilo": "Faro", "texto": "uno"})
        self.assertEqual(r.status_code, 200)
        id = r.json()["id"]
        self.assertEqual(self.web.post("/hilos/borradores", json={"hilo": "Faro", "texto": "uno más", "id": id}).json()["texto"], "uno más")
        dos = self.web.post("/hilos/borradores", json={"hilo": "Faro", "texto": "dos"}).json()["id"]
        self.est.crear_nota("Faro", "de un agente", "agente:asistente")
        d = self.web.get("/hilos/borradores", params={"hilo": "Faro"}).json()
        self.assertEqual([b["texto"] for b in d["borradores"]], ["uno más", "dos", "de un agente"])
        self.assertEqual(set(d["borradores"][0]), {"id", "texto", "creado", "cambiado", "al_terminar"}, "su forma de antes")
        self.assertEqual(self.web.post("/hilos/borradores/mandar", json={"hilo": "Faro", "id": id}).json()["como"], "escrito")
        d = self.web.get("/hilos/borradores", params={"hilo": "Faro"}).json()
        self.assertEqual([b["id"] for b in d["borradores"]][:1], [dos], "mandado, deja la lista como antes")
        self.assertEqual(self.web.delete("/hilos/borradores", params={"hilo": "Faro", "id": dos}).status_code, 200)
        self.assertEqual(self.web.delete("/hilos/borradores", params={"hilo": "Faro", "id": dos}).status_code, 404)
        self.assertEqual(self.est.notas("Faro")[0]["autor"], "persona")

    def _por_el_bus(self, *, viejo=False):
        """Lo que pide la página de aquí a «servidor»: su nodo contesta (aquí, el mismo estado). Con `viejo`, allá corre un
        telar de antes de las notas, que no conoce el verbo `hilo-notas`."""
        from telar import bus as mod_bus
        from telar.servicios import borradores as sb
        from telar.servicios import notas_hilo as sn

        pedidos = []

        def pedir(config, maquina, verbo, datos, espera=30):
            pedidos.append((maquina, verbo, datos.get("accion")))
            datos = json.loads(json.dumps(datos))
            ctx = SimpleNamespace(config=self.config)
            if verbo == "hilo-notas":
                return {"ok": False, "sin_servicio": True, "error": "nadie atiende"} if viejo else sn.para_otra(ctx, datos)
            if verbo == "borradores":
                return sb.para_otra(ctx, datos)
            raise AssertionError(verbo)

        return pedidos, mock.patch.multiple(mod_bus, hay_bus=mock.Mock(return_value=True),
                                            maquina=mock.Mock(return_value="laptop"), pedir=mock.Mock(side_effect=pedir))

    def test_de_otra_maquina_por_el_bus(self):
        pedidos, parche = self._por_el_bus()
        with parche:
            n = self.web.post("/hilos/notas", json={"hilo": "Faro", "texto": "allá", "maquina": "servidor",
                                                    "autor": "hilo:Molino"}).json()
            self.assertEqual(n["autor"], "hilo:Molino")
            d = self.web.get("/hilos/notas", params={"hilo": "Faro", "maquina": "servidor"}).json()
            self.assertEqual((d["maquina"], [x["id"] for x in d["notas"]]), ("servidor", [n["id"]]))
            self.assertEqual(self.web.post("/hilos/notas/vistas", json={"hilo": "Faro", "maquina": "servidor"}).json()["vistas"], 1)
            self.est.anotar_atencion("Faro", Atencion.TRABAJANDO)
            r = self.web.post("/hilos/notas/mandar", json={"hilo": "Faro", "id": n["id"], "maquina": "servidor"})
            self.assertEqual((r.status_code, r.json()["ocupado"]), (409, "trabajando"), "el 409 de allá llega con su porqué")
            self.est.anotar_atencion("Faro", Atencion.TERMINO)
            r = self.web.post("/hilos/notas/mandar", json={"hilo": "Faro", "id": n["id"], "maquina": "servidor", "enviar": True})
            self.assertEqual((r.json()["como"], r.json()["maquina"]), ("enviado", "servidor"))
        self.assertEqual({p[:2] for p in pedidos}, {("servidor", "hilo-notas")})
        self.assertEqual([p[2] for p in pedidos], ["crear", "ver", "vistas", "mandar", "mandar"])

    def test_a_una_maquina_con_un_telar_de_antes_se_le_pide_con_el_verbo_viejo(self):
        pedidos, parche = self._por_el_bus(viejo=True)
        with parche:
            n = self.web.post("/hilos/notas", json={"hilo": "Faro", "texto": "allá", "maquina": "servidor"}).json()
            self.assertEqual(n["autor"], "persona")
            r = self.web.patch("/hilos/notas", json={"hilo": "Faro", "id": n["id"], "texto": "allá, mejor",
                                                     "maquina": "servidor"})
            self.assertEqual(r.json()["texto"], "allá, mejor")
            d = self.web.get("/hilos/notas", params={"hilo": "Faro", "maquina": "servidor"}).json()
            self.assertEqual([x["texto"] for x in d["notas"]], ["allá, mejor"])
            self.assertEqual(self.web.post("/hilos/notas/vistas", json={"hilo": "Faro", "maquina": "servidor"}).json()["vistas"], 0)
        viejos = [p[2] for p in pedidos if p[1] == "borradores"]
        self.assertEqual(viejos, ["guardar", "guardar", "ver"], "vistas no se le pide: allá no hay nuevas")


# ── la CLI ────────────────────────────────────────────────────────────────────

class LaCli(ConEstado):
    def correr(self, orden, *argv, hilo="", entrada=None):
        from telar.ordenes import _comun
        from telar.ordenes import nota, notas

        modulo = {"nota": nota, "notas": notas}[orden]
        entorno = {k: v for k, v in os.environ.items() if k != "TELAR_HILO"}
        if hilo:
            entorno["TELAR_HILO"] = hilo
        salida = io.StringIO()
        with redirect_stdout(salida), mock.patch.object(_comun, "tejer", lambda *a, **k: self.telar()), \
                mock.patch.dict(os.environ, entorno, clear=True), \
                mock.patch("sys.stdin", io.StringIO(entrada or "")):
            codigo = modulo.main(list(argv), SimpleNamespace(config=self.config))
        return codigo, salida.getvalue()

    def test_un_hilo_deja_una_nota_en_el_suyo_firmada_por_el(self):
        from telar import agentes

        with mock.patch.object(agentes, "del_hilo", return_value=None):
            codigo, texto = self.correr("nota", "decidimos", "dejarlo", "para el lunes", hilo="Faro")
        self.assertEqual(codigo, 0, texto)
        self.assertIn("anotada", texto)
        n = self.est.notas("Faro")[0]
        self.assertEqual((n["texto"], n["autor"], n["nueva"]), ("decidimos dejarlo para el lunes", "hilo:Faro", True))

    def test_un_agente_en_otro_hilo_por_la_entrada_y_con_json(self):
        from telar import agentes

        with mock.patch.object(agentes, "del_hilo", return_value=SimpleNamespace(clave="asistente")):
            codigo, texto = self.correr("nota", "-", "--hilo", "Molino", "--json", hilo="Faro",
                                        entrada="un dato\ncon dos líneas\n")
        self.assertEqual(codigo, 0, texto)
        d = json.loads(texto)
        self.assertEqual((d["texto"], d["autor"]), ("un dato\ncon dos líneas", "agente:asistente"))
        self.assertEqual(self.ids("Molino"), [d["id"]])

    def test_fuera_de_un_hilo_es_de_la_persona_y_sin_hilo_se_queja(self):
        self.assertNotEqual(self.correr("nota", "x")[0], 0)
        self.assertEqual(self.correr("nota", "x", "--hilo", "Faro")[0], 0)
        self.assertEqual(self.est.notas("Faro")[0]["autor"], "persona")
        self.assertEqual(self.correr("nota", "y", "--hilo", "Faro", "--de", "hilo:Molino")[0], 0)
        self.assertEqual(self.est.notas("Faro")[1]["autor"], "hilo:Molino")
        self.assertNotEqual(self.correr("nota", "z", "--hilo", "Faro", "--de", "cualquiera")[0], 0)
        self.assertNotEqual(self.correr("nota", "--hilo", "Faro")[0], 0, "sin texto")
        self.assertNotEqual(self.correr("nota", "z", "--hilo", "Nadie")[0], 0, "un hilo que no se conoce")

    def test_listar_editar_mandar_y_borrar_por_su_numero(self):
        self.correr("nota", "la primera", "--hilo", "Faro")
        self.correr("nota", "la segunda, con\nvarias líneas", "--hilo", "Faro", "--de", "agente:asistente")
        codigo, texto = self.correr("notas", "Faro")
        self.assertEqual(codigo, 0)
        self.assertIn("2 notas", texto)
        self.assertIn("la segunda, con varias líneas", texto)
        self.assertIn("agente:asistente", texto)
        d = json.loads(self.correr("notas", "--json", hilo="Faro")[1])
        self.assertEqual([n["texto"] for n in d["notas"]], ["la primera", "la segunda, con\nvarias líneas"])
        self.assertEqual(self.correr("nota", "--editar", "1", "la primera, corregida", hilo="Faro")[0], 0)
        self.assertEqual(self.est.notas("Faro")[0]["texto"], "la primera, corregida")
        self.assertEqual(self.correr("nota", "--mandar", "2", "--enviar", hilo="Faro")[0], 0)
        self.assertEqual(self.mux.escritos, [("@1", "la segunda, con\nvarias líneas", True, False)])
        codigo, texto = self.correr("notas", hilo="Faro")
        self.assertIn("1 nota", texto)
        self.assertIn("1 mandada", texto)
        self.assertIn("la segunda", self.correr("notas", "--todas", hilo="Faro")[1])
        self.assertEqual(self.correr("nota", "--borrar", d["notas"][0]["id"], hilo="Faro")[0], 0)
        self.assertEqual(self.ids(), [])
        self.assertNotEqual(self.correr("nota", "--borrar", "1", hilo="Faro")[0], 0)

    def test_ocupado_dice_que_puede_esperar(self):
        self.est.anotar_atencion("Faro", Atencion.TRABAJANDO)
        self.correr("nota", "luego", hilo="Faro")
        with mock.patch("sys.stderr", new_callable=io.StringIO) as err:
            self.assertNotEqual(self.correr("nota", "--mandar", "1", hilo="Faro")[0], 0)
        self.assertIn("--esperar", err.getvalue())
        codigo, texto = self.correr("nota", "--mandar", "1", "--esperar", hilo="Faro")
        self.assertEqual(codigo, 0)
        self.assertIn("termine el turno", texto)

    def test_la_de_antes_sigue(self):
        """`telar hilo borradores`: las que no se mandaron, con su forma de antes."""
        from telar.ordenes import _comun
        from telar.ordenes import hilo as orden

        def correr(*argv):
            salida = io.StringIO()
            with redirect_stdout(salida), mock.patch.object(_comun, "tejer", lambda *a, **k: self.telar()):
                codigo = orden.main(["borradores", *argv], SimpleNamespace(config=self.config))
            return codigo, salida.getvalue()

        self.assertEqual(correr("Faro", "--agregar", "el primero")[0], 0)
        correr("Faro", "--agregar", "el segundo")
        codigo, texto = correr("Faro")
        self.assertEqual(codigo, 0)
        self.assertIn("2 borradores", texto)
        d = json.loads(correr("--hilo", "Faro", "--json")[1])
        self.assertEqual([b["texto"] for b in d["borradores"]], ["el primero", "el segundo"])
        self.assertEqual(correr("Faro", "--mandar", "2", "--enviar")[0], 0)
        self.assertEqual(self.mux.escritos, [("@1", "el segundo", True, False)])
        self.assertEqual(correr("Faro", "--borrar", d["borradores"][0]["id"])[0], 0)
        self.assertEqual(json.loads(correr("Faro", "--json")[1])["borradores"], [])
        self.assertEqual(self.est.cuentas_notas(), {}, "la mandada no cuenta")


# ── la mudanza ────────────────────────────────────────────────────────────────

class LaMudanza(ConEstado):
    def test_viajan_con_el_hilo_su_autor_su_espera_y_las_mandadas(self):
        from telar import mudanza

        a = self.est.crear_nota("Faro", "uno")
        b = self.est.crear_nota("Faro", "dos", "agente:asistente")
        m = self.est.crear_nota("Faro", "ya mandada")
        self.est.marcar_mandada("Faro", m["id"], "enviado", antes=None)
        self.est.esperar_nota("Faro", a["id"], "enviar")
        registro = json.loads(json.dumps(mudanza.registro_de(self.est, "Faro")))
        self.assertEqual([x["id"] for x in registro["borradores"]], [a["id"], b["id"]], "un telar de antes: sin las mandadas")
        alla = mod_estado.Estado(self.tmp / "alla")
        self.assertEqual(mudanza.aplicar_registro(alla, "Faro", registro), [])
        self.assertEqual(alla.notas("Faro"), self.est.notas("Faro"))
        self.assertEqual((alla.notas("Faro")[0]["al_terminar"], alla.notas("Faro")[1]["autor"]), ("enviar", "agente:asistente"))

    def test_de_un_telar_de_antes_llegan_sus_borradores_como_notas_de_la_persona(self):
        from telar import mudanza

        mudanza.aplicar_registro(self.est, "Faro", {"padre": "", "borradores": [
            {"id": "b1", "texto": "de allá", "creado": "2026-11-20T10:00:00", "cambiado": "2026-11-21T10:00:00",
             "al_terminar": "escribir"}]})
        n = self.est.notas("Faro")[0]
        self.assertEqual((n["texto"], n["autor"], n["editado"], n["al_terminar"]),
                         ("de allá", "persona", "2026-11-21T10:00:00", "escribir"))

    def test_de_un_telar_que_no_las_manda_quedan_las_de_aqui(self):
        from telar import mudanza

        self.est.crear_nota("Faro", "de aquí")
        mudanza.aplicar_registro(self.est, "Faro", {"padre": "", "etiquetas": []})
        self.assertEqual(len(self.est.notas("Faro")), 1)


if __name__ == "__main__":
    unittest.main()
