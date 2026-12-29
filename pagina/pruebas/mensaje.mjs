// Prueba de las pestañas, la barra de mensaje y la lista de tareas que las usa, con un DOM (happy-dom), un modelo
// de mentira y un fetch que anota lo que se le pide (nada sale):
//
// · las pestañas (componentes/pestanas.ts, web/pestanas.ts): ← → Inicio y Fin pasan de una a otra y la abren, con el
//   foco en la de al lado; solo con el foco en una (las teclas no siguen de largo a los atajos de la página); una fila
//   que la vista marca sin repintar (`marcar`); y las que no caben (`acomodar`, con anchos de mentira): al «⋯», la
//   abierta siempre a la vista, lo nuevo y la cuenta que pide de una escondida en el «⋯», las flechas que llegan al «⋯»
//   sin abrir nada, su menú con ⏎ y lo elegido en él, abierto y a la vista; y al ensancharse, todas de nuevo.
// · la barra de mensaje (componentes/mensaje.ts, web/mensaje.ts): el destino de fábrica (su hilo, mientras telar lo dice
//   «buscando»; sin hilo propio, el primer agente; sin cosa, `[instruccion] destino` o uno nuevo), lo que manda (lo de
//   la instrucción: `POST /actuar` con la dirección, la fila y lo escrito), ⏎ envía y ⇧⏎ no, ⎋ suelta el campo, lo que
//   dice después (a quién, con enlace; si falla, por qué y lo escrito vuelve), el borrador compartido con la ventana de
//   la instrucción, que no le roba teclas a nadie (no toma el foco sola y las letras escritas en ella no llegan a los
//   atajos; ⌘K sí) y que repintar la deje con lo escrito y el foco donde estaban.
// · el mundo en el selector: solo los hilos y los agentes del mundo puesto, también en el modo todo (donde ⌘K muestra lo
//   demás al final); nunca uno que pide esconderse; en el orden y con los íconos de ⌘K.
// · la lista de tareas (vistas/dashboard/lista-tareas.ts): de borde a borde y de arriba abajo, el buscador, los filtros
//   (abre en todas; el tamaño, uno de ellos), todas las filas en el orden de fábrica (vencidas, hoy, urgencia), las
//   acciones de la elegida y la barra de mensaje con ella como contexto; elegir otra fila la marca y cambia el pie sin
//   repintar la lista.
//
// Corre en Node: npm run prueba:mensaje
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'mensaje-')), 'mensaje.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'Node', 'Event',
    'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'getComputedStyle', 'requestAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
// el teclado de la pantalla (el teléfono): el puntero de dedo, a pedido de la prueba
let enTactil = false;
globalThis.matchMedia = m => ({ matches: m === '(pointer: coarse)' && enTactil, addEventListener() {}, removeEventListener() {}, addListener() {} });

// ── la API de mentira: adónde iría su hilo y lo que se manda ──
const pedidos = [];
let adonde = { destino: 'Faro', como: 'hilo', maquina: '', carpeta: 'casa/faro', nuevo: true, contexto: '[contexto: T84]', falta: '', titulo: 'Pedir las bolsas', propio: false };
let actuar = cuerpo => ({ destino: cuerpo.a || (cuerpo.nuevo ? 'T84 · nuevo' : 'Faro'), como: 'enviado', prompt: '…' });
globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url), 'http://localhost');
    const cuerpo = init.body ? JSON.parse(init.body) : undefined;
    pedidos.push({ metodo: init.method ?? 'GET', ruta: u.pathname, cuerpo });
    const json = (d, status = 200) => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d) });
    if (u.pathname === '/api/actuar/adonde') return json(adonde);
    if (u.pathname === '/api/actuar') { const r = actuar(cuerpo); return r.error ? json({ detail: r.error }, 503) : json(r); }
    return json({});
};

await build({
    stdin: { contents: `export * as P from './componentes/pestanas'; export * as PW from './web/pestanas';
        export * as M from './componentes/mensaje'; export * as MW from './web/mensaje';
        export { modelo } from './modelo'; export * as mundo from './web/mundo'; export * as buscadorHilos from './web/buscador-hilos';
        export * as UI from './web/ui'; export { I } from './web/iconos'; export { PantallaListaTareas } from './vistas/dashboard/lista-tareas'; export { yo } from './vistas/dashboard/dia';`,
    resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { P, PW, M, MW, UI, modelo, mundo, buscadorHilos, I, PantallaListaTareas, yo } = require(outfile);
const dormir = ms => new Promise(r => setTimeout(r, ms));
const q = s => document.querySelector(s);
const tecla = (el, key, o = {}) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o }));
/** lo que le llega a la página (los atajos del dashboard escuchan en window) */
const aLaPagina = [];
w.addEventListener('keydown', e => aLaPagina.push(e.key));

PW.atender(document);
MW.atender(document);

