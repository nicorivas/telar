"""La prioridad que sube sola (telar.se_acerca): la curva, cuál manda, con qué fecha, lo que da la fila, cómo se fija la que
sube, y que mover la fecha numere la tarea."""

import unittest
from datetime import date, timedelta

from telar import cambios, se_acerca
from telar.tipos import tarea as T
from test_tareas_de_carpeta import Dos

HOY = date(2026, 12, 10)


def fecha(id, dias, clase="sesion", **k):
    dia = (HOY + timedelta(days=dias)).isoformat()
    return {"id": id, "inicio": dia, "fin": dia, "clase": clase, "estado": "pendiente", "titulo": f"la {id}", **k}


class LaRegla(unittest.TestCase):
    def tarea(self, **k):
        return T.Tarea(**{"id": "T1", "titulo": "Preparar", "sobre": ["p/faro", "fecha:p/x.md#f-1a"], **k})

    def test_la_curva(self):
        self.assertEqual({d: se_acerca.prioridad_a(d) for d in (-1, 0, 1, 2, 7, 8, 30)}, {-1: 2, 0: 0, 1: 0, 2: 1, 7: 1, 8: 2, 30: 2})
        self.assertEqual([se_acerca.falta("sesion", 3), se_acerca.falta("hito", 1), se_acerca.falta("entrega", 0)],
                         ["sesión en 3 días", "hito mañana", "entrega hoy"])

    def test_la_escrita_manda(self):
        self.assertEqual(se_acerca.que_nombra(self.tarea()), ["p/x.md#f-1a"], "no hace falta que sea de cadencia")
        for p in (0, 1, 3):
            self.assertEqual(se_acerca.que_nombra(self.tarea(prioridad=p)), [], f"P{p}")
        self.assertEqual(se_acerca.que_nombra(self.tarea(estado="hecha")), [])
        self.assertEqual(se_acerca.que_nombra(self.tarea(sobre=["p/faro", "https://ejemplo.invalid/a"])), [])

    def test_fijar_la_que_ya_tenia(self):
        t = T.editar(self.tarea(), prioridad="P2")
        self.assertEqual((t.prioridad, t.historia[-1].tipo, t.historia[-1].texto), (2, "edita", "prioridad"))
        self.assertEqual(se_acerca.que_nombra(t), [], "P2 a propósito: ya no sube")
        self.assertEqual(T.editar(t, prioridad="P2"), t, "otra vez no agrega nada")
        self.assertEqual(se_acerca.que_nombra(T.editar(self.tarea(prioridad=1), prioridad=2, titulo="Otro")), [], "bajada a P2")
        suelta = self.tarea(sobre=["p/faro"])
        self.assertEqual(T.editar(suelta, prioridad=2), suelta, "una que no puede subir no necesita decirlo")

    def test_con_la_fecha_mas_proxima(self):
        filas = [{"id": i, "prioridad": 2, **({"sube_con": c} if c else {})} for i, c in enumerate(
            [["a", "b"], ["pasada", "lejos"], ["hecha"], ["no-hay"], None, ["plazo"], ["b"]])]
        se_acerca.subir(filas, [fecha("a", 5), fecha("b", 1, "hito"), fecha("pasada", -1), fecha("lejos", 20), fecha("hecha", 2, estado="hecho"),
                                fecha("plazo", -30, "plazo", fin=(HOY + timedelta(days=4)).isoformat())], HOY)
        self.assertEqual([(f["prioridad"], f.get("sube", {}).get("por")) for f in filas],
                         [(0, "hito mañana"), (2, None), (2, None), (2, None), (2, None), (1, "plazo en 4 días"), (0, "hito mañana")])
        self.assertEqual(filas[0]["sube"], {"por": "hito mañana", "fecha": "b", "dia": "2026-12-11", "titulo": "la b"})
        self.assertTrue(filas[0]["destacada"])
        self.assertFalse(any("sube_con" in f for f in filas), "es de adentro: no sale")


class EnTelar(Dos):
    def setUp(self):
        super().setUp()
        self.en3 = (date.today() + timedelta(days=3)).isoformat()
        self.readme = "obras/proyectos/faro/README.md"
        documento = self.casa / self.readme
        documento.write_text(documento.read_text() + f"\n## Cronograma\n\n| Sesión | Fecha | Clase |\n|---|---|---|\n| Riego | {self.en3} | sesión <!-- id: f-0001 --> |\n")

        def tarea(p):
            return f"---\ntitulo: Preparar\nestado: activa\nprioridad: {p}\nsobre: proyectos/faro, fecha:{self.readme}#f-0001\n---\n"
        self.escribir({"casa/obras/proyectos/faro/tareas/far-000a.md": tarea(2), "casa/tareas/T8.md": tarea(2), "casa/tareas/T9.md": tarea(3)})

    def fila(self, id):
        from telar.servicios import hoy

        return next(f.model_dump() for f in hoy.hoy(self.ctx).pendientes if f.id == id)

    def test_la_fila_dice_cuanto_y_por_que(self):
        for id in ("far-000a", "T8"):
            f = self.fila(id)
            self.assertEqual((f["prioridad"], f["sube"]), (1, {"por": "sesión en 3 días", "fecha": f"{self.readme}#f-0001", "dia": self.en3, "titulo": "Riego"}))
        self.assertEqual(self.fila("T9")["prioridad"], 3)
        self.assertNotIn("sube", self.fila("T9"))
        self.assertIn("prioridad: 2", (self.casa / "tareas/T8.md").read_text(), "no se escribe")

    def test_elegir_p2_la_fija(self):
        from telar.servicios import tipos

        tipos.aplicar(self.ctx, "far-000a", "editar", {"prioridad": "P2"})
        self.assertEqual(self.fila("far-000a")["prioridad"], 2)
        self.assertNotIn("sube", self.fila("far-000a"))

    def test_mover_la_fecha_numera_las_que_suben_con_ella(self):
        from telar.servicios import fechas

        fechas.escribir(self.ctx, f"{self.readme}#f-0001", inicio=date.today() + timedelta(days=1))
        self.assertEqual(sorted(x["direccion"] for x in cambios.ultimos(self.ctx.config, "tareas")), ["tarea:T8", "tarea:far-000a"])
        self.assertEqual(self.fila("T8")["sube"]["por"], "sesión mañana")

    def test_sin_ninguna_que_nombre_una_no_se_leen_las_fechas(self):
        from unittest import mock

        for x in ("casa/obras/proyectos/faro/tareas/far-000a.md", "casa/tareas/T8.md", "casa/tareas/T9.md"):
            (self.casa.parent / x).unlink()
        with mock.patch("telar.servicios.fechas.lista") as lee:
            from telar.servicios import hoy

            hoy.hoy(self.ctx)
        lee.assert_not_called()


if __name__ == "__main__":
    unittest.main()
