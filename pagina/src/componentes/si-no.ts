// Un «sí o no» (decidido el 8-dic-2026): se marca con ✓ (sí) o un punto (no), en la letra de íconos, delante del nombre
// de lo que se prende. No es una forma nueva: es la marca que ya llevaban las grillas de ⚙ modos y ⚙ mundos y ⚙
// pestañas. El riel de la gramática queda para lo que tiene más de dos estados.
//
//   ✓ activo        · dejarla escrita, sin mandar
//
// Dos piezas: `marcaSiNo` (solo la marca, para quien arma su fila o su celda) y `siNo` (el control entero, un <button>
// con `role="switch"`: ⏎ y espacio lo cambian solos). Con `accion`, la cambia quien atiende esa orden y repinta; sin
// ella, la marca cambia sola (web/si-no.ts) y quien la lee mira `aria-checked`.
//
// Cómo se ve: media/css/si-no.css. Su página en /componentes, «sí o no».

import { esc } from '../estilo';
import { I } from '../web/iconos';

/** La marca sola: ✓ o el punto, en su celda de ícono. */
export const marcaSiNo = (si: boolean): string => `<span class="i">${si ? I.hecha : I.punto}</span>`;

export interface PropsSiNo {
    si: boolean;
    /** el nombre de lo que se prende (texto, se escapa); no cambia con el estado */
    texto: string;
    /** lo que dice el globo */
    ayuda?: string;
    /** la orden de un clic (`data-accion` y `data-valor`); sin ella, la marca cambia sola */
    accion?: string;
    valor?: string;
    id?: string;
    /** más `data-*`, de quien lo usa (para leerlo en un formulario) */
    datos?: Record<string, string>;
    clases?: string[];
}

export function siNo(p: PropsSiNo): string {
    const a = (nombre: string, v: string | undefined) => (v ? ` ${nombre}="${esc(v)}"` : '');
    return `<button type="button" class="${['si-no', ...(p.clases ?? [])].join(' ')}" role="switch" aria-checked="${p.si}"`
        + `${a('id', p.id)}${a('data-accion', p.accion)}${a('data-valor', p.valor)}${a('title', p.ayuda)}`
        + `${Object.entries(p.datos ?? {}).map(([k, v]) => a(`data-${k}`, v)).join('')}>`
        + `${marcaSiNo(p.si)}<span>${esc(p.texto)}</span></button>`;
}