// ── 1. las pestañas: el HTML ──
{
    const h = P.pestanas({ nombre: 'foco', accion: 'foco-modo', activa: 'b', fin: '<a class="releer">↻</a>', clases: ['x'], pestanas: [
        { valor: 'a', nombre: 'gestión', icono: 'G', cuenta: 50, ayuda: 'lo rápido' },
        { valor: 'b', nombre: 'concentración', icono: 'C', color: 'verde', cuenta: 3, cuentaAtencion: true, nuevo: 'exito' },
        { valor: 'c', nombre: '<otra>', apagada: true, ayuda: 'por hacer' },
        { valor: 'd', nombre: 'enlace', href: '#item/anatomia', datos: { hoja: 'codigos' } },
    ] });
    assert.match(h, /^<nav class="pestanas x" data-pestanas="foco"><span class="pestanas-lista" role="tablist" aria-label="foco">/, 'una fila, con su lista');
    assert.match(h, /<a class="pestana con-icono" role="tab" aria-selected="false" tabindex="-1" data-accion="foco-modo" data-valor="a" title="gestión \(50\): lo rápido">/,
        'las demás: fuera del tabulador, con su orden y su globo');
    assert.match(h, /<a class="pestana si con-icono" role="tab" aria-selected="true" tabindex="0" data-accion="foco-modo" data-valor="b"[^>]* style="--pestana-c: var\(--verde\)">/,
        'la abierta: en el tabulador, con su tinta');
    assert.match(h, /<span class="i pestana-icono">G<\/span><span class="pestana-nombre">gestión<\/span><span class="pestana-cuenta">50<\/span>/, 'ícono, nombre y cuenta');
    assert.match(h, /<span class="pestana-cuenta atencion">3<\/span><span class="pestana-nuevo tono-exito"/, 'la cuenta que pide y lo nuevo');
    assert.match(h, /class="pestana apagada" role="tab" aria-selected="false" aria-disabled="true" tabindex="-1" title="&lt;otra&gt;: por hacer">/,
        'la apagada: sin orden, escapada');
    assert.match(h, /data-hoja="codigos" href="#item\/anatomia"/, 'un enlace, y lo que lleva además');
    assert.match(h, /<span class="pestanas-fin"><a class="releer">↻<\/a><\/span><\/nav>$/, 'lo del extremo, al final');
    // sin abierta todavía (la marca la vista): la primera, en el tabulador
    const sin = P.pestanas({ nombre: 'p', activa: '', pestanas: [{ valor: 'a', nombre: 'a' }, { valor: 'b', nombre: 'b' }] });
    assert.deepEqual([...sin.matchAll(/role="tab" aria-selected="\w+" tabindex="(-?\d)"/g)].map(m => m[1]), ['0', '-1']);
    assert.ok(!sin.includes('data-accion'), 'sin orden, no la pone');
}

// ── 2. las pestañas: el teclado y marcarlas ──
{
    document.body.innerHTML = '<input id="otra">' + P.pestanas({ nombre: 'foco', accion: 'foco-modo', activa: 'a', pestanas: ['a', 'b', 'c'].map(v => ({ valor: v, nombre: v })) });
    const abiertas = [];
    // la vista la abre (aquí, sin repintar: la marca)
    document.addEventListener('click', e => { const t = e.target.closest('[data-accion="foco-modo"]'); if (t) { abiertas.push(t.dataset.valor); PW.marcar(q('.pestanas'), t.dataset.valor); } });
    const tab = v => q(`.pestana[data-valor="${v}"]`);
    tab('a').focus();
    aLaPagina.length = 0;
    tecla(tab('a'), 'ArrowRight');
    assert.deepEqual(abiertas, ['b'], '→ abre la de al lado');
    assert.equal(document.activeElement, tab('b'), 'y el foco va con ella');
    tecla(tab('b'), 'End'); tecla(tab('c'), 'ArrowRight'); tecla(tab('a'), 'ArrowLeft'); tecla(tab('c'), 'Home');
    assert.deepEqual(abiertas, ['b', 'c', 'a', 'c', 'a'], 'Fin, la vuelta, ← y Inicio');
    assert.deepEqual(aLaPagina, [], 'las flechas no siguen a la página (el calendario y la ficha tienen las suyas)');
    // con el foco en otra parte, las flechas no son suyas
    q('#otra').focus();
    tecla(q('#otra'), 'ArrowRight');
    assert.equal(abiertas.length, 5, 'sin el foco en una pestaña, nada');
    assert.deepEqual(aLaPagina, ['ArrowRight'], 'y siguen su camino');
    // una fila que la vista marca sin repintar (el detalle de un proyecto)
    PW.marcar(q('.pestanas'), 'c');
    assert.equal(tab('c').getAttribute('aria-selected'), 'true');
    assert.ok(tab('c').classList.contains('si') && !tab('a').classList.contains('si'));
    assert.deepEqual(['a', 'b', 'c'].map(v => tab(v).tabIndex), [-1, -1, 0], 'en el tabulador, solo la abierta');
}

