// El modal de una terminal que no hay (componentes/estado-terminal.ts), puesto sobre la terminal de un hilo (web/terminal.ts):
// el hilo no existe, su terminal no se pudo abrir, o su máquina no responde. Como el del hilo dormido (web/dormido.ts): el
// área de la terminal se cubre con su animación de fondo y, encima, la ventana con lo que pasa, el porqué y lo que se puede
// hacer. ⏎ hace lo primero (retomar, reintentar, despertar al volver) y ⎋ sale: al hilo que sigue en la lista, o cierra la
// vista. Lo que hace cada botón lo dice quien lo pone (`AccionesFalla`); `ensayo` lo muestra en la página con acciones de
// mentira, sin tocar ningún hilo.

import '../componentes/animaciones/index';
import { ANIMACION_FALLA, modalFalla, semillaDe, ventanaFalla, type CasoFalla, type PropsFalla } from '../componentes/estado-terminal';
import { animacion } from './animaciones';

/** Lo que hace cada botón. Los que no se dan no se ofrecen (salvo salir, que siempre está). */
export interface AccionesFalla {
    salir(): void;
    retomar?(): void;
    reintentar?(): void;
    despertar?(): Promise<void> | void;
    escribirle?(): void;
}

export interface OpcionesFalla {
    /** poner la animación de fondo; de fábrica, el motor (web/animaciones.ts) */
    animar?(el: HTMLElement, clave: string, semilla: number, parametros: Record<string, string>): { parar(): void };
    /** si el teléfono: el foco no se pone solo (no hay teclas que atender) */
    angosto?(): boolean;
}

export interface ModalFalla {
    /** dibujar otra vez la ventana (no el fondo: la animación sigue), con otros datos */
    repintar(p: PropsFalla): void;
    /** el foco en su botón primero (al volver a verse la terminal) */
    enfocar(): void;
    quitar(): void;
}

/** Poner el modal de una falla en `caja` (la de la terminal). Lo que no se ofrece en `p` (retomar, reintentar) tampoco se
 *  atiende aunque llegue su acción. */
export function ponerFalla(caja: HTMLElement, p: PropsFalla, a: AccionesFalla, o: OpcionesFalla = {}): ModalFalla {
    const animar = o.animar ?? ((el, clave, semilla, parametros) => animacion(el, clave, { semilla, ...parametros }));
    const tmp = document.createElement('div');
    tmp.innerHTML = modalFalla(p);
    const capa = tmp.firstElementChild as HTMLElement;
    caja.appendChild(capa);
    let actual = p;
    const fondoEl = capa.querySelector<HTMLElement>('.estado-fondo');
    const parametros: Record<string, string> = fondoEl?.dataset.tinta ? { tinta: fondoEl.dataset.tinta } : {};
    const fondo = fondoEl ? animar(fondoEl, fondoEl.dataset.animacion || ANIMACION_FALLA, semillaDe(p.hilo), parametros) : undefined;
    let quitado = false;

    const hacer = (accion: string) => {
        if (quitado) return;
        if (accion === 'salir') a.salir();
        else if (accion === 'retomar' && actual.retomar) a.retomar?.();
        else if (accion === 'reintentar' && actual.reintentar) a.reintentar?.();
        else if (accion === 'despertar' && actual.caso === 'fuera' && !actual.enCola) void a.despertar?.();
        else if (accion === 'escribirle' && actual.escribirle) a.escribirle?.();
    };
    const primero = () => capa.querySelector<HTMLButtonElement>('.ventana-pie button[data-accion]:not([disabled])');
    capa.addEventListener('click', e => {
        const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-accion]');
        if (b && !b.disabled) hacer(b.dataset.accion ?? '');
    });
    // sus teclas: ⏎ lo primero (el botón que la tiene; con el foco en otro botón, ese), ⎋ salir. Nada llega a la terminal de
    // abajo ni a los atajos de la página
    capa.addEventListener('keydown', e => {
        if (e.isComposing || e.altKey || e.metaKey || e.ctrlKey) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hacer('salir'); return; }
        if (e.key === 'Enter') {
            e.preventDefault(); e.stopPropagation();
            const enfocado = (e.target as HTMLElement).closest?.<HTMLButtonElement>('button[data-accion]');
            const b = enfocado ?? capa.querySelector<HTMLButtonElement>('.ventana-pie button[aria-keyshortcuts="Enter"]') ?? primero();
            if (b && !b.disabled) hacer(b.dataset.accion ?? '');
        }
    });
    const m: ModalFalla = {
        repintar: q => {
            actual = q;
            const lugar = capa.querySelector<HTMLElement>('.estado-lugar');
            const foco = capa.contains(document.activeElement);
            if (lugar) lugar.innerHTML = ventanaFalla(q);
            capa.className = `estado-capa estado-falla caso-${q.caso}`;
            if (foco) m.enfocar();
        },
        enfocar: () => {
            // escondida (otra vista, otro hilo) no se le roba el foco a nadie
            if (o.angosto?.() || caja.offsetParent === null) return;
            (capa.querySelector<HTMLButtonElement>('.ventana-pie button[aria-keyshortcuts="Enter"]') ?? primero())?.focus();
        },
        quitar: () => { if (quitado) return; quitado = true; fondo?.parar(); capa.remove(); },
    };
    m.enfocar();
    return m;
}

