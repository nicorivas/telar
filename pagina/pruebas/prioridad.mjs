// Prueba de la prioridad (componentes/prioridad.ts) en los dos lugares donde se ve y se cambia: las unidades de la pantalla
// de proyectos (vistas/dashboard/prioridad-unidad.ts) y los hilos de la barra (vistas/hilos.ts, web/ordenes.ts). Con la página
// de verdad en un DOM (happy-dom) y solo con clics:
//
// · su señal, la de un hilo, en la primera ranura de cada fila, en las cuatro formas; la que no se cambia dice por qué, y un
//   perfil que la apaga no lleva la ranura;
// · un clic en ella abre el menú, con las cuatro y la de ahora marcada, sin elegir la fila; elegir otra la cambia con el
//   pedido de siempre (con su versión) y deja «deshacer»;
// · el orden por prioridad: la más alta arriba, las que no tienen al final;
// · en la tabla es una columna; en el tablero va en la tarjeta y es un campo de sus columnas; en el detalle, junto al estado;
// · en un hilo, el mismo menú, que cambia la suya sin ir a él; el ⋯ la sigue ofreciendo, con la ✓ en la de ahora.
// Corre en Node: npm run prueba:prioridad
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'prioridad-')), 'pagina.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement',
    'HTMLIFrameElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver',
    'requestAnimationFrame', 'cancelAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'navigator', 'location', 'history'])
    if (w[k] !== undefined) try { globalThis[k] = k === 'window' ? w : w[k]; } catch { /* de solo lectura en Node: queda el suyo */ }
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
globalThis.getComputedStyle = w.getComputedStyle.bind(w);

// ── telar, de mentira: un tipo de cada forma, y los hilos ──
const TIPOS = [['obras', 'proyectos'], ['ventas', 'negocios'], ['interno', 'iniciativas'], ['vende', 'productos'], ['charlas', 'proyectos']]
    .map(([clave, forma]) => ({ clave, nombre: clave, icono: '', forma }));
const unidad = (ruta, lista, arquetipo, o = {}) => ({ ruta, nombre: o.nombre ?? ruta.split('/').pop(), direccion: `proyecto:${ruta}`, arquetipo, lista, mundo: '', version: 'v1',
    modificado: null, hilo: '', vivo: false, ...o });
const PRIORIDAD = { tipo: 'lista', nombre: 'prioridad', plural: 'prioridades', en: '{frontmatter:prioridad}', vacio: 'sin prioridad',
    valores: [{ valor: 'alta' }, { valor: 'media' }, { valor: 'baja' }], sinonimos: { 1: 'alta', 2: 'media', 3: 'baja' } };
// un perfil que declara la suya, con otras palabras
const PROPIA = { ...PRIORIDAD, valores: [{ valor: 'urgente' }, { valor: 'este mes' }, { valor: 'puede esperar' }] };
const FASE = { tipo: 'lista', nombre: 'fase', en: '{frontmatter:fase}', valores: [{ valor: 'obra' }, { valor: 'cierre' }], vacio: 'sin fase' };
const v = prioridad => ({ valores: { prioridad } });
const PROYECTOS = { proyectos: [
    unidad('casa/obras/faro', 'obras', 'proyecto', { estado: 'Activo', ...v('') }),
    unidad('casa/obras/molino', 'obras', 'proyecto', { estado: 'Activo', ...v('baja') }),
    unidad('casa/obras/muelle', 'obras', 'proyecto', { estado: 'Activo', ...v('1') }),
    unidad('casa/obras/noria', 'obras', 'proyecto', { estado: 'Activo', ...v('media'), bloqueados: { prioridad: 'la escribe el gestor: se cambia allá' } }),
    unidad('casa/ventas/vivero', 'ventas', 'negocio', { estado: 'Propuesta', ...v('media') }),
    unidad('casa/interno/club', 'interno', 'iniciativa', { estado: 'en curso', frontmatter: { estado: 'en curso' }, ...v('') }),
    unidad('casa/interno/archivo', 'interno', 'iniciativa', { estado: 'en curso', frontmatter: { estado: 'en curso' }, ...v('') }),
    unidad('casa/productos/vigia', 'vende', 'producto', { producto: 'productos', ...v('este mes') }),
    unidad('casa/charlas/riego', 'charlas', 'charla', { estado: 'Activo', valores: {} }),
], listas: TIPOS, areas: [], fallas: [], campos: { proyecto: { prioridad: PRIORIDAD, fase: FASE }, negocio: { prioridad: PRIORIDAD }, iniciativa: { prioridad: PRIORIDAD }, producto: { prioridad: PROPIA }, charla: {} } };
const hilo = (nombre, o = {}) => ({ id: `@${nombre}`, nombre, vivo: true, activo: false, archivado: false, vinculado: true, ruta: `/casa/${nombre}`, relativa: nombre.toLowerCase(),
    prioridad: 0, atencion: 'ninguna', visto: null, tiempo: 0, sesiones: [], ...o });
