// Prueba de los hilos dormidos vistos desde la página (src/web/dormidos.ts, telar.dormir): qué hilo muestra cada cosa
// que se muestra, que lo que se muestra se diga al cambiar y cada 30 s (oculta, nada) sin pedir despertar a nadie, qué
// dice la foto de otra máquina de uno que duerme allá (`dormidoAlla`, `fotos`), y que escribirle a un agente residente
// cerrado lo abra. Y el modal sobre la terminal de uno dormido (src/web/dormido.ts, componentes/dormido.ts), con un DOM
// (happy-dom): que mostrarlo no lo despierte (sin campo: el botón listo y con el foco), que aparezca con su texto y su
// fondo animado (la animación elegida, con la semilla del hilo), que ⏎ y el botón despierten sin primer mensaje,
// que una falla se diga sin que se vaya, que al despertar se vaya con su animación, que la lista atrasada no lo traiga
// de vuelta y que el de una mudanza no ofrezca despertar. Corre en Node, con un reloj y una API de mentira:
// npm run prueba:dormidos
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'dormidos-')), 'dormidos.cjs');
await build({ entryPoints: [path.join(aqui, '..', 'src', 'web', 'dormidos.ts')], bundle: true, platform: 'node', format: 'cjs', outfile,
    logLevel: 'warning' });
const D = require(outfile);

// ── qué hilo es lo que se muestra ──
assert.deepEqual(D.hiloDe('Faro'), { hilo: 'Faro', maquina: '' });
assert.deepEqual(D.hiloDe('rem:servidor:Secretaría'), { hilo: 'Secretaría', maquina: 'servidor' });
assert.deepEqual(D.hiloDe('rem:servidor:Secretaría › T5 a:b'), { hilo: 'Secretaría › T5 a:b', maquina: 'servidor' }, 'un «:» en el nombre');
for (const nada of ['dashboard', 'compartir', 'config', 'doc:Faro', 'arch:/x/README.md', 'obj:tarea:T84', ''])
    assert.deepEqual(D.hiloDe(nada), { hilo: '', maquina: '' }, nada);

// ── uno que duerme en otra máquina, por su foto (`sueno`: desde cuándo y por qué, para su modal) ──
const sueno = { desde: '2026-11-19T14:32:00', porque: 'llevaba 30 min sin actividad', cede: '' };
const otras = [{ nombre: 'servidor', hilos: [{ nombre: 'Secretaría', vivo: true, dormido: true, sueno },
    { nombre: 'Huerto', vivo: true }, { nombre: 'Antiguo', vivo: true, dormido: true }] }];
assert.deepEqual(D.dormidoAlla('Secretaría', 'servidor', otras), sueno);
assert.equal(D.dormidoAlla('Huerto', 'servidor', otras), null, 'despierto: nada');
assert.equal(D.dormidoAlla('Antiguo', 'servidor', otras), null, 'un telar de antes, sin `sueno`: su ventana que espera');
assert.equal(D.dormidoAlla('Secretaría', 'laptop', otras), null, 'otra máquina');
assert.equal(D.dormidoAlla('Secretaría', 'servidor', [{ ...otras[0], en_linea: false }]), null,
    'su máquina fuera de línea: lo que dice es de antes de que se fuera');
{
    const f = new D.Fotos();
    let avisos = 0;
    const soltar = f.alCambiar(() => avisos++);
    f.poner(otras);
    assert.equal(avisos, 1);
    assert.equal(f.otras, otras);
    soltar(); f.poner([]);
    assert.equal(avisos, 1, 'soltado, ya no avisa');
}

