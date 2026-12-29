// Prueba del tablero de la pantalla de proyectos (vistas/dashboard/tablero-campo.ts, proyectos.ts y vista.ts), con el
// dashboard de verdad en un DOM (happy-dom) y solo con clics y arrastres:
//
// · el tablero es una vista más de la fila, junto a la lista y la tabla, en los tipos que tienen un campo de lista;
// · una columna por cada valor del campo (en su orden, y al final la de sin valor), con cuántas lleva; una tarjeta por
//   unidad, en la de su valor;
// · arrastrar una tarjeta a otra columna cambia el campo con el pedido de siempre (con su versión) y deja «deshacer» al
//   pie; la que no se cambia no se arrastra, y su globo dice por qué;
// · un proyecto sin estado a mano va en la columna de lo que dice su fuente, marcado; soltarlo en otra escribe el suyo;
// · el ícono de la barra elige el campo (el área: sale de la carpeta de los servicios, que no se mueven);
// · buscar aplica al tablero, y cada columna cuenta las que se ven;
// · las columnas puras, sin la página (la etapa de los negocios).
// Corre en Node: npm run prueba:tablero-campo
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'tablero-campo-')), 'panel.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement',
    'HTMLIFrameElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver',
    'requestAnimationFrame', 'cancelAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'navigator', 'location', 'history'])
    if (w[k] !== undefined) try { globalThis[k] = k === 'window' ? w : w[k]; } catch { /* de solo lectura en Node: queda el suyo */ }
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
globalThis.getComputedStyle = w.getComputedStyle.bind(w);

// ── telar, de mentira: obras (proyectos, con su estado a mano y el de su fuente) y lo que se vende (productos) ──
const TIPOS = [{ clave: 'obras', nombre: 'obras', icono: '', forma: 'proyectos' }, { clave: 'vende', nombre: 'lo que se vende', icono: '', forma: 'productos' }];
const unidad = (ruta, lista, arquetipo, o = {}) => ({ ruta, nombre: o.nombre ?? ruta.split('/').pop(), direccion: `proyecto:${ruta}`, arquetipo, lista, mundo: '', version: 'v1', ...o });
const ESTADO = { tipo: 'lista', nombre: 'estado', en: '{frontmatter:estado}', valores: [{ valor: 'piloto' }, { valor: 'vigente' }, { valor: 'retirado' }], vacio: 'sin estado' };
const AREAS = [{ valor: 'Datos' }, { valor: 'Obras' }];
const AREA_CARPETA = { tipo: 'lista', nombre: 'área', en: '{ruta:-2}', valores: AREAS };
const AREA_ESCRITA = { tipo: 'lista', nombre: 'área', en: '{frontmatter:area}', abierta: true, valores: AREAS };
const DE_CARPETA = { area: 'sale de su carpeta: se ve, no se cambia' };
const ESTADO_OBRA = { tipo: 'lista', nombre: 'estado a mano', en: '{frontmatter:estado}', vacio: 'el de su fuente',
    valores: [{ valor: 'por partir', clase: 'preparacion' }, { valor: 'en ejecución', clase: 'curso' }, { valor: 'pausado', clase: 'pausa' }, { valor: 'cerrado', clase: 'terminada' }] };
// un campo que avisa afuera al cambiar (`al_cambiar`: lo lleva a un CRM): soltar ahí pide confirmar
const AVISO = { tipo: 'lista', nombre: 'aviso al cliente', en: '{frontmatter:aviso}', valores: [{ valor: 'pendiente' }, { valor: 'enviado' }],
    al_cambiar: ['python3', 'bin/crm.py', 'aviso', '{valor}'] };
