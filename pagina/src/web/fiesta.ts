// La fiesta de una tarea hecha (la pide «tareas», vistas/dashboard/lista-tareas.ts): el sonido (web/sonido.ts) y, sobre
// la fila que se va, la animación `fiesta` (componentes/animaciones/fiesta.ts). La fila de verdad ya salió de la lista
// (la siguiente quedó elegida al tiro); lo que se anima es su copia, un «fantasma» en su lugar. Es inerte: ni el teclado
// ni el mouse la alcanzan, y ↑ ↓ no la eligen (no es una `.tarea`).
//
// Es un gesto en tres tiempos, los de la animación (TIEMPOS): la fila se recoge un instante hacia atrás; el tajo la
// cruza acelerando y golpea; en el golpe la fila se sacude, destella y suena el cierre (el sonido golpea en el mismo
// instante); y después se cierra hacia arriba, cada vez más rápido, como succionada (media/css/fiesta.css).
//
// **Las chispas saltan fuera de la fila.** La animación no va dentro del fantasma (que se cierra y recorta lo suyo) sino
// en una capa propia, `#fiesta-capa`: fija sobre toda la página, sin captar el mouse y sin mover nada de la lista, así
// que nada la corta en el borde de la fila ni en el de la lista. En ella, cada fiesta es un panel de letras más alto que
// la fila (ARRIBA y ABAJO), con la línea a la altura del título, en la letra y el tema de la fila; sigue al fantasma si la
// lista se desplaza y vive un poco más que él (las chispas caen sobre las filas que suben).
//
// Como la lista se repinta entera (cada minuto, con cada acción), el fantasma vive fuera de ella mientras dura: quien la
// pinta lo vuelve a poner en su lugar con `reponer` (después de la fila que tenía encima, o arriba si era la primera).
// Marcar otra mientras una se cierra la apura (`apurar`: se cierra de una vez), así que cinco seguidas no amontonan
// fantasmas; de las chispas quedan a la vista las de las últimas cuatro.
//
// Con «reducir movimiento», la animación muestra su cuadro quieto y nada se mueve ni se cierra: se va al rato, y el
// sonido suena igual.

import { filaDeLinea, TIEMPOS } from '../componentes/animaciones/fiesta';
import { animacion, type Animada } from './animaciones';
import * as sonido from './sonido';
import { pideQuieto } from './vivo';

/** Cuánto vive el fantasma en la lista: hasta que terminó de cerrarse (CIERRA y lo que tarda, media/css/fiesta.css). */
export const DURA_MS = Math.round((TIEMPOS.CIERRA + .2) * 1000);
/** Cuánto viven las chispas, en la capa de encima: lo que dura la animación. */
export const CHISPAS_MS = Math.round(TIEMPOS.DURA * 1000) + 40;
/** Cuántas filas de letras tiene la capa de una fiesta por encima y por debajo de la línea. */
const ARRIBA = 5, ABAJO = 6;
/** Cuántas columnas sobresale a cada lado, si hay lugar. */
const MARGEN = 6;
/** Cuántas fiestas se ven a la vez en la capa: la que llega saca a la más vieja. */
const A_LA_VEZ = 4;

export interface Fantasma {
    el: HTMLElement;
    /** lo que tenía encima, de lo más cerca a lo más lejos (la fila de arriba, por su valor, y las cabeceras de sección que haya
     *  hasta ella, por su id; vacío si era la primera: vuelve arriba, bajo el encabezado si lo hay): vuelve bajo lo primero que siga ahí después de cada repintada */
    despuesDe: string[];
    /** hasta cuándo vive (performance.now) */
    hasta: number;
    /** echa a andar la animación, la primera vez que queda en la página (antes no tiene ancho: no sabría cuántas letras) */
    arrancar?: () => void;
    /** sus chispas, en la capa de encima (desde que arrancó) */
    chispas?: HTMLElement;
}

