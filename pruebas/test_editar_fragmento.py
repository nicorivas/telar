"""Editar un fragmento de un .md desde el visor (telar.servicios.archivos, `escribir_fragmento`; `PUT /archivos/md/fragmento`):
en el disco, con los comentarios que siguen anclados, en otra máquina por el bus; y lo que pasa después de guardar
(telar.ediciones_visor): el commit de ese archivo solo y el aviso al hilo dueño del documento."""

from __future__ import annotations

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from comun import Prueba  # noqa: E402  (pone src/ en el camino)
from test_hilo_unidad import FARO, Unidad  # noqa: E402

from telar import agentes, bus, campos, ediciones_visor, efimeros, git  # noqa: E402
from telar.servicios import ErrorDeServicio, archivos, comentarios, documentos, mensajes  # noqa: E402

try:
    from fastapi.testclient import TestClient

    from telar import api
except ImportError:  # sin el extra «serve»
    api = None

TEXTO = """---
estado: "en curso"
---
# Plan 🌱

Sembrar habas en marzo,  con [guía](../guia.md).

La cifra que importa: tres camas de dos metros.

| Cama | Riego |
|------|------:|
| uno  | lunes |

## Referido por

<!-- AUTO-GENERADO por grafo.py · no editar a mano -->
- [otro](otro.md)
"""


def u16(texto: str, que: str) -> tuple[int, int]:
    """El tramo de `que`, como lo cuenta la página."""
    i = len(texto[:texto.index(que)].encode("utf-16-le")) // 2
    return i, i + len(que.encode("utf-16-le")) // 2


def fragmento(que: str, por: str, *, base: str = TEXTO, ruta: str = "notas/plan.md", clase: str = "bloque") -> archivos.Fragmento:
    i, f = u16(base, que)
    return archivos.Fragmento(ruta=ruta, base=base, version=archivos.version_de(base.encode()), inicio=i, fin=f, clase=clase, texto=por)


class ConGit(Prueba):
    """Una raíz que es un repositorio de git, con el .md commiteado."""

    def setUp(self):
        super().setUp()
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        base = Path(d.name).resolve()
        self.raiz = base / "vida"
        (self.raiz / "notas").mkdir(parents=True)
        self.md = self.raiz / "notas" / "plan.md"
        self.md.write_text(TEXTO, encoding="utf-8")
        self.ctx = SimpleNamespace(config=SimpleNamespace(raiz=self.raiz, apps=(), repos=(), estado=base / "estado"))
        self.git("init", "-q", "-b", "main")
        self.git("add", "-A")
        self.git("commit", "-qm", "primero")
        self.addCleanup(ediciones_visor._nuestros.clear)
        self.addCleanup(self._soltar)

    def _soltar(self):
        for t in ediciones_visor._tandas.values():
            t.reloj.cancel()
        ediciones_visor._tandas.clear()

    def git(self, *args) -> str:
        return subprocess.run(["git", "-C", str(self.raiz), *args], check=True, capture_output=True, text=True).stdout

    def esperar_commits(self, n: int) -> list[str]:
        """Los títulos de los commits, cuando haya `n` (el del visor corre en otro hilo del proceso)."""
        import time

        for _ in range(200):
            titulos = self.git("log", "--format=%s").splitlines()
            if len(titulos) >= n:
                return titulos
            time.sleep(0.05)
        self.fail(f"no llegó el commit {n}: {titulos}")


