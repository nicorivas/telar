// Bordado: una enredadera que se borda punto a punto. Atrás, la tela de bordar (la de punto de cruz: una grilla de
// agujeros, tenue, que apenas brilla); adelante, las puntadas, que caen entre los agujeros como en la tela de verdad (la
// capa de adelante va corrida media celda). La aguja avanza por el tallo y, al pasar, borda sus hojas y sus flores;
// cuando la enredadera está entera queda un momento, se desvanece y empieza otra (otra semilla de la misma).
// Nace de las dos capas: un fondo quieto y una figura que crece encima.

import { esIcono, parametroLetras, registrarAnimacion, suave, type Grilla, type Herramientas, type Letras, type Tinta } from '../animacion';
import { NOMBRES_PALETAS, PALETAS } from './comun';

import { FLORES, HILO, HOJAS, PUNTOS } from './iconos';

/** Una puntada: dónde, qué (el tallo, una hoja, una flor) y en qué orden se borda. */
interface Puntada { x: number; y: number; que: 0 | 1 | 2 }

/** Las letras de cada juego: la puntada del tallo, la de una hoja y la de una flor (y la aguja). */
interface Juego { tallo: string; hoja: string; flor: string; centro: string; aguja: string; ancha: boolean }
const JUEGOS: Record<Letras, Juego> = {
    ascii: { tallo: 'x', hoja: 'v', flor: '*', centro: 'o', aguja: '/', ancha: false },
    bloques: { tallo: '×', hoja: '╳', flor: '✕', centro: '◆', aguja: '╱', ancha: false },
    iconos: { tallo: HILO.cruz, hoja: HOJAS[5], flor: FLORES[1], centro: FLORES[2], aguja: HILO.aguja, ancha: true },
    mezcla: { tallo: '×', hoja: HOJAS[5], flor: FLORES[1], centro: FLORES[2], aguja: HILO.aguja, ancha: true },
};

/** Las puntadas de la enredadera número `n` en una tela de `cols` × `filas`, en el orden en que se bordan: el tallo de
 *  izquierda a derecha, ondulando, y cada hoja o flor cuando la aguja pasa por su base. Pura: de la semilla y `n`. */
function enredadera(cols: number, filas: number, n: number, h: Herramientas): Puntada[] {
    const r = h.azar(n * 977 + 13);
    const fila = filas === 1;
    // una onda larga y suave (de dos o tres vueltas a lo ancho), que no sube más de media fila por columna
    const medio = (filas - 1) / 2, alto = fila ? 0 : Math.max(1, Math.min(filas * .22, cols * .03));
    const f1 = (2 + r() * 1.5) * Math.PI * 2 / Math.max(20, cols) / 2, f2 = f1 * (2.2 + r()), fase = r() * 6.28;
    const y = (x: number) => medio + alto * (.75 * Math.sin(x * f1 + fase) + .25 * Math.sin(x * f2 + fase * 2.3));
    const out: Puntada[] = [];
    const vistas = new Set<number>();
    const poner = (x: number, yy: number, que: 0 | 1 | 2) => {
        const X = Math.round(x), Y = Math.round(yy);
        if (X < 0 || Y < 0 || X >= cols || Y >= filas || vistas.has(Y * cols + X)) return;
        vistas.add(Y * cols + X);
        out.push({ x: X, y: Y, que });
    };
    let proxima = 3 + Math.floor(r() * 4), lado = r() < .5 ? -1 : 1;
    for (let x = 0; x < cols; x++) {
        const y0 = y(x);
        poner(x, y0, 0);
        // donde sube o baja más de una fila entre dos columnas, el tallo no se corta: una puntada en medio
        const y1 = y(x + 1);
        for (let k = 1; k < Math.abs(Math.round(y1) - Math.round(y0)); k++) poner(x, Math.round(y0) + Math.sign(y1 - y0) * k, 0);
        if (x < proxima) continue;
        proxima = x + (fila ? 4 : 5) + Math.floor(r() * 5);
        if (fila) { poner(x + 1, 0, r() < .3 ? 2 : 1); x++; continue; }
        // una hoja: dos o tres puntadas en diagonal, hacia un lado y el otro; una flor cada tanto, al final de un tallito
        const flor = r() < .28;
        const largo = flor ? 3 : 2 + Math.floor(r() * 2);
        for (let k = 1; k <= largo; k++) poner(x + k * .6, y0 + lado * k, k === largo ? (flor ? 2 : 1) : 0);
        if (flor) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) poner(x + largo * .6 + dx, y0 + lado * largo + dy, 2);
        lado = -lado;
    }
    return out;
}

