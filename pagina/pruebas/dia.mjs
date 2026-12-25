// Prueba de lo que se ve después de marcar una tarea hecha (src/vistas/dashboard/dia.ts y el ✓ de tareas.ts,
// `marcarHecha`): que no vuelva, y que no se pida todo de nuevo. El día que se tiene dice hasta qué número de las tareas
// sabe (web/cambios.ts): marcada, lo que se ve ya no la trae; se piden solo las filas que cambiaron desde ese número; una
// lectura entera que iba desde antes recibe encima lo que le falta; y con un número que telar ya no conoce (se reinició sin
// su archivo), se pide todo, una vez, y se dice. Con un fetch de mentira que la prueba contesta cuando quiere: nada sale.
// Corre en Node: npm run prueba:dia
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), 'dia-'));
const entrada = path.join(dir, 'entrada.ts');
const src = path.join(aqui, '..', 'src');
writeFileSync(entrada, [
    `export { dia, diaDe, salio, conLoSalido, olvidarDia, pendientes, conCambios } from ${JSON.stringify(path.join(src, 'vistas', 'dashboard', 'dia.ts'))};`,
    `export * as C from ${JSON.stringify(path.join(src, 'web', 'cambios.ts'))};`,
    `export { marcarHecha } from ${JSON.stringify(path.join(src, 'vistas', 'dashboard', 'tareas.ts'))};`,
].join('\n'));
const salida = path.join(dir, 'dia.cjs');
await build({ entryPoints: [entrada], bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning' });
// lo de la página que se toca al cargar y al avisar: lo justo, sin DOM. Lo que se crea queda anotado: los avisos a la
// persona (web/interfaz.ts, `avisar`) son un div con su clase y su texto
const creados = [];
const nodo = () => {
    const n = { addEventListener() {}, removeEventListener() {}, appendChild() {}, append() {}, remove() {}, setAttribute() {},
        classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, style: {}, dataset: {}, querySelector: () => null,
        querySelectorAll: () => [], children: [], className: '', textContent: '' };
    creados.push(n);
    return n;
};
const avisosDichos = () => creados.filter(n => /^web-aviso (aviso|falla)$/.test(n.className)).map(n => n.textContent);
globalThis.window ??= { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
globalThis.document ??= { addEventListener() {}, visibilityState: 'visible', hidden: false, body: nodo(), documentElement: nodo(),
    createElement: nodo, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

// el fetch de mentira: cada pedido queda esperando hasta que la prueba lo contesta, con los números de la cabecera
const pedidos = [];
globalThis.fetch = (url, init = {}) => new Promise(resolver => {
    pedidos.push({ url: String(url), metodo: init.method ?? 'GET',
        contestar: (cuerpo, numeros = '', estado = 200) => resolver(new Response(JSON.stringify(cuerpo), { status: estado,
            headers: { 'Content-Type': 'application/json', 'X-Telar-Cambios': numeros } })) });
});
const D = require(salida);
const pendientesDe = url => pedidos.filter(p => p.url.startsWith(url));
// deja correr lo que espera a una promesa ya contestada
const pasar = () => new Promise(r => setTimeout(r, 0));

const HOY = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
const fila = (id, extra = {}) => ({ texto: `la tarea ${id}`, hecho: false, en_curso: false, id, ref: id, origen: 'tareas', proveedor: 'tareas',
    direccion: `tarea:${id}`, ficha: true, cuando: HOY, ...extra });
const vineta = { texto: 'la viñeta de faro', hecho: false, en_curso: false, id: '', ref: 'proyectos/faro:2', origen: 'proyectos/faro/README.md', proveedor: '' };
const hoy = pendientes => ({ ahora: `${HOY}T10:00:00`, dia: 'miércoles', fecha: HOY, semana: 47, pendientes,
    proveedores: { declarados: ['tareas'], fallas: [] } });
const abiertas = d => D.pendientes(d).map(p => p.ref);

const cambio = (n, id) => ({ n, direccion: `tarea:${id}`, que: 'completar', quien: 'persona', cuando: '' });
const loNuevo = (desde, cambios, filas, extra = {}) => ({ coleccion: 'tareas', serie: 'a', desde, hasta: cambios.at(-1)?.n ?? desde, todo: false,
    cambios, filas, casillas: null, ...extra });
const estados = () => creados.map(n => n.textContent).filter(t => /releo/.test(t));

// 1. marcarla: lo que se ve ya no la trae, y se pide solo lo que cambió
{
    const p = D.dia(0, true);
    pedidos.at(-1).contestar(hoy([vineta, fila('T1'), fila('T2')]), 'tareas=10:a,hilos=3:b');
    const antes = await p;
    assert.deepEqual(antes.numeros, { tareas: { n: 10, serie: 'a' } });
    assert.equal(D.conLoSalido(antes), antes, 'nada salió: el mismo día, sin copiarlo');
    assert.equal(await D.dia(), antes, 'con lo que se tiene al día, nada que pedir');

    const n = pedidos.length;
    const marcada = D.marcarHecha(JSON.stringify(['tareas', 'T1', 'T1']));
    await pasar();
    assert.equal(pedidos.at(-1).url, '/api/objetos/tarea:T1/acciones/ficha');
    pedidos.at(-1).contestar({ direccion: 'tarea:T1', accion: 'ficha', resultado: { tipo: 'comando', hecho: 'T1 hecha' } }, 'tareas=11:a');
    assert.equal(await marcada, true);
    assert.deepEqual(abiertas(D.conLoSalido(antes)), ['T2', 'proyectos/faro:2'], 'lo que se ve ya no la trae');
    // otra tarea con el mismo número de otro proveedor no sale
    const otro = { ...antes, pendientes: [...antes.pendientes, fila('T1', { proveedor: 'lecturas', origen: 'lecturas' })] };
    assert.deepEqual(D.conLoSalido(otro).pendientes.filter(f => !f.hecho && f.proveedor).map(f => `${f.proveedor}:${f.id}`), ['tareas:T2', 'lecturas:T1']);
    // un día de mentira (sin números: el ensayo de Táctica) no se toca
    const muestra = { ...antes, numeros: undefined };
    assert.equal(D.conLoSalido(muestra), muestra);

    const p2 = D.dia();
    const p3 = D.dia();
    assert.equal(pedidos.length, n + 2, 'la acción y un pedido, aunque lo quieran dos');
    const u = new URL(pedidos.at(-1).url, 'http://x');
    assert.equal(u.pathname, '/api/cambios');
    assert.deepEqual(Object.fromEntries(u.searchParams), { coleccion: 'tareas', desde: '10', serie: 'a', con: 'filas', dia: HOY });
    pedidos.at(-1).contestar(loNuevo(10, [cambio(11, 'T1')], []));
    const despues = await p2;
    assert.equal(await p3, despues);
    assert.deepEqual(abiertas(despues), ['T2', 'proyectos/faro:2']);
    assert.deepEqual(despues.numeros, { tareas: { n: 11, serie: 'a' } });
    assert.equal(D.conLoSalido(despues), despues);

    // otro la reabre: lo leído después manda, y se ve
    D.C.ver(D.C.deAviso('tareas:12:a'));
    const p4 = D.dia();
    pedidos.at(-1).contestar(loNuevo(11, [cambio(12, 'T1')], [fila('T1')]));
    assert.deepEqual(abiertas(D.conLoSalido(await p4)), ['T1', 'T2', 'proyectos/faro:2']);

    // un aviso de lo que ya se tiene no pide nada
    const m = pedidos.length;
    D.C.ver(D.C.deAviso('tareas:12:a'));
    D.C.ver(D.C.deAviso('hilos:90:b'));
    await D.dia();
    assert.equal(pedidos.length, m);
}

// 2. una lectura entera que iba desde antes («desaparece y vuelve; con refresh, se va»): vuelve con T3 abierta, y antes de
//    entregarse recibe lo que le falta
{
    const vieja = D.dia(0, true);
    const lectura = pedidos.at(-1);
    assert.equal(lectura.url, '/api/hoy');
    const marcada = D.marcarHecha(JSON.stringify(['tareas', 'T3', 'T3']));
    await pasar();
    pedidos.at(-1).contestar({ direccion: 'tarea:T3', accion: 'ficha', resultado: { tipo: 'comando', hecho: 'T3 hecha' } }, 'tareas=13:a');
    assert.equal(await marcada, true);
    const n = pedidos.length;
    lectura.contestar(hoy([fila('T3'), fila('T4')]), 'tareas=12:a');
    await pasar(); await pasar();
    assert.equal(pedidos.length, n + 1);
    assert.match(pedidos.at(-1).url, /^\/api\/cambios\?coleccion=tareas&desde=12/);
    pedidos.at(-1).contestar(loNuevo(12, [cambio(13, 'T3')], []));
    assert.deepEqual(abiertas(await vieja), ['T4']);
    // y una lectura del disco (la de cada minuto) tampoco la trae
    const local = D.dia(0, false);
    assert.equal(pedidos.at(-1).url, '/api/hoy?local=true');
    pedidos.at(-1).contestar(hoy([vineta]), 'tareas=13:a');
    assert.deepEqual(abiertas(await local), ['T4', 'proyectos/faro:2']);
}

// 3. una lectura con red que se pide mientras va una local no se cuelga de ella, y dos con red son la misma
{
    const n = pedidos.length;
    const local = D.dia(0, false);
    const conRed = D.dia(0, true);
    const otraConRed = D.dia(0, true);
    assert.deepEqual(pedidos.slice(n).map(p => p.url), ['/api/hoy?local=true', '/api/hoy']);
    pedidos[n + 1].contestar(hoy([fila('T4'), fila('T5')]), 'tareas=13:a');
    pedidos[n].contestar(hoy([]), 'tareas=13:a');
    assert.equal(await conRed, await otraConRed);
    assert.deepEqual(abiertas(await conRed), ['T4', 'T5']);
    await local;
}

// 4. los números empezaron de nuevo (el nodo se reinició sin su archivo): todo, una vez, y se dice
{
    D.C.ver(D.C.deAviso('tareas:2:nueva'));
    const p = D.dia();
    assert.match(pedidos.at(-1).url, /desde=13&serie=a/);
    pedidos.at(-1).contestar({ coleccion: 'tareas', serie: 'nueva', desde: 13, hasta: 2, todo: true, motivo: 'los números empezaron de nuevo', cambios: [] });
    await pasar(); await pasar();
    assert.equal(pedidos.at(-1).url, '/api/hoy', 'la lectura entera');
    const n = pedidos.length;
    pedidos.at(-1).contestar(hoy([fila('T4')]), 'tareas=2:nueva');
    assert.deepEqual((await p).numeros, { tareas: { n: 2, serie: 'nueva' } });
    await D.dia();
    assert.equal(pedidos.length, n, 'una vez');
    assert.match(estados().join('\n'), /releo las tareas enteras \(los números empezaron de nuevo\)/);
}

// 5. lo que escribió otra máquina, por su nombre; y una casilla de un documento, que trae las de todos
{
    D.C.ver(D.C.deAviso('tareas@puerto:7:p'));
    const p = D.dia();
    const u = new URL(pedidos.at(-1).url, 'http://x');
    assert.deepEqual([u.searchParams.get('maquina'), u.searchParams.get('desde')], ['puerto', '0']);
    pedidos.at(-1).contestar(loNuevo(0, [{ n: 7, direccion: 'tarea:c-0a1b2c' }, cambio(7, 'T8')], [fila('T8')], { serie: 'p', casillas: [vineta] }));
    const d = await p;
    assert.deepEqual(abiertas(d), ['T4', 'T8', 'proyectos/faro:2']);
    assert.deepEqual(d.numeros, { tareas: { n: 2, serie: 'nueva' }, 'tareas@puerto': { n: 7, serie: 'p' } });
}

// 6. si el cierre falla, la tarea queda en lo que se ve (la fila vuelve) y se dice por qué; y lo leído se olvida
{
    const antes = await D.dia();
    const marcada = D.marcarHecha(JSON.stringify(['tareas', 'T4', 'T4']));
    await pasar();
    pedidos.at(-1).contestar({ detail: 'T4: cambió desde que se leyó' }, 'tareas=2:nueva', 409);
    assert.equal(await marcada, false);
    assert.ok(abiertas(D.conLoSalido(antes)).includes('T4'), 'no se cerró: sigue en lo que se ve');
    assert.deepEqual(avisosDichos(), ['telar: T4: cambió desde que se leyó']);
    void D.dia();
    assert.equal(pedidos.at(-1).url, '/api/hoy');
    pedidos.at(-1).contestar(hoy([fila('T4')]), 'tareas=2:nueva,tareas@puerto=7:p');
}

// 7. otro calendario mientras iba una lectura (olvidarDia): esa no se guarda ni se entrega
{
    await pasar(); await pasar();
    const vieja = D.dia(0, true);
    const lectura = pedidos.at(-1);
    D.olvidarDia();
    lectura.contestar(hoy([fila('T90')]), 'tareas=2:nueva,tareas@puerto=7:p');
    await pasar(); await pasar();
    pedidos.at(-1).contestar(hoy([fila('T91')]), 'tareas=2:nueva,tareas@puerto=7:p');
    assert.deepEqual(abiertas(await vieja), ['T91']);
}

console.log('dia: ok');
// los avisos se van solos a los segundos: no se los espera
process.exit(0);
