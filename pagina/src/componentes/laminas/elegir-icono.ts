// La lámina de elegir un ícono (componentes/iconos-grilla.ts), buscando y con uno puesto.

import { propsVentanaIconos } from '../iconos-grilla';
import { ventana } from '../ventana';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'propsVentanaIconos()', piezas: ['iconos-'], ajenas: ['ventana-', 'buscador-', 'boton-'], apiladas: true, ancho: '62ch',
    dibujo: () => ventana(propsVentanaIconos({ titulo: 'el ícono de «cursos»', elegido: 'documento', texto: 'archivo' })),
    secciones: [
        {
            clave: 'buscar', selector: '.ventana-campo', nombre: 'buscar', pregunta: '¿cómo lo pido?',
            intencion: 'Con palabras de uno: filtra la grilla mientras se escribe.',
            partes: [{ selector: '.iconos-buscar', en: .15, nombre: 'el buscador', prop: 'texto', intencion: 'por el nombre del ícono o por lo que dice («venta», «estudio»)' }],
        },
        {
            clave: 'grilla', selector: '.iconos-grilla', nombre: 'grilla', pregunta: '¿cuál es?',
            intencion: 'Cada ícono como se va a ver, en celdas iguales.',
            partes: [
                { selector: '.iconos-celda', en: .9, nombre: 'la celda', prop: 'data-icono', intencion: 'un clic lo elige y cierra; la de ahora lleva su fondo y el acento' },
                { selector: '.iconos-celda > .i', nombre: 'el ícono', prop: '(siempre)', intencion: 'el dibujo, en dos letras' },
                { selector: '.iconos-nombre', nombre: 'su nombre', prop: '(siempre)', intencion: 'en palabras, para reconocerlo y para buscarlo' },
            ],
        },
    ],
};
