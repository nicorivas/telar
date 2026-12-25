// La lámina de el calendario: la semana, con las horas a la izquierda y un día por columna.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'htmlSemana()', piezas: ['plano-caja'], apiladas: true, ancho: '74ch', escala: 1.15,
    dibujo: () => plano('"barra barra barra barra" "suma suma suma suma" "horas cita bloque choque" "horas cita rutina sin" "horas libre rutina detalle"', [
        { clave: 'barra', dice: 'calendario · día · semana' },
        { clave: 'suma', dice: 'en qué se va la semana', filas: 1 },
        { clave: 'horas', dice: '9:00' },
        { clave: 'cita', dice: 'una cita', filas: 3 },
        { clave: 'bloque', dice: 'un bloque', filas: 3 },
        { clave: 'choque', dice: 'se pisan', filas: 1 },
        { clave: 'rutina', dice: 'almuerzo' },
        { clave: 'sin', dice: 'sin aceptar', filas: 1 },
        { clave: 'libre' },
        { clave: 'detalle', dice: 'lo elegido', filas: 2 },
    ], '7ch 1fr 1fr 1fr'),
    secciones: [
        {
            clave: 'arriba', selector: ['barra', 'suma'].map(enPlano).join(', '), todas: true, nombre: 'arriba', pregunta: '¿en qué se va mi tiempo?',
            intencion: 'Primero la suma y después las horas. La suma está solo en la semana.',
            partes: [
                { selector: enPlano('barra'), en: .93, nombre: 'la barra', prop: 'barraSemana()', intencion: 'el día o la semana, y cómo pasar a la siguiente' },
                { selector: enPlano('suma'), en: .89, nombre: 'la suma', prop: 'htmlBalance()', intencion: 'cuántas horas a cada cosa, y cuántas quedan libres' },
            ],
        },
        {
            clave: 'horas', selector: ['horas', 'cita', 'bloque', 'choque', 'rutina', 'sin', 'libre', 'detalle'].map(enPlano).join(', '), todas: true, nombre: 'las horas', pregunta: '¿qué puedo mover?',
            intencion: 'Se sabe sin leer: lo lleno no se mueve, lo rayado es de uno.',
            partes: [
                { selector: enPlano('horas'), en: .5, nombre: 'la hora', prop: 'JORNADA', intencion: 'las mismas para todos los días; una línea marca la de ahora' },
                { selector: enPlano('cita'), en: .5, nombre: 'una cita', prop: 't-cita', intencion: 'llena: hay otros' },
                { selector: enPlano('bloque'), en: .35, nombre: 'un bloque propio', prop: 't-bloque', intencion: 'rayado, en el color de su clase' },
                { selector: enPlano('rutina'), en: .7, nombre: 'la rutina', prop: 't-rutina', intencion: 'apenas una línea' },
                { selector: enPlano('choque'), en: .9, nombre: 'un choque', prop: 'pisado', intencion: 'dos a la misma hora, y lo dice' },
                { selector: enPlano('libre'), en: .25, nombre: 'lo libre', prop: 'libre', intencion: 'en blanco, y suma' },
                { selector: enPlano('sin'), en: .5, nombre: 'sin aceptar', prop: 'pendiente', intencion: 'solo el borde, hasta que se acepte' },
                { selector: enPlano('detalle'), en: .25, nombre: 'lo elegido', prop: 'htmlDetalle()', intencion: 'quiénes van, sus notas y dónde escribir una; en el día, al lado' },
            ],
        },
    ],
};
