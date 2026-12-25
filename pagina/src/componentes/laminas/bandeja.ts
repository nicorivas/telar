// La lámina de la bandeja del equipo: un pedido, con sus respuestas.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'equipo.ts', piezas: ['plano-caja'], apiladas: true, ancho: '52ch', escala: 1.2,
    dibujo: () => plano('"barra" "quien" "pedido" "porque" "parecidas" "respuestas"', [
        { clave: 'barra', dice: 'equipo' },
        { clave: 'quien', dice: 'Ana te pide una tarea' },
        { clave: 'pedido', dice: 'lo que pide', filas: 1 },
        { clave: 'porque', dice: 'por qué', filas: 2 },
        { clave: 'parecidas', dice: '¿ya existe?', filas: 2 },
        { clave: 'respuestas', dice: 'que lo vea un agente · agregar · descartar' },
    ]),
    secciones: [
        {
            clave: 'arriba', selector: enPlano('barra'), nombre: 'arriba', pregunta: '¿qué estoy mirando?',
            intencion: 'Un pedido a la vez: se llega desde su fila en la barra.',
            partes: [
                { selector: enPlano('barra'), en: .94, nombre: 'la barra', prop: 'pantalla', intencion: 'el nombre de la vista, y releer' },
            ],
        },
        {
            clave: 'pide', selector: ['quien', 'pedido', 'porque'].map(enPlano).join(', '), todas: true, nombre: 'lo pedido', pregunta: '¿qué me piden?',
            intencion: 'Entero, con quién y por qué. No es una tarea hasta que se acepta.',
            partes: [
                { selector: enPlano('quien'), en: .88, nombre: 'quién', prop: 'x.persona', intencion: 'y si pide una tarea nueva o subir una que ya está' },
                { selector: enPlano('pedido'), en: .78, nombre: 'qué', prop: 'x.texto', intencion: 'con sus palabras' },
                { selector: enPlano('porque'), en: .66, nombre: 'por qué', prop: 'x.motivo', intencion: 'su razón, si la dio' },
            ],
        },
        {
            clave: 'existe', selector: enPlano('parecidas'), nombre: 'las parecidas', pregunta: '¿ya la tengo?',
            intencion: 'Lo que se parece entre las propias, antes de agregar otra.',
            partes: [
                { selector: enPlano('parecidas'), en: .52, nombre: 'es esta', prop: 'equipo existe', intencion: 'no se agrega nada: quien pidió recibe cómo va esa' },
            ],
        },
        {
            clave: 'responde', selector: enPlano('respuestas'), nombre: 'las respuestas', pregunta: '¿qué le digo?',
            intencion: 'Tres, con su número. Quien pidió ve la que se elija.',
            partes: [
                { selector: enPlano('respuestas'), en: .36, nombre: 'las tres', prop: 'decidir()', intencion: 'que un agente la revise y decida, agregarla, o descartarla con una nota' },
            ],
        },
    ],
};
