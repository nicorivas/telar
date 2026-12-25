// La lámina de la tarjeta (componentes/tarjeta.ts).

import { I } from '../../web/iconos';
import * as S from '../senales';
import type { Accion } from '../item';
import { tarjeta, type Tarjeta } from '../tarjeta';
import type { Lamina, Seccion } from './comun';

/** La tarjeta: un ítem que no se corta, en tres partes (como la de shadcn/ui: cabecera con su acción, contenido, pie).
 *  Dice lo que es cada parte para cualquier cosa que vaya en una tarjeta; el ejemplo es una tarea, porque es lo que hoy
 *  la usa (foco). */
const SECCIONES: Seccion[] = [
    {
        clave: 'cabecera', selector: '.tarjeta-cabecera', nombre: 'cabecera', pregunta: '¿qué es y qué le hago?',
        intencion: 'Lo que se lee primero y lo que se aprieta. Sus círculos, a la altura de la primera línea; el título, entero, que es lo único '
            + 'que se estira; y sus acciones arriba a la derecha, en su propia columna: el título se parte antes de llegar a ellas y nunca queda '
            + 'tapado. Las acciones se ven al pasar el mouse y en la elegida; en el teléfono, solo el ⋯.',
        partes: [
            { selector: '.tarjeta-cabecera > .item-inicio', nombre: 'inicio', prop: 'inicio', intencion: 'las ranuras, de ancho fijo: los títulos de varias tarjetas empiezan en la misma columna' },
            { selector: '.item-ranura', n: 0, nombre: 'ranura', prop: 'inicio[0]', intencion: 'un círculo chico, que matiza al estado (cuánto importa)' },
            { selector: '.item-ranura', n: 1, nombre: 'ranura', prop: 'inicio[1]', intencion: 'el estado, grande: algo pasa ahora, te espera, terminó; vacía si no hay nada que decir' },
            { selector: '.item-prefijo', nombre: 'prefijo', prop: 'prefijo', intencion: 'antes del título, en su línea: de qué clase es o lo que le pasó, en una palabra' },
            { selector: '.tarjeta-titulo > .item-titulo', nombre: 'título', prop: 'titulo', intencion: 'su nombre, o lo que dice: entero, hasta tres líneas (holgada, sin tope)' },
            { selector: '.tarjeta-acciones > .item-accion:not(.item-menu)', todas: true, nombre: 'acciones', prop: 'acciones', intencion: 'las de todos los días, cada una en su celda cuadrada' },
            { selector: '.item-menu', nombre: 'menú ⋯', prop: 'menu', intencion: 'todo lo que se le puede hacer; siempre el último, y en el teléfono lo único a la vista' },
        ],
    },
    {
        clave: 'cuerpo', selector: '.tarjeta-cuerpo', nombre: 'cuerpo', pregunta: '¿qué más dice?',
        intencion: 'Si tiene: lo que se lee además del título (un resumen, una nota, lo que dejó quien la trabajó), tenue y donde empieza el '
            + 'título. Sin cuerpo, el pie sube.',
        partes: [{ selector: '.tarjeta-cuerpo', nombre: 'cuerpo', prop: 'cuerpo', intencion: 'texto corrido, tenue' }],
    },
    {
        clave: 'pie', selector: '.tarjeta-pie', nombre: 'pie', pregunta: '¿de dónde es y qué tiene?',
        intencion: 'Sus datos, en una línea y tenues; cada uno con su color solo si dice algo (un lugar al que se va, algo que falta). Pegados a '
            + 'la derecha, bajo las acciones, el aviso y la meta. Lo que no cabe se corta con «…»; lo de la derecha, nunca.',
        partes: [
            { selector: '.tarjeta-dato', n: 0, nombre: 'dato', prop: 'datos[0]', intencion: 'un dato, tenue (un código, de quién es)' },
            { selector: '.tarjeta-dato', n: 1, nombre: 'dato', prop: 'datos[1]', intencion: 'un lugar al que se va con un clic, en el acento' },
            { selector: '.tarjeta-dato', n: 2, nombre: 'dato', prop: 'datos[2]', intencion: 'algo que falta o no cuadra, en el color de su alerta' },
            { selector: '.tarjeta-fin', nombre: 'fin', prop: 'aviso · meta', intencion: 'pegado a la derecha, bajo las acciones' },
            { selector: '.item-aviso', nombre: 'aviso', prop: 'aviso', intencion: 'una marca, un círculo: señalada, algo nuevo' },
            { selector: '.item-meta', nombre: 'meta', prop: 'meta', intencion: 'un dato que no se aprieta: una fecha, hace cuánto, una cuenta; en su color si dice algo' },
        ],
    },
];

const accionesEjemplo: Accion[] = [
    { accion: 'estrella', icono: I.sinEstrella, ayuda: 'ponerle estrella' }, { accion: 'fecha', icono: I.fecha, ayuda: 'otra fecha' },
    { accion: 'instruccion', icono: I.instruccion, tono: 'agente', ayuda: 'instrucción' }, { accion: 'hecha', icono: I.hecha, ayuda: 'marcarla hecha' },
];

/** La tarjeta de la lámina: una tarea con todas las piezas. */
const EJEMPLO: Tarjeta = {
    inicio: [S.prioridad(1, false, 'prioridad alta'), S.atencion('espera', false, 'te espera')],
    prefijo: [{ texto: 'pregunta', tono: 'atencion' }],
    titulo: 'Contestarle a Ana cómo seguimos con las plataformas de cursos y coordinar la reunión para acordar cuál',
    acciones: accionesEjemplo, menu: { accion: 'menu', icono: I.menu, ayuda: 'más' },
    cuerpo: 'Propone la segunda: cuesta menos en un año y soporte ya la conoce.',
    datos: [{ texto: 'T457' }, { texto: 'faro', tono: 'acento' }, { texto: 'sin tamaño', tono: 'atencion' }],
    aviso: S.estrella('con estrella'), meta: { texto: '-2d', tono: 'peligro' },
};

export const LAMINA: Lamina = { funcion: 'tarjeta()', dibujo: () => tarjeta(EJEMPLO), secciones: SECCIONES, apiladas: true, piezas: ['item-', 'tarjeta-'] };
