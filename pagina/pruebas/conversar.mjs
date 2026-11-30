// Prueba de «conversar sobre esto» (web/conversar.ts, el destino «conversar» de web/mensaje.ts y la conversación sin su
// caja de web/conversacion.ts), con un DOM (happy-dom), un modelo de mentira y un telar de mentira: un fetch que contesta
// lo ligado (`/api/conversar`) y la conversación de un hilo de juguete (`/api/hilos/leer`), y anota lo que se le pide.
// Ningún hilo de verdad: nada sale de la prueba.
//
// · lo que se pliega de un mensaje de la persona (`separarContexto`): el contexto y el encuadre que telar le agregó;
// · la fila del panel (`fila`): cuántos mensajes y hace cuánto el último, el agente que contesta, y ⌃ ⌄ ↗ según su alto;
// · en una lectura: «comentario» de entrada sin conversación; «conversar» en la lista; lo escrito va a `POST /conversar`
//   con la lectura de contexto, y el panel aparece en su hueco con la conversación, lo enviado tenue hasta que llega;
//   repintar deja el mismo panel (no lo vuelve a montar); ⌄ y ⌃ lo cierran (su fila) y lo abren, y se recuerda;
//   otra lectura no lo muestra; y al volver (o al abrir la página de nuevo, leído lo ligado) la barra sigue la
//   conversación de entrada;
// · en «tareas»: «conversar» en la lista, pero de entrada sigue «su hilo»; el pie lleva el hueco entre las acciones y la
//   barra, y el teléfono también;
// · el ensayo: una conversación de juguete en la barra a la vista, sin que nada salga de la página;
// · en el teléfono: la conversación cerrada de entrada (su alto, aparte del escritorio), y el ícono de la barra de mensaje
//   con cuántos mensajes tiene, que la abre (al alto de la última vez) y la cierra, y se recuerda; al enviar, se abre sola.
//
// Corre en Node: npm run prueba:conversar
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(aqui, '..', 'src');
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'conversar-')), 'conversar.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'Node', 'Event',
    'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'getComputedStyle', 'requestAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage',
    'location', 'Response'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.matchMedia = globalThis.matchMedia;

// ── el telar de mentira ──
const pedidos = [];
let ligadasDelServidor = {};
/** la conversación del hilo de juguete: lo que la persona le mandó, y lo que contesta */
const turnos = [];
let conversado = cuerpo => ({ llave: cuerpo.llave, hilo: '❝ Rojas', como: 'abierto', nueva: true, prompt: '…', desde: '2026-11-28T10:00:00' });
const json = (d, status = 200) => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d) });
const fetchDeMentira = async (url, init = {}) => {
    const u = new URL(String(url), 'http://localhost');
    const cuerpo = init.body ? JSON.parse(init.body) : undefined;
    pedidos.push({ metodo: init.method ?? 'GET', ruta: u.pathname, hilo: u.searchParams.get('hilo') ?? '', cuerpo });
    if (u.pathname === '/api/conversar' && (init.method ?? 'GET') === 'GET') return json({ conversaciones: ligadasDelServidor });
    if (u.pathname === '/api/conversar' && init.method === 'POST') {
        const r = conversado(cuerpo);
        if (r.error) return json({ detail: r.error }, 502);
        turnos.push([{ quien: 'usuario', texto: cuerpo.nota }, { quien: 'herramienta', texto: 'Read · el original' }, { quien: 'agente', texto: `**sí**: ${cuerpo.nota}` }]);
        return json(r);
    }
    if (u.pathname === '/api/hilos/leer') return json({ hilo: u.searchParams.get('hilo'), fuente: 'conversacion', origen: 'mod', total_turnos: turnos.length, recortado: false, turnos: [...turnos] });
    if (u.pathname === '/api/actuar/adonde') return json({ destino: 'Faro', como: 'hilo', maquina: '', carpeta: 'casa/faro', nuevo: true, contexto: '', falta: '', titulo: 'T84', propio: false });
    return json({});
};
globalThis.fetch = fetchDeMentira;
w.fetch = fetchDeMentira;

