// Prueba de las terminales de fondo (src/web/terminal.ts): la página deja montadas las de los últimos hilos mirados, y solo
// la que se mira puede llevarla a otra parte. En Chromium, contra una página de juguete (pruebas/pagina_de_juguete.py), con
// hilos de juguete y el WebSocket de sus terminales (`/pty`) de mentira:
//
// 1. Se mira Faro y Huerto, de fondo, se archiva: la página sigue en Faro y la terminal de Huerto no vuelve a conectarse.
//    Al mostrar Huerto, su conversación; retomado, su terminal se conecta de nuevo.
// 2. Desde el dashboard: uno de fondo que desaparece de la lista no mueve nada, y tampoco uno que se fue a otra máquina; al
//    mostrar este, allá.
// 3. Se pasa a otro mientras se averigua dónde está el que se miraba: la página se queda en el otro.
// 4. Lo de siempre: se mira Faro y se archiva → su conversación; retomado, su terminal se conecta de nuevo.
// 5. En el teléfono, la que quedó detrás de la lista tampoco mueve nada; al volver a ella, su conversación.
// Necesita Chromium de Playwright (npx playwright-core install chromium-headless-shell): sin él, se salta.
// Corre en Node: npm run prueba:terminal-fondo
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import pw from 'playwright-core';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

if (!existsSync(pw.chromium.executablePath())) {
    console.log('terminal-fondo: chromium no está instalado (npx playwright-core install chromium-headless-shell): se salta');
    process.exit(0);
}
const aqui = path.dirname(fileURLToPath(import.meta.url));
const servidor = spawn('python3', [path.join(aqui, 'pagina_de_juguete.py')], { env: { ...process.env }, stdio: ['ignore', 'pipe', 'pipe'] });
let delServidor = '';
servidor.stderr.on('data', d => { delServidor = (delServidor + d).slice(-4000); });
process.on('exit', () => { if (servidor.exitCode === null) servidor.kill('SIGTERM'); });
const { raiz, puerto, llave } = await new Promise((ok, mal) => {
    createInterface({ input: servidor.stdout }).once('line', l => { try { ok(JSON.parse(l)); } catch (e) { mal(e); } });
    servidor.once('exit', c => mal(new Error(`la página de juguete terminó (${c}): ${delServidor}`)));
});
const base = `http://127.0.0.1:${puerto}`;
for (let i = 0; ; i++) {
    try { if ((await fetch(`${base}/estatico/marco.css`)).status) break; } catch { /* todavía no */ }
    if (i > 100) throw new Error(`la página de juguete no contesta: ${delServidor}`);
    await new Promise(r => setTimeout(r, 100));
}
const pausa = ms => new Promise(r => setTimeout(r, ms));

