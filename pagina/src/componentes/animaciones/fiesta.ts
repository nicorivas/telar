// Fiesta: una tarea hecha, cerrada de un golpe. Es un gesto en tres tiempos, como el de quien cierra una tapa:
//
// 1. **la anticipación** (RECOGE): el nudo de la izquierda se recoge una celda hacia atrás, tenue, un instante;
// 2. **el tajo**: una luz sale del nudo y cruza la línea acelerando (cada vez más rápida, con su estela más larga), hasta
//    **el golpe** (GOLPE) en el otro extremo: la línea entera destella, el nudo se ata (✓), de los dos puntos salta una
//    estrella de trazos y un puñado de chispas, y la línea suelta las suyas a lo largo;
// 3. **el rebote**: las chispas vuelan hacia arriba y a los lados, caen con su peso y se apagan; la línea tachada se apaga
//    mientras la fila se cierra (CIERRA, en web/fiesta.ts y media/css/fiesta.css). Al final no queda nada: la fila ya no
//    está.
//
// En un panel, la línea va en su fila `linea` y las chispas saltan por encima y por debajo de ella: así la usa la página,
// en una capa más alta que la fila que sobresale de ella (web/fiesta.ts). En una fila sola, las chispas corren a lo largo
// de la línea. El cuadro quieto («reducir movimiento») es el de después del golpe: la línea tachada, el ✓ y las chispas en
// el aire.
//
// La pide «tareas» (vistas/dashboard/lista-tareas.ts) sobre la fila que se va al marcarla hecha (web/fiesta.ts, con su
// sonido, web/sonido.ts, que golpea en el mismo instante); hecho.ts es su prima quieta: un nudo que se cierra, para lo que
// terminó sin que nadie lo celebre.

import { acotar, esIcono, parametroLetras, registrarAnimacion, trazo, type Grilla, type Herramientas, type Letras, type Tinta } from '../animacion';
import { PALETAS } from './comun';
import { ESTRELLAS, PUNTOS } from './iconos';

/** El ✓ de la página (web/iconos.ts, I.hecha): el nudo atado, con íconos. */
const VISTO = '\u{eab2}';

/** Los tiempos del gesto, en segundos desde que empieza: los mismos para la animación, el CSS de la fila
 *  (media/css/fiesta.css) y el sonido (web/sonido.ts). */
export const TIEMPOS = {
    /** el nudo se recoge hasta aquí; después sale el tajo */
    RECOGE: .09,
    /** el golpe: el tajo llega al final, la línea destella y el nudo se ata */
    GOLPE: .25,
    /** la fila se empieza a cerrar (y la línea a apagarse) */
    CIERRA: .5,
    /** cuánto dura todo (las últimas chispas se apagan) */
    DURA: 1.05,
} as const;
const { RECOGE, GOLPE, CIERRA, DURA } = TIEMPOS;

/** Las letras de cada juego: el tajo (la cabeza y lo que deja), el nudo (de suelto a atado) y las chispas, de la recién
 *  nacida a la que se apaga (con su estela y su ceniza). */
interface Juego {
    cabeza: string; tajo: string; nudo: readonly string[]; chispas: readonly string[]; estela: string; ceniza: string;
    /** cuántas de las primeras letras de una chispa van enteras (un ícono del tamaño de la página, en dos celdas) */
    enteras?: number;
}
const JUEGOS: Record<Letras, Juego> = {
    ascii: { cabeza: '=', tajo: '-', nudo: ['x', 'X', '#'], chispas: ['*', '+', '\'', '.'], estela: '.', ceniza: '.' },
    bloques: { cabeza: '━', tajo: '─', nudo: ['╳', '◇', '◆'], chispas: ['◆', '◇', '•', '·'], estela: '·', ceniza: '˙' },
    iconos: { cabeza: '━', tajo: '─', nudo: ['╳', '◇', VISTO], chispas: [ESTRELLAS[5], ESTRELLAS[4], ESTRELLAS[1], PUNTOS[1]], estela: '·', ceniza: ESTRELLAS[0], enteras: 2 },
    // las letras para el tajo y el nudo, los íconos para lo que brilla: la chispa recién nacida es una estrella entera, que
    // se vuelve un destello, un rombo y un punto
    mezcla: { cabeza: '━', tajo: '─', nudo: ['╳', '◇', VISTO], chispas: [ESTRELLAS[4], ESTRELLAS[1], '◆', '•', '·', '˙'], estela: '·', ceniza: '˙', enteras: 2 },
};

