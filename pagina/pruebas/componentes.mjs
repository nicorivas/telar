// Prueba del ítem (src/componentes/item.ts): sus tres secciones, que una ranura vacía ocupa su lugar, que lo escrito se
// escapa, y dónde va cada acción (las fijas, y las que aparecen al pasar el mouse con el ⋯ al último). Y que la gramática
// visual (componentes/gramatica.ts) se sostiene. Y la urgencia (vistas/dashboard/urgencia.ts), Táctica (componentes/tactica.ts, vistas/dashboard/tactica.ts), el
// prototipo de los modos y los mundos (componentes/modos-mundos.ts, componentes/todo.ts) y las iniciativas de la
// pantalla de proyectos (vistas/dashboard/iniciativas.ts). Corre en Node, sin página: npm run prueba:componentes
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'componentes-')), 'item.cjs');
const armar = async (nombre) => {
    const outfile = path.join(path.dirname(salida), `${nombre}.cjs`);
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'componentes', `${nombre}.ts`)], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
    return require(outfile);
};
const { item } = await armar('item');
const { tarjeta } = await armar('tarjeta');
const { partes } = await armar('partes');

// 1. solo el título: sin inicio ni fin
const solo = item({ titulo: 'faro' });
assert.equal(solo, '<div class="item"><span class="item-texto"><span class="item-titulo">faro</span></span></div>');

// 2. las tres secciones, en orden; una ranura vacía ocupa su lugar
const todo = item({
    inicio: [{ icono: 'P', tono: 'p1' }, null, { texto: 'servidor', ancho: 8, tono: 'atencion', ayuda: 'vive en servidor' }],
    prefijo: [{ texto: 'A', tono: 'agente' }], titulo: 'faro', sufijo: [{ texto: '◇', tono: 'tenue' }],
    aviso: { texto: '●', tono: 'exito', ayuda: '3 sin leer' }, meta: { texto: '49m' },
    fijas: [{ accion: 'home', id: 'x', texto: 'home', ayuda: 'su casa' }],
    menu: { accion: 'menu', id: 'faro', icono: 'M', ayuda: 'más' },
    acciones: [{ accion: 'cerrar', id: 'faro', icono: 'X', peligro: true, ayuda: 'descartar' }],
    variante: 'agente', activa: true, hondo: 7, arrastrable: true, accion: 'ir', id: 'faro', datos: { hilo: 'faro', grupo: 'hilos' }, ayuda: 'el faro',
});
const i = (s) => todo.indexOf(s);
assert.ok(i('item-inicio') < i('item-texto') && i('item-texto') < i('item-fin'), 'inicio · texto · fin');
assert.match(todo, /^<div class="item agente activa hondo3" data-accion="ir" data-id="faro" data-hilo="faro" data-grupo="hilos" draggable="true" title="el faro">/,
    'la variante, los estados y el hondo (hasta 3), y lo que lleva el clic');
assert.match(todo, /<span class="item-inicio"><span class="item-ranura tono-p1"><span class="i">P<\/span><\/span><span class="item-ranura"><\/span>/,
    'la ranura vacía queda, sin nada');
assert.match(item({ titulo: 'x', inicio: [{ circulo: {}, ayuda: 'a"b', hace: { accion: 'cambiar', id: 'faro', datos: { valor: '<r>' } } }] }),
    /<span class="item-ranura cambia" data-accion="cambiar" data-id="faro" data-valor="&lt;r&gt;" title="a&quot;b">/, 'una ranura que se cambia con un clic: su acción es suya, no la de la fila');
assert.match(todo, /<span class="item-ranura tono-atencion ancha" title="vive en servidor" style="width: 8ch">servidor<\/span>/, 'una ranura ancha, con texto');
assert.match(todo, /<span class="item-prefijo tono-agente">A<\/span> <span class="item-titulo">faro<\/span> <span class="item-sufijo tono-tenue">◇<\/span>/,
    'prefijo, título y sufijo, separados por un espacio');
assert.ok(i('item-aviso') < i('item-meta') && i('item-meta') < i('data-accion="home"') && i('data-accion="home"') < i('item-acciones'),
    'al final: el aviso, la meta, las fijas y después las que flotan');
assert.match(todo, /<span class="item-acciones"><span class="item-accion cuadrada peligro" data-accion="cerrar".*<span class="item-accion item-menu cuadrada" data-accion="menu" data-id="faro" title="más">.*<\/span><\/span><\/span><\/div>$/,
    'el ⋯ al último, en el borde (y lo que borra, marcado)');

// un botón de solo un ícono es cuadrado (su celda, la misma para todos: item.css); con palabra, no
assert.ok(todo.includes('<span class="item-accion" data-accion="home" data-id="x" title="su casa">home</span>'), 'con palabra, sin celda cuadrada');

// 3. lo escrito se escapa; el HTML de confianza va tal cual
const raro = item({ titulo: '<b>"x"</b>', ayuda: 'a "b" <c>', meta: { texto: '<i>' }, prefijo: [{ html: '<canvas class="glifo-hilo"></canvas>' }] });
assert.ok(!raro.includes('<b>') && raro.includes('&lt;b&gt;&quot;x&quot;&lt;/b&gt;'), 'el título');
assert.ok(raro.includes('title="a &quot;b&quot; &lt;c&gt;"'), 'la ayuda');
assert.ok(raro.includes('&lt;i&gt;'), 'la meta');
assert.ok(raro.includes('<canvas class="glifo-hilo"></canvas>'), 'el html');
assert.ok(item({ tituloHtml: 'uno · <a>dos</a>' }).includes('<span class="item-titulo">uno · <a>dos</a></span>'), 'tituloHtml');

// 4. lo que está en curso: un círculo que se mueve en su ranura (y nada más se mueve); y la cabecera
const { circulo } = await armar('circulo');
assert.match(item({ titulo: 'x', inicio: [{ circulo: { mov: 'gira' }, tono: 'remoto', ayuda: 'viajando' }] }),
    /<span class="item-ranura tono-remoto" title="viajando"><span class="circulo tam-grande mov-gira" style="--lleno: 50%"><\/span><\/span>/, 'gira, a medias');
assert.equal(circulo({ mov: 'vacia' }), '<span class="circulo tam-grande mov-vacia"></span>', 'al vaciarse, el llenado es del movimiento');
assert.equal(circulo({ lleno: .25, tam: 'chico' }), '<span class="circulo tam-chico" style="--lleno: 25%"></span>');
assert.equal(circulo({ lleno: 7 }), '<span class="circulo tam-grande" style="--lleno: 100%"></span>', 'el llenado, entre 0 y 1');
assert.ok(!item({ titulo: 'x', meta: { texto: 'cerrando' } }).includes('puntos'), 'la meta en curso, quieta');
assert.match(item({ variante: 'cabecera', titulo: 'hilos', ancla: 'archivo' }), /^<div class="item cabecera" id="archivo">/);
// un submenú (ARCHIVO dentro de HILOS): una fila más, con su clase, su ancla y la flecha en su última ranura
assert.match(item({ variante: 'submenu', titulo: 'archivo', ancla: 'archivo', inicio: [null, null, { icono: 'v' }] }),
    /^<div class="item submenu" id="archivo"><span class="item-inicio"><span class="item-ranura"><\/span><span class="item-ranura"><\/span><span class="item-ranura"><span class="i">v<\/span><\/span><\/span>/);
assert.equal(item({ variante: 'normal', titulo: 'x' }).startsWith('<div class="item">'), true, '«normal» no agrega clase');

// 5. las láminas (que nombren cada pieza que su componente dibuja) las revisa pruebas/sistema.mjs

// 5b. la tarjeta: cabecera (inicio, título, acciones), cuerpo y pie, en ese orden
const tj = tarjeta({ inicio: [{ circulo: {} }], titulo: 'Revisar el plano', cuerpo: '<p>sus pasos</p>', datos: [{ texto: 'faro' }], meta: { texto: '12m' },
    acciones: [{ accion: 'x', icono: 'a', ayuda: 'archivar' }], menu: { accion: 'm', icono: 'm', ayuda: 'más' } });
const en = (s) => tj.indexOf(s);
assert.ok(en('tarjeta-cabecera') < en('item-inicio') && en('item-inicio') < en('tarjeta-titulo') && en('tarjeta-titulo') < en('tarjeta-acciones')
    && en('tarjeta-acciones') < en('tarjeta-cuerpo') && en('tarjeta-cuerpo') < en('tarjeta-pie'), 'cabecera (inicio, título, acciones) · cuerpo · pie');
assert.ok(tarjeta({ titulo: 'x' }).startsWith('<div class="item tarjeta"><div class="tarjeta-cabecera">'), 'la cabecera va siempre');
assert.ok(en('item-menu') > en('tarjeta-acciones') && en('item-menu') < en('tarjeta-cuerpo'), 'el ⋯, al último de las acciones, arriba');
assert.match(tj, /^<div class="item tarjeta">/, 'lleva la clase del ítem');
assert.ok(!tarjeta({ titulo: 'x' }).includes('tarjeta-pie') && !tarjeta({ titulo: 'x' }).includes('tarjeta-cuerpo'), 'sin datos ni cuerpo, sin pie ni cuerpo');
assert.ok(tarjeta({ titulo: '<b>' }).includes('&lt;b&gt;'), 'el título se escapa');

// 6. la densidad «auto»: amplia si se apunta con el dedo, compacta con mouse; una que no se conoce, la de fábrica
let tactil = false;
globalThis.matchMedia = (q) => ({ matches: q === '(pointer: coarse)' && tactil, addEventListener() {} });
const densidades = await armar('densidades');
assert.equal(densidades.resolver('auto'), 'compacta', 'con mouse');
tactil = true;
assert.equal(densidades.resolver('auto'), 'amplia', 'con el dedo');
assert.equal(densidades.resolver('comoda'), 'comoda', 'la pedida, tal cual');
assert.equal(densidades.resolver('enorme'), 'compacta', 'una que no existe');
delete globalThis.matchMedia;


// 6. la gramática visual (componentes/gramatica.ts): cada variable responde una pregunta distinta, ningún concepto se
// repite (ni su clave ni lo que dice), cada figura del círculo tiene el suyo, cada derivada apunta a conceptos que existen
// y nada pide un cuarto tamaño ni pone llenado a un punto o a una figura
const { FIGURAS, TAMANOS } = await armar('circulo');
const G = await armar('gramatica');
const variables = [...G.REDONDO, ...G.RECTO];
assert.equal(new Set(variables.map(x => x.pregunta)).size, variables.length, 'cada variable, su pregunta');
const valores = variables.flatMap(x => x.valores);
assert.equal(new Set(valores.map(v => v.clave)).size, valores.length, 'cada concepto con su clave, sin repetir');
assert.equal(new Set(valores.map(v => v.dice)).size, valores.length, 'dos conceptos no dicen lo mismo');
for (const x of variables) assert.ok(x.valores.length >= 2, `${x.clave}: al menos dos valores`);
for (const v of valores) assert.ok(v.nombre && v.dice && v.sirve.length, `${v.clave}: nombre, concepto y para qué sirve`);
const conFigura = new Set(G.REDONDO.flatMap(x => x.valores).flatMap(v => (v.dibujo ?? []).map(d => d.figura)).filter(Boolean));
for (const f of FIGURAS) assert.ok(conFigura.has(f.figura), `la figura ${f.figura} tiene su concepto`);
const claves = new Set(valores.map(v => v.clave));
for (const d of G.DERIVADAS) for (const c of d.conceptos) assert.ok(claves.has(c), `${d.uso}: su concepto ${c} existe`);
for (const t of [...valores.flatMap(v => v.dibujo ?? []), ...G.DERIVADAS.flatMap(d => d.dibujo)]) {
    assert.ok(!t.tam || TAMANOS.includes(t.tam), `solo los tres tamaños (no «${t.tam}»)`);
    assert.ok(!(t.figura && (t.tam || t.lleno !== undefined)), 'una figura no lleva tamaño ni llenado: ocupa lo de uno grande');
    assert.ok(!(t.tam === 'punto' && (t.figura || (t.lleno ?? 1) !== 1)), 'un punto no lleva llenado ni figura');
}

// cómo se parte un rectángulo: cada parte una vez, con qué es, cómo se marca y un ejemplo
assert.equal(new Set(G.PARTES.map(p => p.clave)).size, G.PARTES.length, 'cada parte, una vez');
for (const p of G.PARTES) assert.ok(p.nombre && p.es && p.marca && p.ejemplo, `${p.clave}: qué es, cómo se marca y un ejemplo`);

// 7. las señales (componentes/senales.ts): los estados son círculos, nunca un ícono de la letra
const S = await armar('senales');
assert.deepEqual(S.atencion('termino'), { circulo: { figura: 'diana' }, tono: 'termino' }, 'terminó: con algo adentro');
assert.equal(S.atencion('termino', true), null, 'terminó y ya lo viste: nada que decir');
assert.equal(S.atencion('ninguna'), null, 'sin atención, la ranura vacía');
// las clases de espera: cada una con su figura (en blanco y negro se distinguen), ninguna la de trabajando; dormido, tenue
{
    const forma = c => JSON.stringify(c), clases = S.CLASES_ESPERA.map(c => S.espera(c));
    assert.equal(new Set([S.atencion('trabajando'), ...clases].map(p => forma(p.circulo))).size, 5, 'cinco figuras distintas');
    assert.ok(clases.every(p => !p.circulo.tam), 'todas grandes: el mismo lugar');
    assert.deepEqual([S.espera('pide'), S.espera('respuesta')], [S.atencion('espera'), S.atencion('termino')], 'las de siempre siguen');
    assert.deepEqual([['permiso'], ['pregunta'], ['confiar'], ['espera'], [], ['decision', 'escrito'], ['respuesta', 'escrito'], ['escrito']].map(S.claseDeEspera),
        ['pide', 'pide', 'pide', 'pide', 'pide', 'decision', 'respuesta', 'escrito'], 'lo primero manda');
    assert.deepEqual(S.CLASES_ESPERA.map(c => S.espera(c, true).tono), ['espera', 'tenue', 'tenue', 'tenue'], 'un dormido que pide no se confunde con uno sin nada');
}
// dónde vive no pide nada: ni quieto ni viajando lleva color (destaca solo lo que requiere atención)
assert.deepEqual(S.remoto('vive en servidor'), { circulo: { tam: 'punto' }, tono: 'tenue', ayuda: 'vive en servidor' }, 'en otra máquina: un punto tenue');
assert.deepEqual(S.viaja(), { circulo: { tam: 'chico', mov: 'gira' }, tono: 'tenue' }, 'viajando: gira, tenue');
assert.deepEqual([0, 1, 2, 3, 7, null].map(p => S.prioridad(p).circulo), [{ tam: 'punto' }, { tam: 'chico', lleno: 1 }, { tam: 'chico', lleno: .5 }, { tam: 'chico', lleno: 0 }, { tam: 'punto' }, { tam: 'punto' }]);
for (const p of [S.atencion('trabajando'), S.atencion('espera'), S.prioridad(1), S.remoto(), S.viaja(), S.sale(), S.publico(), S.nuevo(), S.presente(true)]) {
    assert.ok(p.circulo && !p.icono && !p.texto, 'una señal es un círculo');
}
assert.match(S.enLinea(S.publico('a "b"')), /^<span class="senal tono-tenue" title="a &quot;b&quot;"><span class="circulo tam-grande fig-enlace"><\/span><\/span>$/);

// 8. el orden (componentes/orden.ts): ícono padre, las opciones, entre dos cortes; una rige; lo escrito se escapa
const { orden, esIcono, CORTE_ORDEN } = await armar('orden');
const ops = [{ clave: 'nombre', icono: '\u{eb73}', ayuda: 'nombre' }, { clave: 'x', icono: 'ab', ayuda: 'a "b"' }];
const o = orden({ grupo: 'hilos', opciones: ops, activa: 'nombre' });
assert.ok(o.startsWith(CORTE_ORDEN) && o.endsWith(CORTE_ORDEN), 'entre dos cortes');
assert.ok(o.indexOf('orden-padre') < o.indexOf('data-id="hilos:nombre"') && o.indexOf('hilos:nombre') < o.indexOf('hilos:x'), 'padre, y las opciones en su orden');
assert.match(o, /class="ord si i" data-accion="orden-grupo" data-id="hilos:nombre" title="ordenar por nombre \(clic: volver al orden de telar\)"/, 'la que rige, marcada, con su letra');
assert.match(o, /class="ord" data-accion="orden-grupo" data-id="hilos:x" title="ordenar por a &quot;b&quot;"/, 'las otras, sin marca; el texto se escapa');
assert.equal((orden({ grupo: 'g', opciones: ops, activa: '' }).match(/ord si/g) ?? []).length, 0, 'sin activa, ninguna marcada');
assert.ok(esIcono('\u{eb73}') && !esIcono('a') && !esIcono('ab'), 'un ícono es un solo carácter del área privada');

// 9. el buscador (componentes/buscador.ts): su prueba es la suya, npm run prueba:buscador (pruebas/buscador.mjs)


// las partes (componentes/partes.ts): una por valor, con su ancho y su color; la que no pesa no se dibuja; sin nada, la
// franja vacía; lo escrito se escapa
{
    const p = partes({ accion: 'abrir', partes: [{ clave: 'inicio', valor: 30, tinta: 'carga-inicio', activa: true },
        { clave: 'nada', valor: 0, tinta: 'carga-hilos' }, { clave: 'leido', valor: 10, tinta: 'carga-leido', ayuda: '<b>' }] });
    assert.equal((p.match(/class="parte[ "]/g) ?? []).length, 2, 'una parte por valor que pesa');
    assert.ok(p.includes('flex-grow: 30; --parte: var(--carga-inicio)'), 'su ancho y su color');
    assert.ok(p.includes('class="parte activa"'), 'la abierta');
    assert.ok(p.includes('data-accion="abrir" data-id="leido"'), 'su clic');
    assert.ok(p.includes('&lt;b&gt;') && !p.includes('<b>'), 'lo escrito se escapa');
    assert.ok(partes({ partes: [] }).includes('partes vacia'), 'sin nada');
}



// 10. la sección de lista (componentes/seccion.ts): la banda de herramientas, la fila «nada calza» y el separador
{
    const { herramientas, separador } = await armar('seccion');
    assert.equal(separador(), '<div class="sep"></div>');
    const solo = herramientas({ grupo: 'g', placeholder: 'hilos', ayuda: 'a' });
    assert.match(solo, /^<div class="buscador-barra herram"><label class="buscador" title="hilos · a">.*<input class="buscar" type="text" data-grupo="g" placeholder=" " aria-label="hilos"/,
        'la barra del buscador, con su clase');
    assert.ok(solo.endsWith('</label></div><div class="vacia" data-grupo="g" hidden>nada calza</div>'), 'solo el buscador (sin herramientas), y su fila oculta');
    const sub = herramientas({ grupo: 'g', placeholder: 'hilos', ayuda: 'a', estilo: '--lugar: 3ch', extra: '<i></i>', orden: { opciones: [{ clave: 'x', icono: 'a', ayuda: 'x' }], activa: 'x' }, vacia: 'nada' });
    assert.ok(sub.startsWith('<div class="buscador-barra herram" style="--lugar: 3ch">'), 'con su estilo');
    assert.ok(sub.indexOf('class="buscador-herramientas"') > sub.indexOf('</label>'), 'el orden y lo extra, a la derecha, en sus herramientas');
    assert.ok(sub.includes('class="vacia" style="--lugar: 3ch" data-grupo="g" hidden>nada<'), 'la fila, igual');
    assert.ok(sub.indexOf('data-id="g:x"') > sub.indexOf('class="buscar"') && sub.indexOf('<i></i>') > sub.indexOf('data-id="g:x"'), 'buscador, orden y lo extra, en ese orden');
}

// 10b. el grupo entero: la cabecera, y abierta las herramientas y las filas o la que dice que no hay; el submenú, el
// separador entre secciones y el plegado que se recuerda
{
    const { cabecera, herramientas, seccion, submenu, secciones, separador, Plegado } = await armar('seccion');
    const mas = { accion: 'nuevo', icono: '+', ayuda: 'nuevo' }, ver = { accion: 'ver', icono: 'v', ayuda: 'ver' };
    const base = { clave: 'c', titulo: 'hilos', ayuda: 'los hilos', nuevo: mas, acciones: [ver] };
    const cab = cabecera({ ...base, cuenta: 3, abierta: true, ancla: 'a' });
    assert.match(cab, /^<div class="item cabecera" id="a" data-accion="seccion" data-id="c" title="los hilos: abrir o cerrar">/);
    assert.ok(cab.includes('tono-tenue">3<') && !cabecera({ ...base, cuenta: 0, abierta: true }).includes('item-sufijo'), 'la cuenta; en cero, nada');
    assert.ok(cab.indexOf('data-accion="ver"') < cab.indexOf('data-accion="nuevo"'), 'el «+», al último');

    let armadas = 0;
    const filas = () => { armadas++; return '<f></f>'; };
    const vacia = { titulo: 'nada' };
    assert.equal(seccion({ ...base, abierta: false, filas, vacia, herramientas: { grupo: 'g', placeholder: 'p', ayuda: 'a' } }),
        cabecera({ ...base, abierta: false }), 'plegada: solo la cabecera');
    assert.equal(armadas, 0, 'plegada, las filas ni se arman');
    const banda = herramientas({ grupo: 'g', placeholder: 'p', ayuda: 'a' });
    assert.equal(seccion({ ...base, abierta: true, filas, vacia, herramientas: { grupo: 'g', placeholder: 'p', ayuda: 'a' } }),
        cabecera({ ...base, abierta: true }) + banda + '<f></f>', 'abierta: cabecera, herramientas, filas, sin la vacía');
    assert.ok(seccion({ ...base, abierta: true, filas: () => '', vacia }).includes('>nada<'), 'sin filas, la que lo dice');
    assert.equal(seccion({ ...base, abierta: true, filas: () => '' }), cabecera({ ...base, abierta: true }), 'sin filas ni vacía, nada');

    const sm = submenu({ clave: 's', titulo: 'archivo', cuenta: 2, ayuda: 'x', abierta: true, ancho: 7, filas: () => '<f></f>' });
    assert.match(sm, /^<div class="item submenu" data-accion="seccion" data-id="s"/);
    assert.match(sm, /<span class="item-inicio"><span class="item-ranura"><\/span><span class="item-ranura"><\/span><span class="item-ranura ancha" style="width: 7ch">/,
        'la flecha en la tercera ranura, con su ancho');
    assert.ok(sm.endsWith('</div><f></f>'), 'abierto, sus filas debajo');
    assert.ok(!submenu({ clave: 's', titulo: 'a', ayuda: 'x', abierta: false, filas }).includes('<f>'), 'plegado, no');

    assert.equal(secciones(['a', '', 'b', 'c']), `a${separador()}b${separador()}c`, 'el separador entre ellas; las vacías no cuentan');
    assert.equal(secciones([]), '');

    // el plegado: se guarda solo lo que está al revés de como empieza; sin dónde guardar, dura lo que la lista
    const guardado = { k: { vieja: false } };
    let veces = 0;
    const memoria = { get: x => guardado[x], update: async (x, v) => { veces++; guardado[x] = { ...v }; } };
    const p = new Plegado(() => memoria, 'k');
    assert.ok(!p.abierta('vieja', true), 'lo recordado manda');
    assert.ok(p.abierta('a', true) && !p.abierta('b', false), 'sin recordar, como empieza');
    p.alternar('b'); assert.ok(p.abierta('b', false)); assert.deepEqual(guardado.k, { vieja: false, b: true });
    p.alternar('b'); assert.deepEqual(guardado.k, { vieja: false }, 'de vuelta a como empieza, se olvida');
    assert.equal(veces, 2);
    p.alternar('nunca-preguntada'); assert.ok(!p.abierta('nunca-preguntada', true), 'una que no se ha dibujado empieza abierta');
    // solo esta: las demás, plegadas, también una que nunca se dibujó; las que se abren después se suman, y `olvidar` las
    // deja como empiezan
    p.soloEsta('a'); assert.ok(p.abierta('a', true) && !p.abierta('vieja', true) && !p.abierta('nueva', true), 'solo esa');
    p.alternar('nueva'); assert.ok(p.abierta('nueva', true) && !p.abierta('otra', true), 'otra que se abre, sin abrir las demás');
    p.alternar('nueva'); assert.ok(!p.abierta('nueva', true)); assert.deepEqual(guardado.k, { '*': false, a: true });
    p.olvidar(); assert.ok(p.abierta('vieja', true) && p.abierta('nueva', true)); assert.deepEqual(guardado.k, {});
    const suelto = new Plegado(() => undefined, 'k');
    suelto.alternar('a'); assert.ok(!suelto.abierta('a', true));
}

