// Los campos y sus aspectos: una animación que, en vez de dibujar celda a celda, dice cuánta luz hay en cada punto (de 0
// a 1), y un aspecto que convierte esa luz en letras. Los dos son independientes: cualquier campo se ve con cualquier
// aspecto, y el aspecto es el parámetro `letras` de siempre, con más opciones.
//
//   registrarCampo('luna', {
//       que: 'una luna', para: 'un ejemplo', fps: 8, letras: 'tramado',
//       campo: (t, p, h, caja) => (x, y) => 1 - Math.hypot(x - Math.sin(t), y) / (caja.alto * .4),
//   });
//
// · **El lugar** va en líneas, desde el centro de la caja: una unidad mide lo mismo hacia el lado que hacia abajo (una
//   letra es la mitad de ancha), así que un círculo sale redondo. `caja` trae el ancho y el alto en esa medida.
// · **La celda fina**: los aspectos de imprenta parten cada celda en puntos casi cuadrados. En un panel, 2 × 4 (una letra
//   braille, que web/animaciones.ts pinta como cuadrados, no con la letra); en una fila, 2 × 2 (las de cuadrantes, ▚ ▙,
//   que Menlo sí trae). Ahí es donde un campo se lee como luz y volumen.
// · **El puntero** tuerce el campo como una lente antes de medirlo (`doblez`): sirve para todos sin que lo sepan.
// · **Lo que cuesta** es medir el campo. Se mide en dos puntos por celda y lo del medio se interpola; uno con bordes
//   nítidos pide todos los puntos (`fino`).

import { acotar, esTinta, nivel, registrarAnimacion, TINTAS, type Animacion, type DefAnimacion, type DefFondo, type Grilla, type Herramientas, type Parametro, type Tinta, type ValoresDe, type ValoresFondo } from './animacion';
import { ASPECTO } from './animaciones/comun';
import { PUNTOS } from './animaciones/iconos';

// ── los aspectos ──

/** Los aspectos: con qué se dibuja la luz de un campo (el parámetro `letras`). */
export const ASPECTOS = ['ascii', 'bloques', 'iconos', 'mezcla', 'trazos', 'tramado', 'difusion', 'semitono', 'grabado'] as const;
export type Aspecto = typeof ASPECTOS[number];
/** Qué es cada uno, en pocas palabras (el catálogo). */
export const QUE_ASPECTO: Readonly<Record<Aspecto, string>> = {
    ascii: 'letras, de la más tenue a la más llena',
    bloques: 'celdas llenas, con cuatro luces',
    iconos: 'puntos que crecen, como un tablero de luces',
    mezcla: 'letras en la sombra y tramado en la luz',
    trazos: 'el contorno, con una raya por celda',
    tramado: 'puntos en orden (la matriz de Bayer)',
    difusion: 'puntos sueltos (difusión de error, Atkinson)',
    semitono: 'puntos de imprenta, más gordos con más luz',
    grabado: 'líneas de buril, más anchas con más luz',
};

/** Las letras braille, por su dibujo: el bit `i` es el punto de la columna `i >> 2` y la fila `i & 3`. */
const FINAS4 = Array.from({ length: 256 }, (_, b) => {
    let c = 0;
    for (let i = 0; i < 8; i++) if (b >> i & 1) c |= [0x01, 0x02, 0x04, 0x40, 0x08, 0x10, 0x20, 0x80][i];
    return c ? String.fromCharCode(0x2800 + c) : ' ';
});
/** Las de cuadrantes: el bit `i` es el punto de la columna `i >> 1` y la fila `i & 1`. */
const FINAS2 = [' ', '▘', '▖', '▌', '▝', '▀', '▞', '▛', '▗', '▚', '▄', '▙', '▐', '▜', '▟', '█'];
/** Si una letra es una celda fina de 2 × 4, y cuáles de sus puntos van: el bit `i`, la columna `i >> 2` y la fila `i & 3`
 *  (-1 si no lo es). */
export function puntosFinos(c: string): number {
    const k = c.charCodeAt(0) - 0x2800;
    if (!(k >= 0 && k < 256)) return -1;
    return (k & 7) | (k >> 3 & 8) | (k << 1 & 0x70) | (k & 0x80);
}

