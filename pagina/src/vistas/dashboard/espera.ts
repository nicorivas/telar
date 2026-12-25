// Lo de una espera (`telar esperas`, GET /esperas) que comparten Táctica (tactica.ts), su urgencia (urgencia.ts), la ficha
// de «Contestar» (componentes/ficha-contestar.ts) y «tareas › esperando» (esperando.ts): cuánto lleva, en cuántos días
// vence, cuándo vuelve lo que está para después, el nombre corto de una dirección y la palabra de cada clase. Sin DOM ni red: lo prueba npm run prueba:componentes.

import type { Tono } from '../../componentes/item';

/** La palabra de cada clase, en el color de su `avance` en las tareas (fila-tarea.ts). */
export const PALABRA: Record<string, [string, Tono]> = {
    permiso: ['permiso', 'espera'], pregunta: ['pregunta', 'atencion'], decide: ['decide', 'atencion'],
    'avance:pregunta': ['pregunta', 'atencion'], 'avance:preparado': ['preparado', 'exito'], 'avance:cerrar': ['cerrar', 'acento'],
    'avance:choca': ['choca', 'peligro'],
};

/** Cuánto lleva esperando, corto: «12m», «3h», «5d», «6sem». Una fecha sola es de este reloj, a medianoche. */
export function edad(desde: string, ahora = Date.now()): string {
    if (!desde) return '';
    const t = Date.parse(desde.length === 10 ? `${desde}T00:00:00` : desde);
    if (Number.isNaN(t)) return '';
    const min = Math.max(0, Math.round((ahora - t) / 60000));
    if (min < 60) return `${min}m`;
    if (min < 60 * 24) return `${Math.round(min / 60)}h`;
    const dias = Math.floor(min / 1440);
    return dias < 14 ? `${dias}d` : `${Math.floor(dias / 7)}sem`;
}

/** En cuántos días vence (negativo: venció), contados desde hoy a medianoche de este reloj, como en «tareas»; null si
 *  no trae una fecha (`campos.vence`). */
export function diasA(vence: unknown, ahora = Date.now()): number | null {
    if (typeof vence !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(vence)) return null;
    const hoy = new Date(ahora);
    hoy.setHours(0, 0, 0, 0);
    const t = Date.parse(`${vence.slice(0, 10)}T00:00:00`);
    return Number.isNaN(t) ? null : Math.round((t - hoy.getTime()) / 86400000);
}

/** El nombre corto de una dirección (`proyecto:trabajo/proyectos/faro` → «faro»). */
export const corto = (d: string): string => {
    const id = d.replace(/^[a-z-]+:/, '').replace(/@[\w-]+$/, '');
    try { return decodeURIComponent(id).split('/').pop() ?? ''; } catch { return id.split('/').pop() ?? ''; }
};

/** Cuándo vuelve lo que está para después («ahora no»: `despues`, la hora en que vence), en palabras: «mañana a las
 *  06:00», «hoy a las 06:00»; sin una hora que se entienda, «mañana a primera hora». */
export function cuandoVuelve(hasta: string, ahora = Date.now()): string {
    const d = new Date(hasta);
    if (!hasta || Number.isNaN(d.getTime())) return 'mañana a primera hora';
    const dias = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(ahora).setHours(0, 0, 0, 0)) / 86400000);
    const hora = d.toTimeString().slice(0, 5);
    return `${dias <= 0 ? 'hoy' : dias === 1 ? 'mañana' : `el ${d.toLocaleDateString('es', { weekday: 'long' })}`} a las ${hora}`;
}

/** Mañana a primera hora (las 6), como lo guarda telar (telar.despues, `hasta_manana`): la próxima vez que den las seis con
 *  al menos una hora por delante. Para lo que se deja para después antes de releerlo (y en un ensayo). */
export function hastaManana(ahora = Date.now()): string {
    const d = new Date(ahora);
    d.setHours(6, 0, 0, 0);
    while (d.getTime() <= ahora + 3600000) d.setDate(d.getDate() + 1);
    return d.toISOString();
}
