// Prueba del motor de animaciones (componentes/animacion.ts), su colección (componentes/animaciones/) y lo vivo
// (web/animaciones.ts, sobre web/vivo.ts y el latido de la página, web/latido.ts):
// 1. El motor puro: registrar (lo que se niega), los parámetros (lo que se lee de un data-*: «1,5», fuera de rango, una
//    opción que no hay, un juego de letras, una tinta, sí/no), la grilla y su HTML (tramos de la misma tinta y luz, los
//    blancos que no cortan, lo que se escapa), el ruido con semilla y el instante de una de una sola vez.
// 2. La colección, cada una: el tamaño exacto en una fila y en un panel (también chicos), el mismo instante con la misma
//    semilla da el mismo cuadro (y otra semilla, otro), se mueve, una de una vez se queda en su último cuadro, el cuadro
//    quieto es el de «reducir movimiento», su ficha (qué es, para qué, por qué) y lo que tarda un cuadro grande.
// 3. Lo vivo, en un DOM (happy-dom) con un requestAnimationFrame y un IntersectionObserver de mentira: una animación en
//    un elemento, sus filas en el DOM, que se mueve y para; un panel en un canvas de mentira (un fillText por tramo, en su
//    columna y con la tinta y la luz del tema de su caja, y en el cuadro siguiente solo las filas que cambiaron); con «reducir movimiento», su cuadro quieto y ningún cuadro
//    pedido; `data-t` la deja quieta en ese instante; una de una vez deja de pedir cuadros al terminar; lo declarativo
//    (`data-animacion` y sus `data-*`), cambiar parámetros sin cortar su reloj; lo que no se ve no pide nada; la pestaña
//    escondida tampoco; y un solo requestAnimationFrame para todo, también con el arte de los mundos.
// Y lo de la segunda colección: los íconos como letras (chicos en una celda, enteros en dos con `SIGUE`, su HTML y su
// dibujo en un canvas), las dos capas (sus parámetros, componerlas, dos planos que se pintan cada uno a su ritmo, la de
// adelante corrida) y el parámetro `letras` (ascii, bloques, íconos, mezcla) de cada una que lo tiene.
// 4. El CSS (media/css/animaciones.css): las tintas por token, sin colores fijos, sin esquinas redondeadas, nada que se
//    mueva por CSS, sus tokens en tokens.css y en el marco de la página.
// Corre en Node: npm run prueba:animaciones
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(aqui, '..', 'src');
const css = n => readFileSync(path.join(aqui, '..', 'media', 'css', `${n}.css`), 'utf8');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'Element', 'HTMLElement', 'Node', 'Event', 'getComputedStyle'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
// un requestAnimationFrame de mentira: los cuadros pedidos esperan a que la prueba los corra, con el reloj que ella dice
let pedidos = new Map(), siguiente = 1, reloj = 0;
globalThis.requestAnimationFrame = fn => { const id = siguiente++; pedidos.set(id, fn); return id; };
globalThis.cancelAnimationFrame = id => { pedidos.delete(id); };
const cuadros = (n, ms = 16) => {
    for (let i = 0; i < n; i++) {
        reloj += ms;
        const ahora = [...pedidos.values()];
        pedidos = new Map();
        for (const fn of ahora) fn(reloj);
    }
};
let quieto = false;
globalThis.matchMedia = q => ({ matches: /reduced-motion: reduce/.test(q) && quieto });

