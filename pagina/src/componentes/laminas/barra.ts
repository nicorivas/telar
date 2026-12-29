// La lámina de la barra de hilos: sus conjuntos, en el lugar en que van. Lo de adentro de cada uno está en su página.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'vistas/hilos.ts', piezas: ['plano-caja'], apiladas: true, ancho: '40ch', escala: 1.2,
    dibujo: () => plano('"avisos" "pulso" "dashboard" "agentes" "hilos" "archivo" "otras"', [
        { clave: 'avisos', dice: 'franja de avisos' }, { clave: 'pulso', dice: 'lo hecho' }, { clave: 'dashboard', dice: 'dashboard', filas: 2 },
        { clave: 'agentes', dice: 'agentes', filas: 1 }, { clave: 'hilos', dice: 'hilos', filas: 3 }, { clave: 'archivo', dice: '▸ archivo' }, { clave: 'otras', dice: 'equipo' }]),
    secciones: [
        {
            clave: 'estado', selector: `${enPlano('avisos')}, ${enPlano('pulso')}`, todas: true, nombre: 'el estado', pregunta: '¿todo bien?',
            intencion: 'Dos filas, del alto de la barra de la pantalla de al lado. Sus líneas calzan.',
            partes: [
                { selector: enPlano('avisos'), en: .85, nombre: 'los avisos', prop: 'avisos', intencion: 'cómo está el sistema; tranquila, solo la hora' },
                { selector: enPlano('pulso'), en: .75, nombre: 'lo hecho', prop: 'pulso', intencion: 'lo que hicieron los agentes, sin ver' },
            ],
        },
        {
            clave: 'vistas', selector: enPlano('dashboard'), nombre: 'las vistas', pregunta: '¿qué puedo mirar?',
            intencion: 'Táctica, tareas, proyectos y las pestañas de los módulos. Una fila cada una.',
            partes: [{ selector: enPlano('dashboard'), en: .65, nombre: 'el dashboard', prop: 'seccion', intencion: 'la abierta lleva el fondo de la selección; un punto dice que hay algo nuevo' }],
        },
        {
            clave: 'abierto', selector: `${enPlano('agentes')}, ${enPlano('hilos')}, ${enPlano('archivo')}`, todas: true, nombre: 'lo abierto', pregunta: '¿quién trabaja, y en qué?',
            intencion: 'Cada hilo es una fila, en una sola grilla: la prioridad, el estado, la máquina y el nombre.',
            partes: [
                { selector: enPlano('agentes'), en: .55, nombre: 'los agentes', prop: 'seccion', intencion: 'los residentes, uno por línea: un agente no tiene subhilos' },
                { selector: enPlano('hilos'), en: .45, nombre: 'los hilos', prop: 'seccion, item', intencion: 'los vivos; un hijo, bajo su padre y corrido. Su buscador filtra también el archivo' },
                { selector: enPlano('archivo'), en: .35, nombre: 'el archivo', prop: 'submenu()', intencion: 'adentro de los hilos, plegado: uno archivado sigue siendo un hilo' },
            ],
        },
        {
            clave: 'demas', selector: enPlano('otras'), nombre: 'los demás', pregunta: '¿y las otras personas?',
            intencion: 'Al final, y plegadas.',
            partes: [{ selector: enPlano('otras'), en: .25, nombre: 'el equipo', prop: 'seccion', intencion: 'lo que te piden y los hilos que cada persona deja ver; las secciones propias van antes' }],
        },
    ],
};
