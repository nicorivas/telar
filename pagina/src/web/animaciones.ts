// Las animaciones vivas: el motor (componentes/animacion.ts) puesto en la página. Dos formas de usarlo:
//
//   const a = animacion(el, 'dormido', { semilla: 7 });     // en el código
//   a.poner({ velocidad: 2 });                                // otros parámetros, sin cortar el movimiento
//   a.parar();                                                // y ni un cuadro más
//
//   <div data-animacion="dormido" data-semilla="7"></div>    // en el HTML: lo que usan las vistas
//   const vivas = animarTodas(contenedor);                    // al montarlo (y vivas.releer() si se repinta)
//
// Cada `data-<parámetro>` es un parámetro de la animación (`data-semilla`, `data-velocidad`, `data-tinta`…). Además:
// `data-t` fija el instante (no se mueve: para fotografiarla), `data-bucle` repite una de una sola vez (el catálogo),
// `data-puntero` la hace responder al mouse o al dedo, `data-escala="fila"` o `"panel"` la fuerza, y `data-cols` y `data-filas` fijan su tamaño en letras (sin ellos, el de su
// caja: se mide con la letra de la página y se vuelve a dibujar cuando la caja cambia).
//
// Es un uso de lo vivo (web/vivo.ts), como el arte de los mundos: el latido de la página (un solo requestAnimationFrame,
// ninguno con la pestaña escondida), solo lo que se ve, y se dibuja solo cuando cambia el cuadro, a los fps de cada
// animación. Con «reducir movimiento», su cuadro quieto, y ningún cuadro pedido.
//
// Dónde se dibuja: una fila, en el DOM (una `.an-fila` con sus tramos `<i>`: toma el color y el hover de su fila, y
// cuesta poco); un panel, en un `<canvas>` del tamaño de su grilla, con la misma letra y los mismos tokens del tema de
// su caja (leídos de su estilo en cada cuadro: cambia de tema y cambia de color). Pintar miles de tramos de texto en el
// DOM gastaba hasta diez veces más (un panel de 183 × 55 con «trama», 71 % de un núcleo; en canvas, ver
// docs/animaciones.md). `data-lienzo="dom"` fuerza el DOM, y sin canvas (las pruebas) también es el DOM.
//
// Dos capas (una animación con `fondo` y `capas: dos`): con `mascara` se juntan en una grilla y se dibujan como una;
// con `encima` y `corrida`, en dos planos, uno sobre el otro (dos canvas, o dos pilas de filas): el de atrás se vuelve a
// pintar solo cuando cambia su cuadro, a su ritmo (más lento), así que dos capas no gastan el doble. `corrida` corre el
// de adelante media celda (y media fila en un panel).
//
// Los íconos (componentes/animaciones/iconos.ts): en el DOM, uno chico va en un tramo `ic` a la mitad de su tamaño, y uno
// ancho en el de las letras; en un canvas, cada uno centrado en su celda (o en sus dos), con la letra de íconos, que se
// carga antes de dibujar (document.fonts.load: hasta que llega, se pinta sin ellos y se repinta al llegar).
//
// Las celdas finas (componentes/campo.ts: 2 × 4 puntos por celda, escritos como letras braille) no se dibujan con la
// letra, que Menlo no la trae: en el canvas, cada punto es un píxel de una imagen chica, que se agranda sin suavizar. Un
// panel entero de puntos cuesta así un solo dibujo por fila, y los puntos se tocan de una celda a la otra.
//
// El puntero (`data-puntero`): la pieza mira en cada paso si está sobre su caja (web/puntero.ts), lo sigue con un poco de
// peso y se lo pasa a la función como un dato. Mientras está, se dibuja a `FPS_PUNTERO` si la suya es más lenta.

import { alRegistrar, animacion as deClave, caminoPuntero, componer, conFondo, dibujarEn, dibujarFondoEn, escalaDe, esIcono, filaHtml, Grilla, instante, instanteFondo, LUCES, mezclaDe, PUNTERO_LLEGA, punteroEn, RESERVADOS, SIGUE, TINTAS, TOKEN, valores, type Animacion, type Escala, type Puntero, type Valores } from '../componentes/animacion';
import { puntosFinos } from '../componentes/campo';
import { escuchar, sobre } from './puntero';
import { pideQuieto, vivo, type Pieza, type Vivo } from './vivo';


/** Cómo va una animación viva (para las pruebas y el catálogo). */
export interface EstadoAnimada {
    animacion: string; reloj: number; visible: boolean; quieta: boolean; cols: number; filas: number; escala: Escala;
    valores: Valores; t: number; puntero?: Puntero;
}

