"""Los frenos de los mensajes entre hilos (telar.cadenas): una cadena corre mientras haya avance; se corta por un bucle,
por su presupuesto o por lo que un hilo manda en una hora, y cortada vuelve al hilo que la empezó. Sin bus real:
`telar.bus.enviar` deja el mensaje en la casilla de aquí, como lo haría el nodo, y entregarlo es lo que hace el gancho
(`casilla.para_gancho`). El reloj es de mentira: cada mensaje, un minuto."""

from __future__ import annotations

import io
import json
import os
import subprocess
import tempfile
from contextlib import redirect_stderr
from dataclasses import replace
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import bus as mod_bus
from telar import cadenas, cambios, casilla
from telar import config as mod_config
from telar import estado as mod_estado
from telar import objetos
from telar.ordenes import mensaje
from telar.servicios import mensajes as servicio

#: los mensajes que caben entre dos hilos sin avance
CABEN = 2 * cadenas.RONDAS


class Hilos(Prueba):
    """«Telar» (el padre) con su hijo «Ritmo», que trabaja en su worktree; «Faro» y «Molino», cada uno en su carpeta de un
    mismo repositorio, y «Viento», que trabaja en su raíz."""

    def setUp(self):
        super().setUp()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz = Path(tmp.name).resolve()
        self.config = mod_config.Config(raiz=self.raiz / "casa", estado=self.raiz / "estado",
                                        bus=mod_config.Bus(url="nats://127.0.0.1:1", persona="ana", maquina="laptop"))
        self.ctx = SimpleNamespace(config=self.config)
        self.reloj = datetime.now().astimezone() - timedelta(hours=20)
        self.casa, self.worktree = self.raiz / "casa", self.raiz / "worktrees" / "codigo-ritmo"
        for repo, archivos in ((self.casa, ("a.txt", "faro/README.md", "molino/README.md")), (self.worktree, ("a.txt",))):
            for a in archivos:
                (repo / a).parent.mkdir(parents=True, exist_ok=True)
                (repo / a).write_text("uno\n")
            self.git(repo, "init", "-q", "-b", "main")
            with open(repo / ".git" / "config", "a") as f:
                f.write("[user]\n\temail = t@t\n\tname = t\n")
            self.git(repo, "add", "-A")
            self.git(repo, "commit", "-q", "-m", "uno")
        self.est = mod_estado.abrir(self.config)
        self.est.colgar("Ritmo", "Telar")
        self.est.anotar_rama("Ritmo", {"rama": "ritmo", "base": "main", "ruta": str(self.worktree)})
        for hilo, ruta in (("Faro", "faro"), ("Molino", "molino"), ("Viento", ".")):
            self.est.vincular(hilo, ruta)
        self.pasar(60)
        self.registro: list[dict] = []

        def enviar(config, para, texto, *, de, tipo="mensaje", quien="", saltos=0, mid="", retener="", **kw):
            m = mod_bus.mensaje(texto, de=de, para=para, tipo=tipo, mid=mid, persona="ana", saltos=saltos, **kw)
            if retener:
                self.registro.append({**m, "estado": "retenido", "motivo": retener})
                return {**m, "estado": "retenido", "motivo": retener}
            self.registro.append({**m, "estado": "enviado"})
            casilla.dejar(config, para, m)
            return {**m, "secuencia": len(self.registro), "duplicado": False}

        def leer(config, n=0):
            return list(self.registro)

        for objetivo, nombre, valor in ((mod_bus, "enviar", dict(side_effect=enviar)),
                                        (mod_bus, "registro", dict(side_effect=leer)),
                                        (mod_bus, "registro_al_dia", dict(side_effect=leer)),
                                        (mod_bus, "anotar", dict(side_effect=lambda config, copia: self.registro.append(dict(copia)))),
                                        (cadenas, "ahora", dict(side_effect=lambda: self.reloj)),
                                        (cambios, "_ahora", dict(side_effect=lambda: self.reloj.isoformat())),
                                        (mensaje, "_alguien_lee", {}),
                                        (mensaje, "_por_nombre", dict(side_effect=lambda ctx, para: para)),
                                        (mensaje, "_exacto", dict(side_effect=lambda ctx, para: para)),
                                        (mensaje, "despertar", dict(return_value={}))):
            p = mock.patch.object(objetivo, nombre, **valor)
            p.start()
            self.addCleanup(p.stop)

    def pasar(self, minutos: float) -> None:
        self.reloj += timedelta(minutes=minutos)

    def git(self, repo: Path, *args: str) -> str:
        fecha = f"@{int(self.reloj.timestamp())} +0000"
        return subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True, text=True,
                              env={**os.environ, "GIT_COMMITTER_DATE": fecha, "GIT_AUTHOR_DATE": fecha}).stdout

    def commit(self, archivo: Path, texto: str) -> None:
        archivo.parent.mkdir(parents=True, exist_ok=True)
        archivo.write_text(texto + "\n")
        self.git(archivo.parent, "add", archivo.name)
        self.git(archivo.parent, "commit", "-q", "-m", texto)

    def escribir(self, archivo: Path, texto: str) -> None:
        """Un archivo sin commitear, con la hora del reloj de mentira."""
        archivo.write_text(texto)
        os.utime(archivo, (self.reloj.timestamp(),) * 2)

    def cambiar(self, coleccion: str, direccion: str, quien: str) -> None:
        cambios.anotar(self.config, coleccion, direccion, "cambiar", por=quien)

    def de(self, hilo: str, para: str, texto: str = "…", modo: str = "pedido") -> dict:
        """`hilo` le escribe a `para` y, si salió, `para` lo recibe (su gancho lo entrega). Pasa un minuto."""
        with mock.patch.dict(os.environ, {"TELAR_HILO": hilo}):
            r = mensaje.enviar(self.ctx, para, texto, modo=modo)
        self.pasar(1)
        if r.get("estado") != "retenido":
            self.entregar(para)
        return r

    def entregar(self, hilo: str, prompt: str = casilla.AVISO) -> str:
        return casilla.para_gancho(self.config, hilo, "UserPromptSubmit", prompt)

    def idas(self, a: str, b: str, n: int) -> list[dict]:
        """`n` mensajes entre los dos, de a uno cada uno, empezando por `a`."""
        return [self.de(*((a, b) if i % 2 == 0 else (b, a)), f"mensaje {i + 1}") for i in range(n)]

    def salio(self, r: dict) -> None:
        self.assertNotEqual(r.get("estado"), "retenido", r.get("motivo"))

    def cortado(self, r: dict, por: str) -> None:
        self.assertEqual((r.get("estado"), r.get("corte")), ("retenido", por), r.get("motivo"))


