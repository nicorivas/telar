// Prueba de qué agentes residentes se ven en un modo (src/web/modos-agentes.ts): lo que dice `agentes` (vacío, todos;
// «-», ninguno; si no, los que nombra) y lo que deja un clic en la grilla de ⚙ modos. Un modo sin la clave se ve igual
// que antes de que existiera: con todos. Y sobre cuál se arma un modo nuevo (src/web/modos.ts, `baseDeNuevo`). Y qué
// pestañas de DASHBOARD ve un modo (src/web/modos-pestanas.ts): lo que dice `filas`, lo que deja un clic en su fila de
// ⚙ modos (y cuándo vuelve a lo heredado), y las que quedan en un mundo: la unión de las de sus modos.
// Corre en Node: npm run prueba:modos
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'modos-')), 'modos-agentes.cjs');
await build({ entryPoints: [path.join(aqui, '..', 'src', 'web', 'modos-agentes.ts')], bundle: true,
    platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning' });
const { seVe, alternar, elegidos, carpeta, NINGUNO } = require(salida);
const salidaModos = path.join(path.dirname(salida), 'modos.cjs');
await build({ entryPoints: [path.join(aqui, '..', 'src', 'web', 'modos.ts')], bundle: true,
    platform: 'node', format: 'cjs', outfile: salidaModos, logLevel: 'warning' });
const modos = require(salidaModos);

// las secciones de la barra: la clave de cada agente es su dirección
const TODOS = ['agente:vigia', 'agente:cartero', 'agente:archivista'];

// 1. sin la clave (o vacía, o *), todos: como antes
for (const v of [undefined, '', '  ', '*', 'vigia, *']) {
    assert.equal(elegidos(v), null, String(v));
    for (const a of TODOS) assert.ok(seVe(v, a), `${v} · ${a}`);
}

// 2. los que nombra, por su carpeta o su dirección; los demás no
assert.ok(seVe('vigia, cartero', 'agente:vigia'));
assert.ok(seVe('vigia, cartero', 'cartero'));
assert.ok(!seVe('vigia, cartero', 'agente:archivista'));
assert.ok(seVe('agente:vigia', 'agente:vigia'));
assert.equal(carpeta('agente:vigia'), 'vigia');

// 3. «-»: ninguno
assert.deepEqual([...elegidos(NINGUNO)], []);
for (const a of TODOS) assert.ok(!seVe(NINGUNO, a));

// 4. un clic: apagar uno con todos deja nombrados los demás, en el orden de la barra
assert.equal(alternar('', 'agente:cartero', TODOS), 'vigia, archivista');
// prender el que faltaba vuelve a «todos» (vacío: los que vengan también se ven)
assert.equal(alternar('vigia, archivista', 'agente:cartero', TODOS), '');
// apagar el último deja «ninguno», y prender uno desde ninguno lo nombra solo a él
assert.equal(alternar('vigia', 'agente:vigia', TODOS), NINGUNO);
assert.equal(alternar(NINGUNO, 'agente:archivista', TODOS), 'archivista');
// lo que nombraba y ya no está (un agente que se borró) se va al guardar
assert.equal(alternar('vigia, viejo', 'agente:cartero', TODOS), 'vigia, cartero');

// 5. sin agentes, nada que elegir: todos
assert.equal(alternar('', 'agente:vigia', []), '');

// 6. «nuevo modo…» se arma sobre la actitud del puesto (el de fábrica sobre el que se arma, de base en base): hecho en
// foco o en todo, sobre ese; en uno que se arma sobre la base de todos (táctica, en una configuración que la tiene), sin
// base. Si se llama como uno de fábrica, ninguna: no la lleva
{
    const de = clave => modos.lista().find(m => m.clave === clave);
    assert.deepEqual(modos.lista().map(m => m.clave), ['todo', 'foco'], 'de fábrica, solo todo y foco');
    assert.equal(modos.baseDeNuevo('lectura', de('foco')), 'foco');
    assert.equal(modos.baseDeNuevo('lectura', de('todo')), 'todo');
    const propio = (clave, base) => ({ clave, nombre: clave, base, valores: {}, de_fabrica: false, cambiado: true });
    assert.equal(modos.baseDeNuevo('casa-2', propio('casa', 'foco')), 'foco');
    assert.equal(modos.baseDeNuevo('lectura', propio('tactica', '')), '');
    assert.equal(modos.baseDeNuevo('lectura', propio('revision', 'estrategia')), '', 'sobre uno que no hay: sin actitud');
    assert.equal(modos.baseDeNuevo('foco', de('todo')), '');
    assert.equal(modos.baseDeNuevo('todo', de('foco')), '');
    assert.deepEqual([modos.actitud(de('foco')), modos.actitud(propio('casa', 'todo')), modos.actitud(propio('t', ''))], ['foco', 'todo', '']);
    // el de partida es el primero de la lista, y cada uno tiene la tecla de su lugar
    assert.equal(modos.partida(), 'todo');
    assert.deepEqual([modos.tecla(de('todo')), modos.tecla(de('foco')), modos.tecla(propio('otro', ''))], ['1', '2', '']);
    assert.equal(modos.queEs(propio('casa', 'foco')), 'sobre foco');
    assert.equal(modos.queEs(propio('tactica', '')), 'de la configuración');
    // lo que no dice un modo, de la base (no de otro modo): sin la API, la de telar.modos.BASE
    assert.equal(modos.valor('filas'), '*', 'el puesto sin nada guardado: todo');
    assert.equal(modos.BASE.filas, 'tactica, decisiones, calendario');
    // de dónde sale un ajuste sin su línea: de fábrica (el modo mismo o la base) o de una de sus bases
    const con = origenes => ({ ...propio('x', ''), origenes });
    assert.deepEqual(['filas', 'barra', 'tema'].map(a => modos.origen(con({ filas: 'x', barra: '', tema: 'tactica' }), a)),
        ['fabrica', 'fabrica', 'tactica']);
    // la terminal de `[terminal]`: la de un modo que no la dice, ni él ni su fábrica ni sus bases
    const terminal = (o, propios = []) => modos.terminalDeConfig({ ...con({ columnas: '', posicion: '', fondo: '', ...o }), propios });
    assert.equal(terminal({}), true);
    assert.equal(terminal({ columnas: 'foco' }), false, 'foco dice la suya');
    assert.equal(terminal({}, ['posicion']), false, 'la dice su tabla');
}

// 7. las pestañas de un modo (`filas`): las que nombra, en su orden («tareas» es «revisar»); `*` o nada, todas
{
    const salidaFilas = path.join(path.dirname(salida), 'modos-pestanas.cjs');
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'web', 'modos-pestanas.ts')], bundle: true,
        platform: 'node', format: 'cjs', outfile: salidaFilas, logLevel: 'warning' });
    const f = require(salidaFilas);
    // las que hay, en el orden de ⚙ pestañas
    const HAY = ['todo', 'tactica', 'decisiones', 'revisar', 'bloque:correo', 'proyectos', 'calendario'];
    const FABRICA = 'tactica, decisiones, calendario';

    assert.deepEqual(f.elegidas('calendario , tactica,calendario'), ['calendario', 'tactica']);
    assert.deepEqual(f.elegidas('tareas, proyectos'), ['revisar', 'proyectos']);
    for (const v of ['*', '', undefined, 'proyectos, *']) assert.equal(f.elegidas(v), null, String(v));
    assert.ok(f.ve('tareas', 'revisar') && f.ve('*', 'bloque:correo') && !f.ve(FABRICA, 'proyectos'));

    // un clic en una que no ve: entra tras la que la precede en ⚙ pestañas («tareas», tras «tactica»), y las demás quedan
    // en el orden del modo
    assert.deepEqual(f.alternar(FABRICA, HAY, 'revisar', FABRICA), { filas: 'tactica, decisiones, revisar, calendario', error: '' });
    assert.deepEqual(f.alternar('calendario, tactica', HAY, 'revisar', FABRICA), { filas: 'calendario, tactica, revisar', error: '' },
        'el orden del modo se respeta');
    // sin ninguna antes que ella entre las del modo, primera; y si así queda igual a lo de fábrica, se quita la línea
    assert.equal(f.alternar('decisiones, calendario', HAY, 'tactica', FABRICA).filas, null);
    assert.deepEqual(f.alternar('proyectos', HAY, 'revisar', FABRICA).filas, 'revisar, proyectos');
    // quitar una: las demás en su orden; si queda igual a lo heredado, null (sin la línea: vuelve a lo de fábrica o de
    // su base)
    assert.deepEqual(f.alternar('tactica, decisiones, revisar, calendario', HAY, 'revisar', FABRICA), { filas: null, error: '' });
    assert.deepEqual(f.alternar(FABRICA, HAY, 'calendario', FABRICA), { filas: 'tactica, decisiones', error: '' });
    // la última no se quita: un modo ve al menos una
    const ultima = f.alternar('calendario', HAY, 'calendario', FABRICA);
    assert.equal(ultima.error, 'un modo ve al menos una pestaña');
    // con todas, un clic quita esa y nombra las demás, en el orden de ⚙ pestañas
    assert.equal(f.alternar('*', HAY, 'todo', FABRICA).filas, HAY.slice(1).join(', '));
    // marcarlas todas es `*` (también las que vengan); y si lo heredado ya era todas (el modo todo), sin la línea
    assert.equal(f.alternar(HAY.slice(1).join(', '), HAY, 'todo', FABRICA).filas, '*');
    assert.equal(f.alternar(HAY.slice(1).join(', '), HAY, 'todo', '*').filas, null);
    // lo que nombraba y hoy no hay (un módulo que se desinstaló) se conserva
    assert.equal(f.alternar('bloque:tablero', HAY, 'proyectos', 'proyectos').filas, 'proyectos, bloque:tablero');
    // una pestaña que se sacó del dashboard (estrategia, el plan) no: no cuenta, y escribir la fila la quita
    assert.deepEqual(f.elegidas('estrategia, proyectos, plan, bloque:tablero'), ['proyectos', 'bloque:tablero']);
    assert.equal(f.elegidas('estrategia'), null, 'solo retiradas: todas, como sin la línea');
    // «te esperan» (3-dic-2026), igual: un modo que la nombraba ve las demás que nombra; solo ella, todas
    assert.deepEqual(f.elegidas('tactica, esperas, calendario'), ['tactica', 'calendario']);
    assert.equal(f.elegidas('esperas'), null);
    // y «ahora» (3-dic-2026): lo del bloque en curso se despliega en Ahora, en táctica
    assert.deepEqual(f.elegidas('tactica, ahora, calendario'), ['tactica', 'calendario']);
    assert.equal(f.elegidas('ahora'), null);
    assert.deepEqual(f.alternar('tactica, decisiones, ahora', HAY, 'calendario', FABRICA), { filas: null, error: '' }, 'escribirla la quita');
    assert.equal(f.alternar('estrategia, bloque:registro', HAY, 'proyectos', 'proyectos, bloque:tablero, bloque:registro').filas,
        'proyectos, bloque:registro');
    // «todas»: `*`, o sin la línea si lo heredado ya es todas
    assert.deepEqual(f.todas(FABRICA), { filas: '*', error: '' });
    assert.deepEqual(f.todas('*'), { filas: null, error: '' });

    // las de un mundo: la unión de las de sus modos, en el orden de ⚙ pestañas y solo las que hay (sin las ocultas); si
    // un modo las ve todas, todas (null)
    assert.deepEqual(f.delMundo([FABRICA, 'estrategia, proyectos, bloque:tablero'], HAY), ['tactica', 'decisiones', 'proyectos', 'calendario']);
    assert.deepEqual(f.delMundo([FABRICA, 'calendario, proyectos'], HAY.filter(x => x !== 'proyectos')), ['tactica', 'decisiones', 'calendario'], 'la oculta no');
    assert.equal(f.delMundo([FABRICA, '*'], HAY), null);
    assert.deepEqual(f.delMundo([], HAY), []);

    // cada pestaña con su ícono: las fijas el suyo, un bloque el de los módulos (el correo, el suyo), un proveedor lectura
    for (const k of HAY) assert.ok(f.icono(k), k);
    assert.notEqual(f.icono('bloque:gantt'), f.icono('pestana:leer'));
    assert.equal(f.icono('tareas'), f.icono('revisar'));
}

