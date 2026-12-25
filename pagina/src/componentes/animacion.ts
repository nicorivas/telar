// El motor de animaciones: una animación es una función pura del tiempo, del tamaño (columnas × filas, en letras) y de sus
// parámetros, que llena una grilla de celdas. Cada celda lleva una letra, una tinta (un token de color del tema:
// `acento`, `tenue`, `exito`…, nunca un hex) y una luz (de 0 a 1: cuánto se ve esa tinta). Todo aquí es puro, sin DOM: lo
// anima web/animaciones.ts (con el latido de la página, solo lo que se ve) y lo prueba pruebas/animaciones.mjs.
//
//   registrarAnimacion('marea', {
//       que: 'una marea de puntos', para: 'un fondo', fps: 8,
//       parametros: { alto: { tipo: 'numero', de: .5, min: .1, max: 1, paso: .05 } },
//       dibujar(g, t, p, h) {
//           for (let x = 0; x < g.cols; x++) for (let y = 0; y < g.filas; y++)
//               if (h.ruido(x / 9, y / 4, t / 3) > 1 - p.alto) g.poner(x, y, '·', 'acento');
//       },
//   });
//
// · **Paramétrica**: cada animación declara sus parámetros (tipo, rango, de fábrica, qué es), y todas llevan además
//   `semilla` (la misma semilla, el mismo dibujo) y `velocidad` (cuánto corre su reloj). `valores` lee lo que llegue (un
//   número escrito como texto en un `data-*`, uno fuera de rango) y da siempre algo que sirve.
// · **Procedural**: las herramientas (`h`) traen azar con semilla, ruido de Perlin con semilla (`ruido`, `fbm`) y un
//   `hash` de coordenadas; nada de cuadros dibujados a mano.
// · **Dos escalas**: una fila (`filas` = 1, el alto de una fila de lista, ancho variable) y un panel (N × M). `h.escala`
//   dice cuál; la misma función dibuja las dos, o declara solo las que tienen sentido (`escalas`).
// · **El tiempo**: `t` son segundos de su reloj, ya multiplicados por la velocidad. Una de una sola vez (`dura`: un
//   nudo que se cierra) se detiene en su último cuadro. Con «reducir movimiento» se muestra el cuadro de `quieto` (uno
//   elegido por bello, no un hueco).
// · **El ritmo**: `fps`, el de cada una (8 a 15 bastan para letras): la función se llama solo cuando cambia el cuadro.
// · **Íconos**: una celda puede llevar un ícono de la letra de íconos de la página (`animaciones/iconos.ts`): con `poner`,
//   chico, del ancho de una letra; con `ponerAncho`, del tamaño de la página, en dos celdas.
// · **Un campo**: en vez de dibujar celda a celda, una animación puede dar cuánta luz hay en cada punto, y el motor la
//   dibuja con el aspecto que se elija (letras, bloques, tramado, semitono…): componentes/campo.ts, `registrarCampo`.
// · **El puntero**: si el elemento lo pide (`data-puntero`), `h.puntero` dice dónde está y con cuánta fuerza. Entra como
//   un dato más (`Puntero`), así que el mismo puntero en el mismo instante da el mismo cuadro.
// · **Dos capas**: una animación puede traer una capa de atrás (`fondo`: un campo tenue y lento) además de la suya (la
//   figura, más brillante y más rápida), cada una con su tinta, su velocidad, sus letras y su ritmo. Se componen de tres
//   maneras (`mezcla`): `encima` (las dos letras en la misma celda, la de atrás más tenue), `mascara` (la de atrás solo
//   donde la de adelante no tiene nada) y `corrida` (la de adelante corrida media celda: cae entre las de atrás).

// ── las tintas y la luz ──

/** Las tintas: los tokens semánticos del tema (tokens.css). `heredada` es la del texto que la rodea (un mundo, una fila). */
export const TINTAS = ['texto', 'tenue', 'apagado', 'acento', 'titulo', 'exito', 'atencion', 'peligro', 'remoto', 'agente', 'heredada'] as const;
export type Tinta = typeof TINTAS[number];
/** El token de cada tinta (lo que pone media/css/animaciones.css). */
export const TOKEN: Record<Tinta, string> = {
    texto: '--texto', tenue: '--texto-tenue', apagado: '--texto-apagado', acento: '--acento', titulo: '--titulo', exito: '--exito',
    atencion: '--atencion', peligro: '--peligro', remoto: '--remoto', agente: '--agente', heredada: 'currentColor',
};
/** Las luces que se dibujan: una celda con luz 0,6 va con la segunda. Cuatro, para que las letras del mismo color se
 *  junten en tramos largos (menos DOM) y se lea como grabado, no como degradé. */
