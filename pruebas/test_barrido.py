"""El barrido (telar.barrido): cada tarea que tiene un agente, revisada una vez al día con un desenlace. La acción `revisar`, los filtros
de lo que falta, la tanda (cupo, orden y reserva), su commit único y la decisión que cuenta como revisión."""

from __future__ import annotations

import contextlib
import io
import json
import os
import sys
import unittest
from datetime import date, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_tareas_de_carpeta import Dos  # noqa: E402

from telar import barrido, objetos, pedidos  # noqa: E402
from telar.decisiones import acciones, vista  # noqa: E402
from telar.servicios import tipos as st  # noqa: E402
from telar.tipos import tarea as T  # noqa: E402

try:
    from fastapi.testclient import TestClient

    from telar import api
except ImportError:  # sin el extra «serve»
    api = None

RELOJ = lambda: datetime(2026, 12, 29, 10, 30)  # noqa: E731
HOY, AYER = date.today().isoformat(), (date.today() - timedelta(days=1)).isoformat()
MANANA = (date.today() + timedelta(days=1)).isoformat()


def tarea(**k) -> T.Tarea:
    return T.Tarea(**{"id": "T1", "titulo": "Pintar la torre", "historia": [T.Cambio(fecha="2026-12-01", tipo="creada")], **k})


class Revisar(unittest.TestCase):
    """La acción sobre el modelo, sin archivos."""

    def dice(self, **k) -> str:
        t = T.revisar(tarea(), reloj=RELOJ, **k)
        self.assertEqual((t.historia[-1].tipo, t.historia[-1].hora, t.revisada), ("revision", "10:30", "2026-12-29"))
        return t.historia[-1].texto

    def test_los_tres_desenlaces_se_escriben_y_se_leen(self):
        for k, linea in (
                ({"desenlace": "avanzo", "texto": "quedó el borrador · en docs"}, "avanzó · quedó el borrador · en docs"),
                ({"desenlace": "nada", "texto": "esperan la lluvia", "vuelve": "2027-01-05"}, "nada hoy · esperan la lluvia · vuelve 2027-01-05"),
                ({"desenlace": "decision", "decision": "pregunta:casa/color"}, "decisión · pregunta:casa/color")):
            with self.subTest(linea):
                self.assertEqual(self.dice(**k), linea)
                r = T.revisar(tarea(), reloj=RELOJ, **k).ultima_revision
                self.assertEqual(r.cuando, "2026-12-29T10:30")
                self.assertEqual({c: v for c, v in r.model_dump().items() if v and c != "cuando"}, k)

    def test_sin_un_desenlace_valido_no_cuenta(self):
        for k, falta in (({}, "falta el desenlace"), ({"desenlace": "miré"}, "no es un desenlace"), ({"desenlace": "avanzo"}, "falta el texto"),
                         ({"desenlace": "nada", "vuelve": "2027-01-05"}, "falta el texto"), ({"desenlace": "nada", "texto": "x"}, "vuelve"),
                         ({"desenlace": "nada", "texto": "x", "vuelve": "pronto"}, "no lo es"),
                         ({"desenlace": "nada", "texto": "x", "vuelve": "2026-12-29"}, "no es después de hoy"),
                         ({"desenlace": "avanzo", "texto": "x", "vuelve": "2027-01-05"}, "es de «nada»"),
                         ({"desenlace": "decision"}, "falta la decisión"), ({"desenlace": "decision", "decision": "Ana"}, "no lo es")):
            with self.subTest(k), self.assertRaises(T.ErrorDePedido) as e:
                T.revisar(tarea(), reloj=RELOJ, **k)
            self.assertIn(falta, str(e.exception))
        with self.assertRaises(T.ErrorDeAccion):
            T.revisar(tarea(estado="hecha"), "avanzo", "x", reloj=RELOJ)

    def test_una_linea_a_medias_no_es_una_revision(self):
        for texto in ("la miré", "avanzó", "nada hoy · sin fecha", "decisión · Ana", ""):
            self.assertIsNone(tarea(historia=[T.Cambio(fecha="2026-12-29", tipo="revision", texto=texto)]).ultima_revision, texto)
        # la de un cierre confirmado, y un `revisada:` puesto a mano, tampoco
        self.assertIsNone(tarea(revisada="2026-12-29", historia=[T.Cambio(fecha="2026-12-29", tipo="revisada")]).ultima_revision)

    def test_no_confirma_un_cierre_inferido(self):
        """`revisada` tiene la fecha de hoy, y cerrarla hoy por deducción sigue pidiendo que alguien la confirme."""
        t = T.cerrar(T.revisar(tarea(), "avanzo", "x", reloj=RELOJ), "hecha", "inferida: ya no está", reloj=RELOJ)
        self.assertTrue(t.cierre_inferido)
        self.assertFalse(T.confirmar(t, reloj=RELOJ).cierre_inferido)

    def test_la_nota_que_pregunta(self):
        def con(*lineas) -> str:
            return tarea(historia=[T.Cambio(fecha="2026-12-28", tipo=t, texto=x) for t, x in lineas]).pregunta_en_nota

        pide = ("nota", "¿blanco o crema? Falta que elija")
        self.assertEqual(con(pide), pide[1])
        self.assertEqual(con(pide, ("edita", "vence"), ("revision", "avanzó · otra cosa")), pide[1])
        for despues in (("nota", "ya eligió crema"), ("decision", "espera una decisión"), ("respuesta", "crema"), ("pasada", "a la persona")):
            self.assertEqual(con(pide, despues), "", despues)
        self.assertEqual(con(("revision", "avanzó · ¿sigo?")), "avanzó · ¿sigo?")
        self.assertEqual(con(("nota", "sin preguntas")), "")


