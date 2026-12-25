// La madeja: hilo en tres dimensiones. Un cordel de cabos torcidos que hace una figura (un ovillo, un nudo, una hélice de
// dos hilos), con su luz y su sombra, que gira despacio. La figura es una nube de puntos con su normal, calculada una vez
// y guardada; en cada cuadro se gira, se proyecta con un búfer de profundidad y queda la luz de cada punto fino. El ovillo,
// que tapa casi todo su propio hilo, va al revés: se guarda cómo es su cáscara mirada desde cada dirección, y cada punto
// de la pantalla busca el suyo (ocho veces menos trabajo que girar la nube).

import { registrarCampo } from '../campo';
import { ASPECTO, NOMBRES_PALETAS, PALETAS } from './comun';

const FIGURAS = ['ovillo', 'nudo', 'helice'] as const;
type V3 = [number, number, number];
const TAU = Math.PI * 2;

/** El eje del cordel de cada figura, para `u` de 0 a 1 (`i`, cuál de sus cordeles), dentro de una esfera de radio 1. */
const EJES: Record<string, { cordeles: number; grueso: number; vueltas: number; eje(u: number, i: number): V3 }> = {
    // el trébol: el nudo más simple que no se desata
    nudo: {
        cordeles: 1, grueso: .2, vueltas: 26,
        eje: u => { const a = u * TAU, r = (2 + Math.cos(3 * a)) * .265; return [r * Math.cos(2 * a), r * Math.sin(2 * a), .3 * Math.sin(3 * a)]; },
    },
    helice: {
        cordeles: 2, grueso: .17, vueltas: 16,
        eje: (u, i) => { const a = u * TAU * 1.75 + i * Math.PI; return [(u - .5) * 2.5, .42 * Math.cos(a), .42 * Math.sin(a)]; },
    },
};

/** Los puntos de una figura (x, y, z, su normal y cuánto brilla su cabo), `n` a lo largo y `m` alrededor. */
const nubes = new Map<string, Float32Array>();
function nube(figura: string, n: number, m: number): Float32Array {
    const k = `${figura}|${n}|${m}`, ya = nubes.get(k);
    if (ya) return ya;
    const f = EJES[figura], P = new Float32Array(f.cordeles * n * m * 7);
    let o = 0;
    for (let c = 0; c < f.cordeles; c++) for (let i = 0; i < n; i++) {
        const u = i / n, e = f.eje(u, c), q = f.eje(u + 1e-4, c);
        const T = unitario([q[0] - e[0], q[1] - e[1], q[2] - e[2]]);
        // dos ejes atravesados al cordel
        const A = unitario(cruz(T, Math.abs(T[2]) < .9 ? [0, 0, 1] : [1, 0, 0])), B = cruz(T, A);
        for (let j = 0; j < m; j++) {
            const a = j / m * TAU, ca = Math.cos(a), sa = Math.sin(a);
            // tres cabos torcidos: el surco entre uno y otro se hunde y se oscurece
            const cabo = Math.abs(Math.sin((a * 3 + u * TAU * f.vueltas) / 2)), g = f.grueso * (.82 + .18 * cabo);
            for (let d = 0; d < 3; d++) {
                const N = A[d] * ca + B[d] * sa;
                P[o + d] = e[d] + N * g;
                P[o + 3 + d] = N;
            }
            P[o + 6] = surco((a * 3 + u * TAU * f.vueltas) / 2);
            o += 7;
        }
    }
    if (nubes.size > 12) nubes.clear();
    nubes.set(k, P);
    return P;
}

