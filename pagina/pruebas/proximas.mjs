// Prueba de las próximas y de las de cadencia en «tareas» (vistas/dashboard/dia.ts, lista-tareas.ts, vista.ts, tareas.ts), con
// la vista y la lista de verdad en un DOM (happy-dom):
//
// · una tarea con `aparece` después de hoy no está entre las pendientes: el día las reparte, también con lo que cambió;
// · la lista no las muestra ni las cuenta, y su interruptor dice cuántas son; prendido, van al final, cada una con su día, y se
//   recuerda; con «mías» puesto cuentan las que serán mías; si lo buscado solo calza con próximas, la lista vacía lo dice;
// · la de cadencia lleva su ícono y su palabra, tenues, y nada que diga urgencia; el filtro «clase» las separa, y sin ninguna no está;
// · posponer pide solo desde cuándo se muestra; si es después de cuándo vence pregunta qué pasa con el plazo (moverlo también,
//   o mostrarla el día en que vence), y cancelar no manda nada; «ya» la trae de vuelta; la de otro proveedor mueve su fecha;
// · posponer se nota: la fila dice el día al tiro, por «desde» va donde le toca, un aviso lo confirma con deshacer (también con los
//   avisos en «urgentes»), y si telar dice que no la fila vuelve y se dice por qué;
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
const columna = k => clic(q(`.encabezado [data-orden-tareas="${k}"]`));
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

// ── 2. en la lista: en su lugar, con su día ──
await abrir();
assert.deepEqual([...seVe()].sort(), ['T1', 'T2', 'T4', 'T5', 'X1'], 'abre en «mías», con las pospuestas');
assert.equal(cuenta('ver:mias'), 5, 'y se cuentan');
assert.match(filaDe('T4').querySelector('.de-desde').textContent, /\d+-[a-z]{3}/, 'cada una dice desde qué día');
assert.doesNotMatch(filaDe('T1').querySelector('.de-desde').textContent, /\d/);
assert.deepEqual([!!op('ver:proximas'), !!op('ver:pospuestas'), !!q('#tareas-t > [data-id="#pospuestas"]')], [false, false, false], 'sin interruptor, filtro ni grupo aparte');
{
    // posponer una no la mueve, ni por importancia ni por cuándo vence; por «desde», va en su día
    const antes = seVe(), suya = filas.find(f => f.id === 'T1');
    suya.aparece = en(30); tablero.lista.pintar(); await dormir();
    assert.deepEqual(seVe(), antes, 'en su lugar de siempre');
    columna('dias');
    const porFecha = seVe();
    delete suya.aparece; tablero.lista.pintar(); await dormir();
    assert.deepEqual(porFecha, seVe(), 'cuándo vence no cambió');
    suya.aparece = en(30); columna('desde'); tablero.lista.pintar(); await dormir();
    assert.deepEqual(seVe().slice(0, 3), ['T5', 'T4', 'T1'], 'por «desde», primero la que toca antes');
    delete suya.aparece;
    columna('desde'); tablero.lista.pintar(); await dormir();
    assert.deepEqual(seVe(), antes);
}
await enMenu('resp', 'Faro');
assert.deepEqual([...seVe()].sort(), ['T3', 'T6'], 'las de otro, con las suyas');
clic(op('ver:mias'));
w.dispatchEvent(new w.Event('blur')); await dormir(20);  // el menú, abierto para elegir varios
buscar('t4');
assert.deepEqual(seVe(), ['T4'], 'el buscador las encuentra');
buscar('');

