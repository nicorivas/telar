// Prueba de la revisión de «tareas», el orden con que abre (vistas/dashboard/vista.ts, `seccionRevision`; lista-tareas.ts), con la
// vista y la lista de verdad en un DOM (happy-dom):
//
// · arriba, lo que pide a la persona: sus tareas (con un impedimento o una decisión; las urgentes primero) y los cierres inferidos por confirmar; debajo,
//   plegado y por proyecto, lo vencido y lo que no tiene dueño; las que pospuso, plegadas; al final, los huecos. Lo demás no sale;
// · cada fila dice por qué está; rige el mundo (y el área y el estado: filtro-area-estado.mjs) y no el responsable; buscando sale todo lo que calza;
// · h confirma un cierre y su botón lo reabre, al instante; d responde la decisión;
// · lo que se abre se recuerda; elegir la importancia da la lista de siempre, y otro clic vuelve.
// Corre en Node: npm run prueba:revision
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'revision-')), 'revision.cjs');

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
    return { ok: true, status: 200, json: async () => (/tarea:T2(\?|$)/.test(decodeURIComponent(String(url))) ? { direccion: 'tarea:T2', campos: { espera: 'pregunta:casa/x' }, acciones: [] } : {}), text: async () => '{}', headers: new Headers() };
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


