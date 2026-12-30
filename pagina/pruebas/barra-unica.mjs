// Prueba de la barra de mensaje de la página (web/barra-unica.ts sobre web/mensaje.ts): una sola, siempre abajo, que habla de
// lo que está abierto. Con un DOM (happy-dom), un modelo de mentira y un telar de mentira (un fetch que anota lo que se le
// pide): nada sale de la prueba.
//
// · de qué habla, por su dirección (componentes/direccion.ts), con cómo se llama en el globo: la cosa elegida
//   («tarea:T84 ✕»), la pantalla con sus filtros («pestana:tareas?área=Norte») o el hilo que se mira (sin ficha: es el
//   destino); sin nada que decir, ninguna ficha; en la terminal, escondida; el contexto libre lleva esa dirección;
// · el destino abre su lista con un clic y lo elegido (otro hilo, un hilo nuevo) queda en la barra y va con lo escrito;
//   ponerla al día sin que nada cambie no reemplaza nada (un clic que empieza en un elemento y termina en su reemplazo no
//   llega: era por qué la lista no abría);
// · lo escrito es uno: abrir otra cosa lo deja en el campo (el mismo elemento, con su foco), y va sobre lo que esté abierto al
//   enviar; un contexto que es una función se arma en ese momento; si no se puede, no sale y lo escrito vuelve;
// · la ✕ escribe sin contexto y «+ T84» lo vuelve a poner; dura hasta que se abra otra cosa; en un hilo no lo cambia de
//   destino;
// · el destino propio de una lectura no se queda para la tarea que se abre después;
// · avisar varias veces la pone al día una;
// · encima (el visor): la barra se muda, habla de lo de arriba y vuelve; en desorden, también;
// · ⌥H: el foco va y ⎋ lo devuelve; sin barra, no;
// · escribirle a un hilo (web/escribirle.ts): a uno de aquí, por telar (`/hilos/escribir`, que mira si hay un diálogo) y nunca
//   por su terminal, y otro ⏎ solo si lo escrito no aparece en su conversación; con un diálogo, dice que quedó en su casilla y
//   no hay otro ⏎; si no sale, lo dice; a uno de otra máquina, un mensaje;
// · en el código: ninguna pantalla pone una barra propia, y solo la terminal pega y manda por `/pty`.
//
// Corre en Node: npm run prueba:barra-unica
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(aqui, '..', 'src');
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'barra-unica-')), 'barra.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'Node', 'Event',
    'KeyboardEvent', 'MouseEvent', 'getComputedStyle', 'requestAnimationFrame', 'innerWidth', 'innerHeight', 'sessionStorage', 'localStorage', 'location'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.matchMedia = w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });

const pedidos = [];
let conversado = [];
let escribe = p => json({ hilo: p.hilo, como: 'enviado', aviso: '' });
const json = d => ({ ok: true, status: 200, json: async () => d, text: async () => JSON.stringify(d) });
globalThis.fetch = w.fetch = async (url, init = {}) => {
    const u = new URL(String(url), 'http://localhost'), cuerpo = init.body ? JSON.parse(init.body) : undefined;
    pedidos.push({ ruta: u.pathname, cuerpo });
    if (u.pathname === '/api/actuar/adonde') return json({ destino: 'Faro', como: 'hilo', maquina: '', carpeta: 'casa/faro', nuevo: true, contexto: '', falta: '', titulo: '', propio: false });
    if (u.pathname === '/api/actuar') return json({ destino: cuerpo.a ?? 'Faro', como: 'enviado', prompt: cuerpo.nota });
    if (u.pathname === '/api/hilos/leer') return json({ turnos: conversado });
    if (u.pathname === '/api/hilos/escribir') return escribe(cuerpo);
    if (u.pathname === '/api/mensajes') return json({ despertado: '' });
    if (u.pathname === '/api/conversar') return json({ conversaciones: {} });
    return json({});
};