const cambios = [], verbos = [];
globalThis.fetch = async (url, o = {}) => {
    const ruta = decodeURIComponent(String(url)).replace(/^\/api/, '').split('?')[0];
    const si = (x, status = 200) => new w.Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } });
    const m = /^\/objetos\/(.+)\/campos\/([^/]+)$/.exec(ruta);
    if (o.method === 'POST' && m) {
        const { valor, version } = JSON.parse(o.body);
        cambios.push({ direccion: m[1], campo: m[2], valor, version });
        const p = PROYECTOS.proyectos.find(x => x.direccion === m[1]);
        const antes = p?.valores?.[m[2]] ?? '';
        if (p) { p.valores = { ...p.valores, [m[2]]: valor }; p.version = 'v2'; }
        return si({ direccion: m[1], campo: m[2], valor, antes, version: 'v2', cambio: true, deshecho: false, subir: true, espera: 0, archivo: '' });
    }
    if (o.method === 'POST' && ruta.startsWith('/hilo/')) {
        const { hilo: h, valor } = JSON.parse(o.body);
        verbos.push([ruta.slice('/hilo/'.length), h, valor]);
        return si({ codigo: 0, salida: '', error: '' });
    }
    if (o.method && o.method !== 'GET') return si({});
    if (ruta === '/config') return si({ bloques: [], atajos: [], dashboard: { orden: [], ocultas: [] }, columnas: {}, agrupar: {}, filtros: {}, iniciativas: { estados: ['en curso', 'terminada'] } });
    if (ruta === '/proyectos') return si(JSON.parse(JSON.stringify(PROYECTOS)));
    if (ruta === '/productos') return si({ declaraciones: [], productos: [], fallas: [] });
    return si({});
};

