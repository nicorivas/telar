// Prueba de «tareas» ordenada por clase, en secciones (vistas/dashboard/dia.ts, `grupoDe`; vista.ts, `SECCIONES`), con la vista y
// la lista de verdad en un DOM (happy-dom):
//
// · cada tarea va en una sola: las de cadencia, sean de quien sean; de las demás, las mías, las de un agente y las de otros;
// · van en ese orden, los huecos juntos al final, y una sección sin nada no sale; adentro, el orden de siempre;
// · se pliegan, y lo que se pliega por clase no toca lo plegado por proyecto;
// · los filtros las acortan: en «mías», las mías y las mías de cadencia; un hueco es del proyecto, y sale con sus reglas.
// Corre en Node: npm run prueba:por-clase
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'por-clase-')), 'por-clase.cjs');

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
        export * as D from './vistas/dashboard/dia'; export * as O from './vistas/dashboard/optimista'; export * as C from './vistas/dashboard/cobertura'; export * as P from './web/proyectos-lista';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { montarDia, PantallaListaTareas, D, O, C, P } = require(outfile);
const dormir = (ms = 10) => new Promise(r => setTimeout(r, ms));


const en = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const HOY = en(0);
const tarea = (id, o = {}) => ({ texto: `la tarea ${id}`, id, ref: id, proveedor: 'tareas', direccion: `tarea:${id}`, ficha: true, hecho: false, en_curso: false,
    mia: false, origen: '', url: '', hilo: '', ruta: '', proyecto: 'obras/faro', cuando: null, ...o });
const proy = (ruta, nombre) => ({ ruta, nombre, arquetipo: 'proyecto', estado: 'Activo', estado_completo: 'Activo', plazo: null });

// ── 1. en qué grupo va cada una ──
for (const [que, f, grupo] of [['mía', { mia: true }, 'persona'], ['lo será', { sera_mia: true }, 'persona'], ['de un agente', { quien_la_tiene: 'agente' }, 'agente'],
    ['de cadencia y mía', { mia: true, clase_tarea: 'cadencia' }, 'cadencia'], ['de cadencia y de un agente', { quien_la_tiene: 'agente', clase_tarea: 'cadencia' }, 'cadencia'],
    ['de otra persona', { quien_la_tiene: 'persona' }, ''], ['espera a alguien', { quien_la_tiene: 'tercero' }, ''], ['no dice', {}, '']]) assert.equal(D.grupoDe(f), grupo, que);

// ── la página ──
let filas = [tarea('T1', { mia: true, cuando: en(4) }), tarea('T2', { mia: true, cuando: en(-3) }), tarea('T3', { quien_la_tiene: 'agente', dueno: 'Faro' }),
    tarea('T4', { mia: true, clase_tarea: 'cadencia' }), tarea('T5', { quien_la_tiene: 'agente', clase_tarea: 'cadencia', proyecto: 'obras/molino' }),
    tarea('T6', { quien_la_tiene: 'tercero', dueno: 'Ana' })];
P.recibir({ raiz: '/casa', areas: [], fallas: [], listas: [], campos: {}, programas: [], proyectos: [proy('obras/faro', 'Faro'), proy('obras/puerto', 'Puerto'), proy('obras/molino', 'Molino')] }, {});
const dia = () => ({ ahora: '', fecha: HOY, nombreDia: '', semana: 1, agenda: [], declarados: ['tareas'], fallas: [], numeros: {}, ...D.repartir(filas, HOY) });
const raiz = document.createElement('div');
document.body.appendChild(raiz);
let lista;
const vista = montarDia(raiz, m => lista?.acciones[m.accion]?.(m.valor ?? '', m));
const tablero = {
    pantalla: 'revisar', teclas: new Map(), panel: { visible: true }, ir() {}, montar() {}, accion: async () => {},
    pintar: h => vista.pintar(h.join('')), parcial: (id, h) => vista.parcial(id, h),
    dia: () => O.conLoPendiente(D.conLoSalido(dia())), diaLeido: async () => dia(), actualizar: async () => {},
    tareas: { decididas: new Set(), olvidarFicha() {} }, contestar: async () => true,
    proyectos: { deFila: f => P.lista().find(p => p.ruta === f.proyecto), asegurar: async () => {} },
};
lista = tablero.lista = new PantallaListaTareas(tablero);
lista.pintar();
await dormir();
const q = s => raiz.querySelector(s);
const clic = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const orden = k => clic(q(`.orden [data-id="tareas:${k}"]`));
const cabs = () => [...raiz.querySelectorAll('#tareas-t > .item.cabecera')];
const cab = n => cabs().find(x => x.querySelector('.item-titulo').textContent === n);
const nombres = () => cabs().map(x => x.querySelector('.item-titulo').textContent);
const dice = n => [...cab(n).querySelectorAll('.item-sufijo')].map(x => x.textContent.trim().replace(/\d+-[a-z]{3}$/, 'X')).filter(Boolean).join(' ');
const seVe = () => { const s = {}; let k = ''; for (const x of q('#tareas-t').children) {
    if (x.matches('.item.cabecera')) s[k = x.querySelector('.item-titulo').textContent] = [];
    else if (!x.hidden && x.matches('.tarea')) (s[k] ??= []).push(JSON.parse(x.dataset.valor)[1]);
    else if (x.matches('.hito')) s[k].push(`${x.querySelector('.item-titulo').textContent}: ${x.querySelector('.item-meta').textContent}`);
} return s; };
const dueno = async n => { clic(q('.filtros-grupo[data-grupo="dueno"]')); await dormir(); [...document.querySelectorAll('.ventana-menu .item')].find(x => x.querySelector('.item-titulo').textContent === n).click(); await dormir(); };
const HUECOS = ['Molino: 1 sin fecha', 'Puerto: sin tareas'];

// ── 2. en «mías», que es como abre ──
orden('cla');
assert.deepEqual(seVe(), { mías: ['T2', 'T1'], cadencia: ['T4'], huecos: HUECOS });
assert.deepEqual([dice('mías'), dice('cadencia'), dice('huecos')], ['2 1 vencida', '1', '2']);

// ── 3. con todas ──
await dueno('mías');  // la que rige, otra vez: se suelta
if (!seVe()['de un agente']) await dueno('las demás');
const s = seVe();
assert.deepEqual([s['de un agente'], s['de otros'], s.huecos], [['T3'], ['T6'], HUECOS]);
assert.deepEqual(nombres().slice(-4), ['de un agente', 'cadencia', 'de otros', 'huecos'], 'en su orden, no por nombre');

// ── 4. plegar por clase no pliega por proyecto ──
clic(cab('huecos').querySelector('[data-accion="tareas-solo"]'));
assert.deepEqual(Object.values(seVe()).filter(x => x.length), [HUECOS], 'sola');
orden('proy');
assert.ok(seVe().Faro.length, 'los proyectos siguen abiertos');
orden('cla');
assert.deepEqual(Object.values(seVe()).filter(x => x.length), [HUECOS], 'y se recuerda');
clic(cab('huecos').querySelector('[data-accion="tareas-solo"]'));

// ── 5. los filtros ──
clic(q('.filtros-op[data-id="modo:vencidas"]'));
assert.equal(seVe().huecos, undefined, 'con otro filtro, los huecos no');
clic(q('.filtros-op[data-id="modo:todas"]'));
const i = q('#buscar-t'); i.value = 'puer'; i.dispatchEvent(new w.Event('input', { bubbles: true }));
assert.deepEqual(seVe(), { huecos: ['Puerto: sin tareas'] });

console.log('por-clase: ok');
process.exit(0);