/** Los colores de la fiesta: el éxito primero, después los del tema que alegran. */
const FIESTA: readonly Tinta[] = ['exito', 'acento', 'atencion', 'agente', 'remoto', 'titulo'];

/** Cuánto lleva el tajo (0 a 1) a los `t` segundos: sale lento y acelera hasta el golpe (no frena). */
const avance = (t: number) => acotar((t - RECOGE) / (GOLPE - RECOGE)) ** 2.4;
/** Cuántas columnas por segundo corre la cabeza, por cada columna de largo: la derivada de `avance`. */
const rapidez = (t: number) => { const s = acotar((t - RECOGE) / (GOLPE - RECOGE)); return 2.4 * s ** 1.4 / (GOLPE - RECOGE); };

/** Las chispas caen con este peso (filas por segundo al cuadrado): una celda es el doble de alta que ancha. */
const PESO = 95;

registrarAnimacion('fiesta', {
    nombre: 'fiesta',
    que: 'el nudo se recoge, un tajo de luz acelera por la línea y golpea: destella, se ata (✓) y saltan chispas que caen',
    para: 'una tarea marcada hecha en «tareas»: la fila que se va, con su sonido de cierre',
    porque: 'cerrar algo merece un gesto con peso: anticipación, golpe y rebote se sienten como cerrar de verdad, y en un '
        + 'segundo se fue sin frenar la siguiente',
    fps: 30,
    dura: DURA,
    // el de después del golpe: la línea tachada, el ✓ y las chispas en el aire (en el último ya no hay línea, solo la
    // ceniza: la fila se fue)
    quieto: .42,
    parametros: {
        chispas: { tipo: 'entero', de: 26, min: 4, max: 80, que: 'cuántas chispas saltan del golpe (y la mitad del ✓)' },
        linea: { tipo: 'numero', de: .45, min: 0, max: 1, paso: .05, que: 'en un panel, a qué altura va la línea (0 arriba, 1 abajo)' },
        margen: { tipo: 'entero', de: 0, min: 0, max: 20, que: 'en un panel, columnas a cada lado sin línea (donde las chispas caen)' },
        paleta: { tipo: 'opcion', de: 'fiesta', opciones: ['fiesta', ...Object.keys(PALETAS)], que: 'los colores de las chispas' },
        tinta: { tipo: 'tinta', de: 'exito', que: 'el color del tajo y del nudo' },
        letras: parametroLetras('mezcla'),
    },
    dibujar(g, t, p, h) {
        const J = JUEGOS[p.letras as Letras] ?? JUEGOS.mezcla;
        const colores: readonly Tinta[] = p.paleta === 'fiesta' ? FIESTA : PALETAS[p.paleta] ?? FIESTA;
        const fila = h.escala === 'fila';
        const y0 = fila ? 0 : filaDeLinea(p.linea, g.filas);
        const m = fila ? 0 : Math.min(p.margen, Math.floor((g.cols - 6) / 2));
        // el nudo, a la izquierda (donde la fila tiene su estado); la línea, de ahí al final; el golpe, en el final
        const xn = m + Math.min(1, g.cols - 1), x0 = xn + 1, xe = Math.max(x0, g.cols - 1 - m), largo = xe - x0;
        const L: Lugar = { xn, x0, xe, largo, y0, fila, colores, J, h, tinta: p.tinta };
        linea(g, t, L);
        nudo(g, t, L);
        if (t >= GOLPE) { estallido(g, t - GOLPE, xe, y0, fila, p.tinta, 1); estallido(g, t - GOLPE, xn, y0, fila, p.tinta, -1); }
        // las chispas: las del golpe, las del nudo (la mitad), unas pocas que suelta la cabeza del tajo al pasar y, en un
        // panel, las que salta la línea entera al destellar (la mitad: saltos cortos, a lo largo de ella)
        const n = Math.max(1, Math.round(p.chispas * (fila ? Math.min(1.5, g.cols / 60) : Math.min(1.6, Math.max(.7, g.cols / 80)))));
        const delNudo = Math.max(3, Math.round(n / 2)), alPasar = Math.max(2, Math.round(n / 3));
        for (let i = 0; i < n; i++) chispa(g, t, i, 'golpe', L);
        for (let i = 0; i < delNudo; i++) chispa(g, t, 1000 + i, 'nudo', L);
        for (let i = 0; i < alPasar; i++) chispa(g, t, 2000 + i, 'tajo', L);
        if (!fila) for (let i = 0; i < delNudo; i++) chispa(g, t, 3000 + i, 'linea', L);
    },
});

