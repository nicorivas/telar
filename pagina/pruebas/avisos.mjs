// Prueba de la franja de avisos: el componente (src/componentes/franja.ts: el orden, lo que dice tranquila, el más grave con
// «+N», la barra plegada, la lista y el punto), el almacén de los avisos (src/web/avisos.ts: uno por clave, desde cuándo,
// lo que se va solo, lo que se calla sin conexión), las escenas del catálogo (componentes/muestras-avisos.ts) y que una
// fuente de lo que espera que falla se dice en un solo lugar (la franja: dashboard/tactica.ts la pone, y no la repite
// arriba de lo suyo). Corre
// en Node, sin página: npm run prueba:avisos
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const carpeta = mkdtempSync(path.join(tmpdir(), 'avisos-'));
const armar = async (ruta) => {
    const outfile = path.join(carpeta, `${path.basename(ruta)}.cjs`);
    await build({ entryPoints: [path.join(aqui, '..', 'src', `${ruta}.ts`)], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
    return require(outfile);
};
const F = await armar('componentes/franja');
const A = await armar('web/avisos');
const M = await armar('componentes/muestras-avisos');
const C = await armar('componentes/catalogo-avisos');

const aviso = (clave, nivel, o = {}) => ({ clave, nivel, icono: 'X', texto: `${clave}`, ...o });

// 1. el orden: de lo más grave a lo menos (sin conexión, falla, aviso, nota); a igual nivel, como llegaron
{
    const l = [aviso('n', 'nota'), aviso('a1', 'aviso'), aviso('f1', 'falla'), aviso('c', 'conexion'), aviso('f2', 'falla'), aviso('a2', 'aviso')];
    assert.deepEqual(F.ordenar(l).map(x => x.clave), ['c', 'f1', 'f2', 'a1', 'a2', 'n']);
    assert.deepEqual(F.masGrave(l), { aviso: l[3], mas: 5 });
    assert.deepEqual(F.masGrave([]), { aviso: undefined, mas: 0 });
}

// 2. la franja: tranquila, solo su texto tenue y sin clic; con avisos, el más grave en su nivel, con su ícono y «+N»
{
    const calma = F.franja({ avisos: [], calma: 'al día · 18:42', calmaAyuda: 'sin avisos' });
    assert.equal(calma, '<div class="franja calma" title="sin avisos"><span class="franja-texto">al día · 18:42</span></div>');
    assert.doesNotMatch(calma, /data-accion/, 'tranquila no se aprieta');

    const uno = F.franja({ avisos: [aviso('conexion', 'conexion', { texto: 'sin conexión con telar', cuando: 'desde las 11:32' })] });
    assert.match(uno, /^<div class="franja nivel-conexion" data-accion="franja-abrir" role="button" aria-expanded="false"/);
    assert.match(uno, /<span class="franja-icono"><span class="i">X<\/span><\/span><span class="franja-texto">sin conexión con telar<\/span><\/div>$/);
    assert.doesNotMatch(uno, /franja-mas/, 'uno solo, sin «+N»');

    const varios = F.franja({ avisos: [aviso('v', 'aviso'), aviso('f', 'falla', { texto: 'una <falla>' }), aviso('n', 'nota')] });
    assert.match(varios, /class="franja nivel-falla"/, 'la más grave manda');
    assert.match(varios, /<span class="franja-texto">una &lt;falla&gt;<\/span><span class="franja-mas">\+2<\/span>/, 'escapado, y los demás contados');
    assert.match(varios, /title="una &lt;falla&gt;\ny 2 avisos más\nclic: qué pasa y qué hacer"/);

    // plegada: solo el ícono; tranquila y plegada, vacía (el lugar queda)
    const plegada = F.franja({ avisos: [aviso('f', 'falla'), aviso('n', 'nota')], plegada: true });
    assert.match(plegada, /class="franja nivel-falla plegada"/);
    assert.doesNotMatch(plegada, /franja-texto|franja-mas/);
    assert.equal(F.franja({ avisos: [], calma: 'al día', plegada: true }), '<div class="franja calma plegada"></div>');

    // en curso (instalando): el círculo de su movimiento en vez del ícono
    assert.match(F.franja({ avisos: [aviso('version', 'aviso', { curso: 'llena' })] }), /<span class="franja-icono"><span class="circulo tam-grande mov-llena"><\/span><\/span>/);
}

// 3. la lista: abierta, debajo; cada aviso con su nivel, lo que pasa (un clic va a su lugar si tiene uno), desde cuándo,
//    sus datos en filas (sin prosa) y su pie, el de una ventana: lo que hace, adónde lleva y al último lo que lo saca
{
    const l = [aviso('pagina-nueva', 'aviso', { texto: 'página nueva', datos: [{ icono: 'R', texto: 'de <hoy>', meta: '9:05' }], acciones: [{ id: 'recargar', texto: 'recargar', icono: 'Y', ayuda: 'nada se pierde' }] }),
        aviso('fuente:calendario', 'falla', { texto: 'no se pudo leer el calendario', cuando: 'desde las 11:40', ir: '⚙ calendario' })];
    const abierta = F.franja({ avisos: l, abierta: true });
    assert.match(abierta, /class="franja nivel-falla abierta"[^>]*aria-expanded="true"/);
    const lista = abierta.slice(abierta.indexOf('<div class="franja-lista"'));
    assert.ok(lista.indexOf('fuente:calendario') < lista.indexOf('pagina-nueva'), 'de lo más grave a lo menos');
    assert.match(lista, /<a class="franja-aviso-tit" data-accion="franja-ir" data-clave="fuente:calendario" title="falla · clic: ⚙ calendario">/);
    assert.match(lista, /<span class="franja-cuando">desde las 11:40<\/span>/);
    assert.match(lista, /<div class="ventana-pie botonera"><button type="button" class="boton tono-accion" data-accion="franja-ir" data-clave="fuente:calendario"[^>]*><span class="boton-tecla boton-icono i">[^<]+<\/span><span class="boton-texto">⚙ calendario<\/span><\/button><\/div>/);
    assert.match(lista, /<div class="franja-aviso-tit" title="aviso">/, 'sin lugar adonde ir, el título no se aprieta');
    assert.match(lista, /<div class="item franja-dato" title="de &lt;hoy&gt;"><span class="item-inicio"><span class="item-ranura tono-tenue"><span class="i">R<\/span><\/span><\/span><span class="item-texto"><span class="item-titulo">de &lt;hoy&gt;<\/span><\/span><span class="item-fin"><span class="item-meta">9:05<\/span><\/span><\/div>/);
    assert.match(lista, /data-accion="franja-accion" data-valor="recargar" data-clave="pagina-nueva" title="nada se pierde"><span class="boton-tecla boton-icono i">Y<\/span><span class="boton-texto">recargar</);
    assert.doesNotMatch(lista, /qué hacer|data-tecla/, 'ni prosa, ni teclas que la lista no atiende');
    // una fila que lleva a su lugar se aprieta, y el pie no lo repite; lo que saca el aviso va al último
    const con = F.lista([aviso('k', 'falla', { ir: 'el informe', datos: [{ icono: 'S', texto: '2 sugerencias', ir: true }], acciones: [{ id: 'visto', texto: 'visto', cierra: true }] })]);
    assert.match(con, /<div class="item franja-dato" data-accion="franja-ir" data-clave="k"/);
    assert.equal(con.match(/<button/g).length, 1);
    const orden = F.lista([aviso('k', 'falla', { ir: 'ver', acciones: [{ id: 'visto', texto: 'visto', cierra: true }, { id: 'juntar', texto: 'juntar' }] })]);
    assert.deepEqual([...orden.matchAll(/boton-texto">([^<]+)</g)].map(x => x[1]), ['juntar', 'ver', 'visto']);
    assert.doesNotMatch(F.lista([aviso('k', 'nota')]), /botonera|franja-dato/, 'sin datos ni botones, solo la cabecera');
    assert.doesNotMatch(F.franja({ avisos: l }), /franja-lista/, 'cerrada, sin lista');
}

// 4. el punto, donde la franja no se ve: el color del más grave; nada sin avisos ni con solo una nota
{
    assert.equal(F.punto([]), '');
    assert.equal(F.punto([aviso('m', 'nota')]), '');
    assert.match(F.punto([aviso('m', 'nota'), aviso('c', 'conexion')]), /<span class="senal tono-peligro" title="c \(y 1 más\)"><span class="circulo tam-punto"/);
    assert.match(F.punto([aviso('f', 'falla')]), /tono-atencion/);
    assert.match(F.punto([aviso('v', 'aviso')]), /tono-acento/);
}

// 5. el almacén: uno por clave, conserva desde cuándo, avisa solo si algo cambió, y lo que se va se va
{
    let veces = 0;
    const dejar = A.alCambiar(() => { veces++; });
    A.poner({ clave: 'x', nivel: 'falla', icono: 'X', texto: 'uno', desde: 1000 });
    A.poner({ clave: 'x', nivel: 'falla', icono: 'X', texto: 'uno, otra vez' });
    assert.equal(A.de('x').desde, 1000, 'ponerlo de nuevo no cambia desde cuándo pasa');
    assert.equal(A.de('x').texto, 'uno, otra vez');
    const antes = veces;
    A.poner({ clave: 'x', nivel: 'falla', icono: 'X', texto: 'uno, otra vez' });
    assert.equal(veces, antes, 'lo mismo no avisa');
    A.quitar('x');
    assert.equal(A.hay('x'), false);
    A.quitar('x');
    assert.equal(veces, antes + 1, 'quitar lo que no está no avisa');
    dejar();
}

// 6. un grupo: los que siguen quedan (con su desde), los demás se van
{
    A.soloEstos('fuente:', [{ clave: 'fuente:a', nivel: 'falla', icono: 'X', texto: 'a', desde: 5 }, { clave: 'fuente:b', nivel: 'falla', icono: 'X', texto: 'b' }]);
    A.poner({ clave: 'otro', nivel: 'aviso', icono: 'X', texto: 'otro' });
    A.soloEstos('fuente:', [{ clave: 'fuente:a', nivel: 'falla', icono: 'X', texto: 'a de nuevo' }]);
    assert.deepEqual(A.vigentes().map(a => a.clave).sort(), ['fuente:a', 'otro']);
    assert.equal(A.de('fuente:a').desde, 5);
    A.soloEstos('fuente:', []);
    A.quitar('otro');
    assert.deepEqual(A.vigentes(), []);
}

// 7. sin conexión, lo que solo vale con ella se calla (la falla es la misma); lo oculto por el modo, también
{
    A.poner({ clave: 'terminal:faro', nivel: 'falla', icono: 'X', texto: 'se cortó', conConexion: true });
    A.poner({ clave: 'version', nivel: 'aviso', icono: 'X', texto: 'telar 0.13.1' });
    assert.deepEqual(A.vigentes().map(a => a.clave), ['terminal:faro', 'version']);
    A.poner({ clave: 'conexion', nivel: 'conexion', icono: 'X', texto: 'sin conexión con telar' });
    assert.deepEqual(A.vigentes().map(a => a.clave), ['version', 'conexion']);
    assert.deepEqual(A.vigentes(k => k === 'version').map(a => a.clave), ['conexion']);
    A.quitar('conexion');
    assert.deepEqual(A.vigentes().map(a => a.clave), ['terminal:faro', 'version'], 'reconectó: vuelve lo que se callaba');
    A.quitar('terminal:faro'); A.quitar('version');
}

// 8. lo que se dibuja: desde cuándo, dicho (hoy con la hora, otro día cuánto hace; o «hace…»), y los botones sin lo que hacen
{
    const ahora = new Date(2026, 10, 17, 11, 45).getTime();
    const hecho = [];
    const a = { clave: 'k', nivel: 'falla', icono: 'X', texto: 't', desde: new Date(2026, 10, 17, 11, 32).getTime(),
        ir: { texto: 'el hilo faro', hacer: () => hecho.push('ir') }, acciones: [{ id: 'r', texto: 'reintentar', hacer: () => hecho.push('r') }] };
    const d = A.paraDibujar(a, ahora);
    assert.equal(d.cuando, 'desde las 11:32');
    assert.equal(d.ir, 'el hilo faro');
    assert.deepEqual(d.acciones, [{ id: 'r', texto: 'reintentar' }]);
    assert.equal(A.paraDibujar({ ...a, cuando: 'hace' }, ahora).cuando, 'hace 13 min');
    assert.equal(A.paraDibujar({ ...a, cuando: 'nada' }, ahora).cuando, undefined);
    assert.equal(A.paraDibujar({ ...a, desde: ahora - 2 * 86400000 }, ahora).cuando, 'hace 2 d', 'de otro día, cuánto hace');
    A.poner(a);
    assert.equal(A.hacer('k', 'r'), true);
    assert.equal(A.hacer('k'), true);
    assert.equal(A.hacer('k', 'nada'), false);
    assert.equal(A.hacer('no-esta'), false);
    assert.deepEqual(hecho, ['r', 'ir']);
    A.quitar('k');
}

// 9. las escenas del catálogo: cada aviso con lo que necesita, una clave por aviso, y «sin conexión» solo en rojo
{
    const claves = Object.values(M.AVISOS).map(a => a.clave);
    assert.equal(new Set(claves).size, claves.length, 'una clave por aviso');
    for (const a of Object.values(M.AVISOS)) {
        assert.ok(a.icono && a.texto, `${a.clave}: ícono y texto`);
        assert.ok(!('detalle' in a) && !('hacer' in a), `${a.clave}: sin prosa`);
        for (const d of a.datos ?? []) assert.ok(d.icono && d.texto && !/[.]$/.test(d.texto), `${a.clave}: cada fila, un ícono y un dato`);
        for (const x of a.acciones ?? []) assert.ok(x.icono, `${a.clave}: «${x.texto}» con su ícono`);
        assert.ok(F.NIVELES.some(n => n.nivel === a.nivel), `${a.clave}: su nivel existe`);
    }
    assert.deepEqual(Object.values(M.AVISOS).filter(a => a.nivel === 'conexion').map(a => a.clave), ['conexion'], 'el nivel de la conexión, solo ella');
    assert.deepEqual(M.ESCENAS.map(e => e.clave), ['ninguno', 'sin-conexion', 'fuente', 'campo', 'archivo', 'tmux', 'repos', 'varios']);
    assert.equal(M.escena('no-existe').clave, 'ninguno');
    // el catálogo las arma todas, y la página entera de cada una
    assert.ok(C.filasEstados().length >= M.ESCENAS.length + 3);
    for (const e of M.ESCENAS) for (const extra of ['', 'abierta', 'plegada', 'hilo']) assert.ok(C.enLaPagina(e.clave, extra), `${e.clave}/${extra}`);
    assert.equal(C.enLaPagina('no-existe'), null);
    assert.match(C.enLaPagina('varios', 'abierta').franja, /franja-lista/);
    assert.equal(C.enLaPagina('ninguno').punto, '');
}

// 10. una fuente de lo que espera que falla, en un solo lugar: Táctica (dashboard/tactica.ts, que lo lee siempre, se vea o
//     no) la pone en la franja, y no la repite arriba de lo suyo
{
    const outfile = path.join(carpeta, 'pantallas.cjs');
    await build({ stdin: { contents: "export { PantallaTactica } from './src/vistas/dashboard/tactica'; "
        + "export * as avisos from './src/web/avisos'; export { modelo } from './src/modelo'; export { ESTADOS } from './src/componentes/muestras-tactica';", resolveDir: path.join(aqui, '..'), loader: 'ts' },
        bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
    const P = require(outfile);
    const claves = () => P.avisos.vigentes().map(a => a.clave).sort();
    const esperas = new P.PantallaTactica({ pantalla: '' }, () => []);
    esperas.avisar({ datos: { esperas: [], fallas: { correo: 'no contestó' } } });
    assert.deepEqual(claves(), ['fuente:esperas:correo']);
    assert.deepEqual(P.avisos.de('fuente:esperas:correo').datos.map(d => d.texto), ['no contestó']);
    esperas.avisar({ error: 'la API no respondió' });
    assert.deepEqual(claves(), ['fuente:esperas:correo'], 'sin respuesta de telar, lo que se sabía sigue (lo dice el aviso de la conexión)');
    esperas.avisar({ error: 'se cayó', estado: 500 });
    assert.deepEqual(claves(), ['fuente:esperas'], 'telar contestó con un error: la bandeja entera');
    esperas.avisar({ datos: { esperas: [] } });
    assert.deepEqual(claves(), [], 'se leyó entera: se va');

    // Táctica, con una fuente que falla: lo suyo, sin la línea de la falla
    const datos = P.ESTADOS[0].datos;
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ esperas: datos.esperas, fallas: { correo: 'no contestó' } }) });
    let pintado = '';
    const tablero = { panel: {}, pantalla: 'otra', teclas: new Map(), dia: () => datos.dia, planes: { planDe: () => datos.plan },
        pintar: h => { pintado = h.join(''); } };
    const tactica = new P.PantallaTactica(tablero, () => []);
    await tactica.leer();
    tactica.pintar();
    assert.match(pintado, /tac-/, 'Táctica se pintó');
    assert.doesNotMatch(pintado, /no se pudo leer|fila falla/, 'la falla no se repite en Táctica');

    // una cadena cortada, al leer lo que espera, también en la franja (aparte: /mensajes?retenidos); «reanudarla» suelta
    // los suyos en orden y, soltados, se va
    const creado = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    let retenidos = ['m-1', 'm-2'].map(id => ({ id, de: 'Ritmo', para: 'Telar', tipo: 'mensaje', texto: 'listo', creado, motivo: 'sin avance',
        corte: 'bucle', cadena: { id: 'c-1', empezo: 'Telar', n: 13 } }));
    const soltados = [];
    globalThis.fetch = async (url, o = {}) => {
        const u = String(url);
        if (u.includes('/mensajes?')) return { ok: true, status: 200, json: async () => ({ mensajes: retenidos }) };
        if (o.method === 'POST') { soltados.push(decodeURIComponent(u).match(/mensaje:(m-\d)/)[1]); retenidos = retenidos.slice(1); return { ok: true, status: 200, json: async () => ({ dice: 'soltado' }) }; }
        return { ok: true, status: 200, json: async () => ({ esperas: [] }) };
    };
    await esperas.leer();
    assert.deepEqual(claves(), [], 'sin bus no se piden');
    P.modelo.hayBus = true;
    await esperas.leer();
    assert.deepEqual(claves(), ['cadena:c-1'], 'dos retenidos de una cadena, un aviso');
    globalThis.document = { body: { dataset: { avisos: 'ninguno' } } };   // decirlo (ui.estado) mira qué se avisa
    try { await esperas.reanudar(['m-1', 'm-2']); } finally { delete globalThis.document; }
    assert.deepEqual(soltados, ['m-1', 'm-2']);
    assert.deepEqual(claves(), [], 'reanudada: se va');
    P.modelo.hayBus = false;
}

// 11. las cadenas entre hilos que un freno cortó (web/detenidos.ts): las de las últimas 24 h, un aviso por cadena, con
//     «reanudarla»; la que siguió sola, no
{
    const D = await armar('web/detenidos');
    const ahora = Date.parse('2026-11-18T15:00:00');
    const ret = (id, creado, o = {}) => ({ id, de: 'Ritmo', para: 'Telar', tipo: 'mensaje', texto: 'listo', creado, estado: 'retenido',
        motivo: '6 idas y vueltas entre «Ritmo» y «Telar» sin ningún avance', corte: 'bucle', cadena: { id: 'c-1', empezo: 'Faro', n: 13 }, ...o });
    const nada = () => {};
    assert.deepEqual(D.avisosCortadas([], nada, ahora), []);
    assert.deepEqual(D.avisosCortadas([ret('a', '2026-11-16T10:00:00')], nada, ahora), [], 'de hace días: solo en ⚙ › mensajes');
    assert.deepEqual(D.avisosCortadas([ret('a', '2026-11-18T14:40:00', { retomada: true })], nada, ahora), [], 'siguió sola');
    const fueron = [];
    const l = D.avisosCortadas([ret('a', '2026-11-18T14:40:00'), ret('v', '2026-11-18T14:45:00', { cadena: undefined, corte: undefined, de: 'Faro', motivo: 'cadena de 7' }),
        ret('b', '2026-11-18T14:50:00')], ids => fueron.push(ids), ahora);
    assert.deepEqual(l.map(a => [a.clave, a.nivel, a.texto, a.cuando, a.desde]), [
        ['cadena:c-1', 'aviso', 'cadena cortada: «Ritmo» → «Telar»', 'hace', Date.parse('2026-11-18T14:50:00')],
        ['cadena:v', 'aviso', 'cadena cortada: «Faro» → «Telar»', 'hace', Date.parse('2026-11-18T14:45:00')]]);
    assert.deepEqual(l[0].datos.map(d => d.texto), ['6 idas y vueltas entre «Ritmo» y «Telar» sin ningún avance', '2 mensajes sin entregar', 'la retoma «Faro»']);
    assert.deepEqual(l[1].datos.map(d => d.texto), ['cadena de 7', '1 mensaje sin entregar'], 'uno de un telar de antes, sin su cadena');
    assert.equal(l[0].acciones[0].texto, 'reanudarla');
    l[0].acciones[0].hacer();
    assert.deepEqual(fueron, [['a', 'b']]);
}

// 12. un hilo detenido en la pregunta de confiar en una carpeta (telar.confiar lo marca: espera, clase «confiar»): un aviso
//     por hilo, con qué pide y cómo ir; los demás que esperan (un permiso), los dormidos y los de otra máquina, no
{
    const D = await armar('web/detenidos');
    const hilo = (nombre, o = {}) => ({ id: `@${nombre}`, nombre, vivo: true, activo: false, archivado: false, vinculado: true, ruta: '',
        relativa: '', arquetipo: '', prioridad: null, atencion: 'espera', visto: null, tiempo: 0, sesiones: [],
        atencion_desde: '2026-11-18T14:30:00', espera: { clase: 'confiar', pide: 'Claude Code pregunta si confías en /w/codigo-ritmo (--add-dir) antes de arrancar' }, ...o });
    const fuimos = [];
    const l = D.avisosConfiar([
        hilo('Ritmo'),
        hilo('Permiso', { espera: { clase: 'permiso', pide: 'Claude needs your permission to use Bash' } }),
        hilo('Dormido', { vivo: false }),
        hilo('Allá', { remoto: 'servidor' }),
        hilo('Trabaja', { atencion: 'trabajando' }),
    ], h => fuimos.push(h));
    assert.deepEqual(l.map(a => a.clave), ['confiar:Ritmo']);
    const [a] = l;
    assert.deepEqual([a.nivel, a.texto, a.cuando, a.desde], ['aviso', '«Ritmo» espera que confíes en una carpeta', 'hace', Date.parse('2026-11-18T14:30:00')]);
    assert.deepEqual(a.datos.map(d => d.texto), ['/w/codigo-ritmo'], 'la carpeta, sola');
    assert.deepEqual(D.avisosConfiar([hilo('Ritmo', { espera: { clase: 'confiar', pide: 'Claude Code pregunta si confías en una carpeta antes de arrancar' } })], () => {})[0].datos, [], 'sin saber cuál, nada');
    assert.match(a.ir.ayuda, /telar no la contesta/);
    assert.equal(a.ir.texto, 'el hilo Ritmo');
    a.ir.hacer();
    assert.deepEqual(fuimos, ['Ritmo']);
    // en el almacén, con soloEstos: el que contestó se va
    A.soloEstos('confiar:', l);
    assert.ok(A.hay('confiar:Ritmo'));
    A.soloEstos('confiar:', D.avisosConfiar([hilo('Ritmo', { atencion: 'trabajando', espera: null })], () => {}));
    assert.ok(!A.hay('confiar:Ritmo'), 'contestó: se va');
}

// 13. lo que dice un archivo de aviso (`[avisos]`, web/avisos-archivos.ts): su línea, en cuidado (aviso) o en rojo (mal,
//     el nivel «problema», que no calla a los demás como la conexión), con cuándo se midió, y un clic abre el informe,
//     con la máquina delante si vive en otra; sin informe, sin adónde ir
{
    const AA = await armar('web/avisos-archivos');
    const abiertos = [];
    const a = (clave, nivel, o = {}) => ({ clave, maquina: '', nivel, linea: `${clave} no está bien`, fecha: '2026-11-18T15:30:00',
        informe: '', sugerencias: null, ...o });
    const l = AA.avisosDeArchivos([
        a('equipo', 'aviso', { informe: '/casa/.local/state/equipo/informe.md', sugerencias: 3 }),
        a('respaldo', 'mal', { maquina: 'servidor', informe: '~/respaldo/informe.md', sugerencias: 1 }),
        a('sin-informe', 'aviso'),
        a('raro', 'ok'),
        a('mudo', 'mal', { linea: '' }),
    ], r => abiertos.push(r));
    assert.deepEqual(l.map(x => [x.clave, x.nivel, x.texto]), [
        ['archivo:equipo', 'falla', 'equipo no está bien'], ['archivo:respaldo', 'problema', 'respaldo no está bien'],
        ['archivo:sin-informe', 'falla', 'sin-informe no está bien']]);
    assert.equal(l[0].desde, Date.parse('2026-11-18T15:30:00'));
    assert.equal(l[0].cuando, 'hace');
    assert.deepEqual(l.map(x => x.datos.map(d => [d.texto, !!d.ir])), [[['3 sugerencias', true]], [['1 sugerencia', true], ['servidor', false]], []], 'la fila de las sugerencias abre el informe; la máquina, si es otra');
    assert.equal(l[0].ayuda, 'equipo, medido a las 15:30');
    assert.deepEqual(AA.avisosDeArchivos([a('x', 'aviso', { informe: '/x.md' })], () => {})[0].datos.map(d => [d.texto, d.ir]), [['informe', true]], 'sin sugerencias, el informe');
    l[0].ir.hacer();
    l[1].ir.hacer();
    assert.deepEqual(abiertos, ['/casa/.local/state/equipo/informe.md', 'servidor:~/respaldo/informe.md']);
    assert.equal(l[2].ir, undefined, 'sin informe, no lleva a ninguna parte');
    // «problema» va entre la conexión y la falla, y no calla a los que necesitan a telar
    assert.deepEqual(F.NIVELES.map(n => n.nivel), ['conexion', 'problema', 'falla', 'aviso', 'nota']);
    assert.deepEqual(F.ordenar([aviso('f', 'falla'), aviso('p', 'problema'), aviso('c', 'conexion')]).map(x => x.clave), ['c', 'p', 'f']);
    A.soloEstos('archivo:', l);
    A.poner({ clave: 'terminal:x', nivel: 'falla', icono: 'X', texto: 't', conConexion: true });
    assert.ok(A.vigentes().some(x => x.clave === 'terminal:x'), 'un problema no calla lo demás');
    assert.match(F.franja({ avisos: [l[1]] }), /class="franja nivel-problema"/);
    A.soloEstos('archivo:', AA.avisosDeArchivos([], () => {}));
    A.quitar('terminal:x');
    assert.deepEqual(A.vigentes().filter(x => x.clave.startsWith('archivo:')), [], 'lo que deja de venir se va');
}

// 14. lo visto (`[avisos]`): lo que telar dice `visto` no sale; abrir el informe lo marca (con lo que se vio: su nivel y
//     sus problemas), y el ✓ de la lista también, con su globo; sin informe, solo el ✓
{
    const AA = await armar('web/avisos-archivos');
    const abiertos = [], marcados = [];
    const a = (clave, o = {}) => ({ clave, maquina: '', nivel: 'mal', linea: `${clave} al límite`, fecha: '2026-11-18T15:30:00',
        informe: `/casa/${clave}.md`, sugerencias: null, problemas: ['memoria'], visto: false, ...o });
    const l = AA.avisosDeArchivos([a('laptop'), a('visto', { visto: true }), a('sin-informe', { informe: '' })],
        r => abiertos.push(r), x => marcados.push([x.clave, x.nivel, x.problemas]));
    assert.deepEqual(l.map(x => x.clave), ['archivo:laptop', 'archivo:sin-informe'], 'lo visto no sale');
    l[0].ir.hacer();
    assert.deepEqual(abiertos, ['/casa/laptop.md']);
    assert.deepEqual(marcados, [['laptop', 'mal', ['memoria']]], 'abrir el informe lo da por visto');
    assert.deepEqual(l[1].acciones.map(x => [x.id, x.texto]), [['visto', 'visto']]);
    l[1].acciones[0].hacer();
    assert.deepEqual(marcados.at(-1), ['sin-informe', 'mal', ['memoria']], 'el ✓ también');
    // el ✓ lleva su globo hasta la lista
    A.soloEstos('archivo:', l);
    const html = F.lista(A.vigentes().map(x => A.paraDibujar(x)));
    assert.match(html, /data-valor="visto" data-clave="archivo:sin-informe"[^>]* title="dar por visto: [^"]+">/);
    assert.doesNotMatch(html, /<button[^>]*data-accion="franja-ir"/, 'el informe ya está en su fila');
    assert.ok(A.hacer('archivo:sin-informe', 'visto'), 'el botón de la franja llega al ✓');
    assert.equal(marcados.length, 3);
    A.soloEstos('archivo:', []);
}

// 14b. el de tmux (telar.ceguera), uno por máquina: la franja junta el de aquí y los de las otras, cada uno con su clave
//      (la de otra máquina lleva su nombre), y el ✓ de uno de otra le dice a telar de qué máquina es
{
    const AA = await armar('web/avisos-archivos');
    const marcados = [];
    const a = (maquina, o = {}) => ({ clave: 'tmux', maquina, nivel: 'mal', linea: `tmux · no veo ${maquina || 'laptop'} desde las 08:42`,
        fecha: '2026-12-04T08:45:00', informe: '/casa/estado/avisos/tmux.md', sugerencias: null,
        problemas: ['tmux-ciego-2026-12-04T08:42:49'], visto: false, propio: true, ...o });
    const l = AA.avisosDeArchivos([a(''), a('servidor')], () => {}, x => marcados.push(x));
    assert.deepEqual(l.map(x => [x.clave, x.nivel, x.texto]), [
        ['archivo:tmux', 'problema', 'tmux · no veo laptop desde las 08:42'],
        ['archivo:tmux@servidor', 'problema', 'tmux · no veo servidor desde las 08:42']]);
    assert.deepEqual(l.map(x => x.datos.map(d => d.texto)), [['informe'], ['informe', 'servidor']]);
    A.soloEstos('archivo:', l);
    assert.deepEqual(A.vigentes().filter(x => x.clave.startsWith('archivo:tmux')).map(x => x.clave),
        ['archivo:tmux', 'archivo:tmux@servidor'], 'los dos a la vez');
    l[1].acciones[0].hacer();
    assert.deepEqual([marcados[0].clave, marcados[0].maquina], ['tmux', 'servidor']);
    // uno declarado (`[avisos.equipo]`, `en = "servidor"`) no es propio: su clave no lleva la máquina
    assert.equal(AA.claveDe({ clave: 'equipo', maquina: 'servidor' }), 'archivo:equipo');
    A.soloEstos('archivo:', []);
}

// 15. los repositorios que no están al día (web/repos-al-dia.ts): al día, nada; solo atrás, «traer»; divergido, en el color
//     de cuidado y con el atajo que sincroniza (no «traer»); solo sin subir, el atajo; de otra máquina, con su nombre; los
//     títulos de lo que falta y de cuándo es lo último de arriba; lo que dijo el último traer, mientras arriba sea lo mismo
{
    const R = await armar('web/repos-al-dia');
    const ahora = Date.parse('2026-11-27T12:00:00');
    const c = (n, t) => ({ commit: `c${n}`, cuando: '2026-11-27T11:40:00-03:00', autor: 'Ana', titulo: t });
    const repo = (nombre, o = {}) => ({ nombre, ruta: `/casa/${nombre}`, maquina: '', rama: 'main', arriba: 'origin/main', estado: 'al-dia',
        atras: 0, sin_subir: 0, faltan: [], propios: [], arriba_cuando: '2026-11-27T11:40:00', arriba_commit: 'abc', revisado: '2026-11-27T11:58:00',
        intento: '', falla: '', ...o });
    const datos = { cada: 300, fallas: {}, sincronizar: { tecla: 'n', nombre: '⟳ sincronizar' }, repos: [
        repo('casa'),
        repo('equipo', { estado: 'atras', atras: 24, faltan: [c(1, 'fichas nuevas'), c(2, 'nombres'), c(3, 'tres'), c(4, 'cuatro'), c(5, 'cinco')] }),
        repo('notas', { estado: 'divergido', atras: 2, sin_subir: 3, faltan: [c(1, 'a'), c(2, 'b')], propios: [c(3, 'mío')] }),
        repo('obra', { estado: 'sin-subir', sin_subir: 1, propios: [c(1, 'un campo')] }),
        repo('equipo', { maquina: 'servidor', estado: 'atras', atras: 1, faltan: [c(1, 'del laptop')] }),
        repo('suelto', { estado: 'sin-arriba', arriba: '' }),
    ] };
    const traidos = [], sincronizados = [];
    const l = R.avisosDeRepos(datos, r => traidos.push(`${r.maquina}:${r.nombre}`), t => sincronizados.push(t), new Map(), new Set(), ahora);
    assert.deepEqual(l.map(x => x.texto), ['equipo: 24 atrás', 'notas: 2 atrás · 3 sin subir', 'obra: 1 sin subir', 'equipo en servidor: 1 atrás'],
        'al día y sin rama de arriba, nada');
    const [atras, divergido, subir, alla] = l;
    assert.equal(atras.clave, 'repos::equipo');
    assert.equal(atras.nivel, 'aviso');
    assert.equal(atras.cuando, 'hace');
    assert.equal(atras.desde, Date.parse('2026-11-27T11:40:00'), 'desde lo último de arriba');
    const dice = x => x.datos.map(d => [d.texto, d.meta].filter(Boolean).join(' · '));
    assert.deepEqual(dice(atras), ['fichas nuevas', 'nombres', 'tres', 'cuatro', '20 más']);
    assert.match(atras.datos[0].ayuda, /origin\/main; lo último de arriba es de hoy a las 11:40/);
    assert.deepEqual(atras.acciones.map(a => a.id), ['traer']);
    atras.acciones[0].hacer();
    alla.acciones[0].hacer();
    assert.deepEqual(traidos, [':equipo', 'servidor:equipo'], 'el de otra máquina se trae allá');
    assert.match(atras.acciones[0].ayuda, /los 24 commits/);
    assert.equal(divergido.nivel, 'falla');
    assert.deepEqual(divergido.acciones.map(a => [a.id, a.texto]), [['sincronizar', 'sincronizar']], 'divergido no se trae');
    assert.deepEqual(dice(divergido), ['a', 'b', 'mío', '2 más']);
    assert.notEqual(divergido.datos[0].icono, divergido.datos[2].icono, 'lo que falta y lo que no subió, con otro ícono');
    assert.match(divergido.acciones[0].ayuda, /«⟳ sincronizar», como en ⌘K/);
    divergido.acciones[0].hacer();
    assert.deepEqual(sincronizados, ['n'], 'el mismo atajo de su tecla');
    assert.deepEqual(subir.acciones.map(a => a.id), ['sincronizar']);
    assert.equal(alla.clave, 'repos:servidor:equipo');
    // sin atajo que sincronice: sin botón
    const sin = R.avisosDeRepos({ ...datos, sincronizar: null }, () => {}, () => {}, new Map(), new Set(), ahora);
    assert.deepEqual(sin[1].acciones, []);
    // un fetch que falló, y lo que dijo el último traer (mientras arriba siga igual); trayendo, con su círculo y sin el botón
    const malo = { ...datos, repos: [repo('equipo', { estado: 'atras', atras: 1, faltan: [c(1, 'x')], falla: 'no respondió en 20 s', revisado: '2026-11-26T09:05:00' })] };
    const intentos = new Map([['repos::equipo', { arriba: 'abc', detalle: 'no traje nada: lo que llega cambia a.md' }]]);
    const [m] = R.avisosDeRepos(malo, () => {}, () => {}, intentos, new Set(['repos::equipo']), ahora);
    assert.deepEqual(dice(m), ['x', 'no se pudo revisar arriba: no respondió en 20 s', 'al traer: no traje nada: lo que llega cambia a.md']);
    assert.match(m.datos[1].ayuda, /lo que se sabía ayer a las 09:05/);
    assert.equal(m.curso, 'gira');
    assert.deepEqual(m.acciones, []);
    const [otro] = R.avisosDeRepos({ ...malo, repos: [{ ...malo.repos[0], arriba_commit: 'def' }] }, () => {}, () => {}, intentos, new Set(), ahora);
    assert.ok(!dice(otro).some(x => /al traer/.test(x)), 'llegó otra cosa arriba: lo de antes ya no vale');
    // uno que se trae solo ([al_dia] traer): por qué no pudo y lo último que trajo
    const solo = { traido_solo: { cuando: '2026-11-27T10:15:00', llegaron: 3, desde: 'a1', hasta: 'b2' },
        intento_solo: { cuando: '2026-11-27T11:45:00', estado: 'pisaria', detalle: 'lo que llega cambia a.md', arriba: 'abc' } };
    const conSolo = { ...datos, repos: [repo('equipo', { estado: 'atras', atras: 1, faltan: [c(1, 'x')], ...solo }), repo('notas', { estado: 'divergido', atras: 1, sin_subir: 1, ...solo })] };
    const [s, sd] = R.avisosDeRepos(conSolo, () => {}, () => {}, new Map(), new Set(), ahora);
    assert.deepEqual(dice(s), ['x', 'no se trajo solo: lo que llega cambia a.md', 'solo: trajo 3 · hoy a las 10:15']);
    assert.deepEqual(s.acciones.map(a => a.id), ['traer'], 'el botón sigue');
    assert.ok(dice(sd).includes('no se juntó solo: lo que llega cambia a.md'), 'divergido, también dice por qué no');
    const junto = R.avisosDeRepos({ ...datos, repos: [repo('equipo', { estado: 'atras', atras: 1, faltan: [c(1, 'x')], traido_solo: { ...solo.traido_solo, subidos: 2 } })] }, () => {}, () => {}, new Map(), new Set(), ahora);
    assert.equal(dice(junto[0]).at(-1), 'solo: trajo 3 y subió 2 · hoy a las 10:15');
    const noSubio = R.avisosDeRepos({ ...datos, repos: [repo('equipo', { estado: 'sin-subir', sin_subir: 2, propios: [c(1, 'x')], intento_solo: { ...solo.intento_solo, estado: 'no-subio', detalle: 'arriba no quiso' } })] },
        () => {}, () => {}, new Map(), new Set(), ahora);
    assert.ok(dice(noSubio[0]).includes('no se subió solo: arriba no quiso'));
    const soloSubio = R.avisosDeRepos({ ...datos, repos: [repo('equipo', { estado: 'atras', atras: 1, faltan: [c(1, 'x')], traido_solo: { ...solo.traido_solo, llegaron: 0, subidos: 2 } })] }, () => {}, () => {}, new Map(), new Set(), ahora);
    assert.equal(dice(soloSubio[0]).at(-1), 'solo: subió 2 · hoy a las 10:15');
    // donde se miran las tareas: solo uno de esta máquina, con tareas, y muy atrás (más de 20, un día, o telar no pudo solo)
    const viejas = (...repos) => R.copiasViejas({ ...datos, repos }, new Map(), new Set(), ahora);
    const hoy = { tareas: true, arriba_cuando: '2026-11-27T11:40:00' };
    assert.deepEqual(viejas(repo('justo', { ...hoy, atras: 20 }), repo('mas', { ...hoy, atras: 21 }), repo('dia', { ...hoy, atras: 1, arriba_cuando: '2026-11-26T08:00:00' }), repo('horas', { ...hoy, atras: 1, arriba_cuando: '2026-11-26T20:00:00' }),
        repo('sin-tareas', { ...hoy, tareas: false, atras: 99 }), repo('alla', { ...hoy, atras: 99, maquina: 'servidor' }), repo('al-dia', { ...hoy, arriba_cuando: '2026-11-01T08:00:00' })).map(v => v.texto),
        ['mas está 21 commits atrás: pueden faltar tareas', 'dia está 1 commit atrás: pueden faltar tareas']);
    const [va] = viejas(repo('mas', { ...hoy, atras: 504 })), [vd] = viejas(repo('mas', { ...hoy, atras: 2, sin_subir: 1, intento_solo: { ...solo.intento_solo, estado: 'choque', detalle: 'choca con lo de aquí: a.md. No toqué nada; esto lo junta la sincronización' } }));
    assert.deepEqual([va.accion.id, va.porque, vd.accion.id, vd.accion.texto, vd.porque], ['traer', undefined, 'sincronizar', '⟳ sincronizar', 'no se juntó solo: choca con lo de aquí: a.md']);
    assert.deepEqual(R.copiasViejas({ ...datos, repos: [repo('mas', { ...hoy, atras: 504 })] }, new Map(), new Set(['repos::mas']), ahora).map(v => [v.accion, v.porque]), [[undefined, 'trayendo…']]);
    // el dashboard se relee cuando telar trajo algo entre dos lecturas, no en la primera ni por uno que recién aparece
    const trajo = cuando => ({ ...datos, repos: [repo('equipo', { traido_solo: { ...solo.traido_solo, cuando } })] });
    assert.equal(R.trajoSolo(undefined, trajo('1')), false);
    assert.equal(R.trajoSolo(trajo('1'), trajo('1')), false);
    assert.equal(R.trajoSolo(trajo('1'), trajo('2')), true);
    assert.equal(R.trajoSolo({ ...datos, repos: [repo('equipo')] }, trajo('1')), true, 'la primera vez que trae');
    assert.equal(R.trajoSolo({ ...datos, repos: [] }, trajo('1')), false);
    assert.equal(R.trajoSolo(trajo('1'), { ...datos, repos: [repo('equipo', { traido_solo: { ...solo.traido_solo, cuando: '2', llegaron: 0, subidos: 1 } })] }), false, 'solo subió: nada que releer');
    assert.equal(R.cuandoFue('2026-11-20T08:00:00', ahora), 'el 20-nov a las 08:00');
    // en la franja: con su botón y su globo
    A.soloEstos('repos:', l);
    const html = F.lista(A.vigentes().map(x => A.paraDibujar(x, ahora)));
    assert.match(html, /data-valor="traer" data-clave="repos::equipo"[^>]* title="trae los 24 commits de arriba \(git merge --ff-only\)[^"]*">/);
    assert.ok(A.hacer('repos::equipo', 'traer'));
    A.soloEstos('repos:', []);
}

console.log('avisos: 16 grupos de pruebas, bien');
