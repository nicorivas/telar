// La lámina de lo redondo: las seis variables del círculo, cada una con sus valores al lado.

import { circulo, type Circulo } from '../circulo';
import type { Lamina } from './comun';

const grupo = (clave: string, cs: [Circulo, string?][]): string =>
    `<span class="lm-grupo" data-v="${clave}">${cs.map(([c, tono]) => `<span class="${tono ? `tono-${tono}` : ''}">${circulo(c)}</span>`).join('')}</span>`;

export const LAMINA: Lamina = {
    funcion: 'circulo()', piezas: ['lm-'], ancho: '58ch',
    dibujo: () => '<div class="lm-fila">'
        + `<span class="lm-dice">${grupo('llenado', [[{ lleno: 0 }], [{ lleno: .5 }], [{}]])}${grupo('tamano', [[{ tam: 'punto' }], [{ tam: 'chico' }], [{}]])}`
        + `${grupo('relacion', [[{ figura: 'centro' }], [{ figura: 'diana' }], [{ figura: 'enlace' }]])}</span>`
        + `<span class="lm-cambia">${grupo('movimiento', [[{ mov: 'vacia' }], [{ mov: 'llena' }], [{ mov: 'gira' }]])}</span>`
        + `<span class="lm-tinta">${grupo('color', [[{}, 'trabajando'], [{}, 'remoto'], [{}, 'peligro']])}${grupo('tono', [[{}, 'trabajando'], [{}, 'tenue'], [{}, 'apagado']])}</span></div>`,
    secciones: [
        {
            clave: 'dice', selector: '.lm-dice', nombre: 'la figura', pregunta: '¿qué dice?',
            intencion: 'Las tres variables de la forma. Bastan en blanco y negro.',
            partes: [
                { selector: '[data-v="llenado"]', nombre: 'llenado', prop: 'lleno', intencion: 'cuánto hay: un aro es lo que falta; lleno es lo que hay' },
                { selector: '[data-v="tamano"]', nombre: 'tamaño', prop: 'tam', intencion: 'el rango: un punto solo está, uno chico acompaña, uno grande es lo principal' },
                { selector: '[data-v="relacion"]', nombre: 'relación', prop: 'figura', intencion: 'con quién se junta: señalado, con algo adentro, compartido' },
            ],
        },
        {
            clave: 'cambia', selector: '.lm-cambia', nombre: 'el cambio', pregunta: '¿está pasando?',
            intencion: 'De a cuartos y en su lugar. Solo para lo que termina pronto.',
            partes: [{ selector: '[data-v="movimiento"]', nombre: 'movimiento', prop: 'mov', intencion: 'se vacía lo que se va, se llena lo que llega, gira lo que va en camino' }],
        },
        {
            clave: 'tinta', selector: '.lm-tinta', nombre: 'la tinta', pregunta: '¿de qué clase es, y sigue vigente?',
            intencion: 'Acompaña a la figura. No la reemplaza.',
            partes: [
                { selector: '[data-v="color"]', nombre: 'color', prop: 'tono', intencion: 'de qué tipo es: un estado, un lugar, una alerta' },
                { selector: '[data-v="tono"]', nombre: 'luz', prop: 'tono: tenue, apagado', intencion: 'pleno es ahora; tenue ya pasó; apagado no se puede usar' },
            ],
        },
    ],
};
