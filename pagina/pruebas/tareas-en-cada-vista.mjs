// Prueba de la regla de docs/principios.md: **una tarea abierta de la persona no desaparece de una lista por ninguna razón que ella no
// pueda ver ahí mismo**. Con una tarea de cada situación (pospuesta, sin fecha, vencida hace mucho, sin proyecto…), cada vista que lista
// tareas tiene que mostrarla o contarla («1 tarea más», «2 próximas»), salvo la de otro mundo que el puesto, que no se ve, no se cuenta y no se nombra; y con muchas, lo que se ve más lo que cuenta tiene que dar todas.
//
// · `LISTAN`: los archivos que leen las tareas del día. Uno nuevo que no esté aquí falla: hay que probar su vista o decir por qué no.
// El inventario entero, en docs/propuestas/reglas-que-esconden-tareas.md. Corre en Node: npm run prueba:tareas-en-cada-vista
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const require = createRequire(import.meta.url);
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'cada-vista-')), 'cada-vista.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement', 'Node',
    'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
    'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
const estilo = w.getComputedStyle.bind(w);
globalThis.getComputedStyle = w.getComputedStyle = el => (el.classList?.contains('tareas-dos') ? { gridTemplateColumns: '600px 1px 400px' } : estilo(el));
globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '{}', headers: new Headers() });

