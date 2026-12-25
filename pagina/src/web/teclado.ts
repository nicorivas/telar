// Lo que tiene sus propias teclas: un elemento con `data-teclas-propias` (el editor del visor de documentos,
// src/editor/editor.ts) se queda con todo lo que se teclea mientras tiene el foco, también lo que lleva ⌥ o ⌘. Los atajos
// de la página que se oyen antes que nadie (en la fase de captura, en `window`: ⌥ y una letra cambia la vista, ⌘K, ⌥⇧F…)
// preguntan aquí antes de actuar; los demás no lo oyen, porque el editor no deja subir lo que se teclea en él. En un
// teclado español, ⌥ escribe @, #, [ y |: en un .md, eso es texto.

/** Si la tecla va a algo que tiene sus propias teclas: entonces no es un atajo de la página. */
export function propia(e: Event): boolean {
    const t = e.target as Element | null;
    return !!t?.closest?.('[data-teclas-propias]');
}
