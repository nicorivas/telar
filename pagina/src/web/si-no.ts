// El «sí o no» que cambia solo (componentes/si-no.ts, sin `accion`: el de un formulario o una ventana): un clic (o ⏎ y
// espacio, que en un <button> son un clic) da vuelta su `aria-checked` y su marca. Quien lo usa lo lee con `marcado`.
// El que lleva `data-accion` no se toca aquí: lo cambia quien atiende la orden, al repintar.

import { marcaSiNo } from '../componentes/si-no';

/** Si está en sí. */
export const marcado = (b: Element | null | undefined): boolean => b?.getAttribute('aria-checked') === 'true';

let atendiendo = false;

/** Atiende los de toda la página (una vez, al arrancar). */
export function atender(doc: Document = document): void {
    if (atendiendo) return;
    atendiendo = true;
    doc.addEventListener('click', e => {
        const b = (e.target as Element | null)?.closest?.('button.si-no:not([data-accion])');
        if (!b) return;
        const si = !marcado(b);
        b.setAttribute('aria-checked', String(si));
        const marca = b.querySelector('.i');
        if (marca) marca.outerHTML = marcaSiNo(si);
    });
}
