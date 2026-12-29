// Prueba de los comentarios sobre un .html dibujado (web/comentarios-html.ts, src/incrustado/comentar-html.ts, el visor en
// web/carpeta.ts y la pestaña propia `/ver`) en un navegador de verdad (Chromium, por Playwright) contra una página de telar
// de juguete (pruebas/pagina_de_juguete.py: todo aislado, una raíz vacía donde esta prueba deja un .html inventado, una
// gantt hecha con divs, un SVG y una fila que dibuja un script). Nada de la persona.
//
// Lo que espera:
// · el .html se ve en su iframe aislado (sin allow-same-origin) y sus scripts corren (la fila que dibuja el suyo está);
// · seleccionar en el iframe hace aparecer «comentar» en la página, junto a lo seleccionado; comentarlo deja el hilo al
//   lado del archivo, marcado `"sobre": "dibujado"`, con la línea del archivo;
// · el tramo comentado se ve resaltado en el iframe (Custom Highlight API) con su número, sin tocar el DOM del .html, y
//   con los colores del tema que se ve (cambiarlo los cambia); un clic en el número abre su hilo en la barra;
// · uno resuelto no deja resaltado ni número (sigue en la lista, plegado; abierto desde ahí se ve su tramo), su tramo se
//   comenta de nuevo, y reabrirlo lo vuelve a marcar;
// · lo que dibujó un script desde sus datos se ancla en el archivo; lo que calculó (una suma) no se puede comentar, y se dice;
// · la tecla c en el iframe comenta, y ⎋ cierra lo abierto y después el visor;
// · editar el archivo: el hilo se reubica (otra línea) y sigue resaltado; si la cita desaparece, queda «sin ancla»;
// · desde el visor, el botón de su barra abre el archivo en su pestaña propia (`/ver?ruta=…`), y el visor sigue ahí;
// · sobre el iframe no sale globo (aunque tenga `title`), y uno abierto antes se va al entrar, en el visor y en `/ver`;
// · la pestaña propia: el visor a todo el ancho, sin la cabecera, la lista de hilos, la ✕ ni ese botón, con la barra
//   de comentarios plegable;
// · en el teléfono: seleccionar y comentar con toques; el visor, sin el botón de la pestaña propia.
// Necesita Chromium de Playwright (npx playwright-core install chromium-headless-shell): sin él, se salta.
// npm run prueba:html-comentarios
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
let delServidor = '';
servidor.stderr.on('data', d => { delServidor = (delServidor + d).slice(-4000); });
const apagar = () => { if (servidor.exitCode === null) servidor.kill('SIGTERM'); };
process.on('exit', apagar);
const { raiz, puerto, llave } = await new Promise((ok, mal) => {
    createInterface({ input: servidor.stdout }).once('line', l => { try { ok(JSON.parse(l)); } catch (e) { mal(e); } });
    servidor.once('exit', c => mal(new Error(`la página de juguete terminó (${c})`)));
});
const base = `http://127.0.0.1:${puerto}`;

