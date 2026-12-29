"""`scripts/medir.py`, sin red ni navegador: sus opciones, los nombres de las pantallas, que lo que da por sabido de la
página siga siendo cierto (los modos, las pestañas de fábrica, las vistas de un hilo, los atributos que aprieta) y
que limpie siempre: con un agent-browser y un `dev.py` de mentira que fallan o se cuelgan, no queda ni la página, ni
el navegador, ni su archivo de estado; y lo que dejó una corrida muerta, lo limpia la siguiente.

El ensayo de verdad (la página y Chromium) no corre aquí: `python3 scripts/medir.py todas -s .pantalla-barra -s
.franja` (docs/desarrollar.md, «Comprobar en el navegador»).
"""

from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import textwrap
import time
from pathlib import Path

import comun
from comun import RAIZ

_spec = importlib.util.spec_from_file_location("medir", RAIZ / "scripts" / "medir.py")
medir = importlib.util.module_from_spec(_spec)
sys.modules["medir"] = medir
_spec.loader.exec_module(medir)

PAGINA = RAIZ / "pagina" / "src"


def leer(ruta: Path) -> str:
    return ruta.read_text(encoding="utf-8")


class Opciones(comun.Prueba):
    def analizar(self, *argv: str):
        with contextlib.redirect_stderr(io.StringIO()):
            return medir.analizar(list(argv))

    def falla(self, *argv: str) -> str:
        err = io.StringIO()
        with contextlib.redirect_stderr(err), self.assertRaises(SystemExit):
            medir.analizar(list(argv))
        return err.getvalue()

    def test_selectores_estilos_y_ventana(self):
        o = self.analizar("calendario", "-s", ".pantalla-barra", "-s", ".franja", "-e", "height, padding-top", "-e=--x")
        self.assertEqual(o.selector, [".pantalla-barra", ".franja"])
        self.assertEqual(o.estilos, ["height", "padding-top", "--x"])
        self.assertEqual(o.ventana, medir.ESCRITORIO)
        self.assertFalse(o.telefono)
        self.assertEqual((o.paso, o.total), (10.0, 90.0))
        self.assertEqual(self.analizar("proyectos", "--captura", "--ventana", "1024x700").ventana, (1024, 700))
        self.assertEqual(self.analizar("proyectos", "--captura").captura, "")
        self.assertEqual(self.analizar("proyectos", "--captura", "/tmp/x").captura, "/tmp/x")
        self.assertIsNone(self.analizar("proyectos", "--js", "1").captura)

    def test_lo_que_no_va(self):
        self.assertIn("qué pantallas", self.falla("-s", ".x"))
        self.assertIn("qué medir", self.falla("proyectos"))
        self.assertIn("ANCHOxALTO", self.falla("proyectos", "-s", "a", "--ventana", "grande"))
        self.assertIn("not allowed", self.falla("proyectos", "-s", "a", "--ventana", "800x600", "--telefono"))
        self.assertIn("más que 0", self.falla("proyectos", "-s", "a", "--paso", "0"))
        self.assertIn("no es la clave de un modo", self.falla("modo:dos palabras", "-s", "a"))
        self.assertIn("la vista de un hilo", self.falla("hilo:Faro/mapa", "-s", "a"))
        self.assertIn("falta el nombre", self.falla("hilo:", "-s", "a"))
        self.assertIn("tipo:id", self.falla("obj:T84", "-s", "a"))

    def test_de_fabrica_datos_de_juguete(self):
        o = self.analizar("proyectos", "--captura")
        self.assertFalse(o.datos_reales)
        # arch: y ver:, lo de esta copia o del temporal; lo de la persona, solo con --datos-reales
        afuera = "/srv/otra-persona/notas.md"
        self.assertIn("--datos-reales", self.falla(f"arch:{afuera}", "--captura"))
        self.assertIn("--datos-reales", self.falla(f"ver:{afuera}", "--captura"))
        self.analizar(f"arch:{medir.RAIZ / 'README.md'}", "--captura")
        self.analizar(f"ver:{Path(tempfile.gettempdir()) / 'juguete' / 'x.html'}", "--captura")
        self.assertTrue(self.analizar(f"arch:{afuera}", "--captura", "--datos-reales").datos_reales)
        # una página que ya corre entra con la llave de la persona
        self.assertIn("--datos-reales", self.falla("proyectos", "-s", "a", "--url", "http://127.0.0.1:1"))
        self.analizar("proyectos", "-s", "a", "--url", "http://127.0.0.1:1", "--datos-reales")
        # la ayuda de la opción lo advierte
        ayuda = medir.analizador().format_help()
        self.assertRegex(" ".join(ayuda.split()), r"--datos-reales\s+OJO: la página con la configuración y los datos de verdad")

    def test_lista_no_pide_pantallas(self):
        o = self.analizar("--lista")
        self.assertTrue(o.lista)
        self.assertEqual(o.recorrido, [])


