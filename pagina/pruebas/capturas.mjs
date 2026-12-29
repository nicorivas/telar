// Prueba de las capturas que un agente le muestra a la persona (src/web/capturas.ts), de la imagen a toda la pantalla
// (src/web/imagen-grande.ts, y sus cuentas, src/web/encuadre.ts) y de una imagen en el visor de archivos
// (src/web/carpeta.ts). La vista dice qué se mira (título, pie, número) y la imagen va con sus medidas; un clic la abre
// grande, con la ventana de verdad (web/ventana.ts); se pasa de una a otra con ← →, los botones y deslizando; un toque la
// lleva a su tamaño real y de vuelta. Corre en Node, con un DOM (happy-dom): npm run prueba:capturas
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const require = createRequire(import.meta.url);
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

const MENTIRAS = {
    [path.join(src, 'modelo.ts')]: 'export const modelo = { aqui: "laptop", porNombre: () => undefined };',
    [path.join(src, 'cli.ts')]: 'export const objeto = (d, t) => globalThis.pedido("objeto", d, t); export const objetosDe = t => globalThis.pedido("lista", t);',
    [path.join(src, 'web', 'ui.ts')]: 'export const abrirDireccion = d => { globalThis.abiertas.push(d); }; export function estado() {} export async function aviso() {} export async function menu() {}',
    [path.join(src, 'web', 'barra-unica.ts')]: 'export const encima = () => () => {}; export const alDia = () => {};',
    [path.join(src, 'web', 'vistas-hilo.ts')]: 'export const teclaParaLaVista = () => !document.querySelector("dialog[open]");',
};
const mentira = { name: 'mentira', setup(b) {
    b.onResolve({ filter: /^\.\.?\// }, a => {
        const p = path.join(a.resolveDir, a.path) + '.ts';
        return MENTIRAS[p] ? { path: p, namespace: 'mentira' } : undefined;
    });
    b.onLoad({ filter: /.*/, namespace: 'mentira' }, a => ({ contents: MENTIRAS[a.path], loader: 'js' }));
} };
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'capturas-')), 'capturas.cjs');
await build({
    stdin: { contents: "export * as capturas from './web/capturas'; export * as cuentas from './web/encuadre'; export * as grande from './web/imagen-grande'; export * as carpeta from './web/carpeta';",
        resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning', plugins: [mentira],
});

const w = new Window({ url: 'https://telar.ejemplo/', width: 1000, height: 800 });
Object.assign(globalThis, { window: w, document: w.document, location: w.location, HTMLElement: w.HTMLElement, Element: w.Element, Node: w.Node,
    localStorage: w.localStorage, Image: w.Image, innerWidth: 1000, innerHeight: 800, abiertas: [],
    ResizeObserver: class { observe() {} disconnect() {} } });
// la caja de la imagen mide 1000 × 700, y capturar un puntero no hace nada
Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get: () => 1000 });
Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get: () => 700 });
w.HTMLElement.prototype.setPointerCapture = () => {};
w.HTMLElement.prototype.scrollIntoView = function () { globalThis.aLaVista = this; };
const { capturas, cuentas, carpeta } = require(salida);
const listo = () => new Promise(r => setTimeout(r, 5));

// ── las cuentas ──
const caja = { ancho: 1000, alto: 700 }, grande = { ancho: 2000, alto: 1000 }, chica = { ancho: 100, alto: 100 };
assert.deepEqual(cuentas.alAbrir(grande, caja), { escala: .5, x: 0, y: 100 }, 'entera, al medio');
assert.deepEqual(cuentas.alAbrir(chica, caja), { escala: 1, x: 450, y: 300 }, 'una chica no se agranda');
const real = cuentas.alternar(cuentas.alAbrir(grande, caja), { x: 250, y: 350 }, grande, caja);
assert.equal(real.escala, 1, 'un toque: su tamaño real');
assert.equal((250 - real.x) / real.escala, 500, 'lo que se tocó queda bajo el dedo');
assert.deepEqual(cuentas.alternar(real, { x: 0, y: 0 }, grande, caja), cuentas.alAbrir(grande, caja), 'otro toque: entera');
assert.equal(cuentas.alternar(cuentas.alAbrir(chica, caja), { x: 500, y: 350 }, chica, caja).escala, 2, 'una que entera ya es su tamaño real, al doble');
const lejos = cuentas.acotar({ escala: 1, x: 900, y: -5000 }, grande, caja);
assert.deepEqual([lejos.x, lejos.y], [0, -300], 'corrida, no deja huecos en los bordes');
assert.equal(cuentas.escalar(real, .01, { x: 0, y: 0 }, grande, caja).escala, .5, 'nunca más chica que entera');
assert.equal(cuentas.escalar(real, 99, { x: 0, y: 0 }, grande, caja).escala, 4, 'ni más grande que el tope');
assert.deepEqual([cuentas.gesto(-80, 10), cuentas.gesto(80, 10), cuentas.gesto(5, 120), cuentas.gesto(20, 20), cuentas.gesto(0, -200)],
    ['despues', 'antes', 'cerrar', '', '']);

