// Prueba de «tareas» ordenada por proyecto, en secciones que se pliegan (vistas/dashboard/vista.ts, `ponerTareas`,
// `tocarSeccion`; lista-tareas.ts; componentes/seccion.ts, `Plegado`), con la vista y la lista de verdad en un DOM (happy-dom):
//
// · con ese orden, una sección por proyecto (dos del mismo cliente son dos), por nombre y las sin proyecto al final, cada una
//   con cuántas tiene y cuántas vencidas, y adentro el orden de siempre; con los demás órdenes, ninguna;
// · un clic en la cabecera la pliega y otro la abre; el ◎ deja abierta solo esa, y otro clic las abre todas;
// · lo plegado se recuerda al recargar y cuando llegan datos: una tarea nueva cambia el número y no la abre, y con una sola
//   abierta un proyecto nuevo llega plegado;
// · ↑ ↓ (eventos despachados) saltan lo plegado y el detalle los sigue; si la elegida queda en una plegada, pasa a la que se
//   ve más cerca; con todas plegadas, h no marca nada;
// · el buscador y los filtros esconden las secciones vacías y los números dicen lo que se ve; buscar abre las que calzan sin
//   tocar lo recordado, y lo que se pliega buscando dura lo que la búsqueda;
// · la fiesta de una hecha queda bajo su cabecera.
// Corre en Node: npm run prueba:secciones-tareas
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'secciones-tareas-')), 'secciones.cjs');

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
let colgado = false;  // telar todavía no contesta
globalThis.fetch = async (url, init = {}) => {
    if (colgado) await new Promise(() => {});
    if (init.method && init.method !== 'GET') pedidos.push(String(url));
    return { ok: true, status: 200, json: async () => ({}), text: async () => '{}', headers: new Headers() };
};

