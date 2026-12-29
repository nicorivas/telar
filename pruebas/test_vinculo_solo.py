"""Vincular solo a su unidad un hilo que quedó sin carpeta (telar.vinculo_solo): por dónde corre, por lo que escribe, la duda y
su propuesta, y el desvinculado que no vuelve. Con un multiplexor falso y conversaciones de juguete."""

from __future__ import annotations

import dataclasses
import json
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_copias import ConCopia  # noqa: E402
from test_hilo_unidad import FARO, FalsoMux  # noqa: E402

from telar import config as mod_config  # noqa: E402
from telar import carpeta_movida, efimeros, espejo, hilo_unidad, mudanza, vinculo_solo  # noqa: E402
from telar.ordenes import _comun  # noqa: E402

MOLINO = "obras/proyectos/molino"


class Mux(FalsoMux):
    def __init__(self):
        super().__init__()
        self.donde: dict[str, Path] = {}

    def hilos(self):
        # como tmux: el panel dice dónde corre
        return [dataclasses.replace(h, ruta=self.donde.get(h.nombre)) for h in super().hilos()]


class Suelto(ConCopia):
    """«Pintar», un hilo vivo que corre en la raíz, sin carpeta, con su conversación."""

    def setUp(self):
        super().setUp()
        self.escribir({f"casa/{MOLINO}/README.md": "# Molino\n", "casa/notas/a.md": "x\n",
                       "casa/agentes/secretaria/CLAUDE.md": "La agenda.\n", "casa/agentes/secretaria/README.md": "# Secretaría\n"})
        self.con(agentes_carpeta="agentes", agente=dataclasses.replace(self.config.agente, carpeta="raiz"))
        self.mux = Mux()
        parche = mock.patch("telar.ordenes._comun.obtener_mux", return_value=self.mux)
        parche.start()
        self.addCleanup(parche.stop)
        for d in (vinculo_solo._LEIDAS, vinculo_solo._MIRADOS):
            d.clear()
        self.reloj = 0
        self.suelto("Pintar")

    def con(self, **campos) -> None:
        self.config = self.ctx.config = dataclasses.replace(self.ctx.config, **campos)

    def con_hilos(self, **campos) -> None:
        self.con(hilos=dataclasses.replace(self.config.hilos, **campos))

    def suelto(self, nombre: str, *, en: str = "", vivo: bool = True) -> None:
        sid = f"s-{nombre}"
        self.conversacion(sid)
        self.est.anotar_sesion(nombre, sid)
        if vivo:
            self.mux.ventanas[f"@{len(self.mux.ventanas) + 1}"] = nombre
            self.mux.donde[nombre] = self.casa / en

    def escribe(self, *rutas, nombre: str = "Pintar", con: str = "Write", archivo: Path | None = None) -> None:
        """Lo que deja en su conversación el agente que usa `con` en cada ruta (relativa a la raíz, o absoluta)."""
        clave = "notebook_path" if con == "NotebookEdit" else "file_path"
        with open(archivo or self.en_disco(f"s-{nombre}"), "a") as f:
            for r in rutas:
                self.reloj += 1
                f.write(json.dumps({"type": "assistant", "timestamp": f"2027-01-15T10:00:{self.reloj:02d}Z", "message": {
                    "content": [{"type": "tool_use", "name": con, "input": {clave: str(self.casa / r)}}]}}) + "\n")

    def mirar(self, ahora: float = 1000.0) -> list[str]:
        return vinculo_solo.mirar(self.ctx, self.tel(), ahora)

    def dice(self, nombre: str = "Pintar") -> vinculo_solo.Decision:
        """Lo que dice el --seco, que no cambia nada."""
        tel = self.tel()  # tejer sí anota los ids de las ventanas
        antes = {p.name: p.read_bytes() for p in Path(self.config.estado).glob("*.json")}
        d = next(d for d in vinculo_solo.explicar(self.ctx, tel) if d.hilo == nombre)
        self.assertEqual({p.name: p.read_bytes() for p in Path(self.config.estado).glob("*.json")}, antes)
        return d

    def json(self, nombre: str = "Pintar") -> dict:
        tel = self.tel()
        return _comun.json_hilo(tel.por_nombre(nombre), tel, con_ficha=False)

    def nada(self, dice: str, nombre: str = "Pintar") -> None:
        d = self.dice(nombre)
        self.assertEqual(d.accion, "nada", d)
        self.assertIn(dice, d.motivo)
        self.assertEqual(self.mirar(), [])
        self.assertNotIn(nombre, self.est.vinculos())
        self.assertIsNone(self.json(nombre)["propuesta"])


