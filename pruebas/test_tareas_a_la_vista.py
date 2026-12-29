"""Una tarea urgente de la persona no se pierde de vista: va antes que las casillas y antes de cualquier corte (`telar hoy`,
`telar pendientes`, `telar objeto tarea:`), y `telar doctor` dice las que otra de sus máquinas ve y esta no, y por qué."""

from __future__ import annotations

import contextlib
import io
import re
import sys
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_mias import decision  # noqa: E402
from test_tareas_de_carpeta import Dos, git  # noqa: E402

from telar import alla, mias, mias_en_red, objetos  # noqa: E402
from telar.ordenes import doctor  # noqa: E402
from telar.ordenes import hoy as orden_hoy  # noqa: E402
from telar.ordenes import objeto as orden_objeto  # noqa: E402
from telar.ordenes import pendientes as orden_pendientes  # noqa: E402
from telar.servicios import hoy, pendientes  # noqa: E402

FIRMA = "dueno: Ana Pérez\nimpedimento: firma · la notaría\nquien_la_tiene: persona\n"


def dia(n: int) -> str:
    return (date.today() + timedelta(days=n)).isoformat()


def tarea(titulo: str, campos: str = "", sobre: str = "proyectos/faro") -> str:
    estado = "" if "estado:" in campos else "estado: activa\n"
    return f"---\ntitulo: {titulo}\n{estado}{campos}" + (f"sobre: {sobre}\n" if sobre else "") + "---\n"


class ConUrgentes(Dos):
    def setUp(self):
        super().setUp()
        casillas = "".join(f"- [ ] revisar el tramo {i}\n" for i in range(30))
        self.escribir({
            "casa/preguntas/suya.md": decision("ana"),
            "casa/obras/proyectos/molino/README.md": f"# Molino\n\n## Pendientes\n\n{casillas}",
            # la P1 sin plazo: nada más que su prioridad dice que urge
            "casa/obras/proyectos/faro/tareas/far-0b01.md": tarea("Firmar el permiso", FIRMA + "prioridad: 1\n"),
            "casa/obras/proyectos/faro/tareas/far-0b02.md": tarea("Elegir el color", "dueno: Faro\nprioridad: 3\nestado: espera\nespera: pregunta:casa/suya\n"),
            "casa/obras/proyectos/faro/tareas/far-0b03.md": tarea("Pagar la multa", FIRMA + f"prioridad: 0\nvence: {dia(9)}\n"),
            # suya y vencida, pero P2: no es de las urgentes
            "casa/obras/proyectos/faro/tareas/far-0b04.md": tarea("Llamar al taller", FIRMA + f"prioridad: 2\nvence: {dia(-5)}\n"),
            # P1 y de otro: tampoco
            "casa/obras/proyectos/faro/tareas/far-0b05.md": tarea("Revisar la bomba", "dueno: Leo Ruiz\nquien_la_tiene: persona\nprioridad: 1\n"),
            # P1 suya, para otro día
            "casa/obras/proyectos/faro/tareas/far-0b06.md": tarea("Renovar el seguro", FIRMA + f"prioridad: 1\ndesde: {dia(4)}\n"),
        })


URGENTES = ["far-0b03", "far-0b01", "far-0b02"]
#: con la pospuesta, que sigue siendo urgente: dice su día en su fila
CON_SU_DIA = ["far-0b03", "far-0b01", "far-0b06", "far-0b02"]


