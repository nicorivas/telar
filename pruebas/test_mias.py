"""«Mías» (docs/contratos.md, «Cuáles son de la persona»): solo la que tiene un impedimento que le toca y la que espera una
decisión suya abierta; en la carpeta única y en las de un repositorio, en la lista, al abrirla y en la fila del día."""

from __future__ import annotations

import contextlib

import io
import json
import sys
from datetime import date, timedelta
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_tareas_de_carpeta import Dos  # noqa: E402

from comun import Prueba  # noqa: E402
from telar import mias, modulos, objetos  # noqa: E402
from telar.ordenes import _comun, pendientes  # noqa: E402
from telar.servicios import ErrorDeServicio  # noqa: E402
from telar.servicios import tipos as st  # noqa: E402

AYER = (date.today() - timedelta(days=1)).isoformat()


def decision(responde: str = "", estado: str = "abierta", vence: str = "") -> str:
    return (f"---\nde: hilo:Faro\nasunto: ¿Cuál?\nestado: {estado}\n" + (f"responde: {responde}\n" if responde else "")
            + (f"vence: {vence}\n" if vence else "") + "recomendada: a\n---\n## Resumen\nx\n\n## Por qué\ny\n\n## Opciones\n"
            "- [ ] Una <!-- id: a -->\n- [ ] Otra <!-- id: b -->\n\n## Historia\n- 2026-12-01 09:30 [creada] hilo:Faro\n")


#: (cómo es la tarea, si es de la persona, «ana», en la carpeta única, si lo es en un repositorio)
CASOS = {
    "sin dueño": ("", False, False),
    "a su nombre, sin impedimento": ("dueno: Ana Pérez\n", False, False),
    "de un agente": ("dueno: Faro\nquien_la_tiene: agente\n", False, False),
    "de otra persona del equipo": ("dueno: Leo Ruiz\nquien_la_tiene: persona\n", False, False),
    "de otra persona, con impedimento": ("dueno: Leo Ruiz\nimpedimento: firma · la notaría\nquien_la_tiene: persona\n", False, False),
    "suya, con impedimento": ("dueno: Ana Pérez\nimpedimento: firma · la notaría\nquien_la_tiene: persona\n", True, True),
    "suya, con impedimento, de antes (sin quien_la_tiene)": ("dueno: ana\nimpedimento: firma · la notaría\n", True, True),
    # en la única, `pasar` no escribe el dueño: es de una sola persona. En un repositorio, no dice cuál
    "con impedimento, sin dueño": ("impedimento: firma · la notaría\n", True, False),
    "con impedimento, y la tiene un agente": ("dueno: ana\nimpedimento: firma · x\nquien_la_tiene: agente\n", False, False),
    "suya, con impedimento, y espera a un tercero": ("dueno: ana\nimpedimento: firma · x\nestado: espera\nespera: El municipio\n", False, False),
    "suya, y espera a otra tarea": ("dueno: ana\nimpedimento: firma · x\nestado: espera\nespera: tarea:T7\n", False, False),
    "para algún día": ("dueno: ana\nimpedimento: firma · x\nestado: algun-dia\n", False, False),
    "cerrada": ("dueno: ana\nimpedimento: firma · x\nestado: hecha\ncerrada: 2026-12-01\n", False, False),
    "espera una decisión suya": ("dueno: Faro\nestado: espera\nespera: pregunta:casa/suya\n", True, True),
    "espera una decisión de cualquiera": ("estado: espera\nespera: pregunta:casa/cualquiera\n", True, True),
    "espera una decisión de otra persona": ("dueno: ana\nimpedimento: firma · x\nestado: espera\nespera: pregunta:casa/de-leo\n", False, False),
    "espera una decisión ya contestada": ("estado: espera\nespera: pregunta:casa/contestada\n", False, False),
    "espera una decisión que venció": ("estado: espera\nespera: pregunta:casa/vencida\n", False, False),
    "espera una decisión que no está aquí": ("estado: espera\nespera: pregunta:casa/no-esta\n", True, True),
}


