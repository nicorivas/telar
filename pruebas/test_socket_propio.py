"""El socket propio de tmux (`[tmux] carpeta`) y su mudanza (`telar tmux mudar-socket`, telar.socket_propio).

Lo de afuera de tmux (la línea de la shell, la configuración, cómo se programa, lo que dice doctor) se prueba suelto. La
mudanza entera va contra tmux de verdad, de punta a punta, en un telar de juguete: un servidor de tmux propio en una
carpeta temporal (nunca el de quien corre las pruebas: cada llamada con `-S` o con `TMUX_TMPDIR` de la prueba y sin
`TMUX`), su estado y su configuración aparte, un hogar de juguete (sus ~/.profile y ~/.zshenv son de la prueba), un
`claude` de mentira que se queda quieto y ningún servicio (en el hogar de juguete no hay launchd ni systemd de telar).
"""
import json
import os
import plistlib
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from datetime import datetime
from pathlib import Path
from unittest import mock

from pruebas import comun  # pone src/ en el path

from telar import socket_propio as sp
from telar.config import ErrorDeConfig, desde_dict
from telar.mux import tmux as mod_tmux

HAY_TMUX = shutil.which("tmux") is not None
SRC = str(comun.RAIZ / "src")


class Fijado(comun.Prueba):
    """Las que tocan el socket fijado del proceso lo dejan como estaba."""

    def setUp(self):
        super().setUp()
        antes = {k: os.environ.get(k) for k in ("TMUX", "TMUX_TMPDIR")}
        estado = (mod_tmux._fijo, mod_tmux._carpeta_fija, mod_tmux._fijado)

        def volver():
            mod_tmux._fijo, mod_tmux._carpeta_fija, mod_tmux._fijado = estado
            for k, v in antes.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v

        self.addCleanup(volver)
        mod_tmux.soltar()


class LaLineaDeLaShell(comun.Prueba):
    def setUp(self):
        super().setUp()
        self.hogar = Path(tempfile.mkdtemp(prefix="telar-rc-"))
        self.addCleanup(shutil.rmtree, self.hogar, True)

    def test_sin_archivos_va_al_profile_y_con_zsh_al_zshenv(self):
        self.assertEqual(sp.archivos_rc(self.hogar, "/bin/bash"), [self.hogar / ".profile"])
        self.assertEqual(sp.archivos_rc(self.hogar, "/bin/zsh"), [self.hogar / ".profile", self.hogar / ".zshenv"])

    def test_el_de_bash_de_login_es_el_primero_que_bash_lee(self):
        (self.hogar / ".profile").write_text("x\n")
        (self.hogar / ".bash_profile").write_text("y\n")
        (self.hogar / ".bashrc").write_text("z\n")
        self.assertEqual(sp.archivos_rc(self.hogar, "/bin/bash"), [self.hogar / ".bash_profile", self.hogar / ".bashrc"])

    def test_poner_es_una_sola_vez_y_quitar_deja_lo_de_antes(self):
        rc = self.hogar / ".profile"
        rc.write_text("export A=1\n# lo mío\n")
        linea = sp.linea_rc(str(self.hogar / ".local/state/telar/tmux"), self.hogar)
        self.assertIn('TMUX_TMPDIR="$HOME/.local/state/telar/tmux"', linea)
        self.assertEqual(sp.poner_rc([rc], linea), [rc])
        self.assertEqual(sp.poner_rc([rc], linea), [])  # ya estaba: no cambia nada
        texto = rc.read_text()
        self.assertEqual(texto.count(sp.MARCA_RC), 1)
        self.assertTrue(texto.startswith("export A=1\n# lo mío\n"))
        self.assertEqual(sp.en_rc(rc), linea)
        self.assertEqual(sp.quitar_rc([rc]), [rc])
        self.assertEqual(rc.read_text(), "export A=1\n# lo mío\n")
        self.assertEqual(sp.en_rc(rc), "")

    def test_escribe_a_traves_de_un_enlace_y_guarda_los_permisos(self):
        real = self.hogar / "dotfiles" / "profile"
        real.parent.mkdir()
        real.write_text("export A=1\n")
        real.chmod(0o600)
        enlace = self.hogar / ".profile"
        enlace.symlink_to(real)
        sp.poner_rc([enlace], sp.linea_rc("/x/y", self.hogar))
        self.assertTrue(enlace.is_symlink())
        self.assertIn(sp.MARCA_RC, real.read_text())
        self.assertEqual(real.stat().st_mode & 0o777, 0o600)

    def test_la_shell_dice_lo_que_ponen_sus_archivos(self):
        (self.hogar / ".profile").write_text(sp.linea_rc(str(self.hogar / "t"), self.hogar) + "\n")
        with mock.patch.dict(os.environ, {"TMUX_TMPDIR": "/otra"}):
            dicho = dict(sp.tmpdir_de_shells(self.hogar, "/bin/bash"))
        self.assertEqual(dicho, {"bash -lc": str(self.hogar / "t")})