class Primero(ConUrgentes):
    def test_en_el_dia_van_antes_que_las_casillas(self):
        r = hoy.hoy(self.ctx)
        self.assertEqual([f.ref for f in r.pendientes[:3]], URGENTES, "P0, P1 y la que espera su decisión")
        self.assertGreater(len(r.pendientes), 30)
        self.assertFalse(any(mias.es_urgente(f.model_dump()) for f in r.pendientes[3:]))
        self.assertIn("far-0b06", [f.ref for f in r.proximas], "la pospuesta, aparte y contada")

    def test_en_el_texto_van_todas_y_el_corte_es_de_lo_demas(self):
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            self.assertEqual(orden_hoy.main(["--limite", "1"], self.ctx), 0)
        texto = salida.getvalue()
        self.assertLess(texto.index("TUS URGENTES"), texto.index("PENDIENTES"))
        urgentes, demas = texto.split("PENDIENTES")
        for que in ("P0 Pagar la multa", "P1 Firmar el permiso", "P3 Elegir el color", "espera tu decisión"):
            self.assertIn(que, urgentes)
            self.assertNotIn(que, demas)
        self.assertNotIn("Revisar la bomba", urgentes)
        self.assertRegex(urgentes, r"P1 Renovar el seguro +desde el \d+-[a-z]{3}", "la pospuesta también, y dice su día")
        self.assertRegex(demas, r"… y \d+ más")

    def test_un_limite_no_las_deja_fuera(self):
        r = pendientes.pendientes(self.ctx, repo=True, proveedores=True, limite=3)
        self.assertEqual([f.model_dump()["ref"] for f in r.pendientes], CON_SU_DIA, "ninguna urgente cabe en el corte: van todas")
        self.assertGreater(r.cortados, 30)
        self.assertRegex(r.cortadas, r"^30 fuera de formato, \d+ vencidas?, \d+ sin fecha$", "lo que no cabe dice de qué es")
        r = objetos.listar(self.ctx, "tarea:", limite=3)
        self.assertEqual({o.id for o in r.objetos}, set(CON_SU_DIA), "aunque haya una vencida que no lo es")
        self.assertRegex(r.cortadas, r"\d+ vencidas?, \d+ sin fecha$")

    def test_las_demas_quedan_en_su_orden(self):
        filas = [{"ref": "a"}, {"ref": "b", "mia": True, "prioridad": 2}, {"ref": "c", "mia": True, "prioridad": 1},
                 {"ref": "d", "mia": False, "prioridad": 0}, {"ref": "e", "mia": True, "prioridad": None, "decision": "pregunta:x/y"}]
        self.assertEqual([f["ref"] for f in mias.primero_las_urgentes(filas)], ["c", "e", "a", "b", "d"])


