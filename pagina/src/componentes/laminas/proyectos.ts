// La lámina de proyectos: la lista a la izquierda, el elegido a la derecha y, al pie, lo que se le hace.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'proyectos.ts', piezas: ['plano-caja'], apiladas: true, ancho: '78ch', escala: 1.1,
    dibujo: () => plano('"barra barra" "buscar elegido" "ejecucion elegido" "ejecucion pestanas" "partir resumen" "iniciativas resumen" "pie pie"', [
        { clave: 'barra', dice: 'proyectos' },
        { clave: 'buscar', dice: 'buscar · filtros · orden' },
        { clave: 'ejecucion', dice: 'en ejecución', filas: 4 },
        { clave: 'elegido', dice: 'faro: cómo va', filas: 2 },
        { clave: 'pestanas', dice: 'resumen · pendientes · documento' },
        { clave: 'partir', dice: 'por partir', filas: 1 },
        { clave: 'resumen', dice: 'lo que pide atención', filas: 4 },
        { clave: 'iniciativas', dice: 'iniciativas', filas: 1 },
        { clave: 'pie', dice: 'lo que se le hace · a quién escribirle' },
    ], '5fr 4fr'),
    secciones: [
        {
            clave: 'arriba', selector: enPlano('barra'), nombre: 'arriba', pregunta: '¿qué estoy mirando?',
            intencion: 'El nombre, y otras maneras de ver los mismos proyectos.',
            partes: [
                { selector: enPlano('barra'), en: .96, nombre: 'la barra', prop: 'pantalla', intencion: 'aquí se pasa a la vista de un módulo, como una gantt' },
            ],
        },
        {
            clave: 'medio', selector: ['buscar', 'ejecucion', 'partir', 'iniciativas', 'elegido', 'pestanas', 'resumen'].map(enPlano).join(', '), todas: true, nombre: 'al medio', pregunta: '¿en qué estamos, y cómo va este?',
            intencion: 'A la izquierda todos, por cómo van. A la derecha uno, para leerlo sin perder el lugar en la lista.',
            partes: [
                { selector: enPlano('buscar'), en: .9, nombre: 'el buscador', prop: 'buscador, filtros, orden', intencion: 'y un ícono que cambia la lista por una tabla' },
                { selector: enPlano('ejecucion'), en: .76, nombre: 'una sección', prop: 'seccion, item', intencion: 'un proyecto por fila: su nombre lo abre, sus celdas se cambian ahí mismo; un círculo dice cuánto avanzó' },
                { selector: enPlano('partir'), en: .58, nombre: 'la que sigue', prop: 'estado', intencion: 'cada estado la suya; el estado lo dice su documento o su plazo' },
                { selector: enPlano('iniciativas'), en: .4, nombre: 'las iniciativas', prop: 'iniciativas.ts', intencion: 'lo propio, sin cliente, con las mismas filas' },
                { selector: enPlano('elegido'), en: .82, nombre: 'cómo va', prop: 'encabezado', intencion: 'la etapa, el plazo y lo que no cuadra' },
                { selector: enPlano('pestanas'), en: .68, nombre: 'sus pestañas', prop: 'pestanas', intencion: 'una a la vez' },
                { selector: enPlano('resumen'), en: .54, nombre: 'el resumen', prop: 'readme.ts', intencion: 'lo que pide atención va antes que lo que explica' },
            ],
        },
        {
            clave: 'abajo', selector: enPlano('pie'), nombre: 'abajo', pregunta: '¿qué le hago?',
            intencion: 'El mismo pie de tareas, de borde a borde. Sin uno elegido, no está.',
            partes: [
                { selector: enPlano('pie'), en: .1, nombre: 'el pie', prop: 'pie-elegido.ts', intencion: 'abrirlo, ir a su hilo, escribirle a alguien sobre él' },
            ],
        },
    ],
};
