// Prueba de donde parte el teléfono: elegir el mundo (src/web/partida.ts, src/componentes/partida.ts) y los pasos entre los
// mundos, la lista y el detalle (src/web/pasos.ts).
// 1. Cuándo se parte ahí, y qué espera en cada mundo.
// 2. Lo que dice cada tarjeta, y que lo escrito se escapa.
// 3. La pantalla viva, en un DOM: un toque entra una sola vez, el último queda como acento, la lista.
// 4. Los pasos, con un historial de mentira que se mueve como el del navegador: «‹» y «atrás» vuelven por donde se vino.
// 5. Su CSS: sin colores fijos ni letra de otro tamaño.
// Corre en Node: npm run prueba:partida
import { build } from 'esbuild';
import { Window } from 'happy-dom';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const carpeta = mkdtempSync(path.join(tmpdir(), 'partida-')), src = path.join(aqui, '..', 'src');
await build({ entryPoints: { web: path.join(src, 'web', 'partida.ts'), comp: path.join(src, 'componentes', 'partida.ts'), pasos: path.join(src, 'web', 'pasos.ts') },
    bundle: true, platform: 'node', format: 'cjs', outdir: carpeta, outExtension: { '.js': '.cjs' }, logLevel: 'warning' });
const w = new Window({ url: 'http://laptop.local/' });
w.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });   // «reducir movimiento»
Object.assign(globalThis, { window: w, document: w.document, localStorage: w.localStorage, HTMLElement: w.HTMLElement, matchMedia: w.matchMedia });
const { hay, esperan, recordar, recordados, Partida } = require(path.join(carpeta, 'web.cjs'));
const { partida, decirEspera } = require(path.join(carpeta, 'comp.cjs'));
const { Pasos } = require(path.join(carpeta, 'pasos.cjs'));
const espera1 = () => new Promise(r => setTimeout(r, 0));

const m = (clave, interlocutor = '') => ({ clave, nombre: clave, color: 'cian', arte: '', interlocutor });
const MUNDOS = [m('trabajo', 'oficina'), m('personal', 'hogar')];

// 1. cuándo, y qué espera
{
    assert.ok(hay(MUNDOS) && hay([m('trabajo', 'oficina'), m('personal')]));
    assert.ok(!hay([m('trabajo'), m('personal')]), 'sin interlocutores, la lista de siempre');
    assert.ok(!hay([m('trabajo', 'oficina')]) && !hay([]), 'con uno solo no hay qué elegir');
    const h = (mundo, ...por) => ({ mundo, bandeja: { estado: por.length ? 'espera' : 'quieto', por } });
    const hilos = [h('trabajo', 'respuesta'), h('trabajo', 'respuesta', 'escrito'), h('trabajo', 'permiso'), h('trabajo', 'pregunta', 'respuesta'), h('trabajo'),
        h('trabajo', 'decision'), h('trabajo', 'escrito'), h('personal', 'respuesta'), h('', 'confiar')];
    const decisiones = [{ mundo: 'trabajo' }, { mundo: 'personal' }, { mundo: 'personal' }, {}];
    assert.deepEqual(esperan('trabajo', hilos, decisiones), { respuestas: 2, preguntas: 3, decisiones: 2 },
        'cada hilo una vez; la decisión de un hilo, solo entre las decisiones; lo sin clasificar, en todos');
    assert.deepEqual(esperan('personal', hilos, decisiones), { respuestas: 1, preguntas: 1, decisiones: 3 });
}

// 2. lo que dice
{
    assert.equal(decirEspera(undefined), '', 'sin saberlo no se dice que nada espera');
    assert.equal(decirEspera({ respuestas: 0, preguntas: 0, decisiones: 0 }), 'nada te espera');
    assert.equal(decirEspera({ respuestas: 1, preguntas: 2, decisiones: 1 }), '1 respuesta, 2 preguntas, 1 decisión');
    const html = partida([{ mundo: { ...m('a'), nombre: '<b>' }, con: 'O&H', ultimo: true }, { mundo: m('b'), con: '', espera: { respuestas: 0, preguntas: 0, decisiones: 0 } }]);
    assert.ok(html.includes('&lt;b&gt;') && html.includes('O&amp;H') && !html.includes('<b>'));
    assert.equal((html.match(/nada te espera<\/span>/g) ?? []).length, 1, 'solo la que ya se sabe');
    assert.equal((html.match(/mt-tarjeta puesto/g) ?? []).length, 1, 'el último, un acento');
}

