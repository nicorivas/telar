// La pantalla con que parte el teléfono (componentes/partida.ts): elegir un mundo y entrar a su interlocutor. Aquí, cuándo
// hay entre quiénes elegir, qué espera en cada mundo, y lo vivo: el toque, el arte que se mueve y volver a pintar solo si algo
// cambió. Qué hace entrar es de navegador/app.ts.
//
// Los mundos llegan de la API después de cargar la página. Para no mostrar antes otra cosa, se recuerdan en este navegador
// (`recordados`) y la pantalla sale al tiro con los de la última vez. También el último mundo al que se entró, que solo se ve
// distinto: nunca se entra sin elegir.
//
// Las cuentas las prueba `npm run prueba:partida`.

import type { Mundo } from '../componentes/modos-mundos';
import { partida, type Espera, type TarjetaPartida } from '../componentes/partida';
import type { DeBandeja } from '../vistas/hilos-bandeja';
import { animar, type Vivo } from './arte-vivo';

/** La dirección que abre esta pantalla (`?abrir=mundos:`): la que conviene guardar en la pantalla de inicio de un teléfono. */
export const DIRECCION = 'mundos:';

type Recordado = Pick<Mundo, 'clave' | 'nombre' | 'color' | 'arte' | 'interlocutor'>;

/** Si el teléfono parte aquí: hay más de un mundo y alguno dice con quién se habla. Sin eso, parte en la lista de hilos. */
export const hay = (mundos: readonly Recordado[]): boolean => mundos.length > 1 && mundos.some(m => m.interlocutor);

const PIDE = new Set(['permiso', 'pregunta', 'confiar', 'espera']);
type DeMundo = { mundo?: string };
/** Lo que espera en un mundo, con lo sin clasificar, que se ve en todos (web/mundo.ts, `seVe`). Un hilo cuenta una vez: si
 *  pregunta algo, por eso, y si no, por su respuesta sin ver. Sus decisiones van en las suyas, no aquí. */
export function esperan(clave: string, hilos: readonly (DeMundo & { bandeja: DeBandeja })[], decisiones: readonly DeMundo[]): Espera {
    const suyo = (x: DeMundo) => !x.mundo || x.mundo === clave;
    const r: Espera = { respuestas: 0, preguntas: 0, decisiones: decisiones.filter(suyo).length };
    for (const { bandeja: { por } } of hilos.filter(suyo)) {
        if (por.some(x => PIDE.has(x))) r.preguntas++;
        else if (por.includes('respuesta')) r.respuestas++;
    }
    return r;
}

const MUNDOS = 'telar.partida.mundos', ULTIMO = 'telar.partida.ultimo';
/** Los mundos de la última vez. */
export function recordados(): Recordado[] {
    try {
        const v = JSON.parse(localStorage.getItem(MUNDOS) ?? '[]') as unknown;
        return Array.isArray(v) ? v.filter((m): m is Recordado => typeof (m as Recordado)?.clave === 'string' && typeof (m as Recordado).nombre === 'string') : [];
    } catch { return []; }
}
export function recordar(mundos: readonly Mundo[]): void {
    try {
        localStorage.setItem(MUNDOS, JSON.stringify(mundos.map(({ clave, nombre, color, arte, interlocutor }) => ({ clave, nombre, color, arte, interlocutor }))));
    } catch { /* sin almacén */ }
}
const ultimo = (): string => { try { return localStorage.getItem(ULTIMO) ?? ''; } catch { return ''; } };

export interface Opciones {
    /** los mundos (los de ahora o, si no han llegado, los recordados) */
    mundos: () => readonly Recordado[];
    /** el nombre de un agente, por su carpeta; "" si no se sabe */
    nombre: (interlocutor: string) => string;
    /** lo que espera en cada uno; undefined si todavía no se sabe */
    espera: (clave: string) => Espera | undefined;
    /** entrar a un mundo: se cumple cuando ya se ve */
    entrar: (clave: string) => Promise<void>;
    aLista: () => void;
    /** el nombre del mundo puesto, el de la lista; "" con ambos */
    puesto: () => string;
    /** lo de adentro es nuevo: poner de nuevo lo que otros le ponen (el punto de los avisos) */
    alPintar?: () => void;
}

export class Partida {
    private pintado = '';
    private vivo?: Vivo;
    private abriendo = '';
    constructor(private readonly el: HTMLElement, private readonly o: Opciones) {
        el.addEventListener('click', e => {
            const t = (e.target as HTMLElement).closest<HTMLElement>('[data-mundo], [data-lista]');
            if (!t || this.abriendo) return;
            if (t.dataset.mundo === undefined) o.aLista();
            else void this.entrar(t.dataset.mundo);
        });
    }

    private async entrar(clave: string): Promise<void> {
        try { localStorage.setItem(ULTIMO, clave); } catch { /* sin almacén */ }
        this.abriendo = clave;
        // lo que ya se sabe abre al tiro, sin que alcance a decir «abriendo»
        const reloj = setTimeout(() => this.pintar(), 150);
        try { await this.o.entrar(clave); } finally { clearTimeout(reloj); this.abriendo = ''; this.pintar(); }
    }

    pintar(): void {
        const de = ultimo();
        const ts: TarjetaPartida[] = this.o.mundos().map(m => ({ mundo: m, con: m.interlocutor ? this.o.nombre(m.interlocutor) || m.interlocutor : '',
            espera: this.o.espera(m.clave), ultimo: m.clave === de, abriendo: m.clave === this.abriendo }));
        const html = partida(ts, this.o.puesto());
        if (html === this.pintado) return;
        this.pintado = html;
        this.el.innerHTML = html;
        if (this.vivo) this.vivo.releer(); else this.vivo = animar(this.el);
        this.o.alPintar?.();
    }
}
