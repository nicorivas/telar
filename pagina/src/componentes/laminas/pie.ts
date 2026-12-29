// La lámina del pie de lo elegido, con lo que tiene debajo: la barra de mensaje de la página. Lo de adentro de cada una está
// en su página.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'pieElegido()', piezas: ['plano-caja'], apiladas: true, ancho: '56ch', escala: 1.2,
    dibujo: () => plano('"elegido" "acciones" "conversacion" "mensaje"', [
        { clave: 'elegido', dice: 'lo elegido', filas: 2 }, { clave: 'acciones', dice: 'casillas' },
        { clave: 'conversacion', dice: 'conversación · 4 mensajes' }, { clave: 'mensaje', dice: 'barra de mensaje' }]),
    secciones: [
        {
            clave: 'arriba', selector: enPlano('elegido'), nombre: 'lo elegido', pregunta: '¿sobre qué?',
            intencion: 'Está en la vista, no en el pie. Sin nada elegido no hay pie.',
            partes: [{ selector: enPlano('elegido'), en: .7, nombre: 'la vista', prop: '(de la vista)', intencion: 'corre sola; el pie se queda abajo' }],
        },
        {
            clave: 'pie', selector: enPlano('acciones'), nombre: 'el pie', pregunta: '¿qué le hago?',
            intencion: 'Una fila del alto de las barras, con su línea arriba, de borde a borde.',
            partes: [{ selector: enPlano('acciones'), en: .4, nombre: 'las acciones', prop: 'casillas, botones', intencion: 'íconos; o palabras, cuando son pocas y cierran algo' }],
        },
        {
            clave: 'pagina', selector: `${enPlano('conversacion')}, ${enPlano('mensaje')}`, todas: true, nombre: 'la barra de la página', pregunta: '¿a quién le digo?',
            intencion: 'Una sola para toda la página, siempre abajo: habla de lo elegido y, sin nada elegido, de la pantalla.',
            partes: [
                { selector: enPlano('conversacion'), en: .6, nombre: 'la conversación', prop: 'conv-panel', intencion: 'solo si ya hay una sobre lo elegido; en el teléfono, una hoja que se abre encima' },
                { selector: enPlano('mensaje'), en: .25, nombre: 'el mensaje', prop: 'barra-unica.ts', intencion: 'a su hilo, a uno nuevo o a un agente, con lo elegido de contexto' },
            ],
        },
    ],
};
