// La lámina de la tecla (componentes/tecla.ts): una letra, un símbolo y una combinación, del mismo lado.

import { tecla } from '../tecla';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'tecla()', piezas: ['tecla'], ancho: '36ch', escala: 2,
    dibujo: () => `<div class="lm-fila">${tecla('h')}${tecla('⏎')}${tecla('⌥⇧F')}</div>`,
    secciones: [
        {
            clave: 'una', selector: '.lm-fila > .tecla', todas: true, nombre: 'una tecla', pregunta: '¿cuál aprieto?',
            intencion: 'Un cuadrado del mismo lado con cualquier símbolo.',
            partes: [
                { selector: '.lm-fila > .tecla', n: 0, nombre: 'la tecla', prop: 't', token: '--tecla-lado', intencion: 'el símbolo, al medio de su cuadrado' },
                { selector: '.lm-fila > .tecla', n: 1, nombre: 'el marco', prop: '(siempre)', token: '--tecla-linea', intencion: 'más grueso abajo: el canto de una tecla; no ocupa lugar' },
            ],
        },
        {
            clave: 'varias', selector: '.tecla-varias', nombre: 'una combinación', pregunta: '¿y si son varias?',
            intencion: 'Una tecla por cada una que se aprieta.',
            partes: [{ selector: '.tecla-varias', nombre: 'las teclas', prop: 't', token: '--tecla-hueco', intencion: 'seguidas, con un hueco chico entre una y otra' }],
        },
    ],
};
