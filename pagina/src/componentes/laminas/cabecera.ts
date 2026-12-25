// La lámina de la cabecera de la página (componentes/cabecera.ts): la fila entera, a lo ancho de un laptop angosto.

import { I } from '../../web/iconos';
import { izquierda } from '../cabecera';
import { jornada } from '../jornada';
import type { Lamina } from './comun';

const puerta = (icono: string): string => `<a class="config i">${icono}</a>`;

export const LAMINA: Lamina = {
    funcion: 'izquierda(), jornada()', piezas: ['cab-', 'logo'], ajenas: ['cab-fila', 'cab-sep', 'logo-', 'cab-izq'], ancho: '86ch', escala: 1.15,
    dibujo: () => '<header class="cabecera cat-cab"><div class="cab-fila">'
        + `<div class="cab-izq">${izquierda({ version: '0.16.0', maquina: 'laptop', pantalla: 'proyectos' })}</div>`
        + `<div class="cab-jornada">${jornada({ ahora: 610, desde: 540, hasta: 1080, tramos: [{ inicio: 690, fin: 750, titulo: 'Revisión', clase: 'reunion' }] })}</div>`
        + `<div class="cab-der">${[I.apps, I.maquinas, I.sol, I.config].map(puerta).join('')}</div></div></header>`,
    secciones: [
        {
            clave: 'donde', selector: '.cab-izq', nombre: 'dónde estás', pregunta: '¿qué estoy mirando?',
            intencion: 'Se lee como una dirección, de lo más grande a lo más chico. Los dos puntos van tenues.',
            partes: [
                { selector: '.logo', nombre: 'la marca', prop: 'LOGO_SVG', intencion: 'una t y un cursor, del alto de la letra' },
                { selector: '.cab-corre', en: .7, nombre: 'la versión', prop: 'version', intencion: 'la que corre; con poco ancho cede y queda en el globo de la marca' },
                { selector: '.cab-aqui', en: .5, nombre: 'la máquina', prop: 'maquina', intencion: 'nunca cede; si es otra que la que sirve la página, lleva ⇢ y cambia de tinta' },
                { selector: '.cab-visto', en: .6, nombre: 'la pantalla', prop: 'pantalla', intencion: 'la vista o el hilo; se corta al final, cuando ya no queda qué quitar' },
            ],
        },
        {
            clave: 'dia', selector: '.cab-jornada > .jornada', nombre: 'el día', pregunta: '¿cuánto me queda?',
            intencion: 'Es lo primero que cede: se achica por partes hasta irse.',
            partes: [{ selector: '.cab-jornada', en: .4, nombre: 'la jornada', prop: 'jornada()', intencion: 'cuánto falta para la próxima reunión; un clic abre el calendario' }],
        },
        {
            clave: 'puertas', selector: '.cab-der', nombre: 'las puertas', pregunta: '¿adónde más?',
            intencion: 'Lo que no es trabajo de hoy. Solo íconos, tenues, siempre en el mismo orden.',
            partes: [
                { selector: '.cab-der > a', n: 0, nombre: 'las apps', prop: 'apps', intencion: 'los juegos y los visores; sin ninguna, no está' },
                { selector: '.cab-der > a', n: 1, nombre: 'las máquinas', prop: '/maquinas', intencion: 'en cuál abrir la página' },
                { selector: '.cab-der > a', n: 2, nombre: 'la luz', prop: 'tema', intencion: 'del tema oscuro al claro' },
                { selector: '.cab-der > a', n: 3, nombre: 'la configuración', prop: 'config', intencion: 'siempre al borde' },
            ],
        },
    ],
};
