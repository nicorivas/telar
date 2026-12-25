// La lámina del modo y el mundo (componentes/modos-mundos.ts), como van en la banda bajo la cabecera.

import { EJEMPLO, modoPuesto, mundoBoton } from '../modos-mundos';
import type { Lamina } from './comun';

const AHORA = new Date(2026, 5, 3, 10);
const MUNDOS = [{ clave: 'taller', nombre: 'taller', color: 'cian', horario: [{ dias: [1, 2, 3, 4, 5], desde: 9 * 60, hasta: 18 * 60 }] }, { clave: 'casa', nombre: 'casa', color: 'magenta' }];

export const LAMINA: Lamina = {
    funcion: 'modoPuesto(), mundoBoton()', piezas: ['modos-', 'mundo-'], ancho: '56ch',
    dibujo: () => `<div class="lm-regla"><nav class="modos-fila">${modoPuesto(EJEMPLO[0], { quitar: true })}</nav><span class="banda-mundo">`
        + `${mundoBoton({ mundo: 'taller', por: 'horario', hasta: new Date(2026, 5, 3, 18), luego: 'casa' }, MUNDOS, AHORA)}</span></div>`,
    secciones: [
        {
            clave: 'modo', selector: '.modos-fila', nombre: 'el modo', pregunta: '¿cómo quiero mirar?',
            intencion: 'La actitud. Se ve uno solo, el puesto. Los demás están en su ventana, que se abre con un clic o con ⌥M.',
            partes: [
                { selector: '.modos-puesto > .i', nombre: 'el ícono', prop: 'icono', intencion: 'lo que distingue a un modo de otro' },
                { selector: '.modos-modo .txt', nombre: 'el nombre', prop: 'nombre', token: '--pantalla-vista-si', intencion: 'en violeta, como la vista puesta de una pantalla' },
                { selector: '.modos-quitar', nombre: 'el ✕', prop: 'quitar', intencion: 'vuelve a «todo»; si ya es «todo», no está' },
            ],
        },
        {
            clave: 'mundo', selector: '.banda-mundo', nombre: 'el mundo', pregunta: '¿en qué parte de la vida estoy?',
            intencion: 'Al otro extremo. Filtra la página entera. Un clic o ⌘M abre su ventana.',
            partes: [
                { selector: '.mundo-icono', nombre: 'el planeta', prop: '(siempre)', intencion: 'dice «esto es un mundo»; es el mismo en todos' },
                { selector: '.mundo-boton .mundo-nombre', nombre: 'el lugar', prop: 'mundo', token: '--mundo-c', intencion: 'su nombre en su color, que es lo que lo distingue' },
                { nombre: 'hasta cuándo', prop: 'hasta, luego', intencion: 'en el globo: si lo puso el horario o la mano, cuándo cambia y a cuál' },
                { nombre: 'ambos', prop: "mundo: ''", intencion: 'ninguno rige: la palabra va en el color del texto, porque no es un mundo' },
            ],
        },
    ],
};
