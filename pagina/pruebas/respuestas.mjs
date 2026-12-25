// Prueba de comentar las respuestas de un agente (web/respuestas.ts, con la capa de web/comentarios.ts): en la lectura de
// un hilo (web/lectura.ts) se selecciona un tramo de la respuesta, la tecla c abre la caja en la hoja «comentarios» de la
// barra del hilo (web/lado.ts), ⌘⏎ lo guarda; el tramo queda marcado con su número, y la hoja dice que va con el próximo
// mensaje. Con un DOM (happy-dom) y una API de mentira que guarda en memoria (nada sale; la conversación es de juguete):
//
// · la respuesta se dibuja con las líneas de su fuente (web/fuente.ts), y el pie dice cómo se comenta; la hoja
//   «comentarios» está siempre, y vacía dice en una línea cómo se comenta aquí;
// · c con algo seleccionado: la barra se abre en «comentarios» con la caja arriba y lo seleccionado marcado; lo que se
//   manda dice de qué conversación y qué respuesta es, y dónde está el tramo en su texto (el de telar.respuestas);
// · guardado: en el texto, su fondo y su número «1»; en la hoja, «va con tu próximo mensaje»; la pestaña, «comentarios 1»
//   en el de cuidado;
// · se edita y se borra mientras no se entrega; entregado, tenue, con cuándo, sin editar, y la pestaña ya no pide;
// · un clic en uno de otra respuesta lleva la lectura a esa respuesta y a su tramo; con el hilo en otra vista que no
//   comenta (la terminal), abre la conversación;
// · ⎋ cierra primero lo abierto en la barra, y después vuelve a la terminal;
// · sin el gancho de telar, la hoja dice cómo los lee su agente;
// · borrados todos, la hoja sigue, vacía;
// · en el teléfono no se comenta (no está la barra): ni el pie lo ofrece ni c hace nada.
//
// La conversación (⌥C), la terminal, una respuesta larga y los avisos del arnés: pruebas/respuestas-conversacion.mjs.
//
// Corre en Node: npm run prueba:respuestas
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'respuestas-')), 'respuestas.cjs');

const w = new Window({ url: 'http://localhost/', width: 1440, height: 900 });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'Node', 'NodeFilter', 'Event',
    'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'CustomEvent', 'getComputedStyle', 'requestAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'FocusEvent', 'location'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.getSelection = () => w.getSelection();
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
w.HTMLElement.prototype.scrollIntoView = function () {};
const dormir = ms => new Promise(r => setTimeout(r, ms));

// ── la conversación de juguete: dos respuestas; la segunda, una lista de tres caminos ──
const CONV = 'aaaaaaaa-1111-2222-3333-444444444444';
const LISTA = 'Te propongo tres caminos:\n\n1. Guardarlo en una base.\n2. Un archivo por hilo.\n3. Dejarlo en el navegador.';
const PRIMERA = 'Listo: quedó el borrador en la carpeta.';
const TURNOS = [
    [{ quien: 'usuario', id: 'u-1', texto: 'arma el borrador' }, { quien: 'agente', id: 'm-1', texto: PRIMERA }],
    [{ quien: 'usuario', id: 'u-2', texto: '¿dónde guardo esto?' }, { quien: 'herramienta', id: 'x-1', texto: 'Read' }, { quien: 'agente', id: 'm-2', texto: LISTA }],
];
const TEXTOS = { 'm-1': PRIMERA, 'm-2': LISTA };

// ── la API de mentira: los comentarios del hilo, en memoria, como los da telar.respuestas ──
const pedidos = [];
let guardados = [];
let gancho = true;
let n = 0;
const fila = c => ({ id: c.id, estado: c.entregado ? 'resuelto' : 'abierto', cita: c.cita, antes: '', despues: '', creado: '2026-12-01T10:05:00Z',
    anclado: true, metodo: 'exacto', confianza: 1, linea: null, linea_fin: null, inicio: c.inicio, fin: c.fin, actual: c.cita,
    comentarios: [{ id: 'c1', autor: 'tú', cuerpo: c.cuerpo, fecha: '2026-12-01T10:05:00Z' }], conversacion: CONV,
    respuesta: { id: c.respuesta, inicio: TEXTOS[c.respuesta].slice(0, 40), pregunta: '', hora: '', numero: c.respuesta === 'm-1' ? 1 : 2, total: 2, hallada: true, actual: true },
    entregado: c.entregado ?? '', en_camino: false });
