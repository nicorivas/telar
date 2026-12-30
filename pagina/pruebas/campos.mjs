// Prueba del campo editable (prototipo; src/componentes/campo-editable.ts, catalogo-campos.ts, /componentes#campo-editable;
// docs/propuestas/campos-editables.md): cómo se lee cada valor, lo que ofrece cada editor (la de ahora marcada, «quitar»,
// las fechas rápidas y lo escrito leído como fecha), lo que se valida, el teclado de una tabla, el HTML de las dos formas
// en cada estado, su CSS, la marca de la de ahora en el menú de la casa (web/interfaz.ts `menu`, con un DOM) y, en la
// pestaña viva del catálogo, elegir, guardar de mentira y deshacer. Corre en Node: npm run prueba:campos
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
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'campos-')), 'campos.cjs');
await build({
    stdin: { contents: "export * as CE from './componentes/campo-editable'; export * as CC from './componentes/catalogo-campos'; export * as interfaz from './web/interfaz'; export * as CS from './web/campos-subidas'; export * as WC from './web/campos'; export * as CM from './web/campos-menu';",
        resolveDir: src, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning',
});

// el DOM antes de cargar lo que lo usa
const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'CSS', 'getComputedStyle', 'requestAnimationFrame', 'innerWidth', 'innerHeight'])
    globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
const { CE, CC, CS, WC, CM, interfaz } = require(outfile);
const { ESTADO, AREA, RESPONSABLE, PLAZO, HORAS, PASO, CLIENTE, HOY, YO } = CC;

// el día del catálogo: jueves 26-nov-2026
assert.equal(HOY, '2026-11-26');
assert.equal(CE.hoy(), HOY);

