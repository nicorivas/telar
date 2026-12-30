// Prueba del detalle de la tarea elegida, a la derecha de la lista de «tareas» (vistas/dashboard/lado-tarea.ts), con la
// vista de verdad (vista.ts), un DOM (happy-dom) y un fetch de mentira:
//
// · elegir una fila abre el panel, y la lista sigue a la vista; ↑ ↓ (eventos despachados) lo cambian a la tarea elegida, y
//   una respuesta que llega tarde no pisa la de ahora; recorriendo rápido, no se pide cada una;
// · de una tarea de archivo (la de un proyecto y una T###), sus campos con la clave de su archivo, su cuerpo y su historia;
//   de una casilla y de la de otro proveedor, lo que tienen, dicho que no hay archivo; si no se pudo leer, por qué;
// · las acciones llaman a lo que ya llamaban: completar, al cierre de la lista (`rol: hecha`), con la razón si se escribió en
//   el campo opcional que ofrece su ficha (vacío, igual; cancelar, nada); esperar y anotar, a las de
//   su ficha, sobre su versión («escribirle a…» no es la nota); pasar, a la del tipo con su impedimento; responder, a la
//   ventana de Contestar; las demás, en «más». Cancelar no manda nada;
// · la ✕ y ⎋ lo cierran (se recuerda) y un clic en una fila lo abre; en una columna es una pantalla propia: elegir sola no
//   la abre, «‹» y ⎋ vuelven, y al completar la que se miraba se vuelve a la lista;
// · un cambio de las tareas (web/cambios.ts) relee la que se mira; el CSS de una y dos columnas.
// Corre en Node: npm run prueba:lado-tarea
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'lado-tarea-')), 'lado.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement', 'Node',
    'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
    'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
// happy-dom no tiene diseño: cuántas columnas hay lo dice la prueba
let columnas = 2;
const estilo = w.getComputedStyle.bind(w);
globalThis.getComputedStyle = w.getComputedStyle = el => (el.classList?.contains('tareas-dos')
    ? { gridTemplateColumns: columnas === 2 ? '600px 1px 400px' : '700px' } : estilo(el));

// ── telar de mentira ──
const HISTORIA = [{ fecha: '2026-12-01', hora: '10:00', tipo: 'creada', texto: 'a mano' }, { fecha: '2026-12-03', hora: '', tipo: 'nota', texto: 'llegó la pintura' }];
const ACC = (...xs) => xs.map(([nombre, params]) => ({ nombre, descripcion: `la de ${nombre}`, params }));
const DEL_TIPO = ACC(['completar', { nota: '' }], ['cerrar', { como: 'hecha', nota: '' }], ['esperar', { quien: '', nota: '' }], ['anotar', { texto: '' }],
    ['pasar', { impedimento: '', detalle: '', preparado: '' }], ['responder', { texto: '' }], ['reagendar', { fecha: '' }]);
const objeto = (id, campos, o = {}) => ({ direccion: `tarea:${id}`, tipo: 'tarea', id, titulo: `la tarea ${id}`, estado: 'activa', version: `v-${id}`,
    campos: { lugar: 'archivo', ...campos }, acciones: DEL_TIPO, ...o });
const OBJETOS = {
    'far-3f9a': objeto('far-3f9a', { quien_la_tiene: 'persona', cierra_cuando: 'hay una foto de la torre', dueno: 'Leo', sobre: ['plano.md', 'https://ejemplo.cl/x'],
        vence: '2026-12-26', antes: ['T672'], prioridad: 0, impedimento: 'presencia · en la torre', proyecto: 'obras/faro', mundo: 'trabajo', archivo: 'obras/faro/tareas/far-3f9a.md', repo: 'obras',
        contexto: 'Con **dos manos**, según [el plano](../plano.md). <b>no</b>', historia: HISTORIA }),
    T1: objeto('T1', { prioridad: 2, contexto: 'el cuerpo de T1', historia: HISTORIA }),
    T2: objeto('T2', { espera: 'pregunta:casa/x', historia: HISTORIA }, { estado: 'espera' }),
    'c-1a2b3c': { ...objeto('c-1a2b3c', { lugar: 'casilla', documento: 'obras/README.md', linea: 7 }), acciones: ACC(['completar', {}]), sin: { historia: 'sin historia: es una casilla', contexto: 'sin contexto: es una casilla' } },
};
const FICHA = id => ({ titulo: id, version: `v-${id}`, subtitulo: 'activa', bloques: [{ titulo: 'enlaces', items: [{ titulo: 'sobre: plano.md', enlace: '/casa/obras/plano.md' }] }],
    acciones: [{ nombre: '↩ escribirle a Eco', pide: 'qué le dices', mensaje: 'x' }, { nombre: 'nota', pide: 'la nota' },
        { nombre: 'esperar a…', pide: 'a quién', rol: 'espera', opciones: ['Ana', 'Leo'] }, { nombre: '✓ hecha', rol: 'hecha', opcional: OPCIONAL }] });