const vista = () => ({ hilo: 'Faro', maquina: '', conversacion: CONV, autor: 'tú', gancho, hilos: guardados.map(fila), hecho: '' });
globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url), 'http://localhost');
    const metodo = init.method ?? 'GET';
    const cuerpo = init.body ? JSON.parse(init.body) : undefined;
    pedidos.push({ metodo, ruta: u.pathname, cuerpo, q: Object.fromEntries(u.searchParams) });
    const json = (d, status = 200) => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d) });
    if (u.pathname === '/api/hilos/leer') return json({ hilo: 'Faro', fuente: 'conversacion', conversacion: CONV, origen: 'registro', total_turnos: 2, turnos: TURNOS, recortado: false });
    if (u.pathname === '/api/hilos/comentarios' && metodo === 'GET') return json(vista());
    if (u.pathname === '/api/hilos/comentarios' && metodo === 'POST') {
        if (cuerpo.accion === 'comentar') {
            guardados.push({ id: `${CONV}:h${++n}`, respuesta: cuerpo.respuesta, inicio: cuerpo.inicio, fin: cuerpo.fin, cita: cuerpo.cita, cuerpo: cuerpo.texto });
            return json({ ...vista(), hecho: 'comentado' });
        }
        const c = guardados.find(x => x.id === cuerpo.id);
        if (!c) return json({ detail: 'no está' }, 404);
        if (cuerpo.accion === 'editar') { if (c.entregado) return json({ detail: 'ya se entregó' }, 409); c.cuerpo = cuerpo.texto; }
        if (cuerpo.accion === 'borrar') guardados = guardados.filter(x => x !== c);
        return json({ ...vista(), hecho: cuerpo.accion });
    }
    return json({ detail: 'aquí no' }, 404);
};

