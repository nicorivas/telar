// La lámina del movimiento: un círculo que cambia en su fila, y una animación en lo que queda de otra.

import { enLinea, viaja } from '../senales';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'circulo(), data-animacion', piezas: ['lm-'], apiladas: true, ancho: '42ch',
    dibujo: () => '<div class="lamina-entero"><div class="lm-fila lm-cambio">'
        + `<span class="lm-ranura">${enLinea(viaja())}</span><span class="lm-nombre">faro, a otra máquina</span></div>`
        + '<div class="lm-fila lm-espera"><span class="lm-dice">abriendo</span><span class="lm-hilo" data-animacion="cargando" data-escala="fila" data-semilla="7"></span></div></div>',
    secciones: [
        {
            clave: 'cambio', selector: '.lm-cambio', nombre: 'en su lugar', pregunta: '¿qué está cambiando?',
            intencion: 'Dura poco y pasa dentro de su ranura. La fila no se corre.',
            partes: [
                { selector: '.lm-ranura .circulo', nombre: 'lo que se mueve', prop: 'mov', intencion: 'el círculo, de a cuartos; una sola cosa por fila' },
                { selector: '.lm-nombre', en: .5, nombre: 'lo que no', prop: '(nunca)', intencion: 'el texto y su color quedan quietos' },
            ],
        },
        {
            clave: 'espera', selector: '.lm-espera', nombre: 'en un vacío', pregunta: '¿qué pasa mientras tanto?',
            intencion: 'Un dibujo de letras donde no hay nada que leer: una espera, una lista vacía, un hilo dormido.',
            partes: [
                { selector: '.lm-dice', nombre: 'la palabra', prop: '(texto)', intencion: 'lo que pasa se dice; la animación acompaña' },
                { selector: '.lm-hilo', nombre: 'la animación', prop: 'data-animacion', intencion: 'celdas de letras con las tintas del tema, del ancho que quede' },
                { nombre: 'el cuadro quieto', prop: 'quieto', intencion: 'el que ve quien pide menos movimiento' },
                { nombre: 'el sonido', prop: '⚙ sonido', intencion: 'uno solo: al cerrar una tarea' },
            ],
        },
    ],
};
