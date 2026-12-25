// La lámina de las casillas (componentes/casillas.ts), con la acción en curso.

import { I } from '../../web/iconos';
import { casillas } from '../casillas';
import { circulo } from '../circulo';
import type { Lamina } from './comun';

const grupo = (n: number): string => `.casillas-grupo:nth-child(${2 * n - 1})`;

export const LAMINA: Lamina = {
    funcion: 'casillas()', piezas: ['casilla'], ajenas: ['casilla-con-rapidas', 'casillas-grupo', 'casilla-nombre'], ancho: '72ch', escala: 1.3,
    dibujo: () => casillas({ accion: 'x', haciendo: `${circulo({ tam: 'chico', mov: 'gira' })} guardando`, grupos: [
        [{ valor: 'ver', nombre: 'ver', icono: I.documento, color: 'azul', ayuda: 'su ficha entera', tecla: '⏎' }],
        [{ valor: 'hecha', nombre: 'hecha', icono: I.hecha, color: 'verde', ayuda: 'ya está', tecla: 'h' }],
        [{ valor: 'posponer', nombre: 'posponer', icono: I.aplazar, color: 'amarillo', ayuda: 'que no se muestre hasta otro día',
            rapidas: [{ valor: 'lun', texto: 'lun 16', nombre: 'el lunes', ayuda: 'al lunes' }, { valor: 'vie', texto: 'vie 20', nombre: 'el viernes', ayuda: 'al viernes' }] },
        { valor: 'tamano', nombre: 'tamaño', icono: I.tamano, color: 'amarillo', padre: true, ayuda: 'cuánto toma',
            rapidas: [{ valor: 'rapida', texto: 'rápida', nombre: 'es rápida', ayuda: 'media hora' }, { valor: 'larga', texto: 'larga', nombre: 'es larga', ayuda: 'horas' }] }],
        [{ valor: 'descartar', nombre: 'descartar', icono: I.descartar, color: 'rojo', ayuda: 'no se va a hacer' }]] }),
    secciones: [
        {
            clave: 'solas', selector: `${grupo(1)}, ${grupo(2)}`, todas: true, nombre: 'de un clic', pregunta: '¿qué le hago?',
            intencion: 'Un ícono en la tinta de lo que hace. Siempre en el mismo lugar, aunque falte alguna.',
            partes: [
                { selector: '.casilla > .i', n: 0, nombre: 'la casilla', prop: 'icono, color', token: '--casilla-c', intencion: 'se aprieta, y recibe la tarjeta que se suelta encima' },
                { selector: '.casilla-tecla', n: 0, nombre: 'la tecla', prop: 'tecla', intencion: 'la que hace lo mismo; se aprende mirando' },
                { selector: '.casillas > .casillas-corte', n: 0, nombre: 'el corte', prop: 'grupos', intencion: 'aparta lo que hace una cosa de lo que hace otra' },
                { nombre: 'el nombre', prop: 'nombre', intencion: 'en el globo; a la vista mientras se arrastra una tarjeta' },
            ],
        },
        {
            clave: 'rapidas', selector: grupo(3), nombre: 'con rápidas', pregunta: '¿y lo que elijo siempre?',
            intencion: 'La casilla abre una ventana. Sus rápidas se la ahorran.',
            partes: [
                { selector: `${grupo(3)} .casilla-rapidas .casilla-rapida`, n: 0, nombre: 'una rápida', prop: 'rapidas', intencion: 'una palabra, en la tinta de su casilla: lo hace al tiro' },
                { selector: '.casilla.padre > .i', nombre: 'la que no se aprieta', prop: 'padre', intencion: 'solo dice de qué son las que siguen' },
            ],
        },
        {
            clave: 'quita', selector: grupo(4), nombre: 'la que quita', pregunta: '¿y si no va?',
            intencion: 'Al final y en rojo, lejos de las de todos los días.',
            partes: [{ selector: `${grupo(4)} .casilla > .i`, nombre: 'descartar', prop: "color: 'rojo'", intencion: 'sale de la lista' }],
        },
        {
            clave: 'curso', selector: '.casillas-haciendo', nombre: 'en curso', pregunta: '¿ya está?',
            intencion: 'Solo mientras telar responde.',
            partes: [{ selector: '.casillas-haciendo', en: .1, nombre: 'haciendo', prop: 'haciendo, ocupadas', intencion: 'un círculo que gira; entretanto las demás se apagan y no se aprietan' }],
        },
    ],
};