const LADO = 8;
/** La matriz de Bayer de 8 × 8: el umbral de cada punto, entre 0 y 1, repartidos lo más parejo posible. */
export const BAYER: Float32Array = (() => {
    let m = [[0]];
    while (m.length < LADO) {
        const n = m.length;
        m = Array.from({ length: n * 2 }, (_, y) => Array.from({ length: n * 2 }, (__, x) =>
            4 * m[y % n][x % n] + [[0, 2], [3, 1]][y < n ? 0 : 1][x < n ? 0 : 1]));
    }
    return Float32Array.from(m.flat(), v => (v + .5) / (LADO * LADO));
})();
/** El semitono: una trama de puntos a 45°, con el umbral más bajo al centro de cada uno. */
const SEMITONO: Float32Array = Float32Array.from({ length: LADO * LADO }, (_, i) => {
    const x = i % LADO + .5, y = Math.floor(i / LADO) + .5, k = 2 * Math.PI / LADO;
    return .03 + .94 * (.5 - .25 * (Math.cos((x + y) * k) + Math.cos((x - y) * k)));
});

/** La rampa de letras, de la más tenue a la más llena. */
const RAMPA = [...' .:-=+*#%@'];

// ── el campo ──

/** La luz de un punto (en líneas, desde el centro de la caja): de 0 a 1 (lo que se pase se acota). */
export type Luz = (x: number, y: number) => number;
/** Un campo en un instante: su luz y, si quiere, la tinta de cada celda según su luz (sin ella, la del parámetro
 *  `tinta`, o el acento). */
export interface Campo { luz: Luz; tinta?: (luz: number, x: number, y: number) => Tinta }
/** El tamaño de la caja, en líneas (`ancho` son columnas por lo que mide una letra). */
export interface Caja { ancho: number; alto: number; cols: number; filas: number }

/** Los parámetros que se agregan solos a un campo. */
export interface ValoresCampo { letras: string; contraste: number; doblez: number }

export interface DefCampo<P extends Record<string, Parametro>> extends Omit<DefAnimacion<P>, 'dibujar' | 'campo'> {
    /** el campo del instante `t`: se arma una vez por cuadro, y su `luz` se llama miles de veces */
    campo(t: number, p: ValoresDe<P> & ValoresCampo, h: Herramientas, caja: Caja): Luz | Campo;
    /** el aspecto de fábrica */
    letras: Aspecto;
    /** los aspectos con que no se lee, que no se ofrecen */
    sin?: readonly Aspecto[];
    /** cuánto lo tuerce el puntero de fábrica (1, si no lo dice) */
    doblez?: number;
    /** si se mide en cada punto fino (una figura de bordes nítidos), en vez de interpolar */
    fino?: boolean;
}

// lo que se reusa de un cuadro al otro: las medidas del campo, los puntos finos y la luz de cada celda
type Medidas = Float32Array<ArrayBuffer>;
let nodos: Medidas = new Float32Array(0), finos: Medidas = new Float32Array(0), celdas: Medidas = new Float32Array(0);
const conLugar = (b: Medidas, n: number): Medidas => (b.length >= n ? b : new Float32Array(n));

/** El campo torcido por el puntero: cerca de él, girado y agrandado como con una lente. */
function doblado(luz: Luz, h: Herramientas, caja: Caja, doblez: number): Luz {
    const q = h.puntero;
    if (!q || !(doblez > 0)) return luz;
    const px = (q.x - caja.cols / 2) * ASPECTO, py = q.y - caja.filas / 2;
    const R = h.escala === 'fila' ? 2.5 : acotar(caja.alto * .22, 3, 9), f0 = q.fuerza * doblez;
    return (x, y) => {
        const dx = x - px, dy = y - py, d = (dx * dx + dy * dy) / (R * R);
        if (d > 7) return luz(x, y);
        const f = f0 * Math.exp(-d), a = 1.5 * f, e = 1 - .45 * Math.min(1.6, f), c = Math.cos(a) * e, s = Math.sin(a) * e;
        return luz(px + dx * c - dy * s, py + dx * s + dy * c) + .22 * f;
    };
}

