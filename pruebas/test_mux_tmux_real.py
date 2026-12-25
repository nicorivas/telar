"""tmux de verdad: una sesión propia, creada y cerrada aquí.

Lo demás de tmux se prueba con un doble en `test_mux_tmux.py`, que mira la forma exacta
de cada orden. Esto es la otra mitad: que esas órdenes hagan lo que dicen contra el tmux
instalado, que es lo único que nota un cambio de versión. Nunca toca otra sesión, ni el
servidor de la persona: corre en uno propio (`TMUX_TMPDIR` en una carpeta nueva, sin
`TMUX`), porque tejer también le limpia el entorno global al servidor.
"""
import contextlib
import io
import os
import shutil
import signal
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from pruebas import comun  # pone src/ en el path

from telar.config import Config
from telar.mux import ErrorDeMux
from telar.mux.tmux import Tmux

SESION = "telar-pruebas-mux"
HAY_TMUX = shutil.which("tmux") is not None


def _mux(sesion=SESION):
    return Tmux(Config(multiplexor="tmux", sesion=sesion))


@unittest.skipUnless(HAY_TMUX, "sin tmux instalado")
class ContraTmuxDeVerdad(comun.Prueba):
    """Una sesión propia, creada y cerrada aquí. Sin `TELAR_*` (`comun.Prueba`): corridas desde un hilo, con su
    `TELAR_HILO`, telar se cree un agente y no mueve el foco, y las pruebas de ir a un tab fallaban."""

    @classmethod
    def setUpClass(cls):
        cls.socket = tempfile.mkdtemp(prefix="telar-mux-real-")
        cls.entorno = {clave: os.environ.get(clave) for clave in ("TMUX_TMPDIR", "TMUX")}
        os.environ["TMUX_TMPDIR"] = cls.socket
        os.environ.pop("TMUX", None)  # dentro de tmux, apuntaría al servidor de la persona
        cls.mux = _mux()
        cls.mux.tejer()

    @classmethod
    def tearDownClass(cls):
        comun.matar_tmux(cls.socket)
        for clave, valor in cls.entorno.items():
            if valor is None:
                os.environ.pop(clave, None)
            else:
                os.environ[clave] = valor
        shutil.rmtree(cls.socket, ignore_errors=True)

    def test_la_sesion_esta_viva_y_tiene_un_tab(self):
        self.assertTrue(self.mux.disponible())
        self.assertTrue(self.mux.viva())
        self.assertGreaterEqual(len(self.mux.tabs()), 1)

    def test_la_sesion_tiene_los_ganchos_del_foco(self):
        from telar.mux.tmux import GANCHOS_FOCO, ejecutable_telar

        if not ejecutable_telar():
            self.skipTest("sin telar en el PATH: no hay a quién avisarle")
        ganchos = self.mux._tmux("show-hooks", "-t", f"={SESION}:")
        for gancho in GANCHOS_FOCO:
            self.assertIn(gancho, ganchos)
        self.assertIn("tiempo marcar", ganchos)

    def test_crear_renombrar_y_cerrar_un_tab(self):
        tab = self.mux.crear_tab(nombre="telar-uno")
        self.assertIn("telar-uno", [t.nombre for t in self.mux.tabs()])
        self.mux.renombrar_tab(tab.id, "telar-dos")
        self.assertIn("telar-dos", [t.nombre for t in self.mux.tabs()])
        self.mux.cerrar_tab(tab.id)
        self.assertNotIn("telar-dos", [t.nombre for t in self.mux.tabs()])

    def test_el_tab_activo_cambia_al_ir(self):
        primero = self.mux.tabs()[0]
        otro = self.mux.crear_tab(nombre="telar-activo")
        self.mux.ir_a_tab(primero.id)
        self.assertEqual((self.mux.tab_activo() or primero).id, primero.id)
        self.mux.ir_a_tab(otro.id)
        self.assertEqual((self.mux.tab_activo() or otro).id, otro.id)
        self.mux.cerrar_tab(otro.id)

    def test_escribir_en_un_pane_sin_enviar_no_ejecuta(self):
        tab = self.mux.crear_tab(nombre="telar-escribir")
        pane = self.mux.panes(tab.id)[0]
        self.mux.escribir_pane(pane.id, "echo telar")
        volcado = self.mux._tmux("capture-pane", "-p", "-t", pane.id)
        self.assertIn("echo telar", volcado)
        with self.assertRaises(ErrorDeMux):  # el salto ES el ↩: no se escribe a escondidas
            self.mux.escribir_pane(pane.id, "echo telar\n")
        self.mux.cerrar_tab(tab.id)

    def test_mover_un_pane_de_un_tab_a_otro(self):
        origen = self.mux.crear_tab(nombre="telar-origen")
        destino = self.mux.crear_tab(nombre="telar-destino")
        pane = self.mux.panes(origen.id)[0]
        self.mux.mover_pane(pane.id, tab=destino.id)
        self.assertIn(pane.id, [p.id for p in self.mux.panes(destino.id)])
        self.assertNotIn(origen.nombre, [t.nombre for t in self.mux.tabs()])  # quedó vacío
        self.mux.cerrar_tab(destino.id)

    def test_el_comando_que_corre_un_pane_se_ve(self):
        tab = self.mux.crear_tab(nombre="telar-comando", comando=["sleep", "30"])
        # el proceso tarda un parpadeo en reemplazar a la shell: se espera, no se adivina
        comandos: list[str] = []
        for _ in range(20):
            comandos = [p.comando for p in self.mux.panes(tab.id)]
            if any("sleep" in c for c in comandos):
                break
            time.sleep(0.1)
        self.assertTrue(any("sleep" in c for c in comandos), comandos)
        self.mux.cerrar_tab(tab.id)

    def test_un_tab_que_no_existe_se_queja_claro(self):
        with self.assertRaises(ErrorDeMux):
            self.mux.ir_a_tab("@99999")