await build({
    stdin: { contents: `export * as MW from './web/mensaje'; export * as BU from './web/barra-unica'; export { modelo } from './modelo'; export * as mundo from './web/mundo';
        export { canal } from './web/escribirle';`,
        resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { MW, BU, modelo, mundo, canal } = require(outfile);
const dormir = (ms = 20) => new Promise(r => setTimeout(r, ms));
const q = s => document.querySelector(s);
const campo = () => q('#pie .mensaje-campo');
const ficha = () => q('#pie .mensaje-sobre');
// la dirección que se ve, sin su ícono
const dirDe = () => [...ficha().querySelectorAll('.direccion-tipo, .direccion-id')].map(x => x.textContent).join('');
const destino = () => q('#pie .mensaje-destino-nombre').textContent;
const escribir = t => { campo().value = t; campo().dispatchEvent(new w.Event('input', { bubbles: true })); };
const tecla = (el, key, o = {}) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o }));
const mandados = () => pedidos.filter(p => p.ruta === '/api/actuar').map(p => p.cuerpo);
const mandar = async t => { pedidos.length = 0; if (t) escribir(t); tecla(campo(), 'Enter'); await dormir(40); return mandados()[0]; };

const hilo = nombre => ({ id: `@${nombre}`, nombre, vivo: true, activo: false, archivado: false, vinculado: true, ruta: '/casa', relativa: '', prioridad: 0, atencion: 'ninguna', visto: null, tiempo: 0, sesiones: [] });
modelo.leido = true; modelo.viva = true; modelo.sondear = async () => {}; modelo.secciones = [];
modelo.hilos = [hilo('Faro'), hilo('Huerto'), hilo('Escritorio')];
modelo.instruccionA = 'Escritorio';
mundo.recibir({ mundos: [], mundos_fuera: '' });
MW.atender(document);

const TAREA = id => ({ llave: `tarea:${id}`, direccion: `tarea:${id}`, sobre: `tarea:${id}`, titulo: `${id} · Pedir dos muestras`, clase: 'cosa' });
let filtro = 'área Norte';
// (cada vez que se le pregunta, como panel.ts: la dirección con los filtros de ese momento)
const PANTALLA = () => ({ llave: 'pantalla:tareas', get sobre() { return `pestana:tareas?${filtro.replace(' ', '=')}`; }, get titulo() { return `tareas · ${filtro}`; }, clase: 'pantalla', conversar: false,
    contexto: () => ({ titulo: 'tareas', origen: 'la pestaña «tareas»', texto: `filtros: ${filtro}` }) });
const alHilo = [];
const HILO = nombre => ({ llave: `hilo:${nombre}`, sobre: `hilo:${nombre}`, clase: 'hilo', a: MW.PROPIO, conversar: false,
    propio: { nombre, icono: 'h', color: 'azul', detalle: 'este hilo', placeholder: `escríbele a ${nombre}`, enviar: async t => { alHilo.push([nombre, t]); return { dicho: '' }; } },
    contexto: { titulo: nombre, origen: 'la página', texto: `mira ${nombre}` } });
let abierto = TAREA('T84');
const abrir = async a => { abierto = a; BU.alDia(); await dormir(); };

document.body.innerHTML = '<main><button id="lista">lista</button></main><div id="pie" hidden></div>';
BU.montar(q('#pie'), () => abierto);
await dormir();

