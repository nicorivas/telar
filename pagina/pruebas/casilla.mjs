// Prueba de una tarea que es una casilla de un documento, del lado de la página (src/cli.ts): la fila que sale de su
// objeto, si una dirección es la de una casilla o la de una tarea con su archivo, completarla y asignarla por su dirección
// con el texto que se vio, y llevar una tarea a su hilo. Con un fetch de mentira: nada sale.
// Corre en Node: npm run prueba:casilla
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'casilla-')), 'cli.cjs');
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
await build({ entryPoints: [path.join(aqui, '..', 'src', 'cli.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning' });
const cli = require(salida);

const pedidos = [];
let contesta = {};
globalThis.fetch = async (url, init = {}) => {
    pedidos.push({ url: String(url), metodo: init.method ?? 'GET', cuerpo: init.body ? JSON.parse(init.body) : undefined });
    return new Response(JSON.stringify(contesta), { status: contesta.detail ? 409 : 200, headers: { 'Content-Type': 'application/json' } });
};

const CASILLA = { direccion: 'tarea:c-1a2b3c', tipo: 'tarea', id: 'c-1a2b3c', titulo: 'ajustar el giro', estado: 'activa',
    campos: { lugar: 'casilla', proyecto: 'casa/faro', documento: 'casa/faro/README.md', ref: 'casa/faro:c-1a2b3c', vence: '2026-10-20',
        dueno: 'Leo Ruiz', dueno_de: 'linea', mundo: 'trabajo' }, enlaces: ['proyecto:casa/faro', 'hilo:Faro%20Norte'],
    sin: { historia: 'sin historia: es una casilla' } };
const SIN_ID = { ...CASILLA, direccion: 'tarea:casa/faro:2', titulo: 'medir el alcance', enlaces: ['proyecto:casa/faro'],
    campos: { lugar: 'casilla', proyecto: 'casa/faro', documento: 'casa/faro/README.md', ref: 'casa/faro:2', por_lugar: true, en_curso: true } };

// 1. las de todos los documentos, como filas del día
{
    contesta = { tipo: 'tarea', objetos: [CASILLA, SIN_ID], fallas: [] };
    const r = await cli.pendientesRepo();
    assert.deepEqual(pedidos.at(-1), { url: '/api/objetos/tarea:?lugar=casilla', metodo: 'GET', cuerpo: undefined });
    const [a, b] = r.datos.pendientes;
    assert.deepEqual([a.texto, a.ref, a.direccion, a.hilo, a.ruta, a.cuando, a.dueno, a.dueno_de, a.mundo, a.hecho, a.proveedor],
        ['ajustar el giro', 'casa/faro:c-1a2b3c', 'tarea:c-1a2b3c', 'Faro Norte', 'casa/faro', '2026-10-20T00:00', 'Leo Ruiz', 'linea', 'trabajo', false, '']);
    assert.deepEqual([b.direccion, b.en_curso, b.cuando, b.hilo, 'mundo' in b], ['', true, null, '', false],
        'sin id no tiene una dirección que guardar; sin [mundos], sin mundo');
}

// 2. una casilla no es una tarea con su archivo, aunque las dos sean `tarea:`
assert.deepEqual(['tarea:c-1a2b3c', 'tarea:casa/faro:2', 'pendiente:c-1a2b3c', 'tarea:c-1a2b3c@servidor', 'tarea:T84', 'tarea:T84@servidor', 'tarea:c-corto', 'hilo:c-1a2b3c']
    .map(cli.esCasilla), [true, true, true, true, false, false, false, false]);

// 3. completarla y asignarla: por su dirección, con el texto que se vio
{
    const quedo = { ref: 'casa/faro:2', archivo: '/x/casa/faro/README.md', relativa: 'casa/faro/README.md', linea: 12, hecho: 'marcada hecha' };
    contesta = { direccion: 'tarea:casa/faro:2', accion: 'completar', resultado: quedo };
    assert.deepEqual((await cli.completarCasilla('casa/faro:2', 'medir el alcance')).datos, quedo);
    assert.deepEqual(pedidos.at(-1), { url: '/api/objetos/tarea:casa/faro:2/acciones/completar', metodo: 'POST', cuerpo: { params: { esperado: 'medir el alcance' } } });
    await cli.asignarCasilla('casa/faro:2', 'medir el alcance', 'Ana Pérez');
    assert.deepEqual(pedidos.at(-1).cuerpo, { params: { esperado: 'medir el alcance', persona: 'Ana Pérez' } });
    contesta = { detail: 'ya no dice eso' };
    const r = await cli.completarCasilla('casa/faro:2', 'otra cosa');
    assert.deepEqual([r.datos, r.error, r.estado], [undefined, 'ya no dice eso', 409]);
}

// 4. llevar una tarea a su hilo: escrita y sin mandar, con la fila que se tiene o con su ref
{
    contesta = { destino: 'Faro', como: 'escrito', prompt: '…' };
    assert.equal((await cli.llevarTarea('T84', true, 'tareas')).datos.destino, 'Faro');
    assert.deepEqual(pedidos.at(-1), { url: '/api/actuar', metodo: 'POST', cuerpo: { direccion: '', fila: { ref: 'T84', proveedor: 'tareas' }, nuevo: true, escribir: true } });
}

// 5. el id de otra fuente, con lo que sea, llega escapado como una dirección
{
    contesta = { titulo: 'x' };
    await cli.tarea('2026-10-05 lectura', 'lecturas');
    assert.equal(pedidos.at(-1).url, '/api/objetos/tarea:2026-10-05%2520lectura/ficha?proveedor=lecturas');
}

console.log('casilla: bien');
