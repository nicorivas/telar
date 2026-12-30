"""La máquina sin terminales (telar.pseudoterminales): la falla dicha con su causa, de quién son, el aviso de `telar
doctor`, y `telar mirar`, que no crea más que su vista.

Ninguna prueba agota las terminales de la máquina: la falla se simula. Las de tmux van en un servidor propio.
"""

from __future__ import annotations

import asyncio
import contextlib
import errno
import io
import os
import shutil
import subprocess
import tempfile
import time
import unittest
from types import SimpleNamespace
from unittest import mock

from comun import Prueba, matar_tmux  # noqa: E402  (pone src/ en el camino)

from telar import movil, remoto, terminal
from telar import pseudoterminales as pt
from telar.modelo import Hilo
from telar.ordenes import doctor, mirar

#: lo que dice tmux en macOS cuando no hay más
TMUX_DIJO = "create window failed: fork failed: Device not configured\n"

#: `lsof -F pr /dev/ptmx`: tmux tiene la 1 y la 12; un agente, la 3 y la 4
LSOF = "p100\nf5\nr0xf000001\nf6\nr0xf00000c\np200\nf31\nr0xf000003\nf32\nr0xf000004\n"
#: `ps -axo tty=,pid=,ppid=,uid=,comm=`. La 5 y la 6: un shell cuya ventana tmux ya cerró, y otro cuyo padre no está. La
#: 7, de una sesión de ssh (el lado de afuera es de root y no se ve). La 8, nadie
PS = """??         100     1   501 tmux
??         300     1     0 /usr/libexec/sshd-session
ttys001    101   100   501 -zsh
ttys001    200   101   501 /Una Carpeta/claude
ttys005    105   100   501 -zsh
ttys006    106     1   501 -zsh
ttys006    116   106   501 vim
ttys007    107   300   501 -bash
"""
ABIERTAS = {f"ttys{n:03d}" for n in (1, 3, 4, 5, 6, 7, 8, 12)}


class DeQuienSon(Prueba):
    def test_por_programa(self):
        r = {p.nombre: (p.cuantas, p.pid) for p in pt.repartir(ABIERTAS, LSOF, PS)}
        self.assertEqual(r, {"tmux": (2, 100), "claude": (2, 200), "zsh sin dueño": (2, 0), "sshd-session": (1, 300),
                             "sin programa a la vista": (1, 0)})

    def test_del_que_tiene_mas_al_que_tiene_menos_y_en_que_proceso(self):
        lsof = "p1\nr0xf000001\np2\nr0xf000002\nr0xf000003\nr0xf000004\np9\nr0xf000005\n"
        ps = "?? 1 1 501 claude\n?? 2 1 501 claude\n?? 9 1 501 tmux\n"
        lista = pt.repartir({f"ttys00{n}" for n in range(1, 6)}, lsof, ps)
        self.assertEqual([str(p) for p in lista], ["claude 4 (3 en el pid 2)", "tmux 1 (pid 9)"])

    def test_salidas_vacias_o_raras(self):
        self.assertEqual(pt.repartir(set(), "", ""), [])
        self.assertEqual(pt.repartir({"ttys001"}, "ruido\nr0xf000001\n", "ruido\n")[0].cuantas, 1)

    def test_los_shells_sueltos(self):
        """El de la 5 (hijo de tmux, su ventana ya no está); no el de la 6, que tiene un vim, ni el de ssh, ni los de tmux."""
        self.assertEqual(pt.shells_sueltos(ABIERTAS, LSOF, PS, "501"), [105])
        self.assertEqual(pt.shells_sueltos(ABIERTAS, LSOF, PS, "502"), [], "los de otra cuenta no son suyos")
        con_hijo = PS + "??   900 105 501 servidor\n"
        self.assertEqual(pt.shells_sueltos(ABIERTAS, LSOF, con_hijo, "501"), [], "algo que lanzó sigue corriendo")

    def test_sin_lsof_no_se_acusa_a_nadie(self):
        with mock.patch.object(pt.sys, "platform", "darwin"), mock.patch.object(pt, "abiertas_macos", return_value=ABIERTAS), \
                mock.patch.object(pt.subprocess, "run", side_effect=lambda o, **k: SimpleNamespace(stdout="" if "lsof" in o[0] else PS)):
            self.assertEqual((pt.sueltos(), pt.programas()), ([], []))

    def test_los_ttys_viejos_no_cuentan(self):
        with mock.patch.object(pt.os, "listdir", return_value=["ttys0", "ttysf", "ttys000", "ttys510", "ptmx", "tty"]):
            self.assertEqual(pt.abiertas_macos(), {"ttys000", "ttys510"})


