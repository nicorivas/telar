// La lámina del estado sin contenido (componentes/estado-terminal.ts): un hilo cuya terminal no se pudo abrir.

import { modalFalla } from '../estado-terminal';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'modalFalla(), modalDormido()', piezas: ['estado-'], ajenas: ['estado-capa', 'estado-lugar', 'estado-nombre-linea', 'estado-comilla', 'estado-verbo'], apiladas: true, ancho: '64ch', escala: 1.2,
    dibujo: () => `<div class="lm-capa">${modalFalla({ caso: 'no-abre', hilo: 'faro', reintentar: true, retomar: true, siguiente: 'huerta', t: 2 })}</div>`,
    secciones: [
        {
            clave: 'pasa', selector: '.ventana-cabecera', nombre: 'lo que pasa', pregunta: '¿qué pasó?',
            intencion: 'Dos líneas: lo que le pasa y por qué. Es lo primero que se lee.',
            partes: [
                { selector: '.estado-icono', nombre: 'el ícono', prop: 'caso', intencion: 'distingue el caso, con su tinta: un aro si duerme, un triángulo si falla' },
                { selector: '.estado-antes', en: .6, nombre: 'el hecho', prop: 'antes, despues', intencion: '«no se pudo abrir», «duerme»: antes o después del nombre, se ve siempre' },
                { selector: '.estado-nombre', nombre: 'el nombre', prop: 'hilo', intencion: 'entre comillas; si no cabe, es lo único que se corta' },
                { selector: '.ventana-ayuda', en: .75, nombre: 'el porqué', prop: 'porque', intencion: 'tenue y corto, sin repetir el nombre; nunca cortado' },
            ],
        },
        {
            clave: 'hacer', selector: '.botonera', nombre: 'lo que se hace', pregunta: '¿y ahora?',
            intencion: 'Primero lo que suele arreglarlo, al final la salida.',
            partes: [
                { selector: '.botonera > .boton', n: 0, nombre: 'lo primero', prop: 'botonesFalla()', intencion: 'con ⏎' },
                { selector: '.botonera > .boton:last-child', nombre: 'la salida', prop: 'siguiente', intencion: 'con ⎋: al hilo que sigue, o de vuelta al dashboard' },
            ],
        },
        {
            clave: 'fondo', selector: '.estado-falla > .estado-fondo', nombre: 'el fondo', pregunta: '¿y el resto del lugar?',
            intencion: 'No se deja en blanco: un dibujo lento llena lo que llenaría la terminal. La ventana cae a un tercio del alto.',
            partes: [{ selector: '.estado-fondo', en: .04, nombre: 'el dibujo', prop: 'ANIMACION_FALLA, ANIMACION_DORMIDO', intencion: 'uno por clase de caso; la semilla sale del nombre, así cada hilo tiene el suyo' }],
        },
    ],
};
