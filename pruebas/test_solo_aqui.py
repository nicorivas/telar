"""Lo que se hace en la página y no sube se dice en el momento (telar.solo_aqui): el contrato de la API, con un repositorio de
juguete y su remoto pelado. La página que lo muestra, `npm run prueba:solo-aqui`; lo que dice doctor, pruebas/test_git.py."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import campos, git, solo_aqui, temas
from telar import config as mod_config
from telar.cli import Contexto
from telar.decisiones import acciones
from telar.servicios import tipos as st

try:
    from fastapi.testclient import TestClient

    from telar import api
except ImportError:  # sin el extra «serve»
    api = None

#: el de verdad: `Prueba` lo parcha para que ninguna prueba lance un commit aparte
SUBIR = st.subir
PERFIL = """version: 1
nombre: casa
arquetipos:
  iniciativa:
    ruta: "iniciativas/*/"
    secciones:
      titulo: {tipo: linea, encabezado: '^#\\s+(.+)$'}
    campos:
      estado: {tipo: lista, valores: [idea, en curso], en: "{frontmatter:estado}"}
"""


def sh(carpeta: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(carpeta), *args], check=True, capture_output=True, text=True).stdout


@unittest.skipIf(api is None or not shutil.which("git"), "sin fastapi o sin git")
class SoloAqui(Prueba):
    def setUp(self):
        super().setUp()
        self.base = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.base, ignore_errors=True)
        origen, self.raiz, self.otra = self.base / "origen.git", self.base / "casa", self.base / "otra"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(origen)], check=True)
        for c in (self.raiz, self.otra):
            subprocess.run(["git", "clone", "-q", str(origen), str(c)], check=True, capture_output=True)
            sh(c, "config", "user.email", "x@x"), sh(c, "config", "user.name", "x"), sh(c, "checkout", "-q", "-b", "main")
        (self.raiz / "tareas").mkdir(), (self.raiz / ".telar").mkdir(), (self.raiz / "iniciativas" / "faro").mkdir(parents=True)
        for n in (1, 2):
            (self.raiz / "tareas" / f"T{n}.md").write_text(f"---\ntitulo: Tarea {n}\nestado: activa\n---\n")
        (self.raiz / "iniciativas" / "faro" / "README.md").write_text("---\nestado: idea\n---\n\n# Faro\n")
        (self.raiz / ".telar" / "perfil.yaml").write_text(PERFIL)
        sh(self.raiz, "add", "."), sh(self.raiz, "commit", "-qm", "inicio"), sh(self.raiz, "push", "-q", "-u", "origin", "main")
        sh(self.otra, "pull", "-q", "origin", "main"), sh(self.otra, "branch", "-q", "-u", "origin/main")
        ruta = self.base / "config.toml"
        ruta.write_text(f'raiz = "{self.raiz}"\nestado = "{self.base / "estado"}"\nsesion = "telar-pruebas-solo-aqui"\n'
                        f'[tipos.tarea]\ncarpeta = "{self.raiz / "tareas"}"\n')
        os.environ["TELAR_CONFIG"] = str(ruta)
        self.config = mod_config.cargar(ruta)
        self.addCleanup(campos.commitear_ya)
        self.lanzados: list[list[str]] = []
        abrir = subprocess.Popen
        for p in (mock.patch.object(api, "_refrescar", mock.AsyncMock()), mock.patch.object(api, "contexto", lambda: Contexto(self.config)),
                  mock.patch.object(st, "subir", SUBIR),
                  mock.patch.object(subprocess, "Popen", side_effect=lambda argv, *a, **k: self.lanzados.append(argv)
                                    if argv[1:3] == ["-m", "telar"] and k.get("start_new_session") else abrir(argv, *a, **k))):
            p.start()
            self.addCleanup(p.stop)
        self.c = TestClient(api.app)

    def terminar(self) -> None:
        """Los commits que se lanzaron aparte, que terminan ahora."""
        for argv in self.lanzados:
            subprocess.run(argv, capture_output=True, cwd=self.raiz,
                           env={**os.environ, "PYTHONPATH": str(Path(git.__file__).parents[1])})
        self.lanzados.clear()

    def hacer(self, ruta: str, cuerpo: dict) -> list[str]:
        r = self.c.post(ruta, json=cuerpo)
        self.assertEqual(r.status_code, 200, r.text)
        return [m for m in r.headers.get(solo_aqui.CABECERA, "").split(",") if m]

    def quedaron(self, marcas: list[str]) -> dict:
        r = self.c.get("/commits", params={"marcas": ",".join(marcas)})
        self.assertNotIn(solo_aqui.CABECERA, r.headers)
        return r.json()["commits"]

    def sube_otra(self, ruta: str, texto: str) -> None:
        (self.otra / ruta).write_text(texto)
        sh(self.otra, "commit", "-qam", "de la otra"), sh(self.otra, "push", "-q")

    def test_una_tarea_que_sube_y_una_que_choca(self):
        (m,) = self.hacer("/objetos/tarea:T1/acciones/completar", {"params": {"nota": "listo"}})
        self.assertEqual(self.quedaron([m]), {})  # en curso
        self.terminar()
        d = self.quedaron([m])[m]
        self.assertEqual((d["subido"], d["solo_aqui"], d["motivo"]), (True, False, ""))
        sh(self.otra, "pull", "-q")
        self.sube_otra("tareas/T2.md", "---\ntitulo: Otra cosa\nestado: descartada\n---\n")
        (m,) = self.hacer("/objetos/tarea:T2/acciones/completar", {"params": {"nota": "listo"}})
        self.terminar()
        d = self.quedaron([m])[m]
        self.assertEqual((d["estado"], d["subido"], d["solo_aqui"]), ("choque", False, True))
        self.assertEqual(d["motivo"], "choca con lo de arriba en tareas/T2.md")
        self.assertIn("T2", d["que"])

    def test_lo_sucio_de_otro_ya_no_la_deja_aqui(self):
        # lo que pasó: otra máquina cambió un README que aquí un hilo tenía sin commitear, y nada de la página subía
        self.sube_otra("iniciativas/faro/README.md", "---\nestado: en curso\n---\n\n# Faro\n")
        (self.raiz / "iniciativas" / "faro" / "README.md").write_text("a medias, de un hilo\n")
        (m,) = self.hacer("/objetos/tarea:T1/acciones/completar", {"params": {"nota": "listo"}})
        self.terminar()
        self.assertTrue(self.quedaron([m])[m]["subido"])
        self.assertEqual((self.raiz / "iniciativas" / "faro" / "README.md").read_text(), "a medias, de un hilo\n")

    def test_un_campo_dice_como_quedo_al_cerrarse_su_ventana(self):
        self.sube_otra("iniciativas/faro/README.md", "---\nestado: descartada\n---\n\n# Faro\n")
        (m,) = self.hacer("/objetos/proyecto:iniciativas/faro/campos/estado", {"valor": "en curso"})
        self.assertEqual(self.quedaron([m]), {})
        campos.commitear_ya()
        self.assertTrue(self.quedaron([m])[m]["solo_aqui"])
        self.assertEqual(self.quedaron([m])[m]["motivo"], "choca con lo de arriba en iniciativas/faro/README.md")

    def test_un_campo_sin_rama_de_arriba_queda_en_la_franja(self):
        sh(self.raiz, "branch", "--unset-upstream")
        self.hacer("/objetos/proyecto:iniciativas/faro/campos/estado", {"valor": "en curso"})
        campos.commitear_ya()
        (s,) = campos.subidas(self.config)
        self.assertEqual((s["estado"], s["detalle"]), ("sin-arriba", "su rama no tiene una de arriba"))

    def test_las_decisiones_y_los_comentarios_llevan_su_marca(self):
        with solo_aqui.juntar() as marcas:
            acciones.subir(self.raiz, [self.raiz / "tareas" / "T1.md"], "decisiones: x retirada")
            temas.subir_luego(self.config, espera=60, archivo=self.raiz / "tareas" / "T2.md", mensaje="comentarios: uno")
            temas.subir_luego(self.config, espera=60, archivo=self.raiz / "tareas" / "T2.md", mensaje="comentarios: dos")
        self.assertEqual(len(marcas), 3)
        self.assertEqual(self.lanzados[0][self.lanzados[0].index("--marca") + 1], marcas[0])
        (self.raiz / "tareas" / "T2.md").write_text("---\ntitulo: Dos\nestado: activa\n---\n")
        temas._commitear_lo_pendiente()  # uno solo por los dos, y contesta por las dos marcas
        self.assertEqual(sorted(self.quedaron(marcas)), sorted(marcas[1:]))

    def test_fuera_de_la_pagina_no_hay_marcas(self):
        st.aplicar(Contexto(self.config), "T1", "anotar", {"texto": "x"})
        self.assertNotIn("--marca", self.lanzados[0])
        self.assertEqual(self.lanzados[0][0], sys.executable)


if __name__ == "__main__":
    unittest.main()
