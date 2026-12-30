// Prueba de editar un fragmento de un .md donde se lee (web/fragmento.ts, web/fuente.ts) en un navegador de verdad
// (Chromium, por Playwright) contra la página de juguete (pruebas/pagina_de_juguete.py), con la raíz en un repositorio de git
// de juguete. Nada de la persona.
//
// Lo que espera:
// · las celdas de una fila se parten igual que las dibuja markdown-it, y cada bloque dice sus líneas;
// · pasar por un párrafo muestra su lápiz; abre ahí el markdown de ese párrafo, con lo demás dibujado; ⌘S lo guarda y el resto
//   del archivo queda byte a byte, en un commit, sin moverse de donde estaba;
// · un título, el texto de un ítem (sin su lista de adentro), un bloque de código y una celda (⏎ guarda, un | se escapa);
// · los comentarios siguen anclados;
// · lo que escribe un programa: el lápiz apagado, que dice por qué, y no abre;
// · el conflicto: si cambió otra parte, queda sobre lo nuevo y lo dice; si cambió lo mismo, se ven los dos y se elige;
// · ⎋ con cambios pregunta; sin cambios, no; la ✕ también;
// · en el teléfono: un toque muestra «editar», del alto de un dedo, y se guarda con el botón.
// Necesita Chromium de Playwright (npx playwright-core install chromium-headless-shell): sin él, se salta esa parte.
// npm run prueba:fragmento
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import pw from 'playwright-core';

const aqui = path.dirname(fileURLToPath(import.meta.url));
let fallas = 0, corridas = 0;
const revisar = async (que, f) => {
    corridas++;
    try { await f(); console.log(`✓ ${que}`); } catch (e) { fallas++; console.log(`✗ ${que}: ${e.message.slice(0, 700)}`); }
};

const PLAN = `---
estado: "en curso"
---
# Plan de la huerta

Sembrar habas en marzo,  cuando *baje* el calor.
Con su segunda línea.

La cifra que importa: tres camas de dos metros.

## Pendientes

- comprar **semillas**
  - de haba
- regar los \`martes\`

| Cama | Riego   |  Nota |
|:-----|--------:|---|
| uno  | 3 \\| 4 | ñandú 🌱 |
| dos  |         | b |
| tres | goteo <!-- id: f-01 --> | c |

\`\`\`sh
regar --todo
\`\`\`

${Array.from({ length: 30 }, (_, i) => `Relleno ${i + 1}, para que haya que bajar.`).join('\n\n')}

## Referido por

<!-- AUTO-GENERADO por grafo.py · no editar a mano -->
- [otro](otro.md)
`;

// ── sin navegador: las líneas y las celdas ──
const { outputFiles } = await build({ entryPoints: [path.join(aqui, '../src/web/fuente.ts')], bundle: true, format: 'esm', write: false, platform: 'neutral', mainFields: ['module', 'main'] });
const fuente = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
await revisar('las celdas, como las parte markdown-it', () => {
    const dicen = l => fuente.celdas(l).map(([a, b]) => l.slice(a, b));
    assert.deepEqual(dicen('| uno  | 3 \\| 4 | ñandú 🌱 |'), ['uno', '3 \\| 4', 'ñandú 🌱']);
    assert.deepEqual(dicen('> | a |  | c'), ['a', '', 'c']);
    assert.deepEqual(dicen('a | b'), ['a', 'b']);
    assert.deepEqual(dicen('||x|\r'), ['', 'x']);
});
await revisar('cada fragmento dice sus líneas enteras, con frontmatter, listas y citas', () => {
    for (const texto of [PLAN, PLAN.replace(/\n/g, '\r\n')]) {
        const html = fuente.dibujar(texto, { fragmentos: true });
        const trozos = [...html.matchAll(/<(\w+)[^>]*data-frag="(\d+)-(\d+)"/g)].map(m => [m[1], texto.slice(...fuente.tramoDeBloque(texto, +m[2], +m[3])).replace(/\r/g, '')]);
        assert.deepEqual(trozos.slice(0, 7), [['h1', '# Plan de la huerta'], ['p', 'Sembrar habas en marzo,  cuando *baje* el calor.\nCon su segunda línea.'],
            ['p', 'La cifra que importa: tres camas de dos metros.'], ['h2', '## Pendientes'], ['li', '- comprar **semillas**'], ['li', '  - de haba'], ['li', '- regar los `martes`']]);
        assert.deepEqual(trozos[7], ['code', '```sh\nregar --todo\n```']);
    }
    assert.ok(!fuente.dibujar(PLAN).includes('data-frag'), 'sin pedirlo, no lo pone');
});

if (!existsSync(pw.chromium.executablePath())) {
    console.log('chromium: no está instalado (npx playwright-core install chromium-headless-shell): se salta lo demás');
    process.exit(fallas ? 1 : 0);
}

