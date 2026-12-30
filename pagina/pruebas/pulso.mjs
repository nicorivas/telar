// Prueba de la línea de lo hecho y su ventana (src/componentes/pulso.ts dibuja; src/web/pulso.ts lee, muestra y marca lo
// visto): qué dice la línea (cuántas cosas sin ver, de todos los agentes, lo seco aparte, lo que falló y de quiénes), qué
// lleva la ventana (cada pasada con quién y cuándo, su resumen, lo que falló y cada cambio con su causa, enlazado a su
// dirección; la que no cambió nada, en una línea; lo que te espera y las vencidas, no), y lo que se pide a la API (con un
// fetch de mentira: nada sale): leer lo sin ver, y al cerrar, marcar visto hasta lo último que se mostró. Con un mundo puesto
// (trabajo, personal o ambos): solo lo de ese mundo y lo sin clasificar, las cuentas de lo que se ve, el resumen de las de
// antes y lo visto por mundo. Las anteriores: la línea tenue con todo visto, la ventana de un día (vistas o no, las vistas
// tenues, ‹ › y el selector de días), que leerlas no marca nada, y «volver a abrir» tras cerrar la de lo sin ver. Y lo suelto
// (`telar hecho`): mezclado con las pasadas por orden de llegada, «deshazlo» y el feedback. Y la que se lee por sus partes:
// las decisiones como están ahora, las tareas de cada clase, el barrido, lo hecho y las fuentes, sin prosa; y releer una
// decisión al contestarla.
// Y varias vistas con pasadas a la vez (cada una con su línea, su nombre y lo visto por su lado) y la de un ciclo: lo que dice su
// línea, los hallazgos y las casillas por carpeta con su enlace, lo que falló, la prueba y cada mundo.
// Corre en Node, sin página: npm run prueba:pulso
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), 'pulso-'));
const src = path.join(aqui, '..', 'src');
const entrada = path.join(dir, 'entrada.ts');
writeFileSync(entrada, [
    `export * from ${JSON.stringify(path.join(src, 'componentes', 'pulso.ts'))};`,
    `export { pasadasDeMuestra, loHechoDeMuestra, porPartesDeMuestra, diaDeMuestra, cicloDeMuestra } from ${JSON.stringify(path.join(src, 'componentes', 'muestras-pulso.ts'))};`,
    `export { lineas, deConfig, Pulso, Anteriores, HACER, pedirDeshacer, decirDe, releerDecisiones } from ${JSON.stringify(path.join(src, 'web', 'pulso.ts'))};`,
].join('\n'));
const salida = path.join(dir, 'pulso.cjs');
await build({ entryPoints: [entrada], bundle: true, platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning' });

// el fetch de mentira: anota cada pedido y responde lo que diga `responder` (por defecto, nada sin ver)
const pedidos = [];
let responder = () => ({ ok: true, total: 0, pasadas: [] });
globalThis.fetch = async (url, init = {}) => {
    const p = { url: String(url), metodo: init.method ?? 'GET', cuerpo: init.body ? JSON.parse(init.body) : undefined };
    pedidos.push(p);
    const r = responder(p);
    if (r instanceof Error) throw r;
    const [cuerpo, estado] = Array.isArray(r) ? r : [r, 200];
    return new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } });
};
const P = require(salida);

const AHORA = new Date('2026-11-18T15:20:00').getTime();
const HOY = '2026-11-18';
const M = P.pasadasDeMuestra(AHORA);
const [nueva, seca, quieta, noche] = M.pasadas;
// la línea con todo visto: tenue, y abre las anteriores
const VISTO = /^<div class="pulso-linea visto" data-accion="pulso-anteriores"/;
const texto = l => l.replace(/^.*?<span class="pulso-texto">/s, '').replace(/<[^>]+>/g, '');

// 1. cuándo: la hora de hoy, «ayer», otro día; y lo que tardó
{
    assert.equal(P.hoyLocal(AHORA), HOY);
    assert.equal(P.cuando('2026-11-18T13:00', HOY), '13:00');
    assert.equal(P.cuando('2026-11-17T23:30', HOY), 'ayer 23:30');
    assert.equal(P.cuando('2026-11-03T08:00', HOY), '3-nov 08:00');
    assert.equal(P.diaCorto('2026-11-19', HOY), 'mañana');
    assert.equal(P.tramo(nueva, HOY), '15:00–15:09');
    assert.equal(P.tramo(noche, HOY), 'ayer 23:30–00:12', 'la de anoche pasa la medianoche');
    assert.equal(P.tramo({ id: '2026-11-18T13:00' }, HOY), '13:00', 'sin término, solo cuándo empezó');
}