class PorSuCarpeta(Suelto):
    def test_corre_en_la_unidad_y_pasa_a_ser_su_hilo(self):
        self.mux.donde["Pintar"] = self.casa / FARO
        d = self.dice()
        self.assertEqual((d.accion, d.unidad, d.padre), ("vincular", FARO, ""))
        linea, = self.mirar()
        self.assertIn(f"«Pintar» vinculado solo a {FARO}, porque corre en {FARO}", linea)
        self.assertEqual((self.est.vinculos()["Pintar"], self.est.padre("Pintar")), (FARO, ""))
        j = self.json()
        self.assertTrue(j["de_unidad"])
        self.assertEqual((j["vinculado_solo"]["unidad"], j["propuesta"]), (FARO, None))
        self.assertEqual(self.fila()["hilo"], "Pintar")
        self.assertEqual(self.mirar(), [])

    def test_una_carpeta_de_adentro_tambien_y_la_unidad_con_hilo_lo_cuelga(self):
        self.hilo("Faro", sid="s-faro", vivo=True)
        (self.casa / FARO / "planos").mkdir()
        self.mux.donde["Pintar"] = self.casa / FARO / "planos"
        self.assertEqual(self.dice().padre, "Faro")
        self.assertIn("cuelga de «Faro»", self.mirar()[0])
        self.assertEqual((self.est.vinculos()["Pintar"], self.est.padre("Pintar")), (FARO, "Faro"))
        self.assertEqual(self.fila()["hilo"], "Faro")

    def test_de_dos_de_la_misma_unidad_el_segundo_cuelga_del_primero(self):
        self.mux.donde["Pintar"] = self.casa / FARO
        self.suelto("Barnizar", en=FARO)
        self.assertEqual([len(self.mirar()), len(self.mirar()), len(self.mirar())], [1, 1, 0])
        padres = {h: self.est.padre(h) for h in ("Pintar", "Barnizar")}
        self.assertEqual(sorted(padres.values()), ["", next(h for h, p in padres.items() if not p)])

    def test_escribir_en_otra_unidad_es_duda(self):
        self.mux.donde["Pintar"] = self.casa / FARO
        self.escribe(*[f"{MOLINO}/a.md"] * 4)
        d = self.dice()
        self.assertEqual((d.accion, d.unidad), ("proponer", MOLINO))
        self.assertIn(f"corre en {FARO}", d.motivo)


