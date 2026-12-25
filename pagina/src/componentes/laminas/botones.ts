// La lámina del botón (componentes/boton.ts): el pie de una ventana que confirma algo.

import { cancelar, pieBotones } from '../boton';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'pieBotones()', piezas: ['boton'], ancho: '54ch',
    dibujo: () => pieBotones([{ texto: 'archivar', accion: 'x', tecla: '⏎', color: 'amarillo', estado: 'foco' }, { texto: 'borrar', accion: 'x', tono: 'peligro', tecla: '⌘⌫' }, cancelar()],
        { izq: 'un hilo' }),
    secciones: [
        {
            clave: 'izq', selector: '.botonera-izq', nombre: 'al lado', pregunta: '¿algo más?',
            intencion: 'Lo que no contesta la pregunta y conviene tener a mano. Puede no estar.',
            partes: [
                { selector: '.botonera-izq', nombre: 'lo de al lado', prop: 'izq', intencion: 'conversarlo, ir al hilo' },
                { selector: '.botonera', en: .22, nombre: 'la línea', prop: 'pieBotones()', token: '--boton-pie-aire', intencion: 'de borde a borde: lo de arriba se lee, lo de abajo se aprieta' },
            ],
        },
        {
            clave: 'hace', selector: '.boton.tono-accion, .boton.tono-peligro', todas: true, nombre: 'lo que hace', pregunta: '¿lo hago?',
            intencion: 'Una celda por respuesta. Primero la que se espera.',
            partes: [
                { selector: '.boton.es-foco', en: .9, nombre: 'el foco', prop: 'estado', token: '--boton-foco', intencion: 'el color del botón, tenue, de fondo: dice qué hará ⏎' },
                { selector: '.boton.es-foco .boton-tecla', nombre: 'la tecla', prop: 'tecla', token: '--boton-tecla', intencion: 'tenue, antes de la palabra; en el teléfono no va' },
                { selector: '.boton.es-foco .boton-texto', nombre: 'la palabra', prop: 'texto', intencion: 'el verbo, en minúscula y en la tinta de lo que hace' },
                { selector: '.boton.tono-peligro', nombre: 'lo que destruye', prop: 'tono: \'peligro\'', token: '--boton-peligro', intencion: 'en rojo y con ⌘⌫; un ⏎ distraído no lo hace' },
            ],
        },
        {
            clave: 'sale', selector: '.boton.tono-callado', nombre: 'lo que no hace', pregunta: '¿y si no?',
            intencion: 'Siempre se puede salir, y salir no cambia nada.',
            partes: [{ selector: '.boton.tono-callado', nombre: 'cancelar', prop: 'cancelar()', token: '--boton-callado', intencion: 'el último, con ⎋, en la tinta del texto' }],
        },
    ],
};
