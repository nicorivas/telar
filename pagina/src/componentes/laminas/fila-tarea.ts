// La lámina de la fila de una tarea (vistas/dashboard/fila-tarea.ts): un ítem con todo lo que una tarea puede decir.

import { filaTarea } from '../../vistas/dashboard/fila-tarea';
import type { Lamina } from './comun';

const TAREA: Parameters<typeof filaTarea>[0] = {
    ref: 'T84', texto: 'Pedir tela', hilo: 'faro', cuando: '', dias: -2, enCurso: false, avance: 'pregunta', urgencia: 1, urgente: false,
    fila: { texto: 'Pedir tela', ficha: true, id: 'T84', prioridad: 1, dueno: 'Bruno', avance: 'pregunta', estrella: true } as unknown as Parameters<typeof filaTarea>[0]['fila'],
};

export const LAMINA: Lamina = {
    funcion: 'filaTarea()', piezas: ['item-'], ajenas: ['item-accion'], ancho: '82ch', escala: 1.2,
    dibujo: () => filaTarea(TAREA, { proyecto: { nombre: 'faro', corto: 'faro', ruta: 'proyectos/faro' } }),
    secciones: [
        {
            clave: 'inicio', selector: '.item-inicio', nombre: 'inicio', pregunta: '¿cuánto importa y cuál es?',
            intencion: 'Cuatro ranuras, siempre las mismas. Las dos primeras se leen sin leer; las otras dos son texto de ancho fijo, y en una lista hacen columnas.',
            partes: [
                { selector: '.item-ranura', n: 0, nombre: 'la prioridad', prop: 'prioridad', intencion: 'un círculo chico; la urgente, lleno y en rojo' },
                { selector: '.item-ranura', n: 1, nombre: 'el estado', prop: 'trabajo, rev', intencion: 'el del hilo que la tiene en sus manos, o te espera; vacío si no pasa nada' },
                { selector: '.item-ranura', n: 2, nombre: 'el código', prop: 'ref', intencion: 'con él se la nombra en cualquier parte' },
                { selector: '.item-ranura', n: 3, en: .2, nombre: 'el proyecto', prop: 'proyecto', intencion: 'un clic lleva a él; dentro de un proyecto no se repite' },
            ],
        },
        {
            clave: 'texto', selector: '.item-texto', nombre: 'texto', pregunta: '¿qué hay que hacer?',
            intencion: 'Una línea. Antes del título, solo lo que cambia cómo se lee.',
            partes: [
                { selector: '.item-prefijo', n: 0, nombre: 'lo que dejó', prop: 'avance', intencion: 'la palabra de un agente: preguntó, la dejó preparada, propone cerrarla' },
                { selector: '.item-prefijo', n: 1, nombre: 'de quién es', prop: 'dueno', intencion: 'solo si es de otra persona; la propia no dice nada' },
                { selector: '.item-titulo', nombre: 'el título', prop: 'texto', intencion: 'lo que hay que hacer, con el verbo adelante' },
            ],
        },
        {
            clave: 'fin', selector: '.item-fin', nombre: 'fin', pregunta: '¿para cuándo y qué le hago?',
            intencion: 'La fecha, siempre en el borde. Al pasar el mouse, lo de todos los días.',
            partes: [
                { selector: '.item-aviso', nombre: 'la estrella', prop: 'estrella', intencion: 'un aro con un punto: la señalaste entre las demás' },
                { selector: '.item-meta', nombre: 'la fecha', prop: 'dias', intencion: 'cuánto falta; vencida, en rojo; hoy y mañana, en la tinta de la atención' },
                { selector: '.item-acciones > .item-accion:not(.item-menu)', todas: true, nombre: 'las acciones', prop: 'acciones', intencion: 'estrella, otra fecha, instrucción y hecha' },
                { selector: '.item-menu', nombre: 'el ⋯', prop: 'menu', intencion: 'la prioridad, el responsable y lo que traiga su proveedor' },
            ],
        },
    ],
};
