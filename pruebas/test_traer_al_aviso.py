"""Traer al aviso (telar.repos_al_dia, `al_aviso`; telar.reparto): lo que otra máquina escribe en un documento y sube se trae
aquí en segundos, sin esperar la vuelta de `[al_dia] cada`.

Dos máquinas con el bus de mentira de test_cambios_red (cada nodo con su configuración), y un origen desnudo con un clon en
cada una. La de allá escribe una decisión, la numera y la sube; el aviso llega aquí por el bus antes que la subida, o
después, o diez seguidos; o no llega, porque lo que se numeró allá volvió en la respuesta de un pedido. Todo con repositorios de juguete: nada de lo de verdad se lee ni se escribe."""

from __future__ import annotations

import shutil
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)
from test_cambios_red import Bus

from telar import bus as mod_bus
from telar import cambios
from telar import config as cfg
from telar import repos_al_dia as rad
from telar.ordenes import nodo as mod_nodo

#: los reintentos, en chico: lo que importa es el orden (llega la subida entre el primero y el segundo)
REINTENTOS = (0.3, 1.5, 3.0)


def sh(carpeta: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(carpeta), *args], check=True, capture_output=True, text=True).stdout


@unittest.skipUnless(shutil.which("git"), "sin git")
class DosMaquinas(Prueba):
    def setUp(self):
        super().setUp()
        self.base = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.base, ignore_errors=True)
        self.origen = self.base / "origen.git"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(self.origen)], check=True)
        self.bus = Bus()
        p = mock.patch.object(mod_bus, "pedir", self.bus.pedir)
        p.start()
        self.addCleanup(p.stop)
        p = mock.patch.object(mod_bus, "persona", return_value="ana")
        p.start()
        self.addCleanup(p.stop)
        p = mock.patch.object(rad, "REINTENTOS", REINTENTOS)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.esperar_rondas)
        self.aqui = self.maquina("laptop", primera=True)
        self.alla = self.maquina("servidor")
        self.fetches: list[Path] = []
        fetch = rad._fetch

        def contar(config, repo, solo=False):
            self.fetches.append(repo)
            return fetch(config, repo, solo)

        p = mock.patch.object(rad, "_fetch", contar)
        p.start()
        self.addCleanup(p.stop)

    def maquina(self, nombre: str, primera: bool = False, traer: str = '["raiz"]'):
        """Una máquina: su clon del origen como raíz, su configuración (con `[al_dia] traer`) y su nodo."""
        raiz = self.base / nombre / "casa"
        subprocess.run(["git", "clone", "-q", str(self.origen), str(raiz)], check=True, capture_output=True)
        sh(raiz, "config", "user.email", "x@x"), sh(raiz, "config", "user.name", "Ana")
        if primera:
            sh(raiz, "checkout", "-q", "-b", "main")
            (raiz / "README.md").write_text("# casa\n")
            sh(raiz, "add", "README.md"), sh(raiz, "commit", "-qm", "inicio"), sh(raiz, "push", "-q", "-u", "origin", "main")
        else:
            sh(raiz, "checkout", "-q", "main")
        ruta = self.base / nombre / "config.toml"
        ruta.write_text(f'raiz = "{raiz}"\nestado = "{self.base / nombre / "estado"}"\n\n[al_dia]\n'
                        + (f"traer = {traer}\n" if traer else ""))
        config = cfg.cargar(ruta)
        n = mod_nodo.Nodo.__new__(mod_nodo.Nodo)
        n.config, n.yo, n.persona, n.ctx = config, nombre, "ana", SimpleNamespace(config=config)
        n.anotado, n.disparados = [], []
        n.anotar, n.cambio_de = n.anotado.append, lambda coleccion, lista: n.disparados.append(coleccion)
        self.bus.nodos[nombre] = n
        return SimpleNamespace(nombre=nombre, raiz=raiz, config=config, nodo=n)

    # ── lo que hace cada máquina ──

    def correr(self, *pasos):
        import asyncio

        async def todo():
            for paso in pasos:
                await paso() if asyncio.iscoroutinefunction(paso) else paso()

        asyncio.run(todo())

    def reparte(self, m):
        async def paso():
            await m.nodo._reparto().repartir(self.bus)
        return paso

    def mira(self, m):
        """Una vuelta de lo que el nodo mira cada `reparto.CADA`: publica lo suyo y mira las copias de las otras."""
        async def paso():
            await m.nodo._reparto().repartir(self.bus)
            await m.nodo._reparto().mirar_copias()
        return paso

    def decidir(self, m, nombre: str = "una", subir: bool = True, numerar: bool = True) -> None:
        """Una decisión nueva en `m`: su archivo, commiteado (y subido si `subir`), y numerada."""
        carpeta = m.raiz / "preguntas"
        carpeta.mkdir(exist_ok=True)
        (carpeta / f"{nombre}.md").write_text(f"---\nid: {nombre}\n---\n¿{nombre}?\n")
        sh(m.raiz, "add", "-A"), sh(m.raiz, "commit", "-qm", f"decisiones: nueva, {nombre}")
        if subir:
            self.subir(m)
        if numerar:
            cambios.anotar(m.config, "preguntas", f"pregunta:casa/{nombre}", "crear")

    def subir(self, m) -> None:
        sh(m.raiz, "push", "-q", "origin", "main")

    def cabeza(self, m) -> str:
        return sh(m.raiz, "rev-parse", "HEAD").strip()

    def esperar(self, condicion, tope: float = 8.0) -> bool:
        hasta = time.monotonic() + tope
        while time.monotonic() < hasta:
            if condicion():
                return True
            time.sleep(0.05)
        return condicion()

    def esperar_rondas(self, tope: float = 10.0) -> None:
        """Que terminen las rondas que quedaron: no se cruzan con la prueba que sigue."""
        self.esperar(lambda: not rad._atendiendo, tope)

    def traidos(self, m) -> list[dict]:
        return [c for c in cambios.ultimos(m.config, "preguntas") if c["que"] == rad.TRAIDO]


