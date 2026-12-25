// Prueba de las notas del hilo que se ve (web/notas-hilo.ts): lo que conviene recordar de su conversación, de la persona o
// de un hilo o un agente, en su pestaña «notas» de la barra de la derecha (web/lado.ts). Con un DOM (happy-dom) y una API de
// mentira que guarda en memoria lo que le piden (nada sale; todas las notas son de juguete):
//
// · «notas» es una pestaña más de la barra (con ficha, códigos y contexto): su ícono y cuántas a la vista; abrirla muestra
//   la lista y la caja; ⌥B la abre desde otra hoja (o con la barra plegada) con el foco en la caja; si no cabe, va al «⋯»;
// · la lista: por día, cada nota en su tarjeta con el texto entero (sus líneas), quién la dejó por su ícono y su color
//   (nunca por el tamaño), cuándo, el reloj de una en espera, sus cuatro acciones, y arriba, plegadas, las mandadas;
// · las de un hilo o un agente llegan nuevas: el punto violeta en la pestaña mientras no se ven; al verlas, telar lo sabe
//   y aquí siguen marcadas;
// · escribir guarda solo (una nueva, después la misma con su id), sin repetirla en la lista hasta anotarla (⏎); ⇧⏎ no;
// · ⌥⏎ la deja en la entrada de su hilo sin ⏎ y ⌘⏎ se la envía; ▷ en una nota abre el menú de la casa (dejarla,
//   enviarla; con el agente trabajando, que salga al terminar), y ⌥ o ⌘ con el clic lo hacen sin menú. Mandada, pasa a las
//   mandadas;
// · con el agente trabajando no se mezcla con su turno: desde la caja pregunta, y «esperar a que termine» la deja en espera;
// · borrar pregunta (la confirmación de la casa, ⌘⌫), y una vacía se va sin preguntar;
// · lo escrito en la caja no llega a los atajos de la página ni a la terminal (⌘K sí), y ⎋ suelta el campo;
// · la vuelta a la página (lo que guarda telar, no el navegador): otra raíz arma lo mismo con lo que la API da;
// · en el teléfono, ⌥B (o su botón) la abre en una ventana;
// · lo que dibuja marco.css (happy-dom no mide: se lee la regla): la caja es la barra de mensaje de la casa, el texto
//   guarda sus líneas, y nada distingue por el tamaño de la letra;
// · y el ensayo (`window.telar.ensayoNotas`): notas de juguete sin pedir las de verdad.
// La fila de la barra de hilos (el ícono y la cuenta, en violeta si hay nuevas), en npm run prueba:barra.
//
// Corre en Node: npm run prueba:notas-hilo
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(aqui, '..', 'src');
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'notas-hilo-')), 'notas-hilo.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'Node', 'Event',
    'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'CustomEvent', 'getComputedStyle', 'requestAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'FocusEvent', 'location'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
// el teclado de la pantalla (el teléfono): el puntero de dedo, a pedido de la prueba
let enTactil = false;
globalThis.matchMedia = m => ({ matches: m === '(pointer: coarse)' && enTactil, addEventListener() {}, removeEventListener() {}, addListener() {} });

