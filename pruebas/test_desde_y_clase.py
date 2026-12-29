"""`desde` y `clase` de una tarea: el día en que empieza a pedir atención (que reemplaza a posponerla corriendo cuándo vence) y
de qué nace. En el tipo, en los dos lugares donde vive una con archivo, en las listas (que dicen cuántas esperan) y en
`telar tareas validar`."""

from __future__ import annotations

import io
import json
import os
import sys
from contextlib import redirect_stderr, redirect_stdout
from datetime import date, datetime, timedelta
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_exigir_al_crear import CIERRA, Exige  # noqa: E402
from test_tareas_de_carpeta import Dos  # noqa: E402

from comun import Prueba  # noqa: E402
from telar import objetos  # noqa: E402
from telar.servicios import ErrorDeServicio, hoy, tareas as fichas, validar_tareas  # noqa: E402
from telar.servicios import pendientes as sp  # noqa: E402
from telar.servicios import tipos as st  # noqa: E402
from telar.tipos import ErrorDeFormato, tarea as T  # noqa: E402

HOY = date(2026, 12, 10)
RELOJ = {"reloj": lambda: datetime(2026, 12, 10, 9, 30)}
FARO = "obras/proyectos/faro"


def dia(n: int) -> str:
    return (date.today() + timedelta(days=n)).isoformat()


