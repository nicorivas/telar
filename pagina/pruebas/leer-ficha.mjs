// Prueba de la ficha de una lectura (src/vistas/dashboard/leer.ts, media/css/leer.css; el contrato en docs/contratos.md,
// «La ficha de una lectura»), con un DOM (happy-dom) y un fetch de mentira (nada sale):
//
// · la jerarquía: arriba el título, de dónde viene, por qué está aquí (el carril y su prioridad, en una línea) y el
//   original; después una sección por cosa con su cabecera de la casa (el resumen, lo del curador con solo su primer
//   párrafo, los vínculos, los comentarios con su fecha, y «más», plegada, con los temas, la fuente, las fechas y los
//   enlaces); el original en el visor (con su máquina), en la web, o por qué no hay copia;
// · los tres actos independientes, por el `rol` de su acción: relevante o no (un clic, sin porqué; el elegido, marcado,
//   y otro clic en él no lo repite), vincular (al tiro, una conexión sola) y quitar, y guardar aparte; mientras uno va,
//   su botón gira y los demás esperan; lo que dice el campo del comentario; plegar una sección y recordarlo;
// · en el teléfono, los actos arriba: en íconos en la barra de la pantalla (`actosEnBarra`), en su tinta, lo puesto
//   encendido, solo ahí y de lo último en irse al «⋯»; y el pie sin su fila (`con-actos`);
// · una ficha de antes (sin roles): sus acciones tal cual en el pie, con lo elegido para el grafo en la que guarda;
// · la ventana de vincular (componentes/vincular.ts): la frase como campos, la nota rotulada, lo que falta, vincular,
//   quitar y cancelar; y «vínculos», al tiro, en dos grupos, cada vínculo hecho con su frase;
// · las notas del grafo que se ofrecen para vincular: las del repositorio de la ficha.
//
// Corre en Node: npm run prueba:leer-ficha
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'leer-ficha-')), 'leer-ficha.cjs');

const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'CSS', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLButtonElement', 'Node', 'Event',
    'KeyboardEvent', 'MouseEvent', 'getComputedStyle', 'sessionStorage', 'localStorage', 'NodeFilter'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
globalThis.requestAnimationFrame = fn => setTimeout(fn, 0);
globalThis.cancelAnimationFrame = id => clearTimeout(id);
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });

// el fetch de mentira: las notas de la casa (lo que dice cada una) y el grafo
const NODOS = { objetos: [
    { id: 'notas/a.md', titulo: 'A', campos: { repo: 'vida', conexiones: 3 } },
    { id: 'notas/b.md', titulo: 'B', campos: { repo: 'vida', conexiones: 1 } },
    { id: 'trabajo/x.md', titulo: 'X', campos: { repo: 'trabajo', conexiones: 9 } },
], fallas: [] };
globalThis.fetch = async (url) => {
    const u = new URL(String(url), 'http://localhost');
    const json = (d, status = 200) => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d) });
    if (u.pathname === '/api/hilos/documento') return json({ markdown: `# ${u.searchParams.get('archivo')}\n\nLo que dice la nota.` });
    if (u.pathname === '/api/modulos/grafo/vecinos') return json({ nodo: { titulo: '' }, salientes: [], entrantes: [] });
    if (u.pathname === '/api/modulos/grafo/nodos') return json(NODOS);
    return json({}, 404);
};

