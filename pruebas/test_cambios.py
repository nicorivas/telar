"""Los cambios numerados (telar.cambios): cada nodo numera lo que escribe, por colección. Aquí, el registro: los números
sin huecos con varios escribiendo a la vez, lo nuevo desde un número, el archivo que se borra, se corta o se recorta, y la
copia de lo de otra máquina. El aviso por `/eventos`, `GET /cambios` y el nodo, en test_cambios_red.py."""

from __future__ import annotations

import json
import multiprocessing
import os
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

import comun  # noqa: F401 - aísla la prueba

from telar import cambios


def _escribir(donde: str, quien: str, veces: int) -> None:
    for i in range(veces):
        cambios.anotar(donde, "tareas", f"tarea:{quien}{i}", "crear", por=quien)


class ConEstado(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.estado = Path(t.name)

    def archivo(self, coleccion="tareas", maquina="") -> Path:
        return cambios.ruta(self.estado, coleccion, maquina)

    def anotar(self, veces: int, coleccion="tareas") -> None:
        for i in range(veces):
            cambios.anotar(self.estado, coleccion, f"tarea:T{i}", "crear")


class LaNumeracion(ConEstado):
    def test_crece_de_a_uno_y_por_coleccion(self):
        self.assertEqual([cambios.anotar(self.estado, "tareas", "tarea:T1", "crear"),
                          cambios.anotar(self.estado, "hilos", "hilo:Faro", "crear"),
                          cambios.anotar(self.estado, "tareas", "tarea:T1", "completar")], [1, 1, 2])
        c = cambios.desde(self.estado, "tareas", 0).cambios
        self.assertEqual([(x["n"], x["direccion"], x["que"], x["quien"]) for x in c],
                         [(1, "tarea:T1", "crear", "persona"), (2, "tarea:T1", "completar", "persona")])
        self.assertEqual({x["serie"] for x in c}, {cambios.ultimo(self.estado, "tareas").serie})

    def test_varios_procesos_a_la_vez_no_dejan_huecos_ni_repiten(self):
        ctx = multiprocessing.get_context("spawn")
        procesos = [ctx.Process(target=_escribir, args=(str(self.estado), q, 40)) for q in "abcd"]
        for p in procesos:
            p.start()
        for p in procesos:
            p.join(60)
        self.assertEqual([p.exitcode for p in procesos], [0] * 4)
        c = cambios.desde(self.estado, "tareas", 0).cambios
        self.assertEqual([x["n"] for x in c], list(range(1, 161)))
        self.assertEqual(len({x["serie"] for x in c}), 1)
        # cada uno ve lo suyo en el orden en que lo escribió
        for q in "abcd":
            self.assertEqual([x["direccion"] for x in c if x["quien"] == q], [f"tarea:{q}{i}" for i in range(40)])

    def test_varios_hilos_a_la_vez_tampoco(self):
        hilos = [threading.Thread(target=_escribir, args=(str(self.estado), q, 50)) for q in "abcd"]
        for h in hilos:
            h.start()
        for h in hilos:
            h.join()
        self.assertEqual([x["n"] for x in cambios.desde(self.estado, "tareas", 0).cambios], list(range(1, 201)))

    def test_quien_escribe(self):
        with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}):
            cambios.anotar(self.estado, "tareas", "tarea:T1")
            with cambios.como("telar"):
                cambios.anotar(self.estado, "tareas", "tarea:T1")
        with mock.patch.dict(os.environ, {cambios.VARIABLE: "hilo:Puerto"}):
            os.environ.pop("TELAR_HILO", None)
            cambios.anotar(self.estado, "tareas", "tarea:T1")
        self.assertEqual([x["quien"] for x in cambios.desde(self.estado, "tareas", 0).cambios],
                         ["hilo:Faro", "telar", "hilo:Puerto"])

    def test_una_linea_a_medio_escribir_no_cuenta_y_se_quita(self):
        self.anotar(2)
        with open(self.archivo(), "a", encoding="utf-8") as f:
            f.write('{"n": 3, "direccion": "tarea:T')  # un corte de luz
        self.assertEqual(cambios.ultimo(self.estado, "tareas").n, 2)
        self.assertEqual(cambios.anotar(self.estado, "tareas", "tarea:T9"), 3)
        self.assertEqual([x["n"] for x in cambios.desde(self.estado, "tareas", 0).cambios], [1, 2, 3])

    def test_al_recortarse_los_numeros_siguen(self):
        with mock.patch.object(cambios, "TOPE", 2000), mock.patch.object(cambios, "QUEDAN", 5):
            self.anotar(40)
        hay = [json.loads(x) for x in self.archivo().read_text(encoding="utf-8").splitlines()]
        self.assertLess(len(hay), 40)
        self.assertEqual([x["n"] for x in hay], list(range(hay[0]["n"], 41)))
        self.assertEqual(cambios.anotar(self.estado, "tareas"), 41)
        # lo que ya no se guarda no se inventa
        r = cambios.desde(self.estado, "tareas", 1)
        self.assertTrue(r.todo)
        self.assertEqual((r.cambios, r.hasta), ([], 41))

    def test_no_poder_numerar_no_hace_fallar_lo_escrito(self):
        (self.estado / "cambios").write_text("un archivo donde va la carpeta", encoding="utf-8")
        with self.assertLogs("telar.cambios", "WARNING"):
            self.assertEqual(cambios.anotar(self.estado, "tareas", "tarea:T1"), 0)

    def test_un_nombre_que_no_es_de_coleccion(self):
        for malo in ("", "../x", "Tareas", "a/b", "a@b"):
            with self.subTest(malo), self.assertRaises(cambios.ErrorDeCambios):
                cambios.anotar(self.estado, malo)