const p2 = x => String(x).padStart(2, '0');
/** una hora local de hace `dias` días, como la escribe telar */
const iso = (dias, h, m) => {
    const d = new Date(); d.setDate(d.getDate() - dias);
    return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(h)}:${p2(m)}:00`;
};

// ── la API de mentira: las notas de cada hilo, en memoria, como las guarda telar ──
const pedidos = [];
const guardadas = { Faro: [] };
let ocupado = '';
let n = 0;
/** cuánto tarda en contestar una lectura (ms): lo que se guarda mientras tanto no lo pisa lo leído antes */
let lento = 0;
/** cuánto tarda en guardar (ms): anotar mientras se crea la anterior, y lo que se sigue escribiendo, no se pierden */
let lentoGuardar = 0;
const dormir = ms => new Promise(r => setTimeout(r, ms));
globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url), 'http://localhost');
    const metodo = init.method ?? 'GET';
    const cuerpo = init.body ? JSON.parse(init.body) : undefined;
    pedidos.push({ metodo, ruta: u.pathname, cuerpo, q: Object.fromEntries(u.searchParams) });
    const json = (d, status = 200) => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d) });
    // la ficha del agente del hilo (web/lado.ts): Faro es un agente; los códigos y el contexto, ninguno
    if (u.pathname === '/api/agentes/del-hilo') {
        if (u.searchParams.get('hilo') !== 'Faro') return json({ detail: 'no es de un agente' }, 404);
        return json({ agente: { nombre: 'Faro', clave: 'faro', carpeta: 'casa/faro', hilos: ['Faro'], problemas: [] }, aqui: true, claude_md: '' });
    }
    if (!u.pathname.startsWith('/api/hilos/notas')) return json({ detail: 'aquí no' }, 404);
    const hilo = cuerpo?.hilo ?? u.searchParams.get('hilo');
    const lista = guardadas[hilo] ??= [];
    const id = cuerpo?.id ?? u.searchParams.get('id');
    const nota = lista.find(x => x.id === id);
    if (u.pathname === '/api/hilos/notas/vistas') {
        const vistas = lista.filter(x => x.nueva).length;
        for (const x of lista) delete x.nueva;
        return json({ hilo, vistas });
    }
    if (u.pathname === '/api/hilos/notas/mandar') {
        if (!nota) return json({ detail: 'ya no está' }, 404);
        if (cuerpo.no_esperar) { delete nota.al_terminar; return json({ ...nota, al_terminar: '' }); }
        if (ocupado && !cuerpo.esperar) return json({ detail: `«${hilo}» está trabajando`, ocupado }, 409);
        if (ocupado) { nota.al_terminar = cuerpo.enviar ? 'enviar' : 'escribir'; return json({ hilo, id, como: 'en espera', al_terminar: nota.al_terminar }); }
        Object.assign(nota, { mandada: iso(0, 12, 0), como: cuerpo.enviar ? 'enviado' : 'escrito' });
        delete nota.al_terminar;
        return json({ hilo, id, como: nota.como });
    }
    if (metodo === 'GET') { const foto = { hilo, notas: lista.map(x => ({ ...x })), ocupado }; if (lento) await dormir(lento); return json(foto); }
    if (metodo === 'DELETE') {
        if (!nota) return json({ detail: 'ya no está' }, 404);
        return json(lista.splice(lista.indexOf(nota), 1)[0]);
    }
    if (lentoGuardar) await dormir(lentoGuardar);
    if (metodo === 'PATCH') {
        if (!nota) return json({ detail: 'ya no está' }, 404);
        Object.assign(nota, { texto: cuerpo.texto, editado: iso(0, 12, 5) });
        return json({ ...nota });
    }
    const nueva = { id: `n${++n}`, texto: cuerpo.texto, autor: 'persona', creado: iso(0, 12, 1), editado: iso(0, 12, 1) };
    lista.push(nueva);
    return json({ ...nueva });
};

await build({
    stdin: { contents: `export * as B from './web/notas-hilo'; export * as L from './web/lado'; export * as PW from './web/pestanas';
        export { modelo } from './modelo';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { B, L, PW } = require(outfile);
const tecla = (el, key, o = {}) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o }));
const escribir = (c, texto) => { c.value = texto; c.dispatchEvent(new w.Event('input', { bubbles: true })); };
const clic = (el, o = {}) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, ...o }));
const deLaApi = (metodo, ruta) => pedidos.filter(p => p.metodo === metodo && p.ruta === ruta);
/** lo que le llega a la página (los atajos del dashboard y la terminal escuchan afuera de la hoja) */
const aLaPagina = [];
w.addEventListener('keydown', e => aLaPagina.push(e.key));
/** la ventana abierta (las confirmaciones, los menús, la del teléfono), y apretar uno de sus botones o elegir en su menú */
const ventana = () => [...document.querySelectorAll('dialog')].at(-1);
const apretar = async texto => {
    const b = [...ventana().querySelectorAll('button')].find(x => x.textContent.toLowerCase().includes(texto));
    assert.ok(b, `la ventana tiene «${texto}»: ${ventana().textContent}`);
    clic(b);
    await dormir(20);
};
const elegir = async texto => {
    const it = [...(ventana()?.querySelectorAll('.item') ?? [])].find(x => x.textContent.includes(texto));
    assert.ok(it, `el menú tiene «${texto}»: ${ventana()?.textContent}`);
    clic(it);
    await dormir(30);
};

// la barra de la derecha de verdad (web/lado.ts), que arma la hoja de las notas
const barra = document.createElement('aside');
barra.id = 'lado';
document.body.appendChild(barra);
PW.atender(document);
L.montar();
const lado = barra.querySelector('.lado-notas');
const caja = () => lado.querySelector('.nh-campo');
const notas = () => [...lado.querySelectorAll('.nh-lista .nh-nota')];
const textos = () => notas().map(f => f.querySelector('.item-titulo').textContent);
const pestana = v => barra.querySelector(`.lado-cabeza .pestana[data-valor="${v}"]`);
const accionDe = (nota, a) => nota.querySelector(`[data-accion="${a}"]`);