class Barrido(Dos):
    """Las de Faro en su carpeta y en la única, con el commit de mentira que anota (`subidas`)."""

    def setUp(self):
        super().setUp()
        (self.faro / "tareas" / "far-3f9a.md").unlink()
        (self.casa / "tareas" / "T7.md").unlink()
        self.escribir({"casa/agentes/norte/CLAUDE.md": "# Norte\n"})

    def unica(self, id: str, historia: str = "", **campos) -> None:
        cabeza = {"titulo": f"La {id}", "estado": "activa", "quien_la_tiene": "agente", "cierra_cuando": "está", "dueño": "Faro", "creada": "2026-12-01", **campos}
        self.escribir({f"casa/tareas/{id}.md": "---\n" + "".join(f"{k}: {v}\n" for k, v in cabeza.items() if v) + f"---\n\n## Historia\n- 2026-12-01 [creada] a mano\n{historia}"})

    def de_faro(self, id: str) -> None:
        self.escribir({f"casa/obras/proyectos/faro/tareas/{id}.md": "---\ntitulo: Pintar\nestado: activa\nquien_la_tiene: agente\n"
                       "cierra_cuando: está pintada\ndueno: Faro\nsobre: proyectos/faro\ncreada: 2026-12-01\n---\n"})

    def revisar(self, id: str, **k) -> st.TareaConVersion:
        return st.aplicar(self.ctx, id, "revisar", k or {"desenlace": "avanzo", "texto": "algo"})

    def turnos(self, n: int):
        return mock.patch.object(barrido, "turnos", return_value={"periodico": "barrido-faro", "quedan": n, "proximo": "", "falla": ""})


class Filtros(Barrido):
    def test_las_que_faltan_y_quien_las_tiene(self):
        self.unica("T1")
        self.unica("T2", f"- {AYER} 09:00 [revision] avanzó · algo\n")
        self.unica("T3", f"- {HOY} 00:00 [revision] nada hoy · llueve · vuelve {MANANA}\n")
        self.unica("T4", quien_la_tiene="", cierra_cuando="", dueño="")
        self.unica("T5", quien_la_tiene="", cierra_cuando="", estado="espera", espera="Leo")
        self.unica("T6", quien_la_tiene="", cierra_cuando="", desde=MANANA)
        self.assertEqual(self.ids(quien="agente"), ["T1", "T2", "T3", "T6"])
        self.assertEqual(self.ids(quien="tercero"), ["T5"])
        self.assertEqual(self.ids(quien="agente", sin_revisar="hoy"), ["T1", "T2", "T6"])
        self.assertEqual(self.ids(quien="agente", sin_revisar="72h"), ["T1", "T6"])
        self.assertEqual(self.ids(sin_revisar="hoy", dueno="Leo"), [])
        with self.codigo(422, "hoy, 24h"):
            self.ids(sin_revisar="ayer")
        with self.codigo(422, "quién la tiene"):
            self.ids(quien="Leo")

    def test_por_la_orden_con_su_ultima_revision(self):
        self.unica("T3", f"- {AYER} 09:00 [revision] nada hoy · llueve · vuelve {MANANA}\n", desde=MANANA)
        self.unica("T8", f"- {AYER} 10:00 [nota] ¿Se pinta?\n")
        from telar import cli

        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            self.assertEqual(cli.main(["objeto", "tarea:", "--quien", "agente", "--sin-revisar", "--dueno", "Faro", "--json"]), 0)
        campos = {x["id"]: x["campos"] for x in json.loads(salida.getvalue())["objetos"]}
        # la que espera su día también falta
        self.assertEqual(campos["T3"]["revision"], {"cuando": f"{AYER}T09:00", "desenlace": "nada", "texto": "llueve", "vuelve": MANANA, "decision": ""})
        self.assertNotIn("revision", campos["T8"])
        self.assertEqual(campos["T8"]["pregunta"], "¿Se pinta?")


