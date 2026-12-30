// Prueba de las tareas de un correo abierto (vistas/dashboard/tareas-sueltas.ts, en bloques.ts), con la vista y la
// pantalla de verdad en un DOM (happy-dom) y telar de mentira:
//
// · las pendientes van en la tabla de «tareas», sin encabezado ni tipo, y con la fecha junto al nombre; la que ya no está pendiente lo dice
//   en una línea, a su ficha; un correo sin tareas dice «ninguna»;
// · una celda se cambia ahí: la fila cambia al tiro, telar recibe la acción que le toca y deshacer la devuelve;
// · lo demás del correo no se vuelve a dibujar: se sigue leyendo donde se iba;
// · la que se cierra pasa a decir que ya no está pendiente;
// · la que es de otro mundo que el puesto no se nombra.
// Corre en Node: npm run prueba:tareas-de-correo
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'tareas-de-correo-')), 'p.cjs');
const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement', 'Node',
    'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
    'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.getComputedStyle = w.getComputedStyle.bind(w);
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};

const tarea = (id, o = {}) => ({ texto: `la tarea ${id}`, id, ref: id, proveedor: 'tareas', direccion: `tarea:${id}`, ficha: true, hecho: false, en_curso: false, mia: true,
    origen: '', url: '', hilo: '', ruta: '', proyecto: 'obras/faro', prioridad: 2, tamano: '', cuando: '2026-10-09', ...o });
let deOtro = [];
let filas = [tarea('T1'), tarea('T2', { tamano: 'larga', cuando: null }), tarea('T3'), tarea('T4', { algun_dia: true, mia: false }),
    tarea('T5', { cierre: { fecha: '2026-10-04', razon: 'hecha: inferida: un commit' } })];
const correos = [{ titulo: 'el pedido', id: 'm1', tareas: ['T2', 'T9', 'T1'].map(id => ({ proveedor: 'tareas', id })) }, { titulo: 'el saludo', id: 'm2', tareas: [] },
    { titulo: 'lo de después', id: 'm3', tareas: ['T4', 'T5'].map(id => ({ proveedor: 'tareas', id })) }];
