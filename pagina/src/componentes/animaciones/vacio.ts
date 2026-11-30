// Vacío: el taller sin nadie. Un rayo de luz entra en diagonal y en él flotan las pelusas de los hilos: afuera apenas se
// ven; al cruzar la luz, brillan. Se mueven despacio, sin rumbo, y el rayo se corre de a poco como el sol. Para una
// lista sin nada: no dice «no hay», muestra un lugar tranquilo.

import { fract, parametroLetras, registrarAnimacion, suave, type Herramientas, type Letras, type Tinta } from '../animacion';
import { ASPECTO } from './comun';
import { COPOS, deRampa, ESTRELLAS, FONDOS, HOJAS, PUNTOS } from './iconos';

/** Las letras: las pelusas (de la más común a la más rara), el polvo del rayo y sus haces. */
interface Juego { pelusas: readonly string[]; polvo: string; haz: string }
const JUEGOS: Record<Letras, Juego> = {
    ascii: { pelusas: [...".....''.,`~"], polvo: '.', haz: '\\' },
    bloques: { pelusas: [...'·····˙˙.,\'`~'], polvo: '·', haz: '╲' },
    // semillas, copos y una chispa: lo que flota en un taller con la ventana abierta
    iconos: { pelusas: [PUNTOS[1], PUNTOS[1], PUNTOS[0], HOJAS[0], HOJAS[1], COPOS[0], COPOS[3], ESTRELLAS[1]], polvo: PUNTOS[0], haz: '╲' },
    // puntos, y las raras, una semilla, un copo o una chispa
    mezcla: { pelusas: [...'····˙˙.,', HOJAS[0], COPOS[0], ESTRELLAS[1]], polvo: '·', haz: '╲' },
};

/** El rayo: una franja inclinada a 63° (la de ╲, que se toca de una fila a la otra) que se corre despacio. `luz(x, y)`
 *  dice cuánto ilumina esa celda (0 a 1); `X0` y `sa`, `ca`, dónde está y su inclinación (para los haces). */
function rayo(cols: number, filas: number, t: number, fila: boolean, hay: boolean) {
    const alfa = Math.atan(ASPECTO);
    const ca = Math.cos(alfa), sa = Math.sin(alfa);
    const X0 = cols * ASPECTO * (fila ? .62 : .3) + Math.sin(t / 23) * cols * ASPECTO * .03;
    const ancho = fila ? 2.2 : Math.max(2, filas * .22 + 1);
    const corte = (x: number, y: number) => (x * ASPECTO - X0) * ca - y * sa;
    const luz = (x: number, y: number) => (hay ? 1 - suave(ancho * .4, ancho, Math.abs(corte(x + .5, y + .5))) : 0);
    return { luz, X0, ca, sa, ancho };
}

/** Tres haces dentro del rayo, cada uno con su luz que va y viene a lo largo. */
function haces(g: { poner(x: number, y: number, l: string, t: Tinta, luz: number): void; filas: number }, t: number, h: Herramientas,
    X0: number, ca: number, sa: number, ancho: number, letra: string, tinta: Tinta): void {
    for (let k = -1; k <= 1; k++) {
        const q = k * ancho * .45 + .3 * h.ruido(k, 9, t / 17);
        for (let y = 0; y < g.filas; y++) {
            const x = Math.floor((X0 + (q + y * sa) / ca) / ASPECTO);
            const vida = h.ruido(k * 3.1, y / 9, t / 9);
            if (vida < .05) continue;
            g.poner(x, y, letra, tinta, .25 + .2 * vida);
        }
    }
}