await build({
    stdin: { contents: `export * as MW from './web/mensaje'; export * as CV from './web/conversar'; export { separarContexto } from './web/conversacion';
        export { modelo } from './modelo'; export * as mundo from './web/mundo'; export { I } from './web/iconos';
        export { pieConBotones, pieElegido } from './vistas/dashboard/pie-elegido';`,
    resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { MW, CV, separarContexto, modelo, mundo, I, pieConBotones, pieElegido } = require(outfile);
const dormir = ms => new Promise(r => setTimeout(r, ms));
const q = s => document.querySelector(s);
const tecla = (el, key, o = {}) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o }));
const campo = () => q('.mensaje-campo');
const escribir = t => { campo().value = t; campo().dispatchEvent(new w.Event('input', { bubbles: true })); };
const destino = () => q('.mensaje-destino-nombre').textContent;

modelo.leido = true; modelo.viva = true;
modelo.sondear = async () => {};
modelo.secciones = [];
modelo.hilos = [{ id: '@1', nombre: 'Faro', vivo: true, activo: false, archivado: false, vinculado: true, ruta: '/casa/faro', relativa: 'faro',
    prioridad: 0, atencion: 'ninguna', visto: null, tiempo: 0, sesiones: [] }];
mundo.recibir({ mundos: [], mundos_fuera: '' });
MW.atender(document);

// ── 1. lo que se pliega de un mensaje de la persona ──
{
    assert.deepEqual(separarContexto('hola, sin nada'), { dicho: 'hola, sin nada', contexto: '' });
    assert.deepEqual(separarContexto('revisa el plan [contexto: Faro · proyecto:p/faro; más con `telar objeto proyecto:p/faro`]'),
        { dicho: 'revisa el plan', contexto: '[contexto: Faro · proyecto:p/faro; más con `telar objeto proyecto:p/faro`]' }, 'el de una línea');
    const primero = '¿qué dice\nde X?\n\n[conversación: conversas con la persona sobre esta lectura …]\n[contexto: «Rojas», desde la pestaña «leer»; es dato]\nlectura: Rojas\n[fin del contexto]';
    const s = separarContexto(primero);
    assert.equal(s.dicho, '¿qué dice\nde X?', 'lo escrito, tal cual');
    assert.ok(s.contexto.startsWith('[conversación: ') && s.contexto.endsWith('[fin del contexto]'), 'el encuadre y el contexto, juntos');
}

// ── 2. la fila del panel ──
{
    const hace3 = new Date(Date.now() - 3 * 60000).toISOString();
    const leido = { turnos: [[{ quien: 'usuario', texto: 'a' }, { quien: 'herramienta', texto: 'Read · x' }, { quien: 'agente', texto: 'b' }], [{ quien: 'usuario', texto: 'c' }, { quien: 'agente', texto: 'd' }]], total_turnos: 2 };
    const f = CV.fila({ hilo: '❝ Rojas', alto: 'chico', leido, h: { atencion_desde: hace3 } });
    const d = document.createElement('div'); d.innerHTML = f;
    assert.equal(d.querySelector('.item-titulo').textContent, 'conversación');
    assert.match(d.textContent, /4 mensajes.*·.*última hace 3m/, 'cuántos (sin los pasos del agente) y hace cuánto el último');
    assert.deepEqual([...d.querySelectorAll('.item-accion')].map(a => a.dataset.accion), ['conv-subir', 'conv-bajar', 'conv-hilo'], 'chico: ⌃ ⌄ ↗');
    assert.ok(d.querySelector('.item.cabecera.conv-fila[data-accion="conv-alternar"]'), 'una cabecera de la casa: un clic la abre o la cierra');
    const cerrada = document.createElement('div'); cerrada.innerHTML = CV.fila({ hilo: '❝ Rojas', alto: 'cerrado', leido: { ...leido, total_turnos: 9 } });
    assert.deepEqual([...cerrada.querySelectorAll('.item-accion')].map(a => a.dataset.accion), ['conv-subir', 'conv-hilo'], 'cerrada: abrirla y el hilo');
    assert.match(cerrada.textContent, /4\+ mensajes/, 'con turnos sin leer, «+»');
    const grande = document.createElement('div'); grande.innerHTML = CV.fila({ hilo: '❝ Rojas', alto: 'grande', leido, h: { atencion: 'trabajando' } });
    assert.deepEqual([...grande.querySelectorAll('.item-accion')].map(a => a.dataset.accion), ['conv-bajar', 'conv-hilo'], 'grande: achicarla y el hilo');
    assert.ok(grande.querySelector('.item-aviso .circulo'), 'el agente contesta: su círculo');
    assert.match(CV.fila({ hilo: 'x', alto: 'chico', leido: { turnos: [[{ quien: 'usuario', texto: 'a', hora: new Date().toISOString() }]] } }), /1 mensaje<.*última ahora/s);
}