class Nombres(comun.Prueba):
    def nombres(self, *n: str, hilo: str = "") -> list[str]:
        return [p.nombre for p in medir.resolver(list(n), hilo)]

    def test_modos_sin_tildes_ni_mayusculas(self):
        # los de fábrica por su nombre; los de la configuración, con modo: («tactica» sola es la pestaña)
        self.assertEqual(self.nombres("TODO", "foco", "modo:Táctica", "modo:estrategia", "tactica"),
                         ["modo:todo", "modo:foco", "modo:tactica", "modo:estrategia", "pestana:tactica"])
        with self.assertRaises(ValueError):
            medir.resolver(["modo:no vale"])

    def test_pestanas_config_hilos_y_archivos(self):
        self.assertEqual(self.nombres("calendario", "táctica", "pestana:bloque:correo", "bloque:correo"),
                         ["pestana:calendario", "pestana:táctica", "pestana:bloque:correo", "pestana:bloque:correo"])
        self.assertEqual(self.nombres("config", "config:Modos", "dashboard"), ["config", "config:modos", "dashboard"])
        # sin vista, la conversación: la terminal le cambia el tamaño a la ventana de tmux del hilo
        self.assertEqual(self.nombres("hilo:Faro", "hilo:Faro/term", "hilo:Faro/Lectura"),
                         ["hilo:Faro/conv", "hilo:Faro/term", "hilo:Faro/lectura"])
        self.assertEqual(self.nombres("obj:tarea:T84"), ["obj:tarea:T84"])
        self.assertEqual(self.nombres("componentes:contexto"), ["componentes:contexto"])
        with self.assertRaises(ValueError):
            medir.resolver(["componentes:"])
        [arch] = medir.resolver(["arch:README.md"])
        self.assertTrue(Path(arch.valor).is_absolute())
        [ver] = medir.resolver(["ver:plan.html"])
        self.assertEqual((ver.tipo, Path(ver.valor).is_absolute()), ("ver", True))
        with self.assertRaises(ValueError):
            medir.resolver(["ver:"])

    def test_pestanas_ponen_todo_primero(self):
        self.assertEqual(self.nombres("pestanas"), ["modo:todo", "pestanas"])

    def test_todas(self):
        sin = self.nombres("todas")
        self.assertEqual(sin[:2], ["modo:todo", "pestanas"])
        self.assertIn("config", sin)
        self.assertTrue(any(n.startswith("arch:") and n.endswith("README.md") for n in sin))
        self.assertFalse(any(n.startswith("hilo:") for n in sin))
        # foco al final: muestra lo último que se miró
        self.assertEqual(sin[-1], "modo:foco")
        con = self.nombres("todas", hilo="Faro")
        self.assertEqual(con[-2:], ["hilo:Faro/conv", "modo:foco"])

    def test_cada_pantalla_sabe_llegar(self):
        for p in medir.resolver(["todas", "calendario", "config:modos", "hilo:Faro/term", "hilo:Faro/lectura", "obj:tarea:T1",
                                 "dashboard", "componentes:contexto"], "Faro"):
            if p.tipo == "pestanas":
                continue
            for telefono in (False, True):
                lista = medir.pasos(p, telefono, medir.ESCRITORIO)
                self.assertTrue(lista, p)
                for paso in lista:
                    self.assertIn(paso[0], ("js", "ab"))
        # en un laptop, la conversación de un hilo se abre angosta (sin montar la terminal) y se vuelve al ancho
        lista = medir.pasos(medir.Pantalla("hilo", "Faro", "conv"), False, (1440, 900))
        self.assertEqual(lista[0], ("ab", "set", "viewport", "390", "900"))
        self.assertEqual(lista[-2], ("ab", "set", "viewport", "1440", "900"))
        self.assertFalse(any(p[0] == "ab" for p in medir.pasos(medir.Pantalla("hilo", "Faro", "conv"), True, (1440, 900))))


