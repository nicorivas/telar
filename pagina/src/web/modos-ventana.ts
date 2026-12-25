// La ventana de modos en la página: la abren ⌥M, un clic en el modo de la banda y «cambiar de modo» en ⌘K
// (navegador/app.ts). Lo que dibuja es componentes/modos-ventana.ts; aquí, lo vivo:
//
// · las filas salen de los modos de la API (web/modos.ts) que tiene el mundo puesto (y el puesto, siempre), en el orden de
//   la banda, a la hora de abrirla;
// · elegir una (un clic, un toque, su número o ⏎ con el foco en ella: web/eleccion.ts, lo mismo que la de mundos) la pone
//   como la banda (`modos.cambiar`, que lleva a su vista); «editar» (e) lleva a ⚙ modos; ⎋ o un clic afuera la cierran
//   sin cambiar nada.
//
// ⌥M otra vez, con ella abierta, la cierra (como ⌘M la de mundos). ⌥M, y no una letra sola: en el dashboard las letras
// son atajos que encargan trabajo. Es de telar: `telar doctor` («atajos») no deja que una pestaña la tome
// (telar.atajos_pestana, DE_TELAR). ⌥⇧1–9, ⌥⇧F y ⌥⇧M siguen poniendo un modo sin abrirla (web/modos.ts).

import * as modos from './modos';
import { abrirVentana } from './ventana';
import { montarEleccion } from './eleccion';
import { pideQuieto } from './arte-vivo';
import { propsVentanaModos, queHace, tarjetasDeModos } from '../componentes/modos-ventana';
import type { Modo } from '../componentes/modos-mundos';
import { propia } from './teclado';

/** la que está abierta (su <dialog> y cómo cerrarla): ⌥M otra vez la cierra */
let abierta: { d: HTMLDialogElement; cerrar: () => void } | null = null;

/** Si la ventana está abierta (y sigue en la página: un <dialog> que otro cerró por su cuenta ya no cuenta). */
export const estaAbierta = (): boolean => !!abierta && abierta.d.open !== false && abierta.d.isConnected !== false;

/** Los modos como los dibuja la banda y la ventana (componentes/modos-mundos.ts, `Modo`): su ícono, qué hace (sus
 *  ajustes), si es de fábrica y su tecla ⌥⇧. */
export function deLaLista(): Modo[] {
    const lista = modos.lista();
    return lista.map(m => ({ clave: m.clave, nombre: m.nombre, icono: modos.iconoDe(m),
        que: queHace(m, m.base ? lista.find(x => x.clave === m.base)?.nombre ?? m.base : ''),
        fabrica: m.de_fabrica, tecla: modos.tecla(m) }));
}

export interface OpcionesModos {
    /** «editar»: llevar a ⚙ modos */
    editar?: () => void;
    /** lo que hace elegir (de fábrica, poner ese modo); el catálogo lo cambia para no hacer nada */
    elegir?: (clave: string) => void;
    /** sin desplazar suave (de fábrica, lo que pida la persona: «reducir movimiento») */
    reducido?: boolean;
    /** de dónde salen las filas (de fábrica, web/modos.ts: los de la API que tiene el mundo puesto); el catálogo da unos
     *  de mentira */
    fuente?: () => { lista: readonly Modo[]; activo: string; solo: readonly string[] | null };
}

/** Abre la ventana de modos (o la cierra, si está abierta). Devuelve lo elegido: `modo:<clave>`, `editar`, o undefined si
 *  se cerró sin elegir. */
export async function abrir(o: OpcionesModos = {}): Promise<string | undefined> {
    if (abierta && estaAbierta()) { abierta.cerrar(); return undefined; }
    if (abierta) { abierta.cerrar(); abierta = null; }
    const reducido = o.reducido ?? pideQuieto();
    const f = o.fuente?.() ?? { lista: deLaLista(), activo: modos.puesto().clave, solo: modos.delMundo() };
    const ts = tarjetasDeModos(f.lista, f.activo, { solo: f.solo, orden: f.solo });
    let mia: { d: HTMLDialogElement; cerrar: () => void } | null = null;
    const r = await abrirVentana<string>(propsVentanaModos(ts), {
        clase: 'ventana-modos-dialogo',
        foco: '.mt-tarjeta.puesto',
        montar: (d, cerrar) => {
            abierta = mia = { d, cerrar: () => cerrar(undefined) };
            const soltar = montarEleccion(d, { reducido, elegir: t => cerrar(`modo:${t.dataset.modo ?? ''}`) });
            return () => { soltar(); if (abierta === mia) abierta = null; };
        },
    });
    if (abierta === mia) abierta = null;
    const elegir = o.elegir ?? (clave => { modos.cambiar(clave); });
    if (r?.startsWith('modo:') && r.length > 'modo:'.length) elegir(r.slice('modo:'.length));
    else if (r === 'editar') o.editar?.();
    return r === 'no' ? undefined : r;
}

/** Si una tecla es ⌥M (Alt+M fuera del Mac): por su código, que en el Mac ⌥M escribe «µ». */
export const esTecla = (e: Pick<KeyboardEvent, 'code' | 'altKey' | 'shiftKey' | 'metaKey' | 'ctrlKey'>): boolean =>
    e.code === 'KeyM' && e.altKey && !e.shiftKey && !e.metaKey && !e.ctrlKey;

/** ⌥M abre o cierra la ventana, antes que la terminal se coma la tecla. */
export function montar(o: OpcionesModos = {}): void {
    window.addEventListener('keydown', e => {
        if (!esTecla(e) || propia(e)) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) void abrir(o);
    }, true);
}
