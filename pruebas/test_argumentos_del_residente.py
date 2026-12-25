"""Los `[agentes.<carpeta>] argumentos` de un residente (sus permisos, lo que se le prohíbe) van en la línea de comando
cada vez que se abre o se retoma su agente, por el camino que sea; y doctor avisa del que corre sin ellos.

Antes solo iban al abrirlo por un encargo: al dormirse y despertar, al revivir la sesión, al rotar en frío, al retomarlo
desde otra máquina, su agente quedaba como `claude --resume <id>` a secas, y sus prohibiciones no regían."""

from __future__ import annotations

import json
import os
import re
import shlex
import stat
import subprocess
import time
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import test_dormir as td
from comun import RAIZ  # noqa: E402  (pone src/ en el camino)
from test_agente_toml import ConAgentes, _cli

from telar import agentes as m
from telar import config as mod_config
from telar import dormir
from telar import estado as mod_estado
from telar import remoto as mod_remoto
from telar.agente import lanzar
from telar.agente.claude_code import ClaudeCode
from telar.mux import ErrorDeMux
from telar.ordenes import doctor

SID = "s-faro"
#: con valores de varias palabras y paréntesis, como los de verdad; el último, lo que tiene prohibido
ARGUMENTOS = ("--permission-mode", "acceptEdits", "--allowedTools", "Read", "Bash(telar *)",
              "--disallowedTools", "Bash(correo enviar:*)", "Bash(rm -rf:*)")
EN_LA_LINEA = shlex.join(ARGUMENTOS)
CASA = mod_config.Remoto(nombre="casa", destino="ana@casa", raiz="~/repo")


class ConFaro(ConAgentes):
    """Faro, un residente con `argumentos` en la configuración y una conversación en disco; Cronista, sin ellos."""

    def setUp(self):
        super().setUp()
        claude = self.raiz / "claude-config"
        entorno = mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": str(claude)})
        entorno.start()
        self.addCleanup(entorno.stop)
        dormir._LEIDAS.clear()
        self.archivo = claude / "projects" / "p" / f"{SID}.jsonl"
        self.archivo.parent.mkdir(parents=True)
        self.archivo.write_text('{"type":"user","message":{"content":"hola"}}\n')
        os.utime(self.archivo, (time.time() - 7200, time.time() - 7200))
        self.config = mod_config.Config(
            raiz=self.raiz, estado=self.raiz / ".estado", agentes_carpeta="agentes", agentes_rotar_mb=1,
            agente=mod_config.Agente(nombre="claude-code", carpeta="hilo"), hilos=mod_config.Hilos(dormir_tras=1800),
            agentes_extra=(mod_config.AgenteExtra(clave="faro", argumentos=ARGUMENTOS),))
        self.ctx = SimpleNamespace(config=self.config, perfil=None)
        self.est = mod_estado.abrir(self.config)
        self.est.vincular("Faro", "agentes/faro")
        self.est.anotar_sesion("Faro", SID, panel="%1")
        self.casa = self.raiz / "agentes" / "faro"

    def con_ellos(self, comando, retoma: str = SID) -> str:
        """La línea de `comando`: lleva los argumentos, enteros y citados, y retoma esa conversación (si se dice)."""
        linea = comando[-1]
        self.assertIn(EN_LA_LINEA, linea)
        if retoma:
            self.assertRegex(linea, rf"claude --resume {retoma} .*{re.escape(EN_LA_LINEA)}")
        return linea

    def telar(self, mux):
        hilos = mux.hilos()
        return SimpleNamespace(mux=mux, estado=self.est, hilos=hilos, vivo=lambda h: True, viva=True, aviso="",
                               vivos={h.nombre: h for h in hilos}, raiz=self.raiz,
                               por_nombre=lambda n: next((h for h in hilos if h.nombre == n), None))


