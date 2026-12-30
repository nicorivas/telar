// Prueba de la pestaña de las ideas (vistas/dashboard/ideas.ts) en la pantalla de proyectos (proyectos.ts), con el
// dashboard de verdad en un DOM (happy-dom) y solo con clics (lo escrito en una ventana, en su campo):
//
// · si hay productos, una pestaña más, «ideas», con su lista (el backlog: por estado, primero lo de más valor y menos
//   esfuerzo; las descartadas, detrás de «ver») y su tablero;
// · sus filtros (el estado, el producto, sus campos) y su buscador, los de las otras listas;
// · el estado de una idea se cambia en su celda, con su versión, y la idea cambia de sección;
// · el tablero va por su estado; arrastrar una tarjeta lo cambia; por producto, no se mueve;
// · su detalle: sus campos, su texto, sus tareas y lo que se le hace al pie; una tarea desde ella;
// · «+ idea»: de qué producto y su título, y queda elegida;
// · una idea del detalle de su producto se abre en esta pestaña.
// Corre en Node: npm run prueba:ideas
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'ideas-')), 'panel.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement',
    'HTMLIFrameElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver',
    'requestAnimationFrame', 'cancelAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'navigator', 'location', 'history'])
    if (w[k] !== undefined) try { globalThis[k] = k === 'window' ? w : w[k]; } catch { /* de solo lectura en Node: queda el suyo */ }
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
globalThis.getComputedStyle = w.getComputedStyle.bind(w);

// ── telar, de mentira: obras (proyectos) y lo que se vende (dos servicios y un producto), con sus ideas ──
const TIPOS = [{ clave: 'obras', nombre: 'obras', icono: '', forma: 'proyectos' }, { clave: 'vende', nombre: 'lo que se vende', icono: '', forma: 'productos' }];
const unidad = (ruta, lista, arquetipo, o = {}) => ({ ruta, nombre: o.nombre ?? ruta.split('/').pop(), direccion: `proyecto:${ruta}`, arquetipo, lista, mundo: '', version: 'v1', ...o });
const ESTADO = { tipo: 'lista', nombre: 'estado', en: '{frontmatter:estado}', valores: [{ valor: 'piloto' }, { valor: 'vigente' }, { valor: 'retirado' }] };
const PROYECTOS = { proyectos: [
    unidad('casa/obras/faro', 'obras', 'proyecto', { estado: 'en ejecución' }),
    unidad('casa/servicios/vigia', 'vende', 'servicio', { nombre: 'Vigía de mercado', producto: 'servicios', valores: { estado: 'piloto' } }),
    unidad('casa/servicios/tablero', 'vende', 'servicio', { nombre: 'Tablero', producto: 'servicios', valores: { estado: 'vigente' } }),
    unidad('casa/productos/observatorio', 'vende', 'producto', { nombre: 'Observatorio de entorno', producto: 'productos' }),
], listas: TIPOS, areas: [], fallas: [], campos: { servicio: { estado: ESTADO } } };
const ESTADOS = ['idea', 'evaluando', 'priorizada', 'en-curso', 'lanzada', 'descartada'];
const NIVELES = ['alto', 'medio', 'bajo'].map(valor => ({ valor }));
const EDITABLES = { estado: { tipo: 'lista', nombre: 'estado', plural: 'estados', valores: ESTADOS.map(valor => ({ valor })) }, titulo: { tipo: 'texto', nombre: 'título' },
    valor: { tipo: 'lista', nombre: 'valor', valores: NIVELES, vacio: 'sin valor' }, esfuerzo: { tipo: 'lista', nombre: 'esfuerzo', valores: NIVELES, vacio: 'sin esfuerzo' } };
const decl = (arquetipo, nombre) => ({ repo: '', arquetipo, nombre, campos: {},
    ideas: { estados: ESTADOS, backlog: ['idea', 'evaluando'], tablero: ['priorizada', 'en-curso', 'lanzada'], editables: EDITABLES } });
let n = 0;
const idea = (producto, titulo, estado, campos = {}, o = {}) => {
    const id = `I${++n}`;
    return { id, direccion: `idea:${producto}/${id}`, producto, titulo, estado, version: 'v1', campos: { estado, ...campos }, cuerpo: '', ultima: '', tareas: [],
        archivo: `${producto}/ideas/${id}.md`, ...o };
};
const producto = (ruta, tipo, arquetipo, titulo, ideas = []) => ({ ruta, direccion: `proyecto:${ruta}`, repo: '', arquetipo, tipo, titulo, campos: {}, ideas,
    repositorios: [], apuntan: {}, editables: {}, version: '' });