const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unitario = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** El ovillo, como se hace a mano: tandas de vueltas juntas, una encima de la otra y cruzadas. */
const TANDAS = 7, VUELTAS = 9, HILO = .068;
/** Los lados de la caja en que se guarda su cáscara (un mapa de cubo: seis caras, sin polos donde se junte todo). */
const LADO = 140;
/** De una dirección, su lugar en la cáscara. */
function enCubo(x: number, y: number, z: number): number {
    const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z);
    let cara: number, u: number, v: number;
    if (a >= b && a >= c) { cara = x > 0 ? 0 : 1; u = y / a; v = z / a; }
    else if (b >= c) { cara = y > 0 ? 2 : 3; u = x / b; v = z / b; }
    else { cara = z > 0 ? 4 : 5; u = x / c; v = y / c; }
    const i = Math.min(LADO - 1, (u + 1) * .5 * LADO | 0), j = Math.min(LADO - 1, (v + 1) * .5 * LADO | 0);
    return (cara * LADO + j) * LADO + i;
}
let guardada: Float32Array | undefined;
/** La cáscara: en cada dirección, la normal del hilo que queda arriba y cuánto brilla su cabo. */
function cascara(): Float32Array {
    if (guardada) return guardada;
    // el eje de cada tanda, repartidos en la esfera (la espiral de Fibonacci), y dos direcciones atravesadas para el ángulo
    const tandas = Array.from({ length: TANDAS }, (_, i) => {
        const y = 1 - (i + .5) / TANDAS * 1.7, q = Math.sqrt(Math.max(0, 1 - y * y)), E = unitario([q * Math.cos(i * 2.4), y, q * Math.sin(i * 2.4)]);
        const A = unitario(cruz(E, Math.abs(E[1]) < .9 ? [0, 1, 0] : [1, 0, 0]));
        return { E, A, B: cruz(E, A) };
    });
    const Q = new Float32Array(6 * LADO * LADO * 4);
    for (let cara = 0, o = 0; cara < 6; cara++) for (let j = 0; j < LADO; j++) for (let i = 0; i < LADO; i++, o += 4) {
        const u = (i + .5) / LADO * 2 - 1, v = (j + .5) / LADO * 2 - 1, s = cara % 2 ? -1 : 1;
        const [x, y, z] = unitario(cara < 2 ? [s, u, v] : cara < 4 ? [u, s, v] : [u, v, s]);
        let alto = -1;
        for (let k = 0; k < TANDAS; k++) {
            const { E, A, B } = tandas[k], h = x * E[0] + y * E[1] + z * E[2];
            if (Math.abs(h) > .56) continue;
            // la vuelta más cercana (es una espiral: se corre un hilo por vuelta), y a qué distancia pasa
            const a = Math.atan2(x * B[0] + y * B[1] + z * B[2], x * A[0] + y * A[1] + z * A[2]) / TAU;
            const w = (h / .98 + .5) * VUELTAS - a, n = Math.max(0, Math.min(VUELTAS - 1, Math.round(w)));
            const d = (w - n) / VUELTAS * .98 / HILO;
            if (Math.abs(d) >= 1) continue;
            const c = Math.sqrt(1 - d * d), r = k * .014 + c * HILO;
            if (r <= alto) continue;
            alto = r;
            const N = unitario([x * c + (E[0] - x * h) * d, y * c + (E[1] - y * h) * d, z * c + (E[2] - z * h) * d]);
            Q[o] = N[0];
            Q[o + 1] = N[1];
            Q[o + 2] = N[2];
            Q[o + 3] = surco(Math.asin(d) * 1.5 + (a + n) * 34);
        }
    }
    guardada = Q;
    return Q;
}
/** Cuánto se ve un cabo a ese ángulo del cordel: entre uno y otro hay un surco oscuro. */
const surco = (a: number): number => .25 + .75 * Math.min(1, Math.abs(Math.sin(a)) * 1.35);

/** La luz viene de arriba a la izquierda y de frente (y va hacia abajo, z hacia quien mira). */
const LUZ: V3 = [-.5, -.62, .6];
/** Cuánta luz devuelve un punto del hilo: la que le llega (`d`), el brillo del lomo, su cabo, y menos si está más atrás. */
const tono = (d: number, cabo: number, z: number): number => { const l = d > 0 ? d : 0, l2 = l * l, l4 = l2 * l2; return (.1 + .75 * l + .5 * l4 * l4) * cabo * (.72 + .3 * z) + .03; };

// la luz y la profundidad de cada punto fino, que se reusan de un cuadro al otro
let luces = new Float32Array(0), hondo = new Float32Array(0);

/** Un giro: el seno y el coseno de cuánto se gira hacia el lado (a) y de cuánto se inclina (b). */
interface Giro { ca: number; sa: number; cb: number; sb: number }

/** El cordel de una figura, girado, en `luces`: `ex` y `ey`, cuántos puntos finos mide una unidad. */
function ponerCordel(figura: string, W: number, H: number, ex: number, ey: number, { ca, sa, cb, sb }: Giro): void {
    // tantos puntos como para que no queden agujeros a ese tamaño (en escalones: la nube se guarda)
    const lado = Math.max(1, Math.ceil(ey / 16)) * 16;
    const P = nube(figura, Math.ceil((figura === 'nudo' ? 9 : 5.3) * lado * 1.15), Math.max(8, Math.ceil(EJES[figura].grueso * TAU * lado * 1.05)));
    for (let i = 0; i < P.length; i += 7) {
        const nx = P[i + 3], ny = P[i + 4], nz = P[i + 5], n1 = -nx * sa + nz * ca, nZ = ny * sb + n1 * cb;
        // lo que mira hacia atrás no se ve
        if (nZ < -.05) continue;
        const x = P[i], y = P[i + 1], z = P[i + 2];
        const x1 = x * ca + z * sa, z1 = -x * sa + z * ca, y2 = y * cb - z1 * sb, z2 = y * sb + z1 * cb;
        const e = 3.4 / (3.4 - z2), X = Math.floor(W / 2 + x1 * e * ex), Y = Math.floor(H / 2 + y2 * e * ey);
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const k = Y * W + X;
        if (z2 <= hondo[k]) continue;
        hondo[k] = z2;
        luces[k] = tono((nx * ca + nz * sa) * LUZ[0] + (ny * cb - n1 * sb) * LUZ[1] + nZ * LUZ[2], P[i + 6], z2);
    }
}

