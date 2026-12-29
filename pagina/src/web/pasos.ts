// En el teléfono se ve una cosa a la vez: los mundos (web/partida.ts), la lista de hilos o el detalle (un hilo, el dashboard).
// Cada una es una clase de la página (`en-mundos`, `en-lista`, `en-detalle`), y entrar a una más honda es un paso del
// historial: «‹» y el «atrás» de Android lo deshacen, en vez de sacar de la app. Cada paso guarda de dónde se vino, así que
// se vuelve a donde se estaba: del interlocutor de un mundo, a los mundos; de un hilo de la lista, a la lista.
//
// Sin tocar la página (lo prueba `npm run prueba:partida`): las clases y el historial los da navegador/app.ts.

export type Lado = 'mundos' | 'lista' | 'detalle';
export const LADOS: readonly Lado[] = ['mundos', 'lista', 'detalle'];
const hondo = (l: Lado) => LADOS.indexOf(l);

/** Lo que guarda cada paso en el historial: qué se ve y por dónde se llegó. La entrada con que se abrió la página no dice nada. */
interface Paso { telar: Lado; pila: Lado[] }

export interface Entorno {
    historia: Pick<History, 'state' | 'pushState' | 'replaceState' | 'back' | 'go'>;
    /** lo que se ve ahora, y ponerlo */
    lado: () => Lado;
    poner: (l: Lado) => void;
    /** donde se empieza: los mundos o, si no hay entre quiénes elegir, la lista */
    raiz: () => Lado;
}

export class Pasos {
    constructor(private readonly e: Entorno) {}

    private ahora(): Paso {
        const s = this.e.historia.state as Partial<Paso> | null;
        return s?.telar && LADOS.includes(s.telar) ? { telar: s.telar, pila: s.pila ?? [] } : { telar: this.e.raiz(), pila: [] };
    }

    /** La página se abrió de nuevo (no se recargó donde estaba): se empieza de cero, sin los pasos de antes. */
    empezar(): void { this.e.historia.replaceState(null, ''); }

    /** Adónde lleva «‹»; undefined si se está donde se empieza. */
    atras(): Lado | undefined {
        const lado = this.e.lado(), { pila } = this.ahora();
        return pila[pila.length - 1] ?? (lado === this.e.raiz() ? undefined : this.e.raiz());
    }

    /** «‹»: un paso atrás. */
    volver(): void {
        if (this.ahora().pila.length) this.e.historia.back();
        else this.e.poner(this.e.raiz());
    }

    /** Cambió lo que se ve: más hondo, un paso nuevo; de vuelta a una por la que se pasó, los pasos que la separan se deshacen. */
    cambio(): void {
        const lado = this.e.lado(), { telar, pila } = this.ahora();
        if (lado === telar) return;
        if (hondo(lado) > hondo(telar)) { this.e.historia.pushState({ telar: lado, pila: [...pila, telar] } satisfies Paso, ''); return; }
        const i = pila.lastIndexOf(lado);
        if (i >= 0) this.e.historia.go(i - pila.length);
        else this.e.historia.replaceState({ telar: lado, pila: pila.filter(x => hondo(x) < hondo(lado)) } satisfies Paso, '');
    }

    /** El navegador se movió en el historial (`popstate`): se ve lo que dice esa entrada. */
    movido(): void { this.e.poner(this.ahora().telar); }
}
