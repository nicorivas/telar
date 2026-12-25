// La ventana de mundos en la página: la abre ⌘M (Ctrl+M fuera del Mac), un clic en el mundo de la banda y «cambiar de
// mundo» en ⌘K (navegador/app.ts). Lo que dibuja es componentes/mundos-ventana.ts; aquí, lo vivo:
//
// · las tarjetas salen de los mundos de la configuración (web/mundo.ts) y del que está puesto, a la hora de abrirla;
// · elegir una (un clic, un toque, su número o ⏎ con el foco en ella) la pone como la banda (`mundo.poner`); «volver al
//   horario» (h) suelta lo elegido a mano; «editar» (e) lleva a ⚙ mundos; ⎋ o un clic afuera la cierran sin cambiar nada;
// · los números, las flechas (son muchas: van en filas hacia abajo y la ventana se desplaza) y el foco que sigue al
//   mouse son los de toda ventana de elegir uno (web/eleccion.ts, la misma de la ventana de modos);
// · el arte se anima solo mientras está abierta y la pestaña se ve (web/arte-vivo.ts): cerrada, ningún cuadro más. Con
//   «reducir movimiento», quieto;
// · los artes de la raíz (`<raiz>/.telar/arte/*.txt`, `GET /arte`) se leen cada vez que se abre, sin esperarlos: si llegan
//   después, las tarjetas los toman al tiro.
//
// ⌘M otra vez, con ella abierta, la cierra (como ⌘K). En Chrome de macOS ⌘M es «minimizar» del menú Ventana, pero Chrome
// le pasa a la página primero las teclas con ⌘ que no son suyas, y la minimiza solo si la página no la toma
// (content/app_shim_remote_cocoa/render_widget_host_view_cocoa.mm, `performKeyEquivalent:`): por eso aquí se toma con
// `preventDefault`, y en cualquier otra pestaña ⌘M sigue minimizando.

import * as cli from '../cli';
import * as mundo from './mundo';
import { abrirVentana } from './ventana';
import { montarEleccion } from './eleccion';
import { animar, pideQuieto, type Vivo } from './arte-vivo';
import { propsVentanaMundos, tarjetasDeMundos } from '../componentes/mundos-ventana';
import type { Mundo, MundoPuesto } from '../componentes/modos-mundos';
import { alRegistrar, registrarDeArchivos } from '../componentes/arte';
import '../componentes/arte/index';
import { propia } from './teclado';

/** la que está abierta (su <dialog> y cómo cerrarla): ⌘M otra vez la cierra */
let abierta: { d: HTMLDialogElement; cerrar: () => void } | null = null;

/** Si la ventana está abierta (y sigue en la página: un <dialog> que otro cerró por su cuenta ya no cuenta). */
export const estaAbierta = (): boolean => !!abierta && abierta.d.open !== false && abierta.d.isConnected !== false;
/** El arte vivo de la que está abierta (para las pruebas y el catálogo: cómo va cada uno). */
export const vivoAbierto = (): Vivo | undefined => vivoActual;
let vivoActual: Vivo | undefined;

/** Lo que dicen los artes de la raíz la última vez que se leyeron (por nombre: el error, si no se leyó). */
let erroresArte: Record<string, string> = {};
export const errores = (): Record<string, string> => erroresArte;

/** Leer los artes de la raíz y registrarlos (los que ya no están, se olvidan). Devuelve el error, o "". */
export async function leerArtes(): Promise<string> {
    const r = await cli.artesDeLaRaiz();
    if (!r.datos) return r.error ?? 'no se pudo';
    const { errores } = registrarDeArchivos(r.datos.artes ?? []);
    erroresArte = { ...(r.datos.errores ?? {}), ...errores };
    return '';
}

// las cuentas de la elección (las flechas, los números), donde las buscan las pruebas de siempre
export { vecina, numero, ESPERA_CIFRA } from './eleccion';