const nav = await pw.chromium.launch({ timeout: 30000 });
try {
    /** Una página con sus hilos: `estado[nombre]` es abierto, archivado, ido (no está en la lista) o en otra máquina. */
    async function abrir(viewport) {
        const ctx = await nav.newContext({ viewport });
        const pag = await ctx.newPage();
        const errores = [];
        pag.on('pageerror', e => errores.push(String(e)));
        const estado = { Faro: 'abierto', Huerto: 'abierto', Molino: 'abierto', Norte: 'abierto' };
        const enchufes = [];   // cada conexión de terminal: { hilo, maquina, ws }
        let demora = 0;        // lo que tarda el registro en contestar
        await pag.route(/\/hilos\?/, async route => {
            const r = await route.fetch();
            const d = await r.json();
            d.viva = true;
            d.hilos = Object.entries(estado).filter(([, e]) => e === 'abierto' || e === 'archivado').map(([nombre, e]) => ({ id: `@${nombre}`, nombre,
                vivo: e === 'abierto', activo: false, archivado: e === 'archivado', vinculado: true, ruta: raiz, relativa: '', arquetipo: '',
                prioridad: null, atencion: '', visto: null, tiempo: 0, sesiones: [] }));
            await route.fulfill({ response: r, json: d });
        });
        await pag.route(/\/hilo\/registro/, async route => {
            const hilo = new URL(route.request().url()).searchParams.get('hilo');
            await pausa(demora);
            await route.fulfill({ json: estado[hilo] === 'otra' ? { dueno: 'otra', maquina: 'otra', vivo: true } : {} });
        });
        await pag.route(/\/hilo\/retomar/, async route => {
            estado[route.request().postDataJSON().hilo] = 'abierto';
            await route.fulfill({ json: { codigo: 0, salida: '', error: '' } });
        });
        await pag.routeWebSocket(/\/pty\?/, ws => {
            const q = new URL(ws.url()).searchParams, hilo = q.get('hilo'), maquina = q.get('maquina') ?? '';
            enchufes.push({ hilo, maquina, ws });
            ws.onMessage(() => undefined);
            if (!maquina && estado[hilo] !== 'abierto') void ws.close({ code: 4001, reason: `telar: «${hilo}» no tiene ventana` });
            else ws.send(`terminal de ${hilo}\r\n`);
        });
        const leidos = pag.waitForResponse(/\/hilos\?/);
        await pag.goto(`${base}/?k=${llave}`);
        await leidos;
        await pag.waitForFunction(() => window.telar?.mostrar && window.telar?.vista);
        await pausa(500);
        const visto = () => pag.evaluate(() => [...document.querySelectorAll('#vistas > [data-p]')].find(x => !x.hidden)?.dataset.p ?? '');
        const cuantos = hilo => enchufes.filter(x => x.hilo === hilo && !x.maquina).length;
        const hasta = async (f, por) => {
            for (const fin = Date.now() + 8000; ;) {
                if (await f()) return;
                if (Date.now() > fin) throw new Error(`${por}: se ve «${await visto()}». ${errores.join(' · ')}`);
                await pausa(50);
            }
        };
        return { pag, estado, errores, cuantos, visto, hasta,
            demorar: ms => { demora = ms; },
            mostrar: que => pag.evaluate(q => window.telar.mostrar(q), que),
            ver: (que, por) => hasta(async () => await visto() === que, `${por} (se esperaba «${que}»)`),
            /** mostrar su terminal y esperar a que se conecte */
            async mirar(hilo) {
                const antes = cuantos(hilo);
                await pag.evaluate(h => { window.telar.mostrar(h); window.telar.vista('term'); }, hilo);
                await hasta(async () => await visto() === `term:${hilo}` && cuantos(hilo) > antes, `la terminal de ${hilo}`);
                await pausa(200);
            },
            /** el «retomar» de la conversación que se ve */
            retomar: () => pag.locator('#vistas > [data-p]:not([hidden]) .dormido a').click({ timeout: 8000 }),
            /** su hilo deja de estar abierto, y telar cierra su terminal */
            cerrar(hilo, como) {
                estado[hilo] = como;
                void enchufes.filter(x => x.hilo === hilo && !x.maquina).at(-1).ws.close({ code: 4001, reason: `telar: «${hilo}» no tiene ventana` });
            } };
    }

    const p = await abrir({ width: 1400, height: 900 });

    // 1. de fondo, se archiva
    await p.mirar('Huerto');
    await p.mirar('Faro');
    let antes = p.cuantos('Huerto');
    p.cerrar('Huerto', 'archivado');
    await pausa(3500);
    assert.equal(await p.visto(), 'term:Faro', 'Huerto se archivó de fondo: se sigue mirando Faro');
    assert.equal(p.cuantos('Huerto'), antes, 'y su terminal no sigue reconectando');
    await p.mostrar('Huerto');
    await p.ver('conv:Huerto', 'al mostrarlo, su conversación');
    await p.retomar();
    await p.ver('term:Huerto', 'retomado, su terminal');
    await p.hasta(() => p.cuantos('Huerto') > antes, 'retomado, se conecta de nuevo');

    // 2. desde el dashboard: uno que ya no está en la lista, y uno que se fue a otra máquina
    await p.mirar('Molino');
    await p.mirar('Norte');
    await p.mostrar('dashboard');
    antes = p.cuantos('Molino') + p.cuantos('Norte');
    p.cerrar('Molino', 'ido');
    p.cerrar('Norte', 'otra');
    await pausa(3500);
    assert.equal(await p.visto(), 'dashboard', 'de fondo, ninguno mueve la página');
    assert.equal(p.cuantos('Molino') + p.cuantos('Norte'), antes, 'ni sigue reconectando');
    await p.mostrar('Norte');
    await p.ver('term:rem:otra:Norte', 'al mostrarlo, allá');

    // 3. se pasa a otro mientras se averigua
    await p.mostrar('Huerto');
    await p.ver('term:Huerto', 'Huerto otra vez');
    p.demorar(1000);
    p.cerrar('Huerto', 'archivado');
    await pausa(300);
    await p.mostrar('Faro');
    await pausa(2500);
    p.demorar(0);
    assert.equal(await p.visto(), 'term:Faro', 'se pasó a Faro antes de saberlo: ahí se queda');

    // 4. el que se mira
    antes = p.cuantos('Faro');
    p.cerrar('Faro', 'archivado');
    await p.ver('conv:Faro', 'archivado mientras se mira: su conversación');
    await p.retomar();
    await p.ver('term:Faro', 'retomado, su terminal');
    await p.hasta(() => p.cuantos('Faro') > antes, 'retomado, se conecta de nuevo');
    assert.deepEqual(p.errores, [], 'sin errores en la página');

    // 5. en el teléfono, detrás de la lista
    const t = await abrir({ width: 390, height: 800 });
    await t.mirar('Faro');
    const lado = () => t.pag.evaluate(() => ['lista', 'detalle', 'mundos'].find(l => document.body.classList.contains(`en-${l}`)));
    assert.equal(await lado(), 'detalle');
    await t.pag.goBack();
    await t.hasta(async () => await lado() === 'lista', 'de vuelta en la lista');
    t.cerrar('Faro', 'archivado');
    await pausa(2500);
    assert.equal(await lado(), 'lista', 'la lista no se va sola');
    await t.mostrar('Faro');
    await t.ver('conv:Faro', 'al volver a él, su conversación');
    assert.deepEqual(t.errores, [], 'sin errores en la página');
} finally {
    await nav.close();
    servidor.kill('SIGTERM');
}
console.log('terminal-fondo: bien');
process.exit(0);