class PorLoQueEscribe(Suelto):
    def test_tres_en_la_misma_unidad(self):
        self.escribe(f"{FARO}/a.md", f"{FARO}/b.md")
        self.nada("ha escrito 2 veces")
        self.escribe(f"{FARO}/n.ipynb", con="NotebookEdit")
        self.assertIn("3 de 3 escrituras", self.mirar()[0])
        self.assertEqual(self.est.vinculos()["Pintar"], FARO)

    def test_las_lecturas_no_cuentan(self):
        self.escribe(*[f"{FARO}/a.md"] * 5, con="Read")
        self.nada("no ha escrito ningún archivo")

    def test_ocho_de_diez_bastan_y_siete_no(self):
        self.escribe(*[f"{FARO}/a.md"] * 7, *["notas/a.md"] * 3)
        self.assertEqual(self.dice().accion, "proponer")
        self.escribe(*[f"{FARO}/a.md"] * 5)  # 12 de 15
        self.assertEqual(self.dice().accion, "vincular")

    def test_los_umbrales_son_de_la_configuracion(self):
        self.escribe(f"{FARO}/a.md", "notas/a.md")
        self.con_hilos(vincular_escrituras=2)
        self.assertEqual(self.dice().accion, "proponer")
        self.con_hilos(vincular_escrituras=1, vincular_porcentaje=51)
        self.escribe(f"{FARO}/a.md")
        self.assertEqual(self.dice().accion, "vincular")

    def test_lo_de_sus_subagentes_cuenta_y_lo_temporal_no(self):
        junto = self.en_disco("s-Pintar").with_suffix("") / "subagents" / "agent-1.jsonl"
        junto.parent.mkdir(parents=True)
        self.escribe(*[f"{FARO}/a.md"] * 3, archivo=junto)
        self.escribe(*["/tmp/borrador.py"] * 9, *[self.claude / "plans" / "p.md"] * 9)
        self.assertIn("3 de 3 escrituras", self.dice().motivo)

    def test_se_cuentan_las_ultimas(self):
        self.escribe(*[f"{MOLINO}/a.md"] * 30)
        self.escribe(*[f"{FARO}/a.md"] * vinculo_solo.ULTIMAS)
        self.assertEqual(self.dice().unidad, FARO)

    def test_uno_cerrado_tambien(self):
        self.suelto("Cerrado", vivo=False)
        self.escribe(*[f"{FARO}/a.md"] * 3, nombre="Cerrado")
        self.assertEqual(self.dice("Cerrado").accion, "vincular")

    def test_lee_solo_lo_nuevo_y_no_una_linea_a_medias(self):
        self.escribe(f"{FARO}/a.md", f"{FARO}/a.md")
        archivo = self.en_disco("s-Pintar")
        self.assertEqual(vinculo_solo._leer(archivo)[0], 2)
        antes = archivo.read_bytes()
        self.escribe(f"{FARO}/a.md")
        entera = archivo.read_bytes()
        archivo.write_bytes(entera[:-5])
        self.assertEqual(vinculo_solo._leer(archivo)[0], 2)
        self.assertEqual(vinculo_solo._LEIDAS[str(archivo)][0], len(antes))
        archivo.write_bytes(entera)
        self.assertEqual(vinculo_solo._leer(archivo)[0], 3)

    def test_sin_nada_nuevo_no_se_vuelve_a_decidir(self):
        self.escribe(f"{FARO}/a.md")
        with mock.patch.object(vinculo_solo, "decidir", wraps=vinculo_solo.decidir) as decidir:
            self.mirar(1000)
            self.mirar(1030)
            self.assertEqual(decidir.call_count, 1)
            self.escribe(f"{FARO}/a.md")
            self.mirar(1060)
            self.mirar(1060 + vinculo_solo.CADA)
            self.assertEqual(decidir.call_count, 3)


