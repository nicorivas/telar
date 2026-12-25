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
    stdin: { contents: `export { PantallaListaTareas } from './vistas/dashboard/lista-tareas'; export { yo } from './vistas/dashboard/dia';
        export { montarDia } from './vistas/dashboard/vista';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { PantallaListaTareas, yo, montarDia } = require(outfile);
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
    // con el orden por importancia: los filtros son suyos (la revisión, que es como abre, lleva solo los de qué parte del trabajo se mira)
    localStorage.setItem(LLAVE, JSON.stringify({ ordenC: 'importancia', ...guardado }));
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
async function elegirEnMenu(grupo, nombre) {
    clic(q(`.filtros-grupo.plegado[data-grupo="${grupo}"]`));
    await dormir(20);
    const items = [...document.querySelectorAll('.ventana-menu .item')];
    assert.ok(items.length, `el menú de «${grupo}» se abrió`);
    const ofrecia = items.map(i => i.textContent.replace(/\s+/g, ' ').trim());
    const it = items.find(i => i.querySelector('.item-titulo')?.textContent.trim() === nombre);
    assert.ok(it, `«${nombre}» en el menú de «${grupo}»: ${ofrecia.join(' | ')}`);
    clic(it);
    await dormir(20);
    assert.ok(!document.querySelector('.ventana-menu'), 'y el menú se cerró');
    return ofrecia;
}

const fila = id => [...document.querySelectorAll('#tareas-t .tarea')].find(f => JSON.parse(f.dataset.valor)[1] === id);

// 1. sin nada guardado: abre en «mías»; las demás, a un clic, con su cuenta; lo fuera de formato,
//    en ninguna de las dos
{
    montar();
    assert.deepEqual(visibles().sort(), ['T1', 'T2'], 'lo mío; ni lo sin dueño, ni lo que solo lleva mi nombre, ni una casilla, ni lo de Leo');
    assert.ok(q('.filtros-op[data-id="dueno:mias"]').classList.contains('si'), '«mías», la que rige');
    assert.deepEqual(['dueno:mias', 'dueno:otros', 'dueno:fuera'].map(cuenta), ['2', '6', '2'], 'cada una con su cuenta');
    assert.ok(!q('.filtros-op[data-id="dueno:sin"]'), '«sin responsable» ya no está: la reemplazó «fuera de formato»');
    assert.equal(cuenta('modo:todas'), '2', '«todas» cuenta lo que se ve con el responsable puesto');
    assert.equal(cuenta('modo:vencidas'), '1', 'y las vencidas, las mías');
    assert.equal(q('#tareas-t-cuenta').textContent, '', 'con solo el responsable, el buscador no dice «3 de 5»: no falta nada');
    clic(q('.filtros-op[data-id="modo:vencidas"]'));
    assert.equal(q('#tareas-t-cuenta').textContent, '1 de 2', 'con otro filtro, de las mías');
    clic(q('.filtros-op[data-id="modo:vencidas"]'));

    // «las demás», por el menú: lo de Leo y lo que nadie dice, también la casilla que lo hereda de su documento (tenue), y se recuerda
    const ofrecia = await elegirEnMenu('dueno', 'las demás');
    assert.ok(ofrecia.some(t => /mías.*2/.test(t)) && ofrecia.some(t => /las demás.*6/.test(t)) && ofrecia.some(t => /fuera de formato.*2/.test(t)),
        `el menú, con sus cuentas: ${ofrecia.join(' | ')}`);
    assert.deepEqual(visibles().sort(), ['T3', 'T4', 'T5', 'T6', 'faro:2', 'faro:3'], 'las demás: las delegadas, las sin dueño y las casillas');
    assert.equal(guardado().dueno, 'otros', 'se recuerda');
    assert.equal(cuenta('modo:todas'), '6');
    const heredada = [...fila('faro:3').querySelectorAll('.tono-tenue, [class*="tenue"]')].map(x => x.textContent);
    assert.ok(heredada.some(t => t.includes('→ Leo Ruiz')), `el responsable heredado, tenue: ${fila('faro:3').innerHTML}`);
    assert.ok(![...fila('T3').querySelectorAll('[class*="tenue"]')].some(x => x.textContent.includes('→ Leo')), 'el de la línea, no');

    // otra vez «las demás» la suelta: todas, menos lo fuera de formato; y eso también se recuerda
    await elegirEnMenu('dueno', 'las demás');
    assert.deepEqual(visibles().sort(), ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'faro:2', 'faro:3'], 'soltado: todas, sin lo fuera de formato');
    assert.equal(cuenta('modo:todas'), '8', '«todas» no cuenta lo fuera de formato');
    assert.equal(guardado().dueno, '');
    assert.equal(guardado().tdv, 1);
    // el buscador tampoco: «faro» está en las casillas, y cuenta las que no están fuera de formato
    const buscar = q('#buscar-t');
    buscar.value = 'faro'; buscar.dispatchEvent(new w.Event('input', { bubbles: true }));
    await dormir(20);
    assert.deepEqual(visibles().sort(), ['faro:2', 'faro:3'], 'buscar no trae lo fuera de formato');
    assert.equal(q('#tareas-t-cuenta').textContent, '2 de 8', 'ni lo cuenta');
    buscar.value = ''; buscar.dispatchEvent(new w.Event('input', { bubbles: true }));
    await dormir(20);

    // «fuera de formato», por el menú: solo eso, cada una con su motivo debajo, tenue
    await elegirEnMenu('dueno', 'fuera de formato');
    assert.deepEqual(visibles().sort(), ['faro:1', 'faro:4'], 'fuera de formato: solo las que no cumplen el formato');
    assert.equal(cuenta('modo:todas'), '2');
    assert.equal(guardado().dueno, 'fuera');
    const motivo = id => [...fila(id).querySelectorAll('.tarjeta-pie .tarjeta-dato')].map(x => x.textContent.trim());
    assert.ok(motivo('faro:1').includes('no dice de quién es'), `su motivo: ${motivo('faro:1')}`);
    assert.ok(motivo('faro:4').includes('copia la tarea T1'), `su motivo: ${motivo('faro:4')}`);
    assert.ok(!motivo('faro:2').some(t => /dice de quién|copia/.test(t)), 'la que cumple el formato no dice nada');
    await elegirEnMenu('dueno', 'fuera de formato');
}

// 2. lo guardado: sin responsable y sin la marca de la migración, pasa a «mías» una vez; soltado después, queda soltado; el
//    «sin responsable» de antes, en «fuera de formato»
{
    montar({ tm: 'todas', tmv: 2, dueno: '', mundo: '' });
    assert.deepEqual(visibles().sort(), ['T1', 'T2'], 'lo de antes, en «mías»');
    montar({ tm: 'todas', tmv: 2, tdv: 1, dueno: '', mundo: '' });
    assert.equal(visibles().length, 8, 'ya migrado y soltado por la persona: todas, sin lo fuera de formato');
    montar({ tm: 'todas', tmv: 2, dueno: 'otros' });
    assert.deepEqual(visibles().sort(), ['T3', 'T4', 'T5', 'T6', 'faro:2', 'faro:3'], 'lo que eligió, intacto');
    montar({ tm: 'todas', tmv: 2, tdv: 1, dueno: 'sin' });
    assert.deepEqual(visibles().sort(), ['faro:1', 'faro:4'], '«sin responsable» guardado: ahora «fuera de formato»');
}

// 3. el mundo, plegado también, por su menú: con «mías» puesto no queda ninguna, y la lista lo dice en vez de quedar vacía
{
    montar();
    assert.ok(q('#tareas-t-vacio').hidden, 'con alguna mía, nada que decir');
    await elegirEnMenu('mundo', 'personal');
    assert.deepEqual(visibles(), [], 'personal y mía: ninguna');
    assert.equal(guardado().mundo, 'personal');
    assert.equal(q('#tareas-t-cuenta').textContent, '0 de 2');
    assert.ok(!q('#tareas-t-vacio').hidden);
    assert.match(q('#tareas-t-vacio').textContent, /ninguna de las tuyas calza; de las demás, 2\s+verlas/);
    clic(q('#tareas-t-vacio [data-accion="ver-demas"]'));
    assert.deepEqual(visibles().sort(), ['T4', 'faro:2'], 'un clic: las demás, con el mismo mundo puesto');
    assert.ok(q('.filtros-op[data-id="dueno:otros"]').classList.contains('si'), 'y el filtro lo dice');
    assert.equal(guardado().dueno, 'otros', 'se recuerda, como al elegirlo');
    assert.ok(q('#tareas-t-vacio').hidden);
}

// 4. sin ninguna mía y sin otro filtro: quién tiene las demás, y un clic para verlas
{
    const todas = DIA.pendientes;
    DIA.pendientes = todas.filter(f => !f.mia);
    new PantallaListaTareas(tablero).pintar();
    montar();
    assert.deepEqual(visibles(), []);
    assert.equal(cuenta('dueno:mias'), '0');
    assert.match(q('#tareas-t-vacio').textContent, /ninguna te espera a ti: las otras 6 las tienen agentes, terceros o el equipo, o no dicen quién/);
    clic(q('#tareas-t-vacio [data-accion="ver-demas"]'));
    assert.equal(visibles().length, 6);
    DIA.pendientes = todas;
}

console.log('responsable: ok');
await w.happyDOM.close();
process.exit(0);
