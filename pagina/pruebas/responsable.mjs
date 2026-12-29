// Prueba del responsable de «tareas › pendientes» (vistas/dashboard/vista.ts, `pasaDueno`, `aplicarTareas`,
// `abrirFiltro`; dia.ts, `grupoDuenos`, `fueraDe`), por el camino de la persona: la lista pintada (lista-tareas.ts),
// montada en la página (`montarDia`), y los grupos plegados («responsable», «área») elegidos en su menú de verdad
// (web/interfaz.ts, `menu`), no con un clic en la opción escondida (ese clic lo atiende el grupo: abre el menú).
//
// · abre en «mías»: lo que telar dice que es de la persona (`mia`: un impedimento que le toca, o una decisión suya), y nada
//   más: ni lo sin dueño, ni lo que solo lleva su nombre, ni una casilla. «las demás», con su cuenta, a un clic en el menú; una
//   casilla con el responsable heredado de otra persona lleva su «→ Leo» tenue;
// · sin ninguna mía, la lista vacía no se lee como «no hay nada»: dice quién tiene las demás, y un clic las muestra;
// · «fuera de formato» (reemplazó a «sin responsable», 14-dic-2026): una casilla que no dice de quién es, o que solo copia
//   una tarea, no está en «mías», en «las demás» ni en «todas» (sin responsable puesto), ni en sus cuentas; se ve solo con
//   su filtro, con su cuenta y su motivo debajo, tenue. Lo guardado con «sin responsable» pasa a «fuera de formato»;
// · la cuenta de «todas» y la del buscador, sobre lo del responsable puesto: con solo él, el buscador no cuenta nada;
// · lo elegido se recuerda, también soltarlo; un estado guardado sin responsable pasa a «mías» una vez (`tdv`);
// · el área, plegada también, filtra por su menú.
// Corre en Node: npm run prueba:responsable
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
const src = path.join(aqui, '..', 'src');
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'responsable-')), 'responsable.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'Node', 'Event',
    'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'getComputedStyle', 'requestAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '{}' });