class ElAvance(Hilos):
    def hasta_el_borde(self, a="Faro", b="Molino") -> None:
        for r in self.idas(a, b, CABEN):
            self.salio(r)

    def test_una_cadena_larga_con_avance_no_se_retiene(self):
        for i in range(12):
            for r in self.idas("Faro", "Molino", CABEN - 2):
                self.salio(r)
            self.commit(self.casa / "molino" / "obra.md", f"avance {i}")
        ultimo = [m for m in self.registro if m["de"] != "telar"][-1]
        self.assertEqual(ultimo["cadena"]["n"], 12 * (CABEN - 2), "es una sola cadena")
        self.assertEqual({m["cadena"]["id"] for m in self.registro}, {ultimo["cadena"]["id"]})

    def test_un_commit_en_la_carpeta_de_cualquiera_de_los_dos(self):
        for quien in ("faro", "molino"):
            with self.subTest(quien):
                self.hasta_el_borde()
                self.commit(self.casa / quien / "b.txt", f"trabajo de {quien}")
                self.pasar(1)
                r = self.de("Faro", "Molino")
                self.salio(r)
                self.assertEqual(r["cadena"]["par"]["vueltas"], 1)
                self.assertRegex(r["cadena"]["par"]["avance"], "^commit ")
                self.pasar(cadenas.VENTANA / 60 + 1)

    def test_lo_que_commitea_otro_en_otra_carpeta_no_es_avance_de_ellos(self):
        self.hasta_el_borde()
        self.commit(self.casa / "ajeno" / "b.txt", "de otro")
        self.pasar(1)
        self.cortado(self.de("Faro", "Molino"), "bucle")

    def test_un_archivo_sin_commitear_de_su_carpeta(self):
        self.hasta_el_borde()
        self.escribir(self.casa / "molino" / "informe.md", "borrador")
        self.pasar(1)
        r = self.de("Faro", "Molino")
        self.salio(r)
        self.assertEqual(r["cadena"]["par"]["avance"], "cambió molino/informe.md")

    def test_en_la_raiz_compartida_un_archivo_suelto_no_dice_de_quien_es(self):
        self.hasta_el_borde("Viento", "Telar")
        self.escribir(self.casa / "suelto.md", "de cualquiera")
        self.pasar(1)
        self.cortado(self.de("Viento", "Telar"), "bucle")

    def test_una_tarea_que_cambia_uno_de_los_dos(self):
        self.hasta_el_borde()
        self.cambiar("tareas", "tarea:T1", "hilo:Otro")  # la de un tercero no es avance de ellos
        self.cambiar("encargos", "encargo:e-1", "hilo:Faro")  # un encargo que se cierra es parte de la conversación
        self.pasar(1)
        self.cortado(self.de("Faro", "Molino"), "bucle")
        self.cambiar("tareas", "tarea:T84", "hilo:Molino")
        self.pasar(1)
        r = self.de("Faro", "Molino")
        self.salio(r)
        self.assertEqual(r["cadena"]["par"]["avance"], "cambió tarea:T84")

    def test_una_decision_que_planteo_y_que_la_persona_contesto(self):
        self.cambiar("tareas", "tarea:T84", "hilo:Faro")
        self.pasar(1)
        self.hasta_el_borde()
        self.cambiar("tareas", "tarea:T99", "persona")  # sobre algo que ellos no tocaron
        self.pasar(1)
        self.cortado(self.de("Faro", "Molino"), "bucle")
        self.cambiar("tareas", "tarea:T84", "persona")
        self.pasar(1)
        self.salio(self.de("Faro", "Molino"))

    def test_lo_de_un_hilo_que_vive_en_otra_maquina_lo_mira_la_suya(self):
        self.est.anotar_remoto("Molino", "servidor", "telar")
        self.assertEqual(cadenas.lugar(self.config, "Molino"), ("", False, False))
        self.hasta_el_borde()
        self.commit(self.casa / "molino" / "b.txt", "llegó por git")
        self.pasar(1)
        self.cortado(self.de("Faro", "Molino"), "bucle")


