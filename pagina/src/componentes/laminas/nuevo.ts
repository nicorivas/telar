// La lámina de «nuevo» (componentes/acciones.ts): el + al final de la cabecera de lo que crece.

import { I } from '../../web/iconos';
import { nuevo } from '../acciones';
import { item } from '../item';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'nuevo()', piezas: ['item-accion', 'item-fin'], ancho: '40ch',
    dibujo: () => item({ variante: 'cabecera', inicio: [{ icono: I.abierto }], titulo: 'agentes',
        fijas: [{ accion: 'ver', icono: I.lista, ayuda: 'todos los agentes' }, nuevo({ accion: 'nuevo' }, 'agente nuevo')] }),
    secciones: [
        {
            clave: 'que', selector: '.item-titulo', nombre: 'lo que crece', pregunta: '¿de qué hay otro?',
            intencion: 'El + no lo dice: lo dice la cabecera donde está.',
            partes: [{ selector: '.item-titulo', nombre: 'el grupo', prop: 'titulo', intencion: 'aquí, los agentes' }],
        },
        {
            clave: 'crear', selector: '.item-fin', nombre: 'lo que se le hace', pregunta: '¿cómo agrego uno?',
            intencion: 'Las acciones del grupo, siempre a la vista. Crear es la última.',
            partes: [
                { selector: '.item-fin .item-accion', n: 0, nombre: 'otra acción', prop: 'acciones', intencion: 'las que haya, antes' },
                { selector: '.item-fin .item-accion', n: 1, nombre: 'el +', prop: 'nuevo({ accion }, ayuda)', intencion: 'crear uno; es una acción, y por eso es un ícono y no un círculo' },
                { selector: '.item-fin .item-accion', n: 1, en: 1, nombre: 'su lugar', prop: '(siempre)', intencion: 'el borde derecho, la misma columna en todas las cabeceras' },
                { nombre: 'el globo', prop: 'ayuda', intencion: 'qué crea: «agente nuevo»' },
            ],
        },
    ],
};