/** Una fiesta en la capa: su panel, su animación, y cómo ponerlo otra vez sobre su fantasma. */
interface EnCapa { el: HTMLElement; viva: Animada; ubicar(): void }
const enCapa: EnCapa[] = [];

/** La capa de las chispas: fija sobre toda la página, sin captar el mouse. */
function capaDe(doc: Document): HTMLElement {
    let c = doc.getElementById('fiesta-capa');
    if (c) return c;
    c = doc.createElement('div');
    c.id = 'fiesta-capa';
    c.setAttribute('aria-hidden', 'true');
    doc.body.appendChild(c);
    return c;
}

// mientras haya chispas, siguen a su fantasma si algo se desplaza
let siguiendo = false;
const reubicar = () => { for (const x of enCapa) x.ubicar(); };
function seguir(si: boolean): void {
    if (si === siguiendo || typeof window === 'undefined') return;
    siguiendo = si;
    if (si) window.addEventListener('scroll', reubicar, { capture: true, passive: true });
    else window.removeEventListener('scroll', reubicar, { capture: true });
}
function soltar(x: EnCapa): void {
    const i = enCapa.indexOf(x);
    if (i >= 0) enCapa.splice(i, 1);
    x.viva.parar();
    x.el.remove();
    if (!enCapa.length) seguir(false);
}

/** Opciones de una fiesta: `reducido` fuerza «reducir movimiento»; `semilla`, sus chispas; `quieta`, el instante (s) en
 *  que queda detenida (todo: las letras y el CSS), para fotografiarla, y no se va sola. */
export interface OpcionesFiesta { reducido?: boolean; semilla?: number; quieta?: number }

/** Suena y, si se da la fila, arma su fantasma (sin ponerlo: lo pone `reponer`, después de repintar la lista). */
export function celebrar(fila: HTMLElement | null | undefined, o: OpcionesFiesta = {}): Fantasma | undefined {
    const reducido = o.reducido ?? pideQuieto();
    let empezo = performance.now();
    // el sonido, en la vuelta siguiente (crear el audio la primera vez toma su rato, y la fila se va antes), con su golpe
    // en el de la animación: lo que falta desde que ella empezó
    if (o.quieta === undefined) setTimeout(() => sonido.hecha(false, { golpe: TIEMPOS.GOLPE - (performance.now() - empezo) / 1000 }), 0);
    if (!fila || typeof document === 'undefined') return undefined;
    const alto = fila.getBoundingClientRect().height;
    const el = document.createElement('div');
    el.className = 'fiesta-fila';
    el.setAttribute('aria-hidden', 'true');
    el.inert = true;
    if (alto > 0) el.style.setProperty('--fiesta-alto', `${alto}px`);
    // la copia de la fila, sin lo que la haría elegible, arrastrable o clicable
    const copia = fila.cloneNode(true) as HTMLElement;
    copia.classList.remove('tarea', 'activa', 'marcada');
    copia.classList.add('fiesta-copia');
    for (const x of [copia, ...copia.querySelectorAll<HTMLElement>('*')]) {
        x.removeAttribute('id');
        for (const a of ['data-accion', 'data-valor', 'data-arrastra', 'draggable', 'tabindex', 'href']) x.removeAttribute(a);
    }
    el.appendChild(copia);
    const semilla = o.semilla ?? Math.floor(Math.random() * 1e6);
    const fantasma: Fantasma = { el, despuesDe: deEncima(fila), hasta: performance.now() + (reducido ? CHISPAS_MS : DURA_MS) };
    if (o.quieta !== undefined) fantasma.hasta = Infinity;
    fantasma.arrancar = () => {
        fantasma.arrancar = undefined;
        empezo = performance.now();
        const x = chispas(el, copia, semilla, reducido, o.quieta);
        if (!x) return;
        fantasma.chispas = x.el;
        if (o.quieta !== undefined) detener([el, x.el], o.quieta);
        else setTimeout(() => soltar(x), CHISPAS_MS);
    };
    // se va sola al terminar, aunque nadie repinte la lista
    if (o.quieta === undefined) setTimeout(() => { if (performance.now() >= fantasma.hasta - 20) el.remove(); }, fantasma.hasta - performance.now());
    return fantasma;
}

