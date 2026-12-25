// La lámina de la medida: una fila con sus huecos a la vista, cada uno del token que lo pone.

import { I } from '../../web/iconos';
import { circulo } from '../circulo';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'tokens.css, densidades.css', piezas: ['lm-'], ancho: '46ch',
    dibujo: () => '<div class="lm-regla"><span class="lm-inicio"><span class="lm-margen"></span>'
        + `<span class="lm-ranura">${circulo({ tam: 'chico' })}</span><span class="lm-ranura">${circulo()}</span></span>`
        + '<span class="lm-medio">una fila</span>'
        + `<span class="lm-fin"><span class="lm-celda i">${I.fecha}</span><span class="lm-vacio"></span><span class="lm-celda i">${I.menu}</span><span class="lm-margen"></span></span></div>`,
    secciones: [
        {
            clave: 'inicio', selector: '.lm-inicio', nombre: 'lo que alinea', pregunta: '¿dónde empieza?',
            intencion: 'Anchos fijos, en letras. Por ellos las filas de una lista calzan unas con otras.',
            partes: [
                { selector: '.lm-margen', n: 0, nombre: 'el margen', prop: '--item-pad-x', intencion: 'el aire va dentro de la fila, no alrededor' },
                { selector: '.lm-ranura', n: 1, nombre: 'la ranura', prop: '--item-ranura', intencion: 'el lugar de un círculo, lo lleve o no' },
            ],
        },
        {
            clave: 'medio', selector: '.lm-medio', nombre: 'lo que cede', pregunta: '¿cuánto queda?',
            intencion: 'Lo que sobra es del nombre. Es lo único de ancho variable.',
            partes: [{ selector: '.lm-medio', en: .7, nombre: 'el alto', prop: '--item-alto', intencion: 'el interlineado de la fila: lo pone la densidad' }],
        },
        {
            clave: 'fin', selector: '.lm-fin', nombre: 'lo que se aprieta', pregunta: '¿qué tan lejos?',
            intencion: 'Cuadrados del alto de la fila. Un ícono, un vacío, un ícono.',
            partes: [
                { selector: '.lm-celda', n: 0, nombre: 'la celda', prop: '--item-alto', intencion: 'un cuadrado; se aprieta entero' },
                { selector: '.lm-vacio', nombre: 'el vacío', prop: '--entre-iconos', intencion: 'otro cuadrado, siempre el mismo entre dos íconos' },
                { nombre: 'el aire a lo alto', prop: '--e-1, --e-2, --e-3', intencion: 'un cuarto de línea, media y una: entre partes de una misma cosa, entre cosas, antes de un pie' },
                { nombre: 'el aire a lo ancho', prop: '--h-1, --h-2', intencion: 'una letra y dos' },
            ],
        },
    ],
};
