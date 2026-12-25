// La lámina del encabezado de tabla (componentes/encabezado.ts), sobre filas que son ítems.

import { I } from '../../web/iconos';
import { encabezado } from '../encabezado';
import type { Lamina } from './comun';

const columna = (clave: string): string => `.enc-celda[data-col="${clave}"]`;

export const LAMINA: Lamina = {
    funcion: 'encabezado()', piezas: ['encabezado', 'enc-'], ajenas: ['encabezado-item'],
    dibujo: () => encabezado({ forma: 'item', ranuras: 2, titulo: { clave: 'nombre', nombre: 'proyecto', orden: 'nombre' },
        orden: { grupo: 'muestra', activa: 'plazo' }, columnas: [
            { clave: 'plazo', nombre: 'plazo', letras: 8, ancho: '8ch', orden: 'plazo' },
            { clave: 'avance', nombre: 'avance', letras: 4, ancho: '4ch' },
            { clave: 'tareas', nombre: 'tareas', letras: 3, ancho: '3ch', icono: I.lista, orden: 'tareas' }] }),
    secciones: [
        {
            clave: 'inicio', selector: '.item-inicio', nombre: 'inicio', pregunta: '¿dónde empieza el nombre?',
            intencion: 'Las mismas ranuras de las filas, vacías. Sin ellas, el encabezado empezaría antes que lo que nombra.',
            partes: [{ selector: '.item-ranura', n: 0, nombre: 'las ranuras', prop: 'ranuras', intencion: 'guardan el lugar; no tienen nombre, porque un círculo se entiende solo' }],
        },
        {
            clave: 'nombre', selector: '.item-texto', nombre: 'el nombre', pregunta: '¿qué es cada fila?',
            intencion: 'La columna que se lleva el ancho que sobra.',
            partes: [{ selector: columna('nombre'), nombre: 'su nombre', prop: 'titulo', intencion: 'qué clase de cosas hay en la lista; justo sobre los nombres' }],
        },
        {
            clave: 'columnas', selector: '.item-meta', nombre: 'las demás', pregunta: '¿qué dice cada columna?',
            intencion: 'Cada nombre va en una celda del ancho de su columna, y no la ensancha.',
            partes: [
                { selector: columna('plazo'), en: .2, nombre: 'la que ordena', prop: 'orden.activa', token: '--titulo', intencion: 'en el color del orden; otro clic vuelve al de siempre' },
                { selector: columna('avance'), nombre: 'cortado', prop: 'letras', intencion: 'no cabe y ningún ícono lo dice: se corta con «…»' },
                { selector: `${columna('tareas')} .enc-nombre + .enc-icono`, nombre: 'en ícono', prop: 'icono', intencion: 'no cabe y hay un ícono obvio: toma el lugar de la palabra' },
                { selector: '.encabezado', en: 1, nombre: 'la línea', prop: '(siempre)', intencion: 'de borde a borde: abajo empiezan las filas' },
                { nombre: 'el globo', prop: 'ayuda', intencion: 'el nombre entero, qué dice la columna y qué hace el clic' },
                { nombre: 'antes del nombre', prop: 'antes', intencion: 'una columna que va primero, como un código' },
            ],
        },
    ],
};
