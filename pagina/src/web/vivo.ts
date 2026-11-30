// Lo vivo: anima las piezas que hay dentro de un elemento, con el latido de la página (web/latido.ts). Es lo común al
// arte de los mundos (web/arte-vivo.ts, `[data-arte]`) y a las animaciones (web/animaciones.ts, `[data-animacion]`):
// cada uno dice cómo se arma su pieza y cómo se dibuja; esto lleva el reloj, lo que se ve, el mouse y cuándo dibujar.
//
// · Un solo requestAnimationFrame para toda la página (el latido), y solo mientras haga falta: con la pestaña escondida,
//   con nada a la vista o con todo quieto, ninguno. `parar` lo suelta del todo.
// · Cada pieza lleva su reloj, que corre a su ritmo (`ritmo`: 1, o más con el mouse encima) y llega a él de a poco: sin
//   saltos.
// · Solo anima lo que se ve: un IntersectionObserver dice qué piezas están a la vista (dentro de la ventana y de lo que
//   se desplaza), y las demás ni avanzan ni se dibujan.
// · El DOM se toca solo cuando cambia el cuadro (la `clave` de la pieza), no a 60 por segundo.
// · Con «reducir movimiento» (o `reducido`), ningún cuadro pedido: cada pieza se dibuja una vez, quieta.

import * as latido from './latido';

/** Una pieza viva: su elemento, su reloj y cómo se dibuja. */
export interface Pieza {
    el: HTMLElement;
    /** los segundos de su reloj */
    reloj: number;
    /** a qué ritmo corre ahora (va llegando a `ritmo()`) */
    vel: number;
    /** si tiene el mouse o el foco encima */
    hover: boolean;
    /** si está a la vista (sin IntersectionObserver, siempre) */
    visible: boolean;
    /** el ritmo al que quiere ir su reloj: 1, o más con el mouse encima */
    ritmo(): number;
    /** la clave del cuadro que toca ahora: si es la misma de antes, no se dibuja */
    clave(): string;
    /** dibujar el cuadro que toca */
    dibujar(): void;
    /** lo que avanza con el reloj de la pared, aparte del suyo (la pasada de un efecto) */
    paso?(dt: number): void;
    /** si ya no se mueve (terminó, o tiene su instante fijo): no pide cuadros */
    quieta?(): boolean;
    /** el mouse o el foco entró (o salió): si hay que dibujar al tiro */
    alHover?(si: boolean): boolean;
    /** se fue (su elemento ya no está, o se paró todo) */
    soltar?(): void;
}

export interface Vivo<E> {
    /** deja de animar y suelta todo lo que escuchaba */
    parar(): void;
    /** si hay un cuadro pedido al navegador por estas piezas ahora */
    corriendo(): boolean;
    /** vuelve a buscar las piezas adentro (si se repintó lo de adentro) */
    releer(): void;
    /** cómo va cada una (para las pruebas) */
    estado(): E[];
}

export interface OpcionesVivo<P extends Pieza, E> {
    /** los elementos que se animan, adentro de la raíz */
    buscar(): HTMLElement[];
    /** la pieza de un elemento: la de antes si sigue sirviendo, una nueva, o ninguna (no se anima) */
    crear(el: HTMLElement, previa: P | undefined): P | undefined;
    /** cómo se ve una pieza desde afuera (`estado`) */
    describir(p: P): E;
    /** «reducir movimiento»: cada una quieta, ningún cuadro pedido */
    reducido: boolean;
    /** dónde se mira el mouse y el foco: la caja que contiene a la pieza (sin esto, nada se acelera) */
    caja?: string;
    /** un registro que cambia (llega un arte nuevo): se vuelve a buscar al tiro */
    alCambiar?: (f: () => void) => () => void;
}