/** Que una fiesta que se está cerrando se cierre de una vez (llegó otra): su fila se va en un instante, sus chispas
 *  siguen. */
export function apurar(f: Fantasma): void {
    if (f.hasta === Infinity) return;
    const pronto = performance.now() + 140;
    if (f.hasta <= pronto) return;
    f.hasta = pronto;
    f.el.classList.add('fiesta-prisa');
    setTimeout(() => f.el.remove(), 140);
}

/** Las chispas de una fiesta: su panel en la capa, sobre el fantasma `el` (con la línea en la del título de `copia`). */
function chispas(el: HTMLElement, copia: HTMLElement, semilla: number, reducido: boolean, quieta?: number): EnCapa | undefined {
    const doc = el.ownerDocument;
    const capa = capaDe(doc);
    const tit = copia.querySelector<HTMLElement>('.tarjeta-titulo, .tarea-nombre') ?? copia.querySelector<HTMLElement>('.tarjeta-cabecera') ?? copia;
    const cab = copia.querySelector<HTMLElement>('.tarjeta-cabecera') ?? copia;
    const panel = doc.createElement('div');
    panel.className = 'fiesta-chispas';
    // el tema y la letra de la fila (su tema puede ser otro que el de la página: el catálogo pone uno por columna)
    const tema = el.parentElement?.closest<HTMLElement>('[data-tema]');
    if (tema && tema !== doc.documentElement) {
        panel.dataset.tema = tema.dataset.tema ?? '';
        if (tema.dataset.densidad) panel.dataset.densidad = tema.dataset.densidad;
    }
    const cs = getComputedStyle(tit);
    const lh = parseFloat(cs.lineHeight) || tit.getBoundingClientRect().height || 16;
    panel.style.fontSize = cs.fontSize;
    panel.style.lineHeight = `${lh}px`;
    capa.appendChild(panel);
    const cw = anchoLetra(panel);
    // en una tabla que corre de lado, las chispas van en lo que se ve de la fila
    const marco = el.closest<HTMLElement>('.tabla');
    const seVe = () => {
        const c = cab.getBoundingClientRect(), m = marco?.getBoundingClientRect();
        const left = Math.max(c.left, m?.left ?? c.left), right = Math.min(c.right, m?.right ?? c.right);
        return { left, right, width: right - left };
    };
    const rc = seVe();
    if (!(cw > 0) || !(rc.width > 0)) { panel.remove(); return undefined; }
    const ancho = doc.documentElement.clientWidth || globalThis.innerWidth || rc.right;
    const m = Math.max(0, Math.min(MARGEN, Math.floor(rc.left / cw), Math.floor((ancho - rc.right) / cw)));
    const filas = ARRIBA + 1 + ABAJO, linea = ARRIBA / (filas - 1);
    if (filaDeLinea(linea, filas) !== ARRIBA) throw new Error('fiesta: la línea no cae en su fila');
    Object.assign(panel.dataset, { escala: 'panel', cols: String(Math.floor(rc.width / cw) + 2 * m), filas: String(filas) });
    const x: EnCapa = {
        el: panel,
        viva: undefined as unknown as Animada,
        ubicar: () => {
            if (!el.isConnected) return;
            const c = seVe(), t = tit.getBoundingClientRect();
            panel.style.left = `${c.left - m * cw}px`;
            panel.style.top = `${t.top - ARRIBA * lh}px`;
        },
    };
    x.ubicar();
    x.viva = animacion(panel, 'fiesta', { semilla, linea, margen: m }, { reducido, t: quieta });
    enCapa.push(x);
    while (enCapa.length > A_LA_VEZ) soltar(enCapa[0]);
    seguir(true);
    return x;
}

