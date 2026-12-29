// Prueba de las tareas en el detalle de un proyecto (vistas/dashboard/proyectos.ts, con tabla-tareas.ts y campos-tareas.ts), con la
// vista y la pantalla de verdad en un DOM (happy-dom) y telar de mentira:
//
// · sus pendientes son la tabla de «tareas», sin el tipo ni la unidad; las de «algún día», plegadas, en las mismas columnas; el resumen,
//   las mismas filas sin encabezado, y dice cuántas faltan;
// · un clic en el nombre de una columna ordena por ella, también las de «algún día», y se recuerda al repintar;
// · una celda se cambia ahí: la fila cambia al tiro, telar recibe la acción que le toca y deshacer la devuelve; la línea va en el
//   detalle, y no al pie de la lista de proyectos; si telar dice que no, la fila vuelve; una casilla de su documento también cambia al tiro;
// · un campo del proyecto se sigue guardando como siempre;
// · lo que se está escribiendo en un nombre sobrevive a un repintado;
// · el nombre abre la tarea, y el de una casilla la lleva a su hilo.
// Corre en Node: npm run prueba:tareas-de-proyecto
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'tareas-de-proyecto-')), 'p.cjs');
const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement', 'Node',
    'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
    'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
const estilo = w.getComputedStyle.bind(w);
globalThis.getComputedStyle = w.getComputedStyle = el => (el.classList?.contains('proy-dos') ? { gridTemplateColumns: '600px 1px 400px' } : estilo(el));

// lo que no está en la pestaña que se ve no tiene lugar en la pantalla (proyectos.css)
w.HTMLElement.prototype.getClientRects = function () { const p = this.closest('.det-pane'); return p && p.dataset.pane !== (p.closest('#proy-det').dataset.ver || 'resumen') ? [] : [{}]; };

const en = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const faro = { ruta: 'obras/faro', direccion: 'proyecto:obras/faro', nombre: 'Faro', arquetipo: 'proyecto', estado: 'Activo', estado_completo: 'Activo', modificado: null, hilo: '', vivo: false,
    version: 'v1', valores: { area: 'Norte' }, frontmatter: { area: 'Norte' }, area: 'Norte' };
const casilla = { direccion: 'tarea:obras/faro:1', tipo: 'tarea', id: 'obras/faro:1', titulo: 'medir el pozo', campos: { ref: 'faro:1', proyecto: 'obras/faro', por_lugar: true }, enlaces: [], acciones: [], version: 'x' };
const tarea = (id, o = {}) => ({ texto: `la tarea ${id}`, id, ref: id, proveedor: 'tareas', direccion: `tarea:${id}`, ficha: true, hecho: false, en_curso: false, mia: true,
    origen: '', url: '', hilo: '', ruta: '', proyecto: 'obras/faro', prioridad: 2, tamano: '', cuando: null, ...o });
let filas = [tarea('T1', { prioridad: 1, cuando: en(9) }), tarea('T2', { cuando: en(2), tamano: 'larga' }), tarea('T3', { cuando: en(5), tamano: 'rapida' }), tarea('T4', { aparece: en(3), cuando: en(20) }),
    tarea('T5', { algun_dia: true, mia: false, texto: 'zanja' }), tarea('T6', { algun_dia: true, mia: false, texto: 'antena' }), tarea('T9', { proyecto: 'obras/molino' })];

let pedidos = [], falla = '', numero = 1;
globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url), 'http://localhost'), ruta = decodeURIComponent(u.pathname);
    const json = (d, status = 200) => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d), headers: new Headers({ 'X-Telar-Cambios': `tareas=${numero}:a` }) });
    if (init.method === 'POST' || init.method === 'PUT' || init.method === 'PATCH') {
        if (falla) return json({ detail: falla }, 422);
        const cuerpo = init.body ? JSON.parse(init.body) : {};
        numero++;
        pedidos.push([ruta.replace(/^\/api/, ''), cuerpo.params ?? cuerpo]);
        return json({ accion: 'x', resultado: { tipo: 'hecho', hecho: 'listo' }, direccion: faro.direccion, campo: 'area', valor: cuerpo.valor ?? '', antes: 'Norte', version: 'v2', cambio: true, deshecho: false, subir: true, espera: 0, archivo: '' });
    }
    if (ruta.startsWith('/api/proyectos')) return json({ raiz: '/casa', proyectos: [faro, { ...faro, ruta: 'obras/molino', direccion: 'proyecto:obras/molino', nombre: 'Molino' }], areas: [], fallas: [], listas: [], programas: [],
        campos: { proyecto: { area: { tipo: 'lista', nombre: 'área', plural: 'áreas', valores: [{ valor: 'Norte' }, { valor: 'Sur' }], en: '{frontmatter:area}' } } } });
    if (/\/ficha$/.test(ruta)) return json({ titulo: 'x', bloques: [], acciones: [{ nombre: 'responsable…', rol: 'dueno', opciones: ['Ana', 'Leo'] }] });
    return json({ objetos: ruta === '/api/objetos/tarea:' ? [casilla] : [] });
};

