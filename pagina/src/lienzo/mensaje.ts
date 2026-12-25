// La barra de mensaje de la casa (componentes/mensaje.ts, media/css/mensaje.css) en el lienzo de un módulo, para escribir
// algo que el lienzo manda adonde ya sabe (un chat): sin destino, solo el campo y enviar. Lo que hace sola, como en la
// página (web/mensaje-campo.ts): el campo crece con lo escrito hasta ocho líneas, ⏎ envía (y ⌘⏎), ⇧⏎ es una línea nueva
// (con el teclado de la pantalla, el del teléfono, ⏎ es una línea nueva y se envía con el ícono),
// ⎋ suelta el campo, lo demás que se escribe no sube de `document` (un atajo de una letra que el lienzo ponga en
// `document` mira él si se escribe en un campo), y enviar se enciende con algo escrito. Mandarlo es del lienzo: con algo
// escrito, ⏎ o un clic en enviar le dan el evento `mensaje-enviar` en la barra (sube hasta `document`), con `{llave,
// texto}` en `detail`. Mientras manda, la barra con la clase `ocupada` no se escribe ni se envía encima; al terminar, el
// lienzo vacía el campo y llama a `ajustar`.
//
//   caja.innerHTML = C.mensaje({ llave: 'chat', placeholder: 'escribir…' });
//   document.addEventListener('mensaje-enviar', e => mandar(e.detail.texto));

import { barraMensaje } from '../componentes/mensaje';
import { crecer, tecla } from '../web/mensaje-campo';

export interface PropsMensajeLienzo {
    /** de qué es (llega en el evento): la barra se encuentra por ella (`[data-mensaje="…"]`) */
    llave: string;
    placeholder: string;
    /** lo escrito, si ya hay */
    texto?: string;
}

/** La barra, en HTML: la de la casa sin destino. */
export const mensaje = (p: PropsMensajeLienzo): string =>
    barraMensaje({ llave: p.llave, placeholder: p.placeholder, ...(p.texto ? { texto: p.texto } : {}) });

const barraDe = (t: EventTarget | null) => (t as Element | null)?.closest?.<HTMLElement>('.mensaje[data-mensaje]') ?? null;

/** Después de cambiar lo escrito a mano (vaciarlo al mandar, ponerle algo): el alto del campo y enviar encendido o no.
 *  `el`, la barra o su campo. */
export function ajustar(el: Element | null | undefined): void {
    const barra = el?.closest?.('.mensaje') ?? null;
    const campo = barra?.querySelector<HTMLTextAreaElement>('.mensaje-campo');
    if (!barra || !campo) return;
    crecer(campo);
    barra.querySelector('.mensaje-enviar')?.classList.toggle('listo', !!campo.value.trim());
}

/** Lo escrito, al lienzo (el evento `mensaje-enviar`), si hay algo y la barra no está mandando; sin nada, el foco al campo. */
function enviar(barra: HTMLElement): void {
    const campo = barra.querySelector<HTMLTextAreaElement>('.mensaje-campo');
    if (!campo || barra.classList.contains('ocupada')) return;
    const texto = campo.value;
    if (!texto.trim()) { campo.focus(); return; }
    barra.dispatchEvent(new CustomEvent('mensaje-enviar', { bubbles: true, detail: { llave: barra.dataset.mensaje ?? '', texto } }));
}

/** Atiende las barras de `doc`: las de ahora y las que el lienzo dibuje después. Una vez. */
export function atender(doc: Document = document): void {
    doc.addEventListener('input', ev => {
        const t = ev.target as Element | null;
        if (t?.classList?.contains('mensaje-campo') && barraDe(t)) ajustar(t);
    });
    doc.addEventListener('keydown', ev => {
        const barra = barraDe(ev.target);
        if (!barra) return;
        const el = ev.target as HTMLElement;
        if (el.classList.contains('mensaje-campo')) {
            const t = tecla(ev);
            if (t === 'enviar') { ev.preventDefault(); ev.stopPropagation(); enviar(barra); }
            else if (t === 'salir') { ev.preventDefault(); ev.stopPropagation(); el.blur(); }
            else if (t === 'campo') ev.stopPropagation();
            return;
        }
        // en enviar, con el teclado: ⏎ y espacio lo aprietan
        if (el.closest('[data-mensaje-enviar]') && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.stopPropagation(); enviar(barra); }
    });
    doc.addEventListener('click', ev => {
        const barra = barraDe(ev.target);
        if (!barra || !(ev.target as Element).closest('[data-mensaje-enviar]')) return;
        ev.preventDefault();
        enviar(barra);
    });
}
