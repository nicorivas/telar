// Prueba de la lista de productos (vistas/dashboard/productos-lista.ts) en la pantalla de proyectos (proyectos.ts), con el
// dashboard de verdad en un DOM (happy-dom) y solo con clics:
//
// · un tipo de forma «productos» es una pestaña más, con su lista y su tabla a lo ancho (▦), sin el gantt;
// · la lista, de fábrica agrupada por tipo de producto, con las columnas de `telar productos` (lo usan, ideas) y el campo de
//   estado de su arquetipo, que se cambia en su celda;
// · el detalle de un producto suma lo que lo usa (por arquetipo), sus repositorios y sus ideas (por estado); un clic en lo
//   que lo usa lo abre en su pestaña;
// · la tabla, con su tipo y sus repositorios;
// · si `telar productos` no contesta, la lista se ve igual y el detalle lo dice.
// Corre en Node: npm run prueba:productos-lista
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const require = createRequire(import.meta.url);
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'productos-lista-')), 'panel.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement',
    'HTMLIFrameElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver',
    'requestAnimationFrame', 'cancelAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'navigator', 'location', 'history'])
    if (w[k] !== undefined) try { globalThis[k] = k === 'window' ? w : w[k]; } catch { /* de solo lectura en Node: queda el suyo */ }
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
globalThis.getComputedStyle = w.getComputedStyle.bind(w);