// ── 2b. las pestañas que no caben: al «⋯» ──
{
    const MUCHAS = [
        { valor: 'resumen', nombre: 'resumen', icono: 'R' },
        { valor: 'pendientes', nombre: 'pendientes', icono: 'P', cuenta: 9, cuentaAtencion: true },
        { valor: 'documento', nombre: 'documento', icono: 'D' },
        { valor: 'historia', nombre: 'historia', icono: 'H', nuevo: 'exito' },
        { valor: 'conexiones', nombre: 'conexiones', icono: 'C', color: 'azul', cuenta: 4 },
    ];
    // sin dibujo, los anchos de mentira: cada pestaña 50, el «⋯» 20, la lista lo que le deje la fila
    let fila = 1000;
    PW.medir.ancho = el => el.classList.contains('pestanas-lista') ? Math.min(fila - 20, 250) : el.classList.contains('pestanas-mas') ? 20
        : el.classList.contains('pestana') ? 50 : el.classList.contains('pestanas') ? fila : 0;
    let activa = 'resumen';
    const pintar = () => {
        document.body.innerHTML = P.pestanas({ nombre: 'proyecto', accion: 'proy', activa, pestanas: MUCHAS, fin: '<a class="fin">›</a>' });
        PW.acomodar(q('.pestanas'));
    };
    const abiertas = [];
    const alClic = e => { const t = e.target.closest('[data-accion="proy"]'); if (t) { abiertas.push(t.dataset.valor); activa = t.dataset.valor; pintar(); } };
    document.addEventListener('click', alClic);
    const tab = v => q(`.pestana[data-valor="${v}"]`);
    const mas = () => q('.pestanas-mas');
    const fuera = () => [...document.querySelectorAll('.pestana.fuera')].map(p => p.dataset.valor);

    // ancha: todas, sin «⋯»
    pintar();
    assert.deepEqual(fuera(), []);
    assert.ok(mas().hidden, 'con lugar, sin «⋯»');
    // angosta: caben dos (120 − 20 del «⋯» = 100); el resto, al «⋯», que lo nuevo y la cuenta que pide de ellas lo dicen
    fila = 120;
    pintar();
    assert.deepEqual(fuera(), ['documento', 'historia', 'conexiones'], 'las que no caben, fuera de la fila');
    assert.ok(!mas().hidden, 'y el «⋯»');
    assert.ok(mas().querySelector('.pestana-nuevo.tono-exito'), 'algo nuevo en una escondida: su punto, en el «⋯»');
    assert.ok(!mas().classList.contains('atencion'), 'la cuenta que pide está a la vista: el «⋯», normal');
    assert.match(mas().title, /historia/, 'su globo dice cuáles lleva');
    // la abierta, escondida: toma el lugar de la última que cabía
    activa = 'conexiones';
    pintar();
    assert.deepEqual(fuera(), ['pendientes', 'documento', 'historia'], 'la abierta, en el lugar de la última que cabía');
    assert.ok(!tab('conexiones').classList.contains('fuera') && tab('conexiones').classList.contains('si'));
    assert.ok(mas().classList.contains('atencion'), 'una cuenta que pide, escondida: el «⋯» en el de cuidado');
    // el teclado: → recorre las que se ven y llega al «⋯» sin abrir nada; → desde el «⋯» vuelve a la primera
    tab('conexiones').focus();
    tecla(tab('conexiones'), 'ArrowRight');
    assert.equal(document.activeElement, mas(), '→ llega al «⋯»');
    assert.deepEqual(abiertas, [], 'sin abrir nada');
    tecla(mas(), 'ArrowLeft');
    assert.deepEqual(abiertas, [], '← vuelve a la abierta, que ya lo está');
    mas().focus();
    tecla(mas(), 'ArrowRight');
    assert.deepEqual(abiertas, ['resumen'], 'desde el «⋯», → da la vuelta y abre la primera');
    // su menú, con ⏎: cada escondida con su ícono, su nombre y su cuenta; elegir una la abre y la trae a la vista
    mas().focus();
    tecla(mas(), 'Enter');
    await dormir(30);
    const menu = q('dialog');
    assert.ok(menu?.open, '⏎ abre su menú');
    const opciones = [...menu.querySelectorAll('.item')];
    assert.deepEqual(opciones.map(x => x.querySelector('.item-titulo').textContent), ['documento', 'historia', 'conexiones'], 'las escondidas, en orden');
    const con = opciones.find(x => x.textContent.includes('conexiones'));
    assert.ok(con.querySelector('.item-ranura .i')?.textContent === 'C' && /4/.test(con.textContent), 'con su ícono y su cuenta');
    assert.match(con.closest('.m-fila').getAttribute('style') ?? '', /--c: var\(--azul\)/, 'el ícono, en su tinta');
    assert.ok(/algo nuevo/.test(opciones.find(x => x.textContent.includes('historia')).textContent), 'lo nuevo, dicho');
    tecla(menu.querySelector('input'), 'ArrowDown');
    tecla(menu.querySelector('input'), 'Enter');
    await dormir(80);
    assert.equal(abiertas.at(-1), 'historia', 'lo elegido se abre');
    assert.ok(!tab('historia').classList.contains('fuera'), 'y queda a la vista');
    assert.equal(document.activeElement, tab('historia'), 'con el foco en ella, para seguir con las flechas');
    // ⎋ cierra el menú sin abrir nada, y el foco vuelve al «⋯»
    mas().focus();
    tecla(mas(), ' ');
    await dormir(30);
    tecla(q('dialog input'), 'Escape');
    await dormir(30);
    assert.equal(abiertas.at(-1), 'historia');
    assert.equal(document.activeElement, mas(), '⎋: el foco, de vuelta en el «⋯»');
    // al ensancharse, todas de nuevo
    fila = 1000;
    PW.acomodar(q('.pestanas'));
    assert.deepEqual(fuera(), []);
    assert.ok(mas().hidden && !mas().querySelector('.pestana-nuevo'));
    document.removeEventListener('click', alClic);
    PW.medir.ancho = el => el.getBoundingClientRect().width;
    aLaPagina.length = 0;
}

// ── el modelo de mentira: dos mundos, hilos de cada uno, agentes y uno que pide esconderse ──
const hilo = (nombre, o = {}) => ({ id: `@${nombre.length}`, nombre, vivo: true, activo: false, archivado: false, vinculado: true,
    ruta: `/casa/${nombre}`, relativa: nombre.toLowerCase(), prioridad: 0, atencion: 'ninguna', visto: null, tiempo: 0, sesiones: [], ...o });