class ElTipo(Prueba):
    def t(self, **campos) -> T.Tarea:
        return T.Tarea(id="T1", titulo="Preparar la sesión", **campos)

    def test_se_leen_y_se_escriben_en_su_lugar_y_lo_de_siempre_no_se_dice(self):
        for f, clave in ((T.ARCHIVO, "tamaño"), (T.DE_CARPETA, "tamano")):
            nueva = T.nueva("Preparar la sesión", desde="2026-12-20", vence="2026-12-30", clase="Cadencia", tamano="larga", **RELOJ)
            texto = f.nuevo(nueva)
            self.assertIn(f"desde: 2026-12-20\nvence: 2026-12-30\nclase: cadencia\n{clave}: larga\n", texto)
            leida = f.leer(texto, "T1")
            self.assertEqual((leida.desde, leida.clase), ("2026-12-20", "cadencia"))
            vuelta = f.escribir(texto, leida, leida.model_copy(update={"desde": "", "clase": "contingencia"}))
            self.assertEqual(vuelta, texto.replace("desde: 2026-12-20\n", "").replace("clase: cadencia\n", ""))
        self.assertEqual(T.ARCHIVO.leer("---\ntitulo: x\n---\n").clase, "contingencia")

    def test_una_que_la_dice_aunque_sea_la_de_siempre_queda_como_esta(self):
        texto = "---\ntitulo: x\nclase: contingencia\n---\n"
        t = T.ARCHIVO.leer(texto)
        self.assertEqual(T.ARCHIVO.escribir(texto, t, t.model_copy(update={"titulo": "y"})), texto.replace("x", "y"))

    def test_una_casilla_no_los_guarda(self):
        c = T.CASILLA.leer("- [ ] Revisar")
        for cambio in ({"desde": "2026-12-20"}, {"clase": "cadencia"}):
            with self.assertRaises(ErrorDeFormato):
                T.CASILLA.escribir("- [ ] Revisar", c, c.model_copy(update=cambio))

    def test_por_aparecer(self):
        casos = {"2026-12-11": True, "2026-12-10": False, "2026-12-09": False, "": False, "pronto": False}
        self.assertEqual({d: self.t(desde=d).por_aparecer(HOY) for d in casos}, casos)
        self.assertFalse(self.t(desde="2026-12-11", estado="hecha").por_aparecer(HOY))

    def test_posponer_no_corre_cuando_vence(self):
        t = T.posponer(self.t(vence="2026-12-30"), "2026-12-20", **RELOJ)
        self.assertEqual((t.desde, t.vence, t.historia[-1].texto), ("2026-12-20", "2026-12-30", "se muestra desde el 2026-12-20"))
        self.assertEqual(T.posponer(t, "+3d", **RELOJ).desde, "2026-12-13", "se cuenta desde hoy")
        self.assertIs(T.posponer(t, "2026-12-20", **RELOJ), t)
        self.assertEqual(T.posponer(t, "none", **RELOJ).desde, "")
        self.assertEqual(T.posponer(t, "2026-12-10", **RELOJ).desde, "", "para hoy es desde ya")
        self.assertEqual(T.posponer(self.t(vence="2026-12-20"), "2026-12-20", **RELOJ).desde, "2026-12-20", "el mismo día en que vence, sí")

    def test_posponer_mas_alla_de_cuando_vence_pide_decir_el_plazo(self):
        for vence in ("2026-12-15", "2026-12-01"):  # por vencer, y ya vencida
            t = self.t(vence=vence)
            with self.assertRaises(T.ErrorDePedido) as e:
                T.posponer(t, "2026-12-20", **RELOJ)
            self.assertIn(f"si vence el {vence}", str(e.exception))
            self.assertIn('posponer --params', str(e.exception))
            t = T.posponer(t, "2026-12-20", vence="2026-12-22", **RELOJ)
            self.assertEqual((t.desde, t.vence, t.historia[-1].texto),
                             ("2026-12-20", "2026-12-22", f"se muestra desde el 2026-12-20; vence {vence} → 2026-12-22"))

    def test_lo_que_no_se_puede(self):
        with self.assertRaises(T.ErrorDeAccion):
            T.posponer(self.t(estado="hecha"), "2026-12-20", **RELOJ)
        with self.assertRaises(T.ErrorDeAccion):
            T.posponer(self.t(), "mañana", **RELOJ)
        with self.assertRaises(T.ErrorDePedido):
            T.posponer(self.t(), "", vence="2026-12-20", **RELOJ)

    def test_de_algun_dia_vuelve_y_a_algun_dia_se_le_va_la_fecha(self):
        t = T.posponer(self.t(estado="algun-dia"), "2026-12-20", **RELOJ)
        self.assertEqual((t.estado, t.desde), ("activa", "2026-12-20"))
        self.assertEqual(T.algun_dia(t, **RELOJ).desde, "")

    def test_un_plazo_de_antes_de_mostrarse_la_muestra(self):
        t = T.reagendar(self.t(desde="2026-12-20", vence="2026-12-30"), "2026-12-15", **RELOJ)
        self.assertEqual((t.desde, t.vence), ("", "2026-12-15"))
        self.assertIn("y se muestra ya (esperaba al 2026-12-20)", t.historia[-1].texto)
        self.assertEqual(T.reagendar(self.t(desde="2026-12-20", vence="2026-12-30"), "2026-12-25", **RELOJ).desde, "2026-12-20")

    def test_editar_los_revisa(self):
        t = T.editar(self.t(vence="2026-12-30"), desde="2026-12-20", clase="cadencia", **RELOJ)
        self.assertEqual((t.desde, t.clase, t.historia[-1].texto), ("2026-12-20", "cadencia", "clase, desde"))
        self.assertEqual(T.editar(t, desde="", clase="", **RELOJ).model_dump(include={"desde", "clase"}), {"desde": "", "clase": "contingencia"})
        for mal in ({"desde": "2026-12-31"}, {"desde": "pronto"}, {"clase": "urgente"}):
            with self.assertRaises(T.ErrorDePedido):
                T.editar(t, **mal, **RELOJ)

    def test_nueva_y_el_desde_de_antes(self):
        for mal in ({"desde": "2026-12-20", "vence": "2026-12-15"}, {"desde": "2026-13-40"}, {"clase": "x"},
                    {"desde": "2026-12-20", "estado": "algun-dia"}):
            with self.assertRaises(T.ErrorDePedido):
                T.nueva("x", **mal, **RELOJ)
        casos = {"salio_de": T.nueva("x", salio_de="la minuta del 3", **RELOJ), "desde": T.nueva("x", desde="la minuta del 3", **RELOJ)}
        for nombre, t in casos.items():
            with self.subTest(nombre):
                self.assertEqual((t.desde, t.historia[0].texto), ("", "desde la minuta del 3"))
        self.assertEqual(T.nueva("x", desde="2026-12-20", **RELOJ).historia[0].texto, "a mano")