class Tanda(Barrido):
    def test_el_cupo_reparte_lo_que_falta(self):
        self.assertEqual([barrido.cupo(*x) for x in ((117, 7), (117, 1), (41, 6), (3, 7), (0, 3), (12, 6))], [17, 40, 7, 3, 0, 5])
        # turno a turno, al último están todas
        for total in (1, 41, 117, 160):
            faltan = total
            for quedan in range(7, 0, -1):
                faltan -= barrido.cupo(faltan, quedan)
            self.assertEqual(faltan, 0, total)

    def test_el_orden_y_la_reserva(self):
        self.unica("T1", f"- {AYER} 12:00 [revision] avanzó · algo\n")
        self.unica("T2", f"- {AYER} 09:00 [revision] avanzó · algo\n")
        self.unica("T3")
        self.unica("T4", f"- {AYER} 09:00 [revision] avanzó · algo\n", vence="2026-01-01")
        self.unica("T5", f"- {AYER} 11:00 [revision] avanzó · algo\n", prioridad="1")
        self.unica("T6", "- 2026-12-02 [nota] ¿Blanco o crema?\n", prioridad="3")
        self.unica("T8", f"- {HOY} 00:00 [revision] avanzó · algo\n")
        self.unica("T9", dueño="Norte")
        with self.turnos(0), mock.patch.object(barrido, "MAXIMO", 4), mock.patch.object(barrido, "MINIMO", 1):
            a = barrido.tanda(self.ctx, "Faro")
            b = barrido.tanda(self.ctx, "Faro")
            c = barrido.tanda(self.ctx, "Faro")
        self.assertEqual([f["id"] for f in a["tareas"]], ["T6", "T4", "T5", "T3"])
        self.assertEqual([f["por"] for f in a["tareas"]], ["pregunta", "vencida", "urgente", ""])
        self.assertEqual((a["faltan"], a["quedan"]), (6, 2))
        self.assertIn("no se alcanzan todas", " ".join(a["avisos"]))
        self.assertEqual([f["id"] for f in b["tareas"]], ["T2", "T1"])
        self.assertEqual((c["tanda"], c["tareas"]), ("", []))

    def test_una_tanda_sin_cerrar_vence_y_la_recoge_la_siguiente(self):
        self.unica("T1")
        self.unica("T2")
        with self.turnos(0):
            barrido.tanda(self.ctx, "Faro")
            self.revisar("T1")
            self.assertEqual(self.subidas, [])
            despues = datetime.now() + barrido.VENCE + timedelta(minutes=1)
            with mock.patch.object(st, "revisada", side_effect=lambda t, d: t.id == "T1"):
                r = barrido.tanda_aqui(self.ctx, "Faro", despues)
        self.assertEqual([f["id"] for f in r["tareas"]], ["T2"])
        self.assertIn("venció sin cerrarse", " ".join(r["avisos"]))
        self.assertEqual([Path(a[0]).name for a, _ in self.subidas], ["T1.md"])

    def test_los_turnos_salen_de_su_periodico(self):
        (self.casa.parent / "periodicos.toml").write_text(
            'zona = "UTC"\n[barrido-norte]\ncuando = "10 8,10,12,14 * * *"\nmensaje = "/barrido norte"\nhilo = "B"\n'
            '[barrido-otro]\ncuando = "0 9 * * *"\nmensaje = "/barrido Otro"\nhilo = "C"\n'
            '[barrido-pausado]\ncuando = "0 * * * *"\nmensaje = "/barrido Norte"\nhilo = "D"\nactivo = false\n', encoding="utf-8")
        config = SimpleNamespace(origen=self.casa.parent / "config.toml", raiz=self.casa, modulos=(), disparadores=(), periodicos_en="",
                                 agentes_carpeta="", agentes_extra=(), estado=self.estado)
        with mock.patch.dict(os.environ, {"TZ": "UTC"}):
            import time

            time.tzset()
            self.addCleanup(time.tzset)
            r = barrido.turnos(config, "Norte", datetime(2026, 12, 29, 10, 11))
            ultimo = barrido.turnos(config, "Norte", datetime(2026, 12, 29, 14, 11))
        self.assertEqual(r, {"periodico": "barrido-norte", "quedan": 2, "proximo": "2026-12-29T12:10", "falla": ""})
        self.assertEqual((ultimo["quedan"], ultimo["proximo"]), (0, "2026-12-30T08:10"))
        self.assertEqual(barrido.turnos(config, "Nadie", datetime(2026, 12, 29, 10, 11))["periodico"], "")

    def test_sin_dueno_o_sin_nada(self):
        with self.codigo(422, "de quién"):
            barrido.tanda(self.ctx, " ")
        r = barrido.tanda(self.ctx, "Faro")
        self.assertEqual((r["tanda"], r["faltan"]), ("", 0))
        self.assertFalse((self.estado / "barrido.json").exists())


