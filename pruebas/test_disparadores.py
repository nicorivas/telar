"""Los `[disparadores.<nombre>]`, la forma de antes, traducidos a un periódico o a un atajo; lo que doctor escribe para
reemplazarlos; la orden, que quedó como alias. Y el estado deseado: los residentes sin sesión. Sin bus real ni crontab ni
tmux. Lo que corre al cambiar está en test_al_cambiar.py."""

from __future__ import annotations

import io
import json
import os
import tempfile
import tomllib
from contextlib import redirect_stderr, redirect_stdout
from dataclasses import replace
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import config as mod_config
from telar import deseado
from telar import periodicos
from telar.ordenes import nodo as mod_nodo


def cfg(toml: str, **extra) -> mod_config.Config:
    return replace(mod_config.desde_dict(tomllib.loads(toml)), **extra)


class LaTeclaEsUnAtajo(Prueba):
    PARES = [
        ('[atajos.m]\nnombre = "⚑ correo"\nmensaje = "/correo"\n',
         '[disparadores.correo]\ntecla = "m"\nhilo = "⚑ correo"\nmensaje = "/correo"\n'),
        ('[atajos.w]\nnombre = "w"\nmensaje = "/whatsapp"\ndescripcion = "el chat"\nen = "seccion:diario"\n',
         '[disparadores.w]\ntecla = "w"\nmensaje = "/whatsapp"\ndescripcion = "el chat"\naparece = "seccion:diario"\n'),
        ('[atajos.g]\nnombre = "Faro"\nmensaje = "/avanzar"\nagente = "faro"\n',
         '[disparadores.g]\ntecla = "g"\nhilo = "Faro"\nmensaje = "/avanzar"\nagente = "faro"\n'),
    ]

    def test_cada_forma_nueva_da_la_misma_config_que_la_de_antes(self):
        for antes, ahora in self.PARES:
            self.assertEqual(cfg(antes).atajos, cfg(ahora).atajos, ahora)

    def test_sin_disparadores_nada_cambia(self):
        c = cfg(self.PARES[0][0])
        self.assertEqual(c.disparadores, ())
        self.assertEqual([a.tecla for a in c.atajos], ["m"])

    def test_van_despues_de_los_de_antes_y_se_listan_todos(self):
        c = cfg('[atajos.w]\nnombre = "w"\nmensaje = "/w"\n'
                '[disparadores.correo]\ntecla = "m"\nmensaje = "/correo"\n'
                '[disparadores.tablero]\nal = "cambio:tareas"\ncomando = "rehacer"\n')
        self.assertEqual([a.tecla for a in c.atajos], ["w", "m"])
        self.assertEqual(c.atajos[1].nombre, "correo")  # sin hilo, el nombre del disparador
        self.assertEqual([(d.nombre, d.tipo) for d in c.disparadores], [("correo", "tecla"), ("tablero", "cambio")])

    def test_una_tecla_en_las_dos_formas_o_dos_veces_es_un_error(self):
        with self.assertRaisesRegex(mod_config.ErrorDeConfig, r"disparadores\.correo\.tecla: .*\[atajos\.m\]"):
            cfg('[atajos.m]\nnombre = "m"\nmensaje = "/m"\n[disparadores.correo]\ntecla = "m"\nmensaje = "/correo"\n')
        with self.assertRaisesRegex(mod_config.ErrorDeConfig, r"disparadores\.otro\.tecla: «m» ya es la de disparadores\.correo"):
            cfg('[disparadores.correo]\ntecla = "m"\nmensaje = "/c"\n[disparadores.otro]\ntecla = "m"\nmensaje = "/o"\n')

    def test_apagada_no_hay_tecla(self):
        c = cfg('[disparadores.correo]\ntecla = "m"\nmensaje = "/c"\nactivo = false\n'
                '[disparadores.otro]\ntecla = "m"\nmensaje = "/o"\n')
        self.assertEqual([a.mensaje for a in c.atajos], ["/o"])