class LoQueDeclaraLaPagina(comun.Prueba):
    """Lo que medir da por sabido de la página: si la página cambia, esto falla antes que el ensayo."""

    def test_los_modos(self):
        fuente = leer(PAGINA / "componentes" / "modos-mundos.ts")
        bloque = fuente[fuente.index("export const MODOS"):].split("];", 1)[0]
        self.assertEqual(tuple(re.findall(r"clave: '([^']+)'", bloque)), medir.MODOS)

    def test_las_pestanas_de_fabrica(self):
        fuente = leer(PAGINA / "vistas" / "dashboard" / "panel.ts")
        bloque = fuente[fuente.index("private todasLasPestanas"):].split("return todas;", 1)[0]
        claves = tuple(re.findall(r"^\s*\['([^']+)', '[^']*', '[^']*', '[^']*'\]", bloque, re.M))
        self.assertEqual(claves, medir.PESTANAS_DE_FABRICA)
        # «tareas» es la acción «revisar», la de su clave (medir la busca por su nombre, su clave o su acción)
        self.assertIn("['revisar', 'revisar', '', 'tareas']", bloque)

    def test_las_vistas_de_un_hilo(self):
        fuente = leer(PAGINA / "web" / "vistas-hilo.ts")
        self.assertEqual(tuple(re.findall(r"\{ clave: '([^']+)', nombre:", fuente)), medir.VISTAS_HILO)

    def test_lo_que_aprieta_y_lee(self):
        app = leer(PAGINA / "navegador" / "app.ts")
        indice = leer(RAIZ / "src" / "telar" / "web" / "indice.html")
        self.assertIn('id="modos-fila"', indice)
        self.assertIn('id="vistas"', indice)
        self.assertIn('id="acciones"', indice)
        self.assertIn('class="modos-modo si modos-puesto" data-accion="modos-ventana" data-id="${esc(m.clave)}"',
                      leer(PAGINA / "componentes" / "modos-mundos.ts"))
        self.assertIn("ponerModo: (clave: string) => modos.cambiar(clave)", app)
        self.assertIn("accion: 'dash', id: JSON.stringify([p.accion, p.valor])", leer(PAGINA / "vistas" / "hilos.ts"))
        self.assertIn("accion: 'vista', valor: v.clave", app)
        self.assertIn("window.telar = { ...(window.telar ?? {}), mostrar,", app)
        self.assertIn("if (que === 'config')", app)
        self.assertIn("s.dataset.p = clave;", app)
        self.assertIn("clases: ['config-op']", leer(PAGINA / "vistas" / "dashboard" / "config" / "configuracion.ts"))
        self.assertIn('<div class="config${', leer(PAGINA / "vistas" / "dashboard" / "config" / "configuracion.ts"))

    def test_las_ventanas_que_esconde_sin_modal(self):
        self.assertIn("clase: 'ventana-modulo-dialogo'", leer(PAGINA / "web" / "ventanas.ts"))
        self.assertIn("d.classList.add('quieta')", leer(PAGINA / "web" / "ventana.ts"))
        self.assertIn("dialog.ventana-modulo-dialogo", medir.SIN_MODAL_CSS)

    def test_la_llave_y_lo_que_dice_dev(self):
        self.assertIn(f'COOKIE = "{medir.COOKIE}"', leer(RAIZ / "src" / "telar" / "api_web.py"))
        self.assertIn("la página en http://{host}:{o.web_puerto}", leer(RAIZ / "src" / "telar" / "ordenes" / "serve.py"))
        self.assertIn("app.js y componentes.js ${r.errors.length ? `con ${r.errors.length} error(es)` : 'listo'}",
                      leer(RAIZ / "pagina" / "scripts" / "navegador.mjs"))
        self.assertIn('"--puerto"', leer(RAIZ / "scripts" / "dev.py"))
        # la página de juguete: lo que dice dev.py y su llave, la misma de la página de juguete de las pruebas
        self.assertIn('print(f"dev: datos de juguete, la raíz en {juguete()}"', leer(RAIZ / "scripts" / "dev.py"))
        self.assertIn(f'LLAVE_JUGUETE = "{medir.LLAVE_JUGUETE}"', leer(RAIZ / "scripts" / "dev.py"))
        self.assertIn(f'LLAVE = "{medir.LLAVE_JUGUETE}"', leer(RAIZ / "pagina" / "pruebas" / "pagina_de_juguete.py"))

    def test_las_tareas_de_juguete(self):
        # las de `dev.py --juguete`, que la pestaña «tareas» tiene que mostrar bien: las lee el tipo tarea, y hay de todo
        spec = importlib.util.spec_from_file_location("dev", RAIZ / "scripts" / "dev.py")
        dev = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(dev)
        from telar.tipos.tarea import ARCHIVO

        with tempfile.TemporaryDirectory() as d:
            dev.sembrar_tareas(Path(d))
            ts = [ARCHIVO.leer(f.read_text(encoding="utf-8"), id=f.stem) for f in sorted(Path(d).glob("T*.md"))]
        cerradas = [t for t in ts if t.cerrada_ya]
        self.assertEqual([t.cierre_inferido for t in cerradas], [True], "un cierre por confirmar")
        ts = [t for t in ts if not t.cerrada_ya]
        self.assertEqual(len(ts), len(dev.TAREAS_DE_JUGUETE) + len(dev.CADENCIA_DE_JUGUETE) + len(dev.DE_UN_NEGOCIO) + len(dev.ALGUN_DIA_DE_JUGUETE))
        self.assertGreaterEqual(len(ts), 30)
        hoy = time.strftime("%Y-%m-%d")
        self.assertTrue(all(t.titulo for t in ts) and {t.estado for t in ts} == {"activa", "algun-dia"})
        self.assertTrue(any(t.vence and t.vence < hoy for t in ts), "vencidas")
        self.assertTrue(any(t.vence == hoy for t in ts), "de hoy")
        self.assertTrue(any(not t.vence for t in ts), "sin fecha")
        self.assertTrue(any(t.dueno for t in ts), "de otras personas")
        self.assertTrue(any(t.impedimento for t in ts), "de la persona")
        self.assertTrue(any(t.quien_la_tiene == "agente" for t in ts), "de un agente")
        self.assertTrue(any("estrella" in t.etiquetas for t in ts), "con estrella")
        self.assertEqual({t.tamano for t in ts}, {"rapida", "larga", ""}, "los dos tamaños y sin tamaño")
        self.assertEqual({t.clase for t in ts}, {"contingencia", "cadencia"})
        self.assertTrue(any(t.desde > hoy for t in ts), "próximas: todavía no se muestran")