class LoNuevo(ConEstado):
    def test_desde_da_solo_lo_que_sigue(self):
        self.anotar(5)
        serie = cambios.ultimo(self.estado, "tareas").serie
        r = cambios.desde(self.estado, "tareas", 3, serie=serie)
        self.assertEqual(([x["n"] for x in r.cambios], r.hasta, r.todo), ([4, 5], 5, False))
        r = cambios.desde(self.estado, "tareas", 5, serie=serie)
        self.assertEqual((r.cambios, r.hasta, r.todo), ([], 5, False))

    def test_una_coleccion_donde_nada_cambio(self):
        r = cambios.desde(self.estado, "tareas", 0)
        self.assertEqual((r.cambios, r.hasta, r.serie, r.todo), ([], 0, "", False))

    def test_un_numero_del_futuro_pide_todo_y_lo_dice(self):
        self.anotar(3)
        r = cambios.desde(self.estado, "tareas", 812)
        self.assertTrue(r.todo)
        self.assertIn("812", r.motivo)
        self.assertEqual((r.cambios, r.hasta), ([], 3))

    def test_borrar_la_carpeta_empieza_otra_serie(self):
        self.anotar(3)
        antes = cambios.ultimo(self.estado, "tareas")
        self.archivo().unlink()
        # sin el archivo, el número de antes es del futuro
        self.assertTrue(cambios.desde(self.estado, "tareas", antes.n, serie=antes.serie).todo)
        self.anotar(5)
        ahora = cambios.ultimo(self.estado, "tareas")
        self.assertEqual(ahora.n, 5)
        self.assertNotEqual(ahora.serie, antes.serie)
        # el 3 de antes existe en la cuenta nueva, pero no es el mismo 3
        r = cambios.desde(self.estado, "tareas", antes.n, serie=antes.serie)
        self.assertTrue(r.todo)
        self.assertIn("de nuevo", r.motivo)

    def test_mas_de_lo_que_vale_la_pena_seguir(self):
        self.anotar(30)
        self.assertTrue(cambios.desde(self.estado, "tareas", 0, tope=10).todo)

    def test_los_numeros_de_todas(self):
        self.anotar(2)
        cambios.anotar(self.estado, "hilos", "hilo:Faro")
        cambios.recibir(self.estado, "puerto", "tareas", "abc", [{"n": 7}], completa=True)
        hay = {k: m.n for k, m in cambios.numeros(self.estado).items()}
        self.assertEqual(hay, {"tareas": 2, "hilos": 1, "tareas@puerto": 7})
        self.assertEqual(set(cambios.numeros(self.estado, propios=True)), {"tareas", "hilos"})