/** Un panel dibujado en canvas: el contexto, la medida de una letra y dónde va la línea base dentro de su fila. */
interface Lienzo {
    canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; dpr: number; cw: number; lh: number; base: number; fuente: string;
    /** el tamaño de la letra, en px (el de un ícono ancho; uno chico, la mitad) */
    tam: number;
    /** la letra puesta en el contexto ahora (cambiarla cuesta: solo cuando hace falta) */
    puesta?: string;
    /** lo que tiene dibujado (para pintar solo las filas que cambiaron) y con qué colores */
    previo?: Grilla; colores: string;
    /** los puntos finos: una imagen de un píxel por punto (2 × 4 por celda), y los colores de cada tinta y luz en ella */
    puntos?: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; imagen: ImageData; px: Uint32Array; tonos: Uint32Array; colores: string };
}

/** Donde se dibuja una capa: su caja, y en ella un canvas o sus filas del DOM. Una animación de una capa tiene uno (su
 *  caja es el elemento); de dos, dos (el de atrás primero). */
interface Plano {
    caja: HTMLElement;
    lienzo?: Lienzo;
    filasDom: HTMLElement[];
    html: string[];
}

interface PiezaAnimacion extends Pieza {
    a: Animacion;
    v: Valores;
    /** los parámetros como llegaron (para saber si cambiaron) */
    firma: string;
    cols: number; filas: number; escala: Escala;
    /** la capa de adelante; la de atrás (si va) y las dos juntas (con `mascara`) */
    g: Grilla; gf?: Grilla; gc?: Grilla;
    /** el cuadro de la capa de atrás que se dibujó (se vuelve a dibujar solo cuando cambia) */
    kf?: string;
    planos: Plano[];
    /** cómo están armados sus planos (si cambia, se rearman) */
    forma: string;
    /** el instante fijo (`data-t`), si lo tiene */
    fijo?: number;
    bucle: boolean;
    /** «reducir movimiento»: no se mueve ni responde al puntero */
    reducida: boolean;
    /** el instante que se dibujó la última vez */
    t: number;
    /** si responde al puntero (`data-puntero`): cómo dejar de escucharlo, y dónde está ahora */
    sorda?: () => void;
    puntero?: Puntero;
    medir(): boolean;
}

// la medida de una letra (ancho y alto de línea), por la letra que tiene la caja: se mide una vez por letra
const medidas = new Map<string, { ancho: number; alto: number }>();
function letraDe(el: HTMLElement): { ancho: number; alto: number } {
    const cs = globalThis.getComputedStyle?.(el);
    const k = cs ? `${cs.fontFamily}|${cs.fontSize}|${cs.fontWeight}|${cs.lineHeight}|${cs.letterSpacing}` : '';
    const ya = medidas.get(k);
    if (ya) return ya;
    const s = document.createElement('span');
    s.textContent = '0'.repeat(20);
    s.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;left:0;top:0;line-height:inherit';
    el.appendChild(s);
    const r = s.getBoundingClientRect();
    s.remove();
    const alto = parseFloat(cs?.lineHeight ?? '') || r.height;
    const m = { ancho: r.width / 20, alto };
    if (m.ancho > 0 && m.alto > 0) medidas.set(k, m);
    return m;
}

/** El tamaño de una caja en letras: el de `data-cols` y `data-filas` si los dice, si no el que cabe (una fila, si su
 *  escala es fila o mide menos de una línea y media). Sin poder medir (sin diseño: una prueba), 32 × 1 o 48 × 12. */
export function tamano(el: HTMLElement): { cols: number; filas: number; escala: Escala } {
    const d = el.dataset;
    const fuerza = d.escala === 'fila' || d.escala === 'panel' ? d.escala : undefined;
    const fc = Number(d.cols), ff = Number(d.filas);
    let cols = Number.isFinite(fc) && fc >= 1 ? Math.floor(fc) : 0;
    let filas = Number.isFinite(ff) && ff >= 1 ? Math.floor(ff) : 0;
    if (!cols || (!filas && fuerza !== 'fila')) {
        const m = letraDe(el);
        const cs = globalThis.getComputedStyle?.(el);
        const px = (x: string | undefined) => parseFloat(x ?? '') || 0;
        const ancho = el.clientWidth - px(cs?.paddingLeft) - px(cs?.paddingRight);
        const alto = el.clientHeight - px(cs?.paddingTop) - px(cs?.paddingBottom);
        if (!cols) cols = m.ancho > 0 && ancho > 0 ? Math.floor(ancho / m.ancho + .02) : 0;
        if (!filas) filas = m.alto > 0 && alto > 0 ? (alto < m.alto * 1.5 ? 1 : Math.floor(alto / m.alto + .02)) : 0;
    }
    if (fuerza === 'fila') filas = 1;
    if (!filas) filas = fuerza === 'panel' ? 12 : 1;
    if (!cols) cols = filas === 1 ? 32 : 48;
    if (fuerza === 'panel' && filas < 2) filas = 2;
    return { cols, filas, escala: fuerza ?? escalaDe(filas) };
}

