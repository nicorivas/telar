// Cortado: un hilo que se cortó. Al empezar, el hilo tenso tiembla y se rompe: los dos cabos saltan hacia atrás (con un
// rebote) y sueltan unas fibras; después quedan quietos, deshilachados, con un temblor apenas. En un panel, una cuerda de
// varias hebras que se corta: sus dos mitades se abren en abanico en la punta (como una cuerda deshilachada), las hebras
// cuelgan un poco y unas fibras caen en el hueco. Es lo inverso de «hecho», que junta y ata.

import { acotar, registrarAnimacion, suave } from '../animacion';
import { curva } from './comun';

/** Cuánto se abrió el corte (de 0 a 1, con su rebote) a los `t` segundos de cortarse. */
const abrir = (t: number) => (t <= 0 ? 0 : 1 - Math.exp(-t * 6) * Math.cos(t * 15));
const FIBRAS = '\'`,.·';
/** cuánto tiembla antes de cortarse (la tensión) */
const ANTES = .3;

registrarAnimacion('cortado', {
    nombre: 'cortado',
    que: 'un hilo que se corta: tiembla, salta, y sus cabos quedan abiertos y deshilachados',
    para: 'un error, una máquina desconectada, un hilo que se cayó',
    porque: 'un error es algo que se rompió: se ve dónde, y el resto queda quieto, esperando el arreglo',
    fps: 15,
    quieto: 3,
    parametros: {
        corte: { tipo: 'numero', de: .5, min: .15, max: .85, paso: .05, que: 'dónde se corta (de un borde al otro)' },
        hebras: { tipo: 'entero', de: 9, min: 3, max: 24, que: 'cuántas hebras tiene la cuerda (en un panel)' },
        fibras: { tipo: 'numero', de: .6, min: 0, max: 1, paso: .05, que: 'cuánto se deshilacha' },
        tinta: { tipo: 'tinta', de: 'peligro', que: 'el color del corte' },
    },
    dibujar(g, t, p, h) {
        const tc = t - ANTES;
        const a = abrir(tc);
        const tension = tc < 0 ? suave(0, ANTES, t) : 0;
        // el chispazo del corte: las fibras que vuelan en el primer momento
        const chispa = tc < 0 ? 0 : 1 - acotar(tc / .7);
        if (h.escala === 'fila') {
            const xc = g.cols * p.corte;
            const hueco = Math.max(3, g.cols * .14) * a;
            // los cabos tiemblan apenas, cada uno a su ritmo
            const izq = xc - hueco / 2 + .4 * h.ruido(1, .5, t / 2.3) * a;
            const der = xc + hueco / 2 + .4 * h.ruido(2, .5, t / 2.1) * a;
            for (let x = 0; x < g.cols; x++) {
                const c = x + .5;
                // antes de cortarse, tenso: la letra gruesa, y más clara cerca de donde se va a cortar
                if (tc < 0) { g.poner(x, 0, Math.abs(c - xc) < 2 + tension * 3 && (x + Math.floor(t * 30)) % 2 ? '━' : '─', Math.abs(c - xc) < 3 ? p.tinta : 'tenue', .45 + .4 * tension * Math.exp(-Math.abs(c - xc) / 4)); continue; }
                const eco = .2 * Math.exp(-tc * 2) * Math.max(0, Math.sin(Math.abs(c - xc) * .8 - tc * 20));
                if (c < izq - 1) g.poner(x, 0, '─', 'tenue', .45 + eco);
                else if (c < izq) g.poner(x, 0, '╴', p.tinta, .7);
                else if (c > der + 1) g.poner(x, 0, '─', 'tenue', .45 + eco);
                else if (c > der) g.poner(x, 0, '╶', p.tinta, .7);
            }
            if (tc < 0) return;
            // las fibras sueltas en el hueco: unas que se quedan (deshilachado) y las del chispazo
            const n = Math.round(2 + 3 * p.fibras);
            for (let i = 0; i < n; i++) {
                const lado = i % 2 ? 1 : -1;
                const salto = Math.floor(t * 2.5 + h.hash(i, 9) * 3);
                const d = .8 + h.hash(i, salto) * 1.6 * p.fibras;
                const x = lado < 0 ? izq + d - .5 : der - d + .5;
                if (x > izq && x < der) g.poner(x, 0, FIBRAS[Math.floor(h.hash(i, salto, 2) * FIBRAS.length)], p.tinta, .45 + .3 * h.hash(i, salto, 3));
            }
            if (chispa > 0) for (let i = 0; i < 4; i++) {
                const x = xc + (i - 1.5) * (1.2 + (1 - chispa) * 3);
                g.poner(x, 0, i % 2 ? '·' : '*', p.tinta, chispa);
            }
            return;
        }
        // un panel: la cuerda, al medio, de lado a lado. Cada hebra tiene su lugar en la cuerda (o, de -1 a 1); cerca del
        // corte se abren en abanico y cuelgan
        const xc = g.cols * p.corte, cy = Math.floor(g.filas / 2) + .5;
        const n = p.hebras;
        const grosor = Math.min(1.2, g.filas * .1);
        const hueco = Math.max(4, g.cols * .1) * a;
        const abanico = Math.min(g.filas * .36, 1 + n * .45) * a;
        const largo = Math.max(6, g.cols * .2);
        for (let i = 0; i < n; i++) {
            const o = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
            const caida = .4 + h.hash(i, 1) * .8;
            // cada mitad: desde su borde hasta su punta, abriéndose al llegar
            for (const lado of [-1, 1] as const) {
                const punta = xc + lado * hueco / 2 + lado * .3 * h.ruido(i * .5, lado, t / 2.6) * a;
                const yDe = (x: number) => {
                    const cerca = lado < 0 ? suave(punta - largo, punta, x) : suave(punta + largo, punta, x);
                    const abre = cerca * cerca;
                    const temblor = tc < 0 ? Math.sin(x * 1.7 + t * 50 + i) * .12 * tension : 0;
                    // se abren en abanico y cuelgan: todas caen un poco hacia la punta, las de abajo más
                    return cy + o * (grosor + abanico * .75 * abre) + caida * abanico * (.55 + .35 * o) * abre ** 1.6 + temblor
                        + .25 * abre * h.ruido(i * .9, x / 5, t / 3) * a;
                };
                const desde = lado < 0 ? 0 : Math.ceil(punta), hasta = lado < 0 ? Math.floor(punta) : g.cols;
                if (tc < 0) { if (lado > 0) continue; curva(0, g.cols, yDe, (x, y, letra) => g.poner(x, y, letra, Math.abs(x - xc) < 3 ? p.tinta : 'tenue', .45 + .4 * tension * Math.exp(-Math.abs(x - xc) / 3))); continue; }
                curva(desde, hasta, yDe, (x, y, letra) => {
                    const lejos = Math.abs(x + .5 - punta);
                    const roja = lejos < 2.5;
                    g.poner(x, y, roja ? letra : letra, roja ? p.tinta : 'tenue', roja ? .7 : .3 + .25 * (1 - Math.abs(o)));
                });
                // la punta de cada hebra: una fibra que se mueve
                if (h.hash(i, lado + 5) < .35 + .65 * p.fibras) {
                    const salto = Math.floor(t * 1.2 + h.hash(i, lado + 7) * 5);
                    const x = punta + lado * (.5 + h.hash(i, salto) * 1.2 * p.fibras);
                    g.poner(x, yDe(punta) - .5 + (h.hash(i, salto, 1) - .5), FIBRAS[Math.floor(h.hash(i, salto, 2) * FIBRAS.length)], p.tinta, .45);
                }
            }
        }
        // las fibras que caen en el hueco, despacio
        if (tc >= 0) {
            const m = Math.round(3 + 6 * p.fibras);
            for (let i = 0; i < m; i++) {
                const v = .5 + h.hash(i, 21) * .8;
                const y = cy + ((tc * v * .9 + h.hash(i, 22) * g.filas) % (g.filas / 2 + 1));
                const x = xc + (h.hash(i, 20) - .5) * hueco * .9 + Math.sin(tc * .9 + i) * .8;
                g.poner(x, y, FIBRAS[i % FIBRAS.length], p.tinta, .25 + .25 * h.hash(i, 23));
            }
        }
        // las chispas del corte
        if (chispa > 0) for (let i = 0; i < Math.round(g.filas * .8); i++) {
            const ang = h.hash(i, 30) * Math.PI * 2, r = (1 - chispa) * (2 + h.hash(i, 31) * 5);
            g.poner(xc + Math.cos(ang) * r * 2, cy + Math.sin(ang) * r, i % 3 ? '·' : '*', p.tinta, chispa);
        }
    },
});