class UnCommitPorTanda(Barrido):
    def test_se_juntan_al_cerrarla_uno_por_repositorio(self):
        for id in ("T1", "T2", "T3"):
            self.unica(id)
        self.de_faro("far-0001")
        self.de_faro("far-0002")
        with self.turnos(0):
            r = barrido.tanda(self.ctx, "Faro")
        self.assertEqual(len(r["tareas"]), 5)
        for id in ("T1", "T2", "far-0001", "far-0002"):
            self.revisar(id)
        self.assertEqual(self.subidas, [])
        # una nota, como siempre: se commitea sola
        st.aplicar(self.ctx, "T3", "anotar", {"texto": "x"})
        self.assertEqual(len(self.subidas), 1)
        self.subidas.clear()
        c = barrido.cerrar(self.ctx, r["tanda"])
        self.assertEqual((c["revisadas"], c["tareas"], c["commits"], [x["direccion"] for x in c["sin_desenlace"]]), (4, 5, 2, ["tarea:T3"]))
        por_repo = {k["local"]: {Path(x).name for x in (a[0], *k["mas"])} for a, k in self.subidas}
        # el de obras no sube solo; y con las suyas va el índice de su README
        self.assertEqual(por_repo, {False: {"T1.md", "T2.md"}, True: {"far-0001.md", "far-0002.md", "README.md"}})
        self.assertIn("barrido de Faro, 2 revisadas", self.subidas[0][0][1])
        with self.codigo(404, "ya se cerró"):
            barrido.cerrar(self.ctx, r["tanda"])

    def test_fuera_de_una_tanda_se_commitea_sola(self):
        self.unica("T1")
        self.revisar("T1")
        self.assertEqual([a[1] for a, _ in self.subidas], ["tareas: T1 revisar"])

    def test_un_archivo_que_ya_no_esta_no_hace_fallar_a_los_demas(self):
        self.unica("T1")
        self.unica("T2")
        with self.turnos(0):
            r = barrido.tanda(self.ctx, "Faro")
        self.revisar("T1")
        self.revisar("T2")
        (self.casa / "tareas" / "T1.md").unlink()
        self.assertEqual(barrido.cerrar(self.ctx, r["tanda"])["commits"], 1)
        self.assertEqual([(Path(a[0]).name, k["mas"]) for a, k in self.subidas], [("T2.md", ())])


