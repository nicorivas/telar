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
    "export { htmlNegocios, etapaNegocio, catalogoNegocios, montoDe, filtrosNegocios } from './vistas/dashboard/negocios';",
    "export { htmlDetalleProyecto, htmlPieProyecto, verReadme } from './vistas/dashboard/proyectos';",
    "export { fueraDeLaBarra } from './componentes/pantalla';",
    "export { montarDia } from './vistas/dashboard/vista';",
    "export { I, ETAPA_I } from './web/iconos';",
    "export * as WC from './web/campos';",
    "export * as CAM from './web/cambios';",
    "export * as LP from './web/proyectos-lista';",
    "export { modelo } from './modelo';",
    "export { conEstadoPropio, conPlazoPropio, cuandoDe, desacuerdo, seccionDe } from './vistas/dashboard/plazo-proyecto';",
    "export * as COL from './vistas/dashboard/columnas-proyecto';",
    "export { PantallaProyectos } from './vistas/dashboard/proyectos';",
    "export { barra as barraMensaje } from './web/mensaje';",
    "export { vigilar } from './web/vigia';",
    "export * as AV from './web/avisos';",
    "export { Tarda, OLVIDO } from './web/tarda';",
    "export * as mundo from './web/mundo';",
    "export { montar as montarTablas } from './web/tabla';",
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
for (const k of ['Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'innerWidth', 'innerHeight', 'requestAnimationFrame']) if (globalThis[k] === undefined || k.endsWith('Event')) globalThis[k] = typeof w[k] === 'function' && !k.endsWith('Event') ? w[k].bind(w) : w[k];
const P = require(salida);
/** El HTML, en un DOM: para preguntarle con selectores. */
const dom = (html) => { const d = w.document.createElement('div'); d.innerHTML = html; return d; };
/** El área como el campo que es (telar.campos: las `areas` de un perfil): una lista, en su orden, en cada arquetipo. */
const CAMPO_AREA = { tipo: 'lista', nombre: 'área', vacio: 'sin área', abierta: true, valores: ['Taller', 'Obras'].map(valor => ({ valor })) };
const AREAS = { proyecto: { area: CAMPO_AREA }, 'proyecto cerrado': { area: CAMPO_AREA } };
const conArea = (x) => ({ ...x, valores: { area: x.area ?? '' } });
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
    const p = (slug, nombre, o = {}) => conArea({ ruta: `casa/proyectos/${slug}`, nombre, arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false,
        estado: 'Activo', estado_completo: 'Activo', area: 'Taller', ...o });
    const lista = [
        p('faro', 'Cliente Uno · Faro de la costa', { cliente: 'Cliente Uno', interno: false,
            plazo: { inicio: en(-30), fin: en(-2), etapa: 'desarrollo', avance: .5, aviso: 'sin horas cargadas' } }),
        p('molino', 'Molino', { plazo: { inicio: en(-10), fin: en(40), etapa: 'inicio', avance: .25 } }),
        p('puente', 'Puente', { area: 'Obras', plazo: { inicio: en(20), fin: en(60) } }),
        p('viejo', 'Muelle viejo', { arquetipo: 'proyecto cerrado', estado: 'Cerrado', estado_completo: 'Cerrado', area: 'Obras' }),
    ];
    const h = dom(P.htmlListaProyectos(lista, 'casa/proyectos/molino', new Map([['casa/proyectos/faro', 7]]), 4, false, {}, { declaraciones: AREAS }).join(''));
    const filas = [...h.querySelectorAll('#proyectos .proy')];
    assert.equal(filas.length, 4, 'una fila por proyecto');
    assert.ok(filas.every(f => f.classList.contains('item') && !f.dataset.accion && f.dataset.valor && f.dataset.sec && f.dataset.orden),
        'cada fila es un ítem, con lo que la página ordena y filtra, y no se aprieta');
    assert.ok(filas.every(f => f.querySelector('.item-texto > .item-enlace[data-accion="proy-sel"]')?.dataset.valor === f.dataset.valor), 'lo abre su nombre, un enlace');
    assert.ok(!h.querySelector('.fila'), 'ninguna fila hecha a mano');
    assert.ok(!h.querySelector('#proyectos .estado-p, .proy-cols'), 'sin la columna del estado; los nombres de las columnas, en un ítem (abajo)');
    const faro = h.querySelector('[data-valor="casa/proyectos/faro"]');
    assert.equal(faro.querySelector('.item-prefijo')?.textContent, 'Cliente Uno', 'el cliente, adelante');
    assert.equal(faro.querySelector('.item-enlace')?.textContent, 'Cliente Uno · Faro de la costa', 'los dos, el enlace');
    assert.equal(faro.querySelector('.item-titulo')?.textContent, '· Faro de la costa', 'el nombre, el título del ítem (lo que se estira)');
    assert.equal(faro.querySelectorAll('.item-inicio > .item-ranura').length, 3, 'la fase, la etapa y el hilo, cada una en su ranura');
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
    const area = fil.querySelector('.filtros-grupo.plegado[data-grupo="campo.area"]');
    assert.deepEqual([...area.querySelectorAll('.filtros-op')].map(o => [o.dataset.id, o.textContent]),
        [['campo.area:Taller', 'Taller 2'], ['campo.area:Obras', 'Obras 2']], 'el área, plegada, como cualquier campo, en el orden del perfil');
    assert.ok(!area.querySelector('.filtros-op.si') && area.querySelector('.filtros-nombre').textContent === 'área', 'sin área elegida, dice solo su nombre');
    // «ver cerrados» y «no calza con …», un ícono con su cuenta, como los filtros del tablero: la palabra, en su globo
    const cerr = fil.querySelector('.filtros-grupo[data-grupo="ver"] .filtros-op[data-id="ver:cerrados"]');
    assert.equal(cerr?.textContent, `${P.ETAPA_I.cerrado} 1`, '«ver cerrados N», el doble visto de la etapa cerrada y su cuenta');
    assert.ok(cerr.classList.contains('con-icono') && cerr.querySelector('.filtros-op-nombre.i'), 'en la letra de íconos');
    assert.match(cerr.title, /^cerrados: ver también los cerrados/, 'la palabra, en su globo');
    assert.equal(cerr.dataset.nombre, 'cerrados', 'y en su `data-nombre`');
    assert.ok(!P.filtrosProyectos([lista[0]], AREAS, 0), 'con una sola área y sin cerrados, ningún filtro');
    // la tabla extendida: a lo ancho y en palabras, con los nombres de sus columnas (que ordenan) y el estado
    const t = dom(P.htmlListaProyectos(lista, '', undefined, lista.length, true).join(''));
    assert.ok(t.querySelector('#proyectos > .proy-cols [data-orden-p="estado"]'), 'la tabla: sus columnas, con el estado');
    assert.equal(t.querySelectorAll('#proyectos > .fila.proy .estado-p').length, 4, 'y el estado de cada uno');
    assert.equal(t.querySelectorAll('#proyectos > .item.cabecera').length, 3, 'con las mismas secciones');
    // sus celdas que se cambian (web/campos.ts): el estado, quién lo lleva y el plazo, si la pantalla las da; las que no,
    // como siempre
    const celda = (campo, html) => `<span class="celda editable" data-accion="campo-editar" data-campo="${campo}">${html}</span>`;
    const ce = dom(P.htmlListaProyectos(lista, '', undefined, lista.length, true, {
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
    // en el escritorio ninguna cede: la lista corre de lado (componentes/tabla.ts); ceden solo en el teléfono
    assert.ok(cede.filter(r => /tareas-p|cuando-p|col-p/.test(r.cabeza)).every(r => r.cabeza.includes(':is(.angosto *)')), 'las columnas ceden solo en el teléfono');
    assert.ok(!rs.some(r => r.contenedor && !r.contenedor.includes('proy-lista') && /tareas-p|cuando-p/.test(r.cabeza)), 'sus columnas no miran el ancho de la pantalla');
}

// 4. en la página (vista.ts, con un DOM): plegar una sección esconde sus filas y se recuerda, el separador que sigue se va
//    (la línea de abajo de la cabecera plegada ya aparta); buscando, se ve lo que calza aunque esté plegado; «cerrados» los
//    muestra; ordenar por una opción deja las filas sueltas, sin secciones; las cuentas de los filtros, al día
{
    const en = (dias) => new Date(Date.now() + dias * 864e5).toISOString().slice(0, 10);
    const p = (slug, nombre, o = {}) => conArea({ ruta: `casa/proyectos/${slug}`, nombre, arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false,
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
    v.pintar(`<div class="proy-dos"><div class="proy-lista">${P.htmlListaProyectos(lista, '', undefined, 5, false, {}, { declaraciones: AREAS }).join('')}</div><div id="proy-det"></div></div>`);
    const fila = (slug) => raiz.querySelector(`[data-valor="casa/proyectos/${slug}"]`);
    const nombre = (slug) => fila(slug).querySelector('.item-enlace');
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
    assert.deepEqual(['campo.area:Taller', 'campo.area:Obras'].map(cuenta), ['2', '2'], 'cuántos deja cada área');
    // repintar (la lista que se relee) deja lo elegido
    v.pintar(`<div class="proy-dos"><div class="proy-lista">${P.htmlListaProyectos(lista, '', undefined, 5, false, {}, { declaraciones: AREAS }).join('')}</div><div id="proy-det"></div></div>`);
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
        v.pintar(`<div class="proy-dos extendida"><div class="proy-lista">${P.htmlListaProyectos(lista, '', undefined, 5, true, celdas).join('')}</div><div id="proy-det"></div></div>`);
        const teclaP = (k) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
        const elegida = () => { const c = raiz.querySelector('.proy .celda.elegida'); return c ? `${c.closest('.proy').dataset.valor.split('/').pop()}:${c.dataset.campo}` : ''; };
        clic(raiz.querySelector('[data-valor="casa/proyectos/faro"] .que'));
        assert.ok(!raiz.querySelector('.proy.activa'), 'en la tabla, lo que sobra al lado del nombre no lo abre');
        clic(nombre('faro'));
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
        v.pintar(`<div class="proy-dos"><div class="proy-lista">${P.htmlListaProyectos(lista, '', undefined, 5, false, {}, { declaraciones: AREAS }).join('')}</div><div id="proy-det"></div></div>`);
    }
    // el ⋯ de una fila, o un clic derecho en ella: pide su menú, sin elegirla ni abrir su detalle
    const sels = () => enviados.filter(m => m.accion === 'proy-sel').length, habia = sels();
    clic(fila('molino').querySelector('.item-menu'));
    fila('molino').dispatchEvent(new w.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    assert.equal(enviados.filter(m => m.accion === 'proy-menu').length, 2, 'los dos');
    assert.ok(!fila('molino').classList.contains('activa') && sels() === habia, 'sin abrir el detalle');
    assert.ok(enviados.some(m => m.accion === 'proy-menu' && m.valor === 'casa/proyectos/molino'), 'y pide su menú');
    // en una columna, el detalle es una pantalla propia (proyectos.css): elegir uno la abre (`viendo-detalle`), un
    // repintado la deja, y su «‹» vuelve a la lista
    const pd = () => raiz.querySelector('.proy-dos');
    for (const donde of ['.item-inicio', '.item-texto', '.item-fin']) clic(fila('faro').querySelector(donde));
    clic(fila('faro'));
    assert.ok(!raiz.querySelector('.proy.activa') && sels() === habia, 'la fila, fuera del nombre, no abre nada');
    // en el teléfono no se apunta fino: lo abre toda la fila menos sus columnas y su ⋯
    w.document.body.classList.add('angosto');
    clic(fila('molino').querySelector('.item-fin'));
    assert.equal(sels(), habia, 'sus columnas, no');
    clic(fila('molino').querySelector('.item-inicio'));
    assert.ok(sels() === habia + 1 && fila('molino').classList.contains('activa'), 'lo demás, sí');
    clic(raiz.querySelector('.proy-lista'));
    w.document.body.classList.remove('angosto');
    clic(nombre('faro'));
    assert.ok(pd().classList.contains('viendo-detalle'), 'elegir uno abre su detalle');
    const det = { p: lista[0], pendientes: [], aviso: '', readme: '' };
    v.parcial('proy-det', P.htmlDetalleProyecto(det));
    assert.ok(pd().classList.contains('viendo-detalle') && raiz.querySelector('#proy-det [data-accion="proy-volver"]'), 'llega su detalle, con «‹»');
    v.pintar(`<div class="proy-dos"><div class="proy-lista">${P.htmlListaProyectos(lista, 'casa/proyectos/faro', undefined, 5).join('')}</div><div class="proy-divisor"></div><div id="proy-det">${P.htmlDetalleProyecto(det)}</div></div>`);
    assert.ok(pd().classList.contains('viendo-detalle'), 'repintada la pantalla, sigue en el detalle');
    const antes = enviados.length;
    clic(raiz.querySelector('#proy-det [data-accion="proy-volver"]'));
    assert.ok(!pd().classList.contains('viendo-detalle') && enviados.length === antes, '«‹» vuelve a la lista, sin ir y volver');
    // su ✕: le pide al Dashboard que lo deje sin elegir (repinta él), y no queda abierto
    clic(nombre('faro'));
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
    assert.ok(b.classList.contains('item') && b.classList.contains('activa') && !!b.querySelector('.item-enlace[data-accion="proy-sel"]'), 'cada negocio, un ítem que se abre por su nombre');
    assert.equal(b.querySelector('.item-prefijo').textContent, 'Cliente b', 'el cliente adelante');
    assert.match(b.querySelector('.item-ranura').title, /Negociación/, 'su círculo dice lo que dice su documento');
    assert.equal(b.querySelector('.item-meta .tareas-p').textContent, '4', 'cuántos pendientes, al final');
    assert.ok(b.querySelector('.item-meta .cuando-p').textContent.startsWith('hace '), 'y cuándo se tocó');
    assert.ok(h.querySelector('[data-valor="casa/negocios/d"]').classList.contains('apagada'), 'un perdido, apagado');
    assert.deepEqual([...h.querySelectorAll('.orden [data-accion="proy-orden"]')].map(o => o.dataset.id), ['proyectos:nombre', 'proyectos:plazo', 'proyectos:pend'],
        'su orden: el nombre, cuándo se tocó y los pendientes');
    assert.ok(!h.querySelector('.filtros'), 'sin filtros');
}

// 6. proyectos › interno: el próximo paso (su tarea abierta más urgente, y nada más), y en la
//    página las ideas plegadas de entrada (se abren y se recuerda) y los filtros «me toca» y «sin próximo paso»
{
    const uno = (slug, fm = {}) => ({ ruta: `casa/iniciativas/${slug}`, direccion: `proyecto:casa/iniciativas/${slug}`, nombre: slug, arquetipo: 'iniciativa', modificado: null, hilo: '', vivo: false, frontmatter: fm });
    const inis = [uno('riego', { proxima_decision: '¿abrimos en marzo?' }), uno('cerco', { proxima_decision: '¿abrimos en marzo?' }), uno('pozo')];
    P.LP.recibir({ proyectos: inis, campos: {} }, {});
    const tarea = (texto, slug, o = {}) => ({ texto, ref: texto, proveedor: 'tareas', proyecto: `casa/iniciativas/${slug}`, prioridad: 2, ...o });
    let hoy = { fecha: '2026-10-05', pendientes: [tarea('regar', 'riego'), tarea('**Pedir** la manguera', 'riego/planos', { prioridad: 1 }), tarea('hecha', 'pozo', { hecho: true, prioridad: 0 }),
        { texto: 'una casilla', ref: 'pozo:1', ruta: 'casa/iniciativas/pozo', hecho: false }] };
    const pantalla = new P.PantallaProyectos({ pantalla: 'otra', dia: () => hoy });
    assert.deepEqual([...pantalla.proximos(inis).values()], [{ texto: 'Pedir la manguera', de: 'tarea' }, { texto: '', de: '' }, { texto: '', de: '' }],
        'su tarea abierta más urgente; ni su proxima_decision ni una casilla ni una hecha lo son');
    hoy = undefined;
    assert.equal(pantalla.proximos(inis), undefined, 'sin leer las tareas, no se dice');
    P.LP.olvidar();
    const u = (slug, fm) => ({ ruta: `casa/iniciativas/${slug}`, nombre: slug, arquetipo: 'iniciativa', modificado: null, hilo: '', vivo: false, frontmatter: { programa: 'plan', ...fm } });
    const xs = [u('mia', { dueno: 'Yo Mismo', estado: 'en curso' }), u('ajena', { dueno: 'Otra', estado: 'en curso' }), u('idea', { estado: 'idea' })];
    const o = { voc: P.vocabularioDe({ estados: ['idea', 'en curso'] }), esMia: d => d === 'Yo Mismo',
        proximos: new Map([['casa/iniciativas/mia', { texto: 'llamar', de: 'tarea' }], ['casa/iniciativas/ajena', { texto: '', de: '' }], ['casa/iniciativas/idea', { texto: '', de: '' }]]) };
    w.localStorage.clear();
    const raiz = w.document.createElement('div');
    w.document.body.appendChild(raiz);
    const v = P.montarDia(raiz, () => {});
    v.pintar(`<div class="proy-dos" data-vista="iniciativas"><div class="proy-lista"><div class="buscador-barra"><input id="buscar-p"><span class="buscador-herramientas">${P.filtrosIniciativas(xs, 'programa', o)}</span></div>${P.htmlIniciativas(xs, 'programa', o)}</div><div id="proy-det"></div></div>`);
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
    assert.match(pie.querySelector('.casilla[data-valor="hilo"]').title, /^retomar su hilo: «Faro»: sigue su última conversación/, 'retomar su hilo, con su nombre en el globo');
    const globo = (o) => dom(P.htmlPieProyecto({ p: { ...p, ...o }, pendientes: [], aviso: '', readme: '' })).querySelector('.casilla[data-valor="hilo"]').title;
    assert.match(globo({ hilo_en: 'servidor' }), /^retomar su hilo: «Faro», en servidor: sigue/, 'uno de otra máquina dice dónde vive');
    assert.match(globo({ vivo: true, hilo_en: 'servidor' }), /^ir a su hilo: «Faro», en servidor/);
    assert.match(globo({ hilo: '' }), /^abrir con el agente: un hilo nuevo/);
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
    assert.ok(doc.querySelector('.md.det-doc:not(.prosa)[data-base="casa/proyectos/faro"]'), 'el documento, con la letra del visor');
    assert.ok(!doc.querySelector('details'), 'sin secciones plegadas a mano');
    // en la tabla de «tareas» (tabla-tareas.ts), sin el tipo ni la unidad
    const cols = (x) => [...x.querySelectorAll('.tareas-enc [data-col]')].map(c => c.dataset.col);
    const pend = [...h.querySelectorAll('[data-pane="pendientes"] .tareas-t > .tarea')];
    assert.equal(pend.length, 4);
    assert.ok(!pend.some(x => x.querySelector('.tarea-codigo')), 'las casillas del documento, sin la columna del código');
    assert.deepEqual(cols(h.querySelector('[data-pane="pendientes"]')), ['prioridad', 'nombre', 'vence', 'dueno', 'tamano', 'desde', 'estrella']);
    assert.equal(res.querySelector('.tareas-enc'), null, 'en el resumen, sin encabezado');
    assert.equal(pend[0].querySelector('.tarea-nombre > [data-accion]').dataset.valor, 'faro:1', 'su nombre la lleva a su hilo');
    const mixto = dom(P.htmlDetalleProyecto({ p, pendientes: [fila('T7', 'una tarea', { ficha: true, proveedor: 'tareas' }), ...casillas], aviso: '', readme: r }));
    assert.ok([...mixto.querySelectorAll('[data-pane="pendientes"] .tarea')].every(x => x.querySelector('.tarea-codigo')), 'con alguna tarea que lo tiene, todas con la columna');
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
    const l = dom(P.htmlListaProyectos(lista, '', undefined, 2).join(''));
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
    assert.ok(!dom(P.filtrosProyectos([hermana], {}, 0)).querySelector('[data-id^="desacuerdo"]'), 'sin desacuerdos, no hay filtro');
    // la tabla: el estado propio en su columna (el campo, o su sección), la marca y lo que dice la fuente en la del aviso
    const t = dom(P.htmlListaProyectos(lista, '', undefined, 2, true).join(''));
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
    v.pintar(`<div class="proy-dos"><div class="proy-lista">${P.htmlListaProyectos(lista, '', undefined, 2).join('')}</div><div id="proy-det"></div></div>`);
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
    const l = dom(P.htmlListaProyectos([x, p('molino')], '', undefined, 2).join(''));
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
    // la etapa: la que dice el plazo; donde un perfil la declara, su campo, que se cambia en la misma columna
    {
        const conEtapa = [p('faro'), p('charla', { arquetipo: 'charla', plazo: null, valores: { etapa: 'dada' } })];
        const catE = P.COL.catalogo(conEtapa, { charla: { etapa: { tipo: 'lista', nombre: 'etapa', valores: [{ valor: 'idea' }, { valor: 'dada' }] } } });
        const etapa = catE.find(c => c.clave === 'etapa'), celdas = { campo: (x, k) => `<b>${k}: ${x.valores[k]}</b>` };
        assert.equal(catE.filter(c => c.nombre === 'etapa').length, 1, 'una sola columna');
        assert.deepEqual(conEtapa.map(x => etapa.celda({ p: x }, celdas, 'lista').html), ['desarrollo', '<b>etapa: dada</b>']);
        assert.ok(etapa.marca && etapa.orden && !col('etapa').marca, 'sin declararla, la de siempre');
        assert.ok(P.COL.columnasDe(catE, 'lista', ['campo:etapa']).includes(etapa), 'la que se eligió con su nombre de campo');
        assert.ok(!P.COL.catalogo(conEtapa.slice(1), { charla: { etapa: { tipo: 'texto', nombre: 'etapa' } } }).find(c => c.clave === 'etapa').orden, 'sin avance de ninguna, no ordena');
    }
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
        const conCod = [p('faro', { valores: { codigo: 'FARO3' } }), p('molino', { valores: { codigo: '' } })];
        const declCod = { proyecto: { codigo: { tipo: 'texto', nombre: 'código', en: '{campo:Código}', columna: 'antes', largo: 200 } } };
        const catCod = P.COL.catalogo(conCod, declCod);
        assert.equal(catCod.find(c => c.clave === 'campo:codigo').ancho, 'FARO3'.length, 'del ancho del código más largo, no del que podría tener');
        assert.deepEqual(P.COL.deFabrica(catCod, 'lista'), ['campo:codigo', 'nombre', 'plazo', 'pendientes'], 'de fábrica, antes del nombre');
        assert.deepEqual(P.COL.partir(catCod, 'lista').antes.map(c => c.clave), ['campo:codigo']);
        assert.deepEqual(P.COL.partir(catCod, 'lista', ['plazo', 'campo:codigo']).antes, [], 'una lista sin el nombre: el nombre primero, como siempre');
        assert.deepEqual(P.COL.ordenDe(catCod, 'tabla', ['estado', 'nombre', 'campo:codigo', 'nombre']), ['estado', 'nombre', 'campo:codigo'],
            'el nombre una vez, donde se puso');
        const vacios = [];
        const celdaCod = (q, k, vacio) => { if (k !== 'codigo') return null; if (vacio !== undefined && !q.valores.codigo) vacios.push(q.ruta);
            return `<span class="celda" data-campo="codigo">${q.valores.codigo || vacio}</span>`; };
        const hl = dom(P.htmlListaProyectos(conCod, '', undefined, 2, false, { campo: celdaCod }, { declaraciones: declCod }).join(''));
        const faroCod = hl.querySelector('[data-valor="casa/proyectos/faro"]');
        const antesDe = faroCod.querySelector('.item-texto .proy-antes .col-p[data-col="campo:codigo"]');
        assert.ok(antesDe && antesDe.textContent === 'FARO3', 'el código, al comienzo del texto');
        assert.ok(antesDe.compareDocumentPosition(faroCod.querySelector('.item-titulo')) & 4, 'antes del nombre');
        assert.ok(!antesDe.classList.contains('cede'), 'y no cede: se lee con el nombre');
        assert.equal(antesDe.getAttribute('style'), 'width: calc(5ch + var(--celda-marca))', 'del mismo ancho en todas, para que se alineen');
        assert.deepEqual(vacios, ['casa/proyectos/molino'], 'sin código, la celda en blanco');
        assert.deepEqual([...faroCod.querySelectorAll('.item-meta > .col-p')].map(c => c.dataset.col), ['plazo', 'pendientes'], 'y después, las de siempre');
        const tc = dom(P.htmlListaProyectos(conCod, '', undefined, 2, true, { campo: celdaCod }, { declaraciones: declCod, elegidas: { proyectos_tabla: ['campo:codigo', 'nombre', 'plazo'] } }).join(''));
        assert.deepEqual([...tc.querySelectorAll('#proyectos > .proy-cols > span')].map(c => (c.querySelector('.enc-nombre') ?? c).textContent), ['', 'código', 'proyecto', 'plazo', ''],
            'en la tabla, su columna antes del proyecto');
        const filaT = tc.querySelector('.proy[data-valor="casa/proyectos/faro"]');
        assert.deepEqual([...filaT.children].map(c => c.dataset.col ?? c.className.split(' ')[0]), ['at', 'campo:codigo', 'que', 'plazo', 'menu-fila']);
        assert.match(tc.querySelector('#proyectos').getAttribute('style'), /var\(--tabla-ranura-de-mas, 0ch\)\) calc\(5ch \+ var\(--celda-marca\)\) minmax/,
            'y en la grilla, antes del nombre, del ancho de lo más largo que dice: su nombre («código», 6) no la ensancha');
    }
    // la lista con una columna quitada (cuántos pendientes) y dos agregadas (el área, cortada, y el gestor, que se cambia)
    const celdaGestor = (q, k) => (k === 'gestor' && q.ruta.endsWith('faro') ? `<span class="celda editable" data-accion="campo-editar" data-campo="gestor" title="gestor: se cambia">Ana</span>` : null);
    const o = { elegidas: { proyectos: ['campo:gestor', 'plazo', 'area'] }, declaraciones: decl };
    const h = dom(P.htmlListaProyectos(lista, '', new Map([['casa/proyectos/faro', 3]]), 2, false, { campo: celdaGestor }, o).join(''));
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
    assert.equal(area.title, 'Un área de nombre bastante largo para cortarse\nsu perfil no lo declara como campo: se cambia en su documento', 'lo que no cabe, entero en su globo, y por qué no se cambia');
    assert.equal(h.querySelector('[data-valor="casa/proyectos/molino"] .col-p[data-col="campo:gestor"]').textContent, '', 'uno sin ese campo, vacío');
    // el plazo, si se puede cambiar, se cambia en su celda también en la lista (con el lugar de su marca)
    const conPlazo = dom(P.htmlListaProyectos(lista, '', undefined, 2, false, { plazo: () => '<span class="celda editable">x</span>' }, { declaraciones: { proyecto: { plazo: { tipo: 'fecha', nombre: 'plazo' } } } }).join(''));
    assert.ok(conPlazo.querySelector('.cuando-p .celda.editable') && conPlazo.querySelector('.cuando-p').getAttribute('style') === 'width: calc(13ch + var(--celda-marca))', 'el plazo, en la lista');
    // ninguna: sin meta
    const nada = dom(P.htmlListaProyectos(lista, '', undefined, 2, false, {}, { elegidas: { proyectos: [] } }).join(''));
    assert.ok(!nada.querySelector('.item-meta'), 'sin columnas, solo el nombre');
    // la tabla con las suyas: sus nombres (que ordenan si su columna ordena), la grilla con el nombre llevándose lo que sobra
    const t = dom(P.htmlListaProyectos(lista, '', undefined, 2, true, {}, { elegidas: { proyectos_tabla: ['hilo', 'plazo'] }, declaraciones: decl }).join(''));
    const cab = [...t.querySelectorAll('#proyectos > .proy-cols > span')];
    assert.deepEqual(cab.map(c => (c.querySelector('.enc-nombre') ?? c).textContent), ['', 'proyecto', 'hilo', 'plazo', ''], 'la cabecera: la fase, el nombre, las elegidas y el ⋯');
    assert.equal(t.querySelector('.proy-cols .cuando-p').dataset.ordenP, 'plazo', 'el plazo ordena');
    assert.ok(!t.querySelector('.proy-cols .hilo-p').dataset.ordenP, 'el hilo, no');
    assert.equal(t.querySelector('#proyectos').getAttribute('style'),
        'grid-template-columns: calc(var(--item-pad-x) + var(--tabla-marcas, 1) * var(--item-ranura) + var(--tabla-ranura-de-mas, 0ch)) minmax(var(--tabla-nombre), 1fr) fit-content(16ch) fit-content(13ch) calc(var(--item-ranura) + var(--item-pad-x))',
        'la grilla: el nombre se lleva lo que sobra, cada columna lo de su valor más largo, con su tope');
    const ft = t.querySelector('[data-valor="casa/proyectos/faro"]');
    assert.deepEqual([...ft.children].map(c => c.className.split(' ')[0] === 'col-p' ? c.dataset.col : c.className.split(' ')[0]), ['at', 'que', 'hilo', 'plazo', 'menu-fila']);
    assert.ok(ft.querySelector('.hilo-p').classList.contains('tenue') && /\(cerrado\)/.test(ft.querySelector('.hilo-p').title), 'un hilo cerrado, tenue');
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

    // interno: lo suyo (quién la lleva, su estado en palabras, su programa) y lo común, con la prioridad de su perfil
    const voc = P.vocabularioDe({ estados: ['idea', 'en curso', 'pausada', 'terminada'] });
    const i = (slug, fm, o = {}) => ({ ruta: `casa/ini/${slug}`, nombre: slug, arquetipo: 'iniciativa', modificado: null, hilo: '', vivo: false, frontmatter: fm, ...o });
    const inis = [i('club', { estado: 'en curso' }), i('canales', { programa: 'club', dueno: 'Ana', estado: 'en curso' }, { valores: { prioridad: 'media' } })];
    const declI = { iniciativa: { dueno: { tipo: 'persona', nombre: 'dueño' }, codigo: { tipo: 'texto', nombre: 'código', columna: 'antes' },
        prioridad: { tipo: 'lista', nombre: 'prioridad', valores: [{ valor: 'alta' }, { valor: 'media' }, { valor: 'baja' }], vacio: 'sin prioridad' } } };
    const catI = P.catalogoIniciativas(inis, 'programa', { voc, declaraciones: declI });
    const clavesI = catI.map(c => c.clave);
    for (const k of ['plazo', 'dueno', 'pendientes', 'estado', 'programa', 'campo:prioridad', 'tocado', 'hilo', 'tipo', 'campo:codigo'])
        assert.ok(clavesI.includes(k), `interno: ${k}`);
    assert.ok(!clavesI.includes('campo:dueno'), 'quién la lleva, una vez: «dueño», que ya se cambia en su celda');
    assert.deepEqual(P.COL.deFabrica(catI, 'interno'), ['nombre', 'plazo', 'dueno', 'pendientes'], 'de fábrica, como siempre');
    // el programa: si su perfil lo declara, es ese campo (se cambia aquí); si no, uno que solo se lee
    const declP = { iniciativa: { programa: { tipo: 'referencia', nombre: 'programa', valores: [{ valor: 'club', nombre: 'Club' }] } } };
    const catP = P.catalogoIniciativas(inis, 'programa', { voc, declaraciones: declP }).map(c => c.clave);
    assert.ok(catP.includes('campo:programa') && !catP.includes('programa'), 'el programa declarado es su campo, no otra columna');
    const hi = dom(P.htmlIniciativas(inis, 'programa', { voc, elegidas: ['nombre', 'estado', 'programa', 'campo:prioridad'], declaraciones: declI }));
    const canales = hi.querySelector('[data-valor="casa/ini/canales"]');
    assert.deepEqual([...canales.querySelectorAll('.item-meta > .col-p')].map(c => c.dataset.col), ['estado', 'programa', 'campo:prioridad'], 'las elegidas');
    const est = canales.querySelector('[data-col="estado"] .ini-estado[data-accion="ini-estado"]');
    assert.ok(est && est.dataset.valor === 'casa/ini/canales' && /en curso/.test(est.textContent), 'el estado en palabras, que un clic cambia');
    assert.equal(canales.querySelector('[data-col="programa"]').textContent, 'club', 'su programa, el de su sección');
    assert.equal(canales.querySelector('.item-inicio > .item-ranura')?.dataset.accion, 'proy-prioridad', 'y su señal, en la primera ranura');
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
    const t = dom(P.htmlListaProyectos(lista, '', undefined, 3, true).join(''));
    assert.ok(t.querySelector('.proy-cols [data-orden-p="proximo"]'), 'en la tabla, de fábrica, y su nombre ordena');
    const celda = (slug, k) => t.querySelector(`[data-valor="casa/proyectos/${slug}"] [data-col="${k}"]`);
    assert.equal(celda('curso', 'proximo').textContent, 'mañana 11:00 · Ana', 'en una capacitación, la clase y quién la dicta');
    assert.match(celda('curso', 'proximo').title, /próxima clase: Curso de prueba · 3 de 8\n.*\nla dicta: Ana Pérez/, 'el título y quién, en su globo');
    assert.equal(celda('asesoria', 'proximo').textContent, 'en 12d', 'si no, la reunión');
    assert.equal(celda('nada', 'proximo').textContent, '', 'sin nada que venga, vacía');
    assert.equal(t.querySelector('[data-valor="casa/proyectos/curso"]').dataset.proximo, `${en(1)}T11:00`, 'lo que ordena: su día y su hora');
    assert.equal(t.querySelector('[data-valor="casa/proyectos/curso"]').dataset.reunion, `${en(0)}T99`, 'sin hora, al final de su día');
    const dos = dom(P.htmlListaProyectos(lista, '', undefined, 3, true, {}, { elegidas: { proyectos_tabla: ['reunion', 'clase'] } }).join(''));
    const de = (slug, k) => dos.querySelector(`[data-valor="casa/proyectos/${slug}"] [data-col="${k}"]`).textContent;
    assert.deepEqual([de('curso', 'reunion'), de('curso', 'clase'), de('asesoria', 'clase')], ['hoy', 'mañana 11:00 · Ana', ''], 'o cada una en su columna');
    // en la lista, no de fábrica pero en el menú
    assert.ok(!dom(P.htmlListaProyectos(lista, '', undefined, 3, false).join('')).querySelector('[data-col="proximo"]'), 'en la lista, no de fábrica');
    assert.ok(P.COL.ofrecidas(P.COL.catalogo(lista), 'lista').some(c => c.clave === 'proximo'), 'pero en su menú');
}

// 13. lo que pasó y nadie cerró (`sin_cerrar` de cada proyecto, de `telar fechas`): cuántas, en la columna «aviso» de la
//     tabla y en el globo de la fila, sin prender el ícono de la lista; cuáles, en su sección del detalle, cada una con
//     dónde se cierra; y un proyecto cerrado a mano no las trae
{
    const una = (n, mas = {}) => ({ inicio: `2026-10-0${n}`, fin: `2026-10-0${n}`, titulo: `Sesión ${n}`, clase: 'sesion', fuente: `casa/proyectos/curso/README.md:4${n}`, enlace: '', ...mas });
    const p = (slug, mas) => ({ ruta: `casa/proyectos/${slug}`, nombre: slug, arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false,
        estado: 'Activo', estado_completo: 'Activo', plazo: null, ...mas });
    const varias = p('curso', { sin_cerrar: [una(5), una(4), una(3, { fuente: 'pmo:98', enlace: 'https://ejemplo.cl/pmo' }), una(2, { fuente: 'pmo:98' }), una(1, { inicio: '2026-09-28' })] });
    const lista = [varias, p('uno', { sin_cerrar: [una(7)] }), p('nada', {})];
    const t = dom(P.htmlListaProyectos(lista, '', undefined, 3, true).join(''));
    const aviso = (slug) => t.querySelector(`[data-valor="casa/proyectos/${slug}"] [data-col="aviso"]`).textContent;
    assert.deepEqual(['curso', 'uno', 'nada'].map(aviso), ['5 pasadas sin cerrar', '1 pasada sin cerrar', ''], 'cuántas, en la tabla');
    const l = dom(P.htmlListaProyectos(lista, '', undefined, 3, false).join('')).querySelector('[data-valor="casa/proyectos/curso"]');
    assert.ok(!l.textContent.includes(P.I.alerta), 'en la lista no prenden el ícono de lo que no cuadra');
    assert.match(l.title || l.querySelector('[title*="sin cerrar"]')?.title || '', /5 pasadas sin cerrar/, 'lo dice su globo');
    const det = (q) => dom(P.htmlDetalleProyecto({ p: q, pendientes: [], aviso: '', readme: '' }));
    const sec = [...det(varias).querySelectorAll('.det-r')].find(x => /pasado sin cerrar/.test(x.querySelector('h2').textContent));
    assert.ok(sec, 'su sección, en el resumen');
    assert.match(sec.querySelector('h2').textContent, /5/, 'con cuántas');
    const filas = [...sec.querySelectorAll('.pasada')];
    assert.deepEqual(filas.map(f => f.querySelector('.item-titulo').textContent), ['Sesión 5', 'Sesión 4', 'Sesión 3', 'Sesión 2', 'Sesión 1'], 'todas, la más reciente primero');
    assert.deepEqual(filas.map(f => !!f.closest('details')), [false, false, false, true, true], 'tres a la vista; las demás, en «2 más»');
    assert.equal(sec.querySelector('summary').textContent, '2 más');
    assert.deepEqual(filas.map(f => f.querySelector('[data-accion="proy-enlace"]')?.dataset.valor ?? ''),
        ['casa/proyectos/curso/README.md', 'casa/proyectos/curso/README.md', 'https://ejemplo.cl/pmo', '', 'casa/proyectos/curso/README.md'], 'un clic abre dónde se cierra');
    assert.match(filas[4].title, /sesión · 28-sep → 1-oct\nse cierra en casa\/proyectos\/curso\/README\.md:41/, 'sus días y su fila, en el globo');
    assert.match(filas[3].title, /lo dice pmo:98: se cierra allá/);
    assert.ok(![...det(p('nada', {})).querySelectorAll('h2')].some(x => /sin cerrar/.test(x.textContent)), 'sin ninguna, sin sección');
    const cerrado = { ...varias, estado_propio: { valor: 'terminado', nombre: 'terminado', clase: 'terminada', desde: '2026-10-09', por: '', calza: true, fuente: '', dice: '' } };
    assert.ok(![...det(cerrado).querySelectorAll('h2')].some(x => /sin cerrar/.test(x.textContent)), 'cerrado a mano, tampoco');
}

// 10. el pie de la pantalla con uno elegido (pie-elegido.ts, el mismo de «tareas»): sus acciones (abrir su README, ir a
//     su hilo, consolidar, el ⋯). La barra de mensaje es la de la página (web/barra-unica.ts), que habla de él. Va fuera del detalle, de borde a borde, pegado abajo; sin elegido, no hay pie
{
    const p = { ruta: 'casa/proyectos/faro', nombre: 'Faro', arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false, estado: 'Activo', estado_completo: 'Activo' };
    const det = { p, pendientes: [], aviso: '', readme: '' };
    assert.ok(!dom(P.htmlDetalleProyecto(det)).querySelector('.mensaje, .casillas'), 'ni la barra ni las acciones en el detalle');
    const pie = dom(P.htmlPieProyecto(det)).firstElementChild;
    assert.ok(pie.matches('.pie-elegido'), 'el pie de lo elegido, el de «tareas»');
    assert.ok(pie.children.length === 1 && pie.firstElementChild.matches('.pie-acciones'), 'solo sus acciones: sin barra propia');
    assert.deepEqual([...pie.querySelectorAll('.casilla')].map(c => [c.dataset.accion, c.dataset.valor]),
        [['proy-pie', 'readme'], ['proy-pie', 'hilo'], ['proy-pie', 'consolidar'], ['proy-pie', 'menu']], 'su README, su hilo, consolidar y el ⋯');
    assert.match(pie.querySelector('.casilla[data-valor="hilo"]').title, /^abrir con el agente/, 'sin hilo, abrírselo con el agente');
    assert.equal(P.htmlPieProyecto(undefined), '', 'sin elegido, sin pie');
    assert.match(css, /#proy-pie:has\(\.pie-elegido\) \{[^}]*position: sticky; bottom: 0;/, 'pegado abajo de la pantalla');
    assert.ok(!/\.extendida[^{]*#proy-(pie|det)[^{]*\{ display: none/.test(css), 'en la tabla extendida, el detalle y su pie también se ven');
    assert.match(css, /#dia:has\(#proy-pie \.pie-elegido\) #proy-det \{ max-height: calc\(100cqh - var\(--cabecera-alto\) - var\(--pantalla-barra-alto\)\)/, 'el detalle termina encima del pie');
    assert.ok(reglas(css).some(r => r.contenedor.includes('780px') && r.cabeza.includes('.proy-dos:not(.viendo-detalle) ~ #proy-pie')),
        'en una columna, el pie es de la pantalla del detalle: en la lista no va');
    // la de verdad (web/mensaje.ts), por la dirección de la unidad: de ella sale su contexto (`POST /actuar`)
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
    const h = dom(P.htmlListaProyectos(lista, '', new Map([['casa/proyectos/faro', 2]]), 2, false, { campo: celdaCod },
        { declaraciones: declCod, elegidas: { proyectos: ['campo:codigo', 'nombre', 'plazo', 'pendientes', 'hilo', 'avance'] } }).join(''));
    const enc = h.querySelector('#proyectos > .encabezado:first-child');
    assert.ok(enc && enc.classList.contains('item') && enc.classList.contains('encabezado-item'), 'arriba, un ítem de encabezado');
    assert.ok(!enc.dataset.accion, 'que no elige nada');
    assert.equal(enc.querySelectorAll('.item-inicio > .item-ranura').length, 3, 'con las ranuras de sus filas, vacías');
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
    const t = dom(P.htmlListaProyectos(lista, '', undefined, 2, true, {}, { elegidas: { proyectos_tabla: ['responsable', 'estado', 'pendientes'] } }).join(''));
    const et = t.querySelector('#proyectos > .encabezado.encabezado-grilla.proy-cols');
    assert.ok(et && ![...et.querySelectorAll('.enc-celda')].some(c => c.hasAttribute('style')), 'la tabla: una fila de su grilla');
    assert.ok(et.querySelector('[data-col="responsable"]').classList.contains('con-icono'), 'responsable, en 8 letras: su ícono, la persona');
    assert.match(t.querySelector('#proyectos').getAttribute('style'), /minmax\(var\(--tabla-nombre\), 1fr\) fit-content\(8ch\) fit-content\(12ch\) fit-content\(3ch\)/,
        'y la grilla, de lo que dicen sus celdas: «responsable» no la ensancha');
    assert.match(readFileSync(path.join(aqui, '..', 'media', 'css', 'encabezado.css'), 'utf8'), /\.encabezado-grilla \{[^}]*contain: inline-size/s,
        'su nombre no cuenta al medir la columna');
    // comercial: cuándo se tocó y los pendientes ordenan como su orden de la barra (plazo, pend); el plazo, no
    const neg = (slug) => ({ ruta: `casa/negocios/${slug}`, nombre: `Cliente ${slug} · Venta`, cliente: `Cliente ${slug}`, interno: false, arquetipo: 'deal',
        estado: 'Negociación', estado_completo: 'Negociación', modificado: '2026-11-20T10:00:00Z', hilo: '', vivo: false });
    const hn = dom(P.htmlNegocios([neg('a'), neg('b')], '', undefined, { elegidas: ['nombre', 'tocado', 'pendientes', 'plazo'] }).join(''));
    const en = hn.querySelector('#proyectos > .encabezado:first-child');
    assert.equal(en.querySelectorAll('.item-ranura').length, 2, 'comercial: la ranura de su etapa y la del hilo');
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
    assert.equal(ei.querySelectorAll('.item-ranura').length, 2, 'la de su estado y la del hilo (con prioridad en su perfil, tres)');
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

// 13. comercial: los campos del perfil que son una persona o una lista (quién escribe la propuesta y cómo va) son
//     columnas que se ven de fábrica si su declaración lo dice (`columna: despues`), y filtran: un grupo plegado por
//     campo, con quien mira primero, «sin …» y las cuentas al día; lo elegido se recuerda y se suelta
{
    const decl = { deal: {
        propuesta_responsable: { tipo: 'persona', nombre: 'propuesta', vacio: 'sin asignar', columna: 'despues', yo: 'Ana Pérez',
            valores: [{ valor: 'Ana Pérez' }, { valor: 'Bruno' }] },
        propuesta_estado: { tipo: 'lista', nombre: 'estado propuesta', vacio: 'sin estado', columna: 'despues',
            valores: [{ valor: 'Pendiente' }, { valor: 'En Desarrollo' }, { valor: 'Lista para Revisión' }, { valor: 'Finalizada' }] },
        codigo: { tipo: 'texto', nombre: 'código', columna: 'antes' } } };
    const n = (slug, valores) => ({ ruta: `casa/negocios/${slug}`, nombre: `Cliente ${slug} · Venta`, cliente: `Cliente ${slug}`, interno: false,
        arquetipo: 'deal', estado: 'Propuesta en desarrollo', estado_completo: 'Propuesta en desarrollo', modificado: '2026-11-20T10:00:00Z', hilo: '', vivo: false, valores });
    const negs = [n('a', { propuesta_responsable: 'Bruno', propuesta_estado: 'Pendiente' }), n('b', { propuesta_responsable: 'Ana Pérez', propuesta_estado: 'en desarrollo' }),
        n('c', { propuesta_responsable: 'Ana Pérez', propuesta_estado: 'Pendiente' }), n('d', {})];
    const cat = P.catalogoNegocios(negs, decl);
    assert.deepEqual(P.COL.deFabrica(cat, 'comercial'), ['nombre', 'tocado', 'pendientes', 'campo:propuesta_responsable', 'campo:propuesta_estado'],
        'de fábrica, las de siempre y después las que su declaración pone después del nombre');
    assert.deepEqual(P.COL.deFabrica(P.catalogoNegocios(negs, { deal: { codigo: decl.deal.codigo } }), 'comercial'), ['nombre', 'tocado', 'pendientes'],
        'sin `despues`, como siempre');
    const fil = dom(P.filtrosNegocios(negs, decl));
    const ops = (g) => [...fil.querySelectorAll(`.filtros-grupo[data-grupo="${g}"] .filtros-op`)].map(o => `${o.dataset.id.split(':').slice(1).join(':')}=${o.querySelector('.filtros-cuenta')?.textContent}`);
    assert.deepEqual(ops('campo.propuesta_responsable'), ['Ana Pérez=2', 'Bruno=1', '-=1'], 'quién: quien mira primero, los demás y «sin …»');
    assert.match(fil.querySelector('[data-id="campo.propuesta_responsable:Ana Pérez"]').textContent, /Ana Pérez \(tú\)/, 'quien mira, dicho');
    assert.deepEqual(ops('campo.propuesta_estado'), ['Pendiente=2', 'En Desarrollo=1', '-=1'], 'cómo va: en el orden del vocabulario, lo escrito en minúsculas cuenta como el suyo');
    assert.ok(fil.querySelector('.filtros-grupo[data-grupo="campo.propuesta_estado"]').classList.contains('plegado'), 'plegado, como el área');
    assert.equal(fil.querySelector('.filtros-grupo[data-grupo="campo.propuesta_estado"] .filtros-nombre').textContent, 'estado propuesta', 'sin filtrar, dice de qué campo es');
    assert.equal(P.filtrosNegocios(negs.map(x => ({ ...x, valores: {} })), decl), '', 'si nadie dice nada, ningún filtro');

    w.localStorage.clear();
    const raiz = w.document.createElement('div');
    w.document.body.appendChild(raiz);
    const v = P.montarDia(raiz, () => {});
    const pintar = () => v.pintar(`<div class="proy-dos"><div class="proy-lista">${P.htmlNegocios(negs, '', undefined, { declaraciones: decl }).join('')}</div><div id="proy-det"></div></div>`);
    pintar();
    const visibles = () => [...raiz.querySelectorAll('#proyectos > .proy')].filter(f => !f.hidden).map(f => f.dataset.valor.split('/').pop());
    // elegir en el menú de un grupo plegado es lo mismo que un clic en su opción (vista.ts, `abrirFiltro`): sin el menú
    const clic = (el) => { el.closest('.filtros-grupo')?.removeAttribute('data-accion'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
    const op = (id) => raiz.querySelector(`.filtros-op[data-id="${id}"]`);
    const cuenta = (id) => op(id).querySelector('.filtros-cuenta').textContent;
    assert.equal(raiz.querySelector('[data-valor="casa/negocios/b"]').getAttribute('data-f-propuesta_estado'), 'En Desarrollo', 'la fila dice lo suyo, con el valor del vocabulario');
    assert.deepEqual(visibles(), ['a', 'b', 'c', 'd']);
    clic(op('campo.propuesta_responsable:Ana Pérez'));
    assert.deepEqual(visibles(), ['b', 'c'], 'las mías');
    assert.ok(op('campo.propuesta_responsable:Ana Pérez').classList.contains('si'), 'la que rige, marcada');
    assert.deepEqual(['campo.propuesta_estado:Pendiente', 'campo.propuesta_estado:En Desarrollo', 'campo.propuesta_estado:-'].map(cuenta), ['1', '1', '0'],
        'las cuentas del otro grupo, con lo que ya está filtrado');
    clic(op('campo.propuesta_estado:Pendiente'));
    assert.deepEqual(visibles(), ['c'], 'las mías por escribir');
    assert.deepEqual(['campo.propuesta_responsable:Bruno', 'campo.propuesta_responsable:-'].map(cuenta), ['1', '0'], 'y las de quién, con lo pendiente');
    pintar();
    assert.deepEqual(visibles(), ['c'], 'repintada, sigue lo elegido');
    clic(op('campo.propuesta_responsable:Ana Pérez'));
    assert.deepEqual(visibles(), ['a', 'c'], 'otro clic suelta quién: todas las pendientes');
    clic(op('campo.propuesta_responsable:-'));
    clic(op('campo.propuesta_estado:Pendiente'));
    assert.deepEqual(visibles(), ['d'], '«sin …»: los que no dicen nada');
    raiz.remove();
    w.localStorage.clear();
}

// filtrar y agrupar por cualquier campo declarado que se elige entre valores (campos-grupo.ts): el área, quién y el
// programa, en los proyectos (la lista y la tabla), los negocios y las iniciativas, sin que ninguno sea un caso aparte
{
    const en = (dias) => new Date(Date.now() + dias * 864e5).toISOString().slice(0, 10);
    const DECL = {
        proyecto: { area: CAMPO_AREA, gestor: { tipo: 'persona', nombre: 'gestor', vacio: 'sin gestor', yo: 'Ana Pérez', valores: [] },
            programa: { tipo: 'referencia', nombre: 'programa', vacio: 'sin programa', en: '{frontmatter:programa}', valores: [{ valor: 'costa', nombre: 'La costa' }] },
            codigo: { tipo: 'texto', nombre: 'código' }, estado: { tipo: 'lista', nombre: 'estado', valores: [{ valor: 'Activo' }] } },
        personal: { codigo: { tipo: 'texto', nombre: 'código' } } };
    DECL['proyecto cerrado'] = DECL.proyecto;
    const p = (slug, valores, o = {}) => ({ ruta: `casa/proyectos/${slug}`, nombre: slug, arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false,
        estado: 'Activo', estado_completo: 'Activo', plazo: { inicio: en(-10), fin: en(30) }, valores: { area: '', gestor: '', programa: '', codigo: 'x', ...valores }, ...o });
    const lista = [
        p('faro', { area: 'Obras', gestor: 'Bruno', programa: 'costa' }), p('molino', { area: 'taller', gestor: 'Ana Pérez' }),
        p('puente', { area: 'Obras', gestor: 'Bruno' }), p('muelle', { area: 'Obras', gestor: 'Ana Pérez' }, { arquetipo: 'proyecto cerrado', estado: 'Cerrado', estado_completo: 'Cerrado' }),
        p('diario', {}, { arquetipo: 'personal', valores: { codigo: '' } })];
    const L = (agrupar, tabla = false) => P.htmlListaProyectos(lista, '', undefined, lista.length, tabla, {}, { declaraciones: DECL, ...agrupar ? { agrupar: { proyectos: agrupar, proyectos_tabla: agrupar } } : {} }).join('');
    const secciones = (h) => [...dom(h).querySelectorAll('#proyectos > .proy-sec-cab')].map(c => [c.dataset.sec, c.querySelector('.item-titulo').textContent]);
    const de = (h, sec) => [...dom(h).querySelectorAll(`#proyectos > .proy[data-sec="${sec}"]`)].map(f => f.dataset.valor.split('/').pop());
    const grupos = [...dom(L()).querySelectorAll('.filtros-grupo[data-grupo^="campo."]')].map(g => g.dataset.grupo);
    assert.deepEqual(grupos, ['campo.area', 'campo.gestor', 'campo.programa'], 'un filtro por campo de lista, persona o referencia; ni el texto ni el estado');
    assert.match(dom(L()).querySelector('[data-id="campo.programa:costa"]').textContent, /^La costa/, 'una referencia, por su nombre');
    assert.deepEqual(secciones(L()).map(x => x[0]), ['curso', 'cerrado'], 'sin elegir, por estado');
    for (const tabla of [false, true]) {
        const a = L('campo:area', tabla);
        assert.deepEqual(secciones(a), [['g:area:Taller', 'Taller'], ['g:area:Obras', 'Obras'], ['g:area:-', 'sin área']], 'por área: en el orden de su declaración, y al final las que no dicen');
        assert.deepEqual(de(a, 'g:area:Obras'), ['faro', 'puente', 'muelle'], 'dentro, en el orden de siempre: lo cerrado al final');
        assert.deepEqual(de(a, 'g:area:Taller'), ['molino'], 'lo escrito en minúsculas es el mismo valor');
        assert.equal(dom(a).querySelector('[data-valor="casa/proyectos/muelle"]').dataset.cerrado, '1');
    }
    assert.deepEqual(secciones(L('campo:gestor')).map(x => x[1]), ['Ana Pérez (tú)', 'Bruno', 'sin gestor'], 'por persona: quien mira primero');
    assert.deepEqual(secciones(L('campo:ya-no-esta')), secciones(L()), 'un campo que ya nadie declara: como siempre');
    assert.deepEqual(secciones(L('campo:codigo')), secciones(L()), 'uno de texto no agrupa');
    // un arquetipo que se llama igual en dos perfiles: la declaración trae los campos de los dos, y cada unidad dice los suyos
    const ajeno = p('ajeno', {}, { valores: { codigo: '' } });
    assert.deepEqual(Object.keys(P.COL.camposSuyos(ajeno, DECL)), ['codigo'], 'solo los que son suyos');

    // en la página: filtra, cuenta y pliega como las de estado; los cerrados siguen escondidos estén donde estén
    w.localStorage.setItem('telar.dashboard.estado', JSON.stringify({ pf: { area: 'Obras' }, pfv: 2 }));
    const raiz = w.document.createElement('div');
    w.document.body.appendChild(raiz);
    const clic = (el) => { el.closest('.filtros-grupo')?.removeAttribute('data-accion'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
    const op = (id) => raiz.querySelector(`.filtros-op[data-id="${id}"]`);
    const visibles = (sel = '#proyectos > .proy') => [...raiz.querySelectorAll(sel)].filter(f => !f.hidden).map(f => f.dataset.valor.split('/').pop());
    const v = P.montarDia(raiz, () => {});
    const pinta = (izq) => v.pintar(`<div class="proy-dos"><div class="proy-lista">${izq}</div><div id="proy-det"></div></div>`);
    pinta(L('campo:area'));
    assert.deepEqual(visibles(), ['faro', 'puente'], 'el área que se filtraba antes de ser un campo sigue rigiendo');
    assert.ok(op('campo.area:Obras').classList.contains('si'));
    assert.ok(raiz.querySelector('.proy-sec-cab[data-sec="g:area:Taller"]').hidden, 'y un grupo sin filas se esconde');
    clic(op('campo.gestor:Ana Pérez'));
    assert.deepEqual(visibles(), [], 'área y gestor a la vez');
    clic(op('ver:cerrados'));
    assert.deepEqual(visibles(), ['muelle'], 'lo cerrado, en su grupo');
    clic(op('ver:cerrados'));
    clic(op('campo.gestor:Ana Pérez'));
    clic(op('campo.area:Obras'));
    assert.deepEqual(visibles(), ['molino', 'faro', 'puente', 'diario']);
    clic(raiz.querySelector('.proy-sec-cab[data-sec="g:area:Obras"] .item-titulo'));
    assert.deepEqual(visibles(), ['molino', 'diario'], 'un grupo se pliega como cualquier sección');
    clic(raiz.querySelector('.proy-sec-cab[data-sec="g:area:Obras"] .item-titulo'));

    // los negocios: lo elegido en otra lista que aquí nadie dice no la deja vacía
    clic(op('campo.area:Obras'));
    const neg = (slug, estado, valores) => ({ ruta: `casa/negocios/${slug}`, nombre: slug, interno: false, arquetipo: 'deal', estado, estado_completo: estado,
        modificado: '2026-11-20T10:00:00Z', hilo: '', vivo: false, valores });
    const negs = [neg('a', 'Lead', { area: 'Taller' }), neg('b', 'Negociación', { area: 'Taller' }), neg('c', 'Lead', {})];
    const N = (agrupar) => P.htmlNegocios(negs, '', undefined, { declaraciones: { deal: { area: CAMPO_AREA } }, ...agrupar ? { agrupar } : {} }).join('');
    assert.deepEqual(secciones(N()).map(x => x[0]), ['neg:negociacion', 'neg:prospecto'], 'sin elegir, por etapa');
    assert.deepEqual(secciones(N('campo:area')).map(x => x[1]), ['Taller', 'sin área']);
    assert.deepEqual(de(N('campo:area'), 'g:area:Taller'), ['b', 'a'], 'dentro, en el orden de las etapas');
    pinta(N('campo:area'));
    assert.deepEqual(visibles(), ['b', 'a', 'c'], 'nadie dice «Obras» aquí: no rige');
    assert.ok(!raiz.querySelector('.filtros-op.si'), 'y nada queda marcado');

    // las iniciativas: de fábrica por lo que dice su modo; elegido un campo, manda; «nada», todas juntas
    const DI = { iniciativa: { area: CAMPO_AREA, programa: DECL.proyecto.programa } };
    const ini = (slug, programa, area) => ({ ruta: `casa/iniciativas/${slug}`, nombre: slug, arquetipo: 'iniciativa', modificado: null, hilo: '', vivo: false,
        frontmatter: { estado: 'en curso', ...programa ? { programa } : {} }, valores: { programa, area } });
    const inis = [ini('boya', 'costa', 'Obras'), ini('red', 'costa', 'Taller'), ini('vela', '', 'Obras')];
    const oi = (agrupar) => ({ voc: P.vocabularioDe({ estados: ['idea', 'en curso'] }), declaraciones: DI, ...agrupar ? { agrupar } : {} });
    const gi = (campo, agrupar) => [...dom(P.htmlIniciativas(inis, campo, oi(agrupar))).querySelectorAll('.ini-grupo')].map(c => [c.querySelector('.item-titulo').textContent, c.dataset.grupo ?? '']);
    const porPrograma = gi('programa');
    assert.deepEqual(porPrograma.map(x => x[1]), ['costa', ''], 'la forma de antes: el campo del modo');
    assert.deepEqual(gi('', 'campo:programa'), porPrograma, 'elegido, el programa agrupa igual que con el modo');
    assert.deepEqual(gi('programa', 'campo:area'), [['Taller', 'area:Taller'], ['Obras', 'area:Obras']], 'otro campo manda sobre el modo');
    assert.equal(gi('programa', 'nada').length, 1, '«nada»: todas juntas');
    assert.deepEqual(gi('programa', 'nada'), [['iniciativas', '']], 'sin decir «sin» nada');
    pinta(`<div class="buscador-barra"><input id="buscar-p">${P.filtrosIniciativas(inis, 'programa', oi())}</div>${P.htmlIniciativas(inis, 'programa', oi())}`);
    assert.deepEqual(visibles('.ini'), ['boya', 'vela'], 'el área también las filtra');
    assert.ok(op('campo.area:Obras').classList.contains('si'));
    assert.equal(op('campo.programa:costa').querySelector('.filtros-cuenta').textContent, '1', 'y las cuentas de los otros, con lo filtrado');
    clic(op('campo.programa:costa'));
    assert.deepEqual(visibles('.ini'), ['boya']);
    raiz.remove();
    w.localStorage.clear();
}

// 13 bis. el mundo de cada una, que sale de su carpeta y ningún perfil declara: filtra, agrupa y tiene columna como un campo; y qué
//     filtros tiene la barra y en qué orden lo elige la persona (`[dashboard.filtros]`)
{
    const un = (nombre, mundo, o = {}) => ({ ruta: `casa/${nombre}`, nombre, arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false, estado: 'Activo', estado_completo: 'Activo', mundo,
        valores: { area: nombre === 'faro' ? 'Taller' : 'Huerto' }, plazo: null, ...o });
    const decl = { proyecto: { area: { tipo: 'lista', nombre: 'área', en: '{campo:Área}', vacio: 'sin área', valores: [{ valor: 'Taller' }, { valor: 'Huerto' }] } } };
    const lista = [un('faro', 'trabajo'), un('molino', 'casa'), un('puente', '')];
    const grupos = (html) => [...dom(html).querySelectorAll('.filtros-grupo')].map(g => g.dataset.grupo);
    const opciones = (html) => [...dom(html).querySelectorAll('[data-grupo="campo.mundo"] .filtros-op')].map(o => o.dataset.id.split(':')[1]);
    assert.deepEqual(grupos(P.filtrosProyectos(lista.map(p => ({ ...p, mundo: '' })), decl, 0)), ['campo.area'], 'sin mundos, nada cambia');
    P.mundo.recibir({ mundos: [{ nombre: 'trabajo', color: 'azul' }, { nombre: 'casa', color: 'verde' }], mundos_fuera: '' });
    const todos = P.filtrosProyectos(lista, decl, 2);
    assert.deepEqual(grupos(todos), ['campo.area', 'campo.mundo', 'ver'], 'sin elegir, los que parten la lista');
    assert.deepEqual(opciones(todos), ['trabajo', 'casa', '-'], 'en el orden en que se declaran, y «sin mundo»');
    assert.match(dom(todos).querySelector('[data-id="campo.mundo:-"]').textContent, /sin mundo/);
    assert.deepEqual(grupos(P.filtrosNegocios(lista, decl)), ['campo.area', 'campo.mundo'], 'en las otras listas también');
    // elegidos: esos y en ese orden; uno que esta lista no tiene no estorba, y ninguno es ninguno
    assert.deepEqual(grupos(P.filtrosProyectos(lista, decl, 2, ['cerrados', 'mundo', 'campo:otro'])), ['ver', 'campo.mundo']);
    assert.equal(P.filtrosProyectos(lista, decl, 2, []), '');
    // con un mundo puesto, la página ya filtró: ese filtro no está
    P.mundo.poner('trabajo');
    assert.deepEqual(grupos(P.filtrosProyectos(lista, decl, 0)), ['campo.area']);
    assert.deepEqual(grupos(P.filtrosProyectos(lista, decl, 0, ['mundo'])), []);
    P.mundo.poner('');
    // un perfil que declara su propio `mundo` manda: es el suyo
    const suyo = { proyecto: { mundo: { tipo: 'lista', nombre: 'mundo', en: '{campo:Mundo}', valores: [{ valor: 'a' }, { valor: 'b' }] } } };
    assert.deepEqual(opciones(P.filtrosProyectos(lista.map((p, i) => ({ ...p, valores: { mundo: 'ab'[i % 2] } })), suyo, 0)), ['a', 'b']);

    // la columna, con su nombre en su color; y agrupada
    const col = P.COL.catalogo(lista, decl).find(c => c.clave === 'mundo');
    assert.match(col.celda({ p: lista[0] }).html, /--mundo-c: var\(--azul\).*trabajo/);
    assert.equal(col.celda({ p: lista[2] }).html, '');
    assert.ok(!P.COL.catalogo([lista[2]], decl).some(c => c.clave === 'mundo'), 'sin ninguna de un mundo, no se ofrece');
    const pintar = (o) => P.htmlListaProyectos(lista, '', undefined, lista.length, false, {}, { declaraciones: decl, ...o });
    const secs = (html) => [...dom([html].flat().join('')).querySelectorAll('.proy-sec-cab .item-titulo')].map(x => x.textContent);
    assert.deepEqual(secs(pintar({ agrupar: { proyectos: 'mundo' } })), ['trabajo', 'casa', 'sin mundo']);

    // en la página: filtra, y «ver cerrados» puesto no rige si su filtro no está (no habría cómo apagarlo)
    const raiz = w.document.createElement('div');
    w.document.body.appendChild(raiz);
    const v = P.montarDia(raiz, () => {});
    const conCerrado = [...lista, un('viejo', 'casa', { estado: 'Cerrado', estado_completo: 'Cerrado' })];
    const poner = (filtros) => v.pintar(`<div class="proy-dos"><div class="proy-lista">${[P.htmlListaProyectos(conCerrado, '', undefined, conCerrado.length, false, {}, { declaraciones: decl, ...filtros ? { filtros } : {} })].flat().join('')}</div><div id="proy-det"></div></div>`);
    const visibles = () => [...raiz.querySelectorAll('#proyectos .proy')].filter(f => !f.hidden).map(f => f.dataset.valor.split('/').pop()).sort();
    const clic = (id) => { const el = raiz.querySelector(`.filtros-op[data-id="${id}"]`); el.closest('.filtros-grupo').removeAttribute('data-accion'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
    poner();
    clic('campo.mundo:trabajo');
    assert.deepEqual(visibles(), ['faro']);
    clic('campo.mundo:trabajo');
    clic('ver:cerrados');
    assert.deepEqual(visibles(), ['faro', 'molino', 'puente', 'viejo']);
    poner(['mundo']);
    assert.deepEqual(visibles(), ['faro', 'molino', 'puente'], 'sin su filtro, los cerrados no se ven');
    raiz.remove();
    w.localStorage.clear();
    P.mundo.recibir(undefined);
}

// 14. las celdas que se cambian y las que no, en la pantalla de verdad (PantallaProyectos, la página y web/campos.ts, con
//     un telar de mentira): el área de un proyecto sin área se asigna en su celda (el campo que son las `areas` de su perfil), con las
//     que ya hay o una nueva; una columna calculada no se cambia y su globo dice de dónde sale; un clic en el
//     nombre abre el detalle, y en el resto de la fila no abre nada; y las columnas elegidas, que guarda telar, vuelven al recargar
{
    const esperar = (ms = 15) => new Promise(r => setTimeout(r, ms));
    const en = (dias) => new Date(Date.now() + dias * 864e5).toISOString().slice(0, 10);
    const AREA = { tipo: 'lista', nombre: 'área', plural: 'áreas', en: '{frontmatter:area}', vacio: 'sin área', abierta: true, largo: 60, valores: [{ valor: 'Taller' }, { valor: 'Huerto' }] };
    const un = (slug, area, o = {}) => ({ ruta: `casa/proyectos/${slug}`, nombre: slug, arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false, area,
        estado: 'Activo', estado_completo: 'Activo', version: `v-${slug}`, valores: { area, codigo: '' }, plazo: { inicio: en(-10), fin: en(30), estado: 'en-curso', etapa: 'desarrollo', avance: .4, fuente: 'la Oficina' }, ...o });
    const telar = { columnas: { proyectos: ['etapa', 'area'] }, pedidos: [],
        lista: [un('faro', 'Taller'), un('molino', ''), un('puente', '', { bloqueados: { area: 'lo manda la Oficina: se cambia allá' } })] };
    const antesFetch = globalThis.fetch;
    globalThis.fetch = async (url, o = {}) => {
        const ruta = String(url).replace(/^\/api/, ''), cuerpo = o.body ? JSON.parse(o.body) : undefined;
        const si = (x) => new Response(JSON.stringify(x), { status: 200, headers: { 'Content-Type': 'application/json' } });
        if (o.method === 'PUT' && ruta === '/config/columnas') { telar.columnas = { ...telar.columnas, [cuerpo.lista]: cuerpo.columnas }; return si({ columnas: telar.columnas }); }
        if (o.method === 'PUT' && ruta === '/config/filtros') { telar.filtros = cuerpo.filtros ? { [cuerpo.lista]: cuerpo.filtros } : {}; return si({ filtros: telar.filtros }); }
        if (o.method === 'PUT' && ruta === '/config/agrupar') {
            const { [cuerpo.lista]: _, ...resto } = telar.agrupar ?? {};
            telar.agrupar = cuerpo.por ? { ...resto, [cuerpo.lista]: cuerpo.por } : resto;
            return si({ agrupar: telar.agrupar });
        }
        if (o.method === 'POST') {
            const [, dir, campo] = /^\/objetos\/(.+)\/campos\/([^/]+)$/.exec(ruta);
            const p = telar.lista.find(x => decodeURIComponent(dir).endsWith(x.ruta));
            telar.pedidos.push([p.nombre, campo, cuerpo.valor, cuerpo.version]);
            const antes = p.valores[campo];
            p.valores = { ...p.valores, [campo]: cuerpo.valor }; if (campo === 'area') p.area = cuerpo.valor; p.version += "'";
            return si({ direccion: `proyecto:${p.ruta}`, campo, valor: cuerpo.valor, antes, version: p.version, cambio: true, deshecho: false, subir: true, espera: 10, archivo: '' });
        }
        if (ruta.startsWith('/config')) return si({ columnas: telar.columnas, agrupar: telar.agrupar ?? {}, filtros: telar.filtros ?? {} });
        if (ruta.startsWith('/proyectos')) return si(JSON.parse(JSON.stringify({ proyectos: telar.lista, areas: ['Taller', 'Huerto'], fallas: [],
            campos: { proyecto: { area: AREA, codigo: { tipo: 'texto', nombre: 'código', en: '{campo:Código}', vacio: 'sin código', largo: 12 } } } })));
        return si({ objetos: [], pendientes: [] });
    };
    /** La página, recién cargada: la pantalla de proyectos en el dashboard de verdad. */
    const cargar = async () => {
        w.document.body.innerHTML = '';
        const raiz = w.document.createElement('div');
        w.document.body.appendChild(raiz);
        const enviados = [];
        let pantalla;
        const panel = P.montarDia(raiz, m => { enviados.push(m); if (m.tipo === 'accion') void pantalla.acciones[m.accion]?.(m.valor, m); });
        const t = { panel, pantalla: 'proyectos', ir() {}, teclas: new Map(), dia: () => undefined, general: () => undefined, render() {}, actualizar: async () => {},
            pintar: (h, barra) => { t.barra = barra; panel.pintar(h.join('')); }, parcial: (id, html) => panel.parcial(id, html) };
        P.LP.olvidar();   // la lista es de la página, y esta es otra
        pantalla = new P.PantallaProyectos(t);
        await pantalla.abrir();
        await esperar();
        return { raiz, enviados, pantalla, panel, t, celda: (slug, col) => raiz.querySelector(`[data-valor="casa/proyectos/${slug}"] .col-p[data-col="${col}"]`),
            clic: (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })) };
    };
    P.WC.reiniciar();
    let g = await cargar();
    const columnas = () => [...g.raiz.querySelector('[data-valor="casa/proyectos/faro"]').querySelectorAll('.col-p')].map(c => c.dataset.col);
    assert.deepEqual(columnas(), ['etapa', 'area'], 'las que guarda telar');
    // el área, vacía: dice qué falta y que se cambia; un clic abre su editor y no elige la fila
    const area = g.celda('molino', 'area').querySelector('.celda.editable');
    assert.equal(area.textContent, 'sin área');
    assert.match(area.title, /^área: clic o ⏎ para elegir/);
    g.clic(area);
    await esperar();
    const menu = () => w.document.querySelector('dialog .m-lista');
    assert.deepEqual([...menu().querySelectorAll('.item-titulo')].map(x => x.textContent), ['Taller', 'Huerto', 'otro valor…'], 'las que hay, y cómo se escribe otra');
    assert.ok(!menu().querySelector('.item-meta'), 'sin área, ninguna es la de ahora');
    assert.ok(!g.enviados.some(m => m.accion === 'proy-sel'), 'sin abrir el detalle');
    g.clic(menu().querySelector('.item[data-k="1"]'));
    await esperar(40);
    assert.deepEqual(telar.pedidos, [['molino', 'area', 'Huerto', 'v-molino']], 'se guarda con su versión');
    assert.equal(g.celda('molino', 'area').querySelector('.campo-texto').textContent, 'Huerto');
    assert.equal(g.raiz.querySelector('[data-valor="casa/proyectos/molino"]').getAttribute('data-f-area'), 'Huerto', 'y el filtro por área ya lo cuenta ahí');
    assert.match(g.raiz.querySelector('#campos-pie').textContent, /molino · área: Huerto · deshacer/);
    // una nueva, escrita: se ofrece como valor nuevo, y después la ofrecen los demás
    g.clic(g.celda('molino', 'area').querySelector('.celda'));
    await esperar();
    const filtro = w.document.querySelector('dialog input.buscar');
    const escribir = (x) => { filtro.value = x; filtro.dispatchEvent(new w.Event('input', { bubbles: true })); };
    escribir('huerto');
    assert.equal(menu().querySelectorAll('.item').length, 1, 'una que ya está no se ofrece como nueva');
    escribir('Mar adentro');
    assert.match(menu().textContent, /Mar adentro.*valor nuevo/);
    g.clic(menu().querySelector('.item'));
    await esperar(40);
    assert.deepEqual(telar.pedidos.at(-1).slice(0, 3), ['molino', 'area', 'Mar adentro']);
    g.clic(g.celda('faro', 'area').querySelector('.celda'));
    await esperar();
    assert.match(menu().textContent, /Mar adentro/, 'la ofrecen los demás, sin releer');
    w.document.querySelector('dialog input.buscar').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await esperar();
    // abrir el detalle no cambia las columnas, ni en la lista ni en la tabla extendida (que sigue siéndolo), y un repintado
    // deja la lista corrida donde estaba (componentes/tabla.ts, web/tabla.ts)
    for (const vista of [g.raiz.querySelector('.tabla').dataset.tabla, 'tabla']) {
        g.pantalla.acciones['proy-vista'](vista);
        const marco = () => g.raiz.querySelector('.proy-dos > .proy-lista > .tabla');
        const cols = () => [...marco().querySelectorAll('.encabezado [data-col], .proy:first-of-type [data-col]')].map(c => `${c.dataset.col} ${c.getAttribute('style')}`);
        assert.equal(marco().classList.contains('tabla-grilla'), vista === 'tabla', vista);
        const habia = cols();
        g.clic(g.raiz.querySelector('[data-valor="casa/proyectos/faro"] .item-enlace'));
        await esperar();
        assert.ok(g.raiz.querySelector('#proy-det .det-cab'), `${vista}: abre su detalle al lado`);
        assert.equal(g.raiz.querySelector('.proy-dos').classList.contains('extendida'), vista === 'tabla', `${vista}: sin cambiar de vista`);
        assert.deepEqual(cols(), habia, `${vista}: con las mismas columnas, del mismo ancho`);
        const correr = (m, x, y) => { Object.defineProperty(m, 'clientWidth', { value: 600, configurable: true }); m.scrollLeft = x; m.scrollTop = y; m.dispatchEvent(new w.Event('scroll')); };
        correr(marco(), 120, 40);
        assert.ok(marco().classList.contains('corrida'), `${vista}: corrida, con su línea`);
        const ancho = Object.getOwnPropertyDescriptor(w.HTMLElement.prototype, 'clientWidth') ?? Object.getOwnPropertyDescriptor(w.Element.prototype, 'clientWidth');
        Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get: () => 600, configurable: true });
        g.pantalla.pintar();
        if (ancho) Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', ancho); else delete w.HTMLElement.prototype.clientWidth;
        assert.deepEqual([marco().scrollLeft, marco().scrollTop, marco().classList.contains('corrida')], [120, 40, true], `${vista}: repintada, donde estaba`);
        g.pantalla.acciones['proy-cerrar']();
    }
    // de la tabla a la lista: la vista «lista» de la fila (la pestaña del tipo deja la vista que se tenía)
    g.pantalla.acciones['proy-vista']('lista');
    g.enviados.length = 0;
    // una columna calculada: no es un campo, y su globo dice de dónde sale, o un clic; no abre el detalle
    const etapa = g.celda('faro', 'etapa');
    assert.ok(!etapa.querySelector('.celda'), 'la etapa no se cambia aquí');
    assert.equal(etapa.title, 'desarrollo\nlo dice la Oficina: se cambia allá');
    const n = telar.pedidos.length;
    g.clic(etapa);
    await esperar();
    assert.ok(!menu(), 'sin editor');
    g.clic(etapa.closest('.proy'));
    assert.ok(!g.enviados.some(m => m.accion === 'proy-sel') && !g.raiz.querySelector('#proy-det .det-cab'), 'el resto de la fila no abre nada');
    g.clic(etapa.closest('.proy').querySelector('.item-enlace .item-titulo'));
    await esperar();
    assert.deepEqual(g.enviados.filter(m => m.accion === 'proy-sel').map(m => m.valor), ['casa/proyectos/faro'], 'su nombre abre el detalle');
    assert.ok(g.raiz.querySelector('#proy-det .det-cab'), 'y ahí está');
    assert.equal(g.raiz.querySelector('#proy-det .campo[data-campo="area"] .campo-texto').textContent, 'Taller', 'con su área, que también se cambia ahí');
    // un área que manda otra fuente: no se cambia, dice por qué, y su clic tampoco abre nada
    const ajena = g.celda('puente', 'area').querySelector('.celda');
    assert.ok(ajena.classList.contains('solo-lectura') && ajena.title === 'área: lo manda la Oficina: se cambia allá');
    g.clic(ajena);
    assert.equal(g.enviados.filter(m => m.accion === 'proy-sel').at(-1).valor, 'casa/proyectos/faro', 'sigue el que estaba');
    assert.equal(telar.pedidos.length, n, 'sin escribir nada');
    // elegir otras columnas lo guarda telar; recargada (o abierta en otra máquina), son las mismas
    telar.columnas = { proyectos: ['campo:codigo', 'campo:area', 'avance'] };
    g = await cargar();
    assert.deepEqual(columnas(), ['campo:codigo', 'area', 'avance'], 'vuelven, en su orden; un área elegida cuando era un campo del perfil, también');

    // agrupar, el ícono de al lado: por estado o por un campo, con el de ahora marcado; lo guarda telar y vuelve al recargar
    const secs = () => [...g.raiz.querySelectorAll('#proyectos > .proy-sec-cab .item-titulo')].map(x => x.textContent);
    const boton = () => g.t.barra.acciones.find(a => a.accion === 'proy-agrupar');
    const agrupar = () => void g.pantalla.acciones['proy-agrupar'](undefined, { donde: { x: 10, y: 10 } });
    assert.equal(boton().ayuda, 'agrupar: por estado');
    const opciones = () => [...menu().querySelectorAll('.item-titulo')].map(x => x.textContent);
    agrupar();
    await esperar();
    assert.deepEqual(opciones(), ['por estado', 'por área'], 'como siempre, y los campos que alguno dice: un texto no agrupa');
    g.clic(menu().querySelector('.item[data-k="1"]'));
    await esperar(40);
    assert.deepEqual(telar.agrupar, { proyectos: 'campo:area' });
    const porArea = secs();
    assert.ok(porArea.includes('Taller') && porArea.at(-1) === 'sin área', `por área: ${porArea}`);
    g = await cargar();
    assert.deepEqual(secs(), porArea, 'recargada, igual');
    assert.equal(boton().ayuda, 'agrupar: por área');
    agrupar();
    await esperar();
    g.clic(menu().querySelector('.item[data-k="0"]'));
    await esperar(40);
    assert.deepEqual(telar.agrupar, {}, 'de vuelta a lo de siempre, sin guardar nada');
    assert.deepEqual(secs(), ['en ejecución']);

    // los filtros, el ícono de al lado: los que parten la lista, marcados; quitar uno deja escritos los demás
    const filtros = () => [...g.raiz.querySelectorAll('.proy-filtros .filtros-grupo')].map(x => x.dataset.grupo);
    assert.deepEqual(filtros(), ['campo.area']);
    const elegir = async (nombre) => { g.clic([...menu().querySelectorAll('.item')].find(x => x.querySelector('.item-titulo')?.textContent === nombre)); await esperar(40); };
    void g.pantalla.acciones['proy-filtros'](undefined, { donde: { x: 10, y: 10 } });
    await esperar();
    assert.deepEqual(opciones().slice(0, 2), ['área', 'cerrados']);
    await elegir('área');
    await elegir('quitarlo');
    assert.deepEqual(telar.filtros, { proyectos: ['cerrados', 'desacuerdo'] });
    assert.deepEqual(filtros(), []);
    await elegir('los de siempre');
    assert.deepEqual([telar.filtros, filtros()], [{}, ['campo.area']], 'y de vuelta');
    w.document.querySelector('dialog input.buscar, dialog .m-lista').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await esperar();
    w.document.querySelectorAll('dialog').forEach(d => d.remove());

    // un texto, en su celda: se escribe ahí, sin redibujar la lista; ⎋ deja lo de antes, y un clic afuera, también
    const tecla = (el, key) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const codigo = () => g.celda('faro', 'campo:codigo').querySelector('.celda');
    const fila = g.raiz.querySelector('[data-valor="casa/proyectos/faro"]');
    const quieta = codigo().outerHTML;
    g.clic(codigo());
    const entrada = () => codigo().querySelector('.campo-input');
    assert.ok(entrada() && w.document.activeElement === entrada(), 'en su celda, con el foco');
    assert.ok(fila.isConnected, 'la lista no se redibujó');
    const pon = (x) => { entrada().value = x; entrada().dispatchEvent(new w.Event('input', { bubbles: true })); };
    pon('FARO');
    g.pantalla.pintar();
    assert.ok(entrada().value === 'FARO' && w.document.activeElement === entrada(), 'si el dashboard se redibuja, lo escrito y el foco siguen');
    tecla(entrada(), 'Escape');
    assert.equal(codigo().outerHTML, quieta, '⎋: como estaba');
    g.clic(codigo());
    entrada().dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
    assert.ok(entrada(), 'un clic en lo que se escribe sigue ahí');
    g.raiz.querySelector('.proy-divisor').dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
    assert.ok(!entrada(), 'uno afuera lo suelta');
    // lo que no sirve lo dice el pie, y se sigue escribiendo; ⏎ con uno que sirve lo guarda
    g.clic(codigo());
    pon('UNCODIGOMUYLARGO');
    tecla(entrada(), 'Enter');
    assert.match(g.raiz.querySelector('#campos-pie').textContent, /faro · código: hasta 12 letras/);
    assert.ok(w.document.activeElement === entrada() && entrada().value === 'UNCODIGOMUYLARGO', 'y se sigue escribiendo');
    pon('FARO1');
    tecla(entrada(), 'Enter');
    await esperar(40);
    assert.deepEqual(telar.pedidos.at(-1).slice(0, 3), ['faro', 'codigo', 'FARO1']);
    assert.equal(codigo().querySelector('.campo-texto').textContent, 'FARO1');
    assert.match(g.raiz.querySelector('#campos-pie').textContent, /faro · código: FARO1 · deshacer/);
    P.WC.reiniciar();
    globalThis.fetch = antesFetch;
    w.document.body.innerHTML = '';
}

// 15. en las otras subvistas: el área también en los negocios y las iniciativas; en una iniciativa, los campos que
//     declare su perfil (la próxima decisión, el peso); lo del CRM solo se lee, y dice de dónde sale
{
    const AREA = { tipo: 'lista', nombre: 'área', en: '{frontmatter:area}', vacio: 'sin área', abierta: true, valores: [] };
    const celda = (q, k) => `<span class="celda editable" data-campo="${k}">${q.valores?.[k] ?? 'vacío'}</span>`;
    const neg = { ruta: 'casa/negocios/a', nombre: 'a', arquetipo: 'deal', estado: 'Negociación', modificado: null, hilo: '', vivo: false, filas: { monto: '4.780 CLF' } };
    const hn = dom(P.htmlNegocios([neg], '', undefined, { elegidas: ['area', 'monto', 'probabilidad'], declaraciones: { deal: { area: AREA } }, celdas: { campo: celda } }).join(''));
    assert.ok(hn.querySelector('[data-col="area"] .celda[data-campo="area"]'), 'el área de un negocio');
    assert.equal(hn.querySelector('.proy [data-col="monto"]').title, '4.780\nlo dice su CRM, en la fila «Monto» de su ficha: se cambia allá');
    assert.match(hn.querySelector('.proy [data-col="probabilidad"]').title, /^lo dice su CRM/, 'una vacía que no se cambia, también lo dice');
    const ini = { ruta: 'casa/ini/a', nombre: 'a', arquetipo: 'iniciativa', modificado: null, hilo: '', vivo: false, frontmatter: { peso: 'alto' }, valores: { peso: 'alto' } };
    const decl = { iniciativa: { proxima_decision: { tipo: 'texto', nombre: 'próxima decisión' }, peso: { tipo: 'lista', nombre: 'peso', vacio: 'sin peso', valores: [{ valor: 'alto' }] }, area: AREA } };
    const cat = P.catalogoIniciativas([ini], '', { declaraciones: decl }).map(c => c.clave);
    assert.ok(['campo:proxima_decision', 'campo:peso', 'area'].every(k => cat.filter(x => x === k).length === 1) && !cat.includes('proxima'), 'cada una, una vez; la que declara su perfil, como cualquier otra');
    const hi = dom(P.htmlIniciativas([ini], '', { elegidas: ['campo:peso', 'campo:proxima_decision', 'area'], declaraciones: decl, celdas: { campo: celda } }));
    assert.deepEqual([...hi.querySelectorAll('.proy .col-p')].map(c => [c.dataset.col, c.querySelector('.celda')?.dataset.campo]),
        [['campo:peso', 'peso'], ['campo:proxima_decision', 'proxima_decision'], ['area', 'area']], 'se cambian en su celda');
}

// la celda elegida con el teclado, a la vista (web/tabla.ts): la que quedó bajo el nombre fijo o pasado el borde corre la
// tabla lo justo; la que ya se ve, o la que va fija con el nombre, no la mueve
{
    const d = dom('<div class="tabla" data-tabla="x"><div class="item proy"><span class="item-texto"><i class="celda"></i></span><span class="item-fin"><b class="celda"></b></span></div></div>');
    const t = d.querySelector('.tabla'), c = d.querySelector('b'), tablas = P.montarTablas(d);
    const pos = (el, left, right) => { el.getBoundingClientRect = () => ({ left, right, width: right - left }); };
    Object.defineProperty(t, 'clientWidth', { value: 600 });
    pos(t, 100, 700); pos(d.querySelector('.item-texto'), 100, 400);
    for (const [izq, der, queda] of [[350, 450, 150], [650, 760, 260], [450, 550, 200]]) {
        t.scrollLeft = 200; pos(c, izq, der);
        tablas.aLaVista(c);
        assert.equal(t.scrollLeft, queda, `una celda de ${izq} a ${der}`);
    }
    pos(d.querySelector('i'), 50, 90);
    tablas.aLaVista(d.querySelector('i'));
    assert.equal(t.scrollLeft, 200, 'una fija no corre la tabla');
}

// 22. telar no responde a tiempo: ni la lista ni el detalle lo dicen por su cuenta; lo dice la franja (web/avisos.ts), una
//     vez aunque sean varios pedidos; la lista recordada se sigue viendo, se insiste sola y, al llegar, el aviso se va. Un
//     error que telar sí contesta queda en la pantalla
{
    const esperar = (ms = 15) => new Promise(r => setTimeout(r, ms));
    const antes = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout, setInterval: globalThis.setInterval };
    const reintentos = [];
    globalThis.setTimeout = (f, ms, ...x) => ms >= 10000 ? (reintentos.push(f), 0) : antes.setTimeout(f, ms, ...x);
    globalThis.setInterval = () => 0;
    const si = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } });
    const faro = { ruta: 'casa/proyectos/faro', nombre: 'faro', arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false, area: '', estado: 'Activo', estado_completo: 'Activo' };
    let como = 'tarda';
    globalThis.fetch = async (url) => {
        const pesado = /^\/api\/(proyectos|objetos\/tarea:)/.test(String(url));
        if (pesado && como === 'tarda') throw new DOMException('signal timed out', 'TimeoutError');
        if (pesado && como === 'error') return si({ detail: 'el perfil no se pudo leer' }, 500);
        if (String(url).startsWith('/api/proyectos')) return si({ proyectos: [faro], areas: [], fallas: [], campos: {} });
        return si({ objetos: [], pendientes: [] });
    };
    const cargar = async () => {
        w.document.body.innerHTML = '';
        const raiz = w.document.createElement('div');
        w.document.body.appendChild(raiz);
        let pantalla;
        const panel = P.montarDia(raiz, m => { if (m.tipo === 'accion') void pantalla.acciones[m.accion]?.(m.valor, m); });
        const t = { panel, pantalla: 'proyectos', ir() {}, teclas: new Map(), dia: () => undefined, general: () => undefined, render() {}, actualizar: async () => {},
            pintar: h => panel.pintar(h.join('')), parcial: (id, html) => panel.parcial(id, html) };
        P.LP.olvidar();   // la lista es de la página, y esta es otra
        pantalla = new P.PantallaProyectos(t);
        await pantalla.abrir();
        await esperar();
        return { raiz, pantalla, t };
    };
    const tarda = () => P.AV.vigentes().filter(a => a.clave === 'tarda');
    w.sessionStorage?.clear(); globalThis.sessionStorage?.clear?.();
    P.vigilar();

    // sin nada recordado: «leyendo los proyectos…», sin el error
    let g = await cargar();
    assert.match(g.raiz.textContent, /leyendo los proyectos…/);
    assert.doesNotMatch(g.raiz.textContent, /no respondió|timed out/);
    assert.equal(g.raiz.querySelector('.fila.falla'), null, 'la lista no tiene la fila de falla');
    assert.equal(tarda().length, 1, 'la franja lo dice una vez, aunque no llegaron la lista ni los pendientes');
    assert.equal(tarda()[0].texto, 'telar tarda en responder');
    assert.match(tarda()[0].datos.map(d => d.texto).join(", "), /los proyectos/); assert.match(tarda()[0].datos.map(d => d.texto).join(", "), /los pendientes/);

    // insiste sola, y al llegar se ve la lista y el aviso se va
    como = 'bien';
    assert.equal(reintentos.length, 2, 'la lista y los pendientes');
    for (const f of reintentos.splice(0)) f();
    await esperar(40);
    assert.ok(g.raiz.querySelector('[data-valor="casa/proyectos/faro"]'), 'la lista, sola');
    assert.equal(tarda().length, 0, 'llegó: el aviso se va');

    // vuelve a tardar con una lista leída (hace rato: una de recién no se pide): se sigue viendo, y el detalle no dice el
    // error ni «nada pendiente»
    como = 'tarda';
    const reloj = Date.now;
    Date.now = () => reloj() + P.LP.VALE + 1000;
    await g.pantalla.abrir();
    Date.now = reloj;
    g.pantalla.acciones['proy-ver']?.('casa/proyectos/faro', {});
    await g.pantalla.ver('casa/proyectos/faro', false);
    await esperar(40);
    assert.ok(g.raiz.querySelector('[data-valor="casa/proyectos/faro"]'), 'la de antes se sigue viendo');
    assert.equal(g.raiz.querySelector('.fila.falla, .vacio.falla'), null);
    const pane = g.raiz.querySelector('[data-pane="pendientes"]');
    assert.match(pane.textContent, /leyendo…/, 'no se leyeron: no es que no haya');
    assert.equal(tarda().length, 1);

    // se fue de la pantalla: lo que quedaba por insistir se suelta
    g.t.pantalla = 'otra';
    let pedidos = 0; const f1 = globalThis.fetch; globalThis.fetch = (...x) => { pedidos++; return f1(...x); };
    for (const f of reintentos.splice(0)) f();
    await esperar();
    assert.equal(pedidos, 0);
    globalThis.fetch = f1;

    // telar contestó con un error: eso sí se dice en la pantalla, y la franja no habla de tardar
    como = 'error';
    g = await cargar();
    assert.match(g.raiz.querySelector('.fila.falla').textContent, /el perfil no se pudo leer/);
    assert.equal(tarda().length, 0);

    // el almacén: lo que nadie vuelve a pedir se olvida; sin red no es tardar, y los hilos los mira el aviso de la conexión
    const T = new P.Tarda();
    assert.equal(T.leida('/proyectos', 'red', 0), false); assert.equal(T.leida('/hilos', 'tiempo', 0), false);
    assert.equal(T.aviso(0), undefined);
    T.leida('/proyectos', 'tiempo', 1000); T.leida('/proyectos', 'tiempo', 5000);
    assert.equal(T.aviso(6000).desde, 1000, 'desde la primera vez');
    assert.equal(T.aviso(5001 + P.OLVIDO), undefined);
    Object.assign(globalThis, antes);
}

// 23. un campo que vive en la tabla de campos del documento (`en: "{campo:Estado}"`): al cambiarlo, la lista pone al tiro lo
//     que telar lee de esa fila (tabla-proyecto.ts): el estado (o la Etapa, sin Estado), el cliente del nombre y lo de los
//     negocios. Uno con plazo sigue en la sección de su plazo
{
    const ESTADO = { tipo: 'lista', nombre: 'estado', en: '{campo:Estado}', valores: ['Activo', 'En pausa', 'Terminado'].map(valor => ({ valor })) };
    const texto = (fila) => ({ tipo: 'texto', nombre: fila, en: `{campo:${fila}}` });
    const campos = { encargo: { estado: ESTADO, cliente: texto('Cliente'), monto: texto('Monto') }, venta: { etapa: texto('Etapa') },
        propio: { estado: { tipo: 'lista', nombre: 'estado', en: '{frontmatter:estado}', valores: [{ valor: 'en ejecución', clase: 'curso' }] }, fase: texto('Estado') } };
    const u = (slug, o = {}) => ({ ruta: `casa/${slug}`, direccion: `proyecto:casa/${slug}`, nombre: `Vivero · ${slug}`, cliente: 'Vivero', interno: false, arquetipo: 'encargo',
        modificado: null, hilo: '', vivo: false, estado: 'Activo', estado_completo: 'Activo', version: 'v1', valores: { estado: 'Activo', cliente: 'Vivero', monto: '' }, plazo: null, ...o });
    const pantalla = new P.PantallaProyectos({ pantalla: 'otra' });
    const con = (...lista) => { P.LP.recibir({ proyectos: lista, campos }, {}); return lista; };
    const poner = (p, campo, valor) => pantalla.poner(p.direccion, campo, valor);
    const [riego, otro] = con(u('riego'), u('cerco'));
    const fila = () => dom(P.htmlListaProyectos(pantalla.lista, '', undefined, 2).join('')).querySelector('.proy[data-valor="casa/riego"]');
    assert.equal(fila().dataset.sec, 'curso');
    poner(riego, 'estado', 'Terminado');
    assert.deepEqual([riego.estado, riego.estado_completo, P.seccionDe(riego), fila().dataset.sec], ['Terminado', 'Terminado', 'terminado', 'terminado'], 'cambia de sección al tiro');
    assert.equal(P.seccionDe(otro), 'curso', 'solo ella');
    const va = dom(P.htmlDetalleProyecto({ p: riego, pendientes: [], aviso: '', readme: '' })).querySelector('.det-va-texto').textContent;
    assert.match(va, /terminado/i, 'y el detalle lo dice');
    poner(riego, 'estado', 'Activo');
    assert.equal(fila().dataset.sec, 'curso', 'deshacerlo (o que no se guarde) la devuelve');
    // corto y entero, como los arma telar (telar.ordenes.proyectos)
    poner(riego, 'estado', '~~Activo~~ **16-oct: en pausa**, hasta marzo');
    assert.deepEqual([riego.estado, riego.estado_completo, P.seccionDe(riego)], ['En pausa', '**16-oct: en pausa**, hasta marzo', 'pausado']);
    // con plazo, la sección la da su plazo: cambia lo que dice su estado, no dónde va
    const [conPlazo] = con(u('muro', { plazo: { inicio: '2020-01-01', fin: '2099-01-01', estado: 'en-curso', etapa: 'desarrollo', avance: null, fuente: 'la Oficina' } }));
    poner(conPlazo, 'estado', 'Terminado');
    assert.deepEqual([conPlazo.estado, P.seccionDe(conPlazo)], ['Terminado', 'curso']);
    // la Etapa es su estado si no hay Estado, y solo entonces
    const [sola, ambas] = con(u('a', { arquetipo: 'venta', estado: 'Propuesta', estado_completo: 'Propuesta', valores: { etapa: 'Propuesta' }, filas: { etapa: 'Propuesta' } }),
        u('b', { arquetipo: 'venta', valores: { etapa: 'Propuesta' }, filas: { etapa: 'Propuesta' } }));
    for (const p of [sola, ambas]) poner(p, 'etapa', 'Negociación');
    assert.deepEqual([sola.estado, sola.filas.etapa, ambas.estado, ambas.filas.etapa], ['Negociación', 'Negociación', 'Activo', 'Negociación']);
    // el cliente va adelante del nombre; sin él, el nombre solo, y vuelve. Lo de los negocios, en sus filas
    const [x] = con(u('riego'), u('cerco'));
    poner(x, 'cliente', 'Molino, gerencia'); assert.deepEqual([x.cliente, x.nombre], ['Molino', 'Molino · riego']);
    poner(x, 'cliente', ''); assert.deepEqual([x.cliente, x.nombre, x.interno], ['', 'riego', true]);
    poner(x, 'cliente', 'Vivero'); assert.deepEqual([x.cliente, x.nombre, x.interno], ['Vivero', 'Vivero · riego', false]);
    poner(x, 'monto', '400 CLF'); assert.equal(P.montoDe(x).monto, '400');
    poner(x, 'monto', ''); assert.equal(P.montoDe(x).monto, '');
    // con estado propio, la fila Estado es lo de su fuente: él sigue mandando, y se dice si ya no calza
    const f = { quien: 'su documento', estado: 'Activo', completo: 'Activo', clase: 'curso', dice: 'Activo', aviso: '' };
    const [propio] = con(u('c', { arquetipo: 'propio', estado: 'En ejecución', valores: { estado: 'en ejecución', fase: 'Activo' }, estado_fuente: f,
        estado_propio: { valor: 'en ejecución', nombre: 'en ejecución', clase: 'curso', desde: '', por: '', calza: true, fuente: 'su documento', dice: 'Activo' } }));
    poner(propio, 'fase', 'Terminado');
    assert.deepEqual([propio.estado, P.seccionDe(propio), propio.estado_propio.calza, P.desacuerdo(propio)], ['En ejecución', 'curso', false, 'su documento dice: Terminado']);
}

// 23b. un campo en capas (telar.capas): la lista y la ficha dicen lo que rige y de dónde sale; las capas no tienen fila propia
//      en la ficha, y sí su columna; poner una nueva deja al día la unidad entera
{
    const persona = (o) => ({ tipo: 'persona', valores: [{ valor: 'Ana' }, { valor: 'Bruno' }], ...o });
    const campos = { venta: { responsable: persona({ nombre: 'responsable', en: '{frontmatter:responsable}', vacio: 'sin responsable' }),
        asignado: persona({ nombre: 'agenda: asignado a', en: '{frontmatter:asignado}', vacio: 'sin asignar', capa_de: 'responsable' }) } };
    const capas = (mano, valor, conflicto) => ({ mano, de: mano ? 'mano' : 'asignado', origen: mano ? 'a mano' : 'agenda: asignado a', pila: [{ campo: 'asignado', nombre: 'agenda: asignado a', valor }],
        ...(conflicto ? { conflicto: { campo: 'asignado', nombre: 'agenda: asignado a', valor, actualiza: 'asignado', a_proposito: false } } : {}) });
    const p = { ruta: 'casa/faro', direccion: 'proyecto:casa/faro', nombre: 'faro', interno: true, arquetipo: 'venta', modificado: null, hilo: '', vivo: false, estado: 'Activo', estado_completo: 'Activo',
        version: 'v1', plazo: null, frontmatter: { responsable: 'Ana', asignado: 'Bruno' }, valores: { responsable: 'Ana', asignado: 'Bruno' },
        bloqueados: { asignado: 'es una capa de «responsable»' }, capas: { responsable: capas('Ana', 'Bruno', true) } };
    const pantalla = new P.PantallaProyectos({ pantalla: 'otra' });
    P.LP.recibir({ proyectos: [p], campos }, {});
    pantalla.usarCampos();
    const ficha = () => dom(P.htmlDetalleProyecto({ p, pendientes: [], aviso: '', readme: '', direccion: p.direccion, campos: Object.keys(campos.venta) }));
    assert.deepEqual([...ficha().querySelectorAll('.det-campos .campo')].map(x => x.dataset.campo), ['responsable'], 'una capa va en la de su campo');
    assert.equal(ficha().querySelector('.campo .campo-valor').textContent, 'Ana · a mano');
    assert.match(ficha().querySelector('.campo-conflicto').textContent, /agenda: asignado a dice «Bruno» · actualizar agenda: asignado a · dejar así, a propósito/);
    const fila = () => dom(P.htmlNegocios([p], '', undefined, { elegidas: ['dueno', 'campo:asignado'], declaraciones: campos, celdas: pantalla.celdas() }).join('')).querySelector('.proy');
    assert.equal(fila().querySelector('[data-col="dueno"] .campo-texto').textContent, 'Ana · a mano');
    assert.ok(fila().querySelector('[data-col="dueno"] .campo-fin.tono-atencion'), 'y avisa');
    assert.equal(fila().querySelector('[data-col="campo:asignado"] .campo-texto').textContent, 'Bruno', 'la capa, en su columna si se la elige');
    // se quita lo dicho a mano: rige la capa, y el documento ya no dice nada
    pantalla.poner(p.direccion, 'responsable', 'Bruno', 'v2', capas('', 'Bruno'));
    assert.deepEqual([p.valores.responsable, p.frontmatter.responsable, p.version], ['Bruno', undefined, 'v2']);
    assert.equal(fila().querySelector('[data-col="dueno"] .campo-texto').textContent, 'Bruno · agenda: asignado a');
    // se actualizó la capa: su columna también lo dice
    pantalla.poner(p.direccion, 'responsable', 'Ana', 'v3', capas('Ana', 'Ana'));
    assert.deepEqual([p.valores.asignado, p.frontmatter.asignado, p.frontmatter.responsable], ['Ana', 'Ana', 'Ana']);
    assert.ok(!ficha().querySelector('.campo-conflicto'));
    P.WC.usar(null); P.WC.reiniciar();
}

// 24. al día sola (web/cambios.ts): un aviso de `proyectos` relee solo esa unidad, sin perder el lugar; lo que la página misma
//     guardó no relee nada; lo que llega mientras se guarda espera; y al volver a la pantalla solo se pide si quedó atrás
{
    const C = P.CAM;
    const antes = { fetch: globalThis.fetch, setInterval: globalThis.setInterval };
    globalThis.setInterval = () => 0;
    C.olvidarTodo(); P.LP.olvidar(); P.WC.reiniciar(); w.sessionStorage?.clear(); globalThis.sessionStorage?.clear?.();
    const tanda = () => new Promise(r => setTimeout(r, C.JUNTAR + 60));
    const u = (slug, o = {}) => ({ ruta: `casa/${slug}`, direccion: `proyecto:casa/${slug}`, nombre: slug, arquetipo: 'proyecto', modificado: null, hilo: '', vivo: false,
        estado: 'Activo', estado_completo: 'Activo', area: '', version: 'v1', valores: { estado: 'Activo' }, ...o });
    let unidades = [u('faro'), u('molino'), u('puente')], cambios = [], n = 1, pedidos = [], alGuardar = async () => {};
    const campos = { proyecto: { estado: { tipo: 'texto', nombre: 'estado', en: '{campo:Estado}' } } };
    /** algo cambió en el disco y telar lo numeró; el aviso llega aparte (`avisar`) */
    const numerar = (slug, que) => cambios.push({ n: ++n, direccion: `proyecto:casa/${slug}`, que });
    const avisar = () => C.ver(C.deAviso(`proyectos:${n}:a`));
    globalThis.fetch = async (url, o = {}) => {
        const q = new URL(String(url), 'http://x');
        const numeros = () => `proyectos=${n}:a,tareas=1:t`;
        const si = (x, cabecera = numeros()) => new Response(JSON.stringify(x), { headers: { 'Content-Type': 'application/json', 'X-Telar-Cambios': cabecera } });
        if (o.method === 'POST') {
            await alGuardar();
            const { valor } = JSON.parse(o.body);
            numerar('molino', 'estado');
            return si({ direccion: 'proyecto:casa/molino', campo: 'estado', valor, antes: 'Activo', version: 'v2', cambio: true, deshecho: false, subir: true, espera: 0, archivo: '' });
        }
        pedidos.push(q.pathname.replace('/api', '') + q.search);
        if (q.pathname === '/api/cambios') return si({ coleccion: 'proyectos', serie: 'a', desde: 0, hasta: n, todo: false, cambios: cambios.filter(c => c.n > Number(q.searchParams.get('desde'))) });
        if (q.pathname === '/api/proyectos') {
            const solo = q.searchParams.getAll('solo');
            return si({ proyectos: structuredClone(unidades.filter(x => !solo.length || solo.includes(x.direccion))), areas: [], fallas: [], campos });
        }
        return si({ objetos: [], pendientes: [] });
    };
    const listas = () => pedidos.filter(x => x.startsWith('/proyectos'));
    w.document.body.innerHTML = '';
    const raiz = w.document.createElement('div');
    w.document.body.appendChild(raiz);
    let pantalla;
    const panel = P.montarDia(raiz, m => { if (m.tipo === 'accion') void pantalla.acciones[m.accion]?.(m.valor, m); });
    const t = { panel, pantalla: 'proyectos', ir(x) { this.pantalla = x; }, teclas: new Map(), dia: () => undefined, general: () => undefined, render() {}, actualizar: async () => {},
        pintar: h => panel.pintar(h.join('')), parcial: (id, html) => panel.parcial(id, html) };
    pantalla = new P.PantallaProyectos(t);
    for (const s of [...P.LP.seguidas(), ...pantalla.seguidas()]) C.seguir(s);
    await pantalla.abrir();
    await tanda();
    assert.deepEqual(listas(), ['/proyectos'], 'al entrar, entera, y sus propios números no la piden otra vez');
    const estado = slug => raiz.querySelector(`.proy[data-valor="casa/${slug}"]`)?.dataset.sec;
    assert.equal(estado('faro'), 'curso');

    // alguien editó el documento de una, borró otra y agregó una: se piden esas tres, y cada una queda como es
    pedidos = [];
    unidades = [u('faro', { estado: 'Terminado', estado_completo: 'Terminado' }), u('molino'), u('cerco')];
    for (const x of ['faro', 'puente', 'cerco']) numerar(x, 'documento');
    avisar(); avisar();
    await tanda();
    assert.deepEqual(listas(), ['/proyectos?solo=proyecto%3Acasa%2Ffaro&solo=proyecto%3Acasa%2Fpuente&solo=proyecto%3Acasa%2Fcerco'], 'una lectura, de esas');
    assert.equal(estado('faro'), 'terminado');
    assert.deepEqual(pantalla.lista.map(x => x.nombre), ['faro', 'molino', 'cerco']);
    assert.equal(pedidos.filter(x => x.startsWith('/objetos/tarea')).length, 1, 'y sus casillas, que pueden ser otras');

    // lo propio: guardar un campo sube el número, y no relee nada, ni cuando llega su aviso
    pedidos = [];
    await P.WC.guardar('proyecto:casa/molino', 'estado', 'Terminado', 'fila');
    avisar();
    await tanda();
    assert.deepEqual(pedidos, [], 'lo que la página escribió ya lo tiene');
    assert.equal(estado('molino'), 'terminado');

    // el aviso de lo propio llega antes que la respuesta, con otro cambio entre medio: espera a guardar, y relee esas dos
    unidades = [u('faro', { estado: 'En pausa', estado_completo: 'En pausa' }), u('molino', { estado: 'Activo', version: 'v2' }), u('cerco')];
    alGuardar = async () => { numerar('faro', 'documento'); avisar(); await tanda(); assert.deepEqual(pedidos, [], 'mientras se guarda, nada'); };
    await P.WC.guardar('proyecto:casa/molino', 'estado', 'Activo', 'fila');
    await tanda();
    assert.equal(listas().length, 1);
    assert.match(listas()[0], /faro.*molino/);
    assert.equal(estado('faro'), 'pausado');

    // fuera de la pantalla no se lee; al volver, solo lo que falta o, si no falta nada, nada
    pedidos = [];
    t.pantalla = 'todo';
    numerar('cerco', 'documento'); avisar();
    await tanda();
    assert.deepEqual(pedidos, []);
    await pantalla.abrir();
    await tanda();
    assert.equal(listas().length, 1, 'quedó atrás');
    pedidos = [];
    await pantalla.abrir();
    await tanda();
    assert.deepEqual(listas(), [], 'al día: se ve lo que se tiene');

    // los hilos, del modelo que la página ya sigue: sin pedir nada
    P.modelo.leido = true;
    P.modelo.hilos = [{ nombre: 'Faro', relativa: 'casa/faro', vinculado: true, vivo: true }];
    pantalla.alCambiarHilos();
    assert.deepEqual([pantalla.lista[0].hilo, pantalla.lista[0].vivo], ['Faro', true]);
    P.modelo.hilos = [{ nombre: 'Faro', relativa: 'casa/faro', vinculado: true, vivo: false, sesiones: ['s1'] }];
    pantalla.alCambiarHilos();
    assert.deepEqual([pantalla.lista[0].hilo, pantalla.lista[0].vivo], ['Faro', false], 'cerrado: el que se retoma');
    // cuál, con la regla de telar (telar.hilo_unidad): ni un hijo ni uno sin conversación; el vivo más reciente; el cerrado, después
    const hilo = (nombre, o) => ({ nombre, relativa: 'casa/faro', vinculado: true, vivo: true, de_unidad: true, sesiones: ['s'], ...o });
    const con = (...hilos) => { P.modelo.hilos = hilos; pantalla.alCambiarHilos(); const { hilo, vivo, hilo_en } = pantalla.lista[0]; return [hilo, vivo, hilo_en ?? '']; };
    const viejo = '2026-12-01T10:00:00', nuevo = '2026-12-05T10:00:00';
    Object.assign(pantalla.lista[0], { hilo: 'Faro', vivo: false });
    assert.deepEqual(con(hilo('Hijo', { de_unidad: false, actividad: nuevo }), hilo('Faro', { vivo: false })), ['Faro', false, ''], 'el hijo vivo no tapa al suyo');
    assert.deepEqual(con(hilo('Uno', { actividad: viejo }), hilo('Dos', { actividad: nuevo })), ['Dos', true, ''], 'de dos vivos, el más reciente');
    assert.deepEqual(con(hilo('Uno', { actividad: viejo }), hilo('Dos', { actividad: nuevo, vivo: false })), ['Uno', true, ''], 'el vivo, antes');
    assert.deepEqual(con(hilo('Uno', { vivo: false, actividad: viejo }), hilo('Dos', { vivo: false, actividad: nuevo })), ['Uno', false, ''], 'al cerrarse, el suyo sigue siendo él: cuál de los cerrados es lo dice telar');
    assert.deepEqual(con(hilo('Uno', { vivo: false, dueno: 'servidor' })), ['Uno', false, 'servidor'], 'y dónde vive');
    assert.deepEqual(con(hilo('Uno', { vivo: false, sesiones: [] })), ['', false, ''], 'sin conversación no se retoma: no lo nombra');
    assert.deepEqual(con(hilo('Uno', { vivo: false })), ['', false, ''], 'y uno cerrado que telar no dijo, tampoco');
    // uno de otra máquina que aquí no se conoce: lo dijo telar, y se queda; uno vivo aquí le gana
    Object.assign(pantalla.lista[0], { hilo: 'Lejano', vivo: false, hilo_en: 'servidor' });
    assert.deepEqual(con(hilo('Uno', { vivo: false })), ['Lejano', false, 'servidor']);
    assert.deepEqual(con(hilo('Uno', {})), ['Uno', true, '']);
    assert.deepEqual(listas(), []);
    P.modelo.leido = false; P.modelo.hilos = [];
    C.olvidarTodo(); P.WC.reiniciar(); Object.assign(globalThis, antes);
    w.document.body.innerHTML = '';
}

console.log('proyectos: ok');
