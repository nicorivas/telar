// La lámina de un objeto: lo que se sabe de cualquier cosa con dirección.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'objeto.ts', piezas: ['plano-caja'], apiladas: true, ancho: '52ch', escala: 1.2,
    dibujo: () => plano('"volver" "titulo" "resumen" "campos" "enlaces" "acciones"', [
        { clave: 'volver', dice: '‹ táctica' },
        { clave: 'titulo', dice: 'su título' },
        { clave: 'resumen', dice: 'el resumen', filas: 2 },
        { clave: 'campos', dice: 'campo · valor', filas: 3 },
        { clave: 'enlaces', dice: 'enlaces', filas: 1 },
        { clave: 'acciones', dice: 'acciones' },
    ]),
    secciones: [
        {
            clave: 'arriba', selector: ['volver', 'titulo'].map(enPlano).join(', '), todas: true, nombre: 'arriba', pregunta: '¿qué es esto?',
            intencion: 'El nombre y, debajo, tenue, de qué tipo es, cómo está y su dirección.',
            partes: [
                { selector: enPlano('volver'), en: .9, nombre: 'volver', prop: 'vuelta', intencion: 'a la vista de donde se vino; todavía en palabras' },
                { selector: enPlano('titulo'), en: .8, nombre: 'el título', prop: 'o.titulo, o.estado', intencion: 'sin título, su dirección' },
            ],
        },
        {
            clave: 'sabe', selector: ['resumen', 'campos', 'enlaces'].map(enPlano).join(', '), todas: true, nombre: 'lo que se sabe', pregunta: '¿qué dice de sí?',
            intencion: 'Cada parte va solo si el objeto la trae.',
            partes: [
                { selector: enPlano('resumen'), en: .68, nombre: 'el resumen', prop: 'o.resumen', intencion: 'lo que escribió quien lo hizo' },
                { selector: enPlano('campos'), en: .56, nombre: 'los campos', prop: 'o.campos', intencion: 'tal cual: telar no sabe qué significan' },
                { selector: enPlano('enlaces'), en: .42, nombre: 'los enlaces', prop: 'o.enlaces', intencion: 'otras direcciones, que se abren igual' },
            ],
        },
        {
            clave: 'hacer', selector: enPlano('acciones'), nombre: 'las acciones', pregunta: '¿qué puedo hacerle?',
            intencion: 'Las que el objeto declara. Se corren aquí mismo.',
            partes: [
                { selector: enPlano('acciones'), en: .28, nombre: 'una acción', prop: 'o.acciones', intencion: 'si necesita algo, lo pregunta antes' },
            ],
        },
    ],
};