registrarAnimacion('vacio', {
    nombre: 'vacío',
    que: 'el taller sin nadie: un rayo de luz y, flotando en él, las pelusas de los hilos',
    para: 'una lista sin nada (no hay hilos, no hay tareas): en vez del mensaje gris',
    porque: 'lo vacío también es un lugar: quieto, con luz, con algo que flota y no pide nada',
    fps: 8,
    quieto: 7,
    parametros: {
        densidad: { tipo: 'numero', de: 1, min: .2, max: 3, paso: .1, que: 'cuántas pelusas' },
        rayo: { tipo: 'si', de: true, que: 'si entra la luz (sin ella, solo las pelusas)' },
        tinta: { tipo: 'tinta', de: 'titulo', que: 'el color de la luz' },
        letras: parametroLetras('mezcla'),
    },
    fondo: {
        que: 'la luz del rayo, más densa al medio, y sus haces',
        fps: 3, mezcla: 'encima', velocidad: .6, luz: .5, juegos: ['puntos', 'circulos', 'anillos', 'estrellas'],
        dibujar(g, t, p, h) {
            if (!p.rayo) return;
            const fila = h.escala === 'fila';
            const { luz, X0, ca, sa, ancho } = rayo(g.cols, g.filas, t, fila, true);
            const r = FONDOS[p.fondoletras] ?? FONDOS.puntos;
            // la luz como un grabado de puntos sueltos: más al medio del rayo (donde hay más luz, más puntos y más
            // llenos), y el polvo que la cruza la mueve un poco
            for (let y = 0; y < g.filas; y++) for (let x = 0; x < g.cols; x++) {
                const l = luz(x, y);
                if (l < .2) continue;
                const v = l * (.8 + .25 * h.ruido(x / 4, y / 3, t / 5));
                if (h.hash(x, y, 41) > v * v * .7) continue;
                g.poner(x, y, deRampa(r, v), v > .7 ? p.fondotinta : 'apagado', .3 + .6 * v);
            }
            if (!fila) haces(g, t, h, X0, ca, sa, ancho, '╲', p.fondotinta);
        },
    },
    dibujar(g, t, p, h) {
        const fila = h.escala === 'fila';
        const J = JUEGOS[p.letras as Letras] ?? JUEGOS.mezcla;
        const { luz, X0, ca, sa, ancho } = rayo(g.cols, g.filas, t, fila, p.rayo);
        // con la luz atrás, aquí solo las pelusas
        if (p.rayo && h.capas === 1) {
            // el polvo en el aire: puntos tenues que aparecen y se van dentro del rayo
            for (let y = 0; y < g.filas; y++) for (let x = 0; x < g.cols; x++) {
                const l = luz(x, y);
                if (l < .25) continue;
                const brilla = h.hash(x, y, 7) + .35 * h.ruido(x / 3, y / 2, t / 4);
                if (brilla > .2 * l) continue;
                g.poner(x, y, J.polvo, p.tinta, .25);
            }
            if (!fila) haces(g, t, h, X0, ca, sa, ancho, J.haz, p.tinta);
        }
        // las pelusas: cada una con su lugar, su deriva y su temblor; dan la vuelta por los bordes
        const letras = J.pelusas;
        const n = Math.max(fila ? 2 : 4, Math.round(g.cols * g.filas / (fila ? 9 : 70) * p.densidad));
        for (let i = 0; i < n; i++) {
            const vx = (h.hash(i, 3) - .5) * .5, vy = (h.hash(i, 4) - .5) * .16;
            let x = h.hash(i, 1) * g.cols + t * vx + 2.2 * h.ruido(i * .37, 0, t / 7);
            let y = fila ? 0 : h.hash(i, 2) * g.filas + t * vy + 1.1 * h.ruido(0, i * .37 + 50, t / 7);
            x = fract(x / g.cols) * g.cols;
            y = fila ? 0 : fract(y / g.filas) * g.filas;
            const l = luz(x, y);
            const destello = .65 + .35 * Math.sin(t * (1 + h.hash(i, 5) * 2) + i);
            const k = Math.floor(h.hash(i, 6) ** 2.2 * letras.length);
            const letra = letras[Math.min(letras.length - 1, k)] ?? '·';
            if (l > .15) g.poner(x, y, letra, p.tinta, .35 + .65 * l * destello);
            else if (h.hash(i, 7) < .55) g.poner(x, y, letra, 'tenue', .25 + .2 * destello * (fila ? 1 : .5));
        }
    },
});