/** Los parámetros que dice un elemento en sus `data-*`. */
export function crudosDe(el: HTMLElement, a: Animacion): Record<string, string> {
    const c: Record<string, string> = {};
    for (const k of Object.keys(a.parametros)) { const x = el.dataset[k]; if (x !== undefined) c[k] = x; }
    return c;
}

// la pieza viva de cada elemento (la de `animacion(el, …)`, para `otraVez`)
const deElemento = new WeakMap<HTMLElement, PiezaAnimacion>();
// el tamaño de las cajas: un solo ResizeObserver para toda la página
const midiendo = new Map<HTMLElement, PiezaAnimacion>();
let observador: ResizeObserver | undefined;
function observar(p: PiezaAnimacion): void {
    const RO = (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
    if (!RO) return;
    observador ??= new RO(entradas => {
        for (const en of entradas) {
            const q = midiendo.get(en.target as HTMLElement);
            if (q && q.medir()) q.dibujar();
        }
    });
    midiendo.set(p.el, p);
    observador.observe(p.el);
}
function soltarMedida(p: PiezaAnimacion): void {
    enCanvas.delete(p);
    if (midiendo.get(p.el) !== p) return;
    midiendo.delete(p.el);
    observador?.unobserve(p.el);
}

/** Que el próximo cuadro se pinte entero (cambiaron sus parámetros, vuelve a empezar). */
function olvidar(p: PiezaAnimacion): void {
    for (const q of p.planos) q.html = [];
    p.kf = undefined;
}

/** Volver a pintar un panel entero (cambió el tema, llegó la letra de íconos), también su capa de atrás. */
function repintar(p: PiezaAnimacion): void {
    for (const q of p.planos) if (q.lienzo) q.lienzo.colores = '';
    p.kf = undefined;
    p.dibujar();
}

// el tema de la página cambia (un modo, un mundo, ⚙ temas): una fila del DOM cambia sola, por CSS; un canvas se vuelve a
// pintar, también el de una quieta (con «reducir movimiento», con `data-t`, una que terminó), que no pide cuadros
const enCanvas = new Set<PiezaAnimacion>();
let mirandoTema: MutationObserver | undefined;
function alTema(p: PiezaAnimacion): void {
    enCanvas.add(p);
    const MO = (globalThis as { MutationObserver?: typeof MutationObserver }).MutationObserver;
    if (mirandoTema || !MO || !globalThis.document?.documentElement) return;
    mirandoTema = new MO(() => {
        for (const q of enCanvas) if (q.el.isConnected) repintar(q);
    });
    // el tema va en <html data-tema> y los colores propios en una hoja que cambia (web/colores.ts)
    mirandoTema.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema', 'data-densidad', 'class', 'style'] });
    mirandoTema.observe(document.head, { childList: true, subtree: true, characterData: true });
}

/** Los cuadros por segundo con el puntero encima, si los de la animación son menos: que lo siga sin saltos (uno cada dos
 *  pasos del latido). */
const FPS_PUNTERO = 15;
const fpsDe = (p: PiezaAnimacion): number => (p.puntero ? Math.max(FPS_PUNTERO, p.a.fps) : p.a.fps);

/** La clave del cuadro de la capa de atrás que toca. */
function claveFondo(p: PiezaAnimacion, reducido: boolean): string {
    if (!p.a.fondo || !conFondo(p.a, p.v)) return '';
    if (reducido || p.fijo !== undefined) return 'q';
    return String(Math.floor(p.reloj * p.a.fondo.fps));
}

function pintarPlano(q: Plano, g: Grilla, el: HTMLElement): void {
    if (q.lienzo) { pintarLienzo(q.lienzo, g, el); return; }
    for (let y = 0; y < g.filas; y++) {
        const h = filaHtml(g, y);
        if (h !== q.html[y]) { q.filasDom[y].innerHTML = h; q.html[y] = h; }
    }
}

function piezaDe(el: HTMLElement, a: Animacion, reducido: boolean): PiezaAnimacion {
    const p: PiezaAnimacion = {
        el, a, v: valores(a), firma: '', cols: 0, filas: 0, escala: 'fila', g: new Grilla(1, 1), planos: [], forma: '', bucle: false, reducida: reducido, t: 0,
        reloj: 0, vel: 1, hover: false, visible: true,
        ritmo: () => 1,
        clave: () => {
            if (reducido || p.fijo !== undefined) return 'q';
            if (p.a.dura !== undefined && !p.bucle && p.reloj * p.v.velocidad >= p.a.dura) return 'fin';
            return `${Math.floor(p.reloj * fpsDe(p))}|${claveFondo(p, reducido)}`;
        },
        paso: dt => seguirPuntero(p, dt),
        dibujar: () => {
            // el instante de adelante (al ritmo de la animación) y el de su reloj sin acotar (para la capa de atrás)
            const crudo = reducido ? p.a.quieto : p.fijo !== undefined ? p.fijo * p.v.velocidad : Math.floor(p.reloj * fpsDe(p)) / fpsDe(p) * p.v.velocidad;
            const t = reducido ? p.a.quieto : instante(p.a, crudo, { bucle: p.bucle });
            p.t = t;
            dibujarEn(p.g, p.a, t, p.v, p.fijo === undefined && !reducido ? punteroEn(p.puntero, p.reloj) : undefined);
            if (!p.gf || !p.a.fondo) { pintarPlano(p.planos[0], p.g, p.el); return; }
            // la de atrás, solo cuando cambia su cuadro (a su ritmo)
            const kf = claveFondo(p, reducido);
            const cambio = kf !== p.kf;
            if (cambio) {
                const tf = kf === 'q' ? crudo : Math.floor(p.reloj * p.a.fondo.fps) / p.a.fondo.fps * p.v.velocidad;
                dibujarFondoEn(p.gf, p.a, instanteFondo(tf, p.v), p.v);
                p.kf = kf;
            }
            if (p.planos.length === 1) { pintarPlano(p.planos[0], componer(p.g, p.gf, p.gc ??= new Grilla(p.cols, p.filas)), p.el); return; }
            if (cambio) pintarPlano(p.planos[0], p.gf, p.el);
            pintarPlano(p.planos[1], p.g, p.el);
        },
        quieta: () => reducido || p.fijo !== undefined || (p.a.dura !== undefined && !p.bucle && p.reloj * p.v.velocidad >= p.a.dura),
        medir: () => {
            const m = tamano(el);
            const aCanvas = m.escala === 'panel' && el.dataset.lienzo !== 'dom';
            const dos = conFondo(p.a, p.v), mezcla = mezclaDe(p.a, p.v);
            const nPlanos = dos && mezcla !== 'mascara' ? 2 : 1;
            const forma = `${m.cols}×${m.filas}|${m.escala}|${aCanvas}|${dos}|${nPlanos}|${mezcla}`;
            const sigue = forma === p.forma && p.planos.length === nPlanos && p.planos.every(q => (q.lienzo ? q.lienzo.canvas.parentElement === q.caja : q.filasDom[0]?.parentElement === q.caja))
                && (p.planos[0].caja === el || p.planos[0].caja.parentElement === el);
            if (sigue) return false;
            Object.assign(p, m);
            p.forma = forma;
            p.g = new Grilla(m.cols, m.filas);
            p.gf = dos ? new Grilla(m.cols, m.filas) : undefined;
            p.gc = undefined;
            p.kf = undefined;
            el.dataset.escalaViva = m.escala;
            el.textContent = '';
            const cajas = nPlanos === 1 ? [el] : ['an-capa an-atras', 'an-capa'].map(c => {
                const d = document.createElement('div');
                d.className = c;
                el.appendChild(d);
                return d;
            });
            p.planos = cajas.map(caja => {
                const q: Plano = { caja, filasDom: [], html: [] };
                q.lienzo = aCanvas ? lienzoDe(caja, m.cols, m.filas) : undefined;
                if (!q.lienzo) q.filasDom = Array.from({ length: m.filas }, () => {
                    const f = document.createElement('span');
                    f.className = 'an-fila';
                    caja.appendChild(f);
                    return f;
                });
                return q;
            });
            // corrida: la de adelante, media celda a la derecha (y media fila abajo, en un panel)
            if (nPlanos === 2 && mezcla === 'corrida') {
                const { ancho, alto } = letraDe(el);
                cajas[1].style.left = `${ancho / 2}px`;
                if (m.escala === 'panel') cajas[1].style.top = `${alto / 2}px`;
            }
            if (p.planos.some(q => q.lienzo)) alTema(p); else enCanvas.delete(p);
            return true;
        },
        soltar: () => { soltarMedida(p); p.sorda?.(); p.sorda = undefined; },
    };
    deElemento.set(el, p);
    leerDatos(p);
    el.classList.add('animacion');
    if (!el.hasAttribute('aria-label') && !el.hasAttribute('aria-hidden')) el.setAttribute('aria-hidden', 'true');
    p.medir();
    observar(p);
    return p;
}

/** Un paso del puntero de una pieza: si está sobre su caja, lo sigue (llega de a poco: el dibujo tiene peso); si se fue,
 *  desde cuándo. Al volver antes de que se vaya del todo, sigue desde la fuerza que le quedaba. */
function seguirPuntero(p: PiezaAnimacion, dt: number): void {
    if (!p.sorda) return;
    const donde = sobre(p.el), q = p.puntero;
    if (!donde) {
        if (q && q.hasta === undefined) q.hasta = p.reloj;
        else if (q && caminoPuntero(q, p.reloj) <= 0) p.puntero = undefined;
        return;
    }
    const { ancho, alto } = letraDe(p.el), x = donde.x / (ancho || 1), y = donde.y / (alto || 1);
    if (!q) { p.puntero = { x, y, desde: p.reloj }; return; }
    if (q.hasta !== undefined) { q.desde = p.reloj - caminoPuntero(q, p.reloj) * PUNTERO_LLEGA; q.hasta = undefined; }
    const k = 1 - Math.exp(-dt * 14);
    q.x += (x - q.x) * k;
    q.y += (y - q.y) * k;
}

// ── el canvas de un panel ──

/** Un canvas del tamaño de la grilla, en el elemento, con su letra; undefined si no se puede (sin canvas, sin medida). */
function lienzoDe(el: HTMLElement, cols: number, filas: number): Lienzo | undefined {
    let ctx: CanvasRenderingContext2D | null = null;
    const canvas = document.createElement('canvas');
    try { ctx = canvas.getContext('2d'); } catch { ctx = null; }
    if (!ctx || typeof ctx.fillText !== 'function') return undefined;
    const { ancho: cw, alto: lh } = letraDe(el);
    if (!(cw > 0 && lh > 0)) return undefined;
    const dpr = Math.max(1, Math.min(3, globalThis.devicePixelRatio || 1));
    canvas.width = Math.ceil(cols * cw * dpr);
    canvas.height = Math.ceil(filas * lh * dpr);
    canvas.style.width = `${cols * cw}px`;
    canvas.style.height = `${filas * lh}px`;
    canvas.className = 'an-lienzo-canvas';
    el.appendChild(canvas);
    const cs = getComputedStyle(el);
    const fuente = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    ctx.font = fuente;
    // la línea base como la pone el DOM: el alto de la letra centrado en la fila (el medio interlineado arriba)
    const m = ctx.measureText('█');
    const asc = m.fontBoundingBoxAscent || m.actualBoundingBoxAscent || lh * .8, desc = m.fontBoundingBoxDescent || m.actualBoundingBoxDescent || lh * .2;
    esperarIconos();
    return { canvas, ctx, dpr, cw, lh, base: (lh - (asc + desc)) / 2 + asc, fuente, tam: parseFloat(cs.fontSize) || lh / 1.17, colores: '' };
}

/** Los colores de cada tinta y las cuatro luces, como los resuelve el tema de esa caja ahora. */
function coloresDe(el: HTMLElement): { tintas: string[]; luces: number[] } {
    const cs = getComputedStyle(el);
    const propio = cs.color;
    return {
        tintas: TINTAS.map(t => (t === 'heredada' ? propio : cs.getPropertyValue(TOKEN[t]).trim() || propio)),
        luces: LUCES.map((l, i) => { const x = parseFloat(cs.getPropertyValue(`--animacion-luz-${i + 1}`)); return Number.isFinite(x) ? x / 100 : l; }),
    };
}

// ── los íconos en un canvas ──

/** Cuánto de su tamaño tiene un ícono chico (el de una celda): la mitad, como en el DOM (`.ic`), así mide una letra. */
const ICONO_CHICO = .5;
// lo que mide cada ícono dibujado (su tinta real, para centrarla), por letra y tamaño
const medidasIcono = new Map<string, { dx: number; dy: number }>();
let iconos: 'no' | 'pidiendo' | 'listos' = 'no';

/** Pedir la letra de íconos antes de dibujar con ella: hasta que llega, el canvas no la tiene (el DOM sí, solo); al
 *  llegar, se repintan los paneles. */
function esperarIconos(): void {
    if (iconos !== 'no') return;
    const fuentes = (globalThis.document as Document | undefined)?.fonts;
    if (!fuentes?.load) { iconos = 'listos'; return; }
    iconos = 'pidiendo';
    void fuentes.load('16px iconos', '\u{ea71}').then(() => {
        iconos = 'listos';
        medidasIcono.clear();
        for (const q of enCanvas) if (q.el.isConnected) repintar(q);
    }, () => { iconos = 'listos'; });
}

/** Un ícono en su celda (o en sus dos, si es ancho), centrado por lo que de verdad se pinta de él. */
function dibujarIcono(l: Lienzo, c: string, x: number, y: number, ancho: boolean, color: string, luz: number): void {
    const { ctx, cw, lh } = l;
    const tam = ancho ? l.tam : l.tam * ICONO_CHICO;
    const f = `${tam}px iconos`;
    if (l.puesta !== f) { ctx.font = f; l.puesta = f; }
    const k = `${c}|${tam}`;
    let m = medidasIcono.get(k);
    if (!m) {
        const r = ctx.measureText(c);
        const izq = r.actualBoundingBoxLeft ?? 0, der = r.actualBoundingBoxRight ?? r.width ?? tam;
        const arr = r.actualBoundingBoxAscent ?? tam * .8, aba = r.actualBoundingBoxDescent ?? 0;
        m = { dx: -(der - izq) / 2, dy: (arr - aba) / 2 };
        if (iconos === 'listos') medidasIcono.set(k, m);
    }
    ctx.fillStyle = color;
    ctx.globalAlpha = luz;
    ctx.fillText(c, x * cw + (ancho ? cw : cw / 2) + m.dx, y * lh + lh / 2 + m.dy);
}

/** Si la fila `y` de dos grillas del mismo tamaño es igual. */
function filaIgual(a: Grilla, b: Grilla, y: number): boolean {
    for (let i = y * a.cols, fin = i + a.cols; i < fin; i++)
        if (a.letras[i] !== b.letras[i] || a.tintas[i] !== b.tintas[i] || a.niveles[i] !== b.niveles[i]) return false;
    return true;
}

/** Los puntos finos de las filas que cambiaron, en su imagen; devuelve qué filas tienen. Nada si el navegador no puede (el
 *  contexto de una prueba): esas celdas van entonces como letras. */
function pintarPuntos(l: Lienzo, g: Grilla, cambio: boolean[], tintas: string[], luces: number[], colores: string): boolean[] | undefined {
    const W = g.cols * 2;
    let hay: boolean[] | undefined;
    for (let y = 0, i = 0; y < g.filas; y++) {
        if (!cambio[y]) { i += g.cols; continue; }
        for (let x = 0; x < g.cols; x++, i++) {
            const b = puntosFinos(g.letras[i]);
            if (b < 0) continue;
            if (!hay) {
                if (!l.puntos) {
                    const canvas = document.createElement('canvas');
                    canvas.width = W;
                    canvas.height = g.filas * 4;
                    const ctx = canvas.getContext('2d', { willReadFrequently: true });
                    if (typeof ctx?.createImageData !== 'function') return undefined;
                    const imagen = ctx.createImageData(W, g.filas * 4);
                    l.puntos = { canvas, ctx, imagen, px: new Uint32Array(imagen.data.buffer), tonos: new Uint32Array(tintas.length * luces.length), colores: '' };
                }
                if (l.puntos.colores !== colores) tonosDe(l.puntos, tintas, luces, colores);
                hay = Array<boolean>(g.filas).fill(false);
            }
            const { px, tonos } = l.puntos!;
            if (!hay[y]) { hay[y] = true; px.fill(0, y * 4 * W, (y + 1) * 4 * W); }
            const c = tonos[g.tintas[i] * luces.length + g.niveles[i]], o = y * 4 * W + x * 2;
            if (b & 1) px[o] = c;
            if (b & 2) px[o + W] = c;
            if (b & 4) px[o + W * 2] = c;
            if (b & 8) px[o + W * 3] = c;
            if (b & 16) px[o + 1] = c;
            if (b & 32) px[o + W + 1] = c;
            if (b & 64) px[o + W * 2 + 1] = c;
            if (b & 128) px[o + W * 3 + 1] = c;
        }
    }
    if (hay) l.puntos!.ctx.putImageData(l.puntos!.imagen, 0, 0);
    return hay ?? [];
}

/** Cada tinta con cada luz, como la guarda una imagen: se pinta el color del tema en un píxel y se lee. */
function tonosDe(q: NonNullable<Lienzo['puntos']>, tintas: string[], luces: number[], colores: string): void {
    q.colores = colores;
    tintas.forEach((color, t) => {
        q.ctx.clearRect(0, 0, 1, 1);
        q.ctx.fillStyle = color;
        q.ctx.fillRect(0, 0, 1, 1);
        const d = q.ctx.getImageData(0, 0, 1, 1).data;
        luces.forEach((luz, k) => {
            const uno = new Uint8ClampedArray([d[0], d[1], d[2], d[3] * luz]);
            q.tonos[t * luces.length + k] = new Uint32Array(uno.buffer)[0];
        });
    });
}

/** La grilla en el canvas: solo las filas que cambiaron desde el cuadro anterior (todas, si cambiaron los colores del
 *  tema); cada una recortada a su alto, como una fila del DOM, y un fillText por tramo de la misma tinta y luz (los
 *  blancos de adentro van en el tramo, así que las letras quedan en su columna como en el DOM). */
function pintarLienzo(l: Lienzo, g: Grilla, el: HTMLElement): void {
    const { ctx, dpr, cw, lh, base } = l;
    const { tintas, luces } = coloresDe(el);
    const colores = tintas.join() + luces.join();
    const todo = colores !== l.colores || !l.previo || l.previo.cols !== g.cols || l.previo.filas !== g.filas;
    l.colores = colores;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = l.fuente;
    l.puesta = l.fuente;
    ctx.textBaseline = 'alphabetic';
    const n = LUCES.length;
    const cambio = Array.from({ length: g.filas }, (_, y) => todo || !filaIgual(g, l.previo!, y));
    const conPuntos = pintarPuntos(l, g, cambio, tintas, luces, colores);
    ctx.imageSmoothingEnabled = false;
    // el borde de una fila, en un píxel entero de la pantalla: dos filas de puntos se tocan sin una raya entre ellas
    const borde = (y: number) => Math.round(y * lh * dpr) / dpr;
    for (let y = 0; y < g.filas; y++) {
        if (!cambio[y]) continue;
        const puesta: string | undefined = l.puesta, y0 = borde(y), alto = borde(y + 1) - y0;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, y0, g.cols * cw, alto);
        ctx.clip();
        ctx.clearRect(0, y0, g.cols * cw, alto);
        if (conPuntos?.[y]) ctx.drawImage(l.puntos!.canvas, 0, y * 4, g.cols * 2, 4, 0, y0, g.cols * cw, alto);
        const fila = y * g.cols;
        let x = 0;
        while (x < g.cols) {
            const c = g.letras[fila + x];
            if (c === ' ' || c === SIGUE || (conPuntos && puntosFinos(c) >= 0)) { x++; continue; }
            const k = g.tintas[fila + x] * n + g.niveles[fila + x];
            if (esIcono(c)) {
                const ancho = g.ancho(fila + x);
                dibujarIcono(l, c, x, y, ancho, tintas[Math.floor(k / n)], luces[k % n]);
                x += ancho ? 2 : 1;
                continue;
            }
            let texto = c, blancos = 0, fin = x + 1;
            while (fin < g.cols) {
                const d = g.letras[fila + fin];
                if (d === ' ' || d === SIGUE) { blancos++; fin++; continue; }
                if (esIcono(d) || (conPuntos && puntosFinos(d) >= 0) || g.tintas[fila + fin] * n + g.niveles[fila + fin] !== k) break;
                texto += ' '.repeat(blancos) + d;
                blancos = 0;
                fin++;
            }
            if (l.puesta !== l.fuente) { ctx.font = l.fuente; l.puesta = l.fuente; }
            ctx.fillStyle = tintas[Math.floor(k / n)];
            ctx.globalAlpha = luces[k % n];
            ctx.fillText(texto, x * cw, y * lh + base);
            x = fin - blancos;
        }
        ctx.restore();
        l.puesta = puesta;
    }
    // lo dibujado, para el cuadro que viene
    l.previo ??= new Grilla(g.cols, g.filas);
    if (l.previo.cols !== g.cols || l.previo.filas !== g.filas) l.previo = new Grilla(g.cols, g.filas);
    for (let i = 0; i < g.letras.length; i++) l.previo.letras[i] = g.letras[i];
    l.previo.tintas.set(g.tintas);
    l.previo.niveles.set(g.niveles);
}

