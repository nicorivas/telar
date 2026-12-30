// Prueba de quién se ve en la barra de hilos y cómo se anida (src/vistas/hilos-familia.ts), y de la barra de verdad que lo
// usa (src/vistas/hilos.ts), dibujada en Node con hilos de mentira. El hilo que se mira (el mostrado) se ve aunque el mundo
// o el modo puestos lo dejen afuera, y con él su familia: sus padres, para quedar anidado, y sus descendientes. Lo demás de
// otro mundo no se ve, no se cuenta y no se nombra. Cada hijo va bajo su padre; de un agente
// residente no cuelga nadie. Y la bandeja (src/vistas/hilos-bandeja.ts): a la vista lo que espera a la persona y lo que
// trabaja, sin que una fila cambie de lugar por su estado, y los quietos tras su contador. Corre en Node, sin página: npm run prueba:barra
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const carpeta = mkdtempSync(path.join(tmpdir(), 'barra-'));
const armar = async (nombre, contents) => {
    const outfile = path.join(carpeta, `${nombre}.cjs`);
    await build({ stdin: { contents, resolveDir: path.join(aqui, '..'), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs',
        outfile, logLevel: 'warning' });
    return require(outfile);
};
const F = await armar('familia', `export * from './src/vistas/hilos-familia';`);

// ── 1. la familia del mostrado ──

// Telar (personal) con sus hijos Links y Contestadas, y Nieto bajo Links; Faro, del trabajo; Molino, personal y suelto
const PADRES = new Map([['Telar', ''], ['Links', 'Telar'], ['Contestadas', 'Telar'], ['Nieto', 'Links'], ['Faro', ''], ['Molino', '']]);
const orden = s => [...s].sort();
assert.deepEqual(orden(F.familiaDe('Telar', PADRES)), ['Contestadas', 'Links', 'Nieto', 'Telar'], 'el mostrado y sus descendientes');
assert.deepEqual(orden(F.familiaDe('Links', PADRES)), ['Links', 'Nieto', 'Telar'], 'un hijo: su cadena de padres y los suyos, no sus hermanos');
assert.deepEqual(orden(F.familiaDe('Nieto', PADRES)), ['Links', 'Nieto', 'Telar'], 'un nieto: hasta arriba');
assert.deepEqual([...F.familiaDe(undefined, PADRES)], [], 'sin mostrado, nadie');
assert.deepEqual([...F.familiaDe('Otro', PADRES)], ['Otro'], 'uno que no se conoce: él solo');
// un ciclo de padres no la cuelga
assert.deepEqual(orden(F.familiaDe('a', new Map([['a', 'b'], ['b', 'a'], ['c', 'a']]))), ['a', 'b', 'c']);
assert.deepEqual(orden(F.familiaDe('a', new Map([['a', 'a']]))), ['a'], 'padre de sí mismo');

// ── 2. quién se ve: el mundo puesto es el trabajo; el modo muestra solo «cliente» (y lo sin etiquetas) ──

const MUNDO = { Telar: 'personal', Links: 'personal', Contestadas: 'personal', Nieto: 'personal', Faro: 'trabajo', Molino: 'personal' };
const criterio = (mostrado, o = {}) => ({ mostrado, padres: PADRES, etiquetas: o.etiquetas ?? new Map(), agentes: o.agentes,
    modo: et => !et.length || et.includes('cliente'), mundo: mu => !mu || mu === 'trabajo' });
const seVen = (mostrado, o) => {
    const r = F.repartir(criterio(mostrado, o));
    return Object.keys(MUNDO).filter(n => r.seVe(n, undefined, MUNDO[n]));
};
assert.deepEqual(seVen(undefined), ['Faro'], 'sin mostrado: lo personal no se ve');
assert.deepEqual(seVen('Telar'), ['Telar', 'Links', 'Contestadas', 'Nieto', 'Faro'], 'Telar se mira: se ve con sus hijos y su nieto (el caso real)');
assert.deepEqual(seVen('Links'), ['Telar', 'Links', 'Nieto', 'Faro'],
    'un hijo se mira: con su padre (para quedar anidado) y su hijo; su hermano no');
// el modo: Links con etiquetas propias que el modo no muestra, y Nieto sin propias, que hereda las de Links
{
    const etiquetas = new Map([['Links', ['casa']]]);
    const r = F.repartir(criterio(undefined, { etiquetas }));
    assert.ok(!r.seVe('Links', undefined, 'trabajo') && !r.seVe('Nieto', undefined, 'trabajo'), 'el modo esconde a Links y a Nieto, que hereda sus etiquetas');
    assert.ok(r.seVe('Links', ['cliente'], 'trabajo'), 'las etiquetas que se le pasan mandan sobre las sabidas');
    assert.deepEqual(seVen('Telar', { etiquetas }), ['Telar', 'Links', 'Contestadas', 'Nieto', 'Faro'], 'mirando a Telar, el modo tampoco los esconde');
}
// de un agente no cuelga nadie: el que todavía lo tiene de padre no lo trae a su familia, ni él a ese
{
    const padres = new Map([...PADRES, ['Secretaría', ''], ['Secretaría › T454 el test', ''], ['Encargo', 'Secretaría'], ['Torre', 'Encargo']]);
    const etiquetas = new Map([['Secretaría', ['casa']]]);
    const r = m => F.repartir({ ...criterio(m, { agentes: ['Secretaría'], etiquetas }), padres });
    const familia = m => orden(r(m).familia);
    assert.deepEqual(familia('Secretaría › T454 el test'), ['Secretaría › T454 el test'], 'el de una tarea del agente: él solo');
    assert.deepEqual(familia('Encargo'), ['Encargo', 'Torre'], 'el que cuelga de un agente, de antes: con los suyos y sin el agente');
    assert.deepEqual(familia('Secretaría'), ['Secretaría'], 'el agente, sin ellos');
    assert.ok(!r().seVe('Encargo', undefined, 'trabajo'), 'sus etiquetas sí las hereda');
}

// ── 3. anidar: cada fila bajo su padre ──

{
    const fila = (nombre, padre) => ({ nombre, padre });
    const ver = filas => F.anidar(filas, f => f.nombre, f => f.padre).map(a => `${'·'.repeat(a.hondo)}${a.fila.nombre}${a.padre ? `<${a.padre.nombre}` : ''}`);
    assert.deepEqual(ver([fila('Faro'), fila('Links', 'Telar'), fila('Telar'), fila('Nieto', 'Links'), fila('Contestadas', 'Telar'),
        fila('Huérfano', 'No está'), fila('Yo', 'Yo')]),
    ['Faro', 'Telar', '·Links<Telar', '··Nieto<Links', '·Contestadas<Telar', 'Huérfano', 'Yo'],
    'los de arriba en su orden; los hijos bajo su padre, en el suyo; un padre que no está o él mismo: arriba');
    assert.deepEqual(ver([fila('A', 'B'), fila('B', 'A'), fila('C')]), ['C', '·A', '··B<A'], 'un ciclo: al final, colgado un nivel');
    assert.deepEqual(ver([fila('X'), fila('X', 'Y'), fila('Y')]), ['X', 'Y'], 'dos con el mismo nombre: el primero');
}

// ── 3b. los sin proyecto, aparte; y si el nombre de un hilo ya dice su unidad ──

{
    const fila = (nombre, o = {}) => ({ nombre, ...o });
    const r = F.apartar([fila('Faro', { p: 1 }), fila('Suelto', { sin: 1 }), fila('Links', { p: 1, padre: 'Faro' }), fila('Efímero', { padre: 'Suelto' }),
        fila('De un agente'), fila('Con proyecto', { p: 1, padre: 'Suelto' }), fila('A', { padre: 'B' }), fila('B', { padre: 'A' })],
    f => f.nombre, f => f.padre, f => !!f.sin, f => !!f.p);
    assert.deepEqual(r.sin.map(f => f.nombre), ['Suelto', 'Efímero'], 'el suelto y, bajo él, el que no cuenta');
    assert.deepEqual(r.de.map(f => f.nombre), ['Faro', 'Links', 'De un agente', 'Con proyecto', 'A', 'B'], 'los demás, en su orden; un ciclo no lo cuelga');
    const n = (v, nombre, ruta = 'obras/x') => F.nombraUnidad(v, { nombre, ruta });
    assert.ok(n('Faro', 'Faro del norte') && n('faro: el techo', 'Faro') && n('Bitacora', 'Bitácora'), 'una parte del título, o el título entero');
    assert.ok(n('Muelle nuevo', 'Astillero · Muelle nuevo') && !n('Astillero', 'Astillero · Muelle nuevo'), 'el título sí; solo el cliente, no');
    assert.ok(n('casa azul', 'Otra cosa', 'obras/casa-azul') && n('I01', 'Lámpara', 'x/backlog/I01.md'), 'o su carpeta, o su archivo');
    assert.ok(!n('Lino', 'Molino') && !n('Pintar', 'Faro') && !n('◌', 'Faro'), 'por palabras enteras');
    assert.deepEqual(F.delMundoPrimero([{ mundo: 'a' }, { mundo: 'b' }, {}], 'b').map(x => x.mundo), ['b', 'a', undefined]);
}

// ── 4. la barra de verdad (src/vistas/hilos.ts), en Node ──

const almacen = new Map();
globalThis.localStorage = { getItem: k => almacen.get(k) ?? null, setItem: (k, v) => almacen.set(k, String(v)), removeItem: k => almacen.delete(k) };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
const P = await armar('pagina', `export { BarraHilos } from './src/vistas/hilos'; export { modelo } from './src/modelo';
    export * as mundo from './src/web/mundo'; export * as buscadorHilos from './src/web/buscador-hilos';
    export { PantallaAgentes } from './src/vistas/dashboard/agentes'; export { I } from './src/web/iconos';
    export * as globo from './src/web/globo'; export * as modos from './src/web/modos';`);
const { modelo, mundo } = P;
/** Cómo se ve HILOS: la lista entera (`todos`, donde se prueba quién se ve y cómo se anida) o la bandeja (la sección 8). */
const lista_ = como => { P.modos.puesto().valores.hilos = como; };
assert.equal(P.modos.valor('hilos'), 'bandeja', 'de fábrica');
lista_('todos');

const hilo = (nombre, o = {}) => ({ id: `@${nombre.length}`, nombre, vivo: true, activo: false, archivado: false, vinculado: true,
    ruta: `/casa/${nombre}`, relativa: nombre.toLowerCase(), prioridad: 0, atencion: 'ninguna', visto: null, tiempo: 0, sesiones: [], ...o });
modelo.leido = true; modelo.viva = true;
modelo.secciones = [{ clave: 'agente:secretaria', nombre: 'Secretaría', hilos: ['Secretaría'], grupo: 'agentes' }];
modelo.hilos = [
    hilo('Faro', { mundo: 'trabajo' }),
    hilo('Telar', { mundo: 'personal' }),
    hilo('Links', { mundo: 'personal', padre: 'Telar' }),
    hilo('Contestadas', { mundo: 'personal', padre: 'Telar' }),
    hilo('Nieto', { mundo: 'personal', padre: 'Links' }),
    hilo('Molino', { mundo: 'personal' }),
    hilo('Secretaría', { mundo: 'personal', agente: 'secretaria' }),
    hilo('Secretaría › T454 el test', { mundo: 'personal', agente: 'secretaria' }),
];
mundo.recibir({ mundos: [{ nombre: 'trabajo', color: '', horario: [] }, { nombre: 'personal', color: '', horario: [] }], mundos_fuera: 'trabajo' });
assert.equal(mundo.puesto().mundo, 'trabajo');

/** La barra como texto: una línea por fila, con un «·» por nivel; las de otra máquina con su «máquina:»; las cabeceras y
 *  los submenús entre corchetes. */
const barra = (mostrado, otras = []) => {
    const recordado = {};
    const b = new P.BarraHilos();
    b.estado = { get: k => recordado[k], update: async () => {} };
    b.mostrado = mostrado; b.otras = otras;
    const filas = [];
    for (const [, clases, attrs] of b.html().matchAll(/<div class="item([^"]*)"([^>]*)>/g)) {
        const a = Object.fromEntries([...attrs.matchAll(/data-([a-z]+)="([^"]*)"/g)].map(x => [x[1], x[2]]));
        const hondo = Number(/hondo(\d)/.exec(clases)?.[1] ?? 0);
        const nombre = a.hilo ?? (a.accion === 'ir-remoto' ? a.id.replace('|', ':') : a.accion === 'seccion' ? `[${a.id}]` : '');
        if (nombre) filas.push(`${'·'.repeat(hondo)}${nombre}`);
    }
    return filas;
};
const desde = (filas, desdeAqui) => filas.slice(filas.indexOf(desdeAqui));

// de qué unidad es cada uno, y los que no son de ninguna, en su grupo
{
    const antes = modelo.hilos;
    const faro = { ruta: 'obras/faro', nombre: 'Faro', tipo: 'obra', icono: 'chispa', mundo: 'trabajo' };
    modelo.hilos = [hilo('Suelto', { sin_proyecto: true, vinculado: false, relativa: '.' }),
        hilo('Faro', { mundo: 'trabajo', proyecto: faro }), hilo('Techo', { mundo: 'trabajo', proyecto: faro, padre: 'Faro' }),
        hilo('Pintar', { mundo: 'trabajo', proyecto: faro }), hilo('Secretaría', { agente: 'secretaria' }),
        hilo('Apuntes', { sin_proyecto: true, relativa: 'docs' }), hilo('Efímero', { padre: 'Apuntes', vinculado: false }),
        hilo('Diario', { mundo: 'personal', sin_proyecto: true }),
        hilo('Mixto', { proyecto: { ruta: 'casa/patio', nombre: 'Patio', tipo: 'obra', icono: 'chispa', mundo: 'personal' } })];
    const otras = [{ nombre: 'servidor', en_linea: true, edad: 0, hilos: [
        { nombre: 'Lejos', vivo: true, relativa: 'notas', sin_proyecto: true, proyecto: null }, { nombre: 'De antes', vivo: true },
        { nombre: 'Luz', vivo: true, sin_proyecto: false, proyecto: faro }] }];
    assert.deepEqual(desde(barra('Faro', otras), '[__hilos]'), ['[__hilos]', 'Faro', '·Techo', 'Pintar', 'Mixto', 'servidor:De antes', 'servidor:Luz',
        '[__sin_proyecto]', 'Suelto', 'Apuntes', '·Efímero', 'servidor:Lejos'], 'los sueltos al final, sin los de otro mundo');
    const b = new P.BarraHilos(); const guardado = {};
    b.estado = { get: k => guardado[k], update: async (k, v) => { guardado[k] = v; } }; b.mostrado = 'Faro'; b.otras = otras;
    const fila = n => b.html().split('<div class="item').find(x => x.includes(`data-hilo="${n}"`) || x.includes(`|${n}"`));
    const texto = n => /<span class="item-texto">(.*?)<span class="item-fin">/s.exec(fila(n))[1];
    for (const n of ['Faro', 'Techo', 'Pintar', 'Luz']) assert.ok(texto(n).includes(P.I.chispa), `${n}: el ícono de su tipo`);
    assert.doesNotMatch(texto('Faro'), /item-sufijo/, 'su nombre ya la nombra');
    assert.doesNotMatch(texto('Techo'), /item-sufijo/, 'cuelga de uno de la misma');
    assert.match(texto('Pintar'), /item-sufijo tono-tenue"[^>]*>Faro</);
    assert.match(texto('Luz'), /item-sufijo tono-tenue"[^>]*>Faro</);
    assert.match(fila('Techo'), /obra: Faro/, 'en el globo, siempre');
    assert.doesNotMatch(fila('Mixto'), /Patio/, 'una unidad de otro mundo no se nombra');
    assert.match(texto('Apuntes'), /en docs</); assert.match(fila('Apuntes'), /en docs, sin proyecto/);
    assert.doesNotMatch(texto('Suelto'), /item-sufijo/);
    const cabeza = () => b.html().split('<div class="item').find(x => x.includes('data-id="__sin_proyecto"'));
    assert.match(cabeza(), />3</, 'cuenta los sueltos (no el efímero, ni el de otro mundo)');
    assert.ok(cabeza().includes('tono-atencion') && cabeza().includes(P.I.alerta), 'con su aviso');
    assert.match(fila('Suelto'), /item-fin.*data-accion="vincular"[^>]*data-id="Suelto".*item-acciones/s, 'vincularlo, siempre a la vista');
    assert.ok(!fila('Faro').includes('data-accion="vincular"') && !fila('Efímero').includes('data-accion="vincular"') && !fila('Lejos').includes('data-accion="vincular"'));
    b.buscado = { hilos: 'apuntes' };
    assert.match(cabeza(), />1</, 'buscando, los que calzan');
    b.buscado = { hilos: 'nadie' };
    assert.equal(cabeza(), undefined, 'y si ninguno calza, no sale');
    b.buscado = {};
    b.mensaje({ tipo: 'seccion', id: '__sin_proyecto' });
    assert.ok(cabeza() && !fila('Suelto'), 'se pliega');
    modelo.hilos = antes;
}

// sin mirar nada de lo personal: HILOS trae solo a Faro; lo de personal no se ve, ni se cuenta, ni se nombra; el agente,
// de otro mundo, tampoco (ni su hijo)
assert.deepEqual(desde(barra('Faro'), '[__hilos]'), ['[__hilos]', 'Faro']);
assert.ok(!barra('Faro').includes('Secretaría'), 'el agente de otro mundo no se ve');
{
    const b = new P.BarraHilos(); b.estado = { get: () => undefined, update: async () => {} }; b.mostrado = 'Faro'; b.otras = [];
    assert.doesNotMatch(b.html(), /personal|otros mundos|Telar|Molino/, 'ninguna fila dice que hay algo de otro mundo');
    // ni en una ayuda: el padre de un hilo del trabajo, o quien lo abrió, si es de otro mundo; y los agentes se cuentan sin él
    assert.match(b.html(), /ningún agente en este mundo/, 'el único agente es de otro mundo: la sección lo dice sin nombrarlo');
    const antes = modelo.hilos;
    modelo.hilos = [...antes, hilo('Puente', { mundo: 'trabajo', padre: 'Molino', abierto_por: { por: 'Secretaría', agente: 'secretaria', icono: '§' } }),
        hilo('Muelle', { mundo: 'trabajo', padre: 'Faro' })];
    b.otras = [{ nombre: 'servidor', en_linea: true, edad: 0, hilos: [{ nombre: 'Lejos', vivo: true, mundo: 'trabajo', padre: 'Molino', prioridad: 0, atencion: 'ninguna' }] }];
    const conPadres = b.html();
    assert.ok(conPadres.includes('Puente') && conPadres.includes('Lejos'), 'los del trabajo se ven');
    assert.doesNotMatch(conPadres, /Molino|Secretaría|secretaria|§/, 'y su padre de otro mundo no se nombra');
    mundo.poner('');
    assert.match(b.html(), /cuelga de «Molino»/, 'con ambos, sí');
    mundo.poner('trabajo');
    modelo.hilos = antes;
}

// el caso real: mirando a Telar, se ve en HILOS con sus hijos y su nieto, anidados
assert.deepEqual(desde(barra('Telar'), '[__hilos]'), ['[__hilos]', 'Faro', 'Telar', '·Links', '··Nieto', '·Contestadas']);
// mirando a Links: su padre (para que quede anidado) y su hijo; Contestadas, su hermano, no
assert.deepEqual(desde(barra('Links'), '[__hilos]'), ['[__hilos]', 'Faro', 'Telar', '·Links', '··Nieto']);

// los de otra máquina, igual: un hijo de Telar en el servidor se ve con él, anidado; sin mirarlo, no
const servidor = [{ nombre: 'servidor', en_linea: true, edad: 0, hilos: [
    { nombre: 'Rama', vivo: true, padre: 'Telar', mundo: 'personal' },
    { nombre: 'Lejano', vivo: true, mundo: 'personal' }] }];
assert.deepEqual(desde(barra('Telar', servidor), '[__hilos]'),
    ['[__hilos]', 'Faro', 'Telar', '·Links', '··Nieto', '·Contestadas', '·servidor:Rama']);
assert.deepEqual(desde(barra('Faro', servidor), '[__hilos]'), ['[__hilos]', 'Faro']);
// y mirando uno de allá, su padre de aquí se ve con él
assert.deepEqual(desde(barra('Rama', servidor), '[__hilos]'), ['[__hilos]', 'Faro', 'Telar', '·servidor:Rama']);

// el de una tarea de un agente, de otro mundo: mirarlo lo muestra en HILOS, suelto, y no trae al agente
{
    const filas = barra('Secretaría › T454 el test');
    assert.ok(!filas.includes('Secretaría'), 'el agente, de otro mundo, no');
    assert.deepEqual(desde(filas, '[__hilos]'), ['[__hilos]', 'Faro', 'Secretaría › T454 el test'], 'en HILOS, sin sangría');
}

// un agente sin hilo abierto va por el mundo de su carpeta (o la etiqueta de su hilo: `GET /mundos`, lo que dicen las
// grillas de ⚙ modos y ⚙ mundos): el de otro mundo no se ve; el de este y el sin clasificar, sí; y sin saberlo, se ve
{
    const sinHilo = clave => new RegExp(`data-accion="abrir-agente"[^>]*data-id="agente:${clave}"`);
    const html = () => { const b = new P.BarraHilos(); b.estado = { get: () => undefined, update: async () => {} }; b.mostrado = 'Faro'; b.otras = []; return b.html(); };
    modelo.secciones = [...modelo.secciones, ...['oficina', 'huerta', 'archivista'].map(c => ({ clave: `agente:${c}`, nombre: c, hilos: [c], grupo: 'agentes' }))];
    assert.ok(['oficina', 'huerta', 'archivista'].every(c => sinHilo(c).test(html())), 'sin saber de qué mundo son, se ven');
    mundo.recibirDetalle({ mundos: [{ nombre: 'trabajo', color: '', horario: [], areas: [], rutas: [], etiquetas: [], color_propio: '' },
        { nombre: 'personal', color: '', horario: [], areas: [], rutas: [], etiquetas: [], color_propio: '' }], fuera: 'trabajo', tintas: [],
        agentes: [{ clave: 'oficina', nombre: 'oficina', carpeta: 'agentes/oficina/', mundo: 'trabajo', por: 'ruta', valor: 'agentes/oficina/' },
            { clave: 'huerta', nombre: 'huerta', carpeta: 'agentes/huerta/', mundo: 'personal', por: 'ruta', valor: 'agentes/huerta/' },
            { clave: 'archivista', nombre: 'archivista', carpeta: 'agentes/archivista/', mundo: '', por: '', valor: '' }] });
    const h = html();
    assert.ok(sinHilo('oficina').test(h) && sinHilo('archivista').test(h), 'el de este mundo y el sin clasificar, sí');
    assert.ok(!sinHilo('huerta').test(h), 'el de otro mundo por su carpeta, no');
    // el mundo que trae su sección (`telar config`: el de su agente.toml, aquí «personal») vale antes de leer `GET /mundos`,
    // y le gana a lo que diga ahí: un agente privado no se asoma ni un momento al abrir la página en el trabajo
    modelo.secciones = [...modelo.secciones, { clave: 'agente:jardin', nombre: 'Jardín', hilos: ['Jardín'], grupo: 'agentes', mundo: 'personal' }];
    assert.ok(!sinHilo('jardin').test(html()), 'su sección dice personal: no se ve en el trabajo');
    mundo.poner('');
    assert.ok(sinHilo('jardin').test(html()), 'con ambos, sí');
    mundo.poner('personal');
    assert.ok(sinHilo('jardin').test(html()) && !sinHilo('oficina').test(html()), 'en personal, él sí y el del trabajo no');
    mundo.poner('trabajo');
    // con un hilo suyo abierto va por el mundo de su hilo (el que derivó telar, que también mira su agente.toml)
    modelo.hilos = [...modelo.hilos, hilo('Jardín', { mundo: 'personal', agente: 'jardin' })];
    assert.ok(!barra('Faro').includes('Jardín'), 'abierto, tampoco se ve en el trabajo');
    // y cerrado, igual
    modelo.hilos = modelo.hilos.filter(x => x.nombre !== 'Jardín');
    assert.ok(!sinHilo('jardin').test(html()) && !sinHilo('huerta').test(html()), 'ni cerrado');
    assert.ok(sinHilo('oficina').test(html()), 'el del trabajo, sí');
    modelo.hilos = modelo.hilos.filter(x => x.nombre !== 'Jardín');
    modelo.secciones = modelo.secciones.filter(x => x.clave !== 'agente:jardin');
}

// lo de otro mundo, fuera de la barra: ⌘K (sus hilos y sus agentes, web/buscador-hilos.ts), la vista de agentes y los
// destinos de la instrucción (`seVe`, `agentesQueSeVen`) tampoco lo nombran. Un agente, según lo que pide su agente.toml
// (`fuera_de_su_mundo`): esconder, el de fábrica (el 23-nov, en el trabajo, los tres nombraban a un agente personal), o
// ver (en todos los mundos: él; lo demás suyo sigue siendo de su mundo)
{
    const secciones = modelo.secciones, hilos = modelo.hilos;
    const conFuera = f => {
        modelo.secciones = [...secciones, { clave: 'agente:jardin', nombre: 'Jardín', hilos: ['Jardín'], grupo: 'agentes', mundo: 'personal',
            ...(f ? { fuera_de_su_mundo: f } : {}) }, { clave: 'agente:bodega', nombre: 'Bodega', hilos: ['Bodega'], grupo: 'agentes' }];
    };
    modelo.hilos = [...hilos, hilo('Jardín', { mundo: 'personal', agente: 'jardin' }),
        hilo('Jardín › T12 la poda', { mundo: 'personal', padre: 'Jardín' }),
        hilo('Registro', { mundo: 'personal', padre: 'Jardín › T12 la poda' })];
    const otras = [{ nombre: 'servidor', hilos: [{ nombre: 'Jardín › T13', vivo: true, mundo: 'personal', agente: 'jardin' },
        { nombre: 'Huerto', vivo: true, mundo: 'personal' }] }];
    const [fh, fa] = P.buscadorHilos.fuentes({ otras: () => otras, mostrar() {}, orden() {} });
    const k = () => [...fh.resultados(''), ...fa.resultados('')].map(r => r.titulo);
    const vista = () => {
        let pintado = [];
        const v = new P.PantallaAgentes({ pintar: h => { pintado = h; } });
        v.lista = [{ agente: { clave: 'secretaria', nombre: 'Secretaría' }, mundo: 'trabajo', encargos: [] },
            { agente: { clave: 'jardin', nombre: 'Jardín' }, mundo: 'personal', encargos: [] }];
        v.pintar();
        return pintado.join('');
    };
    const destinos = () => [...P.mundo.agentesQueSeVen(modelo.secciones.filter(x => x.grupo === 'agentes'), modelo.hilos).map(a => a.nombre),
        // (los hilos, sin el de cada agente, que va como agente: como en web/instruccion.ts)
        ...modelo.hilos.filter(h => !modelo.secciones.some(a => a.grupo === 'agentes' && a.hilos.includes(h.nombre))
            && P.mundo.seVe(h.mundo)).map(h => h.nombre)];
    const suyo = t => t.startsWith('Jardín') || t === 'Registro';
    mundo.poner('trabajo');

    // de fábrica (sin la línea), esconder; y el «al-final» de antes (la foto de una máquina sin actualizar), lo mismo
    for (const f of [undefined, 'esconder', 'al-final']) {
        conFuera(f);
        assert.equal(P.mundo.fueraDe('jardin'), 'esconder', `${f}: esconder`);
        const enK = k();
        assert.ok(!enK.some(suyo), 'en el trabajo, ⌘K no nombra al agente ni a los suyos');
        assert.ok(!enK.includes('Telar') && !enK.includes('Huerto') && !enK.includes('huerta'), 'ni nada de personal, de aquí o de otra máquina');
        assert.ok(enK.includes('Faro') && enK.includes('Bodega'), 'lo del trabajo y un agente sin mundo sabido, sí');
        const v = vista();
        assert.ok(v.includes('Secretaría') && !v.includes('Jardín'), 'la vista de agentes, sin él');
        assert.doesNotMatch(v, /otros? mundos?/, 'y sin contarlo');
        const d = destinos();
        assert.ok(!d.some(suyo) && !d.includes('huerta') && !d.includes('Telar') && d.includes('oficina'), 'los destinos de la instrucción, solo los del puesto');
        assert.ok(!barra('Faro').includes('Jardín'), 'ni en la barra');
    }
    mundo.poner('personal');
    assert.ok(k().includes('Jardín') && k().includes('Jardín › T13') && vista().includes('Jardín') && destinos().includes('Jardín'),
        'en su mundo, en los tres');
    mundo.poner('');
    assert.ok(k().includes('Jardín') && vista().includes('Jardín'), 'con ambos, también');
    mundo.poner('trabajo');

    // ver: en todos los mundos, también en la barra
    conFuera('ver');
    assert.ok(k().includes('Jardín') && vista().includes('Jardín') && destinos().includes('Jardín'), 'en el trabajo, en los tres');
    assert.ok(barra('Faro').includes('Jardín'), 'y en la barra');
    assert.ok(!k().includes('Registro') && !k().includes('Jardín › T12 la poda') && !barra('Faro').some(x => x.includes('T12')), 'lo demás suyo sigue siendo de personal');
    assert.ok(P.mundo.seVeNombre('Jardín') && !P.mundo.seVeNombre('Registro') && !P.mundo.seVeNombre('Huerto', otras[0].hilos) && P.mundo.seVeNombre('Nadie sabe'),
        'por su nombre (el de un aviso): igual; uno que no se conoce, sí');

    // lo que escribe ⚙ mundos (`GET /mundos`, lo último) le gana a la sección (de cuando se leyó `telar config`)
    conFuera('esconder');
    assert.ok(!P.mundo.seVeNombre('Jardín'), 'el que se esconde, por su nombre tampoco');
    const detalle = P.mundo.detalles();
    P.mundo.recibirDetalle({ ...detalle, agentes: [...detalle.agentes, { clave: 'jardin', nombre: 'Jardín', carpeta: '', mundo: 'personal',
        por: 'agente.toml', valor: '', fuera_de_su_mundo: 'ver' }] });
    assert.equal(P.mundo.fueraDe('agente:jardin'), 'ver');
    P.mundo.recibirDetalle(detalle);
    mundo.poner('trabajo');
    modelo.secciones = secciones; modelo.hilos = hilos;
}

// un agente que vive en otra máquina y cuya carpeta todavía no llega a esta (su sección trae `maquina`, de la foto de
// allá): sale en AGENTES con su hilo de allá, una sola vez (no también en HILOS), sin casa, y por su mundo
{
    const secciones = modelo.secciones;
    modelo.secciones = [...secciones, { clave: 'agente:lejano', nombre: 'Lejano', hilos: ['Lejano'], home: false, grupo: 'agentes',
        mundo: 'personal', maquina: 'servidor' }];
    const servidor = [{ nombre: 'servidor', en_linea: true, edad: 0, hilos: [{ nombre: 'Lejano', vivo: true, mundo: 'personal' }] }];
    mundo.poner('personal');
    const filas = barra('Faro', servidor);
    assert.equal(filas.filter(f => f === 'servidor:Lejano').length, 1, 'una sola vez');
    assert.ok(filas.indexOf('servidor:Lejano') < filas.indexOf('[__hilos]'), 'en AGENTES');
    const b = new P.BarraHilos(); b.estado = { get: () => undefined, update: async () => {} }; b.mostrado = 'Faro'; b.otras = [];
    const sinHilo = b.html();
    assert.ok(/data-accion="abrir-agente"[^>]*data-id="agente:lejano"/.test(sinHilo), 'sin hilo vivo allá: se abre (allá)');
    assert.ok(!/data-accion="home"[^>]*data-id="agente:lejano"/.test(sinHilo), 'sin casa aquí');
    mundo.poner('trabajo');
    assert.ok(!barra('Faro', servidor).includes('servidor:Lejano'), 'de personal: en el trabajo no sale');
    modelo.secciones = secciones;
}

// un agente con su carpeta aquí que vive en otra máquina (su sección, de descubrir, sin `maquina`): su hilo vivo allá lo
// trae la foto de allá. Sale en AGENTES con ese hilo, una sola vez (no también en HILOS), y no en gris como uno sin hilo
// (el agente del laptop, en la página del servidor)
{
    const secciones = modelo.secciones;
    modelo.secciones = [...secciones, { clave: 'agente:cuaderno', nombre: 'Cuaderno', hilos: ['Cuaderno'], grupo: 'agentes', mundo: 'trabajo' }];
    const laptop = [{ nombre: 'laptop', en_linea: true, edad: 0, hilos: [{ nombre: 'Cuaderno', vivo: true, mundo: 'trabajo' }] }];
    const filas = barra('Faro', laptop);
    assert.equal(filas.filter(f => f === 'laptop:Cuaderno').length, 1, 'una sola vez');
    assert.ok(filas.indexOf('laptop:Cuaderno') < filas.indexOf('[__hilos]'), 'en AGENTES, con su hilo de allá');
    const b = new P.BarraHilos(); b.estado = { get: () => undefined, update: async () => {} }; b.mostrado = 'Faro'; b.otras = laptop;
    assert.ok(!/data-accion="abrir-agente"[^>]*data-id="agente:cuaderno"/.test(b.html()), 'no en gris');
    // dormido o cerrado allá: sin hilo vivo, en gris como siempre
    const cerrado = [{ ...laptop[0], hilos: [{ nombre: 'Cuaderno', vivo: false, mundo: 'trabajo' }] }];
    b.otras = cerrado;
    assert.ok(/data-accion="abrir-agente"[^>]*data-id="agente:cuaderno"/.test(b.html()), 'sin hilo vivo allá: en gris, con su ▷');
    modelo.secciones = secciones;
}

// un agente con su carpeta solo aquí, que vive en otra máquina donde no está (su sección trae `solo_aqui`: la foto de
// allá no lo tiene): abrirlo no puede funcionar, así que su fila no ofrece el ▷ ni lo abre con un clic; lleva a su casa,
// que sí está aquí, con el ⚠ y el globo que dicen qué pasa y qué hacer
{
    const secciones = modelo.secciones;
    const linea = 'su carpeta está solo en esta máquina y los agentes viven en servidor: así no se puede abrir ni encargarle nada.';
    modelo.secciones = [...secciones, { clave: 'agente:tarjetero', nombre: 'Tarjetero', hilos: ['Tarjetero'], home: true, grupo: 'agentes',
        mundo: 'trabajo', solo_aqui: linea, vive_en: 'servidor' }];
    const b = new P.BarraHilos(); b.estado = { get: () => undefined, update: async () => {} }; b.mostrado = 'Faro'; b.otras = [];
    const html = b.html();
    const fila = html.split('<div').find(x => /data-id="agente:tarjetero"/.test(x) && /class="[^"]*solo-aqui/.test(x)) ?? '';
    assert.ok(fila, 'sale en AGENTES, marcada');
    assert.ok(!/data-accion="abrir-agente"[^>]*data-id="agente:tarjetero"/.test(html), 'sin el ▷ que lo abriría (iría allá, donde no está)');
    assert.ok(/data-accion="home"[^>]*data-id="agente:tarjetero"/.test(fila), 'un clic lleva a su casa, que está aquí');
    assert.ok(fila.includes(`title="Tarjetero: ${linea}"`), 'el globo de la fila dice qué pasa');
    assert.ok(/tono-atencion/.test(fila), 'el ⚠ que lo distingue de uno solo cerrado');
    assert.ok(/data-accion="menu-agente"[^>]*data-id="agente:tarjetero"/.test(html), 'su ⋯: eliminarlo, que funciona aquí');
    modelo.secciones = secciones;
}

// un agente recién creado en la máquina donde viven los agentes, pedido desde esta (su sección trae `maquina` y `recien`:
// su carpeta todavía no llega): listo para abrir, como cualquiera cerrado, sin ⚠; el globo dice dónde quedó, sin «telar
// doctor» (no hay nada que arreglar)
{
    const secciones = modelo.secciones;
    modelo.secciones = [...secciones, { clave: 'agente:vela', nombre: 'Vela', hilos: ['Vela'], home: false, grupo: 'agentes',
        mundo: 'trabajo', maquina: 'servidor', recien: true }];
    const b = new P.BarraHilos(); b.estado = { get: () => undefined, update: async () => {} }; b.mostrado = 'Faro'; b.otras = [];
    const html = b.html();
    const fila = html.split('<div').find(x => /data-accion="abrir-agente"[^>]*data-id="agente:vela"/.test(x)) ?? '';
    assert.ok(fila, 'sale en AGENTES, y un clic lo abre (allá)');
    assert.ok(!/solo-aqui|tono-atencion/.test(fila), 'sin ⚠');
    assert.ok(fila.includes('en servidor, donde lo acabas de crear'), 'el globo dice dónde quedó');
    assert.ok(!fila.includes('telar doctor'), 'y no manda a arreglar nada');
    modelo.secciones = secciones;
}

// un agente eliminado sale de AGENTES al tiro (`modelo.sacarAgente`, lo que hace ⋯ › eliminar al volver bien), sin quedar
// en gris como uno sin hilo abierto mientras la configuración se relee; los demás no se tocan
{
    const secciones = modelo.secciones;
    modelo.secciones = [...secciones, { clave: 'agente:bodega', nombre: 'Bodega', hilos: ['Bodega'], grupo: 'agentes', mundo: 'trabajo' }];
    const pintada = () => { const b = new P.BarraHilos(); b.estado = { get: () => undefined, update: async () => {} }; b.mostrado = 'Faro'; b.otras = []; return b.html(); };
    assert.ok(/data-accion="abrir-agente"[^>]*data-id="agente:bodega"/.test(pintada()), 'antes: sin hilo, en gris, con su ▷');
    assert.ok(P.buscadorHilos.agentesNombrados().some(x => x.seccion.clave === 'agente:bodega'), 'y en ⌘K');
    let avisos = 0;
    const suelta = modelo.cambio.event(() => avisos++);
    modelo.sacarAgente('bodega');
    assert.equal(avisos, 1, 'la barra se redibuja');
    assert.ok(!pintada().includes('agente:bodega'), 'después: no sale, ni en gris');
    assert.ok(!P.buscadorHilos.agentesNombrados().some(x => x.seccion.clave === 'agente:bodega'), '⌘K tampoco lo ofrece');
    assert.deepEqual(modelo.secciones, secciones, 'los demás quedan como estaban');
    modelo.sacarAgente('agente:nadie');
    assert.equal(avisos, 1, 'uno que no está: nada que redibujar');
    suelta.dispose();
    modelo.secciones = secciones;
}

// ── 4b. el «↳» y la sangría, solo bajo el padre de verdad, y visible en la misma sección ──
// El 24-nov, en la página del servidor, «Vitrina flujo» (padre: un agente) se veía «↳» justo bajo «Vitrina»
// (otro hilo, del laptop), y tres hilos sueltos con «↳» bajo otro hilo: el «↳» de quién lo abrió, puesto
// aunque su padre no estuviera a la vista, parecía colgarlos del de arriba. Ahora: bajo su padre si se ve; si no, o si es
// un agente (que no tiene subhilos: AGENTES es plano), suelto y sin «↳» (quién lo abrió y de quién cuelga, en la ayuda)
{
    const secciones = modelo.secciones, hilos = modelo.hilos;
    modelo.secciones = [...secciones, { clave: 'agente:cartero', nombre: 'Cartero', hilos: ['Cartero'], grupo: 'agentes', mundo: 'trabajo' }];
    const abrio = (por, o = {}) => ({ padre: por, abierto_por: { por, agente: '', cuando: '2026-11-24T21:00:00', icono: '', ...o } });
    const ficha = { etiqueta: 'Tienda · Vitrina nueva' };
    modelo.hilos = [...hilos,
        hilo('Cartero', { mundo: 'trabajo', agente: 'cartero', icono: '◆' }),
        // padre agente (de antes de migrar), con un hijo suyo debajo
        hilo('Vitrina', { mundo: 'trabajo', ficha }),
        hilo('Vitrina flujo', { mundo: 'trabajo', ficha, ...abrio('Cartero') }),
        hilo('Momentos', { mundo: 'trabajo', ...abrio('Vitrina flujo') }),
        // el de una tarea del agente: suyo (su letra), sin colgar de él
        hilo('Cartero › T45 Estampillas', { mundo: 'trabajo', agente: 'cartero', icono: '◆', abierto_por: { por: 'tarea T45', agente: 'cartero', icono: '◆' } }),
        // padre archivado
        hilo('Archivista › T458 Aspas', { mundo: 'trabajo', vivo: false, archivado: true }),
        hilo('Aspas', { mundo: 'trabajo', ...abrio('Archivista › T458 Aspas') }),
        // lo abrió un agente (su letra) desde un hijo suyo que ya no está
        hilo('Cartas', { mundo: 'trabajo', ...abrio('Archivista › T532 Cartas', { agente: 'archivista', icono: 'A' }) }),
        // padre de otro mundo (Telar, personal, sin mirarlo)
        hilo('Cruce', { mundo: 'trabajo', padre: 'Telar' }),
        // tres niveles reales en HILOS
        hilo('F1', { mundo: 'trabajo', padre: 'Faro' }),
        hilo('F2', { mundo: 'trabajo', ...abrio('F1') }),
    ];
    // en otra máquina: uno cuyo padre no tiene ventana aquí, y uno bajo «Vitrina flujo», que va con él
    const servidor = [{ nombre: 'servidor', en_linea: true, edad: 0, hilos: [
        { nombre: 'Lejos', vivo: true, mundo: 'trabajo', padre: 'Nadie de aquí' },
        { nombre: 'Bajo flujo', vivo: true, mundo: 'trabajo', padre: 'Vitrina flujo' }] }];
    const b = new P.BarraHilos();
    b.estado = { get: () => undefined, update: async () => {} };
    b.mostrado = 'Faro'; b.otras = servidor;
    const html = b.html();
    const filas = [];
    for (const m of html.matchAll(/<div class="item([^"]*)"([^>]*)>/g)) {
        const a = Object.fromEntries([...m[2].matchAll(/data-([a-z]+)="([^"]*)"/g)].map(x => [x[1], x[2]]));
        const nombre = a.hilo ?? (a.accion === 'ir-remoto' ? a.id.replace('|', ':') : a.accion === 'seccion' ? `[${a.id}]` : '');
        const fin = html.indexOf('<div class="item', m.index + 1);
        const suyo = html.slice(m.index, fin < 0 ? undefined : fin);
        if (nombre) filas.push({ nombre, hondo: Number(/hondo(\d)/.exec(m[1])?.[1] ?? 0), html: suyo,
            titulo: /<span class="item-titulo">([^<]*)</.exec(suyo)?.[1] ?? '' });
    }
    const de = n => { const f = filas.find(x => x.nombre === n); assert.ok(f, `está ${n}`); return f; };
    const linea = filas.map(f => `${'·'.repeat(f.hondo)}${f.nombre}`);
    const agentes = linea.slice(linea.indexOf('[__agentes]'), linea.indexOf('[__hilos]'));
    const enHilos = linea.slice(linea.indexOf('[__hilos]'));
    // AGENTES es plano: el que lo tiene de padre va en HILOS, suelto, con los suyos debajo (también el de otra máquina)
    assert.ok(agentes.includes('Cartero') && !agentes.some(x => x.startsWith('·')), 'AGENTES, sin nadie colgando');
    const g = enHilos.indexOf('Vitrina flujo');
    assert.deepEqual(enHilos.slice(g, g + 3), ['Vitrina flujo', '·Momentos', '·servidor:Bajo flujo'], 'suelto, con los suyos');
    const cuenta = Number(/data-id="__hilos"[^]*?item-sufijo[^>]*>(\d+)</.exec(html)?.[1]);
    assert.equal(cuenta, enHilos.slice(1).findIndex(x => x.startsWith('[')), 'la cuenta de HILOS, con todos');
    const tarea = de('Cartero › T45 Estampillas');
    assert.ok(enHilos.includes('Cartero › T45 Estampillas') && !tarea.html.includes(P.I.hijo), 'el de una tarea del agente, suelto');
    assert.equal(tarea.titulo, 'T45 Estampillas', 'sin repetir el nombre del agente');
    assert.match(tarea.html, /item-prefijo[^>]*>◆</, 'que lo dice su letra');
    // tres niveles reales en HILOS
    const f = enHilos.indexOf('Faro');
    assert.deepEqual(enHilos.slice(f, f + 3), ['Faro', '·F1', '··F2'], 'abuelo, padre e hijo, cada uno visible');
    // padre archivado, de otro mundo, en otra máquina sin ventana aquí, o un hijo de agente que ya no está: sueltos
    for (const n of ['Aspas', 'Cartas', 'Cruce', 'servidor:Lejos', 'Vitrina', 'Vitrina flujo']) {
        assert.equal(de(n).hondo, 0, `${n}: sin sangría`);
        assert.ok(!de(n).html.includes(P.I.hijo), `${n}: sin «↳»`);
    }
    assert.match(de('Aspas').html, /lo abrió «Archivista › T458 Aspas»/, 'quién lo abrió, en la ayuda');
    assert.doesNotMatch(de('Cruce').html, /Telar/, 'su padre es de otro mundo: ni en la ayuda se nombra');
    assert.match(de('servidor:Lejos').html, /cuelga de «Nadie de aquí»/, 'también el de otra máquina');
    assert.match(de('Cartas').html, /item-prefijo[^>]*>A</, 'el que abrió un agente lleva su letra, no un «↳»');
    // los que sí cuelgan, con su «↳»
    for (const n of ['Momentos', 'F1', 'F2']) assert.ok(de(n).html.includes(P.I.hijo), `${n}: con «↳»`);
    // dos con el mismo título (el de la ficha de su carpeta): cada uno con su nombre, para no confundirlos
    assert.equal(de('Vitrina').titulo, 'Vitrina');
    assert.equal(de('Vitrina flujo').titulo, 'Vitrina flujo');
    // el agente plegado o escondido: su hijo vuelve a HILOS, suelto
    {
        const b2 = new P.BarraHilos();
        b2.estado = { get: k => k === 'telar.cabeceras' ? { __agentes: false } : undefined, update: async () => {} };
        b2.mostrado = 'Faro'; b2.otras = servidor;
        const h2 = b2.html();
        assert.match(h2, /<div class="item(?![^"]*hondo)[^"]*"[^>]*data-hilo="Vitrina flujo"/, 'AGENTES plegado: suelto en HILOS');
        assert.match(h2, /<div class="item[^"]*hondo1[^"]*"[^>]*data-hilo="Momentos"/, 'y su hijo, bajo él');
    }
    modelo.secciones = secciones; modelo.hilos = hilos;
}

// ── 4c. ARCHIVO: los de esta máquina y los de las otras, de su foto, marcados con su máquina ──
// El 24-nov, la página del servidor decía «archivo 36»: solo los suyos. Los del laptop (215) no viajaban en su foto.
// Ahora viajan (`archivados`) y van aquí, con su máquina y «retomar en M»; con el filtro de mundo de siempre
{
    const hilos = modelo.hilos;
    modelo.hilos = [...hilos,
        hilo('Propio', { mundo: 'trabajo', vivo: false, archivado: true }),
        hilo('Propio personal', { mundo: 'personal', vivo: false, archivado: true }),
        // archivado aquí siendo del laptop (su conversación vive allá): sale una vez, el de aquí, con «retomar en laptop»
        hilo('Mudado', { mundo: 'trabajo', vivo: false, archivado: true, dueno: 'laptop' })];
    const laptop = [{ nombre: 'laptop', en_linea: true, edad: 0, hilos: [{ nombre: 'Vivo allá', vivo: true, mundo: 'trabajo' }],
        archivados: [
            { nombre: 'Del laptop', relativa: 'empresa/x', mundo: 'trabajo', actividad: '2026-11-20T10:00:00' },
            { nombre: 'Del laptop personal', mundo: 'personal' },
            { nombre: 'Sin mundo', mundo: '' },
            { nombre: 'Mudado', mundo: 'trabajo' },
            { nombre: 'Vivo allá', mundo: 'trabajo' },
            { nombre: 'Faro', mundo: 'trabajo' }] }];
    const b = new P.BarraHilos();
    b.estado = { get: k => k === 'telar.cabeceras' ? { __archivo: true } : undefined, update: async () => {} };
    b.mostrado = 'Faro'; b.otras = laptop;
    const html = b.html();
    const enArchivo = html.slice(html.indexOf('data-id="__archivo"'));
    const ids = [...enArchivo.matchAll(/<div class="item[^"]*"[^>]*?(?:data-hilo="([^"]*)"|data-id="([^"]*)")/g)].map(m => m[1] ?? m[2]);
    for (const n of ['Propio', 'Mudado', 'laptop|Del laptop', 'laptop|Sin mundo']) assert.ok(ids.includes(n), `en ARCHIVO: ${n}`);
    for (const n of ['Propio personal', 'laptop|Del laptop personal']) assert.ok(!ids.includes(n), `de otro mundo, no: ${n}`);
    assert.ok(!ids.includes('laptop|Mudado'), 'el que aquí ya está (archivado aquí siendo de allá) no se repite');
    assert.ok(!ids.includes('laptop|Vivo allá'), 'uno que vive allá no va al archivo');
    assert.ok(!ids.includes('laptop|Faro'), 'uno con el mismo nombre que uno de aquí, tampoco');
    const cuenta = Number(/data-id="__archivo"[^]*?item-sufijo[^>]*>(\d+)</.exec(html)?.[1]);
    assert.equal(cuenta, ids.length, 'la cuenta, con los de allá');
    const fila = id => { const i = enArchivo.indexOf(`data-id="${id}"`); return enArchivo.slice(enArchivo.lastIndexOf('<div class="item', i), enArchivo.indexOf('<div class="item', i + 1)); };
    assert.match(fila('laptop|Del laptop'), /data-accion="retomar-remoto"[^>]*data-id="laptop\|Del laptop"[^>]*title="retomar en laptop/, '«retomar en laptop»');
    assert.match(fila('laptop|Del laptop'), /class="item[^"]*apagada/, 'tenue, como los archivados de aquí');
    assert.match(fila('laptop|Del laptop'), /archivado en laptop/, 'su máquina, en la ayuda y en su columna');
    assert.ok(b.archivadoAlla('laptop:Del laptop') && !b.archivadoAlla('laptop:Vivo allá'), 'se mira en su conversación, no en una terminal');
    // el buscador de HILOS los filtra también
    almacen.set('telar.barra.buscado', JSON.stringify({ hilos: 'empresa/x' }));
    const b2 = new P.BarraHilos();
    b2.estado = b.estado; b2.mostrado = 'Faro'; b2.otras = laptop;
    const h2 = b2.html();
    assert.ok(h2.includes('data-id="laptop|Del laptop"') && !h2.includes('data-id="laptop|Sin mundo"'), 'lo buscado, también en los de allá');
    almacen.delete('telar.barra.buscado');
    modelo.hilos = hilos;
}

// ── 4d. la fila elegida: la que se mira lleva el fondo de selección (.activa), y ninguna otra ──
// El 25-nov la barra dejó de marcar la fila del hilo que se miraba. La página llama lo que se mira por su clave
// (navegador/app.ts, `mostrar`): el nombre a secas si vive aquí, «rem:<máquina>:<hilo>» si se mira en otra; y desde la
// mudanza la página sigue al hilo a donde vive (web/donde-vive.ts), así que uno llevado al servidor se mira como
// «rem:servidor:X» y su fila es la de la foto. La barra comparaba el nombre a secas, y solo en las filas de aquí: las de
// otra máquina, los hijos de un agente de allá y los archivados de allá nunca quedaban marcados. Aquí, con las claves
// de verdad, en cada sección
{
    const hilos = modelo.hilos;
    modelo.hilos = [...hilos,
        // una ventana de aquí que mira un hilo del servidor
        hilo('Ventana', { mundo: 'trabajo', remoto: 'servidor' }),
        // archivado aquí siendo del laptop
        hilo('Mudado', { mundo: 'trabajo', vivo: false, archivado: true, dueno: 'laptop' })];
    const otras = [
        { nombre: 'servidor', en_linea: true, edad: 0, hilos: [
            { nombre: 'Llevado', vivo: true, mundo: 'trabajo' },
            { nombre: 'Rama', vivo: true, padre: 'Telar', mundo: 'personal' },
            { nombre: 'Secretaría › T9 lejos', vivo: true, mundo: 'personal', agente: 'secretaria' },
            // el mismo nombre que uno de aquí: mirar el de aquí no marca este
            { nombre: 'Molino', vivo: true, mundo: 'personal' }] },
        { nombre: 'laptop', en_linea: true, edad: 0, hilos: [], archivados: [{ nombre: 'Del laptop', mundo: 'trabajo' }] }];
    const activas = (mostrado, dashboard = false) => {
        const b = new P.BarraHilos();
        b.estado = { get: k => k === 'telar.cabeceras' ? { __archivo: true } : undefined, update: async () => {} };
        b.aqui = 'laptop2'; b.mostrado = mostrado; b.otras = otras; b.dashboardActivo = dashboard;
        return [...b.html().matchAll(/<div class="item([^"]*)"([^>]*)>/g)].filter(([, c]) => /\bactiva\b/.test(c))
            .map(([, , a]) => /data-hilo="([^"]*)"/.exec(a)?.[1] ?? /data-id="([^"]*)"/.exec(a)?.[1]);
    };
    assert.deepEqual(activas('Faro'), ['Faro'], 'uno de aquí: su fila');
    assert.deepEqual(activas('Links'), ['Links'], 'un hijo de aquí, bajo su padre');
    assert.deepEqual(activas('Secretaría'), ['Secretaría'], 'un agente, en AGENTES');
    assert.deepEqual(activas('Secretaría › T454 el test'), ['Secretaría › T454 el test'], 'el de una tarea de un agente, en HILOS');
    assert.deepEqual(activas('rem:servidor:Llevado'), ['servidor|Llevado'], 'uno de otra máquina (llevado allá): su fila de la foto');
    assert.deepEqual(activas('rem:servidor:Rama'), ['servidor|Rama'], 'uno de allá que cuelga de uno de aquí');
    assert.deepEqual(activas('rem:servidor:Secretaría › T9 lejos'), ['servidor|Secretaría › T9 lejos'], 'el de una tarea de un agente, de allá');
    assert.deepEqual(activas('rem:laptop:Del laptop'), ['laptop|Del laptop'], 'un archivado de otra máquina, abierto');
    assert.deepEqual(activas('Ventana'), ['Ventana'], 'una ventana de aquí que mira allá, por su nombre');
    assert.deepEqual(activas('rem:servidor:Ventana'), ['Ventana'], 'y por la clave de allá');
    assert.deepEqual(activas('rem:laptop:Mudado'), ['Mudado'], 'uno archivado aquí siendo de allá, por la clave de allá');
    assert.deepEqual(activas('Molino'), ['Molino'], 'el de aquí, no el de allá con el mismo nombre');
    assert.deepEqual(activas('rem:laptop2:Faro'), ['Faro'], 'la clave de otra máquina que es esta: el de aquí');
    assert.deepEqual(activas('Faro', true), [], 'en el dashboard, ninguna');
    // mirar uno de allá con su clave de verdad trae a su familia, como uno de aquí: Rama sube a HILOS bajo Telar
    {
        const b = new P.BarraHilos();
        b.estado = { get: () => undefined, update: async () => {} };
        b.mostrado = 'rem:servidor:Rama'; b.otras = otras;
        const html = b.html();
        const hilosA = html.slice(html.indexOf('data-id="__hilos"'));
        assert.ok(hilosA.includes('data-id="servidor|Rama"') && hilosA.includes('data-hilo="Telar"'), 'Rama y Telar, en HILOS');
    }
    modelo.hilos = hilos;
}

// ── 4e. dónde vive: el punto tenue solo si vive en otra máquina, y al pasar el mouse, en cuál ──
// El 25-nov la persona vio «Bitácora» marcado como si viviera en el servidor. En la página del laptop no lo lleva; en la del
// servidor sí, porque allá vive en otra máquina (el laptop), y lo dice al pasar el mouse. Las dos páginas, aquí: la del
// laptop con ventanas que miran al servidor, y la del servidor con los del laptop en su foto
{
    const hilos = modelo.hilos;
    const lugar = (html, clave) => {
        const i = html.indexOf(clave);
        assert.ok(i >= 0, `está: ${clave}`);
        const fila = html.slice(html.lastIndexOf('<div class="item', i), html.indexOf('<div class="item', i + 1));
        const ranuras = fila.slice(fila.indexOf('item-inicio')).split('item-ranura').slice(1, 4);
        const ultima = ranuras[2] ?? '';
        return /tono-tenue.*tam-punto/.test(ultima) ? (/title="([^"]*)"/.exec(ultima)?.[1] ?? 'sin ayuda') : '';
    };
    const pagina = (aqui, locales, otras) => {
        modelo.hilos = locales;
        const b = new P.BarraHilos();
        b.estado = { get: () => undefined, update: async () => {} };
        b.aqui = aqui; b.mostrado = 'Faro'; b.otras = otras;
        return b.html();
    };
    // la del laptop: Bitácora y Aspas viven aquí; Cartero es una ventana que mira al servidor
    const enLaptop = pagina('laptop', [
        hilo('Faro', { mundo: 'trabajo', maquina: 'laptop' }),
        hilo('Bitácora', { mundo: 'trabajo', maquina: 'laptop' }),
        hilo('Aspas', { mundo: 'trabajo', maquina: 'laptop', padre: 'Cartero' }),
        hilo('Cartero', { mundo: 'trabajo', maquina: 'servidor', remoto: 'servidor' })],
    [{ nombre: 'servidor', en_linea: true, edad: 0, hilos: [{ nombre: 'Cartero', vivo: true, mundo: 'trabajo' }] }]);
    assert.equal(lugar(enLaptop, 'data-hilo="Bitácora"'), '', 'en el laptop, Bitácora vive aquí: sin punto');
    assert.equal(lugar(enLaptop, 'data-hilo="Aspas"'), '', 'Aspas, tampoco');
    assert.equal(lugar(enLaptop, 'data-hilo="Cartero"'), 'vive en servidor', 'la ventana que mira al servidor: con su punto, y dice cuál');
    // la del servidor: Cartero vive aquí; Bitácora y Aspas, en el laptop (de su foto)
    const enServidor = pagina('servidor', [hilo('Cartero', { mundo: 'trabajo', maquina: 'servidor' })],
        [{ nombre: 'laptop', en_linea: true, edad: 0, hilos: [
            { nombre: 'Faro', vivo: true, mundo: 'trabajo' }, { nombre: 'Bitácora', vivo: true, mundo: 'trabajo' },
            { nombre: 'Aspas', vivo: true, mundo: 'trabajo', padre: 'Cartero' }] }]);
    assert.equal(lugar(enServidor, 'data-hilo="Cartero"'), '', 'en el servidor, Cartero vive aquí: sin punto');
    assert.equal(lugar(enServidor, 'data-id="laptop|Bitácora"'), 'vive en laptop', 'Bitácora vive en el laptop: con su punto, y dice cuál');
    assert.equal(lugar(enServidor, 'data-id="laptop|Aspas"'), 'vive en laptop', 'Aspas, igual');
    modelo.hilos = hilos;
}

// ── 5. un solo buscador, el de HILOS: filtra los vivos y los archivados ──
// Escribir abre ARCHIVO con solo los archivados que calzan (y su número), sin tocar lo que la persona dejó recordado;
// plegarlo mientras se busca dura lo que dura lo escrito; al borrar, vuelve a como estaba. ARCHIVO ya no tiene buscador
// ni orden propios
{
    modelo.secciones = [{ clave: 'agente:secretaria', nombre: 'Secretaría', hilos: ['Secretaría'], grupo: 'agentes' }];
    modelo.hilos = [
        hilo('Faro', { mundo: 'trabajo' }),
        hilo('Faroles', { mundo: 'trabajo' }),
        hilo('Molino', { mundo: 'trabajo' }),
        hilo('Farola vieja', { mundo: 'trabajo', vivo: false, archivado: true }),
        hilo('Puente', { mundo: 'trabajo', vivo: false, archivado: true }),
        hilo('Huerto', { mundo: 'trabajo', vivo: false, archivado: true }),
    ];
    almacen.set('telar.barra.buscado', JSON.stringify({ archivo: 'puente' }));
    const recordado = {};
    const b = new P.BarraHilos();
    b.estado = { get: k => recordado[k], update: async (k, v) => { recordado[k] = v; } };
    b.mostrado = 'Faro'; b.otras = [];
    // las filas como en `barra`, y cada una con su grupo (el buscador que la filtra)
    const ver = () => {
        const html = b.html(), filas = [];
        for (const [, , attrs] of html.matchAll(/<div class="item([^"]*)"([^>]*)>/g)) {
            const a = Object.fromEntries([...attrs.matchAll(/data-([a-z]+)="([^"]*)"/g)].map(x => [x[1], x[2]]));
            if (a.hilo) filas.push(`${a.hilo}${a.grupo ? `/${a.grupo}` : ''}`);
            else if (a.accion === 'seccion') filas.push(`[${a.id}]`);
        }
        const cuenta = /data-id="__archivo".*?<\/div>/s.exec(html)?.[0].match(/>(\d+)</)?.[1];
        return { filas: desde(filas, '[__hilos]'), buscadores: [...html.matchAll(/<input class="buscar"[^>]*data-grupo="([^"]*)"/g)].map(x => x[1]),
            ordenes: [...html.matchAll(/data-accion="orden-grupo" data-id="([^:"]*):/g)].map(x => x[1]), cuenta };
    };
    let v = ver();
    assert.deepEqual(v.filas, ['[__hilos]', 'Faro/hilos', 'Faroles/hilos', 'Molino/hilos', '[__archivo]'], 'sin buscar: el archivo plegado, como empieza');
    assert.equal(v.cuenta, '3', 'con todos los archivados contados');
    assert.deepEqual(v.buscadores, ['hilos'], 'un solo buscador');
    assert.ok(v.ordenes.every(g => g === 'hilos'), 'y un solo orden');

    b.buscar('hilos', 'FARO');
    v = ver();
    assert.deepEqual(v.filas, ['[__hilos]', 'Faro/hilos', 'Faroles/hilos', 'Molino/hilos', '[__archivo]', 'Farola vieja/hilos'],
        'buscando: el archivo abierto con solo el que calza, y lo filtra el mismo buscador (los vivos los esconde la vista, sin redibujar)');
    assert.equal(v.cuenta, '1', 'su número es el de los que calzan');
    assert.deepEqual(v.buscadores, ['hilos'], 'abierto, tampoco trae buscador propio');
    assert.equal(recordado['telar.cabeceras'], undefined, 'abrirlo así no se recuerda');

    b.buscar('hilos', 'molino');
    assert.ok(!ver().filas.includes('[__archivo]'), 'si no calza ningún archivado, el archivo no sale');

    // plegarlo mientras se busca: solo mientras dure lo escrito
    // (en la página, escribir redibuja la lista; aquí, sin DOM, la dibuja `ver`: lo que el pliegue mira es lo dibujado)
    b.buscar('hilos', 'faro'); ver();
    b.alternarArchivo();
    assert.deepEqual(ver().filas.slice(-1), ['[__archivo]'], 'plegado a mano mientras se busca');
    assert.equal(recordado['telar.cabeceras'], undefined, 'tampoco se recuerda');
    b.buscar('hilos', 'farol');
    assert.deepEqual(ver().filas.slice(-1), ['[__archivo]'], 'sigue plegado mientras se escribe');

    b.buscar('hilos', '');
    v = ver();
    assert.deepEqual(v.filas.slice(-1), ['[__archivo]'], 'al borrar: plegado, como lo dejó la persona');
    assert.equal(v.cuenta, '3');

    // si la persona lo dejó abierto, al borrar vuelve abierto con todos; buscando, igual solo los que calzan
    b.alternarArchivo();
    assert.deepEqual(recordado['telar.cabeceras'], { __archivo: true }, 'abierto a mano sin buscar: se recuerda');
    assert.deepEqual(ver().filas.slice(4), ['[__archivo]', 'Farola vieja/hilos', 'Puente/hilos', 'Huerto/hilos']);
    b.buscar('hilos', 'puen');
    assert.deepEqual(ver().filas.slice(4), ['[__archivo]', 'Puente/hilos'], 'buscando, solo el que calza');
    b.alternarArchivo(); b.buscar('hilos', '');
    assert.deepEqual(ver().filas.slice(4), ['[__archivo]', 'Farola vieja/hilos', 'Puente/hilos', 'Huerto/hilos'],
        'plegarlo buscando no toca lo recordado: al borrar, abierto otra vez');
    assert.deepEqual(recordado['telar.cabeceras'], { __archivo: true });
    assert.ok(!JSON.parse(almacen.get('telar.barra.buscado')).archivo, 'lo que quedó escrito en el buscador viejo del archivo, se olvida');
}

