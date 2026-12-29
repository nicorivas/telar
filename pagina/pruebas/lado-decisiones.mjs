// Prueba de la hoja «decisiones» de la barra de la derecha (web/decisiones-hilo.ts), en Node y sin página:
//
// · está solo si el hilo espera por una decisión (lo dice su bandeja), y su cuenta;
// · es la lista de la pestaña «decisiones» del dashboard (componentes/decisiones.ts, `abiertas`, con las líneas de
//   `filaDecision`), filtrada a las que planteó el hilo o su agente (el campo `de`), sin recorrerlas todas desde la cabecera;
// · si el dashboard no leyó lo que espera, lo pide una vez; un clic en una línea va al dashboard, con su acción y su valor.
// Corre en Node: npm run prueba:lado-decisiones
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'lado-decisiones-')), 'd.cjs');
await build({ stdin: { contents: `export * from './src/web/decisiones-hilo'; export { abiertas } from './src/componentes/decisiones';`,
    resolveDir: path.join(aqui, '..'), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
const D = require(outfile);

const linea = (id, titulo, de) => ({ id, titulo, de, porque: { texto: 'hace 3 h' } });
const todas = [linea('pregunta:a', '¿De qué color va la puerta?', 'Faro'), linea('pregunta:b', '¿Y la escalera?', 'Faro@servidor'),
    linea('pregunta:c', '¿Con qué cifras?', 'oficina'), linea('pregunta:d', '¿Otra cosa?', 'Molino'), linea('pregunta:e', '¿Con espacio?', 'Un%20hilo')];
let lista, leidas = 0, repintadas = 0, avisar;
const clics = [];
D.usar({ decisiones: () => lista, leer: async () => { leidas++; lista = todas; }, accion: (a, v) => clics.push([a, v]), alCambiar: f => { avisar = f; } },
    () => { repintadas++; });

// quién la plantea
const h = { nombre: 'Faro', agente: '' };
assert.deepEqual(todas.filter(d => D.esSuya(d, h)).map(d => d.id), ['pregunta:a', 'pregunta:b'], 'el hilo, aunque venga con su máquina');
assert.ok(D.esSuya(todas[2], { nombre: 'Oficina', agente: 'oficina' }), 'la de su agente');
assert.ok(D.esSuya(todas[4], { nombre: 'Un hilo', agente: '' }), 'un nombre con espacios');

// está solo si espera por una decisión
D.poner('Faro', 'Faro', '', { estado: 'quieto', por: [] });
assert.equal(D.hay(), false);
assert.equal(D.poner('Faro', 'Faro', '', { estado: 'espera', por: ['decision'], decisiones: [{ direccion: 'pregunta:a', titulo: 'x', sobre: '', vence: '' }] }), true);
assert.equal(D.hay(), true);
assert.equal(D.cuantas(), 1, 'sin la lista, lo que dice la bandeja');

// sin leer, la pide una vez
assert.match(D.html(), /leyendo/);
D.alMostrar(); D.alMostrar();
await new Promise(r => setTimeout(r, 0));
assert.equal(leidas, 1, 'una sola vez');
assert.ok(repintadas >= 1);
D.alMostrar();
assert.equal(leidas, 1, 'ya leída: no se pide de nuevo');

// la lista de la pestaña, con las suyas
assert.equal(D.cuantas(), 2, 'con la lista, las suyas');
const hoja = D.html();
assert.equal(hoja, `<div class="tactica dec">${D.abiertas(todas.slice(0, 2), { vacia: 'nada por decidir de este hilo' })}</div>`, 'el mismo componente');
assert.equal(hoja.match(/data-accion="tactica-contestar"/g)?.length, 2, 'las mismas líneas: un clic abre «Contestar»');
assert.ok(!hoja.includes('tactica-via'), 'sin recorrerlas todas desde la cabecera');
assert.ok(!hoja.includes('¿Otra cosa?'));

// un clic, al dashboard
const el = { closest: () => ({ dataset: { accion: 'tactica-contestar', valor: 'pregunta:a' } }) };
assert.equal(D.atender({ type: 'click', target: el, stopPropagation() {} }), true);
assert.deepEqual(clics, [['tactica-contestar', 'pregunta:a']]);

// cuando lo que espera cambia, se redibuja
const antes = repintadas;
avisar();
assert.equal(repintadas, antes + 1);

console.log('prueba:lado-decisiones ok');
