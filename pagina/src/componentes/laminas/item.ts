// La lámina del ítem (componentes/item.ts): sus tres secciones y cada pieza, con su nombre, la prop que la pone y para qué está.

import { I } from '../../web/iconos';
import * as S from '../senales';
import { item, type Item } from '../item';
import type { Lamina, Seccion } from './comun';

const SECCIONES: Seccion[] = [
    {
        clave: 'inicio', selector: '.item-inicio', nombre: 'inicio', pregunta: '¿cómo está y dónde?',
        intencion: 'Círculos en ranuras de ancho fijo: lo que se lee sin leer (la prioridad, si su agente trabaja, te espera o '
            + 'terminó, si vive en otra máquina). Una ranura vacía ocupa su lugar igual, así los títulos de una lista empiezan todos en la misma columna. '
            + 'Lo que está en curso también se dice aquí, con un círculo que se mueve en su ranura (se vacía al cerrarse, gira al viajar): el texto queda quieto.',
        partes: [
            { selector: '.item-ranura', n: 0, nombre: 'ranura', prop: 'inicio[0]', intencion: 'un círculo en su color; en un hilo, la prioridad (chica: acompaña al estado)' },
            { selector: '.item-ranura', n: 1, nombre: 'ranura vacía', prop: 'inicio[1] = null', intencion: 'nada que decir, pero guarda el lugar' },
            { selector: '.item-ranura', n: 2, nombre: 'ranura', prop: 'inicio[2]', intencion: 'en un hilo, dónde vive (o el nombre de la máquina, en una ancha)' },
        ],
    },
    {
        clave: 'texto', selector: '.item-texto', nombre: 'texto', pregunta: '¿qué es?',
        intencion: 'El nombre y lo que lo califica. Es lo único que se estira: con poco ancho se corta con «…» antes de pisar el fin.',
        partes: [
            { selector: '.item-prefijo', nombre: 'prefijo', prop: 'prefijo', intencion: 'de qué tipo es: el ícono de su agente, ↳ de un hijo' },
            { selector: '.item-titulo', nombre: 'título', prop: 'titulo', intencion: 'el nombre' },
            { selector: '.item-sufijo', nombre: 'sufijo', prop: 'sufijo', intencion: 'una marca chica después: público (dos aros que se cruzan), una cuenta' },
        ],
    },
    {
        clave: 'fin', selector: '.item-fin', nombre: 'fin', pregunta: '¿qué tiene y qué le hago?',
        intencion: 'Pegado a la derecha, en columna con las otras filas: primero lo que se mira (el aviso, la meta), después lo que '
            + 'se aprieta. Las acciones de a mano no ocupan lugar: al pasar el mouse se despliegan desde la derecha sobre el final, tras un '
            + 'separador tenue que las aparta del texto (aquí, al lado, para verlas). El ⋯ va siempre al último; en el teléfono, que no tiene mouse, es lo único que queda.',
        partes: [
            { selector: '.item-aviso', nombre: 'aviso', prop: 'aviso', intencion: 'algo nuevo que pide mirarlo: un punto si hay sin leer, ⚠ abierto en dos' },
            { selector: '.item-meta', nombre: 'meta', prop: 'meta', intencion: 'un dato tenue que no se aprieta: hace cuánto, su tecla' },
            { selector: '.item-fin > .item-accion', nombre: 'fija', prop: 'fijas', intencion: 'una acción que se ve siempre: ▷ abrir el hilo de un agente que no lo tiene, ≡ ver todos los agentes' },
            { selector: '.item-menu', nombre: 'menú ⋯', prop: 'menu', intencion: 'todo lo que se le puede hacer; siempre el último, y en el teléfono lo único a la vista' },
            { selector: '.item-acciones > .item-accion:not(.item-menu)', todas: true, nombre: 'acciones', prop: 'acciones', intencion: 'las de a mano: se despliegan al pasar el mouse, tras un separador (archivar, descartar)' },
        ],
    },
];

/** El ítem de la lámina: un hilo con todas las piezas (y una ranura vacía). */
const EJEMPLO: Item = {
    inicio: [S.prioridad(1, false, 'prioridad alta'), null, S.remoto('vive en servidor')],
    prefijo: [{ texto: 'A', tono: 'agente', ayuda: 'de agente:archivista' }], titulo: 'faro', sufijo: [S.publico('público')],
    aviso: S.nuevo('algo nuevo'), meta: { texto: '49m' },
    fijas: [{ accion: 'abrir-agente', id: 'archivista', icono: I.correr, ayuda: 'abrir su hilo' }],
    menu: { accion: 'menu', id: 'faro', icono: I.menu, ayuda: 'más' },
    acciones: [{ accion: 'archivar', id: 'faro', icono: I.archivar, ayuda: 'archivar' }, { accion: 'cerrar', id: 'faro', icono: I.descartar, peligro: true, ayuda: 'descartar' }],
    accion: 'ir', id: 'faro',
};

export const LAMINA: Lamina = { funcion: 'item()', dibujo: () => item(EJEMPLO), secciones: SECCIONES, piezas: ['item-'] };
