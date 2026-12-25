"""El entregable de una decisión, corregido donde se decide (telar.decisiones.entregable y acciones.editar): que lo guarde
solo la persona, sobre la versión que abrió y sin pisar nada; que la decisión apunte a lo de ahora aunque su dirección
cambie, y lo diga su historia; que al contestar quede la versión que ella tenía a la vista, y que con otra no se conteste.
Con un archivo y con un módulo de juguete cuyo borrador cambia de id al editarlo, como un correo. Nada sale."""

from __future__ import annotations

import dataclasses
import json
import os
import stat
import subprocess
from pathlib import Path
from unittest import mock

from test_decisiones import Casa  # noqa: E402  (pone src/ en el camino)

from telar import modulos, objetos
from telar.decisiones import acciones, entregable, vista
from telar.decisiones import archivo as A
from telar.servicios import ErrorDeServicio
from telar.servicios import archivos
from telar.servicios import decisiones as servicio
from telar.servicios import modulos as servicio_modulos

PROGRAMA = r"""#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
aqui = Path(os.environ["TELAR_MODULO"])
p = json.load(sys.stdin)
f = aqui / "carta.json"
c = json.loads(f.read_text())
def no(codigo, error):
    print(json.dumps({"error": error, "codigo": codigo})); sys.exit(1)
if c["id"] != p["id"]:
    no(404 if sys.argv[1] == "ver" else 409, "esa carta ya no está")
if sys.argv[1] == "ver":
    campos = [{"clave": k, "nombre": k, "valor": c[k], "largo": k == "cuerpo"} for k in ("para", "asunto", "cuerpo")]
    print(json.dumps({"titulo": c["asunto"], "version": c["id"], "entregable": {"campos": campos, "url": "https://ejemplo.invalid/c",
                      **({"solo_lectura": "trae un adjunto"} if c.get("adjunto") else {})}}))
else:
    (aqui / "por.log").write_text(p.get("por", ""))
    if p["version"] != c["id"]:
        no(409, "la carta cambió")
    c.update(p["campos"], id="c%d" % (int(c["id"][1:]) + 1))
    f.write_text(json.dumps(c))
    print(json.dumps({"id": c["id"], "version": c["id"]}))
"""
MANIFIESTO = """nombre = "cartas"
[ordenes.ver]
comando = ["bin/m", "ver"]
consulta = true
[ordenes.editar]
comando = ["bin/m", "editar"]
consulta = true
[objetos.carta]
ver = "ver"
editar = "editar"
"""


class ConCarta(Casa):
    def setUp(self):
        super().setUp()
        self.carpeta = self.raiz.parent / "cartas"
        (self.carpeta / "bin").mkdir(parents=True)
        b = self.carpeta / "bin" / "m"
        b.write_text(PROGRAMA)
        b.chmod(b.stat().st_mode | stat.S_IEXEC)
        (self.carpeta / "modulo.toml").write_text(MANIFIESTO)
        self.carta(id="c1", para="ana@ejemplo.invalid", asunto="Hola", cuerpo="Uno.\nDos.")
        self.ctx.config = dataclasses.replace(self.ctx.config, modulos=(modulos.leer("cartas", self.carpeta),))

    def carta(self, **c):
        ruta = self.carpeta / "carta.json"
        ruta.write_text(json.dumps({**(json.loads(ruta.read_text()) if ruta.exists() else {}), **c}))

    def con(self, *material) -> vista.Leida:
        return self.nueva(material=list(material), opciones=["enviar*!: Enviarla | sale", "no: No | no sale"])

    def editar(self, x, material, campos, v="", *, por="persona", version=None):
        return objetos.hacer(self.ctx, x.direccion, "editar", {"material": material, "campos": campos, "version_material": v},
                             x.p.version if version is None else version, por=por).resultado