// ── 0. «notas», una pestaña más de la barra: su ícono y su cuenta; abrirla muestra la lista y la caja ──
guardadas.Faro = [
    { id: 'm', texto: 'revisa el plan', autor: 'persona', creado: iso(1, 17, 0), editado: iso(1, 17, 0), mandada: iso(1, 17, 2), como: 'enviado' },
    { id: 'a', texto: 'decidimos dejarlo para el lunes\ny cerrar antes las pruebas\ncon fechas', autor: 'persona', creado: iso(1, 18, 5), editado: iso(1, 18, 5) },
    { id: 'b', texto: 'después: el README', autor: 'persona', creado: iso(0, 9, 0), editado: iso(0, 9, 0), al_terminar: 'enviar' },
    { id: 'c', texto: 'el endpoint viejo sigue vivo', autor: 'hilo:Molino', creado: iso(0, 10, 0), editado: iso(0, 10, 0) },
    { id: 'd', texto: 'quedó agendada la revisión', autor: 'agente:asistente', creado: iso(0, 10, 31), editado: iso(0, 10, 31), nueva: true },
];
await L.mostrar('Faro', true);
await dormir(20);
assert.equal(barra.hidden, false);
assert.deepEqual([...barra.querySelectorAll('.lado-cabeza .pestana')].map(p => p.dataset.valor), ['ficha', 'notas', 'comentarios', 'contexto'], 'la ficha del agente, sus notas, los comentarios sobre sus respuestas (siempre) y su contexto');
assert.ok(pestana('ficha').classList.contains('si') && lado.hidden && !barra.querySelector('.lado-hoja').hidden, 'abierta en la ficha: las notas, escondidas');
assert.equal(pestana('notas').querySelector('.pestana-nombre').textContent, 'notas');
assert.equal(pestana('notas').querySelector('.pestana-icono').textContent, '\u{eb26}', 'el ícono de la fila del hilo');
assert.equal(pestana('notas').querySelector('.pestana-cuenta').textContent, '4', 'cuántas a la vista (sin la mandada)');
// la de un agente, nueva y sin ver: el punto violeta en la pestaña, y telar no se entera mientras no se vea
assert.ok(pestana('notas').querySelector('.pestana-nuevo.tono-agente'), 'el punto de lo nuevo, en violeta');
assert.equal(B.nuevas(), 1);
assert.equal(deLaApi('POST', '/api/hilos/notas/vistas').length, 0, 'con la hoja escondida, no se dio por vista');
clic(pestana('notas'));
await dormir(30);
assert.ok(pestana('notas').classList.contains('si') && !lado.hidden && barra.querySelector('.lado-hoja').hidden, 'un clic la abre');
assert.equal(deLaApi('POST', '/api/hilos/notas/vistas').length, 0, 'no al pasar: tiene que quedar a la vista un momento');
await dormir(1300);
assert.equal(deLaApi('POST', '/api/hilos/notas/vistas').length, 1, 'a la vista: vista');
assert.equal(pestana('notas').querySelector('.pestana-nuevo'), null, 'la pestaña suelta el punto');
assert.ok(lado.querySelector('.nh-nota[data-id="d"]').classList.contains('nueva'), 'y aquí sigue marcada mientras no se deje el hilo');
assert.match(lado.querySelector('.nh-nota[data-id="d"] .item-aviso').textContent, /nueva/);
// un hilo que no es de un agente: sin ficha, las notas (y la barra sigue: las notas valen para cualquiera)
guardadas.Suelto = [];
await L.mostrar('Suelto', true);
await dormir(20);
assert.equal(barra.hidden, false, 'la barra, en todo hilo');
assert.deepEqual([...barra.querySelectorAll('.lado-cabeza .pestana')].map(p => p.dataset.valor), ['notas', 'comentarios', 'contexto']);
assert.ok(pestana('notas').classList.contains('si'), 'sin ficha, sigue en las notas');
assert.equal(pestana('notas').querySelector('.pestana-cuenta'), null, 'sin notas, sin cuenta');
assert.match(lado.querySelector('.nh-vacio').textContent, /conviene recordar/, 'vacía, dice para qué es');
await L.mostrar('Faro', true);
await dormir(20);
assert.ok(!lado.querySelector('.nh-nota[data-id="d"]').classList.contains('nueva'), 'otra vuelta al hilo: ya no es nueva');

// ── 1. la lista: por día, el texto entero, quién y cuándo, sus acciones; las mandadas arriba, plegadas ──
await B.cargar('Faro', 'Faro', '', true);
assert.deepEqual(textos(), ['decidimos dejarlo para el lunes\ny cerrar antes las pruebas\ncon fechas', 'después: el README',
    'el endpoint viejo sigue vivo', 'quedó agendada la revisión'], 'el texto entero, con sus líneas, en el orden en que se escribieron');