class LaConfiguracion(comun.Prueba):
    def test_tmux_carpeta(self):
        self.assertEqual(desde_dict({}).tmux_carpeta, "")
        self.assertEqual(desde_dict({"tmux": {"carpeta": "~/.local/state/telar/tmux"}}).tmux_carpeta,
                         "~/.local/state/telar/tmux")
        with self.assertRaises(ErrorDeConfig):
            desde_dict({"tmux": {"carpeta": "relativa/tmux"}})
        with self.assertRaises(ErrorDeConfig):
            desde_dict({"tmux": {"socket": "/x"}})


class ElSocketDelProceso(Fijado):
    def test_sin_fijar_manda_la_regla_de_tmux_y_no_hay_menos_s(self):
        os.environ.pop("TMUX", None)
        os.environ["TMUX_TMPDIR"] = tempfile.gettempdir()
        self.assertEqual(mod_tmux.orden_tmux("ls"), ["tmux", "ls"])
        self.assertEqual(mod_tmux.ruta_socket(), mod_tmux.socket_por_defecto())
        mod_tmux.fijar_carpeta("")  # la configuración sin [tmux]: nada cambia
        self.assertEqual(mod_tmux.orden_tmux("ls"), ["tmux", "ls"])

    def test_fijada_va_con_menos_s_aunque_tmux_diga_otro_y_la_primera_manda(self):
        carpeta = tempfile.mkdtemp(prefix="tms", dir="/tmp")
        self.addCleanup(shutil.rmtree, carpeta, True)
        os.environ["TMUX"] = "/tmp/otro-socket,1,0"  # un panel de antes del cambio
        mod_tmux.fijar_carpeta(carpeta)
        socket = Path(os.path.realpath(carpeta)) / f"tmux-{os.getuid()}" / "default"
        self.assertEqual(mod_tmux.ruta_socket(), socket)
        self.assertEqual(mod_tmux.orden_tmux("ls"), ["tmux", "-S", str(socket), "ls"])
        self.assertEqual(os.environ["TMUX_TMPDIR"], os.path.realpath(carpeta))
        self.assertEqual(socket.parent.stat().st_mode & 0o777, 0o700)
        mod_tmux.fijar_carpeta("/otra/cosa")  # un proceso no cambia de socket a mitad de camino
        self.assertEqual(mod_tmux.ruta_socket(), socket)
        mod_tmux.fijar_carpeta(None, forzar=True)
        self.assertEqual(mod_tmux.orden_tmux("ls"), ["tmux", "ls"])


