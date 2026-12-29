// Prueba de los tipos de la pantalla de proyectos (src/web/listas.ts) y de ⚙ proyectos (src/vistas/dashboard/config/proyectos*.ts):
// 1. Los declarados mandan; sin ninguno, los del modo puesto, como antes; sin eso, uno con todas; y en los dos casos, las fichas
//    de los productos aparte, en un tipo «productos», y en ningún otro.
// 2. Elegir un ícono: se busca por lo que dice, ⏎ elige el primero, un clic elige, ⎋ no elige nada.
// 3. ⚙ proyectos › tipos: todo con clics, cada uno manda lo suyo, uno a la vez, y repinta con lo que contesta; si falla, nada
//    cambia. Lo que un modo todavía dice se ve ahí, y se quita. Y sus otras pestañas: las columnas, la agrupación y los
//    filtros de cada lista en uso, los campos de cada repositorio y lo que se le dice al agente.
// 4. La pantalla de proyectos, entera: una pestaña por tipo con unidades en el mundo puesto, con su ícono; y cambiar el tipo
//    de una unidad la pasa de pestaña al tiro.
// Corre en Node: npm run prueba:listas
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
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'listas-')), 'listas.cjs');
await build({ stdin: { contents: [
    "export * as L from './web/listas';",
    "export * as LP from './web/proyectos-lista';",
    "export * as modos from './web/modos';",
    "export * as G from './componentes/iconos-grilla';",
    "export { elegirIcono } from './web/elegir-icono';",
    "export * as ui from './web/ui';",
    "export { I } from './web/iconos';",
    "export { camposQueFiltran } from './vistas/dashboard/campos-grupo';",
    "export { Configuracion } from './vistas/dashboard/config/configuracion';",
    "export * as mundo from './web/mundo';",
    "export * as WC from './web/campos';",
    "export { PantallaProyectos, textoNegocios } from './vistas/dashboard/proyectos';",
].join('\n'), resolveDir: src, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning',
    loader: { '.css': 'empty' } });

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'localStorage']) globalThis[k] = k === 'window' ? w : w[k];
for (const k of ['innerWidth', 'innerHeight']) globalThis[k] ??= w[k];
for (const k of ['Event', 'KeyboardEvent', 'MouseEvent']) globalThis[k] = w[k];
globalThis.requestAnimationFrame ??= f => setTimeout(f);
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
globalThis.CSS ??= { escape: t => String(t).replace(/["\\]/g, '\\$&') };
for (const k of ['HTMLElement', 'HTMLDetailsElement', 'HTMLTextAreaElement', 'HTMLInputElement', 'HTMLAnchorElement', 'Element', 'Node']) globalThis[k] ??= w[k];
globalThis.getComputedStyle ??= w.getComputedStyle.bind(w);

/** lo que contesta la API: por «MÉTODO ruta» */
const API = {};
const pedidos = [];
globalThis.fetch = async (url, o = {}) => {
    const ruta = String(url).replace(/^.*\/api/, '').split('?')[0];
    const metodo = o.method ?? 'GET';
    const cuerpo = o.body ? JSON.parse(o.body) : undefined;
    pedidos.push({ metodo, ruta, cuerpo });
    const r = API[`${metodo} ${ruta}`]?.(cuerpo);
    const [status, datos] = Array.isArray(r) ? r : [r === undefined ? 404 : 200, r ?? { detail: 'no hay' }];
    return new Response(JSON.stringify(datos), { status, headers: { 'content-type': 'application/json' } });
};
const P = require(salida);
const { L, modos } = P;
const dom = html => { const d = w.document.createElement('div'); d.innerHTML = html; return d; };
const modo = valores => modos.recibir([{ clave: 'tactica', nombre: 'táctica', base: '', de_fabrica: false, cambiado: true, valores }]);
const u = (arquetipo, lista) => ({ arquetipo, ...lista !== undefined ? { lista } : {} });

// ── 0. el tipo no filtra ni agrupa: es la pestaña ──
{
    const campo = nombre => ({ tipo: 'lista', nombre, valores: [{ valor: 'a' }, { valor: 'b' }] });
    const ps = [{ ruta: 'x', arquetipo: 'obra', valores: { area: 'a', lista: 'b' } }];
    assert.deepEqual(P.camposQueFiltran(ps, { obra: { area: campo('área'), lista: campo('tipo') } }).map(([k]) => k), ['area']);
}

// ── 1. de dónde salen ──
const TIPOS = [{ clave: 'obras', nombre: 'obras', icono: 'planeta', forma: 'proyectos' }, { clave: 'ventas', nombre: 'por cerrar', icono: 'no-hay', forma: 'negocios' },
    { clave: 'cursos', nombre: 'cursos', icono: 'documento', forma: 'proyectos' }];
{
    const de = a => L.listaDe(typeof a === 'string' ? u(a) : a)?.clave;
    const prod = { arquetipo: 'servicio', producto: 'servicios' };
    modo({});
    assert.deepEqual(L.todas().map(x => x.clave), ['proyectos'], 'sin nada dicho, uno solo');
    assert.deepEqual(['trato', 'servicio'].map(de), ['proyectos', 'proyectos'], 'con todas: un servicio que no es un producto es uno más');
    L.recibir(undefined, [u('trato'), prod]);
    assert.deepEqual(L.todas().map(x => [x.clave, x.forma]), [['proyectos', 'proyectos'], ['productos', 'productos']], 'las fichas de los productos, aparte');
    assert.deepEqual([de(prod), L.enLista(prod, 'proyectos'), L.enLista(u('trato'), 'productos')], ['productos', false, false]);
    assert.equal(L.iconoDeLista(L.todas()[1]), P.I.paquete);
    modo({ proyectos: 'proyecto, mejora, servicio', negocios: 'trato', iniciativas: 'mejora' });
    assert.deepEqual(['proyecto', 'trato', 'mejora', 'nota'].map(de), ['proyectos', 'negocios', 'iniciativas', undefined], 'lo dice el modo');
    assert.equal(L.enLista(u('mejora'), 'proyectos'), false, 'una iniciativa no es además un proyecto');
    assert.deepEqual([de(prod), de('servicio')], ['productos', 'proyectos'], 'un producto no es un proyecto aunque el modo nombre su arquetipo');
    assert.deepEqual(L.todas().map(x => x.clave), ['proyectos', 'negocios', 'iniciativas', 'productos']);
    L.recibir(undefined, [u('trato')]);
    assert.deepEqual(L.todas().map(x => x.clave), ['proyectos', 'negocios', 'iniciativas'], 'sin productos, sin su tipo');
    L.recibir(TIPOS);
    assert.deepEqual(L.todas().map(x => x.clave), ['obras', 'ventas', 'cursos'], 'declarados, el modo ya no dice nada');
    assert.deepEqual([u('trato', 'obras'), u('trato', ''), u('servicio', 'cursos')].map(x => L.listaDe(x)?.clave), ['obras', undefined, 'cursos']);
    assert.deepEqual(TIPOS.map(L.iconoDeLista), [P.I.planeta, P.I.etiqueta, P.I.documento], 'un ícono que no está: el de su forma');
    L.recibir(undefined);
}

// ── 2. elegir un ícono ──
{
    const { G } = P;
    assert.equal(new Set(G.ELEGIBLES.map(([c]) => P.I[c])).size, G.ELEGIBLES.length, 'ningún dibujo dos veces');
    assert.equal(new Set(G.ELEGIBLES.map(([, n]) => n)).size, G.ELEGIBLES.length, 'ni un nombre');
    assert.deepEqual(G.buscarIconos('venta').map(([c]) => c), ['etiqueta', 'ventana']);
    assert.deepEqual(G.buscarIconos('numero').map(([c]) => c), ['codigos'], 'sin tildes');
    assert.equal(G.buscarIconos('').length, G.ELEGIBLES.length);
    w.HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
    const abrir = async elegido => {
        const r = P.elegirIcono({ titulo: 'x', elegido });
        await new Promise(s => setTimeout(s));
        const d = w.document.querySelector('dialog');
        return { r, d, campo: d.querySelector('.iconos-buscar') };
    };
    const tecla = (el, key) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    let v = await abrir('documento');
    assert.equal(v.d.querySelectorAll('.iconos-celda.si').length, 1, 'el de ahora, marcado');
    v.campo.value = 'estudio';
    v.campo.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.deepEqual([...v.d.querySelectorAll('.iconos-celda')].map(c => c.dataset.icono), ['documento']);
    v.campo.focus();
    tecla(v.campo, 'Enter');
    assert.equal(await v.r, 'documento', '⏎, el primero');
    v = await abrir('');
    v.d.querySelector('[data-icono="luna"]').click();
    assert.equal(await v.r, 'luna', 'un clic');
    v = await abrir('');
    tecla(v.campo, 'Escape');
    assert.equal(await v.r, undefined, '⎋ no elige');
}

// ── 3. ⚙ proyectos ──
const carpeta = (ruta, lista, o = {}) => ({ ruta, repo: '', nombre: 'arq', descripcion: 'con <principio>', unidades: 1, excepciones: 0, lista, ...o });
const DATOS = (o = {}) => ({ listas: TIPOS.map(t => ({ ...t, carpetas: [], unidades: t.clave === 'obras' ? 7 : 1 })), declaradas: true, archivo: '/x/casa/.telar/dashboard.toml', vive: 'raiz',
    carpetas: [carpeta('obras/*/', 'obras', { unidades: 3, excepciones: 1 }), carpeta('tratos/*/', 'ventas'), carpeta('notas/*/', '')],
    perdidas: [{ ruta: 'viejas/*/', lista: 'obras' }], ...o });
{
    const espera = (ms = 5) => new Promise(r => setTimeout(r, ms));
    const FABRICA = 'Trabajemos en {nombre}';
    const CONFIG = { columnas: {}, agrupar: {}, filtros: {}, agente: { nombre: 'claude-code', reunion: '', reunion_por_defecto: '', proyecto: FABRICA, proyecto_por_defecto: FABRICA } };
    API['GET /config'] = () => CONFIG;
    API['GET /listas'] = () => DATOS();
    API['GET /modos'] = () => ({ catalogo: [], modos: [{ clave: 'tactica', nombre: 'táctica', base: '', de_fabrica: false, cambiado: true, valores: {}, propios: [] }] });
    const raiz = w.document.createElement('div');
    w.document.body.appendChild(raiz);
    const c = new P.Configuracion({ pintar: h => { raiz.innerHTML = h.join(''); }, parcial: () => undefined, teclas: new Map(), paginas: {},
        dashboard: { dia: () => undefined, actualizar: async () => undefined, pestanas: () => [], orden: () => ({ orden: [], ocultas: [] }), usarOrden: () => undefined } });
    const mandados = () => pedidos.filter(p => p.metodo !== 'GET').map(p => [p.metodo, p.ruta, p.cuerpo]);
    const mandar = el => c.atender({ tipo: 'accion', accion: el.dataset.accion, valor: el.dataset.valor, donde: { x: 1, y: 1 } });
    const clic = async el => { pedidos.length = 0; await mandar(el); return mandados(); };
    // (sin la marca de un sí o no)
    const titulo = x => (x.querySelector('.item-titulo .si-no > span:last-child') ?? x.querySelector('.item-titulo'))?.textContent.trim() ?? '';
    const cabeceras = () => [...raiz.querySelectorAll('.config-lista > .item.cabecera')];
    /** las filas de una sección: las que van tras su cabecera, hasta el separador */
    const filas = nombre => { const fs = []; for (let x = cabeceras().find(k => titulo(k) === nombre).nextElementSibling; x && !x.matches('.sep, .cabecera'); x = x.nextElementSibling) fs.push(x); return fs; };
    const fila = (nombre, texto) => filas(nombre).find(x => titulo(x) === texto);
    const dialogo = () => w.document.querySelector('dialog[open]');
    /** un clic que abre un menú, y lo que se elige en él (por su nombre) */
    const enMenu = async (el, ...elige) => {
        pedidos.length = 0;
        const p = mandar(el);
        for (const que of elige) {
            await espera();
            const op = [...dialogo().querySelectorAll('.m-lista .item')].find(x => titulo(x) === que);
            assert.ok(op, `el menú ofrece «${que}»: ${[...dialogo().querySelectorAll('.m-lista .item')].map(titulo)}`);
            op.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
        }
        await p;
        return mandados();
    };

    // la dirección de antes lleva a donde quedó; el menú no repite lo que se juntó, y ⌘K ofrece cada pestaña
    await c.abrir('tipos');
    assert.equal(raiz.querySelector('.config-op.activa').textContent, 'proyectos');
    assert.ok(![...raiz.querySelectorAll('.config-op')].some(x => x.textContent === 'tipos'));
    const tabs = () => [...raiz.querySelectorAll('.config-partes [role="tab"]')];
    assert.deepEqual(tabs().map(x => x.querySelector('.pestana-nombre').textContent), ['tipos', 'columnas', 'filtros', 'campos', 'agente']);
    assert.deepEqual(c.lista().filter(x => x.clave.startsWith('proyectos')).map(x => x.nombre).slice(0, 3), ['proyectos', 'proyectos › tipos', 'proyectos › columnas']);

    // los tipos: una sección cada uno, la primera abierta; una carpeta es un sí o no
    assert.deepEqual(cabeceras().map(titulo), ['obras', 'por cerrar', 'cursos', 'sin tipo']);
    assert.ok(fila('obras', 'obras/*/').title.includes('con <principio>') && !raiz.querySelector('principio') && !raiz.textContent.includes('los que dicen los modos'));
    assert.equal(filas('por cerrar').length, 0, 'las demás, plegadas');
    const marcas = () => filas('obras').map(x => x.querySelector('.si-no')?.getAttribute('aria-checked')).filter(Boolean);
    assert.deepEqual(marcas(), ['true', 'false', 'false']);
    assert.equal(titulo(filas('obras')[0]), 'se muestra por estado y plazo');
    assert.match(fila('obras', 'obras/*/').title, /3 unidades; 1 dice otro tipo/);
    assert.match(fila('obras', 'tratos/*/').textContent, /en por cerrar/, 'la de otro dice de cuál');
    assert.match(filas('sin tipo')[0].textContent, /notas/);

    API['PUT /listas/carpetas'] = () => ({ ok: true, ...DATOS() });
    assert.deepEqual(await clic(fila('obras', 'obras/*/').querySelector('.si-no')), [['PUT', '/listas/carpetas', { ruta: 'obras/*/', lista: '' }]], 'desmarcar');
    pedidos.length = 0;
    const deOtro = fila('obras', 'tratos/*/');
    await Promise.all([1, 2].map(() => mandar(deOtro)));
    assert.deepEqual(mandados(), [['PUT', '/listas/carpetas', { ruta: 'tratos/*/', lista: 'obras' }]], 'marcar (en toda la fila), y uno a la vez');
    assert.deepEqual(await clic(fila('obras', 'viejas/*/').querySelector('.item-accion')), [['PUT', '/listas/carpetas', { ruta: 'viejas/*/', lista: '' }]]);
    assert.deepEqual(await enMenu(filas('sin tipo')[0], 'cursos'), [['PUT', '/listas/carpetas', { ruta: 'notas/*/', lista: 'cursos' }]], 'a una sin tipo se le da uno');

    for (const t of ['obras', 'cursos']) API[`PATCH /listas/${t}`] = () => ({ ok: true, ...DATOS() });
    assert.deepEqual(await enMenu(filas('obras')[0], 'por etapa'), [['PATCH', '/listas/obras', { forma: 'negocios' }]]);
    const menuDe = nombre => cabeceras().find(x => titulo(x) === nombre).querySelector('[data-accion="tipo-menu"]');
    assert.deepEqual(await enMenu(menuDe('cursos'), 'su pestaña, un lugar antes'), [['PATCH', '/listas/cursos', { lugar: 1 }]]);
    // el ícono, en su ventana
    pedidos.length = 0;
    const icono = mandar(cabeceras()[0].querySelector('[data-accion="tipo-icono"]'));
    await espera();
    w.document.querySelector('dialog [data-icono="sol"]').click();
    await icono;
    assert.deepEqual(mandados(), [['PATCH', '/listas/obras', { icono: 'sol' }]]);
    // el «+», al final de la fila de pestañas
    assert.ok(raiz.querySelector('.config-partes .pestanas-fin [data-accion="tipo-nuevo"]'));
    // plegar se recuerda
    await mandar(cabeceras()[0]);
    assert.equal(filas('obras').length, 0);
    await mandar(cabeceras()[0]);

    API['PATCH /listas/obras'] = () => [422, { detail: 'no se puede' }];
    const antes = raiz.innerHTML;
    await enMenu(filas('obras')[0], 'por programa');
    assert.equal(raiz.innerHTML, antes, 'si falla, nada cambia');
    assert.equal(await c.atender({ tipo: 'accion', accion: 'otra', valor: '' }), false);

    // lo que todavía dice un modo: se ve, y se quita (con su confirmación)
    const VIEJO = { clave: 'tactica', nombre: 'táctica', base: '', de_fabrica: false, cambiado: true, valores: { agrupar_iniciativas: '{frontmatter:programa}' }, propios: ['agrupar_iniciativas'] };
    API['GET /modos'] = () => ({ catalogo: [{ clave: 'agrupar_iniciativas', grupo: 'proyectos', nombre: 'iniciativas por', opciones: [], ayuda: '' }], modos: [VIEJO] });
    API['GET /listas'] = () => DATOS({ declaradas: false });
    await c.abrir('proyectos:tipos');
    assert.match(raiz.textContent, /los que dicen los modos/);
    const viejo = 'lo que todavía dicen los modos';
    await mandar(cabeceras().find(x => titulo(x) === viejo));
    assert.equal(titulo(filas(viejo)[0]), 'táctica · iniciativas por');
    API['PATCH /modos/tactica'] = () => ({ ok: true, modos: [{ ...VIEJO, valores: {}, propios: [] }] });
    pedidos.length = 0;
    const quitar = mandar(filas(viejo)[0].querySelector('.item-accion'));
    await espera();
    assert.deepEqual(mandados(), [], 'antes, pregunta');
    [...dialogo().querySelectorAll('button')].find(b => /quitar/i.test(b.textContent)).click();
    await quitar;
    assert.deepEqual(mandados(), [['PATCH', '/modos/tactica', { valores: { agrupar_iniciativas: null } }]]);
    assert.ok(!cabeceras().some(x => titulo(x) === viejo), 'y la sección se va');

    // las columnas: una sección por lista que se usa, con los tipos que la comparten; la agrupación, primero
    const area = { tipo: 'lista', nombre: 'área', en: '{campo:Área}', vacio: 'sin área', valores: [{ valor: 'Taller' }, { valor: 'Huerto' }] };
    const un = (ruta, lista, o = {}) => ({ ruta, nombre: ruta, arquetipo: 'obra', lista, modificado: null, hilo: '', vivo: false, estado: 'Activo', estado_completo: 'Activo', plazo: null,
        mundo: '', valores: { area: 'Taller' }, ...o });
    API['GET /proyectos'] = () => ({ proyectos: [un('faro', 'obras', { mundo: 'trabajo' }), un('curso', 'cursos', { mundo: 'casa', valores: { area: 'Huerto' } }), un('muro', 'obras'), un('trato', 'ventas', { arquetipo: 'trato' })],
        listas: TIPOS, campos: { obra: { area } }, fallas: [], areas: [] });
    const DOS = [{ nombre: 'trabajo', color: 'azul' }, { nombre: 'casa', color: 'verde' }];
    P.mundo.recibir({ mundos: DOS, mundos_fuera: '' });
    for (const que of ['columnas', 'agrupar', 'filtros']) API[`PUT /config/${que}`] = b => { const { [b.lista]: _, ...resto } = CONFIG[que], v = b[que] ?? b.por; CONFIG[que] = v ? { ...resto, [b.lista]: v } : resto; return { [que]: CONFIG[que] }; };
    assert.equal((await clic(tabs()[1])).length, 0);
    assert.deepEqual(cabeceras().map(titulo), ['obras, cursos', 'obras, cursos · tabla', 'por cerrar']);
    const COLS = 'obras, cursos', ver = n => filas(n).filter(x => x.querySelector('[aria-checked="true"]')).map(titulo);
    assert.equal(titulo(filas(COLS)[0]), 'agrupada por estado');
    assert.deepEqual(await enMenu(filas(COLS)[0], 'por mundo'), [['PUT', '/config/agrupar', { lista: 'proyectos', por: 'mundo' }]]);
    assert.equal(titulo(filas(COLS)[0]), 'agrupada por mundo');
    const deFabrica = ver(COLS);
    await mandar(filas(COLS).find(x => titulo(x) === 'otras'));
    const otra = fila(COLS, 'mundo');
    assert.equal(otra.querySelector('.si-no').getAttribute('aria-checked'), 'false', 'el mundo se ofrece como columna');
    const [[, , { columnas }]] = await clic(otra.querySelector('.si-no'));
    assert.equal(columnas.at(-1), 'mundo', 'se suma al final');
    assert.deepEqual(ver(COLS), [...deFabrica, 'mundo']);
    const [[, , subida]] = await clic(fila(COLS, 'mundo').querySelector('[data-accion="lista-subir"]'));
    assert.equal(subida.columnas.at(-2), 'mundo');
    const fabrica = () => cabeceras()[0].querySelector('[data-accion="lista-fabrica"]');
    assert.deepEqual(await clic(fabrica()), [['PUT', '/config/columnas', { lista: 'proyectos', columnas: null }]]);
    assert.ok(!fabrica(), 'de fábrica, no hay a qué volver');
    assert.deepEqual(ver(COLS), deFabrica);

    // los filtros: los que parten la lista y los que hoy no, con su porqué; la tabla tiene los de su lista
    await mandar(tabs()[2]);
    assert.deepEqual(cabeceras().map(titulo), ['obras, cursos', 'por cerrar']);
    assert.deepEqual(ver(COLS).slice(0, 3), ['área', 'mundo', 'cerrados']);
    assert.match(fila(COLS, 'cerrados').textContent, /hoy no se ve: no hay cerrados/);
    assert.deepEqual((await clic(fila(COLS, 'área').querySelector('.si-no')))[0][2].filtros.slice(0, 2), ['mundo', 'cerrados'], 'sacar uno deja escritos los demás');
    P.mundo.poner('trabajo');
    await c.abrir('proyectos:filtros');
    assert.match(fila(COLS, 'mundo').textContent, /hoy no se ve: hay un mundo puesto/);
    P.mundo.poner('');

    // los campos: por repositorio y carpeta, con su ruta; cada cambio manda lo suyo, con la versión que se leyó
    const campo = (clave, o) => ({ clave, de: 'campos', nombre: clave, en: `{frontmatter:${clave}}`, ...o });
    const carp = (arquetipo, ruta, campos = [], o = {}) => ({ arquetipo, ruta, descripcion: '', unidades: 2, lista: '', programa: false, estado_propio: false, plazo_propio: false, campos, ...o });
    const ESTADOS = campo('estado', { tipo: 'lista', vacio: 'sin estado', valores: [{ valor: 'idea' }, { valor: 'dada', clase: 'terminada' }, { valor: 'publicada', nombre: 'en la red' }], sinonimos: { hecha: 'dada' } });
    let CHARLA = [];
    const REPOS = () => [{ repo: '', nombre: 'casa', archivo: '/x/casa/.telar/perfil.yaml', version: 'v1', sube: true, carpetas: [
        carp('obra', 'obras/*/', [ESTADOS, campo('monto', { tipo: 'numero', manda: 'la caja', fijo: 'lo manda la caja' }), campo('area', { ...area, de: 'areas', fijo: 'sale de `areas`, en el perfil' })], { lista: 'obras', estado_propio: true }),
        carp('charla', 'taller/charlas/*/', CHARLA, { descripcion: 'lo que se <cuenta>' })] },
        { repo: 'huerta', nombre: 'huerta', archivo: '', version: '', sube: false, carpetas: [] }];
    let escritas = 0;
    const quedo = b => ({ ok: true, cambio: true, aviso: 'queda commiteado en «casa», y sube solo', diff: '', version: 'v2', ...b?.seco ? { escritas } : { repositorios: REPOS() } });
    API['GET /campos'] = () => ({ repositorios: REPOS() });
    for (const ruta of ['POST /campos', 'PATCH /campos', 'POST /campos/quitar']) API[ruta] = quedo;
    await mandar(tabs()[3]);
    assert.deepEqual(cabeceras().map(titulo), ['casa', 'huerta']);
    assert.match(filas('huerta')[0].textContent, /sin perfil/);
    assert.deepEqual(filas('casa').map(titulo), ['obras', 'taller/charlas'], 'por su ruta, plegadas');
    assert.match(fila('casa', 'obras').textContent, /estado, monto, área/);
    assert.ok(fila('casa', 'obras').querySelector('.item-meta .i'), 'con el ícono del tipo en que va');
    assert.match(fila('casa', 'taller/charlas').textContent, /sin campos/);
    assert.ok(fila('casa', 'taller/charlas').title.includes('lo que se <cuenta>') && !raiz.querySelector('cuenta'));
    // abierta, sus campos; lo que no se cambia aquí dice por qué, y lo que manda otra fuente se puede quitar
    const carpetaDe = ruta => fila('casa', ruta), boton = (el, accion) => el.querySelector(`[data-accion="${accion}"]`);
    await mandar(carpetaDe('obras'));
    assert.deepEqual(filas('casa').map(titulo), ['obras', 'estado', 'monto', 'área', 'taller/charlas']);
    assert.match(fila('casa', 'monto').title, /lo manda la caja: no se cambia aquí/);
    assert.ok(!fila('casa', 'monto').dataset.accion && boton(fila('casa', 'monto'), 'campos-menu'));
    assert.ok(!boton(fila('casa', 'área'), 'campos-menu'), 'un área no es una línea del arquetipo: no se quita aquí');
    // los atajos: estado y plazo, en un clic cada uno; y el estado de otra carpeta
    const base = { repo: '', arquetipo: 'charla', version: 'v1' };
    const mas = () => boton(carpetaDe('taller/charlas'), 'campos-nuevo');
    const [[m1, r1, b1]] = await enMenu(mas(), 'estado');
    assert.deepEqual([m1, r1, b1.campo, b1.declaracion.tipo, b1.declaracion.vacio, b1.version], ['POST', '/campos', 'estado', 'lista', 'sin estado', 'v1']);
    assert.deepEqual(await enMenu(mas(), 'plazo'), [['POST', '/campos', { ...base, campo: 'plazo', declaracion: { tipo: 'fecha', vacio: 'sin plazo', desde: 'plazo_desde' } }]]);
    assert.deepEqual(await enMenu(mas(), 'estado, como en obras'), [['POST', '/campos', { ...base, campo: 'estado', declaracion: { en: null }, como: 'obra' }]]);
    assert.ok(w.document.body.textContent.includes('queda commiteado en «casa», y sube solo'), 'dice dónde quedó');
    // otro campo: su nombre, su tipo y entre qué se elige
    const escribirEn = async texto => { await espera(); const d = dialogo(), x = d.querySelector('input'); x.value = texto; x.dispatchEvent(new w.Event('input', { bubbles: true }));
        x.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await espera(); };
    const elegirEn = async que => { await espera(); [...dialogo().querySelectorAll('.m-lista .item')].find(x => titulo(x) === que).dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); await espera(); };
    pedidos.length = 0;
    let va = mandar(mas());
    await elegirEn('otro campo…');
    CHARLA = [campo('publico_meta', { tipo: 'lista', nombre: 'público meta', vacio: 'sin público meta', valores: [{ valor: 'vecinos' }, { valor: 'escuela' }] })];
    await escribirEn('público meta');
    await elegirEn('lista');
    await escribirEn('vecinos, escuela, Vecinos, ');
    await va;
    assert.deepEqual(mandados(), [['POST', '/campos', { ...base, campo: 'publico_meta', declaracion: { tipo: 'lista', nombre: 'público meta', valores: ['vecinos', 'escuela'], vacio: 'sin público meta' } }]]);
    assert.deepEqual(filas('casa').filter(x => x.matches('.item')).map(titulo).slice(-5), ['público meta', 'obligatorio', 'vecinos', 'escuela', 'otro valor'], 'queda abierto, para completarlo');
    // un campo abierto se cambia ahí: obligatorio, su nombre, dónde vive
    const suyo = { ...base, campo: 'publico_meta' };
    assert.deepEqual(await clic(fila('casa', 'obligatorio').querySelector('.si-no')), [['PATCH', '/campos', { ...suyo, declaracion: { vacio: null } }]]);
    const DIR = 'config:campos::charla:publico_meta';
    assert.deepEqual([...raiz.querySelectorAll('.campo[data-campo]')].map(x => x.dataset.campo), ['nombre', 'vacio', 'en']);
    for (const [que, valor, declaracion] of [['nombre', 'para quién', { nombre: 'para quién' }], ['en', '{campo:Público meta}', { en: '{campo:Público meta}' }]]) {
        pedidos.length = 0;
        await P.WC.guardar(DIR, que, valor, 'fila');
        assert.deepEqual(mandados(), [['PATCH', '/campos', { ...suyo, declaracion }]]);
    }
    // los valores: ordenar, agregar, renombrar (lo ya escrito se sigue leyendo), qué quieren decir, quitar; los que dicen más, enteros
    await mandar(fila('casa', 'estado'));
    assert.ok(!filas('casa').some(x => titulo(x) === 'vecinos'), 'uno abierto a la vez');
    const DE = { repo: '', arquetipo: 'obra', campo: 'estado', version: 'v1' }, DADA = { valor: 'dada', clase: 'terminada' }, RED = { valor: 'publicada', nombre: 'en la red' };
    const declara = declaracion => [['PATCH', '/campos', { ...DE, declaracion }]];
    assert.deepEqual(await clic(boton(fila('casa', 'dada'), 'campos-valor-subir')), declara({ valores: [DADA, 'idea', RED] }));
    assert.deepEqual(await enMenu(fila('casa', 'dada'), 'un lugar después'), declara({ valores: ['idea', RED, DADA] }));
    assert.deepEqual(await enMenu(fila('casa', 'en la red'), 'quitarlo'), declara({ valores: ['idea', DADA] }));
    assert.deepEqual(await enMenu(fila('casa', 'idea'), 'qué quiere decir…', 'en preparación'), declara({ valores: [{ valor: 'idea', clase: 'preparacion' }, DADA, RED] }));
    pedidos.length = 0;
    va = mandar(fila('casa', 'dada'));
    await elegirEn('cambiarle el nombre');
    await escribirEn('contada');
    await va;
    assert.deepEqual(mandados(), declara({ valores: ['idea', { valor: 'contada', clase: 'terminada' }, RED], sinonimos: { hecha: 'contada', dada: 'contada' } }));
    pedidos.length = 0;
    va = mandar(fila('casa', 'otro valor'));
    await escribirEn('agendada');
    await va;
    assert.deepEqual(mandados(), declara({ valores: ['idea', DADA, RED, 'agendada'] }));
    // los valores que salen de un archivo del repositorio: dice de cuál, un clic lo abre, y cambiarlos lo cambia a él, solos y con
    // su versión. De las áreas, que son de todo el perfil, solo eso
    const FUENTE = { de: 'docs/listas.yaml', lista: 'temas', archivo: '/x/casa/docs/listas.yaml', version: 'a1', se_cambia: true };
    const deFuente = (declaracion, mas = {}) => [['PATCH', '/campos', { repo: '', arquetipo: 'charla', campo: 'tema', version: 'a1', declaracion, ...mas }]];
    const TEMA = { tipo: 'lista', vacio: 'sin tema', valores: [{ valor: 'suelo' }, { valor: 'agua', nombre: 'el agua' }], sinonimos: { riego: 'agua' } };
    CHARLA = [campo('tema', { ...TEMA, fuente: { ...FUENTE, excepto: ['plagas'] } }), campo('area', { ...area, de: 'areas', fijo: 'sale de `areas`, en el perfil', fuente: { ...FUENTE, lista: 'areas' } }),
        campo('nivel', { tipo: 'lista', valores: [], fuente: { ...FUENTE, lista: 'niveles', version: 'a1', se_cambia: false, error: 'docs/listas.yaml: no tiene una lista «niveles»' } })];
    await c.abrir('proyectos:campos');
    const deCharla = () => filas('casa').slice(filas('casa').indexOf(carpetaDe('taller/charlas')) + 1).filter(x => x.matches('.item'));
    const suyas = () => deCharla().map(titulo);
    await mandar(fila('casa', 'tema'));
    assert.deepEqual(suyas(), ['tema', 'obligatorio', 'de docs/listas.yaml', 'suelo', 'el agua', 'otro valor', 'área', 'nivel']);
    assert.match(fila('casa', 'tema').title, /salen de docs\/listas\.yaml, su lista «temas»/);
    const archivo = fila('casa', 'de docs/listas.yaml');
    assert.match(archivo.textContent, /su lista «temas», sin plagas: cambiarlos/);
    assert.deepEqual([archivo.dataset.accion, archivo.dataset.valor], ['campos-abrir', FUENTE.archivo]);
    assert.deepEqual(await clic(boton(fila('casa', 'suelo'), 'campos-valor-bajar')), deFuente({ valores: [{ valor: 'agua', nombre: 'el agua' }, 'suelo'] }));
    pedidos.length = 0;
    va = mandar(fila('casa', 'el agua'));
    await elegirEn('cambiarle el nombre');
    await escribirEn('riego');
    await va;
    assert.deepEqual(mandados(), deFuente({ valores: ['suelo', { valor: 'riego', nombre: 'el agua' }] }, { renombra: { agua: 'riego' } }), 'sin sinónimos: son del perfil');
    // uno fijo lleva el candado con su porqué, y se ordena, pero no se quita ni se renombra; si no queda nada que hacerle, sin menú
    const opciones = async f => {
        const p = mandar(f);
        await espera(20);
        const hay = [...dialogo().querySelectorAll('.m-lista .item')].map(titulo);
        (dialogo().querySelector('input') ?? dialogo()).dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await p;
        return hay;
    };
    const conFijos = async valores => { CHARLA[0] = campo('tema', { ...TEMA, valores, fuente: FUENTE }); await c.abrir('proyectos:campos'); };
    await conFijos([{ valor: 'suelo', fijo: 'lo usan los scripts' }, { valor: 'agua', fijo: true }, { valor: 'luz' }]);
    assert.match(fila('casa', 'suelo').querySelector('.item-meta').outerHTML, /fijo en docs\/listas\.yaml: lo usan los scripts/);
    assert.match(fila('casa', 'agua').title, /fijo en docs\/listas\.yaml\nno se quita ni se renombra/);
    assert.ok(!fila('casa', 'luz').querySelector('.item-meta'));
    assert.deepEqual(await opciones(fila('casa', 'agua')), ['un lugar antes', 'un lugar después']);
    assert.deepEqual(await opciones(fila('casa', 'luz')), ['cambiarle el nombre', 'un lugar antes', 'quitarlo']);
    assert.deepEqual(await clic(boton(fila('casa', 'suelo'), 'campos-valor-bajar')), deFuente({ valores: ['agua', 'suelo', 'luz'] }), 'sin mandar `fijo`');
    await conFijos([{ valor: 'suelo', fijo: true }]);
    assert.ok(!fila('casa', 'suelo').dataset.accion && !boton(fila('casa', 'suelo'), 'campos-valor'));
    await mandar(deCharla().find(x => titulo(x) === 'área'));
    assert.deepEqual(suyas(), ['tema', 'área', 'de docs/listas.yaml', 'Taller', 'Huerto', 'otro valor', 'nivel']);
    assert.deepEqual((await enMenu(fila('casa', 'Huerto'), 'quitarlo'))[0][2].declaracion, { valores: ['Taller'] });
    // si el archivo no se lee, se ve sin abrirlo, y no se ofrece agregarle nada
    assert.match(fila('casa', 'nivel').querySelector('.item-meta').outerHTML, /no tiene una lista «niveles»/);
    await mandar(fila('casa', 'nivel'));
    assert.deepEqual(suyas().slice(-3), ['nivel', 'obligatorio', 'de docs/listas.yaml']);
    assert.match(fila('casa', 'de docs/listas.yaml').textContent, /sin valores: .*«niveles»/);
    await mandar(fila('casa', 'nivel'));
    await mandar(fila('casa', 'estado'));
    // quitar: antes dice cuántos documentos lo dicen, y que no se borra
    const pedirQuitar = async responde => {
        pedidos.length = 0;
        const p = mandar(boton(fila('casa', 'monto'), 'campos-menu'));
        await elegirEn('quitarlo…');
        await espera(20);
        const dice = dialogo().textContent;
        [...dialogo().querySelectorAll('button')].find(b => b.textContent.toLowerCase().includes(responde)).click();
        await p;
        return [dice, mandados()];
    };
    const Q = { repo: '', arquetipo: 'obra', campo: 'monto', version: 'v1' };
    escritas = 3;
    let [dice, mando] = await pedirQuitar('cancelar');
    assert.match(dice, /¿Quitar el campo «monto» de obras\?.*dicen 3 documentos no se borra/s);
    assert.deepEqual(mando, [['POST', '/campos/quitar', { ...Q, seco: true }]], 'cancelado, solo se preguntó');
    escritas = 0;
    [dice, mando] = await pedirQuitar('quitar');
    assert.match(dice, /Ningún documento lo dice/);
    assert.deepEqual(mando, [['POST', '/campos/quitar', { ...Q, seco: true }], ['POST', '/campos/quitar', Q]]);
    // el perfil cambió por otro lado: se dice y se relee, y nada queda a medias
    API['PATCH /campos'] = () => [409, { detail: 'el perfil de «casa» cambió desde que lo miraste; no escribí nada' }];
    pedidos.length = 0;
    await mandar(boton(fila('casa', 'dada'), 'campos-valor-subir'));
    assert.ok(pedidos.some(p => p.metodo === 'GET' && p.ruta === '/campos'), 'se relee');
    assert.match(w.document.body.textContent, /cambió desde que lo miraste/);
    assert.deepEqual(filas('casa').map(titulo).filter(x => ['idea', 'dada'].includes(x)), ['idea', 'dada']);

    // lo que se le dice al agente: se escribe ahí mismo
    await mandar(tabs()[4]);
    assert.equal(raiz.querySelector('.campo[data-campo="proyecto"] .campo-texto').textContent, FABRICA);
    assert.ok(!raiz.querySelector('[data-accion="agente-fabrica"]'));
    let escrito;
    API['PUT /config/proyecto'] = b => { escrito = b.valor; CONFIG.agente = { ...CONFIG.agente, proyecto: b.valor || FABRICA }; return { ok: true }; };
    await P.WC.guardar('config:agente', 'proyecto', 'Sigue con {nombre}', 'fila');
    assert.equal(escrito, 'Sigue con {nombre}');
    assert.equal(raiz.querySelector('.campo[data-campo="proyecto"] .campo-texto').textContent, 'Sigue con {nombre}');
    await mandar(raiz.querySelector('[data-accion="agente-fabrica"]'));
    assert.equal(raiz.querySelector('.campo[data-campo="proyecto"] .campo-texto').textContent, FABRICA, 'y vuelve al de fábrica');
    P.WC.reiniciar();
    P.mundo.recibir(undefined);
    raiz.remove();
    L.recibir([]);
}

// ── 4. las pestañas de la pantalla (una por tipo) y la fila de sus vistas (la lista, la tabla) ──
{
    const p = (ruta, lista, arquetipo = 'x') => ({ ruta, nombre: ruta, direccion: `proyecto:${ruta}`, ...u(arquetipo, lista), mundo: '' });
    const pantalla = new P.PantallaProyectos({ pantalla: 'otra' });
    const tabs = () => (pantalla.cabecera().pestanas?.pestanas ?? []).map(x => [x.valor, x.nombre, x.icono]);
    const activa = () => pantalla.cabecera().pestanas?.activa;
    const vistas = () => pantalla.cabecera().vistas.map(x => x.valor + (x.si ? '*' : ''));
    const poner = (proyectos, listas) => P.LP.recibir({ proyectos, listas }, {});
    poner([p('a', 'obras'), p('b', 'ventas'), p('d', '')], TIPOS);
    assert.deepEqual(tabs(), [['obras', 'obras', P.I.planeta], ['ventas', 'por cerrar', P.I.etiqueta]], 'sin la que no tiene unidades');
    assert.deepEqual(vistas(), ['lista*', 'tabla'], 'la tabla, en un tipo que se muestra como los proyectos');
    const rutas = v => { pantalla.vista = v; return pantalla.unidades().map(x => x.ruta); };
    assert.deepEqual([rutas('obras'), rutas('ventas'), rutas('no-hay')], [['a'], ['b'], ['a']]);
    assert.deepEqual(['a', 'b', 'd'].map(r => pantalla.tipoDe(r)), ['obras', 'ventas', '']);

    // la tabla es de un tipo que se muestra como los proyectos: elegirla en otro lleva al primero que lo es
    pantalla.vista = 'ventas';
    assert.deepEqual(vistas(), ['lista*', 'tablero'], 'en los negocios, la lista y el tablero (por su etapa)');
    pantalla.abrir = pantalla.pintar = () => undefined;
    pantalla.acciones['proy-vista']('tabla');
    assert.deepEqual([activa(), vistas()], ['obras', ['lista', 'tabla*']]);
    pantalla.acciones['proy-vista']('ventas');
    assert.deepEqual([activa(), vistas()], ['ventas', ['lista*', 'tablero']], 'la pestaña de otro tipo, en su lista');
    pantalla.acciones['proy-vista']('obras');
    assert.deepEqual([activa(), vistas()], ['obras', ['lista', 'tabla*']], 'y de vuelta, la tabla que se tenía');
    pantalla.acciones['proy-vista']('lista');
    assert.deepEqual(vistas(), ['lista*', 'tabla']);

    // la excepción, desde la página: cambia de pestaña al tiro, y al quitarla vuelve al de su carpeta
    const a = pantalla.lista[0];
    for (const [valor, queda] of [['cursos', 'cursos'], ['ninguna', ''], ['', 'obras']]) { pantalla.poner('proyecto:a', 'lista', valor); assert.equal(a.lista, queda); }
    const c = { ...p('c', 'ventas'), lista_carpeta: 'obras' };
    pantalla.lista.push(c);
    pantalla.poner('proyecto:c', 'lista', '');
    assert.equal(c.lista, 'obras', 'la que ya venía con su excepción');

    poner([p('b', 'ventas')], TIPOS);
    assert.deepEqual([pantalla.cabecera().pestanas, vistas()], [undefined, ['lista*', 'tablero']], 'un solo tipo, sin pestañas; sin proyectos, sin tabla');
    modo({ negocios: 'trato' });
    poner([p('a', undefined, 'proyecto')]);
    assert.deepEqual([pantalla.cabecera().pestanas, vistas()], [undefined, ['lista*', 'tabla']], 'sin declarar y sin negocios en el mundo, uno solo');
}

console.log('listas: ok');
process.exit(0);
