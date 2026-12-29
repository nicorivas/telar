// Prueba de que lo urgente de la persona no se pierde de vista (vistas/dashboard/dia.ts, `esUrgenteMia`), con la vista, la lista y
// Táctica de verdad en un DOM (happy-dom):
//
// · sus tareas de prioridad 0 o 1 y las que esperan una decisión suya van antes que todo lo demás, venzan cuando venzan: en
//   `pendientes`, en la revisión, en importancia, en el detalle de un proyecto y en Hacer de Táctica, donde el tope no las corta;
// · «mis urgentes» las muestra a todas, también las pospuestas, sin mirar los filtros guardados, que vuelven al soltarlo;
// · si el repositorio de unas tareas quedó atrás, lo dicen la lista y Táctica, con su botón.
// Corre en Node: npm run prueba:urgentes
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'urgentes-')), 'urgentes.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement', 'Node',
    'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
    'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
const estilo = w.getComputedStyle.bind(w);
globalThis.getComputedStyle = w.getComputedStyle = el => (el.classList?.contains('tareas-dos') ? { gridTemplateColumns: '600px 1px 400px' } : estilo(el));
let alDia = { cada: 300, fallas: {}, sincronizar: { tecla: 'n', nombre: 'sincronizar' }, repos: [] };
const pedidos = [];
globalThis.fetch = async (url, init = {}) => {
    if (init.method === 'POST') pedidos.push([String(url).replace(/^.*?(?=\/repos)/, ''), JSON.parse(init.body ?? '{}')]);
    const datos = /repos\/al-dia/.test(String(url)) ? alDia : /repos\/traer/.test(String(url)) ? { ok: true, estado: 'traido', detalle: 'traje 504' } : {};
    return { ok: true, status: 200, json: async () => datos, text: async () => JSON.stringify(datos), headers: new Headers() };
};

