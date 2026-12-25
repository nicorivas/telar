// La lámina del pie de lo elegido: sus dos filas y la conversación, si la hay. Lo de adentro de cada una está en su página.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'pieElegido()', piezas: ['plano-caja'], apiladas: true, ancho: '56ch', escala: 1.2,
    dibujo: () => plano('"elegido" "conversacion" "acciones" "mensaje"', [
        { clave: 'elegido', dice: 'lo elegido', filas: 2 }, { clave: 'conversacion', dice: 'conversación · 4 mensajes' },
        { clave: 'acciones', dice: 'casillas' }, { clave: 'mensaje', dice: 'barra de mensaje' }]),
    secciones: [
        {
            clave: 'arriba', selector: enPlano('elegido'), nombre: 'lo elegido', pregunta: '¿sobre qué?',
            intencion: 'Está en la vista, no en el pie. Sin nada elegido no hay pie.',
            partes: [{ selector: enPlano('elegido'), en: .7, nombre: 'la vista', prop: '(de la vista)', intencion: 'corre sola; el pie se queda abajo' }],
        },
        {
            clave: 'hablado', selector: enPlano('conversacion'), nombre: 'lo hablado', pregunta: '¿qué se dijo ya?',
            intencion: 'Solo si hay una conversación sobre lo elegido. En el teléfono es una hoja que se abre encima.',
            partes: [{ selector: enPlano('conversacion'), en: .6, nombre: 'la conversación', prop: 'conv-panel', intencion: 'una fila que se abre: chica, grande o en su hilo' }],
        },
        {
            clave: 'pie', selector: `${enPlano('acciones')}, ${enPlano('mensaje')}`, todas: true, nombre: 'el pie', pregunta: '¿qué le hago, y a quién le digo?',
            intencion: 'Dos filas del alto de las barras, cada una con su línea arriba, de borde a borde.',
            partes: [
                { selector: enPlano('acciones'), en: .4, nombre: 'las acciones', prop: 'casillas, botones', intencion: 'íconos; o palabras, cuando son pocas y cierran algo' },
                { selector: enPlano('mensaje'), en: .25, nombre: 'el mensaje', prop: 'mensaje', intencion: 'a su hilo, a uno nuevo o a un agente, con lo elegido de contexto' },
            ],
        },
    ],
};