interface Lugar {
    xn: number; x0: number; xe: number; largo: number; y0: number; fila: boolean; colores: readonly Tinta[]; J: Juego;
    h: Herramientas; tinta: Tinta;
}

/** La línea: antes del golpe, la cabeza que acelera con su estela (más larga cuanto más rápido va: lo que se movió en un
 *  cuadro); en el golpe, entera y blanca un instante; después, del color del tajo, que se apaga mientras la fila se cierra. */
function linea(g: Grilla, t: number, l: Lugar): void {
    const { x0, xe, largo, y0, J, tinta } = l;
    if (t < RECOGE) return;
    if (t < GOLPE) {
        const cabeza = x0 + avance(t) * largo;
        const estela = Math.max(2, rapidez(t) * largo / 30 * 1.8);
        for (let x = x0; x <= Math.min(xe, cabeza + .5); x++) {
            const d = cabeza - x;
            if (d < .8) g.poner(x, y0, J.cabeza, 'texto', 1);
            else if (d < estela) g.poner(x, y0, J.cabeza, tinta, 1 - .5 * d / estela);
            else g.poner(x, y0, J.tajo, tinta, .45);
        }
        return;
    }
    const k = t - GOLPE;
    // el destello: la línea entera, blanca, dos cuadros; después del color del tajo, gruesa, y se aquieta en la fina
    const [letra, color, luz] = k < .07 ? [J.cabeza, 'texto' as Tinta, 1]
        : k < .2 ? [J.cabeza, tinta, 1]
            : t < CIERRA ? [J.tajo, tinta, .7 - .25 * acotar((t - GOLPE - .2) / (CIERRA - GOLPE - .2))]
                : [J.tajo, tinta, .45 - .45 * acotar((t - CIERRA) / .12)];
    if (luz < .2) return;
    for (let x = x0; x <= xe; x++) g.poner(x, y0, letra, color, luz);
}

/** El nudo: suelto; se recoge una celda hacia atrás (la anticipación); vuelve cuando sale el tajo; se ata en el golpe
 *  (un instante antes, a medio atar) y queda hasta que la línea se apaga. */
function nudo(g: Grilla, t: number, l: Lugar): void {
    const { xn, y0, J, tinta } = l;
    if (t > CIERRA + .12) return;
    if (t < RECOGE) {
        const recogido = t > .025;
        g.poner(recogido ? Math.max(0, xn - 1) : xn, y0, J.nudo[0], tinta, recogido ? .45 : .7);
        return;
    }
    const letra = t < GOLPE - .035 ? J.nudo[0] : t < GOLPE ? J.nudo[1] : J.nudo[2];
    const luz = t < GOLPE ? .7 : t < CIERRA ? 1 : .45;
    const color = t >= GOLPE && t < GOLPE + .07 ? 'texto' : tinta;
    // atado, en un panel, el ✓ entero (del tamaño de la página), tapando el comienzo de la línea
    if (!l.fila && t >= GOLPE && esIcono(letra)) g.ponerAncho(xn, y0, letra, color, luz);
    else g.poner(xn, y0, letra, color, luz);
}

/** La estrella del golpe: trazos cortos que salen del punto en todas direcciones (hacia `lado`, más largos) y se apagan en
 *  un instante. En una fila, solo a lo largo de ella. */
function estallido(g: Grilla, k: number, x: number, y: number, fila: boolean, tinta: Tinta, lado: number): void {
    const vida = .16;
    if (k >= vida) return;
    const f = k / vida, r = 1 + f * 4.5, luz = 1 - f * .8;
    const rayos = fila ? [[-1, 0], [1, 0]] : [[-lado, 0], [-lado, -1], [0, -1], [lado, -1], [-lado, 1], [lado, 0]];
    for (const [dx, dy] of rayos) {
        // una celda es el doble de alta que ancha: lo vertical corre la mitad
        const px = x + dx * r, py = y + dy * r * .45;
        if (Math.round(px) === x && Math.round(py) === y) continue;
        g.poner(px, py, fila ? '·' : trazo(dx, dy), f < .35 ? 'texto' : tinta, luz);
    }
}

/** Una chispa: de dónde sale, cuándo, hacia dónde va y cuánto vive, todo de la semilla. Sin estado: su lugar es una
 *  función de `t`. Las del golpe saltan hacia arriba y sobre todo hacia atrás (de donde vino el tajo); las del nudo,
 *  hacia arriba y hacia adelante; las del tajo, cortas, al paso de la cabeza. En un panel caen con su peso y dejan un
 *  punto detrás (su estela); en una fila corren a lo largo. */
