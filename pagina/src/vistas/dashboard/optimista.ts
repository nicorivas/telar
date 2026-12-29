// Lo que se le hizo a una tarea desde esta página y que telar todavía no confirma: se ve al instante, sin esperar al
// servidor. Desde el laptop, la respuesta a una acción cruza el bus hasta la máquina que escribe las tareas (más de un
// segundo, varios con mala red), y lo que cambia la fila (la fecha, el responsable) esperaba además a que se releyera el
// día entero (`/hoy`, varios segundos). Ahora:
//
// · **la fila cambia en el acto**: `encolar` pone el cambio encima de lo leído (`conLoPendiente`: la fecha, el
//   responsable, el tamaño; o `hecho`, y la fila se va; pospuesta, pasa a las próximas; reabierta, vuelve) y el pedido sale por detrás;
// · **una cola por tarea**: los pedidos de una misma tarea salen de a uno y en orden (posponerla y marcarla hecha
//   seguidas llegan en ese orden); los de tareas distintas, a la vez;
// · **si falla** (un error, un 409 porque otro la cambió), ese cambio se quita, la fila vuelve a lo que de verdad tiene
//   (se relee el día) y un aviso dice qué no se hizo;
// · **lo leído antes no lo pisa**: cada cambio vale encima de todo día cuya lectura empezó antes de que telar lo
//   confirmara (los números de las tareas de ese momento, web/cambios.ts), y deja de valer con lo primero que se lee que
//   ya llega hasta ahí. Una relectura que iba desde antes no puede devolver lo viejo;
// · **la que se muda cambia de id** (`tras`): desde que telar lo confirma la fila lleva el nuevo, y lo que se le haga después va
//   con la llave nueva; a la fila leída antes le tocan las dos, una tras otra.
//
// Lo usa «tareas» (lista-tareas.ts); el Dashboard lo pone encima del día que dan todas sus pantallas (panel.ts, `dia`),
// así que táctica y el calendario lo ven igual. La relectura de después se pide una vez, cuando la tanda se calma.

import type * as cli from '../../cli';
import type { Numeros } from '../../web/cambios';
import { type Dia, filasDe, numerosDeAhora, olvidarDia, repartir, yaLoTrae } from './dia';

/** Lo que una acción le cambia a la fila de una tarea. */
export type Cambio = Partial<Pick<cli.JsonFila, 'hecho' | 'cierre' | 'cuando' | 'aparece' | 'dueno' | 'dueno_de' | 'unidad' | 'mia' | 'tamano'
    | 'estrella' | 'texto' | 'proyecto' | 'prioridad' | 'sube' | 'impedimento' | 'espera' | 'id' | 'ref' | 'direccion' | 'carpeta' | 'antes'>>;
type Campo = keyof Cambio;

interface Puesto {
    valor: Cambio[Campo];
    /** el pedido que lo puso: si otro posterior pone el mismo campo, manda ese */
    n: number;
    /** los números de las tareas desde los que lo leído ya lo trae (sin ellos mientras el pedido va) */
    confirmado?: Numeros;
}

interface Tarea {
    campos: Map<Campo, Puesto>;
    /** el último pedido de la cola: el siguiente sale cuando este termina */
    cola: Promise<unknown>;
    /** cuántos van */
    enVuelo: number;
}

const tareas = new Map<string, Tarea>();
let contador = 0;
/** cuántos pedidos van en total: la relectura espera a que no quede ninguno */
let enVuelo = 0;
/** cambia con cada cambio puesto o quitado: el día ya cubierto se recuerda por ella */
let version = 0;
const cubiertos = new WeakMap<Dia, { version: number; dia: Dia }>();
const oyentes = new Set<() => void>();

/** La llave de una fila: su proveedor y su id (o su ref, si no tiene: una casilla de un documento), como `salio`. */
export const claveDe = (proveedor: string, id: string): string => `${proveedor}\n${id}`;
const claveFila = (f: cli.JsonFila): string => claveDe(f.proveedor ?? '', f.id || f.ref);

/** Que avise cuando lo pendiente cambia por su cuenta (un pedido que falló: la fila vuelve). */
export function alCambiar(f: () => void): () => void {
    oyentes.add(f);
    return () => oyentes.delete(f);
}
const avisar = () => { version++; for (const f of oyentes) f(); };

/** Si una tarea tiene algo sin confirmar (para las pruebas y para no releer encima). */
export const pendienteDe = (proveedor: string, id: string): boolean => (tareas.get(claveDe(proveedor, id))?.enVuelo ?? 0) > 0;
export const hayEnVuelo = (): boolean => enVuelo > 0;

/** El día con lo que está pendiente o recién confirmado encima. El mismo día si no le toca nada; un día de mentira (sin
 *  números: el ensayo de Táctica), también. */
export function conLoPendiente(d: Dia): Dia {
    if (!tareas.size || d.numeros === undefined) return d;
    const ya = cubiertos.get(d);
    if (ya && ya.version === version) return ya.dia;
    const de = d.numeros;
    let toca = false;
    const filas = filasDe(d).map(f => {
        let nueva = f;
        const puestos = new Map<Campo, number>(), vistas = new Set<string>();
        // si lo suyo le cambió el id (se mudó), también lo que se le hizo con el nuevo; de dos cambios de lo mismo, el último
        for (let k = claveFila(f); !vistas.has(k); k = claveFila(nueva)) {
            vistas.add(k);
            for (const [campo, p] of tareas.get(k)?.campos ?? []) {
                // confirmado y leído después: lo leído ya lo trae, y manda (si alguien lo cambió de nuevo, se ve)
                if (p.confirmado && yaLoTrae(de, p.confirmado) || p.n < (puestos.get(campo) ?? 0)) continue;
                if (nueva === f) nueva = { ...f };
                (nueva as Record<Campo, unknown>)[campo] = p.valor;
                puestos.set(campo, p.n);
            }
        }
        if (nueva !== f) toca = true;
        return nueva;
    });
    const dia = toca ? { ...d, ...repartir(filas, d.fecha) } : d;
    cubiertos.set(d, { version, dia });
    return dia;
}