// ── la página de juguete ──
const entorno = { ...process.env };
for (const k of Object.keys(entorno)) if (k === 'TMUX' || k.startsWith('TELAR_')) delete entorno[k];
const servidor = spawn('python3', [path.join(aqui, 'pagina_de_juguete.py')], { env: entorno, stdio: ['ignore', 'pipe', 'pipe'] });
let delServidor = '';
servidor.stderr.on('data', d => { delServidor = (delServidor + d).slice(-4000); });
const apagar = () => { if (servidor.exitCode === null) servidor.kill('SIGTERM'); };
process.on('exit', apagar);
const { raiz, puerto, llave } = await new Promise((ok, mal) => {
    createInterface({ input: servidor.stdout }).once('line', l => { try { ok(JSON.parse(l)); } catch (e) { mal(e); } });
    servidor.once('exit', c => mal(new Error(`la página de juguete terminó (${c})`)));
});
const base = `http://127.0.0.1:${puerto}`;
const git = (...a) => execFileSync('git', ['-C', raiz, '-c', 'user.name=Prueba', '-c', 'user.email=prueba@ejemplo.invalid', ...a], { encoding: 'utf8' });
const archivo = path.join(raiz, 'notas', 'plan.md');
mkdirSync(path.dirname(archivo), { recursive: true });
writeFileSync(archivo, PLAN);
git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-qm', 'primero');
git('config', 'user.name', 'Prueba'); git('config', 'user.email', 'prueba@ejemplo.invalid');
for (let i = 0; ; i++) {
    try { if ((await fetch(`${base}/estatico/marco.css`)).status) break; } catch { /* todavía no */ }
    if (i > 100) throw new Error('la página de juguete no contesta');
    await new Promise(r => setTimeout(r, 100));
}
for (const cita of ['tres camas', 'semillas']) {
    const r = await fetch(`${base}/api/comentarios`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `telar_panel=${llave}` },
        body: JSON.stringify({ ruta: 'notas/plan.md', accion: 'comentar', texto: '¿y?', inicio: PLAN.indexOf(cita), fin: PLAN.indexOf(cita) + cita.length, cita, autor: 'Prueba' }) });
    assert.equal(r.status, 200, await r.text());
}