class Programarla(comun.Prueba):
    def test_en_linux_systemd_run_con_killmode_process_y_el_tope(self):
        with mock.patch.object(sys, "platform", "linux"):
            r = sp.como_programar(datetime(2026, 12, 4, 23, 0), datetime(2026, 12, 4, 23, 30), "Padre")
        self.assertEqual(r["sistema"], "systemd")
        self.assertIn("'--on-calendar=2026-12-04 23:00:00'", r["programar"])
        self.assertIn("KillMode=process", r["programar"])
        self.assertIn("mudar-socket --hasta 2026-12-04T23:30 --avisar Padre", r["programar"])
        self.assertIn("systemctl --user stop telar-mudar-socket.timer", r["desprogramar"])

    def test_el_path_es_el_del_servicio_si_lo_hay(self):
        hogar = Path(tempfile.mkdtemp(prefix="telar-unidad-"))
        self.addCleanup(shutil.rmtree, hogar, True)
        unidad = hogar / ".config/systemd/user/telar-serve.service"
        unidad.parent.mkdir(parents=True)
        unidad.write_text("[Service]\nEnvironment=PATH=/a/bin:/usr/bin:/bin\nExecStart=/a/bin/telar serve\n")
        with mock.patch.object(sys, "platform", "linux"), mock.patch.dict(os.environ, {"XDG_CONFIG_HOME": ""}):
            r = sp.como_programar(datetime(2026, 12, 4, 23, 0), datetime(2026, 12, 4, 23, 30), hogar=hogar)
        self.assertIn("--setenv=PATH=/a/bin:/usr/bin:/bin ", r["programar"])

    def test_en_macos_un_trabajo_de_launchd_de_una_vez(self):
        hogar = Path(tempfile.mkdtemp(prefix="telar-plist-"))
        self.addCleanup(shutil.rmtree, hogar, True)
        with mock.patch.object(sys, "platform", "darwin"):
            r = sp.como_programar(datetime(2026, 12, 4, 23, 15), datetime(2026, 12, 4, 23, 45), hogar=hogar)
        plist = plistlib.loads(r["texto_plist"].encode())
        self.assertEqual(plist["Label"], "com.telar.mudar-socket")
        self.assertEqual(plist["StartCalendarInterval"], {"Month": 12, "Day": 4, "Hour": 23, "Minute": 15})
        self.assertTrue(plist["AbandonProcessGroup"])
        self.assertEqual(plist["ProgramArguments"][1:], ["tmux", "mudar-socket", "--hasta", "2026-12-04T23:45"])
        self.assertIn("launchctl bootout", r["desprogramar"])


class LaOrden(comun.Prueba):
    def test_programar_escribir_deja_el_plist_sin_cargarlo(self):
        from types import SimpleNamespace

        from telar.ordenes import tmux as orden

        hogar = Path(tempfile.mkdtemp(prefix="telar-plist-"))
        self.addCleanup(shutil.rmtree, hogar, True)
        ctx = SimpleNamespace(config=desde_dict({}))
        with mock.patch.object(sys, "platform", "darwin"), mock.patch.object(Path, "home", return_value=hogar), \
                mock.patch.object(sp, "_correr") as correr, mock.patch("subprocess.run") as run:
            codigo = orden.main(["programar", "--a", "2026-12-04T23:15", "--hasta", "2026-12-04T23:45", "--escribir"], ctx)
        self.assertEqual(codigo, 0)
        plist = plistlib.loads((hogar / "Library/LaunchAgents/com.telar.mudar-socket.plist").read_bytes())
        self.assertEqual(plist["Label"], "com.telar.mudar-socket")
        correr.assert_not_called()  # ni launchctl ni nada: programarlo es de la persona
        run.assert_not_called()