// ── 1. de qué habla ──
{
    assert.ok(!q('#pie').hidden && document.querySelectorAll('.mensaje').length === 1, 'una, a la vista');
    const dir = ficha().querySelector('.direccion');
    assert.equal(dirDe(), 'tarea:T84', 'su dirección, entera');
    assert.equal(dir.dataset.tipo, 'tarea', 'con el ícono de su clase');
    assert.equal(dir.querySelector('.direccion-tipo').textContent, 'tarea:');
    assert.match(dir.title, /T84 · Pedir dos muestras/, 'cómo se llama, en el globo');
    assert.ok(ficha().querySelector('[data-mensaje-sobre="quitar"]'), 'con su ✕');
    assert.equal(destino(), 'Faro', 'a su hilo');
    assert.doesNotMatch(campo().placeholder, /T84/, 'el campo no repite lo que ya dice la ficha');
    await abrir(PANTALLA());
    assert.equal(dirDe(), 'pestana:tareas?área=Norte', 'la pantalla, por su dirección con sus filtros');
    assert.match(ficha().querySelector('.direccion').title, /tareas · área Norte/);
    assert.equal(destino(), 'Escritorio', 'al destino general');
    await abrir(HILO('Huerto'));
    assert.equal(ficha(), null, 'en un hilo no hay ficha: es a quién se le escribe');
    assert.equal(destino(), 'Huerto');
    await abrir({ llave: 'pagina', sobre: '', clase: 'pantalla', conversar: false });
    assert.equal(ficha(), null, 'sin nada de qué hablar, sin ficha');
    assert.equal(destino(), 'Escritorio');
    await abrir(undefined);
    assert.ok(q('#pie').hidden, 'en la terminal, sin barra');
    assert.equal(BU.ir(), false);
}

// ── 1b. el destino: su lista, con un clic ──
{
    await abrir(TAREA('T84'));
    const el = q('#pie .mensaje-destino'), fila = q('#pie .mensaje'), sobre = ficha(), lugar = campo();
    // ponerla al día sin que cambie nada no reemplaza nada: el mousedown y el mouseup caen en el mismo elemento
    el.dispatchEvent(new w.MouseEvent('mousedown', { bubbles: true }));
    for (let i = 0; i < 5; i++) { BU.alDia(); await dormir(5); }
    document.body.classList.remove('nada');
    await dormir();
    assert.equal(q('#pie .mensaje-destino'), el, 'el mismo destino');
    assert.ok(q('#pie .mensaje') === fila && ficha() === sobre && campo() === lugar, 'la misma barra, la misma ficha, el mismo campo');
    el.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true }));
    const elegir = async nombre => {
        q('#pie .mensaje-destino').click();
        await dormir(40);
        const menu = q('.ventana-menu');
        assert.ok(menu, 'un clic en el destino abre su lista');
        const op = [...menu.querySelectorAll('.item[data-k]')].find(f => f.textContent.includes(nombre));
        assert.ok(op, `con «${nombre}»`);
        op.click();
        await dormir(40);
        assert.equal(q('.ventana-menu'), null, 'elegir la cierra');
    };
    await elegir('Huerto');
    assert.equal(destino(), 'Huerto', 'otro hilo: la barra cambia de destino');
    const a = await mandar('¿la regaste?');
    assert.deepEqual([a.a, a.direccion], ['Huerto', 'tarea:T84'], 'y lo escrito va a ese, sobre lo abierto');
    await elegir('hilo nuevo');
    assert.equal(destino(), 'hilo nuevo', 'un hilo nuevo');
    const n = await mandar('ábrelo');
    assert.ok(n.nuevo && !n.a, 'va a uno nuevo');
    await elegir('Faro');
    assert.equal(destino(), 'Faro');
}

