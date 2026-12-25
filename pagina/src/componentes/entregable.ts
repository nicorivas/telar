// Lo que se entrega de una decisión, a la vista y para corregirlo ahí mismo: el borrador de un correo (para, cc, asunto, cuerpo) o
// un archivo de texto corto. Es la sección que va entre «qué se decide» y las opciones en la ventana de contestar
// (componentes/contestar.ts), solo si su material trae algo así (`GET /decisiones/material`, telar.decisiones.entregable):
//
//   ├──────────────────────────────────────────────────────────────┤
//   │ ▾ ✉ el borrador                                              │  cada uno, plegable: con varios, el primero abierto
//   │   para    ana@…                                              │  una línea por campo, siempre abierto
//   │   asunto  La reseña de la feria                              │
//   │   Hola, Ana:                                                 │  el largo, de lado a lado: crece hasta su tope y corre
//   │   …                                                          │
//   │   sin guardar: se guarda con lo que elijas  guardar  deshacer │  lo corregido, y lo que se hace con eso
//   ├──────────────────────────────────────────────────────────────┤
//
// Lo que no se edita aquí (trae adjuntos, está en otra máquina) se lee, con su porqué y su enlace. Si cambió por otro lado
// mientras se corregía, lo dice y no pisa nada: se trae lo de ahora, o se guarda lo escrito encima. Es puro: da el HTML de un
// estado. Traerlo, guardarlo y mandarlo lo hace web/contestar.ts.

import type { JsonEntregable } from '../cli';
import { esc } from '../estilo';
import { I } from '../web/iconos';

/** Un entregable en la ventana: lo que se leyó y lo que se va escribiendo sobre eso. */
export interface Entrega {
    direccion: string;
    nombre: string;
    /** lo que se leyó; sin él, viene en camino (o no se pudo: `falla`) */
    datos?: JsonEntregable;
    falla?: string;
    /** lo que se escribió, por campo; y la versión sobre la que se empezó a escribir */
    escrito: Record<string, string>;
    base: string;
    abierto: boolean;
    guardando?: boolean;
    /** lo que pasó al guardar */
    aviso?: { texto: string; tono: 'falla' | 'info' };
}

/** Los tipos de fábrica, que se abren y no se entregan (telar.objetos.DE_FABRICA); un archivo, solo si es de texto. */
const SE_ABREN = new Set(['tarea', 'pregunta', 'hilo', 'proyecto', 'agente', 'encargo', 'permiso', 'idea', 'mensaje', 'comentario', 'concesion', 'ventana']);
const DE_TEXTO = /\.(md|markdown|txt)(@[\w-]+)?$/i;

/** Si vale la pena preguntar por el entregable de un material: un archivo de texto, o algo de un módulo. */
export const puedeEntregarse = (direccion: string): boolean => {
    const tipo = /^([a-z][\w-]*):/.exec(direccion)?.[1] ?? '';
    return tipo === 'archivo' ? DE_TEXTO.test(direccion) : !!tipo && !/^https?$/.test(tipo) && !SE_ABREN.has(tipo);
};

/** Los entregables de un material, sin leer todavía. */
export const entregasDe = (material: readonly { nombre: string; direccion: string }[] | undefined): Entrega[] =>
    (material ?? []).filter(m => puedeEntregarse(m.direccion)).map(m => ({ direccion: m.direccion, nombre: m.nombre, escrito: {}, base: '', abierto: false }));

/** Lo más largo que se abre solo: un archivo más largo parte plegado. */
export const ABRE_SOLO = 4000;
export const cabeAbierto = (d: JsonEntregable): boolean => d.campos.reduce((n, c) => n + c.valor.length, 0) <= ABRE_SOLO;

/** Los campos que se corrigieron: lo escrito que no es lo que hay. */
export const corregidos = (x: Entrega): string[] =>
    (!x.datos || x.datos.solo_lectura ? [] : x.datos.campos.filter(c => x.escrito[c.clave] !== undefined && x.escrito[c.clave] !== c.valor).map(c => c.clave));

/** Cambió por otro lado mientras se corregía: lo escrito es sobre una versión que ya no es la de ahora. */
export const choca = (x: Entrega): boolean => corregidos(x).length > 0 && x.base !== x.datos?.version;

/** Los que tienen algo corregido sin guardar. */
export const sinGuardar = (xs: readonly Entrega[] | undefined): Entrega[] => (xs ?? []).filter(x => corregidos(x).length > 0);

/** La versión de cada uno de los que la persona tiene a la vista: lo que aprueba al contestar. */
export const vistos = (xs: readonly Entrega[] | undefined): Record<string, string> =>
    Object.fromEntries((xs ?? []).filter(x => x.datos?.campos.length && x.datos.version).map(x => [x.direccion, x.datos!.version]));