// ── decir lo que se muestra (y nada más: mostrar uno dormido no lo despierta) ──
let reloj = 0;
const dichos = [];
const m = new D.Mirador(async (pagina, hilo, maquina) => dichos.push([hilo, maquina]), () => reloj);
assert.ok(m.pagina.length >= 4, 'cada página con su id');
assert.ok(m.decir('Faro'));
assert.ok(!m.decir('Faro'), 'lo mismo al rato: no se repite');
reloj += D.CADA;
assert.ok(m.decir('Faro'), 'a los 30 s, de nuevo');
assert.ok(m.decir('rem:servidor:Secretaría'), 'al cambiar, al tiro');
assert.ok(m.decir('rem:servidor:Secretaría', true), 'oculta: nada');
assert.ok(m.decir('dashboard', false, true), 'forzado');
assert.deepEqual(dichos, [['Faro', ''], ['Faro', ''], ['Secretaría', 'servidor'], ['', ''], ['', '']]);

assert.equal(m.alMostrar, undefined, 'el Mirador ya no despierta a nadie al mostrar');

// ── un agente cerrado: escribirle lo abre (la caja queda en su conversación y lo escrito va como mensaje) ──
{
    const secciones = [
        { clave: 'agente:jardin', nombre: 'Jardín', hilos: ['Jardín'], home: true, grupo: 'agentes', presencia: 'a-pedido' },
        { clave: 'agente:cuaderno', nombre: 'Cuaderno', hilos: ['Cuaderno'], home: true, grupo: 'agentes', presencia: 'siempre' },
        { clave: 'agente:quieto', nombre: 'Quieto', hilos: ['Quieto'], home: true, grupo: 'agentes', presencia: 'no' },
        { clave: 'agente:viejo', nombre: 'Viejo', hilos: ['Viejo'], home: true, grupo: 'agentes' },   // un telar de antes: sin presencia
    ];
    const cerrado = nombre => ({ nombre, vivo: false, archivado: false });
    assert.ok(D.abreAlEscribir(cerrado('Jardín'), secciones, true), 'a-pedido y cerrado: escribirle lo abre');
    assert.ok(D.abreAlEscribir({ nombre: 'Jardín', vivo: false, archivado: true }, secciones, true), 'archivado, igual');
    assert.ok(D.abreAlEscribir(cerrado('Cuaderno'), secciones, true), 'siempre, si justo está cerrado');
    assert.ok(D.abreAlEscribir(cerrado('Viejo'), secciones, true), 'sin presencia: la de fábrica, a-pedido');
    assert.ok(!D.abreAlEscribir(cerrado('Quieto'), secciones, true), 'residente = no: lo que le llega espera; se retoma a mano');
    assert.ok(!D.abreAlEscribir(cerrado('Jardín'), secciones, false), 'sin bus no hay quién lo abra');
    assert.ok(!D.abreAlEscribir({ nombre: 'Jardín', vivo: true, archivado: false }, secciones, true), 'abierto: su terminal, como siempre');
    assert.ok(!D.abreAlEscribir(cerrado('Faro'), secciones, true), 'un hilo que no es de un agente: retomarlo');
    assert.ok(!D.abreAlEscribir(undefined, secciones, true));
}