export const LUCES = [1, .7, .45, .25] as const;
/** El nivel (0 a 3) de una luz entre 0 y 1. */
export const nivel = (luz: number): number => (luz >= .85 ? 0 : luz >= .575 ? 1 : luz >= .35 ? 2 : 3);
const INDICE_TINTA = new Map<string, number>(TINTAS.map((t, i) => [t, i]));
/** Si un texto es una tinta. */
export const esTinta = (x: unknown): x is Tinta => typeof x === 'string' && INDICE_TINTA.has(x);

// ── los íconos ──

/** Si una letra es un ícono de la letra de íconos de la página (media/css/iconos.css: Codicons y los de Nerd Fonts, en la
 *  zona privada de Unicode). En una celda se dibuja chico, del ancho de una letra (la mitad de su tamaño: un ícono mide
 *  dos letras de la página); con `ponerAncho`, entero, en dos celdas. */
export const esIcono = (c: string): boolean => {
    const k = c.charCodeAt(0);
    return (k >= 0xe000 && k <= 0xf8ff) || (k >= 0xd800 && k <= 0xdbff && (c.codePointAt(0) ?? 0) >= 0xf0000);
};
/** Lo que queda en la celda de la derecha de un ícono ancho: no se dibuja (el ícono ya la ocupa). Sin un ícono a su
 *  izquierda, es un blanco. */
export const SIGUE = '\u2060';

// ── la grilla ──

/** La grilla de un cuadro: `cols` × `filas` celdas, cada una con su letra, su tinta y su nivel de luz. Se reusa de un
 *  cuadro al otro (`limpiar`), así que dibujar no crea basura. */
export class Grilla {
    readonly letras: string[];
    readonly tintas: Uint8Array;
    readonly niveles: Uint8Array;
    constructor(readonly cols: number, readonly filas: number) {
        const n = Math.max(0, cols * filas);
        this.letras = Array<string>(n).fill(' ');
        this.tintas = new Uint8Array(n);
        this.niveles = new Uint8Array(n);
    }
    limpiar(): void {
        this.letras.fill(' ');
        this.tintas.fill(0);
        this.niveles.fill(0);
    }
    dentro(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.cols && y < this.filas; }
    /** Poner una letra en (x, y) (se redondean), con su tinta y su luz (de 0 a 1). Fuera de la grilla, nada. */
    poner(x: number, y: number, letra: string, tinta: Tinta = 'texto', luz = 1): void {
        x = Math.round(x); y = Math.round(y);
        if (x < 0 || y < 0 || x >= this.cols || y >= this.filas) return;
        const i = y * this.cols + x;
        this.letras[i] = letra;
        this.tintas[i] = INDICE_TINTA.get(tinta) ?? 0;
        this.niveles[i] = nivel(luz);
    }
    /** Un ícono entero, del tamaño de la página: ocupa su celda y la de la derecha. En la última columna, chico. */
    ponerAncho(x: number, y: number, icono: string, tinta: Tinta = 'texto', luz = 1): void {
        x = Math.round(x); y = Math.round(y);
        this.poner(x, y, icono, tinta, luz);
        if (x < 0 || y < 0 || x + 1 >= this.cols || y >= this.filas) return;
        const i = y * this.cols + x + 1;
        this.letras[i] = SIGUE;
        this.tintas[i] = this.tintas[i - 1];
        this.niveles[i] = this.niveles[i - 1];
    }
    /** Si en la celda `i` (su índice) va un ícono ancho: un ícono con `SIGUE` a su derecha, en la misma fila. */
    ancho(i: number): boolean {
        return this.letras[i + 1] === SIGUE && (i + 1) % this.cols !== 0 && esIcono(this.letras[i]);
    }
    /** Lo mismo que otra grilla del mismo tamaño. */
    copiar(o: Grilla): void {
        for (let i = 0; i < this.letras.length; i++) this.letras[i] = o.letras[i];
        this.tintas.set(o.tintas);
        this.niveles.set(o.niveles);
    }
    /** Toda la grilla con menos luz (por `f`, de 0 a 1): la capa de atrás. */
    atenuar(f: number): void {
        if (f >= .999) return;
        for (let i = 0; i < this.niveles.length; i++) this.niveles[i] = nivel(LUCES[this.niveles[i]] * f);
    }
    /** Borrar una celda. */
    borrar(x: number, y: number): void {
        x = Math.round(x); y = Math.round(y);
        if (this.dentro(x, y)) this.letras[y * this.cols + x] = ' ';
    }
    leer(x: number, y: number): string { x = Math.round(x); y = Math.round(y); return this.dentro(x, y) ? this.letras[y * this.cols + x] : ''; }
    tinta(x: number, y: number): Tinta { x = Math.round(x); y = Math.round(y); return this.dentro(x, y) ? TINTAS[this.tintas[y * this.cols + x]] : 'texto'; }
    luz(x: number, y: number): number { x = Math.round(x); y = Math.round(y); return this.dentro(x, y) ? LUCES[this.niveles[y * this.cols + x]] : 0; }
    /** Las letras, una línea por fila (sin tintas). */
    texto(): string {
        const ls: string[] = [];
        for (let y = 0; y < this.filas; y++) ls.push(this.letras.slice(y * this.cols, (y + 1) * this.cols).join(''));
        return ls.join('\n');
    }
}

