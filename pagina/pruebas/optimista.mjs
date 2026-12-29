// Prueba de «tareas» con el teclado y al instante (vistas/dashboard/optimista.ts, lista-tareas.ts) y de su fiesta
// (web/fiesta.ts, web/sonido.ts), con un DOM (happy-dom) y un fetch de mentira que deja cada pedido esperando hasta que
// la prueba lo suelta (así se ve lo que pasa mientras telar no contesta):
//
// · lo pendiente encima de lo leído: el cambio se ve en el acto; una lectura que empezó antes de que telar confirmara
//   no lo pisa; una que empezó después manda (ya lo trae); el mismo día, si no le toca nada;
// · la cola por tarea: los pedidos de una tarea salen de a uno y en orden, los de tareas distintas a la vez;
// · si falla (un error, un 409): ese cambio se quita (uno posterior de la misma tarea, no), se avisa qué no se hizo y
//   se relee; la relectura se pide una vez, cuando la tanda se calma;
// · las teclas de la elegida (h hecha, p posponer, a asignar), a la vista en sus acciones y en la ayuda del buscador: la
//   fila se va o cambia antes de que telar conteste, la siguiente queda elegida, y un 409 la devuelve con su aviso;
//   asignar abre la lista de responsables al tiro la segunda vez (guardada por proveedor); una tecla que la elegida no
//   tiene dice por qué y no manda nada;
// · la fiesta: la copia de la fila que se va, inerte y fuera de ↑ ↓, en su lugar aunque la lista se repinte; sus
//   chispas, en una capa aparte más alta que la fila (fuera de la lista, sin captar nada); otra hecha apura la anterior;
//   el ensayo, sin marcar nada, deja la fila como estaba;
// · el sonido: el aire, el golpe en el instante del de la animación, el cerrojo y el brillo, entero en menos de un
//   segundo; la racha lo sube; callado, no suena; sin Web Audio, no falla.
// Corre en Node: npm run prueba:optimista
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'optimista-')), 'optimista.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDialogElement', 'Node', 'Event',
    'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'innerWidth', 'innerHeight',
    'sessionStorage', 'localStorage'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });

// ── la API de mentira: cada pedido de una acción espera a que la prueba lo suelte ──
const pedidos = [];
const esperando = [];
let fichas = 0;
/** el número de las tareas: sube con cada acción que telar hace, y su respuesta lo trae (web/cambios.ts) */
let numero = 0;
globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url), 'http://localhost');
    const cuerpo = init.body ? JSON.parse(init.body) : undefined;
    const json = (d, status = 200, cambio = '') => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d),
        headers: new Headers(cambio ? { 'X-Telar-Cambios': cambio } : {}) });
    if (/^\/api\/objetos\/tarea:[^/]+\/acciones\/(ficha|posponer)$/.test(u.pathname)) {
        const p = { ruta: u.pathname, cuerpo };
        pedidos.push(p);
        return new Promise(r => esperando.push({ p, soltar: (status = 200, d = { tipo: 'hecho', hecho: 'listo' }) => r(status < 400 ? json({ accion: 'ficha', resultado: d }, status, `tareas=${++numero}:a`) : json({ detail: d }, status)) }));
    }
    if (/^\/api\/objetos\/tarea:[^/]+\/ficha$/.test(u.pathname)) {
        fichas++;
        return json({ titulo: 'la ficha', acciones: [{ nombre: 'quién la hace', rol: 'dueno', opciones: ['Leo', 'Ines'] }] });
    }
    return json({});
};

