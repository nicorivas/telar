// La lámina de la hoja «contexto» (web/carga.ts): una conversación, con «lo que leyó» abierto.

import type { JsonItemCarga } from '../../cli';
import { nuevoEstado, vista } from '../../web/carga';
import type { Lamina } from './comun';

const cosa = (grupo: string, clase: string, nombre: string, tokens: number, veces = 1): JsonItemCarga => ({ grupo, clase, nombre, tokens, veces });

const ESTADO = { ...nuevoEstado(), abiertos: new Set(['leido']), datos: {
    hilo: 'faro', maquina: '', agente: 'claude-code', conversacion: 'x', carpeta: '/faro', casa: '/', desde: { que: 'inicio', hora: '2026-06-03T09:00:00' },
    compactaciones: 0, total: 61000, medido: true, hora: '', modelo: '', al_empezar: 35000, caracteres_por_token: 2.6, truncado: false,
    grupos: [{ clave: 'inicio', nombre: 'al empezar', para: '', cuantos: 1, tokens: 35000 }, { clave: 'leido', nombre: 'lo que leyó', para: '', cuantos: 2, tokens: 12000 },
        { clave: 'conversacion', nombre: 'la conversación', para: '', cuantos: 1, tokens: 14000 }],
    items: [cosa('inicio', 'memoria', '/faro/MEMORY.md', 35000), cosa('leido', 'archivo', '/faro/docs/plan.md', 9000, 3), cosa('leido', 'archivo', '/faro/README.md', 3000),
        cosa('conversacion', 'dijo', 'lo que escribió la persona', 14000)],
} };

export const LAMINA: Lamina = {
    funcion: 'vista()', piezas: ['carga-'], apiladas: true, ancho: '62ch', escala: 1.2,
    dibujo: () => `<div class="lamina-entero cat-carga">${vista(ESTADO)}</div>`,
    secciones: [
        {
            clave: 'total', selector: '.carga-total, .partes, .carga-nota', todas: true, nombre: 'el total', pregunta: '¿cuánto lleva encima?',
            intencion: 'Un número y la franja de lo que lo forma.',
            partes: [
                { selector: '.carga-total > .carga-cifra', nombre: 'la cifra', prop: 'total', intencion: 'lo que el modelo tiene presente ahora; con ≈ si es una estimación' },
                { selector: '.carga-total > .dim', en: .5, nombre: 'desde cuándo', prop: 'desde', intencion: 'desde que empezó, o desde la última vez que se vació' },
                { selector: '.partes', en: .97, nombre: 'la franja', prop: 'partes()', intencion: 'cada parte con lo que pesa, en su color; un clic la abre abajo' },
                { selector: '.carga-nota', en: .35, nombre: 'al empezar', prop: 'al_empezar', intencion: 'lo que ya traía antes de la primera palabra' },
            ],
        },
        {
            clave: 'clases', selector: '.carga-pestanas', nombre: 'las clases', pregunta: '¿qué busco?',
            intencion: 'La misma lista, por clase de cosa. Se ven solo las que hay.',
            partes: [{ selector: '.carga-pestanas .pestana', n: 0, en: .3, nombre: 'todo', prop: 'pestana', intencion: 'por parte; en las demás, cada cosa se abre y muestra el texto que vio el modelo' }],
        },
        {
            clave: 'lista', selector: '.carga-lista', nombre: 'las partes', pregunta: '¿en qué se va?',
            intencion: 'De lo que no se elige a lo que se conversa. Cada una se abre y dice qué archivos son.',
            partes: [
                { selector: '.carga-grupo .item-titulo', n: 2, en: .5, nombre: 'una parte', prop: 'grupos[]', intencion: 'plegada; con cuántas cosas tiene' },
                { selector: '.carga-lista .item:not(.carga-grupo) .item-titulo', n: 1, nombre: 'un archivo', prop: 'items[]', intencion: 'su nombre y su carpeta; un clic lo abre' },
                { selector: '.carga-lista .item:not(.carga-grupo) .item-meta', n: 0, en: .2, nombre: 'las veces', prop: 'veces', intencion: 'cuántas entró: lo que se lee dos veces pesa dos veces' },
                { selector: '.carga-grupo .item-meta', n: 2, en: .5, nombre: 'lo que pesa', prop: 'tokens', intencion: 'en miles y en parte del total' },
            ],
        },
        {
            clave: 'nota', selector: '.carga-pie', nombre: 'la nota', pregunta: '¿es exacto?',
            intencion: 'Dice qué está medido y qué está estimado.',
            partes: [{ selector: '.carga-pie', en: .15, nombre: 'cómo se sabe', prop: 'medido', intencion: 'el total lo mide el modelo; cada cosa se estima por su largo' }],
        },
    ],
};