// ── la vista ──
const ID = '20261228-abc123', DIR = `capturas:${ID}`;
const objeto = { direccion: DIR, tipo: 'capturas', id: ID, titulo: 'La barra <nueva>', enlaces: ['hilo:Faro%20chico'],
    campos: { cuando: '2026-12-28T09:12:00', hilo: 'Faro chico', dias: 30, imagenes: [
        { n: 1, pie: 'Antes: dos filas', nombre: 'a.png', ancho: 2000, alto: 1000, url: `/capturas/${ID}/1` },
        { n: 2, pie: '', nombre: 'b"x.png', ancho: 390, alto: 844, url: `/capturas/${ID}/2` },
        { n: 3, pie: 'Después', nombre: 'c.png', url: `/capturas/${ID}/3` }] } };
let pedidos = [];
globalThis.pedido = async (que, x, tope) => { pedidos.push([que, x, tope]); return que === 'lista' ? { datos: { objetos: [objeto] } } : { datos: objeto }; };
const el = w.document.createElement('section');
w.document.body.appendChild(el);
let vueltas = 0;
await capturas.montar(el, DIR, { nombre: 'dashboard', ir: () => { vueltas++; } });
assert.equal(el.querySelector('h1').textContent, 'La barra <nueva>');
assert.equal(el.querySelector('.donde').textContent, '3 capturas · de Faro chico · 28-dic 09:12 · se borran el 27-ene');
assert.deepEqual([...el.querySelectorAll('figcaption')].map(x => x.textContent), ['1 Antes: dos filas', '2 b"x.png', '3 Después']);
const imgs = [...el.querySelectorAll('.captura img')];
assert.deepEqual(imgs.map(x => x.getAttribute('src')), [1, 2, 3].map(n => `/api/capturas/${ID}/${n}`));
assert.deepEqual(imgs.map(x => x.getAttribute('width')), ['2000', '390', null], 'con sus medidas, si se saben');
assert.ok(pedidos[0][2] > 20000, 'traerlas de otra máquina toma lo suyo');
el.querySelector('.donde a').click();
assert.deepEqual(globalThis.abiertas, ['hilo:Faro%20chico']);
await capturas.montar(el, DIR, null);
assert.equal(pedidos.length, 1, 'volver a las mismas no las pide de nuevo');

// ── una, grande ──
const d = () => w.document.querySelector('dialog.ventana-imagen');
const cual = () => d().querySelector('.ig-imagen').getAttribute('src').slice(-1);
const escala = () => Number(/scale\(([\d.]+)\)/.exec(d().querySelector('.ig-imagen').style.transform)[1]);
const tecla = key => d().querySelector('.ig-caja').dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
el.querySelectorAll('.captura')[0].click();
await listo();
assert.ok(d(), 'un clic la abre');
assert.deepEqual([d().querySelector('.ig-pie').textContent, d().querySelector('.ig-cual').textContent, escala()], ['Antes: dos filas', '1 de 3', .5]);
assert.ok(d().querySelector('[data-ig="antes"]').disabled, 'en la primera no hay anterior');
let afuera = 0;
w.document.body.addEventListener('keydown', () => { afuera++; });
tecla('ArrowRight');
assert.deepEqual([cual(), d().querySelector('.ig-pie').textContent], ['2', 'b"x.png']);
tecla('t');
assert.equal(afuera, 0, 'las teclas no siguen a la página: en el dashboard son atajos');
d().querySelector('[data-ig="despues"]').click();
assert.equal(cual(), '3');
tecla('ArrowRight');
assert.equal(cual(), '3', 'en la última se queda');