// 2. la línea: cuántas cosas sin ver, lo que falló y de quiénes; lo seco no se cuenta como hecho
{
    const l = P.linea({ pasadas: M.pasadas, total: M.total, cambios: M.con_cambios, nombre: 'pulso', hoy: HOY });
    assert.match(l, /^<div class="pulso-linea" data-accion="pulso-abrir" role="button" title="lo que hicieron los agentes y no has visto: 2 nuevas · 2 avanzadas · 1 cerrada · 1 borrador\n15:00 pulso: 1 nueva · 2 avanzadas · 1 cerrada · 1 borrador\n/);
    assert.match(l, /<span class="pulso-icono"><span class="i">\u{eb31}<\/span><\/span>/u, 'el ícono del pulso, en su ranura');
    assert.equal(texto(l), 'lo hecho · 6 sin ver · falló whatsapp · pulso', 'solo cambios: ni lo que te espera ni las vencidas');
    assert.doesNotMatch(l, /espera|vencida|T405/);
    assert.match(l, /<span class="pulso-falla">falló whatsapp<\/span>/, 'lo que falló, en su color');
    assert.match(l, /\n14:00 pulso \(seco\): 2 nuevas · 1 avanzada\n   Seco: habría/);
    assert.match(l, /\nclic: verlo \(al cerrar, quedan vistas\)"/);
    // solo en seco: el ícono tenue (la clase), y nada «sin ver»
    const s = P.linea({ pasadas: [seca], hoy: HOY });
    assert.match(s, /^<div class="pulso-linea seco"/);
    assert.equal(texto(s), 'lo hecho · 3 en seco · pulso');
    // con más pasadas que las que llegaron enteras (vienen hasta 40): son al menos esas
    assert.equal(texto(P.linea({ pasadas: [noche], cambios: 41, hoy: HOY })), 'lo hecho · 1+ sin ver · pulso');
    // la ayuda dice de qué día es cada una
    assert.match(P.linea({ pasadas: [noche], hoy: HOY }), /\nayer 23:30 pulso: 1 nueva\n/);
    assert.deepEqual(P.cuentas({ id: 'x', tareas: { avanzadas: [{}, {}], cerradas: [{}] } }), ['2 avanzadas', '1 cerrada']);
    assert.deepEqual(P.cuentas({ id: 'x', te_esperan: [{}] }), ['sin cambios']);
    // la que no cambió nada no cuenta; y solo con las que no cambiaron, nada
    assert.equal(texto(P.linea({ pasadas: [quieta, noche], hoy: HOY })), 'lo hecho · 1 sin ver · pulso');
    assert.equal(P.linea({ pasadas: [quieta], total: 1, hoy: HOY }), '');
    // lo que falló se dice si falló en la última que leyó: si la siguiente ya pudo, no
    assert.doesNotMatch(texto(P.linea({ pasadas: [quieta, nueva], hoy: HOY })), /falló/);
    // sin pasadas sin ver, nada
    assert.equal(P.linea({ pasadas: [], total: 0, hoy: HOY }), '');
    // lo que viene de la pasada va escapado
    assert.doesNotMatch(P.linea({ pasadas: [{ ...seca, resumen: '<b>x</b>' }], hoy: HOY }), /<b>/);
}

// 3. la ventana: las sin ver, la más nueva arriba; cada cambio con su causa; la que no cambió nada, en una línea
{
    const v = P.ventanaPulso({ pasadas: M.pasadas, total: M.total, cambios: M.con_cambios, nombre: 'pulso', visto: M.visto, hoy: HOY });
    assert.equal(v.titulo, 'lo hecho · 6 cosas · 3 en seco');
    assert.equal(v.ayuda, 'visto hasta ayer 22:00 · al cerrar, quedan vistas');
    assert.equal(v.clase, 'pulso');
    assert.match(v.pie, /data-accion="listo"/);
    const c = v.cuerpo;
    const orden = [...c.matchAll(/<span class="pulso-cuando">([^<]+)<\/span>/g)].map(m => m[1]);
    assert.deepEqual(orden, ['15:00–15:09', '14:00–14:25', '13:00–13:04', 'ayer 23:30–00:12']);
    const [s1, s2, s3, s4] = c.split('<section').slice(1);
    // ni lo que te espera, ni las vencidas sin propuesta
    assert.doesNotMatch(c, /te esperan|vencidas|T405|T566|T591|Lumbre/);
    // las fuentes, en una línea de números; la que falló, en su color, con por qué al pasar encima
    const deFuentes = s1.slice(s1.indexOf('<div class="pulso-grupo fuentes">'));
    assert.equal(deFuentes.replace(/<span class="i">.<\/span>/gu, '').replace(/<[^>]+>/g, '').replace(/ +/g, ' ').trim(),
        'fuentes correo-trabajo 6 · 4 archivados correo-personal 3 · 2 archivados falló whatsapp minutas 1');
    assert.match(deFuentes, /<span class="pulso-fuente pulso-falla" title="la sesión de WhatsApp Web se cerró">/);
    // cada cambio enlazado a su dirección y, debajo, su causa: el ícono de su fuente, por qué y su enlace
    assert.match(s1, /<div class="pulso-grupo-nombre">tareas<\/div><div class="pulso-grupo-filas"><div class="pulso-cambio con-clase"><span class="pulso-clase tono-acento" title="tarea nueva"><span class="i">[^<]*<\/span><\/span><div class="pulso-cambio-texto"><div class="pulso-fila"><a class="pulso-dir" data-direccion="tarea:T580" title="abrir tarea:T580">tarea:T580<\/a> Arcilla: retrospectiva[^<]*<\/div><div class="pulso-causa"><span class="i" title="correo-trabajo">\u{eb1c}<\/span> correo de Carla Rojas <a class="pulso-dir" data-web="https:\/\/mail.google.com\/mail\/u\/0\/#inbox\/r-580" title="https:\/\/mail.google.com\/mail\/u\/0\/#inbox\/r-580">mail.google.com<\/a><\/div>/u, 'una web, por su sitio');
    assert.match(s1, /Molino[^<]*<\/div><div class="pulso-causa"><span class="i" title="minutas">\u{eaa4}<\/span> minuta del 17-nov <a class="pulso-dir" data-direccion="archivo:trabajo\/minutas\/2026-11-17.md"/u);
    assert.match(s1, /data-direccion="tarea:T512"[^>]*>tarea:T512<\/a> el correo a Tomás[^<]*<\/div><div class="pulso-causa"><span class="i" title="persona">\u{ea67}<\/span> respuesta de Ana<\/div>/u);
    // los borradores: para quién, el asunto y su tarea; su causa sin enlace (el del borrador va en su fila)
    assert.match(s1, /hecho<\/div><div class="pulso-grupo-filas"><div class="pulso-cambio con-clase"><span class="pulso-clase tono-agente" title="borrador: falta que lo mandes"><span class="i">[^<]*<\/span><\/span><div class="pulso-cambio-texto"><div class="pulso-fila">Inés Soto · Informe: revisión de literatura <a class="pulso-dir" data-direccion="tarea:T470"[^>]*>tarea:T470<\/a><\/div><div class="pulso-causa"><span class="i" title="correo-trabajo">\u{eb1c}<\/span> correo de Inés<\/div>/u);
    // en su orden: nuevas, avanzadas y cerradas (qué es cada una lo dice su ícono), y después lo hecho y las fuentes
    assert.deepEqual([...s1.matchAll(/<span class="pulso-clase [^"]*" title="([^"]+)"/g)].map(m => m[1]),
        ['tarea nueva', 'tarea avanzada', 'tarea avanzada', 'tarea cerrada: hecha', 'borrador: falta que lo mandes']);
    assert.deepEqual([...s1.matchAll(/pulso-grupo-nombre">([^<]+)</g)].map(m => m[1]), ['tareas', 'hecho', 'fuentes']);
    // en seco: marcada; un id que todavía no es una tarea, tenue y sin enlace; uno vacío, nada; la del WhatsApp, su ícono
    assert.match(s2, /^ class="pulso-pasada seco">/);
    assert.match(s2, /<span class="pulso-cuando">14:00–14:25<\/span><span class="pulso-marca">seco<\/span>/);
    assert.match(s2, /<div class="pulso-fila">Nevada: contestarle[^<]*<\/div><div class="pulso-causa"><span class="i" title="whatsapp">\u{eac7}<\/span> WhatsApp de Dani<\/div>/u);
    assert.match(s2, /<span class="pulso-id">HABRIA tarea nueva<\/span> Arcilla/);
    assert.doesNotMatch(s2, /cerrada|borrador|pulso-falla|>hecho<|>decidir</, 'un grupo vacío no se muestra');
    // la que no cambió nada: una línea, con lo que llegó de cada fuente
    assert.equal(s3, ' class="pulso-pasada sin-cambios"><div class="pulso-cab"><span class="pulso-icono"><span class="i">\u{eb31}</span></span><span class="pulso-quien">pulso</span><span class="pulso-cuando">13:00–13:04</span><span class="pulso-sin">sin cambios</span><span class="pulso-tenue">correo-trabajo 2 · whatsapp 4</span></div></section>');
    assert.match(P.pasada({ ...quieta, fuentes: [{ fuente: 'whatsapp', llegaron: 0, archivados: 0, error: 'se cerró' }] }, HOY), /whatsapp 0<\/span><span class="pulso-falla">falló whatsapp<\/span>/);
    assert.match(s4, /<span class="pulso-marca">noche<\/span>/);
    assert.match(s4, /<span class="i" title="dictado">\u{ea67}<\/span> lo que te dictaste/u);
    // una de antes de la causa: sus cambios, sin causa; una fuente desconocida, un punto
    const sinCausa = P.pasada({ ...seca, tareas: { nuevas: [{ id: 'tarea:T1', linea: 'x' }] } }, HOY);
    assert.match(sinCausa, /<div class="pulso-cambio-texto"><div class="pulso-fila"><a [^>]*>tarea:T1<\/a> x<\/div><\/div><\/div>/);
    assert.equal(P.iconoFuente('calendario'), P.iconoFuente(''));
    // una web, como enlace aparte; lo demás que no es dirección, texto
    assert.match(P.enlace('https://mail.google.com/x'), /data-web="https:\/\/mail.google.com\/x"/);
    assert.equal(P.enlace('gmail:r-1'), '<span class="pulso-id">gmail:r-1</span>', 'un tipo que la página no conoce no es enlace');
    assert.equal(P.enlace(''), '');
    // cuando vienen menos que las que hay
    assert.match(P.ventanaPulso({ pasadas: [seca], total: 41, hoy: HOY }).ayuda, /aquí las 1 últimas anotaciones de 41/);
    assert.doesNotMatch(P.ventanaPulso({ pasadas: [{ ...seca, resumen: '<img src=x onerror=alert(1)>' }], hoy: HOY }).cuerpo, /<img/);
    assert.doesNotMatch(P.pasada({ ...seca, tareas: { nuevas: [{ id: '', linea: 'x', por: '<img src=x>' }] } }, HOY), /<img/);
}

// 4. en la página, con el fetch de mentira: leer lo sin ver y, al cerrar, marcar vistas hasta la más nueva que se mostró
{
    const dichos = [];
    const hacer = { ...P.HACER, decir: t => dichos.push(t), ofrecer() {}, ir() {}, web() {}, mundo: () => '' };
    const p = new P.Pulso(hacer, 'pulso', 'pulso');
    responder = () => M;
    assert.equal(await p.leer(), true);
    assert.deepEqual(pedidos.at(-1), { url: '/api/resultados/pulso/visto', metodo: 'GET', cuerpo: undefined });
    assert.equal(texto(p.linea(HOY)), 'lo hecho · 6 sin ver · falló whatsapp · pulso');
    assert.equal(await p.leer(), false, 'lo mismo otra vez: no cambió');

    // la ventana abierta: lo que llega mientras no cambia lo que se muestra, y al cerrarla quedan vistas hasta la 15:00
    p.abrir();
    const mas = { ...M, total: 5, con_cambios: 4, pasadas: [{ ...nueva, id: '2026-11-18T16:00', termino: '2026-11-18T16:05' }, ...M.pasadas] };
    responder = () => mas;
    assert.equal(await p.leer(), false);
    assert.equal(p.masNueva, '2026-11-18T15:00');
    responder = r => (r.metodo === 'POST' ? { ok: true, visto: { id: r.cuerpo.id, dia: HOY }, movio: true } : mas);
    assert.equal(await p.cerrada(), true);
    assert.deepEqual(pedidos.at(-1), { url: '/api/resultados/pulso/visto', metodo: 'POST', cuerpo: { id: '2026-11-18T15:00' } });
    assert.match(p.linea(HOY), /pulso-linea visto[^>]*>.*lo hecho 15:00<\/span> · visto</, 'vistas: la línea queda tenue, con la última');
    // al releer, la que llegó mientras se miraba sigue sin ver
    responder = () => ({ ...M, total: 1, con_cambios: 1, pasadas: [mas.pasadas[0]], visto: { id: '2026-11-18T15:00' } });
    await p.leer();
    assert.equal(texto(p.linea(HOY)), 'lo hecho · 5 sin ver · falló whatsapp · pulso');

    // si no se pudo marcar, se dice y la línea queda
    responder = r => (r.metodo === 'POST' ? [{ detail: 'servidor no respondió' }, 502] : M);
    assert.equal(await p.cerrada(), false);
    assert.deepEqual(dichos, ['no quedaron vistas: servidor no respondió']);
    assert.match(p.linea(HOY), /5 sin ver/);
    // allá contestó que no (la pasada ya no está): también
    responder = r => (r.metodo === 'POST' ? { ok: false, error: 'no hay una pasada 2026-11-18T16:00 en el 2026-11-18' } : M);
    assert.equal(await p.cerrada(), false);
    assert.match(dichos.at(-1), /no hay una pasada/);

    // si no se pudo leer, se sabe por qué y lo que se mostraba queda
    responder = () => new Error('se cortó');
    assert.equal(await p.leer(), false);
    assert.match(p.error, /la API no respondió: se cortó/);
    assert.match(p.linea(HOY), /5 sin ver/);
    responder = () => ({ ok: false, error: 'servidor no atiende «resultado-sin-ver»' });
    await p.leer();
    assert.equal(p.error, 'servidor no atiende «resultado-sin-ver»');
    responder = () => M;
    await p.leer();
    assert.equal(p.error, '', 'volvió: el error se va');

    // sin nada sin ver no se marca nada
    const vacio = new P.Pulso(hacer, 'pulso');
    const antes = pedidos.length;
    assert.equal(await vacio.cerrada(), true);
    assert.equal(pedidos.length, antes);
    // solo las que no cambiaron nada: no hay línea ni se abre
    responder = () => ({ ...M, total: 1, con_cambios: 0, pasadas: [quieta] });
    await vacio.leer();
    assert.equal(vacio.conCambios, false);
    assert.match(vacio.linea(HOY), VISTO, 'la que no cambió nada no abre la de las sin ver: tenue');
    // la clave va en la ruta, escapada
    const otra = new P.Pulso(hacer, 'mi pulso');
    responder = () => ({ ok: true, total: 0, pasadas: [] });
    await otra.leer();
    assert.equal(pedidos.at(-1).url, '/api/resultados/mi%20pulso/visto');
}

// 5. con un mundo puesto: solo lo de ese mundo y lo sin clasificar; las cuentas, de lo que se ve
{
    const conMundo = mundo => ({ ...P.delMundo(M, mundo), nombre: 'pulso', hoy: HOY, mundo });
    // trabajo: la de las 15:00 sin lo personal, la seca entera, la que no cambió nada; la de anoche (solo personal), ni
    // aparece ni cuenta
    const t = conMundo('trabajo');
    assert.deepEqual(t.pasadas.map(p => p.id), ['2026-11-18T15:00', '2026-11-18T14:00', '2026-11-18T13:00']);
    assert.equal(t.cambios, 2);
    assert.equal(texto(P.linea(t)), 'lo hecho · 4 sin ver · falló whatsapp · pulso', 'lo sin clasificar (whatsapp) también');
    assert.match(P.linea(t), /title="lo que hicieron los agentes y no has visto en trabajo: /);
    const vt = P.ventanaPulso(t);
    assert.equal(vt.titulo, 'lo hecho · trabajo · 4 cosas · 3 en seco');
    assert.equal(vt.ayuda, 'visto hasta ayer 22:00 · al cerrar, queda visto lo de trabajo y lo sin clasificar');
    assert.doesNotMatch(vt.cuerpo, /T588|T579|riego|vivero|correo-personal|gasfíter|dictaste/, 'nada personal');
    // los resúmenes: el de trabajo, sin su nombre (es el puesto), y no el neutro (cuenta lo de los dos: las cuentas son las
    // de la línea); el de la seca (de antes, sin `resumenes`), porque no trae nada de otro mundo
    const [t1, t2, t3] = vt.cuerpo.split('<section').slice(1);
    assert.deepEqual([...t1.matchAll(/<div class="pulso-resumen">(.*?)<\/div>/g)].map(m => m[1]),
        ['Llegó la confirmación de Arcilla para el jueves y una pregunta de Molino; dejé un borrador a Inés.']);
    assert.match(t2, /<div class="pulso-resumen">Seco: habría creado/);
    assert.match(t3, /sin cambios<\/span><span class="pulso-tenue">correo-trabajo 2 · whatsapp 4</);
    assert.doesNotMatch(P.linea(t), /riego/, 'tampoco en la ayuda de la línea');

    // personal: la de las 15:00 con lo suyo, la que no cambió nada (sin clasificar) y la de anoche; la seca, que solo
    // trajo cambios de trabajo, no
    const p = conMundo('personal');
    assert.deepEqual(p.pasadas.map(x => x.id), ['2026-11-18T15:00', '2026-11-18T13:00', '2026-11-17T23:30']);
    assert.equal(p.cambios, 2);
    assert.equal(texto(P.linea(p)), 'lo hecho · 2 sin ver · falló whatsapp · pulso');
    const vp = P.ventanaPulso(p);
    assert.doesNotMatch(vp.cuerpo, /Arcilla|Molino|T540|T580|T512|Inés|Carla|Seco: habría/, 'nada de trabajo');
    assert.match(vp.cuerpo, /data-direccion="tarea:T588"/);
    assert.match(vp.cuerpo, /Llegó la cotización del riego/);
    assert.match(vp.cuerpo, /sin cambios<\/span><span class="pulso-tenue">whatsapp 4</, 'de la que no cambió nada, lo que llegó de lo que se ve');

    // ambos: todo, y el resumen de cada mundo con su nombre en su color
    const a = { ...P.delMundo(M, ''), nombre: 'pulso', hoy: HOY, mundo: '', colores: { trabajo: 'cian', personal: 'magenta' } };
    assert.equal(a.pasadas.length, 4);
    assert.equal(a.cambios, 3);
    assert.equal(texto(P.linea(a)), 'lo hecho · 6 sin ver · falló whatsapp · pulso');
    const va = P.ventanaPulso(a);
    assert.equal(va.titulo, 'lo hecho · 6 cosas · 3 en seco');
    assert.match(va.cuerpo, /<div class="pulso-resumen">1 nueva, 2 avanzadas, 1 cerrada, 1 borrador. WhatsApp no respondió.<\/div><div class="pulso-resumen"><span class="pulso-mundo" style="--mundo-c: var\(--cian\)">trabajo<\/span> Llegó la confirmación/, 'el neutro, y después el de cada mundo');
    assert.match(va.cuerpo, /<span class="pulso-mundo" style="--mundo-c: var\(--magenta\)">personal<\/span> Llegó la cotización/);
    assert.match(P.linea(a), /title="[^"]*\n   personal: Llegó la cotización/, 'en la ayuda de la línea, con su nombre');

    // una de antes que nombra lo de los dos, sin `resumenes`: con un mundo, solo las cuentas; con ambos, el resumen. Lo que
    // te espera de otro mundo también cuenta: el resumen pudo nombrarlo
    const vieja = { id: '2026-11-18T13:00', resumen: 'Carla confirmó; Luis pidió el auto', mundos: ['trabajo', 'personal', ''], sin_ver_en: ['trabajo', ''],
        tareas: { nuevas: [{ id: 'tarea:T1', linea: 'x', mundo: 'trabajo' }] }, te_esperan: [{ id: 'tarea:T2', linea: 'y', mundo: 'personal' }] };
    assert.equal(P.paraMundo(vieja, 'trabajo').resumen, '');
    assert.equal(P.paraMundo(vieja, '').resumen, vieja.resumen);
    assert.doesNotMatch(P.pasada(P.paraMundo(vieja, 'trabajo'), HOY), /Luis/);
    // sin los mundos dichos (de un telar de antes), los saca de sus cosas
    assert.equal(P.paraMundo({ ...vieja, mundos: undefined }, 'trabajo').resumen, '');
    assert.equal(P.paraMundo({ ...vieja, mundos: undefined, te_esperan: [] }, 'trabajo').resumen, vieja.resumen);
    // lo sin clasificar que ya se vio (con otro mundo) no vuelve; lo de ese mundo sin ver, sí
    const mixta = { id: '2026-11-18T12:00', sin_ver_en: ['personal'], mundos_cambios: ['trabajo', 'personal', ''],
        tareas: { nuevas: [{ id: 'a', linea: 'a', mundo: '' }, { id: 'b', linea: 'b', mundo: 'personal' }, { id: 'c', linea: 'c', mundo: 'trabajo' }] } };
    assert.deepEqual(P.paraMundo(mixta, 'personal').tareas.nuevas.map(x => x.id), ['b']);
    assert.deepEqual(P.paraMundo(mixta, '').tareas.nuevas.map(x => x.id), ['b']);
    assert.deepEqual(P.paraMundo({ ...mixta, sin_ver_en: ['personal', ''] }, 'personal').tareas.nuevas.map(x => x.id), ['a', 'b']);
    // de un telar de antes, sin `sin_ver_en` ni mundos: se ve con cualquiera, entera
    assert.equal(P.delMundo({ ok: true, total: 1, pasadas: [{ id: 'x', resumen: 'r' }] }, 'trabajo').pasadas[0].resumen, 'r');
    // lo visto que se dice es el más nuevo: el de ambos o el del mundo puesto
    const vistos = { ...M, visto: { id: '2026-11-18T09:00' }, vistos: { trabajo: { id: '2026-11-18T12:00' } } };
    assert.equal(P.delMundo(vistos, 'trabajo').visto.id, '2026-11-18T12:00');
    assert.equal(P.delMundo(vistos, 'personal').visto.id, '2026-11-18T09:00');
}

// 6. lo visto por mundo: cerrar con trabajo marca lo de trabajo; lo personal de esas pasadas sigue hasta mirarlo con personal
{
    let mundo = 'trabajo';
    const hacer = { ...P.HACER, decir() {}, ofrecer() {}, ir() {}, web() {}, mundo: () => mundo };
    const p = new P.Pulso(hacer, 'pulso', 'pulso');
    responder = () => M;
    await p.leer();
    assert.match(texto(p.linea(HOY)), /4 sin ver · falló/);
    // se abre con trabajo y, mientras está abierta, el horario pasa a personal: se marca con trabajo, lo que se miró
    p.abrir();
    mundo = 'personal';
    assert.equal(p.ventana(HOY).titulo, 'lo hecho · trabajo · 4 cosas · 3 en seco');
    responder = r => (r.metodo === 'POST'
        ? { ok: true, visto: M.visto, vistos: { trabajo: { id: r.cuerpo.id }, '': { id: r.cuerpo.id } }, movio: true, mundo: r.cuerpo.mundo } : M);
    assert.equal(await p.cerrada(), true);
    assert.deepEqual(pedidos.at(-1), { url: '/api/resultados/pulso/visto', metodo: 'POST', cuerpo: { id: '2026-11-18T15:00', mundo: 'trabajo' } });
    // con trabajo ya no hay nada; con personal, lo personal de las 15:00 y la de anoche (la que no cambió nada ya se vio)
    mundo = 'trabajo';
    assert.match(p.linea(HOY), VISTO);
    mundo = 'personal';
    assert.deepEqual(p.vista().pasadas.map(x => x.id), ['2026-11-18T15:00', '2026-11-17T23:30']);
    assert.equal(p.vista().cambios, 2);
    assert.match(texto(p.linea(HOY)), /· 2 sin ver ·/);
    assert.deepEqual([p.datos.por_mundo, p.datos.con_cambios], [{ trabajo: 0, personal: 2 }, 2]);
    // con ambos, de esas pasadas solo lo que falta ver (lo personal), sin el resumen neutro (contaba también lo ya visto)
    mundo = '';
    const [a1] = p.ventana(HOY).cuerpo.split('<section').slice(1);
    assert.doesNotMatch(a1, /T580|T540|T512|Inés|Arcilla|1 nueva, 2 avanzadas/);
    assert.match(a1, /tarea:T588/);
    assert.match(a1, /<span class="pulso-mundo">personal<\/span> Llegó la cotización/);
    assert.equal(texto(p.linea(HOY)), 'lo hecho · 2 sin ver · falló whatsapp · pulso');
    mundo = 'personal';
    // cerrar con personal: no queda nada
    responder = r => (r.metodo === 'POST' ? { ok: true, movio: true } : M);
    assert.equal(await p.cerrada(), true);
    assert.deepEqual(pedidos.at(-1).cuerpo, { id: '2026-11-18T15:00', mundo: 'personal' });
    assert.match(p.linea(HOY), VISTO);
    assert.deepEqual([p.datos.total, p.datos.con_cambios], [0, 0]);
    // con ambos, todo: lo marca sin mundo
    mundo = '';
    await p.leer();
    assert.equal(p.vista().cambios, 3);
    responder = r => (r.metodo === 'POST' ? { ok: true, visto: { id: r.cuerpo.id }, movio: true } : M);
    assert.equal(await p.cerrada(), true);
    assert.deepEqual(pedidos.at(-1).cuerpo, { id: '2026-11-18T15:00' });
    for (mundo of ['', 'trabajo', 'personal']) assert.match(p.linea(HOY), VISTO, mundo);
    // lo que no trae nada del mundo puesto no se marca: sin nada que ver con trabajo, cerrar no pide nada
    responder = () => ({ ...M, total: 1, con_cambios: 1, por_mundo: { trabajo: 0, personal: 1 }, pasadas: [noche] });
    mundo = 'trabajo';
    await p.leer();
    assert.match(p.linea(HOY), VISTO);
    const antes = pedidos.length;
    assert.equal(await p.cerrada(), true);
    assert.equal(pedidos.length, antes);
    // al releer, un cambio solo de dónde falta ver (otra página marcó trabajo) también cuenta como cambio
    responder = () => M;
    await p.leer();
    responder = () => ({ ...M, pasadas: M.pasadas.map(x => ({ ...x, sin_ver_en: x.sin_ver_en.filter(k => k === 'personal') })) });
    assert.equal(await p.leer(), true);
    assert.match(p.linea(HOY), VISTO);
}

// 7. las anteriores: la línea tenue con todo visto, la ventana de un día (vistas o no, con los días), que abrirla no marca
// nada, y «volver a abrir» tras cerrar la de las sin ver
{
    let mundo = '';
    const ofrecidos = [];
    const hacer = { ...P.HACER, decir() {}, ofrecer: (t, b, f) => ofrecidos.push([t, b, f]), ir() {}, web() {}, mundo: () => mundo,
        colores: () => ({ trabajo: 'cian', personal: 'magenta' }) };
    const p = new P.Pulso(hacer, 'pulso', 'pulso');

    // con todo visto: la línea tenue, con la última pasada (la vista), y el clic abre las anteriores
    responder = () => ({ ok: true, total: 0, con_cambios: 0, por_mundo: {}, pasadas: [], visto: { id: '2026-11-18T13:00' }, vistos: {} });
    await p.leer();
    const l = p.linea(HOY);
    assert.match(l, VISTO);
    assert.equal(texto(l), 'lo hecho 13:00 · visto');
    assert.match(l, /title="todo visto · lo último que hicieron los agentes: 13:00\nclic: las anteriores, por día \(verlas no marca nada\)"/);
    assert.doesNotMatch(l, /pulso-abrir/);
    assert.match(P.lineaVista({ ultima: '2026-11-17T23:30', hoy: HOY, mundo: 'trabajo' }), /lo hecho ayer 23:30<\/span> · visto.*|title="todo visto en trabajo/s);
    assert.equal(P.lineaVista({ hoy: HOY }), '', 'sin ninguna pasada, nada');
    // lo visto con el mundo puesto, si es más nuevo
    responder = () => ({ ok: true, total: 0, pasadas: [], visto: { id: '2026-11-18T09:00' }, vistos: { trabajo: { id: '2026-11-18T14:00' } } });
    await p.leer();
    mundo = 'trabajo';
    assert.equal(p.ultima, '2026-11-18T14:00');
    mundo = 'personal';
    assert.equal(p.ultima, '2026-11-18T09:00');
    mundo = '';
    // con algo sin ver, la de siempre
    responder = () => M;
    await p.leer();
    assert.match(p.linea(HOY), /data-accion="pulso-abrir"/);

    // la ventana de anteriores, con dos días: hoy y ayer
    const D = P.diaDeMuestra;
    responder = r => {
        const dia = new URL(r.url, 'http://x').searchParams.get('dia') ?? '';
        if (dia === '2026-11-01') return { ok: false, error: 'no se pudo leer 2026-11-01.json' };
        return D(dia, AHORA);
    };
    const antes = pedidos.length;
    const a = new P.Anteriores(hacer, 'pulso', 'pulso');
    assert.equal(await a.ir(), true);
    assert.deepEqual(pedidos.at(-1), { url: '/api/resultados/pulso/pasadas', metodo: 'GET', cuerpo: undefined });
    assert.equal(a.dia, HOY);
    const v = a.ventana(HOY);
    assert.equal(v.titulo, 'lo hecho · anteriores');
    assert.equal(v.ayuda, '3 anotaciones · 1 sin ver · verlas no marca nada');
    assert.match(v.clase, /^pulso anteriores$/);
    const orden = [...v.cuerpo.matchAll(/<span class="pulso-cuando">([^<]+)<\/span>/g)].map(m => m[1]);
    assert.deepEqual(orden, ['15:00–15:09', '14:00–14:25', '13:00–13:04'], 'la más nueva arriba');
    const [h1, h2, h3] = v.cuerpo.split('<section').slice(1);
    assert.match(h1, /^ class="pulso-pasada">/, 'la sin ver, como siempre');
    assert.match(h2, /^ class="pulso-pasada seco vista">/, 'la vista, tenue');
    assert.match(h3, /^ class="pulso-pasada sin-cambios vista">/);
    assert.match(h2, /data-direccion="tarea:T577"/, 'dibujada como en la de las sin ver: sus cambios, enlazados');
    assert.match(h1, /<span class="pulso-mundo" style="--mundo-c: var\(--cian\)">trabajo<\/span>/);
    // los días: ‹ el de antes (ayer), el selector con los dos, › ninguno (hoy es el último)
    assert.match(v.herramientas, /<button type="button" class="pulso-dia-ir" data-pulso-dia="2026-11-17" title="el día anterior: ayer">‹<\/button>/);
    assert.match(v.herramientas, /<select class="pulso-dia" data-pulso-dia="" title="otro día"><option value="2026-11-18" selected>hoy<\/option><option value="2026-11-17">ayer<\/option><\/select>/);
    assert.match(v.herramientas, /<button type="button" class="pulso-dia-ir" disabled title="no hay el día siguiente">›<\/button>/);
    assert.equal(a.junto(-1), '2026-11-17');
    assert.equal(a.junto(1), '');
    // ayer: la de anoche, vista; ‹ ninguno, › hoy
    assert.equal(await a.ir('2026-11-17'), true);
    assert.deepEqual(pedidos.at(-1).url, '/api/resultados/pulso/pasadas?dia=2026-11-17');
    const va = a.ventana(HOY);
    assert.deepEqual([...va.cuerpo.matchAll(/<span class="pulso-cuando">([^<]+)<\/span>/g)].map(m => m[1]), ['ayer 23:30–00:12']);
    assert.match(va.cuerpo, /class="pulso-pasada vista"/);
    assert.equal(va.ayuda, '1 anotación · verlas no marca nada');
    assert.match(va.herramientas, /data-pulso-dia="2026-11-18" title="el día siguiente: hoy">›/);
    assert.equal(a.junto(1), HOY);
    assert.equal(a.junto(-1), '');
    // un día que no se pudo leer: se dice, y los días quedan
    assert.equal(await a.ir('2026-11-01'), false);
    const vf = a.ventana(HOY);
    assert.match(vf.cuerpo, /no se pudo leer 2026-11-01: no se pudo leer 2026-11-01\.json/);
    assert.match(vf.herramientas, /<option value="2026-11-01" selected>1-nov<\/option><option value="2026-11-18">hoy/);
    // un día sin ninguna
    assert.match(P.ventanaAnteriores({ dia: '2026-11-02', dias: [HOY], pasadas: [], hoy: HOY }).cuerpo, /nada ese día/);
    // abrirla no marca nada: solo se leyó
    assert.ok(pedidos.slice(antes).every(r => r.metodo === 'GET' && r.url.startsWith('/api/resultados/pulso/pasadas')), 'ni un POST');

    // con un mundo: lo de ese mundo y lo sin clasificar, visto o no; la vista, según lo que se ve
    mundo = 'personal';
    const ap = new P.Anteriores(hacer, 'pulso', 'pulso');
    await ap.ir();
    mundo = 'trabajo';
    const vp = ap.ventana(HOY);
    assert.equal(vp.titulo, 'lo hecho · personal · anteriores', 'el mundo con que se abrió');
    assert.deepEqual([...vp.cuerpo.matchAll(/<span class="pulso-cuando">([^<]+)<\/span>/g)].map(m => m[1]), ['15:00–15:09', '13:00–13:04'],
        'la seca, solo de trabajo, no');
    assert.doesNotMatch(vp.cuerpo, /T580|Arcilla|Inés/);
    assert.match(vp.cuerpo, /tarea:T588/);
    assert.equal(vp.ayuda, '2 anotaciones · 1 sin ver · lo de personal y lo sin clasificar · verlas no marca nada');
    // lo ya visto con ese mundo también se ve (paraMundo sin `sin_ver_en`), tenue
    const vieja = { id: '2026-11-18T10:00', mundos_cambios: ['trabajo', 'personal'], sin_ver_en: [],
        tareas: { nuevas: [{ id: 'tarea:T1', linea: 'x', mundo: 'trabajo' }, { id: 'tarea:T2', linea: 'y', mundo: 'personal' }] } };
    const [x] = P.delDia({ ok: true, pasadas: [vieja] }, 'trabajo');
    assert.deepEqual([x.vista, x.pasada.tareas.nuevas.map(t => t.id)], [true, ['tarea:T1']]);
    assert.deepEqual(P.delDia({ ok: true, pasadas: [{ ...vieja, sin_ver_en: ['personal'] }] }, 'trabajo')[0].vista, true, 'lo que falta es de otro mundo');
    assert.deepEqual(P.delDia({ ok: true, pasadas: [{ ...vieja, sin_ver_en: ['personal'] }] }, '')[0].vista, false);
    mundo = '';

    // «volver a abrir»: al cerrar la de las sin ver, se ofrece, con lo mismo que mostró, y reabrirla no marca nada
    responder = () => M;
    await p.leer();
    p.abrir();
    responder = r => (r.metodo === 'POST' ? { ok: true, visto: { id: r.cuerpo.id }, movio: true } : M);
    assert.equal(await p.cerrada(), true);
    assert.equal(ofrecidos.length, 1);
    assert.deepEqual(ofrecidos[0].slice(0, 2), ['6 cosas · 3 en seco · vistas', 'volver a abrir']);
    assert.equal(typeof ofrecidos[0][2], 'function');
    const n = pedidos.length;
    const r = p.ventanaRecien(HOY);
    assert.equal(r.titulo, 'lo hecho · 6 cosas · 3 en seco');
    assert.equal(r.ayuda, 'ya quedaron vistas · cerrarla no cambia nada');
    assert.deepEqual([...r.cuerpo.matchAll(/<span class="pulso-cuando">([^<]+)<\/span>/g)].map(m => m[1]),
        ['15:00–15:09', '14:00–14:25', '13:00–13:04', 'ayer 23:30–00:12'], 'lo mismo que mostró');
    assert.equal(pedidos.length, n, 'ni leer ni marcar');
    assert.match(p.linea(HOY), VISTO, 'y la línea, tenue');
    // si no quedaron vistas, no se ofrece; una sola: en singular
    responder = r2 => (r2.metodo === 'POST' ? { ok: false, error: 'no' } : M);
    await p.leer();
    await p.cerrada();
    assert.equal(ofrecidos.length, 1);
    responder = r2 => (r2.metodo === 'POST' ? { ok: true, movio: true } : { ...M, total: 1, con_cambios: 1, pasadas: [noche] });
    await p.leer();
    await p.cerrada();
    assert.equal(ofrecidos.at(-1)[0], '1 cosa · vista');
}

// 8. lo suelto (`telar hecho`) con las pasadas: la línea cuenta lo de todos, la ventana dice quién, y lo visto es por llegada
{
    const L = P.loHechoDeMuestra(AHORA);
    let mundo = '';
    const hacer = { ...P.HACER, decir() {}, ofrecer() {}, ir() {}, web() {}, mundo: () => mundo };
    const p = new P.Pulso(hacer, 'pulso', 'pulso');
    responder = () => L;
    await p.leer();
    assert.equal(texto(p.linea(HOY)), 'lo hecho · 9 sin ver · falló whatsapp · Faro, pulso y 2 más');
    assert.match(p.linea(HOY), /\n15:12 Faro: Pasé el comité del jueves/);
    const v = p.ventana(HOY);
    assert.equal(v.titulo, 'lo hecho · 9 cosas · 3 en seco');
    const [s1, s2, s3, , s5] = v.cuerpo.split('<section').slice(1);
    // quién (se abre), cuándo; qué, sobre qué, por qué, y deshazlo
    assert.equal(s1, ' class="pulso-pasada suelta"><div class="pulso-cab"><span class="pulso-icono"><span class="i">\u{eb31}</span></span>'
        + '<a class="pulso-dir pulso-quien" data-direccion="hilo:Faro" title="abrir hilo:Faro">Faro</a><span class="pulso-cuando">15:12</span></div>'
        + '<div class="pulso-sueltos"><div class="pulso-cambio"><div class="pulso-fila">Pasé el comité del jueves de las 10:00 a las 11:30 ' + P.enlace('evento:comite-18-nov') + '</div>'
        + '<div class="pulso-causa"><span class="i" title="correo-trabajo">\u{eb1c}</span> correo de Inés</div>'
        + s1.slice(s1.indexOf('<div class="pulso-acciones">')));
    assert.match(s1, /<button type="button" class="boton tono-accion" data-pulso-deshacer="" data-pulso-id="2026-11-18T15:12:40.120" data-pulso-cosa="hechos\[0\]" title="se lo pide a Faro: volver el comité a las 10:00[^"]*">.*deshazlo</);
    assert.doesNotMatch(v.cuerpo, /data-pulso-feedback/, 'sin dónde guardar el feedback, sus botones no salen');
    assert.match(s2, /data-direccion="agente:secretaria"[^>]*>pulso<\/a>/, 'una pasada entera, por su nombre, aunque diga quién la corrió');
    assert.match(s2, /data-pulso-cosa="tareas.nuevas\[0\]"/, 'lo de una pasada también, si dice cómo');
    assert.equal((s2.match(/data-pulso-deshacer/g) ?? []).length, 1);
    assert.match(s3, />Vigía</);
    // a un proceso no se le puede pedir: se dice cómo
    assert.match(s5, /<span class="pulso-quien">respaldo<\/span>/);
    assert.match(s5, /<div class="pulso-acciones"><span class="pulso-tenue">se deshace así: restaurarlos de la copia mensual<\/span><\/div>/);
    // una en seco no hizo nada: sin botones; un hilo con espacios, con su dirección escapada; lo que viene, escapado
    assert.equal(P.acciones({ id: 'x', seco: true, quien: 'hilo:Faro' }, { cosa: 'hechos[0]', deshacer: 'y' }, { feedback: true }), '');
    const rara = P.pasada({ id: `${HOY}T10:00:00.000`, modo: 'suelto', quien: 'hilo:La casa <b>', hechos: [{ id: '', linea: '<b>x</b>', deshacer: '"><b>', cosa: 'hechos[0]' }] }, HOY);
    assert.match(rara, /data-direccion="hilo:La%20casa%20%3Cb%3E"/);
    assert.doesNotMatch(rara, /<b>/);

    // por mundo: lo personal, sin lo de Faro
    mundo = 'personal';
    assert.equal(texto(p.linea(HOY)), 'lo hecho · 4 sin ver · falló whatsapp · pulso, Vigía y respaldo');
    mundo = '';

    // visto hasta la suelta de las 14:40: la pasada de las 14:00 llegó antes (14:25), y queda vista; la de las 15:00 llegó después
    const hasta = P.conVisto(L, `${HOY}T14:40:05.870`);
    assert.deepEqual(hasta.pasadas.map(x => x.id.slice(11)), ['15:12:40.120', '15:00']);
    // y con una pasada que empezó antes y llegó después de lo visto, sigue sin ver
    const tarde = P.conVisto({ ...L, pasadas: [{ ...nueva, id: `${HOY}T13:00`, llego: `${HOY}T13:12:01` }, { ...L.pasadas[0], id: `${HOY}T13:05:00.000`, llego: `${HOY}T13:05:00.000` }] }, `${HOY}T13:05:00.000`);
    assert.deepEqual(tarde.pasadas.map(x => x.id.slice(11)), ['13:00']);
    // la última, por llegada: la vista de las 13:00 que llegó 13:12 gana a una suelta de las 13:05
    responder = () => ({ ok: true, total: 0, pasadas: [], visto: { id: `${HOY}T13:05:00.000`, hasta: `${HOY}T13:05:00.000` }, vistos: { trabajo: { id: `${HOY}T13:00`, hasta: `${HOY}T13:12:01` } } });
    await p.leer();
    mundo = 'trabajo';
    assert.equal(p.ultima, `${HOY}T13:00`);
    mundo = '';

    // deshazlo: a la API, y lo que pasó queda en el lugar del botón
    const [faro, , vigia] = L.pasadas;
    const dicho = x => P.acciones(x, x.hechos[0], { dichos: p.dichos }).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    responder = () => ({ id: 'm1', para: 'Faro', quien: 'hilo:Faro' });
    await P.pedirDeshacer(hacer, 'pulso', faro.id, 'hechos[0]', p.dichos);
    assert.deepEqual(pedidos.at(-1), { url: '/api/resultados/pulso/deshacer', metodo: 'POST', cuerpo: { id: faro.id, cosa: 'hechos[0]' } });
    assert.equal(dicho(faro), 'pedido a Faro');
    responder = () => ({ quien: 'hilo:Faro', sin_despertar: 'no hay sesión' });
    await P.pedirDeshacer(hacer, 'pulso', faro.id, 'hechos[0]', p.dichos);
    assert.equal(dicho(faro), 'pedido a Faro · no está abierto: le llega cuando lo retomes');
    responder = () => ({ quien: 'hilo:Faro', estado: 'retenido', motivo: 'muchos seguidos' });
    await P.pedirDeshacer(hacer, 'pulso', faro.id, 'hechos[0]', p.dichos);
    assert.equal(dicho(faro), 'no se lo entregué a Faro: muchos seguidos');
    // el hilo ya no existe: se dice, y sin botón para insistir; si telar no contestó, se puede insistir
    responder = () => [{ detail: 'el hilo «Vigía» ya no existe: no hay a quién pedírselo. Se deshace así: x' }, 404];
    await P.pedirDeshacer(hacer, 'pulso', vigia.id, 'hechos[0]', p.dichos);
    assert.match(P.acciones(vigia, vigia.hechos[0], { dichos: p.dichos }), /^<div class="pulso-acciones"><span class="pulso-falla">el hilo «Vigía» ya no existe: [^<]*<\/span><\/div>$/);
    responder = () => [{ detail: 'servidor no respondió' }, 502];
    await P.pedirDeshacer(hacer, 'pulso', vigia.id, 'hechos[0]', p.dichos);
    assert.match(dicho(vigia), /^servidor no respondió .*deshazlo$/u);

    // el feedback, si hay dónde guardarlo: un juicio, o sus palabras
    const con = P.acciones(faro, faro.hechos[0], { feedback: true });
    assert.deepEqual([...con.matchAll(/data-pulso-feedback="([^"]*)"/g)].map(m => m[1]), ['debiste-preguntar', 'no-hacia-falta', '']);
    responder = () => ({ feedback: 'debiste preguntármelo', criterios: 'archivo:criterios.md', historia: true, aviso: true });
    await P.decirDe(hacer, 'pulso', faro.id, 'hechos[0]', 'debiste-preguntar', p.dichos);
    assert.deepEqual(pedidos.at(-1), { url: '/api/resultados/pulso/feedback', metodo: 'POST', cuerpo: { id: faro.id, cosa: 'hechos[0]', juicio: 'debiste-preguntar', texto: '' } });
    assert.match(P.acciones(faro, faro.hechos[0], { feedback: true, dichos: p.dichos }), /anotado</);
    await P.decirDe({ ...hacer, escribir: async () => ' era de Ana ' }, 'pulso', faro.id, 'hechos[0]', '', p.dichos);
    assert.equal(pedidos.at(-1).cuerpo.texto, 'era de Ana');
    const antes = pedidos.length;
    await P.decirDe({ ...hacer, escribir: async () => undefined }, 'pulso', faro.id, 'hechos[0]', '', p.dichos);
    assert.equal(pedidos.length, antes, 'se arrepintió: no se manda nada');
    // si no quedó en los criterios (la raíz no declara el documento), no dice «anotado»: lo dice, con dónde sí quedó
    const nota = 'no quedó en el documento de criterios: la raíz no lo declara';
    const luego = async (r, dichos = new Map()) => { responder = () => r; await P.decirDe(hacer, 'pulso', faro.id, 'hechos[0]', 'no-hacia-falta', dichos); return P.acciones(faro, faro.hechos[0], { feedback: true, dichos }); };
    const sin = await luego({ criterios: '', historia: true, aviso: true, nota });
    assert.ok(sin.includes(`<span class="pulso-falla">no se anotó en los criterios, solo en la historia de la tarea y en un aviso a quien lo hizo · ${nota}</span>`), sin);
    assert.doesNotMatch(sin, /data-pulso-feedback/, 'insistir no lo arregla');
    assert.match(await luego({ criterios: '', historia: false, aviso: true, nota }), /no se anotó en los criterios, solo en un aviso a quien lo hizo · no quedó/);
    // quedó en los criterios y no en la tarea: anotado, con lo que faltó
    assert.match(await luego({ criterios: 'archivo:c.md', nota: 'no quedó en la historia de tarea:T84: no está' }), /pulso-tenue">anotado en los criterios · no quedó en la historia/);
    // que falle el feedback no devuelve el botón de lo que ya se pidió deshacer
    const pedido = new Map();
    responder = () => ({ quien: 'hilo:Faro' });
    await P.pedirDeshacer(hacer, 'pulso', faro.id, 'hechos[0]', pedido);
    const falla = await luego([{ detail: 'servidor no respondió' }, 502], pedido);
    assert.match(falla, /pulso-tenue">pedido a Faro<.*pulso-falla">servidor no respondió<.*data-pulso-feedback/);
    assert.doesNotMatch(falla, /data-pulso-deshacer/);
}

// 9. la que se lee por sus partes: sin prosa, en su orden; las decisiones, como están ahora, y al día al contestarlas
{
    const D = P.porPartesDeMuestra(AHORA);
    const [partes, sinNada] = D.pasadas;
    const plano = h => h.replace(/<span class="i"[^>]*>.<\/span>/gu, '').replace(/<[^>]+>/g, '|').replace(/[| \u{e000}-\u{f8ff}]+/gu, ' ').trim();
    const h = P.pasada(partes, HOY, { nombre: 'pulso' });
    assert.deepEqual([...h.matchAll(/pulso-grupo-nombre">([^<]+)</g)].map(m => m[1]), ['decidir', 'tareas', 'hecho', 'fuentes']);
    const deGrupo = n => { const i = h.indexOf(`<div class="pulso-grupo ${n}">`), j = h.indexOf('<div class="pulso-grupo ', i + 1); return h.slice(i, j < 0 ? undefined : j); };

    // decidir: primero la que espera (el clic la abre en «Contestar»), después la contestada, que se abre donde vive
    const d = deGrupo('decidir');
    assert.deepEqual([...d.matchAll(/<div class="item[^"]*" data-accion="([^"]+)" data-valor="([^"]+)"/g)].map(m => [m[1], m[2]]),
        [['tactica-contestar', 'pregunta:casa/2026-11-14-donde-sale-la-resena'], ['tactica-ver', 'pregunta:casa/2026-11-17-papel']]);
    assert.match(plano(d), /^decidir terceros · criterio ¿Dónde sale la reseña de «El libro de la feria»\? · El boletín de diciembre .*vence hoy .*¿En qué papel va el catálogo\? · El papel de siempre la contestaste · 16:20$/);
    assert.match(d, /title="urgencia alta"/, 'su círculo, como en su pestaña');
    // el plazo: con su hora si es hoy, pasado, y sin él
    const plazo = vence => plano(P.decision({ ...partes.decisiones[1], vence }, HOY));
    assert.match(plazo(`${HOY}T18:00`), /vence hoy 18:00/);
    assert.match(plazo('2026-11-24'), /vence el 24-nov/);
    assert.match(plazo('2026-11-17'), /venció ayer/);
    assert.doesNotMatch(plazo(''), /venc/);
    // la retirada, con quién; la que no se encuentra, su dirección y nada más; lo que viene, escapado
    assert.match(plano(P.decision({ id: 'pregunta:casa/x', titulo: 'x', espera: false, cierre: { como: 'retirada', por: 'hilo:Faro', de_ella: false, cuando: '', dicho: 'ya no aplica' } }, HOY)), /retir/);
    const perdida = P.decision({ id: 'pregunta:casa/x' }, HOY);
    assert.match(perdida, /data-accion="tactica-ver" data-valor="pregunta:casa\/x"/);
    assert.equal(plano(perdida), 'pregunta:casa/x');
    assert.doesNotMatch(P.decision({ id: 'pregunta:casa/x', titulo: '<img src=x>', espera: true }, HOY), /<img/);

    // tareas: cada clase con su ícono (cómo se cerró, escrito solo si no se hizo) y, al final, el barrido en números
    const t = deGrupo('tareas');
    assert.deepEqual([...t.matchAll(/<span class="pulso-clase [^"]*" title="([^"]+)"/g)].map(m => m[1]),
        ['tarea nueva', 'tarea avanzada', 'tarea cerrada: hecha', 'tarea cerrada: caduca', 'barrido de las tareas vencidas', 'cuántas de sus tareas llevaba revisadas cada agente']);
    assert.match(plano(t), /tarea:T512 El correo a Tomás .*tarea:T498 caduca Inscribirse en la feria inferida: la inscripción cerró el 10-nov 12 vencidas · 2 cerradas · 10 vivas revisadas hoy: Norte 42 de 120 · Sur 41 de 41$/);
    // la cobertura: el que las revisó todas, en el tono de lo cumplido; el día en que se contó, dicho desde hoy; sin ella, nada
    assert.deepEqual([...t.matchAll(/tono-exito">([^<]+)</g)].map(m => m[1]), ['Sur 41 de 41']);
    const con = (cobertura, o = {}) => P.pasada({ ...sinNada, cobertura }, HOY, o);
    assert.match(plano(con({ ...partes.cobertura, hoy: '2026-11-17' })), /revisadas ayer: Norte/);
    assert.match(plano(con({ ...partes.cobertura, hoy: '2026-11-10' })), /revisadas el 10-nov: Norte/);
    assert.match(plano(con({ hoy: HOY, duenos: [{ dueno: '', revisadas: 0, tareas: 1 }, { dueno: '<b>', revisadas: 1, tareas: 2 }] })), /sin decir cuál agente 0 de 1 · &lt;b&gt; 1 de 2$/);
    for (const x of [undefined, { hoy: HOY, duenos: [] }, { hoy: HOY }]) assert.doesNotMatch(con(x), /revisadas|pulso-cobertura/);
    assert.match(con({ ...partes.cobertura, fallas: ['T9'] }, { mundo: 'trabajo' }), /title="[^"]*todos los mundos[^"]*no se pudo leer todo: T9/);
    assert.doesNotMatch(con(partes.cobertura), /todos los mundos|no se pudo leer/);
    // hecho: lo que no es tarea, con «deshazlo», y los borradores
    const e = deGrupo('hecho');
    assert.match(plano(e), /^hecho Pasé el taller del jueves a las 11:30 evento:taller-20-nov correo de Inés deshazlo Inés Soto · El programa del taller tarea:T601 correo de Inés$/);
    assert.match(e, /data-pulso-deshacer="" data-pulso-id="2026-11-18T16:00" data-pulso-cosa="hechos\[0\]"/);
    assert.equal(plano(deGrupo('fuentes')), 'fuentes correo-trabajo 12 · 7 archivados whatsapp 3 falló minutas');

    // su prosa, si la trae, no se muestra (ni en la ayuda de la línea); la de una de antes, sí. Basta una de las partes, aunque vacía
    assert.doesNotMatch(P.pasada({ ...partes, resumen: 'prosa', resumenes: { trabajo: 'más prosa' } }, HOY), /prosa/);
    assert.doesNotMatch(P.linea({ pasadas: [{ ...partes, resumen: 'prosa' }], hoy: HOY }), /prosa/);
    assert.match(P.pasada({ ...nueva, resumen: 'prosa' }, HOY), /<div class="pulso-resumen">prosa/);
    for (const x of [{ decisiones: [] }, { hechos: [] }, { barrido: { revisadas: 0, cerradas: 0, vivas: 0 } }]) assert.equal(P.porPartes(x), true);
    assert.equal(P.porPartes(nueva), false);
    // la que solo barrió: «sin cambios», con sus números
    assert.match(plano(P.pasada(sinNada, HOY)), /sin cambios 4 vencidas · 4 vivas · correo-trabajo 1 · whatsapp 0 revisadas hoy: Norte 29 de 120 · Sur 33 de 41$/);

    // la línea empieza por lo que hay que decidir, y no lo cuenta dos veces; la contestada es una cosa más
    assert.equal(texto(P.linea({ pasadas: [partes], hoy: HOY })), 'lo hecho · 1 por decidir · 7 sin ver · falló minutas · pulso');
    assert.match(P.linea({ pasadas: [partes], hoy: HOY }), /title="[^"]*: 1 por decidir · 1 decisión que ya no espera · 1 nueva · 1 avanzada · 2 cerradas · /);
    const soloDecidir = { id: `${HOY}T16:30`, decisiones: [partes.decisiones[1]] };
    assert.equal(texto(P.linea({ pasadas: [soloDecidir], hoy: HOY })), 'lo hecho · 1 por decidir · pulso', 'sin «0 sin ver»');
    assert.equal(P.ventanaPulso({ pasadas: [partes], hoy: HOY }).titulo, 'lo hecho · 1 por decidir · 7 cosas');
    // en seco no planteó nada de verdad: no suma a lo que hay que decidir
    assert.doesNotMatch(texto(P.linea({ pasadas: [{ ...soloDecidir, seco: true }, partes], hoy: HOY })), /2 por decidir/);
    // por mundo: la de otro no se ve
    assert.equal(P.paraMundo({ ...partes, mundos_cambios: ['trabajo', 'personal'], sin_ver_en: ['personal'] }, 'personal').decisiones.length, 0);

    // contestada: se relee el día de esa pasada, y queda como está ahora en todas las que se muestran (y en la línea)
    const p = new P.Pulso({ ...P.HACER, decir() {}, ofrecer() {}, ir() {}, web() {}, mundo: () => '' }, 'pulso', 'pulso');
    const copia = () => JSON.parse(JSON.stringify(D));
    responder = copia;
    await p.leer();
    assert.match(texto(p.linea(HOY)), /^lo hecho · 1 por decidir · /);
    const cierre = { como: 'contestada', por: 'ana', de_ella: true, cuando: `${HOY}T16:40`, dicho: 'En el boletín' };
    const ahora = copia();
    Object.assign(ahora.pasadas[0].decisiones[1], { espera: false, cierre });
    responder = () => ({ ok: true, dia: HOY, dias: [HOY], pasadas: ahora.pasadas });
    await P.releerDecisiones(p.hacer, 'pulso', p.vista().pasadas);
    assert.deepEqual(pedidos.at(-1), { url: `/api/resultados/pulso/pasadas?dia=${HOY}`, metodo: 'GET', cuerpo: undefined });
    assert.doesNotMatch(texto(p.linea(HOY)), /por decidir/);
    assert.match(plano(p.ventana(HOY).cuerpo), /El libro de la feria»\? · En el boletín la contestaste · 16:40/);
    // sin ninguna que espere, no se pide nada; si no se pudo releer, quedan como estaban
    const n = pedidos.length;
    await P.releerDecisiones(p.hacer, 'pulso', p.vista().pasadas);
    assert.equal(pedidos.length, n);
    Object.assign(p.vista().pasadas[0].decisiones[1], { espera: true });
    responder = () => new Error('se cortó');
    await P.releerDecisiones(p.hacer, 'pulso', p.vista().pasadas);
    assert.match(plano(p.ventana(HOY).cuerpo), /la contestaste · 16:40/);
    // que una cambie de estado en otro lado cuenta como cambio: la línea se repinta
    responder = copia;
    await p.leer();
    responder = () => ahora;
    assert.equal(await p.leer(), true);
}

// varias vistas con pasadas y la de un ciclo
{
    const plano = h => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const C = P.cicloDeMuestra(AHORA);
    const ps = P.deConfig([{ clave: 'plan', nombre: 'plan', pasadas: '' }, { clave: 'ciclo', nombre: 'ciclo nocturno', pasadas: 'ciclo' },
        { clave: 'pulso', nombre: 'pulso', pasadas: 'pulso' }, { clave: 'otro', nombre: 'el huerto', pasadas: 'pulso' },
        { clave: 'suelto', nombre: 'suelto', pasadas: 'libre' }], { ...P.HACER, mundo: () => mundo, colores: () => ({}), ofrecer: t => ofrecido.push(t) });
    let mundo = '';
    const ofrecido = [];
    assert.deepEqual(ps.map(p => [p.clave, p.titulo, p.ciclo]), [['ciclo', 'ciclo nocturno', true], ['pulso', undefined, false], ['otro', 'el huerto', false]],
        'la primera de pulso es lo hecho aunque no sea la primera; «libre» y la que no lleva pasadas, no');
    responder = p => (p.metodo === 'POST' ? { ok: true, visto: mundo ? {} : { id: p.cuerpo.id }, vistos: mundo ? { [mundo]: { id: p.cuerpo.id } } : {} }
        : p.url.includes('/ciclo/') ? C : p.url.includes('/otro/') ? { ok: true, pasadas: [noche], total: 1 } : M);
    for (const p of ps) await p.leer();
    const [ciclo, , otro] = ps;
    const html = P.lineas(ps);
    assert.deepEqual([...html.matchAll(/data-pulso="(\w+)"/g)].map(m => m[1]), ['ciclo', 'pulso', 'otro'], 'cada una con su línea, y dice de cuál es');
    assert.equal(texto(otro.linea(HOY)), 'el huerto · 1 sin ver · el huerto');
    // la del ciclo: lo de la última noche, no la suma de las dos (son los mismos hallazgos)
    assert.equal(texto(ciclo.linea(HOY)), 'ciclo nocturno · falló respaldo · 16 por corregir · prueba');
    assert.match(ciclo.linea(HOY), /\n03:10 ciclo nocturno \(prueba\): 4 hallazgos · 12 casillas sin tarea\n/, 'en la ayuda, aparte');
    assert.match(ciclo.linea(HOY), /<span class="pulso-falla">falló respaldo<\/span>/);
    // la ventana: las fuentes, lo que falló con su motivo, y por carpeta lo que hay que corregir
    const v = ciclo.ventana(HOY);
    assert.equal(v.titulo, 'ciclo nocturno · falló respaldo · 4 hallazgos · 12 casillas sin tarea');
    const [, ultima] = v.cuerpo.split('<section');
    assert.match(plano(ultima), /ciclo nocturno 03:10–03:40 prueba noche fuentes .* falló respaldo .* respaldo el disco del respaldo no estaba montado hallazgos proyectos\/faro 2 far-0a35\.md no dice/);
    assert.match(ultima, /data-direccion="archivo:proyectos\/faro\/tareas\/far-0a35\.md" title="abrir proyectos\/faro\/tareas\/far-0a35\.md">far-0a35\.md</);
    assert.match(ultima, /data-direccion="archivo:proyectos\/faro\/README\.md#L9"[^>]*>README\.md<\/a> <span class="pulso-tenue">far-02c1<\/span> línea 9:/, 'el índice de un README: en su línea, con el id');
    assert.match(ultima, /data-direccion="archivo:proyectos\/molino\/README\.md#L12"[^>]*>README\.md:12<\/a> Pedir el presupuesto/);
    // la carpeta con muchas, plegada; las que caben, abiertas
    assert.deepEqual([...ultima.matchAll(/<details class="pulso-carpeta"( open)?><summary><span class="pulso-carpeta-nombre">([^<]+)<\/span> <span class="pulso-tenue">(\d+)/g)].map(m => [m[2], Number(m[3]), !!m[1]]),
        [['proyectos/faro', 2, true], ['proyectos/molino', 1, true], ['casa/huerto', 1, true], ['casa/vivero', 1, true], ['proyectos/faro', 2, true], ['proyectos/molino', 9, false]]);
    // lo que viene de afuera va escapado, y un nombre con espacios se puede abrir
    const raro = P.pasada({ id: C.pasadas[0].id, esquema: 'ciclo', validacion_tareas: { hallazgos: [], casillas: [{ carpeta: 'a b', archivo: 'a b/x.md', linea: 3, texto: '<b>' }] } }, HOY);
    assert.match(raro, /data-direccion="archivo:a%20b\/x\.md#L3"/);
    assert.match(raro, /&lt;b&gt;/);
    // con un mundo puesto: solo lo suyo, contado y en las fuentes
    mundo = 'personal';
    assert.equal(texto(ciclo.linea(HOY)), 'ciclo nocturno · 2 por corregir · prueba');
    assert.doesNotMatch(ciclo.linea(HOY) + ciclo.ventana(HOY).cuerpo, /faro|molino|respaldo|16/);
    mundo = 'trabajo';
    assert.match(plano(ciclo.ventana(HOY).cuerpo), /validacion-tareas 14 /, 'la cuenta de la fuente, sin lo del otro mundo');
    assert.doesNotMatch(ciclo.linea(HOY) + ciclo.ventana(HOY).cuerpo, /huerto|vivero|almácigos|12 casillas/);
    // cerrarla la marca vista a ella sola, en ese mundo
    pedidos.length = 0;
    ciclo.abrir();
    assert.equal(await ciclo.cerrada(), true);
    assert.deepEqual(pedidos.map(p => [p.metodo, p.url.replace(/^.*\/resultados/, ''), p.cuerpo]), [['POST', '/ciclo/visto', { id: C.pasadas[0].id, mundo: 'trabajo' }]]);
    assert.deepEqual(ofrecido, ['ciclo nocturno: falló respaldo · 3 hallazgos · 11 casillas sin tarea · visto']);
    assert.equal(texto(ciclo.linea(HOY)), 'ciclo nocturno 03:10 · visto');
    assert.equal(ps[1].conCambios, true, 'lo hecho sigue sin ver');
    mundo = 'personal';
    assert.match(texto(ciclo.linea(HOY)), /2 por corregir/, 'lo del otro mundo, también');
    // un ciclo sin nada del mundo puesto no se nombra, aunque se haya visto con ambos
    ciclo.datos = { ok: true, pasadas: [], total: 0, visto: { id: C.pasadas[1].id }, ultimas: { '': C.pasadas[1].id, trabajo: C.pasadas[1].id } };
    assert.equal(ciclo.linea(HOY), '');
    assert.equal(P.delDia({ ok: true, pasadas: [{ ...C.pasadas[1], validacion_tareas: { hallazgos: [], casillas: [] }, mundos_cambios: [] }] }, 'personal').length, 0, 'ni una noche limpia de otro mundo');
    mundo = 'trabajo';
    assert.equal(texto(ciclo.linea(HOY)), 'ciclo nocturno ayer 03:10 · visto');
    // una fuente que falló, sola, es novedad en un ciclo y no en pulso; una noche limpia, no
    const caida = { id: `${HOY}T03:10`, esquema: 'ciclo', hechos: [], fuentes: [{ fuente: 'tareas', llegaron: 0, archivados: 0, error: 'se cortó', mundo: 'trabajo' }] };
    assert.equal(texto(P.linea({ pasadas: [caida], hoy: HOY, titulo: 'ciclo nocturno', ciclo: true })), 'ciclo nocturno · falló tareas');
    assert.equal(P.linea({ pasadas: [{ ...caida, esquema: undefined }], hoy: HOY }), '');
    assert.match(plano(P.pasada({ ...caida, fuentes: [] }, HOY)), /nada que corregir/);
}

// el alto de la línea: el estándar de las filas con línea (--pantalla-barra-alto, el de la franja de arriba y las cabeceras
// de abajo), con su línea abajo y el texto al medio (un cuarto de línea arriba y abajo: lo que el token suma a 1lh), en el
// laptop y en el teléfono (la franja también). Medido en la página: scripts/medir.py dashboard --js "window.telar.ensayoPulso(false)" -s .pulso-linea
{
    const css = n => readFileSync(path.join(aqui, '..', 'media', 'css', n), 'utf8');
    const regla = (texto, sel) => {
        const i = texto.search(new RegExp(`^${sel.replace(/[.]/g, '\\.')} \\{`, 'm'));
        assert.ok(i >= 0, `la regla ${sel}`);
        return texto.slice(i, texto.indexOf('\n}', i));
    };
    const tokens = css('tokens.css'), pulso = css('pulso.css');
    assert.match(tokens, /--pantalla-barra-alto: calc\(1lh \+ 2 \* var\(--e-1\) \+ 1px\);/, 'el token: una línea, un cuarto arriba y abajo, y su línea');
    const linea = regla(pulso, '.pulso-linea'), franja = regla(css('franja.css'), '.franja');
    for (const [nombre, r] of [['la línea del pulso', linea], ['la franja, su vecina', franja]]) {
        assert.match(r, /^\s*height: var\(--pantalla-barra-alto\);/m, `${nombre}: del alto del token`);
        assert.match(r, /^\s*box-sizing: border-box;/m, `${nombre}: el alto incluye el relleno y la línea`);
        assert.match(r, /^\s*padding: var\(--barra-pad-y\) /m, `${nombre}: el aire de una barra arriba y abajo (un cuarto de línea; en el teléfono, lo que la centra en el blanco), el texto al medio`);
        assert.match(r, /^\s*border-bottom: var\(--borde\);/m, `${nombre}: con su línea abajo`);
    }
    assert.doesNotMatch(linea, /line-height/, 'la línea del pulso no cambia su interlineado: 1lh del token es el suyo');
    assert.doesNotMatch(pulso, /\.angosto[^{]*\.pulso-linea[^{]*\{[^}]*(height|padding|line-height)/, 'en el teléfono, el mismo alto');
    const franjaCss = css('franja.css').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(franjaCss, /\.angosto[^{]*\.franja\s*\{[^}]*(height|padding|line-height)/, 'la franja, en el teléfono, también el token');
    assert.match(pulso, /^\.pulso-icono \.i \{ line-height: 1; \}/m, 'el ícono del pulso no alarga la línea');
    assert.match(franjaCss, /^\.franja-icono \.i \{ line-height: 1; \}/m, 'el de la franja, tampoco');
}

console.log('pulso: la línea, la ventana, sus partes, lo visto, los mundos y las anteriores, bien');
