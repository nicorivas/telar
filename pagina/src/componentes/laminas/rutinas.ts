// La lámina de rutinas: una sección por estado, lo atrasado primero.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'rutinas.ts', piezas: ['plano-caja'], apiladas: true, ancho: '52ch', escala: 1.2,
    dibujo: () => plano('"barra" "buscar" "filtros" "atrasadas" "hoy" "aldia"', [
        { clave: 'barra', dice: 'tareas › rutinas' },
        { clave: 'buscar', dice: 'buscar' },
        { clave: 'filtros', dice: 'tuyas · de otros · de agentes' },
        { clave: 'atrasadas', dice: '▾ atrasadas  2', filas: 2 },
        { clave: 'hoy', dice: '▾ toca hoy  1', filas: 1 },
        { clave: 'aldia', dice: '▸ al día  7' },
    ]),
    secciones: [
        {
            clave: 'arriba', selector: ['barra', 'buscar', 'filtros'].map(enPlano).join(', '), todas: true, nombre: 'arriba', pregunta: '¿de quién son?',
            intencion: 'Las de otros y las de agentes se ven, pero su atraso no es de quien mira.',
            partes: [
                { selector: enPlano('barra'), en: .9, nombre: 'la barra', prop: 'pantalla', intencion: 'pendientes, esperando o rutinas; se cambia aquí' },
                { selector: enPlano('buscar'), en: .8, nombre: 'el buscador', prop: 'buscador', intencion: 'un nombre, una persona o una prueba' },
                { selector: enPlano('filtros'), en: .7, nombre: 'los filtros', prop: 'filtros', intencion: 'quién la hace' },
            ],
        },
        {
            clave: 'estados', selector: ['atrasadas', 'hoy', 'aldia'].map(enPlano).join(', '), todas: true, nombre: 'los estados', pregunta: '¿qué se me está quedando?',
            intencion: 'Cada una cae en su sección sola: lo dice su prueba.',
            partes: [
                { selector: enPlano('atrasadas'), en: .56, nombre: 'una sección', prop: 'seccion', intencion: 'cuántas son; en cada fila, qué falta, para cuándo era y cuándo se hizo' },
                { selector: enPlano('aldia'), en: .3, nombre: 'al día, plegada', prop: 'Plegado', intencion: 'nada que hacer, y dice cuántas' },
            ],
        },
    ],
};