const PRODUCTOS = { declaraciones: [decl('servicio', 'servicios'), decl('producto', 'productos')], productos: [
    producto('casa/servicios/vigia', 'servicios', 'servicio', 'Vigía de mercado', [
        idea('casa/servicios/vigia', 'Informe impreso', 'idea', { valor: 'bajo', esfuerzo: 'alto' }),
        idea('casa/servicios/vigia', 'Alertas por correo', 'idea', { valor: 'alto', esfuerzo: 'bajo', creada: '2026-12-01' },
            { cuerpo: 'Que **avise** cuando algo cambia.', ultima: '- 2026-12-02 10:00 [cambio] valor: — → alto',
              tareas: [{ id: 'T7', titulo: 'Probar el envío', estado: 'abierta', direccion: 'tarea:T7' }] }),
        idea('casa/servicios/vigia', 'Mapa de señales', 'priorizada'),
        idea('casa/servicios/vigia', 'Fax semanal', 'descartada'),
    ]),
    producto('casa/servicios/tablero', 'servicios', 'servicio', 'Tablero', [idea('casa/servicios/tablero', 'Modo oscuro', 'lanzada')]),
    producto('casa/productos/observatorio', 'productos', 'producto', 'Observatorio de entorno'),
], fallas: [] };
const pedidos = [];
const leidos = [];
globalThis.fetch = async (url, o = {}) => {
    const ruta = decodeURIComponent(String(url)).replace(/^\/api/, '').split('?')[0];
    const si = (x, status = 200) => new w.Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } });
    const ideaDe = dir => PRODUCTOS.productos.flatMap(x => x.ideas).find(i => i.direccion === dir);
    let m = /^\/objetos\/(.+)\/campos\/([^/]+)$/.exec(ruta);
    if (o.method === 'POST' && m) {
        const { valor, version } = JSON.parse(o.body);
        pedidos.push({ direccion: m[1], campo: m[2], valor, version });
        const i = ideaDe(m[1]);
        const antes = i ? (m[2] === 'estado' ? i.estado : i.campos[m[2]] ?? '') : '';
        if (i) { if (m[2] === 'estado') i.estado = valor; i.campos[m[2]] = valor; i.version = 'v2'; }
        return si({ direccion: m[1], campo: m[2], valor, antes, version: 'v2', cambio: true, deshecho: false, subir: true, espera: 0, archivo: '' });
    }
    m = /^\/objetos\/(.+)\/acciones\/([^/]+)$/.exec(ruta);
    if (o.method === 'POST' && m) {
        const { params } = JSON.parse(o.body);
        pedidos.push({ direccion: m[1], accion: m[2], params });
        if (m[1] === 'idea:' && m[2] === 'crear') {
            const x = PRODUCTOS.productos.find(y => y.ruta === params.producto);
            const i = idea(params.producto, params.titulo, 'idea');
            x.ideas.push(i);
            return si({ direccion: i.direccion, accion: 'crear', objeto: { direccion: i.direccion, tipo: 'idea', id: i.id, titulo: i.titulo, estado: 'idea' } });
        }
        if (m[2] === 'tarea') {
            ideaDe(m[1]).tareas.push({ id: 'T8', titulo: params.titulo, estado: 'abierta', direccion: 'tarea:T8' });
            return si({ direccion: m[1], accion: 'tarea', objeto: null, resultado: { tarea: 'T8' } });
        }
        return si({});
    }
    if (o.method && o.method !== 'GET') return si({});
    m = /^\/objetos\/(idea:.+)$/.exec(ruta);
    if (m) {
        leidos.push(m[1]);
        return si({ direccion: m[1], tipo: 'idea', titulo: ideaDe(m[1])?.titulo ?? m[1],
            acciones: [{ nombre: 'anotar', params: { texto: '' } }, { nombre: 'tarea', params: { titulo: '' } }] });
    }
    if (ruta === '/config') return si({ bloques: [{ clave: 'gantt', nombre: 'gantt', color: '', dentro: 'proyectos' }], atajos: [], dashboard: { orden: [], ocultas: [] }, columnas: {}, agrupar: {}, filtros: {} });
    if (ruta === '/proyectos') return si(JSON.parse(JSON.stringify(PROYECTOS)));
    if (ruta === '/productos') return si(JSON.parse(JSON.stringify(PRODUCTOS)));
    return si({});
};

