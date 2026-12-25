"""Lo que pasó y nadie cerró (telar.sin_cerrar): qué se marca en `telar fechas`, qué hecho la cierra (su fuente, una tarea
hecha que trata de ella, su proyecto terminado) y cómo lo dicen la orden y `telar proyectos`."""

from __future__ import annotations

import io
import sys
from contextlib import redirect_stdout
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_tareas_de_carpeta import Dos  # noqa: E402

from comun import Prueba  # noqa: E402
from telar import sin_cerrar  # noqa: E402

HOY = date(2026, 12, 10)


def fecha(id="a", fin="2026-12-09", clase="sesion", estado="pendiente", proyecto="p/faro") -> dict:
    return {"id": id, "inicio": fin, "fin": fin, "clase": clase, "estado": estado, "proyecto": proyecto}


class LaRegla(Prueba):
    def marca(self, f, cierran=None, terminadas=frozenset()):
        x = sin_cerrar.marcar([f], cierran=cierran or {}, terminadas=terminadas, hoy=HOY)[0]
        return x["sin_cerrar"], x.get("cerrada_por", "")

    def test_desde_el_dia_siguiente_a_su_fin(self):
        self.assertEqual([self.marca(fecha(fin=f))[0] for f in ("2026-12-09", "2026-12-10", "2026-12-11")], [True, False, False])

    def test_cada_clase_menos_las_que_ya_dicen_que_vencieron(self):
        marcadas = {c for c in ("actividad", "hito", "sesion", "entrega", "evento", "plazo", "tarea") if self.marca(fecha(clase=c))[0]}
        self.assertEqual(marcadas, {"actividad", "hito", "sesion", "entrega", "evento"})

    def test_su_fuente_la_cierra(self):
        self.assertEqual([self.marca(fecha(estado=e))[0] for e in ("pendiente", "en-curso", "hecho", "cancelado")],
                         [True, True, False, False])

    def test_una_tarea_hecha_ese_dia_o_despues_la_cierra_y_se_dice_cual(self):
        self.assertEqual(self.marca(fecha(), {"a": [("2026-12-09", "tarea:T1")]}), (False, "tarea:T1"))
        self.assertEqual(self.marca(fecha(), {"a": [("2026-12-08", "tarea:T1")]}), (True, ""), "la que se cerró antes la preparó")
        self.assertEqual(self.marca(fecha(), {"b": [("2026-12-09", "tarea:T1")]}), (True, ""), "la de otra fecha")
        # la que su fuente ya cerró no dice que la cerró una tarea
        self.assertEqual(self.marca(fecha(estado="hecho"), {"a": [("2026-12-09", "tarea:T1")]}), (False, ""))

    def test_la_de_un_proyecto_terminado_no(self):
        self.assertEqual(self.marca(fecha(), terminadas={"p/faro"}), (False, ""))

    def test_un_proyecto_termino_si_todos_sus_plazos_estan_cerrados(self):
        def plazos(*estados):
            return sin_cerrar.terminadas([fecha(clase="plazo", estado=e) for e in estados], {})
        self.assertEqual([plazos("hecho"), plazos("hecho", "cancelado"), plazos("hecho", "en-curso"), plazos()],
                         [{"p/faro"}, {"p/faro"}, set(), set()])

    def test_la_referencia(self):
        self.assertEqual([sin_cerrar.referencia(x) for x in ("fecha:p/x.md#f-1a", " pmo:98:hito:2", "fecha:pmo:98:hito:2")],
                         ["p/x.md#f-1a", "pmo:98:hito:2", "pmo:98:hito:2"])


class EnTelar(Dos):
    """De punta a punta: el cronograma de un proyecto y las tareas de las dos carpetas (la única y la del repositorio)."""

    def setUp(self):
        super().setUp()
        self.ayer = date.today() - timedelta(days=1)
        filas = "".join(f"| {t} | {self.ayer} | {e} | <!-- id: f-000{i} -->\n" for i, (t, e) in enumerate(
            [("Abierta", "⬜"), ("Hecha", "✅"), ("La cierra una suya", "⬜"), ("La cierra una de la única", "⬜"), ("Caduca", "⬜")], 1))
        readme = "obras/proyectos/faro/README.md"
        documento = self.casa / readme
        documento.write_text(documento.read_text() + "\n## Cronograma\n\n| Actividad | Fecha | Estado |\n|---|---|---|\n" + filas
                             + f"| Por venir | {date.today() + timedelta(days=3)} | ⬜ |\n")

        def tarea(n, estado="hecha"):
            return (f"---\ntitulo: Cerrar {n}\nestado: {estado}\ncerrada: {date.today()}\nsobre: proyectos/faro, fecha:{readme}#f-000{n}\n---\n")
        self.escribir({"casa/obras/proyectos/faro/tareas/far-000a.md": tarea(3), "casa/tareas/T8.md": tarea(4),
                       "casa/tareas/T9.md": tarea(5, "caduca")})

    def test_que_queda_sin_cerrar(self):
        from telar.servicios import fechas

        r = {f.titulo: f for f in fechas.lista(self.ctx, tareas=False).fechas}
        self.assertEqual({t for t, f in r.items() if f.sin_cerrar}, {"Abierta", "Caduca"})
        self.assertEqual({t: f.cerrada_por for t, f in r.items() if getattr(f, "cerrada_por", "")},
                         {"La cierra una suya": "tarea:far-000a", "La cierra una de la única": "tarea:T8"})
        # el estado es el de su fuente: telar marca, no cierra
        self.assertEqual({r["Abierta"].estado, r["La cierra una suya"].estado}, {"pendiente"})

    def test_lo_dice_la_orden(self):
        from telar.ordenes import fechas as orden

        salida = io.StringIO()
        with redirect_stdout(salida):
            orden.main([], self.ctx)
        lineas = {t: next(x for x in salida.getvalue().splitlines() if t in x) for t in ("Abierta", "Hecha", "La cierra una suya", "Por venir")}
        self.assertIn("pasado sin cerrar", lineas["Abierta"])
        self.assertNotIn("pendiente", lineas["Abierta"])
        self.assertIn("la cerró tarea:far-000a", lineas["La cierra una suya"])
        self.assertIn("pendiente", lineas["Por venir"])
        self.assertIn("2 pasadas sin cerrar", salida.getvalue())

    def test_cada_unidad_trae_las_suyas_en_telar_proyectos(self):
        from telar.servicios import proyectos

        r = {u["ruta"]: u for u in proyectos.lista(self.ctx).model_dump()["proyectos"]}
        suyas = r["obras/proyectos/faro"]["sin_cerrar"]
        self.assertEqual([(x["titulo"], x["fin"], x["clase"]) for x in suyas],
                         [("Caduca", self.ayer.isoformat(), "evento"), ("Abierta", self.ayer.isoformat(), "evento")])
        self.assertTrue(suyas[0]["fuente"].startswith("obras/proyectos/faro/README.md:"))
        self.assertNotIn("sin_cerrar", r["obras/proyectos/molino"])


if __name__ == "__main__":
    import unittest

    unittest.main()
