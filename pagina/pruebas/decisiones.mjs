// Prueba de la pestaña «decisiones» (src/componentes/decisiones.ts y src/vistas/dashboard/decisiones.ts): todas las que esperan,
// una línea cada una y en el mismo orden que Táctica; las cerradas, plegadas, con cómo terminó cada una; la franja de un
// módulo; cuándo lee cada cosa (con un fetch y un tablero de mentira: nada sale); y dos pestañas con el mismo título
// (orden-pestanas.ts, `sinRepetir`). Con el día inventado del catálogo (componentes/muestras-tactica.ts).
// Corre en Node: npm run prueba:decisiones
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const dir = mkdtempSync(path.join(tmpdir(), 'decisiones-'));
const entrada = path.join(dir, 'entrada.ts');
const de = (...x) => JSON.stringify(path.join(src, ...x));
writeFileSync(entrada, [
    `export * from ${de('componentes', 'decisiones.ts')};`,
    `export { DESPUES } from ${de('componentes', 'tactica.ts')};`,
    `export { armarDecisiones, cierreDe, clicDePestana, PantallaDecisiones } from ${de('vistas', 'dashboard', 'decisiones.ts')};`,
    `export { PantallaTactica, repartir, armar } from ${de('vistas', 'dashboard', 'tactica.ts')};`,
    `export { sinRepetir, delModo } from ${de('vistas', 'dashboard', 'orden-pestanas.ts')};`,
    `export { ESTADOS, CERRADAS as MUESTRA_CERRADAS, FRANJAS } from ${de('componentes', 'muestras-tactica.ts')};`,
].join('\n'));
const salida = path.join(dir, 'decisiones.cjs');
await build({ entryPoints: [entrada], bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning' });
globalThis.window ??= { addEventListener() {}, setTimeout, clearTimeout, setInterval: () => 0 };
globalThis.document ??= { addEventListener() {}, visibilityState: 'visible', hidden: false, querySelector: () => null };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const D = require(salida);
const cuenta = (h, clase) => h.split(new RegExp(`class="item(?: [\\w-]+)*? ${clase}[ "]`)).length - 1;

const datos = D.ESTADOS.find(x => x.clave === 'reunion').datos;
const vista = (mas = {}) => D.armarDecisiones({ reparto: D.repartir(datos), ahora: datos.ahora, cerradas: datos.cerradas, franjas: datos.franjas, ...mas });

// 1. las abiertas: todas, sin tope, en el mismo orden que las tres de Táctica; su cabecera las cuenta y las recorre
{
    const v = vista(), h = D.decisiones(v);
    const enTactica = D.armar(datos).tactica.decidir;
    assert.deepEqual(v.abiertas.map(x => x.id), enTactica.map(x => x.id), 'las mismas y en el mismo orden');
    assert.equal(cuenta(h, 'tac-decision'), v.abiertas.length);
    assert.match(h, new RegExp(`data-accion="tactica-via" data-valor="decidir"[^>]*><span class="tac-nombre">abiertas</span><span class="tac-cuantas">· ${v.abiertas.length}</span>`));
    assert.match(h, /tac-marca"[^>]*>sin tarea<.*tac-marca"[^>]*>sin contexto</s, 'una de antes, con sus marcas');
    assert.match(h, /le escribiste al hilo hace 5 min/);
    assert.match(h, /class="tac-de"[^>]*>boletin</, 'quién la plantea');
    assert.ok(!h.includes('tactica-responder'), 'desde una línea no se contesta');
    assert.match(D.barraDecisiones(v).ayuda, new RegExp(`^${v.abiertas.length} por decidir`));
    // lo dejado para después, plegado, como en Táctica
    assert.match(h, new RegExp(`data-accion="tactica-cuenta" data-valor="${D.DESPUES}"`));
    const nada = D.decisiones(D.armarDecisiones({ reparto: { decidir: [], despues: [] }, ahora: datos.ahora }));
    assert.match(nada, /nada por decidir/);
    assert.ok(!nada.includes('cerradas') && !nada.includes('dec-franja') && !nada.includes('tactica-via'), 'sin leer lo demás, no inventa nada');
}

// 2. las cerradas: plegadas, con cuántas; desplegadas, cómo terminó cada una, con las palabras de telar
{
    const h = D.decisiones(vista());
    assert.match(h, /data-accion="tactica-cuenta" data-valor="cerradas"[^>]*>.*5 cerradas en los últimos 7 días/s);
    assert.equal(cuenta(h, 'dec-cerrada'), 0, 'plegadas');
    const abiertas = D.decisiones(vista({ abiertas: [D.CERRADAS] }));
    assert.equal(cuenta(abiertas, 'dec-cerrada'), 5);
    assert.deepEqual(D.MUESTRA_CERRADAS.cerradas.map(x => D.diceCierre(D.cierreDe(x, datos.ahora))), ['la contestaste', 'contestada en la conversación, la anotó hilo:Feria',
        'la retiraste', 'la retiró agente:compras', 'venció']);
    assert.equal(D.diceCierre({ como: 'contestada', por: '', deElla: false }), 'la contestó alguien');
    assert.match(abiertas, /item-sufijo tono-tenue">· 10%<.*la anotó hilo:Feria<.*ayer 17:45</s, 'lo que se eligió, cómo y cuándo');
    assert.match(D.decisiones(vista({ cerradas: { error: 'sin red' } })), /title="sin red"[^>]*>.*no pude leer las cerradas/s);
    assert.ok(!D.decisiones(vista({ cerradas: { dias: 7, cerradas: [], fallas: [] } })).includes('cerradas en los'), 'ninguna: no se dice');
    assert.match(D.decisiones(vista({ cerradas: { dias: 3, cerradas: D.MUESTRA_CERRADAS.cerradas.slice(0, 1), fallas: [] } })), /1 cerrada en los últimos 3 días/);
}

// 3. la franja de un módulo: una línea, «N por mirar», que lleva a su pestaña; la que no se pudo leer lo dice
{
    const h = D.decisiones(vista());
    assert.match(h, /class="item dec-franja" data-accion="bloque" data-valor="reglas".*3 por mirar<\/span> <span class="item-sufijo tono-tenue">· reglas por revisar</s);
    assert.ok(h.indexOf('dec-franja') < h.indexOf('>abiertas<'), 'arriba');
    assert.deepEqual([D.clicDePestana('bloque:x'), D.clicDePestana('tareas'), D.clicDePestana('proyectos'), D.clicDePestana('')],
        [{ accion: 'bloque', valor: 'x' }, { accion: 'revisar' }, { accion: 'proyectos' }, undefined]);
    const sin = D.decisiones(vista({ franjas: { franjas: [{ clave: 'a', nombre: 'a', modulo: '', cuantas: 1, texto: '', pestana: '' }], fallas: { b: 'salió con 1' } } }));
    assert.match(sin, /class="item dec-franja" title=/, 'sin pestaña, no lleva a ninguna parte');
    assert.match(sin, /title="salió con 1"[^>]*>.*no pude leer lo de b/s);
}

// 4. la pantalla: lee al abrirse lo que espera, las cerradas y las franjas; cuando una deja de esperar, relee las cerradas (y no
// las franjas, que corren un comando); un ensayo no lee nada
{
    const pedidos = [];
    let esperas = datos.esperas.filter(e => e.clase === 'decide');
    const respuesta = url => (url.includes('/decisiones/cerradas') ? D.MUESTRA_CERRADAS : url.includes('/decisiones/franjas') ? D.FRANJAS
        : url.includes('/esperas') ? { esperas, contestadas: [], fallas: {} } : {});
    globalThis.fetch = async url => { pedidos.push(String(url).replace(/^.*\/api/, '')); return { ok: true, status: 200, headers: { get: () => '' }, json: async () => respuesta(String(url)) }; };
    let pantalla = 'tactica', html = '', acciones = {};
    const t = { get pantalla() { return pantalla; }, ir: p => { pantalla = p; }, montar() {}, alFrente() {}, panel: { visible: true }, teclas: new Map(), dia: () => undefined,
        actualizar: async () => {}, planes: { planDe: () => undefined }, pintar: (h, barra) => { html = h.join(''); t.barra = barra; }, accion: async (a, v) => acciones[a]?.(v) };
    const tac = new D.PantallaTactica(t, () => []), dec = new D.PantallaDecisiones(t, tac);
    acciones = { ...tac.acciones, ...dec.acciones };
    const nombres = [...Object.keys(tac.acciones), ...Object.keys(dec.acciones)];
    assert.equal(new Set(nombres).size, nombres.length, 'cada acción es de una sola pantalla');
    await dec.acciones.decisiones('');
    await new Promise(r => setTimeout(r, 20));
    assert.equal(pantalla, 'decisiones');
    assert.equal(cuenta(html, 'tac-decision'), esperas.length, 'sin el día leído, ya se ven');
    assert.ok(html.includes('5 cerradas') && html.includes('3 por mirar'));
    const leidas = x => pedidos.filter(p => p.startsWith(x)).length;
    assert.deepEqual([leidas('/decisiones/cerradas'), leidas('/decisiones/franjas')], [1, 1]);
    dec.pintar();
    await new Promise(r => setTimeout(r, 20));
    assert.deepEqual([leidas('/decisiones/cerradas'), leidas('/decisiones/franjas')], [1, 1], 'repintar no relee');
    // desplegar algo repinta esta pantalla, no Táctica
    tac.acciones['tactica-cuenta'](D.CERRADAS);
    assert.equal(cuenta(html, 'dec-cerrada'), 5);
    esperas = esperas.slice(1);
    await tac.leer();
    tac.alCambiar();
    await new Promise(r => setTimeout(r, 20));
    assert.deepEqual([leidas('/decisiones/cerradas'), leidas('/decisiones/franjas')], [2, 1], 'una se cerró: se leen las cerradas');
    // el ensayo de Táctica sigue aquí («+N más en decisiones»), sin leer nada; ↻ vuelve a lo de verdad
    const antes = pedidos.length;
    tac.ensayo(datos);
    await tac.acciones['tactica-todo']('decidir');
    assert.equal(pantalla, 'decisiones');
    assert.ok(html.includes('tac-ensayo') && cuenta(html, 'tac-decision') > esperas.length);
    assert.equal(pedidos.length, antes);
    assert.ok(!html.includes('data-accion="tactica-fecha"') || !html.includes('data-accion="hecha"'));
}

// 5. dos pestañas con el mismo título: la de un módulo dice además su clave; la de fábrica, no
{
    const p = (clave, nombre) => [clave, 'x', '', nombre];
    assert.deepEqual(D.sinRepetir([p('decisiones', 'decisiones'), p('bloque:registro', 'decisiones'), p('bloque:decisiones', 'Decisiones'), p('bloque:correo', 'correo'), p('pestana:tareas', 'tareas'), p('revisar', 'tareas')])
        .map(x => x[3]), ['decisiones', 'decisiones · registro', 'Decisiones · módulo', 'correo', 'tareas · módulo', 'tareas']);
}

// 6. contestar una abre la siguiente, en el orden de la pestaña, desde ella, desde Táctica o desde otra pantalla; la propuesta de
// una tarea no entra en la cola. Con un DOM de mentira y un servidor que contesta
{
    const { Window } = await import('happy-dom');
    const w = new Window({ url: 'http://localhost/' });
    for (const k of ['document', 'localStorage', 'sessionStorage', 'Event', 'KeyboardEvent', 'HTMLElement', 'HTMLDialogElement', 'HTMLDetailsElement', 'HTMLTextAreaElement', 'HTMLInputElement', 'Element', 'Node'])
        globalThis[k] = w[k];
    globalThis.window = w;
    globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    globalThis.CSS ??= { escape: t => String(t).replace(/["\\]/g, '\\$&') };
    const dormir = (ms = 30) => new Promise(r => setTimeout(r, ms));
    const suyas = datos.esperas.filter(e => e.clase === 'decide');
    const tarea = { direccion: 'tarea:T901', tipo: 'tarea', clase: 'avance:pregunta', titulo: 'Una de antes', resumen: 'pide=decidir · ¿sí o no?', desde: '2026-01-01', enlaces: [], campos: {} };
    for (const desde of ['decisiones', 'tactica', 'tareas']) {
        let esperas = [...suyas, tarea];
        const contestadas = [];
        globalThis.fetch = async (url, o) => {
            const u = decodeURIComponent(String(url)), m = /objetos\/(.+)\/contestar/.exec(u);
            if (m) { contestadas.push(m[1]); esperas = esperas.filter(e => e.direccion !== m[1]); }
            return { ok: true, status: 200, headers: { get: () => '' }, json: async () => (m ? { dice: 'contestada' } : u.includes('/esperas') ? { esperas, contestadas: [], fallas: {} } : {}) };
        };
        const t = { pantalla: desde, ir() {}, montar() {}, alFrente() {}, panel: { visible: true }, teclas: new Map(), dia: () => undefined, actualizar: async () => {},
            planes: { planDe: () => undefined }, pintar() {}, accion: async () => {} };
        const tac = new D.PantallaTactica(t, () => []);
        tac.pintar = () => {};
        await tac.leer();
        const orden = tac.lasDecisiones().reparto.decidir.map(x => x.id).filter(x => x !== tarea.direccion);
        assert.equal(orden.length, suyas.length);
        const q = x => w.document.querySelector(`dialog ${x}`);
        void tac.acciones['tactica-contestar'](orden[1]);
        await dormir();
        for (let i = 0; i < orden.length; i++) {
            const quedan = orden.length - i;
            assert.equal(q('.contestar-cola').textContent, `${i < orden.length - 1 ? 2 : 1} de ${quedan}`, desde);
            q('.contestar-campo').value = 'sí';
            q('.contestar-campo').dispatchEvent(new w.Event('input', { bubbles: true }));
            q('[data-contestar="hacer"]').click();
            await dormir();
        }
        assert.deepEqual(contestadas, [...orden.slice(1), orden[0]], `desde ${desde}, en el orden de la pestaña`);
        assert.equal(q(''), null, 'al final se cierra');
        // la de una tarea, sola: sin marca, y al contestarla se cierra
        esperas = [...suyas, tarea];
        await tac.leer();
        void tac.acciones['tactica-contestar'](tarea.direccion);
        await dormir();
        assert.ok(q('.contestar-campo') && !q('.contestar-cola') && !q('[data-contestar="siguiente"]'));
        q('.contestar-campo').value = 'sí';
        q('.contestar-campo').dispatchEvent(new w.Event('input', { bubbles: true }));
        q('[data-contestar="hacer"]').click();
        await dormir();
        assert.deepEqual([contestadas.at(-1), q('')], [tarea.direccion, null]);
    }
    // desde la ventana de lo hecho (web/pulso.ts), con la misma cola; lo leído puede ser de antes de que la plantearan: se relee.
    // «ir a su tarea» cierra primero lo que la abrió, y una que ya no espera se dice
    {
        let esperas = [];
        globalThis.fetch = async url => ({ ok: true, status: 200, headers: { get: () => '' }, json: async () => (String(url).includes('/esperas') ? { esperas, contestadas: [], fallas: {} } : {}) });
        const t = { pantalla: 'tareas', ir() {}, montar() {}, alFrente() {}, panel: { visible: true }, teclas: new Map(), dia: () => undefined, actualizar: async () => {},
            planes: { planDe: () => undefined }, pintar() {}, accion: async () => {} };
        const tac = new D.PantallaTactica(t, () => []);
        tac.pintar = () => {};
        await tac.leer();
        esperas = [...suyas];
        const salidas = [];
        const espera = tac.contestarla(suyas[0].direccion, f => salidas.push(f));
        await dormir();
        assert.match(w.document.querySelector('dialog .contestar-cola').textContent, new RegExp(` de ${suyas.length}$`));
        w.document.querySelector('dialog [data-contestar="ir"]').click();
        assert.equal(await espera, true);
        assert.equal(salidas.length, 1, 'no va por su cuenta: se lo deja a quien la abrió');
        assert.equal(await tac.contestarla('pregunta:casa/otra', () => {}), false);
        assert.equal(w.document.querySelector('dialog'), null);
    }
}

console.log('decisiones: 6 grupos de pruebas, bien');
process.exit(0);
