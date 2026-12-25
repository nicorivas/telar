"""El formato de una casilla: de quién es, lo que hereda del documento y lo que queda fuera de formato.

Una casilla dice de quién es (`- [ ] @Ana Pérez: …` o `@owner(…)`); si no lo dice, es del `responsable:` del
frontmatter de su documento, y la fila dice que lo heredó (`dueno_de: "documento"`). La que no se sabe de quién es, o
que solo copia una tarea que existe («T1: …»), queda fuera de formato, con su motivo (`fuera_de_formato`). Para el
proceso que las corrige, `telar pendientes --fuera-de-formato` y `--sin-marca`, también por la API.
"""

from __future__ import annotations

import contextlib
import io
import json
import os
import shutil
import tempfile
import unittest
import uuid
from pathlib import Path
from unittest import mock

from comun import EJEMPLO, Prueba  # noqa: E402  (pone src/ en el camino)

from telar import cli, lectura
from telar.ordenes import pendientes as orden_pendientes
from telar.perfil import PERFIL_MINIMO
from telar.proveedores import estado as prov_estado
from telar.servicios import tipos as servicio_tipos

DOCUMENTO = """---
titulo: Faro
responsable: "Ana Pérez"
---
# Faro

## Pendientes

- [ ] @Leo Ruiz: ajustar el giro
- [ ] medir el alcance @deadline(2026-12-20)
- [ ] T1: entregar el informe
- [ ] T2, T3: copiar dos tareas
- [ ] T999: una que no existe
- [x] desmontar la lámpara vieja
"""

SIN_RESPONSABLE = """# Molino

## Pendientes

- [ ] @owner(Leo Ruiz) aceitar el eje
- [ ] cambiar las aspas
"""


class Lectura(unittest.TestCase):
    """telar.lectura: el responsable del documento y lo que hereda cada casilla."""

    def pendientes(self, texto: str):
        return {p.texto: p for p in lectura.parsear(texto, PERFIL_MINIMO.arquetipos[0]).pendientes}

    def test_una_casilla_sin_marca_hereda_el_responsable_del_documento(self):
        p = self.pendientes(DOCUMENTO)
        self.assertEqual((p["medir el alcance"].dueno, p["medir el alcance"].dueno_de), ("Ana Pérez", "documento"))
        self.assertEqual(p["medir el alcance"].vence, "2026-12-20")

    def test_la_marca_de_la_linea_manda(self):
        p = self.pendientes(DOCUMENTO)
        self.assertEqual((p["ajustar el giro"].dueno, p["ajustar el giro"].dueno_de), ("Leo Ruiz", "linea"))

    def test_sin_responsable_en_el_documento_no_hereda_nada(self):
        p = self.pendientes(SIN_RESPONSABLE)
        self.assertEqual((p["aceitar el eje"].dueno, p["aceitar el eje"].dueno_de), ("Leo Ruiz", "linea"))
        self.assertEqual((p["cambiar las aspas"].dueno, p["cambiar las aspas"].dueno_de), ("", ""))

    def test_el_responsable_del_frontmatter(self):
        self.assertEqual(lectura.responsable_de("---\nresponsable: Ana Pérez\n---\n# x\n"), "Ana Pérez")
        self.assertEqual(lectura.responsable_de("---\nresponsable: '@Ana Pérez'\n---\n"), "Ana Pérez")
        self.assertEqual(lectura.responsable_de("---\nresponsable:\n---\n"), "")
        # anidado no es este, y fuera del frontmatter tampoco
        self.assertEqual(lectura.responsable_de("---\nequipo:\n  responsable: Ana\n---\n"), "")
        self.assertEqual(lectura.responsable_de("# x\n\nresponsable: Ana\n"), "")

    def test_el_proveedor_documento_tambien_hereda(self):
        """La ficha de fábrica se lee por el proveedor de estado `documento`: sus pendientes, igual."""
        e = prov_estado.Documento().desde_texto(DOCUMENTO)
        por_texto = {p.texto: p for p in e.pendientes}
        self.assertEqual(por_texto["medir el alcance"].dueno_de, "documento")
        self.assertEqual(por_texto["ajustar el giro"].dueno_de, "linea")