await build({
    stdin: { contents: `export { PantallaListaTareas } from './vistas/dashboard/lista-tareas'; export { conDueno, deSuUnidad, pendientes, yo } from './vistas/dashboard/dia';
        export { filaTarea } from './vistas/dashboard/fila-tarea';
        export { montarDia } from './vistas/dashboard/vista';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { PantallaListaTareas, conDueno, deSuUnidad, filaTarea, pendientes, yo, montarDia } = require(outfile);
const dormir = ms => new Promise(r => setTimeout(r, ms));
const LLAVE = 'telar.dashboard.estado';

yo.persona = 'ana';
const tarea = (id, o = {}) => ({ texto: `la tarea ${id}`, id, ref: id, proveedor: 'tareas', direccion: `tmundo:${id}`, ficha: true, hecho: false,
    en_curso: false, origen: 'tareas', cuando: null, url: '', hilo: '', ruta: '', mundo: 'trabajo', ...o });
// una casilla de un documento: sin ficha ni proveedor
const vineta = (id, o = {}) => ({ ...tarea(id, o), proveedor: '', ficha: false, direccion: '', origen: 'casa/faro/README.md', ruta: 'casa/faro/README.md',
    dueno_de: o.dueno ? 'linea' : '', fuera_de_formato: '', ...o });
const DIA = { ahora: '2026-11-24T10:00:00', fecha: '2026-11-24', nombreDia: 'martes', semana: 48, agenda: [], declarados: ['tareas'], fallas: [],
    pendientes: [
        tarea('T1', { mia: true, decision: 'pregunta:casa/x' }),        // espera una decisión mía
        tarea('T2', { mia: true, impedimento: 'firma · la notaría', dueno: 'Ana Pérez', cuando: '2026-11-20' }),  // la hago yo, vencida
        tarea('T5', { mia: false, dueno: 'Ana Pérez' }),                // a mi nombre, y nada se lo impide a un agente
        tarea('T6', { mia: false }),                                    // sin dueño
        tarea('T3', { mia: false, dueno: 'Leo', cuando: '2026-11-21' }),            // de otro, vencida
        tarea('T4', { mia: false, dueno: 'Leo', mundo: 'personal' }),                // de otro
        vineta('faro:1', { mundo: 'personal', fuera_de_formato: 'no dice de quién es' }),          // fuera de formato
        vineta('faro:2', { mundo: 'personal', dueno: 'Ana Pérez', dueno_de: 'documento' }),      // heredada: una casilla no es mía
        vineta('faro:3', { dueno: 'Leo Ruiz', dueno_de: 'documento' }),                         // heredada, de otro
        vineta('faro:4', { dueno: 'Ana Pérez', dueno_de: 'documento', fuera_de_formato: 'copia la tarea T1' }),  // copia
    ] };
const tablero = {
    pantalla: 'revisar', teclas: new Map(), ir(p) { this.pantalla = p; }, pintar() {}, montar() {}, parcial() {},
    dia: () => DIA, diaLeido: async () => {}, actualizar: async () => {}, tareas: { decididas: new Set(), olvidarFicha() {} },
    proyectos: { deFila: () => undefined, asegurar: async () => false },
};
let html = '';
tablero.pintar = h => { html = h.join(''); };
new PantallaListaTareas(tablero).pintar();

/** La página montada con lo guardado (`guardado`, o nada), y la lista pintada en ella. */
function montar(guardado) {
    document.body.innerHTML = '';
    localStorage.clear();
    if (guardado) localStorage.setItem(LLAVE, JSON.stringify(guardado));
    const raiz = document.createElement('div');
    document.body.appendChild(raiz);
    montarDia(raiz, () => {}).pintar(html);
    return raiz;
}
const q = s => document.querySelector(s);
const visibles = () => [...document.querySelectorAll('#tareas-t .tarea')].filter(f => !f.hidden).map(f => JSON.parse(f.dataset.valor)[1]);
const cuenta = id => q(`.filtros-op[data-id="${id}"] .filtros-cuenta`).textContent;
const guardado = () => JSON.parse(localStorage.getItem(LLAVE) ?? '{}');
const clic = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
/** Abre el grupo plegado en su menú y elige la opción que dice `nombre`, como la persona. Devuelve lo que ofrecía. */
async function elegirEnMenu(grupo, nombre, sigue = false) {
    clic(q(`.filtros-grupo.plegado[data-grupo="${grupo}"]`));
    await dormir(20);
    const items = [...document.querySelectorAll('.ventana-menu .item')];
    assert.ok(items.length, `el menú de «${grupo}» se abrió`);
    const ofrecia = items.map(i => i.textContent.replace(/\s+/g, ' ').trim());
    const it = items.find(i => i.querySelector('.item-titulo')?.textContent.trim() === nombre);
    assert.ok(it, `«${nombre}» en el menú de «${grupo}»: ${ofrecia.join(' | ')}`);
    clic(it);
    await dormir(20);
    assert.equal(!!document.querySelector('.ventana-menu'), sigue, 'el menú sigue abierto solo si se pueden elegir varios');
    return ofrecia;
}

const fila = id => [...document.querySelectorAll('#tareas-t .tarea')].find(f => JSON.parse(f.dataset.valor)[1] === id);

// 1. sin nada guardado: abre en «mías»; todas, a un clic, con su cuenta; lo fuera de formato va con todas, y dice por qué
const TODAS = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'faro:1', 'faro:2', 'faro:3', 'faro:4'];
{
    montar();
    assert.deepEqual(visibles().sort(), ['T1', 'T2'], 'lo mío; ni lo sin dueño, ni lo que solo lleva mi nombre, ni una casilla, ni lo de Leo');
    assert.ok(q('.filtros-op[data-id="ver:mias"]').classList.contains('si'), '«mías», la que rige');
    assert.deepEqual(['ver:mias', 'ver:urgentes', 'ver:vencidas', 'ver:todas'].map(cuenta), ['2', '1', '1', '10'], 'cada una con su cuenta');
    assert.equal(q('#tareas-t-cuenta').textContent, '', 'sin otro filtro, el buscador no dice «2 de 10»');
    clic(q('.filtros-op[data-id="ver:todas"]'));
    assert.deepEqual(visibles().sort(), TODAS, 'todas');
    assert.equal(guardado().ver, 'todas', 'se recuerda');
    assert.ok(q('#tareas-puestos').hidden, '«todas» no esconde nada: sin pastilla');
    const heredada = [...fila('faro:3').querySelectorAll('.de-dueno [class*="tenue"]')].map(x => x.textContent);
    assert.ok(heredada.some(t => t.includes('Leo Ruiz')), `el responsable heredado, tenue: ${fila('faro:3').innerHTML}`);
    assert.ok(![...fila('T3').querySelectorAll('[class*="tenue"]')].some(x => x.textContent.includes('Leo')), 'el de la línea, no');
    const motivo = id => [...fila(id).querySelectorAll('.tarea-notas .tarea-nota')].map(x => x.textContent.trim());
    assert.ok(motivo('faro:1').includes('no dice de quién es'), `su motivo: ${motivo('faro:1')}`);
    assert.ok(motivo('faro:4').includes('copia la tarea T1'), `su motivo: ${motivo('faro:4')}`);
    assert.ok(!motivo('faro:2').some(t => /dice de quién|copia/.test(t)), 'la que cumple el formato no dice nada');
    const buscar = q('#buscar-t');
    buscar.value = 'faro'; buscar.dispatchEvent(new w.Event('input', { bubbles: true }));
    await dormir(20);
    assert.equal(q('#tareas-t-cuenta').textContent, '4 de 10');
    buscar.value = ''; buscar.dispatchEvent(new w.Event('input', { bubbles: true }));
    await dormir(20);

    // por responsable: uno o varios, entre todas; «mías» lo suelta
    montar();
    const ofrecia = await elegirEnMenu('resp', 'Leo', true);
    assert.ok([/^yo.*5/, /^Leo.*2/, /^Leo Ruiz.*1/, /^sin responsable.*2/].every(re => ofrecia.some(t => re.test(t))), `el menú, con sus cuentas: ${ofrecia.join(' | ')}`);
    assert.deepEqual(visibles().sort(), ['T3', 'T4'], 'las de Leo');
    assert.ok(q('.filtros-op[data-id="ver:todas"]').classList.contains('si'), 'entre todas');
    clic([...document.querySelectorAll('.ventana-menu .item')].find(i => i.querySelector('.item-titulo').textContent === 'sin responsable'));
    await dormir(20);
    assert.deepEqual(visibles().sort(), ['T3', 'T4', 'T6', 'faro:1'], 'y las que no dicen de quién son');
    w.dispatchEvent(new w.Event('blur')); await dormir(20);
    clic(q('.filtros-op[data-id="ver:mias"]'));
    assert.deepEqual(visibles().sort(), ['T1', 'T2'], '«mías» ya es uno: suelta los otros');
    assert.deepEqual(guardado().trs, []);
}

// 2. lo guardado de antes (qué mirar, el responsable, el orden) pasa una vez a lo mío; lo que se elija después, se recuerda
{
    montar({ tm: 'todas', tmv: 2, tdv: 1, dueno: 'otros', tu: true, ordenC: 'alfa' });
    assert.deepEqual([visibles().sort(), q('#revisar').dataset.orden], [['T1', 'T2'], 'importancia']);
    montar({ tver: 1, ver: 'todas' });
    assert.deepEqual(visibles().sort(), TODAS, 'lo que eligió, intacto');
}

// 3. el mundo, en «filtrar»: con «mías» puesto no queda ninguna, y la lista lo dice en vez de quedar vacía
{
    montar();
    assert.ok(q('#tareas-t-vacio').hidden, 'con alguna mía, nada que decir');
    clic(q('.filtros [data-accion="filtro-mas"]'));
    await dormir(20);
    const grupos = [...document.querySelectorAll('.ventana-menu .item')];
    assert.ok(grupos.some(x => x.querySelector('.item-titulo').textContent === 'tamaño'), 'los que se tocan poco');
    clic(grupos.find(x => x.querySelector('.item-titulo').textContent === 'mundo'));
    await dormir(20);
    clic([...document.querySelectorAll('.ventana-menu .item')].find(x => x.querySelector('.item-titulo').textContent === 'personal'));
    await dormir(20);
    assert.deepEqual(visibles(), [], 'personal y mía: ninguna');
    assert.equal(guardado().mundo, 'personal');
    assert.equal(q('#tareas-t-cuenta').textContent, '0 de 2');
    assert.match(q('#tareas-puestos').textContent, /mundo: personal/, 'puesto, se ve en su pastilla');
    assert.match(q('#tareas-t-vacio').textContent, /ninguna de las tuyas calza; de las demás, 3\s+verlas/);
    clic(q('#tareas-t-vacio [data-accion="ver-demas"]'));
    assert.deepEqual(visibles().sort(), ['T4', 'faro:1', 'faro:2'], 'un clic: todas, con el mismo mundo puesto');
    assert.equal(guardado().ver, 'todas', 'se recuerda, como al elegirlo');
    assert.ok(q('#tareas-t-vacio').hidden);
}

// 4. sin ninguna mía y sin otro filtro: quién tiene las demás, y un clic para verlas
{
    const todas = DIA.pendientes;
    DIA.pendientes = todas.filter(f => !f.mia);
    new PantallaListaTareas(tablero).pintar();
    montar();
    assert.deepEqual(visibles(), []);
    assert.equal(cuenta('ver:mias'), '0');
    assert.match(q('#tareas-t-vacio').textContent, /ninguna te espera a ti: las otras 8 las tienen agentes, terceros o el equipo, o no dicen quién/);
    clic(q('#tareas-t-vacio [data-accion="ver-demas"]'));
    assert.equal(visibles().length, 8);
    DIA.pendientes = todas;
}

// 5. las de una unidad con un responsable que heredan (telar.herencia): la que no dice de quién es lo lleva, tenue; la que dice otro lo
//    avisa en el ícono de asignar, y la de un agente no
{
    const unidad = (o = {}) => ({ arquetipo: 'negocio', responsable: 'Ines', difiere: false, conflicto: false, ...o });
    const todas = DIA.pendientes;
    const una = f => { DIA.pendientes = [f]; document.body.innerHTML = filaTarea(pendientes(DIA)[0]); return document.body; };
    const icono = () => document.body.querySelector('[data-accion="asignar-fila"]');

    let fila = una(tarea('N1', { dueno: 'Ines', dueno_de: 'unidad', quien_la_tiene: 'persona', unidad: unidad() }));
    const de = [...fila.querySelectorAll('[title]')].find(x => x.textContent.trim() === '→ Ines');
    assert.match(de.title, /responsable: Ines, el de su negocio \(la tarea no lo dice\)/);
    assert.match(de.className, /tenue/);
    assert.ok(!icono(), 'de acuerdo: nada que decir');
    una(tarea('N2', { dueno: 'Leo', quien_la_tiene: 'persona', unidad: unidad({ difiere: true }) }));
    assert.match(icono().title, /^su negocio: Ines\nclic: cambiar quién la hace/);
    una(tarea('N3', { dueno: 'Ines', dueno_de: 'unidad', unidad: unidad({ conflicto: true }) }));
    assert.match(icono().title, /^su negocio: Ines, en conflicto con su otra fuente/);
    assert.match(icono().className, /atencion/);
    una(tarea('N4', { dueno: 'oficina', quien_la_tiene: 'agente', unidad: unidad({ difiere: true, conflicto: true }) }));
    assert.ok(!icono(), 'un agente trabaja por él: no es una diferencia');
    una(tarea('N5', { dueno: 'Leo' }));
    assert.ok(!icono(), 'sin unidad que la herede, como siempre');
    assert.equal(deSuUnidad({}), '');

    // el pie de la elegida lo dice al lado del ícono
    DIA.pendientes = [tarea('N2', { mia: true, dueno: 'Leo', quien_la_tiene: 'persona', unidad: unidad({ difiere: true }) })];
    new PantallaListaTareas(tablero).pintar();
    document.body.innerHTML = html;
    assert.equal(document.querySelector('[data-valor="asignar"] .casilla-dice')?.textContent, 'su negocio: Ines');
    DIA.pendientes = todas;

    // al asignarla, mientras telar contesta: sin nadie vuelve al de su unidad; con otro, difiere
    const f = { quien_la_tiene: 'persona', unidad: unidad({ difiere: true }) };
    assert.deepEqual(conDueno(f, ''), { dueno: 'Ines', dueno_de: 'unidad', unidad: unidad() });
    assert.deepEqual(conDueno(f, 'Leo'), { dueno: 'Leo', dueno_de: '', unidad: unidad({ difiere: true }) });
    assert.deepEqual(conDueno({ ...f, quien_la_tiene: 'agente' }, '').dueno, '', 'la de un agente no lo hereda');
    assert.deepEqual(conDueno({}, ''), { dueno: '', dueno_de: '' });
}

console.log('responsable: ok');
await w.happyDOM.close();
process.exit(0);