class CadaCamino(ConFaro):
    def test_retomado_por_su_carpeta_o_por_su_nombre_y_el_mensaje_va_antes(self):
        for carpeta in (self.casa, None):
            linea = self.con_ellos(lanzar.para_hilo(self.config, "Faro", carpeta, "revisa la lámpara").comando)
            self.assertIn(f"--resume {SID} 'revisa la lámpara' {EN_LA_LINEA}", linea)

    def test_un_hilo_que_no_es_suyo_no_los_lleva(self):
        (self.casa / "obra").mkdir()
        for hilo, carpeta in (("Obra", self.casa / "obra"), ("Cronista", self.raiz / "agentes" / "cronista"), ("Otro", None)):
            self.assertNotIn("--disallowedTools", lanzar.para_hilo(self.config, hilo, carpeta).comando[-1])

    def test_dormido_y_despertado(self):
        mux = td.FalsoMux(["Faro"])
        self.est.anotar_dormido("Faro", {"panel": "%1", "conversacion": SID})
        hecho = dormir.despertar(self.config, "Faro", mensaje="↯ mensaje nuevo", mux=mux)
        self.assertIn(f"conversación {SID}", hecho)
        self.con_ellos(mux.abiertos[-1][1])

    def test_revivido_al_levantar_la_sesion_de_nuevo(self):
        from telar import socket_propio

        creados = []
        mux = SimpleNamespace(viva=lambda: False, tabs=lambda: [], hilos=lambda: [], panes=lambda *_: [],
                              tejer=lambda: None, ir=lambda *_: None,
                              crear_tab=lambda n, **k: creados.append(k["comando"]) or SimpleNamespace(id="@1"))
        foto = SimpleNamespace(ventanas=[socket_propio.Ventana(posicion=1, nombre="Faro", tipo="despierto", conversacion=SID)], activa="")
        with mock.patch("telar.mux.tmux.Tmux", return_value=mux):
            r = socket_propio.revivir(self.config, foto)
        self.assertIn("retoma su conversación", r[0].hecho)
        self.con_ellos(creados[0])

    def test_rotado_en_frio(self):
        # la que pesa demasiado no se retoma: empieza otra, que lee su relevo, con los mismos argumentos
        self.archivo.write_bytes(b"x" * (2 * 1024 * 1024))
        lanz = lanzar.para_hilo(self.config, "Faro", self.casa)
        self.assertEqual((lanz.retoma, lanz.rotada), ("", SID))
        self.assertIn("--session-id", self.con_ellos(lanz.comando, retoma=""))

    def test_por_un_encargo_y_el_nodo_al_que_esta_para_siempre(self):
        from telar import encargos

        creados = []
        with mock.patch("telar.movil.crear", side_effect=lambda n, c, comando, s:
                        creados.append(comando) or SimpleNamespace(direccion="telar-faro")), \
                mock.patch("telar.encargos.liberar", return_value=[]):
            for texto in ("↯ encargo", ""):
                encargos._abrir(self.ctx, self.agente("faro", self.config), texto)
        for comando in creados:
            self.con_ellos(comando)
        self.assertEqual(len(creados), 2)

    def test_retomado_con_la_orden_y_llegado_de_otra_maquina(self):
        from telar import mudanza
        from telar.ordenes import hilo as orden

        creados = []
        mux = SimpleNamespace(hilos=lambda: [], ir=lambda *_: None,
                              crear_tab=lambda n, **k: creados.append(k["comando"]) or SimpleNamespace(id="@1"))
        tel = self.telar(mux)
        with mock.patch.object(lanzar, "anotar"), mock.patch("builtins.print"):
            codigo = orden._retomar(self.ctx, tel, SimpleNamespace(nombre="Faro", archivado=True, sesiones=(SID,), id="Faro"))
            with mock.patch.object(mudanza, "inicio", return_value=(self.casa, "", "")):
                r = mudanza._abrir(self.ctx, tel, "Faro", SID, "agentes/faro", self.casa)
        self.assertEqual((codigo, r["ok"], len(creados)), (0, True, 2), r)
        for comando in creados:
            self.con_ellos(comando)

    def test_el_comando_que_se_copia_y_se_pega(self):
        codigo, salida, _ = _cli(self.config, "agente", "retomar", "--hilo", "Faro")
        self.assertEqual((codigo, shlex.split(salida)[1:]), (0, ["--resume", SID, *ARGUMENTOS]))
        codigo, salida, _ = _cli(self.config, "agente", "nuevo", "--hilo", "Faro", "--json")
        self.assertEqual((codigo, json.loads(salida)["comando"][1:]), (0, list(ARGUMENTOS)))

    def test_una_conversacion_nueva_en_su_casa(self):
        lanz = lanzar.nuevo(self.config, "faro 2", self.casa, "hola")
        self.con_ellos(lanz.comando, retoma="")
        self.assertEqual((lanz.agente, lanz.retoma), ("faro", ""))
        # la de «conversar» sobre algo de su casa: con sus permisos, sin anotarse como hilo del agente
        from telar.servicios import conversar

        creados = []
        mux = SimpleNamespace(crear_tab=lambda n, **k: creados.append(k["comando"]) or SimpleNamespace(id="@1"),
                              hilos=lambda: [])
        tel = SimpleNamespace(mux=mux, viva=True, aviso="", por_nombre=lambda n: None)
        with mock.patch("telar.ordenes._comun.tejer", return_value=tel):
            nombre = conversar._abrir(self.ctx, "La lámpara", "hola", "agentes/faro")
        self.con_ellos(creados[0], retoma="")
        self.assertNotIn(nombre, self.est.de_agente())

    def test_la_politica_vale_aunque_no_declare_modelo(self):
        self.definir("cronista", '[politica]\nniega = ["Bash(correo *)"]\n')
        linea = lanzar.para_hilo(self.config, "Cronista", self.raiz / "agentes" / "cronista").comando[-1]
        self.assertIn('"deny": ["Bash(correo *)"]', linea)

    def test_nadie_arma_por_su_cuenta_la_linea_de_un_agente(self):
        # el que envuelve sus propias palabras se salta `con_lo_suyo`. Un periódico que abre un hilo propio lleva los
        # `argumentos` de su proceso, no los de un agente
        usan = {str(f.relative_to(RAIZ / "src" / "telar")) for f in (RAIZ / "src" / "telar").rglob("*.py")
                if re.search(r"(?<!def )\benvolver\(", f.read_text(encoding="utf-8"))}
        self.assertEqual(usan, {"agente/lanzar.py", "encargos.py", "periodicos.py"})


