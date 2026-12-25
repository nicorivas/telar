// La lámina del «sí o no» (componentes/si-no.ts): los dos estados, uno al lado del otro.

import { siNo } from '../si-no';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'siNo()', piezas: ['si-no'], ancho: '36ch',
    dibujo: () => `<div class="lm-fila">${siNo({ si: true, texto: 'corre solo' })}${siNo({ si: false, texto: 'avisa' })}</div>`,
    secciones: [
        {
            clave: 'si', selector: '.si-no[aria-checked="true"]', nombre: 'sí', pregunta: '¿está puesto?',
            intencion: 'Se lee de un vistazo: hay una ✓ o no la hay.',
            partes: [
                { selector: '.si-no[aria-checked="true"] > .i', nombre: 'la marca', prop: 'si: true', intencion: '✓ en el acento' },
                { selector: '.si-no[aria-checked="true"] > span:not(.i)', nombre: 'el nombre', prop: 'texto', intencion: 'lo que es cierto cuando la marca está; no cambia con ella' },
            ],
        },
        {
            clave: 'no', selector: '.si-no[aria-checked="false"]', nombre: 'no', pregunta: '¿y si no lo está?',
            intencion: 'El punto guarda el lugar de la ✓, y el nombre no se corre.',
            partes: [
                { selector: '.si-no[aria-checked="false"] > .i', nombre: 'la otra marca', prop: 'si: false', intencion: 'un punto, tenue: se puede poner' },
                { selector: '.si-no[aria-checked="false"]', en: .8, nombre: 'el blanco', prop: 'button role="switch"', intencion: 'la marca y el nombre se aprietan juntos' },
            ],
        },
    ],
};
