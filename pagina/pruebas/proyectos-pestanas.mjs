// Prueba de la cabecera de proyectos (vistas/dashboard/proyectos.ts, `cabecera`; panel.ts, `pintar`; componentes/pantalla.ts):
// tres filas, de arriba abajo, con el dashboard de verdad en un DOM (happy-dom), y solo con clics, sin una tecla:
//
// · la del título, «proyectos», con volver a leer y nada más;
// · las pestañas, una por tipo, con el ícono y el nombre que da el modo; un clic cambia de tipo;
// · la fila de lo que se ve del abierto: las vistas a la izquierda (la lista, la tabla extendida y el gantt, estos dos solo en
//   los tipos que se muestran como proyectos), marcada la que se ve, y las acciones a la derecha (agrupar, columnas, filtros);
// · con el gantt abierto (un módulo que va dentro de proyectos) siguen las pestañas y la fila, con el gantt marcado;
// · lo elegido (el tipo, la tabla, el gantt) se recuerda al recargar;
// · ir a una unidad desde otra pantalla abre la pestaña de su tipo.
// Corre en Node: npm run prueba:proyectos-pestanas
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'proyectos-pestanas-')), 'panel.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement',
    'HTMLIFrameElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver',
    'requestAnimationFrame', 'cancelAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'navigator', 'location', 'history'])
    if (w[k] !== undefined) try { globalThis[k] = k === 'window' ? w : w[k]; } catch { /* de solo lectura en Node: queda el suyo */ }
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
globalThis.getComputedStyle = w.getComputedStyle.bind(w);

// ── telar, de mentira: tres tipos (proyectos, negocios, iniciativas), sus unidades y un módulo que va dentro de proyectos ──
const TIPOS = [{ clave: 'obras', nombre: 'obras', icono: 'planeta', forma: 'proyectos' }, { clave: 'ventas', nombre: 'por cerrar', icono: 'etiqueta', forma: 'negocios' },
    { clave: 'ideas', nombre: 'ideas', icono: '', forma: 'iniciativas' }];
const unidad = (ruta, lista, arquetipo, estado = 'en ejecución') => ({ ruta, nombre: ruta.split('/').pop(), direccion: `proyecto:${ruta}`, arquetipo, lista, estado, mundo: '' });
const PROYECTOS = { proyectos: [unidad('casa/obras/faro', 'obras', 'proyecto'), unidad('casa/obras/molino', 'obras', 'proyecto'),
    unidad('casa/ventas/imprenta', 'ventas', 'negocio', 'negociación'), unidad('casa/ideas/compost', 'ideas', 'mejora', 'idea')], listas: TIPOS, areas: [], fallas: [], campos: {} };