assert.deepEqual([...lado.querySelectorAll('.nh-lista .nh-dia')].map(x => x.textContent.trim()), ['ayer', 'hoy'], 'por día');
const quien = id => lado.querySelector(`.nh-nota[data-id="${id}"] .tarjeta-dato`);
assert.match(quien('a').className, /tono-tenue/, 'la persona, tenue');
assert.equal(quien('a').textContent, 'tú');
assert.equal(lado.querySelector('.nh-nota[data-id="a"] .item-inicio').textContent, '\u{ea67}', 'su ícono, al inicio');
assert.match(quien('c').className, /tono-remoto/, 'un hilo, en su azul');
assert.equal(quien('c').textContent, 'Molino');
assert.equal(lado.querySelector('.nh-nota[data-id="c"] .item-inicio').textContent, '\u{ea71}', 'con el ícono de un hilo, al inicio');
assert.match(lado.querySelector('.nh-nota[data-id="c"] .item-inicio .item-ranura').className, /tono-remoto/);
assert.match(quien('d').className, /tono-agente/, 'un agente, en violeta');
assert.equal(quien('d').textContent, 'asistente');
assert.equal(lado.querySelector('.nh-nota[data-id="d"] .item-inicio').textContent, '\u{ea85}', 'con el ícono de un agente, al inicio');
assert.match(lado.querySelector('.nh-nota[data-id="d"] .item-inicio .item-ranura').className, /tono-agente/);
assert.ok(lado.querySelector('.nh-nota[data-id="d"]').classList.contains('de-agente'));
assert.equal(lado.querySelector('.nh-nota[data-id="b"] .tarjeta-dato:nth-child(2)').textContent, '09:00', 'de hoy, la hora');
assert.match(lado.querySelector('.nh-nota[data-id="b"] .item-aviso').title, /sale como prompt cuando su agente termine el turno, con ⏎/, 'el reloj de la que espera');
assert.deepEqual([...notas()[0].querySelectorAll('.nh-acciones .item-accion')].map(a => a.dataset.accion), ['nh-mandar', 'nh-editar', 'nh-copiar', 'nh-borrar']);
assert.equal(lado.querySelector('.nh-grupo .item-meta').textContent, '1', 'arriba, cuántas mandadas');
assert.equal(lado.querySelector('.nh-nota[data-id="m"]'), null, 'plegadas');
clic(lado.querySelector('.nh-grupo'));
assert.ok(lado.querySelector('.nh-nota[data-id="m"]').classList.contains('apagada'), 'desplegadas: tenues');
assert.match(lado.querySelector('.nh-nota[data-id="m"] .tarjeta-pie').textContent, /enviada/);
assert.equal(accionDe(lado.querySelector('.nh-nota[data-id="m"]'), 'nh-editar'), null, 'una mandada no se edita');
clic(lado.querySelector('.nh-grupo'));
assert.equal(B.cuantos(), 4);

// un clic en el reloj le quita la espera (y no la edita)
clic(lado.querySelector('.nh-nota[data-id="b"] .item-aviso'));
await dormir(20);
assert.equal(deLaApi('POST', '/api/hilos/notas/mandar').at(-1).cuerpo.no_esperar, true);
assert.equal(lado.querySelector('.nh-nota[data-id="b"] .item-aviso'), null);
assert.equal(caja().value, '', 'el clic en el reloj no la puso en la caja');

// ── 2. escribir guarda solo: una nueva, después la misma; no sale en la lista hasta anotarla ──
escribir(caja(), 'la tercera');
await dormir(700);
assert.deepEqual(deLaApi('POST', '/api/hilos/notas').map(p => p.cuerpo), [{ hilo: 'Faro', maquina: '', texto: 'la tercera' }]);
escribir(caja(), 'la tercera, mejor');
caja().dispatchEvent(new w.FocusEvent('focusout', { bubbles: true }));   // soltar la caja guarda al tiro
await dormir(20);
assert.deepEqual(deLaApi('PATCH', '/api/hilos/notas').map(p => p.cuerpo), [{ hilo: 'Faro', maquina: '', id: 'n1', texto: 'la tercera, mejor' }]);
assert.equal(guardadas.Faro.at(-1).texto, 'la tercera, mejor');
assert.ok(!textos().includes('la tercera, mejor'), 'mientras está en la caja no se repite arriba');
assert.match(lado.querySelector('.nh-estado').textContent, /guardada \d\d:\d\d/);
// ⇧⏎ es otra línea: no la anota
tecla(caja(), 'Enter', { shiftKey: true });
assert.equal(caja().value, 'la tercera, mejor');
// ⏎: anotada, a la lista; la caja, para otra
caja().focus();
tecla(caja(), 'Enter');
await dormir(20);
assert.equal(caja().value, '');
assert.equal(textos().at(-1), 'la tercera, mejor', 'anotada: al final de la lista');
escribir(caja(), 'la cuarta');
await dormir(700);
assert.equal(guardadas.Faro.length, 7);
assert.ok(lado.querySelector('.nh-anotar').classList.contains('listo'), 'con algo escrito, anotar en el acento');
clic(lado.querySelector('.nh-anotar'));
await dormir(20);
assert.equal(textos().at(-1), 'la cuarta');

