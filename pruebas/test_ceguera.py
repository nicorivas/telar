"""Cuando telar no ve a tmux (telar.ceguera): el aviso de la franja que lo dice, con un id que no cambia mientras sea la
misma vez y que se va cuando lo vuelve a ver; que la franja lo lee sin que se declare (telar.avisos), el de aquí y el de
las otras máquinas, y se da por visto en la suya; y que lo que concluiría «no hay ventanas» no se hace: ni hilos caídos,
ni la vuelta del nodo que publica muerto a los hilos de aquí. Sin tmux ni bus: el bus es un doble."""

from __future__ import annotations

import asyncio
import json
import tempfile
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import avisos, ceguera
from telar import bus as mod_bus
from telar import config as mod_config
from telar.mux.base import Ciego

PORQUE = "no veo tmux: su servidor (pid 4242) sigue vivo y su socket /tmp/tmux-501/default no está"


class _ConEstado(Prueba):
    def setUp(self):
        super().setUp()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name).resolve()

    def config(self, texto: str = "") -> mod_config.Config:
        archivo = self.dir / "config.toml"
        archivo.write_text(f'raiz = "{self.dir}"\nestado = "{self.dir}/estado"\n' + texto)
        return mod_config.cargar(archivo)

    def aviso(self, c) -> dict:
        return json.loads(ceguera.aviso_archivo(c).read_text())


class ElAviso(_ConEstado):
    def test_la_primera_vez_lo_dice_y_despues_no_lo_repite(self):
        c = self.config()
        ahora = datetime(2026, 12, 4, 8, 42, 49)
        self.assertEqual(ceguera.anotar(c, PORQUE, "laptop", ahora), "tmux · no veo laptop desde las 08:42")
        a = self.aviso(c)
        self.assertEqual((a["nivel"], a["linea"], a["problemas"]),
                         ("mal", "tmux · no veo laptop desde las 08:42", ["tmux-ciego-2026-12-04T08:42:49"]))
        informe = Path(a["informe"]).read_text()
        self.assertIn(PORQUE, informe)
        self.assertIn("kill -USR1", informe)
        # la vuelta siguiente: lo mismo, sin reescribir
        self.assertEqual(ceguera.anotar(c, PORQUE, "laptop", ahora + timedelta(seconds=2)), "")
        self.assertEqual(self.aviso(c)["fecha"], "2026-12-04T08:42:49")
        # pasado el refresco se reescribe (lo de más de una hora no se dice), con el mismo id: lo visto sigue visto
        despues = ahora + timedelta(seconds=ceguera.REFRESCO + 1)
        self.assertEqual(ceguera.anotar(c, PORQUE, "laptop", despues), "")
        a = self.aviso(c)
        self.assertEqual((a["fecha"], a["problemas"]), (despues.isoformat(timespec="seconds"), ["tmux-ciego-2026-12-04T08:42:49"]))
        # otro día, con su fecha
        self.assertEqual(a["linea"], "tmux · no veo laptop desde las 08:42")
        manana = ahora + timedelta(days=1)
        ceguera.anotar(c, "otro porqué", "laptop", manana)
        self.assertEqual(self.aviso(c)["linea"], "tmux · no veo laptop desde el 4-dic a las 08:42")

    def test_cuando_lo_ve_de_nuevo_se_va_y_la_vez_siguiente_es_otra(self):
        c = self.config()
        self.assertEqual(ceguera.vuelve(c), "", "sin aviso, nada que quitar")
        self.assertFalse(ceguera.aviso_archivo(c).exists())
        ahora = datetime(2026, 12, 4, 8, 42, 49)
        ceguera.anotar(c, PORQUE, "laptop", ahora)
        self.assertEqual(ceguera.desde(c), "2026-12-04T08:42:49")
        self.assertEqual(ceguera.vuelve(c, ahora + timedelta(minutes=80)), "2026-12-04T08:42:49")
        a = self.aviso(c)
        self.assertEqual((a["nivel"], a["problemas"]), ("ok", []))
        self.assertEqual(ceguera.vuelve(c), "")
        ceguera.anotar(c, PORQUE, "laptop", ahora + timedelta(hours=3))
        self.assertEqual(self.aviso(c)["problemas"], ["tmux-ciego-2026-12-04T11:42:49"])

    def test_sin_maquina(self):
        self.assertEqual(ceguera.linea("", "2026-12-04T08:42:00", datetime(2026, 12, 4, 9)), "tmux · no veo su servidor desde las 08:42")