await build({
    stdin: { contents: `export * as R from './web/respuestas'; export * as L from './web/lado'; export * as Lec from './web/lectura';
        export * as PW from './web/pestanas'; export { modelo } from './modelo';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'error', loader: { '.css': 'text' },
});
const { R, L, Lec, PW } = require(outfile);
const tecla = (el, key, o = {}) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o }));
const clic = (el, o = {}) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, ...o }));
const deLaApi = (metodo, ruta) => pedidos.filter(p => p.metodo === metodo && p.ruta === ruta);
const esperar = async (f, que) => { for (let i = 0; i < 100 && !f(); i++) await dormir(10); assert.ok(f(), que); };

// la barra de la derecha de verdad (web/lado.ts), con su hoja de comentarios
const barra = document.createElement('aside');
barra.id = 'lado';
document.body.appendChild(barra);
PW.atender(document);
L.montar();
const hoja = barra.querySelector('.lado-comentarios');
const pestana = v => barra.querySelector(`.lado-cabeza .pestana[data-valor="${v}"]`);

// la lectura de verdad, en su sección
const raiz = document.createElement('section');
document.body.appendChild(raiz);
let volvio = 0;
await L.mostrar('Faro', true);
const lectura = Lec.montar(raiz, { hilo: 'Faro', maquina: '' }, () => { volvio++; });
await esperar(() => raiz.querySelector('.respuesta'), 'la lectura dibuja la respuesta');
const texto = () => raiz.querySelector('.respuesta');

// ── 1. la respuesta, con las líneas de su fuente; el pie dice cómo se comenta; la hoja, vacía, también ──
assert.ok(texto().querySelector('[data-src]'), 'la respuesta lleva las líneas de su fuente (web/fuente.ts)');
assert.match(raiz.querySelector('.pie-lectura').textContent, /respuesta 2 de 2.*selecciona y c: comentar/);
assert.ok(pestana('comentarios') !== null, 'sin comentarios, la hoja está igual');
assert.match(hoja.querySelector('.coment-vacia')?.textContent ?? '', /^Ninguno todavía\. Selecciona un tramo de la respuesta y aprieta «comentar»/,
    'vacía, dice cómo se comenta en la lectura');
assert.ok(!hoja.querySelector('[data-resp="conv"]'), 'y aquí se puede: sin botón a otra vista');

// ── 2. seleccionar el segundo punto y c: la caja, arriba, en «comentarios»; lo seleccionado, marcado ──
function seleccionar(t) {
    const nodo = [...texto().querySelectorAll('li, p')].find(x => x.textContent.includes(t)).firstChild;
    const i = nodo.textContent.indexOf(t);
    const r = document.createRange();
    r.setStart(nodo, i); r.setEnd(nodo, i + t.length);
    w.getSelection().removeAllRanges(); w.getSelection().addRange(r);
}
seleccionar('Un archivo por hilo.');
tecla(document.body, 'c');
await esperar(() => hoja.querySelector('.coment-tarjeta.nuevo'), 'c abre la caja');
assert.ok(!hoja.hidden && pestana('comentarios')?.classList.contains('si'), 'la barra, en «comentarios»');
assert.match(hoja.querySelector('.coment-tarjeta.nuevo .coment-cita').textContent, /Un archivo por hilo\./);
assert.ok(texto().querySelector('mark.coment.nuevo'), 'lo seleccionado, marcado en el texto');
const campo = hoja.querySelector('.coment-tarjeta.nuevo textarea');
assert.equal(document.activeElement, campo, 'el foco, en la caja');
assert.match(campo.placeholder, /próximo mensaje/);

// ⌘⏎ lo guarda: de qué conversación y qué respuesta, y dónde está el tramo en su texto
campo.value = 'esto no, prefiero lo otro';
tecla(campo, 'Enter', { metaKey: true });
await esperar(() => deLaApi('POST', '/api/hilos/comentarios').length === 1, '⌘⏎ lo manda');
const p = deLaApi('POST', '/api/hilos/comentarios')[0].cuerpo;
const i = LISTA.indexOf('Un archivo por hilo.');
assert.deepEqual([p.hilo, p.maquina, p.accion, p.conversacion, p.respuesta, p.texto, p.inicio, p.fin, p.cita],
    ['Faro', '', 'comentar', CONV, 'm-2', 'esto no, prefiero lo otro', i, i + 'Un archivo por hilo.'.length, 'Un archivo por hilo.']);

// ── 3. guardado: marcado con su número; en la hoja, que va con el próximo mensaje; la pestaña lo cuenta en el de cuidado ──
await esperar(() => texto().querySelector('mark.coment.abierto'), 'marcado');
assert.equal(texto().querySelector('sup.coment-n').textContent, '1');
// (la marca termina en la última letra, como en el visor: el punto queda afuera)
assert.equal([...texto().querySelectorAll('mark.coment.abierto')].map(m => m.textContent).join(''), 'Un archivo por hilo');
const filaDe = k => hoja.querySelectorAll('.coment-fila')[k];
assert.match(filaDe(0).querySelector('.coment-estado').textContent, /va con tu próximo mensaje/);
assert.match(filaDe(0).textContent, /respuesta 2/);
assert.match(filaDe(0).querySelector('.coment-respuesta').textContent, /Te propongo tres caminos/);
assert.equal(pestana('comentarios').querySelector('.pestana-cuenta').textContent, '1');
assert.ok(pestana('comentarios').querySelector('.pestana-cuenta').classList.contains('atencion'), 'sin entregar: la cuenta en el de cuidado');

// ── 4. abierto, se edita (no se responde ni se resuelve); ⎋ lo cierra antes de volver a la terminal ──
clic(texto().querySelector('sup.coment-n'));
await esperar(() => hoja.querySelector('.coment-fila.activa'), 'un clic en el número lo abre');
assert.ok(hoja.querySelector('[data-coment="editar"]') && hoja.querySelector('[data-coment="borrar"]'), 'se edita y se borra');
assert.equal(hoja.querySelector('[data-coment="resolver"], [data-coment="responder"]'), null, 'no se responde ni se resuelve');
document.activeElement?.blur?.();
tecla(document.body, 'Escape');
assert.equal(hoja.querySelector('.coment-fila.activa'), null, '⎋ cierra lo abierto');
assert.equal(volvio, 0, 'y no vuelve a la terminal');
tecla(document.body, 'Escape');
assert.equal(volvio, 1, 'la segunda ⎋ vuelve a la terminal');

// ── 5. entregado: tenue, con cuándo, sin editar; la pestaña ya no pide ──
guardados[0].entregado = '2026-12-01T10:12:00Z';
await L.mostrar('Faro', true, true);
await esperar(() => /entregado/.test(filaDe(0)?.querySelector('.coment-estado')?.textContent ?? ''), 'se ve entregado');
assert.ok(filaDe(0).classList.contains('resuelto'), 'tenue, como lo resuelto');
assert.ok(!pestana('comentarios').querySelector('.pestana-cuenta').classList.contains('atencion'), 'entregado, la cuenta tenue');
clic(filaDe(0));
await esperar(() => hoja.querySelector('.coment-fila.activa'), 'se abre');
assert.equal(hoja.querySelector('[data-coment="editar"]'), null, 'entregado ya no se edita');
assert.ok(hoja.querySelector('[data-coment="borrar"]'), 'pero se borra de la lista');
tecla(document.body, 'Escape');

// ── 6. uno de otra respuesta: un clic lleva la lectura a esa respuesta y a su tramo ──
guardados.push({ id: `${CONV}:h9`, respuesta: 'm-1', inicio: PRIMERA.indexOf('el borrador'), fin: PRIMERA.indexOf('el borrador') + 11, cita: 'el borrador', cuerpo: 'en la carpeta del proyecto' });
await L.mostrar('Faro', true, true);
await esperar(() => hoja.querySelectorAll('.coment-fila').length === 2, 'llega el otro');
const otro = [...hoja.querySelectorAll('.coment-fila')].find(f => /respuesta 1/.test(f.textContent));
clic(otro);
await esperar(() => /respuesta 1 de 2/.test(raiz.querySelector('.pie-lectura').textContent), 'la lectura va a su respuesta');
await esperar(() => texto().querySelector('mark.coment'), 'con su tramo marcado');
assert.equal([...texto().querySelectorAll('mark.coment')].map(m => m.textContent).join(''), 'el borrador');
assert.ok(hoja.querySelector('.coment-fila.activa'), 'y abierto en la barra');
tecla(document.body, 'Escape');

// con la lectura escondida y sin otra vista que comente: un clic pide la conversación (lo que hace app.ts); aquí no hay,
// y la conversación, que no está, pasa a la lectura, que va a su respuesta y su tramo
const abiertas = [];
R.alAbrirVista(v => { abiertas.push(v); if (v === 'lectura') { raiz.hidden = false; lectura.mostrada(); } else R.avisar('Faro', ''); });
raiz.hidden = true;
R.avisar('Faro', '');
clic([...hoja.querySelectorAll('.coment-fila')].find(f => /respuesta 2/.test(f.textContent)));
assert.deepEqual(abiertas, ['conv'], 'desde fuera de las vistas que comentan, a la conversación');
raiz.hidden = false; lectura.mostrada();
await esperar(() => /respuesta 2 de 2/.test(raiz.querySelector('.pie-lectura').textContent), 'en la lectura, su respuesta');
await esperar(() => hoja.querySelector('.coment-fila.activa'), 'y lo abre en la barra');
tecla(document.body, 'Escape');

// ── 7. sin el gancho de telar, la hoja dice cómo los lee su agente ──
gancho = false;
await L.mostrar('Faro', true, true);
await esperar(() => !hoja.querySelector('.coment-aviso').hidden, 'el aviso');
assert.match(hoja.querySelector('.coment-aviso').textContent, /telar hilo comentarios --leer/);

// ── 8. borrar: se va de la lista; sin ninguno, la hoja sigue, vacía ──
for (const f of [...hoja.querySelectorAll('.coment-fila')]) {
    clic(hoja.querySelector(`.coment-fila[data-hilo="${CSS.escape(f.dataset.hilo)}"]`));
    await esperar(() => hoja.querySelector('.coment-fila.activa [data-coment="borrar"]'), 'su borrar');
    clic(hoja.querySelector('.coment-fila.activa [data-coment="borrar"]'));
    // la confirmación de la casa
    await dormir(20);
    const d = [...document.querySelectorAll('dialog')].at(-1);
    const b = d && [...d.querySelectorAll('button')].find(x => /borrar/i.test(x.textContent));
    if (b) clic(b);
    await dormir(30);
}
await esperar(() => guardados.length === 0, 'borrados');
await esperar(() => hoja.querySelector('.coment-vacia'), 'sin ninguno, la hoja vacía');
assert.ok(pestana('comentarios') !== null, 'y la pestaña sigue');

// ── 9. en el teléfono no se comenta: el pie no lo ofrece, c no hace nada ──
document.body.classList.add('angosto');
lectura.cerrar();
raiz.innerHTML = '';
const enTelefono = Lec.montar(raiz, { hilo: 'Faro', maquina: '' }, () => {});
await esperar(() => raiz.querySelector('.respuesta'), 'la lectura en el teléfono');
assert.ok(!/comentar/.test(raiz.querySelector('.pie-lectura').textContent), 'el pie, sin comentar');
const antes = deLaApi('POST', '/api/hilos/comentarios').length;
seleccionar('Guardarlo en una base.');
tecla(document.body, 'c');
await dormir(20);
assert.equal(hoja.querySelector('.coment-tarjeta.nuevo'), null, 'c no abre nada');
assert.equal(deLaApi('POST', '/api/hilos/comentarios').length, antes);

enTelefono.cerrar();
console.log('respuestas: ok');
process.exit(0);