def sin_tmux() -> dict:
    """El entorno de este proceso sin `TMUX`: cada llamada a tmux de estas pruebas va con `-S` y con esto, para que ni por
    descuido alcance al servidor de la persona."""
    return {k: v for k, v in os.environ.items() if k != "TMUX"}


class ServidorPropio(comun.Prueba):
    """Un servidor de tmux propio para cada prueba (`TMUX_TMPDIR` en una carpeta nueva, sin `TMUX`), su pid y su
    socket, y una guardia sobre las señales de telar: solo a ese pid, nunca a otro. Al terminar se lo mata por su pid
    (sin socket, `kill-server -S` no lo encuentra) y con `-S`."""

    SESION = "telar-pruebas-ciego"

    def setUp(self):
        super().setUp()
        from telar.mux import tmux as t

        self.t = t
        self.carpeta = Path(tempfile.mkdtemp(prefix="telar-mux-ciego-"))
        self.addCleanup(shutil.rmtree, self.carpeta, True)
        for clave in ("TMUX_TMPDIR", "TMUX"):
            antes = os.environ.get(clave)
            self.addCleanup(lambda c=clave, v=antes: os.environ.__setitem__(c, v) if v is not None else os.environ.pop(c, None))
        os.environ["TMUX_TMPDIR"] = str(self.carpeta)
        os.environ.pop("TMUX", None)
        self.socket = t.ruta_socket()
        # la ruta que se le va a borrar es la de esta prueba, dentro de su carpeta: nunca la de la persona
        self.assertTrue(str(self.socket).startswith(os.path.realpath(self.carpeta) + "/"), self.socket)
        self.mux = _mux(self.SESION)
        self.mux.tejer()
        hecho = subprocess.run(["tmux", "-S", str(self.socket), "display-message", "-p", "-t", f"={self.SESION}:", "#{pid}"],
                               capture_output=True, text=True, env=sin_tmux(), timeout=10)
        self.pid = int(hecho.stdout.strip())
        self.addCleanup(self._matar)
        # la guardia: telar solo le puede mandar señales al servidor de esta prueba
        self.senales: list[tuple[int, int]] = []
        self.dejar_pasar = True
        verdadero = os.kill

        def guardia(pid, senal):
            if pid != self.pid:
                raise AssertionError(f"una señal a {pid}, que no es el servidor de la prueba ({self.pid})")
            self.senales.append((pid, senal))
            if self.dejar_pasar:
                verdadero(pid, senal)

        parche = mock.patch.object(t.os, "kill", guardia)
        parche.start()
        self.addCleanup(parche.stop)

    def _matar(self):
        subprocess.run(["tmux", "-S", str(self.socket), "kill-server"], capture_output=True, env=sin_tmux(), timeout=10)
        try:
            os.kill(self.pid, signal.SIGTERM)  # el de la prueba, por su pid: sin socket, kill-server no lo alcanza
        except OSError:
            pass

    def el_pid_que_contesta(self) -> int:
        hecho = subprocess.run(["tmux", "-S", str(self.socket), "display-message", "-p", "#{pid}"],
                               capture_output=True, text=True, env=sin_tmux(), timeout=10)
        return int(hecho.stdout.strip()) if hecho.returncode == 0 else 0


