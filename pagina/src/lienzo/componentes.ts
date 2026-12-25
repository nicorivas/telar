// Los componentes de telar en el lienzo de un módulo: las pestañas, el buscador y los filtros de la página, para que la
// pestaña de un módulo (un iframe aislado y sin red: docs/contratos.md, «Una página») se vea y se maneje como las de
// telar sin copiarlos. Es el mismo código de la página (componentes/*.ts arman el HTML, web/pestanas-fila.ts y
// web/buscadores.ts lo hacen andar), empaquetado aparte (scripts/navegador.mjs → src/telar/web/lienzo-componentes.js) y
// con sus estilos (→ lienzo-componentes.css). Un lienzo que declara `"componentes": true` los recibe en línea, antes de su
// propio HTML (vistas/dashboard/pagina.ts), con los tokens del tema que se ve; y los usa así:
//
//   const C = window.lienzo.componentes;            // undefined en un telar sin esto: el lienzo dibuja lo suyo
//   cabecera.innerHTML = C.pestanas({ nombre: 'vistas', accion: 'vista', activa: 'backlog', pestanas: [...] })
//       + C.barraBuscar({ placeholder: 'ideas', herramientas: C.filtros({ grupos: [...] }) });
//
// Lo que arman es HTML (las mismas props que en la página: componentes/pestanas.ts, buscador.ts, filtros.ts y, desde la
// versión 4, orden.ts: el grupo que ordena la lista, a la derecha en la barra del buscador). Lo que
// hacen solos, sin que el lienzo lo repita: las pestañas que no caben van al «⋯» al dibujarse y al cambiar el ancho, con
// su teclado (← → Inicio Fin ⏎); el ✕ del buscador lo borra (y avisa con un `input`); el «⋯» y un grupo de filtros
// plegado abren el menú de la casa, que se le pide a la página (`window.lienzo.pedir("opciones")`). Lo demás (qué abre una
// pestaña, qué filtra un filtro, qué busca el buscador) es del lienzo: le llegan los clics con `data-accion` y `data-valor`
// (una pestaña) o `data-id` (`grupo:clave`, un filtro o una opción del orden), como en la página.
//
// Y la prosa (media/css/prosa.css, la de la lectura de un hilo y el visor en modo lectura): `await C.prosa(markdown,
// {ruta})` da el HTML de un documento, dibujado por la página como en el visor (`window.lienzo.pedir("prosa")`: el
// markdown-it de la página, que así no va en cada lienzo), dentro de un `.prosa.prosa-md`. Sus enlaces andan solos: uno
// relativo abre ese archivo en el visor de la página, desde la carpeta de `ruta` (una carpeta, su README); uno a un título
// de la misma página (`#…`) baja hasta él; uno de afuera no se sigue (el lienzo no tiene red) y dice adónde va.
//
// Y los campos editables (desde la versión 3; web/campos.ts y componentes/campo-editable.ts, docs/propuestas/
// campos-editables.md): el lienzo se declara la superficie de sus objetos y dibuja sus campos con `C.campos.detalle`, `fila`
// o `celda`; un clic abre el editor, que la página dibuja junto al valor (`window.lienzo.pedir("editar")`: el menú de la
// casa, con la de ahora marcada, otra persona escrita a mano, la fecha leída de lo escrito), y lo elegido se guarda con
// `window.lienzo.pedir("campo")` (con permiso: `[permisos] ordenes = ["campo"]`), con cómo va, la línea de cambio y
// deshacer por 8 segundos, como en la página:
//
//   C.campos.usar({ objeto: d => ({ direccion: d, titulo, version, editables }), poner: (d, campo, valor, version) => …,
//                   repintar: () => pintar() }, { avisar: t => … })
//   caja.innerHTML = C.campos.detalle('idea:servicios/taller/I01', ['estado', 'responsable'])
//   pie.innerHTML = C.campos.linea('celda')
//
// Y la barra de mensaje (desde la versión 5; lienzo/mensaje.ts): la de la casa para escribir, sin destino (el lienzo ya
// sabe adónde manda lo escrito), con lo que hace sola (crecer, ⏎ envía y ⇧⏎ es una línea nueva, enviar con su ícono, el
// alto táctil en el teléfono); lo escrito le llega al lienzo en el evento `mensaje-enviar`:
//
//   pie.innerHTML = C.mensaje({ llave: 'chat', placeholder: 'escribir…' })
//   document.addEventListener('mensaje-enviar', e => mandar(e.detail.texto))   // y después: C.mensajeAjustar(campo)