class LoQueDiceDoctor(Fijado):
    def _ctx(self, carpeta=""):
        from types import SimpleNamespace

        return SimpleNamespace(config=desde_dict({"tmux": {"carpeta": carpeta}} if carpeta else {}))

    def test_sin_carpeta_el_de_siempre_y_nada_mas(self):
        from telar.ordenes import doctor

        with mock.patch.object(sp, "archivos_rc", return_value=[]):
            r = doctor._socket_tmux(self._ctx())
        self.assertEqual([x["estado"] for x in r], ["ok"])

    def test_con_carpeta_avisa_si_la_shell_dice_otra_y_falla_con_un_servidor_en_el_de_siempre(self):
        from telar.ordenes import doctor

        with mock.patch.object(mod_tmux, "servidores", return_value=[4242]):
            r = doctor._socket_tmux(self._ctx("/x/tmux"), shells=[("bash -lc", "/x/tmux"), ("zsh -lc", "")])
        estados = [(x["estado"], x["dice"]) for x in r]
        self.assertEqual(estados[0][0], "ok")
        self.assertEqual(estados[1][0], "aviso")
        self.assertIn("zsh -lc tiene TMUX_TMPDIR=(nada)", estados[1][1])
        self.assertEqual(estados[2][0], "falla")
        self.assertIn("pid 4242", estados[2][1])

        with mock.patch.object(mod_tmux, "servidores", return_value=[]):
            r = doctor._socket_tmux(self._ctx("/x/tmux"), shells=[("bash -lc", "/x/tmux")])
        self.assertEqual([x["estado"] for x in r], ["ok"])


class SiElViejoNoSeVa(Fijado):
    """Si el servidor viejo no se muere, la mudanza deshace la activación y no revive nada: serían dos copias de cada
    hilo. Sin tmux: el servidor viejo es este mismo proceso (que no se muere), y nada se le manda a tmux."""

    def test_deshace_la_clave_y_la_linea_de_la_shell(self):
        self._deshace(servicio=False)

    def test_el_servicio_detenido_vuelve_a_correr_aunque_falle(self):
        orden = self._deshace(servicio=True)
        self.assertEqual(orden, ["stop telar-serve", "kill-server", "start telar-serve"])

    def _deshace(self, *, servicio: bool):
        """La mudanza con un servidor viejo que no se va; devuelve el orden de lo que pidió (servicio y tmux)."""
        pedidos: list[str] = []
        corre = {"telar-serve": True}

        def correr_servicio(orden, tope=60):
            pedidos.append(f"{orden[2]} {orden[3]}")
            corre[orden[3]] = orden[2] == "start"
            return subprocess.CompletedProcess(orden, 0, "", "")

        def correr_tmux(args, **_):
            pedidos.append(" ".join(args))
            return subprocess.CompletedProcess(args, 0, "", "")

        unidad = sp.Servicio("systemd", "telar-serve", "/no/existe/telar-serve.service")

        d = Path(tempfile.mkdtemp(prefix="tms", dir="/tmp")).resolve()
        self.addCleanup(shutil.rmtree, d, True)
        (d / "h").mkdir()
        (d / "h/.profile").write_text("export A=1\n")
        archivo = d / "config.toml"
        archivo.write_text(f'multiplexor = "tmux"\nsesion = "juguete"\nestado = "{d / "e"}"\n')
        config = desde_dict({"multiplexor": "tmux", "sesion": "juguete", "estado": str(d / "e")}, origen=archivo)
        foto = sp.Foto(socket_viejo=str(d / "v/default"), socket_nuevo="", carpeta_nueva=str(d / "n"), sesion="juguete",
                       cuando="", servidores_viejos=[os.getpid()],
                       ventanas=[sp.Ventana(posicion=0, nombre="Uno", tipo="shell")])
        with mock.patch.object(sp, "anotar", return_value=foto), mock.patch.object(sp, "ESPERA_MUERTE", 0.3), \
                mock.patch.object(sp, "_adentro_del_viejo", return_value=""), \
                mock.patch.object(sp, "_unidad_que_me_mata", return_value=""), \
                mock.patch.object(sp, "servicios", return_value=[unidad] if servicio else []), \
                mock.patch.object(sp.Servicio, "activo", lambda s: corre[s.nombre]), \
                mock.patch.object(sp, "_correr", correr_servicio), \
                mock.patch.object(mod_tmux, "servidores", return_value=[]), \
                mock.patch.object(mod_tmux, "correr", correr_tmux), mock.patch.object(sp, "revivir") as revivir:
            inf = sp.mudar(config, carpeta=str(d / "n"), viejo=d / "v/default", hogar=d / "h")
        self.assertFalse(inf.bien)
        self.assertIn("sigue vivo: deshago la activación y no revivo nada", inf.texto)
        revivir.assert_not_called()
        self.assertIn("kill-server", pedidos)  # con -S: el socket fijado, el viejo
        self.assertNotIn("carpeta", archivo.read_text())
        self.assertEqual((d / "h/.profile").read_text(), "export A=1\n")
        self.assertEqual(mod_tmux.argumentos_socket(), [])  # el proceso vuelve a la regla de tmux
        self.assertTrue(corre["telar-serve"])
        # el informe queda aunque haya fallado
        self.assertEqual(len(list((d / "e/mudar-socket").glob("informe-*.md"))), 1)
        return pedidos

    def test_revivir_desde_la_foto_se_niega_con_el_viejo_vivo(self):
        config = desde_dict({"multiplexor": "tmux", "sesion": "juguete"})
        foto = sp.Foto(socket_viejo="/x/v/default", socket_nuevo="", carpeta_nueva="/x/n", sesion="juguete", cuando="")
        with mock.patch.object(mod_tmux, "servidores", return_value=[4242]), \
                mock.patch.object(sp, "revivir") as revivir:
            inf = sp.mudar(config, carpeta="/x/n", viejo=Path("/x/v/default"), foto_guardada=foto,
                           hogar=Path(tempfile.gettempdir()) / "no-existe")
        self.assertFalse(inf.bien)
        self.assertIn("haría dos copias de cada hilo", inf.texto)
        revivir.assert_not_called()


