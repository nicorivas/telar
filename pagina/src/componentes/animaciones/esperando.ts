// Esperando: un hilo tenso que espera a alguien. Por el hilo corre un pulso doble, como un latido, hasta el nudo del
// otro extremo, que se enciende cuando llega y se apaga despacio; después, quieto, hasta el próximo. En un panel, los
// hilos llegan desde los bordes a un nudo en el centro (como los rayos de una rueca) y sus pulsos salen cada uno a su
// hora para llegar todos juntos: el nudo late una vez por pulso.

import { acotar, fract, registrarAnimacion } from '../animacion';
import { ASPECTO, angulosLimpios, trazar } from './comun';

const latido = (d: number, ancho: number) => Math.exp(-(d / ancho) * (d / ancho));
const suave = (u: number) => u * u * (3 - 2 * u);

registrarAnimacion('esperando', {
    nombre: 'esperando',
    que: 'un hilo tenso: un pulso doble corre hasta el nudo del otro lado, que se enciende al llegar',
    para: 'un hilo que te espera (o espera a otro hilo): su fila en la barra, «te esperan»',
    porque: 'esperar es tensión, no ruido: un latido que llega y se calma, y el nudo que dice dónde',
    fps: 15,
    quieto: .62,
    parametros: {
        pulso: { tipo: 'numero', de: 2.6, min: 1.2, max: 6, paso: .1, que: 'segundos entre un latido y el siguiente' },
        hilos: { tipo: 'entero', de: 12, min: 4, max: 16, que: 'cuántos hilos llegan al nudo (en un panel): los ejes, las diagonales y los apenas inclinados' },
        tinta: { tipo: 'tinta', de: 'atencion', que: 'el color del pulso y del nudo' },
    },
    dibujar(g, t, p, h) {
        const s = fract(t / p.pulso);
        // el pulso viaja en el primer 55 %; llega, y el nudo brilla y se apaga en el resto
        const viaje = s / .55;
        const llegada = s >= .55 ? 1 - acotar((s - .55) / .4) : 0;
        if (h.escala === 'fila') {
            const nudo = g.cols - 2, largo = nudo - 1;
            const frente = suave(acotar(viaje)) * (largo + 4) - 1;
            for (let x = 0; x < nudo; x++) {
                const e = viaje <= 1.15 ? latido(x - frente, 1.4) + .55 * latido(x - (frente - 3.2), 1.1) : 0;
                if (e > .18) g.poner(x, 0, '━', p.tinta, .35 + .65 * Math.min(1, e));
                else g.poner(x, 0, x === 0 ? '╶' : '─', 'tenue', .45);
            }
            g.poner(nudo, 0, llegada > .05 ? '◆' : '◇', p.tinta, llegada > .05 ? .45 + .55 * llegada : .45);
            return;
        }
        // un panel: los hilos desde el borde hasta el nudo, en los ángulos que se dibujan limpios
        const cx = Math.floor(g.cols / 2) + .5, cy = Math.floor(g.filas / 2) + .5;
        const r0 = 1.4;
        for (const [i, a] of angulosLimpios(p.hilos, h.azar(5)).entries()) {
            const ux = Math.cos(a) / ASPECTO, uy = -Math.sin(a);
            const R = Math.min(ux > 1e-9 ? (g.cols - cx) / ux : ux < -1e-9 ? -cx / ux : Infinity, uy > 1e-9 ? (g.filas - cy) / uy : uy < -1e-9 ? -cy / uy : Infinity);
            const atraso = (h.hash(i, 3) - .5) * .05;
            const frente = suave(acotar((s + atraso) / .55));
            trazar(cx + ux * R, cy + uy * R, cx + ux * r0, cy + uy * r0, (x, y, letra, u) => {
                // el pulso, a la misma fracción del camino en todos: el más largo corre más, y llegan juntos
                const d = (u - frente) * R;
                const e = viaje <= 1.1 ? latido(d, 1.3) + .5 * latido(d + 2.6, 1) : 0;
                if (e > .2) g.poner(x, y, letra, p.tinta, .35 + .65 * Math.min(1, e));
                else g.poner(x, y, letra, 'tenue', .25 + .25 * llegada * u * u);
            });
        }
        // el nudo: brilla al llegar, y un halo de puntos alrededor que se apaga
        for (let y = -2; y <= 2; y++) for (let x = -4; x <= 4; x++) {
            const d = Math.hypot(x * ASPECTO, y);
            if (d < .5 || d > 2.4) continue;
            if (llegada > .1 && Math.abs(d - (1 + (1 - llegada) * 1.4)) < .35) g.poner(Math.floor(cx) + x, Math.floor(cy) + y, '·', p.tinta, .3 + .6 * llegada);
        }
        g.poner(Math.floor(cx), Math.floor(cy), llegada > .05 ? '◆' : '◇', p.tinta, llegada > .05 ? .5 + .5 * llegada : .5);
    },
});
