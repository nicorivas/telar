// La ventana de modos: para cambiar de modo (⌥M, un clic en el modo de la banda, «cambiar de modo» en ⌘K). Hermana de la
// de mundos (componentes/mundos-ventana.ts), con su misma gramática (componentes/eleccion.ts): cada modo que tiene el
// mundo puesto es una fila, en el orden de la banda, con su número, su ícono, su nombre y, debajo, qué hace en una línea
// (lo que dicen sus ajustes: qué pestañas, si es solo la terminal, qué hilos, qué mundo pone, los avisos, sobre cuál se
// arma); el de ahora, en violeta y con su círculo. Elegir una pone ese modo (web/modos.ts, `cambiar`); en el pie, editar
// los modos (⚙ modos) y cerrar.
//
//   ◇ modos
//   ──────────────────────────────────────────────────────────────
//   1 ▷ táctica                                         ● ahora
//     pestañas: táctica, tareas, calendario
//   ──────────────────────────────────────────────────────────────
//   2 ◈ estrategia
//     pestañas: tablero, proyectos · avisos urgentes
//   ──────────────────────────────────────────────────────────────
//   3 ◎ foco
//     solo la terminal
//   ──────────────────────────────────────────────────────────────
//   ↑ ↓ recorrer · 1–4 elegir · ⏎ poner        │ e editar │ ⎋ cerrar
//
// Una sola columna, sin arte: un modo se distingue por su ícono. Las líneas van de borde a borde (las de la grilla de
// mundos, media/css/mundos.css). En el teléfono, la pantalla entera, cada fila del alto táctil.
//
// Da HTML; lo vivo (abrirla, las teclas, elegir) es web/modos-ventana.ts. El catálogo la muestra en /componentes#modos-ventana.

import { esc } from '../estilo';
import { I } from '../web/iconos';
import { cancelar, pieBotones, type Boton } from './boton';
import { circulo } from './circulo';
import { MODOS, ordenarModos, type Modo } from './modos-mundos';
import { grilla, teclasEleccion } from './eleccion';
import { ventana, type PropsVentana } from './ventana';

/** Lo que dice una fila. */
export interface TarjetaModo {
    clave: string;
    nombre: string;
    /** su ícono (el de su ajuste `icono`) */
    icono: string;
    /** qué hace, en una línea */
    que: string;
    /** el de ahora */
    puesto: boolean;
    /** el número que lo elige en la ventana (1, 2…) */
    tecla?: string;
    /** su lugar en la lista de la configuración: ⌥⇧ y este número lo pone sin abrir la ventana */
    atajo?: string;
}

/** Las filas: los modos que se ven con el mundo puesto (`solo`; el puesto, siempre), en el orden de la banda
 *  (componentes/modos-mundos.ts, `ordenarModos`), numerados desde 1. */
export function tarjetasDeModos(lista: readonly Modo[], activo: string, o: { solo?: readonly string[] | null; orden?: readonly string[] | null } = {}): TarjetaModo[] {
    return ordenarModos(lista, activo, o).map((m, i) => ({ clave: m.clave, nombre: m.nombre, icono: m.icono, que: m.que,
        puesto: m.clave === activo, tecla: String(i + 1), ...m.tecla ? { atajo: m.tecla } : {} }));
}

/** Cómo se llama una pestaña de DASHBOARD en la línea de un modo (la de un módulo o un proveedor, por su clave). */
const PESTANA: Record<string, string> = { tactica: 'táctica', revisar: 'tareas', tareas: 'tareas' };
const nombrePestana = (k: string): string => PESTANA[k] ?? k.replace(/^(bloque|pestana):/, '');

/** Lo que hace un modo, en una línea, con sus ajustes (`valores`, los de la API: lo suyo, lo de su base y lo de
 *  fábrica): los de fábrica, lo suyo de siempre; uno propio, qué pestañas ve (o solo la terminal), qué hilos, qué mundo
 *  pone, si calla avisos y sobre cuál se arma (`base`, su nombre). */
