// La lámina de esperando: una sección por persona, la que debe hace más primero.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'esperando.ts', piezas: ['plano-caja'], apiladas: true, ancho: '52ch', escala: 1.2,
    dibujo: () => plano('"barra" "buscar" "filtros" "persona" "otra"', [
        { clave: 'barra', dice: 'tareas › esperando' },
        { clave: 'buscar', dice: 'buscar' },
        { clave: 'filtros', dice: 'esperan · delegadas · vencidas' },
        { clave: 'persona', dice: '▾ Ana  2', filas: 3 },
        { clave: 'otra', dice: '▸ Leo  1' },
    ]),
    secciones: [
        {
            clave: 'arriba', selector: ['barra', 'buscar', 'filtros'].map(enPlano).join(', '), todas: true, nombre: 'arriba', pregunta: '¿qué estoy mirando?',
            intencion: 'La misma barra de tareas: es otra forma de ver las mismas.',
            partes: [
                { selector: enPlano('barra'), en: .9, nombre: 'la barra', prop: 'pantalla', intencion: 'pendientes o esperando; se cambia aquí' },
                { selector: enPlano('buscar'), en: .8, nombre: 'el buscador', prop: 'buscador', intencion: 'una persona o una palabra' },
                { selector: enPlano('filtros'), en: .7, nombre: 'los filtros', prop: 'filtros', intencion: 'lo detenido, lo delegado, lo vencido' },
            ],
        },
        {
            clave: 'personas', selector: ['persona', 'otra'].map(enPlano).join(', '), todas: true, nombre: 'las personas', pregunta: '¿qué me deben, y quién?',
            intencion: 'Se cobra por persona, así que se ordena por persona.',
            partes: [
                { selector: enPlano('persona'), en: .56, nombre: 'una persona', prop: 'seccion', intencion: 'su nombre y cuántas debe; en cada fila, el plazo, hace cuánto se espera y lo último que pasó' },
                { selector: enPlano('otra'), en: .36, nombre: 'otra, plegada', prop: 'Plegado', intencion: 'se recuerda cómo quedó' },
            ],
        },
    ],
};