/** El ovillo, girado, en `luces`: de cada punto de la bola que se ve, su dirección, y de ahí su hilo. */
function ponerOvillo(W: number, H: number, ex: number, ey: number, { ca, sa, cb, sb }: Giro): void {
    const Q = cascara();
    // de la pantalla a la bola quieta: el giro al revés (también el de la luz)
    const lz = -LUZ[1] * sb + LUZ[2] * cb, L: V3 = [LUZ[0] * ca - lz * sa, LUZ[1] * cb + LUZ[2] * sb, LUZ[0] * sa + lz * ca];
    for (let Y = Math.max(0, Math.floor(H / 2 - ey)); Y < Math.min(H, H / 2 + ey); Y++) for (let X = Math.max(0, Math.floor(W / 2 - ex)); X < Math.min(W, W / 2 + ex); X++) {
        const x = (X + .5 - W / 2) / ex, y = (Y + .5 - H / 2) / ey, q = 1 - x * x - y * y;
        if (q <= 0) continue;
        const z = Math.sqrt(q), z1 = -y * sb + z * cb;
        const o = enCubo(x * ca - z1 * sa, y * cb + z * sb, x * sa + z1 * ca) * 4;
        luces[Y * W + X] = tono(Q[o] * L[0] + Q[o + 1] * L[1] + Q[o + 2] * L[2], Q[o + 3], z);
    }
}

registrarCampo('madeja', {
    nombre: 'madeja',
    que: 'hilo en tres dimensiones: un cordel de cabos torcidos hecho ovillo, nudo o hélice, que gira con su luz',
    para: 'una portada, o el lugar de un hilo que todavía no tiene nada',
    porque: 'un hilo es una cosa con cuerpo: se puede tomar y mirar por atrás',
    fps: 12,
    quieto: 2.2,
    escalas: ['panel'],
    letras: 'tramado',
    // las rayas de los cabos ya son contornos: con trazos queda un enredo
    sin: ['trazos'],
    fino: true,
    doblez: .5,
    parametros: {
        figura: { tipo: 'opcion', de: 'ovillo', opciones: FIGURAS, que: 'qué hace el hilo: un ovillo, un nudo o una hélice de dos' },
        giro: { tipo: 'numero', de: 0, min: -180, max: 180, paso: 1, que: 'cuánto está girada hacia el lado, en grados (en el catálogo, arrastrándola)' },
        inclinacion: { tipo: 'numero', de: 20, min: -90, max: 90, paso: 1, que: 'cuánto está inclinada, en grados (en el catálogo, arrastrándola)' },
        tamano: { tipo: 'numero', de: 1, min: .3, max: 1.6, paso: .05, que: 'cuánto de la caja ocupa' },
        paleta: { tipo: 'opcion', de: 'telar', opciones: NOMBRES_PALETAS, que: 'las tintas, de la luz a la sombra' },
    },
    campo(t, p, h, caja) {
        const W = caja.cols * 2, H = caja.filas * 4, n = W * H;
        if (luces.length < n) { luces = new Float32Array(n); hondo = new Float32Array(n); }
        luces.fill(0, 0, n);
        hondo.fill(-9, 0, n);
        // el tamaño en puntos finos (casi cuadrados: 2 por letra de ancho, 4 por línea de alto)
        const R = Math.min(caja.alto, caja.ancho * (p.figura === 'helice' ? .8 : 1)) * .47 * p.tamano;
        const ex = R * 2 / ASPECTO, ey = R * 4;
        const a = (p.giro * Math.PI / 180) + t * .5 + h.hash(1) * TAU, b = p.inclinacion * Math.PI / 180 + .12 * Math.sin(t * .31);
        const giro: Giro = { ca: Math.cos(a), sa: Math.sin(a), cb: Math.cos(b), sb: Math.sin(b) };
        if (p.figura === 'ovillo') ponerOvillo(W, H, ex * .92, ey * .92, giro);
        else ponerCordel(EJES[p.figura] ? p.figura : 'nudo', W, H, ex, ey, giro);
        const pal = PALETAS[p.paleta] ?? PALETAS.telar;
        return {
            luz(x, y) {
                const X = Math.floor((x / ASPECTO + caja.cols / 2) * 2), Y = Math.floor((y + caja.filas / 2) * 4);
                return X < 0 || Y < 0 || X >= W || Y >= H ? 0 : luces[Y * W + X];
            },
            tinta: v => (v > .3 ? pal[0] : pal[1]),
        };
    },
});