class UnaDecision(Barrido):
    def plantear(self, sobre: str = "tarea:T1") -> str:
        return acciones.nueva(self.ctx, asunto="¿Blanco o crema?", de="hilo:Faro", sobre=sobre, motivos="criterio",
                              que_pasa="La torre se puede pintar de dos colores. Hay que elegir antes de comprar la pintura.",
                              opciones=["blanco*: Blanco | se ve de lejos", "crema: Crema | se ensucia menos"],
                              por_que="La pintura se compra una vez.", material=["docs/borrador.md · los colores"])["direccion"]

    def test_la_que_plantea_un_agente_ya_la_deja_revisada(self):
        self.unica("T1")
        with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}):
            d = self.plantear()
        t = st.obtener(self.ctx, "T1")
        self.assertEqual([c.tipo for c in t.historia[-2:]], ["decision", "revision"])
        self.assertEqual((t.revision.desenlace, t.revision.decision, t.quien_la_tiene, t.estado), ("decision", d, "persona", "espera"))
        # decirlo además no repite la línea
        self.assertEqual(self.revisar("T1", desenlace="decision", decision=d).version, t.version)
        self.assertEqual({k: v for k, v in barrido.panel(self.ctx)["duenos"][0].items() if v and k != "turnos"},
                         {"dueno": "Faro", "tareas": 1, "revisadas": 1, "decisiones": 1})

    def test_la_que_plantea_la_persona_no(self):
        self.unica("T1")
        with mock.patch.dict(os.environ, {"TELAR_HILO": ""}):
            self.plantear()
        self.assertIsNone(st.obtener(self.ctx, "T1").revision)

    def test_tiene_que_existir_esperar_y_ser_de_la_tarea(self):
        self.unica("T1")
        self.unica("T2")
        with self.codigo(422, "No hay ninguna: plantéala"):
            self.revisar("T1", desenlace="decision", decision="pregunta:casa/no-esta")
        d = self.plantear("tarea:T2")
        with self.codigo(422, "no es una decisión pendiente sobre tarea:T1"):
            self.revisar("T1", desenlace="decision", decision=d)
        self.assertEqual(self.revisar("T2", desenlace="decision", decision=d.split("/")[-1]).revision.decision, d)
        self.unica("T2")
        x = vista.buscar(vista.todas(self.ctx.config), d)
        x.p.ruta.write_text(x.p.ruta.read_text(encoding="utf-8").replace("estado: abierta", "estado: retirada"), encoding="utf-8")
        with self.codigo(422, "No hay ninguna"):
            self.revisar("T2", desenlace="decision", decision=d)
        self.assertIsNone(st.obtener(self.ctx, "T1").revision)


