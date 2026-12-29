// La lámina de la dirección (componentes/direccion.ts): una tarea, con su ícono, su tipo y su id.

import { direccion } from '../direccion';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'direccion()', piezas: ['direccion'], ancho: '36ch',
    dibujo: () => `<div class="lm-fila">${direccion({ direccion: 'tarea:T18', titulo: 'T18 · Cerrar el acuerdo de precios' })}</div>`,
    secciones: [
        {
            clave: 'pieza', selector: '.direccion', nombre: 'la pieza', pregunta: '¿de qué cosa se habla?',
            intencion: 'Se reconoce aparte por su suelo, y se lee como la escribe un agente.',
            partes: [
                { selector: '.direccion', en: .9, nombre: 'el suelo', prop: '(siempre)', token: '--direccion-fondo', intencion: 'la aparta de lo de al lado, sin otro tamaño' },
                { selector: '.direccion-icono', nombre: 'el ícono', prop: 'direccion (su tipo)', intencion: 'el de su clase: ✓ una tarea, la carpeta un proyecto' },
                { selector: '.direccion-tipo', nombre: 'el tipo', prop: 'direccion', intencion: 'tenue: qué clase de cosa es' },
                { selector: '.direccion-id', nombre: 'el id', prop: 'direccion', intencion: 'en el texto: cuál es; se corta con «…» si no cabe' },
                { selector: '.direccion', en: .2, nombre: 'el globo', prop: 'titulo', intencion: 'cómo se llama, y la dirección entera' },
            ],
        },
    ],
};
