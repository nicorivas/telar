"""Una rutina (telar.tipos.rutina): su archivo, byte a byte, y la cuenta que dice cómo está, por cadencia."""

from __future__ import annotations

import unittest
from datetime import date, datetime

import comun  # noqa: F401 - pone src/ en el camino y aísla la prueba

from telar.tipos import rutina
from telar.tipos.rutina import ARCHIVO, Cada, Evidencia, Rutina, calcular, la_cadencia, la_prueba
from telar.tipos.tarea import ErrorDeAccion, ErrorDePedido

TEXTO = """---
nombre: Resumen del mes
cada: mes   # el primer día hábil, si se puede
quien: Ana Pérez
# un comentario suelto
prepara: skill:resumen
prueba: archivo resumenes/{mes}-*.md
sala: "norte: 2"
desde: 2026-11-01
---
Qué se hace.

Y qué no dice la prueba.

## Historia
- 2026-11-01 [creada] a mano
"""

#: un lunes
HOY = date(2026, 12, 28)


def dia(texto: str) -> date:
    return date.fromisoformat(texto)


def ev(*dias: str) -> list[Evidencia]:
    return [Evidencia(dia(d), dia(d), f"archivo:{d}") for d in dias]


def el(texto: str):
    return lambda: datetime.fromisoformat(f"{texto} 10:00")


def r(cada: str, desde: str = "2026-12-01", *historia: str, prueba: str = "archivo x/{fecha}.md", **mas) -> Rutina:
    return Rutina(id="x", nombre="X", cada=cada, desde=desde, prueba=prueba, historia=list(historia), **mas)


def estados(c) -> dict[str, str]:
    return {p.clave: p.estado for p in c.periodos}


class ElArchivo(unittest.TestCase):
    def test_leer_y_escribir_sin_cambios_da_los_mismos_bytes(self):
        sin_final = TEXTO.rstrip("\n")
        etiqueta = TEXTO.replace("archivo resumenes/{mes}-*.md", "tarea #resumen   # la de enviarlo")
        for texto in (TEXTO, sin_final, TEXTO.replace("\n", "\r\n"), "\ufeff" + TEXTO, etiqueta, "---\nnombre: X\n---\n", "sin encabezado\n"):
            x = ARCHIVO.leer(texto, "resumen")
            self.assertEqual(ARCHIVO.escribir(texto, x, x), texto)

    def test_lo_que_lee(self):
        x = ARCHIVO.leer(TEXTO, "resumen")
        self.assertEqual((x.id, x.nombre, x.cada, x.quien, x.prepara, x.prueba, x.desde, x.mundo),
                         ("resumen", "Resumen del mes", "mes", "Ana Pérez", "skill:resumen", "archivo resumenes/{mes}-*.md", "2026-11-01", ""))
        self.assertEqual((x.otros, x.historia), ({"sala": "norte: 2"}, ["2026-11-01 [creada] a mano"]))
        self.assertTrue(x.cuerpo.startswith("Qué se hace.") and x.cuerpo.endswith("la prueba."))

    def test_un_cambio_toca_solo_sus_lineas(self):
        x = ARCHIVO.leer(TEXTO, "resumen")
        nuevo = ARCHIVO.escribir(TEXTO, x, rutina.editar(x, cada="lunes", mundo="trabajo", reloj=el("2026-12-28")))
        antes, despues = TEXTO.splitlines(), nuevo.splitlines()
        self.assertEqual([a for a in antes if a not in despues], ["cada: mes   # el primer día hábil, si se puede"])
        self.assertEqual([d for d in despues if d not in antes], [
            "cada: lunes   # el primer día hábil, si se puede", "mundo: trabajo",
            "- 2026-12-28 [cadencia] mes → lunes, desde 2026-12-28", "- 2026-12-28 [cambio] mundo: — → trabajo"])
        y = ARCHIVO.leer(TEXTO.replace("\n", "\r\n"), "resumen")
        crlf = ARCHIVO.escribir(TEXTO.replace("\n", "\r\n"), y, rutina.pausar(y, "feriado", reloj=el("2026-12-28")))
        self.assertEqual(crlf, (TEXTO + "- 2026-12-28 [pausada] feriado\n").replace("\n", "\r\n"))

    def test_la_etiqueta_de_una_tarea_no_es_un_comentario(self):
        for escrita in ("tarea #resumen-mes", '"tarea #resumen-mes"', "tarea #resumen-mes   # la de enviarlo"):
            texto = TEXTO.replace("archivo resumenes/{mes}-*.md", escrita)
            x = ARCHIVO.leer(texto)
            self.assertEqual(x.prueba, "tarea #resumen-mes")
            for nueva in ("tarea #otra", "linea bitacora.md", ""):
                y = rutina.editar(x, prueba=nueva)
                escrito = ARCHIVO.escribir(texto, x, y)
                self.assertEqual(ARCHIVO.leer(escrito), y, escrito)
                self.assertEqual(len(escrito.splitlines()), len(texto.splitlines()) + 1)

    def test_una_nueva_se_relee_igual(self):
        x = Rutina(id="a", nombre="Plan: el del día", cada="día hábil", prueba="tarea #plan", cuerpo="Algo.", historia=["2026-12-01 [creada]"])
        self.assertEqual(ARCHIVO.leer(ARCHIVO.nuevo(x), "a"), x)


