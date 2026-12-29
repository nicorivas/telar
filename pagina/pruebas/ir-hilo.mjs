// Prueba del ícono del hilo de cada fila de la pantalla de proyectos (componentes/ir-hilo.ts, vistas/dashboard/hilo-unidad.ts),
// con la página de verdad en un DOM (happy-dom) y solo con clics:
//
// · dice cómo está su hilo por el ícono y el color: abierto, dormido, cerrado, archivado, en otra máquina, ninguno; y su globo,
//   a qué hilo va y qué va a pasar;
// · está en las cinco formas, en la lista y en la tabla, y en la tarjeta del tablero;
// · un clic en él pide abrir esa unidad (una vez, aunque se apriete dos) y no elige la fila; en el teléfono, tampoco;
// · cambia solo cuando cambian los hilos, sin releer los proyectos; también el de una idea, que se vincula a su archivo.
// Corre en Node: npm run prueba:ir-hilo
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'prioridad-')), 'pagina.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement',
    'HTMLIFrameElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver',
    'requestAnimationFrame', 'cancelAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'navigator', 'location', 'history'])
    if (w[k] !== undefined) try { globalThis[k] = k === 'window' ? w : w[k]; } catch { /* de solo lectura en Node: queda el suyo */ }
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
globalThis.getComputedStyle = w.getComputedStyle.bind(w);

// ── telar, de mentira: un tipo de cada forma, las ideas de un producto, y los hilos ──
const TIPOS = [['obras', 'proyectos'], ['ventas', 'negocios'], ['interno', 'iniciativas'], ['vende', 'productos']]
    .map(([clave, forma]) => ({ clave, nombre: clave, icono: '', forma }));
const unidad = (ruta, lista, arquetipo, o = {}) => ({ ruta, nombre: ruta.split('/').pop(), direccion: `proyecto:${ruta}`, arquetipo, lista, mundo: '', version: 'v1',
    modificado: null, hilo: '', vivo: false, hilo_en: '', ...o });
const PRIORIDAD = { tipo: 'lista', nombre: 'prioridad', en: '{frontmatter:prioridad}', vacio: 'sin prioridad', valores: [{ valor: 'alta' }, { valor: 'media' }, { valor: 'baja' }] };
const o = x => `casa/obras/${x}`;
const PROYECTOS = { proyectos: [
    unidad(o('faro'), 'obras', 'proyecto', { estado: 'Activo', hilo: 'Faro', vivo: true }),
    unidad(o('molino'), 'obras', 'proyecto', { estado: 'Activo', hilo: 'Molino', vivo: true }),
    unidad(o('huerto'), 'obras', 'proyecto', { estado: 'Activo', hilo: 'Huerto' }),
    unidad(o('imprenta'), 'obras', 'proyecto', { estado: 'Activo', hilo: 'Imprenta' }),
    unidad(o('vivero'), 'obras', 'proyecto', { estado: 'Activo', hilo: 'Vivero', hilo_en: 'servidor' }),
    unidad(o('noria'), 'obras', 'proyecto', { estado: 'Activo' }),
    unidad('casa/ventas/riego', 'ventas', 'negocio', { estado: 'Propuesta' }),
    unidad('casa/interno/club', 'interno', 'iniciativa', { estado: 'en curso', frontmatter: { estado: 'en curso' } }),
    unidad('casa/productos/vigia', 'vende', 'producto', { producto: 'productos' }),
], listas: TIPOS, areas: [], fallas: [], campos: { proyecto: { prioridad: PRIORIDAD }, negocio: { prioridad: PRIORIDAD }, iniciativa: { prioridad: PRIORIDAD }, producto: {} } };
const IDEA = 'idea:casa/productos/vigia/I01', ARCHIVO = 'casa/productos/vigia/backlog/I01.md';
const PRODUCTOS = { declaraciones: [{ repo: '', arquetipo: 'producto', nombre: 'productos', campos: {}, ideas: { estados: ['idea', 'lanzada'], backlog: ['idea'], tablero: ['lanzada'], editables: {} } }],
    productos: [{ ruta: 'casa/productos/vigia', direccion: 'proyecto:casa/productos/vigia', repo: '', arquetipo: 'producto', tipo: 'productos', titulo: 'vigia', campos: {}, repositorios: [], apuntan: {},
        editables: {}, version: '', ideas: [{ id: 'I01', direccion: IDEA, producto: 'casa/productos/vigia', titulo: 'Alertas', estado: 'idea', version: 'v1', campos: { estado: 'idea' }, cuerpo: '', ultima: '',
            tareas: [], archivo: ARCHIVO, hilo: '', vivo: false, hilo_en: '' }] }], fallas: [] };
