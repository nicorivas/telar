// La trama: una tela que respira, para el fondo de un panel grande (una portada, la ventana de mundos, el «bienvenido»).
// Es una tela de cara de trama, como un kilim: cada fila es una pasada (─) que corre de lado a lado, y la urdimbre (│)
// asoma cada cuatro columnas donde la amarra, según el ligamento (sarga: en diagonal; tafetán: alternado; raso: casi
// nunca). El dibujo es un ikat: la trama se tiñe antes de tejerse, así que los rombos salen con los bordes corridos,
// pasada a pasada; y se deforma despacio, como una tela al viento, con un brillo que la recorre.
// Con dos capas, la tela lisa queda atrás (lenta: solo su brillo) y adelante va solo el dibujo, que se deforma: con
// íconos, cuentas bordadas sobre los hilos.

import { fract, parametroLetras, registrarAnimacion, suave, type Letras, type Tinta } from '../animacion';
import { ASPECTO, NOMBRES_PALETAS, PALETAS } from './comun';
import { PUNTOS, ROMBOS, TEXTURAS } from './iconos';

/** Las letras de la tela: la trama, la urdimbre donde amarra, y el dibujo (el centro de un rombo, su anillo, su borde). */
interface Juego { trama: string; urdimbre: string; centro: string; anillo: string; borde: string }
const JUEGOS: Record<Letras, Juego> = {
    ascii: { trama: '-', urdimbre: '|', centro: '#', anillo: '=', borde: '~' },
    bloques: { trama: '─', urdimbre: '│', centro: '━', anillo: '━', borde: '━' },
    iconos: { trama: TEXTURAS[0], urdimbre: '│', centro: ROMBOS[2], anillo: ROMBOS[1], borde: PUNTOS[1] },
    mezcla: { trama: '─', urdimbre: '│', centro: ROMBOS[2], anillo: ROMBOS[1], borde: '━' },
};
/** Las de la tela lisa de atrás: los hilos, puntos (la tela de lejos) o una trama de puntos en grupo. */
const FONDO: Record<string, { trama: string; urdimbre: string }> = {
    hilos: { trama: '─', urdimbre: '│' },
    puntos: { trama: '·', urdimbre: '˙' },
    texturas: { trama: TEXTURAS[0], urdimbre: TEXTURAS[1] },
};

/** Una pasada de la tela lisa: la trama de lado a lado, y la urdimbre donde amarra; con su brillo. */
function telaLisa(g: { poner(x: number, y: number, l: string, t: Tinta, luz: number): void; cols: number }, y: number, t: number,
    lig: string, brillo: boolean, trama: string, urdimbre: string, tinta: Tinta): void {
    for (let x = 0; x < g.cols; x++) {
        const sheen = brillo ? .5 + .5 * Math.sin(x * ASPECTO * .08 - y * .14 + t * .45) : .5;
        if (x % URDIMBRE === URDIMBRE - 1 && amarra(lig, Math.floor(x / URDIMBRE), y)) g.poner(x, y, urdimbre, tinta, .25 + .2 * sheen);
        else g.poner(x, y, trama, tinta, .3 + .25 * sheen);
    }
}

const LIGAMENTOS = ['sarga', 'tafetan', 'raso'] as const;
/** cada cuántas columnas va un hilo de la urdimbre */
const URDIMBRE = 4;

/** Si en la pasada `y` el hilo de urdimbre `u` va arriba (la amarra). */
function amarra(lig: string, u: number, y: number): boolean {
    if (lig === 'tafetan') return (u + y) % 2 === 0;
    if (lig === 'raso') return (((u * 2 + y) % 5) + 5) % 5 === 0;
    return (((u + y) % 3) + 3) % 3 === 0;
}

