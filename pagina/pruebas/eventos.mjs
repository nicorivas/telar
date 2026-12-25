// Prueba de que muchas pestañas de telar no dejen muda la página (src/web/eventos.ts): los avisos de `/eventos` van por un
// WebSocket, que no cuenta entre las seis conexiones HTTP/1.1 que un navegador abre a una misma dirección. Con un
// EventSource por pestaña, seis abiertas ocupaban las seis y ningún otro pedido salía (17 y 21-dic-2026).
//
// 1. La conexión sola, con un WebSocket y un reloj de mentira: se rehace a los 3 s, al tiro al volver a mirarla o al volver
//    la red, y nunca hay dos.
// 2. En Chromium de verdad, donde está el tope, contra una página de juguete (pruebas/pagina_de_juguete.py), por http y con
//    un nombre que no es localhost, como la de un laptop en Tailscale (ahí no hay `navigator.locks`):
//    · con ocho pestañas (la página y siete documentos) una novena carga, y un aviso les llega a todas; la página relee;
//    · ninguna deja una conexión HTTP tomada, y cada una tiene un solo WebSocket de avisos;
//    · lo mismo después de reiniciar telar, cuando todas se reconectan juntas, y al cerrar la primera;
//    · de control: con seis EventSource, un pedido no sale (si el navegador deja de tener ese tope, se sabe).
// Necesita Chromium de Playwright (npx playwright-core install chromium-headless-shell): sin él, la segunda parte se salta.
// npm run prueba:eventos
import { build } from 'esbuild';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import pw from 'playwright-core';

const aqui = path.dirname(fileURLToPath(import.meta.url));
// la sesión de la página de juguete: aquí, para reiniciarla sin perder lo suyo
const sesion = mkdtempSync(path.join(tmpdir(), 'telar-pruebas-'));
process.on('exit', () => rmSync(sesion, { recursive: true, force: true }));

// ── 1. la conexión sola ──
{
    const outfile = path.join(sesion, 'eventos.cjs');
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'web', 'eventos.ts')], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
    const abiertos = [], oyen = {}, relojes = new Map();
    let reloj = 0;
    class Falso {
        static OPEN = 1;
        constructor(url) { this.url = url; this.readyState = 0; abiertos.push(this); }
        abre() { this.readyState = 1; this.onopen(); }
        cae() { this.readyState = 3; this.onclose(); }
    }
    const oir = (n, f) => { (oyen[n] ??= []).push(f); };
    Object.assign(globalThis, { WebSocket: Falso, location: { protocol: 'http:', host: 'telar.prueba:1' },
        document: { hidden: false, addEventListener: oir },
        window: { addEventListener: oir, setTimeout: (f, ms) => { relojes.set(++reloj, { f, ms }); return reloj; }, clearTimeout: n => relojes.delete(n) } });
    const pasa = n => { for (const f of oyen[n]) f({ persisted: true }); };
    const suena = () => { const [[n, r]] = relojes; relojes.delete(n); r.f(); return r.ms; };
    let aperturas = 0;
    const avisos = [];
    createRequire(import.meta.url)(outfile).escuchar({ alAbrir: () => aperturas++, alAviso: t => avisos.push(t) });
    assert.equal(abiertos[0].url, 'ws://telar.prueba:1/eventos');
    abiertos[0].abre(); abiertos[0].onmessage({ data: 'tareas:3:a' });
    assert.deepEqual([aperturas, avisos], [1, ['tareas:3:a']]);
    for (const n of ['visibilitychange', 'online', 'pageshow']) pasa(n);
    assert.equal(abiertos.length, 1, 'con la conexión andando, volver a mirarla no abre otra');
    abiertos[0].cae();
    assert.equal(suena(), 3000, 'telar se fue: otra vez a los 3 s');
    abiertos[1].cae();   // todavía no volvía
    assert.equal(relojes.size, 1);
    document.hidden = true; pasa('visibilitychange');
    assert.equal(abiertos.length, 2, 'al esconderla no se apura');
    document.hidden = false; pasa('visibilitychange');
    assert.deepEqual([abiertos.length, relojes.size], [3, 0], 'al volver a mirarla, al tiro, y el reintento que esperaba ya no va');
    pasa('online');
    assert.equal(abiertos.length, 3, 'conectándose no abre otra');
    abiertos[2].abre();
    assert.equal(aperturas, 2, 'cada vez que vuelve, avisa');
    for (const k of ['WebSocket', 'location', 'document', 'window']) delete globalThis[k];
}

