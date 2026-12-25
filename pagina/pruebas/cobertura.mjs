// Prueba de la cobertura de cada proyecto en «tareas» por proyecto (vistas/dashboard/cobertura.ts, lista-tareas.ts, vista.ts,
// `ponerTareas`), con la vista y la lista de verdad en un DOM (happy-dom):
//
// · activo es el que su repositorio da en ejecución o en cierre (estado propio, plazo, fila Estado); el que no dice nada, no;
// · la próxima acción es la primera con fecha de hoy en adelante, de quien sea; una próxima sin plazo cuenta desde que se muestra;
// · un activo sin ninguna es un hueco: su sección sale aunque no tenga tareas, y dice «hueco»; con las que tiene vencidas o sin
//   fecha, también;
// · cada hito va bajo su cabecera con la tarea que lo prepara (la que dice telar o la que lo dice en su fila) o «sin preparar»;
//   plegada la sección, la cabecera dice cuántos;
// · con otro filtro los huecos no salen; con el responsable, el mundo o su nombre buscado, sí; con los demás órdenes, nada.
// Corre en Node: npm run prueba:cobertura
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'cobertura-')), 'cobertura.cjs');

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
const tarea = (id, proyecto, dias, o = {}) => ({ texto: `la tarea ${id}`, id, ref: id, proveedor: 'tareas', direccion: `tarea:${id}`, ficha: true, hecho: false,
    en_curso: false, mia: true, origen: '', url: '', hilo: '', ruta: '', proyecto, cuando: dias === null ? null : en(dias), ...o });
const proy = (ruta, nombre, o = {}) => ({ ruta, nombre, arquetipo: 'proyecto', estado: 'Activo', estado_completo: 'Activo', plazo: null, ...o });
const hito = (id, dias, o = {}) => ({ id, inicio: en(dias), hora: '', titulo: `hito ${id}`, clase: 'sesion', fuente: 'obras/faro/README.md:9', enlace: '', tarea: '', ...o });

// ── 1. cuál está activo ──
{
    const plazo = o => ({ inicio: en(-9), fin: en(9), estado: 'en-curso', etapa: '', avance: null, aviso: '', fuente: 'pmo:1', enlace: '', ...o });
    const propio = clase => ({ valor: clase, nombre: clase, clase, desde: '', por: '', calza: true, fuente: '', dice: '' });
    for (const [que, p, vale] of [
        ['lo dice su documento', proy('a', 'A'), true], ['en cierre', proy('a', 'A', { estado: 'En cierre' }), true],
        ['no dice nada', proy('a', 'A', { estado: '', estado_completo: '' }), false], ['nada que se entienda', proy('a', 'A', { estado: 'ojalá' }), false],
        ['pausado', proy('a', 'A', { estado: 'Pausado' }), false], ['por su plazo', proy('a', 'A', { estado: '', plazo: plazo() }), true],
        ['todavía no parte', proy('a', 'A', { plazo: plazo({ inicio: en(3) }) }), false], ['terminó su plazo', proy('a', 'A', { plazo: plazo({ estado: 'hecho' }) }), false],
        ['a mano, en curso', proy('a', 'A', { estado_propio: propio('curso') }), true], ['a mano, terminado', proy('a', 'A', { estado_propio: propio('terminada'), plazo: plazo() }), false],
    ]) assert.equal(C.activo(p, HOY), vale, que);
}

// ── 2. la próxima acción, los hitos y el hueco ──
{
    const filas = [tarea('T1', 'f', -3), tarea('T2', 'f', 5, { dueno: 'Ana' }), tarea('T3', 'f', 9), tarea('T4', 'g', null), tarea('T5', 'h', null, { aparece: en(4) }), tarea('T6', 'i', 0),
        tarea('T7', 'f', null, { aparece: en(6), prepara: ['h2'], clase_tarea: 'cadencia' })];
    const d = { fecha: HOY, ...D.repartir(filas, HOY) };
    const cs = C.coberturas([proy('f', 'F', { vienen: [hito('h0', -1), hito('h1', 1, { tarea: 'tarea:far-1' }), hito('h2', 2), hito('h3', 3)] }), proy('g', 'G'), proy('h', 'H'), proy('i', 'I'),
        proy('j', 'J', { estado: 'Pausado' })], [...D.pendientes(d), ...D.proximas(d)], HOY, p => p.fila.proyecto);
    const r = Object.fromEntries(cs.map(c => [c.nombre, c]));
    assert.deepEqual(Object.keys(r), ['F', 'G', 'H', 'I'], 'uno pausado y sin nada que decir no está');
    assert.deepEqual([r.F, r.G, r.H, r.I].map(c => c.proxima?.cuando), [en(5), undefined, en(4), en(0)], 'la primera desde hoy; vencida o sin fecha, no');
    assert.deepEqual(cs.map(C.esHueco), [false, true, false, false]);
    assert.deepEqual(r.F.hitos.map(h => [h.id, h.tarea]), [['h1', 'tarea:far-1'], ['h2', 'tarea:T7'], ['h3', '']], 'la prepara la que dice telar, o la que lo dice en su fila');
    assert.deepEqual(C.enCabecera(r.F).map(x => x.texto.replace(/\d+-[a-z]+$/, 'X')), ['próxima X', '· 3 hitos,', '1 sin preparar']);
    assert.match(C.enCabecera(r.F)[0].ayuda, /T2 · la tarea T2 → Ana/);
    assert.deepEqual(C.enCabecera(r.G).map(x => [x.texto, x.tono]), [['hueco', 'atencion']]);
}