class DeUnModulo(ConCarta):
    def test_se_ve_con_sus_campos_y_su_version(self):
        x = self.con("carta:c1 · la carta")
        e = servicio.material(self.ctx, x.direccion, "carta:c1")
        self.assertEqual(([(c.clave, c.valor, c.largo) for c in e.campos], e.version, e.solo_lectura, e.url),
                         ([("para", "ana@ejemplo.invalid", False), ("asunto", "Hola", False), ("cuerpo", "Uno.\nDos.", True)], "c1", "",
                          "https://ejemplo.invalid/c"))

    def test_editarlo_deja_la_decision_apuntando_al_de_ahora(self):
        x = self.con("carta:c1 · la carta")
        r = self.editar(x, "carta:c1", {"asunto": "Buenas"}, "c1")
        self.assertEqual((r["material"], r["antes"]), ({"direccion": "carta:c2", "version": "c2"}, "carta:c1"))
        y = self.leer(x)
        self.assertEqual(y.p.version, r["version"])
        self.assertEqual(y.p.material, [{"direccion": "carta:c2", "texto": "la carta"}])
        self.assertRegex(y.p.historia[-1], r"\[editada\] ana, a mano: asunto de carta:c2 \(antes, carta:c1\)$")
        self.assertEqual(y.p.estado, "abierta")
        self.assertEqual((self.carpeta / "por.log").read_text(), "persona")
        self.assertEqual(self.enviados, [], "corregir no despierta a nadie")
        # otra vez, sobre lo de ahora
        self.editar(y, "carta:c2", {"cuerpo": "Tres."}, "c2")
        self.assertEqual(vista.editados(self.leer(x).p), ["carta:c3"])

    def test_un_agente_no_la_corrige_ni_por_la_consulta(self):
        x = self.con("carta:c1")
        self.codigo(403, self.editar, x, "carta:c1", {"asunto": "x"}, "c1", por="hilo:Faro")
        with self.hilo():
            self.codigo(403, objetos.hacer, self.ctx, x.direccion, "editar",
                        {"material": "carta:c1", "campos": {"asunto": "x"}, "version_material": "c1", "por": "persona"})
        self.codigo(400, servicio_modulos.consultar, self.ctx, "cartas", "editar", {"id": "c1", "por": "persona", "version": "c1", "campos": {}})
        self.assertEqual(self.leer(x).p.version, x.p.version)

    def test_si_cambio_no_pisa_nada(self):
        x = self.con("carta:c1")
        self.carta(id="c7", cuerpo="otra cosa")
        self.codigo(409, self.editar, x, "carta:c1", {"asunto": "x"}, "c1")
        self.assertEqual(json.loads((self.carpeta / "carta.json").read_text())["asunto"], "Hola")
        self.assertEqual(self.leer(x).p.version, x.p.version)
        self.codigo(409, self.editar, x, "carta:c1", {"asunto": "x"}, "c1", version="otra")

    def test_solo_su_material_y_solo_mientras_espera(self):
        x = self.con("carta:c1", "docs/borrador.md")
        self.codigo(404, self.editar, x, "archivo:tareas/x.md", {"texto": "x"}, "v")
        self.codigo(404, servicio.material, self.ctx, x.direccion, "archivo:README.md")
        self.codigo(422, self.editar, x, "carta:c1", {"asunto": "x"}, "")
        self.codigo(422, self.editar, x, "carta:c1", "asunto", "c1")
        acciones.contestar(self.ctx, x, "no")
        self.codigo(409, self.editar, self.leer(x), "carta:c1", {"asunto": "x"}, "c1")

    def test_lo_que_no_se_puede_editar_se_lee(self):
        self.carta(adjunto=True)
        e = servicio.material(self.ctx, self.con("carta:c1").direccion, "carta:c1")
        self.assertEqual((len(e.campos), e.solo_lectura), (3, "trae un adjunto"))
        (self.carpeta / "modulo.toml").write_text(MANIFIESTO.replace('editar = "editar"\n', ""))
        self.carta(adjunto=False)
        self.ctx.config = dataclasses.replace(self.ctx.config, modulos=(modulos.leer("cartas", self.carpeta),))
        self.assertIn("no dice cómo", objetos.entregable(self.ctx, "carta:c1").solo_lectura)

    def test_un_tipo_que_aqui_no_hay(self):
        x = self.con("telegrama:9 · el telegrama")
        e = servicio.material(self.ctx, x.direccion, "telegrama:9")
        self.assertEqual(e.campos, [])
        self.assertIn("telegrama", e.nota)
        self.assertEqual(servicio.material(self.ctx, self.con("https://ejemplo.invalid/x").direccion, "https://ejemplo.invalid/x").campos, [])

    def test_si_la_decision_cambia_en_ese_instante_apunta_al_de_ahora_y_no_se_da_por_vista(self):
        x = self.con("carta:c1")
        de_verdad = objetos.editar

        def con_otro_encima(*a, **k):
            r = de_verdad(*a, **k)
            x.p.ruta.write_text(A.con_historia(x.p.ruta.read_text(), "2026-11-17 10:00 [nota] otro"))
            return r

        with mock.patch.object(objetos, "editar", side_effect=con_otro_encima):
            self.codigo(409, self.editar, x, "carta:c1", {"asunto": "x"}, "c1")
        self.assertEqual([m["direccion"] for m in self.leer(x).p.material], ["carta:c2"])

    def test_el_manifiesto(self):
        for malo, dice in (('editar = "nada"', "tiene que ser una"), ('editar = "editar"\nacciones = ["editar"]', "de la persona")):
            (self.carpeta / "modulo.toml").write_text(MANIFIESTO.replace('editar = "editar"', malo))
            with self.assertRaisesRegex(modulos.ErrorDeModulo, dice):
                modulos.leer("cartas", self.carpeta)


