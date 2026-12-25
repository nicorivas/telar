// La lámina de la hoja (web/lado.ts): abierta, con sus pestañas, y la franja que queda al plegarla.

import { I } from '../../web/iconos';
import { pestanas } from '../pestanas';
import { enPlano, plano, type Lamina } from './comun';

const pliegue = (icono: string): string => `<a class="lado-pliegue i">${icono}</a>`;

export const LAMINA: Lamina = {
    funcion: 'web/lado.ts', piezas: ['lado-'], ajenas: ['lado-hojas', 'lado-barra'], ancho: '84ch', escala: 1.2,
    dibujo: () => '<div class="lm-lados"><div class="lm-lado">' + pestanas({ nombre: 'hojas', accion: 'hoja', activa: 'notas', clases: ['lado-hojas'], fin: pliegue(I.plegado), pestanas: [
        { valor: 'ficha', nombre: 'ficha', icono: I.ficha }, { valor: 'notas', nombre: 'notas', icono: I.borrador, cuenta: 3, nuevo: 'agente' },
        { valor: 'comentarios', nombre: 'comentarios', icono: I.escribir, cuenta: 1, cuentaAtencion: true }] })
        + plano('"hoja"', [{ clave: 'hoja', dice: 'la hoja abierta', filas: 5 }]) + '</div>'
        + `<div class="lm-lado plegada"><div class="lado-barra">${pliegue(I.atras)}</div><a class="lado-notas-cuenta nuevas"><span class="i">${I.borrador}</span>3</a><div class="lado-vertical">notas</div></div></div>`,
    secciones: [
        {
            clave: 'abierta', selector: '.lm-lado', nombre: 'abierta', pregunta: '¿qué más sé de esto?',
            intencion: 'Al lado de lo que se mira, sin taparlo. Trae varias y se ve una.',
            partes: [
                { selector: '.pestana.si', en: .2, nombre: 'la que se ve', prop: 'pestanas()', intencion: 'encendida; las que no caben van al «⋯»' },
                { selector: '.pestana.si .pestana-cuenta', nombre: 'la cuenta', prop: 'cuenta', intencion: 'cuántas hay adentro; solo si hay' },
                { selector: '.lm-lado:not(.plegada) .lado-pliegue', nombre: 'plegar', prop: 'PLEGAR', intencion: 'al borde, siempre en el mismo lugar' },
                { selector: enPlano('hoja'), en: .1, nombre: 'la hoja', prop: '--lado-ancho', intencion: 'una cosa sobre lo de al lado; corre sola y su ancho se arrastra' },
            ],
        },
        {
            clave: 'plegada', selector: '.lm-lado.plegada', nombre: 'plegada', pregunta: '¿y si me estorba?',
            intencion: 'Queda una franja. Dice lo justo para saber si vale la pena abrirla.',
            partes: [
                { selector: '.lm-lado .lado-notas-cuenta', en: .9, nombre: 'lo nuevo', prop: 'notas', intencion: 'cuántas notas; en violeta si un agente dejó una que no has visto' },
                { selector: '.lm-lado .lado-vertical', en: .1, nombre: 'el rótulo', prop: '(la que se ve)', intencion: 'de pie; un clic la vuelve a abrir' },
            ],
        },
    ],
};
