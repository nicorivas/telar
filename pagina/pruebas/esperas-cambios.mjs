// Prueba de lo que espera, al día con las decisiones (src/web/esperas-cambios.ts): la lista se relee cuando sube el número de
// `preguntas` de esta máquina (lo numera aquí un pull que trajo una decisión de otra, o una escrita aquí), una vez por tanda,
// y no con el número de otra máquina (`preguntas@servidor`), que llega antes que el archivo.
// Corre en Node: npm run prueba:esperas-cambios
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'esperas-cambios-')), 'esperas-cambios.cjs');
await build({ stdin: { contents: "export * from './web/esperas-cambios'; export * as C from './web/cambios';", resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
const E = require(outfile);
const C = E.C;
globalThis.document = { hidden: false };
const tanda = () => new Promise(r => setTimeout(r, C.JUNTAR + 30));

assert.deepEqual(E.DE_LAS_ESPERAS, ['preguntas']);

// como Táctica: lee lo que espera con los números de la cabecera de `GET /esperas`
let leido, lecturas = 0;
const leer = async () => { lecturas++; leido = C.soloDe(C.deTodo(), 'preguntas'); };
C.ver({ preguntas: { n: 3, serie: 'a' }, tareas: { n: 10, serie: 't' } });
const dejar = E.seguirEsperas(() => leido, leer);

// 1. antes de la primera lectura no se pide nada: la primera lo trae
C.ver(C.deAviso('preguntas:4:a'));
await tanda();
assert.equal(lecturas, 0);
leido = C.soloDe(C.deTodo(), 'preguntas');

// 2. el aviso de otra máquina no relee: lo que escribió allá todavía no está aquí
C.ver(C.deAviso('preguntas@servidor:39:s'));
C.ver(C.deAviso('tareas:11:t'));
await tanda();
assert.equal(lecturas, 0, 'ni preguntas@servidor ni otra colección piden nada');

// 3. el pull lo trae y numera `preguntas` aquí: se relee, una vez aunque lleguen varios
C.ver(C.deAviso('preguntas:5:a'));
C.ver(C.deAviso('preguntas:6:a'));
await tanda();
assert.equal(lecturas, 1, 'la marca de preguntas relee lo que espera, una vez por tanda');
C.ver(C.deAviso('preguntas:6:a'));
await tanda();
assert.equal(lecturas, 1, 'lo que ya se leyó no se relee');

// 4. con la página escondida no; al volver, sí
document.hidden = true;
C.ver(C.deAviso('preguntas:7:a'));
await tanda();
assert.equal(lecturas, 1);
document.hidden = false;
C.revisarTodas();
await tanda();
assert.equal(lecturas, 2);

// 5. dejar de seguir
dejar();
C.ver(C.deAviso('preguntas:8:a'));
await tanda();
assert.equal(lecturas, 2);

console.log('esperas-cambios: ok');