// 11. la ventana (componentes/ventana.ts): cabecera, campo, cuerpo y pie en ese orden, solo lo que se pide; la paleta
{
    const { ventana, paleta, pieVentana } = await armar('ventana');
    assert.equal(ventana({}), '<div class="ventana centrada"></div>', 'sin nada pedido, solo el marco');
    const v = ventana({ lugar: 'arriba', titulo: 'a<b', ayuda: 'x', campo: '<i id="c"></i>', cuerpo: '<i id="u"></i>', pie: pieVentana([{ texto: 'ok', tecla: '⏎', accion: 'ok' }]) });
    assert.ok(v.startsWith('<div class="ventana arriba">'), 'su lugar');
    assert.ok(v.includes('a&lt;b') && !v.includes('a<b'), 'lo escrito se escapa');
    const en = k => v.indexOf(k);
    assert.ok(en('ventana-titulo') < en('ventana-ayuda') && en('ventana-ayuda') < en('id="c"') && en('id="c"') < en('id="u"') && en('id="u"') < en('ventana-pie'), 'cabecera · campo · cuerpo · pie');
    assert.ok(v.includes('data-accion="ok"') && v.includes('class="boton-tecla">⏎') && v.includes('botonera'), 'el pie: la banda de botones, con su tecla y su acción');
    const p = paleta({ lugar: 'junto', filas: [{ titulo: 'uno' }, { titulo: 'dos' }], sel: 1, detalle: 'd' });
    assert.ok(/<div class="ventana-campo"><div class="buscador-barra">/.test(p) && p.includes('aria-label="opciones"')
        && (p.match(/class="item( |")/g) ?? []).length === 2, 'el campo, la barra de un buscador; y una fila por ítem');
    assert.equal((p.match(/class="item activa/g) ?? []).length, 1, 'una marcada');
    assert.ok(p.indexOf('uno') < p.indexOf('dos') && p.includes('ventana-detalle'), 'en orden, con su detalle');
    assert.ok(paleta({ filas: [], vacia: 'nada' }).includes('ventana-vacia">nada<'), 'sin filas, lo que dice');
}
// 12. el día en una línea (componentes/jornada.ts), de ahora en adelante: cuánto falta para la próxima reunión y su
// nombre cortado, o cuánto le queda a la de ahora; sin reuniones por delante, nada. Ni el pasado, ni «libre», ni la
// que viene después de la próxima
{
    const { jornada, leer, texto, duracion, hora, corto } = await armar('jornada');
    const hm = (h, m = 0) => h * 60 + m;
    const tramos = [
        { inicio: hm(9), fin: hm(9, 30), titulo: 'Daily', clase: 'reunion' },
        { inicio: hm(9, 30), fin: hm(11), titulo: 'Foco', clase: 'bloque' },
        { inicio: hm(11, 30), fin: hm(12, 30), titulo: 'Revisión <b> trimestral del presupuesto', clase: 'reunion' },
        { inicio: hm(15), fin: hm(16), titulo: 'Comité', clase: 'reunion' },
        { inicio: hm(16), fin: hm(16, 30), titulo: 'Llamada', clase: 'reunion' },
    ];
    const j = (ahora, ts = tramos) => ({ desde: hm(8, 30), hasta: hm(18), ahora, tramos: ts });
    // el relativo, con las unidades de las columnas de la página
    assert.equal(duracion(80), '1h 20m'); assert.equal(duracion(40), '40m'); assert.equal(duracion(120), '2h'); assert.equal(duracion(65), '1h 5m');
    assert.equal(hora(hm(9)), '9:00'); assert.equal(hora(hm(13, 5)), '13:05');
    // el nombre: los primeros 20 caracteres y «…»; 20 o menos, entero
    assert.equal(corto('Revisión trimestral del presupuesto'), 'Revisión trimestral…');
    assert.equal(corto('12345678901234567890'), '12345678901234567890');
    assert.equal(corto('Revisión de diseño  '), 'Revisión de diseño');
    assert.equal(corto('🐦'.repeat(25)), `${'🐦'.repeat(20)}…`, 'por caracteres, no por unidades de UTF-16');
    // antes de una: el bloque propio no se nombra; la próxima, sí, y la que viene después, no
    let l = leer(j(hm(10, 10)));
    assert.equal(l.estado, 'proxima'); assert.equal(l.dura, 80); assert.equal(l.tramo.titulo, 'Revisión <b> trimestral del presupuesto');
    // en una reunión: lo que le queda
    l = leer(j(hm(11, 45)));
    assert.equal(l.estado, 'reunion'); assert.equal(l.dura, 45); assert.equal(l.tramo.inicio, hm(11, 30));
    // pegadas: lo que le queda a la de ahora, no a las dos
    l = leer(j(hm(15, 40)));
    assert.equal(l.tramo.titulo, 'Comité'); assert.equal(l.dura, 20);
    // las que se pisan son un solo rato ocupado
    l = leer(j(hm(9, 10), [...tramos, { inicio: hm(9, 15), fin: hm(10), titulo: 'Otra', clase: 'reunion' }]));
    assert.equal(l.dura, 50);
    // temprano: cuánto falta para la primera
    assert.equal(leer(j(hm(7, 50))).dura, 70);
    // pasada la última, nada (aunque la jornada siga)
    assert.equal(leer(j(hm(17))), null);
    assert.equal(jornada(j(hm(17))), '');
    // sin reuniones: nada
    assert.equal(leer(j(hm(10), tramos.filter(t => t.clase !== 'reunion'))), null);
    // el texto: cada parte con su clase (el ancho decide cuáles quedan), lo escrito escapado, y poco que falta avisado
    const html = jornada(j(hm(10, 10)));
    assert.ok(html.startsWith('<div class="jornada proxima">'), 'su estado');
    for (const c of ['j-que', 'j-dura libre', 'j-luego', 'jornada-barra', 'j-tramo reunion', 'j-tramo bloque']) assert.ok(html.includes(`class="${c}`), c);
    for (const c of ['j-hecho', 'j-ahora', 'j-mas', 'j-hasta', 'pasado']) assert.ok(!html.includes(c), `sin ${c}`);
    assert.ok(!/\blibre\b(?!")/.test(html.replace(/class="[^"]*"/g, '')), 'sin la palabra «libre»');
    assert.ok(html.includes('>en <') && html.includes('>1h 20m<'), 'cuánto falta, en relativo');
    const txt = html.slice(html.indexOf('<span class="jornada-texto"'));
    assert.ok(!txt.includes('Comité') && !txt.includes('11:30<'), 'en el texto, ni la siguiente ni la hora');
    assert.ok(txt.includes('> Revisión &lt;b&gt; trimest…<'), 'el nombre, cortado a 20 y escapado');
    assert.ok(txt.includes('title="11:30–12:30 Revisión &lt;b&gt; trimestral del presupuesto"'), 'en el globo, la hora y el nombre entero');
    assert.ok(!html.includes('<b>'), 'lo escrito se escapa');
    // la barra: de ahora (10:10) al fin de la jornada (18:00), sin lo que ya pasó: el Daily no está; el Foco, desde ahora
    assert.equal((html.match(/class="j-tramo /g) ?? []).length, 4, 'el Foco que sigue y las tres reuniones; el Daily, no');
    assert.ok(html.includes('class="j-tramo bloque" style="inset-inline-start: 0%; inline-size: 10.64%"'), 'lo de ahora, desde el comienzo de la barra');
    assert.ok(html.includes('title="ahora 10:10 – 18:00'), 'el globo de la barra, de ahora en adelante');
    assert.ok(!html.includes('9:00–9:30'), 'sin lo que ya pasó en su globo');
    assert.ok(jornada(j(hm(11, 25))).includes('j-dura libre poco'), 'falta poco');
    // en una reunión: «queda», en su color, y el globo dice que es la de ahora
    const en = jornada(j(hm(11, 45)));
    assert.ok(en.includes('>queda <') && en.includes('class="j-dura reunion">45m<') && en.includes('title="ahora: 11:30–12:30'), 'cuánto le queda');
    // lo que la persona respondió a cada invitación: la rechazada no se dibuja ni cuenta; la aceptada, la tentativa y
    // la que organiza ella (sin respuesta) son reuniones; la sin responder también, solo con su borde y dicho en el texto
    const resp = [
        { inicio: hm(9), fin: hm(9, 30), titulo: 'Daily', clase: 'reunion', respuesta: 'aceptada' },
        { inicio: hm(10, 30), fin: hm(11), titulo: 'Trimestre', clase: 'reunion', respuesta: 'rechazada' },
        { inicio: hm(11, 30), fin: hm(12, 30), titulo: 'Diseño', clase: 'reunion', respuesta: 'tentativa' },
        { inicio: hm(14), fin: hm(15), titulo: 'Presentación', clase: 'reunion', respuesta: 'sin_responder' },
        { inicio: hm(15), fin: hm(16), titulo: 'Comité', clase: 'reunion', respuesta: '' },
    ];
    l = leer(j(hm(10, 10), resp));
    assert.equal(l.tramo.titulo, 'Diseño', 'la rechazada no se nombra'); assert.equal(l.dura, 80);
    l = leer(j(hm(11, 45), resp));
    assert.equal(l.estado, 'reunion', 'la tentativa es una reunión'); assert.equal(l.tramo.titulo, 'Diseño');
    l = leer(j(hm(13, 40), resp));
    assert.equal(l.estado, 'proxima'); assert.equal(l.dura, 20, 'la sin responder cuenta'); assert.equal(l.tramo.titulo, 'Presentación');
    assert.ok(texto(l).includes('Presentación<span class="j-sin"> (sin responder)</span>'), 'y el texto lo dice cuando es la próxima');
    l = leer(j(hm(14, 20), resp));
    assert.equal(l.estado, 'reunion', 'en una sin responder, en una reunión'); assert.equal(l.dura, 40);
    assert.ok(texto(l).includes('Presentación<span class="j-sin"> (sin responder)</span>'), 'y lo dice cuando es la de ahora');
    assert.ok(!texto(leer(j(hm(10, 10), resp))).includes('j-sin'), 'una aceptada o tentativa, sin marca');
    assert.ok(texto(leer(j(hm(10, 10), resp))).includes('(tentativa)"'), 'el globo dice si no está firme');
    const conResp = jornada(j(hm(10, 10), resp));
    assert.equal((conResp.match(/class="j-tramo /g) ?? []).length, 3, 'la rechazada y lo pasado no se dibujan');
    assert.equal((conResp.match(/class="j-tramo reunion sin-responder"/g) ?? []).length, 1, 'la sin responder, una reunión con su marca');
    assert.ok(!conResp.includes('Trimestre'), 'ni en el globo');
    assert.ok(conResp.includes('Presentación (sin responder)') && conResp.includes('Diseño (tentativa)'), 'el globo de la barra dice cuáles no están firmes');
    assert.equal(leer(j(hm(10), resp.filter(t => t.respuesta === 'rechazada'))), null, 'solo rechazadas: nada');
    const juntas = [{ inicio: hm(12), fin: hm(13), titulo: 'Sin', clase: 'reunion', respuesta: 'sin_responder' },
        { inicio: hm(12), fin: hm(13), titulo: 'Con', clase: 'reunion', respuesta: 'aceptada' }];
    assert.equal(leer(j(hm(11), juntas)).tramo.titulo, 'Con', 'a la misma hora, se nombra la que respondió');
    assert.equal(leer(j(hm(12, 10), juntas)).tramo.titulo, 'Con', 'también cuando es la de ahora');
    assert.equal(leer(j(hm(10), resp.filter(t => t.respuesta === 'sin_responder'))).tramo.titulo, 'Presentación', 'solo sin responder: la dice');
}
// 13. el día en la cabecera (web/jornada.ts): de la agenda de `telar hoy` a los tramos (una cita con otras personas es
// una reunión; sin gente ni dónde conectarse, un bloque propio; el almuerzo, rutina), y la jornada que abarca la barra
{
    const outfile = path.join(path.dirname(salida), 'web-jornada.cjs');
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'web', 'jornada.ts')], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
    const { tramosDe, abarca } = require(outfile);
    const medianoche = new Date(2026, 10, 17).getTime();
    const ev = (h1, h2, texto, gente, respuesta) => ({ texto, cuando: `2026-11-17T${h1}:00`, fin: `2026-11-17T${h2}:00`, asistentes: gente ? ['a@x'] : [],
        url: gente ? 'https://x' : '', ...(respuesta === undefined ? {} : { respuesta }) });
    const d = { fecha: '2026-11-17', agenda: [ev('07:30', '08:00', 'Temprano', true), ev('09:30', '11:00', 'Foco', false), ev('13:00', '14:00', 'Almuerzo', false), ev('18:10', '18:40', 'Tarde', true)] };
    const ts = tramosDe(d, medianoche);
    assert.deepEqual(ts.map(t => [t.titulo, t.clase, t.inicio, t.fin]), [['Temprano', 'reunion', 450, 480], ['Foco', 'bloque', 570, 660],
        ['Almuerzo', 'rutina', 780, 840], ['Tarde', 'reunion', 1090, 1120]], 'cada evento, con lo que es y sus minutos');
    assert.deepEqual(abarca(ts), { desde: 450, hasta: 1140 }, 'la jornada, estirada a la media hora por las reuniones de afuera');
    assert.deepEqual(abarca(ts.filter(t => t.clase !== 'reunion')), { desde: 510, hasta: 1080 }, 'sin reuniones afuera: de 8:30 a 18:00');
    assert.deepEqual(tramosDe({ ...d, agenda: null }, medianoche), [], 'sin calendario, nada');
    // la respuesta viaja hasta el tramo (sin ella, vacía); lo que no ocupa el tiempo no estira la jornada
    assert.deepEqual(ts.map(t => t.respuesta), ['', '', '', ''], 'sin respuesta en la agenda, vacía');
    const afuera = tramosDe({ ...d, agenda: [ev('07:30', '08:00', 'Temprano', true, 'rechazada'), ev('18:10', '18:40', 'Tarde', true, 'sin_responder'),
        ev('10:00', '11:00', 'Comité', true, 'tentativa')] }, medianoche);
    assert.deepEqual(afuera.map(t => [t.titulo, t.clase, t.respuesta]), [['Temprano', 'reunion', 'rechazada'], ['Comité', 'reunion', 'tentativa'],
        ['Tarde', 'reunion', 'sin_responder']], 'cada cita con su respuesta');
    assert.deepEqual(abarca(afuera), { desde: 510, hasta: 1140 }, 'una rechazada fuera de la jornada no la estira; una sin responder, sí');
}
// 14. la urgencia (vistas/dashboard/urgencia.ts): un hilo detenido > el peso que declara el agente > una persona espera >
// la fecha dura > el orden de hoy (vence hoy, o venció hace 30 días o menos > el plan la puso hoy > vence esta semana >
// lo demás; dentro, lo que vence antes y lo que espera hace más). Sin nada declarado, el orden de hoy. La deuda (vencida
// hace más de 30 días) no entra. Y lo declarado: cómo se lee de una línea [avance] y del resumen de una pregunta
{
    // lo de una espera que comparten Táctica, su urgencia y la ficha de «Contestar» (vistas/dashboard/espera.ts): cuánto
    // lleva (minutos, horas, días y, desde dos semanas, semanas; una fecha sola es a medianoche de aquí), en cuántos días
    // vence, el nombre corto de una dirección, y cuándo vuelve lo que está para después (mañana a las seis, como telar)
    const deEspera = path.join(path.dirname(salida), 'espera.cjs');
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'vistas', 'dashboard', 'espera.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: deEspera, logLevel: 'warning' });
    const { edad, diasA, corto, cuandoVuelve, hastaManana } = require(deEspera);
    const A = Date.parse('2026-11-17T12:00:00');
    assert.deepEqual(['2026-11-17T11:48:00', '2026-11-17T09:00:00', '2026-11-12', '2026-10-05T22:43:00', '', 'nunca'].map(x => edad(x, A)),
        ['12m', '3h', '5d', '6sem', '', '']);
    assert.deepEqual(['2026-11-17', '2026-11-20T10:00:00', '2026-11-14', 'el lunes', undefined].map(x => diasA(x, A)), [0, 3, -3, null, null]);
    assert.deepEqual(['proyecto:trabajo/proyectos/faro', 'hilo:Telar@servidor', 'archivo:casa/a%20b.md'].map(corto), ['faro', 'Telar', 'a b.md']);
    assert.deepEqual(['2026-11-18T06:00:00', '2026-11-17T18:00:00', '2026-11-20T06:00:00', '', 'nunca'].map(x => cuandoVuelve(x, A)),
        ['mañana a las 06:00', 'hoy a las 18:00', 'el viernes a las 06:00', 'mañana a primera hora', 'mañana a primera hora']);
    assert.deepEqual(['2026-11-17T12:00:00', '2026-11-17T01:00:00', '2026-11-17T05:30:00'].map(x => new Date(hastaManana(Date.parse(x))).toString().slice(4, 21)),
        ['Nov 18 2026 06:00', 'Nov 17 2026 06:00', 'Nov 18 2026 06:00'], 'como telar.despues: de madrugada, las de hoy');
}
{
    const outfile = path.join(path.dirname(salida), 'urgencia.cjs');
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'vistas', 'dashboard', 'urgencia.ts')], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
    const { NIVELES, nivel, comparar, ordenar, ordenarDecisiones, porque, cuando, delPlan, deEspera, dePendiente, esDeudaDe, ALGUIEN_ESPERA, CAMPOS, PIDES, declarado,
        declaradoEnResumen, declaradoDe, viaDe } = require(outfile);
    assert.deepEqual(NIVELES, ['espera', 'hoy', 'plan', 'semana', 'resto']);
    // el nivel del orden de hoy: el primero que cumple
    assert.equal(nivel({ espera: true, dias: 5, plan: true }), 'espera', 'un hilo detenido gana a todo');
    assert.equal(nivel({ dias: 0, plan: true }), 'hoy', 'vence hoy gana al plan');
    assert.equal(nivel({ dias: -3 }), 'hoy', 'lo vencido (sin ser deuda) también es para hoy');
    assert.equal(nivel({ dias: -30 }), 'hoy', 'vencida hace 30 días todavía no es deuda');
    assert.equal(nivel({ dias: 3, plan: true }), 'plan', 'el plan gana a la semana');
    assert.equal(nivel({ dias: 1 }), 'semana');
    assert.equal(nivel({ dias: 7 }), 'semana', 'siete días es esta semana');
    assert.equal(nivel({ dias: 8 }), 'resto');
    assert.equal(nivel({}), 'resto', 'sin señales: lo demás');
    assert.equal(nivel({ dias: null, desde: 1 }), 'resto');
    // la deuda no entra, salvo con estrella, si alguien espera (un hilo o una persona), con peso alto o con fecha dura
    assert.equal(nivel({ dias: -31 }), null, 'vencida hace más de 30 días: deuda');
    assert.equal(nivel({ dias: -31, plan: true }), null, 'ni el plan la saca de la deuda');
    assert.equal(nivel({ dias: -31, peso: 'medio' }), null, 'ni un peso medio');
    assert.equal(nivel({ dias: -31, estrella: true }), 'hoy', 'con estrella (la pone la persona), entra');
    assert.equal(nivel({ dias: -90, espera: true }), 'espera', 'un hilo detenido no se esconde');
    for (const s of [{ persona: 'el colegio' }, { peso: 'alto' }, { dura: 3 }]) assert.equal(esDeudaDe({ dias: -31, ...s }), false, JSON.stringify(s));
    assert.equal(esDeudaDe({ dias: -31 }), true);
    assert.equal(esDeudaDe({ dias: -31, estrella: true }), false);
    // sin nada declarado, el orden de hoy: lo que vence antes; a igual fecha, lo que espera hace más; lo que no lo dice, al final
    assert.ok(comparar({ dias: -3 }, { dias: 0 }) < 0, 'lo más vencido primero');
    assert.ok(comparar({ dias: 2, desde: 100 }, { dias: 5, desde: 1 }) < 0, 'en la semana, lo que vence antes aunque sea más nuevo');
    assert.ok(comparar({ espera: true, desde: 1 }, { espera: true, desde: 2 }) < 0, 'quien espera hace más, primero');
    assert.ok(comparar({ desde: 5 }, {}) < 0, 'sin desde, al final');
    assert.ok(comparar({ plan: true, dias: 4 }, { plan: true }) < 0, 'en el plan, lo que tiene fecha antes');
    assert.equal(comparar({ dias: 2, desde: 3 }, { dias: 2, desde: 3 }), 0);
    // con lo declarado: el peso primero (sin peso, como medio), después una persona, después la fecha dura más próxima
    assert.ok(comparar({ peso: 'alto' }, { dias: -20 }) < 0, 'el peso alto gana a lo vencido');
    assert.ok(comparar({ espera: true }, { peso: 'alto' }) < 0, 'un hilo detenido gana al peso');
    assert.ok(comparar({}, { peso: 'bajo', dias: -5 }) < 0, 'sin peso cuenta como medio: antes que uno bajo');
    assert.equal(comparar({ peso: 'medio', desde: 1 }, { desde: 1 }), 0, 'medio y sin peso empatan');
    assert.ok(comparar({ persona: 'el colegio' }, { dias: 0, plan: true }) < 0, 'una persona espera, antes que lo de hoy');
    assert.ok(comparar({ peso: 'alto' }, { persona: 'el colegio' }) < 0, 'el peso antes que la persona');
    assert.ok(comparar({ dura: 5 }, { dias: -10 }) < 0, 'una fecha dura antes que lo vencido sin dura');
    assert.ok(comparar({ dura: 2 }, { dura: 5 }) < 0, 'la dura más próxima primero');
    assert.ok(comparar({ persona: 'x', dura: 9 }, { dura: 1 }) < 0, 'la persona antes que la fecha dura');
    // ordenar: sin la deuda, estable en lo que empata
    const cosas = [
        { n: 'vieja sin nada', s: { desde: 1 } }, { n: 'deuda', s: { dias: -45 } }, { n: 'semana', s: { dias: 4 } },
        { n: 'plan', s: { plan: true } }, { n: 'hoy', s: { dias: 0 } }, { n: 'espera', s: { espera: true, desde: 50 } },
        { n: 'vencida', s: { dias: -2 } }, { n: 'nueva sin nada', s: { desde: 9 } }, { n: 'empata a', s: {} }, { n: 'empata b', s: {} },
    ];
    assert.deepEqual(ordenar(cosas, c => c.s).map(c => c.n),
        ['espera', 'vencida', 'hoy', 'plan', 'semana', 'vieja sin nada', 'nueva sin nada', 'empata a', 'empata b'], 'sin nada declarado, el orden de hoy');
    const declaradas = [{ n: 'bajo', s: { peso: 'bajo', dias: -3 } }, { n: 'persona', s: { persona: 'p' } }, { n: 'vencida', s: { dias: -2 } },
        { n: 'alto', s: { peso: 'alto', desde: 5 } }, { n: 'dura', s: { dura: 4 } }, { n: 'alto viejo', s: { peso: 'alto', desde: 1 } }];
    assert.deepEqual(ordenar(declaradas, c => c.s).map(c => c.n), ['alto viejo', 'alto', 'persona', 'dura', 'vencida', 'bajo']);
    // por qué está ahí: lo que va al final de su fila. Color solo un hilo detenido, una persona que espera hoy y una fecha dura
    const AHORA = Date.parse('2026-11-17T12:00:00');  // un martes
    assert.deepEqual(porque({ espera: true }, AHORA), { nivel: 'espera', texto: 'te espera', tono: 'espera' });
    assert.deepEqual(porque({ dias: 0 }, AHORA), { nivel: 'hoy', texto: 'vence hoy' }, 'vence hoy, sin color');
    assert.deepEqual(porque({ dias: -3 }, AHORA), { nivel: 'hoy', texto: 'venció el 14-nov' }, 'lo vencido dice su fecha, sin rojo');
    assert.deepEqual(porque({ plan: true }, AHORA), { nivel: 'plan', texto: 'el plan: hoy' });
    assert.equal(porque({ dias: 1 }, AHORA).texto, 'vence mañana');
    assert.equal(porque({ dias: 3 }, AHORA).texto, 'vence el vie');
    assert.equal(porque({ dias: 7 }, AHORA).texto, 'vence el 24-nov', 'a una semana, la fecha (el día de la semana sería el de hoy)');
    assert.deepEqual(porque({ desde: AHORA - 6 * 86400000 }, AHORA), { nivel: 'resto', texto: 'hace 6d', tono: 'tenue' });
    assert.equal(porque({}, AHORA).texto, 'sin fecha');
    assert.equal(porque({ dias: -40 }, AHORA), null, 'la deuda no tiene porqué: no entra');
    assert.deepEqual(porque({ persona: 'el colegio', dias: 0 }, AHORA), { nivel: 'hoy', texto: 'el colegio espera hoy', tono: 'espera' });
    assert.deepEqual(porque({ persona: 'el colegio', dias: 4 }, AHORA), { nivel: 'semana', texto: 'espera el colegio' }, 'otro día, sin color');
    assert.deepEqual(porque({ persona: 'el colegio', dura: 0 }, AHORA).tono, 'espera', 'con la fecha dura hoy, también');
    assert.deepEqual(porque({ dura: 2 }, AHORA), { nivel: 'resto', texto: 'vence el jue', tono: 'atencion' }, 'una fecha dura, siempre con color');
    assert.deepEqual(porque({ dura: 0 }, AHORA).tono, 'peligro');
    assert.deepEqual(porque({ dura: -1, dias: -1 }, AHORA), { nivel: 'hoy', texto: 'venció el 16-nov', tono: 'peligro' });
    assert.deepEqual([cuando(0, AHORA), cuando(1, AHORA), cuando(6, AHORA), cuando(-1, AHORA), cuando(20, AHORA)], ['hoy', 'mañana', 'el lun', 'el 16-nov', 'el 7-dic']);
    // lo que el plan pone hoy: sus tácticos de hoy y las tareas de los bloques de su agenda, en mayúsculas
    assert.deepEqual([...delPlan({ tacticos: { hoy: [{ ref: 't28' }, 'T42', { texto: 'sin ref' }], no_hoy: [{ ref: 'T9' }] },
        agenda: [{ titulo: 'Foco', tareas: ['T44', ''] }, { titulo: 'Daily' }, { tareas: 'T1' }] })].sort(), ['T28', 'T42', 'T44']);
    assert.deepEqual([...delPlan(undefined)], [], 'sin plan, nada');
    assert.deepEqual([...delPlan({ tacticos: 'nada', agenda: {} })], [], 'un plan con otra forma: nada, sin romperse');
    // lo declarado: los nombres en un solo lugar
    assert.deepEqual(CAMPOS, { pide: 'pide', peso: 'peso', persona: 'espera', dura: 'dura', opciones: 'opciones', artefacto: 'artefacto',
        destraba: 'destraba', vence: 'vence' });
    // lo de la forma común de una decisión (lo que destraba, hasta cuándo sirve): se saca del texto, como en telar
    assert.deepEqual(declarado('opciones=a | b* · destraba=sale la cotización · vence=2026-11-20T18:00 · ¿cuál?'),
        { opciones: [{ texto: 'a' }, { texto: 'b', recomendada: true }], destraba: 'sale la cotización', vence: '2026-11-20T18:00', resto: '¿cuál?' });
    // las opciones de una decisión, separadas por « | », la recomendada con «*»; lo que dejó hecho, una ruta o un enlace
    assert.deepEqual(declarado('pide=decidir · opciones=el 12% | un 8%* | consultarlo · artefacto=casa/cotizacion.md · falta: ¿cuál?'),
        { pide: 'decidir', opciones: [{ texto: 'el 12%' }, { texto: 'un 8%', recomendada: true }, { texto: 'consultarlo' }], artefacto: 'casa/cotizacion.md', resto: 'falta: ¿cuál?' });
    assert.equal(declarado('opciones= | * · x').opciones, undefined, 'sin opciones de verdad, nada');
    // en una línea [avance]: el formato de los agentes, con la marca delante o sin ella (como lo da `telar esperas`)
    const linea = 'preparado: pide=aprobar · peso=alto (renueva el contrato) · 17-nov: la propuesta está lista · falta: ¿la mando?';
    assert.deepEqual(declarado(linea), { pide: 'aprobar', peso: 'alto', porque: 'renueva el contrato', resto: '17-nov: la propuesta está lista · falta: ¿la mando?' });
    assert.deepEqual(declarado(linea.replace('preparado: ', '')), declarado(linea), 'sin la marca, igual');
    assert.match(linea, /^(\S+): pide=([\w-]+) · peso=(alto|medio|bajo)(?: \(([^)]*)\))? · /, 'la línea calza con la regex del formato acordado');
    assert.deepEqual(PIDES, ['decidir', 'hacer'], 'dos');
    assert.deepEqual(declarado('cerrar:hecha: pide=cerrar · peso=bajo · ya llegó'), { pide: 'cerrar', peso: 'bajo', resto: 'ya llegó' }, 'la marca con dos puntos');
    assert.equal(declarado('pide=hacer-tu · la firma').pide, 'hacer', '«hacer-tu», la palabra de antes, es hacer');
    assert.equal(declarado('pide=hacer · la firma').pide, 'hacer');
    assert.equal(declarado('pide=delegar · x').pide, undefined, 'delegar y esperar, no');
    assert.deepEqual(declarado('pide=decidir · peso=medio · espera=el colegio · dura=2026-11-20 · ¿12%?'),
        { pide: 'decidir', peso: 'medio', persona: 'el colegio', dura: '2026-11-20', resto: '¿12%?' }, 'quién espera y la fecha dura (provisorios)');
    assert.deepEqual(declarado('peso=alto · pide=hacer-tu · lo demás'), { peso: 'alto', pide: 'hacer', resto: 'lo demás' }, 'en cualquier orden');
    assert.deepEqual(declarado('pide=quizás · peso=enorme · dura=pronto · resto'), { resto: 'resto' }, 'lo que no se entiende no cuenta, pero no corta');
    assert.deepEqual(declarado('16-nov 11:00: sin cambios · falta: ¿la cierro?'), { resto: '16-nov 11:00: sin cambios · falta: ¿la cierro?' }, 'sin nada declarado: todo es resto');
    assert.deepEqual(declarado('nota: x=1 · y'), { resto: 'nota: x=1 · y' }, 'un clave=valor que no es de los nuestros no es lo declarado');
    assert.deepEqual(declarado(''), { resto: '' });
    // en el resumen de una pregunta: «peso: alto (porqué)» en las primeras líneas
    assert.deepEqual(declaradoEnResumen('peso: alto (cierra el trimestre)\nLa reseña está lista.'), { peso: 'alto', porque: 'cierra el trimestre', resto: 'La reseña está lista.' });
    assert.deepEqual(declaradoEnResumen('Nota: algo\npeso: alto'), { resto: 'Nota: algo\npeso: alto' }, 'solo al principio');
    // de una espera: de su línea [avance] (campos.texto) o del resumen de su pregunta; lo demás no declara nada
    const e = (direccion, clase, desde, campos = {}, mas = {}) => ({ direccion, tipo: direccion.split(':')[0], clase, desde, titulo: '', resumen: '', enlaces: [], campos, ...mas });
    assert.equal(declaradoDe(e('tarea:T1', 'avance:preparado', '', { texto: 'peso=alto · listo' })).peso, 'alto');
    assert.equal(declaradoDe(e('pregunta:r/x', 'decide', '', { secciones: { resumen: 'peso: bajo\nx' } }, { resumen: 'x' })).peso, 'bajo', 'del resumen entero');
    assert.equal(declaradoDe(e('pregunta:r/x', 'decide', '', {}, { resumen: 'peso: medio\nx' })).peso, 'medio', 'o del corto');
    // la vía, una de dos: hacer, o decidir (elegir, dar el visto bueno a un borrador y cerrar algo son todas una elección). La
    // dice telar (`via`); si no, la que declara el agente, también con las de antes; sin declararla, su forma: lo «preparado»
    // de antes era algo que hacer, y lo demás se decide
    assert.deepEqual(['avance:pregunta', 'avance:preparado', 'avance:cerrar', 'avance:choca', 'decide', 'archivar'].map(c => viaDe(e('x:1', c, ''))),
        ['decidir', 'hacer', 'decidir', 'decidir', 'decidir', 'decidir']);
    assert.equal(viaDe(e('tarea:T1', 'avance:preparado', '', { texto: 'pide=decidir · falta: ¿a o b?' })), 'decidir', 'lo declarado manda');
    assert.equal(viaDe(e('tarea:T1', 'avance:cerrar', '', { texto: 'pide=aprobar · x' })), 'decidir', 'aprobar es decidir');
    assert.equal(viaDe(e('tarea:T1', 'avance:pregunta', '', { texto: 'pide=hacer-tu · x' })), 'hacer', 'la palabra de antes');
    assert.equal(viaDe(e('tarea:T1', 'avance:preparado', '', { texto: 'pide=decidir · x' }, { via: 'hacer' })), 'hacer', 'la que dice telar manda');
    // las señales de una espera: un hilo espera si es un hilo detenido; lo que un agente dejó, no
    assert.deepEqual([...ALGUIEN_ESPERA], ['permiso', 'pregunta']);
    const plan = new Set(['T28']);
    assert.equal(deEspera(e('permiso:Faro', 'permiso', '2026-11-17T11:00:00'), plan, AHORA).espera, true);
    assert.equal(deEspera(e('tarea:T3', 'avance:pregunta', '2026-11-17'), plan, AHORA).espera, false, 'una pregunta en una tarea no bloquea a nadie');
    assert.equal(deEspera(e('pregunta:casa/x', 'decide', '2026-11-17'), plan, AHORA).espera, false);
    const t28 = deEspera(e('tarea:t28@servidor', 'avance:preparado', '2026-11-16T09:00:00', { vence: '2026-11-20', prioridad: 0 }), plan, AHORA);
    assert.deepEqual(t28, { espera: false, dias: 3, plan: true, desde: Date.parse('2026-11-16T09:00:00') }, 'su vence, el plan por su código, desde cuándo');
    assert.equal(deEspera(e('tarea:T5', 'avance:pregunta', ''), plan, AHORA).desde, null, 'sin desde: no se sabe');
    const conTodo = deEspera(e('tarea:T6', 'avance:pregunta', '2026-11-16', { texto: 'pide=decidir · peso=alto (x) · espera=el colegio · dura=2026-11-19 · ¿sí?' }), plan, AHORA);
    assert.deepEqual([conTodo.peso, conTodo.persona, conTodo.dura], ['alto', 'el colegio', 2], 'lo declarado: el peso, quién espera y en cuántos días es la fecha dura');
    // la prioridad de una tarea no salta la fila: solo el peso; el de una decisión que no lo declara, su urgencia
    const declarada = e('pregunta:casa/nueva', 'decide', '2026-11-17T10:00:00', { urgencia: 'alta' });
    const vieja = e('tarea:T7', 'avance:pregunta', '2026-11-10T10:00:00', { prioridad: 1 });
    assert.deepEqual(ordenar([vieja, declarada], x => deEspera(x, plan, AHORA)).map(x => x.direccion), ['pregunta:casa/nueva', 'tarea:T7']);
    // las decisiones, en el suyo: la fecha dura más próxima, el peso y la que espera hace más; y todas, también la deuda
    const s = (id, campos, desde = '2026-11-16T10:00:00') => e(`pregunta:casa/${id}`, 'decide', desde, campos);
    const enOrden = ordenarDecisiones([s('baja', { urgencia: 'baja' }), s('sin', {}), s('media-vieja', { urgencia: 'media' }, '2026-11-01T10:00:00'), s('alta', { urgencia: 'alta' }),
        s('dura-lejos', { dura: '2026-12-01', urgencia: 'alta' }), s('dura-cerca', { dura: '2026-11-19', urgencia: 'baja' }), s('sin-fecha', { urgencia: 'media' }, ''),
        s('deuda', { vence: '2026-08-01', urgencia: 'baja' }, '2026-07-01')], x => deEspera(x, plan, AHORA));
    assert.deepEqual(enOrden.map(x => x.direccion.slice(14)), ['dura-cerca', 'dura-lejos', 'alta', 'media-vieja', 'sin', 'sin-fecha', 'deuda', 'baja']);
    const pesada = e('pregunta:casa/pesada', 'decide', '2026-11-17T10:00:00', {}, { resumen: 'peso: alto (x)\ny' });
    assert.deepEqual(ordenar([vieja, pesada], x => deEspera(x, plan, AHORA)).map(x => x.direccion), ['pregunta:casa/pesada', 'tarea:T7'], 'el peso, sí');
    // las de un pendiente (`telar hoy`): sus días, el plan por su código o su id, su estrella
    const pend = (ref, id, dias, estrella = false) => ({ ref, dias, fila: { id, estrella }, texto: '', hilo: '', cuando: '', enCurso: false, avance: '', urgencia: 0, urgente: false });
    assert.deepEqual(dePendiente(pend('T28', 'x', 2), plan), { dias: 2, plan: true, estrella: false, desde: null });
    assert.equal(dePendiente(pend('', 't28', null), plan).plan, true, 'por su id');
    assert.equal(nivel(dePendiente(pend('T1', 'T1', -60, true), plan)), 'hoy', 'con estrella, la deuda entra');
}
// 15. Táctica (componentes/tactica.ts): Decidir (con su tecla), las tres primeras en una línea y «+N más en decisiones»; un
// hilo detenido, en su tarjeta (qué pasa, por qué es suya, el material, «leer más» y una fila por opción); lo contestado que espera al agente (con la próxima pasada y «revisar ya»);
// el único número; Hacer (lo que tiene un impedimento, con él a la vista, y lo de hoy), lo libre, sin plan, las
// disposiciones y el pie
{
    const T = await armar('tactica');
    const { tactica, barraTactica, porDecidir, queCabe, tarjetaDecision, filaDecision, filaContestada, filaQuehacer, piezaPeso, TOPE_DECIDIR, TOPE_PEDIDAS, TOPE_HACER,
        TOPE_CONTESTADAS, CONTESTADAS, DESPUES, DISPOSICIONES, DECIDIR, minutos } = T;
    assert.deepEqual([TOPE_DECIDIR, TOPE_PEDIDAS, TOPE_HACER], [3, 6, 3]);
    assert.deepEqual(DISPOSICIONES.map(d => d.clave), ['columna', 'lado', 'franja']);
    assert.equal(`${DECIDIR.clave}:${DECIDIR.tecla}`, 'decidir:1', 'una sola vía, con su tecla');
    const d = (i, mas = {}) => ({ id: `tarea:T${i}`, titulo: `decisión ${i}`, porque: { texto: 'vence hoy' }, ...mas });
    const q = (i, mas = {}) => ({ tipo: 'tarea', id: `tarea:T${50 + i}`, titulo: `tarea ${i}`, porque: { texto: 'el plan: hoy' }, ...mas });
    const ahora = { tipo: 'reunion', titulo: 'Comité', cuando: '15:00–16:00', queda: 40, que: 'se decide: el presupuesto', datos: [{ texto: '4 personas' }] };
    const resto = [{ clave: 'tareas', nombre: 'tareas', cuenta: 54 }, { clave: 'correo', nombre: 'correos', cuenta: 0 }];
    const base = { ahora, decidir: [d(10), d(11), d(20)], hacer: [q(1)], resto };
    const cuenta = (html, clase) => html.split(`class="item ${clase}`).length - 1;
    // Decidir: su cabecera (cuántas y su tecla: un clic las recorre); vacío, lo dice
    const lado = tactica(base);
    assert.match(lado, /<section class="tac-bloque tac-via tac-via-decidir"><div class="tac-cab tac-via-cab" data-accion="tactica-via" data-valor="decidir"[^>]*>.*· 3<\/span><span class="tac-tope tac-tecla">1<\/span>/s);
    assert.match(tactica({ ...base, decidir: [] }), /tac-via-decidir vacia"><div class="tac-cab"><span class="tac-nombre">decidir<\/span><\/div>.*nada por decidir/s, 'vacío: sin clic');
    // Hacer: primero lo que es suyo por un impedimento, que va delante con su detalle tras el título; después lo de hoy
    const conPedido = tactica({ ...base, pedidas: [q(8, { impedimento: { que: 'pago', detalle: 'con la tarjeta' }, tamano: 'rapida', donde: 'casa' }), q(9, { impedimento: { que: 'firma' }, donde: 'casa' })] });
    const hc = conPedido.slice(conPedido.indexOf('tac-hacer'));
    assert.match(hc, /^tac-hacer"><div class="tac-cab"[^>]*><span class="tac-nombre">hacer<\/span><span class="tac-cuantas">· 3<\/span><\/div>/, 'cuenta lo que lista: lo del impedimento y lo de hoy');
    assert.match(hc, /item-prefijo tono-atencion"[^>]*>pago<\/span> <span class="item-titulo">tarea 8<\/span> <span class="item-sufijo tono-tenue">· con la tarjeta</, 'el impedimento, a la vista');
    assert.match(hc, /item-prefijo tono-atencion"[^>]*>firma<\/span> <span class="item-titulo">tarea 9<\/span> <span class="item-sufijo tono-tenue">· casa</, 'sin detalle, dónde');
    assert.ok(hc.indexOf('tarea 9') < hc.indexOf('tac-hoy') && hc.indexOf('tac-hoy') < hc.indexOf('tarea 1<'), 'lo del impedimento, después lo de hoy');
    assert.ok(!lado.includes('tac-hoy') && /tac-hacer"><div class="tac-cab"[^>]*><span class="tac-nombre">hacer<\/span><span class="tac-cuantas">· 1</.test(lado), 'sin ninguno, lo de hoy, con su número');
    assert.match(tactica({ ...base, hacer: [] }), /<span class="tac-nombre">hacer<\/span><\/div>/, 'sin nada, sin número');
    const ocho = Array.from({ length: 8 }, (_, i) => q(i, { impedimento: { que: 'pago' } }));
    assert.equal(cuenta(tactica({ ...base, hacer: [], pedidas: ocho }), 'tac-quehacer'), 6);
    assert.match(tactica({ ...base, hacer: [], pedidas: ocho }), /data-accion="tactica-cuenta" data-valor="todas:hacer"[^>]*>.*\+2 más/s);
    assert.equal(cuenta(tactica({ ...base, hacer: [], pedidas: ocho, abiertas: ['todas:hacer'] }), 'tac-quehacer'), 8, 'desplegadas, todas');
    // el tope: las tres primeras, una línea cada una; las demás, en la pestaña «decisiones», adonde lleva «+N más»
    const muchas = tactica({ ...base, decidir: Array.from({ length: 6 }, (_, i) => d(i)), hacer: Array.from({ length: 5 }, (_, i) => q(i)) });
    assert.equal(cuenta(muchas, 'tac-decision'), 3, 'las tres primeras');
    assert.ok(muchas.includes('· 6</span><span class="tac-tope tac-tecla">'), 'la cabecera cuenta todas');
    assert.equal(cuenta(muchas, 'tac-quehacer'), 3, 'hasta tres por hacer');
    assert.match(muchas, /data-accion="tactica-todo" data-valor="decidir"[^>]*>.*\+3 más<\/span> <span class="item-sufijo tono-tenue">en decisiones/s);
    assert.match(muchas, /tac-hacer"><div class="tac-cab"[^>]*>.*?· 5<.*data-accion="tactica-todo" data-valor="hacer".*\+2 más/s, '+2 más por hacer, y su número las cuenta');
    // lo que dejaste para después («ahora no»): al final de Decidir, una línea tenue que lo despliega; cada una con cuándo
    // vuelve y «volver a táctica»; un clic en una la contesta ahora
    const despues = [{ id: 'tarea:T9', titulo: 'El boletín de diciembre', vuelve: 'mañana a las 06:00' }, { id: 'tarea:T10', titulo: 'La nota', vuelve: 'mañana a las 06:00', maquina: 'servidor' }];
    const plegado = tactica({ ...base, despues });
    const vs = plegado.slice(plegado.indexOf('tac-vias'), plegado.indexOf('tac-hacer'));
    assert.match(vs, new RegExp(`tac-despues-bloque"><div class="item tac-mas tac-despues" data-accion="tactica-cuenta" data-valor="${DESPUES}"[^>]*>.*2 para después`, 's'), 'al final de Decidir');
    assert.ok(!plegado.includes('tactica-volver') && !plegado.includes('El boletín de diciembre'), 'plegado: solo la línea');
    const abiertoD = tactica({ ...base, despues, abiertas: [DESPUES] });
    assert.match(abiertoD, /data-accion="tactica-contestar" data-valor="tarea:T9".*El boletín de diciembre.*vuelve mañana a las 06:00.*data-accion="tactica-volver" data-valor="tarea:T9"[^>]*>volver a táctica/s);
    assert.match(abiertoD, /data-valor="tarea:T10".*en servidor/s, 'la de otra máquina lo dice');
    assert.ok(!tactica(base).includes('para después'), 'sin nada para después, nada');
    assert.equal(barraTactica({ ...base, despues }).ayuda, barraTactica(base).ayuda, 'lo de para después no cuenta como por decidir');
    assert.ok(!tactica(base).includes('más</span>'), 'bajo el tope, sin «+N más»');
    // una decisión en su línea: su peso, por qué es suya en una palabra, lo que hay que decidir y la tarea; un clic la abre, y
    // desde ella no se contesta: solo se puede decir que ya no aplica
    const l = filaDecision(d(3, { titulo: '¿Sale así?', peso: { nivel: 'alto', porque: 'el pedido del año' }, cortos: ['terceros', 'irreversible'], motivos: ['sale a otras personas'],
        tarea: { titulo: 'La carta', direccion: 'tarea:T80' }, de: 'Faro', escribiste: 'hace 5 min', retirable: true,
        filas: [{ id: 'a', texto: 'Enviarla', verbo: 'contestar', accion: 'tactica-responder', valor: 'x' }] }));
    assert.match(l, /^<div class="item tac-decision" data-accion="tactica-contestar" data-valor="tarea:T3"/);
    assert.match(l, /title="peso alto: el pedido del año"><span class="circulo tam-chico".*item-prefijo tono-tenue">terceros · irreversible<\/span> <span class="item-titulo">¿Sale así\?<\/span> <span class="item-sufijo tono-tenue">· La carta</s);
    assert.match(l, /class="tac-escribiste"[^>]*>le escribiste al hilo hace 5 min<.*vence hoy/s, 'el hecho, y por qué está donde está');
    assert.ok(!l.includes('tactica-responder') && !l.includes('Enviarla'), 'desde la línea no se contesta');
    assert.match(l, /data-accion="tactica-no-aplica" data-valor="tarea:T3".*data-accion="tactica-ver" data-valor="tarea:T80"/s, 'ya no aplica, y abrir su tarea');
    assert.ok(!l.includes('class="tac-de"') && /class="tac-de"[^>]*>Faro</.test(filaDecision(d(3, { de: 'Faro' }), true)), 'quién la plantea, a la vista en la pestaña; en Táctica, en el globo');
    assert.ok(!filaDecision(d(3)).includes('tactica-no-aplica'), 'la que no es de telar no se retira desde aquí');
    assert.match(filaDecision(d(3, { sinTarea: true, sinContexto: true })), /tac-marca"[^>]*>sin tarea<.*tac-marca"[^>]*>sin contexto</s, 'una de antes, con sus marcas');
    assert.match(filaDecision(d(3, { peso: { nivel: 'medio', urgencia: true } })), /title="urgencia media"/, 'sin peso declarado, la urgencia con que se planteó');
    assert.match(filaDecision(d(3, { titulo: 'La carta', tarea: { titulo: 'La carta', direccion: 'tarea:T80' }, donde: 'Boletín' })), /item-sufijo tono-tenue">· Boletín</, 'la tarea no se repite');
    const lEnvio = filaDecision(d(3, { envio: { estado: 'enviando', fila: 'x' }, retirable: true }));
    assert.ok(/mov-gira/.test(lEnvio) && !lEnvio.includes('tactica-no-aplica'), 'mandándose: gira, y no se vuelve a apretar');
    assert.match(filaDecision(d(3, { envio: { estado: 'falla', texto: 'sin bus' } })), /tono-peligro" title="sin bus">no salió</);
    // los hilos detenidos van arriba de Decidir, en vivo, con su clase
    const conVivo = tactica({ ...base, vivo: [d(99, { palabra: 'permiso', tono: 'espera', porque: { texto: 'te espera', tono: 'espera' }, edad: '4m' })] });
    assert.ok(conVivo.indexOf('tac-vivo') < conVivo.indexOf('tac-via-decidir') && conVivo.includes('item-prefijo tono-espera">permiso'), 'el hilo detenido, primero');
    assert.match(conVivo, /tac-vivo.*<div class="tac-tarjetas"><div class="item tarjeta decision holgada tac-tarjeta">/s, 'también en una tarjeta');
    // cada una, una tarjeta de decisión (tarjeta.ts, con `filas`): lo que hay que decidir, qué pasa, lo
    // que está en juego (por qué es suya, el material, el peso, una fecha dura, de dónde viene y desde cuándo) y su porqué; «leer más»; y una
    // fila por acción, cada una un botón: la ranura, lo que dice entero (la recomendada, lo que hará), y el verbo
    const fila = (id, mas = {}) => ({ id, texto: `opción ${id}`, verbo: 'responder', accion: 'tactica-responder', valor: JSON.stringify(['tarea:T3', id]), ...mas });
    const td = tarjetaDecision(d(3, {
        contexto: 'el colegio pide 300', peso: { nivel: 'alto', porque: 'el pedido del año' }, fuente: { texto: 'T3', direccion: 'tarea:T3' }, desde: 'hace 2 d',
        dura: 'fecha dura: vie 5', motivos: ['sale a otras personas', 'es irreversible'], material: [{ nombre: 'presupuesto.md', direccion: 'archivo:casa/presupuesto.md' }, { nombre: 'el borrador', direccion: 'https://ejemplo.org/b' }], leer: { abierto: false },
        filas: [fila('a', { recomendada: true }), fila('b', { nota: 'corre «x»', peligro: true }), { texto: 'Otra cosa…', verbo: 'abrir', icono: '✎', accion: 'tactica-otra', valor: 'tarea:T3' }],
    }));
    assert.match(td, /^<div class="item tarjeta decision holgada tac-tarjeta"><div class="tarjeta-cabecera">.*title="peso alto: el pedido del año"><span class="circulo tam-chico".*<span class="item-titulo">decisión 3<\/span>/s);
    assert.ok(!/^<div[^>]*data-accion/.test(td), 'la tarjeta entera no se aprieta: sus filas, sí');
    assert.match(td, /<div class="tarjeta-cuerpo">el colegio pide 300<\/div><div class="tarjeta-pie">/, 'el contexto');
    assert.match(td, /sale a otras personas · es irreversible<.*data-accion="tactica-ver" data-valor="archivo:casa\/presupuesto.md"[^>]*>.*presupuesto.md<\/a>.*data-valor="https:\/\/ejemplo.org\/b"[^>]*>.*el borrador<\/a>.*>peso alto: el pedido del año<.*tono-atencion">fecha dura: vie 5<.*data-accion="tactica-ver" data-valor="tarea:T3"[^>]*>T3<\/a>.*>hace 2 d<.*tarjeta-fin.*vence hoy/s,
        'por qué es suya, el material, el peso, la fecha dura, de dónde viene, desde cuándo y, al final, su porqué');
    assert.ok(!td.includes('llegó sin contexto') && tarjetaDecision(d(3, { sinContexto: true })).includes('llegó sin contexto'), 'una de antes lo dice');
    assert.match(tarjetaDecision(d(3, { filas: [fila('a', { irreversible: true, nota: 'le llega a 340' })] })), /opción a <span class="tarjeta-fila-firme"[^>]*>no se deshace<\/span><\/span><span class="tarjeta-fila-nota">le llega a 340</, 'lo que no se deshace, marcado');
    assert.match(td, /<div class="tarjeta-leer"><button type="button" class="tarjeta-leer-boton" data-accion="tactica-leer" data-valor="tarea:T3" aria-expanded="false"[^>]*><span class="i">[^<]*<\/span> leer más<\/button><\/div>/, 'leer más, plegado: un botón');
    assert.match(td, /<div class="tarjeta-filas"><button type="button" class="tarjeta-fila" data-accion="tactica-responder" data-valor="\[&quot;tarea:T3&quot;,&quot;a&quot;\]">.*opción a <span class="tarjeta-fila-rec"[^>]*><span class="i">[^<]*<\/span> recomendada<\/span>.*tarjeta-fila-verbo">responder</s);
    assert.match(td, /class="tarjeta-fila peligro"[^>]*>.*opción b<\/span><span class="tarjeta-fila-nota">corre «x»<\/span>/s, 'lo que quita, en peligro; lo que hará, debajo');
    assert.match(td, /class="tarjeta-fila con-icono" data-accion="tactica-otra" data-valor="tarea:T3">.*<span class="i">✎<\/span>.*Otra cosa….*>abrir<\/span><\/button><\/div><\/div>$/s, 'al final, otra respuesta');
    assert.equal(td.split('<button type="button" class="tarjeta-fila').length - 1, 3, 'una fila por acción');
    assert.match(tarjetaDecision(d(6, { como: 'hecha' })), /item-prefijo tono-tenue">hecha<\/span> <span class="item-titulo">decisión 6/, 'cerrar: cómo, delante');
    // «leer más» abierto, con lo que trae; mientras se manda una fila, gira y las demás esperan; si no salió, lo dice
    const abierta = tarjetaDecision(d(4, { leer: { abierto: true, html: '<p>todo</p>' }, filas: [fila('a')] }));
    assert.match(abierta, /<div class="tarjeta-leer abierta"><button [^>]*aria-expanded="true" title="plegarlo">.*<div class="tarjeta-leer-cuerpo"><p>todo<\/p><\/div><\/div><div class="tarjeta-filas">/s);
    const enviando = tarjetaDecision(d(4, { filas: [fila('a'), fila('b')], envio: { estado: 'enviando', fila: 'b' } }));
    assert.match(enviando, /class="item tarjeta decision holgada enviando /);
    assert.match(enviando, /class="tarjeta-fila"[^>]*&quot;a&quot;\]" disabled>.*class="tarjeta-fila en-curso"[^>]*&quot;b&quot;\]" disabled><span class="item-inicio"><span class="item-ranura tarjeta-fila-marca"><span class="circulo[^"]*mov-gira/s);
    assert.match(tarjetaDecision(d(4, { filas: [fila('a')], envio: { estado: 'falla', texto: 'sin bus' } })),
        /<p class="tarjeta-filas-aviso falla" role="status">No se hizo: sin bus<\/p><div class="tarjeta-filas"><button type="button" class="tarjeta-fila" data-accion/, 'no salió: lo dice, y se puede volver a apretar');
    // la de otra respuesta, escrita ahí (tarjeta.ts, `filaCampo`): no es un botón; su ícono, el campo con su placeholder y
    // lo escrito (escapado), sin nota debajo aunque la traiga (basta el placeholder), y a la derecha abrirla en «Contestar» y
    // enviar (en el acento si hay algo)
    const campo = (escrito, mas = {}) => ({ id: '\u0000escrita', texto: 'considera esto…', nota: 'una nota que no se muestra', verbo: 'responder', icono: '✎',
        accion: 'tactica-escrito', valor: 'tarea:T3', campo: { llave: 'tarea:T3', escrito, guardar: true, abrir: { accion: 'tactica-otra', valor: 'tarea:T3', ayuda: 'abrirla en «Contestar»' } }, ...mas });
    const conCampo = tarjetaDecision(d(5, { filas: [fila('a'), campo('que diga <24>\ny nada más')] }));
    assert.match(conCampo, /<div class="tarjeta-fila tarjeta-fila-campo"><span class="item-inicio"><span class="item-ranura tarjeta-fila-marca"><span class="i">✎<\/span>/, 'una fila, no un botón');
    assert.match(conCampo, /<textarea class="tarjeta-campo" rows="1" data-campo="tarea:T3" data-guardar aria-label="considera esto…" placeholder="considera esto…">que diga &lt;24&gt;\ny nada más<\/textarea><\/span><span class="tarjeta-campo-pie"><span class="tarjeta-campo-fin">/,
        'el campo y, después, solo los íconos (en el teléfono, una fila bajo el campo)');
    assert.ok(!conCampo.includes('una nota que no se muestra'), 'sin la nota de ayuda: solo el placeholder');
    assert.match(conCampo, /<button type="button" class="tarjeta-campo-abrir" data-accion="tactica-otra" data-valor="tarea:T3" title="abrirla en «Contestar»"/, 'abrirla entera, con su globo');
    assert.match(conCampo, /<button type="button" class="tarjeta-campo-enviar listo" data-accion="tactica-escrito" data-valor="tarea:T3" title="responder \(⏎\)" aria-label="responder">/, 'enviar, listo con algo escrito');
    assert.ok(!/tarjeta-campo-enviar listo/.test(tarjetaDecision(d(5, { filas: [campo('  ')] }))), 'sin nada escrito, enviar no está listo');
    assert.ok(!/data-guardar/.test(tarjetaDecision(d(5, { filas: [campo('', { campo: { llave: 'x', abrir: { accion: 'a', valor: '', ayuda: '' } } })] }))), 'sin guardar (catálogo, ensayo)');
    // mandándose lo escrito: gira, el campo y sus botones quietos, las demás esperan; si no salió, lo dice y lo escrito queda
    const mandando = tarjetaDecision(d(5, { filas: [fila('a'), campo('listo')], envio: { estado: 'enviando', fila: '\u0000escrita' } }));
    assert.match(mandando, /class="tarjeta-fila tarjeta-fila-campo en-curso apagada"><span class="item-inicio"><span class="item-ranura tarjeta-fila-marca"><span class="circulo[^"]*mov-gira/);
    assert.match(mandando, /<textarea [^>]*disabled>listo<\/textarea>.*tarjeta-campo-abrir[^>]* disabled>.*tarjeta-campo-enviar[^>]* disabled>/s);
    assert.match(mandando, /class="tarjeta-fila"[^>]*&quot;a&quot;\]" disabled>/, 'las demás esperan');
    assert.match(tarjetaDecision(d(5, { filas: [campo('listo')], envio: { estado: 'falla', texto: 'sin bus' } })),
        /No se hizo: sin bus<\/p>.*<textarea [^>]*>listo<\/textarea>/s, 'no salió: lo dice, y lo escrito queda para volver a mandarlo');
    // si un hilo espera, su porqué dice también hace cuánto; de una tarea, otra fecha antes de «abrirla donde vive»
    assert.match(tarjetaDecision(d(9, { edad: '2h', porque: { texto: 'te espera', tono: 'espera' } })), /<span class="tac-porque tono-espera">te espera<\/span><span class="tac-edad"> · 2h<\/span>/);
    const conAcciones = tarjetaDecision(d(9, { acciones: [{ accion: 'tactica-fecha', icono: 'F', datos: { valor: 'v' }, ayuda: 'otra fecha' }] }));
    assert.ok(conAcciones.indexOf('data-accion="tactica-fecha"') < conAcciones.indexOf('data-accion="tactica-ver"'), 'la fecha, y abrirla');
    // el peso: un círculo chico en la primera ranura, sin color (alto lleno, medio a medias, bajo un aro); sin peso, nada
    assert.deepEqual(['alto', 'medio', 'bajo'].map(n => piezaPeso({ nivel: n }).circulo), [{ tam: 'chico', lleno: 1 }, { tam: 'chico', lleno: .5 }, { tam: 'chico', lleno: 0 }]);
    assert.equal(piezaPeso({ nivel: 'alto', porque: 'el pedido del año' }).ayuda, 'peso alto: el pedido del año');
    assert.equal(piezaPeso({ nivel: 'alto' }).tono, undefined, 'sin color: el color es para la urgencia');
    assert.equal(piezaPeso(undefined), null);
    // lo contestado que espera al agente: la tarea, lo que se contestó y cuándo; un aro violeta (le toca al agente) y, al
    // final y siempre a la vista, «revisar ya» en violeta. Un clic en la fila la abre donde vive
    const k = (i, mas = {}) => ({ id: `tarea:T${i}`, titulo: `tarea ${i}`, respuesta: `dije ${i}`, cuando: '11:20', ...mas });
    const fc = filaContestada(k(1), 'Avances');
    assert.match(fc, /^<div class="item tac-contestada" data-accion="tactica-ver" data-valor="tarea:T1"/);
    assert.match(fc, /<span class="item-ranura tono-agente" title="contestada: le toca al agente"><span class="circulo[^"]*" style="--lleno: 0%">/, 'un aro violeta');
    assert.match(fc, /item-titulo">tarea 1<\/span> <span class="item-sufijo tono-tenue">· dije 1<\/span>.*item-meta"[^>]*>11:20</s, 'la tarea, lo contestado y la hora');
    assert.match(fc, /<span class="item-accion cuadrada tono-agente" data-accion="tactica-revisar" data-valor="tarea:T1" title="revisar ya: encargársela a Avances ahora, sin esperar la próxima pasada">/,
        'revisar ya: un ícono violeta, fijo, con su globo');
    assert.ok(!fc.includes('item-acciones'), 'nada que aparezca solo al pasar el mouse');
    // encargada: a medias, la hora en violeta, y «revisar ya» apagado (no se encarga dos veces seguidas); en camino, gira;
    // si no salió, un aro rojo y se puede volver a apretar
    const enc = filaContestada(k(2, { encargada: '11:42' }));
    assert.match(enc, /item-ranura tono-agente" title="encargada a las 11:42: el agente la tiene"><span class="circulo[^"]*" style="--lleno: 50%">/);
    assert.match(enc, /item-meta tono-agente"[^>]*>encargada 11:42</);
    assert.match(enc, /item-accion cuadrada tono-tenue" data-accion="tactica-revisar"[^>]*title="ya se la encargaste a las 11:42: no se encarga dos veces seguidas"/);
    assert.match(filaContestada(k(3, { encargando: true })), /class="circulo[^"]* mov-gira".*item-meta tono-tenue">encargando</s);
    const fallo = filaContestada(k(4, { fallo: 'sin bus' }));
    assert.match(fallo, /item-ranura tono-peligro" title="«revisar ya» no salió: sin bus".*item-meta tono-peligro" title="sin bus">no salió<.*tono-agente" data-accion="tactica-revisar"/s);
    // el grupo: al final de Decidir, con cuántas y la próxima pasada (su color si importa); hasta el tope, y lo demás al desplegar
    const pasada = { texto: 'próxima pasada 13:00', ayuda: 'la próxima vez que corre «avanzar»' };
    const conC = tactica({ ...base, contestadas: [k(1), k(2)], pasada });
    assert.match(conC, /<section class="tac-bloque tac-contestadas"><div class="tac-cab tac-contestadas-cab"[^>]*><span class="tac-nombre">contestadas<\/span><span class="tac-cuantas">· 2 esperando al agente<\/span><span class="tac-tope tac-pasada" title="la próxima vez que corre «avanzar»">próxima pasada 13:00<\/span><\/div>/);
    assert.ok(conC.indexOf('tac-via-decidir') < conC.indexOf('tac-contestadas') && conC.indexOf('tac-contestadas') < conC.indexOf('tac-hacer'), 'al final de Decidir');
    assert.match(tactica({ ...base, contestadas: [k(1)], pasada: { texto: 'pasando ahora', tono: 'agente', ayuda: 'x' } }), /tac-tope tac-pasada tono-agente"/);
    assert.ok(!tactica({ ...base, contestadas: [k(1)] }).includes('tac-pasada'), 'sin leer la pasada, no dice nada');
    assert.ok(!lado.includes('tac-contestadas'), 'sin nada contestado, no se ve');
    const siete = Array.from({ length: TOPE_CONTESTADAS + 2 }, (_, i) => k(i));
    assert.equal(cuenta(tactica({ ...base, contestadas: siete }), 'tac-contestada'), TOPE_CONTESTADAS);
    assert.match(tactica({ ...base, contestadas: siete }), new RegExp(`data-accion="tactica-cuenta" data-valor="${CONTESTADAS}".*\\+2 más`, 's'));
    const todas = tactica({ ...base, contestadas: siete, abiertas: [CONTESTADAS] });
    assert.equal(cuenta(todas, 'tac-contestada'), TOPE_CONTESTADAS + 2, 'desplegadas, todas');
    assert.match(todas, /data-valor="contestadas".*>menos</s);
    // cuántas esperan: las decisiones y los hilos detenidos (lo de Hacer no cuenta: no se decide)
    assert.equal(porDecidir([d(1), d(2)], [d(3)]), 3);
    // en el globo del título, no a la vista: la barra lleva solo el título y los botones (prueba:pantalla)
    assert.match(barraTactica(base).ayuda, /^3 por decidir, con los hilos detenidos$/);
    assert.equal(barraTactica({ ...base, decidir: [] }).ayuda, 'nada por decidir', 'sin nada, sin número');
    assert.ok(!('resumenHtml' in barraTactica(base)), 'sin resumen');
    assert.match(tactica({ ...base, decidir: [] }), /tac-nada.*nada por decidir/s, 'lo dice en una fila');
    // Hacer: una reunión con su hora y lo que pide; una tarea con su tamaño delante (no se corta con el título)
    const reunion = filaQuehacer({ tipo: 'reunion', id: 'evento:15:00', titulo: 'Comité', hora: '15:00', nota: 'prepararla' });
    assert.match(reunion, /data-accion="tactica-evento".*item-prefijo tono-acento">15:00<\/span> <span class="item-titulo">Comité/s);
    assert.match(reunion, /item-meta tono-atencion">prepararla/, 'lo que pide, al final');
    assert.match(filaQuehacer(q(1, { tamano: 'rapida' })), /item-prefijo tono-tenue">rápida<\/span> <span class="item-titulo">tarea 1/);
    assert.match(filaQuehacer(q(1, { tamano: 'larga' })), /item-prefijo tono-tenue">larga</);
    // sin plan, lo dice
    assert.match(tactica({ ...base, sinPlan: true }), /tac-sin-plan.*sin plan de hoy/s);
    assert.ok(!tactica({ ...base, sinPlan: true }).includes('tactica-planear'), 'sin pestaña del plan, la línea no lleva a ninguna parte');
    assert.ok(!tactica(base).includes('sin plan de hoy'));
    // las disposiciones: en columna y lado a lado, Ahora con su cabecera y su ficha (una tarjeta); en la franja, una línea
    // que se abre
    assert.match(tactica({ ...base, disposicion: 'columna' }), /^<div class="tactica disp-columna">/);
    assert.match(lado, /^<div class="tactica disp-lado"><section class="tac-bloque tac-ahora"><div class="tac-cab"><span class="tac-nombre">ahora/, 'de fábrica, lado a lado');
    assert.match(lado, /class="item tarjeta tac-ficha".*se decide: el presupuesto.*quedan 40min/s, 'la ficha: lo que se decide y cuánto queda');
    assert.ok(lado.indexOf('tac-vias') < lado.indexOf('tac-hacer') && lado.indexOf('tac-hacer') < lado.indexOf('tac-pie'), 'las vías, Hacer y el pie');
    const franja = tactica({ ...base, disposicion: 'franja' });
    assert.match(franja, /tac-ahora en-franja.*class="item tac-franja" data-accion="tactica-franja" data-valor="abrir"/s);
    assert.ok(!franja.includes('tac-ficha'), 'cerrada, sin la ficha');
    assert.ok(tactica({ ...base, disposicion: 'franja', abierta: true }).includes('tac-ficha'), 'abierta, con la ficha');
    // Ahora desplegada (lo que era la pestaña «ahora»): con algo que desplegar, la cabecera es un botón (Tab y ⏎) y la ficha
    // también la alterna; plegada, nada más; desplegada, lo demás del bloque bajo la ficha, en el orden de «ahora»
    const det = { viene: '15:00 Comité · empieza en 40min',
        acciones: [{ texto: 'preparar o minuta', clic: { accion: 'reunion', valor: 'r' } }, { texto: 'entrar', url: 'https://x' }],
        ficha: { llevar: ['<b>a</b>'], riesgo: 'que no llegue' }, personas: Array.from({ length: 10 }, (_, i) => `P${i}`), lugar: 'sala 2',
        preparacion: { html: '<p>prep</p>', abrir: { accion: 'abrir-ruta', valor: 'casa/p.md' } },
        minuta: { html: '<p>min</p>', abrir: { accion: 'abrir-ruta', valor: 'casa/m.md' } }, tareas: [q(1)],
        proyecto: { nombre: 'Feria', abrir: { accion: 'proy-ir', valor: 'casa/feria' }, estado: '<p>est</p>', pendientes: [q(2), q(3)], total: 9 },
        foco: { paso: 'el índice', corto: true } };
    const plegadaA = tactica({ ...base, ahora: { ...ahora, detalle: det } });
    assert.match(plegadaA, /<section class="tac-bloque tac-ahora"><button type="button" class="tac-cab tac-ahora-cab" data-accion="tactica-ahora" data-valor="abrir" aria-expanded="false"/);
    assert.match(plegadaA, /tac-ficha.*data-accion="tactica-ahora"|data-accion="tactica-ahora"[^>]*tac-ficha/s, 'la ficha también la despliega');
    assert.ok(!plegadaA.includes('tac-ahora-mas'), 'plegada, como siempre');
    const abiertaA = tactica({ ...base, ahora: { ...ahora, detalle: det }, abierta: true });
    assert.match(abiertaA, /tac-ahora desplegada"><button[^>]*data-valor="cerrar" aria-expanded="true"/);
    const ordenA = ['tac-viene', 'tac-ahora-acciones', 'la ficha del plan', 'tac-personas', '>preparación<', 'de la minuta anterior', 'tareas del bloque · 1',
        '>Feria<', 'pendientes del proyecto · 9', '+7 más', 'foco del día'];
    const posA = ordenA.map(x => abiertaA.indexOf(x));
    assert.ok(posA.every((x, i) => x > 0 && (i === 0 || x > posA[i - 1])), `en su orden: ${ordenA.filter((_, i) => posA[i] < 0 || (i && posA[i] < posA[i - 1])).join(', ')}`);
    assert.match(abiertaA, /data-accion="reunion" data-valor="r"[^>]*>preparar o minuta<\/a><a data-url="https:\/\/x"/, 'prepararla y entrar');
    assert.match(abiertaA, /con P0, P1, P2, P3, P4, P5, P6, P7 y 2 más · sala 2/);
    assert.match(abiertaA, /tac-parte-abrir" data-accion="abrir-ruta" data-valor="casa\/p.md"/, 'la preparación, con «abrir»');
    assert.match(abiertaA, /tac-parte-abrir" data-accion="proy-ir" data-valor="casa\/feria"/, 'el proyecto, en proyectos');
    assert.ok(abiertaA.includes('&lt;b&gt;a') && !abiertaA.includes('<b>a'), 'lo de la ficha del plan se escapa');
    assert.ok(abiertaA.includes('<p>prep</p>') && abiertaA.includes('<p>est</p>'), 'los documentos van ya en html');
    assert.equal(cuenta(abiertaA.slice(abiertaA.indexOf('tac-ahora-mas'), abiertaA.indexOf('<div class="tac-par">')), 'tac-quehacer'), 3, 'la tarea del bloque y los dos pendientes, en filas como las de Hacer');
    assert.match(tactica({ ...base, ahora: { ...ahora, detalle: { cargando: true } }, abierta: true }), /tac-cargando">leyendo el proyecto…/);
    assert.match(tactica({ ...base, ahora: { ...ahora, detalle: {} }, abierta: true }), /nada más del bloque/);
    const sinDet = tactica({ ...base, abierta: true });
    assert.ok(!sinDet.includes('tac-ahora-cab') && !sinDet.includes('tac-ahora-mas') && !sinDet.includes('tactica-ahora'), 'sin nada que desplegar, como antes');
    const franjaA = tactica({ ...base, ahora: { ...ahora, detalle: det }, disposicion: 'franja', abierta: true });
    assert.ok(franjaA.includes('tac-ficha') && franjaA.includes('tac-ahora-mas'), 'en la franja, abierta: la ficha y lo demás');
    assert.equal(T.TOPE_PENDIENTES_AHORA, 6);
    // lo libre: cuánto, hasta qué, y lo que cabe
    const libre = tactica({ ...base, ahora: { tipo: 'libre', queda: 45, luego: '15:00 Comité', caben: 'las 3 decisiones (≈6min)' } });
    assert.match(libre, /libre<\/span> <span class="item-titulo">45min → 15:00 Comité.*caben<\/span> las 3 decisiones/s);
    // lo que cabe: primero decidir (dos minutos cada una), después las rápidas en su orden
    const rapida = (i) => q(i, { tamano: 'rapida', titulo: `rápida ${i}` });
    assert.equal(queCabe(45, 3, [q(0, { tamano: 'larga' }), rapida(1), rapida(2)]), 'las 3 decisiones (≈6min) y «rápida 1» (rápida)');
    assert.equal(queCabe(5, 4, []), '2 de las 4 decisiones (≈4min)', 'no caben todas');
    assert.equal(queCabe(70, 0, [rapida(1), rapida(2), rapida(3)]), '«rápida 1» (rápida) y «rápida 2» (rápida)');
    assert.equal(queCabe(30, 1, []), 'la decisión (≈2min)');
    assert.equal(queCabe(1, 1, [rapida(1)]), '', 'nada');
    assert.deepEqual([minutos(45), minutos(60), minutos(80)], ['45min', '1h', '1h 20']);
    // el pie: cada fuente con su cuenta (las vacías no), y ver todo
    assert.match(lado, /<div class="tac-pie">.*data-valor="tareas">54 tareas<\/a> · <a class="tac-ver-todo" data-accion="tactica-todo" data-valor=""/s);
    assert.ok(!lado.includes('0 correos'));
    // lo escrito se escapa
    const raro = tactica({ ...base, decidir: [d(1, { titulo: '<b>x</b>', tarea: { titulo: '<u>c</u>', direccion: 'tarea:T1' }, de: '<em>n</em>' })],
        vivo: [d(2, { contexto: '<q>k</q>', filas: [fila('"', { texto: '<s>o</s>', nota: '<em>n</em>' })] })], ahora: { ...ahora, que: '<i>y</i>' } });
    assert.ok(!raro.includes('<b>x') && !raro.includes('<i>y') && !raro.includes('<u>c') && !raro.includes('<s>o') && !raro.includes('<q>k') && !raro.includes('<em>n')
        && raro.includes('&lt;b&gt;x') && raro.includes('&lt;s&gt;o'), 'el título, la tarea, el contexto, las filas y la ficha');
}
// 16. táctica en la página (vistas/dashboard/tactica.ts): de qué cuenta es cada espera, lo que hay que decidir (no el
// título), el reparto (Decidir en su orden, los hilos detenidos arriba, lo que pide hacer a Hacer),
// lo que pide una reunión antes, Hacer (la próxima reunión solo si hay algo que preparar), Ahora,
// el pie, y todo junto con el día de mentira del catálogo
{
    const outfile = path.join(path.dirname(salida), 'tactica-vista.cjs');
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'vistas', 'dashboard', 'tactica.ts')], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
    const { proyectoDe, cuentaDe, pedido, impedimentoDe, artefactoDe, pruebaDe, decision, decisiones, porPreparar, quehaceres, ahoraDe, resto,
        referenciaAhora, detalleAhora, reunionDe, DESPLEGADA,
        contestadasDe, horaDesde, pasadaDe, pasadaVieja, procesoDePasada, PASADA, RESPALDO, REVISAR_YA, armar: armarTactica } = require(outfile);
    const e = (direccion, clase, desde, mas = {}) => ({ direccion, tipo: direccion.split(':')[0], clase, desde, titulo: `lo de ${direccion}`, resumen: '', enlaces: [], campos: {}, ...mas });
    const AHORA = Date.parse('2026-11-17T12:00:00');
    // el proyecto de una espera: su enlace; el que contiene un archivo que toca (el más hondo); el de una tarea que toca
    const PROY = [{ ruta: 'casa/feria', nombre: 'Feria · Stand', cliente: 'Feria' }, { ruta: 'casa/feria-charlas', nombre: 'Feria · Charlas', cliente: 'Feria' },
        { ruta: 'casa', nombre: 'Casa', interno: true }, { ruta: 'casa/boletin', nombre: 'Boletín', interno: true }];
    assert.equal(proyectoDe(e('tarea:T1', 'avance:pregunta', '', { enlaces: ['hilo:X', 'proyecto:casa/feria'] }), PROY), 'casa/feria');
    assert.equal(proyectoDe(e('pregunta:r/a', 'decide', '', { enlaces: ['agente:b', 'archivo:casa/boletin/preguntas/a.md'] }), PROY), 'casa/boletin', 'el más hondo que lo contiene');
    assert.equal(proyectoDe(e('pregunta:r/a', 'decide', '', { enlaces: ['tarea:T9@servidor'] }), PROY, new Map([['tarea:T9', 'casa/feria']])), 'casa/feria', 'por la tarea que toca');
    assert.equal(proyectoDe(e('tarea:T1', 'avance:pregunta', '')), '', 'sin nada, sin proyecto');
    // su cuenta: el cliente (los proyectos de un cliente, juntos); un proyecto de la casa, por su nombre; sin proyecto, sin cuenta
    assert.deepEqual(cuentaDe('casa/feria', PROY), { clave: 'cliente:feria', nombre: 'Feria' });
    assert.deepEqual(cuentaDe('casa/feria-charlas', PROY), cuentaDe('casa/feria', PROY), 'el mismo cliente, la misma cuenta');
    assert.deepEqual(cuentaDe('casa/boletin', PROY), { clave: 'casa/boletin', nombre: 'Boletín' });
    assert.deepEqual(cuentaDe('taller/vitrina', PROY), { clave: 'taller/vitrina', nombre: 'vitrina' }, 'sin saber de él, el final de su ruta');
    // una carpeta dentro de una unidad es de ella (la más honda); una unidad sin cliente, o con el de la casa, por su
    // nombre sin ese cliente delante: una iniciativa es su propia cuenta («Club de lectura · 2»)
    assert.deepEqual(cuentaDe('casa/boletin/numeros/12', PROY), { clave: 'casa/boletin', nombre: 'Boletín' });
    assert.deepEqual(cuentaDe('casa/otro/vitrina', PROY), { clave: 'casa', nombre: 'Casa' }, 'la más honda que la contiene');
    const INI = [...PROY, { ruta: 'casa/iniciativas/club', nombre: 'Club de lectura', cliente: '', interno: true },
        { ruta: 'casa/proyectos/club', nombre: 'Casa · Club de lectura', cliente: 'Casa', interno: true }];
    assert.deepEqual(cuentaDe('casa/iniciativas/club', INI), { clave: 'casa/iniciativas/club', nombre: 'Club de lectura' }, 'sin cliente: su nombre');
    assert.deepEqual(cuentaDe('casa/proyectos/club', INI), { clave: 'casa/proyectos/club', nombre: 'Club de lectura' },
        'con el cliente de la casa (a medio mudar): su nombre, sin él');
    const rIni = decisiones([e('tarea:T7', 'avance:pregunta', '2026-11-17T09:00:00', { enlaces: ['proyecto:casa/iniciativas/club'], campos: { texto: 'pide=decidir · falta: ¿a o b?' } }),
        e('tarea:T8', 'avance:pregunta', '2026-11-17T10:00:00', { enlaces: ['tarea:T8'], campos: { texto: 'pide=decidir · falta: ¿c?' } })],
        new Set(), AHORA, INI, new Map([['tarea:T8', 'casa/iniciativas/club/canales']]));
    assert.deepEqual(rIni.decidir.map(c => [c.id, c.donde]), [['tarea:T7', 'Club de lectura'], ['tarea:T8', 'Club de lectura']], 'cada tarea por su lado, las dos con la cuenta de la iniciativa');
    assert.deepEqual(cuentaDe('', PROY), { clave: '', nombre: '' });
    // lo que hay que decidir: lo que falta, o el texto sin su fecha; de una pregunta, su asunto; de un cierre, la tarea
    const av = (clase, texto, mas = {}) => e('tarea:T1', clase, '', { titulo: 'El título de la tarea', campos: { texto, ...mas } });
    assert.equal(pedido(av('avance:pregunta', '16-nov 11:00: revisé el correo · falta: ¿la mandas hoy o la descartas?')), '¿La mandas hoy o la descartas?');
    assert.equal(pedido(av('avance:preparado', '17-nov: la propuesta lista para tu revisión.')), 'La propuesta lista para tu revisión', 'sin «falta», el texto sin la fecha');
    assert.equal(pedido(av('avance:preparado', 'pide=aprobar · 16-nov 09:00: borrador · falta: aprobar el stand doble ($2,4M)')), 'Aprobar el stand doble ($2,4M)',
        'entero: el bloque dice «decidir», no qué');
    assert.equal(pedido(av('avance:preparado', 'pide=hacer-tu · falta: hacer la transferencia')), 'Hacer la transferencia');
    assert.equal(pedido(av('avance:preparado', 'falta: aprobar el stand')), 'Aprobar el stand', 'sin vía declarada, tal cual');
    assert.equal(pedido(av('avance:pregunta', 'pide=decidir · peso=alto (x) · falta: ¿12%?')), '¿12%?', 'sin lo declarado');
    assert.equal(pedido(av('avance:pregunta', '')), 'El título de la tarea', 'sin texto, el título');
    assert.equal(pedido(av('avance:cerrar', 'llegaron ayer', { como: 'hecha' })), 'El título de la tarea', 'un cierre: la tarea (cómo y la prueba, aparte)');
    assert.equal(pedido(e('pregunta:r/x', 'decide', '', { titulo: '¿Dónde sale la reseña?' })), '¿Dónde sale la reseña?');
    // lo que dejó hecho (de aprobar): el primer enlace o la primera ruta de un archivo; lo demás no se adivina
    assert.deepEqual(artefactoDe('borrador en casa/feria/presupuesto.md, con tres escenarios'), { nombre: 'presupuesto.md', direccion: 'archivo:casa/feria/presupuesto.md' });
    assert.deepEqual(artefactoDe('en https://docs.ejemplo.org/d/123/edit, para revisar.'), { nombre: 'docs.ejemplo.org', direccion: 'https://docs.ejemplo.org/d/123/edit' });
    assert.equal(artefactoDe('dejé un borrador en el correo (id r123)'), undefined);
    // la prueba de un cierre: lo que dice el agente, sin la fecha ni lo que pide
    assert.equal(pruebaDe('16-nov 15:00: la reunión existe (correo del 12-nov) · falta: confirmar el cierre'), 'la reunión existe (correo del 12-nov)');
    assert.equal(pruebaDe('Llegaron ayer: 500 bolsas.'), 'Llegaron ayer: 500 bolsas');
    assert.equal(pruebaDe('Cerrar como hecha: la reunión fue el 30-oct'), 'la reunión fue el 30-oct', 'sin cómo delante: va en la fila');
    // pide=cerrar en otra marca: la tarea, cómo (de su texto) y su prueba
    const otraMarca = decision(av('avance:preparado', 'pide=cerrar · peso=bajo · Cerrar como caduca: nadie la pidió'), new Set(), AHORA);
    assert.deepEqual([otraMarca.titulo, otraMarca.como, otraMarca.prueba], ['El título de la tarea', 'caduca', 'nadie la pidió']);
    // una fila: lo que hay que decidir, el título en el globo, su peso, y lo de su vía
    const una = decision(av('avance:preparado', 'pide=decidir · peso=medio (la feria lo pide) · falta: ¿quién la da?', { vence: '2026-11-14' }), new Set(), AHORA);
    assert.deepEqual([una.palabra, una.titulo, una.peso, una.porque], [undefined, '¿Quién la da?', { nivel: 'medio', porque: 'la feria lo pide' },
        { texto: 'venció el 14-nov', tono: undefined }]);
    assert.match(una.ayuda, /^El título de la tarea\n\npeso medio: la feria lo pide\n\nfalta: ¿quién la da\?/);
    const ap = decision(av('avance:preparado', 'pide=aprobar · quedó en casa/b/diciembre.md · falta: el boletín'), new Set(), AHORA);
    assert.deepEqual(ap.material, [{ nombre: 'diciembre.md', direccion: 'archivo:casa/b/diciembre.md' }], 'de aprobar, lo que dejó hecho: es lo que hay que mirar');
    // de una tarea: otra fecha al pasar el mouse, con lo que lleva su fila (de otra máquina, por su número); si no está en
    // el día, la del proveedor de siempre. Lo de un hilo o de una pregunta del módulo, no
    const conFecha = decision({ ...av('avance:pregunta', 'falta: ¿la mando?', { vence: '2026-11-20' }), direccion: 'tarea:T1@servidor' }, new Set(), AHORA,
        new Map([['tarea:T1', JSON.stringify(['propio', 'T1', 'T1'])]]));
    assert.deepEqual(conFecha.acciones.map(a => [a.accion, a.datos.valor, a.ayuda]), [['tactica-fecha', JSON.stringify(['propio', 'T1', 'T1']), 'otra fecha']]);
    const sinFecha = decision(av('avance:pregunta', 'falta: ¿la mando?'), new Set(), AHORA);
    assert.deepEqual([sinFecha.acciones[0].datos.valor, sinFecha.acciones[0].ayuda], [JSON.stringify(['tareas', 'T1', 'T1']), 'ponerle fecha']);
    assert.equal(decision(e('pregunta:r/x', 'decide', ''), new Set(), AHORA).acciones, undefined, 'una pregunta del módulo no tiene fecha que mover');
    assert.equal(decision(e('permiso:Faro', 'permiso', ''), new Set(), AHORA).acciones, undefined, 'ni un hilo detenido');
    // sus filas, las de «Contestar» (componentes/contestar.ts, `contestable`): una por opción, que contesta de un clic, y al
    // final otra respuesta: un campo, para escribirla ahí (⏎ la manda) y un ícono que la abre en «Contestar» con lo escrito
    const fl = x => x.filas.map(f => [f.id ?? '', f.texto, !!f.recomendada, f.accion, f.verbo, !!f.peligro]);
    const dec = decision(av('avance:pregunta', 'pide=decidir · opciones=a | b* · falta: ¿cuál?'), new Set(), AHORA);
    assert.deepEqual(fl(dec), [['a', 'a', false, 'tactica-responder', 'contestar', false], ['b', 'b', true, 'tactica-responder', 'contestar', false],
        ['\u0000escrita', 'otra respuesta', false, 'tactica-escrito', 'contestar', false]], 'las que declara: su texto es lo que se contesta');
    assert.deepEqual(dec.filas.map(f => f.valor), [JSON.stringify(['tarea:T1', 'a']), JSON.stringify(['tarea:T1', 'b']), 'tarea:T1']);
    const decl = decision(av('avance:preparado', 'pide=aprobar · artefacto=https://docs.ejemplo.org/d/9 · lo dejé en casa/otro.md · falta: x'), new Set(), AHORA);
    assert.equal(decl.material[0].direccion, 'https://docs.ejemplo.org/d/9', 'lo hecho que declara, antes que lo que nombra el texto');
    assert.deepEqual(decision(av('avance:preparado', 'pide=aprobar · artefacto=casa/carpeta · x'), new Set(), AHORA).material,
        [{ nombre: 'carpeta', direccion: 'archivo:casa/carpeta' }], 'una ruta sin extensión, tal cual');
    const ce = decision(av('avance:cerrar', '16-nov: llegó la factura · falta: confirmar el cierre', { como: 'hecha' }), new Set(), AHORA);
    assert.deepEqual([ce.titulo, ce.como, ce.prueba], ['El título de la tarea', 'hecha', 'llegó la factura']);
    const op = decision(e('pregunta:r/x', 'decide', '', { campos: { opciones: [{ id: 'a', texto: 'A', recomendada: true }, { id: 'b', texto: 'B', recomendada: false }, { texto: 'sin id' }] } }),
        new Set(), AHORA);
    assert.deepEqual(fl(op), [['a', 'A', true, 'tactica-responder', 'contestar', false], ['b', 'B', false, 'tactica-responder', 'contestar', false],
        ['\u0000escrita', 'otra respuesta', false, 'tactica-escrito', 'contestar', false]], 'decidir: sus opciones, con la recomendada (sin id no se contesta); otra respuesta al final');
    assert.deepEqual(fl(ap), [['aprobado: envíalo', 'Enviar', false, 'tactica-responder', 'enviar', false], ['ahora-no', 'Ahora no', false, 'tactica-responder', 'posponer', false],
        ['\u0000escrita', 'considera esto…', false, 'tactica-escrito', 'contestar', false]], 'aprobar: enviar, «ahora no» (sin rojo) y lo que considerar');
    const filaAhora = ap.filas[1];
    assert.deepEqual([filaAhora.icono.codePointAt(0), filaAhora.nota], [0xf00a0, 'sale de táctica hasta mañana; la tarea y la propuesta quedan como están'], '«ahora no», con el ícono de aplazar');
    assert.deepEqual(fl(ce), [['cerrar', 'Cerrarla: hecha', false, 'tactica-responder', 'cerrarla', false], ['\u0000escrita', 'lo que le dices (sigue abierta)', false, 'tactica-escrito', 'contestar', false]], 'cerrar: confirmarlo');
    const vivo = decision(e('permiso:Faro', 'permiso', '2026-11-17T11:56:00', { enlaces: ['hilo:Faro'] }), new Set(), AHORA);
    // el campo de otra respuesta: su llave es la espera, con lo escrito (de la página: `tarjetas.escrito`) y abrirla entera
    const conEscrito = decision(av('avance:preparado', 'pide=aprobar · falta: x'), new Set(), AHORA, new Map(), { escrito: dir => `para ${dir}`, guardar: true });
    assert.deepEqual(conEscrito.filas.at(-1).campo, { llave: 'tarea:T1', escrito: 'para tarea:T1', guardar: true,
        abrir: { accion: 'tactica-otra', valor: 'tarea:T1', ayuda: 'abrirla en «Contestar», con todo a la vista (y lo escrito)' } });
    assert.equal(conEscrito.filas.at(-1).nota, undefined, 'sin nota debajo: el placeholder dice para qué es');
    assert.deepEqual([vivo.palabra, vivo.tono, vivo.edad, vivo.porque.texto], ['permiso', 'espera', '4m', 'te espera'], 'un hilo detenido dice su clase y cuánto lleva');
    assert.deepEqual(vivo.filas.map(f => [f.texto, f.accion, f.valor, f.verbo]), [['Ir al hilo', 'tactica-ver', 'hilo:Faro', 'ir']], 'un permiso no se contesta aquí: ir al hilo');
    assert.deepEqual([vivo.fuente, vivo.desde], [{ texto: 'hilo Faro', direccion: 'hilo:Faro' }, undefined], 'de dónde viene; cuánto lleva ya lo dice su porqué');
    // la pregunta en vivo: una de varias se elige en «Contestar»; varias preguntas, una sola fila que la abre
    const enVivo = (...preguntas) => decision(e('pregunta:Faro', 'pregunta', '2026-11-17T11:56:00', { enlaces: ['hilo:Faro'], campos: { hilo: 'Faro', pregunta: true, pide: 'x', preguntas } }), new Set(), AHORA);
    assert.deepEqual(enVivo({ pregunta: '¿b?', varias: true, opciones: [{ etiqueta: 'dos' }] }).filas.map(f => [f.accion, f.verbo]), [['tactica-opcion', 'elegir'], ['tactica-escrito', 'contestar']]);
    assert.deepEqual(enVivo({ pregunta: '¿a?', opciones: [{ etiqueta: 'uno' }] }, { pregunta: '¿b?', opciones: [] }).filas.map(f => [f.texto, f.accion, f.valor]),
        [['Contestar las 2 preguntas', 'tactica-contestar', 'pregunta:Faro']]);
    // lo de su tarjeta: el contexto (lo que dijo antes de lo que pide, sin lo declarado ni la fecha; de una pregunta del
    // módulo, su resumen; de un cierre, su prueba), de dónde viene, desde cuándo, y la fecha dura si el porqué dice otra cosa
    const ctx = decision(e('tarea:T1', 'avance:pregunta', '2026-11-15T10:00:00', { titulo: 'El título', campos: {
        texto: 'pide=decidir · espera=el colegio · dura=2026-11-21 · 16-nov 11:00: el colegio pide un 12% · falta: ¿lo aceptamos?' } }), new Set(), AHORA);
    assert.deepEqual([ctx.titulo, ctx.contexto, ctx.fuente, ctx.desde, ctx.dura, ctx.porque.texto],
        ['¿Lo aceptamos?', 'El colegio pide un 12%', { texto: 'T1', direccion: 'tarea:T1' }, 'hace 2 d', 'fecha dura: 21-nov', 'espera el colegio']);
    assert.equal(decision(av('avance:pregunta', 'pide=decidir · falta: ¿x?'), new Set(), AHORA).contexto, '', 'sin nada antes de lo que pide, sin contexto');
    assert.equal(ce.contexto, 'Llegó la factura', 'un cierre: su prueba');
    const dq = decision(e('pregunta:r/x', 'decide', '2026-11-15T10:00:00', { resumen: 'peso: alto (x)\nel boletín sale el viernes', enlaces: ['archivo:casa/boletin/p/x.md'],
        campos: { de: 'agente:Boletin', archivo: 'casa/boletin/p/x.md', opciones: [{ id: 'a', texto: 'A' }] } }), new Set(), AHORA);
    assert.deepEqual([dq.contexto, dq.fuente], ['el boletín sale el viernes', { texto: 'la plantea Boletin', direccion: 'pregunta:r/x' }], 'sin lo declarado');
    // «leer más»: plegado, sin nada; abierto, lo de «Contestar» (la propuesta, la ficha con lo que se le sumó, dónde es), con
    // los enlaces que abren donde viven (no los de la ventana); y lo que pasó al contestarla de un clic
    assert.deepEqual(dq.leer, { abierto: false });
    const abre = (x, mas = {}) => decision(x, new Set(), AHORA, new Map(), { leer: new Set([x.direccion]), ...mas });
    const lq = abre(e('pregunta:r/x', 'decide', '2026-11-15T10:00:00', { resumen: 'el boletín sale el viernes', enlaces: ['archivo:casa/boletin/p/x.md'],
        campos: { de: 'agente:Boletin', archivo: 'casa/boletin/p/x.md', opciones: [{ id: 'a', texto: 'A' }] } }));
    assert.match(lq.leer.html, /^<div class="contestar-ficha">.*De qué se trata.*el boletín sale el viernes.*<a class="ficha-enlace" data-accion="tactica-ver" data-valor="archivo:casa\/boletin\/p\/x.md".*<p class="tac-leer-donde">la plantea Boletin · hace 2 d<\/p>$/s);
    assert.ok(!lq.leer.html.includes('data-contestar'), 'nada que cierre una ventana que no está');
    const tareaT1 = e('tarea:T1', 'avance:pregunta', '2026-11-15T10:00:00', { titulo: 'El título', campos: { texto: 'pide=decidir · 16-nov: algo · falta: ¿x?' } });
    assert.match(abre(tareaT1).leer.html, /^<div class="contestar-resumen clase-tarea"><span class="contestar-marca-clase">decide<\/span><p>16-nov: algo · falta: ¿x\?<\/p><\/div><div class="contestar-ficha">.*leyendo la tarea…/s,
        'la propuesta entera; la tarea, mientras llega');
    const conTarea = abre(tareaT1, { completas: new Map([['tarea:T1', { tarea: { id: 'T1', texto: 'El título', contexto: 'el contexto largo', historia: [], enlaces: [] } }]]),
        envios: new Map([['tarea:T1', { estado: 'falla', texto: 'sin bus' }]]) });
    assert.ok(conTarea.leer.html.includes('<p>el contexto largo</p>') && !conTarea.leer.html.includes('leyendo la tarea'), 'con la tarea entera');
    assert.deepEqual(conTarea.envio, { estado: 'falla', texto: 'sin bus' });
    // el reparto: lo que se decide, una por una y en el orden de las decisiones, cada una con su tarea (una de antes, con su
    // cuenta, y dice que no tiene); lo que se le dejó para hacer, aparte; hilos detenidos arriba
    const feria = { enlaces: ['proyecto:casa/feria'] }, charlas = { enlaces: ['proyecto:casa/feria-charlas'] }, boletin = { enlaces: ['proyecto:casa/boletin'] };
    const rep = decisiones([
        e('tarea:T1', 'avance:pregunta', '2026-11-10T10:00:00', { campos: { texto: 'pide=decidir · falta: ¿a?' } }),
        e('tarea:T2', 'avance:preparado', '2026-11-12T10:00:00', { ...boletin, campos: { texto: 'pide=decidir · falta: ¿b?' } }),
        e('tarea:T3', 'avance:pregunta', '2026-11-16T10:00:00', { ...feria, campos: { texto: 'pide=decidir · peso=alto · falta: ¿c?' } }),
        e('tarea:T4', 'avance:preparado', '2026-11-11T10:00:00', { ...charlas, campos: { texto: 'pide=decidir · falta: ¿d?' } }),
        e('tarea:T5', 'avance:preparado', '2026-11-11T10:00:00', { ...boletin, campos: { texto: 'pide=hacer-tu · falta: firmarlo' } }),
        e('tarea:T6', 'avance:preparado', '2026-11-11T10:00:00', { ...boletin, campos: { texto: 'falta: revisarlo' } }),
        e('tarea:T8', 'avance:cerrar', '2026-11-11T10:00:00', { ...feria, campos: { texto: 'listo', como: 'hecha' } }),
        e('pregunta:r/x', 'decide', '2026-11-15T10:00:00', { enlaces: ['archivo:casa/boletin/p/x.md'] }),
        ...['p1', 'p2', 'p3'].map((n, i) => e(`pregunta:r/${n}`, 'decide', `2026-11-1${i + 2}T11:00:00`, { titulo: `¿regla ${n}?`, via: 'decidir',
            campos: { tarea: { direccion: 'tarea:T30', titulo: 'Las reglas del club', proyecto: 'casa/boletin' } } })),
        e('pregunta:r/suelta', 'decide', '2026-11-17T11:30:00'),
        e('permiso:Faro', 'permiso', '2026-11-17T11:00:00', feria),
        e('tarea:T7', 'avance:pregunta', '2026-11-10T10:00:00', { ...feria, campos: { vence: '2026-09-01', texto: 'pide=decidir · x' } }),
    ], new Set(), AHORA, PROY);
    assert.deepEqual(rep.decidir.map(x => [x.id, x.tarea?.titulo ?? '', x.donde ?? '', !!x.sinTarea]), [
        ['tarea:T3', 'lo de tarea:T3', 'Feria', false], ['tarea:T1', 'lo de tarea:T1', '', false], ['tarea:T7', 'lo de tarea:T7', 'Feria', false], ['tarea:T4', 'lo de tarea:T4', 'Feria', false], ['tarea:T8', 'lo de tarea:T8', 'Feria', false], ['tarea:T2', 'lo de tarea:T2', 'Boletín', false],
        ['pregunta:r/p1', 'Las reglas del club', 'Boletín', false], ['pregunta:r/p2', 'Las reglas del club', 'Boletín', false], ['pregunta:r/p3', 'Las reglas del club', 'Boletín', false],
        ['pregunta:r/x', '', 'Boletín', true], ['pregunta:r/suelta', '', '', true]],
        'la de peso alto arriba y después la que espera hace más; la de una tarea vencida hace meses también está');
    assert.deepEqual(rep.pedidas.map(x => x.q.id), ['tarea:T5', 'tarea:T6'], 'lo que pide hacer (declarado, o lo «preparado» de antes), aparte: va a Hacer');
    assert.deepEqual(rep.vivo.map(x => x.id), ['permiso:Faro'], 'el hilo detenido, aparte (no en su cuenta)');
    assert.deepEqual(rep.grupos.get('via:decidir').map(x => x.direccion), rep.decidir.map(x => x.id), 'se recorren como se ven');
    // lo que la persona dejó para después («ahora no»: `despues`, que pone telar con la versión que vio) no va en Decidir
    // hasta que vuelve; cuando la propuesta cambia, telar ya no la marca (otra versión) y vuelve sola
    const aprob = (despues) => e('tarea:T20', 'avance:preparado', '2026-11-15T10:00:00', { ...boletin, campos: { texto: 'pide=aprobar · falta: el boletín', version: 'v2' }, ...despues === undefined ? {} : { despues } });
    const pospuesta = decisiones([aprob('2026-11-18T06:00:00')], new Set(), AHORA, PROY);
    assert.deepEqual([pospuesta.decidir.length, pospuesta.grupos.has('via:decidir')], [0, false], 'fuera de Decidir, y no se recorre con lo demás');
    assert.deepEqual(pospuesta.despues.map(d => [d.id, d.vuelve]), [['tarea:T20', 'mañana a las 06:00']]);
    assert.ok(pospuesta.grupos.has('tarea:T20'), 'pero se puede contestar ahora, de un clic en ella');
    for (const otra of [aprob(''), aprob()]) {
        const r2 = decisiones([otra], new Set(), AHORA, PROY);
        assert.deepEqual([r2.despues, r2.decidir.map(x => x.id)], [[], ['tarea:T20']], 'cambió (o volvió): en Decidir');
    }
    // el impedimento de una tarea, como lo escribe telar: su categoría en una palabra y su detalle
    assert.deepEqual(impedimentoDe('pago · con la tarjeta · la azul'), { que: 'pago', detalle: 'con la tarjeta · la azul' });
    assert.deepEqual([impedimentoDe('solo-ella').que, impedimentoDe('herramienta · x').que, impedimentoDe(''), impedimentoDe(undefined)], ['solo tú', 'falta herramienta', undefined, undefined]);
    // lo contestado que espera al agente (`telar esperas`, `contestadas`): lo más reciente primero, la hora desde hoy, y si
    // se la encargó (lo dice la tarea; o, recién, lo de aquí: en camino, hecho o que no salió, mientras sea la misma respuesta)
    assert.deepEqual(['2026-11-17T11:20:00', '2026-11-16T18:30:00', '2026-11-14T09:00:00', '2026-11-17', '2026-11-16', '', 'nunca'].map(x => horaDesde(x, AHORA)),
        ['11:20', 'ayer 18:30', '14-nov', 'hoy', 'ayer', '', '']);
    const jc = (n, cuando, mas = {}) => ({ direccion: `tarea:T${n}`, titulo: `**la** T${n}`, cuando, respuesta: `dije ${n}`, enlaces: [], ...mas });
    const cs = [jc(1, '2026-11-16T18:30:00'), jc(2, '2026-11-17T11:20:00', { encargada: '2026-11-17T11:42:00' }), jc(3, '2026-11-17T09:00:00')];
    const vistas = contestadasDe(cs, AHORA);
    assert.deepEqual(vistas.map(c => [c.id, c.titulo, c.cuando, c.encargada ?? '']),
        [['tarea:T2', 'la T2', '11:20', '11:42'], ['tarea:T3', 'la T3', '09:00', ''], ['tarea:T1', 'la T1', 'ayer 18:30', '']]);
    assert.match(vistas[0].ayuda, /^la T2\n\ncontestaste \(11:20\): dije 2\n\nse la encargaste al agente: 11:42\n\ntarea:T2$/);
    const hecho = { lineas: 0, mensaje: false };
    const local = new Map([['tarea:T3', { estado: 'enviando', para: '2026-11-17T09:00:00', hecho }],
        ['tarea:T1', { estado: 'hecho', para: '2026-11-16T18:30:00', hora: '12:01', hecho }],
        ['tarea:T2', { estado: 'fallo', para: '2026-11-17T11:20:00', error: 'sin bus', hecho }]]);
    assert.deepEqual(contestadasDe(cs, AHORA, local).map(c => [c.id, !!c.encargando, c.encargada ?? '', c.fallo ?? '']),
        [['tarea:T2', false, '', 'sin bus'], ['tarea:T3', true, '', ''], ['tarea:T1', false, '12:01', '']],
        'en camino; hecho recién (la tarea todavía no lo dice); y lo que no salió se puede reintentar aunque la línea haya quedado');
    assert.deepEqual(contestadasDe([jc(1, '2026-11-17T11:50:00')], AHORA, local).map(c => c.encargada ?? ''), [''],
        'contestada de nuevo: lo de antes ya no vale');
    assert.match(REVISAR_YA, /^prompt: revisar ya\b/, 'telar.objetos la reconoce por «prompt: revisar ya» (_REVISAR_YA)');
    // la próxima pasada: el periódico PASADA (por su nombre o su skill), su próxima corrida en la hora de aquí; corriendo,
    // pausado, sin él o sin poder leer, lo dice sin inventar
    const proc = (mas = {}) => ({ nombre: PASADA, cuando: '0 7-22 * * *', tipo: 'mensaje', comando: '', mensaje: '/pulso --seco', hilo: '', max_abiertos: 1,
        argumentos: [], carpeta: '', descripcion: '', activo: true, proxima: '2026-11-17T13:00:00', ultima: {}, ...mas });
    const per = (...procesos) => ({ maquina: 'servidor', archivo: '', zona: 'America/Santiago', procesos });
    assert.deepEqual([PASADA, RESPALDO], ['pulso', 'avanzar'], 'desde el 18-nov pasa pulso; avanzar, si no hay pulso');
    assert.deepEqual(pasadaDe(per(proc({ nombre: 'otro', proxima: '2026-11-17T12:30:00', mensaje: '/correo' }), proc()), AHORA),
        { texto: 'próxima pasada 13:00', ayuda: 'la próxima vez que corre «pulso» (en servidor), con el horario 0 7-22 * * *: 13:00. Retoma lo contestado primero; «revisar ya» no la espera' });
    assert.equal(procesoDePasada([proc({ nombre: 'tareas', mensaje: '/pulso correo' })]).nombre, 'tareas', 'sin uno que se llame así, el que pide la skill');
    assert.equal(procesoDePasada([proc({ nombre: 'otro', mensaje: '/pulsos' })]), undefined);
    // pulso-noche cuenta solo cuando es la próxima: de día, la de la hora que viene; de noche, la de las 23:30
    const noche = (mas = {}) => proc({ nombre: 'pulso-noche', cuando: '30 23 * * *', mensaje: '/pulso noche --seco', proxima: '2026-11-17T23:30:00', ...mas });
    const avanzar = (mas = {}) => proc({ nombre: 'avanzar', cuando: '0 7-19/2 * * 1-5', mensaje: '/avanzar', proxima: '2026-11-17T12:00:00', ...mas });
    assert.equal(procesoDePasada([noche(), avanzar(), proc()]).nombre, 'pulso');
    assert.equal(procesoDePasada([noche(), proc({ proxima: '2026-11-18T07:00:00' })]).nombre, 'pulso-noche', 'después de la de las 22:00');
    assert.equal(procesoDePasada([noche({ ultima: { corriendo: true } }), proc()]).nombre, 'pulso-noche', 'la que está corriendo, aunque otra sea antes');
    assert.equal(procesoDePasada([noche({ activo: false }), proc({ activo: false }), avanzar()]).nombre, 'pulso', 'pulso pausado: lo dice, no vuelve a avanzar');
    assert.equal(procesoDePasada([noche(), proc({ activo: false })]).nombre, 'pulso-noche', 'una activa le gana a una pausada');
    // sin ningún pulso, avanzar (pausado o no), como antes
    assert.equal(procesoDePasada([avanzar({ activo: false })]).nombre, 'avanzar');
    assert.equal(pasadaDe(per(avanzar({ activo: false })), AHORA).texto, 'pasada pausada');
    assert.equal(procesoDePasada([avanzar({ nombre: 'tareas-noche', mensaje: '/avanzar T84' })]).nombre, 'tareas-noche');
    assert.equal(pasadaDe(per(proc({ proxima: '2026-11-18T07:00:00' })), AHORA).texto, 'próxima pasada mañana 07:00');
    assert.equal(pasadaDe(per(proc({ proxima: '2026-11-20T07:00:00' })), AHORA).texto, 'próxima pasada el vie 07:00');
    assert.equal(pasadaDe(per(proc({ proxima: '2026-11-17T13:00-03:00' })), Date.parse('2026-11-17T12:00:00-03:00')).ayuda.includes(': '), true, 'con la zona de allá, se lee');
    assert.deepEqual(pasadaDe(per(proc({ ultima: { corriendo: true, inicio: '2026-11-17T11:00:03' } })), AHORA),
        { texto: 'pasando ahora', tono: 'agente', ayuda: '«pulso» (en servidor) está corriendo desde las 11:00: puede que ya vaya por ellas' });
    assert.deepEqual([pasadaDe(per(proc({ activo: false, proxima: '' })), AHORA).texto, pasadaDe(per(proc({ activo: false })), AHORA).tono], ['pasada pausada', 'atencion'],
        'pausada: nadie va a pasar, un cuidado');
    assert.deepEqual([pasadaDe(per(), AHORA).texto, pasadaDe(per(), AHORA).tono], ['sin pasada', 'atencion']);
    assert.match(pasadaDe(per(), AHORA).ayuda, /falta «pulso» \(o «avanzar»\) en telar periodicos/);
    assert.deepEqual(pasadaDe({ error: 'los periódicos viven en servidor y no respondió' }, AHORA),
        { texto: 'próxima pasada: no se sabe', ayuda: 'no pude leer los periódicos desde aquí, así que no sé cuándo pasa el agente: los periódicos viven en servidor y no respondió' });
    assert.equal(pasadaDe(per(proc({ proxima: '' })), AHORA).texto, 'próxima pasada: no se sabe');
    assert.equal(pasadaDe(undefined, AHORA), undefined, 'sin leer, nada');
    // cuándo se relee: sin nada, sí; recién leída, no; pasada la hora que se sabía, o corriendo, o con un rato, sí
    const p13 = per(proc());
    assert.equal(pasadaVieja(undefined, 0, AHORA), true);
    assert.equal(pasadaVieja(p13, AHORA - 30000, AHORA), false, 'menos de un minuto: no');
    assert.equal(pasadaVieja(p13, AHORA - 5 * 60000, AHORA), false, 'la de las 13:00 todavía no llega');
    assert.equal(pasadaVieja(p13, AHORA - 5 * 60000, Date.parse('2026-11-17T13:00:30')), true, 'ya pasó: a ver la siguiente');
    assert.equal(pasadaVieja(per(proc({ ultima: { corriendo: true } })), AHORA - 2 * 60000, AHORA), true, 'corriendo: a ver cuándo termina');
    assert.equal(pasadaVieja(p13, AHORA - 16 * 60000, AHORA), true, 'un cuarto de hora: de nuevo');
    assert.equal(pasadaVieja({ error: 'x' }, AHORA - 5 * 60000, AHORA), false, 'lo que falló, no a cada minuto');
    // todo junto: Táctica las trae con su pasada; una que todavía espera a la persona no está (Python ya las separa)
    const tc = armarTactica({ dia: { fecha: '2026-11-17', pendientes: [], eventos: [] }, esperas: [], ahora: AHORA, pestanas: [], contestadas: cs,
        periodicos: per(proc()), agente: 'Avances' }).tactica;
    assert.deepEqual([tc.contestadas.map(c => c.id), tc.pasada.texto, tc.agente], [['tarea:T2', 'tarea:T3', 'tarea:T1'], 'próxima pasada 13:00', 'Avances']);
    assert.match(decision(e('tarea:T1', 'avance:pregunta', '', { campos: { texto: 'falta: ¿y ahora?', aplique: 'mandé la contraoferta' } }), new Set(), AHORA).ayuda,
        /con tu respuesta anterior, apliqué: mandé la contraoferta/, 'en el globo, lo que hizo con la respuesta anterior');
    // lo que pide una reunión antes: responderla, lo que hay que llevar, prepararla si se decide algo; si no, nada
    const ev = (id, h1, h2, titulo, mas = {}) => ({ id, titulo, inicio: Date.parse(`2026-11-17T${h1}:00`), fin: Date.parse(`2026-11-17T${h2}:00`),
        lugar: '', url: '', asistentes: ['a@x'], respuesta: 'aceptada', soloPlan: false, ...mas });
    assert.equal(porPreparar(ev('r', '15:00', '16:00', 'Comité', { respuesta: 'sin_responder' })), 'responderla');
    assert.equal(porPreparar(ev('r', '15:00', '16:00', 'Comité', { plan: { ficha: { llevar: ['el presupuesto'] } } })), 'llevar 1 cosa', 'corto: va al final de la fila');
    assert.equal(porPreparar(ev('r', '15:00', '16:00', 'Comité', { plan: { ficha: { llevar: ['a', 'b'], decision: 'x' } } })), 'llevar 2 cosas');
    assert.equal(porPreparar(ev('r', '15:00', '16:00', 'Comité', { plan: { ficha: { decision: 'el presupuesto' } } })), 'prepararla');
    assert.equal(porPreparar(ev('r', '15:00', '16:00', 'Comité', { plan: { nota: 'de siempre' } })), '', 'sin nada que preparar');
    // Hacer: la próxima reunión solo si hay algo que preparar; el próximo bloque estratégico; las tareas propias de hoy
    const t = (id, mas = {}) => ({ texto: `tarea ${id}`, hecho: false, en_curso: false, id, origen: 'tareas', ref: id, hilo: '', ruta: '', proveedor: 'tareas',
        cuando: null, url: '', ficha: true, direccion: `tarea:${id}`, mia: true, ...mas });
    const d = { ahora: '', fecha: '2026-11-17', nombreDia: 'martes', semana: 47, agenda: [], declarados: [], fallas: [], pendientes: [
        t('T1', { cuando: '2026-11-17' }), t('T2', { cuando: '2026-11-12' }), t('T3'), t('T4', { cuando: '2026-11-19' }), t('T5', { cuando: '2026-09-01' }),
        t('T6', { cuando: '2026-11-17', dueno: 'Otra Persona', mia: false }), t('T7', { cuando: '2026-11-17', avance: 'pregunta 2026-11-16' }), t('T8', { hecho: true, cuando: '2026-11-17' })] };
    const sinNada = ev('c', '15:00', '16:00', 'Comité', { plan: { nota: 'de siempre' } });
    const foco = ev('f', '16:30', '17:30', 'Foco: el informe', { asistentes: [], soloPlan: true, plan: { tipo: 'bloque', clase: 'estrategico' } });
    const h1 = quehaceres(d, [sinNada, foco], { foco: { paso: 'el índice' } }, new Set(['T3']), AHORA);
    assert.match(h1.lista[0].ayuda, /el paso: el índice/, 'el paso del foco, en el globo');
    assert.deepEqual(h1.lista.map(q => [q.tipo, q.id, q.nota ?? q.porque?.texto]), [['bloque', 'f', 'el foco del día'],
        ['tarea', 'tarea:T2', 'venció el 12-nov'], ['tarea', 'tarea:T1', 'vence hoy'], ['tarea', 'tarea:T3', 'el plan: hoy']],
        'sin nada que preparar, la reunión no ocupa lugar; el bloque, y las tareas de hoy en su orden');
    assert.deepEqual(h1.resto.map(p => p.ref).sort(), ['T4', 'T5', 'T7'], 'quedan fuera, para el pie: la de esta semana, la deuda y la que dejó un agente si no está en Decidir (no las de otros ni las hechas)');
    assert.equal(h1.demas, 1, 'y aparte, las que no son suyas');
    // «mía» lo dice telar (`mia`), no la falta de dueño ni el plan: sin nada suyo, Hacer no se lee como un día libre
    const ajenas = { ...d, pendientes: [t('T1', { cuando: '2026-11-17', mia: false }), t('T3', { mia: false }), t('T9', { dueno: 'ana', cuando: '2026-11-17', mia: undefined }),
        t('T10', { impedimento: 'firma · la notaría' }), t('T11', { decision: 'pregunta:casa/x' })] };
    const h3 = quehaceres(ajenas, [], undefined, new Set(['T3']), AHORA);
    assert.deepEqual([h3.lista, h3.pedidas.map(x => x.q.id), h3.resto.map(p => p.ref), h3.demas], [[], ['tarea:T10'], ['T11'], 3], 'la del impedimento, y nada más; la que espera una decisión que no está en Decidir se cuenta');
    assert.deepEqual(quehaceres(ajenas, [], undefined, new Set(), AHORA, new Set(['pregunta:casa/x'])).resto, [], 'y la que está en Decidir, no');
    const vacia = armarTactica({ dia: { ...ajenas, pendientes: ajenas.pendientes.slice(0, 3), eventos: [] }, esperas: [], ahora: AHORA, pestanas: [] }).tactica;
    assert.deepEqual(vacia.resto.filter(r => r.cuenta).map(r => [r.cuenta, r.nombre, r.clic]), [[3, 'tareas de agentes, terceros o el equipo, o sin dueño', { accion: 'revisar', valor: 'otros' }]]);
    const conAlgo = { ...sinNada, plan: { ficha: { decision: 'el presupuesto' } } };
    const h2 = quehaceres(d, [conAlgo], undefined, new Set(), AHORA);
    assert.deepEqual([h2.lista[0].tipo, h2.lista[0].hora, h2.lista[0].nota, h2.lista[0].clic.accion], ['reunion', '15:00', 'prepararla', 'reunion'], 'con algo que preparar, primero');
    assert.deepEqual(JSON.parse(h2.lista[0].clic.valor).slice(0, 2), ['Comité', '15:00'], 'un clic la prepara, como en «ahora»');
    assert.deepEqual(h2.lista[1].clic, { accion: 'tarea', valor: JSON.stringify(['tareas', 'T2', 'T2']) }, 'una tarea: su ficha, como en su fila de siempre');
    assert.deepEqual(h2.lista[1].acciones.map(a => a.accion), ['tactica-posponer', 'instruccion-fila', 'hecha-fila'],
        'de su fila: posponerla (por Táctica, que relee lo que espera), la instrucción y hecha');
    assert.deepEqual([h2.lista[1].acciones[0].datos.valor, h2.lista[1].acciones[0].ayuda], [JSON.stringify(['tareas', 'T2', 'T2']), 'posponerla: que no se muestre hasta otro día'],
        'posponerla: lo mismo que en la lista de tareas');
    assert.equal(h2.lista[1].menu.accion, 'menu-tarea', 'su ⋯, el de la lista (en el teléfono, la fecha va ahí)');
    const pasada = { ...conAlgo, inicio: Date.parse('2026-11-17T09:00:00'), fin: Date.parse('2026-11-17T10:00:00') };
    assert.ok(!quehaceres(d, [pasada], undefined, new Set(), AHORA).lista.some(q => q.tipo === 'reunion'), 'la que ya pasó, no');
    const rechazada = { ...conAlgo, respuesta: 'rechazada' };
    assert.ok(!quehaceres(d, [rechazada], undefined, new Set(), AHORA).lista.some(q => q.tipo === 'reunion'), 'la rechazada, no');
    // Ahora: en una reunión, su ficha; en un bloque, su paso; libre hasta lo próximo (una reserva es libre) y lo que cabe
    const fin = Date.parse('2026-11-17T18:00:00');
    const en = ahoraDe([ev('r', '11:30', '12:30', 'Revisión', { url: 'https://x', plan: { ficha: { decision: 'la foto', llevar: ['el boceto'] } } })],
        Date.parse('2026-11-17T11:45:00'), fin, undefined, 0, []);
    assert.deepEqual([en.tipo, en.titulo, en.cuando, en.queda, en.que], ['reunion', 'Revisión', '11:30–12:30', 45, 'se decide: la foto']);
    assert.deepEqual(en.datos.map(x => x.texto), ['llevar: el boceto', '1 persona']);
    assert.deepEqual(en.acciones.map(a => a.accion), ['tactica-entrar', 'reunion'], 'entrar (su dirección) y prepararla o la minuta');
    assert.equal(en.acciones[0].datos.url, 'https://x');
    const bloque = ahoraDe([{ ...foco, inicio: Date.parse('2026-11-17T11:00:00'), fin: Date.parse('2026-11-17T12:00:00') }], Date.parse('2026-11-17T11:40:00'), fin,
        { foco: { paso: 'el índice', terminado: 'aprobado' } }, 0, []);
    assert.deepEqual([bloque.tipo, bloque.queda, bloque.que, bloque.datos[0].texto], ['bloque', 20, 'el paso: el índice', 'terminado si: aprobado']);
    const reserva = ev('s', '12:00', '13:00', 'Reserva', { asistentes: [], soloPlan: true, plan: { tipo: 'bloque', clase: 'reserva' } });
    const libre = ahoraDe([reserva, sinNada], Date.parse('2026-11-17T12:15:00'), fin, undefined, 1, [{ tipo: 'tarea', id: 't', titulo: 'llamar', tamano: 'rapida' }]);
    assert.deepEqual([libre.tipo, libre.queda, libre.luego, libre.caben], ['libre', 165, '15:00 Comité', 'la decisión (≈2min) y «llamar» (rápida)'],
        'en una reserva se está libre, hasta la próxima');
    const tarde = ahoraDe([sinNada], Date.parse('2026-11-17T16:30:00'), fin, undefined, 0, []);
    assert.deepEqual([tarde.tipo, tarde.queda, tarde.luego], ['fin', 90, undefined], 'sin nada más: libre hasta el fin de la jornada');
    // Ahora desplegada: de qué bloque es (el que está en su ficha; en lo libre, el que viene; nunca una reserva ni una rechazada)
    const enCurso = ev('r', '11:30', '12:30', 'Revisión', { asistentes: ['Ana <ana@x.cl>', 'beto@x.cl'], lugar: 'sala 2', url: 'https://x',
        plan: { ficha: { decision: 'la foto', llevar: ['el boceto'] }, tareas: ['T3'] } });
    const rech = ev('n', '11:00', '13:00', 'Otra', { respuesta: 'rechazada' });
    assert.equal(referenciaAhora([rech, enCurso, sinNada], Date.parse('2026-11-17T11:45:00')), enCurso);
    assert.equal(referenciaAhora([reserva, sinNada], Date.parse('2026-11-17T12:15:00')), sinNada, 'en una reserva, lo que viene');
    assert.equal(referenciaAhora([sinNada], Date.parse('2026-11-17T16:30:00')), undefined, 'en lo libre del resto del día, ninguno');
    const AHORA_R = Date.parse('2026-11-17T11:45:00');
    const salidaDia = path.join(path.dirname(salida), 'dia-vista.cjs');
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'vistas', 'dashboard', 'dia.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: salidaDia, logLevel: 'warning' });
    const pendientesDe = require(salidaDia).pendientes;
    const leido = { proyecto: { nombre: 'Feria', ruta: 'casa/feria' }, estado: '<p>est</p>', pendientes: pendientesDe(d).slice(0, 7),
        preparacion: { ruta: 'casa/feria/prep.md', html: '<p>p</p>' }, minuta: { ruta: 'casa/feria/min.md', html: '<p>m</p>' } };
    const dEn = detalleAhora(enCurso, { plan: { foco: { paso: 'el índice' } }, ctx: leido, dia: d, refs: new Set(), ahora: AHORA_R });
    assert.equal(dEn.viene, undefined, 'en la que está, nada de «lo que viene»');
    assert.equal(dEn.acciones, undefined, 'entrar y prepararla ya van en la ficha');
    assert.deepEqual(dEn.ficha, { decidir: undefined, resultado: undefined, llevar: ['el boceto'], pedir: undefined, riesgo: undefined, nota: undefined },
        'lo que se decide ya está en la ficha');
    assert.deepEqual([dEn.personas, dEn.lugar], [['Ana', 'beto@x.cl'], 'sala 2'], 'con quién, sin su correo');
    assert.deepEqual([dEn.preparacion.abrir, dEn.minuta.abrir], [{ accion: 'abrir-ruta', valor: 'casa/feria/prep.md' }, { accion: 'abrir-ruta', valor: 'casa/feria/min.md' }]);
    assert.deepEqual(dEn.tareas.map(x => x.id), ['tarea:T3'], 'las tareas que el plan pone en el bloque');
    assert.deepEqual([dEn.proyecto.nombre, dEn.proyecto.abrir, dEn.proyecto.estado, dEn.proyecto.pendientes.length, dEn.proyecto.total],
        ['Feria', { accion: 'proy-ir', valor: 'casa/feria' }, '<p>est</p>', 6, 7], 'el proyecto: su Estado y los primeros seis');
    assert.ok(dEn.proyecto.pendientes.every(x => x.donde === undefined), 'sin decir de qué proyecto: es este');
    assert.deepEqual(dEn.foco, { paso: 'el índice', prioridad: undefined, corto: true });
    const dViene = detalleAhora(enCurso, { ctx: { estado: '', pendientes: [], sinProyecto: 'no sé de qué proyecto es esta reunión' }, dia: d, refs: new Set(),
        ahora: Date.parse('2026-11-17T11:10:00') });
    assert.equal(dViene.viene, '11:30 Revisión · empieza en 20min');
    assert.deepEqual(dViene.acciones.map(a => [a.texto, a.clic?.accion ?? a.url]), [['preparar o minuta', 'reunion'], ['entrar', 'https://x']]);
    assert.deepEqual(reunionDe(dViene.acciones[0].clic.valor), { titulo: 'Revisión', hora: '11:30', enlace: 'https://x', evento: 'r',
        asistentes: ['Ana <ana@x.cl>', 'beto@x.cl'] }, 'prepararla: lo que lee la pantalla');
    assert.equal(dViene.ficha.decidir, 'la foto', 'en la que viene, lo que se decide (la ficha es de lo libre)');
    assert.equal(dViene.sinProyecto, 'no sé de qué proyecto es esta reunión');
    assert.equal(detalleAhora(enCurso, { dia: d, refs: new Set(), ahora: AHORA_R }).cargando, true, 'sin leer, «leyendo»');
    const dFoco = detalleAhora(foco, { plan: { foco: { prioridad: 'el informe', paso: 'el índice', terminado: 'aprobado', pregunta: '¿y la feria?' } },
        ctx: { estado: '', pendientes: [] }, dia: d, refs: new Set(), ahora: Date.parse('2026-11-17T16:40:00') });
    assert.deepEqual(dFoco.foco, { prioridad: 'el informe', bloque: undefined, pregunta: '¿y la feria?' }, 'el estratégico: lo del foco que la ficha no dice');
    assert.equal(detalleAhora(undefined, { dia: d, refs: new Set(), ahora: AHORA_R }), undefined, 'sin bloque ni plan, nada que desplegar');
    assert.deepEqual(detalleAhora(undefined, { plan: { resultados: [{ texto: 'el informe' }], retrospectiva: { resultados: ['a medias'] } }, dia: d, refs: new Set(), ahora: AHORA_R }).resultados,
        [{ texto: 'el informe', como: 'a medias' }]);
    for (const malo of ['', 'x', '[]', '["solo"]', '{"a":1}']) assert.equal(reunionDe(malo), undefined, malo);
    assert.deepEqual(reunionDe('["C","15:00",null,null,null]'), { titulo: 'C', hora: '15:00', enlace: '', evento: '', asistentes: [] }, 'sin enlace ni id');
    assert.equal(DESPLEGADA, 'telar.tactica.ahora');
    // el pie: cuántas tareas quedan, y las fuentes (los bloques, los feeds) con lo que dicen de sí; las fijas, no
    const quedan = ['T4', 'T5'].map(id => ({ ref: id, dias: id === 'T4' ? null : -2, fila: { ficha: true, mia: true } }));
    assert.deepEqual(resto(quedan, [{ clave: 'tactica', accion: 'pantalla', valor: 'tactica', nombre: 'táctica', aviso: '' },
        { clave: 'bloque:mensajes', accion: 'bloque', valor: 'mensajes', nombre: 'mensajes', aviso: '3 sin leer' },
        { clave: 'pestana:leer', accion: 'pestana', valor: 'leer', nombre: 'leer', aviso: '' }]).map(r => [r.texto ?? `${r.cuenta} ${r.nombre}`, r.clic.accion, r.clic.valor ?? '']),
        [['2 tareas más (1 vencida, 1 sin fecha)', 'revisar', 'mias'], ['0 para algún día', 'revisar', 'algun-dia'], ['mensajes: 3 sin leer', 'bloque', 'mensajes'], ['leer', 'pestana', 'leer']]);

    // todo junto, con el día de mentira del catálogo (componentes/muestras-tactica.ts)
    const { ESTADOS } = await armar('muestras-tactica');
    const de = c => ESTADOS.find(x => x.clave === c).tactica('lado');
    const { porDecidir } = await armar('tactica');
    const r = de('reunion');
    // Ahora desplegada, con lo leído de mentira: la reunión con su preparación, la minuta y su proyecto; el bloque, con su foco y su tarea
    assert.deepEqual([r.ahora.detalle.proyecto.nombre, !!r.ahora.detalle.preparacion, !!r.ahora.detalle.minuta, r.ahora.detalle.cargando],
        ['Vitrina', true, true, undefined]);
    const bl = de('bloque').ahora.detalle;
    assert.deepEqual([bl.foco.pregunta, bl.tareas.map(x => x.id), bl.proyecto, bl.cargando], ['¿las cifras de la feria entran en este informe o en el de enero?',
        ['tarea:T44'], undefined, undefined]);
    assert.deepEqual([r.ahora.tipo, r.ahora.titulo, r.hacer[0].titulo, r.hacer[0].nota], ['reunion', 'Revisión de diseño', 'Comité', 'llevar 1 cosa']);
    assert.match(r.hacer[0].ayuda, /llevar: los tres escenarios del presupuesto/);
    assert.deepEqual(r.vivo.map(x => x.id), ['permiso:Vitrina'], 'la pregunta en vivo de un hilo, arriba');
    assert.deepEqual(r.decidir.slice(0, 5).map(x => [x.titulo, x.tarea?.titulo ?? x.donde ?? '', x.peso?.nivel ?? '']), [
        ['Aprobar el stand doble ($2,4M) antes del Comité', 'Feria del Libro: presupuesto del stand', 'alto'], ['¿Aceptamos el 12% ($1,8M en total) o contraofertamos un 8%?', 'Colegio del Valle: el pedido del plan lector 2027', 'alto'],
        ['¿Renuevo igual o cotizo con otras dos?', 'Seguro del local: renovarlo', 'medio'], ['¿Dónde sale la reseña de «El libro de la feria»?', 'El boletín de diciembre', 'medio'],
        ['¿Quién la da: tú o la encargada de la tienda?', 'Feria del Libro: el ciclo de charlas', 'medio']],
        'la fecha dura (el stand) arriba, después el peso (el colegio) y después la que espera hace más');
    const deLa = id => r.decidir.find(x => x.id === id);
    const suelta = deLa('pregunta:casa/2026-10-28-cierre-de-enero');
    assert.deepEqual([suelta.id, suelta.sinTarea, suelta.sinContexto, suelta.peso], ['pregunta:casa/2026-10-28-cierre-de-enero', true, true, { nivel: 'bajo', urgencia: true }], 'una de antes, sin tarea ni contexto, también está');
    const dia = deLa('pregunta:casa/2026-11-16-que-dia-sale');
    assert.deepEqual([dia.escribiste, dia.de, dia.retirable, dia.cortos], ['hace 5 min', 'boletin', true, ['criterio']], 'le escribió al hilo después de que la planteó');
    assert.deepEqual(r.pedidas.map(q => [q.impedimento?.que ?? '', q.titulo, q.porque.texto]), [
        ['', 'Firmar la cotización y mandarla escaneada cuando decidas el descuento', 'espera el colegio'],
        ['', 'Pagar la cuota del stand ($180 mil) antes del viernes', 'vence el vie'],
        ['firma', 'Firmar el contrato con la imprenta', 'vence mañana'], ['pago', 'Pagar la patente del local', 'vence el 27-nov'],
        ['acceso', 'Bajar la cartola de noviembre', 'sin fecha']], 'en Hacer: lo preparado de antes y las tareas con impedimento, en un solo orden');
    assert.ok(!r.hacer.concat(r.pedidas).some(q => q.id === 'tarea:T80'), 'la que espera una decisión no se hace todavía');
    const primeras = [deLa('tarea:T70'), deLa('tarea:T25')];
    assert.deepEqual(primeras[0].porque, { texto: 'el colegio espera hoy', tono: 'espera' });
    assert.deepEqual(primeras[1].porque, { texto: 'vence el jue', tono: 'atencion' }, 'la fecha dura, con color');
    assert.equal(r.pedidas[0].tamano, 'rapida', 'lo que pide hacer, con el tamaño de su tarea');
    assert.deepEqual(primeras[0].filas.map(o => `${o.texto}${o.recomendada ? '*' : ''}`),
        ['aceptar el 12%', 'contraofertar un 8%*', 'consultarlo con la contadora', 'otra respuesta'], 'decidir, una fila por cada opción que declara, y otra respuesta');
    assert.deepEqual(primeras[1].material, [{ nombre: 'presupuesto.md', direccion: 'archivo:casa/feria/presupuesto.md' }]);
    const carta = deLa('pregunta:casa/2026-11-17-carta-socios');
    assert.deepEqual([carta.motivos, carta.material, carta.filas.map(f => [f.texto, f.nota, !!f.irreversible])],
        [['sale a otras personas', 'no se deshace'], [{ nombre: 'el borrador', direccion: 'archivo:casa/boletin/carta-socios.md' }],
            [['Enviarla', 'sale hoy a los 52 socios', true], ['Cambiarla antes', 'dime qué, y te la muestro de nuevo', false], [carta.filas[2].texto, carta.filas[2].nota, false]]],
        'aprobar un borrador es una decisión: por qué es suya, el borrador y lo que cambia con cada opción');
    assert.equal(porDecidir(r.decidir, r.vivo), 15);
    assert.deepEqual(r.contestadas.map(c => [c.id, c.cuando, c.encargada ?? '']), [['tarea:T15', '11:20', '11:42'], ['tarea:T27', '10:05', ''], ['tarea:T33', 'ayer 18:30', '']],
        'lo contestado en la mañana de mentira (una ya encargada) y ayer');
    assert.equal(r.pasada.texto, 'próxima pasada 12:00', 'a las 11:45, la de las 12:00 (pulso pasa cada hora)');
    assert.equal(ESTADOS.find(x => x.clave === 'reunion').datos.agente, 'Avances');
    const hoy = de('hoy');
    assert.ok(hoy.decidir.length > 5 && hoy.pedidas.length > 3, 'sin nada declarado: lo preparado, a Hacer; lo demás, a Decidir');
    assert.ok(!hoy.vias, 'nada queda sin clasificar: hay dos bloques');
    assert.equal(de('libre').ahora.caben, 'las 4 decisiones (≈8min) y «Mandar el pedido de diciembre a la distribuidora» (rápida)');
    assert.equal(porDecidir(de('nada').decidir), 0);
    assert.ok(de('muchas').decidir.length > 4, 'más que el tope');
    const sp = de('sinplan');
    assert.deepEqual([sp.sinPlan, sp.hacer.map(q => q.id)], [true, ['tarea:T40']], 'sin plan: lo que vence hoy, sin la reunión');
}
// 17. Modos y mundos (componentes/modos-mundos.ts, el prototipo): el horario de un mundo y el mundo puesto (por su horario,
// fuera de él, a mano hasta el próximo cambio), los cuatro modos y sus controles. Y Todo (componentes/todo.ts): lo del
// mundo puesto primero, lo de los otros al final (el mundo ordena, no esconde), los topes por fuente y una fuente entera.
{
    const M = await armar('modos-mundos');
    const { leerTramo, leerHorario, enTramo, mundoAhora, MODOS, EJEMPLO, modosEnFila, mundoBoton, decirMundo, decirTramo, opcionesMundo } = M;
    // los tramos: días y horas, cualquiera puede faltar; un tramo puede pasar la medianoche
    assert.deepEqual(leerTramo('lun-vie 9:00-19:00'), { dias: [1, 2, 3, 4, 5], desde: 540, hasta: 1140 });
    assert.deepEqual(leerTramo('sáb-dom'), { dias: [0, 6], desde: 0, hasta: 1440 }, 'el día entero');
    assert.deepEqual(leerTramo('lun,miércoles,vie 8:30-12'), { dias: [1, 3, 5], desde: 510, hasta: 720 });
    assert.deepEqual(leerTramo('20:00-23:00').dias, [0, 1, 2, 3, 4, 5, 6], 'sin días: todos');
    assert.deepEqual(leerTramo('todos'), { dias: [0, 1, 2, 3, 4, 5, 6], desde: 0, hasta: 1440 });
    assert.deepEqual(leerTramo('vie-lun 22-2'), { dias: [0, 1, 5, 6], desde: 1320, hasta: 120 }, 'un rango que da la vuelta a la semana');
    for (const malo of ['', 'lunes a viernes', 'lun 25:00-26:00', 'lun 9-9', 'xyz 9-10', 'lu 9-10', '9:00']) {
        assert.throws(() => leerTramo(malo), /«/, `no se entiende: «${malo}»`);
    }
    assert.equal(leerHorario(['lun-vie 9-13', 'lun-vie 14-19']).length, 2, 'una lista de tramos');
    assert.deepEqual(leerHorario(undefined), []);
    assert.equal(decirTramo(leerTramo('lun-vie 9:00-19:00')), 'lun–vie 9:00–19:00');
    assert.equal(decirTramo(leerTramo('sáb-dom')), 'sáb, dom');
    // la noche de un viernes y la madrugada del sábado son del tramo; la del jueves y el sábado a las 3, no
    const noche = leerTramo('vie 22:00-2:00');
    const d = (dia, hh, mm = 0) => new Date(2026, 10, 15 + dia, hh, mm);   // 15-nov-2026 es domingo: d(2) es martes
    assert.ok(enTramo(noche, d(5, 23)) && enTramo(noche, d(6, 1)), 'viernes 23:00 y sábado 1:00');
    assert.ok(!enTramo(noche, d(6, 3)) && !enTramo(noche, d(4, 23)), 'sábado 3:00 y jueves 23:00');

    // el mundo puesto: trabajo de lunes a viernes de 9 a 19; fuera, lo personal
    const mundos = [{ clave: 'trabajo', nombre: 'trabajo', color: 'cian', horario: leerHorario('lun-vie 9:00-19:00') },
        { clave: 'personal', nombre: 'personal', color: 'magenta' }];
    const o = { fuera: 'personal' };
    const ver = (p) => [p.mundo, p.por, p.hasta && `${p.hasta.getDate()} ${p.hasta.getHours()}:${String(p.hasta.getMinutes()).padStart(2, '0')}`, p.luego];
    assert.deepEqual(ver(mundoAhora(mundos, d(2, 11, 45), o)), ['trabajo', 'horario', '17 19:00', 'personal'], 'martes 11:45');
    assert.deepEqual(ver(mundoAhora(mundos, d(2, 20, 30), o)), ['personal', 'fuera', '18 9:00', 'trabajo'], 'martes 20:30: hasta mañana');
    assert.deepEqual(ver(mundoAhora(mundos, d(6, 11), o)), ['personal', 'fuera', '23 9:00', 'trabajo'], 'el sábado: hasta el lunes');
    assert.deepEqual(ver(mundoAhora(mundos, d(2, 8, 59), o)), ['personal', 'fuera', '17 9:00', 'trabajo'], 'un minuto antes');
    assert.deepEqual(ver(mundoAhora(mundos, d(2, 19), o)), ['personal', 'fuera', '18 9:00', 'trabajo'], 'el borde es del siguiente');
    // a mano: dura hasta el próximo cambio del horario que había al elegirlo, y después vuelve solo
    const aMano = { mundo: 'personal', desde: d(2, 11, 40) };
    assert.deepEqual(ver(mundoAhora(mundos, d(2, 11, 45), { ...o, aMano })), ['personal', 'a-mano', '17 19:00', 'personal']);
    assert.deepEqual(ver(mundoAhora(mundos, d(2, 19, 10), { ...o, aMano })), ['personal', 'fuera', '18 9:00', 'trabajo'], 'ya venció');
    assert.deepEqual(ver(mundoAhora(mundos, d(2, 21), { ...o, aMano: { mundo: 'trabajo', desde: d(2, 20) } })), ['trabajo', 'a-mano', '18 9:00', 'trabajo'],
        'trabajo a mano de noche: hasta mañana a las 9');
    assert.deepEqual(ver(mundoAhora(mundos, d(2, 11, 45), { ...o, aMano: { mundo: '', desde: d(2, 11) } })).slice(0, 2), ['', 'a-mano'], 'ambos, a mano');
    // sin `fuera`, fuera de todo horario es ambos; dos horarios que se pisan, también
    assert.deepEqual(ver(mundoAhora(mundos, d(2, 20, 30))).slice(0, 2), ['', 'fuera']);
    const pisan = [mundos[0], { ...mundos[1], horario: leerHorario('mar 11:00-12:00') }];
    assert.equal(mundoAhora(pisan, d(2, 11, 30), o).mundo, 'personal', 'en los dos: ninguno manda, rige el de fuera');
    // sin horarios: el de a mano, o el de fuera (ambos)
    const sin = mundos.map(m => ({ ...m, horario: undefined }));
    assert.deepEqual(ver(mundoAhora(sin, d(2, 11))), ['', 'sin-horario', undefined, undefined]);
    assert.deepEqual(ver(mundoAhora(sin, d(2, 11), { aMano: { mundo: 'trabajo', desde: d(2, 10) } })).slice(0, 3), ['trabajo', 'a-mano', undefined]);

    // de fábrica, dos (todo y foco); el ejemplo del catálogo, los cuatro con sus teclas (táctica y estrategia, propios)
    assert.deepEqual(MODOS.map(m => m.clave), ['todo', 'foco']);
    assert.deepEqual(EJEMPLO.map(m => `${m.clave}:${m.tecla}`), ['tactica:1', 'estrategia:2', 'foco:3', 'todo:4']);
    // la fila de los modos: el puesto marcado; ninguno lleva número, tampoco táctica
    const fila = modosEnFila(EJEMPLO, 'todo');
    assert.match(fila, /class="modos-modo si" data-accion="modos-modo" data-id="todo"/);
    assert.match(fila, /data-id="tactica"[^>]*><span class="i">.*?<\/span><span class="txt">táctica<\/span><\/a>/);
    assert.ok(!fila.includes('modos-numero'), 'táctica sin número');
    // el mundo: el planeta y su nombre en su color (hasta cuándo, en la ayuda); con ambos, sin color
    const martes = d(2, 11, 45);
    const boton = mundoBoton(mundoAhora(mundos, martes, o), mundos, martes);
    assert.match(boton, /style="--mundo-c: var\(--cian\)"><span class="i mundo-icono">.<\/span><span class="mundo-nombre">trabajo<\/span><\/a>$/u);
    assert.match(boton, /title="el mundo: trabajo \(por su horario\) · a las 19:00 pasa a/);
    const ambos = mundoBoton({ mundo: '', por: 'a-mano' }, mundos, martes);
    assert.match(ambos, /class="mundo-boton ambos"/);
    assert.ok(!ambos.includes('--mundo-c'), 'ambos, en el color del texto');
    assert.equal(decirMundo(mundoAhora(mundos, martes, { ...o, aMano }), mundos, martes).como, 'a mano, hasta las 19:00');
    // su menú (el del prototipo; en la página, la ventana de mundos): volver al horario solo si se eligió a mano; lo sin
    // clasificar, si hay
    const ids = (p, n) => opcionesMundo(p, mundos, n).filter(x => !x.separador).map(x => x.id);
    assert.deepEqual(ids(mundoAhora(mundos, martes, o), 0), ['trabajo', 'personal', '', '__editar']);
    assert.deepEqual(ids(mundoAhora(mundos, martes, { ...o, aMano }), 4), ['trabajo', 'personal', '', '__horario', '__sin', '__editar']);
    assert.equal(opcionesMundo(mundoAhora(mundos, martes, o), mundos, 0, 'personal')[1].description, 'fuera de todo horario');

    // Todo
    const T = await armar('todo');
    const { todo, barraTodo, cuantas, resaltar, POR_FUENTE } = T;
    const f = (clave, cuenta) => ({ clave, nombre: clave, icono: 'I', color: 'cian', cuenta, dice: { trabajo: 'algo', '': 'todo' } });
    const fuentes = [f('tareas', { trabajo: 10, personal: 4, 'sin-clasificar': 2 }), f('correo', { trabajo: 3, personal: 1, 'sin-clasificar': 0 })];
    assert.deepEqual([cuantas(fuentes[0], 'trabajo'), cuantas(fuentes[0], '')], [12, 16],
        'con un mundo: lo suyo y lo sin clasificar; con ambos, todo');
    assert.equal(resaltar('Armar la Vitrina', 'vitrina'), 'Armar la <span class="todo-hallado">Vitrina</span>');
    assert.equal(resaltar('La vitrína', 'vitrina'), 'La <span class="todo-hallado">vitrína</span>', 'sin tildes ni mayúsculas');
    assert.ok(resaltar('<b>vitrina', 'vitrina').startsWith('&lt;b&gt;'), 'lo escrito se escapa');
    // sin buscar: una fila por fuente, sin decir lo que queda en el otro mundo
    const sinBuscar = todo({ fuentes, mundos, puesto: 'trabajo' });
    assert.equal((sinBuscar.match(/class="item todo-fuente"/g) ?? []).length, 2);
    assert.match(sinBuscar, /data-valor="tareas".*tareas<\/span> <span class="item-sufijo">12<\/span>/);
    assert.doesNotMatch(sinBuscar, /personal|otros mundos/);
    assert.match(sinBuscar, /id="todo-cuenta">15</, 'la cuenta del buscador: todo lo del mundo');
    // buscando: por fuente, hasta el tope y «+N más»; lo de los otros mundos, en ninguna parte; lo sin clasificar, con su marca
    const c = (fuente, i, mundo = 'trabajo') => ({ fuente, id: `${fuente}:${i}`, titulo: `vitrina ${i}`, mundo });
    const halladas = [...[1, 2, 3, 4, 5, 6].map(i => c('tareas', i)), c('tareas', 7, 'personal'), c('correo', 8, 'sin-clasificar')];
    const buscando = todo({ fuentes, mundos, puesto: 'trabajo', buscado: 'vitrina', halladas });
    assert.equal((buscando.match(/data-valor="tareas:\d"/g) ?? []).length, POR_FUENTE, `${POR_FUENTE} del mundo, y la del otro no`);
    assert.match(buscando, /\+2 más<\/span> <span class="item-sufijo tono-tenue">en tareas, con «vitrina»/);
    assert.match(buscando, /data-valor="correo:8".*todo-mundo sin">sin clasificar/s);
    assert.doesNotMatch(buscando, /tareas:7|personal|otros mundos/, 'lo de otro mundo ni se ve ni se nombra');
    assert.match(todo({ fuentes, mundos, puesto: 'trabajo', buscado: 'vitrina', halladas: [c('tareas', 7, 'personal')] }), /nada con «vitrina» en este mundo/);
    assert.match(buscando, /id="todo-cuenta">7 de 15</);
    assert.match(buscando, /data-accion="todo-filtro" data-id="fuente:tareas".*filtros-cuenta">6</s, 'cuántas de cada fuente');
    // con ambos, todo, y cada una dice el suyo
    const conAmbos = todo({ fuentes, mundos, puesto: '', buscado: 'vitrina', halladas });
    assert.match(conAmbos, /style="--mundo-c: var\(--cian\)">trabajo/);
    assert.match(todo({ fuentes, mundos, puesto: '', buscado: 'vitrina', halladas, filtro: 'tareas' }), /data-valor="tareas:7".*style="--mundo-c: var\(--magenta\)">personal/s);
    // una fuente entera: lo hecho, al final; la barra vuelve a Todo
    const entera = todo({ fuentes, mundos, puesto: 'trabajo', abierta: { fuente: 'tareas', total: 12,
        cosas: [{ ...c('tareas', 1), pasada: true }, c('tareas', 2)] } });
    assert.ok(entera.indexOf('tareas:2') < entera.indexOf('hechas y descartadas') && entera.indexOf('hechas y descartadas') < entera.indexOf('tareas:1'));
    assert.match(entera, /… y 10 más/);
    // las cuentas, en el globo del título: a la vista, la barra lleva solo el título y los botones
    assert.equal(barraTodo({ fuentes, mundos, puesto: 'trabajo' }).ayuda, '15 en trabajo');
    const bt = barraTodo({ fuentes, mundos, puesto: 'trabajo', abierta: { fuente: 'tareas', total: 12, cosas: [] } });
    assert.deepEqual([bt.nombre, bt.volver?.accion, bt.ayuda], ['tareas', 'todo-volver', '12 · todas, sin filtros · trabajo']);
    // filtrado a una fuente, todo lo suyo, sin «+N más» (una sin pestaña, como los objetos de un módulo, se ve entera así)
    const filtrado = todo({ fuentes, mundos, puesto: 'trabajo', buscado: 'vitrina', halladas, filtro: 'tareas' });
    assert.equal((filtrado.match(/data-valor="tareas:\d"/g) ?? []).length, 6, 'las seis del mundo');
    assert.ok(!filtrado.includes('más</span>'));
    assert.ok(!filtrado.includes('correo:8'), 'solo la fuente filtrada');
    // en la página (vistas/dashboard/todo.ts): los documentos de un grafo, una fuente más (`objeto:doc`), con su ícono y
    // su tinta; lo que no tiene fecha dice su estado al final («12 conexiones»); el del otro mundo no sale
    const outfile = path.join(path.dirname(salida), 'todo-vista.cjs');
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'vistas', 'dashboard', 'todo.ts')], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
    const { cosaDe, deFuente } = require(outfile);
    const iconos = path.join(path.dirname(salida), 'iconos.cjs');
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'web', 'iconos.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: iconos, logLevel: 'warning' });
    const { I } = require(iconos);
    assert.deepEqual(deFuente('objeto:doc'), [I.documento, 'amarillo']);
    assert.deepEqual(deFuente('objeto:decision'), [I.ficha, 'blanco'], 'el tipo de otro módulo: el de los objetos');
    assert.deepEqual(deFuente('bloque:correo'), [I.ventana, 'violeta']);
    const doc = (titulo, mundo, n) => ({ fuente: 'objeto:doc', direccion: `doc:${titulo}.md`, id: `${titulo}.md`, titulo, donde: `notas/${titulo}.md`,
        cuando: '', estado: `${n} conexiones`, pasada: false, mundo, datos: { ruta_abs: `/casa/notas/${titulo}.md` } });
    const unDoc = cosaDe(doc('vitrina', 'trabajo', 12), 'objeto:doc|0');
    assert.deepEqual([unDoc.titulo, unDoc.donde, unDoc.meta, unDoc.mundo], ['vitrina', 'notas/vitrina.md', '12 conexiones', 'trabajo']);
    assert.equal(cosaDe({ ...doc('x', 'trabajo', 1), fuente: 'tareas', estado: 'activa' }, 'tareas|0').meta, '', 'una tarea sin fecha no dice su estado');
    const conDocs = todo({ fuentes: [...fuentes, { clave: 'objeto:doc', nombre: 'documentos', icono: I.documento, color: 'amarillo', cuenta: {}, dice: {} }],
        mundos, puesto: 'trabajo', buscado: 'vitrina',
        halladas: [cosaDe(doc('vitrina vieja', 'personal', 3), 'objeto:doc|0'), cosaDe(doc('vitrina', 'trabajo', 12), 'objeto:doc|1')] });
    assert.match(conDocs, /data-fuente="objeto:doc">.*documentos.*data-valor="objeto:doc\|1".*12 conexiones/s);
    assert.ok(!conDocs.includes('objeto:doc|0'), 'el documento personal, en ninguna parte');
}
// 18. el mundo puesto de la página (web/mundo.ts): lo elegido a mano, el siguiente, lo que se ve (lo suyo y lo sin
// clasificar). Sin horarios, para no depender de la hora en que corre la prueba
{
    const outfile = path.join(path.dirname(salida), 'mundo-web.cjs');
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'web', 'mundo.ts')], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
    const W = require(outfile);
    const avisos = [];
    W.alCambiar(() => avisos.push(W.puesto().mundo));
    assert.ok(W.seVe('trabajo') && W.seVe(''), 'sin [mundos], todo se ve');
    W.recibir({ mundos: [{ nombre: 'trabajo', color: 'cian', horario: [] }, { nombre: 'personal', color: 'magenta', horario: [] }], mundos_fuera: '' });
    assert.deepEqual([W.puesto().mundo, W.puesto().por], ['', 'sin-horario'], 'sin horarios ni nada elegido: ambos');
    W.poner('personal');
    assert.deepEqual([W.puesto().mundo, W.puesto().por, W.filtrando()], ['personal', 'a-mano', 'personal']);
    assert.ok(W.seVe('personal') && W.seVe('') && W.seVe(undefined) && !W.seVe('trabajo'), 'lo suyo y lo sin clasificar');
    W.poner('casa');
    assert.equal(W.puesto().mundo, 'personal', 'uno que no se declara no se pone');
    assert.ok(!W.enElPuesto('trabajo') && W.enElPuesto('personal') && W.enElPuesto(''), 'la barra también');
    W.siguiente();
    assert.equal(W.puesto().mundo, '', 'después de personal (el último), ambos');
    W.siguiente();
    assert.deepEqual([W.puesto().mundo, W.puesto().por], ['', 'sin-horario'], 'y de ambos, de vuelta al horario');
    W.siguiente();
    assert.equal(W.puesto().mundo, 'trabajo');
    W.volverAlHorario();
    assert.equal(W.puesto().por, 'sin-horario');
    assert.ok(avisos.length >= 6, 'cada cambio avisa');
    assert.equal(W.mundo(), undefined);
}
// 19. las iniciativas en la pantalla de proyectos (vistas/dashboard/iniciativas.ts): lo que se lee de su frontmatter, sus
// grupos por programa (la que se llama como el programa lo encabeza; las sin programa ni hijas, en «sin programa», al final) y
// sus filas, que se eligen como las de un proyecto
{
    const outfile = path.join(path.dirname(salida), 'iniciativas.cjs');
    await build({ entryPoints: [path.join(aqui, '..', 'src', 'vistas', 'dashboard', 'iniciativas.ts')], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
    const N = require(outfile);
    const u = (slug, nombre, fm = {}, o = {}) => ({ ruta: `casa/iniciativas/${slug}`, nombre, arquetipo: 'iniciativa', modificado: null, hilo: '', vivo: false, frontmatter: fm, ...o });
    // su prioridad, el campo de fábrica (telar.campos, `PRIORIDAD`): la palabra, o el número que se lee igual
    const PRI = v => ({ valores: { prioridad: v } });
    const DECL = { iniciativa: { prioridad: { tipo: 'lista', nombre: 'prioridad', en: '{frontmatter:prioridad}', vacio: 'sin prioridad',
        valores: [{ valor: 'alta' }, { valor: 'media' }, { valor: 'baja' }], sinonimos: { 1: 'alta', 2: 'media', 3: 'baja' } } } };
    const club = u('club-lectura', 'Club de lectura', { estado: 'en curso', dueno: 'Ana' }, PRI('alta'));
    const canales = u('canales', 'Canales', { programa: 'club-lectura', dueno: 'Ana', proxima_decision: 'no se lee' }, PRI('media'));
    const boletin = u('boletin', 'Boletín', { programa: 'Club-Lectura' }, { estado: 'Activo' });
    const encuentros = u('encuentros', 'Encuentros', { programa: 'club-lectura' }, PRI('1'));
    const costos = u('costos', 'Tablero de costos', { programa: 'gestion' }, PRI('Baja'));
    const inventario = u('inventario', 'Inventario', { dueno: 'Bruno' });
    const bodega = u('bodega', 'Bodega', {}, PRI('enorme'));
    const todas = [inventario, costos, boletin, canales, club, encuentros, bodega];
    // lo que se lee: el estado del frontmatter o, si no lo dice, el de su tabla
    assert.deepEqual(N.deIniciativa(canales, 'programa'), { dueno: 'Ana', estado: '', grupo: 'club-lectura', programa: 'club-lectura',
        visto: { escrito: '', valor: '', fuera: false, fuente: '', cambia: false } });
    assert.equal(N.deIniciativa(boletin, 'programa').estado, 'Activo');
    assert.equal(N.deIniciativa(canales, '').grupo, '', 'sin campo, sin grupo');
    // los grupos: el programa con la suya primero (sus hijas por prioridad y nombre), el que no la tiene después, y las sin programa
    const gs = N.agrupar(todas, 'programa', undefined, DECL);
    assert.deepEqual(gs.map(g => [g.clave, g.nombre, g.cabeza?.nombre ?? null, g.hijas.map(x => x.nombre)]), [
        ['club-lectura', 'Club de lectura', 'Club de lectura', ['Encuentros', 'Canales', 'Boletín']],
        ['gestion', 'gestion', null, ['Tablero de costos']],
        ['', 'sin programa', null, ['Bodega', 'Inventario']],
    ]);
    assert.equal(N.programas(gs), 2);
    assert.deepEqual(N.agrupar(todas, '').map(g => [g.nombre, g.hijas.length]), [['', 7]], 'sin agrupar, todas juntas');
    assert.deepEqual(N.agrupar([], 'programa'), []);
    // un programa del perfil (no está en la lista: no es una iniciativa) da el nombre de su grupo
    const progs = N.nombresProgramas([{ ruta: 'casa/programas/gestion', direccion: 'proyecto:casa/programas/gestion', clave: 'gestion', nombre: 'Gestión interna', arquetipo: 'programa' }]);
    const conProg = N.agrupar(todas, 'programa', progs);
    assert.deepEqual(conProg.map(g => [g.clave, g.nombre, !!g.programa]), [['club-lectura', 'Club de lectura', false], ['gestion', 'Gestión interna', true], ['', 'sin programa', false]]);
    assert.match(N.htmlIniciativas(todas, 'programa', { programas: progs }), /Gestión interna/, 'su sección, con el nombre del programa');
    assert.match(N.comoVaIniciativa(costos, 'programa', undefined, progs).join(' '), /programa Gestión interna/, 'y el detalle');
    // la que encabeza no va dentro de su grupo aunque diga ser de él
    const propia = u('club-lectura', 'Club', { programa: 'club-lectura' });
    assert.deepEqual(N.agrupar([propia, canales], 'programa').map(g => [g.cabeza?.nombre, g.hijas.map(x => x.nombre)]), [['Club', ['Canales']]]);
    // su vista (proyectos › interno), con las piezas de la casa (componentes/seccion.ts): cada grupo una sección, con su
    // separador y cuántas tiene; dentro, cada fila un ítem, la que lo encabeza primera
    const h = N.htmlIniciativas(todas, 'programa', { declaraciones: DECL, sel: canales.ruta, cuentas: new Map([[canales.ruta, 3]]), proximos: new Map([[canales.ruta, { texto: '¿Abrimos <el> canal?', de: 'tarea' }]]) });
    assert.match(h, /^<div id="iniciativas"><div class="item encabezado encabezado-item proy-enc">[^]*?<\/div><div class="sep"><\/div><div class="item cabecera ini-grupo" data-accion="proy-seccion" data-id="ini:club-lectura" data-grupo="club-lectura" data-sec="ini:club-lectura"/,
        'arriba, los nombres de sus columnas; y cada grupo, una sección con su separador (la línea de arriba), que se pliega en la página');
    assert.match(h, /<span class="item-titulo">Club de lectura<\/span> <span class="item-sufijo tono-tenue">4<\/span>/, 'el grupo, con cuántas tiene (la que lo encabeza, también)');
    assert.ok(h.indexOf('data-id="ini:club-lectura"') < h.indexOf('ini-cabeza') && h.indexOf('ini-cabeza') < h.indexOf('casa/iniciativas/encuentros'), 'la que lo encabeza, primera en él');
    assert.match(h, /<div class="item activa con-enlace proy ini" data-valor="casa\/iniciativas\/canales"[^>]*data-grupo="club-lectura"[^>]*data-pend="3"[^>]*data-prioridad="2"/, 'la elegida, con sus pendientes');
    assert.match(h, /data-id="ini:gestion"[^>]*title="programa «gestion»: ninguna iniciativa se llama así/, 'un programa sin la suya: su nombre');
    assert.match(h, /data-id="ini:"[^>]*><span class="item-inicio">.*?<span class="item-titulo">sin programa<\/span> <span class="item-sufijo tono-tenue">2<\/span>/);
    assert.ok(h.indexOf('ini-cabeza') < h.indexOf('data-id="ini:gestion"') && h.indexOf('data-id="ini:gestion"') < h.indexOf('data-id="ini:"'), 'en su orden');
    assert.ok(h.includes('&lt;el&gt;') && !h.includes('<el>'), 'lo escrito se escapa');
    const filaDe = (html, slug) => { const i = html.indexOf(`data-valor="casa/iniciativas/${slug}"`); return html.slice(html.lastIndexOf('<div class="item', i), html.indexOf('</div>', i)); };
    assert.match(filaDe(h, 'canales'), /<span class="item-inicio"><span class="item-ranura tono-p2 cambia" data-accion="proy-prioridad" data-valor="casa\/iniciativas\/canales" title="prioridad media · clic: cambiarla"><span class="circulo tam-chico" style="--lleno: 50%"><\/span><\/span>/,
        'la prioridad, la señal de un hilo, en su primera ranura: un clic la cambia');
    assert.match(filaDe(h, 'bodega'), /class="item-ranura tono-p0 cambia"[^>]*title="prioridad «enorme», que no es una de las suyas · clic: cambiarla"/, 'una que no es ninguna: el punto, y lo dice');
    assert.match(filaDe(h, 'boletin'), /class="item-ranura tono-p0 cambia"[^>]*title="sin prioridad · clic: cambiarla"/);
    assert.ok(!N.htmlIniciativas(todas, 'programa').includes('proy-prioridad'), 'un perfil que la apaga: sin su ranura');
    assert.match(filaDe(h, 'canales'), /<span class="item-enlace"[^>]*><span class="item-titulo">Canales<\/span><\/span> <span class="item-sufijo tono-tenue" title="próximo paso \(su tarea más urgente\): ¿Abrimos &lt;el&gt; canal\?">¿Abrimos &lt;el&gt; canal\?<\/span>/,
        'su próximo paso, tras el nombre y tenue: se corta antes que él');
    assert.match(filaDe(h, 'canales'), /<span class="item-meta"><span class="dueno-i" title="dueño: Ana\nsu perfil no lo declara como campo: se cambia en su documento">Ana<\/span><span class="tareas-p"[^>]*>3<\/span><\/span>/, 'al final, quién la lleva y cuántos pendientes');
    assert.match(filaDe(h, 'canales'), /<span class="item-acciones"><span class="item-accion item-menu cuadrada" data-accion="proy-menu" data-valor="casa\/iniciativas\/canales"/, 'su ⋯, el menú del ítem');
    assert.ok(!h.includes('class="fila'), 'ninguna fila hecha a mano');
    assert.equal(N.htmlIniciativas([], 'programa'), '', 'sin iniciativas, nada');
    assert.ok(!N.htmlIniciativas(todas, '').includes('data-id="ini:club'), 'sin agrupar, una sola sección');
    // lo de interno (la sección A del encargo): mi papel, el próximo paso, las ideas plegadas, sin las
    // terminadas ni las descartadas, y los filtros «me toca» y «sin próximo paso»
    {
        const VOCI = N.vocabularioDe({ estados: ['idea', 'en curso', 'terminada', 'descartada'] });
        const yoMismo = d => d === 'Yo Mismo';
        const mia = u('mia', 'La mía', { programa: 'club-lectura', dueno: 'Yo Mismo', estado: 'en curso' });
        const ajena = u('ajena', 'La ajena', { programa: 'club-lectura', dueno: 'Otra Persona', estado: 'en curso' });
        const huerfana = u('huerfana', 'La huérfana', { programa: 'club-lectura', estado: 'en curso' });
        const idea = u('idea', 'Una idea', { programa: 'club-lectura', estado: 'idea' });
        const fin = u('fin', 'Ya terminó', { programa: 'club-lectura', estado: 'terminada' });
        const no = u('no', 'Descartada', { programa: 'club-lectura', estado: 'descartada' });
        const xs = [mia, ajena, huerfana, idea, fin, no];
        const prox = new Map([['casa/iniciativas/mia', { texto: 'T12 · llamar al proveedor', de: 'tarea' }], ['casa/iniciativas/ajena', { texto: '', de: '' }]]);
        const o = { voc: VOCI, esMia: yoMismo, proximos: prox };
        const hi = N.htmlIniciativas(xs, 'programa', o);
        assert.ok(!hi.includes('casa/iniciativas/fin') && !hi.includes('casa/iniciativas/no'), 'sin las terminadas ni las descartadas');
        assert.match(filaDe(hi, 'mia'), /<span class="dueno-i" title="mi papel: la llevo \(dueño: Yo Mismo\)\nsu perfil no lo declara[^"]*">lo llevo<\/span>/, 'mi papel: la llevo');
        assert.match(filaDe(hi, 'ajena'), /<span class="dueno-i tono-tenue" title="mi papel: la sigo; la lleva Otra Persona\nsu perfil no lo declara[^"]*">Otra Persona<\/span>/, 'la sigo: quién la lleva');
        assert.match(filaDe(hi, 'huerfana'), /<span class="dueno-i tono-apagado" title="mi papel: sin definir[^"]*">sin definir<\/span>/, 'sin dueño: sin definir');
        assert.match(filaDe(hi, 'mia'), /data-papel="llevo"/);
        assert.match(filaDe(hi, 'mia'), /<span class="item-sufijo tono-tenue" title="próximo paso \(su tarea más urgente\): T12 · llamar al proveedor">/, 'el próximo paso: su tarea');
        assert.match(filaDe(hi, 'ajena'), /data-proximo="sin"[\s\S]*<span class="item-sufijo tono-atencion"[^>]*>sin próximo paso<\/span>/, 'sin ninguno: marcado');
        assert.ok(!filaDe(hi, 'huerfana').includes('item-sufijo'), 'lo que todavía no se sabe (sin leer sus tareas), sin decir');
        assert.match(hi, /<div class="item submenu ini-ideas" data-accion="proy-seccion" data-id="ideas:club-lectura" data-grupo="club-lectura" data-sec="ideas:club-lectura" data-plegada="1"/,
            'las ideas, al final de su grupo, en un submenú que empieza plegado');
        assert.ok(hi.indexOf('data-id="ideas:club-lectura"') < hi.indexOf('casa/iniciativas/idea"') && hi.indexOf('casa/iniciativas/huerfana') < hi.indexOf('data-id="ideas:club-lectura"'), 'después de las vivas');
        assert.match(filaDe(hi, 'idea'), /data-idea="1"/);
        const fi = N.filtrosIniciativas(xs, 'programa', o);
        // cada uno, un ícono con su cuenta (el de la persona; el círculo tachado), y la palabra en su globo
        assert.match(fi, new RegExp(`data-id="papel:llevo"[^>]*title="me toca: [^"]*"><span class="filtros-op-nombre i"[^>]*>${String.fromCodePoint(0xea67)}<\\/span> <span class="filtros-cuenta">1<\\/span>`), '«me toca»: las que llevo');
        assert.match(fi, new RegExp(`data-id="proximo:sin"[^>]*title="sin próximo paso: [^"]*"><span class="filtros-op-nombre i"[^>]*>${String.fromCodePoint(0xeabd)}<\\/span> <span class="filtros-cuenta">1<\\/span>`), '«sin próximo paso»');
        assert.equal(N.filtrosIniciativas(xs, 'programa', { voc: VOCI }), '', 'sin saber quién es la persona ni el próximo paso, sin filtros');
        assert.equal(N.agrupar([u('x', 'X', { funcion: 'ofertas' }), u('y', 'Y')], 'funcion').at(-1).nombre, 'sin función', 'agrupadas por función: «sin función»');
    }
    // cómo va, para el detalle
    assert.deepEqual(N.comoVaIniciativa(canales, 'programa'), ['<span class="ini-estado" title="sin estado"><span class="ini-e-txt dim">sin estado</span></span>',
        'Ana', 'programa club-lectura']);

    // el estado, con el vocabulario de `[iniciativas]`: su círculo y su color, un sinónimo como el suyo, uno fuera del
    // vocabulario marcado, y las de una fuente externa (su ficha dice `estado_fuente`) con «fuente: …» y sin el clic que
    // lo cambia; con vocabulario, el estado es el de su frontmatter (el de su tabla no cuenta), y su nota va al pasar
    const VOC = N.vocabularioDe({ estados: ['idea', 'diseño', 'en curso', 'en pausa', 'terminada', 'descartada'],
        sinonimos: { activo: 'en curso', activa: 'en curso' }, clases: {}, fuentes: { sheet: 'Sheet' } });
    assert.deepEqual(N.vocabularioDe(undefined), N.SIN_VOCABULARIO, 'un telar sin [iniciativas]: sin vocabulario');
    assert.deepEqual(['idea', 'Diseño', 'en curso', 'En pausa', 'terminada', 'descartada', 'piloto'].map(e => N.claseDe(e, VOC)),
        ['idea', 'preparacion', 'curso', 'pausa', 'terminada', 'descartada', undefined], 'la clase, de su nombre');
    assert.equal(N.claseDe('piloto', { ...VOC, clases: { piloto: 'curso' } }), 'curso', 'o la que declara `clases`');
    const plan = u('plan-anual', 'Plan anual', { estado: 'activo' });
    const activa = u('activa', 'Activa', { programa: 'plan-anual', estado: 'Activa' });
    const p01 = u('p01-encuesta', 'Encuesta', { programa: 'Plan-Anual', estado: 'idea', estado_fuente: 'sheet', estado_nota: 'la sincroniza la planilla' });
    const p02 = u('p02-base', 'Base común', { programa: 'plan-anual', estado: 'En curso', estado_fuente: 'pmo' });
    const piloto = u('piloto', 'Piloto', { estado: 'piloto', estado_nota: 'espera <la> reunión' });
    const sinEstado = u('suelta', 'Suelta');
    const e = x => N.estadoDe(x, VOC);
    assert.deepEqual(e(club), { escrito: 'en curso', valor: 'en curso', fuera: false, clase: 'curso', fuente: '', cambia: true }, 'del vocabulario: se cambia aquí');
    assert.deepEqual(e(activa), { escrito: 'Activa', valor: 'en curso', fuera: false, clase: 'curso', fuente: '', cambia: true },
        'un sinónimo: se ve como el suyo, y lo escrito queda dicho; de un programa, sin estado_fuente: se cambia aquí');
    assert.deepEqual(e(boletin), { escrito: '', valor: '', fuera: false, fuente: '', cambia: true }, 'el Estado de su tabla no cuenta: sin estado, se le pone uno');
    assert.deepEqual(e(piloto), { escrito: 'piloto', valor: 'piloto', fuera: true, fuente: '', cambia: true, nota: 'espera <la> reunión' },
        'fuera del vocabulario: tal cual, y se cambia; con su nota');
    assert.deepEqual(e(p01), { escrito: 'idea', valor: 'idea', fuera: false, clase: 'idea', fuente: 'Sheet', cambia: false, nota: 'la sincroniza la planilla' },
        'su ficha dice su fuente: no se cambia aquí, con el nombre que le da la configuración');
    assert.deepEqual([e(p02).valor, e(p02).fuente, e(p02).cambia], ['en curso', 'pmo', false], 'una fuente que la configuración no nombra: tal cual');
    assert.deepEqual([e(plan).fuente, e(plan).cambia], ['', true]);
    assert.deepEqual(e(sinEstado), { escrito: '', valor: '', fuera: false, fuente: '', cambia: true }, 'sin estado: se elige uno');
    assert.deepEqual([N.estadoDe(boletin).valor, N.estadoDe(boletin).cambia, N.estadoDe(piloto).fuera, N.estadoDe(p01).fuente], ['Activo', false, false, 'sheet'],
        'sin vocabulario: lo escrito (o el de su tabla), nada está fuera y no se cambia aquí; la fuente, como la dice');
    const hv = N.htmlIniciativas([club, boletin, piloto, plan, activa, p01, p02, sinEstado], 'programa', { voc: VOC });
    // la del estado, sin la última: la del hilo (componentes/ir-hilo.ts)
    const sinHilo = h => h.replace(/<span class="item-ranura[^"]*" data-accion="proy-hilo"[^>]*><span class="i">[^<]*<\/span><\/span>/, '');
    const ranura = slug => /<span class="item-ranura[^"]*"[^>]*>(?:(?!<span class="item-ranura).)*?<\/span><\/span><\/span><span class="item-texto">/s.exec(sinHilo(filaDe(hv, slug)))?.[0] ?? '';
    assert.match(ranura('club-lectura'), /^<span class="item-ranura tono-trabajando" title="estado: en curso\nclic: cambiarlo"><span class="ini-estado cambia" data-accion="ini-estado" data-valor="casa\/iniciativas\/club-lectura" data-estado="en curso" data-clase="curso"><span class="circulo tam-chico" style="--lleno: 50%"><\/span><\/span>/,
        'del vocabulario: su círculo en el color de su clase, y el clic lo cambia (no elige la fila)');
    assert.match(ranura('activa'), /title="estado: en curso\nsu ficha dice «Activa», que vale como «en curso»/, 'el sinónimo, como el suyo');
    assert.match(ranura('piloto'), /^<span class="item-ranura tono-atencion" title="estado: piloto\nespera &lt;la&gt; reunión\nfuera del vocabulario[^"]*"><span class="ini-estado cambia" data-accion="ini-estado"/,
        'fuera del vocabulario: en el color de cuidado, y se cambia; su nota, al pasar');
    assert.match(filaDe(hv, 'piloto'), /<span class="item-aviso tono-atencion" title="fuera del vocabulario: idea, diseño, en curso, en pausa, terminada, descartada">/, 'y marcado al final');
    assert.ok(!filaDe(hv, 'p01-encuesta').includes('data-accion="ini-estado"'), 'la de fuente externa no tiene el clic que lo cambia');
    assert.match(ranura('p01-encuesta'), /title="estado: idea\nla sincroniza la planilla\nfuente: Sheet: se cambia allá, no aquí"/);
    assert.match(filaDe(hv, 'p01-encuesta'), /<span class="item-aviso tono-tenue" title="su estado lo manda Sheet: se cambia allá">/, 'la manda otra fuente: su marca al final');
    assert.match(filaDe(hv, 'p02-base'), /title="estado: en curso[\s\S]*fuente: pmo/);
    assert.match(filaDe(hv, 'suelta'), /data-accion="ini-estado"[\s\S]*title="sin estado|title="sin estado[\s\S]*data-accion="ini-estado"/, 'sin estado: se elige uno');
    assert.match(filaDe(hv, 'boletin'), /title="sin estado\nclic: elegir uno"/, 'solo en su tabla: sin estado');
    assert.ok(!filaDe(hv, 'plan-anual').includes('item-aviso'), 'la que encabeza, sin fuente');
    assert.ok(!N.htmlIniciativas([club], 'programa').includes('data-accion="ini-estado"'), 'sin vocabulario, no se cambia aquí');
    // el detalle: el estado (un clic lo cambia), desde cuándo, su nota y la fuente
    const conDesde = u('club-lectura', 'Club', { estado: 'activa', estado_desde: '2026-11-02', estado_nota: 'abrió la <segunda> cohorte' });
    assert.match(N.comoVaIniciativa(conDesde, 'programa', VOC)[0],
        /^<a class="ini-estado cambia" data-accion="ini-estado-cab" data-valor="casa\/iniciativas\/club-lectura"[\s\S]*<b>en curso<\/b><\/span><\/a> <span class="dim">desde 2026-11-02<\/span> <span class="dim ini-nota">\(abrió la &lt;segunda&gt; cohorte\)<\/span>$/);
    assert.deepEqual(N.comoVaIniciativa(p01, 'programa', VOC).slice(0, 2).map(x => x.replace(/<[^>]+>/g, '')), ['idea (la sincroniza la planilla)', 'fuente: Sheet']);
}
// un ensayo de Táctica (`window.telar.ensayoTactica`) no sale a la API que escribe: sus tareas son de mentira y sus números
// pueden ser los de tareas de verdad. Cada acción de su HTML es de las que Táctica atiende sin tocarla (DE_ENSAYO); lo demás
// (hecha, la instrucción, el ⋯, abrir su ficha, llevarla a su hilo, preparar la reunión, entrar a la llamada) va como
// `tactica-ensayo`, que solo lo dice
{
    const dir = path.dirname(salida);
    const entrada = path.join(dir, 'ensayo-tactica.ts');
    const src = path.join(aqui, '..', 'src');
    (await import('node:fs')).writeFileSync(entrada, [
        `export { ESTADOS } from ${JSON.stringify(path.join(src, 'componentes', 'muestras-tactica.ts'))};`,
        `export { tactica, DISPOSICIONES } from ${JSON.stringify(path.join(src, 'componentes', 'tactica.ts'))};`,
        `export { deEnsayo, DE_ENSAYO } from ${JSON.stringify(path.join(src, 'vistas', 'dashboard', 'tactica.ts'))};`,
    ].join('\n'));
    const outfile = path.join(dir, 'ensayo-tactica.cjs');
    await build({ entryPoints: [entrada], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
    const E = require(outfile);
    const acciones = h => [...h.matchAll(/data-accion="([^"]+)"/g)].map(m => m[1]);
    let afuera = 0;
    for (const est of E.ESTADOS) {
        for (const d of E.DISPOSICIONES) {
            for (const abierta of [false, true]) {
                const t = { ...est.tactica(d.clave, ['decidir|cliente:feria']), abierta };
                afuera += acciones(E.tactica(t)).filter(a => !E.DE_ENSAYO.has(a)).length;
                const h = E.tactica(E.deEnsayo(t));
                const fuera = [...new Set(acciones(h).filter(a => !E.DE_ENSAYO.has(a)))];
                assert.deepEqual(fuera, [], `ensayo «${est.clave}» (${d.clave}${abierta ? ', desplegada' : ''}): estas acciones saldrían a la API: ${fuera.join(', ')}`);
                assert.ok(!/data-url=/.test(h), `ensayo «${est.clave}»${abierta ? ', desplegada' : ''}: nada abre una dirección de verdad`);
            }
        }
    }
    assert.ok(afuera > 0, 'sin deEnsayo, las filas sí llevan lo que sale a la API (hecha, la instrucción, el ⋯): la prueba lo vería');
    // lo que habría hecho queda en su valor, para decirlo
    const t = E.ESTADOS[0].tactica('lado');
    const hecha = E.deEnsayo(t).hacer.flatMap(q => q.acciones ?? []).find(a => JSON.parse(a.datos.valor)[0] === 'hecha-fila');
    assert.equal(hecha.accion, 'tactica-ensayo');
    assert.equal(JSON.parse(JSON.parse(hecha.datos.valor)[1])[1], JSON.parse(t.hacer.flatMap(q => q.acciones ?? []).find(a => a.accion === 'hecha-fila').datos.valor)[1]);
}

// 20. las barras de arriba (la de una pantalla, la franja de avisos, la del lado) miden --pantalla-barra-alto con su relleno y
// su línea, para que sus líneas de abajo calcen como una sola: cada una lo dice (border-box), y la vista que pone
// content-box a todo lo suyo (el dashboard, dia.css, en la capa que gana) se lo devuelve a la barra de la pantalla. Sin
// esto, la barra del dashboard medía 2 × --e-1 y un píxel más que la franja de al lado (18-nov-2026).
{
    const { readFileSync, readdirSync } = await import('node:fs');
    const carpetaCss = path.join(aqui, '..', 'media', 'css');
    const hojas = Object.fromEntries(readdirSync(carpetaCss).filter(f => f.endsWith('.css')).map(f => [f, readFileSync(path.join(carpetaCss, f), 'utf8')]));
    // los bloques que fijan el alto de una barra: el selector que abre la llave y lo que va hasta su primera regla anidada o su cierre
    const conAlto = [];
    for (const [f, css] of Object.entries(hojas)) {
        for (const m of css.matchAll(/([^{};\n]+)\{([^{}]*?height:\s*var\(--pantalla-barra-alto\)[^{}]*)/g)) conAlto.push([f, m[1].trim(), m[2]]);
    }
    const selectores = conAlto.map(([, sel]) => sel);
    for (const quien of ['.pantalla-barra', '.franja', '& .lado-barra', '.buscador-barra', '.pulso-linea', '.item.cabecera']) assert.ok(selectores.includes(quien), `${quien} mide --pantalla-barra-alto`);
    for (const [f, sel, cuerpo] of conAlto) assert.match(cuerpo, /box-sizing:\s*border-box/, `${f} ${sel}: el alto cuenta el relleno y la línea (border-box)`);
    for (const [f, css] of Object.entries(hojas)) {
        if (!/\*\s*\{\s*box-sizing:\s*content-box;?\s*\}/.test(css)) continue;
        assert.match(css, /\.pantalla-barra\s*\{\s*box-sizing:\s*border-box;?\s*\}/, `${f} pone content-box a todo: le devuelve border-box a la barra de la pantalla`);
        assert.match(css, /\.buscador-barra\s*\{\s*box-sizing:\s*border-box;/, `${f} pone content-box a todo: le devuelve border-box a la barra de un buscador`);
    }
}

// 21. el botón con texto (componentes/boton.ts, «la tecla en el pie», elegida el 22-nov-2026) y su página en el catálogo
// (catalogo-botones.ts): un <button> de verdad, en minúscula, con el color de lo que hace; la tecla (o, sin ella, el ícono)
// delante de la palabra; los estados puestos a mano son clases; y en una ventana de confirmar, lo que destruye nunca lleva ⏎
// y el foco parte en cancelar. Las teclas y cada confirmación de la página, en prueba:confirmar.
{
    const { boton, pieBotones, minuscula, cancelar } = await armar('boton');
    const B = { texto: 'Borrar', accion: 'borrar', tono: 'peligro', tecla: '⌘⌫', icono: 'X', ayuda: 'borra' };
    assert.equal(boton(B), '<button type="button" class="boton tono-peligro" data-accion="borrar" data-tecla="⌘⌫" aria-keyshortcuts="Meta+Backspace" title="borra">'
        + '<span class="boton-tecla">⌘⌫</span><span class="boton-texto">borrar</span></button>', 'un <button>, en minúscula, con la tecla delante');
    assert.match(boton({ ...B, tecla: undefined }), /<span class="boton-tecla boton-icono i">X<\/span><span class="boton-texto">borrar<\/span>/, 'sin tecla, su ícono en su lugar');
    assert.match(boton({ ...B, tecla: '⏎' }), /data-tecla="⌘⌫"/, 'lo que destruye nunca dice ⏎');
    assert.match(boton({ texto: 'cancelar', accion: 'no' }), /class="boton tono-accion"/, 'sin tono, el de una acción');
    assert.match(boton({ ...B, estado: 'hover' }), /class="boton tono-peligro es-hover"/);
    assert.match(boton({ ...B, estado: 'foco' }), /class="boton tono-peligro es-foco"/);
    assert.match(boton({ ...B, estado: 'deshabilitado' }), /class="boton tono-peligro"[^>]* disabled>/, 'apagado: disabled, no una clase');
    assert.match(boton({ ...B, enCurso: '<i>o</i>' }), /disabled><span class="boton-tecla boton-gira"><i>o<\/i><\/span>/, 'mientras se hace: apagado, y lo que gira en el lugar de la tecla');
    assert.match(boton({ texto: 'archivar', accion: 'a', color: 'amarillo' }), /style="--c: var\(--amarillo\)"/, 'el color de su clase');
    assert.match(boton({ texto: 'x', datos: { contestar: 'hacer' } }), /^<button type="button" class="boton tono-accion" data-contestar="hacer">/, 'otros data-*, sin data-accion');
    assert.match(boton({ texto: '<b>', accion: '"x"' }), /data-accion="&quot;x&quot;".*&lt;b&gt;/, 'lo escrito se escapa');
    // lo obvio por su ícono: tecla + ícono en vez de tecla + palabra; la palabra, su nombre (aria-label y, sin ayuda, title)
    assert.equal(boton({ texto: 'Enviar', simbolo: 'E', tecla: '⌘⏎', accion: 'e' }),
        '<button type="button" class="boton tono-accion" data-accion="e" data-tecla="⌘⏎" aria-keyshortcuts="Meta+Enter" aria-label="enviar" title="enviar">'
        + '<span class="boton-tecla">⌘⏎</span><span class="boton-texto boton-simbolo"><span class="i">E</span></span></button>', 'tecla + ícono, con su nombre');
    assert.match(boton({ texto: 'aplazar 15 min', simbolo: 'Z', corto: '15m', ayuda: 'vuelve en 15' }),
        /aria-label="aplazar 15 min" title="vuelve en 15"><span class="boton-texto boton-simbolo"><span class="i">Z<\/span><span class="boton-corto">15m<\/span>/,
        'lo poco que el ícono no dice, a su lado; la ayuda manda en el title');
    assert.ok(!boton({ texto: 'x', simbolo: 'S', icono: 'I' }).includes('boton-icono'), 'con símbolo, el ícono no se repite en el lugar de la tecla');
    assert.equal(minuscula('Sí'), 'sí'); assert.equal(minuscula('Cancelar el encargo'), 'cancelar el encargo');
    assert.equal(minuscula('T84'), 'T84', 'una sigla queda'); assert.equal(minuscula('OK'), 'OK');
    assert.match(pieBotones([B]), /^<div class="ventana-pie botonera"><button /, 'el pie de una ventana: la banda');
    assert.match(pieBotones([B], { izq: '<a>x</a>', clase: 'c' }), /^<div class="ventana-pie botonera c"><span class="botonera-izq"><a>x<\/a><\/span><button /, 'lo de la izquierda, antes de las celdas');
    assert.deepEqual([cancelar().accion, cancelar().tecla, cancelar().tono, 'accion' in cancelar('no', null)], ['no', '⎋', 'callado', false], 'cancelar: ⎋, callado');

    const BT = await armar('catalogo-botones');
    assert.notEqual(BT.BORRAR.tecla, '⏎', 'lo que destruye nunca se hace con ⏎ solo');
    const botones = html => [...html.matchAll(/<button [^>]*class="([^"]+)" data-accion="([^"]+)"/g)].map(m => ({ clase: m[1], accion: m[2] }));
    for (const e of BT.ESCENAS) {
        const bs = botones(e.html());
        assert.ok(['cancelar', 'no'].includes(bs.at(-1).accion), `${e.clave}: cancelar, al último`);
        const foco = bs.filter(b => /\bes-foco\b/.test(b.clase));
        assert.equal(foco.length, 1, `${e.clave}: un solo botón con el foco`);
        const peligro = bs.some(b => /tono-peligro/.test(b.clase));
        if (peligro) assert.equal(foco[0].accion, bs.at(-1).accion, `${e.clave}: en lo que destruye, el foco en cancelar`);
    }
    const estados = BT.filasEstados();
    assert.deepEqual(estados.slice(0, 4).map(x => x.nombre), ['normal', 'al pasar el mouse', 'con el foco', 'apagado'], 'los cuatro estados');
    assert.equal((estados[3].html.match(/ disabled>/g) ?? []).length, 3, 'apagados, los tres');
    assert.equal(BT.DESCARTADAS.length, 3, 'las tres formas descartadas, con por qué');
    assert.ok(BT.CONFIRMACIONES.length >= 25 && BT.CONFIRMACIONES.every(c => c.archivo && c.clase && c.por), 'el catastro: cada confirmación con su archivo, su clase y por qué');

    // su CSS: sin esquinas redondeadas ni otro tamaño de letra; el foco con :focus (no :focus-visible), con sus estados
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(path.join(aqui, '..', 'media', 'css', 'boton.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/border-radius:(?!\s*0\s*;)/.test(css), 'sin esquinas redondeadas');
    assert.ok(!/font-size|font-weight:\s*bold/.test(css), 'nunca otro tamaño ni otro peso');
    assert.ok(!/:focus-visible/.test(css), 'el foco se marca con :focus: tiene que verse aunque se haya abierto con el mouse');
    assert.ok(css.includes('.es-hover') && css.includes(':focus, &.es-foco'), 'al pasar y con el foco, de verdad y puestos a mano');
    assert.ok(!/forma-(palabra|borde|icono|tecla)/.test(css), 'una sola forma: las descartadas no quedan');
}

// ── las pestañas (componentes/pestanas.ts) y la barra de mensaje (componentes/mensaje.ts): su HTML, su CSS y su lugar en el
// catálogo. Lo que hacen (el teclado, enviar, el mundo en el selector, la ficha en foco), en npm run prueba:mensaje ──
{
    const { readFileSync } = await import('node:fs');
    const { pestanas } = await armar('pestanas');
    const { barraMensaje } = await armar('mensaje');
    const CP = await armar('catalogo-pestanas');
    const CMS = await armar('catalogo-mensaje');
    const sinComentarios = f => readFileSync(path.join(aqui, '..', 'media', 'css', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const f of ['pestanas.css', 'mensaje.css']) {
        const css = sinComentarios(f);
        assert.ok(!/border-radius/.test(css), `${f}: sin esquinas redondeadas`);
        assert.ok(!/font-size|font-weight/.test(css), `${f}: nunca otro tamaño ni otro peso de letra`);
        assert.ok(!/#[0-9a-f]{3,8}\b|rgb\(/i.test(css), `${f}: solo tokens, ningún color a mano`);
    }
    assert.match(sinComentarios('pestanas.css'), /height: var\(--pestanas-alto\)[\s\S]*border-bottom: var\(--borde\)/, 'las pestañas: el alto de las barras y su línea abajo');
    assert.match(sinComentarios('mensaje.css'), /border-top: var\(--borde\)/, 'la barra de mensaje: su línea arriba');
    const tokens = readFileSync(path.join(aqui, '..', 'media', 'css', 'tokens.css'), 'utf8');
    assert.ok(/--pestanas-alto: var\(--pantalla-barra-alto\)/.test(tokens) && /--mensaje-alto: var\(--pantalla-barra-alto\)/.test(tokens), 'del alto de las barras');
    const nav = readFileSync(path.join(aqui, '..', 'scripts', 'navegador.mjs'), 'utf8');
    assert.ok(/'pestanas', 'mensaje'/.test(nav), 'sus hojas, en la capa base de marco.css');

    // la abierta se distingue por su superficie y su color, nunca por la letra; escapado
    const h = pestanas({ nombre: 'n', activa: 'a', accion: 'x', pestanas: [{ valor: 'a', nombre: '<a>' }, { valor: 'b', nombre: 'b', cuenta: 2 }] });
    assert.ok(h.includes('&lt;a&gt;') && !h.includes('<a>'), 'el nombre, escapado');
    assert.ok(!/<b>|<strong>/.test(h), 'sin negrita');
    // las que no caben: el «⋯» va en la fila, escondido, después de la lista y antes de lo del extremo (web/pestanas.ts lo
    // muestra al medir); nunca corre de lado
    assert.match(pestanas({ nombre: 'n', activa: 'a', fin: '<i>f</i>', pestanas: [{ valor: 'a', nombre: 'a' }] }),
        /<\/span><a class="pestanas-mas" role="button" aria-haspopup="menu" tabindex="-1" hidden[^>]*>.*<\/a><span class="pestanas-fin">/, 'el «⋯», escondido, tras la lista');
    assert.match(pestanas({ nombre: 'n', activa: 'a', pestanas: [{ valor: 'a', nombre: 'a', icono: 'A', color: 'azul' }] }), /data-color="azul"/, 'su tinta, para el menú');
    const cssPestanas = sinComentarios('pestanas.css');
    assert.ok(!/overflow-x: auto|scroll/.test(cssPestanas), 'sin desplazamiento lateral');
    assert.match(cssPestanas, /\.pestana\.fuera \{ display: none; \}/, 'las que no caben, fuera');
    assert.match(cssPestanas, /\.pestanas-mas \{[^}]*&\[hidden\] \{ display: none; \}/, 'el «⋯», escondido mientras caben');
    assert.ok(!/apretadas/.test(cssPestanas), 'ya no quedan en su ícono');
    const escenasDesborde = CP.escenas().filter(([n]) => n.startsWith('no caben'));
    assert.ok(escenasDesborde.length >= 3 && escenasDesborde.every(([, , html]) => /style="width: /.test(html)), 'el catálogo: angosta, la abierta escondida y algo nuevo escondido');
    assert.ok(escenasDesborde.some(([, , html]) => /class="pestana si con-icono" [^>]*data-valor="historia"/.test(html)), 'una con la abierta al final');

    // la barra de mensaje: el destino en su tinta, lo escrito escapado, enviar encendido con algo escrito, lo último que pasó
    const m = barraMensaje({ llave: 'tarea:T84', destino: { valor: '', nombre: 'Faro', icono: 'F', color: 'azul', detalle: 'su hilo' },
        texto: '<b>hola</b>', placeholder: 'escríbele a Faro', dijo: { estado: 'llego', destino: 'Faro', direccion: 'hilo:Faro', texto: 'por el bus' } });
    assert.match(m, /^<div class="mensaje" data-mensaje="tarea:T84"><div class="mensaje-dijo estado-llego" role="status">/, 'su llave, y arriba lo último');
    assert.match(m, /data-mensaje-abrir="hilo:Faro"[^>]*>«Faro»<\/a>/, 'a quién, con enlace');
    assert.match(m, /style="--mensaje-c: var\(--azul\)"><span class="i mensaje-destino-icono">F<\/span><span class="mensaje-destino-nombre">Faro<\/span>/);
    assert.match(m, /<textarea class="mensaje-campo" rows="1" aria-label="escríbele a Faro" placeholder="escríbele a Faro">&lt;b&gt;hola&lt;\/b&gt;<\/textarea>/, 'una línea, escapada');
    assert.match(m, /class="mensaje-enviar listo"/, 'con algo escrito, enviar encendido');
    assert.ok(!barraMensaje({ llave: 'x', destino: { valor: '', nombre: 'su hilo', icono: 'F', color: 'azul' }, placeholder: 'p', buscando: true }).includes('listo'), 'vacía, apagado');
    assert.match(barraMensaje({ llave: 'x', destino: { valor: '', nombre: 'su hilo', icono: 'F', color: 'azul' }, placeholder: 'p', buscando: true }), /^<div class="mensaje buscando"/);
    assert.match(barraMensaje({ llave: 'x', destino: { valor: '', nombre: 'F', icono: 'F', color: 'azul' }, placeholder: 'p', dijo: { estado: 'error', destino: 'F', texto: 'no contesta' } }),
        /estado-error[^]*no se envió a «F»[^]*· no contesta/, 'si falló, por qué');

    // el catálogo: sus escenas, y el catastro dice la verdad (lo que dice migrado usa el componente)
    assert.ok(CP.escenas().length >= 6 && CMS.escenas().length >= 8, 'sus estados');
    assert.ok(CP.escenas().every(([, , html]) => html.includes('class="pestanas')) && CMS.escenas().every(([, , html]) => html.includes('class="mensaje')));
    for (const l of CP.LUGARES) {
        const fuente = readFileSync(path.join(aqui, '..', 'src', l.archivo), 'utf8');
        if (l.estado === 'migrada') assert.ok(/componentes\/pestanas'|'\.\/pestanas'/.test(fuente) && /pestanas\(|filaPestanas\(/.test(fuente), `${l.archivo}: dice que usa las pestañas`);
    }
    assert.ok(CMS.DONDE.every(d => readFileSync(path.join(aqui, '..', 'src', d.archivo), 'utf8').length > 0), 'dónde va: archivos que existen');
}

// 22. Equipo (componentes/equipo.ts, el prototipo; docs/propuestas/equipo.md): la lista (una fila por persona, con su carga,
// los compromisos abiertos, el punto de lo vencido y el próximo 1:1), la ficha (1:1, compromisos en las dos direcciones con
// lo delegado distinto, capacidad y proyectos) y las apreciaciones: fuera de `Persona`, en su pestaña, sin número, y en
// la página solo después del clic; el teléfono, una cosa a la vez; y su página en el catálogo
{
    const { readFileSync } = await import('node:fs');
    const E = await armar('equipo');
    const { PERSONAS, AHORA, apreciacionesDeMuestra } = await armar('muestras-equipo');
    const EQ = await armar('catalogo-equipo');
    const base = { personas: PERSONAS, ahora: AHORA, elegida: 'ana', pestana: 'ficha', apreciaciones: E.SIN_TRAER };
    const textos = PERSONAS.flatMap(x => apreciacionesDeMuestra(x.clave).map(a => a.texto));
    assert.ok(textos.length >= 4, 'hay apreciaciones de muestra');
    // las apreciaciones no son parte de una persona: no viajan con el modelo
    const modelo = JSON.stringify(PERSONAS);
    assert.ok(textos.every(t => !modelo.includes(t)) && !/apreciac/i.test(modelo), 'Persona no lleva apreciaciones');

    // la lista: una fila por persona, la abierta marcada en el laptop
    const lista = E.listaEquipo(base);
    assert.equal((lista.match(/data-accion="eq-persona"/g) ?? []).length, PERSONAS.length);
    assert.match(lista, /class="item activa" data-accion="eq-persona" data-id="ana"/);
    assert.ok(!E.listaEquipo({ ...base, angosto: true }).includes('item activa'), 'en el teléfono no se marca');
    const fila = clave => E.filaPersona(PERSONAS.find(x => x.clave === clave), base);
    // Bruno: sin 1:1 agendado (en el de cuidado), algo vencido (el punto), sobre sus horas (en peligro)
    assert.match(fila('bruno'), /item-aviso tono-atencion/);
    assert.match(fila('bruno'), /item-meta tono-atencion[^>]*>sin 1:1 agendado</);
    assert.match(fila('bruno'), /item-ranura tono-peligro/);
    // Eva: sin horas cargadas (un aro tenue), el primer 1:1 agendado; Carla, hoy
    assert.match(fila('eva'), /item-ranura tono-tenue" title="sin horas cargadas/);
    assert.match(fila('eva'), />1:1 vie 27-nov</);
    assert.match(fila('carla'), />1:1 hoy 16:00</);
    assert.ok(!fila('ana').includes('tono-atencion') && !fila('ana').includes('tono-peligro'), 'Ana, al día');

    // lo que se calcula: solo se cuenta
    assert.equal(E.entre('2026-11-20', '2026-11-26'), 6);
    assert.equal(E.plazo({ id: 'x', titulo: 'x', clase: 'espera', desde: '2026-11-06', vence: '2026-11-20' }, AHORA).texto, 'venció hace 6 d');
    assert.equal(E.plazo({ id: 'x', titulo: 'x', clase: 'tuya', desde: '2026-11-19', vence: '2026-11-26' }, AHORA).texto, 'vence hoy');
    assert.equal(E.plazo({ id: 'x', titulo: 'x', clase: 'tuya', desde: '2026-10-29' }, AHORA).texto, 'desde 29-oct');
    assert.equal(E.estadoUnoAUno({ serie: 's', cadencia: 'semanal', dias: 7 }, AHORA).corto, 'sin 1:1');

    // la ficha: sus cuatro secciones, en orden; te debe, le debes y te pide; lo delegado con su ícono
    const ficha = E.fichaPersona(base);
    const orden = ['1:1', 'compromisos', 'capacidad', 'proyectos'].map(t => ficha.indexOf(`<span class="item-titulo">${t}</span>`));
    assert.ok(orden.every(i => i > 0) && orden.every((i, k) => !k || i > orden[k - 1]), `las secciones, en orden: ${orden}`);
    assert.ok(['te debe', 'le debes', 'te pide'].every(t => ficha.includes(`<span class="item-titulo">${t}</span>`)));
    assert.match(ficha, /data-id="T902"[^>]*title="T902 · delegada/);
    assert.match(ficha, /data-id="T901"[^>]*title="T901 · en espera/);
    assert.match(ficha, /class="partes"/, 'la capacidad, en partes');
    // sin traer, ninguna apreciación en la página: ni en la ficha, ni en su pestaña, ni un número en la pestaña
    const sinTraer = E.fichaPersona({ ...base, pestana: 'apreciaciones' });
    for (const html of [ficha, sinTraer, E.equipo(base), E.equipo({ ...base, pestana: 'apreciaciones' })]) {
        assert.ok(textos.every(t => !html.includes(t)), 'sin traer, nada de ellas');
    }
    assert.match(sinTraer, /data-privado="apreciaciones"/);
    assert.match(sinTraer, /data-accion="eq-traer" data-valor="ana"/);
    assert.ok(!/data-valor="apreciaciones"[^>]*>(?:(?!<\/a>).)*pestana-cuenta/s.test(sinTraer), 'la pestaña, sin número');
    // traídas: solo en su pestaña, con «olvidar ahora»
    const traidas = { estado: 'traidas', lista: apreciacionesDeMuestra('ana'), a: AHORA };
    const conEllas = E.fichaPersona({ ...base, pestana: 'apreciaciones', apreciaciones: traidas });
    assert.ok(apreciacionesDeMuestra('ana').every(a => conEllas.includes(a.texto)));
    assert.match(conEllas, /data-accion="eq-olvidar"/);
    assert.ok(textos.every(t => !E.fichaPersona({ ...base, apreciaciones: traidas }).includes(t)), 'en la pestaña ficha, no');

    // el teléfono: la lista, o la ficha con ‹ a la lista
    assert.ok(E.equipo({ ...base, elegida: '', angosto: true }).includes('eq-lista') && !E.equipo({ ...base, elegida: '', angosto: true }).includes('eq-ficha'));
    assert.ok(!E.equipo({ ...base, angosto: true }).includes('class="eq-lista"'));
    assert.equal(E.barraEquipo({ ...base, angosto: true }).volver?.accion, 'eq-lista');
    assert.equal(E.barraEquipo(base).volver, undefined);

    // el catálogo: sus pestañas, las cinco reglas, de dónde sale cada dato, y la página entera
    assert.equal(EQ.REGLAS.length, 5);
    assert.ok(EQ.FUENTES.some(f => f.dato === 'apreciaciones') && EQ.FUENTES.some(f => /esperando/.test(f.fuente)));
    assert.equal(EQ.entera(['nadie', 'ficha'], false), null);
    assert.ok(EQ.entera(['lista', 'ficha'], true).pantalla.includes('eq-lista'));
    assert.ok(apreciacionesDeMuestra('ana').every(a => EQ.entera(['ana', 'apreciaciones', 'traidas'], false).pantalla.includes(a.texto)));
    assert.match(readFileSync(path.join(aqui, '..', 'scripts', 'navegador.mjs'), 'utf8'), /'tactica', 'equipo'\]/, 'su hoja, en marco.css');
}

// 23. El encabezado de una tabla (componentes/encabezado.ts): lo que no cabe se corta o va su ícono (y el nombre, escondido,
// para medirlo en la página), el globo con el nombre entero y su orden, y sus dos formas
{
    const { readFileSync } = await import('node:fs');
    const E = await armar('encabezado');
    assert.ok(E.cabe({ clave: 'a', nombre: 'plazo', letras: 5 }) && !E.cabe({ clave: 'a', nombre: 'tareas', letras: 3 }) && E.cabe({ clave: 'a', nombre: 'nombre largo' }));
    const o = { grupo: 'p', activa: 'pend', ayuda: { pend: 'pendientes', plazo: 'la fecha' } };
    const corta = E.celdaEncabezado({ clave: 'avance', nombre: 'avance', letras: 4, ancho: '4ch' }, o);
    assert.match(corta, /^<span class="enc-celda" data-col="avance" style="width: 4ch" title="avance">avance<\/span>$/, 'sin ícono: la palabra, que el CSS corta');
    const icono = E.celdaEncabezado({ clave: 'tareas', nombre: 'tareas', ayuda: 'cuántos <pendientes>', letras: 3, icono: 'L', orden: 'pend' }, o);
    assert.match(icono, /class="enc-celda con-icono ordena si"/, 'con ícono, si no cabe; ordena, y rige');
    assert.match(icono, /data-icono="1"/);
    assert.match(icono, /data-orden-p="pend"/);
    assert.match(icono, /<span class="enc-nombre">tareas<\/span><span class="i enc-icono">L<\/span>/, 'los dos: el nombre se mide en la página');
    assert.match(icono, /title="tareas\ncuántos &lt;pendientes&gt;\nclic: ordenar por pendientes \(otra vez: el orden de siempre\)"/, 'el globo: el nombre, lo que dice y su orden');
    assert.ok(!/con-icono/.test(E.celdaEncabezado({ clave: 'hilo', nombre: 'hilo', letras: 8, icono: 'T' })), 'si cabe, la palabra');
    const it = E.encabezado({ forma: 'item', ranuras: 2, titulo: { clave: 'nombre', nombre: 'proyecto' }, columnas: [{ clave: 'plazo', nombre: 'plazo', ancho: '13ch' }],
        antes: [{ clave: 'cod', nombre: 'código', ancho: '5ch' }], envoltorioAntes: 'proy-antes' });
    assert.match(it, /^<div class="item encabezado encabezado-item"><span class="item-inicio"><span class="item-ranura"><\/span><span class="item-ranura"><\/span><\/span>/,
        'un ítem con sus ranuras vacías');
    assert.match(it, /<span class="item-prefijo"><span class="proy-antes"><span class="enc-celda" data-col="cod"/, 'las de antes, en su envoltorio');
    assert.match(it, /<span class="item-titulo"><span class="enc-celda" data-col="nombre" title="proyecto">proyecto<\/span><\/span>/);
    assert.match(it, /<span class="item-meta"><span class="enc-celda" data-col="plazo" style="width: 13ch"/, 'las demás, donde va la meta');
    const gr = E.encabezado({ forma: 'grilla', titulo: { clave: 'nombre', nombre: 'proyecto' }, columnas: [{ clave: 'plazo', nombre: 'plazo' }], inicio: '<span class="at"></span>', fin: '<span></span>' });
    assert.equal(gr, '<div class="encabezado encabezado-grilla"><span class="at"></span><span class="enc-celda" data-col="nombre" title="proyecto">proyecto</span>'
        + '<span class="enc-celda" data-col="plazo" title="plazo">plazo</span><span></span></div>', 'la grilla: una celda por columna');
    assert.match(readFileSync(path.join(aqui, '..', 'scripts', 'navegador.mjs'), 'utf8'), /'orden', 'encabezado', 'tabla', 'globo'/, 'sus hojas, en marco.css');
}

// la banda de una tarjeta de decisión (tarjeta.css, .tarjeta-filas), en un navegador de verdad: de borde a borde del
// marco, ni un píxel más, ella y cada fila; en las tres densidades, en un ancho de columna y en el teléfono; con «leer
// más» abierto y el aviso de que no salió; y dentro del dashboard (dia.css le pone content-box a todo: ahí se salía por
// la derecha, con una fila de `width: 100%` y su relleno sumado) y fuera de él (el catálogo). Sin Chromium, se salta.
{
    const { existsSync, readFileSync } = await import('node:fs');
    const { chromium } = await import('playwright-core');
    // la hoja de la página como la arma scripts/navegador.mjs (marco.css): sus listas, en sus dos capas
    const nav = readFileSync(path.join(aqui, '..', 'scripts', 'navegador.mjs'), 'utf8');
    const lista = n => JSON.parse(nav.match(new RegExp(`const ${n} = (\\[[^\\]]*\\])`))[1].replace(/'/g, '"'));
    const hoja = n => readFileSync(path.join(aqui, '..', 'media', 'css', `${n}.css`), 'utf8');
    const css = `@layer base, vistas;\n@layer base {\n${lista('BASE').map(hoja).join('\n')}\n}\n@layer vistas {\n${lista('VISTAS').map(hoja).join('\n')}\n}\n`;
    // la letra de íconos pesa y no cambia anchos que importen aquí
    const cssSinLetra = css.replace(/@font-face\s*\{[^}]*\}/g, '');
    const T = await armar('tactica');
    const fila = (id, mas = {}) => ({ id, texto: `opción ${id}`, verbo: 'responder', accion: 'tactica-responder', valor: JSON.stringify(['tarea:T3', id]), ...mas });
    // la última, el campo de otra respuesta (con lo escrito, largo: crece), o una que va a otro lado
    const campo = i => ({ id: '\u0000escrita', texto: 'otra respuesta', verbo: 'responder',
        icono: '✎', accion: 'tactica-escrito', valor: `tarea:T${i}`, campo: { llave: `tarea:T${i}`, escrito: i === 1 ? '' : 'una respuesta escrita en la tarjeta, larga, que parte en varias líneas para ver que el campo tampoco se sale por la derecha',
            abrir: { accion: 'tactica-otra', valor: `tarea:T${i}`, ayuda: 'abrirla en «Contestar»' } } });
    const filas = i => [fila('a', { recomendada: true }), fila('b', { nota: 'corre «x», que es largo para que parta en dos líneas si la tarjeta es angosta', peligro: true }),
        i === 4 ? { texto: 'Ir al hilo', verbo: 'ir', icono: '→', accion: 'tactica-ver', valor: 'hilo:x' } : campo(i)];
    const dec = (i, mas = {}) => T.tarjetaDecision({ id: `tarea:T${i}`, titulo: `decisión ${i}`, porque: { texto: 'vence hoy' }, contexto: 'el contexto',
        desde: 'hace 2 d', filas: filas(i), ...mas });
    const tarjetas = dec(1) + dec(2, { leer: { abierto: true, html: '<p>lo que se lee además, con una línea larga que llega hasta el borde derecho de la tarjeta y sigue</p>' } })
        + dec(3, { envio: { estado: 'falla', texto: 'sin bus, y una explicación larga que parte en varias líneas para ver que no se sale por la derecha' } }) + dec(4);
    const pagina = (densidad, angosto, enDashboard) => `<!doctype html><html data-densidad="${densidad}"><head><meta name="viewport" content="width=device-width">`
        + `<style>${cssSinLetra}</style></head><body class="${angosto ? 'angosto' : ''}">`
        + (enDashboard ? '<div class="v-dia" style="height:100vh">' : '<div>')
        + `<div style="width:${angosto ? '100%' : '665px'}"><div class="tac-tarjetas">${tarjetas}</div></div></div></body></html>`;
    if (!existsSync(chromium.executablePath())) console.log('componentes: la banda de la tarjeta, sin Chromium (npx playwright-core install chromium-headless-shell): se salta');
    else {
        const navegador = await chromium.launch();
        try {
            for (const [ancho, angosto] of [[1440, false], [390, true]]) {
                const p = await navegador.newPage({ viewport: { width: ancho, height: 900 } });
                for (const densidad of ['compacta', 'comoda', 'amplia']) {
                    for (const enDashboard of [true, false]) {
                        await p.setContent(pagina(densidad, angosto, enDashboard));
                        const m = await p.evaluate(() => [...document.querySelectorAll('.item.tarjeta.decision')].map(t => {
                            const r = t.getBoundingClientRect(), cs = getComputedStyle(t);
                            const izq = r.left + parseFloat(cs.borderLeftWidth), der = r.right - parseFloat(cs.borderRightWidth);
                            const fuera = [...t.querySelectorAll('*')].filter(e => { const q = e.getBoundingClientRect(); return q.width > 0 && (q.right > der + .5 || q.left < izq - .5); })
                                .map(e => `${e.className}: ${(e.getBoundingClientRect().right - der).toFixed(1)} px`);
                            const banda = [t.querySelector('.tarjeta-filas'), ...t.querySelectorAll('.tarjeta-fila')].map(e => { const q = e.getBoundingClientRect(); return [q.left - izq, der - q.right]; });
                            const c = t.querySelector('.tarjeta-campo')?.getBoundingClientRect();
                            // abrir y enviar: el hueco de la casa entre ellos, y enviar termina donde los verbos de arriba
                            const ab = t.querySelector('.tarjeta-campo-abrir')?.getBoundingClientRect(), en = t.querySelector('.tarjeta-campo-enviar');
                            const verbo = [...t.querySelectorAll('.tarjeta-fila-verbo')].at(-1)?.getBoundingClientRect();
                            const hueco = parseFloat(getComputedStyle(t.querySelector('.tarjeta-campo-fin') ?? t).columnGap) || 0;
                            const iconos = ab && en ? { entre: en.getBoundingClientRect().left - ab.right, hueco, alto: [ab.height, en.getBoundingClientRect().height],
                                derecha: en.querySelector('.i').getBoundingClientRect().right - verbo.right } : null;
                            // en el teléfono: el campo a todo el ancho (hasta donde terminan los verbos), los íconos debajo, y el ícono de
                            // la ranura a la altura de su primera línea
                            const ca = t.querySelector('.tarjeta-campo'), marca = t.querySelector('.tarjeta-fila-campo .tarjeta-fila-marca .i');
                            const forma = ca ? { derecha: c.right - verbo.right, debajo: en.getBoundingClientRect().top - c.bottom,
                                marca: (marca.getBoundingClientRect().top + marca.getBoundingClientRect().height / 2)
                                    - (c.top + parseFloat(getComputedStyle(ca).paddingTop) + parseFloat(getComputedStyle(ca).lineHeight) / 2) } : null;
                            return { fuera, banda, abierta: !!t.querySelector('.tarjeta-leer.abierta'), aviso: !!t.querySelector('.tarjeta-filas-aviso.falla'), campo: c ? c.height : 0, iconos, forma };
                        }));
                        const donde = `${densidad}, ${angosto ? 'teléfono' : '665 px'}, ${enDashboard ? 'en el dashboard' : 'fuera'}`;
                        assert.equal(m.length, 4, donde);
                        assert.ok(m[1].abierta && m[2].aviso, `${donde}: «leer más» abierto y el aviso de falla`);
                        assert.ok(m[0].campo > 0 && !m[3].campo, `${donde}: el campo de otra respuesta, donde va`);
                        if (angosto) assert.ok(m[0].campo >= 43.5, `${donde}: el campo, un blanco táctil (${m[0].campo} px)`);
                        const ic = m[0].iconos;
                        assert.ok(ic.hueco > 0 && Math.abs(ic.entre - ic.hueco) < .5, `${donde}: abrir y enviar, apartados por el hueco cuarto (${ic.entre} de ${ic.hueco} px)`);
                        assert.ok(Math.abs(ic.derecha) < 1, `${donde}: enviar, alineado a la derecha con los verbos (${ic.derecha.toFixed(1)} px)`);
                        if (angosto) assert.ok(ic.alto.every(a => a >= 43.5), `${donde}: abrir y enviar, con su alto táctil (${ic.alto})`);
                        for (const [i, t] of m.entries()) {
                            if (!t.forma) continue;
                            const f = t.forma;
                            if (angosto) {
                                assert.ok(Math.abs(f.derecha) < 1, `${donde}, tarjeta ${i + 1}: el campo, hasta donde terminan los verbos (${f.derecha.toFixed(1)} px)`);
                                assert.ok(f.debajo >= -.5, `${donde}, tarjeta ${i + 1}: los íconos, debajo del campo (${f.debajo.toFixed(1)} px)`);
                            } else assert.ok(f.debajo < 0, `${donde}, tarjeta ${i + 1}: en el escritorio, los íconos a la derecha del campo, en su línea`);
                            assert.ok(Math.abs(f.marca) < 1.5, `${donde}, tarjeta ${i + 1}: el ícono de la ranura, a la altura de la primera línea (${f.marca.toFixed(1)} px)`);
                        }
                        for (const [i, t] of m.entries()) {
                            assert.deepEqual(t.fuera, [], `${donde}, tarjeta ${i + 1}: nada se sale del marco`);
                            for (const [l, r] of t.banda) assert.ok(Math.abs(l) < .5 && Math.abs(r) < .5, `${donde}, tarjeta ${i + 1}: la banda y sus filas, de borde a borde (${l.toFixed(1)} · ${r.toFixed(1)} px)`);
                        }
                    }
                }
                await p.close();
            }
            // el campo, vivo (web/tarjeta-campo.ts), con las teclas de verdad: lo que se escribe es del campo (ni las teclas de
            // Táctica, 1 a 4, ni las letras de los atajos llegan a la página: las escucha en window, como vistas/dashboard/vista.ts);
            // ⇧⏎ es una línea nueva; crece con lo escrito hasta su tope; ⏎ aprieta enviar (su `data-accion`), y sin nada
            // escrito, no; ⎋ sale del campo; y lo escrito queda, por su llave, para repintar
            const vivo = path.join(mkdtempSync(path.join(tmpdir(), 'campo-')), 'campo.js');
            await build({ entryPoints: [path.join(aqui, '..', 'src', 'web', 'tarjeta-campo.ts')], bundle: true, format: 'iife', globalName: 'campo', outfile: vivo, logLevel: 'warning' });
            const p = await navegador.newPage({ viewport: { width: 1440, height: 900 } });
            await p.setContent(pagina('compacta', false, true).replace('</body>', `<script>${readFileSync(vivo, 'utf8')}</script><script>
                campo.atender(document); window.teclas = []; window.clics = [];
                window.addEventListener('keydown', e => teclas.push(e.key));
                document.addEventListener('click', e => { const b = e.target.closest('[data-accion]'); if (b) clics.push([b.dataset.accion, b.dataset.valor]); });
            </script></body>`));
            const c = p.locator('.tarjeta-campo[data-campo="tarea:T1"]');
            const alto0 = await c.evaluate(x => x.getBoundingClientRect().height);
            await c.focus();
            await p.keyboard.press('Enter');
            assert.deepEqual(await p.evaluate(() => [clics, teclas]), [[], []], 'sin nada escrito, ⏎ no manda nada (ni llega a la página)');
            for (const k of ['1', '2', '3', '4', 'r', 'o', 'c', 'x']) await p.keyboard.press(k);
            await p.keyboard.press('Shift+Enter');
            for (const [i, l] of ['dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho'].entries()) { if (i) await p.keyboard.press('Shift+Enter'); await p.keyboard.type(l); }
            const [valor, alto, tope, teclas, guardado, listo] = await c.evaluate(x => [x.value, x.getBoundingClientRect().height, parseFloat(getComputedStyle(x).maxHeight),
                window.teclas, campo.escrito('tarea:T1'), x.closest('.tarjeta-fila').querySelector('.tarjeta-campo-enviar').classList.contains('listo')]);
            assert.equal(valor, '1234rocx\ndos\ntres\ncuatro\ncinco\nseis\nsiete\nocho', 'las letras y los números son del campo; ⇧⏎, una línea nueva');
            assert.deepEqual(teclas.filter(k => k !== 'Shift'), [], 'ninguna tecla llega a los atajos de la página ni a los de Táctica');
            assert.equal(guardado, valor, 'lo escrito queda por su llave');
            assert.ok(listo, 'enviar, listo');
            assert.ok(alto > alto0 * 2 && Math.abs(alto - tope) < 1, `crece con lo escrito, hasta su tope (${alto0} → ${alto}, tope ${tope})`);
            await p.keyboard.press('Enter');
            assert.deepEqual(await p.evaluate(() => clics), [['tactica-escrito', 'tarea:T1']], '⏎ aprieta enviar');
            assert.ok((await c.inputValue()).endsWith('ocho'), '⏎ no agrega una línea');
            await p.keyboard.press('Escape');
            assert.equal(await p.evaluate(() => document.activeElement?.classList.contains('tarjeta-campo')), false, '⎋ sale del campo');
            // repintar con el foco adentro: vuelve, con el cursor donde estaba
            await c.focus();
            await c.evaluate(x => x.setSelectionRange(3, 3));
            await p.evaluate(() => { const r = document.querySelector('.tac-tarjetas'); const antes = campo.foco(r); r.innerHTML = r.innerHTML;
                // quien pinta pone lo escrito (Táctica: `tarjetas.escrito`)
                r.querySelector('[data-campo="tarea:T1"]').value = campo.escrito('tarea:T1'); campo.alPintar(r, antes); });
            assert.deepEqual(await p.evaluate(() => { const a = document.activeElement; return [a?.dataset.campo, a?.selectionStart]; }), ['tarea:T1', 3], 'repintado, el foco y el cursor vuelven');
            await p.close();
            // en el teléfono, dentro del dashboard (content-box) y fuera: una línea mide --tactil, y cada línea más suma una
            // (el relleno que la hace táctil no se cuenta dos veces al crecer). Con el teclado de la pantalla (el puntero de
            // dedo, de mentira), ⏎ es una línea nueva y no aprieta enviar; el ícono y ⌘⏎, sí
            for (const enDashboard of [true, false]) {
                const t = await navegador.newPage({ viewport: { width: 390, height: 800 } });
                await t.setContent(pagina('amplia', true, enDashboard).replace('</body>', `<script>${readFileSync(vivo, 'utf8')}</script><script>
                    window.matchMedia = q => ({ matches: q === '(pointer: coarse)', addEventListener() {}, removeEventListener() {} });
                    campo.atender(document); window.clics = [];
                    document.addEventListener('click', e => { const b = e.target.closest('[data-accion]'); if (b) clics.push([b.dataset.accion, b.dataset.valor]); });
                </script></body>`));
                if (enDashboard) {
                    const tc = t.locator('.tarjeta-campo[data-campo="tarea:T1"]');
                    await tc.focus();
                    await t.keyboard.type('una');
                    await t.keyboard.press('Enter');
                    await t.keyboard.type('dos');
                    assert.equal(await tc.inputValue(), 'una\ndos', 'teléfono: ⏎ es una línea nueva');
                    assert.deepEqual(await t.evaluate(() => clics), [], 'teléfono: ⏎ no aprieta enviar');
                    await t.keyboard.press('Meta+Enter');
                    assert.deepEqual(await t.evaluate(() => clics), [['tactica-escrito', 'tarea:T1']], 'teléfono: ⌘⏎ (un teclado conectado) sí');
                    await tc.evaluate(x => { x.value = ''; x.dispatchEvent(new Event('input', { bubbles: true })); x.blur(); });
                }
                const medir = () => t.evaluate(() => { const c = document.querySelector('.tarjeta-campo[data-campo="tarea:T1"]');
                    return [c.getBoundingClientRect().height, parseFloat(getComputedStyle(c).lineHeight), parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tactil')) || 0]; });
                const [uno, lh] = await medir();
                await t.evaluate(() => { const c = document.querySelector('.tarjeta-campo[data-campo="tarea:T1"]'); c.value = 'una\ndos\ntres'; c.dispatchEvent(new Event('input', { bubbles: true })); });
                const [tres] = await medir();
                assert.ok(uno >= 43.5 && Math.abs(tres - (uno + 2 * lh)) < 1, `teléfono, ${enDashboard ? 'en el dashboard' : 'fuera'}: una línea ${uno} px, tres ${tres} px (línea de ${lh})`);
                await t.close();
            }
        } finally { await navegador.close(); }
    }
}

// el «sí o no» (componentes/si-no.ts): un <button> que dice su estado, con la marca delante; lo escrito se escapa, y solo
// lleva orden el que la pide
{
    const { siNo, marcaSiNo } = await armar('si-no');
    const si = siNo({ si: true, texto: '<b>', id: 'x' }), no = siNo({ si: false, texto: 'activo', accion: 'a', valor: 'v' });
    assert.match(si, /^<button type="button" class="si-no" role="switch" aria-checked="true" id="x">/);
    assert.ok(si.includes(marcaSiNo(true) + '<span>&lt;b&gt;</span>'), 'la marca delante, el nombre escapado');
    assert.ok(!si.includes('data-accion'), 'sin orden, la marca cambia sola (web/si-no.ts)');
    assert.ok(no.includes('aria-checked="false"') && no.includes('data-accion="a" data-valor="v"'));
    assert.notEqual(marcaSiNo(true), marcaSiNo(false), '✓ y punto');
}

// elegir una entre pocas (componentes/elegir-una.ts): una sola puesta, con el círculo señalado; las otras, un aro
{
    const { elegirUna, marcaUna, opcionUna } = await armar('elegir-una');
    // una suelta, con los atributos de quien la arma (el formulario de un periódico)
    assert.match(opcionUna('<b>x</b>', false, ' data-per-tipo="comando"'), /^<button type="button" class="una-opcion" aria-pressed="false" data-per-tipo="comando"><.*<span><b>x<\/b><\/span><\/button>$/);
    const h = elegirUna({ nombre: 'posición', elegida: 'b', accion: 'poner', opciones: [{ valor: 'a', texto: '<a>' }, { valor: 'b', texto: 'be', ayuda: 'la b' }] });
    assert.equal(h.match(/aria-pressed="true"/g).length, 1, 'una sola rige');
    assert.ok(h.includes('role="group" aria-label="posición"') && h.includes('&lt;a&gt;'), 'dice qué se elige; lo escrito se escapa');
    assert.match(h, /aria-pressed="true" data-accion="poner" data-valor="b" title="la b"><span class="circulo tam-grande fig-centro">/);
    assert.deepEqual([marcaUna(true).circulo, marcaUna(false).circulo], [{ figura: 'centro' }, { lleno: 0 }]);
}


// el ícono (componentes/catalogo-iconos.ts): cada dibujo con más de un nombre está declarado, y lo declarado sigue siendo cierto
{
    const { REPETIDOS, porGlifo } = await armar('catalogo-iconos');
    const hay = porGlifo().filter(g => g.nombres.length > 1).map(g => [...g.nombres].sort().join(' ')).sort();
    const declarados = REPETIDOS.map(r => [...r.nombres].sort().join(' ')).sort();
    assert.deepEqual(hay, declarados, 'un glifo con dos nombres se declara en REPETIDOS (a propósito o por decidir)');
}

// ── la dirección (componentes/direccion.ts): se ve entera, con el ícono de su clase; las de lo que no tiene cosa propia
// (una pestaña con sus filtros, unas líneas, una reunión) siguen el esquema y escapan lo que telar.direcciones escapa ──
{
    const { readFileSync } = await import('node:fs');
    const D = await armar('direccion');
    const { I } = await armar('../web/iconos');
    const sinIcono = h => h.replace(/<span class="i direccion-icono">[^<]*<\/span>/, '').replace(/<[^>]+>/g, '');
    const h = D.direccion({ direccion: 'tarea:T18', titulo: 'T18 · Cerrar el acuerdo' });
    assert.equal(sinIcono(h), 'tarea:T18', 'se ve la dirección, entera');
    assert.ok(h.includes(`<span class="i direccion-icono">${I.hecha}</span>`), 'una tarea, con ✓');
    assert.match(h, /title="T18 · Cerrar el acuerdo \(tarea:T18\)"/, 'cómo se llama, en el globo');
    assert.ok(D.direccion({ direccion: 'correo:3c4d' }).includes(I.direccion), 'una que no conoce, con el de una dirección');
    assert.match(D.direccion({ direccion: 'hilo:Faro@servidor' }), /direccion-maquina">@servidor/, 'la máquina, tenue');
    assert.equal(D.escribir('hilo', 'Faro@casa'), 'hilo:Faro%40casa', 'escapa como telar.direcciones');
    assert.equal(D.escribir('hilo', '◌ a solas', 'servidor'), 'hilo:◌%20a%20solas@servidor');
    assert.equal(D.escribir('reunion', 'Comité (lunes)'), 'reunion:Comité%20%28lunes%29');
    assert.equal(D.dePestana('tareas', [['área', 'Norte'], ['estado', 'activa'], ['estado', 'en espera']], 'libros'),
        'pestana:tareas?área=Norte&estado=activa&estado=en%20espera&buscar=libros', 'los filtros, uno por valor; lo buscado al final');
    assert.equal(D.dePestana('tareas', [['tipo', 'a&b=c']]), 'pestana:tareas?tipo=a%26b%3Dc', 'lo que cortaría un filtro, escapado');
    assert.equal(D.dePestana('calendario'), 'pestana:calendario', 'sin filtros, la pestaña');
    assert.equal(D.deLineas('archivo:docs/plan.md', 12, 18), 'archivo:docs/plan.md#L12-L18');
    assert.equal(D.deLineas('archivo:docs/plan.md@servidor', 4, 4), 'archivo:docs/plan.md#L4@servidor', 'una sola, y la máquina al final');
    assert.equal(D.deLineas('archivo:docs/plan.md'), 'archivo:docs/plan.md', 'sin líneas, el archivo');
    assert.deepEqual(D.partir('archivo:docs/plan.md#L4@servidor'), { tipo: 'archivo', id: 'docs/plan.md#L4', maquina: 'servidor' });
    const css = readFileSync(path.join(aqui, '..', 'media', 'css', 'direccion.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/border-radius|font-size|font-weight|#[0-9a-f]{3,8}\b|rgb\(/i.test(css), 'direccion.css: sin esquinas, sin otro tamaño, solo tokens');
    assert.match(css, /background: var\(--direccion-fondo\)/, 'se aparta por su suelo');
    assert.ok(/'si-no', 'direccion'/.test(readFileSync(path.join(aqui, '..', 'scripts', 'navegador.mjs'), 'utf8')), 'su hoja, en marco.css');
}

console.log('componentes: ok');
