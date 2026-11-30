"""El estado propio (telar.estado_propio): el que la persona escribió en el documento manda en `telar proyectos`, en el
objeto `proyecto:<ruta>` y en el plazo de `telar fechas`; lo que dice la fuente queda a la vista. Con un repositorio de
juguete y una fuente de plazos de mentira (un programa que imprime fechas)."""

from __future__ import annotations

import io
import json
import os
import tempfile
from contextlib import redirect_stdout
from datetime import date
from pathlib import Path

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import campos, estado_propio

PERFIL = """version: 1
nombre: taller
arquetipos:
  proyecto:
    ruta: "proyectos/*/"
    documento: README.md
    campos:
      estado:
        tipo: lista
        nombre: estado a mano
        valores: [por partir, en ejecución, pausado, terminado, cerrado]
        sinonimos: { activo: en ejecución }
        vacio: el de la oficina
        desde: estado_desde
      estado_por: { tipo: texto, nombre: por qué, vacio: sin razón }
      plazo: { tipo: fecha, nombre: plazo a mano, vacio: el de la oficina, desde: plazo_desde }
      gestor: { tipo: persona, en: "{campo:Gestor}", manda: la oficina }
    secciones:
      titulo: { tipo: linea, encabezado: '^#\\s+(.+)$' }
      campos: { tipo: tabla, encabezado: '^##\\s+Ficha' }
  nota:
    ruta: "notas/*/"
    documento: README.md
    campos:
      plazo: { tipo: fecha, vacio: sin plazo }
    secciones:
      titulo: { tipo: linea, encabezado: '^#\\s+(.+)$' }
      campos: { tipo: tabla, encabezado: '^##\\s+Ficha' }
"""


def readme(titulo: str, fm: str = "", estado: str = "Activo · oficina: desarrollo") -> str:
    return f"---\nnumero: 7\n{fm}---\n\n# {titulo}\n\n## Ficha\n\n| Campo | Valor |\n|---|---|\n| Estado | {estado} |\n| Fin | 2026-11-23 |\n"