class EnElDisco(ConGit):
    def test_solo_cambia_el_fragmento(self):
        inodo = self.md.stat().st_ino
        e = archivos.escribir_fragmento(self.ctx, fragmento("La cifra que importa: tres camas de dos metros.", "La cifra: cuatro camas."))
        esperado = TEXTO.replace("La cifra que importa: tres camas de dos metros.", "La cifra: cuatro camas.")
        self.assertEqual(self.md.read_bytes(), esperado.encode())
        self.assertEqual((e.version, e.movido, self.md.stat().st_ino), (archivos.version_de(esperado.encode()), False, inodo))
        # sin `visor`, ni commit ni aviso (el entregable de una decisión tiene los suyos)
        self.assertEqual((ediciones_visor._tandas, campos.esperando()), ({}, []))

    def test_una_celda(self):
        archivos.escribir_fragmento(self.ctx, fragmento("lunes", "martes", clase="celda"))
        self.assertEqual(self.md.read_text(), TEXTO.replace("lunes", "martes"))

    def test_lo_que_escribe_un_programa_se_rechaza(self):
        for que in ("- [otro](otro.md)", "## Referido por"):
            with self.assertRaises(ErrorDeServicio) as e:
                archivos.escribir_fragmento(self.ctx, fragmento(que, "x"))
            self.assertEqual(e.exception.codigo, 403)
            self.assertIn("lo escribe un programa", str(e.exception))
        self.assertEqual(self.md.read_text(), TEXTO)
        # y el visor lo sabe al abrirlo
        g = documentos.documento(self.ctx, "", "notas/plan.md").generados
        self.assertEqual([(x.desde, x.hasta) for x in g], [(TEXTO[:TEXTO.index("## Ref")].count("\n"), TEXTO.count("\n") + 1)])

    def test_cambio_otra_parte_se_pone_sobre_lo_nuevo(self):
        ahora = TEXTO.replace("Sembrar habas", "Una línea nueva.\n\nSembrar arvejas")
        self.md.write_text(ahora)
        e = archivos.escribir_fragmento(self.ctx, fragmento("La cifra que importa: tres camas de dos metros.", "Cuatro."))
        self.assertTrue(e.movido)
        self.assertEqual(self.md.read_text(), ahora.replace("La cifra que importa: tres camas de dos metros.", "Cuatro."))

    def test_cambio_el_mismo_se_muestran_los_dos_y_se_elige(self):
        ahora = "Arriba 🌵.\n" + TEXTO.replace("tres camas", "cinco camas")
        self.md.write_text(ahora)
        with self.assertRaises(ErrorDeServicio) as e:
            archivos.escribir_fragmento(self.ctx, fragmento("La cifra que importa: tres camas de dos metros.", "Cuatro."))
        d = e.exception.datos
        self.assertEqual((e.exception.codigo, self.md.read_text()), (409, ahora))
        self.assertEqual((d["afuera"], d["actual"]), ("La cifra que importa: cinco camas de dos metros.", ahora))
        self.assertEqual((d["inicio"], d["fin"]), u16(ahora, d["afuera"]))
        # lo mío: contra lo que hay ahora, y otra vez con su versión
        archivos.escribir_fragmento(self.ctx, archivos.Fragmento(ruta="notas/plan.md", base=d["actual"], version=d["version"],
                                                                inicio=d["inicio"], fin=d["fin"], texto="Cuatro."))
        self.assertEqual(self.md.read_text(), ahora.replace(d["afuera"], "Cuatro."))

    def test_lo_que_no_se_puede(self):
        f = fragmento("| uno  | lunes |", "x")
        for cambio, codigo in (({"version": "otra"}, 422), ({"inicio": f.inicio + 2}, 422), ({"ruta": "../x.md"}, 403), ({"ruta": "notas/x.md"}, 409)):
            with self.assertRaises(ErrorDeServicio) as e:
                archivos.escribir_fragmento(self.ctx, f.model_copy(update=cambio))
            self.assertEqual(e.exception.codigo, codigo, cambio)
        self.assertEqual(self.md.read_text(), TEXTO)

    def test_los_comentarios_siguen_anclados(self):
        def comentar(cita):
            i, f = u16(TEXTO, cita)
            comentarios.hacer(self.ctx, comentarios.Pedido(ruta="notas/plan.md", accion="comentar", texto="¿y?", autor="Prueba",
                                                           inicio=i, fin=f, cita=cita), subir="no")
        for cita in ("tres camas", "lunes", "habas"):
            comentar(cita)
        for que, por, clase in (("La cifra que importa: tres camas de dos metros.", "La cifra 🌵 que de verdad importa: tres camas, de dos metros.", "bloque"),
                                ("uno", "la primera de todas", "celda"),
                                ("# Plan 🌱", "# El plan de la huerta de este año", "bloque")):
            ahora = self.md.read_text()
            archivos.escribir_fragmento(self.ctx, fragmento(que, por, base=ahora, clase=clase))
            texto = self.md.read_text()
            hilos = comentarios.ver(self.ctx, "notas/plan.md").hilos
            self.assertEqual({h.cita for h in hilos}, {"tres camas", "lunes", "habas"})
            for h in hilos:
                self.assertEqual((h.inicio, h.fin), u16(texto, h.cita), f"{h.cita}, después de {que}")