class LaRegla(Dos):
    def setUp(self):
        super().setUp()
        self.escribir({f"casa/preguntas/{n}.md": t for n, t in {
            "suya": decision("ana"), "cualquiera": decision("'*'"), "de-leo": decision("leo"),
            "contestada": decision("ana", "respondida"), "vencida": decision("ana", vence=AYER)}.items()})
        self.esperado: dict[str, bool] = {}
        archivos = {}
        for i, (nombre, (campos, unica, repo)) in enumerate(CASOS.items()):
            texto = f"---\ntitulo: {nombre}\n" + ("" if "estado:" in campos else "estado: activa\n") + campos + "---\n"
            archivos[f"casa/tareas/T{100 + i}.md"] = texto
            archivos[f"casa/obras/proyectos/faro/tareas/far-{0xa000 + i:04x}.md"] = texto.replace("---\n", "---\nsobre: proyectos/faro\n", 1)
            self.esperado[f"T{100 + i}"] = unica
            self.esperado[f"far-{0xa000 + i:04x}"] = repo
        self.escribir(archivos)
        self.nombre = {k: list(CASOS)[int(k[1:]) - 100 if k[0] == "T" else int(k[4:], 16) - 0xa000] for k in self.esperado}

    def test_en_la_lista_al_abrirla_y_filtrada(self):
        todas = {t.id: t.mia for t in st.lista(self.ctx, todas=True).tareas}
        for id, es in self.esperado.items():
            with self.subTest(tarea=self.nombre[id], id=id):
                self.assertEqual(todas[id], es)
                self.assertEqual(st.obtener(self.ctx, id).mia, es)
                self.assertEqual(objetos.ver(self.ctx, f"tarea:{id}").campos.get("mia", False), es)
        suyas = {id for id, es in self.esperado.items() if es}
        r = objetos.listar(self.ctx, "tarea:", mias=True)
        self.assertEqual({o.id for o in r.objetos}, suyas)
        self.assertTrue(all(o.campos["mia"] is True for o in r.objetos))

    def test_en_la_fila_del_dia_dice_lo_mismo(self):
        """Lo que lee la página (`telar hoy`): de lo que da el proveedor, no del archivo."""
        filas, fallas = pendientes.de_proveedores(self.ctx, _comun.tejer(self.ctx), date.today())
        self.assertEqual(fallas, [])
        vistas = {f["id"]: f["mia"] for f in filas}
        for id, es in self.esperado.items():
            if self.nombre[id] in ("cerrada", "para algún día"):
                self.assertNotIn(id, vistas)
                continue
            with self.subTest(tarea=self.nombre[id], id=id):
                self.assertEqual(vistas[id], es)

    def test_una_casilla_no_lo_es(self):
        casillas = objetos.listar(self.ctx, "tarea:", lugar="casilla").objetos
        self.assertIn("Ana Pérez", {o.campos.get("dueno") for o in casillas})
        self.assertFalse([o for o in casillas if o.campos.get("mia")])
        with self.assertRaises(ErrorDeServicio) as e:
            objetos.listar(self.ctx, "tarea:", mias=True, lugar="casilla")
        self.assertEqual(e.exception.codigo, 422)

    def test_se_cuentan_desde_la_terminal(self):
        from telar.ordenes import objeto

        with contextlib.redirect_stdout(io.StringIO()) as salida:
            self.assertEqual(objeto.main(["tarea:", "--mias", "--json"], self.ctx), 0)
        self.assertEqual(len(json.loads(salida.getvalue())["objetos"]), sum(self.esperado.values()))

    def test_pasarla_y_contestarla_la_hacen_y_la_dejan_de_hacer_suya(self):
        for id in ("T7", "far-3f9a"):
            with self.subTest(id=id):
                self.assertFalse(st.obtener(self.ctx, id).mia)
                hecho = objetos.hacer(self.ctx, f"tarea:{id}", "pasar", {"impedimento": "firma", "detalle": "la notaría"})
                self.assertTrue(hecho.objeto.campos.get("mia"))
                hecho = objetos.hacer(self.ctx, f"tarea:{id}", "esperar", {"quien": "El municipio"})
                self.assertFalse(hecho.objeto.campos.get("mia", False))


class LaReglaConLaPersonaDeclarada(LaRegla):
    """En la máquina de una de `solo_con_impedimento`, «mías» da exactamente lo mismo que sin la clave: los mismos casos."""
    declara = Dos.declara + "solo_con_impedimento: [Ana Pérez]\n"

    def test_tambien_si_su_nombre_de_aqui_es_otro(self):
        """telar la llama «aperez» y git «Ana Pérez»: una a nombre de «aperez» no pasa por trabajo propio de otra."""
        self.escribir({"casa/obras/proyectos/faro/tareas/far-00aa.md":
                       "---\ntitulo: x\nestado: activa\ndueno: aperez\nquien_la_tiene: persona\nsobre: proyectos/faro\n---\n"})
        with mock.patch.object(mias, "nombres", return_value=["aperez", "Ana Pérez"]):
            self.assertFalse(st.obtener(self.ctx, "far-00aa").mia)