class AlContestar(ConCarta):
    def contesta(self, x, vistos, opcion="enviar", **k):
        return objetos.contestar(self.ctx, x.direccion, opcion, "", x.p.version, {"vistos": vistos}, por="persona", **k)

    def test_queda_lo_que_tenia_a_la_vista(self):
        x = self.con("carta:c1", "docs/borrador.md")
        self.editar(x, "carta:c1", {"asunto": "Buenas"}, "c1")
        x = self.leer(x)
        v = objetos.entregable(self.ctx, "archivo:docs/borrador.md").version
        self.contesta(x, {"carta:c2": "c2", "archivo:docs/borrador.md": v})
        o = objetos.ver(self.ctx, x.direccion)
        self.assertEqual((o.estado, o.campos["vistas"]), ("respondida", f"carta:c2=c2, archivo:docs/borrador.md={v}"))
        # la respuesta sigue siendo solo la elegida: quien la lee para enviar no ve nada escrito de más
        self.assertIn("### Respuesta\n\nElegida: Enviarla (`enviar`).\n\n### Material\n\n- carta:c2\n", o.resumen)
        (_, texto, modo), = self.enviados
        self.assertEqual(modo, "pedido")
        self.assertIn("corrigió a mano el material (carta:c2)", texto)
        self.assertIn("a la vista al contestar: carta:c2, archivo:docs/borrador.md", texto)

    def test_con_otra_version_no_se_contesta(self):
        x = self.con("carta:c1", "docs/borrador.md")
        self.codigo(409, self.contesta, x, {"carta:c1": "c0"})
        v = objetos.entregable(self.ctx, "archivo:docs/borrador.md").version
        (self.raiz / "docs" / "borrador.md").write_text("otra cosa\n")
        self.codigo(409, self.contesta, x, {"archivo:docs/borrador.md": v})
        self.carta(id="c5")
        self.codigo(409, self.contesta, x, {"carta:c1": "c1"})
        self.codigo(422, self.contesta, x, {"carta:c9": "c9"})
        self.assertEqual((self.leer(x).p.estado, self.enviados), ("abierta", []))

    def test_si_no_se_pudo_mirar_se_contesta_y_se_dice(self):
        x = self.con("carta:c1")
        with mock.patch.object(objetos, "entregable", side_effect=ErrorDeServicio("sin red", 502)):
            self.contesta(x, {"carta:c1": "c1"})
        y = self.leer(x)
        self.assertEqual(y.p.campos["vistas"], "carta:c1=c1")
        self.assertTrue(any("[sin comprobar]" in h for h in y.p.historia))

    def test_sin_vistos_como_siempre(self):
        x = self.con("carta:c1")
        acciones.contestar(self.ctx, x, "no")
        self.assertNotIn("vistas", self.leer(x).p.campos)

    def test_por_la_api(self):
        try:
            from fastapi.testclient import TestClient

            from telar import api
        except ImportError:
            self.skipTest("sin el extra «serve»")
        api.app.dependency_overrides[api.contexto] = lambda: self.ctx
        self.addCleanup(api.app.dependency_overrides.clear)
        cliente = TestClient(api.app)
        x = self.con("carta:c1")
        m = cliente.get("/decisiones/material", params={"decision": x.direccion, "material": "carta:c1"}).json()
        r = cliente.post(f"/objetos/{x.direccion}/acciones/editar", json={"version": x.p.version, "params": {
            "material": "carta:c1", "campos": {"cuerpo": "Hola"}, "version_material": m["version"], "por": "hilo:Faro"}})
        self.assertEqual(r.status_code, 200, r.text)
        hecho = r.json()["resultado"]
        r = cliente.post(f"/objetos/{x.direccion}/contestar", json={"opcion": "enviar", "version": hecho["version"], "vistos": {"carta:c2": "c2"}})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(self.leer(x).p.campos["vistas"], "carta:c2=c2")