class EnLasListas(Dos):
    """Hasta su día no es de la persona hoy, pero está en las listas con su día; las de otros se cuentan, y se pueden pedir."""

    def setUp(self):
        super().setUp()
        base = "---\ntitulo: {}\nestado: activa\ndueno: ana\nimpedimento: firma · la carta\nsobre: proyectos/faro\n{}---\n"
        self.escribir({"casa/tareas/T8.md": base.format("Próxima", f"desde: {dia(3)}\nvence: {dia(9)}\nclase: cadencia\n"),
                       "casa/tareas/T9.md": base.format("De hoy", f"desde: {dia(0)}\n"),
                       "casa/tareas/T10.md": f"---\ntitulo: De otro\nestado: activa\ndueno: Faro\nsobre: proyectos/faro\ndesde: {dia(2)}\n---\n",
                       "casa/obras/proyectos/faro/tareas/far-aaaa.md": base.format("Próxima del faro", f"desde: {dia(1)}\n")})

    def ids(self, filas) -> set[str]:
        return {f.id for f in filas} & {"T8", "T9", "far-aaaa"}

    def test_en_el_dia(self):
        r = hoy.hoy(self.ctx)
        self.assertEqual((self.ids(r.pendientes), self.ids(r.proximas)), ({"T9"}, {"T8", "far-aaaa"}))
        f = next(f for f in r.proximas if f.id == "T8").model_dump()
        self.assertEqual((f["aparece"], f["clase_tarea"], f["clase"], f["mia"], f["cuando"][:10]), (dia(3), "cadencia", "tarea", False, dia(9)))
        self.assertTrue(next(f for f in r.pendientes if f.id == "T9").model_dump()["mia"])
        self.assertEqual((f["sera_mia"], "sera_mia" in next(f for f in r.pendientes if f.id == "T9").model_dump()), (True, False),
                         "y dice si ese día lo será")

    def test_la_fila_dice_quien_puede_moverla(self):
        una = "---\ntitulo: Una\nestado: {}\nsobre: proyectos/faro\n{}---\n"
        self.escribir({"casa/tareas/T20.md": una.format("activa", "quien_la_tiene: agente\ndueno: Otro\n"), "casa/tareas/T21.md": una.format("activa", "dueno: Faro\n"),
                       "casa/tareas/T22.md": una.format("activa", "dueno: Ana Pérez\n"), "casa/tareas/T23.md": una.format("espera", "dueno: Faro\nespera: Leo\n")})
        with mock.patch("telar.servicios.tipos.es_agente", side_effect=lambda ctx, nombre: nombre == "Faro"):
            filas = {f.id: f.model_dump().get("quien_la_tiene") for f in hoy.hoy(self.ctx).pendientes}
        self.assertEqual([filas[f"T{n}"] for n in (20, 21, 22, 23)], ["agente", "agente", None, "tercero"],
                         "lo que dice su archivo; si no lo dice, a quién espera o si su dueño es un agente; si no se sabe, nada")

    def test_aparece_sola_al_llegar_su_dia(self):
        r = hoy.hoy(self.ctx, dia=date.today() + timedelta(days=1))
        self.assertEqual((self.ids(r.pendientes), self.ids(r.proximas)), ({"T9", "far-aaaa"}, {"T8"}))
        self.assertTrue(next(f for f in r.pendientes if f.id == "far-aaaa").model_dump()["mia"], "y ese día es de la persona")

    def test_lo_que_cambio_trae_la_fila_con_su_dia(self):
        filas, _, falla = hoy.filas_de(self.ctx, ["tarea:T8"])
        self.assertEqual((falla, filas[0]["aparece"]), ("", dia(3)))

    def test_mias(self):
        self.assertEqual({t.id: t.mia for t in st.lista(self.ctx).tareas if t.id in ("T8", "T9", "far-aaaa")},
                         {"T8": False, "T9": True, "far-aaaa": False})
        self.assertEqual({t.id for t in st.lista(self.ctx).tareas if t.sera_mia}, {"T8", "far-aaaa"}, "lo serán ese día")
        self.assertLessEqual({"T8", "T9", "far-aaaa"}, {t.id for t in st.lista(self.ctx, mias=True).tareas})

    def test_la_coleccion_dice_cuantas_y_las_da_si_se_piden(self):
        def suyas(**f):
            r = objetos.listar(self.ctx, "tarea:", lugar="archivo", **f)
            return [o.id for o in r.objetos if o.id in ("T8", "T9", "far-aaaa")], r.proximas
        self.assertEqual((sorted(suyas()[0]), suyas()[1]), (["T8", "T9", "far-aaaa"], 1), "las suyas van; la de otro, contada")
        self.assertEqual(suyas(proximas=True), (["far-aaaa", "T8"], 0), "la que aparece antes, primero")
        self.assertEqual(sorted(suyas(todas=True)[0]), ["T8", "T9", "far-aaaa"])

    def test_en_la_terminal(self):
        from telar.ordenes import hoy as orden_hoy
        from telar.ordenes import objeto

        def dice(orden, *argv) -> str:
            with redirect_stdout(io.StringIO()) as s:
                self.assertEqual(orden.main(list(argv), self.ctx), 0)
            return s.getvalue()
        self.assertIn("1 próxima de otros: todavía no toca (--proximas)", dice(objeto, "tarea:"))
        self.assertIn(f"cadencia  · desde el {dia(3)}", dice(objeto, "tarea:"), "la suya va con las demás, y dice su día")
        salida = dice(objeto, "tarea:", "--proximas")
        self.assertIn("Próxima", salida)
        self.assertIn(f"cadencia  · desde el {dia(3)}", salida)
        self.assertNotIn("De hoy", salida)
        # en el día van con las demás, y su fila dice cuándo; la que ya toca, no lo dice
        dia_dicho = dice(orden_hoy)
        self.assertRegex(dia_dicho, r"T8 .*Próxima  desde el \d+-[a-z]{3}")
        self.assertNotRegex(dia_dicho, r"De hoy .*desde el")

    def test_en_los_pendientes(self):
        r = sp.pendientes(self.ctx, proveedores=True)
        self.assertEqual((self.ids(r.pendientes), r.proximas), ({"T8", "T9", "far-aaaa"}, 1))
        # quien busca una por su nombre la encuentra igual
        self.assertEqual(sp.llevar(self.ctx, "T8", donde=True).model_dump()["ref"], "T8")

    def test_la_ficha_lo_dice_y_ofrece_posponerla(self):
        f = fichas.ficha(self.ctx, "T8").model_dump()
        self.assertIn(f"se muestra desde el {dia(3)} · cadencia", f["subtitulo"])
        rol = {a["rol"]: a for a in f["acciones"] if a.get("rol")}
        self.assertEqual((rol["desde"]["accion"], rol["desde"]["valor"], rol["fecha"]["accion"]), ("posponer", dia(3), "reagendar"))
        fichas.accion(self.ctx, "T8", rol="desde", texto=dia(5))
        t = st.obtener(self.ctx, "T8")
        self.assertEqual((t.desde, t.vence), (dia(5), dia(9)))
        with self.assertRaises(ErrorDeServicio) as e:
            fichas.accion(self.ctx, "T8", rol="desde", texto=dia(20))
        self.assertIn(f"si vence el {dia(9)}", str(e.exception))