class LoQueNoVale(Prueba):
    CASOS = {
        '[disparadores.x]\ncomando = "a"\n': r"disparadores\.x: cuándo, una sola .*falta",
        '[disparadores.x]\ncuando = "@daily"\ntecla = "m"\ncomando = "a"\n': r"llegaron cuando y tecla",
        '[disparadores.x]\ncuando = "99 * * * *"\ncomando = "a"\n': r"disparadores\.x\.cuando: .*fuera de rango",
        '[disparadores.x]\nal = "correo:ana"\ncomando = "a"\n': r"disparadores\.x\.al: \"cambio:<tema>\"",
        '[disparadores.x]\nal = "cambio:Tareas Nuevas"\ncomando = "a"\n': r"disparadores\.x\.al:",
        '[disparadores.x]\ntecla = "mm"\nmensaje = "a"\n': r"disparadores\.x\.tecla: un solo carácter",
        '[disparadores.x]\ntecla = "m"\ncomando = "a"\n': r"disparadores\.x\.comando: no va con tecla",
        '[disparadores.x]\ntecla = "m"\n': r"falta mensaje",
        '[disparadores.x]\ntecla = "m"\nmensaje = "a"\naparece = " "\n': r"disparadores\.x\.aparece:",
        '[disparadores.x]\ncuando = "@daily"\naparece = "hoy"\ncomando = "a"\n': r"disparadores\.x\.aparece: no va con cuando",
        '[disparadores.x]\ncuando = "@daily"\ncolor = "rojo"\ncomando = "a"\n': r"disparadores\.x\.color: no existe",
        '[disparadores.x]\ncuando = "@daily"\ncomando = "a"\nmensaje = "b"\n': r"comando o mensaje, uno de los dos",
        '[disparadores.x]\nal = "cambio:tareas"\ncomando = "a"\nagente = "faro"\n': r"disparadores\.x\.agente: va con mensaje",
        '[disparadores.x]\ncuando = "@daily"\nmensaje = "a"\nmax_abiertos = true\n': r"disparadores\.x\.max_abiertos:",
        '[disparadores.x]\ncuando = "@daily"\ncomando = "a"\nargumentos = "--uno"\n': r"disparadores\.x\.argumentos:",
        '[disparadores.Resumen]\ncuando = "@daily"\ncomando = "a"\n': r"disparadores\.Resumen: el nombre va en minúsculas",
        'disparadores = 3\n': r"disparadores: se esperaba una tabla",
    }

    def test_cada_error_nombra_el_disparador(self):
        for toml, dice in self.CASOS.items():
            with self.assertRaisesRegex(mod_config.ErrorDeConfig, dice, msg=toml):
                cfg(toml)


