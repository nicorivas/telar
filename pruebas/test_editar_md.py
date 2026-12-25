"""Editar un .md desde el visor de la página (telar.servicios.archivos, `escribir_md`; `PUT /archivos/md`): solo un .md
que ya existe bajo la raíz, en su lugar (el mismo inodo), sin pisar un cambio de afuera (la versión que se abrió), y en
otra máquina por el bus. Y lo que el visor sabe al leerlo (telar.servicios.documentos: `version`, `solo_lectura`)."""

from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar.servicios import ErrorDeServicio, archivos, documentos

try:
    from fastapi.testclient import TestClient

    from telar import api
except ImportError:  # sin el extra «serve»
    api = None

TEXTO = "# Plan\n\nUna línea con *énfasis* y ñandú.\n"


class EscribirUnMd(Prueba):
    def setUp(self):
        super().setUp()
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        base = Path(d.name).resolve()
        self.raiz = base / "vida"
        (self.raiz / "notas").mkdir(parents=True)
        self.md = self.raiz / "notas" / "plan.md"
        self.md.write_text(TEXTO, encoding="utf-8")
        (self.raiz / "notas" / "datos.txt").write_text("no")
        self.afuera = base / "afuera.md"
        self.afuera.write_text("de afuera")
        self.wt = base / "worktrees" / "faro-base"
        self.wt.mkdir(parents=True)
        (self.wt / "LEEME.md").write_text("# Faro\n")
        self.ctx = SimpleNamespace(config=SimpleNamespace(raiz=self.raiz, apps=(), estado=base / "estado"))

    def version(self, p: Path | None = None) -> str:
        return archivos.version_de((p or self.md).read_bytes())

    def error(self, *args) -> ErrorDeServicio:
        with self.assertRaises(ErrorDeServicio) as e:
            archivos.escribir_md(self.ctx, *args)
        return e.exception

    def test_escribe_en_su_lugar_y_da_la_version_nueva(self):
        inodo, antes = self.md.stat().st_ino, self.version()
        nuevo = TEXTO + "\nOtra línea.\n"
        for ruta in ("notas/plan.md", str(self.md)):
            e = archivos.escribir_md(self.ctx, ruta, nuevo, self.version())
            self.assertEqual(self.md.read_text(encoding="utf-8"), nuevo)
            self.assertEqual(e.version, self.version())
        self.assertNotEqual(e.version, antes)
        self.assertEqual((e.ruta, e.bytes), (str(self.md), len(nuevo.encode("utf-8"))))
        # el mismo archivo: quien lo vigila no ve uno nuevo en su nombre
        self.assertEqual(self.md.stat().st_ino, inodo)
        # más corto: no queda la cola del de antes
        archivos.escribir_md(self.ctx, "notas/plan.md", "corto\n", self.version())
        self.assertEqual(self.md.read_bytes(), b"corto\n")

    def test_si_cambio_en_el_disco_no_lo_pisa(self):
        abierta = self.version()
        self.md.write_text(TEXTO + "lo que escribió un agente\n", encoding="utf-8")
        e = self.error("notas/plan.md", "lo mío\n", abierta)
        self.assertEqual(e.codigo, 409)
        self.assertIn("cambió en el disco", str(e))
        self.assertEqual(self.md.read_text(encoding="utf-8"), TEXTO + "lo que escribió un agente\n")
        # sin versión, tampoco: no se sabe qué se abrió
        self.assertEqual(self.error("notas/plan.md", "lo mío\n", "").codigo, 422)
        # uno que se borró desde que se abrió
        self.md.unlink()
        self.assertEqual(self.error("notas/plan.md", "lo mío\n", abierta).codigo, 409)
        self.assertFalse(self.md.exists())

    def test_nada_fuera_de_la_raiz(self):
        os.symlink(self.afuera, self.raiz / "notas" / "atajo.md")
        # la carpeta de un hilo fuera de la raíz se lee, pero no se escribe
        from telar import estado as mod_estado

        mod_estado.abrir(self.ctx.config).anotar_rama("Base", {"rama": "base", "base": "main", "ruta": str(self.wt)})
        self.assertIsNotNone(archivos.base_de(self.ctx, self.wt / "LEEME.md"))
        for ruta, p in ((str(self.afuera), self.afuera), ("../afuera.md", self.afuera), ("notas/../../afuera.md", self.afuera),
                        ("notas/atajo.md", self.afuera), (str(self.wt / "LEEME.md"), self.wt / "LEEME.md")):
            antes = p.read_bytes()
            e = self.error(ruta, "pisado", self.version(p))
            self.assertEqual(e.codigo, 403, ruta)
            self.assertIn("fuera de la raíz", str(e))
            self.assertEqual(p.read_bytes(), antes, ruta)

    def test_solo_un_md(self):
        p = self.raiz / "notas" / "datos.txt"
        self.assertEqual(self.error("notas/datos.txt", "x", self.version(p)).codigo, 403)
        self.assertEqual(p.read_text(), "no")
        # uno nuevo no se crea: se edita lo que hay
        self.assertEqual(self.error("notas/nuevo.md", "x", "abc").codigo, 409)
        self.assertFalse((self.raiz / "notas" / "nuevo.md").exists())

    def test_el_visor_sabe_su_version_y_si_se_guarda(self):
        d = documentos.documento(self.ctx, "", "notas/plan.md")
        self.assertEqual((d.markdown, d.version, d.solo_lectura), (TEXTO, self.version(), ""))
        # lo que no es un .md no trae versión
        self.assertEqual(documentos.documento(self.ctx, "", "notas/datos.txt").version, "")
        # uno que no es UTF-8: se muestra, no se guarda
        (self.raiz / "notas" / "latin.md").write_bytes("año".encode("latin-1"))
        self.assertIn("UTF-8", documentos.documento(self.ctx, "", "notas/latin.md").solo_lectura)
        # el de un worktree fuera de la raíz: se lee, y el visor dice por qué no se guarda
        from telar import estado as mod_estado

        mod_estado.abrir(self.ctx.config).anotar_rama("Base", {"rama": "base", "base": "main", "ruta": str(self.wt)})
        w = documentos.documento(self.ctx, "", str(self.wt / "LEEME.md"))
        self.assertEqual(w.markdown, "# Faro\n")
        self.assertIn("fuera de la raíz", w.solo_lectura)