modelo.leido = true; modelo.viva = true;
// (después de enviar, la página relee los hilos: aquí no hay a quién)
modelo.sondear = async () => {};
modelo.secciones = [
    { clave: 'agente:cartero', nombre: 'Cartero', hilos: ['Cartero'], grupo: 'agentes', mundo: 'trabajo' },
    { clave: 'agente:archivista', nombre: 'Archivista', hilos: ['Archivista'], grupo: 'agentes' },
    { clave: 'agente:huerta', nombre: 'Huerta', hilos: ['Huerta'], grupo: 'agentes', mundo: 'personal' },
    { clave: 'agente:jardin', nombre: 'Jardín', hilos: ['Jardín'], grupo: 'agentes', mundo: 'personal', fuera_de_su_mundo: 'esconder' },
];
const reciente = new Date(Date.now() - 3600_000).toISOString();
modelo.hilos = [
    hilo('Faro', { mundo: 'trabajo', actividad: reciente }),
    hilo('Molino', { mundo: 'trabajo', vivo: false }),
    hilo('Viejo', { mundo: 'trabajo', archivado: true }),
    hilo('Libre'),
    hilo('Casa', { mundo: 'personal', actividad: reciente }),
    hilo('Cartero', { mundo: 'trabajo', agente: 'cartero' }),
    hilo('Jardín', { mundo: 'personal', agente: 'jardin' }),
    hilo('Jardín › T12 la poda', { mundo: 'personal', agente: 'jardin', padre: 'Jardín' }),
    hilo('Lejano', { mundo: 'trabajo', remoto: 'servidor' }),
];
mundo.recibir({ mundos: [{ nombre: 'trabajo', color: '', horario: [] }, { nombre: 'personal', color: '', horario: [] }], mundos_fuera: 'trabajo' });
assert.equal(mundo.puesto().mundo, 'trabajo');

const FILA = { texto: 'Pedir las bolsas', id: 'T84', ref: 'T84', proveedor: 'tareas', direccion: 'tarea:T84', ficha: true, hecho: false, en_curso: false,
    origen: 'tareas', cuando: null, url: '', hilo: '', ruta: '' };
const montar = c => { document.body.innerHTML = MW.barra(c); return q('.mensaje'); };
const campo = () => q('.mensaje-campo');
const escribir = t => { campo().value = t; campo().dispatchEvent(new w.Event('input', { bubbles: true })); };

// ── 3. el selector respeta el mundo: solo lo del puesto; en el orden y con los íconos de ⌘K ──
{
    montar({ direccion: 'tarea:T84', fila: FILA, sobre: 'T84' });
    await dormir(20);
    const nombres = () => MW.opciones(MW.estado('tarea:T84')).map(o => (o.separador ? `[${o.label}]` : o.label));
    const esperado = ['conversar sobre esto', 'su hilo · Faro', 'hilo nuevo', '[hilos]', 'Libre', 'Molino', 'Viejo', '[agentes]', 'Cartero', 'Archivista'];
    assert.deepEqual(nombres(), esperado, 'conversar (web/conversar.ts), su hilo, uno nuevo, los hilos (abiertos y recientes primero) y los agentes: los del trabajo y los sin mundo');
    // ⌘K, lo mismo: nada de otro mundo
    {
        const [fh, fa] = buscadorHilos.fuentes({ otras: () => [], mostrar() {}, orden() {} });
        const k = [...fh.resultados(''), ...fa.resultados('')].map(r => r.titulo);
        assert.ok(k.includes('Faro') && k.includes('Cartero') && !k.some(t => ['Casa', 'Huerta'].includes(t) || t.startsWith('Jardín')), '⌘K no nombra lo de otro mundo');
    }
    // los íconos de ⌘K: abierto lleno, sin ventana vacío, archivado su ícono, el agente el suyo; y sus tintas
    const op = Object.fromEntries(MW.opciones(MW.estado('tarea:T84')).map(o => [o.label, o]));
    assert.equal(op.Libre.icono, I.lleno); assert.equal(op.Molino.icono, I.vacio); assert.equal(op.Viejo.icono, I.archivar);
    assert.equal(op.Cartero.icono, I.agente);
    assert.deepEqual([op.Libre.color, op.Cartero.color, op['hilo nuevo'].color], ['azul', 'violeta', 'verde']);
    // en personal, lo de personal (y el que pide esconderse, en su mundo, sí)
    mundo.poner('personal');
    assert.deepEqual(nombres().filter(n => !n.startsWith('su hilo') && n !== 'hilo nuevo' && n !== 'conversar sobre esto'),
        ['[hilos]', 'Casa', 'Libre', 'Jardín › T12 la poda', '[agentes]', 'Jardín', 'Archivista', 'Huerta'],
        'en personal, lo suyo (el hijo de un agente, como en ⌘K; el agente con su hilo abierto, primero)');
    mundo.poner('trabajo');
    // uno de otra máquina, solo con bus
    modelo.hayBus = true;
    assert.ok(nombres().includes('Lejano'), 'con bus, el de otra máquina');
    modelo.hayBus = false;
}

