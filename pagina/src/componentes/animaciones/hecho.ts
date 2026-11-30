// Hecho: un nudo que se cierra, una vez. En una fila, los dos cabos llegan desde los bordes, se cruzan al medio, se
// anudan y el hilo queda tenso: una luz corre del nudo a las puntas y se queda quieto. En un panel, una gavilla: hilos
// sueltos de lado a lado que se juntan al medio como cuando se aprieta un lazo, se atan con un nudo y una luz sale del
// nudo hacia las puntas, una vez. Después, quieta: no sigue moviéndose para pedir nada.

import { acotar, registrarAnimacion, suave } from '../animacion';
import { curva } from './comun';

const salir = (u: number) => 1 - (1 - u) ** 3;

registrarAnimacion('hecho', {
    nombre: 'hecho',
    que: 'un nudo que se cierra, una vez: los hilos se juntan, se atan y una luz corre del nudo a las puntas',
    para: 'algo que terminó bien: una tarea hecha, un mensaje que llegó, un hilo que cerró su trabajo',
    porque: 'terminar es atar: pasa una sola vez, se ve que cerró y queda quieto (no sigue moviéndose para pedir nada)',
    fps: 20,
    dura: 2.2,
    parametros: {
        hilos: { tipo: 'entero', de: 11, min: 3, max: 30, que: 'cuántos hilos se atan (en un panel)' },
        tinta: { tipo: 'tinta', de: 'exito', que: 'el color del nudo y de la luz' },
    },
    dibujar(g, t, p, h) {
        // llegar (0 a .65), anudar (.65 a 1), la luz que corre (1 a 1,8) y quieto
        const llega = salir(acotar(t / .65));
        const anuda = acotar((t - .65) / .35);
        const luz = acotar((t - 1) / .8);
        const nudo = anuda <= 0 ? (llega > .97 ? '╳' : '') : anuda < .45 ? '╳' : anuda < .8 ? '◇' : '◆';
        if (h.escala === 'fila') {
            const xc = Math.floor(g.cols / 2);
            const izq = llega * (xc - 1), der = g.cols - 1 - llega * (g.cols - 2 - xc);
            for (let x = 0; x < g.cols; x++) {
                if (x === xc) continue;
                if (x > izq && x < der) continue;
                const cabo = (x <= izq && x >= izq - 1) || (x >= der && x <= der + 1);
                // la luz que corre del nudo a las puntas, y lo que deja
                const d = Math.abs(x - xc) / (g.cols / 2);
                const ola = luz > 0 ? Math.exp(-(((d - luz * 1.15) / .12) ** 2)) : 0;
                if (ola > .25) g.poner(x, 0, '━', p.tinta, .45 + .55 * ola);
                else if (cabo && anuda < 1) g.poner(x, 0, x < xc ? '╴' : '╶', p.tinta, .7);
                else g.poner(x, 0, '─', anuda >= 1 ? p.tinta : 'tenue', .45);
            }
            if (nudo) g.poner(xc, 0, nudo, p.tinta, anuda < .8 ? .7 : 1);
            return;
        }
        // un panel: la gavilla. Cada hilo entra por un borde a su altura y va al nudo; `cintura` dice cuánto se juntaron
        // al medio (1, sueltos y derechos; 0, atados)
        const cx = Math.floor(g.cols / 2) + .5, cy = Math.floor(g.filas / 2) + .5;
        const n = p.hilos;
        const cintura = 1 - suave(0, 1, llega * .8 + anuda * .2);
        const margen = Math.max(.5, g.filas * .08);
        for (let i = 0; i < n; i++) {
            const o = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
            // la semilla corre un poco la altura de cada hilo y cuánto se curva: ninguna gavilla es igual a otra
            const yBorde = cy + o * (g.filas / 2 - margen) + (h.hash(i, 1) - .5) * (g.filas / Math.max(2, n)) * .8;
            const curvatura = 1.2 + h.hash(i, 2) * .7;
            // un temblor mientras están sueltos, que se apaga al atarse
            const suelto = (x: number) => (1 - anuda) * .35 * h.ruido(i * .7, x / 9, t * .8);
            const yDe = (x: number) => {
                const d = Math.min(1, Math.abs(x - cx) / (g.cols / 2));
                const w = cintura + (1 - cintura) * d ** curvatura;
                return cy + (yBorde - cy) * w + suelto(x) * w;
            };
            curva(0, g.cols, yDe, (x, y, letra) => {
                if (Math.abs(x + .5 - cx) < .6) return;
                const d = Math.abs(x + .5 - cx) / (g.cols / 2);
                const ola = luz > 0 && luz < 1 ? Math.exp(-(((d - luz * 1.1) / .1) ** 2)) : 0;
                const atado = anuda * (1 - d * .6);
                if (ola > .3) g.poner(x, y, letra, p.tinta, .5 + .5 * ola);
                else g.poner(x, y, letra, atado > .35 ? p.tinta : 'tenue', .25 + .3 * atado + .15 * (1 - d));
            });
        }
        // el nudo, con su amarre arriba y abajo
        const xn = Math.floor(cx), yn = Math.floor(cy);
        if (nudo) {
            g.poner(xn, yn, nudo, p.tinta, 1);
            if (anuda >= .8) { g.poner(xn, yn - 1, '╻', p.tinta, .7); g.poner(xn, yn + 1, '╹', p.tinta, .7); }
        }
    },
});
