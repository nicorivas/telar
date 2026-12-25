"""La carpeta de un hilo, como la dice la barra de arriba del hilo (`lugar`) y como la relativa del contrato
(`relativa`): nunca la del cwd del proceso, y la de un hilo de otra máquina relativa a la raíz de allá."""

from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar.modelo import Hilo
from telar.mux.base import MultiplexorBase, Pane, Tab
from telar.ordenes import _comun


class RutaLegible(Prueba):
    """`ruta_legible`: lo que se muestra, sin «.» ni «..»."""

    raiz = Path("/home/ana/vida")
    casa = Path("/home/ana")

    def test_carpeta_vacia_no_es_el_cwd(self):
        viejo = os.getcwd()
        os.chdir("/")
        try:
            self.assertEqual(_comun.ruta_legible(None, self.raiz, self.casa), "")
            self.assertEqual(_comun.ruta_legible("", self.raiz, self.casa), "")
            self.assertEqual(_comun.ruta_relativa(Path(""), self.raiz), "")
        finally:
            os.chdir(viejo)

    def test_la_raiz_es_la_raiz_con_su_hogar(self):
        self.assertEqual(_comun.ruta_legible(self.raiz, self.raiz, self.casa), "~/vida")

    def test_una_subcarpeta_es_su_relativa(self):
        self.assertEqual(_comun.ruta_legible(self.raiz / "agentes" / "faro", self.raiz, self.casa), "agentes/faro")

    def test_un_worktree_fuera_de_la_raiz_va_con_hogar(self):
        self.assertEqual(_comun.ruta_legible(Path("/home/ana/worktrees/x-rama"), self.raiz, self.casa), "~/worktrees/x-rama")

    def test_fuera_del_hogar_va_tal_cual(self):
        self.assertEqual(_comun.ruta_legible(Path("/srv/datos"), self.raiz, self.casa), "/srv/datos")


class CarpetaDe(Prueba):
    """`carpeta_de`: (relativa, lugar) de un hilo de aquí y de uno de otra máquina con otra raíz."""

    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.raiz = Path(self.tmp.name).resolve() / "vida"
        (self.raiz / "agentes" / "faro").mkdir(parents=True)
        self.tel = _comun.Telar(raiz=self.raiz, raices={"servidor": "~/vida"})

    def test_aqui_la_raiz_es_punto_y_se_muestra_por_su_nombre(self):
        rel, lugar = _comun.carpeta_de(self.tel, Hilo(id="1", nombre="uno", ruta=self.raiz))
        self.assertEqual(rel, ".")
        self.assertNotIn(lugar, ("", ".", ".."))
        self.assertTrue(lugar.endswith("vida"))

    def test_aqui_una_subcarpeta(self):
        self.assertEqual(_comun.carpeta_de(self.tel, Hilo(id="1", nombre="uno", ruta=self.raiz / "agentes" / "faro")),
                         ("agentes/faro", "agentes/faro"))

    def test_aqui_sin_carpeta(self):
        self.assertEqual(_comun.carpeta_de(self.tel, Hilo(id="1", nombre="uno")), ("", ""))

    def test_remoto_sin_vinculo_esta_en_la_raiz_de_alla(self):
        # su ventana aquí corre mosh con cwd «/»: eso no es su carpeta
        h = Hilo(id="1", nombre="faro", ruta=Path("/"), remoto="servidor")
        self.assertEqual(_comun.carpeta_de(self.tel, h), (".", "~/vida"))

    def test_remoto_con_vinculo_relativo(self):
        h = Hilo(id="1", nombre="faro", ruta=self.raiz / "agentes" / "faro", vinculo=self.raiz / "agentes" / "faro",
                 remoto="servidor")
        self.assertEqual(_comun.carpeta_de(self.tel, h), ("agentes/faro", "agentes/faro"))

    def test_remoto_fuera_de_su_raiz_es_relativo_a_la_de_alla(self):
        alla = Path("/home/ana/recetas")
        h = Hilo(id="1", nombre="recetas", ruta=alla, vinculo=alla, remoto="servidor")
        self.assertEqual(_comun.carpeta_de(self.tel, h), ("../recetas", "~/recetas"))

    def test_remoto_con_otra_raiz_absoluta(self):
        tel = _comun.Telar(raiz=self.raiz, raices={"servidor": "/srv/casa"})
        h = Hilo(id="1", nombre="x", vinculo=Path("/srv/casa/proyectos/x"), remoto="servidor")
        self.assertEqual(_comun.carpeta_de(tel, h), ("proyectos/x", "proyectos/x"))
        self.assertEqual(_comun.carpeta_de(tel, Hilo(id="2", nombre="y", remoto="servidor")), (".", "/srv/casa"))

    def test_remoto_sin_raiz_configurada_igual_dice_su_relativa(self):
        tel = _comun.Telar(raiz=self.raiz)
        h = Hilo(id="1", nombre="faro", vinculo=self.raiz / "agentes" / "faro", remoto="servidor")
        self.assertEqual(_comun.carpeta_de(tel, h), ("agentes/faro", "agentes/faro"))
        h = Hilo(id="1", nombre="recetas", vinculo=Path("/home/ana/recetas"), remoto="servidor")
        self.assertEqual(_comun.carpeta_de(tel, h), ("", "~/recetas"))

    def test_ssh_a_mano_no_se_sabe(self):
        self.assertEqual(_comun.carpeta_de(self.tel, Hilo(id="1", nombre="x", ruta=Path("/"), remoto="?")), ("", ""))


class VentanaRemota(Prueba):
    """La ventana de un hilo de otra máquina no le da su cwd (el del cliente mosh de aquí) como carpeta."""

    def test_sin_ruta_del_panel(self):
        hilo_de = MultiplexorBase.hilo_de  # no usa nada del multiplexor: lo arma con el tab y sus paneles
        panel = Pane(id="%1", tab="@1", ruta=Path("/"), foco=True, comando="mosh-client")
        h = hilo_de(None, Tab(id="@1", posicion=0, nombre="faro", remoto="servidor"), [panel])
        self.assertIsNone(h.ruta)
        h = hilo_de(None, Tab(id="@1", posicion=0, nombre="aqui"), [Pane(id="%1", tab="@1", ruta=Path("/tmp"), foco=True)])
        self.assertEqual(h.ruta, Path("/tmp"))


if __name__ == "__main__":
    unittest.main()