export function queHace(m: { clave: string; de_fabrica?: boolean; valores: Record<string, string | number | undefined> }, base = ''): string {
    const f = m.de_fabrica ? MODOS.find(a => a.clave === m.clave) : undefined;
    if (f) return f.que;
    const v = (k: string) => String(m.valores[k] ?? '').trim();
    const partes: string[] = [];
    if (v('cabecera') === 'oculta' && v('barra') === 'oculta') partes.push('solo la terminal');
    else {
        const filas = v('filas').split(',').map(x => x.trim()).filter(Boolean);
        partes.push(!filas.length || filas.includes('*') ? 'todas las pestañas' : `pestañas: ${[...new Set(filas.map(nombrePestana))].join(', ')}`);
    }
    const etiquetas = v('etiquetas').split(',').map(x => x.trim()).filter(Boolean);
    if (etiquetas.length) partes.push(`hilos de ${etiquetas.join(', ')}`);
    if (v('mundo')) partes.push(`pone ${v('mundo')}`);
    if (v('avisos') && v('avisos') !== 'todos') partes.push(`avisos ${v('avisos')}`);
    if (base) partes.push(`sobre ${base}`);
    return partes.join(' · ');
}

/** Una fila. `estado`: el del catálogo, puesto a mano (en la página lo dan :hover y :focus). */
export function tarjetaModo(m: TarjetaModo, o: { indice?: number; estado?: 'hover' | 'foco'; span?: number } = {}): string {
    const ayuda = `${m.nombre}${m.puesto ? ' (el de ahora)' : ''}\n${m.que}\nclic${m.tecla ? ` o ${m.tecla}` : ''}: ponerlo`
        + `${m.atajo ? ` · ⌥⇧${m.atajo}, sin abrir esto` : ''}`;
    const ahora = m.puesto ? `<span class="mt-ahora">${circulo({ tam: 'chico', lleno: 1 })}<span>ahora</span></span>` : '';
    return `<button type="button" class="mt-tarjeta mv-tarjeta${m.puesto ? ' puesto' : ''}${o.span ? ` span-${o.span}` : ''}${o.estado ? ` es-${o.estado}` : ''}"`
        + ` data-modo="${esc(m.clave)}"${o.indice !== undefined ? ` data-indice="${o.indice}"` : ''} aria-pressed="${m.puesto}"`
        + ` title="${esc(ayuda)}">`
        + '<span class="mt-texto">'
        + `<span class="mt-linea">${m.tecla ? `<span class="mt-tecla">${esc(m.tecla)}</span>` : ''}`
        + `<span class="i mv-icono">${m.icono}</span><span class="mt-nombre">${esc(m.nombre)}</span>${ahora}</span>`
        + `<span class="mv-que">${esc(m.que || ' ')}</span>`
        + '</span></button>';
}

/** Las filas, en una sola columna (la grilla de toda ventana de elegir uno: las líneas de borde a borde). */
export function grillaModos(ts: readonly TarjetaModo[], o: { estados?: Record<number, 'hover' | 'foco'> } = {}): string {
    return grilla(ts.length, i => tarjetaModo(ts[i], { indice: i, estado: o.estados?.[i] }), { cols: 1, nombre: 'modos' });
}

/** Los botones del pie: editar los modos y cerrar. */
export const botonesModos = (): Boton[] => [
    { texto: 'editar', accion: 'editar', tecla: 'e', color: 'amarillo', ayuda: '⚙ modos: qué ve cada uno, sus pestañas, uno nuevo' },
    cancelar('cerrar'),
];

/** Lo que lleva la ventana (para `abrirVentana`, web/ventana.ts): el título con el ícono de los modos, las filas y el pie. */
export function propsVentanaModos(ts: readonly TarjetaModo[], o: { estados?: Record<number, 'hover' | 'foco'> } = {}): PropsVentana {
    return {
        titulo: 'modos', iconos: `<span class="i mt-planeta">${I.modo}</span>`, clase: 'ventana-modos',
        cuerpo: grillaModos(ts, o),
        pie: pieBotones(botonesModos(), { izq: teclasEleccion(ts.length, 1) }),
    };
}

/** La ventana entera, en HTML (el catálogo). */
export const ventanaModos = (ts: readonly TarjetaModo[], o: { estados?: Record<number, 'hover' | 'foco'> } = {}): string =>
    ventana(propsVentanaModos(ts, o));
