"""Cambiar un fragmento de un .md y nada más (telar.fragmento), y los tramos que escribe un programa (telar.generados)."""

from __future__ import annotations

import time
import unittest

from comun import Prueba  # noqa: E402  (pone src/ en el camino)

from telar import fragmento, generados
from telar.fragmento import Cambiado, ErrorDeFragmento, celdas, poner

DOC = """---
titulo: "Huerta"   
etiquetas: [a,  b]
---

# La huerta

Un párrafo con *énfasis*, un [enlace](../otro/plan.md) y dos espacios al final.  
Su segunda línea.

- comprar semillas
- regar
  - los martes
- regar

| Cama | Riego   | Nota |
|:-----|--------:|------|
| uno  | 3 \\| 4 | ñandú 🌱 |
| dos  |         | b |

```sh
regar --todo
```

Último\tpárrafo, sin salto al final."""


def tramo(texto: str, que: str, n: int = 0) -> tuple[int, int]:
    i = -1
    for _ in range(n + 1):
        i = texto.index(que, i + 1)
    return i, i + len(que)


class ByteAByte(Prueba):
    def test_cada_clase_de_bloque_deja_el_resto_igual(self):
        for que, por in (("# La huerta", "# La huerta de abajo"), ("- comprar semillas", "- comprar *más* semillas"),
                         ("  - los martes", "  - los jueves"), ("```sh\nregar --todo\n```", "```sh\nregar\n```"),
                         ("Último\tpárrafo, sin salto al final.", "Último."),
                         (DOC[DOC.index("Un párrafo"):DOC.index("\n\n- comprar")], "Uno.\nY dos.")):
            for texto in (DOC, DOC.replace("\n", "\r\n")):
                salto = "\r\n" if "\r\n" in texto else "\n"
                i, f = tramo(texto, que.replace("\n", salto))
                p = poner(texto, texto, i, f, "bloque", por)
                self.assertEqual(p.texto, texto[:i] + por.replace("\n", salto) + texto[f:], que)
                self.assertFalse(p.movido)

    def test_una_celda(self):
        i, f = tramo(DOC, "ñandú 🌱")
        self.assertEqual(poner(DOC, DOC, i, f, "celda", "  avestruz ").texto, DOC.replace("ñandú 🌱", "avestruz"))
        # la que tiene un | escrito
        i, f = tramo(DOC, "3 \\| 4")
        self.assertEqual(poner(DOC, DOC, i, f, "celda", "5").texto, DOC.replace("3 \\| 4", "5"))
        # una vacía
        a = DOC.index("| dos")
        x, y = celdas("| dos  |         | b |")[1]
        self.assertEqual(x, y)
        self.assertIn("| dos  | diario        | b |", poner(DOC, DOC, a + x, a + y, "celda", "diario").texto)

    def test_lo_que_no_cabe_en_una_celda(self):
        i, f = tramo(DOC, "ñandú 🌱")
        for mal in ("a | b", "a\nb"):
            with self.assertRaises(ErrorDeFragmento):
                poner(DOC, DOC, i, f, "celda", mal)
        self.assertIn("| a \\| b |", poner(DOC, DOC, i, f, "celda", "a \\| b").texto)

    def test_lo_que_no_es_un_fragmento(self):
        i, f = tramo(DOC, "comprar")
        for inicio, fin, clase in ((i, f, "bloque"), (i, f, "celda"), (i, f, "otra"), (-1, 3, "bloque"), (0, len(DOC) + 1, "bloque")):
            with self.assertRaises(ErrorDeFragmento):
                poner(DOC, DOC, inicio, fin, clase, "x")

    def test_vacio_se_borra_con_su_linea(self):
        i, f = tramo(DOC, "- comprar semillas")
        self.assertEqual(poner(DOC, DOC, i, f, "bloque", "").texto, DOC.replace("- comprar semillas\n", ""))

    def test_las_celdas_como_las_parte_la_pagina(self):
        def dicen(l):
            return [l[a:b] for a, b in celdas(l)]
        self.assertEqual(dicen("| a | b |"), ["a", "b"])
        self.assertEqual(dicen("a | b"), ["a", "b"])
        self.assertEqual(dicen("> | a |  | c"), ["a", "", "c"])
        self.assertEqual(dicen("  - | a | b\\|c |  \r"), ["a", "b\\|c"])
        self.assertEqual(dicen("||x|"), ["", "x"])


