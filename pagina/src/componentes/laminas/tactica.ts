// La lámina de táctica: lo que pasa arriba, lo que se decide y lo que se hace lado a lado, y lo demás al pie.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'tactica()', piezas: ['plano-caja'], apiladas: true, ancho: '74ch', escala: 1.15,
    dibujo: () => plano('"barra barra" "ahora ahora" "decidir hacer" "contestado sinplan" "pie pie"', [
        { clave: 'barra', dice: 'táctica' },
        { clave: 'ahora', dice: '● ahora · hasta las 11', filas: 1 },
        { clave: 'decidir', dice: 'decidir', filas: 5 },
        { clave: 'hacer', dice: 'hacer', filas: 5 },
        { clave: 'contestado', dice: 'contestado', filas: 1 },
        { clave: 'sinplan', dice: 'sin plan de hoy' },
        { clave: 'pie', dice: 'todo lo demás: 12 correos · 40 tareas' },
    ], '1fr 1fr'),
    secciones: [
        {
            clave: 'arriba', selector: ['barra', 'ahora'].map(enPlano).join(', '), todas: true, nombre: 'arriba', pregunta: '¿en qué estoy?',
            intencion: 'Una sola cosa, la de ahora. Se despliega si hace falta algo de ella.',
            partes: [
                { selector: enPlano('barra'), en: .9, nombre: 'la barra', prop: 'barraTactica()', intencion: 'el nombre; cuánto espera lo dice cada lado' },
                { selector: enPlano('ahora'), en: .82, nombre: 'ahora', prop: 't.ahora', intencion: 'la reunión, el bloque o el rato libre, y lo que cabe en él' },
            ],
        },
        {
            clave: 'lados', selector: ['decidir', 'hacer', 'contestado', 'sinplan'].map(enPlano).join(', '), todas: true, nombre: 'los dos lados', pregunta: '¿qué hago ahora?',
            intencion: 'A la izquierda lo que solo pide una palabra; a la derecha lo que pide tiempo. Cada fila dice por qué está ahí.',
            partes: [
                { selector: enPlano('decidir'), en: .8, nombre: 'decidir', prop: 'decidir()', intencion: 'las tres primeras, una línea cada una; las demás, en su pestaña' },
                { selector: enPlano('contestado'), en: .55, nombre: 'lo contestado', prop: 'contestadas()', intencion: 'sigue a la vista hasta que el agente lo aplica' },
                { selector: enPlano('hacer'), en: .5, nombre: 'hacer', prop: 't.hacer', intencion: 'pocas: lo que vence hoy, lo del plan, lo que un agente pide' },
                { selector: enPlano('sinplan'), en: .22, nombre: 'sin plan', prop: 't.sinPlan', intencion: 'solo si el día no tiene uno: lo dice, no lo inventa' },
            ],
        },
        {
            clave: 'abajo', selector: enPlano('pie'), nombre: 'abajo', pregunta: '¿y lo demás?',
            intencion: 'No se esconde. Dice cuánto es y lleva a su lugar.',
            partes: [
                { selector: enPlano('pie'), en: .14, nombre: 'el pie', prop: 't.resto', intencion: 'cada fuente con su cuenta; al final, «ver todo»' },
            ],
        },
    ],
};