class Motivo(unittest.TestCase):
    """`motivo_fuera_de_formato`: por qué una fila no cumple el formato, en una frase corta."""

    TAREAS = frozenset({"T1", "T2", "T3", "T7", "T8"})

    def motivo(self, texto: str, dueno: str = "Ana", **fila) -> str:
        return orden_pendientes.motivo_fuera_de_formato({"texto": texto, "dueno": dueno, **fila}, self.TAREAS)

    def test_en_formato(self):
        self.assertEqual(self.motivo("revisar el contrato"), "")

    def test_sin_dueno(self):
        self.assertEqual(self.motivo("revisar el contrato", dueno=""), "no dice de quién es")

    def test_copia_de_una_tarea_que_existe(self):
        self.assertEqual(self.motivo("T1: revisar el contrato"), "copia la tarea T1")
        self.assertEqual(self.motivo("T2, T3: dos tareas"), "copia las tareas T2, T3")
        self.assertEqual(self.motivo("T7 y T8 — dos"), "copia las tareas T7, T8")
        self.assertEqual(self.motivo("T1 - otra forma"), "copia la tarea T1")

    def test_un_codigo_que_no_existe_o_que_no_abre_la_linea_no_es_copia(self):
        self.assertEqual(self.motivo("T999: no existe"), "")
        self.assertEqual(self.motivo("revisar lo de T1: después"), "")
        self.assertEqual(self.motivo("T1-2 no es un código"), "")
        # sin tareas conocidas, nada se da por copia
        self.assertEqual(orden_pendientes.motivo_fuera_de_formato({"texto": "T1: x", "dueno": "Ana"}, frozenset()), "")

    def test_lo_de_un_proveedor_no_es_una_casilla(self):
        self.assertEqual(self.motivo("T1: algo", dueno="", proveedor="tareas"), "")

    def test_las_tareas_de_un_proveedor_del_tipo_cuentan_como_existentes(self):
        filas = [{"texto": "T44: copiada", "dueno": "Ana", "proveedor": ""},
                 {"texto": "la tarea", "proveedor": "tareas", "direccion": "tarea:T44"}]
        orden_pendientes.con_formato(filas)
        self.assertEqual(filas[0]["fuera_de_formato"], "copia la tarea T44")
        self.assertNotIn("fuera_de_formato", filas[1])


class IdsDeTareas(unittest.TestCase):
    """telar.servicios.tipos.ids: los códigos de las tareas que existen, aquí o en otra máquina."""

    def setUp(self):
        servicio_tipos._IDS_ALLA.clear()
        self.addCleanup(servicio_tipos._IDS_ALLA.clear)

    def ctx(self, **tipo):
        from types import SimpleNamespace

        from telar.config import Tipo

        return SimpleNamespace(config=SimpleNamespace(tipos=(Tipo(clave="tarea", **tipo),)))

    def test_sin_el_tipo_ninguno(self):
        from types import SimpleNamespace

        self.assertEqual(servicio_tipos.ids(SimpleNamespace(config=SimpleNamespace(tipos=()))), frozenset())

    def test_aqui_los_archivos_abiertos_y_cerrados(self):
        d = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, d, ignore_errors=True)
        for nombre in ("T1", "T2", "README"):
            (d / f"{nombre}.md").write_text("---\ntitulo: x\n---\n", encoding="utf-8")
        self.assertEqual(servicio_tipos.ids(self.ctx(carpeta=str(d))), frozenset({"T1", "T2"}))

    def test_alla_se_piden_una_vez_y_sin_red_se_usa_lo_guardado(self):
        ctx = self.ctx(en="servidor")
        respuesta = {"tareas": [{"id": "T5", "titulo": "x", "version": "v"}]}
        with mock.patch.object(servicio_tipos, "_alla", return_value="servidor"), \
                mock.patch.object(servicio_tipos, "_pedir_alla", return_value=respuesta) as pedir:
            self.assertEqual(servicio_tipos.ids(ctx, red=False), frozenset(), "sin red y sin nada guardado: ninguno")
            self.assertEqual(servicio_tipos.ids(ctx), frozenset({"T5"}))
            self.assertEqual(servicio_tipos.ids(ctx), frozenset({"T5"}))
            self.assertEqual(servicio_tipos.ids(ctx, red=False), frozenset({"T5"}))
        self.assertEqual(pedir.call_count, 1, "guardados: no se piden de nuevo")
        self.assertEqual(pedir.call_args.kwargs["espera"], servicio_tipos.IDS_ESPERA)

    def test_alla_caida_no_se_reintenta_al_tiro(self):
        from telar.servicios import ErrorDeServicio

        ctx = self.ctx(en="servidor")
        with mock.patch.object(servicio_tipos, "_alla", return_value="servidor"), \
                mock.patch.object(servicio_tipos, "_pedir_alla", side_effect=ErrorDeServicio("no respondió", 502)) as pedir:
            self.assertEqual(servicio_tipos.ids(ctx), frozenset())
            self.assertEqual(servicio_tipos.ids(ctx), frozenset())
        self.assertEqual(pedir.call_count, 1)