// ── el modal sobre la terminal de uno dormido (web/dormido.ts) ──
{
    const w = new Window({ url: 'http://localhost/' });
    for (const k of ['window', 'document', 'HTMLElement', 'HTMLTextAreaElement', 'HTMLButtonElement', 'Node', 'Event', 'KeyboardEvent',
        'MouseEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'localStorage', 'matchMedia'])
        globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
    const archivo = path.join(mkdtempSync(path.join(tmpdir(), 'dormido-')), 'dormido.cjs');
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'web', 'dormido.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: archivo,
        logLevel: 'warning' });
    const M = require(archivo);
    // el componente (la animación elegida y la semilla de cada hilo), aparte
    const componente = path.join(path.dirname(archivo), 'componente.cjs');
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'componentes', 'dormido.ts')], bundle: true, platform: 'node', format: 'cjs',
        outfile: componente, logLevel: 'warning' });
    const { ANIMACION_DORMIDO, semillaDe } = require(componente);
    assert.equal(semillaDe('Faro'), semillaDe('Faro'), 'la misma semilla siempre');
    assert.notEqual(semillaDe('Faro'), semillaDe('Molino'), 'cada hilo, la suya');

    // un nombre largo: una sola línea, el nombre se corta con «…» (el CSS: una línea, sin partir, y lo que sobra con «…»),
    // «duerme» aparte y siempre a la vista, y el nombre entero en el globo de la casa (su `title`)
    {
        const { ventanaDormido } = require(componente);
        const css = (await import('node:fs')).readFileSync(path.join(aqui, '..', 'media', 'css', 'estado-terminal.css'), 'utf8');
        const regla = sel => (new RegExp(`\\${sel}\\s*\\{([^}]*)\\}`).exec(css) ?? [])[1] ?? '';
        const largo = 'Informe trimestral de la cooperativa: precios, «ventas por el canal digital» y márgenes del segundo semestre';
        const sinEspacios = 'x'.repeat(80);
        for (const [nombre, cede] of [[largo, ''], [sinEspacios, ''], [largo, 'servidor']]) {
            const el = document.createElement('div');
            el.innerHTML = ventanaDormido({ hilo: nombre, desde: '2026-12-02T12:19:00', porque: 'llevaba 30 min sin actividad', cede });
            const linea = el.querySelector('.ventana-titulo .estado-nombre-linea');
            assert.ok(linea, 'el título, en su línea');
            assert.equal(linea.getAttribute('title'), nombre, 'el nombre entero, en el globo');
            assert.equal(el.querySelector('.estado-nombre').textContent, nombre, 'el nombre, en su parte (la que se corta)');
            assert.equal(el.querySelector('.estado-verbo').textContent, cede ? '» se está yendo a servidor' : '» duerme', 'el verbo, aparte');
            assert.equal(el.querySelectorAll('.ventana-titulo').length, 1);
            assert.equal(el.querySelector('.ventana-ayuda').textContent,
                cede ? 'desde las 12:19 · si el traspaso falla, despierta aquí solo' : 'desde las 12:19 · 30 min sin actividad');
        }
        assert.match(regla('.estado-nombre-linea'), /white-space:\s*nowrap/, 'una sola línea');
        assert.match(regla('.estado-nombre'), /text-overflow:\s*ellipsis/, 'el nombre se corta con «…»');
        assert.match(regla('.estado-nombre'), /flex:\s*0 1 auto/, 'el nombre es lo que cede');
        assert.match(regla('.estado-verbo'), /flex:\s*0 0 auto/, '«duerme» no cede');
    }

    const caja = document.createElement('div');
    document.body.append(caja);
    let dato = null, oyente = null, reloj = 1000;
    const pedidos = [], animadas = [], vistos = [];
    let contestar = async () => ({ hecho: '«Faro» despertó' });
    let despiertos = 0;
    const m = M.montarDormido(caja, 'Faro', {
        leer: () => dato,
        alCambiar: f => { oyente = f; return () => { oyente = null; }; },
        despertar: async (...args) => { pedidos.push(args); return await contestar(); },
        animar: (el, clave, semilla) => { const a = { el, clave, semilla, parada: false, parar() { this.parada = true; } }; animadas.push(a); return a; },
        alVerse: v => vistos.push(v),
        despierto: () => { despiertos++; },
        ahora: () => reloj,
    });
    assert.ok(!m.visible() && !caja.querySelector('.estado-capa.estado-dormido'), 'despierto: nada');

    // se duerme: la lista lo dice y el modal aparece, con el fondo animado y su texto
    dato = { desde: '2026-12-02T10:39:00', conversacion: 'e80e5683-1111', porque: 'llevaba 30 min sin actividad', cede: '' };
    oyente();
    const capa = caja.querySelector('.estado-capa.estado-dormido');
    assert.ok(m.visible() && capa, 'dormido: el modal');
    // mostrar un dormido no llama despertar: el modal sale con el botón listo, sin «despertando»
    assert.deepEqual(pedidos, [], 'mostrarlo no lo despierta');
    assert.ok(!capa.querySelector('textarea, input, .dormido-texto, .ventana-campo'), 'sin campo para escribir');
    const boton = () => caja.querySelector('button[data-accion="despertar"]');
    assert.ok(!boton().disabled, 'el botón, listo');
    assert.equal(boton().getAttribute('aria-keyshortcuts'), 'Enter', 'con ⏎ en el pie');
    assert.ok(!capa.classList.contains('despertando') && !capa.querySelector('.boton-gira'), 'nada gira');
    assert.equal(document.activeElement, boton(), 'el foco, en el botón: ⏎ despierta');
    assert.deepEqual(vistos, [true], 'la terminal se entera (esconde su caja de abajo)');
    const texto = capa.querySelector('.ventana-dormido').textContent;
    for (const x of ['«Faro» duerme', 'desde las 10:39 · 30 min sin actividad'])
        assert.ok(texto.includes(x), `dice «${x}»: ${texto}`);
    for (const x of ['llevaba', 'liberar memoria', 'se retoma', 'e80e5683'])
        assert.ok(!texto.includes(x), `lo justo: sin «${x}»: ${texto}`);
    assert.equal(capa.querySelector('.ventana-dormido .ventana-titulo').textContent, '«Faro» duerme', 'lo importante primero: el hilo, en el título');
    assert.equal(capa.querySelector('.ventana-dormido .ventana-ayuda').textContent, 'desde las 10:39 · 30 min sin actividad',
        'debajo, en una sola línea tenue: desde cuándo y por qué');
    assert.ok(!capa.querySelector('.ventana-junto') && !capa.querySelector('.dormido-porque'), 'ni al lado del título ni una tercera línea');
    assert.ok(!capa.querySelector('.dormido-problema'), 'sin problema que decir');
    assert.ok(capa.querySelector('button[data-accion="despertar"]').textContent.includes('despertar'));
    assert.equal(animadas.length, 1);
    assert.equal(animadas[0].clave, ANIMACION_DORMIDO, 'la animación elegida, en un solo lugar');
    assert.equal(animadas[0].semilla, semillaDe('Faro'), 'con la semilla del hilo');
    assert.ok(animadas[0].el.classList.contains('estado-fondo') && animadas[0].el.dataset.escala === 'panel', 'de fondo, en panel');
    oyente();
    assert.equal(caja.querySelectorAll('.estado-capa.estado-dormido').length, 1, 'la misma lista otra vez: el mismo modal');

    // falla: lo dice, y se queda. ⏎ (desde el foco, el botón) no llega a la página ni a la terminal de abajo
    contestar = async () => ({ error: '«Faro» no tiene ventana viva en esta máquina' });
    let afuera = 0;
    const contar = () => { afuera++; };
    caja.addEventListener('keydown', contar);
    boton().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(pedidos, [[]], '⏎ despierta, sin primer mensaje');
    assert.equal(afuera, 0, 'el ⏎ no se escapa');
    caja.removeEventListener('keydown', contar);
    assert.ok(m.visible(), 'si falla, el modal se queda');
    assert.ok(caja.querySelector('.dormido-problema').textContent.includes('no tiene ventana viva'), 'y dice por qué');
    assert.ok(boton().textContent.includes('intentar de nuevo'), 'el botón vuelve a intentarlo');
    assert.equal(document.activeElement, boton(), 'con el foco, para otro ⏎');
    assert.ok(!animadas[0].parada, 'la animación sigue');
    // ⌘⏎ es de la página: no despierta
    boton().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }));
    await new Promise(r => setTimeout(r, 0));
    assert.equal(pedidos.length, 1);

    // el botón, otra vez: despierta, y el modal y su animación se van
    contestar = async () => ({ hecho: '«Faro» despertó (conversación e80e5683)' });
    caja.querySelector('button[data-accion="despertar"]').click();
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(pedidos, [[], []]);
    assert.ok(!m.visible() && !caja.querySelector('.estado-capa.estado-dormido'), 'despertó: el modal se fue');
    assert.ok(animadas[0].parada, 'y su animación, parada');
    assert.equal(despiertos, 1, 'la terminal vuelve (el foco, releer la lista)');
    assert.deepEqual(vistos, [true, false]);
    // la lista que llega enseguida todavía dice dormido (es de antes): no lo trae de vuelta
    oyente();
    assert.ok(!m.visible(), 'la lista atrasada no lo trae de vuelta');
    reloj += M.GRACIA;
    oyente();
    assert.ok(m.visible(), 'pasado el rato, si sigue dormido, vuelve');
    dato = null; oyente();
    assert.ok(!m.visible(), 'y se va cuando la lista dice que despertó (desde otra parte: la terminal, otra página)');

    // la fuente que dice que despertó corta la espera: si vuelve a dormirse, el modal vuelve sin esperar la gracia
    dato = { desde: '2026-12-02T10:39:00', conversacion: 'e80e5683', porque: 'lo pidieron', cede: '' };
    oyente();
    caja.querySelector('button[data-accion="despertar"]').click();
    await new Promise(r => setTimeout(r, 0));
    assert.ok(!m.visible() && pedidos.length === 3, 'despertó con el botón, sin primer mensaje');
    assert.deepEqual(pedidos[2], []);
    dato = null; oyente();
    dato = { desde: '2026-12-02T11:30:00', conversacion: 'e80e5683', porque: 'lo pidieron', cede: '' };
    oyente();
    assert.ok(m.visible(), 'se durmió de nuevo: el modal, aunque no pasó la gracia');
    assert.ok(!caja.querySelector('.dormido-problema'), 'sin la falla de antes');
    dato = null; oyente();

    // el de una mudanza: su texto, y no ofrece despertar
    dato = { desde: '2026-12-02T10:39:00', conversacion: 'e80e5683', porque: '', cede: 'servidor' };
    oyente();
    const y = caja.querySelector('.ventana-dormido').textContent;
    assert.ok(y.includes('«Faro» se está yendo a servidor') && y.includes('si el traspaso falla, despierta aquí solo'), y);
    assert.equal(caja.querySelector('.ventana-dormido .ventana-ayuda').textContent, 'desde las 10:39 · si el traspaso falla, despierta aquí solo',
        'la mudanza, también en dos líneas');
    assert.ok(!y.includes('viaje entera') && !y.includes('e80e5683'), `lo justo: ${y}`);
    assert.ok(!boton(), 'sin botón');
    await m.despertar();
    assert.equal(pedidos.length, 3, 'no se despierta mientras viaja');
    m.cerrar();
    assert.ok(!caja.querySelector('.estado-capa.estado-dormido') && !oyente, 'cerrar la terminal lo saca y deja de escuchar');

    // uno de otra máquina, por su foto (como lo arma web/terminal.ts): su gracia, más larga, porque la foto llega tarde
    const fotos = new D.Fotos();
    const caja2 = document.createElement('div');
    document.body.append(caja2);
    const alla = [];
    const m2 = M.montarDormido(caja2, 'Secretaría', {
        leer: () => D.dormidoAlla('Secretaría', 'servidor', fotos.otras),
        alCambiar: f => fotos.alCambiar(f),
        despertar: async (...args) => { alla.push(args); return { hecho: '«Secretaría» despertó (en servidor)' }; },
        animar: () => ({ parar() {} }),
        gracia: 90_000,
        ahora: () => reloj,
    });
    assert.ok(!m2.visible());
    fotos.poner(otras);
    assert.ok(m2.visible() && caja2.textContent.includes('desde las 14:32'), 'su foto lo dice dormido: el modal, con su hora');
    assert.deepEqual(alla, [], 'mostrarlo no lo despierta');
    caja2.querySelector('button[data-accion="despertar"]').click();
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(alla, [[]], 'el botón lo despierta allá, sin primer mensaje');
    reloj += M.GRACIA + 1;
    fotos.poner(otras);
    assert.ok(!m2.visible(), 'la foto atrasada no lo trae de vuelta, aunque pasó la gracia de aquí');
    reloj += 90_000;
    fotos.poner(otras);
    assert.ok(m2.visible(), 'pasada la suya, si sigue dormido, vuelve');
    m2.cerrar();

    // en el teléfono, el foco no se pone solo (no hay teclas que atender); el botón se toca
    const caja3 = document.createElement('div');
    document.body.append(caja3);
    document.activeElement?.blur?.();
    const m3 = M.montarDormido(caja3, 'Molino', {
        leer: () => ({ desde: '2026-12-02T10:39:00', porque: 'lo pidieron' }),
        alCambiar: () => () => {},
        despertar: async () => ({ hecho: '«Molino» despertó' }),
        animar: () => ({ parar() {} }),
        angosto: () => true,
    });
    assert.ok(m3.visible() && !caja3.contains(document.activeElement), 'en el teléfono, sin foco automático');
    m3.cerrar();
}