let reloj = 1000;
const puntero = (tipo, x, y, id = 1) => {
    const e = new w.PointerEvent(tipo, { pointerId: id, clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true });
    Object.defineProperty(e, 'timeStamp', { value: reloj += 20 });
    d().querySelector('.ig-caja').dispatchEvent(e);
};
const deslizar = (x0, y0, x1, y1) => { puntero('pointerdown', x0, y0); puntero('pointermove', (x0 + x1) / 2, (y0 + y1) / 2); puntero('pointermove', x1, y1); puntero('pointerup', x1, y1); };
deslizar(300, 300, 500, 310);
deslizar(300, 300, 500, 310);
assert.equal(cual(), '1', 'deslizar a la derecha: las anteriores');
puntero('pointerdown', 250, 350); puntero('pointerup', 250, 350);
assert.equal(escala(), 1, 'un toque: su tamaño real');
deslizar(600, 300, 300, 300);
assert.equal(cual(), '1', 'acercada, el dedo la corre y no la cambia');
puntero('pointerdown', 250, 350); puntero('pointerup', 250, 350);
assert.equal(escala(), .5, 'y otro toque, entera');
puntero('pointerdown', 400, 300, 1); puntero('pointerdown', 600, 300, 2); puntero('pointermove', 800, 300, 2);
puntero('pointerup', 400, 300, 1); puntero('pointerup', 800, 300, 2);
assert.equal(escala(), 1, 'pellizcar la acerca lo que se abren los dedos');
tecla('ArrowRight');
d().querySelector('.ig-imagen').dispatchEvent(new w.Event('error'));
assert.equal(d().querySelector('.ig-dice').textContent, 'no llegó la imagen');
tecla('Escape');
await listo();
assert.equal(d(), null, '⎋ la cierra');
assert.equal(globalThis.aLaVista?.dataset.i, '1', 'y queda a la vista la que se miraba');
assert.equal(vueltas, 0, 'ese ⎋ no sale además de las capturas');
el.querySelectorAll('.captura')[0].click();
await listo();
deslizar(300, 100, 310, 300);
await listo();
assert.equal(d(), null, 'deslizar hacia abajo también');

// ── las que no están, y ⌘K ──
globalThis.pedido = async () => ({ error: 'capturas:x no está en esta máquina · se borran solas a los 30 días' });
await capturas.montar(el, 'capturas:20261101-abc123', { nombre: 'dashboard', ir: () => {} });
assert.match(el.textContent, /no están esas capturas.*se borran solas a los 30 días/s);
globalThis.pedido = async () => ({ datos: { objetos: [objeto] } });
const [r] = await capturas.fuente.resultados('');
assert.deepEqual([r.titulo, r.detalle], ['La barra <nueva>', 'Faro chico · 28-dic']);
assert.ok(r.claves.includes(DIR), 'se halla también por su dirección');

// ── una imagen en el visor de archivos ──
const visor = w.document.createElement('div');
visor.innerHTML = carpeta.ESQUELETO;
w.document.body.appendChild(visor);
const v = visor.querySelector('.v-documento');
const ver = async doc => {
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ hilo: '', titulo: 'foto.png', archivos: [], markdown: '', texto: '', descarga: '', ...doc }) });
    await carpeta.montar(v, '', doc.archivo, x => x);
};
await ver({ archivo: 'servidor:fotos/una foto.png', imagen: 'servidor:/r/una foto.png', maquina: 'servidor' });
assert.equal(v.querySelector('.doc-imagen img').getAttribute('src'), '/api/archivos/bajar?ruta=servidor%3A%2Fr%2Funa%20foto.png&ver=1');
assert.ok(v.querySelector('a[download]'), 'y se puede bajar');
v.querySelector('.doc-imagen').click();
await listo();
assert.ok(d(), 'un clic la abre a toda la pantalla');
assert.equal(d().querySelector('.ig-cual'), null, 'una sola: sin cuál ni siguiente');
tecla('Escape');

console.log('capturas: la vista, la imagen grande, sus cuentas y el visor, bien');
process.exit(0);
