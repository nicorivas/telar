// Prueba del markdown de la página (src/web/markdown.ts): que haya un solo lugar que lo dibuja, y lo que ese lugar promete.
// · un documento va en su caja, con el formato del visor, sin su frontmatter y sin el HTML que traiga; en modo lectura, en
//   la prosa; el visor y la barra de la derecha dibujan lo mismo, salvo las líneas de cada bloque;
// · los comentarios HTML no se dibujan, salvo en código;
// · lo ajeno no pide imágenes: las nombra;
// · un enlace relativo sale de la carpeta del documento, en su máquina; uno de afuera, a otra pestaña; un #título, a nada;
// · nadie más configura markdown-it, y su formato está en una sola hoja. Corre en Node: npm run prueba:markdown
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'markdown-')), 'markdown.cjs');
await build({ entryPoints: [path.join(raiz, 'src', 'web', 'markdown.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning' });
const { caja, dibujar, linea, destinoDe } = require(salida);

const DOC = '---\ntipo: guía\nestado: vigente\n---\n# La casa\n\nUn <b>texto</b> con **negrita** y [la guía](notas/riego.md).\n\n- uno\n- dos\n';

// 1. la caja
{
    const h = caja(DOC, { base: 'agentes/hogar', clase: 'chica' });
    assert.match(h, /^<div class="md chica" data-base="agentes\/hogar"><h1>La casa<\/h1>/, 'el formato del visor, sin el frontmatter');
    assert.ok(!/vigente|data-src|<b>/.test(h) && h.includes('&lt;b&gt;'), 'sin líneas, y el HTML propio como texto');
    assert.match(caja('x', { lectura: true }), /^<div class="md prosa prosa-md">/);
    assert.match(caja('x', { datos: { k: 'a"b' } }), /data-k="a&quot;b"/, 'sus datos, escapados');
    const sinLineas = dibujar(DOC, { fragmentos: true }).replace(/ data-(src|frag)="[^"]*"/g, '');
    assert.equal(sinLineas, dibujar(DOC, { sinLineas: true }), 'el visor dibuja lo mismo, con sus líneas');
}

// 2. lo ajeno
{
    const con = 'Mira ![el plano](https://rastreo.example/p.png) y ![](https://rastreo.example/q.png)';
    assert.match(dibujar(con), /<img /);
    for (const h of [dibujar(con, { ajeno: true }), linea(con, { ajeno: true })]) {
        assert.ok(!/<img/.test(h) && h.includes('[imagen: el plano]') && h.includes('[imagen: https://rastreo.example/q.png]'), h);
    }
    assert.equal(linea('un **dato**'), 'un <strong>dato</strong>', 'una línea, sin párrafo');
}

// 3. los enlaces
{
    const casos = [
        ['notas/riego.md', 'agentes/hogar', { archivo: 'agentes/hogar/notas/riego.md' }],
        ['../../README.md#uso', 'agentes/hogar', { archivo: 'README.md' }],
        ['notas/un%20plan.md', '/casa', { archivo: '/casa/notas/un plan.md' }],
        ['100%.md', '/casa', { archivo: '/casa/100%.md' }],
        ['a.md', 'servidor:/casa/obras', { archivo: 'servidor:/casa/obras/a.md' }],
        ['/etc/x.md', 'servidor:obras', { archivo: 'servidor:/etc/x.md' }],
        ['https://ejemplo.example/x#y', 'obras', { afuera: 'https://ejemplo.example/x#y' }],
        ['mailto:ana@ejemplo.example', 'obras', { afuera: 'mailto:ana@ejemplo.example' }],
        ['#uso', 'obras', undefined], ['', 'obras', undefined],
    ];
    for (const [href, base, espera] of casos) assert.deepEqual(destinoDe(href, base), espera, `${href} desde ${base}`);
}

// 4. los comentarios HTML no se dibujan, y es lo único que cambia
{
    const d = t => dibujar(t, { sinLineas: true });
    assert.equal(d('| a | b |\n|---|---|\n| sesión <!-- id: f-01 --> | <!-- x --> |').match(/<tbody>[\s\S]*<\/tbody>/)[0].replace(/\s+/g, ' '),
        '<tbody> <tr> <td>sesión </td> <td></td> </tr> </tbody>', 'en una celda');
    for (const solo of ['<!-- a -->', '<!-- a --> <!-- b -->', '<!--\na\n\n# b\n-->', '  <!-- a\n-->\n<!-- b -->']) assert.equal(d(solo), '', solo);
    assert.equal(d('<!-- a -->\n# T <!-- b -->\n\nuno <!-- **c** `d --> dos'), '<h1>T </h1>\n<p>uno  dos</p>\n');
    assert.equal(d('uno\n<!-- a\n\nb -->\ndos'), '<p>uno</p>\n<p>dos</p>\n', 'con una línea en blanco adentro, pegado a un párrafo');
    assert.equal((d('- uno\n<!-- a -->\n- dos').match(/<ul>/g) ?? []).length, 1, 'entre dos ítems, no parte la lista');
    assert.equal(d('> <!-- a\n> b -->\n> cita'), '<blockquote>\n<p>cita</p>\n</blockquote>\n');
    assert.equal(d('```\n<!-- a -->\n```'), '<pre><code>&lt;!-- a --&gt;\n</code></pre>\n', 'en código, sí');
    assert.match(d('usa `<!-- a -->`'), /<code>&lt;!-- a --&gt;<\/code>/);
    assert.match(d('uno <!-- sin cerrar'), /&lt;!-- sin cerrar/, 'sin cerrar, es texto');
    assert.match(d('<b>x</b> <!-- a --> <script>y</script>'), /^<p>&lt;b&gt;x&lt;\/b&gt; {2}&lt;script&gt;/, 'el resto del HTML, como texto');
    assert.equal(linea('alto <!-- a -->'), 'alto ');
    assert.match(dibujar('<!-- a\n-->\n\nuno', { fragmentos: true }), /<p data-src="3-4" data-frag="3-4">uno/, 'las líneas siguen siendo las del archivo');
}

// 5. uno solo
{
    const ts = readdirSync(path.join(raiz, 'src'), { recursive: true }).filter(f => f.endsWith('.ts'));
    const configuran = ts.filter(f => /from 'markdown-it'|require\('markdown-it'\)/.test(readFileSync(path.join(raiz, 'src', f), 'utf8')));
    assert.deepEqual(configuran, [path.join('web', 'markdown.ts')], 'un solo módulo configura markdown-it');
    const hoja = f => readFileSync(path.join(raiz, 'media', 'css', f), 'utf8');
    for (const f of readdirSync(path.join(raiz, 'media', 'css')).filter(x => x.endsWith('.css'))) {
        assert.ok(!/\.(det-md|md-pag|proy-readme)\b/.test(hoja(f)), `${f}: una caja de markdown con su propio formato`);
    }
}

console.log('markdown: un solo módulo lo dibuja, en su caja, con sus enlaces');
