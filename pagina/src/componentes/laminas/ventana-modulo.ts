// La lámina de la ventana de un módulo (componentes/ventana-modulo.ts): dos mensajes nuevos y uno de antes.

import type { JsonAccionVentana, JsonVentana } from '../../cli';
import { propsVentanaModulo } from '../ventana-modulo';
import { ventana } from '../ventana';
import type { Lamina } from './comun';

const boton = (texto: string, en: 'pie' | 'cabecera', icono: string, o: Partial<JsonAccionVentana> = {}): JsonAccionVentana => ({ texto, tecla: '', en, despues: null, icono, ...o });
const linea = (de: string, min: number, texto: string, nueva = true) => ({ de, ts: `2026-06-03T10:${min}:00`, texto, marca: '', nueva, mia: de === 'yo' });
const VENTANA: JsonVentana = {
    modulo: 'chat', id: 'x', version: '1', mundo: '', titulo: 'Ana', ayuda: '', icono: 'persona', desde: '', nuevos: 2, escape: 2,
    lineas: [linea('yo', 12, '¿llegó la tela?', false), linea('Ana', 41, 'llegó recién'), { ...linea('Ana', 42, 'falta un rollo'), marca: 'nota de voz 0:08' }],
    responder: { verbo: 'x', params: {}, campo: 'texto', placeholder: 'responder…', largo: 4000, despues: null },
    acciones: [boton('abrir el chat', 'cabecera', 'externo'), boton('a un agente', 'cabecera', 'instruccion'),
        boton('en 15 minutos', 'pie', 'aplazar', { corto: '15m' }), boton('en una hora', 'pie', 'aplazar', { corto: '1h', tecla: '2' })],
};

export const LAMINA: Lamina = {
    funcion: 'propsVentanaModulo()', piezas: ['vm-'], ajenas: ['vm-lineas', 'vm-texto', 'vm-tipo', 'vm-falla', 'vm-herramientas', 'vm-responder'], apiladas: true, ancho: '62ch', escala: 1.25,
    dibujo: () => '<div class="lamina-entero">' + ventana(propsVentanaModulo(VENTANA, { cola: 3, quieta: true, ahora: Date.parse('2026-06-03T10:45:00') })) + '</div>',
    secciones: [
        {
            clave: 'quien', selector: '.ventana-cabecera', nombre: 'quién', pregunta: '¿quién es?',
            intencion: 'Sale sola, así que se presenta en una línea.',
            partes: [
                { selector: '.vm-icono', nombre: 'de dónde', prop: 'icono', intencion: 'de foco, y qué es: una persona, un grupo, un aviso' },
                { selector: '.vm-nuevos', nombre: 'cuánto', prop: 'nuevos', intencion: 'los que no has leído' },
                { selector: '.vm-cola', nombre: 'la cola', prop: 'cola', intencion: 'cuántas ventanas más esperan detrás' },
                { selector: '.vm-quieta', nombre: 'quieta', prop: 'quieta', intencion: 'no te quitó el teclado; un clic la toma' },
                { selector: '.vm-herr', n: 0, nombre: 'a otra parte', prop: "en: 'cabecera'", intencion: 'abrir el chat, mandárselo a un agente' },
            ],
        },
        {
            clave: 'dijo', selector: '.vm-lineas', nombre: 'lo que dice', pregunta: '¿qué quiere?',
            intencion: 'Un poco de antes, para el contexto, y lo nuevo. Tal cual lo escribió, como texto.',
            partes: [
                { selector: '.vm-hora', n: 2, en: .6, nombre: 'la hora', prop: 'lineas[].ts', intencion: 'con el día, si no es de hoy' },
                { selector: '.vm-linea .vm-de', n: 2, en: .6, nombre: 'quién habla', prop: 'lineas[].de', intencion: 'tú en verde, los demás en azul' },
                { selector: '.vm-marca', en: .78, nombre: 'qué era', prop: 'lineas[].marca', intencion: 'lo que no llegó como texto: una nota de voz, una foto' },
                { selector: '.vm-raya', en: .75, nombre: 'la raya', prop: 'lineas[].nueva', intencion: 'desde aquí es nuevo' },
            ],
        },
        {
            clave: 'responder', selector: '.vm-responder, .botonera', todas: true, nombre: 'responder', pregunta: '¿ahora, o después?',
            intencion: 'Contestar o aplazar. Cerrarla es aplazar lo más corto: nunca se da por leído.',
            partes: [
                { selector: '.vm-caja', en: .5, nombre: 'la caja', prop: 'responder', intencion: 'se escribe y ⌘⏎ lo manda' },
                { selector: '.botonera > .boton', n: 1, en: .5, nombre: 'un plazo', prop: "icono: 'aplazar'", intencion: 'cuánto falta para que vuelva a salir, y su tecla; el de ⎋ es el más corto' },
            ],
        },
    ],
};
