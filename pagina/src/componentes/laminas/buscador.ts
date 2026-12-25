// La lámina del buscador (componentes/buscador.ts), escribiendo y en su barra.

import { I } from '../../web/iconos';
import { barraBuscar } from '../buscador';
import { orden } from '../orden';
import type { Lamina, Seccion } from './comun';

const SECCIONES: Seccion[] = [
    {
        clave: 'campo', selector: '.buscador', nombre: 'campo', pregunta: '¿qué busco?',
        intencion: 'Lo que se escribe y lo que dice de sí. Se dibuja igual solo que en su barra. Sus estados cambian el color, nunca el tamaño.',
        partes: [
            { selector: '.buscador-lupa', nombre: 'la lupa', prop: '(siempre)', token: '--buscador-lupa, --buscador-activo', intencion: '«aquí se busca»; en el acento, con el foco o con algo escrito' },
            { nombre: 'en qué se busca', prop: 'placeholder', intencion: 'sin el verbo: «hilos», «tareas», «lo que te espera»; no se dibuja: va en el aria-label y al comienzo de la ayuda al pasar' },
            { selector: '.buscador-lupa', en: 1, nombre: 'el hueco', prop: '(siempre)', token: '--buscador-lupa-hueco', intencion: 'entre la lupa y el primer carácter: un carácter, igual en todos' },
            { selector: '.buscar', en: .15, nombre: 'lo escrito', prop: 'valor', token: '--buscador-texto', intencion: 'el filtro' },
            { selector: '.buscador-cuenta', nombre: 'la cuenta', prop: 'cuenta', token: '--buscador-cuenta', intencion: 'lo que el filtro dejó («4 de 30»); la vista la llena' },
            { nombre: 'la tecla', prop: 'atajo', token: '--buscador-ayuda', intencion: 'la que lo enfoca («/»), mientras está vacío y sin el foco' },
            { selector: '.buscador-borrar', nombre: 'el ✕', prop: '(siempre)', token: '--buscador-borrar, --buscador-borrar-hover', intencion: 'borra lo escrito (como ⎋); solo con algo escrito' },
            { nombre: 'la ayuda al pasar', prop: 'ayuda', intencion: 'en qué se busca, y por qué campos y qué hacen ⏎ y ⎋' },
        ],
    },
    {
        clave: 'barra', selector: '.buscador-herramientas', nombre: 'barra', pregunta: '¿dónde va?',
        intencion: 'Lo que lo sostiene cuando es una fila propia: de borde a borde, sobre la lista que filtra.',
        partes: [
            { selector: '.buscador-barra', en: .5, nombre: 'la barra', prop: 'barraBuscar()', token: '--pantalla-barra-alto, --buscador-margen, --buscador-barra-fondo', intencion: 'que es una fila propia: del alto de las barras, con el aire de una pantalla' },
            { selector: '.buscador-barra', en: .42, nombre: 'su línea', prop: 'barraBuscar()', token: '--buscador-linea, --buscador-linea-foco', intencion: 'la aparta de la lista, de borde a borde; en el acento mientras se escribe' },
            { selector: '.buscador-herramientas', nombre: 'las herramientas', prop: 'herramientas', intencion: 'lo que acompaña la búsqueda (el orden, un botón), a la derecha y en sus celdas' },
        ],
    },
];

export const LAMINA: Lamina = {
    funcion: 'barraBuscar()', secciones: SECCIONES, piezas: ['buscador-'],
    dibujo: () => barraBuscar({ placeholder: 'hilos', ayuda: 'buscar por nombre', valor: 'far', enfocado: true, cuenta: { texto: '2 de 14' },
        herramientas: orden({ grupo: 'muestra', activa: '', opciones: [{ clave: 'nombre', icono: I.alfabetico, ayuda: 'nombre' }] }) }),
};
