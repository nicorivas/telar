// Prueba del sistema de diseño (src/componentes/sistema/, src/componentes/laminas/; la regla, en docs/diseno.md): que cada
// componente del código tenga su página y una sola; que ninguna página use algo de un nivel más alto ni de vuelta, y que
// declare todo lo que su código importa; que las deudas escritas sigan siendo ciertas; que los textos midan lo que deben; y
// que cada lámina nombre cada pieza que dibuja. Corre en Node, sin página: npm run prueba:sistema
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pagina = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const temporal = mkdtempSync(path.join(tmpdir(), 'sistema-'));
const armar = async (nombre) => {
    const outfile = path.join(temporal, `${nombre.replaceAll('/', '-')}.cjs`);
    await build({ entryPoints: [path.join(pagina, 'src', 'componentes', `${nombre}.ts`)], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
    return require(outfile);
};
const S = await armar('sistema/index');
const { FICHAS, NIVELES, altura, ficha, usadaEn, texto } = S;
const fallas = [];
const pedir = (bien, dice) => { if (!bien) fallas.push(dice); };

// ── 1. las páginas: una clave cada una, su nivel, su padre, y enlaces que llevan a algo ──
const claves = FICHAS.map(f => f.clave);
assert.equal(new Set(claves).size, claves.length, 'una clave por página');
const claveNivel = new Set(NIVELES.map(n => n.clave));
for (const c of claves) pedir(!claveNivel.has(c), `«${c}» es también el nombre de un nivel: las dos direcciones chocan`);
const enlaces = t => [...t.matchAll(/\]\(#([a-z0-9-]+)/g)].map(m => m[1]);
for (const f of FICHAS) {
    if (f.padre) pedir(ficha(f.padre)?.nivel === f.nivel, `${f.clave}: su padre «${f.padre}» no está en su nivel`);
    for (const h of f.hecho) pedir(h !== f.clave && !!ficha(h), `${f.clave}: dice que usa «${h}», que no existe`);
    pedir(new Set(f.hecho).size === f.hecho.length, `${f.clave}: repite algo en «hecho»`);
    for (const t of [f.abre, ...(f.reglas ?? []), f.descarte?.quedo ?? '']) for (const l of enlaces(t)) pedir(!!ficha(l), `${f.clave}: enlaza a «${l}», que no existe`);
}

// ── 2. nada usa algo de más arriba, nada del orden usa el taller, y entre iguales no hay vueltas ──
for (const f of FICHAS) if (f.nivel !== 'taller') for (const h of f.hecho) {
    pedir(altura(ficha(h).nivel) <= altura(f.nivel), `${f.clave} (${f.nivel}) usa «${h}», que es de más arriba (${ficha(h).nivel})`);
}
const vuelta = (desde, camino = [desde]) => {
    for (const h of ficha(camino.at(-1)).hecho) {
        if (h === desde) return [...camino, h];
        if (!camino.includes(h) && ficha(h)) { const v = vuelta(desde, [...camino, h]); if (v) return v; }
    }
    return null;
};
for (const f of FICHAS) { const v = vuelta(f.clave); pedir(!v, `${f.clave} se usa a sí misma: ${v?.join(' → ')}`); }
assert.ok(usadaEn('circulo').some(f => f.clave === 'senal') && !usadaEn('modo-mundo').some(f => f.nivel === 'taller'),
    'dónde se usa se calcula, y el taller no cuenta');

// ── 3. cada archivo de una página existe, y es de una sola ──
const dueno = new Map();
const archivosDe = ruta => statSync(ruta).isDirectory() ? readdirSync(ruta).flatMap(x => archivosDe(path.join(ruta, x))) : [ruta];
for (const f of FICHAS) for (const a of f.archivos) {
    const ruta = path.join(pagina, a);
    if (!existsSync(ruta)) { fallas.push(`${f.clave}: ${a} no existe`); continue; }
    for (const x of archivosDe(ruta)) {
        const r = path.relative(pagina, x);
        pedir(!dueno.has(r), `${r} está en dos páginas: ${dueno.get(r)} y ${f.clave}`);
        dueno.set(r, f.clave);
    }
}
// cada componente del código tiene su página; lo que es del catálogo (él mismo, sus muestras, la tabla de la gramática) no es un componente
const DEL_CATALOGO = /^(catalogo|muestras|gramatica)/;
for (const x of readdirSync(path.join(pagina, 'src/componentes'))) {
    if (!x.endsWith('.ts') || DEL_CATALOGO.test(x)) continue;
    pedir(dueno.has(`src/componentes/${x}`), `src/componentes/${x} no tiene página: agrégalo a la ficha de la suya (src/componentes/sistema/)`);
}
// y cada pantalla del dashboard, su vista
for (const r of archivosDe(path.join(pagina, 'src/vistas')).map(x => path.relative(pagina, x))) {
    if (!/class \w+[^{]* implements [^{]*\bPantalla\b/.test(readFileSync(path.join(pagina, r), 'utf8'))) continue;
    pedir(ficha(dueno.get(r) ?? '')?.nivel === 'vistas', `${r} es una pantalla y no está en ninguna vista`);
}

// ── 4. lo declarado cubre lo que el código importa (los valores; un tipo no se usa, se nombra) ──
const importes = r => [...readFileSync(path.join(pagina, r), 'utf8').matchAll(/^import\s+(?!type\b)([^;]*?)\s+from\s+'(\.[^']+)'/gms)]
    .filter(([, que]) => !/^\{/.test(que) || que.replace(/[{}]/g, '').split(',').some(x => x.trim() && !x.trim().startsWith('type ')))
    .map(([, , de]) => path.relative(pagina, path.resolve(pagina, path.dirname(r), de)))
    .map(x => (existsSync(path.join(pagina, `${x}.ts`)) ? `${x}.ts` : path.join(x, 'index.ts')));
const usa = new Map(FICHAS.map(f => [f.clave, new Map()]));
for (const [r, c] of dueno) if (r.endsWith('.ts')) for (const de of importes(r)) {
    const otra = dueno.get(de);
    if (otra && otra !== c && !de.startsWith('src/web/')) usa.get(c).set(otra, `${r} → ${de}`);
}
for (const f of FICHAS) {
    for (const [otra, donde] of usa.get(f.clave)) {
        pedir(f.hecho.includes(otra) || f.deudas?.some(d => d.de === otra), `${f.clave} usa «${otra}» y no lo dice (${donde})`);
    }
    // una deuda es una regla rota de verdad, y sigue rota
    for (const d of f.deudas ?? []) {
        pedir(usa.get(f.clave).has(d.de), `${f.clave}: la deuda con «${d.de}» ya se pagó; bórrala`);
        pedir(!f.hecho.includes(d.de), `${f.clave}: «${d.de}» está en «hecho» y en «deudas»`);
    }
}

// ── 5. los textos: la medida de cada uno (docs/diseno.md, «Cuánto») ──
const palabras = t => t.trim().split(/\s+/).length;
for (const f of FICHAS) {
    pedir(palabras(f.que) <= 18 && !/[.]$/.test(f.que), `${f.clave}: «que» es una línea sin punto, de 18 palabras o menos (${palabras(f.que)})`);
    pedir(palabras(f.abre) >= 20 && palabras(f.abre) <= 70, `${f.clave}: abre con 20 a 70 palabras (${palabras(f.abre)})`);
    pedir((f.reglas ?? []).length <= 5, `${f.clave}: cinco reglas como mucho (${f.reglas?.length})`);
    for (const r of f.reglas ?? []) pedir(palabras(r) <= 32 && /[.]$/.test(r), `${f.clave}: una regla es de 32 palabras o menos y termina en punto: «${r}» (${palabras(r)})`);
    pedir((f.nivel === 'vistas') === !!f.pregunta, `${f.clave}: una vista dice qué pregunta contesta, y solo una vista`);
    pedir(f.nivel === 'taller' || !f.descarte, `${f.clave}: un descarte va en el taller`);
}
assert.equal(texto('`a<b>` y **c**, en [d](#item)'), '<code>a&lt;b&gt;</code> y <b>c</b>, en <a href="#item">d</a>', 'el texto de una ficha, en HTML');

// ── 6. las láminas: una por página del orden, y la que está hecha nombra cada pieza que dibuja ──
const { Window } = await import('happy-dom');
const ventana = new Window(), documento = ventana.document;
// unas láminas dibujan con el código de la página (la hoja «contexto», los comentarios), que al cargarse mira el documento
for (const x of ['document', 'Node', 'NodeFilter', 'HTMLElement', 'Element', 'CSS', 'localStorage', 'location']) globalThis[x] ??= ventana[x];
globalThis.window ??= ventana;
const { LAMINAS } = await armar('laminas/index');
const { ARMAZON } = await armar('laminas/comun');
const delOrden = FICHAS.filter(f => f.nivel !== 'taller').map(f => f.clave).sort();
const enCarpeta = readdirSync(path.join(pagina, 'src/componentes/laminas')).map(x => x.replace(/[.]ts$/, '')).filter(x => !['comun', 'index'].includes(x)).sort();
assert.deepEqual(Object.keys(LAMINAS).sort(), delOrden, 'cada página del orden tiene su lámina en laminas/index.ts (hecha, o por hacer), y solo esas');
assert.deepEqual(enCarpeta, delOrden, 'cada lámina en su archivo, con la clave de su página');
let hechas = 0;
for (const [clave, l] of Object.entries(LAMINAS)) {
    if (!('dibujo' in l)) { pedir(palabras(l.falta) >= 5, `${clave}: la lámina por hacer dice qué piezas tendrá`); continue; }
    hechas++;
    const raiz = documento.createElement('div');
    raiz.innerHTML = l.dibujo();
    const selectores = l.secciones.flatMap(s => [s.selector, ...s.partes.map(p => p.selector ?? '')]).join(' ');
    pedir(new Set(l.secciones.map(s => s.clave)).size === l.secciones.length, `${clave}: cada sección, con su clave`);
    for (const s of l.secciones) {
        pedir(s.nombre && s.pregunta && s.intencion && s.partes.length, `${clave} › ${s.clave}: nombre, pregunta, intención y partes`);
        pedir(raiz.querySelector(s.selector), `${clave} › ${s.nombre}: «${s.selector}» no está en el dibujo`);
        for (const p of s.partes) {
            pedir(p.nombre && p.prop && p.intencion, `${clave} › ${p.nombre}: nombre, lo que la pone e intención`);
            if (p.selector) pedir(raiz.querySelectorAll(p.selector).length > (p.n ?? 0), `${clave} › ${p.nombre}: «${p.selector}»${p.n ? ` (la ${p.n + 1}.ª)` : ''} no está en el dibujo`);
        }
    }
    const dibujadas = new Set([...raiz.querySelectorAll('*')].flatMap(e => [...e.classList, ...(e.dataset.caja ? [`data-caja="${e.dataset.caja}"`] : [])]));
    pedir(l.piezas.length && [...dibujadas].some(c => l.piezas.some(x => c.startsWith(x))), `${clave}: dice con qué empiezan sus piezas, y el dibujo las tiene`);
    for (const c of dibujadas) {
        const suya = c.startsWith('data-caja') || (l.piezas.some(x => c.startsWith(x)) && ![...ARMAZON, ...(l.ajenas ?? [])].some(x => c.startsWith(x)));
        pedir(!suya || new RegExp(`${c.replace(/[^\w-]/g, '\\$&')}(?![\\w-])`).test(selectores), `${clave}: dibuja «${c}» y no la nombra`);
    }
}

// ── 7. el catálogo: cada página con algo que mostrar es una página, y las direcciones de antes llevan a una que está ──
const catalogo = readFileSync(path.join(pagina, 'src/componentes/catalogo.ts'), 'utf8');
const bloque = (desde, hasta) => { const i = catalogo.indexOf(desde); assert.ok(i > 0, desde); return catalogo.slice(i, catalogo.indexOf(hasta, i)); };
const dibujos = new Map([...bloque('const DIBUJOS', '\n};').matchAll(/^    '?([a-z-]+)'?: \[([^]*?)\],$/gm)]
    .map(m => [m[1], [...m[2].matchAll(/pes\('([a-z-]+)'/g)].map(x => x[1]).concat(/estados\(/.test(m[2]) ? 'estados' : [], 'anatomia')]));
for (const c of dibujos.keys()) pedir(FICHAS.some(f => f.clave === c), `el catálogo dibuja «${c}», que no es una página del sistema`);
for (const f of FICHAS.filter(x => x.nivel === 'taller')) pedir(dibujos.has(f.clave), `${f.clave}: en el taller se muestra lo que se prueba`);
for (const [, v] of bloque('const ANTES', '\n};').matchAll(/: '([^']+)'/g)) {
    const [c, p] = v.split('/');
    pedir(FICHAS.some(f => f.clave === c) && (!p || dibujos.get(c)?.includes(p)), `una dirección de antes lleva a «#${v}», que no está`);
}

assert.deepEqual(fallas, [], `\n· ${fallas.join('\n· ')}\n`);
console.log(`sistema: ok (${FICHAS.length} páginas; ${hechas} láminas hechas, ${delOrden.length - hechas} por hacer)`);
