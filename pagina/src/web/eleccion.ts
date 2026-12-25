// Lo vivo de una ventana para elegir uno entre tarjetas (componentes/eleccion.ts): la de mundos (web/mundos-ventana.ts) y
// la de modos (web/modos-ventana.ts). Lo que hace cada una al elegir es suyo; aquí, cómo se elige:
//
// · un clic (o un toque) en una tarjeta, su número, o ⏎ con el foco en ella, la elige; un ⏎ sostenido, no;
// · los números: hasta nueve tarjetas, cada cifra elige al tiro. Con diez o más, una cifra que puede empezar otro número
//   (el 1 de 10, 11…) espera un momento la segunda (`numero`), con el foco ya en la suya: 1 y 1 es la 11, 1 sola es la 1;
// · ← → ↑ ↓ mueven el foco entre tarjetas (arriba y abajo, de a una fila; en una sola fila o columna, de a una), y la
//   que recibe el foco queda siempre a la vista (se desplaza suave, o de golpe con «reducir movimiento»). Sin foco en
//   ninguna (en el pie), una flecha lleva a la de ahora. Al abrir, a la vista la de ahora;
// · el foco sigue al mouse (sin desplazar nada): lo que se ilumina es lo que elige ⏎.
//
// ⎋, el clic fuera y las teclas de los botones del pie son de la ventana (web/ventana.ts, web/botonera.ts).

/** A qué tarjeta va una flecha, entre `n` en `cols` columnas: ← → de a una; ↑ ↓ de a una fila, salvo en una sola fila o
 *  columna (ahí también de a una). Da la vuelta en los bordes. */
export function vecina(i: number, tecla: string, n: number, cols: number): number {
    const filas = Math.ceil(n / Math.max(1, cols));
    const deAUna = filas <= 1 || cols <= 1;
    const paso = tecla === 'ArrowLeft' ? -1 : tecla === 'ArrowRight' ? 1
        : tecla === 'ArrowUp' ? (deAUna ? -1 : -cols) : tecla === 'ArrowDown' ? (deAUna ? 1 : cols) : 0;
    if (!paso) return i;
    const j = i + paso;
    if (Math.abs(paso) === 1) return (j + n) % n;
    // de a una fila: si se sale, a la misma columna de la otra punta (o la última, si esa fila es corta)
    if (j < 0) return Math.min(n - 1, (filas - 1) * cols + (i % cols));
    if (j >= n) return i % cols;
    return j;
}

/** Lo que hace una cifra, con `n` tarjetas y `antes` la cifra que espera (o ""): elegir la tarjeta `elegir` (1…n), o
 *  esperar la segunda con `espera` (la que se elige si no llega), o nada. Hasta nueve, cada cifra elige al tiro; con diez
 *  o más, una que puede empezar otro número espera. */
export function numero(antes: string, cifra: string, n: number): { elegir?: number; espera?: string } {
    if (antes) {
        const dos = Number(antes + cifra);
        if (dos >= 1 && dos <= n) return { elegir: dos };
    }
    const k = Number(cifra);
    if (!(k >= 1 && k <= n)) return {};
    return k * 10 <= n ? { espera: cifra } : { elegir: k };
}

/** cuánto espera la segunda cifra de un número (10, 11…), en ms */
export const ESPERA_CIFRA = 600;

/** Cuántas columnas tiene la grilla como se ve: las tarjetas que caen en la fila de la primera. */
function columnasVistas(tarjetas: HTMLElement[]): number {
    const arriba = tarjetas[0]?.offsetTop;
    if (arriba === undefined) return tarjetas.length || 1;
    return Math.max(1, tarjetas.filter(t => t.offsetTop === arriba).length);
}

