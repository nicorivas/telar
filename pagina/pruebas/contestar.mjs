// Prueba de la ventana de contestar (src/componentes/contestar.ts y src/web/contestar.ts): cómo se arma cada clase de
// espera (sus opciones, lo que hará cada una, «Otra cosa…», conversarlo o ir al hilo), cuándo se puede mandar y con qué
// verbo, qué se manda (la elección, la respuesta en vivo) y adónde va cada cosa por la API (con un fetch de mentira:
// nada sale); y su ficha (src/componentes/ficha-contestar.ts): de qué se trata, cómo llegamos aquí, qué está en juego y
// qué hay relacionado, y lo que se lee para armarla. Con las esperas de mentira del catálogo y del ensayo
// (componentes/muestras-contestar.ts).
// Corre en Node: npm run prueba:contestar
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), 'contestar-'));
const entrada = path.join(dir, 'entrada.ts');
const { writeFileSync } = await import('node:fs');
const src = path.join(aqui, '..', 'src');
writeFileSync(entrada, [
    `export * from ${JSON.stringify(path.join(src, 'componentes', 'contestar.ts'))};`,
    `export * from ${JSON.stringify(path.join(src, 'componentes', 'entregable.ts'))};`,
    `export { esperasDeMuestra, detallesDeMuestra, entregablesDeMuestra, fichaDeMuestra } from ${JSON.stringify(path.join(src, 'componentes', 'muestras-contestar.ts'))};`,
    `export { fichaDeTarea, fichaDePregunta, fichaHtml, hito, conexion, cuantoFalta, rutaCorta, estadoDeProyecto, otrasDelProyecto, HITOS_A_LA_VISTA } from ${JSON.stringify(path.join(src, 'componentes', 'ficha-contestar.ts'))};`,
    `export { HACER, abrirContestar, alAgenteDe, contestarConTexto, contestarDeUnClic, hacerDeEnsayo, quienPregunto, recorrer, respuestasEnVivo, yaNoAplica } from ${JSON.stringify(path.join(src, 'web', 'contestar.ts'))};`,
    `export { enLinea, parrafos as parrafosEnLinea } from ${JSON.stringify(path.join(src, 'componentes', 'en-linea.ts'))};`,
].join('\n'));
const salida = path.join(dir, 'contestar.cjs');
await build({ entryPoints: [entrada], bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning' });
// lo de la página que se toca al cargar (web/guardado.ts escucha `pagehide` y `visibilitychange`): lo justo, sin DOM
globalThis.window ??= { addEventListener() {} };
globalThis.document ??= { addEventListener() {}, visibilityState: "visible" };
const C = require(salida);

const AHORA = Date.parse('2026-11-17T12:00:00');
const M = C.esperasDeMuestra(AHORA);
const elegir = (c, s, b, id) => ({ ...s, elegidas: s.elegidas.map((x, i) => (i === b ? [id] : x)) });
const escribir = (s, b, t) => ({ ...s, otras: s.otras.map((x, i) => (i === b ? t : x)) });

// 1. una decisión, en tres secciones: qué se decide (sus datos, qué pasa, por qué es suya, qué mirar), las
// opciones con lo que cambia con cada una y la recomendada con su porqué, y lo que no es elegir; a la derecha, la tarea que
// detiene (en una columna, una línea de la primera sección). Una de antes, sin tarea ni columna, igual
{
    const c = C.contestable(M.decide, AHORA);
    assert.equal(c.clase, 'decide');
    assert.equal(c.titulo, '¿Dónde sale la reseña de «El libro de la feria»?');
    assert.match(c.ayuda, /^la plantea boletin · casa · hace 3 d · vence el 24-nov · urgencia media$/);
    assert.match(c.resumen, /^La reseña está lista y revisada: .* que se rehace en diciembre\.$/, 'qué pasa, entero');
    assert.deepEqual(c.motivos, ['sale a otras personas', 'requiere tu criterio'], 'dicho a ella');
    assert.deepEqual(c.material, [{ nombre: 'la reseña', direccion: 'archivo:casa/boletin/resena-feria.md' },
        { nombre: 'example.com/boletin-de-prueba', direccion: 'https://example.com/boletin-de-prueba' }], 'sin nombre, su dirección corta');
    assert.equal(c.ficha.tarea.direccion, 'tarea:T80');
    assert.equal(c.ficha.tarea.texto, 'T80 · El boletín de diciembre');
    assert.deepEqual(c.feedback, []);
    assert.equal(c.sinContexto, undefined);
    const [b] = c.bloques;
    assert.deepEqual(b.opciones.map(o => o.id), ['boletin', 'pagina', 'no']);
    assert.deepEqual([b.opciones[0].recomendada, b.opciones[0].irreversible, b.opciones[1].irreversible], [true, true, undefined]);
    assert.equal(b.opciones[0].nota, 'le llega a las 340 personas de la lista; un correo enviado no se retira', 'lo que cambia con ella (a quién le avisa es igual para todas: no va)');
    assert.match(b.opciones[0].porque, /^la feria fue hace dos semanas/);
    assert.equal(b.opciones[1].porque, undefined);
    assert.equal(b.otra.nombre, 'Otra cosa…');
    // en la ventana: tres secciones, cada una con lo suyo, y nada más en el cuerpo
    const v = C.ventanaContestar(c);
    const secciones = v.split('<section class="contestar-seccion ').slice(1);
    assert.deepEqual(secciones.map(x => x.match(/aria-label="([^"]*)"/)[1]), ['qué se decide', 'las opciones', 'sin elegir, y cómo te la planteó']);
    const [izquierda, columna] = v.split('</section></div><div class="contestar-ficha">');
    assert.match(izquierda, /<div class="contestar-dos"><div class="contestar-pedido"><section class="contestar-seccion contestar-que"/, 'las tres secciones, a la izquierda');
    const [que, ops, resto] = izquierda.split('<section class="contestar-seccion ').slice(1);
    const enOrden = (donde, ...xs) => xs.reduce((antes, x) => { const i = donde.indexOf(x, antes); assert.ok(i >= antes, `${x}, en su lugar`); return i; }, 0);
    enOrden(que, 'contestar-datos', 'contestar-resumen', 'contestar-mira', 'sale a otros', 'la reseña</a>', 'contestar-tarea-linea', 'T80 · El boletín de diciembre');
    assert.match(que, /<details class="contestar-tarea-linea"><summary>/, 'en una columna, la tarea es una línea: su ficha, plegada');
    assert.match(que, /<summary>(?:(?!<\/summary>).)*data-contestar="ir" data-valor="tarea:T80"/s, 'que la abre');
    assert.ok(!que.includes('La tarea que espera'));
    assert.match(columna, /^<section class="ficha-seccion ficha-la-tarea"><div class="ficha-titulo">La tarea que espera<\/div>.*data-valor="tarea:T80"/s, 'a la derecha, la tarea');
    enOrden(columna, 'La tarea que espera', 'De qué se trata', 'Qué está en juego');
    // la hoja muestra la tarea una vez: la columna o, en una ventana angosta, su línea
    const css = readFileSync(path.join(aqui, '..', 'media', 'css', 'contestar.css'), 'utf8');
    const [ancha, angosta] = css.split('@container contestar (width <= 100ch)');
    assert.match(ancha, /& \.contestar-tarea-linea \{ display: none; \}/);
    assert.match(angosta, /& \.contestar-tarea-linea \{ display: block; \}/);
    assert.match(angosta, /\.contestar-decide \.contestar-dos > \.contestar-ficha \{ display: none; \}/);
    assert.match(C.ventanaContestar(c, { ...C.estadoInicial(c), tarea: true }), /<details class="contestar-tarea-linea" open>/);
    enOrden(ops, 'data-op="boletin"', 'data-op="pagina"', 'data-op="no"', '<textarea class="contestar-campo"');
    enOrden(resto, 'data-retiro="conversada"', 'data-feedback="no-debiste"');
    assert.ok(!/data-(retiro|feedback)/.test(que + ops) && !resto.includes('data-op'), 'lo que no es elegir, aparte');
    assert.match(v, /data-contestar="ir" data-valor="archivo:casa\/boletin\/resena-feria.md"/);
    assert.match(v, /href="https:\/\/example.com\/boletin-de-prueba" target="_blank" rel="noopener"/);
    assert.equal(ops.split('contestar-firme').length - 1, 1, 'solo la que no se deshace lo dice');
    assert.match(ops, /contestar-porque">.*la feria fue hace dos semanas/s, 'el porqué, a la vista');
    // menos texto: lo que se ve son etiquetas cortas, y la frase de cada una va en su globo
    const seVe = v.replace(/<[^>]*>/g, ' '), globos = [...v.matchAll(/ title="([^"]*)"/g)].map(m => m[1]);
    for (const frase of ['es tuya porque sale a otras personas', 'es tuya porque requiere tu criterio', 'la plantea el agente boletin', 'en el repositorio casa',
        'vence el 24-nov (en 7 d); si vence, no se elige nada: vuelve a quien la planteó', 'urgencia media', 'recomendada por quien pregunta', 'por qué la recomienda',
        'elegirla es irreversible: antes de mandarla se te pregunta de nuevo', 'la tarea que espera esta decisión: abrirla (tarea:T80)'])
        assert.ok(globos.includes(frase) && !seVe.includes(frase), `«${frase}»: en el globo, no a la vista`);
    assert.ok(globos.some(g => g.startsWith('por qué no hace falta elegir')) && globos.some(g => g.startsWith('queda en la decisión y en los criterios')));
    assert.deepEqual(c.datos.map(d => d.texto), ['boletin', 'casa', 'hace 3 d', 'vence 24-nov', 'media']);
    assert.ok(c.datos.every(d => !d.tono), 'con días por delante, sin color');
    // lo que vence hoy, o ya venció, y lo urgente se distinguen; lo de baja urgencia no se dice
    const datos = (campos) => C.contestable({ ...M.decide, campos: { ...M.decide.campos, ...campos } }, AHORA).datos.map(d => [d.texto, d.tono]);
    assert.deepEqual(datos({ vence: '2026-11-17', urgencia: 'alta' }).slice(-2), [['vence hoy', 'atencion'], ['alta', 'atencion']]);
    assert.deepEqual(datos({ vence: '2026-11-15', urgencia: 'baja' }).at(-1), ['venció hace 2 d', 'atencion']);
    // cada motivo de los que exige telar, con su ícono y su etiqueta: ninguno se repite
    const suya = C.contestable({ ...M.decide, campos: { ...M.decide.campos, motivos: ['terceros', 'irreversible', 'compromiso', 'ajeno', 'criterio'].map(id => ({ id, texto: id })) } }, AHORA).suya;
    assert.equal(new Set(suya.map(x => x.icono)).size, 5);
    assert.ok(suya.every(x => x.texto.length <= 16 && x.ayuda.startsWith('es tuya porque ')));
    // la corta: lo que no trae no deja hueco
    const corta = C.ventanaContestar(C.contestable(M['decide-corta'], AHORA));
    assert.ok(!/contestar-(rec|firme|porque|detalle)\b/.test(corta));
    assert.equal(corta.match(/<section class="contestar-seccion /g).length, 3);
    // en la historia de la tarea, lo que se le preguntó y lo que contestó, con su decisión a un clic
    const cu = (tipo, texto) => C.hito({ tipo, texto, fecha: '2026-11-14', hora: '' });
    assert.deepEqual(cu('decision', 'espera una decisión: ¿a o b? · pregunta:casa/x'), { fecha: '2026-11-14', hora: '', quien: 'agente', que: 'pregunta', texto: '¿a o b?',
        enlace: { texto: 'la decisión', direccion: 'pregunta:casa/x', titulo: 'pregunta:casa/x' } });
    assert.deepEqual([cu('respuesta', 'la a · pregunta:casa/x').texto, cu('respuesta', 'la a').enlace, cu('decision', 'la retiró: ya no hace falta · pregunta:casa/x').que],
        ['la a', undefined, '']);
    // la tarea entera, cuando llega, llena la ficha de al lado (sin pisar la versión de la decisión)
    const d = C.detallesDeMuestra()['tarea:T80'];
    const llena = C.contestable({ ...M.decide, campos: { ...M.decide.campos, tarea_entera: d.tarea, proyecto_ficha: d.proyecto, otras: d.otras } }, AHORA);
    assert.match(C.fichaHtml(llena.ficha), /El boletín sale el primer viernes de diciembre/);
    assert.equal(llena.ficha.estado, 'lista');
    assert.equal(llena.version, c.version);
    // una de antes de que telar exigiera el contexto: sin tarea; en sus tres secciones, su resumen, su porqué, su detalle y su
    // archivo; lo dice, y se contesta igual
    const antes = C.contestable(M['decide-antes'], AHORA);
    assert.equal(antes.sinContexto, true);
    assert.match(C.ventanaContestar(antes), /llegó sin el contexto entero/);
    assert.deepEqual(antes.detalle, []);
    assert.equal(antes.ficha.tarea, undefined);
    const va = C.ventanaContestar(antes);
    assert.equal(va.match(/<section class="contestar-seccion /g).length, 3);
    enOrden(va, 'llegó sin el contexto entero', 'La reseña está lista', 'preguntas/2026-11-02-donde-va-la-resena.md</a>', 'contestar-detalle', 'data-op=', 'contestar-porque', '340 personas');
    assert.ok(!va.includes('contestar-tarea-linea') && !va.includes('contestar-dos') && !va.includes('con-ficha'), 'sin tarea, sin columna');
    assert.match(antes.ficha.trata.texto, /^La reseña está lista y revisada\. .* que se rehace en diciembre\.$/);
    assert.deepEqual(antes.ficha.trata.partes.map(x => x.titulo), ['detalle']);
    assert.match(antes.ficha.juego.find(x => x.texto === 'por qué').parrafo, /340 personas/);
    assert.deepEqual(antes.ficha.relacion[0].enlace, { texto: 'preguntas/2026-11-02-donde-va-la-resena.md',
        direccion: 'archivo:casa/preguntas/2026-11-02-donde-va-la-resena.md', titulo: 'casa/preguntas/2026-11-02-donde-va-la-resena.md' });
    assert.equal(antes.bloques[0].opciones[0].nota, undefined, 'a quién le avisa es igual para todas: no va bajo cada una');
    assert.equal(antes.bloques[0].opciones[2].nota, 'corre tarea:T1 completar');
    assert.equal(antes.bloques[0].opciones[2].efecto, 'tarea:T1 completar');
    assert.equal(c.conversar, true);
    // conversarlo va de entrada al que preguntó, con el nombre con que lo lista la instrucción
    assert.equal(C.quienPregunto('agente:almacen', ['Cartero', 'Almacén']), 'Almacén');
    assert.equal(C.quienPregunto('agente:boletin', ['Cartero']), 'boletin');
    assert.equal(C.quienPregunto('hilo:Faro', []), 'Faro');
    assert.equal(C.quienPregunto('', ['Almacén']), '');
    // nada elegido: no se manda; una opción, o texto, sí; en una de una sola, va lo que tiene la marca: la opción elegida o, sin
    // ninguna, lo escrito (que sigue en su campo)
    const s0 = C.estadoInicial(c);
    assert.equal(C.listo(c, s0), false);
    const s1 = elegir(c, s0, 0, 'boletin');
    assert.equal(C.listo(c, s1), true);
    assert.equal(C.verbo(c, s1), 'contestar');
    assert.deepEqual(C.eleccion(c, s1), [{ opciones: ['boletin'], texto: '' }]);
    assert.deepEqual(C.eleccion(c, escribir(s0, 0, ' que salga en enero ')), [{ opciones: [], texto: 'que salga en enero' }]);
    assert.deepEqual(C.eleccion(c, escribir(s1, 0, 'que salga en enero')), [{ opciones: ['boletin'], texto: '' }]);
    const conTexto = s => C.ventanaContestar(c, s).match(/<label class="contestar-otra[^>]*>.*?<\/label>/s)[0];
    assert.match(conTexto(s0), /^<label class="contestar-otra"/, 'abierto siempre, sin marca');
    assert.match(conTexto(escribir(s0, 0, 'en enero')), /^<label class="contestar-otra si".*>en enero<\/textarea>/s, 'escrito, elegido');
    assert.match(conTexto(escribir(s1, 0, 'en enero')), /^<label class="contestar-otra".*>en enero<\/textarea>/s, 'elegida una opción, sigue ahí sin su marca');
    // el HTML: la recomendada marcada, lo que hará escrito, la elegida con el círculo del centro, el botón habilitado
    const h = C.ventanaContestar(c, s1);
    assert.match(h, /class="ventana centrada contestar contestar-decide con-ficha"/);
    assert.match(h, /contestar-op si rec" data-bloque="0" data-op="boletin" aria-pressed="true"/);
    assert.match(h, /contestar-rec" title="recomendada por quien pregunta" role="img" aria-label="recomendada"/);
    // el texto de una opción, con su código como código (la acción que nombra)
    assert.match(C.ventanaContestar(C.contestable({ ...M.decide, campos: { ...M.decide.campos, opciones: [{ id: 'c', texto: 'Cerrarla `tarea:T1 completar`', accion: 'tarea:T1 completar' }] } }, AHORA)), /Cerrarla <code>tarea:T1 completar<\/code>/);
    assert.match(C.ventanaContestar(antes), /corre tarea:T1 completar/);
    assert.match(h, /data-contestar="conversar"/);
    assert.match(h, /data-contestar="hacer"(?![^>]*disabled)[^>]*>/, 'con algo elegido, el botón no está apagado');
    assert.match(C.ventanaContestar(c, s0), /data-contestar="hacer"[^>]*disabled/);
    // el código del detalle, como código
    assert.match(C.ventanaContestar(antes), /la tarea <code>T1<\/code> queda/);
    // un aviso (409) se ve; sin aviso, va escondido
    assert.match(C.ventanaContestar(c, { ...s1, aviso: { tono: 'falla', texto: 'Cambió mientras la mirabas' } }), /contestar-aviso falla" role="status">Cambió/);
    assert.match(h, /contestar-aviso info" role="status" hidden>/);
}

// 2. una tarea que propone cerrarse: cerrarla como propone, o responder; la tarea misma, plegada
{
    const c = C.contestable(M.tarea, AHORA);
    assert.equal(c.clase, 'tarea');
    assert.equal(c.marca, 'propone cerrarla: hecha');
    assert.match(c.resumen, /^Llegaron ayer: 500 bolsas/);
    assert.match(c.ayuda, /^tarea:T12 · compras · P2 · vence el 20-nov · hace 1 d$/);
    // la tarea misma ya no se pliega: va a su ficha, que la lee después de abrir (mientras, lo dice)
    assert.deepEqual(c.detalle, []);
    assert.equal(c.ficha.estado, 'leyendo');
    assert.match(C.ventanaContestar(c), /contestar-tarea con-ficha.*leyendo la tarea…/s);
    const [b] = c.bloques;
    assert.deepEqual(b.opciones.map(o => [o.id, o.texto, o.verbo]), [['cerrar', 'Cerrarla: hecha', 'cerrarla']]);
    assert.equal(b.otra.nombre, 'Otra cosa…');
    const s = C.estadoInicial(c);
    assert.equal(s.abierta, -1, 'con una opción, el foco no va a lo escrito');
    assert.equal(C.verbo(c, elegir(c, s, 0, 'cerrar')), 'cerrarla');
    assert.equal(C.verbo(c, escribir(s, 0, 'falta la factura')), 'contestar');
    assert.match(C.ventanaContestar(c), /<textarea class="contestar-campo" data-bloque="0" rows="1" aria-label="Otra cosa…"/, 'pero está siempre a la vista');
    // una que pregunta: sin opciones, la respuesta escrita es lo único, con el foco de entrada
    const p = C.contestable({ ...M.tarea, clase: 'avance:pregunta', campos: { texto: '¿La parto en dos?', version: 'v' } }, AHORA);
    assert.equal(p.marca, 'pregunta');
    assert.deepEqual(p.bloques[0].opciones, []);
    assert.equal(p.bloques[0].otra.nombre, 'tu respuesta');
    assert.equal(C.estadoInicial(p).abierta, 0);
    assert.match(C.ventanaContestar(p), /<textarea class="contestar-campo" data-bloque="0"/);
}

// 4. la pregunta en vivo: sus opciones con su descripción, otra respuesta, ir al hilo (no conversarlo); varias preguntas
{
    const c = C.contestable(M['en-vivo'], AHORA);
    assert.equal(c.clase, 'en-vivo');
    assert.equal(c.titulo, '¿Qué foto va en la vitrina de diciembre?');
    assert.equal(c.conversar, false);
    assert.deepEqual(c.ir, { direccion: 'hilo:Vitrina', texto: 'ir al hilo' });
    assert.equal(c.bloques[0].encabezado, 'Foto');
    assert.equal(c.bloques[0].opciones[1].nota, 'con gente: hay que pedirles permiso a dos personas');
    const s = elegir(c, C.estadoInicial(c), 0, 'La de la feria');
    assert.deepEqual(C.respuestasEnVivo(M['en-vivo'], c, s), { '¿Qué foto va en la vitrina de diciembre?': 'La de la feria' });
    // dos preguntas, una de varias: cada una con su enunciado; las elegidas con coma y lo escrito al final
    const dos = { ...M['en-vivo'], campos: { hilo: 'Vitrina', pregunta: 'p-2', preguntas: [
        { pregunta: '¿Qué foto?', encabezado: 'Foto', varias: false, opciones: [{ etiqueta: 'Árbol' }, { etiqueta: 'Feria' }] },
        { pregunta: '¿Qué carteles?', encabezado: 'Carteles', varias: true, opciones: [{ etiqueta: 'Precios' }, { etiqueta: 'Autores' }] },
    ] } };
    const c2 = C.contestable(dos, AHORA);
    assert.equal(c2.titulo, '«Vitrina» te pregunta 2 cosas');
    assert.deepEqual(c2.bloques.map(b => [b.enunciado, b.varias]), [['¿Qué foto?', false], ['¿Qué carteles?', true]]);
    let s2 = elegir(c2, C.estadoInicial(c2), 0, 'Feria');
    assert.equal(C.listo(c2, s2), false, 'falta la segunda');
    s2 = { ...s2, elegidas: [['Feria'], ['Precios', 'Autores']], otras: ['', 'y uno de horario'] };
    assert.equal(C.listo(c2, s2), true);
    assert.deepEqual(C.respuestasEnVivo(dos, c2, s2), { '¿Qué foto?': 'Feria', '¿Qué carteles?': 'Precios, Autores, y uno de horario' });
    assert.match(C.ventanaContestar(c2, s2), /elige una o varias/);
    // sin su id (o de otra máquina, sin preguntas) no se contesta aquí: es un permiso
    assert.equal(C.contestable({ ...M['en-vivo'], campos: { ...M['en-vivo'].campos, pregunta: '' } }, AHORA).clase, 'permiso');
}

// 5. un permiso sin pregunta: no se contesta aquí; se dice y se ofrece ir al hilo
{
    const c = C.contestable(M.permiso, AHORA);
    assert.equal(c.clase, 'permiso');
    assert.deepEqual(c.bloques, []);
    assert.equal(c.ir.direccion, 'hilo:Inventario');
    assert.match(c.nota, /se da en la terminal del hilo/);
    const h = C.ventanaContestar(c);
    assert.doesNotMatch(h, /data-contestar="hacer"/);
    assert.match(h, /data-contestar="cancelar" data-tecla="⎋"[^>]*><span class="boton-tecla">⎋<\/span><span class="boton-texto">cerrar</);
    const lejos = C.contestable({ ...M.permiso, direccion: 'permiso:Inventario@servidor', maquina: 'servidor', campos: { hilo: 'Inventario' } }, AHORA);
    assert.match(lejos.nota, /de un hilo de servidor/);
    // lo de otro módulo, que no es una pregunta: se abre donde vive
    const otra = C.contestable({ direccion: 'correo:1a', tipo: 'correo', clase: 'archivar', desde: '', titulo: 'Un correo', resumen: 'hola', enlaces: [] }, AHORA);
    assert.deepEqual([otra.clase, otra.ir.direccion, otra.bloques.length], ['otra', 'correo:1a', 0]);
}

// 6. adónde va cada cosa, por la API (un fetch de mentira que anota y responde)
{
    const pedidos = [];
    let responde = () => ({ status: 200, json: { ok: true } });
    globalThis.fetch = async (url, init) => {
        const cuerpo = init?.body ? JSON.parse(init.body) : undefined;
        pedidos.push({ url, metodo: init?.method ?? 'GET', cuerpo });
        const r = responde(url);
        return { ok: r.status < 400, status: r.status, json: async () => r.json };
    };
    const mandar = async (e, s) => { const c = C.contestable(e, AHORA); return await C.HACER.contestar(e, c, s(c, C.estadoInicial(c))); };

    let r = await mandar(M.decide, (c, s) => elegir(c, s, 0, 'boletin'));
    assert.equal(r.ok, true);
    // todo se contesta con un solo verbo, venga de donde venga (POST /objetos/<dirección>/contestar)
    assert.deepEqual(pedidos.at(-1), { url: '/api/objetos/pregunta:casa/2026-11-14-donde-sale-la-resena/contestar', metodo: 'POST',
        cuerpo: { opcion: 'boletin', version: 'a1b2c3' } });
    await mandar(M.decide, (c, s) => escribir(s, 0, 'en enero'));
    assert.deepEqual(pedidos.at(-1).cuerpo, { texto: 'en enero', version: 'a1b2c3' });

    await mandar(M.tarea, (c, s) => elegir(c, s, 0, 'cerrar'));
    assert.deepEqual(pedidos.at(-1), { url: '/api/objetos/tarea:T12/contestar', metodo: 'POST', cuerpo: { opcion: 'cerrar', version: 'v1' } });
    await mandar(M.tarea, (c, s) => escribir(s, 0, 'la cierro yo'));
    assert.deepEqual(pedidos.at(-1), { url: '/api/objetos/tarea:T12/contestar', metodo: 'POST', cuerpo: { texto: 'la cierro yo', version: 'v1' } });

    responde = () => ({ status: 200, json: { ok: true } });

    const enVivo = (resultado) => ({ direccion: 'permiso:Vitrina', opcion: '', texto: '', dice: '', a: 'hilo:Vitrina', resultado });
    responde = () => ({ status: 200, json: enVivo({ ok: true, tomada: true }) });
    r = await mandar(M['en-vivo'], (c, s) => elegir(c, s, 0, 'La de la feria'));
    assert.equal(r.ok, true);
    assert.deepEqual(pedidos.at(-1), { url: '/api/objetos/permiso:Vitrina/contestar', metodo: 'POST',
        cuerpo: { respuestas: { '¿Qué foto va en la vitrina de diciembre?': 'La de la feria' }, pregunta: 'p-1' } });
    // la de otra máquina: por su dirección con la máquina
    await mandar({ ...M['en-vivo'], maquina: 'servidor' }, (c, s) => elegir(c, s, 0, 'La de la feria'));
    assert.equal(pedidos.at(-1).url, '/api/objetos/permiso:Vitrina@servidor/contestar');
    // el agente no la tomó todavía: no se da por hecha
    responde = () => ({ status: 200, json: enVivo({ ok: true, tomada: false }) });
    r = await mandar(M['en-vivo'], (c, s) => elegir(c, s, 0, 'La de la feria'));
    assert.deepEqual([r.ok, /quedó en camino/.test(r.error)], [false, true]);
    // ya la contestaron en la terminal: hecho, y se dice
    responde = () => ({ status: 200, json: enVivo({ ok: true, tomada: false, por: 'terminal' }) });
    r = await mandar(M['en-vivo'], (c, s) => elegir(c, s, 0, 'La de la feria'));
    assert.deepEqual([r.ok, r.dice], [true, 'ya la habían contestado en la terminal']);

    // cambió desde que se leyó: 409, y se dice que cambió (la ventana relee)
    responde = () => ({ status: 409, json: { detail: 'la pregunta cambió desde que la leíste' } });
    r = await mandar(M.decide, (c, s) => elegir(c, s, 0, 'boletin'));
    assert.deepEqual(r, { ok: false, error: 'la pregunta cambió desde que la leíste', cambio: true });
    // otra falla: no es un cambio
    responde = () => ({ status: 502, json: { detail: 'el módulo se cayó' } });
    r = await mandar(M.tarea, (c, s) => elegir(c, s, 0, 'cerrar'));
    assert.deepEqual(r, { ok: false, error: 'el módulo se cayó', cambio: false });

    // releer: las esperas de ese tipo; la misma si sigue, null si ya no espera
    responde = () => ({ status: 200, json: { esperas: [M.decide], fallas: {} } });
    assert.equal((await C.HACER.releer(M.decide)).direccion, M.decide.direccion);
    assert.equal(pedidos.at(-1).url, '/api/esperas?tipo=pregunta');
    responde = () => ({ status: 200, json: { esperas: [], fallas: {} } });
    assert.equal(await C.HACER.releer(M.decide), null);
    responde = () => ({ status: 502, json: { detail: 'sin servidor' } });
    assert.equal(await C.HACER.releer(M.decide), undefined);

    // lo que declara el agente: una opción de decidir se contesta con su texto; de aprobar, enviar, o lo escrito tal cual (sin
    // «editar: » delante: el agente no lo toma como «rehaz el borrador», sino como una indicación)
    responde = () => ({ status: 200, json: { ok: true } });
    const avance = (texto) => ({ ...M.tarea, clase: 'avance:preparado', campos: { ...M.tarea.campos, como: undefined, texto } });
    await mandar(avance('pide=decidir · opciones=el 12% | un 8%* · falta: ¿cuál?'), (c, s) => elegir(c, s, 0, 'un 8%'));
    assert.deepEqual(pedidos.at(-1).cuerpo, { texto: 'un 8%', version: 'v1' });
    await mandar(avance('pide=aprobar · falta: el boletín'), (c, s) => elegir(c, s, 0, C.APROBAR.enviar));
    assert.deepEqual(pedidos.at(-1).cuerpo, { texto: 'aprobado: envíalo', version: 'v1' });
    await mandar(avance('pide=aprobar · falta: el boletín'), (c, s) => escribir(s, 0, 'sin la tercera reseña'));
    assert.deepEqual(pedidos.at(-1).cuerpo, { texto: 'sin la tercera reseña', version: 'v1' });
    // «ahora no»: no le responde a la tarea (ni le llega nada al agente); la deja para después, con la versión que se leyó
    responde = () => ({ status: 200, json: { ok: true, hasta: '2026-12-04T06:00:00', desde: 'aquí' } });
    const antesDeAhora = pedidos.length;
    r = await mandar(avance('pide=aprobar · falta: el boletín'), (c, s) => elegir(c, s, 0, C.AHORA_NO));
    assert.deepEqual(pedidos.slice(antesDeAhora), [{ url: '/api/esperas/despues', metodo: 'POST', cuerpo: { direccion: 'tarea:T12', version: 'v1', maquina: '', quitar: false } }]);
    assert.equal(r.ok, true);
    assert.match(r.dice, /^para después: vuelve a táctica (mañana|hoy|el \w+) a las 06:00, o antes si el agente deja otra cosa$/);
    responde = () => ({ status: 409, json: { detail: 'servidor no contestó' } });
    r = await mandar(avance('pide=aprobar · falta: el boletín'), (c, s) => elegir(c, s, 0, C.AHORA_NO));
    assert.deepEqual(r, { ok: false, error: 'servidor no contestó' });
    responde = () => ({ status: 200, json: { ok: true } });

    // para el agente: cada línea, una [respuesta] de la tarea (sin versión); con «prompt:», un aviso al agente, con la
    // dirección de la tarea; si no se sabe quién la propuso, el que escribe los avances (de la configuración)
    responde = (url) => (url === '/api/config' ? { status: 200, json: { agente_general: { clave: 'avances', nombre: 'Avances' } } } : { status: 200, json: { ok: true } });
    const c = C.contestable(M.tarea, AHORA);
    const hecho = { lineas: 0, mensaje: false };
    const antes = pedidos.length;
    r = await C.HACER.alAgente(M.tarea, c, ['prompt: pide la factura', 'meta: el número en el resumen'], hecho);
    assert.equal(r.ok, true);
    assert.match(r.dice, /las notas quedaron en la tarea para Avances, con un aviso para que lo atienda ya/);
    const nuevos = pedidos.slice(antes).filter(x => x.url !== '/api/config');
    assert.deepEqual(nuevos.map(x => [x.url, x.cuerpo]), [
        ['/api/objetos/tarea:T12/acciones/responder', { params: { texto: 'prompt: pide la factura' } }],
        ['/api/objetos/tarea:T12/acciones/responder', { params: { texto: 'meta: el número en el resumen' } }],
        ['/api/mensajes', { para: 'Avances', texto: 'tarea:T12 · prompt: pide la factura', tipo: 'persona', de: '' }],
    ]);
    // el que la propuso, si se sabe; sin «prompt:», sin aviso
    const propuesta = C.contestable({ ...M.tarea, campos: { ...M.tarea.campos, de: 'agente:compras' } }, AHORA);
    const n0 = pedidos.length;
    r = await C.HACER.alAgente(M.tarea, propuesta, ['instrucción: pide la factura'], { lineas: 0, mensaje: false });
    assert.equal(r.dice, 'la nota quedó en la tarea para compras');
    assert.ok(!pedidos.slice(n0).some(x => x.url === '/api/mensajes'));
    // si falla a medias, lo hecho no se repite: la segunda vez, solo lo que faltaba
    let fallar = true;
    responde = (url) => (url === '/api/mensajes' && fallar ? { status: 502, json: { detail: 'sin bus' } } : { status: 200, json: { ok: true } });
    const parcial = { lineas: 0, mensaje: false };
    r = await C.HACER.alAgente(M.tarea, propuesta, ['prompt: ya'], parcial);
    assert.deepEqual([r.ok, /quedó en la tarea, pero el aviso a compras no salió: sin bus/.test(r.error), parcial], [false, true, { lineas: 1, mensaje: false }]);
    fallar = false;
    const n1 = pedidos.length;
    r = await C.HACER.alAgente(M.tarea, propuesta, ['prompt: ya'], parcial);
    assert.deepEqual([r.ok, pedidos.slice(n1).map(x => x.url)], [true, ['/api/mensajes']], 'solo el aviso que faltaba');
    // «revisar ya» de Táctica va por el mismo camino, solo con la dirección: su prompt queda en la tarea y le llega al que
    // escribe los avances
    responde = (url) => (url === '/api/config' ? { status: 200, json: { agente_general: { clave: 'avances', nombre: 'Avances' } } } : { status: 200, json: { ok: true } });
    const n2 = pedidos.length;
    r = await C.alAgenteDe('tarea:T12', ['prompt: revisar ya: te contesté'], { lineas: 0, mensaje: false });
    assert.equal(r.ok, true);
    assert.deepEqual(pedidos.slice(n2).filter(x => x.url !== '/api/config').map(x => [x.url, x.cuerpo]), [
        ['/api/objetos/tarea:T12/acciones/responder', { params: { texto: 'prompt: revisar ya: te contesté' } }],
        ['/api/mensajes', { para: 'Avances', texto: 'tarea:T12 · prompt: revisar ya: te contesté', tipo: 'persona', de: '' }],
    ]);
}

// 7. para el agente (prototipo): lo que se le deja, con su marca, y a quién le llega; solo si el estado lo trae
{
    const c = C.contestable(M.tarea, AHORA);
    assert.deepEqual(c.agente, { a: '', propuso: false }, 'sin saber quién la propuso');
    assert.equal(C.aQuien(c.agente), 'al agente que escribe los avances');
    const conDe = C.contestable({ ...M.tarea, campos: { ...M.tarea.campos, de: 'agente:compras' } }, AHORA);
    assert.equal(C.aQuien(conDe.agente), 'a compras (la propuso)');
    assert.deepEqual(C.MARCAS_AGENTE, { revision: 'instrucción', ya: 'prompt', meta: 'meta' });
    const p = { cuando: 'revision', nota: ' pide la factura ', meta: '', abierto: true };
    assert.deepEqual(C.lineasAgente(p), ['instrucción: pide la factura']);
    assert.deepEqual(C.lineasAgente({ ...p, cuando: 'ya', meta: 'pon el número de factura' }), ['prompt: pide la factura', 'meta: pon el número de factura']);
    assert.deepEqual(C.lineasAgente({ ...p, nota: '  ' }), [], 'vacías, nada');
    assert.deepEqual(C.lineasAgente(undefined), []);
    assert.ok(!C.ventanaContestar(c).includes('contestar-agente'), 'sin el estado, no se ofrece (lo pone quien la abre, si el que la manda sabe dejárselo al agente)');
    const html = C.ventanaContestar(c, { ...C.estadoInicial(c), agente: { ...p, cuando: 'ya' } });
    assert.match(html, /<details class="contestar-agente" open>.*para el agente · 1 nota.*llega al agente que escribe los avances/s);
    assert.match(html, /data-agente-cuando="ya" aria-pressed="true"/, 'hazte cargo ya, elegido');
    assert.match(html, /<textarea class="contestar-agente-campo" data-agente="nota"[^>]*> pide la factura <\/textarea>/);
    assert.ok(!C.ventanaContestar(C.contestable(M.decide, AHORA), { ...C.estadoInicial(C.contestable(M.decide, AHORA)) }).includes('contestar-agente'));
    assert.equal(C.contestable(M.decide, AHORA).agente, undefined, 'una pregunta del módulo no lo lleva: no es una tarea');
}

// 8. lo que declara el agente, en la ventana: lo que propone sin lo declarado delante; de decidir, sus opciones con la
// recomendada; de aprobar, enviar, «ahora no» y «Otra cosa…» («considera esto…»); de lo que pide hacer, «Hecho»; y solo lo
// del agente también se manda
{
    const av = (texto) => C.contestable({ ...M.tarea, clase: 'avance:preparado', campos: { ...M.tarea.campos, como: undefined, texto } }, AHORA);
    const dec = av('pide=decidir · peso=alto (x) · opciones=el 12% | un 8%* · falta: ¿cuál?');
    assert.equal(dec.resumen, 'falta: ¿cuál?', 'sin lo declarado delante');
    assert.equal(dec.marca, 'decide');
    assert.deepEqual(dec.bloques[0].opciones.map(o => [o.id, !!o.recomendada, o.nota]), [['el 12%', false, undefined], ['un 8%', true, undefined]], 'sin nota repetida');
    const ap = av('pide=aprobar · falta: el boletín');
    assert.deepEqual([ap.bloques[0].opciones.map(o => o.id), ap.bloques[0].otra.nombre, ap.bloques[0].otra.placeholder, 'prefijoOtra' in ap],
        [['aprobado: envíalo', C.AHORA_NO], 'Otra cosa…', 'considera esto…', false]);
    assert.equal(dec.bloques[0].otra.placeholder, 'otra respuesta', 'de decidir, lo que no es una de sus opciones');
    // «ahora no»: con el ícono de aplazar, y dice que no toca nada
    const ahora = ap.bloques[0].opciones[1];
    assert.deepEqual([ahora.texto, ahora.verbo, ahora.nota],
        ['Ahora no', 'posponer', 'sale de táctica hasta mañana; la tarea y la propuesta quedan como están']);
    const conAhora = { ...C.estadoInicial(ap), elegidas: [[C.AHORA_NO]] };
    assert.equal(C.verbo(ap, conAhora), 'posponer');
    assert.deepEqual(av('pide=hacer-tu · falta: firmarla').bloques[0].opciones.map(o => o.id), ['hecho: ya lo hice']);
    assert.deepEqual(av('falta: ¿la mando?').bloques[0].opciones, [], 'sin nada declarado, como antes: la respuesta escrita');
    // pide=cerrar en otra marca: cerrarla como dice su texto
    const ce = av('pide=cerrar · Cerrar como caduca: nadie la pidió');
    assert.deepEqual(ce.bloques[0].opciones.map(o => [o.id, o.texto]), [['cerrar', 'Cerrarla: caducó']]);
    assert.equal(C.comoCierre({ ...M.tarea, campos: { texto: 'pide=cerrar · como descartada' } }), 'descartada');
    assert.equal(C.comoCierre(M.tarea), 'hecha', 'el de su avance, primero');
    // solo lo del agente, sin contestar nada más: también se manda, y el botón lo dice
    const s = { ...C.estadoInicial(ap), agente: { cuando: 'revision', nota: 'mírala el lunes', meta: '', abierto: true } };
    assert.deepEqual([C.listo(ap, s), C.hayQueMandar(ap, s), C.verbo(ap, s)], [false, true, 'dejárselo']);
    assert.equal(C.hayQueMandar(ap, C.estadoInicial(ap)), false);
    assert.equal(C.aQuien({ a: 'Avances', propuso: false, general: true }), 'a Avances (escribe los avances)');
}

// 9. la ficha de una tarea: las cuatro preguntas, con la tarea entera, su proyecto y las otras del proyecto
{
    const D = C.detallesDeMuestra();
    const leida = (e) => { const d = D[e.direccion]; return { ...e, campos: { ...e.campos, tarea: d.tarea, proyecto_ficha: d.proyecto, otras: d.otras } }; };
    const c = C.contestable(leida(M.decision), AHORA);
    const f = c.ficha;
    assert.equal(f.estado, 'lista');
    // ¿de qué se trata? el contexto entero
    assert.equal(f.trata.escrito, true);
    assert.match(f.trata.texto, /^El Colegio del Valle compra .*\n\nEl colegio está comparando/s);
    // ¿cómo llegamos aquí? cada línea con quién: la reunión que la creó, tú, lo que aplicó el agente, lo que propone
    assert.equal(f.historia.length, 14);
    assert.deepEqual(f.historia.map(x => x.quien), ['reunion', 'nota', 'nota', 'cambio', 'agente', 'persona', 'aplico', 'nota', 'agente',
        'persona', 'aplico', 'cambio', 'nota', 'agente']);
    assert.deepEqual(f.historia[3], { fecha: '2026-10-09', hora: '11:20', quien: 'cambio', que: 'fecha', texto: 'vence 31-oct → 15-nov' });
    // mudarla a la carpeta de otra unidad también es [mover]: lo dice
    const muda = 'de proyectos/faro (obras) (far-3f9a) a proyectos/molino (obras): es del molino';
    assert.deepEqual(C.hito({ fecha: '2026-10-09', hora: '11:20', tipo: 'mover', texto: muda }), { fecha: '2026-10-09', hora: '11:20', quien: 'cambio', que: 'se mudó', texto: muda });
    assert.deepEqual(f.historia[13].que, 'pregunta');
    assert.equal(f.historia[13].texto, 'el colegio pide 300 ejemplares y un 12% · falta: ¿aceptamos el 12% o contraofertamos un 8%?',
        'sin lo que declara el agente delante ni la fecha con que empieza');
    assert.equal(f.historia[6].texto, 'mandé la cotización al colegio, con precio de lista y entrega en marzo', 'lo que aplicó, sin «apliqué:»');
    // ¿qué está en juego? el peso con su porqué, quién espera (en color), la fecha (no es dura), el tamaño y lo que bloquea
    const j = Object.fromEntries(f.juego.map(x => [x.texto, x]));
    assert.equal(j['peso alto'].nota, 'el pedido más grande del año');
    assert.equal(j['el colegio espera la respuesta'].tono, 'atencion');
    assert.equal(j['vence el 17-nov'].nota, 'hoy · se puede mover');
    assert.ok(j['prioridad 1 · tamaño larga']);
    assert.deepEqual(j.bloquea.enlace, { texto: 'T71', direccion: 'tarea:T71' });
    assert.equal(j.bloquea.nota, 'la cotización se firma cuando se decida el descuento');
    assert.ok(j['depende de'], 'la conexión `depende_de`, en palabras');
    // ¿qué hay relacionado? de dónde salió y dónde se trabaja (enlaces a sus archivos), el proyecto con su estado, las
    // otras abiertas del proyecto (la que vence antes primero; tres a la vista y cuántas más) y sus etiquetas
    const r = Object.fromEntries(f.relacion.map(x => [x.texto, x]));
    assert.deepEqual(r['de dónde salió'].enlace, { texto: 'reuniones/2026-10-02-reunion-plan-lector.md',
        direccion: 'archivo:casa/colegio/reuniones/2026-10-02-reunion-plan-lector.md', titulo: 'casa/colegio/reuniones/2026-10-02-reunion-plan-lector.md' });
    assert.equal(r['dónde se trabaja'].enlace.direccion, 'archivo:casa/colegio/plan-lector.md');
    assert.deepEqual([r.proyecto.enlace.texto, r.proyecto.enlace.direccion, r.proyecto.nota],
        ['Colegio del Valle · Plan lector 2027', 'proyecto:casa/colegio', 'negociando el descuento · desarrollo · hasta el 15-mar']);
    const otras = r['4 tareas abiertas más en el proyecto'];
    assert.deepEqual(otras.lista.map(x => x.direccion), ['tarea:T71', 'tarea:T76', 'tarea:T77']);
    assert.equal(otras.mas, 1);
    assert.ok(r['colegios · ventas']);
    // el HTML: las cuatro, en orden; la creación y las últimas cuatro a la vista, lo del medio plegado con su conteo;
    // los enlaces se abren en la página (como «ir»)
    const h = C.ventanaContestar(c);
    const titulos = [...h.matchAll(/<div class="ficha-titulo">([^<]+)<\/div>/g)].map(m => m[1]);
    assert.deepEqual(titulos, ['De qué se trata', 'Cómo llegamos aquí', 'Qué está en juego', 'Qué hay relacionado']);
    assert.match(h, /<details class="ficha-mas"><summary>.*9 cosas más en el medio<\/summary>/s);
    assert.equal((h.match(/class="ficha-hito /g) ?? []).length, 14);
    assert.ok(h.indexOf('desde la minuta') < h.indexOf('9 cosas más') && h.indexOf('9 cosas más') < h.indexOf('hasta un 8%'), 'la creación, el medio, las últimas');
    assert.match(h, /class="ficha-hito quien-persona">.*?<span class="i">[^<]+<\/span> tú<\/span>/s);
    assert.match(h, /quien-aplico">.*?<span class="ficha-que">aplicó:<\/span> mandé la cotización/s);
    assert.match(h, /<a class="ficha-enlace" data-contestar="ir" data-valor="archivo:casa\/colegio\/reuniones\/2026-10-02-reunion-plan-lector\.md"/);
    assert.match(h, /<a class="ficha-enlace" data-contestar="ir" data-valor="tarea:T71"/);
    assert.match(C.ventanaContestar(c, { ...C.estadoInicial(c), historia: true }), /<details class="ficha-mas" open>/, 'desplegada, sigue así al repintar');
    // las opciones, enteras, a la izquierda (lo que se pide); la ficha, a la derecha
    assert.deepEqual(c.bloques[0].opciones.map(o => o.texto), ['aceptar el 12%, que deja el margen en 9% y cierra hoy',
        'contraofertar un 8% por 300 ejemplares, con entrega en marzo y la factura a 60 días, como el año pasado',
        'consultarlo con la contadora antes de contestar']);
    assert.match(h, /<div class="contestar-dos"><div class="contestar-pedido">.*contraofertar un 8% por 300 ejemplares, con entrega en marzo y la factura a 60 días, como el año pasado.*<\/div><div class="contestar-ficha">/s);

    // para aprobar: lo que dejó hecho, y la fecha dura (en color) y la de la tarea, que se puede mover
    const a = C.contestable(leida(M.aprobar), AHORA).ficha;
    assert.deepEqual(a.relacion[0], { icono: a.relacion[0].icono, texto: 'lo que dejó hecho', enlace: { texto: 'feria/presupuesto.md',
        direccion: 'archivo:casa/feria/presupuesto.md', titulo: 'casa/feria/presupuesto.md' } });
    const dura = a.juego.find(x => x.texto === 'fecha dura: 19-nov');
    assert.deepEqual([dura.nota, dura.tono], ['en 2 d · no se mueve', 'atencion']);
    assert.equal(a.juego.find(x => x.texto === 'vence el 21-nov').nota, 'en 4 d · se puede mover (la dura no: es externa)');
    assert.equal(a.relacion.find(x => x.texto === 'proyecto').nota, 'reservando el stand · desarrollo · hasta el 14-dic · la reserva cierra el 19-nov');

    // sin contexto escrito: su título y la línea que lo dice; sin estado de proyecto ni otras tareas, también se dice
    const sc = C.contestable(leida(M['sin-contexto']), AHORA);
    assert.deepEqual([sc.ficha.trata.escrito, sc.ficha.trata.texto], [false, 'Inventario: partirlo en dos']);
    const hs = C.ventanaContestar(sc);
    assert.match(hs, /<p>Inventario: partirlo en dos<\/p><p class="ficha-nota">sin contexto escrito<\/p>/);
    assert.match(hs, /sin estado escrito/);
    assert.match(hs, /ninguna otra tarea abierta en el proyecto/);
    assert.doesNotMatch(hs, /ficha-mas/, 'con pocas, todas a la vista');

    // si no se pudo leer la tarea, se dice, con lo que trajo la espera
    const fa = C.contestable({ ...M.decision, campos: { ...M.decision.campos, tarea_falla: 'el servidor no contestó' } }, AHORA);
    assert.equal(fa.ficha.estado, 'falla');
    assert.match(C.ventanaContestar(fa), /No pude leer la tarea entera: el servidor no contestó\./);
    assert.ok(fa.ficha.juego.some(x => x.texto === 'peso alto'), 'lo que declaró el agente se ve igual');

    // las piezas
    assert.deepEqual(C.conexion('- `bloquea` [T276](T276.md) · la versión final recoge lo decidido'), { tipo: 'bloquea', id: 'T276', porque: 'la versión final recoge lo decidido' });
    assert.equal(C.conexion('una línea cualquiera'), null);
    assert.equal(C.cuantoFalta('2026-11-17', AHORA), 'hoy');
    assert.equal(C.cuantoFalta('2026-10-31', AHORA), 'hace 17 d');
    assert.equal(C.rutaCorta('casa/colegio/reuniones/minuta.md'), 'reuniones/minuta.md');
    assert.equal(C.estadoDeProyecto({ ruta: 'x', nombre: 'X', estado: '', estado_completo: '', plazo: null }), 'sin estado escrito');
    assert.deepEqual(C.hito({ fecha: '2026-11-17', hora: '11:33', tipo: 'nota', texto: '17-nov, triage: propongo esperar' }).texto, 'triage: propongo esperar',
        'sin la fecha con que empieza');
    assert.equal(C.hito({ fecha: '2026-09-08', tipo: 'creada', texto: 'a mano' }, 'casa/reuniones/2026-09-07.md').quien, 'reunion', 'de una minuta');
    assert.equal(C.hito({ fecha: '2026-09-08', tipo: 'creada', texto: 'desde whatsapp' }).quien, 'creada');
    assert.equal(C.hito({ fecha: '2026-09-08', tipo: 'creada', texto: 'desde whatsapp' }, 'casa/reuniones/2026-09-15.md').quien, 'creada',
        'lo que dice su línea gana sobre la carpeta de su origen');
}

// 10. lo que se lee después de abrirla: la tarea entera primero (parcial), y después su proyecto y las otras del proyecto
{
    const D = C.detallesDeMuestra();
    // como objeto de telar: lo suyo en `campos` (cli.tareaDe)
    const objeto = ({ id, titulo, estado, version, ...campos }) => ({ direccion: `tarea:${id}`, tipo: 'tarea', id, titulo, estado, version, campos });
    const pedidos = [];
    let falla = false;
    globalThis.fetch = async (url) => {
        pedidos.push(url);
        const r = falla ? { status: 502, json: { detail: 'sin servidor' } }
            : url === '/api/objetos/tarea:T12' ? { status: 200, json: objeto(D['tarea:T12'].tarea) }
            : url.startsWith('/api/proyectos') ? { status: 200, json: { raiz: '/x', proyectos: [D['tarea:T12'].proyecto] } }
            : url.startsWith('/api/objetos/tarea:?') ? { status: 200, json: { tipo: 'tarea', objetos: D['tarea:T12'].otras.map(objeto), fallas: [] } }
            : url === '/api/objetos/tarea:T12/ficha?proveedor=tareas' ? { status: 200, json: C.fichaDeMuestra(D['tarea:T12'].tarea) }
            : { status: 404, json: { detail: 'no' } };
        return { ok: r.status < 400, status: r.status, json: async () => r.json };
    };
    const parciales = [];
    const mas = await C.HACER.completar(M.tarea, x => parciales.push(x));
    assert.deepEqual(pedidos, ['/api/objetos/tarea:T12', '/api/objetos/tarea:T12/ficha?proveedor=tareas', '/api/proyectos',
        '/api/objetos/tarea:?lugar=archivo&proyecto=casa%2Fcompras'],
        'a la par de la tarea, su ficha del proveedor (las acciones de la barra), con el proveedor de siempre si el día no la tiene');
    assert.deepEqual(parciales.map(x => Object.keys(x)), [['tarea', 'version']], 'la tarea, en cuanto llega');
    assert.deepEqual(Object.keys(mas), ['tarea', 'version', 'ficha_tarea', 'proveedor', 'proyecto_ficha', 'otras']);
    assert.equal(mas.proveedor, 'tareas');
    assert.equal(mas.version, 'v1', 'la versión que se leyó al abrir (para no pisar lo que cambió)');
    const f = C.contestable({ ...M.tarea, campos: { ...M.tarea.campos, ...mas } }, AHORA).ficha;
    assert.equal(f.relacion.find(x => x.texto === 'proyecto').nota, 'pedido de diciembre en curso');
    // los proyectos se leen una vez por página
    await C.HACER.completar(M.tarea);
    assert.equal(pedidos.filter(x => x.startsWith('/api/proyectos')).length, 1);
    // si no se pudo leer la tarea, lo dice
    falla = true;
    assert.deepEqual(await C.HACER.completar(M.tarea), { tarea_falla: 'sin servidor' });
    // de una decisión, la tarea que detiene, aparte: `tarea` es lo justo que vino con ella, y su versión es la de la decisión
    falla = false;
    const deT12 = { ...M.decide, campos: { ...M.decide.campos, tarea: { direccion: 'tarea:T12', titulo: 'Pedir las bolsas' } } };
    const suya = await C.HACER.completar(deT12);
    assert.deepEqual([Object.keys(suya), suya.tarea_entera.id], [['tarea_entera', 'proyecto_ficha', 'otras'], 'T12']);
    // una de antes, sin tarea, y lo que no es una tarea, no se completan
    assert.equal(await C.HACER.completar(M['decide-antes']), undefined);
}

// 11. la barra de una tarea en el encabezado: la de su ficha en la vista tareas (sus íconos, colores y globos), con la
// estrella y compartir delante del título, menos lo que la ventana ya hace a su manera; sin teclas
{
    const D = C.detallesDeMuestra();
    const conFicha = (e, mas = {}) => ({ ...e, campos: { ...e.campos, tarea: D[e.direccion]?.tarea, ficha_tarea: C.fichaDeMuestra({ ...D[e.direccion].tarea, ...mas }) } });
    const roles = c => c.barra.iconos.map(x => x.rol);
    const dec = C.contestable(conFicha(M.decision), AHORA);
    assert.deepEqual(roles(dec), ['fecha', 'espera', 'prioridad', 'dueno', 'tamano', 'hecha', 'descartar'], 'decidir: todas, en el orden de su ficha');
    assert.deepEqual(dec.barra.iconos.find(x => x.rol === 'fecha'), { k: 3, rol: 'fecha', icono: dec.barra.iconos[0].icono, tono: 'amarillo', ayuda: 'cambiar cuándo vence' });
    assert.equal(dec.barra.iconos.find(x => x.rol === 'hecha').ayuda, 'marcarla hecha · pide confirmación');
    assert.deepEqual(dec.barra.titulo.map(x => [x.rol, x.on, x.ayuda]), [['estrella', false, 'marcar con estrella'], ['equipo', false, 'compartir con el equipo']]);
    assert.deepEqual(C.contestable(conFicha(M.decision, { etiquetas: ['estrella'] }), AHORA).barra.titulo[0].on, true, 'con estrella, encendida');
    // al cerrar, hecha y descartar ya son «Cerrarla» y «Otra cosa…»; en lo que pide hacer, hecha es «Hecho»
    const cierre = { ...M.tarea, campos: { ...M.tarea.campos, ficha_tarea: C.fichaDeMuestra(D['tarea:T12'].tarea) } };
    assert.deepEqual(roles(C.contestable(cierre, AHORA)), ['fecha', 'espera', 'prioridad', 'dueno', 'tamano']);
    const hacerTu = { ...cierre, clase: 'avance:preparado', campos: { ...cierre.campos, avance: 'preparado', como: '', texto: 'pide=hacer-tu · falta: pagar la cuota' } };
    assert.deepEqual(roles(C.contestable(hacerTu, AHORA)), ['fecha', 'espera', 'prioridad', 'dueno', 'tamano', 'descartar']);
    assert.deepEqual([...C.fueraDeContestar('decidir', 'pregunta')], []);
    // con una fecha dura, el globo de la fecha dice que esa es de afuera
    const apr = C.contestable(conFicha(M.aprobar), AHORA);
    assert.equal(apr.barra.iconos.find(x => x.rol === 'fecha').ayuda, 'cambiar cuándo vence la tarea · la fecha dura (19-nov) es externa: esa no se mueve con esto');
    // sin la ficha del proveedor (todavía no llega, o no se pudo leer), sin barra
    assert.equal(C.contestable(M.decision, AHORA).barra, undefined);
    // el HTML: la estrella y compartir delante del título, lo demás al final, como botones de una barra de pantalla, que
    // atiende la ventana (data-contestar: un data-accion la cerraría); mientras una corre, la barra espera
    const h = C.ventanaContestar(dec);
    assert.match(h, /<div class="ventana-linea"><span class="ventana-iconos"><span class="contestar-iconos"><a class="icono-t estrella" data-contestar="tarea" data-valor="8" title="marcar con estrella">/);
    assert.match(h, /<div class="ventana-titulo">Colegio del Valle: el pedido del plan lector 2027<\/div><span class="ventana-herramientas"><span class="contestar-barra">/);
    assert.match(h, /<a class="pantalla-boton pantalla-accion cuadrada tono-amarillo" data-contestar="tarea" data-valor="3" title="cambiar cuándo vence">/);
    assert.match(h, /tono-rojo" data-contestar="tarea" data-valor="11" title="descartarla: no se va a hacer · pide confirmación"/);
    assert.doesNotMatch(h.slice(0, h.indexOf('ventana-cuerpo')), /data-accion=/, 'nada del encabezado cierra la ventana');
    assert.match(C.ventanaContestar(dec, { ...C.estadoInicial(dec), haciendo: true }), /<span class="contestar-barra haciendo">.*<span class="contestar-haciendo">/s);
    assert.doesNotMatch(C.ventanaContestar(C.contestable(M.decide, AHORA)), /ventana-linea/, 'lo que no es una tarea, sin barra');
}

// 12. correr una de la barra: como en la ficha (correrAccion, vistas/dashboard/tareas.ts), con el proveedor de la tarea y la
// versión de su ficha; y en el ensayo, sin tocar nada, la fecha elegida queda en la tarea de mentira con su línea
{
    const D = C.detallesDeMuestra();
    const pedidos = [];
    globalThis.fetch = async (url, init) => {
        pedidos.push({ url, metodo: init?.method ?? 'GET', cuerpo: init?.body ? JSON.parse(init.body) : undefined });
        const r = url === '/api/objetos/tarea:T70/acciones/ficha' ? { status: 200, json: { direccion: 'tarea:T70', accion: 'ficha', resultado: { tipo: 'comando', hecho: 'editar' } } } : { status: 404, json: { detail: 'no' } };
        return { ok: r.status < 400, status: r.status, json: async () => r.json };
    };
    globalThis.document.body ??= { dataset: { avisos: 'ninguno' } };
    const e = { ...M.decision, campos: { ...M.decision.campos, proveedor: 'propio', ficha_tarea: C.fichaDeMuestra({ ...D['tarea:T70'].tarea, version: 'v7' }) } };
    const r = await C.HACER.accionTarea(e, 8);
    assert.deepEqual(r, { ok: true, dice: 'marcar con estrella' });
    assert.deepEqual(pedidos.at(-1), { url: '/api/objetos/tarea:T70/acciones/ficha', metodo: 'POST',
        cuerpo: { params: { proveedor: 'propio', accion: 8, texto: '' }, version: 'v7' } },
        'la acción de su ficha, por su número, con su proveedor y la versión que se miraba');
    assert.deepEqual(await C.HACER.accionTarea(M.decision, 3), { ok: false, error: 'todavía no llegan las acciones de la tarea' });

    const dicho = [];
    const ensayo = C.hacerDeEnsayo({ decir: t => dicho.push(t), elegirFecha: async () => '2026-11-30', pausa: 0 });
    const n = pedidos.length;
    const mas0 = await ensayo.completar(M.decision);
    assert.equal(mas0.ficha_tarea.acciones[3].rol, 'fecha', 'el ensayo trae la ficha de mentira, para la barra');
    const leida = { ...M.decision, campos: { ...M.decision.campos, ...mas0 } };
    assert.deepEqual(await ensayo.accionTarea(leida, 3), { ok: true, dice: 'nueva fecha: 2026-11-30' });
    assert.match(dicho.at(-1), /^\(ensayo\) movería tarea:T70 al 2026-11-30.*no se hizo nada$/);
    const mas = await ensayo.completar(M.decision);
    assert.equal(mas.tarea.vence, '2026-11-30');
    assert.equal(mas.tarea.avance, M.decision.campos.avance, 'la propuesta sigue esperando: la ventana no se cierra');
    const f = C.contestable({ ...M.decision, campos: { ...M.decision.campos, ...mas } }, AHORA).ficha;
    assert.deepEqual([f.historia.at(-1).que, f.historia.at(-1).texto], ['fecha', 'vence 17-nov → 30-nov'], 'su línea: vence X → Y');
    assert.ok(f.juego.some(x => x.texto === 'vence el 30-nov'));
    assert.deepEqual(await ensayo.accionTarea(leida, 5), { ok: true, dice: '(ensayo) prioridad…' });
    assert.equal(pedidos.length, n, 'el ensayo no pide nada');
}

// 13. Contestar abierto desde un ensayo (el de Táctica, el del catálogo, `window.telar.ensayoContestar`) no sale a la API: ni
// contestar, ni releer, ni leer la tarea, ni lo del agente, ni ninguna acción de la barra de la tarea
{
    const pedidos = [];
    globalThis.fetch = async (url) => { pedidos.push(url); throw new Error(`un ensayo pidió ${url}`); };
    const confirmadas = [];
    const ensayo = C.hacerDeEnsayo({ decir: () => {}, elegirFecha: async () => '2026-11-30', pausa: 0, confirmar: async p => { confirmadas.push(p.pregunta); return true; } });
    for (const [nombre, e0] of Object.entries(M)) {
        const c0 = C.contestable(e0, AHORA);
        const mas = await ensayo.completar(e0);
        const e = mas ? { ...e0, campos: { ...e0.campos, ...mas } } : e0;
        const c = C.contestable(e, AHORA);
        const s = c.bloques[0]?.opciones[0] ? elegir(c, C.estadoInicial(c), 0, c.bloques[0].opciones[0].id) : C.estadoInicial(c);
        if (c.bloques.length) await ensayo.contestar(e, c, s);
        await ensayo.releer(e);
        await ensayo.alAgente(e, c0, ['instrucción: algo'], { lineas: 0, mensaje: false });
        ensayo.conversar(e, c);
        ensayo.ir('tarea:T1');
        for (const x of c.barra?.iconos ?? []) await ensayo.accionTarea(e, x.k);
        for (const x of c.barra?.titulo ?? []) await ensayo.accionTarea(e, x.k);
        assert.deepEqual(pedidos, [], `ensayo «${nombre}»: no pide nada`);
    }
}

// 14. lo que pide un hilo o una tarea (el resumen, el detalle, la ficha): `código`, **negrita** y enlaces. Un
// [texto](https://…) y una dirección suelta (sin el punto que cierra la frase) se abren en una pestaña nueva, sin acceso a
// esta página ni su dirección; en una opción (un botón), el texto, con la dirección en el globo; lo demás se escapa
{
    const a = (url, texto = url) => `<a class="contestar-enlace" href="${url}" target="_blank" rel="noopener noreferrer" title="${url}">${texto}</a>`;
    assert.equal(C.enLinea('mira [la propuesta](https://ejemplo.cl/p?a=1&b=2) y **ya**'),
        `mira ${a('https://ejemplo.cl/p?a=1&amp;b=2', 'la propuesta')} y <b>ya</b>`);
    assert.equal(C.enLinea('está en https://ejemplo.cl/doc.'), `está en ${a('https://ejemplo.cl/doc')}.`, 'sin el punto de la frase');
    assert.equal(C.enLinea('(ver https://ejemplo.cl/x_(y))'), `(ver ${a('https://ejemplo.cl/x_(y)')})`, 'el paréntesis que abrió adentro, sí');
    assert.equal(C.enLinea('`https://ejemplo.cl` y `x*y`'), `<code>${a('https://ejemplo.cl')}</code> y <code>x*y</code>`, 'entre comillas de código, también');
    assert.equal(C.enLinea('**[aquí](https://ejemplo.cl)**'), `<b>${a('https://ejemplo.cl', 'aquí')}</b>`, 'la negrita envuelve el enlace');
    assert.equal(C.enLinea('<b>no</b> [x](javascript:alert(1)) tarea:T1'), '&lt;b&gt;no&lt;/b&gt; [x](javascript:alert(1)) tarea:T1',
        'solo web: lo demás, texto escapado');
    assert.equal(C.enLinea('[la propuesta](https://ejemplo.cl/p) o https://otra.cl', false), '<span title="https://ejemplo.cl/p">la propuesta</span> o https://otra.cl',
        'en una opción, sin enlaces');
    assert.equal(C.parrafosEnLinea('uno\nhttps://ejemplo.cl\n\ndos'), `<p>uno ${a('https://ejemplo.cl')}</p><p>dos</p>`);
    // en la ventana: el resumen y el detalle de una tarea, y su ficha; las opciones, sin enlaces
    const e = { ...M.tarea, campos: { ...M.tarea.campos, texto: 'pide=decidir · opciones=[la A](https://ejemplo.cl/a)* | la B · ¿cuál? Detalle en https://ejemplo.cl/detalle' } };
    const c = C.contestable(e, AHORA);
    const h = C.ventanaContestar(c, C.estadoInicial(c));
    assert.ok(h.includes(a('https://ejemplo.cl/detalle')), 'lo que pide, con su enlace');
    assert.ok(!/<button[^>]*>(?:(?!<\/button>).)*<a /s.test(h), 'ningún enlace dentro de un botón');
    assert.match(h, /<span title="https:\/\/ejemplo\.cl\/a">la A<\/span>/, 'la opción, con su texto y la dirección en el globo');
}

// 15. contestar de un clic, desde una fila de una tarjeta de Táctica (web/contestar.ts, `contestarDeUnClic`): por el mismo
// camino que «Contestar» (la misma elección, el mismo `contestar`), solo lo que se contesta con una opción (una pregunta, una
// sola por vez). Antes pregunta lo que sale al mundo o corre algo sin mirarlo (enviar lo que
// dejó hecho, una opción que corre una acción o no se deshace, con el foco en cancelar); lo demás va directo. Si dice que no, no se
// manda nada; si no salió, lo dice; si ya no espera, también (y sale de la vista)
{
    assert.equal(C.unClic(C.contestable(M.decide, AHORA)), true);
    assert.equal(C.unClic(C.contestable(M.aprobar, AHORA)), true);
    const enVivo = { ...M.permiso, clase: 'pregunta', campos: { ...M.permiso.campos, pregunta: true, pide: 'x',
        preguntas: [{ pregunta: '¿a?', varias: true, opciones: [{ etiqueta: 'uno' }] }] } };
    assert.equal(C.unClic(C.contestable(enVivo, AHORA)), false, 'una de varias: se elige en la ventana');
    const s = (c, id) => elegir(c, C.estadoInicial(c), 0, id);
    // lo que pregunta antes, por opción
    const ap = C.contestable(M.aprobar, AHORA);
    const [enviar] = C.deUnClic(ap, s(ap, C.APROBAR.enviar));
    assert.deepEqual([enviar.pregunta, enviar.boton], ['¿Lo envías como está?', 'Enviar'], 'enviar: se mira antes');
    assert.deepEqual(C.deUnClic(ap, s(ap, C.AHORA_NO)), [], '«ahora no»: no destruye ni sale al mundo, directo (se deshace con «volver a táctica»)');
    const de = C.contestable(M.decide, AHORA), deAntes = C.contestable(M['decide-antes'], AHORA);
    assert.deepEqual(C.deUnClic(de, s(de, 'pagina')), [], 'una opción que se puede deshacer: directo');
    const [firme] = C.deUnClic(de, s(de, 'boletin'));
    assert.deepEqual([firme.boton, firme.detalle], ['Responder', 'No se deshace.'], 'lo irreversible: se mira antes');
    const [corre] = C.deUnClic(deAntes, s(deAntes, 'no'));
    assert.deepEqual([corre.boton, corre.detalle], ['Responder', 'Además de contestar, corre «tarea:T1 completar».']);
    const ta = C.contestable(M.tarea, AHORA);
    assert.deepEqual(C.deUnClic(ta, s(ta, 'cerrar')), [], 'cerrar como propone: directo (se reabre)');
    // el camino: pregunta, se marca «enviando» y contesta con esa opción elegida, como la ventana
    const pedidos = [];
    globalThis.fetch = async (url) => { pedidos.push(url); throw new Error(`un ensayo pidió ${url}`); };
    const preguntas = [];
    let responde = true;
    const ensayo = C.hacerDeEnsayo({ decir: () => {}, pausa: 0, confirmar: async p => { preguntas.push(p.pregunta); return responde; } });
    let enviando = 0;
    const r = await C.contestarDeUnClic(M.aprobar, C.APROBAR.enviar, ensayo, AHORA, () => enviando++);
    assert.deepEqual([r.ok, enviando, preguntas], [true, 1, ['¿Lo envías como está?']]);
    assert.match(r.dice, new RegExp(`contestaría ${M.aprobar.direccion} con ${C.APROBAR.enviar}`));
    responde = false;
    assert.equal(await C.contestarDeUnClic(M.aprobar, C.APROBAR.enviar, ensayo, AHORA, () => enviando++), undefined, 'dijo que no: nada');
    assert.equal(enviando, 1, 'ni se marca enviando');
    const directo = await C.contestarDeUnClic(M.decide, 'pagina', ensayo, AHORA);
    assert.deepEqual([directo.ok, preguntas.length], [true, 2], 'sin preguntar');
    const ahoraNo = await C.contestarDeUnClic(M.aprobar, C.AHORA_NO, ensayo, AHORA, () => enviando++);
    assert.deepEqual([ahoraNo.ok, preguntas.length, enviando], [true, 2, 2], '«ahora no», sin preguntar');
    assert.match(ahoraNo.dice, /^\(ensayo\) la dejaría para después/);
    assert.deepEqual(pedidos, [], 'el ensayo no pide nada');
    // lo que no salió, y lo que ya no espera
    const falla = { ...ensayo, contestar: async () => ({ ok: false, error: 'sin bus' }) };
    assert.deepEqual(await C.contestarDeUnClic(M.decide, 'pagina', falla, AHORA), { ok: false, error: 'sin bus' });
    const fuera = { ...ensayo, contestar: async () => ({ ok: false, error: 'cambió', cambio: true }), releer: async () => null };
    const sf = await C.contestarDeUnClic(M.decide, 'pagina', fuera, AHORA);
    assert.deepEqual([sf.ok, sf.fuera], [false, true]);
    assert.match(sf.error, /^ya no te espera: .* No se mandó nada$/);
}

// 16. lo escrito en el campo de una tarjeta de Táctica (web/contestar.ts, `contestarConTexto`): por el camino del texto libre
// de «Contestar» (su bloque con «Otra cosa…» abierto y eso escrito), sin preguntar nada; de verdad, a la acción `responder`
// de la tarea con su versión (de aprobar, tal cual: sin «editar: »; de una pregunta del módulo, `texto`). Lo que no se contesta así
// (sin otra respuesta) abre la ventana; si no salió, lo dice; si ya no espera, también
{
    const pedidos = [];
    globalThis.fetch = async (url, o) => { pedidos.push([url, o.method, JSON.parse(o.body)]); return { ok: true, status: 200, json: async () => ({ objeto: null }) }; };
    let enviando = 0;
    const ap = { ...M.aprobar, campos: { ...M.aprobar.campos, version: 'v7' } };
    const r = await C.contestarConTexto(ap, 'que diga «hasta el 24»', C.HACER, AHORA, () => enviando++);
    assert.deepEqual([r.ok, enviando], [true, 1]);
    assert.deepEqual(pedidos, [[`/api/objetos/${ap.direccion}/contestar`, 'POST',
        { texto: 'que diga «hasta el 24»', version: 'v7' }]], 'aprobar: tal cual, con su versión');
    pedidos.length = 0;
    await C.contestarConTexto(M.decide, 'ninguna: lo decide el lunes', C.HACER, AHORA);
    assert.deepEqual(pedidos.map(x => x[2].texto), ['ninguna: lo decide el lunes'], 'una pregunta del módulo: su texto');
    // de mentira: dice qué haría, con lo escrito; sin pedir nada
    pedidos.length = 0;
    const ensayo = C.hacerDeEnsayo({ decir: () => {}, pausa: 0, confirmar: async () => { throw new Error('lo escrito no pregunta antes'); } });
    const re = await C.contestarConTexto(M.decide, 'otra cosa', ensayo, AHORA);
    assert.match(re.dice, new RegExp(`contestaría ${M.decide.direccion} con «otra cosa»`));
    assert.deepEqual(pedidos, [], 'el ensayo no pide nada');
    // lo que no salió, y lo que ya no espera
    assert.deepEqual(await C.contestarConTexto(M.decide, 'x', { ...ensayo, contestar: async () => ({ ok: false, error: 'sin bus' }) }, AHORA), { ok: false, error: 'sin bus' });
    const sf = await C.contestarConTexto(M.decide, 'x', { ...ensayo, contestar: async () => ({ ok: false, error: 'cambió', cambio: true }), releer: async () => null }, AHORA);
    assert.deepEqual([sf.ok, sf.fuera], [false, true]);
}

// 17. lo que la persona dice de cómo le plantearon una decisión (componentes/contestar.ts, FEEDBACK): una fila bajo las
// opciones, y el campo de la elegida; no contesta la decisión, pero basta para mandar; va a la acción `feedback` de la
// decisión. Solo en una decisión
{
    const c = C.contestable(M.decide, AHORA), s0 = C.estadoInicial(c);
    assert.deepEqual(C.FEEDBACK.map(f => f.que), ['no-debiste', 'falto-contexto', 'otro']);
    const con = (que, texto = '') => ({ ...s0, feedback: { que, texto } });
    assert.deepEqual([con(''), con('no-debiste'), con('falto-contexto'), con('falto-contexto', ' '), con('falto-contexto', 'el costo'), con('otro')].map(C.hayFeedback),
        [false, true, false, false, true, false], 'el no debiste vale solo; los otros piden decir qué');
    assert.deepEqual([C.hayQueMandar(c, s0), C.hayQueMandar(c, con('no-debiste')), C.listo(c, con('no-debiste'))], [false, true, false], 'se manda solo, sin contestar');
    assert.equal(C.verbo(c, con('no-debiste')), 'decírselo');
    assert.equal(C.verbo(c, elegir(c, con('no-debiste'), 0, 'pagina')), 'contestar', 'con la respuesta, el verbo de ella');
    const h = C.ventanaContestar(c, con('falto-contexto', '<b>'));
    assert.match(h, /data-feedback="falto-contexto" aria-pressed="true"/);
    assert.match(h, /<textarea class="[^"]*contestar-feedback-campo" rows="1" placeholder="qué faltó">&lt;b&gt;<\/textarea>/);
    assert.ok(!C.ventanaContestar(c, s0).includes('contestar-feedback-campo'), 'sin elegir una, sin campo');
    assert.match(C.ventanaContestar({ ...c, feedback: ['faltó contexto: el costo'] }, s0), /ya le dijiste: faltó contexto: el costo/);
    assert.ok(!C.ventanaContestar(C.contestable(M.tarea, AHORA)).includes('contestar-feedback'), 'en una tarea, no');
    const pedidos = [];
    let responde = { status: 200, json: { objeto: null, resultado: { dice: 'anotado', nota: 'no quedó en el documento de criterios: x' } } };
    globalThis.fetch = async (url, o) => { pedidos.push([url, o.method, JSON.parse(o.body)]); return { ok: responde.status < 400, status: responde.status, json: async () => responde.json }; };
    const r = await C.HACER.feedback(M.decide, 'falto-contexto', 'el costo');
    assert.deepEqual(pedidos, [[`/api/objetos/${M.decide.direccion}/acciones/feedback`, 'POST', { params: { que: 'falto-contexto', texto: 'el costo' } }]]);
    assert.equal(r.ok, true);
    assert.equal(r.dice, 'anotado cómo te la planteó (no quedó en el documento de criterios: x)', 'y lo que no quedó, lo dice');
    responde = { status: 502, json: { detail: 'sin servidor' } };
    assert.deepEqual([(await C.HACER.feedback(M.decide, 'no-debiste', '')).ok], [false], 'si no quedó, lo dice');
    pedidos.length = 0;
    assert.match((await C.hacerDeEnsayo({ decir: () => {}, pausa: 0 }).feedback(M.decide, 'no-debiste', '')).dice, /^\(ensayo\) anotaría/);
    assert.deepEqual(pedidos, [], 'de mentira, nada sale');
}


// 18. «ya no aplica» (componentes/contestar.ts, RETIRO): retirar una decisión sin elegir nada, con su motivo; en la ventana,
// una fila aparte del feedback, y desde la línea (web/contestar.ts, `yaNoAplica`). Va a la acción `retirar`, sobre su versión:
// no es una respuesta. Solo una decisión de telar. Y «registrar», si la configuración dice a quién
{
    const c = C.contestable(M.decide, AHORA), s0 = C.estadoInicial(c);
    assert.deepEqual(C.RETIRO.map(x => x.nombre), ['la resolví en la conversación', 'ya no aplica', 'otro motivo…']);
    assert.deepEqual([M.decide, M.tarea, M.permiso].map(C.retirable), [true, false, false], 'solo una decisión de telar');
    assert.equal(C.contestable(M.tarea, AHORA).retirable, undefined);
    const con = (que, texto = '') => ({ ...s0, retiro: { que, texto } });
    assert.deepEqual([con(''), con('conversada'), con('no-aplica'), con('otro'), con('otro', ' la feria se corrió ')].map(C.motivoRetiro),
        ['', 'la resolví en la conversación', 'ya no aplica', '', 'la feria se corrió'], 'el otro motivo pide decirlo');
    assert.deepEqual([con(''), con('no-aplica'), con('otro'), con('otro', 'x')].map(s => C.hayQueMandar(c, s)), [false, true, false, true]);
    assert.equal(C.verbo(c, con('no-aplica')), 'retirarla');
    assert.equal(C.verbo(c, { ...con('no-aplica'), feedback: { que: 'no-debiste', texto: '' } }), 'retirarla', 'con feedback, van los dos, cada uno a lo suyo');
    const h = C.ventanaContestar(c, con('otro', '<b>x</b>'));
    assert.match(h, / sin elegir<.*data-retiro="conversada" aria-pressed="false".*data-retiro="otro" aria-pressed="true".*contestar-retiro-campo"[^>]*>&lt;b&gt;x/s);
    assert.ok(h.indexOf('data-retiro') < h.indexOf('data-feedback'), 'antes del feedback, en su propia fila');
    assert.ok(!C.ventanaContestar(C.contestable(M.tarea, AHORA)).includes('data-retiro'));
    // «registrar»: solo si la configuración dice a quién; al retirarla, no va
    assert.ok(!C.ventanaContestar(c, s0).includes('data-registrar'));
    const conR = { ...s0, registrar: { a: 'hilo:Faro', ayuda: 'si es una <regla>', si: true } };
    assert.match(C.ventanaContestar(c, conR), /contestar-pie.*contestar-registrar"><button [^>]*role="switch" aria-checked="true"[^>]*hilo:Faro[^>]*si es una &lt;regla&gt;[^>]*data-registrar="1">.*registrar<\/span><\/button><\/span>.*data-contestar="hacer"/s, 'junto a contestar, con su ayuda en el globo');
    assert.ok(!C.ventanaContestar(c, { ...conR, retiro: { que: 'no-aplica', texto: '' } }).includes('data-registrar'));

    const pedidos = [];
    globalThis.fetch = async (url, o) => { pedidos.push([url, o?.method, o?.body ? JSON.parse(o.body) : undefined]); return { ok: true, status: 200, json: async () => ({ dice: 'ok', resultado: {} }) }; };
    const v = String(M.decide.campos.version ?? '');
    await C.HACER.retirar(M.decide, 'ya no aplica');
    assert.deepEqual(pedidos.pop(), [`/api/objetos/${M.decide.direccion}/acciones/retirar`, 'POST', { params: { motivo: 'ya no aplica' }, ...v ? { version: v } : {} }]);
    await C.HACER.contestar(M.decide, c, elegir(c, conR, 0, 'pagina'));
    assert.equal(pedidos.pop()[2].registrar, true, 'con la respuesta, el pedido de registrarla');
    await C.HACER.contestar(M.decide, c, elegir(c, { ...conR, registrar: { ...conR.registrar, si: false } }, 0, 'pagina'));
    assert.ok(!('registrar' in pedidos.pop()[2]), 'sin marcarla, nunca');

    // desde la línea: el motivo, y se retira; si se cancela, nada; si no salió, lo dice; si ya no espera, también
    pedidos.length = 0;
    let enviando = 0;
    const ensayo = C.hacerDeEnsayo({ decir: () => {}, pausa: 0, motivo: async () => 'ya no aplica' });
    const r = await C.yaNoAplica(M.decide, ensayo, AHORA, () => enviando++);
    assert.deepEqual([r.ok, enviando], [true, 1]);
    assert.match(r.dice, /^\(ensayo\) retiraría .*sin elegir nada: «ya no aplica»/);
    assert.equal(await C.yaNoAplica(M.decide, { ...ensayo, motivo: async () => undefined }, AHORA, () => enviando++), undefined);
    assert.deepEqual([enviando, pedidos.length], [1, 0], 'cancelado: ni se marca, ni pide nada');
    assert.deepEqual(await C.yaNoAplica(M.decide, { ...ensayo, retirar: async () => ({ ok: false, error: 'sin red' }) }, AHORA), { ok: false, error: 'sin red' });
    const sf = await C.yaNoAplica(M.decide, { ...ensayo, retirar: async () => ({ ok: false, error: 'x', cambio: true }), releer: async () => null }, AHORA);
    assert.deepEqual([sf.ok, sf.fuera], [false, true]);
}
// 19. la ventana abierta (web/contestar.ts, `abrirContestar`), con un DOM de mentira: «Otra cosa…» siempre abierto, que se elige
// al escribir y no se pierde al elegir otra cosa ni al cerrar; lo que no se deshace, preguntado antes de mandar; el foco, que no
// se cae de la ventana al repintar; y la que ya no espera, que no deja mandar
{
    const { Window } = await import('happy-dom');
    const w = new Window({ url: 'http://localhost/' });
    for (const k of ['document', 'localStorage', 'sessionStorage', 'Event', 'KeyboardEvent', 'HTMLElement', 'HTMLDialogElement', 'HTMLDetailsElement', 'HTMLTextAreaElement', 'HTMLInputElement', 'Element', 'Node'])
        globalThis[k] = w[k];
    globalThis.window = w;
    globalThis.requestAnimationFrame ??= f => setTimeout(f);
    globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    globalThis.CSS ??= { escape: t => String(t).replace(/["\\]/g, '\\$&') };
    globalThis.getComputedStyle ??= w.getComputedStyle.bind(w);
    const dormir = ms => new Promise(r => setTimeout(r, ms));
    const abrir = async (e, cambios = {}, inicial = {}) => {
        const mandado = [], preguntas = [], di = { si: true };
        const hacer = { contestar: async (_, c, s) => { mandado.push(C.eleccion(c, s)[0]); return { ok: true, dice: 'listo' }; }, releer: async () => null, conversar() {}, ir() {},
            retirar: async (_, m) => { mandado.push({ retirada: m }); return { ok: true, dice: 'retirada' }; }, feedback: async (_, que) => { mandado.push({ feedback: que }); return { ok: true, dice: 'dicho' }; },
            registrar: async () => ({ a: 'hilo:Faro', ayuda: 'si dura' }), confirmar: async p => { preguntas.push(p.boton); return di.si; }, ...cambios };
        const fin = C.abrirContestar(e, hacer, AHORA, inicial);
        await dormir(20);
        const d = [...w.document.querySelectorAll('dialog')].at(-1);
        const q = x => d.querySelector(x);
        return { d, q, mandado, preguntas, di, fin, clic: async x => { q(x).click(); await dormir(20); },
            escribir: async (x, v) => { q(x).focus(); q(x).value = v; q(x).dispatchEvent(new w.Event('input', { bubbles: true })); await dormir(20); },
            tecla: async (x, o = {}) => { q(x).dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...o })); await dormir(20); } };
    };
    const elegido = v => [...v.d.querySelectorAll('.contestar-op.si')].map(x => x.dataset.op);

    // escribir elige; elegir una opción no lo borra; volver al campo lo elige otra vez; se manda lo que tiene la marca
    let v = await abrir(M['decide-corta']);
    assert.ok(v.q('.contestar-campo') && !v.q('.contestar-otra.si') && v.q('[data-contestar="hacer"]').disabled, 'abierto desde el principio, sin nada que mandar');
    await v.clic('[data-op="siempre"]');
    await v.escribir('.contestar-campo', 'mitad y mitad');
    assert.deepEqual([elegido(v), !!v.q('.contestar-otra.si'), v.q('[data-contestar="hacer"]').disabled], [[], true, false]);
    assert.ok(w.document.activeElement === v.q('.contestar-campo'), 'y se sigue escribiendo');
    await v.clic('[data-op="siempre"]');
    assert.deepEqual([elegido(v), !!v.q('.contestar-otra.si'), v.q('.contestar-campo').value], [['siempre'], false, 'mitad y mitad']);
    assert.ok(v.d.contains(w.document.activeElement), 'el foco sigue en la ventana');
    await v.clic('[data-retiro="no-aplica"]');
    assert.deepEqual([elegido(v), v.q('.contestar-campo').value, v.q('[data-registrar]')], [[], 'mitad y mitad', null], 'sin elegir: tampoco lo borra');
    await v.clic('.contestar-otra');
    assert.deepEqual([!!v.q('.contestar-otra.si'), v.q('[data-retiro][aria-pressed="true"]')], [true, null]);
    // cerrada sin mandar, lo escrito vuelve al abrirla
    await v.clic('[data-contestar="cancelar"]');
    await v.fin;
    assert.deepEqual(v.mandado, []);
    v = await abrir(M['decide-corta']);
    assert.equal(v.q('.contestar-campo').value, 'mitad y mitad');
    await v.clic('[data-registrar]');
    assert.equal(v.q('[data-registrar]').getAttribute('aria-checked'), 'true');
    await v.clic('[data-contestar="hacer"]');
    await v.fin;
    assert.deepEqual([v.mandado, v.preguntas], [[{ opciones: [], texto: 'mitad y mitad' }], []]);
    // abierta desde una fila con una opción: va esa, aunque haya algo escrito
    v = await abrir(M['decide-corta']);
    await v.escribir('.contestar-campo', 'algo'); await v.clic('[data-contestar="cancelar"]'); await v.fin;
    v = await abrir(M['decide-corta'], {}, { opcion: 'reciclado' });
    await v.clic('[data-contestar="hacer"]'); await v.fin;
    assert.deepEqual(v.mandado, [{ opciones: ['reciclado'], texto: '' }]);

    // lo que no se deshace: se pregunta; si dice que no, no sale nada y la ventana sigue con lo elegido
    v = await abrir(M['decide-larga']);
    await v.clic('[data-op="todas"]');
    v.di.si = false;
    await v.clic('[data-contestar="hacer"]');
    assert.deepEqual([v.preguntas, v.mandado, elegido(v)], [['Responder'], [], ['todas']]);
    v.di.si = true;
    await v.clic('[data-contestar="hacer"]'); await v.fin;
    assert.deepEqual([v.preguntas.length, v.mandado], [2, [{ opciones: ['todas'], texto: '' }]]);
    // la que se deshace, no pregunta; con ⏎ sobre la ya elegida se manda (uno sostenido, no), y sobre otra no
    v = await abrir(M['decide-larga']);
    await v.clic('[data-op="dejarlas"]');
    await v.tecla('[data-op="dejarlas"]', { repeat: true });
    await v.tecla('[data-op="todas"]');
    assert.deepEqual(v.mandado, []);
    await v.tecla('[data-op="dejarlas"]'); await v.fin;
    assert.deepEqual([v.preguntas, v.mandado], [[], [{ opciones: ['dejarlas'], texto: '' }]]);
    // el feedback solo, y con la respuesta
    v = await abrir(M['decide-larga']);
    await v.clic('[data-feedback="no-debiste"]');
    await v.clic('[data-contestar="hacer"]'); await v.fin;
    assert.deepEqual(v.mandado, [{ feedback: 'no-debiste' }]);
    // la contestaron en otro lado: lo dice, y no queda nada que mandar
    v = await abrir(M['decide-larga'], { contestar: async () => ({ ok: false, error: 'cambió', cambio: true }) });
    await v.clic('[data-op="dejarlas"]');
    await v.clic('[data-contestar="hacer"]');
    assert.match(v.d.textContent, /Ya no te espera: la contestaron en otro lado/);
    assert.deepEqual([v.q('[data-contestar="hacer"]'), v.q('.contestar-op'), v.q('.contestar-campo'), v.q('.contestar-resto'), v.q('[data-registrar]')], [null, null, null, null, null]);
    await v.clic('[data-contestar="cancelar"]'); await v.fin;

    // 20. las decisiones, una tras otra (`recorrer`): resuelta una se abre la siguiente, en su orden y dando la vuelta, y al final se
    // cierra; si falla, con solo feedback o al cancelar, no avanza; «siguiente» pasa sin contestar, y lo escrito no se pierde
    sessionStorage.clear();
    const [A, B, D] = ['a', 'b', 'c'].map(x => ({ ...M['decide-corta'], direccion: `pregunta:casa/${x}`, titulo: `¿${x}?` }));
    const cola = async (primera, lista = [A, B, D], cambios = {}, inicial = {}) => {
        const mandado = [], resueltas = [], dichos = [], fin = { si: false };
        let esperan = lista;
        const anota = que => async (e, ...x) => { mandado.push([e.titulo, que, ...x.filter(y => typeof y === 'string')]); return { ok: true, dice: que }; };
        const hacer = { contestar: anota('contestada'), retirar: anota('retirada'), feedback: anota('feedback'), releer: async () => null, conversar() {}, ir() {}, confirmar: async () => true, ...cambios };
        void C.recorrer(primera, { esperan: () => esperan, resuelta: (e, dice) => { resueltas.push([e.titulo, dice]); }, dicho: x => dichos.push(x) }, hacer, inicial).then(() => { fin.si = true; });
        await dormir(20);
        const q = x => w.document.querySelector(`dialog ${x}`);
        return { q, mandado, resueltas, dichos, fin, poner: xs => { esperan = xs; },
            ve: () => { const n = w.document.querySelectorAll('dialog').length; assert.ok(n <= 1, 'nunca dos a la vez'); return n ? [q('.ventana-titulo').textContent, q('.contestar-cola')?.textContent] : null; },
            clic: async (...xs) => { for (const x of xs) { q(x).click(); await dormir(20); } },
            escribir: async (x, v) => { q(x).value = v; q(x).dispatchEvent(new w.Event('input', { bubbles: true })); await dormir(20); },
            tecla: async (x, key) => { q(x).dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); await dormir(20); } };
    };
    const HACE = '[data-contestar="hacer"]', PASA = '[data-contestar="siguiente"]', CIERRA = '[data-contestar="cancelar"]';

    // con una opción, retirándola y con «Otra cosa…»: desde la del medio, sigue la última y vuelve a la primera
    let r = await cola(B);
    assert.deepEqual(r.ve(), ['¿b?', '2 de 3']);
    assert.match(r.q('.contestar-cola').title, /^la 2 de las 3 decisiones que te esperan, en el orden de la pestaña «decisiones»/);
    await r.clic('[data-op="siempre"]', HACE);
    assert.deepEqual(r.ve(), ['¿c?', '2 de 2'], 'la que se cerró no cuenta, aunque la lista la traiga todavía');
    assert.equal(r.q('.contestar-op.si'), null, 'la siguiente parte sin nada elegido');
    await r.clic('[data-retiro="no-aplica"]', HACE);
    assert.deepEqual(r.ve(), ['¿a?', '1 de 1']);
    assert.equal(r.q(PASA), null, 'es la única: no hay a cuál pasar');
    await r.escribir('.contestar-campo', 'otra'); await r.clic(HACE);
    assert.deepEqual([r.ve(), r.fin.si], [null, true], 'no queda ninguna: se cierra');
    assert.deepEqual(r.mandado, [['¿b?', 'contestada'], ['¿c?', 'retirada', 'ya no aplica'], ['¿a?', 'contestada']]);
    assert.deepEqual(r.resueltas.map(x => x[0]), ['¿b?', '¿c?', '¿a?']);

    // si no sale, se queda con el error; cancelar termina
    r = await cola(A, [A, B, D], { contestar: async () => ({ ok: false, error: 'sin red' }) });
    await r.clic('[data-op="siempre"]', HACE);
    assert.deepEqual(r.ve(), ['¿a?', '1 de 3']);
    assert.match(r.q('.contestar-aviso.falla').textContent, /sin red/);
    await r.clic(CIERRA);
    assert.deepEqual([r.ve(), r.fin.si, r.resueltas], [null, true, []]);
    // lo que no se deshace: si dice que no, no sale ni avanza
    const L = { ...M['decide-larga'], direccion: 'pregunta:casa/l', titulo: '¿l?' };
    r = await cola(L, [L, B], { confirmar: async () => false });
    await r.clic('[data-op="todas"]', HACE);
    assert.deepEqual([r.ve(), r.mandado], [['¿l?', '1 de 2'], []]);
    await r.clic(CIERRA);
    // solo el feedback no la resuelve; con la respuesta, sí
    r = await cola(A);
    await r.clic('[data-feedback="no-debiste"]', HACE);
    assert.deepEqual([r.ve(), r.fin.si, r.resueltas, r.dichos.length], [null, true, [], 1]);
    r = await cola(A);
    await r.clic('[data-op="siempre"]', '[data-feedback="no-debiste"]', HACE);
    assert.deepEqual([r.ve(), r.mandado.map(x => x[1])], [['¿b?', '1 de 2'], ['contestada', 'feedback']]);
    // la siguiente es la de ahora: una que se fue en el intertanto no se abre
    r.poner([A, D]);
    await r.clic('[data-op="siempre"]', HACE);
    assert.deepEqual(r.ve(), ['¿c?', '1 de 1']);
    await r.clic(CIERRA);
    // la contestaron en otro lado: lo dice, y al pasar no vuelve
    r = await cola(A, [A, B], { contestar: async () => ({ ok: false, error: 'cambió', cambio: true }) });
    await r.clic('[data-op="siempre"]', HACE);
    assert.equal(r.ve()[0], '¿a?');
    await r.clic(PASA);
    assert.deepEqual([r.ve(), r.resueltas], [['¿b?', '1 de 1'], [['¿a?', '']]]);
    await r.clic(CIERRA);

    // «siguiente», con el mouse o con su tecla (en un campo, la letra es del campo): no manda nada, y da la vuelta
    r = await cola(A);
    await r.escribir('.contestar-campo', 'a medias');
    await r.tecla('.contestar-campo', 's');
    assert.equal(r.ve()[0], '¿a?');
    await r.clic('[data-feedback="falto-contexto"]');
    await r.escribir('.contestar-feedback-campo', 'el monto');
    await r.clic(PASA);
    assert.deepEqual(r.ve(), ['¿b?', '2 de 3']);
    assert.equal(r.q('.contestar-campo').value, '', 'lo escrito es de cada una');
    await r.clic('[data-retiro="otro"]');
    await r.escribir('.contestar-retiro-campo', 'cambió el plan');
    await r.tecla('.ventana', 's');
    assert.deepEqual(r.ve(), ['¿c?', '3 de 3']);
    await r.tecla('.ventana', 's');
    assert.deepEqual([r.ve(), r.mandado], [['¿a?', '1 de 3'], []]);
    assert.deepEqual([r.q('.contestar-campo').value, r.q('.contestar-feedback-campo').value], ['a medias', 'el monto'], 'lo escrito sigue ahí');
    await r.clic(HACE);
    assert.deepEqual(r.mandado, [['¿a?', 'contestada'], ['¿a?', 'feedback', 'falto-contexto', 'el monto']]);
    assert.deepEqual([r.ve(), r.q('.contestar-retiro-campo').value], [['¿b?', '1 de 2'], 'cambió el plan']);
    await r.clic(HACE, CIERRA);
    assert.deepEqual(r.mandado.at(-1), ['¿b?', 'retirada', 'cambió el plan']);
    assert.deepEqual(Object.keys(sessionStorage).filter(k => /casa\/[ab]/.test(k)), [], 'mandado, no queda guardado');
    // abierta con una opción desde su fila, el motivo guardado no la pisa
    r = await cola(A); await r.clic('[data-retiro="otro"]'); await r.escribir('.contestar-retiro-campo', 'x'); await r.clic(CIERRA);
    r = await cola(A, [A], {}, { opcion: 'siempre' });
    assert.ok(r.q('[data-op="siempre"].si') && !r.q('[data-retiro][aria-pressed="true"]'));
    await r.clic(CIERRA);

    // una tarea que espera, y una decisión fuera de la cola: sin marca ni «siguiente»
    r = await cola(M.tarea, []);
    assert.deepEqual([r.ve()[1], r.q(PASA)], [undefined, null]);
    await r.clic(CIERRA);

    // 21. lo que se entrega (componentes/entregable.ts): se trae al abrir y se corrige ahí mismo; guardarlo no contesta; contestar
    // con algo corregido lo guarda primero y manda la versión a la vista; si cambió por otro lado no se pisa; lo que no se edita,
    // se lee; y lo corregido sin guardar no se pierde ni sale sin que se vea
    sessionStorage.clear();
    assert.deepEqual(['archivo:casa/carta.md', 'archivo:casa/carta.TXT@servidor', 'archivo:casa/foto.png', 'carta:7', 'https://example.com/a.md', 'tarea:T1', 'hilo:Faro'].map(C.puedeEntregarse),
        [true, true, false, true, false, false, false]);
    const correo = M['decide-correo'], CAMPO = k => `.contestar-entrega-campo[data-material="0"][data-clave="${k}"]`;
    /** una casa de mentira: sus cartas, con su versión; lo que se le pide queda anotado */
    const casa = (cambios = {}) => {
        const cartas = structuredClone(C.entregablesDeMuestra()), pedidos = [];
        let espera = structuredClone(correo), n = 7;
        const guardar = (dir, campos) => {
            const x = cartas[dir], nueva = `carta:${++n + 10}`;
            delete cartas[dir];
            cartas[nueva] = { ...x, direccion: nueva, version: `v${n}`, campos: x.campos.map(c => ({ ...c, valor: campos[c.clave] ?? c.valor })) };
            espera = { ...espera, campos: { ...espera.campos, version: `d${n}`, material: espera.campos.material.map(m => (m.direccion === dir ? { ...m, direccion: nueva } : m)) } };
            return nueva;
        };
        const hacer = {
            entregable: async (_, m) => (cartas[m] ? { ok: true, datos: structuredClone(cartas[m]) } : { ok: false, error: 'no es material', cambio: true }),
            editar: async (e, m, campos, version) => {
                pedidos.push({ editar: m, campos, version, decision: e.campos.version });
                if (!cartas[m] || cartas[m].version !== version || e.campos.version !== espera.campos.version) return { ok: false, error: 'cambió', cambio: true };
                const nueva = guardar(m, campos);
                return { ok: true, datos: { material: { direccion: nueva, version: cartas[nueva].version }, version: espera.campos.version, dice: 'guardado' } };
            },
            contestar: async (e, c, s) => { pedidos.push({ contestar: C.eleccion(c, s)[0].opciones[0], vistos: C.vistos(s.entregas), decision: e.campos.version }); return { ok: true, dice: 'listo' }; },
            releer: async () => structuredClone(espera), ...cambios };
        return { hacer, pedidos, cartas, guardar };
    };

    // se ve al abrir, en su sección; el que solo se lee, plegado y con su porqué
    let k = casa();
    v = await abrir(correo, k.hacer);
    assert.deepEqual([...v.d.querySelectorAll('.contestar-seccion')].map(x => x.getAttribute('aria-label')), ['qué se decide', 'lo que se entrega', 'las opciones', 'sin elegir, y cómo te la planteó']);
    assert.deepEqual([v.q(CAMPO('para')).value, v.q(CAMPO('cuerpo')).value.split('\n')[0]], ['pedidos@example.com', 'Hola:']);
    assert.deepEqual([...v.d.querySelectorAll('.contestar-entrega')].map(x => [x.open, x.querySelector('input').readOnly]), [[true, false], [false, true]]);
    assert.match(v.d.textContent, /aquí solo se lee: trae un adjunto.* · 1 adjunto · abrirlo donde vive/s);
    // corregirlo no elige nada ni repinta el campo; ⏎ es del texto; guardarlo no contesta
    const cuerpo = v.q(CAMPO('cuerpo'));
    await v.escribir(CAMPO('cuerpo'), 'Hola: otra cosa.');
    assert.ok(v.q(CAMPO('cuerpo')) === cuerpo, 'el mismo campo: el cursor no salta');
    assert.match(v.q('.contestar-entrega-pie').textContent, /^sin guardar/);
    await v.tecla(CAMPO('cuerpo')); await v.tecla(CAMPO('asunto'));
    assert.deepEqual([k.pedidos, v.q('[data-contestar="hacer"]').disabled], [[], true]);
    await v.clic('[data-contestar="guardar"]');
    assert.deepEqual(k.pedidos, [{ editar: 'carta:7', campos: { cuerpo: 'Hola: otra cosa.' }, version: 'v7', decision: 'd7e8f9' }], 'solo lo corregido');
    assert.match(v.q('.contestar-entrega-pie').textContent, /^guardado/);
    assert.equal(v.q(CAMPO('cuerpo')).value, 'Hola: otra cosa.');
    // y contestar manda la versión de cada uno que estaba a la vista, sobre la decisión de ahora
    await v.clic('[data-op="enviar"]'); await v.clic('[data-contestar="hacer"]'); await v.fin;
    assert.deepEqual(k.pedidos.at(-1), { contestar: 'enviar', vistos: { 'carta:18': 'v8', 'carta:8': 'v3' }, decision: 'd8' });

    // elegir con algo corregido: la pregunta lo dice, se guarda y después se contesta; ⌘⏎ también manda desde el campo
    k = casa();
    v = await abrir(correo, { ...k.hacer, confirmar: async p => { v.preguntas.push(p.detalle); return v.di.si; } });
    await v.escribir(CAMPO('asunto'), 'Las 500 bolsas');
    await v.clic('[data-op="enviar"]');
    v.di.si = false;
    await v.clic('[data-contestar="hacer"]');
    assert.deepEqual(k.pedidos, [], 'si dice que no, ni se guarda');
    v.di.si = true;
    await v.tecla(CAMPO('asunto'), { metaKey: true }); await v.fin;
    assert.match(v.preguntas[0], /^Antes se guarda lo que corregiste\. No se deshace/);
    assert.deepEqual(k.pedidos.map(x => x.editar ?? x.contestar), ['carta:7', 'enviar']);
    assert.deepEqual([k.pedidos[1].vistos['carta:18'], Object.keys(sessionStorage).filter(x => /entregas/.test(x))], ['v8', []]);

    // si no se guarda, no se contesta, y lo escrito sigue ahí; retirarla no lo guarda
    k = casa({ editar: async () => ({ ok: false, error: 'esa dirección no es válida' }) });
    v = await abrir(correo, k.hacer);
    await v.escribir(CAMPO('para'), 'nadie');
    await v.clic('[data-op="enviar"]'); await v.clic('[data-contestar="hacer"]');
    assert.deepEqual([k.pedidos, v.q(CAMPO('para')).value], [[], 'nadie']);
    assert.match(v.q('.contestar-entrega-pie.falla').textContent, /no se guardó: esa dirección no es válida/);
    assert.match(v.q('.contestar-aviso.falla').textContent, /No se contestó/);
    await v.clic('[data-retiro="no-aplica"]'); await v.clic('[data-contestar="hacer"]'); await v.fin;
    assert.deepEqual([k.pedidos, v.mandado], [[], [{ retirada: 'ya no aplica' }]]);

    // cambió por otro lado: ni se guarda ni se contesta; se ve lo escrito, y se elige: encima, o lo de ahora
    sessionStorage.clear();
    for (const [que, queda] of [['encima', 'lo mío'], ['traer', 'lo de otro']]) {
        k = casa();
        v = await abrir(correo, k.hacer);
        await v.escribir(CAMPO('asunto'), 'lo mío');
        k.guardar('carta:7', { asunto: 'lo de otro' });
        await v.clic('[data-op="enviar"]'); await v.clic('[data-contestar="hacer"]');
        assert.deepEqual([k.pedidos.length, v.q(CAMPO('asunto')).value], [1, 'lo mío']);
        assert.match(v.q('.contestar-entrega-pie.falla').textContent, /cambió por otro lado/);
        await v.clic('[data-contestar="hacer"]');
        assert.equal(k.pedidos.length, 1, 'mientras no elija, no sale');
        await v.clic(`[data-contestar="${que}"]`);
        assert.equal(v.q(CAMPO('asunto')).value, queda);
        await v.clic('[data-contestar="hacer"]'); await v.fin;
        assert.equal(k.pedidos.at(-1).contestar, 'enviar');
        assert.equal(Object.values(k.cartas).find(x => x.direccion in k.pedidos.at(-1).vistos && x.direccion !== 'carta:8').campos.find(x => x.clave === 'asunto').valor, queda);
    }

    // cerrada sin guardar, lo corregido vuelve; y un clic desde la fila abre la ventana en vez de mandar lo de antes
    k = casa();
    v = await abrir(correo, k.hacer);
    await v.escribir(CAMPO('asunto'), 'a medias'); await v.clic('[data-contestar="cancelar"]'); await v.fin;
    const deFila = C.contestarDeUnClic(correo, 'no', { ...k.hacer, conversar() {}, ir() {} }, AHORA);
    await dormir(20);
    const d2 = [...w.document.querySelectorAll('dialog')].at(-1);
    assert.deepEqual([d2.querySelector(CAMPO('asunto')).value, k.pedidos], ['a medias', []]);
    assert.match(d2.querySelector('.contestar-aviso').textContent, /no lo guardaste/);
    d2.querySelector('[data-contestar="traer"]').click(); await dormir(20);
    assert.equal(d2.querySelector(CAMPO('asunto')).value, 'Las bolsas de diciembre');
    d2.querySelector('[data-contestar="cancelar"]').click();
    assert.equal(await deFila, undefined);

    // no se pudo traer: lo dice, y se puede contestar igual (sin decir que se vio)
    k = casa({ entregable: async () => ({ ok: false, error: 'sin red' }) });
    v = await abrir(correo, k.hacer);
    assert.match(v.q('.contestar-entrega-dice.falla').textContent, /no se pudo traer \(sin red\)/);
    await v.clic('[data-op="no"]'); await v.clic('[data-contestar="hacer"]'); await v.fin;
    assert.deepEqual(k.pedidos.at(-1).vistos, {});

    // de verdad, por la API: adónde va cada cosa
    const van = [];
    globalThis.fetch = async (url, o) => { van.push([url, o?.method ?? 'GET', o?.body && JSON.parse(o.body)]); return { ok: true, status: 200, json: async () => ({ campos: [], resultado: { material: {}, version: 'x' } }) }; };
    await C.HACER.entregable(correo, 'carta:7');
    await C.HACER.editar(correo, 'carta:7', { asunto: 'x' }, 'v7');
    const cc = C.contestable(correo, AHORA);
    await C.HACER.contestar(correo, cc, { ...elegir(cc, C.estadoInicial(cc), 0, 'enviar'), entregas: C.entregasDe(cc.material).map(x => ({ ...x, datos: C.entregablesDeMuestra()[x.direccion] })) });
    assert.deepEqual(van.map(x => x[1]), ['GET', 'POST', 'POST']);
    assert.match(van[0][0], /\/decisiones\/material\?decision=pregunta%3Acasa%2F.*&material=carta%3A7$/);
    assert.deepEqual([van[1][0].split('/').at(-1), van[1][2]], ['editar', { params: { material: 'carta:7', campos: { asunto: 'x' }, version_material: 'v7' }, version: 'd7e8f9' }]);
    assert.deepEqual(van[2][2], { opcion: 'enviar', version: 'd7e8f9', vistos: { 'carta:7': 'v7', 'carta:8': 'v3' } });
}
console.log('contestar: 21 grupos de pruebas, bien');