/** Lo que mide de ancho una letra en ese elemento. */
function anchoLetra(el: HTMLElement): number {
    const s = el.ownerDocument.createElement('span');
    s.textContent = '0'.repeat(20);
    s.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
    el.appendChild(s);
    const w = s.getBoundingClientRect().width / 20;
    s.remove();
    return w;
}

/** Todo lo que se mueve por CSS en esos elementos, detenido en el instante `t` (s): para fotografiarlo. */
function detener(els: HTMLElement[], t: number): void {
    const hacer = () => {
        for (const e of els) for (const a of e.getAnimations?.({ subtree: true }) ?? []) { a.pause(); a.currentTime = t * 1000; }
    };
    hacer();
    requestAnimationFrame(hacer);
}

const nombreDe = (x: HTMLElement): string => (x.classList.contains('cabecera') ? x.dataset.id : x.dataset.valor) ?? '';
/** La fila visible de encima (la de al lado puede estar escondida por un filtro) y, antes, las cabeceras de sección que haya
 *  entre las dos: si la suya se fue con ella, queda la de más arriba. */
function deEncima(fila: HTMLElement): string[] {
    const salida: string[] = [];
    for (let x = fila.previousElementSibling as HTMLElement | null; x; x = x.previousElementSibling as HTMLElement | null) {
        if (x.hidden || !x.matches('.tarea, .cabecera')) continue;
        salida.push(nombreDe(x));
        if (x.classList.contains('tarea')) break;
    }
    return salida;
}

/** Pone los fantasmas que siguen vivos en su lugar de la lista `filas` (`#tareas-t`), y suelta los que ya terminaron.
 *  Devuelve los vivos. */
export function reponer(filas: HTMLElement | null, fantasmas: readonly Fantasma[]): Fantasma[] {
    const ahora = performance.now();
    const vivos = fantasmas.filter(f => f.hasta > ahora);
    for (const f of fantasmas) if (f.hasta <= ahora) f.el.remove();
    if (!filas) return vivos;
    for (const f of vivos) {
        const puestos = new Map([...filas.querySelectorAll<HTMLElement>('.tarea, .cabecera')].map(x => [nombreDe(x), x]));
        const antes = f.despuesDe.map(k => puestos.get(k)).find(x => x);
        if (antes) antes.after(f.el);
        else { const enc = filas.querySelector(':scope > .encabezado'); if (enc) enc.after(f.el); else filas.prepend(f.el); }
        f.arrancar?.();
    }
    reubicar();
    return vivos;
}

/** Una fiesta de ensayo, sin marcar nada: sobre la fila `fila` (que se esconde mientras y vuelve después), con su sonido
 *  como la de verdad. Con `quieta`, detenida en ese instante (sin sonido) hasta `quitar`. Devuelve cómo quitarla antes. */
let ensayadas: Fantasma[] = [];
export function ensayar(fila: HTMLElement, o: OpcionesFiesta = {}): () => void {
    // como en la lista: la que todavía se cierra, de una vez
    ensayadas = ensayadas.filter(x => x.hasta > performance.now());
    for (const x of ensayadas) apurar(x);
    const f = celebrar(fila, o);
    if (!f) return () => undefined;
    ensayadas.push(f);
    fila.before(f.el);
    const antes = fila.style.display;
    fila.style.display = 'none';
    f.arrancar?.();
    let quitada = false;
    const quitar = () => {
        if (quitada) return;
        quitada = true;
        f.el.remove();
        for (const x of [...enCapa]) if (x.el === f.chispas) soltar(x);
        fila.style.display = antes;
    };
    // la fila vuelve cuando su fantasma y sus chispas ya se fueron
    if (o.quieta === undefined) setTimeout(() => { quitada = true; fila.style.display = antes; }, CHISPAS_MS + 300);
    return quitar;
}