// ── 1. cómo se lee un valor ──
assert.match(CE.valorHtml(ESTADO, 'en curso'), /senal tono-trabajando.*en curso$/, 'una lista: su señal y su nombre');
assert.equal(CE.valorTexto(ESTADO, 'activo'), 'en curso', 'un sinónimo se lee como el suyo');
assert.match(CE.valorHtml(ESTADO, 'revisión'), /^<span class="tono-atencion" title="«revisión» no es uno de sus valores/, 'fuera de la lista: tal cual, en el de cuidado');
assert.ok(!CE.valorHtml(ESTADO, 'en curso', { celda: true }).includes('senal'), 'en una celda, sin su círculo (la fila lo lleva)');
assert.match(CE.valorHtml(AREA, 'personal'), /campo-senal tono-exito"><span class="i">/, 'con un ícono, en su color');
assert.equal(CE.valorTexto(RESPONSABLE, 'carla'), 'Carla', 'una persona, por su nombre');
assert.equal(CE.valorHtml(RESPONSABLE, ''), '<span class="campo-vacio">sin responsable</span>', 'sin valor: lo que dice vacío, tenue');
assert.equal(CE.valorTexto(PLAZO, '2026-12-04'), 'vie 4 dic · en 8d');
assert.equal(CE.relativa('2026-11-20').tono, 'peligro', 'vencida, en el de peligro');
assert.equal(CE.relativa('2026-11-27').texto, 'mañana');
assert.equal(CE.fechaCorta('2027-01-15'), 'vie 15 ene 2027', 'otro año, con el año');
assert.match(CE.valorHtml(PLAZO, '2026-12-04', { celda: true }), /^<span title="en 8d">4 dic<\/span>$/, 'en una celda, la fecha sola; lo relativo, en su globo');
assert.equal(CE.valorTexto(HORAS, '12'), '12 h', 'un número, con su unidad');

// ── 2. lo escrito leído como fecha (desde el jueves 26-nov) ──
const f = t => { const r = CE.leerFecha(t, HOY); return r.valor ?? `✗ ${r.problema}`; };
assert.equal(f('3 dic'), '2026-12-03');
assert.equal(f('3 de diciembre'), '2026-12-03');
assert.equal(f('3/12'), '2026-12-03');
assert.equal(f('2026-12-03'), '2026-12-03');
assert.equal(f('20 nov'), '2027-11-20', 'un día y mes que ya pasó: el del año que viene');
assert.equal(f('vie'), '2026-11-27');
assert.equal(f('jueves'), '2026-12-03', 'el mismo día de la semana: el de la próxima');
assert.equal(f('+2d'), '2026-11-28');
assert.equal(f('+1s'), '2026-12-03');
assert.equal(f('hoy'), HOY);
assert.equal(f('mañana'), '2026-11-27');
assert.match(f('31 nov'), /^✗ el 31 de nov no existe/);
assert.match(f('2026-02-30'), /^✗ 2026-02-30 no existe/);
assert.match(f('pronto'), /^✗ no entiendo «pronto»: escribe 3 dic/);

// las rápidas: sin repetir día (el viernes es mañana; fin de mes, el lunes)
const rapidas = CE.rapidasFecha(HOY);
assert.deepEqual(rapidas.map(r => r.nombre), ['hoy', 'mañana', 'el lunes', 'en una semana']);
assert.equal(new Set(rapidas.map(r => r.valor)).size, rapidas.length);

// el editor de una fecha: sin escribir, las rápidas (la de ahora, marcada) y quitar; escribiendo, lo leído primero
{
    const sin = CE.opcionesFecha(PLAZO, '2026-11-27', '', HOY);
    assert.ok(sin.opciones.find(o => o.label === 'mañana').marcada, 'la de ahora, marcada');
    assert.equal(sin.opciones.at(-1).label, 'quitar', '«quitar» al último');
    assert.ok(sin.opciones.at(-2).separador);
    const escrita = CE.opcionesFecha(PLAZO, '2026-12-04', '9 dic', HOY);
    assert.equal(escrita.opciones[0].valor, '2026-12-09');
    assert.equal(escrita.opciones[0].label, 'mié 9 dic');
    assert.equal(escrita.opciones[0].description, 'en 13d');
    assert.ok(!escrita.opciones.some(o => o.label === 'quitar'), 'escribiendo, sin quitar');
    assert.deepEqual(CE.opcionesFecha(PLAZO, '', 'man', HOY).opciones.map(o => o.label), ['mañana'], 'una rápida por su nombre');
    const mala = CE.opcionesFecha(PLAZO, '', '31 nov', HOY);
    assert.equal(mala.opciones.length, 0);
    assert.match(mala.problema, /no existe/);
    assert.ok(!CE.opcionesFecha({ ...PLAZO, vacio: undefined }, '2026-12-04', '', HOY).opciones.some(o => o.label === 'quitar'), 'obligatoria: sin quitar');
}

// ── 3. lo que ofrece una lista o una persona ──
{
    const ops = CE.opcionesEditor(ESTADO, 'activo');
    assert.equal(ops.filter(o => o.marcada).map(o => o.valor).join(), 'en curso', 'un sinónimo marca el suyo');
    assert.ok(ops.every(o => o.senal || o.separador), 'cada estado con su círculo');
    assert.ok(!ops.some(o => o.color), 'un círculo ya lleva su color: el nombre, no');
    assert.ok(!ops.some(o => o.label === 'quitar'), 'un estado no se quita: es obligatorio');
    const fuera = CE.opcionesEditor(ESTADO, 'revisión');
    assert.deepEqual([fuera[0].label, fuera[0].marcada, fuera[0].apagada], ['revisión', true, true], 'uno fuera de la lista: arriba, marcado y apagado');
    assert.equal(CE.opcionesEditor(AREA, 'personal').find(o => o.valor === 'personal').color, 'verde', 'un ícono, en su color');
    const pers = CE.opcionesEditor(RESPONSABLE, 'carla', { yo: YO });
    assert.equal(pers[0].label, 'Ana (tú)', 'quien mira, primero');
    assert.ok(pers.find(o => o.valor === 'carla').marcada);
    assert.deepEqual([pers.at(-1).label, pers.at(-1).valor, pers.at(-1).color, pers.at(-1).description], ['quitar', '', 'rojo', 'queda sin responsable']);
    assert.ok(!CE.opcionesEditor(RESPONSABLE, '', { yo: YO }).some(o => o.label === 'quitar'), 'sin valor, nada que quitar');
}

// ── 4. lo escrito en un texto o un número ──
const v = (c, t) => { const r = CE.validar(c, t); return r.valor ?? `✗ ${r.problema}`; };
assert.equal(v(HORAS, '12,5'), '12.5', 'con coma decimal');
assert.equal(v(HORAS, ' 14 '), '14');
assert.equal(v(HORAS, '500'), '✗ horas: no más de 400 h');
assert.equal(v(HORAS, '-1'), '✗ horas: no menos de 0 h');
assert.equal(v(HORAS, 'doce'), '✗ «doce» no es un número');
assert.equal(v({ ...HORAS, entero: true }, '1.5'), '✗ horas va sin decimales');
assert.equal(v(HORAS, ''), '✗ horas no puede quedar vacío', 'sin vacío, obligatorio');
assert.equal(v(PASO, ''), '', 'con vacío, se puede dejar sin nada');
assert.equal(v(PASO, 'x'.repeat(81)), '✗ próximo paso: hasta 80 letras (lleva 81)');

// ── 5. el teclado en una tabla (4 filas, 3 celdas que se cambian) ──
const t = (fila, celda, tecla) => CE.teclaTabla({ fila, celda }, tecla, 4, 3);
assert.deepEqual(t(0, null, 'ArrowDown'), { pos: { fila: 1, celda: null } });
assert.deepEqual(t(3, null, 'ArrowDown'), { pos: { fila: 3, celda: null } }, 'no pasa de la última');
assert.deepEqual(t(2, 1, 'ArrowUp'), { pos: { fila: 1, celda: 1 } }, 'la celda se queda al cambiar de fila');
assert.deepEqual(t(2, null, 'Home'), { pos: { fila: 0, celda: null } });
assert.deepEqual(t(0, null, 'End'), { pos: { fila: 3, celda: null } });
assert.deepEqual(t(0, null, 'ArrowRight'), { pos: { fila: 0, celda: 0 } }, '→ entra a sus celdas');
assert.deepEqual(t(0, 2, 'ArrowRight'), { pos: { fila: 0, celda: 2 } });
assert.deepEqual(t(0, 0, 'ArrowLeft'), { pos: { fila: 0, celda: null } }, '← desde la primera, sale');
assert.equal(t(0, null, 'ArrowLeft'), null);
assert.deepEqual(t(1, null, 'Enter'), { pos: { fila: 1, celda: null }, hacer: 'abrir' }, '⏎ sin celda abre la fila');
assert.deepEqual(t(1, 2, 'Enter'), { pos: { fila: 1, celda: 2 }, hacer: 'editar' });
assert.deepEqual(t(1, 2, ' '), { pos: { fila: 1, celda: 2 }, hacer: 'editar' });
assert.equal(t(1, null, ' '), null, 'espacio sin celda sigue de largo');
assert.deepEqual(t(1, 2, 'Escape'), { pos: { fila: 1, celda: null }, hacer: 'soltar' });
for (const letra of ['e', 'r', 'p', 'j', 'k']) assert.equal(t(1, 0, letra), null, `«${letra}» es del dashboard`);

// ── 6. las dos formas, en HTML ──
{
    const fila = CE.campoFila({ campo: ESTADO, valor: 'en curso', de: 'iniciativa:faro' });
    assert.match(fila, /^<div class="campo tipo-lista" tabindex="0" role="button" data-accion="campo-editar" data-campo="estado" data-de="iniciativa:faro" data-valor="\[&quot;iniciativa:faro&quot;,&quot;estado&quot;\]" aria-haspopup="listbox" title="estado: clic o ⏎ para elegir otro">/);
    assert.match(fila, /<span class="campo-etiqueta">estado<\/span><span class="campo-valor"><span class="campo-texto">.*en curso<\/span><\/span><span class="campo-fin campo-pista">/);
    assert.match(CE.campoFila({ campo: HORAS, valor: '12' }), /campo-pista"><span class="i">/, 'un número: la pista es otra (✎)');
    assert.notEqual(/campo-pista"><span class="i">(.)/.exec(CE.campoFila({ campo: HORAS, valor: '12' }))[1], /campo-pista"><span class="i">(.)/.exec(fila)[1]);
    const solo = CE.campoFila({ campo: CLIENTE, valor: 'Alero' });
    assert.ok(solo.includes('aria-readonly="true"') && !solo.includes('data-accion') && !solo.includes('tabindex'), 'solo lectura: sin clic ni foco');
    assert.match(solo, /campo-candado" title="lo dice su carpeta/, 'el candado dice por qué');
    assert.match(CE.campoFila({ campo: ESTADO, valor: 'en pausa', estado: 'guardando' }), /class="campo tipo-lista guardando".*circulo tam-chico mov-gira/);
    const guardado = CE.campoFila({ campo: ESTADO, valor: 'en pausa', estado: 'guardado', cambio: { antes: 'en curso', ahora: 'en pausa' } });
    assert.match(guardado, /campo-hecho tono-exito/);
    assert.match(guardado, /<div class="campo-linea" role="status" data-campo="estado" title="estado: en curso → en pausa">cambiado · <a data-accion="campo-deshacer" data-campo="estado" title="vuelve a «en curso» \(⌘Z\)">deshacer<\/a><\/div>/);
    const falla = CE.campoFila({ campo: ESTADO, valor: 'en curso', estado: 'error', cambio: { antes: 'en curso', ahora: 'en pausa', falla: 'telar no contestó' } });
    assert.match(falla, /campo-linea tono-peligro" role="alert".*no se guardó: telar no contestó · <a data-accion="campo-reintentar"/);
    const definitiva = CE.lineaCambio(ESTADO, { antes: 'en curso', ahora: 'en pausa', falla: 'esa ya está', definitiva: true });
    assert.ok(/no se guardó: esa ya está<\/div>$/.test(definitiva), 'lo que se repetiría no ofrece reintentar');
    const choque = CE.lineaCambio(ESTADO, { antes: 'en curso', ahora: 'en pausa', choque: { valor: 'terminada', quien: 'Bruno', cuando: 'hace 2 min' } });
    assert.match(choque, /estado cambió mientras lo mirabas: ahora dice «terminada» \(Bruno, hace 2 min\) · <a data-accion="campo-mio"[^>]*>poner «en pausa»<\/a> · <a data-accion="campo-suyo"/);
    assert.match(CE.lineaCambio(ESTADO, { antes: 'en curso', ahora: 'en pausa', deshecho: true }), /deshecho: estado vuelve a «en curso»/);
    assert.match(CE.lineaCambio(RESPONSABLE, { antes: 'ana', ahora: '' }, { titulo: 'Faro' }), /Faro · responsable: sin responsable · <a data-accion="campo-deshacer"/, 'al pie de una tabla: de quién y qué');
    const escribiendo = CE.campoFila({ campo: HORAS, valor: '12', estado: 'editando', escrito: '500', problema: 'horas: no más de 400 h' });
    assert.match(escribiendo, /<input class="campo-input" value="500" size="4" inputmode="decimal" aria-label="horas" spellcheck="false"><span class="campo-unidad">h<\/span>/);
    assert.match(escribiendo, /<div class="campo-problema tono-peligro" role="alert">horas: no más de 400 h<\/div>/);
    assert.ok(CE.campoFila({ campo: ESTADO, valor: 'en curso', estado: 'editando' }).includes('aria-expanded="true"'), 'una lista abierta lo dice');
    assert.ok(!CE.campoFila({ campo: ESTADO, valor: '<b>' }).includes('<b>'), 'lo escrito se escapa');

    const celda = CE.campoCelda({ campo: RESPONSABLE, valor: 'ana', elegida: true, de: 'iniciativa:faro' });
    assert.match(celda, /^<span class="celda col-responsable tipo-persona editable elegida" role="gridcell" aria-selected="true" data-accion="campo-editar" data-campo="responsable"/);
    assert.ok(!celda.includes('campo-fin'), 'quieta, sin marca: la línea de abajo dice que se cambia');
    assert.match(CE.campoCelda({ campo: ESTADO, valor: 'en pausa', estado: 'guardado' }), /campo-hecho/);
    const soloCelda = CE.campoCelda({ campo: { ...PLAZO, soloLectura: 'lo manda el PMO' }, valor: '2027-01-15' });
    assert.ok(soloCelda.includes('solo-lectura') && !soloCelda.includes('data-accion') && soloCelda.includes('campo-candado'));

    // el ancho de una columna sale de la declaración (su valor más largo posible), no de lo que hay
    assert.equal(CE.anchoColumna(ESTADO), 'en preparación'.length);
    assert.equal(CE.anchoColumna(RESPONSABLE), 'sin responsable'.length);
    assert.equal(CE.anchoColumna(PLAZO), '15 ene 2027'.length);
}

// ── 7. su CSS: solo tokens, sin esquinas, una letra; el foco con :focus, como los botones ──
{
    const sin = f => readFileSync(path.join(aqui, '..', 'media', 'css', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const css = sin('campo.css');
    assert.ok(!/border-radius/.test(css), 'sin esquinas redondeadas');
    assert.ok(!/font-size|font-weight/.test(css), 'nunca otro tamaño ni otro peso de letra');
    assert.ok(!/#[0-9a-f]{3,8}\b|rgb\(/i.test(css), 'solo tokens, ningún color a mano');
    assert.ok(!/:focus-visible/.test(css) && /:focus/.test(css), 'el foco con :focus (se ve también con el mouse)');
    for (const t of css.match(/var\(--campo-[a-z-]+\)/g)) assert.ok(sin('tokens.css').includes(`${t.slice(4, -1)}:`), `${t}, en tokens.css`);
    assert.ok(readFileSync(path.join(aqui, '..', 'scripts', 'navegador.mjs'), 'utf8').includes("'campo'"), 'campo.css entra en marco.css');
}

// ── 8. el catálogo: cada pestaña se arma, y el catastro dice todo de cada caso ──
{
    const celda = (c, html) => `<div class="muestra" data-tema="${c}">${html}</div>`;
    for (const s of [CC.seccionEstados(['telar'], celda, '', ''), CC.seccionEditores(['telar'], celda, '', ''), CC.seccionTeclado(), CC.seccionDeclaracion(), CC.seccionDonde()])
        assert.ok(s.startsWith('<section class="cat-ce">') && s.length > 500);
    assert.ok(CC.CATASTRO.length >= 12 && CC.CATASTRO.every(x => x.que && x.donde && x.gesto && x.escribe && x.deshacer && x.pasa));
    assert.ok(CC.TECLAS.flatMap(g => g.teclas).every(([k]) => !/^[a-z]$/.test(k)), 'ninguna letra suelta en el teclado');
    // el menú quieto: la de ahora con ✓
    assert.match(CC.menuDeMuestra('estado de Faro', 'estados', CE.opcionesEditor(ESTADO, 'en curso')), /<span class="item-titulo">en curso<\/span>.*<span class="item-meta tono-acento" title="la de ahora">/);
}

// ── 9. el menú de la casa: la de ahora con ✓, abre en ella; el filtro dice en qué se busca ──
const esperar = (ms = 0) => new Promise(r => setTimeout(r, ms));
const filas = () => [...document.querySelectorAll('.m-lista .item')];
const tecla = (k) => document.querySelector('input.buscar').dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
{
    const ops = CE.opcionesEditor(ESTADO, 'en pausa');
    const elegida = interfaz.menu(ops, { x: 10, y: 10 }, { titulo: 'estado de Faro', placeholder: 'estados' });
    await esperar();
    assert.equal(document.querySelector('input.buscar').getAttribute('aria-label'), 'estados', 'en qué se busca');
    const marcadas = filas().filter(f => f.querySelector('.item-meta.tono-acento'));
    assert.equal(marcadas.length, 1);
    assert.match(marcadas[0].textContent, /en pausa/);
    assert.ok(marcadas[0].classList.contains('activa'), 'abre en la de ahora');
    tecla('ArrowDown');
    tecla('Enter');
    assert.equal(ops[await elegida].valor, 'terminada', '↓ parte de la de ahora');
    // sin marcada, como siempre: la primera, y «acciones»
    const otra = interfaz.menu([{ label: 'abrir' }, { label: 'cerrar' }], { x: 10, y: 10 });
    await esperar();
    assert.equal(document.querySelector('input.buscar').getAttribute('aria-label'), 'acciones');
    assert.ok(filas()[0].classList.contains('activa') && !document.querySelector('.m-lista .item-meta'));
    tecla('Escape');
    assert.equal(await otra, undefined);
    // en el del centro (ui.menu sin dónde: una tecla, un comando), lo mismo
    const centro = interfaz.elegir(CE.opcionesEditor(RESPONSABLE, 'carla', { yo: YO }), { titulo: 'responsable', placeholder: 'personas' });
    await esperar();
    const enCentro = [...document.querySelectorAll('.e-lista .item')];
    assert.equal(enCentro.filter(f => f.querySelector('.item-meta.tono-acento')).length, 1, 'la ✓, también al centro');
    assert.ok(enCentro.find(f => f.classList.contains('activa')).textContent.includes('Carla'), 'y abre en ella');
    // ⎋ lo atiende el <dialog> (su `cancel`), que happy-dom no lanza con una tecla: se cierra a mano
    document.querySelector('dialog').close();
    assert.equal(await centro, undefined);
    assert.ok(!document.querySelector('dialog'), 'sin ventanas abiertas');
}

// ── 10. la pestaña viva: elegir guarda (de mentira), con ✓ y «cambiado · deshacer»; deshacer vuelve ──
{
    const raiz = document.createElement('div');
    document.body.appendChild(raiz);
    raiz.innerHTML = CC.seccionProbar(html => `<div class="muestra">${html}</div>`, false, () => {});
    CC.montar();
    const clic = el => { const e = new w.MouseEvent('click', { bubbles: true }); CC.atender(el, () => {}); return e; };
    const campo = k => document.querySelector(`#cat-ce-vivo .campo[data-campo="${k}"]`);
    clic(campo('estado'));
    await esperar(10);
    assert.ok(campo('estado').classList.contains('editando'), 'el campo queda elegido mientras el menú está abierto');
    assert.ok(document.querySelector('dialog .m-lista'), 'el menú de la casa, abierto');
    tecla('ArrowDown');
    tecla('Enter');
    await esperar(10);
    assert.ok(campo('estado').classList.contains('guardando'), 'guardando: ya dice lo nuevo');
    assert.match(campo('estado').textContent, /en pausa/);
    await esperar(750);
    assert.ok(campo('estado').classList.contains('guardado'));
    assert.match(campo('estado').querySelector('.campo-linea').textContent, /cambiado · deshacer/, 'la línea, bajo el campo (se cambió en el detalle)');
    assert.ok(!document.querySelector('#cat-ce-vivo .campo-linea.al-pie'), 'y no al pie de la tabla');
    assert.match(document.querySelector('#cat-ce-vivo .cat-ce-fila[data-obj="faro"] .col-estado').textContent, /en pausa/, 'la tabla, al día');
    clic(document.querySelector('#cat-ce-vivo [data-accion="campo-deshacer"]'));
    assert.match(campo('estado').textContent, /en curso/, 'deshacer vuelve a lo de antes');
    assert.match(campo('estado').querySelector('.campo-linea').textContent, /deshecho/);
    // un número, aquí mismo: lo que no sirve no se guarda y dice por qué
    clic(campo('horas'));
    const input = document.querySelector('#cat-ce-vivo .campo-input');
    assert.ok(input, 'el número, en su lugar');
    input.value = '500';
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
    input.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    assert.match(document.querySelector('#cat-ce-vivo .campo-problema').textContent, /no más de 400 h/);
    const otra = document.querySelector('#cat-ce-vivo .campo-input');
    otra.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert.ok(!document.querySelector('#cat-ce-vivo .campo-input'), '⎋ deja lo de antes');
    assert.match(campo('horas').textContent, /12 h/);
    // uno de solo lectura no abre nada: dice por qué (en el teléfono no hay globo)
    const dijo = [];
    CC.atender(document.querySelector('#cat-ce-vivo .campo[data-campo="cliente"]'), x => dijo.push(x));
    assert.deepEqual(dijo, ['cliente: lo dice su carpeta (clientes/alero/…): se cambia moviéndola']);
    assert.ok(!document.querySelector('dialog .m-lista'), 'y no abre ningún editor');
}

// ── 10b. una lista abierta (el área de un proyecto): lo que ya se usa, o uno nuevo, ofrecido aparte ──
{
    const c = CE.desdeEditable('area', { tipo: 'lista', nombre: 'área', vacio: 'sin área', abierta: true, largo: 12, valores: [{ valor: 'Taller' }, { valor: 'Jardín' }] });
    assert.ok(c.abierta);
    const de = (q, v = '') => CE.opcionesAbierta(c, v, q).opciones.filter(x => !x.separador).map(x => x.label);
    assert.deepEqual(de(''), ['Taller', 'Jardín', 'otro valor…']);
    assert.ok(CE.opcionesAbierta(c, '').opciones.every(x => !x.marcada), 'sin valor, ninguna es la de ahora');
    assert.deepEqual(de('', 'Taller'), ['Taller', 'Jardín', 'quitar', 'otro valor…']);
    assert.deepEqual(de('jardin'), ['Jardín'], 'una que ya está, sin tildes, no se ofrece como nueva');
    assert.deepEqual(de('ta'), ['Taller', 'ta'], 'lo que calza primero: ⏎ no crea una por accidente');
    assert.deepEqual(de('  Mar   adentro '), ['Mar adentro']);
    assert.match(CE.opcionesAbierta(c, '', 'un nombre demasiado largo').problema, /hasta 12 letras/);
    assert.equal(CE.valorHtml(c, 'Otra'), 'Otra', 'una que no está en la lista no es un problema');
    assert.match(CE.valorHtml({ ...c, abierta: undefined }, 'Otra'), /tono-atencion/, 'en una cerrada, sí');
}

// ── 11. el campo de verdad (web/campos.ts): una superficie, un telar de mentira, guardar, deshacer, el choque, ⌘Z ──
{
    const DIR = 'proyecto:ini/faro';
    const obj = {
        direccion: DIR, titulo: 'Faro', version: 'v1',
        editables: {
            estado: { tipo: 'lista', nombre: 'estado', plural: 'estados', en: '{frontmatter:estado}', valor: 'activo', sinonimos: { activo: 'en curso' },
                valores: [{ valor: 'idea', clase: 'idea' }, { valor: 'en curso', clase: 'curso' }, { valor: 'en pausa', clase: 'pausa' }, { valor: 'terminada', clase: 'terminada' }] },
            responsable: { tipo: 'persona', nombre: 'responsable', vacio: 'sin responsable', valor: 'Ana', yo: 'Ana', valores: [{ valor: 'Ana' }, { valor: 'Bruno' }] },
            horas: { tipo: 'numero', nombre: 'horas', min: 0, max: 400, unidad: 'h', valor: '12' },
            cliente: { tipo: 'texto', nombre: 'cliente', valor: 'Alero', solo_lectura: 'sale de su carpeta: se ve, no se cambia' },
        },
    };
    const raiz = document.createElement('div');
    raiz.id = 'sup';
    document.body.appendChild(raiz);
    const pintados = [];
    const sup = {
        objeto: d => (d === DIR ? obj : undefined),
        poner: (d, c, v, ver) => { obj.editables[c].valor = v; if (ver) obj.version = ver; },
        repintar: o => { pintados.push(o.lista); raiz.innerHTML = WC.detalle(DIR, ['estado', 'responsable', 'horas', 'cliente'])
            + `<div id="fila">${WC.celda(DIR, 'estado')}${WC.celda(DIR, 'cliente')}</div><div id="pie">${WC.linea('celda')}</div>`; },
    };
    const pedidos = [];
    let proxima = null;
    const guardar = async (d, c, v, ver) => {
        pedidos.push([c, v, ver]);
        await esperar(5);
        if (proxima) { const r = proxima; proxima = null; return r; }
        const antes = obj.editables[c].valor === v ? '' : 'previo';
        return { datos: { direccion: d, campo: c, valor: v, antes: pedidos.length === 1 ? 'activo' : antes, version: `v${pedidos.length + 1}`, cambio: true, deshecho: false, subir: true, espera: 10, archivo: 'ini/faro/README.md' } };
    };
    const dichos = [];
    let junto = null;
    WC.usar(sup, { guardar, avisar: x => dichos.push(x), menu: (c, v, j, ...r) => { junto = j; return CM.elegirValor(c, v, j, ...r); } });
    sup.repintar({ lista: false });
    const campo = k => raiz.querySelector(`.campo[data-campo="${k}"]`);
    const clic = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
    const teclaEn = (el, key, extra = {}) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra }));

    assert.equal(campo('estado').dataset.valor, JSON.stringify([DIR, 'estado']), 'lo que lleva el clic');
    assert.match(campo('estado').textContent, /en curso/, 'un sinónimo se ve como el suyo');
    // un clic abre el menú de la casa junto al valor, con la de ahora marcada; elegir guarda al tiro
    let llego = false;
    raiz.addEventListener('click', () => { llego = true; });
    clic(campo('estado'));
    assert.ok(!llego, 'el clic de un campo no sigue a la página (el dashboard lo tomaría por suyo)');
    await esperar(10);
    assert.ok(document.querySelector('dialog .m-lista'), 'el menú, abierto');
    assert.ok(campo('estado').classList.contains('editando'));
    assert.match(document.querySelector('dialog .m-lista .activa').textContent, /en curso/, 'abre en la de ahora');
    tecla('ArrowDown');
    tecla('Enter');
    await esperar(1);
    assert.ok(campo('estado').classList.contains('guardando'), 'ya dice lo nuevo, girando');
    assert.match(campo('estado').textContent, /en pausa/);
    await esperar(20);
    assert.deepEqual(pedidos[0], ['estado', 'en pausa', 'v1'], 'con la versión que se leyó');
    assert.ok(campo('estado').classList.contains('guardado'));
    assert.match(campo('estado').querySelector('.campo-linea').textContent, /cambiado · deshacer/, 'la línea bajo el campo');
    assert.equal(obj.version, 'v2');
    // ⌘Z deshace mientras la línea se ve
    teclaEn(document.body, 'z', { metaKey: true });
    await esperar(20);
    assert.deepEqual(pedidos[1], ['estado', 'activo', 'v2'], 'deshacer escribe lo de antes, con la versión nueva');
    assert.match(campo('estado').querySelector('.campo-linea').textContent, /deshecho: estado vuelve a «en curso»/);
    // otro lo cambió (409): se ve lo suyo, y las dos salidas; «poner el mío» va con la versión nueva
    proxima = { error: 'cambió', estado: 409, cuerpo: { valor: 'terminada', version: 'v9', quien: 'Bruno, hace 2 minutos' } };
    await WC.guardar(DIR, 'estado', 'idea', 'fila');
    const linea = campo('estado').querySelector('.campo-linea');
    assert.match(linea.textContent, /cambió mientras lo mirabas: ahora dice «terminada» \(Bruno, hace 2 minutos\)/);
    assert.match(campo('estado').textContent, /terminada/, 'se ve lo suyo: nada se pisó');
    clic(linea.querySelector('[data-accion="campo-mio"]'));
    await esperar(20);
    assert.deepEqual(pedidos.at(-1), ['estado', 'idea', 'v9']);
    // no se guardó: vuelve a lo de antes, con el porqué y, si pudo ser pasajero, reintentar
    proxima = { error: 'telar no contestó' };
    await WC.guardar(DIR, 'estado', 'en pausa', 'fila');
    assert.match(campo('estado').textContent, /idea/);
    assert.match(campo('estado').querySelector('.campo-linea').textContent, /no se guardó: telar no contestó · reintentar/);
    // en un repositorio de equipo: guardado, y se dice que sube con la sincronización
    proxima = { datos: { direccion: DIR, campo: 'estado', valor: 'en pausa', antes: 'idea', version: 'v20', cambio: true, deshecho: false, subir: false, espera: 10, archivo: '' } };
    await WC.guardar(DIR, 'estado', 'en pausa', 'fila');
    assert.match(campo('estado').querySelector('.campo-linea').textContent, /guardado solo en esta máquina · se sube con la próxima sincronización · deshacer/);
    // desde una lista: la línea al pie, con el nombre del objeto
    await WC.guardar(DIR, 'estado', 'terminada', 'celda');
    assert.ok(!campo('estado').querySelector('.campo-linea'), 'no bajo el campo');
    assert.match(raiz.querySelector('#pie .campo-linea.al-pie').textContent, /Faro · estado: terminada · deshacer/);
    // un campo que manda afuera (`al_cambiar`): lo que dijo su fuente al tomarlo, en la línea
    proxima = { datos: { direccion: DIR, campo: 'estado', valor: 'en pausa', antes: 'terminada', version: 'v21', cambio: true, deshecho: false, subir: true, espera: 10, archivo: '', orden: 'en el CRM (deal 7)' } };
    await WC.guardar(DIR, 'estado', 'en pausa', 'celda');
    assert.match(raiz.querySelector('#pie .campo-linea.al-pie').textContent, /Faro · estado: en pausa · en el CRM \(deal 7\) · deshacer/);
    await WC.guardar(DIR, 'estado', 'terminada', 'celda');
    assert.match(raiz.querySelector('#pie .campo-linea.al-pie').textContent, /Faro · estado: terminada · deshacer/, 'sin orden, como siempre');
    // la celda de una fila: un clic abre el mismo editor junto a ella, y la línea va al pie
    const celdaEstado = () => raiz.querySelector('#fila .celda[data-campo="estado"]');
    assert.equal(celdaEstado().dataset.valor, JSON.stringify([DIR, 'estado']));
    assert.equal(WC.celda(DIR, 'nada'), '', 'un campo que no tiene: nada');
    assert.match(WC.celda(DIR, 'estado', { html: '<b>x</b>' }), /<span class="campo-texto"><b>x<\/b><\/span>/, 'lo que se ve en vez del valor');
    clic(celdaEstado());
    await esperar(10);
    assert.ok(celdaEstado().classList.contains('editando'), 'la celda, elegida mientras el menú está abierto');
    assert.equal(junto, celdaEstado(), 'el menú, junto a la celda (no junto al body, abajo a la izquierda)');
    assert.ok(!campo('estado').classList.contains('editando'), 'y no la fila del detalle');
    const k0 = pedidos.length;
    tecla('ArrowUp');
    tecla('Enter');
    await esperar(20);
    assert.equal(pedidos.length, k0 + 1);
    assert.match(raiz.querySelector('#pie .campo-linea.al-pie').textContent, /^Faro · estado: /, 'la línea, al pie');
    // una celda que no se cambia: un clic dice por qué
    clic(raiz.querySelector('#fila .celda[data-campo="cliente"]'));
    assert.equal(dichos.at(-1), 'cliente: sale de su carpeta: se ve, no se cambia');
    dichos.length = 0;
    // un número, aquí mismo: lo que no sirve dice por qué; ⎋ deja lo de antes; ⏎ guarda
    const n = pedidos.length;
    clic(campo('horas'));
    let input = campo('horas').querySelector('.campo-input');
    assert.ok(input && document.activeElement === input, 'el número, en su lugar y con el foco');
    input.value = '500';
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
    teclaEn(input, 'Enter');
    assert.match(campo('horas').querySelector('.campo-problema').textContent, /no más de 400 h/);
    teclaEn(campo('horas').querySelector('.campo-input'), 'Escape');
    assert.ok(!raiz.querySelector('.campo-input'), '⎋ deja lo de antes');
    assert.match(campo('horas').textContent, /12 h/);
    // un clic afuera mientras se escribe también deja lo de antes (no guarda a medias)
    clic(campo('horas'));
    input = campo('horas').querySelector('.campo-input');
    input.value = '20';
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
    document.body.dispatchEvent(new w.PointerEvent('pointerdown', { bubbles: true }));
    assert.ok(!raiz.querySelector('.campo-input'));
    assert.equal(pedidos.length, n, 'sin guardar nada');
    // las letras escritas no son atajos de la página
    clic(campo('horas'));
    input = campo('horas').querySelector('.campo-input');
    let atajo = false;
    const oyente = () => { atajo = true; };
    window.addEventListener('keydown', oyente);
    teclaEn(input, 'e');
    window.removeEventListener('keydown', oyente);
    assert.ok(!atajo, 'la «e» es del campo');
    teclaEn(input, 'ArrowUp');
    assert.equal(input.value, '13', '↑ sube de a uno');
    teclaEn(input, 'Enter');
    await esperar(20);
    assert.deepEqual(pedidos.at(-1).slice(0, 2), ['horas', '13'], '⏎ guarda lo escrito');
    assert.match(campo('horas').textContent, /13 h/);
    // una persona: escribir una que no está la ofrece escrita a mano («otra persona»)
    clic(campo('responsable'));
    await esperar(10);
    assert.match([...document.querySelectorAll('dialog .m-lista .item')].map(x => x.textContent).join(' | '), /Ana \(tú\).*Bruno.*otra persona/);
    const filtro = document.querySelector('dialog input.buscar');
    filtro.value = 'Zoe Pérez';
    filtro.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.match(document.querySelector('dialog .m-lista .activa').textContent, /Zoe Pérez.*otra persona/);
    tecla('Enter');
    await esperar(20);
    assert.deepEqual(pedidos.at(-1).slice(0, 2), ['responsable', 'Zoe Pérez']);
    // el teclado: ↑ ↓ entre los campos; ⏎ abre el editor
    campo('estado').focus();
    teclaEn(campo('estado'), 'ArrowDown');
    assert.equal(document.activeElement, campo('responsable'));
    teclaEn(campo('responsable'), 'Enter');
    await esperar(10);
    assert.ok(document.querySelector('dialog .m-lista'), '⏎ abre su editor');
    tecla('Escape');
    await esperar(5);
    // uno que no se cambia: un clic dice por qué
    clic(campo('cliente'));
    assert.deepEqual(dichos, ['cliente: sale de su carpeta: se ve, no se cambia']);
    assert.ok(!document.querySelector('dialog'));
    WC.usar(null);
    WC.reiniciar();
    raiz.remove();
}

// ── 12. un campo en capas (telar.capas): se ve lo que rige y de dónde sale, se cambia lo dicho a mano, y su conflicto se
//        resuelve de un clic; «actualizar» sale de telar, así que pregunta antes y sin un sí no pide nada ──
{
    const DIR = 'proyecto:negocios/faro';
    const pila = (asignado, propietario = 'Carla') => [{ campo: 'asignado', nombre: 'agenda: asignado a', valor: asignado }, { campo: 'propietario', nombre: 'agenda: propietario', valor: propietario }];
    const con = (mano, asignado, a_proposito) => ({ ...CE.conMano({ mano: '', de: '', origen: '', pila: pila(asignado) }, mano),
        ...(a_proposito === undefined ? {} : { conflicto: { ...pila(asignado)[0], actualiza: 'asignado', a_proposito } }) });
    const obj = { direccion: DIR, titulo: 'Faro', version: 'v1', editables: { responsable: { tipo: 'persona', nombre: 'responsable', vacio: 'sin responsable',
        valor: 'Bruno', capas: con('', 'Bruno'), valores: [{ valor: 'Ana' }, { valor: 'Bruno' }, { valor: 'Carla' }] } } };
    const raiz = document.createElement('div');
    document.body.appendChild(raiz);
    const sup = {
        objeto: d => (d === DIR ? obj : undefined),
        poner: (d, c, v, ver, capas) => { Object.assign(obj.editables[c], { valor: v, capas }); if (ver) obj.version = ver; },
        repintar: () => { raiz.innerHTML = WC.detalle(DIR, ['responsable']) + `<div id="fila">${WC.celda(DIR, 'responsable')}</div><div id="pie">${WC.linea('celda')}</div>`; },
    };
    const guardados = [], resueltos = [], preguntas = [];
    let proxima, si = false;
    const datos = (campo, valor, antes, version, capas, o = {}) => ({ datos: { direccion: DIR, campo, valor, antes, version, cambio: true, deshecho: false, subir: true, espera: 10, archivo: '', capas, ...o } });
    // lo que se pidió y no ha contestado: un clic espera a que conteste, y no un rato
    let enVuelo = Promise.resolve();
    const dar = () => { const x = (async () => { await esperar(5); const r = proxima; proxima = undefined; return r; })(); enVuelo = x; return x; };
    WC.usar(sup, { guardar: (...x) => { guardados.push(x); return dar(); }, resolver: (...x) => { resueltos.push(x); return dar(); },
        confirmar: async (...x) => { preguntas.push(x); return si; }, avisar() {}, menu: (...x) => CM.elegirValor(...x) });
    sup.repintar();
    const campo = () => raiz.querySelector('.campo[data-campo="responsable"]'), celda = () => raiz.querySelector('#fila .celda');
    const salida = k => raiz.querySelector(`.campo-conflicto [data-accion="campo-${k}"]`);
    const clic = async el => { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); await esperar(15); await enVuelo; await esperar(5); };

    // nadie dijo nada a mano: rige la primera capa que dice algo
    assert.equal(campo().querySelector('.campo-valor').textContent, 'Bruno · agenda: asignado a');
    assert.match(campo().title, /a mano: —\nagenda: asignado a: Bruno ← rige\nagenda: propietario: Carla/, 'todas, en su globo');
    assert.ok(!raiz.querySelector('.campo-conflicto') && !celda().querySelector('.campo-fin'));
    // el menú: ninguna es «la de ahora», porque nadie la escribió, y no hay nada que quitar
    await clic(campo());
    assert.ok(!document.querySelector('dialog .m-lista .item-meta'), 'sin ✓');
    assert.ok(!/quitar|seguir a/.test(document.querySelector('dialog .m-lista').textContent));
    tecla('Escape');
    await esperar(5);
    // decir otro a mano: rige ese, y telar dice el conflicto
    proxima = datos('responsable', 'Ana', '', 'v2', con('Ana', 'Bruno', false));
    await WC.guardar(DIR, 'responsable', 'Ana', 'fila');
    assert.deepEqual(guardados[0], [DIR, 'responsable', 'Ana', 'v1']);
    assert.equal(campo().querySelector('.campo-valor').textContent, 'Ana · a mano');
    assert.equal(raiz.querySelector('.campo-conflicto').textContent.trim().replace(/^\S+ /, ''), 'agenda: asignado a dice «Bruno» · actualizar agenda: asignado a · dejar así, a propósito');
    assert.match(campo().querySelector('[data-accion="campo-deshacer"]').title, /vuelve a «agenda: asignado a \(Bruno\)»/, 'deshacer no lo deja vacío');
    assert.ok(celda().querySelector('.campo-fin.tono-atencion') || celda().querySelector('.campo-hecho'), 'la celda lo marca');
    // el menú ofrece volver a seguirla
    await clic(campo());
    assert.match(document.querySelector('dialog .m-lista').textContent, /seguir a agenda: asignado a.*Bruno/);
    tecla('Escape');
    await esperar(5);
    // actualizar pregunta, con lo que hay y lo que queda; sin un sí, no pide nada
    await clic(salida('actualizar'));
    assert.deepEqual(preguntas[0], ['¿Poner «Ana» en agenda: asignado a, de «Faro»?', 'Ahora dice «Bruno». El cambio sale de telar a ese sistema, y no se deshace desde aquí.', 'actualizar']);
    assert.equal(resueltos.length, 0, 'nada salió');
    si = true;
    // la otra fuente no lo toma: se dice, y sus salidas siguen ahí
    proxima = { error: 'la agenda no contestó', estado: 502 };
    await clic(salida('actualizar'));
    assert.deepEqual(resueltos[0], [DIR, 'responsable', { hacer: 'actualizar', mano: 'Ana', capa: 'Bruno', version: 'v2' }]);
    assert.match(campo().querySelector('.campo-linea[role="alert"]').textContent, /agenda: asignado a no se actualizó: la agenda no contestó/);
    assert.ok(salida('actualizar'));
    // dejarlo así: no pregunta (no sale de telar), y ofrece volver a avisar
    proxima = datos('responsable_a_proposito', 'Ana en vez de Bruno', '', 'v3', con('Ana', 'Bruno', true));
    await clic(salida('a-proposito'));
    assert.deepEqual([resueltos[1][2].hacer, preguntas.length], ['a_proposito', 2]);
    assert.equal(raiz.querySelector('.campo-conflicto').textContent, 'a propósito: agenda: asignado a dice «Bruno» · volver a avisar');
    assert.ok(!celda().querySelector('.campo-fin'), 'la celda ya no avisa');
    proxima = datos('responsable_a_proposito', '', 'Ana en vez de Bruno', 'v4', con('Ana', 'Bruno', false));
    await clic(salida('avisar'));
    assert.ok(celda().querySelector('.campo-fin.tono-atencion'));
    // cambió mientras se miraba (409): se ve lo de ahora, y no se hizo nada
    proxima = { error: 'responsable cambió desde que lo miraste', estado: 409, cuerpo: { version: 'v5', capas: con('Ana', 'Carla', false) } };
    await clic(salida('actualizar'));
    assert.match(raiz.querySelector('.campo-conflicto').textContent, /dice «Carla»/);
    assert.match(campo().querySelector('.campo-linea[role="alert"]').textContent, /cambió desde que lo miraste/);
    // y lo toma: lo dice, con lo que contestó, y no ofrece deshacer (⌘Z tampoco)
    proxima = datos('asignado', 'Ana', 'Carla', 'v6', con('Ana', 'Ana'), { orden: 'negocio 7' });
    await clic(salida('actualizar'));
    assert.equal(resueltos.at(-1)[2].version, 'v5');
    assert.equal(campo().querySelector('.campo-linea').textContent, 'agenda: asignado a ahora dice «Ana» · negocio 7');
    assert.ok(!raiz.querySelector('.campo-conflicto') && !raiz.querySelector('[data-accion="campo-deshacer"]'));
    assert.equal(await WC.deshacer(), false);
    // no se guardó: vuelve lo de antes, con sus capas
    proxima = { error: 'telar no contestó' };
    await WC.guardar(DIR, 'responsable', '', 'fila');
    assert.equal(campo().querySelector('.campo-valor').textContent, 'Ana · a mano');
    // sin una capa que se pueda actualizar, solo dejarlo así
    assert.ok(!CE.campoFila({ campo: RESPONSABLE, valor: 'Ana', capas: { ...con('Ana', 'Bruno', false), conflicto: { ...pila('Bruno')[0], actualiza: '', a_proposito: false } } }).includes('campo-actualizar'));
    WC.usar(null);
    WC.reiniciar();
    raiz.remove();
}

// ── lo que no subió de un campo cambiado: la franja lo dice, con ver y ✓ visto ──
{
    const abiertos = [], vistos = [];
    const xs = CS.avisosDeSubidas([{ archivo: '/casa/iniciativas/faro/README.md', relativa: 'iniciativas/faro/README.md', estado: 'choque',
        detalle: 'el rebase chocó en iniciativas/faro/README.md', cuando: '2026-11-26T10:00:00' }], r => abiertos.push(r), a => vistos.push(a));
    assert.equal(xs.length, 1);
    assert.equal(xs[0].clave, 'campos:/casa/iniciativas/faro/README.md');
    assert.equal(xs[0].texto, 'no subió: iniciativas/faro/README.md choca con lo de arriba');
    assert.equal(xs[0].nivel, 'falla');
    xs[0].ir.hacer();
    assert.deepEqual(xs[0].datos.map(d => d.texto), ['el rebase chocó en iniciativas/faro/README.md', 'commiteado en esta máquina']);
    assert.deepEqual(xs[0].acciones.map(x => x.id), ['visto'], 'sin un atajo que sincronice, no se ofrece');
    xs[0].acciones[0].hacer();
    assert.deepEqual([abiertos, vistos], [['/casa/iniciativas/faro/README.md'], ['/casa/iniciativas/faro/README.md']]);
    let sincronizo = 0;
    const [con] = CS.avisosDeSubidas([{ archivo: '/a', relativa: 'a', estado: 'choque', detalle: '', cuando: '' }], () => {}, () => {}, { nombre: '⟳ sincronizar', hacer: () => { sincronizo++; } });
    assert.deepEqual(con.acciones.map(x => [x.id, x.texto]), [['sincronizar', 'sincronizar'], ['visto', 'visto']]);
    con.acciones[0].hacer();
    assert.equal(sincronizo, 1);
    assert.deepEqual(CS.avisosDeSubidas([], () => {}), []);
}

// ── una referencia (un programa, telar.programas): una lista con las unidades a que apunta; se ve su nombre ──
{
    const prog = CE.desdeEditable('programa', { tipo: 'referencia', nombre: 'programa', vacio: 'sin programa', plural: 'programas',
        valores: [{ valor: 'huerta', nombre: 'Huerta comunitaria' }, { valor: 'invierno', nombre: 'Plan de invierno' }],
        sinonimos: { 'iniciativas/huerta': 'huerta' } });
    assert.equal(prog.tipo, 'lista', 'se elige como una lista');
    assert.equal(CE.valorTexto(prog, 'huerta'), 'Huerta comunitaria', 'se ve su nombre, se guarda su clave');
    assert.equal(CE.valorTexto(prog, 'iniciativas/huerta'), 'Huerta comunitaria', 'su ruta, por su sinónimo');
    assert.equal(CE.valorHtml(prog, ''), '<span class="campo-vacio">sin programa</span>');
    assert.match(CE.valorHtml(prog, 'otoño'), /tono-atencion/, 'uno que no es un programa, tal cual y marcado');
    assert.equal(CE.anchoColumna(prog), CE.anchoColumna({ ...prog, tipo: 'lista' }));
}

console.log('campos: ok');
process.exit(0);