# ── limpiar siempre, con un navegador y una página de mentira ────────────────

AB_FALSO = textwrap.dedent('''\
    #!{python}
    """agent-browser de mentira: anota cada orden; FALSO_FALLA=<orden> falla en ella, FALSO_CUELGA=<orden> se cuelga."""
    import json, os, subprocess, sys, time
    from pathlib import Path
    args = sys.argv[1:]
    sesion = args[args.index("--session") + 1]
    orden = [a for a in args if not a.startswith("--") and a != sesion][0]
    entrada = sys.stdin.read() if "--stdin" in args else ""
    with open(os.environ["FALSO_LOG"], "a") as f:
        f.write(json.dumps({{"args": args, "stdin": entrada}}) + "\\n")
    # el daemon: un proceso que vive hasta que lo cierren (y que `close` no cierra, si FALSO_CLOSE_NO)
    pidfile = Path(os.environ["AGENT_BROWSER_SOCKET_DIR"]) / f"{{sesion}}.pid"
    if not pidfile.exists():
        d = subprocess.Popen(["sleep", "300"], start_new_session=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        pidfile.write_text(str(d.pid))
    if orden == "close":
        if not os.environ.get("FALSO_CLOSE_NO"):
            os.kill(int(pidfile.read_text()), 15)
            pidfile.unlink()
        print(json.dumps({{"success": True, "data": {{}}}}))
        sys.exit(0)
    if orden == "screenshot":
        Path(args[-1]).write_bytes(b"\\x89PNG\\r\\n\\x1a\\n" + bytes(40))
    if orden == os.environ.get("FALSO_CUELGA"):
        time.sleep(300)
    if orden == os.environ.get("FALSO_FALLA"):
        print(json.dumps({{"success": False, "data": None, "error": "falla de mentira"}}))
        sys.exit(1)
    print(json.dumps({{"success": True, "data": {{"result": {{"ok": True}}}}}}))
''')

DEV_FALSO = textwrap.dedent('''\
    #!{python}
    """dev.py de mentira: sirve /manifest.webmanifest en su puerto, dice lo que dice dev.py y deja un nieto en su
    propia sesión (como esbuild y telar serve), que anota en FALSO_NIETO."""
    import http.server, os, subprocess, sys
    puerto = int(sys.argv[sys.argv.index("--puerto") + 1])
    nieto = subprocess.Popen(["sleep", "300"], start_new_session=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    open(os.environ["FALSO_NIETO"], "w").write(str(nieto.pid))
    if os.environ.get("FALSO_ARRANQUES"):
        open(os.environ["FALSO_ARRANQUES"], "a").write(f"{{os.getpid()}}\\n")
    if os.environ.get("FALSO_ARGV"):
        import json
        open(os.environ["FALSO_ARGV"], "a").write(json.dumps(sys.argv[1:]) + "\\n")
    print("20:00:00 app.js y componentes.js listo", flush=True)
    print(f"telar serve: la página en http://127.0.0.1:{{puerto}} (con la llave de ...)", flush=True)
    class H(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200); self.end_headers(); self.wfile.write(b"{{}}")
        def log_message(self, *a): pass
    try:
        http.server.HTTPServer(("127.0.0.1", puerto), H).serve_forever()
    finally:
        nieto.kill()
''')

LLAVE = "llave-secreta-de-mentira-1234"


def huerfano() -> int:
    """Un proceso que no es hijo de las pruebas (como la página de una corrida muerta): al morir no queda zombi."""
    r = subprocess.run(["sh", "-c", "sleep 300 >/dev/null 2>&1 & echo $!"], capture_output=True, text=True, check=True)
    return int(r.stdout.strip())