class LaDuda(Suelto):
    def setUp(self):
        super().setUp()
        self.escribe(*[f"{FARO}/a.md"] * 3, *[f"{MOLINO}/a.md"] * 2)

    def test_se_propone_y_no_se_vincula(self):
        linea, = self.mirar()
        self.assertIn(f"se propone vincularlo a {FARO}: 3 de 5 escrituras", linea)
        self.assertNotIn("Pintar", self.est.vinculos())
        j = self.json()
        self.assertEqual((j["propuesta"]["unidad"], j["vinculado"], j["vinculado_solo"]), (FARO, False, None))
        self.assertEqual(self.mirar(), [])
        # viaja en la foto que ven las otras máquinas, y de allá solo se cree lo que tiene su forma
        foto = espejo.foto(self.tel(), maquina="laptop")
        fila = next(h for h in espejo.validar(foto, "laptop")["hilos"] if h["nombre"] == "Pintar")
        self.assertEqual(fila["propuesta"]["unidad"], FARO)
        foto["hilos"][0]["propuesta"] = "obras"
        self.assertIsNone(espejo.validar(foto, "laptop")["hilos"][0]["propuesta"])

    def test_si_la_duda_se_resuelve_se_vincula_y_la_propuesta_se_va(self):
        self.mirar()
        self.escribe(*[f"{FARO}/a.md"] * 10)
        self.assertIn("vinculado solo", self.mirar()[0])
        self.assertNotIn("propuesta", vinculo_solo.todos(self.est)["Pintar"])

    def test_aceptarla(self):
        self.hilo("Faro", sid="s-faro", vivo=True)
        self.mirar()
        codigo, salida, error = self.correr(["vincular", "--propuesto", "--hilo", "Pintar"])
        self.assertEqual(codigo, 0, error)
        self.assertIn("cuelga de «Faro»", salida)
        self.assertEqual((self.est.vinculos()["Pintar"], self.est.padre("Pintar")), (FARO, "Faro"))
        self.assertEqual((self.json()["propuesta"], self.json()["vinculado_solo"]), (None, None))  # lo decidió la persona
        self.assertEqual(self.correr(["desvincular", "--hilo", "Pintar"])[0], 0)
        self.assertEqual(self.est.padre("Pintar"), "")

    def test_sin_propuesta_o_con_carpeta_se_dice(self):
        codigo, _, error = self.correr(["vincular", "--propuesto", "--hilo", "Pintar"])
        self.assertEqual(codigo, 2)
        self.assertIn("no tiene una carpeta propuesta", error)
        self.assertEqual(self.correr(["vincular", FARO, "--propuesto", "--hilo", "Pintar"])[0], 2)
        self.assertEqual(self.correr(["archivar", "--propuesto", "--hilo", "Pintar"])[0], 2)

    def test_repartido_entre_muchos_no_se_propone_nada(self):
        self.escribe(*["notas/a.md"] * 6)
        self.nada("se reparten")

    def test_otra_carpeta_de_arranque_es_duda(self):
        # con `[agente] carpeta = "hilo"`, vincularlo lo haría retomar en la carpeta de la unidad
        self.con(agente=dataclasses.replace(self.config.agente, carpeta="hilo"))
        self.escribe(*[f"{FARO}/a.md"] * 20)
        d = self.dice()
        self.assertEqual(d.accion, "proponer")
        self.assertIn("arrancar a su agente en", d.motivo)
        self.mux.donde["Pintar"] = self.casa / FARO  # ya corre ahí
        self.assertEqual(self.dice().accion, "vincular")

    def test_una_corrida_de_un_periodico_no_pasa_a_ser_el_hilo_de_un_proyecto(self):
        self.escribe(*[f"{FARO}/a.md"] * 20)
        self.est.anotar_abierto_por("Pintar", "periódico pintura")
        self.assertEqual(self.dice().accion, "proponer")
        self.hilo("Faro", sid="s-faro", vivo=True)
        d = self.dice()
        self.assertEqual((d.accion, d.padre), ("vincular", "Faro"))


class AQuienNo(Suelto):
    def setUp(self):
        super().setUp()
        self.mux.donde["Pintar"] = self.casa / FARO

    def test_los_que_ya_tienen_su_lugar(self):
        self.suelto("Otro")
        self.est.colgar("Pintar", "Otro")
        self.nada("cuelga de «Otro»")

    def test_el_que_abrio_otro_hilo(self):
        self.suelto("Otro")
        self.est.anotar_abierto_por("Pintar", "Otro")
        self.nada("cuelga de «Otro»")

    def test_un_efimero(self):
        efimeros.anotar(self.est, "Pintar", por="periódico x")
        self.no_es_suelto()

    def test_uno_con_rama(self):
        self.est.anotar_rama("Pintar", {"ruta": "/x", "rama": "pintar", "base": "main"})
        self.nada("su propia rama")

    def test_el_de_un_agente(self):
        self.est.anotar_agente("Pintar", "secretaria")
        self.no_es_suelto()

    def no_es_suelto(self) -> None:
        self.assertEqual((vinculo_solo.explicar(self.ctx, self.tel()), self.mirar()), ([], []))
        self.assertEqual(self.est.vinculos(), {})

    def test_el_vinculado_a_una_carpeta_que_no_es_una_unidad_se_deja_ahi(self):
        self.est.vincular("Pintar", "notas")
        d = self.dice()
        self.assertEqual((d.accion, d.motivo, d.de), ("nada", "su carpeta, notas, no es de ninguna unidad", "notas"))
        self.assertEqual((self.mirar(), self.est.vinculos()), ([], {"Pintar": "notas"}))

    def test_uno_sin_conversacion(self):
        self.est.archivar("Pintar")
        self.mux.ventanas["@9"] = "Shell"
        self.mux.donde["Shell"] = self.casa / FARO
        self.nada("no tiene una conversación", "Shell")

    def test_apagado_en_la_configuracion(self):
        self.con_hilos(vincular_solo=False)
        self.nada("vincular_solo = false")

    def test_uno_archivado_o_de_otra_maquina_no_se_nombra(self):
        self.est.archivar("Pintar")
        self.assertEqual((vinculo_solo.explicar(self.ctx, self.tel()), self.mirar()), ([], []))

    def test_sin_ver_a_tmux_no_se_toca_nada(self):
        tel = dataclasses.replace(self.tel(), ciego="no se ve")
        self.assertEqual(vinculo_solo.mirar(self.ctx, tel, 1000), [])