// la última enredadera calculada (es la misma en cada cuadro hasta que empieza otra)
let guardada: { k: string; p: Puntada[] } | undefined;

registrarAnimacion('bordado', {
    nombre: 'bordado',
    que: 'una enredadera que se borda punto a punto sobre la tela de bordar, con sus hojas y sus flores',
    para: 'un trabajo largo que avanza (un hilo que lleva rato, un despliegue): un panel, o su fila',
    porque: 'lo que se hace de a poco también se ve crecer: cada puntada queda, y al final hay una figura',
    fps: 10,
    // enredadera entera, antes de desvanecerse
    quieto: 17.5,
    parametros: {
        ritmo: { tipo: 'numero', de: 14, min: 4, max: 40, paso: 1, que: 'qué tan rápido borda (una enredadera tarda 220 / ritmo segundos)' },
        paleta: { tipo: 'opcion', de: 'bosque', opciones: NOMBRES_PALETAS, que: 'las tintas: el tallo, las hojas, las flores' },
        letras: parametroLetras('mezcla'),
    },
    fondo: {
        que: 'la tela de bordar: su grilla de agujeros, que apenas brilla',
        fps: 2, mezcla: 'corrida', velocidad: .5, luz: .6, juegos: ['puntos', 'anillos', 'ascii'],
        dibujar(g, t, p, h) {
            const agujero = p.fondoletras === 'anillos' ? PUNTOS[0] : p.fondoletras === 'ascii' ? '.' : '·';
            for (let y = 0; y < g.filas; y++) for (let x = 0; x < g.cols; x++) {
                const brillo = .5 + .5 * h.ruido(x / 14, y / 6, t / 6);
                g.poner(x, y, agujero, p.fondotinta, .25 + .4 * brillo);
            }
        },
    },
    dibujar(g, t, p, h) {
        const J = JUEGOS[p.letras as Letras] ?? JUEGOS.mezcla;
        const pal = PALETAS[p.paleta] ?? PALETAS.bosque;
        const tinta: Tinta[] = [pal[0], pal[1], pal[2]];
        // el ciclo: bordar, quedarse 3 s, desvanecerse 2 s; y otra
        const k0 = `${h.semilla}|${g.cols}|${g.filas}`;
        const vuelta = (n: number) => {
            const k = `${k0}|${n}`;
            if (guardada?.k !== k) guardada = { k, p: enredadera(g.cols, g.filas, n, h) };
            return guardada.p;
        };
        // todas las vueltas duran lo mismo, en cualquier tamaño: 220 puntadas a su ritmo (una enredadera de más o de menos
        // puntadas va más rápido o más lento)
        const T = 220 / p.ritmo, D = T + 5;
        const n = Math.floor(Math.max(0, t) / D), u = Math.max(0, t) - n * D;
        const ps = vuelta(n), ritmo = ps.length / T, hechas = Math.min(ps.length, Math.floor(u * ritmo));
        const apaga = 1 - suave(T + 3, T + 5, u);
        dibujarPuntadas(g, ps, hechas, J, tinta, apaga, u * ritmo - hechas);
    },
});

function dibujarPuntadas(g: Grilla, ps: Puntada[], hechas: number, J: Juego, tinta: Tinta[], apaga: number, fraccion: number): void {
    const letra = [J.tallo, J.hoja, J.flor];
    for (let i = 0; i < hechas; i++) {
        const q = ps[i];
        // lo recién bordado brilla, y se asienta
        const reciente = Math.max(0, 1 - (hechas - i) / 12);
        const centro = q.que === 2 && i + 4 < ps.length && ps[i + 1]?.que === 2 && ps[i - 1]?.que !== 2;
        const l = centro ? J.centro : letra[q.que];
        // una hoja o una flor de íconos, entera (que se lea); la puntada del tallo, chica
        if (q.que && esIcono(l) && g.filas > 1) g.ponerAncho(q.x, q.y, l, tinta[q.que], (.6 + .4 * reciente) * apaga);
        else g.poner(q.x, q.y, l, tinta[q.que], (.55 + .45 * reciente) * apaga);
    }
    // la aguja, delante de la última puntada, mientras borda
    if (hechas < ps.length && apaga > .99) {
        const q = ps[hechas];
        if (J.ancha) g.ponerAncho(q.x, q.y - (g.filas > 1 ? 1 : 0), J.aguja, 'texto', .7 + .3 * fraccion);
        else g.poner(q.x, q.y - (g.filas > 1 ? 1 : 0), J.aguja, 'texto', .7 + .3 * fraccion);
    }
}
