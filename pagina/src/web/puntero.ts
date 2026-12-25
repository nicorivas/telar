// El puntero de la página, para las animaciones que responden a él (`data-puntero`, web/animaciones.ts). Una caja
// `.animacion` no recibe eventos (deja pasar los clics a lo que hay debajo), así que se escucha en la ventana, una sola
// vez para todas y solo mientras alguna lo pida. Cada una pregunta en su paso si el puntero está sobre su caja: escuchar
// no dibuja ni mide nada.

let quienes = 0;
let lugar: { x: number; y: number } | undefined;

const mueve = (ev: Event) => { const e = ev as PointerEvent; lugar = { x: e.clientX, y: e.clientY }; };
const seVa = () => { lugar = undefined; };
/** salió de la ventana (sin otro elemento a donde ir) */
const sale = (ev: Event) => { if (!(ev as PointerEvent).relatedTarget) seVa(); };
/** un dedo que se levanta ya no está en ninguna parte; un mouse que suelta el botón, sí */
const suelta = (ev: Event) => { if ((ev as PointerEvent).pointerType !== 'mouse') seVa(); };
const OIDOS: [string, (ev: Event) => void][] = [['pointermove', mueve], ['pointerdown', mueve], ['pointerout', sale], ['pointerup', suelta], ['pointercancel', seVa]];

/** Empezar a escuchar (si nadie lo hacía). Devuelve cómo soltarse: con el último, no queda nada escuchando. */
export function escuchar(): () => void {
    if (!quienes++) for (const [n, f] of OIDOS) window.addEventListener(n, f, { passive: true });
    let suelto = false;
    return () => {
        if (suelto) return;
        suelto = true;
        if (--quienes) return;
        for (const [n, f] of OIDOS) window.removeEventListener(n, f);
        lugar = undefined;
    };
}

/** Dónde está sobre un elemento, en px desde su esquina; nada si está afuera. */
export function sobre(el: HTMLElement): { x: number; y: number } | undefined {
    if (!lugar) return undefined;
    const r = el.getBoundingClientRect(), x = lugar.x - r.left, y = lugar.y - r.top;
    return x >= 0 && y >= 0 && x < r.width && y < r.height ? { x, y } : undefined;
}