class ElRelojEsUnPeriodico(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.ruta = Path(self.tmp.name) / "periodicos.toml"

    TOML = ('cuando = "0 9-19/2 * * *"\nmensaje = "/correo"\nhilo = "✉ correo"\nmax_abiertos = 2\n'
            'argumentos = ["--permission-mode", "acceptEdits"]\ncarpeta = "~/trabajo"\ndescripcion = "el correo"\n')

    def test_da_el_mismo_proceso_que_en_periodicos_toml(self):
        self.ruta.write_text("[correo]\n" + self.TOML)
        de_antes = periodicos.leer(self.ruta).procesos[0]
        c = cfg("[disparadores.correo]\n" + self.TOML)
        ahora = periodicos.completo(periodicos.Archivo(), c).procesos
        self.assertEqual(len(ahora), 1)
        self.assertTrue(ahora[0].disparador)
        self.assertEqual(replace(ahora[0], disparador=False), de_antes)

    def test_uno_de_cambio_es_un_periodico_con_al(self):
        self.ruta.write_text('[tablero]\nal = "cambio:tareas"\ncomando = "rehacer"\ndescripcion = "el tablero"\n')
        c = cfg('[disparadores.tablero]\nal = "cambio:tareas"\ncomando = "rehacer"\ndescripcion = "el tablero"\n')
        (ahora,) = periodicos.completo(periodicos.Archivo(), c).procesos
        self.assertEqual(replace(ahora, disparador=False), periodicos.leer(self.ruta).procesos[0])

    def test_va_al_crontab_pero_no_se_escribe_en_periodicos_toml(self):
        self.ruta.write_text('[eco]\ncuando = "0 8 * * *"\ncomando = "echo"\n')
        c = cfg('[disparadores.resumen]\ncuando = "30 8 * * 1-5"\ncomando = "~/bin/resumen"\n'
                '[disparadores.tablero]\nal = "cambio:tareas"\ncomando = "x"\n'
                '[disparadores.correo]\ntecla = "m"\nmensaje = "/c"\n')
        a = periodicos.completo(periodicos.leer(self.ruta), c)
        self.assertEqual([p.nombre for p in a.procesos], ["eco", "resumen", "tablero"])  # la tecla es un atajo
        bloque = periodicos.bloque(a, "/bin/telar")
        self.assertFalse([x for x in bloque if "tablero" in x], "el de cambio lo corre el nodo, no cron")
        self.assertIn("30 8 * * 1-5 /bin/telar periodicos correr resumen --en aqui", bloque)
        periodicos.escribir(self.ruta, a)
        self.assertEqual([p.nombre for p in periodicos.leer(self.ruta).procesos], ["eco"])

    def test_un_nombre_en_dos_lados_deja_fuera_solo_al_disparador(self):
        # antes era un error en `completo`, y por ahí pasa cada línea del crontab: un choque apagaba todos
        self.ruta.write_text('[resumen]\ncuando = "0 8 * * *"\ncomando = "echo"\n[otro]\ncuando = "@daily"\ncomando = "b"\n')
        for cuerpo in ('cuando = "@daily"\ncomando = "a"\n', 'al = "cambio:tareas"\ncomando = "a"\n'):
            c = cfg("[disparadores.resumen]\n" + cuerpo, origen=Path(self.tmp.name) / "config.toml")
            a = periodicos.completo(periodicos.leer(self.ruta), c)
            self.assertEqual([(p.nombre, p.comando, p.disparador) for p in a.procesos],
                             [("resumen", "echo", False), ("otro", "b", False)])
            self.assertEqual(periodicos.choques_aqui(c), [("resumen", "periodicos.toml")])
        self.assertEqual(periodicos.choques_aqui(cfg('[disparadores.x]\ncuando = "@daily"\ncomando = "a"\n',
                                                     origen=Path(self.tmp.name) / "config.toml")), [])

    def test_en_otra_maquina_que_la_de_los_periodicos_no_corre(self):
        c = cfg('[disparadores.resumen]\ncuando = "@daily"\ncomando = "a"\n[bus]\nmaquina = "laptop"\n',
                periodicos_en="servidor")
        self.assertEqual(periodicos.completo(periodicos.Archivo(), c).procesos, [])
        self.assertFalse(periodicos.corren_aqui(c))
        # la máquina de los periódicos nombrada por su nombre también es «aquí»
        self.assertTrue(periodicos.corren_aqui(replace(c, periodicos_en="laptop")))

    def test_el_path_no_crece_en_cada_corrida(self):
        # con las carpetas de más «existentes»: en una máquina sin ellas la prueba no probaría nada
        with mock.patch.dict(os.environ, {"PATH": "/usr/bin"}), mock.patch("os.path.isdir", return_value=True):
            uno = periodicos._entorno()["PATH"]
            self.assertNotEqual(uno, "/usr/bin")
            with mock.patch.dict(os.environ, {"PATH": uno}):
                self.assertEqual(periodicos._entorno()["PATH"], uno)

    def test_el_entorno_del_proceso_se_escribe_una_vez(self):
        # el nodo lo prepara desde los hilos de los disparadores, una y otra vez: después de la primera, nada
        with mock.patch.dict(os.environ, {"PATH": "/usr/bin"}, clear=True), mock.patch("os.path.isdir", return_value=True):
            self.assertEqual(periodicos._preparar_entorno(), ["PATH", "LANG"])
            self.assertEqual(os.environ["LANG"], "C.UTF-8")
            self.assertEqual(periodicos._preparar_entorno(), [])


class LaOrdenPeriodicos(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        base = Path(self.tmp.name)
        (base / "config.toml").write_text("")
        for p in (mock.patch.dict(os.environ, {"TELAR_CONFIG": str(base / "config.toml")}),
                  mock.patch.object(periodicos, "aplicar", return_value="")):
            p.start()
            self.addCleanup(p.stop)
        c = cfg('[disparadores.resumen]\ncuando = "30 8 * * 1-5"\ncomando = "~/bin/resumen"\n'
                '[disparadores.tablero]\nal = "cambio:tareas"\ncomando = "rehacer"\n'
                '[disparadores.correo]\ntecla = "m"\nmensaje = "/correo"\n')
        self.base = base
        self.ctx = SimpleNamespace(config=replace(c, raiz=base, estado=base / "estado", origen=base / "config.toml"))

    def orden(self, *argv):
        from telar.ordenes import periodicos as orden

        salida = io.StringIO()
        with redirect_stdout(salida), redirect_stderr(salida):
            codigo = orden.main(list(argv), self.ctx)
        return codigo, salida.getvalue()

    def test_se_lista_y_no_se_edita_desde_aqui(self):
        codigo, salida = self.orden("ver", "--json")
        procesos = json.loads(salida)["procesos"]
        self.assertEqual((codigo, procesos[0]["nombre"], procesos[0]["disparador"]), (0, "resumen", True))
        codigo, salida = self.orden("pausar", "resumen")
        self.assertNotEqual(codigo, 0)
        self.assertIn("[disparadores.resumen]", salida)

    def test_correr_lo_corre_como_un_periodico(self):
        with mock.patch.object(periodicos, "correr", return_value={"codigo": 0, "resultado": "ok"}) as correr:
            codigo, _ = self.orden("correr", "resumen")
        self.assertEqual(codigo, 0)
        self.assertEqual(correr.call_args.args[1].comando, "~/bin/resumen")

    def test_nuevo_no_toma_el_nombre_de_un_disparador(self):
        for nombre in ("tablero", "resumen"):  # no se editan aquí
            codigo, salida = self.orden("nuevo", nombre, "--cuando", "@daily", "--comando", "echo x")
            self.assertNotEqual(codigo, 0)
            self.assertIn(f"[disparadores.{nombre}]", salida)
            self.assertNotIn("periodicos editar", salida)
        self.assertFalse((self.base / "periodicos.toml").exists())
        # el de una tecla no anota corridas: su nombre queda libre
        self.assertEqual(self.orden("nuevo", "correo", "--cuando", "@daily", "--comando", "echo x")[0], 0)

    def test_un_choque_escrito_a_mano_no_apaga_a_los_demas(self):
        (self.base / "periodicos.toml").write_text('[tablero]\ncuando = "@daily"\ncomando = "a"\n'
                                                   '[otro]\ncuando = "@daily"\ncomando = "b"\n')
        with mock.patch.object(periodicos, "correr", return_value={"codigo": 0, "resultado": "ok"}) as correr:
            self.assertEqual(self.orden("correr", "otro", "--en", "aqui")[0], 0)
            self.assertEqual(self.orden("correr", "tablero", "--en", "aqui")[0], 0)
        self.assertEqual([c.args[1].comando for c in correr.call_args_list], ["b", "a"])  # el de periodicos.toml
        codigo, salida = self.orden("ver", "--json")
        self.assertEqual((codigo, [p["nombre"] for p in json.loads(salida)["procesos"]]), (0, ["tablero", "otro", "resumen"]))


def nodo(config):
    n = mod_nodo.Nodo.__new__(mod_nodo.Nodo)
    n.config, n.yo, n.persona, n.ctx = config, "laptop", "ana", SimpleNamespace(config=config)
    n.anotado = []
    n.anotar = n.anotado.append
    return n


class LosResidentesSinSesion(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.config = mod_config.Config(estado=Path(self.tmp.name))

    LOCALES = {"Faro": {"residente": "faro", "vivo": False}, "Molino": {"residente": "molino", "vivo": True},
               "Puente": {"residente": "", "vivo": False}, "T84": {"residente": "", "vivo": True}}

    def test_cuales_son(self):
        self.assertEqual(deseado.residentes_sin_sesion(self.LOCALES), ["Faro"])

    def test_el_nodo_lo_anota_al_cambiar_no_en_cada_vuelta_y_doctor_lo_lee(self):
        n = nodo(self.config)
        for _ in range(3):
            n.mirar_deseado(self.LOCALES)
        self.assertEqual(n.anotado, ["«Faro» es residente y no tiene sesión: se le abre cuando le llegue algo"])
        n.mirar_deseado({**self.LOCALES, "Faro": {"residente": "faro", "vivo": True}})
        self.assertEqual(n.anotado[-1], "«Faro» tiene sesión de nuevo")
        n.mirar_deseado(self.LOCALES)
        self.assertEqual(len(n.anotado), 3)
        from telar.ordenes import doctor

        r = doctor._deseado(SimpleNamespace(config=self.config))
        self.assertEqual([(x["nombre"], x["estado"]) for x in r], [("deseado", "ok")])
        self.assertIn("Faro", r[0]["dice"])

    def test_si_el_nodo_no_corre_doctor_no_dice_nada(self):
        from telar.ordenes import doctor

        self.assertEqual(doctor._deseado(SimpleNamespace(config=self.config)), [])
        deseado.escribir(self.config, "laptop", ["Faro"], cuando=datetime.now().astimezone() - timedelta(hours=1))
        self.assertEqual(doctor._deseado(SimpleNamespace(config=self.config)), [])
        deseado.escribir(self.config, "laptop", [])  # como lo escribía antes: sin `residentes`
        self.assertEqual(doctor._deseado(SimpleNamespace(config=self.config))[0]["dice"],
                         "los residentes de aquí tienen sesión")

    def test_sin_residentes_aqui_no_dice_que_tienen_sesion(self):
        from telar.ordenes import doctor

        n = nodo(self.config)
        n.mirar_deseado({"T84": {"residente": "", "vivo": True}})
        self.assertEqual(doctor._deseado(SimpleNamespace(config=self.config))[0]["dice"], "aquí no vive ningún residente")
        n.mirar_deseado({**self.LOCALES, "Faro": {"residente": "faro", "vivo": True}})
        self.assertEqual(json.loads(deseado.ruta(self.config).read_text())["residentes"], ["Faro", "Molino"])
        self.assertEqual(doctor._deseado(SimpleNamespace(config=self.config))[0]["dice"],
                         "los residentes de aquí tienen sesión")
        self.assertEqual(list(Path(self.tmp.name).glob("*.tmp")), [])


class Doctor(Prueba):
    def revisar(self, c, crontab=""):
        from telar.ordenes import doctor

        with mock.patch("shutil.which", return_value="/usr/bin/crontab"), \
                mock.patch.object(periodicos, "crontab_actual", return_value=crontab):
            return doctor._periodicos(SimpleNamespace(config=c))

    BLOQUE = "\n".join([periodicos.MARCA_INICIO, "0 0 * * * telar periodicos correr resumen --en aqui", periodicos.MARCA_FIN])

    def test_dice_como_se_escribe_cada_uno_y_leido_da_lo_mismo(self):
        with tempfile.TemporaryDirectory() as tmp:
            origen = Path(tmp) / "config.toml"
            antes = cfg('[disparadores.correo]\ntecla = "m"\nhilo = "⚑ Correo"\nmensaje = "/correo"\naparece = "correo"\n'
                        '[disparadores.resumen]\ncuando = "@daily"\ncomando = "~/bin/resumen"\nactivo = false\n'
                        '[disparadores.tablero]\nal = "cambio:tareas"\nmensaje = "/tablero"\nmax_abiertos = 2\n'
                        'argumentos = ["--uno"]\n[bus]\nurl = "nats://bus"\nmaquina = "laptop"\n', origen=origen)
            r = [x for x in self.revisar(antes, self.BLOQUE) if x["nombre"] == "disparadores"]
            self.assertEqual([(x["estado"], x["dice"].split(" ")[0]) for x in r],
                             [("aviso", f"[disparadores.{n}]") for n in ("correo", "resumen", "tablero")])
            self.assertIn("a la configuración", r[0]["arreglo"])
            self.assertIn(str(Path(tmp) / "periodicos.toml"), r[1]["arreglo"])
            nuevo = [x["arreglo"].split("\n", 1)[1] for x in r]
            self.assertEqual(cfg(nuevo[0]).atajos, antes.atajos)
            (Path(tmp) / "periodicos.toml").write_text("\n".join(nuevo[1:]))
            self.assertEqual(periodicos.leer(Path(tmp) / "periodicos.toml").procesos,
                             [replace(p, disparador=False) for p in periodicos.completo(periodicos.Archivo(), antes).procesos])

    def test_un_atajo_es_la_forma_de_hoy(self):
        self.assertEqual(self.revisar(cfg('[atajos.m]\nnombre = "m"\nmensaje = "/correo"\n')), [])

    def test_lo_declarado_que_no_esta_en_el_crontab(self):
        c = cfg('[disparadores.resumen]\ncuando = "@daily"\ncomando = "a"\n'
                '[disparadores.viejo]\ncuando = "@daily"\ncomando = "a"\n')
        r = [x for x in self.revisar(c, self.BLOQUE.replace("# <<<", "# (pausado) 0 0 * * * telar periodicos correr viejo --en aqui\n# <<<"))
             if x["nombre"] == "periódicos"]
        self.assertEqual([(x["estado"], x["arreglo"]) for x in r], [("aviso", "telar periodicos aplicar")])
        self.assertTrue(r[0]["dice"].startswith("viejo:"))

    def test_uno_de_cambio_sin_bus_no_lo_oye_nadie(self):
        c = cfg('[disparadores.tablero]\nal = "cambio:tareas"\ncomando = "a"\n')
        self.assertEqual([(x["nombre"], x["estado"]) for x in self.revisar(c)], [("disparadores", "aviso"), ("periódicos", "aviso")])
        self.assertIn("sin bus", self.revisar(c)[1]["dice"])

    def test_lo_de_periodicos_toml_tambien(self):
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "periodicos.toml").write_text('[tablero]\nal = "cambio:tareas"\ncomando = "y"\n')
            sin = cfg("", origen=Path(tmp) / "config.toml")
            con = cfg('[bus]\nurl = "nats://bus"\nmaquina = "laptop"\n', origen=Path(tmp) / "config.toml")
            self.assertEqual([x["estado"] for x in self.revisar(sin)], ["aviso"])
            self.assertEqual([x["estado"] for x in self.revisar(con)], ["ok"])
            (Path(tmp) / "periodicos.toml").write_text('[tablero]\nal = "tareas"\ncomando = "y"\n')
            self.assertEqual([x["estado"] for x in self.revisar(con)], ["falla"])

    def test_en_otra_maquina_dice_donde_corren(self):
        c = cfg('[disparadores.tablero]\nal = "cambio:tareas"\ncomando = "a"\n[bus]\nmaquina = "laptop"\n',
                periodicos_en="servidor")
        r = self.revisar(c)
        self.assertEqual([x["estado"] for x in r], ["aviso", "ok"])
        self.assertIn("corren en servidor", r[1]["dice"])

    def test_sin_nada_nada(self):
        self.assertEqual(self.revisar(mod_config.Config()), [])

    def test_el_que_se_llama_como_un_periodico_es_una_falla(self):
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "periodicos.toml").write_text('[resumen]\ncuando = "@daily"\ncomando = "y"\n')
            c = cfg('[disparadores.resumen]\ncuando = "@daily"\ncomando = "a"\n', origen=Path(tmp) / "config.toml")
            r = self.revisar(c, self.BLOQUE)
        self.assertEqual([x["estado"] for x in r], ["aviso", "falla"])
        self.assertIn("[disparadores.resumen] se llama como un proceso de periodicos.toml", r[1]["dice"])


class LaOrden(Prueba):
    def setUp(self):
        super().setUp()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        base = Path(self.tmp.name)
        c = cfg('[disparadores.resumen]\ncuando = "30 8 * * 1-5"\ncomando = "~/bin/resumen"\n'
                '[disparadores.correo]\ntecla = "m"\nmensaje = "/correo"\n'
                '[disparadores.tablero]\nal = "cambio:tareas"\ncomando = "rehacer"\n[bus]\nmaquina = "laptop"\n')
        self.ctx = SimpleNamespace(config=replace(c, estado=base / "estado", origen=base / "config.toml"))

    def orden(self, *argv):
        from telar.ordenes import disparadores as orden

        salida, self.avisos = io.StringIO(), io.StringIO()
        with redirect_stdout(salida), redirect_stderr(self.avisos):
            codigo = orden.main(list(argv), self.ctx)
        return codigo, salida.getvalue()

    def test_avisa_en_una_linea_y_por_stderr_que_orden_la_reemplaza(self):
        for argv, hoy in ((("--json",), "«telar periodicos»"), (("correr", "nada"), "«telar periodicos correr nada»")):
            self.orden(*argv)
            self.assertIn(hoy, self.avisos.getvalue().splitlines()[0])

    def test_la_lista(self):
        codigo, salida = self.orden("--json")
        self.assertEqual(len(self.avisos.getvalue().splitlines()), 1)
        datos = json.loads(salida)
        self.assertEqual((codigo, datos["maquina"], datos["corren_aqui"]), (0, "laptop", True))
        self.assertEqual([(d["nombre"], d["tipo"]) for d in datos["disparadores"]],
                         [("resumen", "reloj"), ("correo", "tecla"), ("tablero", "cambio")])
        self.assertTrue(datos["disparadores"][0]["proxima"])
        self.assertEqual(datos["disparadores"][2]["tema"], "tareas")
        codigo, salida = self.orden()
        self.assertEqual(codigo, 0)
        self.assertIn("cambio:tareas", salida)

    def test_correr_uno_de_cambio_y_no_una_tecla(self):
        with mock.patch.object(periodicos, "correr", return_value={"codigo": 0, "resultado": "ok"}) as correr:
            self.assertEqual(self.orden("correr", "tablero"), (0, "tablero: ok\n"))
        self.assertTrue(correr.call_args.args[1].disparador)
        codigo, _ = self.orden("correr", "correo")
        self.assertNotEqual(codigo, 0)
        self.assertIn("telar mensaje --guardado m", self.avisos.getvalue())
        self.assertNotEqual(self.orden("correr", "nada")[0], 0)

    def test_no_corre_el_que_se_llama_como_un_periodico(self):
        (self.ctx.config.origen.parent / "periodicos.toml").write_text('[tablero]\ncuando = "@daily"\ncomando = "y"\n')
        with mock.patch.object(periodicos, "correr") as correr:
            codigo, _ = self.orden("correr", "tablero")
        self.assertNotEqual(codigo, 0)
        self.assertIn("periodicos.toml", self.avisos.getvalue())
        correr.assert_not_called()

    def test_esta_en_la_ayuda(self):
        from telar import cli

        self.assertEqual(cli.ORDENES["disparadores"], "telar periodicos")
        self.assertIn("disparadores", cli.ALIAS)