// editar: la nota a la caja, marcada en la lista; ⏎ la deja
clic(accionDe(notas()[0], 'nh-editar'));
assert.equal(caja().value, 'decidimos dejarlo para el lunes\ny cerrar antes las pruebas\ncon fechas');
assert.ok(notas()[0].classList.contains('activa'), 'la que está en la caja, marcada');
assert.match(lado.querySelector('.nh-estado').textContent, /editando la de/);
escribir(caja(), 'decidimos dejarlo para el lunes');
tecla(caja(), 'Enter');
await dormir(30);
assert.equal(guardadas.Faro.find(x => x.id === 'a').texto, 'decidimos dejarlo para el lunes');
assert.equal(caja().value, '');
assert.ok(!notas()[0].classList.contains('activa'));

// ── 3. lo escrito no llega a la página ni a la terminal; ⌘K sí; ⎋ suelta el campo ──
caja().focus();
aLaPagina.length = 0;
for (const k of ['a', 'm', 'n']) tecla(caja(), k);
assert.deepEqual(aLaPagina, [], 'las letras se quedan en la caja');
tecla(caja(), 'k', { metaKey: true });
assert.deepEqual(aLaPagina, ['k'], '⌘K sigue');
tecla(caja(), 'Escape');
assert.notEqual(document.activeElement, caja(), '⎋ suelta el campo');
assert.deepEqual(aLaPagina, ['k']);

// ── 4. mandarla: ⌥⏎ sin ⏎, ⌘⏎ enviada; ▷ con su menú; pasa a las mandadas ──
caja().focus();
escribir(caja(), 'corre las pruebas');
tecla(caja(), 'Enter', { altKey: true });
await dormir(40);
let mandada = deLaApi('POST', '/api/hilos/notas/mandar').at(-1).cuerpo;
assert.equal(mandada.enviar, false, '⌥⏎: escrita en su entrada, sin ⏎');
assert.equal(guardadas.Faro.find(x => x.id === mandada.id).texto, 'corre las pruebas', 'la de la caja, guardada antes');
assert.equal(caja().value, '', 'la caja queda para otra');
assert.ok(!textos().includes('corre las pruebas'), 'mandada: deja la lista de a la vista');
assert.equal(lado.querySelector('.nh-grupo .item-meta').textContent, '2', 'y pasa a las mandadas');
// ▷: el menú de la casa, con dejarla y enviarla
clic(accionDe(lado.querySelector('.nh-nota[data-id="c"]'), 'nh-mandar'));
await dormir(30);
assert.match(ventana().textContent, /mandarla como prompt a «Faro»/);
assert.match(ventana().textContent, /dejarla escrita en su entrada/);
await elegir('enviarla');
mandada = deLaApi('POST', '/api/hilos/notas/mandar').at(-1).cuerpo;
assert.deepEqual([mandada.id, mandada.enviar, mandada.esperar], ['c', true, false], 'la de un hilo también se manda');
// ⌘ y clic: enviada sin menú
clic(accionDe(lado.querySelector('.nh-nota[data-id="d"]'), 'nh-mandar'), { metaKey: true });
await dormir(30);
mandada = deLaApi('POST', '/api/hilos/notas/mandar').at(-1).cuerpo;
assert.deepEqual([mandada.id, mandada.enviar], ['d', true]);
assert.deepEqual(notas().map(f => f.dataset.id), ['a', 'b', 'n1', 'n2']);

