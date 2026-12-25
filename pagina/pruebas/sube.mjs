// Prueba de la prioridad que sube sola, en la página (telar.se_acerca la calcula; aquí, cómo se ve y dónde queda la fila):
//
// · la fila va donde la pone la prioridad de hoy, y dice por qué: «sesión en 3 días», en la tinta de los datos;
// · el globo de su círculo dice de qué evento, qué dice su archivo y cómo se fija; el de una con la suya escrita, no;
// · su detalle dice la de su archivo y la de hoy (prueba:lado-tarea).
// Corre en Node: npm run prueba:sube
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'sube-')), 'sube.cjs');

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
        export * as D from './vistas/dashboard/dia'; export * as O from './vistas/dashboard/optimista'; export * as F from './vistas/dashboard/fila-tarea';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { montarDia, PantallaListaTareas, D, O, F } = require(outfile);
const dormir = (ms = 10) => new Promise(r => setTimeout(r, ms));


const HOY = new Date().toISOString().slice(0, 10);
const tarea = (id, o = {}) => ({ texto: `la tarea ${id}`, id, ref: id, proveedor: 'tareas', direccion: `tarea:${id}`, ficha: true, hecho: false, en_curso: false,
    mia: true, origen: '', url: '', hilo: '', ruta: '', proyecto: '', cuando: null, prioridad: 2, ...o });
const sube = { por: 'sesión en 3 días', fecha: 'p/README.md#f-1a', dia: '2026-12-27', titulo: 'Riego' };
const filas = [tarea('T1'), tarea('T2', { prioridad: 1, sube }), tarea('T3', { prioridad: 1 })];
const dia = () => ({ ahora: '', fecha: HOY, nombreDia: '', semana: 1, agenda: [], declarados: ['tareas'], fallas: [], numeros: {}, ...D.repartir(filas, HOY) });

const raiz = document.createElement('div');
document.body.appendChild(raiz);
let lista;
const vista = montarDia(raiz, m => lista?.acciones[m.accion]?.(m.valor ?? '', m));
const tablero = {
    pantalla: 'revisar', teclas: new Map(), panel: { visible: true }, ir() {}, montar() {}, accion: async () => {},
    pintar: h => vista.pintar(h.join('')), parcial: (id, h) => vista.parcial(id, h),
    dia: () => O.conLoPendiente(D.conLoSalido(dia())), diaLeido: async () => dia(), actualizar: async () => {},
    tareas: { decididas: new Set(), olvidarFicha() {} }, contestar: async () => true, proyectos: { deFila: () => undefined, asegurar: async () => {} },
};
lista = tablero.lista = new PantallaListaTareas(tablero);
lista.pintar();
await dormir();
const xs = [...raiz.querySelectorAll('#tareas-t .tarea')], idDe = f => JSON.parse(f.dataset.valor)[1];
assert.deepEqual(xs.map(idDe), ['T2', 'T3', 'T1'], 'va con las de su prioridad de hoy');
const dato = f => [...f.querySelectorAll('.tarjeta-dato')].find(x => x.textContent.includes('sesión en 3 días'));
assert.ok(dato(xs[0]).classList.contains('tono-tenue'), 'la fila dice por qué, sin tono de urgencia');
assert.equal(dato(xs[1]), undefined);

const globo = p => F.piezasTarea(D.pendientes(dia()).find(x => x.ref === p)).prioridad.ayuda;
assert.match(globo('T2'), /^P1 · .*\nsubió sola: sesión en 3 días \(Riego, 27-dic\)\nen su archivo es P2; la que elijas manda\ncambiarla: ⋯$/);
assert.doesNotMatch(globo('T3'), /subió/);
assert.match(F.filaTarea(D.pendientes(dia()).find(x => x.ref === 'T2')), /sesión en 3 días/, 'también en una fila');

console.log('sube: ok');
process.exit(0);
