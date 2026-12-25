// Prueba de las próximas y de las de cadencia en «tareas» (vistas/dashboard/dia.ts, lista-tareas.ts, vista.ts, tareas.ts), con
// la vista y la lista de verdad en un DOM (happy-dom):
//
// · una tarea con `aparece` después de hoy no está entre las pendientes: el día las reparte, también con lo que cambió;
// · la lista no las muestra ni las cuenta, y su interruptor dice cuántas son; prendido, van al final, cada una con su día, y se
//   recuerda; con «mías» puesto cuentan las que serán mías; si lo buscado solo calza con próximas, la lista vacía lo dice;
// · la de cadencia lleva su ícono y su palabra, tenues, y nada que diga urgencia; el filtro «clase» las separa, y sin ninguna no está;
// · posponer pide solo desde cuándo se muestra; si es después de cuándo vence pregunta qué pasa con el plazo (moverlo también,
//   o mostrarla el día en que vence), y cancelar no manda nada; «ya» la trae de vuelta; la de otro proveedor mueve su fecha;
// · el detalle de un proyecto dice cuántas próximas tiene, plegadas.
// Corre en Node: npm run prueba:proximas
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'proximas-')), 'proximas.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement', 'Node',
    'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
    'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
const estilo = w.getComputedStyle.bind(w);
globalThis.getComputedStyle = w.getComputedStyle = el => (el.classList?.contains('tareas-dos') ? { gridTemplateColumns: '600px 1px 400px' } : estilo(el));
const pedidos = [];
globalThis.fetch = async (url, init = {}) => {
    if (init.method && init.method !== 'GET') pedidos.push([decodeURIComponent(String(url)).split('/').slice(-3).join('/'), JSON.parse(init.body ?? '{}').params]);
    return { ok: true, status: 200, json: async () => ({}), text: async () => '{}', headers: new Headers() };
};