/** Si la persona pidió menos movimiento. */
export const pideQuieto = (): boolean => {
    try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

/** cuánto tarda una pieza en llegar a su ritmo (y en volver): segundos para recorrer casi todo el camino */
const LLEGAR = .35;

export function vivo<P extends Pieza, E>(raiz: HTMLElement, o: OpcionesVivo<P, E>): Vivo<E> {
    const { reducido } = o;
    let piezas: P[] = [];
    let ultimas = new WeakMap<P, string>();
    let parado = false;
    // qué se ve: sin IntersectionObserver (las pruebas, un navegador viejo), todo
    const IO = (globalThis as { IntersectionObserver?: typeof IntersectionObserver }).IntersectionObserver;
    const vista = IO ? new IO(entradas => {
        let alguna = false;
        for (const en of entradas) for (const p of piezas) if (p.el === en.target) {
            p.visible = en.isIntersecting;
            if (p.visible) { alguna = true; dibujar(p, true); }
        }
        if (alguna) latido.pedir();
    }) : undefined;

    const dibujar = (p: P, siempre = false) => {
        const k = p.clave();
        if (!siempre && k === ultimas.get(p)) return;
        ultimas.set(p, k);
        p.dibujar();
    };
    const leer = () => {
        const previas = new Map(piezas.map(p => [p.el, p]));
        const nuevas: P[] = [];
        for (const el of o.buscar()) {
            const ya = previas.get(el);
            const p = o.crear(el, ya);
            if (!p) continue;
            if (p !== ya) {
                p.hover = ya?.hover ?? false;
                p.visible = ya ? ya.visible : !vista;
                if (!ya) vista?.observe(el);
                else ya.soltar?.();
            }
            nuevas.push(p);
        }
        for (const [el, p] of previas) if (!nuevas.some(n => n.el === el)) { vista?.unobserve(el); p.soltar?.(); }
        piezas = nuevas;
        ultimas = new WeakMap();
        for (const p of piezas) dibujar(p, true);
    };
    const moviendo = (p: P) => p.visible && !p.quieta?.();
    const activo = () => {
        if (parado || reducido) return false;
        if (!raiz.isConnected && raiz.isConnected !== undefined) { queueMicrotask(parar); return false; }
        return piezas.some(moviendo);
    };
    const paso = (dt: number) => {
        const k = 1 - Math.exp(-dt * 3 / LLEGAR);
        for (const p of piezas) {
            if (!moviendo(p)) continue;
            p.vel += (p.ritmo() - p.vel) * k;
            p.reloj += dt * p.vel;
            p.paso?.(dt);
            dibujar(p);
        }
    };
    const soltarLatido = reducido ? () => undefined : latido.suscribir({ activo, paso });

    // el mouse o el foco: las piezas que están dentro de esa caja
    const marcar = (blanco: EventTarget | null, si: boolean) => {
        const c = (blanco as HTMLElement | null)?.closest?.(o.caja!);
        if (!c) return;
        for (const p of piezas) if (c.contains(p.el)) {
            if (p.hover === si) continue;
            p.hover = si;
            if (p.alHover?.(si)) dibujar(p, true);
        }
        latido.pedir();
    };
    const entra = (ev: Event) => marcar(ev.target, true);
    const sale = (ev: Event) => {
        const hacia = (ev as FocusEvent | PointerEvent).relatedTarget as HTMLElement | null;
        const c = (ev.target as HTMLElement | null)?.closest?.(o.caja!);
        if (c && hacia && c.contains(hacia)) return;
        // el foco y el mouse son dos: con el foco todavía adentro, sigue encendido
        if (ev.type === 'pointerout' && c && c.contains(document.activeElement)) return;
        if (ev.type === 'focusout' && c?.matches?.(':hover')) return;
        marcar(ev.target, false);
    };
    const parar = () => {
        if (parado) return;
        parado = true;
        soltarLatido();
        if (o.caja) {
            raiz.removeEventListener('pointerover', entra);
            raiz.removeEventListener('pointerout', sale);
            raiz.removeEventListener('focusin', entra);
            raiz.removeEventListener('focusout', sale);
        }
        vista?.disconnect();
        soltarRegistro();
        for (const p of piezas) p.soltar?.();
    };

    if (o.caja) {
        raiz.addEventListener('pointerover', entra);
        raiz.addEventListener('pointerout', sale);
        raiz.addEventListener('focusin', entra);
        raiz.addEventListener('focusout', sale);
    }
    const soltarRegistro = o.alCambiar?.(() => { if (!parado) { leer(); latido.pedir(); } }) ?? (() => undefined);
    leer();
    latido.pedir();
    return {
        parar,
        corriendo: () => !parado && latido.corriendo() && activo(),
        releer: () => { if (!parado) { leer(); latido.pedir(); } },
        estado: () => piezas.map(o.describir),
    };
}
