// La lámina de elegir una entre pocas (componentes/elegir-una.ts): tres opciones, la primera puesta.

import { elegirUna } from '../elegir-una';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'elegirUna()', piezas: ['elegir-una', 'una-opcion'], ancho: '40ch',
    dibujo: () => elegirUna({ nombre: 'posición', elegida: 'centro', accion: 'x',
        opciones: [{ valor: 'centro', texto: 'centro' }, { valor: 'izquierda', texto: 'izquierda' }, { valor: 'derecha', texto: 'derecha' }] }),
    secciones: [
        {
            clave: 'rige', selector: '.una-opcion[aria-pressed="true"]', nombre: 'la que rige', pregunta: '¿cuál está puesta?',
            intencion: 'Hay una, y solo una, señalada.',
            partes: [
                { selector: '.una-opcion[aria-pressed="true"] > .circulo', nombre: 'el círculo señalado', prop: 'elegida', intencion: 'un punto adentro, en el acento' },
                { selector: '.una-opcion[aria-pressed="true"] > span:last-child', nombre: 'su nombre', prop: 'texto', intencion: 'en el color del texto' },
            ],
        },
        {
            clave: 'otras', selector: '.una-opcion[aria-pressed="false"]', todas: true, nombre: 'las otras', pregunta: '¿cuáles puedo poner?',
            intencion: 'Están a la vista: se comparan sin abrir nada.',
            partes: [
                { selector: '.una-opcion[aria-pressed="false"] > .circulo', nombre: 'el aro', prop: 'opciones', intencion: 'tenue: falta, se puede elegir' },
                { selector: '.elegir-una', en: .95, nombre: 'el grupo', prop: 'nombre', intencion: 'en una línea; si no cabe, baja' },
                { selector: '.una-opcion[aria-pressed="false"]', n: 1, en: .7, nombre: 'el blanco', prop: 'accion', intencion: 'el círculo y el nombre se aprietan juntos' },
            ],
        },
    ],
};