# ── la mudanza entera, contra tmux de verdad ──────────────────────────────────

ARMAR = r'''
import json, os, sys, time
from datetime import datetime
from pathlib import Path
from telar import config as mod_config, dormir, estado as mod_estado
from telar.agente import lanzar
from telar.modelo import Atencion
from telar.mux.tmux import Tmux

config = mod_config.cargar()
mux, est = Tmux(config), mod_estado.abrir(config)
sids = json.loads(sys.argv[1])
for nombre, sid in sids.items():
    est.anotar_sesion(nombre, sid)
# Uno, despierto; Dos, dormido; Tres, una shell; Cuatro, despierto y trabajando
lanz = lanzar.para_hilo(config, "Uno", None)
mux.crear_tab("Uno", ruta=lanz.carpeta, comando=lanz.comando, foco=False)
lanzar.anotar(config, "Uno", lanz, mux)
desde = datetime(2020, 12, 1, 20, 30)
tab = mux.crear_tab("Dos", comando=dormir.programa("Dos", desde=desde, conversacion=sids["Dos"], tras=1800), foco=False)
panel = mux.panes(tab.id)[0].id
est.anotar_dormido("Dos", {"desde": desde.isoformat(), "panel": panel, "ventana": tab.id, "conversacion": sids["Dos"],
                           "atencion": "termino", "tras": 1800, "pedido": False})
mux.crear_tab("Tres", ruta=Path(config.raiz), foco=False)
lanz = lanzar.para_hilo(config, "Cuatro", None)
mux.crear_tab("Cuatro", ruta=lanz.carpeta, comando=lanz.comando, foco=False)
lanzar.anotar(config, "Cuatro", lanz, mux)
est.anotar_atencion("Cuatro", Atencion.TRABAJANDO)
print(json.dumps({"dos": panel}))
'''


