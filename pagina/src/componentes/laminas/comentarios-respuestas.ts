// La lámina de la hoja «comentarios» (web/respuestas.ts): uno abierto que espera y uno que ya llegó.

import { muestra, type HiloRespuesta } from '../../web/respuestas';
import type { Lamina } from './comun';

const comentario = (id: string, numero: number, cita: string, cuerpo: string, entregado = ''): HiloRespuesta => ({
    id, estado: 'abierto', creado: '', anclado: true, metodo: 'exacto', confianza: 1, linea: null, linea_fin: null, actual: null, inicio: 0, fin: 1, cita, antes: '', despues: '',
    comentarios: [{ id: 'c', autor: 'tú', cuerpo, fecha: '2026-06-03T10:05:00' }], conversacion: 'x', entregado, en_camino: false,
    respuesta: { id: `m${numero}`, inicio: numero === 2 ? 'Hay tres maneras de regar' : '', pregunta: '', hora: '', numero, total: 2, hallada: true, actual: true } } as HiloRespuesta);

export const LAMINA: Lamina = {
    funcion: 'web/respuestas.ts', piezas: ['coment-'], ajenas: ['coment-filas', 'coment-tarjeta', 'coment-lista', 'coment-uno', 'coment-problema'],
    apiladas: true, ancho: '56ch', escala: 1.3,
    dibujo: () => `<div class="lamina-entero cat-comentarios"><div class="cat-com-hoja lado-comentarios">${muestra({ hilo: 'faro', maquina: '', conversacion: 'x', autor: 'tú', gancho: true, hecho: '',
        hilos: [comentario('a', 2, 'un riego largo por semana', 'en verano no alcanza'), comentario('b', 1, 'el borrador está en docs', 'falta el plano', '2026-06-03T09:30:00')] }, { abierto: 'a' }).hoja}</div></div>`,
    secciones: [
        {
            clave: 'espera', selector: '.coment-fila.activa', nombre: 'el que espera', pregunta: '¿ya se lo dije?',
            intencion: 'Todavía no. Va con tu próximo mensaje, y hasta entonces se puede cambiar.',
            partes: [
                { selector: '.coment-num', n: 0, nombre: 'el número', prop: '(su lugar)', intencion: 'el mismo que lleva la marca en la respuesta' },
                { selector: '.coment-estado.va', en: .9, nombre: 'cómo va', prop: 'estadoDe()', intencion: 'va con tu próximo mensaje, en camino o entregado' },
                { selector: '.activa > .coment-fila-cab > .coment-linea', en: .8, nombre: 'en cuál', prop: 'dondeDe()', intencion: 'qué respuesta de la conversación' },
                { selector: '.activa .coment-respuesta', en: .74, nombre: 'cómo empieza', prop: 'sobre()', intencion: 'la respuesta, para ubicarla' },
                { selector: '.activa .coment-cita', en: .42, nombre: 'el tramo', prop: 'cita', intencion: 'lo que marcaste, entre comillas; un clic lleva a él' },
                { selector: '.coment-quien > .coment-autor', en: 1, nombre: 'quién', prop: 'autor, fecha', intencion: 'y cuándo' },
                { selector: '.coment-cuerpo', en: .32, nombre: 'lo que dijiste', prop: 'cuerpo', intencion: 'entero, con su formato' },
                { selector: '.coment-fecha + .coment-iconos > .coment-icono', n: 0, nombre: 'editar, borrar', prop: 'editable()', intencion: 'entregado, solo se borra; nunca se responde: el agente contesta en la conversación' },
            ],
        },
        {
            clave: 'llego', selector: '.coment-fila:not(.activa)', nombre: 'el que llegó', pregunta: '¿cuáles ya sabe?',
            intencion: 'Queda tenue y cerrado, con la fecha en que le llegó. Un clic lo abre.',
            partes: [
                { selector: '.coment-estado.entregado', en: .45, nombre: 'cuándo', prop: 'entregado', intencion: 'el día y la hora en que le llegó' },
                { selector: '.coment-texto', en: .55, nombre: 'un resumen', prop: 'cuerpo', intencion: 'el comienzo de lo que dijiste' },
            ],
        },
    ],
};
