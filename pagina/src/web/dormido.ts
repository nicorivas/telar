// El modal de un hilo dormido, puesto sobre su terminal (web/terminal.ts): mientras telar dice que el hilo duerme, el área
// de la terminal se cubre con la animación de fondo y, encima, la ventana que dice desde cuándo y por qué, y «despertar»
// (el HTML, componentes/dormido.ts). Abrirlo no lo despierta: el modal sale con el foco en su botón, y despierta solo con
// su ⏎ o su botón. Despertar es `POST /despertar` sin texto, lo mismo que hace el ⏎ en su ventana de tmux (`telar hilo
// despertar --aqui`, telar.dormir.despertar), pero por la API: no depende de lo que corre en su panel, y si falla telar
// dice por qué. El agente despierta sin primer mensaje y espera a que le escriban en su terminal. Al despertar, el modal
// y la animación se van y queda la terminal con el agente; si falla, el modal lo dice y se queda.
//
// La ventana de tmux del hilo sigue diciendo lo de siempre (telar.dormir.programa): es lo que ve quien lo mira fuera de la
// página. Aquí queda debajo del modal, tapada por su fondo, y no recibe teclas: el foco va al botón del modal.
//
// Lo que necesita de afuera (la lista de hilos, la API, el motor de animaciones) entra por `FuenteDormido`: la prueba
// (pruebas/dormidos.mjs) lo arma de mentira, y `ensayo` lo muestra en la página sin dormir a nadie.

import '../componentes/animaciones/index';
import { ANIMACION_DORMIDO, modalDormido, semillaDe, ventanaDormido, type PropsDormido } from '../componentes/dormido';
import { animacion } from './animaciones';

/** Lo que dice telar de uno que duerme (`dormido` de `telar hilos --json`). */
export type DatosDormido = Pick<PropsDormido, 'desde' | 'porque' | 'cede'>;

export interface FuenteDormido {
    /** lo que se sabe ahora del hilo: sus datos si duerme, null si no */
    leer(): DatosDormido | null;
    /** avisar cuando la lista pudo cambiar; devuelve con qué dejar de hacerlo */
    alCambiar(f: () => void): () => void;
    /** despertarlo (sin primer mensaje): lo que dijo telar, o el error */
    despertar(): Promise<{ hecho?: string; error?: string }>;
    /** poner la animación de fondo; de fábrica, el motor (web/animaciones.ts), que respeta «reducir movimiento» y no
     *  dibuja lo que no se ve */
    animar?(el: HTMLElement, clave: string, semilla: number): { parar(): void };
    /** se mostró o se fue el modal (la terminal esconde su caja de abajo mientras está) */
    alVerse?(visible: boolean): void;
    /** despertó: volver a la terminal (el foco, releer la lista) */
    despierto?(): void;
    /** si el teléfono: el foco no se pone solo (no hay teclas que atender) */
    angosto?(): boolean;
    /** cuánto se ignora a la fuente después de despertar (ms); de fábrica, GRACIA. La foto de otra máquina llega más
     *  tarde que la lista de aquí */
    gracia?: number;
    ahora?(): number;
}

/** Cuánto se ignora a la lista después de despertar (ms): la que llega hasta entonces puede ser de antes. Se deja de
 *  ignorar antes si dice que ya no duerme. */
export const GRACIA = 20_000;

export interface ModalDormido {
    /** si está a la vista */
    visible(): boolean;
    /** el foco en su botón (al volver a verse la terminal) */
    enfocar(): void;
    /** lo que hace ⏎ o el botón */
    despertar(): Promise<void>;
    /** volver a leer la fuente (lo llama `alCambiar`) */
    actualizar(): void;
    cerrar(): void;
}

const vivos = new Set<{ caja: HTMLElement; m: ModalDormido; ensayo: (d: DatosDormido | null, f?: FuenteDormido['despertar'], nombre?: string) => void }>();

