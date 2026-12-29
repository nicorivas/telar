// Prueba de lo que junta el teléfono en una fila (web/juntar.ts, web/desborde.ts; docs/propuestas/movil-barras.md, etapa 3):
//
// 1. `desbordar`, en un DOM (happy-dom) con las medidas de mentira (cada pieza, su ancho; la fila, el suyo y su relleno):
//    lo que cabe se ve; lo que no, desde la última, va al «⋯», que solo se ve si hace falta; el relleno del final cuenta
//    (no se puede pisar); un corte que quedaría al final se va con lo de después; y al volver a caber, todo vuelve.
// 2. El CSS: la banda juntada encima de la barra, sin fondo y sin tapar lo de abajo; la barra sin su título y entre los dos
//    lados de la banda; lo que va al «⋯», escondido; el buscador con herramientas, su lupa en una sola fila; y nada de esto
//    fuera del teléfono (todo bajo .angosto).
// 3. El enfoque (web/juntar.ts), en un DOM: una ficha con «‹» en el teléfono deja una sola fila arriba (`enfoque`); el
//    detalle de un proyecto en una columna, también (`enfoque-detalle`); un hilo, la lista o el escritorio, no. Lo que se
//    va al «⋯» primero: lo que no es `primero` (las flechas y los actos de una lectura se quedan). Y al bajar leyendo, la
//    fila se esconde (`barra-escondida`), sin un temblor del dedo, y vuelve al subir o cerca de arriba. Rehacer sin que nada
//    haya cambiado no escribe nada en la página (si no, su observador lo volvía a pedir en cada cuadro).
// 4. Su CSS: sin la cabecera ni su fila, la barra sin título y hasta el borde, los actos solo en el teléfono, en su
//    tinta y el puesto marcado; el pie sin la fila de los actos; la conversación, una hoja que no se ve cerrada; todo bajo
//    .angosto.
// Corre en Node: npm run prueba:juntar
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
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'juntar-')), 'desborde.cjs');
await build({ entryPoints: [path.join(aqui, '..', 'src', 'web', 'desborde.ts')], bundle: true,
    platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning' });

const w = new Window();
globalThis.getComputedStyle = el => w.getComputedStyle(el);
const { desbordar } = require(salida);

// 1. una fila de 300px con 12px de relleno a cada lado; las piezas van una tras otra desde el borde de adentro, cada una de
//    su ancho; las escondidas no ocupan; el «⋯» va al final y mide 50
{
    const d = w.document;
    const fila = d.createElement('nav');
    fila.style.paddingRight = '12px';
    d.body.append(fila);
    const pieza = (ancho, clase = '') => { const e = d.createElement('a'); e.dataset.ancho = String(ancho); if (clase) e.className = clase; fila.append(e); return e; };
    let ANCHO = 300;
    const piezas = [pieza(50), pieza(50), pieza(10, 'corte'), pieza(50), pieza(60)];
    const mas = pieza(50, 'mas');
    const visibles = () => [...fila.children].filter(e => !e.hidden && !e.classList.contains('fuera'));
    fila.getBoundingClientRect = () => ({ left: 0, right: ANCHO, width: ANCHO });
    for (const e of fila.children) {
        e.getBoundingClientRect = () => {
            let x = 12;
            for (const v of visibles()) { if (v === e) break; x += Number(v.dataset.ancho); }
            return { left: x, right: x + Number(e.dataset.ancho), width: Number(e.dataset.ancho) };
        };
    }
    const fuera = () => piezas.map(p => p.classList.contains('fuera') ? 1 : 0).join('');

    // 12 + 220 = 232 ≤ 288: todo cabe, sin «⋯»
    desbordar(fila, piezas, mas);
    assert.equal(fuera(), '00000', 'todo cabe');
    assert.equal(mas.hidden, true, 'sin «⋯» si no hace falta');

    // 200px: borde de adentro en 188. Con el «⋯» (50): 12+50+50+10+50 = 172, +50 = 222 > 188 → se va la última; 12+50+50+10
    // = 122 +50 = 172 ≤ 188 → caben dos y el corte, pero el corte quedaría al final: se va también
    ANCHO = 200;
    desbordar(fila, piezas, mas);
    assert.equal(mas.hidden, false, 'el «⋯», a la vista');
    assert.equal(fuera(), '00111', 'desde la última, y el corte que quedaba al final');

    // el relleno del final cuenta: con 244 (adentro, 232) todo cabe justo, sin «⋯»; con 243, la última va al «⋯» y caben
    // las demás con él (12+50+50+10+50 = 172, +50 = 222 ≤ 231); con 233 (adentro, 221), ni eso
    ANCHO = 244;
    desbordar(fila, piezas, mas);
    assert.equal(fuera(), '00000', 'cabe justo, sin «⋯»');
    assert.equal(mas.hidden, true);
    ANCHO = 243;
    desbordar(fila, piezas, mas);
    assert.equal(fuera(), '00001', 'la última, al «⋯»');
    ANCHO = 233;
    desbordar(fila, piezas, mas);
    assert.equal(fuera(), '00111', 'el relleno del final no se pisa');

    // vuelve a caber: todo vuelve y el «⋯» se va
    ANCHO = 400;
    desbordar(fila, piezas, mas);
    assert.equal(fuera(), '00000');
    assert.equal(mas.hidden, true);
}

// 2. el CSS
{
    const css = n => readFileSync(path.join(aqui, '..', 'media', 'css', n), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const modos = css('modos.css'), pantalla = css('pantalla.css'), buscador = css('buscador.css'), casillas = css('casillas.css');
    const banda = modos.match(/\.angosto\.banda-junta \.cab-banda \{([\s\S]*?)\n\}/);
    assert.ok(banda, 'modos.css: la banda juntada');
    assert.match(banda[1], /position: absolute;/, 'encima de la barra');
    assert.match(banda[1], /top: 100%;/, 'justo bajo la fila de la cabecera');
    assert.match(banda[1], /background: transparent;/, 'sin fondo: se ve la barra');
    assert.match(banda[1], /pointer-events: none;/, 'no tapa los botones de la barra');
    assert.match(banda[1], /pointer-events: auto;/, 'lo suyo sí se aprieta');
    assert.match(modos, /\.angosto\.banda-junta header\.cabecera \{ position: relative; z-index: 6; \}/, 'la cabecera, encima de la barra quieta del dashboard');
    const barra = pantalla.match(/\.angosto\.banda-junta #barra-dia > \.pantalla-barra \{([\s\S]*?)\n\}/);
    assert.ok(barra, 'pantalla.css: la barra juntada');
    assert.match(barra[1], /padding-inline: calc\(var\(--banda-izq, 0px\) \+ var\(--hueco-cuarto\)\) calc\(var\(--banda-der, 0px\) \+ var\(--hueco-cuarto\)\);/,
        'entre los dos lados de la banda, a media celda de cada uno (otra familia)');
    assert.match(barra[1], /& > \.pantalla-nombre \{ display: none; \}/, 'sin su título: lo dice la cabecera');
    assert.match(pantalla, /\.pantalla-barra \.pantalla-boton\.fuera \{ display: none; \}/, 'lo que no cabe, al «⋯»');
    assert.match(pantalla, /\.angosto :is\(\.pantalla-boton\.cuadrada, \.pantalla-boton\.palabra:has\(> \.i\)\) \{ flex: none; inline-size: var\(--celda-junta\); min-inline-size: 0; padding-inline: 0; \}/,
        'cada botón, una celda junta: a un cuarto del de al lado, con el blanco repartido');
    assert.match(pantalla, /\.angosto \.pantalla-barra \{ align-items: stretch; gap: 0; padding-block: 0; \}/, 'del alto de la barra, sin hueco entre grupos');
    assert.match(pantalla, /\.angosto:not\(\.banda-junta\) \.pantalla-barra \{ padding-inline-end: 0; \}/, 'el último, hasta el borde (lo que mide desborde)');
    assert.match(casillas, /\.angosto \.pie-acciones > \.casillas \{ flex-wrap: nowrap; overflow: hidden; \}/, 'el pie: una fila, sin bajar');
    assert.match(casillas, /\.casillas > \.fuera \{ display: none; \}/);
    assert.match(buscador, /\.angosto \.buscador-barra:has\(> \.buscador-herramientas\) \{/, 'el buscador con herramientas, en el teléfono');
    assert.match(buscador, /flex-wrap: nowrap;/, 'en una sola fila');
    // nada de juntar fuera del teléfono
    for (const [n, t] of [['modos.css', modos], ['pantalla.css', pantalla]]) {
        for (const m of t.matchAll(/^([^{}\n]*banda-junta[^{}\n]*)\{/gm)) assert.match(m[1], /\.angosto/, `${n}: ${m[1].trim()} solo en el teléfono`);
    }
}

// 3. el enfoque
{
    const salidaJ = path.join(path.dirname(salida), 'juntar.cjs');
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'web', 'juntar.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: salidaJ,
        logLevel: 'warning', loader: { '.css': 'text' } });
    for (const k of ['window', 'document', 'HTMLElement', 'Element', 'Node', 'requestAnimationFrame', 'localStorage', 'sessionStorage', 'CSS', 'MutationObserver'])
        globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
    const J = require(salidaJ);
    const d = w.document;
    const pagina = (barra, extra = '') => {
        d.body.className = 'angosto en-detalle';
        d.body.innerHTML = `<header class="cabecera"></header><div id="marcos"><nav id="acciones" hidden></nav><div id="vistas">`
            + `<section class="v-dia"><div id="barra-dia">${barra}</div><div id="dia">${extra}</div></section></div></div>`;
    };
    const FICHA = '<nav class="pantalla-barra"><a class="pantalla-boton cuadrada" data-accion="volver-ficha"></a><span class="pantalla-nombre">leer</span>'
        + '<span class="pantalla-lleno"></span><span class="pantalla-acciones"><a class="pantalla-boton cuadrada" data-accion="procesar"></a>'
        + '<a class="pantalla-boton cuadrada primero" data-accion="tarea-anterior"></a><a class="pantalla-boton cuadrada primero" data-accion="tarea-siguiente"></a>'
        + '<a class="pantalla-boton cuadrada solo-angosto primero" data-accion="leer-rol" data-valor="relevante"></a>'
        + '<a class="pantalla-boton cuadrada" data-accion="refrescar"></a></span></nav>';
    const LISTA = '<nav class="pantalla-barra"><span class="pantalla-nombre">leer</span><span class="pantalla-lleno"></span></nav>';
    const clases = () => ['enfoque', 'enfoque-detalle', 'barra-escondida'].filter(c => d.body.classList.contains(c)).join(' ');

    pagina(FICHA);
    J.acomodar();
    assert.equal(clases(), 'enfoque', 'una ficha con «‹», en el teléfono: una sola fila arriba');
    assert.deepEqual(J.botonesDeBarra(d.querySelector('#barra-dia > nav')).map(b => b.dataset.valor || b.dataset.accion),
        ['tarea-anterior', 'tarea-siguiente', 'relevante', 'procesar', 'refrescar'], 'al «⋯», primero lo que no es `primero`');
    pagina(LISTA);
    J.acomodar();
    assert.equal(clases(), '', 'la lista (sin «‹»): la cabecera de siempre');
    pagina(LISTA, '<div class="proy-dos viendo-detalle"><div id="proy-det"><div class="det-cab"><nav class="pantalla-barra"></nav></div></div></div>');
    J.acomodar();
    assert.equal(clases(), 'enfoque enfoque-detalle', 'el detalle de un proyecto en una columna, también');
    pagina(FICHA);
    d.getElementById('acciones').hidden = false;
    J.acomodar();
    assert.equal(clases(), '', 'un hilo (su barra de acciones a la vista), no');
    pagina(FICHA);
    d.body.classList.remove('angosto');
    J.acomodar();
    assert.equal(clases(), '', 'fuera del teléfono, nada');

    // al bajar leyendo
    pagina(FICHA);
    J.acomodar();
    const v = { scrollTop: 0, scrollHeight: 3000, clientHeight: 660 };
    const ir = y => { v.scrollTop = y; J.seguirScroll(v); };
    ir(100);
    assert.equal(clases(), 'enfoque barra-escondida', 'bajando, la fila se va');
    ir(95);
    assert.equal(clases(), 'enfoque barra-escondida', 'un temblor no la trae');
    ir(80);
    assert.equal(clases(), 'enfoque', 'subiendo un poco, vuelve');
    ir(90); ir(130);
    assert.equal(clases(), 'enfoque barra-escondida');
    ir(30);
    assert.equal(clases(), 'enfoque', 'cerca de arriba, siempre a la vista');
    ir(200); v.scrollHeight = 700; ir(260);
    assert.equal(clases(), 'enfoque', 'si casi todo cabe, se queda');
    v.scrollHeight = 3000;
    d.body.classList.add('enfoque-detalle'); ir(400); ir(500);
    assert.ok(!d.body.classList.contains('barra-escondida'), 'en el detalle de un proyecto, la de arriba se queda');
    d.body.classList.remove('enfoque', 'enfoque-detalle'); ir(700);
    assert.equal(clases(), '', 'fuera del enfoque, nada');

    // lo que ya está como debe no se vuelve a escribir: una clase que se quita sin estar, o un hidden igual, avisan a quien
    // mira la página (su propio observador, y la barra de mensaje), que rehacía en cada cuadro, para siempre, y la barra se
    // repintaba con él: un clic en su destino no llegaba
    const anotado = [];
    const mo = new w.MutationObserver(r => anotado.push(...r));
    // (en el teléfono, lo de cada fila se rehace, y eso lo descarta el observador del módulo: aquí, lo del <body>)
    const quieto = (que, f, soloBody = false) => {
        f(); mo.takeRecords();
        f();
        const r = mo.takeRecords().filter(x => !soloBody || x.target === d.body);
        assert.deepEqual(r.map(x => `${x.attributeName} ${x.target.id || x.target.tagName}`), [], `${que}: la segunda vez, nada`);
    };
    mo.observe(d.body, { attributes: true, subtree: true, attributeFilter: ['class', 'hidden', 'style'] });
    pagina(LISTA); d.body.classList.remove('angosto');
    quieto('en el escritorio', () => J.acomodar());
    pagina(FICHA);
    quieto('en el teléfono, con una ficha', () => J.acomodar(), true);
    quieto('al bajar leyendo, sin moverse', () => ir(700), true);
    mo.disconnect();
}

// 4. su CSS
{
    const css = n => readFileSync(path.join(aqui, '..', 'media', 'css', n), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const marco = css('marco.css'), pantalla = css('pantalla.css'), dia = css('dia.css'), mensaje = css('mensaje.css');
    assert.match(marco, /body\.angosto\.enfoque > header \{ display: none; \}/, 'sin la cabecera ni la banda');
    assert.match(marco, /body\.angosto\.enfoque \{ grid-template-rows: 1fr;/, 'ni su fila: lo demás sube');
    assert.match(pantalla, /\.angosto\.enfoque #barra-dia > \.pantalla-barra > \.pantalla-nombre:not\(\.literal\) \{ display: none; \}/, 'la barra, sin su título');
    assert.match(pantalla, /\.angosto\.enfoque\.barra-escondida #barra-dia \{ transform: translateY\(-100%\); \}/, 'al bajar, sube sin mover nada');
    assert.match(pantalla, /\.pantalla-boton\.solo-angosto:not\(:is\(\.angosto \*\)\) \{ display: none; \}/, 'los actos, solo en el teléfono');
    assert.match(pantalla, /\.pantalla-accion\.leer-acto\.si \{ background: color-mix/, 'el puesto, con la marca de la casa');
    assert.match(dia, /\.pie-elegido\.con-actos:is\(\.angosto \*\) > \.pie-acciones \{ display: none; \}/, 'el pie, sin la fila de los actos');
    assert.match(mensaje, /\.angosto #pie \.conv-panel\.cerrado \{ display: none; \}/, 'la conversación cerrada no se ve');
    assert.match(mensaje, /\.angosto #pie > \.conv \{[^}]*position: absolute;[^}]*bottom: 100%;/, 'una hoja sobre lo que se lee');
    assert.match(mensaje, /\.mensaje-conv:not\(:is\(\.angosto \*\)\) \{ display: none; \}/, 'su ícono, solo en el teléfono');
    assert.match(mensaje, /\.angosto :is\(\.mensaje-destino-nombre, \.mensaje-destino-mas\) \{ display: none; \}/, 'el destino, solo su ícono');
    // nada del enfoque fuera del teléfono
    for (const [n, t] of [['marco.css', marco], ['pantalla.css', pantalla]]) {
        for (const m of t.matchAll(/^([^{}\n]*(?:enfoque|barra-escondida)[^{}\n]*)\{/gm)) assert.match(m[1], /\.angosto/, `${n}: ${m[1].trim()} solo en el teléfono`);
    }
}

await w.happyDOM.close();
console.log('juntar: lo que no cabe, al «⋯»; la barra en la banda y el enfoque al leer, solo en el teléfono');
