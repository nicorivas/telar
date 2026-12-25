// Elegir una entre pocas, a la vista: cada opción con su círculo, el señalado en la que rige y un aro en las que se pueden
// elegir. Un clic en otra la pone; un clic en la que rige no la quita: siempre hay una.
//
//   ◎ centro   ○ izquierda   ○ derecha
//
// Dos piezas: `marcaUna` (solo el círculo, para la ranura de una fila: cuando cada opción trae su explicación) y
// `elegirUna` (el control entero, en una línea: cuando el nombre alcanza). Para dos estados, «sí o no» (si-no.ts); para
// muchas opciones, o donde no hay lugar, el campo de lista (campo-editable.ts), que las muestra al abrirlo.
//
// La orden la atiende quien la pone, y repinta. Cómo se ve: media/css/elegir-una.css.

import { esc } from '../estilo';
import { circulo } from './circulo';
import type { Pieza } from './item';

/** El círculo de una opción, para la ranura de su fila: señalada (la que rige) o un aro (se puede elegir). */
export const marcaUna = (rige: boolean): Pieza => rige ? { circulo: { figura: 'centro' }, tono: 'acento' } : { circulo: { lleno: 0 }, tono: 'tenue' };

export interface Opcion {
    valor: string;
    /** su nombre (texto, se escapa) */
    texto: string;
    /** lo que dice el globo */
    ayuda?: string;
}

export interface PropsElegirUna {
    /** qué se elige: lo dice un lector de pantalla («posición de la terminal») */
    nombre: string;
    opciones: Opcion[];
    /** el valor de la que rige */
    elegida: string;
    /** la orden de un clic (`data-accion`), con el valor de la opción (`data-valor`) */
    accion: string;
    clases?: string[];
}

/** Una opción suelta, para quien la arma con sus propios atributos (`atributos`, HTML de la página: ` data-x="…"`) y la marca
 *  en la página sin repintar (un formulario: vista.ts, `ponerUna`). `html`: lo de adentro, ya armado. */
export const opcionUna = (html: string, rige: boolean, atributos: string): string =>
    `<button type="button" class="una-opcion" aria-pressed="${rige}"${atributos}>${circulo(marcaUna(rige).circulo)}<span>${html}</span></button>`;

/** Marcar una opción que ya está en la página: la que rige, o no. */
export function ponerUna(b: Element, rige: boolean): void {
    b.setAttribute('aria-pressed', String(rige));
    const c = b.querySelector(':scope > .circulo');
    if (c) c.outerHTML = circulo(marcaUna(rige).circulo);
}

export function elegirUna(p: PropsElegirUna): string {
    return `<div class="${['elegir-una', ...(p.clases ?? [])].join(' ')}" role="group" aria-label="${esc(p.nombre)}">`
        + p.opciones.map(o => opcionUna(esc(o.texto), o.valor === p.elegida,
            ` data-accion="${esc(p.accion)}" data-valor="${esc(o.valor)}"${o.ayuda ? ` title="${esc(o.ayuda)}"` : ''}`)).join('') + '</div>';
}