// ── 2. lo escrito sigue, y va sobre lo que esté abierto al enviar ──
{
    await abrir(TAREA('T84'));
    const el = campo();
    el.focus();
    escribir('¿en qué quedó?');
    await abrir(TAREA('T9'));
    assert.equal(campo(), el, 'el mismo campo');
    assert.equal(document.activeElement, el, 'con su foco');
    assert.equal(el.value, '¿en qué quedó?', 'y lo escrito');
    assert.match(ficha().textContent, /T9/, 'pero ya es de lo otro');
    const m = await mandar();
    assert.deepEqual([m.nota, m.direccion], ['¿en qué quedó?', 'tarea:T9'], 'va sobre lo que está abierto');
    assert.equal(el.value, '');
    // la pantalla: el contexto se arma al enviar, con los filtros de ese momento
    await abrir(PANTALLA());
    filtro = 'área Sur';
    // (cambiar un filtro avisa: vista.ts, `cambio`)
    BU.alDia(); await dormir();
    const p = await mandar('¿qué está atrasado?');
    assert.equal(p.contexto.texto, 'filtros: área Sur', 'el de ese momento, no el de cuando se abrió');
    assert.equal(p.contexto.direccion, 'pestana:tareas?área=Sur', 'con la dirección que se veía: el agente la abre con telar objeto');
    assert.ok(!p.direccion);
    // si no se pudo armar, no sale nada y lo escrito vuelve
    await abrir({ ...PANTALLA(), contexto: async () => { throw new Error('x'); } });
    assert.equal(await mandar('otra'), undefined);
    assert.equal(campo().value, 'otra');
    assert.match(q('#pie .mensaje-dijo').textContent, /no pude armar el contexto/);
    escribir('');
}

// ── 3. la ✕: sin contexto, hasta abrir otra cosa ──
{
    await abrir(TAREA('T84'));
    ficha().querySelector('[data-mensaje-sobre="quitar"]').click();
    assert.ok(ficha().classList.contains('quitado'), '«+ T84»');
    assert.equal(destino(), 'Escritorio', 'sin contexto, al destino general');
    assert.equal(document.activeElement, campo(), 'para seguir escribiendo');
    const m = await mandar('algo suelto');
    assert.ok(!m.direccion && !m.contexto && !m.fila, 'va solo lo escrito');
    ficha().click();
    assert.ok(!ficha().classList.contains('quitado'), 'un clic lo vuelve a poner');
    ficha().querySelector('[data-mensaje-sobre="quitar"]').click();
    await abrir(TAREA('T9'));
    assert.ok(!ficha().classList.contains('quitado'), 'otra cosa trae el suyo');
    await abrir(TAREA('T84'));
    assert.ok(!ficha().classList.contains('quitado'), 'y al volver, también');
}

// ── 4. en un hilo se le escribe a él; lo elegido en otra parte no manda ahí ──
{
    await abrir(HILO('Huerto'));
    pedidos.length = 0;
    escribir('riega'); tecla(campo(), 'Enter'); await dormir();
    assert.deepEqual(alHilo, [['Huerto', 'riega']]);
    assert.equal(mandados().length, 0, 'no pasa por la instrucción');
    assert.equal(q('#pie .mensaje-dijo'), null, 'ya se ve en su conversación: la barra no lo repite');
    // una lectura va a su comentario; la tarea que se abre después con eso a medio escribir, a su hilo
    await abrir({ llave: 'leer:l:k', sobre: 'Rojas', clase: 'cosa', a: MW.PROPIO, contexto: { titulo: 'Rojas', origen: 'leer', texto: 'x' },
        propio: { nombre: 'comentario', icono: 'c', color: 'violeta', detalle: '', placeholder: 'comenta', enviar: async () => undefined } });
    assert.equal(destino(), 'comentario');
    escribir('a medias');
    await abrir(TAREA('T84'));
    assert.equal(destino(), 'Faro', 'el comentario no se queda');
    escribir('');
}

// ── 5. avisar varias veces, una puesta al día ──
{
    let veces = 0;
    const fuente = abierto;
    const soltar = BU.encima(q('#pie').parentElement, () => { veces++; return fuente; });
    veces = 0;
    BU.alDia(); BU.alDia(); BU.alDia();
    assert.equal(veces, 0, 'no en medio de lo que avisa');
    await dormir();
    assert.equal(veces, 1);
    soltar();
}

