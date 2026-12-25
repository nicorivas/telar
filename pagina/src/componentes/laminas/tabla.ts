// La lámina de la tabla que corre de lado (componentes/tabla.ts): angosta a propósito, con columnas que no caben.

import { MUESTRA_TABLA } from '../muestras-tabla';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'tabla()', piezas: ['tabla'], apiladas: true, ancho: '52ch', ajenas: ['encabezado'],
    dibujo: () => `<div class="barra-de-muestra cat-enc">${MUESTRA_TABLA()}</div>`,
    secciones: [
        {
            clave: 'arriba', selector: '.encabezado', nombre: 'arriba', pregunta: '¿qué columna es?',
            intencion: 'El encabezado corre de lado con sus columnas y se queda al bajar.',
            partes: [
                { selector: '.encabezado .enc-celda[data-col="estado"]', nombre: 'una columna', prop: 'filas', intencion: 'guarda su ancho: si no caben todas, no se aprieta ni se esconde' },
                { selector: '.tabla.tabla-item', en: .9, nombre: 'el marco', prop: 'clave', intencion: 'lo que se ve; recuerda dónde quedó corrido' },
                { selector: '.tabla-cuerpo', en: .6, nombre: 'el cuerpo', prop: 'filas', intencion: 'del ancho de sus columnas: lo que pasa del marco se corre' },
            ],
        },
        {
            clave: 'seccion', selector: '.item.cabecera', nombre: 'la sección', pregunta: '¿de qué grupo son?',
            intencion: 'Mide lo que se ve y no corre de lado.',
            partes: [{ selector: '.item.cabecera .item-titulo', nombre: 'su cabecera', prop: 'seccion', intencion: 'siempre entera, por corrida que esté la tabla' }],
        },
        {
            clave: 'filas', selector: '.item:not(.cabecera, .encabezado)', todas: true, nombre: 'las filas', pregunta: '¿cuál es y qué dice?',
            intencion: 'A la izquierda, cuál es, que se queda. A la derecha, lo que se dice de ella, que corre.',
            partes: [
                { selector: '.item:not(.cabecera, .encabezado) .item-ranura', nombre: 'las ranuras', prop: 'ranuras', intencion: 'fijas, con el nombre' },
                { selector: '.item:not(.cabecera, .encabezado) .item-titulo', nombre: 'el nombre', prop: 'forma', token: '--tabla-nombre', intencion: 'fijo; se lleva lo que sobra, y si no sobra mide esto' },
                { selector: '.item:not(.cabecera, .encabezado) .item-meta', en: .2, nombre: 'lo que corre', prop: 'filas', intencion: 'sigue más allá del borde' },
                { nombre: 'la línea', prop: '(corrida)', intencion: 'a la derecha del nombre, solo cuando algo pasa por debajo' },
                { nombre: 'el ⋯', prop: 'menu', intencion: 'al pasar el mouse, en el borde que se ve y no al final de la fila' },
            ],
        },
    ],
};