const GANTT = { clave: 'gantt', nombre: 'gantt', color: '', dentro: 'proyectos' };
const PAGINA_GANTT = { titulo: 'gantt', bloques: [{ texto: 'las barras de los proyectos en el tiempo' }] };
globalThis.fetch = async (url, o = {}) => {
    const ruta = decodeURIComponent(String(url)).replace(/^\/api/, '').split('?')[0];
    const si = (x) => new w.Response(JSON.stringify(x), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (o.method && o.method !== 'GET') return si({});
    if (ruta === '/config') return si({ bloques: [GANTT], atajos: [], dashboard: { orden: [], ocultas: [] }, columnas: {}, agrupar: {}, filtros: {} });
    if (ruta === '/proyectos') return si(JSON.parse(JSON.stringify(PROYECTOS)));
    if (ruta === '/bloques/gantt') return si(PAGINA_GANTT);
    return si({});
};

await build({
    stdin: { contents: "export { Dashboard } from './vistas/dashboard/panel'; export * as LP from './web/proyectos-lista';", resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'error', loader: { '.css': 'text' },
});
const { Dashboard, LP } = require(outfile);
const dormir = (ms = 30) => new Promise(r => setTimeout(r, ms));
/** Hasta que se cumpla (lo que se pide llega en promesas encadenadas): sin un sleep fijo. */
async function hasta(f, que) {
    for (let i = 0; i < 200; i++) { if (f()) return; await dormir(10); }
    assert.fail(`no llegó: ${que}`);
}

let raiz;
/** La página recién cargada: otro dashboard, con lo que el navegador recuerda, abierto en proyectos (lo que hace la fila de la
 *  barra de hilos, o retomar la pestaña que se miraba al recargar). */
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
const clic = el => { assert.ok(el, 'lo que se aprieta está'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
/** Los botones del título, las pestañas (* la abierta) y la fila (* la vista que se ve; | entre las vistas y las acciones). */
const titulo = () => [...raiz.querySelectorAll('#barra-dia > .pantalla-barra .pantalla-boton')].map(b => b.dataset.accion);
const nombre = () => q('#barra-dia > .pantalla-barra .pantalla-nombre')?.textContent;
const pestanas = () => [...raiz.querySelectorAll('#barra-dia > .pantalla-pestanas .pestana')].map(p => p.dataset.valor + (p.classList.contains('si') ? '*' : ''));
const fila = () => [...raiz.querySelectorAll('#barra-dia > .pantalla-fila .pantalla-vistas .pantalla-boton')].map(b => b.dataset.valor + (b.classList.contains('si') ? '*' : ''))
    .concat('|', [...raiz.querySelectorAll('#barra-dia > .pantalla-fila .pantalla-acciones .pantalla-boton')].map(b => b.dataset.accion));
const pestana = v => q(`#barra-dia > .pantalla-pestanas .pestana[data-valor="${v}"]`);
const vista = v => q(`#barra-dia > .pantalla-fila .pantalla-vista[data-valor="${v}"]`);
const ACCIONES = ['proy-agrupar', 'proy-columnas', 'proy-filtros'];

// ── 1. las tres filas, en la pantalla de proyectos ──
localStorage.clear();
await cargar();
assert.equal(nombre(), 'proyectos', 'el título');
assert.deepEqual(titulo(), ['refrescar'], 'en la fila del título, solo volver a leer');
assert.deepEqual(pestanas(), ['obras*', 'ventas', 'ideas'], 'una pestaña por tipo, el primero abierto');
assert.deepEqual([...raiz.querySelectorAll('#barra-dia .pestana .pestana-nombre')].map(x => x.textContent), ['obras', 'por cerrar', 'ideas'], 'con el nombre que da el modo');
assert.ok(pestana('obras').querySelector('.pestana-icono').textContent, 'y su ícono');
assert.deepEqual(fila(), ['lista*', 'tabla', 'bloque:gantt', '|', ...ACCIONES], 'las vistas, la lista marcada; después, las acciones');
assert.equal(q('.proy-dos').dataset.vista, 'proyectos', 'debajo, la lista');
assert.ok(q('.proy-lista > .buscador-barra #buscar-p'), 'con su buscador arriba');

// ── 2. cambiar de pestaña ──
clic(pestana('ventas'));
await hasta(() => pestanas()[1] === 'ventas*', 'la pestaña de ventas');
assert.deepEqual(fila(), ['lista*', 'tablero', '|', ...ACCIONES], 'en los negocios, sin tabla ni gantt: con el tablero, por su etapa');
assert.equal(q('.proy-dos').dataset.vista, 'negocios');
assert.deepEqual(titulo(), ['refrescar']);
clic(pestana('ideas'));
await hasta(() => pestanas()[2] === 'ideas*', 'la pestaña de ideas');
assert.equal(q('.proy-dos').dataset.vista, 'iniciativas');
clic(pestana('obras'));
await hasta(() => pestanas()[0] === 'obras*', 'de vuelta en obras');

// ── 3. la tabla y el gantt, en la fila ──
clic(vista('tabla'));
await hasta(() => q('.proy-dos.extendida'), 'la tabla extendida');
assert.deepEqual(fila(), ['lista', 'tabla*', 'bloque:gantt', '|', ...ACCIONES], 'la tabla, marcada');
clic(vista('bloque:gantt'));
await hasta(() => raiz.textContent.includes('las barras de los proyectos en el tiempo'), 'el gantt');
assert.ok(!q('.proy-dos'), 'el gantt en lugar de la lista');
assert.deepEqual([nombre(), titulo()], ['proyectos', ['refrescar']], 'con el gantt, el título sigue siendo proyectos, con volver a leer');
assert.deepEqual(pestanas(), ['obras*', 'ventas', 'ideas'], 'y las pestañas');
assert.deepEqual(fila(), ['lista', 'tabla', 'bloque:gantt*', '|'], 'y la fila, con el gantt marcado (agrupar y los demás son de la lista)');

// ── 4. lo elegido se recuerda al recargar ──
await cargar();
await hasta(() => raiz.textContent.includes('las barras de los proyectos en el tiempo'), 'recargada, el gantt');
assert.deepEqual([pestanas()[0], fila()[2]], ['obras*', 'bloque:gantt*'], 'recargada: el gantt, en obras');
clic(vista('tabla'));
await hasta(() => q('.proy-dos.extendida'), 'del gantt a la tabla');
await cargar();
assert.ok(q('.proy-dos.extendida'), 'recargada: la tabla');
assert.deepEqual(fila().slice(0, 3), ['lista', 'tabla*', 'bloque:gantt']);
clic(pestana('ventas'));
await hasta(() => q('.proy-dos')?.dataset.vista === 'negocios', 'ventas');
await cargar();
assert.deepEqual([pestanas()[1], q('.proy-dos').dataset.vista], ['ventas*', 'negocios'], 'recargada: el tipo');
clic(pestana('obras'));
await hasta(() => q('.proy-dos.extendida'), 'en obras, la tabla que se tenía');
clic(vista('lista'));
await hasta(() => q('.proy-dos') && !q('.proy-dos.extendida'), 'la lista');
await cargar();
assert.deepEqual([pestanas()[0], fila()[0]], ['obras*', 'lista*'], 'recargada: la lista de obras');

// ── 5. ir a una unidad desde otra pantalla (la acción que manda un enlace a ella) abre la pestaña de su tipo ──
const d = await cargar();
await d.accion('proy-ir', 'casa/ventas/imprenta');
await hasta(() => q('.proy-dos')?.dataset.vista === 'negocios', 'la pestaña de la unidad');
assert.deepEqual(pestanas(), ['obras', 'ventas*', 'ideas'], 'su pestaña, abierta');

console.log('proyectos-pestanas: la cabecera de proyectos en tres filas, con clics, y lo elegido se recuerda al recargar');
process.exit(0);