/** Suelta lo confirmado que un día leído después ya trae: no hace falta seguir poniéndolo. */
export function olvidarConfirmado(leido: Numeros): void {
    let cambio = false;
    for (const [k, t] of tareas) {
        for (const [campo, p] of t.campos) if (p.confirmado && yaLoTrae(leido, p.confirmado)) { t.campos.delete(campo); cambio = true; }
        if (!t.campos.size && !t.enVuelo) tareas.delete(k);
    }
    if (cambio) version++;
}

export interface Pedido {
    /** lo que va a telar: undefined si se hizo; si no, por qué no */
    hacer: () => Promise<string | undefined>;
    /** qué es, para el aviso si falla («marcarla hecha», «posponerla al 2026-12-20») */
    que: string;
    /** quien lo pide ya dice por qué no se hizo: no se avisa otra vez */
    callado?: boolean;
    /** lo que se sabe de la fila recién cuando telar dice que sí (el id nuevo de una que se mudó) */
    tras?: () => Cambio | undefined;
    /** después de que telar dice que sí (salio, en lo que la saca de la lista) */
    alConfirmar?: () => void;
}

/** Lo que tiene que hacer quien encola cuando la tanda se calma o algo falla: releer el día (con la red) y repintar. */
let releer: (() => void) | undefined;
let avisarFalla: ((texto: string) => void) | undefined;
let espera: ReturnType<typeof setTimeout> | undefined;
/** Quién relee y quién avisa (el Dashboard, una vez). */
export function usar(o: { releer: () => void; avisar: (texto: string) => void }): void { releer = o.releer; avisarFalla = o.avisar; }

/** Releer una vez, cuando no queda nada en vuelo (y un momento después del último: una tanda de teclas, una relectura). */
function releerAlCalmarse(): void {
    if (espera) clearTimeout(espera);
    espera = setTimeout(() => { espera = undefined; if (!enVuelo) releer?.(); }, 250);
}

/** Pone `cambio` en la fila de la tarea ya mismo y manda el pedido detrás de los que esa tarea tenga en cola. true si
 *  telar lo hizo; false si no (y entonces el cambio se quitó, la fila volvió y se avisó qué no se hizo). */
export function encolar(proveedor: string, id: string, cambio: Cambio, pedido: Pedido): Promise<boolean> {
    const k = claveDe(proveedor, id);
    const t = tareas.get(k) ?? { campos: new Map(), cola: Promise.resolve(), enVuelo: 0 };
    tareas.set(k, t);
    const n = ++contador;
    for (const [campo, valor] of Object.entries(cambio) as [Campo, Cambio[Campo]][]) t.campos.set(campo, { valor, n });
    t.enVuelo++; enVuelo++;
    version++;
    const hecho = t.cola.then(async () => {
        let error: string | undefined;
        try { error = await pedido.hacer(); } catch (e) { error = e instanceof Error ? e.message : String(e); }
        if (error === undefined) {
            pedido.alConfirmar?.();
            for (const [campo, valor] of Object.entries(pedido.tras?.() ?? {}) as [Campo, Cambio[Campo]][]) t.campos.set(campo, { valor, n });
            // lo leído hasta ahora no lo sabe: lo que llegue a estos números ya lo trae (la respuesta del pedido los subió)
            const hasta = numerosDeAhora();
            for (const p of t.campos.values()) if (p.n === n) p.confirmado = hasta;
            version++;
            return true;
        }
        // no se hizo: lo que puso este pedido se quita (lo de uno posterior, que va después en la cola, queda) y se
        // relee lo de verdad, entero: lo que se veía no era lo que hay, y nada dijo qué cambió
        for (const [campo, p] of t.campos) if (p.n === n) t.campos.delete(campo);
        olvidarDia();
        avisar();
        if (!pedido.callado) avisarFalla?.(`telar: no se hizo «${pedido.que}» (${id}): ${error}`);
        return false;
    }).finally(() => {
        t.enVuelo--; enVuelo--;
        if (!t.campos.size && !t.enVuelo) tareas.delete(k);
        releerAlCalmarse();
    });
    t.cola = hecho;
    return hecho;
}

/** La lista de «tareas», mientras se ve: los ✓ y el ícono de fecha de sus filas (que atiende tareas.ts en cualquier
 *  lista) pasan por ella y son al instante como sus teclas. Devuelve undefined si no se ve (y lo hace tareas.ts). */
export const enLaLista: { hacer?: (casilla: string, valor: string) => Promise<void> | undefined;
    /** lo que su ⋯ ofrece además de lo que trae su proveedor */
    mas?: (valor: string) => DeMas[] } = {};
export interface DeMas { label: string; icono: string; color: string; description: string; hacer: () => Promise<unknown> | void }

/** Para las pruebas: todo de nuevo. */
export function olvidarTodo(): void {
    tareas.clear(); enVuelo = 0; contador = 0; version++;
    if (espera) clearTimeout(espera);
    espera = undefined;
}
