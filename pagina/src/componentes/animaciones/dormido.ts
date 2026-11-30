// Dormido: un hilo que duerme. Es un hilo de puntos (una costura) que respira lento: al inspirar se mece apenas y una
// marea de luz lo recorre; al espirar se aquieta. La inspiración es más corta que la espiración, como la de verdad. En
// un panel, una sábana de esos hilos, uno por fila, que respira entera: las ondas la levantan despacio y la luz cae de
// un lado, así que se ve el relieve (lo que mira a la luz, más claro).

import { esIcono, fract, parametroLetras, registrarAnimacion, type Letras } from '../animacion';
import { ASPECTO } from './comun';
import { deRampa, ESTRELLAS, FONDOS, LUNAS } from './iconos';

/** Las letras del hilo: sus tres alturas en su fila (arriba, al medio, abajo) y, si las tiene, las de lo que más brilla
 *  (de lo menos a lo más: una rampa). Con íconos, el hilo es una fila de lunas que crecen con el aire. */
interface Juego { alturas: readonly string[]; luces?: readonly string[]; desde?: number }
const JUEGOS: Record<Letras, Juego> = {
    ascii: { alturas: ["'", '-', '.'] },
    bloques: { alturas: ['▔', '─', '▁'] },
    // lunas: la fase es la luz (la nueva en lo oscuro, la llena donde pasa la marea con el aire lleno)
    iconos: { alturas: [], luces: LUNAS, desde: 0 },
    // puntos, y en las crestas más iluminadas una luna que se llena
    mezcla: { alturas: ['˙', '·', '.'], luces: LUNAS.slice(4), desde: .78 },
};

/** Cuánto lleno de aire está (de 0 a 1) a la fracción `s` de una respiración: sube en el 40 % y baja en el resto. */
export function aire(s: number): number {
    const c = (x: number) => (1 - Math.cos(Math.PI * x)) / 2;
    return s < .4 ? c(s / .4) : 1 - c((s - .4) / .6);
}