class LoDeOtraMaquina(ConEstado):
    def recibir(self, *ns, serie="abc", **k):
        return cambios.recibir(self.estado, "puerto", "tareas", serie,
                               [{"n": n, "direccion": f"tarea:T{n}", "que": "crear"} for n in ns], **k)

    def copia(self) -> list[int]:
        return [x["n"] for x in cambios.desde(self.estado, "tareas", cambios_desde(self), maquina="puerto").cambios]

    def test_lleva_el_numero_de_origen(self):
        self.recibir(1, 2)
        self.assertEqual(self.recibir(2, 3).nuevos, 1)  # lo repetido se ignora
        self.assertEqual(self.copia(), [1, 2, 3])
        self.assertEqual(str(cambios.ultimo(self.estado, "tareas", "puerto")), "3:abc")
        self.assertEqual(cambios.ultimo(self.estado, "tareas").n, 0)  # lo de aquí no se mezcla

    def test_un_hueco_se_pide_y_no_se_guarda_a_medias(self):
        self.recibir(1, 2)
        r = self.recibir(5, 6, hasta=6)
        self.assertEqual((r.nuevos, r.falta_desde), (0, 2))
        self.assertEqual(self.copia(), [1, 2])
        self.assertEqual(self.recibir(3, 4, 5, 6, hasta=6).nuevos, 4)
        self.assertEqual(self.copia(), [1, 2, 3, 4, 5, 6])

    def test_si_el_origen_no_puede_dar_lo_que_falta_la_copia_empieza_de_nuevo(self):
        self.recibir(1, 2)
        self.assertEqual(self.recibir(50, 51, completa=True).nuevos, 2)
        self.assertEqual(self.copia(), [50, 51])
        self.assertTrue(cambios.desde(self.estado, "tareas", 2, serie="abc", maquina="puerto").todo)

    def test_el_origen_que_empezo_de_nuevo(self):
        self.recibir(1, 2, 3)
        self.assertEqual(self.recibir(1, serie="xyz").nuevos, 1)
        r = cambios.desde(self.estado, "tareas", 3, serie="abc", maquina="puerto")
        self.assertTrue(r.todo)
        self.assertEqual((r.hasta, r.serie), (1, "xyz"))

    def test_ida_y_vuelta_con_el_mensaje_del_bus(self):
        otra = self.estado / "otra"
        for i in range(4):
            cambios.anotar(otra, "tareas", f"tarea:T{i}", "crear")
        m = json.loads(json.dumps(cambios.mensaje(otra, "puerto", "tareas", 0)))
        self.assertEqual(cambios.recibir_mensaje(self.estado, "tareas", m).nuevos, 4)
        self.assertEqual(cambios.ultimo(self.estado, "tareas", "puerto"), cambios.ultimo(otra, "tareas"))
        self.assertIsNone(cambios.mensaje(otra, "puerto", "tareas", 4))

    def test_lo_que_falta_se_contesta_desde_el_numero_o_desde_donde_se_pueda(self):
        self.anotar(5)
        serie = cambios.ultimo(self.estado, "tareas").serie
        r = cambios.para_enviar(self.estado, "tareas", 3, serie)
        self.assertEqual(([c["n"] for c in r["cambios"]], r["completa"]), ([4, 5], False))
        r = cambios.para_enviar(self.estado, "tareas", 3, "otra-serie")
        self.assertEqual(([c["n"] for c in r["cambios"]], r["completa"]), ([1, 2, 3, 4, 5], True))
        self.assertFalse(cambios.para_enviar(self.estado, "hilos", 0)["ok"])

    def test_una_maquina_con_un_telar_de_antes_se_numera_aqui(self):
        for _ in range(2):
            cambios.recibir_mensaje(self.estado, "tareas", {"de": "puerto", "cuando": "2026-01-01"})
        self.assertEqual(str(cambios.ultimo(self.estado, "tareas", "puerto")), f"2:{cambios.SIN_NUMERO}")
        # y cuando se actualiza, sus números mandan
        self.recibir(1)
        self.assertEqual(str(cambios.ultimo(self.estado, "tareas", "puerto")), "1:abc")

    def test_un_mensaje_que_no_se_entiende_no_ensucia_la_copia(self):
        self.recibir(1)
        cambios.recibir(self.estado, "puerto", "tareas", "abc", [{"n": "dos"}, {"n": True}, "x", None, {"n": -1}])
        self.assertEqual(self.copia(), [1])
        with self.assertRaises(cambios.ErrorDeCambios):
            cambios.recibir(self.estado, "../puerto", "tareas", "abc", [{"n": 2}])


def cambios_desde(prueba: ConEstado) -> int:
    """El número anterior al primero que guarda la copia."""
    crudo = prueba.archivo(maquina="puerto").read_text(encoding="utf-8").splitlines()
    return json.loads(crudo[0])["n"] - 1


if __name__ == "__main__":
    unittest.main()
