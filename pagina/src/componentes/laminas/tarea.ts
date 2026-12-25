// La lámina de la ficha de una tarea: de arriba abajo, en el orden en que se lee.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'pintarFicha()', piezas: ['plano-caja'], apiladas: true, ancho: '54ch', escala: 1.2,
    dibujo: () => plano('"barra" "titulo" "datos" "acciones" "sabe" "historia"', [
        { clave: 'barra', dice: '‹ tareas' },
        { clave: 'titulo', dice: '☆ el título' },
        { clave: 'datos', dice: 'estado · prioridad · fecha · quién', filas: 2 },
        { clave: 'acciones', dice: '⏎ aceptar lo propuesto' },
        { clave: 'sabe', dice: 'lo que se sabe', filas: 3 },
        { clave: 'historia', dice: 'la historia', filas: 3 },
    ]),
    secciones: [
        {
            clave: 'arriba', selector: ['barra', 'titulo'].map(enPlano).join(', '), todas: true, nombre: 'arriba', pregunta: '¿de qué se trata?',
            intencion: 'El título entero y la vuelta a la lista de donde se vino.',
            partes: [
                { selector: enPlano('barra'), en: .9, nombre: 'la barra', prop: 'marcoFicha()', intencion: 'volver, lo que se le hace y la instrucción para un agente' },
                { selector: enPlano('titulo'), en: .8, nombre: 'el título', prop: 'p.titulo', intencion: 'con la estrella y compartir: el ícono es su estado' },
            ],
        },
        {
            clave: 'datos', selector: ['datos', 'acciones'].map(enPlano).join(', '), todas: true, nombre: 'los datos', pregunta: '¿cómo está?',
            intencion: 'Se cambian donde se ven. No hay otra pantalla para editar.',
            partes: [
                { selector: enPlano('datos'), en: .7, nombre: 'los campos', prop: 'camposDeFicha()', intencion: 'uno por fila; un clic abre su editor ahí mismo' },
                { selector: enPlano('acciones'), en: .58, nombre: 'lo propuesto', prop: 'p.acciones', intencion: 'si un agente propone algo, se acepta aquí' },
            ],
        },
        {
            clave: 'cuerpo', selector: ['sabe', 'historia'].map(enPlano).join(', '), todas: true, nombre: 'el cuerpo', pregunta: '¿cómo llegó hasta aquí?',
            intencion: 'Primero lo que hay que saber. Después lo que pasó.',
            partes: [
                { selector: enPlano('sabe'), en: .44, nombre: 'lo que se sabe', prop: 'p.bloques', intencion: 'el contexto, el documento, lo que dejó preparado un agente' },
                { selector: enPlano('historia'), en: .28, nombre: 'la historia', prop: 'p.bloques', intencion: 'cada cambio con su fecha' },
            ],
        },
    ],
};
