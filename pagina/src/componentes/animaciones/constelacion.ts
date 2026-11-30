// Constelación: atrás, un cielo de estrellas chicas que titilan despacio; adelante, unas pocas estrellas grandes que un
// hilo va uniendo de una a otra. Cuando el hilo llega a una, se enciende; con la figura entera, una luz corre por el hilo
// de punta a punta, dos veces, y la figura se apaga para dejar lugar a otra. Nace de las dos capas: un campo lento y
// tenue, y encima una figura brillante y más rápida. Los hilos que unen: telar.

import { acotar, parametroLetras, registrarAnimacion, suave, type Grilla, type Herramientas, type Letras, type Tinta } from '../animacion';
import { ASPECTO, trazar } from './comun';
import { deRampa, ESTRELLAS, FONDOS, PUNTOS } from './iconos';

/** Las letras: la estrella (y si va entera, en dos celdas), el hilo (las de la caja, o una sola letra para todo el trazo). */
interface Juego { estrella: string; apagada: string; ancha: boolean; hilo?: string; punto: string; cielo: readonly string[] }
const JUEGOS: Record<Letras, Juego> = {
    ascii: { estrella: '*', apagada: '+', ancha: false, hilo: undefined, punto: '.', cielo: ['.', '.', '+'] },
    bloques: { estrella: '◆', apagada: '◇', ancha: false, hilo: undefined, punto: '·', cielo: ['˙', '·', '∙'] },
    iconos: { estrella: ESTRELLAS[3], apagada: ESTRELLAS[0], ancha: true, hilo: PUNTOS[1], punto: PUNTOS[1], cielo: ['·', ESTRELLAS[1], ESTRELLAS[0]] },
    mezcla: { estrella: ESTRELLAS[3], apagada: ESTRELLAS[0], ancha: true, hilo: undefined, punto: '·', cielo: ['˙', '·', '∙'] },
};
const ASCII: Readonly<Record<string, string>> = { '─': '-', '▔': '-', '▁': '_', '│': '|', '▏': '|', '▕': '|', '╱': '/', '╲': '\\' };

/** Las estrellas de la figura número `n`: repartidas (cada una en su franja), en el orden en que el hilo las une. */
function figura(cols: number, filas: number, n: number, h: Herramientas): { x: number; y: number }[] {
    const r = h.azar(n * 613 + 7);
    const fila = filas === 1;
    const k = fila ? Math.max(2, Math.min(7, Math.floor(cols / 9))) : Math.max(3, Math.min(13, Math.floor(cols * filas / 200)));
    const out: { x: number; y: number }[] = [];
    for (let i = 0; i < k; i++) {
        const x = Math.floor(((i + .2 + .6 * r()) / k) * (cols - 2));
        const y = fila ? 0 : Math.floor(1 + r() * Math.max(1, filas - 2));
        out.push({ x, y });
    }
    // en un panel, el orden de un trazo que no se cruza mucho: del más a la izquierda, al más cercano que falte
    if (fila) return out;
    const orden = [out.shift()!];
    while (out.length) {
        const a = orden[orden.length - 1];
        let mejor = 0, dm = Infinity;
        out.forEach((b, i) => { const d = Math.hypot((b.x - a.x) * ASPECTO, b.y - a.y); if (d < dm) { dm = d; mejor = i; } });
        orden.push(out.splice(mejor, 1)[0]);
    }
    return orden;
}

/** Un campo de estrellas chicas que titilan: el cielo (la capa de atrás, o con una sola capa, muy tenue adelante). */
function cielo(g: Grilla, t: number, h: Herramientas, r: readonly string[], tinta: Tinta, cuantas: number, luz: number): void {
    for (let y = 0; y < g.filas; y++) for (let x = 0; x < g.cols; x++) {
        if (h.hash(x, y, 51) > cuantas) continue;
        const v = .5 + .5 * Math.sin(t * (.5 + h.hash(x, y, 52) * 1.2) + h.hash(x, y, 53) * 6.28);
        g.poner(x, y, deRampa(r, v * .99), v > .7 ? tinta : 'tenue', luz * (.35 + .65 * v));
    }
}

/** La duración de una figura: el hilo se tiende en 6 s, la luz corre dos veces en 5, se apaga en 2 y queda 1 s vacío. */
const TIENDE = 6, CORRE = 5, APAGA = 2, CICLO = TIENDE + CORRE + APAGA + 1;

