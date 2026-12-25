// Prueba de comentar las respuestas de un agente donde se leen (web/respuestas.ts, con la capa de web/comentarios.ts),
// más allá de la lectura (esa, en pruebas/respuestas.mjs). Con un DOM (happy-dom) y una API de mentira que guarda en
// memoria (nada sale; la conversación es de juguete):
//
// · la hoja «comentarios» está siempre: vacía, mientras se ve la terminal (que no comenta), dice que se comenta en la
//   conversación, con un botón que la abre; en la conversación, cómo se comenta ahí, sin botón;
// · en la conversación (⌥C, web/conversacion.ts): seleccionar dentro de una respuesta del agente ofrece «comentar»
//   junto a la selección; lo que escribió la persona no se comenta; el comentario queda marcado con su número;
// · sin corte: una respuesta de más de 4000 caracteres llega entera (`enteras`) y se comenta al final, en la
//   conversación y marcada también en la lectura;
// · un aviso del arnés (`arnes`: el fin de una tarea de fondo, que Claude Code guarda como mensaje de la persona) no es
//   lo que preguntó la persona: en la lectura no aparece; en la conversación, una línea tenue;
// · un hilo de otra máquina con la vista montada antes de llegar la lista de hilos: se lee sin máquina (y, en esta API,
//   sale su pantalla: «panel», que se lee entero, partiendo las líneas); al llegar la lista, se relee con la máquina y
//   se ve su conversación.
//
// Corre en Node: npm run prueba:respuestas-conversacion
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'respuestas-conv-')), 'respuestas.cjs');

const w = new Window({ url: 'http://localhost/', width: 1440, height: 900 });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'Node', 'NodeFilter', 'Event',
    'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'CustomEvent', 'getComputedStyle', 'requestAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'FocusEvent', 'location'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.getSelection = () => w.getSelection();
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = function () {};
const dormir = ms => new Promise(r => setTimeout(r, ms));

// ── la conversación de juguete: una respuesta corta; un aviso del arnés que abre su turno; una respuesta larga ──
const CONV = 'bbbbbbbb-1111-2222-3333-444444444444';
// como la escribe un agente para la terminal: el título en negrita en una línea y el texto en la siguiente, sin una en
// blanco entre ellos
const BAJO_TITULO = 'En la carpeta del proyecto, con su índice.';
const PRIMERA = `**Listo: quedó el borrador**\n${BAJO_TITULO}`;
const AVISO = '[aviso: Background command "npm test" completed (exit code 0)]';
const TRAS_AVISO = 'La tarea de fondo pasó: las pruebas están en verde.';
const FINAL_LARGA = 'Lo último que importa está aquí, al final.';
const LARGA = `${'Un párrafo largo del informe, con detalle que la persona lee entero. '.repeat(70).trim()}\n\n${FINAL_LARGA}`;
assert.ok(LARGA.length > 4000 && LARGA.indexOf(FINAL_LARGA) > 4000, 'la respuesta larga pasa el tope de 4000 por mensaje');
const TURNOS = [
    [{ quien: 'usuario', id: 'u-1', texto: 'arma el borrador' }, { quien: 'agente', id: 'm-1', texto: PRIMERA }],
    [{ quien: 'usuario', id: 'u-2', texto: AVISO, arnes: true }, { quien: 'agente', id: 'm-2', texto: TRAS_AVISO }],
    [{ quien: 'usuario', id: 'u-3', texto: '¿y el informe?' }, { quien: 'herramienta', id: 'x-1', texto: 'Read' }, { quien: 'agente', id: 'm-3', texto: LARGA }],
];
const TEXTOS = { 'm-1': PRIMERA, 'm-2': TRAS_AVISO, 'm-3': LARGA };

