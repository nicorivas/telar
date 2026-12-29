// La lámina de la prioridad (componentes/prioridad.ts): dos filas con su señal, y el menú que abre un clic en ella.

import { filasMenu, opcionesEditor } from '../campo-editable';
import { item } from '../item';
import { PRIORIDAD, senal } from '../prioridad';
import { ventana } from '../ventana';
import type { Lamina } from './comun';

const hace = { accion: 'x', id: 'faro' };

export const LAMINA: Lamina = {
    funcion: 'senal()', piezas: ['cambia', 'm-'], ancho: '26ch', escala: 1.8,
    dibujo: () => `<div class="lm-grupo">${item({ titulo: 'faro', inicio: [senal(1, { hace })] })}${item({ titulo: 'huerto', inicio: [senal(0, { hace })] })}</div>`
        + ventana({ lugar: 'junto', clase: 'ventana-menu', cuerpo: `<div class="ventana-lista m-lista">${filasMenu(opcionesEditor(PRIORIDAD, '1'), 0)}</div>` }),
    secciones: [
        {
            clave: 'senal', selector: '.lm-grupo', nombre: 'la señal', pregunta: '¿cuánto importa?',
            intencion: 'Se lee por cuánto llena está el círculo. Va primera en la fila, y toda la columna se compara de una mirada.',
            partes: [
                { selector: '.item-ranura.cambia', n: 0, nombre: 'la señal', prop: 'nivel: 1', intencion: 'llena, a medias o un aro; el clic en ella es suyo, no de la fila' },
                { selector: '.item-ranura.cambia', n: 1, nombre: 'el punto', prop: 'nivel: 0', intencion: 'sin prioridad; se aprieta igual, para darle una' },
                { nombre: 'el globo', prop: 'hace, porque', intencion: '«prioridad alta · clic: cambiarla», o por qué no se cambia aquí' },
            ],
        },
        {
            clave: 'menu', selector: '.m-lista', nombre: 'el menú', pregunta: '¿cuál le pongo?',
            intencion: 'Sale junto a la señal, con las cuatro a la vista. Elegir una lo cierra y la guarda.',
            partes: [
                { selector: '.m-fila', n: 1, nombre: 'un nivel', prop: 'PRIORIDAD.opciones', intencion: 'su señal y su palabra, la misma que se escribe en el documento' },
                { selector: '.m-fila .item-meta', nombre: 'la de ahora', prop: 'marcada', token: '--acento', intencion: 'la ✓; el menú abre con ella elegida' },
                { selector: '.m-fila', n: 3, nombre: 'ninguna', prop: 'sinValor', intencion: 'una más de la lista: no hay que quitar nada' },
            ],
        },
    ],
};