class Deshacer(Suelto):
    def setUp(self):
        super().setUp()
        self.hilo("Faro", sid="s-faro", vivo=True)
        self.mux.donde["Pintar"] = self.casa / FARO
        self.mirar()
        self.assertEqual(self.est.padre("Pintar"), "Faro")

    def test_desvincular_lo_suelta_y_no_vuelve(self):
        codigo, salida, error = self.correr(["desvincular", "--hilo", "Pintar"])
        self.assertEqual(codigo, 0, error)
        self.assertIn("ya no cuelga de «Faro»", salida)
        self.assertEqual((self.est.vinculos().get("Pintar"), self.est.padre("Pintar")), (None, ""))
        self.escribe(*[f"{FARO}/a.md"] * 9)
        self.nada("se desvinculó a mano")
        self.assertEqual(self.mirar(10**6), [])
        # vincularlo a mano lo olvida: si después se le quita la carpeta de nuevo, se marca de nuevo
        self.assertEqual(self.correr(["vincular", MOLINO, "--hilo", "Pintar"])[0], 0)
        self.assertNotIn("no", vinculo_solo.todos(self.est)["Pintar"])
        self.assertIsNone(self.json()["vinculado_solo"])

    def test_uno_que_nunca_se_vinculo_solo_tampoco_vuelve(self):
        self.hilo("Mano", sid="s-Mano", vivo=True, ruta=MOLINO)
        self.mux.donde["Mano"] = self.casa / MOLINO
        self.correr(["desvincular", "--hilo", "Mano"])
        self.nada("se desvinculó a mano", "Mano")

    def test_si_alguien_lo_colgo_de_otro_despues_no_se_suelta(self):
        self.suelto("Otro")
        self.est.colgar("Pintar", "Otro")
        self.correr(["desvincular", "--hilo", "Pintar"])
        self.assertEqual(self.est.padre("Pintar"), "Otro")

    def test_vincularlo_a_otra_unidad_lo_suelta_del_hilo_de_esta(self):
        self.correr(["vincular", MOLINO, "--hilo", "Pintar"])
        self.assertEqual((self.est.vinculos()["Pintar"], self.est.padre("Pintar")), (MOLINO, ""))

    def test_su_historia_se_ve(self):
        self.correr(["desvincular", "--hilo", "Pintar"])
        _, salida, _ = self.correr(["ver", "--hilo", "Pintar"])
        self.assertIn(f"vinculado solo a {FARO}, porque corre en {FARO}; cuelga de «Faro»", salida)
        self.assertIn("desvinculado a mano", salida)

    def test_renombrarlo_lo_lleva_olvidarlo_lo_borra_y_viaja_a_otra_maquina(self):
        self.correr(["desvincular", "--hilo", "Pintar"])
        self.est.renombrar("Pintar", "Pintura")
        self.assertIn("no", vinculo_solo.todos(self.est)["Pintura"])
        r = mudanza.registro_de(self.est, "Pintura")
        self.est.olvidar("Pintura")
        self.assertEqual(vinculo_solo.todos(self.est), {})
        mudanza.aplicar_registro(self.est, "Pintura", r)
        self.assertTrue(vinculo_solo.desvinculado(vinculo_solo.todos(self.est)["Pintura"], False))