class ConFalsos(comun.Prueba):
    """Un agent-browser, un dev.py y una llave de mentira, en una carpeta temporal que se borra."""

    def setUp(self):
        super().setUp()
        self.tmp = Path(tempfile.mkdtemp(prefix="medir-"))
        self.ab = self.tmp / "agent-browser"
        self.ab.write_text(AB_FALSO.format(python=sys.executable))
        self.ab.chmod(0o755)
        self.dev = self.tmp / "dev.py"
        self.dev.write_text(DEV_FALSO.format(python=sys.executable))
        self.log = self.tmp / "ab.log"
        self.nieto = self.tmp / "nieto.pid"
        self.estado = self.tmp / "estado"
        (self.tmp / "sesiones").mkdir()
        (self.tmp / "config" / "telar").mkdir(parents=True)
        (self.tmp / "config" / "telar" / "panel.llave").write_text(LLAVE + "\n")
        self.arranques = self.tmp / "arranques"
        self.argv = self.tmp / "argv"
        self.antes = {k: os.environ.get(k) for k in ("FALSO_LOG", "FALSO_NIETO", "AGENT_BROWSER_SOCKET_DIR", "FALSO_FALLA",
                                                      "FALSO_CUELGA", "FALSO_CLOSE_NO", "XDG_CONFIG_HOME", "FALSO_ARRANQUES",
                                                      "FALSO_ARGV")}
        os.environ.update(FALSO_LOG=str(self.log), FALSO_NIETO=str(self.nieto), FALSO_ARRANQUES=str(self.arranques),
                          FALSO_ARGV=str(self.argv),
                          AGENT_BROWSER_SOCKET_DIR=str(self.tmp / "sesiones"), XDG_CONFIG_HOME=str(self.tmp / "config"))
        self.addCleanup(self.volver)

    def volver(self):
        # un guardián de sesión que haya quedado (una prueba que falló a medias): que cierre
        for f in (self.estado / "sesiones").glob("*.json") if (self.estado / "sesiones").is_dir() else []:
            with contextlib.suppress(OSError, ValueError):
                os.kill(int(json.loads(f.read_text())["guardian"]), 9)
        for k, v in self.antes.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        # por si una prueba falla a medias: nada vivo
        for f in [self.nieto, *(self.tmp / "sesiones").glob("*.pid")]:
            with contextlib.suppress(OSError, ValueError):
                os.kill(int(f.read_text()), 9)
        subprocess.run(["rm", "-rf", str(self.tmp)], check=False)

    def correr(self, *argv: str) -> tuple[int, str, float]:
        salida = io.StringIO()
        t = time.monotonic()
        with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(io.StringIO()):
            r = medir.main(list(argv), ab=str(self.ab), dev=[sys.executable, str(self.dev)], estado=self.estado)
        return r, salida.getvalue(), time.monotonic() - t

    def ordenes(self) -> list[dict]:
        return [json.loads(x) for x in self.log.read_text().splitlines()] if self.log.exists() else []

    def nada_vivo(self):
        nieto = int(self.nieto.read_text())
        hasta = time.monotonic() + 3
        while medir.vivo(nieto) and time.monotonic() < hasta:
            time.sleep(0.05)
        self.assertFalse(medir.vivo(nieto), "quedó viva la página (un nieto de dev.py)")
        self.assertEqual(list((self.tmp / "sesiones").glob("*.pid")), [], "quedó vivo el navegador")
        self.assertEqual(list(self.estado.glob("*.json")), [], "quedó su archivo de estado")
        self.assertEqual(list(self.estado.glob("sesiones/*.json")), [], "quedó el archivo de una sesión")