await build({
    stdin: { contents: `export { montarDia } from './vistas/dashboard/vista'; export { PantallaListaTareas } from './vistas/dashboard/lista-tareas';
        export * as D from './vistas/dashboard/dia'; export * as O from './vistas/dashboard/optimista'; export { htmlDetalleProyecto } from './vistas/dashboard/proyectos';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { montarDia, PantallaListaTareas, D, O, htmlDetalleProyecto } = require(outfile);
const dormir = (ms = 10) => new Promise(r => setTimeout(r, ms));


const en = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const tarea = (id, o = {}) => ({ texto: `la tarea ${id}`, id, ref: id, proveedor: 'tareas', direccion: `tarea:${id}`, ficha: true, hecho: false, en_curso: false,
    mia: true, origen: '', url: '', hilo: '', ruta: '', proyecto: 'obras/faro', prioridad: 2, tamano: 'rapida', cuando: null, ...o });
const proxima = (id, n, o = {}) => tarea(id, { aparece: en(n), mia: false, sera_mia: true, ...o });
const DIA = { ahora: '', fecha: en(0), nombreDia: '', semana: 1, agenda: [], declarados: ['tareas'], fallas: [], numeros: {} };

// ── 1. el día las reparte ──
{
    const r = D.repartir([tarea('T1'), proxima('T2', 3), tarea('T3', { aparece: en(0) }), tarea('T4', { aparece: en(-2) })], DIA.fecha);
    assert.deepEqual([r.pendientes.map(f => f.id), r.proximas.map(f => f.id)], [['T1', 'T3', 'T4'], ['T2']], 'la de hoy ya apareció');
    const d = { ...DIA, ...r };
    assert.deepEqual(D.pendientes(d).map(p => p.ref), ['T1', 'T3', 'T4']);
    const cambios = (id, fila) => D.conCambios(d, { cambios: [{ n: 1, direccion: `tarea:${id}` }], filas: fila ? [fila] : [], casillas: null });
    const pospuesta = cambios('T1', proxima('T1', 5));
    assert.deepEqual([pospuesta.pendientes.map(f => f.id), D.proximas(pospuesta).map(p => p.ref)], [['T3', 'T4'], ['T2', 'T1']], 'pospuesta en otra parte: pasa, y la que aparece antes va primero');
    assert.deepEqual([cambios('T2', tarea('T2')).proximas, cambios('T2', tarea('T2')).pendientes.length], [[], 4], 'y vuelve');
    assert.deepEqual(cambios('T2').proximas, [], 'cerrada, se va');
    // al instante: el cambio pasa la fila de lado antes de que telar conteste
    O.encolar('tareas', 'T1', { aparece: en(2) }, { que: 'posponerla', hacer: () => new Promise(() => {}) });
    const o = O.conLoPendiente({ ...d, numeros: {} });
    assert.deepEqual([o.pendientes.map(f => f.id), o.proximas.map(f => f.id)], [['T3', 'T4'], ['T1', 'T2']]);
    O.olvidarTodo();
}

// ── la página ──
let filas = [tarea('T1', { cuando: en(9) }), tarea('T2', { cuando: en(-3), clase_tarea: 'cadencia', prioridad: 0 }), tarea('T3', { mia: false, dueno: 'Faro' }),
    proxima('T4', 6, { cuando: en(9), clase_tarea: 'cadencia' }), proxima('T5', 2), proxima('T6', 4, { sera_mia: false, dueno: 'Faro' }),
    tarea('X1', { proveedor: 'gestor', direccion: '', cuando: en(1) })];
const dia = () => ({ ...DIA, ...D.repartir(filas, DIA.fecha) });
let raiz, tablero;
async function abrir() {
    raiz?.remove();
    raiz = document.createElement('div');
    document.body.appendChild(raiz);
    let lista;
    const vista = montarDia(raiz, m => lista?.acciones[m.accion]?.(m.valor ?? '', m));
    tablero = {
        pantalla: 'revisar', teclas: new Map(), panel: { visible: true }, ir() {}, montar() {}, accion: async () => {},
        pintar: h => vista.pintar(h.join('')), parcial: (id, h) => vista.parcial(id, h),
        dia: () => O.conLoPendiente(D.conLoSalido(dia())), diaLeido: async () => dia(), actualizar: async () => {},
        tareas: { decididas: new Set(), olvidarFicha() {} }, contestar: async () => true, proyectos: { deFila: () => undefined, asegurar: async () => {} },
    };
    lista = tablero.lista = new PantallaListaTareas(tablero);
    lista.pintar();
    await dormir();
}
const q = s => raiz.querySelector(s);
const clic = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const idDe = f => JSON.parse(f.dataset.valor)[1];
const seVe = () => [...raiz.querySelectorAll('#tareas-t .tarea')].filter(f => !f.hidden).map(idDe);
const filaDe = id => [...raiz.querySelectorAll('#tareas-t .tarea')].find(f => idDe(f) === id);
const op = id => q(`.filtros-op[data-id="${id}"]`);
const cuenta = id => Number(op(id).querySelector('.filtros-cuenta').textContent);
/** Elegir en un grupo plegado: su menú. */
const enMenu = async (grupo, nombre) => {
    clic(q(`.filtros-grupo[data-grupo="${grupo}"]`));
    await dormir();
    [...document.querySelectorAll('.ventana-menu .item')].find(x => x.querySelector('.item-titulo').textContent === nombre).click();
    await dormir();
};
const buscar = t => { const i = q('#buscar-t'); i.value = t; i.dispatchEvent(new w.Event('input', { bubbles: true })); };

// ── 2. el interruptor ──
await abrir();
assert.deepEqual(seVe(), ['T2', 'X1', 'T1'], 'abre en «mías», sin las próximas');
assert.deepEqual([cuenta('modo:todas'), cuenta('ver:proximas'), op('ver:proximas').getAttribute('aria-pressed')], [3, 2, 'false'], 'dice cuántas de las próximas serán mías');
clic(op('ver:proximas'));
assert.deepEqual(seVe(), ['T2', 'X1', 'T1', 'T5', 'T4'], 'prendido: al final, la que aparece antes primero');
assert.deepEqual([cuenta('modo:todas'), op('ver:proximas').getAttribute('aria-pressed')], [5, 'true']);
assert.match(filaDe('T4').textContent, /desde el \d+-[a-z]{3}/, 'cada una dice desde qué día');
assert.doesNotMatch(filaDe('T1').textContent, /desde el/);
await enMenu('dueno', 'las demás');
assert.deepEqual(seVe(), ['T3', 'T6'], 'las demás, con las suyas');
await enMenu('dueno', 'mías');
await abrir();
assert.deepEqual(seVe(), ['T2', 'X1', 'T1', 'T5', 'T4'], 'se recuerda');
clic(op('ver:proximas'));
assert.deepEqual(seVe(), ['T2', 'X1', 'T1']);
buscar('t4');
assert.deepEqual(seVe(), []);
assert.match(q('#tareas-t-vacio').textContent, /una próxima/, 'nada se esconde sin decirlo');
clic(q('#tareas-t-vacio [data-accion="ver-proximas"]'));
assert.deepEqual(seVe(), ['T4']);
clic(op('ver:proximas'));
buscar('');

// ── 3. de cadencia ──
{
    const chip = [...filaDe('T2').querySelectorAll('span')].find(s => s.title.startsWith('cadencia:'));
    assert.equal(chip.textContent.trim().replace(/^\S+\s+/u, ''), 'cadencia', 'su palabra, tras su ícono');
    assert.equal(chip.querySelector('.i').textContent, '\u{f07da}', 'un ícono propio');
    assert.ok(chip.classList.contains('tono-tenue'), 'en la tinta de los datos: no dice urgencia');
    assert.ok(![...filaDe('T1').querySelectorAll('span')].some(s => s.title.startsWith('cadencia:')), 'la de siempre no lleva nada');
    assert.deepEqual([cuenta('clase:contingencia'), cuenta('clase:cadencia')], [2, 1]);
    await enMenu('clase', 'cadencia');
    assert.deepEqual(seVe(), ['T2']);
    await enMenu('clase', 'cadencia');
    assert.deepEqual(seVe(), ['T2', 'X1', 'T1'], 'otro clic la suelta');
}

// ── 4. posponer ──
const elegir = id => clic(filaDe(id));
const opciones = () => [...document.querySelectorAll('dialog[open] .item[data-k]')];
const rapida = texto => [...raiz.querySelectorAll('#tareas-pie [data-valor^="aplazar:"]')].find(b => b.textContent.includes(texto));
const soltar = (casilla, id) => tablero.lista.acciones['tareas-soltar'](`${casilla}|${filaDe(id).dataset.valor}`);
{
    // dentro del plazo: solo desde cuándo
    await soltar(`aplazar:${en(4)}`, 'T1');
    assert.deepEqual(pedidos.at(-1), ['tarea:T1/acciones/posponer', { fecha: en(4) }]);
    assert.ok(!seVe().includes('T1'), 'se va de la lista');
    assert.equal(cuenta('ver:proximas'), 3, 'y se cuenta entre las próximas');
    // más allá del plazo: se pregunta; cancelar no hace nada
    const antes = pedidos.length;
    let p = soltar(`aplazar:${en(4)}`, 'T2');
    await dormir();
    assert.equal(opciones().length, 1, 'vencida: no hay día en que mostrarla antes del plazo');
    assert.match(opciones()[0].textContent, /mover también cuándo vence/);
    document.querySelector('dialog[open]').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.querySelector('dialog[open]')?.close();
    await Promise.race([p, dormir(50)]);
    assert.equal(pedidos.length, antes, 'cancelada: nada');
    assert.ok(seVe().includes('T2'));
    p = soltar(`aplazar:${en(4)}`, 'T2');
    await dormir();
    opciones()[0].click();
    await p;
    assert.deepEqual(pedidos.at(-1), ['tarea:T2/acciones/posponer', { fecha: en(4), vence: en(4) }], 'los dos juntos, en un pedido');
    // una próxima, más allá del plazo: mostrarla el día en que vence
    clic(op('ver:proximas'));
    p = soltar(`aplazar:${en(20)}`, 'T4');
    await dormir();
    assert.equal(opciones().length, 2);
    opciones().find(x => /mostrarla el/.test(x.textContent)).click();
    await p;
    assert.deepEqual(pedidos.at(-1), ['tarea:T4/acciones/posponer', { fecha: en(9) }], 'el plazo queda como está');
    // «ya»: vuelve hoy
    elegir('T5');
    assert.ok(rapida('ya'), 'una próxima ofrece mostrarla ya');
    await soltar(`aplazar:${en(0)}`, 'T5');
    assert.deepEqual(pedidos.at(-1), ['tarea:T5/acciones/posponer', { fecha: en(0) }]);
    assert.equal(filaDe('T5').dataset.proxima, '0');
    assert.ok(seVe().includes('T5'), 'y es mía desde ya');
    // la de otro proveedor no dice desde cuándo se muestra: posponerla mueve su fecha
    await soltar(`aplazar:${en(5)}`, 'X1');
    assert.equal(pedidos.at(-1)[1].rol, 'fecha');
    assert.equal(filaDe('X1').dataset.dias, '5');
    // cuándo vence, aparte; antes del día en que iba a mostrarse, se muestra ya
    elegir('X1');
    await soltar('hoy', 'T6');
    assert.equal(pedidos.at(-1)[1].rol, 'fecha');
    assert.equal(filaDe('T6').dataset.proxima, '0');
}

// ── 5. sin ninguna, ni el interruptor ni el filtro ──
O.olvidarTodo();
filas = [tarea('T1'), tarea('T3', { mia: false, dueno: 'Faro' })];
await abrir();
assert.deepEqual([op('ver:proximas'), op('clase:cadencia')], [null, null]);
assert.deepEqual(seVe(), ['T1'], 'el interruptor prendido no estorba');

// ── 6. el detalle de un proyecto ──
{
    const p = { ruta: 'obras/faro', nombre: 'Faro', arquetipo: 'proyecto', area: '' };
    const d = { ...DIA, pendientes: [tarea('T1')], proximas: [proxima('T4', 6, { clase_tarea: 'cadencia' }), proxima('T5', 2)] };
    const caja = document.createElement('div');
    caja.innerHTML = htmlDetalleProyecto({ p, pendientes: D.pendientes(d), proximas: D.proximas(d), aviso: '', readme: undefined });
    const mas = caja.querySelector('details[data-k="proximas"]');
    assert.equal(mas.querySelector('summary').textContent, '2 próximas');
    assert.ok(!mas.open && mas.querySelectorAll('.tarea').length === 2, 'plegadas');
    caja.innerHTML = htmlDetalleProyecto({ p, pendientes: [], proximas: D.proximas(d), aviso: '', readme: undefined });
    assert.match(caja.textContent, /nada pendiente · 2 próximas, en su pestaña/);
}

console.log('proximas: ok');
process.exit(0);
