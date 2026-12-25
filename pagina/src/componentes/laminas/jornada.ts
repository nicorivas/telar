// La lámina del día en una línea (componentes/jornada.ts), a las 10:10 de un día con de todo.

import { jornada } from '../jornada';
import type { Lamina } from './comun';

const h = (hora: number, min = 0): number => hora * 60 + min;

export const LAMINA: Lamina = {
    funcion: 'jornada()', piezas: ['jornada-', 'j-'], ajenas: ['jornada-fila'], ancho: '64ch',
    dibujo: () => jornada({ ahora: h(10, 10), desde: h(9), hasta: h(18), tramos: [
        { inicio: h(11, 30), fin: h(12, 30), titulo: 'Revisión de diseño', clase: 'reunion' },
        { inicio: h(13), fin: h(14), titulo: 'Almuerzo', clase: 'rutina' },
        { inicio: h(15), fin: h(16, 30), titulo: 'Comité', clase: 'reunion', respuesta: 'sin_responder' }] }),
    secciones: [
        {
            clave: 'barra', selector: '.jornada-barra', nombre: 'la barra', pregunta: '¿cómo viene el día?',
            intencion: 'Lo que queda, a escala. Se mira de reojo: ocupado o libre.',
            partes: [
                { selector: '.jornada-barra', en: 0, nombre: 'ahora', prop: 'ahora', intencion: 'donde empieza; la barra se acorta mientras pasa el día' },
                { selector: '.j-tramo.reunion', n: 0, nombre: 'la reunión', prop: "clase: 'reunion'", token: '--jornada-reunion', intencion: 'llena: es con otras personas' },
                { selector: '.j-tramo.rutina', nombre: 'lo propio', prop: "clase: 'rutina'", token: '--jornada-bloque', intencion: 'tenue: un bloque o el almuerzo; no se nombra' },
                { selector: '.j-tramo.sin-responder', nombre: 'sin responder', prop: 'respuesta', intencion: 'solo el borde: todavía no dices si vas' },
                { selector: '.jornada-barra', en: 1, nombre: 'el fin', prop: 'hasta', token: '--jornada-barra', intencion: 'el de la jornada, o el de la última reunión si termina después' },
            ],
        },
        {
            clave: 'texto', selector: '.jornada-texto', nombre: 'la frase', pregunta: '¿cuánto falta?',
            intencion: 'Solo la próxima. Durante una reunión dice «queda», y es lo que falta para que termine.',
            partes: [
                { selector: '.j-que', en: .3, nombre: 'qué es', prop: 'estado', intencion: '«en», antes de una reunión; «queda», durante' },
                { selector: '.j-dura', nombre: 'cuánto', prop: 'dura', token: '--jornada-libre-texto, --jornada-poco', intencion: 'lo último que se suelta cuando falta ancho; a menos de diez minutos, en la tinta del cuidado' },
                { selector: '.j-luego', nombre: 'el nombre', prop: 'titulo', intencion: 'hasta veinte letras; la hora y el nombre entero, en el globo' },
            ],
        },
    ],
};
