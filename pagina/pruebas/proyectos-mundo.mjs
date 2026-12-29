// Prueba de la pantalla de proyectos con dos mundos (vistas/dashboard/proyectos.ts), con el dashboard de verdad en un DOM
// (happy-dom), y solo con clics, sin una tecla. Con un mundo puesto, lo de otro mundo no se ve, no se cuenta y no se
// nombra:
//
// · con personal puesto, la pestaña muestra solo lo personal y lo sin clasificar (las filas, la tabla, el tablero, las
//   ideas y los filtros de arriba, que cuentan lo del mundo puesto), y nada dice que haya algo de trabajo;
// · buscando algo que solo está en trabajo, no se encuentra, y no se dice dónde está;
// · los tipos que solo tienen unidades de trabajo no tienen pestaña;
// · un producto que se ve no nombra ni cuenta lo de trabajo que lo usa;
// · el detalle abierto de uno de otro mundo se cierra al cambiar de mundo; con ambos, todo.
// Corre en Node: npm run prueba:proyectos-mundo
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'proyectos-mundo-')), 'panel.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement',
    'HTMLIFrameElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver',
    'requestAnimationFrame', 'cancelAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'navigator', 'location', 'history'])
    if (w[k] !== undefined) try { globalThis[k] = k === 'window' ? w : w[k]; } catch { /* de solo lectura en Node: queda el suyo */ }
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
globalThis.getComputedStyle = w.getComputedStyle.bind(w);

// ── telar, de mentira: las obras de los dos mundos (una de trabajo, cerrada), las ventas solo de trabajo, y dos productos con ideas ──
const TIPOS = [{ clave: 'obras', nombre: 'obras', icono: 'planeta', forma: 'proyectos' }, { clave: 'ventas', nombre: 'por cerrar', icono: 'etiqueta', forma: 'negocios' },
    { clave: 'productos', nombre: 'productos', icono: 'paquete', forma: 'productos' }];
const unidad = (ruta, lista, arquetipo, mundo, estado = 'en ejecución') => ({ ruta, nombre: ruta.split('/').pop(), direccion: `proyecto:${ruta}`, arquetipo, lista, estado, mundo });
const PROYECTOS = { proyectos: [
    unidad('casa/obras/faro', 'obras', 'proyecto', 'personal'), unidad('casa/obras/huerto', 'obras', 'proyecto', 'personal'),
    unidad('casa/obras/cometa', 'obras', 'proyecto', ''),
    unidad('casa/obras/molino', 'obras', 'proyecto', 'trabajo'), unidad('casa/obras/puente', 'obras', 'proyecto', 'trabajo'),
    unidad('casa/obras/torre', 'obras', 'proyecto', 'trabajo', 'cerrado'),
    unidad('casa/ventas/imprenta', 'ventas', 'negocio', 'trabajo', 'negociación'),
    { ...unidad('casa/productos/vela', 'productos', 'producto', 'personal'), producto: 'producto' },
    { ...unidad('casa/productos/grua', 'productos', 'producto', 'trabajo'), producto: 'producto' }], listas: TIPOS, areas: [], fallas: [], campos: {} };
const usa = (ruta) => ({ ruta, direccion: `proyecto:${ruta}`, nombre: ruta.split('/').pop(), campo: 'producto', tareas: 0 });
const idea = (id, titulo) => ({ id, direccion: `idea:${id}`, titulo, estado: 'nueva', campos: {}, valores: {}, cuerpo: '', tareas: [], version: '' });
const producto = (ruta, titulo, ideas, apuntan) => ({ ruta, direccion: `proyecto:${ruta}`, repo: '', arquetipo: 'producto', tipo: 'producto', titulo, campos: {},
    ideas, repositorios: [], apuntan });
const PRODUCTOS = { declaraciones: [{ repo: '', arquetipo: 'producto', nombre: 'producto', campos: {}, ideas: { estados: ['nueva', 'lanzada', 'descartada'],
    backlog: ['nueva'], tablero: ['nueva', 'lanzada'] } }], productos: [
    producto('casa/productos/vela', 'Vela', [idea('vela/pabilo', 'Pabilo largo')], { proyecto: [usa('casa/obras/faro'), usa('casa/obras/puente')] }),
    producto('casa/productos/grua', 'Grúa', [idea('grua/gancho', 'Gancho doble')], {})], fallas: [] };
