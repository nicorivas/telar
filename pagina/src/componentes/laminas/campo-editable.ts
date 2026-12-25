// La lámina del campo editable (componentes/campo-editable.ts): cuatro campos, cada uno en un momento, y el editor abierto.

import * as CE from '../campo-editable';
import { ESTADO_INICIATIVA } from '../senales';
import { ventana } from '../ventana';
import type { Lamina } from './comun';

const ESTADO: CE.Campo = { clave: 'estado', nombre: 'estado', tipo: 'lista', vacio: 'sin estado', opciones: [
    { valor: 'idea', senal: ESTADO_INICIATIVA.idea }, { valor: 'en curso', senal: ESTADO_INICIATIVA.curso }, { valor: 'en pausa', senal: ESTADO_INICIATIVA.pausa }] };

export const LAMINA: Lamina = {
    funcion: 'campoFila(), filasMenu()', piezas: ['campo-', 'm-'], ajenas: ['campo-input', 'campo-texto'], ancho: '84ch', escala: 1.2,
    dibujo: () => '<div class="lm-par mitades">' + CE.campos([
        CE.campoFila({ campo: ESTADO, valor: 'en curso', estado: 'hover' }),
        CE.campoFila({ campo: { clave: 'horas', nombre: 'horas', tipo: 'numero', unidad: 'h' }, valor: '12', estado: 'editando' }),
        CE.campoFila({ campo: { clave: 'responsable', nombre: 'responsable', tipo: 'persona' }, valor: 'Ana', estado: 'guardado', cambio: { antes: 'Bruno', ahora: 'Ana' } }),
        CE.campoFila({ campo: { clave: 'cliente', nombre: 'cliente', tipo: 'texto', soloLectura: 'lo dice su carpeta' }, valor: 'Alero', estado: 'hover' }),
    ]) + ventana({ lugar: 'junto', clase: 'ventana-menu', cuerpo: `<div class="ventana-lista">${CE.filasMenu(CE.opcionesEditor(ESTADO, 'en curso'), 1)}</div>` }) + '</div>',
    secciones: [
        {
            clave: 'campo', selector: '.campos', nombre: 'el campo', pregunta: '¿qué vale?',
            intencion: 'Una fila: el rótulo, el valor y al final cómo va. Se ve igual que un dato; que se cambia lo dice la marca, al pasar el mouse.',
            partes: [
                { selector: '.campo-etiqueta', n: 3, en: .3, nombre: 'el rótulo', prop: 'nombre', intencion: 'en minúscula; todos del ancho del más largo' },
                { selector: '.campo:nth-child(4) .campo-valor', en: .05, nombre: 'el valor', prop: 'valor', intencion: 'se lee; un clic en cualquier parte de la fila lo abre' },
                { selector: '.campo-senal', nombre: 'su señal', prop: 'opciones[].senal', intencion: 'el círculo de un estado, el ícono de un área' },
                { selector: '.campo-entrada .campo-unidad', nombre: 'se escribe aquí', prop: "tipo: 'numero'", intencion: 'un número y un texto, en su lugar; ⏎ guarda y ⎋ lo deja como estaba' },
                { selector: '.campo-linea', en: .62, nombre: 'deshacer', prop: 'cambio', intencion: 'por unos segundos; si no se guardó, dice por qué y ofrece reintentar' },
                { selector: '.campo-fin.campo-pista', en: .3, nombre: 'la marca', prop: '(según el tipo)', intencion: '⌄ abre una lista, un lápiz se escribe' },
                { selector: '.campo-fin.campo-hecho', en: .6, nombre: 'cómo va', prop: 'estado', intencion: 'gira guardando, ✓ guardado, ⚠ no se guardó' },
                { selector: '.campo-fin.campo-candado', en: .9, nombre: 'el candado', prop: 'soloLectura', intencion: 'no se cambia aquí; el globo dice dónde' },
            ],
        },
        {
            clave: 'editor', selector: '.ventana', nombre: 'el editor', pregunta: '¿qué otra cosa puede valer?',
            intencion: 'El menú de la casa, junto al campo. Es el mismo en una fila y en la celda de una tabla.',
            partes: [
                { selector: '.m-fila .item-titulo', n: 2, en: .5, nombre: 'un valor', prop: 'opciones', intencion: 'con su señal; elegirlo lo guarda' },
                { selector: '.m-fila .item-meta', nombre: 'el de ahora', prop: 'marcada', intencion: 'con su ✓; es donde se abre' },
                { selector: '.m-sep', en: .6, nombre: 'el respiro', prop: 'separador', intencion: 'aparta lo que no es un valor' },
                { selector: '.m-fila:last-child .item-titulo', en: .2, nombre: 'quitar', prop: 'vacio', intencion: 'solo si puede quedar vacío; si no, no está' },
            ],
        },
    ],
};
