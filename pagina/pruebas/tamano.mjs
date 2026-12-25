// Prueba del tamaño de una tarea en su ficha (src/vistas/dashboard/tareas.ts, `correrAccion` → `elegirPorRol` →
// `elegirTamano`): la acción con `rol: tamano` se elige de la lista de tamaños que ofrece el proveedor (los de
// tipos/tarea.py, TAMANOS), con el de ahora marcado (lo dice el subtítulo de la ficha, «rápida» o «larga»), como la
// prioridad; no se escribe a mano. Lo elegido va a la acción de la tarea, con su versión. Con una tarea de mentira, un
// menú de mentira (web/interfaz.ts, `elegir`, reemplazado) y un fetch de mentira: nada sale.
// Corre en Node: npm run prueba:tamano
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(aqui, '..', 'src');
const dir = mkdtempSync(path.join(tmpdir(), 'tamano-'));
const de = (...r) => JSON.stringify(path.join(...r));

// la interfaz de verdad, salvo los diálogos: el menú lo contesta la prueba, y un campo de texto es un error
const real = path.join(src, 'web', 'interfaz.ts');
const falsa = path.join(dir, 'interfaz-falsa.ts');
writeFileSync(falsa, [
    `export * from ${de(real)};`,
    `export function elegir(opciones: unknown[], o: unknown = {}) { return (globalThis as any).__elegir(opciones, o); }`,
    `export function campo(o: unknown) { return (globalThis as any).__campo(o); }`,
].join('\n'));
const reemplazo = {
    name: 'interfaz-falsa',
    setup(b) {
        b.onResolve({ filter: /\/interfaz$/ }, a => (a.importer === falsa ? undefined
            : path.resolve(a.resolveDir, a.path) === real.replace(/\.ts$/, '') ? { path: falsa } : undefined));
    },
};
const entrada = path.join(dir, 'entrada.ts');
writeFileSync(entrada, `export { correrAccion, elegirTamano, camposDeFicha, restoDelSubtitulo, PantallaTareas } from ${de(src, 'vistas', 'dashboard', 'tareas.ts')};\nexport * as WC from ${de(src, 'web', 'campos.ts')};`);
const salida = path.join(dir, 'tamano.cjs');