globalThis.fetch = async (url, o = {}) => {
    const ruta = decodeURIComponent(String(url)).replace(/^\/api/, '').split('?')[0];
    const si = (x) => new w.Response(JSON.stringify(x), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (o.method && o.method !== 'GET') return si({});
    if (ruta === '/config') return si({ bloques: [], atajos: [], dashboard: { orden: [], ocultas: [] }, columnas: {}, agrupar: {}, filtros: {} });
    if (ruta === '/proyectos') return si(JSON.parse(JSON.stringify(PROYECTOS)));
    if (ruta === '/productos') return si(JSON.parse(JSON.stringify(PRODUCTOS)));
    return si({});
};

await build({
    stdin: { contents: "export { Dashboard } from './vistas/dashboard/panel'; export * as LP from './web/proyectos-lista'; export * as mundo from './web/mundo';", resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'error', loader: { '.css': 'text' },
});
const { Dashboard, LP, mundo } = require(outfile);
const dormir = (ms = 30) => new Promise(r => setTimeout(r, ms));
async function hasta(f, que) {
    for (let i = 0; i < 200; i++) { if (f()) return; await dormir(10); }
    assert.fail(`no llegó: ${que}`);
}

// los dos mundos, sin horario; personal puesto a mano
mundo.recibir({ mundos: [{ nombre: 'trabajo', color: 'azul', horario: [] }, { nombre: 'personal', color: 'verde', horario: [] }], mundos_fuera: 'trabajo' });
mundo.poner('personal');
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
    await hasta(() => q('#barra-dia .pantalla-fila') && q('#proyectos'), 'la lista de proyectos');
    await dormir(60);
    return d;
}
const q = s => raiz.querySelector(s);
const qs = s => [...raiz.querySelectorAll(s)];
const clic = el => { assert.ok(el, 'lo que se aprieta está'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
const pestanas = () => qs('#barra-dia > .pantalla-pestanas .pestana').map(p => p.dataset.valor);
const vista = v => q(`#barra-dia > .pantalla-fila .pantalla-vista[data-valor="${v}"]`);
/** las filas de la lista (de su mundo), las que se ven */
const deLaLista = () => qs('#proyectos > .proy').filter(f => !f.hidden).map(f => f.dataset.valor.split('/').pop()).sort();
/** nada en la pantalla nombra ni cuenta lo de trabajo (sus unidades, sus ideas, o el mundo) */
const nadaDeTrabajo = que => {
    const html = q('#proyectos') ? raiz.innerHTML : '';
    assert.ok(html, `${que}: hay pantalla`);
    assert.doesNotMatch(html, /trabajo|molino|puente|torre|imprenta|gr[uú]a|gancho|otros? mundos?/i, `${que}: nada de trabajo, ni contado ni nombrado`);
};
const buscar = t => { const i = q('#buscar-p'); i.value = t; i.dispatchEvent(new w.Event('input', { bubbles: true })); };

// ── 1. personal: lo personal y lo sin clasificar, y nada más ──
localStorage.clear();
let d = await cargar();
assert.ok(!pestanas().some(x => /ventas/.test(x ?? '')), 'las ventas son solo de trabajo: sin pestaña');
assert.deepEqual(deLaLista(), ['cometa', 'faro', 'huerto'], 'en la lista, lo personal y lo sin clasificar, nada de trabajo');
assert.ok(!q('.filtros-grupo[data-grupo="ver"]'), 'los filtros de arriba cuentan lo del mundo puesto: la obra cerrada de trabajo no da «ver cerrados»');
nadaDeTrabajo('la lista');

// ── 2. buscar lo que solo está en trabajo: no está, y no se dice dónde está ──
buscar('puente');
assert.deepEqual(deLaLista(), [], 'no se encuentra');
assert.ok(!q('#proyectos-vacio').hidden, 'sin resultados');
nadaDeTrabajo('buscando');
buscar('');
assert.deepEqual(deLaLista(), ['cometa', 'faro', 'huerto']);

// ── 3. la tabla y el tablero ──
clic(vista('tabla'));
await hasta(() => q('.proy-dos.extendida'), 'la tabla');
assert.deepEqual(deLaLista(), ['cometa', 'faro', 'huerto'], 'en la tabla, solo lo personal');
nadaDeTrabajo('la tabla');
if (vista('tablero')) {
    clic(vista('tablero'));
    await hasta(() => q('.proy-dos.con-tablero'), 'el tablero');
    assert.doesNotMatch(raiz.innerHTML, /trabajo|molino|puente|torre/i, 'el tablero, tampoco');
}
clic(vista('lista'));
await hasta(() => q('.proy-dos') && !q('.proy-dos.extendida') && !q('.con-tablero'), 'la lista');

// ── 4. los productos (lo que los usa) y las ideas ──
await hasta(() => pestanas().includes('~ideas') && pestanas().includes('productos'), 'las pestañas de los productos y sus ideas');
const irA = v => clic(qs('#barra-dia > .pantalla-pestanas .pestana').find(p => p.dataset.valor === v));
irA('~ideas');
await hasta(() => q('#proyectos.ideas'), 'las ideas');
assert.match(raiz.innerHTML, /Pabilo largo/, 'la idea del producto personal');
nadaDeTrabajo('las ideas');
irA('productos');
await hasta(() => deLaLista().includes('vela'), 'los productos');
assert.deepEqual(deLaLista(), ['vela'], 'solo el personal');
clic(q('#proyectos > .proy[data-valor="casa/productos/vela"] [data-accion="proy-sel"]') ?? q('#proyectos > .proy[data-valor="casa/productos/vela"]'));
await hasta(() => /lo usan/.test(q('#proy-det').textContent) && q('#proy-det .usa-producto'), 'su detalle');
assert.deepEqual(qs('#proy-det .usa-producto .item-titulo').map(x => x.textContent), ['faro'], 'lo usa faro; lo de trabajo que lo usa, ni se nombra ni se cuenta');
nadaDeTrabajo('el detalle de un producto');

// ── 5. con ambos, todo; y un detalle de otro mundo se cierra al cambiar ──
mundo.poner('');
d = await cargar();
irA('obras');
await hasta(() => deLaLista().length === 5, 'con ambos, todo (menos la cerrada, que se ve con «ver cerrados»)');
clic(q('#proyectos > .proy[data-valor="casa/obras/puente"] [data-accion="proy-sel"]') ?? q('#proyectos > .proy[data-valor="casa/obras/puente"]'));
await hasta(() => /puente/.test(q('#proy-det').textContent), 'el detalle de una de trabajo');
mundo.poner('personal');
d.repintar();
await hasta(() => deLaLista().length === 3, 'de vuelta en personal');
nadaDeTrabajo('con el detalle de una de trabajo abierto, al cambiar de mundo');

console.log('proyectos-mundo: con un mundo puesto, la pantalla de proyectos no muestra, no cuenta y no nombra lo de otro');
process.exit(0);
