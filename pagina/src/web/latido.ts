// El latido de la página: un solo requestAnimationFrame para todo lo que se mueve (el arte de los mundos, las animaciones).
// Quien anima se suscribe con dos funciones: `activo`, si ahora tiene algo que mover (algo a la vista, que no terminó), y
// `paso`, que recibe los segundos desde el cuadro anterior. Mientras alguno esté activo y la pestaña se vea, hay un cuadro
// pedido; si no, ninguno.
//
//   const soltar = latido.suscribir({ activo: () => …, paso: dt => … });
//   latido.pedir();      // cuando algo pasó a estar activo (se ve, empezó)
//   soltar();            // y no queda nada pedido por él
//
// · Con la pestaña escondida no se pide nada (y al volver, el primer paso es de 0 s: nada salta).
// · Cuando no queda nadie activo, el cuadro pedido se cancela y el reloj vuelve a cero: el próximo paso, otra vez de 0 s.
// · Cada paso es de 0,1 s como mucho: una pestaña que se trabó no adelanta todo de golpe.
// · A lo más unos 30 pasos por segundo (uno cada `ENTRE` segundos), los mismos para todos: el navegador despierta en cada
//   cuadro de la pantalla, pero dibuja solo en esos, así que diez animaciones a ritmos distintos cambian juntas y la página
//   se pinta 30 veces por segundo como mucho, no 60 (medido: diez filas a la vez gastaban el doble).

export interface Suscriptor {
    /** si tiene algo que mover ahora */
    activo(): boolean;
    /** un cuadro: los segundos desde el anterior (0 el primero) */
    paso(dt: number): void;
}

/** los segundos entre dos pasos, como mínimo (dos cuadros de una pantalla de 60 Hz) */
export const ENTRE = .028;

const suscriptores = new Set<Suscriptor>();
let pedido = 0;
let antes = 0;
let escuchando = false;

const escondida = (): boolean => globalThis.document?.visibilityState === 'hidden';
const alguno = (): boolean => { for (const s of suscriptores) if (s.activo()) return true; return false; };

function paso(ahora: number): void {
    pedido = 0;
    // todavía no toca: se espera al cuadro siguiente sin despertar a nadie
    if (antes && (ahora - antes) / 1000 < ENTRE) { pedir(); return; }
    const dt = antes ? Math.min(.1, Math.max(0, (ahora - antes) / 1000)) : 0;
    antes = ahora;
    for (const s of [...suscriptores]) if (suscriptores.has(s) && s.activo()) s.paso(dt);
    pedir();
}

/** Pedir un cuadro si alguien lo necesita (y cancelar el pedido si ya nadie). */
export function pedir(): void {
    if (!alguno() || escondida()) { cancelar(); return; }
    if (!pedido) pedido = requestAnimationFrame(paso);
}

function cancelar(): void {
    if (pedido) cancelAnimationFrame(pedido);
    pedido = 0;
    antes = 0;
}

function visibilidad(): void {
    if (escondida()) cancelar();
    else { antes = 0; pedir(); }
}

/** Suscribirse: devuelve cómo soltarse. Soltarse cancela el cuadro pedido si ya nadie lo necesita. */
export function suscribir(s: Suscriptor): () => void {
    suscriptores.add(s);
    if (!escuchando && typeof globalThis.document?.addEventListener === 'function') {
        document.addEventListener('visibilitychange', visibilidad);
        escuchando = true;
    }
    return () => {
        if (!suscriptores.delete(s)) return;
        if (!suscriptores.size && escuchando) {
            document.removeEventListener('visibilitychange', visibilidad);
            escuchando = false;
        }
        if (!alguno()) cancelar();
    };
}

/** Si hay un cuadro pedido al navegador ahora. */
export const corriendo = (): boolean => !!pedido;
/** Cuántos se suscribieron (para las pruebas). */
export const cuantos = (): number => suscriptores.size;