await build({
    stdin: { contents: `export * as L from './vistas/dashboard/leer'; export * as R from './vistas/dashboard/relaciones'; export * as V from './componentes/vincular'; export { yo } from './vistas/dashboard/dia';`, resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' },
});
const { L, R, V: VV, yo } = require(outfile);
yo.persona = 'ana';
const dormir = ms => new Promise(r => setTimeout(r, ms));
const q = s => document.querySelector(s);
const qs = s => [...document.querySelectorAll(s)];

const TIPOS = [{ tipo: 'tensiona', grupo: 'Interpretación', que: 'discute', color: 'rojo' }, { tipo: 'confirma', grupo: 'Interpretación', que: 'da la razón', color: 'verde' }];
const cmd = (...xs) => ['lecturas', ...xs];
/** Una ficha de lectura de hoy: con sus actos por rol. */
const FICHA = () => ({
    titulo: 'Acelerar una tarea no acelera el conjunto',
    bloques: [
        { titulo: 'resumen', texto: 'Mora y Quiroga calculan cifras.\n\nUn segundo párrafo del resumen.' },
        { titulo: 'relevancia · núcleo', texto: 'Toca `notas/a.md`: es el contrapunto.\n\nEn ia-economy, un párrafo largo.\n\nY otro más.', destacado: true, color: 'verde' },
        { titulo: 'de dónde salió', items: [{ titulo: 'el correo', enlace: 'https://mail/x' }, { titulo: 'la ficha: feed/k.md', enlace: '/raiz/feed/k.md' }] },
    ],
    acciones: [
        { nombre: 'abrir el original', tipo: 'abrir', enlace: 'https://ejemplo.com/a', principal: true },
        { nombre: '✓ relevante', rol: 'relevante', comando: cmd('relevante', 'k', 'si') },
        { nombre: '✗ no relevante', rol: 'no-relevante', comando: cmd('relevante', 'k', 'no') },
        { nombre: 'comentar', rol: 'comentar', pide: 'tu comentario', comando: cmd('comentar', 'k', '{texto}') },
        { nombre: 'vincular', rol: 'vincular', cualquier_nota: true, comando: cmd('vincular', 'k', '{conexiones}') },
        { nombre: 'quitar el vínculo', rol: 'desvincular', comando: cmd('desvincular', 'k', '{conexiones}') },
        { nombre: 'guardar en la biblioteca', rol: 'guardar', comando: cmd('marcar', 'k', 'guardar', '{conexiones}') },
        { nombre: 'volver a procesar', icono: 'chispa', solo_icono: true, comando: cmd('reprocesar', 'k') },
    ],
    temas: [{ nombre: 'empleo', nota: 'notas/empleo.md' }, 'economía'],
    fuente: 'Vidal en LinkedIn', fecha: '2026-11-27', estado: '',
    relevante: null, comentarios: [{ fecha: '2026-11-28 10:14', texto: 'la cifra a citar' }], guardada: null,
    original: { ruta: 'feed/originales/k.md', maquina: 'servidor', url: 'https://ejemplo.com/a', falla: '', fecha: '2026-11-28 09:00' },
    conexiones: [
        { nota: 'notas/a.md', titulo: 'A', tipo: 'tensiona', porque: 'la discute', ancla: 'es el contrapunto', elegida: true },
        { nota: 'notas/b.md', titulo: 'B', tipo: 'confirma', porque: 'le da la razón', ancla: '', elegida: false },
    ],
    tipos: TIPOS, procesando: '',
});
const FILA = { id: 'k', proveedor: 'lecturas', avance: 'núcleo 2026-11-27', color: 'verde', prioridad: 1, de: 'ana', etiquetas: ['nucleo'] };
const HOY = new Date(2026, 10, 28);
let n = 0;
/** La ficha en la página, montada, con lo que se le pidió hacer. */
function montar(pagina, o = {}) {
    const c = { pagina, fila: FILA, clave: `leer:lecturas:k${n++}`, siguiente: { titulo: 'la que sigue' }, ...o };
    document.body.innerHTML = `<div id="ficha-tarea">${L.html(c)}${L.pie(c, '<div class="mensaje" data-mensaje="x"></div>')}</div>`;
    const hecho = { actos: [], corridas: [] };
    L.montar(q('#ficha-tarea'), c, {
        correr: (k, texto, conexiones) => hecho.corridas.push({ k, texto, conexiones }),
        acto: async (rol, x = {}) => { hecho.actos.push({ rol, ...x }); return undefined; },
    });
    return hecho;
}

// 1. la jerarquía: el título, de dónde viene, por qué está aquí y el original, en ese orden; las secciones con su cabecera
{
    montar(FICHA());
    const cab = q('.cab-leer');
    assert.deepEqual([...cab.children].map(x => x.tagName === 'H1' ? 'h1' : x.className), ['h1', 'fuente-leer', 'porque-aqui', 'original-leer'],
        'arriba: el título, la fuente, el porqué y el original');
    assert.equal(q('.fuente-leer').textContent, 'Vidal en LinkedIn');
    assert.match(q('.porque-aqui').textContent, /núcleo · .*alta · .*tuya/, 'el carril, la prioridad y «tuya», en una línea');
    assert.ok(q('.porque-aqui .carril').getAttribute('style').includes('--verde'), 'el carril en su color');
    assert.deepEqual(qs('.sec-leer').map(s => s.dataset.sec), ['bloque:resumen', 'bloque:relevancianucleo', 'vinculos', 'comentarios', 'mas'],
        'el resumen, lo del curador, los vínculos, los comentarios y más');
    for (const s of qs('.sec-leer')) assert.ok(s.querySelector(':scope > .item.cabecera[data-accion="leer-seccion"]'), `${s.dataset.sec}: su cabecera de la casa`);
    assert.ok(q('.margen-leer .sec-leer[data-sec="vinculos"]'), 'los vínculos, en el margen (al lado en el escritorio)');
    assert.ok(q('.sec-leer[data-sec="mas"]').classList.contains('plegada'), '«más», plegada de entrada');
    assert.ok(!q('.sec-leer[data-sec="bloque:resumen"]').classList.contains('plegada'));
    // lo del curador: con su raya, y solo su primer párrafo a la vista
    const an = q('.sec-leer.anotacion');
    assert.ok(an.getAttribute('style').includes('--c: var(--verde)'));
    assert.equal(an.querySelectorAll('.prosa p').length, 1, 'solo el primer párrafo');
    assert.match(an.querySelector('.el-resto').textContent, /el resto · 2 párrafos más/);
    an.querySelector('[data-leer-entera]').click();
    assert.equal(q('.sec-leer.anotacion').querySelectorAll('.prosa p').length, 3, 'un clic: entero');
    // el resumen, entero
    assert.equal(q('.sec-leer[data-sec="bloque:resumen"]').querySelectorAll('.prosa p').length, 2);
    // los comentarios, con su fecha
    assert.match(q('.comentarios-leer li .cuando-com').textContent, /^28 nov · 10:14$/);
    assert.equal(q('.sec-leer[data-sec="comentarios"] .item-sufijo').textContent, '1', 'su cuenta en la cabecera');
    // más: los temas (el de una nota, que se abre), de dónde, el original, y los enlaces (los bloques que son solo enlaces)
    const mas = q('.mas-leer').textContent;
    assert.match(mas, /temas\s*empleo, economía/);
    assert.match(mas, /de dónde\s*Vidal en LinkedIn · 2026-11-27/);
    assert.match(mas, /el original\s*bajado el 28 nov · 09:00/);
    assert.ok(q('.mas-leer a.tema[data-nota="notas/empleo.md"]'));
    assert.equal(qs('.mas-leer .fuentes li').length, 2);
    assert.ok(!q('.sec-leer .fuentes') || q('.sec-leer .fuentes').closest('.mas-leer'), 'los enlaces no van en el texto');
    assert.ok(q('nav.seguir').textContent.includes('la que sigue'));
}

// 2. el original: en el visor (con su máquina) y en la web; sin copia, por qué; una ficha de antes, su acción `abrir`
{
    const p = FICHA();
    assert.deepEqual(L.originalDe(p), { visor: 'servidor:feed/originales/k.md', web: 'https://ejemplo.com/a', falla: '', fecha: '2026-11-28 09:00', comentarios: 0, k: 0 });
    montar(p);
    assert.match(q('.original-leer [data-leer-original]').textContent, /leer el original/);
    assert.ok(!q('.com-original'), 'sin comentarios en el original, nada');
    montar({ ...p, original: { ...p.original, comentarios: 3 } });
    assert.equal(q('.com-original').textContent, '3 comentarios', 'los que tiene el original, junto a él');
    assert.equal(q('.original-leer .web').dataset.leerEnlace, 'https://ejemplo.com/a');
    const sin = { ...FICHA(), original: { ruta: '', maquina: '', url: 'https://ejemplo.com/a', falla: 'un muro de pago', fecha: '' } };
    montar(sin);
    assert.ok(!q('[data-leer-original]'), 'sin copia, no hay visor');
    assert.equal(q('.original-leer .original').dataset.leerEnlace, 'https://ejemplo.com/a', 'leer el original, en la web');
    assert.match(q('.sin-copia').textContent, /sin copia: un muro de pago/);
    const antes = { ...FICHA(), original: undefined };
    assert.equal(L.originalDe(antes).web, 'https://ejemplo.com/a', 'sin el campo, su acción abrir');
}

// 3. los actos: relevante o no, sin porqué; el elegido marcado; vincular y quitar al tiro; guardar aparte
{
    let h = montar(FICHA());
    const botones = qs('.pie-botones .boton');
    assert.deepEqual(botones.map(b => b.dataset.leerRol), ['relevante', 'no-relevante', 'vincular', 'guardar'], 'los actos, en el pie');
    assert.ok(!botones.some(b => b.classList.contains('marcado')), 'sin decir, nada marcado');
    q('[data-leer-rol="relevante"]').click();
    await dormir(5);
    assert.deepEqual(h.actos, [{ rol: 'relevante' }], 'un clic, sin pedir porqué');
    // dicho: marcado, y otro clic en él no lo repite; el otro sí lo cambia
    h = montar({ ...FICHA(), relevante: { valor: 'si', fecha: '2026-11-28 10:20' } });
    assert.ok(q('[data-leer-rol="relevante"]').classList.contains('marcado'));
    assert.equal(q('[data-leer-rol="relevante"]').getAttribute('aria-pressed'), 'true');
    q('[data-leer-rol="relevante"]').click();
    q('[data-leer-rol="no-relevante"]').click();
    await dormir(5);
    assert.deepEqual(h.actos.map(a => a.rol), ['no-relevante'], 'el marcado no se repite; el otro lo cambia');
    // guardar: con las vinculadas
    q('[data-leer-rol="guardar"]').click();
    await dormir(5);
    assert.equal(h.actos[1].rol, 'guardar');
    assert.deepEqual(JSON.parse(h.actos[1].conexiones), [{ nota: 'notas/a.md', tipo: 'tensiona', porque: 'la discute' }], 'lleva las vinculadas');
    // vincular una tarjeta: abre la ventana de vincular, con la frase en sus campos y la nota rotulada; vincular la manda al
    // tiro, ella sola, con su tipo y su porqué, y la ventana se cierra
    await dormir(20);
    const b = q('.rel[data-rel="1"]');
    assert.ok(b && !b.classList.contains('entra'), 'B no está vinculada');
    b.click();
    await dormir(30);
    let d = q('dialog.vincular-dialogo');
    assert.ok(d, 'un clic en la tarjeta: la ventana de vincular');
    assert.deepEqual([...d.querySelectorAll('.vinc-campos .campo-etiqueta')].map(x => x.textContent), ['esta lectura', 'a la nota', 'porque'],
        'los campos, en el orden de la frase');
    assert.match(d.querySelector('.vinc-campo-tipo').textContent, /confirma/);
    assert.match(d.querySelector('.vinc-campo-nota').textContent, /notas\/b\.md|B/);
    assert.equal(d.querySelector('[data-vinc-porque]').value, 'le da la razón');
    assert.equal(d.querySelector('.vinc-rotulo .item-titulo, .vinc-rotulo').textContent.trim(), 'la nota', 'la nota destino, rotulada');
    assert.ok(!d.querySelector('.comienzo-nota'), 'sin la letra de la lectura');
    d.querySelector('button[data-accion="vincular"]').click();
    await dormir(30);
    assert.deepEqual(h.actos.at(-1), { rol: 'vincular', conexiones: JSON.stringify([{ nota: 'notas/b.md', tipo: 'confirma', porque: 'le da la razón' }]) },
        'vincular: esa sola');
    assert.ok(!q('dialog.vincular-dialogo'), 'vinculada, la ventana se cierra');
    // la vinculada se lee con la frase; un clic abre la ventana, que la puede quitar
    const a = qs('.rel').find(x => x.classList.contains('entra'));
    assert.match(a.textContent, /esta lectura\s*tensiona\s*(A|notas\/a\.md), porque la discute/, 'la vinculada, con su frase');
    assert.match(q('.relaciones.al-tiro').textContent, /vinculada a\s*1.*para vincular/s, 'dos grupos, con su rótulo');
    a.click();
    await dormir(30);
    d = q('dialog.vincular-dialogo');
    assert.match(d.querySelector('.ventana-titulo').textContent, /el vínculo de esta lectura/);
    d.querySelector('button[data-accion="quitar"]').click();
    await dormir(30);
    assert.deepEqual(h.actos.at(-1), { rol: 'desvincular', conexiones: JSON.stringify([{ nota: 'notas/a.md', tipo: 'tensiona', porque: 'la discute' }]) },
        'quitar: esa sola');
    // una nombrada, sin tipo ni porqué: vincular apagado, y dice lo que falta
    const nombrada = qs('.rel.nombrada')[0];
    nombrada.click();
    await dormir(30);
    d = q('dialog.vincular-dialogo');
    assert.ok(d.querySelector('button[data-accion="vincular"]').disabled, 'sin tipo ni porqué, no se vincula');
    assert.match(d.querySelector('.vinc-falta').textContent, /falta la relación y el porqué/);
    const t = d.querySelector('[data-vinc-porque]');
    t.value = 'el empleo es el tema'; t.dispatchEvent(new Event('input', { bubbles: true }));
    assert.match(d.querySelector('.vinc-falta').textContent, /falta la relación$/, 'al escribir, lo que falta se pone al día');
    d.querySelector('button[data-accion="no"]').click();
    await dormir(10);
    assert.ok(!q('dialog.vincular-dialogo'), 'cancelar la cierra');
    // guardada: lo dice, y no se repite
    h = montar({ ...FICHA(), guardada: { fecha: '2026-11-28 11:00', hecha: false } });
    assert.match(q('[data-leer-rol="guardar"]').textContent, /en la biblioteca/);
    q('[data-leer-rol="guardar"]').click();
    await dormir(5);
    assert.deepEqual(h.actos, [], 'pedida ya, no se pide de nuevo');
    // mientras uno va: su botón gira y los demás esperan
    const c = { pagina: FICHA(), fila: FILA, clave: 'leer:x', ocupado: 'relevante' };
    document.body.innerHTML = L.pie(c, '');
    assert.ok(q('[data-leer-rol="relevante"]').disabled && q('[data-leer-rol="relevante"] .boton-gira'), 'el que va, gira');
    assert.ok(q('[data-leer-rol="guardar"]').disabled, 'los demás esperan');
    // en el teléfono, arriba: los mismos actos en íconos en la barra de la pantalla, y el pie sin su fila (dia.css)
    assert.ok(q('.pie-elegido.con-actos'), 'el pie lo dice: sus actos van arriba en el teléfono');
    const arriba = L.actosEnBarra(c);
    assert.deepEqual(arriba.map(a => a.valor), ['relevante', 'no-relevante', 'vincular', 'guardar'], 'los cuatro, en el orden del pie');
    assert.ok(arriba.every(a => a.accion === 'leer-rol' && a.icono && !a.texto), 'cada uno, un ícono sin palabra');
    assert.ok(arriba.every(a => /\bsolo-angosto\b/.test(a.clase) && /\bprimero\b/.test(a.clase)), 'solo en el teléfono, y de lo último en irse al «⋯»');
    assert.deepEqual(arriba.map(a => a.tono), ['verde', 'rojo', 'violeta', 'azul'], 'en la tinta de cada uno');
    assert.match(arriba[0].ayuda, /^relevante: .* · va…$/, 'su palabra en el globo; el que va, lo dice');
    assert.ok(/\ben-curso\b/.test(arriba[0].clase) && /\bespera\b/.test(arriba[3].clase), 'el que va, y los que esperan');
    const marcada = L.actosEnBarra({ ...c, ocupado: '', pagina: { ...FICHA(), relevante: { valor: 'no', fecha: '2026-11-28 10:20' }, guardada: { fecha: '', hecha: true } } });
    assert.deepEqual(marcada.map(a => !!a.si), [false, true, false, true], 'lo puesto, encendido');
    assert.match(marcada[3].ayuda, /^en la biblioteca: ya está en la biblioteca/);
}

// 4. lo que dice el campo del comentario: después de decir si es relevante, la invitación a decir por qué
{
    const p = FICHA();
    assert.match(L.placeholderComentario(p), /^escribe un comentario/);
    assert.match(L.placeholderComentario({ ...p, relevante: { valor: 'no', fecha: '2026-11-28 10:20' } }), /^¿por qué no\? si quieres/);
    assert.match(L.placeholderComentario({ ...p, relevante: { valor: 'si', fecha: '2026-11-28 10:00' } }), /^escribe/, 'ya comentó después: lo de siempre');
    assert.equal(L.cuando('2026-11-28 10:14', HOY), '28 nov · 10:14');
    assert.equal(L.cuando('2025-03-02', HOY), '2 mar 2025');
    assert.equal(L.cuando('ayer', HOY), 'ayer');
}

// 5. plegar una sección: su cabecera, y se recuerda para las fichas que siguen
{
    montar(FICHA());
    const sec = () => q('.sec-leer[data-sec="bloque:resumen"]');
    sec().querySelector('.item.cabecera').click();
    assert.ok(sec().classList.contains('plegada'));
    montar(FICHA());
    assert.ok(sec().classList.contains('plegada'), 'la siguiente ficha, igual');
    sec().querySelector('.item.cabecera').click();
    assert.ok(!sec().classList.contains('plegada'));
    assert.deepEqual(JSON.parse(localStorage.getItem('telar.leer.plegado')), {}, 'de vuelta a como empieza: se olvida');
}

// 6. una ficha de antes (sin roles): sus acciones tal cual en el pie; la que guarda lleva lo elegido; sin vincular al tiro
{
    const p = { ...FICHA(), acciones: [
        { nombre: 'abrir el original', tipo: 'abrir', enlace: 'https://ejemplo.com/a', principal: true },
        { nombre: '✓ me interesa', pide: 'por qué', comando: cmd('marcar', 'k', 'interesa', '{texto}') },
        { nombre: 'guardar en la biblioteca', comando: cmd('marcar', 'k', 'guardar', '{conexiones}') },
        { nombre: 'volver a procesar', icono: 'chispa', solo_icono: true, comando: cmd('reprocesar', 'k') },
    ], relevante: undefined, comentarios: undefined, guardada: undefined, original: undefined, estado: 'me interesa: porque sí' };
    assert.equal(L.conActos(p), false);
    const h = montar(p);
    assert.deepEqual(qs('.pie-botones .boton .boton-texto').map(b => b.textContent), ['me interesa', 'guardar en la biblioteca'], 'sus acciones, sin el original ni la de ícono');
    assert.ok(!q('[data-accion="leer-vincular"]'), 'sin vincular al tiro, sin el «+»');
    assert.ok(!q('.pie-elegido.con-actos'), 'sus acciones se quedan en el pie, también en el teléfono');
    assert.deepEqual(L.actosEnBarra({ pagina: p, clave: 'x' }), [], 'y arriba no va nada');
    assert.match(q('.sec-leer[data-sec="comentarios"]').textContent, /me interesa: porque sí/, 'lo respondido, donde van los comentarios');
    await dormir(20);
    q('[data-leer-accion="2"]').click();
    assert.equal(h.corridas[0].k, 2);
    assert.deepEqual(JSON.parse(h.corridas[0].conexiones), [{ nota: 'notas/a.md', tipo: 'tensiona', porque: 'la discute' }], 'con las elegidas');
}

// 7. las notas del grafo que se ofrecen para vincular: las del repositorio de la ficha
{
    const todas = NODOS.objetos.map(o => ({ ruta: o.id, repo: o.campos.repo, titulo: o.titulo, conexiones: o.campos.conexiones }));
    assert.deepEqual(L.delMismoRepo(todas, ['notas/a.md']).map(o => o.ruta), ['notas/a.md', 'notas/b.md'], 'las de su repositorio');
    assert.equal(L.delMismoRepo(todas, ['nada.md']).length, 3, 'sin saber cuál, todas');
}

// 8. al tiro, «vínculos» en dos grupos: lo vinculado, con la frase del vínculo; lo que se puede vincular, con lo que propone
{
    const rels = R.leer(FICHA(), 'leer:r', [], true);
    assert.deepEqual(rels.map(r => r.entra), [true, false], 'vinculada o no, lo dice la ficha');
    const h = R.html(rels, TIPOS, () => ({}), new Set(), -1, { alTiro: true });
    assert.match(h, /vinculada a <span class="cuenta-rel">1/);
    assert.match(h, /para vincular <span class="cuenta-rel">1/);
    assert.match(h.replace(/<[^>]+>/g, ''), /esta lectura\s*tensiona A, porque la discute/, 'la frase del vínculo');
    assert.match(h.replace(/<[^>]+>/g, ''), /propone\s*confirma, porque le da la razón/, 'lo que propone la ficha');
    assert.ok(!/data-rel-conectar/.test(h), 'sin el editor en la tarjeta: es la ventana');
    assert.match(R.html([], TIPOS, () => ({}), new Set(), -1, { alTiro: true }), /ninguna propuesta/);
}

// 8b. la ventana, pura: la frase como campos y lo que falta
{
    const V = VV;
    const e = { nota: { ruta: 'notas/b.md', titulo: 'B' }, tipo: '', porque: '', tipos: TIPOS };
    assert.equal(V.falta(e), 'la relación y el porqué');
    assert.equal(V.falta({ ...e, nota: undefined }), 'la nota, la relación y el porqué');
    assert.equal(V.falta({ ...e, tipo: 'confirma', porque: 'x' }), '');
    const f = V.frase({ ...e, tipo: 'confirma', porque: 'le da la razón' }).replace(/<[^>]+>/g, '');
    assert.match(f, /^esta lectura\s*confirma B, porque le da la razón$/);
    assert.match(V.frase(e).replace(/<[^>]+>/g, ''), /\[la relación\] B, porque \[la razón\]/, 'lo que falta, entre corchetes');
    const form = V.ventanaVincular({ ...e, variante: 'formulario' });
    assert.match(form, /vinc-en-vivo/, 'el formulario: la frase en vivo arriba');
    assert.ok(form.indexOf('la nota') < form.indexOf('el vínculo'), 'el formulario: la nota, después el vínculo');
}

// 9. el CSS: las secciones entre líneas de borde a borde, del alto de una barra; el pie pegado abajo
{
    const css = readFileSync(path.join(aqui, '..', 'media', 'css', 'leer.css'), 'utf8');
    assert.match(css, /\.sec-leer > \.item\.cabecera \{[^}]*height: calc\(var\(--pantalla-barra-alto\) \+ 1px\);[^}]*border-top: var\(--borde\);[^}]*border-bottom: var\(--borde\);/);
    const dia = readFileSync(path.join(aqui, '..', 'media', 'css', 'dia.css'), 'utf8');
    assert.match(dia, /#ficha-tarea > \.pie-elegido \{ position: sticky; bottom: 0;/);
}

console.log('leer-ficha: ok');
await w.happyDOM.close();
process.exit(0);