class LaFalla(Prueba):
    def setUp(self):
        super().setUp()
        for p in (mock.patch.object(pt.sys, "platform", "darwin"),
                  mock.patch.object(pt, "uso", return_value=pt.Uso(511, 511)),
                  mock.patch.object(pt, "programas", return_value=pt.repartir(ABIERTAS, LSOF, PS))):
            p.start()
            self.addCleanup(p.stop)

    def test_dice_cuantas_de_quien_y_que_hacer(self):
        m = pt.falla(TMUX_DIJO)
        self.assertTrue(m.startswith("esta máquina se quedó sin terminales: 511 de 511 en uso. "), m)
        self.assertIn("tmux 2 (pid 100)", m)
        self.assertIn("sudo sysctl -w kern.tty.ptmx_max=999", m)
        self.assertNotIn("Device", m)
        self.assertNotIn("\n", m)

    def test_con_el_tope_al_maximo_no_propone_subirlo(self):
        self.assertNotIn("sysctl", pt.mensaje(pt.Uso(999, 999), []))

    def test_sin_poder_contar_igual_lo_dice(self):
        self.assertTrue(pt.mensaje(None, []).startswith("esta máquina se quedó sin terminales. Cierra"))

    def test_otra_queja_no_es_esta(self):
        self.assertEqual(pt.falla("can't find window: @3"), "")
        self.assertEqual(pt.falla(OSError(errno.EMFILE, "Too many open files")), "")

    def test_en_linux_solo_si_estan_todas(self):
        dijo = "create window failed: fork failed: No space left on device"
        with mock.patch.object(pt.sys, "platform", "linux"):
            self.assertIn("kernel.pty.max=1022", pt.falla(dijo))
            with mock.patch.object(pt, "uso", return_value=pt.Uso(5, 4096)):
                self.assertEqual(pt.falla(dijo), "", "con terminales libres, es el disco u otra cosa")

    def test_lo_que_abre_ventanas_tambien_lo_dice(self):
        from telar.mux.tmux import Tmux

        mux = Tmux(SimpleNamespace(sesion="telar", raiz="/"))
        self.assertTrue(str(mux._queja(["new-window"], TMUX_DIJO)).startswith("esta máquina se quedó sin"))
        with mock.patch("telar.mux.tmux.correr", return_value=SimpleNamespace(returncode=1, stderr=TMUX_DIJO, stdout="")):
            with self.assertRaisesRegex(RuntimeError, "se quedó sin terminales"):
                movil._tmux("new-window")

    def test_llega_a_la_pagina_entera_y_en_el_cierre_su_comienzo(self):
        """Sin PTY no hay `mirar` que lo diga: lo dice `puente`, y con el código que no hace reconectar."""
        ws = SimpleNamespace(send_text=mock.AsyncMock(), close=mock.AsyncMock())
        with mock.patch.object(terminal.os, "openpty", side_effect=OSError(errno.ENXIO, "Device not configured")):
            asyncio.run(terminal.puente(ws, "Faro", 80, 24))
        self.assertIn("kern.tty.ptmx_max=999", ws.send_text.call_args.args[0])
        cierre = ws.close.call_args.kwargs
        self.assertEqual(cierre["code"], terminal.NO_SE_PUDO)
        self.assertLessEqual(len(cierre["reason"].encode()), 123)
        self.assertIn("511 de 511", cierre["reason"])
        self.assertTrue(cierre["reason"].endswith("…"), "cortado: la página lo completa con lo que salió")

    def test_otro_error_del_pty_se_dice_tal_cual(self):
        ws = SimpleNamespace(send_text=mock.AsyncMock(), close=mock.AsyncMock())
        with mock.patch.object(terminal.os, "openpty", side_effect=OSError(errno.EMFILE, "Too many open files")):
            asyncio.run(terminal.puente(ws, "Faro", 80, 24))
        self.assertIn("Too many open files", ws.close.call_args.kwargs["reason"])