@unittest.skipUnless(HAY_TMUX, "sin tmux instalado")
class LaMudanzaDeVerdad(comun.Prueba):
    """Anotar, activar, matar el viejo por su ruta, revivir despiertos y dormidos, el informe: en un telar de juguete,
    con `telar tmux mudar-socket` en un proceso aparte, como lo correría launchd o systemd."""

    def setUp(self):
        super().setUp()
        # corta: tmux pone ahí sus sockets (un socket de Unix no pasa de ~100 bytes)
        self.d = Path(tempfile.mkdtemp(prefix="tms", dir="/tmp")).resolve()
        self.addCleanup(self._limpiar)
        d = self.d
        for sub in ("h", "e", "c", "bin", "raiz", "claude/projects/-raiz", "v"):
            (d / sub).mkdir(parents=True, exist_ok=True)
        (d / "v").chmod(0o700)
        (d / "c/config.toml").write_text(
            f'multiplexor = "tmux"\nsesion = "juguete"\nraiz = "{d / "raiz"}"\nestado = "{d / "e"}"\n\n'
            '[agente]\nnombre = "claude-code"\ncarpeta = "raiz"\n\n[hilos]\ndormir_tras = 0\n')
        falso = d / "bin/claude"
        # no hace exec: el proceso sigue siendo `sh …/claude`, que telar reconoce como el agente
        falso.write_text('#!/bin/sh\nif [ "$1" = "--version" ]; then echo "2.0.0 (Claude Code)"; exit 0; fi\n'
                         'while :; do sleep 3600; done\n')
        falso.chmod(0o755)
        self.sids = {n: f"{i:08d}-0000-4000-8000-000000000000" for i, n in enumerate(("Uno", "Dos", "Cuatro"), 1)}
        for sid in self.sids.values():
            (d / f"claude/projects/-raiz/{sid}.jsonl").write_text(
                json.dumps({"type": "user", "message": {"role": "user", "content": "hola"}}) + "\n")
        self.env = {k: v for k, v in os.environ.items() if not k.startswith(("TMUX", "TELAR_", "CLAUDE"))}
        self.env.update(HOME=str(d / "h"), XDG_CONFIG_HOME=str(d / "h/.config"), XDG_STATE_HOME=str(d / "h/.state"),
                        TELAR_CONFIG=str(d / "c/config.toml"), TELAR_CLAUDE=str(falso), CLAUDE_CONFIG_DIR=str(d / "claude"),
                        TMUX_TMPDIR=str(d / "v"), SHELL="/bin/zsh", PYTHONPATH=SRC,
                        PATH=f"{d / 'bin'}:{os.environ.get('PATH', '')}")
        self.viejo = d / "v" / f"tmux-{os.getuid()}" / "default"
        self.nueva = d / "n"
        self.nuevo = self.nueva / f"tmux-{os.getuid()}" / "default"

    def _limpiar(self):
        for s in (self.viejo, self.nuevo):
            subprocess.run(["tmux", "-S", str(s), "kill-server"], capture_output=True, env=self._sin_tmux())
        shutil.rmtree(self.d, ignore_errors=True)

    @staticmethod
    def _sin_tmux():
        return {k: v for k, v in os.environ.items() if k not in ("TMUX", "TMUX_PANE")}

    def _tmux(self, socket, *args):
        r = subprocess.run(["tmux", "-S", str(socket), *args], capture_output=True, text=True, env=self._sin_tmux())
        return r.stdout if r.returncode == 0 else None

    def _correr(self, *args, entrada=None):
        return subprocess.run([sys.executable, "-m", "telar", *args], capture_output=True, text=True, env=self.env,
                              cwd=self.d, input=entrada, timeout=180)

    def _procesos_bajo(self, socket, ventana):
        """Las líneas de comando de los procesos que cuelgan del panel de `ventana` (su árbol entero)."""
        pid = int(self._tmux(socket, "display-message", "-p", "-t", f"=juguete:={ventana}", "#{pane_pid}").strip())
        tabla = {}
        for renglon in subprocess.run(["ps", "-axww", "-o", "pid=,ppid=,args="], capture_output=True, errors="replace",
                                      text=True).stdout.splitlines():
            partes = renglon.split(None, 2)
            if len(partes) == 3:
                tabla[int(partes[0])] = (int(partes[1]), partes[2])
        salida, pendientes = [], [pid]
        while pendientes:
            p = pendientes.pop()
            if p in tabla:
                salida.append(tabla[p][1])
            pendientes += [h for h, (padre, _) in tabla.items() if padre == p]
        return salida

    def _esperar_agente(self, socket, ventana, sid):
        limite = time.monotonic() + 20
        while time.monotonic() < limite:
            if any("--resume" in l and sid in l for l in self._procesos_bajo(socket, ventana)):
                return
            time.sleep(0.2)
        self.fail(f"«{ventana}» no corre a su agente con {sid}: {self._procesos_bajo(socket, ventana)}")

    def test_de_punta_a_punta(self):
        armado = subprocess.run([sys.executable, "-c", ARMAR, json.dumps(self.sids)], capture_output=True, text=True,
                                env=self.env, cwd=self.d, timeout=120)
        self.assertEqual(armado.returncode, 0, armado.stderr)
        self._esperar_agente(self.viejo, "Uno", self.sids["Uno"])
        self._esperar_agente(self.viejo, "Cuatro", self.sids["Cuatro"])
        pid_viejo = int(self._tmux(self.viejo, "display-message", "-p", "-t", "=juguete:", "#{pid}").strip())
        config = (self.d / "c/config.toml").read_text()

        # --seco: lo dice todo y no toca nada
        seco = self._correr("tmux", "mudar-socket", "--seco", "--carpeta", str(self.nueva))
        self.assertEqual(seco.returncode, 0, seco.stdout + seco.stderr)
        for esperado in ("«Uno» — despierto", "«Dos» — dormido desde 01/12 20:30", "«Tres» — shell", "trabajando",
                         f"tmux -S {self.viejo} kill-server", "vuelve dormida", "(--seco: no se tocó nada)"):
            self.assertIn(esperado, seco.stdout)
        self.assertEqual(self._tmux(self.viejo, "list-windows", "-t", "=juguete", "-F", "#{window_name}").split(),
                         ["Uno", "Dos", "Tres", "Cuatro"])
        self.assertEqual((self.d / "c/config.toml").read_text(), config)
        self.assertFalse((self.d / "h/.profile").exists())
        self.assertFalse((self.d / "h/.zshenv").exists())
        self.assertFalse(self.nuevo.exists())
        self.assertFalse((self.d / "e/mudar-socket").exists())

        # la mudanza
        hecho = self._correr("tmux", "mudar-socket", "--carpeta", str(self.nueva))
        self.assertEqual(hecho.returncode, 0, hecho.stdout + hecho.stderr)

        # el viejo murió, por su ruta, y nada quedó ahí
        with self.assertRaises(ProcessLookupError):
            os.kill(pid_viejo, 0)
        self.assertIsNone(self._tmux(self.viejo, "ls"))
        # el nuevo, con las mismas ventanas en el mismo orden
        self.assertEqual(self._tmux(self.nuevo, "list-windows", "-t", "=juguete", "-F", "#{window_name}").split(),
                         ["Uno", "Dos", "Tres", "Cuatro"])
        # los despiertos retoman su conversación; al que trabajaba se le dice que siga
        self._esperar_agente(self.nuevo, "Uno", self.sids["Uno"])
        self._esperar_agente(self.nuevo, "Cuatro", self.sids["Cuatro"])
        self.assertTrue(any("retómalo" in l for l in self._procesos_bajo(self.nuevo, "Cuatro")))
        self.assertFalse(any("retómalo" in l for l in self._procesos_bajo(self.nuevo, "Uno")))
        # el dormido vuelve dormido: su programa que espera, sin agente, y su registro al día
        dos = self._procesos_bajo(self.nuevo, "Dos")
        self.assertTrue(any("despertar --aqui" in l for l in dos), dos)
        self.assertFalse(any("--resume" in l for l in dos), dos)
        dormidos = json.loads((self.d / "e/dormidos.json").read_text())
        panel = self._tmux(self.nuevo, "display-message", "-p", "-t", "=juguete:=Dos", "#{pane_id}").strip()
        self.assertEqual(dormidos["Dos"]["panel"], panel)
        self.assertEqual(dormidos["Dos"]["conversacion"], self.sids["Dos"])
        self.assertEqual(dormidos["Dos"]["tras"], 1800)
        # la shell, una shell
        self.assertFalse(any("claude" in l for l in self._procesos_bajo(self.nuevo, "Tres")))
        # activado: la configuración y la shell de juguete
        self.assertIn(f'[tmux]\ncarpeta = "{self.nueva}"', (self.d / "c/config.toml").read_text())
        for rc in (".profile", ".zshenv"):  # el hogar de juguete: nunca los de quien corre las pruebas
            self.assertIn(f'export TMUX_TMPDIR="{self.nueva}"  {sp.MARCA_RC}', (self.d / "h" / rc).read_text())
        self.assertEqual(dict(sp.tmpdir_de_shells(self.d / "h", "/bin/bash")), {"bash -lc": str(self.nueva)})
        # el informe y la foto
        informes = list((self.d / "e/mudar-socket").glob("informe-*.md"))
        fotos = list((self.d / "e/mudar-socket").glob("foto-*.json"))
        self.assertEqual((len(informes), len(fotos)), (1, 1))
        informe = informes[0].read_text()
        self.assertIn("4 de 4 ventanas como estaban", informe)
        self.assertIn("«Dos» (dormido desde 01/12 20:30", informe)

        # otra vez: ya está mudado, y no toca nada
        otra = self._correr("tmux", "mudar-socket", "--carpeta", str(self.nueva))
        self.assertEqual(otra.returncode, 0, otra.stdout + otra.stderr)
        self.assertIn("ya está mudado", otra.stdout)
        self.assertEqual(self._tmux(self.nuevo, "list-windows", "-t", "=juguete", "-F", "#{window_name}").split(),
                         ["Uno", "Dos", "Tres", "Cuatro"])
        # y telar, con la configuración nueva, habla con el servidor nuevo
        socket = self._correr("tmux", "socket")
        self.assertEqual(socket.stdout.strip(), str(self.nuevo))
        hilos = json.loads(self._correr("hilos", "--json").stdout)
        self.assertEqual({h["nombre"] for h in hilos["hilos"] if h.get("vivo")}, {"Uno", "Dos", "Tres", "Cuatro"})

    def test_desde_adentro_del_tmux_viejo_no_se_hace(self):
        armado = subprocess.run([sys.executable, "-c", ARMAR, json.dumps(self.sids)], capture_output=True, text=True,
                                env=self.env, cwd=self.d, timeout=120)
        self.assertEqual(armado.returncode, 0, armado.stderr)
        pid = self._tmux(self.viejo, "display-message", "-p", "-t", "=juguete:", "#{pid}").strip()
        self.env["TMUX"] = f"{self.viejo},{pid},0"
        r = self._correr("tmux", "mudar-socket", "--carpeta", str(self.nueva))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("corro adentro del tmux que voy a matar", r.stdout, r.stderr)
        self.assertEqual(self._tmux(self.viejo, "list-windows", "-t", "=juguete", "-F", "#{window_name}").split(),
                         ["Uno", "Dos", "Tres", "Cuatro"])
        self.assertNotIn("[tmux]", (self.d / "c/config.toml").read_text())

    def test_pasada_la_hora_tope_no_hace_nada(self):
        r = self._correr("tmux", "mudar-socket", "--carpeta", str(self.nueva), "--hasta", "2020-01-01T00:00")
        self.assertEqual(r.returncode, 1)
        self.assertIn("ya pasó la hora tope", r.stdout)
        self.assertNotIn("[tmux]", (self.d / "c/config.toml").read_text())
        # el informe queda igual: quien la programó tiene que saber que no hizo nada
        self.assertIn("ya pasó la hora tope", next((self.d / "e/mudar-socket").glob("informe-*.md")).read_text())


if __name__ == "__main__":
    unittest.main()