class ElCommit(ConGit):
    def test_queda_en_un_commit_de_ese_archivo_solo(self):
        (self.raiz / "notas" / "otro.md").write_text("a medias")
        self.git("add", "-A")
        e = archivos.escribir_fragmento(self.ctx, fragmento("# Plan 🌱", "# Plan"), visor=True)
        self.assertEqual(e.aviso, "")
        self.assertEqual(self.esperar_commits(2)[0], "visor: notas/plan.md: editado por la persona")
        self.assertEqual(self.git("show", "--name-only", "--format=", "HEAD").split(), ["notas/plan.md"])
        # otro guardado seguido, y el del archivo entero: cada uno el suyo
        ahora = self.md.read_text()
        archivos.escribir_fragmento(self.ctx, fragmento("# Plan", "# Plan B", base=ahora), visor=True)
        self.esperar_commits(3)
        d = self.md.read_bytes()
        archivos.escribir_md(self.ctx, "notas/plan.md", "# Entero\n", archivos.version_de(d), visor=True)
        self.assertEqual(self.esperar_commits(4)[0], "visor: notas/plan.md: editado por la persona")
        self.assertEqual(self.git("show", "HEAD:notas/plan.md"), "# Entero\n")
        # son automáticos: los lleva la vuelta que junta y sube
        self.assertTrue(all(x["automatico"] for x in git._registro(self.ctx.config.estado)))

    def test_no_mezcla_lo_de_otro_sin_commitear(self):
        ahora = TEXTO.replace("Sembrar habas", "Sembrar arvejas")
        self.md.write_text(ahora)
        e = archivos.escribir_fragmento(self.ctx, fragmento("# Plan 🌱", "# Plan"), visor=True)
        self.assertIn("no los mezclo", e.aviso)
        self.assertEqual(self.md.read_text(), ahora.replace("# Plan 🌱", "# Plan"))
        self.assertEqual((campos.esperando(), len(self.git("log", "--format=%s").splitlines())), ([], 1))

    def test_sin_git_o_ignorado_se_guarda_y_lo_dice(self):
        (self.raiz / ".gitignore").write_text("privado/\n")
        (self.raiz / "privado").mkdir()
        (self.raiz / "privado" / "x.md").write_text("# X\n")
        e = archivos.escribir_md(self.ctx, "privado/x.md", "# Y\n", archivos.version_de(b"# X\n"), visor=True)
        self.assertIn("git ignora", e.aviso)
        with mock.patch.object(git, "repositorio", return_value=None):
            e = archivos.escribir_md(self.ctx, "privado/x.md", "# Z\n", e.version, visor=True)
        self.assertIn("no está en un repositorio", e.aviso)
        self.assertEqual((self.raiz / "privado" / "x.md").read_text(), "# Z\n")

    def test_telar_commit_anota_el_hilo(self):
        from telar.ordenes import commit

        self.md.write_text("# Otro\n")
        with mock.patch.dict("os.environ", {"TELAR_HILO": "Faro"}), mock.patch("builtins.print"):
            self.assertEqual(commit.main(["-m", "x", "--local", "--", str(self.md)], self.ctx), 0)
        self.assertEqual(git._registro(self.ctx.config.estado)[-1]["hilo"], "Faro")
        self.assertEqual(ediciones_visor._ultimo_que_lo_commiteo(self.ctx.config, self.md), "Faro")


