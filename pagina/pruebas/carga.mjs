// Prueba de la hoja «contexto» de la barra de la derecha (web/carga.ts, dentro de web/lado.ts): lo que carga el
// contexto del hilo que se ve, y lo que dice cada cosa. Con un DOM (happy-dom) y una API de mentira con una
// conversación inventada (`/api/contexto` y `/api/contexto/pieza`; nada sale):
//
// · el resumen de arriba se queda (el total, desde cuándo, sus partes), y debajo una fila de pestañas: «todo» (la vista
//   por grupo de siempre) y una por clase de cosa que tenga algo, con su ícono y su peso de ahora;
// · una clase con una sola cosa (la memoria) muestra su texto directo, pedido al abrirla con sus piezas, y nada más;
// · una con varias (lo leído) es una lista: cada fila se despliega con su texto, y el archivo conserva su clic al visor;
// · un texto largo llega de a trozos: «faltan N caracteres · traer más» pide lo que sigue con `desde`;
// · lo que no está en la conversación (los esquemas de las herramientas, lo deducido) dice «sin contenido disponible»,
//   con por qué, y no pide nada; el de sistema, si se guardó, su texto con la nota de lo que falta;
// · un clic en una parte del total vuelve a «todo» con ese grupo abierto;
// · el texto va en un <pre> con su propio desplazamiento (marco.css: la letra de la casa, sus saltos, sin pasarse).
//
// Corre en Node: npm run prueba:carga
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(aqui, '..', 'src');
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'carga-')), 'carga.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'Node', 'Event',
    'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'CustomEvent', 'getComputedStyle', 'requestAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'FocusEvent'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });

// ── la conversación inventada: su resumen, y el texto de cada pieza ──
const CASA = '/casa/ana', CARPETA = `${CASA}/faro`;
const it = (grupo, clase, nombre, tokens, o = {}) => ({ grupo, clase, nombre, veces: 1, tokens, caracteres: tokens * 3, ...o });
const RESUMEN = {
    hilo: 'Faro', maquina: '', agente: 'claude-code', conversacion: 'cccccccc-1111', carpeta: CARPETA, casa: CASA,
    desde: { que: 'inicio', hora: '2026-10-01T12:00:00Z' }, compactaciones: 0, total: 30000, medido: true, hora: '', modelo: '',
    al_empezar: 20000, caracteres_por_token: 2.6, truncado: false,
    grupos: [
        { clave: 'claude', nombre: 'Claude Code', para: '…', cuantos: 1, tokens: 14000 },
        { clave: 'inicio', nombre: 'al empezar', para: '…', cuantos: 2, tokens: 4000 },
        { clave: 'carpetas', nombre: 'al entrar a carpetas', para: '…', cuantos: 0, tokens: 0 },
        { clave: 'leido', nombre: 'lo que leyó', para: '…', cuantos: 2, tokens: 9000 },
        { clave: 'repetido', nombre: 'lo que se repite', para: '…', cuantos: 0, tokens: 0 },
        { clave: 'hilos', nombre: 'de otros hilos', para: '…', cuantos: 0, tokens: 0 },
        { clave: 'conversacion', nombre: 'la conversación', para: '…', cuantos: 1, tokens: 3000 },
    ],
    items: [
        it('claude', 'sistema', 'sus instrucciones de sistema y sus herramientas', 14000, { deducido: true }),
        it('inicio', 'claude_md', `${CARPETA}/CLAUDE.md`, 1000, { ruta: `${CARPETA}/CLAUDE.md`, piezas: ['100.f0'] }),
        it('inicio', 'memoria', `${CASA}/.claude/memoria/MEMORY.md`, 3000, { ruta: `${CASA}/.claude/memoria/MEMORY.md`, piezas: ['100.f1'] }),
        it('leido', 'archivo', `${CARPETA}/README.md`, 8000, { ruta: `${CARPETA}/README.md`, piezas: ['900.c0'], vias: ['Read'] }),
        it('leido', 'busqueda', `grep «acta» en ${CARPETA}`, 1000, { piezas: ['1200.c1'] }),
        it('conversacion', 'resto', 'el razonamiento y lo que no se alcanza a estimar', 3000, { deducido: true }),
    ],
};
const TEXTOS = {
    '100.f0': 'las reglas de Faro\n\tcon una tabulación',
    '100.f1': '# Memoria\n- un recuerdo inventado',
    '900.c0': '1→' + 'a'.repeat(25000),
    '1200.c1': 'README.md:3',
};