class Orden(Prueba):
    """`telar pendientes`, `telar hoy` y `GET /pendientes` con un repositorio de juguete: el ejemplo, con un documento
    que declara su responsable y otro que no, y una carpeta de tareas con T1, T2 y T3."""

    def setUp(self):
        super().setUp()
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        raiz = self.tmp / "raiz"
        shutil.copytree(EJEMPLO, raiz)
        (raiz / "proyectos" / "faro" / "README.md").write_text(DOCUMENTO, encoding="utf-8")
        (raiz / "proyectos" / "molino" / "README.md").write_text(SIN_RESPONSABLE, encoding="utf-8")
        tareas = self.tmp / "tareas"
        tareas.mkdir()
        for i in (1, 2, 3):
            (tareas / f"T{i}.md").write_text(f"---\ntitulo: tarea {i}\n---\n", encoding="utf-8")
        config = self.tmp / "config.toml"
        config.write_text(f'[tipos.tarea]\ncarpeta = "{tareas}"\n', encoding="utf-8")
        for k, v in {"TELAR_ESTADO": str(self.tmp / "estado"), "TELAR_RAIZ": str(raiz), "TELAR_CONFIG": str(config),
                     "TELAR_SESION": f"telar-pruebas-{uuid.uuid4().hex[:8]}"}.items():
            p = mock.patch.dict(os.environ, {k: v})
            p.start()
            self.addCleanup(p.stop)

    def json_de(self, *argv: str) -> dict:
        salida, error = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(error):
            codigo = cli.main(list(argv))
        self.assertEqual(codigo, 0, error.getvalue())
        return json.loads(salida.getvalue())

    def filas(self, *argv: str) -> dict[str, dict]:
        return {f["texto"]: f for f in self.json_de("pendientes", "--json", *argv)["pendientes"]
                if f["ruta"] in ("proyectos/faro", "proyectos/molino")}

    def test_cada_fila_dice_de_quien_es_de_donde_lo_saco_y_si_cumple_el_formato(self):
        f = self.filas("--repo")
        self.assertEqual((f["ajustar el giro"]["dueno"], f["ajustar el giro"]["dueno_de"],
                          f["ajustar el giro"]["fuera_de_formato"]), ("Leo Ruiz", "linea", ""))
        self.assertEqual((f["medir el alcance"]["dueno"], f["medir el alcance"]["dueno_de"],
                          f["medir el alcance"]["fuera_de_formato"]), ("Ana Pérez", "documento", ""))
        self.assertEqual(f["T1: entregar el informe"]["fuera_de_formato"], "copia la tarea T1")
        self.assertEqual(f["T2, T3: copiar dos tareas"]["fuera_de_formato"], "copia las tareas T2, T3")
        self.assertEqual(f["T999: una que no existe"]["fuera_de_formato"], "", "T999 no existe: es del responsable")
        self.assertEqual(f["cambiar las aspas"]["fuera_de_formato"], "no dice de quién es")
        self.assertEqual(f["cambiar las aspas"]["dueno_de"], "")

    def test_fuera_de_formato_las_de_todas_las_unidades(self):
        f = self.filas("--fuera-de-formato")
        self.assertEqual(set(f), {"T1: entregar el informe", "T2, T3: copiar dos tareas", "cambiar las aspas"})
        self.assertTrue(all(x["fuera_de_formato"] for x in f.values()))

    def test_sin_marca_las_que_heredan(self):
        f = self.filas("--sin-marca")
        self.assertEqual(set(f), {"medir el alcance", "T1: entregar el informe", "T2, T3: copiar dos tareas",
                                  "T999: una que no existe"})
        self.assertTrue(all(x["dueno_de"] == "documento" for x in f.values()))

    def test_en_texto_dice_el_motivo(self):
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            self.assertEqual(cli.main(["pendientes", "--fuera-de-formato"]), 0)
        self.assertIn("copia la tarea T1", salida.getvalue())
        self.assertIn("no dice de quién es", salida.getvalue())

    def test_hoy_tambien_lo_dice(self):
        codigo, salida = 0, io.StringIO()
        with contextlib.redirect_stdout(salida):
            codigo = cli.main(["vincular", "proyectos/faro", "--hilo", "faro"])
        self.assertEqual(codigo, 0)
        filas = {f["texto"]: f for f in self.json_de("hoy", "--json", "--local")["pendientes"]}
        self.assertEqual(filas["T1: entregar el informe"]["fuera_de_formato"], "copia la tarea T1")
        self.assertEqual(filas["medir el alcance"]["dueno_de"], "documento")


if __name__ == "__main__":
    unittest.main()