class LaCarpetaSeMovio(Suelto):
    """«Pintar» está vinculado a una carpeta que después se movió con git. El repositorio es `obras`, anidado en la raíz."""

    VIEJA = "obras/plataformas/horno"
    NUEVA = "obras/proyectos/horno"

    def setUp(self):
        super().setUp()
        carpeta_movida._SABIDO.clear()
        self.escribir({f"casa/{self.VIEJA}/{a}": f"# {a}\n" + "\n".join(f"{a} {i}" for i in range(20)) + "\n"
                       for a in ("README.md", "plan.md", "datos/uno.csv", "datos/dos.csv")})
        self.git("init", "-q", "-b", "main")
        self.commit("todo")
        self.est.vincular("Pintar", self.VIEJA)

    def git(self, *args: str) -> None:
        r = subprocess.run(["git", "-C", str(self.casa / "obras"), "-c", "user.name=x", "-c", "user.email=x@example.com",
                            "-c", "commit.gpgsign=false", *(a.removeprefix("obras/") for a in args)], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)

    def commit(self, que: str) -> None:
        self.git("add", "-A")
        self.git("commit", "-q", "-m", que)

    def mover(self, de: str, a: str) -> None:
        (self.casa / a).parent.mkdir(parents=True, exist_ok=True)
        self.git("mv", de, a)
        self.commit(f"{de} a {a}")

    def suelto_por(self, dice: str) -> None:
        d = self.dice()
        self.assertEqual((d.accion, d.de), ("nada", self.VIEJA), d)
        self.assertIn(dice, d.motivo)
        self.assertEqual((self.mirar(), self.est.vinculos()["Pintar"]), ([], self.VIEJA))

    def test_se_vincula_a_donde_se_movio(self):
        self.mover(self.VIEJA, self.NUEVA)
        d = self.dice()
        self.assertEqual((d.accion, d.unidad, d.padre, d.de), ("vincular", self.NUEVA, "", self.VIEJA))
        cambios = self.mirar()
        self.assertIn(f"vinculado solo a {self.NUEVA}, porque su carpeta, {self.VIEJA}, se movió ahí; es el hilo de la unidad", cambios[0])
        self.assertEqual(self.est.vinculos()["Pintar"], self.NUEVA)
        self.assertEqual(self.json()["vinculado_solo"]["unidad"], self.NUEVA)
        self.assertEqual(self.mirar(5000), [])

    def test_uno_sin_conversacion_tambien_y_desvinculado_no_vuelve(self):
        self.mover(self.VIEJA, self.NUEVA)
        self.est.archivar("Pintar")
        self.mux.ventanas["@9"] = "Shell"
        self.est.vincular("Shell", self.VIEJA)
        self.assertEqual(len(self.mirar()), 1)
        self.assertEqual(self.est.vinculos()["Shell"], self.NUEVA)
        self.correr(["desvincular", "--hilo", "Shell"])
        self.assertEqual(self.mirar(5000), [])
        self.assertNotIn("Shell", self.est.vinculos())

    def test_se_sigue_aunque_se_mueva_dos_veces_y_cambie_por_dentro(self):
        self.mover("obras/plataformas", "obras/taller")
        (self.casa / "obras/taller/horno/plan.md").write_text("otro plan, entero\n")
        self.commit("el plan")
        self.mover("obras/taller/horno", self.NUEVA)
        self.assertEqual(self.dice().unidad, self.NUEVA)

    def test_si_la_unidad_ya_tiene_hilo_cuelga_de_el(self):
        self.mover(self.VIEJA, self.NUEVA)
        self.suelto("Horno")
        self.est.vincular("Horno", self.NUEVA)
        self.mirar()
        self.assertEqual((self.est.vinculos()["Pintar"], self.est.padres()["Pintar"]), (self.NUEVA, "Horno"))

    def test_de_dos_el_que_era_el_de_la_unidad_lo_sigue_siendo_y_un_hijo_conserva_su_padre(self):
        self.mover(self.VIEJA, self.NUEVA)
        for n in ("Amasar", "Hornear"):
            self.suelto(n)
            self.est.vincular(n, self.VIEJA)
        self.est.colgar("Hornear", "Amasar")
        era = hilo_unidad.cual(self.ctx, self.tel())[self.VIEJA].hilo
        for i in range(4):
            self.mirar(1000 + i * 1000)
        self.assertEqual({self.est.vinculos()[n] for n in ("Pintar", "Amasar", "Hornear")}, {self.NUEVA})
        self.assertEqual(hilo_unidad.cual(self.ctx, self.tel())[self.NUEVA].hilo, era)
        self.assertEqual(self.est.padres(), {"Hornear": "Amasar", ({"Pintar", "Amasar"} - {era}).pop(): era})

    def test_borrada_queda_suelto_aunque_se_haya_salvado_un_archivo(self):
        self.git("mv", f"{self.VIEJA}/plan.md", f"{MOLINO}/plan.md")
        self.git("rm", "-r", "-q", self.VIEJA)
        self.commit("se borra")
        self.suelto_por(f"su carpeta ya no existe: {self.VIEJA}")
        self.assertIn("(ya no existe)", self.correr(["ver", "--hilo", "Pintar"])[1])

    def test_repartida_entre_dos_no_se_sabe(self):
        self.git("mv", f"{self.VIEJA}/datos", f"{MOLINO}/datos")
        self.mover(self.VIEJA, self.NUEVA)
        self.suelto_por("ya no existe")

    def test_a_una_carpeta_que_no_es_una_unidad(self):
        self.mover(self.VIEJA, "obras/viejos/horno")
        self.suelto_por("que no es de ninguna unidad")

    def test_sin_git_o_apagado(self):
        self.mover(self.VIEJA, self.NUEVA)
        self.con_hilos(vincular_solo=False)
        self.suelto_por("vincular_solo = false")
        self.con_hilos(vincular_solo=True)
        with mock.patch("telar.carpeta_movida._git", return_value=""):
            self.suelto_por("ya no existe")