// ── la API de mentira: la conversación, y los comentarios del hilo en memoria, como los da telar.respuestas ──
const pedidos = [];
let guardados = [];
let n = 0;
const fila = c => ({ id: c.id, estado: 'abierto', cita: c.cita, antes: '', despues: '', creado: '2026-12-01T10:05:00Z',
    anclado: true, metodo: 'exacto', confianza: 1, linea: null, linea_fin: null, inicio: c.inicio, fin: c.fin, actual: c.cita,
    comentarios: [{ id: 'c1', autor: 'tú', cuerpo: c.cuerpo, fecha: '2026-12-01T10:05:00Z' }], conversacion: CONV,
    respuesta: { id: c.respuesta, inicio: TEXTOS[c.respuesta].slice(0, 40), pregunta: '', hora: '', numero: 3, total: 3, hallada: true, actual: true },
    entregado: '', en_camino: false });
const vista = h => ({ hilo: h, maquina: '', conversacion: CONV, autor: 'tú', gancho: true, hilos: h === 'Faro' ? guardados.map(fila) : [], hecho: '' });
// un hilo de otra máquina: leído sin ella, la pantalla de su ventana de aquí (con una línea más ancha que la vista)
const PANEL = `$ ssh servidor\n${'columna '.repeat(40)}fin-de-la-linea`;
globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url), 'http://localhost');
    const metodo = init.method ?? 'GET';
    const cuerpo = init.body ? JSON.parse(init.body) : undefined;
    const q = Object.fromEntries(u.searchParams);
    pedidos.push({ metodo, ruta: u.pathname, cuerpo, q });
    const json = (d, status = 200) => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d) });
    if (u.pathname === '/api/hilos/leer' && q.hilo === 'Lejos')
        return json(q.maquina === 'servidor'
            ? { hilo: 'Lejos', fuente: 'conversacion', conversacion: 'c-lejos', origen: 'registro', total_turnos: 1, turnos: [[{ quien: 'usuario', id: 'l-u', texto: 'hola' }, { quien: 'agente', id: 'l-1', texto: 'Hola desde el servidor.' }]], recortado: false }
            : { hilo: 'Lejos', fuente: 'panel', texto: PANEL, turnos: [], recortado: false });
    if (u.pathname === '/api/hilos/leer') {
        // sin `enteras`, lo de más de 4000 se corta (telar.historia.recortar): la página pide enteras donde se comenta
        const turnos = q.enteras === 'true' ? TURNOS : TURNOS.map(t => t.map(m => ({ ...m, texto: m.texto.length > 4000 ? `${m.texto.slice(0, 4000)}…` : m.texto })));
        return json({ hilo: 'Faro', fuente: 'conversacion', conversacion: CONV, origen: 'registro', total_turnos: 3, turnos, recortado: false });
    }
    if (u.pathname === '/api/hilos/comentarios' && metodo === 'GET') return json(vista(q.hilo));
    if (u.pathname === '/api/hilos/comentarios' && metodo === 'POST') {
        if (cuerpo.accion === 'comentar') {
            guardados.push({ id: `${CONV}:h${++n}`, respuesta: cuerpo.respuesta, inicio: cuerpo.inicio, fin: cuerpo.fin, cita: cuerpo.cita, cuerpo: cuerpo.texto });
            return json({ ...vista('Faro'), hecho: 'comentado' });
        }
        return json({ detail: 'aquí no' }, 404);
    }
    if (u.pathname === '/api/hilos/escribiendo') return json({});
    return json({ detail: 'aquí no' }, 404);
};