registrarAnimacion('constelacion', {
    nombre: 'constelación',
    que: 'un cielo que titila y, encima, unas estrellas que un hilo va uniendo; una luz corre por la figura y se apaga',
    para: 'lo que espera sin apuro (un hilo dormido de noche, una portada, una lista sin nada): un panel, o su fila',
    porque: 'unir lo suelto es lo que hace telar: la figura aparece al juntar los puntos, y vuelve a empezar',
    fps: 12,
    quieto: 9,
    parametros: {
        tinta: { tipo: 'tinta', de: 'titulo', que: 'el color de las estrellas y el hilo' },
        luz: { tipo: 'tinta', de: 'acento', que: 'el color de la luz que corre por el hilo' },
        letras: parametroLetras('mezcla'),
    },
    fondo: {
        que: 'el cielo: estrellas chicas que titilan',
        fps: 3, mezcla: 'encima', velocidad: .5, luz: .7, juegos: ['puntos', 'estrellas', 'lunas'],
        dibujar(g, t, p, h) {
            const r = p.fondoletras === 'estrellas' ? ['·', ESTRELLAS[1], ESTRELLAS[0]] : FONDOS[p.fondoletras] ?? FONDOS.puntos;
            cielo(g, t, h, r, p.fondotinta, h.escala === 'fila' ? .2 : .07, 1);
        },
    },
    dibujar(g, t, p, h) {
        const J = JUEGOS[p.letras as Letras] ?? JUEGOS.mezcla;
        // con una sola capa, el cielo va aquí, más ralo
        if (h.capas === 1) cielo(g, t * .5, h, J.cielo, 'tenue', h.escala === 'fila' ? .1 : .03, .7);
        const n = Math.floor(Math.max(0, t) / CICLO), u = Math.max(0, t) - n * CICLO;
        const es = figura(g.cols, g.filas, n, h);
        const apaga = 1 - suave(TIENDE + CORRE, TIENDE + CORRE + APAGA, u);
        if (apaga <= 0) return;
        // el hilo: cada tramo se tiende en su parte de los 6 s; la luz corre por el largo entero (u, de 0 a 1)
        const tramos = es.length - 1;
        const tendido = acotar(u / TIENDE) * tramos;
        const corre = u > TIENDE ? ((u - TIENDE) / (CORRE / 2)) % 1 : -1;
        for (let i = 0; i < tramos; i++) {
            const hasta = acotar(tendido - i);
            if (hasta <= 0) break;
            const a = es[i], b = es[i + 1];
            const x0 = a.x + (J.ancha ? 1 : .5), y0 = a.y + .5, x1 = b.x + (J.ancha ? 1 : .5), y1 = b.y + .5;
            trazar(x0, y0, x0 + (x1 - x0) * hasta, y0 + (y1 - y0) * hasta, (x, y, letra, q) => {
                // donde pasa la luz, brilla; la punta del hilo que se tiende, también
                const pos = (i + q * hasta) / tramos;
                const cerca = corre >= 0 ? Math.max(0, 1 - Math.abs(pos - corre) * tramos * 1.6) : 0;
                const punta = hasta < 1 && q > .85 ? 1 : 0;
                // en un panel el hilo va punteado (en cualquier ángulo se lee: las inclinadas solo se tocan a 63°); en una
                // fila, con las de la caja
                const l = h.escala === 'panel' ? J.punto : J.hilo ?? (p.letras === 'ascii' ? ASCII[letra] ?? letra : letra);
                if (J.hilo && h.escala === 'fila' && (x + y) % 2) return;
                g.poner(x, y, l, cerca > .3 ? p.luz : p.tinta, (.6 + .4 * Math.max(cerca, punta)) * apaga);
            });
        }
        // las estrellas: apagadas hasta que el hilo llega; encendidas después, y más cuando pasa la luz
        es.forEach((e, i) => {
            const llego = tendido >= i - .02;
            const cerca = corre >= 0 ? Math.max(0, 1 - Math.abs(i / tramos - corre) * tramos * 1.2) : 0;
            const letra = llego ? J.estrella : J.apagada;
            const luz = (llego ? .75 + .25 * cerca : .45) * apaga;
            const tinta: Tinta = cerca > .4 ? p.luz : p.tinta;
            if (J.ancha) g.ponerAncho(e.x, e.y, letra, tinta, luz); else g.poner(e.x, e.y, letra, tinta, luz);
        });
    },
});
