// La lámina de la acción: las de la barra de una pantalla (componentes/pantalla.ts, `accionDePantalla`).

import { I } from '../../web/iconos';
import { accionDePantalla } from '../pantalla';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'accionDePantalla(), accion()', piezas: ['pantalla-'], ajenas: ['pantalla-boton'], ancho: '44ch',
    dibujo: () => '<div class="lm-fila"><span class="lm-grupo iconos">'
        + accionDePantalla({ accion: 'x', icono: I.releer, ayuda: 'releer (r)' })
        + accionDePantalla({ accion: 'x', icono: I.filtro, ayuda: 'un filtro', tono: 'amarillo', si: true })
        + accionDePantalla({ accion: 'x', icono: I.menu, ayuda: 'más' }) + '</span><span class="lm-grupo palabras">'
        + accionDePantalla({ accion: 'x', texto: 'proyectos/faro', ayuda: 'la carpeta del hilo', tono: 'azul' }) + '</span></div>',
    secciones: [
        {
            clave: 'iconos', selector: '.iconos', nombre: 'con ícono', pregunta: '¿qué le hago?',
            intencion: 'Lo de siempre. Cada una en su cuadrado, con otro cuadrado vacío hasta la siguiente.',
            partes: [
                { selector: '.iconos .pantalla-accion.cuadrada', n: 0, nombre: 'el ícono', prop: 'icono', intencion: 'lo que hace; tenue hasta que el mouse llega' },
                { selector: '.iconos .pantalla-accion.cuadrada', n: 0, en: 0, nombre: 'la celda', prop: '(siempre)', intencion: 'se aprieta entera, no solo en el dibujo' },
                { selector: '.iconos .pantalla-accion.si', nombre: 'encendida', prop: 'si, tono', intencion: 'algo que quedó puesto: conserva la tinta de lo que hace' },
                { selector: '.iconos .pantalla-accion', n: 2, nombre: 'el ⋯', prop: 'I.menu', intencion: 'todo lo demás; siempre la última' },
            ],
        },
        {
            clave: 'palabras', selector: '.palabras', nombre: 'con palabra', pregunta: '¿y si el ícono no alcanza?',
            intencion: 'Una ruta, un nombre. Mide lo que mide y se corta si no cabe.',
            partes: [
                { selector: '.palabras .pantalla-accion.palabra', nombre: 'la palabra', prop: 'texto', intencion: 'en lugar del ícono; nunca los dos para lo mismo' },
                { nombre: 'el globo', prop: 'ayuda', intencion: 'lo que hace, con el verbo adelante, y su tecla si la tiene: «releer (r)»' },
            ],
        },
    ],
};