/** lo que ofrece escribir la acción de completarla (telar.proveedores.tareas), si lo ofrece */
let OPCIONAL;
let pedidos = [], retener = null, numero = 1;
globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url), 'http://localhost');
    const cuerpo = init.body ? JSON.parse(init.body) : undefined;
    const ruta = decodeURIComponent(u.pathname);
    const json = (d, status = 200) => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d), headers: new Headers({ 'X-Telar-Cambios': `tareas=${numero}:a` }) });
    let m;
    if ((m = /^\/api\/objetos\/tarea:([^/]+)(\/ficha|\/acciones\/(\w+))?$/.exec(ruta))) {
        pedidos.push({ que: m[3] ?? (m[2] ? 'ficha' : 'objeto'), id: m[1], cuerpo });
        if (m[3]) { numero++; return json({ accion: m[3], resultado: { tipo: 'hecho', hecho: 'listo' } }); }
        if (retener?.id === m[1]) await retener.hasta;
        if (m[1] === 'leer-9') return m[2] ? json({ titulo: 'x', subtitulo: 'de afuera', bloques: [{ titulo: 'resumen', texto: 'lo que *él* dice' }] }) : json({ detail: 'no hay' }, 404);
        if (m[2]) return OBJETOS[m[1]] ? json(FICHA(m[1])) : json({ detail: 'sin ficha' }, 404);
        return OBJETOS[m[1]] ? json(OBJETOS[m[1]]) : json({ detail: 'se cayó el disco' }, 500);
    }
    return json({});
};

