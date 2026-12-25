// La lámina de la ventana de modos (componentes/modos-ventana.ts): tres, con el segundo puesto.

import { I } from '../../web/iconos';
import { ventanaModos } from '../modos-ventana';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'ventanaModos()', piezas: ['mt-', 'mv-'], ajenas: ['mt-texto', 'mt-linea', 'mt-grilla', 'mt-tarjeta', 'mv-tarjeta'], apiladas: true, ancho: '64ch', escala: 1.25,
    dibujo: () => '<div class="lamina-entero">' + ventanaModos([
        { clave: 'todo', nombre: 'todo', icono: I.capas, que: 'todas las pestañas, todos los hilos', puesto: false, tecla: '1' },
        { clave: 'foco', nombre: 'foco', icono: I.foco, que: 'solo la terminal; calla los avisos', puesto: true, tecla: '2' },
        { clave: 'lectura', nombre: 'lectura', icono: I.libro, que: 'pestañas: lecturas, notas', puesto: false, tecla: '3' }]) + '</div>',
    secciones: [
        {
            clave: 'cabecera', selector: '.ventana-cabecera', nombre: 'la cabecera', pregunta: '¿qué elijo?',
            intencion: 'Una palabra. La lista se explica sola.',
            partes: [{ selector: '.mt-planeta', en: 1, nombre: 'el ícono', prop: '(siempre)', intencion: 'el mismo del botón que la abre' }],
        },
        {
            clave: 'modos', selector: '.mt-grilla', nombre: 'los modos', pregunta: '¿cómo quiero mirar?',
            intencion: 'Uno bajo otro, de dos líneas: cómo se llama y qué se verá. Se elige sabiendo.',
            partes: [
                { selector: '.mt-tecla', n: 2, en: .1, nombre: 'el número', prop: 'tecla', intencion: 'lo pone sin recorrer' },
                { selector: '.mv-icono', n: 2, en: .9, nombre: 'el ícono', prop: 'icono', intencion: 'queda en la cabecera mientras rige' },
                { selector: '.mt-nombre', n: 2, en: .6, nombre: 'el nombre', prop: 'nombre', intencion: 'una palabra' },
                { selector: '.mv-que', n: 2, en: .52, nombre: 'qué se verá', prop: 'queHace()', intencion: 'sale de sus ajustes: qué pestañas, qué hilos, qué calla' },
                { selector: '.puesto .mt-ahora', en: .85, nombre: 'el de ahora', prop: 'puesto', intencion: 'un círculo lleno y la palabra; la ventana se abre en él' },
            ],
        },
        {
            clave: 'pie', selector: '.botonera', nombre: 'el pie', pregunta: '¿y si ninguno me sirve?',
            intencion: 'Los mismos lugares que en la de mundos.',
            partes: [
                { selector: '.mt-teclas', en: .5, nombre: 'las teclas', prop: 'teclasEleccion()', intencion: 'recorrer, elegir, poner' },
                { selector: '.botonera > .boton', n: 0, nombre: 'editar', prop: "accion: 'editar'", intencion: 'a la configuración: cambiar uno, o hacer otro' },
            ],
        },
    ],
};
