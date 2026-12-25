// La lámina de la ventana (componentes/ventana.ts): una entera, la de campo y lista, y los tres lugares donde se abre.

import { I } from '../../web/iconos';
import { cancelar, pieBotones } from '../boton';
import { paleta } from '../ventana';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'ventana(), paleta()', piezas: ['ventana-'], ajenas: ['ventana-linea', 'ventana-titulo', 'ventana-cabecera', 'ventana-pie', 'ventana-cuerpo'], apiladas: true, ancho: '62ch', escala: 1.25,
    dibujo: () => '<div class="lamina-entero">' + paleta({ titulo: 'mover el hilo', ayuda: 'adónde, y sigue donde iba',
        iconos: `<span class="i">${I.adelante}</span>`, herramientas: `<span class="i">${I.estrella}</span>`, placeholder: 'máquinas', sel: 0,
        filas: [{ inicio: [{ icono: I.remoto }], titulo: 'taller' }, { inicio: [{ icono: I.remoto }], titulo: 'estudio' }],
        detalle: 'encendida; la usó hace un rato', pie: pieBotones([{ texto: 'mover', tecla: '⏎', accion: 'x' }, cancelar()]) })
        + '<div class="lm-lugares"><span class="lm-lugar centrada"></span><span class="lm-lugar arriba"></span><span class="lm-lugar junto"></span></div></div>',
    secciones: [
        {
            clave: 'cabecera', selector: '.ventana-cabecera', nombre: 'la cabecera', pregunta: '¿qué me pide?',
            intencion: 'Una cosa, en una línea. Debajo, tenue, lo que hace falta para entenderla.',
            partes: [
                { selector: '.ventana-iconos', nombre: 'el ícono', prop: 'iconos', intencion: 'qué es, o cómo está lo que muestra' },
                { selector: '.ventana-titulo', en: .66, nombre: 'el título', prop: 'titulo', intencion: 'en minúscula, en la tinta de los títulos' },
                { selector: '.ventana-ayuda', en: .33, nombre: 'la ayuda', prop: 'ayuda', intencion: 'qué pasará, o de dónde viene' },
                { selector: '.ventana-herramientas', nombre: 'las herramientas', prop: 'herramientas', intencion: 'lo que se le hace a lo que muestra' },
            ],
        },
        {
            clave: 'medio', selector: '.ventana-campo, .ventana-cuerpo', todas: true, nombre: 'lo de en medio', pregunta: '¿entre qué elijo?',
            intencion: 'El campo filtra, la lista ofrece. Cada parte va solo si hace falta; una que confirma no tiene ninguna.',
            partes: [
                { selector: '.ventana-campo', en: .56, nombre: 'el campo', prop: 'campo', intencion: 'de borde a borde, con el foco desde que se abre' },
                { selector: '.ventana-lista', en: .4, nombre: 'la lista', prop: 'cuerpo', token: '--ventana-lista-alto', intencion: 'ítems; si no queda ninguno, lo dice. Es lo único que corre' },
                { selector: '.ventana-detalle', en: .7, nombre: 'el detalle', prop: 'detalle', intencion: 'de la marcada, entero, bajo una línea' },
            ],
        },
        {
            clave: 'pie', selector: '.botonera', nombre: 'el pie', pregunta: '¿cómo salgo?',
            intencion: 'Pegado a la derecha. Lo que hace va primero; cancelar, al último.',
            partes: [{ selector: '.botonera > .boton:last-child', nombre: 'cancelar', prop: 'cancelar()', intencion: '⎋ y un clic afuera hacen lo mismo' }],
        },
        {
            clave: 'lugares', selector: '.lm-lugares', nombre: 'los lugares', pregunta: '¿dónde se abre?',
            intencion: 'Cambia dónde cae y cuánto ocupa. Lo que lleva adentro es igual.',
            partes: [
                { selector: '.lm-lugar.centrada', nombre: 'al centro', prop: "lugar: 'centrada'", intencion: 'lo que pide contestar' },
                { selector: '.lm-lugar.arriba', nombre: 'arriba', prop: "lugar: 'arriba'", intencion: 'la lista de comandos' },
                { selector: '.lm-lugar.junto', nombre: 'junto al clic', prop: "lugar: 'junto'", intencion: 'el menú: la única que no oscurece lo de atrás' },
            ],
        },
    ],
};
