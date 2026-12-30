// Prueba de lo que se mira en cada mundo (src/componentes/mundo-mirado.ts, `alEntrar`, y lo que guarda este navegador,
// src/web/mundo-mirado.ts): al entrar a un mundo, qué mostrar según lo guardado en él, lo que se mira ahora y qué existe y
// se ve.
//
// 1. Con algo guardado que se puede mostrar: el hilo en su vista, el de otra máquina, el dashboard en su pestaña, un objeto.
// 2. Con algo guardado que ya no: el hilo se cerró o se archivó, su máquina no está, ya no es de ese mundo → la vista del
//    modo.
// 3. Sin nada guardado: lo de otro mundo → la vista del modo; lo sin clasificar, el dashboard o un objeto se quedan.
// 4. El último hilo mirado es de cada mundo: el guardado si sigue, el de antes solo si se ve en el mundo nuevo.
// 5. Lo que no se guarda (el visor, «compartir»), y el almacén: uno por mundo y ambos (""), lo que sobrevive a una carga y
//    lo de otra pestaña.
// 6. En Chromium, contra una página de juguete (pruebas/pagina_de_juguete.py) con dos mundos y un hilo en cada uno: un hilo
//    en trabajo → personal → otro hilo → de vuelta, se ve el primero, en su vista y sin pasar por la vista del modo → de
//    vuelta, el segundo; el dashboard en una pestaña que no es la vista del modo, recordada; un hilo guardado que se
//    cerró → el dashboard en la vista del modo; el cambio por horario mientras se escribe espera a que quede quieta.
//    Necesita Chromium de Playwright (npx playwright-core install chromium-headless-shell): sin él, se salta.
// Corre en Node: npm run prueba:mundo-mirado
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import pw from 'playwright-core';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(aqui, '..', 'src');
const dir = mkdtempSync(path.join(tmpdir(), 'mundo-mirado-'));
const entrada = path.join(dir, 'entrada.ts');
writeFileSync(entrada, `export * as mm from ${JSON.stringify(path.join(src, 'componentes', 'mundo-mirado.ts'))};\n`);
const salida = path.join(dir, 'mundo-mirado.cjs');
await build({ entryPoints: [entrada], bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning' });
const { mm } = require(salida);

// los hilos que hay, con el mundo puesto = personal: Huerto (personal, abierto), Faro (trabajo), Suelto (sin clasificar),
// Viejo (personal, cerrado o archivado), laptop:Lejos (personal, en otra máquina que está), torre:Ido (su máquina no está)
const hilos = {
    Huerto: { existe: true, seVe: true }, Faro: { existe: true, seVe: false }, Suelto: { existe: true, seVe: true },
    Viejo: { existe: false, seVe: true }, 'rem:laptop:Lejos': { existe: true, seVe: true },
};
const estado = que => hilos[que] ?? { existe: false, seVe: false };
const entrar = (guardado, actual = 'Faro', ultimoHilo = 'Faro') => mm.alEntrar({ guardado, actual, ultimoHilo, estado });

// 1. lo guardado que se puede mostrar, eso (le gana a lo que se mira y a la vista del modo)
assert.deepEqual(entrar({ que: 'Huerto', como: 'lectura', ultimoHilo: 'Huerto' }),
    { hacer: 'volver', que: 'Huerto', como: 'lectura', pestana: '', ultimoHilo: 'Huerto' });
assert.deepEqual(entrar({ que: 'rem:laptop:Lejos', como: 'conv' }),
    { hacer: 'volver', que: 'rem:laptop:Lejos', como: 'conv', pestana: '', ultimoHilo: 'rem:laptop:Lejos' }, 'uno de otra máquina, también');
assert.deepEqual(entrar({ que: 'dashboard', pestana: 'calendario', ultimoHilo: 'Huerto' }),
    { hacer: 'volver', que: 'dashboard', como: '', pestana: 'calendario', ultimoHilo: 'Huerto' }, 'el dashboard, en su pestaña');
assert.deepEqual(entrar({ que: 'obj:tarea:T7' }, 'Huerto', 'Huerto'),
    { hacer: 'volver', que: 'obj:tarea:T7', como: '', pestana: '', ultimoHilo: '' }, 'un objeto (no lleva el último hilo de otro mundo)');
assert.equal(entrar({ que: 'Huerto', como: 'term' }, 'Huerto', 'Huerto').hacer, 'volver', 'aunque sea lo mismo que se mira');

// 2. lo guardado que ya no se puede mostrar: el dashboard en la vista del modo
for (const [que, por] of [['Viejo', 'se cerró o se archivó'], ['rem:torre:Ido', 'su máquina no está'], ['Faro', 'ya no es de ese mundo'],
    ['Nadie', 'ya no existe']]) {
    assert.equal(entrar({ que, como: 'term' }, 'Huerto', 'Huerto').hacer, 'modo', `${que}: ${por}`);
}
assert.deepEqual(entrar({ que: 'Viejo', ultimoHilo: 'Huerto' }), { hacer: 'modo', ultimoHilo: 'Huerto' },
    'el último hilo guardado sigue, si se puede');

// 3. sin nada guardado: lo de otro mundo no se hereda; lo que también se ve aquí, se queda
assert.deepEqual(entrar(undefined, 'Faro', 'Faro'), { hacer: 'modo', ultimoHilo: '' }, 'un hilo de otro mundo');
assert.deepEqual(entrar(undefined, 'Suelto', 'Suelto'), { hacer: 'quedarse', ultimoHilo: 'Suelto' }, 'uno sin clasificar');
assert.deepEqual(entrar(undefined, 'Viejo', 'Viejo'), { hacer: 'quedarse', ultimoHilo: 'Viejo' },
    'uno de este mundo que ya se cerró: se sigue leyendo (y es el último mirado, como al mostrarlo)');
assert.deepEqual(entrar(undefined, 'dashboard', 'Faro'), { hacer: 'quedarse', ultimoHilo: '' }, 'el dashboard, sin el último hilo del otro');
assert.deepEqual(entrar(undefined, 'dashboard', 'Suelto'), { hacer: 'quedarse', ultimoHilo: 'Suelto' });
assert.deepEqual(entrar(undefined, 'obj:tarea:T7', ''), { hacer: 'quedarse', ultimoHilo: '' }, 'un objeto se ve en todos');
// con ambos, todo se ve
assert.equal(mm.alEntrar({ actual: 'Faro', ultimoHilo: 'Faro', estado: () => ({ existe: true, seVe: true }) }).hacer, 'quedarse');
// un guardado vacío (de una versión anterior) es como no tener nada
assert.equal(entrar({ que: '' }, 'Faro').hacer, 'modo');

// 4. el último hilo es de cada mundo
assert.equal(entrar({ que: 'dashboard', ultimoHilo: 'Faro' }).ultimoHilo, '', 'el guardado, si ya no se ve, ninguno');
assert.equal(entrar({ que: 'dashboard', ultimoHilo: 'rem:laptop:Lejos' }).ultimoHilo, 'rem:laptop:Lejos');
assert.equal(entrar({ que: 'dashboard' }, 'dashboard', 'Huerto').ultimoHilo, '', 'con algo guardado, el de antes no se hereda');

// 5. lo que no se guarda, y qué es un hilo
for (const q of ['arch:README.md', 'doc:Faro', 'compartir', '']) assert.ok(!mm.guardable(q), q);
for (const q of ['dashboard', 'Faro', 'rem:laptop:Faro', 'obj:tarea:T7']) assert.ok(mm.guardable(q), q);
assert.ok(mm.esHilo('Faro') && mm.esHilo('rem:laptop:Faro'));
assert.ok(!mm.esHilo('dashboard') && !mm.esHilo('obj:tarea:T7') && !mm.esHilo('arch:x.md'));
assert.equal(entrar({ que: 'arch:README.md' }, 'Suelto', 'Suelto').hacer, 'modo', 'el visor guardado (de otra versión) no se abre');

// el almacén de este navegador (src/web/mundo-mirado.ts): uno por mundo, ambos con lo suyo, sobrevive a otra carga y
// relee lo que escribió otra pestaña
const almacen = new Map();
const oyentes = [];
globalThis.localStorage = { getItem: k => (almacen.has(k) ? almacen.get(k) : null), setItem: (k, v) => almacen.set(k, String(v)),
    removeItem: k => almacen.delete(k) };
globalThis.window = { addEventListener: (t, f) => { if (t === 'storage') oyentes.push(f); } };
const web = path.join(dir, 'web.cjs');
await build({ entryPoints: [path.join(src, 'web', 'mundo-mirado.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: web, logLevel: 'warning' });
// (otra carga: el módulo de nuevo, sin el de antes; la caché lo guarda por su ruta real, /private/var en macOS)
const cargar = () => { for (const k of Object.keys(require.cache)) if (k.endsWith(path.join(path.basename(dir), 'web.cjs'))) delete require.cache[k]; return require(web); };
let m = cargar();
assert.equal(m.de('trabajo'), undefined);
m.anotar('trabajo', { que: 'Faro', como: 'term', ultimoHilo: 'Faro' });
m.anotar('', { que: 'dashboard', pestana: 'tareas', ultimoHilo: '' });
m.anotar('trabajo', { que: 'arch:README.md' });
assert.deepEqual(m.de('trabajo'), { que: 'Faro', como: 'term', pestana: '', ultimoHilo: 'Faro' }, 'el visor no pisa lo de antes');
assert.deepEqual(m.de(''), { que: 'dashboard', como: '', pestana: 'tareas', ultimoHilo: '' }, 'ambos, con lo suyo');
m = cargar();
assert.equal(m.de('trabajo').que, 'Faro', 'sobrevive a otra carga');
const json = JSON.parse(almacen.get('telar.mundo.mirado'));
json.personal = { que: 'Huerto', como: 'conv' };
almacen.set('telar.mundo.mirado', JSON.stringify(json));
for (const f of oyentes) f({ key: 'telar.mundo.mirado' });
assert.equal(m.de('personal').que, 'Huerto', 'lo de otra pestaña');
almacen.set('telar.mundo.mirado', '{roto');
assert.equal(cargar().de('trabajo'), undefined, 'uno roto es como ninguno');


// ── 6. en la página de verdad (Chromium), con una de juguete (pruebas/pagina_de_juguete.py): dos mundos, trabajo de 9 a 19
// con el modo oficio (su vista, tareas) y personal fuera de horario con el modo casa (su vista, calendario); y dos hilos de
// juguete, Faro (trabajo) y Huerto (personal), que la lista de hilos trae aunque no haya tmux (la prueba los agrega a lo que
// contesta `/hilos`). Nada se teclea en el dashboard: solo JS ──
if (!existsSync(pw.chromium.executablePath())) {
    console.log('mundo-mirado: bien la cuenta; chromium no está instalado (npx playwright-core install chromium-headless-shell): la página se salta');
    process.exit(0);
}
const servidor = spawn('python3', [path.join(aqui, 'pagina_de_juguete.py')], { env: { ...process.env }, stdio: ['ignore', 'pipe', 'pipe'] });
let delServidor = '';
servidor.stderr.on('data', d => { delServidor = (delServidor + d).slice(-4000); });
process.on('exit', () => { if (servidor.exitCode === null) servidor.kill('SIGTERM'); });
const { raiz, puerto, llave } = await new Promise((ok, mal) => {
    createInterface({ input: servidor.stdout }).once('line', l => { try { ok(JSON.parse(l)); } catch (e) { mal(e); } });
    servidor.once('exit', c => mal(new Error(`la página de juguete terminó (${c}): ${delServidor}`)));
});
for (const c of ['trabajo', 'casa']) mkdirSync(path.join(raiz, c), { recursive: true });
appendFileSync(path.join(path.dirname(raiz), 'config.toml'), `
[mundos]
fuera = "personal"

[mundos.trabajo]
rutas = ["trabajo/"]
horario = "9:00-19:00"
modos = ["oficio", "foco"]

[mundos.personal]
rutas = ["casa/"]
modos = ["casa", "foco"]

[modos.oficio]
nombre = "oficio"
filas = "tareas, calendario"

[modos.casa]
nombre = "casa"
filas = "calendario, tareas"
`);
const base = `http://127.0.0.1:${puerto}`;
for (let i = 0; ; i++) {
    try { if ((await fetch(`${base}/estatico/marco.css`)).status) break; } catch { /* todavía no */ }
    if (i > 100) throw new Error(`la página de juguete no contesta: ${delServidor}`);
    await new Promise(r => setTimeout(r, 100));
}

const nav = await pw.chromium.launch({ timeout: 30000 });
try {
    const ctx = await nav.newContext({ viewport: { width: 1400, height: 900 } });
    const pag = await ctx.newPage();
    const errores = [];
    pag.on('pageerror', e => errores.push(String(e)));
    // los hilos de juguete: abiertos, uno en cada mundo; con `cerrado`, Faro se cerró del todo (no está en la lista). (Uno
    // archivado lo ve la cuenta, arriba: y lo que hace su terminal de fondo, pruebas/terminal-fondo.mjs)
    let cerrado = false;
    const hilo = (nombre, mundo) => ({ id: `@${nombre}`, nombre, vivo: true, activo: false, archivado: false, vinculado: true, ruta: path.join(raiz, mundo === 'trabajo' ? 'trabajo' : 'casa'),
        relativa: mundo === 'trabajo' ? 'trabajo' : 'casa', arquetipo: '', prioridad: null, atencion: '', visto: null, tiempo: 0,
        sesiones: [], mundo });
    await pag.route(/\/hilos\?/, async route => {
        const r = await route.fetch();
        const d = await r.json();
        d.viva = true;
        d.hilos = [...(d.hilos ?? []).filter(h => !['Faro', 'Huerto'].includes(h.nombre)), ...cerrado ? [] : [hilo('Faro', 'trabajo')],
            hilo('Huerto', 'personal')];
        await route.fulfill({ response: r, json: d });
    });
    // un miércoles a las 10:00: rige trabajo, por su horario
    await pag.clock.install({ time: new Date(2026, 11, 30, 10, 0) });
    const leidos = pag.waitForResponse(/\/hilos\?/);
    await pag.goto(`${base}/?k=${llave}`);
    const visto = () => pag.evaluate(() => [...document.querySelectorAll('#vistas > [data-p]')].find(x => !x.hidden)?.dataset.p ?? '');
    const pantalla = () => pag.evaluate(() => window.telar?.revisarBarra?.()?.titulo ?? '');
    const puesto = () => pag.evaluate(() => document.getElementById('mundo-sel')?.textContent?.trim() ?? '');
    /** esperar a que se vea `que` (y, en el dashboard, la pestaña `titulo`) */
    async function esperarVer(que, titulo, por) {
        const hasta = Date.now() + 8000;
        for (;;) {
            const [v, t] = [await visto(), await pantalla()];
            if (v === que && (!titulo || t === titulo)) return;
            if (Date.now() > hasta) throw new Error(`${por}: se ve «${v}»${t ? ` (${t})` : ''}, no «${que}»${titulo ? ` (${titulo})` : ''}. ${errores.join(' · ')}`);
            await new Promise(r => setTimeout(r, 100));
        }
    }
    const js = f => pag.evaluate(f);
    /** la próxima lectura de los hilos que ya dice lo de ahora (Faro cerrado o abierto) */
    const leidaConFaro = () => pag.waitForResponse(async r => {
        if (!/\/hilos\?/.test(r.url())) return false;
        try { return !(await r.json()).hilos.some(h => h.nombre === 'Faro') === cerrado; } catch { return false; }
    });
    // hasta que lleguen los mundos, los modos y los hilos de juguete
    await pag.waitForFunction(() => document.getElementById('mundo-sel')?.textContent?.includes('trabajo'), null, { timeout: 15000 });
    await leidos;
    await new Promise(r => setTimeout(r, 500));
    await esperarVer('dashboard', 'tareas', 'al abrir, la vista de oficio');
    const vistaCasa = 'calendario';

    // Faro en su lectura → personal (sin nada guardado: Faro no es de ahí) → el dashboard en la vista de casa, sin pasar por Faro
    await js(() => { window.telar.mostrar('Faro'); window.telar.vista('lectura'); });
    await esperarVer('lectura:Faro', '', 'Faro en su lectura');
    await js(() => window.telar.ponerMundo('personal'));
    await esperarVer('dashboard', vistaCasa, 'la primera vez en personal: Faro es de trabajo');
    // Huerto en su conversación → trabajo: Faro, en su lectura → personal: Huerto, en su conversación
    await js(() => { window.telar.mostrar('Huerto'); window.telar.vista('conv'); });
    await esperarVer('conv:Huerto', '', 'Huerto');
    // lo que muestra la página al cambiar de mundo, en orden (la vista y su pestaña): nunca la vista del modo de por medio,
    // ni antes ni después del hilo (el salto doble)
    await js(() => {
        const vistas = document.getElementById('vistas');
        const ahora = () => {
            const v = [...vistas.querySelectorAll(':scope > [data-p]')].find(x => !x.hidden)?.dataset.p ?? '';
            return v === 'dashboard' ? `${v}|${window.telar.revisarBarra()?.titulo ?? ''}` : v;
        };
        window.__empezar = () => { window.__vistos = [ahora()]; };
        new MutationObserver(() => { const v = ahora(); if (window.__vistos && window.__vistos.at(-1) !== v) window.__vistos.push(v); })
            .observe(vistas, { subtree: true, attributes: true, childList: true, characterData: true });
    });
    const vistos = async () => { await new Promise(r => setTimeout(r, 1500)); return js(() => window.__vistos); };
    await js(() => window.__empezar());
    await js(() => window.telar.ponerMundo('trabajo'));
    await esperarVer('lectura:Faro', '', 'de vuelta en trabajo');
    assert.deepEqual(await vistos(), ['conv:Huerto', 'lectura:Faro'], 'directo a Faro, sin el dashboard de oficio');
    await js(() => window.telar.ponerMundo('personal'));
    await esperarVer('conv:Huerto', '', 'de vuelta en personal');
    // desde el dashboard de trabajo: a Huerto, sin pasar por la vista de casa (calendario), ni antes ni después
    await js(() => window.telar.ponerMundo('trabajo'));
    await esperarVer('lectura:Faro', '', 'trabajo');
    await js(() => window.telar.mostrar('obj:pestana:tareas'));
    await esperarVer('dashboard', 'tareas', 'trabajo, en el dashboard');
    await js(() => window.__empezar());
    await js(() => window.telar.ponerMundo('personal'));
    await esperarVer('conv:Huerto', '', 'personal desde el dashboard');
    assert.deepEqual(await vistos(), ['dashboard|tareas', 'conv:Huerto'], 'directo a Huerto, sin la vista de casa');
    await js(() => window.telar.ponerMundo('trabajo'));
    await esperarVer('dashboard', 'tareas', 'trabajo: su dashboard');
    await js(() => { window.telar.mostrar('Faro'); window.telar.vista('lectura'); });
    await esperarVer('lectura:Faro', '', 'Faro otra vez');
    await js(() => window.telar.ponerMundo('personal'));
    await esperarVer('conv:Huerto', '', 'personal');

    // el dashboard en otra pestaña que la vista de casa (tareas): se recuerda
    await js(() => window.telar.mostrar('obj:pestana:tareas'));
    await esperarVer('dashboard', 'tareas', 'personal, en tareas');
    await js(() => window.telar.ponerMundo('trabajo'));
    await esperarVer('lectura:Faro', '', 'trabajo otra vez');
    await js(() => window.telar.ponerMundo('personal'));
    await esperarVer('dashboard', 'tareas', 'personal: tareas, no la vista de casa');

    // Faro se cierra mientras se está en personal: al volver a trabajo, el dashboard en la vista de oficio
    cerrado = true;
    const releidos = leidaConFaro();
    await pag.clock.fastForward('01:05');   // la lista de hilos se relee cada minuto
    await releidos;
    await new Promise(r => setTimeout(r, 500));
    await js(() => window.telar.ponerMundo('trabajo'));
    await esperarVer('dashboard', 'tareas', 'Faro cerrado: el dashboard en la vista de oficio');

    // el cambio por horario espera a quien escribe: Faro abierto de nuevo, mirándolo en trabajo, con el foco en un campo
    cerrado = false;
    const abiertos = leidaConFaro();
    await pag.clock.fastForward('01:05');
    await abiertos;
    await new Promise(r => setTimeout(r, 500));
    await js(() => { window.telar.mostrar('Faro'); window.telar.vista('lectura'); });
    await esperarVer('lectura:Faro', '', 'Faro abierto de nuevo');
    await js(() => {
        const t = Object.assign(document.createElement('textarea'), { id: 'escribiendo' });
        document.body.appendChild(t);
        t.focus();
        t.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    });
    // a las 19:00 rige personal: el mundo cambia, lo que se mira no
    await pag.clock.fastForward('09:00:00');
    await pag.waitForFunction(() => document.getElementById('mundo-sel')?.textContent?.includes('personal'), null, { timeout: 8000 });
    await new Promise(r => setTimeout(r, 2500));
    assert.equal(await visto(), 'lectura:Faro', 'mientras escribe, no se le quita la pantalla');
    // deja el campo: pasa a lo de personal (tareas)
    await js(() => document.getElementById('escribiendo').blur());
    await pag.clock.fastForward('00:02');
    await esperarVer('dashboard', 'tareas', 'quieta: lo de personal');
    assert.ok(/personal/.test(await puesto()));
    assert.deepEqual(errores, [], 'sin errores en la página');
} finally {
    await nav.close();
    servidor.kill('SIGTERM');
}

console.log('mundo-mirado: bien');
process.exit(0);