const nav = await pw.chromium.launch();
try {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    const errores = [];
    p.on('pageerror', e => errores.push(e.message));
    await p.goto(`${base}/?k=${llave}`);
    await p.waitForFunction(() => !!window.telar?.mostrar, null, { timeout: 15000 });
    const enDisco = () => readFileSync(archivo, 'utf8');
    const abrirDoc = async q => {
        await q.evaluate(() => window.telar.mostrar('arch:notas/plan.md'));
        await q.waitForSelector('.v-documento[data-listo] .doc-contenido mark.coment', { timeout: 10000 });
    };
    const escrito = () => p.evaluate(() => [...document.querySelectorAll('.frag-caja .cm-line')].map(l => l.textContent).join('\n'));
    /** pasa por `selector` y abre su lápiz */
    const abrir = async selector => {
        await p.mouse.move(2, 2);
        await p.locator(selector).first().hover();
        await p.click('.frag-lapiz:not(.apagada)', { timeout: 5000 });
        await p.waitForSelector('.frag-caja .cm-content', { timeout: 10000 });
    };
    const escribir = async texto => { await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.insertText(texto); };
    const cerrado = q => q.waitForFunction(() => !document.querySelector('.frag-caja') && document.querySelector('.v-documento[data-listo]'), null, { timeout: 8000 });
    const apretar = async texto => {
        await p.waitForFunction(() => document.querySelectorAll('dialog[open]').length > 1, null, { timeout: 5000 });
        await p.locator('dialog[open]').last().locator('[data-accion]').filter({ hasText: new RegExp(texto, 'i') }).first().click();
        await p.waitForFunction(() => document.querySelectorAll('dialog[open]').length === 1);
    };
    const anclados = () => p.waitForFunction(() => [...document.querySelectorAll('.doc-contenido mark.coment')].map(m => m.textContent).sort().join() === 'semillas,tres camas', null, { timeout: 5000 });
    const commits = async n => {
        for (let i = 0; i < 100; i++) { const t = git('log', '--format=%s').trim().split('\n'); if (t.length >= n) return t; await new Promise(r => setTimeout(r, 50)); }
        throw new Error(`no llegó el commit ${n}`);
    };
    let va = PLAN;
    const cambia = (de, a) => { assert.ok(va.includes(de), de); va = va.replace(de, () => a); };

    await abrirDoc(p);
    await revisar('un párrafo: el lápiz, su markdown ahí mismo, ⌘S, y el resto byte a byte', async () => {
        await abrir('.doc-contenido p:has(em)');
        assert.equal(await escrito(), 'Sembrar habas en marzo,  cuando *baje* el calor.\nCon su segunda línea.');
        assert.ok(await p.isVisible('.doc-contenido h1'), 'lo demás ya no se ve');
        assert.ok(!(await p.isVisible('.doc-contenido p:has(em)')), 'lo dibujado sigue debajo');
        await escribir('Sembrar *arvejas* en abril.');
        await p.keyboard.press('ControlOrMeta+s');
        await cerrado(p);
        cambia('Sembrar habas en marzo,  cuando *baje* el calor.\nCon su segunda línea.', 'Sembrar *arvejas* en abril.');
        assert.equal(enDisco(), va);
        assert.match(await p.textContent('.doc-contenido'), /Sembrar arvejas en abril\./);
        assert.equal((await commits(2))[0], 'visor: notas/plan.md: editado por la persona');
        assert.deepEqual(git('show', '--name-only', '--format=', 'HEAD').trim(), 'notas/plan.md');
    });
    await revisar('los comentarios siguen anclados', anclados);
    await revisar('un título, y el texto de un ítem sin su lista de adentro', async () => {
        await abrir('.doc-contenido h1');
        assert.equal(await escrito(), '# Plan de la huerta');
        await escribir('# El plan');
        await p.click('.frag-caja [data-accion="frag-guardar"]');
        await cerrado(p);
        cambia('# Plan de la huerta', '# El plan');
        await abrir('.doc-contenido li strong');
        assert.equal(await escrito(), '- comprar **semillas**');
        assert.ok(await p.isVisible('text=de haba'), 'la lista de adentro no se ve');
        await escribir('- comprar muchas **semillas**');
        await p.keyboard.press('ControlOrMeta+s');
        await cerrado(p);
        cambia('- comprar **semillas**', '- comprar muchas **semillas**');
        assert.equal(enDisco(), va);
        await anclados();
    });
    await revisar('una celda: ⏎ guarda, y un | no parte la fila', async () => {
        await abrir('.doc-contenido td:text-is("3 | 4")');
        assert.equal(await escrito(), '3 \\| 4');
        await escribir('5 | 6');
        await p.keyboard.press('Enter');
        await cerrado(p);
        cambia('3 \\| 4', '5 \\| 6');
        assert.equal(enDisco(), va);
        // una vacía
        await abrir('.doc-contenido tr:has(td:text-is("dos")) td:nth-child(2)');
        assert.equal(await escrito(), '');
        await escribir('diario');
        await p.keyboard.press('Enter');
        await cerrado(p);
        cambia('| dos  |         |', '| dos  | diario        |');
        assert.equal(enDisco(), va);
    });
    await revisar('una celda con un comentario HTML: no se ve, al editarla está, y se conserva', async () => {
        assert.ok(!(await p.textContent('.doc-contenido')).includes('<!--'), 'un comentario HTML a la vista');
        await abrir('.doc-contenido tr:has(td:text-is("tres")) td:nth-child(2)');
        assert.equal(await escrito(), 'goteo <!-- id: f-01 -->');
        await p.keyboard.press('Home');
        await p.keyboard.insertText('por ');
        await p.keyboard.press('Enter');
        await cerrado(p);
        cambia('| goteo <!-- id: f-01 --> |', '| por goteo <!-- id: f-01 --> |');
        assert.equal(enDisco(), va);
        assert.equal((await p.textContent('.doc-contenido tr:has(td:text-is("tres")) td:nth-child(2)')).trim(), 'por goteo');
    });
    await revisar('un bloque de código, sin moverse de donde estaba', async () => {
        await p.evaluate(() => { document.querySelector('.doc-cuerpo').scrollTop = 260; });
        await abrir('.doc-contenido pre');
        const antes = await p.evaluate(() => document.querySelector('.doc-cuerpo').scrollTop);
        assert.ok(antes > 0);
        await escribir('```sh\nregar --nada\n```');
        await p.keyboard.press('ControlOrMeta+s');
        await cerrado(p);
        cambia('regar --todo', 'regar --nada');
        assert.equal(enDisco(), va);
        assert.equal(await p.evaluate(() => document.querySelector('.doc-cuerpo').scrollTop), antes);
    });
    await revisar('lo que escribe un programa: el lápiz apagado dice por qué, y no abre', async () => {
        await p.locator('.doc-contenido a:text-is("otro")').hover();
        await p.waitForSelector('.frag-lapiz.apagada');
        assert.match(await p.getAttribute('.frag-lapiz', 'title'), /lo escribe un programa/);
        await p.click('.frag-lapiz');
        assert.ok(!(await p.$('.frag-caja')));
        await p.evaluate(() => { document.querySelector('.doc-cuerpo').scrollTop = 0; });
    });
    await revisar('si cambió otra parte del archivo, queda sobre lo nuevo y lo dice', async () => {
        await abrir('.doc-contenido h1');
        va = va.replace('- regar los', '- un agente estuvo aquí\n- regar los');
        writeFileSync(archivo, va);
        await escribir('# El plan de siempre');
        await p.keyboard.press('ControlOrMeta+s');
        await cerrado(p);
        cambia('# El plan', '# El plan de siempre');
        assert.equal(enDisco(), va);
        assert.match(await p.textContent('.doc-contenido'), /un agente estuvo aquí/);
        assert.ok(await p.isVisible('text=guardado sobre lo nuevo'), 'no lo dice');
        // lo de un agente sin commitear no se mezcla en un commit de la persona
        assert.ok(await p.isVisible('text=no los mezclo'), 'no dice que quedó sin commit');
        git('commit', '-qam', 'un agente');
    });
    const chocar = async (mio, afuera) => {
        await abrir('.doc-contenido p:has-text("La cifra")');
        const dice = await escrito();
        va = va.replace(dice, () => afuera);
        writeFileSync(archivo, va);
        await escribir(mio);
        await p.keyboard.press('ControlOrMeta+s');
        await p.waitForSelector('.frag-caja[data-estado="choque"]', { timeout: 5000 });
        assert.equal(enDisco(), va, 'se pisó lo de afuera');
        assert.equal(await p.textContent('.frag-afuera'), afuera);
        assert.equal(await escrito(), mio);
    };
    await revisar('si cambió lo mismo, se ven los dos: poner lo mío', async () => {
        await chocar('La cifra: tres camas, dice la persona.', 'La cifra: tres camas, dice un agente.');
        await p.click('.frag-caja [data-accion="frag-lo-mio"]');
        await cerrado(p);
        cambia('dice un agente.', 'dice la persona.');
        assert.equal(enDisco(), va);
        await anclados();
    });
    await revisar('… o dejar lo de afuera', async () => {
        await chocar('La cifra es otra.', 'La cifra: tres camas, otra vez el agente.');
        await p.click('.frag-caja [data-accion="frag-lo-de-afuera"]');
        await cerrado(p);
        assert.equal(enDisco(), va);
        assert.match(await p.textContent('.doc-contenido'), /otra vez el agente/);
        await anclados();
    });
    await revisar('⎋ sin cambios no pregunta; con cambios, sí; la ✕ también', async () => {
        await abrir('.doc-contenido h1');
        await p.keyboard.press('Escape');
        await cerrado(p);
        assert.ok(await p.isVisible('.doc-contenido h1'));
        await abrir('.doc-contenido h1');
        await escribir('# Borrador');
        await p.click('.doc-barra [data-accion="doc-cerrar"]');
        await p.waitForFunction(() => document.querySelectorAll('dialog[open]').length > 1);
        await p.keyboard.press('Escape'); // seguir editando
        await p.waitForFunction(() => document.querySelectorAll('dialog[open]').length === 1);
        assert.equal(await escrito(), '# Borrador');
        await p.click('.frag-caja [data-accion="frag-cancelar"]');
        await apretar('Descartar');
        await cerrado(p);
        assert.equal(await p.textContent('.doc-contenido h1'), 'El plan de siempre');
        assert.equal(enDisco(), va);
    });
    await revisar('sin errores en la página', async () => assert.deepEqual(errores, []));
    await ctx.close();

    // ── en el teléfono ──
    const tel = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const q = await tel.newPage();
    await q.goto(`${base}/?k=${llave}`);
    await q.waitForFunction(() => !!window.telar?.mostrar, null, { timeout: 15000 });
    await revisar('en el teléfono: un toque muestra «editar», del alto de un dedo, y se guarda con el botón', async () => {
        await abrirDoc(q);
        await q.tap('.doc-contenido h1');
        await q.waitForSelector('.frag-lapiz.con-dedo');
        assert.ok((await q.locator('.frag-lapiz').boundingBox()).height >= 44, 'muy chico para el dedo');
        await q.tap('.frag-lapiz');
        await q.waitForSelector('.frag-caja .cm-content');
        const caja = await q.locator('.frag-caja').boundingBox();
        assert.ok(caja.x >= 0 && caja.x + caja.width <= 390, `se sale de la pantalla: ${JSON.stringify(caja)}`);
        await q.keyboard.press('ControlOrMeta+a');
        await q.keyboard.insertText('# Desde el teléfono');
        await q.tap('.frag-caja [data-accion="frag-guardar"]');
        await cerrado(q);
        cambia('# El plan de siempre', '# Desde el teléfono');
        assert.equal(enDisco(), va);
    });
    await tel.close();
} finally {
    await nav.close();
    apagar();
}
if (fallas && delServidor) console.log(`lo último del servidor:\n${delServidor}`);
console.log(`${corridas - fallas}/${corridas}`);
process.exit(fallas ? 1 : 0);
