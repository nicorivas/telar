// Prueba de crear una tarea desde la página (web/tarea-nueva.ts) en un repositorio que exige decir quién la tiene y qué la
// cierra (`rige: true`), con un DOM (happy-dom) y una API de mentira que contesta como telar.servicios.exigir:
// · si no se exige nada, un pedido y ninguna pregunta;
// · si se exige, se pregunta quién la tiene, lo que pide esa fila y qué la cierra, y se pide otra vez con eso;
// · un campo vacío no pasa; cancelar en cualquier paso no crea nada; si lo contestado no sirve, se pregunta otra vez;
// · otro error (un 409) vuelve tal cual.
// Corre en Node: npm run prueba:tarea-nueva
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'tarea-nueva-')), 'x.cjs');
await build({ stdin: { contents: "export { crearTarea } from './web/tarea-nueva';", resolveDir: src, loader: 'ts' }, bundle: true, platform: 'node',
    format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'empty' } });

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'localStorage', 'sessionStorage', 'Event', 'KeyboardEvent', 'MouseEvent', 'HTMLElement', 'HTMLInputElement',
    'HTMLTextAreaElement', 'HTMLDialogElement', 'Element', 'Node', 'getComputedStyle', 'innerWidth', 'innerHeight', 'CSS'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.requestAnimationFrame ??= f => setTimeout(f);
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });

const pedidos = [];
let contesta = () => [200, { objeto: { id: 'far-3f9a', titulo: 'x' } }];
globalThis.fetch = async (url, o = {}) => {
    const { params } = JSON.parse(o.body);
    pedidos.push(params);
    const [status, datos] = contesta(params);
    return new Response(JSON.stringify(datos), { status, headers: { 'content-type': 'application/json' } });
};
const EXIGE = { repo: 'obras', dice: 'falta quien_la_tiene y cierra_cuando', persona: 'ana', solo_con_impedimento: ['Ana Pérez', 'Mar Soto'],
    impedimentos: { acceso: 'un inicio de sesión', firma: 'su firma', pago: 'dinero' } };
const exigente = p => p.quien_la_tiene && p.cierra_cuando ? [200, { objeto: { id: 'far-3f9a', titulo: p.titulo } }] : [422, { detail: 'no se creó', falta: [], exige: EXIGE }];
const { crearTarea } = require(outfile);
const dormir = (ms = 5) => new Promise(r => setTimeout(r, ms));
const abierta = async () => { for (let i = 0; i < 100; i++) { const d = document.querySelector('dialog[open]'); if (d) return d; await dormir(); } throw new Error('no se abrió ninguna ventana'); };
const cerrada = async d => { for (let i = 0; i < 100 && d.isConnected && d.open; i++) await dormir(); };
const elegir = async texto => {
    const d = await abierta();
    const f = [...d.querySelectorAll('.item[data-k]')].find(x => x.textContent.includes(texto));
    assert.ok(f, `«${texto}» no está en: ${d.textContent}`);
    f.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
    await cerrada(d);
};
const escribir = async (texto, dice) => {
    const d = await abierta();
    if (dice) assert.match(d.textContent, dice);
    const inp = d.querySelector('input');
    const antes = inp.value;
    if (texto !== null) inp.value = texto;
    inp.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await cerrada(d);
    return antes;
};
const cancelar = async () => {
    const d = await abierta();
    d.dispatchEvent(new w.Event('cancel', { cancelable: true }));
    await cerrada(d);
};
const P = { titulo: 'Pedir los datos', proyecto: 'obras/proyectos/faro' };
const con = async (pasos, respuesta = exigente) => { contesta = respuesta; pedidos.length = 0; const r = crearTarea(P); await pasos(); return await r; };

// sin exigir: un pedido, tal cual
{
    const r = await con(async () => {}, () => [200, { objeto: { id: 'T9', titulo: 'x' } }]);
    assert.equal(r.datos.id, 'T9');
    assert.deepEqual(pedidos, [P]);
    assert.equal(document.querySelector('dialog[open]'), null);
}
// cada fila, con lo que pide
const cierra = () => escribir('llegaron los datos', /qué la cierra/);
const FILAS = [
    [async () => { await elegir('un agente'); await escribir('Faro', /quién la hace/); await cierra(); }, { quien_la_tiene: 'agente', dueno: 'Faro' }],
    [async () => { await elegir('un agente no puede'); await elegir('firma'); await escribir('la notaría', /firma/);
        assert.equal(await escribir(null, /quién la hace/), 'ana', 'parte con la persona'); await cierra(); },
    { quien_la_tiene: 'persona', impedimento: 'firma · la notaría', dueno: 'ana' }],
    [async () => { await elegir('alguien del equipo'); await escribir('Leo Ruiz', /si es Ana Pérez o Mar Soto, di mejor/); await cierra(); }, { quien_la_tiene: 'persona', dueno: 'Leo Ruiz' }],
    [async () => { await elegir('alguien de afuera'); await escribir('El municipio', /a quién se espera/); await cierra(); }, { quien_la_tiene: 'tercero', espera: 'El municipio' }],
    [async () => { await elegir('nadie por ahora'); await cierra(); }, { quien_la_tiene: 'nadie', estado: 'algun-dia' }],
    [async () => { await elegir('hasta que se cierre otra'); await escribir('la otra'); await escribir('far-3f9a', /el código de una tarea/); await cierra(); },
        { quien_la_tiene: 'nadie', espera: 'tarea:far-3f9a' }],
];
for (const [pasos, campos] of FILAS) {
    const r = await con(pasos);
    assert.equal(r.datos.id, 'far-3f9a');
    assert.deepEqual(pedidos, [P, { ...P, ...campos, cierra_cuando: 'llegaron los datos' }]);
}
// vacío no pasa: lo dice y sigue ahí
await con(async () => { await elegir('un agente'); await escribir('  '); await escribir('Faro', /falta el nombre/); await cierra(); });
assert.equal(pedidos.length, 2);
// cancelar, al principio o al final, no crea nada
for (const pasos of [cancelar, async () => { await elegir('nadie por ahora'); await cancelar(); }]) {
    assert.equal(await con(pasos), undefined);
    assert.equal(pedidos.length, 1);
}
// lo contestado no sirvió: se pregunta otra vez, con lo que se había escrito
{
    let n = 0;
    const r = await con(async () => {
        await elegir('un agente'); await escribir('ana'); await cierra();
        await elegir('un agente');
        assert.equal(await escribir('Faro'), 'ana');
        assert.equal(await escribir(null), 'llegaron los datos');
    }, p => ++n < 3 ? [422, { detail: 'x', exige: { ...EXIGE, dice: 'es una persona' } }] : exigente(p));
    assert.deepEqual([r.datos.id, pedidos.length, pedidos[2].dueno], ['far-3f9a', 3, 'Faro']);
}
// otro error vuelve tal cual
{
    const r = await con(async () => {}, () => [409, { detail: 'no hay dónde' }]);
    assert.deepEqual([r.error, r.datos], ['no hay dónde', undefined]);
}
console.log('tarea-nueva: ok');
process.exit(0);