/** Los casos del ensayo: lo que diría la terminal. */
export const CASOS: Record<string, Omit<PropsFalla, 'hilo'>> = {
    'no-existe': { caso: 'no-existe', siguiente: 'Faro' },
    archivado: { caso: 'no-existe', porque: 'está en el archivo: se cerró guardando su conversación', retomar: true, siguiente: 'Faro' },
    'no-abre': { caso: 'no-abre', porque: 'su ventana de tmux no responde', reintentar: true, siguiente: 'Faro' },
    'no-abre-solo': { caso: 'no-abre', porque: 'su ventana de tmux no responde', reintentar: true },
    fuera: { caso: 'fuera', porque: 'servidor, fuera de línea desde las 14:05', reintentar: true, escribirle: true, siguiente: 'Faro' },
    'fuera-en-cola': { caso: 'fuera', porque: 'servidor, fuera de línea desde las 14:05 · despertarlo, en cola', enCola: true,
        reintentar: true, escribirle: true, siguiente: 'Faro' },
};

let ensayado: ModalFalla | undefined;

/** Un ensayo, sin tocar ningún hilo (`window.telar.ensayoFalla('no-existe')` en la consola): la terminal que se ve muestra
 *  el modal del caso (`no-existe`, `archivado`, `no-abre`, `no-abre-solo`, `fuera`, `fuera-en-cola`) con un nombre
 *  inventado (o `nombre`, uno largo para ver cómo se corta), y sus botones solo lo quitan. `quitar` lo deshace. */
export function ensayo(caso = 'no-existe', nombre = 'Un hilo que no está'): string {
    ensayado?.quitar(); ensayado = undefined;
    if (caso === 'quitar') return 'quitado';
    const caja = [...document.querySelectorAll<HTMLElement>('.v-terminal .caja')].find(x => x.offsetParent !== null);
    if (!caja) return 'no hay una terminal a la vista';
    const elegido = (CASOS[caso] ? caso : 'no-existe') as keyof typeof CASOS;
    const quitar = () => { ensayado?.quitar(); ensayado = undefined; };
    ensayado = ponerFalla(caja, { hilo: nombre, ...CASOS[elegido] }, { salir: quitar, retomar: quitar, reintentar: quitar, despertar: quitar, escribirle: quitar },
        { angosto: () => document.body.classList.contains('angosto') });
    return elegido;
}

export type { CasoFalla };