class CadaCuanto(unittest.TestCase):
    def test_las_que_entiende(self):
        for texto, cada in {"día hábil": Cada("habil"), "Dia habil": Cada("habil"), "lunes": Cada("dia", 0), "miercoles": Cada("dia", 2),
                            "14 días": Cada("dias", 14), "1 día": Cada("dias", 1), "semana": Cada("semana"), "mes": Cada("mes"),
                            "trimestre": Cada("trimestre"), 'calendario "Daily del área"': Cada("calendario", serie="Daily del área")}.items():
            self.assertEqual(la_cadencia(texto), cada, texto)
        for texto in ("", "a veces", "0 días", "quincena"):
            with self.assertRaises(ErrorDePedido):
                la_cadencia(texto)

    def test_las_pruebas_que_comprueba_y_las_que_no(self):
        for texto in ("archivo x/{fecha}*.md", "linea bitacora.md", "resultado plan", "tarea #resumen"):
            self.assertEqual(la_prueba(texto).problema, "", texto)
        for texto in ('cita "1:1 Rafa" y nota x.md', "minuta reuniones/", 'comando ["horas"]', "magia x", "archivo x/y.md", "archivo ../{fecha}.md",
                      "linea /etc/hosts", "archivo", "tarea dos palabras"):
            self.assertTrue(la_prueba(texto).problema, texto)
        self.assertIsNone(la_prueba("  "))