await build({
    stdin: { contents: `export { montarDia } from './vistas/dashboard/vista'; export { PantallaListaTareas } from './vistas/dashboard/lista-tareas';
        export * as D from './vistas/dashboard/dia'; export * as O from './vistas/dashboard/optimista';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { montarDia, PantallaListaTareas, D, O } = require(outfile);
const dormir = (ms = 10) => new Promise(r => setTimeout(r, ms));

// ── los datos: dos proyectos del mismo cliente, uno que no está entre los de la casa, y dos tareas sin proyecto ──
const PROYECTOS = [{ ruta: 'obras/faro', nombre: 'Faro', arquetipo: 'proyecto' },
    { ruta: 'obras/acme-web', nombre: 'Acme · Web', arquetipo: 'proyecto', cliente: 'Acme' },
    { ruta: 'obras/acme-app', nombre: 'Acme · App', arquetipo: 'proyecto', cliente: 'Acme' }, { ruta: 'obras/molino', nombre: 'Molino', arquetipo: 'proyecto' }];
const tarea = (id, proyecto, dias, o = {}) => ({ texto: `la tarea ${id}`, id, ref: id, proveedor: 'tareas', direccion: `tarea:${id}`, ficha: true, hecho: false,
    en_curso: false, mia: true, origen: '', url: '', hilo: '', ruta: '', proyecto,
    cuando: dias === null ? null : new Date(Date.now() + dias * 86400000).toISOString().slice(0, 10), ...o });
let filas = [tarea('T1', 'obras/faro', 9), tarea('T2', 'obras/faro', -3), tarea('T3', 'obras/acme-web', 4), tarea('T4', 'obras/acme-app', -2),
    tarea('T5', '', -1), tarea('T6', '', null), tarea('T7', 'otra/caleta/', 5), tarea('T8', 'obras/faro', -8)];
const dia = () => ({ ahora: '', fecha: '', nombreDia: '', semana: 1, agenda: [], declarados: ['tareas'], fallas: [], numeros: {}, pendientes: filas });

let raiz, vista, lista, tablero;
/** La página recién abierta: otra vista y otra lista, con lo que el navegador recuerda. */
async function abrir() {
    raiz?.remove();
    raiz = document.createElement('div');
    document.body.appendChild(raiz);
    let mia;
    const suVista = vista = montarDia(raiz, m => mia?.acciones[m.accion]?.(m.valor ?? '', m));
    tablero = {
        pantalla: 'revisar', teclas: new Map(), panel: { visible: true }, ir() {}, montar() {}, accion: async () => {},
        pintar: h => suVista.pintar(h.join('')), parcial: (id, h) => suVista.parcial(id, h),
        dia: () => O.conLoPendiente(D.conLoSalido(dia())), diaLeido: async () => dia(), actualizar: async () => {},
        tareas: { decididas: new Set(), olvidarFicha() {} }, contestar: async () => true,
        proyectos: { deFila: f => PROYECTOS.find(p => p.ruta === f.proyecto), asegurar: async () => {} },
    };
    lista = mia = new PantallaListaTareas(tablero);
    lista.pintar();
    await dormir();
}
const q = s => raiz.querySelector(s);
const clic = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const tecla = key => raiz.isConnected && w.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const idDe = f => JSON.parse(f.dataset.valor)[1];
const cabeceras = () => [...raiz.querySelectorAll('#tareas-t > .item.cabecera')];
const cab = nombre => cabeceras().find(c => c.querySelector('.item-titulo').textContent === nombre);
const nombres = () => cabeceras().map(c => c.querySelector('.item-titulo').textContent);
const numeros = nombre => [...cab(nombre).querySelectorAll('.item-sufijo')].map(x => x.textContent);
const solo = nombre => cab(nombre).querySelector('[data-accion="tareas-solo"]');
/** Lo que se ve, de arriba abajo: cada sección con sus tareas. */
const seVe = () => {
    const s = {};
    let en = '';
    for (const x of q('#tareas-t').children) {
        if (x.matches('.item.cabecera')) s[en = x.querySelector('.item-titulo').textContent] = [];
        else if (x.matches('.tarea') && !x.hidden) (s[en] ??= []).push(idDe(x));
    }
    return s;
};
const elegida = () => { const f = q('#tareas-t .tarea.activa:not([hidden])'); return f ? idDe(f) : ''; };
const enElLado = () => q('#tarea-lado .pantalla-nombre')?.textContent ?? '';
const orden = k => clic(q(`.orden [data-id="tareas:${k}"]`));
const columna = k => clic(q(`.encabezado [data-orden-tareas="${k}"]`));
const buscar = t => { const i = q('#buscar-t'); i.value = t; i.dispatchEvent(new w.Event('input', { bubbles: true })); };
const TODO = { 'Acme · App': ['T4'], 'Acme · Web': ['T3'], caleta: ['T7'], Faro: ['T8', 'T2', 'T1'], 'sin proyecto': ['T5', 'T6'] };

// ── 1. las secciones, solo con el orden por proyecto ──
await abrir();
assert.deepEqual(nombres(), [], 'por importancia, sin secciones');
assert.deepEqual(seVe(), { '': ['T8', 'T2', 'T4', 'T5', 'T3', 'T7', 'T1', 'T6'] }, 'como siempre');
orden('proy');
assert.deepEqual(seVe(), TODO, 'una por proyecto, por nombre; las sin proyecto al final; adentro, lo vencido arriba');
assert.deepEqual(Object.keys(seVe()), Object.keys(TODO));
assert.deepEqual([numeros('Faro'), numeros('caleta'), numeros('sin proyecto')], [['3', '2 vencidas'], ['1'], ['2', '1 vencida']], 'cuántas, y cuántas vencidas si hay');
// el nombre de una columna ordena adentro de cada sección, y otro clic vuelve a la importancia; el agrupamiento, igual
columna('alfa');
assert.deepEqual(seVe().Faro, ['T1', 'T2', 'T8'], 'por nombre, dentro de su sección');
assert.ok(q('.encabezado [data-orden-tareas="alfa"]').classList.contains('si'), 'marcada');
columna('alfa');
assert.deepEqual(seVe(), TODO);
orden('proy');
assert.deepEqual(nombres(), [], 'otro clic en el agrupamiento lo suelta');
for (const k of ['dias', 'pri', 'est', 'resp', 'ref', 'alfa', 'tipo', 'proy', 'ordtam', 'desde']) { columna(k); assert.deepEqual(nombres(), [], `«${k}» ordena sin secciones`); assert.equal(seVe()[''].length, 8); }
columna('dias');
assert.deepEqual(seVe()[''], ['T8', 'T2', 'T4', 'T5', 'T3', 'T7', 'T1', 'T6'], 'por fecha, lo sin fecha al final');
columna('dias');
orden('proy');

// ── 2. plegar y desplegar; la elegida no queda escondida ──
clic(q('#tareas-t .tarea[data-valor*="T2"] .item-enlace'));
assert.equal(elegida(), 'T2');
clic(cab('Faro'));
assert.deepEqual(seVe(), { ...TODO, Faro: [] }, 'plegada: sus tareas no se ven, su cabecera sí');
assert.deepEqual(numeros('Faro'), ['3', '2 vencidas'], 'con sus números');
assert.equal(elegida(), 'T5', 'la elegida pasa a la primera que se ve más abajo');
await dormir(200);
assert.equal(enElLado(), 'T5', 'y el detalle con ella');
clic(cab('Faro'));
assert.deepEqual(seVe(), TODO, 'otro clic la abre');
assert.equal(elegida(), 'T5', 'sin cambiar la elegida');
clic(cab('sin proyecto'));
assert.equal(elegida(), 'T1', 'plegada la última sección: la última que se ve más arriba');

// ── 3. ↑ ↓ saltan lo plegado (las sin proyecto ya lo están), y el detalle los sigue ──
clic(cab('caleta'));
clic(q('#tareas-t .tarea[data-valor*="T4"]'));
const paso = k => { tecla(k); return elegida(); };
assert.deepEqual(['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown'].map(paso), ['T3', 'T8', 'T2', 'T1', 'T1'], '↓ salta caleta y no entra a «sin proyecto»');
assert.deepEqual(['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp'].map(paso), ['T2', 'T8', 'T3', 'T4', 'T4']);
await dormir(200);
assert.equal(enElLado(), 'T4', 'el detalle sigue a la elegida');

// ── 4. se recuerda: al recargar y cuando llegan datos ──
await abrir();
assert.deepEqual(seVe(), { ...TODO, caleta: [], 'sin proyecto': [] }, 'recargada: las mismas plegadas');
filas = [...filas, tarea('T9', 'otra/caleta', -1)];
lista.pintar();
assert.deepEqual(seVe().caleta, [], 'una tarea nueva no abre la sección');
assert.deepEqual(numeros('caleta'), ['2', '1 vencida'], 'cambia su número');
filas = filas.filter(f => f.id !== 'T9');

// ── 5. solo esta, y abrir todas ──
lista.pintar();
clic(solo('Faro'));
assert.deepEqual(seVe(), { 'Acme · App': [], 'Acme · Web': [], caleta: [], Faro: ['T8', 'T2', 'T1'], 'sin proyecto': [] }, 'solo Faro');
assert.equal(elegida(), 'T8', 'elegida, la primera de la que queda');
assert.ok(solo('Faro').classList.contains('tono-acento') && !solo('caleta').classList.contains('tono-acento'), 'su ◎, en el acento');
filas = [...filas, tarea('T10', 'obras/molino', 1)];
await abrir();
assert.deepEqual(seVe(), { 'Acme · App': [], 'Acme · Web': [], caleta: [], Faro: ['T8', 'T2', 'T1'], Molino: [], 'sin proyecto': [] }, 'se recuerda, y un proyecto nuevo llega plegado');
filas = filas.filter(f => f.id !== 'T10');
lista.pintar();
clic(solo('caleta'));
assert.deepEqual(seVe().caleta, ['T7'], 'de un foco a otro, de un clic');
assert.deepEqual(seVe().Faro, []);
clic(cab('Faro'));
assert.ok(seVe().Faro.length === 3 && seVe().caleta.length === 1 && !seVe()['Acme · App'].length, 'se puede abrir otra más');
clic(solo('Faro')); clic(solo('Faro'));
assert.deepEqual(seVe(), TODO, 'el ◎ de la única abierta las abre todas');
await abrir();
assert.deepEqual(seVe(), TODO, 'y así queda');
// abiertas todas de a una, después de un foco: ya no queda foco, y un proyecto nuevo llega abierto
clic(solo('Faro'));
for (const n of ['Acme · App', 'Acme · Web', 'caleta', 'sin proyecto']) clic(cab(n));
filas = [...filas, tarea('T10', 'obras/molino', 1)];
lista.pintar();
assert.deepEqual(seVe().Molino, ['T10']);
filas = filas.filter(f => f.id !== 'T10');
lista.pintar();

// ── 6. todas plegadas: nada elegido, y la tecla h no marca una que no se ve ──
for (const n of nombres()) clic(cab(n));
assert.deepEqual(Object.values(seVe()).flat(), []);
assert.ok(q('#tareas-t-vacio').hidden, 'plegadas no es «nada aquí»');
const antes = pedidos.length;
await tablero.teclas.get('h')();
await dormir();
assert.equal(pedidos.length, antes, 'h no manda nada');
assert.equal(D.pendientes(tablero.dia()).length, 8, 'ni saca ninguna');
clic(solo('Faro')); clic(solo('Faro'));

// ── 7. el buscador y los filtros ──
clic(solo('caleta'));
buscar('t2');
assert.deepEqual(seVe(), { Faro: ['T2'] }, 'las vacías se esconden, y la que calza se abre aunque esté plegada');
assert.deepEqual(numeros('Faro'), ['1', '1 vencida'], 'los números, de lo que se ve');
assert.equal(solo('Faro'), null, 'con una sola sección no hay de qué apartarla');
assert.equal(elegida(), 'T2');
buscar('tarea');
assert.deepEqual(seVe(), TODO, 'buscando empiezan todas abiertas');
clic(cab('Faro'));
assert.deepEqual(seVe().Faro, [], 'y se pliegan mientras se busca');
assert.equal(q('#tareas-t-cuenta').textContent, '8 de 8', 'la cuenta del buscador es de lo que calza, plegado o no');
buscar('tarea t');
assert.deepEqual(seVe().Faro, [], 'sigue plegada mientras se escribe');
buscar('');
assert.deepEqual(Object.entries(seVe()).filter(([, v]) => v.length).map(([k]) => k), ['caleta'], 'al borrar, como las dejó la persona');
buscar('tarea');
assert.deepEqual(seVe(), TODO, 'y la próxima búsqueda empieza de nuevo');
buscar('nada de esto');
assert.deepEqual(nombres(), []);
assert.equal(q('#tareas-t-vacio').textContent, 'sin resultados');
buscar('');
clic(q('.filtros-op[data-id="ver:vencidas"]'));
assert.deepEqual(seVe(), { 'Acme · App': [], Faro: [], 'sin proyecto': [] }, 'un filtro esconde las vacías y no abre las plegadas');
assert.deepEqual(numeros('sin proyecto'), ['1', '1 vencida']);
clic(q('.filtros-op[data-id="ver:mias"]'));
clic(solo('caleta')); // la única abierta: todas

// ── 8. la fiesta de una hecha queda en su sección ──
colgado = true;
clic(q('#tareas-t .tarea[data-valor*="T8"]'));
await tablero.teclas.get('h')();
const fiesta = q('#tareas-t .fiesta-fila');
assert.ok(fiesta, 'hace su fiesta');
assert.equal(fiesta.previousElementSibling, cab('Faro'), 'bajo la cabecera de su proyecto, donde estaba');
assert.deepEqual(seVe().Faro, ['T2', 'T1']);
assert.deepEqual(numeros('Faro'), ['2', '1 vencida'], 'y el número baja al tiro');
assert.equal(elegida(), 'T2');

console.log('secciones-tareas: ok');
await w.happyDOM.close();
process.exit(0);
