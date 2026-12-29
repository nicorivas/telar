// Prueba de los dos filtros de «tareas» que salen del proyecto de cada una: su área y su estado (vistas/dashboard/filtros-tarea.ts;
// vista.ts, `aplicarTareas`), con la vista y la lista de verdad en un DOM (happy-dom). Solo clics, en el menú de cada grupo:
//
// · elegir dos áreas deja las tareas de las dos, sin que el menú se cierre; sumar un estado se cruza con ellas; soltar una deja
//   la otra. Cada opción dice cuántas quedarían, y las elegidas suman lo que se ve;
// · «sin área» y «sin proyecto»: lo que no dice nada se puede pedir. Un negocio no va «en ejecución»;
// · en la revisión rigen también, sobre sus secciones y sobre los huecos, y elegirlos no saca de ella;
// · se cruzan con el responsable; lo elegido se recuerda al recargar, aunque los proyectos lleguen después que las tareas;
// · el producto (si hay productos): el que su proyecto es o usa; uno que usa dos está en los dos, y rige también en la revisión.
// Corre en Node: npm run prueba:filtro-area-estado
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'filtro-area-estado-')), 'filtro.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement', 'Node',
    'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
    'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
const estilo = w.getComputedStyle.bind(w);
globalThis.getComputedStyle = w.getComputedStyle = el => (el.classList?.contains('tareas-dos') ? { gridTemplateColumns: '600px 1px 400px' } : estilo(el));
// lo que se vende (telar productos): el Vigía lo usan Faro y Puerto; el Tablero, solo Puerto
const usa = ruta => ({ ruta, direccion: `proyecto:${ruta}`, nombre: ruta, campo: 'producto' });
const PRODUCTOS = { declaraciones: [], fallas: [], productos: [
    { ruta: 'servicios/vigia', titulo: 'Vigía', apuntan: { proyecto: [usa('obras/faro'), usa('obras/puerto')] }, ideas: [] },
    { ruta: 'servicios/tablero', titulo: 'Tablero', apuntan: { proyecto: [usa('obras/puerto')] }, ideas: [] }] };