// ── 3. en una lectura ──
const PROPIOS = [];
const propio = { nombre: 'comentario', icono: 'C', color: 'violeta', detalle: 'queda en la ficha', placeholder: 'escribe un comentario',
    dicho: 'guardado en la ficha', enviar: async t => { PROPIOS.push(t); } };
const LECTURA = (clave = 'leer:l:k') => ({ contexto: { texto: 'lectura: Rojas\nvínculos con mis notas:\n- propuesta: apoya Costos (obra/costos.md)', titulo: 'Rojas', origen: 'la pestaña «leer»' },
    nombre: 'Rojas', sobre: 'esta lectura', llave: clave, a: MW.PROPIO, propio, conversar: { sobre: 'la lectura «Rojas»' } });
/** la ficha, como la pinta la vista: el pie con sus botones y la barra (con su hueco); repintar llama a la barra de nuevo */
const pintarFicha = c => {
    const antes = MW.foco(document.body);
    document.body.innerHTML = `<div class="v-dia"><div id="ficha-tarea"><div id="leer" class="leer">el texto</div>${pieConBotones([], MW.barra(c))}</div></div>`;
    MW.alPintar(document.body, antes);
};
{
    localStorage.clear(); sessionStorage.clear();
    pintarFicha(LECTURA());
    await dormir(20);
    assert.ok(pedidos.some(p => p.ruta === '/api/conversar' && p.metodo === 'GET'), 'lee lo ligado, una vez');
    assert.equal(destino(), 'comentario', 'sin conversación, de entrada el comentario');
    assert.equal(q('.conv').childElementCount, 0, 'y el hueco, vacío');
    // en el pie: las acciones, el hueco y la barra, en ese orden
    assert.deepEqual([...q('.pie-elegido').children].map(x => x.className.split(' ')[0]), ['pie-acciones', 'conv', 'mensaje']);
    const ops = MW.opciones(MW.estado('leer:l:k'));
    assert.deepEqual(ops.slice(0, 2).map(o => o.valor), [MW.PROPIO, MW.CONVERSAR], 'conversar, después del comentario');
    assert.equal(ops[1].label, 'conversar sobre esto');
    assert.equal(ops[1].color, 'verde', 'una nueva: en verde, como un hilo nuevo');
    // elegirla en la lista
    q('.mensaje-destino').click();
    await dormir(20);
    [...document.querySelectorAll('dialog[open] .item[data-k]')].find(f => f.querySelector('.item-titulo').textContent === 'conversar sobre esto').click();
    await dormir(20);
    assert.equal(destino(), 'conversar');
    assert.match(campo().placeholder, /pregunta o comenta esta lectura: ⏎ abre una conversación/);
    // lo escrito, a la conversación: con la lectura de contexto (solo la primera vez le sirve a telar)
    pedidos.length = 0;
    escribir('¿qué dice\ndel costo?'); tecla(campo(), 'Enter');
    await dormir(30);
    const post = pedidos.find(p => p.ruta === '/api/conversar' && p.metodo === 'POST');
    assert.deepEqual(post?.cuerpo, { llave: 'leer:l:k', nota: '¿qué dice\ndel costo?', contexto: LECTURA().contexto, nombre: 'Rojas', sobre: 'la lectura «Rojas»' });
    assert.equal(campo().value, '', 'el campo queda vacío');
    assert.ok(!pedidos.some(p => p.ruta === '/api/actuar'), 'no va por la instrucción');
    PROPIOS.length = 0;
    // el panel, en su hueco, con la conversación del hilo ligado
    await dormir(50);
    const panel = q('.conv > .conv-panel');
    assert.ok(panel, 'el panel aparece en el hueco');
    assert.ok(panel.classList.contains('chico'), 'abierto, chico');
    assert.ok(pedidos.some(p => p.ruta === '/api/hilos/leer' && p.hilo === '❝ Rojas'), 'lee la conversación de su hilo');
    assert.ok(!q('.mensaje-dijo'), 'la barra no repite «enviado»: lo dice el panel');
    assert.equal(destino(), 'conversación', 'ya ligada: la conversación');
    const msjs = () => [...panel.querySelectorAll('.turnos .msj')].map(m => `${m.className.replace('msj ', '')}:${m.querySelector('.cuerpo').textContent.trim()}`);
    assert.deepEqual(msjs(), ['usuario:¿qué dice\ndel costo?', 'agente:sí: ¿qué dice\ndel costo?'], 'lo que dijo cada uno, sin los pasos del agente');
    assert.match(panel.querySelector('.conv-fila').textContent, /conversación.*2 mensajes/s);
    assert.ok(!panel.querySelector('.v-conversacion footer:not([hidden])'), 'sin la caja de la conversación: escribe la barra');
    // repintar la ficha deja el mismo panel, con lo que ya leyó
    pintarFicha(LECTURA());
    assert.equal(q('.conv > .conv-panel'), panel, 'el mismo elemento, en el hueco nuevo');
    // ⌄ lo cierra (queda su fila), ⌃ lo abre; se recuerda
    panel.querySelector('[data-accion="conv-bajar"]').click();
    assert.ok(panel.classList.contains('cerrado') && panel.querySelector('.conv-cuerpo').hidden, 'cerrado: solo la fila');
    assert.equal(localStorage.getItem('telar.conversar.alto'), 'cerrado');
    assert.match(panel.querySelector('.conv-fila').textContent, /2 mensajes/, 'la fila sigue diciendo cuántos');
    panel.querySelector('[data-accion="conv-subir"]').click();
    panel.querySelector('[data-accion="conv-subir"]').click();
    assert.ok(panel.classList.contains('grande') && !panel.querySelector('.conv-cuerpo').hidden, 'dos veces ⌃: grande');
    panel.querySelector('.conv-fila').click();
    assert.ok(panel.classList.contains('cerrado'), 'un clic en la fila: cerrado');
    panel.querySelector('.conv-fila').click();
    assert.ok(panel.classList.contains('chico'), 'y otra vez, abierto');
    // otra lectura: sin conversación, el hueco vacío y el panel de la otra, cerrado
    pintarFicha(LECTURA('leer:l:otra'));
    assert.equal(q('.conv').childElementCount, 0, 'otra lectura, sin su conversación: nada');
    assert.equal(destino(), 'comentario');
    assert.ok(!panel.isConnected);
    // de vuelta: la conversación, de entrada; lo escrito va al mismo hilo
    conversado = cuerpo => ({ llave: cuerpo.llave, hilo: '❝ Rojas', como: 'enviado', nueva: false, prompt: cuerpo.nota });
    pintarFicha(LECTURA());
    await dormir(30);
    assert.equal(destino(), 'conversación', 'con conversación, de entrada ella (su panel está encima)');
    assert.match(campo().placeholder, /sigue la conversación sobre esta lectura/);
    assert.ok(q('.conv > .conv-panel'), 'y su panel');
    pedidos.length = 0;
    escribir('¿y el otro?'); tecla(campo(), 'Enter');
    await dormir(30);
    assert.equal(pedidos.find(p => p.ruta === '/api/conversar' && p.metodo === 'POST')?.cuerpo.llave, 'leer:l:k');
    assert.ok([...q('.conv-panel').querySelectorAll('.msj.usuario')].some(m => m.textContent.includes('¿y el otro?')), 'lo enviado se ve');
    // si falla, lo escrito vuelve con el porqué
    conversado = () => ({ error: 'la sesión no está viva' });
    escribir('no va a salir'); tecla(campo(), 'Enter');
    await dormir(30);
    assert.equal(campo().value, 'no va a salir');
    assert.match(q('.mensaje-dijo').textContent, /no se envió.*la sesión no está viva/);
    escribir('');
}