import { pestanas, pestana } from '../componentes/pestanas';
import { buscador, barraBuscar } from '../componentes/buscador';
import { filtros, marcarFiltros, contarFiltro, leerGrupo } from '../componentes/filtros';
import { orden } from '../componentes/orden';
import { I } from '../web/iconos';
import { acomodar, acomodarTodas, atender as atenderPestanas, marcar, usarMenu } from '../web/pestanas-fila';
import { atender as atenderBuscadores } from '../web/buscadores';
import { unir } from '../rutas';
import * as CE from '../componentes/campo-editable';
import * as WC from '../web/campos';
import { mensaje, ajustar as ajustarMensaje, atender as atenderMensajes } from './mensaje';

/** La versión de lo que se entrega: sube cuando cambia lo que un lienzo puede pedir (no el aspecto). 3: los campos; 4: el
 *  orden; 5: la barra de mensaje; 6: `elegido` (el pie de lo elegido bajo la pestaña de un módulo) y `enlace` (abrir una
 *  dirección web en otra pestaña), que la página atiende sola (vistas/dashboard/pedidos-locales.ts). */
export const VERSION = 6;

/** Una opción del menú de la casa, como la pide el lienzo (vistas/dashboard/pedidos-locales.ts, `opciones`). */
interface Opcion { nombre: string; ayuda?: string; icono?: string; color?: string; apagada?: boolean; marcada?: boolean }

interface Lienzo { pedir?: (orden: string, datos: unknown) => Promise<unknown>; componentes?: unknown }

const lienzo = (): Lienzo | undefined => (window as unknown as { lienzo?: Lienzo }).lienzo;

/** El menú de la casa, pedido a la página bajo `ancla`: el índice de la elegida, o undefined (sin elegir, o un lienzo
 *  que no puede pedir). */
export async function elegir(opciones: Opcion[], ancla: Element, titulo = ''): Promise<number | undefined> {
    const pedir = lienzo()?.pedir;
    if (typeof pedir !== 'function' || !opciones.length) return undefined;
    const r = ancla.getBoundingClientRect();
    try {
        const res = await pedir('opciones', { opciones, titulo, x: Math.round(r.left), y: Math.round(r.bottom) }) as { indice?: unknown } | null;
        return typeof res?.indice === 'number' ? res.indice : undefined;
    } catch { return undefined; }
}

/** Un grupo de filtros plegado: sus opciones en el menú (cada una con su cuenta; la que rige, con la ✓ de la de ahora, y
 *  elegirla la suelta), como en la página (vistas/dashboard/vista.ts, `abrirFiltro`). Elegir una es como apretarla: el
 *  lienzo recibe el clic en su opción, con su `data-id`. */
async function abrirPlegado(g: HTMLElement): Promise<void> {
    const { nombre, opciones } = leerGrupo(g);
    const i = await elegir(opciones.map(o => ({
        nombre: o.nombre, ayuda: [o.cuenta ?? '', o.si ? 'clic: soltarlo' : ''].filter(x => x !== '').join(' · ') || undefined,
        ...(o.si ? { marcada: true } : {}),
    })), g, nombre || g.title);
    if (i !== undefined) g.querySelectorAll<HTMLElement>('.filtros-op')[i]?.click();
}

const esc = (t: string) => t.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Un documento en la prosa de telar: su markdown dibujado por la página (como en el visor), en un `.prosa.prosa-md`
 *  que sabe de qué archivo es (`ruta`, relativa a la raíz: de ahí salen sus enlaces relativos). Un lienzo que no puede
 *  pedir, o si la página no lo dibuja, el texto tal cual en la misma prosa: se lee igual, sin formato. */
export async function prosa(markdown: string, opciones: { ruta?: string } = {}): Promise<string> {
    const base = opciones.ruta ? ` data-base="${esc(opciones.ruta)}"` : '';
    const pedir = lienzo()?.pedir;
    if (typeof pedir === 'function') {
        try {
            const r = await pedir('prosa', { markdown }) as { html?: unknown } | null;
            if (typeof r?.html === 'string') return `<div class="prosa prosa-md"${base}>${r.html}</div>`;
        } catch { /* la página no lo dibujó: el texto tal cual */ }
    }
    return `<div class="prosa prosa-md"${base}><pre style="white-space: pre-wrap">${esc(markdown)}</pre></div>`;
}

