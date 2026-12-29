// Prueba de la izquierda de la cabecera de la página (componentes/cabecera.ts y src/telar/web/indice.html): dónde se
// está, como una dirección, «‹logo›:0.16.0:laptop:proyectos».
// · lo que arma el componente (el catálogo): el logo, la versión, la máquina y la pantalla, en ese orden, con los dos
//   puntos tenues; la otra máquina, con su marca y su ⇢; sin pantalla, sin sus dos puntos;
// · la página: el mismo logo que el componente, las partes en el mismo orden, y al medio nada (ni la máquina);
// · su script, corrido en un DOM (happy-dom) con una API de mentira: la máquina y la versión de /api/salud, lo que dice
//   `window.telar.donde` (la pantalla, un hilo de otra máquina en su color y con su globo), y en el teléfono, en la
//   lista, «hilos»;
// · los botones de la derecha, con el de claro u oscuro entre las máquinas y la configuración (lo que hace al apretarlo y
//   lo que recuerda: prueba:temas, 6).
// Corre en Node: npm run prueba:cabecera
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
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'cabecera-')), 'cabecera.cjs');
await build({ entryPoints: [path.join(aqui, '..', 'src', 'componentes', 'cabecera.ts')], bundle: true, platform: 'node', format: 'cjs',
    outfile: salida, logLevel: 'warning' });
const { izquierda, LOGO_SVG, OTRA } = require(salida);

