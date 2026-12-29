// En el teléfono (body.angosto), menos filas arriba: lo que cabe a lo ancho va junto en una sola fila, y lo que no cabe,
// a un «⋯» de esa misma fila, nunca a otra fila (docs/propuestas/movil-barras.md, etapa 3).
//
// · La barra de la pantalla en la banda de los modos. En una pantalla del dashboard, su barra (#barra-dia) va en la
//   misma fila que la banda: la banda queda encima de la barra (`body.banda-junta`, modos.css), sin fondo, con los modos
//   a la izquierda y la campana y el mundo a la derecha; la barra no muestra su título (lo dice la cabecera de la página:
//   «laptop:proyectos») y sus botones van entre los dos (--banda-izq y --banda-der, lo que ocupa cada lado de la banda,
//   medido aquí). Cada uno sigue siendo de quien lo puso: su clic, su globo. No se junta si la barra trae «‹» (una ficha
//   que vuelve a su lista), en un hilo (su barra, #acciones, va aparte) ni con la cabecera escondida (el modo foco).
// · El «⋯» (`desbordar`, web/desborde.ts): de una fila con piezas, las que no caben, empezando por la última, se esconden (`.fuera`) y van
//   al menú de la casa (ui.menu) de un «⋯» al final de la fila; elegir una en el menú es apretarla. Lo usan la barra
//   juntada (sus vistas y acciones) y las acciones del pie de lo elegido (sus grupos de casillas).
//
// · El enfoque (`body.enfoque`): leyendo una ficha que vuelve con «‹» (una lectura, una tarea) o el detalle de un proyecto
//   en una columna, la página deja una sola fila arriba: se van la cabecera y la banda (marco.css), y la barra de la ficha
//   queda sola, sin su título, con sus botones hasta el borde y lo que no cabe al «⋯» (sus `primero`, lo último en irse:
//   las flechas y los actos de una lectura). El logo, la máquina, los modos y el mundo vuelven con «‹». En un proyecto, la
//   barra de la pantalla se va también (`enfoque-detalle`): la del detalle, con su «‹», es la de arriba.
//   Y al bajar leyendo, la fila de arriba se esconde (sube, sin mover nada: está pegada sobre lo que se lee) y vuelve al
//   subir un poco o al llegar arriba (`barra-escondida`, `seguirScroll`).
//
// Mira la página con un MutationObserver (lo que se pinta) y un ResizeObserver (el ancho), y rehace en el cuadro
// siguiente. Fuera del teléfono, deshace todo y no hace nada más: el escritorio no cambia.
//
// Lo que cambia él mismo no lo despierta: al terminar descarta lo que su observador anotó de sus propios cambios
// (`takeRecords`), y en el <body> no escribe una clase que ya está como debe (`toggle` con su valor no escribe; `remove` de
// una que no está, sí, y cada escritura despierta a quien mire las clases del <body>: la barra de mensaje, web/barra-unica.ts).
// Si no, rehacía en cada cuadro, para siempre, y la barra de mensaje se repintaba con él: un clic en su destino no llegaba.

import * as ui from './ui';
import { I } from './iconos';
import { desbordar } from './desborde';

/** Una fila que desborda a un «⋯»: dónde está, cuáles son sus piezas (en orden) y cómo es su «⋯». */
interface Fila {
    sel: string;
    piezas: (fila: HTMLElement) => HTMLElement[];
    /** el «⋯»: su clase y dónde va (al final de la fila, o dentro de lo que diga) */
    clase: string;
    dentro?: (fila: HTMLElement) => HTMLElement;
    titulo: string;
}

/** Los botones de una barra de pantalla, los `primero` delante: los demás se van antes al «⋯». */
export const botonesDeBarra = (f: HTMLElement): HTMLElement[] => {
    const todos = [...f.querySelectorAll<HTMLElement>(':scope > .pantalla-vistas > .pantalla-boton, :scope > .pantalla-acciones > .pantalla-boton')];
    return [...todos.filter(b => b.classList.contains('primero')), ...todos.filter(b => !b.classList.contains('primero'))];
};

const FILAS: Fila[] = [
    {
        sel: 'body.banda-junta #barra-dia > nav.pantalla-barra',
        piezas: botonesDeBarra,
        clase: 'pantalla-boton pantalla-accion cuadrada pantalla-mas',
        titulo: 'lo que no cabe',
    },
    {
        sel: 'body.enfoque:not(.enfoque-detalle) #vistas > .v-dia:not([hidden]) > #barra-dia > nav.pantalla-barra, body.enfoque-detalle #vistas > .v-dia:not([hidden]) :is(#proy-det, #tarea-lado) .det-cab > nav.pantalla-barra',
        piezas: botonesDeBarra,
        clase: 'pantalla-boton pantalla-accion cuadrada pantalla-mas',
        titulo: 'lo que no cabe',
    },
    {
        // las teclas de la conversación de un hilo: se van primero las de contestar una pregunta (↓ ↑ 3 2…), y quedan
        // la voz y las skills
        sel: '.v-conversacion footer > .teclas',
        piezas: f => {
            const todas = [...f.querySelectorAll<HTMLElement>(':scope > button')];
            const fijas = todas.filter(b => b.classList.contains('voz') || b.classList.contains('skills'));
            return [...fijas, ...todas.filter(b => !fijas.includes(b))];
        },
        clase: 'juntar-mas',
        titulo: 'las otras teclas',
    },
    {
        sel: '.pie-acciones > .casillas',
        piezas: f => [...f.children].filter((e): e is HTMLElement => e instanceof HTMLElement && !e.classList.contains('juntar-mas')),
        clase: 'casilla juntar-mas',
        titulo: 'lo que no cabe',
    },
];