// ── 4. la barra: de fábrica, lo que manda, las teclas y lo que dice ──
{
    MW.olvidar(); pedidos.length = 0;
    const el = montar({ direccion: 'tarea:T84', fila: FILA, sobre: 'T84' });
    assert.ok(el.classList.contains('buscando'), 'mientras telar dice cuál es su hilo, «buscando»');
    assert.equal(q('.mensaje-destino-nombre').textContent, 'su hilo');
    assert.equal(document.activeElement, document.body, 'no toma el foco al pintarse');
    await dormir(20);
    assert.deepEqual(pedidos.map(p => p.ruta), ['/api/actuar/adonde'], 'le pregunta a telar adónde, una vez');
    assert.deepEqual(pedidos[0].cuerpo, { direccion: 'tarea:T84', fila: FILA }, 'con la dirección y la fila');
    assert.equal(q('.mensaje-destino-nombre').textContent, 'Faro', 'llegó: su hilo es Faro');
    assert.ok(!q('.mensaje').classList.contains('buscando'));
    assert.match(campo().placeholder, /^escríbele a Faro sobre T84 · ⏎ envía, ⇧⏎ línea nueva$/);
    assert.equal(document.activeElement, document.body, 'ni al llegar su hilo');
    // escribir: el borrador de la tarea (el mismo de la ventana de la instrucción) y enviar, encendido
    campo().focus();
    escribir('revisa si contestó');
    assert.ok(q('.mensaje-enviar').classList.contains('listo'));
    assert.equal(JSON.parse(sessionStorage.getItem('telar.escrito.instruccion:tarea:T84')).texto, 'revisa si contestó', 'el borrador de la instrucción');
    // las letras son del campo: no llegan a los atajos del dashboard; ⌘K sí
    aLaPagina.length = 0;
    tecla(campo(), 'a'); tecla(campo(), '/'); tecla(campo(), 'k', { metaKey: true });
    assert.deepEqual(aLaPagina, ['k'], 'una letra no es un atajo mientras se escribe aquí; ⌘K, sí');
    // ⇧⏎ es una línea nueva (no envía); ⏎ envía
    tecla(campo(), 'Enter', { shiftKey: true });
    await dormir(10);
    assert.ok(!pedidos.some(p => p.ruta === '/api/actuar'), '⇧⏎ no envía');
    const t0 = pedidos.length;
    tecla(campo(), 'Enter');
    assert.equal(campo().value, '', 'lo escrito sale del campo al tiro');
    assert.match(q('.mensaje-dijo').textContent, /enviando a «Faro»/);
    await dormir(20);
    const enviado = pedidos.slice(t0).find(p => p.ruta === '/api/actuar');
    assert.deepEqual(enviado.cuerpo, { nota: 'revisa si contestó', direccion: 'tarea:T84', fila: FILA }, 'lo de la instrucción: la cosa y lo escrito, a su hilo');
    assert.ok(q('.mensaje-dijo.estado-llego'), 'llegó');
    assert.equal(q('.mensaje-dijo .mensaje-a').dataset.mensajeAbrir, 'hilo:Faro', 'a quién, con enlace a su hilo');
    assert.equal(sessionStorage.getItem('telar.escrito.instruccion:tarea:T84'), null, 'sin borrador');
    assert.equal(document.activeElement, campo(), 'el foco sigue en el campo');
    // ⎋ suelta el campo (y no sigue a la página: ahí sería «volver»)
    aLaPagina.length = 0;
    tecla(campo(), 'Escape');
    assert.notEqual(document.activeElement, campo());
    assert.deepEqual(aLaPagina, []);
}

// ── 4b. una tarea sin proyecto: la recibe un hilo del agente para ella, y la línea dice ese, no solo el agente ──
{
    const antes = [actuar, adonde], abiertas = [];
    const HILO = 'Cartero › T45 Comprar pan';
    adonde = { destino: 'Cartero', como: 'agente', maquina: '', carpeta: '', nuevo: true, contexto: '', falta: '', titulo: 'Comprar pan', propio: false };
    actuar = () => ({ destino: HILO, como: 'encargado', prompt: '…', maquina: 'servidor' });
    montar({ direccion: 'tarea:T45', sobre: 'T45' });
    await dormir(20);
    assert.equal(q('.mensaje-destino-nombre').textContent, 'Cartero', 'antes de enviar, el agente');
    escribir('¿alcanza para dos?');
    q('.mensaje-enviar').click();
    await dormir(20);
    assert.ok(q('.mensaje-dijo.estado-llego'));
    assert.match(q('.mensaje-dijo').textContent, /enviado a «Cartero › T45 Comprar pan».*en servidor/, 'el hilo de la tarea, y en qué máquina');
    UI.usarNavegacion({ mostrar: que => abiertas.push(que), ordenes: {} });
    q('.mensaje-dijo .mensaje-a').click();
    assert.deepEqual(abiertas.map(decodeURIComponent), [`obj:hilo:${HILO}@servidor`], 'un clic abre ese hilo, allá');

    // los errores, cada uno a la vista con su motivo y lo escrito de vuelta: el servidor, la red y un destino que no está
    for (const [falla, dice] of [
        [() => ({ error: 'Cartero vive en servidor y el bus no llegó: fuera de línea' }), /no se envió a «Cartero».*fuera de línea/],
        [() => { throw new Error('se cortó'); }, /no se envió a «Cartero».*la API no respondió: se cortó/],
        [() => ({ error: 'no hay un hilo «Fantasma»' }), /no se envió a «Cartero».*no hay un hilo «Fantasma»/],
    ]) {
        actuar = falla;
        escribir('sigue ahí');
        q('.mensaje-enviar').click();
        await dormir(20);
        assert.ok(q('.mensaje-dijo.estado-error .mensaje-dijo-circulo .circulo'), 'el aro, en el tono de peligro');
        assert.match(q('.mensaje-dijo').textContent, dice);
        assert.equal(campo().value, 'sigue ahí', 'lo escrito vuelve');
    }
    [actuar, adonde] = antes;
    montar({ direccion: 'tarea:T84', fila: FILA, sobre: 'T84' });
    await dormir(20);
}

// ── 5. si no llega: por qué, y lo escrito vuelve; repintar no pierde nada ──
{
    actuar = () => ({ error: 'telar no contesta' });
    campo().focus(); escribir('otra cosa');
    q('.mensaje-enviar').click();
    await dormir(20);
    assert.ok(q('.mensaje-dijo.estado-error'));
    assert.match(q('.mensaje-dijo').textContent, /no se envió a «Faro».*telar no contesta/);
    assert.equal(campo().value, 'otra cosa', 'lo escrito vuelve');
    actuar = cuerpo => ({ destino: cuerpo.a || 'Faro', como: 'enviado', prompt: '…', maquina: cuerpo.a === 'Lejano' ? 'servidor' : '' });
    // repintar (el dashboard, cada minuto): lo escrito, el foco y el cursor, donde estaban
    campo().focus(); campo().setSelectionRange(2, 4);
    const antes = MW.foco(document.body);
    document.body.innerHTML = MW.barra({ direccion: 'tarea:T84', fila: FILA, sobre: 'T84' });
    MW.alPintar(document.body, antes);
    assert.equal(campo().value, 'otra cosa');
    assert.equal(document.activeElement, campo());
    assert.deepEqual([campo().selectionStart, campo().selectionEnd], [2, 4]);
    assert.ok(q('.mensaje-dijo.estado-error'), 'y lo último que pasó');
    // sin el foco antes, repintar no lo toma
    campo().blur();
    const nada = MW.foco(document.body);
    document.body.innerHTML = MW.barra({ direccion: 'tarea:T84', fila: FILA, sobre: 'T84' });
    MW.alPintar(document.body, nada);
    assert.notEqual(document.activeElement, campo());
}