// ── 6. algo encima: la barra se muda, y vuelve ──
{
    await abrir(TAREA('T84'));
    const pie = q('#pie'), casa = pie.parentElement;
    escribir('sigo aquí');
    const visor = document.createElement('div'); document.body.append(visor);
    const soltar = BU.encima(visor, () => ({ llave: 'archivo:a.md', direccion: 'archivo:a.md', sobre: 'archivo:a.md#L3-L5', clase: 'cosa' }));
    assert.equal(pie.parentElement, visor, 'adentro de lo que se abrió');
    assert.equal(dirDe(), 'archivo:a.md#L3-L5');
    assert.equal(campo().value, 'sigo aquí');
    const otro = document.createElement('div'); document.body.append(otro);
    const soltarOtro = BU.encima(otro, () => ({ llave: 'archivo:b.md', direccion: 'archivo:b.md', sobre: 'b.md', clase: 'cosa' }));
    soltar();
    assert.equal(pie.parentElement, otro, 'se cierra la de abajo: sigue en la de arriba');
    soltarOtro(); soltarOtro();
    assert.equal(pie.parentElement, casa, 'de vuelta en la página');
    assert.match(ficha().textContent, /T84/);
    escribir('');
}

// ── 7. ⌥H y ⎋ ──
{
    q('#lista').focus();
    assert.equal(BU.ir(), true);
    assert.equal(document.activeElement, campo());
    tecla(campo(), 'Escape');
    assert.equal(document.activeElement, q('#lista'), '⎋ lo devuelve adonde estaba');
    // elegir una skill la deja al principio, en lugar de la que hubiera
    escribir('/vieja hazlo'); BU.anteponer('/nueva ');
    assert.equal(campo().value, '/nueva hazlo');
    escribir('');
}

// ── 8. escribirle a un hilo ──
{
    // los relojes, veinte veces más rápido (6 s al ⏎ de repuesto)
    const reloj = globalThis.setTimeout;
    globalThis.setTimeout = (f, ms, ...a) => reloj(f, (ms ?? 0) / 20, ...a);
    w.setTimeout = globalThis.setTimeout;
    const espera = ms => new Promise(r => reloj(r, ms));
    const enchufes = [];
    let abre = true;
    globalThis.WebSocket = class {
        constructor(url) { this.url = url; this.readyState = 0; this.dicho = []; enchufes.push(this); reloj(() => { if (abre) { this.readyState = 1; this.onopen?.(); } else { this.readyState = 3; this.onclose?.(); } }, 5); }
        send(x) { this.dicho.push(JSON.parse(x).d); }
        close() { this.readyState = 3; this.onclose?.(); }
    };
    const escritos = () => pedidos.filter(p => p.ruta === '/api/hilos/escribir').map(p => p.cuerpo);
    pedidos.length = 0;
    const c = canal({ hilo: 'Huerto', maquina: '' });
    assert.deepEqual(await c.enviar('dos\nlíneas'), { enCasilla: false, dicho: '' });
    assert.deepEqual(escritos(), [{ hilo: 'Huerto', texto: 'dos\nlíneas' }], 'lo teclea telar, que mira si hay un diálogo');
    assert.ok(c.ocupado(), 'falta saber si se tomó');
    await espera(420);
    assert.deepEqual(escritos().slice(1), [{ hilo: 'Huerto', repuesto: true }], 'no aparece en su conversación: ⏎ otra vez, también por telar');
    assert.ok(!c.ocupado());
    conversado = [[{ quien: 'usuario', texto: 'ya  está' }]];
    pedidos.length = 0;
    await c.enviar('ya está'); await espera(420);
    assert.equal(escritos().length, 1, 'ya está en la conversación: sin repuesto');
    // con un permiso en su pantalla: queda en la casilla, se dice, y nada más se aprieta
    conversado = [];
    pedidos.length = 0;
    escribe = p => json({ hilo: p.hilo, como: 'en su casilla', aviso: 'tiene un diálogo sin contestar' });
    const espero = await c.enviar('no lo borres');
    assert.ok(espero.enCasilla && /^en su casilla: .*permiso/.test(espero.dicho));
    await espera(420);
    assert.equal(escritos().length, 1, 'sin otro ⏎, que contestaría el permiso');
    escribe = () => ({ ok: false, status: 409, json: async () => ({ detail: '«Huerto» no está abierto: retómalo' }) });
    assert.deepEqual(await c.enviar('hola'), { error: '«Huerto» no está abierto: retómalo' });
    assert.equal(enchufes.length, 0, 'lo escrito nunca abrió su terminal');
    // las teclas que la persona aprieta para contestar un diálogo, sí
    c.teclear('1'); await espera(20);
    assert.match(enchufes[0].url, /^ws:.*\/pty\?hilo=Huerto/);
    assert.deepEqual(enchufes[0].dicho, ['1']);
    c.cerrar();
    abre = false;
    const fallas = [];
    const roto = canal({ hilo: 'Huerto', maquina: '' }, { fallo: q => fallas.push(q) });
    roto.teclear('1'); await espera(20);
    assert.deepEqual(fallas, ['no se pudo abrir su terminal']);
    roto.cerrar();
    pedidos.length = 0;
    const lejos = canal({ hilo: 'Vivero', maquina: 'servidor' });
    assert.ok(lejos.porMensaje);
    const x = await lejos.enviar('riega');
    assert.ok(x.enCasilla && /en su casilla/.test(x.dicho));
    assert.deepEqual(pedidos.find(p => p.ruta === '/api/mensajes').cuerpo, { para: 'Vivero', texto: 'riega', tipo: 'persona', de: 'el panel' }, 'a uno de otra máquina, un mensaje de la persona');
    lejos.cerrar();
    globalThis.setTimeout = w.setTimeout = reloj;
}

