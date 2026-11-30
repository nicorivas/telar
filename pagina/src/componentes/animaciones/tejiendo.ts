// Tejiendo: un hilo que trabaja. La lanzadera cruza de un lado al otro, frenando en los bordes como una de verdad, y
// detrás de ella queda la pasada nueva de la tela; al llegar, el batán la aprieta (un destello) y vuelve. La tela tiene
// su dibujo (rombos, sarga, kilim o bandas, de la semilla o elegido), en bandas de las tintas de su paleta.
// En una fila se ve la pasada que se teje: la lanzadera barre la fila y deja la pasada siguiente del dibujo. En un panel,
// el telar entero: la urdimbre que baja (la calada cambia en cada pasada), el batán, la lanzadera y la tela que crece
// hacia abajo, una pasada a la vez.

import { acotar, esIcono, fract, parametroLetras, SIGUE, registrarAnimacion, type Grilla, type Herramientas, type Letras, type Tinta } from '../animacion';
import { NOMBRES_PALETAS, PALETAS } from './comun';
import { DERECHA, IZQUIERDA, LLENADO, PUNTOS, ROMBOS } from './iconos';

/** Las letras de la tela en cada juego: el dibujo se piensa en las de la caja y los bloques, y cada juego las cambia por
 *  las suyas. Con íconos, lo que es marca (un rombo, un relleno, la lanzadera) pasa a ícono; los hilos siguen hilos. */
const CAMBIOS: Record<Letras, Readonly<Record<string, string>>> = {
    ascii: { '◆': '@', '▒': ':', '▓': '#', '░': '.', '═': '=', '╱': '/', '╲': '\\', '─': '-', '━': '=', '·': '.', '▶': '>', '◀': '<', '│': '|', '▀': '"' },
    bloques: {},
    iconos: { '◆': ROMBOS[2], '▒': LLENADO[4], '▓': LLENADO[8], '░': PUNTOS[0], '·': PUNTOS[1], '▶': DERECHA[4], '◀': IZQUIERDA[4] },
    mezcla: { '◆': ROMBOS[2], '▶': DERECHA[4], '◀': IZQUIERDA[4] },
};
/** La lanzadera: con íconos, una flecha entera (en dos celdas). */
const LANZADERA = new Set<string>([DERECHA[4], IZQUIERDA[4]]);

const MOTIVOS = ['rombos', 'kilim', 'sarga', 'bandas', 'semilla'] as const;
type Motivo = Exclude<typeof MOTIVOS[number], 'semilla'>;

/** Una celda de la tela: su letra, cuál de las tres tintas de la paleta y su luz. */
interface Punto { letra: string; banda: 0 | 1 | 2; luz: number }

/** El dibujo de la tela en la columna `x` de la pasada `k`. Cada motivo es una regla, no un dibujo: sirve para cualquier
 *  ancho y cualquier cantidad de pasadas. */
function tela(m: Motivo, x: number, k: number, h: Herramientas): Punto {
    // la semilla corre el dibujo y elige su tamaño: el mismo motivo, otra tela
    x += Math.floor(h.hash(2) * 24);
    k += Math.floor(h.hash(3) * 12);
    switch (m) {
        case 'rombos': {
            const W = [8, 10, 12][Math.floor(h.hash(4) * 3)], H = W / 2, fila = Math.floor(k / H);
            const xx = x + (fila % 2 ? W / 2 : 0);
            const u = (((xx % W) + W) % W) - W / 2 + .5, v = (((k % H) + H) % H) - H / 2 + .5;
            const d = Math.abs(u) / (W / 2) + Math.abs(v) / (H / 2);
            if (Math.abs(d - .95) < .3) return { letra: (u < 0) === (v < 0) ? '╱' : '╲', banda: 0, luz: 1 };
            if (d < .65) return { letra: d < .3 ? '◆' : '▒', banda: 1, luz: d < .3 ? 1 : .7 };
            return { letra: '─', banda: 2, luz: .45 };
        }
        case 'sarga': {
            const r = (((x + k) % 6) + 6) % 6;
            if (r < 2) return { letra: '╲', banda: 0, luz: r ? .7 : 1 };
            return { letra: r === 4 ? '─' : '·', banda: 2, luz: .45 };
        }
        case 'kilim': {
            const W = [10, 12, 14][Math.floor(h.hash(4) * 3)], H = W / 2, c = ((x % W) + W) % W, r = ((k % H) + H) % H;
            const diente = c < W / 2 ? c : W - 1 - c;
            if (diente === r) return { letra: c < W / 2 ? '╲' : '╱', banda: 0, luz: 1 };
            if (diente > r) return { letra: '▓', banda: 1, luz: .7 };
            return { letra: r === H - 1 ? '═' : '░', banda: 2, luz: .45 };
        }
        case 'bandas': {
            const ancho = 2 + Math.floor(h.hash(Math.floor(k / 4), 7) * 3);
            const b = Math.floor(k / ancho);
            const tipo = Math.floor(h.hash(b, 3) * 4);
            if (tipo === 0) return { letra: '═', banda: 0, luz: 1 };
            if (tipo === 1) return { letra: (x + b) % 4 === 0 ? '◆' : '─', banda: 1, luz: .7 };
            if (tipo === 2) return { letra: '▒', banda: 2, luz: .45 };
            return { letra: (x % 2) === (k % 2) ? '·' : '─', banda: 1, luz: .45 };
        }
    }
}

const suave = (u: number) => u * u * (3 - 2 * u);