// ── 6. elegir a quién: un agente, uno nuevo; lo que manda cambia ──
{
    MW.olvidar(); pedidos.length = 0; sessionStorage.clear();
    montar({ direccion: 'tarea:T84', fila: FILA, sobre: 'T84' });
    await dormir(20);
    q('.mensaje-destino').click();
    await dormir(20);
    const menu = document.querySelector('dialog[open]');
    assert.ok(menu, 'un clic en el destino abre la lista');
    const titulo = f => f.querySelector('.item-titulo').textContent;
    const filas = [...menu.querySelectorAll('.item[data-k]')].map(titulo);
    assert.deepEqual(filas, ['conversar sobre esto', 'su hilo · Faro', 'hilo nuevo', 'Libre', 'Molino', 'Viejo', 'Cartero', 'Archivista'], 'la lista (ui.menu, filas item()), del mundo puesto');
    [...menu.querySelectorAll('.item[data-k]')].find(f => titulo(f) === 'Cartero').click();
    await dormir(20);
    assert.equal(q('.mensaje-destino-nombre').textContent, 'Cartero', 'elegido');
    assert.equal(document.activeElement, campo(), 'el foco, al campo: se eligió para escribir');
    escribir('ordénalo');
    tecla(campo(), 'Enter', { metaKey: true });
    await dormir(20);
    assert.deepEqual(pedidos.find(p => p.ruta === '/api/actuar').cuerpo, { nota: 'ordénalo', direccion: 'tarea:T84', fila: FILA, a: 'Cartero' }, '⌘⏎ también envía, al agente');
    assert.equal(q('.mensaje-dijo .mensaje-a').dataset.mensajeAbrir, 'hilo:Cartero');
    // lo elegido queda para esa tarea al repintar
    document.body.innerHTML = MW.barra({ direccion: 'tarea:T84', fila: FILA, sobre: 'T84' });
    assert.equal(q('.mensaje-destino-nombre').textContent, 'Cartero');
}

// ── 7. sin hilo propio, sin cosa, y otro mundo pedido ──
{
    MW.olvidar(); sessionStorage.clear();
    adonde = { ...adonde, destino: '', como: '', falta: 'no encuentro el pendiente «T9»', nuevo: false };
    montar({ direccion: 'tarea:T9', fila: { ...FILA, id: 'T9', ref: 'T9', direccion: 'tarea:T9' }, sobre: 'T9' });
    await dormir(20);
    assert.equal(q('.mensaje-destino-nombre').textContent, 'Cartero', 'sin su hilo: el primer agente del mundo puesto, como la ventana');
    assert.match(q('.mensaje-destino').title, /no encuentro el pendiente/, 'y dice por qué');
    assert.ok(!MW.opciones(MW.estado('tarea:T9')).some(o => o.label.startsWith('su hilo') || o.label === 'hilo nuevo'), 'sin su hilo ni uno nuevo en la lista');
    // sin cosa: `[instruccion] destino`, si se ve; si no, uno nuevo
    modelo.instruccionA = 'Archivista';
    montar({ contexto: { texto: 'un chat\ncon líneas', titulo: 'Ana', origen: 'la pestaña «chat»' }, nombre: 'Chat con Ana' });
    assert.equal(q('.mensaje-destino-nombre').textContent, 'Archivista');
    modelo.instruccionA = 'Huerta';
    montar({ contexto: { texto: 'otro', titulo: 'Bea', origen: 'x' }, nombre: 'Chat con Bea' });
    assert.equal(q('.mensaje-destino-nombre').textContent, 'hilo nuevo', 'el de `[instruccion] destino` es de otro mundo: uno nuevo');
    pedidos.length = 0;
    escribir('resúmelo'); tecla(campo(), 'Enter');
    await dormir(20);
    assert.deepEqual(pedidos.find(p => p.ruta === '/api/actuar').cuerpo,
        { nota: 'resúmelo', nuevo: true, nombre: 'Chat con Bea', contexto: { texto: 'otro', titulo: 'Bea', origen: 'x' } }, 'un hilo nuevo con su nombre y el contexto libre');
    // uno pedido que no está en ninguna parte: no cae en otro; se espera y, si no aparece, se pide elegir
    MW.olvidar(); pedidos.length = 0;
    montar({ contexto: { texto: 'algo', titulo: 'x', origen: 'y' }, a: 'Fantasma', llave: 'fantasma' });
    assert.equal(q('.mensaje-destino-nombre').textContent, 'Fantasma');
    assert.ok(q('.mensaje').classList.contains('buscando'));
    escribir('hola'); tecla(campo(), 'Enter');
    // (se rinde a los 10 s; en una máquina cargada, algo más)
    for (let i = 0; i < 100 && !/no encuentro/.test(q('.mensaje-dijo').textContent); i++) await dormir(200);
    assert.ok(!pedidos.some(p => p.ruta === '/api/actuar'), 'no se envía a nadie');
    assert.match(q('.mensaje-dijo').textContent, /no encuentro a «Fantasma»: elige a quién/);
    // un destino pedido de otro mundo no se respeta: el de fábrica
    MW.olvidar();
    adonde = { ...adonde, destino: 'Faro', como: 'hilo', falta: '' };
    montar({ direccion: 'tarea:T84', fila: FILA, a: 'Casa' });
    await dormir(20);
    assert.equal(q('.mensaje-destino-nombre').textContent, 'Faro', 'pedir uno de otro mundo no lo trae');
}