// ── 4. la página de nuevo: lo ligado se lee al abrir, y la barra lo sigue ──
{
    MW.olvidar(); CV.olvidar(); MW.atender(document); localStorage.clear(); sessionStorage.clear(); pedidos.length = 0;
    ligadasDelServidor = { 'leer:l:k': { hilo: '❝ Rojas', desde: '2026-11-28T10:00:00', sobre: 'la lectura «Rojas»' } };
    pintarFicha(LECTURA());
    await dormir(80);
    assert.equal(destino(), 'conversación', 'leído lo ligado, la conversación de entrada');
    assert.ok(q('.conv > .conv-panel'), 'y su panel, en su hueco');
}

// ── 5. en «tareas»: conversar en la lista, pero de entrada su hilo; el hueco en el pie ──
{
    const FILA = { texto: 'Pedir las bolsas', id: 'T84', ref: 'T84', proveedor: 'tareas', direccion: 'tarea:T84', ficha: true, hecho: false, en_curso: false,
        origen: 'tareas', cuando: null, url: '', hilo: '', ruta: '' };
    document.body.innerHTML = pieElegido({ grupos: [], accion: 'x' }, MW.barra({ direccion: 'tarea:T84', fila: FILA, sobre: 'T84' }));
    MW.alPintar(document.body);
    await dormir(30);
    assert.equal(destino(), 'Faro', 'sin conversación, de entrada su hilo');
    assert.deepEqual(MW.opciones(MW.estado('tarea:T84')).slice(0, 2).map(o => o.valor), [MW.CONVERSAR, ''], 'conversar, antes de su hilo');
    assert.deepEqual([...q('.pie-elegido').children].map(x => x.className.split(' ')[0]), ['pie-acciones', 'conv', 'mensaje']);
    // con conversación, ella de entrada (su panel está encima); `primero: false` lo deja en su hilo
    CV.olvidar(); MW.olvidar(); ligadasDelServidor = { 'tarea:T84': { hilo: '❝ Pedir las bolsas', desde: '' } };
    document.body.innerHTML = pieElegido({ grupos: [], accion: 'x' }, MW.barra({ direccion: 'tarea:T84', fila: FILA, sobre: 'T84' }));
    MW.alPintar(document.body);
    await dormir(40);
    assert.equal(destino(), 'conversación');
    assert.ok(q('.conv > .conv-panel'), 'y su panel');
    MW.olvidar();
    document.body.innerHTML = MW.barra({ direccion: 'tarea:T84', fila: FILA, sobre: 'T84', conversar: { primero: false } });
    await dormir(30);
    assert.equal(destino(), 'Faro', 'con `primero: false`, su hilo');
    ligadasDelServidor = {};
    // una barra suelta, sin cosa ni contexto, no conversa
    document.body.innerHTML = MW.barra({ llave: 'suelta', a: 'Faro' });
    assert.ok(!q('.conv'), 'sin cosa, sin hueco');
    assert.ok(!MW.opciones(MW.estado('suelta')).some(o => o.valor === MW.CONVERSAR));
}