class EnLaFranja(_ConEstado):
    def test_el_de_aqui_sin_declararlo_y_se_da_por_visto(self):
        c = self.config()
        self.assertEqual(avisos.de_todas(c)["avisos"], [])
        ceguera.anotar(c, PORQUE, "laptop")
        (a,) = avisos.de_todas(c)["avisos"]
        self.assertEqual((a["clave"], a["maquina"], a["nivel"], a["propio"], a["visto"]), ("tmux", "", "mal", True, False))
        self.assertTrue(avisos.marcar_visto(c, "tmux", "mal", a["problemas"])["ok"])
        self.assertTrue(avisos.de_todas(c)["avisos"][0]["visto"], "el mismo, escondido")
        # lo ve de nuevo: se va, y lo visto se olvida (la vez siguiente sale)
        ceguera.vuelve(c)
        self.assertEqual(avisos.de_todas(c)["avisos"], [])
        ceguera.anotar(c, PORQUE, "laptop", datetime.now() + timedelta(minutes=1))
        self.assertFalse(avisos.de_todas(c)["avisos"][0]["visto"])

    def test_el_de_otra_maquina_por_el_bus(self):
        c = self.config('[bus]\nurl = "nats://127.0.0.1:1"\nmaquina = "laptop"\npersona = "ana"\n')
        alla = {"archivo": "/srv/estado/avisos/tmux.json", "propio": "tmux", "nivel": "mal",
                "linea": "tmux · no veo servidor desde las 08:50", "fecha": "2026-12-04T08:50:00", "informe": "/srv/tmux.md",
                "sugerencias": None, "problemas": ["tmux-ciego-2026-12-04T08:50:00"], "visto": False}
        # uno que dice ser propio con otra clave, o uno que no dice nada: no se confía
        raros = [{**alla, "propio": "seguidos"}, {**alla, "nivel": "ok"}]
        with mock.patch.object(avisos, "_otras_en_linea", return_value=["servidor"]), \
                mock.patch.object(mod_bus, "pedir", return_value={"ok": True, "avisos": [alla, *raros]}) as pedir:
            r = avisos.de_todas(c)
        self.assertEqual(pedir.call_args.args[1:4], ("servidor", "avisos-archivo", {"archivos": [], "propios": ["tmux"]}))
        self.assertEqual([(a["clave"], a["maquina"], a["linea"], a["propio"]) for a in r["avisos"]],
                         [("tmux", "servidor", "tmux · no veo servidor desde las 08:50", True)])
        # su ✓, en la máquina donde vive
        with mock.patch.object(mod_bus, "pedir", return_value={"ok": True, "clave": "tmux", "visto": {}}) as pedir:
            self.assertTrue(avisos.marcar_visto(c, "tmux", "mal", alla["problemas"], maquina="servidor")["ok"])
        self.assertEqual(pedir.call_args.args[1:4], ("servidor", "avisos-visto",
                                                     {"propio": "tmux", "nivel": "mal", "problemas": alla["problemas"]}))

    def test_y_alla_lo_entrega_y_lo_marca(self):
        c = self.config()
        ceguera.anotar(c, PORQUE, "servidor")
        r = avisos.para_otra(c, {"archivos": [], "propios": ["tmux", "seguidos", "otro"]})
        ((a),) = r["avisos"]
        self.assertEqual((a["propio"], a["nivel"]), ("tmux", "mal"))
        self.assertTrue(avisos.visto_para_otra(c, {"propio": "tmux", "nivel": "mal", "problemas": a["problemas"]})["ok"])
        self.assertTrue(avisos.para_otra(c, {"propios": ["tmux"]})["avisos"][0]["visto"])


class LoQueNoSeConcluye(_ConEstado):
    def test_sin_ver_a_tmux_no_hay_hilos_caidos(self):
        from telar.ordenes import hilo

        tel = SimpleNamespace(ciego=PORQUE, hilos=[], estado=None)
        self.assertEqual(hilo.caidos(tel, 12), [])

    def test_tejer_lo_anota_y_lo_quita(self):
        from telar.ordenes import _comun

        c = self.config()

        class Mux:
            def __init__(self):
                self.ve = False

            def viva(self):
                if not self.ve:
                    raise Ciego(PORQUE)
                return True

            def hilos(self):
                return []

            def huella(self):
                return ""

        m = Mux()
        ctx = SimpleNamespace(config=c, perfil=None)
        with mock.patch.object(_comun, "_mux", return_value=(m, "")):
            tel = _comun.tejer(ctx, con_ficha=False)
            self.assertEqual((tel.ciego, tel.viva), (PORQUE, False))
            self.assertEqual(self.aviso(c)["nivel"], "mal")
            with self.assertRaises(Ciego):
                _comun.exigir_vista(tel)
            m.ve = True
            tel = _comun.tejer(ctx, con_ficha=False)
        self.assertEqual((tel.ciego, tel.viva), ("", True))
        self.assertEqual(self.aviso(c)["nivel"], "ok")


class LaVueltaDelNodo(_ConEstado):
    """La vuelta del nodo sin ver a tmux: no publica muerto a ningún hilo de aquí (la otra máquina cerraría su
    ventana), lo dice una vez y, al verlo de nuevo, sigue como siempre."""

    def test_no_publica_muertos_y_lo_dice_una_vez(self):
        import test_nodo_vivos_del_bus as v

        c = self.config()
        kv = v.Kv({v.clave(v.SOLAS): v.entrada(v.SOLAS)})
        n = v.nodo()
        n.config = SimpleNamespace(**vars(v.CONFIG), estado=c.estado)
        asyncio.run(n.sembrar(kv))
        ciego = [True]

        def locales():
            if ciego[0]:
                raise Ciego(PORQUE)
            return {}

        n.locales = locales
        self.assertEqual(v.vueltas(n, kv, 4), [[], [], [], []], "sin verlo, nada se publica")
        self.assertEqual(len([x for x in n.lineas if "Hasta verlo de nuevo no creo ni borro nada" in x]), 1)
        self.assertEqual(json.loads(ceguera.aviso_archivo(c).read_text())["nivel"], "mal")
        # lo ve de nuevo: lo dice, y desde ahí lo de siempre (el que el bus daba vivo y aquí no está, a la segunda)
        ciego[0] = False
        primera, segunda = v.vueltas(n, kv, 2)
        self.assertTrue(any(x.startswith("tmux: lo veo de nuevo") for x in n.lineas), n.lineas)
        self.assertEqual(n.ciego, "")
        self.assertEqual([d["vivo"] for _, d in primera + segunda], [False])