// ── telar, de mentira: obras (proyectos) y lo que se vende (productos), con dos tipos de producto ──
const TIPOS = [{ clave: 'obras', nombre: 'obras', icono: '', forma: 'proyectos' }, { clave: 'vende', nombre: 'lo que se vende', icono: '', forma: 'productos' }];
const unidad = (ruta, lista, arquetipo, o = {}) => ({ ruta, nombre: o.nombre ?? ruta.split('/').pop(), direccion: `proyecto:${ruta}`, arquetipo, lista, mundo: '', ...o });
const ESTADO = { tipo: 'lista', nombre: 'estado', en: '{frontmatter:estado}', valores: [{ valor: 'piloto' }, { valor: 'vigente' }, { valor: 'retirado' }] };
// el área: la de un servicio sale de su carpeta (telar ya la entrega leída, «datos» → Datos) y no se cambia; la de un producto,
// de su frontmatter. Las dos son el mismo filtro
const AREAS = [{ valor: 'Datos' }, { valor: 'Obras' }];
const AREA_CARPETA = { tipo: 'lista', nombre: 'área', en: '{ruta:-2}', valores: AREAS, sinonimos: { datos: 'Datos' } };
const AREA_ESCRITA = { tipo: 'lista', nombre: 'área', en: '{frontmatter:area}', abierta: true, valores: AREAS };
const DE_CARPETA = { area: 'sale de su carpeta: se ve, no se cambia' };
const PROYECTOS = { proyectos: [
    unidad('casa/obras/faro', 'obras', 'proyecto', { estado: 'en ejecución' }),
    unidad('casa/servicios/datos/vigia', 'vende', 'servicio', { nombre: 'Vigía de mercado', producto: 'servicios', version: 'v1', valores: { estado: 'piloto', area: 'Datos' }, bloqueados: DE_CARPETA }),
    unidad('casa/servicios/datos/tablero', 'vende', 'servicio', { nombre: 'Tablero', producto: 'servicios', version: 'v1', valores: { estado: 'vigente', area: 'Datos' }, bloqueados: DE_CARPETA }),
    unidad('casa/productos/observatorio', 'vende', 'producto', { nombre: 'Observatorio de entorno', producto: 'productos', version: 'v1', valores: { area: 'Obras' } }),
], listas: TIPOS, areas: [], fallas: [], campos: { servicio: { estado: ESTADO, area: AREA_CARPETA }, producto: { area: AREA_ESCRITA } } };
const usa = (ruta, nombre, campo, tareas) => ({ ruta, direccion: `proyecto:${ruta}`, nombre, campo, tareas });
const idea = (id, titulo, estado, producto) => ({ id, direccion: `idea:${producto}/${id}`, producto, titulo, estado, campos: {}, tareas: [], archivo: `${producto}/backlog/${id}.md` });
const producto = (ruta, tipo, arquetipo, titulo, o = {}) => ({ ruta, direccion: `proyecto:${ruta}`, repo: '', arquetipo, tipo, titulo, campos: {}, ideas: [], repositorios: [], apuntan: {}, ...o });
const PRODUCTOS = { declaraciones: [
    { repo: '', arquetipo: 'servicio', nombre: 'servicios', campos: { area: '{ruta:-2}' }, ideas: { estados: ['idea', 'evaluando', 'priorizada', 'en-curso', 'lanzada', 'descartada'], backlog: ['idea', 'evaluando'], tablero: ['priorizada', 'en-curso', 'lanzada'] } },
    { repo: '', arquetipo: 'producto', nombre: 'productos', campos: {}, ideas: { estados: ['idea', 'evaluando', 'priorizada', 'en-curso', 'lanzada', 'descartada'], backlog: ['idea', 'evaluando'], tablero: ['priorizada', 'en-curso', 'lanzada'] } },
], productos: [
    producto('casa/servicios/datos/vigia', 'servicios', 'servicio', 'Vigía de mercado', { campos: { area: 'datos' },
        apuntan: { proyecto: [usa('casa/obras/faro', 'faro', 'producto', 2)], negocio: [usa('casa/ventas/molino', 'Molino', 'producto', 0)] },
        ideas: [idea('alertas', 'Alertas por correo', 'idea', 'casa/servicios/datos/vigia'), idea('mapa', 'Mapa de señales', 'priorizada', 'casa/servicios/datos/vigia'),
            idea('viejo', 'Informe impreso', 'descartada', 'casa/servicios/datos/vigia'), idea('ya', 'Resumen semanal', 'lanzada', 'casa/servicios/datos/vigia')],
        repositorios: [{ nombre: 'vigia', ruta: 'clones/vigia', montado: true, remoto: 'https://git.example.org/acme/vigia', abre: 'carpeta' },
            { nombre: 'radar', ruta: '', montado: false, remoto: 'https://git.example.org/acme/radar', abre: 'remoto' }] }),
    producto('casa/servicios/datos/tablero', 'servicios', 'servicio', 'Tablero', { campos: { area: 'datos' } }),
    producto('casa/productos/observatorio', 'productos', 'producto', 'Observatorio de entorno'),
], fallas: [] };
let productosContesta = true;
const pedidos = [];
globalThis.fetch = async (url, o = {}) => {
    const ruta = decodeURIComponent(String(url)).replace(/^\/api/, '').split('?')[0];
    pedidos.push(`${o.method ?? 'GET'} ${ruta}`);
    const si = (x, status = 200) => new w.Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } });
    if (o.method && o.method !== 'GET') return si({});
    if (ruta === '/config') return si({ bloques: [{ clave: 'gantt', nombre: 'gantt', color: '', dentro: 'proyectos' }], atajos: [], dashboard: { orden: [], ocultas: [] }, columnas: {}, agrupar: {}, filtros: {} });
    if (ruta === '/proyectos') return si(JSON.parse(JSON.stringify(PROYECTOS)));
    if (ruta === '/productos') return productosContesta ? si(JSON.parse(JSON.stringify(PRODUCTOS))) : si({ detail: 'se cayó' }, 500);
    return si({});
};

