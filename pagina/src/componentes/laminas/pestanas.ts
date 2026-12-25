// La lámina de las pestañas (componentes/pestanas.ts): más de las que caben, para que salga el ⋯.

import { I } from '../../web/iconos';
import { pestanas } from '../pestanas';
import type { Lamina } from './comun';

const VISTAS = '.pestana:not(.si, .fuera)';

export const LAMINA: Lamina = {
    funcion: 'pestanas()', piezas: ['pestana'], ajenas: ['pestanas-lista'], ancho: '58ch',
    dibujo: () => pestanas({ nombre: 'muestra', activa: 'ficha', fin: `<span class="i">${I.releer}</span>`, pestanas: [
        { valor: 'ficha', nombre: 'ficha', icono: I.ficha }, { valor: 'notas', nombre: 'notas', icono: I.borrador, cuenta: 2, nuevo: 'acento' },
        { valor: 'comentarios', nombre: 'comentarios', icono: I.conversacion, cuenta: 3, cuentaAtencion: true },
        { valor: 'codigos', nombre: 'códigos', icono: I.codigos, cuenta: 8 }, { valor: 'contexto', nombre: 'contexto', icono: I.carga }] }),
    secciones: [
        {
            clave: 'abierta', selector: '.pestana.si', nombre: 'la abierta', pregunta: '¿dónde estoy?',
            intencion: 'Lleva el fondo de la selección, como la fila donde estás. No cambia de tamaño ni de letra.',
            partes: [
                { selector: '.pestana.si', en: .85, nombre: 'su fondo', prop: 'activa', token: '--pestana-fondo-si, --pestana-color-si', intencion: 'es lo que se ve debajo; siempre está en la fila' },
                { selector: '.pestana.si .pestana-icono', nombre: 'el ícono', prop: 'icono, color', token: '--pestana-c', intencion: 'opcional; si lo lleva una, lo llevan todas' },
            ],
        },
        {
            clave: 'hermanas', selector: `${VISTAS}, .pestanas-mas`, todas: true, nombre: 'las hermanas', pregunta: '¿qué más hay?',
            intencion: 'Las demás, tenues. Cada una se aprieta en toda su celda, de arriba abajo.',
            partes: [
                { selector: `${VISTAS} .pestana-nombre`, n: 0, nombre: 'el nombre', prop: 'nombre', intencion: 'una palabra' },
                { selector: `${VISTAS} .pestana-cuenta`, n: 0, en: .2, nombre: 'la cuenta', prop: 'cuenta', token: '--pestana-cuenta', intencion: 'cuántas cosas hay adentro' },
                { selector: '.pestana-nuevo', en: 1, nombre: 'el punto', prop: 'nuevo', intencion: 'llegó algo desde que la miraste' },
                { selector: '.pestana-cuenta.atencion', nombre: 'la que pide', prop: 'cuentaAtencion', intencion: 'la cuenta en la tinta de la atención: algo ahí te espera' },
                { selector: '.pestanas-mas', nombre: 'el ⋯', prop: 'MAS', intencion: 'las que no caben, en un menú; no está si caben todas' },
            ],
        },
        {
            clave: 'extremo', selector: '.pestanas-fin', nombre: 'el extremo', pregunta: '¿y qué les hago?',
            intencion: 'Al otro lado de la fila. Es opcional y no se mueve.',
            partes: [
                { selector: '.pestanas-fin', nombre: 'el extremo', prop: 'fin', intencion: 'una acción sobre lo que se ve debajo: releer, un filtro' },
                { selector: '.pestanas', en: .9, nombre: 'la fila', prop: 'pestanas()', token: '--pestanas-alto, --pestanas-margen', intencion: 'del alto de las barras, con su línea abajo de borde a borde' },
            ],
        },
    ],
};