await build({
    stdin: { contents: `export { montarDia } from './vistas/dashboard/vista'; export { PantallaListaTareas } from './vistas/dashboard/lista-tareas';
        export * as D from './vistas/dashboard/dia'; export * as T from './vistas/dashboard/tactica'; export { tactica } from './componentes/tactica';
        export { htmlDetalleProyecto, tareasPorUnidad } from './vistas/dashboard/proyectos';
        export * as E from './vistas/dashboard/esperando'; export { PantallaTodo } from './vistas/dashboard/todo';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { montarDia, PantallaListaTareas, D, T, tactica, htmlDetalleProyecto, tareasPorUnidad, E, PantallaTodo } = require(outfile);
const dormir = (ms = 5) => new Promise(r => setTimeout(r, ms));

const en = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const tarea = (id, o = {}) => ({ texto: `la tarea ${id}`, id, ref: id, proveedor: 'tareas', direccion: `tarea:${id}`, ficha: true, hecho: false, en_curso: false,
    mia: true, impedimento: 'firma', origen: '', url: '', hilo: '', ruta: '', proyecto: 'obras/faro', prioridad: 2, tamano: 'rapida', cuando: null, ...o });
const pospuesta = { mia: false, sera_mia: true, aparece: en(4) };
/** Una abierta de la persona en cada situación en que una lista podría dejarla fuera. */
const SITUACIONES = {
    'sin fecha': {}, 'para hoy': { cuando: en(0) }, 'para más adelante': { cuando: en(60) }, vencida: { cuando: en(-3) }, 'vencida hace mucho': { cuando: en(-90) },
    urgente: { prioridad: 0 }, 'sin impedimento': { impedimento: '' }, 'espera su decisión': { impedimento: '', decision: 'pregunta:casa/x' },
    'en curso': { en_curso: true }, 'sin tamaño': { tamano: '' }, 'de cadencia': { clase_tarea: 'cadencia' }, 'sin proyecto': { proyecto: '' },
    pospuesta: { ...pospuesta }, 'pospuesta y urgente': { ...pospuesta, prioridad: 0 },
    'de un proveedor con pestaña': { proveedor: 'gestor', pestana: 'gestor' },
};
/** Las que van aparte: se cuentan en su línea, y un clic las trae. */
const APARTE = { 'en algún día': { algun_dia: true, impedimento: '' } };
/** Las de otro mundo que el puesto: ninguna vista las muestra, las cuenta ni las nombra (docs/principios.md), tampoco si son de la persona. */
const DE_OTRO_MUNDO = { 'de otro mundo': {}, 'urgente': { prioridad: 0 }, vencida: { cuando: en(-3) }, pospuesta: { ...pospuesta }, 'en algún día': { algun_dia: true },
    'un cierre': { hecho: true, cierre: { como: 'hecha', razon: 'inferida: ya pasó', fecha: en(-1) } } };
const dia = filas => D.soloDelMundo({ ahora: '', fecha: en(0), nombreDia: '', semana: 1, agenda: [], declarados: ['tareas'], fallas: [], numeros: {}, ...D.repartir(filas, en(0)) }, m => m !== 'casa');
const enCaja = html => { const c = document.createElement('div'); c.innerHTML = html; return c; };

/** La pestaña «tareas» como queda en ese orden: sus secciones abiertas o plegadas, con su cuenta a la vista. */
const lista = orden => async filas => {
    localStorage.clear();
    const raiz = document.createElement('div');
    document.body.appendChild(raiz);
    let l;
    const vista = montarDia(raiz, m => l?.acciones[m.accion]?.(m.valor ?? '', m));
    l = new PantallaListaTareas({
        pantalla: 'revisar', teclas: new Map(), panel: { visible: true }, ir() {}, montar() {}, accion: async () => {},
        pintar: h => vista.pintar(h.join('')), parcial: (id, h) => vista.parcial(id, h), dia: () => dia(filas), diaLeido: async () => dia(filas), actualizar: async () => {},
        tareas: { decididas: new Set(), olvidarFicha() {} }, contestar: async () => true, proyectos: { deFila: () => undefined, asegurar: async () => {} },
    });
    l.pintar(); await dormir();
    // agrupada, u ordenada por una columna
    if (orden) raiz.querySelector(`.orden [data-id="tareas:${orden}"], .encabezado [data-orden-tareas="${orden}"]`).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const caja = raiz.querySelector('#tareas-t');
    const aparte = [...raiz.querySelectorAll('.tareas-aparte')].filter(x => !x.hidden);
    const dicen = aparte.reduce((n, x) => n + Number(x.querySelector('.tareas-aparte-n').textContent), 0), antes = [...caja.querySelectorAll('.tarea')].filter(f => !f.hidden).length;
    for (const x of aparte) x.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const trae = [...caja.querySelectorAll('.tarea')].filter(f => !f.hidden).length - antes;
    for (const x of aparte) x.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const ids = [...caja.querySelectorAll('.tarea')].filter(f => !f.hidden).map(f => f.dataset.ref);
    const texto = raiz.querySelector('.tareas-lista').textContent;
    raiz.remove();
    return { ids, cuenta: dicen, trae, texto };
};
const idsDe = c => [...new Set([...c.querySelectorAll('[data-ref], [data-valor]')].flatMap(x => [x.dataset.ref ?? '', ...(x.dataset.valor ?? '').match(/\bT\d+\b/g) ?? []]))].filter(x => /^T\d+$/.test(x));
const suma = (c, ...res) => res.reduce((n, re) => n + [...c.textContent.matchAll(re)].reduce((m, x) => m + Number(x[1]), 0), 0);
const detalle = pane => async filas => {
    const d = dia(filas.filter(f => f.proyecto));
    const p = { ruta: 'obras/faro', nombre: 'Faro', arquetipo: 'proyecto', area: '' };
    const c = enCaja(htmlDetalleProyecto({ p, pendientes: D.pendientes(d), proximas: D.proximas(d), algunDia: D.deAlgunDia(d), aviso: '', readme: undefined })).querySelector(`[data-pane="${pane}"]`);
    const de = c.textContent.match(/(\d+) de (\d+)/);
    return { ids: idsDe(c), cuenta: de ? Number(de[2]) - Number(de[1]) : suma(c, /(\d+) para algún día/g) };
};
/** Cada vista: de unas filas, cuáles se ven y cuántas más dice que hay. */
const VISTAS = {
    ...Object.fromEntries(['', 'revision', 'proy', 'cla', 'resp', 'dias', 'desde', 'pri', 'est', 'tipo', 'ordtam', 'ref', 'alfa'].map(o => [`tareas${o && `, por ${o}`}`, lista(o)])),
    táctica: async filas => {
        const esperas = filas.filter(f => f.decision).map(f => ({ direccion: f.decision, tipo: 'pregunta', clase: 'decide', titulo: 'una decisión', resumen: '', enlaces: [], maquina: '', desde: en(-1),
            campos: { tarea: { direccion: f.direccion, titulo: f.texto } } }));
        const c = enCaja(tactica(T.armar({ dia: dia(filas), esperas, ahora: Date.now(), pestanas: [] }).tactica));
        const porDecision = filas.filter(f => f.decision && c.innerHTML.includes(f.decision)).map(f => f.ref);
        return { ids: [...new Set([...idsDe(c), ...porDecision])], texto: c.textContent, cuenta: suma(c, /\+(\d+) más/g, /(\d+) tareas? más/g, /(\d+) para algún día/g) };
    },
    'un proyecto, su resumen': detalle('resumen'),
    'un proyecto, sus pendientes': detalle('pendientes'),
    'la tabla de proyectos, su cuenta': async filas => ({ ids: [], cuenta: tareasPorUnidad(dia(filas), ['obras/faro']).get('obras/faro')?.length ?? 0 }),
    'Todo, su cuenta': async filas => ({ ids: [], cuenta: Object.values(new PantallaTodo({ dia: () => dia(filas), pantalla: '' }, () => [{ clave: 'revisar', nombre: 'tareas' }], () => [])
        .fuentes()[0].cuenta).reduce((n, x) => n + x, 0) }),
};
/** Lo que una vista no trae porque no es de ahí: la de un proyecto, la que no es de ninguno; el resumen y las cuentas de proyectos y de Todo,
 *  lo que va aparte (llevan a una lista que sí lo dice). */
const NO_ES_DE_AHI = new Set([...['un proyecto, su resumen', 'un proyecto, sus pendientes', 'la tabla de proyectos, su cuenta'].map(v => `${v}|sin proyecto`),
    ...['un proyecto, su resumen', 'la tabla de proyectos, su cuenta', 'Todo, su cuenta'].flatMap(v => Object.keys(APARTE).map(k => `${v}|${k}`))]);

const falla = [];
const anotar = (clave, bien, dice) => { if (!bien) falla.push(`${clave}: ${dice}`); };
for (const [vista, ver] of Object.entries(VISTAS)) {
    for (const [como, o] of Object.entries({ ...SITUACIONES, ...APARTE })) {
        if (NO_ES_DE_AHI.has(`${vista}|${como}`)) continue;
        const r = await ver([tarea('T1', o)]);
        anotar(`${vista}|${como}`, r.ids.includes('T1') || r.cuenta === 1, 'no se ve, y nada dice que falta');
        if (como in APARTE && 'trae' in r) anotar(`${vista}|${como}`, r.trae === r.cuenta, `dice ${r.cuenta} y un clic trae ${r.trae}`);
    }
    for (const [como, o] of Object.entries(DE_OTRO_MUNDO)) {
        const r = await ver([tarea('T1', { ...o, mundo: 'casa' })]);
        anotar(`${vista}|de otro mundo, ${como}`, !r.ids.length && !r.cuenta && !/mundo/.test(r.texto ?? ''), 'la muestra, la cuenta o la nombra');
    }
    // muchas a la vez: los topes, y sus cuentas
    const todas = Object.entries(SITUACIONES).filter(([k]) => k !== 'sin proyecto').flatMap(([, o], i) => [0, 1, 2].map(j => tarea(`T${i * 3 + j + 1}`, o.decision ? { ...o, decision: `pregunta:casa/x${i}${j}` } : o)));
    const r = await ver(todas);
    anotar(`${vista}|muchas`, r.ids.length + r.cuenta === todas.length, `se ven ${r.ids.length} y cuenta ${r.cuenta} más, de ${todas.length}`);
}
// un cierre deducido de una suya: puede seguir abierta, y está en lo mío hasta que alguien lo confirme; el de otro, solo en la revisión
for (const [de, o, va] of [['suya', { mia: false, sera_mia: true }, true], ['de otro', { mia: false, dueno: 'Leo' }, false]])
    assert.equal((await VISTAS['tareas']([tarea('T1', { ...o, hecho: true, cierre: { como: 'hecha', razon: 'inferida: ya pasó', fecha: en(-1) } })])).ids.includes('T1'), va, `el cierre deducido de una ${de}`);
// «esperando» lista lo que tiene otro: con esas, en cada situación
for (const [como, o] of Object.entries(SITUACIONES)) {
    const c = enCaja(E.cuerpo(E.compromisos(D.todasDe(dia([tarea('T1', { ...o, mia: false, sera_mia: false, impedimento: '', pestana: '', dueno: 'Leo' })]))), () => true).join(''));
    anotar(`esperando|${como}`, idsDe(c).includes('T1'), 'no se ve');
}
assert.deepEqual(falla, [], 'una tarea abierta de la persona desaparece de una lista sin que se vea por qué');

// ── los archivos que leen las tareas del día ──
const LISTAN = {
    'vistas/dashboard/dia.ts': 'las lee y las reparte', 'vistas/dashboard/optimista.ts': 'lo que cambia al instante', 'vistas/dashboard/panel.ts': 'el día, filtrado por el mundo',
    'vistas/dashboard/lista-tareas.ts': 'probada', 'vistas/dashboard/tactica.ts': 'probada', 'vistas/dashboard/proyectos.ts': 'probada: el detalle y las cuentas de la tabla',
    'vistas/dashboard/esperando.ts': 'probada, con lo que tiene otro',
    'vistas/dashboard/tareas.ts': 'la pestaña de un proveedor (un feed), donde una suya está además de en la lista, y la ficha de una', 'vistas/dashboard/todo.ts': 'probada: su cuenta',
    'vistas/dashboard/bloques.ts': 'el estado de una tarea que nombra un correo, no una lista', 'vistas/dashboard/tareas-sueltas.ts': 'las de un correo: tareas-de-correo.mjs',
    'vistas/hilos.ts': 'las casillas del documento de un hilo', 'vistas/hilos-familia.ts': 'lo mismo',
    'componentes/tactica.ts': 'el dibujo de Táctica', 'componentes/muestras-tactica.ts': 'datos de mentira', 'componentes/catalogo.ts': 'datos de mentira',
};
const leen = [];
const mirar = d => { for (const x of readdirSync(path.join(src, d), { withFileTypes: true })) {
    const r = path.posix.join(d, x.name);
    if (x.isDirectory()) mirar(r);
    else if (x.name.endsWith('.ts') && /(?<![.\w])(?:pendientes|proximas|todasDe|repartir)\(|\b(?:dia|d|j)(?:\(\))?[?!]?\.pendientes\b/.test(readFileSync(path.join(src, r), 'utf8').replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, ''))) leen.push(r);
} };
mirar('');
assert.deepEqual(leen.filter(x => !(x in LISTAN)).sort(), [], 'lee las tareas y no está en LISTAN: prueba su vista aquí, o di por qué no');

console.log('tareas-en-cada-vista: ok');
process.exit(0);
