"""Lo hecho (telar.hecho, `telar hecho`): una cosa suelta de cualquier agente en el registro de las pasadas, lo visto por
mundo con las dos mezcladas, pedir que se deshaga a quien la hizo, y el registro de antes, que se lee igual."""

from __future__ import annotations

import io
import json
import os
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import HAY_FASTAPI, Prueba  # noqa: E402  (pone src/ en el camino)

from telar import bus as mod_bus
from telar import config as mod_config
from telar import hecho, pasadas
from telar.servicios import ErrorDeServicio

HOY = "2026-11-18"


def pasada(id_=f"{HOY}T13:00", **cambios) -> dict:
    """Una pasada de pulso, de las de siempre: una tarea nueva de trabajo y una personal."""
    p = {"id": id_, "termino": id_[:11] + "13:12", "modo": "dia", "resumen": "2 nuevas", "fuentes": [],
         "tareas": {"nuevas": [{"id": "", "linea": "la del taller", "por": "correo de Ana", "mundo": "trabajo"},
                               {"id": "", "linea": "la del riego", "por": "correo del vivero", "mundo": "personal"}],
                    "avanzadas": [], "cerradas": []}, "borradores": []}
    p.update(cambios)
    return p


class ConRegistro(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.carpeta = Path(self.tmp.name) / "pulso"
        self.cfg = mod_config.Config(
            raiz=Path(self.tmp.name), estado=Path(self.tmp.name) / "estado",
            resultados=(mod_config.Resultado(clave="plan", carpeta="/p"),
                        mod_config.Resultado(clave="pulso", carpeta=str(self.carpeta), pasadas="pulso")),
            mundos=(mod_config.Mundo(nombre="trabajo", rutas=("empresa",)), mod_config.Mundo(nombre="personal", rutas=("casa",))))
        self.ctx = SimpleNamespace(config=self.cfg)
        p = mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"})
        p.start()
        self.addCleanup(p.stop)
        os.environ.pop("CLAUDECODE", None)

    def a_las(self, hora: str, dia: str = HOY):
        """El reloj del registro, a esa hora."""
        return mock.patch.object(pasadas, "_ahora", lambda: datetime.fromisoformat(f"{dia}T{hora}"))

    def suelta(self, hora: str, linea="algo", mundo="trabajo", dia=HOY, **mas) -> str:
        with self.a_las(hora, dia):
            r = hecho.anotar(self.ctx, linea, **{"sobre": "tarea:T84", "por": "correo de Ana", "mundo": mundo, **mas})
        return r["agregadas"][0]

    def pasa(self, llega: str, p: dict, dia=HOY):
        with self.a_las(llega, dia):
            r = pasadas.agregar_local(self.cfg, "pulso", [p])
        self.assertTrue(r["ok"], r)

    def sin_ver(self) -> list[str]:
        r = pasadas.sin_ver_local(self.cfg, "pulso")
        self.assertTrue(r["ok"], r)
        return [p["id"][11:] for p in r["pasadas"]]


class UnaCosaSuelta(ConRegistro):
    def test_queda_en_el_mismo_registro_con_quien_la_hizo_y_como_se_deshace(self):
        id_ = self.suelta("13:05:12.345", "Pasé la entrega\n al viernes", fuente="correo", enlace="https://x.ejemplo/1", deshacer="volver al 14")
        self.assertEqual(id_, f"{HOY}T13:05:12.345")
        dia = json.loads((self.carpeta / f"{HOY}.json").read_text())
        self.assertEqual(dia["pasadas"], [{"id": id_, "modo": "suelto", "quien": "hilo:Faro", "hechos": [
            {"id": "tarea:T84", "linea": "Pasé la entrega al viernes", "por": "correo de Ana", "fuente": "correo",
             "enlace": "https://x.ejemplo/1", "mundo": "trabajo", "deshacer": "volver al 14"}]}])
        r = pasadas.sin_ver_local(self.cfg, "pulso")
        self.assertEqual((r["total"], r["con_cambios"], r["por_mundo"]), (1, 1, {"trabajo": 1, "personal": 0}))
        self.assertEqual(r["pasadas"][0]["hechos"][0]["cosa"], "hechos[0]")

    def test_dos_en_la_misma_milesima_y_una_pasada_del_mismo_minuto_no_chocan(self):
        a, b = self.suelta("13:00:00.000"), self.suelta("13:00:00.000")
        self.assertEqual([a[11:], b[11:]], ["13:00:00.000", "13:00:00.001"])
        self.pasa("13:12:00", pasada())
        self.assertEqual(self.sin_ver(), ["13:00", "13:00:00.001", "13:00:00.000"], "la última que llegó, arriba")

    def test_lo_que_falta_se_dice_y_no_se_escribe(self):
        for mas, dice in (({"sobre": "la entrega"}, "--sobre es una dirección"), ({"por": " "}, "¿qué lo causó?"),
                          ({"linea": ""}, "¿qué hiciste?"), ({"linea": "x" * 241}, "en una línea de hasta 240"),
                          ({"mundo": "ocio"}, "no hay un mundo «ocio»"), ({"de": "hilo:Otro"}, "lo firma quien lo corre, hilo:Faro")):
            with self.assertRaises(ErrorDeServicio) as e:
                self.suelta("13:00:00", **mas)
            self.assertIn(dice, str(e.exception))
            self.assertEqual(e.exception.codigo, 422)
        self.assertFalse(self.carpeta.exists())
        # lo que un id no puede llevar tal cual, escapado
        self.assertEqual(hecho.direccion("archivo:laptop:notas de hoy.md"), "archivo:laptop:notas%20de%20hoy.md")

    def test_quien_firma_fuera_de_un_hilo(self):
        os.environ.pop("TELAR_HILO")
        self.assertEqual(hecho.quien_es(self.cfg), "persona")
        self.assertEqual(hecho.quien_es(self.cfg, "periodico:respaldo"), "periodico:respaldo")
        with self.assertRaises(ErrorDeServicio):
            hecho.quien_es(self.cfg, "alguien")
        with mock.patch.dict(os.environ, {"CLAUDECODE": "1"}), self.assertRaises(ErrorDeServicio) as e:
            hecho.quien_es(self.cfg)
        self.assertIn("¿quién lo hizo?", str(e.exception))
        # un agente sin hilo no firma como otro: «deshazlo» le llevaría a ese lo que escribió este
        with mock.patch.dict(os.environ, {"CLAUDECODE": "1"}):
            self.assertEqual(hecho.quien_es(self.cfg, "periodico:respaldo"), "periodico:respaldo")
            for otro in ("hilo:Faro", "agente:secretaria", "persona"):
                with self.assertRaises(ErrorDeServicio):
                    hecho.quien_es(self.cfg, otro)

    def test_anotar_no_pide_permiso(self):
        from telar.agente.claude_code import PERMISOS

        self.assertIn("Bash(telar hecho:*)", PERMISOS)

    def test_el_mundo_sale_de_lo_que_se_toco(self):
        with self.a_las("13:00:00"):
            r = hecho.anotar(self.ctx, "moví la carpeta", sobre="proyecto:casa/jardin", por="estaba mal puesta")
        self.assertEqual(r["hecho"]["hechos"][0]["mundo"], "personal")

    def test_sin_un_registro_se_dice(self):
        ctx = SimpleNamespace(config=mod_config.Config(raiz=Path(self.tmp.name), estado=Path(self.tmp.name) / "e"))
        with self.assertRaises(ErrorDeServicio) as e:
            hecho.anotar(ctx, "x", sobre="tarea:T84", por="y")
        self.assertIn('pasadas = "pulso"', str(e.exception))

    def test_si_la_maquina_del_registro_no_responde_no_quedo_anotado(self):
        with mock.patch.object(pasadas, "agregar", return_value={"ok": False, "error": "servidor no respondió"}), \
                self.assertRaises(ErrorDeServicio) as e:
            hecho.anotar(self.ctx, "x", sobre="tarea:T84", por="y")
        self.assertEqual((str(e.exception), e.exception.codigo), ("no quedó anotado: servidor no respondió", 502))


class UnaPasadaEntera(ConRegistro):
    def test_entra_como_siempre_tal_cual(self):
        self.pasa("13:12:03", pasada())
        dia = json.loads((self.carpeta / f"{HOY}.json").read_text())
        self.assertEqual(dia["pasadas"], [pasada()])
        self.assertEqual(dia["llegadas"], {f"{HOY}T13:00": f"{HOY}T13:12:03.000001"})

    def test_puede_decir_quien_la_corrio_y_otras_cosas_hechas(self):
        p = pasada(quien="agente:secretaria", hechos=[{"id": "evento:x", "linea": "moví el comité", "por": "correo de Ana", "deshacer": "a las 10"}])
        self.assertEqual(pasadas.validar("pulso", p), [])
        self.assertTrue(pasadas.hay_cambios({"id": "x", "hechos": p["hechos"]}))
        self.assertEqual(pasadas.validar("pulso", pasada(quien="", hechos=[{"id": "x", "linea": "a\nb", "por": ""}])),
                         ["quien: está vacío", "hechos[0].linea: una sola línea de hasta 240 caracteres; llegó una de 3", "hechos[0].por: está vacío"])

    def test_suelta_pide_quien_y_algo_hecho_y_una_de_siempre_sin_lo_suyo_sigue_fallando(self):
        self.assertEqual(pasadas.validar("pulso", {"modo": "suelto", "hechos": []}),
                         ["quien: falta", "hechos: está vacía: una cosa suelta dice qué se hizo"])
        self.assertIn("fuentes: falta (una lista, aunque esté vacía)", pasadas.validar("pulso", {"id": f"{HOY}T13:00", "modo": "dia"}))
        self.assertEqual(pasadas.validar("pulso", {**pasada(), "id": None})[0][:3], "id:")


class LoVistoConLasDosMezcladas(ConRegistro):
    def test_ver_una_suelta_no_da_por_vista_la_pasada_que_llego_despues(self):
        suelta = self.suelta("13:05:00")
        pasadas.marcar_visto_local(self.cfg, "pulso", suelta)
        self.assertEqual(self.sin_ver(), [])
        # la de las 13:00 terminó 13:12: su id es más viejo que lo visto, y nadie la ha visto
        self.pasa("13:12:00", pasada())
        self.assertEqual(self.sin_ver(), ["13:00"])
        otra = self.suelta("13:20:00")
        self.assertEqual(self.sin_ver(), [otra[11:], "13:00"])
        # vista la pasada, la suelta que llegó después sigue; y marcar la suelta de antes no retrocede
        pasadas.marcar_visto_local(self.cfg, "pulso", f"{HOY}T13:00")
        self.assertEqual(self.sin_ver(), [otra[11:]])
        self.assertFalse(pasadas.marcar_visto_local(self.cfg, "pulso", suelta)["movio"])
        # sin id: hasta la última que llegó
        self.assertEqual(pasadas.marcar_visto_local(self.cfg, "pulso")["visto"]["id"], otra)
        self.assertEqual(self.sin_ver(), [])

    def test_por_mundo(self):
        a = self.suelta("13:05:00", mundo="personal")
        self.pasa("13:12:00", pasada())
        b = self.suelta("13:20:00", mundo="trabajo")
        r = pasadas.sin_ver_local(self.cfg, "pulso")
        self.assertEqual({p["id"][11:]: p["sin_ver_en"] for p in r["pasadas"]},
                         {b[11:]: ["trabajo"], "13:00": ["trabajo", "personal"], a[11:]: ["personal"]})
        self.assertEqual((r["con_cambios"], r["por_mundo"]), (3, {"trabajo": 2, "personal": 2}))
        v = pasadas.marcar_visto_local(self.cfg, "pulso", b, "trabajo")
        self.assertEqual((v["movio"], v["vistos"]["trabajo"]["id"]), (True, b))
        r = pasadas.sin_ver_local(self.cfg, "pulso")
        self.assertEqual({p["id"][11:]: p["sin_ver_en"] for p in r["pasadas"]}, {"13:00": ["personal"], a[11:]: ["personal"]})
        self.assertEqual([x["linea"] for x in pasadas.para_mundo(r["pasadas"][0], "personal")["tareas"]["nuevas"]], ["la del riego"])
        pasadas.marcar_visto_local(self.cfg, "pulso", f"{HOY}T13:00", "personal")
        self.assertEqual(self.sin_ver(), [])

    def test_la_de_anoche_que_termina_pasada_la_medianoche(self):
        manana = "2026-11-19"
        suelta = self.suelta("00:05:00", dia=manana)
        pasadas.marcar_visto_local(self.cfg, "pulso", suelta)
        self.pasa("00:12:00", pasada(f"{HOY}T23:30"), dia=manana)
        self.assertEqual(self.sin_ver(), ["23:30"], "es del día anterior, y llegó después")
        self.assertEqual(pasadas.marcar_visto_local(self.cfg, "pulso")["visto"]["id"], f"{HOY}T23:30")
        self.assertEqual(self.sin_ver(), [])

    def test_lo_visto_en_disco_queda_con_la_forma_de_siempre(self):
        self.pasa("13:12:00", pasada())
        pasadas.marcar_visto_local(self.cfg, "pulso", "", "trabajo")
        d = json.loads((self.carpeta / pasadas.VISTO).read_text())
        self.assertEqual({k: sorted(v) for k, v in d["mundos"].items()}, {"trabajo": ["cuando", "dia", "id"], "": ["cuando", "dia", "id"]})


class ElRegistroDeAntes(ConRegistro):
    def test_se_lee_igual_y_se_le_agrega(self):
        """Un día y un visto.json escritos por un telar de antes: sin `llegadas`, cada pasada vale por su id."""
        self.carpeta.mkdir()
        f = self.carpeta / f"{HOY}.json"
        f.write_text(json.dumps({"pasadas": [pasada(f"{HOY}T11:00"), pasada(f"{HOY}T12:00"), pasada()]}))
        (self.carpeta / pasadas.VISTO).write_text(json.dumps({"id": f"{HOY}T12:00", "dia": HOY, "cuando": "x"}))
        self.assertEqual(self.sin_ver(), ["13:00"])
        r = pasadas.del_dia_local(self.cfg, "pulso", HOY)
        self.assertEqual([(p["id"][11:], bool(p["sin_ver_en"])) for p in r["pasadas"]], [("13:00", True), ("12:00", False), ("11:00", False)])
        nueva = self.suelta("13:30:00")
        self.assertEqual(self.sin_ver(), [nueva[11:], "13:00"])
        self.assertEqual(json.loads(f.read_text())["pasadas"][:3], [pasada(f"{HOY}T11:00"), pasada(f"{HOY}T12:00"), pasada()])

    def test_una_vieja_que_se_repone_vale_por_su_id(self):
        self.suelta("13:00:00")
        pasadas.marcar_visto_local(self.cfg, "pulso")
        self.pasa("13:30:00", pasada("2026-11-16T09:00"))
        self.assertEqual(self.sin_ver(), [])


class Deshazlo(ConRegistro):
    def setUp(self):
        super().setUp()
        self.id = self.suelta("13:05:00", "Pasé la entrega al viernes", deshacer="volver la fecha al miércoles 14")
        self.enviados = []
        for quien, valor in (("persona", "ana"), ("maquina", "laptop")):
            p = mock.patch.object(mod_bus, quien, lambda config, v=valor: v)
            p.start()
            self.addCleanup(p.stop)

    def mandar(self, falla=None):
        def enviar(ctx, para, texto, **k):
            self.enviados.append((para, texto, k))
            if falla:
                raise falla
            return {"id": "m1", "para": "Faro"}
        return mock.patch("telar.ordenes.mensaje.enviar", enviar)

    def test_le_llega_a_quien_lo_hizo_como_un_pedido_de_la_persona(self):
        with self.mandar():
            r = hecho.deshacer(self.ctx, "pulso", self.id, "hechos[0]")
        self.assertEqual((r["quien"], r["id"]), ("hilo:Faro", "m1"))
        (para, texto, k), = self.enviados
        self.assertEqual((para, k["tipo"], k["de"]), ("hilo:Faro", "persona", "ana@laptop"))
        self.assertIn("«Pasé la entrega al viernes» (`tarea:T84`)", texto)
        self.assertIn("volver la fecha al miércoles 14", texto)

    def test_si_ese_hilo_ya_no_existe_se_dice_con_como_se_deshace(self):
        from telar.ordenes.mensaje import NadieLee

        with self.mandar(NadieLee("«Faro» no es un hilo")), self.assertRaises(ErrorDeServicio) as e:
            hecho.deshacer(self.ctx, "pulso", self.id, "hechos[0]")
        self.assertEqual(e.exception.codigo, 404)
        self.assertEqual(str(e.exception), "el hilo «Faro» ya no existe: no hay a quién pedírselo. Se deshace así: volver la fecha al miércoles 14")

    def test_lo_que_no_se_puede_pedir_se_dice_y_no_se_manda_nada(self):
        sin = self.suelta("13:06:00")
        os.environ.pop("TELAR_HILO")
        solo = self.suelta("13:07:00", de="periodico:respaldo", deshacer="restaurar")
        self.pasa("13:12:00", pasada())
        for id_, cosa, codigo, dice in ((sin, "hechos[0]", 409, "no dice cómo"), (solo, "hechos[0]", 409, "lo hizo periodico:respaldo"),
                                        (self.id, "hechos[1]", 404, "no está"), (f"{HOY}T09:00", "hechos[0]", 404, "no está"),
                                        (f"{HOY}T13:00", "tareas.nuevas[0]", 409, "no dice cómo"), ("ayer", "", 422, "no es el id")):
            with self.mandar(), self.assertRaises(ErrorDeServicio) as e:
                hecho.deshacer(self.ctx, "pulso", id_, cosa)
            self.assertEqual(e.exception.codigo, codigo, (id_, cosa))
            self.assertIn(dice, str(e.exception))
        self.assertEqual(self.enviados, [])

    def test_algo_de_una_pasada_entera_a_quien_la_corrio(self):
        p = pasada(quien="agente:secretaria")
        p["tareas"]["nuevas"][0]["deshacer"] = "descartar la tarea"
        self.pasa("13:12:00", p)
        with self.mandar():
            hecho.deshacer(self.ctx, "pulso", f"{HOY}T13:00", "tareas.nuevas[0]")
        self.assertEqual(self.enviados[0][0], "secretaria")

    def test_el_feedback_queda_en_los_criterios_y_le_llega_a_quien_lo_hizo(self):
        (Path(self.tmp.name) / ".telar").mkdir()
        (Path(self.tmp.name) / ".telar" / "preguntas.yaml").write_text("criterios: docs/criterios.md\n")
        with mock.patch("telar.servicios.tipos.aplicar") as aplicar, mock.patch("telar.decisiones.acciones.avisar", return_value={"ok": True}) as avisar:
            r = hecho.feedback(self.ctx, "pulso", self.id, "hechos[0]", juicio="debiste-preguntar", texto="era de Ana")
        self.assertEqual((r["feedback"], r["historia"], r["aviso"]), ("debiste preguntármelo: era de Ana", True, True))
        self.assertEqual(aplicar.call_args.args[1:3], ("T84", "feedback"))
        self.assertEqual((avisar.call_args.args[1], avisar.call_args.kwargs), ("hilo:Faro", {"modo": "aviso"}))
        self.assertIn("«Pasé la entrega al viernes» (`tarea:T84`) · hilo:Faro · debiste preguntármelo: era de Ana",
                      (Path(self.tmp.name) / "docs" / "criterios.md").read_text())

    def test_el_feedback_en_la_historia_de_la_tarea_de_verdad_y_sin_documento_de_criterios(self):
        import dataclasses

        tareas = Path(self.tmp.name) / "tareas"
        tareas.mkdir()
        (tareas / "T84.md").write_text("---\nid: T84\nestado: abierta\ncreada: 2026-11-01\n---\n\n# La entrega\n\n## Historia\n- 2026-11-01 [creada] a mano\n")
        self.ctx.config = dataclasses.replace(self.cfg, tipos=(mod_config.Tipo(clave="tarea", carpeta=str(tareas)),))
        with mock.patch("telar.servicios.tipos.subir"), mock.patch("telar.decisiones.acciones.avisar", return_value={"ok": True}):
            r = hecho.feedback(self.ctx, "pulso", self.id, "hechos[0]", juicio="no-hacia-falta")
        historia = (tareas / "T84.md").read_text().split("## Historia\n")[1].strip().split("\n")
        self.assertEqual(len(historia), 2)
        self.assertRegex(historia[1], r"\[feedback\] de lo hecho, «Pasé la entrega al viernes» \(`tarea:T84`\): no hacía falta que lo supiera$")
        # la raíz no declara el documento: no se inventa uno, y se dice
        self.assertEqual((r["criterios"], r["historia"], r["aviso"]), ("", True, True))
        self.assertIn("la raíz no lo declara", r["nota"])

    def test_un_feedback_que_no_queda_en_ninguna_parte_se_dice(self):
        with mock.patch("telar.servicios.tipos.aplicar", side_effect=ErrorDeServicio("no está", 404)), \
                mock.patch("telar.decisiones.acciones.avisar", return_value={"ok": False}), self.assertRaises(ErrorDeServicio) as e:
            hecho.feedback(self.ctx, "pulso", self.id, "hechos[0]", juicio="debiste-preguntar")
        self.assertEqual(e.exception.codigo, 409)
        self.assertIn("no quedó anotado", str(e.exception))

    def test_un_feedback_que_no_es(self):
        with self.assertRaises(ErrorDeServicio) as e:
            hecho.feedback(self.ctx, "pulso", self.id, "hechos[0]", juicio="bien")
        self.assertEqual(e.exception.codigo, 422)
        with mock.patch.object(hecho, "_guardar_feedback", side_effect=lambda ctx, **k: k):
            r = hecho.feedback(self.ctx, "pulso", self.id, "hechos[0]", juicio="debiste-preguntar", texto=" era de Ana ")
        self.assertEqual(r, {"sobre": "tarea:T84", "que": "«Pasé la entrega al viernes» (`tarea:T84`)", "quien": "hilo:Faro",
                             "juicio": "debiste-preguntar", "texto": "era de Ana"})


class LaOrden(ConRegistro):
    def correr(self, *argv) -> tuple[int, str, str]:
        from telar.ordenes import hecho as orden

        salida, errores = io.StringIO(), io.StringIO()
        with self.a_las("13:05:00"), redirect_stdout(salida), redirect_stderr(errores):
            codigo = orden.main(list(argv), self.ctx)
        return codigo, salida.getvalue(), errores.getvalue()

    def test_anota_y_dice_que_quedo(self):
        codigo, salida, _ = self.correr("Pasé la entrega", "--sobre", "tarea:T84", "--por", "correo de Ana", "--deshacer", "al 14")
        self.assertEqual((codigo, salida), (0, f"anotado en lo hecho ({HOY}T13:05:00.000), de hilo:Faro\n"))
        codigo, salida, _ = self.correr("otra", "--sobre", "tarea:T84", "--por", "x", "--json")
        r = json.loads(salida)
        self.assertEqual((codigo, r["ok"], r["quien"], r["hecho"]["hechos"][0]["linea"]), (0, True, "hilo:Faro", "otra"))
        self.assertIn("sin --deshacer", self.correr("y otra", "--sobre", "tarea:T84", "--por", "x")[1])
        codigo, _, errores = self.correr("sin nada")
        self.assertEqual(codigo, 2)
        self.assertIn("¿qué lo causó?", errores)
        # la lista de siempre la nombra con quien la hizo
        from telar.ordenes import vista

        s = io.StringIO()
        with redirect_stdout(s):
            vista.main(["pulso", "--sin-ver"], self.ctx)
        self.assertIn("hilo:Faro: Pasé la entrega", s.getvalue())

    def test_a_los_agentes_se_les_dice_solo_si_hay_registro(self):
        from telar.ordenes import agente

        self.assertIn("`telar hecho ", agente._linea_hecho(self.cfg))
        self.assertIn(pasadas.CRITERIO, agente._linea_hecho(self.cfg))
        self.assertEqual(agente._linea_hecho(mod_config.Config(raiz=Path(self.tmp.name), estado=Path(self.tmp.name) / "e")), "")


@unittest.skipUnless(HAY_FASTAPI, "sin fastapi")
class LaApi(ConRegistro):
    def setUp(self):
        super().setUp()
        from fastapi.testclient import TestClient

        from telar import api

        p = mock.patch.object(api, "_refrescar", mock.AsyncMock())
        p.start()
        self.addCleanup(p.stop)
        api.app.dependency_overrides[api.contexto] = lambda: self.ctx
        self.addCleanup(api.app.dependency_overrides.clear)
        self.c = TestClient(api.app)

    def test_lo_hecho_deshazlo_y_el_feedback(self):
        ahora = datetime.now() - timedelta(minutes=1)
        id_ = self.suelta(ahora.isoformat()[11:], dia=ahora.date().isoformat(), deshacer="al 14")
        r = self.c.get("/resultados/pulso/visto").json()
        self.assertEqual((r["total"], r["feedback"], r["pasadas"][0]["quien"]), (1, True, "hilo:Faro"))
        with mock.patch("telar.ordenes.mensaje.enviar", return_value={"id": "m1", "para": "Faro"}):
            d = self.c.post("/resultados/pulso/deshacer", json={"id": id_, "cosa": "hechos[0]"})
        self.assertEqual((d.status_code, d.json()["quien"], d.json()["id"]), (200, "hilo:Faro", "m1"))
        self.assertEqual(self.c.post("/resultados/pulso/deshacer", json={"id": id_, "cosa": "hechos[7]"}).status_code, 404)
        with mock.patch("telar.decisiones.acciones.avisar", return_value={"ok": True}):
            f = self.c.post("/resultados/pulso/feedback", json={"id": id_, "cosa": "hechos[0]", "juicio": "no-hacia-falta"})
        self.assertEqual((f.status_code, f.json()["feedback"]), (200, "no hacía falta que lo supiera"))


if __name__ == "__main__":
    unittest.main()