function chispa(g: Grilla, t: number, i: number, de: 'golpe' | 'nudo' | 'tajo' | 'linea', l: Lugar): void {
    const { h } = l;
    const u = h.hash(i, 1), w = h.hash(i, 2), z = h.hash(i, 7);
    let xb: number, nace: number, vx: number, vy: number, vida: number;
    if (de === 'tajo') {
        // nacen donde pasa la cabeza (en la segunda mitad, cuando ya corre)
        const s = .45 + u * .5;
        xb = l.x0 + s ** 2.4 * l.largo;
        nace = RECOGE + s * (GOLPE - RECOGE);
        vx = 4 + w * 14;
        vy = -(6 + z * 10);
        vida = .2 + h.hash(i, 3) * .2;
    } else if (de === 'linea') {
        xb = l.x0 + (.06 + u * .88) * l.largo;
        nace = GOLPE + .02 + h.hash(i, 6) * .06;
        vx = (w < .5 ? -1 : 1) * (2 + h.hash(i, 5) * 10);
        vy = -(7 + z * 9);
        vida = .35 + h.hash(i, 3) * .25;
    } else if (de === 'golpe') {
        xb = l.xe;
        nace = GOLPE + h.hash(i, 6) * .03;
        // tres de cada cuatro hacia atrás; las otras siguen el impulso, un poco
        vx = w < .75 ? -(6 + u * 40) : 4 + u * 14;
        vy = -(14 + z * 16);
        vida = .55 + h.hash(i, 3) * .25;
    } else {
        xb = l.xn;
        nace = GOLPE + h.hash(i, 6) * .04;
        vx = w < .2 ? -(3 + u * 6) : 4 + u * 26;
        vy = -(12 + z * 15);
        vida = .5 + h.hash(i, 3) * .28;
    }
    // ninguna vive más allá del final
    vida = Math.min(vida, DURA - .02 - nace);
    const a = t - nace;
    if (a < 0) return;
    const color = l.colores[Math.floor(h.hash(i, 4) * l.colores.length) % l.colores.length];
    const donde = (q: number) => {
        // frenan con el aire a lo ancho; a lo alto, suben y caen con su peso
        const x = xb + vx * q * (1 - q / (2.6 * vida));
        const y = l.fila ? l.y0 : l.y0 + vy * q + PESO * q * q / 2;
        return [x, y] as const;
    };
    if (a > vida) {
        // la ceniza: en el último cuadro, una de cada cuatro del golpe queda tenue donde se apagó (lo que deja la fiesta,
        // quieta en el catálogo; en la página, la capa ya se fue)
        if (t < DURA - .001 || de !== 'golpe' || h.hash(i, 8) >= .25) return;
        const [xv, yv] = donde(vida);
        const xc = acotar(Math.round(xv), 0, g.cols - 1), yc = acotar(Math.round(yv), 0, g.filas - 1);
        if (g.leer(xc, yc) === ' ') g.poner(xc, yc, l.J.ceniza, color, .25);
        return;
    }
    const [x, y] = donde(a);
    const f = a / vida;
    const etapa = Math.min(l.J.chispas.length - 1, Math.floor(f * l.J.chispas.length));
    const letra = l.J.chispas[etapa];
    // titilan: la luz baja con la edad y sube y baja con su fase
    const luz = (1 - f * .6) * (.85 + .15 * Math.cos(a * 40 + i));
    // la estela: dónde estaba un cuadro y medio antes, si es otra celda y no tapa la línea
    if (!l.fila && a > .05 && f < .8) {
        const [xa, ya] = donde(a - .05);
        const mismo = Math.round(xa) === Math.round(x) && Math.round(ya) === Math.round(y);
        if (!mismo && g.leer(xa, ya) === ' ') g.poner(xa, ya, l.J.estela, color, luz * .5);
    }
    // en la línea misma, una chispa no tapa el tajo salvo que vaya encima de él (al nacer)
    if (!l.fila && Math.round(y) === l.y0 && a > .06 && g.leer(x, y) !== ' ') return;
    if (!l.fila && etapa < (l.J.enteras ?? 0)) g.ponerAncho(x, y, letra, color, luz);
    else g.poner(x, y, letra, color, luz);
}

/** Dónde va la línea en un panel de `filas` (su fila, de arriba abajo): para alinearla con la de la fila (web/fiesta.ts). */
export const filaDeLinea = (linea: number, filas: number): number => Math.round(acotar(linea) * (filas - 1));
