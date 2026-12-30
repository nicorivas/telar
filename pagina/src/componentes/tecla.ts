// Una tecla dibujada: un cuadrado con su símbolo al medio, el mismo para ⏎, h, ⎋ o 1. Una combinación (⌥⇧F, ⌘⌫) son
// varias teclas seguidas, cada una en su cuadrado, y no una caja ancha. Es la única caja de tecla de la página: la usan las
// casillas, los atajos del dashboard y las tablas de teclas del catálogo. La del pie de una ventana (componentes/boton.ts) es
// otra cosa: solo texto, sin caja.
//
// Da HTML. Cómo se ve: media/css/tecla.css, sobre los tokens --tecla-… (tokens.css). Su página en /componentes, «tecla».

import { esc } from '../estilo';

/** La tecla, o las de una combinación (`⌥⇧F`): cada carácter es una tecla. `clases`: las de quien la pone. */
export function tecla(t: string, clases: string[] = []): string {
    const una = (x: string, mas: string[]) => `<kbd class="${['tecla', ...mas].join(' ')}">${esc(x)}</kbd>`;
    const cada = [...t.replace(/\s/g, '')];
    return cada.length === 1 ? una(cada[0], clases)
        : `<kbd class="${['tecla-varias', ...clases].join(' ')}">${cada.map(x => una(x, [])).join('')}</kbd>`;
}
