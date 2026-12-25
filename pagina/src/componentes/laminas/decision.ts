// La lámina de la decisión (componentes/decision.ts): una pregunta que se contesta con un clic o con palabras.

import { tarjetaDeDecision, accionVer, ACCIONES_DECISION, CAMPO } from '../decision';
import { I } from '../../web/iconos';
import * as S from '../senales';
import type { Lamina } from './comun';

const fila = { accion: ACCIONES_DECISION.responder, valor: 'muestra', verbo: 'contestar' };

export const LAMINA: Lamina = {
    funcion: 'tarjetaDeDecision()', piezas: ['tarjeta-fila', 'tarjeta-campo'], ajenas: ['tarjeta-fila-txt', 'tarjeta-campo-pie', 'tarjeta-campo-fin', 'tarjeta-campo-enviar'],
    apiladas: true, ancho: '72ch', escala: 1.2,
    dibujo: () => tarjetaDeDecision({
        inicio: [S.atencion('espera', false, 'te espera'), null], titulo: '¿Dónde sale la reseña de la feria?',
        cuerpo: 'Está lista. Puede salir el viernes o esperar la página nueva.',
        datos: [{ texto: 'pregunta boletín' }], destraba: 'se cierra el boletín', vence: '2026-06-05', ahora: Date.parse('2026-06-03T10:00:00'),
        conversar: { accion: 'x', icono: I.instruccion, tono: 'agente', ayuda: 'conversarla' }, ver: accionVer({ direccion: 'pregunta:x' } as Parameters<typeof accionVer>[0]),
        filas: [
            { ...fila, id: 'a', texto: 'En el boletín', nota: 'sale el viernes', recomendada: true }, { ...fila, id: 'b', texto: 'En la página nueva' },
            { ...fila, id: CAMPO, texto: 'otra respuesta…', icono: I.escribir, campo: { llave: 'muestra', abrir: { accion: 'x', valor: 'muestra', ayuda: 'abrirla en «Contestar»' } } }],
    }),
    secciones: [
        {
            clave: 'pregunta', selector: '.tarjeta-cabecera, .tarjeta-cuerpo', todas: true, nombre: 'la pregunta', pregunta: '¿qué tengo que decidir?',
            intencion: 'Se lee sin haber visto nada antes. Si no alcanza, hay dos salidas: conversarla o abrirla.',
            partes: [
                { selector: '.item-ranura', n: 0, en: .75, nombre: 'el círculo', prop: 'inicio', intencion: 'te espera; el mismo aro de una tarea o de un hilo' },
                { selector: '.item-titulo', en: .9, nombre: 'la pregunta', prop: 'titulo', intencion: 'entera, con su signo: es lo que se decide' },
                { selector: '.tarjeta-cuerpo', en: .72, nombre: 'el porqué', prop: 'cuerpo', intencion: 'lo justo para contestar' },
                { selector: '.tarjeta-acciones > .item-accion', n: 0, en: .3, nombre: 'conversarlo', prop: 'conversar', intencion: 'preguntarle a quien preguntó, sin contestar todavía' },
                { selector: '.tarjeta-acciones > .item-accion', n: 1, nombre: 'abrirla', prop: 'ver', intencion: 'donde vive, con su historia' },
            ],
        },
        {
            clave: 'pie', selector: '.tarjeta-pie', nombre: 'el pie', pregunta: '¿qué pasa cuando conteste?',
            intencion: 'Quién pregunta y qué se mueve después. El plazo va solo si lo hay.',
            partes: [
                { selector: '.tarjeta-dato', n: 1, en: .7, nombre: 'lo que destraba', prop: 'destraba', intencion: 'por qué vale la pena contestar ahora' },
                { selector: '.tarjeta-dato', n: 2, en: .6, nombre: 'cuánto le queda', prop: 'vence', intencion: 'en días; en la tinta de su alerta cuando apura' },
            ],
        },
        {
            clave: 'opciones', selector: '.tarjeta-filas', nombre: 'las opciones', pregunta: '¿qué contesto?',
            intencion: 'Una por fila, y la fila entera se aprieta. Un clic contesta.',
            partes: [
                { selector: '.tarjeta-fila-marca', n: 2, en: .25, nombre: 'la marca', prop: 'icono', intencion: 'un aro en lo que se elige; un ícono donde se escribe; gira mientras va' },
                { selector: '.tarjeta-fila .tarjeta-fila-texto', n: 1, en: .5, nombre: 'la opción', prop: 'filas[1].texto', intencion: 'entera, nunca cortada' },
                { selector: '.tarjeta-fila-rec', en: .6, nombre: 'la recomendada', prop: 'recomendada', intencion: 'la que elegiría quien pregunta; lo dice, no la elige' },
                { selector: '.tarjeta-fila-nota', en: .35, nombre: 'la nota', prop: 'nota', intencion: 'lo que hará esa respuesta' },
                { selector: '.tarjeta-fila-verbo', n: 1, en: .5, nombre: 'el verbo', prop: 'verbo', intencion: 'lo que hace el clic; en rojo si quita algo' },
                { selector: '.tarjeta-fila-campo .tarjeta-campo', en: .55, nombre: 'otra respuesta', prop: 'campo', intencion: 'se escribe ahí mismo y ⏎ la manda' },
                { selector: '.tarjeta-campo-abrir', nombre: 'a la ventana', prop: 'campo.abrir', intencion: 'a «Contestar», con lo escrito' },
            ],
        },
    ],
};