await build({
    stdin: { contents: `export * as O from './vistas/dashboard/optimista'; export * as D from './vistas/dashboard/dia';
        export * as C from './web/cambios';
        export { PantallaListaTareas, TECLAS } from './vistas/dashboard/lista-tareas'; export { fechaQueQueda } from './vistas/dashboard/tareas'; export * as S from './web/sonido';
        export * as F from './web/fiesta';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { O, D, C, F, PantallaListaTareas, TECLAS, fechaQueQueda, S } = require(outfile);
const dormir = ms => new Promise(r => setTimeout(r, ms));
const q = s => document.querySelector(s);
const FILA = { texto: '', id: '', ref: '', proveedor: 'tareas', ficha: true, proyecto: '', cuando: '', hecho: false, direccion: '' };
const fila = (id, o = {}) => ({ ...FILA, texto: `la tarea ${id}`, id, ref: id, direccion: `tarea:${id}`, ...o });
const dia = (pendientes, numeros) => ({ ahora: '2026-11-24T10:00:00', fecha: '2026-11-24', nombreDia: 'martes', semana: 48, agenda: [],
    declarados: ['tareas'], fallas: [], pendientes, numeros });
/** suelta el pedido que espera (el primero) y deja correr lo que sigue */
const soltar = async (...a) => { esperando.shift().soltar(...a); await dormir(5); };

// ── 1. lo pendiente encima de lo leído, y la cola por tarea ──
{
    O.olvidarTodo();
    const releidas = [], avisos = [];
    O.usar({ releer: () => releidas.push(1), avisar: t => avisos.push(t) });
    const leido = dia([fila('T1'), fila('T2'), fila('T3')], D.numerosDeAhora());
    assert.equal(O.conLoPendiente(leido), leido, 'sin nada pendiente, el mismo día');
    // dos pedidos de T1 (posponerla y asignarla) y uno de T2, sin esperar
    const orden = [];
    const pedido = (que, n) => ({ que, hacer: () => new Promise(r => { orden.push(n);
        esperando.push({ soltar: e => { if (e === undefined) C.ver({ tareas: { n: ++numero, serie: 'a' } }); r(e); } }); }) });
    const a = O.encolar('tareas', 'T1', { cuando: '2026-12-01' }, pedido('posponerla', 'T1-fecha'));
    const b = O.encolar('tareas', 'T1', { dueno: 'Leo' }, pedido('asignarla', 'T1-dueno'));
    const c = O.encolar('tareas', 'T2', { hecho: true }, pedido('marcarla hecha', 'T2-hecha'));
    await dormir(5);
    assert.deepEqual(orden, ['T1-fecha', 'T2-hecha'], 'de una tarea, de a uno; de otra, a la vez');
    const ahora = O.conLoPendiente(leido);
    assert.notEqual(ahora, leido);
    assert.deepEqual(ahora.pendientes.map(f => [f.id, f.cuando, f.dueno ?? '', f.hecho]),
        [['T1', '2026-12-01', 'Leo', false], ['T2', '', '', true], ['T3', '', '', false]], 'los tres cambios, en el acto');
    assert.equal(ahora.pendientes[2], leido.pendientes[2], 'lo que no cambió, la misma fila');
    assert.equal(O.conLoPendiente(leido), ahora, 'el mismo día cubierto, una vez');
    assert.equal(D.pendientes(ahora).length, 2, 'la hecha se va de lo pendiente');
    // telar confirma la fecha de T1: sale el siguiente de su cola
    esperando.shift().soltar(undefined);
    await dormir(5);
    assert.deepEqual(orden, ['T1-fecha', 'T2-hecha', 'T1-dueno'], 'el segundo de T1, después del primero');
    assert.equal(await a, true);
    // una lectura que empezó antes de que telar confirmara: no lo pisa (la fecha vieja no vuelve)
    assert.equal(O.conLoPendiente(leido).pendientes[0].cuando, '2026-12-01', 'lo leído antes no devuelve lo viejo');
    // una que empezó después (con los números de ahora) ya lo trae, y manda: aquí, otro la cambió de nuevo
    const despues = dia([fila('T1', { cuando: '2026-12-09' }), fila('T2'), fila('T3')], D.numerosDeAhora());
    assert.equal(O.conLoPendiente(despues).pendientes[0].cuando, '2026-12-09', 'lo leído después manda');
    assert.equal(O.conLoPendiente(despues).pendientes[0].dueno, 'Leo', 'lo que sigue en vuelo, encima también');
    // T2 falla con un 409: su cambio se quita, se avisa qué no se hizo
    esperando.splice(0, 1)[0].soltar('otro la cambió (409)');
    await dormir(5);
    assert.equal(await c, false);
    assert.equal(O.conLoPendiente(despues).pendientes[1].hecho, false, 'la que falló vuelve');
    assert.match(avisos.join('\n'), /no se hizo «marcarla hecha» \(T2\): otro la cambió \(409\)/, 'el aviso dice qué no se hizo');
    // la última de T1 confirma: la relectura, una sola vez, cuando se calma la tanda
    assert.equal(releidas.length, 0, 'mientras algo va, no se relee');
    esperando.shift().soltar(undefined);
    assert.equal(await b, true);
    assert.equal(O.hayEnVuelo(), false);
    await dormir(300);
    assert.equal(releidas.length, 1, 'una relectura, al calmarse');
    // un día leído después de todo: ya nada encima, y lo confirmado se suelta
    const fresco = dia([fila('T1', { cuando: '2026-12-01', dueno: 'Leo' }), fila('T2'), fila('T3')], D.numerosDeAhora());
    O.olvidarConfirmado(fresco.numeros);
    assert.equal(O.conLoPendiente(fresco), fresco, 'confirmado y leído: nada encima');
    // un día de mentira (sin números: el ensayo de Táctica) queda como está
    const ensayo = dia([fila('T9')]);
    O.encolar('tareas', 'T9', { hecho: true }, pedido('marcarla hecha', 'T9'));
    assert.equal(O.conLoPendiente(ensayo), ensayo, 'un día sin números, igual');
    await dormir(5);
    esperando.shift().soltar(undefined);
    await dormir(5);
}

// ── 2. las teclas de la elegida, al instante ──
{
    O.olvidarTodo();
    pedidos.length = 0; esperando.length = 0;
    D.yo.persona = 'ana';
    let datos = dia([fila('T1', { cuando: '2026-11-20' }), fila('T2', { cuando: '2026-11-24' }), fila('T3'), fila('T4'),
        fila('nota.md:3', { id: '', ref: 'nota.md:3', proveedor: undefined, ficha: false, direccion: '' })], D.numerosDeAhora());
    let releer = 0;
    // la vista se pinta en su caja, como en la página (la capa de las chispas va aparte, en el body)
    const vista = document.createElement('div');
    document.body.appendChild(vista);
    const tablero = {
        pantalla: 'revisar', teclas: new Map(), ir(p) { this.pantalla = p; },
        pintar(h) { vista.innerHTML = h.join(''); }, montar() {},
        parcial(id, h) { const el = document.getElementById(id); if (el) el.innerHTML = h; },
        dia: () => O.conLoPendiente(D.conLoSalido(datos)), diaLeido: async () => O.conLoPendiente(datos),
        actualizar: async () => { releer++; }, tareas: { decididas: new Set(), olvidarFicha() {}, abrirTarea: async () => {} },
        proyectos: { deFila: () => undefined, asegurar: async () => false },
    };
    const f = new PantallaListaTareas(tablero);
    f.pintar();
    const ids = () => [...document.querySelectorAll('#tareas-t .tarea')].map(t => JSON.parse(t.dataset.valor)[1] || JSON.parse(t.dataset.valor)[2]);
    const elegida = () => { const v = JSON.parse(q('#tareas-t .tarea.activa').dataset.valor); return v[1] || v[2]; };
    /** la que viene después de la elegida, en lo que se ve */
    const despuesDe = () => ids()[ids().indexOf(elegida()) + 1];
    assert.deepEqual(Object.keys(TECLAS).sort(), ['a', 'd', 'h', 'p']);
    assert.deepEqual([...tablero.teclas.keys()].sort(), ['a', 'd', 'h', 'p'], 'las teclas, en las de la pantalla');
    for (const k of ['r', 'o', 'c']) assert.ok(!(k in TECLAS), `no chocan con «${k}», del dashboard`);
    // a la vista: junto a su ícono en las acciones de la elegida, en su globo y en la ayuda del buscador
    const teclaDe = v => q(`#tareas-pie .casilla[data-valor="${v}"] .casilla-tecla`)?.textContent;
    assert.deepEqual(['ver', 'hecha', 'posponer', 'asignar'].map(teclaDe), ['⏎', 'h', 'p', 'a'], 'cada tecla, junto a su acción');
    assert.match(q('#tareas-pie .casilla[data-valor="hecha"]').title, /^hecha \(h\): /, 'y en su globo');
    assert.match(document.body.innerHTML, /h hecha · p posponer · a asignar/, 'y en la ayuda del buscador');
    assert.equal(elegida(), 'T1');

    // h: la fila se va en el acto, la siguiente queda elegida, y el pedido sale por detrás. Con medidas de mentira (happy-dom
    // no tiene diseño): cada elemento, de 800 px de ancho y 20 de alto (una letra, 800/20 = 40 px)
    const medida = window.HTMLElement.prototype.getBoundingClientRect;
    window.HTMLElement.prototype.getBoundingClientRect = function () { return { left: 40, top: 100, right: 840, bottom: 120, width: 800, height: 20, x: 40, y: 100 }; };
    let sig = despuesDe();
    await tablero.teclas.get('h')();
    // sin reloj: con la máquina cargada, medir milisegundos fallaba. El pedido sigue sin contestar hasta que se suelte
    assert.equal(esperando.length, 1, 'sin esperar a telar');
    assert.ok(!ids().includes('T1'), 'la hecha se fue');
    assert.equal(elegida(), sig, 'la siguiente, elegida');
    assert.deepEqual(pedidos.map(p => [p.ruta, p.cuerpo.params.rol]), [['/api/objetos/tarea:T1/acciones/ficha', 'hecha']], 'el pedido, por detrás');
    // la fiesta: la copia de la que se fue, en su lugar, inerte y fuera de lo que se elige
    const fiesta = q('#tareas-t .fiesta-fila');
    assert.ok(fiesta, 'su fiesta, en la lista');
    assert.ok(fiesta.inert && fiesta.getAttribute('aria-hidden') === 'true', 'inerte');
    assert.ok(!fiesta.querySelector('[data-accion], [data-valor], .tarea'), 'nada que se apriete ni se elija');
    assert.ok(fiesta.nextElementSibling === q('#tareas-t .tarea') && fiesta.previousElementSibling.matches('.encabezado'), 'en el lugar de la que se fue: arriba, bajo el encabezado');
    // sus chispas: en la capa de encima, fuera de la lista, en un panel más alto que la fila (la línea en la sexta)
    const capa = q('#fiesta-capa');
    assert.ok(capa && capa.getAttribute('aria-hidden') === 'true' && !capa.closest('#tareas-t'), 'la capa de las chispas, fuera de la lista');
    const chispas = capa.querySelector('.fiesta-chispas[data-animacion="fiesta"]');
    assert.ok(chispas, 'la animación, en la capa');
    assert.deepEqual([chispas.dataset.escala, chispas.dataset.filas, chispas.dataset.linea], ['panel', '12', String(5 / 11)], 'un panel de doce filas, con la línea en la sexta');
    assert.ok(!fiesta.querySelector('[data-animacion]'), 'nada de la animación dentro de la fila que se cierra');
    f.pintar();
    assert.equal(document.querySelectorAll('#tareas-t .fiesta-fila').length, 1, 'repintar la lista la deja en su lugar');

    // h de nuevo, encadenada, mientras la primera sigue sin respuesta
    assert.equal(elegida(), 'T2');
    sig = despuesDe();
    await tablero.teclas.get('h')();
    assert.equal(elegida(), sig, 'encadenar: la siguiente al tiro');
    assert.equal(pedidos.length, 2);
    assert.ok(fiesta.classList.contains('fiesta-prisa'), 'la anterior, apurada: se cierra de una vez');
    assert.equal(document.querySelectorAll('#fiesta-capa .fiesta-chispas').length, 2, 'y sus chispas siguen');
    // el ensayo (window.telar.ensayoFiesta): sin marcar nada, la fiesta sobre una fila que se esconde mientras y vuelve
    const filaE = q('#tareas-t .tarea'), antesE = pedidos.length;
    const quitarE = F.ensayar(filaE, { quieta: .3 });
    assert.ok(filaE.style.display === 'none' && filaE.previousElementSibling?.classList.contains('fiesta-fila'), 'el ensayo, en su lugar');
    quitarE();
    assert.ok(filaE.style.display === '' && !filaE.previousElementSibling?.classList.contains('fiesta-copia'), 'y la fila, como estaba');
    assert.equal(pedidos.length, antesE, 'el ensayo no pide nada');
    window.HTMLElement.prototype.getBoundingClientRect = medida;
    // telar dice que sí a T1 y 409 a T2: T2 vuelve, con su aviso
    await soltar();
    await soltar(409, 'la tarea cambió mientras tanto');
    assert.ok(!ids().includes('T1'), 'la confirmada sigue fuera');
    assert.ok(ids().includes('T2'), 'la que falló vuelve');
    assert.match([...document.querySelectorAll('.web-aviso')].map(a => a.textContent).join('\n'),
        /no se hizo «marcarla hecha» \(T2\): .*cambió/, 'un aviso visible dice qué no se hizo');

    // p: la ventana de las fechas de siempre; pasa a las próximas en el acto, y cuándo vence no se toca
    f.acciones['tareas-elegir'](JSON.stringify(['tareas', 'T3', 'T3']));
    sig = despuesDe();
    const pp = tablero.teclas.get('p')();
    await dormir(5);
    const manana = [...document.querySelectorAll('dialog[open] .item[data-k]')].find(x => /mañana/.test(x.textContent));
    assert.ok(manana, 'la ventana de la fecha, con «mañana»');
    manana.click();
    await pp;
    const t3 = [...document.querySelectorAll('#tareas-t .tarea')].find(t => t.dataset.valor.includes('"T3"'));
    assert.equal(t3.dataset.proxima, '1', 'es una próxima, al instante');
    assert.equal(t3.dataset.dias ?? '', '', 'y sigue sin plazo');
    assert.equal(pedidos.at(-1).ruta, '/api/objetos/tarea:T3/acciones/posponer');
    assert.deepEqual(Object.keys(pedidos.at(-1).cuerpo.params), ['fecha'], 'solo desde cuándo se muestra');
    assert.match(pedidos.at(-1).cuerpo.params.fecha, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(elegida(), sig, 'la siguiente, elegida');
    await soltar();
    f.acciones['tareas-elegir'](JSON.stringify(['tareas', 'T4', 'T4']));

    // a: la lista de responsables (la primera vez, leída de la ficha); lo elegido, en la fila al instante
    const pa = tablero.teclas.get('a')();
    await dormir(5);
    const leo = [...document.querySelectorAll('dialog[open] .item[data-k]')].find(x => /Leo/.test(x.textContent));
    assert.ok(leo, 'las personas de su proveedor');
    leo.click();
    await pa;
    const t4 = [...document.querySelectorAll('#tareas-t .tarea')].find(t => t.dataset.valor.includes('"T4"'));
    assert.equal(t4.dataset.resp, 'leo', 'el responsable, al instante');
    assert.deepEqual([pedidos.at(-1).cuerpo.params.rol, pedidos.at(-1).cuerpo.params.texto], ['dueno', 'Leo']);
    await soltar();
    // la segunda vez, sin leer la ficha: la lista abre al tiro
    // con el panel del detalle cerrado: también lee la ficha de la elegida, y al tiro si pasaron 150 ms desde la anterior
    // (una máquina cargada): se contaba como si la hubiera leído la lista de responsables
    f.acciones['lado-cerrar']();
    const antes = fichas;
    await dormir(200);
    f.acciones['tareas-elegir'](JSON.stringify(['tareas', 'T2', 'T2']));
    const pa2 = tablero.teclas.get('a')();
    await dormir(0);
    assert.ok(document.querySelector('dialog[open] .item[data-k]'), 'la lista, abierta sin esperar');
    assert.equal(fichas, antes, 'sin volver a leer la ficha');
    document.querySelector('dialog[open]').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.querySelector('dialog[open]')?.close();
    await Promise.race([pa2, dormir(50)]);

    // el ✓ de otra fila (el de su hover, que atiende tareas.ts): pasa por la lista, al instante, y la elegida no se mueve
    const elegidaAntes = elegida();
    const otraFila = ids().find(x => x !== elegidaAntes && /^T/.test(x));
    await O.enLaLista.hacer('hecha', JSON.stringify(['tareas', otraFila, otraFila]));
    assert.ok(!ids().includes(otraFila), 'el ✓ de una fila: se va al tiro');
    assert.equal(elegida(), elegidaAntes, 'la elegida sigue');
    assert.equal(O.enLaLista.hacer('hecha', JSON.stringify(['tareas', 'T99', 'T99'])), undefined, 'una que la lista no tiene: la hace tareas.ts');
    tablero.pantalla = 'pestana';
    assert.equal(O.enLaLista.hacer('hecha', JSON.stringify(['tareas', 'T2', 'T2'])), undefined, 'sin la lista a la vista, tampoco');
    tablero.pantalla = 'revisar';
    await soltar();

    // +Nd, lo que el campo deja escribir: desde su fecha si no pasó, si no desde hoy (como el proveedor)
    assert.equal(fechaQueQueda('+3d', '2026-12-20', '2026-12-14'), '2026-12-23');
    assert.equal(fechaQueQueda('+3d', '2026-12-01', '2026-12-14'), '2026-12-17', 'vencida: desde hoy');
    assert.equal(fechaQueQueda('+3d', '', '2026-12-30'), '2027-01-02', 'sin fecha: desde hoy, y cruza el año');
    assert.equal(fechaQueQueda('2027-02-01', '2026-12-20'), '2027-02-01');

    // una casilla de un documento, hecha con h: se va al tiro y hace su fiesta también
    f.acciones['tareas-elegir'](JSON.stringify([null, 'nota.md:3', 'nota.md:3']));
    await tablero.teclas.get('h')();
    assert.ok(!ids().includes('nota.md:3'), 'la casilla se fue');
    assert.ok(q('#tareas-t .fiesta-fila'), 'con su fiesta');
    datos = dia([...datos.pendientes, fila('nota2.md:1', { id: '', ref: 'nota2.md:1', proveedor: undefined, ficha: false, direccion: '' })], D.numerosDeAhora());
    f.pintar();

    // una tecla que la elegida no tiene: lo dice, y no manda nada
    f.acciones['tareas-elegir'](JSON.stringify([null, 'nota2.md:1', 'nota2.md:1']));
    const n = pedidos.length;
    await tablero.teclas.get('a')();
    await tablero.teclas.get('p')();
    assert.equal(pedidos.length, n, 'nada que mandar');
    assert.match([...document.querySelectorAll('.web-aviso')].map(a => a.textContent).join('\n'), /no tiene responsable que cambiar/);
    // la relectura sale 250 ms después del último pedido: se la espera, sin contar con que la máquina ande desocupada
    for (let i = 0; i < 60 && !releer; i++) await dormir(50);
    assert.ok(releer >= 1, 'calmada la tanda, se relee el día');
}

// ── 3. el sonido ──
{
    const T = S.TIEMPOS;
    const p = S.partitura(523.25);
    const de = que => p.filter(x => x.que === que);
    assert.ok(de('aire').length === 1 && de('aire')[0].cuando < T.GOLPE, 'el aire, antes del golpe');
    assert.ok(Math.abs(de('aire')[0].cuando + de('aire')[0].dura - .03 - T.GOLPE) < 1e-9, 'y crece hasta él');
    for (const q of ['golpe', 'madera']) assert.equal(de(q)[0].cuando, T.GOLPE, `${q}: en el instante del golpe de la animación`);
    assert.ok(de('golpe')[0].f < 200 && de('golpe')[0].dura <= .3, 'el golpe: grave y corto');
    assert.equal(de('cerrojo').length, 2, 'el cerrojo: dos chasquidos');
    assert.ok(de('brillo').length >= 4 && de('brillo').every(x => x.cuando > T.GOLPE), 'el brillo, después del golpe');
    assert.ok(Math.max(...p.map(x => x.cuando + x.dura)) < 1, 'todo en menos de un segundo');
    assert.ok(p.every(x => x.vol <= 1), 'nada pasa de su volumen');
    // quien llega tarde al golpe golpea sin soplo; la racha sube el brillo y el golpe
    assert.equal(S.partitura(523.25, .02).filter(x => x.que === 'aire').length, 0, 'tarde: sin aire');
    assert.ok(S.partitura(587.33, T.GOLPE, 2).find(x => x.que === 'golpe').f > de('golpe')[0].f, 'la racha sube el golpe');
    // la racha: seguidas, un grado más; tras una pausa, el primero
    const t = 1e9;
    assert.deepEqual([S.grado(t), S.grado(t + 2000), S.grado(t + 4000), S.grado(t + 20000)], [0, 2, 4, 0]);
    // sin Web Audio: no suena y no falla
    assert.doesNotThrow(() => S.hecha());
    // con uno de mentira: todo termina antes de un segundo
    const fines = [];
    const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
    const nodo = () => ({ connect(x) { return x; }, disconnect() {}, gain: param(), frequency: param(), Q: param(), delayTime: param(), pan: param() });
    const fuente = () => ({ ...nodo(), start() {}, stop(t) { fines.push(t); }, onended: null });
    let creados = 0;
    globalThis.AudioContext = class {
        currentTime = 0; sampleRate = 8000; state = 'running'; destination = nodo();
        constructor() { creados++; }
        createGain() { return nodo(); } createBiquadFilter() { return nodo(); } createDelay() { return nodo(); } createStereoPanner() { return nodo(); }
        createDynamicsCompressor() { return { ...nodo(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }; }
        createOscillator() { return fuente(); }
        createBufferSource() { const f = fuente(); f.stop = () => {}; return f; }
        createBuffer(_c, n) { return { getChannelData: () => new Float32Array(n) }; }
        resume() {}
    };
    S.poner(true);
    S.hecha();
    assert.equal(creados, 1);
    assert.ok(fines.length >= 8 && Math.max(...fines) < 1, `todo antes de un segundo (${Math.max(...fines).toFixed(2)} s)`);
    // callado (⚙ sonido): no suena; «probar» sí
    fines.length = 0;
    S.poner(false);
    assert.equal(S.activo(), false);
    S.hecha();
    assert.equal(fines.length, 0, 'callado, nada');
    S.hecha(true);
    assert.ok(fines.length > 0, '«probar» suena aunque esté callado');
    S.poner(true);
}

console.log('optimista: ok');
process.exit(0);