/** Medir un campo: los puntos finos (`sx` × `sy` por celda, en `finos`) y la luz media de cada celda (en `celdas`). */
function medir(luz: Luz, g: Grilla, caja: Caja, sx: number, sy: number, fino: boolean, contraste: number): void {
    const { cols, filas } = g, W = cols * sx, H = filas * sy;
    finos = conLugar(finos, W * H);
    celdas = conLugar(celdas, cols * filas);
    const x0 = -caja.ancho / 2, y0 = -caja.alto / 2;
    const tono = (v: number) => { const c = (v - .5) * contraste + .5; return c > 0 ? (c < 1 ? c : 1) : 0; };
    if (fino || sy !== 4) {
        for (let j = 0, i = 0; j < H; j++) {
            const y = y0 + (j + .5) / sy;
            for (let k = 0; k < W; k++) finos[i++] = tono(luz(x0 + (k + .5) / sx * ASPECTO, y));
        }
    } else {
        // en las esquinas de cada media celda; entre medio, un punto fino queda a un cuarto o a tres cuartos
        const A = cols + 1, B = filas * 2 + 1;
        nodos = conLugar(nodos, A * B);
        for (let j = 0, i = 0; j < B; j++) for (let k = 0; k < A; k++) nodos[i++] = tono(luz(x0 + k * ASPECTO, y0 + j / 2));
        for (let j = 0; j < H; j++) {
            const a = (j >> 1) * A, v = j & 1 ? .75 : .25, u = 1 - v;
            for (let k = 0, i = j * W; k < cols; k++) {
                const izq = nodos[a + k] * u + nodos[a + k + A] * v, der = nodos[a + k + 1] * u + nodos[a + k + 1 + A] * v;
                finos[i++] = izq * .75 + der * .25;
                finos[i++] = izq * .25 + der * .75;
            }
        }
    }
    for (let y = 0; y < filas; y++) for (let x = 0; x < cols; x++) {
        let s = 0;
        for (let b = 0; b < sy; b++) for (let a = 0, i = (y * sy + b) * W + x * sx; a < sx; a++) s += finos[i + a];
        celdas[y * cols + x] = s / (sx * sy);
    }
}

/** La luz (su nivel) de una celda de puntos finos: ya hay más puntos donde hay más luz, así que baja solo en la sombra. */
const nivelFino = (v: number): number => (v > .5 ? 0 : v > .3 ? 1 : v > .14 ? 2 : 3);

/** Dibujar un campo en una grilla con un aspecto. */
export function dibujarCampo(g: Grilla, c: Luz | Campo, h: Herramientas, o: { letras: string; tinta: Tinta; contraste?: number; doblez?: number; fino?: boolean }): void {
    const campo: Campo = typeof c === 'function' ? { luz: c } : c;
    const aspecto = (ASPECTOS as readonly string[]).includes(o.letras) ? o.letras as Aspecto : 'tramado';
    const { cols, filas } = g, caja: Caja = { ancho: cols * ASPECTO, alto: filas, cols, filas };
    const sx = 2, sy = h.escala === 'fila' ? 2 : 4, W = cols * sx, H = filas * sy;
    medir(doblado(campo.luz, h, caja, o.doblez ?? 1), g, caja, sx, sy, !!o.fino, o.contraste ?? 1);
    // el paso de una tinta o de una luz a la otra, también en trama: si no, se ve el escalón
    const trama = (x: number, y: number) => (BAYER[(y & 7) * LADO + (x & 7)] - .5) * .14;
    const deTinta = (v: number, x: number, y: number) => {
        const t = campo.tinta?.(v, (x + .5 - cols / 2) * ASPECTO, y + .5 - filas / 2) ?? o.tinta;
        return Math.max(0, TINTAS.indexOf(t));
    };
    const poner = (x: number, y: number, letra: string, v: number, k: number) => {
        const i = y * cols + x;
        g.letras[i] = letra;
        g.tintas[i] = deTinta(v + trama(x, y), x, y);
        g.niveles[i] = k;
    };
    if (aspecto === 'ascii' || aspecto === 'bloques' || aspecto === 'iconos') {
        for (let y = 0; y < filas; y++) for (let x = 0; x < cols; x++) {
            const v = celdas[y * cols + x];
            // los íconos, en celdas alternadas y corridas de una fila a la otra: quedan a la misma distancia hacia todos lados
            if (v < .06 || (aspecto === 'iconos' && (x + y) % 2)) continue;
            if (aspecto === 'bloques') { poner(x, y, '█', v, nivel(v * v * .8 + v * .25)); continue; }
            const r = aspecto === 'ascii' ? RAMPA : PUNTOS;
            const l = r[Math.min(r.length - 1, Math.floor(v * r.length))];
            if (l !== ' ') poner(x, y, l, v, nivel(.2 + v));
        }
        return;
    }
    if (aspecto === 'trazos') {
        // la raya va a lo largo del contorno: atravesada al lado hacia donde crece la luz
        for (let y = 0; y < filas; y++) for (let x = 0; x < cols; x++) {
            const en = (a: number, b: number) => celdas[acotar(y + b, 0, filas - 1) * cols + acotar(x + a, 0, cols - 1)];
            const dx = (en(1, 0) - en(-1, 0)) / ASPECTO, dy = en(0, 1) - en(0, -1), m = Math.hypot(dx, dy);
            if (m < .16) continue;
            const a = Math.abs(dx), b = Math.abs(dy);
            poner(x, y, b > a * 2 ? '─' : a > b * 1.2 ? '│' : dx * dy > 0 ? '╱' : '╲', en(0, 0), nivel(.2 + m * 1.1));
        }
        return;
    }
    if (aspecto === 'difusion') {
        // Atkinson: a cada vecino que falta, un octavo de lo que sobró (y dos octavos se pierden: más contraste)
        for (let j = 0; j < H; j++) for (let k = 0; k < W; k++) {
            const i = j * W + k, v = finos[i], si = v >= .5 ? 1 : 0, e = (v - si) / 8;
            finos[i] = si;
            if (k + 1 < W) finos[i + 1] += e;
            if (k + 2 < W) finos[i + 2] += e;
            if (j + 1 < H) { if (k > 0) finos[i + W - 1] += e; finos[i + W] += e; if (k + 1 < W) finos[i + W + 1] += e; }
            if (j + 2 < H) finos[i + W + W] += e;
        }
    }
    const letras = sy === 4 ? FINAS4 : FINAS2, umbral = aspecto === 'semitono' ? SEMITONO : BAYER;
    for (let y = 0; y < filas; y++) for (let x = 0; x < cols; x++) {
        const v = celdas[y * cols + x];
        if (v < .012) continue;
        if (aspecto === 'mezcla' && v < .3) {
            const l = RAMPA[Math.min(RAMPA.length - 1, Math.floor(v * 3.2 * RAMPA.length))];
            if (l !== ' ') poner(x, y, l, v, nivel(.2 + v * 1.4));
            continue;
        }
        let b = 0;
        for (let a = 0, bit = 0; a < sx; a++) for (let c2 = 0; c2 < sy; c2++, bit++) {
            const k = x * sx + a, j = y * sy + c2, f = finos[j * W + k];
            const u = aspecto === 'difusion' ? .5
                : aspecto === 'grabado' ? Math.abs((((j + k * .5 + f * 3) / 6) % 1) * 2 - 1) * .94 + .05
                    : umbral[(j & 7) * LADO + (k & 7)];
            if (f > u) b |= 1 << bit;
        }
        if (b) poner(x, y, letras[b], v, nivelFino(v + trama(x, y)));
    }
}