class AlAviso(DosMaquinas):
    def test_el_aviso_antes_que_la_subida(self):
        self.correr(self.reparte(self.alla), self.reparte(self.aqui))  # la primera mirada de cada nodo no avisa nada
        # la decisión se commitea y se numera allá; el aviso llega aquí antes que la subida
        self.decidir(self.alla, subir=False)
        self.correr(self.reparte(self.alla))
        self.assertEqual(self.aqui.nodo.disparados, ["preguntas"])
        self.assertIn(self.aqui.raiz.resolve(), {r.resolve() for r in rad._atendiendo})
        time.sleep(REINTENTOS[0] + 0.3)  # el primer intento ya pasó: todavía no había nada
        self.assertNotEqual(self.cabeza(self.aqui), self.cabeza(self.alla))
        self.subir(self.alla)
        self.assertTrue(self.esperar(lambda: self.cabeza(self.aqui) == self.cabeza(self.alla), REINTENTOS[1] + 3),
                        "se trajo en el segundo intento, sin esperar la vuelta de `cada`")
        self.assertTrue((self.aqui.raiz / "preguntas" / "una.md").is_file())
        self.esperar_rondas()
        self.assertEqual(len(self.fetches), 2, "y para apenas llega: el tercero no se hace")
        # lo de siempre al traer: queda en al-dia.json y en traer.log, y la página relee las decisiones
        d = next(r for r in rad.estado(self.aqui.config))
        self.assertEqual((d["estado"], d["traido_solo"]["llegaron"]), ("al-dia", 1))
        self.assertTrue((self.aqui.config.estado / rad.REGISTRO).is_file())
        self.assertEqual([(c["direccion"], c["quien"]) for c in self.traidos(self.aqui)], [("", "telar")])

    def test_diez_avisos_seguidos_un_solo_fetch(self):
        self.correr(self.reparte(self.alla), self.reparte(self.aqui))
        for i in range(10):
            self.decidir(self.alla, f"d{i}", subir=i == 9, numerar=False)
        # los diez avisos, cada uno por su lado, recién subido todo
        for i in range(10):
            cambios.anotar(self.alla.config, "preguntas", f"pregunta:casa/d{i}", "crear")
            self.correr(self.reparte(self.alla))
        self.assertEqual(len(self.bus.publicados), 10)
        self.assertTrue(self.esperar(lambda: self.cabeza(self.aqui) == self.cabeza(self.alla)))
        self.esperar_rondas()
        self.assertEqual(len(self.fetches), 1, "una ronda, y llegó todo en su primer intento")

    def test_sin_nada_que_llegue_tres_intentos_y_para(self):
        self.assertTrue(rad.al_aviso(self.aqui.config, "tareas", [{"n": 1, "que": "crear"}]))
        self.assertTrue(rad.al_aviso(self.aqui.config, "tareas", [{"n": 2, "que": "crear"}]), "se junta con el de antes")
        self.esperar_rondas()
        self.assertEqual(len(self.fetches), len(REINTENTOS))
        self.assertEqual(rad._atendiendo, {})

    def test_lo_que_no_cuenta(self):
        self.assertFalse(rad.al_aviso(self.aqui.config, "repos", [{"n": 1, "que": "fetch"}]), "no es de documentos")
        self.assertFalse(rad.al_aviso(self.aqui.config, "preguntas", [{"n": 1, "que": rad.TRAIDO}]),
                         "la otra trajo lo de arriba: ya estaba arriba")
        sin = self.maquina("otra", traer="")
        self.assertFalse(rad.al_aviso(sin.config, "preguntas", [{"n": 1, "que": "crear"}]), "sin `[al_dia] traer`")
        self.assertEqual(self.fetches, [])

    def test_en_las_dos_direcciones_sin_rebote(self):
        # las dos traen solas: lo que escribe aquí se trae allá, y el «traje» de allá no hace traer aquí
        self.correr(self.reparte(self.alla), self.reparte(self.aqui))
        self.decidir(self.aqui, "desde-aqui")
        self.correr(self.reparte(self.aqui))
        self.assertTrue(self.esperar(lambda: self.cabeza(self.alla) == self.cabeza(self.aqui)))
        self.esperar_rondas()
        self.assertEqual(len(self.fetches), 1)
        self.assertEqual(len(self.traidos(self.alla)), 1)
        self.correr(self.reparte(self.alla))  # allá avisa que trajo
        self.assertIn("preguntas", self.aqui.nodo.disparados, "el aviso llegó")
        self.assertEqual(rad._atendiendo, {}, "y no se trae por él")
        self.assertEqual(len(self.fetches), 1)


