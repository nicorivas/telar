// Prueba de «tareas › rutinas» (src/componentes/rutinas.ts, src/vistas/dashboard/rutinas.ts): una sección por estado y en su orden,
// plegadas las que no piden nada; lo que dice cada fila (qué falta, por qué se saltó, se pausó o no se comprueba), y que el ✓ a mano
// esté solo donde no hay prueba. Y con la pantalla de verdad en un DOM (happy-dom): buscar, filtrar por quién y plegar sin que nada
// falte sin decirlo, el mundo puesto, y saltar, marcar y preparar sobre la versión que se mira.
// La cuenta de cada estado es de Python (pruebas/test_rutina_tipo.py). Corre en Node: npm run prueba:rutinas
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
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'rutinas-')), 'rutinas.cjs');
const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement', 'Node',
    'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
    'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'getComputedStyle'])
    globalThis[k] = k === 'window' ? w : typeof w[k] === 'function' && k === 'getComputedStyle' ? w[k].bind(w) : w[k] ?? globalThis[k];
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
await build({ stdin: { contents: "export * from './componentes/rutinas'; export * as C from './componentes/catalogo-rutinas'; export { PantallaRutinas, delMundo } from './vistas/dashboard/rutinas';"
    + " export { montarDia } from './vistas/dashboard/vista'; export { SUBPESTANAS, SECCION_DE_PANTALLA, ICONO_VISTA, BARRA_DE } from './vistas/dashboard/pantalla';",
    resolveDir: path.join(aqui, '..', 'src'), loader: 'ts' }, bundle: true,
    platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning', loader: { '.css': 'text' } });
const R = require(salida);
const { C, GRUPOS, cuerpo, lista, fila, hace, delMundo } = R;
const DATOS = C.DATOS, HOY = DATOS.hoy, de = nombre => DATOS.rutinas.find(r => r.nombre === nombre);
const dom = html => { const d = document.createElement('div'); d.innerHTML = html; return d; };
const texto = el => el.textContent.replace(/\s+/g, ' ').trim();

// 1. es la tercera subpestaña de tareas, con su ícono y la barra de tareas
assert.deepEqual(R.SUBPESTANAS.tareas.map(x => x[1]), ['pendientes', 'esperando', 'rutinas', 'barrido']);
assert.equal(R.SECCION_DE_PANTALLA.rutinas, 'tareas');
assert.ok(R.ICONO_VISTA.rutinas[0]);
assert.deepEqual(R.BARRA_DE.rutinas, ['tareas', 'cian']);

// 2. las de muestra tienen todos los estados; una sección por estado, en su orden, plegadas las que no piden nada
{
    assert.deepEqual([...new Set(DATOS.rutinas.map(r => r.estado))].sort(), GRUPOS.map(g => g.clave).sort());
    const d = dom(cuerpo(DATOS));
    assert.deepEqual([...d.querySelectorAll('.grupo-rutinas')].map(g => g.dataset.estado), GRUPOS.map(g => g.clave));
    const plegadas = [...d.querySelectorAll('.grupo-rutinas')].filter(g => !g.querySelector('.rutina')).map(g => g.dataset.estado);
    assert.deepEqual(plegadas, ['aldia', 'pausada', 'porempezar']);
    assert.match(texto(d.querySelector('[data-estado="aldia"]')), /al día 2/, 'plegada, dice cuántas son');
    assert.deepEqual([...d.querySelectorAll('.filtros-op')].map(texto), ['tuyas 10', 'de otros 1', 'de agentes 1']);
    assert.match(lista({ ...DATOS, rutinas: [], declaraciones: [] }), /ningún repositorio declara sus rutinas/);
    assert.match(cuerpo({ ...DATOS, fallas: ['obras: x.md: <rota>'] }), /obras: x\.md: &lt;rota&gt;/);
}

// 3. lo que dice cada una
{
    const f = nombre => dom(fila(de(nombre), HOY)), debajo = nombre => texto(f(nombre).querySelector('.item-debajo')), meta = nombre => texto(f(nombre).querySelector('.item-meta'));
    assert.match(debajo('Registro de horas'), /^faltan viernes 13 de noviembre y viernes 20 de noviembre · prueba: una línea con su fecha en horas\.md · la prepara la skill horas$/);
    assert.match(debajo('Clase de cerámica'), /^en pausa desde el 2026-11-02: vuelve en marzo/);
    assert.match(debajo('Reunión del taller'), /telar todavía no comprueba la minuta/);
    assert.match(debajo('Mirar la semana entera'), /^sin prueba: se marca a mano$/);
    assert.deepEqual(['Registro de horas', 'Boletín a los vecinos', 'Plan de la semana', 'Inventario de semillas', 'Plan del día', 'Clase de cerámica'].map(meta),
        ['-13d · hace 2sem', 'hoy · hace 2sem', '3d · hace 10d', '35d · nunca', '1d · hoy', 'hace 3sem']);
    assert.equal(meta('Reunión del taller'), 'no se sabe', 'lo que no se puede mirar no es un «nunca»');
    assert.ok(f('Registro de horas').querySelector('.item-vence.tono-peligro') && !f('Mirar la semana entera').querySelector('.item-vence.tono-peligro'));
    // una saltada no se ve como una hecha
    assert.match(texto(f('Mirar el tablero').querySelector('.item-aviso')), /saltada/);
    assert.match(debajo('Mirar el tablero'), /^saltada lunes 23 de noviembre: feriado/);
    assert.equal(f('Plan del día').querySelector('.item-aviso'), null);
    // la tarea abierta de su edición, que se abre sola; y con ella no se ofrece crear otra
    assert.equal(f('Boletín a los vecinos').querySelector('.item-aviso[data-valor="tarea:T412"], .item-aviso [data-valor="tarea:T412"]').dataset.accion, 'rutina-ver');
    const acciones = nombre => [...f(nombre).querySelectorAll('.item-accion')].map(a => a.dataset.accion);
    assert.deepEqual(acciones('Boletín a los vecinos'), ['rutina-ver', 'rutina-saltar', 'rutina-menu']);
    assert.deepEqual(acciones('Mirar la semana entera'), ['rutina-ver', 'rutina-preparar', 'rutina-saltar', 'rutina-marcar', 'rutina-menu']);
    assert.deepEqual(acciones('Plan del día'), ['rutina-ver', 'rutina-menu']);
    assert.deepEqual([0, 1, 5, 20, 70].map(hace), ['hoy', 'ayer', '5d', '2sem', '2m']);
}

// 4. lo de otro mundo no se ve ni se cuenta
{
    const otra = { ...de('Registro de horas'), direccion: 'rutina:casa/9', mundo: 'casa' };
    const d = delMundo({ ...DATOS, rutinas: [...DATOS.rutinas, otra], atrasadas: 2 }, m => !m || m === 'trabajo');
    assert.equal(d.rutinas.length, DATOS.rutinas.length);
    assert.equal(d.atrasadas, 1, 'la de Leo está atrasada, y no es un atraso de la persona');
}

// 5. la pantalla de verdad
{
    const pedidos = [];
    let datos = DATOS, falla = false;
    globalThis.fetch = async (url, init = {}) => {
        const ruta = decodeURIComponent(new URL(String(url), 'http://localhost').pathname).replace(/^\/api/, '');
        const json = (d, status = 200) => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d), headers: new Headers({ 'X-Telar-Cambios': 'rutinas=1:a' }) });
        if (init.method && init.method !== 'GET') { pedidos.push([ruta, JSON.parse(init.body ?? '{}')]); return json({ resultado: { texto: 'listo' } }); }
        if (falla) return json({ error: 'no contestó' }, 502);
        pedidos.push([ruta]);
        return json(ruta === '/rutinas' ? datos : { objetos: [] });
    };
    const raiz = document.createElement('div');
    document.body.appendChild(raiz);
    let pantalla;
    const vista = R.montarDia(raiz, m => { void pantalla?.acciones[m.accion]?.(m.valor, m); });
    pantalla = new R.PantallaRutinas({ pantalla: 'rutinas', panel: { visible: true }, teclas: new Map(), montar() {}, ir() {}, pintar: h => vista.pintar(h.join('')) });
    const dormir = (ms = 30) => new Promise(r => setTimeout(r, ms));
    const q = s => raiz.querySelector(s), clic = el => { assert.ok(el, 'hay dónde hacer clic'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
    const seVen = () => [...raiz.querySelectorAll('.rutina')].map(f => DATOS.rutinas.find(r => r.direccion === f.dataset.valor).nombre);
    const escribir = v => { const b = q('#buscar-rutinas'); b.value = v; b.dispatchEvent(new w.Event('input', { bubbles: true })); };
    await pantalla.acciones.rutinas(); await dormir();
    assert.equal(seVen().length, 8);

    // plegar y abrir se recuerda al repintar
    clic(q('[data-estado="aldia"] > .cabecera'));
    assert.ok(seVen().includes('Plan del día'));
    clic(q('[data-estado="hoy"] > .cabecera'));
    pantalla.pintar();
    assert.ok(seVen().includes('Plan del día') && !seVen().includes('Boletín a los vecinos'));

    // buscando o filtrando se abre lo que calza, también en una plegada; el buscador no se rehace
    const campo = q('#buscar-rutinas');
    escribir('vuelve en marzo');
    assert.deepEqual(seVen(), ['Clase de cerámica']);
    assert.equal(q('#buscar-rutinas'), campo);
    assert.deepEqual([...raiz.querySelectorAll('.filtros-op')].map(texto), ['tuyas 1', 'de otros 0', 'de agentes 0']);
    escribir('nada de esto');
    assert.match(texto(q('#rutinas-lista')), /nada calza/);
    escribir('');
    clic(q('.filtros-op[data-id="quien:persona"]'));
    assert.deepEqual(seVen(), ['Diagnóstico del taller']);
    assert.ok(q('.filtros-op[data-id="quien:persona"]').classList.contains('si'));
    clic(q('.filtros-op[data-id="quien:persona"]'));

    // marcar: sin preguntar nada, sobre la versión que se mira, y se vuelve a leer
    pedidos.length = 0;
    clic(q('[data-estado="sinprueba"] [data-accion="rutina-marcar"]')); await dormir();
    assert.deepEqual(pedidos, [['/objetos/rutina:obras/8/acciones/marcar', { params: {} }], ['/rutinas']]);

    // si no se puede volver a leer, queda lo que había y se dice
    falla = true;
    await pantalla.leer();
    assert.match(texto(q('#rutinas')), /no se pudieron volver a leer/);
    assert.ok(seVen().length > 5);
}

console.log('rutinas: ok');
process.exit(0);
