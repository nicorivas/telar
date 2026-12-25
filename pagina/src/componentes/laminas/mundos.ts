// La lámina de la ventana de mundos (componentes/mundos-ventana.ts), con uno elegido a mano.

import { tarjetasDeMundos, ventanaMundos } from '../mundos-ventana';
import type { Mundo } from '../modos-mundos';
import type { Lamina } from './comun';

const MUNDOS: Mundo[] = [
    { clave: 'taller', nombre: 'taller', color: 'cian', horario: [{ dias: [1, 2, 3, 4, 5], desde: 540, hasta: 1080 }] },
    { clave: 'huerta', nombre: 'huerta', color: 'verde' }];
const AHORA = new Date('2026-06-03T10:00:00');

export const LAMINA: Lamina = {
    funcion: 'ventanaMundos()', piezas: ['mt-'], ajenas: ['mt-texto', 'mt-linea', 'mt-grilla', 'mt-tarjeta', 'mt-teclas', 'mt-lienzo'], apiladas: true, ancho: '98ch', escala: 1,
    dibujo: () => '<div class="lamina-entero">' + ventanaMundos(tarjetasDeMundos({ mundo: 'huerta', por: 'a-mano', hasta: new Date('2026-06-03T18:00:00'), luego: 'taller' }, MUNDOS, AHORA), { aMano: true, t: 2 }) + '</div>',
    secciones: [
        {
            clave: 'cabecera', selector: '.ventana-cabecera', nombre: 'la cabecera', pregunta: '¿qué cambia?',
            intencion: 'Dice lo que hace elegir uno, y cuánto dura.',
            partes: [{ selector: '.mt-planeta', nombre: 'el planeta', prop: '(siempre)', intencion: 'el mismo del botón que la abre' }],
        },
        {
            clave: 'lugares', selector: '.mt-grilla', nombre: 'los mundos', pregunta: '¿dónde quiero estar?',
            intencion: 'Uno al lado del otro, como lugares. El último, «ambos», no filtra nada.',
            partes: [
                { selector: '.mt-arte', n: 0, en: .82, nombre: 'el dibujo', prop: 'arte', intencion: 'cada mundo el suyo, hecho de letras; se mueve lento' },
                { selector: '.mt-tecla', n: 0, nombre: 'el número', prop: 'tecla', intencion: 'lo elige sin recorrer' },
                { selector: '.mt-nombre', n: 0, en: .6, nombre: 'el nombre', prop: 'nombre, color', token: '--mundo-c', intencion: 'en su tinta: la misma de su botón y de sus marcas' },
                { selector: '.mt-horario', n: 0, en: .55, nombre: 'cuándo rige', prop: 'horario', intencion: 'sus horas; o que solo se pone a mano' },
                { selector: '.mt-tarjeta:not(.puesto) .mt-estado', n: 0, en: .34, nombre: 'el que viene', prop: 'luego', intencion: 'desde cuándo, si el horario cambia a él' },
                { selector: '.puesto .mt-ahora', en: .7, nombre: 'el de ahora', prop: 'puesto', intencion: 'encendido; los demás esperan, más tenues' },
                { selector: '.puesto .mt-estado', en: .25, nombre: 'por qué', prop: 'por, hasta', intencion: 'por su horario o a mano, y hasta cuándo' },
            ],
        },
        {
            clave: 'pie', selector: '.botonera', nombre: 'el pie', pregunta: '¿y si quiero que cambie solo?',
            intencion: 'Las teclas a la izquierda; los botones, a la derecha.',
            partes: [{ selector: '.botonera > .boton', n: 0, en: .3, nombre: 'volver al horario', prop: 'aMano', intencion: 'suelta lo elegido a mano; apagado si ya rige el horario' }],
        },
    ],
};