class ElDueno(Unidad):
    def setUp(self):
        super().setUp()
        self.archivo = Path(self.ctx.config.raiz) / FARO / "informe.md"
        self.archivo.parent.mkdir(parents=True, exist_ok=True)
        self.archivo.write_text("uno\ndos\n")
        self.addCleanup(ediciones_visor._tandas.clear)

    def commiteo(self, hilo: str, automatico: bool = False) -> None:
        git.anotar(Path(self.ctx.config.estado), git.Resultado(repo=str(self.archivo.parent), rutas=["informe.md"], commit="abc1234", estado="commiteado"),
                   "x", hilo=hilo, automatico=automatico)

    def dueno(self) -> str:
        return ediciones_visor.dueno(self.ctx, self.archivo)[0]

    def test_sin_dueno_claro_nadie(self):
        self.assertEqual(self.dueno(), "")

    def test_el_del_proyecto_y_antes_el_que_lo_commiteo(self):
        self.hilo("Faro", vivo=True)
        self.assertEqual(self.dueno(), "hilo:Faro")
        self.hilo("Informe", vivo=True, ruta="obras")
        self.commiteo("Informe")
        self.commiteo("Programa", automatico=True)
        self.assertEqual(self.dueno(), "hilo:Informe")
        # uno efímero hizo su encargo y se va; uno archivado ya se fue
        efimeros.anotar(self.est, "Informe")
        self.assertEqual(self.dueno(), "hilo:Faro")
        efimeros.olvidar(self.est, "Informe")
        self.est.archivar("Informe")
        self.assertEqual(self.dueno(), "hilo:Faro")

    def test_el_agente_de_la_carpeta(self):
        self.hilo("Faro", vivo=True)
        agente = agentes.Agente(clave="farero", nombre="Farero", carpeta=self.archivo.parent)
        with mock.patch("telar.agentes.descubrir", return_value=[agente]):
            self.assertEqual(self.dueno(), "Farero")

    def test_el_aviso_lleva_el_diff_de_la_persona_y_junta_lo_seguido(self):
        self.hilo("Faro", vivo=True)
        with mock.patch.object(bus, "hay_bus", return_value=True), mock.patch.object(mensajes, "enviar") as enviar:
            for a, b in ((b"uno\ndos\n", b"uno\nDOS\n"), (b"uno\nDOS\n", b"uno\nDOS!\n"),
                         (b"uno y algo de un agente\nDOS!\n", b"UNO y algo de un agente\nDOS!\n")):
                ediciones_visor._juntar(self.ctx, self.archivo, a, b)
            enviar.assert_not_called()
            ediciones_visor.avisar_ya()
            enviar.assert_called_once()
            (_, para, texto), con = enviar.call_args
            self.assertEqual((para, con), ("hilo:Faro", {"de": "telar", "modo": "aviso"}))
            self.assertIn(f"{FARO}/informe.md", texto)
            self.assertIn("no la deshagas", texto)
            self.assertIn("-dos\n+DOS!\n", texto)
            self.assertNotIn("+uno y algo", texto)
            self.assertNotIn("DOS\n", texto.replace("DOS!", ""))
            # si todo vuelve a como estaba, nada
            enviar.reset_mock()
            ediciones_visor._juntar(self.ctx, self.archivo, b"a", b"b")
            ediciones_visor._juntar(self.ctx, self.archivo, b"b", b"a")
            ediciones_visor.avisar_ya()
            enviar.assert_not_called()

    def test_un_bus_que_falla_no_tumba_nada(self):
        self.hilo("Faro", vivo=True)
        with mock.patch.object(bus, "hay_bus", return_value=True), \
                mock.patch.object(mensajes, "enviar", side_effect=ErrorDeServicio("sin bus", 502)):
            ediciones_visor._juntar(self.ctx, self.archivo, b"a", b"b")
            ediciones_visor.avisar_ya()


