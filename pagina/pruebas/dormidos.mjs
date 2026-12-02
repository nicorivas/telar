// Prueba de los hilos dormidos vistos desde la página (src/web/dormidos.ts, telar.dormir): qué hilo muestra cada cosa
// que se muestra, que lo que se muestra se diga al cambiar y cada 30 s (oculta, nada) sin pedir despertar a nadie, qué
// dice la foto de otra máquina de uno que duerme allá (`dormidoAlla`, `fotos`), y que escribirle a un agente residente
// cerrado lo abra. Y el modal sobre la terminal de uno dormido (src/web/dormido.ts, componentes/dormido.ts), con un DOM
// (happy-dom): que mostrarlo no lo despierte (el campo vacío, listo y con el foco), que aparezca con su texto y su fondo
// animado (la animación elegida, con la semilla del hilo), que ⏎ y el botón despierten con lo escrito de primer mensaje,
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
        const css = (await import('node:fs')).readFileSync(path.join(aqui, '..', 'media', 'css', 'dormido.css'), 'utf8');
        const regla = sel => (new RegExp(`\\${sel}\\s*\\{([^}]*)\\}`).exec(css) ?? [])[1] ?? '';
        const largo = 'Informe trimestral de la cooperativa: precios, «ventas por el canal digital» y márgenes del segundo semestre';
        const sinEspacios = 'x'.repeat(80);
        for (const [nombre, cede] of [[largo, ''], [sinEspacios, ''], [largo, 'servidor']]) {
            const el = document.createElement('div');
            el.innerHTML = ventanaDormido({ hilo: nombre, desde: '2026-12-02T12:19:00', porque: 'llevaba 30 min sin actividad', cede });
            const linea = el.querySelector('.ventana-titulo .dormido-nombre-linea');
            assert.ok(linea, 'el título, en su línea');
            assert.equal(linea.getAttribute('title'), nombre, 'el nombre entero, en el globo');
            assert.equal(el.querySelector('.dormido-nombre').textContent, nombre, 'el nombre, en su parte (la que se corta)');
            assert.equal(el.querySelector('.dormido-verbo').textContent, cede ? '» se está yendo a servidor' : '» duerme', 'el verbo, aparte');
            assert.equal(el.querySelectorAll('.ventana-titulo').length, 1);
            assert.equal(el.querySelector('.ventana-ayuda').textContent,
                cede ? 'desde las 12:19 · si el traspaso falla, despierta aquí solo' : 'desde las 12:19 · 30 min sin actividad');
        }
        assert.match(regla('.dormido-nombre-linea'), /white-space:\s*nowrap/, 'una sola línea');
        assert.match(regla('.dormido-nombre'), /text-overflow:\s*ellipsis/, 'el nombre se corta con «…»');
        assert.match(regla('.dormido-nombre'), /flex:\s*0 1 auto/, 'el nombre es lo que cede');
        assert.match(regla('.dormido-verbo'), /flex:\s*0 0 auto/, '«duerme» no cede');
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
        despertar: async texto => { pedidos.push(texto); return await contestar(); },
        animar: (el, clave, semilla) => { const a = { el, clave, semilla, parada: false, parar() { this.parada = true; } }; animadas.push(a); return a; },
        alVerse: v => vistos.push(v),
        despierto: () => { despiertos++; },
        ahora: () => reloj,
    });
    assert.ok(!m.visible() && !caja.querySelector('.dormido-capa'), 'despierto: nada');

    // se duerme: la lista lo dice y el modal aparece, con el fondo animado y su texto
    dato = { desde: '2026-12-02T10:39:00', conversacion: 'e80e5683-1111', porque: 'llevaba 30 min sin actividad', cede: '' };
    oyente();
    const capa = caja.querySelector('.dormido-capa');
    assert.ok(m.visible() && capa, 'dormido: el modal');
    // mostrar un dormido no llama despertar: el modal sale listo para escribir, sin «despertando»
    assert.deepEqual(pedidos, [], 'mostrarlo no lo despierta');
    assert.equal(capa.querySelector('.dormido-texto').value, '', 'el campo, vacío');
    assert.ok(!capa.querySelector('.dormido-texto').disabled && !capa.querySelector('button[data-accion="despertar"]').disabled,
        'el campo y el botón, listos');
    assert.ok(!capa.classList.contains('despertando') && !capa.querySelector('.boton-gira'), 'nada gira');
    assert.equal(document.activeElement, capa.querySelector('.dormido-texto'), 'el foco, en el campo');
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
    assert.equal(capa.querySelector('.dormido-texto').placeholder, 'lo que escribas le llega como primer mensaje');
    assert.ok(capa.querySelector('button[data-accion="despertar"]').textContent.includes('despertar'));
    assert.equal(animadas.length, 1);
    assert.equal(animadas[0].clave, ANIMACION_DORMIDO, 'la animación elegida, en un solo lugar');
    assert.equal(animadas[0].semilla, semillaDe('Faro'), 'con la semilla del hilo');
    assert.ok(animadas[0].el.classList.contains('dormido-fondo') && animadas[0].el.dataset.escala === 'panel', 'de fondo, en panel');
    oyente();
    assert.equal(caja.querySelectorAll('.dormido-capa').length, 1, 'la misma lista otra vez: el mismo modal');

    // falla: lo dice, y se queda con lo escrito
    contestar = async () => ({ error: '«Faro» no tiene ventana viva en esta máquina' });
    const campo = () => caja.querySelector('.dormido-texto');
    campo().value = 'sigue con lo de ayer';
    campo().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(pedidos, ['sigue con lo de ayer'], '⏎ despierta, con lo escrito de primer mensaje');
    assert.ok(m.visible(), 'si falla, el modal se queda');
    assert.ok(caja.querySelector('.dormido-problema').textContent.includes('no tiene ventana viva'), 'y dice por qué');
    assert.equal(campo().value, 'sigue con lo de ayer', 'lo escrito sigue ahí');
    assert.ok(!animadas[0].parada, 'la animación sigue');
    // ⇧⏎ es una línea nueva: no despierta
    campo().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }));
    await new Promise(r => setTimeout(r, 0));
    assert.equal(pedidos.length, 1);

    // el botón, otra vez: despierta, y el modal y su animación se van
    contestar = async () => ({ hecho: '«Faro» despertó (conversación e80e5683)' });
    caja.querySelector('button[data-accion="despertar"]').click();
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(pedidos, ['sigue con lo de ayer', 'sigue con lo de ayer']);
    assert.ok(!m.visible() && !caja.querySelector('.dormido-capa'), 'despertó: el modal se fue');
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
    assert.ok(!m.visible() && pedidos.length === 3, 'despertó con el botón (campo vacío: sin primer mensaje)');
    assert.equal(pedidos[2], '');
    dato = null; oyente();
    dato = { desde: '2026-12-02T11:30:00', conversacion: 'e80e5683', porque: 'lo pidieron', cede: '' };
    oyente();
    assert.ok(m.visible(), 'se durmió de nuevo: el modal, aunque no pasó la gracia');
    assert.equal(campo().value, '', 'con el campo vacío');
    dato = null; oyente();

    // el de una mudanza: su texto, y no ofrece despertar
    dato = { desde: '2026-12-02T10:39:00', conversacion: 'e80e5683', porque: '', cede: 'servidor' };
    oyente();
    const y = caja.querySelector('.ventana-dormido').textContent;
    assert.ok(y.includes('«Faro» se está yendo a servidor') && y.includes('si el traspaso falla, despierta aquí solo'), y);
    assert.equal(caja.querySelector('.ventana-dormido .ventana-ayuda').textContent, 'desde las 10:39 · si el traspaso falla, despierta aquí solo',
        'la mudanza, también en dos líneas');
    assert.ok(!y.includes('viaje entera') && !y.includes('e80e5683'), `lo justo: ${y}`);
    assert.ok(!caja.querySelector('.dormido-texto') && !caja.querySelector('button[data-accion="despertar"]'), 'sin campo ni botón');
    await m.despertar();
    assert.equal(pedidos.length, 3, 'no se despierta mientras viaja');
    m.cerrar();
    assert.ok(!caja.querySelector('.dormido-capa') && !oyente, 'cerrar la terminal lo saca y deja de escuchar');

    // uno de otra máquina, por su foto (como lo arma web/terminal.ts): su gracia, más larga, porque la foto llega tarde
    const fotos = new D.Fotos();
    const caja2 = document.createElement('div');
    document.body.append(caja2);
    const alla = [];
    const m2 = M.montarDormido(caja2, 'Secretaría', {
        leer: () => D.dormidoAlla('Secretaría', 'servidor', fotos.otras),
        alCambiar: f => fotos.alCambiar(f),
        despertar: async texto => { alla.push(texto); return { hecho: '«Secretaría» despertó (en servidor)' }; },
        animar: () => ({ parar() {} }),
        gracia: 90_000,
        ahora: () => reloj,
    });
    assert.ok(!m2.visible());
    fotos.poner(otras);
    assert.ok(m2.visible() && caja2.textContent.includes('desde las 14:32'), 'su foto lo dice dormido: el modal, con su hora');
    assert.deepEqual(alla, [], 'mostrarlo no lo despierta');
    caja2.querySelector('.dormido-texto').value = 'hola';
    caja2.querySelector('button[data-accion="despertar"]').click();
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(alla, ['hola'], 'el botón lo despierta allá, con lo escrito');
    reloj += M.GRACIA + 1;
    fotos.poner(otras);
    assert.ok(!m2.visible(), 'la foto atrasada no lo trae de vuelta, aunque pasó la gracia de aquí');
    reloj += 90_000;
    fotos.poner(otras);
    assert.ok(m2.visible(), 'pasada la suya, si sigue dormido, vuelve');
    m2.cerrar();
}

console.log('prueba:dormidos ok');