const fuente = estado => ({ quien: 'el gestor', estado, completo: estado, clase: '', dice: '', aviso: '' });
const PROYECTOS = { proyectos: [
    unidad('casa/obras/faro', 'obras', 'proyecto', { estado: 'Activo', estado_fuente: fuente('Activo'), valores: { estado: '', aviso: '' } }),
    unidad('casa/obras/muelle', 'obras', 'proyecto', { estado: 'pausado', estado_fuente: fuente('Activo'), valores: { estado: 'pausado', aviso: '' },
        estado_propio: { valor: 'pausado', nombre: 'pausado', clase: 'pausa', desde: '', por: '', calza: false, fuente: 'el gestor', dice: 'Activo' } }),
    unidad('casa/servicios/datos/vigia', 'vende', 'servicio', { nombre: 'Vigía de mercado', producto: 'servicios', valores: { estado: 'piloto', area: 'Datos' }, bloqueados: DE_CARPETA }),
    unidad('casa/servicios/datos/tablero', 'vende', 'servicio', { nombre: 'Tablero', producto: 'servicios', valores: { estado: 'vigente', area: 'Datos' }, bloqueados: DE_CARPETA }),
    unidad('casa/productos/observatorio', 'vende', 'producto', { nombre: 'Observatorio de entorno', producto: 'productos', valores: { area: 'Obras' } }),
], listas: TIPOS, areas: [], fallas: [], campos: { proyecto: { estado: ESTADO_OBRA, aviso: AVISO }, servicio: { estado: ESTADO, area: AREA_CARPETA }, producto: { area: AREA_ESCRITA } } };
const cambios = [];
globalThis.fetch = async (url, o = {}) => {
    const ruta = decodeURIComponent(String(url)).replace(/^\/api/, '').split('?')[0];
    const si = (x, status = 200) => new w.Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } });
    const m = /^\/objetos\/(.+)\/campos\/([^/]+)$/.exec(ruta);
    if (o.method === 'POST' && m) {
        const { valor, version } = JSON.parse(o.body);
        cambios.push({ direccion: m[1], campo: m[2], valor, version });
        const p = PROYECTOS.proyectos.find(x => x.direccion === m[1]);
        const antes = p?.valores?.[m[2]] ?? '';
        // lo escribe: si la lista se relee, ya lo dice, con su versión nueva
        if (p) { p.valores = { ...p.valores, [m[2]]: valor }; p.version = 'v2'; }
        return si({ direccion: m[1], campo: m[2], valor, antes, version: 'v2', cambio: true, deshecho: false, subir: true, espera: 0, archivo: '' });
    }
    if (o.method && o.method !== 'GET') return si({});
    if (ruta === '/config') return si({ bloques: [{ clave: 'gantt', nombre: 'gantt', color: '', dentro: 'proyectos' }], atajos: [], dashboard: { orden: [], ocultas: [] }, columnas: {}, agrupar: {}, filtros: {} });
    if (ruta === '/proyectos') return si(JSON.parse(JSON.stringify(PROYECTOS)));
    if (ruta === '/productos') return si({ declaraciones: [], productos: [], fallas: [] });
    return si({});
};

