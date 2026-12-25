"""Escribir la configuración la valida como la lee `cargar` (telar.config.revisar_antes_de_escribir): con los módulos
instalados al lado (`modulos.toml`). Un `[modulos.x]` con solo `atajo` ajusta al instalado y no le falta la carpeta; sin
eso, toda escritura de esa configuración fallaba («modulos.x.carpeta: se esperaba la carpeta del módulo»). Y el
`--seco` de la mudanza del socket ensaya esa escritura y la de los archivos de la shell, y dice si se podrían."""

from __future__ import annotations

import os
import shutil
import tempfile
from pathlib import Path
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import config as cfg
from telar import socket_propio as sp
from telar.mux import tmux as mod_tmux

MODULO = """nombre = "juguete"
descripcion = "un módulo de juguete"

[pestana]
nombre = "juguete"
comando = ["bin/pagina"]
"""


class ComoLaReal(Prueba):
    """Una configuración como la de una instalación de uso diario: un `[modulos.juguete]` con solo su atajo, y la
    carpeta del módulo en `modulos.toml`, donde la dejó `telar modulo`."""

    def setUp(self):
        super().setUp()
        self.d = Path(tempfile.mkdtemp(prefix="telar-escribir-")).resolve()
        self.addCleanup(shutil.rmtree, self.d, True)
        carpeta = self.d / "juguete"
        (carpeta / "bin").mkdir(parents=True)
        (carpeta / "modulo.toml").write_text(MODULO, encoding="utf-8")
        (carpeta / "bin/pagina").write_text("#!/bin/sh\n", encoding="utf-8")
        self.config = self.d / "config.toml"
        self.texto = (f'multiplexor = "tmux"\nsesion = "juguete"\nestado = "{self.d / "e"}"\n\n'
                      '[modulos.juguete]\natajo = "⌥J"\n')
        self.config.write_text(self.texto, encoding="utf-8")
        (self.d / "modulos.toml").write_text(f'[juguete]\ncarpeta = "{carpeta}"\n', encoding="utf-8")

    def test_se_lee_y_se_puede_escribir_sin_cambiarle_nada(self):
        self.assertEqual([m.nombre for m in cfg.cargar(self.config).modulos], ["juguete"])
        cfg.revisar_antes_de_escribir(self.texto, self.texto, self.config)  # antes: «se esperaba la carpeta»

    def test_escribir_clave_escribe(self):
        cfg.escribir_clave("tmux", "carpeta", "~/.local/state/telar/tmux", self.config)
        texto = self.config.read_text(encoding="utf-8")
        self.assertIn('[tmux]\ncarpeta = "~/.local/state/telar/tmux"', texto)
        self.assertIn('[modulos.juguete]\natajo = "⌥J"', texto)  # lo demás, como estaba
        self.assertEqual(cfg.cargar(self.config).tmux_carpeta, "~/.local/state/telar/tmux")

    def test_el_calendario_tambien(self):
        cfg.escribir_calendario("ninguno", self.config)
        self.assertIn("[proveedores.calendario]", self.config.read_text(encoding="utf-8"))

    def test_lo_roto_de_verdad_se_sigue_rechazando(self):
        # un módulo a mano sin carpeta y con algo más que un ajuste: tampoco se carga
        roto = self.texto + '\n[modulos.otro]\nactivo = true\ncomando = ["x"]\n'
        with self.assertRaisesRegex(cfg.ErrorDeConfig, "no escribí nada"):
            cfg.revisar_antes_de_escribir(self.texto, roto, self.config)
        # la carpeta de un módulo que no está
        with self.assertRaisesRegex(cfg.ErrorDeConfig, "no escribí nada"):
            cfg.escribir_clave("modulos.otro", "carpeta", str(self.d / "no-esta"), self.config)
        self.assertEqual(self.config.read_text(encoding="utf-8"), self.texto)

    def test_un_ajuste_sin_modulo_en_ningun_lado_no_se_agrega_pero_el_que_ya_estaba_no_impide_escribir(self):
        # `cargar` lo lee (desinstalar un módulo no rompe la configuración; doctor lo dice), pero escribirlo nuevo, no
        with self.assertRaisesRegex(cfg.ErrorDeConfig, "no hay un módulo «fantasma» instalado"):
            cfg.escribir_clave("modulos.fantasma", "atajo", "⌥F", self.config)
        self.assertEqual(self.config.read_text(encoding="utf-8"), self.texto)
        # el que ya estaba (el módulo se desinstaló después) no impide escribir otra cosa
        (self.d / "modulos.toml").write_text("", encoding="utf-8")
        cfg.cargar(self.config)
        cfg.escribir_clave("hilos", "tope", 9, self.config)
        self.assertIn("tope = 9", self.config.read_text(encoding="utf-8"))

    def test_un_tema_nuevo_que_no_hay_se_sigue_rechazando(self):
        with self.assertRaisesRegex(cfg.ErrorDeConfig, "no escribí nada.*no-existe"):
            cfg.escribir_clave("modos.foco", "tema", "no-existe", self.config)

    def test_la_api_cambia_la_terminal(self):
        try:
            from fastapi.testclient import TestClient

            from telar import api
        except ImportError:
            self.skipTest("sin fastapi")
        with mock.patch.dict(os.environ, {"TELAR_CONFIG": str(self.config)}), \
                mock.patch.object(api, "_refrescar", mock.AsyncMock()):
            r = TestClient(api.app).put("/config/terminal/columnas", json={"valor": 120})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(cfg.cargar(self.config).terminal.columnas, 120)

    def test_modos_guarda_un_modo(self):
        from telar import modos

        modos.guardar(self.config, "lectura", {"tema": "latte"}, "lectura", base="tactica")
        self.assertIn("[modos.lectura]", self.config.read_text(encoding="utf-8"))
        self.assertIn("lectura", [m["clave"] for m in modos.todos(cfg.cargar(self.config))])

    # ── el ensayo de la mudanza ─────────────────────────────────────────────────────────────────

    def _seco(self, hogar: Path | None = None):
        """La mudanza en seco, sin tmux: con lo de afuera fingido (la foto, los servicios, la shell de login)."""
        if hogar is None:
            hogar = self.d / "h"
            hogar.mkdir()
            (hogar / ".profile").write_text("export A=1\n", encoding="utf-8")
        config = cfg.desde_dict({"multiplexor": "tmux", "sesion": "juguete", "estado": str(self.d / "e")},
                                origen=self.config)
        foto = sp.Foto(socket_viejo=str(self.d / "v/default"), socket_nuevo="", carpeta_nueva=str(self.d / "n"),
                       sesion="juguete", cuando="", servidores_viejos=[4242],
                       ventanas=[sp.Ventana(posicion=0, nombre="Uno", tipo="shell")])
        with mock.patch.object(sp, "anotar", return_value=foto), \
                mock.patch.object(sp, "_adentro_del_viejo", return_value=""), \
                mock.patch.object(sp, "_unidad_que_me_mata", return_value=""), \
                mock.patch.object(sp, "servicios", return_value=[]), \
                mock.patch.object(sp, "shell_de_login", return_value="/bin/zsh"), \
                mock.patch.object(mod_tmux, "servidores", return_value=[]), \
                mock.patch.object(mod_tmux, "correr") as correr:
            inf = sp.mudar(config, carpeta=str(self.d / "n"), viejo=self.d / "v/default", hogar=hogar, seco=True)
        correr.assert_not_called()
        return inf, hogar

    def test_el_seco_ensaya_la_escritura_y_no_toca_nada(self):
        inf, hogar = self._seco()
        self.assertTrue(inf.bien, inf.texto)
        self.assertIn("[tmux] carpeta", inf.texto)
        self.assertIn("se puede escribir: el resultado se lee", inf.texto)
        self.assertIn(f"- {hogar / '.profile'}: export TMUX_TMPDIR=", inf.texto)
        self.assertIn("  la agrega\n", inf.texto + "\n")
        self.assertIn("la agrega (archivo nuevo)", inf.texto)  # ~/.zshenv, que no hay
        self.assertEqual(self.config.read_text(encoding="utf-8"), self.texto)
        self.assertEqual((hogar / ".profile").read_text(encoding="utf-8"), "export A=1\n")
        self.assertFalse((hogar / ".zshenv").exists())
        self.assertFalse((self.d / "e/mudar-socket").exists())

    def test_el_seco_dice_que_no_se_podria_con_una_configuracion_rota(self):
        # un módulo a mano cuya carpeta no está: la escritura de verdad fallaría, y el ensayo lo dice
        self.config.write_text(self.texto + f'\n[modulos.otro]\ncarpeta = "{self.d / "no-esta"}"\n', encoding="utf-8")
        antes = self.config.read_text(encoding="utf-8")
        inf, _ = self._seco()
        self.assertFalse(inf.bien)
        self.assertIn("✗ no se podría escribir la configuración: no escribí nada", inf.texto)
        self.assertIn("(--seco: no se tocó nada)", inf.texto)
        self.assertEqual(self.config.read_text(encoding="utf-8"), antes)

    def test_el_seco_dice_que_no_se_podria_escribir_la_shell(self):
        if os.geteuid() == 0:
            self.skipTest("root escribe en todas partes")
        hogar = self.d / "h"
        hogar.mkdir()
        (hogar / ".profile").write_text("export A=1\n", encoding="utf-8")
        hogar.chmod(0o500)
        self.addCleanup(hogar.chmod, 0o700)
        inf, _ = self._seco(hogar)
        self.assertFalse(inf.bien)
        self.assertIn(f"✗ {hogar / '.profile'}: no se podría escribir: no se puede escribir en {hogar}", inf.texto)
        self.assertEqual((hogar / ".profile").read_text(encoding="utf-8"), "export A=1\n")