class EnOtraMaquina(Prueba):
    def setUp(self):
        super().setUp()
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.raiz = Path(d.name).resolve()
        (self.raiz / "x.md").write_text("allá\n")
        self.ctx = SimpleNamespace(config=SimpleNamespace(raiz=self.raiz, apps=()))

    def _con(self, respuesta):
        from telar import bus

        return (mock.patch.object(bus, "hay_bus", return_value=True), mock.patch.object(bus, "maquina", return_value="laptop"),
                mock.patch.object(bus, "pedir", return_value=respuesta))

    def test_se_guarda_por_el_bus(self):
        hay, aqui, pedir = self._con({"ok": True, "escrito": {"ruta": "/home/n/vida/docs/x.md", "bytes": 5, "version": "v2"}})
        with hay, aqui, pedir as p:
            e = archivos.escribir_md_en(self.ctx, "servidor:docs/x.md", "nuevo", "v1")
        self.assertEqual(p.call_args.args[1:4], ("servidor", "archivo-escribir", {"ruta": "docs/x.md", "texto": "nuevo", "version": "v1"}))
        self.assertEqual((e.maquina, e.version), ("servidor", "v2"))

    def test_lo_que_dice_alla_vuelve_con_su_codigo(self):
        hay, aqui, pedir = self._con({"ok": False, "error": "docs/x.md cambió en el disco", "codigo": 409})
        with hay, aqui, pedir, self.assertRaises(ErrorDeServicio) as e:
            archivos.escribir_md_en(self.ctx, "servidor:docs/x.md", "nuevo", "v1")
        self.assertEqual(e.exception.codigo, 409)
        hay, aqui, pedir = self._con({"ok": False, "sin_servicio": True, "error": "servidor no atiende «archivo-escribir»"})
        with hay, aqui, pedir, self.assertRaises(ErrorDeServicio) as e:
            archivos.escribir_md_en(self.ctx, "servidor:docs/x.md", "nuevo", "v1")
        self.assertIn("telar de antes", str(e.exception))

    def test_lo_que_responde_el_nodo(self):
        v = archivos.version_de(b"all\xc3\xa1\n")
        r = archivos.escribir_para_otra(self.ctx, {"ruta": "x.md", "texto": "otra\n", "version": v})
        self.assertTrue(r["ok"], r)
        self.assertEqual((self.raiz / "x.md").read_text(), "otra\n")
        r = archivos.escribir_para_otra(self.ctx, {"ruta": "x.md", "texto": "pisado\n", "version": v})
        self.assertEqual((r["ok"], r["codigo"]), (False, 409))
        self.assertEqual((self.raiz / "x.md").read_text(), "otra\n")
        self.assertEqual(archivos.escribir_para_otra(self.ctx, {"ruta": "/etc/hosts.md", "texto": "", "version": v})["codigo"], 403)

    def test_un_nodo_de_antes_queda_de_solo_lectura(self):
        hay, aqui, pedir = self._con({"ok": True, "archivo": {"ruta": "/home/n/vida/x.md", "texto": "lejos", "mtime": 1.0}})
        with hay, aqui, pedir:
            d = documentos.documento(self.ctx, "", "servidor:x.md")
        self.assertEqual((d.markdown, d.version), ("lejos", ""))
        self.assertIn("telar de antes", d.solo_lectura)
        # uno que arma el documento pero no sabe de versiones
        alla = documentos.Documento(hilo="", titulo="x.md", archivo="x.md", markdown="lejos")
        hay, aqui, pedir = self._con({"ok": True, "documento": alla.model_dump(exclude={"version", "solo_lectura"})})
        with hay, aqui, pedir:
            self.assertIn("telar de antes", documentos.documento(self.ctx, "", "servidor:x.md").solo_lectura)
        # uno de ahora: su versión y lo que dice allá
        alla = alla.model_copy(update={"version": "v1", "solo_lectura": ""})
        hay, aqui, pedir = self._con({"ok": True, "documento": alla.model_dump()})
        with hay, aqui, pedir:
            d = documentos.documento(self.ctx, "", "servidor:x.md")
        self.assertEqual((d.version, d.solo_lectura), ("v1", ""))