P.recibir({ raiz: '/casa', areas: [], fallas: [], listas: [], campos: {}, programas: [], proyectos: [proy('obras/faro', 'Faro'), proy('obras/puerto', 'Puerto')] }, {});
const cerro = (id, dias, razon) => tarea(id, { hecho: true, cierre: { como: 'hecha', razon: `inferida: ${razon}`, fecha: en(-dias) } });
const filas = [
    tarea('T1', { mia: true, impedimento: 'firma · la notaría', cuando: en(-3), mundo: 'trabajo' }),   // me espera, y está vencida: arriba y no dos veces
    tarea('T2', { mia: true, decision: 'pregunta:casa/x', cuando: en(9), mundo: 'personal' }),         // me espera una decisión
    tarea('T3', { dueno: 'Leo', cuando: en(-2), mundo: 'trabajo' }),                                   // de otro, vencida
    tarea('T4', { mundo: 'trabajo', cuando: en(4) }),                                                  // sin dueño
    tarea('T5', { dueno: 'Leo', cuando: en(4), mundo: 'trabajo' }),                                    // en orden: no sale
    tarea('T6', { proyecto: '', dueno: 'Leo', cuando: en(-1), mundo: 'personal' }),                    // vencida, sin proyecto
    tarea('T7', { mia: true, impedimento: 'pago', aparece: en(5), cuando: en(9) }),                    // pospuesta: con las demás, y dice su día
    cerro('T8', 6, 'el corte ya pasó'), cerro('T9', 1, 'llegó el correo'),
];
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
raiz.querySelector('.orden [data-id="tareas:revision"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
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
const abrirSec = n => clic(cab(n).querySelector('.item-titulo'));
const de = id => [...raiz.querySelectorAll('#tareas-t .tarea')].find(f => JSON.parse(f.dataset.valor)[1] === id);
const rige = () => q('#revisar').dataset.orden;
const DE_ENTRADA = { 'me esperan': ['T2', 'T1', 'T7'], 'cierres por confirmar': ['T9', 'T8'], Faro: [], 'sin proyecto': [], huecos: [] };

// ── 1. arriba abierto, lo demás plegado con sus cuentas ──
assert.equal(rige(), 'revision');
assert.deepEqual(seVe(), DE_ENTRADA);
assert.match(dice('Faro'), /1 vencida/); assert.match(dice('Faro'), /1 sin dueño/);
assert.ok(!cabs().some(c => /las demás/.test(c.textContent)), 'lo que no hay que revisar no sale');

// ── 1b. la que pospuso: con las demás, y con su día ──
assert.match(de('T7').querySelector('.de-desde').textContent, /\d+-[a-z]{3}/);

// ── 2. abrir una, y que se recuerde ──
abrirSec('Faro');
assert.deepEqual(seVe().Faro, ['T3', 'T4'], 'lo vencido y lo sin dueño; lo que ya está arriba no se repite');
lista.pintar(); await dormir();
assert.deepEqual(seVe().Faro, ['T3', 'T4'], 'sigue abierta');
assert.ok(localStorage.getItem('telar.tareas.plegado.revision'), 'y queda guardado');
abrirSec('sin proyecto'); abrirSec('huecos');
assert.deepEqual(seVe().huecos, ['Puerto: sin tareas']);
assert.deepEqual(seVe()['sin proyecto'], ['T6']);
lista.pintar(); await dormir();
assert.deepEqual([seVe().Faro, seVe()['sin proyecto']], [['T3', 'T4'], ['T6']], 'con todas abiertas, siguen todas');

// ── 3. por qué está cada una ──
assert.match(de('T1').textContent, /firma/); assert.match(de('T2').textContent, /espera tu decisión/);
assert.match(de('T4').textContent, /sin dueño/); assert.match(de('T9').textContent, /llegó el correo/);

// ── 4. el orden por importancia: lo mío, sin los cierres de otros ──
orden('revision');
assert.equal(rige(), 'importancia');
assert.deepEqual(nombres(), [], 'sin secciones');
assert.ok(de('T8').hidden && de('T9').hidden, 'los cierres, solo en la revisión');
orden('revision');
assert.equal(rige(), 'revision');

// ── 5. un cierre: h lo confirma, el botón lo reabre; las teclas que no aplican no hacen nada ──
clic(de('T9')); await dormir(200);
pedidos.length = 0;
await tablero.teclas.get('p')(); await tablero.teclas.get('a')();
assert.deepEqual(pedidos, [], 'p y a no aplican a un cierre');
await tablero.teclas.get('h')(); await dormir(30);
assert.ok(pedidos.some(([u]) => u === 'tarea:T9/acciones/confirmar'), JSON.stringify(pedidos));
assert.deepEqual(seVe()['cierres por confirmar'], ['T8'], 'se va al instante');
filas.splice(filas.findIndex(f => f.id === 'T9'), 1);  // lo que telar da después: confirmada, ya no viaja
await lista.acciones['tareas-soltar'](`reabrir|${de('T8').dataset.valor}`); await dormir(30);
assert.ok(pedidos.some(([u]) => u === 'tarea:T8/acciones/reabrir'));
assert.ok(!seVe()['cierres por confirmar']?.length, 'reabierta, deja de ser un cierre');
assert.ok(seVe().Faro.includes('T8'), 'y vuelve a lo pendiente: aquí, sin dueño');

// ── 6. rige el mundo y no el responsable; buscando, sale todo lo que calza ──
const guardado = () => JSON.parse(localStorage.getItem('telar.dashboard.estado') ?? '{}');
assert.equal(guardado().ver, 'mias');
const i = q('#buscar-t'), busca = v => { i.value = v; i.dispatchEvent(new w.Event('input', { bubbles: true })); };
busca('T5');
assert.deepEqual(seVe(), { 'las demás': ['T5'] }, 'buscando, también la que no tiene nada que revisar, y abierta');
busca('T7');
assert.deepEqual(seVe(), { 'me esperan': ['T7'] }, 'y la pospuesta');
busca('');
assert.ok(!seVe()['las demás']);

// ── 7. d responde la decisión de la elegida ──
const contestadas = [];
tablero.contestar = async (...x) => { contestadas.push(x[0]); return true; };
clic(de('T2')); await dormir(200);
await tablero.teclas.get('d')(); await dormir(30);
assert.deepEqual(contestadas, ['pregunta:casa/x']);
clic(de('T1')); await dormir(200);
await tablero.teclas.get('d')(); await dormir(30);
assert.equal(contestadas.length, 1, 'la que no espera una decisión, no');

// ── 8. los filtros de la lista son de la lista: elegir uno la pide ──
clic(q('.filtros-op[data-id="ver:vencidas"]'));
assert.equal(rige(), 'importancia');
console.log('revision: ok');
process.exit(0);