const GANTT = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Plan de la casa</title>
<style>
  body { font: 15px/1.5 system-ui, sans-serif; margin: 24px; color: #222; }
  .fila { display: grid; grid-template-columns: 160px 1fr; align-items: center; height: 30px; }
  .pista { position: relative; height: 18px; background: #f1f1f1; }
  .barra { position: absolute; top: 0; height: 18px; background: #7aa2f7; color: #fff; font-size: 12px; padding-left: 4px; }
</style></head>
<body>
<h1>Plan de la casa</h1>
<p>Las fechas son estimadas: la obra gruesa depende del permiso municipal.</p>
<div class="fila"><span>Diseño</span><div class="pista"><div class="barra" style="left:0;width:20%">ene–feb</div></div></div>
<div class="fila"><span>Obra gruesa</span><div class="pista"><div class="barra" style="left:20%;width:40%">mar–jun</div></div></div>
<div id="dibujadas"></div>
<svg width="420" height="40" role="img"><title>hitos</title><text x="4" y="24">Hito: entrega de llaves</text></svg>
<p id="total"></p>
<script>
  const fases = [{ nombre: 'Terminaciones', semanas: 8, de: 'jul–ago' }];
  for (const f of fases) {
    const d = document.createElement('div');
    d.className = 'fila';
    d.innerHTML = '<span>' + f.nombre + '</span><div class="pista"><div class="barra" style="left:60%;width:20%">' + f.de + '</div></div>';
    document.getElementById('dibujadas').appendChild(d);
  }
  document.getElementById('total').textContent = 'En total: ' + (8 + 18) + ' semanas';
</script>
</body></html>
`;
const lineaDe = (html, que) => html.split('\n').findIndex(l => l.includes(que)) + 1;
const archivo = path.join(raiz, 'planes', 'gantt.html');
const lateral = path.join(raiz, 'planes', '.gantt.html.marginalia.json');
mkdirSync(path.dirname(archivo), { recursive: true });
writeFileSync(archivo, GANTT);

for (let i = 0; ; i++) {
    try { if ((await fetch(`${base}/estatico/marco.css`)).status) break; } catch { /* todavía no */ }
    if (i > 100) throw new Error('la página de juguete no contesta');
    await new Promise(r => setTimeout(r, 100));
}

let fallas = 0, corridas = 0;
const revisar = async (que, f) => {
    corridas++;
    try { await f(); console.log(`✓ ${que}`); } catch (e) { fallas++; console.log(`✗ ${que}: ${e.message.slice(0, 600)} ${(e.stack ?? "").split("\n").find(l => l.includes("html-comentarios.mjs")) ?? ""}`); }
};
const hilos = () => (existsSync(lateral) ? JSON.parse(readFileSync(lateral, 'utf8')).hilos : []);

/** El iframe del .html (Playwright entra aunque sea de otro origen). */
async function marcoDe(p) {
    const el = await p.waitForSelector('.v-documento[data-listo] article iframe', { timeout: 10000 });
    const f = await el.contentFrame();
    await f.waitForFunction(() => !!document.getElementById('total')?.textContent, null, { timeout: 5000 });
    return f;
}
/** Selecciona en el iframe la primera aparición de `texto` (como si la persona lo hubiera arrastrado). */
async function seleccionar(f, texto) {
    await f.evaluate(t => {
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
            const i = n.data.indexOf(t);
            if (i < 0 || n.parentElement.closest('script, style, #telar-comentar-capa')) continue;
            const r = document.createRange();
            r.setStart(n, i); r.setEnd(n, i + t.length);
            getSelection().removeAllRanges(); getSelection().addRange(r);
            return;
        }
        throw new Error(`no está «${t}»`);
    }, texto);
}
/** Comenta lo seleccionado desde la caja de la barra. */
async function escribir(p, texto) {
    await p.waitForSelector('.coment-tarjeta.nuevo textarea', { timeout: 5000 });
    await p.fill('.coment-tarjeta.nuevo textarea', texto);
    await p.click('.coment-tarjeta.nuevo [data-coment="guardar"]');
}
/** Sobre el iframe del .html no sale globo, aunque tenga `title`, y uno abierto antes se va al entrar: el iframe se traga
 *  los eventos del mouse, y el globo quedaba pegado hasta salir de él. */
async function sinGloboSobreElMarco(p) {
    const globo = () => p.evaluate(() => { const g = document.getElementById('globo'); return !!g && !g.hidden && g.textContent; });
    const marco = await (await p.$('article iframe')).boundingBox();
    // primero, un globo abierto: el de un botón de la barra del visor
    const boton = await p.$('.doc-barra [title]:not([hidden])');
    const b = await boton.boundingBox();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 });
    await p.waitForFunction(() => !document.getElementById('globo')?.hidden, null, { timeout: 3000 });
    // al entrar al iframe, se va; y adentro no vuelve
    await p.mouse.move(marco.x + marco.width / 2, marco.y + marco.height / 2, { steps: 8 });
    await p.waitForTimeout(150);
    assert.equal(await globo(), false, 'el globo sigue abierto sobre el iframe');
    await p.mouse.move(marco.x + marco.width / 2 + 40, marco.y + marco.height / 2 + 30, { steps: 4 });
    await p.waitForTimeout(150);
    assert.equal(await globo(), false, 'sale un globo sobre el iframe');
    // y el iframe conserva su nombre accesible
    assert.equal(await p.getAttribute('article iframe', 'title'), 'planes/gantt.html');
    await p.mouse.move(0, 0);
}
const numeros = f => f.evaluate(() => [...document.querySelectorAll('#telar-comentar-capa span')].map(s => s.textContent));
const resaltados = f => f.evaluate(() => Object.fromEntries([...CSS.highlights.keys()].map(k => [k, [...CSS.highlights.get(k)].map(r => r.toString())])));

const nav = await pw.chromium.launch();
try {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    const errores = [];
    p.on('pageerror', e => errores.push(e.message));
    await p.goto(`${base}/?k=${llave}`);
    await p.waitForFunction(() => !!window.telar?.mostrar, null, { timeout: 15000 });
    await p.evaluate(() => window.telar.mostrar('arch:planes/gantt.html'));
    let f = await marcoDe(p);

    await revisar('el .html, en su iframe aislado, con sus scripts andando', async () => {
        const sandbox = await p.getAttribute('article iframe', 'sandbox');
        assert.ok(!/allow-same-origin/.test(sandbox), sandbox);
        assert.match(await f.textContent('#dibujadas'), /Terminaciones/);
        assert.equal(await f.evaluate(() => { try { return String(parent.document); } catch { return 'aislado'; } }), 'aislado');
        assert.match(await p.textContent('.doc-lado'), /ninguno todavía/);
    });
    await revisar('sobre el iframe no sale globo, y uno abierto se va al entrar', () => sinGloboSobreElMarco(p));
    await revisar('seleccionar en el iframe: «comentar» aparece en la página, junto a lo seleccionado', async () => {
        await seleccionar(f, 'Obra gruesa');
        const flota = await p.waitForSelector('.coment-flota', { timeout: 5000 });
        const caja = await flota.boundingBox(), marco = await (await p.$('article iframe')).boundingBox();
        assert.ok(caja.y > marco.y && caja.y < marco.y + 200, `lejos: ${JSON.stringify({ caja, marco })}`);
        await p.click('.coment-flota [data-coment="comentar"]');
        await escribir(p, 'mover el inicio a abril');
        await p.waitForSelector('.coment-fila[data-hilo="h1"]', { timeout: 5000 });
        const [h] = hilos();
        assert.equal(h.ancla.cita, 'Obra gruesa');
        assert.equal(h.ancla.sobre, 'dibujado');
        assert.match(await p.textContent('.coment-fila[data-hilo="h1"]'), new RegExp(`línea ${lineaDe(GANTT, '<span>Obra gruesa')}\\b`));
    });
    await revisar('el tramo, resaltado en el iframe con su número, sin tocar su DOM', async () => {
        await f.waitForFunction(() => CSS.highlights.size > 0, null, { timeout: 5000 });
        const r = await resaltados(f);
        assert.deepEqual(Object.values(r).flat(), ['Obra gruesa'], JSON.stringify(r));
        assert.deepEqual(await numeros(f), ['1']);
        assert.equal(await f.evaluate(() => document.querySelectorAll('mark').length), 0);
        // con otro tema en la página, las marcas toman sus colores (sin volver a abrir el archivo)
        const estilo = () => f.evaluate(() => document.getElementById('telar-comentar-estilo')?.textContent ?? '');
        const antes = await estilo(), tema = await p.evaluate(() => document.documentElement.dataset.tema ?? '');
        await p.evaluate(() => { document.documentElement.dataset.tema = 'latte'; });
        await f.waitForFunction(a => document.getElementById('telar-comentar-estilo')?.textContent !== a, antes, { timeout: 3000 });
        await p.evaluate(t => { document.documentElement.dataset.tema = t; }, tema);
        await f.waitForFunction(a => document.getElementById('telar-comentar-estilo')?.textContent === a, antes, { timeout: 3000 });
        assert.equal(await estilo(), antes);
    });
    await revisar('un clic en su número abre su hilo en la barra', async () => {
        await p.click('.coment-tarjeta [data-coment="cerrar"]').catch(() => undefined);
        await f.click('#telar-comentar-capa span');
        await p.waitForSelector('.coment-fila.activa[data-hilo="h1"]', { timeout: 5000 });
        assert.ok(Object.keys(await resaltados(f)).includes('telar-abierto-fuerte'), 'el abierto no se ve más fuerte');
    });
    await revisar('lo que un script dibujó de sus datos se ancla en el archivo; con la tecla c', async () => {
        await p.keyboard.press('Escape');
        await seleccionar(f, 'Terminaciones');
        await f.click('h1'); // el foco, en el iframe
        await seleccionar(f, 'Terminaciones');
        await f.press('body', 'c');
        await escribir(p, 'son diez semanas');
        await p.waitForSelector('.coment-fila[data-hilo="h2"]', { timeout: 5000 });
        const h = hilos().find(x => x.id === 'h2');
        assert.equal(h.ancla.sobre, undefined, JSON.stringify(h.ancla));
        assert.match(await p.textContent('.coment-fila[data-hilo="h2"]'), new RegExp(`línea ${lineaDe(GANTT, "nombre: 'Terminaciones'")}\\b`));
        await f.waitForFunction(() => document.querySelectorAll('#telar-comentar-capa span').length === 2, null, { timeout: 5000 });
    });
    await revisar('lo que un script calculó no se comenta, y se dice', async () => {
        await p.keyboard.press('Escape');
        await seleccionar(f, '26 semanas');
        await p.click('.coment-flota [data-coment="comentar"]');
        await escribir(p, '¿de dónde sale?');
        await p.waitForFunction(() => /script/.test(document.querySelector('.coment-tarjeta.nuevo .coment-problema')?.textContent ?? ''), null, { timeout: 5000 });
        assert.equal(hilos().length, 2);
        await p.click('.coment-tarjeta.nuevo [data-coment="cerrar"]');
    });
    await revisar('⎋ en el iframe: cierra lo abierto, y después el visor', async () => {
        await p.click('.coment-fila[data-hilo="h1"]');
        await f.click('h1');
        await f.press('body', 'Escape');
        await p.waitForFunction(() => !document.querySelector('.coment-fila.activa'), null, { timeout: 3000 });
        assert.ok(await p.$('.ventana-documento'), 'cerró el visor de una');
        await f.press('body', 'Escape');
        await p.waitForFunction(() => !document.querySelector('.ventana-documento'), null, { timeout: 3000 });
    });
    await revisar('editar el .html: el hilo se reubica y sigue resaltado; sin su cita, queda sin ancla', async () => {
        const v2 = GANTT.replace('<h1>Plan de la casa</h1>', '<h1>Plan de la casa</h1>\n<p>Versión 2.</p>\n<p>Con el permiso al día.</p>');
        writeFileSync(archivo, v2);
        await p.evaluate(() => window.telar.mostrar('arch:planes/gantt.html'));
        f = await marcoDe(p);
        await p.waitForSelector('.coment-fila[data-hilo="h1"]', { timeout: 5000 });
        assert.match(await p.textContent('.coment-fila[data-hilo="h1"]'), new RegExp(`línea ${lineaDe(v2, '<span>Obra gruesa')}\\b`));
        await f.waitForFunction(() => document.querySelectorAll('#telar-comentar-capa span').length === 2, null, { timeout: 5000 });
        assert.ok(Object.values(await resaltados(f)).flat().includes('Obra gruesa'));
        // la fila y la de arriba, reescritas: ni la cita ni lo que la rodeaba siguen ahí
        const lineas = GANTT.split('\n'), i = lineaDe(GANTT, '<span>Diseño') - 1;
        lineas.splice(i, 2, '<div class="fila"><span>Todo de una vez</span><div class="pista"><div class="barra" style="left:0;width:60%">ene–jun</div></div></div>');
        writeFileSync(archivo, lineas.join('\n'));
        await p.click('.doc-barra [data-accion="doc-cerrar"]');
        await p.evaluate(() => window.telar.mostrar('arch:planes/gantt.html'));
        f = await marcoDe(p);
        await p.waitForSelector('.coment-grupo', { timeout: 5000 });
        assert.match(await p.textContent('.coment-grupo'), /sin ancla/);
        assert.match(await p.textContent('.coment-fila[data-hilo="h1"]'), /sin ancla/);
        writeFileSync(archivo, GANTT);
        await p.click('.doc-barra [data-accion="doc-cerrar"]');
    });
    await revisar('desde el visor, su pestaña propia: el botón de la barra abre `/ver` con la ruta', async () => {
        await p.evaluate(() => window.telar.mostrar('arch:planes/gantt.html'));
        await p.waitForSelector('.ventana-documento .doc-barra [data-accion="doc-pestana"]', { timeout: 5000 });
        const [nueva] = await Promise.all([ctx.waitForEvent('page'), p.click('.doc-barra [data-accion="doc-pestana"]')]);
        await nueva.waitForURL(/\/ver\?/, { timeout: 5000 });
        assert.equal(nueva.url(), `${base}/ver?ruta=${encodeURIComponent('planes/gantt.html')}`);
        await nueva.waitForSelector('.v-documento .doc-barra .pantalla-nombre', { timeout: 5000 });
        assert.equal(await nueva.title(), 'gantt.html · telar');
        assert.ok(await p.$('.ventana-documento'), 'el visor sigue abierto donde estaba');
        await nueva.close();
        await p.click('.doc-barra [data-accion="doc-cerrar"]');
    });
    await revisar('la pestaña propia: el visor a todo el ancho, sin cabecera, lista ni ✕', async () => {
        const q = await ctx.newPage();
        q.on('pageerror', e => errores.push(e.message));
        await q.goto(`${base}/ver?ruta=${encodeURIComponent('planes/gantt.html')}`);
        const g = await marcoDe(q);
        await q.waitForSelector('.coment-fila[data-hilo="h1"]', { timeout: 5000 });
        await sinGloboSobreElMarco(q);
        const vista = await q.evaluate(() => ({
            cabecera: getComputedStyle(document.querySelector('body > header')).display,
            barra: getComputedStyle(document.querySelector('#barra')).display,
            cerrar: !!document.querySelector('.doc-barra [data-accion="doc-cerrar"]')?.getClientRects().length,
            pestana: !!document.querySelector('.doc-barra [data-accion="doc-pestana"]'),
            ancho: document.querySelector('.v-documento').getBoundingClientRect().width,
            ventana: !!document.querySelector('dialog[open]'),
            titulo: document.title,
        }));
        assert.deepEqual({ ...vista, ancho: vista.ancho >= 1270 }, { cabecera: 'none', barra: 'none', cerrar: false, pestana: false, ancho: true, ventana: false,
            titulo: 'gantt.html · telar' });
        await g.waitForFunction(() => document.querySelectorAll('#telar-comentar-capa span').length === 2, null, { timeout: 5000 });
        // la barra de comentarios se pliega, y el .html gana su ancho
        const antes = (await q.$eval('article iframe', x => x.getBoundingClientRect().width));
        await q.click('.doc-lado [data-doc-lado="plegar"]');
        await q.waitForFunction(a => document.querySelector('article iframe').getBoundingClientRect().width > a + 100, antes, { timeout: 3000 });
        await seleccionar(g, 'Diseño');
        await q.click('.coment-flota [data-coment="comentar"]');
        await escribir(q, 'agregar la revisión con el arquitecto');
        await q.waitForSelector('.coment-fila[data-hilo="h3"]', { timeout: 5000 });
        await q.close();
    });

    await revisar('un .html grande (3 MB) se ve entero, con la imagen, el CSS y el JS de al lado, y se comenta', async () => {
        const dir = path.join(raiz, 'informe');
        mkdirSync(path.join(dir, 'assets'), { recursive: true });
        // un PNG de 1×1
        writeFileSync(path.join(dir, 'assets', 'punto.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
        writeFileSync(path.join(dir, 'assets', 'estilo.css'), 'h1 { color: rgb(1, 2, 3); }\n');
        writeFileSync(path.join(dir, 'assets', 'app.js'), "document.getElementById('total').textContent = 'el JS de al lado corrió';\n");
        const relleno = `<p>${'relleno '.repeat(120)}</p>\n`.repeat(3200);
        const html = '<!doctype html>\n<html lang="es"><head><meta charset="utf-8"><link rel="stylesheet" href="assets/estilo.css"></head>\n'
            + '<body>\n<h1>Informe grande</h1>\n<img id="punto" src="assets/punto.png" alt="">\n' + relleno
            + '<p>La última sección del informe.</p>\n<p id="total"></p>\n<script src="assets/app.js"></script>\n</body></html>\n';
        assert.ok(html.length > 3e6, String(html.length));
        writeFileSync(path.join(dir, 'grande.html'), html);
        await p.evaluate(() => window.telar.mostrar('arch:informe/grande.html'));
        const g = await marcoDe(p);
        assert.equal(await g.textContent('#total'), 'el JS de al lado corrió');
        assert.equal(await g.$eval('h1', x => getComputedStyle(x).color), 'rgb(1, 2, 3)');
        await g.waitForFunction(() => document.getElementById('punto').complete, null, { timeout: 5000 });
        assert.equal(await g.$eval('#punto', x => x.naturalWidth), 1);
        await seleccionar(g, 'La última sección');
        await p.click('.coment-flota [data-coment="comentar"]');
        await escribir(p, 'confirmar el cierre');
        await p.waitForSelector('.coment-fila[data-hilo="h1"]', { timeout: 10000 });
        const [h] = JSON.parse(readFileSync(path.join(dir, '.grande.html.marginalia.json'), 'utf8')).hilos;
        assert.equal(h.ancla.sobre, 'dibujado');
        assert.equal(h.ancla.cita, 'La última sección');
        await g.waitForFunction(() => document.querySelectorAll('#telar-comentar-capa span').length === 1, null, { timeout: 5000 });
        await p.click('.doc-barra [data-accion="doc-cerrar"]');
    });

    await revisar('un enlace del .html a lo que no está: la falla lo nombra, y «volver» vuelve al .html', async () => {
        writeFileSync(path.join(raiz, 'informe', 'enlace.html'), '<!doctype html><meta charset="utf-8"><body><h1>Con enlace</h1>'
            + '<p><a id="anexo" href="anexo.html">el anexo</a></p><p id="total">listo</p></body>');
        await p.evaluate(() => window.telar.mostrar('arch:informe/enlace.html'));
        const g = await marcoDe(p);
        await g.click('#anexo');
        await p.waitForSelector('.estado-documento', { timeout: 10000 });
        assert.match(await p.textContent('.estado-documento .ventana-titulo, .estado-documento .ventana'), /«anexo\.html» no está/);
        await p.click('.estado-documento [data-accion="doc-atras"]');
        const h = await marcoDe(p);
        assert.equal(await h.textContent('h1'), 'Con enlace');
        await p.click('.doc-barra [data-accion="doc-cerrar"]');
    });

    await revisar('un resuelto no deja marca: su tramo se comenta de nuevo, y reabrirlo la vuelve a dibujar', async () => {
        const doc = path.join(raiz, 'planes', 'corto.html'), lado = path.join(raiz, 'planes', '.corto.html.marginalia.json');
        const suyos = () => JSON.parse(readFileSync(lado, 'utf8')).hilos;
        writeFileSync(doc, '<!doctype html><meta charset="utf-8"><body><h1>Plan corto</h1><p>Empieza en marzo.</p><p id="total">listo</p></body>');
        await p.evaluate(() => window.telar.mostrar('arch:planes/corto.html'));
        const g = await marcoDe(p);
        const marcados = async n => {
            await g.waitForFunction(k => document.querySelectorAll('#telar-comentar-capa span').length === k, n, { timeout: 5000 });
            return Object.values(await resaltados(g)).flat();
        };
        const comentar = async (texto, id) => {
            await seleccionar(g, 'Plan corto');
            await p.click('.coment-flota [data-coment="comentar"]');
            await escribir(p, texto);
            await p.waitForSelector(`.coment-fila.activa[data-hilo="${id}"]`, { timeout: 5000 });
        };
        await comentar('otro título', 'h1');
        assert.deepEqual(await marcados(1), ['Plan corto']);
        // resolverlo: se cierra, y se van su resaltado y su número; en la lista, plegado
        await p.click('.coment-tarjeta [data-coment="resolver"]');
        assert.deepEqual(await marcados(0), []);
        await p.waitForSelector('.coment-resueltos .coment-fila[data-hilo="h1"]', { state: 'attached', timeout: 5000 });
        assert.equal(await p.isVisible('.coment-fila[data-hilo="h1"]'), false, 'plegado');
        const ancla = suyos()[0].ancla;
        // un clic en el tramo no lo abre
        await g.click('h1');
        await p.waitForTimeout(200);
        assert.equal(await p.$('.coment-tarjeta'), null);
        // abrirlo desde la lista muestra su tramo; cerrarlo lo quita
        await p.click('.coment-resueltos > summary');
        await p.click('.coment-fila[data-hilo="h1"]');
        assert.deepEqual(await marcados(1), ['Plan corto']);
        await p.click('.coment-tarjeta [data-coment="cerrar"]');
        assert.deepEqual(await marcados(0), []);
        // el mismo tramo, un hilo nuevo; el resuelto, como estaba
        await comentar('más corto', 'h2');
        assert.deepEqual(await marcados(1), ['Plan corto']);
        assert.deepEqual(await numeros(g), ['1']);
        assert.deepEqual(suyos().map(h => [h.id, h.estado, h.ancla.cita]), [['h1', 'resuelto', 'Plan corto'], ['h2', 'abierto', 'Plan corto']]);
        assert.deepEqual(suyos()[0].ancla, ancla);
        // reabrirlo lo vuelve a marcar, también cerrado
        await p.click('.coment-fila[data-hilo="h1"]');
        await p.click('.coment-tarjeta [data-coment="reabrir"]');
        await p.waitForFunction(() => !document.querySelector('.coment-resueltos'), null, { timeout: 5000 });
        await p.click('.coment-tarjeta [data-coment="cerrar"]');
        assert.deepEqual(await marcados(2), ['Plan corto', 'Plan corto']);
        await p.click('.doc-barra [data-accion="doc-cerrar"]');
    });

    // ── en el teléfono ──
    const tel = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const t = await tel.newPage();
    t.on('pageerror', e => errores.push(e.message));
    await t.goto(`${base}/?k=${llave}`);
    await t.goto(`${base}/ver?ruta=${encodeURIComponent('planes/gantt.html')}`);
    await revisar('en el teléfono: seleccionar y comentar con toques', async () => {
        const g = await marcoDe(t);
        await seleccionar(g, 'Hito: entrega de llaves');
        await t.waitForSelector('.coment-flota', { timeout: 5000 });
        await t.tap('.coment-flota [data-coment="comentar"]');
        await t.waitForSelector('.coment-tarjeta.nuevo textarea', { timeout: 5000 });
        await t.fill('.coment-tarjeta.nuevo textarea', 'confirmar la fecha');
        await t.tap('.coment-tarjeta.nuevo [data-coment="guardar"]');
        await t.waitForFunction(() => document.querySelectorAll('.coment-fila[data-hilo]').length === 4, null, { timeout: 5000 });
        const h = hilos().find(x => x.ancla.cita === 'Hito: entrega de llaves');
        assert.equal(h?.ancla.sobre, 'dibujado');
    });

    await revisar('en el teléfono, el visor no ofrece la pestaña propia: ya ocupa la pantalla', async () => {
        await t.goto(`${base}/`);
        await t.evaluate(() => window.telar.mostrar('arch:planes/gantt.html'));
        await t.waitForSelector('.ventana-documento .v-documento[data-listo="1"] article iframe', { state: 'attached', timeout: 5000 });
        assert.equal(await t.$eval('.doc-barra [data-accion="doc-pestana"]', x => x.getClientRects().length), 0);
    });
    await revisar('sin errores de la página', async () => { assert.deepEqual(errores, []); });
} finally {
    await nav.close();
    apagar();
}
if (fallas) console.log(delServidor);
console.log(`${corridas - fallas}/${corridas}`);
process.exit(fallas ? 1 : 0);