const hilo = (nombre, relativa, x = {}) => ({ id: `@${nombre}`, nombre, vivo: true, activo: false, archivado: false, vinculado: true, ruta: `/casa/${relativa}`, relativa, de_unidad: true,
    prioridad: 0, atencion: 'ninguna', visto: null, tiempo: 0, sesiones: ['s'], dormido: null, ...x });
let HILOS = [
    hilo('Faro', o('faro')), hilo('Molino', o('molino'), { dormido: { desde: '2026-12-01T10:00:00' } }),
    hilo('Huerto', o('huerto'), { vivo: false }), hilo('Imprenta', o('imprenta'), { vivo: false, archivado: true }),
];
const abiertas = [];
let demora = 0;
globalThis.fetch = async (url, op = {}) => {
    const ruta = decodeURIComponent(String(url)).replace(/^\/api/, '').split('?')[0];
    const si = x => new w.Response(JSON.stringify(x), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (op.method === 'POST' && ruta === '/proyectos/abrir') {
        abiertas.push(JSON.parse(op.body).ruta);
        if (demora) await new Promise(r => setTimeout(r, demora));
        return si({ hilo: 'Faro', ruta: abiertas.at(-1), mensaje: '', hecho: 'ya estaba', maquina: '' });
    }
    if (op.method && op.method !== 'GET') return si({});
    if (ruta === '/config') return si({ bloques: [], atajos: [], dashboard: { orden: [], ocultas: [] }, columnas: {}, agrupar: {}, filtros: {}, iniciativas: { estados: ['en curso', 'terminada'] } });
    if (ruta === '/proyectos') return si(JSON.parse(JSON.stringify(PROYECTOS)));
    if (ruta === '/productos') return si(JSON.parse(JSON.stringify(PRODUCTOS)));
    if (ruta === '/hilos') return si({ sesion: 'telar', viva: true, aviso: '', hilos: JSON.parse(JSON.stringify(HILOS)) });
    return si({});
};

await build({
    stdin: { contents: `export { Dashboard } from './vistas/dashboard/panel'; export * as LP from './web/proyectos-lista'; export { modelo } from './modelo';
        export * as IH from './componentes/ir-hilo'; export * as HU from './vistas/dashboard/hilo-unidad'; export { I } from './web/iconos';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'error', loader: { '.css': 'text' },
});
const { Dashboard, LP, modelo, IH, HU, I } = require(outfile);
const dormir = (ms = 30) => new Promise(r => setTimeout(r, ms));
async function hasta(f, que) {
    for (let i = 0; i < 200; i++) { if (f()) return; await dormir(10); }
    assert.fail(`no llegó: ${que}`);
}

// ── 1. puras: el estado, y lo que dice el globo ──
const casos = [
    [{ hilo: 'Faro', vivo: true }, 'abierto', 'agente', 'ir a «Faro»'],
    [{ hilo: 'Faro', vivo: true, dormido: true }, 'dormido', 'tenue', 'ir a «Faro» (dormido)'],
    [{ hilo: 'Faro' }, 'cerrado', 'tenue', 'retomar «Faro» (cerrado)'],
    [{ hilo: 'Faro', archivado: true }, 'archivado', 'tenue', 'retomar «Faro» (archivado)'],
    [{ hilo: 'Faro', maquina: 'servidor' }, 'remoto', 'tenue', 'retomar «Faro» en servidor'],
    [{ hilo: 'Faro', vivo: true, maquina: 'servidor' }, 'remoto', 'remoto', 'ir a «Faro» en servidor'],
    [{ hilo: '' }, 'ninguno', 'apagado', 'abrir un hilo nuevo'],
];
for (const [h, estado, tono, dice] of casos) {
    const p = IH.senalHilo(h, { accion: 'x' });
    assert.deepEqual([IH.estadoHilo(h), p.icono, p.tono, p.ayuda], [estado, IH.ESTADO_HILO[estado].icono, tono, dice]);
}
assert.equal(new Set(Object.values(IH.ESTADO_HILO).map(x => x.icono)).size, 6, 'cada estado, su ícono');

// ── la página ──
modelo.hilos = JSON.parse(JSON.stringify(HILOS)); modelo.leido = true;
let raiz;
const q = s => raiz.querySelector(s);
const qs = s => [...raiz.querySelectorAll(s)];
const clic = el => { assert.ok(el, 'lo que se aprieta está'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
const ir = async (tipo, forma) => {
    clic(q(`#barra-dia > .pantalla-pestanas .pestana[data-valor="${tipo}"]`));
    await hasta(() => q('.proy-dos')?.dataset.vista === forma && q('.proy-dos .proy'), tipo);
};
const vista = x => clic(q(`#barra-dia > .pantalla-fila .pantalla-vista[data-valor="${x}"]`));
const icono = ruta => q(`.proy-dos .proy-lista [data-accion="proy-hilo"][data-valor="${ruta}"]`);
const visto = ruta => { const e = icono(ruta); return [e?.querySelector('.i')?.textContent, /tono-(\w+)/.exec(e?.className ?? '')?.[1], e?.title]; };
const elegida = () => [q('.proy-lista .activa')?.dataset.valor, q('#proy-det .det-cab')?.dataset.mismo];
raiz = document.createElement('div');
raiz.className = 'v-dia';
document.body.appendChild(raiz);
localStorage.clear();
LP.olvidar();
const d = new Dashboard();
d.donde = () => raiz;
modelo.cambio.event(() => d.proyectos.alCambiarHilos());  // como la página (navegador/app.ts)
await d.irAPestana('proyectos');
await hasta(() => q(`.proy[data-valor="${o('faro')}"]`), 'los proyectos');
await dormir(60);

// ── 2. cada estado, en la lista y en la tabla ──
const ESPERADO = {
    faro: [I.terminal, 'agente', 'ir a «Faro»'], molino: [I.luna, 'tenue', 'ir a «Molino» (dormido)'],
    huerto: [I.retomar, 'tenue', 'retomar «Huerto» (cerrado)'], imprenta: [I.archivar, 'tenue', 'retomar «Imprenta» (archivado)'],
    vivero: [I.remoto, 'tenue', 'retomar «Vivero» en servidor'], noria: [I.nuevo, 'apagado', 'abrir un hilo nuevo'],
};
for (const [x, dice] of Object.entries(ESPERADO)) assert.deepEqual(visto(o(x)), dice, `la lista: ${x}`);
assert.ok(icono(o('faro')).matches('.item-inicio > .item-ranura:last-child'), 'la última ranura, junto al nombre');
vista('tabla');
await hasta(() => q('.proy-dos.extendida'), 'la tabla');
for (const [x, dice] of Object.entries(ESPERADO)) assert.deepEqual(visto(o(x)), dice, `la tabla: ${x}`);
assert.ok(icono(o('faro')).matches('.tabla-marca > .item-ranura:last-child'), 'en su primera celda');

// ── 3. el clic: abre esa, una sola vez, y no la elige ──
for (const forma of ['tabla', 'lista']) {
    vista(forma);
    await hasta(() => !!q('.proy-dos.extendida') === (forma === 'tabla'), forma);
    const antes = elegida();
    abiertas.length = 0;
    demora = 40;
    clic(icono(o('huerto')).querySelector('.i'));
    clic(icono(o('huerto')));
    await dormir(90);
    assert.deepEqual(abiertas, [o('huerto')], `${forma}: un pedido, aunque se apriete dos veces`);
    assert.deepEqual(elegida(), antes, `${forma}: la fila no se elige`);
    clic(icono(o('huerto')));
    await dormir(90);
    assert.equal(abiertas.length, 2, 'ya abierta, se puede otra vez');
}
demora = 0;
// en el teléfono, donde un toque en la fila la elige
document.body.classList.add('angosto');
abiertas.length = 0;
let antes = elegida();
clic(icono(o('noria')).querySelector('.i'));
await hasta(() => abiertas.length === 1, 'el pedido');
assert.deepEqual([abiertas, elegida()], [[o('noria')], antes], 'en el teléfono, tampoco la elige');
document.body.classList.remove('angosto');
// el clic en la fila la sigue eligiendo
abiertas.length = 0;
clic(q(`.proy[data-valor="${o('noria')}"] [data-accion="proy-sel"]`));
await hasta(() => q('#proy-det .det-cab')?.dataset.mismo === o('noria'), 'su detalle');
assert.equal(abiertas.length, 0);

// ── 4. las otras formas, y el tablero ──
for (const [tipo, forma, ruta] of [['ventas', 'negocios', 'casa/ventas/riego'], ['interno', 'iniciativas', 'casa/interno/club'], ['vende', 'productos', 'casa/productos/vigia']]) {
    await ir(tipo, forma);
    for (const v of ['lista', 'tabla']) {
        if (!q(`#barra-dia > .pantalla-fila .pantalla-vista[data-valor="${v}"]`)) continue;
        vista(v);
        await hasta(() => !!q('.proy-dos.extendida') === (v === 'tabla') && icono(ruta), `${forma}, ${v}`);
        assert.deepEqual(visto(ruta), ESPERADO.noria, `${forma}, ${v}`);
        abiertas.length = 0;
        antes = elegida();
        clic(icono(ruta));
        await hasta(() => abiertas.length === 1, 'el pedido');
        assert.deepEqual([abiertas, elegida()], [[ruta], antes]);
        await dormir(20);
    }
}
await ir('obras', 'proyectos');
vista('tablero');
await hasta(() => q('#proyectos.tablero'), 'el tablero');
assert.deepEqual(visto(o('faro')), ESPERADO.faro, 'en su tarjeta');
abiertas.length = 0;
antes = elegida();
clic(icono(o('faro')));
await hasta(() => abiertas.length === 1, 'el pedido');
assert.deepEqual([abiertas, elegida()], [[o('faro')], antes], 'la tarjeta no se elige');
vista('lista');

// ── 5. una idea: se vincula a su archivo ──
await ir('~ideas', 'ideas');
assert.deepEqual(visto(IDEA), ESPERADO.noria);
antes = elegida();
abiertas.length = 0;
clic(icono(IDEA));
await hasta(() => abiertas.length === 1, 'el pedido');
assert.deepEqual([abiertas, elegida()], [[IDEA], antes], 'por su dirección, sin elegirla');
clic(q(`.proy-lista .proy[data-valor="${IDEA}"] [data-accion="proy-sel"]`));
await hasta(() => q('#proy-det .det-cab')?.dataset.mismo === IDEA, 'su detalle');
// su hilo se abrió: el ícono cambia con los hilos, sin releer, y la idea sigue elegida
HILOS = [...HILOS, hilo('I01 Alertas', ARCHIVO)];
await modelo.sondear();
await hasta(() => visto(IDEA)[2] === 'ir a «I01 Alertas»', 'su hilo');
assert.deepEqual(visto(IDEA).slice(0, 2), [I.terminal, 'agente']);
await dormir(60);
assert.equal(q('#proy-det .det-cab')?.dataset.mismo, IDEA, 'sigue elegida');
assert.match(q('#proy-pie [data-valor="hilo"]')?.textContent ?? '', /ir a su hilo/, 'y su pie');

// ── 6. los hilos cambian: las filas, también ──
await ir('obras', 'proyectos');
HILOS = [hilo('Faro', o('faro'), { dormido: { desde: '2026-12-01T10:00:00' } }), hilo('Molino', o('molino')), hilo('Huerto', o('huerto'), { vivo: false, archivado: true }), hilo('Noria', o('noria'))];
await modelo.sondear();
await hasta(() => visto(o('noria'))[0] === I.terminal, 'el que se abrió');
assert.deepEqual(['faro', 'molino', 'huerto', 'vivero'].map(x => visto(o(x))[2]),
    ['ir a «Faro» (dormido)', 'ir a «Molino»', 'retomar «Huerto» (archivado)', 'retomar «Vivero» en servidor'], 'cada una con el suyo; el de otra máquina, como lo dijo telar');
// la columna «hilo» dice lo mismo
assert.equal(HU.diceHilo({ hilo: 'Faro', vivo: false, hilo_archivado: true }), 'Faro (archivado)');

console.log('ir-hilo: ok');
process.exit(0);