if (!existsSync(pw.chromium.executablePath())) {
    console.log('eventos: ok la conexión sola; chromium no está instalado (npx playwright-core install chromium-headless-shell): lo demás se salta');
    process.exit(0);
}

// ── 2. la página de juguete, que se puede reiniciar ──
const entorno = { ...process.env, PRUEBAS_TELAR_SESION: sesion };
for (const k of Object.keys(entorno)) if (k === 'TMUX' || k.startsWith('TELAR_')) delete entorno[k];
let delServidor = '', servidor;
async function levantar(puerto = 0) {
    servidor = spawn('python3', [path.join(aqui, 'pagina_de_juguete.py'), '--puerto', String(puerto)], { env: entorno, stdio: ['ignore', 'pipe', 'pipe'] });
    const este = servidor;
    este.stderr.on('data', d => { delServidor = (delServidor + d).slice(-4000); });
    const datos = await new Promise((ok, mal) => {
        createInterface({ input: este.stdout }).once('line', l => { try { ok(JSON.parse(l)); } catch (e) { mal(e); } });
        este.once('exit', c => mal(new Error(`la página de juguete terminó (${c}): ${delServidor}`)));
    });
    await hasta('que conteste la página de juguete', async () => { try { return (await fetch(`http://127.0.0.1:${datos.puerto}/estatico/marco.css`)).status; } catch { return false; } });
    return datos;
}
const apagar = () => new Promise(r => { if (servidor.exitCode !== null) return r(); servidor.once('exit', r); servidor.kill('SIGTERM'); });
process.on('exit', () => { if (servidor?.exitCode === null) servidor.kill('SIGTERM'); });
/** esperar algo, y si no llega decir qué */
async function hasta(que, f, plazo = 20000) {
    for (const fin = Date.now() + plazo; Date.now() < fin; await new Promise(r => setTimeout(r, 50))) if (await f()) return;
    throw new Error(`no pasó en ${plazo} ms: ${que}`);
}