class DeUnArchivo(ConCarta):
    B = "archivo:docs/borrador.md"

    def test_se_edita_donde_vive(self):
        x = self.con("docs/borrador.md · la propuesta")
        e = servicio.material(self.ctx, x.direccion, self.B)
        self.assertEqual([(c.clave, c.valor, c.largo) for c in e.campos], [("texto", "# El borrador\n", True)])
        r = self.editar(x, self.B, {"texto": "# Otro\n"}, e.version)
        self.assertEqual((self.raiz / "docs" / "borrador.md").read_text(), "# Otro\n")
        self.assertEqual(r["material"], {"direccion": self.B, "version": archivos.version_de(b"# Otro\n")})
        self.assertIn("no está en un repositorio", r["nota"])
        self.assertRegex(self.leer(x).p.historia[-1], r"a mano: texto de archivo:docs/borrador\.md$")
        self.codigo(409, self.editar, self.leer(x), self.B, {"texto": "encima"}, e.version)

    def test_conserva_los_fines_de_linea(self):
        p = self.raiz / "docs" / "nota.txt"
        p.write_bytes(b"uno\r\ndos\r\n")
        x = self.con("docs/nota.txt")
        e = objetos.entregable(self.ctx, "archivo:docs/nota.txt")
        self.assertEqual(e.campos[0].valor, "uno\ndos\n")
        self.editar(x, "archivo:docs/nota.txt", {"texto": "uno\ntres\n"}, e.version)
        self.assertEqual(p.read_bytes(), b"uno\r\ntres\r\n")

    def test_lo_que_no(self):
        (self.raiz / "docs" / "largo.md").write_text("x" * (entregable.TOPE_ARCHIVO + 1))
        (self.raiz / "docs" / "raro.txt").write_bytes(b"ma\xf1ana")
        fuera = self.raiz.parent / "fuera.md"
        fuera.write_text("x")
        (self.raiz / "docs" / "atajo.md").symlink_to(fuera)
        (self.raiz / "docs" / "p.html").write_text("<p>")
        self.assertEqual(objetos.entregable(self.ctx, "archivo:docs/largo.md").campos, [])
        self.assertIn("UTF-8", objetos.entregable(self.ctx, "archivo:docs/raro.txt").solo_lectura)
        self.assertIn("fuera", objetos.entregable(self.ctx, f"archivo:{fuera}").solo_lectura)
        self.assertIn("fuera", objetos.entregable(self.ctx, "archivo:docs/atajo.md").solo_lectura)
        self.assertIsNone(objetos.entregable(self.ctx, "archivo:docs/p.html"))
        x = self.con("docs/atajo.md", "docs/p.html")
        v = archivos.version_de(b"x")
        self.codigo(403, self.editar, x, x.p.material[0]["direccion"], {"texto": "y"}, v)
        self.codigo(403, self.editar, x, "archivo:docs/p.html", {"texto": "y"}, v)
        self.assertEqual(fuera.read_text(), "x")
        self.codigo(403, objetos.editar, self.ctx, self.B, {"texto": "y"}, v, por="hilo:Faro")

    def test_se_sube_si_esta_en_git(self):
        def g(*a):
            subprocess.run(["git", "-C", str(self.raiz), *a], check=True, capture_output=True, env={**os.environ, "GIT_CONFIG_GLOBAL": "/dev/null"})
        g("init", "-q")
        (self.raiz / ".gitignore").write_text("docs/suelto.md\n")
        (self.raiz / "docs" / "suelto.md").write_text("a")
        x = self.con("docs/borrador.md", "docs/suelto.md")
        acciones.subir.reset_mock()
        self.editar(x, self.B, {"texto": "b"}, objetos.entregable(self.ctx, self.B).version)
        self.assertEqual([[Path(p).name for p in c.args[1]] for c in acciones.subir.call_args_list], [["borrador.md"], [x.p.ruta.name]])
        self.assertIs(acciones.subir.call_args_list[0].kwargs["local"], False)
        r = self.editar(self.leer(x), "archivo:docs/suelto.md", {"texto": "b"}, objetos.entregable(self.ctx, "archivo:docs/suelto.md").version)
        self.assertIn("lo ignora", r["nota"])


if __name__ == "__main__":
    import unittest

    unittest.main()