// ── 5. con el agente trabajando: ▷ ofrece esperar; desde la caja, pregunta ──
ocupado = 'trabajando';
await B.cargar('Faro', 'Faro', '', true);
assert.match(lado.querySelector('.nh-estado').textContent, /trabajando/, 'sobre la caja, que trabaja');
clic(accionDe(lado.querySelector('.nh-nota[data-id="a"]'), 'nh-mandar'));
await dormir(30);
assert.match(ventana().textContent, /está trabajando/);
await elegir('dejarla escrita cuando termine su turno');
mandada = deLaApi('POST', '/api/hilos/notas/mandar').at(-1).cuerpo;
assert.deepEqual([mandada.id, mandada.esperar, mandada.enviar], ['a', true, false]);
assert.ok(lado.querySelector('.nh-nota[data-id="a"] .item-aviso'), 'queda con su reloj');
assert.ok(textos().includes('decidimos dejarlo para el lunes'), 'y a la vista hasta que salga');
caja().focus();
escribir(caja(), 'lo que sigue');
tecla(caja(), 'Enter', { metaKey: true });
await dormir(60);
assert.ok(ventana()?.open, 'desde la caja, pregunta antes');
assert.match(ventana().textContent, /está trabajando: si se la mandas ahora, se mezcla con su turno/);
await apretar('esperar a que termine');
mandada = deLaApi('POST', '/api/hilos/notas/mandar').at(-1).cuerpo;
assert.deepEqual([mandada.esperar, mandada.enviar], [true, true]);
assert.equal(caja().value, '', 'en espera: la caja queda para otra');
assert.ok(lado.querySelector(`.nh-nota[data-id="${mandada.id}"] .item-aviso`), 'y la nota, en la lista con su reloj');
ocupado = '';
await B.cargar('Faro', 'Faro', '', true);

// ── 6. borrar: pregunta con la confirmación de la casa; una vacía se va sin preguntar ──
const antesDeBorrar = guardadas.Faro.length;
clic(accionDe(notas()[0], 'nh-borrar'));
await dormir(20);
assert.ok(ventana()?.open);
const peligro = ventana().querySelector('button.tono-peligro');
assert.equal(peligro?.dataset.tecla, '⌘⌫', 'borrar va con ⌘⌫, en el de peligro');
await apretar('cancelar');
assert.equal(guardadas.Faro.length, antesDeBorrar, 'cancelado, sigue');
clic(accionDe(notas()[0], 'nh-borrar'));
await dormir(20);
await apretar('borrar');
assert.equal(guardadas.Faro.length, antesDeBorrar - 1);
guardadas.Faro.push({ id: 'v', texto: '  ', autor: 'persona', creado: iso(0, 12, 30) });
await B.cargar('Faro', 'Faro', '', true);
clic(accionDe(lado.querySelector('.nh-nota[data-id="v"]'), 'nh-borrar'));
await dormir(20);
assert.equal(document.querySelectorAll('dialog[open]').length, 0, 'vacía: sin preguntar');
assert.ok(!guardadas.Faro.some(x => x.id === 'v'));

// ── 7. lo guarda telar: otra raíz (una recarga, el teléfono) arma lo mismo con lo que da la API ──
guardadas.Faro.push({ id: 'r', texto: 'lo que anoté en el laptop', autor: 'persona', creado: iso(0, 13, 0) });
await B.cargar('Faro', 'Faro', '', true);
const otra = document.createElement('section');
document.body.appendChild(otra);
const soltarOtra = B.montarEn(otra);
assert.ok([...otra.querySelectorAll('.nh-nota .item-titulo')].some(x => x.textContent === 'lo que anoté en el laptop'));
soltarOtra(); otra.remove();

// otro hilo: lo suyo, y al volver, lo de antes
guardadas.Molino = [{ id: 'mo', texto: 'del molino', autor: 'persona', creado: iso(0, 8, 0) }];
await B.cargar('Molino', 'Molino', '');
assert.deepEqual(notas().map(f => f.dataset.id), ['mo']);
assert.equal(deLaApi('GET', '/api/hilos/notas').at(-1).q.hilo, 'Molino');
await B.cargar('Faro', 'Faro', '');
assert.ok(notas().some(f => f.dataset.id === 'r'));
// uno de otra máquina: se le pide a la suya
await B.cargar('rem:servidor:Telar', 'Telar', 'servidor');
assert.equal(deLaApi('GET', '/api/hilos/notas').at(-1).q.maquina, 'servidor');
await B.cargar('Faro', 'Faro', '');

// ── 7b. al abrir la página se pasa por «ningún hilo» y después por el que se ve, sin esperar: queda el último pedido ──
await Promise.all([B.cargar('', '', ''), B.cargar('Faro', 'Faro', '')]);
assert.equal(B.deHilo(), 'Faro');
assert.equal(lado.hidden, false);
// una lectura lenta que empezó antes de guardar no borra lo recién guardado (ni lo que está en la caja)
lento = 300;
const lectura = B.cargar('Faro', 'Faro', '', true);
await dormir(10);
escribir(caja(), 'escrita mientras se leía');
caja().dispatchEvent(new w.FocusEvent('focusout', { bubbles: true }));
await lectura;
lento = 0;
await dormir(20);
assert.equal(caja().value, 'escrita mientras se leía', 'sigue en la caja');
assert.ok(guardadas.Faro.some(x => x.texto === 'escrita mientras se leía'));
clic(lado.querySelector('.nh-anotar'));
await dormir(20);
assert.equal(textos().at(-1), 'escrita mientras se leía');