await build({
    stdin: { contents: "export { Dashboard } from './vistas/dashboard/panel'; export * as LP from './web/proyectos-lista'; export * as TC from './vistas/dashboard/tablero-campo';",
        resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'error', loader: { '.css': 'text' },
});
const { Dashboard, LP, TC } = require(outfile);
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
const fila = () => qs('#barra-dia > .pantalla-fila .pantalla-vistas .pantalla-boton').map(b => b.dataset.valor + (b.classList.contains('si') ? '*' : ''));
const pestana = v => q(`#barra-dia > .pantalla-pestanas .pestana[data-valor="${v}"]`);
const vista = v => q(`#barra-dia > .pantalla-fila .pantalla-vista[data-valor="${v}"]`);
const columnas = () => qs('#proyectos.tablero .tablero-col').map(c => `${c.dataset.col}:${c.querySelector('.tablero-cuenta').textContent}`);
const enColumna = v => qs(`#proyectos.tablero .tablero-col[data-col="${v}"] .tarjeta-t`).filter(t => !t.hidden).map(t => t.dataset.valor);
const tarjeta = ruta => q(`#proyectos.tablero .tarjeta-t[data-valor="${ruta}"]`);
const columna = v => q(`#proyectos.tablero .tablero-col[data-col="${v}"]`);
const evento = (el, tipo) => el.dispatchEvent(new w.Event(tipo, { bubbles: true, cancelable: true }));
const arrastrar = (t, col) => { evento(t, 'dragstart'); evento(col, 'dragover'); evento(col, 'drop'); evento(t, 'dragend'); };
const enMenu = () => [...document.querySelectorAll('.ventana-menu .item')];

// ── 1. una vista más, en productos: una columna por estado ──
localStorage.clear();
await cargar();
clic(pestana('vende'));
await hasta(() => q('.proy-dos')?.dataset.vista === 'productos', 'la pestaña de productos');
assert.deepEqual(fila(), ['lista*', 'tabla', 'tablero'], 'el tablero, junto a la lista y la tabla');
clic(vista('tablero'));
await hasta(() => q('#proyectos.tablero'), 'el tablero');
assert.deepEqual(fila(), ['lista', 'tabla', 'tablero*']);
assert.deepEqual(columnas(), ['piloto:1', 'vigente:1', 'retirado:0', ':1'], 'una por valor, en su orden, y la de sin estado; cada una con su cuenta');
assert.equal(q('.tablero-col[data-col=""] .tablero-nombre').textContent, 'sin estado', 'la de sin valor dice su vacío');
assert.deepEqual(enColumna('piloto'), ['casa/servicios/datos/vigia']);
assert.ok(q('.proy-lista .filtros-grupo[data-grupo="campo.area"]'), 'la barra de la lista, con sus filtros');
assert.ok(q('#barra-dia [data-accion="proy-tablero-campo"]'), 'el ícono de su campo, en la barra');
assert.ok(!q('#barra-dia [data-accion="proy-agrupar"]'), 'sin agrupar: lo hacen sus columnas');
// el que se cambia se arrastra; el que no declara el campo, no, y su globo lo dice
assert.equal(tarjeta('casa/servicios/datos/vigia').getAttribute('draggable'), 'true');
assert.equal(tarjeta('casa/servicios/datos/vigia').dataset.arrastra, 'proyecto:casa/servicios/datos/vigia');
const obs = tarjeta('casa/productos/observatorio');
assert.ok(!obs.hasAttribute('draggable') && !obs.dataset.arrastra, 'el producto no declara estado: no se arrastra');
assert.match(obs.title, /no se mueve: su tipo \(«producto»\) no declara estado/);
assert.ok(tarjeta('casa/servicios/datos/vigia').querySelector('.tarjeta-campo .celda'), 'y la celda del campo, que abre su menú (el teléfono)');
assert.equal(tarjeta('casa/servicios/datos/vigia').dataset.fArea, 'Datos', 'lo que lleva para filtrarse, como la fila');

// ── 2. arrastrar cambia el campo, con su versión, y deja deshacer al pie ──
arrastrar(tarjeta('casa/servicios/datos/vigia'), columna('vigente'));
await hasta(() => cambios.length === 1, 'el pedido');
assert.deepEqual(cambios[0], { direccion: 'proyecto:casa/servicios/datos/vigia', campo: 'estado', valor: 'vigente', version: 'v1' });
await hasta(() => enColumna('vigente').length === 2, 'en su columna nueva');
assert.deepEqual(columnas(), ['piloto:0', 'vigente:2', 'retirado:0', ':1']);
await hasta(() => /deshacer/.test(q('#campos-pie')?.textContent ?? ''), '«deshacer», al pie');
// soltarla en la suya no pide nada; el que no se arrastra no viaja
arrastrar(tarjeta('casa/servicios/datos/vigia'), columna('vigente'));
arrastrar(tarjeta('casa/productos/observatorio'), columna('piloto'));
await dormir(60);
assert.equal(cambios.length, 1, 'nada más');

// ── 3. buscar aplica al tablero, y las columnas cuentan lo que se ve ──
const buscar = q('#buscar-p');
buscar.value = 'vigia';
buscar.dispatchEvent(new w.Event('input', { bubbles: true }));
await hasta(() => columnas().join() === 'piloto:0,vigente:1,retirado:0,:0', 'filtrado por lo buscado');
assert.ok(columna('retirado'), 'la columna vacía queda: es donde se suelta');
assert.equal(q('#proyectos-cuenta').textContent, '1 de 3');
buscar.value = '';
buscar.dispatchEvent(new w.Event('input', { bubbles: true }));
await hasta(() => columnas().join() === 'piloto:0,vigente:2,retirado:0,:1', 'sin buscar');

// ── 4. el ícono de la barra elige el campo: el área, que en los servicios sale de su carpeta ──
clic(q('#barra-dia [data-accion="proy-tablero-campo"]'));
await hasta(() => enMenu().length, 'el menú de los campos');
assert.deepEqual(enMenu().map(x => x.querySelector('.item-titulo').textContent), ['estado', 'área']);
enMenu()[1].click();
await hasta(() => columnas().join() === 'Datos:2,Obras:1,:0', 'el tablero por área');
assert.ok(!tarjeta('casa/servicios/datos/vigia').hasAttribute('draggable'), 'un servicio no se mueve: su área es su carpeta');
assert.match(tarjeta('casa/servicios/datos/vigia').title, /sale de su carpeta/);
assert.equal(tarjeta('casa/productos/observatorio').getAttribute('draggable'), 'true', 'el producto sí: la escribe su ficha');
arrastrar(tarjeta('casa/productos/observatorio'), columna('Datos'));
await hasta(() => cambios.length === 2, 'el pedido del área');
assert.deepEqual(cambios[1], { direccion: 'proyecto:casa/productos/observatorio', campo: 'area', valor: 'Datos', version: 'v1' });
// soltar en la de sin valor lo deja vacío
await hasta(() => enColumna('Datos').length === 3 && LP.lista().find(p => p.ruta === 'casa/productos/observatorio').version === 'v2', 'en Datos, guardado');
arrastrar(tarjeta('casa/productos/observatorio'), columna(''));
await hasta(() => cambios.length === 3, 'el pedido de dejarlo vacío');
assert.equal(cambios[2].valor, '');
assert.equal(cambios[2].version, 'v2', 'con la versión que devolvió el cambio de antes');

// ── 5. los proyectos: el que no tiene estado a mano va donde lo pone su fuente, marcado ──
clic(pestana('obras'));
await hasta(() => q('.proy-dos')?.dataset.vista === 'proyectos', 'obras');
assert.deepEqual(fila(), ['lista', 'tabla', 'tablero*', 'bloque:gantt'], 'el tablero sigue elegido, y el gantt después');
await hasta(() => q('#proyectos.tablero'), 'su tablero');
assert.deepEqual(columnas(), ['por partir:0', 'en ejecución:1', 'pausado:1', 'cerrado:0', ':0']);
assert.deepEqual(enColumna('en ejecución'), ['casa/obras/faro'], 'donde lo pone su fuente');
assert.match(tarjeta('casa/obras/faro').title, /lo dice el gestor: no tiene uno a mano/);
assert.ok(tarjeta('casa/obras/faro').querySelector('.item-sufijo'), 'marcado');
assert.ok(!tarjeta('casa/obras/muelle').querySelector('.item-sufijo'), 'el de estado a mano, no');
// soltarlo en la suya no escribe nada; en otra, su estado a mano
arrastrar(tarjeta('casa/obras/faro'), columna('en ejecución'));
await dormir(60);
assert.equal(cambios.length, 3, 'en su columna, nada');
arrastrar(tarjeta('casa/obras/faro'), columna('pausado'));
await hasta(() => cambios.length === 4, 'el estado a mano');
assert.deepEqual(cambios[3], { direccion: 'proyecto:casa/obras/faro', campo: 'estado', valor: 'pausado', version: 'v1' });

// ── 5b. un campo que avisa afuera (al_cambiar): soltar pide confirmar, y dice adónde va el cambio ──
clic(q('#barra-dia [data-accion="proy-tablero-campo"]'));
await hasta(() => enMenu().length, 'el menú de los campos de obras');
enMenu().find(x => x.querySelector('.item-titulo').textContent === 'aviso al cliente').click();
await hasta(() => columna('enviado'), 'el tablero por el aviso');
const confirmacion = () => document.querySelector('.ventana-texto');
arrastrar(tarjeta('casa/obras/muelle'), columna('enviado'));
await hasta(() => confirmacion()?.querySelector('[data-accion="no"]'), 'la confirmación');
assert.match(confirmacion().textContent, /¿aviso al cliente de «muelle» a «enviado»\?/);
assert.match(confirmacion().textContent, /va a crm/, 'nombra adónde va');
clic(confirmacion().querySelector('[data-accion="no"]'));
await hasta(() => !confirmacion(), 'cancelada');
await dormir(60);
assert.equal(cambios.length, 4, 'cancelada, no pide nada');
arrastrar(tarjeta('casa/obras/muelle'), columna('enviado'));
await hasta(() => confirmacion()?.querySelector('[data-accion="b0"]'), 'la confirmación, otra vez');
clic(confirmacion().querySelector('[data-accion="b0"]'));
await hasta(() => cambios.length === 5, 'confirmada, el pedido');
assert.deepEqual(cambios[4], { direccion: 'proyecto:casa/obras/muelle', campo: 'aviso', valor: 'enviado', version: 'v1' });

// ── 6. recargada, se ve lo mismo: el tablero y su campo, por forma ──
await cargar();
await hasta(() => q('#proyectos.tablero'), 'el tablero, al recargar');
clic(pestana('vende'));
await hasta(() => q('.proy-dos')?.dataset.vista === 'productos' && q('#proyectos.tablero .tablero-col[data-col="Datos"]'), 'productos, por área');

// ── 7. puras: la etapa de los negocios, que no se mueve ──
const negocios = [{ ruta: 'v/a', nombre: 'a', arquetipo: 'deal', estado: 'Negociación' }, { ruta: 'v/b', nombre: 'b', arquetipo: 'deal', estado: 'Ganado' }];
const [etapa] = TC.camposDeTablero(negocios, {}, true);
assert.equal(etapa.clave, 'etapa');
assert.equal(etapa.campo, '', 'no cambia ningún campo');
assert.match(etapa.fijo, /CRM/);
assert.deepEqual(etapa.columnas.map(c => c.valor), ['negociacion', 'propuesta', 'diagnostico', 'prospecto', 'perdido', 'ganado'], 'sin «en pausa» ni «sin etapa» si nadie está ahí');
const html = TC.htmlTablero(negocios, etapa, { datos: () => ({}), porQueNo: () => '', direccion: p => p.ruta });
assert.ok(!/data-suelta/.test(html), 'sus columnas no reciben');
assert.ok(!/draggable/.test(html), 'ni sus tarjetas se arrastran');

console.log('tablero-campo: una columna por valor, arrastrar cambia el campo (o dice por qué no), con buscar y filtros');
process.exit(0);