class Tablero(Barrido):
    def sembrar(self) -> None:
        self.unica("T1", f"- {HOY} 00:00 [revision] avanzó · algo\n")
        self.unica("T2", f"- {HOY} 00:00 [revision] nada hoy · llueve · vuelve {MANANA}\n")
        self.unica("T3", f"- {AYER} 09:00 [revision] avanzó · algo\n")
        self.unica("T4", dueño="Norte")
        self.unica("T5", dueño="norte")
        self.unica("T6", dueño="", quien_la_tiene="agente")
        self.unica("T9", dueño="Leo", quien_la_tiene="persona")

    def test_por_dueno_y_las_que_faltan(self):
        self.sembrar()
        r = barrido.panel(self.ctx)
        self.assertEqual([(d["dueno"], d["tareas"], d["revisadas"], d["faltan"], d["avanzaron"], d["nada"]) for d in r["duenos"]],
                         [("Faro", 3, 2, 1, 1, 1), ("Norte", 2, 0, 2, 0, 0), ("", 1, 0, 1, 0, 0)])
        self.assertEqual([f["id"] for f in r["tareas"] if not f["revisada_hoy"]], ["T4", "T5", "T6", "T3"])

    def test_la_cobertura_es_la_misma_cuenta_y_se_estampa_en_la_pasada_de_pulso(self):
        from dataclasses import replace

        from telar import config as mod_config
        from telar import pasadas
        from telar.servicios import resultados

        self.sembrar()
        c = barrido.cobertura(self.ctx)
        self.assertEqual(c, {"hoy": HOY, "duenos": [{"dueno": "Faro", "revisadas": 2, "tareas": 3}, {"dueno": "Norte", "revisadas": 0, "tareas": 2},
                                                    {"dueno": "", "revisadas": 0, "tareas": 1}]})
        carpeta = Path(self.ctx.config.estado) / "pulso"
        self.ctx.config = replace(self.ctx.config, resultados=(mod_config.Resultado(clave="pulso", carpeta=str(carpeta), pasadas="pulso"),))
        p = {"id": f"{HOY}T13:00", "termino": f"{HOY}T13:12", "modo": "dia", "fuentes": [], "tareas": {"nuevas": [], "avanzadas": [], "cerradas": []},
             "borradores": []}
        self.assertTrue(resultados.agregar(self.ctx, "pulso", [p]).ok)
        self.assertEqual(json.loads((carpeta / f"{HOY}.json").read_text())["pasadas"][0]["cobertura"], c)
        self.assertEqual(pasadas.sin_ver(self.ctx.config, "pulso", ctx=self.ctx)["pasadas"][0]["cobertura"], c, "y así la lee la página")

    def test_lo_que_no_se_pudo_leer_va_con_la_cobertura_y_la_espera_llega_al_bus(self):
        r = {"hoy": HOY, "duenos": [{"dueno": "Faro", "revisadas": 1, "tareas": 2, "faltan": 1}], "tareas": [], "fallas": ["T9: no se lee"]}
        with mock.patch.object(barrido, "_en", return_value="servidor"), mock.patch.object(st, "_pedir_alla", return_value=r) as pedir:
            self.assertEqual(barrido.cobertura(self.ctx, espera=20),
                             {"hoy": HOY, "duenos": [{"dueno": "Faro", "revisadas": 1, "tareas": 2}], "fallas": ["T9: no se lee"]})
        self.assertEqual((pedir.call_args[0][1:], pedir.call_args[1]), (("servidor", ["barrido", "lista"]), {"espera": 20}))

    def test_la_orden(self):
        self.sembrar()
        from telar import cli

        def correr(*argv: str) -> tuple[int, str]:
            salida = io.StringIO()
            with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(salida):
                return cli.main(["barrido", *argv]), salida.getvalue()

        codigo, dice = correr()
        self.assertEqual(codigo, 0)
        self.assertIn("2 de 3 revisadas hoy · faltan 1", dice)
        self.assertIn("nunca revisada", dice)
        _, dice = correr("tanda", "--dueno", "Faro", "--json")
        clave = json.loads(dice)["tanda"]
        self.assertIn("1 en curso", correr()[1])
        codigo, dice = correr("cerrar", clave)
        self.assertEqual(codigo, 0)
        self.assertIn("sin desenlace: tarea:T3", dice)
        self.assertEqual(correr("cerrar", clave)[0], 2)

    def test_desde_otra_maquina_se_pide_por_el_bus(self):
        self.sembrar()
        pedidas = []

        def pedir(ctx, en, argv, **_):
            pedidas.append((en, argv))
            salida = io.StringIO()
            with contextlib.redirect_stdout(salida), mock.patch.object(st, "_alla", return_value=""):
                self.assertEqual(pedidos.PEDIDOS["tipo"]([*argv, "--json"], ctx), 0)
            return json.loads(salida.getvalue())

        with mock.patch.object(st, "_alla", return_value="servidor"), mock.patch.object(st, "_pedir_alla", side_effect=pedir):
            self.assertEqual(len(barrido.panel(self.ctx)["duenos"]), 3)
            r = barrido.tanda(self.ctx, "Faro")
            self.assertEqual(barrido.cerrar(self.ctx, r["tanda"])["dueno"], "Faro")
        self.assertEqual([a[:2] for _, a in pedidas], [["barrido", "lista"], ["barrido", "tanda"], ["barrido", "cerrar"]])

    @unittest.skipIf(api is None, "sin el extra serve")
    def test_la_api(self):
        self.sembrar()
        r = TestClient(api.app).get("/barrido")
        self.assertEqual((r.status_code, len(r.json()["duenos"])), (200, 3))
        self.assertIn("x-telar-cambios", r.headers, "la página sigue los números de lo que lee")


class Casilla(Barrido):
    def test_una_casilla_no_se_revisa(self):
        with self.codigo(422, "son de una tarea con su archivo"):
            objetos.listar(self.ctx, "tarea", lugar="casilla", quien="agente")


if __name__ == "__main__":
    unittest.main()