class Seco(Suelto):
    def test_lo_dice_en_texto_y_en_json(self):
        self.mux.donde["Pintar"] = self.casa / FARO
        self.suelto("Mezclar")
        self.escribe(f"{FARO}/a.md", f"{FARO}/a.md", f"{MOLINO}/a.md", nombre="Mezclar")
        with mock.patch("telar.dormir.observar", return_value=[]):
            _, salida, _ = self.correr(["dormir", "--seco"])
            _, crudo, _ = self.correr(["dormir", "--seco", "--json"])
        self.assertIn(f"→ Pintar: se vincularía a {FARO} (sería el hilo de la unidad)", salida)
        self.assertIn(f"? Mezclar: se le propondría {FARO}", salida)
        d = json.loads(crudo)
        self.assertEqual({v["hilo"]: v["accion"] for v in d["vinculos"]}, {"Pintar": "vincular", "Mezclar": "proponer"})
        self.assertTrue(d["vincular_solo"])
        self.assertEqual(self.est.vinculos(), {})


class Configurar(unittest.TestCase):
    def test_las_claves_y_sus_valores_de_fabrica(self):
        h = mod_config.Hilos()
        self.assertEqual((h.vincular_solo, h.vincular_escrituras, h.vincular_porcentaje), (True, 3, 80))
        h = mod_config.desde_dict({"hilos": {"vincular_solo": False, "vincular_escrituras": 5, "vincular_porcentaje": 90}}).hilos
        self.assertEqual((h.vincular_solo, h.vincular_escrituras, h.vincular_porcentaje), (False, 5, 90))
        for malo in ({"vincular_solo": "no"}, {"vincular_escrituras": 0}, {"vincular_escrituras": True}, {"vincular_porcentaje": 50},
                     {"vincular_porcentaje": 101}):
            with self.assertRaises(mod_config.ErrorDeConfig) as e:
                mod_config.desde_dict({"hilos": malo})
            self.assertIn(f"hilos.{next(iter(malo))}", str(e.exception))


if __name__ == "__main__":
    unittest.main()
