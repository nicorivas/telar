// Prueba de los componentes de la página en el lienzo de un módulo (src/lienzo/componentes.ts, vistas/dashboard/pagina.ts):
//
// · lo que recibe el lienzo que dice `"componentes": true`: la hoja de los componentes antes de su HTML, los tokens que
//   usa con el valor del tema, y su código después de `window.lienzo`; nada que cierre su <script> o su <style> antes de
//   tiempo; se leen una vez; si no se pudieron leer, el lienzo no los recibe (dibuja lo suyo) y se vuelve a probar; un
//   lienzo que no los pide, no los recibe.
// · ya en el lienzo, con un DOM (happy-dom) y un `window.lienzo.pedir` de mentira: `window.lienzo.componentes` arma el
//   mismo HTML que la página; las pestañas que no caben van al «⋯» solas al dibujarse (con anchos de mentira), y su menú
//   es el de la casa, pedido a la página (`opciones`), con lo elegido abierto como un clic; un grupo de filtros plegado
//   abre sus opciones igual, y lo elegido le llega al lienzo como el clic en su opción; el ✕ del buscador lo borra; sin
//   `pedir`, el menú no se abre y nada se cae.
// · lo empaquetado (src/telar/web/lienzo-componentes.*): la letra de íconos como `telar-iconos`, sin capa, sin la página.
//
// Corre en Node: npm run prueba:lienzo-componentes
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
const web = path.join(aqui, '..', '..', 'src', 'telar', 'web');
const tmp = mkdtempSync(path.join(tmpdir(), 'lienzo-componentes-'));
const dormir = ms => new Promise(r => setTimeout(r, ms));

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLIFrameElement', 'Node', 'Event',
    'KeyboardEvent', 'MouseEvent', 'CustomEvent', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'innerWidth', 'innerHeight',
    'sessionStorage', 'localStorage'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
// el teclado de la pantalla (el teléfono): el puntero de dedo, a pedido de la prueba
let enTactil = false;
globalThis.matchMedia = m => ({ matches: m === '(pointer: coarse)' && enTactil, addEventListener() {}, removeEventListener() {}, addListener() {} });
const document = w.document;
const q = s => document.querySelector(s);