/** Lo que es un título de la prosa, para un enlace `#así-se-llama`: sus letras y números, en minúsculas y con guiones. */
const ancla = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-');

/** Adónde lleva un enlace relativo de un documento de `ruta`: el archivo, desde su carpeta (una carpeta, su README). */
export function destinoDe(href: string, ruta: string): string {
    const limpio = decodeURIComponent(href.split('#')[0]);
    const carpeta = ruta.includes('/') ? ruta.slice(0, ruta.lastIndexOf('/')) : '';
    const destino = limpio.startsWith('/') ? limpio : unir(carpeta, limpio);
    return /\/$/.test(limpio) || !/\.[a-z0-9]+$/i.test(destino.split('/').pop() ?? '') ? unir(destino, 'README.md') : destino;
}

/** Un clic en un enlace de la prosa: lo que hace sin que el lienzo lo repita (arriba, en la cabecera). */
function clicEnProsa(e: MouseEvent): void {
    const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('.prosa-md a[href]');
    if (!a || e.defaultPrevented) return;
    e.preventDefault();
    const href = a.getAttribute('href') ?? '';
    if (href.startsWith('#')) {
        const caja = a.closest('.prosa-md')!;
        const buscado = ancla(decodeURIComponent(href.slice(1)));
        const titulo = [...caja.querySelectorAll('h1, h2, h3, h4, h5, h6')].find(h => h.id === href.slice(1) || ancla(h.textContent ?? '') === buscado);
        titulo?.scrollIntoView({ block: 'start' });
        return;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) { a.title = `${href} (afuera: el lienzo no tiene red)`; return; }
    const ruta = a.closest<HTMLElement>('[data-base]')?.dataset.base ?? '';
    const pedir = lienzo()?.pedir;
    if (typeof pedir === 'function') void pedir('abrir', { direccion: `archivo:${destinoDe(href, ruta)}` }).catch(() => undefined);
}

/** Las filas de pestañas ya acomodadas: una nueva (el lienzo repintó su cabecera) se acomoda al aparecer. */
const vistas = new WeakSet<Element>();

function acomodarNuevas(doc: Document): void {
    for (const f of doc.querySelectorAll('.pestanas')) if (!vistas.has(f)) { vistas.add(f); acomodar(f); }
}

/** Pone a andar lo que los componentes hacen solos en `doc`: una vez. */
export function atender(doc: Document = document): void {
    usarMenu(async (opciones, ancla, titulo) => {
        const i = await elegir(opciones.map(o => ({ nombre: o.label, ayuda: o.description, apagada: o.apagada,
            ...(o.icono ? { icono: o.icono } : {}), ...(o.color ? { color: o.color } : {}) })), ancla, titulo);
        return i === undefined ? undefined : opciones[i];
    });
    atenderPestanas(doc);
    atenderBuscadores(doc);
    atenderMensajes(doc);
    doc.addEventListener('click', e => {
        const t = e.target as Element | null;
        // el clic que da `abrirPlegado` en una opción (las de un plegado no reciben el mouse) es del lienzo
        if (!t?.closest || t.closest('.filtros-op')) return;
        const g = t.closest<HTMLElement>('.filtros .filtros-grupo.plegado');
        if (!g) return;
        e.preventDefault(); e.stopPropagation();
        void abrirPlegado(g);
    }, true);
    doc.addEventListener('click', clicEnProsa);
    // lo que el lienzo dibuja después (su cabecera, cada vez que repinta): las pestañas nuevas, acomodadas al aparecer
    new MutationObserver(() => acomodarNuevas(doc)).observe(doc.documentElement, { childList: true, subtree: true });
    acomodarNuevas(doc);
}

/** Guardar un campo desde el lienzo: se lo pide a telar por la página (`campo`), y un error vuelve con su código y lo
 *  que lo acompaña (un 409: lo que dice ahora, su versión y quién), como lo da la API. */