/** Lee del elemento sus parámetros, su instante fijo y si va en bucle. Devuelve si algo cambió. */
function leerDatos(p: PiezaAnimacion): boolean {
    const d = p.el.dataset;
    const crudos = crudosDe(p.el, p.a);
    const firma = JSON.stringify([crudos, d.t, d.bucle, d.puntero]);
    if (firma === p.firma) return false;
    p.firma = firma;
    p.v = valores(p.a, crudos);
    const t = Number(String(d.t ?? '').replace(',', '.'));
    p.fijo = d.t !== undefined && d.t !== '' && Number.isFinite(t) ? Math.max(0, t) : undefined;
    p.bucle = d.bucle !== undefined && d.bucle !== 'false' && d.bucle !== '0';
    // quieta (`data-t`) no responde: es para fotografiarla
    const oye = d.puntero !== undefined && d.puntero !== 'false' && d.puntero !== '0' && p.fijo === undefined && !p.reducida;
    if (oye) p.sorda ??= escuchar(); else { p.sorda?.(); p.sorda = undefined; p.puntero = undefined; }
    return true;
}

function vivas(raiz: HTMLElement, buscar: () => HTMLElement[], reducido: boolean): Vivo<EstadoAnimada> {
    return vivo<PiezaAnimacion, EstadoAnimada>(raiz, {
        reducido,
        buscar,
        crear: (el, ya) => {
            const a = deClave(el.dataset.animacion);
            if (!a) return undefined;
            if (ya && ya.a === a) {
                // los mismos parámetros, u otros: sigue con su reloj (no salta), con lo nuevo
                if (leerDatos(ya)) olvidar(ya);
                ya.medir();
                return ya;
            }
            return piezaDe(el, a, reducido);
        },
        describir: p => ({ animacion: p.a.clave, reloj: p.reloj, visible: p.visible, quieta: !!p.quieta?.(), cols: p.cols, filas: p.filas,
            escala: p.escala, valores: p.v, t: p.t, puntero: p.puntero && { ...p.puntero } }),
        // una animación que llega después (o que se reemplaza): se toma al tiro
        alCambiar: alRegistrar,
    });
}