globalThis.fetch = async url => {
    const x = /\/productos(\?|$)/.test(String(url)) ? PRODUCTOS : {};
    return { ok: true, status: 200, json: async () => x, text: async () => JSON.stringify(x), headers: new Headers() };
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
const AREA = { tipo: 'lista', nombre: 'área', vacio: 'sin área', valores: [{ valor: 'Norte' }, { valor: 'Sur', nombre: 'Sur y costa' }, { valor: 'Este' }] };
const proy = (ruta, nombre, estado, area, o = {}) => ({ ruta, nombre, arquetipo: 'proyecto', lista: 'encargos', estado, estado_completo: estado, plazo: null,
    valores: { area }, ...o });
const PROYECTOS = { raiz: '/casa', areas: [], fallas: [], campos: { proyecto: { area: AREA } }, programas: [],
    listas: [{ clave: 'encargos', nombre: 'encargos', icono: '', forma: 'proyectos' }, { clave: 'ventas', nombre: 'ventas', icono: '', forma: 'negocios' },
        { clave: 'mejoras', nombre: 'mejoras', icono: '', forma: 'iniciativas' }],
    proyectos: [proy('obras/faro', 'Faro', 'Activo', 'Norte'), proy('obras/puerto', 'Puerto', 'Por partir', 'Sur'), proy('obras/muelle', 'Muelle', 'Pausado', 'Norte'),
        proy('obras/plaza', 'Plaza', 'Activo', ''), proy('obras/dique', 'Dique', 'Activo', 'Este'),
        proy('ventas/vivero', 'Vivero', 'Prospecto', 'Norte', { lista: 'ventas' }),
        proy('mejoras/boletin', 'Boletín', 'idea', 'Sur', { lista: 'mejoras', frontmatter: { estado: 'idea' } })] };
const filas = [
    tarea('T1', { mia: true, impedimento: 'firma', proyecto: 'obras/faro', cuando: en(2) }),
    tarea('T2', { dueno: 'Leo', proyecto: 'obras/faro', cuando: en(-2) }),
    tarea('T3', { dueno: 'Leo', proyecto: 'obras/puerto', cuando: en(-1) }),
    tarea('T4', { dueno: 'Leo', proyecto: 'obras/muelle', cuando: en(3) }),
    tarea('T5', { dueno: 'Leo', proyecto: 'obras/plaza', cuando: en(4) }),            // su proyecto no dice área
    tarea('T6', { mia: true, impedimento: 'pago', proyecto: '', cuando: en(5) }),      // sin proyecto
    tarea('T7', { dueno: 'Leo', proyecto: 'ventas/vivero', cuando: en(6) }),           // de un negocio
    tarea('T8', { dueno: 'Leo', proyecto: 'mejoras/boletin', cuando: en(7) }),         // de una iniciativa: una idea, por partir
    tarea('T9', { hecho: true, proyecto: 'obras/puerto', cierre: { como: 'hecha', razon: 'inferida: ya pasó', fecha: en(-1) } }),
];
const dia = () => ({ ahora: '', fecha: HOY, nombreDia: '', semana: 1, agenda: [], declarados: ['tareas'], fallas: [], numeros: {}, ...D.repartir(filas, HOY) });

let raiz, lista;
/** La página recién abierta, con lo guardado en el navegador. */
async function abrir() {
    document.body.innerHTML = '';
    raiz = document.createElement('div');
    document.body.appendChild(raiz);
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
}
const q = s => raiz.querySelector(s);
const clic = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
const orden = k => clic(q(`.orden [data-id="tareas:${k}"]`));
const visibles = () => [...raiz.querySelectorAll('#tareas-t .tarea')].filter(f => !f.hidden).map(f => JSON.parse(f.dataset.valor)[1]).sort();
const rigen = g => [...raiz.querySelectorAll(`.filtros-grupo[data-grupo="${g}"] .filtros-op.si .filtros-op-nombre`)].map(x => x.textContent);
const cuentas = g => Object.fromEntries([...raiz.querySelectorAll(`.filtros-grupo[data-grupo="${g}"] .filtros-op`)]
    .map(x => [x.querySelector('.filtros-op-nombre').textContent, Number(x.querySelector('.filtros-cuenta').textContent)]));
const enMenu = () => [...document.querySelectorAll('.ventana-menu .item')];
const cerrarMenu = async () => { w.dispatchEvent(new w.Event('blur')); await dormir(20); assert.ok(!document.querySelector('.ventana-menu'), 'el menú se cerró'); };
/** Abre un grupo y elige esas opciones, una tras otra, en el mismo menú. */
async function elegir(grupo, ...nombres) {
    clic(q(`.filtros-grupo.plegado[data-grupo="${grupo}"]`));
    await dormir(20);
    for (const n of nombres) {
        const it = enMenu().find(i => i.querySelector('.item-titulo').textContent.trim() === n);
        assert.ok(it, `«${n}» en el menú de «${grupo}»: ${enMenu().map(i => i.textContent).join(' | ')}`);
        clic(it);
        await dormir(5);
    }
}
const secciones = () => { const s = {}; let k = ''; for (const x of q('#tareas-t').children) {
    if (x.matches('.item.cabecera')) s[k = x.querySelector('.item-titulo').textContent] = [];
    else if (!x.hidden && x.matches('.tarea')) s[k].push(JSON.parse(x.dataset.valor)[1]);
    else if (x.matches('.hito')) s[k].push(x.querySelector('.item-titulo').textContent);
} return s; };
const abrirSec = n => clic([...raiz.querySelectorAll('#tareas-t > .item.cabecera .item-titulo')].find(x => x.textContent === n));

P.recibir(PROYECTOS, {});
localStorage.setItem('telar.dashboard.estado', JSON.stringify({ ver: 'todas', tver: 1 }));
await abrir();

// ── 1. los dos grupos, con los nombres de su página y sus cuentas ──
assert.deepEqual(visibles(), ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'], 'sin elegir, todas');
assert.deepEqual(cuentas('area'), { Norte: 4, 'Sur y costa': 2, Este: 0, 'sin área': 2 }, 'en el orden de su vocabulario; Este tiene solo un hueco');
assert.deepEqual(cuentas('estado'), { 'en ejecución': 3, 'por partir': 2, pausado: 1, negocio: 1, 'sin proyecto': 1 }, 'un negocio no va en ejecución; una idea, por partir');

// ── 2. dos áreas: las de las dos, sin volver a abrir el menú ──
await elegir('area', 'Norte', 'Sur y costa');
assert.deepEqual(visibles(), ['T1', 'T2', 'T3', 'T4', 'T7', 'T8']);
assert.deepEqual(rigen('area'), ['Norte', 'Sur y costa']);
assert.equal(enMenu().filter(i => i.querySelector('.item-meta')).length, 2, 'el menú sigue abierto, con las dos marcadas');
await cerrarMenu();
assert.equal(cuentas('area')['sin área'], 2, 'la que no se eligió dice cuántas sumaría');
assert.equal(q('#tareas-t-cuenta').textContent, '6 de 8');

// ── 3. un estado se cruza con las áreas; dos, cualquiera de los dos ──
await elegir('estado', 'por partir');
assert.deepEqual(visibles(), ['T3', 'T8'], 'de esas áreas, y por partir');
assert.deepEqual(cuentas('area'), { Norte: 0, 'Sur y costa': 2, Este: 0, 'sin área': 0 }, 'las cuentas del área, con el estado puesto');
await elegir('estado', 'pausado');
await cerrarMenu();
assert.deepEqual(visibles(), ['T3', 'T4', 'T8']);

// ── 4. soltar una opción deja las otras ──
await elegir('area', 'Sur y costa');
await cerrarMenu();
assert.deepEqual([rigen('area'), rigen('estado')], [['Norte'], ['por partir', 'pausado']]);
assert.deepEqual(visibles(), ['T4']);
await elegir('estado', 'por partir', 'pausado');
await cerrarMenu();
assert.deepEqual(visibles(), ['T1', 'T2', 'T4', 'T7'], 'sin ningún estado elegido, el grupo no filtra');

// ── 5. «sin área»: las de un proyecto que no la dice y las sin proyecto; «sin proyecto», solo estas ──
await elegir('area', 'Norte', 'sin área');
await cerrarMenu();
assert.deepEqual(visibles(), ['T5', 'T6']);
await elegir('estado', 'sin proyecto');
await cerrarMenu();
assert.deepEqual(visibles(), ['T6']);
await elegir('estado', 'sin proyecto'); await cerrarMenu();
await elegir('area', 'sin área', 'Norte'); await cerrarMenu();

// ── 6. se cruza con el responsable ──
await elegir('resp', 'Leo'); await cerrarMenu();
assert.deepEqual(visibles(), ['T2', 'T4', 'T7']);
await elegir('resp', 'Leo'); await cerrarMenu();

// ── 7. en la revisión rigen los dos, en sus secciones y en los huecos, y elegirlos no saca de ella ──
orden('revision');
abrirSec('Faro');
assert.deepEqual(secciones(), { 'me esperan': ['T1'], Faro: ['T2'] }, 'con Norte puesto: ni T3 ni T9 (Sur), ni el hueco del Dique (Este)');
assert.deepEqual(cuentas('area'), { Norte: 2, 'Sur y costa': 2, Este: 0, 'sin área': 1 }, 'las cuentas son las de la revisión: lo que está en orden no suma');
await elegir('area', 'Norte', 'Sur y costa', 'Este'); await cerrarMenu();
assert.equal(q('#revisar').dataset.orden, 'revision');
abrirSec('Puerto'); abrirSec('huecos');
assert.deepEqual(secciones(), { 'cierres por confirmar': ['T9'], Puerto: ['T3'], huecos: ['Dique'] });
await elegir('area', 'Sur y costa'); await cerrarMenu();
assert.deepEqual(secciones(), { huecos: ['Dique'] }, 'solo el hueco');
assert.ok(q('#tareas-t-vacio').hidden, 'y no dice que no haya nada');
await elegir('estado', 'por partir'); await cerrarMenu();
assert.deepEqual(secciones(), {}, 'el Dique está en ejecución');
assert.match(q('#tareas-t-vacio').textContent, /nada por revisar con esos filtros/);
await elegir('estado', 'por partir', 'en ejecución'); await cerrarMenu();
assert.deepEqual(secciones(), { huecos: ['Dique'] });

// ── 8. al recargar se recuerda, aunque los proyectos lleguen después que las tareas ──
orden('revision'); orden('proy');
await elegir('area', 'Este', 'Sur y costa', 'Norte'); await cerrarMenu();
assert.deepEqual(visibles(), ['T1', 'T2']);
P.recibir({ ...PROYECTOS, proyectos: [], campos: {} }, {});
await abrir();
assert.equal(visibles().length, 8, 'todavía sin proyectos, no hay de qué filtrar');
P.recibir(PROYECTOS, {});
lista.pintar(); await dormir();
assert.deepEqual([rigen('area'), rigen('estado')], [['Norte', 'Sur y costa'], ['en ejecución']]);
assert.deepEqual(visibles(), ['T1', 'T2']);

// ── 9. el producto: el que su proyecto es o usa (uno que usa dos, en los dos); se cruza con los demás, y rige en la revisión ──
await elegir('area', 'Norte', 'Sur y costa'); await cerrarMenu();
await elegir('estado', 'en ejecución'); await cerrarMenu();
const hasta = async (f, que) => { for (let i = 0; i < 200 && !f(); i++) await dormir(10); assert.ok(f(), `no llegó: ${que}`); };
await hasta(() => q('.filtros-grupo[data-grupo="producto"]'), 'el grupo del producto, al leerse los productos');
assert.deepEqual(cuentas('producto'), { 'Vigía': 3, Tablero: 1, 'sin producto': 5 }, 'en el orden de telar productos; Puerto usa los dos');
await elegir('producto', 'Tablero'); await cerrarMenu();
assert.deepEqual(visibles(), ['T3']);
await elegir('producto', 'Vigía'); await cerrarMenu();
assert.deepEqual(visibles(), ['T1', 'T2', 'T3'], 'cualquiera de los elegidos');
await elegir('area', 'Norte'); await cerrarMenu();
assert.deepEqual(visibles(), ['T1', 'T2'], 'cruzado con el área');
await elegir('area', 'Norte'); await cerrarMenu();
await elegir('producto', 'Vigía', 'Tablero', 'sin producto'); await cerrarMenu();
assert.deepEqual(visibles(), ['T4', 'T5', 'T6', 'T7', 'T8'], '«sin producto»: las demás, también sin proyecto');
orden('revision');
assert.equal(q('#revisar').dataset.orden, 'revision');
assert.deepEqual(rigen('producto'), ['sin producto'], 'en la revisión, sigue puesto');
await elegir('producto', 'sin producto', 'Tablero'); await cerrarMenu();
assert.equal(q('#revisar').dataset.orden, 'revision', 'elegirlo no saca de la revisión');
// Puerto quedó abierta desde el paso 7 (se recuerda)
assert.deepEqual(secciones(), { 'cierres por confirmar': ['T9'], Puerto: ['T3'] }, 'solo lo de Puerto, que usa el Tablero');
console.log('filtro-area-estado: ok');
process.exit(0);