class ElEstadoPropio(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.raiz = Path(self.tmp.name) / "taller"
        (self.raiz / ".telar").mkdir(parents=True)
        (self.raiz / ".telar" / "perfil.yaml").write_text(PERFIL)
        docs = {
            # dos carpetas con el mismo número en la oficina (el mismo plazo): solo la primera se terminó a mano
            "proyectos/taller-a": readme("Taller A", "estado: terminado\nestado_desde: 2026-11-26\n"),
            "proyectos/taller-b": readme("Taller B"),
            # en ejecución a mano, y la oficina también lo tiene en curso: calza
            "proyectos/muelle": readme("Muelle", "estado: activo\n"),
            # pausado a mano, por una razón; su plazo dice otra cosa que no es un vencimiento
            "proyectos/molino": readme("Molino", "estado: pausado\nestado_desde: 2026-11-01\nestado_por: el cliente pidió parar\n"),
            # solo el plazo a mano, más tarde que el de la oficina: ya no venció
            "proyectos/faro": readme("Faro", "plazo: 2099-12-20\nplazo_desde: 2026-11-26\n"),
            # en ejecución y con un plazo a mano que ya pasó: venció, por el suyo
            "proyectos/puente": readme("Puente", "estado: en ejecución\nplazo: 2026-01-15\n"),
            # terminado y con un plazo a mano que ya pasó: no avisa
            "proyectos/aljibe-viejo": readme("Aljibe viejo", "estado: terminado\nplazo: 2026-01-15\n"),
            # la oficina no le da plazo: va uno a mano
            "proyectos/huerta": readme("Huerta", "plazo: 2099-03-01\nplazo_desde: 2026-11-20\n"),
            # sin plazo: lo que dice la fila Estado de su documento
            "proyectos/aljibe": readme("Aljibe", "estado: terminado\n", estado="Por partir"),
            # un arquetipo sin estado propio: «estado:» y «plazo:» en su frontmatter no corrigen nada
            "notas/libreta": readme("Libreta", "estado: terminado\nplazo: 2026-01-15\n"),
        }
        for ruta, texto in docs.items():
            (self.raiz / ruta).mkdir(parents=True)
            (self.raiz / ruta / "README.md").write_text(texto)
        plazos = [
            {"titulo": "Oficina #7", "inicio": "2026-10-19", "fin": "2026-11-23", "clase": "plazo", "estado": "en-curso",
             "proyecto": p, "etapa": "desarrollo", "avance": 0.5, "aviso": "venció el 23-nov", "fuente": "oficina:7"}
            for p in ("proyectos/taller-a", "proyectos/taller-b", "proyectos/muelle", "proyectos/faro", "proyectos/puente",
                      "proyectos/aljibe-viejo")
        ] + [{"titulo": "Oficina #9", "inicio": "2026-10-01", "fin": "2027-01-30", "clase": "plazo", "estado": "en-curso",
              "proyecto": "proyectos/molino", "etapa": "inicio", "avance": 0.25, "aviso": "sin gestor", "fuente": "oficina:9"}]
        archivo = Path(self.tmp.name) / "plazos.json"
        archivo.write_text(json.dumps(plazos))
        guion = Path(self.tmp.name) / "plazos"
        guion.write_text(f"#!/bin/sh\ncat '{archivo}'\n")
        guion.chmod(0o755)
        config = Path(self.tmp.name) / "config.toml"
        config.write_text(f'[proveedores.oficina]\ncomo = "fechas"\ntipo = "comando"\ncomando = ["{guion}"]\n')
        os.environ["TELAR_RAIZ"] = str(self.raiz)
        os.environ["TELAR_CONFIG"] = str(config)

    def correr(self, *argv):
        from telar import cli

        salida = io.StringIO()
        with redirect_stdout(salida):
            codigo = cli.main(list(argv))
        self.assertEqual(codigo, 0, salida.getvalue())
        return json.loads(salida.getvalue())

    def proyectos(self) -> dict[str, dict]:
        d = self.correr("proyectos", "--json")
        self.assertEqual(d["fallas"], [])
        return {u["ruta"]: u for u in d["proyectos"]}

    def test_el_propio_manda_y_lo_de_la_fuente_queda_a_la_vista(self):
        a = self.proyectos()["proyectos/taller-a"]
        self.assertEqual(a["estado"], "Terminado")
        self.assertEqual(a["estado_propio"], {"valor": "terminado", "nombre": "terminado", "clase": "terminada",
                                              "desde": "2026-11-26", "por": "", "calza": False, "fuente": "la oficina",
                                              "dice": "desarrollo, venció el 23-nov"})
        self.assertEqual(a["estado_completo"], "Terminado · a mano desde 2026-11-26 · la oficina dice: desarrollo, venció el 23-nov")
        self.assertEqual(a["estado_fuente"], {"quien": "la oficina", "estado": "Activo", "completo": "Activo · oficina: desarrollo",
                                              "clase": "curso", "dice": "desarrollo, venció el 23-nov", "aviso": "venció el 23-nov"})

    def test_terminado_a_mano_deja_de_avisar_que_vencio(self):
        a = self.proyectos()["proyectos/taller-a"]
        self.assertEqual(a["plazo"]["aviso"], "")
        self.assertEqual(a["plazo"]["aviso_fuente"], "venció el 23-nov")
        # también en `telar fechas`: lo que dibuja un Gantt
        f = self.correr("fechas", "--proyecto", "proyectos/taller-a", "--json")["fechas"]
        plazo = next(x for x in f if x["clase"] == "plazo")
        self.assertEqual((plazo["aviso"], plazo["aviso_fuente"], plazo["estado_propio"]), ("", "venció el 23-nov", "terminado"))

    def test_es_de_la_carpeta_y_no_contagia_a_la_del_mismo_numero(self):
        b = self.proyectos()["proyectos/taller-b"]
        self.assertNotIn("estado_propio", b)
        self.assertEqual((b["estado"], b["estado_completo"]), ("Activo", "Activo · oficina: desarrollo"))
        self.assertEqual(b["plazo"]["aviso"], "venció el 23-nov", "la otra sigue avisando")
        self.assertNotIn("aviso_fuente", b["plazo"])
        f = self.correr("fechas", "--proyecto", "proyectos/taller-b", "--json")["fechas"]
        plazo = next(x for x in f if x["clase"] == "plazo")
        self.assertEqual(plazo["aviso"], "venció el 23-nov")
        self.assertNotIn("estado_propio", plazo)

    def test_lo_que_calza_un_sinonimo_y_un_pausado_que_sigue_avisando_lo_demas(self):
        us = self.proyectos()
        muelle = us["proyectos/muelle"]
        self.assertEqual((muelle["estado_propio"]["valor"], muelle["estado_propio"]["calza"], muelle["estado"]),
                         ("en ejecución", True, "En ejecución"))
        self.assertEqual(muelle["estado_completo"], "En ejecución · a mano", "calza: no repite lo de la fuente")
        self.assertEqual(muelle["plazo"]["aviso"], "venció el 23-nov", "en ejecución a mano, su plazo sigue avisando")
        molino = us["proyectos/molino"]
        self.assertEqual((molino["estado_propio"]["clase"], molino["estado_propio"]["por"], molino["estado_propio"]["calza"]),
                         ("pausa", "el cliente pidió parar", False))
        self.assertEqual(molino["estado_completo"],
                         "Pausado · a mano desde 2026-11-01: el cliente pidió parar · la oficina dice: inicio, sin gestor")
        self.assertEqual(molino["plazo"]["aviso"], "sin gestor", "un pausado no calla lo que no cuadra")

    def test_sin_plazo_se_compara_con_su_documento_y_otro_arquetipo_no_lo_tiene(self):
        us = self.proyectos()
        aljibe = us["proyectos/aljibe"]
        self.assertIsNone(aljibe["plazo"])
        self.assertEqual((aljibe["estado"], aljibe["estado_propio"]["calza"], aljibe["estado_propio"]["dice"]),
                         ("Terminado", False, "Por partir"))
        libreta = us["notas/libreta"]
        self.assertNotIn("estado_propio", libreta)
        self.assertNotIn("estado_fuente", libreta)
        self.assertNotIn("plazo_propio", libreta)
        self.assertIsNone(libreta["plazo"], "un plazo de otro arquetipo no es un plazo a mano")

    def test_el_objeto_dice_el_propio(self):
        o = self.correr("objeto", "proyecto:proyectos/taller-a", "--json")
        self.assertEqual(o["estado"], "Terminado")
        self.assertIn("la oficina dice: desarrollo, venció el 23-nov", o["resumen"])

    def test_cambiar_el_campo_se_ve_en_la_proxima_lectura(self):
        from telar.cli import Contexto
        from telar.config import cargar

        ctx = Contexto(config=cargar())
        r = campos.cambiar_unidad(ctx, "proyectos/taller-b", "estado", "cerrado", diferido=False, hoy=date(2026, 11, 27))
        self.assertTrue(r["cambio"])
        us = self.proyectos()
        b, a = us["proyectos/taller-b"], us["proyectos/taller-a"]
        self.assertEqual((b["estado"], b["estado_propio"]["desde"], b["plazo"]["aviso"]), ("Cerrado", "2026-11-27", ""))
        self.assertEqual(a["estado_propio"]["valor"], "terminado", "la otra queda como estaba")


    def plazo_de(self, ruta: str) -> dict:
        f = self.correr("fechas", "--proyecto", ruta, "--json")["fechas"]
        return next(x for x in f if x["clase"] == "plazo")

    def test_el_plazo_a_mano_manda_sobre_el_de_la_oficina(self):
        faro = self.proyectos()["proyectos/faro"]
        self.assertEqual((faro["plazo"]["fin"], faro["plazo"]["fin_fuente"], faro["plazo"]["aviso"], faro["plazo"]["aviso_fuente"]),
                         ("2099-12-20", "2026-11-23", "", "venció el 23-nov"), "más tarde que el de la oficina: ya no venció")
        self.assertEqual(faro["plazo_propio"], {"fin": "2099-12-20", "desde": "2026-11-26", "calza": False,
                                                "fuente": "la oficina", "dice": "23-nov"})
        self.assertEqual(faro["plazo_fuente"]["fin"], "2026-11-23", "lo de la oficina, a la vista")
        self.assertEqual(faro["plazo_fuente"]["aviso"], "venció el 23-nov")
        self.assertNotIn("estado_propio", faro, "un plazo a mano no es un estado a mano")
        plazo = self.plazo_de("proyectos/faro")
        self.assertEqual((plazo["fin"], plazo["fin_fuente"], plazo["aviso"], plazo["plazo_propio"]),
                         ("2099-12-20", "2026-11-23", "", "2099-12-20"), "también en telar fechas (el gantt)")
        # la del mismo número de la oficina, sin plazo a mano, sigue con el suyo
        b = self.proyectos()["proyectos/taller-b"]
        self.assertEqual((b["plazo"]["fin"], b["plazo"]["aviso"]), ("2026-11-23", "venció el 23-nov"))
        self.assertNotIn("plazo_propio", b)
        self.assertEqual(b["plazo_fuente"]["fin"], "2026-11-23")

    def test_un_plazo_a_mano_que_paso_vence_salvo_que_este_terminado(self):
        us = self.proyectos()
        puente, viejo = us["proyectos/puente"], us["proyectos/aljibe-viejo"]
        self.assertEqual((puente["plazo"]["fin"], puente["plazo"]["aviso"]), ("2026-01-15", "venció el 15-ene"))
        self.assertTrue(puente["plazo_propio"]["calza"] is False and puente["estado_propio"]["calza"])
        self.assertEqual((viejo["plazo"]["fin"], viejo["plazo"]["aviso"]), ("2026-01-15", ""), "terminado: no avisa")

    def test_sin_plazo_de_la_oficina_va_uno_a_mano(self):
        huerta = self.proyectos()["proyectos/huerta"]
        self.assertEqual((huerta["plazo"]["inicio"], huerta["plazo"]["fin"], huerta["plazo"]["fuente"]), ("2026-11-20", "2099-03-01", "a mano"))
        self.assertIsNone(huerta["plazo_fuente"])
        self.assertEqual((huerta["plazo_propio"]["calza"], huerta["plazo_propio"]["dice"]), (True, ""), "nada que contradiga")
        plazo = self.plazo_de("proyectos/huerta")
        self.assertEqual((plazo["clase"], plazo["fuente"], plazo["fin"]), ("plazo", "a mano", "2099-03-01"))

    def test_cambiar_el_plazo_se_ve_en_la_proxima_lectura(self):
        from telar.cli import Contexto
        from telar.config import cargar

        ctx = Contexto(config=cargar())
        campos.cambiar_unidad(ctx, "proyectos/taller-b", "plazo", "2099-01-31", diferido=False, hoy=date(2026, 11, 27))
        b = self.proyectos()["proyectos/taller-b"]
        self.assertEqual((b["plazo"]["fin"], b["plazo"]["aviso"], b["plazo_propio"]["desde"]), ("2099-01-31", "", "2026-11-27"))
        self.assertEqual(self.proyectos()["proyectos/taller-a"]["plazo"]["fin"], "2026-11-23", "la otra queda como estaba")


class LasPiezas(Prueba):
    def test_que_dice_la_fuente_por_su_plazo(self):
        hoy = date(2026, 11, 26)
        pl = {"inicio": "2026-10-01", "fin": "2026-11-23", "estado": "en-curso", "etapa": "desarrollo", "aviso": "venció el 23-nov"}
        self.assertEqual(estado_propio.segun_fuente(pl, "", "", hoy), {"clase": "curso", "dice": "desarrollo, venció el 23-nov",
                                                                       "aviso": "venció el 23-nov"})
        self.assertEqual(estado_propio.segun_fuente({**pl, "inicio": "2026-12-01", "etapa": "", "aviso": ""}, "", "", hoy)["clase"], "preparacion")
        self.assertEqual(estado_propio.segun_fuente({**pl, "estado": "hecho", "etapa": ""}, "", "", hoy)["dice"], "hecho, venció el 23-nov")
        self.assertEqual(estado_propio.segun_fuente({**pl, "estado": "cancelado"}, "", "", hoy)["clase"], "descartada")
        self.assertEqual(estado_propio.segun_fuente(None, "", "", hoy)["clase"], "", "sin nada que se entienda, no contradice")

    def test_calza_por_la_clase(self):
        self.assertTrue(estado_propio.calza({"clase": "terminada"}, {"clase": "terminada"}))
        self.assertFalse(estado_propio.calza({"clase": "terminada"}, {"clase": "curso"}))
        self.assertTrue(estado_propio.calza({"clase": "terminada"}, {"clase": ""}))

    def test_sin_vencido_deja_lo_demas(self):
        self.assertEqual(estado_propio.sin_vencido("venció el 23-nov · sin gestor"), "sin gestor")
        self.assertEqual(estado_propio.sin_vencido("venció el 23-nov"), "")