class ElBucle(Hilos):
    def test_sin_avance_se_corta_y_vuelve_al_que_la_empezo(self):
        lista = self.idas("Faro", "Molino", CABEN)
        for r in lista:
            self.salio(r)
        # Molino recibe uno más y contesta: el que hace la vuelta de más es él, y la cadena la empezó Faro
        self.commit(self.casa / "faro" / "b.txt", "un avance, para que el corte le toque a Molino")
        self.pasar(1)
        self.idas("Faro", "Molino", CABEN)
        extra = self.de("Molino", "Faro", "¿y ahora?")
        self.cortado(extra, "bucle")
        self.assertIn("6 idas y vueltas entre «Faro» y «Molino» sin ningún avance", extra["motivo"])
        self.assertEqual(extra["avisado"], "Faro")
        (aviso,) = casilla.pendientes(self.config, "Faro")
        self.assertEqual((aviso["de"], casilla.modo_de(aviso)), ("telar", "pedido"), "lo despierta")
        self.assertTrue(aviso["texto"].startswith("tu cadena con «Molino» se cortó: 6 idas y vueltas"), aviso["texto"])
        self.assertIn(f"Van {2 * CABEN + 1} mensajes", aviso["texto"])
        self.assertIn("«Faro» → «Molino»: mensaje 11", aviso["texto"])
        self.assertIn("«Molino» → «Faro»: ⏸ sin entregar: ¿y ahora?", aviso["texto"])
        # insistir no le vuelve a avisar
        self.assertEqual(self.de("Molino", "Faro", "¿hola?")["ya_avisado"], "Faro")
        self.assertEqual(len(casilla.pendientes(self.config, "Faro")), 1)
        # y el que la empezó, con el aviso leído, tampoco sigue sin avance
        self.entregar("Faro")
        self.cortado(self.de("Faro", "Molino"), "bucle")
        self.commit(self.casa / "faro" / "c.txt", "lo que faltaba")
        self.pasar(1)
        self.salio(self.de("Faro", "Molino", "listo"))

    def test_si_la_empezo_el_mismo_se_lo_dice_la_orden(self):
        self.idas("Faro", "Molino", CABEN)
        r = self.de("Faro", "Molino")
        self.cortado(r, "bucle")
        self.assertFalse({"avisado", "ya_avisado", "sin_avisar"} & set(r))
        error = io.StringIO()
        with redirect_stderr(error):
            self.assertEqual(mensaje._contar(r, SimpleNamespace(modo="pedido", para="Molino")), 3)
        self.assertIn("RETENIDO, no se entregó", error.getvalue())
        self.assertIn("La empezaste tú", error.getvalue())
        self.assertIn("no hace falta que se lo pidas", error.getvalue())

    def test_un_aviso_no_despierta_y_no_suma(self):
        self.idas("Faro", "Molino", CABEN)
        r = self.de("Faro", "Molino", "gracias, cerrado", modo="aviso")
        self.salio(r)
        self.assertEqual(r["cadena"]["par"]["vueltas"], CABEN)

    def test_con_otro_hilo_la_cuenta_es_otra(self):
        self.idas("Faro", "Molino", CABEN)
        for r in self.idas("Faro", "Viento", CABEN):
            self.salio(r)

    def test_la_persona_que_le_habla_a_cualquiera_la_vuelve_a_cero(self):
        self.idas("Faro", "Molino", CABEN)
        self.entregar("Molino", "¿cómo van?")
        self.pasar(1)
        r = self.de("Faro", "Molino")
        self.salio(r)
        self.assertEqual(r["cadena"]["par"]["vueltas"], 1)

    def test_lo_leido_con_la_orden_tambien_cuenta(self):
        """`telar agente casilla --leer` entregaba sin anotar la cadena: por ahí, un bucle no se veía."""
        with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}):
            uno = mensaje.enviar(self.ctx, "Molino", "hola")
        casilla.leer(self.config, "Molino")
        otro = self.de("Molino", "Faro")
        self.assertEqual((otro["cadena"]["id"], otro["cadena"]["n"], otro["cadena"]["par"]["vueltas"]),
                         (uno["cadena"]["id"], 2, 2))

    def test_un_circulo_de_tres_tambien_termina(self):
        circulo = ("Faro", "Molino", "Viento")
        for i in range(3 * CABEN):
            self.salio(self.de(circulo[i % 3], circulo[(i + 1) % 3]))
        self.cortado(self.de("Faro", "Molino"), "bucle")

    def test_las_rondas_se_configuran(self):
        self.ctx.config = replace(self.config, mensaje_rondas=1)
        for r in self.idas("Faro", "Molino", 2):
            self.salio(r)
        self.cortado(self.de("Faro", "Molino"), "bucle")