await build({
    stdin: { contents: `export { montarDia } from './vistas/dashboard/vista'; export { PantallaListaTareas } from './vistas/dashboard/lista-tareas';
        export * as D from './vistas/dashboard/dia'; export * as O from './vistas/dashboard/optimista'; export * as T from './vistas/dashboard/tactica'; export { tactica } from './componentes/tactica';
        export * as R from './web/repos-al-dia'; export { avisoCopiaVieja } from './vistas/dashboard/copia-vieja'; export { htmlDetalleProyecto } from './vistas/dashboard/proyectos';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { montarDia, PantallaListaTareas, D, O, T, tactica, R, avisoCopiaVieja, htmlDetalleProyecto } = require(outfile);
const dormir = (ms = 10) => new Promise(r => setTimeout(r, ms));

const en = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const tarea = (id, o = {}) => ({ texto: `la tarea ${id}`, id, ref: id, proveedor: 'tareas', direccion: `tarea:${id}`, ficha: true, hecho: false, en_curso: false,
    mia: true, origen: '', url: '', hilo: '', ruta: '', proyecto: 'obras/faro', prioridad: 2, tamano: 'rapida', cuando: null, ...o });
const casilla = (n, o = {}) => ({ texto: `la casilla ${n}`, id: '', ref: `obras/README.md:${n}`, proveedor: '', direccion: '', ficha: false, hecho: false, en_curso: false, dueno: 'yo',
    mia: false, origen: '', url: '', hilo: '', ruta: 'obras/README.md', proyecto: 'obras/faro', cuando: en(-n), ...o });
const filas = [
    casilla(1), casilla(2), casilla(3), casilla(4),
    tarea('T1', { cuando: en(-9), impedimento: 'pago' }),                                        // vencida, pero no urgente
    tarea('T2', { mia: false, dueno: 'Leo', prioridad: 0, cuando: en(-1) }),                      // urgente de otro
    tarea('T3', { mia: false, quien_la_tiene: 'agente', avance: 'preparado: el índice' }),        // lo que dejó un agente
    tarea('T4', { prioridad: 1, mundo: 'trabajo' }),                                              // urgente mía, sin fecha
    tarea('T5', { decision: 'pregunta:casa/x', prioridad: 3, cuando: en(40) }),                   // espera mi decisión
    tarea('T6', { prioridad: 0, cuando: en(20), proyecto: 'obras/puerto' }),
    tarea('T7', { prioridad: 1, mia: false, sera_mia: true, aparece: en(1), cuando: en(9) }),     // urgente mía, pospuesta
    tarea('T8', { mia: false, sera_mia: true, aparece: en(3) }),
];
const dia = () => ({ ahora: '', fecha: en(0), nombreDia: '', semana: 1, agenda: [], declarados: ['tareas'], fallas: [], numeros: {}, ...D.repartir(filas, en(0)) });

// ── 1. el orden: antes que las casillas, lo vencido y lo que dejó un agente ──
const URGENTES = ['T6', 'T4', 'T5'], MIAS = ['T6', 'T7', 'T4', 'T5'];  // las que tocan, y con la pospuesta
assert.deepEqual(D.pendientes(dia()).slice(0, 4).map(p => p.ref), [...URGENTES, 'T3']);
assert.deepEqual(D.ordenDeFabrica(D.pendientes(dia())).slice(0, 4).map(p => p.ref), [...URGENTES, 'T1'], 'después, lo vencido');

// ── 2. la lista ──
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
const q = s => raiz.querySelector(s);
const clic = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const seVe = () => [...raiz.querySelectorAll('#tareas-t .tarea')].filter(f => !f.hidden).map(f => { const [, id, ref] = JSON.parse(f.dataset.valor); return id || ref; });
const op = id => q(`.filtros-op[data-id="${id}"]`);
const cuenta = id => Number(op(id).querySelector('.filtros-cuenta').textContent);
const pastillas = () => q('#tareas-puestos').textContent.replace(/\s+/g, ' ').trim();
const guardado = () => JSON.parse(localStorage.getItem('telar.dashboard.estado') ?? '{}');
assert.deepEqual([q('#revisar').dataset.orden, seVe()], ['importancia', [...MIAS, 'T1', 'T8']], 'abre en lo mío: las urgentes, la vencida y el resto, con las pospuestas');

// ── 3. «urgentes» ──
assert.deepEqual(['mias', 'urgentes', 'vencidas', 'todas'].map(k => cuenta(`ver:${k}`)), [6, 4, 1, 12], 'con las pospuestas; y «todas», con lo que tienen otros y las casillas');
clic(op('ver:urgentes'));
assert.deepEqual(seVe(), MIAS, 'todas, y la pospuesta en su lugar');
assert.match(pastillas(), /urgentes .*esconden 2 tuyas.*quitar filtros/, 'y dice cuántas deja fuera');
assert.match([...raiz.querySelectorAll('#tareas-t .tarea')].find(f => f.dataset.ref === 'T7').querySelector('.de-desde').textContent, /\d+-[a-z]{3}/);
clic(op('ver:urgentes'));
assert.deepEqual(seVe(), [...MIAS, 'T1', 'T8'], 'otro clic la suelta');
clic(q('.orden [data-id="tareas:revision"]'));
assert.deepEqual(seVe().slice(0, 5), [...MIAS, 'T1'], 'en la revisión, encabezan «me esperan», la pospuesta también');
clic(op('ver:urgentes'));
assert.deepEqual([seVe(), q('#revisar').dataset.orden], [MIAS, 'importancia'], 'elegir qué ver es pedir la lista');
const buscar = t => { const i = q('#buscar-t'); i.value = t; i.dispatchEvent(new w.Event('input', { bubbles: true })); };
buscar('t7');
assert.deepEqual([seVe(), q('#tareas-t-cuenta').textContent], [['T7'], '1 de 4']);
buscar('');
lista.pintar(); await dormir();
assert.deepEqual(seVe(), MIAS, 'se recuerda');
clic(op('ver:vencidas'));
assert.deepEqual([seVe(), guardado().ver], [['T1'], 'vencidas'], 'solo las mías');
clic(op('ver:mias'));

// ── 3b. los filtros que rigen, en pastillas ──
{
    const quitar = id => clic(q(`#tareas-puestos [data-accion="filtro-quitar"][data-id="${id}"]`));
    assert.ok(q('#tareas-puestos').hidden, 'sin ninguno, nada («mías» es como abre)');
    clic(op('ver:vencidas'));
    buscar('t1');
    assert.match(pastillas(), /^vencidas .*buscar: t1 .*esconden 5 tuyas ?quitar filtros$/, pastillas());
    quitar('buscar:');
    assert.deepEqual([q('#buscar-t').value, seVe()], ['', ['T1']]);
    quitar('ver:vencidas');
    assert.ok(q('#tareas-puestos').hidden && seVe().length > 4, 'la ✕ suelta el suyo');
    clic(op('ver:vencidas'));
    assert.doesNotMatch(pastillas(), /de antes/, 'recién puesto');
    // otra visita: lo guardado sigue rigiendo, y lo dice
    const otra = document.createElement('div');
    document.body.appendChild(otra);
    const v2 = montarDia(otra, () => {});
    const antes = tablero.pintar;
    tablero.pintar = h => v2.pintar(h.join(''));
    lista.pintar(); await dormir();
    const p2 = () => otra.querySelector('#tareas-puestos');
    assert.match(p2().textContent, /^quedaron puestos de antes ?vencidas/);
    clic(p2().querySelector('[data-accion="filtros-quitar"]'));
    assert.ok(p2().hidden, 'todos de una vez');
    assert.equal(guardado().ver, 'mias');
    otra.remove(); tablero.pintar = antes;
    clic(op('ver:mias')); lista.pintar(); await dormir();
}

// ── 4. Táctica: arriba en Hacer, y el tope no las corta ──
{
    const muchas = Array.from({ length: 9 }, (_, i) => tarea(`P${i}`, { impedimento: 'pago', cuando: en(-i - 1) }));
    const d = { ...dia(), ...D.repartir([...muchas, ...Array.from({ length: 8 }, (_, i) => tarea(`U${i}`, { prioridad: 1 }))], en(0)) };
    const { tactica: t } = T.armar({ dia: d, esperas: [], ahora: Date.now(), pestanas: [] });
    assert.deepEqual(t.pedidas.slice(0, 8).map(x => x.id), Array.from({ length: 8 }, (_, i) => `tarea:U${i}`), 'sin impedimento ni fecha, y arriba');
    const caja = document.createElement('div');
    caja.innerHTML = tactica(t);
    assert.equal(caja.querySelectorAll('.tac-hacer [data-valor*="U"].item').length >= 8, true, 'las ocho a la vista, aunque el tope sea seis');
    assert.match(caja.querySelector('.tac-hacer').textContent, /\+9 más/);
    // una decisión que detiene una tarea urgente, la última en su orden, tampoco se corta
    const decide = (n, o = {}) => ({ direccion: `pregunta:casa/${n}`, tipo: 'pregunta', clase: 'decide', titulo: `la decisión ${n}`, resumen: '', enlaces: [], maquina: '', desde: en(-20 + n), campos: { tarea: { direccion: `tarea:D${n}`, titulo: `D${n}` } }, ...o });
    const dd = { ...dia(), ...D.repartir([1, 2, 3, 4, 5].map(n => tarea(`D${n}`, { prioridad: n === 5 ? 1 : 2, decision: `pregunta:casa/${n}` })), en(0)) };
    const { tactica: t2 } = T.armar({ dia: dd, esperas: [1, 2, 3, 4, 5].map(n => decide(n)), ahora: Date.now(), pestanas: [] });
    assert.deepEqual(t2.decidir.map(x => !!x.urgente), [false, false, false, false, true]);
    caja.innerHTML = tactica(t2);
    assert.match(caja.querySelector('.tac-via-decidir').textContent, /la decisión 5/);
    assert.doesNotMatch(caja.querySelector('.tac-via-decidir').textContent, /la decisión 4/);
    assert.match(caja.querySelector('.tac-via-decidir').textContent, /\+1 más/);
}

// ── 5. el resumen de un proyecto: sus tres primeras ──
{
    const p = { ruta: 'obras/faro', nombre: 'Faro', arquetipo: 'proyecto', area: '' };
    const caja = document.createElement('div');
    caja.innerHTML = htmlDetalleProyecto({ p, pendientes: D.pendientes({ ...dia(), pendientes: filas.filter(f => f.proyecto === p.ruta && !f.aparece) }), proximas: [], aviso: '', readme: undefined });
    assert.deepEqual([...caja.querySelectorAll('[data-pane="resumen"] .tarea')].map(f => f.dataset.ref).slice(0, 2), ['T4', 'T5']);
}

// ── 6. esta copia quedó atrás: lo dicen la lista y Táctica ──
{
    assert.equal(q('.copia-vieja'), null, 'al día, nada');
    let avisos = 0;
    R.alCambiar(() => { avisos += 1; });
    alDia = { ...alDia, repos: [{ nombre: 'huerta', ruta: '/casa/huerta', maquina: '', rama: 'main', arriba: 'origin/main', estado: 'atras', atras: 504, sin_subir: 0, faltan: [], propios: [],
        arriba_cuando: new Date().toISOString(), arriba_commit: 'abc', revisado: '', intento: '', falla: '', tareas: true }] };
    await R.leer();
    await dormir();
    assert.ok(avisos >= 1);
    assert.match(q('.tareas-lista .copia-vieja').textContent, /huerta está 504 commits atrás: pueden faltar tareas/, 'la lista se repinta sola');
    assert.match(avisoCopiaVieja(), /data-accion="copia-traer"/);
    clic(q('.copia-vieja [data-accion="copia-traer"]'));
    await dormir(30);
    assert.deepEqual(pedidos.filter(([u]) => /traer/.test(u)).map(([, x]) => x), [{ repo: 'huerta', maquina: '' }]);
}

console.log('urgentes: ok');
process.exit(0);