/** Animar todas las `[data-animacion]` que hay dentro de `raiz` (no ella misma): lo que usan las vistas. `releer()`
 *  después de repintar lo de adentro. */
export function animarTodas(raiz: HTMLElement, o: { reducido?: boolean } = {}): Vivo<EstadoAnimada> {
    return vivas(raiz, () => [...raiz.querySelectorAll<HTMLElement>('[data-animacion]')], o.reducido ?? pideQuieto());
}

/** Una animación viva en un elemento. */
export interface Animada {
    readonly el: HTMLElement;
    /** otros parámetros (los que no se dicen quedan como estaban); `null` quita uno (vuelve al de fábrica) */
    poner(crudos: Readonly<Record<string, unknown>>): void;
    /** desde el principio (una de una sola vez, otra vez) */
    otraVez(): void;
    /** deja de animar: ni un cuadro más (lo dibujado queda) */
    parar(): void;
    /** si hay un cuadro pedido ahora */
    corriendo(): boolean;
    estado(): EstadoAnimada | undefined;
}

/** Poner una animación en un elemento: `animacion(el, 'dormido', { semilla: 7 })`. Con `t`, quieta en ese instante; con
 *  `bucle`, una de una sola vez se repite. Una clave que no hay: el elemento queda vacío (y se toma si llega después). */
export function animacion(el: HTMLElement, clave: string, crudos: Readonly<Record<string, unknown>> = {},
    o: { reducido?: boolean; t?: number; bucle?: boolean } = {}): Animada {
    const escribir = (c: Readonly<Record<string, unknown>>) => {
        for (const [k, x] of Object.entries(c)) {
            if (RESERVADOS.includes(k) || !/^[a-z][a-z0-9]*$/.test(k)) continue;
            if (x === null || x === undefined) delete el.dataset[k]; else el.dataset[k] = String(x);
        }
    };
    el.dataset.animacion = clave;
    escribir(crudos);
    if (o.t !== undefined) el.dataset.t = String(o.t); else delete el.dataset.t;
    if (o.bucle) el.dataset.bucle = ''; else delete el.dataset.bucle;
    const v = vivas(el, () => (el.dataset.animacion ? [el] : []), o.reducido ?? pideQuieto());
    return {
        el,
        poner: c => { escribir(c); v.releer(); },
        otraVez: () => {
            const p = deElemento.get(el);
            if (p) { p.reloj = 0; olvidar(p); }
            v.releer();
        },
        parar: () => v.parar(),
        corriendo: () => v.corriendo(),
        estado: () => v.estado()[0],
    };
}
