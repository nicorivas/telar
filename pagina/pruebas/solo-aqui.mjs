// Prueba del aviso «se guardó solo en esta máquina» (src/web/solo-aqui.ts): lo que se hizo en la página y no subió, dicho donde
// se confirman las acciones. Con la API de mentira (fetch) y el reloj de mentira: las marcas de la cabecera `X-Telar-Commits`,
// cuándo se pregunta y cuándo se deja de preguntar, lo que se dice de una y de varias, y lo que no se dice (lo que subió).
// Corre en Node: npm run prueba:solo-aqui
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const require = createRequire(import.meta.url);
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'solo-aqui-')), 'solo-aqui.cjs');
await build({
    stdin: { contents: "export * as S from './web/solo-aqui'; export * as cli from './cli';", resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning',
});
const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'Element', 'HTMLElement', 'Node', 'Event']) globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
const { S, cli } = require(outfile);

// ── la API de mentira: cada pedido que cambia algo lanza las marcas de `lanza`; GET /commits da lo que ya terminó ──
let lanza = [], preguntas = [];
const terminados = {};
globalThis.fetch = async (url, o = {}) => {
    const cabeceras = new Headers();
    let cuerpo = {};
    if (String(url).startsWith('/api/commits')) {
        const marcas = new URL(url, 'http://localhost').searchParams.get('marcas').split(',');
        preguntas.push(marcas);
        cuerpo = { commits: Object.fromEntries(marcas.filter(m => terminados[m]).map(m => [m, terminados[m]])) };
    } else if (o.method !== 'GET' && lanza.length) cabeceras.set('X-Telar-Commits', lanza.join(','));
    return { ok: true, status: 200, headers: cabeceras, json: async () => cuerpo };
};
mock.timers.enable({ apis: ['setTimeout', 'Date'] });
const vaciar = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const pasar = async ms => { mock.timers.tick(ms); await vaciar(); };
const avisos = () => [...document.querySelectorAll('.web-aviso')];
const hacer = async (...marcas) => { lanza = marcas; await cli.accionObjeto('tarea:T84', 'completar', {}); await vaciar(); lanza = []; };
const solo = (que, motivo) => ({ estado: 'choque', subido: false, solo_aqui: true, que, motivo });

S.vigilar();

// 1. subió: se pregunta una vez, y no se dice nada
terminados.a1 = { estado: 'subido', subido: true, solo_aqui: false, que: 'T84 completar', motivo: '' };
await hacer('a1');
assert.equal(preguntas.length, 0, 'al tiro no: el commit recién parte');
await pasar(S.ESPERAS[0]);
assert.deepEqual(preguntas, [['a1']]);
assert.equal(avisos().length, 0);
await pasar(200000);
assert.equal(preguntas.length, 1, 'una que terminó no se vuelve a preguntar');

// 2. no subió: se dice qué, que quedó solo aquí y por qué, en un aviso de los de la casa
await hacer('b1');
await pasar(S.ESPERAS[0]);
assert.equal(avisos().length, 0, 'en curso: nada todavía');
terminados.b1 = solo('T84 completar', 'choca con lo de arriba en tareas/T84.md');
await pasar(S.ESPERAS[1]);
assert.equal(avisos().length, 1);
assert.equal(avisos()[0].textContent, 'T84 completar: se guardó solo en esta máquina\nchoca con lo de arriba en tareas/T84.md');
assert.ok(avisos()[0].classList.contains('aviso'));

// 3. otra que no sube, con el aviso a la vista: es el mismo, que las cuenta, y el motivo repetido va una vez
terminados.b2 = solo('faro retirada', 'choca con lo de arriba en tareas/T84.md');
terminados.b3 = solo('T9 posponer', 'no pude traer lo de arriba (¿sin red?)');
await hacer('b2', 'b3');
await pasar(S.ESPERAS[0]);
assert.equal(avisos().length, 1);
assert.equal(avisos()[0].textContent,
    '3 cambios: se guardaron solo en esta máquina\nchoca con lo de arriba en tareas/T84.md\nno pude traer lo de arriba (¿sin red?)');
// se va solo, y la siguiente parte de cero
await pasar(S.SE_VE + 10);
assert.equal(avisos().length, 0);
terminados.b4 = solo('T10 asignar', 'su rama no tiene una de arriba');
await hacer('b4');
await pasar(S.ESPERAS[0]);
assert.match(avisos()[0].textContent, /^T10 asignar: se guardó solo en esta máquina/);
await pasar(S.SE_VE + 10);

// 4. una que nunca termina (se deshizo, se cayó telar): se deja de preguntar
preguntas = [];
await hacer('c1');
for (const ms of S.ESPERAS) await pasar(ms);
assert.equal(preguntas.length, S.ESPERAS.length);
await pasar(600000);
assert.equal(preguntas.length, S.ESPERAS.length);

// 5. una acción nueva no espera el turno largo de la vieja, y una sola pregunta va por las dos
preguntas = [];
await hacer('d1');
for (const ms of S.ESPERAS.slice(0, 5)) await pasar(ms);
preguntas = [];
await hacer('d2');
await pasar(S.ESPERAS[0]);
assert.deepEqual(preguntas, [['d1', 'd2']]);

// 6. donde telar no sube al tiro (un repositorio de equipo): una vez por visita y por repositorio. Uno que falla ahí, siempre
await pasar(600000);
const equipo = (que, repo) => ({ estado: 'commiteado', subido: false, solo_aqui: true, que, motivo: 'telar no sube solo en ese repositorio', repo, una_vez: true });
Object.assign(terminados, { e1: equipo('T1 completar', 'equipo'), e2: equipo('T2 completar', 'equipo'), e3: equipo('T3 completar', 'otro'),
    e4: { ...solo('T4 completar', 'lo rechazó el pre-push del repositorio'), repo: 'equipo', una_vez: false } });
for (const [marca, dice] of [['e1', /^T1 completar: .*\ntelar no sube solo en ese repositorio \(en equipo se avisa una vez\)$/], ['e2', null], ['e3', /^T3/], ['e4', /pre-push/]]) {
    await hacer(marca);
    await pasar(S.ESPERAS[0]);
    assert.equal(avisos().length, dice ? 1 : 0, marca);
    if (dice) assert.match(avisos()[0].textContent, dice);
    await pasar(S.SE_VE + 10);
}

console.log('solo-aqui: ok');
