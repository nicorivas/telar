// Prueba de la tabla de «tareas» (vistas/dashboard/tabla-tareas.ts, celdas-tarea.ts, lista-tareas.ts, vista.ts), con la vista y la lista de
// verdad en un DOM (happy-dom) y telar de mentira:
//
// · el encabezado y cada fila tienen las mismas columnas, en el mismo orden; la del hilo, solo si alguna está en uno;
// · un clic en el tipo deja las de ese tipo, y otro las devuelve;
// · una celda se cambia donde se ve: la fila cambia al tiro, telar recibe la acción que le toca, y deshacer la devuelve como era;
// · si a la regla le falta un dato, lo pide (por qué la tiene que hacer la persona; qué se espera de alguien de afuera), y cancelar no
//   manda nada; si no se puede, dice por qué; si telar dice que no, la fila vuelve y lo dice al pie;
// · la estrella cambia al tiro y no mueve la elegida; el ⋯ suma sacar el primer paso, unirla y ver su unidad;
// · la unidad de una que vive en su carpeta se cambia mudándola: la fila la sigue con su id nuevo, y deshacer la devuelve; las unidades
//   sin carpeta de tareas se ven apagadas y con el porqué; lo que telar rechazaría otra vez no ofrece «reintentar»;
// · con cientos, las primeras llevan su contenido desde el principio y las demás enseguida; las cuentas, los filtros y la búsqueda son los de todas
//   desde el primer momento, ⌘F las completa, y repintada vuelve a la fila que se leía;
// · una vencida ajena a la que se le corre el plazo sigue en su sección de la revisión, y dice por qué.
// Corre en Node: npm run prueba:tabla-tareas
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const require = createRequire(import.meta.url);
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'tabla-tareas-')), 'tabla.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement', 'Node',
    'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
    'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
const estilo = w.getComputedStyle.bind(w);
globalThis.getComputedStyle = w.getComputedStyle = el => (el.classList?.contains('tareas-dos') ? { gridTemplateColumns: '600px 1px 400px' } : estilo(el));

let pedidos = [], falla = '', codigo = 422, exige = null, numero = 1;
/** el id que recibe una tarea al llegar a esa carpeta: la que vuelve recupera el suyo */
const ID_EN = { 'obras/faro': 'far-3f9a', 'obras/molino': 'mol-02c1' };
globalThis.fetch = async (url, init = {}) => {
    const ruta = decodeURIComponent(new URL(String(url), 'http://localhost').pathname);
    const json = (d, status = 200) => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d), headers: new Headers({ 'X-Telar-Cambios': `tareas=${numero}:a` }) });
    const m = /^\/api\/objetos\/tarea:([^/]+)\/acciones\/(\w+)$/.exec(ruta);
    if (m) {
        const { params } = JSON.parse(init.body);
        if (falla) return json({ detail: falla }, codigo);
        if (exige && !params.quien_la_tiene) return json({ detail: 'un texto largo, para un agente', exige }, 422);
        numero++;
        pedidos.push([m[1], m[2], params]);
        if (m[2] === 'mover') return json({ accion: 'mover', resultado: { id: ID_EN[params.a], direccion: `tarea:${ID_EN[params.a]}`, aviso: '' } });
        return json({ accion: m[2], resultado: { tipo: 'hecho', hecho: 'listo' } });
    }
    if (/\/ficha$/.test(ruta)) return json({ titulo: 'x', bloques: [], acciones: [{ nombre: 'responsable…', rol: 'dueno', opciones: ['Ana', 'Leo'] }] });
    return json({});
};