class ElPresupuestoYLaHora(Hilos):
    def test_el_presupuesto_corta_aunque_avance(self):
        self.ctx.config = replace(self.config, mensaje_presupuesto=20)
        for i in range(20):
            self.commit(self.casa / "faro" / "obra.md", f"avance {i}")
            self.pasar(1)
            self.salio(self.de(*(("Faro", "Molino") if i % 2 == 0 else ("Molino", "Faro"))))
        self.commit(self.casa / "faro" / "obra.md", "otro avance")
        self.pasar(1)
        r = self.de("Faro", "Molino")
        self.cortado(r, "presupuesto")
        self.assertIn("presupuesto, 20 mensajes", r["motivo"])
        # quien la empezó no la reinicia escribiéndole a otro: es la misma cadena
        self.cortado(self.de("Faro", "Viento"), "presupuesto")
        # la persona sí
        self.entregar("Faro", "sigan")
        self.salio(self.de("Faro", "Molino"))

    def test_lo_que_manda_un_hilo_en_una_hora_vale_para_todo(self):
        with mock.patch.object(mensaje, "_enviados_esta_hora", return_value=cadenas.POR_HORA):
            for para, modo in (("Telar", "pedido"), ("Faro", "aviso")):
                r = self.de("Ritmo", para, "listo", modo)
                self.cortado(r, "hora")
                self.assertIn(f"{cadenas.POR_HORA} mensajes en una hora", r["motivo"])


class PadreEHijo(Hilos):
    def test_el_listo_llega_por_mucho_que_el_padre_haya_hablado_con_otros(self):
        self.de("Telar", "Ritmo", "haz esto")
        for otro in ("Faro", "Molino", "Viento"):
            self.idas("Telar", otro, CABEN)
        listo = self.de("Ritmo", "Telar", "listo")
        self.salio(listo)
        self.assertEqual((listo["saltos"], listo["cadena"]["par"]["vueltas"]), (2, 2))

    def test_un_commit_en_el_worktree_del_hijo_vuelve_a_empezar_la_cuenta(self):
        for r in self.idas("Telar", "Ritmo", CABEN):
            self.salio(r)
        self.commit(self.worktree / "b.txt", "merge main")
        self.pasar(1)
        r = self.de("Telar", "Ritmo", "¿listo?")
        self.salio(r)
        self.assertEqual(r["cadena"]["par"]["vueltas"], 1)

    def test_en_el_worktree_solo_suyo_cuenta_lo_sin_commitear(self):
        self.idas("Telar", "Ritmo", CABEN)
        self.escribir(self.worktree / "nuevo.py", "x = 1")
        self.pasar(1)
        self.salio(self.de("Telar", "Ritmo"))

    def test_sin_trabajo_de_por_medio_se_frena_a_los_dos(self):
        self.idas("Telar", "Ritmo", CABEN)
        self.cortado(self.de("Telar", "Ritmo"), "bucle")


