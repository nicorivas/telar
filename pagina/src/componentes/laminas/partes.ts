// La lámina de las partes (componentes/partes.ts): cuatro, una que casi no pesa y la última abierta.

import { partes } from '../partes';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'partes()', piezas: ['parte'],
    dibujo: () => partes({ accion: 'x', partes: [
        { clave: 'lo que traía', valor: 34, tinta: 'carga-hilos' }, { clave: 'lo leído', valor: 22, tinta: 'carga-leido' },
        { clave: 'lo repetido', valor: .2, tinta: 'carga-repetido' }, { clave: 'lo conversado', valor: 44, tinta: 'carga-conversacion', activa: true }] }),
    secciones: [
        {
            clave: 'pesa', selector: '.parte:nth-child(-n+2)', todas: true, nombre: 'lo que pesa', pregunta: '¿de qué está hecho?',
            intencion: 'Van en el orden en que se nombran abajo, no de mayor a menor. Así cada una está siempre en el mismo lugar.',
            partes: [
                { selector: '.parte', n: 0, nombre: 'una parte', prop: 'valor', token: '--parte', intencion: 'su ancho es lo que pesa en la suma' },
                { selector: '.parte', n: 1, en: 0, nombre: 'la raya', prop: 'gap', intencion: 'un píxel del fondo, entre dos' },
                { selector: '.parte', n: 1, nombre: 'su color', prop: 'tinta', intencion: 'qué clase de cosa es; el mismo en la lista de abajo' },
            ],
        },
        {
            clave: 'chico', selector: '.parte:nth-child(3)', nombre: 'lo que casi no', pregunta: '¿y lo muy chico?',
            intencion: 'También se ve.',
            partes: [{ selector: '.parte', n: 2, nombre: 'la mínima', prop: 'min-inline-size', intencion: 'nunca menos de dos píxeles: está, aunque no se mida' }],
        },
        {
            clave: 'abierta', selector: '.parte.activa', nombre: 'la abierta', pregunta: '¿cuál estoy mirando?',
            intencion: 'Un clic en una parte la abre abajo y dice qué tiene adentro.',
            partes: [
                { selector: '.parte.activa', en: .4, nombre: 'su raya', prop: 'activa', intencion: 'en la tinta del texto, debajo: es la que está abierta' },
                { selector: '.partes', en: 1, nombre: 'el total', prop: 'partes', token: '--partes-alto', intencion: 'la franja entera, del ancho de su lugar' },
                { nombre: 'el globo', prop: 'ayuda', intencion: 'cuánto pesa, en número' },
            ],
        },
    ],
};