/** La clase de cada par tinta · nivel (media/css/animaciones.css): `c3` es la tinta 3 (acento), `k2` su tercera luz. */
const CLASES = TINTAS.flatMap((_, t) => LUCES.map((__, k) => `c${t}${k ? ` k${k}` : ''}`));

/** Una fila de la grilla en HTML: tramos de la misma tinta y luz, cada uno en un `<i>`; los blancos van sueltos o dentro
 *  del tramo abierto (no se ven: no cortan un tramo). Un ícono chico va en un tramo `ic` (a la mitad de su tamaño: ahí
 *  un blanco son dos, para que mida una letra); uno ancho, en el tramo de las letras, y su `SIGUE` no se escribe. */
export function filaHtml(g: Grilla, y: number): string {
    let h = '', abierto = -1;
    const desde = y * g.cols, CHICO = CLASES.length;
    for (let x = 0; x < g.cols; x++) {
        const i = desde + x, c = g.letras[i];
        if (c === SIGUE && x > 0 && esIcono(g.letras[i - 1])) continue;
        if (c === ' ' || c === SIGUE) { h += abierto >= CHICO ? '  ' : ' '; continue; }
        const chico = esIcono(c) && !g.ancho(i);
        const k = g.tintas[i] * LUCES.length + g.niveles[i] + (chico ? CHICO : 0);
        if (k !== abierto) { if (abierto >= 0) h += '</i>'; h += `<i class="${CLASES[k % CHICO]}${chico ? ' ic' : ''}">`; abierto = k; }
        h += c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '&' ? '&amp;' : c;
    }
    if (abierto >= 0) h += '</i>';
    return h;
}

// ── el azar y el ruido, con semilla ──

