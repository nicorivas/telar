"""`scripts/suite-servidor`, sin servidor: en seco (`--dry-run`, qué órdenes arma) y contra un servidor de mentira (un
`ssh` que corre la orden aquí, en un hogar temporal), en un repositorio de juguete con una prueba de Python, los tipos,
lo compilado y dos prueba:* del CI, una que falla. Mira que copie lo que debe y no lo ignorado, que diga una línea por
parte con la salida acotada de lo que falló, que la segunda corrida reuse los entornos y que borre las carpetas de las
ramas que ya no existen (y no las que no son suyas).

La de verdad: `scripts/suite-servidor` (docs/desarrollar.md, «La suite»).
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import textwrap
import unittest
from pathlib import Path

import comun
from comun import RAIZ

SCRIPT = RAIZ / "scripts" / "suite-servidor"

SSH_FALSO = textwrap.dedent('''\
    #!{python}
    """ssh de mentira: se salta las opciones y el host, y corre la orden aquí, con HOME=FALSO_HOME y desde ahí."""
    import os, subprocess, sys
    args = sys.argv[1:]
    with open(os.environ["FALSO_LOG"], "a") as f:
        f.write(" ".join(args) + "\\n")
    i = 0
    while i < len(args) and args[i].startswith("-"):
        i += 2 if args[i] in ("-o", "-p", "-i", "-l", "-F", "-E") else 1
    orden = " ".join(args[i + 1:])
    casa = os.environ["FALSO_HOME"]
    sys.exit(subprocess.call(orden, shell=True, cwd=casa, env={{**os.environ, "HOME": casa}}))
''')

PAQUETE = {
    "name": "juguete", "version": "0.0.0", "private": True,
    "scripts": {
        "tipos": "node -e 0",
        "navegador": "node -e \"require('fs').writeFileSync('../src/telar/web/app.js', 'hecho\\n')\"",
        "prueba:a": "node -e 0",
        "prueba:b": "node -e \"console.log('se rompió la b'); process.exit(1)\"",
        "prueba:fuera-del-ci": "node -e 0",
    },
}
LOCK = {"name": "juguete", "version": "0.0.0", "lockfileVersion": 3, "requires": True,
        "packages": {"": {"name": "juguete", "version": "0.0.0"}}}


def git(repo: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, check=True).stdout.strip()


def armar_juguete(r: Path) -> Path:
    """Un repositorio de juguete con este script, una prueba de Python, la página y su CI, y algo ignorado."""
    (r / "scripts").mkdir(parents=True)
    shutil.copy2(SCRIPT, r / "scripts" / "suite-servidor")
    (r / "pyproject.toml").write_text('[project]\nname = "juguete"\nversion = "0"\ndependencies = []\n\n'
                                      '[project.optional-dependencies]\npruebas = []\n')
    (r / "pruebas").mkdir()
    (r / "pruebas" / "test_uno.py").write_text("import unittest\n\nclass Uno(unittest.TestCase):\n"
                                               "    def test_si(self):\n        self.assertTrue(True)\n")
    (r / "src" / "telar" / "web").mkdir(parents=True)
    (r / "src" / "telar" / "web" / "app.js").write_text("hecho\n")
    (r / "pagina").mkdir()
    (r / "pagina" / "package.json").write_text(json.dumps(PAQUETE, indent=1))
    (r / "pagina" / "package-lock.json").write_text(json.dumps(LOCK, indent=1))
    (r / ".github" / "workflows").mkdir(parents=True)
    (r / ".github" / "workflows" / "ci.yml").write_text("jobs:\n  pagina:\n    steps:\n"
                                                        "      - run: npm run prueba:a\n      - run: npm run prueba:b\n")
    (r / ".gitignore").write_text("ignorado/\n")
    (r / "ignorado").mkdir()
    (r / "ignorado" / "secreto.txt").write_text("no viaja\n")
    subprocess.run(["git", "init", "-q", "-b", "rama-de-juguete", str(r)], check=True)
    git(r, "add", "-A")
    git(r, "-c", "user.name=Prueba", "-c", "user.email=prueba@ejemplo.invalid", "commit", "-qm", "juguete")
    return r


class EnSeco(comun.Prueba):
    """En un repositorio de juguete: la copia de las pruebas en el servidor no es un repositorio de git."""

    def setUp(self):
        super().setUp()
        tmp = Path(tempfile.mkdtemp(prefix="suite-servidor-"))
        self.addCleanup(shutil.rmtree, tmp, True)
        self.repo = armar_juguete(tmp / "juguete")
        self.script = self.repo / "scripts" / "suite-servidor"

    def test_las_ordenes_sin_tuberias_y_con_lo_que_no_viaja(self):
        r = subprocess.run([sys.executable, str(self.script), "--dry-run", "--host", "otro"], capture_output=True,
                           text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        rsync = next(x for x in r.stdout.splitlines() if x.strip().startswith("1. "))
        ssh = next(x for x in r.stdout.splitlines() if x.strip().startswith("2. "))
        for fuera in ("--exclude=/.git", "--exclude=node_modules", "--exclude=__pycache__", "--exclude=/ignorado"):
            self.assertIn(fuera, rsync)
        self.assertIn("--delete", rsync)
        self.assertIn("otro:suite/", rsync)
        # una conexión propia, sin preguntar nada y con topes: la maestra de ~/.ssh/config colgaba a rsync
        for o in ("ControlPath=none", "BatchMode=yes", "ConnectTimeout=", "ServerAliveInterval="):
            self.assertIn(o, rsync)
            self.assertIn(o, ssh)
        self.assertIn("--en-servidor", ssh)
        self.assertIn("--tope 20", ssh)
        for todo in (rsync, ssh):
            self.assertNotIn("base64", todo)
            self.assertNotIn(" | ", todo)
        # todo: python, tipos, lo compilado y las prueba:* del CI
        partes = next(x for x in r.stdout.splitlines() if x.strip().startswith("partes:")).split()[1:]
        self.assertEqual(partes[:3], ["python", "tipos", "compilado"])
        self.assertEqual(partes[3:], ["prueba:a", "prueba:b"])

    def test_solo_una_parte(self):
        def partes(*a: str) -> list[str]:
            r = subprocess.run([sys.executable, str(self.script), "--dry-run", *a], capture_output=True, text=True,
                               timeout=60)
            self.assertEqual(r.returncode, 0, r.stderr)
            return next(x for x in r.stdout.splitlines() if x.strip().startswith("partes:")).split()[1:]

        self.assertEqual(partes("--solo-python"), ["python"])
        pagina = partes("--solo-pagina")
        self.assertEqual(pagina[:2], ["tipos", "compilado"])
        self.assertNotIn("python", pagina)
        self.assertEqual(partes("prueba:a", "tipos"), ["prueba:a", "tipos"])
        r = subprocess.run([sys.executable, str(self.script), "--dry-run", "nada"], capture_output=True, text=True,
                           timeout=60)
        self.assertEqual(r.returncode, 3)
        self.assertIn("no es una parte", r.stderr)


@unittest.skipUnless(shutil.which("rsync") and shutil.which("npm") and shutil.which("git"), "sin rsync, npm o git")
class ContraUnServidorDeMentira(comun.Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = Path(tempfile.mkdtemp(prefix="suite-servidor-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.casa = self.tmp / "servidor"
        self.casa.mkdir()
        self.repo = armar_juguete(self.tmp / "juguete")
        ssh = self.tmp / "ssh"
        ssh.write_text(SSH_FALSO.format(python=sys.executable))
        ssh.chmod(0o755)
        self.log = self.tmp / "ssh.log"
        self.entorno = {**os.environ, "TELAR_SUITE_SSH": str(ssh), "TELAR_SUITE_HOST": "falso",
                        "FALSO_HOME": str(self.casa), "FALSO_LOG": str(self.log)}

    def correr(self, *args: str) -> subprocess.CompletedProcess:
        return subprocess.run([sys.executable, str(self.repo / "scripts" / "suite-servidor"), *args], capture_output=True,
                              text=True, timeout=240, env=self.entorno, cwd=self.repo)

    def test_corre_reusa_y_limpia(self):
        # una carpeta de una rama de este repositorio que ya no existe, y otra que no es de esta orden
        suite = self.casa / "suite"
        (suite / "rama-borrada").mkdir(parents=True)
        (suite / "rama-borrada" / ".suite-servidor").write_text(json.dumps({"repo": "juguete", "rama": "rama-borrada"}))
        (suite / "ajena").mkdir()

        r = self.correr()
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)  # la prueba:b falla
        salida = r.stdout
        self.assertIn("rama-de-juguete @", salida)
        lineas = {x.split()[1]: x for x in salida.splitlines() if x.strip()[:1] in ("✓", "✗")}
        self.assertEqual(set(lineas), {"python", "tipos", "compilado", "prueba:*", "prueba:b"}, salida)
        self.assertTrue(lineas["python"].strip().startswith("✓"), salida)
        self.assertIn("unittest", lineas["python"])  # sin pytest en el venv del juguete
        self.assertTrue(lineas["compilado"].strip().startswith("✓"), salida)
        self.assertIn("1 de 2 pasaron", lineas["prueba:*"])
        self.assertTrue(lineas["prueba:b"].strip().startswith("✗"))
        self.assertIn("se rompió la b", salida)  # la salida acotada de lo que falló
        self.assertNotIn("prueba:fuera-del-ci", salida)
        self.assertIn("venv nuevo", salida)
        self.assertIn("node_modules nuevo", salida)
        self.assertIn("falso:~/suite/rama-de-juguete/registro/", salida)

        arbol = suite / "rama-de-juguete" / "arbol"
        self.assertTrue((arbol / "pruebas" / "test_uno.py").exists())
        self.assertFalse((arbol / "ignorado").exists(), "viajó lo que .gitignore ignora")
        self.assertFalse((arbol / ".git").exists())
        self.assertTrue((arbol / "pagina" / "node_modules").is_symlink())
        # la salida completa quedó allá
        [registro] = (suite / "rama-de-juguete" / "registro").iterdir()
        self.assertIn("se rompió la b", (registro / "prueba-b.log").read_text())
        # limpió la rama que ya no existe; lo que no es suyo, no
        self.assertFalse((suite / "rama-borrada").exists())
        self.assertTrue((suite / "ajena").exists())
        self.assertIn("rama-borrada", salida)
        # nada de tuberías por ssh: solo rsync y una orden
        ordenes = self.log.read_text().splitlines()
        self.assertEqual(len(ordenes), 2, ordenes)

        # la segunda: los mismos entornos, y lo borrado aquí se borra allá
        (self.repo / "pruebas" / "test_dos.py").write_text("import unittest\n\nclass Dos(unittest.TestCase):\n"
                                                           "    def test_si(self):\n        pass\n")
        r = self.correr("--solo-python")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("venv reusado", r.stdout)
        self.assertIn("con cambios sin commitear", r.stdout)
        self.assertIn("Ran 2 tests", r.stdout)
        self.assertEqual(len(list((suite / ".entornos").glob("py-*/"))), 1)
        (self.repo / "pruebas" / "test_dos.py").unlink()
        r = self.correr("python", "prueba:a")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("node_modules reusado", r.stdout)
        self.assertFalse((arbol / "pruebas" / "test_dos.py").exists())

    def test_sin_servidor_sale_con_3(self):
        self.entorno["TELAR_SUITE_SSH"] = str(self.tmp / "no-existe")
        r = self.correr("--solo-python")
        self.assertEqual(r.returncode, 3)
        self.assertIn("rsync", r.stdout)


class ElCI(comun.Prueba):
    #: las que el CI no corre: usan un navegador de verdad (sin él se saltan, enteras o en lo que importa)
    CON_NAVEGADOR = {"prueba:eventos", "prueba:editar", "prueba:fragmento", "prueba:html-comentarios",
                     "prueba:copiar-webkit", "prueba:abrir-webkit", "prueba:abrir-safari"}

    def test_corre_todas_las_de_la_pagina(self):
        """La suite del servidor saca su lista de ci.yml: una prueba:* que no está ahí no la corre nadie."""
        ci = (RAIZ / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
        hay = {x for x in json.loads((RAIZ / "pagina" / "package.json").read_text(encoding="utf-8"))["scripts"]
               if x.startswith("prueba:")}
        self.assertEqual(hay - set(re.findall(r"npm run (prueba:[\w-]+)", ci)), self.CON_NAVEGADOR)


if __name__ == "__main__":
    unittest.main()
