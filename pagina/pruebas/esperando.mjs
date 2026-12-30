// Prueba de «tareas › esperando» (src/vistas/dashboard/esperando.ts): qué tareas entran (las que esperan a alguien y las
// delegadas; las de la persona no), cómo se juntan las personas (un nombre de pila con el entero que empieza así, si hay
// uno solo), el orden (la persona que debe hace más primero; en cada una, las que esperan antes que las delegadas), lo que
// cada fila suma a la tabla de «tareas» (qué clase es, hace cuánto la tiene otro, lo último que pasó), el cuerpo entero (una
// sección por persona, los filtros con sus cuentas, «leyendo» antes de tener las tareas) y que sea una subpestaña de tareas.
// Y con la pantalla de verdad en un DOM (happy-dom): plegar, buscar y filtrar sin que falte ninguna que calza, ordenar adentro de
// cada persona, y cambiar una celda y deshacerlo, también si la tarea dejó de ser de otro.
// Corre en Node: npm run prueba:esperando
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'esperando-')), 'esperando.cjs');
const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'HTMLDetailsElement', 'Node',
    'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
    'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'getComputedStyle'])
    globalThis[k] = k === 'window' ? w : typeof w[k] === 'function' && k === 'getComputedStyle' ? w[k].bind(w) : w[k] ?? globalThis[k];
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = () => {};
await build({ stdin: { contents: "export * from './vistas/dashboard/esperando'; export { yo, repartir, conLoSalido } from './vistas/dashboard/dia'; export { conLoPendiente } from './vistas/dashboard/optimista'; export { montarDia } from './vistas/dashboard/vista';"
    + " export { SUBPESTANAS, SECCION_DE_PANTALLA, ICONO_VISTA, BARRA_DE } from './vistas/dashboard/pantalla';",
    resolveDir: path.join(aqui, '..', 'src'), loader: 'ts' }, bundle: true,
    platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning', loader: { '.css': 'text' } });
const E = require(salida);
const { compromisos, claves, deudores, filaDe, cuerpo, resumen, yo } = E;

yo.persona = 'ana';
yo.nombres = ['Ana Pérez'];
const AHORA = Date.parse('2026-11-26T12:00:00');
// una tarea como la entrega pendientes() (dia.ts): la fila del proveedor y los días al plazo
const tarea = (id, mas = {}, dias = null) => ({
    fila: { texto: `lo de ${id}`, hecho: false, en_curso: false, id, origen: 'tareas', ref: id, hilo: '', ruta: '', proveedor: 'tareas',
        cuando: dias === null ? null : '2026-11-30', url: '', ficha: true, prioridad: 2, ...mas },
    ref: id, texto: `lo de ${id}`, hilo: '', cuando: dias === null ? '' : '2026-11-30', dias, enCurso: false, avance: '', urgencia: 0, urgente: false,
});
const LISTA = [
    tarea('T1', { espera: '@Inés Rojas', desde: '2026-10-15 16:59', ultimo: { fecha: '2026-11-12 10:00', tipo: 'nota', texto: 'llegaron los **repos**' } }, -38),
    tarea('T2', { espera: 'Inés Rojas', dueno: 'Tomás', desde: '2026-10-22 13:11' }),
    tarea('T3', { dueno: 'Leo', desde: '2026-11-03 09:10', ultimo: { fecha: '2026-11-03 09:10', tipo: 'edita', texto: 'dueño Leo' } }, 4),
    tarea('T4', { dueno: 'Leo Martín', desde: '2026-11-10 12:00' }, -1),
    tarea('T5', { dueno: 'Ana' }),            // a nombre de la persona: suya
    tarea('T6', {}),                          // sin dueño: suya
    tarea('T7', { espera: 'legal', desde: '2026-09-02' }),
    tarea('T8', { dueno: 'Carla' }),          // un telar de antes: sin desde ni lo último
    tarea('T9', { espera: 'Inés Rojas', dueno: 'ana pérez', desde: '2026-11-01' }),  // espera, y la hace la persona: no lo dice
];

// 1. qué entra: lo que espera a alguien (por a quién) y lo delegado (por quién la hace); lo de la persona, no
{
    const cs = compromisos(LISTA);
    assert.deepEqual(cs.map(c => [c.p.ref, c.clase, c.persona]), [
        ['T1', 'espera', 'Inés Rojas'], ['T2', 'espera', 'Inés Rojas'], ['T3', 'delegada', 'Leo'], ['T4', 'delegada', 'Leo Martín'],
        ['T7', 'espera', 'legal'], ['T8', 'delegada', 'Carla'], ['T9', 'espera', 'Inés Rojas']]);
    // la que espera y la hace otro lo dice; la que la hace la persona, no
    assert.equal(cs.find(c => c.p.ref === 'T2').dueno, 'Tomás');
    assert.equal(cs.find(c => c.p.ref === 'T9').dueno, '');
    // desde, en ISO de este reloj (Safari no lee la fecha con espacio)
    assert.equal(cs[0].desde, '2026-10-15T16:59');
    assert.equal(cs.find(c => c.p.ref === 'T8').desde, '');
}

// 2. las personas: «Leo» va con «Leo Martín» (hay uno solo que empieza así); con dos, queda aparte
{
    const m = claves(['Leo', 'Leo Martín', 'Raúl', 'Raúl Soto', 'Raúl Vera', 'legal']);
    assert.equal(m.get('Leo').nombre, 'Leo Martín');
    assert.equal(m.get('Leo').clave, m.get('Leo Martín').clave);
    assert.equal(m.get('Raúl').nombre, 'Raúl');
    assert.equal(m.get('legal').clave, 'legal');
}

// 3. el orden: la persona que debe hace más primero; en cada una, las que esperan antes que las delegadas, de la más
// vieja a la más nueva; lo que no dice desde cuándo, al final
{
    const ds = deudores(compromisos(LISTA));
    assert.deepEqual(ds.map(d => d.nombre), ['legal', 'Inés Rojas', 'Leo Martín', 'Carla']);
    assert.deepEqual(ds[1].compromisos.map(c => c.p.ref), ['T1', 'T2', 'T9']);
    assert.deepEqual(ds[2].compromisos.map(c => c.p.ref), ['T3', 'T4']);
    const mezcla = deudores(compromisos([tarea('A', { dueno: 'Leo', desde: '2026-10-01' }), tarea('B', { espera: 'Leo', desde: '2026-11-01' })]));
    assert.deepEqual(mezcla[0].compromisos.map(c => c.clase), ['espera', 'delegada']);
}

// 4. lo que una fila suma a la tabla: de qué clase es, hace cuánto la tiene otro, quién la hace si se espera a alguien más, y lo último
{
    const cs = compromisos(LISTA), de = ref => filaDe(cs.find(c => c.p.ref === ref), undefined, AHORA).deOtro;
    assert.deepEqual([de('T1').hace, de('T2').hace, de('T8').hace], ['5sem', '4sem', '']);
    assert.deepEqual([de('T1').clase.tono, de('T1').clase.ayuda], ['atencion', 'espera a Inés Rojas desde 2026-10-15 16:59']);
    // la delegada: la persona en la tinta de lo que es de otro
    assert.deepEqual([de('T3').clase.tono, de('T3').clase.ayuda], ['remoto', 'delegada: la hace Leo desde 2026-11-03 09:10']);
    // lo último: sin el markdown, con cuánto hace; entero en su globo
    assert.equal(de('T1').ultimo.texto, 'llegaron los repos · 2sem');
    assert.match(de('T1').ultimo.ayuda, /2026-11-12 10:00, nota/);
    assert.equal(de('T8').ultimo, undefined, 'un telar de antes no lo dice');
    assert.deepEqual([de('T2').nota?.texto, de('T9').nota], ['la hace Tomás', undefined]);
}

// 5. el cuerpo: buscador, filtros con sus cuentas, la tabla con una sección por persona, y los vacíos
{
    const cs = compromisos(LISTA);
    const raiz = document.createElement('div');
    raiz.innerHTML = cuerpo(cs, { ahora: AHORA }).join('');
    assert.ok(raiz.querySelector('#buscar-esperando'));
    assert.deepEqual([...raiz.querySelectorAll('.filtros-op')].map(b => b.textContent.replace(/\s+/g, ' ').trim()), ['esperan 4', 'delegadas 3', 'vencidas 2']);
    assert.deepEqual([...raiz.querySelectorAll('.item.cabecera')].map(c => c.dataset.persona), ['legal', 'ines rojas', 'leo martin', 'carla']);
    assert.deepEqual([...raiz.querySelectorAll('.tareas-enc [data-col]')].map(c => c.dataset.col),
        ['prioridad', 'ref', 'nombre', 'tipo', 'unidad', 'dueno', 'tamano', 'vence', 'hace', 'desde', 'estrella'], 'las columnas de «tareas», y hace cuánto');
    const t1 = raiz.querySelector('.tarea[data-ref="T1"]');
    assert.match(t1.querySelector('.tarea-ultimo').textContent, /↳ llegaron los repos · 2sem/);
    assert.equal(t1.querySelector('.tarea-nombre > [data-accion]').dataset.accion, 'tarea', 'el nombre abre su ficha');
    assert.equal(t1.querySelector('.tarea-tipo'), null, 'el tipo aquí no filtra');
    assert.match(cuerpo([], { leyendo: true }).join(''), /leyendo las tareas…/);
    assert.match(cuerpo([]).join(''), /nadie te debe nada/);
    assert.equal(resumen(cs), '7 que tiene otro (4 esperan, 3 delegadas) · 4 personas');
}

// 6. es una subpestaña de tareas: tras la lista de las pendientes, con su ícono y su globo, y la barra de tareas
{
    assert.deepEqual(E.SUBPESTANAS.tareas.map(x => x[1]), ['pendientes', 'esperando', 'rutinas', 'barrido']);
    assert.equal(E.SECCION_DE_PANTALLA.esperando, 'tareas');
    assert.ok(E.ICONO_VISTA.esperando[0]);
    assert.deepEqual(E.BARRA_DE.esperando, ['tareas', 'cian']);
}

// 7. la pantalla de verdad
{
    const pedidos = [];
    let numero = 1;
    globalThis.fetch = async (url, init = {}) => {
        const ruta = decodeURIComponent(new URL(String(url), 'http://localhost').pathname).replace(/^\/api/, '');
        const json = d => ({ ok: true, status: 200, json: async () => d, text: async () => JSON.stringify(d), headers: new Headers({ 'X-Telar-Cambios': `tareas=${numero}:a` }) });
        if (init.method && init.method !== 'GET') { numero++; pedidos.push([ruta, JSON.parse(init.body ?? '{}').params]); return json({ accion: 'x', resultado: { tipo: 'hecho', hecho: 'listo' } }); }
        if (/\/ficha$/.test(ruta)) return json({ titulo: 'x', bloques: [], acciones: [{ nombre: 'responsable…', rol: 'dueno', opciones: ['Leo Martín', 'Carla'] }] });
        return json({ objetos: [] });
    };
    const filas = LISTA.map(p => ({ ...p.fila, cuando: p.dias === null ? null : p.dias < 0 ? '2026-11-20' : '2026-11-30', direccion: `tarea:${p.fila.id}`, mia: !p.fila.espera && !p.fila.dueno }));
    const dia = () => ({ ahora: '', fecha: '2026-11-26', nombreDia: '', semana: 1, agenda: [], declarados: ['tareas'], fallas: [], numeros: {}, ...E.repartir(filas, '2026-11-26') });
    const raiz = document.createElement('div');
    document.body.appendChild(raiz);
    let pantalla;
    const vista = E.montarDia(raiz, m => { void pantalla?.acciones[m.accion]?.(m.valor, m); });
    const nada = async () => {};
    pantalla = new E.PantallaEsperando({ pantalla: 'esperando', panel: { visible: true }, teclas: new Map(), montar() {}, ir() {}, actualizar: nada, diaLeido: async () => dia(),
        dia: () => E.conLoPendiente(E.conLoSalido(dia())), pintar: h => vista.pintar(h.join('')), parcial: (id, h) => vista.parcial(id, h),
        tareas: { olvidarFicha() {} }, proyectos: { deFila: () => undefined, asegurar: nada } });
    const dormir = (ms = 30) => new Promise(r => setTimeout(r, ms));
    await pantalla.acciones.esperando(); await dormir();
    const q = s => raiz.querySelector(s), clic = el => { assert.ok(el, 'hay dónde hacer clic'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
    const seVe = () => [...raiz.querySelectorAll('.tareas-t > :is(.cabecera, .tarea)')].filter(x => !x.hidden).map(x => x.dataset.ref ?? `${x.dataset.nombre} ${x.querySelector('.item-cuenta')?.textContent.trim() ?? ''}`.trim());
    const cab = n => q(`.item.cabecera[data-persona="${n}"]`), escribir = v => { const b = q('#buscar-esperando'); b.value = v; b.dispatchEvent(new w.Event('input', { bubbles: true })); };
    const refs = () => seVe().filter(x => /^T\d/.test(x));
    assert.deepEqual(refs(), ['T7', 'T1', 'T2', 'T9', 'T3', 'T4', 'T8']);

    // plegar una persona, y que siga plegada al repintar
    clic(cab('ines rojas'));
    assert.deepEqual(refs(), ['T7', 'T3', 'T4', 'T8']);
    pantalla.pintar();
    assert.deepEqual(refs(), ['T7', 'T3', 'T4', 'T8']);
    assert.ok(!cab('ines rojas').hidden, 'su cabecera sigue ahí, con cuántas son');
    // buscando o filtrando se abre si tiene algo que calza: ninguna falta sin que se vea por qué
    escribir('repos');
    assert.deepEqual(refs(), ['T1'], 'lo último que pasó también se busca, y en una plegada');
    assert.match(q('#esperando-cuenta').textContent, /^1 de 7$/);
    escribir('');
    clic(q('.filtros-op[data-id="cuales:vencida"]'));
    assert.deepEqual(refs(), ['T1', 'T4']);
    clic(q('.filtros-op[data-id="cuales:vencida"]'));
    assert.deepEqual(refs(), ['T7', 'T3', 'T4', 'T8'], 'al soltarlo, plegada como estaba');
    clic(cab('ines rojas'));

    // una columna ordena adentro de cada persona; otro clic, el de siempre
    clic(q('[data-orden-esperando="ref"]'));
    assert.deepEqual(refs(), ['T7', 'T9', 'T2', 'T1', 'T4', 'T3', 'T8']);
    pantalla.pintar();
    assert.deepEqual(refs(), ['T7', 'T9', 'T2', 'T1', 'T4', 'T3', 'T8'], 'y se recuerda');
    clic(q('[data-orden-esperando="ref"]'));
    assert.deepEqual(refs(), ['T7', 'T1', 'T2', 'T9', 'T3', 'T4', 'T8']);

    // cambiar una celda: la fila al tiro, telar lo suyo, y deshacer en el pie
    const celda = (ref, campo) => q(`.tarea[data-ref="${ref}"] .celda[data-campo="${campo}"]`);
    const elegir = async que => {
        await dormir();
        const op = [...document.querySelectorAll('.ventana-menu .item[data-k]')].find(x => x.textContent.trim().replace(/^[^\p{L}\d]+/u, '').startsWith(que));
        assert.ok(op, `«${que}» entre lo que se ofrece`);
        clic(op); await dormir(50);
    };
    clic(celda('T3', 'tamano')); await elegir('larga');
    assert.match(celda('T3', 'tamano').textContent, /larga/);
    assert.deepEqual(pedidos.at(-1), ['/objetos/tarea:T3/acciones/editar', { tamano: 'larga' }]);
    // la que pasa a otra persona cambia de sección
    clic(celda('T3', 'dueno')); await elegir('Carla');
    assert.equal(q('.tarea[data-ref="T3"]').dataset.persona, 'carla');
    clic(q('#campos-pie [data-accion="campo-deshacer"]')); await dormir(50);
    assert.equal(q('.tarea[data-ref="T3"]').dataset.persona, 'leo martin');
    // la que se deja sin nadie ya no la tiene otro: sale, y se puede deshacer
    clic(celda('T4', 'dueno')); await dormir();
    clic([...document.querySelectorAll('.ventana-menu .item[data-k]')].find(x => /quitar|sin asignar/.test(x.textContent))); await dormir(50);
    assert.equal(q('.tarea[data-ref="T4"]'), null);
    clic(q('#campos-pie [data-accion="campo-deshacer"]')); await dormir(50);
    assert.equal(q('.tarea[data-ref="T4"]')?.dataset.persona, 'leo martin', 'vuelve a donde estaba');
}

console.log('esperando: ok');
process.exit(0);
