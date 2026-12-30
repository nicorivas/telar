// La lámina de barrido: los agentes con lo que llevan hoy, y las tareas que faltan.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'barrido.ts', piezas: ['plano-caja'], apiladas: true, ancho: '52ch', escala: 1.2,
    dibujo: () => plano('"barra" "agentes" "buscar" "faltan" "hoy"', [
        { clave: 'barra', dice: 'tareas › barrido' },
        { clave: 'agentes', dice: '◕ un agente  88 de 117', filas: 2 },
        { clave: 'buscar', dice: 'buscar' },
        { clave: 'faltan', dice: '▾ sin revisar hoy  29', filas: 3 },
        { clave: 'hoy', dice: '▸ revisadas hoy  88' },
    ]),
    secciones: [
        {
            clave: 'arriba', selector: ['barra', 'agentes', 'buscar'].map(enPlano).join(', '), todas: true, nombre: 'arriba', pregunta: '¿alcanzan hoy?',
            intencion: 'Lo que falta se lee junto a los turnos que quedan.',
            partes: [
                { selector: enPlano('barra'), en: .92, nombre: 'la barra', prop: 'pantalla', intencion: 'las vistas de tareas; se cambia aquí' },
                { selector: enPlano('agentes'), en: .76, nombre: 'los agentes', prop: 'item', intencion: 'cuántas revisó hoy y en qué terminaron; un clic deja solo las suyas' },
                { selector: enPlano('buscar'), en: .6, nombre: 'el buscador', prop: 'buscador', intencion: 'un nombre, un agente o lo que dijo una revisión' },
            ],
        },
        {
            clave: 'tareas', selector: ['faltan', 'hoy'].map(enPlano).join(', '), todas: true, nombre: 'las tareas', pregunta: '¿cuál está abandonada?',
            intencion: 'Primero la que hace más que nadie mira.',
            partes: [
                { selector: enPlano('faltan'), en: .4, nombre: 'sin revisar hoy', prop: 'seccion', intencion: 'hace cuánto se revisó y en qué terminó' },
                { selector: enPlano('hoy'), en: .1, nombre: 'revisadas hoy, plegada', prop: 'Plegado', intencion: 'nada que mirar, y dice cuántas' },
            ],
        },
    ],
};