class Limpia(ConFalsos):
    def test_falla_al_entrar_y_limpia(self):
        os.environ["FALSO_FALLA"] = "wait"
        r, salida, _ = self.correr("proyectos", "-s", ".x", "--paso", "2")
        self.assertEqual(r, 3)
        self.assertIn("falla de mentira", salida)
        ordenes = self.ordenes()
        self.assertEqual(ordenes[-1]["args"][-1], "close")
        sesion = {o["args"][o["args"].index("--session") + 1] for o in ordenes}
        self.assertEqual(sesion, {f"medir-{os.getpid()}"})
        self.nada_vivo()
        # de fábrica, la página de juguete y su llave; la de la persona, en ninguna parte
        self.assertEqual(json.loads(self.argv.read_text().splitlines()[-1])[-3:-2], ["--juguete"])
        self.assertTrue(any(medir.LLAVE_JUGUETE in o["stdin"] for o in ordenes))
        self.assertFalse(any(LLAVE in o["stdin"] + " ".join(o["args"]) for o in ordenes))
        self.assertIn("datos de juguete", salida)

    def test_con_datos_reales_la_llave_de_la_persona(self):
        os.environ["FALSO_FALLA"] = "wait"
        r, salida, _ = self.correr("proyectos", "-s", ".x", "--paso", "2", "--datos-reales")
        self.assertEqual(r, 3)
        self.assertNotIn("--juguete", json.loads(self.argv.read_text().splitlines()[-1]))
        ordenes = self.ordenes()
        self.nada_vivo()
        # la llave entró por la entrada estándar: ni en una orden ni en la salida
        self.assertTrue(any(LLAVE in o["stdin"] for o in ordenes))
        self.assertFalse(any(LLAVE in " ".join(o["args"]) for o in ordenes))
        self.assertNotIn(LLAVE, salida)
        self.assertIn("DATOS REALES", salida)

    def test_se_cuelga_y_el_tope_lo_corta(self):
        # un navegador que no contesta: el tope del paso lo corta, y `close` tampoco cierra: se mata el daemon
        os.environ.update(FALSO_CUELGA="eval", FALSO_CLOSE_NO="1")
        r, salida, dura = self.correr("proyectos", "-s", ".x", "--paso", "1", "--total", "20")
        self.assertEqual(r, 3)
        self.assertIn("no contestó", salida)
        self.assertLess(dura, 15)
        self.nada_vivo()

    def test_una_pantalla_que_no_llega_sigue_con_la_otra(self):
        # las órdenes de la pantalla contestan {ok: true}, sin medidas: llega, mide nada y sigue
        r, salida, _ = self.correr("proyectos", "calendario", "-s", ".x", "--json")
        datos = json.loads(salida)
        self.assertEqual([p["pantalla"] for p in datos["pantallas"]], ["pestana:proyectos", "pestana:calendario"])
        self.assertEqual(r, 0)
        self.nada_vivo()

    def test_limpia_lo_que_dejo_una_corrida_muerta(self):
        # una corrida que murió con kill -9: su página (un proceso) y su navegador siguen vivos
        resto, daemon = huerfano(), huerfano()
        self.addCleanup(lambda: [os.kill(p, 9) for p in (resto, daemon) if medir.vivo(p)])
        (self.tmp / "sesiones" / "medir-999999.pid").write_text(str(daemon))
        muerto = subprocess.Popen(["true"])
        muerto.wait()
        self.estado.mkdir()
        (self.estado / f"{muerto.pid}.json").write_text(json.dumps({"pid": muerto.pid, "sesion": "medir-999999",
                                                                    "procesos": [resto]}))
        # y la de otra corrida que sigue viva no se toca
        (self.estado / f"{os.getppid()}.json").write_text(json.dumps({"pid": os.getppid(), "sesion": "medir-vivo",
                                                                      "procesos": []}))
        os.environ["FALSO_CLOSE_NO"] = "1"
        limpiados = medir.limpiar_restos(str(self.ab), self.estado)
        self.assertEqual(limpiados, [f"{muerto.pid}.json"])
        self.assertFalse(medir.vivo(resto) or medir.vivo(daemon))
        self.assertTrue((self.estado / f"{os.getppid()}.json").exists())
        self.assertIn("close", [o["args"][-1] for o in self.ordenes() if "medir-999999" in o["args"]])


def esperar_que(condicion, tope: float = 15.0) -> bool:
    hasta = time.monotonic() + tope
    while time.monotonic() < hasta:
        if condicion():
            return True
        time.sleep(0.1)
    return condicion()


class Mostrar(ConFalsos):
    """`--mostrar`: las capturas de la corrida van a `telar mostrar`, con el entorno de quien llamó, y se imprime su url."""

    def telar(self, cuerpo: str) -> list[str]:
        f = self.tmp / "telar.py"
        f.write_text("import json, os, sys\n" + cuerpo)
        return [sys.executable, str(f)]

    def correr_con(self, telar: list[str], *argv: str) -> tuple[int, str]:
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida), contextlib.redirect_stderr(io.StringIO()):
            r = medir.main(list(argv), ab=str(self.ab), dev=[sys.executable, str(self.dev)], estado=self.estado, telar=telar)
        return r, salida.getvalue()

    def test_imprime_la_direccion_y_cada_una_lleva_su_pantalla(self):
        visto = self.tmp / "visto.json"
        telar = self.telar(f"open({str(visto)!r}, 'w').write(json.dumps([sys.argv[1:], os.environ['XDG_CONFIG_HOME']]))\n"
                           "print(json.dumps({'direccion': 'capturas:20261228-abc123', 'aviso': '',"
                           " 'url': 'https://telar.ejemplo/?abrir=capturas:20261228-abc123'}))\n")
        r, salida = self.correr_con(telar, "proyectos", "calendario", "--telefono", "--mostrar", "La barra")
        self.assertEqual(r, 0, salida)
        self.assertIn("https://telar.ejemplo/?abrir=capturas:20261228-abc123", salida.splitlines())
        args, config = json.loads(visto.read_text())
        self.assertEqual(args[:3], ["mostrar", "--json", "--titulo=La barra"])
        self.assertEqual(args[3:5], ["--pie=proyectos · iPhone 14", "--pie=calendario · iPhone 14"])
        self.assertEqual([Path(x).name for x in args[5:]], ["01-pestana-proyectos.png", "02-pestana-calendario.png"])
        self.assertEqual(config, str(self.tmp / "config"))

    def test_si_no_se_pudo_lo_dice_y_no_sale_bien(self):
        telar = self.telar("sys.stderr.write('telar: sin espacio\\n'); sys.exit(2)\n")
        r, salida = self.correr_con(telar, "proyectos", "--mostrar", "La barra")
        self.assertEqual(r, 1)
        self.assertIn("no se pudieron mostrar: telar: sin espacio", salida)

    def test_pide_un_titulo_y_trae_captura(self):
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            medir.analizar(["proyectos", "--mostrar", " "])
        o = medir.analizar(["proyectos", "--mostrar", "x"])
        self.assertEqual((o.captura, o.sin_modal), ("", True))