class EnLaRespuesta(DosMaquinas):
    """Lo que se hace desde aquí y escribe la otra: lo numerado vuelve en la respuesta, y el aviso ya no trae nada nuevo."""

    def setUp(self):
        super().setUp()

        async def _tarea(m):
            await self.alla.nodo._responder(m, lambda p: (self.decidir(self.alla, p["id"]), {"ok": True})[1])

        self.alla.nodo._tarea = _tarea

    def pedir(self, nombre: str) -> None:
        # sin pasar por el nodo de aquí, como la página o una orden suelta
        self.assertEqual(mod_bus.pedir(self.aqui.config, "servidor", "tarea", {"id": nombre}), {"ok": True})

    def test_lo_que_vuelve_en_la_respuesta_se_trae(self):
        self.correr(self.mira(self.alla), self.mira(self.aqui))
        self.pedir("una")
        self.assertEqual(self.fetches, [], "la respuesta no espera a que se traiga")
        self.correr(self.mira(self.aqui))
        self.assertTrue(self.esperar(lambda: self.cabeza(self.aqui) == self.cabeza(self.alla)))
        self.esperar_rondas()
        self.assertEqual(len(self.fetches), 1)
        # la difusión de lo mismo llega después, y se sigue mirando: no se trae otra vez
        self.correr(self.mira(self.alla), self.mira(self.aqui), self.mira(self.aqui))
        self.assertEqual([m["hasta"] for _, m in self.bus.publicados if m["de"] == "servidor"], [1])
        self.assertEqual((rad._atendiendo, len(self.fetches)), ({}, 1))
        # y el siguiente pedido sí
        self.pedir("dos")
        self.correr(self.mira(self.aqui))
        self.assertTrue(self.esperar(lambda: self.cabeza(self.aqui) == self.cabeza(self.alla)))
        self.esperar_rondas()
        self.assertEqual(len(self.fetches), 2)

    def test_cada_marca_avisa_una_vez(self):
        self.correr(self.mira(self.alla), self.mira(self.aqui))
        with mock.patch.object(rad, "al_aviso") as al_aviso:
            self.pedir("una")
            self.correr(self.mira(self.aqui), self.mira(self.alla), self.mira(self.aqui))  # primero la respuesta
            self.decidir(self.alla, "dos")
            self.correr(self.mira(self.alla), self.mira(self.aqui))  # solo la difusión
        self.assertEqual([[c["direccion"] for c in x.args[2]] for x in al_aviso.call_args_list],
                         [["pregunta:casa/una"], ["pregunta:casa/dos"]])

    def test_lo_de_antes_de_arrancar_no_es_un_aviso(self):
        self.pedir("una")
        with mock.patch.object(rad, "al_aviso") as al_aviso:
            self.correr(self.mira(self.aqui), self.mira(self.aqui))
        al_aviso.assert_not_called()