class LoRetenido(Hilos):
    def corte(self) -> dict:
        self.idas("Molino", "Faro", CABEN)
        self.commit(self.casa / "molino" / "b.txt", "x")
        self.pasar(1)
        self.idas("Molino", "Faro", CABEN - 1)
        self.salio(self.de("Molino", "Faro"))
        r = self.de("Faro", "Molino", "¿seguimos?")
        self.cortado(r, "bucle")
        return r

    def test_no_espera_a_la_persona_y_ella_la_reanuda(self):
        r = self.corte()
        self.assertEqual(objetos.Mensaje().esperando(self.ctx), [])
        (m,) = servicio.registro(self.ctx, retenidos=True).mensajes
        self.assertEqual((m["id"], m["corte"], m.get("retomada")), (r["id"], "bucle", None))
        self.assertEqual(objetos.ver(self.ctx, f"mensaje:{r['id']}").campos["corte"], "bucle")
        self.entregar("Molino")  # el aviso del corte
        c = objetos.contestar(self.ctx, f"mensaje:{r['id']}", "soltar")
        self.assertEqual(c.opcion, "soltar")
        self.assertEqual(servicio.registro(self.ctx, retenidos=True).mensajes, [])
        # a quien lo mandó, un aviso que no lo despierta, que vuelve su cuenta a cero aunque nadie le conteste todavía
        (aviso,) = casilla.pendientes(self.config, "Faro")
        self.assertEqual((aviso["de"], aviso["modo"]), ("telar", "aviso"))
        self.entregar("Faro")
        self.pasar(1)
        otro = self.de("Faro", "Molino")
        self.salio(otro)
        self.assertEqual((otro["cadena"]["id"], otro["cadena"]["n"], otro["cadena"]["par"]["vueltas"]),
                         (r["cadena"]["id"], 1, 1))
        self.entregar("Molino")
        for x in self.idas("Molino", "Faro", CABEN - 1):
            self.salio(x)
        self.cortado(self.de("Faro", "Molino"), "bucle")

    def test_un_agente_no_reanuda_la_suya(self):
        from telar.servicios import ErrorDeServicio

        r = self.corte()
        with self.assertRaises(ErrorDeServicio) as e:
            servicio.soltar(self.ctx, r["id"], por="hilo:Faro")
        self.assertEqual(e.exception.codigo, 403)

    def test_si_la_conversacion_siguio_lo_dice(self):
        self.corte()
        self.commit(self.casa / "faro" / "b.txt", "avance")
        self.pasar(1)
        self.salio(self.de("Faro", "Molino", "ya está"))
        (m,) = servicio.registro(self.ctx, retenidos=True).mensajes
        self.assertTrue(m["retomada"])

    def test_uno_retenido_por_un_telar_de_antes_se_suelta_y_se_descarta(self):
        viejos = [{**mod_bus.mensaje("¿fusionas?", de="Ritmo", para="Telar", mid=mid, persona="ana", saltos=0,
                                     extra={"familia": {"padre": "Telar", "hijo": "Ritmo", "saltos": 7}}),
                   "estado": "retenido", "motivo": "7 mensajes seguidos entre «Telar» y su hijo «Ritmo»"} for mid in ("v1", "v2")]
        self.registro.extend(viejos)
        self.assertEqual([m["id"] for m in servicio.registro(self.ctx, retenidos=True).mensajes], ["v1", "v2"])
        servicio.soltar(self.ctx, "v1", por="persona")
        servicio.descartar(self.ctx, "v2", por="persona")
        self.assertEqual([m["id"] for m in casilla.pendientes(self.config, "Telar")], ["v1"])
        self.assertEqual(servicio.registro(self.ctx, retenidos=True).mensajes, [])

    def test_el_estado_de_un_telar_de_antes_empieza_de_nuevo(self):
        f = casilla.carpeta(self.config, "Faro") / "cadena.estado"
        f.parent.mkdir(parents=True, exist_ok=True)
        for escrito in (json.dumps({"saltos": 6, "hora": self.reloj.isoformat()}), "[]", "roto"):
            f.write_text(escrito)
            self.assertEqual(self.de("Faro", "Molino")["saltos"], 1)
            f.unlink()

    def test_al_entregarlo_dice_cuanto_lleva(self):
        self.idas("Faro", "Molino", 2)
        with mock.patch.dict(os.environ, {"TELAR_HILO": "Faro"}):
            mensaje.enviar(self.ctx, "Molino", "otra")
        texto = self.entregar("Molino")
        self.assertIn("mensaje 3 de su cadena y 3 entre ustedes sin avance", texto)
        self.assertEqual(casilla.de_entrega(json.loads(texto)["hookSpecificOutput"]["additionalContext"]), "hilos")