// ── 3. de cadencia ──
{
    const chip = [...filaDe('T2').querySelectorAll('span')].find(s => s.title.startsWith('cadencia:'));
    assert.equal(chip.textContent.trim().replace(/^\S+\s+/u, ''), 'cadencia', 'su palabra, tras su ícono');
    assert.equal(chip.querySelector('.i').textContent, '\u{f07da}', 'un ícono propio');
    assert.ok(chip.classList.contains('tono-tenue'), 'en la tinta de los datos: no dice urgencia');
    assert.ok(![...filaDe('T1').querySelectorAll('span')].some(s => s.title.startsWith('cadencia:')), 'la de siempre no lleva nada');
    assert.deepEqual([cuenta('clase:contingencia'), cuenta('clase:cadencia')], [3, 2]);
    await enMenu('clase', 'cadencia');
    assert.deepEqual([...seVe()].sort(), ['T2', 'T4']);
    await enMenu('clase', 'cadencia');
    assert.equal(seVe().length, 5, 'otro clic la suelta');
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
    assert.ok(seVe().includes('T1'), 'sigue en la lista');
    assert.match(filaDe('T1').querySelector('.de-desde').textContent, /\d+-[a-z]{3}/, 'con su día');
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

// ── 4b. se nota: la fila al tiro, un aviso con deshacer, el orden por fecha, y la falla con su porqué ──
{
    const avisos = () => [...document.querySelectorAll('.web-aviso')];
    const limpiar = () => avisos().forEach(a => a.remove());
    const aviso = re => avisos().find(a => re.test(a.textContent));
    O.olvidarTodo();
    filas = [tarea('T1'), tarea('T2', { cuando: en(-3) }), tarea('T3', { cuando: en(2) }), proxima('T4', 5)];
    await abrir();
    columna('desde');
    assert.deepEqual(seVe(), ['T4', 'T2', 'T3', 'T1']);
    limpiar();
    // con los avisos del modo en «urgentes» también sale: lleva un botón
    document.body.dataset.avisos = 'urgentes';
    // el ícono del hover lo atiende tareas.ts, que pasa por `enLaLista`
    assert.ok(filaDe('T1').querySelector('[data-accion="posponer"]'));
    await O.enLaLista.hacer(`aplazar:${en(3)}`, filaDe('T1').dataset.valor);
    assert.match(filaDe('T1').querySelector('.de-desde').textContent, /\d+-[a-z]{3}/, 'la fila lo dice al tiro');
    assert.deepEqual(seVe(), ['T1', 'T4', 'T2', 'T3'], 'por «desde», donde le toca');
    assert.match(aviso(/^T1/).textContent, /^T1 pospuesta hasta el \d+-[a-z]{3} deshacer$/);
    // deshacer: como estaba, y telar lo sabe
    aviso(/^T1/).querySelector('button').click();
    await dormir();
    assert.doesNotMatch(filaDe('T1').querySelector('.de-desde').textContent, /\d/);
    assert.deepEqual(seVe(), ['T4', 'T2', 'T3', 'T1']);
    assert.deepEqual(pedidos.at(-1), ['tarea:T1/acciones/posponer', { fecha: 'none' }]);
    // una que ya esperaba vuelve a su día de antes
    await soltar(`aplazar:${en(8)}`, 'T4');
    aviso(/^T4/).querySelector('button').click();
    await dormir();
    assert.deepEqual(pedidos.at(-1), ['tarea:T4/acciones/posponer', { fecha: en(5) }]);
    // la vencida, con su plazo movido: vuelve a estar vencida (por la acción del plazo, que admite uno pasado)
    const p = soltar(`aplazar:${en(4)}`, 'T2');
    await dormir();
    opciones()[0].click();
    await p;
    assert.deepEqual([seVe().includes('T2'), filaDe('T2').dataset.dias], [true, '4']);
    assert.match(aviso(/^T2/).textContent, /pospuesta hasta el .*, y vence el /);
    aviso(/^T2/).querySelector('button').click();
    await dormir();
    assert.equal(filaDe('T2').dataset.dias, '-3');
    assert.deepEqual([pedidos.at(-1)[1].rol, pedidos.at(-1)[1].texto], ['fecha', en(-3)]);
    // si telar dice que no: la fila vuelve, se dice por qué, y no queda dicho que se pospuso
    limpiar();
    const bien = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: false, status: 422, json: async () => ({ detail: 'vence antes de ese día' }), text: async () => '{"detail":"vence antes de ese día"}', headers: new Headers() });
    await soltar(`aplazar:${en(1)}`, 'T3');
    await dormir();
    globalThis.fetch = bien;
    assert.doesNotMatch(filaDe('T3').querySelector('.de-desde').textContent, /\d/, 'la fila vuelve');
    assert.ok(aviso(/no se hizo «posponerla al .*» \(T3\): .*vence antes de ese día/), 'con su porqué');
    assert.ok(!aviso(/pospuesta hasta/), 'y sin decir que se pospuso');
    delete document.body.dataset.avisos;
    columna('desde');
}

// ── 5. sin ninguna de cadencia, sin su filtro ──
O.olvidarTodo();
filas = [tarea('T1'), tarea('T3', { mia: false, dueno: 'Faro' })];
await abrir();
assert.ok(!op('clase:cadencia'));
assert.deepEqual(seVe(), ['T1']);

// ── 6. el detalle de un proyecto ──
{
    const p = { ruta: 'obras/faro', nombre: 'Faro', arquetipo: 'proyecto', area: '' };
    const d = { ...DIA, pendientes: [tarea('T1')], proximas: [proxima('T4', 6, { clase_tarea: 'cadencia' }), proxima('T5', 2)] };
    const caja = document.createElement('div');
    caja.innerHTML = htmlDetalleProyecto({ p, pendientes: D.pendientes(d), proximas: D.proximas(d), aviso: '', readme: undefined });
    assert.deepEqual([...caja.querySelectorAll('[data-pane="pendientes"] .tarea')].map(f => f.dataset.ref), ['T1', 'T5', 'T4'], 'después de las demás, sin plegar');
    caja.innerHTML = htmlDetalleProyecto({ p, pendientes: [], proximas: D.proximas(d), aviso: '', readme: undefined });
    assert.equal(caja.querySelectorAll('[data-pane="resumen"] .tarea').length, 2, 'y en el resumen, si no hay otras');
}

console.log('proximas: ok');
process.exit(0);