class EnOtraMaquina(ConFaro):
    """Retomarlo desde aquí en la máquina donde vive (`remoto.abrir`): sus argumentos son los de la configuración de allá."""

    def _abrir(self, contesta, hilo="Faro", relativa="agentes/faro", conversacion=SID):
        lineas, pedidos = [], []
        mux = SimpleNamespace(crear_tab=lambda *a, **k: SimpleNamespace(id="@1"), marcar_remoto=lambda *_: None,
                              ir=lambda *_: None, hilos=lambda: [])
        with mock.patch.object(mod_remoto, "_ssh", side_effect=lambda r, g, *a: pedidos.append(g) or contesta), \
                mock.patch.object(mod_remoto, "crear_alla", side_effect=lambda c, r, n, linea: lineas.append(linea) or "@3/ab"), \
                mock.patch.object(mod_remoto, "ventana_abierta", return_value=None), mock.patch.object(lanzar, "anotar"):
            mod_remoto.abrir(self.ctx, self.telar(mux), hilo, CASA, relativa=relativa, conversacion=conversacion,
                             aviso="sigue")
        return lineas[0], pedidos[0]

    def test_los_pregunta_alla_y_los_pone(self):
        suyos = ["--permission-mode", "plan", "--disallowedTools", "Bash(correo enviar:*)"]
        contesta = (0, "bienvenida\n" + json.dumps({"hilo": "Faro", "agente": "faro", "argumentos": suyos}) + "\n", "")
        linea, pedido = self._abrir(contesta)
        self.assertEqual(shlex.split(pedido),
                         ["telar", "agentes", "argumentos", "Faro", "--json", "--carpeta", "~/repo/agentes/faro"])
        self.assertIn(f"--resume {SID} sigue {shlex.join(suyos)}", linea)
        linea, _ = self._abrir(contesta, conversacion="")
        self.assertRegex(linea, rf"--session-id \S+ sigue {re.escape(shlex.join(suyos))}")

    def test_si_alla_no_lo_dicen_no_abre_a_un_residente_y_a_otro_si(self):
        viejo = (2, "", "telar: no hay un agente «argumentos»")
        with self.assertRaisesRegex(ErrorDeMux, "no lo abro sin ellos"):
            self._abrir(viejo)
        self.assertIn(f"--resume {SID} sigue;", self._abrir(viejo, hilo="Obra", relativa="obra")[0])

    def test_lo_que_contesta_la_de_alla(self):
        codigo, salida, _ = _cli(self.config, "agentes", "argumentos", "Faro", "--carpeta", str(self.casa), "--json")
        self.assertEqual((codigo, json.loads(salida)), (0, {"hilo": "Faro", "agente": "faro", "argumentos": list(ARGUMENTOS)}))
        codigo, salida, _ = _cli(self.config, "agentes", "argumentos", "Otro", "--json")
        self.assertEqual((codigo, json.loads(salida)["argumentos"]), (0, []))