// 3. la pantalla viva
{
    w.document.body.innerHTML = '<main id="partida"></main>';
    const el = w.document.getElementById('partida'), entro = [];
    let listo, listas = 0;
    const p = new Partida(el, { mundos: () => MUNDOS, nombre: c => ({ oficina: 'Oficina' })[c] ?? '', espera: () => undefined,
        entrar: c => { entro.push(c); return new Promise(r => { listo = r; }); }, aLista: () => { listas++; }, puesto: () => 'personal' });
    p.pintar();
    assert.deepEqual([...el.querySelectorAll('.pt-con')].map(x => x.textContent), ['Oficina', 'hogar'], 'sin saber su nombre, su carpeta');
    assert.equal(el.querySelector('.puesto'), null, 'la primera vez, ninguno');
    const toca = s => el.querySelector(s).click();
    toca('[data-mundo="personal"] .mt-nombre'); toca('[data-mundo="trabajo"]');
    assert.deepEqual(entro, ['personal'], 'mientras abre, otro toque no entra a otro');
    await new Promise(r => setTimeout(r, 180));
    assert.match(el.querySelector('[data-mundo="personal"]').textContent, /abriendo/, 'si demora, lo dice');
    listo(); await espera1();
    assert.doesNotMatch(el.textContent, /abriendo/);
    assert.equal(el.querySelector('.puesto').dataset.mundo, 'personal');
    assert.equal(el.querySelector('[data-lista]').textContent.trim().slice(1), 'hilos de personal', 'la lista dice de qué mundo es');
    toca('[data-lista]'); assert.equal(listas, 1);
    const antes = el.firstChild; p.pintar(); assert.equal(el.firstChild, antes, 'sin cambios no se vuelve a pintar');
    assert.deepEqual(recordados(), []); recordar(MUNDOS); assert.deepEqual(recordados(), MUNDOS);
    w.localStorage.setItem('telar.partida.mundos', '{'); assert.deepEqual(recordados(), []);
}

// 4. los pasos
{
    /** Un teléfono: el historial (con lo que se deshace adelante) y lo que se ve; `ver` es lo que hace la página. */
    const telefono = (raiz, parte = raiz) => {
        const t = { raiz, ve: parte, entradas: [null], i: 0 };
        const mover = n => { const j = t.i + n; if (j < 0 || j >= t.entradas.length) { t.salio = j < 0; return; } t.i = j; t.pasos.movido(); t.pasos.cambio(); };
        t.pasos = new Pasos({ lado: () => t.ve, poner: l => { t.ve = l; }, raiz: () => t.raiz, historia: {
            get state() { return t.entradas[t.i]; }, back: () => mover(-1), go: mover,
            pushState: s => { t.entradas = [...t.entradas.slice(0, t.i + 1), s]; t.i++; }, replaceState: s => { t.entradas[t.i] = s; } } });
        t.ver = l => { t.ve = l; t.pasos.cambio(); return t; };
        t.atras = () => { mover(-1); return t.ve; };
        t.volver = () => { t.pasos.volver(); t.pasos.cambio(); return t.ve; };
        return t;
    };
    let t = telefono('mundos');
    assert.equal(t.pasos.atras(), undefined, 'donde se empieza no hay «‹»');
    t.ver('detalle'); assert.equal(t.pasos.atras(), 'mundos'); assert.equal(t.volver(), 'mundos', 'del interlocutor, a los mundos');
    t.ver('lista').ver('detalle'); assert.equal(t.pasos.atras(), 'lista', 'de un hilo de la lista, a la lista');
    assert.equal(t.atras(), 'lista'); assert.equal(t.pasos.atras(), 'mundos'); assert.equal(t.atras(), 'mundos');
    t.atras(); assert.ok(t.salio, 'y ahí «atrás» sale, como siempre');
    // el mundo de la banda, desde un hilo de la lista: a los mundos de una vez, sin pasos de más
    t = telefono('mundos'); t.ver('lista').ver('detalle').ver('mundos');
    assert.equal(t.ve, 'mundos'); assert.equal(t.i, 0); assert.equal(t.pasos.atras(), undefined);
    // de un hilo a otro no es un paso
    t = telefono('lista'); t.ver('detalle').ver('detalle'); assert.equal(t.i, 1); assert.equal(t.volver(), 'lista'); assert.equal(t.pasos.atras(), undefined, 'sin mundos, como antes');
    // abierta en un hilo (`?abrir=hilo:…`)
    t = telefono('mundos', 'detalle'); t.pasos.cambio(); assert.equal(t.volver(), 'mundos');
    // los mundos llegan después de estar en la lista
    t = telefono('lista'); t.raiz = 'mundos'; t.ver('mundos'); assert.equal(t.i, 0); assert.equal(t.pasos.atras(), undefined);
    // la dirección se abre de nuevo sobre los pasos de antes: se empieza de cero
    t = telefono('mundos'); t.ver('detalle'); t.ve = 'mundos'; t.pasos.empezar(); t.pasos.cambio();
    assert.equal(t.pasos.atras(), undefined); t.ver('detalle'); assert.equal(t.volver(), 'mundos');
}

// 5. el CSS
{
    const css = readFileSync(path.join(aqui, '..', 'media', 'css', 'mundos.css'), 'utf8');
    const suyo = css.slice(css.indexOf('donde parte el teléfono'), css.indexOf('la ventana de modos ──'));
    assert.doesNotMatch(suyo, /#[0-9a-f]{3,8}\b(?! \{)|rgb\(|font-size|border-radius: [^0]/i);
    assert.match(suyo, /min-block-size: var\(--barra-tactil-alto\)/, 'la lista, del alto táctil');
}
await w.happyDOM.close();
console.log('prueba:partida ok');