class PorTodosLosCaminos(Exige):
    """En un repositorio que exige: crear, a_archivo, mover y editar los llevan."""

    BIEN = {"quien_la_tiene": "agente", "dueno": "Faro", "cierra_cuando": CIERRA, "desde": dia(3), "clase": "cadencia"}

    def son(self, t):
        self.assertEqual((t.desde, t.clase), (dia(3), "cadencia"))
        return t

    def test_crear_y_editar(self):
        t = self.son(st.crear(self.ctx, {"titulo": "Preparar", "sobre": f"{FARO}, fecha:x#f-1", "vence": dia(9), **self.BIEN}))
        self.assertIn(f"\ndesde: {dia(3)}\nvence: {dia(9)}\nclase: cadencia\n", (self.casa / t.archivo).read_text())
        t = st.aplicar(self.ctx, t.id, "editar", {"desde": dia(4), "clase": ""})
        self.assertEqual((t.desde, t.clase), (dia(4), "contingencia"))
        self.assertEqual(st.aplicar(self.ctx, t.id, "posponer", {"fecha": dia(6)}).desde, dia(6))

    def test_lo_que_no_vale_se_contesta_con_la_orden(self):
        for mal, dice in (({"desde": dia(12)}, "a más tardar, ese día"), ({"clase": "urgente"}, "no es una clase de tarea")):
            e = self.rechazo(st.crear, self.ctx, {"titulo": "Preparar", "sobre": FARO, "vence": dia(9), **self.BIEN, **mal})
            self.assertIn(dice, str(e))
            self.assertIn("telar objeto tarea: crear --params", str(e))

    def test_una_casilla_que_pasa_a_su_archivo(self):
        r = objetos.hacer(self.ctx, "tarea:c-1a2b3c", "a_archivo", {**self.BIEN, "vence": dia(9)})
        t = self.son(st.obtener(self.ctx, r.objeto.id))
        self.assertIn("desde la casilla c-1a2b3c de proyectos/faro/README.md", t.historia[0].texto)

    def test_mudarla(self):
        self.escribir({"casa/tareas/T8.md": "---\ntitulo: Preparar\nestado: activa\n---\n",
                       "casa/tareas/T9.md": f"---\ntitulo: Otra\nestado: activa\ndesde: {dia(3)}\nclase: cadencia\n---\n"})
        self.son(st.mover(self.ctx, "T8", {"a": FARO, **self.BIEN}))
        self.son(st.mover(self.ctx, "T9", {"a": FARO, "quien_la_tiene": "agente", "dueno": "Faro", "cierra_cuando": CIERRA}))

    def test_mudarla_con_algo_que_no_vale(self):
        self.escribir({"casa/tareas/T8.md": f"---\ntitulo: Preparar\nestado: activa\nvence: {dia(2)}\n---\n"})
        self.assertIn("a más tardar", str(self.rechazo(st.mover, self.ctx, "T8", {"a": FARO, **self.BIEN})))