await build({
    stdin: { contents: `export { montarDia } from './vistas/dashboard/vista'; export { PantallaProyectos } from './vistas/dashboard/proyectos'; export * as D from './vistas/dashboard/dia';
        export * as O from './vistas/dashboard/optimista'; export * as WC from './web/campos';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { montarDia, PantallaProyectos, D, O, WC } = require(outfile);
const dormir = (ms = 25) => new Promise(r => setTimeout(r, ms));
D.yo.persona = 'eva';
const dia = () => ({ ahora: '', fecha: en(0), nombreDia: '', semana: 1, agenda: [], declarados: ['tareas'], fallas: [], numeros: {}, ...D.repartir(filas, en(0)) });

const raiz = document.createElement('div');
document.body.appendChild(raiz);
let pantalla, abiertas = [];
const vista = montarDia(raiz, m => { if (m.tipo !== 'accion') return; if (pantalla.acciones[m.accion]) void pantalla.acciones[m.accion](m.valor, m); else abiertas.push([m.accion, m.valor, m]); });
const t = { panel: vista, pantalla: 'proyectos', ir() {}, montar() {}, teclas: new Map(), general: () => undefined, render() {}, repintarBarra() {}, actualizar: async () => {}, diaLeido: async () => dia(),
    dia: () => O.conLoPendiente(D.conLoSalido(dia())), pintar: h => vista.pintar(h.join('')), parcial: (id, h) => vista.parcial(id, h), tareas: { olvidarFicha() {} } };
pantalla = new PantallaProyectos(t);
await pantalla.abrir();
await dormir();

const q = s => raiz.querySelector(s), todos = s => [...raiz.querySelectorAll(s)];
const clic = el => { assert.ok(el, 'hay dónde hacer clic'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
clic(q('.proy[data-valor="obras/faro"] [data-accion="proy-sel"]'));
await dormir();
clic(q('#proy-det [data-pest="pendientes"]'));
const PEND = '[data-pane="pendientes"]';
const refs = (s = `${PEND} .tabla-cuerpo > .tareas-t`) => todos(`#proy-det ${s} > .tarea`).map(f => f.dataset.ref);
const filaDe = id => todos(`#proy-det ${PEND} .tarea`).find(f => f.dataset.ref === id);
const col = (id, c) => filaDe(id).querySelector(`.de-${c} .campo-valor, .de-${c}`).textContent.replace(/[^\p{L}\d -]/gu, '').trim();
const linea = () => q('#det-linea').textContent.replace(/\s+/g, ' ').trim();
const elegir = async que => {
    const op = [...document.querySelectorAll('.ventana-menu .item[data-k]')].find(x => x.textContent.trim().replace(/^[^\p{L}\d]+/u, '').startsWith(que));
    assert.ok(op, `«${que}» entre lo que se ofrece`);
    clic(op); await dormir(40);
};

// ── 1. las columnas, y las que van aparte ──
{
    assert.deepEqual(todos(`${PEND} .tareas-enc [data-col]`).map(c => c.dataset.col), ['prioridad', 'ref', 'nombre', 'vence', 'dueno', 'tamano', 'desde', 'estrella'], 'sin el tipo ni la unidad, y la fecha junto al nombre');
    assert.deepEqual(refs(), ['T1', 'T2', 'T3', 'faro:1', 'T4'], 'por urgencia, y las pospuestas después');
    assert.deepEqual(refs(`${PEND} details > .tareas-t`), ['T5', 'T6']);
    assert.match(q(`${PEND} details > summary`).textContent, /^2 para algún día$/);
    assert.match(q('#proy-det [data-pest="pendientes"] .pestana-cuenta').textContent, /^\d+ · 2 algún día$/, 'la cuenta de la pestaña dice también las plegadas');
    const anchos = todos(`${PEND} .tareas-t`).map(x => x.getAttribute('style'));
    assert.equal(anchos[0], anchos[1], 'las mismas columnas, del mismo ancho');
    assert.deepEqual(refs('[data-pane="resumen"] .tareas-t'), ['T1', 'T2', 'T3']);
    assert.equal(q('[data-pane="resumen"] .tareas-enc'), null);
    assert.match(q('[data-pane="resumen"]').textContent, /3 de 5/, 'y dice cuántas faltan');
}

// ── 2. ordenar ──
{
    clic(q('[data-orden-detalle="dias"]'));
    assert.deepEqual(refs(), ['T2', 'T3', 'T1', 'T4', 'faro:1'], 'por cuándo vence, y lo sin fecha al final');
    assert.ok(q('[data-orden-detalle="dias"]').classList.contains('si'));
    clic(q('[data-orden-detalle="alfa"]'));
    assert.deepEqual(refs(`${PEND} details > .tareas-t`), ['T6', 'T5'], 'también las de «algún día»');
    clic(q('[data-orden-detalle="ordtam"]'));
    pantalla.alCambiarDia(); await dormir();
    assert.deepEqual(refs().slice(0, 2), ['T3', 'T2'], 'sigue al repintar');
    clic(q('[data-orden-detalle="ordtam"]'));
    assert.deepEqual(refs(), ['T1', 'T2', 'T3', 'faro:1', 'T4'], 'otro clic: el de siempre');
}

// ── 3. cambiar en la celda, y deshacer ──
{
    clic(filaDe('T2').querySelector('.celda[data-campo="tamano"]')); await dormir();
    await elegir('rápida');
    assert.equal(col('T2', 'tamano'), 'rápida');
    assert.deepEqual(pedidos.at(-1), ['/objetos/tarea:T2/acciones/editar', { tamano: 'rapida' }]);
    assert.match(linea(), /T2 · tamaño.*deshacer/);
    assert.equal(q('#campos-pie').textContent, '', 'al pie de la lista de proyectos, nada');
    clic(q('#det-linea [data-accion="campo-deshacer"]')); await dormir(40);
    assert.deepEqual(pedidos.at(-1), ['/objetos/tarea:T2/acciones/editar', { tamano: 'larga' }]);
    assert.equal(col('T2', 'tamano'), 'larga');
    // telar dice que no: la fila vuelve, y lo dice
    falla = 'no se puede';
    clic(filaDe('T3').querySelector('.celda[data-campo="tamano"]')); await dormir();
    await elegir('larga');
    assert.equal(col('T3', 'tamano'), 'rápida');
    assert.match(linea(), /no se puede/);
    falla = '';
    // una casilla de su documento: quién la hace, en su línea
    clic(filaDe('faro:1').querySelector('.celda[data-campo="dueno"]')); await dormir();
    await elegir('Eva');
    assert.match(col('faro:1', 'dueno'), /yo$/);
    assert.ok(pedidos.at(-1)[0].includes('asignar') || JSON.stringify(pedidos.at(-1)).includes('faro:1'), JSON.stringify(pedidos.at(-1)));
}

// ── 4. un campo del proyecto, como siempre ──
{
    const n = pedidos.length;
    void WC.editar('proyecto:obras/faro', 'area', 'fila'); await dormir();
    await elegir('Sur');
    assert.equal(pedidos.length, n + 1);
    assert.match(pedidos.at(-1)[0], /proyecto:obras\/faro/);
    assert.equal(linea(), '', 'no es de una tarea');
}

// ── 5. escribir un nombre: un repintado no se lleva lo escrito ──
{
    void WC.editar('tarea:T1', 'titulo', 'celda'); await dormir();
    const i = () => filaDe('T1').querySelector('.campo-input');
    assert.ok(i(), 'se escribe en su lugar');
    i().dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await dormir();
    assert.ok(!q('.campo-input') && /la tarea T1/.test(filaDe('T1').textContent), '⎋: como estaba');
    void WC.editar('tarea:T1', 'titulo', 'celda'); await dormir();
    i().value = 'un nombre a medias'; i().dispatchEvent(new w.Event('input', { bubbles: true }));
    pantalla.alCambiarDia(); await dormir();
    assert.equal(i()?.value, 'un nombre a medias');
    assert.equal(document.activeElement, i(), 'y sigue con el foco');
    i().dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await dormir(40);
    assert.deepEqual(pedidos.at(-1), ['/objetos/tarea:T1/acciones/editar', { titulo: 'un nombre a medias' }]);
    assert.match(filaDe('T1').querySelector('.tarea-nombre').textContent, /un nombre a medias/);
}

// ── 6. lo que hace el nombre, y los íconos ──
{
    abiertas = [];
    clic(filaDe('T3').querySelector('.tarea-nombre > [data-accion]'));
    clic(filaDe('faro:1').querySelector('.tarea-nombre > [data-accion]'));
    clic(filaDe('T3').querySelector('.tabla-menu [data-accion="estrella-tarea"]'));
    assert.deepEqual(abiertas.map(([a, v]) => [a, v.startsWith('[') ? JSON.parse(v)[1] : v]), [['tarea', 'T3'], ['pendiente', 'faro:1'], ['estrella-tarea', 'T3']]);
    clic(filaDe('T3').querySelector('[data-accion="tareas-prioridad"]'));
    assert.equal(abiertas.at(-1)[0], 'tareas-prioridad', 'su prioridad, con la acción de todas las pantallas (campos-tareas.ts, `editarFila`)');
    clic(filaDe('T3').querySelector('.tabla-nombre'));
    assert.equal(abiertas.length, 4, 'un clic donde no hay nada no hace nada');
}

console.log('tareas-de-proyecto: ok');
process.exit(0);