// ── la página ──
let filas = [tarea('T1', 'obras/faro', 5), tarea('T2', 'obras/faro', -3), tarea('T3', 'obras/molino', null, { mia: false, dueno: 'Ana' }), tarea('T4', '', 2)];
P.recibir({ raiz: '/casa', areas: [], fallas: [], listas: [], campos: {}, programas: [], proyectos: [
    proy('obras/faro', 'Faro', { vienen: [hito('h1', 1, { tarea: 'tarea:far-1' }), hito('h2', 3)] }), proy('obras/molino', 'Molino'), proy('obras/puerto', 'Puerto'),
    proy('obras/dique', 'Dique', { estado: 'Pausado' })] }, {});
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
/** lo que hay bajo una cabecera hasta la siguiente */
const bajo = n => { const r = []; for (let x = cab(n).nextElementSibling; x && !x.matches('.cabecera, .sep'); x = x.nextElementSibling) if (!x.hidden && x.matches('.hito, .tarea')) r.push(x.matches('.hito') ? `hito ${x.querySelector('.item-meta').textContent}` : JSON.parse(x.dataset.valor)[1]); return r; };
const buscar = t => { const i = q('#buscar-t'); i.value = t; i.dispatchEvent(new w.Event('input', { bubbles: true })); };
const filtro = id => clic(q(`.filtros-op[data-id="${id}"]`));

// ── 3. con los demás órdenes, nada ──
assert.equal(raiz.querySelectorAll('#tareas-t .hito').length, 0);
orden('proy');

// ── 4. las secciones ──
assert.deepEqual(nombres(), ['Faro', 'sin proyecto', 'Molino', 'Puerto'], 'los huecos vacíos al final, por nombre; uno pausado, no');
assert.equal(dice('Faro'), '2 1 vencida próxima X · 2 hitos, 1 sin preparar');
assert.deepEqual(bajo('Faro'), ['hito far-1', 'hito sin preparar', 'T2', 'T1'], 'los hitos arriba de sus tareas');
assert.equal(dice('Puerto'), 'hueco');
assert.deepEqual(bajo('Puerto'), [], 'vacía');
assert.equal(dice('Molino'), 'hueco', 'tiene una, de otra persona y sin fecha: en «mías» no se ve, y es un hueco igual');
clic(cab('Faro'));
assert.equal(dice('Faro'), '2 1 vencida próxima X · 2 hitos, 1 sin preparar', 'plegada, lo mismo');
assert.deepEqual(bajo('Faro'), []);
clic(cab('Faro'));
lista.pintar();
assert.equal(raiz.querySelectorAll('#tareas-t > .hito').length, 2, 'repintar no los repite');

// ── 5. los filtros ──
filtro('modo:vencidas');
assert.deepEqual(nombres(), ['Faro'], 'con otro filtro, los huecos no');
filtro('modo:todas');
buscar('puer');
assert.deepEqual(nombres(), ['Puerto'], 'por su nombre');
buscar('');
// una tarea nueva con fecha: deja de ser un hueco
filas = [...filas, tarea('T9', 'obras/puerto', 4)];
lista.pintar();
assert.equal(dice('Puerto'), '1 próxima X');
orden('dias');
assert.deepEqual([nombres(), raiz.querySelectorAll('#tareas-t > .hito').length], [[], 0], 'con otro orden se van');

console.log('cobertura: ok');
process.exit(0);