// con el servidor lento: anotar mientras se crea la de antes, y seguir escribiendo al tiro
lentoGuardar = 250;
const antesLento = guardadas.Faro.length;
escribir(caja(), 'una, lenta');
caja().dispatchEvent(new w.FocusEvent('focusout', { bubbles: true }));
await dormir(20);
clic(lado.querySelector('.nh-anotar'));
escribir(caja(), 'dos, mientras');
await dormir(40);
escribir(caja(), 'dos, mientras se guardaba la una');
await dormir(1400);
lentoGuardar = 0;
assert.equal(caja().value, 'dos, mientras se guardaba la una', 'lo que se sigue escribiendo queda en la caja');
assert.deepEqual(guardadas.Faro.slice(antesLento).map(x => x.texto), ['una, lenta', 'dos, mientras se guardaba la una']);
assert.equal(textos().at(-1), 'una, lenta', 'la anotada, en la lista; la de la caja, todavía no');
clic(lado.querySelector('.nh-anotar'));
await dormir(20);

// ── 8. ⌥B desde otra hoja: abre las notas con el foco en la caja; plegada, la despliega ──
const altB = () => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: '∫', code: 'KeyB', altKey: true, bubbles: true, cancelable: true }));
caja().blur();
clic(pestana('ficha'));
assert.ok(lado.hidden);
altB();
await dormir(30);
assert.ok(pestana('notas').classList.contains('si') && !lado.hidden, '⌥B abre la pestaña de las notas');
assert.equal(document.activeElement, caja(), 'con el foco en la caja');
altB();
assert.notEqual(document.activeElement, caja(), 'otro ⌥B vuelve a donde estaba');
clic(pestana('ficha'));
// llega una de un agente con la barra plegada: la franja lo dice en violeta
guardadas.Faro.push({ id: 'z', texto: 'un dato que dejó', autor: 'agente:asistente', creado: iso(0, 14, 0), nueva: true });
await B.cargar('Faro', 'Faro', '', true);
clic(barra.querySelector('[data-lado="plegar"]'));
assert.ok(barra.classList.contains('plegado') && barra.querySelector('.lado-notas-cuenta.nuevas'), 'plegada: la franja dice cuántas, en violeta si hay nuevas');
await dormir(1300);
assert.ok(guardadas.Faro.find(x => x.id === 'z').nueva, 'sin verla, sigue nueva');
altB();
await dormir(30);
assert.ok(!barra.classList.contains('plegado') && pestana('notas').classList.contains('si') && document.activeElement === caja(), 'plegada, ⌥B la despliega en las notas');
await dormir(1300);
assert.ok(!guardadas.Faro.find(x => x.id === 'z').nueva, 'y a la vista, vista');
caja().blur();

// ── 8b. angosta: las que no caben van al «⋯»; la abierta queda; desde su menú se abre la escondida ──
// (sin dibujo, los anchos de mentira: cada pestaña 60, el «⋯» 20, la lista lo que deje la barra)
let anchoLista = 1000;
PW.medir.ancho = el => el.classList.contains('pestanas-lista') ? anchoLista : el.classList.contains('pestanas-mas') ? 20
    : el.classList.contains('pestana') ? 60 : el.classList.contains('pestanas') ? anchoLista + 30 : 0;
anchoLista = 90;
clic(pestana('ficha'));
clic(pestana('notas'));
await dormir(20);
const mas = () => barra.querySelector('.lado-cabeza .pestanas-mas');
assert.ok(!mas().hidden, 'no caben: el «⋯»');
assert.ok(pestana('ficha').classList.contains('fuera') && !pestana('notas').classList.contains('fuera'), 'la abierta queda; la otra, al «⋯»');
await elegirEnMas('ficha');
async function elegirEnMas(texto) {
    clic(mas());
    await dormir(30);
    await elegir(texto);
}
assert.ok(pestana('ficha').classList.contains('si') && !pestana('ficha').classList.contains('fuera') && pestana('notas').classList.contains('fuera'),
    'elegida en el menú: abierta, y a la vista');
// una nueva de un agente con la pestaña en el «⋯»: el punto, en el «⋯»
guardadas.Faro.push({ id: 'y', texto: 'otro dato', autor: 'agente:asistente', creado: iso(0, 14, 10), nueva: true });
await B.cargar('Faro', 'Faro', '', true);
assert.ok(mas().querySelector('.pestana-nuevo.tono-agente'), 'lo nuevo de una escondida se nota en el «⋯»');
anchoLista = 1000;
clic(pestana('notas'));
await dormir(20);
assert.ok(mas().hidden && !pestana('ficha').classList.contains('fuera'), 'con lugar, todas y sin «⋯»');
PW.medir.ancho = el => el.getBoundingClientRect().width;

