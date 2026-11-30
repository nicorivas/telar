// Lo que comparten las animaciones de fábrica: cómo se dibuja un hilo en una grilla de letras con más finura que una
// celda. Una letra de la caja (─ │) va al medio de su celda; las de bloque de un octavo (▔ ▁ ▏ ▕) van al borde. Con las
// tres, un hilo horizontal puede estar arriba, al medio o abajo de su fila, y uno vertical a la izquierda, al medio o a la
// derecha de su columna: tres veces más finura, y como las de bloque y las de la caja se tocan de una celda a la otra, el
// hilo se ve continuo. Lo que se inclina más va con ╱ ╲.

import { type Grilla, type Tinta } from '../animacion';

/** Cuánto mide una letra de ancho contra una línea de alto (Menlo con interlineado 1,17: 7,8 px contra 15,2). Para que
 *  un círculo se vea redondo y un ángulo sea el que se ve. */
export const ASPECTO = .51;

/** Las letras de un hilo horizontal, de arriba abajo de su fila, y las de uno vertical, de izquierda a derecha. */
export const HORIZONTAL = ['▔', '─', '▁'] as const;
export const VERTICAL = ['▏', '│', '▕'] as const;

/** La letra de un hilo horizontal que pasa a la altura `y` (en filas, con decimales): la fila y la letra. */
export function enFila(y: number): { fila: number; letra: string } {
    const fila = Math.floor(y), f = y - fila;
    return { fila, letra: HORIZONTAL[f < 1 / 3 ? 0 : f < 2 / 3 ? 1 : 2] };
}
/** La de un hilo vertical que pasa por `x` (en columnas, con decimales). */
export function enColumna(x: number): { col: number; letra: string } {
    const col = Math.floor(x), f = x - col;
    return { col, letra: VERTICAL[f < 1 / 3 ? 0 : f < 2 / 3 ? 1 : 2] };
}

/** Lo que se hace con cada celda de un trazo: dónde, qué letra, y `u`, cuánto del trazo va (de 0 a 1). */
export type Pintar = (x: number, y: number, letra: string, u: number) => void;

/** Un trazo recto de (x0, y0) a (x1, y1), en celdas con decimales (el centro de la celda 0 es 0,5). Lo casi horizontal,
 *  con ▔ ─ ▁; lo casi vertical, con ▏ │ ▕; lo inclinado, con ╱ ╲, una por celda. */
export function trazar(x0: number, y0: number, x1: number, y1: number, pintar: Pintar): void {
    const dx = x1 - x0, dy = y1 - y0;
    if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return;
    // la pendiente que se ve (una fila es casi dos columnas de alto)
    const p = Math.abs(dx) < 1e-9 ? Infinity : Math.abs(dy / dx) / ASPECTO;
    if (p <= .55) {
        const [a, b] = dx > 0 ? [x0, x1] : [x1, x0];
        for (let c = Math.ceil(a - .5); c + .5 <= b; c++) {
            const u = (c + .5 - x0) / dx;
            const { fila, letra } = enFila(y0 + dy * u);
            pintar(c, fila, letra, u);
        }
    } else if (p >= 2.2) {
        const [a, b] = dy > 0 ? [y0, y1] : [y1, y0];
        for (let f = Math.ceil(a - .5); f + .5 <= b; f++) {
            const u = (f + .5 - y0) / dy;
            const { col, letra } = enColumna(x0 + dx * u);
            pintar(col, f, letra, u);
        }
    } else {
        // inclinado: una letra por paso del eje largo (una por fila si es empinado, una por columna si no), ╱ si sube
        // hacia la derecha. A 63° (una columna por fila: ANGULO_DIAGONAL) las letras se tocan y el trazo es continuo
        const letra = (dx > 0) === (dy < 0) ? '╱' : '╲';
        if (Math.abs(dy) >= Math.abs(dx)) {
            const [a, b] = dy > 0 ? [y0, y1] : [y1, y0];
            for (let f = Math.ceil(a - .5); f + .5 <= b; f++) {
                const u = (f + .5 - y0) / dy;
                pintar(Math.floor(x0 + dx * u), f, letra, u);
            }
        } else {
            const [a, b] = dx > 0 ? [x0, x1] : [x1, x0];
            for (let c = Math.ceil(a - .5); c + .5 <= b; c++) {
                const u = (c + .5 - x0) / dx;
                pintar(c, Math.floor(y0 + dy * u), letra, u);
            }
        }
    }
}

