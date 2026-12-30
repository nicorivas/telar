// Prueba de «tareas › barrido» (src/componentes/barrido.ts, src/vistas/dashboard/barrido.ts): un agente por fila con lo que lleva hoy
// y los turnos que le quedan, las que faltan desde la que hace más que no se revisa, y las de otro mundo fuera de las cuentas. Y con la
// pantalla de verdad en un DOM (happy-dom): buscar, elegir un agente, plegar, abrir una ficha y no perder lo leído si falla.
// Qué cuenta como revisada, el orden y los turnos son de Python (pruebas/test_barrido.py). Corre en Node: npm run prueba:barrido
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'barrido-')), 'barrido.cjs');
const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement', 'Node',
    'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
    'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'getComputedStyle'])
    globalThis[k] = k === 'window' ? w : typeof w[k] === 'function' && k === 'getComputedStyle' ? w[k].bind(w) : w[k] ?? globalThis[k];
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
await build({ stdin: { contents: "export * from './componentes/barrido'; export { PantallaBarrido } from './vistas/dashboard/barrido'; export { usarNavegacion } from './web/ui';"
    + " export { montarDia } from './vistas/dashboard/vista'; export { SUBPESTANAS, SECCION_DE_PANTALLA, ICONO_VISTA, BARRA_DE } from './vistas/dashboard/pantalla';",
    resolveDir: path.join(aqui, '..', 'src'), loader: 'ts' }, bundle: true,
    platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning', loader: { '.css': 'text' } });
const R = require(salida);
const { cuerpo, lista, filaDueno, filaTarea, hace, delMundo, resumen } = R;
const dom = html => { const d = document.createElement('div'); d.innerHTML = html; return d; };
const texto = el => el.textContent.replace(/\s+/g, ' ').trim();

const HOY = '2026-11-26', AHORA = '2026-11-26T15:00';
const rev = (cuando, desenlace, texto = '', vuelve = '') => ({ cuando, desenlace, texto, vuelve, decision: desenlace === 'decision' ? 'pregunta:obras/x' : '' });
const tarea = (id, titulo, dueno, revision, mas = {}) => ({ direccion: `tarea:${id}`, id, titulo, dueno, estado: 'activa', prioridad: 2, vence: '', desde: '', creada: '2026-11-01',
    mundo: 'trabajo', revisada_hoy: !!revision?.cuando.startsWith(HOY), en_curso: false, pregunta: '', por: '', revision, ...mas });
const TAREAS = [
    tarea('T1', 'Comparar los <seguros>', 'Norte', null, { pregunta: '¿Cuál prefieres?', por: 'pregunta' }),
    tarea('T2', 'Medir el riego', 'Sur', null, { prioridad: 0, en_curso: true }),
    tarea('T3', 'Ordenar las fichas', 'Norte', rev('2026-11-24T09:00', 'nada', 'falta la lista', '2026-12-01'), { vence: '2026-11-20' }),
    tarea('T4', 'Juntar los precios', 'Norte', rev('2026-11-26T10:10', 'avanzo', 'están los tres')),
    tarea('T5', 'Elegir la imprenta', 'Norte', rev('2026-11-26T12:10', 'decision')),
    tarea('T6', 'Pagar el agua', 'Sur', rev('2026-11-26T14:20', 'nada', 'ya está pagada', '2026-12-26'), { mundo: 'personal' }),
];
const turnos = (periodico, quedan, proximo = '') => ({ periodico, quedan, proximo, falla: '' });
const cero = { tareas: 0, revisadas: 0, faltan: 0, avanzaron: 0, nada: 0, decisiones: 0, preguntan: 0, en_curso: 0 };
const TODO = { hoy: HOY, ahora: AHORA, tareas: TAREAS, fallas: [],
    duenos: [{ ...cero, dueno: 'Norte', turnos: turnos('barrido-norte', 2, '2026-11-26T18:10') }, { ...cero, dueno: 'Sur', turnos: turnos('barrido-sur', 0, '2026-11-27T08:40') }] };
const DATOS = delMundo(TODO, () => true);

// 1. es la cuarta subpestaña de tareas, con su ícono y la barra de tareas
assert.deepEqual(R.SUBPESTANAS.tareas.map(x => x[1]), ['pendientes', 'esperando', 'rutinas', 'barrido']);
assert.equal(R.SECCION_DE_PANTALLA.barrido, 'tareas');
assert.ok(R.ICONO_VISTA.barrido[0]);
assert.deepEqual(R.BARRA_DE.barrido, ['tareas', 'cian']);

// 2. un agente: cuántas lleva, en qué terminaron, cuántas faltan y con cuántos turnos
{
    const norte = dom(filaDueno(DATOS.duenos[0], HOY)), sur = dom(filaDueno(DATOS.duenos[1], HOY));
    assert.match(texto(norte), /Norte.*2 de 4/);
    assert.equal(texto(norte.querySelector('.item-debajo')), '1 avanzó · 1 con una decisión · 1 pregunta algo en una nota');
    assert.equal(texto(norte.querySelector('.item-meta')), 'faltan 2 · 2 turnos más, 18:10');
    assert.equal(texto(sur.querySelector('.item-meta')), 'faltan 1 · sin más turnos hoy');
    assert.ok(!sur.querySelector('.item-meta.tono-atencion'), 'con una tanda andando todavía alcanza');
    const solo = { ...DATOS.duenos[1], en_curso: 0 };
    assert.ok(dom(filaDueno(solo, HOY)).querySelector('.tono-atencion'), 'faltan, y ya no quedan turnos');
    assert.match(texto(dom(filaDueno({ ...solo, turnos: turnos('', 0) }, HOY))), /sin periódico/);
    assert.match(texto(dom(filaDueno({ ...solo, dueno: '' }, HOY))), /sin decir cuál agente/);
    assert.match(texto(dom(filaDueno({ ...solo, faltan: 0, revisadas: 2 }, HOY))), /todas/);
}

// 3. una tarea: hace cuánto, en qué terminó, y lo que pide atención
{
    const f = id => dom(filaTarea(TAREAS.find(t => t.id === id), DATOS)), aviso = id => [...f(id).querySelectorAll('.item-aviso')].map(texto).join(' ');
    assert.deepEqual(['T1', 'T3', 'T4', 'T6'].map(id => texto(f(id).querySelector('.item-meta'))), ['nunca', 'hace 2d', 'hace 4h', 'hace 40 min']);
    assert.equal(texto(f('T3').querySelector('.item-debajo')), 'nada hoy · falta la lista · vuelve el 2026-12-01');
    assert.equal(texto(f('T5').querySelector('.item-debajo')), 'planteó una decisión');
    assert.equal(f('T1').querySelector('.item-debajo'), null);
    assert.match(aviso('T1'), /pregunta algo/);
    assert.match(aviso('T2'), /en curso/);
    assert.match(aviso('T3'), /vencida/);
    assert.match(f('T1').innerHTML, /&lt;seguros&gt;/);
    assert.equal(hace('2026-11-26', '2026-11-26T09:00'), 'hace 9h', 'una sin hora cuenta desde que empezó su día');
}

// 4. las secciones: las que faltan, en el orden que dio telar; las de hoy, plegadas y la última primero
{
    const ids = html => [...dom(html).querySelectorAll('.barrido-tarea')].map(x => x.dataset.valor);
    assert.deepEqual(ids(lista(DATOS)), ['tarea:T1', 'tarea:T2', 'tarea:T3']);
    assert.match(texto(dom(lista(DATOS)).querySelector('[data-grupo="hoy"]')), /revisadas hoy 3/);
    assert.deepEqual(ids(lista(DATOS, { abierta: () => true })).slice(3), ['tarea:T6', 'tarea:T5', 'tarea:T4']);
    assert.deepEqual(ids(lista(DATOS, { dueno: 'Sur' })), ['tarea:T2']);
    assert.deepEqual(ids(lista(DATOS, { q: 'están los tres' })), ['tarea:T4'], 'buscando se abre lo que calza');
    assert.match(lista({ ...DATOS, tareas: [] }), /ninguna tarea abierta la tiene un agente/);
    assert.match(lista({ ...DATOS, tareas: TAREAS.filter(t => t.revisada_hoy) }), /hoy están todas revisadas/);
    assert.match(cuerpo({ ...DATOS, fallas: ['T9: <rota>'] }), /T9: &lt;rota&gt;/);
    assert.equal(resumen(DATOS), '3 de 6 tareas de agentes revisadas hoy');
}

// 5. lo de otro mundo no se ve ni se cuenta
{
    const d = delMundo(TODO, m => m === 'trabajo');
    assert.equal(d.tareas.length, 5);
    assert.deepEqual(d.duenos.map(x => [x.dueno, x.tareas, x.revisadas, x.faltan]), [['Norte', 4, 2, 2], ['Sur', 1, 0, 1]]);
    assert.deepEqual(delMundo(TODO, m => m === 'personal').duenos.map(x => x.dueno), ['Sur']);
}

// 6. la pantalla de verdad
{
    let falla = false, veces = 0;
    const abiertas = [];
    R.usarNavegacion({ mostrar: x => abiertas.push(x), ordenes: {} });
    globalThis.fetch = async url => {
        const ruta = decodeURIComponent(new URL(String(url), 'http://localhost').pathname).replace(/^\/api/, '');
        const json = (d, status = 200) => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d), headers: new Headers({ 'X-Telar-Cambios': 'tareas=1:a' }) });
        if (ruta !== '/barrido') return json({});
        veces++;
        return falla ? json({ error: 'no contestó' }, 502) : json(TODO);
    };
    const raiz = document.createElement('div');
    document.body.appendChild(raiz);
    let pantalla;
    const vista = R.montarDia(raiz, m => { void pantalla?.acciones[m.accion]?.(m.valor, m); });
    pantalla = new R.PantallaBarrido({ pantalla: 'barrido', panel: { visible: true }, teclas: new Map(), montar() {}, ir() {}, pintar: h => vista.pintar(h.join('')) });
    const dormir = (ms = 30) => new Promise(r => setTimeout(r, ms));
    const q = s => raiz.querySelector(s), clic = el => { assert.ok(el, 'hay dónde hacer clic'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
    const seVen = () => [...raiz.querySelectorAll('.barrido-tarea')].map(f => f.dataset.valor.replace('tarea:', ''));
    const escribir = v => { const b = q('#buscar-barrido'); b.value = v; b.dispatchEvent(new w.Event('input', { bubbles: true })); };
    await pantalla.acciones.barrido(); await dormir();
    assert.equal(veces, 1);
    assert.deepEqual(seVen(), ['T1', 'T2', 'T3']);

    // un clic en una abre su ficha
    clic(q('.barrido-tarea[data-valor="tarea:T3"]')); await dormir();
    assert.deepEqual(abiertas, ['obj:tarea:T3']);

    // un clic en un agente deja las suyas; otro, las de todos
    clic(q('.barrido-dueno[data-valor="Sur"]')); await dormir();
    assert.deepEqual(seVen(), ['T2']);
    clic(q('.barrido-dueno[data-valor="Sur"]')); await dormir();
    assert.equal(seVen().length, 3);

    // buscar no rehace el buscador; plegar se recuerda al repintar
    const campo = q('#buscar-barrido');
    escribir('fichas');
    assert.deepEqual(seVen(), ['T3']);
    assert.equal(q('#buscar-barrido'), campo);
    escribir('');
    clic(q('[data-grupo="faltan"] > .cabecera'));
    pantalla.pintar();
    assert.deepEqual(seVen(), []);
    clic(q('[data-grupo="hoy"] > .cabecera'));
    assert.deepEqual(seVen(), ['T6', 'T5', 'T4']);

    // si no se puede volver a leer, queda lo que había y se dice
    falla = true;
    await pantalla.leer();
    assert.match(texto(q('#barrido')), /no se pudo volver a leer/);
    assert.equal(seVen().length, 3);
}

console.log('barrido: ok');
process.exit(0);