const MAS = 'juntar-mas';

const telefono = () => document.body.classList.contains('angosto');
/** Pone o quita la clase `c` del <body> solo si no está como debe: escribirla igual avisa a quien mira sus clases (este
 *  mismo módulo y la barra de mensaje, web/barra-unica.ts) aunque no cambie nada. */
const clase = (c: string, si: boolean): void => { if (document.body.classList.contains(c) !== si) document.body.classList.toggle(c, si); };

/** Lo que se aprieta dentro de una pieza escondida: ella misma, o lo suyo que se aprieta (las casillas de un grupo). */
function apretables(p: HTMLElement): HTMLElement[] {
    if (p.matches('a, button, [data-accion]')) return [p];
    return [...p.querySelectorAll<HTMLElement>('a[data-accion], button[data-accion], [data-accion]')];
}

/** Cómo se llama en el menú: su globo, o lo que dice. */
const nombre = (e: HTMLElement): string => (e.title || e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ');

function masDe(fila: HTMLElement, f: Fila): HTMLElement {
    const donde = f.dentro?.(fila) ?? fila;
    let mas = donde.querySelector<HTMLElement>(`:scope > .${MAS}`);
    if (!mas) {
        mas = document.createElement('a');
        mas.className = `${f.clase} ${MAS}`.split(' ').filter((c, i, a) => a.indexOf(c) === i).join(' ');
        mas.title = f.titulo;
        mas.setAttribute('role', 'button');
        mas.setAttribute('aria-haspopup', 'menu');
        mas.innerHTML = `<span class="i">${I.menu}</span>`;
        mas.hidden = true;
        mas.addEventListener('click', async ev => {
            ev.preventDefault();
            ev.stopPropagation();
            const escondidas = f.piezas(fila).filter(p => p.classList.contains('fuera')).flatMap(apretables)
                .filter(e => nombre(e));
            const elegida = await ui.menu(escondidas.map(e => ({ label: nombre(e), icono: e.querySelector('.i')?.textContent || undefined, e })),
                mas!, f.titulo);
            elegida?.e.click();
        });
        donde.append(mas);
    }
    return mas;
}

/** La barra de la pantalla en la banda: si toca, y cuánto ocupa cada lado de la banda. */
function juntarBanda(): void {
    const b = document.body;
    const banda = document.getElementById('banda');
    const nav = document.querySelector<HTMLElement>('#vistas > .v-dia:not([hidden]) > #barra-dia > nav.pantalla-barra');
    const acciones = document.getElementById('acciones');
    const toca = telefono() && b.classList.contains('en-detalle') && !!banda && !!nav
        && getComputedStyle(banda).display !== 'none' && !!banda.offsetParent
        && (!acciones || acciones.hidden || getComputedStyle(acciones).display === 'none')
        // «‹» antes del título: una ficha que vuelve a su lista; esa barra va aparte
        && !nav.querySelector(':scope > .pantalla-boton:not(.juntar-mas)');
    clase('banda-junta', toca);
    if (!toca || !banda) { for (const v of ['--banda-izq', '--banda-der']) if (b.style.getPropertyValue(v)) b.style.removeProperty(v); return; }
    const r = banda.getBoundingClientRect();
    const modos = banda.querySelector<HTMLElement>('.banda-modos');
    const derecha = [...banda.querySelectorAll<HTMLElement>(':scope > :not(.banda-modos)')].filter(e => !e.hidden && e.offsetParent);
    const izq = modos ? modos.getBoundingClientRect().right - r.left : 0;
    const der = derecha.length ? r.right - Math.min(...derecha.map(e => e.getBoundingClientRect().left)) : 0;
    for (const [v, x] of [['--banda-izq', izq], ['--banda-der', der]] as const) if (b.style.getPropertyValue(v) !== `${Math.ceil(x)}px`) b.style.setProperty(v, `${Math.ceil(x)}px`);
}

/** El enfoque: si toca (una ficha con «‹», el detalle de un proyecto en una columna), y cuál. */
function enfocar(): void {
    const b = document.body;
    const v = document.querySelector<HTMLElement>('#vistas > .v-dia:not([hidden])');
    const nav = v?.querySelector<HTMLElement>(':scope > #barra-dia > nav.pantalla-barra');
    const acciones = document.getElementById('acciones');
    const enDashboard = telefono() && b.classList.contains('en-detalle') && !!v
        && (!acciones || acciones.hidden || getComputedStyle(acciones).display === 'none');
    const ficha = enDashboard && !!nav?.querySelector(':scope > .pantalla-boton:not(.juntar-mas)');
    const detalle = enDashboard && !ficha && !!v?.querySelector('.proy-dos.viendo-detalle #proy-det > .det-cab, .tareas-dos.viendo-detalle #tarea-lado > .det-cab');
    clase('enfoque', ficha || detalle);
    clase('enfoque-detalle', detalle);
    if (!ficha && !detalle) clase('barra-escondida', false);
}

function deshacer(): void {
    // (sin escribir lo que ya está así: ver arriba)
    for (const c of ['banda-junta', 'enfoque', 'enfoque-detalle', 'barra-escondida']) clase(c, false);
    for (const v of ['--banda-izq', '--banda-der']) if (document.body.style.getPropertyValue(v)) document.body.style.removeProperty(v);
    for (const e of document.querySelectorAll<HTMLElement>('.fuera')) if (e.closest('.pantalla-barra, .casillas, .teclas')) e.classList.remove('fuera');
    for (const m of document.querySelectorAll<HTMLElement>(`.${MAS}`)) if (!m.hidden) m.hidden = true;
}

/** Rehace todo: juntar la banda y desbordar cada fila. */
export function acomodar(): void {
    if (!telefono()) { deshacer(); return; }
    enfocar();
    juntarBanda();
    for (const f of FILAS) {
        for (const fila of document.querySelectorAll<HTMLElement>(f.sel)) desbordar(fila, f.piezas(fila), masDe(fila, f));
    }
    // una barra que dejó de estar junta: sus botones, todos
    for (const fila of document.querySelectorAll<HTMLElement>('nav.pantalla-barra')) {
        if (fila.matches(FILAS[0].sel) || fila.matches(FILAS[1].sel)) continue;
        for (const p of fila.querySelectorAll<HTMLElement>('.fuera')) p.classList.remove('fuera');
        const m = fila.querySelector<HTMLElement>(`:scope > .${MAS}`);
        if (m && !m.hidden) m.hidden = true;
    }
}

// ── al bajar leyendo, la fila de arriba se esconde ────────────────────────────────

/** Lo que hay que bajar de corrido para esconderla, y subir para que vuelva (px): un temblor del dedo no la mueve. */
const BAJAR = 24, SUBIR = 12;
let ultimo = 0, recorrido = 0;

/** Al correr lo que se lee (la pantalla del dashboard), en el enfoque: bajando, la fila de arriba se va; subiendo un poco,
 *  o cerca de arriba, vuelve. Fuera del enfoque, nada. */
export function seguirScroll(el: HTMLElement): void {
    const b = document.body;
    const y = el.scrollTop;
    const d = y - ultimo;
    ultimo = y;
    // (en el detalle de un proyecto, la de arriba es la suya, con cómo va y sus pestañas: se queda)
    if (!b.classList.contains('enfoque') || b.classList.contains('enfoque-detalle')) { recorrido = 0; clase('barra-escondida', false); return; }
    // cerca de arriba, siempre a la vista; lo que no se puede correr (todo cabe), también
    if (y < 48 || el.scrollHeight - el.clientHeight < 96) { recorrido = 0; clase('barra-escondida', false); return; }
    // en la misma dirección se suma; al cambiar, se cuenta de nuevo
    recorrido = Math.sign(d) === Math.sign(recorrido) ? recorrido + d : d;
    if (recorrido > BAJAR) clase('barra-escondida', true);
    else if (recorrido < -SUBIR) clase('barra-escondida', false);
}

let pedido = 0;
let mirando: MutationObserver | undefined;
/** En el cuadro siguiente, una vez aunque se pida muchas. Lo que cambió `acomodar` no pide otra vez: no lo cambió la página. */
function pedir(): void {
    if (pedido) return;
    pedido = requestAnimationFrame(() => { pedido = 0; acomodar(); mirando?.takeRecords(); });
}

/** Empieza a mirar la página. */
export function montar(): void {
    if (typeof MutationObserver === 'undefined') return;
    const marcos = document.getElementById('marcos');
    const banda = document.getElementById('banda');
    const mo = mirando = new MutationObserver(pedir);
    if (marcos) mo.observe(marcos, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    if (banda) mo.observe(banda, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(pedir).observe(document.body);
    // lo que corre es la pantalla del dashboard (una sección de #vistas): el scroll no sube, se mira en captura
    document.addEventListener('scroll', ev => {
        const t = ev.target;
        if (t instanceof HTMLElement && t.classList.contains('v-dia')) seguirScroll(t);
    }, { capture: true, passive: true });
    pedir();
}