// ── 6. los dormidos (telar.dormir): su aro tenue en la ranura de la atención, en HILOS, en AGENTES y los de otra máquina;
// si terminó y no lo has visto, su diana, tenue; y la ayuda dice desde cuándo duerme y qué lo despierta ──
{
    modelo.secciones = [{ clave: 'agente:secretaria', nombre: 'Secretaría', hilos: ['Secretaría'], grupo: 'agentes' }];
    const dormido = { desde: '2026-11-19T14:32:00', conversacion: 'abc12345' };
    modelo.hilos = [
        hilo('Faro', { mundo: 'trabajo', dormido }),
        hilo('Puente', { mundo: 'trabajo', dormido, atencion: 'termino', sin_ver: true }),
        hilo('Molino', { mundo: 'trabajo', atencion: 'termino', sin_ver: true }),
        hilo('Secretaría', { mundo: 'trabajo', agente: 'secretaria', dormido }),
    ];
    const b = new P.BarraHilos();
    b.estado = { get: () => undefined, update: async () => {} };
    b.mostrado = 'Molino';
    b.otras = [{ nombre: 'servidor', en_linea: true, edad: 0, hilos: [{ nombre: 'Lejano', vivo: true, dormido: true, mundo: 'trabajo' }] }];
    const html = b.html();
    // la ranura de la atención de cada fila: el segundo círculo del inicio (el primero es la prioridad)
    const fila = id => {
        const i = html.indexOf(id);
        assert.ok(i >= 0, `está ${id}`);
        const desde = html.lastIndexOf('<div class="item', i);
        return html.slice(desde, html.indexOf('<div class="item', i));
    };
    const aro = /tono-tenue[^"]*"[^>]*><span class="circulo tam-grande" style="--lleno: 0%"/;
    const diana = /tono-tenue[^"]*"[^>]*><span class="circulo tam-grande fig-diana"/;
    assert.match(fila('data-hilo="Faro"'), aro, 'dormido: un aro tenue');
    assert.match(fila('data-hilo="Faro"'), /duerme desde las 14:32: su agente se cerró por estar quieto; lo despierta el ⏎ de su modal o un mensaje/);
    assert.match(fila('data-hilo="Puente"'), diana, 'dormido y sin ver: su diana, tenue');
    assert.match(fila('data-hilo="Puente"'), /terminó y no lo has visto · duerme/);
    assert.doesNotMatch(fila('data-hilo="Molino"'), /tono-tenue[^"]*"[^>]*><span class="circulo tam-grande/, 'despierto, como siempre');
    assert.match(fila('data-hilo="Secretaría"'), aro, 'en AGENTES, igual');
    assert.match(fila('data-id="servidor|Lejano"'), aro, 'el de otra máquina, por su foto');
    assert.match(fila('data-id="servidor|Lejano"'), /duerme en servidor/);
}

// una máquina fuera de línea (telar.alcance): sus hilos, inalcanzables. Ni el aro de dormido ni la atención de antes: el
// aro chico de «sin noticias», y en la ayuda desde cuándo y lo que hacía cuando se fue. Lo mismo la ventana de aquí de
// uno suyo (la lista dice `alcanzable: false`). Con el reloj fijo (Date.now, que es lo que la barra lee): se fue hace dos
// horas; a las 15:00 eso es «desde 13:00», y a la 1:01 de la madrugada, del día anterior: «desde ayer 23:01»
const conReloj = (ahora, f) => {
    const real = Date.now;
    Date.now = () => ahora;
    try { return f(); } finally { Date.now = real; }
};
for (const [ahora, esperado] of [[new Date(2026, 10, 24, 15, 0).getTime(), '13:00'], [new Date(2026, 10, 24, 1, 1).getTime(), 'ayer 23:01']]) conReloj(ahora, () => {
    modelo.hilos = [hilo('Molino', { mundo: 'trabajo' }),
        hilo('Vista', { mundo: 'trabajo', remoto: 'laptop', alcanzable: false, atencion: 'trabajando', fuera_de_linea_desde: new Date(ahora - 7200e3).toISOString() })];
    const b = new P.BarraHilos();
    b.estado = { get: () => undefined, update: async () => {} };
    b.mostrado = 'Molino';
    b.otras = [{ nombre: 'laptop', en_linea: false, fuera: true, edad: 7200, cola: [], hechos: [], hilos: [
        { nombre: 'Catedral', vivo: true, dormido: true, mundo: 'trabajo' },
        { nombre: 'Nave', vivo: true, atencion: 'trabajando', mundo: 'trabajo' }] }];
    const html = b.html();
    const fila = id => {
        const i = html.indexOf(id);
        assert.ok(i >= 0, `está ${id}`);
        return html.slice(html.lastIndexOf('<div class="item', i), html.indexOf('<div class="item', i));
    };
    const chico = /tono-tenue[^"]*"[^>]*><span class="circulo tam-chico" style="--lleno: 0%"/;
    for (const id of ['data-id="laptop|Catedral"', 'data-id="laptop|Nave"', 'data-hilo="Vista"']) {
        assert.match(fila(id), chico, `${id}: inalcanzable`);
        assert.ok(fila(id).includes(`laptop fuera de línea desde ${esperado}: inalcanzable`), `${id}: desde cuándo (${esperado})`);
        assert.doesNotMatch(fila(id), /circulo tam-grande[^"]*" style="--lleno: 0%"|trabajando/, `${id}: ni dormido ni trabajando`);
    }
    assert.match(fila('data-id="laptop|Catedral"'), /cuando se fue, dormía/);
    assert.match(fila('data-id="laptop|Nave"'), /cuando se fue, trabajaba/);
    assert.match(fila('data-id="laptop|Nave"'), /class="item[^"]*apagada/, 'apagada, como antes');
});

// las notas del hilo (web/notas-hilo.ts): al final de su fila, el ícono y cuántas, tenues; en violeta si un hilo o un agente
// dejó alguna sin ver. También el de otra máquina, de su foto (un telar de antes dice solo `borradores`)
{
    const antes = modelo.hilos;
    modelo.hilos = antes.map(h => h.nombre === 'Molino' ? { ...h, notas: 2, notas_nuevas: 0 } : h.nombre === 'Vista' ? { ...h, notas: 3, notas_nuevas: 1 } : h);
    const b = new P.BarraHilos();
    b.estado = { get: () => undefined, update: async () => {} }; b.mostrado = 'Vista';
    b.otras = [{ nombre: 'servidor', en_linea: true, fuera: false, edad: 0, hilos: [{ nombre: 'Nave', atencion: 'termino', vivo: true, borradores: 1 },
        { nombre: 'Barco', atencion: 'termino', vivo: true }] }];
    const html = b.html();
    const filaDe = re => html.split('<div class="item').find(f => re.test(f)) ?? '';
    assert.match(filaDe(/data-hilo="Molino"/), /<span class="item-aviso tono-tenue" title="2 notas \(⌥B[^"]*"><span class="i">\u{eb26}<\/span>2<\/span>/u);
    assert.match(filaDe(/data-hilo="Vista"/), /<span class="item-aviso tono-agente" title="3 notas, 1 nueva de un hilo o un agente[^"]*"><span class="i">\u{eb26}<\/span>3<\/span>/u,
        'con una nueva de un agente, en violeta');
    assert.match(filaDe(/data-id="servidor\|Nave"/), /title="1 nota \(⌥B[^"]*"><span class="i">\u{eb26}<\/span>1</u, 'un telar de antes: sus borradores');
    assert.doesNotMatch(filaDe(/data-id="servidor\|Barco"/), /\u{eb26}/u, 'sin notas, nada');
    modelo.hilos = antes;
}

// ── DASHBOARD sin letras: sus filas no llevan la tecla de la pestaña a la derecha (n, t, v…), ni la nombran al pasar el
//    mouse. El 1-dic se quitaron: nadie las usaba, y una tecla suelta en el dashboard saltaba de pantalla sin querer ──
{
    const b = new P.BarraHilos();
    b.estado = { get: () => undefined, update: async () => {} };
    b.dashboardActivo = true;
    b.pestanasDashboard = () => [{ clave: 'calendario', accion: 'calendario', valor: '', nombre: 'calendario', tecla: 'n' },
        { clave: 'tactica', accion: 'tactica', valor: '', nombre: 'táctica' }];
    const html = b.html();
    const dash = html.slice(html.indexOf('data-id="__dashboard"'), html.indexOf('data-id="__', html.indexOf('data-id="__dashboard"') + 1));
    assert.ok(dash.includes('calendario') && dash.includes('táctica'), 'las filas del dashboard, con su nombre');
    assert.ok(!dash.includes('item-meta'), 'sin la letra a la derecha');
    assert.ok(!/la tecla/.test(dash), 'ni en el globo');
    // sin número: el de «te esperan» se fue con ella (3-dic); lo que espera lo cuenta la barra de Táctica
    assert.ok(!/item-sufijo/.test(dash), 'sin cuenta');
}

// ── el alto de las cabeceras (DASHBOARD, AGENTES, HILOS…): el estándar de las filas con línea (--pantalla-barra-alto, el
//    de la franja y el pulso de arriba y la barra de la pantalla de al lado), con un cuarto de línea arriba y abajo y su
//    línea abajo; la que lleva también la de arriba (tras el aire de un grupo), un píxel más. Y un ícono no alarga ninguna
//    fila: su letra va con su propio interlineado. Medido en la página (16,9 las filas, 26,3 y 27,3 las cabeceras):
//    scripts/medir.py dashboard --todos -s '#barra .item.cabecera' -s '#barra .item:not(.cabecera)' ──
{
    const css = n => readFileSync(path.join(aqui, '..', 'media', 'css', n), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const tokens = css('tokens.css'), seccion = css('seccion.css'), item = css('item.css');
    assert.match(tokens, /--pantalla-barra-alto: calc\(1lh \+ 2 \* var\(--e-1\) \+ 1px\);/, 'el token: una línea, un cuarto arriba y abajo, y su línea');
    const regla = sel => {
        const m = seccion.match(new RegExp(`^\\s*${sel.replace(/[.+]/g, c => `\\${c}`)} \\{([^}]*)\\}`, 'm'));
        assert.ok(m, `seccion.css: ${sel}`);
        return m[1];
    };
    const cab = regla('.item.cabecera');
    assert.match(cab, /box-sizing: border-box;/, 'la cabecera: el alto incluye el relleno y la línea');
    assert.match(cab, /height: var\(--pantalla-barra-alto\);/, 'la cabecera: del alto del token');
    assert.match(cab, /padding-block: var\(--barra-pad-y\);/, 'la cabecera: el aire de una barra arriba y abajo (un cuarto de línea; en el teléfono, lo que la centra), el texto al medio');
    assert.match(cab, /border-bottom: var\(--borde\);/, 'la cabecera: con su línea abajo');
    assert.match(regla('.sep + .item.cabecera'), /height: calc\(var\(--pantalla-barra-alto\) \+ 1px\);/, 'con la línea de arriba, un píxel más');
    const sinArriba = regla('.item.cabecera + .sep + .item.cabecera');
    assert.match(sinArriba, /border-top: 0;/);
    assert.match(sinArriba, /height: var\(--pantalla-barra-alto\);/, 'tras una plegada, sin la de arriba: el token');
    assert.match(item, /^\.item \.i \{ line-height: 1; \}/m, 'un ícono no alarga la fila');
}

// ── el globo de un hilo, corto: un pendiente de 3000 caracteres no tapa la pantalla ──
// El 2-dic, el globo de un hilo con pendientes de miles de caracteres ocupaba la pantalla entera, y mostraba también los
// hechos. Ahora: cada cosa de su ficha, en una línea del globo; solo los abiertos (los en curso primero), hasta 5, y «+N»
{
    const largo = 'una frase de prueba que se repite '.repeat(90).slice(0, 3000);
    const p = (texto, o = {}) => ({ texto, hecho: false, en_curso: false, id: '', origen: '', ...o });
    const ficha = { estado: `el estado ${'muy '.repeat(80)}largo`, pendientes: [
        p('hecho uno', { hecho: true }), p('hecho dos', { hecho: true }), p(largo), p('abierto corto'),
        p('en curso', { en_curso: true }), p('tres'), p('cuatro'), p('cinco'), p('seis')] };
    const b = new P.BarraHilos();
    const g = b.tooltip(hilo('Juguete', { ficha }));
    const lineas = g.split('\n');
    assert.ok(g.length < 700, `el globo queda corto (${g.length})`);
    assert.ok(lineas.slice(3).every(l => Array.from(l).length <= P.globo.LINEA), 'cada línea de su ficha, a lo más una del globo');
    assert.ok(!g.includes('hecho uno') && !g.includes('✓'), 'sin los hechos');
    const pend = lineas.filter(l => /^[▣☐]/.test(l));
    assert.equal(pend.length, 5, 'hasta 5 pendientes');
    assert.match(pend[0], /^▣ en curso$/, 'el en curso primero');
    assert.match(pend[1], /^☐ una frase de prueba .*\S…$/, 'el largo, cortado con «…» en un borde de palabra');
    assert.ok(!/ …$/.test(pend[1]));
    assert.equal(lineas.at(-1), '+2 pendientes', 'los que sobran, contados');
    assert.match(lineas.find(l => l.startsWith('›')), /^› el estado (muy )+\S*…$/, 'el estado, en una línea');
    assert.equal(P.globo.unaLinea('corto\n  y  junto'), 'corto y junto', 'lo corto, entero y en una línea');
    // el tope general del globo: corta lo que no cabe, con «…», en un borde de palabra si lo hay
    const cabe = t => t.length <= 50;
    const c = P.globo.cortarHasta(largo, cabe);
    assert.ok(cabe(c) && c.endsWith('…') && c.length > 30, `cortado: ${c}`);
    assert.equal(P.globo.cortarHasta('cabe entero', cabe), 'cabe entero');
}

// ── los atajos de las pestañas (web/atajos-pestanas.ts): `atajo = "⌥W"` en la configuración abre su pestaña desde
//    cualquier lugar, con el foco en un campo también, y se come la tecla (en macOS ⌥W escribe «∑»). Se dice en el globo
//    de su fila y en ⌘K, no a la derecha. Eventos sintéticos: en el dashboard nunca se teclea de verdad ──
{
    const { Window } = await import('happy-dom');
    const A = await armar('atajos', `export * from './src/web/atajos-pestanas';`);
    const cfg = { bloques: [{ clave: 'whatsapp', nombre: 'whatsapp', color: 'verde', atajo: '⌥W' },
        { clave: 'gantt', nombre: 'gantt', color: 'cian', atajo: '⌥G', dentro: 'proyectos' }, { clave: 'correo', nombre: 'correo', color: 'rojo' }],
        pestanas: [{ nombre: 'leer', tecla: '', atajo: '⌥⇧R' }] };
    assert.deepEqual([...A.atajosDe(cfg)], [['bloque:whatsapp', '⌥W'], ['pestana:leer', '⌥⇧R']], 'una subpestaña (dentro) no tiene atajo propio');
    const tecla = o => ({ code: 'KeyW', altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, ...o });
    assert.ok(A.coincide('⌥W', tecla({ altKey: true })));
    assert.ok(!A.coincide('⌥W', tecla({ altKey: true, shiftKey: true })), 'un modificador de más: no');
    assert.ok(!A.coincide('⌥W', tecla({ altKey: true, metaKey: true })), '⌘⌥W no es ⌥W');
    assert.ok(!A.coincide('⌥W', tecla({})), 'la w sola: no');
    assert.ok(A.coincide('⌥⇧R', tecla({ code: 'KeyR', altKey: true, shiftKey: true })));
    assert.ok(A.coincide('⌃3', tecla({ code: 'Digit3', ctrlKey: true })));

    const w = new Window({ url: 'http://localhost/' });
    const doc = w.document;
    doc.body.innerHTML = '<input id="campo"><textarea class="xterm-helper-textarea"></textarea>';
    const abiertas = [];
    A.montar(p => abiertas.push(p), w);
    A.poner(cfg);
    const recibio = [];
    for (const el of doc.querySelectorAll('input, textarea')) el.addEventListener('keydown', e => recibio.push(`${el.tagName}:${e.key}`));
    const altW = el => { const e = new w.KeyboardEvent('keydown', { key: '∑', code: 'KeyW', altKey: true, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e; };
    const campo = doc.getElementById('campo');
    campo.focus();
    const e = altW(campo);
    assert.deepEqual(abiertas, ['bloque:whatsapp'], '⌥W con el foco en un campo abre whatsapp');
    assert.ok(e.defaultPrevented, 'y se come la tecla: el campo no escribe «∑»');
    assert.deepEqual(recibio, [], 'ni el campo ni la terminal reciben el ⌥W');
    assert.equal(campo.value, '');
    altW(doc.querySelector('textarea'));
    altW(doc.body);
    assert.deepEqual(abiertas, ['bloque:whatsapp', 'bloque:whatsapp', 'bloque:whatsapp'], 'desde la terminal y desde nada, igual');
    // lo demás pasa: la w sola, ⌥B (las notas), ⌥W con ⇧
    campo.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'w', code: 'KeyW', bubbles: true, cancelable: true }));
    campo.dispatchEvent(new w.KeyboardEvent('keydown', { key: '∫', code: 'KeyB', altKey: true, bubbles: true, cancelable: true }));
    campo.dispatchEvent(new w.KeyboardEvent('keydown', { key: '„', code: 'KeyW', altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    assert.equal(abiertas.length, 3);
    assert.deepEqual(recibio, ['INPUT:w', 'INPUT:∫', 'INPUT:„'], 'las otras teclas llegan al campo');
    // sin whatsapp en esta configuración: ⌥W no hace nada, ni se come la tecla
    A.poner({ bloques: [{ clave: 'correo', nombre: 'correo', color: 'rojo' }] });
    assert.ok(!altW(campo).defaultPrevented);
    assert.equal(abiertas.length, 3, 'sin la pestaña, nada');
    await w.happyDOM.close();

    // y la pestaña de un módulo sabe que la abrió su atajo (vistas/dashboard/pagina.ts): la que se pinta después, en
    // `window.lienzo.atajo`; la ya pintada, con el foco en su iframe y el mensaje que su lienzo vuelve el evento `lienzo-atajo`
    {
        const { Paginas } = await armar('paginas', `export { Paginas } from './src/vistas/dashboard/pagina';`);
        const v = new Window({ url: 'http://localhost/' });
        const antes = [globalThis.document, globalThis.getComputedStyle];
        globalThis.document = v.document;
        globalThis.getComputedStyle = e => v.getComputedStyle(e);
        const pag = new Paginas();
        pag.lienzos.set('/x/whatsapp.html', '<p>chats</p>');
        const l = { archivo: '/x/whatsapp.html', alto: 'lleno' };
        const srcdoc = html => new v.DOMParser().parseFromString(html, 'text/html').querySelector('iframe').getAttribute('srcdoc');
        assert.match(srcdoc(pag.lienzo(l, 'bloque:whatsapp')), /var p=\{\};/, 'sin el atajo, nada en sus params');
        assert.match(srcdoc(pag.lienzo(l, 'bloque:whatsapp')), /window\.lienzo\.atajo=!!p\.atajo;/);
        pag.esperarAtajo('bloque:whatsapp');
        assert.match(srcdoc(pag.lienzo(l, 'bloque:gantt')), /var p=\{\};/, 'el de otra pestaña no lo recibe');
        assert.match(srcdoc(pag.lienzo(l, 'bloque:whatsapp')), /var p=\{"atajo":"1"\};/, 'la que se pinta después lo recibe');
        assert.match(srcdoc(pag.lienzo(l, 'bloque:whatsapp')), /var p=\{\};/, 'una vez');
        v.document.body.innerHTML = '<iframe class="lienzo" data-origen="bloque:whatsapp"></iframe><iframe class="lienzo" data-origen="bloque:gantt"></iframe>';
        const [wa, gantt] = v.document.querySelectorAll('iframe');
        const llegan = [];
        for (const f of [wa, gantt]) Object.defineProperty(f, 'contentWindow', { value: { postMessage: (d, o) => llegan.push([f.dataset.origen, d, o]) } });
        pag.darAtajo('bloque:whatsapp', v.document);
        assert.deepEqual(llegan, [['bloque:whatsapp', { lienzo: 'atajo' }, '*']], 'solo a su lienzo');
        assert.equal(v.document.activeElement, wa, 'y su iframe toma el foco: si no, el lienzo no puede dárselo a un campo');
        const panel = readFileSync(path.join(aqui, '..', 'src', 'vistas', 'dashboard', 'panel.ts'), 'utf8');
        const i = panel.indexOf('esperarAtajo('), j = panel.indexOf('await this.irAPestana(p.accion', i), k = panel.indexOf('darAtajo(', j);
        assert.ok(i > 0 && j > i && k > j, 'el panel: esperarAtajo antes de mostrarla, darAtajo ya a la vista');
        assert.match(readFileSync(path.join(aqui, '..', 'src', 'navegador', 'app.ts'), 'utf8'),
            /atajosPestanas\.montar\(pestana => \{[^}]*irAPestanaNombrada\(pestana, true, '', true, true\)/, 'el atajo lo dice');
        [globalThis.document, globalThis.getComputedStyle] = antes;
        await v.happyDOM.close();
    }

    // el globo de su fila lo dice; a la derecha, nada
    const b = new P.BarraHilos();
    b.estado = { get: () => undefined, update: async () => {} };
    b.pestanasDashboard = () => [{ clave: 'bloque:whatsapp', accion: 'bloque', valor: 'whatsapp', nombre: 'whatsapp', atajo: '⌥W' },
        { clave: 'calendario', accion: 'calendario', valor: '', nombre: 'calendario' }];
    const html = b.html();
    const dash = html.slice(html.indexOf('data-id="__dashboard"'), html.indexOf('data-id="__', html.indexOf('data-id="__dashboard"') + 1));
    assert.match(dash, /title="whatsapp · ⌥W"/u, 'el globo de la fila dice su atajo');
    assert.ok(!dash.includes('item-meta'), 'sin letra a la derecha');
    assert.match(dash, /title="calendario"/u, 'la que no tiene, solo su nombre');
}

// ── el que sigue (src/vistas/hilos-vecino.ts): al descartar el hilo que se mira, la página pasa al de abajo en la barra, o al
//    de arriba si era el último; sin otro, al dashboard. Su fila puede haber salido ya: cuenta su lugar en la foto de antes ──
{
    const V = await armar('vecino', `export * from './src/vistas/hilos-vecino';`);
    const f = (clave, usable = true) => ({ clave, hilo: clave.replace(/^rem:[^:]*:/, ''), usable });
    const filas = [f('Faro'), f('Telar'), f('Links'), f('Viejo', false), f('rem:servidor:Rama')];
    assert.equal(V.vecinoDe('Telar', filas), 'Links', 'el de abajo');
    assert.equal(V.vecinoDe('rem:servidor:Rama', filas), 'Links', 'el último: el de arriba, sin el archivado');
    assert.equal(V.vecinoDe('Links', filas), 'rem:servidor:Rama', 'salta lo que no se abre (archivado, saliendo, apagado)');
    assert.equal(V.vecinoDe('rem:servidor:Telar', filas), 'Links', 'mirado allá: la fila de aquí que lo representa');
    assert.equal(V.vecinoDe('Faro', [f('Faro'), f('Viejo', false)]), undefined, 'sin otro: nadie (el dashboard)');
    assert.equal(V.vecinoDe('Otro', filas), undefined, 'uno que no está ni estuvo');
    assert.equal(V.vecinoDe('', filas), undefined);
    const sin = filas.filter(x => x.clave !== 'Telar');
    assert.equal(V.vecinoDe('Telar', sin, filas), 'Links', 'ya salió de la lista: su lugar en la foto de antes');
    assert.equal(V.vecinoDe('Telar', sin.filter(x => x.clave !== 'Links'), filas), 'rem:servidor:Rama', 'y el que seguía, si también se fue, el que viene');
    assert.equal(V.vecinoDe('Telar', [f('Faro'), f('Telar', false), f('Links')]), 'Links', 'saliendo, su fila sigue (apagada): se salta a sí mismo');

    // la barra de verdad: sus filas, en su orden, y la foto de antes cuando el que se mira ya no está
    const { Window } = await import('happy-dom');
    const w = new Window({ url: 'http://localhost/' });
    for (const k of ['window', 'document', 'HTMLElement', 'Node']) globalThis[k] = k === 'window' ? w : w[k];
    const b = new P.BarraHilos();
    b.estado = { get: () => undefined, update: async () => {} };
    b.otras = [];
    const lista = w.document.createElement('div');
    b.lista = lista;
    const antes = modelo.hilos;
    modelo.hilos = [hilo('Faro', { mundo: 'trabajo' }), hilo('Telar', { mundo: 'trabajo' }), hilo('Links', { mundo: 'trabajo', padre: 'Telar' }),
        hilo('Contestadas', { mundo: 'trabajo', padre: 'Telar' }), hilo('Nieto', { mundo: 'trabajo', padre: 'Links' }), hilo('Molino', { mundo: 'trabajo' })];
    const todos = modelo.hilos;
    b.mostrado = 'Links';
    b.pintarLista(b.html());
    const claves = V.filasDe(lista).map(x => x.clave);
    assert.ok(claves.indexOf('Telar') < claves.indexOf('Links') && claves.indexOf('Links') < claves.indexOf('Nieto'), `en su orden: ${claves}`);
    assert.equal(b.vecino(), 'Nieto', 'el que sigue a Links es su hijo, debajo');
    // se descartó: la lista ya no lo trae, y la barra se repinta antes de preguntar
    modelo.hilos = todos.filter(x => x.nombre !== 'Links' && x.nombre !== 'Nieto');
    b.pintarLista(b.html());
    assert.ok(!V.filasDe(lista).some(x => x.hilo === 'Links'), 'ya no está');
    assert.equal(b.vecino('Links'), 'Contestadas', 'el que venía después y sigue (Nieto se fue con él)');
    // sin otro en la lista: nadie, y la página vuelve al dashboard
    modelo.hilos = [hilo('Solo', { mundo: 'trabajo' })];
    b.mostrado = 'Solo';
    b.pintarLista(b.html());
    assert.equal(b.vecino(), undefined);
    modelo.hilos = antes;

    // descartar el que se mira (src/web/ordenes.ts, `sacar`): al que sigue; también si se lo miraba en otra máquina («rem:…»:
    // antes se comparaba con el nombre a secas y la página se quedaba en su terminal muerta, «no se pudo abrir»)
    assert.equal(V.trasSacar('Faro', 'cerrar', 'Faro', 'Faro', 'Molino'), 'Molino', 'descartado: el que sigue');
    assert.equal(V.trasSacar('Faro', 'cerrar', 'rem:servidor:Faro', 'rem:servidor:Faro', 'Molino'), 'Molino', 'mirado allá: igual');
    assert.equal(V.trasSacar('Faro', 'olvidar', 'Faro', 'Faro', undefined), 'dashboard', 'sin otro: el dashboard');
    assert.equal(V.trasSacar('Faro', 'archivar', 'rem:servidor:Faro', 'rem:servidor:Faro', 'Molino'), 'Faro', 'archivado: su conversación');
    assert.equal(V.trasSacar('Faro', 'cerrar', 'Molino', 'Molino', 'Telar'), undefined, 'se miraba otro: nada cambia');
    assert.equal(V.trasSacar('Faro', 'cerrar', 'Faro', 'Telar', 'Molino'), undefined, 'se fue a otra parte mientras: se queda ahí');
    assert.equal(V.trasSacar('Faro', 'cerrar', '', 'dashboard', 'Molino'), undefined, 'desde el dashboard: se queda');

    // las órdenes de la salida del modal (web/terminal-falla.ts): `telar.vecino` y `telar.salir`, con una casa de mentira
    {
        const O = await armar('ordenes', `export { crearOrdenes } from './src/web/ordenes';`);
        const hecho = [];
        const casa = { hoy: {}, barra: { mostrado: 'rem:servidor:Faro', vecino: q => (q.endsWith('Faro') ? 'Molino' : undefined) },
            mostrar: q => { hecho.push(`mostrar ${q}`); casa.barra.mostrado = q; }, soltar: q => hecho.push(`soltar ${q}`), releerOtras: async () => {} };
        const ordenes = O.crearOrdenes(casa);
        assert.equal(ordenes['telar.vecino']('rem:servidor:Faro'), 'Molino');
        ordenes['telar.salir']('rem:servidor:Faro');
        assert.deepEqual(hecho, ['mostrar Molino', 'soltar rem:servidor:Faro'], 'al que sigue, y su terminal se cierra');
        hecho.length = 0;
        casa.barra.mostrado = 'Solo';
        ordenes['telar.salir']('Solo');
        assert.deepEqual(hecho, ['mostrar dashboard', 'soltar Solo'], 'sin otro: el dashboard');
    }
}

// ── 7z. ARCHIVO solo en todos: en la bandeja no sale, salvo buscando (el buscador busca también en los archivados) ──
{
    modelo.secciones = [];
    modelo.hilos = [hilo('Faro', { mundo: 'trabajo' }), hilo('Puente', { mundo: 'trabajo', vivo: false, archivado: true })];
    almacen.set('telar.barra.buscado', JSON.stringify({}));
    const barra = () => { const b = new P.BarraHilos(); b.estado = { get: () => undefined, update: async () => {} }; b.mostrado = 'Faro'; b.otras = []; return b; };
    assert.match(barra().html(), /data-id="__archivo"/, 'en todos, ARCHIVO');
    lista_('bandeja');
    assert.doesNotMatch(barra().html(), /data-id="__archivo"/, 'en la bandeja, sin ARCHIVO');
    const b = barra(); b.buscar('hilos', 'puente');
    assert.match(b.html(), /data-id="__archivo"[^]*data-hilo="Puente"/, 'buscando en la bandeja, el archivado sí sale');
    b.buscar('hilos', '');
    lista_('todos');
}

// ── 8. la bandeja: a la vista lo que espera y lo que trabaja, y los quietos tras su contador ──

{
    const B = await armar('bandeja', `export * from './src/vistas/hilos-bandeja';`);
    // dónde va cada uno: lo que dice telar, sin la respuesta que se acaba de ver aquí
    assert.deepEqual(B.alDia({ bandeja: { estado: 'espera', por: ['respuesta'] } }, true), { estado: 'quieto', por: [] });
    assert.deepEqual(B.alDia({ bandeja: { estado: 'espera', por: ['decision', 'respuesta'] } }, true), { estado: 'espera', por: ['decision'] });
    assert.deepEqual(B.alDia({ bandeja: { estado: 'trabaja', por: [] }, atencion: 'termino' }, false), { estado: 'trabaja', por: [] }, 'manda telar');
    assert.deepEqual(['espera', 'termino', 'trabajando', 'ninguna'].map(atencion => B.alDia({ atencion }, false).estado), ['espera', 'espera', 'trabaja', 'quieto'],
        'sin el campo (un telar de antes), por su atención');
    const dos = [{ direccion: 'pregunta:a', titulo: '¿A?', sobre: 'tarea:T1', vence: '' }, { direccion: 'pregunta:b', titulo: '¿B?', sobre: '', vence: '' }];
    assert.deepEqual(B.alDia({ bandeja: { estado: 'espera', por: ['decision', 'respuesta'], decisiones: dos } }, true).decisiones, dos, 'las decisiones siguen');
    // hasta cuándo sigue a la vista uno quieto: la hora que dice telar, contra el reloj de la página
    const AHORA = Date.now(), en = min => new Date(AHORA + min * 60000).toISOString();
    assert.deepEqual(B.alDia({ bandeja: { estado: 'espera', por: ['respuesta'], hasta: en(20) } }, true), { estado: 'quieto', por: [], hasta: en(20) }, 'recién vista: lo que rige es su hora');
    assert.deepEqual([{ estado: 'quieto', por: [], hasta: en(20) }, { estado: 'quieto', por: [], hasta: en(-1) }, { estado: 'quieto', por: [] },
        { estado: 'espera', por: ['escrito'], hasta: en(20) }].map(x => B.sigueALaVista(x, AHORA)), [true, false, false, false]);
    assert.equal(B.proximoQuieto([{ hasta: en(20) }, { hasta: en(3) }, { hasta: en(-5) }, {}, null, undefined], AHORA), 3 * 60000, 'el primero que se pliega');
    assert.equal(B.proximoQuieto([{ hasta: en(-5) }, {}], AHORA), undefined);
    // qué espera, en palabras cortas, para el globo: una por cada cosa de su `por`
    assert.deepEqual(B.queEspera({ por: ['decision'], decisiones: dos }), ['¿A? (y 1 más)'], 'su título, y cuántas más');
    assert.deepEqual(B.queEspera({ por: ['decision'], decisiones: dos.slice(0, 1) }), ['¿A?']);
    assert.deepEqual(B.queEspera({ por: ['decision'] }), ['una decisión'], 'un telar de antes: sin títulos');
    assert.deepEqual(B.queEspera({ por: ['permiso'] }, { clase: 'permiso', pide: 'Bash:  npm\n run' }), ['pide permiso: Bash: npm run']);
    assert.deepEqual(B.queEspera({ por: ['permiso'] }), ['pide permiso']);
    assert.deepEqual(B.queEspera({ por: ['pregunta', 'decision', 'respuesta', 'escrito'], decisiones: dos }, null),
        ['te pregunta algo', '¿A? (y 1 más)', 'respuesta sin ver', 'algo escrito sin mandar'], 'todas, en su orden');
    assert.deepEqual(B.queEspera({ por: ['confiar'] }), ['espera que confíes en una carpeta']);
    assert.deepEqual(B.queEspera({ por: [] }), [], 'no espera: nada');

    // un grupo por proyecto
    const f = (n, o = {}) => ({ n, e: 'quieto', ...o });
    const grupos = filas => B.agrupar(filas, { nombre: x => x.n, padre: x => x.p, unidad: x => x.u ?? '', deUnidad: x => !!x.d, estado: x => x.e, abierto: x => !!x.a, reciente: x => !!x.r });
    const dice = g => `${g.cabeza.n}[${g.estado}] ${g.suyas.map(x => `${x.aLaVista ? '+' : '-'}${'·'.repeat(x.hondo)}${x.fila.n}${x.padre ? `<${x.padre.n}` : ''}`).join(' ')} ${g.plegadas}/${g.dePlegadas}`;
    assert.deepEqual(grupos([f('Pintar', { u: 'faro' }), f('Faro', { u: 'faro', d: 1 }), f('Techo', { u: 'faro', p: 'Faro', e: 'trabaja' }),
        f('Teja', { u: 'faro', p: 'Techo', e: 'espera' }), f('Molino')]).map(dice),
    ['Faro[espera] +·Techo<Faro +··Teja<Techo -·Pintar 1/quieto', 'Molino[quieto]  0/quieto'],
    'la fila es la del hilo de proyecto; el que espera, con su padre; el de la misma unidad que no cuelga, corrido y sin padre');
    assert.deepEqual(grupos([f('A', { u: 'x' }), f('B', { u: 'x', e: 'trabaja' }), f('C', { u: 'x', e: 'espera' })]).map(dice),
        ['A[espera] -·B +·C 1/trabaja'], 'sin hilo de proyecto: el primero, aunque otro espere (la fila no cambia de hilo con su estado)');
    assert.deepEqual(grupos([f('A', { u: 'x' }), f('B', { u: 'x', a: 1 })]).map(g => [dice(g), g.abierto]), [['A[quieto] +·B 0/quieto', true]], 'el que se mira no se pliega');
    const s = B.separar(grupos([f('A', { e: 'espera', s: 1 }), f('B', { e: 'trabaja' }), f('C'), f('D', { s: 1, e: 'trabaja' }), f('E', { a: 1 }), f('F', { s: 1 })]), x => !!x.s);
    assert.deepEqual(Object.entries(s).map(([k, v]) => `${k}: ${v.map(g => g.cabeza.n)}`), ['vista: A,B,D,E', 'quietos: C', 'sueltos: F'],
        'a la vista, también los que trabajan (uno sin unidad, igual), en el orden en que vienen');
    const r = B.separar(grupos([f('A', { e: 'trabaja' }), f('B', { r: 1 }), f('C'), f('D', { r: 1, s: 1 }), f('E', { u: 'x', d: 1 }), f('F', { u: 'x', r: 1 })]), x => !!x.s);
    assert.deepEqual(Object.entries(r).map(([k, v]) => `${k}: ${v.map(g => g.cabeza.n)}`), ['vista: A,B,D,E', 'quietos: C', 'sueltos: '],
        'uno con actividad hace poco, a la vista, en su lugar: también uno sin unidad, y un proyecto por uno de los suyos');
    // de esperar a trabajar, y de vuelta: el mismo índice de la vista
    const indice = e => B.separar(grupos([f('A', { e: 'trabaja' }), f('B', { e: 'espera' }), f('X', { e }), f('C'), f('D', { e: 'trabaja' })]), () => false)
        .vista.findIndex(g => g.cabeza.n === 'X');
    assert.deepEqual(['espera', 'trabaja', 'espera', 'quieto'].map(indice), [2, 2, 2, -1], 'solo sale de la vista al quedar quieto');
    // y el color, cada fila por lo suyo: tenue la que ni espera ni se mira
    assert.deepEqual([['espera', false], ['trabaja', false], ['quieto', false], ['trabaja', true]].map(x => B.esTenue(...x)), [false, true, true, false]);

    // la barra
    lista_('bandeja');
    const antes = modelo.hilos, secciones = modelo.secciones;
    mundo.poner('');
    const dep = (n, tipo = 'obra') => ({ ruta: `obras/${n.toLowerCase()}`, nombre: n, tipo, icono: 'chispa', mundo: 'trabajo' });
    const faro = dep('Faro'), espera = (...por) => ({ bandeja: { estado: 'espera', por } }), trabaja = { atencion: 'trabajando', bandeja: { estado: 'trabaja', por: [] } };
    const quieto = { bandeja: { estado: 'quieto', por: [] } }, termino = { atencion: 'termino', sin_ver: true, ...espera('respuesta') };
    const base = [hilo('Faro', { proyecto: faro, de_unidad: true, ...quieto }), hilo('Techo', { proyecto: faro, padre: 'Faro', ...quieto }),
        hilo('Teja', { proyecto: faro, padre: 'Faro', ...trabaja }), hilo('Pintar', { proyecto: faro, ...quieto }),
        hilo('Molino', { proyecto: dep('Molino'), de_unidad: true, ...trabaja }), hilo('Muelle', { proyecto: dep('Muelle'), de_unidad: true, ...quieto }),
        hilo('Suelto', { sin_proyecto: true, ...quieto }), hilo('Viejo', { archivado: true, vivo: false }), hilo('Secretaría', { agente: 'secretaria', ...quieto })];
    modelo.secciones = [{ clave: 'agente:secretaria', nombre: 'Secretaría', hilos: ['Secretaría'], grupo: 'agentes' }];
    const con = cambios => { modelo.hilos = base.map(h => ({ ...h, ...cambios[h.nombre] })); };
    const nueva = (mostrado = '', otras = []) => {
        const guardado = {}, b = new P.BarraHilos();
        b.estado = { get: k => guardado[k], update: async (k, v) => { guardado[k] = v; } };
        b.mostrado = mostrado; b.otras = otras;
        return b;
    };
    const filas = b => b.html().split('<div class="item').slice(1).map(x => {
        const a = k => new RegExp(`^[^>]*data-${k}="([^"]*)"`).exec(x)?.[1];
        const hondo = Number(/^[^">]*hondo(\d)/.exec(x)?.[1] ?? 0), n = a('hilo') ?? (a('accion') === 'ir-remoto' ? a('id').replace('|', ':') : a('accion') === 'seccion' ? `[${a('id')}]` : '');
        return { n, hondo, x, cuenta: /item-sufijo tono-tenue">(\d+)</.exec(x)?.[1] };
    }).filter(r => r.n && r.n !== '[__dashboard]');
    const ver = b => filas(b).map(r => `${'·'.repeat(r.hondo)}${r.n}${r.cuenta ? ` ${r.cuenta}` : ''}`);
    const fila = (b, n) => filas(b).find(r => r.n === n)?.x;

    const tenue = (b, n) => /^[^">]*\btenue\b/.test(fila(b, n));

    // nada pendiente: los que trabajan, a la vista y tenues, y los contadores, uno por línea; AGENTES, en la suya
    con({});
    assert.deepEqual(ver(nueva()), ['[__agentes_demas]', '[__hilos]', 'Faro', 'Molino', '[__quietos] 1', '[__sueltos] 1'],
        'un proyecto es una fila: Faro va con lo más urgente de los suyos');
    assert.ok(tenue(nueva(), 'Molino') && tenue(nueva(), 'Faro'));
    assert.match(fila(nueva(), 'Molino'), /item-ranura tono-trabajando/, 'su punto dice que corre');
    assert.ok(!tenue(nueva('Molino'), 'Molino') && /^[^">]*\bactiva\b/.test(fila(nueva('Molino'), 'Molino')), 'la que se mira, marcada como siempre');
    assert.match(fila(nueva(), '[__agentes_demas]'), /1 plegado</);

    // un subhilo que espera: la fila de su proyecto, con él debajo y los demás plegados en ella
    con({ Techo: termino });
    {
        const b = nueva();
        assert.deepEqual(ver(b), ['[__agentes_demas]', '[__hilos] 1', 'Faro', '·Techo', 'Molino', '[__quietos] 1', '[__sueltos] 1']);
        assert.ok(tenue(b, 'Faro') && !tenue(b, 'Techo'), 'cada una por lo suyo: el proyecto, tenue; el que espera, en el tono pleno');
        assert.match(fila(b, 'Faro'), /item-aviso tono-tenue cambia" data-accion="seccion" data-id="unidad:obras\/faro"[^>]*title="2 hilos más de este proyecto, alguno trabajando/);
        assert.match(fila(b, 'Faro'), /item-aviso tono-trabajando/, 'y lo más urgente de los plegados');
        assert.ok(fila(b, 'Techo').includes(P.I.hijo));
        b.mensaje({ tipo: 'seccion', id: 'unidad:obras/faro' });
        assert.deepEqual(ver(b).slice(2, 6), ['Faro', '·Techo', '·Teja', '·Pintar'], 'desplegado');
        assert.ok(!fila(b, 'Pintar').includes(P.I.hijo), 'uno de la misma unidad que no cuelga no lleva «↳»');
        assert.doesNotMatch(fila(b, 'Pintar'), /item-sufijo/, 'ni repite la unidad de la fila de arriba');
        // se mira: ya se vio, pero no desaparece mientras se usa; al salir, sí
        b.mostrado = 'Techo';
        assert.deepEqual(ver(b).slice(1, 4), ['[__hilos]', 'Faro', '·Techo']);
        // la conversación de un panel, igual
        con({}); b.mostrado = ''; b.conversando = () => 'Muelle';
        assert.ok(ver(b).includes('Muelle') && !ver(b).includes('Techo'));
    }

    // por qué esperan lo dice el círculo de la atención, con una figura por clase; ni línea debajo ni íconos al final. El detalle,
    // en su globo y en el de la fila
    {
        const dec = [{ direccion: 'pregunta:a', titulo: '¿De qué color va la puerta?', sobre: 'tarea:T1', vence: '' },
            { direccion: 'pregunta:b', titulo: '¿Y la escalera?', sobre: '', vence: '' }];
        // la ranura de la atención: la segunda de la fila
        const ranura = (b, n) => { const x = fila(b, n).split('class="item-ranura').slice(1)[1];
            return { tono: /^ tono-(\S+?)"/.exec(x)?.[1], fig: /class="circulo ([^"]*)"/.exec(x)?.[1], lleno: /--lleno: (\d+)%/.exec(x)?.[1], globo: /^[^>]*title="([^"]*)"/.exec(x)?.[1] ?? '', x }; };
        const dice = (b, n) => { const r = ranura(b, n); return [r.tono, r.fig, r.lleno].filter(Boolean).join(' '); };
        const PIDE = 'espera tam-grande 0', DECIDE = 'espera tam-grande fig-centro', ESCRITO = 'espera tam-grande 50', RESPUESTA = 'termino tam-grande fig-diana';
        con({ Muelle: { bandeja: { estado: 'espera', por: ['decision', 'escrito'], decisiones: dec } }, Techo: termino, Suelto: espera('escrito'),
            Molino: { atencion: 'espera', ...espera('permiso'), espera: { clase: 'permiso', pide: 'Bash: ls' } }, Secretaría: espera('decision') });
        const b = nueva();
        assert.deepEqual(ver(b), ['[__agentes] 1', 'Secretaría', '[__hilos] 4', 'Faro', '·Techo', 'Molino', 'Muelle', 'Suelto'], 'sin quietos no hay contador, y en su orden de siempre');
        assert.deepEqual(['Molino', 'Muelle', 'Techo', 'Suelto', 'Secretaría'].map(n => dice(b, n)), [PIDE, DECIDE, RESPUESTA, ESCRITO, DECIDE]);
        assert.equal(ranura(b, 'Muelle').globo, 'te espera: ¿De qué color va la puerta? (y 1 más) · algo escrito sin mandar');
        assert.match(fila(b, 'Muelle'), /^[^>]*title="[^"]*te espera: ¿De qué color va la puerta\? \(y 1 más\) · algo escrito sin mandar"/, 'y el de la fila');
        assert.match(ranura(b, 'Molino').globo, /^te espera: pide permiso: Bash: ls$/);
        assert.match(ranura(b, 'Techo').globo, /respuesta sin ver.*⌥S/s);
        assert.ok(!b.html().includes('item-debajo'), 'sin línea debajo');
        for (const n of ['Muelle', 'Suelto', 'Secretaría']) assert.doesNotMatch(fila(b, n), /item-aviso/, 'ni un ícono al final');
        // las tres que se confundirían, y una pregunta y un permiso, que son la misma
        for (const por of ['pregunta', 'confiar', 'espera']) { con({ Muelle: espera(por) }); assert.equal(dice(nueva(), 'Muelle'), PIDE); }
        // trabaja y además espera: lo que espera, y el globo dice que sigue
        con({ Molino: { ...trabaja, ...espera('escrito') } });
        assert.equal(dice(nueva(), 'Molino'), ESCRITO);
        assert.match(ranura(nueva(), 'Molino').globo, /algo escrito sin mandar\nsu agente sigue trabajando/);
        // dormido: la misma figura, tenue; de otra máquina, la misma; fuera de línea, la decisión que sigue valiendo, tenue
        const duerme = { dormido: { desde: '2026-12-30T08:05:00', conversacion: '' } };
        con({ Muelle: { ...duerme, ...espera('decision') }, Molino: { ...duerme, ...termino }, Suelto: { ...duerme, ...espera('escrito') } });
        assert.deepEqual(['Muelle', 'Molino', 'Suelto'].map(n => dice(nueva(), n)), ['tenue tam-grande fig-centro', 'tenue tam-grande fig-diana', 'tenue tam-grande 50']);
        assert.match(ranura(nueva(), 'Muelle').globo, /una decisión\nduerme desde las 08:05/);
        con({});
        const alla = (x, m = {}) => nueva('', [{ nombre: 'servidor', en_linea: true, edad: 0, ...m, hilos: [{ nombre: 'Luz', vivo: true, ...x }] }]);
        assert.equal(dice(alla(espera('decision')), 'servidor:Luz'), DECIDE);
        assert.equal(dice(alla({ ...espera('escrito'), dormido: true }), 'servidor:Luz'), 'tenue tam-grande 50');
        assert.equal(dice(alla(espera('decision'), { en_linea: false, fuera: true }), 'servidor:Luz'), 'tenue tam-grande fig-centro');
        // con los glifos en la barra, las mismas clases en el del hilo
        {
            const v = P.modos.puesto().valores, eran = [v.glifos, v.iconos];
            v.glifos = 'si'; v.iconos = 'glifos';
            con({ Muelle: espera('decision'), Suelto: { ...duerme, ...espera('escrito') }, Techo: termino, Molino: espera('permiso') });
            const g = n => { const r = ranura(nueva(), n); return `${/data-estado="(\w+)"/.exec(r.x)?.[1]} ${r.tono}`; };
            assert.deepEqual(['Muelle', 'Suelto', 'Techo', 'Molino'].map(g), ['decision espera', 'escrito tenue', 'termino termino', 'espera espera']);
            [v.glifos, v.iconos] = eran;
        }
        // la vista de todos no cambia
        con({ Muelle: espera('decision') });
        lista_('todos');
        assert.ok(!fila(nueva(), 'Muelle').includes('fig-centro'));
        lista_('bandeja');
    }

    // una fila no cambia de lugar porque cambia su estado: con cada orden, uno que pasa de trabajar a esperar, a terminar sin
    // ver, y de vuelta. Uno sin unidad que trabaja, también a la vista
    {
        const T0 = '2026-12-30T10:00:00', T1 = '2026-12-30T11:00:00';
        const pide = { atencion: 'espera', ...espera('permiso') };
        const orden = (cual, cambios) => {
            con({ Suelto: { ...trabaja, actividad: T0 }, Muelle: { ...trabaja, actividad: T1 }, ...cambios });
            const b = nueva();
            void b.estado.update('telar.orden.hilos', cual);
            return ver(b).filter(x => !x.startsWith('[') && !x.startsWith('·'));
        };
        for (const cual of ['', 'urgencia', 'nombre', 'reciente']) {
            const antes_ = orden(cual, {});
            assert.deepEqual([...antes_].sort(), ['Faro', 'Molino', 'Muelle', 'Suelto']);
            for (const estado of [pide, termino, { ...pide, atencion_desde: '2026-12-30T12:00:00' }, trabaja]) {
                for (const n of ['Molino', 'Suelto']) {
                    assert.deepEqual(orden(cual, { [n]: { ...estado, ...(n === 'Suelto' ? { actividad: T0 } : {}) } }), antes_, `«${cual}»: ${n} no se mueve`);
                }
            }
        }
        // con «urgencia», a igual prioridad manda el más reciente, no el que espera; la prioridad, sobre todo
        const urgencia = cambios => orden('urgencia', cambios).filter(x => x === 'Muelle' || x === 'Suelto');
        assert.deepEqual(urgencia({ Suelto: { ...pide, actividad: T0 } }), ['Muelle', 'Suelto'], 'el que espera no se adelanta');
        assert.deepEqual(urgencia({ Suelto: { ...pide, actividad: T0, prioridad: 1 } }), ['Suelto', 'Muelle']);
        assert.doesNotMatch(nueva().html(), /el que te espera y después/, 'y la ayuda del orden lo dice');
        lista_('todos');
        assert.deepEqual(orden('urgencia', { Molino: { ...pide, actividad: T0 } }).filter(x => x === 'Muelle' || x === 'Molino'), ['Molino', 'Muelle'],
            'la lista entera, como siempre: el que espera, primero');
        assert.match(nueva().html(), /el que te espera y después el más reciente/);
        assert.ok(!/class="item [^"]*\btenue\b/.test(nueva().html()), 'y sin tono tenue');
        lista_('bandeja');
    }

    // los agentes: el interlocutor del mundo, siempre a la vista; otro, solo si espera (trabajar no basta)
    {
        const antesS = modelo.secciones, de = b => ver(b).slice(0, ver(b).findIndex(x => x.startsWith('[__hilos]')));
        modelo.secciones = ['Secretaría', 'Archivo', 'Bodega'].map(n => ({ clave: `agente:${n.toLowerCase()}`, nombre: n, hilos: [n], grupo: 'agentes' }));
        con({ Secretaría: { agente: 'secretaría', ...trabaja } });
        modelo.hilos.push(hilo('Archivo', { agente: 'archivo', ...quieto }));
        assert.deepEqual(de(nueva()), ['[__agentes_demas]'], 'ninguno espera');
        assert.match(fila(nueva(), '[__agentes_demas]'), /3 plegados<.*tono-trabajando/s);
        const b = nueva();
        b.interlocutores = () => ['archivo'];
        assert.deepEqual(de(b), ['[__agentes]', 'Archivo', '[__agentes_demas] 2']);
        assert.match(fila(b, '[__agentes_demas]'), /tono-trabajando/);
        b.interlocutores = () => ['bodega'];
        assert.match(b.html().split('__agentes_demas')[0], />Bodega</, 'también sin hilo abierto');
        con({ Secretaría: { agente: 'secretaría', ...termino } });
        b.interlocutores = () => ['bodega'];
        assert.deepEqual(de(b), ['[__agentes] 1', 'Secretaría', '[__agentes_demas] 1'], 'y otro que espera');
        modelo.hilos.push(hilo('Archivo', { agente: 'archivo', ...quieto }));
        modelo.secciones.reverse();
        b.interlocutores = () => ['archivo'];
        assert.deepEqual(de(b).slice(0, 3), ['[__agentes] 1', 'Archivo', 'Secretaría'], 'el interlocutor va primero, aunque otro espere');
        modelo.secciones = antesS;
        // de quién es: el del mundo puesto; con ambos, el de cada uno
        const m = (nombre, interlocutor) => ({ nombre, areas: [], rutas: [], etiquetas: [], color: 'cian', horario: [], interlocutor });
        mundo.recibir({ mundos: [m('trabajo', 'archivo'), m('personal', 'bodega'), m('estudio', '')] });
        mundo.poner('trabajo'); assert.deepEqual(mundo.interlocutores(), ['archivo']);
        mundo.poner('estudio'); assert.deepEqual(mundo.interlocutores(), []);
        mundo.poner(''); assert.deepEqual(mundo.interlocutores(), ['archivo', 'bodega']);
        // la configuración que se relee los pone al día sin recargar; una pedida antes de lo último que llegó, no; y si dice
        // lo mismo, no se repinta
        let avisos = 0;
        mundo.alCambiar(() => { avisos++; });
        const otra = { mundos: [m('trabajo', 'bodega'), m('personal', 'bodega')] };
        mundo.alDia(otra, Date.now() - 60_000); assert.deepEqual([mundo.interlocutores(), avisos], [['archivo', 'bodega'], 0]);
        mundo.alDia(otra, Date.now() + 1); assert.deepEqual([mundo.interlocutores(), avisos], [['bodega', 'bodega'], 1]);
        mundo.alDia(otra, Date.now() + 1000); assert.equal(avisos, 1);
        mundo.recibir({ mundos: [m('trabajo', ''), m('personal', '')] });
    }

    // terminó hace poco y ya se vio: en su lugar, tenue y sin nada en la ranura de la atención; cumplida su hora, a los quietos,
    // sin que cambie nada de lo que se lee
    {
        const visto = min => ({ atencion: 'termino', sin_ver: false, bandeja: { estado: 'quieto', por: [], hasta: en(min) } });
        con({ Molino: { atencion: 'ninguna', ...visto(20) }, Muelle: visto(20), Suelto: visto(20) });
        assert.deepEqual(ver(nueva()).slice(1), ['[__hilos]', 'Faro', 'Molino', 'Muelle', 'Suelto']);
        assert.ok(['Molino', 'Muelle', 'Suelto'].every(n => tenue(nueva(), n)));
        con({ Muelle: visto(-1) });
        assert.deepEqual(ver(nueva()).slice(1), ['[__hilos]', 'Faro', 'Molino', '[__quietos] 1', '[__sueltos] 1']);
        // recién vista aquí, antes de que telar lo sepa
        con({ Muelle: { atencion: 'termino', sin_ver: true, bandeja: { estado: 'espera', por: ['respuesta'], hasta: en(20) } } });
        const b = nueva('Muelle');
        assert.ok(!tenue(b, 'Muelle'), 'mientras se mira, en el tono pleno');
        // de otra máquina, igual
        const alla = min => nueva('', [{ nombre: 'servidor', en_linea: true, edad: 0, hilos: [{ nombre: 'Luz', vivo: true, ...visto(min) }] }]);
        assert.deepEqual([20, -1].map(min => ver(alla(min)).includes('servidor:Luz')), [true, false]);
        // se pliega sola: la barra se vuelve a dibujar a esa hora
        con({ Muelle: { ...visto(0), bandeja: { estado: 'quieto', por: [], hasta: new Date(Date.now() + 200).toISOString() } } });
        const c = nueva(), pintadas = [];
        c.lista = {}; c.pintarLista = () => pintadas.push(ver(c).includes('Muelle'));
        c.refrescar();
        await new Promise(listo => setTimeout(listo, 500));
        assert.deepEqual(pintadas, [true, false]);
        clearTimeout(c.porPlegarse);
    }

    // abrir un contador, y que se recuerde; buscar encuentra lo plegado
    con({});
    {
        const b = nueva();
        b.html();
        b.mensaje({ tipo: 'seccion', id: '__quietos' });
        assert.deepEqual(ver(b).slice(2), ['Faro', 'Molino', '[__quietos] 1', 'Muelle', '[__sueltos] 1']);
        assert.ok(!tenue(b, 'Muelle'), 'los quietos, como estaban');
        b.mensaje({ tipo: 'seccion', id: '__agentes_demas' });
        assert.deepEqual(ver(b).slice(0, 2), ['[__agentes_demas]', 'Secretaría']);
        b.buscado = { hilos: 'pintar' };
        assert.deepEqual(ver(b).slice(3), ['[__quietos] 1', 'Pintar'], 'solo lo que calza, y su cuenta');
        b.buscado = { hilos: 'faro' };
        assert.deepEqual(ver(b).slice(3), ['Faro', '·Techo', '·Teja', '·Pintar'], 'los suyos, desplegados (la unidad también calza)');
    }

    // de otra máquina, igual; fuera de línea, quieto (lo dice telar)
    con({});
    const otras = [{ nombre: 'servidor', en_linea: true, edad: 0, hilos: [
        { nombre: 'Luz', vivo: true, proyecto: faro, atencion: 'espera', ...espera('permiso') }, { nombre: 'Lejos', vivo: true, ...quieto }] }];
    assert.deepEqual(ver(nueva('', otras)), ['[__agentes_demas]', '[__hilos] 1', 'Faro', '·servidor:Luz', 'Molino', '[__quietos] 2', '[__sueltos] 1']);

    // lo de otro mundo no se ve ni se cuenta
    con({ Muelle: { mundo: 'personal', ...termino }, Molino: { mundo: 'personal' } });
    mundo.poner('trabajo');
    assert.deepEqual(ver(nueva()).slice(1), ['[__hilos]', 'Faro', '[__sueltos] 1']);
    mundo.poner('');

    // el botón, y la lista entera
    con({});
    assert.match(nueva().html(), /class="ord i si" data-accion="ver-bandeja"/);
    lista_('todos');
    assert.match(nueva().html(), /class="ord i" data-accion="ver-bandeja"/);
    assert.deepEqual(ver(nueva()), ['[__agentes]', 'Secretaría', '[__hilos] 7', 'Faro', '·Techo', '·Teja', 'Pintar', 'Molino', 'Muelle', '[__sin_proyecto] 1', 'Suelto', '[__archivo] 1']);
    modelo.hilos = antes; modelo.secciones = secciones;
    mundo.poner('trabajo');
}

console.log('prueba:barra ok');