const accion = (que: string, i: number, texto: string, ayuda: string): string =>
    `<button type="button" class="contestar-entrega-hace" data-contestar="${que}" data-material="${i}" title="${esc(ayuda)}">${esc(texto)}</button>`;

/** Lo que va bajo los campos: lo que pasó, lo que está sin guardar y qué se hace con eso. Se repinta solo mientras se escribe. */
export function pieDeEntrega(x: Entrega, i: number, enviando = false): string {
    const con = (tono: string, texto: string, botones = '') => `<div class="contestar-entrega-pie ${tono}" data-material="${i}" role="status">${texto ? `<span>${esc(texto)}</span>` : ''}${botones}</div>`;
    if (x.guardando) return con('', 'guardando…');
    const botones = (xs: string) => (enviando ? '' : xs);
    if (choca(x)) return con('falla', 'cambió por otro lado mientras lo corregías: no se guardó nada, y lo tuyo sigue aquí', botones(
        accion('traer', i, 'traer lo de ahora', 'deja lo que escribiste y muestra lo que hay ahora')
        + accion('encima', i, 'guardar lo mío encima', 'lo que escribiste reemplaza lo que hay ahora')));
    const falla = x.aviso?.tono === 'falla' ? `${x.aviso.texto}. ` : '';
    if (corregidos(x).length) return con(falla ? 'falla' : '', `${falla}sin guardar: se guarda con lo que elijas`, botones(
        accion('guardar', i, 'guardar', 'guardarlo ya, sin contestar todavía') + accion('traer', i, 'deshacer', 'vuelve a como estaba')));
    return con(x.aviso?.tono ?? '', x.aviso?.texto ?? '');
}

function campo(c: JsonEntregable['campos'][number], x: Entrega, i: number, apagado: boolean): string {
    const valor = x.escrito[c.clave] ?? c.valor, nombre = esc(c.nombre || c.clave);
    const datos = `class="contestar-entrega-campo" data-material="${i}" data-clave="${esc(c.clave)}" aria-label="${nombre}"${apagado || x.datos?.solo_lectura ? ' readonly' : ''}`;
    // un <textarea> se come el primer salto de línea de su texto: si empieza con uno, va otro delante
    return c.largo ? `<textarea ${datos} rows="3">${valor.startsWith('\n') ? '\n' : ''}${esc(valor)}</textarea>`
        : `<label class="contestar-entrega-linea"><span class="contestar-entrega-nombre">${nombre}</span><input type="text" ${datos} value="${esc(valor)}" autocomplete="off"></label>`;
}

function una(x: Entrega, i: number, enviando: boolean): string {
    const d = x.datos;
    const dice = (clase: string, t: string) => `<p class="contestar-entrega-dice ${clase}">${esc(t)}</p>`;
    // sin campos no hay nada que mostrar aquí: solo por qué, si lo dice
    if (d && !d.campos.length) return d.nota ? dice('', `${x.nombre}: ${d.nota}`) : '';
    if (!d) return x.falla ? dice('falla', `${x.nombre}: no se pudo traer (${x.falla})`) : dice('', `trayendo ${x.nombre}…`);
    const enlace = d.url ? `<a class="contestar-enlace" href="${esc(d.url)}" target="_blank" rel="noopener">abrirlo donde vive</a>` : '';
    const lee = d.solo_lectura ? `aquí solo se lee: ${d.solo_lectura}` : '';
    return `<details class="contestar-entrega${d.solo_lectura ? ' se-lee' : ''}" data-material="${i}"${x.abierto ? ' open' : ''}>`
        + `<summary><span class="i abierto">${I.abierto}</span><span class="i plegado">${I.plegado}</span> <span class="i">${d.solo_lectura ? I.documento : I.editar}</span> ${esc(x.nombre)}`
        + `${corregidos(x).length ? ' <span class="contestar-entrega-marca">sin guardar</span>' : ''}</summary>`
        + d.campos.map(c => campo(c, x, i, enviando || !!x.guardando)).join('')
        + (lee || d.nota || enlace ? `<p class="contestar-entrega-dice">${[lee, d.nota].filter(Boolean).map(esc).join(' · ')}${(lee || d.nota) && enlace ? ' · ' : ''}${enlace}</p>` : '')
        + `${pieDeEntrega(x, i, enviando)}</details>`;
}

/** Los entregables de una decisión, uno bajo otro; "" si no hay ninguno que mostrar. */
export const entregables = (xs: readonly Entrega[] | undefined, enviando = false): string => (xs ?? []).map((x, i) => una(x, i, enviando)).join('');
