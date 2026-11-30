// Cargando: una cuerda que se tuerce. En una fila, una cuerda de tres cabos que gira (cada cabo con su luz); en un
// panel, una trenza de hebras que se cruzan por delante y por detrás.
// Reemplaza a «cargando…»: dice que algo se está armando, sin prometer cuánto falta.

import { registrarAnimacion } from '../animacion';
import { NOMBRES_PALETAS, PALETAS, curva } from './comun';

registrarAnimacion('cargando', {
    nombre: 'cargando',
    que: 'una cuerda que se tuerce: tres cabos que giran; en un panel, una trenza que se cruza',
    para: 'lo que está cargando: en vez de «cargando…», en una fila o en el lugar de lo que llega',
    porque: 'cargar es juntar hebras en algo firme: se mueve parejo, no promete cuánto falta',
    fps: 12,
    quieto: .3,
    parametros: {
        hebras: { tipo: 'entero', de: 3, min: 2, max: 5, que: 'cuántas hebras' },
        paso: { tipo: 'numero', de: 1, min: .4, max: 2.5, paso: .1, que: 'el largo de una vuelta (más, más estirada)' },
        paleta: { tipo: 'opcion', de: 'tinta', opciones: NOMBRES_PALETAS, que: 'las tintas de las hebras' },
        brillo: { tipo: 'tinta', de: 'acento', que: 'la tinta de la hebra de adelante (con la paleta «tinta»)' },
    },
    dibujar(g, t, p, h) {
        const pal = p.paleta === 'tinta' ? [p.brillo, p.brillo, p.brillo] as const : PALETAS[p.paleta] ?? PALETAS.telar;
        const n = p.hebras;
        if (h.escala === 'fila') {
            // los cabos: cada uno de `w` letras, inclinados, y la cuerda avanza girando
            const w = Math.max(2, Math.round(3 * p.paso));
            for (let x = 0; x < g.cols; x++) {
                const c = x - t * 7 + h.hash(1) * 60;
                const cabo = ((Math.floor(c / w) % n) + n) % n;
                // cada cabo con su luz pareja (la paleta «tinta» los distingue por luz; las otras, por color): tramos
                // largos de la misma luz, que en una fila del DOM son pocos
                const atras = p.paleta === 'tinta' ? [1, .62, .4, .3, .25][cabo] : [1, .7, .7, .45, .45][cabo];
                g.poner(x, 0, '╱', pal[cabo % 3], atras);
            }
            return;
        }
        // un panel: la trenza, al medio, de lado a lado. Ondas largas y bajas (la pendiente no pasa de media fila por
        // columna: el hilo se dibuja con ▔ ─ ▁ y se ve continuo); lo de adelante tapa lo de atrás y tiene más luz
        const cy = Math.floor(g.filas / 2) + .5;
        const A = Math.max(.8, Math.min(g.filas * .3, 3.4));
        const largo = Math.max(18, A * 15) * p.paso;
        const k = (Math.PI * 2) / largo;
        // la semilla: dónde empieza la vuelta y cuánto se abre cada hebra
        const w = t * 2.2 - h.hash(1) * Math.PI * 2;
        const orden = Array.from({ length: n }, (_, i) => i);
        for (let x = 0; x < g.cols; x++) {
            // en cada columna, de atrás hacia adelante
            const z = (i: number) => Math.cos(k * (x + .5) - w + (i / n) * Math.PI * 2);
            orden.sort((a, b) => z(a) - z(b));
            for (const i of orden) {
                const fase = (i / n) * Math.PI * 2;
                const yDe = (xx: number) => cy + A * (.85 + .3 * h.hash(i, 2)) * Math.sin(k * xx - w + fase);
                const zz = (z(i) + 1) / 2;
                curva(x, x + 1, yDe, (cx, cyy, letra) => g.poner(cx, cyy, letra, pal[i % 3], .22 + .78 * zz ** 1.3));
            }
        }
    },
});
