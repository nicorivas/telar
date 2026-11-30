// Prueba de la pantalla de proyectos (src/vistas/dashboard/proyectos.ts, media/css/proyectos.css): lo que la auditoría
// (docs/propuestas/auditoria-proyectos.md) encontró y se arregló, para que no vuelva. Corre en Node, sin página:
// npm run prueba:proyectos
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
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'proyectos-')), 'proyectos.cjs');
await build({ stdin: { contents: [
    "export { htmlListaProyectos, filtrosProyectos } from './vistas/dashboard/proyectos';",
    "export { htmlIniciativas, filtrosIniciativas, vocabularioDe, catalogoIniciativas } from './vistas/dashboard/iniciativas';",
    "export { htmlNegocios, etapaNegocio, catalogoNegocios, montoDe } from './vistas/dashboard/negocios';",
    "export { primeraCasilla, htmlDetalleProyecto, htmlPieProyecto, verReadme } from './vistas/dashboard/proyectos';",
    "export { fueraDeLaBarra } from './componentes/pantalla';",
    "export { montarDia } from './vistas/dashboard/vista';",
    "export { I, ETAPA_I } from './web/iconos';",
    "export * as WC from './web/campos';",
    "export { conEstadoPropio, conPlazoPropio, cuandoDe, desacuerdo, seccionDe } from './vistas/dashboard/plazo-proyecto';",
    "export * as COL from './vistas/dashboard/columnas-proyecto';",
    "export { barra as barraMensaje } from './web/mensaje';",
].join('\n'), resolveDir: src, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning' });
await build({ entryPoints: [path.join(src, 'web', 'globo.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: salida.replace(/proyectos\.cjs$/, 'globo.cjs'), logLevel: 'warning' });
// lo que la página toca al cargar, en un DOM de mentira (el de la página entera, para montar el dashboard)
const w = new Window({ url: 'http://localhost/' });
globalThis.window ??= w;
globalThis.document ??= w.document;
globalThis.localStorage ??= w.localStorage;
globalThis.CSS ??= { escape: (t) => String(t).replace(/["\\]/g, '\\$&') };
for (const k of ['HTMLElement', 'HTMLDetailsElement', 'HTMLTextAreaElement', 'HTMLInputElement', 'HTMLAnchorElement', 'Element', 'Node']) globalThis[k] ??= w[k];
globalThis.getComputedStyle ??= w.getComputedStyle.bind(w);
const P = require(salida);
/** El HTML, en un DOM: para preguntarle con selectores. */
const dom = (html) => { const d = w.document.createElement('div'); d.innerHTML = html; return d; };
const css = readFileSync(path.join(aqui, '..', 'media', 'css', 'proyectos.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Las reglas de un CSS, en orden: su selector (o su @-regla) y en qué @container va (o ''), sin bajar a las de adentro
 *  de una regla común. Basta para este archivo: llaves sin escapar, sin cadenas con llaves. */
function reglas(texto) {
    const salida = [];
    const pila = [];
    let desde = 0;
    for (let i = 0; i < texto.length; i++) {
        const c = texto[i];
        if (c === '{') {
            const cabeza = texto.slice(desde, i).trim().split(';').pop().trim();
            const contenedor = pila.findLast(x => x.startsWith('@container')) ?? '';
            salida.push({ cabeza, contenedor, pos: i, hondo: pila.length });
            pila.push(cabeza);
            desde = i + 1;
        } else if (c === '}') {
            pila.pop();
            desde = i + 1;
        } else if (c === ';') desde = i + 1;
    }
    return salida;
}

// 1. en una columna (el teléfono), el detalle se suelta: sin sticky, sin alto máximo y sin su scroll. La regla que lo
//    suelta (en el @container) tiene la misma especificidad que la de siempre de #proy-det: va después, o pierde (iba
//    antes, y en una columna el detalle seguía pegado, con su caja y su scroll)
{
    const rs = reglas(css);
    const siempre = rs.filter(r => !r.contenedor && r.cabeza.split(',').map(s => s.trim()).includes('#proy-det'));
    const suelta = rs.filter(r => r.contenedor && r.cabeza.split(',').map(s => s.trim()).includes('#proy-det'));
    assert.ok(siempre.length, 'la regla de siempre de #proy-det');
    assert.ok(suelta.length, 'la que lo suelta en una columna');
    for (const s of siempre) for (const u of suelta) {
        assert.ok(u.pos > s.pos, `la de una columna (${u.contenedor}) va después de la de siempre: si no, nunca rige`);
    }
}

// 2. la lista con las piezas de la casa: cada fila un ítem (componentes/item.ts), cada sección una seccion() con su
//    separador, el orden y los filtros estándar; sin la columna del estado (la dice la cabecera de la sección); el nombre
//    se lleva lo que sobra y lo que cede (el plazo, cuántos pendientes) va al final, en la meta
{
    const en = (dias) => new Date(Date.now() + dias * 864e5).toISOString().slice(0, 10);
    const p = (slug, nombre, o = {}) => ({ ruta: `casa/proyectos/${slug}`, nombre, arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false,
        estado: 'Activo', estado_completo: 'Activo', area: 'Taller', ...o });
    const lista = [
        p('faro', 'Cliente Uno · Faro de la costa', { cliente: 'Cliente Uno', interno: false,
            plazo: { inicio: en(-30), fin: en(-2), etapa: 'desarrollo', avance: .5, aviso: 'sin horas cargadas' } }),
        p('molino', 'Molino', { plazo: { inicio: en(-10), fin: en(40), etapa: 'inicio', avance: .25 } }),
        p('puente', 'Puente', { area: 'Obras', plazo: { inicio: en(20), fin: en(60) } }),
        p('viejo', 'Muelle viejo', { arquetipo: 'proyecto cerrado', estado: 'Cerrado', estado_completo: 'Cerrado', area: 'Obras' }),
    ];
    const h = dom(P.htmlListaProyectos(lista, 'casa/proyectos/molino', new Map([['casa/proyectos/faro', 7]]), ['Taller', 'Obras']).join(''));
    const filas = [...h.querySelectorAll('#proyectos .proy')];
    assert.equal(filas.length, 4, 'una fila por proyecto');
    assert.ok(filas.every(f => f.classList.contains('item') && f.dataset.accion === 'proy-sel' && f.dataset.valor && f.dataset.sec && f.dataset.orden),
        'cada fila es un ítem, que se elige, con lo que la página ordena y filtra');
    assert.ok(!h.querySelector('.fila'), 'ninguna fila hecha a mano');
    assert.ok(!h.querySelector('#proyectos .estado-p, .proy-cols'), 'sin la columna del estado; los nombres de las columnas, en un ítem (abajo)');
    const faro = h.querySelector('[data-valor="casa/proyectos/faro"]');
    assert.equal(faro.querySelector('.item-prefijo')?.textContent, 'Cliente Uno', 'el cliente, adelante');
    assert.equal(faro.querySelector('.item-titulo')?.textContent, '· Faro de la costa', 'el nombre, el título del ítem (lo que se estira)');
    assert.equal(faro.querySelectorAll('.item-inicio > .item-ranura').length, 2, 'la fase y la etapa, cada una en su ranura');
    assert.ok(faro.querySelector('.item-ranura .circulo'), 'la fase, un círculo');
    assert.ok(faro.querySelector('.item-aviso.tono-atencion')?.title.includes('sin horas cargadas'), 'lo que no cuadra, al final');
    const meta = faro.querySelector('.item-fin > .item-meta');
    assert.ok(meta?.querySelector('.cuando-p.tono-atencion')?.textContent.startsWith('venció'), 'el plazo, en la meta (vencido, en el color de cuidado)');
    assert.equal(meta?.querySelector('.tareas-p')?.textContent, '7', 'cuántos pendientes, en la meta');
    assert.ok(faro.querySelector('.item-fin > .item-acciones > .item-menu[data-accion="proy-menu"]'), 'el ⋯, el menú del ítem: aparece al pasar el mouse');
    assert.ok(h.querySelector('[data-valor="casa/proyectos/molino"]').classList.contains('activa'), 'la elegida, con el fondo del ítem activo');
    assert.ok(h.querySelector('[data-valor="casa/proyectos/viejo"]').classList.contains('apagada'), 'un cerrado, apagado');
    // las secciones: un separador (su línea de arriba) y la cabecera, que se pliega en la página; los dos se mueven con
    // las filas al ordenar (`data-orden`)
    const cabs = [...h.querySelectorAll('#proyectos > .item.cabecera.proy-sec-cab')];
    assert.deepEqual(cabs.map(c => [c.dataset.sec, c.querySelector('.item-titulo')?.textContent, c.querySelector('.item-sufijo')?.textContent]),
        [['curso', 'en ejecución', '2'], ['partir', 'por partir', '1'], ['cerrado', 'cerrados', '1']], 'cada estado, su sección, con cuántos tiene');
    assert.ok(cabs.every(c => c.dataset.accion === 'proy-seccion' && c.previousElementSibling?.classList.contains('sep')
        && c.previousElementSibling.dataset.sec === c.dataset.sec && c.previousElementSibling.dataset.orden), 'antes de cada cabecera, su separador');
    // las herramientas: el buscador y, a su derecha en la misma barra (como en productos y el tablero), los filtros y el
    // orden (componentes/orden.ts); sin una fila aparte
    const orden = [...h.querySelectorAll('.buscador-barra .orden [data-accion="proy-orden"]')].map(o => o.dataset.id);
    assert.deepEqual(orden, ['proyectos:nombre', 'proyectos:fase', 'proyectos:plazo', 'proyectos:pend'], 'el orden, en la barra del buscador');
    assert.ok(!h.querySelector('#ver-extendida, [data-accion="proy-tabla"]'), 'la tabla extendida ya no va en el buscador: es una vista de la barra');
    const fil = h.querySelector('.buscador-barra > .buscador-herramientas > .filtros.proy-filtros');
    assert.ok(fil, 'los filtros, en la sección de la derecha de la barra del buscador');
    assert.ok(fil.nextElementSibling?.matches('.corte.de-orden') && h.querySelector('.buscador-herramientas > .orden'), 'y después, el orden');
    assert.ok(!h.querySelector('.proy-lista > .filtros, .buscador-barra + .filtros, #proyectos ~ .filtros') && !dom(h.innerHTML).querySelector(':scope > .filtros'),
        'ninguna fila de filtros aparte');
    const area = fil.querySelector('.filtros-grupo.plegado[data-grupo="area"]');
    assert.deepEqual([...area.querySelectorAll('.filtros-op')].map(o => [o.dataset.id, o.textContent]),
        [['area:', 'todas 4'], ['area:Taller', 'Taller 2'], ['area:Obras', 'Obras 2']], 'el área, plegada: «todas» primero, en el orden del perfil');
    assert.ok(area.querySelector('[data-id="area:"]').classList.contains('si'), 'sin área elegida, rige «todas»');
    // «ver cerrados» y «no calza con …», un ícono con su cuenta, como los filtros del tablero: la palabra, en su globo
    const cerr = fil.querySelector('.filtros-grupo[data-grupo="ver"] .filtros-op[data-id="ver:cerrados"]');
    assert.equal(cerr?.textContent, `${P.ETAPA_I.cerrado} 1`, '«ver cerrados N», el doble visto de la etapa cerrada y su cuenta');
    assert.ok(cerr.classList.contains('con-icono') && cerr.querySelector('.filtros-op-nombre.i'), 'en la letra de íconos');
    assert.match(cerr.title, /^cerrados: ver también los cerrados/, 'la palabra, en su globo');
    assert.equal(cerr.dataset.nombre, 'cerrados', 'y en su `data-nombre`');
    assert.ok(!P.filtrosProyectos([lista[0]], [], 0), 'con una sola área y sin cerrados, ningún filtro');
    // la tabla extendida: a lo ancho y en palabras, con los nombres de sus columnas (que ordenan) y el estado
    const t = dom(P.htmlListaProyectos(lista, '', undefined, [], lista.length, true).join(''));
    assert.ok(t.querySelector('#proyectos > .proy-cols [data-orden-p="estado"]'), 'la tabla: sus columnas, con el estado');
    assert.equal(t.querySelectorAll('#proyectos > .fila.proy .estado-p').length, 4, 'y el estado de cada uno');
    assert.equal(t.querySelectorAll('#proyectos > .item.cabecera').length, 3, 'con las mismas secciones');
    // sus celdas que se cambian (web/campos.ts): el estado, quién lo lleva y el plazo, si la pantalla las da; las que no,
    // como siempre
    const celda = (campo, html) => `<span class="celda editable" data-accion="campo-editar" data-campo="${campo}">${html}</span>`;
    const ce = dom(P.htmlListaProyectos(lista, '', undefined, [], lista.length, true, {
        estado: (q, vacio) => (q.ruta.endsWith('faro') ? celda('estado', vacio) : null),
        responsable: q => (q.ruta.endsWith('faro') ? celda('responsable', 'Ana') : null),
        plazo: () => null,
    }).join(''));
    assert.ok(ce.querySelector('.proy-cols .resp-p'), 'la columna de quién lo lleva');
    const faroT = ce.querySelector('[data-valor="casa/proyectos/faro"]');
    assert.equal(faroT.querySelector('.estado-p .celda[data-campo="estado"]').textContent, 'en ejecución', 'sin corrección, el estado efectivo');
    assert.equal(faroT.querySelector('.resp-p .celda').textContent, 'Ana');
    assert.ok(!ce.querySelector('[data-valor="casa/proyectos/molino"] .celda'), 'uno sin campos, como siempre');
}

// 3. en el CSS: la lista va de borde a borde (sale del aire de la pantalla, sin hueco hasta el detalle); es un contenedor,
//    y sus columnas ceden por su ancho, en orden: primero cuántos pendientes, después el plazo; el nombre, nunca
{
    const rs = reglas(css);
    const cuerpo = (sel) => { const i = css.indexOf(`${sel} {`); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
    assert.match(cuerpo('.proy-dos'), /margin-inline:\s*calc\(-1 \* var\(--pantalla-margen\)\)/, 'la lista y el detalle, fuera del aire de la pantalla');
    assert.doesNotMatch(cuerpo('.proy-dos'), /\bgap:/, 'sin hueco entre la lista y el detalle');
    assert.match(cuerpo('.proy-lista'), /container:\s*proy-lista\s*\/\s*inline-size/, 'la lista es un contenedor');
    const cede = rs.filter(r => r.contenedor.startsWith('@container proy-lista'));
    const ancho = (r) => Number(/max-width:\s*(\d+)ch/.exec(r.contenedor)?.[1] ?? 0);
    const primero = Math.max(...cede.filter(r => r.cabeza.includes('.tareas-p')).map(ancho));
    const despues = Math.max(...cede.filter(r => r.cabeza.includes('.cuando-p')).map(ancho));
    assert.ok(primero > despues && despues > 0, `cuántos pendientes cede antes (${primero}ch) que el plazo (${despues}ch)`);
    assert.ok(!cede.some(r => /item-(titulo|texto)|\.que\b/.test(r.cabeza)), 'el nombre no cede');
    assert.ok(!rs.some(r => r.contenedor && !r.contenedor.includes('proy-lista') && /tareas-p|cuando-p/.test(r.cabeza)), 'sus columnas no miran el ancho de la pantalla');
}

// 4. en la página (vista.ts, con un DOM): plegar una sección esconde sus filas y se recuerda, el separador que sigue se va
//    (la línea de abajo de la cabecera plegada ya aparta); buscando, se ve lo que calza aunque esté plegado; «cerrados» los
//    muestra; ordenar por una opción deja las filas sueltas, sin secciones; las cuentas de los filtros, al día
{
    const en = (dias) => new Date(Date.now() + dias * 864e5).toISOString().slice(0, 10);
    const p = (slug, nombre, o = {}) => ({ ruta: `casa/proyectos/${slug}`, nombre, arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false,
        estado: 'Activo', estado_completo: 'Activo', area: 'Taller', ...o });
    const lista = [
        p('faro', 'Faro', { plazo: { inicio: en(-30), fin: en(20), etapa: 'desarrollo', avance: .5 } }),
        p('molino', 'Molino', { area: 'Obras', plazo: { inicio: en(-10), fin: en(40), etapa: 'inicio', avance: .25 } }),
        p('puente', 'Puente', { area: 'Obras', plazo: { inicio: en(20), fin: en(60) } }),
        p('viejo', 'Aljibe viejo', { arquetipo: 'proyecto cerrado', estado: 'Cerrado', estado_completo: 'Cerrado' }),
    ];
    w.localStorage.clear();
    const raiz = w.document.createElement('div');
    w.document.body.appendChild(raiz);
    const enviados = [];
    const v = P.montarDia(raiz, m => enviados.push(m));
    v.pintar(`<div class="proy-dos"><div class="proy-lista">${P.htmlListaProyectos(lista, '', undefined, [], 5).join('')}</div><div id="proy-det"></div></div>`);
    const fila = (slug) => raiz.querySelector(`[data-valor="casa/proyectos/${slug}"]`);
    const cab = (sec) => raiz.querySelector(`.proy-sec-cab[data-sec="${sec}"]`);
    const sep = (sec) => raiz.querySelector(`#proyectos > .sep[data-sec="${sec}"]`);
    const visibles = () => [...raiz.querySelectorAll('#proyectos > .proy')].filter(f => !f.hidden).map(f => f.dataset.valor.split('/').pop());
    const clic = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    assert.deepEqual(visibles(), ['faro', 'molino', 'puente'], 'los cerrados, escondidos');
    assert.ok(cab('cerrado').hidden && sep('cerrado').hidden, 'y su sección, con su separador');
    assert.ok(!sep('curso').hidden && !sep('partir').hidden, 'cada sección con filas, con su línea arriba');
    // plegar «en ejecución»
    clic(cab('curso').querySelector('.item-titulo'));
    assert.deepEqual(visibles(), ['puente'], 'plegada, sus filas se esconden');
    assert.ok(!cab('curso').hidden, 'y su cabecera queda');
    assert.equal(cab('curso').querySelector('.item-ranura .i').textContent, P.I.plegado, 'con la flecha de plegada');
    assert.ok(sep('partir').hidden, 'el separador de la que sigue se va: la línea de la plegada ya la aparta');
    assert.deepEqual(JSON.parse(w.localStorage.getItem('telar.dashboard.estado')).pl, ['curso'], 'y se recuerda');
    assert.ok(!enviados.some(m => m.accion === 'proy-seccion'), 'sin ir y volver: lo hace la página');
    // buscando, lo que calza se ve aunque esté plegado
    const b = raiz.querySelector('#buscar-p');
    b.value = 'faro'; b.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.deepEqual(visibles(), ['faro'], 'buscando, se abre lo que calza');
    b.value = ''; b.dispatchEvent(new w.Event('input', { bubbles: true }));
    clic(cab('curso').querySelector('.item-titulo'));
    assert.deepEqual(visibles(), ['faro', 'molino', 'puente'], 'abierta otra vez');
    // los filtros: «cerrados» los muestra; el área, la que rige y cuántas deja cada una
    clic(raiz.querySelector('.filtros-op[data-id="ver:cerrados"]'));
    assert.deepEqual(visibles(), ['faro', 'molino', 'puente', 'viejo'], '«cerrados» los muestra');
    assert.ok(!cab('cerrado').hidden && !sep('cerrado').hidden, 'con su sección');
    assert.ok(raiz.querySelector('.filtros-op[data-id="ver:cerrados"]').classList.contains('si'), 'y queda marcado');
    const cuenta = (id) => raiz.querySelector(`.filtros-op[data-id="${id}"] .filtros-cuenta`).textContent;
    assert.deepEqual(['area:', 'area:Taller', 'area:Obras'].map(cuenta), ['4', '2', '2'], 'cuántos deja cada área');
    // repintar (la lista que se relee) deja lo elegido
    v.pintar(`<div class="proy-dos"><div class="proy-lista">${P.htmlListaProyectos(lista, '', undefined, [], 5).join('')}</div><div id="proy-det"></div></div>`);
    assert.deepEqual(visibles(), ['faro', 'molino', 'puente', 'viejo'], 'repintada, siguen los cerrados a la vista');
    clic(raiz.querySelector('.filtros-op[data-id="ver:cerrados"]'));
    assert.deepEqual(visibles(), ['faro', 'molino', 'puente'], 'otro clic los esconde');
    // ordenar: las filas sueltas, sin secciones ni separadores; otra vez, de vuelta
    clic(raiz.querySelector('.ord[data-id="proyectos:nombre"]'));
    assert.deepEqual(visibles(), ['faro', 'molino', 'puente'], 'por nombre');
    assert.ok([...raiz.querySelectorAll('#proyectos > :is(.proy-sec-cab, .sep)')].every(x => x.hidden), 'sin secciones');
    assert.ok(raiz.querySelector('.ord[data-id="proyectos:nombre"]').classList.contains('si'), 'el que rige, marcado');
    clic(raiz.querySelector('.ord[data-id="proyectos:nombre"]'));
    assert.ok(!cab('curso').hidden && !sep('curso').hidden, 'de vuelta al orden de siempre, con sus secciones');
    // las celdas de la fila elegida, con el teclado de una grilla: → entra, ← → pasan, ⏎ la abre (su clic: web/campos.ts),
    // ← desde la primera sale, ⎋ la suelta; ↑ ↓ cambian de fila en la misma columna. Ninguna letra
    {
        const celdaDe = (campo, html) => `<span class="celda editable" data-accion="campo-editar" data-campo="${campo}">${html}</span>`;
        const celdas = { estado: (q, vacio) => celdaDe('estado', vacio), responsable: () => celdaDe('responsable', 'Ana') };
        v.pintar(`<div class="proy-dos extendida"><div class="proy-lista">${P.htmlListaProyectos(lista, '', undefined, [], 5, true, celdas).join('')}</div><div id="proy-det"></div></div>`);
        const teclaP = (k) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
        const elegida = () => { const c = raiz.querySelector('.proy .celda.elegida'); return c ? `${c.closest('.proy').dataset.valor.split('/').pop()}:${c.dataset.campo}` : ''; };
        clic(raiz.querySelector('[data-valor="casa/proyectos/faro"] .que'));
        assert.ok(raiz.querySelector('[data-valor="casa/proyectos/faro"]').classList.contains('activa'));
        // el buscador tiene el foco (como en la página): sin nada escrito, → es de las celdas
        assert.equal(w.document.activeElement?.id, 'buscar-p');
        teclaP('ArrowRight');
        assert.equal(elegida(), 'faro:estado', '→ entra a sus celdas');
        teclaP('ArrowRight');
        assert.equal(elegida(), 'faro:responsable');
        teclaP('ArrowRight');
        assert.equal(elegida(), 'faro:responsable', 'la última se queda');
        let abierta = '';
        raiz.querySelector('[data-valor="casa/proyectos/faro"] .celda[data-campo="responsable"]').addEventListener('click', () => { abierta = 'responsable'; });
        teclaP('Enter');
        assert.equal(abierta, 'responsable', '⏎ la abre con su clic');
        assert.ok(!enviados.some(m => m.accion === 'proyecto'), 'y no abre el proyecto');
        teclaP('ArrowDown');
        assert.equal(elegida(), 'molino:responsable', '↓ baja de fila en la misma columna');
        teclaP('ArrowLeft'); teclaP('ArrowLeft');
        assert.equal(elegida(), '', '← desde la primera sale');
        teclaP('ArrowRight'); teclaP('Escape');
        assert.equal(elegida(), '', '⎋ la suelta');
        // con algo escrito en el buscador, ← → son de lo escrito
        const bq = raiz.querySelector('#buscar-p');
        bq.value = 'f';
        teclaP('ArrowRight');
        assert.equal(elegida(), '', 'escribiendo, → mueve el cursor');
        bq.value = '';
        v.pintar(`<div class="proy-dos"><div class="proy-lista">${P.htmlListaProyectos(lista, '', undefined, [], 5).join('')}</div><div id="proy-det"></div></div>`);
    }
    // el ⋯ de una fila: la elige y pide su menú
    clic(fila('molino').querySelector('.item-menu'));
    assert.ok(fila('molino').classList.contains('activa'), 'el ⋯ la elige');
    assert.ok(enviados.some(m => m.accion === 'proy-menu' && m.valor === 'casa/proyectos/molino'), 'y pide su menú');
    // en una columna, el detalle es una pantalla propia (proyectos.css): elegir uno la abre (`viendo-detalle`), un
    // repintado la deja, y su «‹» vuelve a la lista
    const pd = () => raiz.querySelector('.proy-dos');
    clic(fila('faro'));
    assert.ok(pd().classList.contains('viendo-detalle'), 'elegir uno abre su detalle');
    const det = { p: lista[0], pendientes: [], aviso: '', readme: '' };
    v.parcial('proy-det', P.htmlDetalleProyecto(det));
    assert.ok(pd().classList.contains('viendo-detalle') && raiz.querySelector('#proy-det [data-accion="proy-volver"]'), 'llega su detalle, con «‹»');
    v.pintar(`<div class="proy-dos"><div class="proy-lista">${P.htmlListaProyectos(lista, 'casa/proyectos/faro', undefined, [], 5).join('')}</div><div class="proy-divisor"></div><div id="proy-det">${P.htmlDetalleProyecto(det)}</div></div>`);
    assert.ok(pd().classList.contains('viendo-detalle'), 'repintada la pantalla, sigue en el detalle');
    const antes = enviados.length;
    clic(raiz.querySelector('#proy-det [data-accion="proy-volver"]'));
    assert.ok(!pd().classList.contains('viendo-detalle') && enviados.length === antes, '«‹» vuelve a la lista, sin ir y volver');
    // su ✕: le pide al Dashboard que lo deje sin elegir (repinta él), y no queda abierto
    clic(fila('faro'));
    v.parcial('proy-det', P.htmlDetalleProyecto(det));
    clic(raiz.querySelector('#proy-det [data-accion="proy-cerrar"]'));
    assert.equal(enviados.at(-1)?.accion, 'proy-cerrar', 'la ✕ pide cerrar el detalle');
    assert.ok(!pd().classList.contains('viendo-detalle'), 'y el detalle no queda abierto');
    w.localStorage.clear();
    raiz.remove();
}

// 5. proyectos › comercial: los negocios en secciones por cómo van según su documento, con las mismas piezas (y en el
//    mismo contenedor: buscar, ordenar y plegar los hace la página igual)
{
    assert.deepEqual(['Negociación', 'Propuesta enviada el 10', 'Borrador de propuesta', 'POC', 'Prospecto temprano', 'Pausado', 'Vencido sin responder',
        'Ganado', '', 'algo raro'].map(P.etapaNegocio),
    ['negociacion', 'propuesta', 'propuesta', 'diagnostico', 'prospecto', 'pausado', 'perdido', 'ganado', 'otro', 'otro'], 'la etapa, de su Estado');
    const n = (slug, estado, o = {}) => ({ ruta: `casa/negocios/${slug}`, nombre: `Cliente ${slug} · Venta`, cliente: `Cliente ${slug}`, interno: false,
        arquetipo: 'deal', estado, estado_completo: estado, modificado: '2026-11-20T10:00:00Z', hilo: '', vivo: false, ...o });
    const h = dom(P.htmlNegocios([n('a', 'Prospecto'), n('b', 'Negociación'), n('c', 'Propuesta enviada', { modificado: '2026-11-25T10:00:00Z' }), n('d', 'Perdido')], 'casa/negocios/b',
        new Map([['casa/negocios/b', 4]])).join(''));
    assert.deepEqual([...h.querySelectorAll('#proyectos > .item.cabecera')].map(c => [c.dataset.sec, c.querySelector('.item-titulo').textContent]),
        [['neg:negociacion', 'en negociación'], ['neg:propuesta', 'con propuesta'], ['neg:prospecto', 'prospectos'], ['neg:perdido', 'perdidos']],
        'lo más cerca de cerrarse arriba, cada etapa con su sección (`neg:` para recordar su plegado aparte)');
    const b = h.querySelector('[data-valor="casa/negocios/b"]');
    assert.ok(b.classList.contains('item') && b.classList.contains('activa') && b.dataset.accion === 'proy-sel', 'cada negocio, un ítem que se elige');
    assert.equal(b.querySelector('.item-prefijo').textContent, 'Cliente b', 'el cliente adelante');
    assert.match(b.querySelector('.item-ranura').title, /Negociación/, 'su círculo dice lo que dice su documento');
    assert.equal(b.querySelector('.item-meta .tareas-p').textContent, '4', 'cuántos pendientes, al final');
    assert.ok(b.querySelector('.item-meta .cuando-p').textContent.startsWith('hace '), 'y cuándo se tocó');
    assert.ok(h.querySelector('[data-valor="casa/negocios/d"]').classList.contains('apagada'), 'un perdido, apagado');
    assert.deepEqual([...h.querySelectorAll('.orden [data-accion="proy-orden"]')].map(o => o.dataset.id), ['proyectos:nombre', 'proyectos:plazo', 'proyectos:pend'],
        'su orden: el nombre, cuándo se tocó y los pendientes');
    assert.ok(!h.querySelector('.filtros'), 'sin filtros');
}

// 6. proyectos › interno: el próximo paso que sale del README (la primera casilla abierta, fuera del código), y en la
//    página las ideas plegadas de entrada (se abren y se recuerda) y los filtros «me toca» y «sin próximo paso»
{
    assert.equal(P.primeraCasilla('# X\n\n```\n- [ ] no, es código\n```\n- [x] hecha\n- [ ] **Llamar** a `alguien` <!-- id: c-1 -->\n- [ ] otra'), 'Llamar a alguien');
    assert.equal(P.primeraCasilla('- [>] en curso\n- [ ] después'), 'en curso', 'una en curso también');
    assert.equal(P.primeraCasilla('sin casillas'), '');
    const u = (slug, fm) => ({ ruta: `casa/iniciativas/${slug}`, nombre: slug, arquetipo: 'iniciativa', modificado: null, hilo: '', vivo: false, frontmatter: { programa: 'plan', ...fm } });
    const xs = [u('mia', { dueno: 'Yo Mismo', estado: 'en curso' }), u('ajena', { dueno: 'Otra', estado: 'en curso' }), u('idea', { estado: 'idea' })];
    const o = { voc: P.vocabularioDe({ estados: ['idea', 'en curso'] }), esMia: d => d === 'Yo Mismo',
        proximos: new Map([['casa/iniciativas/mia', { texto: 'llamar', de: 'tarea' }], ['casa/iniciativas/ajena', { texto: '', de: '' }], ['casa/iniciativas/idea', { texto: '', de: '' }]]) };
    w.localStorage.clear();
    const raiz = w.document.createElement('div');
    w.document.body.appendChild(raiz);
    const v = P.montarDia(raiz, () => {});
    v.pintar(`<div class="proy-dos" data-vista="interno"><div class="proy-lista"><div class="buscador-barra"><input id="buscar-p"><span class="buscador-herramientas">${P.filtrosIniciativas(xs, 'programa', o)}</span></div>${P.htmlIniciativas(xs, 'programa', o)}</div><div id="proy-det"></div></div>`);
    const visibles = () => [...raiz.querySelectorAll('.ini')].filter(f => !f.hidden).map(f => f.dataset.valor.split('/').pop());
    const clic = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const ideas = raiz.querySelector('.ini-ideas');
    assert.deepEqual(visibles(), ['ajena', 'mia'], 'las ideas, plegadas de entrada');
    assert.equal(ideas.querySelector('.item-ranura:last-child .i').textContent, P.I.plegado, 'con la flecha de plegada');
    clic(ideas.querySelector('.item-titulo'));
    assert.deepEqual(visibles(), ['ajena', 'mia', 'idea'], 'un clic las abre');
    assert.deepEqual(JSON.parse(w.localStorage.getItem('telar.dashboard.estado')).pa, ['ideas:plan'], 'y se recuerda que se abrieron');
    clic(ideas.querySelector('.item-titulo'));
    assert.deepEqual(visibles(), ['ajena', 'mia'], 'otro, las pliega');
    clic(raiz.querySelector('.filtros-op[data-id="papel:llevo"]'));
    assert.deepEqual(visibles(), ['mia'], '«me toca»: las que llevo');
    clic(raiz.querySelector('.filtros-op[data-id="papel:llevo"]'));
    clic(raiz.querySelector('.filtros-op[data-id="proximo:sin"]'));
    assert.deepEqual(visibles(), ['ajena', 'idea'], '«sin próximo paso»: filtrando se abren las ideas que calzan');
    assert.equal(raiz.querySelector('.filtros-op[data-id="papel:llevo"] .filtros-cuenta').textContent, '0', 'cada uno cuenta lo que dejaría con lo demás');
    w.localStorage.clear();
    raiz.remove();
}

// 7. la barra del detalle: la de cada pantalla (componentes/pantalla.ts): el nombre tal cual, cortado con «…» y entero en
//    su globo; a la derecha, su ✕ (lo que se le hace va en el pie de la pantalla: 10); cómo va, en una línea; y entre la
//    lista y el detalle, el divisor: una línea propia, de alto completo (no el borde del detalle)
{
    const p = { ruta: 'casa/proyectos/faro', nombre: 'Cliente Uno · Faro de la costa, con un nombre largo', cliente: 'Cliente Uno', interno: false,
        arquetipo: 'proyecto', estado: 'Activo', estado_completo: 'Activo', modificado: null, hilo: 'Faro', vivo: false,
        plazo: { inicio: '2026-11-02', fin: '2026-12-09', etapa: 'desarrollo', avance: .5, aviso: 'sin horas', fuente: 'pmo', enlace: 'https://ejemplo.cl/pmo' } };
    const h = dom(P.htmlDetalleProyecto({ p, pendientes: [], aviso: '', readme: '' }));
    const cab = h.querySelector('.det-cab');
    const nav = cab.firstElementChild;
    assert.ok(nav?.matches('nav.pantalla-barra'), 'la primera fila del detalle es una barra');
    assert.deepEqual(P.fueraDeLaBarra(nav), [], 'con solo su título y sus botones');
    const nombre = nav.querySelector('.pantalla-nombre');
    assert.ok(nombre.classList.contains('literal') && nombre.textContent === p.nombre, 'el nombre tal cual (se corta con «…»: pantalla.css)');
    assert.ok(nombre.title.includes(p.nombre) && nombre.title.includes(p.ruta), 'entero en su globo, con su ruta');
    assert.deepEqual([...nav.querySelectorAll('.pantalla-acciones .pantalla-boton')].map(b => [b.dataset.accion, b.classList.contains('cuadrada')]),
        [['proy-cerrar', true]], 'a la derecha, solo la ✕: lo que se le hace va en el pie de la pantalla');
    const x = nav.querySelector('[data-accion="proy-cerrar"]');
    assert.ok(x.textContent === '\u{ea76}' && /^cerrar el detalle/.test(x.title), 'la ✕ de productos: su glifo y «cerrar el detalle» en su globo');
    assert.equal(P.htmlDetalleProyecto(undefined), '', 'sin elegido, nada: ni «elige un proyecto»');
    const pie = dom(P.htmlPieProyecto({ p, pendientes: [], aviso: '', readme: '' }));
    assert.match(pie.querySelector('.casilla[data-valor="hilo"]').title, /^retomar su hilo: «Faro» \(dormido\)/, 'retomar su hilo, con su nombre en el globo');
    assert.ok(!h.querySelector('h3, .det-ir, .det-titulo'), 'sin el título en negrita ni la palabra «retomar su hilo»');
    const va = cab.querySelector('.det-va');
    assert.ok(va && va.previousElementSibling === nav && va.nextElementSibling?.classList.contains('pestanas'), 'cómo va, entre la barra y las pestañas');
    assert.ok(va.querySelector('.det-va-marca .circulo'), 'con el círculo de su fase en su ranura');
    assert.match(va.querySelector('.det-va-texto').title, /^en ejecución · desarrollo · 2-nov → 9-dic · sin horas · pmo$/, 'en una línea, entera en su globo');
    assert.ok(!h.querySelector('[data-pane] [data-accion="proy-consolidar"]') && !/abrir el README/.test(h.querySelector('[data-pane="documento"]').textContent),
        'consolidar y abrir el README no van en palabras en el detalle: son íconos del pie');
    const cuerpo = (sel) => { const i = css.indexOf(`${sel} {`); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
    assert.match(cuerpo('.proy-dos'), /grid-template-columns:[^;]*\s1px\s/, 'una columna de un píxel para el divisor');
    assert.match(cuerpo('.proy-divisor'), /align-self:\s*stretch/, 'que se estira al alto de la grilla');
    assert.match(cuerpo('.proy-dos'), /min-height:\s*calc\(100cqh/, 'y la grilla, a lo menos la pantalla entera');
    assert.doesNotMatch(cuerpo('#proy-det'), /border-left/, 'el divisor no es el borde del detalle');
    // 8. en una columna, el detalle es una pantalla propia: con uno elegido, solo él (y su «‹»); sin él, solo la lista
    const angosta = reglas(css).filter(r => r.contenedor.startsWith('@container (max-width'));
    const en = (sel) => angosta.some(r => r.cabeza.split(',').map(x => x.trim()).includes(sel));
    assert.ok(en('.proy-dos.viendo-detalle:has(#proy-det .det-cab) .proy-lista'), 'viendo un detalle, la lista no se ve');
    assert.ok(en('.proy-dos:not(.viendo-detalle) #proy-det'), 'sin él, el detalle no se ve');
    assert.ok(en('#proy-det .pantalla-barra > [data-accion="proy-volver"]'), '«‹», solo en una columna');
    assert.ok(Number(/max-width:\s*(\d+)px/.exec(angosta[0].contenedor)?.[1]) >= 780, 'una columna antes que en el teléfono: a 1024 también');
    assert.ok(h.querySelector('.pantalla-barra > [data-accion="proy-volver"]'), 'la barra del detalle trae su «‹»');
    assert.ok(en('#proy-det .pantalla-acciones > [data-accion="proy-cerrar"]'), 'en una columna, sin la ✕ (sale con «‹»)');
    // sin detalle (nada elegido, o cerrado con la ✕), la lista a todo el ancho: una columna, sin divisor ni detalle
    assert.match(cuerpo('.proy-dos:not(:has(#proy-det .det-cab))'), /grid-template-columns:\s*minmax\(0, 1fr\)/, 'sin detalle, la lista a todo el ancho');
    assert.ok(css.includes('.proy-dos:not(:has(#proy-det .det-cab)) > :is(.proy-divisor, #proy-det) { display: none; }'), 'y sin divisor');
}

// 9. el cuerpo del detalle: las secciones del resumen como las de una pantalla (su línea, su tinta, la cuenta tenue), sin
//    «los N pendientes» (lo dice su pestaña); el documento entero con la prosa compartida, sin <details> a mano ni su
//    frontmatter; las casillas del documento sin la ranura vacía del código; y el CSS, con tokens y colores semánticos
{
    const md = (t) => `<p>${t.trim().replace(/\n+/g, ' ')}</p>`;
    const r = P.verReadme('---\ntitulo: Faro\n---\n# Faro\n\nUn faro en la costa.\n\n## Estado\n\nVa bien.\n\n## Notas\n\nAlgo más.\n', md, t => t);
    assert.ok(r.todo && !r.todo.includes('titulo: Faro') && r.todo.includes('Un faro en la costa'), 'el documento entero, sin su frontmatter');
    const fila = (ref, texto, o = {}) => ({ fila: { ref, id: o.ficha ? ref : '', texto, ruta: 'casa/proyectos/faro', ...o }, ref, texto, hilo: '', cuando: '', dias: null,
        enCurso: false, avance: '', urgencia: 0, urgente: false });
    const casillas = [1, 2, 3, 4].map(i => fila(`faro:${i}`, `casilla ${i}`));
    const p = { ruta: 'casa/proyectos/faro', nombre: 'Faro', arquetipo: 'proyecto', estado: 'Activo', estado_completo: 'Activo', modificado: null, hilo: '', vivo: false };
    const h = dom(P.htmlDetalleProyecto({ p, pendientes: casillas, aviso: '', readme: r }));
    const res = h.querySelector('[data-pane="resumen"]');
    const secs = [...res.querySelectorAll(':scope > .bloque.det-r > h2.sec')];
    assert.deepEqual(secs.map(x => x.firstChild.textContent.trim()), ['Estado', 'próximos', 'qué es'], 'cada sección del resumen, una sección de pantalla (h2.sec)');
    assert.equal(secs[1].querySelector('.cuenta')?.textContent, '3 de 4', 'con su cuenta tenue');
    assert.ok(!res.querySelector('h4, .det-ver') && !/los 4 pendientes/.test(res.textContent), 'sin <h4> a mano ni «los N pendientes»');
    const doc = h.querySelector('[data-pane="documento"]');
    assert.ok(doc.querySelector('.prosa.prosa-md.det-doc[data-base="casa/proyectos/faro"]'), 'el documento, con la prosa compartida');
    assert.ok(!doc.querySelector('details'), 'sin secciones plegadas a mano');
    const ranuras = (x) => x.querySelectorAll('.item-inicio > .item-ranura').length;
    const pend = [...h.querySelectorAll('[data-pane="pendientes"] .item.tarea')];
    assert.equal(pend.length, 4);
    assert.ok(pend.every(x => ranuras(x) === 2), 'las casillas del documento, sin la ranura del código');
    const mixto = dom(P.htmlDetalleProyecto({ p, pendientes: [fila('T7', 'una tarea', { ficha: true, proveedor: 'tareas' }), ...casillas], aviso: '', readme: r }));
    assert.ok([...mixto.querySelectorAll('[data-pane="pendientes"] .item.tarea')].every(x => ranuras(x) === 3), 'con alguna tarea que lo tiene, todas con la ranura');
    assert.doesNotMatch(css, /var\(--(dim|fg|azul|bg)\)/, 'los colores, los semánticos (--texto-tenue, --texto, --acento, --superficie), no las tintas');
    assert.doesNotMatch(css, /--celda-cuadrada|\d\.\d+lh|\b1\.5ch\b/, 'los espacios, los tokens (--e-…, --h-…, --item-…)');
    assert.ok(reglas(css).some(r => r.cabeza.includes('.item.activa .item-acciones')), 'el ⋯ de la fila elegida, a la vista');
    // los datos: cada uno un campo (web/campos.ts). Los declarados se cambian; los del README que no son de esos, y su
    // plazo de telar fechas, se ven con su candado; uno del README que se llama como un campo («Dueño») no va dos veces
    const DIR = 'proyecto:casa/proyectos/faro';
    P.WC.usar({ objeto: d => (d === DIR ? { direccion: DIR, titulo: 'Faro', version: 'v1', editables: {
        dueno: { tipo: 'persona', nombre: 'dueño', valor: 'Ana', vacio: 'sin dueño', valores: [{ valor: 'Ana' }] } } } : undefined),
        poner: () => {}, repintar: () => {} });
    const conPlazo = { ...p, plazo: { inicio: '2026-10-01', fin: '2026-12-18', estado: 'en-curso', fuente: 'pmo:97' } };
    const leido = { ...r, datos: [['Dueño', 'Ana'], ['Inicio', '1-oct'], ['Cliente', '<a href="x">Alero</a>']] };
    const dd = dom(P.htmlDetalleProyecto({ p: conPlazo, direccion: DIR, campos: ['dueno'], pendientes: [], aviso: '', readme: leido }));
    const filasD = [...dd.querySelectorAll('.det-campos .campo')];
    assert.deepEqual(filasD.map(x => x.querySelector('.campo-etiqueta').textContent), ['dueño', 'plazo', 'Inicio', 'Cliente'], 'los declarados primero, sin repetir');
    assert.ok(filasD[0].matches('[data-accion="campo-editar"][data-de="proyecto:casa/proyectos/faro"]'), 'el declarado se cambia');
    assert.ok(filasD.slice(1).every(x => x.classList.contains('solo-lectura')), 'los demás, con su candado');
    assert.match(filasD[1].title, /lo dice pmo:97/);
    assert.ok(filasD[3].querySelector('a[href="x"]'), 'el enlace de un dato, tal cual');
    P.WC.usar(null);
}

// 10. el estado propio (telar.estado_propio): el que la persona escribió a mano manda en la sección, el círculo, el plazo
//     (uno terminado ya no «venció»), la tabla y el detalle; si no calza con su fuente, la fila lo marca tenue, su globo y
//     el detalle dicen qué dice ella, y el filtro «no calza con el PMO» deja solo esos. Es de la carpeta: dos con el mismo
//     plazo (el mismo número en el gestor) tienen cada una el suyo. Cambiarlo se ve al tiro (`conEstadoPropio`)
{
    const en = (dias) => new Date(Date.now() + dias * 864e5).toISOString().slice(0, 10);
    const hoy = en(0);
    const plazo = () => ({ inicio: en(-40), fin: en(-3), estado: 'en-curso', etapa: 'desarrollo', avance: .5, aviso: 'venció hace poco', fuente: 'pmo:7' });
    const fuente = { quien: 'el PMO', estado: 'Activo', completo: 'Activo · PMO: crucero', clase: 'curso', dice: 'desarrollo, venció hace poco', aviso: 'venció hace poco' };
    const p = (slug, nombre, o = {}) => ({ ruta: `casa/proyectos/${slug}`, nombre, arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false,
        estado: 'Activo', estado_completo: 'Activo · PMO: crucero', area: 'Taller', estado_fuente: { ...fuente }, plazo: plazo(), ...o });
    // lo que manda telar: el plazo de la terminada ya no avisa, y lo que avisaba queda en aviso_fuente
    const terminada = p('taller-a', 'Taller A', { estado: 'Terminado', estado_completo: 'Terminado · a mano desde ' + hoy + ' · el PMO dice: desarrollo, venció hace poco',
        estado_propio: { valor: 'terminado', nombre: 'terminado', clase: 'terminada', desde: hoy, por: '', calza: false, fuente: 'el PMO', dice: fuente.dice },
        plazo: { ...plazo(), aviso: '', aviso_fuente: 'venció hace poco' } });
    const hermana = p('taller-b', 'Taller B');
    const lista = [terminada, hermana];
    assert.equal(P.seccionDe(terminada), 'terminado', 'el propio manda en su sección');
    assert.equal(P.seccionDe(hermana), 'curso', 'la del mismo plazo, sin estado propio, sigue con el de su fuente');
    assert.equal(P.desacuerdo(terminada), 'el PMO dice: desarrollo, venció hace poco');
    assert.equal(P.desacuerdo(hermana), '');
    const l = dom(P.htmlListaProyectos(lista, '', undefined, [], 2).join(''));
    const fila = (slug) => l.querySelector(`.proy[data-valor="casa/proyectos/${slug}"]`);
    assert.equal(fila('taller-a').dataset.sec, 'terminado');
    assert.equal(fila('taller-b').dataset.sec, 'curso');
    assert.ok(!/venci/.test(fila('taller-a').querySelector('.cuando-p').textContent), 'terminada a mano: su plazo ya no «venció»');
    assert.match(fila('taller-b').querySelector('.cuando-p').textContent, /venció/, 'la otra, sí');
    assert.ok(!fila('taller-a').querySelector('.cuando-p').classList.contains('tono-atencion'));
    // la marca: tenue, con el ícono de comparar, y su globo dice qué dice la fuente
    const marca = fila('taller-a').querySelector('.item-aviso');
    assert.ok(marca && marca.textContent.includes(P.I.desacuerdo) && marca.classList.contains('tono-tenue'), 'la marca de desacuerdo, tenue');
    assert.match(marca.getAttribute('title') ?? marca.querySelector('[title]')?.getAttribute('title') ?? '', /el PMO dice: desarrollo, venció hace poco/);
    assert.match(fila('taller-a').getAttribute('title'), /el PMO dice/);
    assert.equal(fila('taller-a').dataset.desacuerdo, '1');
    assert.ok(!fila('taller-b').querySelector('.item-aviso') && fila('taller-b').dataset.desacuerdo === undefined, 'la que calza (o no tiene propio), sin marca');
    // el filtro: «no calza con el PMO», con su cuenta
    const op = l.querySelector('.filtros-op[data-id="desacuerdo:si"]');
    assert.ok(op, 'el filtro de los desacuerdos');
    assert.equal(op.querySelector('.filtros-op-nombre.i')?.textContent, P.I.desacuerdo, 'el mismo ícono que marca la fila');
    assert.match(op.title, /^no calza con el PMO: /, 'la palabra, en su globo');
    assert.ok(!dom(P.filtrosProyectos([hermana], [], 0)).querySelector('[data-id^="desacuerdo"]'), 'sin desacuerdos, no hay filtro');
    // la tabla: el estado propio en su columna (el campo, o su sección), la marca y lo que dice la fuente en la del aviso
    const t = dom(P.htmlListaProyectos(lista, '', undefined, [], 2, true).join(''));
    const ft = t.querySelector('.proy[data-valor="casa/proyectos/taller-a"]');
    assert.equal(ft.querySelector('.estado-p').textContent, 'terminado');
    assert.match(ft.querySelector('.aviso-p .desacuerdo-p').textContent, /desarrollo, venció hace poco/, 'lo que dice el PMO');
    assert.equal(ft.querySelector('.aviso-p .desacuerdo-p').title, 'el PMO dice: desarrollo, venció hace poco', 'entero, en su globo');
    assert.ok(ft.querySelector('.aviso-p .desacuerdo-p').classList.contains('tono-tenue'));
    assert.ok(!/venci/.test(ft.querySelector('.cuando-p').textContent));
    // el detalle: cómo va dice el propio, desde cuándo, y lo que dice el PMO
    const det = dom(P.htmlDetalleProyecto({ p: terminada, pendientes: [], aviso: '', readme: '' }));
    const va = det.querySelector('.det-va-texto').textContent;
    assert.match(va, /^terminado a mano desde /);
    assert.match(va, /el PMO dice: desarrollo, venció hace poco/);
    assert.ok(!det.querySelector('.det-va .tono-atencion'), 'sin el «venció» en el color de cuidado');
    // y en sus datos, el plazo que manda el PMO (con su candado) va sin «venció hace …»; en la que sigue, con él
    const DIR = 'proyecto:casa/proyectos/taller-a';
    const editables = { plazo: { tipo: 'fecha', nombre: 'plazo', valor: en(-3), en: '{campo:Fin}', solo_lectura: 'lo manda el PMO: se cambia allá' } };
    P.WC.usar({ objeto: d => (d === DIR || d === 'proyecto:casa/proyectos/taller-b' ? { direccion: d, titulo: 'Taller', version: 'v1', editables } : undefined),
        poner: () => {}, repintar: () => {} });
    const datosDe = (q) => dom(P.htmlDetalleProyecto({ p: q, direccion: `proyecto:${q.ruta}`, campos: ['plazo'], pendientes: [], aviso: '', readme: '' }))
        .querySelector('.det-campos .campo[data-campo="plazo"]');
    assert.ok(datosDe(terminada) && !/venci/.test(datosDe(terminada).textContent), 'terminada a mano: su plazo, sin «venció»');
    assert.ok(datosDe(terminada).classList.contains('solo-lectura'), 'y con su candado');
    assert.match(datosDe(hermana).textContent, /venció/, 'la otra, con él');
    P.WC.usar(null);
    // en la página, el filtro deja solo los desacuerdos
    w.localStorage.clear();
    const raiz = w.document.createElement('div');
    w.document.body.appendChild(raiz);
    const v = P.montarDia(raiz, () => {});
    v.pintar(`<div class="proy-dos"><div class="proy-lista">${P.htmlListaProyectos(lista, '', undefined, [], 2).join('')}</div><div id="proy-det"></div></div>`);
    const visibles = () => [...raiz.querySelectorAll('#proyectos > .proy')].filter(f => !f.hidden).map(f => f.dataset.valor.split('/').pop());
    const clic = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    assert.deepEqual(visibles(), ['taller-b', 'taller-a'], 'en ejecución primero, y la terminada');
    clic(raiz.querySelector('.filtros-op[data-id="desacuerdo:si"]'));
    assert.deepEqual(visibles(), ['taller-a'], '«no calza con el PMO»: solo esa');
    assert.ok(raiz.querySelector('.filtros-op[data-id="desacuerdo:si"]').classList.contains('si'), 'y queda marcado');
    clic(raiz.querySelector('.filtros-op[data-id="desacuerdo:si"]'));
    assert.deepEqual(visibles(), ['taller-b', 'taller-a'], 'otro clic lo suelta');
    raiz.remove(); w.localStorage.clear();
    // cambiarlo se ve al tiro: lo que la página pone al guardar (sin releer telar)
    const decl = { valores: [{ valor: 'por partir', clase: 'preparacion' }, { valor: 'en ejecución', clase: 'curso' }, { valor: 'pausado', clase: 'pausa' },
        { valor: 'terminado', clase: 'terminada' }, { valor: 'cerrado', clase: 'terminada' }], sinonimos: { activo: 'en ejecución' } };
    const x = p('taller-c', 'Taller C');
    P.conEstadoPropio(x, 'terminado', decl, hoy);
    assert.equal(P.seccionDe(x), 'terminado');
    assert.deepEqual([x.estado, x.estado_propio.desde, x.estado_propio.calza, x.plazo.aviso, x.plazo.aviso_fuente],
        ['Terminado', hoy, false, '', 'venció hace poco'], 'terminado: no calza, y su plazo deja de avisar');
    P.conEstadoPropio(x, 'cerrado', decl, hoy);
    assert.equal(P.seccionDe(x), 'cerrado', 'cerrado es de la clase terminada, pero va con los cerrados');
    P.conEstadoPropio(x, 'activo', decl, hoy);
    assert.deepEqual([P.seccionDe(x), x.estado_propio.valor, x.estado_propio.calza, x.plazo.aviso], ['curso', 'en ejecución', true, 'venció hace poco'],
        'un sinónimo vale como el suyo; en ejecución calza con el PMO, y el plazo vuelve a avisar');
    assert.equal(P.desacuerdo(x), '', 'calza: sin marca');
    P.conEstadoPropio(x, 'pausado', decl, hoy);
    assert.equal(P.seccionDe(x), 'pausado');
    P.conEstadoPropio(x, '', decl, hoy);
    assert.deepEqual([x.estado_propio, x.estado, x.estado_completo, P.seccionDe(x), x.plazo.aviso], [null, 'Activo', 'Activo · PMO: crucero', 'curso', 'venció hace poco'],
        'sin valor, vuelve a lo de su fuente');
    // una unidad sin estado propio en su arquetipo (no trae estado_fuente) no se toca
    const sin = { ...p('taller-d', 'Taller D'), estado_fuente: undefined };
    P.conEstadoPropio(sin, 'terminado', decl, hoy);
    assert.equal(sin.estado_propio, undefined);
}

// 11. el plazo propio (telar.estado_propio): el fin que la persona escribió manda sobre el de su fuente en la columna, el
//     orden, el «venció» y el detalle; si no calza, la misma marca y el mismo filtro («el PMO dice: 23-nov»). Uno que ya
//     pasó vence por el suyo, salvo que esté terminado a mano. Sin plazo de su fuente, va uno a mano
{
    const en = (dias) => new Date(Date.now() + dias * 864e5).toISOString().slice(0, 10);
    const hoy = en(0);
    const corto = (iso) => { const [, m, d] = iso.split('-').map(Number); return `${d}-${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][m - 1]}`; };
    const fuentePlazo = { inicio: en(-40), fin: en(-3), estado: 'en-curso', etapa: 'desarrollo', avance: .5, aviso: `venció el ${corto(en(-3))}`, fuente: 'pmo:7' };
    const p = (slug, o = {}) => ({ ruta: `casa/proyectos/${slug}`, nombre: slug, arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false,
        estado: 'Activo', estado_completo: 'Activo', estado_fuente: { quien: 'el PMO', estado: 'Activo', completo: 'Activo', clase: 'curso', dice: 'desarrollo', aviso: fuentePlazo.aviso },
        plazo: { ...fuentePlazo }, plazo_fuente: { ...fuentePlazo }, ...o });
    const x = p('faro');
    assert.equal(P.cuandoDe('curso', x.plazo, '', hoy).vencido, true, 'con el del PMO, venció');
    P.conPlazoPropio(x, en(30), hoy);
    assert.deepEqual([x.plazo.fin, x.plazo.fin_fuente, x.plazo.aviso, x.plazo_propio.calza, x.plazo_propio.desde], [en(30), en(-3), '', false, hoy],
        'el suyo, más tarde: ya no venció');
    assert.equal(P.cuandoDe('curso', x.plazo, '', hoy).texto, `→ ${corto(en(30))}`);
    assert.equal(P.desacuerdo(x), `el PMO dice: ${corto(en(-3))}`, 'lo que dice el PMO, para corregirlo allá');
    assert.equal(P.seccionDe(x), 'curso');
    const l = dom(P.htmlListaProyectos([x, p('molino')], '', undefined, [], 2).join(''));
    const fila = (slug) => l.querySelector(`.proy[data-valor="casa/proyectos/${slug}"]`);
    assert.equal(fila('faro').dataset.desacuerdo, '1', 'entra en el filtro de los desacuerdos');
    assert.equal(fila('faro').dataset.plazo, en(30), 'y se ordena por el suyo');
    assert.equal(fila('faro').querySelector('.item-aviso').getAttribute('title'), `el PMO dice: ${corto(en(-3))}`);
    assert.match(fila('molino').querySelector('.cuando-p').textContent, /venció/, 'el que no tiene propio sigue con el del PMO');
    assert.ok(l.querySelector('.filtros-op[data-id="desacuerdo:si"]'));
    // uno propio que ya pasó vence por el suyo; terminado a mano, no
    P.conPlazoPropio(x, en(-10), hoy);
    assert.deepEqual([x.plazo.aviso, P.cuandoDe('curso', x.plazo, '', hoy).texto], [`venció el ${corto(en(-10))}`, `venció ${corto(en(-10))}`]);
    const decl = { valores: [{ valor: 'en ejecución', clase: 'curso' }, { valor: 'terminado', clase: 'terminada' }] };
    P.conEstadoPropio(x, 'terminado', decl, hoy);
    assert.deepEqual([x.plazo.fin, x.plazo.aviso, P.cuandoDe(P.seccionDe(x), x.plazo, '', hoy).vencido], [en(-10), '', false], 'terminado a mano: no avisa');
    assert.equal(P.desacuerdo(x), `el PMO dice: desarrollo; plazo ${corto(en(-3))}`, 'el estado y el plazo, juntos');
    // sin valor, vuelve al del PMO (y el estado terminado sigue callando su «venció»)
    P.conPlazoPropio(x, '', hoy);
    assert.deepEqual([x.plazo_propio, x.plazo.fin, x.plazo.aviso, x.plazo.aviso_fuente], [null, en(-3), '', fuentePlazo.aviso]);
    P.conEstadoPropio(x, '', decl, hoy);
    assert.deepEqual([x.plazo.fin, x.plazo.aviso], [en(-3), fuentePlazo.aviso], 'y sin nada a mano, como lo da el PMO');
    // sin plazo del PMO: uno a mano
    const y = p('huerta', { plazo: null, plazo_fuente: null });
    P.conPlazoPropio(y, en(60), hoy);
    assert.deepEqual([y.plazo.inicio, y.plazo.fin, y.plazo.fuente, y.plazo_propio.calza, P.desacuerdo(y)], [hoy, en(60), 'a mano', true, '']);
    // una unidad sin plazo propio en su arquetipo (no trae plazo_fuente) no se toca
    const z = p('aljibe', { plazo_fuente: undefined });
    P.conPlazoPropio(z, en(60), hoy);
    assert.equal(z.plazo.fin, en(-3));
    // el detalle: el plazo propio de un terminado sin «venció hace …»; sin valor, el del PMO a la vista
    const t = p('puente', { estado_propio: { valor: 'terminado', nombre: 'terminado', clase: 'terminada', desde: hoy, por: '', calza: false, fuente: 'el PMO', dice: 'desarrollo' } });
    P.conPlazoPropio(t, en(-10), hoy);
    const ed = (valor) => ({ plazo: { tipo: 'fecha', nombre: 'plazo a mano', valor, vacio: 'el del PMO', en: '{frontmatter:plazo}' } });
    let editables = ed(en(-10));
    P.WC.usar({ objeto: d => ({ direccion: d, titulo: 'x', version: 'v1', editables }), poner: () => {}, repintar: () => {} });
    const plazoEn = (q) => dom(P.htmlDetalleProyecto({ p: q, direccion: `proyecto:${q.ruta}`, campos: ['plazo'], pendientes: [], aviso: '', readme: '' }))
        .querySelector('.det-campos .campo[data-campo="plazo"]');
    assert.ok(!/venci/.test(plazoEn(t).textContent), 'terminado: su plazo, sin «venció»');
    assert.ok(plazoEn(t).matches('[data-accion="campo-editar"]'), 'y se cambia');
    editables = ed('');
    assert.match(plazoEn(p('sin')).textContent, new RegExp(`el del PMO · .* ${Number(en(-3).slice(8))} `), 'sin el propio, el del PMO');
    P.WC.usar(null);
}

// 9. las columnas que se eligen (columnas-proyecto.ts): un catálogo que comparten la lista y la tabla, las de fábrica
//    cuando no hay elección (lo de siempre), las elegidas en su orden (`[dashboard.columnas]`), cada una de su ancho y
//    cortada con «…» con el valor entero en su globo, un campo declarado que sigue siendo un campo en su celda, y la
//    grilla de la tabla con el nombre llevándose lo que sobra
{
    const en = (dias) => new Date(Date.now() + dias * 864e5).toISOString().slice(0, 10);
    const p = (slug, o = {}) => ({ ruta: `casa/proyectos/${slug}`, nombre: slug, arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false,
        estado: 'Activo', estado_completo: 'Activo', area: 'Taller', plazo: { inicio: en(-10), fin: en(30), etapa: 'desarrollo', avance: .4 }, ...o });
    const lista = [p('faro', { hilo: 'Faro de la costa', vivo: false, area: 'Un área de nombre bastante largo para cortarse' }), p('molino')];
    const decl = { proyecto: { gestor: { tipo: 'persona', nombre: 'gestor', en: '{campo:Gestor}', valores: [{ valor: 'Ana Pérez' }, { valor: 'Bruno Soto Larraín' }] },
        estado: { tipo: 'lista', nombre: 'estado a mano', en: '{frontmatter:estado}', valores: [{ valor: 'en ejecución', clase: 'curso' }] } } };
    // el catálogo: lo de siempre, lo que se puede leer de un proyecto y cada campo declarado (sin el estado ni el plazo, que
    // ya son columnas)
    const cat = P.COL.catalogo(lista, decl);
    const claves = cat.map(c => c.clave);
    for (const k of ['estado', 'responsable', 'etapa', 'inicio', 'plazo', 'area', 'aviso', 'pendientes', 'avance', 'tocado', 'hilo', 'tipo', 'campo:gestor'])
        assert.ok(claves.includes(k), `en el catálogo: ${k}`);
    assert.ok(!claves.includes('campo:estado') && !claves.includes('campo:plazo'), 'el estado y el plazo declarados son sus columnas, no otras');
    const col = (k) => cat.find(c => c.clave === k);
    assert.equal(col('campo:gestor').ancho, 'Bruno Soto Larraín'.length, 'un campo, del ancho de su valor más largo posible (su declaración)');
    assert.equal(col('area').ancho, 16, 'uno sin vocabulario, del más largo que hay, con su tope');
    assert.equal(col('plazo').ancho, 'venció 22-oct'.length);
    assert.ok(!P.COL.ofrecidas(cat, 'lista').some(c => c.clave === 'aviso'), 'el aviso no se ofrece en la lista: ahí ya es un ícono');
    assert.deepEqual(P.COL.columnasDe(cat, 'lista').map(c => c.clave), ['plazo', 'pendientes'], 'de fábrica, en la lista: el plazo y cuántos pendientes');
    assert.deepEqual(P.COL.columnasDe(cat, 'tabla').map(c => c.clave), ['estado', 'responsable', 'etapa', 'inicio', 'plazo', 'proximo', 'area', 'aviso', 'pendientes'],
        'y en la tabla, las de siempre y lo próximo');
    assert.deepEqual(P.COL.columnasDe(cat, 'lista', ['hilo', 'ya-no-hay', 'aviso', 'plazo']).map(c => c.clave), ['hilo', 'plazo'],
        'las elegidas, en su orden, sin las que este catálogo no tiene');
    // un campo `referencia` (el programa de cada uno): su columna, con su nombre y del ancho del nombre más largo
    const conProg = P.COL.catalogo(lista, { proyecto: { programa: { tipo: 'referencia', nombre: 'programa', vacio: 'sin programa',
        valores: [{ valor: 'huerta', nombre: 'Huerta comunitaria' }, { valor: 'riego', nombre: 'Riego' }] } } });
    const colProg = conProg.find(c => c.clave === 'campo:programa');
    assert.ok(colProg && colProg.nombre === 'programa' && colProg.marca, 'el programa, una columna que se cambia en su celda');
    assert.equal(colProg.ancho, 'Huerta comunitaria'.length, 'del ancho del nombre más largo, no de su clave');
    assert.ok(P.COL.ofrecidas(conProg, 'lista').includes(colProg) && P.COL.ofrecidas(conProg, 'tabla').includes(colProg), 'en el menú de las dos vistas');
    // un código (un campo de texto que su declaración pone antes del nombre, `columna: antes`): de fábrica, antes del
    // nombre; del ancho del más largo que hay; sin código, la celda en blanco y alineada
    {
        const conCod = [p('faro', { valores: { codigo: 'AFPC3' } }), p('molino', { valores: { codigo: '' } })];
        const declCod = { proyecto: { codigo: { tipo: 'texto', nombre: 'código', en: '{campo:Código}', columna: 'antes', largo: 200 } } };
        const catCod = P.COL.catalogo(conCod, declCod);
        assert.equal(catCod.find(c => c.clave === 'campo:codigo').ancho, 'AFPC3'.length, 'del ancho del código más largo, no del que podría tener');
        assert.deepEqual(P.COL.deFabrica(catCod, 'lista'), ['campo:codigo', 'nombre', 'plazo', 'pendientes'], 'de fábrica, antes del nombre');
        assert.deepEqual(P.COL.partir(catCod, 'lista').antes.map(c => c.clave), ['campo:codigo']);
        assert.deepEqual(P.COL.partir(catCod, 'lista', ['plazo', 'campo:codigo']).antes, [], 'una lista sin el nombre: el nombre primero, como siempre');
        assert.deepEqual(P.COL.ordenDe(catCod, 'tabla', ['estado', 'nombre', 'campo:codigo', 'nombre']), ['estado', 'nombre', 'campo:codigo'],
            'el nombre una vez, donde se puso');
        const vacios = [];
        const celdaCod = (q, k, vacio) => { if (k !== 'codigo') return null; if (vacio !== undefined && !q.valores.codigo) vacios.push(q.ruta);
            return `<span class="celda" data-campo="codigo">${q.valores.codigo || vacio}</span>`; };
        const hl = dom(P.htmlListaProyectos(conCod, '', undefined, [], 2, false, { campo: celdaCod }, { declaraciones: declCod }).join(''));
        const faroCod = hl.querySelector('[data-valor="casa/proyectos/faro"]');
        const antesDe = faroCod.querySelector('.item-texto .proy-antes .col-p[data-col="campo:codigo"]');
        assert.ok(antesDe && antesDe.textContent === 'AFPC3', 'el código, al comienzo del texto');
        assert.ok(antesDe.compareDocumentPosition(faroCod.querySelector('.item-titulo')) & 4, 'antes del nombre');
        assert.ok(!antesDe.classList.contains('cede'), 'y no cede: se lee con el nombre');
        assert.equal(antesDe.getAttribute('style'), 'width: calc(5ch + var(--celda-marca))', 'del mismo ancho en todas, para que se alineen');
        assert.deepEqual(vacios, ['casa/proyectos/molino'], 'sin código, la celda en blanco');
        assert.deepEqual([...faroCod.querySelectorAll('.item-meta > .col-p')].map(c => c.dataset.col), ['plazo', 'pendientes'], 'y después, las de siempre');
        const tc = dom(P.htmlListaProyectos(conCod, '', undefined, [], 2, true, { campo: celdaCod }, { declaraciones: declCod, elegidas: { proyectos_tabla: ['campo:codigo', 'nombre', 'plazo'] } }).join(''));
        assert.deepEqual([...tc.querySelectorAll('#proyectos > .proy-cols > span')].map(c => (c.querySelector('.enc-nombre') ?? c).textContent), ['', 'código', 'proyecto', 'plazo', ''],
            'en la tabla, su columna antes del proyecto');
        const filaT = tc.querySelector('.proy[data-valor="casa/proyectos/faro"]');
        assert.deepEqual([...filaT.children].map(c => c.dataset.col ?? c.className.split(' ')[0]), ['at', 'campo:codigo', 'que', 'plazo', 'menu-fila']);
        assert.match(tc.querySelector('#proyectos').getAttribute('style'), /var\(--item-ranura\)\) fit-content\(calc\(5ch \+ var\(--celda-marca\)\)\) minmax/,
            'y en la grilla, antes del nombre, del ancho de lo más largo que dice: su nombre («código», 6) no la ensancha');
    }
    // la lista con una columna quitada (cuántos pendientes) y dos agregadas (el área, cortada, y el gestor, que se cambia)
    const celdaGestor = (q, k) => (k === 'gestor' && q.ruta.endsWith('faro') ? `<span class="celda editable" data-accion="campo-editar" data-campo="gestor" title="gestor: se cambia">Ana</span>` : null);
    const o = { elegidas: { proyectos: ['campo:gestor', 'plazo', 'area'] }, declaraciones: decl };
    const h = dom(P.htmlListaProyectos(lista, '', new Map([['casa/proyectos/faro', 3]]), [], 2, false, { campo: celdaGestor }, o).join(''));
    const faro = h.querySelector('[data-valor="casa/proyectos/faro"]');
    assert.deepEqual([...faro.querySelectorAll('.item-meta > .col-p')].map(c => c.dataset.col), ['campo:gestor', 'plazo', 'area'], 'en la meta, las elegidas en su orden');
    assert.ok(!faro.querySelector('.tareas-p'), 'la que se quitó no está');
    assert.equal(faro.querySelector('.col-p[data-col="campo:gestor"] .celda[data-accion="campo-editar"]')?.textContent, 'Ana', 'un campo sigue siendo un campo');
    assert.ok(!faro.querySelector('.col-p[data-col="campo:gestor"]').hasAttribute('title'), 'y su globo es el del campo');
    assert.match(faro.querySelector('.col-p[data-col="campo:gestor"]').getAttribute('style'), /width: calc\(18ch \+ var\(--celda-marca\)\)/, 'con el lugar de su marca');
    assert.ok(faro.querySelector('.col-p.area-p').classList.contains('cede') && !faro.querySelector('.col-p.cuando-p').classList.contains('cede'),
        'en la lista angosta, todas ceden antes que el plazo');
    const area = faro.querySelector('.col-p.area-p');
    assert.equal(area.getAttribute('style'), 'width: 16ch', 'cada una de su ancho');
    assert.equal(area.title, 'Un área de nombre bastante largo para cortarse', 'lo que no cabe, entero en su globo');
    assert.equal(h.querySelector('[data-valor="casa/proyectos/molino"] .col-p[data-col="campo:gestor"]').textContent, '', 'uno sin ese campo, vacío');
    // el plazo, en la lista, se lee como siempre aunque se pueda cambiar (se cambia en la tabla y en el detalle)
    const conPlazo = dom(P.htmlListaProyectos(lista, '', undefined, [], 2, false, { plazo: () => '<span class="celda editable">x</span>' }).join(''));
    assert.ok(!conPlazo.querySelector('.cuando-p .celda') && conPlazo.querySelector('.cuando-p').getAttribute('style') === 'width: 13ch', 'el plazo de la lista, como siempre');
    // ninguna: sin meta
    const nada = dom(P.htmlListaProyectos(lista, '', undefined, [], 2, false, {}, { elegidas: { proyectos: [] } }).join(''));
    assert.ok(!nada.querySelector('.item-meta'), 'sin columnas, solo el nombre');
    // la tabla con las suyas: sus nombres (que ordenan si su columna ordena), la grilla con el nombre llevándose lo que sobra
    const t = dom(P.htmlListaProyectos(lista, '', undefined, [], 2, true, {}, { elegidas: { proyectos_tabla: ['hilo', 'plazo'] }, declaraciones: decl }).join(''));
    const cab = [...t.querySelectorAll('#proyectos > .proy-cols > span')];
    assert.deepEqual(cab.map(c => (c.querySelector('.enc-nombre') ?? c).textContent), ['', 'proyecto', 'hilo', 'plazo', ''], 'la cabecera: la fase, el nombre, las elegidas y el ⋯');
    assert.equal(t.querySelector('.proy-cols .cuando-p').dataset.ordenP, 'plazo', 'el plazo ordena');
    assert.ok(!t.querySelector('.proy-cols .hilo-p').dataset.ordenP, 'el hilo, no');
    assert.equal(t.querySelector('#proyectos').getAttribute('style'),
        'grid-template-columns: calc(var(--item-pad-x) + var(--item-ranura)) minmax(24ch, 1fr) fit-content(16ch) fit-content(13ch) calc(var(--item-ranura) + var(--item-pad-x))',
        'la grilla: el nombre se lleva lo que sobra, cada columna lo de su valor más largo, con su tope');
    const ft = t.querySelector('[data-valor="casa/proyectos/faro"]');
    assert.deepEqual([...ft.children].map(c => c.className.split(' ')[0] === 'col-p' ? c.dataset.col : c.className.split(' ')[0]), ['at', 'que', 'hilo', 'plazo', 'menu-fila']);
    assert.ok(ft.querySelector('.hilo-p').classList.contains('tenue') && /dormido/.test(ft.querySelector('.hilo-p').title), 'un hilo dormido, tenue');
    // en el CSS: lo que no cabe en una celda, cortado; y en la lista angosta, las elegidas ceden con cuántos pendientes
    assert.match(css, /\.proy-dos\.extendida :is\(\.proy, \.proy-cols\) > \.col-p \{[^}]*text-overflow: ellipsis/);
    assert.match(css, /\.proy-lista \.item \.col-p \{[^}]*text-overflow: ellipsis/);
    assert.ok(reglas(css).some(r => r.contenedor.includes('52ch') && r.cabeza.includes('.col-p.cede')), 'las elegidas ceden antes que el plazo');
}

// 11. las columnas de las otras subvistas, comercial (los negocios) e interno (las iniciativas): cada una su catálogo
//     (lo común y lo suyo) y su clave en `[dashboard.columnas]`; de fábrica, como siempre (lo de antes del nombre de su
//     declaración no cuenta); una agregada, de su ancho y cortada; un campo, un campo; y el estado de una iniciativa en
//     palabras, que un clic cambia como su círculo
{
    assert.deepEqual([P.COL.LISTA_DE.comercial, P.COL.LISTA_DE.interno], ['comercial', 'interno'], 'cada subvista, su clave');
    const decl = { deal: { codigo: { tipo: 'texto', nombre: 'código', en: '{campo:Código}', columna: 'antes', largo: 20 } } };
    const n = (slug, filas, o = {}) => ({ ruta: `casa/negocios/${slug}`, nombre: `Cliente ${slug} · Venta`, cliente: `Cliente ${slug}`, interno: false,
        arquetipo: 'deal', estado: 'Negociación', estado_completo: 'Negociación', modificado: '2026-11-20T10:00:00Z', hilo: '', vivo: false,
        ...filas ? { filas } : {}, ...o });
    const negs = [n('a', { monto: '4.780 CLF', etapa: 'En iteración y negociación', 'estado en el crm': 'abierto', creado: '2026-11-19',
        'dueno comercial': 'Ana Pérez' }, { valores: { codigo: 'N-01' } }), n('b', { monto: 'sin monto cargado' }), n('c')];
    assert.deepEqual(negs.map(P.montoDe), [{ monto: '4.780', moneda: 'CLF' }, { monto: '', moneda: '' }, { monto: '', moneda: '' }], 'el monto y su moneda, de su fila');
    assert.deepEqual(P.montoDe(n('d', { monto: 'UF 990' })), { monto: '990', moneda: 'UF' }, 'la moneda también adelante');
    const cat = P.catalogoNegocios(negs, decl);
    const claves = cat.map(c => c.clave);
    for (const k of ['tocado', 'pendientes', 'etapa', 'monto', 'moneda', 'probabilidad', 'dueno', 'actividad', 'cierre', 'crm', 'creado', 'plazo', 'hilo', 'tipo', 'campo:codigo'])
        assert.ok(claves.includes(k), `comercial: ${k}`);
    assert.ok(!claves.includes('organizacion') && !claves.includes('perdida'), 'lo del CRM que ninguno trae, no se ofrece');
    assert.equal(claves.filter(k => k === 'tocado').length, 1, 'cuándo se tocó, una vez: la de siempre');
    assert.deepEqual(P.COL.deFabrica(cat, 'comercial'), ['nombre', 'tocado', 'pendientes'], 'de fábrica, como siempre: nada antes del nombre');
    const h = dom(P.htmlNegocios(negs, '', new Map([['casa/negocios/a', 2]]), { elegidas: ['campo:codigo', 'nombre', 'monto', 'moneda', 'dueno', 'pendientes'],
        declaraciones: decl, celdas: { campo: (q, k) => (k === 'codigo' ? `<span class="celda" data-campo="codigo">${q.valores?.codigo ?? ''}</span>` : null) } }).join(''));
    const a = h.querySelector('[data-valor="casa/negocios/a"]');
    assert.deepEqual([...a.querySelectorAll('.item-meta > span')].map(c => c.dataset.col ?? c.className), ['monto', 'moneda', 'dueno', 'tareas-p'],
        'las elegidas en su orden, y la de siempre con su envoltorio de siempre');
    assert.equal(a.querySelector('[data-col="monto"]').textContent, '4.780');
    assert.equal(a.querySelector('[data-col="monto"]').getAttribute('style'), 'width: 5ch', 'cada una de su ancho');
    assert.ok(a.querySelector('[data-col="monto"]').classList.contains('cede'), 'y cede antes que el nombre');
    assert.equal(a.querySelector('[data-col="dueno"]').textContent, 'Ana Pérez', 'el dueño, de su ficha');
    assert.ok(!a.querySelector('.cuando-p'), 'la que se quitó no está');
    const cod = a.querySelector('.item-texto .proy-antes [data-col="campo:codigo"] .celda');
    assert.equal(cod?.textContent, 'N-01', 'el código, antes del nombre, y un campo que se cambia');
    assert.ok(a.querySelector('.proy-antes').compareDocumentPosition(a.querySelector('.item-titulo')) & 4, 'antes del nombre');
    assert.ok(a.querySelector('.item-texto').textContent.indexOf('N-01') < a.querySelector('.item-texto').textContent.indexOf('Cliente a'), 'y antes del cliente');
    assert.ok(!dom(P.htmlNegocios(negs, '', undefined, { elegidas: [] }).join('')).querySelector('.item-meta'), 'ninguna: solo el nombre');

    // interno: lo suyo (quién la lleva, su estado en palabras, su programa, lo próximo por decidir, su peso) y lo común
    const voc = P.vocabularioDe({ estados: ['idea', 'en curso', 'pausada', 'terminada'] });
    const i = (slug, fm, o = {}) => ({ ruta: `casa/ini/${slug}`, nombre: slug, arquetipo: 'iniciativa', modificado: null, hilo: '', vivo: false, frontmatter: fm, ...o });
    const inis = [i('club', { estado: 'en curso', peso: 'alto' }), i('canales', { programa: 'club', dueno: 'Ana', estado: 'en curso', proxima_decision: '¿abrimos en marzo?', peso: 'medio' })];
    const declI = { iniciativa: { dueno: { tipo: 'persona', nombre: 'dueño' }, codigo: { tipo: 'texto', nombre: 'código', columna: 'antes' } } };
    const catI = P.catalogoIniciativas(inis, 'programa', { voc, declaraciones: declI });
    const clavesI = catI.map(c => c.clave);
    for (const k of ['plazo', 'dueno', 'pendientes', 'estado', 'programa', 'proxima', 'peso', 'tocado', 'hilo', 'tipo', 'campo:codigo'])
        assert.ok(clavesI.includes(k), `interno: ${k}`);
    assert.ok(!clavesI.includes('campo:dueno'), 'quién la lleva, una vez: «dueño», que ya se cambia en su celda');
    assert.deepEqual(P.COL.deFabrica(catI, 'interno'), ['nombre', 'plazo', 'dueno', 'pendientes'], 'de fábrica, como siempre');
    // el programa: si su perfil lo declara, es ese campo (se cambia aquí); si no, uno que solo se lee
    const declP = { iniciativa: { programa: { tipo: 'referencia', nombre: 'programa', valores: [{ valor: 'club', nombre: 'Club' }] } } };
    const catP = P.catalogoIniciativas(inis, 'programa', { voc, declaraciones: declP }).map(c => c.clave);
    assert.ok(catP.includes('campo:programa') && !catP.includes('programa'), 'el programa declarado es su campo, no otra columna');
    const hi = dom(P.htmlIniciativas(inis, 'programa', { voc, elegidas: ['nombre', 'estado', 'programa', 'proxima', 'peso'], declaraciones: declI }));
    const canales = hi.querySelector('[data-valor="casa/ini/canales"]');
    assert.deepEqual([...canales.querySelectorAll('.item-meta > .col-p')].map(c => c.dataset.col), ['estado', 'programa', 'proxima', 'peso'], 'las elegidas');
    const est = canales.querySelector('[data-col="estado"] .ini-estado[data-accion="ini-estado"]');
    assert.ok(est && est.dataset.valor === 'casa/ini/canales' && /en curso/.test(est.textContent), 'el estado en palabras, que un clic cambia');
    assert.equal(canales.querySelector('[data-col="programa"]').textContent, 'club', 'su programa, el de su sección');
    assert.equal(canales.querySelector('[data-col="proxima"]').textContent, '¿abrimos en marzo?');
    assert.equal(canales.querySelector('[data-col="peso"]').textContent, 'medio');
    assert.ok(hi.querySelector('[data-id="ini:club"]') || hi.querySelector('[data-sec="ini:club"]'), 'y sigue agrupada por programa');
    assert.ok(!canales.querySelector('.dueno-i, .tareas-p'), 'las que se quitaron no están');
}

// 12. lo que viene, en la tabla de clientes (`proximos` de cada proyecto, de `telar fechas`): la próxima reunión, la
//     próxima clase con quién la dicta, y lo próximo (la clase en una capacitación, la reunión si no); cuándo, en relativo,
//     con el título en el globo; y su orden
{
    const en = (dias) => { const d = new Date(Date.now() + dias * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const hoy = en(0);
    assert.deepEqual([P.COL.cuandoViene(hoy, '10:30', hoy), P.COL.cuandoViene(en(1), '10:30', hoy), P.COL.cuandoViene(en(12), '', hoy)],
        ['hoy 10:30', 'mañana 10:30', 'en 12d']);
    assert.match(P.COL.cuandoViene(en(3), '09:00', hoy), /^(dom|lun|mar|mié|jue|vie|sáb) \d{1,2}$/, 'esta semana, el día');
    const p = (slug, proximos) => ({ ruta: `casa/proyectos/${slug}`, nombre: slug, arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false,
        estado: 'Activo', estado_completo: 'Activo', plazo: { inicio: en(-10), fin: en(30), etapa: 'desarrollo' }, ...proximos ? { proximos } : {} });
    const lista = [
        p('curso', { clase: { inicio: en(1), hora: '11:00', titulo: 'Curso de prueba · 3 de 8', responsable: 'Ana Pérez' },
            reunion: { inicio: en(0), hora: '', titulo: 'Kickoff', responsable: '' } }),
        p('asesoria', { reunion: { inicio: en(12), hora: '', titulo: 'Presentación de resultados ([guion](guion.md))', responsable: 'Bruno' } }),
        p('nada')];
    const t = dom(P.htmlListaProyectos(lista, '', undefined, [], 3, true).join(''));
    assert.ok(t.querySelector('.proy-cols [data-orden-p="proximo"]'), 'en la tabla, de fábrica, y su nombre ordena');
    const celda = (slug, k) => t.querySelector(`[data-valor="casa/proyectos/${slug}"] [data-col="${k}"]`);
    assert.equal(celda('curso', 'proximo').textContent, 'mañana 11:00 · Ana', 'en una capacitación, la clase y quién la dicta');
    assert.match(celda('curso', 'proximo').title, /próxima clase: Curso de prueba · 3 de 8\n.*\nla dicta: Ana Pérez/, 'el título y quién, en su globo');
    assert.equal(celda('asesoria', 'proximo').textContent, 'en 12d', 'si no, la reunión');
    assert.equal(celda('nada', 'proximo').textContent, '', 'sin nada que venga, vacía');
    assert.equal(t.querySelector('[data-valor="casa/proyectos/curso"]').dataset.proximo, `${en(1)}T11:00`, 'lo que ordena: su día y su hora');
    assert.equal(t.querySelector('[data-valor="casa/proyectos/curso"]').dataset.reunion, `${en(0)}T99`, 'sin hora, al final de su día');
    const dos = dom(P.htmlListaProyectos(lista, '', undefined, [], 3, true, {}, { elegidas: { proyectos_tabla: ['reunion', 'clase'] } }).join(''));
    const de = (slug, k) => dos.querySelector(`[data-valor="casa/proyectos/${slug}"] [data-col="${k}"]`).textContent;
    assert.deepEqual([de('curso', 'reunion'), de('curso', 'clase'), de('asesoria', 'clase')], ['hoy', 'mañana 11:00 · Ana', ''], 'o cada una en su columna');
    // en la lista, no de fábrica pero en el menú
    assert.ok(!dom(P.htmlListaProyectos(lista, '', undefined, [], 3, false).join('')).querySelector('[data-col="proximo"]'), 'en la lista, no de fábrica');
    assert.ok(P.COL.ofrecidas(P.COL.catalogo(lista), 'lista').some(c => c.clave === 'proximo'), 'pero en su menú');
}

// 10. el pie de la pantalla con uno elegido (pie-elegido.ts, el mismo de «tareas»): sus acciones (abrir su README, ir a
//     su hilo, consolidar, el ⋯) y debajo la barra de mensaje, que la pantalla da ya dibujada con la dirección de la
//     unidad. Va fuera del detalle, de borde a borde, pegado abajo; sin elegido, no hay pie
{
    const p = { ruta: 'casa/proyectos/faro', nombre: 'Faro', arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false, estado: 'Activo', estado_completo: 'Activo' };
    const barra = '<div class="mensaje" data-mensaje="proyecto:casa/proyectos/faro"><div class="mensaje-fila"></div></div>';
    const det = { p, pendientes: [], aviso: '', readme: '', mensaje: barra };
    assert.ok(!dom(P.htmlDetalleProyecto(det)).querySelector('.mensaje, .casillas'), 'ni la barra ni las acciones en el detalle');
    const pie = dom(P.htmlPieProyecto(det)).firstElementChild;
    assert.ok(pie.matches('.pie-elegido'), 'el pie de lo elegido, el de «tareas»');
    assert.ok(pie.firstElementChild.matches('.pie-acciones') && pie.lastElementChild.dataset.mensaje === 'proyecto:casa/proyectos/faro',
        'arriba las acciones, abajo la barra con su dirección');
    assert.deepEqual([...pie.querySelectorAll('.casilla')].map(c => [c.dataset.accion, c.dataset.valor]),
        [['proy-pie', 'readme'], ['proy-pie', 'hilo'], ['proy-pie', 'consolidar'], ['proy-pie', 'menu']], 'su README, su hilo, consolidar y el ⋯');
    assert.match(pie.querySelector('.casilla[data-valor="hilo"]').title, /^abrir con el agente/, 'sin hilo, abrírselo con el agente');
    assert.equal(P.htmlPieProyecto(undefined), '', 'sin elegido, sin pie');
    assert.match(css, /#proy-pie:has\(\.pie-elegido\) \{[^}]*position: sticky; bottom: 0;/, 'pegado abajo de la pantalla');
    assert.ok(css.includes('.proy-dos.extendida ~ #proy-pie { display: none; }'), 'en la tabla, sin pie');
    // debajo de la barra, un hueco del alto de una fila (y el área segura del teléfono), que la grilla y el detalle restan
    const dia = readFileSync(path.join(aqui, '..', 'media', 'css', 'dia.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.match(dia, /--pie-hueco: calc\(var\(--item-alto\) \* 1em \+ env\(safe-area-inset-bottom/, 'el hueco: una fila, más el área segura');
    assert.match(dia, /\.pie-elegido::after \{[^}]*height: var\(--pie-hueco\)/, 'debajo de la barra de mensaje');
    assert.match(css, /#dia:has\(#proy-pie \.pie-elegido\) #proy-det \{ max-height: calc\([^}]*var\(--pie-hueco\)/, 'el detalle termina encima del pie');
    assert.ok(reglas(css).some(r => r.contenedor.includes('780px') && r.cabeza.includes('.proy-dos:not(.viendo-detalle) ~ #proy-pie')),
        'en una columna, el pie es de la pantalla del detalle: en la lista no va');
    // la de verdad (web/mensaje.ts), por la dirección de la unidad: de ella sale su contexto (telar actuar)
    const real = dom(P.barraMensaje({ direccion: 'proyecto:casa/proyectos/faro', sobre: 'Faro' }));
    assert.equal(real.querySelector('.mensaje')?.dataset.mensaje, 'proyecto:casa/proyectos/faro');
    assert.match(real.querySelector('.mensaje-campo')?.getAttribute('placeholder') ?? '', /sobre Faro/);
}

// 20. los encabezados (componentes/encabezado.ts): en las cuatro listas, una fila con los nombres de sus columnas,
//     alineada con sus celdas (sus clases y su ancho), que no ensancha ninguna: lo que no cabe se corta o va su ícono; el
//     nombre entero, en el globo; donde la columna ordena, un clic ordena (`data-orden-p`)
{
    const p = (slug, nombre, o = {}) => ({ ruta: `casa/proyectos/${slug}`, nombre, arquetipo: 'proyecto', modificado: null, hilo: 'Faro', vivo: true,
        estado: 'Activo', estado_completo: 'Activo', plazo: { inicio: '2026-10-01', fin: '2026-12-20', etapa: 'Desarrollo', avance: .5 }, ...o });
    const lista = [p('faro', 'Faro'), p('molino', 'Molino', { valores: { codigo: 'MOL' } })];
    const declCod = { proyecto: { codigo: { tipo: 'texto', nombre: 'código', en: '{campo:Código}', columna: 'antes', largo: 200 } } };
    const celdaCod = (q, k, vacio) => (k === 'codigo' ? `<span class="celda" data-campo="codigo">${q.valores?.codigo || (vacio ?? '')}</span>` : null);
    // la lista: un ítem arriba, con las ranuras de sus filas, el código antes del nombre y las columnas en la meta
    const h = dom(P.htmlListaProyectos(lista, '', new Map([['casa/proyectos/faro', 2]]), [], 2, false, { campo: celdaCod },
        { declaraciones: declCod, elegidas: { proyectos: ['campo:codigo', 'nombre', 'plazo', 'pendientes', 'hilo', 'avance'] } }).join(''));
    const enc = h.querySelector('#proyectos > .encabezado:first-child');
    assert.ok(enc && enc.classList.contains('item') && enc.classList.contains('encabezado-item'), 'arriba, un ítem de encabezado');
    assert.ok(!enc.dataset.accion, 'que no elige nada');
    assert.equal(enc.querySelectorAll('.item-inicio > .item-ranura').length, 2, 'con las ranuras de sus filas, vacías');
    const fila = h.querySelector('.proy[data-valor="casa/proyectos/faro"]');
    const meta = (x) => [...x.querySelectorAll('.item-meta > span')];
    assert.deepEqual(meta(enc).map(c => c.dataset.col), meta(fila).map(c => c.dataset.col), 'las mismas columnas que sus filas, en su orden');
    for (const [c, f] of meta(enc).map((c, i) => [c, meta(fila)[i]])) {
        assert.equal(c.getAttribute('style'), f.getAttribute('style'), `${c.dataset.col}: del ancho de sus celdas`);
        assert.deepEqual([...f.classList].filter(k => c.classList.contains(k)), [...f.classList].filter(k => !['tenue', 'tono-atencion'].includes(k)),
            `${c.dataset.col}: con sus clases (cede con ellas)`);
    }
    const antesE = enc.querySelector('.item-texto .proy-antes [data-col="campo:codigo"]');
    assert.ok(antesE && antesE.getAttribute('style') === fila.querySelector('.proy-antes [data-col="campo:codigo"]').getAttribute('style'), 'el del código, antes del nombre, de su ancho');
    assert.equal(enc.querySelector('.item-titulo .enc-celda').textContent, 'proyecto', 'y el del nombre, donde empieza el de las filas');
    // lo que no cabe: «tareas» en 3 letras va con su ícono; «avance» en 4, sin ícono obvio, se corta
    const tareas = enc.querySelector('[data-col="pendientes"]');
    assert.ok(tareas.classList.contains('con-icono') && tareas.querySelector('.enc-icono').textContent === P.I.lista, 'tareas: su ícono');
    assert.equal(tareas.querySelector('.enc-nombre').textContent, 'tareas', 'y su nombre, escondido, para medirlo en la página');
    const avance = enc.querySelector('[data-col="avance"]');
    assert.ok(!avance.querySelector('.i') && avance.textContent === 'avance', 'avance: la palabra, que el CSS corta con «…»');
    assert.ok(!enc.querySelector('[data-col="hilo"]').classList.contains('con-icono'), 'hilo cabe: la palabra');
    assert.match(tareas.title, /^tareas\ncuántos pendientes/, 'el globo: el nombre entero y lo que dice la columna');
    // ordena donde la columna ordena
    assert.equal(enc.querySelector('[data-col="plazo"]').dataset.ordenP, 'plazo');
    assert.equal(enc.querySelector('[data-col="nombre"]').dataset.ordenP, 'nombre');
    assert.ok(!enc.querySelector('[data-col="hilo"]').dataset.ordenP && !enc.querySelector('[data-col="avance"]').dataset.ordenP, 'las que no ordenan, no');
    assert.match(enc.querySelector('[data-col="plazo"]').title, /clic: ordenar por la fecha que se ve/);
    // la tabla: una fila de su grilla, sin anchos propios (los pone la grilla, que su nombre no agranda)
    const t = dom(P.htmlListaProyectos(lista, '', undefined, [], 2, true, {}, { elegidas: { proyectos_tabla: ['responsable', 'estado', 'pendientes'] } }).join(''));
    const et = t.querySelector('#proyectos > .encabezado.encabezado-grilla.proy-cols');
    assert.ok(et && ![...et.querySelectorAll('.enc-celda')].some(c => c.hasAttribute('style')), 'la tabla: una fila de su grilla');
    assert.ok(et.querySelector('[data-col="responsable"]').classList.contains('con-icono'), 'responsable, en 8 letras: su ícono, la persona');
    assert.match(t.querySelector('#proyectos').getAttribute('style'), /minmax\(24ch, 1fr\) fit-content\(8ch\) fit-content\(12ch\) fit-content\(3ch\)/,
        'y la grilla, de lo que dicen sus celdas: «responsable» no la ensancha');
    assert.match(readFileSync(path.join(aqui, '..', 'media', 'css', 'encabezado.css'), 'utf8'), /\.encabezado-grilla \{[^}]*contain: inline-size/s,
        'su nombre no cuenta al medir la columna');
    // comercial: cuándo se tocó y los pendientes ordenan como su orden de la barra (plazo, pend); el plazo, no
    const neg = (slug) => ({ ruta: `casa/negocios/${slug}`, nombre: `Cliente ${slug} · Venta`, cliente: `Cliente ${slug}`, interno: false, arquetipo: 'deal',
        estado: 'Negociación', estado_completo: 'Negociación', modificado: '2026-11-20T10:00:00Z', hilo: '', vivo: false });
    const hn = dom(P.htmlNegocios([neg('a'), neg('b')], '', undefined, { elegidas: ['nombre', 'tocado', 'pendientes', 'plazo'] }).join(''));
    const en = hn.querySelector('#proyectos > .encabezado:first-child');
    assert.equal(en.querySelectorAll('.item-ranura').length, 1, 'comercial: la ranura de su etapa');
    assert.deepEqual(meta(en).map(c => [c.dataset.col, c.dataset.ordenP ?? '']), [['tocado', 'plazo'], ['pendientes', 'pend'], ['plazo', '']]);
    assert.deepEqual(meta(en).map(c => c.className.split(' ')[1]), meta(hn.querySelector('.proy')).map(c => c.className.split(' ')[0]),
        'con la clase de siempre de las suyas (su ancho, en proyectos.css)');
    assert.equal(en.querySelector('[data-col="nombre"]').textContent, 'negocio');
    // interno: ninguna ordena; el plazo, solo si alguna lo tiene aquí (y las que no, dejan su lugar)
    const ini = (slug, o = {}) => ({ ruta: `casa/iniciativas/${slug}`, nombre: slug, arquetipo: 'iniciativa', modificado: null, hilo: '', vivo: false,
        frontmatter: { estado: 'en curso', dueno: 'Ana' }, ...o });
    const hi = dom(P.htmlIniciativas([ini('a'), ini('b')], 'programa', {}));
    const ei = hi.querySelector('#iniciativas > .encabezado:first-child');
    assert.deepEqual(meta(ei).map(c => c.dataset.col), ['dueno', 'pendientes'], 'interno, de fábrica: sin plazo si ninguna lo tiene aquí');
    assert.ok(!ei.querySelector('[data-orden-p]'), 'y nada ordena: van por grupo');
    assert.equal(ei.querySelectorAll('.item-ranura').length, 2);
    const plazoA = { plazo: (q) => (q.ruta.endsWith('/a') ? '<span class="celda">1-dic</span>' : null) };
    const hi2 = dom(P.htmlIniciativas([ini('a'), ini('b')], 'programa', { celdas: plazoA }));
    assert.deepEqual(meta(hi2.querySelector('.encabezado')).map(c => c.dataset.col), ['plazo', 'dueno', 'pendientes'], 'con alguna, su plazo');
    assert.equal(hi2.querySelector('[data-valor="casa/iniciativas/b"] .item-meta > .plazo-i')?.textContent, '', 'y la que no lo tiene deja su lugar');
    // en la página: lo que ordena va en el color del orden puesto, y su globo dice que otro clic vuelve
    const ce = readFileSync(path.join(aqui, '..', 'media', 'css', 'encabezado.css'), 'utf8');
    assert.match(ce, /&\.si \{ color: var\(--titulo\); \}/, 'la que rige, en el color del orden (el de orden.css)');
    assert.match(readFileSync(path.join(src, 'vistas', 'dashboard', 'vista.ts'), 'utf8'), /\.encabezado \[data-orden-p\]/, 'la página marca la que rige');
}

// 21. el globo de la casa (web/globo.ts): lo que tiene `title` lo muestra al pasar el mouse, al instante, aunque se haya
//     pintado después; mientras el mouse está encima, el atributo se guarda (el navegador no muestra el suyo) y `.title`
//     sigue leyendo y escribiendo lo de siempre; al salir, o con un clic, vuelve. Va al final: cambia `.title` de todo
{
    const G = require(salida.replace(/proyectos\.cjs$/, 'globo.cjs'));
    const globo = G.montar(w.document);
    const caja = w.document.createElement('div');
    caja.innerHTML = '<div id="g-fila" title="la fila"><span id="g-celda" title="la celda">x</span><span id="g-sin">y</span><span id="g-calla" title="">z</span></div><span id="g-otra" title="otra">o</span>';
    w.document.body.appendChild(caja);
    const $ = (id) => w.document.getElementById(id);
    const pasar = (el) => el.dispatchEvent(new w.MouseEvent('mouseover', { bubbles: true, clientX: 10, clientY: 10 }));
    pasar($('g-celda'));
    assert.ok(!globo.hidden && globo.textContent === 'la celda', 'al instante, el del más cercano');
    assert.ok(!$('g-celda').hasAttribute('title') && !$('g-fila').hasAttribute('title'), 'su title y el de lo que lo contiene, guardados: el navegador no muestra el suyo');
    assert.equal($('g-celda').title, 'la celda', '.title lee lo guardado');
    $('g-celda').title = 'la celda, cambiada';
    assert.equal(globo.textContent, 'la celda, cambiada', 'y escribirlo cambia el globo');
    pasar($('g-sin'));
    assert.equal(globo.textContent, 'la fila', 'sin title propio, el de lo que lo contiene');
    assert.equal($('g-celda').getAttribute('title'), 'la celda, cambiada', 'el que quedó fuera, de vuelta');
    pasar($('g-calla'));
    assert.ok(globo.hidden, 'un title vacío calla el de afuera, como en el navegador');
    // lo que se pinta después: se lee al pasar, no al pintar
    const nuevo = w.document.createElement('span'); nuevo.title = 'pintado después'; caja.appendChild(nuevo);
    pasar(nuevo);
    assert.equal(globo.textContent, 'pintado después');
    pasar($('g-otra'));
    assert.ok(['g-fila', 'g-celda'].every(id => $(id).hasAttribute('title')) && nuevo.getAttribute('title') === 'pintado después', 'al irse, todos de vuelta');
    w.document.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    assert.ok(globo.hidden && $('g-otra').getAttribute('title') === 'otra', 'un clic: el globo se va y el title vuelve antes de lo que haga el clic');
    caja.remove();
}

console.log('proyectos: ok');
