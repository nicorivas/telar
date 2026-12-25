// El globo de la casa: lo que dice cada cosa al pasar el mouse, al instante, en vez del `title` del navegador (que tarda
// un segundo, sale chico y con la letra del sistema). Negro, con borde claro y dos franjas de ░ por sombra, como el del
// módulo productos. Vale para toda la página: lo que tiene `title` (o `data-globo`) lo muestra, se haya pintado antes o
// después, porque se lee al pasar el mouse, no al pintar.
//
// Cómo: al pasar sobre algo, su `title` y el de lo que lo contiene se guardan aparte y se quitan del atributo mientras
// el mouse está encima (si quedara, el navegador mostraría el suyo también, el del más cercano que aún lo tenga); al
// salir, vuelven. Mientras tanto, quien lea o escriba `.title` de uno de ellos lee y escribe lo guardado (y el globo se
// entera), así que el código que arma una ayuda con `b.title` sigue igual aunque el mouse esté encima.
//
// Dónde: debajo de lo que lo tiene, desde su borde izquierdo; si no cabe abajo, arriba. Nunca sobre el puntero: el
// puntero está dentro de lo que lo tiene, y el globo va fuera. En algo alto (una terminal, un panel), junto al puntero,
// debajo de su punta. Siempre dentro de la ventana, con su sombra. Dentro de una ventana modal (un `dialog` en la capa
// de arriba), va dentro de ella: si no, quedaría detrás.
//
// Alto: a lo más el 40% de la ventana o 16 líneas (lo menor); lo que sobra se corta con «…». Ningún dato largo (un
// pendiente de miles de caracteres en la ficha de un hilo) puede tapar la pantalla. Quien arma un globo con datos ajenos
// corta además cada línea con `unaLinea`.
//
// Sobre un iframe (o un `embed`, un `object`, un `frame`) no hay globo, aunque tenga `title`: lo que tiene dentro es otro
// documento, que se traga los eventos del mouse, así que esta página no se enteraría de cuándo se mueve ni de cuándo
// sale, y el globo quedaría pegado. Su `title` queda donde está, como su nombre accesible; y el globo que estuviera
// abierto se va al entrar a él (el último `mouseover` que llega aquí es el suyo).
//
// Con el dedo no hay globo: lo que importa de un `title` se dice de otra forma en el teléfono.
// Cómo se ve: media/css/globo.css. Lo monta la página (navegador/app.ts) y el catálogo (componentes/catalogo.ts).

/** Cuántas líneas, a lo más, tiene un globo (y no más del 40% del alto de la ventana). */
export const TOPE_LINEAS = 16;

/** Lo que cabe en una línea del globo, en caracteres: su ancho máximo (60ch, media/css/globo.css) menos el relleno. */
export const LINEA = 56;

/** Un texto en una sola línea de a lo más `largo` caracteres (de fábrica, una línea del globo): los saltos y espacios seguidos, uno; si no cabe, cortado
 *  en el último borde de palabra (si lo hay en la segunda mitad) con «…». */
export function unaLinea(t: string, largo = LINEA): string {
    const cs = Array.from(t.replace(/\s+/g, ' ').trim());
    if (cs.length <= largo) return cs.join('');
    const corte = cs.slice(0, largo).join('');
    const borde = corte.lastIndexOf(' ');
    return `${(borde > largo / 2 ? corte.slice(0, borde) : corte).replace(/[\s,;:.·—-]+$/, '')}…`;
}

/** El texto más largo de `texto` que `cabe` (con «…» al final si se cortó): una búsqueda binaria sobre dónde cortar,
 *  en un borde de palabra si lo hay cerca. Si cabe entero, entero. */
export function cortarHasta(texto: string, cabe: (t: string) => boolean): string {
    if (cabe(texto)) return texto;
    const con = (n: number) => `${texto.slice(0, n).trimEnd()}…`;
    let lo = 0, hi = texto.length - 1;
    while (lo < hi) {
        const m = (lo + hi + 1) >> 1;
        if (cabe(con(m))) lo = m; else hi = m - 1;
    }
    const borde = Math.max(texto.lastIndexOf(' ', lo), texto.lastIndexOf('\n', lo));
    return con(borde > lo - 20 && borde > 0 ? borde : lo);
}

/** Lo guardado de cada uno que está bajo el mouse: su `title`. */
const guardados = new Map<Element, string>();
let globo: HTMLDivElement | null = null;
/** de quién es lo que muestra */
let ancla: Element | null = null;
/** dónde estaba el puntero al mostrarlo */
let puntero = { x: 0, y: 0 };
/** lo último que pasó fue con el dedo */
let tocando = 0;
let vigilando = 0;
/** el texto entero que muestra (el globo puede tener menos: cortado) */
let mostrado = '';