// 1. el componente
{
    const h = izquierda({ version: '0.16.0', maquina: 'laptop', pantalla: 'proyectos' });
    const orden = ['class="logo"', 'cab-sep cab-sep-corre', 'class="cab-corre">0.16.0<', 'class="cab-aqui">laptop<', 'cab-sep cab-sep-visto', 'class="cab-visto">proyectos<'];
    let i = -1;
    for (const o of orden) { const j = h.indexOf(o); assert.ok(j > i, `${o}, en su lugar`); i = j; }
    assert.equal((h.match(/<span class="cab-sep[^"]*">:<\/span>/g) ?? []).length, 3, 'tres dos puntos');
    assert.ok(h.includes(LOGO_SVG) && h.includes('title="telar 0.16.0"'), 'el logo, con la versión en su globo');
    assert.ok(!h.includes('telar</') && !h.includes('logo-resto'), 'el logo no es la palabra');
    const otra = izquierda({ version: '0.16.0', maquina: 'servidor', otra: true, pantalla: 'Telar' });
    assert.ok(otra.includes(`class="cab-aqui otra"><span class="cab-icono">${OTRA}</span>servidor<`), 'otra máquina: su color y su ⇢');
    const sin = izquierda({ version: '0.16.0', maquina: 'laptop', pantalla: '' });
    assert.ok(!sin.includes('cab-sep-visto') && !sin.includes('cab-visto'), 'sin pantalla, sin sus dos puntos');
    assert.ok(izquierda({ version: '1', maquina: '<b>', pantalla: 'a&b' }).includes('&lt;b&gt;') , 'lo escrito se escapa');
}

// 2. la página: el mismo logo, las mismas partes, nada al medio
const indice = readFileSync(path.join(aqui, '..', '..', 'src', 'telar', 'web', 'indice.html'), 'utf-8');
{
    assert.ok(indice.includes(LOGO_SVG), 'el logo de la página es el del componente');
    const fila = indice.slice(indice.indexOf('<div class="cab-fila">'), indice.indexOf('<div id="banda"'));
    const izq = fila.slice(fila.indexOf('class="cab-izq"'), fila.indexOf('id="jornada"'));
    let i = -1;
    for (const o of ['class="logo"', 'cab-sep-corre', 'id="corre"', 'id="aqui"', 'id="sep-visto"', 'id="visto"']) {
        const j = izq.indexOf(o); assert.ok(j > i, `la página: ${o}, en su lugar`); i = j;
    }
    assert.ok(!fila.includes('cab-donde'), 'al medio, nada');
    assert.deepEqual([...fila.matchAll(/<div (?:id="[^"]*" )?class="([^"]*)"/g)].map(m => m[1]), ['cab-fila', 'cab-izq', 'cab-jornada', 'cab-der'],
        'la fila: la izquierda, el día y los botones');
    // los botones de la derecha: las apps, las máquinas, claro u oscuro y la configuración, todos de la misma familia
    const der = fila.slice(fila.indexOf('class="cab-der"'));
    assert.deepEqual([...der.matchAll(/<a [^>]*id="([^"]*)"/g)].map(m => m[1]), ['apps-sel', 'ir-maquinas', 'ir-luz', 'ir-config']);
    assert.match(der, /<a id="ir-luz" class="config i" title="claro" role="button"><\/a>/, 'claro u oscuro: un ícono sin texto, como sus vecinos');
}

// 3. su script, en un DOM, con una API de mentira
{
    const w = new Window({ url: 'http://laptop.local:8780/', settings: { disableJavaScriptFileLoading: true, disableCSSFileLoading: true } });
    const doc = w.document;
    const cuerpo = indice.slice(indice.indexOf('<body'), indice.indexOf('<script>'));
    doc.write(`<!doctype html><html><head></head>${cuerpo.replace(/^<body[^>]*>/, '<body class="en-lista">')}</body></html>`);
    let salud;
    const llego = new Promise(r => { salud = r; });
    w.fetch = async (url) => {
        assert.equal(url, '/api/salud');
        setTimeout(salud, 0);
        return { ok: true, json: async () => ({ maquina: 'laptop', host: 'mi-mac', version: '0.16.0' }) };
    };
    w.matchMedia = () => ({ matches: false, addEventListener() {} });
    const script = indice.slice(indice.indexOf('<script>') + 8, indice.lastIndexOf('</script>'))
        .replace(/if \('serviceWorker'[^\n]*\n/, '')
        .replace(/const app = document\.createElement[\s\S]*$/, '');
    w.eval(script);
    await llego; await new Promise(r => setTimeout(r, 0));
    const $ = s => doc.querySelector(s);
    const visible = e => (e.hidden ? '' : e.children.length ? [...e.childNodes].map(n => (n.nodeType === 1 ? visible(n) : n.textContent)).join('') : e.textContent);
    const ver = () => [...$('.cab-izq').children].filter(e => e.id !== 'volver').map(visible).join('');
    assert.equal($('#corre').textContent, '0.16.0'); assert.equal($('.logo').getAttribute('title'), 'telar 0.16.0');
    assert.equal(ver(), ':0.16.0:laptop', 'sin pantalla todavía: sin sus dos puntos');
    w.telar.donde({ pantalla: 'proyectos', maquina: '', otraMaquina: false });
    assert.equal(ver(), ':0.16.0:laptop:proyectos', 'el dashboard: la pestaña');
    assert.ok($('#aqui').title.includes('esta página la sirve laptop (mi-mac)'), 'el globo de la máquina');
    w.telar.donde({ pantalla: 'Telar', maquina: 'servidor', otraMaquina: true });
    assert.equal(ver(), `:0.16.0:${OTRA}servidor:Telar`, 'un hilo de otra máquina: esa máquina, con su ⇢');
    assert.ok($('#aqui').classList.contains('otra') && !$('#icono').hidden, 'en su color');
    assert.ok($('#aqui').title.includes('llega reenviado por laptop'), 'y su globo dice por dónde llega');
    w.telar.donde({ pantalla: 'Informe', maquina: '', otraMaquina: false });
    assert.ok(!$('#aqui').classList.contains('otra') && $('#icono').hidden, 'de vuelta aquí, sin la marca');
    assert.equal($('#visto').title, 'Informe', 'la pantalla, entera en su globo');
    // en el teléfono, en la lista de hilos: «hilos»; al entrar a uno, el suyo
    doc.body.classList.add('angosto');
    await new Promise(r => setTimeout(r, 0));
    assert.equal($('#visto').textContent, 'hilos', 'en la lista del teléfono, «hilos»');
    doc.body.classList.replace('en-lista', 'en-mundos');
    await new Promise(r => setTimeout(r, 0));
    assert.equal($('#visto').textContent, 'mundos', 'donde se elige el mundo, «mundos»');
    doc.body.classList.replace('en-mundos', 'en-detalle');
    await new Promise(r => setTimeout(r, 0));
    assert.equal($('#visto').textContent, 'Informe', 'en el detalle, lo que se mira');
    await w.happyDOM.close();
}

// 4. en el teléfono, una barra táctil (lo mismo la banda de los modos: prueba:modos). El token: un blanco táctil, la barra
//    de una pantalla con una línea de aire en vez de un cuarto y nunca menos de los 48dp de Android, y la barra, el blanco
//    y su línea. La fila mide eso con su línea abajo, de borde a borde; cada botón (y «‹») es un blanco de ese alto y al
//    menos de ese ancho, sin relleno que lo corra; la muesca va arriba, fuera del alto. Los íconos de la derecha son una
//    familia (docs/propuestas/movil-barras.md, «Los huecos»): cada uno una celda junta, a un cuarto del de al lado, y el
//    último hasta el borde con su ícono en el margen; «‹», un blanco de al menos el ancho táctil desde el borde, con su
//    ícono en el margen. Y el escritorio, como estaba.
//    Medido en la página (iPhone 14): scripts/medir.py dashboard --telefono -s .cab-fila -s '.cab-der > a' -e height
{
    const css = n => readFileSync(path.join(aqui, '..', 'media', 'css', n), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const tokens = css('tokens.css'), marco = css('marco.css');
    assert.match(tokens, /--tactil: max\(48px, calc\(var\(--tam\) \* var\(--alto\) \* 3\)\);/, 'el blanco: tres líneas de la letra de la página (no de la caja que lo usa), nunca menos de 48px');
    assert.match(tokens, /--barra-tactil-alto: calc\(var\(--tactil\) \+ 1px\);/, 'la barra táctil: el blanco y su línea');
    assert.match(tokens, /--tactil-pad: calc\(\(var\(--tactil\) - var\(--item-ranura\)\) \/ 2\);/, 'lo que centra una ranura en el blanco');
    const regla = sel => {
        const m = marco.match(new RegExp(`^${sel.replace(/[.()>:[\]]/g, c => `\\${c}`)} \\{([^}]*)\\}`, 'm'));
        assert.ok(m, `marco.css: ${sel}`);
        return m[1];
    };
    assert.match(regla('.angosto header.cabecera'), /padding: env\(safe-area-inset-top, 0px\) 0 0;/, 'la muesca, arriba y fuera de la fila');
    assert.match(regla('.angosto header.cabecera'), /border-bottom: 0;/, 'la línea de abajo es la de la banda');
    assert.match(regla('.angosto .cabecera:where(.item)'), /padding: 0 var\(--item-pad-x\);/, 'una sección de lista: el aire de las filas');
    const fila = regla('.angosto .cab-fila');
    assert.match(fila, /block-size: var\(--barra-tactil-alto\);/, 'la fila: del alto de la barra táctil');
    assert.match(fila, /border-bottom: var\(--borde\);/, 'con su línea abajo');
    assert.match(fila, /align-items: center;/, 'lo de adentro, al medio');
    assert.match(fila, /padding-inline: env\(safe-area-inset-left, 0px\) env\(safe-area-inset-right, 0px\);/, 'los lados seguros, adentro: la línea llega al borde');
    const boton = regla('.angosto :is(.cab-der > a:not([hidden]), .cab-volver)');
    assert.match(boton, /block-size: var\(--tactil\);/, 'cada botón, del alto del blanco');
    assert.match(boton, /padding: 0;/); assert.match(boton, /margin: 0;/);
    assert.match(regla('.angosto .cab-der > a:not([hidden])'), /inline-size: var\(--celda-junta\);/, 'los de la derecha: celdas juntas, a un cuarto');
    const ultimo = regla('.angosto .cab-der > a:nth-last-child(1 of :not([hidden]))');
    assert.match(ultimo, /inline-size: calc\(var\(--celda-junta\) \+ var\(--celda-borde\)\);/, 'el último, hasta el borde');
    assert.match(ultimo, /padding-inline-end: var\(--celda-borde\);/, 'con su ícono terminando en el margen');
    const volver = regla('.angosto .cab-fila .cab-izq .cab-volver');
    assert.match(volver, /min-inline-size: var\(--tactil\);/, '«‹», al menos del ancho del blanco');
    assert.match(volver, /padding-inline-start: var\(--pantalla-margen\);/, 'con su ícono en el margen');
    assert.doesNotMatch(marco, /\.angosto[^{]*\{[^}]*font-size/, 'la letra no cambia');
    // el escritorio: la cabecera y sus botones, como estaban
    assert.match(regla('.cabecera'), /padding: var\(--e-1\) var\(--h-1\);/);
    assert.match(marco, /^\.cab-der > a \{ flex: none; padding: var\(--e-1\) var\(--h-1\); margin-block: calc\(-1 \* var\(--e-1\)\); \}/m);
}

// 3. Todas las filas en el teléfono (docs/propuestas/movil-barras.md, etapa 3): en body.angosto, una fila de lista y cada
//    barra miden el blanco táctil, con cualquier densidad (el bloque va al final de densidades.css, después de ellas); lo
//    que en tokens.css sale de esas medidas se vuelve a decir, porque una variable lee las otras donde se declara (la
//    raíz). En el escritorio, el aire de una barra es el de siempre.
{
    const css = n => readFileSync(path.join(aqui, '..', 'media', 'css', n), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const dens = css('densidades.css'), tokens = css('tokens.css');
    const m = dens.match(/\.angosto,\s*\.angosto\[data-densidad\] \{([^}]*)\}/);
    assert.ok(m, 'densidades.css: el bloque del teléfono');
    assert.ok(dens.indexOf(m[0]) > dens.indexOf('[data-densidad="amplia"]'), 'después de las densidades: les gana en la misma caja');
    const t = m[1];
    assert.match(t, /--item-alto: calc\(var\(--alto\) \* 3\);/, 'la fila: tres líneas, el blanco');
    for (const [k, v] of [['--pantalla-barra-alto', 'var\\(--barra-tactil-alto\\)'], ['--pestanas-alto', 'var\\(--pantalla-barra-alto\\)'],
        ['--mensaje-alto', 'var\\(--pantalla-barra-alto\\)'], ['--entre-iconos', 'calc\\(var\\(--item-alto\\) \\* 1em\\)'],
        ['--pantalla-margen', 'var\\(--item-pad-x\\)']]) {
        assert.match(t, new RegExp(`${k}: ${v};`), `${k}, otra vez en el teléfono`);
    }
    assert.match(t, /--barra-pad-y: max\(0px, \(var\(--tactil\) - 1lh\) \/ 2\);/, 'la línea de una barra, al medio del blanco');
    // la escala de huecos: en el teléfono, el tamaño estándar es el blanco táctil; un cuarto entre los íconos de una familia
    assert.match(t, /--hueco-entero: var\(--tactil\);/, 'el tamaño estándar del teléfono: el blanco');
    assert.match(t, /--hueco-medio: calc\(var\(--hueco-entero\) \/ 2\);/);
    assert.match(t, /--hueco-cuarto: calc\(var\(--hueco-entero\) \/ 4\);/);
    assert.match(t, /--celda-junta: calc\(var\(--item-ranura\) \+ var\(--hueco-cuarto\)\);/, 'una celda junta: su ranura y un cuarto');
    assert.match(t, /--celda-borde: calc\(var\(--pantalla-margen\) - var\(--hueco-cuarto\) \/ 2\);/, 'el aire antes de la primera: su ícono en el margen');
    assert.match(tokens, /--hueco-entero: var\(--entre-iconos\);/, 'en el escritorio, el cuadrado de una fila');
    assert.match(tokens, /@property --celda-junta \{ syntax: "<length>"; inherits: true; initial-value: 0px; \}/, 'medida donde se declara, no en la letra de íconos');
    assert.match(tokens, /--barra-pad-y: var\(--e-1\);/, 'en el escritorio, un cuarto de línea, como antes');
}

console.log('cabecera: «logo:versión:máquina:pantalla», sin nada al medio');