const ayudaLetras = (cuales: readonly Aspecto[]) => `con qué se dibuja la luz: ${cuales.map(a => `${a} (${QUE_ASPECTO[a]})`).join(', ')}`;

/** Registrar una animación que se dibuja de un campo. Se le agregan solos `letras` (el aspecto), `contraste` y `doblez`. */
export function registrarCampo<P extends Record<string, Parametro>>(clave: string, def: DefCampo<P>): Animacion {
    const { campo, letras, sin = [], fino, doblez = 1, ...resto } = def;
    const cuales = ASPECTOS.filter(a => !sin.includes(a));
    const parametros = {
        ...(def.parametros ?? {}),
        letras: { tipo: 'opcion', de: letras, opciones: cuales, que: ayudaLetras(cuales) },
        contraste: { tipo: 'numero', de: 1, min: .4, max: 3, paso: .1, que: 'cuánto se separan la luz y la sombra' },
        doblez: { tipo: 'numero', de: doblez, min: 0, max: 2, paso: .1, que: 'cuánto lo tuerce el puntero (0, nada)' },
    } satisfies Record<string, Parametro>;
    return registrarAnimacion(clave, {
        ...resto as unknown as Omit<DefAnimacion, 'dibujar'>, parametros, campo: true,
        dibujar(g, t, p, h) {
            const v = p as unknown as ValoresDe<P> & ValoresCampo;
            const caja: Caja = { ancho: g.cols * ASPECTO, alto: g.filas, cols: g.cols, filas: g.filas };
            const { tinta } = p as unknown as Record<string, unknown>;
            dibujarCampo(g, campo(t, v, h, caja), h, { letras: v.letras, contraste: v.contraste, doblez: v.doblez, fino, tinta: esTinta(tinta) ? tinta : 'acento' });
        },
    });
}

/** La capa de atrás de una animación, dibujada de un campo (su parámetro `fondoletras` son los aspectos que diga). */
export function fondoDeCampo<P extends Record<string, Parametro>>(def: Omit<DefFondo<P>, 'dibujar' | 'juegos'> & {
    juegos: readonly Aspecto[]; campo(t: number, p: ValoresDe<P> & ValoresFondo, h: Herramientas, caja: Caja): Luz | Campo;
}): DefFondo<P> {
    const { campo, ...resto } = def;
    return {
        ...resto,
        dibujar(g, t, p, h) {
            const caja: Caja = { ancho: g.cols * ASPECTO, alto: g.filas, cols: g.cols, filas: g.filas };
            dibujarCampo(g, campo(t, p, h, caja), h, { letras: p.fondoletras, tinta: p.fondotinta });
        },
    };
}