// ── 7b. recién abierta la página (sin los hilos leídos): no cae en otro; espera, y envía al pedido ──
{
    MW.olvidar(); sessionStorage.clear(); pedidos.length = 0;
    modelo.leido = false;
    montar({ contexto: { texto: 'algo', titulo: 'x', origen: 'y' }, a: 'Libre', llave: 'recien' });
    assert.ok(q('.mensaje').classList.contains('buscando'), 'sin los hilos leídos, «buscando»');
    assert.equal(q('.mensaje-destino-nombre').textContent, 'Libre', 'con el nombre pedido');
    escribir('hola'); tecla(campo(), 'Enter');
    await dormir(300);
    assert.ok(!pedidos.some(p => p.ruta === '/api/actuar'), 'enviar espera a saber a quién (no abre uno nuevo)');
    modelo.leido = true;
    await dormir(400);
    assert.deepEqual(pedidos.find(p => p.ruta === '/api/actuar')?.cuerpo, { nota: 'hola', a: 'Libre', contexto: { texto: 'algo', titulo: 'x', origen: 'y' } },
        'leídos, al pedido');
}

// ── 7c. un destino propio de la vista (`propio`: el comentario de una lectura): de entrada, primero en la lista; lo
//    escrito va a la vista, no a /actuar; si no queda, vuelve con el porqué; y se puede elegir un hilo igual ──
{
    MW.olvidar(); sessionStorage.clear(); pedidos.length = 0;
    const llegados = [];
    let falla = '';
    const propio = { nombre: 'comentario', icono: 'C', color: 'violeta', detalle: 'queda en la ficha', placeholder: 'escribe un comentario',
        dicho: 'guardado en la ficha', enviar: async t => { llegados.push(t); return falla || undefined; } };
    const c = { contexto: { texto: 'la lectura', titulo: 'Rojas', origen: 'la pestaña «leer»' }, nombre: 'Rojas', llave: 'leer:l:k', a: MW.PROPIO, propio };
    montar(c);
    assert.equal(q('.mensaje-destino-nombre').textContent, 'comentario', 'de entrada, el propio');
    assert.equal(campo().placeholder, 'escribe un comentario', 'con lo que dice su campo');
    assert.ok(!q('.mensaje').classList.contains('buscando'), 'no espera a nadie');
    assert.deepEqual(MW.opciones(MW.estado('leer:l:k')).slice(0, 3).map(o => o.valor), [MW.PROPIO, MW.CONVERSAR, MW.NUEVO], 'primero en la lista, y después conversar y uno nuevo');
    escribir('una frase\ncon dos líneas'); tecla(campo(), 'Enter');
    await dormir(20);
    assert.deepEqual(llegados, ['una frase\ncon dos líneas'], 'a la vista, tal cual');
    assert.ok(!pedidos.some(p => p.ruta === '/api/actuar'), 'no va a ningún hilo');
    assert.equal(campo().value, '', 'el campo queda vacío');
    assert.match(q('.mensaje-dijo').textContent, /enviado.*guardado en la ficha/);
    // no quedó: vuelve, con el porqué
    falla = 'el proveedor no contestó';
    escribir('otra'); tecla(campo(), 'Enter');
    await dormir(20);
    assert.equal(campo().value, 'otra', 'lo escrito vuelve');
    assert.match(q('.mensaje-dijo').textContent, /no se envió.*el proveedor no contestó/);
    // elegir un hilo nuevo: lo escrito va a /actuar, con la lectura de contexto
    falla = '';
    const ops = MW.opciones(MW.estado('leer:l:k'));
    assert.ok(ops.some(o => o.valor === MW.NUEVO));
    pedidos.length = 0;
    // (otra barra, que parte en uno nuevo: lo escrito que no se mandó guarda el destino de esa, el propio)
    MW.olvidar(); sessionStorage.clear(); localStorage.clear();
    montar({ ...c, a: MW.NUEVO });
    escribir('conversemos esto'); tecla(campo(), 'Enter');
    await dormir(20);
    assert.deepEqual(pedidos.find(p => p.ruta === '/api/actuar')?.cuerpo, { nota: 'conversemos esto', nuevo: true, nombre: 'Rojas', contexto: c.contexto },
        'con otro destino, la barra de siempre');
}