const pedidos = [];
const dormir = ms => new Promise(r => setTimeout(r, ms));
globalThis.fetch = async url => {
    const u = new URL(String(url), 'http://localhost');
    pedidos.push({ ruta: u.pathname, q: Object.fromEntries(u.searchParams) });
    const json = (d, status = 200) => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d) });
    if (u.pathname === '/api/contexto') return json(RESUMEN);
    if (u.pathname === '/api/contexto/pieza') {
        const piezas = u.searchParams.get('pieza').split(',');
        const entero = piezas.map(p => TEXTOS[p]).join('\n');
        const desde = Number(u.searchParams.get('desde') ?? 0), tope = 20000;
        const texto = entero.slice(desde, desde + tope);
        return json({ hilo: 'Faro', maquina: '', conversacion: u.searchParams.get('conversacion'), texto, caracteres: entero.length, desde,
            falta: entero.length - desde - texto.length, partes: piezas.length });
    }
    return json({ detail: 'aquí no' }, 404);
};

await build({
    stdin: { contents: `export * as C from './web/carga'; export * as L from './web/lado'; export * as PW from './web/pestanas';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { C, L, PW } = require(outfile);
const clic = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const piezasPedidas = () => pedidos.filter(p => p.ruta === '/api/contexto/pieza');

const barra = document.createElement('aside');
barra.id = 'lado';
document.body.appendChild(barra);
PW.atender(document);
L.montar();
await L.mostrar('Faro', true);
await dormir(30);
clic(barra.querySelector('.lado-cabeza .pestana[data-valor="contexto"]'));
await dormir(30);
const hoja = () => barra.querySelector('#lado .carga');
const pestana = v => hoja().querySelector(`.carga-pestanas .pestana[data-valor="${v}"]`);

// ── el resumen se queda, y debajo las pestañas: «todo» y una por clase que tenga algo, en orden, con su peso ──
assert.match(hoja().querySelector('.carga-total').textContent, /30 k tokens ahora/);
assert.ok(hoja().querySelector('.partes'), 'las partes del total');
assert.deepEqual([...hoja().querySelectorAll('.carga-pestanas .pestana')].map(p => p.dataset.valor),
    ['todo', 'claude_md', 'memoria', 'leido', 'claude', 'conversacion']);
assert.equal(pestana('memoria').querySelector('.pestana-nombre').textContent, 'memoria');
assert.equal(pestana('memoria').querySelector('.pestana-cuenta').textContent, '3,0 k', 'su peso');
assert.equal(pestana('leido').querySelector('.pestana-nombre').textContent, 'leídos');
assert.ok(pestana('todo').classList.contains('si'), 'abre en «todo»');
assert.ok(hoja().querySelector('.carga-grupo'), '«todo»: una fila por grupo');
assert.equal(piezasPedidas().length, 0, 'el resumen no pide ningún texto');

// ── una clase con una sola cosa: su texto directo ──
clic(pestana('memoria'));
assert.ok(pestana('memoria').classList.contains('si'));
assert.match(hoja().textContent, /leyendo lo que vio/);
await dormir(30);
assert.deepEqual(piezasPedidas().at(-1).q, { hilo: 'Faro', conversacion: 'cccccccc-1111', pieza: '100.f1' });
let pre = hoja().querySelector('.carga-cuerpo.sola pre.carga-texto');
assert.equal(pre.textContent, '# Memoria\n- un recuerdo inventado', 'lo que vio el modelo, con sus saltos de línea');
assert.equal(hoja().querySelectorAll('.carga-lista .item').length, 1, 'una sola fila: la cosa');
assert.ok(!hoja().querySelector('.carga-grupo'), 'sin los grupos de «todo»');

// ── una con varias: una lista que se despliega, y el archivo con su clic al visor ──
clic(pestana('leido'));
let filas = [...hoja().querySelectorAll('.carga-lista > .item')];
assert.deepEqual(filas.map(f => f.querySelector('.item-titulo').textContent), ['README.md', `grep «acta» en ${CARPETA}`]);
assert.ok(!hoja().querySelector('pre'), 'plegadas: sin texto');
assert.equal(filas[0].dataset.accion, 'carga-cosa');
assert.equal(filas[0].querySelector('.item-accion').dataset.accion, 'carga-abrir', 'el archivo se abre en el visor');
assert.equal(filas[0].querySelector('.item-accion').dataset.ruta, `${CARPETA}/README.md`);
assert.equal(filas[1].querySelector('.item-accion'), null, 'una búsqueda no es un archivo');
const antes = piezasPedidas().length;
clic(filas[0]);
await dormir(30);
pre = hoja().querySelector('.carga-cuerpo pre.carga-texto');
assert.equal(pre.textContent.length, 20000 + 1, 'el primer trozo y su «…»');
assert.ok(pre.textContent.endsWith('…'));
const mas = hoja().querySelector('.carga-mas');
assert.match(mas.textContent, /faltan 5\.002 caracteres de 25\.002 · traer más/);
clic(mas);
await dormir(30);
assert.equal(piezasPedidas().at(-1).q.desde, '20000', 'lo que sigue, desde donde quedó');
assert.equal(piezasPedidas().length, antes + 2);
pre = hoja().querySelector('.carga-cuerpo pre.carga-texto');
assert.equal(pre.textContent, '1→' + 'a'.repeat(25000), 'entero, sin «…»');
assert.equal(hoja().querySelector('.carga-mas'), null);
// plegarlo y volver a abrirlo no lo pide de nuevo
clic(hoja().querySelector('.carga-lista > .item'));
assert.ok(!hoja().querySelector('pre'));
clic(hoja().querySelector('.carga-lista > .item'));
assert.equal(piezasPedidas().length, antes + 2, 'ya estaba');

// ── lo que no está en la conversación: «sin contenido disponible», con por qué, y no pide nada ──
clic(pestana('claude'));
assert.match(hoja().querySelector('.carga-sin').textContent,
    /sin contenido disponible: el prompt base de Claude Code y los esquemas de sus herramientas no se guardan en la conversación/);
clic(pestana('conversacion'));
assert.match(hoja().querySelector('.carga-sin').textContent, /sin contenido disponible: es lo que el modelo midió y no se anotó/);
assert.equal(piezasPedidas().length, antes + 2);

// ── un clic en una parte del total: a «todo», con ese grupo abierto ──
clic(hoja().querySelector('.partes [data-id="leido"]') ?? hoja().querySelector('.partes [data-accion="carga-grupo"]'));
assert.ok(pestana('todo').classList.contains('si'));
assert.ok(hoja().querySelectorAll('.carga-lista .item:not(.carga-grupo)').length > 0, 'el grupo, abierto');

// ── la vista sin pedir nada (la del catálogo) ──
{
    const s = C.nuevoEstado();
    s.datos = RESUMEN; s.pestana = 'claude_md';
    s.textos.set('100.f0', { texto: TEXTOS['100.f0'], falta: 0, caracteres: TEXTOS['100.f0'].length });
    const h = C.vista(s);
    assert.match(h, /las reglas de Faro\n\tcon una tabulación/);
    assert.match(C.vista({ ...C.nuevoEstado(), falla: 'no hay' }), /no hay/);
}

// ── lo que dibuja marco.css: el texto en la letra de la casa, con sus saltos, sin pasarse del ancho, con su propio
//    desplazamiento ──
{
    const css = readFileSync(path.join(aqui, '..', 'media', 'css', 'marco.css'), 'utf8');
    const regla = css.slice(css.indexOf('& .carga-texto {'), css.indexOf('}', css.indexOf('& .carga-texto {')));
    for (const x of ['font-family: var(--letra)', 'white-space: pre-wrap', 'overflow-wrap: anywhere', 'overflow: auto', 'max-height:'])
        assert.ok(regla.includes(x), `.carga-texto: ${x}`);
}

console.log('carga: ok');
process.exit(0);