/** Poner el modal en `caja` (la de la terminal) cuando el hilo `hilo` duerme, y sacarlo cuando no. */
export function montarDormido(caja: HTMLElement, hilo: string, f: FuenteDormido): ModalDormido {
    const ahora = f.ahora ?? (() => Date.now());
    const animar = f.animar ?? ((el, clave, semilla) => animacion(el, clave, { semilla }));
    let capa: HTMLElement | undefined, fondo: { parar(): void } | undefined;
    let datos: DatosDormido | null = null, firma = '';
    let despertando = false, error = '', hasta = 0;
    // un ensayo (`ensayo` abajo): datos y un despertar de mentira, que mandan sobre la fuente
    let deEnsayo: DatosDormido | null | undefined, despertarEnsayo: FuenteDormido['despertar'] | undefined;
    // el nombre que dice el modal: el del hilo, o el de un ensayo (uno largo, para ver cómo se corta)
    let nombre = hilo;

    /** lo que recibe el foco: su botón, o la capa misma si no hay uno listo (el que se está yendo, el botón que gira) */
    const destino = () => capa?.querySelector<HTMLButtonElement>('button[data-accion="despertar"]:not([disabled])') ?? capa;
    const props = (): PropsDormido => ({ hilo: nombre, ...datos, despertando, error });
    /** volver a dibujar la ventana (no el fondo: la animación sigue), con el foco donde estaba */
    const repintar = () => {
        const lugar = capa?.querySelector<HTMLElement>('.estado-lugar');
        if (!lugar) return;
        const foco = !!capa && capa.contains(document.activeElement);
        lugar.innerHTML = ventanaDormido(props());
        if (foco) destino()?.focus();
    };
    const enfocar = () => {
        // escondida (otra vista, otro hilo) no se le roba el foco a nadie; en el teléfono no hay teclas que atender
        if (f.angosto?.() || caja.offsetParent === null) return;
        destino()?.focus();
    };
    const mostrar = () => {
        capa = document.createElement('div');
        capa.innerHTML = modalDormido(props());
        capa = capa.firstElementChild as HTMLElement;
        // la capa recibe el foco cuando no hay botón listo: el ⏎ no se escapa a la terminal de abajo
        capa.tabIndex = -1;
        caja.appendChild(capa);
        const el = capa.querySelector<HTMLElement>('.estado-fondo');
        if (el) fondo = animar(el, el.dataset.animacion || ANIMACION_DORMIDO, semillaDe(hilo));
        capa.addEventListener('click', e => {
            const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-accion="despertar"]');
            if (b && !b.disabled) void m.despertar();
        });
        // su tecla: ⏎ despierta, y no llega a la terminal de abajo ni a los atajos de la página
        capa.addEventListener('keydown', e => {
            if (e.isComposing || e.altKey || e.metaKey || e.ctrlKey || e.key !== 'Enter') return;
            e.preventDefault(); e.stopPropagation();
            void m.despertar();
        });
        f.alVerse?.(true);
        enfocar();
    };
    const quitar = () => {
        fondo?.parar(); fondo = undefined;
        capa?.remove(); capa = undefined;
        firma = ''; error = ''; despertando = false;
        f.alVerse?.(false);
    };

    const m: ModalDormido = {
        visible: () => !!capa,
        enfocar,
        actualizar: () => {
            let d = deEnsayo !== undefined ? deEnsayo : f.leer();
            // recién despertado, la fuente que todavía dice que duerme es de antes; la que dice que no, ya se sabe
            if (deEnsayo === undefined && hasta) {
                if (!d || ahora() >= hasta) hasta = 0;
                else d = null;
            }
            if (!d) { if (capa && !despertando) quitar(); return; }
            datos = d;
            const nueva = JSON.stringify(d);
            if (!capa) { firma = nueva; mostrar(); return; }
            if (nueva !== firma) { firma = nueva; repintar(); }
        },
        despertar: async () => {
            if (!capa || despertando || datos?.cede) return;
            despertando = true; error = '';
            repintar();
            const r = await (despertarEnsayo ?? f.despertar)().catch((e: Error) => ({ error: e.message, hecho: undefined }));
            despertando = false;
            if (r.error) { error = r.error; repintar(); enfocar(); return; }
            // despertó (o ya no dormía): la lista que llegue en un rato puede ser de antes, y se ignora
            hasta = ahora() + (f.gracia ?? GRACIA);
            deEnsayo = despertarEnsayo = undefined; nombre = hilo;
            quitar();
            f.despierto?.();
        },
        cerrar: () => { soltar(); quitar(); vivos.delete(registro); },
    };
    const registro = { caja, m, ensayo: (d: DatosDormido | null, fd?: FuenteDormido['despertar'], otro?: string) => {
        deEnsayo = d ?? undefined; despertarEnsayo = fd; hasta = 0; nombre = (d && otro) || hilo;
        if (capa) quitar();
        m.actualizar();
    } };
    vivos.add(registro);
    const soltar = f.alCambiar(() => m.actualizar());
    m.actualizar();
    return m;
}

/** Los casos del ensayo: lo que diría telar de uno dormido. */
export const CASOS: Record<string, DatosDormido> = {
    'sin-actividad': { desde: '2026-12-02T10:39:00', porque: 'llevaba 30 min sin actividad' },
    pedido: { desde: '2026-12-02T10:39:00', porque: 'lo pidieron' },
    yendose: { desde: '2026-12-02T10:39:00', cede: 'servidor' },
    falla: { desde: '2026-12-02T10:39:00', porque: 'llevaba 30 min sin actividad' },
};

/** Un ensayo, sin dormir a nadie (`window.telar.ensayoDormido('sin-actividad')` en la consola): la terminal que se ve
 *  muestra el modal con datos de mentira (`sin-actividad`, `pedido`, `yendose`, `falla`), y despertar no llama a telar:
 *  espera un segundo y sale bien (o, con `falla`, dice que no se pudo). Con `nombre`, el modal dice ese en vez del del
 *  hilo (uno largo, para ver cómo se corta). `quitar` lo deshace. */
export function ensayo(caso = 'sin-actividad', nombre?: string): string {
    const v = [...vivos].find(x => x.caja.offsetParent !== null);
    if (!v) return 'no hay una terminal a la vista';
    if (caso === 'quitar') { v.ensayo(null); return 'quitado'; }
    const d = CASOS[caso] ?? CASOS['sin-actividad'];
    v.ensayo(d, async () => {
        await new Promise(r => setTimeout(r, 1000));
        return caso === 'falla' ? { error: 'el agente no arrancó (ensayo)' } : { hecho: 'despertó (ensayo)' };
    }, nombre);
    return CASOS[caso] ? caso : 'sin-actividad';
}
