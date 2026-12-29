// El campo de la barra de mensaje (componentes/mensaje.ts), lo que hace igual en la página (web/mensaje.ts) y en el lienzo
// de un módulo (lienzo/componentes.ts, `mensaje`): crecer con lo escrito hasta su tope (mensaje.css) y qué es cada tecla.
//
// La regla de ⏎ en un campo de varias líneas, para toda la casa (también web/tarjeta-campo.ts, web/notas-hilo.ts,
// web/conversacion.ts, web/pregunta.ts, web/contestar.ts): con teclado físico, ⏎ envía y ⇧⏎ es una línea nueva; con el
// teclado de la pantalla (el teléfono, una tableta sin teclado), que no tiene ⇧ a mano, ⏎ es una línea nueva y se envía
// con el ícono, como en las apps de mensajería. ⌘⏎ envía en los dos. Lo que distingue uno de otro es el puntero
// (`tactil`), no el ancho: una ventana angosta en el escritorio sigue teniendo ⇧.

/** El puntero de dedo: el mismo de la densidad «auto» (componentes/densidades.ts). */
export const TACTIL = '(pointer: coarse)';

/** Si se escribe con el teclado de la pantalla: el puntero principal es el dedo. */
export function tactil(): boolean {
    return typeof matchMedia === 'function' && matchMedia(TACTIL).matches;
}

/** Si un ⏎ en un campo de varias líneas envía: sin ⇧ ni composición de una letra con acento, y, con el teclado de la
 *  pantalla, solo con ⌘ o ⌃ (ahí ⏎ solo es una línea nueva). */
export function enterEnvia(ev: KeyboardEvent, enTactil = tactil()): boolean {
    if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return false;
    return !enTactil || ev.metaKey || ev.ctrlKey;
}

/** La ayuda de las teclas al final de lo que dice un campo (« · ⏎ envía, ⇧⏎ línea nueva»): con el teclado de la
 *  pantalla no va, porque ahí ⏎ no envía. */
export function conTeclas(texto: string, teclas: string, enTactil = tactil()): string {
    return enTactil ? texto : `${texto} · ${teclas}`;
}

/** El campo crece con lo escrito, hasta su tope (mensaje.css: `--mensaje-lineas`): después corre por dentro. Vacío, una
 *  línea: lo que dice sin nada escrito no lo hace crecer. */
export function crecer(campo: HTMLTextAreaElement): void {
    campo.style.height = campo.value ? 'auto' : '';
    if (campo.value) campo.style.height = `${campo.scrollHeight}px`;
}

/** Qué es una tecla en el campo: `enviar` (⏎, y ⌘⏎; con el teclado de la pantalla, solo ⌘⏎), `salir` (⎋: suelta el
 *  campo) o `campo` (una letra, o la línea nueva, que es de lo escrito y no llega a los atajos de una letra); con ⌘, ⌃ o
 *  ⌥, ninguna: ⌘K y los atajos de la página valen desde donde sea. ⇧⏎ es una línea nueva, y mientras se compone una
 *  letra con acento, ⏎ es de la composición. */
export function tecla(ev: KeyboardEvent, enTactil = tactil()): 'enviar' | 'salir' | 'campo' | undefined {
    if (enterEnvia(ev, enTactil)) return 'enviar';
    if (ev.key === 'Escape') return 'salir';
    return ev.metaKey || ev.ctrlKey || ev.altKey ? undefined : 'campo';
}