/** El `title` guardado de uno que está bajo el mouse, o el suyo: lo que dice su globo. */
export function ayudaDe(el: Element): string {
    return guardados.get(el) ?? el.getAttribute('title') ?? (el as HTMLElement).dataset?.globo ?? '';
}

/** Devuelve su `title` a cada uno guardado, menos a los de `quedan`. Si alguien le puso uno nuevo entretanto, queda el
 *  nuevo. */
function devolver(quedan: ReadonlySet<Element> = new Set()): void {
    for (const [el, t] of [...guardados]) {
        if (quedan.has(el)) continue;
        guardados.delete(el);
        if (!el.hasAttribute('title')) el.setAttribute('title', t);
    }
}

/** Esconde el globo y devuelve todos los `title`. */
export function esconder(): void {
    devolver();
    ancla = null;
    clearInterval(vigilando);
    mostrado = '';
    if (globo) globo.hidden = true;
}

/** La cadena de lo que tiene globo desde `t` hacia afuera: el más cercano primero. */
function cadena(t: Element | null): Element[] {
    const xs: Element[] = [];
    for (let e = t; e; e = e.parentElement) if (e.hasAttribute('title') || guardados.has(e) || (e as HTMLElement).dataset?.globo) xs.push(e);
    return xs;
}

/** Lo que ocupa la flecha del puntero desde su punta, en px: el globo no va ahí. */
const FLECHA_X = 14, FLECHA_Y = 22;

/** Dónde va: debajo de lo que lo tiene (o arriba si no cabe), o junto al puntero si es alto; dentro de la ventana. */
function ubicar(el: Element): void {
    if (!globo) return;
    const r = el.getBoundingClientRect(), g = globo.getBoundingClientRect();
    const linea = parseFloat(window.getComputedStyle(globo).lineHeight) || 17;
    // la sombra: una celda a la derecha y media línea abajo
    const sx = linea * .7, sy = linea * .6, m = 4;
    const alto = r.height > 3 * linea;
    const ancho = r.width > 60 * linea * .6;
    let x = ancho || alto ? puntero.x : r.left;
    // la punta del puntero, y lo que mide la flecha debajo de ella
    const bajo = alto ? puntero.y + FLECHA_Y : r.bottom + m;
    const sobre = alto ? puntero.y - 8 : r.top - m;
    let y = bajo + g.height + sy <= window.innerHeight - m ? bajo : sobre - g.height - sy;
    // la flecha del puntero baja desde su punta unos 20 px y se abre a la derecha unos 12: si el globo empieza a esa
    // altura, empieza a la derecha de ella (si no cabe ahí, debajo de ella)
    const flecha = (yy: number, xx: number) => yy < puntero.y + FLECHA_Y && yy + g.height > puntero.y && xx < puntero.x + FLECHA_X && xx + g.width > puntero.x;
    if (flecha(y, x)) x = puntero.x + FLECHA_X;
    x = Math.max(m, Math.min(x, window.innerWidth - g.width - sx - m));
    if (flecha(y, x)) y = puntero.y + FLECHA_Y;
    y = Math.max(m, Math.min(y, window.innerHeight - g.height - sy - m));
    globo.style.left = `${x}px`; globo.style.top = `${y}px`;
    // dentro de un dialog (u otro contenedor que lo ubique distinto), corregir lo que se corrió
    const h = globo.getBoundingClientRect();
    if (Math.abs(h.left - x) > .5 || Math.abs(h.top - y) > .5) {
        globo.style.left = `${2 * x - h.left}px`; globo.style.top = `${2 * y - h.top}px`;
    }
}

/** La ventana modal (en la capa de arriba) donde está `el`, si está en una. */
function modalDe(el: Element): Element | null {
    try { return el.closest('dialog:modal'); } catch { return el.closest('dialog[open].sobre-modal, dialog[open]:not(.ventana-menu)'); }
}

/** Pone `texto` en el globo, cortado a su alto máximo. El globo tiene que estar a la vista (para medirlo). */
function poner(texto: string): void {
    if (!globo) return;
    mostrado = texto;
    const g = globo;
    const linea = parseFloat(window.getComputedStyle(g).lineHeight) || 17;
    const tope = Math.max(3 * linea, Math.min(window.innerHeight * .4, TOPE_LINEAS * linea)) + 1;
    g.textContent = cortarHasta(texto, t => { g.textContent = t; return g.scrollHeight <= tope; });
}