await build({
    stdin: { contents: "export { Dashboard } from './vistas/dashboard/panel'; export * as LP from './web/proyectos-lista'; export * as ID from './vistas/dashboard/ideas';",
        resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'error', loader: { '.css': 'text' },
});
const { Dashboard, LP, ID } = require(outfile);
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
const visibles = () => qs('#proyectos .proy').filter(f => !f.hidden).map(f => f.querySelector('.item-titulo')?.textContent ?? f.dataset.nombre);
const secciones = () => qs('#proyectos .proy-sec-cab').filter(c => !c.hidden).map(c => c.dataset.sec);
const filaDe = titulo => qs('#proyectos .proy').find(f => f.querySelector('.item-titulo')?.textContent === titulo);
const dirDe = titulo => PRODUCTOS.productos.flatMap(x => x.ideas).find(i => i.titulo === titulo).direccion;
const enMenu = () => [...document.querySelectorAll('.ventana-menu .item')];
const titulosMenu = () => enMenu().map(x => x.querySelector('.item-titulo')?.textContent);
const escribirEnVentana = async (texto) => {
    await hasta(() => document.querySelector('.ventana-texto input'), 'la ventana para escribir');
    const inp = document.querySelector('.ventana-texto input');
    inp.value = texto;
    inp.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
};
const columnas = () => qs('#proyectos.tablero .tablero-col').map(c => `${c.dataset.col}:${c.querySelector('.tablero-cuenta').textContent}`);
const tarjeta = dir => q(`#proyectos.tablero .tarjeta-t[data-valor="${dir}"]`);
const columna = v => q(`#proyectos.tablero .tablero-col[data-col="${v}"]`);
const evento = (el, tipo) => el.dispatchEvent(new w.Event(tipo, { bubbles: true, cancelable: true }));
const arrastrar = (t, col) => { evento(t, 'dragstart'); evento(col, 'dragover'); evento(col, 'drop'); evento(t, 'dragend'); };

// ── 0. lo puro: las ideas como unidades, con su producto como un campo que no se muda ──
const leidas = ID.ideasLeidas(PRODUCTOS, PROYECTOS.proyectos);
assert.equal(leidas.unidades.length, 5);
const alertas = leidas.unidades.find(p => p.nombre === 'Alertas por correo');
assert.deepEqual([alertas.ruta, alertas.arquetipo, alertas.valores.producto, alertas.valores.valor, alertas.bloqueados.producto],
    [dirDe('Alertas por correo'), 'idea:servicios', 'casa/servicios/vigia', 'alto', ID.NO_SE_MUDA]);
assert.deepEqual(Object.keys(leidas.declaraciones['idea:servicios']), ['estado', 'titulo', 'producto', 'valor', 'esfuerzo']);
assert.ok(ID.puntaje(alertas) > ID.puntaje(leidas.unidades.find(p => p.nombre === 'Informe impreso')), 'más valor y menos esfuerzo, más arriba');

// ── 1. una pestaña más, con su lista y su tablero ──
localStorage.clear();
const d = await cargar();
await hasta(() => pestanas().includes('~ideas'), 'la pestaña de las ideas, al leer telar productos');
assert.deepEqual(pestanas(), ['obras*', 'vende', '~ideas']);
clic(pestana('~ideas'));
await hasta(() => q('.proy-dos')?.dataset.vista === 'ideas', 'la pestaña de las ideas');
assert.deepEqual(pestanas(), ['obras', 'vende', '~ideas*']);
assert.deepEqual(fila(), ['lista*', 'tablero'], 'su lista y su tablero; ni la tabla ni el gantt');
assert.ok(q('#barra-dia [data-accion="idea-nueva"]'), '«+ idea», en la barra');

// ── 2. el backlog: por estado, en su orden; primero lo de más valor; las descartadas, detrás de «ver» ──
await hasta(() => visibles().length === 4, 'las ideas, sin la descartada');
assert.deepEqual(secciones(), ['idea:idea', 'idea:priorizada', 'idea:lanzada']);
assert.deepEqual(visibles(), ['Alertas por correo', 'Informe impreso', 'Mapa de señales', 'Modo oscuro']);
assert.equal(filaDe('Alertas por correo').querySelector('.tareas-p').textContent, '1', 'sus tareas abiertas, en su columna');
assert.ok(filaDe('Alertas por correo').querySelector('[data-col="campo:valor"] .celda'), 'su valor, que se cambia en su celda');
assert.ok(q('.encabezado'), 'con su encabezado');
assert.ok(q('.proy-lista .filtros-grupo[data-grupo="campo.producto"]'), 'su producto filtra');
assert.ok(q('.proy-lista .filtros-grupo[data-grupo="campo.estado"]'), 'y su estado');
clic(q('.proy-lista .filtros-grupo[data-grupo="ver"] .filtros-op'));
await hasta(() => visibles().includes('Fax semanal'), 'ver las descartadas');
clic(q('.proy-lista .filtros-grupo[data-grupo="ver"] .filtros-op'));
await hasta(() => !visibles().includes('Fax semanal'), 'sin las descartadas');
// buscar mira también su texto y su producto
const buscar = q('#buscar-p');
buscar.value = 'avise';
buscar.dispatchEvent(new w.Event('input', { bubbles: true }));
await hasta(() => visibles().join() === 'Alertas por correo', 'lo que dice su texto');
buscar.value = 'tablero';
buscar.dispatchEvent(new w.Event('input', { bubbles: true }));
await hasta(() => visibles().join() === 'Modo oscuro', 'su producto');
buscar.value = '';
buscar.dispatchEvent(new w.Event('input', { bubbles: true }));
await hasta(() => visibles().length === 4, 'sin buscar');

// clic derecho en una fila: el menú de la idea (sus acciones, del objeto)
filaDe('Informe impreso').dispatchEvent(new w.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
await hasta(() => leidos.includes(dirDe('Informe impreso')) && enMenu().length, 'su menú');
assert.ok(enMenu().some(x => /anotar/.test(x.textContent)), 'con sus acciones');
document.querySelector('dialog').close();  // ⎋ lo atiende el <dialog>, que happy-dom no lanza con una tecla
await hasta(() => !enMenu().length, 'cerrado');

// ── 3. su estado se cambia en su celda: con su versión, y cambia de sección ──
clic(filaDe('Informe impreso').querySelector('[data-col="campo:estado"] .celda'));
await hasta(() => enMenu().length, 'el menú de su estado');
enMenu().find(x => x.querySelector('.item-titulo')?.textContent === 'evaluando').click();
await hasta(() => pedidos.length === 1, 'el pedido');
assert.deepEqual(pedidos[0], { direccion: dirDe('Informe impreso'), campo: 'estado', valor: 'evaluando', version: 'v1' });
await hasta(() => secciones().includes('idea:evaluando'), 'en su sección nueva');
assert.deepEqual(secciones(), ['idea:idea', 'idea:evaluando', 'idea:priorizada', 'idea:lanzada']);
await hasta(() => /deshacer/.test(q('#campos-pie')?.textContent ?? ''), '«deshacer», al pie');

// ── 4. su detalle: sus campos, su texto, sus tareas, y lo que se le hace al pie ──
clic(filaDe('Alertas por correo').querySelector('[data-accion="proy-sel"]'));
await hasta(() => q('#proy-det .det-cab')?.dataset.mismo === dirDe('Alertas por correo'), 'su detalle');
assert.match(q('#proy-det .det-va').textContent, /idea · de Vigía de mercado \(servicios\)/);
assert.deepEqual(qs('#proy-det .idea-det h2.sec').map(h => h.firstChild.textContent.trim()), ['datos', 'texto', 'tareas']);
assert.ok(q('#proy-det .det-campos [data-campo="valor"]'), 'su valor, que se cambia ahí');
assert.ok(q('#proy-det .det-campos [data-campo="producto"]')?.closest('.solo-lectura') || q('#proy-det .det-campos .solo-lectura'), 'su producto no se muda');
assert.match(q('#proy-det .idea-det').textContent, /creada/, 'y lo que escribe telar en su archivo');
assert.ok(q('#proy-det .md.det-doc:not(.prosa)'), 'su texto, con la letra del visor');
assert.equal(q('#proy-det .det-doc strong')?.textContent, 'avise', 'su texto, en markdown');
assert.deepEqual(qs('#proy-det .tarea-idea').map(t => t.querySelector('.item-titulo').textContent), ['Probar el envío']);
assert.match(q('#proy-det .idea-det .det-pie').textContent, /valor: — → alto/, 'lo último de su historia');
assert.deepEqual(qs('#proy-pie [data-accion="idea-pie"]').map(b => b.dataset.valor), ['archivo', 'hilo', 'tarea', 'anotar']);
assert.ok(!q('#proy-pie .mensaje'), 'sin barra propia: la de la página (web/barra-unica.ts) habla de ella');
{
    const { llave, direccion, sobre, titulo, clase } = d.abierto(), suya = dirDe('Alertas por correo');
    assert.deepEqual({ llave, direccion, sobre, titulo, clase }, { llave: suya, direccion: suya, sobre: suya, titulo: 'Alertas por correo', clase: 'cosa' },
        'se ve su dirección; cómo se llama, en el globo');
}
// una tarea desde ella: su título, y la idea la muestra
clic(q('#proy-det .idea-tarea-nueva [data-accion="idea-tarea"]') ?? q('#proy-det .idea-tarea-nueva'));
await escribirEnVentana('Escribir el aviso');
await hasta(() => pedidos.some(x => x.accion === 'tarea'), 'el pedido de la tarea');
assert.deepEqual(pedidos.find(x => x.accion === 'tarea'), { direccion: dirDe('Alertas por correo'), accion: 'tarea', params: { titulo: 'Escribir el aviso' } });
await hasta(() => qs('#proy-det .tarea-idea').length === 2, 'su tarea nueva, entre las suyas');

// ── 5. el tablero: por su estado; arrastrar lo cambia; por producto, no se mueve ──
clic(vista('tablero'));
await hasta(() => q('#proyectos.tablero'), 'el tablero');
assert.deepEqual(fila(), ['lista', 'tablero*']);
assert.deepEqual(columnas(), ['idea:1', 'evaluando:1', 'priorizada:1', 'en-curso:0', 'lanzada:1', 'descartada:0', ':0'], 'cada una cuenta lo que se ve: la descartada, no');
assert.ok(tarjeta(dirDe('Fax semanal')).hidden, 'la descartada, escondida como en la lista');
assert.match(tarjeta(dirDe('Mapa de señales')).textContent, /Vigía de mercado/, 'su producto, al lado');
arrastrar(tarjeta(dirDe('Mapa de señales')), columna('en-curso'));
await hasta(() => pedidos.some(x => x.campo === 'estado' && x.valor === 'en-curso'), 'el pedido del arrastre');
await hasta(() => columnas().join().includes('en-curso:1'), 'en su columna nueva');
clic(q('#barra-dia [data-accion="proy-tablero-campo"]'));
await hasta(() => enMenu().length, 'el menú de los campos');
assert.deepEqual(titulosMenu(), ['estado', 'producto', 'valor', 'esfuerzo']);
enMenu()[1].click();
await hasta(() => columnas().join() === 'casa/servicios/vigia:3,casa/servicios/tablero:1,casa/productos/observatorio:0', 'el tablero por producto');
assert.ok(!tarjeta(dirDe('Mapa de señales')).hasAttribute('draggable'), 'una idea no se muda de producto');
assert.match(tarjeta(dirDe('Mapa de señales')).title, /no se muda a otro/);
assert.ok(!columna('casa/servicios/vigia').dataset.suelta, 'ni recibe: ninguna se muda');
clic(vista('lista'));
await hasta(() => !q('#proyectos.tablero') && q('#proyectos.ideas'), 'de vuelta en el backlog');

// ── 6. «+ idea»: de qué producto y su título; queda elegida ──
clic(q('#barra-dia [data-accion="idea-nueva"]'));
await hasta(() => enMenu().length, 'los productos');
assert.deepEqual(titulosMenu(), ['Vigía de mercado', 'Tablero', 'Observatorio de entorno']);
enMenu()[2].click();
await escribirEnVentana('Mapa de calor');
await hasta(() => pedidos.some(x => x.accion === 'crear'), 'el pedido de crearla');
assert.deepEqual(pedidos.find(x => x.accion === 'crear'), { direccion: 'idea:', accion: 'crear', params: { producto: 'casa/productos/observatorio', titulo: 'Mapa de calor' } });
await hasta(() => q('#proy-det .det-cab')?.dataset.mismo === dirDe('Mapa de calor'), 'la nueva, elegida');
assert.ok(filaDe('Mapa de calor'), 'en el backlog');

// ── 7. una idea del detalle de su producto se abre aquí ──
clic(pestana('vende'));
await hasta(() => q('.proy-dos')?.dataset.vista === 'productos', 'productos');
clic(q('#proyectos .proy[data-valor="casa/servicios/vigia"] [data-accion="proy-sel"]'));
await hasta(() => qs('#proy-det .idea-producto').length === 4, 'sus ideas, en su detalle');
assert.ok(q('#proy-det .idea-nueva [data-accion="idea-nueva"]') || q('#proy-det .idea-nueva'), 'y «+ idea»');
clic(qs('#proy-det .idea-producto').map(x => x.querySelector('[data-accion="prod-idea"]')).find(Boolean));
await hasta(() => q('.proy-dos')?.dataset.vista === 'ideas' && q('#proy-det .det-cab')?.dataset.mismo?.startsWith('idea:casa/servicios/vigia/'), 'la idea, en su pestaña');
assert.deepEqual(pestanas(), ['obras', 'vende', '~ideas*']);

// ── 8. se recuerda: al recargar, la pestaña de las ideas ──
await cargar();
await hasta(() => q('.proy-dos')?.dataset.vista === 'ideas', 'recargada, en las ideas');

console.log('ideas: todo bien');
process.exit(0);