await build({
    stdin: { contents: `export { montarDia } from './vistas/dashboard/vista'; export { PantallaListaTareas } from './vistas/dashboard/lista-tareas';
        export * as D from './vistas/dashboard/dia'; export * as O from './vistas/dashboard/optimista'; export * as C from './web/cambios';
`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
    // las ventanas de elegir y de escribir las contesta la prueba (abajo)
    plugins: [{ name: 'ventanas', setup(b) {
        b.onLoad({ filter: /web\/interfaz\.ts$/ }, a => ({ loader: 'ts', contents: readFileSync(a.path, 'utf8')
            .replace('export function campo(', 'export const campo = (o: any) => (globalThis as any).VENTANAS.campo(o);\nfunction campoDeVerdad(')
            .replace('export function elegir(', 'export const elegir = (x: any, o?: any) => (globalThis as any).VENTANAS.elegir(x, o);\nfunction elegirDeVerdad(') }));
    } }],
});
const { montarDia, PantallaListaTareas, D, O, C } = require(outfile);
const dormir = (ms = 15) => new Promise(r => setTimeout(r, ms));

/** lo que se contesta en cada ventana, en orden; sin nada, se cancela */
let contesta = [];
globalThis.VENTANAS = { campo: async () => contesta.shift(),
    elegir: async ops => { const r = contesta.shift(); return r === undefined ? undefined : ops.findIndex(x => x.label === r); } };

const FILA = { texto: '', id: '', ref: '', proveedor: 'tareas', ficha: true, proyecto: '', cuando: '', hecho: false, direccion: '', origen: '' };
const fila = (id, o = {}) => ({ ...FILA, texto: `la tarea ${id}`, id, ref: id, direccion: `tarea:${id}`, mia: true, ...o });
let filas = [fila('far-3f9a', { carpeta: 'obras/faro' }), fila('T1'), fila('T2', { decision: 'pregunta:casa/x' }), fila('T3'),
    fila('c-1a2b3c', { id: '', ref: 'obras/README.md:7', proveedor: '', ficha: false }), fila('leer-9', { proveedor: 'afuera', direccion: '' }), fila('T404'),
    fila('nada', { proveedor: 'otro', ficha: false, direccion: '', origen: 'el cuaderno' })];
const dia = () => ({ ahora: '2026-12-24T10:00:00', fecha: '2026-12-24', nombreDia: 'jueves', semana: 52, agenda: [], declarados: ['tareas'], fallas: [], pendientes: filas,
    numeros: C.deAhora('tareas') });

const raiz = document.createElement('div');
document.body.appendChild(raiz);
const contestadas = [], salieron = [];
let releidas = 0, lista;
const vista = montarDia(raiz, m => tablero.recibir(m));
const tablero = {
    pantalla: 'revisar', teclas: new Map(), panel: { visible: true }, ir() {}, montar() {},
    recibir(m) { const f = lista?.acciones[m.accion]; if (f) return f(m.valor ?? '', m); salieron.push(m.accion ?? m.k); },
    accion: async (a, v) => tablero.recibir({ accion: a, valor: v }),
    pintar: h => vista.pintar(h.join('')), parcial: (id, h) => vista.parcial(id, h),
    dia: () => O.conLoPendiente(D.conLoSalido(dia())), diaLeido: async () => dia(), actualizar: async () => { releidas++; },
    tareas: { decididas: new Set(), olvidarFicha() {}, abrirTarea: async () => {} }, proyectos: { deFila: () => undefined, asegurar: async () => {} },
    contestar: async d => { contestadas.push(d); return true; },
};
lista = new PantallaListaTareas(tablero);
const q = s => raiz.querySelector(s);
const lado = () => q('#tarea-lado');
const cual = () => lado().querySelector('.pantalla-nombre')?.textContent ?? '';
const filaDe = id => [...raiz.querySelectorAll('#tareas-t .tarea')].find(f => f.dataset.valor.includes(`"${id}"`));
const clic = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const tecla = key => w.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const nombreDe = id => filaDe(id).querySelector('.item-enlace');
const ir = async id => { clic(nombreDe(id)); await dormir(180); };
const boton = n => [...lado().querySelectorAll('.lado-acciones .boton')].find(b => b.textContent.trim().endsWith(n));
const botones = () => [...lado().querySelectorAll('.lado-acciones .boton-texto')].map(b => b.textContent);
const secciones = () => [...lado().querySelectorAll('h2.sec')].map(h => h.textContent.replace(/ \d+$/, ''));
const campos = () => Object.fromEntries([...lado().querySelectorAll('.campo')].map(c => [c.querySelector('.campo-etiqueta').textContent, c.querySelector('.campo-valor').innerHTML]));
const hechos = () => pedidos.filter(p => !['objeto', 'ficha'].includes(p.que) || p.cuerpo);

lista.pintar();
await dormir(40);

// ── 1. elegir abre el panel; las flechas cambian la tarea ──
{
    lista.acciones['lado-cerrar']('');
    assert.equal(lado().innerHTML, '', 'cerrado');
    clic(filaDe('T2')); await dormir(180);
    assert.deepEqual([lado().innerHTML, JSON.parse(q('#tareas-t .tarea.activa').dataset.valor)[1]], ['', 'T2'], 'un clic en lo vacío de una fila solo la elige');
    await ir('T1');
    assert.equal(cual(), 'T1', 'su nombre abre su detalle');
    assert.ok(!filaDe('far-3f9a').hidden && q('.tareas-lista #tareas-t') && q('.tareas-lista #buscar-t'), 'con la lista a la vista, al lado');
    assert.match(lado().textContent, /el cuerpo de T1/);
    const orden = [...raiz.querySelectorAll('#tareas-t .tarea')].filter(f => !f.hidden).map(f => JSON.parse(f.dataset.valor)[2]);
    const cruda = orden[orden.indexOf('T1') - 1];
    const nombre = i => orden[orden.indexOf('T1') + i].replace('obras/README.md:7', 'casilla'), sig = nombre(1), ant = nombre(-1);
    tecla('ArrowDown'); await dormir(180);
    assert.equal(cual(), sig, '↓: el de la siguiente');
    tecla('ArrowUp'); tecla('ArrowUp'); await dormir(180);
    assert.equal(cual(), ant, '↑ ↑: el de la anterior');
    assert.equal(JSON.parse(q('#tareas-t .tarea.activa').dataset.valor)[2], cruda, 'y la fila, marcada');
    assert.ok(!q('#tareas-pie .mensaje'), 'el pie, sin barra propia');
    assert.ok(lista.abierto().fila.ref === cruda, 'y de esa habla la barra de la página');
    // la que llega tarde no pisa a la de ahora; vuelta a elegir, ya está leída
    let soltar; retener = { id: 'T404', hasta: new Promise(r => { soltar = r; }) };
    clic(nombreDe('T404')); await dormir(180);
    assert.match(lado().textContent, /leyendo…/, 'mientras llega, su título y «leyendo…»');
    await ir('T1');
    soltar(); retener = null; await dormir(30);
    assert.equal(cual(), 'T1', 'una respuesta tardía no la pisa');
    // recorriendo rápido, solo se piden la primera y donde se para
    C.ver({ tareas: { n: ++numero, serie: 'a' } });
    await dormir(200);
    pedidos = [];
    for (const id of ['far-3f9a', 'T2', 'leer-9', 'T1']) clic(filaDe(id));
    await dormir(200);
    assert.ok(new Set(pedidos.map(p => p.id)).size <= 2 && cual() === 'T1', `no se pide cada una (${pedidos.map(p => p.id)})`);
}

// ── 2. lo que muestra: de una de archivo, campos, cuerpo e historia; de las demás, lo que tienen, y lo dice ──
{
    await ir('far-3f9a');
    assert.deepEqual(secciones(), ['campos', 'contexto', 'historia']);
    const c = campos();
    assert.deepEqual(Object.keys(c), ['estado', 'quien_la_tiene', 'cierra_cuando', 'dueño', 'impedimento', 'vence', 'prioridad', 'sobre', 'proyecto', 'mundo', 'antes'], 'los de su archivo, en su orden');
    const globo = k => lado().querySelector(`.campo[data-campo="${k}"]`).title;
    assert.ok(['proyecto', 'mundo'].every(k => /sale de su carpeta: múdala para cambiarlo/.test(globo(k))) && !/carpeta/.test(globo('dueno')), 'lo que sale de su carpeta lo dice');
    assert.match(c.estado, /activa/); assert.match(c.prioridad, /P0/, 'un cero se dice'); assert.match(c.antes, /T672/);
    assert.match(c.sobre, /data-valor="\/casa\/obras\/plano\.md"[^>]*>plano\.md<.*data-valor="https:\/\/ejemplo\.cl\/x"/, 'cada enlace, a donde lleva');
    const md = lado().querySelector('.det-r .md');
    assert.ok(md.querySelector('strong') && !md.querySelector('b') && md.dataset.base === 'obras/faro/tareas', 'el cuerpo, en markdown, sin su HTML; sus enlaces, desde su carpeta');
    assert.match(lado().querySelector('.contestar-ficha').textContent, /creada.*a mano.*llegó la pintura/s, 'su historia');
    assert.match(lado().querySelector('.det-pie').textContent, /su archivo: obras\/faro\/tareas\/far-3f9a\.md/);
    // un repintado (el de cada minuto) la deja donde se leía
    lado().scrollTop = 40;
    lista.pintar();
    assert.equal(lado().scrollTop, 40, 'sigue donde se leía');
    await ir('T1');
    assert.deepEqual(secciones(), ['campos', 'contexto', 'historia'], 'una T###, lo mismo');
    const antes = filas;
    filas = filas.map(f => (f.id === 'T1' ? { ...f, prioridad: 1, sube: { por: 'sesión en 3 días', fecha: 'faro#f-1', dia: '2026-12-27', titulo: '' } } : f));
    lista.pintar();
    assert.match(campos().prioridad, />P2 <span class="dim">· hoy P1: sesión en 3 días</, 'la de su archivo y, si subió sola, la de hoy y por qué');
    filas = antes;
    lista.pintar();
    await ir('obras/README.md:7');
    assert.deepEqual(secciones(), ['campos']);
    assert.match(lado().textContent, /no tiene archivo: es una casilla de obras\/README\.md, línea 7\. No guarda historia, contexto/);
    assert.deepEqual(botones(), ['completar'], 'y solo lo que se le puede hacer');
    await ir('leer-9');
    assert.match(lado().textContent, /de afuera.*resumen.*lo que él dice.*no tiene archivo de telar: la trae el proveedor «afuera»/s);
    await ir('nada');
    assert.match(lado().textContent, /el cuaderno.*no tiene archivo de telar: la trae el proveedor «otro», que no da más/s);
    await ir('T404');
    assert.match(lado().textContent, /no pude leerla: .*se cayó el disco/, 'si no se pudo, por qué');
}

// ── 3. las acciones llaman a lo que ya llamaban ──
{
    await ir('far-3f9a');
    assert.deepEqual(botones(), ['completar', 'esperar', 'anotar', 'pasar', 'más']);
    pedidos = []; contesta = [];
    clic(boton('anotar')); await dormir();
    assert.deepEqual(hechos(), [], 'cancelar no manda nada');
    contesta = ['quedó lijada'];
    releidas = 0;
    clic(boton('anotar')); await dormir(40);
    let a = hechos()[0];
    assert.ok(a.que === 'ficha' && a.cuerpo.version === 'v-far-3f9a', 'anotar: la de su ficha, sobre lo que se mira');
    assert.equal(a.cuerpo.params.n ?? a.cuerpo.params.accion, 1, 'la nota, no «escribirle a…»');
    assert.ok(JSON.stringify(a.cuerpo.params).includes('quedó lijada'));
    assert.ok(releidas === 1 && pedidos.some(p => p.que === 'objeto' && p.id === 'far-3f9a'), 'y se relee: ella y la lista');
    pedidos = []; contesta = ['Ana'];
    clic(boton('esperar')); await dormir(40);
    a = hechos()[0];
    assert.ok(a.que === 'ficha' && JSON.stringify(a.cuerpo.params).includes('Ana'), 'esperar: con su lista de personas');
    pedidos = []; contesta = ['firma', 'el contrato', 'el PDF listo'];
    clic(boton('pasar')); await dormir(40);
    a = hechos()[0];
    assert.deepEqual([a.que, a.cuerpo.params, a.cuerpo.version], ['pasar', { impedimento: 'firma', detalle: 'el contrato', preparado: 'el PDF listo' }, 'v-far-3f9a']);
    // «más»: las que no tienen botón, y la fecha es la ventana de la lista
    pedidos = []; contesta = ['cerrar', 'caducó', 'ya no va'];
    clic(boton('más')); await dormir(40);
    assert.deepEqual([hechos()[0].que, hechos()[0].cuerpo.params], ['cerrar', { como: 'caduca', nota: 'ya no va' }]);
    // responder: la decisión que espera, en la ventana de Contestar
    await ir('T2');
    assert.equal(botones()[0], 'responder');
    clic(boton('responder')); await dormir(40);
    assert.deepEqual(contestadas, ['pregunta:casa/x']);
    // completar: el cierre de la lista, al instante; queda elegida otra, y el panel es de ella
    await ir('T1');
    assert.ok(!botones().includes('responder'), 'sin nada que responder, no se ofrece');
    pedidos = [];
    clic(boton('completar')); await dormir(180);
    assert.ok(!filaDe('T1'), 'se fue de la lista');
    a = hechos()[0];
    assert.deepEqual([a.que, a.id, a.cuerpo.params.rol], ['ficha', 'T1', 'hecha'], 'por el rol de siempre');
    assert.ok(cual() && cual() !== 'T1', 'el panel pasa a la que quedó elegida');
    // si su ficha ofrece decir cómo se sabe, el campo está: con lo escrito, vacío, o cancelado
    OPCIONAL = 'cómo se sabe (opcional)';
    for (const id of ['T7', 'T8', 'T9']) { OBJETOS[id] = objeto(id, {}); filas.push(fila(id)); }
    lista.pintar();
    for (const [id, escribe, apretar, espera] of [['T7', 'la factura, en la carpeta', 'b0', 'la factura, en la carpeta'], ['T8', '', 'b0', undefined], ['T9', 'x', 'no', null]]) {
        await ir(id);
        pedidos = [];
        clic(boton('completar')); await dormir(40);
        const d = document.querySelector('dialog[open]');
        const campo = d.querySelector('input.opcional');
        assert.deepEqual([campo.placeholder, hechos().length, !!filaDe(id)], ['cómo se sabe (opcional)', 0, true], 'pregunta antes de cerrarla');
        campo.value = escribe;
        clic(d.querySelector(`[data-accion="${apretar}"]`)); await dormir(180);
        if (espera === null) { assert.ok(!hechos().length && filaDe(id), 'cancelar no la cierra'); continue; }
        a = hechos()[0];
        assert.deepEqual([a.id, a.cuerpo.params.rol, a.cuerpo.params.texto || undefined, !!filaDe(id)], [id, 'hecha', espera, false]);
    }
    OPCIONAL = undefined;
}

// ── 4. cerrarlo y abrirlo; una columna ──
{
    await ir('T2');
    tecla('Escape');
    assert.equal(lado().innerHTML, '', '⎋ lo cierra');
    assert.ok(!salieron.includes('volver'), 'sin salir del dashboard');
    tecla('ArrowUp'); await dormir();
    assert.equal(lado().innerHTML, '', 'cerrado, las flechas no lo abren');
    tecla('Escape');
    assert.ok(salieron.includes('volver'), 'otra vez ⎋, como siempre');
    await ir('T2');
    assert.equal(cual(), 'T2', 'el nombre de una fila lo abre');
    clic(lado().querySelector('[data-accion="lado-cerrar"]'));
    assert.equal(lado().innerHTML, '', 'y su ✕ lo cierra');

    columnas = 1;
    const dos = () => q('.tareas-dos').classList.contains('viendo-detalle');
    lista.pintar();
    clic(nombreDe('T2')); await dormir(180);
    clic(lado().querySelector('[data-accion="lado-volver"]'));
    lista.pintar();
    assert.ok(!dos(), 'en una columna, la elegida sola no tapa la lista');
    raiz.scrollTop = 300;
    await ir('far-3f9a');
    assert.ok(dos() && raiz.scrollTop === 0, 'un clic abre su detalle, desde arriba');
    lista.pintar();
    assert.ok(dos(), 'repintada, sigue en él');
    tecla('Escape');
    assert.ok(!dos() && raiz.scrollTop === 300 && cual() === 'far-3f9a', '⎋ vuelve a la lista donde estaba');
    raiz.scrollTop = 220;
    await ir('far-3f9a');
    assert.ok(dos());
    clic(boton('completar')); await dormir(60);
    assert.ok(!dos() && raiz.scrollTop === 220, 'completada la que se miraba, la lista: no el detalle de otra que no se eligió');
    columnas = 2;
}

// ── 5. un cambio de las tareas relee la que se mira ──
{
    await ir('T2');
    OBJETOS.T2 = { ...OBJETOS.T2, campos: { ...OBJETOS.T2.campos, contexto: 'lo anotó un agente' } };
    C.ver({ tareas: { n: ++numero, serie: 'a' } });
    await dormir(250);
    assert.match(lado().textContent, /lo anotó un agente/, 'sin que nadie la vuelva a elegir');
}

// ── 6. el CSS: dos columnas y una ──
{
    const css = readFileSync(path.join(aqui, '..', 'media', 'css', 'lado-tarea.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const [ancha, angosta] = css.split('@container (max-width: 780px)');
    assert.match(ancha, /\.tareas-dos \{[^}]*grid-template-columns: minmax\(44ch, 1\.25fr\) 1px minmax\(40ch, 1fr\)/);
    assert.match(ancha, /#tarea-lado \{[^}]*position: sticky[^}]*overflow-y: auto/, 'quieto, con su scroll');
    assert.match(angosta, /\.tareas-dos:not\(\.viendo-detalle\) > #tarea-lado, \.tareas-dos\.viendo-detalle:has\([^)]*\) > \.tareas-lista \{ display: none; \}/, 'en una, la lista o el detalle');
    assert.ok(readFileSync(path.join(aqui, '..', 'scripts', 'navegador.mjs'), 'utf8').includes("'lado-tarea'"), 'y va en marco.css');
}
console.log('lado-tarea: bien');
process.exit(0);
