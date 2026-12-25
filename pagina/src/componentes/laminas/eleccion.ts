// La lámina de la elección (componentes/eleccion.ts): la grilla y el pie. Lo de adentro de cada tarjeta es de su ventana.

import { pieBotones, cancelar } from '../boton';
import { circulo } from '../circulo';
import { grilla, teclasEleccion } from '../eleccion';
import type { Lamina } from './comun';

const NOMBRES = ['taller', 'huerta', 'estudio', 'lectura', 'viaje'];
const tarjeta = (i: number, span?: number): string =>
    `<button type="button" class="mt-tarjeta${i === 0 ? ' puesto' : ''}${i === 2 ? ' es-foco' : ''}${span ? ` span-${span}` : ''}"><span class="mt-texto"><span class="mt-linea">`
        + `<span class="mt-tecla">${i + 1}</span><span class="mt-nombre">${NOMBRES[i]}</span>`
        + (i ? '' : `<span class="mt-ahora">${circulo({ tam: 'chico', lleno: 1 })}<span>ahora</span></span>`)
        + '</span><span class="mt-estado">&nbsp;</span></span></button>';

export const LAMINA: Lamina = {
    funcion: 'grilla(), teclasEleccion()', piezas: ['mt-', 'span-', 'es-'], ajenas: ['mt-texto', 'mt-linea', 'mt-estado'], apiladas: true, ancho: '66ch', escala: 1.3,
    dibujo: () => `<div class="lamina-entero sin-aire">${grilla(NOMBRES.length, tarjeta, { nombre: 'muestra' })}`
        + `${pieBotones([cancelar('cerrar')], { izq: teclasEleccion(NOMBRES.length) })}</div>`,
    secciones: [
        {
            clave: 'grilla', selector: '.mt-grilla', nombre: 'la grilla', pregunta: '¿cuál quiero?',
            intencion: 'Todas a la vista. Hasta cuatro, en una fila; más, de a tres. Lo de adentro de cada tarjeta lo dibuja su ventana.',
            partes: [
                { selector: '.mt-tecla', n: 3, nombre: 'el número', prop: '(su lugar)', intencion: 'la elige al tiro, sin recorrer' },
                { selector: '.mt-nombre', n: 3, en: .8, nombre: 'el nombre', prop: 'tarjeta(i)', intencion: 'lo que se elige' },
                { selector: '.mt-tarjeta.puesto .mt-ahora', en: .85, nombre: 'la de ahora', prop: '.puesto', intencion: 'un círculo lleno y la palabra; la ventana se abre en ella' },
                { selector: '.mt-tarjeta.es-foco', en: .55, nombre: 'la del foco', prop: ':focus', token: '--mundos-luz', intencion: 'la que elige ⏎; el foco sigue al mouse' },
                { selector: '.mt-grilla', en: 1 / 3, nombre: 'la línea', prop: 'gap', intencion: 'parte el plano de borde a borde; ninguna tarjeta tiene marco' },
                { selector: '.mt-tarjeta.span-2', en: .9, nombre: 'la estirada', prop: 'span', intencion: 'la última de una fila corta llega hasta el borde' },
            ],
        },
        {
            clave: 'pie', selector: '.botonera', nombre: 'el pie', pregunta: '¿con qué la elijo?',
            intencion: 'Las teclas a la izquierda, los botones a la derecha. En el teléfono no hay teclas: se toca.',
            partes: [{ selector: '.mt-teclas', en: .1, nombre: 'las teclas', prop: 'teclasEleccion()', intencion: 'cómo se recorre, qué números eligen y qué hace ⏎' }],
        },
    ],
};