// ── 9. en el código: una sola barra ──
{
    const vistas = path.join(src, 'vistas', 'dashboard');
    for (const f of readdirSync(vistas).filter(x => x.endsWith('.ts'))) {
        const t = readFileSync(path.join(vistas, f), 'utf8');
        assert.doesNotMatch(t, /\bmensajes?\.barra\(|\bbarraMensaje\(/, `${f} no pone una barra propia: dice qué tiene abierto (abierto())`);
    }
    assert.doesNotMatch(readFileSync(path.join(src, 'web', 'conversacion.ts'), 'utf8'), /<textarea/, 'la conversación de un hilo, tampoco');
    // lo que pega y manda por la terminal de la página no pasa por telar, que mira si hay un diálogo (pruebas/test_quien_teclea.py):
    // solo la terminal, donde la persona ve la pantalla. `/pty` lo abre además el canal de las teclas, que no pega ni manda ⏎
    const fuentes = readdirSync(src, { recursive: true }).filter(x => x.endsWith('.ts'));
    const con = re => fuentes.filter(f => re.test(readFileSync(path.join(src, f), 'utf8'))).map(f => f.split(path.sep).join('/')).sort();
    assert.deepEqual(con(/200~/), ['web/terminal.ts'], 'quién pega en una terminal');
    assert.deepEqual(con(/[`'"]\/pty\?/), ['web/escribirle.ts', 'web/terminal.ts'], 'quién abre una terminal');
    assert.doesNotMatch(readFileSync(path.join(src, 'web', 'escribirle.ts'), 'utf8'), /\\r|\\u000d|\\x0d/i, 'la barra no manda ⏎ por su cuenta: lo hace telar');
    assert.deepEqual(con(/\bteclear\(/), ['web/conversacion.ts', 'web/escribirle.ts', 'web/terminal.ts'], 'quién teclea');
    const indice = readFileSync(path.join(aqui, '..', '..', 'src', 'telar', 'web', 'indice.html'), 'utf8');
    assert.equal(indice.match(/id="pie"/g)?.length, 1, 'su lugar, en la página');
}

console.log('barra-unica: ok');
await w.happyDOM.close();
process.exit(0);