// ── la banda en el teléfono: una barra táctil como la fila de la cabecera (prueba:cabecera), del alto de
//    --barra-tactil-alto con su línea abajo, de borde a borde y sin la de arriba (es la de la fila); cada modo, la campana
//    y el mundo, un blanco de --tactil de alto y de ancho su ícono con un octavo del tamaño estándar a cada lado (los modos,
//    una familia, a un cuarto: docs/propuestas/movil-barras.md, «Los huecos»), el primero y el último con su ícono en el
//    margen de la pantalla, y lo escondido sigue escondido. Medido en la
//    página (iPhone 14): scripts/medir.py dashboard --telefono -s .cab-banda -s .modos-modo --todos -e height ──
{
    const css = readFileSync(path.join(aqui, '..', 'media', 'css', 'modos.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const regla = sel => {
        const m = css.match(new RegExp(`^${sel.replace(/[.()>:[\]+]/g, c => `\\${c}`)} \\{([^}]*)\\}`, 'm'));
        assert.ok(m, `modos.css: ${sel}`);
        return m[1];
    };
    const banda = regla('.angosto .cab-banda');
    assert.match(banda, /block-size: var\(--barra-tactil-alto\);/, 'la banda: del alto de la barra táctil, como la fila');
    assert.match(banda, /border-bottom: var\(--borde\);/, 'con su línea abajo');
    assert.match(banda, /border-top: 0;/, 'la de arriba es la de la fila');
    assert.match(banda, /margin: 0;/, 'de borde a borde, sin el margen del escritorio');
    assert.match(banda, /align-items: center;/);
    const boton = regla('.angosto .cab-banda :is(.modos-modo, .modos-quitar, .banda-mundo, .banda-silencio):not([hidden])');
    assert.match(boton, /min-inline-size: var\(--celda-junta\);/, 'cada uno, al menos una celda junta');
    assert.match(boton, /block-size: var\(--tactil\);/, 'y del alto del blanco');
    assert.match(boton, /padding: 0 calc\(var\(--hueco-cuarto\) \/ 2\);/, 'un octavo a cada lado: un cuarto entre ícono e ícono');
    assert.match(regla('.angosto .cab-banda .modos-modo:first-child'), /padding-inline-start: var\(--pantalla-margen\);/, 'el primer modo, en el margen');
    assert.match(regla('.angosto .cab-banda > :nth-last-child(1 of :not([hidden]))'), /padding-inline-end: var\(--pantalla-margen\);/, 'lo último, hasta el otro');
    assert.match(regla('.angosto .cab-banda .modos-modo + .modos-modo'), /margin-inline-start: 0;/, 'pegados');
    // el ✕ tras el modo puesto (desde el 3-dic-2026, el único de la banda): un ícono de acción de la casa, a un cuarto del
    // nombre en el escritorio; en el teléfono, su celda junta, de la familia del modo, sin otro cuarto
    const quitar = regla('.modos-quitar');
    assert.match(quitar, /margin-inline-start: var\(--hueco-cuarto\);/, 'el cuarto de hueco de la casa');
    assert.match(quitar, /color: var\(--texto-tenue\);/, 'tenue, como el ✕ de un buscador');
    assert.match(css, /\.modos-quitar \{[^]*?& > \.i \{ display: inline-block; inline-size: 2ch; text-align: center; \}/, 'del tamaño del ícono de un modo');
    assert.match(regla('.angosto .cab-banda .modos-quitar'), /margin-inline-start: 0;/);
    assert.match(css, /& > :not\(\[hidden\]\), & :is\(\.modos-modo, \.modos-quitar\) \{ pointer-events: auto; \}/, 'sobre la barra de una pantalla, el ✕ también se aprieta');
    assert.doesNotMatch(css, /\.15lh/, 'nada de la banda apretada de antes');
    // el escritorio, como estaba
    assert.match(regla('.cab-banda'), /margin: var\(--e-1\) calc\(-1 \* var\(--h-1\)\) 0;/);
    assert.match(regla('.cab-banda'), /border-top: var\(--borde\);/);
}

console.log('prueba:modos ok');
