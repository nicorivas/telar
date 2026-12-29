// De qué se habla, en la barra de mensaje de la página (componentes/mensaje.ts, `sobre`; web/barra-unica.ts): lo que está
// abierto va con lo escrito, y se ve antes de mandarlo, por su dirección (componentes/direccion.ts): «✓ tarea:T84 ✕», «▭
// pestana:tareas?área=Norte ✕». Quitado con la ✕, «+ tarea:T84», tenue y sin su suelo, que lo vuelve a poner. Aparte de la
// barra porque la del lienzo de un módulo no lo lleva.

import { esc } from '../estilo';
import { I } from '../web/iconos';
import { direccion } from './direccion';

/** De qué se habla: lo que la barra va a mandar junto con lo escrito. */
export interface SobreMensaje {
    /** su dirección («tarea:T84», «pestana:tareas?área=Norte», «archivo:docs/plan.md#L12-L18») */
    direccion: string;
    /** cómo se llama, en el globo («T84 · Cerrar el acuerdo», «tareas · área Norte») */
    titulo?: string;
    /** se quitó con la ✕: se ofrece ponerlo de nuevo */
    quitado?: boolean;
}

/** El contexto en la barra: la dirección con su ✕; quitado, «+» y la dirección, tenue. */
export function sobreMensaje(s: SobreMensaje): string {
    const quien = s.titulo ? `${s.titulo} (${s.direccion})` : s.direccion;
    if (s.quitado) return `<a class="mensaje-sobre quitado" data-mensaje-sobre="poner" role="button" tabindex="0" title="${esc(`sin contexto: va solo lo escrito. Un clic vuelve a poner ${quien}`)}">`
        + `<span class="i mensaje-sobre-mas">${I.nuevo}</span>${direccion({ direccion: s.direccion })}</a>`;
    return `<span class="mensaje-sobre" title="${esc(`va con lo escrito: ${quien}`)}">${direccion({ direccion: s.direccion, ...(s.titulo ? { titulo: s.titulo } : {}) })}`
        + `<a class="mensaje-sobre-x" data-mensaje-sobre="quitar" role="button" tabindex="0" aria-label="escribir sin contexto" title="escribir sin contexto"><span class="i">${I.cerrar}</span></a></span>`;
}
