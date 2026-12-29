// La lámina del hilo de una cosa (componentes/ir-hilo.ts): una fila por estado, con su ícono junto al nombre.

import { item } from '../item';
import { senalHilo, type DeHilo } from '../ir-hilo';
import type { Lamina } from './comun';

const fila = (titulo: string, h: DeHilo) => item({ titulo, inicio: [senalHilo(h, { accion: 'x', id: titulo })] });

export const LAMINA: Lamina = {
    funcion: 'senalHilo()', piezas: ['cambia'], ancho: '26ch', escala: 1.8,
    dibujo: () => `<div class="lm-grupo">${fila('faro', { hilo: 'Faro', vivo: true })}${fila('molino', { hilo: 'Molino', vivo: true, dormido: true })}`
        + `${fila('huerto', { hilo: 'Huerto' })}${fila('imprenta', { hilo: 'Imprenta', archivado: true })}`
        + `${fila('vivero', { hilo: 'Vivero', vivo: true, maquina: 'servidor' })}${fila('almanaque', { hilo: '' })}</div>`,
    secciones: [{
        clave: 'hilo', selector: '.lm-grupo', nombre: 'el hilo', pregunta: '¿dónde se trabaja?',
        intencion: 'Va junto al nombre. Dice cómo está su hilo antes de apretarlo.',
        partes: [
            { selector: '.item-ranura.cambia', n: 0, nombre: 'abierto', prop: 'vivo', token: '--agente', intencion: 'la terminal, en el color del agente: el clic va a él' },
            { selector: '.item-ranura.cambia', n: 1, nombre: 'dormido', prop: 'dormido', intencion: 'la luna, tenue: sigue en su ventana' },
            { selector: '.item-ranura.cambia', n: 2, nombre: 'cerrado', prop: 'hilo', intencion: 'el de retomar: vuelve con su última conversación' },
            { selector: '.item-ranura.cambia', n: 3, nombre: 'archivado', prop: 'archivado', intencion: 'la caja: sale del archivo y se retoma' },
            { selector: '.item-ranura.cambia', n: 4, nombre: 'en otra máquina', prop: 'maquina', token: '--remoto', intencion: 'en su color si allá está abierto; tenue si no' },
            { selector: '.item-ranura.cambia', n: 5, nombre: 'ninguno', prop: "hilo: ''", token: '--texto-apagado', intencion: 'el «+», apagado: el clic le abre uno' },
            { nombre: 'el globo', prop: 'diceIr()', intencion: 'a qué hilo va y qué va a pasar' },
        ],
    }],
};
