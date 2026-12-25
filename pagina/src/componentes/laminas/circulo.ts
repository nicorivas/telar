// La lámina del círculo (componentes/circulo.ts): uno solo, dos juntos y uno en curso.

import { circulo } from '../circulo';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'circulo()', piezas: ['circulo', 'tam-', 'fig-', 'mov-'], ancho: '34ch',
    dibujo: () => '<div class="lm-fila">'
        + `<span class="lm-grupo solo">${circulo({ lleno: .5 })}${circulo({ tam: 'chico' })}${circulo({ tam: 'punto' })}</span>`
        + `<span class="lm-grupo junto">${circulo({ figura: 'diana' })}</span><span class="lm-grupo curso">${circulo({ mov: 'gira' })}</span></div>`,
    secciones: [
        {
            clave: 'solo', selector: '.solo', nombre: 'uno', pregunta: '¿cuánto hay, y qué rango tiene?',
            intencion: 'Un aro y lo que tiene adentro. Se lee de lejos porque es lo único curvo.',
            partes: [
                { selector: '.solo .circulo.tam-grande', en: .95, nombre: 'el aro', prop: '(siempre)', token: '--circulo-trazo', intencion: 'el total: lo que podría haber; toma la tinta de quien lo lleva' },
                { selector: '.solo .tam-grande', en: .25, nombre: 'el relleno', prop: 'lleno', token: '--lleno', intencion: 'cuánto hay, de a cuartos' },
                { selector: '.solo .tam-chico', nombre: 'el chico', prop: 'tam: \'chico\'', token: '--circulo-chico', intencion: 'acompaña a otro: la prioridad junto al estado' },
                { selector: '.solo .tam-punto', nombre: 'el punto', prop: 'tam: \'punto\'', token: '--circulo-punto', intencion: 'algo está; no dice cuánto' },
            ],
        },
        {
            clave: 'junto', selector: '.junto', nombre: 'dos', pregunta: '¿con qué se junta?',
            intencion: 'Una figura ocupa lo que uno grande. Son cuatro y no se mueven.',
            partes: [{ selector: '.junto .fig-diana', nombre: 'la figura', prop: 'figura', intencion: 'centro, diana, doble o enlace: esta, la diana, es algo que dejó contenido' }],
        },
        {
            clave: 'curso', selector: '.curso', nombre: 'en curso', pregunta: '¿está pasando?',
            intencion: 'Tres movimientos, por cómo termina lo que pasa.',
            partes: [{ selector: '.curso .mov-gira', nombre: 'el movimiento', prop: 'mov', token: '--circulo-cuadro', intencion: 'vacía, llena o gira: este gira, va en camino' }],
        },
    ],
};