// ── el modal de una terminal que no hay (web/terminal-falla.ts, componentes/estado-terminal.ts): no existe, no se pudo
// abrir, su máquina no responde. El mismo lugar que el dormido, otra animación, dos líneas sin repetir el nombre, las
// acciones de cada caso y siempre una salida ──
{
    const dir = mkdtempSync(path.join(tmpdir(), 'falla-'));
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'web', 'terminal-falla.ts')], bundle: true, platform: 'node', format: 'cjs',
        outfile: path.join(dir, 'falla.cjs'), logLevel: 'warning' });
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'componentes', 'estado-terminal.ts')], bundle: true, platform: 'node', format: 'cjs',
        outfile: path.join(dir, 'estado.cjs'), logLevel: 'warning' });
    const F = require(path.join(dir, 'falla.cjs'));
    const E = require(path.join(dir, 'estado.cjs'));
    const { semillaDe } = E;
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'componentes', 'dormido.ts')], bundle: true, platform: 'node', format: 'cjs',
        outfile: path.join(dir, 'dormido.cjs'), logLevel: 'warning' });
    const { ANIMACION_DORMIDO } = require(path.join(dir, 'dormido.cjs'));
    const fs = await import('node:fs');
    const css = fs.readFileSync(path.join(aqui, '..', 'media', 'css', 'estado-terminal.css'), 'utf8');

    // lo que dijo telar, corto y sin el nombre (va arriba)
    assert.ok(E.diceNoExiste('no hay un hilo «Faro»') && E.diceNoExiste('telar: no hay un hilo «Faro»') && E.diceNoExiste('aquí no hay un hilo «X»'));
    assert.ok(!E.diceNoExiste('«Faro» no tiene ventana'));
    assert.equal(E.porqueCorto('telar: «Faro» no tiene ventana', 'Faro'), 'no tiene ventana');
    assert.equal(E.porqueCorto('no pude abrir la terminal de «Faro» en servidor', 'Faro'), 'no pude abrir la terminal en servidor');
    assert.equal(E.porqueCorto('el telar de servidor no contesta', 'telar'), 'el telar de servidor no contesta', 'suelto, el nombre no se toca');
    assert.ok(E.porqueCorto('x'.repeat(400), 'Faro').length <= 160, 'largo: cortado');
    // la razón de un cierre no lleva más de 123 bytes: cortada, se completa con lo que salió por la terminal
    const larga = `esta máquina se quedó sin terminales: 511 de 511 en uso. ${'x'.repeat(200)}`;
    const razon = `${larga.slice(0, 110)}…`;
    assert.equal(E.motivoDelCierre(razon, `antes\r\ntelar: ${larga}\r\n`), larga, 'cortada: entera, de la terminal');
    assert.equal(E.motivoDelCierre(razon, 'otra cosa\r\n'), razon, 'lo que salió es otra cosa: la razón');
    assert.equal(E.motivoDelCierre('telar: «Faro» no tiene ventana', 'otra cosa'), '«Faro» no tiene ventana');
    assert.equal(E.motivoDelCierre('', '\x1b[1mtelar: algo\x1b[0m\r\n'), 'algo', 'sin razón: lo último que salió');
    assert.ok(E.motivoDelCierre('', ''));
    assert.ok(E.porqueCorto(larga, 'Faro', 600).endsWith('x'), 'con más tope, entera');

    // cada caso: la primera línea, la segunda sin el nombre, y sus botones
    const ver = p => {
        const el = document.createElement('div');
        el.innerHTML = E.ventanaFalla(p);
        return { titulo: el.querySelector('.ventana-titulo').textContent, ayuda: el.querySelector('.ventana-ayuda').textContent,
            botones: [...el.querySelectorAll('.ventana-pie button')].map(b => `${b.dataset.tecla ?? ''}${b.dataset.accion}${b.disabled ? '·apagado' : ''}`),
            linea: el.querySelector('.estado-nombre-linea'), el };
    };
    let v = ver({ caso: 'no-existe', hilo: 'Faro', siguiente: 'Molino' });
    assert.equal(v.titulo, '«Faro» no existe');
    assert.equal(v.ayuda, E.PORQUE['no-existe']);
    assert.ok(!v.ayuda.includes('Faro'), 'el nombre, una sola vez');
    assert.deepEqual(v.botones, ['⎋salir'], 'no existe: solo la salida');
    assert.ok(v.el.querySelector('[data-accion="salir"]').title.includes('«Molino»'), 'la salida dice adónde lleva');
    assert.ok(v.el.querySelector('[data-accion="salir"]').textContent.includes('siguiente'));
    v = ver({ caso: 'no-existe', hilo: 'Faro', retomar: true });
    assert.deepEqual(v.botones, ['⏎retomar', '⎋salir'], 'en el archivo: retomar, con ⏎');
    assert.ok(v.el.querySelector('[data-accion="salir"]').textContent.includes('cerrar'), 'sin otro en la lista: cerrar');
    v = ver({ caso: 'no-abre', hilo: 'Faro', porque: 'su ventana de tmux no responde', reintentar: true, siguiente: 'Molino' });
    assert.equal(v.titulo, 'no se pudo abrir «Faro»');
    assert.equal(v.ayuda, 'su ventana de tmux no responde');
    assert.deepEqual(v.botones, ['⏎reintentar', '⎋salir'], 'pasajera: reintentar');
    v = ver({ caso: 'no-abre', hilo: 'Faro', retomar: true, reintentar: true });
    assert.deepEqual(v.botones, ['⏎retomar', 'reintentar', '⎋salir'], 'las dos: ⏎ es lo primero');
    v = ver({ caso: 'fuera', hilo: 'Faro', porque: 'servidor fuera de línea desde 14:05', reintentar: true, escribirle: true });
    assert.equal(v.titulo, 'la máquina de «Faro» no responde');
    assert.deepEqual(v.botones, ['⏎despertar', 'escribirle', 'reintentar', '⎋salir']);
    v = ver({ caso: 'fuera', hilo: 'Faro', enCola: true, reintentar: true });
    assert.deepEqual(v.botones, ['despertar·apagado', '⏎reintentar', '⎋salir'], 'ya en cola: apagado, y ⏎ pasa al que sigue');
    // un nombre largo: se corta él, en su parte, y lo de antes y después se ven siempre (el CSS, el del dormido)
    v = ver({ caso: 'fuera', hilo: 'x'.repeat(90) });
    assert.equal(v.linea.getAttribute('title'), 'x'.repeat(90), 'entero, en el globo');
    assert.equal(v.el.querySelector('.estado-antes').textContent, 'la máquina de ');
    assert.equal(v.el.querySelector('.estado-verbo').textContent, '» no responde');
    assert.ok(v.el.querySelector('.ventana').classList.contains('largo'), 'en una ventana angosta, lo de antes pasa a su línea');
    // sin un rojo que grite: el borde de la ventana de siempre; ni el ícono ni nada de la falla en peligro
    const regla = sel => (new RegExp(`\\${sel}\\s*\\{([^}]*)\\}`).exec(css) ?? [])[1] ?? '';
    assert.ok(!/--rojo|--peligro|border/.test(regla('.ventana-falla')), 'la falla no cambia el borde ni grita');
    assert.ok(ver({ caso: 'no-abre', hilo: 'Faro' }).el.querySelector('.estado-icono.tono-atencion'), 'el ícono, en el tono de alerta');
    assert.equal(E.TINTA_FALLA, 'atencion', 'la animación, en la tinta de alerta');

    // puesto en la terminal: su animación (la elegida en un solo lugar, con la semilla del hilo), los botones y las teclas
    const caja = document.createElement('div');
    document.body.append(caja);
    const hechas = [], animadas = [];
    const acciones = { salir: () => hechas.push('salir'), retomar: () => hechas.push('retomar'), reintentar: () => hechas.push('reintentar') };
    const animar = (el, clave, semilla, parametros) => { const a = { el, clave, semilla, parametros, parada: false, parar() { this.parada = true; } }; animadas.push(a); return a; };
    const m = F.ponerFalla(caja, { caso: 'no-abre', hilo: 'Faro', porque: 'su ventana de tmux no responde', reintentar: true, siguiente: 'Molino' },
        acciones, { animar });
    const capa = caja.querySelector('.estado-capa.estado-falla');
    assert.ok(capa, 'la capa, sobre la terminal');
    assert.ok(capa.querySelector('.estado-lugar > .ventana.ventana-estado.ventana-falla'), 'en el lugar del dormido');
    assert.equal(animadas.length, 1);
    assert.equal(animadas[0].clave, E.ANIMACION_FALLA, 'la animación de una falla, en un solo lugar');
    assert.notEqual(E.ANIMACION_FALLA, ANIMACION_DORMIDO, 'otra que la del dormido');
    assert.equal(animadas[0].semilla, semillaDe('Faro'));
    assert.deepEqual(animadas[0].parametros, { tinta: 'atencion' });
    assert.ok(animadas[0].el.classList.contains('estado-fondo') && animadas[0].el.dataset.escala === 'panel');
    assert.equal(document.activeElement, capa.querySelector('button[data-accion="reintentar"]'), 'el foco, en lo primero');
    capa.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    capa.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    capa.querySelector('button[data-accion="salir"]').click();
    assert.deepEqual(hechas, ['reintentar', 'salir', 'salir'], '⏎ lo primero, ⎋ y el botón salen');
    // lo que no se ofrece no se hace, aunque llegue
    capa.querySelector('.ventana-pie').insertAdjacentHTML('beforeend', '<button data-accion="retomar">x</button>');
    capa.querySelector('button[data-accion="retomar"]').click();
    assert.deepEqual(hechas, ['reintentar', 'salir', 'salir'], 'retomar no se ofrecía');
    // otros datos: la ventana cambia, la animación sigue
    m.repintar({ caso: 'no-existe', hilo: 'Faro', retomar: true });
    assert.equal(caja.querySelector('.ventana-titulo').textContent, '«Faro» no existe');
    capa.querySelector('button[data-accion="retomar"]').click();
    assert.deepEqual(hechas.at(-1), 'retomar');
    assert.ok(!animadas[0].parada && animadas.length === 1, 'repintar no rehace el fondo');
    m.quitar();
    assert.ok(!caja.querySelector('.estado-capa') && animadas[0].parada, 'quitarlo saca la capa y para su animación');

    // en el teléfono, el foco no se pone solo; los botones, del alto táctil
    const m2 = F.ponerFalla(caja, { caso: 'no-existe', hilo: 'Faro' }, acciones, { animar, angosto: () => true });
    assert.notEqual(document.activeElement?.closest?.('.estado-capa'), caja.querySelector('.estado-capa'), 'sin foco automático');
    m2.quitar();
    assert.match(css, /\.angosto\s*\{[\s\S]*?\.ventana-estado \.boton\s*\{\s*min-height:\s*var\(--tactil\)/, 'del alto táctil');

    // el ensayo: en la terminal que se ve, con acciones que solo lo quitan
    assert.equal(F.ensayo('no-existe'), 'no hay una terminal a la vista', 'sin terminal, lo dice');
}

console.log('prueba:dormidos ok');