export interface OpcionesEleccion {
    /** elegir esa tarjeta (cerrar la ventana con lo suyo) */
    elegir: (t: HTMLElement) => void;
    /** sin desplazar suave («reducir movimiento») */
    reducido: boolean;
    /** las tarjetas (de fábrica, `.mt-tarjeta`) y la de ahora (de fábrica, la que lleva `.puesto`) */
    tarjeta?: string;
    puesto?: string;
}

/** Cablear la elección en el <dialog> abierto (en `montar` de `abrirVentana`). Devuelve con qué soltarlo al cerrarse. */
export function montarEleccion(d: HTMLElement, o: OpcionesEleccion): () => void {
    const sel = o.tarjeta ?? '.mt-tarjeta', puesto = o.puesto ?? 'puesto';
    const tarjetas = () => [...d.querySelectorAll<HTMLElement>(sel)];
    // la que recibe el foco por teclado queda a la vista: suave, o de golpe con «reducir movimiento»
    const aLaVista = (t: HTMLElement | undefined, suave = !o.reducido) => t?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: suave ? 'smooth' : 'auto' });
    const enfocar = (t: HTMLElement | undefined) => { if (!t) return; t.focus({ preventScroll: true }); aLaVista(t); };
    // la cifra que espera la segunda (10, 11…) y su reloj
    let cifra = '', reloj: ReturnType<typeof setTimeout> | undefined;
    const soltarCifra = () => { if (reloj) clearTimeout(reloj); reloj = undefined; cifra = ''; };
    const elegir = (t: HTMLElement | null | undefined) => { if (t) o.elegir(t); };
    // al abrir, la de ahora a la vista (abrirVentana le da el foco sin desplazar)
    const alAbrir = setTimeout(() => aLaVista(tarjetas().find(t => t.classList.contains(puesto)), false), 0);
    d.addEventListener('click', e => {
        const t = (e.target as HTMLElement).closest<HTMLElement>(sel);
        if (!t || !d.contains(t)) return;
        e.preventDefault();
        elegir(t);
    });
    d.addEventListener('keydown', e => {
        if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
        const ts = tarjetas();
        if (/^Arrow(Left|Right|Up|Down)$/.test(e.key)) {
            e.preventDefault();
            e.stopPropagation();
            // sin foco en ninguna (en el pie), la flecha lleva a la de ahora
            const ahora = ts.findIndex(t => t === document.activeElement);
            const j = ahora < 0 ? Math.max(0, ts.findIndex(t => t.classList.contains(puesto))) : vecina(ahora, e.key, ts.length, columnasVistas(ts));
            soltarCifra();
            enfocar(ts[j]);
            return;
        }
        // ⏎ en una tarjeta la elige (el pie lo atiende web/botonera.ts: aquí no llega nada suyo); sostenido, no
        const enfocada = ts.find(t => t === document.activeElement);
        if (e.key === 'Enter' && enfocada) {
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat) elegir(enfocada);
            return;
        }
        if (/^[0-9]$/.test(e.key)) {
            const r = numero(cifra, e.key, ts.length);
            if (r.elegir === undefined && r.espera === undefined) return;
            e.preventDefault();
            e.stopPropagation();
            if (e.repeat) return;
            soltarCifra();
            if (r.elegir !== undefined) { elegir(ts[r.elegir - 1]); return; }
            // espera la segunda cifra, con el foco ya en la de la primera; si no llega, esa
            cifra = r.espera!;
            const k = Number(cifra);
            enfocar(ts[k - 1]);
            reloj = setTimeout(() => { soltarCifra(); elegir(ts[k - 1]); }, ESPERA_CIFRA);
        }
    });
    // el foco sigue al mouse (sin desplazar nada): lo que se ilumina es lo que elige ⏎
    d.addEventListener('pointermove', e => {
        const t = (e.target as HTMLElement).closest<HTMLElement>(sel);
        if (t && document.activeElement !== t && e.pointerType === 'mouse') t.focus({ preventScroll: true });
    });
    return () => { clearTimeout(alAbrir); soltarCifra(); };
}
