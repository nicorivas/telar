// La lámina del ícono: dos seguidos, cada uno en su celda, y el que pide la palabra.

import { I } from '../../web/iconos';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'web/iconos.ts', piezas: ['lm-'], ancho: '30ch',
    dibujo: () => '<div class="lm-fila"><span class="lm-dos">'
        + `<span class="lm-celda i">${I.archivar}</span><span class="lm-vacio"></span><span class="lm-celda lm-quita i">${I.descartar}</span></span>`
        + '<span class="lm-palabra">home</span></div>',
    secciones: [
        {
            clave: 'dos', selector: '.lm-dos', nombre: 'el ícono', pregunta: '¿qué hace, o qué clase de cosa es?',
            intencion: 'Una letra de la fuente de dibujos. Se escribe como cualquier letra y toma la tinta que le pongan.',
            partes: [
                { selector: '.lm-celda', n: 0, nombre: 'el dibujo', prop: 'I.archivar', intencion: 'uno por significado; su nombre en el código es lo que hace, no lo que parece' },
                { selector: '.lm-celda', n: 0, en: 0, nombre: 'la celda', prop: '.cuadrada', intencion: 'un cuadrado del alto de la fila, con el dibujo al medio' },
                { selector: '.lm-vacio', nombre: 'el vacío', prop: '--entre-iconos', intencion: 'otro cuadrado, entre uno y el siguiente' },
                { selector: '.lm-quita', nombre: 'la tinta', prop: 'C.quitar', intencion: 'la de lo que hace: quitar, en el rojo' },
                { nombre: 'el globo', prop: 'title', intencion: 'su nombre, con el verbo: «archivar»' },
            ],
        },
        {
            clave: 'palabra', selector: '.lm-palabra', nombre: 'la palabra', pregunta: '¿y si no basta?',
            intencion: 'Lo que un dibujo no dice se escribe. Va en su lugar, no a su lado.',
            partes: [{ selector: '.lm-palabra', nombre: 'en vez del ícono', prop: 'texto', intencion: 'mide lo que la palabra; no finge una celda' }],
        },
    ],
};
