// La lámina de lo recto: las líneas según su lado, y los tres rectángulos que se ven.

import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'gramatica.ts', piezas: ['lm-'], apiladas: true, ancho: '44ch',
    dibujo: () => '<div class="lm-hoja"><div class="lm-lineas">'
        + '<div class="lm-fila lm-abajo">buscar</div>'
        + '<div class="lm-fila"><span style="flex: 1 1 auto">una fila</span><span class="lm-corta"></span><span>su grupo</span></div>'
        + '<div class="lm-fila lm-arriba">otra parte</div>'
        + '<div class="lm-fila"><span class="lm-cuelga">cuelga de ella</span></div></div>'
        + '<div class="lm-superficies"><div class="lm-fila lm-elegida">aquí estás</div>'
        + '<div class="lm-fila"><span class="lm-reservada"></span><span class="lm-marco">aparte</span></div></div></div>',
    secciones: [
        {
            clave: 'linea', selector: '.lm-lineas', nombre: 'línea', pregunta: '¿qué separa?',
            intencion: 'Mide un píxel, siempre. Lo que dice depende del lado en que está.',
            partes: [
                { selector: '.lm-abajo', en: .7, nombre: 'abajo', prop: 'border-bottom', intencion: 'aquí se escribe' },
                { selector: '.lm-corta', nombre: 'corta', prop: '.corte', intencion: 'aparta un grupo sin partir la fila' },
                { selector: '.lm-arriba', en: .6, nombre: 'arriba', prop: 'border-top', intencion: 'empieza otra parte' },
                { selector: '.lm-cuelga', en: 0, nombre: 'a la izquierda', prop: 'border-left', intencion: 'cuelga de lo de arriba' },
                { selector: '.lm-hoja', en: 1, nombre: 'a la derecha', prop: 'border-right', intencion: 'hasta aquí llega la columna' },
            ],
        },
        {
            clave: 'superficie', selector: '.lm-superficies', nombre: 'superficie', pregunta: '¿qué es este rectángulo?',
            intencion: 'Son tres, y se usan poco. Lo demás se parte con líneas y con aire.',
            partes: [
                { selector: '.lm-elegida', en: .5, nombre: 'la selección', prop: '--sel', intencion: 'el único fondo de una lista' },
                { selector: '.lm-reservada', nombre: 'la ranura', prop: '--item-ranura', intencion: 'un lugar guardado; aquí se dibuja, en la página no se ve' },
                { selector: '.lm-marco', nombre: 'el marco', prop: '--borde', intencion: 'solo lo que se abre aparte: una ventana' },
            ],
        },
    ],
};