class UnFetchAjeno(DosMaquinas):
    """Otro programa (un editor) hace fetch en el mismo repositorio: `@{u}` se mueve y la rama no."""

    def avisar(self) -> None:
        self.assertTrue(rad.al_aviso(self.aqui.config, "preguntas", [{"n": 1, "que": "crear"}]))

    def test_entre_el_aviso_y_el_intento(self):
        self.decidir(self.alla, subir=False)
        self.avisar()
        self.subir(self.alla)
        sh(self.aqui.raiz, "fetch", "-q")
        self.assertEqual(sh(self.aqui.raiz, "rev-parse", "@{u}").strip(), self.cabeza(self.alla))
        self.assertTrue(self.esperar(lambda: self.cabeza(self.aqui) == self.cabeza(self.alla)))
        self.esperar_rondas()
        self.assertEqual(len(self.fetches), 1, "y para apenas la rama avanza")

    def test_antes_del_aviso(self):
        self.decidir(self.alla)
        sh(self.aqui.raiz, "fetch", "-q")
        self.avisar()
        self.assertTrue(self.esperar(lambda: self.cabeza(self.aqui) == self.cabeza(self.alla)))
        self.esperar_rondas()
        self.assertEqual(len(self.fetches), 1)

    def test_con_el_candado_de_otro_va_el_siguiente(self):
        import fcntl

        self.decidir(self.alla)
        sh(self.aqui.raiz, "fetch", "-q")
        with open(self.aqui.raiz / ".git" / "telar-subir.lock", "w") as candado:
            fcntl.flock(candado, fcntl.LOCK_EX)
            self.avisar()
            self.assertTrue(self.esperar(lambda: self.fetches))
            time.sleep(0.3)
            self.assertNotEqual(self.cabeza(self.aqui), self.cabeza(self.alla))
        self.assertTrue(self.esperar(lambda: self.cabeza(self.aqui) == self.cabeza(self.alla)))
        self.esperar_rondas()
        self.assertEqual(len(self.fetches), 2)

    def test_si_no_se_puede_queda_dicho_y_para(self):
        self.decidir(self.aqui, "de-aqui", subir=False, numerar=False)
        self.decidir(self.alla, "de-alla")
        sh(self.aqui.raiz, "fetch", "-q")
        antes = self.cabeza(self.aqui)
        self.avisar()
        self.esperar_rondas()
        self.assertEqual((len(self.fetches), self.cabeza(self.aqui)), (1, antes))
        self.assertEqual(rad.estado(self.aqui.config)[0]["intento_solo"]["estado"], "divergido")


if __name__ == "__main__":
    unittest.main()