const { raiz, estado, puerto, llave } = await levantar();
mkdirSync(path.join(raiz, 'notas'), { recursive: true });
for (let i = 1; i <= 12; i++) writeFileSync(path.join(raiz, 'notas', `n${i}.md`), `# Nota ${i}\n\nLa huerta, parte ${i}.\n`);
/** algo cambia por fuera: su número sube, y eso es lo que se avisa. Devuelve el número */
function cambia(coleccion) {
    const r = spawnSync('python3', ['-c', 'import sys; from telar import cambios; print(cambios.anotar(sys.argv[1], sys.argv[2]))', estado, coleccion],
        { env: { ...entorno, PYTHONPATH: path.join(aqui, '..', '..', 'src') }, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return Number(r.stdout);
}

const nav = await pw.chromium.launch({ args: ['--host-resolver-rules=MAP telar.prueba 127.0.0.1'] });
const base = `http://telar.prueba:${puerto}`;
try {
    const ctx = await nav.newContext();
    /** una pestaña, con lo que se ve de su red: sus WebSocket de avisos, lo que le llegó por ellos y lo que pidió por HTTP */
    async function abrir(ruta) {
        const t = { p: await ctx.newPage(), ws: new Set(), avisos: [], pedidos: [], enCurso: new Set() };
        t.p.on('websocket', w => {
            if (!w.url().endsWith('/eventos')) return;
            t.ws.add(w); w.on('close', () => t.ws.delete(w)); w.on('framereceived', f => t.avisos.push(String(f.payload)));
        });
        t.p.on('request', r => { t.pedidos.push(new URL(r.url()).pathname); t.enCurso.add(r); });
        // con la respuesta empezada ya casi suelta la conexión (Playwright no da por terminada una cuyo cuerpo nadie lee),
        // salvo un flujo, que no termina
        t.p.on('response', r => { if (!/event-stream/.test(r.headers()['content-type'] ?? '')) t.enCurso.delete(r.request()); });
        t.p.on('requestfailed', r => t.enCurso.delete(r));
        await t.p.goto(`${base}${ruta}`, { timeout: 15000 });
        return t;
    }
    const documento = async i => {
        const t = await abrir(`/ver?ruta=${encodeURIComponent(path.join(raiz, 'notas', `n${i}.md`))}`);
        await t.p.waitForFunction(x => document.body.innerText.includes(x), `La huerta, parte ${i}.`, { timeout: 15000 });
        return t;
    };
    /** sube el número de los hilos, y tiene que llegarles a todas; la página, además, los relee */
    async function avisar(ts, cuando) {
        const pagina = ts.find(t => t.pagina), antes = pagina?.pedidos.filter(r => r === '/api/hilos').length;
        const n = cambia('hilos');
        await hasta(`${cuando}: el aviso hilos:${n} en las ${ts.length} pestañas`, () => ts.every(t => t.avisos.some(a => a.startsWith(`hilos:${n}:`))));
        if (pagina) await hasta(`${cuando}: la página relee los hilos`, () => pagina.pedidos.filter(r => r === '/api/hilos').length > antes);
    }
    const conectadas = (ts, cuando) => hasta(`${cuando}: un WebSocket de avisos por pestaña`, () => ts.every(t => t.ws.size === 1));

    const pagina = await abrir(`/?k=${llave}`);
    pagina.pagina = true;
    assert.equal(await pagina.p.evaluate(() => isSecureContext), false, 'por http y sin ser localhost, como la de un laptop');
    let ts = [pagina, ...await Promise.all([1, 2, 3, 4, 5, 6, 7].map(documento))];
    await conectadas(ts, 'al abrir');
    ts.push(await documento(8));   // la novena
    await avisar(ts, 'con nueve pestañas');
    // nada queda tomando una conexión HTTP, tampoco en el dashboard
    await hasta('que terminen todos los pedidos', () => ts.every(t => !t.enCurso.size)).catch(e => {
        throw new Error(`${e.message}: ${ts.flatMap(t => [...t.enCurso].map(r => r.url())).join(' ')}`);
    });
    assert.ok(ts.every(t => !t.pedidos.includes('/eventos')), 'ninguna pide /eventos por HTTP');

    // telar se reinicia: todas se reconectan juntas
    await apagar();
    await hasta('que se corten', () => ts.every(t => !t.ws.size));
    await levantar(puerto);
    await conectadas(ts, 'al reiniciar');
    await avisar(ts, 'al reiniciar');
    ts.push(await documento(9));

    // se cierra la primera, la página: las demás siguen
    await pagina.p.close();
    ts = ts.slice(1);
    await avisar(ts, 'al cerrar la primera');
    ts.push(await documento(10));

    // de control: el tope es del navegador, y es de verdad
    const aparte = await nav.newContext();
    const c = await aparte.newPage();
    await c.goto(`${base}/?k=${llave}`);
    const sale = await c.evaluate(async () => {
        const es = Array.from({ length: 6 }, () => new EventSource('/eventos'));
        await Promise.all(es.map(e => new Promise(r => { e.onopen = r; })));
        const r = await fetch('/pagina.json', { signal: AbortSignal.timeout(1500) }).then(() => 'salió', e => e.name);
        for (const e of es) e.close();
        return r;
    });
    assert.equal(sale, 'TimeoutError', 'con seis EventSource, ningún otro pedido sale');
} catch (e) {
    if (delServidor) console.error(delServidor);
    throw e;
} finally {
    await nav.close();
    await apagar();
}
console.log('eventos: ok');
process.exit(0);