class EnCadaLista(ConUrgentes):
    """La regla de docs/principios.md: una tarea abierta de la persona está en cada lista, o la lista dice que falta."""

    SUYAS = ("Firmar el permiso", "Elegir el color", "Pagar la multa", "Llamar al taller", "Renovar el seguro")

    def dice(self, orden, *argv) -> str:
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(orden.main(list(argv), self.ctx), 0)
        return salida.getvalue()

    def estan(self, texto: str) -> None:
        faltan = [t for t in self.SUYAS if t not in texto]
        cuenta = sum(int(n) for n in re.findall(r"(\d+) próximas?", texto))
        self.assertLessEqual(len(faltan), cuenta, f"faltan sin decirlo: {faltan}\n{texto[-800:]}")

    def test_el_dia(self):
        self.estan(self.dice(orden_hoy, "--limite", "100"))

    def test_los_pendientes(self):
        self.estan(self.dice(orden_pendientes, "--repo", "--proveedores"))

    def test_las_tareas(self):
        self.estan(self.dice(orden_objeto, "tarea:"))

    def test_las_mias(self):
        self.estan(self.dice(orden_objeto, "tarea:", "--mias"))

    def test_un_proyecto_se_las_dice_a_su_hilo(self):
        from telar.ordenes import proyectos

        tel = pendientes.leer(self.ctx)[0]
        self.estan(proyectos.linea_tareas(proyectos.tareas_de(self.ctx, tel, "obras/proyectos/faro", ["obras/proyectos/faro"])))

    def test_las_de_algun_dia_se_cuentan_al_pie(self):
        self.escribir({
            "casa/obras/proyectos/faro/tareas/far-0d01.md": tarea("Aprender a navegar", "dueno: Ana Pérez\nestado: algun-dia\nquien_la_tiene: nadie\n"),
            "casa/obras/proyectos/faro/tareas/far-0d02.md": tarea("Pintar el cielo", "dueno: Leo Ruiz\nestado: algun-dia\nquien_la_tiene: nadie\n"),
        })
        r = hoy.hoy(self.ctx)
        self.assertEqual({f.ref: f.sera_mia for f in r.algun_dia}, {"far-0d01": True, "far-0d02": False})
        self.assertFalse({"far-0d01", "far-0d02"} & {f.ref for f in (*r.pendientes, *r.proximas)}, "no se mezclan con lo que hay que hacer")
        self.assertIn("2 para algún día, 1 tuyas", self.dice(orden_hoy))
        texto = self.dice(orden_objeto, "tarea:", "--mias")
        self.assertIn("1 para algún día", texto)
        self.assertNotIn("Aprender a navegar", texto)
        texto = self.dice(orden_objeto, "tarea:", "--algun-dia")
        self.assertTrue("Aprender a navegar" in texto and "Pintar el cielo" in texto, texto)

    def test_un_archivo_que_no_se_entiende_se_dice(self):
        (self.casa / "tareas" / "T9.md").write_bytes(b"---\ntitulo: Rota \xff\n---\n")
        with mock.patch.object(alla, "MEMORIA", 30.0), mock.patch.object(alla, "_consultar", side_effect=alla._consultar) as pide:
            self.addCleanup(alla.olvidar)
            fallas = [hoy.hoy(self.ctx).proveedores.fallas for _ in range(3)][-1]
            self.assertTrue(any("T9" in f for f in fallas), fallas)
            self.assertEqual(pide.call_count, 1, "preguntar de nuevo no lo arregla: lo consultado sirve igual")
        self.assertEqual(hoy.filas_de(self.ctx, ["tarea:T7"])[2], "", "ni obliga a releer el día entero en cada cambio")

    def test_el_doctor_compara_cada_vista_con_el_total(self):
        [r] = doctor._cada_vista(self.ctx)
        self.assertEqual(r["estado"], doctor.OK)
        self.assertIn("las 5 tuyas están en las 3 listas", r["dice"])
        sin = hoy.hoy(self.ctx).model_copy(update={"proximas": []})
        with mock.patch.object(hoy, "hoy", return_value=sin):
            [r] = doctor._cada_vista(self.ctx)
        self.assertEqual(r["estado"], doctor.AVISO)
        self.assertIn("4 de 5 tuyas; faltan far-0b06 «Renovar el seguro»", r["dice"])


