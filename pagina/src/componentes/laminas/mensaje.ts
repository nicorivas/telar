// La lámina de la barra de mensaje (componentes/mensaje.ts), con algo escrito y uno ya mandado.

import { I } from '../../web/iconos';
import { barraMensaje } from '../mensaje';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'barraMensaje()', piezas: ['mensaje-'], ajenas: ['mensaje-fila'], apiladas: true, ancho: '64ch', escala: 1.4,
    dibujo: () => barraMensaje({ llave: 'muestra', texto: 'pídele dos muestras más', placeholder: 'escríbele a faro',
        destino: { valor: '', nombre: 'faro', icono: I.terminal, color: 'azul', detalle: 'su hilo' },
        dijo: { estado: 'llego', destino: 'faro', direccion: 'hilo:faro', texto: 'se le escribió' } }),
    secciones: [
        {
            clave: 'dijo', selector: '.mensaje-dijo', nombre: 'lo último', pregunta: '¿llegó?',
            intencion: 'Lo que pasó con lo que mandaste. Se queda hasta que mandes otra cosa.',
            partes: [
                { selector: '.mensaje-dijo-circulo', en: .2, nombre: 'el círculo', prop: 'dijo.estado', intencion: 'gira mientras va, lleno al llegar, un aro rojo si falló' },
                { selector: '.mensaje-a', nombre: 'a quién', prop: 'dijo.destino', intencion: 'un clic abre su hilo' },
                { selector: '.mensaje-dijo-como', en: .9, nombre: 'cómo', prop: 'dijo.texto', intencion: 'cómo le llegó; si no llegó, por qué' },
            ],
        },
        {
            clave: 'fila', selector: '.mensaje-fila', nombre: 'la fila', pregunta: '¿a quién, y qué le digo?',
            intencion: 'Una sola línea, del alto de las barras. Crece hasta ocho mientras se escribe.',
            partes: [
                { selector: '.mensaje-destino-icono', en: .9, nombre: 'qué es', prop: 'destino.icono, color', token: '--mensaje-c', intencion: 'azul un hilo, verde uno nuevo, violeta un agente' },
                { selector: '.mensaje-destino .mensaje-destino-nombre', nombre: 'el destino', prop: 'destino.nombre', intencion: 'ya viene puesto: el hilo de lo que se mira' },
                { selector: '.mensaje-destino-mas', nombre: 'la flecha', prop: 'destino', intencion: 'se puede elegir otro' },
                { selector: '.mensaje-campo', en: .55, nombre: 'el campo', prop: 'texto', intencion: 'sin caja: se escribe sobre la línea; lo no mandado se guarda' },
                { selector: '.mensaje-enviar', nombre: 'enviar', prop: '(siempre)', intencion: 'tenue, y en el acento cuando hay algo escrito' },
                { nombre: 'la conversación', prop: 'conv', intencion: 'cuántos mensajes hay sobre esto y un clic para verlos; solo en el teléfono' },
            ],
        },
    ],
};