await build({
    stdin: { contents: `export { Dashboard } from './vistas/dashboard/panel'; export * as LP from './web/proyectos-lista'; export { BarraHilos } from './vistas/hilos';
        export { modelo } from './modelo'; export { crearOrdenes } from './web/ordenes'; export * as ui from './web/ui'; export * as PR from './componentes/prioridad'; export * as S from './componentes/senales';`,
    resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'error', loader: { '.css': 'text' },
});
const { Dashboard, LP, BarraHilos, modelo, crearOrdenes, ui, PR, S } = require(outfile);
const dormir = (ms = 30) => new Promise(r => setTimeout(r, ms));
async function hasta(f, que) {
    for (let i = 0; i < 200; i++) { if (f()) return; await dormir(10); }
    assert.fail(`no llegó: ${que}`);
}

// ── 1. puras: una sola señal, y el nivel de un valor ──
assert.deepEqual(['alta', '2', 'Baja', '', 'enorme'].map(x => PR.nivelDe(x)), [1, 2, 3, 0, 0], 'por su palabra o por su número');
assert.deepEqual(['a', 'b', 'c', 'd', 'x'].map(x => PR.nivelDe(x, ['a', 'b', 'c', 'd'])), [1, 2, 2, 3, 0], 'en una lista propia, por su lugar');
for (const n of [0, 1, 2, 3]) assert.deepEqual(PR.senal(n).circulo, S.prioridad(n).circulo, 'el círculo de senales.ts, no una copia');

// ── la página ──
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
const ir = async (tipo, forma) => {
    clic(q(`#barra-dia > .pantalla-pestanas .pestana[data-valor="${tipo}"]`));
    await hasta(() => q('.proy-dos')?.dataset.vista === forma && q(`.proy[data-valor^="casa/"]`), tipo);
};
const vista = x => clic(q(`#barra-dia > .pantalla-fila .pantalla-vista[data-valor="${x}"]`));
const fila = ruta => q(`.proy-dos .proy[data-valor="${ruta}"]`);
const senal = ruta => fila(ruta)?.querySelector('.item-inicio > .item-ranura');
/** Qué nivel dibuja una señal: el tono de su ranura (`tono-p1`…). */
const nivel = el => Number(/tono-p(\d)/.exec(el?.className ?? '')?.[1] ?? NaN);
const enMenu = () => [...document.querySelectorAll('.ventana-menu .item[data-k]')];
/** El menú abierto: cada una con su nivel, y * la de ahora. */
const menu = () => enMenu().map(x => x.querySelector('.item-titulo').textContent + (x.querySelector('.item-meta') ? '*' : ''));
const elegir = async (el, cual) => {
    clic(el);
    await hasta(() => enMenu().length, 'el menú');
    enMenu().find(x => x.querySelector('.item-titulo').textContent === cual).click();
    await hasta(() => !enMenu().length, 'el menú, cerrado');
};
const orden = () => qs('.proy-dos .proy[data-valor]').filter(x => !x.hidden)
    .sort((a, b) => (Number(a.style.order) || 0) - (Number(b.style.order) || 0)).map(x => x.dataset.valor.split('/').pop());

// ── 2. en la lista: la primera ranura, y su menú ──
localStorage.clear();
await cargar();
assert.deepEqual(['faro', 'molino', 'muelle', 'noria'].map(x => nivel(senal(`casa/obras/${x}`))), [0, 3, 1, 2], 'cada una con la suya («1», escrito con el número, es alta)');
assert.equal(senal('casa/obras/muelle').title, 'prioridad alta · clic: cambiarla');
assert.equal(senal('casa/obras/noria').title, 'prioridad media\nla escribe el gestor: se cambia allá', 'la que no se cambia dice por qué');
assert.ok(!senal('casa/obras/noria').dataset.accion, 'y no se aprieta');
const elegida = q('.proy-dos .proy.activa')?.dataset.valor;
clic(senal('casa/obras/molino').querySelector('.circulo'));
await hasta(() => enMenu().length, 'el menú');
assert.deepEqual(menu(), ['alta', 'media', 'baja*', 'ninguna'], 'las cuatro, y la de ahora marcada');
assert.equal(document.querySelectorAll('.ventana-menu .item[data-k] .circulo').length, 4, 'cada una con su señal');
assert.ok(!document.querySelector('.ventana-menu input'), 'sin filtro: son cuatro');
assert.equal(q('.proy-dos .proy.activa')?.dataset.valor, elegida, 'el clic es de la señal: la fila no se elige');
enMenu()[1].click();
await hasta(() => cambios.length === 1, 'el pedido');
assert.deepEqual(cambios[0], { direccion: 'proyecto:casa/obras/molino', campo: 'prioridad', valor: 'media', version: 'v1' }, 'con la palabra, y su versión');
await hasta(() => nivel(senal('casa/obras/molino')) === 2, 'la señal nueva');
// deshacer
await hasta(() => q('#campos-pie [data-accion]'), '«deshacer», al pie');
clic([...q('#campos-pie').querySelectorAll('[data-accion]')].find(x => /deshacer/.test(x.textContent)));
await hasta(() => cambios.length === 2 && nivel(senal('casa/obras/molino')) === 3, 'deshecho');
assert.deepEqual([cambios[1].valor, cambios[1].version], ['baja', 'v2']);
// ninguna es una más: la deja vacía, y el menú de una sin prioridad la marca
await elegir(senal('casa/obras/molino'), 'ninguna');
await hasta(() => cambios.length === 3 && nivel(senal('casa/obras/molino')) === 0, 'sin prioridad');
assert.equal(cambios[2].valor, '');
clic(senal('casa/obras/molino'));
await hasta(() => enMenu().length, 'el menú');
assert.deepEqual(menu(), ['alta', 'media', 'baja', 'ninguna*']);
enMenu()[2].click();
await hasta(() => cambios.length === 4 && nivel(senal('casa/obras/molino')) === 3, 'baja otra vez');

// ── 3. el orden ──
assert.deepEqual(orden(), ['faro', 'molino', 'muelle', 'noria'], 'sin elegir ninguno, el de siempre');
clic(q('.proy-lista .ord[data-id$=":prioridad"]'));
await hasta(() => orden()[0] === 'muelle', 'por prioridad');
assert.deepEqual(orden(), ['muelle', 'noria', 'molino', 'faro'], 'la más alta arriba, la que no tiene al final');

// ── 4. el detalle: junto al estado ──
clic(fila('casa/obras/muelle').querySelector('.item-enlace') ?? fila('casa/obras/muelle'));
await hasta(() => q('.det-va .det-va-marca.cambia'), 'el detalle');
assert.equal(nivel(q('.det-va > .det-va-marca')), 1, 'primera en «cómo va»');
await elegir(q('.det-va > .det-va-marca'), 'media');
await hasta(() => cambios.length === 5 && nivel(q('.det-va > .det-va-marca')) === 2 && nivel(senal('casa/obras/muelle')) === 2, 'cambia ahí y en su fila');
assert.deepEqual([cambios[4].direccion, cambios[4].valor], ['proyecto:casa/obras/muelle', 'media']);

// ── 5. la tabla: una columna ──
vista('tabla');
await hasta(() => q('.proy-dos.extendida [data-col="campo:prioridad"]'), 'la tabla, con su columna');
const celda = ruta => fila(ruta).querySelector('.campo-prioridad .celda');
assert.match(celda('casa/obras/molino').textContent, /baja/, 'en palabras');
assert.ok(celda('casa/obras/molino').querySelector('.circulo'), 'con su señal');
await elegir(celda('casa/obras/molino'), 'alta');
await hasta(() => cambios.length === 6 && /alta/.test(celda('casa/obras/molino').textContent), 'cambiada desde la tabla');

// ── 6. el tablero: en la tarjeta, y como sus columnas ──
vista('tablero');
await hasta(() => q('#proyectos.tablero'), 'el tablero');
assert.equal(nivel(senal('casa/obras/molino')), 1, 'su señal, en la tarjeta');
await elegir(senal('casa/obras/molino'), 'baja');
await hasta(() => cambios.length === 7 && nivel(senal('casa/obras/molino')) === 3, 'cambiada desde la tarjeta');
clic(q('#barra-dia [data-accion="proy-tablero-campo"]'));
await hasta(() => enMenu().length, 'los campos');
enMenu().find(x => x.querySelector('.item-titulo').textContent === 'prioridad').click();
const columnas = () => qs('#proyectos.tablero .tablero-col').map(c => `${c.dataset.col}:${c.querySelector('.tablero-cuenta').textContent}`).join();
await hasta(() => columnas() === 'alta:0,media:2,baja:1,:1', 'una columna por prioridad');
vista('lista');
await hasta(() => q('.proy-dos:not(.extendida) #buscar-p') && !q('#proyectos.tablero'), 'de vuelta en la lista');

// ── 7. las otras formas ──
await ir('ventas', 'negocios');
assert.equal(nivel(senal('casa/ventas/vivero')), 2, 'un negocio');
await ir('vende', 'productos');
assert.deepEqual([nivel(senal('casa/productos/vigia')), senal('casa/productos/vigia').title], [2, 'prioridad este mes · clic: cambiarla'], 'un producto, con la lista de su perfil');
clic(senal('casa/productos/vigia'));
await hasta(() => enMenu().length, 'su menú');
assert.deepEqual(menu(), ['urgente', 'este mes*', 'puede esperar', 'ninguna']);
enMenu()[1].click();
await hasta(() => !enMenu().length, 'cerrado');
assert.equal(cambios.length, 7, 'elegir la misma no escribe nada');
await ir('interno', 'iniciativas');
assert.deepEqual(orden().slice(0, 2), ['archivo', 'club'], 'sin prioridad, por nombre');
await elegir(senal('casa/interno/club'), 'alta');
await hasta(() => cambios.length === 8 && nivel(senal('casa/interno/club')) === 1, 'una iniciativa');
assert.equal(orden()[0], 'club', 'y sube en su grupo');
assert.ok(!fila('casa/interno/club').querySelector('[title^="peso"]'), 'el peso ya no está: es su prioridad');
await ir('charlas', 'proyectos');
assert.ok(!q('.proy-dos [data-accion="proy-prioridad"]') && !q('.proy-lista .ord[data-id$=":prioridad"]'), 'un perfil que la apaga: ni señal ni orden');

// ── 8. un hilo: el mismo menú, en la barra ──
modelo.leido = true; modelo.viva = true;
modelo.hilos = [hilo('Faro', { prioridad: 2 }), hilo('Molino'), hilo('Rama', { padre: 'Molino' })];
modelo.sondear = async () => {};
const ido = [], columna = document.createElement('div');
document.body.appendChild(columna);
const barra = new BarraHilos();
barra.estado = { get: () => undefined, update: async () => {} };
// la lista entera: en la bandeja, estos (que no esperan nada) irían plegados
barra.comoSeVe = { es: () => 'todos', poner() {} };
barra.montar(columna);
ui.usarNavegacion({ mostrar: x => ido.push(x), ordenes: crearOrdenes({ hoy: {}, barra, mostrar: x => ido.push(x), soltar() {}, releerOtras: async () => {} }) });
const pintar = () => barra.refrescar(true);
pintar();
const deHilo = n => columna.querySelector(`.item[data-hilo="${n}"] .item-inicio > .item-ranura`);
assert.deepEqual([nivel(deHilo('Faro')), deHilo('Faro').title], [2, 'prioridad media · clic: cambiarla']);
assert.equal(nivel(deHilo('Molino')), 0);
assert.ok(!deHilo('Rama').dataset.accion, 'un hijo lleva la de su padre: no se cambia en él');
clic(deHilo('Faro').querySelector('.circulo'));
await hasta(() => enMenu().length, 'el menú de un hilo');
assert.deepEqual(menu(), ['alta', 'media*', 'baja', 'ninguna'], 'el mismo');
enMenu()[0].click();
await hasta(() => verbos.length === 1, 'la orden');
assert.deepEqual(verbos[0], ['prioridad', 'Faro', '1']);
assert.deepEqual(ido, [], 'sin ir al hilo');
pintar();
assert.equal(nivel(deHilo('Faro')), 1, 'y la fila lo dice al tiro');
await elegir(deHilo('Faro'), 'ninguna');
await hasta(() => verbos.length === 2, 'quitarla');
assert.deepEqual(verbos[1], ['prioridad', 'Faro', 'ninguna']);

console.log('prioridad: ok');
process.exit(0);
