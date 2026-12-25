"""Lo que viene en cada proyecto y quién lo prepara (telar.cobertura): qué tarea prepara qué fecha, hasta cuándo se mira, lo que
dan `telar fechas` y `telar proyectos`, la fila de la tarea, y que cerrarla numere las fechas."""

import io
import unittest
from contextlib import redirect_stdout
from datetime import date, timedelta

from telar import cambios, cobertura
from telar.tipos import tarea as T
from test_tareas_de_carpeta import Dos

HOY = date(2026, 12, 10)


def fecha(id, dia, clase="sesion", **k):
    return {"id": id, "inicio": dia, "fin": dia, "clase": clase, "estado": "pendiente", "proyecto": "p/faro", "titulo": id, **k}


class LaRegla(unittest.TestCase):
    def tarea(self, **k):
        return T.Tarea(**{"id": "T1", "titulo": "Preparar", "clase": "cadencia", "sobre": ["p/faro", "fecha:p/x.md#f-1a"], **k})

    def test_la_prepara_una_de_cadencia_que_la_nombra(self):
        self.assertEqual(cobertura.que_prepara(self.tarea()), ["p/x.md#f-1a"])
        self.assertEqual(cobertura.que_prepara(self.tarea(sobre=["p/faro", "pmo:98:hito:2", "https://ejemplo.invalid/a"])), ["pmo:98:hito:2"])
        self.assertEqual(cobertura.que_prepara(self.tarea(clase="contingencia")), [])
        for estado, vale in {"espera": True, "algun-dia": True, "hecha": True, "caduca": False, "descartada": False}.items():
            self.assertEqual(bool(cobertura.que_prepara(self.tarea(estado=estado))), vale, estado)

    def test_marca_solo_lo_que_se_prepara(self):
        r = cobertura.marcar([fecha("a", "2026-12-12"), fecha("b", "2026-12-12"), fecha("c", "2026-12-12", "actividad")], {"a": "tarea:T1", "c": "tarea:T2"})
        self.assertEqual([x.get("preparada_por") for x in r], ["tarea:T1", None, None])

    def test_lo_que_viene(self):
        r = cobertura.vienen([
            fecha("ayer", "2026-12-09"), fecha("tarde", "2026-12-10", hora="16:00"), fecha("temprano", "2026-12-10", hora="09:00"),
            fecha("ultimo", "2026-12-24", "hito"), fecha("despues", "2026-12-25"), fecha("hecha", "2026-12-12", estado="hecho"),
            fecha("cancelada", "2026-12-12", estado="cancelado"), fecha("plazo", "2026-12-12", "plazo"),
            fecha("dura", "2026-12-12", "actividad"), fecha("suelta", "2026-12-12", proyecto="")], hoy=HOY)
        self.assertEqual({k: [x["id"] for x in v] for k, v in r.items()}, {"p/faro": ["temprano", "tarde", "ultimo"]})


class EnTelar(Dos):
    """De punta a punta: el cronograma de un proyecto y las tareas de las dos carpetas (la única y la del repositorio)."""

    def setUp(self):
        super().setUp()
        self.en3 = (date.today() + timedelta(days=3)).isoformat()
        readme = "obras/proyectos/faro/README.md"
        filas = "".join(f"| {t} | {self.en3} | <!-- id: f-000{i} -->\n" for i, t in enumerate(
            ["Con una suya", "Con una de la única", "Con una descartada", "Con otra clase", "Sin nada"], 1))
        documento = self.casa / readme
        documento.write_text(documento.read_text() + "\n## Cronograma\n\n| Actividad | Fecha |\n|---|---|\n" + filas)

        def tarea(n, estado="activa", clase="cadencia"):
            return f"---\ntitulo: Preparar {n}\nestado: {estado}\nclase: {clase}\nsobre: proyectos/faro, fecha:{readme}#f-000{n}\n---\n"
        self.escribir({"casa/obras/proyectos/faro/tareas/far-000a.md": tarea(1), "casa/tareas/T8.md": tarea(2, "hecha"),
                       "casa/tareas/T9.md": tarea(3, "descartada"), "casa/tareas/T10.md": tarea(4, clase="contingencia")})

    def test_telar_fechas_dice_quien_prepara_cada_una(self):
        from telar.ordenes import fechas as orden
        from telar.servicios import fechas

        r = {f.titulo: getattr(f, "preparada_por", "") for f in fechas.lista(self.ctx, tareas=False).fechas if f.inicio == self.en3}
        self.assertEqual(r, {"Con una suya": "tarea:far-000a", "Con una de la única": "tarea:T8", "Con una descartada": "",
                             "Con otra clase": "", "Sin nada": ""})
        salida = io.StringIO()
        with redirect_stdout(salida):
            orden.main([], self.ctx)
        self.assertIn("la prepara tarea:far-000a", salida.getvalue())

    def test_cada_unidad_trae_lo_que_viene(self):
        from telar.servicios import proyectos

        r = {u["ruta"]: u for u in proyectos.lista(self.ctx).model_dump()["proyectos"]}
        suyo = {x["titulo"]: x for x in r["obras/proyectos/faro"]["vienen"]}
        self.assertEqual({k: x["tarea"] for k, x in suyo.items()},
                         {"Con una suya": "tarea:far-000a", "Con una de la única": "tarea:T8", "Con una descartada": "", "Con otra clase": "", "Sin nada": ""})
        self.assertEqual((suyo["Sin nada"]["inicio"], suyo["Sin nada"]["clase"], suyo["Sin nada"]["id"]),
                         (self.en3, "evento", "obras/proyectos/faro/README.md#f-0005"))
        self.assertNotIn("vienen", r["obras/proyectos/molino"])

    def test_la_fila_de_la_tarea_dice_que_prepara(self):
        from telar.servicios import hoy

        filas = {f.id: f.model_dump() for f in hoy.hoy(self.ctx).pendientes}
        self.assertEqual(filas["far-000a"]["prepara"], ["obras/proyectos/faro/README.md#f-0001"])
        self.assertNotIn("prepara", filas["T10"], "la de siempre no prepara nada")

    def test_cerrarla_o_reabrirla_numera_la_fecha(self):
        from telar.servicios import tipos

        def de_fechas():
            return [(x["direccion"], x["que"]) for x in cambios.ultimos(self.ctx.config, "fechas")]

        suya = "fecha:obras/proyectos/faro/README.md#f-0001"
        tipos.aplicar(self.ctx, "far-000a", "anotar", {"texto": "una nota"})
        self.assertEqual(de_fechas(), [], "una nota no cambia nada de la fecha")
        tipos.aplicar(self.ctx, "far-000a", "cerrar", {"como": "hecha", "nota": "prueba: la lámina"})
        tipos.aplicar(self.ctx, "far-000a", "reabrir", {})
        tipos.aplicar(self.ctx, "T10", "cerrar", {"como": "caduca", "nota": "ya no"})
        self.assertEqual(de_fechas(), [(suya, "cerrar"), (suya, "reabrir"), ("fecha:obras/proyectos/faro/README.md#f-0004", "cerrar")])


if __name__ == "__main__":
    unittest.main()