await build({
    stdin: { contents: "export { Dashboard } from './vistas/dashboard/panel'; export * as LP from './web/proyectos-lista';", resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'error', loader: { '.css': 'text' },
});
const { Dashboard, LP } = require(outfile);
const dormir = (ms = 30) => new Promise(r => setTimeout(r, ms));
async function hasta(f, que) {
    for (let i = 0; i < 200; i++) { if (f()) return; await dormir(10); }
    assert.fail(`no llegó: ${que}`);
}

let raiz;
async function cargar() {
    raiz?.remove();
    raiz = document.createElement('div');
    raiz.className = 'v-dia';
    document.body.appendChild(raiz);
    LP.olvidar();
    const d = new Dashboard();
    d.donde = () => raiz;
    await d.irAPestana('proyectos');
    await hasta(() => q('#barra-dia .pantalla-fila'), 'la cabecera de proyectos');
    await dormir(60);
    return d;
}
const q = s => raiz.querySelector(s);
const qs = s => [...raiz.querySelectorAll(s)];
const clic = el => { assert.ok(el, 'lo que se aprieta está'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
const pestanas = () => qs('#barra-dia > .pantalla-pestanas .pestana').map(p => p.dataset.valor + (p.classList.contains('si') ? '*' : ''));
const fila = () => qs('#barra-dia > .pantalla-fila .pantalla-vistas .pantalla-boton').map(b => b.dataset.valor + (b.classList.contains('si') ? '*' : ''));
const pestana = v => q(`#barra-dia > .pantalla-pestanas .pestana[data-valor="${v}"]`);
const vista = v => q(`#barra-dia > .pantalla-fila .pantalla-vista[data-valor="${v}"]`);
const filaDe = ruta => q(`#proyectos .proy[data-valor="${ruta}"]`);
const celda = (ruta, col) => filaDe(ruta)?.querySelector(`[data-col="${col}"]`);

// ── 1. una pestaña más, con su lista y su tabla, sin el gantt ──
localStorage.clear();
await cargar();
// y la de las ideas de los productos (pruebas/ideas.mjs), al leer telar productos
await hasta(() => pestanas().length === 3, 'la pestaña de las ideas');
assert.deepEqual(pestanas(), ['obras*', 'vende', '~ideas']);
clic(pestana('vende'));
await hasta(() => q('.proy-dos')?.dataset.vista === 'productos', 'la pestaña de productos');
assert.deepEqual(fila(), ['lista*', 'tabla', 'tablero'], 'la lista, la tabla y el tablero; el gantt es de los proyectos');
assert.match(q('#barra-dia [data-accion="proy-agrupar"]').title, /por tipo de producto/, 'agrupada por tipo de producto');

// ── 2. la lista: por tipo, con lo que dice telar productos ──
await hasta(() => celda('casa/servicios/datos/vigia', 'usan')?.textContent === '2', 'lo que dice telar productos');
assert.deepEqual(qs('#proyectos .proy-sec-cab').map(c => c.dataset.sec), ['prod:servicios', 'prod:productos'], 'una sección por tipo, en el orden de sus declaraciones');
assert.deepEqual(qs('#proyectos .proy').map(f => f.dataset.valor), ['casa/servicios/datos/tablero', 'casa/servicios/datos/vigia', 'casa/productos/observatorio']);
assert.equal(celda('casa/servicios/datos/vigia', 'ideas').textContent, '2', 'las ideas abiertas: sin la lanzada ni la descartada');
assert.match(celda('casa/servicios/datos/vigia', 'usan').title, /proyecto: faro\nnegocio: Molino/, 'en su globo, quiénes');
assert.ok(celda('casa/servicios/datos/vigia', 'campo:estado').querySelector('.celda'), 'el estado de su arquetipo, que se cambia en su celda');
assert.equal(celda('casa/productos/observatorio', 'campo:estado').textContent, '', 'el que no lo declara, en blanco');
assert.ok(qs('.encabezado [data-col="usan"], .encabezado .col-p').length, 'con su encabezado');
assert.ok(q('.proy-lista .filtros-grupo[data-grupo="campo.estado"]'), 'su estado filtra: no tiene secciones por estado');
assert.equal(filaDe('casa/servicios/datos/vigia').dataset.fEstado, 'piloto');
// el área filtra con sus dos fuentes: la carpeta de los servicios y el frontmatter del producto
const opsArea = qs('.proy-lista .filtros-grupo[data-grupo="campo.area"] .filtros-op').map(b => b.textContent.trim());
assert.deepEqual(opsArea, ['Datos 2', 'Obras 1'], 'el filtro área junta la carpeta de los servicios y el frontmatter del producto');
assert.equal(filaDe('casa/servicios/datos/vigia').dataset.fArea, 'Datos');
assert.equal(filaDe('casa/productos/observatorio').dataset.fArea, 'Obras');

// ── 3. el detalle de un producto ──
clic(filaDe('casa/servicios/datos/vigia').querySelector('[data-accion="proy-sel"]') ?? filaDe('casa/servicios/datos/vigia'));
await hasta(() => q('#proy-det .det-cab'), 'su detalle');
const secs = () => qs('#proy-det [data-pane="resumen"] h2.sec').map(h => h.firstChild.textContent.trim());
await hasta(() => secs().includes('lo usan'), 'lo que lo usa');
assert.deepEqual(secs().filter(s => ['lo usan', 'repositorios', 'ideas'].includes(s)), ['lo usan', 'repositorios', 'ideas']);
const usan = qs('#proy-det .usa-producto');
assert.deepEqual(usan.map(u => u.querySelector('.item-titulo, .titulo')?.textContent ?? u.textContent).map(t => t.trim().replace(/\s*\d+$/, '')), ['faro', 'Molino']);
assert.deepEqual(qs('#proy-det .det-sub').map(h => h.firstChild.textContent.trim()).slice(0, 2), ['proyecto', 'negocio'], 'por arquetipo');
assert.deepEqual(qs('#proy-det .repo-producto').map(r => JSON.parse(r.querySelector('[data-accion="prod-repo"]').dataset.valor)[0]), ['carpeta', 'remoto'],
    'un repositorio aquí abre su carpeta; uno que no, su página');
assert.ok(q('#proy-det .det-mas[data-k="ideas-descartadas"]'), 'las descartadas, plegadas');
assert.equal(qs('#proy-det .idea-producto').length, 4);
// lo que lo usa, en su pestaña
clic(usan[0].querySelector('[data-accion="prod-usa"]') ?? usan[0]);
await hasta(() => pestanas()[0] === 'obras*' && q('#proy-det .det-cab')?.dataset.mismo === 'casa/obras/faro', 'faro, en obras');

// ── 4. la tabla ──
clic(pestana('vende'));
await hasta(() => q('.proy-dos')?.dataset.vista === 'productos', 'de vuelta en productos');
clic(vista('tabla'));
await hasta(() => q('.proy-dos.extendida[data-vista="productos"]'), 'la tabla de productos');
assert.ok(q('#proyectos .tabla-fila.producto'), 'filas de su grilla');
assert.equal(celda('casa/servicios/datos/vigia', 'tipo-producto').textContent, 'servicios');
assert.equal(celda('casa/servicios/datos/vigia', 'repositorios').textContent, 'vigia, radar');
clic(vista('lista'));
await hasta(() => q('.proy-dos') && !q('.proy-dos.extendida'), 'la lista');

// ── 5. sin telar productos ──
productosContesta = false;
await cargar();
await hasta(() => q('.proy-dos')?.dataset.vista === 'productos', 'recargada, en productos');
assert.equal(qs('#proyectos .proy').length, 3, 'la lista se ve igual');
clic(filaDe('casa/productos/observatorio').querySelector('[data-accion="proy-sel"]') ?? filaDe('casa/productos/observatorio'));
await hasta(() => q('#proy-det .falla'), 'el detalle dice que no pudo');
assert.match(q('#proy-det .falla').textContent, /no se pudo leer lo que lo usa/);

console.log('productos-lista: una pestaña más, con su lista, su tabla y lo de cada producto en su detalle');
process.exit(0);