class TrabajoPropio(Dos):
    """En la máquina de otra persona del equipo («leo»), en un repositorio con `solo_con_impedimento`."""
    declara = Dos.declara + "solo_con_impedimento: [Ana Pérez]\n"

    def setUp(self):
        super().setUp()
        for p in (mock.patch.dict("os.environ", TELAR_PERSONA="leo"), mock.patch.object(mias, "_de_git", return_value="Leo Ruiz")):
            p.start()
            self.addCleanup(p.stop)

    def poner(self, campos: str) -> None:
        texto = "---\ntitulo: x\n" + ("" if "estado:" in campos else "estado: activa\n") + campos + "sobre: proyectos/faro\n---\n"
        self.escribir({"casa/obras/proyectos/faro/tareas/far-00aa.md": texto, "casa/tareas/T50.md": texto.replace("sobre: proyectos/faro\n", "")})

    def mia(self, id: str) -> bool:
        """Lo mismo por los tres caminos: al abrirla, en la lista y en la fila del día."""
        filas = pendientes.de_proveedores(self.ctx, _comun.tejer(self.ctx), date.today())[0]
        dicen = {st.obtener(self.ctx, id).mia, next(t.mia for t in st.lista(self.ctx, todas=True).tareas if t.id == id),
                 *(f["mia"] for f in filas if f["id"] == id)}
        self.assertEqual(len(dicen), 1, dicen)
        return dicen.pop()

    def test_lo_suyo_sin_impedimento_es_suyo(self):
        for campos, es in (("dueno: Leo Ruiz\nquien_la_tiene: persona\n", True), ("dueno: leo\n", True),
                           ("dueno: Leo\nquien_la_tiene: persona\nimpedimento: firma · x\n", True),
                           ("dueno: Leo\nquien_la_tiene: agente\n", False), ("quien_la_tiene: persona\n", False),
                           ("dueno: Mar Soto\nquien_la_tiene: persona\n", False), ("dueno: Ana Pérez\nquien_la_tiene: persona\n", False),
                           ("dueno: Leo\nestado: algun-dia\n", False), ("dueno: Leo\nestado: espera\nespera: El municipio\n", False)):
            with self.subTest(campos):
                self.poner(campos)
                self.assertEqual(self.mia("far-00aa"), es)

    def test_en_la_carpeta_unica_y_sin_la_clave_como_siempre(self):
        self.poner("dueno: Leo Ruiz\nquien_la_tiene: persona\n")
        self.assertFalse(self.mia("T50"))
        self.escribir({"casa/obras/.telar/tareas.yaml": Dos.declara})
        self.assertFalse(self.mia("far-00aa"))

    def test_un_agente_se_la_asigna_y_la_crea_a_su_nombre(self):
        with mock.patch.dict("os.environ", TELAR_HILO="Faro"):
            t = objetos.hacer(self.ctx, "tarea:far-3f9a", "asignar", {"persona": "Leo Ruiz"}).objeto
            self.assertEqual((t.campos["dueno"], t.campos["quien_la_tiene"], t.campos.get("mia")), ("Leo Ruiz", "persona", True))
            t = st.crear(self.ctx, {"titulo": "Barrer", "sobre": "obras/proyectos/faro", "dueno": "Leo Ruiz", "quien_la_tiene": "persona"})
            self.assertTrue(st.obtener(self.ctx, t.id).mia)
            # esperarla no dice que la hace ella: se le asigna, y el rechazo trae la orden
            with self.assertRaises(ErrorDeServicio) as e:
                objetos.hacer(self.ctx, "tarea:far-3f9a", "esperar", {"quien": "Leo Ruiz"})
            self.assertIn("""telar objeto tarea:far-3f9a asignar --params '{"persona": "Leo Ruiz"}'""", str(e.exception))
            # en la carpeta única, y sin decir de quién es, como siempre
            for fn in (lambda: objetos.hacer(self.ctx, "tarea:T7", "asignar", {"persona": "Leo Ruiz"}),
                       lambda: objetos.hacer(self.ctx, "tarea:far-3f9a", "asignar", {"persona": ""}),
                       lambda: st.crear(self.ctx, {"titulo": "Barrer", "sobre": "obras/proyectos/faro"})):
                with self.assertRaises(ErrorDeServicio) as e:
                    fn()
                self.assertEqual(e.exception.codigo, 422)
                self.assertNotIn("trabajo propio", str(e.exception))

    def test_a_la_declarada_en_su_maquina_no_se_le_asigna(self):
        with mock.patch.dict("os.environ", TELAR_PERSONA="ana", TELAR_HILO="Faro"), mock.patch.object(mias, "_de_git", return_value="Ana Pérez"):
            for accion, clave in (("asignar", "persona"), ("esperar", "quien")):
                with self.subTest(accion), self.assertRaises(ErrorDeServicio) as e:
                    objetos.hacer(self.ctx, "tarea:far-3f9a", accion, {clave: "Ana Pérez"})
                self.assertIn("lo que te impide hacerla", str(e.exception))
                self.assertNotIn("trabajo propio", str(e.exception))


class OtraFuente(Prueba):
    """La lista de la persona en otro programa sigue con la regla de siempre."""

    def setUp(self):
        super().setUp()
        parche = mock.patch.object(modulos, "persona", return_value="ana")
        parche.start()
        self.addCleanup(parche.stop)
        mias._de_git.cache_clear()

    def test_sin_dueno_o_a_su_nombre(self):
        m = mias.Mias(None)
        for dueno, es in (("", True), ("Ana Pérez", True), ("Leo", False), ("Anastasia", False)):
            self.assertEqual(m.de_otra_fuente({"dueno": dueno}), es, dueno)

    def test_tambien_por_su_nombre_de_git(self):
        with mock.patch.object(mias, "_de_git", return_value="Anabel Pérez"):
            self.assertTrue(mias.su_nombre(None, "Anabel"))
            self.assertTrue(mias.su_nombre(None, "ana"))
        with mock.patch.object(mias, "_de_git", return_value=""):
            self.assertFalse(mias.su_nombre(None, "Anabel"))
        self.assertFalse(mias.su_nombre(None, ""))
