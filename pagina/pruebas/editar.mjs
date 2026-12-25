// Prueba del modo editar del visor de documentos (web/editar.ts, web/carpeta.ts, src/editor/editor.ts) en un navegador de
// verdad (Chromium, por Playwright) contra una página de telar de verdad, pero de juguete: pruebas/pagina_de_juguete.py
// levanta la API y la página en 127.0.0.1 y un puerto propio, con todo aislado (el hogar, la configuración, el estado, tmux)
// y una raíz vacía donde esta prueba deja sus archivos inventados. Nada de la persona.
//
// Lo que espera:
// · abrir: el lápiz cambia lo dibujado por el texto fuente en el editor (editor.js se baja recién ahí), con la letra de la
//   página, sin esquinas redondeadas, y la barra con el disquete y el lápiz encendido;
// · las teclas son del editor: las letras sueltas (l, c, e) y ⌘K no son atajos mientras tiene el foco;
// · guardar (⌘S): el archivo en el disco, en su lugar (el mismo inodo), y abajo «guardado»;
// · el conflicto: si el archivo cambió en el disco desde que se abrió, no se guarda, abajo lo dice, y lo del disco queda;
//   «releer» pregunta y trae el del disco;
// · salir sin guardar (⎋, la ✕): pregunta; «cancelar» sigue editando con lo escrito, «Descartar» vuelve a leer sin tocar el
//   archivo, «Guardar» guarda y vuelve a leer;
// · los comentarios: uno sobre una frase sigue anclado (su marca en el texto) después de editar arriba de ella;
// · uno que no se guarda desde aquí (un .md que no es UTF-8): el lápiz apagado, que dice por qué;
// · en el teléfono: el lápiz y el disquete, con toques, sin teclas.
// Necesita Chromium de Playwright (npx playwright-core install chromium-headless-shell): sin él, se salta.
// npm run prueba:editar
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import pw from 'playwright-core';

const aqui = path.dirname(fileURLToPath(import.meta.url));
if (!existsSync(pw.chromium.executablePath())) {
    console.log('chromium: no está instalado (npx playwright-core install chromium-headless-shell): se salta');
    process.exit(0);
}

// ── la página de juguete ──
const entorno = { ...process.env };
for (const k of Object.keys(entorno)) if (k === 'TMUX' || k.startsWith('TELAR_')) delete entorno[k];
const servidor = spawn('python3', [path.join(aqui, 'pagina_de_juguete.py')], { env: entorno, stdio: ['ignore', 'pipe', 'pipe'] });
// lo que dice el servidor, solo si algo falla
let delServidor = '';
servidor.stderr.on('data', d => { delServidor = (delServidor + d).slice(-4000); });
const apagar = () => { if (servidor.exitCode === null) servidor.kill('SIGTERM'); };
process.on('exit', apagar);
const { raiz, puerto, llave } = await new Promise((ok, mal) => {
    createInterface({ input: servidor.stdout }).once('line', l => { try { ok(JSON.parse(l)); } catch (e) { mal(e); } });
    servidor.once('exit', c => mal(new Error(`la página de juguete terminó (${c})`)));
});
const base = `http://127.0.0.1:${puerto}`;

const PLAN = `# Plan de la huerta

Sembrar habas en marzo, cuando baje el calor.

La cifra que importa: tres camas de dos metros.

## Pendientes

- comprar *semillas*
- regar los \`martes\`
`;
const archivo = path.join(raiz, 'notas', 'plan.md');
mkdirSync(path.dirname(archivo), { recursive: true });
writeFileSync(archivo, PLAN);
writeFileSync(path.join(raiz, 'notas', 'latin.md'), Buffer.from('# A\u00f1o\n', 'latin1'));

