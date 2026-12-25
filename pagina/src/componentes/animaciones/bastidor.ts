// El bastidor: una tela tensa en su aro, que suena. Al vibrar se forman ondas quietas, y la pelusa se junta donde la tela
// no se mueve (las figuras de Chladni). Cada tanto cambia la nota, y el dibujo pasa de una figura a la otra.

import { fract, suave, type Tinta } from '../animacion';
import { registrarCampo } from '../campo';

// el coseno, de una tabla: se pide cientos de miles de veces por cuadro, y a la vista es el mismo
const PASOS = 4096, COS = Float32Array.from({ length: PASOS }, (_, i) => Math.cos(i / PASOS * 2 * Math.PI));
const coseno = (a: number): number => COS[(a * (PASOS / (2 * Math.PI)) | 0) & (PASOS - 1)];

/** La altura de la tela en (x, y), con la onda de lado `k` y `n` direcciones repartidas: su dibujo tiene `n` puntas. */
const onda = (x: number, y: number, k: number, dirs: readonly (readonly [number, number])[]): number => {
    let s = 0;
    for (const [c, d] of dirs) s += coseno(k * (x * c + y * d));
    return s / Math.sqrt(dirs.length);
};

registrarCampo('bastidor', {
    nombre: 'bastidor',
    que: 'una tela tensa en su aro que suena: la pelusa se junta donde la onda se queda quieta, y cambia con la nota',
    para: 'algo que se procesa largo rato, o la portada de un mundo',
    porque: 'una tela bien tensa suena; la figura es lo que el sonido hace con ella',
    fps: 12,
    quieto: 4,
    escalas: ['panel'],
    letras: 'difusion',
    // la figura ya es de líneas: con su contorno quedan dobles
    sin: ['trazos'],
    fino: true,
    parametros: {
        dibujo: { tipo: 'opcion', de: 'pelusa', opciones: ['pelusa', 'tela', 'bandas'], que: 'qué se ve: la pelusa en las líneas quietas, la tela que sube y baja, o sus bandas' },
        nota: { tipo: 'numero', de: 9, min: 3, max: 30, paso: .5, que: 'cada cuántos segundos cambia la nota' },
        agudo: { tipo: 'numero', de: 1, min: .4, max: 2.5, paso: .1, que: 'cuán aguda: más figuras y más chicas' },
        aro: { tipo: 'si', de: true, que: 'el aro que la tensa (sin él, la tela llena la caja)' },
        tinta: { tipo: 'tinta', de: 'titulo' },
    },
    campo(t, p, h, caja) {
        // donde no cabe el aro (una caja de pocas líneas), solo la tela
        const aro = p.aro && Math.min(caja.alto, caja.ancho) > 4;
        const U = Math.max(3, Math.min(caja.alto, caja.ancho) * .47), R = U;
        const i = Math.floor(t / p.nota), u = suave(.72, 1, fract(t / p.nota));
        const modo = (j: number) => {
            const n = 3 + Math.floor(h.hash(j, 1) * 4), k = (13 + 11 * h.hash(j, 2)) * p.agudo / U, g = h.hash(j, 3) * Math.PI;
            return { k, dirs: Array.from({ length: n }, (_, d) => [Math.cos(g + d * Math.PI / n), Math.sin(g + d * Math.PI / n)] as const) };
        };
        const A = modo(i), B = modo(i + 1), late = Math.sin(t * 2.1);
        return {
            luz(x, y) {
                if (aro) {
                    const r = Math.hypot(x, y);
                    if (r > R + .5) return 0;
                    if (r > R - .35) return .95;
                    if (r > R - 1.1) return 0;
                }
                let f = 0;
                if (u < 1) f += (1 - u) * onda(x, y, A.k, A.dirs);
                if (u > 0) f += u * onda(x, y, B.k, B.dirs);
                if (p.dibujo === 'bandas') return .5 + 5 * Math.sin(f * 4.5 - t * .8);
                if (p.dibujo === 'tela') return .42 + .5 * f * (.55 + .45 * late);
                // un montón angosto sobre la línea quieta, y lo que todavía salta alrededor
                const q = f * f * (26 - 5 * late);
                return .95 / (1 + q * q) + .5 / (1 + q * .35);
            },
            tinta: (v): Tinta => (v > .2 ? p.tinta : 'tenue'),
        };
    },
});