const pedidos = [];
let numero = 1;
globalThis.fetch = async (url, init = {}) => {
    const ruta = decodeURIComponent(new URL(String(url), 'http://localhost').pathname).replace(/^\/api/, '');
    const json = d => ({ ok: true, status: 200, json: async () => structuredClone(d), text: async () => JSON.stringify(d), headers: new Headers({ 'X-Telar-Cambios': `tareas=${numero}:a` }) });
    if (init.method && init.method !== 'GET') { numero++; pedidos.push([ruta, JSON.parse(init.body ?? '{}').params]); return json({ accion: 'x', resultado: { tipo: 'hecho', hecho: 'listo' } }); }
    if (/\/items\//.test(ruta)) return json({ texto: 'hola, te pido dos cosas' });
    if (ruta === '/bloques/correo') return json({ bloques: [{ items: correos }] });
    return json({ objetos: [], acciones: [] });
};
await build({ stdin: { contents: `export { montarDia } from './vistas/dashboard/vista'; export { PantallaBloques } from './vistas/dashboard/bloques'; export { TareasSueltas } from './vistas/dashboard/tareas-sueltas';
    export * as D from './vistas/dashboard/dia'; export * as O from './vistas/dashboard/optimista';`, resolveDir: src, loader: 'ts' },
bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' } });
const { montarDia, PantallaBloques, TareasSueltas, D, O } = require(outfile);
const dormir = (ms = 30) => new Promise(r => setTimeout(r, ms));
const dia = () => ({ ahora: '', fecha: '2026-10-05', nombreDia: '', semana: 1, agenda: [], declarados: ['tareas'], fallas: [], numeros: {}, ...D.repartir(filas, '2026-10-05') });

const raiz = document.createElement('div');
document.body.appendChild(raiz);
let b;
const otras = [];
const vista = montarDia(raiz, m => { if (m.tipo === 'accion') { if (b.acciones[m.accion]) void b.acciones[m.accion](m.valor, m); else otras.push([m.accion, m.valor]); } });
const t = { panel: { visible: true }, pantalla: '', teclas: new Map(), ir(p) { this.pantalla = p; }, pintar: h => vista.pintar(h.join('')), parcial: (id, h) => vista.parcial(id, h), render() { b.pintar(); },
    dia: () => O.conLoPendiente(D.conLoSalido(dia())), esDeOtroMundo: x => deOtro.includes(x.id), config: () => undefined, atajosEnBarra: () => [], paginas: { precargar: async () => undefined },
    tareas: { decididas: new Set(), olvidarFicha() {} }, proyectos: { deFila: () => ({ ruta: 'obras/faro', nombre: 'Faro', arquetipo: 'proyecto' }) } };
t.sueltas = new TareasSueltas(t);
b = new PantallaBloques(t);
b.declarados = [{ clave: 'correo', nombre: 'Correo' }];
await b.abrir('correo');
await b.abrir('correo', 0);
await dormir();

const q = s => raiz.querySelector(s), clic = el => { assert.ok(el, 'hay dónde hacer clic'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
const refs = () => [...raiz.querySelectorAll('#tareas-sueltas .tareas-t > .tarea')].map(f => f.dataset.ref);
const cerradas = () => [...raiz.querySelectorAll('#tareas-sueltas > .fila.clic')].map(f => f.textContent.replace(/\s+/g, ' ').trim());
const fila = id => q(`#tareas-sueltas .tarea[data-ref="${id}"]`);

// 1. las filas
assert.deepEqual(refs(), ['T2', 'T1'], 'las suyas, en su orden, y no las demás');
assert.deepEqual(cerradas(), ['T9 ya no está pendiente']);
assert.equal(q('#tareas-sueltas .tareas-enc'), null, 'sin encabezado');
assert.deepEqual([...fila('T1').querySelectorAll('.tarea-col')].map(c => /de-(\w+)/.exec(c.className)[1]), ['vence', 'unidad', 'dueno', 'tamano', 'desde']);
clic(fila('T1').querySelector('.tarea-nombre > [data-accion]'));
assert.deepEqual(otras.at(-1), ['tarea', JSON.stringify(['tareas', 'T1', 'T1'])]);

// 2. cambiar una celda, y deshacer; el correo no se vuelve a dibujar
const texto = q('.cuerpo');
assert.match(texto.textContent, /te pido dos cosas/);
clic(fila('T2').querySelector('.celda[data-campo="tamano"]')); await dormir();
clic([...document.querySelectorAll('.ventana-menu .item[data-k]')].find(x => /rápida/.test(x.textContent))); await dormir(50);
assert.match(fila('T2').querySelector('.de-tamano').textContent, /rápida/);
assert.deepEqual(pedidos.at(-1), ['/objetos/tarea:T2/acciones/editar', { tamano: 'rapida' }]);
clic(q('#campos-pie [data-accion="campo-deshacer"]')); await dormir(50);
assert.match(fila('T2').querySelector('.de-tamano').textContent, /larga/);
assert.equal(q('.cuerpo'), texto, 'lo que se lee sigue siendo lo mismo');

// 3. la que se cierra
filas = filas.filter(f => f.id !== 'T1');
t.sueltas.repintar({ lista: true });
assert.deepEqual([refs(), cerradas()], [['T2'], ['T9 ya no está pendiente', 'T1 ya no está pendiente']]);

// 4. sin tareas
await b.abrir('correo', 1);
assert.equal(q('#tareas-sueltas').textContent, 'ninguna');

// 5. las que otras listas dejan aparte siguen abiertas: van en su fila, que dice por qué, y no como «ya no está pendiente»
await b.abrir('correo', 2);
assert.deepEqual([refs(), cerradas()], [['T4', 'T5'], []]);
assert.match(fila('T4').querySelector('.tarea-notas').textContent, /algún día/);
assert.match(fila('T5').querySelector('.tarea-notas').textContent, /¿se cerró\?/);

// 6. la de otro mundo no se nombra, ni en el correo ni en la lista de correos, y nadie la da por cerrada
await b.abrir('correo', 0);
assert.match(raiz.textContent, /T9/);
deOtro = ['T9', 'T2'];
b.pintar();
assert.doesNotMatch(raiz.innerHTML, /T9|T2\b/, 'ni su código');
assert.deepEqual(cerradas(), ['T1 ya no está pendiente'], 'la cerrada de este mundo sí lo dice');

console.log('tareas-de-correo: ok');
process.exit(0);