// esperar a que conteste
for (let i = 0; ; i++) {
    try { if ((await fetch(`${base}/estatico/marco.css`)).status) break; } catch { /* todavía no */ }
    if (i > 100) throw new Error('la página de juguete no contesta');
    await new Promise(r => setTimeout(r, 100));
}
// un comentario sobre «tres camas», como lo dejaría la persona (POST /comentarios, con la llave y sin Origin: como la CLI)
const r = await fetch(`${base}/api/comentarios`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `telar_panel=${llave}` },
    body: JSON.stringify({ ruta: 'notas/plan.md', accion: 'comentar', texto: '¿y la cuarta?', inicio: PLAN.indexOf('tres camas'),
        fin: PLAN.indexOf('tres camas') + 'tres camas'.length, cita: 'tres camas', autor: 'Prueba' }) });
assert.equal(r.status, 200, await r.text());

let fallas = 0, corridas = 0;
const revisar = async (que, f) => {
    corridas++;
    try { await f(); console.log(`✓ ${que}`); } catch (e) { fallas++; console.log(`✗ ${que}: ${e.message.slice(0, 600)}`); }
};

const nav = await pw.chromium.launch();
try {
    // ── en el laptop ──
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    const errores = [];
    p.on('pageerror', e => errores.push(e.message));
    await p.goto(`${base}/?k=${llave}`);
    await p.waitForFunction(() => !!window.telar?.mostrar, null, { timeout: 15000 });
    const abrirDoc = async (ruta = 'notas/plan.md') => {
        await p.evaluate(r => window.telar.mostrar(`arch:${r}`), ruta);
        await p.waitForSelector('.v-documento[data-listo] .doc-contenido', { timeout: 10000 });
    };
    const estado = () => p.getAttribute('.doc-editor-pie', 'data-estado');
    const textoEditor = () => p.evaluate(() => [...document.querySelectorAll('.cm-content .cm-line')].map(l => l.textContent).join('\n'));
    const enDisco = () => readFileSync(archivo, 'utf8');
    const dialogos = () => p.evaluate(() => document.querySelectorAll('dialog[open]').length);
    // la confirmación de la página (ui.aviso, encima del visor): su botón por su texto
    const apretar = async texto => {
        await p.waitForFunction(() => document.querySelectorAll('dialog[open]').length > 1, null, { timeout: 5000 });
        const botones = p.locator('dialog[open]').last().locator('[data-accion]');
        const textos = await botones.allTextContents();
        const i = textos.findIndex(t => t.toLowerCase().includes(texto.toLowerCase()));
        if (i < 0) throw new Error(`no hay «${texto}» en la confirmación: ${JSON.stringify(textos)}`);
        await botones.nth(i).click();
    };

    await abrirDoc();
    await revisar('el comentario está anclado antes de editar', async () => {
        // los comentarios llegan después del archivo (su propio pedido): se los espera, no se los da por llegados
        assert.ok(await p.waitForSelector('.doc-contenido mark.coment', { timeout: 5000 }).catch(() => null), 'sin la marca del comentario');
    });
    await revisar('abrir: el lápiz pone el texto fuente en el editor', async () => {
        assert.equal(await p.evaluate(() => !!window.telarEditor), false, 'editor.js se bajó antes de editar');
        await p.click('.doc-barra [data-accion="doc-editar"]');
        await p.waitForSelector('.cm-editor .cm-content', { timeout: 10000 });
        assert.equal(await textoEditor(), PLAN);
        assert.equal(await estado(), 'limpia');
        assert.ok(await p.$('.doc-barra [data-accion="doc-guardar"]'), 'sin el disquete');
        assert.ok(await p.$('.doc-barra [data-accion="doc-editar"].si'), 'el lápiz no está encendido');
        assert.ok(await p.$('.doc-contenido[hidden], article[hidden]'), 'lo dibujado sigue a la vista');
        const css = await p.evaluate(() => {
            const c = getComputedStyle(document.querySelector('.cm-scroller'));
            const v = getComputedStyle(document.querySelector('.v-documento'));
            const ed = getComputedStyle(document.querySelector('.cm-editor'));
            return { letra: c.fontFamily, pagina: v.fontFamily, radio: ed.borderRadius, fondo: ed.backgroundColor,
                superficie: getComputedStyle(document.body).getPropertyValue('--superficie').trim() };
        });
        assert.equal(css.letra.replace(/"/g, ''), css.pagina.replace(/"/g, ''), `otra letra: ${JSON.stringify(css)}`);
        assert.equal(css.radio, '0px');
    });
    await revisar('las teclas son del editor: las letras y ⌘K no son atajos', async () => {
        await p.click('.cm-content');
        await p.keyboard.press('ControlOrMeta+End');
        await p.keyboard.type('\nlce: una línea nueva');
        await p.keyboard.press('ControlOrMeta+k');
        assert.equal(await dialogos(), 1, 'se abrió otra ventana (⌘K)');
        assert.match(await textoEditor(), /lce: una línea nueva$/);
        assert.ok(!(await p.$('.v-documento.lectura')), 'la l puso el modo lectura');
        assert.equal(await estado(), 'sucia');
        assert.equal(enDisco(), PLAN, 'se escribió sin guardar');
    });
    await revisar('⌘S guarda en el disco, en su lugar', async () => {
        const inodo = statSync(archivo).ino;
        await p.keyboard.press('ControlOrMeta+s');
        await p.waitForFunction(() => document.querySelector('.doc-editor-pie')?.dataset.estado === 'guardado', null, { timeout: 5000 });
        assert.equal(enDisco(), await textoEditor());
        assert.match(enDisco(), /^# Plan de la huerta[^]*lce: una línea nueva$/);
        assert.equal(statSync(archivo).ino, inodo, 'otro inodo');
        assert.match(await p.textContent('.doc-editor-pie'), /guardado a las \d\d:\d\d/);
    });
    await revisar('si cambió en el disco, no lo pisa y lo dice', async () => {
        const deAfuera = enDisco() + '\nlo que escribió un agente\n';
        writeFileSync(archivo, deAfuera);
        await p.keyboard.type(' y más');
        await p.keyboard.press('ControlOrMeta+s');
        await p.waitForFunction(() => document.querySelector('.doc-editor-pie')?.dataset.estado === 'choque', null, { timeout: 5000 });
        assert.equal(enDisco(), deAfuera);
        assert.match(await p.textContent('.doc-editor-pie'), /cambió en el disco/);
        assert.match(await textoEditor(), / y más$/, 'se perdió lo escrito');
        // releer: pregunta, y trae el del disco
        await p.click('.doc-editor-pie [data-accion="doc-releer"]');
        await apretar('Descartar');
        await p.waitForSelector('.v-documento[data-listo] .doc-contenido:not([hidden])', { timeout: 5000 });
        assert.ok(!(await p.$('.cm-editor')), 'el editor sigue');
        assert.match(await p.textContent('.doc-contenido'), /lo que escribió un agente/);
        assert.equal(enDisco(), deAfuera);
    });
    await revisar('⎋ con cambios pregunta: cancelar sigue, Descartar no toca el archivo', async () => {
        const antes = enDisco();
        await p.click('.doc-barra [data-accion="doc-editar"]');
        await p.waitForSelector('.cm-editor .cm-content');
        await p.click('.cm-content');
        await p.keyboard.press('ControlOrMeta+Home');
        await p.keyboard.type('Borrador. ');
        await p.keyboard.press('Escape');
        await p.waitForFunction(() => document.querySelectorAll('dialog[open]').length > 1, null, { timeout: 5000 });
        assert.match(await p.locator('dialog[open]').last().textContent(), /cambios sin guardar/);
        await p.keyboard.press('Escape'); // cancelar
        await p.waitForFunction(() => document.querySelectorAll('dialog[open]').length === 1);
        assert.ok(await p.$('.cm-editor'), 'cancelar salió de editar');
        assert.match(await textoEditor(), /^Borrador\. # Plan/);
        await p.keyboard.press('Escape');
        await apretar('Descartar');
        await p.waitForFunction(() => !document.querySelector('.cm-editor'));
        assert.equal(enDisco(), antes);
        assert.ok(await p.$('.doc-contenido:not([hidden])'));
    });
    await revisar('la ✕ con cambios pregunta; Guardar guarda y vuelve a leer, con el comentario anclado', async () => {
        await p.click('.doc-barra [data-accion="doc-editar"]');
        await p.waitForSelector('.cm-editor .cm-content');
        await p.click('.cm-content');
        await p.keyboard.press('ControlOrMeta+Home');
        await p.keyboard.type('Una línea arriba de todo.\n\n');
        await p.click('.doc-barra [data-accion="doc-cerrar"]');
        await apretar('Guardar');
        await p.waitForFunction(() => !document.querySelector('.ventana-documento'), null, { timeout: 5000 });
        assert.ok(enDisco().startsWith('Una línea arriba de todo.\n\n# Plan'));
        await abrirDoc();
        await p.waitForSelector('.doc-contenido mark.coment', { timeout: 5000 });
        assert.equal(await p.textContent('.doc-contenido mark.coment'), 'tres camas');
    });
    await revisar('salir sin cambios no pregunta', async () => {
        await p.click('.doc-barra [data-accion="doc-editar"]');
        await p.waitForSelector('.cm-editor .cm-content');
        await p.click('.cm-content');
        await p.keyboard.press('Escape');
        await p.waitForFunction(() => !document.querySelector('.cm-editor'));
        assert.equal(await dialogos(), 1);
    });
    await revisar('uno que no se guarda desde aquí: el lápiz apagado dice por qué', async () => {
        await abrirDoc('notas/latin.md');
        const t = await p.getAttribute('.doc-barra [data-accion="doc-editar"]', 'title');
        assert.ok(await p.$('.doc-barra [data-accion="doc-editar"].apagada'), 'no está apagado');
        assert.match(t, /UTF-8/);
        await p.click('.doc-barra [data-accion="doc-editar"]');
        assert.ok(!(await p.$('.cm-editor')), 'se abrió el editor');
    });
    await revisar('sin errores en la página', async () => assert.deepEqual(errores, []));
    await ctx.close();

    // ── en el teléfono ──
    const tel = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const q = await tel.newPage();
    await q.goto(`${base}/?k=${llave}`);
    await q.waitForFunction(() => !!window.telar?.mostrar, null, { timeout: 15000 });
    await revisar('en el teléfono: el lápiz y el disquete, con toques', async () => {
        assert.ok(await q.evaluate(() => document.body.classList.contains('angosto')), 'no es angosto');
        await q.evaluate(() => window.telar.mostrar('arch:notas/plan.md'));
        await q.waitForSelector('.v-documento[data-listo] .doc-contenido');
        await q.tap('.doc-barra [data-accion="doc-editar"]');
        await q.waitForSelector('.cm-editor .cm-content');
        assert.equal(await q.evaluate(() => getComputedStyle(document.querySelector('.doc-lado')).display), 'none', 'la hoja de la barra tapa');
        await q.tap('.cm-content');
        await q.keyboard.press('ControlOrMeta+End');
        await q.keyboard.type('\nDesde el teléfono.');
        await q.tap('.doc-barra [data-accion="doc-guardar"]');
        await q.waitForFunction(() => document.querySelector('.doc-editor-pie')?.dataset.estado === 'guardado', null, { timeout: 5000 });
        assert.ok(enDisco().endsWith('Desde el teléfono.'));
        await q.tap('.doc-barra [data-accion="doc-editar"]');
        await q.waitForFunction(() => !document.querySelector('.cm-editor'));
        assert.match(await q.textContent('.doc-contenido'), /Desde el teléfono\./);
    });
    await tel.close();
} finally {
    await nav.close();
    apagar();
}
if (fallas && delServidor) console.log(`lo último del servidor:\n${delServidor}`);
console.log(`${corridas - fallas}/${corridas}`);
process.exit(fallas ? 1 : 0);
