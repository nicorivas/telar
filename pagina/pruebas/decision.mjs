// Prueba de la decisión (src/componentes/decision.ts): una de cada fuente (componentes/muestras-decision.ts), en su forma
// común; sus filas (las opciones con la recomendada, otra respuesta, ir a donde se contesta), lo que corre cada clic en la
// vista que la pone (sus acciones), lo que destraba, cuánto le queda, conversarla y abrir de qué trata; que Táctica la usa
// (componentes/tactica.ts, `tarjetaDecision`); y que se contesta con un solo verbo (`POST /objetos/<dirección>/contestar`),
// con un fetch de mentira: nada sale.
// Corre en Node: npm run prueba:decision
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), 'decision-'));
const src = path.join(aqui, '..', 'src');
const entrada = path.join(dir, 'entrada.ts');
writeFileSync(entrada, [
    `export * from ${JSON.stringify(path.join(src, 'componentes', 'decision.ts'))};`,
    `export * from ${JSON.stringify(path.join(src, 'componentes', 'muestras-decision.ts'))};`,
    `export { contestable } from ${JSON.stringify(path.join(src, 'componentes', 'contestar.ts'))};`,
    `export { tarjetaDecision } from ${JSON.stringify(path.join(src, 'componentes', 'tactica.ts'))};`,
    `export { HACER } from ${JSON.stringify(path.join(src, 'web', 'contestar.ts'))};`,
].join('\n'));
const salida = path.join(dir, 'decision.cjs');
await build({ entryPoints: [entrada], bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning' });
globalThis.window ??= { addEventListener() {} };
globalThis.document ??= { addEventListener() {}, visibilityState: 'visible' };
const D = require(salida);
const A = D.AHORA_DECISION;
const M = D.DECISIONES;
const filas = (e, acciones) => D.filasDecision(D.contestable(e, A), e.direccion, acciones);

// 1. de cada fuente, sus opciones en su orden con la recomendada marcada, y otra respuesta si se contesta con texto
{
    const t = filas(M.tarea);
    assert.deepEqual(t.map(f => f.texto), ['aceptar el 12%', 'contraofertar un 8%', 'otra respuesta'], 'la tarea: lo que declaró, y otra respuesta');
    assert.deepEqual(t.map(f => !!f.recomendada), [false, true, false], 'la recomendada, la del «*»');
    assert.equal(t[2].id, D.CAMPO);
    assert.ok(t[2].campo, 'otra respuesta: un campo ahí mismo');

    const p = filas(M.pregunta);
    assert.deepEqual(p.map(f => [f.id, !!f.recomendada]), [['boletin', true], ['pagina', false], [D.CAMPO, false]], 'la pregunta de un módulo');

    for (const k of ['concesion', 'ventana']) {
        const c = D.contestable(M[k], A);
        assert.equal(c.clase, 'comun', `${k}: la forma común, sin una clase propia en la página`);
        assert.deepEqual(filas(M[k]).filter(f => f.id && f.id !== D.CAMPO).map(f => f.id), M[k].opciones.map(o => o.id), `${k}: sus opciones, por su id`);
    }
    assert.deepEqual(filas(M.concesion).map(f => f.texto), ['dejarlo', 'no dejarlo', 'Verla en «Contestar»'], 'una concesión: sin texto');
    assert.equal(filas(M.ventana)[0].recomendada, true, 'la ventana: su recomendada');
    assert.equal(filas(M.ventana).at(-1).id, D.CAMPO, 'la ventana: con texto (libre)');
    assert.deepEqual(filas(M.ventana).map(f => f.nota).slice(0, 2), ['corre caja cerrar', 'corre caja posponer'], 'lo que hará cada una');

    assert.deepEqual(filas(M['en-vivo']).map(f => f.texto).slice(0, 3), ['La del árbol de libros', 'La de la feria', 'Ninguna: un dibujo']);
    // un solo verbo a la vista: «contestar» en toda opción de cualquier fuente; solo lo que tiene nombre propio lo cambia
    for (const k of ['tarea', 'pregunta', 'concesion', 'ventana', 'en-vivo']) {
        const verbos = new Set(filas(M[k]).filter(f => f.accion !== 'decision-contestar' && f.accion !== 'decision-ver').map(f => f.verbo));
        assert.deepEqual([...verbos], ['contestar'], `${k}: solo «contestar» (${[...verbos]})`);
    }
    const permiso = filas(M.permiso);
    assert.deepEqual(permiso.map(f => [f.verbo, f.valor]), [['ir', 'hilo:Inventario']], 'un permiso del motor: ir a su hilo, no se contesta aquí');
}

// 2. lo que corre cada clic: el de la vista que la pone (de fábrica, los `decision-…`)
{
    assert.deepEqual(filas(M.pregunta).map(f => f.accion), ['decision-responder', 'decision-responder', 'decision-escrito']);
    assert.deepEqual(JSON.parse(filas(M.pregunta)[0].valor), [M.pregunta.direccion, 'boletin']);
    const propias = { responder: 'x-uno', opcion: 'x-elegir', otra: 'x-otra', escrito: 'x-escrito', contestar: 'x-abrir', ver: 'x-ver' };
    assert.deepEqual(filas(M.pregunta, propias).map(f => f.accion), ['x-uno', 'x-uno', 'x-escrito']);
    assert.equal(filas(M.pregunta, propias).at(-1).campo.abrir.accion, 'x-otra');
    const html = D.decision(M.pregunta, { ahora: A, acciones: propias });
    assert.ok(!/data-accion="decision-/.test(html), 'ninguna de fábrica si la vista pone las suyas');
    assert.ok(!/x-conversar|data-accion="undefined"/.test(html), 'sin la de conversar, no se ofrece');
}

// 3. cuánto le queda
{
    const q = v => D.queda(v, A);
    assert.equal(q(''), undefined);
    assert.equal(q('no es fecha'), undefined);
    assert.deepEqual([q('2026-11-25').texto, q('2026-11-25').tono], ['le quedan 8 d', undefined]);
    assert.equal(q('2026-12-20').texto, 'le quedan 4 sem', '33 días');
    assert.deepEqual([q('2026-11-18').texto, q('2026-11-18').tono], ['vence mañana', 'atencion']);
    assert.deepEqual([q('2026-11-17').texto, q('2026-11-17').tono], ['vence hoy', 'atencion'], 'una fecha vale hasta el fin del día');
    assert.equal(q('2026-11-17T18:00:00').texto, 'vence hoy a las 18:00');
    assert.equal(q('2026-11-18T09:30:00').texto, 'vence mañana a las 09:30');
    assert.deepEqual([q('2026-11-17T12:10:00').texto, q('2026-11-17T12:10:00').tono], ['le quedan 25 min', 'peligro']);
    assert.deepEqual([q('2026-11-15').texto, q('2026-11-15').tono], ['venció hace 1 d', 'peligro']);
    assert.equal(q('2026-11-17T11:00:00').texto, 'venció hace 45 min');
}

// 4a. la pregunta: de una tarea, lo que falta (lo de antes, su contexto); de lo demás, su título
{
    assert.deepEqual(D.preguntaDe(M.tarea), { pregunta: '¿Aceptamos el 12% o contraofertamos un 8%?',
        contexto: 'El colegio pide 300 ejemplares y un 12% de descuento; con el 12% el margen queda en 9%' });
    assert.equal(D.preguntaDe(M.pregunta).pregunta, '¿Dónde sale la reseña de «El libro de la feria»?');
    assert.match(D.decision(M.tarea, { ahora: A }), /item-titulo">¿Aceptamos el 12% o contraofertamos un 8%\?</);
}

// 4. la tarjeta: la pregunta, lo que destraba, cuánto le queda, quién pregunta, conversarla y abrir de qué trata
{
    const h = D.decision(M.pregunta, { ahora: A });
    assert.match(h, /¿Dónde sale la reseña de «El libro de la feria»\?/);
    assert.match(h, /destraba: el boletín del viernes se cierra con o sin ella/);
    assert.match(h, /le quedan 3 d/);
    assert.match(h, /la plantea boletin/);
    assert.match(h, /class="tarjeta-fila-rec"/, 'la recomendada, marcada');
    assert.match(h, /data-accion="decision-conversar" data-valor="pregunta:casa\/2026-11-14-donde-sale-la-resena"/, 'conversarla');
    assert.match(h, /data-accion="decision-ver" data-valor="proyecto:casa\/boletin" title="abrir de qué trata: proyecto:casa\/boletin"/,
        'de qué trata es otro objeto: ↗ lo abre');
    // la en vivo y un permiso no se conversan aparte (se contestan en su hilo)
    for (const k of ['en-vivo', 'permiso']) assert.ok(!/decision-conversar/.test(D.decision(M[k], { ahora: A })), k);
    assert.match(D.decision(M.ventana, { ahora: A }), /vence hoy|vence mañana a las 18:00/);
    // mandándose: la fila gira y las otras se apagan; lo que no salió, sobre la banda
    const enviando = D.decision(M.pregunta, { ahora: A, enviando: 'boletin' });
    assert.match(enviando, /tarjeta-fila[^"]*en-curso/);
    assert.match(D.decision(M.pregunta, { ahora: A, falla: 'el módulo se cayó' }), /No se hizo: el módulo se cayó/);
}

// 5. Táctica la usa: su tarjeta es la de una decisión, con lo suyo encima y lo de toda decisión en su lugar
{
    const d = { id: 'tarea:T70', titulo: '¿Aceptamos el 12% o contraofertamos un 8%?', filas: filas(M.tarea), destraba: 'la cotización sale hoy',
        vence: '2026-11-17', ahora: A, conversar: { accion: 'tactica-conversar', datos: { valor: 'tarea:T70' }, icono: '', ayuda: 'conversarla' } };
    const h = D.tarjetaDecision(d);
    assert.match(h, /class="item tarjeta decision holgada tac-tarjeta"/);
    assert.match(h, /destraba: la cotización sale hoy/);
    assert.match(h, /vence hoy/);
    assert.match(h, /data-accion="tactica-conversar"[^>]*>.*data-accion="tactica-ver"/s, 'conversarla antes de abrirla');
}

// 6. se contesta con un solo verbo, venga de donde venga
{
    const pedidos = [];
    globalThis.fetch = async (url, init) => {
        pedidos.push({ url, cuerpo: init?.body ? JSON.parse(init.body) : undefined });
        return { ok: true, status: 200, json: async () => ({ direccion: '', opcion: '', texto: '', dice: 'hecho: le llega a quien preguntó', a: '', resultado: {} }) };
    };
    const contestar = async (e, id, texto = '') => {
        const c = D.contestable(e, A);
        const s = { elegidas: [id ? [id] : []], otras: [texto], abierta: -1, detalle: false };
        return await D.HACER.contestar(e, c, s);
    };
    let r = await contestar(M.concesion, 'concedido');
    assert.deepEqual([r.ok, pedidos.at(-1)], [true, { url: '/api/objetos/concesion:boletin/enviar/contestar', cuerpo: { opcion: 'concedido', version: '' } }]);
    r = await contestar(M.ventana, '', 'la reviso el lunes');
    assert.deepEqual(pedidos.at(-1), { url: '/api/objetos/ventana:caja/cierre-noviembre/contestar', cuerpo: { texto: 'la reviso el lunes', version: 'c4' } });
    assert.equal(r.dice, 'hecho: le llega a quien preguntó', 'lo que dice telar');
}

console.log('decision: 6 grupos de pruebas, bien');