class LaCuenta(unittest.TestCase):
    def estado(self, x: Rutina, evidencias=(), hoy: date = HOY, **k) -> str:
        return calcular(x, list(evidencias), hoy, **k).estado

    def test_un_dia_fijo_esta_atrasado_desde_el_dia_siguiente(self):
        lunes = r("lunes", "2026-12-21")
        self.assertEqual(self.estado(lunes, ev("2026-12-21")), "hoy")
        self.assertEqual(self.estado(lunes, ev("2026-12-21"), dia("2026-12-29")), "atrasada")
        # la prueba de cualquier día hasta el próximo lunes es la de ese lunes
        self.assertEqual(self.estado(lunes, ev("2026-12-30"), dia("2026-12-30")), "aldia")
        self.assertEqual(self.estado(lunes, ev("2026-12-27")), "hoy")
        self.assertEqual(self.estado(r("viernes", "2026-12-21"), ev("2026-12-25")), "semana")

    def test_dia_habil(self):
        x = r("día hábil", "2026-12-24")
        self.assertEqual(self.estado(x, ev("2026-12-24")), "atrasada")       # falta el viernes 25
        self.assertEqual(self.estado(x, ev("2026-12-26")), "hoy")            # la del sábado es la del viernes
        # hecha hoy está al día: que mañana vuelva a tocar no es «esta semana»
        self.assertEqual(self.estado(x, ev("2026-12-28")), "aldia")
        # la de mañana, ya lista, no salda la de hoy
        self.assertEqual(self.estado(x, ev("2026-12-25", "2026-12-29")), "hoy")
        c = calcular(x, ev("2026-12-28"), HOY)
        self.assertEqual(estados(c), {"2026-12-24": "falta", "2026-12-25": "falta", "2026-12-28": "hecha", "2026-12-29": "futura"})
        self.assertEqual((c.atrasos, c.ultima.a), ([], HOY))

    def test_una_ventana_vence_cuando_termina(self):
        for cada, estado, clave, fin, despues in (
                ("semana", "semana", "2026-W53", "2027-01-03", "2027-01-04"), ("mes", "mes", "2026-12", "2026-12-31", "2027-01-01"),
                ("trimestre", "trimestre", "2026-T4", "2026-12-31", "2027-01-01")):
            x = r(cada, "2026-12-28")
            c = calcular(x, [], HOY)
            self.assertEqual((c.estado, c.edicion.clave, c.edicion.vence), (estado, clave, dia(fin)))
            self.assertEqual(self.estado(x, [], dia(fin)), estado)
            self.assertEqual(self.estado(x, [], dia(despues)), "atrasada")
            self.assertEqual(self.estado(x, ev("2026-12-29"), dia("2026-12-30")), "aldia")

    def test_la_prueba_de_una_semana_o_de_un_mes(self):
        mes = Evidencia(dia("2026-12-01"), dia("2026-12-31"))
        self.assertEqual(self.estado(r("mes", "2026-12-01"), [mes]), "aldia")
        self.assertEqual(self.estado(r("trimestre", "2026-10-01"), [mes]), "aldia")
        self.assertEqual(self.estado(r("mes", "2026-11-01"), [mes]), "aldia")  # lo de después salda lo de antes
        semana = Evidencia(dia("2026-12-28"), dia("2027-01-03"))
        c = calcular(r("viernes", "2026-12-25"), [semana], HOY)
        self.assertEqual(estados(c), {"2026-12-25": "falta", "2027-01-01": "hecha", "2027-01-08": "futura"})
        # la semana que cruza el año es del mes en que cae su jueves
        self.assertEqual(estados(calcular(r("mes", "2026-12-01"), [semana], HOY))["2026-12"], "hecha")

    def test_cada_n_dias_desde_la_ultima_prueba(self):
        x = r("14 días", "2026-12-07")
        self.assertEqual(self.estado(x, [], dia("2026-12-07")), "hoy")
        self.assertEqual(self.estado(x, [], dia("2026-12-08")), "atrasada")
        self.assertEqual(self.estado(x, ev("2026-12-14")), "hoy")
        self.assertEqual(self.estado(x, ev("2026-12-14"), dia("2026-12-29")), "atrasada")
        self.assertEqual(self.estado(x, ev("2026-12-20")), "semana")
        self.assertEqual(self.estado(x, ev("2026-12-25")), "aldia")
        self.assertEqual(calcular(x, ev("2026-12-25"), HOY).edicion.clave, "2027-01-08")
        self.assertEqual(self.estado(r("1 día"), ev("2026-12-28")), "aldia")

    def test_antes_de_desde_no_se_pide_nada(self):
        for cada in ("día hábil", "lunes", "14 días", "semana", "mes"):
            c = calcular(r(cada, "2027-01-04"), [], HOY)
            self.assertEqual((c.estado, c.atrasos), ("porempezar", []), cada)
        # empieza a mitad de una ventana: esa se pide, y ninguna anterior
        self.assertEqual(estados(calcular(r("mes", "2026-11-17"), [], HOY)), {"2026-11": "falta", "2026-12": "pendiente", "2027-01": "futura"})
        # sin `desde`, desde el primer día de su historia; sin nada, hoy
        self.assertEqual(self.estado(r("lunes", "", "2026-12-22 [creada]")), "hoy")
        self.assertEqual(self.estado(r("lunes", "")), "hoy")

    def test_saltar_no_es_hacerla(self):
        x = rutina.saltar(r("lunes", "2026-12-21"), "2026-12-21", "feriado", reloj=el("2026-12-28"))
        self.assertEqual(x.historia[-1], "2026-12-28 [saltada] 2026-12-21 · feriado")
        c = calcular(x, [], HOY)
        self.assertEqual((c.estado, c.saltado.razon, estados(c)["2026-12-21"]), ("hoy", "feriado", "saltada"))
        self.assertIsNone(c.ultima)
        # no tapa uno anterior que sí se debía
        self.assertEqual(self.estado(rutina.saltar(r("lunes", "2026-12-14"), "2026-12-21", "feriado")), "atrasada")
        # en «N días», la siguiente es N días después de la saltada
        y = rutina.saltar(r("14 días", "2026-12-21"), "2026-12-21", "feriado")
        self.assertEqual(calcular(y, [], HOY).edicion.clave, "2027-01-04")
        with self.assertRaises(ErrorDePedido):
            rutina.saltar(x, "2026-12-28", " ")
        with self.assertRaises(ErrorDeAccion):
            rutina.saltar(x, "2026-12-21", "otra")

    def test_pausar_no_esconde_lo_que_ya_se_debia(self):
        x = rutina.pausar(r("lunes", "2026-12-07"), "vacaciones", reloj=el("2026-12-15"))
        c = calcular(x, ev("2026-12-07"), HOY)
        self.assertEqual((c.estado, [p.clave for p in c.atrasos]), ("atrasada", ["2026-12-14"]))
        self.assertEqual(estados(c), {"2026-12-07": "hecha", "2026-12-14": "falta", "2026-12-21": "pausada", "2026-12-28": "pausada",
                                      "2027-01-04": "pausada"})
        self.assertEqual(self.estado(x, ev("2026-12-14")), "pausada")
        with self.assertRaises(ErrorDeAccion):
            rutina.pausar(x)
        y = rutina.reanudar(x, reloj=el("2026-12-28"))
        self.assertEqual(self.estado(y, ev("2026-12-14")), "hoy")
        self.assertEqual(self.estado(y, ev("2026-12-14"), dia("2026-12-29")), "atrasada")
        with self.assertRaises(ErrorDeAccion):
            rutina.reanudar(y)

    def test_la_pausa_en_una_ventana_y_en_n_dias(self):
        mes = rutina.pausar(r("mes", "2026-11-01"), reloj=el("2026-11-20"))
        self.assertEqual(self.estado(mes), "pausada")
        self.assertEqual(estados(calcular(rutina.reanudar(mes, reloj=el("2026-12-10")), [], HOY)),
                         {"2026-11": "pausada", "2026-12": "pendiente", "2027-01": "futura"})
        n = rutina.pausar(r("14 días", "2026-12-01"), reloj=el("2026-12-10"))
        self.assertEqual(self.estado(n, ev("2026-12-01")), "pausada")
        self.assertEqual(self.estado(n), "atrasada")
        # le tocaba el 15, en la pausa: se pide el día en que se reanuda
        c = calcular(rutina.reanudar(n, reloj=el("2026-12-28")), ev("2026-12-01"), HOY)
        self.assertEqual((c.estado, c.edicion.clave), ("hoy", "2026-12-28"))

    def test_una_cadencia_nueva_no_reescribe_lo_anterior(self):
        x = rutina.editar(r("lunes", "2026-12-01"), cada="mes", reloj=el("2026-12-16"))
        self.assertEqual((x.cada, x.historia), ("mes", ["2026-12-16 [cadencia] lunes → mes, desde 2026-12-16"]))
        c = calcular(x, ev("2026-12-07"), HOY)
        # el lunes 14 ya se debía con la vieja; el 21 y el 28 ya no se piden
        self.assertEqual(estados(c), {"2026-12-07": "hecha", "2026-12-14": "falta", "2026-12": "hecha", "2027-01": "futura"})
        self.assertEqual((c.estado, [p.clave for p in c.atrasos]), ("atrasada", ["2026-12-14"]))
        self.assertEqual(self.estado(x, ev("2026-12-17")), "aldia")
        y = rutina.editar(r("mes", "2026-11-01"), cada="14 días", reloj=el("2026-12-16"))
        # noviembre faltó con la vieja; diciembre seguía corriendo cuando cambió, y lo pide la nueva
        self.assertEqual(estados(calcular(y, [], dia("2026-12-16"))), {"2026-11": "falta", "2026-12-16": "pendiente"})
        self.assertEqual(calcular(y, ev("2026-12-10"), HOY).edicion.clave, "2026-12-24")

    def test_sin_prueba_se_marca_a_mano_y_no_se_atrasa(self):
        x = r("viernes", "2026-12-01", prueba="")
        self.assertEqual(self.estado(x), "sinprueba")
        y = rutina.marcar(x, "2026-12-25", reloj=el("2026-12-28"))
        self.assertEqual(y.historia, ["2026-12-25 [hecha] a mano"])
        c = calcular(y, [], HOY)
        self.assertEqual((c.estado, c.atrasos, c.ultima.a, c.edicion.clave), ("sinprueba", [], dia("2026-12-25"), "2027-01-01"))
        for mal, error in (({"dia": "2026-12-25"}, ErrorDeAccion), ({"dia": "2026-12-30"}, ErrorDePedido), ({"dia": "ayer"}, ErrorDePedido)):
            with self.assertRaises(error):
                rutina.marcar(y, **mal, reloj=el("2026-12-28"))
        with self.assertRaises(ErrorDeAccion):
            rutina.marcar(r("viernes"))
        # si después se le pone una prueba, lo marcado sigue valiendo
        self.assertEqual(self.estado(rutina.editar(y, prueba="linea bitacora.md")), "semana")

    def test_lo_que_no_se_comprueba_no_cuenta_como_atrasado(self):
        c = calcular(r("lunes"), [], HOY, se_comprueba=False)
        self.assertEqual((c.estado, c.atrasos), ("sincomprobar", []))
        self.assertEqual(self.estado(r('calendario "Daily"')), "sincomprobar")
        self.assertEqual(self.estado(r("a veces")), "sincomprobar")

    def test_editar_revisa_lo_que_escribe(self):
        x = r("lunes")
        for campos in ({"cada": "a veces"}, {"desde": "mañana"}, {"nombre": ""}, {"prueba": "archivo x.md"}, {"color": "rojo"}):
            with self.assertRaises(ErrorDePedido):
                rutina.editar(x, **campos)
        self.assertEqual(rutina.editar(x, cada="lunes"), x)
        self.assertEqual(rutina.editar(x, prueba="minuta reuniones/").prueba, "minuta reuniones/")


if __name__ == "__main__":
    unittest.main()
