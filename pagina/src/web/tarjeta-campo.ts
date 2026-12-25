// El campo de la fila de otra respuesta de una tarjeta de decisión (componentes/tarjeta.ts, `filaCampo`), vivo: lo escrito se
// guarda mientras se escribe (por su llave: sobrevive a repintar), el campo crece con lo escrito, ⏎ envía (y ⌘⏎) y ⇧⏎ es
// una línea nueva, como la barra de mensaje (web/mensaje.ts: la regla de la casa para lo que se escribe en una fila), ⎋ sale
// del campo, y lo demás que se escribe ahí es del campo: no llega a los atajos de una letra del dashboard ni a las teclas de
// Táctica (1 a 4). Con el teclado de la pantalla, ⏎ es una línea nueva y se envía con el ícono (web/mensaje-campo.ts).
// Enviar es apretar su botón (el `data-accion` de la fila): lo atiende quien pinta la tarjeta, que lee lo escrito de aquí
// (`escrito`). En el teléfono, al escribir, la fila sube sobre el teclado.

import { enterEnvia } from './mensaje-campo';

/** Lo escrito y no mandado, por la llave de su campo (la dirección de la espera). */
const escritos = new Map<string, string>();
/** Dónde guarda además lo escrito la página (en lo de «Contestar», que la ventana retoma y sobrevive a recargar), y de
 *  dónde lo lee: solo los campos con `data-guardar` (lo de verdad; el catálogo y un ensayo, no). */
let guardado: { guardar(llave: string, texto: string): void; leer(llave: string): string | undefined } | undefined;

/** Lo escrito en un campo: lo de ahora y, de lo de verdad (`deVerdad`), si no hay, lo guardado. */
export const escrito = (llave: string, deVerdad = false): string | undefined =>
    escritos.get(llave) ?? (deVerdad ? guardado?.leer(llave) : undefined);

/** Poner o borrar (sin texto) lo escrito de un campo: lo que quien pinta lee al pintar (`deVerdad`: también lo guardado). */
export function escribir(llave: string, texto: string | undefined, deVerdad = false): void {
    if (texto) escritos.set(llave, texto); else escritos.delete(llave);
    if (deVerdad) guardado?.guardar(llave, texto ?? '');
}

/** Olvidar todo lo escrito (al pasar de lo de verdad a un ensayo y de vuelta: las llaves pueden ser las mismas). */
export function olvidar(): void { escritos.clear(); }

/** El campo crece con lo escrito, hasta su tope (tarjeta.css): después corre por dentro. Su alto es el de lo escrito
 *  (scrollHeight trae además el relleno, que en el teléfono lo hace táctil), sea cual sea su box-sizing. */
function crecer(campo: HTMLTextAreaElement): void {
    campo.style.height = 'auto';
    const cs = getComputedStyle(campo);
    const relleno = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const borde = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    campo.style.height = `${cs.boxSizing === 'border-box' ? campo.scrollHeight + borde : campo.scrollHeight - relleno}px`;
}

const campoDe = (t: EventTarget | null): HTMLTextAreaElement | null =>
    t instanceof HTMLTextAreaElement && t.classList.contains('tarjeta-campo') ? t : null;

/** Antes de repintar: si se está escribiendo en un campo de aquí, cuál y dónde está el cursor. */
export function foco(raiz: ParentNode): { llave: string; desde: number; hasta: number } | undefined {
    const a = campoDe(document.activeElement);
    if (!a || !(raiz as Node).contains(a)) return undefined;
    return { llave: a.dataset.campo ?? '', desde: a.selectionStart, hasta: a.selectionEnd };
}

/** Después de pintar: cada campo, de su alto; y el foco y el cursor de vuelta donde estaban (solo si estaban ahí). */
export function alPintar(raiz: ParentNode, antes?: { llave: string; desde: number; hasta: number }): void {
    for (const c of raiz.querySelectorAll<HTMLTextAreaElement>('.tarjeta-campo')) if (c.value) crecer(c);
    if (!antes) return;
    const c = [...raiz.querySelectorAll<HTMLTextAreaElement>('.tarjeta-campo')].find(x => x.dataset.campo === antes.llave);
    if (!c || c.disabled) return;
    c.focus({ preventScroll: true });
    c.setSelectionRange(antes.desde, antes.hasta);
}

/** La fila del campo, a la vista sobre el teclado del teléfono (el viewport visible se achica al abrirse). */
function aLaVista(c: HTMLTextAreaElement): void {
    if (!c.closest('.angosto') && !document.body.classList.contains('angosto')) return;
    c.closest('.tarjeta-fila')?.scrollIntoView({ block: 'nearest' });
}

let atendiendo = false;

/** Atiende los campos de toda la página (una vez, al arrancar). `donde`: dónde guardar además lo escrito de verdad. */
export function atender(doc: Document = document, donde?: typeof guardado): void {
    guardado = donde ?? guardado;
    if (atendiendo) return;
    atendiendo = true;
    doc.addEventListener('input', ev => {
        const c = campoDe(ev.target);
        if (!c) return;
        const llave = c.dataset.campo ?? '';
        crecer(c);
        escribir(llave, c.value, c.dataset.guardar !== undefined);
        c.closest('.tarjeta-fila')?.querySelector('.tarjeta-campo-enviar')?.classList.toggle('listo', !!c.value.trim());
    });
    doc.addEventListener('keydown', ev => {
        const c = campoDe(ev.target);
        if (!c) return;
        // ⏎ envía (y ⌘⏎); ⇧⏎ es una línea nueva; mientras se compone una letra con acento, ⏎ es de la composición. Con el
        // teclado de la pantalla, ⏎ es una línea nueva y se envía con el ícono (web/mensaje-campo.ts, `enterEnvia`)
        if (enterEnvia(ev)) {
            ev.preventDefault(); ev.stopPropagation();
            if (c.value.trim()) c.closest('.tarjeta-fila')?.querySelector<HTMLButtonElement>('.tarjeta-campo-enviar')?.click();
            return;
        }
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); c.blur(); return; }
        // lo demás es del campo: ni los atajos de una letra ni las teclas de Táctica (con ⌘, ⌃ o ⌥, sí: ⌘K vale desde donde sea)
        if (!ev.metaKey && !ev.ctrlKey && !ev.altKey) ev.stopPropagation();
    });
    // en el teléfono: al tomar el foco, y cada vez que el teclado cambia el alto visible mientras se escribe
    doc.addEventListener('focusin', ev => { const c = campoDe(ev.target); if (c) setTimeout(() => aLaVista(c), 300); });
    window.visualViewport?.addEventListener('resize', () => { const c = campoDe(doc.activeElement); if (c) aLaVista(c); });
}