class EnOtraMaquina(ConUrgentes):
    """Lo que otra máquina de la persona ve como suyo y esta no."""

    def de_alla(self, *mas: str) -> dict:
        return {"ok": True, "fallas": [], "mias": [*mias_en_red.para_otra(self.ctx, {})["mias"],
                *({"id": i, "titulo": f"la {i}", "repo": "obras", "mundo": "trabajo", "prioridad": 1, "urgente": i.endswith("1")} for i in mas)]}

    def dice(self, alla: dict | None) -> list[tuple[str, str]]:
        with mock.patch.object(mias_en_red, "de_otras", return_value={"servidor": alla} if alla else {}):
            return [(r["estado"], r["dice"]) for r in doctor._mis_tareas(self.ctx)]

    def atrasar(self, n: int) -> None:
        """`obras` queda `n` commits atrás de su rama de arriba, con las refs de aquí."""
        git(self.obras, "config", "user.email", "x@x"), git(self.obras, "config", "user.name", "ana")
        git(self.obras, "init", "-q", "--bare", str(self.casa.parent / "origen.git"))
        git(self.obras, "remote", "add", "origin", str(self.casa.parent / "origen.git"))
        for i in range(n):
            git(self.obras, "commit", "-q", "--allow-empty", "-m", f"arriba {i}")
        git(self.obras, "push", "-q", "-u", "origin", "main")
        git(self.obras, "reset", "-q", "--soft", f"HEAD~{n}")

    def test_las_mismas(self):
        [(uno, texto), (dos, igual)] = self.dice(self.de_alla())
        self.assertEqual((uno, dos), (doctor.OK, doctor.OK))
        self.assertIn("4 tuyas aquí, 3 urgentes, y 1 para después", texto)
        self.assertEqual(igual, "servidor ve las mismas")

    def test_dice_cuales_faltan_y_por_que(self):
        self.escribir({
            "casa/obras/proyectos/faro/tareas/far-0c02.md": tarea("Sin su impedimento", "dueno: Ana Pérez\n"),
            "casa/obras/proyectos/faro/tareas/far-0c03.md": tarea("Cerrada", FIRMA + "estado: hecha\ncerrada: 2026-12-01\n"),
        })
        self.atrasar(3)
        filas = self.dice(self.de_alla("far-0c03", "far-0c02", "far-0c01", "far-0b06"))
        self.assertIn((doctor.AVISO, "obras va 3 commits atrás: pueden faltar tareas"), filas)
        estado, texto = filas[-1]
        self.assertEqual(estado, doctor.AVISO)
        self.assertIn("servidor ve 8 tuyas y aquí hay 4; aquí faltan 4: far-0c01 (urgente)", texto, "la urgente, primero")
        self.assertIn("no está en esta copia, y obras va 3 atrás", texto)
        self.assertIn("aquí no dice su impedimento", texto)
        self.assertIn("aquí está cerrada", texto)
        self.assertIn(f"aquí está pospuesta hasta el {dia(4)}", texto)

    def test_las_que_faltan_alla_se_cuentan(self):
        alla = self.de_alla()
        alla["mias"].pop()
        self.assertIn("allá falta 1", self.dice(alla)[-1][1])

    def test_una_que_no_contesta_se_dice(self):
        estado, texto = self.dice({"ok": False, "error": "nadie contestó"})[-1]
        self.assertEqual(estado, doctor.AVISO)
        self.assertIn("servidor no dijo cuáles ve", texto)

    def test_lo_que_contesta_el_nodo(self):
        r = mias_en_red.para_otra(self.ctx, {})
        self.assertEqual((r["ok"], sorted(t["id"] for t in r["mias"])), (True, ["far-0b01", "far-0b02", "far-0b03", "far-0b04"]))
        self.assertEqual({t["id"] for t in r["mias"] if t["urgente"]}, set(URGENTES))
        self.assertEqual([t["id"] for t in r["aparte"]], ["far-0b06"], "la pospuesta, sola: un telar de antes no la espera en `mias`")
        self.assertTrue(r["nombres"])

    def test_otra_maquina_que_la_conoce_por_otro_nombre(self):
        filas = self.dice({**self.de_alla(), "nombres": ["Zoe Vidal"]})
        self.assertTrue(any("servidor te conoce como «Zoe Vidal»" in t for _, t in filas), filas)
        self.assertFalse(any("te conoce como" in t for _, t in self.dice(self.de_alla())))

    def test_los_repositorios_dicen_si_guardan_tareas(self):
        from telar import repos_al_dia as rad

        with mock.patch.object(rad, "cada", return_value=300):
            self.assertEqual({r["nombre"]: r["tareas"] for r in rad.estado(self.ctx.config)}, {"obras": True, "casa": True})
            (self.obras / ".telar" / "tareas.yaml").unlink()
            self.assertEqual({r["nombre"]: r["tareas"] for r in rad.estado(self.ctx.config)}, {"obras": False, "casa": True})


del Dos, ConUrgentes  # sus pruebas corren en su archivo
