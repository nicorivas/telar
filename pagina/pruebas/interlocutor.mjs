// Prueba del interlocutor de cada mundo (src/web/interlocutor.ts): con quién se habla según el mundo que pide la dirección, el
// puesto y el que rige; y qué se muestra de él, viva donde viva su hilo. Y lo que se dice de un `?abrir=` que ya no está
// (src/web/al-cargar.ts).
// Corre en Node: npm run prueba:interlocutor
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const carpeta = mkdtempSync(path.join(tmpdir(), 'interlocutor-')), web = path.join(aqui, '..', 'src', 'web');
await build({ entryPoints: [path.join(web, 'interlocutor.ts'), path.join(web, 'al-cargar.ts')], bundle: true, platform: 'node', format: 'cjs',
    outdir: carpeta, outExtension: { '.js': '.cjs' }, logLevel: 'warning' });
const { elegir, queMostrar } = require(path.join(carpeta, 'interlocutor.cjs'));
const { archivado, noExiste } = require(path.join(carpeta, 'al-cargar.cjs'));

const m = (clave, interlocutor = '') => ({ clave, nombre: clave, color: 'cian', interlocutor });
const mundos = [m('estudio'), m('trabajo', 'oficina'), m('personal', 'huerta')];
const agentes = [{ clave: 'agente:oficina', nombre: 'Oficina' }, { clave: 'agente:huerta', nombre: 'La huerta' }];
const quien = (o, l = mundos, a = agentes) => { const r = elegir(l, a, { puesto: '', rige: '', ...o }); return typeof r === 'string' ? r : `${r.mundo}:${r.clave}:${r.nombre}`; };

// 1. con quién
assert.equal(quien({ puesto: 'personal', rige: 'trabajo' }), 'personal:huerta:La huerta', 'el del mundo puesto');
assert.equal(quien({ pedido: 'trabajo', puesto: 'personal' }), 'trabajo:oficina:Oficina', 'el que dice la dirección');
assert.equal(quien({ rige: 'personal' }), 'personal:huerta:La huerta', 'con ambos, el que rige por horario');
assert.equal(quien({}), 'trabajo:oficina:Oficina', 'si ninguno, el primero que tiene');
assert.equal(quien({ rige: 'estudio' }), 'trabajo:oficina:Oficina', 'ni el que rige tiene');
// el puesto que no tiene lo dice: no se abre el de otro mundo
assert.match(quien({ puesto: 'estudio', rige: 'trabajo' }), /«estudio» no tiene interlocutor/);
assert.match(quien({ pedido: 'luna' }), /no hay un mundo «luna»/);
assert.match(quien({}, [m('trabajo')]), /ningún mundo tiene/);
assert.match(quien({}, []), /no hay mundos/);
assert.match(quien({ pedido: 'trabajo' }, mundos, []), /es «oficina», y no hay un agente/);

// 2. qué se muestra
{
    const q = { mundo: 'trabajo', clave: 'oficina', nombre: 'Oficina' };
    const alla = [{ nombre: 'servidor', en_linea: true, hilos: [{ nombre: 'Oficina', vivo: true }] }];
    assert.equal(queMostrar(q, [{ nombre: 'Oficina', vivo: true }], alla), 'Oficina', 'abierto aquí');
    assert.equal(queMostrar(q, [{ nombre: 'Oficina', vivo: false }], alla), 'rem:servidor:Oficina', 'abierto allá');
    assert.equal(queMostrar(q, [{ nombre: 'Oficina', vivo: false }], []), 'Oficina', 'cerrado: su conversación');
    assert.equal(queMostrar(q, [], []), 'obj:agente:oficina', 'sin hilo: el agente');
}

// 3. un `?abrir=` que ya no está
{
    const d = (tipo, id, maquina = '') => ({ tipo, id, maquina });
    const hilos = [{ nombre: 'Faro', vivo: true }, { nombre: 'Muelle', archivado: true }];
    const otras = [{ nombre: 'servidor', hilos: [{ nombre: 'Ancla', vivo: true }], archivados: [{ nombre: 'Red' }, { nombre: 'Ancla' }] }];
    const ver = (...a) => archivado(d(...a), 'laptop', hilos, otras);
    assert.deepEqual(ver('hilo', 'Muelle'), { dice: '«Muelle» está archivado', ver: 'Muelle' });
    assert.deepEqual(ver('hilo', 'Red'), { dice: '«Red» está archivado en servidor', ver: 'rem:servidor:Red' });
    assert.equal(ver('hilo', 'Faro'), undefined);
    assert.equal(ver('hilo', 'Ancla', 'servidor'), undefined, 'abierto allá: no está archivado');
    assert.equal(ver('hilo', 'Muelle', 'servidor'), undefined, 'el archivado es el de aquí, no el de allá');
    assert.equal(ver('agente', 'Muelle'), undefined);
    assert.match(noExiste(d('hilo', 'Nadie')).dice, /ya no hay un hilo «Nadie»: /);
    assert.match(noExiste(d('hilo', 'Nadie', 'servidor')).dice, /«Nadie» en servidor/);
    assert.match(noExiste(d('agente', 'nadie')).dice, /ya no hay un agente/);
    assert.equal(noExiste(d('tarea', 'T1')), undefined, 'su vista ya lo dice');
}

console.log('prueba:interlocutor ok');