const almacen = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
globalThis.localStorage = almacen();
globalThis.sessionStorage = almacen();
globalThis.window ??= { location: { search: '', hash: '', pathname: '/', href: 'http://localhost/' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
globalThis.document ??= { body: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };

await build({ entryPoints: [entrada], bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning',
    loader: { '.css': 'text' }, plugins: [reemplazo] });
const T = require(salida);

// el menú de mentira: guarda lo que se ofreció y elige por su etiqueta
const menus = [];
let elegir = 'rápida';
globalThis.__elegir = async (opciones, o) => { menus.push({ opciones, o }); const i = opciones.findIndex(x => x.label === elegir); return i < 0 ? undefined : i; };
globalThis.__campo = async o => { throw new Error(`pidió escribir: ${JSON.stringify(o)}`); };
const pedidos = [];
// la tarea T10, para la ficha con sus campos: cómo la dice su proveedor ahora (cambia con cada acción), y lo que contesta
let fichaT10 = null, respuestaT10 = null;
globalThis.fetch = async (url, init = {}) => {
    pedidos.push({ url: String(url), metodo: init.method ?? 'GET', cuerpo: init.body ? JSON.parse(init.body) : undefined });
    const u = String(url);
    if (u === '/api/objetos/tarea:T10/acciones/ficha') {
        const r = respuestaT10 ?? { status: 200, j: { accion: 'ficha', resultado: { tipo: 'comando', hecho: 'editar' } } };
        respuestaT10 = null;
        return { ok: r.status < 400, status: r.status, json: async () => r.j, text: async () => JSON.stringify(r.j) };
    }
    if (u.startsWith('/api/objetos/tarea:T10/ficha')) return { ok: true, status: 200, json: async () => fichaT10, text: async () => JSON.stringify(fichaT10) };
    const j = u === '/api/objetos/tarea:T9/acciones/ficha' ? { accion: 'ficha', resultado: { tipo: 'comando', hecho: 'editar' } } : { detail: 'no está en la prueba' };
    return { ok: !j.detail, status: j.detail ? 404 : 200, json: async () => j, text: async () => JSON.stringify(j) };
};

// la ficha de una tarea de juguete, con la acción del tamaño como la da el proveedor (proveedores/tareas.py)
const TAMANO = { nombre: 'tamaño…', accion: 'editar', pide: 'rapida (media hora o menos) o larga (horas o días)', rol: 'tamano', opciones: ['rapida', 'larga'] };
const ficha = subtitulo => ({ titulo: 'T9 · Regar las plantas de juguete', subtitulo, version: 'v3', bloques: [],
    acciones: [{ nombre: 'nota', pide: 'la nota' }, TAMANO] });

// 1. una larga: la lista de los tamaños válidos, en su orden y con tilde, la de ahora marcada; elegir rápida la manda
{
    const r = await T.correrAccion('T9', 'propio', ficha('activa · P2 · larga · vence 2026-12-01'), 1);
    const m = menus.at(-1);
    assert.deepEqual(m.opciones.map(x => [x.label, x.valor]), [['rápida', 'rapida'], ['larga', 'larga']], 'los que acepta el tipo, nada más');
    assert.deepEqual(m.opciones.map(x => !!x.marcada), [false, true], 'la de ahora, marcada (su ✓: `marcada`)');
    assert.ok(m.opciones.every(x => !/ahora/.test(x.description ?? '')), 'sin «← ahora» escrito');
    assert.match(m.opciones[0].description, /media hora o menos/);
    assert.match(m.o.titulo, /Regar las plantas/);
    assert.equal(r.texto, 'rapida');
    assert.deepEqual(pedidos.at(-1), { url: '/api/objetos/tarea:T9/acciones/ficha', metodo: 'POST',
        cuerpo: { params: { proveedor: 'propio', accion: 1, texto: 'rapida' }, version: 'v3' } },
        'la acción de su ficha, por su número, con lo elegido y la versión que se miraba');
}

// 2. una rápida (el subtítulo la dice con tilde): marcada esa; y sin tamaño, ninguna
{
    elegir = 'larga';
    const r = await T.correrAccion('T9', 'propio', ficha('activa · P1 · rápida'), 1);
    assert.deepEqual(menus.at(-1).opciones.map(x => !!x.marcada), [true, false]);
    assert.equal(r.texto, 'larga');
    await T.correrAccion('T9', 'propio', ficha('activa · P2 · huerto'), 1);
    assert.deepEqual(menus.at(-1).opciones.map(x => !!x.marcada), [false, false], 'sin decir: ninguna marcada');
}

// 3. cancelar el menú no corre nada
{
    elegir = '';
    const n = pedidos.length;
    assert.equal(await T.correrAccion('T9', 'propio', ficha('activa · P2'), 1), undefined);
    assert.equal(pedidos.length, n);
}

// 4. los campos de su ficha (web/campos.ts): lo que su proveedor deja cambiar, con su valor del subtítulo; el estado, que
//    se ve y no se cambia aquí; y de cada uno, la acción que lo cambia
{
    const PERSONAS = ['Ana', 'Leo'];
    const acciones = [{ nombre: 'nota', pide: 'la nota' }, { nombre: 'nueva fecha…', rol: 'fecha', pide: 'la fecha' },
        { nombre: 'esperar a…', rol: 'espera', opciones: PERSONAS }, { nombre: 'prioridad…', rol: 'prioridad', opciones: ['P0', 'P1', 'P2', 'P3'] },
        { nombre: 'responsable…', rol: 'dueno', opciones: PERSONAS }, TAMANO];
    const { editables: e, roles } = T.camposDeFicha({ titulo: 'x', bloques: [], acciones,
        subtitulo: 'espera · P1 · rápida · vence 2026-12-04 · espera a Ana · la hace Leo · huerto' }, 'zoe');
    assert.deepEqual(Object.keys(e), ['estado', 'prioridad', 'vence', 'tamano', 'dueno', 'espera']);
    assert.deepEqual(roles, { prioridad: 3, vence: 1, tamano: 5, dueno: 4, espera: 2 }, 'cada uno, la acción que lo cambia');
    assert.deepEqual([e.estado.valor, e.prioridad.valor, e.vence.valor, e.tamano.valor, e.dueno.valor, e.espera.valor],
        ['espera', 'P1', '2026-12-04', 'rapida', 'Leo', 'Ana']);
    assert.match(e.estado.solo_lectura, /hecha, descartar o esperar a/, 'el estado se ve: se cambia con sus acciones');
    assert.deepEqual(e.tamano.valores, [{ valor: 'rapida', nombre: 'rápida' }, { valor: 'larga', nombre: 'larga' }]);
    assert.deepEqual(e.prioridad.valores.map(x => x.valor), ['P0', 'P1', 'P2', 'P3']);
    assert.equal(e.dueno.yo, 'Zoe');
    assert.equal(e.espera.vacio, 'nadie', 'dejar de esperar es quitarlo');
    assert.equal(T.restoDelSubtitulo('espera · P1 · rápida · vence 2026-12-04 · espera a Ana · la hace Leo · huerto', Object.keys(roles)), 'huerto',
        'el subtítulo, sin lo que ya dicen sus filas');
    // sin esas acciones (una tarea cerrada, otro proveedor), solo el estado
    const solo = T.camposDeFicha({ titulo: 'x', bloques: [], acciones: [], subtitulo: 'hecha · P2' });
    assert.deepEqual(Object.keys(solo.editables), ['estado']);
}

// 4b. el mundo: lo ofrece solo con `[mundos]` (la acción viene), con el de ahora, que dice la acción y no el subtítulo; de
//     la lista de los declarados, o ninguno («none»: el de su carpeta)
{
    const MUNDO = { nombre: 'mundo…', accion: 'editar', pide: 'a qué mundo', rol: 'mundo', opciones: ['trabajo', 'personal'], valor: 'personal' };
    const { editables: e, roles } = T.camposDeFicha({ titulo: 'x', bloques: [], acciones: [{ nombre: 'nota', pide: 'la nota' }, MUNDO], subtitulo: 'activa · P2 · trabajo' });
    assert.deepEqual([e.mundo.valor, e.mundo.valores, e.mundo.vacio, roles.mundo], ['personal', [{ valor: 'trabajo' }, { valor: 'personal' }], 'el de su carpeta', 1]);
    elegir = 'trabajo';
    const p = { ...ficha('activa · P2 · trabajo'), acciones: [{ nombre: 'nota', pide: 'la nota' }, MUNDO] };
    assert.equal((await T.correrAccion('T9', 'propio', p, 1)).texto, 'trabajo');
    assert.deepEqual(menus.at(-1).opciones.map(x => [x.valor, !!x.marcada]), [['trabajo', false], ['personal', true], ['none', false]]);
    elegir = 'el de su carpeta';
    assert.equal((await T.correrAccion('T9', 'propio', p, 1)).texto, 'none');
}

// 5. la ficha con sus campos (PantallaTareas, web/campos.ts): se dibujan bajo el subtítulo; guardar corre la acción de su
//    rol con lo elegido y la versión de la ficha, y relee la ficha; quitar a quién espera es «none»; si la tarea cambió
//    desde que se leyó, el choque de la casa, con lo que dice ahora
{
    const PERSONAS = ['Ana', 'Leo'];
    const acciones = [{ nombre: 'nota', pide: 'la nota' }, { nombre: 'esperar a…', rol: 'espera', opciones: PERSONAS },
        { nombre: 'prioridad…', rol: 'prioridad', opciones: ['P0', 'P1', 'P2', 'P3'] }, { nombre: '✓ hecha', rol: 'hecha', confirmar: true }];
    const conSub = (subtitulo, version) => ({ titulo: 'Regar', subtitulo, version, bloques: [], acciones });
    fichaT10 = conSub('espera · P2 · espera a Ana · huerto', 'v1');
    let pintado = null;
    const tablero = { pantalla: 'tarea', teclas: new Map(), ir(p) { this.pantalla = p; }, pintar(h, barra) { pintado = { h: h.join(''), barra }; },
        render() {}, parcial() {}, alFrente() {}, abrir() {}, montar() {}, nombrePestana: k => k, dia: () => null, diaLeido: async () => null, actualizar: async () => {}, accion: async () => {},
        config: () => ({ pestanas: [], bloques: [] }), paginas: { html: () => [] }, atajosEnBarra: () => [], bloqueAbierto: () => '' };
    const pantalla = new T.PantallaTareas(tablero);
    await pantalla.abrirTarea(JSON.stringify(['tareas', 'T10', 'T10']));
    await new Promise(r => setTimeout(r, 20));
    assert.match(pintado.h, /class="campos-ficha"/, 'sus campos, bajo el subtítulo');
    assert.match(pintado.h, /data-campo="prioridad" data-de="tarea:T10"/);
    assert.match(pintado.h, /class="sub-ficha dim">huerto</, 'el subtítulo dice lo que no está en sus filas');
    assert.ok(!pintado.barra.acciones.some(a => /prioridad/.test(a.ayuda ?? '')), 'la prioridad ya no va en la barra');
    // guardar la prioridad: su acción, con lo elegido y la versión de la ficha; después, la ficha releída
    fichaT10 = conSub('espera · P0 · espera a Ana · huerto', 'v2');
    await T.WC.guardar('tarea:T10', 'prioridad', 'P0', 'fila');
    const accion = pedidos.filter(p => p.url === '/api/objetos/tarea:T10/acciones/ficha').at(-1);
    assert.deepEqual(accion.cuerpo, { params: { proveedor: 'tareas', accion: 2, texto: 'P0' }, version: 'v1' });
    assert.match(pintado.h, /cambiado · <a data-accion="campo-deshacer"/, 'la línea de cambio, con deshacer');
    // quitar a quién espera: «none»
    fichaT10 = conSub('activa · P0 · huerto', 'v3');
    await T.WC.guardar('tarea:T10', 'espera', '', 'fila');
    assert.deepEqual(pedidos.filter(p => p.url === '/api/objetos/tarea:T10/acciones/ficha').at(-1).cuerpo, { params: { proveedor: 'tareas', accion: 1, texto: 'none' }, version: 'v2' });
    // cambió mientras se miraba: no se pisa, y dice lo de ahora
    respuestaT10 = { status: 409, j: { detail: 'T10 cambió desde que se leyó (versión v3, ahora v4): reléela y decide' } };
    fichaT10 = conSub('activa · P3 · huerto', 'v4');
    await T.WC.guardar('tarea:T10', 'prioridad', 'P1', 'fila');
    assert.match(pintado.h, /cambió mientras lo mirabas: ahora dice «P3»/);
    T.WC.usar(null);
}

console.log('tamano: ok');