class SesionViva(ConFalsos):
    """--sesion: la primera corrida levanta la página y el navegador y los deja vivos; las siguientes solo recargan y
    navegan. Se cierran con --cerrar, cuando termina su dueño o cuando nadie los usa, y lo de un guardián muerto lo
    limpia la corrida siguiente."""

    def setUp(self):
        super().setUp()
        self.dueno = subprocess.Popen(["sleep", "300"], stdin=subprocess.DEVNULL)
        self.addCleanup(self.matar_dueno)

    def matar_dueno(self):
        if self.dueno.poll() is None:
            self.dueno.kill()
        self.dueno.wait()

    def con_sesion(self, *argv: str, sesion: str = "prueba") -> tuple[int, str]:
        r, salida, _ = self.correr("proyectos", "-s", ".x", "--sesion", sesion, "--dueno", str(self.dueno.pid), *argv)
        return r, salida

    def json_sesion(self, nombre: str = "prueba") -> dict:
        return json.loads((self.estado / "sesiones" / f"{nombre}.json").read_text())

    def cerrada(self, nombre: str = "prueba") -> bool:
        return not (self.estado / "sesiones" / f"{nombre}.json").exists()

    def test_la_segunda_corrida_reusa_y_cerrar_apaga_todo(self):
        r, salida = self.con_sesion()
        self.assertEqual(r, 0, salida)
        self.assertIn("sesión prueba (nueva", salida)
        d = self.json_sesion()
        self.assertTrue(medir.vivo(d["guardian"]))
        self.assertEqual(d["dueno"], self.dueno.pid)
        self.assertTrue(medir.vivo(int(self.nieto.read_text())), "la página tiene que seguir viva")
        self.assertTrue((self.tmp / "sesiones" / "medir-prueba-escritorio.pid").exists(), "y el navegador también")
        antes = len(self.ordenes())

        r, salida = self.con_sesion()
        self.assertEqual(r, 0, salida)
        self.assertIn("sesión prueba (reusada", salida)
        self.assertEqual(len(self.arranques.read_text().split()), 1, "levantó la página otra vez")
        nuevas = self.ordenes()[antes:]
        # sin la llave de nuevo ni cerrar el navegador: recarga y navega
        self.assertFalse(any("manifest.webmanifest" in " ".join(o["args"]) for o in nuevas))
        self.assertTrue(any(o["args"][-1].endswith("/") and "open" in o["args"] for o in nuevas))
        self.assertNotIn("close", [o["args"][-1] for o in nuevas])
        # y la deja en blanco al terminar: una página que anima gasta aunque nadie la mire
        self.assertEqual(nuevas[-1]["args"][-1], "about:blank")
        self.assertFalse(any(LLAVE in o["stdin"] for o in nuevas))

        # el teléfono, en su propio navegador (el modo teléfono no se deshace), en la misma página
        r, salida, _ = self.correr("proyectos", "-s", ".x", "--sesion", "prueba", "--telefono")
        self.assertEqual(r, 0, salida)
        self.assertIn("navegador nuevo", salida)
        self.assertEqual(len(self.arranques.read_text().split()), 1)
        self.assertTrue((self.tmp / "sesiones" / "medir-prueba-telefono.pid").exists())

        r, salida, _ = self.correr("--cerrar", "prueba")
        self.assertEqual(r, 0)
        self.assertIn("cerré la sesión «prueba»", salida)
        self.assertFalse(medir.vivo(d["guardian"]))
        self.nada_vivo()
        _, salida, _ = self.correr("--cerrar", "prueba")
        self.assertIn("no hay una sesión «prueba»", salida)

    def test_muere_con_su_dueno(self):
        r, salida = self.con_sesion()
        self.assertEqual(r, 0, salida)
        self.matar_dueno()
        self.assertTrue(esperar_que(self.cerrada), "la sesión siguió viva sin su dueño")
        self.nada_vivo()
        self.assertIn("terminó su dueño", (self.estado / "sesiones" / "prueba.log").read_text())

    def test_muere_sin_uso(self):
        r, salida = self.con_sesion("--inactiva", "0.05")  # 3 s
        self.assertEqual(r, 0, salida)
        self.assertTrue(medir.vivo(int(self.nieto.read_text())))
        self.assertTrue(esperar_que(self.cerrada, 20), "la sesión siguió viva sin uso")
        self.nada_vivo()
        self.assertIn("min sin uso", (self.estado / "sesiones" / "prueba.log").read_text())

    def test_un_guardian_muerto_lo_limpia_la_siguiente(self):
        r, salida = self.con_sesion()
        self.assertEqual(r, 0, salida)
        g = self.json_sesion()["guardian"]
        os.kill(g, 9)
        self.assertTrue(esperar_que(lambda: not medir.vivo(g), 5))
        self.assertTrue(medir.vivo(int(self.nieto.read_text())), "sin su guardián, la página queda huérfana")
        limpiados = medir.limpiar_restos(str(self.ab), self.estado)
        self.assertIn("sesiones/prueba.json", limpiados)
        self.nada_vivo()

    def test_otra_copia_no_la_usa(self):
        r, salida = self.con_sesion()
        self.assertEqual(r, 0, salida)
        f = self.estado / "sesiones" / "prueba.json"
        d = json.loads(f.read_text())
        f.write_text(json.dumps({**d, "raiz": "/otra/copia"}))
        r, salida = self.con_sesion()
        self.assertEqual(r, 3)
        self.assertIn("sirve otra copia", salida)
        # una de juguete no sirve a quien pide datos reales, ni al revés
        self.assertTrue(d["juguete"])
        f.write_text(json.dumps(d))
        r, salida = self.con_sesion("--datos-reales")
        self.assertEqual(r, 3)
        self.assertIn("sirve datos de juguete", salida)
        self.correr("--cerrar", "prueba")
        self.nada_vivo()


