// La lista de proyectos de la página (src/web/proyectos-lista.ts): una copia para todas las vistas que la muestran. Un aviso
// relee una vez y solo lo que cambió; dos vistas, un solo pedido; sin ninguna que se vea, ninguno; y lo que cambia se repinta
// en todo, en Táctica, en la lista de tareas y en la ficha de «Contestar», con un DOM y un telar de mentira.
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
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'proyectos-lista-')), 'p.cjs');
await build({ stdin: { contents: [
    "export * as LP from './web/proyectos-lista';",
    "export * as C from './web/cambios';",
    "export { PantallaTodo } from './vistas/dashboard/todo';",
    "export { PantallaTactica } from './vistas/dashboard/tactica';",
    "export { PantallaListaTareas } from './vistas/dashboard/lista-tareas';",
    "export { PantallaProyectos } from './vistas/dashboard/proyectos';",
    "export { abrirContestar, HACER } from './web/contestar';",
    "export { esperasDeMuestra } from './componentes/muestras-contestar';",
].join('\n'), resolveDir: src, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning', loader: { '.css': 'empty' } });

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'localStorage', 'sessionStorage']) globalThis[k] = k === 'window' ? w : w[k];
for (const k of ['innerWidth', 'innerHeight']) globalThis[k] ??= w[k];
for (const k of ['Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent']) globalThis[k] = w[k];
globalThis.requestAnimationFrame ??= f => setTimeout(f);
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
globalThis.CSS ??= { escape: t => String(t).replace(/["\\]/g, '\\$&') };
for (const k of ['HTMLElement', 'HTMLDialogElement', 'HTMLDetailsElement', 'HTMLTextAreaElement', 'HTMLInputElement', 'HTMLAnchorElement', 'HTMLButtonElement', 'Element', 'Node']) globalThis[k] ??= w[k];
globalThis.getComputedStyle ??= w.getComputedStyle.bind(w);
globalThis.setInterval = () => 0;
const { LP, C, ...P } = require(salida);

const dormir = ms => new Promise(r => setTimeout(r, ms));
const tanda = () => dormir(C.JUNTAR + 60);
const u = (slug, o = {}) => ({ ruta: `casa/${slug}`, direccion: `proyecto:casa/${slug}`, nombre: slug, arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false,
    estado: 'Activo', estado_completo: 'Activo', mundo: '', version: 'v1', valores: {}, ...o });

// ── un telar de mentira, que numera lo que cambia ──
let unidades, cambios, n, perfiles, pedidos, contesta, alLeer, objetos;
const numeros = () => `proyectos=${n}:a,perfiles=${perfiles}:p,tareas=1:t`;
const si = (x, cabecera = numeros()) => new Response(JSON.stringify(x), { headers: { 'Content-Type': 'application/json', 'X-Telar-Cambios': cabecera } });
globalThis.fetch = async url => {
    const q = new URL(String(url), 'http://x'), ruta = q.pathname.replace('/api', '');
    pedidos.push(ruta + q.search);
    if (!contesta) throw new DOMException('signal timed out', 'TimeoutError');
    if (ruta === '/cambios') return si({ coleccion: 'proyectos', serie: 'a', desde: 0, hasta: n, todo: false, cambios: cambios.filter(c => c.n > Number(q.searchParams.get('desde'))) });
    if (ruta === '/proyectos') {
        const solo = q.searchParams.getAll('solo'), cabecera = numeros();
        const r = { proyectos: structuredClone(unidades.filter(x => !solo.length || solo.includes(x.direccion))), areas: [], fallas: [], campos: {} };
        await alLeer();
        return si(r, cabecera);
    }
    return objetos(ruta + q.search) ?? si({ objetos: [], pendientes: [], esperas: [] });
};
const listas = () => pedidos.filter(x => x.startsWith('/proyectos'));
const avisar = () => { C.ver(C.deAviso(`proyectos:${n}:a`)); C.ver(C.deAviso(`perfiles:${perfiles}:p`)); };
/** algo cambió en el disco y telar lo numeró */
const cambiar = (slug, o, que = 'documento') => {
    unidades = unidades.map(x => (x.nombre === slug || x.ruta === `casa/${slug}` ? { ...x, ...o } : x));
    cambios.push({ n: ++n, direccion: `proyecto:casa/${slug}`, que });
};
const deCero = () => {
    unidades = [u('faro'), u('molino'), u('puente')]; cambios = []; n = 1; perfiles = 1; pedidos = []; contesta = true; alLeer = async () => {}; objetos = () => undefined;
    C.olvidarTodo(); LP.olvidar(); w.sessionStorage.clear(); w.document.body.innerHTML = '';
    for (const s of LP.seguidas()) C.seguir(s);
};
/** una vista: si se ve, y lo que le avisaron */
const vista = (seVe = true) => { const v = { seVe, avisos: [] }; v.soltar = LP.usar({ seVe: () => v.seVe, alCambiar: x => v.avisos.push(x) }); return v; };

// 1. dos vistas que la piden a la vez: un solo pedido, y la misma copia
deCero();
{
    const a = vista(), b = vista();
    await Promise.all([LP.asegurar(), LP.asegurar(), LP.leer()]);
    await LP.asegurar();
    await tanda();
    assert.deepEqual(pedidos, ['/proyectos'], 'una vez, y sus propios números no la piden otra vez');
    assert.deepEqual(LP.lista().map(x => x.nombre), ['faro', 'molino', 'puente']);
    assert.deepEqual([a, b].map(v => v.avisos.map(x => [x.entera, x.rutas.size])), [[[true, 3]], [[true, 3]]]);

    // 2. un aviso relee una vez, solo lo que cambió, y les avisa a las dos qué fue
    pedidos = [];
    const antes = LP.lista(), molino = antes[1];
    cambiar('faro', { estado: 'Terminado' });
    unidades = unidades.filter(x => x.nombre !== 'puente').concat(u('cerco')); cambiar('puente', {}); cambiar('cerco', {});
    avisar(); avisar();
    await tanda();
    assert.deepEqual(listas().length, 1);
    assert.match(listas()[0], /solo=.*faro.*puente.*cerco/);
    assert.deepEqual(LP.lista().map(x => [x.nombre, x.estado]), [['faro', 'Terminado'], ['molino', 'Activo'], ['cerco', 'Activo']]);
    assert.equal(LP.lista()[1], molino, 'la que no cambió es la misma');
    for (const v of [a, b]) {
        const x = v.avisos.at(-1);
        assert.deepEqual([v.avisos.length, [...x.rutas].sort(), x.entera, x.documentos], [2, ['casa/cerco', 'casa/faro', 'casa/puente'], false, true]);
    }

    // un perfil: entera, y dice cuáles cambiaron de verdad
    pedidos = [];
    perfiles++; unidades[1] = { ...unidades[1], nombre: 'molino viejo' };
    avisar();
    await tanda();
    assert.deepEqual(listas(), ['/proyectos']);
    assert.deepEqual([...a.avisos.at(-1).rutas], ['casa/molino']);
    assert.equal(a.avisos.at(-1).documentos, false, 'ningún documento');

    // 3. sin ninguna que se vea, nada; con una basta; al volver, compara números: lo que falta o nada
    pedidos = [];
    a.seVe = b.seVe = false;
    cambiar('faro', { estado: 'En pausa' }); avisar();
    await tanda();
    assert.deepEqual(pedidos, []);
    b.seVe = true;
    await LP.asegurar();
    assert.deepEqual(listas(), ['/proyectos?solo=proyecto%3Acasa%2Ffaro']);
    assert.equal(LP.lista()[0].estado, 'En pausa');
    pedidos = [];
    await LP.asegurar(); C.revisarTodas();
    await tanda();
    assert.deepEqual(pedidos, [], 'al día');
    // volver a la página a la vez que la vista se abre: un solo pedido
    cambiar('faro', { estado: 'Activo' });
    b.seVe = false; avisar(); b.seVe = true;
    C.revisarTodas();
    await Promise.all([LP.asegurar(), LP.asegurar()]);
    await tanda();
    assert.equal(listas().length, 1);
    // la que se soltó ya no cuenta
    pedidos = [];
    b.soltar(); cambiar('faro', { estado: 'Terminado' }); avisar();
    await tanda();
    assert.deepEqual(pedidos, []);
}

// 4. lo que pasa mientras se lee: un número más, otra lectura; telar no contesta, no se insiste; y uno que lo leído nunca
//    alcanza no se lee sin fin
deCero();
{
    vista();
    alLeer = async () => { alLeer = async () => {}; cambiar('faro', { estado: 'Terminado' }); avisar(); };
    await LP.asegurar();
    await tanda(); await tanda();
    assert.deepEqual(listas(), ['/proyectos', '/proyectos?solo=proyecto%3Acasa%2Ffaro']);
    assert.equal(LP.lista()[0].estado, 'Terminado');

    pedidos = []; contesta = false;
    cambiar('faro', { estado: 'Activo' }); avisar();
    for (let i = 0; i < 4; i++) await tanda();
    assert.ok(listas().length <= 1, 'una vez');
    const r = await LP.asegurar();
    assert.ok(r.sinRespuesta, 'quien la pidió sabe que no contestó');
    assert.equal(LP.lista()[0].estado, 'Terminado', 'se ve lo de antes');
    contesta = true; pedidos = [];
    await LP.asegurar();
    assert.equal(LP.lista()[0].estado, 'Activo');

    pedidos = [];
    C.ver({ 'perfiles@puerto': { n: 3, serie: 'z' } });   // otra máquina numeró; lo que se lee aquí no lo nombra
    for (let i = 0; i < 5; i++) await tanda();
    assert.ok(listas().length <= 2, `${listas().length} lecturas`);
}

// 5. un campo que se guarda mientras se lee: lo leído puede no traerlo, y se lee de nuevo al terminar. Lo propio no relee
deCero();
{
    vista();
    let listo;
    const guardado = new Promise(r => { listo = r; });
    let guardando;
    alLeer = async () => { alLeer = async () => {}; guardando = LP.alGuardar(async () => { await guardado; cambiar('molino', { estado: 'Terminado' }, 'estado'); return { datos: { cambio: true }, numeros: C.deCabecera(numeros()) }; }); };
    const leyendo = LP.asegurar();
    await tanda();
    assert.deepEqual(listas(), ['/proyectos'], 'espera a que se guarde');
    listo(); await guardando; await leyendo;
    assert.deepEqual(listas(), ['/proyectos', '/proyectos']);
    assert.equal(LP.lista()[1].estado, 'Terminado');
    pedidos = [];
    await LP.alGuardar(async () => { cambiar('molino', { estado: 'Activo' }, 'estado'); return { datos: { cambio: true }, numeros: C.deCabecera(numeros()) }; });
    avisar();
    await tanda();
    assert.deepEqual(pedidos, [], 'lo que la página escribió ya lo tiene');
}

// 6. recargada: lo de antes se ve mientras llega lo de ahora, que se pide igual; y una de hace rato se pide aunque nada lo diga
deCero();
{
    await LP.leer();
    C.olvidarTodo(); LP.olvidar(); pedidos = [];
    assert.equal(LP.lista(), undefined);
    LP.recordar();
    assert.equal(LP.lista().length, 3);
    assert.equal(LP.alDia(), false);
    await LP.asegurar();
    assert.deepEqual(listas(), ['/proyectos']);
    const reloj = Date.now;
    Date.now = () => reloj() + LP.VALE + 1;
    await LP.asegurar();
    Date.now = reloj;
    assert.deepEqual(listas(), ['/proyectos', '/proyectos']);
}

// 7. una unidad, sin hacer esperar: la que se tiene al tiro, y la lista se pone al día por detrás; la que no está, se espera
deCero();
{
    assert.equal((await LP.unidad('casa/faro')).nombre, 'faro');
    cambiar('faro', { nombre: 'Faro del Norte' }); avisar();
    assert.equal((await LP.unidad('casa/faro')).nombre, 'faro');
    await tanda();
    assert.equal(LP.lista()[0].nombre, 'Faro del Norte');
    unidades.push(u('cerco')); cambiar('cerco', {}); avisar();
    assert.equal((await LP.unidad('casa/cerco')).nombre, 'cerco');
    assert.equal(await LP.unidad('casa/no-hay'), undefined);
}

// ── las vistas ──

/** Un tablero de mentira: lo que pinta la pantalla queda en `raiz`. */
const tablero = (pantalla, o = {}) => {
    const raiz = w.document.createElement('div');
    w.document.body.appendChild(raiz);
    const t = { raiz, pantalla: '', pintadas: 0, panel: { visible: true }, ir(x) { this.pantalla = x; }, montar() {}, teclas: new Map(), dia: () => o.dia, diaLeido: async () => o.dia,
        general: () => undefined, config: () => undefined, render() {}, actualizar: async () => {}, parcial() {}, planes: { plan: undefined, planDe: () => undefined },
        tareas: { decididas: new Set() }, pintar(h) { this.pintadas++; raiz.innerHTML = h.join(''); } };
    t.proyectos = new P.PantallaProyectos(t);
    return t;
};
const DIA = { fecha: '2026-12-20', agenda: [], pendientes: [{ proveedor: 'tareas', id: 'T1', ref: 'T1', texto: 'pintar la baranda', clase: 'tarea', proyecto: 'casa/faro', ficha: true, vence: null }] };

// 8. todo, Táctica y la lista de tareas, abiertas una tras otra: un solo pedido; y lo que cambia por fuera se ve en la que está abierta
deCero();
{
    const todo = tablero(), tactica = tablero('', { dia: DIA }), tareas = tablero('', { dia: DIA });
    const espera = { tipo: 'pregunta', clase: 'decide', direccion: 'pregunta:casa/p1', titulo: '¿De qué color?', resumen: '', desde: '2026-12-20T09:00:00', enlaces: ['proyecto:casa/faro'], campos: {}, mundo: '' };
    objetos = r => (r.startsWith('/esperas') ? si({ esperas: [espera], contestadas: [], fallas: {} }) : undefined);
    const pTodo = new P.PantallaTodo(todo, () => [{ clave: 'proyectos', accion: 'proyectos', valor: '', nombre: 'proyectos' }], () => undefined);
    const pTactica = new P.PantallaTactica(tactica, () => []);
    const pTareas = new P.PantallaListaTareas(tareas);
    await Promise.all([pTodo.acciones.todo(''), pTactica.acciones.tactica(''), pTareas.acciones.revisar('')]);
    await tanda();
    assert.deepEqual(listas(), ['/proyectos'], 'las tres, un pedido');
    const cuenta = () => todo.raiz.textContent.replace(/\s+/g, ' ');
    assert.match(cuenta(), /3/);
    assert.match(tactica.raiz.textContent, /faro/i, 'la cuenta, por el nombre del proyecto');
    assert.ok(tareas.raiz.querySelector('.tarea[data-secproynombre*="faro" i]'));

    // cambia el nombre de uno y llega otro
    pedidos = []; todo.pintadas = tactica.pintadas = tareas.pintadas = 0;
    cambiar('faro', { nombre: 'Faro del Norte' }); unidades.push(u('cerco')); cambiar('cerco', {});
    avisar();
    await tanda();
    assert.equal(listas().length, 1);
    assert.match(cuenta(), /4/); assert.match(tactica.raiz.textContent, /Faro del Norte/); assert.ok(tareas.raiz.querySelector('.tarea[data-secproynombre="Faro del Norte"]'));
    assert.deepEqual([todo, tactica, tareas].map(t => t.pintadas), [1, 1, 1]);

    // ninguna a la vista (otra pantalla, o el dashboard tapado por un hilo): nada
    pedidos = [];
    todo.pantalla = 'config'; tactica.panel.visible = false; tareas.panel.visible = false;
    cambiar('faro', { nombre: 'Faro' }); avisar();
    await tanda();
    assert.deepEqual(pedidos, []);
    // al volver a una, solo lo que cambió
    tactica.panel.visible = true;
    C.revisarTodas();
    await tanda();
    assert.deepEqual(listas(), ['/proyectos?solo=proyecto%3Acasa%2Ffaro']);
    assert.doesNotMatch(tactica.raiz.textContent, /Faro del Norte/);
}

// 9. Ahora desplegada: cambió el proyecto del bloque en curso, y se vuelve a leer lo suyo, sin pasar por «leyendo»; el de otro, no
deCero();
{
    const ahora = Date.now(), iso = ms => new Date(ms).toISOString(), fecha = new Date(ahora).toLocaleDateString('sv');
    const hm = new Date(ahora - 6e5).toTimeString().slice(0, 5);
    const plan = { dia: fecha, agenda: [{ evento: 'e1', inicio: hm, titulo: 'Foco', tipo: 'bloque', proyecto: 'casa/faro' }] };
    const t = tablero('', { dia: { fecha, pendientes: [], agenda: [{ id: 'e1', texto: 'Foco', cuando: iso(ahora - 6e5), fin: iso(ahora + 3e6), clase: 'evento' }] } });
    t.planes = { plan, planDe: () => plan };
    objetos = r => (r.startsWith('/esperas') ? si({ esperas: [], contestadas: [], fallas: {} }) : undefined);
    const tac = new P.PantallaTactica(t, () => []);
    await tac.acciones['tactica-ahora']('abrir');
    await tanda();
    assert.match(t.raiz.textContent, /faro/);
    assert.deepEqual(listas(), ['/proyectos'], 'Táctica y Ahora, un pedido');
    let leidos = 0;
    const leer = tac.leerContexto.bind(tac);
    tac.leerContexto = e => { leidos++; return leer(e); };
    cambiar('molino', { nombre: 'Molino' }); avisar();
    await tanda();
    assert.equal(leidos, 0);
    cambiar('faro', { nombre: 'Faro del Norte' }); avisar();
    await tanda();
    assert.equal(leidos, 1);
    assert.match(t.raiz.textContent, /Faro del Norte/);
    await tac.acciones['tactica-ahora']('cerrar');
}

// 10. la ficha de «Contestar», abierta: su proyecto cambia solo, con lo escrito y lo elegido; al cerrarla ya no pide nada
deCero();
{
    const tarea = { id: 'T1', titulo: 'pintar la baranda', estado: 'activa', version: 'v1', avance: 'decidir', proyecto: 'casa/faro', historia: [] };
    objetos = r => (r === '/objetos/tarea:T1' ? si({ direccion: 'tarea:T1', tipo: 'tarea', id: 'T1', titulo: tarea.titulo, estado: 'activa', version: 'v1', campos: { avance: 'decidir', proyecto: 'casa/faro', historia: [] } }) : undefined);
    const e = { tipo: 'tarea', clase: 'avance:pregunta', direccion: 'tarea:T1', titulo: tarea.titulo, resumen: '¿de qué color?', desde: '2026-12-20T09:00:00', enlaces: ['proyecto:casa/faro'],
        campos: { version: 'v1', texto: '¿de qué color?', avance: 'pregunta' }, mundo: '' };
    const fin = P.abrirContestar(e, P.HACER);
    await dormir(60);
    const d = w.document.querySelector('dialog');
    const ficha = () => d.querySelector('.contestar-ficha').textContent;
    assert.match(ficha(), /faro/); assert.match(ficha(), /Activo/);
    const campo = d.querySelector('.contestar-campo');
    campo.value = 'verde'; campo.dispatchEvent(new w.Event('input', { bubbles: true }));
    d.querySelector('.contestar-ficha').scrollTop = 40;
    cambiar('faro', { nombre: 'Faro del Norte', estado: 'Terminado', estado_completo: 'Terminado' }); avisar();
    await tanda();
    assert.match(ficha(), /Faro del Norte/); assert.match(ficha(), /Terminado/);
    assert.equal(d.querySelector('.contestar-campo').value, 'verde', 'lo escrito sigue');
    assert.equal(d.querySelector('.contestar-ficha').scrollTop, 40, 'y hasta dónde se iba');
    assert.equal(listas().length, 2);
    d.querySelector('[data-contestar="cancelar"]').click();
    await fin;
    pedidos = [];
    cambiar('faro', { estado: 'Activo' }); avisar();
    await tanda();
    assert.deepEqual(pedidos, []);
}

console.log('proyectos-lista: ok');
process.exit(0);