@unittest.skipUnless(HAY_TMUX, "sin tmux instalado")
class VivoMuertoONoLoVeo(ServidorPropio):
    """Lo que pasó el 4-dic-2026: la limpieza de /tmp se llevó el socket de tmux con el servidor vivo, y telar lo tomó por
    «no hay ventanas». Aquí se le borra el socket al servidor de la prueba."""

    def test_el_servidor_se_encuentra_por_su_ruta_aunque_no_este_su_socket(self):
        self.assertEqual(self.t.servidores(self.socket), [self.pid])
        os.unlink(self.socket)
        self.assertEqual(self.t.servidores(self.socket), [self.pid])
        self.assertEqual(self.t.servidores(self.carpeta / "otra" / "default"), [], "otra ruta: ninguno")

    def test_sin_socket_se_lo_pide_de_vuelta_y_lo_ve(self):
        os.unlink(self.socket)
        registro = io.StringIO()
        with contextlib.redirect_stderr(registro):
            self.assertTrue(self.mux.viva())
        self.assertEqual(self.senales, [(self.pid, signal.SIGUSR1)])
        self.assertTrue(self.socket.exists())
        self.assertEqual(self.el_pid_que_contesta(), self.pid, "el mismo servidor, no uno nuevo")
        self.assertIn(self.SESION, [s for s in self.mux._tmux("list-sessions", "-F", "#{session_name}").split()])
        self.assertIn("lo veo de nuevo", registro.getvalue())

    def test_si_no_vuelve_no_crea_nada_y_lo_dice(self):
        from telar.mux.base import Ciego

        os.unlink(self.socket)
        self.dejar_pasar = False  # la señal no llega: el socket no vuelve
        registro = io.StringIO()
        with mock.patch.object(self.t, "ESPERA_SOCKET", 0.2), contextlib.redirect_stderr(registro):
            with self.assertRaisesRegex(Ciego, rf"pid {self.pid}"):
                self.mux.viva()
            with self.assertRaises(Ciego):
                self.mux.panes()
            # ni abrir un hilo ni tejer la sesión: los dos levantaban un segundo servidor
            with self.assertRaises(Ciego):
                self.mux.crear_tab(nombre="telar-segundo")
            with self.assertRaises(Ciego):
                self.mux.tejer()
            # tampoco quien abre ventanas sin pasar por `Tmux` (telar.movil.crear): pregunta lo mismo
            with self.assertRaises(Ciego):
                self.t.hay_sesion(self.SESION)
        self.assertFalse(self.socket.exists(), "nadie levantó un servidor nuevo en su lugar")
        self.assertEqual(self.t.servidores(self.socket), [self.pid])
        self.assertIn("sigo sin verlo", registro.getvalue())
        # con la señal de verdad, lo ve de nuevo y todo sigue ahí
        self.dejar_pasar = True
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertTrue(self.mux.viva())
        self.assertEqual(self.el_pid_que_contesta(), self.pid)

    def test_sin_su_carpeta_tambien(self):
        # la limpieza de /tmp puede llevarse la carpeta entera (tmux-<uid>): el cliente la rehace, y el servidor su socket
        shutil.rmtree(self.socket.parent)
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertTrue(self.mux.viva())
        self.assertEqual(self.senales, [(self.pid, signal.SIGUSR1)])
        self.assertEqual(self.el_pid_que_contesta(), self.pid)

    def test_si_otro_servidor_tomo_su_lugar_no_crea_la_sesion_ahi(self):
        # sin socket, alguien corrió `tmux` y levantó otro servidor en la misma ruta: ese contesta, sin la sesión de los
        # hilos. Crearla ahí los dejaría repartidos en dos
        from telar.mux.base import Ciego

        os.unlink(self.socket)
        otro = subprocess.run(["tmux", "-S", str(self.socket), "new-session", "-d", "-s", "otra"], capture_output=True,
                              text=True, env=sin_tmux(), timeout=10)
        self.assertEqual(otro.returncode, 0, otro.stderr)
        self.addCleanup(subprocess.run, ["tmux", "-S", str(self.socket), "kill-server"], capture_output=True,
                        env=sin_tmux(), timeout=10)
        nuevo = self.el_pid_que_contesta()
        self.assertNotEqual(nuevo, self.pid)
        self.assertEqual(sorted(self.t.servidores(self.socket)), sorted([self.pid, nuevo]))
        with self.assertRaisesRegex(Ciego, "2 servidores"):
            self.mux.viva()
        with self.assertRaises(Ciego):
            self.mux.crear_tab(nombre="telar-repartido")
        sesiones = subprocess.run(["tmux", "-S", str(self.socket), "list-sessions", "-F", "#{session_name}"],
                                  capture_output=True, text=True, env=sin_tmux(), timeout=10).stdout.split()
        self.assertEqual(sesiones, ["otra"], "en el nuevo no se creó nada")
        self.assertEqual(self.senales, [])

    def test_muerto_es_muerto(self):
        # `kill-server` deja el archivo del socket: tmux dice «no server running», y nadie está atado a esa ruta
        subprocess.run(["tmux", "-S", str(self.socket), "kill-server"], capture_output=True, env=sin_tmux(), timeout=10)
        for _ in range(50):
            if not self.t.servidores(self.socket):
                break
            time.sleep(0.05)
        self.assertFalse(self.mux.viva())
        self.assertEqual(self.senales, [], "a un muerto no se le piden cosas")


if __name__ == "__main__":
    unittest.main()
