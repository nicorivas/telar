// La lámina de la forma: una fila hecha con las cuatro clases de signos, cada una en su trabajo.

import { I } from '../../web/iconos';
import { circulo } from '../circulo';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'gramatica.ts', piezas: ['lm-'], ancho: '40ch',
    dibujo: () => '<div class="lm-fila lm-elegida">'
        + `<span class="lm-ranura tono-espera">${circulo({ lleno: 0 })}</span><span class="lm-nombre">Revisar el plano</span><span class="lm-icono i">${I.archivar}</span></div>`,
    secciones: [
        {
            clave: 'redondo', selector: '.lm-ranura', nombre: 'lo redondo', pregunta: '¿cómo está?',
            intencion: 'Lo único curvo de la página. Dice el estado y nada más: nunca una acción, nunca un nombre.',
            partes: [{ selector: '.lm-ranura .circulo', nombre: 'el círculo', prop: 'circulo()', intencion: 'el estado: aquí, un aro, que es lo que falta' }],
        },
        {
            clave: 'recto', selector: '.lm-nombre', nombre: 'lo recto', pregunta: '¿dónde va?',
            intencion: 'Los rectángulos en que se parte la página: la fila, la ranura, la celda. Casi ninguno se dibuja; se nota porque todo cae en su lugar.',
            partes: [
                { selector: '.lm-ranura', en: 0, nombre: 'la ranura', prop: '--item-ranura', intencion: 'un rectángulo que no se ve: guarda el lugar del círculo' },
                { selector: '.lm-nombre', en: .12, nombre: 'el texto', prop: 'titulo', intencion: 'el nombre y los datos' },
                { selector: '.lm-elegida', en: .62, nombre: 'la fila', prop: 'item()', intencion: 'un rectángulo entero; este lleva fondo porque es donde estás' },
            ],
        },
        {
            clave: 'letra', selector: '.lm-icono', nombre: 'el ícono', pregunta: '¿qué se le hace?',
            intencion: 'El ícono es una letra de dibujos. Dice una acción o una clase de cosa.',
            partes: [{ selector: '.lm-icono', nombre: 'el dibujo', prop: 'I.archivar', intencion: 'lo que se le hace: aquí, archivar' }],
        },
    ],
};