await build({
    stdin: { contents: `export { montarDia } from './vistas/dashboard/vista'; export { PantallaListaTareas } from './vistas/dashboard/lista-tareas';
        export * as D from './vistas/dashboard/dia'; export * as O from './vistas/dashboard/optimista'; export * as PP from './vistas/dashboard/por-partes'; export * as P from './web/proyectos-lista'; export * as M from './modelo';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
    // las ventanas de elegir y de escribir las contesta la prueba
    plugins: [{ name: 'ventanas', setup(b) {
        b.onLoad({ filter: /web\/interfaz\.ts$/ }, a => ({ loader: 'ts', contents: readFileSync(a.path, 'utf8')
            .replace('export function campo(', 'export const campo = (o: any) => (globalThis as any).VENTANAS.campo(o);\nfunction campoDeVerdad(')
            .replace('export function elegir(', 'export const elegir = (x: any, o?: any) => (globalThis as any).VENTANAS.elegir(x, o);\nfunction elegirDeVerdad(') }));
    } }],
});
const { montarDia, PantallaListaTareas, D, O, P, M, PP } = require(outfile);
const dormir = (ms = 15) => new Promise(r => setTimeout(r, ms));

/** lo que se contesta en cada ventana, en orden; sin nada, se cancela. `titulos`: las que se abrieron */
let contesta = [], titulos = [];
globalThis.VENTANAS = { campo: async o => { titulos.push(o.titulo); return contesta.shift(); },
    elegir: async (ops, o) => { titulos.push(o?.titulo); const r = contesta.shift(); return r === undefined ? undefined : ops.findIndex(x => x.label.startsWith(r)); } };

const en = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const tarea = (id, o = {}) => ({ texto: `la tarea ${id}`, id, ref: id, proveedor: 'tareas', direccion: `tarea:${id}`, ficha: true, hecho: false, en_curso: false, mia: true,
    origen: '', url: '', hilo: '', ruta: '', proyecto: 'obras/faro', prioridad: 2, tamano: '', cuando: null, ...o });
const proy = (ruta, nombre, o = {}) => ({ ruta, nombre, arquetipo: 'proyecto', estado: 'Activo', estado_completo: 'Activo', plazo: null, ...o });
P.recibir({ raiz: '/casa', areas: [], fallas: [], listas: [], campos: {}, programas: [],
    proyectos: [proy('obras/faro', 'Faro'), proy('ventas/caleta', 'Caleta', { arquetipo: 'negocio' })] }, {});
D.yo.persona = 'eva';
let filas = [tarea('T1', { impedimento: 'firma · el contrato' }), tarea('T2', { proyecto: 'ventas/caleta', cuando: en(4), aparece: en(2) }), tarea('T3', { proyecto: '', tamano: 'rapida' }),
    tarea('T4', { mia: false, dueno: 'Leo', cuando: en(-3) }), tarea('T5', { mia: false, dueno: 'Ana', cuando: en(-9) }),
    tarea('faro:1', { id: '', ref: 'faro:1', proveedor: '', ficha: false, direccion: '', mia: false })];
const dia = () => ({ ahora: '', fecha: en(0), nombreDia: '', semana: 1, agenda: [], declarados: ['tareas'], fallas: [], numeros: {}, ...D.repartir(filas, en(0)) });

const raiz = document.createElement('div');
document.body.appendChild(raiz);
let lista;
const vista = montarDia(raiz, m => lista?.acciones[m.accion]?.(m.valor ?? '', m));
lista = new PantallaListaTareas({
    pantalla: 'revisar', teclas: new Map(), panel: { visible: true }, ir() {}, montar() {}, accion: async () => {},
    pintar: h => vista.pintar(h.join('')), parcial: (id, h) => vista.parcial(id, h),
    dia: () => O.conLoPendiente(D.conLoSalido(dia())), diaLeido: async () => dia(), actualizar: async () => {},
    tareas: { decididas: new Set(), olvidarFicha() {} }, contestar: async () => true, proyectos: { deFila: f => P.lista().find(p => p.ruta === f.proyecto), asegurar: async () => {} },
});
lista.pintar();
await dormir(40);

const q = s => raiz.querySelector(s);
const clic = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const filaDe = id => [...raiz.querySelectorAll('#tareas-t .tarea')].find(f => JSON.parse(f.dataset.valor)[1] === id || f.dataset.ref === id);
const seVe = () => [...raiz.querySelectorAll('#tareas-t .tarea')].filter(f => !f.hidden).map(f => JSON.parse(f.dataset.valor)[1]);
const col = (id, c) => filaDe(id).querySelector(`.de-${c}`).textContent.trim();
const pie = () => q('#campos-pie').textContent.replace(/\s+/g, ' ').trim();
const deshacer = async () => { clic(q('#campos-pie [data-accion="campo-deshacer"]')); await dormir(); };
const elegida = () => JSON.parse(q('#tareas-t .tarea.activa').dataset.valor)[1];
/** Abrir la celda (o la prioridad, en su círculo) y elegir en su menú lo que empieza así, o lo primero que queda con lo `escrito`. */
async function cambiar(id, campo, que, escrito = '') {
    clic(campo === 'prioridad' ? filaDe(id).querySelector('[data-accion="tareas-prioridad"]') : filaDe(id).querySelector(`.celda[data-campo="${campo}"]`));
    await dormir(30);
    const d = document.querySelector('.ventana-menu');
    assert.ok(d, `${campo} abre su menú`);
    if (escrito) { const i = d.querySelector('input.buscar'); i.value = escrito; i.dispatchEvent(new w.Event('input', { bubbles: true })); }
    const op = [...d.querySelectorAll('.item[data-k]')].find(x => x.textContent.trim().replace(/^[^\p{L}\d]+/u, '').startsWith(que));
    assert.ok(op, `«${que}» entre lo que ofrece ${campo}: ${[...d.querySelectorAll('.item[data-k]')].map(x => x.textContent.trim()).join(' | ')}`);
    clic(op);
    await dormir(40);
}
const ultimo = () => pedidos.at(-1);
clic(q('.filtros-op[data-id="ver:todas"]'));

// ── 1. las columnas ──
{
    const clases = x => [...x.children].map(c => ['tabla-marca', 'tarea-codigo', 'tabla-nombre', 'tabla-menu'].find(k => c.classList.contains(k)) ?? 'columna');
    const enc = q('#tareas-t > .encabezado');
    for (const id of ['T1', 'T2', 'faro:1']) assert.deepEqual(clases(filaDe(id)), clases(enc), `${id}: las mismas partes que el encabezado`);
    const nombres = [...enc.querySelectorAll('[data-orden-tareas]')].map(x => x.dataset.ordenTareas);
    assert.deepEqual(nombres, ['pri', 'ref', 'alfa', 'tipo', 'proy', 'resp', 'ordtam', 'dias', 'desde', 'est'], 'cada una ordena, y sin hilo no hay columna del hilo');
    assert.deepEqual([col('T2', 'tipo'), col('T2', 'unidad'), col('T3', 'tipo'), col('T1', 'dueno')].map(t => t.replace(/^[^\p{L}]+/u, '')), ['negocio', 'Caleta', 'sin unidad', 'yo']);
    const deSiempre = M.modelo.trabajoDe;
    M.modelo.trabajoDe = d => (d === 'tarea:T1' ? { hilo: 'Faro', estado: 'trabajando' } : undefined);
    filas = [...filas]; lista.pintar();
    assert.ok(q('[data-orden-tareas="hilo"]') && filaDe('T3').querySelector('.de-hilo'), 'con una en un hilo, su columna en todas');
    M.modelo.trabajoDe = deSiempre; filas = [...filas]; lista.pintar();
}

// ── 2. el tipo filtra ──
{
    clic(filaDe('T2').querySelector('.tarea-tipo'));
    assert.deepEqual(seVe(), ['T2']);
    assert.match(q('#tareas-puestos').textContent, /negocio/, 'y se dice cuál rige');
    clic(filaDe('T2').querySelector('.tarea-tipo'));
    assert.equal(seVe().length, 6, 'otro clic las devuelve');
}

// ── 3. cambiar en la celda, y deshacer ──
{
    await cambiar('T1', 'prioridad', 'P0');
    assert.deepEqual([filaDe('T1').dataset.pri, ultimo()], ['0', ['T1', 'editar', { prioridad: 'P0' }]]);
    assert.match(pie(), /T1 · prioridad: P0.*deshacer/);
    await deshacer();
    assert.deepEqual([filaDe('T1').dataset.pri, ultimo()], ['2', ['T1', 'editar', { prioridad: 'P2' }]]);
    await cambiar('T3', 'tamano', 'larga');
    assert.deepEqual([col('T3', 'tamano').startsWith('larga'), ultimo()], [true, ['T3', 'editar', { tamano: 'larga' }]]);
    await cambiar('T3', 'unidad', 'Caleta');
    assert.deepEqual([col('T3', 'unidad').startsWith('Caleta'), ultimo()], [true, ['T3', 'editar', { proyecto: 'ventas/caleta' }]]);
    await deshacer();
    assert.deepEqual([col('T3', 'tipo'), ultimo()[2]], ['sin unidad', { proyecto: '' }], 'vuelve a no ser de ninguna');
    // el nombre se escribe en su lugar
    clic(filaDe('T3').querySelector('[data-accion="tareas-renombrar"]'));
    await dormir();
    let campo = filaDe('T3').querySelector('.campo-input');
    assert.equal(campo.value, 'la tarea T3');
    // un repintado mientras se escribe no se lleva lo escrito
    campo.value = 'a medias'; campo.dispatchEvent(new w.Event('input', { bubbles: true }));
    filas = [...filas]; lista.pintar(); await dormir(40);
    campo = filaDe('T3').querySelector('.campo-input');
    assert.equal(campo?.value, 'a medias', 'el nombre que se escribe sigue ahí');
    campo.value = 'otro nombre'; campo.dispatchEvent(new w.Event('input', { bubbles: true }));
    campo.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await dormir();
    assert.deepEqual([filaDe('T3').querySelector('.tarea-nombre').textContent.trim().startsWith('otro nombre'), ultimo()], [true, ['T3', 'editar', { titulo: 'otro nombre' }]]);
    // vencer antes del día para el que se dejó la muestra ya; deshacer trae las dos fechas
    await cambiar('T2', 'vence', '', '+1d');
    assert.deepEqual([ultimo(), filaDe('T2').dataset.desde ?? ''], [['T2', 'reagendar', { fecha: en(1) }], '']);
    await deshacer();
    assert.deepEqual(pedidos.slice(-2), [['T2', 'reagendar', { fecha: en(4) }], ['T2', 'posponer', { fecha: en(2) }]]);
}

// ── 4. lo que pide un dato, lo que no se puede y lo que falla ──
{
    let n = pedidos.length;
    contesta = [];
    await cambiar('T4', 'dueno', 'Eva');
    assert.deepEqual([pedidos.length, col('T4', 'dueno').includes('Leo'), titulos.at(-1)], [n, true, 'T4 · la tarea T4 · pasártela'], 'pregunta qué le impide a un agente; cancelar no hace nada');
    contesta = ['pago', 'la cuenta'];
    await cambiar('T4', 'dueno', 'Eva');
    assert.deepEqual([ultimo(), filaDe('T4').dataset.mia, /yo/.test(col('T4', 'dueno'))], [['T4', 'pasar', { impedimento: 'pago', detalle: 'la cuenta' }], '1', true]);
    await deshacer();
    assert.deepEqual([ultimo(), filaDe('T4').dataset.mia !== '1', col('T4', 'dueno').includes('Leo')], [['T4', 'asignar', { persona: 'Leo' }], true, true]);
    // de una suya, al deshacer vuelve su impedimento
    await cambiar('T1', 'dueno', 'Ana');
    assert.deepEqual(ultimo(), ['T1', 'asignar', { persona: 'Ana' }]);
    await deshacer();
    assert.deepEqual(ultimo(), ['T1', 'pasar', { impedimento: 'firma', detalle: 'el contrato' }]);
    // alguien de afuera: se espera algo de esa persona
    contesta = ['se espera', 'el presupuesto'];
    await cambiar('T4', 'dueno', '', 'Marta');
    assert.deepEqual([ultimo(), col('T4', 'dueno').includes('espera a Marta')], [['T4', 'esperar', { quien: 'Marta', nota: 'el presupuesto' }], true]);
    await deshacer();
    assert.ok(col('T4', 'dueno').includes('Leo') && !col('T4', 'dueno').includes('espera'));
    // no se puede: dice por qué, y no manda nada
    n = pedidos.length;
    await cambiar('T1', 'dueno', 'quitar');
    assert.match(pie(), /es tuya por lo que le impide hacerla a un agente \(firma\)/);
    clic(filaDe('faro:1').querySelector('.celda[data-campo="tamano"]')); await dormir();
    assert.ok(!document.querySelector('.ventana-menu') && /se cambia ahí/.test(document.body.textContent), 'una casilla se cambia en su documento');
    assert.equal(pedidos.length, n);
    // telar dice que no: la fila vuelve, y el pie dice qué dijo
    falla = 'otro la cambió';
    await cambiar('T5', 'prioridad', 'P1');
    falla = '';
    assert.deepEqual([filaDe('T5').dataset.pri, /otro la cambió/.test(pie())], ['2', true]);
}

// ── 5. la estrella, y lo que suma el ⋯ ──
{
    clic(filaDe('T2')); const era = elegida();
    await O.enLaLista.hacer('estrella', filaDe('T3').dataset.valor); await dormir();
    assert.deepEqual([filaDe('T3').dataset.estrella, elegida(), ultimo()[2].rol], ['1', era, 'estrella']);
    await O.enLaLista.hacer('estrella', filaDe('T2').dataset.valor); await dormir();
    assert.equal(elegida(), 'T2', 'ni en la elegida');
    const mas = id => O.enLaLista.mas(filaDe(id).dataset.valor).map(x => x.label);
    assert.deepEqual(mas('T2'), ['sacar el primer paso', 'es la misma que…', 'ver Caleta']);
    assert.deepEqual(mas('faro:1'), ['ver Faro'], 'una casilla, solo su unidad');
}

// ── 6. en la revisión, correrle el plazo a una vencida ajena no la saca ──
{
    clic(q('.orden [data-id="tareas:revision"]'));
    const cab = [...raiz.querySelectorAll('#tareas-t > .item.cabecera')].find(x => x.querySelector('.item-titulo').textContent === 'Faro');
    clic(cab.querySelector('.item-titulo'));
    assert.ok(seVe().includes('T5'), 'la vencida, en su unidad');
    await cambiar('T5', 'vence', '', '+20d');
    assert.ok(Number(filaDe('T5').dataset.dias) > 0, 'con otro plazo');
    assert.ok(seVe().includes('T5'), 'sigue a la vista');
    assert.match(filaDe('T5').querySelector('.tarea-notas').textContent, /le corriste el plazo/);
}

// ── 7. la que vive en la carpeta de lo suyo: cambiar su unidad es mudarla ──
{
    clic(q('.orden [data-id="tareas:revision"]')); await dormir();
    P.recibir({ raiz: '/casa', areas: [], fallas: [], listas: [], campos: {}, programas: [],
        proyectos: [proy('casa/pozo', 'Pozo', { sin_tareas: 'su repositorio no lleva tareas' }), proy('obras/faro', 'Faro'), proy('obras/molino', 'Molino')] }, {});
    const vive = (id, o = {}) => tarea(id, { carpeta: 'obras/faro', mia: false, dueno: 'Ana', dueno_de: 'unidad', ...o });
    filas = [vive('far-3f9a'), vive('far-0001'), tarea('T1')]; lista.pintar(); await dormir();
    clic(filaDe('far-3f9a')); assert.equal(elegida(), 'far-3f9a');

    // lo que se ofrece: la suya marcada, sin «quitar», y las que no pueden, al final, apagadas y con el porqué
    clic(filaDe('far-3f9a').querySelector('.celda[data-campo="unidad"]')); await dormir(30);
    const items = [...document.querySelectorAll('.ventana-menu .item[data-k]')];
    assert.deepEqual(items.map(x => x.querySelector('.item-titulo').textContent.trim()), ['Faro', 'Molino', 'Pozo']);
    assert.ok(items[2].classList.contains('apagada') && /su repositorio no lleva tareas/.test(items[2].textContent) && /no se pueden elegir/.test(document.querySelector('.ventana-menu .m-sep').textContent));
    let n = pedidos.length;
    clic(items[2]); await dormir();
    assert.ok(document.querySelector('.ventana-menu') && pedidos.length === n, 'una apagada no se elige');
    clic(items[0]); await dormir(30);
    assert.equal(pedidos.length, n, 'la misma no hace nada');
    // la de la carpeta única dice su unidad: a ella se le ofrecen todas, y se escribe
    await cambiar('T1', 'unidad', 'Pozo');
    assert.deepEqual(ultimo(), ['T1', 'editar', { proyecto: 'casa/pozo' }]);

    await cambiar('far-3f9a', 'unidad', 'Molino');
    assert.deepEqual(ultimo(), ['far-3f9a', 'mover', { a: 'obras/molino', motivo: 'unidad cambiada desde la tabla' }]);
    assert.ok(!filaDe('far-3f9a') && col('mol-02c1', 'unidad').startsWith('Molino'), 'la fila lleva el id nuevo');
    assert.equal(elegida(), 'mol-02c1', 'y sigue elegida');
    assert.match(pie(), /mol-02c1 · unidad: Molino · se mudó de carpeta: antes era far-3f9a · deshacer/);
    // lo que se le hace ahora va con el nuevo, y se ve aunque lo leído traiga todavía el de antes
    const alFinal = pie();
    await O.enLaLista.hacer('estrella', filaDe('mol-02c1').dataset.valor); await dormir();
    assert.deepEqual([filaDe('mol-02c1').dataset.estrella, pie()], ['1', alFinal]);
    await deshacer();
    assert.deepEqual(ultimo(), ['mol-02c1', 'mover', { a: 'obras/faro', motivo: 'se deshizo la mudanza desde la tabla' }]);
    assert.ok(!filaDe('mol-02c1') && col('far-3f9a', 'unidad').startsWith('Faro') && col('far-3f9a', 'dueno').includes('Ana'), 'vuelve a su carpeta, con su id y su responsable');
    assert.deepEqual([elegida(), /far-3f9a · deshecho: unidad vuelve a «Faro»/.test(pie())], ['far-3f9a', true]);

    // la mudó otro: lo leído trae el id nuevo, y la elegida la sigue
    clic(filaDe('far-0001')); 
    filas = [vive('far-3f9a'), vive('mol-0b0b', { carpeta: 'obras/molino', proyecto: 'obras/molino', antes: ['far-0001'] })]; lista.pintar(); await dormir();
    assert.equal(elegida(), 'mol-0b0b');

    // el repositorio adonde entra exige decir quién la tiene: se pregunta; cancelar la deja donde está, y lo dice en palabras
    exige = { repo: 'obras', dice: 'falta quien_la_tiene', persona: 'Eva', impedimentos: { pago: 'un pago' } };
    contesta = []; n = pedidos.length;
    await cambiar('mol-0b0b', 'unidad', 'Faro');
    assert.deepEqual([pedidos.length, col('mol-0b0b', 'unidad').startsWith('Molino')], [n, true]);
    assert.match(pie(), /no se guardó: sigue en su carpeta: para entrar a obras falta decir quién la tiene y qué la cierra$/);
    contesta = ['un agente', 'Faro', 'está pintada'];
    await cambiar('mol-0b0b', 'unidad', 'Faro');
    assert.deepEqual(ultimo()[2], { a: 'obras/faro', motivo: 'unidad cambiada desde la tabla', quien_la_tiene: 'agente', dueno: 'Faro', cierra_cuando: 'está pintada' });
    exige = null;

    // «reintentar», solo si pudo ser pasajero
    filas = [vive('far-0002')]; lista.pintar(); await dormir();
    for (const [cual, ofrece] of [[409, false], [422, false], [502, true]]) {
        falla = 'telar dijo que no'; codigo = cual;
        await cambiar('far-0002', 'unidad', 'Molino');
        assert.deepEqual([/no se guardó: telar dijo que no/.test(pie()), /reintentar/.test(pie()), col('far-0002', 'unidad').startsWith('Faro')], [true, ofrece, true], `un ${cual}`);
    }
    falla = '';
    clic(q('#campos-pie [data-accion="campo-reintentar"]')); await dormir(30);
    assert.equal(ultimo()[1], 'mover', 'y reintentar lo hace');
}

// ── 8. ninguna celda ofrece lo que se rechazaría ──
{
    // la que espera una decisión la sigue esperando, la haga quien la haga
    filas = [tarea('T8', { decision: 'pregunta:x/1', espera: 'tu decisión', dueno: 'Leo' })]; lista.pintar(); await dormir();
    const n = pedidos.length;
    await cambiar('T8', 'dueno', 'Ana');
    assert.deepEqual(pedidos.slice(n), [['T8', 'asignar', { persona: 'Ana' }]]);
    await deshacer();
    assert.deepEqual(pedidos.slice(n + 1), [['T8', 'asignar', { persona: 'Leo' }]]);
    // la de otro proveedor, cuya ficha solo deja cambiar el responsable: lo demás dice por qué, sin editor
    filas = [tarea('X1', { proveedor: 'otro', direccion: '', dueno: 'Leo' })]; lista.pintar(); await dormir(40); lista.pintar(); await dormir();
    const abre = c => !!filaDe('X1').querySelector(`.celda.editable[data-campo="${c}"]`);
    assert.deepEqual(['dueno', 'tamano', 'vence', 'unidad', 'desde'].map(abre), [true, false, false, false, false]);
}

// ── 9. con cientos: por partes, y nada a medias ──
{
    const N = 400, visibles = () => [...document.querySelectorAll('#tareas-t .tarea')].filter(f => !f.hidden), llenas = () => visibles().filter(f => f.firstElementChild).length;
    const llena = async n => { for (let k = 0; k < 200 && llenas() < n; k++) await dormir(10); };
    const ver = k => { const b = q(`.filtros-op[data-id="ver:${k}"]`); if (!b.classList.contains('si')) clic(b); };
    ver('todas'); await dormir();
    filas = Array.from({ length: N }, (_, i) => tarea(`T${1000 + i}`, { mia: i % 4 === 0, tamano: i % 2 ? 'larga' : 'rapida', dueno: i === N - 1 ? 'Alguien Conlargo' : 'Leo' }));
    lista.pintar();
    // al tiro: las primeras llenas, y lo que se cuenta y se filtra, de todas
    assert.equal(visibles().length, N); assert.equal(llenas(), PP.PRIMERAS, 'las primeras, ya');
    const cuantas = id => Number(/\d+/.exec(q(`.filtros-op[data-id="${id}"]`).textContent)?.[0]);
    assert.deepEqual([cuantas('ver:todas'), cuantas('ver:mias'), cuantas('tamano:larga')], [N, N / 4, N / 2], 'las cuentas son de todas, sin esperar');
    assert.match(q('#tareas-t').getAttribute('style'), /calc\(18ch \+ 1px \+ var\(--celda-marca\)\)/, 'y el ancho de cada columna, del texto más largo de todas');
    // buscar una de las que no tienen contenido la encuentra, con el suyo
    const b = q('#buscar-t'); b.value = `T${1000 + N - 1}`; b.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.deepEqual([visibles().map(f => JSON.parse(f.dataset.valor)[1]), llenas()], [[`T${1000 + N - 1}`], 1]);
    b.value = ''; b.dispatchEvent(new w.Event('input', { bubbles: true }));
    await llena(N);
    assert.equal(llenas(), N, 'enseguida, todas');
    // ⌘F: todas antes de que el navegador busque
    lista.pintar(); assert.ok(llenas() < N);
    w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'f', metaKey: true, bubbles: true }));
    assert.equal(llenas(), N);
    // las escondidas no se llenan hasta que aparecen
    ver('mias'); lista.pintar(); await llena(N / 4); await dormir(50);
    const todas = () => [...document.querySelectorAll('#tareas-t .tarea')].filter(f => f.firstElementChild).length;
    assert.deepEqual([llenas(), todas()], [N / 4, N / 4]);
    ver('todas'); await llena(N);
    assert.equal(llenas(), N);
    // leyendo más abajo, un repintado trae llenas las que rodean a la que se leía, y vuelve a ella
    const tabla = q('.tareas-lista > .tabla'), alto = 20, rect = w.HTMLElement.prototype.getBoundingClientRect;
    const corre = getComputedStyle(tabla).overflowY === 'auto' ? tabla : q('#dia').parentElement;
    w.HTMLElement.prototype.getBoundingClientRect = function () {
        const i = this.classList?.contains('tarea') ? visibles().indexOf(this) : -1, top = i < 0 ? 0 : i * alto - corre.scrollTop;
        return { top, bottom: top + alto, left: 0, right: 0, width: 0, height: alto };
    };
    corre.scrollTop = 300 * alto + 5;
    lista.pintar();
    assert.ok(visibles().slice(290, 340).every(f => f.firstElementChild) && !visibles()[200].firstElementChild, 'las que se leían, llenas');
    filas.splice(0, 10); lista.pintar();
    assert.equal(corre.scrollTop, 290 * alto + 5, 'se fueron diez de más arriba: sigue en la misma');
    w.HTMLElement.prototype.getBoundingClientRect = rect;
    corre.scrollTop = 0; await dormir(100);
}

console.log('tabla-tareas: ok');
process.exit(0);