export interface OpcionesMundos {
    /** «editar»: llevar a ⚙ mundos */
    editar?: () => void;
    /** lo que hace elegir (de fábrica, poner ese mundo o volver al horario); el catálogo lo cambia para no hacer nada */
    elegir?: (r: { mundo?: string; horario?: boolean }) => void;
    /** sin animar (de fábrica, lo que pida la persona: «reducir movimiento») */
    reducido?: boolean;
    /** de dónde salen las tarjetas (de fábrica, web/mundo.ts: los de la configuración y el puesto); el catálogo da unos de
     *  mentira */
    fuente?: () => { puesto: MundoPuesto; mundos: readonly Mundo[]; fuera: string; ahora?: Date };
}

/** Abre la ventana de mundos (o la cierra, si está abierta). Devuelve lo elegido: `mundo:<clave>` ("" ambos),
 *  `horario`, `editar`, o undefined si se cerró sin elegir. */
export async function abrir(o: OpcionesMundos = {}): Promise<string | undefined> {
    if (abierta && estaAbierta()) { abierta.cerrar(); return undefined; }
    if (abierta) { abierta.cerrar(); abierta = null; }
    const reducido = o.reducido ?? pideQuieto();
    void leerArtes();
    const datos = () => {
        const f = o.fuente?.() ?? { puesto: mundo.puesto(), mundos: mundo.declarados(), fuera: mundo.deFuera() };
        return { p: f.puesto, ts: tarjetasDeMundos(f.puesto, f.mundos, f.ahora ?? new Date(), f.fuera) };
    };
    const { p, ts } = datos();
    let vivo: Vivo | undefined;
    let mia: { d: HTMLDialogElement; cerrar: () => void } | null = null;
    const r = await abrirVentana<string>(propsVentanaMundos(ts, { aMano: p.por === 'a-mano' }), {
        clase: 'ventana-mundos-dialogo',
        foco: '.mt-tarjeta.puesto',
        montar: (d, cerrar) => {
            abierta = mia = { d, cerrar: () => cerrar(undefined) };
            const tarjetas = () => [...d.querySelectorAll<HTMLElement>('.mt-tarjeta')];
            const soltarEleccion = montarEleccion(d, { reducido, elegir: t => cerrar(`mundo:${t.dataset.mundo ?? ''}`) });
            vivo = vivoActual = animar(d, { reducido });
            // un arte de la raíz que llega con la ventana abierta: cada tarjeta toma el que le toca ahora
            const soltar = alRegistrar(() => {
                const nuevas = datos().ts;
                for (const t of tarjetas()) {
                    const m = nuevas.find(x => x.clave === (t.dataset.mundo ?? ''));
                    const el = t.querySelector<HTMLElement>('[data-arte]');
                    if (m && el && el.dataset.arte !== m.arte) el.dataset.arte = m.arte;
                }
                vivo?.releer();
            });
            return () => { soltarEleccion(); soltar(); vivo?.parar(); if (vivoActual === vivo) vivoActual = undefined; vivo = undefined; if (abierta === mia) abierta = null; };
        },
    });
    if (abierta === mia) abierta = null;
    const elegir = o.elegir ?? (x => { if (x.horario) mundo.volverAlHorario(); else if (x.mundo !== undefined) mundo.poner(x.mundo); });
    if (r?.startsWith('mundo:')) elegir({ mundo: r.slice('mundo:'.length) });
    else if (r === 'horario') elegir({ horario: true });
    else if (r === 'editar') o.editar?.();
    return r === 'no' ? undefined : r;
}

/** ⌘M (Ctrl+M fuera del Mac) abre o cierra la ventana, antes que la terminal se coma la tecla. */
export function montar(o: OpcionesMundos = {}): void {
    window.addEventListener('keydown', e => {
        const mac = /Mac|iPhone|iPad/.test(navigator.platform);
        if (e.code !== 'KeyM' || e.altKey || e.shiftKey || !(mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) || propia(e)) return;
        if (!mundo.declarados().length) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) void abrir(o);
    }, true);
}