class SiCambioAfuera(Prueba):
    def test_el_fragmento_sigue_igual_se_pone_sobre_lo_nuevo(self):
        ahora = "Una línea nueva arriba.\n\n" + DOC.replace("Su segunda línea.", "Su segunda línea, cambiada.").replace("b |", "c |")
        i, f = tramo(DOC, "- regar", 1)  # el segundo de dos iguales
        p = poner(DOC, ahora, i, f, "bloque", "- podar")
        self.assertTrue(p.movido)
        j = tramo(ahora, "- regar", 1)[0]
        self.assertEqual(p.texto, ahora[:j] + "- podar" + ahora[j + len("- regar"):])

    def test_en_la_misma_fila_cambio_otra_celda(self):
        ahora = DOC.replace("| uno  | 3 \\| 4 |", "| uno  | 9 |")
        i, f = tramo(DOC, "ñandú 🌱")
        self.assertEqual(poner(DOC, ahora, i, f, "celda", "x").texto, ahora.replace("ñandú 🌱", "x"))

    def test_el_fragmento_tambien_cambio(self):
        ahora = "Arriba.\n\n" + DOC.replace("- comprar semillas", "- comprar semillas de haba")
        i, f = tramo(DOC, "- comprar semillas")
        with self.assertRaises(Cambiado) as e:
            poner(DOC, ahora, i, f, "bloque", "- comprar almácigos")
        c = e.exception
        self.assertEqual(c.afuera, "- comprar semillas de haba")
        self.assertEqual(ahora[c.inicio:c.fin], c.afuera)
        # y elegir lo de uno: sobre lo de ahora, justo ahí
        self.assertEqual(poner(ahora, ahora, c.inicio, c.fin, "bloque", "- comprar almácigos").texto,
                         ahora.replace("- comprar semillas de haba", "- comprar almácigos"))

    def test_la_celda_tambien_cambio(self):
        ahora = DOC.replace("ñandú 🌱", "ñandú")
        i, f = tramo(DOC, "ñandú 🌱")
        with self.assertRaises(Cambiado) as e:
            poner(DOC, ahora, i, f, "celda", "x")
        self.assertEqual(ahora[e.exception.inicio:e.exception.fin], "ñandú")
        # la fila es otra (nada más quedó igual): no se da por la misma, aunque esta celda diga lo mismo
        ahora = DOC.replace("| dos  |         | b |", "| tres | 5 | b |")
        i, f = tramo(DOC, "b |", 0)
        with self.assertRaises(Cambiado):
            poner(DOC, ahora, DOC.index("| b |") + 2, DOC.index("| b |") + 3, "celda", "x")

    def test_lo_borraron_afuera(self):
        base = "uno\n\ndos\n\ntres\n"
        for ahora in ("uno\n\ntres\n", "uno\n\n\ntres\n"):
            i, f = tramo(base, "dos")
            with self.assertRaises(Cambiado) as e:
                poner(base, ahora, i, f, "bloque", "dos y medio")
            c = e.exception
            self.assertEqual((c.afuera.strip(), c.inicio is None), ("", False))
            nuevo = poner(ahora, ahora, c.inicio, c.fin, "bloque", "dos y medio").texto
            self.assertEqual([x for x in nuevo.split("\n") if x], ["uno", "dos y medio", "tres"])
            self.assertIn("uno\n\ndos y medio\n\n", nuevo)
        # el último, y sin salto al final
        with self.assertRaises(Cambiado) as e:
            poner("a\n\nb", "a", 3, 4, "bloque", "c")
        self.assertEqual(poner("a", "a", e.exception.inicio, e.exception.fin, "bloque", "c").texto, "a\n\nc\n")

    def test_sin_saber_donde_quedo_no_se_ofrece_un_lugar(self):
        base = "uno\ndos\ntres\ncuatro\n"
        ahora = "wxyz\nqwertyuiop asdfgh\n"
        i, f = tramo(base, "dos")
        with self.assertRaises(Cambiado) as e:
            poner(base, ahora, i, f, "bloque", "DOS")
        self.assertIsNone(e.exception.inicio)
        self.assertIn("qwerty", e.exception.afuera)


