// La lámina del color: la misma tinta en sus tres capas, de la del tema a la de la pieza.

import type { Lamina } from './comun';

const muestra = (token: string): string => `<span class="lm-muestra" style="background: var(--${token})"></span>`;

export const LAMINA: Lamina = {
    funcion: 'tokens.css', piezas: ['lm-'], ancho: '50ch',
    dibujo: () => '<div class="lm-fila">'
        + `<span class="lm-tema">${muestra('amarillo')} amarillo</span><span class="lm-sentido">${muestra('atencion')} atención</span>`
        + '<span class="lm-pieza"><span class="lm-sobre">T84</span> <span class="tono-atencion">mañana</span></span></div>',
    secciones: [
        {
            clave: 'tema', selector: '.lm-tema', nombre: 'el tema', pregunta: '¿qué color es?',
            intencion: 'Cada tema pone los suyos. Es lo único que cambia de un tema a otro.',
            partes: [{ selector: '.lm-tema', en: .1, nombre: 'la tinta del tema', prop: '--amarillo', intencion: 'un color con nombre de color; nadie la pide directamente' }],
        },
        {
            clave: 'sentido', selector: '.lm-sentido', nombre: 'el significado', pregunta: '¿qué quiere decir?',
            intencion: 'El mismo en toda la página y en todos los temas. Lo nuevo pide una de estas.',
            partes: [{ selector: '.lm-sentido', en: .1, nombre: 'la tinta con sentido', prop: '--atencion', intencion: 'cuidado con esto; en otro tema puede ser otro color' }],
        },
        {
            clave: 'pieza', selector: '.lm-pieza', nombre: 'la pieza', pregunta: '¿dónde se ve?',
            intencion: 'Lo que una pieza hace con ella. Puede tener su propio token, y ese token apunta a un significado.',
            partes: [
                { selector: '.lm-sobre', nombre: 'el fondo y el texto', prop: '--superficie, --texto', intencion: 'sobre lo que se lee todo lo demás: 4,5 a 1 de contraste, o más' },
                { selector: '.lm-pieza .tono-atencion', nombre: 'el tono', prop: 'tono: \'atencion\'', intencion: 'la pieza dice el significado, nunca el color' },
            ],
        },
    ],
};