await build({
    stdin: { contents: `export * as R from './web/respuestas'; export * as L from './web/lado'; export * as Lec from './web/lectura';
        export * as Conv from './web/conversacion'; export * as PW from './web/pestanas'; export { modelo } from './modelo';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'error', loader: { '.css': 'text' },
});
const { R, L, Lec, Conv, PW, modelo } = require(outfile);
const tecla = (el, key, o = {}) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o }));
const clic = (el, o = {}) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, ...o }));
const deLaApi = (metodo, ruta) => pedidos.filter(p => p.metodo === metodo && p.ruta === ruta);
const esperar = async (f, que) => { for (let i = 0; i < 150 && !f(); i++) await dormir(10); assert.ok(f(), que); };
const seleccionar = (nodo, t) => {
    const i = nodo.textContent.indexOf(t);
    assert.ok(i >= 0, `«${t}» está donde se selecciona`);
    const r = document.createRange();
    r.setStart(nodo, i); r.setEnd(nodo, i + t.length);
    w.getSelection().removeAllRanges(); w.getSelection().addRange(r);
    document.dispatchEvent(new w.Event('selectionchange'));
};
const textoCon = (raiz, t) => [...raiz.querySelectorAll('li, p, .cuerpo')].reverse().find(x => x.firstChild?.nodeType === 3 && x.firstChild.textContent.includes(t)).firstChild;

// la barra de la derecha de verdad (web/lado.ts), con su hoja de comentarios
const barra = document.createElement('aside');
barra.id = 'lado';
document.body.appendChild(barra);
PW.atender(document);
L.montar();
const hoja = barra.querySelector('.lado-comentarios');
const pestana = v => barra.querySelector(`.lado-cabeza .pestana[data-valor="${v}"]`);
const vacia = () => hoja.querySelector('.coment-vacia')?.textContent ?? '';

// ── 1. en la terminal: la hoja está, vacía, y dice que se comenta en la conversación, con un botón que la abre ──
// (la terminal de verdad necesita xterm y tmux: aquí, como se registra en web/terminal.ts, que no comenta)
let enTerminal = true;
R.registrar('Faro', '', { vista: 'term', texto: () => null, conversacion: () => '', visible: () => enTerminal, comenta: () => false });
const abiertas = [];
const raizConv = document.createElement('section');
document.body.appendChild(raizConv);
let conv;
R.alAbrirVista(v => {
    abiertas.push(v);
    // lo que hace app.ts: monta la vista pedida (si no estaba) y la muestra
    if (v !== 'conv') return;
    enTerminal = false;
    conv ??= Conv.montar(raizConv, { hilo: 'Faro', maquina: '' });
    conv.mostrada();
});
await L.mostrar('Faro', true);
await esperar(() => vacia(), 'la hoja vacía');
assert.ok(pestana('comentarios'), 'la pestaña «comentarios» está, sin comentarios');
assert.match(vacia(), /^Ninguno todavía\. En la terminal no se comenta: en la conversación \(⌥C\), selecciona lo que respondió el agente/);
const ir = hoja.querySelector('[data-resp="conv"]');
assert.ok(ir, 'con un botón que abre la conversación');
assert.match(ir.textContent, /abrir la conversación/);
clic(ir);
assert.deepEqual(abiertas, ['conv'], 'el botón abre la conversación');

// ── 2. en la conversación: la hoja vacía dice cómo se comenta aquí, sin botón; las respuestas, enteras ──
const turnos = () => raizConv.querySelector('.turnos');
await esperar(() => raizConv.querySelectorAll('.respuesta[data-respuesta]').length === 3, 'la conversación dibuja sus tres respuestas');
await esperar(() => /^Ninguno todavía\. Selecciona lo que respondió el agente y aprieta «comentar»/.test(vacia()), 'la hoja dice cómo se comenta aquí');
assert.ok(!hoja.querySelector('[data-resp="conv"]'), 'sin botón: aquí se comenta');
assert.ok(deLaApi('GET', '/api/hilos/leer').some(p => p.q.hilo === 'Faro' && p.q.enteras === 'true'), 'la conversación pide las respuestas enteras');
const larga = raizConv.querySelector('.respuesta[data-respuesta="m-3"]');
assert.ok(larga.textContent.includes(FINAL_LARGA), 'la respuesta larga se ve entera, hasta el final');

// el aviso del arnés: una línea tenue, no un mensaje de la persona
const aviso = raizConv.querySelector('.msj.aviso');
assert.ok(aviso && aviso.textContent.includes('[aviso: Background command'), 'el aviso, en una línea tenue');
assert.ok(![...raizConv.querySelectorAll('.msj.usuario')].some(m => m.textContent.includes('[aviso')), 'no como lo que escribió la persona');

// ── 3. lo que escribió la persona no se comenta: ni el botón junto a la selección, ni c ──
seleccionar(textoCon(turnos(), 'arma el borrador'), 'arma el borrador');
await dormir(20);
assert.equal(raizConv.querySelector('.coment-flota'), null, 'sobre un mensaje de la persona, no se ofrece comentar');
tecla(document.body, 'c');
await dormir(20);
assert.equal(hoja.querySelector('.coment-tarjeta.nuevo'), null, 'c no abre nada');

// ── 4. el final de la respuesta larga: «comentar» junto a la selección, la caja en la hoja, ⌘⏎ ──
seleccionar(textoCon(larga, FINAL_LARGA), FINAL_LARGA);
await esperar(() => raizConv.querySelector('.coment-flota [data-coment="comentar"]'), '«comentar» junto a la selección');
clic(raizConv.querySelector('.coment-flota [data-coment="comentar"]'));
await esperar(() => hoja.querySelector('.coment-tarjeta.nuevo'), 'el botón abre la caja en la hoja');
assert.match(hoja.querySelector('.coment-tarjeta.nuevo .coment-cita').textContent, /Lo último que importa está aquí/);
assert.ok(larga.querySelector('mark.coment.nuevo'), 'lo seleccionado, marcado en la conversación');
const campo = hoja.querySelector('.coment-tarjeta.nuevo textarea');
campo.value = 'esto va arriba del informe';
tecla(campo, 'Enter', { metaKey: true });
await esperar(() => deLaApi('POST', '/api/hilos/comentarios').length === 1, '⌘⏎ lo manda');
const p = deLaApi('POST', '/api/hilos/comentarios')[0].cuerpo;
const i = LARGA.indexOf(FINAL_LARGA);
assert.deepEqual([p.hilo, p.accion, p.conversacion, p.respuesta, p.inicio, p.fin, p.cita],
    ['Faro', 'comentar', CONV, 'm-3', i, i + FINAL_LARGA.length, FINAL_LARGA], 'de qué respuesta, y dónde: más allá de los 4000');
await esperar(() => larga.querySelector('mark.coment.abierto'), 'marcado en la conversación');
assert.equal(larga.querySelector('sup.coment-n')?.textContent, '1', 'con su número');
assert.equal(pestana('comentarios').querySelector('.pestana-cuenta').textContent, '1');

// ── 4b. un salto de línea simple se respeta: el título y su texto, en líneas distintas; y se comenta igual ──
const primera = raizConv.querySelector('.respuesta[data-respuesta="m-1"]');
const titulado = primera.querySelector('p.titulado');
assert.ok(titulado, 'el párrafo que empieza con una línea en negrita es un título con su texto');
const fuerte = titulado.querySelector('strong');
assert.equal(fuerte.textContent, 'Listo: quedó el borrador');
assert.equal(fuerte.nextSibling?.nodeName, 'BR', 'entre el título y su texto, un salto: no quedan en la misma línea');
const bajo = fuerte.nextSibling.nextSibling;
assert.equal(bajo.textContent.trim(), BAJO_TITULO, 'el texto, en la línea siguiente');
seleccionar(bajo, 'del proyecto');
await esperar(() => raizConv.querySelector('.coment-flota [data-coment="comentar"]'), '«comentar» bajo un título');
clic(raizConv.querySelector('.coment-flota [data-coment="comentar"]'));
await esperar(() => hoja.querySelector('.coment-tarjeta.nuevo'), 'la caja en la hoja');
const campo2 = hoja.querySelector('.coment-tarjeta.nuevo textarea');
campo2.value = 'en cuál';
tecla(campo2, 'Enter', { metaKey: true });
await esperar(() => deLaApi('POST', '/api/hilos/comentarios').length === 2, '⌘⏎ lo manda');
const p2 = deLaApi('POST', '/api/hilos/comentarios')[1].cuerpo;
const i2 = PRIMERA.indexOf('del proyecto');
assert.deepEqual([p2.respuesta, p2.inicio, p2.fin, p2.cita], ['m-1', i2, i2 + 'del proyecto'.length, 'del proyecto'],
    'se ancla en la fuente donde se seleccionó, aunque el salto se dibuje');
await esperar(() => primera.querySelector('mark.coment.abierto'), 'y queda marcado bajo el título');
assert.equal(primera.querySelector('mark.coment.abierto').textContent, 'del proyecto');

// ── 5. la lectura: la respuesta larga entera, con el comentario al final; el aviso del arnés no aparece ──
raizConv.hidden = true;
const raizLec = document.createElement('section');
document.body.appendChild(raizLec);
const lectura = Lec.montar(raizLec, { hilo: 'Faro', maquina: '' }, () => {});
lectura.mostrada();
await esperar(() => raizLec.querySelector('.respuesta mark.coment.abierto'), 'en la lectura, el comentario al final de la larga');
assert.ok(raizLec.querySelector('.respuesta').textContent.includes('Lo último que importa está aquí'), 'entera');
assert.equal([...raizLec.querySelectorAll('mark.coment.abierto')].map(m => m.textContent).join(''), FINAL_LARGA.slice(0, -1));
tecla(document.body, 'ArrowLeft');
await esperar(() => /respuesta 2 de 3/.test(raizLec.querySelector('.pie-lectura').textContent), 'la respuesta tras el aviso');
assert.ok(raizLec.querySelector('.respuesta').textContent.includes('La tarea de fondo pasó'));
assert.ok(!raizLec.textContent.includes('[aviso') && !raizLec.textContent.includes('task-notification'), 'el aviso del arnés no está en la lectura');
assert.equal(raizLec.querySelector('.pregunta'), null, 'ni como lo que preguntó la persona');
lectura.cerrar();
conv.cerrar();

// ── 6. un hilo de otra máquina, con la vista montada antes de la lista de hilos ──
// (lo que pasaba: sin máquina, se leía aquí, de la ventana que mira allá, y salía su pantalla; nada volvía a leer)
modelo.hilos = [];
const raizLejos = document.createElement('section');
document.body.appendChild(raizLejos);
const lejos = Lec.montar(raizLejos, { hilo: 'Lejos', maquina: '' }, () => {});
await esperar(() => raizLejos.querySelector('pre.panel'), 'sin la lista, se lee sin máquina: su pantalla');
assert.ok(!deLaApi('GET', '/api/hilos/leer').some(p => p.q.hilo === 'Lejos' && p.q.maquina), 'todavía sin máquina');
assert.ok(raizLejos.querySelector('pre.panel').textContent.includes('fin-de-la-linea'), 'la pantalla, entera (se parte, no se corta: lectura.css)');
// llega la lista: el hilo es la ventana de aquí de uno del servidor
modelo.hilos = [{ id: '@9', nombre: 'Lejos', vivo: true, activo: false, archivado: false, remoto: 'servidor' }];
modelo.cambio.fire();
await esperar(() => /Hola desde el servidor/.test(raizLejos.textContent), 'al saber la máquina, se relee de ella: su conversación');
assert.ok(deLaApi('GET', '/api/hilos/leer').some(p => p.q.hilo === 'Lejos' && p.q.maquina === 'servidor'), 'con la máquina');
assert.equal(raizLejos.querySelector('pre.panel'), null, 'y ya no su pantalla');
lejos.cerrar();

console.log('respuestas-conversacion: ok');
process.exit(0);