class EnOtraMaquina(ConGit):
    def test_va_por_el_bus_y_el_conflicto_vuelve_entero(self):
        self.md.write_text(TEXTO.replace("tres camas", "cinco camas"))
        f = fragmento("La cifra que importa: tres camas de dos metros.", "Cuatro.", ruta="servidor:notas/plan.md")
        pedidos = []

        def pedir(config, maquina, verbo, pedido, espera=0):
            pedidos.append((maquina, verbo, pedido["ruta"], pedido["visor"]))
            return archivos.escribir_para_otra(self.ctx, pedido, fragmento=True)

        with mock.patch.object(bus, "hay_bus", return_value=True), mock.patch.object(bus, "maquina", return_value="laptop"), \
                mock.patch.object(bus, "pedir", side_effect=pedir):
            with self.assertRaises(ErrorDeServicio) as e:
                archivos.escribir_fragmento_en(self.ctx, f, visor=True)
            self.assertEqual((e.exception.codigo, e.exception.datos["afuera"]), (409, "La cifra que importa: cinco camas de dos metros."))
            self.md.write_text(TEXTO)
            r = archivos.escribir_fragmento_en(self.ctx, f, visor=True)
        self.assertEqual((r.maquina, self.md.read_text()), ("servidor", TEXTO.replace("La cifra que importa: tres camas de dos metros.", "Cuatro.")))
        self.assertEqual(pedidos, [("servidor", "archivo-fragmento", "notas/plan.md", True)] * 2)
        self.esperar_commits(2)

    def test_un_nodo_de_antes(self):
        with mock.patch.object(bus, "hay_bus", return_value=True), mock.patch.object(bus, "maquina", return_value="laptop"), \
                mock.patch.object(bus, "pedir", return_value={"ok": False, "sin_servicio": True, "error": "no atiende"}), \
                self.assertRaises(ErrorDeServicio) as e:
            archivos.escribir_fragmento_en(self.ctx, fragmento("# Plan 🌱", "x", ruta="servidor:notas/plan.md"))
        self.assertIn("telar de antes", str(e.exception))
        # y al leerlo, no dice cuáles son los generados: no se ofrece
        alla = documentos.documento(self.ctx, "", "notas/plan.md").model_dump(exclude={"generados"})
        with mock.patch.object(bus, "hay_bus", return_value=True), mock.patch.object(bus, "maquina", return_value="laptop"), \
                mock.patch.object(bus, "pedir", return_value={"ok": True, "documento": alla}):
            self.assertIsNone(documentos.documento(self.ctx, "", "servidor:notas/plan.md").generados)

    def test_un_pedido_mal_hecho(self):
        r = archivos.escribir_para_otra(self.ctx, {"ruta": "notas/plan.md"}, fragmento=True)
        self.assertEqual((r["ok"], r["codigo"]), (False, 422))


@unittest.skipIf(api is None, "sin fastapi")
class LaApi(ConGit):
    def test_put_fragmento(self):
        api.app.dependency_overrides[api.contexto] = lambda: self.ctx
        self.addCleanup(api.app.dependency_overrides.clear)
        c = TestClient(api.app)
        f = fragmento("# Plan 🌱", "# Plan")
        r = c.put("/archivos/md/fragmento", json=f.model_dump())
        self.assertEqual((r.status_code, r.json()["movido"]), (200, False), r.text)
        self.esperar_commits(2)
        # el mismo pedido otra vez: ese fragmento ya cambió
        r = c.put("/archivos/md/fragmento", json=f.model_dump())
        self.assertEqual((r.status_code, r.json()["afuera"]), (409, "# Plan"))
        # el editor de la fuente entera también commitea
        d = c.get("/hilos/documento", params={"archivo": "notas/plan.md"}).json()
        self.assertEqual(len(d["generados"]), 1)
        self.assertEqual(c.put("/archivos/md", json={"ruta": "notas/plan.md", "texto": "# Otro\n", "version": d["version"]}).status_code, 200)
        self.esperar_commits(3)


if __name__ == "__main__":
    unittest.main()