registrarAnimacion('tejiendo', {
    nombre: 'tejiendo',
    que: 'la lanzadera cruza y deja la pasada nueva de la tela; el batán la aprieta y vuelve',
    para: 'un hilo trabajando (su agente piensa o hace): su fila, su vista mientras escribe',
    porque: 'trabajar es tejer: algo crece de a una pasada, con un ritmo que se ve y no apura',
    fps: 12,
    quieto: 2.35,
    parametros: {
        pasada: { tipo: 'numero', de: 1.6, min: .6, max: 5, paso: .1, que: 'segundos que tarda la lanzadera en cruzar' },
        motivo: { tipo: 'opcion', de: 'rombos', opciones: MOTIVOS, que: 'el dibujo de la tela (semilla: lo elige la semilla)' },
        paleta: { tipo: 'opcion', de: 'telar', opciones: NOMBRES_PALETAS, que: 'las tres tintas de la tela' },
        letras: parametroLetras('mezcla'),
    },
    dibujar(gr, t, p, h) {
        // cada letra, con las de su juego (la lanzadera, ancha)
        const cambio = CAMBIOS[p.letras as Letras] ?? CAMBIOS.bloques;
        const g = {
            cols: gr.cols, filas: gr.filas,
            poner: (x: number, y: number, l: string, tinta: Tinta, luz: number) => {
                const c = cambio[l] ?? l;
                // la lanzadera ancha tapa lo que viene después en su segunda celda
                if (gr.leer(x, y) === SIGUE && esIcono(gr.leer(x - 1, y))) return;
                if (LANZADERA.has(c)) gr.ponerAncho(c === IZQUIERDA[4] ? x - 1 : x, y, c, tinta, luz); else gr.poner(x, y, c, tinta, luz);
            },
        } satisfies Pick<Grilla, 'cols' | 'filas' | 'poner'>;
        const motivo: Motivo = p.motivo === 'semilla' ? (['rombos', 'kilim', 'sarga'] as const)[Math.floor(h.hash(1) * 3)] : p.motivo as Motivo;
        const paleta = PALETAS[p.paleta] ?? PALETAS.telar;
        const tinta = (k: number, banda: number): Tinta => paleta[(banda + Math.floor(k / 10)) % 3];
        const pase = Math.floor(t / p.pasada), u = fract(t / p.pasada);
        const ida = pase % 2 === 0;
        // la lanzadera: frena al llegar a cada borde (y se queda un momento: el batán)
        const viaje = acotar(u / .86);
        const x = Math.round(suave(viaje) * (g.cols + 1)) - 1;
        const en = ida ? x : g.cols - 1 - x;
        // el batán, al final de la pasada: baja, aprieta (un destello) y vuelve
        const batan = u > .86 ? Math.sin(Math.PI * (u - .86) / .14) : 0;
        const golpe = batan;
        const detras = (c: number) => (ida ? c < en : c > en);
        if (h.escala === 'fila') {
            for (let c = 0; c < g.cols; c++) {
                if (c === en) { g.poner(c, 0, ida ? '▶' : '◀', 'texto', 1); continue; }
                if (detras(c)) {
                    const d = Math.abs(c - en);
                    if (d <= 2 && viaje < 1) { g.poner(c, 0, '━', paleta[0], d === 1 ? 1 : .7); continue; }
                    // en una fila, la tela más quieta que en un panel: va junto a un nombre, no lo tapa
                    const q = tela(motivo, c, pase, h);
                    g.poner(c, 0, q.letra, tinta(pase, q.banda), Math.min(1, q.luz * .7 + golpe * .4));
                } else {
                    const q = tela(motivo, c, pase - 1, h);
                    g.poner(c, 0, q.letra, tinta(pase - 1, q.banda), q.luz * .3);
                }
            }
            return;
        }
        // un panel: urdimbre arriba, el batán, la calada con la lanzadera, la tela abajo y el enjulio
        const F = g.filas;
        const calada = Math.max(2, Math.min(F - 3, Math.round(F * .42)));
        const tela0 = calada + 1;
        // la urdimbre: un hilo cada dos columnas; los que suben en esta pasada, más claros
        for (let y = 0; y < calada; y++) for (let c = 1; c < g.cols; c += 2) {
            const sube = ((c >> 1) + pase) % 2 === 0;
            g.poner(c, y, '│', 'tenue', sube ? .7 : .25);
        }
        // el batán: una barra que baja a apretar la pasada al final y vuelve
        const yb = calada - 2 + Math.round(batan * 2);
        if (calada >= 3) for (let c = 0; c < g.cols; c++) g.poner(c, Math.min(calada, Math.max(0, yb)), '═', 'tenue', batan > .3 ? .7 : .45);
        // la pasada que se teje, en la calada
        for (let c = 0; c < g.cols; c++) {
            if (c === en && viaje < 1) { g.poner(c, calada, ida ? '▶' : '◀', 'texto', 1); continue; }
            if (detras(c)) {
                const q = tela(motivo, c, pase, h);
                g.poner(c, calada, Math.abs(c - en) <= 2 && viaje < 1 ? '━' : q.letra, tinta(pase, q.banda), Math.abs(c - en) <= 2 && viaje < 1 ? 1 : q.luz);
            } else if (c % 2) g.poner(c, calada, '│', 'tenue', .25);
        }
        // la tela ya tejida: la pasada de recién arriba, las viejas abajo (y más apagadas hacia el enjulio)
        for (let y = tela0; y < F - 1; y++) {
            const k = pase - 1 - (y - tela0);
            const lejos = (y - tela0) / Math.max(1, F - tela0);
            for (let c = 0; c < g.cols; c++) {
                const q = tela(motivo, c, k, h);
                g.poner(c, y, q.letra, tinta(k, q.banda), q.luz * (1 - .35 * lejos) + (y === tela0 ? golpe * .3 : 0));
            }
        }
        for (let c = 0; c < g.cols; c++) g.poner(c, F - 1, '▀', 'tenue', .45);
    },
});