/** Números entre 0 y 1, siempre los mismos para la misma semilla (mulberry32). */
export function azar(semilla: number): () => number {
    let a = semilla >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Un número entre 0 y 1 para unas coordenadas enteras y una semilla: el mismo siempre, sin estado (para que cada celda,
 *  cada hilo o cada partícula tenga «su» azar). */
export function hash(semilla: number, a: number, b = 0, c = 0): number {
    let h = Math.imul(semilla ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(a | 0, 0xc2b2ae35) ^ Math.imul(b | 0, 0x27d4eb2f) ^ Math.imul(c | 0, 0x165667b1);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// El ruido de Perlin mejorado (Ken Perlin, «Improving Noise», 2002: su implementación de referencia), con la tabla de
// permutaciones barajada por la semilla. Da entre -1 y 1, suave en las tres coordenadas: (x, y) el lugar, z el tiempo.
const permutaciones = new Map<number, Uint8Array>();
function permutacion(semilla: number): Uint8Array {
    const ya = permutaciones.get(semilla);
    if (ya) return ya;
    const r = azar(semilla * 7919 + 17), p = new Uint8Array(512), base = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [base[i], base[j]] = [base[j], base[i]]; }
    for (let i = 0; i < 512; i++) p[i] = base[i & 255];
    if (permutaciones.size > 64) permutaciones.clear();
    permutaciones.set(semilla, p);
    return p;
}
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + t * (b - a);
function grad(h: number, x: number, y: number, z: number): number {
    const k = h & 15, u = k < 8 ? x : y, v = k < 4 ? y : k === 12 || k === 14 ? x : z;
    return ((k & 1) === 0 ? u : -u) + ((k & 2) === 0 ? v : -v);
}
/** El ruido de Perlin con semilla en (x, y, z): entre -1 y 1. */
export function ruido(semilla: number, x: number, y: number, z = 0): number {
    const p = permutacion(semilla);
    const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
    const X = fx & 255, Y = fy & 255, Z = fz & 255;
    x -= fx; y -= fy; z -= fz;
    const u = fade(x), v = fade(y), w = fade(z);
    const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z, B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;
    return lerp(
        lerp(lerp(grad(p[AA], x, y, z), grad(p[BA], x - 1, y, z), u), lerp(grad(p[AB], x, y - 1, z), grad(p[BB], x - 1, y - 1, z), u), v),
        lerp(lerp(grad(p[AA + 1], x, y, z - 1), grad(p[BA + 1], x - 1, y, z - 1), u), lerp(grad(p[AB + 1], x, y - 1, z - 1), grad(p[BB + 1], x - 1, y - 1, z - 1), u), v),
        w);
}

// ── utilidades de dibujo (puras) ──

export const acotar = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
/** La curva suave de 0 a 1 entre `a` y `b`. */
export const suave = (a: number, b: number, x: number): number => { const t = acotar((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const fract = (x: number): number => x - Math.floor(x);
/** Una letra de una rampa (de la más tenue a la más llena), para un valor de 0 a 1. */
export const rampa = (letras: string, x: number): string => { const ls = [...letras]; return ls[Math.min(ls.length - 1, Math.max(0, Math.floor(acotar(x) * ls.length)))] ?? ' '; };
/** La letra de un trazo que va en la dirección (dx, dy), con y hacia abajo: ─ │ ╱ ╲. */
export function trazo(dx: number, dy: number): string {
    const a = Math.atan2(-dy, dx), o = ((a % Math.PI) + Math.PI) % Math.PI;
    return o < Math.PI / 8 || o >= 7 * Math.PI / 8 ? '─' : o < 3 * Math.PI / 8 ? '╱' : o < 5 * Math.PI / 8 ? '│' : '╲';
}

// ── los parámetros ──

export type Parametro =
    | { tipo: 'numero'; de: number; min: number; max: number; paso?: number; que?: string }
    | { tipo: 'entero'; de: number; min: number; max: number; que?: string }
    | { tipo: 'opcion'; de: string; opciones: readonly string[]; que?: string }
    | { tipo: 'letras'; de: string; juegos?: Readonly<Record<string, string>>; que?: string }
    | { tipo: 'tinta'; de: Tinta; que?: string }
    | { tipo: 'si'; de: boolean; que?: string };

type ValorDe<T> = T extends { tipo: 'numero' | 'entero' } ? number : T extends { tipo: 'si' } ? boolean : T extends { tipo: 'tinta' } ? Tinta : string;
/** Los dos que lleva toda animación. */
export interface Comunes { semilla: number; velocidad: number }
/** Los valores de unos parámetros declarados: un número para un número, una tinta para una tinta… y los comunes. */
export type ValoresDe<P> = { [K in keyof P]: ValorDe<P[K]> } & Comunes;
export type Valores = Record<string, number | string | boolean> & Comunes;

/** Los parámetros de toda animación: la semilla (la misma, el mismo dibujo) y la velocidad de su reloj. */
export const COMUNES: Record<keyof Comunes, Parametro> = {
    semilla: { tipo: 'entero', de: 1, min: 1, max: 9999, que: 'la misma semilla da el mismo dibujo' },
    velocidad: { tipo: 'numero', de: 1, min: .1, max: 4, paso: .1, que: 'cuánto corre su reloj (1, el de fábrica)' },
};

/** El valor de un parámetro, de lo que llegue: un número escrito como texto («1,5»), uno fuera de rango (se acota), uno
 *  que no sirve (el de fábrica). */
export function valor(p: Parametro, crudo: unknown): number | string | boolean {
    if (crudo === undefined || crudo === null || crudo === '') return p.de;
    switch (p.tipo) {
        case 'numero': case 'entero': {
            const n = typeof crudo === 'number' ? crudo : Number(String(crudo).trim().replace(',', '.'));
            if (!Number.isFinite(n)) return p.de;
            const x = acotar(n, p.min, p.max);
            return p.tipo === 'entero' ? Math.round(x) : x;
        }
        case 'opcion': return p.opciones.includes(String(crudo)) ? String(crudo) : p.de;
        case 'letras': {
            const s = String(crudo);
            if (p.juegos && Object.hasOwn(p.juegos, s)) return p.juegos[s];
            return [...s].length >= 1 && [...s].length <= 48 && !/[\n\r\t<>&]/.test(s) ? s : p.de;
        }
        case 'tinta': return esTinta(crudo) ? crudo : p.de;
        case 'si': return crudo === true || crudo === 'true' || crudo === '1' || crudo === 'si' || crudo === 'sí' ? true
            : crudo === false || crudo === 'false' || crudo === '0' || crudo === 'no' ? false : p.de;
    }
}

// ── la animación ──

export type Escala = 'fila' | 'panel';

/** El puntero sobre una animación: dónde está (en celdas, con decimales, desde la esquina de arriba a la izquierda), desde
 *  qué instante y, si ya se fue, hasta cuál (segundos del reloj de la animación, sin la velocidad). */
export interface Puntero { x: number; y: number; desde: number; hasta?: number }
/** El puntero en un instante: dónde, con cuánta fuerza (de 0 a 1: sube al llegar y baja al irse) y cuánto lleva. */
export interface PunteroEn { x: number; y: number; fuerza: number; lleva: number }
/** Lo que tarda el puntero en tener toda su fuerza, y en perderla: el dibujo vuelve más lento de lo que se dobla. */
export const PUNTERO_LLEGA = .3, PUNTERO_SE_VA = .9;
/** Cuánto del camino hacia su fuerza lleva el puntero en `t` (de 0 a 1, parejo; `fuerza` es esto, suavizado). */
export const caminoPuntero = (p: Puntero, t: number): number => (p.hasta === undefined || t <= p.hasta
    ? acotar((t - p.desde) / PUNTERO_LLEGA)
    : acotar(acotar((p.hasta - p.desde) / PUNTERO_LLEGA) - (t - p.hasta) / PUNTERO_SE_VA));
/** El puntero en el instante `t`, o nada si no tiene fuerza (no ha llegado, o ya se fue del todo). */
export function punteroEn(p: Puntero | undefined, t: number): PunteroEn | undefined {
    if (!p) return undefined;
    const c = caminoPuntero(p, t);
    return c > 0 ? { x: p.x, y: p.y, fuerza: suave(0, 1, c), lleva: t - p.desde } : undefined;
}

/** Lo que trae cada llamada a `dibujar`, además del tiempo y los valores: la escala y el azar con su semilla. */
export interface Herramientas {
    /** la de una fila (1 de alto) o la de un panel */
    escala: Escala;
    /** la semilla (también en los valores) */
    semilla: number;
    /** cuántas capas van: 2 si va la de atrás (la de adelante puede dejarle lugar) */
    capas: 1 | 2;
    /** el puntero, si está encima (o se está yendo) y el elemento lo pide */
    puntero?: PunteroEn;
    /** números entre 0 y 1, siempre los mismos para esta semilla (y `sal`: otra serie) */
    azar(sal?: number): () => number;
    /** un número entre 0 y 1 para unas coordenadas enteras: el de esa celda, ese hilo, esa partícula */
    hash(a: number, b?: number, c?: number): number;
    /** el ruido de Perlin de esta semilla, entre -1 y 1: (x, y) el lugar, z el tiempo */
    ruido(x: number, y: number, z?: number): number;
    /** ruido en capas (fractal), entre -1 y 1 aprox. */
    fbm(x: number, y: number, z?: number, capas?: number): number;
}

/** Cómo se componen las dos capas: las dos letras en la misma celda (la de atrás más tenue), la de atrás solo donde la
 *  de adelante no tiene nada, o la de adelante corrida media celda (cae entre las de atrás). */
export const MEZCLAS = ['encima', 'mascara', 'corrida'] as const;
export type Mezcla = typeof MEZCLAS[number];
/** Los juegos de letras de una animación que los ofrece (su parámetro `letras`): las de siempre en ASCII, las de la caja
 *  y los bloques, los íconos de la página, o una mezcla (las letras para lo que se toca y los íconos para lo que brilla). */
export const LETRAS = ['ascii', 'bloques', 'iconos', 'mezcla'] as const;
export type Letras = typeof LETRAS[number];
/** El parámetro `letras` de una animación, con su de fábrica. */
export const parametroLetras = (de: Letras, que = 'con qué letras se dibuja: ascii, las de la caja y los bloques, los íconos de la página o una mezcla'): Parametro =>
    ({ tipo: 'opcion', de, opciones: LETRAS, que });

/** Los valores de la capa de atrás (los parámetros que se agregan solos a una animación que la trae). */
export interface ValoresFondo { capas: string; mezcla: string; fondotinta: Tinta; fondovelocidad: number; fondoletras: string; fondoluz: number }

/** La capa de atrás de una animación: un campo tenue y lento, con su tinta, su velocidad (relativa a la de adelante),
 *  sus letras y su ritmo. */
export interface DefFondo<P extends Record<string, Parametro>> {
    /** qué es, en una línea */
    que: string;
    /** sus cuadros por segundo: menos que la de adelante (lo lento gasta poco) */
    fps: number;
    /** de fábrica: si va */
    va?: boolean;
    mezcla?: Mezcla;
    tinta?: Tinta;
    /** su velocidad contra la de adelante (de fábrica, la mitad) */
    velocidad?: number;
    /** cuánta luz le queda (de 0 a 1): su tinta, más tenue */
    luz?: number;
    /** sus juegos de letras (sus nombres): el primero, el de fábrica */
    juegos: readonly string[];
    dibujar(g: Grilla, t: number, p: ValoresDe<P> & ValoresFondo, h: Herramientas): void;
}

export interface DefAnimacion<P extends Record<string, Parametro> = Record<string, Parametro>> {
    /** cómo se llama en el catálogo (sin él, su clave) */
    nombre?: string;
    /** qué es, en una línea */
    que: string;
    /** para qué estado o lugar de telar es */
    para: string;
    /** por qué es así, en una línea */
    porque?: string;
    /** cuadros por segundo: lo que pide (8 a 15 suele bastar en letras) */
    fps: number;
    /** las escalas donde tiene sentido (de fábrica, las dos) */
    escalas?: readonly Escala[];
    /** sus parámetros, además de semilla y velocidad (que se pueden redefinir con otro de fábrica) */
    parametros?: P;
    /** el instante del cuadro quieto, el de «reducir movimiento» (de fábrica, el último de una de una vez, o 0) */
    quieto?: number;
    /** si es de una sola vez: cuántos segundos dura (después queda en su último cuadro) */
    dura?: number;
    /** el cuadro del instante `t` (segundos de su reloj, ya con la velocidad) en la grilla, que llega limpia */
    dibujar(g: Grilla, t: number, p: ValoresDe<P>, h: Herramientas): void;
    /** su capa de atrás, si la trae (y sus parámetros se agregan solos: capas, mezcla, fondotinta…) */
    fondo?: DefFondo<NoInfer<P>>;
    /** si se dibuja de un campo (componentes/campo.ts, `registrarCampo`, lo pone) */
    campo?: boolean;
}

/** La capa de atrás de una animación registrada. */
export interface Fondo { que: string; fps: number; dibujar(g: Grilla, t: number, p: Valores, h: Herramientas): void }

export interface Animacion {
    clave: string;
    nombre: string;
    que: string;
    para: string;
    porque: string;
    fps: number;
    escalas: readonly Escala[];
    /** todos sus parámetros: los comunes primero, después los suyos */
    parametros: Readonly<Record<string, Parametro>>;
    quieto: number;
    dura?: number;
    dibujar(g: Grilla, t: number, p: Valores, h: Herramientas): void;
    fondo?: Fondo;
    /** se dibuja de un campo: su parámetro `letras` ofrece los aspectos (componentes/campo.ts) */
    campo: boolean;
}

/** Los parámetros que trae la capa de atrás: si va, cómo se compone, y su tinta, su velocidad, sus letras y su luz. */
function parametrosFondo(f: DefFondo<Record<string, Parametro>>): Record<string, Parametro> {
    return {
        capas: { tipo: 'opcion', de: f.va === false ? 'una' : 'dos', opciones: ['una', 'dos'], que: `una (solo la figura) o dos (y atrás, ${f.que})` },
        mezcla: { tipo: 'opcion', de: f.mezcla ?? 'encima', opciones: MEZCLAS, que: 'cómo se juntan: encima (las dos en la celda), mascara (atrás solo donde adelante no hay nada), corrida (adelante, media celda corrida)' },
        fondotinta: { tipo: 'tinta', de: f.tinta ?? 'tenue', que: 'el color de la capa de atrás' },
        fondovelocidad: { tipo: 'numero', de: f.velocidad ?? .5, min: .1, max: 3, paso: .1, que: 'la velocidad de la capa de atrás, contra la de adelante' },
        fondoletras: { tipo: 'opcion', de: f.juegos[0], opciones: f.juegos, que: 'las letras de la capa de atrás' },
        fondoluz: { tipo: 'numero', de: f.luz ?? .6, min: .1, max: 1, paso: .05, que: 'cuánta luz tiene la capa de atrás' },
    };
}

/** Los `data-*` del elemento que no son parámetros (web/animaciones.ts): ningún parámetro se llama así. */
export const RESERVADOS: readonly string[] = ['animacion', 't', 'bucle', 'escala', 'cols', 'filas', 'lienzo', 'puntero'];
/** Una clave: minúsculas, números y guiones. */
export const CLAVE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const registro = new Map<string, Animacion>();
const oyentes = new Set<() => void>();

/** Registrar una animación (o reemplazar la que tenía esa clave). Error si la clave, el ritmo o sus parámetros no sirven. */
export function registrarAnimacion<P extends Record<string, Parametro>>(clave: string, def: DefAnimacion<P>): Animacion {
    if (!CLAVE.test(clave)) throw new Error(`«${clave}»: la clave de una animación va en minúsculas, números y guiones`);
    if (!(def.fps > 0)) throw new Error(`«${clave}»: una animación dice sus cuadros por segundo`);
    if (def.dura !== undefined && !(def.dura > 0)) throw new Error(`«${clave}»: una de una vez dura algo`);
    if (def.fondo && !(def.fondo.fps > 0)) throw new Error(`«${clave}»: su capa de atrás dice sus cuadros por segundo`);
    if (def.fondo && !def.fondo.juegos.length) throw new Error(`«${clave}»: su capa de atrás dice sus juegos de letras`);
    const parametros: Record<string, Parametro> = { ...COMUNES, ...(def.parametros ?? {}), ...(def.fondo ? parametrosFondo(def.fondo as DefFondo<Record<string, Parametro>>) : {}) };
    for (const [k, p] of Object.entries(parametros)) {
        if (!/^[a-z][a-z0-9]*$/.test(k)) throw new Error(`«${clave}»: el parámetro «${k}» va en minúsculas y números (es su data-${k})`);
        if (RESERVADOS.includes(k)) throw new Error(`«${clave}»: «${k}» no puede ser un parámetro (data-${k} ya dice otra cosa)`);
        if ((p.tipo === 'numero' || p.tipo === 'entero') && !(p.min <= p.de && p.de <= p.max)) throw new Error(`«${clave}»: «${k}» de fábrica fuera de su rango`);
        if (p.tipo === 'opcion' && !p.opciones.includes(p.de)) throw new Error(`«${clave}»: «${k}» de fábrica no es una de sus opciones`);
    }
    const a: Animacion = {
        clave, nombre: def.nombre ?? clave, que: def.que, para: def.para, porque: def.porque ?? '',
        fps: acotar(def.fps, 1, 30), escalas: def.escalas?.length ? def.escalas : ['fila', 'panel'], parametros,
        quieto: def.quieto ?? def.dura ?? 0, dura: def.dura,
        dibujar: def.dibujar as Animacion['dibujar'], campo: !!def.campo,
        fondo: def.fondo ? { que: def.fondo.que, fps: acotar(def.fondo.fps, .5, 30), dibujar: def.fondo.dibujar as Fondo['dibujar'] } : undefined,
    };
    registro.set(clave, a);
    for (const f of oyentes) f();
    return a;
}

/** Una animación por su clave. */
export const animacion = (clave: string | undefined): Animacion | undefined => (clave ? registro.get(clave) : undefined);
/** Todas, en el orden en que se registraron. */
export const animaciones = (): Animacion[] => [...registro.values()];
/** Cuando llega una (o se reemplaza): quien las muestra las vuelve a tomar. */
export function alRegistrar(f: () => void): () => void {
    oyentes.add(f);
    return () => oyentes.delete(f);
}

/** Los valores de una animación, de lo que llegue (un `data-*`, un objeto, nada): cada uno, el que sirve. */
export function valores(a: Animacion, crudos: Readonly<Record<string, unknown>> = {}): Valores {
    const v: Record<string, number | string | boolean> = {};
    for (const [k, p] of Object.entries(a.parametros)) v[k] = valor(p, crudos[k]);
    return v as Valores;
}

/** Los valores que no son los de fábrica (lo que hay que escribir para tenerla así). */
export function distintos(a: Animacion, v: Readonly<Record<string, unknown>>): Record<string, number | string | boolean> {
    const fuera: Record<string, number | string | boolean> = {};
    for (const [k, p] of Object.entries(a.parametros)) {
        const x = valor(p, v[k]);
        if (x !== p.de) fuera[k] = x;
    }
    return fuera;
}

/** Las herramientas de una semilla y una escala. */
export function herramientas(semilla: number, escala: Escala, capas: 1 | 2 = 1, puntero?: PunteroEn): Herramientas {
    return {
        escala, semilla, capas, puntero,
        azar: (sal = 0) => azar(Math.imul(semilla, 2654435761) + sal),
        hash: (a, b = 0, c = 0) => hash(semilla, a, b, c),
        ruido: (x, y, z = 0) => ruido(semilla, x, y, z),
        fbm: (x, y, z = 0, capas = 3) => {
            let s = 0, amp = 1, f = 1, tot = 0;
            for (let i = 0; i < capas; i++) { s += amp * ruido(semilla + i * 101, x * f, y * f, z * f); tot += amp; amp *= .5; f *= 2; }
            return s / tot * 1.4;
        },
    };
}

/** La escala de una grilla de ese alto. */
export const escalaDe = (filas: number): Escala => (filas <= 1 ? 'fila' : 'panel');

/** El instante que se dibuja a los `t` segundos (ya con la velocidad): una de una vez se queda en su último cuadro; con
 *  `bucle` (el catálogo), vuelve a empezar después de una pausa de `espera` segundos. */
export function instante(a: Animacion, t: number, o: { bucle?: boolean; espera?: number } = {}): number {
    if (a.dura === undefined) return Math.max(0, t);
    if (o.bucle) return Math.min(a.dura, fract(Math.max(0, t) / (a.dura + (o.espera ?? 1.6))) * (a.dura + (o.espera ?? 1.6)));
    return acotar(t, 0, a.dura);
}

/** Si una animación va con su capa de atrás, con estos valores. */
export const conFondo = (a: Animacion, v: Valores): boolean => !!a.fondo && v.capas === 'dos';
/** Cómo se componen sus dos capas (con una sola, `mascara`: no hay nada que componer). */
export const mezclaDe = (a: Animacion, v: Valores): Mezcla => (conFondo(a, v) && MEZCLAS.includes(v.mezcla as Mezcla) ? v.mezcla as Mezcla : 'mascara');

/** Dibujar el cuadro del instante `t` de una animación en una grilla (que se limpia primero). Si la función falla, la
 *  grilla queda en blanco: una animación rota no rompe la página. */
export function dibujarEn(g: Grilla, a: Animacion, t: number, v: Valores, puntero?: PunteroEn): Grilla {
    g.limpiar();
    try { a.dibujar(g, t, v, herramientas(v.semilla, escalaDe(g.filas), conFondo(a, v) ? 2 : 1, puntero)); } catch { g.limpiar(); }
    return g;
}

/** Dibujar su capa de atrás en el instante `t` (segundos de su reloj, ya con las dos velocidades), con su luz. */
export function dibujarFondoEn(g: Grilla, a: Animacion, t: number, v: Valores): Grilla {
    g.limpiar();
    if (!a.fondo) return g;
    try { a.fondo.dibujar(g, t, v, herramientas(v.semilla, escalaDe(g.filas), 2)); } catch { g.limpiar(); }
    g.atenuar(Number(v.fondoluz) || 1);
    return g;
}

/** El instante de la capa de atrás cuando la de adelante va en `t` (los dos, ya con la velocidad de la animación). */
export const instanteFondo = (t: number, v: Valores): number => Math.max(0, t) * (Number(v.fondovelocidad) || 1);

/** Las dos capas en una (en `destino`): la de adelante, y la de atrás donde la de adelante no tiene nada (`mascara`).
 *  Un ícono ancho de atrás se queda chico si la celda de su derecha es de adelante. */
export function componer(frente: Grilla, fondo: Grilla, destino: Grilla): Grilla {
    destino.copiar(frente);
    const n = frente.letras.length;
    for (let i = 0; i < n; i++) {
        if (frente.letras[i] !== ' ') continue;
        const c = fondo.letras[i];
        if (c === ' ') continue;
        // el resto de un ícono ancho de atrás: solo si el ícono también pasó
        if (c === SIGUE && (i % frente.cols === 0 || frente.letras[i - 1] !== ' ')) continue;
        destino.letras[i] = c;
        destino.tintas[i] = fondo.tintas[i];
        destino.niveles[i] = fondo.niveles[i];
    }
    return destino;
}

/** Las capas de una animación en el instante `t` (segundos de su reloj, sin la velocidad: aquí se aplica): la de
 *  adelante y, si va, la de atrás; cada una una grilla nueva. */
export function capas(a: Animacion | string, t: number, cols: number, filas: number, crudos: Readonly<Record<string, unknown>> = {}, o: { bucle?: boolean; quieto?: boolean; puntero?: Puntero } = {}): { frente: Grilla; fondo?: Grilla } {
    const an = typeof a === 'string' ? animacion(a) : a;
    const c = Math.max(1, Math.floor(cols)), f = Math.max(1, Math.floor(filas));
    const frente = new Grilla(c, f);
    if (!an) return { frente };
    const v = valores(an, crudos);
    const tv = o.quieto ? an.quieto : t * v.velocidad;
    dibujarEn(frente, an, o.quieto ? an.quieto : instante(an, tv, o), v, o.quieto ? undefined : punteroEn(o.puntero, t));
    if (!conFondo(an, v)) return { frente };
    return { frente, fondo: dibujarFondoEn(new Grilla(c, f), an, instanteFondo(tv, v), v) };
}

/** El cuadro de una animación en el instante `t` (segundos de su reloj, sin la velocidad: aquí se aplica), de `cols` ×
 *  `filas` letras, con esos parámetros: una grilla nueva (con dos capas, compuestas: la de atrás donde la de adelante no
 *  tiene nada). Puro: lo mismo da siempre lo mismo, también con un `puntero`. */
export function cuadro(a: Animacion | string, t: number, cols: number, filas: number, crudos: Readonly<Record<string, unknown>> = {}, o: { bucle?: boolean; puntero?: Puntero } = {}): Grilla {
    const { frente, fondo } = capas(a, t, cols, filas, crudos, o);
    return fondo ? componer(frente, fondo, new Grilla(frente.cols, frente.filas)) : frente;
}

/** El cuadro quieto (el de «reducir movimiento»). */
export const cuadroQuieto = (a: Animacion, cols: number, filas: number, crudos: Readonly<Record<string, unknown>> = {}): Grilla => {
    const { frente, fondo } = capas(a, 0, cols, filas, crudos, { quieto: true });
    return fondo ? componer(frente, fondo, new Grilla(frente.cols, frente.filas)) : frente;
};

/** Cómo se escribe en el código: `animacion(el, 'dormido', { semilla: 7 })`, solo con lo que no es de fábrica. */
export function codigoJs(a: Animacion, v: Readonly<Record<string, unknown>>): string {
    const d = distintos(a, v);
    const ks = Object.keys(d);
    return `animacion(el, '${a.clave}'${ks.length ? `, { ${ks.map(k => `${k}: ${JSON.stringify(d[k])}`).join(', ')} }` : ''});`;
}

/** Y en el HTML: `<div data-animacion="dormido" data-semilla="7"></div>`. */
export function codigoHtml(a: Animacion, v: Readonly<Record<string, unknown>>, etiqueta = 'div'): string {
    const d = distintos(a, v);
    const at = (x: unknown) => String(x).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    return `<${etiqueta} data-animacion="${a.clave}"${Object.entries(d).map(([k, x]) => ` data-${k}="${at(x)}"`).join('')}></${etiqueta}>`;
}