const dir = mkdtempSync(path.join(tmpdir(), 'animaciones-'));
const entrada = path.join(dir, 'entrada.ts');
const de = r => JSON.stringify(path.join(src, r));
writeFileSync(entrada, [
    `export * as M from ${de('componentes/animacion.ts')};`,
    `import ${de('componentes/animaciones/index.ts')};`,
    `export * as C from ${de('componentes/campo.ts')};`,
    `export * as Q from ${de('web/puntero.ts')};`,
    `export * as K from ${de('componentes/catalogo-animaciones.ts')};`,
    `export * as V from ${de('web/animaciones.ts')};`,
    `export * as L from ${de('web/latido.ts')};`,
    `export * as A from ${de('componentes/arte.ts')};`,
    `import ${de('componentes/arte/index.ts')};`,
    `export * as AV from ${de('web/arte-vivo.ts')};`,
].join('\n'));
const salida = path.join(dir, 'animaciones.cjs');
await build({ entryPoints: [entrada], bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning' });
const { M, C, Q, K, V, L, A, AV } = require(salida);

// ── 1. el motor puro ──
{
    const bien = { que: 'q', para: 'p', fps: 8, dibujar() {} };
    assert.throws(() => M.registrarAnimacion('Mal Nombre', bien), /minúsculas/);
    assert.throws(() => M.registrarAnimacion('x', { ...bien, fps: 0 }), /cuadros por segundo/);
    assert.throws(() => M.registrarAnimacion('x', { ...bien, dura: -1 }), /dura algo/);
    assert.throws(() => M.registrarAnimacion('x', { ...bien, parametros: { 'Malo': { tipo: 'numero', de: 1, min: 0, max: 2 } } }), /minúsculas y números/);
    assert.throws(() => M.registrarAnimacion('x', { ...bien, parametros: { t: { tipo: 'numero', de: 1, min: 0, max: 2 } } }), /data-t ya dice otra cosa/);
    assert.throws(() => M.registrarAnimacion('x', { ...bien, parametros: { n: { tipo: 'numero', de: 5, min: 0, max: 2 } } }), /fuera de su rango/);
    assert.throws(() => M.registrarAnimacion('x', { ...bien, parametros: { o: { tipo: 'opcion', de: 'z', opciones: ['a'] } } }), /no es una de sus opciones/);
    assert.equal(M.animacion('x'), undefined, 'lo que se niega no queda registrado');

    // los parámetros: lo que llegue, como sirve
    const p = { tipo: 'numero', de: 1, min: .5, max: 3 };
    assert.equal(M.valor(p, '1,5'), 1.5, 'la coma decimal');
    assert.equal(M.valor(p, '9'), 3, 'fuera de rango, acotado');
    assert.equal(M.valor(p, 'nada'), 1, 'lo que no es número: el de fábrica');
    assert.equal(M.valor(p, ''), 1);
    assert.equal(M.valor({ tipo: 'entero', de: 2, min: 1, max: 9 }, '4.6'), 5, 'un entero se redondea');
    assert.equal(M.valor({ tipo: 'opcion', de: 'a', opciones: ['a', 'b'] }, 'c'), 'a', 'una opción que no hay');
    const letras = { tipo: 'letras', de: '.:', juegos: { puntos: '˙·.' } };
    assert.equal(M.valor(letras, 'puntos'), '˙·.', 'un juego por su nombre');
    assert.equal(M.valor(letras, '<b>'), '.:', 'letras que romperían el HTML: no');
    assert.equal(M.valor({ tipo: 'tinta', de: 'tenue' }, 'acento'), 'acento');
    assert.equal(M.valor({ tipo: 'tinta', de: 'tenue' }, '#ff0000'), 'tenue', 'una tinta es un token, nunca un hex');
    assert.equal(M.valor({ tipo: 'si', de: true }, 'no'), false);
    assert.equal(M.valor({ tipo: 'si', de: false }, ''), false);

    // la grilla
    const g = new M.Grilla(5, 2);
    g.poner(1, 0, 'a', 'acento', .5);
    g.poner(9, 9, 'z');
    g.poner(1.4, 1.2, 'b', 'peligro', 1);
    assert.equal(g.texto(), ' a   \n b   ');
    assert.deepEqual([g.leer(1, 0), g.tinta(1, 0), g.luz(1, 0)], ['a', 'acento', .45]);
    assert.equal(g.leer(9, 9), '', 'fuera de la grilla, nada');
    assert.deepEqual([M.nivel(1), M.nivel(.7), M.nivel(.45), M.nivel(.1)], [0, 1, 2, 3], 'cuatro luces');
    // su HTML: un tramo por tinta y luz, los blancos dentro del tramo, lo de HTML escapado
    const h = new M.Grilla(8, 1);
    for (const [x, c] of [[0, '─'], [1, '─'], [3, '─'], [4, '<'], [6, '◆']]) h.poner(x, 0, c, x === 6 ? 'exito' : 'tenue', x === 6 ? 1 : .45);
    const html = M.filaHtml(h, 0);
    assert.equal(html, '<i class="c1 k2">── ─&lt; </i><i class="c5">◆ </i>', 'tramos, blancos sin cortar (van en el tramo abierto), escapado');
    assert.equal((html.match(/<i /g) ?? []).length, 2);

    // los íconos: chicos en una celda, anchos en dos (la segunda, SIGUE), y su HTML
    const I = '\u{ea71}', L = '\u{f0a9e}';
    assert.ok(M.esIcono(I) && M.esIcono(L) && !M.esIcono('a') && !M.esIcono('─') && !M.esIcono(M.SIGUE), 'qué es un ícono: la zona privada de Unicode');
    const gi = new M.Grilla(6, 1);
    gi.poner(0, 0, I, 'acento', 1);
    gi.ponerAncho(2, 0, L, 'acento', 1);
    gi.ponerAncho(5, 0, I, 'exito', 1);
    assert.equal(gi.leer(3, 0), M.SIGUE, 'un ícono ancho ocupa la celda de su derecha');
    assert.ok(!gi.ancho(0) && gi.ancho(2) && !gi.ancho(5), 'chico, ancho, y en la última columna, chico');
    assert.equal(M.filaHtml(gi, 0), `<i class="c3 ic">${I}  </i><i class="c3">${L} </i><i class="c5 ic">${I}</i>`,
        'el chico en un tramo ic (su blanco, doble: mide una letra), el ancho sin su SIGUE');
    gi.poner(3, 0, 'x', 'acento', 1);
    assert.ok(!gi.ancho(2), 'si se escribe encima de su segunda celda, vuelve a ser chico');
    const suelto = new M.Grilla(3, 1);
    suelto.letras[1] = M.SIGUE;
    assert.equal(M.filaHtml(suelto, 0), '   ', 'un SIGUE sin ícono a su izquierda es un blanco');

    // las dos capas: sus parámetros se agregan solos
    const capa = { que: 'q', para: 'p', fps: 8, dibujar: g => g.poner(0, 0, 'a', 'acento'),
        fondo: { que: 'atrás', fps: 2, juegos: ['puntos', 'lunas'], dibujar: (g, t) => { for (let x = 0; x < g.cols; x++) g.poner(x, 0, t > 1 ? ':' : '.', 'tenue'); } } };
    assert.throws(() => M.registrarAnimacion('x', { ...capa, fondo: { ...capa.fondo, fps: 0 } }), /capa de atrás dice sus cuadros/);
    assert.throws(() => M.registrarAnimacion('x', { ...capa, fondo: { ...capa.fondo, juegos: [] } }), /juegos de letras/);
    const dos = M.registrarAnimacion('prueba-capas', capa);
    for (const k of ['capas', 'mezcla', 'fondotinta', 'fondovelocidad', 'fondoletras', 'fondoluz']) assert.ok(dos.parametros[k], `con capa de atrás: ${k}`);
    assert.deepEqual([dos.parametros.capas.de, dos.parametros.mezcla.de, dos.parametros.fondoletras.de], ['dos', 'encima', 'puntos']);
    assert.ok(M.conFondo(dos, M.valores(dos)) && !M.conFondo(dos, M.valores(dos, { capas: 'una' })));
    // compuestas: la de adelante gana, la de atrás llena lo vacío, con su luz
    const c = M.cuadro('prueba-capas', 0, 4, 1, { fondoluz: .5 });
    assert.equal(c.texto(), 'a...');
    assert.equal(c.luz(1, 0), .45, 'la de atrás, con su luz (la mitad de la entera: la tercera)');
    assert.equal(M.cuadro('prueba-capas', 0, 4, 1, { capas: 'una' }).texto(), 'a   ', 'con una capa, sin la de atrás');
    // su reloj: el de adelante por su velocidad (y la de la animación)
    assert.equal(M.capas('prueba-capas', 1.5, 4, 1).fondo.texto(), '....', 'a la mitad de velocidad, a los 1,5 s va en 0,75');
    assert.equal(M.capas('prueba-capas', 1.5, 4, 1, { fondovelocidad: 1 }).fondo.texto(), '::::');
    // un ícono ancho de atrás solo pasa entero si su segunda celda está libre
    const fr = new M.Grilla(4, 1), fo = new M.Grilla(4, 1), de = new M.Grilla(4, 1);
    fo.ponerAncho(0, 0, L); fo.ponerAncho(2, 0, L); fr.poner(3, 0, 'z');
    M.componer(fr, fo, de);
    assert.ok(de.ancho(0) && !de.ancho(2) && de.leer(3, 0) === 'z', 'el de atrás que choca con uno de adelante queda chico');

    // el ruido con semilla: entre -1 y 1, el mismo para la misma semilla, otro para otra
    let min = 1, max = -1;
    for (let i = 0; i < 2000; i++) { const r = M.ruido(3, i * .37, i * .11, i * .05); min = Math.min(min, r); max = Math.max(max, r); }
    assert.ok(min >= -1.01 && max <= 1.01 && max - min > 1, `el ruido entre -1 y 1 (${min.toFixed(2)}…${max.toFixed(2)})`);
    assert.equal(M.ruido(3, 1.3, 2.7, .5), M.ruido(3, 1.3, 2.7, .5));
    assert.notEqual(M.ruido(3, 1.3, 2.7, .5), M.ruido(4, 1.3, 2.7, .5));
    assert.equal(M.hash(7, 1, 2, 3), M.hash(7, 1, 2, 3));
    assert.notEqual(M.hash(7, 1, 2, 3), M.hash(7, 1, 2, 4));
}

// ── 2. la colección ──
const COLECCION = ['dormido', 'tejiendo', 'bordado', 'esperando', 'cargando', 'traspaso', 'vacio', 'constelacion', 'cortado', 'hecho', 'fiesta', 'trama', 'seda', 'bastidor', 'madeja'];
{
    assert.deepEqual(M.animaciones().map(a => a.clave).filter(k => !k.startsWith('prueba-')), COLECCION, 'las de fábrica, en su orden');
    const tamanos = [[24, 1], [61, 1], [3, 1], [48, 12], [83, 27], [9, 3], [1, 1]];
    const tiempos = [0, .37, 1.1, 2.5, 7.9, 31];
    const resumen = [];
    for (const a of M.animaciones().filter(x => !x.clave.startsWith('prueba-'))) {
        assert.ok(a.nombre && a.que && a.para && a.porque, `${a.clave}: qué es, para qué y por qué, para el catálogo`);
        // de 4 a 20 cuadros por segundo, lo justo para letras; hasta 30 una de una vez corta, con un golpe que pide más
        // (fiesta: docs/animaciones.md, «Lo que gasta»)
        assert.ok(a.fps >= 4 && a.fps <= (a.dura && a.dura <= 1.5 ? 30 : 20), `${a.clave}: ${a.fps} fps, lo justo para letras`);
        assert.ok(a.parametros.semilla && a.parametros.velocidad, `${a.clave}: semilla y velocidad`);
        for (const [cols, filas] of tamanos) {
            const vistos = new Set();
            for (const t of tiempos) {
                const g = M.cuadro(a, t, cols, filas);
                assert.equal(g.cols * g.filas, g.letras.length);
                const lineas = g.texto().split('\n');
                assert.equal(lineas.length, filas, `${a.clave} ${cols}×${filas}: ${filas} filas`);
                for (const l of lineas) assert.equal([...l].length, cols, `${a.clave} ${cols}×${filas} a los ${t} s: ${cols} letras («${l}»)`);
                for (const c of g.letras) assert.equal([...c].length, 1, `${a.clave}: una letra por celda («${c}»)`);
                const otra = M.cuadro(a, t, cols, filas);
                assert.deepEqual([otra.letras, [...otra.tintas], [...otra.niveles]], [g.letras, [...g.tintas], [...g.niveles]], `${a.clave}: el mismo instante, el mismo cuadro`);
                vistos.add(g.texto() + [...g.niveles].join(''));
                if (cols >= 24) assert.ok(g.texto().trim(), `${a.clave} ${cols}×${filas} a los ${t} s: dibuja algo`);
            }
            if (cols >= 24 && !a.dura) assert.ok(vistos.size >= 3, `${a.clave} ${cols}×${filas}: se mueve (${vistos.size} cuadros distintos)`);
        }
        // otra semilla, otro dibujo (en un panel, y en el instante que se mueve)
        const s1 = M.cuadro(a, 2.5, 80, 20, { semilla: 1 }), s2 = M.cuadro(a, 2.5, 80, 20, { semilla: 4242 });
        assert.notDeepEqual([s1.letras, [...s1.niveles], [...s1.tintas]], [s2.letras, [...s2.niveles], [...s2.tintas]], `${a.clave}: otra semilla, otro cuadro`);
        // la velocidad: el doble de rápido a los 1,2 s es lo mismo que a los 2,4 s
        assert.deepEqual(M.cuadro(a, 1.2, 60, 14, { velocidad: 2 }).letras, M.cuadro(a, 2.4, 60, 14).letras, `${a.clave}: la velocidad es su reloj`);
        // el cuadro quieto (reducir movimiento): el de su instante elegido, no un hueco
        const q = M.cuadroQuieto(a, 60, 14);
        assert.ok(q.texto().replace(/\s/g, '').length > 20, `${a.clave}: el cuadro quieto dibuja algo`);
        assert.deepEqual(q.letras, M.cuadro(a, a.quieto, 60, 14).letras);
        // una de una vez: después de durar, siempre el mismo (y el quieto es el último, salvo que diga otro: el de fiesta
        // es el de después del golpe, porque al final ya no queda la fila)
        if (a.dura) {
            assert.deepEqual(M.cuadro(a, a.dura + 3, 60, 14).letras, M.cuadro(a, a.dura, 60, 14).letras, `${a.clave}: se queda en su último cuadro`);
            assert.equal(a.quieto, a.clave === 'fiesta' ? .42 : a.dura);
            assert.equal(M.instante(a, a.dura + 3), a.dura);
            assert.ok(M.instante(a, a.dura + .5, { bucle: true }) <= a.dura && M.instante(a, 50, { bucle: true }) < a.dura + .01, 'en bucle, vuelve a empezar');
        }
        // sus letras: cada juego dibuja, y el de íconos, con íconos
        if (a.parametros.letras?.tipo === 'opcion') {
            assert.deepEqual([...a.parametros.letras.opciones], [...(a.campo ? C.ASPECTOS.filter(l => l !== 'trazos' || a.clave === 'seda') : M.LETRAS)], `${a.clave}: letras ascii, bloques, íconos o mezcla (y las de un campo, sus aspectos)`);
            const conIconos = l => M.cuadro(a, 3.1, 80, 20, { letras: l, capas: 'una' }).letras.some(M.esIcono);
            for (const l of a.parametros.letras.opciones) assert.ok(M.cuadro(a, 3.1, 80, 20, { letras: l }).texto().trim(), `${a.clave}: con letras ${l}, dibuja`);
            assert.ok(conIconos('iconos'), `${a.clave}: con íconos, íconos`);
            assert.ok(!conIconos('ascii') && !conIconos('bloques'), `${a.clave}: en ascii y bloques, ninguno`);
            assert.ok(M.cuadro(a, 3.1, 80, 20, { letras: 'ascii', capas: 'una' }).letras.every(x => x.charCodeAt(0) < 128), `${a.clave}: ascii es ASCII`);
        }
        // su capa de atrás: con dos capas, otro cuadro; la de atrás, más lenta que la de adelante
        if (a.fondo) {
            assert.ok(a.fondo.fps < a.fps, `${a.clave}: la de atrás, a menos cuadros (${a.fondo.fps} contra ${a.fps})`);
            const una = M.cuadro(a, 4.2, 80, 20, { capas: 'una' }), dos = M.cuadro(a, 4.2, 80, 20, { capas: 'dos' });
            assert.notDeepEqual([una.letras, [...una.niveles]], [dos.letras, [...dos.niveles]], `${a.clave}: dos capas no es una`);
            assert.ok(M.capas(a, 4.2, 80, 20, { capas: 'dos' }).fondo.texto().trim(), `${a.clave}: la de atrás dibuja algo`);
            for (const j of a.parametros.fondoletras.opciones) assert.ok(M.capas(a, 4.2, 80, 20, { fondoletras: j }).fondo.texto().trim(), `${a.clave}: atrás con ${j}`);
        }
        // lo que tarda un cuadro grande (un panel de 160 × 48, como una ventana): el promedio de 20
        const g = new M.Grilla(160, 48), v = M.valores(a), gf = new M.Grilla(160, 48);
        const t0 = performance.now();
        for (let i = 0; i < 20; i++) M.dibujarEn(g, a, i * .13, v);
        const ms = (performance.now() - t0) / 20;
        // y su capa de atrás (que se dibuja a su ritmo, más lento)
        let msFondo = 0;
        if (M.conFondo(a, v)) {
            const t2 = performance.now();
            for (let i = 0; i < 20; i++) M.dibujarFondoEn(gf, a, i * .13, v);
            msFondo = (performance.now() - t2) / 20;
        }
        const fila = new M.Grilla(60, 1);
        const t1 = performance.now();
        for (let i = 0; i < 200; i++) M.dibujarEn(fila, a, i * .13, v);
        const msFila = (performance.now() - t1) / 200;
        resumen.push(`${a.clave} ${ms.toFixed(2)} ms (panel 160×48)${msFondo ? ` + ${msFondo.toFixed(2)} ms atrás` : ''}, ${(msFila * 1000).toFixed(0)} µs (fila de 60)`);
        assert.ok(ms < 40, `${a.clave}: un cuadro de 160×48 en ${ms.toFixed(1)} ms (a ${a.fps} fps)`);
    }
    if (process.env.MEDIR) console.log(resumen.join('\n'));

    // el código que se copia: solo lo que no es de fábrica
    const d = M.animacion('dormido');
    assert.equal(M.codigoJs(d, {}), "animacion(el, 'dormido');");
    assert.equal(M.codigoJs(d, { semilla: '7', respiracion: 6 }), "animacion(el, 'dormido', { semilla: 7 });");
    assert.equal(M.codigoHtml(d, { semilla: 7, tinta: 'exito' }), '<div data-animacion="dormido" data-semilla="7" data-tinta="exito"></div>');
}

// ── 2b. los campos y sus aspectos (componentes/campo.ts) ──
const igual = (a, b) => assert.deepEqual([a.letras, [...a.tintas], [...a.niveles]], [b.letras, [...b.tintas], [...b.niveles]]);
const distinto = (a, b, que) => assert.notDeepEqual([a.letras, [...a.niveles]], [b.letras, [...b.niveles]], que);
{
    // la matriz de Bayer: los 64 umbrales, cada uno una vez, y en cada cuarto la misma densidad
    assert.deepEqual([...C.BAYER].map(v => v * 64 - .5).sort((a, b) => a - b), Array.from({ length: 64 }, (_, i) => i));
    assert.deepEqual([0, 1, 8, 9].map(i => C.BAYER[i] < .5), [true, false, false, true], 'en damero');

    // una luz pareja: la parte de los puntos que se enciende es esa luz, en cada aspecto de puntos finos
    const plano = M.registrarAnimacion && C.registrarCampo('prueba-plano', { que: 'q', para: 'p', fps: 5, letras: 'tramado',
        parametros: { luz: { tipo: 'numero', de: .5, min: 0, max: 1 } }, campo: (t, p) => () => p.luz });
    assert.ok(plano.campo && !M.animacion('trama').campo, 'un campo se sabe campo');
    for (const k of ['letras', 'contraste', 'doblez']) assert.ok(plano.parametros[k], `a un campo se le agrega solo: ${k}`);
    const densidad = (letras, luz, cols = 80, filas = 24) => {
        let n = 0;
        for (const c of M.cuadro(plano, 0, cols, filas, { letras, luz }).letras) for (let b = Math.max(0, C.puntosFinos(c)); b; b &= b - 1) n++;
        return n / (cols * filas * 8);
    };
    for (const l of ['tramado', 'semitono', 'grabado', 'difusion']) {
        const d = [0, .25, .5, .75, 1].map(x => densidad(l, x));
        assert.equal(d[0], 0, `${l}: sin luz, nada`);
        assert.ok(d[4] > .97, `${l}: con toda la luz, lleno (${d[4]})`);
        for (let i = 1; i < 5; i++) assert.ok(d[i] > d[i - 1], `${l}: más luz, más puntos (${d})`);
        assert.ok(Math.abs(d[2] - .5) < .1, `${l}: con la mitad de la luz, la mitad de los puntos (${d[2]})`);
    }
    // cada aspecto se ve distinto, y ninguno se sale de la grilla
    const vistos = new Set(C.ASPECTOS.map(l => { const g = M.cuadro('seda', 9, 60, 20, { letras: l }); assert.equal(g.letras.length, 1200); return g.texto(); }));
    assert.equal(vistos.size, C.ASPECTOS.length, 'nueve aspectos, nueve dibujos');
    // las letras finas: 2 × 4 en un panel (braille), 2 × 2 en una fila (cuadrantes, que la letra de la página trae)
    assert.ok(M.cuadro('seda', 9, 60, 20).letras.some(c => C.puntosFinos(c) > 0));
    const enFila = M.cuadro('seda', 9, 60, 1);
    assert.ok(enFila.letras.every(c => C.puntosFinos(c) < 0) && /[▘▖▌▝▀▞▛▗▚▄▙▐▜▟█]/.test(enFila.texto()), 'en una fila, sin braille');
    assert.deepEqual([C.puntosFinos('⠁'), C.puntosFinos('⡀'), C.puntosFinos('⠈'), C.puntosFinos('⢀'), C.puntosFinos('⣿'), C.puntosFinos('a')], [1, 8, 16, 128, 255, -1], 'qué punto es cada uno');

    // el lugar va en líneas desde el centro: un círculo sale redondo (una letra es la mitad de ancha)
    C.registrarCampo('prueba-disco', { que: 'q', para: 'p', fps: 5, letras: 'bloques', campo: () => (x, y) => (Math.hypot(x, y) < 8 ? 1 : 0) });
    const disco = M.cuadro('prueba-disco', 0, 80, 24).texto().split('\n');
    const anchoDisco = Math.max(...disco.map(l => l.trim().length)), altoDisco = disco.filter(l => l.trim()).length;
    assert.ok(Math.abs(anchoDisco * .51 / altoDisco - 1) < .12, `redondo (${anchoDisco} × ${altoDisco})`);

    // la tinta de cada celda, del campo; y lo que falla o no es un número, en blanco
    C.registrarCampo('prueba-tinta', { que: 'q', para: 'p', fps: 5, letras: 'bloques', campo: () => ({ luz: () => 1, tinta: (v, x) => (x < 0 ? 'peligro' : 'exito') }) });
    const tt = M.cuadro('prueba-tinta', 0, 10, 2);
    assert.deepEqual([tt.tinta(0, 0), tt.tinta(9, 1)], ['peligro', 'exito']);
    C.registrarCampo('prueba-rota', { que: 'q', para: 'p', fps: 5, letras: 'tramado', campo: () => () => { throw new Error('rota'); } });
    C.registrarCampo('prueba-nan', { que: 'q', para: 'p', fps: 5, letras: 'difusion', campo: () => () => NaN });
    for (const k of ['prueba-rota', 'prueba-nan']) assert.equal(M.cuadro(k, 0, 12, 4).texto().trim(), '', `${k}: en blanco, y no rompe nada`);
}
{
    // el puntero, como un dato: su fuerza sube al llegar, baja más lento al irse, y no salta si vuelve
    const q = { x: 30, y: 10, desde: 2 };
    assert.equal(M.punteroEn(undefined, 3), undefined);
    assert.equal(M.punteroEn(q, 2), undefined, 'recién llega: todavía nada');
    assert.equal(M.punteroEn(q, 5).fuerza, 1);
    assert.equal(M.punteroEn(q, 5).lleva, 3);
    const ido = { ...q, hasta: 5 }, f = [5, 5.2, 5.5, 5.8].map(t => M.punteroEn(ido, t).fuerza);
    assert.ok(f.every((x, i) => !i || x < f[i - 1]) && f[0] === 1, `al irse, baja de a poco (${f})`);
    assert.equal(M.punteroEn(ido, 5 + M.PUNTERO_SE_VA), undefined, 'y después, nada');
    assert.ok(M.punteroEn({ ...q, hasta: 2.1 }, 2.1).fuerza < .5, 'el que pasa rápido no alcanza toda su fuerza');

    for (const k of ['seda', 'bastidor', 'madeja']) {
        const c = (t, puntero, crudos = {}) => M.cuadro(k, t, 80, 30, crudos, { puntero });
        const p = { x: 40, y: 12, desde: 1 };
        igual(c(3, p), c(3, { ...p }));
        distinto(c(3, p), c(3), `${k}: el puntero lo dobla`);
        distinto(c(3, p), c(3, { ...p, x: 30 }), `${k}: y según dónde está`);
        igual(c(3, p, { doblez: 0 }), c(3, undefined, { doblez: 0 }));
        igual(c(3, { ...p, hasta: 1.8 }), c(3));
        igual(c(.5, p), c(.5));
        igual(M.capas(k, 0, 80, 30, {}, { quieto: true, puntero: { ...p, desde: -9 } }).frente, M.cuadroQuieto(M.animacion(k), 80, 30));
    }
    // dobla cerca y no lejos (la esquina de abajo a la izquierda, con el puntero arriba a la derecha)
    const con = M.cuadro('seda', 3, 120, 40, {}, { puntero: { x: 110, y: 4, desde: 0 } }), sin = M.cuadro('seda', 3, 120, 40);
    for (let y = 25; y < 40; y++) assert.equal(con.texto().split('\n')[y].slice(0, 50), sin.texto().split('\n')[y].slice(0, 50));
}
{
    // la madeja: cada figura es otra, el giro y la inclinación la mueven, y una vuelta entera es la misma
    const c = o => M.cuadro('madeja', 2, 80, 30, o);
    distinto(c({ figura: 'nudo' }), c({ figura: 'ovillo' }), 'otra figura');
    distinto(c({ figura: 'nudo' }), c({ figura: 'helice' }), 'otra figura');
    distinto(c({}), c({ giro: 40 }), 'girada');
    distinto(c({}), c({ inclinacion: 60 }), 'inclinada');
    const a = c({ giro: -180 }), b = c({ giro: 180 });
    assert.ok(a.letras.filter((l, i) => l !== b.letras[i]).length < 12, 'media vuelta para un lado o para el otro es lo mismo');
    // el ovillo es una bola sin agujeros: cada fila del medio, llena de lado a lado
    for (const l of M.cuadro('madeja', 2, 80, 30, { figura: 'ovillo', letras: 'ascii', contraste: .4 }).texto().split('\n').slice(8, 22))
        assert.ok(!/\S {3,}\S/.test(l), `sin agujeros («${l.trim()}»)`);
}

// ── 3. lo vivo ──
const nuevo = (atr = {}) => {
    const el = document.createElement('div');
    for (const [k, v] of Object.entries(atr)) el.setAttribute(k, v);
    document.body.appendChild(el);
    return el;
};
const filasDe = el => [...el.querySelectorAll('.an-fila')].map(f => f.textContent);
// lo que se ve en el DOM de una grilla (un ícono chico lleva sus blancos dobles; el ancho, sin su SIGUE)
const enDom = g => Array.from({ length: g.filas }, (_, y) => M.filaHtml(g, y).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')).join('\n');
{
    // en un elemento: su clase, sus filas, se mueve, y parar no deja nada pedido
    const el = nuevo({ 'data-cols': '40', 'data-filas': '1' });
    const a = V.animacion(el, 'esperando', { semilla: 7 });
    assert.ok(el.classList.contains('animacion'));
    assert.equal(el.getAttribute('aria-hidden'), 'true', 'es decorativa: el lector de pantalla no la lee');
    assert.equal(el.dataset.animacion, 'esperando');
    assert.equal(el.dataset.semilla, '7');
    assert.equal(filasDe(el).length, 1);
    assert.equal(filasDe(el)[0], M.cuadro('esperando', 0, 40, 1, { semilla: 7 }).texto(), 'el primer cuadro, al tiro');
    assert.equal(a.estado().escala, 'fila');
    assert.ok(a.corriendo(), 'pide cuadros');
    const vistos = new Set();
    for (let i = 0; i < 40; i++) { cuadros(1, 50); vistos.add(filasDe(el)[0]); }
    assert.ok(vistos.size > 5, `se mueve (${vistos.size} cuadros distintos en 2 s)`);
    // la grilla es la del instante de su reloj, al ritmo de su animación
    const est = a.estado();
    assert.equal(filasDe(el)[0], M.cuadro('esperando', est.t, 40, 1, { semilla: 7 }).texto(), 'lo dibujado es el cuadro de su instante');
    // otros parámetros, sin cortar el reloj
    const r = a.estado().reloj;
    a.poner({ tinta: 'peligro' });
    assert.ok(a.estado().reloj >= r, 'sigue con su reloj');
    assert.equal(a.estado().valores.tinta, 'peligro');
    a.parar();
    cuadros(3);
    assert.equal(pedidos.size, 0, 'parada: ningún cuadro pedido');
    el.remove();
}
{
    // un panel: tantas filas como dice, cada una de su ancho
    const el = nuevo({ 'data-cols': '30', 'data-filas': '8' });
    const a = V.animacion(el, 'trama', { capas: 'una', letras: 'bloques' });
    assert.equal(filasDe(el).length, 8);
    assert.equal(a.estado().escala, 'panel');
    for (const f of filasDe(el)) assert.equal([...f].length, 30);
    // la caja cambia: otra grilla
    el.dataset.cols = '20';
    el.dataset.filas = '4';
    a.poner({});
    assert.equal(filasDe(el).length, 4);
    for (const f of filasDe(el)) assert.equal([...f].length, 20);
    a.parar();
    el.remove();
}
{
    // un panel, en un canvas: con una letra que mide 8 × 16 y un contexto de mentira que anota lo que dibuja
    const anota = [];
    const ctx = {
        font: '', textBaseline: '', fillStyle: '', globalAlpha: 1,
        setTransform() {}, save() {}, restore() {}, beginPath() {}, clip() {},
        rect(x, y, w, h) { anota.push({ fila: y / 16 }); },
        clearRect() {},
        measureText: () => ({ fontBoundingBoxAscent: 11, fontBoundingBoxDescent: 3 }),
        fillText(texto, x, y) { anota.push({ texto, x, y, color: this.fillStyle, luz: this.globalAlpha }); },
    };
    const antesCtx = w.HTMLCanvasElement.prototype.getContext, antesRect = w.HTMLElement.prototype.getBoundingClientRect;
    w.HTMLCanvasElement.prototype.getContext = () => ctx;
    w.HTMLElement.prototype.getBoundingClientRect = function () { return this.textContent === '0'.repeat(20) ? { width: 160, height: 16 } : { width: 0, height: 0 }; };
    const el = nuevo({ 'data-cols': '30', 'data-filas': '6', 'data-escala': 'panel', style: 'line-height: 16px; --acento: #123456; --texto-tenue: #777777; --animacion-luz-4: 20%' });
    const a = V.animacion(el, 'esperando', {}, { t: .4 });
    const canvas = el.querySelector('canvas');
    assert.ok(canvas, 'un panel va en un canvas');
    assert.equal(filasDe(el).length, 0, 'sin filas en el DOM');
    assert.deepEqual([canvas.style.width, canvas.style.height], ['240px', '96px'], 'del tamaño de su grilla');
    const g = M.cuadro('esperando', .4, 30, 6);
    // cada tramo en su fila y su columna, con su texto: rearmados, son las filas de la grilla
    const filas = Array.from({ length: 6 }, () => Array(30).fill(' '));
    for (const x of anota.filter(x => x.texto)) {
        const fila = Math.round((x.y - (16 - 14) / 2 - 11) / 16), col = x.x / 8;
        assert.ok(Number.isInteger(col), `en su columna (${x.x})`);
        [...x.texto].forEach((c, i) => { if (c !== ' ') filas[fila][col + i] = c; });
    }
    assert.equal(filas.map(f => f.join('')).join('\n'), g.texto(), 'lo dibujado es la grilla');
    const tenue = anota.find(x => x.texto && x.color === '#777777');
    assert.ok(tenue && Math.abs(tenue.luz - .2) < 1e-9, 'la tinta y la luz, de los tokens de su caja');
    // el cuadro siguiente: solo las filas que cambiaron
    anota.length = 0;
    a.poner({});
    el.dataset.t = '.5';
    a.poner({});
    const otra = M.cuadro('esperando', .5, 30, 6);
    const cambiaron = Array.from({ length: 6 }, (_, y) => otra.texto().split('\n')[y] !== g.texto().split('\n')[y] || [...otra.niveles.slice(y * 30, y * 30 + 30)].join() !== [...g.niveles.slice(y * 30, y * 30 + 30)].join() || [...otra.tintas.slice(y * 30, y * 30 + 30)].join() !== [...g.tintas.slice(y * 30, y * 30 + 30)].join()).filter(Boolean).length;
    assert.equal(anota.filter(x => x.fila !== undefined).length, cambiaron, `solo las filas que cambiaron (${cambiaron} de 6)`);
    // data-lienzo="dom": en el DOM
    const dom = nuevo({ 'data-cols': '30', 'data-filas': '6', 'data-escala': 'panel', 'data-lienzo': 'dom' });
    V.animacion(dom, 'trama', { capas: 'una' }, { t: 1 }).parar();
    assert.equal(filasDe(dom).length, 6);
    a.parar();
    el.remove();
    dom.remove();
    w.HTMLCanvasElement.prototype.getContext = antesCtx;
    w.HTMLElement.prototype.getBoundingClientRect = antesRect;
}
{
    // dos capas en dos planos (encima): el de atrás se pinta solo cuando cambia su cuadro, a su ritmo
    const el = nuevo({ 'data-cols': '60', 'data-filas': '1' });
    const a = V.animacion(el, 'dormido', { capas: 'dos', mezcla: 'encima', letras: 'bloques', fondoletras: 'puntos' });
    const [atras, frente] = [...el.querySelectorAll('.an-capa')];
    assert.ok(atras?.classList.contains('an-atras') && frente && !frente.classList.contains('an-atras'), 'dos planos: atrás y adelante');
    let conAlgo = false, cambiosAtras = 0, cambiosFrente = 0, ya = [atras.innerHTML, frente.innerHTML];
    for (let i = 0; i < 120; i++) {
        cuadros(1, 50);
        if (atras.innerHTML !== ya[0]) cambiosAtras++;
        if (frente.innerHTML !== ya[1]) cambiosFrente++;
        conAlgo ||= !!frente.textContent.trim();
        ya = [atras.innerHTML, frente.innerHTML];
    }
    assert.ok(atras.querySelector('.an-fila').textContent.trim() && conAlgo, 'cada uno con lo suyo');
    assert.ok(cambiosAtras > 0 && cambiosAtras * 1.6 <= cambiosFrente, `la de atrás, más lenta (${cambiosAtras} cambios contra ${cambiosFrente} en 6 s)`);
    // máscara: un solo plano, con las dos juntas
    a.poner({ mezcla: 'mascara' });
    assert.equal(el.querySelectorAll('.an-capa').length, 0, 'con máscara, un plano');
    assert.equal(filasDe(el).length, 1);
    // corrida: la de adelante, corrida
    a.poner({ mezcla: 'corrida' });
    assert.ok(el.querySelectorAll('.an-capa')[1].style.left, 'corrida: la de adelante, con su lugar');
    // una capa
    a.poner({ capas: 'una' });
    assert.equal(el.querySelectorAll('.an-capa').length, 0);
    a.parar();
    el.remove();
}
{
    // íconos en un canvas: cada uno solo, con la letra de íconos, centrado en su celda (o en sus dos), el chico a la mitad
    const anota = [];
    const ctx = {
        font: '', textBaseline: '', fillStyle: '', globalAlpha: 1,
        setTransform() {}, save() {}, restore() {}, beginPath() {}, clip() {}, rect() {}, clearRect() {},
        measureText: c => ({ fontBoundingBoxAscent: 11, fontBoundingBoxDescent: 3, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 6, actualBoundingBoxAscent: 6, actualBoundingBoxDescent: 0 }),
        fillText(texto, x, y) { anota.push({ texto, x, y, font: this.font }); },
    };
    const antesCtx = w.HTMLCanvasElement.prototype.getContext, antesRect = w.HTMLElement.prototype.getBoundingClientRect;
    w.HTMLCanvasElement.prototype.getContext = () => ctx;
    w.HTMLElement.prototype.getBoundingClientRect = function () { return this.textContent === '0'.repeat(20) ? { width: 160, height: 16 } : { width: 0, height: 0 }; };
    M.registrarAnimacion('prueba-iconos', { que: 'q', para: 'p', fps: 5, dibujar(g) { g.poner(0, 0, 'ab', 'texto'); g.poner(1, 0, '\u{ea71}', 'acento'); g.ponerAncho(3, 0, '\u{f0a9e}', 'acento'); g.poner(5, 0, 'c', 'texto'); } });
    const el = nuevo({ 'data-cols': '8', 'data-filas': '2', 'data-escala': 'panel', style: 'line-height: 16px; font-size: 16px' });
    const an = V.animacion(el, 'prueba-iconos', {}, { t: 0 });
    const chico = anota.find(x => x.texto === '\u{ea71}'), ancho = anota.find(x => x.texto === '\u{f0a9e}');
    assert.ok(chico && /^8px iconos$/.test(chico.font), `el chico, a la mitad, en la letra de íconos (${chico?.font})`);
    assert.ok(ancho && /^16px iconos$/.test(ancho.font), 'el ancho, entero');
    assert.equal(chico.x, 8 + 4 - 3, 'el chico, centrado en su celda');
    assert.equal(ancho.x, 3 * 8 + 8 - 3, 'el ancho, centrado en sus dos celdas');
    assert.ok(anota.some(x => x.texto === 'c' && !/iconos/.test(x.font)), 'y lo que sigue, con la letra de la página');
    assert.ok(!anota.some(x => x.texto.includes(M.SIGUE)), 'el SIGUE no se dibuja');
    an.parar();
    el.remove();
    w.HTMLCanvasElement.prototype.getContext = antesCtx;
    w.HTMLElement.prototype.getBoundingClientRect = antesRect;
}
{
    // con «reducir movimiento»: el cuadro quieto, y ningún cuadro pedido
    quieto = true;
    const n = siguiente;
    const el = nuevo({ 'data-cols': '50', 'data-filas': '10' });
    const a = V.animacion(el, 'dormido');
    assert.equal(siguiente, n, 'ningún requestAnimationFrame');
    assert.ok(!a.corriendo());
    assert.equal(filasDe(el).join('\n'), enDom(M.cuadroQuieto(M.animacion('dormido'), 50, 10)), 'el cuadro quieto, el bello');
    cuadros(10);
    assert.equal(filasDe(el).join('\n'), enDom(M.cuadroQuieto(M.animacion('dormido'), 50, 10)));
    a.parar();
    el.remove();
    quieto = false;
}
{
    // data-t: quieta en ese instante (para fotografiarla), sin pedir cuadros
    const n = siguiente;
    const el = nuevo({ 'data-cols': '50', 'data-filas': '10' });
    const a = V.animacion(el, 'tejiendo', {}, { t: 2.35 });
    assert.equal(siguiente, n, 'quieta: ningún cuadro pedido');
    assert.equal(filasDe(el).join('\n'), enDom(M.cuadro('tejiendo', 2.35, 50, 10)));
    a.parar();
    el.remove();
}
{
    // una de una vez: al terminar, deja de pedir cuadros y queda en el último; otraVez la repite
    const el = nuevo({ 'data-cols': '40', 'data-filas': '1' });
    const a = V.animacion(el, 'hecho');
    const ultimo = M.cuadro('hecho', 99, 40, 1).texto();
    cuadros(Math.ceil(M.animacion('hecho').dura * 1000 / 16) + 10);
    assert.ok(a.estado().quieta, 'terminó');
    assert.equal(pedidos.size, 0, 'terminada: ningún cuadro pedido');
    assert.equal(filasDe(el)[0], ultimo, 'y queda en su último cuadro');
    a.otraVez();
    assert.ok(pedidos.size > 0 && !a.estado().quieta, 'otra vez: se mueve de nuevo');
    assert.notEqual(filasDe(el)[0], ultimo);
    a.parar();
    el.remove();
}
{
    // lo declarativo: data-animacion con sus data-*, dentro de una caja; una clave que no hay, nada (hasta que llegue)
    const caja = nuevo();
    caja.innerHTML = '<div data-animacion="cargando" data-cols="30" data-filas="1" data-hebras="4" data-velocidad="2,5"></div>'
        + '<div data-animacion="no-existe" data-cols="10" data-filas="1"></div><p>texto</p>';
    const vivas = V.animarTodas(caja);
    const est = vivas.estado();
    assert.equal(est.length, 1, 'solo la que existe');
    assert.deepEqual([est[0].valores.hebras, est[0].valores.velocidad], [4, 2.5], 'los parámetros de sus data-*');
    const otra = caja.querySelector('[data-animacion="no-existe"]');
    assert.equal(otra.textContent, '');
    M.registrarAnimacion('no-existe', { que: 'q', para: 'p', fps: 5, dibujar: g => g.poner(0, 0, '*') });
    assert.equal(vivas.estado().length, 2, 'la que llega después se toma al tiro');
    assert.equal(otra.textContent.trim(), '*');
    // repintar lo de adentro: releer toma lo nuevo
    caja.insertAdjacentHTML('beforeend', '<span data-animacion="dormido" data-escala="fila" data-cols="12"></span>');
    vivas.releer();
    assert.equal(vivas.estado().length, 3);
    assert.equal(vivas.estado()[2].filas, 1, 'data-escala="fila": una fila');
    vivas.parar();
    cuadros(2);
    assert.equal(pedidos.size, 0);
    caja.remove();
}
{
    // solo lo que se ve: con un IntersectionObserver de mentira
    let avisar;
    globalThis.IntersectionObserver = class {
        constructor(f) { avisar = (els, si) => f(els.map(target => ({ target, isIntersecting: si }))); }
        observe() {} unobserve() {} disconnect() {}
    };
    const el = nuevo({ 'data-cols': '30', 'data-filas': '1' });
    const a = V.animacion(el, 'dormido');
    assert.ok(!a.corriendo(), 'hasta saber si se ve, ningún cuadro');
    avisar([el], true);
    assert.ok(a.corriendo(), 'a la vista: anima');
    cuadros(5);
    const r = a.estado().reloj;
    avisar([el], false);
    cuadros(5);
    assert.equal(a.estado().reloj, r, 'fuera de la vista, no avanza');
    assert.equal(pedidos.size, 0, 'ni pide cuadros');
    a.parar();
    el.remove();
    delete globalThis.IntersectionObserver;
}
{
    // la pestaña escondida: nada; al volver, sigue
    const el = nuevo({ 'data-cols': '30', 'data-filas': '1' });
    const a = V.animacion(el, 'dormido');
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new w.Event('visibilitychange'));
    assert.equal(pedidos.size, 0, 'escondida: ningún cuadro');
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new w.Event('visibilitychange'));
    assert.ok(pedidos.size === 1, 'al volver, uno');
    a.parar();
    el.remove();
}
{
    // un solo requestAnimationFrame para todo: varias animaciones y el arte de los mundos, a la vez
    const caja = nuevo();
    caja.innerHTML = Array.from({ length: 10 }, (_, i) => `<div data-animacion="${COLECCION[i % 8]}" data-cols="40" data-filas="${i % 2 ? 1 : 6}"></div>`).join('')
        + '<div class="mt-tarjeta"><pre data-arte="telar"></pre></div>';
    const vivas = V.animarTodas(caja);
    const arte = AV.animar(caja);
    const otra = V.animacion(nuevo({ 'data-cols': '20', 'data-filas': '1' }), 'cargando');
    cuadros(30);
    assert.equal(pedidos.size, 1, 'un solo cuadro pedido para todas');
    assert.ok(arte.estado()[0].reloj > .3, 'el arte también avanza, con el mismo latido');
    vivas.parar();
    otra.parar();
    assert.equal(pedidos.size, 1, 'mientras quede alguien, sigue');
    arte.parar();
    assert.equal(pedidos.size, 0, 'y cuando no queda nadie, ninguno');
    assert.equal(L.cuantos(), 0, 'nadie suscrito al latido');
    caja.remove();
}

{
    // el puntero en la página: solo escucha si alguna lo pide, la sigue mientras está encima y vuelve sola a su forma
    const oidos = new Map(), antes = [w.addEventListener, w.removeEventListener];
    w.addEventListener = (n, f) => { oidos.set(n, f); };
    w.removeEventListener = n => { oidos.delete(n); };
    const rect = w.HTMLElement.prototype.getBoundingClientRect;
    w.HTMLElement.prototype.getBoundingClientRect = function () {
        return this.textContent === '0'.repeat(20) ? { width: 160, height: 16 } : { left: 100, top: 50, width: 480, height: 320 };
    };
    const atr = { 'data-cols': '60', 'data-filas': '20', 'data-escala': 'panel', 'data-lienzo': 'dom', style: 'line-height: 16px' };
    const sorda = V.animacion(nuevo(atr), 'seda');
    assert.equal(oidos.size, 0, 'sin data-puntero, nadie escucha');
    const el = nuevo({ ...atr, 'data-puntero': '' });
    const a = V.animacion(el, 'seda');
    assert.ok(oidos.has('pointermove'), 'con data-puntero, sí');
    cuadros(20, 30);
    assert.equal(a.estado().puntero, undefined);
    oidos.get('pointermove')({ clientX: 100 + 240, clientY: 50 + 160 });
    cuadros(40, 30);
    const q = a.estado().puntero;
    assert.ok(Math.abs(q.x - 30) < .1 && Math.abs(q.y - 10) < .1 && q.hasta === undefined, `en su celda (${q.x}, ${q.y})`);
    assert.equal(sorda.estado().puntero, undefined, 'la que no lo pide no se entera');
    distinto(M.cuadro('seda', a.estado().t, 60, 20, {}, { puntero: { ...q, desde: -1 } }), M.cuadro('seda', a.estado().t, 60, 20), 'doblada');
    assert.equal(filasDe(el).join('\n'), enDom(M.cuadro('seda', a.estado().t, 60, 20, {}, { puntero: { ...q, desde: -9 } })), 'lo dibujado es el cuadro de ese puntero');
    // afuera: empieza a irse, y al rato no queda nada
    oidos.get('pointermove')({ clientX: 5, clientY: 5 });
    cuadros(3, 30);
    assert.ok(a.estado().puntero.hasta > 0, 'se está yendo');
    // si vuelve antes, sigue desde la fuerza que le quedaba
    cuadros(8, 30);
    const quedaba = M.punteroEn(a.estado().puntero, a.estado().reloj).fuerza;
    oidos.get('pointermove')({ clientX: 100 + 200, clientY: 50 + 160 });
    cuadros(1, 30);
    const vuelve = M.punteroEn(a.estado().puntero, a.estado().reloj);
    assert.ok(Math.abs(vuelve.fuerza - quedaba) < .15, `sin salto (${quedaba.toFixed(2)} → ${vuelve.fuerza.toFixed(2)})`);
    oidos.get('pointerout')({ relatedTarget: null });
    cuadros(60, 30);
    assert.equal(a.estado().puntero, undefined, 'fuera de la ventana, se va');
    assert.equal(filasDe(el).join('\n'), enDom(M.cuadro('seda', a.estado().t, 60, 20)), 'y el dibujo vuelve a su forma');
    a.parar();
    assert.equal(oidos.size, 0, 'parada: nadie escucha');
    // con «reducir movimiento» o quieta en un instante, tampoco
    V.animacion(nuevo({ ...atr, 'data-puntero': '' }), 'seda', {}, { reducido: true });
    V.animacion(nuevo({ ...atr, 'data-puntero': '' }), 'seda', {}, { t: 3 });
    assert.equal(oidos.size, 0, 'quieta: no responde');
    sorda.parar();
    [w.addEventListener, w.removeEventListener] = antes;
    w.HTMLElement.prototype.getBoundingClientRect = rect;
}
{
    // el catálogo: un campo se muestra con cada uno de sus aspectos, responde al puntero, y lo que tiene giro se toma
    const html = K.seccionColeccion(null, (_, dentro) => dentro);
    const ficha = k => html.slice(html.indexOf(`id="an-${k}"`)).split('id="an-')[1];
    for (const a of M.animaciones().filter(x => x.campo)) {
        const f = ficha(a.clave), vistos = [...f.matchAll(/data-letras="(\w+)"/g)].map(m => m[1]);
        for (const l of a.parametros.letras.opciones) assert.ok(vistos.includes(l), `${a.clave}: se ve con ${l}`);
        assert.match(f, /data-puntero/, `${a.clave}: responde al puntero`);
    }
    assert.match(ficha('madeja'), /an-gira/);
    assert.doesNotMatch(ficha('seda'), /an-gira/);
    assert.doesNotMatch(ficha('tejiendo'), /data-puntero/);
    // arrastrar: medio grado por píxel, la vuelta entera hacia el lado y topes al inclinar
    assert.deepEqual(K.girada(0, 20, 100, 0), { giro: 50, inclinacion: 20 });
    assert.deepEqual(K.girada(170, 0, 40, -20), { giro: -170, inclinacion: 10 });
    assert.deepEqual(K.girada(-170, 0, -40, 400), { giro: 170, inclinacion: -90 });
}
{
    // los puntos finos en un canvas: un píxel por punto en una imagen chica, y un dibujo por fila que cambió
    const anota = [];
    const ctxDe = () => ({
        font: '', textBaseline: '', fillStyle: '', globalAlpha: 1, imageSmoothingEnabled: true,
        setTransform() {}, save() {}, restore() {}, beginPath() {}, clip() {}, rect() {}, clearRect() {}, fillRect() {},
        measureText: () => ({ fontBoundingBoxAscent: 11, fontBoundingBoxDescent: 3 }),
        createImageData: (a, b) => ({ width: a, height: b, data: new Uint8ClampedArray(a * b * 4) }),
        getImageData: () => ({ data: new Uint8ClampedArray([1, 2, 3, 255]) }),
        putImageData(i) { anota.push({ imagen: i }); },
        drawImage(c, sx, sy, sw, sh, dx, dy, dw, dh) { anota.push({ dibujo: [sy, sw, sh, dy, dw, dh], suave: this.imageSmoothingEnabled }); },
        fillText(texto) { anota.push({ texto }); },
    });
    const antesCtx = w.HTMLCanvasElement.prototype.getContext, antesRect = w.HTMLElement.prototype.getBoundingClientRect;
    w.HTMLCanvasElement.prototype.getContext = function () { return (this.ctxDePrueba ??= ctxDe()); };
    w.HTMLElement.prototype.getBoundingClientRect = function () { return this.textContent === '0'.repeat(20) ? { width: 160, height: 16 } : { width: 0, height: 0 }; };
    const el = nuevo({ 'data-cols': '30', 'data-filas': '6', 'data-escala': 'panel', style: 'line-height: 16px' });
    const a = V.animacion(el, 'seda', {}, { t: 9 });
    const g = M.cuadro('seda', 9, 30, 6), { imagen } = anota.find(x => x.imagen);
    assert.deepEqual([imagen.width, imagen.height], [60, 24], '2 × 4 puntos por celda');
    let mal = 0;
    for (let y = 0; y < 24; y++) for (let x = 0; x < 60; x++) {
        const b = Math.max(0, C.puntosFinos(g.leer(x >> 1, y >> 2))), va = b >> ((x & 1) * 4 + (y & 3)) & 1;
        if (!!imagen.data[(y * 60 + x) * 4 + 3] !== !!va) mal++;
    }
    assert.equal(mal, 0, 'cada punto, en su píxel');
    const filas = anota.filter(x => x.dibujo);
    assert.ok(filas.length <= 6 && filas.every(x => x.suave === false), 'un dibujo por fila, sin suavizar');
    assert.deepEqual(filas[1].dibujo, [4, 60, 4, 16, 240, 16], 'la fila 1, en su lugar');
    assert.ok(!anota.some(x => x.texto && [...x.texto].some(c => C.puntosFinos(c) >= 0)), 'ninguna se escribe con la letra');
    // el mismo cuadro otra vez: nada que dibujar
    anota.length = 0;
    a.poner({});
    assert.equal(anota.filter(x => x.dibujo).length, 0, 'lo que no cambió no se vuelve a pintar');
    a.parar();
    el.remove();
    w.HTMLCanvasElement.prototype.getContext = antesCtx;
    w.HTMLElement.prototype.getBoundingClientRect = antesRect;
}

// ── 4. el CSS ──
{
    const c = css('animaciones');
    assert.doesNotMatch(c, /#[0-9a-f]{3,8}\b|rgb\(/i, 'sin colores fijos: los tokens del tema');
    assert.doesNotMatch(c, /border-radius|background|@keyframes|transform|transition|text-shadow/, 'sin esquinas, sin fondos, nada que se mueva por CSS');
    for (const [i, t] of M.TINTAS.entries()) if (t !== 'heredada') assert.match(c, new RegExp(`\\.c${i} \\{ --an-c: var\\(${M.TOKEN[t]}\\); \\}`), `la tinta ${t}, de su token`);
    for (const k of [1, 2, 3]) assert.match(c, new RegExp(`\\.k${k} \\{ --an-k: var\\(--animacion-luz-${k + 1}\\); \\}`), `la luz ${k}`);
    const tokens = css('tokens');
    for (const t of new Set(c.match(/--animacion-[a-z0-9-]+/g))) assert.ok(tokens.includes(`${t}:`), `${t}, en tokens.css`);
    assert.match(readFileSync(path.join(aqui, '..', 'scripts', 'navegador.mjs'), 'utf8'), /'mundos', 'animaciones',/, 'en el marco de la página');
}

console.log('prueba:animaciones ok');