const guardarPorLaPagina: WC.Guardar = async (direccion, campo, valor, version) => {
    const pedir = lienzo()?.pedir;
    if (typeof pedir !== 'function') return { error: 'esta página no puede pedirle a telar: ábrela desde el dashboard' };
    try {
        return { datos: await pedir('campo', { direccion, campo, valor, version }) as WC.Cambiado };
    } catch (e) {
        const x = e as { message?: string; codigo?: number; cuerpo?: Record<string, unknown> };
        return { error: x.message ?? String(e), ...(x.codigo ? { estado: x.codigo } : {}), ...(x.cuerpo ? { cuerpo: x.cuerpo } : {}) };
    }
};

/** El editor de un campo, que dibuja la página junto al valor (`editar`): lo elegido, o undefined. */
const menuDeLaPagina: WC.AbrirMenu = async (c, valor, junto, titulo, _yo, e) => {
    const pedir = lienzo()?.pedir;
    if (typeof pedir !== 'function') return undefined;
    const r = junto instanceof Element ? junto.getBoundingClientRect() : null;
    const punto = r ? { x: Math.round(r.left), y: Math.round(r.bottom) } : junto as { x: number; y: number };
    try {
        const res = await pedir('editar', { editable: e, campo: c.clave, valor, titulo, ...punto }) as { valor?: unknown } | null;
        return typeof res?.valor === 'string' ? res.valor : undefined;
    } catch { return undefined; }
};

/** Los campos editables en el lienzo (web/campos.ts), guardando y eligiendo por la página. */
const campos = {
    /** la superficie: de dónde salen los objetos, dónde poner lo que cambió y cómo repintar; `avisar`, cómo decir una
     *  línea (el porqué de uno que no se cambia) */
    usar: (s: WC.Superficie | null, o: { avisar?: (texto: string) => void } = {}) =>
        WC.usar(s, { guardar: guardarPorLaPagina, menu: menuDeLaPagina, ...(o.avisar ? { avisar: o.avisar } : {}) }),
    fila: WC.fila, detalle: WC.detalle, celda: WC.celda, linea: WC.linea, editar: WC.editar, guardar: WC.guardar,
    deshacer: WC.deshacer, estadoDe: WC.estadoDe, campoDe: WC.campoDe,
    /** las piezas, para dibujar un valor a mano: su HTML, su texto y la señal de una opción */
    valorHtml: CE.valorHtml, valorTexto: CE.valorTexto, desdeEditable: CE.desdeEditable, campos: CE.campos,
    /** una fila «etiqueta · valor» a mano, en la misma grilla: un dato que no se cambia (`campo.soloLectura`: dónde se
     *  cambia) con su valor ya dibujado (`html`) */
    campoFila: CE.campoFila,
};

/** Lo que recibe el lienzo en `window.lienzo.componentes`. */
export const componentes = {
    version: VERSION,
    pestanas, pestana, buscador, barraBuscar, filtros, marcarFiltros, contarFiltro, leerGrupo,
    /** el orden de una lista (versión 4): su ícono padre y sus opciones, cada una un ícono, entre dos cortes; un clic
     *  le llega al lienzo con `data-accion` (`orden-grupo`, o la suya) y `data-id` (`grupo:clave`) */
    orden,
    /** las pestañas: acomodar una fila (o todas) al ancho que tiene, y marcar la abierta sin repintar */
    acomodar: (fila?: Element) => (fila ? acomodar(fila) : acomodarTodas(document)), marcar,
    /** el menú de la casa, para lo que el lienzo quiera elegir con él */
    elegir,
    /** un documento en la prosa de telar (async: lo dibuja la página), con sus enlaces andando */
    prosa,
    /** los íconos de la página (web/iconos.ts), en la letra `telar-iconos` */
    iconos: I,
    /** los campos editables (versión 3): ver arriba */
    campos,
    /** la barra de mensaje (versión 5), sin destino: lo escrito llega en el evento `mensaje-enviar`; `mensajeAjustar`, el
     *  alto y enviar encendido después de cambiar lo escrito a mano */
    mensaje, mensajeAjustar: ajustarMensaje,
};

// al cargarse en el lienzo (el iframe): queda en window.lienzo.componentes y se pone a andar
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const w = window as unknown as { lienzo?: Lienzo };
    w.lienzo ??= {};
    w.lienzo.componentes = componentes;
    atender(document);
}