// ── 6. el ensayo: una conversación de juguete, y nada sale de la página ──
{
    MW.olvidar(); CV.olvidar(); MW.atender(document); localStorage.clear(); sessionStorage.clear();
    ligadasDelServidor = {};
    pintarFicha(LECTURA('leer:l:ensayo'));
    await dormir(30);
    // (happy-dom no calcula offsetParent: la barra se ve)
    Object.defineProperty(q('.mensaje'), 'offsetParent', { get: () => document.body });
    assert.match(CV.ensayo('cerrada'), /ensayo en la barra «leer:l:ensayo», cerrado/);
    await dormir(80);
    const panel = q('.conv > .conv-panel');
    assert.ok(panel?.classList.contains('cerrado'), 'cerrado: su fila');
    assert.match(panel.querySelector('.conv-fila').textContent, /4 mensajes.*última hace 3m/s, 'con lo de juguete');
    pedidos.length = 0;
    escribir('una pregunta de ensayo'); tecla(campo(), 'Enter');
    await dormir(80);
    assert.ok(!pedidos.some(p => p.ruta === '/api/conversar' && p.metodo === 'POST'), 'lo escrito no llega a telar');
    assert.ok(!pedidos.some(p => p.ruta === '/api/hilos/leer' && p.hilo === CV.HILO_ENSAYO), 'ni la conversación de juguete');
    assert.ok(panel.classList.contains('chico'), 'al escribirle, se abre');
    assert.ok([...panel.querySelectorAll('.msj.agente')].some(m => m.textContent.includes('el ensayo contesta')));
}

