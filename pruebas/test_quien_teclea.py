"""Telar teclea en la ventana de un hilo por una sola puerta, `dormir.escribir`, que no escribe sobre un diálogo: un ⏎ ahí
contesta un permiso por la persona. Aquí se leen las fuentes y se falla si aparece una llamada que se la salta, o una nueva
a la puerta sin que nadie haya dicho qué pasa con el texto cuando no se puede teclear."""

from __future__ import annotations

import ast
import re
import unittest
from pathlib import Path

import comun  # noqa: F401  (aísla la sesión)

REPO = Path(__file__).resolve().parent.parent
RAIZ = REPO / "src" / "telar"

#: las órdenes de tmux que ponen texto o teclas en un panel
TECLAS = {"send-keys", "paste-buffer", "send-prefix"}

#: quién puede teclear sin la puerta, y por qué
SIN_PUERTA = {
    "mux/tmux.py": "el multiplexor: es lo que llama la puerta",
    "mux/base.py": "el multiplexor: el panel de un hilo",
    "dormir.py": "la puerta",
    "ordenes/imagen.py": "la ruta de la imagen que la persona pega en su propio panel, sin ⏎",
    "terminal.py": "lo que la persona teclea en la terminal de la página (quién la usa en la página, en "
                   "pagina/pruebas/barra-unica.mjs)",
}

#: quién llama a la puerta, y qué hace con el texto si hay un diálogo
LLAMAN = {
    "encargos.py": "el aviso «↯» se deja (el mensaje ya está en la casilla) y `escribir_o_dejar` lo pone en la casilla",
    "notas_hilo.py": "se niega (409), o la que espera sigue en espera",
    "ordenes/pendiente.py": "solo lo que se deja escrito sin ⏎: se niega (409); y una terminal recién abierta, sin agente",
    "servicios/actuar.py": "lo que se deja escrito sin ⏎: se niega (409); y el ⏎ de repuesto de la barra de mensaje: no se aprieta",
}


def salta(arbol: ast.AST) -> list[int]:
    """Las líneas que teclean en un panel sin pasar por la puerta: `mux.escribir` (también con otro nombre), `escribir_pane`,
    una orden de tmux de `TECLAS` o un `os.write` (a una seudoterminal)."""
    alias = {t.id for n in ast.walk(arbol) if isinstance(n, ast.Assign) and "mux" in ast.unparse(n.value)
             for t in n.targets if isinstance(t, ast.Name)}
    lineas = set()
    for n in ast.walk(arbol):
        if isinstance(n, ast.Attribute):
            de = ast.unparse(n.value)
            if n.attr == "escribir_pane" or n.attr == "escribir" and ("mux" in de or de in alias) or \
                    n.attr == "write" and de == "os":
                lineas.add(n.lineno)
        elif isinstance(n, ast.Call):
            lineas |= {a.lineno for a in ast.walk(n) if isinstance(a, ast.Constant) and a.value in TECLAS}
    return sorted(lineas)


def llama(arbol: ast.AST) -> list[int]:
    """Las líneas que llaman a la puerta (`dormir.escribir`), o que la importan suelta."""
    return sorted({n.lineno for n in ast.walk(arbol)
                   if isinstance(n, ast.Attribute) and ast.unparse(n) in ("dormir.escribir", "telar.dormir.escribir")
                   or isinstance(n, ast.ImportFrom) and n.module == "telar.dormir" and any(a.name == "escribir" for a in n.names)})


class UnaSolaPuerta(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.arboles = {f.relative_to(RAIZ).as_posix(): ast.parse(f.read_text(encoding="utf-8")) for f in sorted(RAIZ.rglob("*.py"))}

    def test_nadie_teclea_sin_pasar_por_ella(self):
        #: `salida.py` escribe en su propia salida, no en un panel
        fuera = {m: x for m, a in self.arboles.items() if m not in SIN_PUERTA and m != "salida.py" and (x := salta(a))}
        self.assertEqual(fuera, {}, "teclean en la ventana de un hilo sin mirar si hay un diálogo: que pasen por "
                                    "dormir.escribir o encargos.escribir_o_dejar")

    def test_quien_la_llama_dice_que_hace_con_el_texto(self):
        nuevos = {m: x for m, a in self.arboles.items() if m not in LLAMAN and (x := llama(a))}
        self.assertEqual(nuevos, {}, "llaman a dormir.escribir, que levanta EnUnDialogo: usa encargos.escribir_o_dejar, o "
                                     "atiéndelo y di aquí qué pasa con el texto")

    def test_las_listas_no_nombran_lo_que_ya_no_teclea(self):
        self.assertEqual([m for m in SIN_PUERTA if not salta(self.arboles[m])], [])
        self.assertEqual([m for m in LLAMAN if not llama(self.arboles[m])], [])

    def test_ni_los_guiones_del_repositorio(self):
        orden = re.compile("|".join(TECLAS))
        self.assertEqual([str(f.relative_to(REPO)) for c in ("servidor", "scripts") for f in sorted((REPO / c).rglob("*"))
                          if f.is_file() and "node_modules" not in f.parts and orden.search(f.read_text("utf-8", "ignore"))], [])

    def test_la_revision_los_ve(self):
        for codigo in ("tel.mux.escribir(h.id, 'x', enviar=True)", "m = tel.mux\nm.escribir(h.id, 'x')",
                       "m = obtener_mux(c)\nm.escribir(h.id, 'x')", "f = tel.mux.escribir\nf(h.id, 'x')",
                       "self.mux.escribir_pane(p, 'x')", "_tmux('send-keys', '-t', p, 'Enter')",
                       "run(['tmux', 'paste-buffer', '-t', p])", "os.write(fd, b'x')"):
            self.assertTrue(salta(ast.parse(codigo)), codigo)
        for codigo in ("dormir.escribir(c, tel, h, 'x')", "from telar.dormir import escribir"):
            self.assertTrue(llama(ast.parse(codigo)), codigo)
        self.assertEqual(salta(ast.parse("fechas.escribir(ctx, 'x')")), [])


if __name__ == "__main__":
    unittest.main()