registrarAnimacion('trama', {
    nombre: 'trama',
    que: 'una tela que respira: un ikat de cara de trama, con sus rombos de bordes corridos que se deforman despacio',
    para: 'el fondo de un panel grande: una portada, la ventana de mundos, el «bienvenido»',
    porque: 'telar es tejer: el fondo es la tela misma, con un dibujo que no se repite igual y no distrae',
    fps: 6,
    quieto: 12,
    parametros: {
        ligamento: { tipo: 'opcion', de: 'sarga', opciones: LIGAMENTOS, que: 'cómo amarra la urdimbre: sarga (en diagonal), tafetán (alternado), raso (casi nunca)' },
        motivo: { tipo: 'numero', de: 1, min: .4, max: 3, paso: .1, que: 'el tamaño de los rombos' },
        deriva: { tipo: 'numero', de: 1, min: 0, max: 3, paso: .1, que: 'cuánto se deforma el dibujo' },
        paleta: { tipo: 'opcion', de: 'telar', opciones: NOMBRES_PALETAS, que: 'las tintas del teñido' },
        brillo: { tipo: 'si', de: true, que: 'el brillo que recorre la tela' },
        letras: parametroLetras('mezcla'),
    },
    fondo: {
        que: 'la tela lisa, que solo brilla',
        fps: 3, mezcla: 'encima', velocidad: .5, luz: .8, juegos: ['hilos', 'puntos', 'texturas'],
        dibujar(g, t, p) {
            const f = FONDO[p.fondoletras] ?? FONDO.hilos;
            for (let y = 0; y < g.filas; y++) telaLisa(g, y, t, p.ligamento, p.brillo, f.trama, f.urdimbre, p.fondotinta);
        },
    },
    dibujar(g, t, p, h) {
        const J = JUEGOS[p.letras as Letras] ?? JUEGOS.bloques;
        // con la tela atrás, aquí solo el dibujo
        const solo = h.capas === 2;
        const pal = PALETAS[p.paleta] ?? PALETAS.telar;
        const S = 8 * p.motivo;
        const tt = t / 22;
        // en una fila, una cinta: la pasada que cruza los rombos por el medio
        const y0 = 0;
        for (let y = 0; y < g.filas; y++) {
            const yy = y + y0;
            // el ikat: cada pasada se tiñó un poco corrida de la anterior
            const corrida = (h.hash(yy, 1) - .5) * .06;
            for (let x = 0; x < g.cols; x++) {
                const sheen = p.brillo ? .5 + .5 * Math.sin(x * ASPECTO * .08 - yy * .14 + t * .45) : .5;
                if (!solo && x % URDIMBRE === URDIMBRE - 1 && amarra(p.ligamento, Math.floor(x / URDIMBRE), yy)) {
                    g.poner(x, y, J.urdimbre, 'tenue', .25 + .2 * sheen);
                    continue;
                }
                // el dibujo, deformado por el viento
                let X = x * ASPECTO / S, Y = yy / S;
                X += h.fbm(X * .45, Y * .45, tt, 2) * .2 * p.deriva + corrida;
                Y += h.fbm(X * .45 + 9.3, Y * .45 - 4.1, tt, 2) * .16 * p.deriva;
                const fila = Math.floor(Y + .5);
                const u = fract(X + (fila % 2 ? .5 : 0)) - .5, v = fract(Y + .5) - .5;
                const d = Math.abs(u) + Math.abs(v);
                // las cuentas (íconos) van en celdas alternadas, corridas una de cada pasada a la otra (como un tejido de
                // mostacilla): entre una y otra se ve el hilo
                const cuenta = J.centro !== '━' && J.centro !== '#' && (x + yy) % 2 === 1;
                let tinta: Tinta, luz: number, letra = J.trama;
                if (cuenta && d < .47) { if (solo) continue; tinta = 'tenue'; luz = .3 + .25 * sheen * suave(.3, .5, d); }
                else if (d < .2) { tinta = pal[0]; luz = .7 + .3 * sheen; letra = J.centro; }
                else if (d < .32) { tinta = pal[1]; luz = .5 + .35 * sheen; letra = J.anillo; }
                else if (Math.abs(d - .42) < .05) { tinta = pal[2]; luz = .5 + .25 * sheen; letra = J.borde; }
                else if (solo) continue;
                else { tinta = 'tenue'; luz = .3 + .25 * sheen * suave(.3, .5, d); }
                g.poner(x, y, letra, tinta, luz);
            }
        }
    },
});