// ── 1. lo que va en el lienzo que los pide (vistas/dashboard/pagina.ts) ──
{
    // el disco de mentira: la página del lienzo
    globalThis.fetch = async url => {
        const u = new URL(String(url), 'http://localhost');
        if (u.pathname === '/api/archivos') return new Response(JSON.stringify({ texto: '<p id="suyo">hola</p>' }), { status: 200 });
        return new Response('', { status: 404 });
    };
    const outfile = path.join(tmp, 'pagina.cjs');
    await build({ entryPoints: [path.join(src, 'vistas', 'dashboard', 'pagina.ts')], bundle: true, platform: 'node', format: 'cjs',
        outfile, logLevel: 'warning', loader: { '.css': 'text' } });
    const { Paginas, kitLienzo, armarKit } = require(outfile);
    document.documentElement.style.setProperty('--acento', '#abcdef');
    document.documentElement.style.setProperty('--pestana-color', 'rgb(1, 2, 3)');

    let leidas = 0, falla = false;
    kitLienzo.leer = async () => {
        leidas++;
        if (falla) return undefined;
        return armarKit('window.lienzo.componentes={version:1};console.log("</script><b>")',
            '.pestana{color:var(--pestana-color);background:var(--acento)}/* </style><i> */');
    };
    const srcdoc = html => { const d = document.createElement('div'); d.innerHTML = html; return d.querySelector('iframe')?.getAttribute('srcdoc') ?? ''; };

    const p = new Paginas();
    const con = { archivo: '/m/plantilla.html', alto: 'lleno', componentes: true };
    await p.precargar([{ lienzo: con }]);
    const doc = srcdoc(p.lienzo(con, 'bloque:mod'));
    const en = t => doc.indexOf(t);
    assert.ok(en('.pestana{color:var(--pestana-color)') > 0, 'la hoja de los componentes');
    assert.ok(en(':root:root{') < en('.pestana{'), 'después de los tokens');
    assert.ok(en('.pestana{') < en('window.lienzo={params:'), 'antes del código de window.lienzo');
    assert.ok(en('window.lienzo={params:') < en('window.lienzo.componentes={version:1}'), 'el código de los componentes, después de window.lienzo');
    assert.ok(en('window.lienzo.componentes=') < en('<p id="suyo">'), 'y todo antes del HTML del lienzo');
    assert.match(doc, /--pestana-color:rgb\(1, 2, 3\)/, 'los tokens que usa su hoja, con el valor del tema');
    assert.match(doc, /--acento:#abcdef/);
    assert.ok(!/<\/script><b>/.test(doc) && /<\\\/script><b>/.test(doc), 'su código no cierra su <script> antes de tiempo');
    assert.ok(!/<\/style><i>/.test(doc), 'ni su hoja el <style>');
    // con el DOM del iframe: el HTML del lienzo sigue entero
    const d2 = new w.DOMParser().parseFromString(doc, 'text/html');
    assert.equal(d2.querySelector('#suyo')?.textContent, 'hola', 'el lienzo, intacto');
    assert.equal(d2.querySelectorAll('script').length, 2, 'dos scripts: window.lienzo y los componentes');

    // en el teléfono (body.angosto): el lienzo también es angosto (las reglas `.angosto` de los componentes valen adentro),
    // y los tokens salen del cuerpo, donde están las medidas del dedo (densidades.css); fuera del teléfono, ni lo uno ni lo
    // otro (docs/propuestas/movil-barras.md)
    assert.ok(!doc.includes("classList.add('angosto')"), 'en el escritorio, el lienzo no es angosto');
    document.body.classList.add('angosto');
    document.body.style.setProperty('--item-alto', 'calc(1.3 * 3)');
    document.body.style.setProperty('--pantalla-barra-alto', 'calc(50.7px + 1px)');
    const tel = srcdoc(p.lienzo(con, 'bloque:mod'));
    assert.ok(tel.includes("document.documentElement.classList.add('angosto');"), 'en el teléfono, el lienzo es angosto');
    assert.match(tel, /--item-alto:calc\(1\.3 \* 3\)/, 'la fila del lienzo, del alto del dedo');
    assert.match(tel, /--pantalla-barra-alto:calc\(50\.7px \+ 1px\)/, 'y su barra');
    document.body.classList.remove('angosto');
    document.body.style.removeProperty('--item-alto');
    document.body.style.removeProperty('--pantalla-barra-alto');

    // se leen una vez
    await p.precargar([{ lienzo: con }]);
    assert.equal(leidas, 1, 'una vez por página');

    // un lienzo que no los pide no los recibe
    const sin = srcdoc(p.lienzo({ archivo: '/m/plantilla.html' }, 'bloque:otro'));
    assert.ok(!sin.includes('.pestana{') && !sin.includes('componentes={') && !sin.includes('--pestana-color'), 'sin pedirlos, nada');

    // si no se pudieron leer: el lienzo no los recibe (dibuja lo suyo), y la próxima página vuelve a probar
    falla = true; leidas = 0;
    const p2 = new Paginas();
    await p2.precargar([{ lienzo: con }]);
    const sinKit = srcdoc(p2.lienzo(con, 'bloque:mod'));
    assert.ok(sinKit.includes('<p id="suyo">') && !sinKit.includes('componentes={'), 'sin los componentes, el lienzo de siempre');
    falla = false;
    await p2.precargar([{ lienzo: con }]);
    assert.equal(leidas, 2, 'se vuelve a probar');
    assert.ok(srcdoc(p2.lienzo(con, 'bloque:mod')).includes('componentes={'), 'y ahora sí');

    // los tokens: los que nombra la hoja, una vez cada uno
    assert.deepEqual(armarKit('', 'a{color:var(--x);b:var(--y, var(--x))}').tokens, ['--x', '--y']);
}

// ── 2. en el lienzo: window.lienzo.componentes ──
const pedidos = [];
let responder = () => null;
w.lienzo = { params: {}, pedir: async (orden, datos) => { pedidos.push([orden, datos]); return responder(orden, datos); } };
{
    const outfile = path.join(tmp, 'kit.cjs');
    await build({ stdin: { contents: `export * as PW from './web/pestanas-fila'; export * as P from './componentes/pestanas';
        export * as F from './componentes/filtros'; export * as O from './componentes/orden'; export * as K from './lienzo/componentes';
        export * as M from './componentes/mensaje';`, resolveDir: src, loader: 'ts' },
        bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
    const { PW, P, F, O, K, M } = require(outfile);
    const C = w.lienzo.componentes;
    assert.ok(C && C === K.componentes, 'queda en window.lienzo.componentes al cargarse');
    assert.equal(typeof w.lienzo.pedir, 'function', 'sin tocar lo demás de window.lienzo');
    assert.equal(C.version, 6);
    for (const f of ['pestanas', 'pestana', 'buscador', 'barraBuscar', 'filtros', 'marcarFiltros', 'contarFiltro', 'leerGrupo', 'orden', 'acomodar', 'marcar', 'elegir', 'prosa', 'mensaje', 'mensajeAjustar'])
        assert.equal(typeof C[f], 'function', `${f}`);
    for (const f of ['usar', 'fila', 'detalle', 'celda', 'linea', 'editar', 'guardar', 'deshacer', 'valorHtml'])
        assert.equal(typeof C.campos[f], 'function', `campos.${f}`);
    assert.equal(C.iconos.buscar, '\u{ea6d}', 'los íconos de la página');

    // el mismo HTML que la página
    const props = { nombre: 'vistas', accion: 'vista', activa: 'b', fin: '<a class="nueva">+</a>',
        pestanas: ['a', 'b', 'c', 'd', 'e'].map(v => ({ valor: v, nombre: `vista ${v}`, cuenta: v === 'e' ? 3 : undefined, nuevo: v === 'e' ? 'exito' : undefined })) };
    assert.equal(C.pestanas(props), P.pestanas(props));
    const grupos = [{ clave: 'area', nombre: 'área', plegado: true, activa: 'todas', siempre: 'todas',
        opciones: [{ clave: 'todas', nombre: 'todas', cuenta: 9 }, { clave: 'norte', nombre: 'norte', cuenta: 4 }, { clave: 'sur', nombre: 'sur', cuenta: 5 }] }];
    assert.equal(C.filtros({ grupos }), F.filtros({ grupos }));
    // el orden (versión 4), el mismo de la página: un ícono por opción, la que rige marcada, y su clic con grupo:clave
    const ord = { grupo: 'lista', accion: 'orden', activa: 'fecha', opciones: [{ clave: 'fecha', icono: C.iconos.fecha, ayuda: 'fecha' },
        { clave: 'nombre', icono: C.iconos.alfabetico, ayuda: 'nombre' }] };
    assert.equal(C.orden(ord), O.orden(ord));
    assert.match(C.orden(ord), /class="ord si i" data-accion="orden" data-id="lista:fecha"/);

    // las pestañas que no caben: al «⋯» solas, al aparecer (el lienzo solo pone el HTML)
    const clics = [];
    document.addEventListener('click', e => {
        const t = e.target.closest?.('[data-accion]');
        if (t) clics.push([t.dataset.accion, t.dataset.valor ?? t.dataset.id]);
    });
    let fila = 180;
    PW.medir.ancho = el => el.classList.contains('pestanas-lista') ? fila - 30 : el.classList.contains('pestanas-mas') ? 20
        : el.classList.contains('pestana') ? 50 : el.classList.contains('pestanas') ? fila : 0;
    document.body.innerHTML = `<header>${C.pestanas(props)}</header>`;
    await dormir(10);
    const fuera = () => [...document.querySelectorAll('.pestana.fuera')].map(x => x.dataset.valor);
    assert.deepEqual(fuera(), ['d', 'e'], 'las que no caben, al «⋯», sin que el lienzo lo pida');
    const mas = q('.pestanas-mas');
    assert.ok(!mas.hidden, 'el «⋯» a la vista');
    assert.ok(mas.querySelector('.pestana-nuevo.tono-exito'), 'lo nuevo de una escondida, en el «⋯»');
    // repintar la cabecera (lo que hace un lienzo con cada cambio): la fila nueva también
    document.querySelector('header').innerHTML = C.pestanas({ ...props, activa: 'e' });
    await dormir(10);
    assert.deepEqual(fuera(), ['c', 'd'], 'la abierta, a la vista, también en la fila repintada');

    // el menú del «⋯»: el de la casa, pedido a la página; lo elegido se abre como un clic
    responder = (orden, datos) => (orden === 'opciones' ? { indice: datos.opciones.findIndex(o => o.nombre === 'vista c') } : null);
    q('.pestanas-mas').click();
    await dormir(10);
    const [orden, datos] = pedidos.at(-1);
    assert.equal(orden, 'opciones');
    assert.deepEqual(datos.opciones.map(o => o.nombre), ['vista c', 'vista d'], 'las escondidas');
    assert.equal(datos.titulo, 'vistas', 'de qué son');
    assert.ok(typeof datos.x === 'number' && typeof datos.y === 'number', 'junto al «⋯», en las coordenadas del lienzo');
    assert.deepEqual(clics.at(-1), ['vista', 'c'], 'lo elegido le llega al lienzo como el clic en esa pestaña');
    // sin elegir: nada
    const antes = clics.length;
    responder = () => null;
    q('.pestanas-mas').click();
    await dormir(10);
    assert.equal(clics.length, antes, 'sin elegir, nada');

    // un filtro plegado: sus opciones en el menú, la que rige con ✓; lo elegido, como el clic en su opción
    document.body.innerHTML = C.barraBuscar({ placeholder: 'ideas', valor: 'algo', herramientas: C.filtros({ accion: 'filtro', grupos }) });
    responder = (orden, d) => (orden === 'opciones' ? { indice: d.opciones.findIndex(o => o.nombre === 'sur') } : null);
    q('.filtros-grupo.plegado').click();
    await dormir(10);
    const [, op] = pedidos.at(-1);
    assert.deepEqual(op.opciones.map(o => o.nombre), ['todas', 'norte', 'sur']);
    assert.equal(op.titulo, 'área');
    assert.deepEqual(op.opciones[0], { nombre: 'todas', ayuda: '9 · clic: soltarlo', marcada: true }, 'la que rige, con la ✓ de la de ahora (`marcada`)');
    assert.ok(!op.opciones[1].marcada && !op.opciones[1].icono, 'las demás, sin marca');
    assert.deepEqual(clics.filter(c => c[0] === 'filtro-abrir'), [], 'el grupo no le llega al lienzo: lo abre el componente');
    assert.deepEqual(clics.at(-1), ['filtro', 'area:sur'], 'lo elegido, como el clic en su opción');

    // el ✕ del buscador: lo borra y avisa con un input
    let escrito = null;
    document.addEventListener('input', e => { escrito = e.target.value; });
    q('[data-buscador-borrar]').click();
    assert.equal(q('input.buscar').value, '');
    assert.equal(escrito, '', 'el lienzo filtra de nuevo con lo que ya escucha');

    // la prosa: el markdown lo dibuja la página (`prosa`), en un .prosa.prosa-md que sabe de qué archivo es
    responder = (orden, d) => (orden === 'prosa' ? { html: `<h2>Para quién es</h2><p>${d.markdown}</p>`
        + '<p><a href="../sprint/">sprint</a> <a href="metodologia.md#x">m</a> <a href="/empresa/x.md">abs</a>'
        + ' <a href="https://example.org">web</a> <a href="#para-quien-es">arriba</a></p>' } : null);
    const html = await C.prosa('hola', { ruta: 'empresa/servicios/ia/cursos/README.md' });
    assert.match(html, /^<div class="prosa prosa-md" data-base="empresa\/servicios\/ia\/cursos\/README\.md"><h2>/);
    assert.deepEqual(pedidos.at(-1), ['prosa', { markdown: 'hola' }]);
    document.body.innerHTML = html;
    const abiertos = () => pedidos.filter(p => p[0] === 'abrir').map(p => p[1].direccion);
    for (const a of document.querySelectorAll('.prosa-md a')) a.click();
    await dormir(10);
    assert.deepEqual(abiertos(), ['archivo:empresa/servicios/ia/sprint/README.md', 'archivo:empresa/servicios/ia/cursos/metodologia.md',
        'archivo:/empresa/x.md'], 'lo relativo, desde su carpeta (una carpeta, su README); lo de afuera y lo de la página, no');
    assert.match(document.querySelector('a[href^="https"]').title, /afuera/, 'lo de afuera dice adónde va');
    assert.equal(K.destinoDe('a b.md', 'r/x.md'), 'r/a b.md');
    assert.equal(K.destinoDe('%C3%A9/', 'r/x.md'), 'r/é/README.md');
    // si la página no lo dibuja: el texto tal cual, escapado, en la misma prosa
    responder = () => { throw new Error('no'); };
    assert.equal(await C.prosa('<b>', {}), '<div class="prosa prosa-md"><pre style="white-space: pre-wrap">&lt;b&gt;</pre></div>');
    responder = () => null;

    // los campos editables (versión 3): el lienzo es su superficie; el editor lo abre la página (`editar`) y guardar se le
    // pide a telar (`campo`); un 409 vuelve con lo que dice ahora y su versión, como en la página
    {
        const obj = { direccion: 'idea:taller/I01', titulo: 'Versión corta', version: 'v1', editables: {
            estado: { tipo: 'lista', nombre: 'estado', valor: 'idea', valores: [{ valor: 'idea', clase: 'idea' }, { valor: 'evaluando', clase: 'preparacion' }] } } };
        const caja = document.createElement('div');
        document.body.appendChild(caja);
        const pintar = () => { caja.innerHTML = C.campos.detalle(obj.direccion, ['estado']) + `<div class="pie">${C.campos.linea('celda')}</div>`; };
        C.campos.usar({ objeto: d => (d === obj.direccion ? obj : undefined), poner: (d, c, v, ver) => { obj.editables[c].valor = v; if (ver) obj.version = ver; },
            repintar: pintar });
        pintar();
        responder = (orden, datos) => orden === 'editar' ? { valor: 'evaluando' }
            : orden === 'campo' ? { direccion: datos.direccion, campo: datos.campo, valor: datos.valor, antes: 'idea', version: 'v2', cambio: true,
                deshecho: false, subir: false, espera: 10, archivo: '' } : null;
        caja.querySelector('.campo[data-campo="estado"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        await dormir(20);
        const [ped, edita] = pedidos.at(-2);
        assert.equal(ped, 'editar', 'el editor lo abre la página');
        assert.deepEqual([edita.campo, edita.valor, edita.titulo, edita.editable.nombre], ['estado', 'idea', 'estado de Versión corta', 'estado']);
        assert.deepEqual(pedidos.at(-1), ['campo', { direccion: 'idea:taller/I01', campo: 'estado', valor: 'evaluando', version: 'v1' }], 'y guardar, telar');
        assert.match(caja.querySelector('.campo-linea').textContent, /guardado solo en esta máquina · se sube con la próxima sincronización · deshacer/);
        assert.equal(obj.version, 'v2');
        // otro lo cambió: el error trae su código y lo que dice ahora
        responder = (orden) => {
            if (orden === 'editar') return { valor: 'idea' };
            const e = new Error('cambió'); e.codigo = 409; e.cuerpo = { valor: 'lanzada', version: 'v9', quien: 'Bruno' }; throw e;
        };
        await C.campos.guardar(obj.direccion, 'estado', 'idea', 'fila');
        assert.match(caja.querySelector('.campo-linea').textContent, /ahora dice «lanzada» \(Bruno\)/);
        assert.equal(obj.version, 'v9');
        C.campos.usar(null);
        caja.remove();
        responder = () => null;
    }

    // la barra de mensaje (versión 5): la de la casa sin destino; crece, ⏎ le da lo escrito al lienzo, ⇧⏎ no, sin nada
    // escrito no, ocupada no, y lo que se escribe no sube de document
    {
        assert.equal(C.mensaje({ llave: 'chat', placeholder: 'escribir…' }), M.barraMensaje({ llave: 'chat', placeholder: 'escribir…' }));
        const pie = document.createElement('div');
        pie.innerHTML = C.mensaje({ llave: 'chat', placeholder: 'escribir…' });
        document.body.append(pie);
        const barra = pie.querySelector('.mensaje'), campo = barra.querySelector('.mensaje-campo'), boton = barra.querySelector('.mensaje-enviar');
        assert.ok(!barra.querySelector('.mensaje-destino'), 'sin destino');
        assert.ok(boton.querySelector('.i'), 'enviar, con su ícono');
        const llegaron = [];
        const oir = e => llegaron.push(e.detail);
        document.addEventListener('mensaje-enviar', oir);
        let subio = 0;
        const arriba = () => { subio++; };
        w.addEventListener('keydown', arriba);
        const tecla = (key, o = {}) => campo.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o }));
        tecla('Enter');
        assert.equal(llegaron.length, 0, 'sin nada escrito, nada');
        campo.value = 'hola\nchao';
        campo.dispatchEvent(new w.Event('input', { bubbles: true }));
        assert.ok(boton.classList.contains('listo'), 'con algo escrito, enviar encendido');
        assert.ok(campo.style.height, 'el campo, de su alto');
        assert.equal(tecla('Enter', { shiftKey: true }), true, '⇧⏎ es del campo: una línea nueva');
        assert.equal(llegaron.length, 0);
        tecla('f');
        assert.equal(subio, 0, 'una letra no sube de document');
        assert.equal(tecla('Enter'), false, '⏎ no escribe la línea');
        assert.deepEqual(llegaron, [{ llave: 'chat', texto: 'hola\nchao' }]);
        barra.classList.add('ocupada');
        boton.click();
        assert.equal(llegaron.length, 1, 'mandando, no se manda encima');
        barra.classList.remove('ocupada');
        boton.click();
        assert.equal(llegaron.length, 2, 'un clic en enviar, igual que ⏎');
        // en el teléfono (el teclado de la pantalla): ⏎ es una línea nueva y no manda; el ícono y ⌘⏎, sí
        enTactil = true;
        try {
            assert.equal(tecla('Enter'), true, 'en el teléfono, ⏎ es del campo: una línea nueva');
            assert.equal(llegaron.length, 2, 'y no manda');
            assert.equal(subio, 0, 'ni sube de document');
            assert.equal(tecla('Enter', { metaKey: true }), false, '⌘⏎ manda');
            assert.equal(llegaron.length, 3);
        } finally { enTactil = false; }
        campo.value = '';
        C.mensajeAjustar(campo);
        assert.ok(!boton.classList.contains('listo'), 'vaciado a mano y ajustado: enviar apagado');
        document.removeEventListener('mensaje-enviar', oir);
        w.removeEventListener('keydown', arriba);
        pie.remove();
    }

    // sin pedir (un lienzo que no es de un módulo): el menú no se abre, y nada se cae
    const pedir = w.lienzo.pedir;
    delete w.lienzo.pedir;
    assert.equal(await C.elegir([{ nombre: 'x' }], document.body), undefined);
    w.lienzo.pedir = async () => { throw new Error('no'); };
    assert.equal(await C.elegir([{ nombre: 'x' }], document.body), undefined, 'si la página dice que no, tampoco');
    w.lienzo.pedir = pedir;
}

// ── 3. lo empaquetado ──
{
    const css = readFileSync(path.join(web, 'lienzo-componentes.css'), 'utf8');
    const js = readFileSync(path.join(web, 'lienzo-componentes.js'), 'utf8');
    assert.match(css, /@font-face \{ font-family: telar-iconos; src: url\("data:font\/woff2;base64,/, 'la letra de la página, como telar-iconos');
    assert.ok(!/font-family: iconos;/.test(css), 'sin tapar la del lienzo');
    assert.ok(!/@layer/.test(css), 'sin capa: entra antes que la del lienzo');
    for (const c of ['.pestanas {', '.pestanas-mas', '.buscador-barra', '.filtros {', '.orden {', '.corte {', '.corte.de-orden', '.circulo', '.prosa {', '.prosa-md {', '.campo {', '.campo-linea', '.mensaje {', '.mensaje-campo', '.mensaje-enviar']) assert.ok(css.includes(c), `con ${c}`);
    assert.match(css, /:is\(\.pestanas, \.buscador-barra, \.buscador, \.filtros, \.orden\) \.i, \.ord\.i \{ font-family: telar-iconos, iconos, monospace; \}/);
    assert.match(css, /\.mensaje \.i \{ font-family: telar-iconos, iconos, monospace; \}/, 'enviar, con la letra de la página');
    assert.ok(js.includes('opciones') && js.includes('lienzo'), 'su código');
    assert.ok(!/markdown-it|xterm/i.test(js.replace(/markdown:"/g, '')), 'sin la página');
    // el tope avisa si entra algo de la página sin querer; subió de 40.000 el 25-dic, con las señales de la prioridad en un campo,
    // y de 45.000 el 27-dic, con los grupos de filtros que van detrás de «filtrar» (componentes/filtros.ts)
    assert.ok(js.length < 46_000, `chico: ${js.length} bytes`);
    const attrs = readFileSync(path.join(aqui, '..', '..', '.gitattributes'), 'utf8');
    assert.match(attrs, /lienzo-componentes\.js\s+merge=telar-compilado/);
    assert.match(attrs, /lienzo-componentes\.css\s+merge=telar-compilado/);
}

console.log('lienzo-componentes: el lienzo que los pide los recibe en línea, y en él las pestañas, el buscador, los filtros, el orden, la prosa y la barra de mensaje andan solos');