class SesionOpciones(comun.Prueba):
    def analizar(self, *argv: str):
        with contextlib.redirect_stderr(io.StringIO()):
            return medir.analizar(list(argv))

    def test_sin_modal_de_fabrica_en_las_capturas(self):
        self.assertTrue(self.analizar("proyectos", "--captura").sin_modal)
        self.assertFalse(self.analizar("proyectos", "--captura", "--con-modal").sin_modal)
        self.assertFalse(self.analizar("proyectos", "-s", ".x").sin_modal)
        self.assertTrue(self.analizar("proyectos", "-s", ".x", "--sin-modal").sin_modal)
        self.assertIn("medir-sin-modal", medir.accion("1", sin_modal=True))
        self.assertNotIn("medir-sin-modal", medir.accion("1"))

    def test_cerrar_no_pide_pantallas_y_los_nombres(self):
        o = self.analizar("--cerrar", "rama-x")
        self.assertEqual((o.cerrar, o.recorrido), ("rama-x", []))
        err = io.StringIO()
        with contextlib.redirect_stderr(err), self.assertRaises(SystemExit):
            medir.analizar(["proyectos", "-s", "x", "--sesion", "con espacio"])
        self.assertIn("el nombre de una sesión", err.getvalue())
        with contextlib.redirect_stderr(err), self.assertRaises(SystemExit):
            medir.analizar(["proyectos", "-s", "x", "--sesion", "a", "--url", "http://x"])

    def test_la_pestana_se_espera_hasta_su_tope(self):
        lista = medir.pasos(medir.Pantalla("pestana", "leer"), False, medir.ESCRITORIO, tope_pestana=12)
        con_tope = [p for p in lista if len(p) > 3]
        self.assertEqual(len(con_tope), 1)
        self.assertEqual(con_tope[0][3]["tope"], 12)
        self.assertIn("después de 12 s", con_tope[0][3]["si_no"])

    def test_esperar_la_carga(self):
        from unittest import mock

        with mock.patch.object(medir.os, "getloadavg", side_effect=[(9.5, 0, 0), (9.0, 0, 0), (4.0, 0, 0)]):
            k = medir.esperar_carga(8, 10, dormir=0)
        self.assertEqual((k["antes"], k["despues"], k["bajo"]), (9.5, 4.0, True))
        with mock.patch.object(medir.os, "getloadavg", return_value=(12.0, 0, 0)):
            k = medir.esperar_carga(8, 0.05, dormir=0.01)
        self.assertFalse(k["bajo"])
        with mock.patch.object(medir.os, "getloadavg", return_value=(1.0, 0, 0)):
            self.assertEqual(medir.esperar_carga(8, 10)["espera_s"], 0)

    def test_el_dueno_se_salta_las_shells(self):
        for de_paso in ("sh", "-zsh", "bash", "python3", "python3.12", "timeout", "env", "uv"):
            self.assertTrue(medir.DE_PASO.match(de_paso), de_paso)
        for no in ("claude", "node", "tmux", "sleep"):
            self.assertFalse(medir.DE_PASO.match(no), no)
        # una shell con un proceso adentro: desde el de adentro, es él; desde la shell, sube
        sh = subprocess.Popen(["sh", "-c", "sleep 30; true"])
        self.addCleanup(lambda: (sh.kill(), sh.wait()))
        hijo = 0
        hasta = time.monotonic() + 5
        while not hijo and time.monotonic() < hasta:
            hijo = int((subprocess.run(["pgrep", "-P", str(sh.pid)], capture_output=True, text=True).stdout.split() or [0])[0])
        self.assertEqual(medir.dueno_automatico(hijo), (hijo, "sleep"))
        pid, nombre = medir.dueno_automatico(sh.pid)
        self.assertNotEqual(pid, sh.pid)
        self.assertFalse(nombre and medir.DE_PASO.match(nombre))


if __name__ == "__main__":
    import unittest

    unittest.main()