// ── 8. la lista de tareas: arriba el buscador y los filtros, las filas, y abajo las acciones de la elegida; de cuál se habla ──
{
    MW.olvidar();
    yo.persona = 'ana';
    const fila = (id, o = {}) => ({ ...FILA, texto: `la tarea ${id}`, id, ref: id, direccion: `tarea:${id}`, ...o });
    const DIA = { ahora: '2026-11-24T10:00:00', fecha: '2026-11-24', nombreDia: 'martes', semana: 48, agenda: [], declarados: ['tareas'], fallas: [],
        pendientes: [fila('T1'), fila('T2', { cuando: '2026-11-23' }), fila('T3', { tamano: 'larga', cuando: '2026-11-24' }),
            fila('T4', { cuando: '2026-08-01' }), fila('T5', { dueno: 'leo' })] };
    let pintado = '', parciales = [];
    const tablero = {
        pantalla: 'revisar', teclas: new Map(), ir(p) { this.pantalla = p; }, pintar(h) { pintado = h.join(''); }, montar() {},
        parcial(id, h) { parciales.push(id); const el = document.getElementById(id); if (el) el.innerHTML = h; },
        dia: () => DIA, diaLeido: async () => {}, actualizar: async () => {}, tareas: { decididas: new Set(), olvidarFicha() {} },
        proyectos: { deFila: () => undefined, asegurar: async () => false },
    };
    const f = new PantallaListaTareas(tablero);
    f.pintar();
    const i = s => pintado.indexOf(s);
    assert.ok(i('id="revisar" class="lista-tareas a-sangre"') >= 0, 'de borde a borde');
    assert.ok(i('id="buscar-t"') >= 0 && i('id="buscar-t"') < i('class="filtros') && i('class="filtros') < i('id="tareas-t"')
        && i('id="tareas-t"') < i('pie-acciones'), 'de arriba abajo: buscador, filtros, filas, acciones');
    assert.ok(!pintado.includes('class="mensaje'), 'sin barra propia: la de la página (web/barra-unica.ts) habla de la elegida');
    document.body.innerHTML = pintado;
    const refs = () => [...document.querySelectorAll('#tareas-t .tarea')].map(t => JSON.parse(t.dataset.valor)[1]);
    // todas, sin tope: primero las vencidas, después la de hoy, y lo demás por urgencia
    assert.equal(refs().length, 5, 'todas las pendientes, sin tope');
    assert.deepEqual(refs().slice(0, 2), ['T4', 'T2'], 'arriba las vencidas, la más vencida primero');
    assert.ok(q('#tareas-t .tarea').classList.contains('activa'), 'elegida, la primera');
    assert.equal(f.abierto(), undefined, 'la primera no la eligió la persona: se habla de la pantalla');
    assert.ok(q('.tarea[data-tamano="larga"]') && !q('.tarea').firstElementChild, 'el tamaño, en sus datos; lo que va en cada fila lo pone la vista (por-partes.ts)');
    assert.ok(q('.filtros-op[data-id="ver:mias"]'), 'qué ver, a la vista');
    assert.ok(q('.filtros-grupo[data-grupo="tamano"]'), 'el tamaño (lo que eran gestión y concentración), un filtro');
    // elegir otra: la marca y el pie, sin repintar la lista
    parciales = [];
    const antes = pintado;
    const otra = [...document.querySelectorAll('#tareas-t .tarea')].find(t => t.dataset.valor.includes('"T5"'));
    f.acciones['tareas-elegir'](otra.dataset.valor);
    assert.equal(pintado, antes, 'elegir no repinta');
    assert.deepEqual(parciales, ['tareas-pie'], 'solo su pie: el detalle, cerrado, lo abre su nombre');
    assert.ok(otra.classList.contains('activa') && document.querySelectorAll('#tareas-t .tarea.activa').length === 1, 'la elegida, marcada');
    assert.deepEqual([f.abierto().direccion, f.abierto().sobre, f.abierto().clase], ['tarea:T5', 'tarea:T5', 'cosa'], 'elegida a mano: se habla de ella, por su dirección');
    assert.equal(otra.dataset.resp, 'leo', 'la delegada, con su responsable');
    // el pie de una larga: bloquear tiempo
    f.acciones['tareas-elegir']([...document.querySelectorAll('#tareas-t .tarea')].find(t => t.dataset.valor.includes('"T3"')).dataset.valor);
    assert.match(q('#tareas-pie').textContent, /bloquear tiempo/);
    // sin pendientes, ni acciones ni de qué hablar
    DIA.pendientes = [];
    f.pintar();
    assert.ok(!pintado.includes('pie-acciones') && !f.abierto(), 'nada que decidir: sin acciones, y se habla de la pantalla');
}

// ── 9. en el teléfono (el teclado de la pantalla): ⏎ es una línea nueva, se envía con el ícono, y la ayuda no dice ⏎ ──
{
    MW.olvidar(); pedidos.length = 0; sessionStorage.clear();
    actuar = cuerpo => ({ destino: cuerpo.a || 'Faro', como: 'enviado', prompt: '…' });
    adonde = { ...adonde, destino: 'Faro' };
    enTactil = true;
    try {
        montar({ direccion: 'tarea:T84', fila: FILA, sobre: 'T84' });
        await dormir(20);
        assert.equal(campo().placeholder, 'escríbele a Faro sobre T84', 'sin «⏎ envía»: en el teléfono, ⏎ no envía');
        campo().focus(); escribir('una línea');
        aLaPagina.length = 0;
        const ev = new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
        campo().dispatchEvent(ev);
        await dormir(10);
        assert.ok(!ev.defaultPrevented, '⏎ queda en el campo: una línea nueva');
        assert.ok(!pedidos.some(p => p.ruta === '/api/actuar'), '⏎ no envía');
        assert.deepEqual(aLaPagina, [], 'ni sigue a los atajos');
        assert.equal(campo().value, 'una línea');
        q('.mensaje-enviar').click();
        await dormir(20);
        assert.equal(pedidos.find(p => p.ruta === '/api/actuar')?.cuerpo.nota, 'una línea', 'el ícono envía');
        // ⌘⏎ (un teclado conectado) envía igual
        pedidos.length = 0;
        escribir('otra'); tecla(campo(), 'Enter', { metaKey: true });
        await dormir(20);
        assert.equal(pedidos.find(p => p.ruta === '/api/actuar')?.cuerpo.nota, 'otra', '⌘⏎ envía también en el teléfono');
    } finally { enTactil = false; }
}

console.log('mensaje: ok');
await w.happyDOM.close();
process.exit(0);