class ElDesdeDeAntes(Dos):
    def test_la_orden_avisa_y_vale_igual(self):
        from telar.ordenes import objeto

        def crear(**p) -> tuple[str, str]:
            with redirect_stdout(io.StringIO()) as s, redirect_stderr(io.StringIO()) as e:
                self.assertEqual(objeto.main(["tarea:", "crear", "--params", json.dumps({"titulo": "Llamar", **p}), "--json"], self.ctx), 0)
            return json.loads(s.getvalue())["objeto"]["campos"]["historia"][0]["texto"], e.getvalue()
        with mock.patch.dict(os.environ, {"TELAR_CAMBIO_QUIEN": "persona"}):
            self.assertEqual(crear(desde="un correo")[0], "desde un correo")
            self.assertIn("salio_de", crear(desde="un correo")[1])
            self.assertEqual(crear(salio_de="un correo"), ("desde un correo", ""))
            self.assertEqual(crear(desde=dia(3)), ("a mano", ""))


class Validar(Dos):
    def test_dice_lo_que_no_calza(self):
        base = ("---\ntitulo: x\nestado: activa\nquien_la_tiene: agente\ncierra_cuando: y\ndueno: Faro\nsobre: proyectos/faro{}\n"
                "creada: 2026-10-01\n{}---\n")
        casos = {"far-0001": ("", "clase: urgente\n"), "far-0002": ("", "desde: pronto\n"),
                 "far-0003": ("", "desde: 2027-02-01\nvence: 2027-01-01\n"), "far-0004": ("", "clase: cadencia\n"),
                 "far-0005": (", fecha:x#f-1", "clase: cadencia\ndesde: 2027-01-01\nvence: 2027-01-01\n")}
        self.escribir({f"casa/obras/proyectos/faro/tareas/{id}.md": base.format(*c) for id, c in casos.items()})
        r = validar_tareas.validar(self.ctx, FARO)
        dichos = {h.id: h.motivo for h in r.hallazgos if h.comprobacion == 1 and h.id in casos}
        self.assertEqual(sorted(dichos), ["far-0001", "far-0002", "far-0003"])
        self.assertIn("contingencia, cadencia", dichos["far-0001"])
        self.assertIn("no es una fecha", dichos["far-0002"])
        self.assertIn("después de que vence (2027-01-01)", dichos["far-0003"])
        self.assertEqual([a.id for a in r.avisos if "cadencia" in a.motivo], ["far-0004"])


if __name__ == "__main__":
    import unittest

    unittest.main()
