// La lámina de todo: buscando, lo hallado por fuente.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'todo()', piezas: ['plano-caja'], apiladas: true, ancho: '54ch', escala: 1.2,
    dibujo: () => plano('"barra" "buscar" "filtros" "fuente" "mas"', [
        { clave: 'barra', dice: 'todo' },
        { clave: 'buscar', dice: 'buscar en todo · 23 de 412' },
        { clave: 'filtros', dice: 'tareas 12 · correos 6 · hilos 5' },
        { clave: 'fuente', dice: '▾ tareas  12', filas: 4 },
        { clave: 'mas', dice: '+8 más en tareas' },
    ]),
    secciones: [
        {
            clave: 'arriba', selector: ['barra', 'buscar', 'filtros'].map(enPlano).join(', '), todas: true, nombre: 'arriba', pregunta: '¿dónde está lo que busco?',
            intencion: 'Un solo buscador para todas las fuentes.',
            partes: [
                { selector: enPlano('barra'), en: .9, nombre: 'la barra', prop: 'barraTodo()', intencion: 'con una fuente abierta, su nombre y cómo volver' },
                { selector: enPlano('buscar'), en: .8, nombre: 'el buscador', prop: 'barraBuscar()', intencion: 'cuántas calzan, y de cuántas' },
                { selector: enPlano('filtros'), en: .7, nombre: 'los filtros', prop: 'filtros()', intencion: 'una fuente; salen al buscar, solo las que tienen algo' },
            ],
        },
        {
            clave: 'fuentes', selector: ['fuente', 'mas'].map(enPlano).join(', '), todas: true, nombre: 'las fuentes', pregunta: '¿qué hay?',
            intencion: 'Sin buscar, cada fuente es una fila con su cuenta. Buscando, se abre y muestra lo hallado.',
            partes: [
                { selector: enPlano('fuente'), en: .58, nombre: 'una fuente', prop: 'loHallado()', intencion: 'las primeras, con la palabra resaltada' },
                { selector: enPlano('mas'), en: .46, nombre: 'las demás', prop: '+N', intencion: 'llevan a la fuente entera, con lo buscado' },
            ],
        },
    ],
};
