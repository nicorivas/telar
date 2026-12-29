// Prueba de las columnas de un tipo (columnas-proyecto.ts, `listaDeTipo` y `elegidasDe`; elegir-lista.ts, `ordenColumnas`;
// config/proyectos-listas.ts, `enUso`): un tipo con las suyas (`[dashboard.columnas.tipos.<clave>]`, que llegan como
// `tipos.<clave>.lista`) las ve en su pestaña, y los demás de su forma siguen con las de la forma; elegir en su pestaña se
// las crea partiendo de las que se veían; «las de fábrica» y «las de su forma»; ⚙ proyectos le da su propia sección; y un
// campo de lista que declara su arquetipo filtra en su pestaña. Corre en Node, sin página: npm run prueba:columnas-tipo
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
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'columnas-tipo-')), 'columnas-tipo.cjs');
await build({ stdin: { contents: [
    "export { htmlListaProyectos } from './vistas/dashboard/proyectos';",
    "export * as COL from './vistas/dashboard/columnas-proyecto';",
    "export * as EL from './vistas/dashboard/elegir-lista';",
    "export { enUso } from './vistas/dashboard/config/proyectos-listas';",
    "export * as listas from './web/listas';",
].join('\n'), resolveDir: src, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning' });
const w = new Window({ url: 'http://localhost/' });
globalThis.window ??= w;
globalThis.document ??= w.document;
globalThis.localStorage ??= w.localStorage;
globalThis.CSS ??= { escape: (t) => String(t).replace(/["\\]/g, '\\$&') };
for (const k of ['HTMLElement', 'HTMLDetailsElement', 'HTMLTextAreaElement', 'HTMLInputElement', 'HTMLAnchorElement', 'Element', 'Node']) globalThis[k] ??= w[k];
globalThis.getComputedStyle ??= w.getComputedStyle.bind(w);
for (const k of ['Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'innerWidth', 'innerHeight', 'requestAnimationFrame']) if (globalThis[k] === undefined || k.endsWith('Event')) globalThis[k] = typeof w[k] === 'function' && !k.endsWith('Event') ? w[k].bind(w) : w[k];
const P = require(salida);
const dom = (html) => { const d = w.document.createElement('div'); d.innerHTML = html; return d; };

// dos tipos que se muestran como proyectos: «proyectos» (la misma clave que la forma) y «experimentos», con sus campos
const en = (dias) => new Date(Date.now() + dias * 864e5).toISOString().slice(0, 10);
const proy = (slug) => ({ ruta: `trabajo/${slug}`, nombre: slug, arquetipo: 'proyecto', lista: 'proyectos', modificado: null, hilo: '', vivo: false,
    estado: 'Activo', estado_completo: 'Activo', plazo: { inicio: en(-10), fin: en(30), etapa: 'desarrollo', avance: .4 }, valores: { codigo: 'P-1' } });
const exp = (slug, valores) => ({ ruta: `experimentos/${slug}`, nombre: slug, arquetipo: 'experimento', lista: 'experimentos', modificado: null, hilo: '', vivo: false,
    estado: 'jugable', estado_completo: 'jugable', plazo: null, valores });
const PUBLICO = { tipo: 'lista', nombre: 'público', en: '{frontmatter:publico}', valores: [{ valor: 'true', nombre: 'sí' }, { valor: 'false', nombre: 'no' }] };
const decl = { proyecto: { codigo: { tipo: 'texto', nombre: 'código' } },
    experimento: { repositorio: { tipo: 'texto', nombre: 'repositorio' }, publico: PUBLICO } };
const trabajo = [proy('faro'), proy('molino')];
const juegos = [exp('trompo', { repositorio: 'acme/trompo', publico: 'True' }), exp('cometa', { repositorio: 'acme/cometa', publico: 'false' })];
P.listas.recibir([{ clave: 'proyectos', nombre: 'proyectos', icono: '', forma: 'proyectos' }, { clave: 'experimentos', nombre: 'experimentos', icono: '', forma: 'proyectos' }],
    [...trabajo, ...juegos]);
const d = (unidades) => ({ unidades, declaraciones: decl, voc: { estados: [] }, programas: new Map() });

// 1. dónde se guardan: una subtabla por tipo, sin confundir el tipo «proyectos» con la forma `proyectos`
{
    assert.equal(P.COL.listaDeTipo('experimentos', 'lista'), 'tipos.experimentos.lista');
    assert.equal(P.COL.listaDeTipo('proyectos', 'tabla'), 'tipos.proyectos.tabla', 'el tipo «proyectos» no es la forma');
    assert.equal(P.COL.listaDeTipo('ventas', 'comercial'), 'tipos.ventas.lista', 'la única de un tipo que se muestra como negocios, su lista');
    assert.equal(P.COL.listaDeTipo('vende', 'productos-tabla'), 'tipos.vende.tabla');
    const g = { proyectos: ['plazo'], 'tipos.experimentos.lista': ['campo:repositorio'] };
    assert.deepEqual(P.COL.elegidasDe(g, 'lista', 'experimentos'), { columnas: ['campo:repositorio'], propias: true });
    assert.deepEqual(P.COL.elegidasDe(g, 'lista', 'proyectos'), { columnas: ['plazo'], propias: false }, 'sin las suyas, las de su forma');
    assert.deepEqual(P.COL.elegidasDe(g, 'tabla', 'experimentos'), { columnas: undefined, propias: false }, 'su tabla no tiene: las de fábrica');
    assert.deepEqual(P.COL.elegidasDe(g, 'lista'), { columnas: ['plazo'], propias: false }, 'sin tipo, las de la forma');
}

// 2. en la pantalla: las de cada tipo en su pestaña; los proyectos, sin cambios
{
    const elegidas = { proyectos: ['campo:codigo', 'nombre', 'plazo', 'pendientes'], 'tipos.experimentos.lista': ['estado', 'campo:repositorio', 'campo:publico'] };
    const cols = (html, ruta) => [...dom(html.join('')).querySelectorAll(`[data-valor="${ruta}"] .col-p`)].map(c => c.dataset.col);
    const celdas = { campo: (p, k) => p.valores?.[k] ?? null };
    const enJuegos = P.htmlListaProyectos(juegos, '', undefined, 2, false, celdas, { elegidas, declaraciones: decl, tipo: 'experimentos' });
    assert.deepEqual(cols(enJuegos, 'experimentos/trompo'), ['estado', 'campo:repositorio', 'campo:publico'], 'los experimentos, con las suyas');
    assert.equal(dom(enJuegos.join('')).querySelector('[data-valor="experimentos/trompo"] .col-p[data-col="campo:repositorio"]').textContent, 'acme/trompo');
    const enTrabajo = P.htmlListaProyectos(trabajo, '', undefined, 2, false, {}, { elegidas, declaraciones: decl, tipo: 'proyectos' });
    assert.deepEqual(cols(enTrabajo, 'trabajo/faro'), ['campo:codigo', 'plazo', 'pendientes'], 'los proyectos, con las de su forma: sin repositorio ni público');
    const sinTipo = P.htmlListaProyectos(trabajo, '', undefined, 2, false, {}, { elegidas, declaraciones: decl });
    assert.deepEqual(cols(sinTipo, 'trabajo/faro'), cols(enTrabajo, 'trabajo/faro'), 'sin tipos, igual que antes');
}

// 3. el menú «columnas» en la pestaña de un tipo: la primera elección se las crea, partiendo de las que se veían
{
    const forma = { columnas: { proyectos: ['campo:codigo', 'nombre', 'plazo', 'campo:ajena'] }, agrupar: {}, filtros: {} };
    const o = P.EL.ordenColumnas('lista', d(juegos), forma, 'experimentos');
    assert.equal(o.lista, 'tipos.experimentos.lista', 'se guarda como suyas');
    assert.deepEqual(o.ahora.map(x => x.clave), ['nombre', 'plazo'], 'parte de las que se veían (las de la forma que este tipo tiene)');
    assert.deepEqual(o.ajenas, [], 'lo de los otros tipos de la forma no se le copia');
    assert.ok(!o.fabrica && o.aFabrica && !o.compartidas, 'sus de fábrica, escritas: si no, volvería a las de la forma');
    assert.deepEqual(P.EL.conCambio(o, 'campo:repositorio', 'poner'), ['nombre', 'plazo', 'campo:repositorio']);
    // con las suyas: esas, y se puede volver a las de la forma
    const suyas = { ...forma, columnas: { ...forma.columnas, 'tipos.experimentos.lista': ['estado', 'campo:publico', 'campo:viejo'] } };
    const o2 = P.EL.ordenColumnas('lista', d(juegos), suyas, 'experimentos');
    assert.deepEqual(o2.ahora.map(x => x.clave), ['nombre', 'estado', 'campo:publico']);
    assert.deepEqual(o2.ajenas, ['campo:viejo'], 'lo suyo que hoy no tiene, se queda');
    assert.match(o2.compartidas, /plazo/, '«las de su forma» dice cuáles son');
    // sin tipo (⚙ proyectos, la sección de la forma): la de la forma, como antes
    const o3 = P.EL.ordenColumnas('lista', d(trabajo), suyas);
    assert.equal(o3.lista, 'proyectos');
    assert.deepEqual(o3.ajenas, ['campo:ajena']);
    assert.ok(o3.aFabrica === undefined && o3.compartidas === undefined, 'en la forma, las de fábrica borran la línea');
    // un tipo sin nada en su forma: «las de fábrica» borra (no hay nada que tapar)
    assert.equal(P.EL.ordenColumnas('lista', d(juegos), { columnas: {}, agrupar: {}, filtros: {} }, 'experimentos').aFabrica, undefined);
}

// 4. ⚙ proyectos › columnas: el tipo con las suyas, en su propia sección; la de la forma nombra a los que la comparten
{
    const g = { columnas: { 'tipos.experimentos.lista': ['estado'] }, agrupar: {}, filtros: {} };
    const us = P.enUso([...trabajo, ...juegos], 'columnas', g);
    assert.deepEqual(us.map(u => [u.clave, u.nombre, u.tipo, u.unidades.length]),
        [['lista', 'proyectos', undefined, 2], ['lista:experimentos', 'experimentos (las suyas)', 'experimentos', 2], ['tabla', 'proyectos, experimentos · tabla', undefined, 4]]);
    assert.deepEqual(P.enUso([...trabajo, ...juegos], 'filtros', g).map(u => u.clave), ['lista'], 'los filtros, de la forma');
    assert.deepEqual(P.enUso([...trabajo, ...juegos], 'columnas').map(u => u.clave), ['lista', 'tabla'], 'sin lo guardado, como antes');
}

// 5. el filtro: un campo de lista que declara el arquetipo de un tipo (`publico`, con valores «true»/«false» y su nombre) filtra
//    en su pestaña, por su nombre, aunque el documento diga `True`
{
    const f = P.EL.posiblesDe('proyectos', d(juegos)).find(x => x.clave === 'campo:publico');
    assert.ok(f?.grupo, 'público se ofrece como filtro');
    assert.deepEqual(f.grupo.opciones.map(o => [o.clave, o.nombre, o.cuenta]), [['true', 'sí', 1], ['false', 'no', 1]]);
    assert.ok(!P.EL.posiblesDe('proyectos', d(trabajo)).some(x => x.clave === 'campo:publico'), 'en los proyectos, no');
}

console.log('columnas de un tipo: ok');