/** Muestra el globo de `el` (el más cercano con globo bajo el puntero). */
function mostrar(el: Element): void {
    if (!globo) return;
    const texto = ayudaDe(el).trim();
    if (!texto) { if (globo.hidden === false) { globo.hidden = true; ancla = null; } return; }
    // dentro de una ventana modal (la capa de arriba), el globo va en ella; si no, en el cuerpo
    // (un menú junto al puntero no: no está en la capa de arriba, y el globo le gana por su z-index)
    const casa = modalDe(el) ?? document.body;
    if (globo.parentElement !== casa) casa.appendChild(globo);
    if (ancla === el && !globo.hidden && mostrado === texto) return;
    ancla = el;
    globo.hidden = false;
    poner(texto);
    ubicar(el);
    // si lo que lo tiene se va (la lista se repintó bajo el mouse quieto), el globo pasa a lo que quedó bajo el puntero:
    // su `title` también se guarda (si no, el navegador mostraría el suyo) y se ve el suyo; si ahí no hay nada, se va
    clearInterval(vigilando);
    vigilando = window.setInterval(() => {
        if (ancla?.isConnected) return;
        const t = document.elementFromPoint(puntero.x, puntero.y);
        if (t) revisar(t); else esconder();
    }, 250);
}

/** Al moverse el mouse: lo que está bajo el puntero. */
function alMover(e: MouseEvent): void {
    if (Date.now() - tocando < 800) return;
    puntero = { x: e.clientX, y: e.clientY };
    revisar(e.target instanceof Element ? e.target : null);
}

/** Lo que tiene un documento propio dentro, que se traga los eventos del mouse: sobre él no hay globo. */
const CON_DOCUMENTO = 'iframe, frame, embed, object';

/** Guarda los `title` de la cadena de `t` (lo que está bajo el puntero), devuelve los demás y muestra el del más
 *  cercano. */
function revisar(t: Element | null): void {
    if (t?.matches(CON_DOCUMENTO)) { esconder(); return; }
    const xs = cadena(t);
    for (const el of xs) {
        const t = el.getAttribute('title');
        if (t !== null) { guardados.set(el, t); el.removeAttribute('title'); }
    }
    devolver(new Set(xs));
    // el más cercano manda, como en el navegador: uno con `title=""` calla el de lo que lo contiene
    const el = xs[0];
    if (el && ayudaDe(el).trim()) mostrar(el);
    else if (globo && !globo.hidden) { globo.hidden = true; ancla = null; clearInterval(vigilando); }
    else if (!el) clearInterval(vigilando);
}

/** `.title` de uno guardado lee y escribe lo guardado: el código que arma ayudas con él sigue igual con el mouse encima. */
function guardarTitle(): void {
    const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'title');
    if (!d?.get || !d.set) return;
    const { get, set } = d;
    Object.defineProperty(HTMLElement.prototype, 'title', {
        configurable: true, enumerable: d.enumerable,
        get(this: HTMLElement) { return guardados.has(this) ? guardados.get(this)! : get.call(this); },
        set(this: HTMLElement, v: string) {
            if (!guardados.has(this)) { set.call(this, v); return; }
            guardados.set(this, String(v));
            if (ancla === this && globo && !globo.hidden) { poner(String(v)); ubicar(this); }
        },
    });
}

let montado = false;

/** Monta el globo en el documento (una vez). */
export function montar(doc: Document = document): HTMLDivElement {
    if (montado && globo) return globo;
    montado = true;
    globo = doc.createElement('div');
    globo.id = 'globo';
    globo.setAttribute('role', 'tooltip');
    globo.hidden = true;
    doc.body.appendChild(globo);
    guardarTitle();
    doc.addEventListener('mouseover', alMover, true);
    doc.addEventListener('mousemove', alMover, { capture: true, passive: true });
    doc.addEventListener('touchstart', () => { tocando = Date.now(); esconder(); }, { capture: true, passive: true });
    doc.documentElement.addEventListener('mouseleave', esconder);
    // un clic: lo que hace puede leer o cambiar los `title` (vuelven antes), y el globo se va hasta que el mouse se mueva
    for (const t of ['mousedown', 'click', 'keydown'] as const) doc.addEventListener(t, esconder, true);
    doc.addEventListener('scroll', esconder, { capture: true, passive: true });
    window.addEventListener('blur', esconder);
    return globo;
}