/** El ángulo (en grados, el que se ve) en que ╱ y ╲ se tocan de una fila a la otra: una columna por fila. */
export const ANGULO_DIAGONAL = Math.atan(1 / ASPECTO) * 180 / Math.PI;
/** Los ángulos que se dibujan limpios (en grados, el que se ve; 0 a la derecha, contra el reloj): lo horizontal y lo
 *  apenas inclinado (con ▔ ─ ▁), la diagonal de 63° (╱ ╲) y lo vertical. Los de un trazo radial se eligen de aquí. */
export function angulosLimpios(n: number, azar?: () => number): number[] {
    const d = ANGULO_DIAGONAL;
    const cuarto = [0, 12, 24, d, 90].map(a => a * Math.PI / 180);
    // los de un cuarto, reflejados a los otros tres
    const todos = [...new Set([...cuarto, ...cuarto.map(a => Math.PI - a), ...cuarto.map(a => Math.PI + a), ...cuarto.map(a => 2 * Math.PI - a)]
        .map(a => Math.round(((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) * 1e6) / 1e6))].sort((a, b) => a - b);
    // de los 16, los n más repartidos: primero los de los ejes y las diagonales, después los apenas inclinados
    const prioridad = (a: number) => {
        const g = Math.round(a * 180 / Math.PI) % 180;
        return g === 0 || g === 90 ? 0 : Math.abs(g - Math.round(d)) < 2 || Math.abs(g - (180 - Math.round(d))) < 2 ? 1 : 2;
    };
    // con azar (la semilla), entre los de la misma prioridad cuáles entran
    const orden = new Map(todos.map(a => [a, azar ? azar() : a]));
    return [...todos].sort((a, b) => prioridad(a) - prioridad(b) || orden.get(a)! - orden.get(b)!).slice(0, Math.max(1, Math.min(16, n))).sort((a, b) => a - b);
}

/** Un hilo que sigue una curva y(x) de lado a lado (de la columna `desde` a la `hasta`): en cada columna, a su altura;
 *  donde la curva sube o baja más de media fila entre dos columnas, la inclinada. `pintar` recibe además la columna. */
export function curva(desde: number, hasta: number, y: (x: number) => number, pintar: Pintar): void {
    for (let c = desde; c < hasta; c++) {
        const ya = y(c + .5), antes = y(c), despues = y(c + 1);
        const d = despues - antes;
        const u = (c - desde) / Math.max(1, hasta - desde - 1);
        if (Math.abs(d) > .6) {
            pintar(c, Math.floor(ya), d < 0 ? '╱' : '╲', u);
            continue;
        }
        const { fila, letra } = enFila(ya);
        pintar(c, fila, letra, u);
    }
}

/** Poner una letra solo si la celda está vacía o tiene menos luz (para que lo de atrás no tape lo de adelante). */
export function encima(g: Grilla, x: number, y: number, letra: string, tinta: Tinta, luz: number): void {
    if (!g.dentro(Math.round(x), Math.round(y))) return;
    if (g.leer(x, y) !== ' ' && g.luz(x, y) > luz + .01) return;
    g.poner(x, y, letra, tinta, luz);
}

/** Las paletas de tintas: tres, de la principal a la de fondo. */
export const PALETAS: Readonly<Record<string, readonly [Tinta, Tinta, Tinta]>> = {
    telar: ['acento', 'agente', 'titulo'],
    tierra: ['atencion', 'peligro', 'titulo'],
    mar: ['remoto', 'acento', 'agente'],
    bosque: ['exito', 'remoto', 'atencion'],
    tinta: ['texto', 'tenue', 'apagado'],
};
export const NOMBRES_PALETAS = Object.keys(PALETAS);