@unittest.skipIf(api is None, "sin fastapi")
class LaApi(Prueba):
    def test_put_archivos_md(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp).resolve()
            (raiz / "plan.md").write_text(TEXTO, encoding="utf-8")
            api.app.dependency_overrides[api.contexto] = lambda: SimpleNamespace(config=SimpleNamespace(raiz=raiz, apps=()))
            self.addCleanup(api.app.dependency_overrides.clear)
            c = TestClient(api.app)
            d = c.get("/hilos/documento", params={"archivo": "plan.md"}).json()
            self.assertEqual(d["solo_lectura"], "")
            r = c.put("/archivos/md", json={"ruta": "plan.md", "texto": "# Otro\n", "version": d["version"]})
            self.assertEqual(r.status_code, 200, r.text)
            self.assertEqual((raiz / "plan.md").read_text(), "# Otro\n")
            # con la versión de antes: ya cambió
            r = c.put("/archivos/md", json={"ruta": "plan.md", "texto": "# Pisado\n", "version": d["version"]})
            self.assertEqual(r.status_code, 409)
            self.assertIn("cambió en el disco", r.json()["detail"])
            self.assertEqual((raiz / "plan.md").read_text(), "# Otro\n")
            self.assertEqual(c.put("/archivos/md", json={"ruta": "../x.md", "texto": "", "version": "v"}).status_code, 403)


if __name__ == "__main__":
    unittest.main()