class LoAvisaDoctor(ConFaro):
    def revisar(self, args, config=None) -> list[dict]:
        ahora = time.time()
        tabla = {100: dormir.Proceso(100, 1, ahora, ("sh", "-c", "claude …")),
                 101: dormir.Proceso(101, 100, ahora, tuple(" ".join(args).split()))}
        with mock.patch("telar.ordenes._comun.tejer", return_value=self.telar(td.FalsoMux(["Faro"]))):
            return doctor._argumentos_vivos(SimpleNamespace(config=config or self.config), tabla=tabla)

    def test_sin_ellos_avisa_y_dice_como_relanzarlo(self):
        r, = self.revisar(("claude", "--resume", SID))
        self.assertEqual(r["estado"], doctor.AVISO)
        self.assertIn("«Faro» corre (pid 101)", r["dice"])
        self.assertIn("--permission-mode, --allowedTools, --disallowedTools", r["dice"])
        self.assertIn("telar hilo dormir Faro && telar hilo despertar Faro", r["arreglo"])
        self.assertIn("retoma la misma conversación", r["arreglo"])

    def test_con_ellos_esta_bien_y_sin_configurar_no_dice_nada(self):
        r, = self.revisar(("claude", "--resume", SID, "un mensaje", *ARGUMENTOS, "--effort", "high"))
        self.assertEqual(r["estado"], doctor.OK)
        sin = mod_config.Config(raiz=self.raiz, estado=self.raiz / ".estado", agentes_carpeta="agentes",
                                agente=self.config.agente)
        self.assertEqual(self.revisar(("claude", "--resume", SID), sin), [])

    def test_uno_distinto_o_de_mas_tambien_falta(self):
        r, = self.revisar(("claude", "--resume", SID, *ARGUMENTOS[:-1]))
        self.assertIn("configuración: --disallowedTools.", r["dice"])
        r, = self.revisar(("claude", "--resume", SID, *ARGUMENTOS, "Edit"))
        self.assertIn("configuración: --disallowedTools.", r["dice"])

    def test_sin_ver_su_proceso_no_se_lo_juzga(self):
        self.assertEqual(self.revisar(("vim",)), [])

    def test_al_que_esta_para_siempre_dormir_no_lo_cierra(self):
        self.definir("faro", 'residente = "siempre"\n')
        r, = self.revisar(("claude", "--resume", SID))
        self.assertIn("telar hilo archivar --cerrar --sin-avisar --hilo Faro && telar hilo retomar Faro", r["arreglo"])

    def test_dice_si_su_conversacion_empezara_otra(self):
        self.archivo.write_bytes(b"x" * (2 * 1024 * 1024))
        r, = self.revisar(("claude", "--resume", SID))
        self.assertIn("empezará otra", r["arreglo"])

    def test_con_un_proceso_de_verdad(self):
        # lo que `ps` dice de un agente abierto con `envolver`: sin comillas, y colgando de su `sh -c`
        falso = self.raiz / "bin" / "claude"
        falso.parent.mkdir()
        falso.write_text("#!/bin/sh\nsleep 30; true\n")
        falso.chmod(falso.stat().st_mode | stat.S_IXUSR)
        esperados = m.argumentos_de(self.agente("faro", self.config), ClaudeCode(self.config))
        for lleva, faltan in ((ARGUMENTOS, []), ((), ["--permission-mode", "--allowedTools", "--disallowedTools"])):
            proceso = subprocess.Popen(lanzar.envolver([str(falso), "--resume", SID, *lleva], "Faro"),
                                       stdin=subprocess.DEVNULL, start_new_session=True)
            try:
                hasta, suyo = time.time() + 10, None
                while suyo is None and time.time() < hasta:
                    suyo = dormir.agente_del_panel(dormir.procesos(), proceso.pid, "claude")
                self.assertIsNotNone(suyo)
                self.assertEqual(m.banderas_que_faltan(suyo.args, esperados), faltan)
            finally:
                os.killpg(proceso.pid, 9)
                proceso.wait()