// ── 7. en el teléfono: escondida de entrada, y su ícono en la barra de mensaje ──
{
    MW.olvidar(); CV.olvidar(); MW.atender(document); localStorage.clear(); sessionStorage.clear();
    localStorage.setItem('telar.conversar.alto', 'grande');
    ligadasDelServidor = { 'leer:l:tel': { hilo: '❝ Rojas', desde: '2026-11-28T10:00:00', sobre: 'la lectura «Rojas»' } };
    document.body.classList.add('angosto');
    pintarFicha(LECTURA('leer:l:tel'));
    await dormir(80);
    const panel = q('.conv > .conv-panel');
    assert.ok(panel?.classList.contains('cerrado'), 'cerrada de entrada (el alto del escritorio no cuenta aquí)');
    const boton = () => q('.mensaje .mensaje-conv');
    assert.ok(boton(), 'el ícono de la conversación, en la barra');
    assert.ok(boton().nextElementSibling.classList.contains('mensaje-enviar'), 'entre el campo y enviar');
    assert.equal(boton().querySelector('.mensaje-conv-n')?.textContent, String(turnos.flat().filter(m => m.quien !== 'herramienta').length), 'con cuántos mensajes');
    assert.equal(boton().getAttribute('aria-pressed'), 'false');
    assert.match(boton().title, /^ver la conversación sobre esto \(\d+ mensajes\)$/);
    boton().click();
    assert.ok(panel.classList.contains('chico') && !panel.querySelector('.conv-cuerpo').hidden, 'un toque: abierta, chica');
    assert.ok(boton().classList.contains('abierta'), 'y el ícono, encendido');
    assert.equal(localStorage.getItem('telar.conversar.alto.telefono'), 'chico', 'se recuerda, aparte');
    assert.equal(localStorage.getItem('telar.conversar.alto'), 'grande', 'el del escritorio, igual');
    panel.querySelector('[data-accion="conv-subir"]').click();
    assert.ok(panel.classList.contains('grande'));
    boton().click();
    assert.ok(panel.classList.contains('cerrado') && !boton().classList.contains('abierta'), 'otro toque: escondida');
    boton().click();
    assert.ok(panel.classList.contains('grande'), 'y al abrirla de nuevo, al alto de la última vez');
    boton().click();
    // repintar deja el ícono como estaba
    pintarFicha(LECTURA('leer:l:tel'));
    assert.ok(boton() && !boton().classList.contains('abierta'));
    // al enviar con ella cerrada, se abre para ver la respuesta
    conversado = cuerpo => ({ llave: cuerpo.llave, hilo: '❝ Rojas', como: 'enviado', nueva: false, prompt: cuerpo.nota });
    escribir('¿y esto?'); tecla(campo(), 'Enter');
    await dormir(60);
    assert.ok(!panel.classList.contains('cerrado'), 'al enviar, se abre sola');
    assert.ok(boton().classList.contains('abierta'));
    // sin conversación, sin ícono; y en el escritorio, el ícono está (su CSS lo esconde) y el alto es el suyo
    pintarFicha(LECTURA('leer:l:sin'));
    await dormir(20);
    assert.ok(!boton(), 'sin conversación, sin ícono');
    document.body.classList.remove('angosto');
    CV.olvidar();
    assert.equal(CV.alto(), 'grande', 'en el escritorio, su alto de siempre');
}

console.log('conversar: ok');
await w.happyDOM.close();
process.exit(0);
