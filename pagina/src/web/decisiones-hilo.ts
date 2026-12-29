// La hoja «decisiones» de la barra de la derecha (web/lado.ts): la misma lista de la pestaña «decisiones» del dashboard,
// filtrada a las que planteó el hilo que se ve (las del hilo de un agente residente, en el hilo de siempre de ese agente).
// El mismo componente (componentes/decisiones.ts, `abiertas`: una línea por decisión, `filaDecision`), las mismas líneas
// (las de Táctica, vistas/dashboard/tactica.ts, `repartir`) y las mismas acciones: un clic abre la misma ventana de
// «Contestar» que en el dashboard, «ya no aplica» la retira, ver abre su tarea. Así las dos vistas no se separan.
//
//   ┌ [◎ ficha] [⚖ decisiones 2] [✎ notas] ┐
//   │ ABIERTAS · 2                         │
//   │ ● ¿Con qué cifras sale…  vence mañana │
//   │ ○ ¿Reservo la sala…      hace 3 h     │
//
// De dónde sale: si la hoja está y su cuenta, de la bandeja del hilo (`bandeja.por` y `bandeja.decisiones`, en la lista de
// hilos y en la foto de cada máquina), sin pedir nada. Las líneas, de lo que el dashboard ya leyó de lo que espera
// (`GET /esperas`, que Táctica relee sola mientras la página se ve), filtrado por quién la planteó (el campo `de`). Si
// todavía no lo leyó, la hoja lo pide una vez al abrirse; no suma ningún sondeo.

import { abiertas } from '../componentes/decisiones';
import type { Decision } from '../componentes/tactica';
import type { DeBandeja } from '../vistas/hilos-bandeja';

/** Lo que el dashboard ofrece de lo que espera (vistas/dashboard/panel.ts): lo pone quien arma la página. */
export interface Fuente {
    /** las líneas de la pestaña «decisiones»; undefined hasta leer lo que espera */
    decisiones(): readonly Decision[] | undefined;
    /** leer lo que espera (una lectura a la vez) */
    leer(): Promise<void>;
    /** un clic en una línea: lo mismo que en la pestaña */
    accion(accion: string, valor: string): void;
    /** avisar cuando lo que espera cambia */
    alCambiar(f: () => void): void;
}
let fuente: Fuente | undefined;
let repintar: () => void = () => undefined;

/** El hilo que se ve: su clave en la página, su nombre y su agente (las de un agente residente las plantea el agente). */
let hilo: { que: string; nombre: string; agente: string } | undefined;
/** su bandeja, como la dice la lista de hilos (o la foto de su máquina) */
let bandeja: DeBandeja | undefined;
/** si ya se pidió leer lo que espera (una vez) */
let pedido = false;

/** Lo que dibuja y contesta, y quién redibuja la hoja (web/lado.ts). */
export function usar(f: Fuente, alCambiar: () => void): void {
    fuente = f;
    repintar = alCambiar;
    f.alCambiar(() => { if (hilo) repintar(); });
}

/** Quién la plantea, como lo dice la línea (`Decision.de`: «Faro», «oficina», «Un%20hilo@servidor»): el nombre, sin máquina. */
const quien = (de: string): string => {
    const sin = de.replace(/@[\w-]+$/, '');
    try { return decodeURIComponent(sin); } catch { return sin; }
};

/** Si la planteó este hilo (o su agente). */
export const esSuya = (d: Pick<Decision, 'de'>, h: { nombre: string; agente: string }): boolean => {
    const q = quien(d.de ?? '');
    return !!q && (q === h.nombre || (!!h.agente && q === h.agente));
};

/** El hilo que se ve cambió, o su bandeja. Devuelve si cambió lo que la hoja dice (si está, cuántas). */
export function poner(que: string, nombre: string, agente: string, b: DeBandeja | undefined): boolean {
    const antes = JSON.stringify([hilo?.que, hay(), cuantas()]);
    hilo = que ? { que, nombre, agente } : undefined;
    bandeja = b;
    return antes !== JSON.stringify([hilo?.que, hay(), cuantas()]);
}

/** Si el hilo planteó alguna que sigue abierta: la hoja está. Lo dice su bandeja. */
export function hay(): boolean { return !!hilo && !!bandeja?.por.includes('decision'); }

/** Las suyas, de las líneas de la pestaña; undefined si el dashboard todavía no leyó lo que espera. */
function suyas(): Decision[] | undefined {
    const todas = fuente?.decisiones(), h = hilo;
    return todas && h ? todas.filter(d => esSuya(d, h)) : undefined;
}

/** Cuántas, para su pestaña: las de la lista, si ya está; si no, las que dice la bandeja (undefined, un telar de antes). */
export function cuantas(): number | undefined {
    if (!hay()) return 0;
    return suyas()?.length ?? bandeja?.decisiones?.length;
}

/** Al mostrarse la hoja: si el dashboard no ha leído lo que espera, pedirlo una vez. */
export function alMostrar(): void {
    if (!fuente || pedido || fuente.decisiones()) return;
    pedido = true;
    void fuente.leer().finally(() => repintar());
}

/** La hoja, en HTML: el bloque de las abiertas de la pestaña «decisiones», con las suyas. */
export function html(): string {
    const l = suyas();
    if (!l) return '<div class="tactica dec"><div class="vacio">leyendo lo que te espera…</div></div>';
    return `<div class="tactica dec">${abiertas(l, { vacia: 'nada por decidir de este hilo' })}</div>`;
}

/** Un clic en la hoja: las acciones de sus líneas (`tactica-…`), al dashboard. true si era suyo. */
export function atender(ev: Event): boolean {
    if (ev.type !== 'click' || !fuente) return false;
    const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-accion^="tactica-"]');
    if (!el) return false;
    ev.stopPropagation();
    fuente.accion(el.dataset.accion ?? '', el.dataset.valor ?? el.dataset.id ?? '');
    return true;
}