class LoQueDiceDoctor(Prueba):
    def con(self, u, lista=(), sueltos=()):
        with mock.patch.object(pt, "uso", return_value=u), mock.patch.object(pt, "sueltos", return_value=list(sueltos)), \
                mock.patch.object(pt, "programas", return_value=list(lista)) as programas:
            return doctor._terminales(), programas.called

    def test_con_lugar_solo_cuenta(self):
        (r,), pregunto = self.con(pt.Uso(193, 511))
        self.assertEqual((r["estado"], r["dice"], pregunto), (doctor.OK, "193 de 511 en uso", False))

    def test_pocas_libres_avisa_con_quienes(self):
        (r,), _ = self.con(pt.Uso(420, 511), [pt.Programa("claude", 300, 7, 300)])
        self.assertEqual(r["estado"], doctor.AVISO)
        self.assertIn("claude 300 (pid 7)", r["dice"])
        self.assertTrue(r["arreglo"])

    def test_avisa_de_los_shells_sueltos_aunque_queden_muchas(self):
        (_, r), _ = self.con(pt.Uso(193, 511), sueltos=range(100, 112))
        self.assertEqual(r["estado"], doctor.AVISO)
        self.assertIn("12 shells", r["dice"])
        self.assertIn("kill -HUP 100 101", r["arreglo"])
        self.assertEqual(len(self.con(pt.Uso(193, 511), sueltos=[1, 2])[0]), 1, "un par no se dice")

    def test_ninguna_libre_es_falla_y_sin_saber_nada(self):
        (r,), _ = self.con(pt.Uso(511, 511))
        self.assertEqual(r["estado"], doctor.FALLA)
        self.assertEqual(self.con(None)[0], [])