GENERADO = """---
# no es un título
titulo: x
---
# Proyecto

Texto.

<!-- DATOS:START -->
<!-- generado por datos.py · no editar a mano -->
| a | b |
<!-- DATOS:END -->

Entre medio.

## Estado

<!-- ESTADO:auto | id=1 -->
> una proyección
<!-- /ESTADO:auto -->

A mano.

## Índice

<!-- INDICE:auto -->
- uno
<!-- /INDICE -->

## Ejemplo

```md
<!-- OTRO:auto -->
## Referido por
```

Sigue a mano.

## Referido por

<!-- AUTO-GENERADO por grafo.py · no editar a mano -->

- x

### Más

- y

## Después
"""


class LoGenerado(Prueba):
    def lineas(self, texto):
        ls = texto.split("\n")
        return [(ls[r.desde], ls[r.hasta - 1] if r.hasta - 1 < len(ls) else "") for r in generados.regiones(texto)]

    def test_las_regiones(self):
        for t in (GENERADO, GENERADO.replace("\n", "\r\n")):
            self.assertEqual([(a.strip(), b.strip()) for a, b in self.lineas(t)], [
                ("<!-- DATOS:START -->", "<!-- DATOS:END -->"),
                ("<!-- ESTADO:auto | id=1 -->", "<!-- /ESTADO:auto -->"),
                ("<!-- INDICE:auto -->", "<!-- /INDICE -->"),
                ("## Referido por", "")])
        porque = [r.porque for r in generados.regiones(GENERADO)]
        self.assertIn("INDICE:auto", porque[2])
        self.assertTrue(all("se perdería" in p for p in porque))

    def test_sin_cierre_llega_al_final_de_su_seccion(self):
        t = "# A\n\n## B\n<!-- X:auto -->\nuno\n### C\ndos\n## D\ntres\n"
        self.assertEqual([(r.desde, r.hasta) for r in generados.regiones(t)], [(3, 7)])

    def test_antes_del_primer_titulo_es_el_archivo_entero(self):
        t = "---\na: 1\n---\n<!-- GENERADO desde x.yaml — NO EDITAR A MANO -->\n# A\ntexto\n"
        self.assertEqual([(r.desde, r.hasta) for r in generados.regiones(t)], [(3, 7)])

    def test_un_comentario_cualquiera_no_cuenta(self):
        self.assertEqual(generados.regiones("# A\n<!-- fuente: x.md -->\n<!-- modo automático -->\ntexto <!-- INDICE:auto -->\n"), [])

    def test_un_comentario_largo_no_lo_atasca(self):
        t = "# A\n<!-- " + "palabra" * 40 + " " + "otra palabra " * 4000 + "-->\n"
        antes = time.monotonic()
        self.assertEqual(generados.regiones(t), [])
        self.assertLess(time.monotonic() - antes, 2)

    def test_toca(self):
        hay = generados.regiones("# A\n\n<!-- X:auto -->\nuno\n<!-- /X -->\n\nfin")
        self.assertIsNone(generados.toca(hay, 0, 2))
        self.assertIsNotNone(generados.toca(hay, 3, 4))
        self.assertIsNone(generados.toca(hay, 5, 7))
        self.assertIsNone(generados.toca(hay, 2, 2))
        self.assertIsNotNone(generados.toca(hay, 3, 3))


if __name__ == "__main__":
    unittest.main()
