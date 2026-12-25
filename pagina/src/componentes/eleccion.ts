// Una ventana para elegir uno entre varios: la gramática común de la ventana de mundos (componentes/mundos-ventana.ts)
// y la de modos (componentes/modos-ventana.ts). Tarjetas en una grilla partida por líneas de borde a borde (el fondo
// de la grilla que se ve entre ellas: media/css/mundos.css, `.mt-grilla`), cada una con su número para elegirla al tiro,
// la de ahora marcada, y en el pie las teclas (← → ↑ ↓, los números, ⏎) y los botones. Lo vivo (las flechas, los
// números, ⏎, el foco que sigue al mouse) es web/eleccion.ts.
//
// Aquí, solo lo que no depende de qué se elige: cuántas columnas, la grilla (que estira la última de una fila corta) y lo
// que dice el pie. Cada ventana dibuja sus tarjetas.

import { esc } from '../estilo';

/** Cuántas columnas: hasta cuatro tarjetas, todas en una fila; más, de a tres, en filas hacia abajo (la última de una
 *  fila corta se estira hasta el borde). Las que no caben a la vista se desplazan. */
export const columnas = (n: number): number => (n <= 4 ? Math.max(1, n) : 3);

/** Las tarjetas en su grilla: `tarjeta(i, span)` dibuja la i-ésima (`span`: cuántas columnas ocupa la última de una
 *  fila corta, para que las líneas lleguen siempre de borde a borde). `cols`: de fábrica, `columnas(n)`; 1, una lista. */
export function grilla(n: number, tarjeta: (i: number, span?: number) => string, o: { cols?: number; nombre: string }): string {
    const cols = o.cols ?? columnas(n);
    const sobra = n % cols;
    return `<div class="mt-grilla cols-${cols}" style="--mt-cols: ${cols}" role="group" aria-label="${esc(o.nombre)}">`
        + Array.from({ length: n }, (_, i) => tarjeta(i, sobra && i === n - 1 ? cols - sobra + 1 : undefined)).join('')
        + '</div>';
}

/** Lo que dice el pie, a la izquierda: cómo se recorre (en una fila, ← →; en una columna, ↑ ↓; en varias filas, las
 *  cuatro), qué números eligen y qué hace ⏎. */
export function teclasEleccion(n: number, cols = columnas(n), verbo = 'poner'): string {
    const flechas = cols <= 1 ? '↑ ↓' : n > cols ? '← → ↑ ↓' : '← →';
    return `<span class="mt-teclas">${flechas} recorrer · ${n > 1 ? `1–${n}` : '1'} elegir · ⏎ ${esc(verbo)}</span>`;
}