// ── 9. en el teléfono, ⌥B la abre en una ventana ──
caja().blur();   // con el foco en la caja, ⌥B vuelve a donde se estaba
document.body.classList.add('angosto');
altB();
await dormir(30);
assert.ok(ventana()?.classList.contains('nh-ventana') && ventana().querySelector('.nh-en-ventana.notas-hilo'), 'su ventana (la clase, en el <dialog>: marco.css la mide), con la hoja');
assert.match(ventana().textContent, /lo que anoté en el laptop/);
assert.ok(ventana().querySelector('.nh-campo'), 'con su caja');
ventana().querySelector('.nh-campo').focus();
tecla(ventana().querySelector('.nh-campo'), 'Escape');
document.body.classList.remove('angosto');

// ── 10. el dibujo: la caja es la barra de mensaje de la casa; el texto, con sus líneas; nada por el tamaño ──
{
    assert.ok(lado.querySelector('.nh-escribir.mensaje > .mensaje-fila > textarea.mensaje-campo'), 'la caja: la barra de mensaje (sus clases)');
    assert.ok(lado.querySelector('.mensaje-fila > .mensaje-enviar.nh-anotar'), 'y su botón, en su celda');
    assert.ok(!lado.querySelector('.nh-escribir[data-mensaje]'), 'sin data-mensaje: web/mensaje.ts no la atiende (no tiene destino)');
    assert.ok(notas().every(f => f.classList.contains('tarjeta') && f.classList.contains('holgada')), 'cada nota, una tarjeta holgada (el texto sin tope)');
    const sinComentarios = t => t.replace(/\/\*[\s\S]*?\*\//g, '');
    const css = sinComentarios(readFileSync(path.join(aqui, '..', 'media', 'css', 'marco.css'), 'utf8'));
    const bloque = css.slice(css.indexOf('.notas-hilo {'), css.indexOf('.nh-ventana'));
    assert.ok(bloque.length > 100, 'marco.css tiene la hoja de las notas');
    assert.match(bloque, /\.nh-nota \.item-titulo \{ white-space: pre-wrap; \}/, 'el texto, con sus saltos de línea');
    assert.doesNotMatch(bloque, /font-size|font-weight|font:/, 'nada se distingue por el tamaño ni el peso de la letra');
    assert.match(bloque, /\.angosto \.notas-hilo[\s\S]*min-block-size: var\(--tactil\)/, 'en el teléfono, cada acción un blanco táctil');
    const pest = sinComentarios(readFileSync(path.join(aqui, '..', 'media', 'css', 'pestanas.css'), 'utf8'));
    assert.match(pest, /&\.tono-agente \{ color: var\(--agente\); \}/, 'el punto de lo nuevo, en el violeta de los agentes');
}

// ── 11. el ensayo: notas de juguete, sin pedir las de verdad ──
{
    const antes = pedidos.length;
    const dice = await B.ensayo('varias');
    await dormir(1300);
    assert.match(dice, /juguete/);
    assert.equal(pedidos.slice(antes).filter(p => p.ruta.startsWith('/api/hilos/notas')).length, 0, 'no pide ni toca las de verdad');
    assert.ok(textos().some(t => t.startsWith('Quedó agendada la revisión')), 'las de juguete, en la hoja');
    assert.ok(lado.querySelector('.nh-nota.de-agente.nueva') && lado.querySelector('.nh-nota.de-hilo'), 'de la persona, de un hilo y de un agente');
    escribir(caja(), 'una de juguete más');
    tecla(caja(), 'Enter');
    await dormir(30);
    assert.equal(textos().at(-1), 'una de juguete más');
    assert.equal(pedidos.slice(antes).filter(p => p.ruta.startsWith('/api/hilos/notas')).length, 0, 'lo escrito tampoco sale');
    // en el teléfono (el teclado de la pantalla): ⏎ es otra línea, no la anota; su ícono, sí
    enTactil = true;
    try {
        escribir(caja(), 'en el teléfono');
        assert.equal(tecla(caja(), 'Enter'), true, '⏎ queda en la caja: otra línea');
        await dormir(30);
        assert.equal(caja().value, 'en el teléfono', 'no la anota');
        assert.notEqual(textos().at(-1), 'en el teléfono');
        clic(lado.querySelector('.nh-anotar'));
        await dormir(30);
        assert.equal(textos().at(-1), 'en el teléfono', 'su ícono la anota');
    } finally { enTactil = false; }
    await B.ensayo('trabajando');
    assert.match(lado.querySelector('.nh-estado').textContent, /trabajando/);
    await B.ensayo('vacia');
    assert.ok(lado.querySelector('.nh-vacio'));
}

console.log('notas-hilo: ok');
process.exit(0);