@unittest.skipUnless(shutil.which("tmux"), "sin tmux")
class MirarNoCreaNada(Prueba):
    """`telar mirar` contra un tmux propio, hasta el attach (que reemplazaría al proceso)."""

    def setUp(self):
        super().setUp()
        self.carpeta = tempfile.mkdtemp(prefix="telar-mirar-")
        self.addCleanup(shutil.rmtree, self.carpeta, ignore_errors=True)
        entorno = {k: v for k, v in os.environ.items() if k != "TMUX"} | {"TMUX_TMPDIR": self.carpeta}
        p = mock.patch.dict(os.environ, entorno, clear=True)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(matar_tmux, self.carpeta)
        self.tmux("-f", "/dev/null", "new-session", "-d", "-s", "otra", "-x", "120", "-y", "33", "sleep", "60")
        self.ventana = self.tmux("display-message", "-p", "-t", "=otra:", "#{window_id}").strip()

    def tmux(self, *args: str) -> str:
        return subprocess.run(["tmux", *args], capture_output=True, text=True, timeout=10).stdout

    def todo(self) -> list[str]:
        return self.tmux("list-windows", "-a", "-F", "#{session_name} #{window_id}").splitlines()

    def mirar(self, ventana: str) -> tuple[int, str, mock.Mock]:
        """Con la configuración diciendo una sesión («telar») que no existe en este tmux."""
        hilo = Hilo(id=ventana, nombre="Faro")
        tel = SimpleNamespace(por_nombre=lambda n: hilo, vivo=lambda h: True)
        dicho = io.StringIO()
        with mock.patch.object(mirar._comun, "tejer", return_value=tel), \
                mock.patch.object(mirar.os, "execvp") as execvp, contextlib.redirect_stderr(dicho):
            codigo = mirar.main(["Faro", "--vista", "ver-1"], SimpleNamespace(config=SimpleNamespace(sesion="telar")))
        return codigo, dicho.getvalue(), execvp

    def test_su_ventana_ya_no_esta(self):
        antes = self.todo()
        codigo, dicho, execvp = self.mirar("@99")
        self.assertEqual(codigo, 2)
        self.assertEqual(dicho.strip(), "telar: la ventana de «Faro» se cerró en esta máquina: retómalo primero")
        self.assertFalse(execvp.called)
        self.assertEqual(self.todo(), antes, "ni una sesión ni una ventana nuevas")

    def test_su_ventana_esta_en_otra_sesion(self):
        """La sesión de la configuración no está: antes quedaba una suelta, con un shell. Ahora mira la ventana."""
        codigo, dicho, execvp = self.mirar(self.ventana)
        self.assertEqual((codigo, dicho), (0, ""))
        self.assertTrue(execvp.called)
        self.assertEqual(sorted(self.todo()), sorted([f"otra {self.ventana}", f"ver-1 {self.ventana}"]))
        medida = self.tmux("display-message", "-p", "-t", self.ventana, "#{window_width}x#{window_height}").strip()
        self.assertEqual(medida, "120x33", "armar la vista no le cambia el tamaño")

    def test_al_irse_la_vista_la_ventana_queda_y_al_reves(self):
        self.mirar(self.ventana)
        self.tmux("kill-session", "-t", "=ver-1")
        self.assertEqual(self.todo(), [f"otra {self.ventana}"])
        self.tmux("new-session", "-d", "-s", "testigo", "sleep", "60")
        self.mirar(self.ventana)
        self.tmux("kill-window", "-t", f"=otra:{self.ventana}")
        self.assertEqual([x.split()[0] for x in self.todo()], ["testigo"], "sin su ventana, la vista se cierra")

    def test_sin_terminales_no_queda_la_vista_ni_el_error_crudo(self):
        falla = SimpleNamespace(returncode=1, stderr=TMUX_DIJO)
        with mock.patch.object(mirar.subprocess, "run", return_value=falla), \
                mock.patch.object(pt, "uso", return_value=pt.Uso(511, 511)), \
                mock.patch.object(pt, "programas", return_value=[]):
            codigo, dicho, execvp = self.mirar(self.ventana)
        self.assertEqual((codigo, execvp.called), (2, False))
        self.assertTrue(dicho.startswith("telar: esta máquina se quedó sin terminales: 511 de 511"), dicho)
        self.assertNotIn("fork failed", dicho)

    def test_la_ventana_de_paso_no_lleva_el_shell_de_la_persona(self):
        """Un shell al que le cierran la ventana mientras arranca puede quedar vivo para siempre, con su terminal."""
        orden = movil.ordenes_ver("ver-1", "@1")[0]
        nueva = orden[orden.index("new-session"):]
        self.assertEqual(nueva[:nueva.index(";")], ["new-session", "-d", "-s", "ver-1", "sleep", "1"])
        guion = remoto.guion_ver("@1/1a2b3c4d", "Faro")
        self.assertIn('new-session -d -s "$v" sleep 1 ', guion)
        self.assertNotIn("new-session -d -t", guion)

    def test_mirar_muchas_veces_no_deja_nada_corriendo(self):
        """Cada proceso que tmux lanza para una vista muere con ella: al rato, del servidor cuelga solo el hilo."""
        servidor = self.tmux("display-message", "-p", "#{pid}").strip()
        for n in range(60):
            for orden in movil.ordenes_ver(f"ver-{n}", self.ventana):
                self.tmux(*orden)
            self.tmux("kill-session", "-t", f"=ver-{n}")
        hijos = lambda: subprocess.run(["pgrep", "-P", servidor], capture_output=True, text=True).stdout.split()
        limite = time.monotonic() + 5
        while time.monotonic() < limite and len(hijos()) > 1:
            time.sleep(0.1)
        self.assertEqual(len(hijos()), 1)


if __name__ == "__main__":
    unittest.main()