registrarAnimacion('dormido', {
    nombre: 'dormido',
    que: 'un hilo de puntos que respira lento: se mece apenas y una marea de luz lo recorre',
    para: 'un hilo dormido: su fila en la barra, y su vista en vez de «dormido»',
    porque: 'dormir es respirar: un movimiento lento y parejo que no pide nada; la luz sube y baja como el pecho',
    fps: 6,
    // casi lleno de aire: se ve la onda y la luz
    quieto: 2.3,
    parametros: {
        respiracion: { tipo: 'numero', de: 6, min: 3, max: 14, paso: .5, que: 'segundos de una respiración' },
        onda: { tipo: 'numero', de: .8, min: 0, max: 1, paso: .05, que: 'cuánto se mece' },
        letras: parametroLetras('mezcla'),
        tinta: { tipo: 'tinta', de: 'acento', que: 'el color de la luz que lo recorre' },
    },
    fondo: {
        que: 'la noche: estrellas que titilan despacio',
        fps: 2, mezcla: 'mascara', velocidad: .4, luz: .7, juegos: ['estrellas', 'puntos', 'lunas'],
        dibujar(g, t, p, h) {
            const r = p.fondoletras === 'estrellas' ? ['·', '∙', ESTRELLAS[1]] : FONDOS[p.fondoletras] ?? FONDOS.puntos;
            const n = h.escala === 'fila' ? .12 : .045;
            for (let y = 0; y < g.filas; y++) for (let x = 0; x < g.cols; x++) {
                const e = h.hash(x, y, 31);
                if (e > n) continue;
                // cada estrella titila a su ritmo: su luz va y viene, y con ella su letra; una de cada ocho es grande
                const v = .5 + .5 * Math.sin(t * (.6 + h.hash(x, y, 32)) + h.hash(x, y, 33) * 6.28);
                if (e < n / 8 && p.fondoletras === 'estrellas' && h.escala === 'panel') g.ponerAncho(x, y, v > .6 ? ESTRELLAS[2] : ESTRELLAS[0], p.fondotinta, .35 + .65 * v);
                else g.poner(x, y, deRampa(r, v * .99), v > .7 ? p.fondotinta : 'tenue', .35 + .65 * v);
            }
        },
    },
    dibujar(g, t, p, h) {
        const J = JUEGOS[p.letras as Letras] ?? JUEGOS.mezcla;
        // con la noche atrás, el hilo deja ver lo oscuro: solo lo que el aire ilumina
        const umbral = h.capas === 2 ? .42 : 0;
        const b = aire(fract(t / p.respiracion));
        const letra = (d: number, luz: number) => (J.luces && luz >= (J.desde ?? 0) ? deRampa(J.luces, (luz - (J.desde ?? 0)) / (1.02 - (J.desde ?? 0)))
            : J.alturas[d > 1 / 3 ? 0 : d < -1 / 3 ? 2 : 1] ?? '·');
        if (h.escala === 'fila') {
            for (let x = 0; x < g.cols; x++) {
                // cuánto se mece: una onda larga que avanza despacio, desordenada por el ruido
                const onda = Math.sin(x / 4.2 - t * .7) * .75 + h.ruido(x / 7, .5, t / 5) * .5;
                const d = onda * p.onda * (.15 + .85 * b);
                // la luz: sube con el aire, y más donde pasa la marea
                const marea = .5 + .5 * Math.sin(x / 9 - t * .45 + 1);
                const luz = .25 + .75 * b * marea * marea;
                if (luz < umbral) continue;
                g.poner(x, 0, letra(d, luz), luz > .5 ? p.tinta : 'tenue', Math.max(.25, luz));
            }
            return;
        }
        // un panel: una sábana de hilos de puntos, uno por fila, que respira entera. La altura de cada celda se calcula
        // una vez (con un borde de una celda, para las pendientes)
        // (el ruido, cada dos columnas y en el medio el promedio: es suave a esa escala, y cuesta la mitad)
        const W = g.cols + 3, H = g.filas + 2;
        const alto = new Float32Array(W * H);
        for (let y = -1; y <= g.filas; y++) {
            for (let x = -1; x <= g.cols + 1; x += 2) alto[(y + 1) * W + x + 1] = h.fbm(x * ASPECTO / 14, y / 7, t / 11, 2) * 1.2;
            for (let x = 0; x <= g.cols; x += 2) alto[(y + 1) * W + x + 1] = (alto[(y + 1) * W + x] + alto[(y + 1) * W + x + 2]) / 2;
            for (let x = -1; x <= g.cols; x++) alto[(y + 1) * W + x + 1] += Math.sin(x * ASPECTO / 5 + y * .35 - t * .6) * .35;
        }
        const en = (x: number, y: number) => alto[(y + 1) * W + x + 1];
        for (let y = 0; y < g.filas; y++) for (let x = 0; x < g.cols; x++) {
            const a = en(x, y);
            const d = a * p.onda * (.25 + .75 * b);
            // la luz cae de arriba a la izquierda: lo que sube hacia ella, más claro; y la marea, con el aire
            const pend = (en(x + 1, y) - en(x - 1, y)) * 1.6 + (en(x, y + 1) - en(x, y - 1)) * .9;
            const marea = .5 + .5 * Math.sin(x * ASPECTO / 10 + y * .3 - t * .4);
            const luz = .2 + b * (.45 * marea + .65 * Math.max(0, -pend)) + .12 * Math.max(0, a);
            if (luz < umbral) continue;
            const l = letra(d, Math.min(1, luz));
            // las lunas, en celdas alternadas y corridas de una fila a la otra: una trama, no un muro
            if (esIcono(l) && (x + y) % 2) continue;
            g.poner(x, y, l, luz > .62 ? p.tinta : 'tenue', Math.min(1, luz));
        }
    },
});
