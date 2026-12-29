// La tabla de tareas, dibujada por partes: con cientos de filas, armar el contenido de todas antes de mostrar la primera tardaba más
// que leerlas. Cada fila llega al documento vacía pero con sus `data-*`, que es con lo que la vista filtra, busca, ordena y cuenta (vista.ts,
// `aplicarTareas`): las cuentas son las de todas desde el primer momento. Su contenido se pone cuando se ve: el de las primeras al
// tiro, el de las demás enseguida, y el de una escondida solo si aparece.

/** Cuántas se llenan antes de mostrar la lista (y alrededor de donde se estaba leyendo): más de las que caben en una pantalla. */
export const PRIMERAS = 80;
/** Cuántas por vez, después: entre una y otra, el navegador atiende a la persona. */
const POR_VEZ = 150;

let contenidoDe: (valor: string) => string = () => '';
let vez = 0, faltan: HTMLElement[] = [], alTerminar: () => void = () => {};

/** De dónde sale el contenido de una fila, por su `data-valor`: lo dice quien arma la lista, cada vez que la arma. */
export function usar(contenido: (valor: string) => string): void { contenidoDe = contenido; }

const vacia = (f: HTMLElement): boolean => !f.firstElementChild;
function llenar(filas: readonly (HTMLElement | undefined)[]): void {
    for (const f of filas) if (f && vacia(f) && f.isConnected) f.innerHTML = contenidoDe(f.dataset.valor ?? '');
}

/** Llena las que se ven (`filas`, de arriba abajo): ahora las primeras, las que rodean a `leyendo` (la de más arriba en la pantalla) y
 *  `elegida`; las demás, enseguida. `listo`, cuando están todas. */
export function ponerContenido(filas: readonly HTMLElement[], o: { leyendo?: string; elegida?: HTMLElement; listo: () => void }): void {
    const i = o.leyendo ? filas.findIndex(f => f.dataset.valor === o.leyendo) : -1;
    const cerca = i < 0 ? [] : filas.slice(Math.max(0, i - PRIMERAS / 2), i + PRIMERAS);
    // las que rodean a la que se lee se miden de verdad (`cerca`, tabla-tareas.css): con lo estimado, la lista se correría al volver a ella
    for (const f of cerca) f.classList.add('cerca');
    llenar([...filas.slice(0, PRIMERAS), ...cerca, o.elegida]);
    faltan = filas.filter(vacia); alTerminar = o.listo;
    const esta = ++vez;
    if (!faltan.length) return;
    const seguir = () => {
        if (esta !== vez) return;
        llenar(faltan.splice(0, POR_VEZ));
        if (faltan.length) setTimeout(seguir); else alTerminar();
    };
    // después de que el navegador muestre las primeras: un cuadro, y lo que sigue
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(seguir)));
}

/** Todas las que se ven, ya: lo pide quien va a mirar el texto de la página (⌘F). */
export function completar(): void {
    if (!faltan.length) return;
    vez++;
    llenar(faltan); faltan = [];
    alTerminar();
}
