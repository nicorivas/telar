// Prueba de lo que el lienzo de un módulo pide y la página atiende sola (src/vistas/dashboard/pedidos-locales.ts):
// `abrir` abre la dirección en la página (lo mismo que un clic en un enlace a ella), `menu` abre su menú, `instruccion`
// abre la ventana de la instrucción con un contexto y `opciones` abre el menú de la casa con las opciones del lienzo (y le
// dice cuál se eligió), sin llegar al servidor ni pedir permiso; lo demás (fecha, idea,
// consulta) sigue al servidor. Y que el panel lo use, con `ui.abrirDireccion` para abrir. Corre en Node:
// npm run prueba:lienzo
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const dashboard = path.join(aqui, '..', 'src', 'vistas', 'dashboard');
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'lienzo-')), 'pedidos.cjs');
await build({ entryPoints: [path.join(dashboard, 'pedidos-locales.ts')], bundle: true, platform: 'node', format: 'cjs',
    outfile: salida, logLevel: 'warning' });
const { LOCALES, atender, direccionDe, nombreDeDestino, pedidoDeInstruccion } = require(salida);

/** Lo que pasa con un pedido: lo que la página hizo y lo que le contestó al lienzo (undefined: fue al servidor).
 *  `ventana`: lo que hace la ventana de la instrucción con lo que recibe (lo que devuelve es lo que pasó al cerrarse). */
async function pedir(orden, datos, donde, ventana = async () => ({ destino: 'Vigía', como: 'encargado', maquina: '' }), elige = async () => undefined,
    pie = () => undefined) {
    const hecho = [], respuestas = [];
    const p = atender(orden, datos, donde, {
        elegido: e => { hecho.push(['elegido', e]); return pie(e); },
        enlace: async u => { hecho.push(['enlace', u]); },
        menu: async (d, donde) => { hecho.push(['menu', d, donde]); },
        abrir: async d => { hecho.push(['abrir', d]); },
        instruccion: async p => { hecho.push(['instruccion', p]); return await ventana(p); },
        opciones: async (p, donde) => { hecho.push(['opciones', p, donde]); return await elige(p); },
        editar: async (p, donde) => { hecho.push(['editar', p, donde]); return await elige(p); },
    }, r => respuestas.push(r));
    if (p === undefined) return { alServidor: true, hecho, respuestas };
    await p;
    return { alServidor: false, hecho, respuestas };
}

// 1. abrir: la dirección, tal cual, a lo que abre un enlace; el lienzo recibe ok
{
    for (const d of ['decision:casa/D-001', 'tarea:T84', 'hilo:Faro', 'hilo:Faro@servidor', 'hilo:◌%20a%20solas']) {
        const r = await pedir('abrir', { direccion: d });
        assert.equal(r.alServidor, false, `${d}: abrir no va al servidor`);
        assert.deepEqual(r.hecho, [['abrir', d]]);
        assert.deepEqual(r.respuestas, [{ ok: true }]);
    }
    // los espacios de los bordes no son de la dirección
    assert.deepEqual((await pedir('abrir', { direccion: '  tarea:T84 ' })).hecho, [['abrir', 'tarea:T84']]);
}

// 2. abrir sin dirección, o con algo que no es una: no abre nada y el lienzo sabe por qué
{
    for (const datos of [undefined, null, {}, { direccion: '' }, { direccion: 42 }]) {
        const r = await pedir('abrir', datos);
        assert.equal(r.alServidor, false);
        assert.deepEqual(r.hecho, []);
        assert.deepEqual(r.respuestas, [{ ok: false, error: 'falta la dirección' }]);
    }
    for (const d of ['T84', 'Tarea:T84', 'tarea:', 'tarea: T84', ':T84']) {
        const r = await pedir('abrir', { direccion: d });
        assert.deepEqual(r.hecho, [], `${d}: no es una dirección`);
        assert.equal(r.respuestas.length, 1);
        assert.equal(r.respuestas[0].ok, false);
        assert.match(r.respuestas[0].error, /no es una dirección/);
    }
}

// 3. menu: igual que antes, junto al punto donde se hizo clic
{
    const r = await pedir('menu', { direccion: 'hipotesis:casa/H-001', x: 3, y: 4 }, { x: 103, y: 204 });
    assert.equal(r.alServidor, false);
    assert.deepEqual(r.hecho, [['menu', 'hipotesis:casa/H-001', { x: 103, y: 204 }]]);
    assert.deepEqual(r.respuestas, [{ ok: true }]);
    const sin = await pedir('menu', {});
    assert.deepEqual(sin.hecho, []);
    assert.deepEqual(sin.respuestas, [{ ok: false, error: 'falta la dirección' }]);
}

// 4. lo demás va al servidor (que pide permiso para lo que cambia tus documentos), sin contestar aquí
{
    for (const orden of ['fecha', 'idea', 'campo', 'consulta', 'abrir-enlace', '']) {
        const r = await pedir(orden, { direccion: 'tarea:T84' });
        assert.equal(r.alServidor, true, `${orden} va al servidor`);
        assert.deepEqual(r.hecho, []);
        assert.deepEqual(r.respuestas, []);
    }
    assert.deepEqual([...LOCALES], ['menu', 'abrir', 'instruccion', 'opciones', 'prosa', 'editar', 'elegido', 'enlace']);
    assert.equal(direccionDe({ direccion: ' x:y ' }), 'x:y');
}

// 4b. editar: el editor de un campo (una lista, una persona, una fecha), que la página abre junto al punto; contesta lo
//     elegido ({valor}) o null, sin guardar nada (guardar es `campo`, al servidor). Lo que no sirve, se dice
{
    const editable = { tipo: 'lista', nombre: 'estado', valores: [{ valor: 'idea', clase: 'idea' }, { valor: 'lanzada' }, 'raro', { valor: '' }], yo: 'Ana' };
    let r = await pedir('editar', { editable, campo: 'estado', valor: 'idea', titulo: 'estado de Taller' }, { x: 3, y: 4 }, undefined, async () => 'lanzada');
    assert.equal(r.alServidor, false);
    const [que, p, donde] = r.hecho[0];
    assert.equal(que, 'editar');
    assert.deepEqual(p, { editable: { tipo: 'lista', nombre: 'estado', valores: [{ valor: 'idea', clase: 'idea' }, { valor: 'lanzada' }], yo: 'Ana' },
        clave: 'estado', valor: 'idea', titulo: 'estado de Taller' }, 'lo que no es un valor se deja fuera');
    assert.deepEqual(donde, { x: 3, y: 4 });
    assert.deepEqual(r.respuestas, [{ ok: true, datos: { valor: 'lanzada' } }]);
    r = await pedir('editar', { editable }, undefined, undefined, async () => undefined);
    assert.deepEqual(r.respuestas, [{ ok: true, datos: null }], 'sin elegir: null');
    for (const malo of [{}, { editable: { tipo: 'texto', nombre: 'x' } }, { editable: { tipo: 'lista', nombre: 'x', valores: [] } }]) {
        r = await pedir('editar', malo);
        assert.equal(r.respuestas[0].ok, false, JSON.stringify(malo));
        assert.deepEqual(r.hecho, []);
    }
}

// 5. instruccion: abre la ventana con el contexto (un texto, o {texto, titulo, direccion}), el destino pedido y lo escrito;
//    el lienzo recibe lo que pasó al cerrarse la ventana: a quién llegó, o null si se canceló
{
    const chat = Array.from({ length: 80 }, (_, i) => `[12:${String(i % 60).padStart(2, '0')}] alguien: mensaje ${i}`).join('\n');
    const r = await pedir('instruccion', { contexto: chat });
    assert.equal(r.alServidor, false, 'la instrucción no va al servidor: la manda la persona en la ventana');
    assert.deepEqual(r.hecho, [['instruccion', { contexto: { texto: chat, titulo: '', direccion: '' }, destino: '', texto: '' }]]);
    assert.equal(r.hecho[0][1].contexto.texto.split('\n').length, 80, 'el contexto llega entero, con sus líneas');
    assert.deepEqual(r.respuestas, [{ ok: true, datos: { destino: 'Vigía', como: 'encargado', maquina: '' } }]);

    const conTodo = await pedir('instruccion', { contexto: { texto: 'hola', titulo: ' Chat del equipo ', direccion: 'tarea:T84' },
        destino: 'agente:vigia', texto: 'resúmelo' });
    assert.deepEqual(conTodo.hecho[0][1], { contexto: { texto: 'hola', titulo: 'Chat del equipo', direccion: 'tarea:T84' },
        destino: 'agente:vigia', texto: 'resúmelo' });
    // solo una entidad, sin texto, también sirve
    assert.equal((await pedir('instruccion', { contexto: { direccion: 'hilo:Faro' } })).respuestas[0].ok, true);

    // cancelada: se cumple con null (no es un error); si no se pudo mandar, falla con el porqué
    assert.deepEqual((await pedir('instruccion', { contexto: 'x' }, undefined, async () => undefined)).respuestas, [{ ok: true, datos: null }]);
    const falla = await pedir('instruccion', { contexto: 'x' }, undefined, async () => { throw new Error('el bus no responde'); });
    assert.deepEqual(falla.respuestas, [{ ok: false, error: 'el bus no responde' }]);

    // lo que no sirve no abre nada, y el lienzo sabe por qué
    for (const [datos, motivo] of [
        [undefined, /falta el contexto/], [{}, /falta el contexto/], [{ contexto: 3 }, /falta el contexto/],
        [{ contexto: '  ' }, /vacío/], [{ contexto: { titulo: 'solo título' } }, /vacío/],
        [{ contexto: { texto: 4 } }, /todos textos/],
        [{ contexto: { texto: 'x', direccion: 'T84' } }, /no es una dirección/],
        [{ contexto: 'x', destino: 'tarea:T84' }, /no es un destino/], [{ contexto: 'x', destino: 7 }, /el destino es un texto/],
        [{ contexto: 'x', texto: ['no'] }, /es un texto/],
    ]) {
        const r = await pedir('instruccion', datos);
        assert.deepEqual(r.hecho, [], `${JSON.stringify(datos)} no abre la ventana`);
        assert.equal(r.respuestas.length, 1);
        assert.equal(r.respuestas[0].ok, false);
        assert.match(r.respuestas[0].error, motivo);
    }
    assert.equal(typeof pedidoDeInstruccion({ contexto: 'x', destino: 'Vigía' }), 'object', 'un nombre suelto es un destino');
}

// 6. el destino, como se nombra en la ventana: un agente por su carpeta o su nombre, un hilo por el suyo
{
    const agentes = [{ clave: 'agente:vigia', nombre: 'Vigía' }, { clave: 'agente:molino', nombre: 'Molino' }];
    assert.equal(nombreDeDestino('agente:vigia', agentes), 'Vigía');
    assert.equal(nombreDeDestino('agente:Vigía', agentes), 'Vigía');
    assert.equal(nombreDeDestino('agente:nadie', agentes), 'nadie', 'uno que no está queda como vino: la ventana lo dice');
    assert.equal(nombreDeDestino('hilo:Faro Norte', agentes), 'Faro Norte');
    assert.equal(nombreDeDestino(' Faro ', agentes), 'Faro');
}

// 6b. opciones: el menú de la casa con lo que trae el lienzo (sus pestañas que no caben, un filtro plegado), junto al punto;
//     el lienzo recibe el índice de la elegida, o null si se cerró sin elegir. El lienzo no pone HTML: solo textos, un
//     ícono (un carácter) y una tinta de la página
{
    const ops = [{ nombre: 'ideas', ayuda: '3', icono: '\u{eb17}', color: 'azul' }, { nombre: 'tablero', marcada: true }, { nombre: 'viejo', apagada: true, ayuda: 'no se puede' }];
    const r = await pedir('opciones', { opciones: ops, titulo: 'vistas', x: 5, y: 6 }, { x: 105, y: 206 }, undefined, async () => 1);
    assert.equal(r.alServidor, false, 'no va al servidor ni pide permiso: solo muestra');
    assert.deepEqual(r.hecho, [['opciones', { titulo: 'vistas', opciones: [
        { label: 'ideas', description: '3', icono: '\u{eb17}', color: 'azul' }, { label: 'tablero', marcada: true },
        { label: 'viejo', description: 'no se puede', apagada: true }] }, { x: 105, y: 206 }]], 'como las del menú de la casa, junto al punto');
    assert.deepEqual(r.respuestas, [{ ok: true, datos: { indice: 1 } }], 'el índice de la elegida');
    // sin elegir (⎋, un clic afuera), o un índice que no es de ellas: null
    for (const elige of [async () => undefined, async () => 7, async () => -1]) {
        assert.deepEqual((await pedir('opciones', { opciones: ops }, undefined, undefined, elige)).respuestas, [{ ok: true, datos: null }]);
    }
    // si el menú falla, el lienzo sabe por qué
    const falla = await pedir('opciones', { opciones: ops }, undefined, undefined, async () => { throw new Error('sin página'); });
    assert.deepEqual(falla.respuestas, [{ ok: false, error: 'sin página' }]);
    // lo que no sirve no abre nada
    for (const [datos, motivo] of [
        [undefined, /faltan las opciones/], [{ opciones: 'x' }, /faltan las opciones/], [{ opciones: [] }, /vacías/],
        [{ opciones: [{}] }, /opción 1 no trae su nombre/], [{ opciones: [{ nombre: ' ' }] }, /no trae su nombre/],
        [{ opciones: [{ nombre: 'a', icono: '<b>x</b>' }] }, /un carácter/],
        [{ opciones: [{ nombre: 'a', color: 'red;background:url(x)' }] }, /tinta/], [{ opciones: [{ nombre: 'a', ayuda: 3 }] }, /es un texto/],
        [{ opciones: [{ nombre: 'a' }], titulo: 4 }, /título es un texto/],
        [{ opciones: Array.from({ length: 501 }, (_, i) => ({ nombre: String(i) })) }, /demasiadas/],
    ]) {
        const x = await pedir('opciones', datos);
        assert.deepEqual(x.hecho, [], `${JSON.stringify(datos)?.slice(0, 60)}: no abre el menú`);
        assert.equal(x.respuestas[0].ok, false);
        assert.match(x.respuestas[0].error, motivo);
    }
    // lo largo se corta: un menú no es un documento
    const largo = await pedir('opciones', { opciones: [{ nombre: 'x'.repeat(1000) }] });
    assert.equal(largo.hecho[0][1].opciones[0].label.length, 300);
    // una página que no sabe abrir menús lo dice (no se cuelga)
    const sinMenu = [];
    await atender('opciones', { opciones: ops }, undefined, { menu() {}, abrir() {}, instruccion() {} }, r => sinMenu.push(r));
    assert.deepEqual(sinMenu, [{ ok: false, error: 'esta página no abre menús de opciones' }]);
}

// 6b. prosa: el markdown dibujado como en el visor (sin su frontmatter, sin HTML propio), sin hacer nada en la página
{
    const r = await pedir('prosa', { markdown: '---\nvigencia: vigente\n---\n# Cursos\n\n**hola** <b>x</b> [otro](../b/README.md)\n' });
    assert.deepEqual(r.hecho, [], 'no hace nada en la página');
    assert.equal(r.respuestas.length, 1);
    const { ok, datos } = r.respuestas[0];
    assert.ok(ok);
    assert.match(datos.html, /<h1[^>]*>Cursos<\/h1>/);
    assert.match(datos.html, /<strong>hola<\/strong>/);
    assert.ok(!datos.html.includes('<b>') && datos.html.includes('&lt;b&gt;'), 'el HTML del documento, escapado');
    assert.ok(!datos.html.includes('vigencia'), 'sin el frontmatter');
    assert.match(datos.html, /<a href="\.\.\/b\/README\.md">otro<\/a>/, 'los enlaces, como vienen: los sigue el lienzo');
    assert.deepEqual((await pedir('prosa', {})).respuestas, [{ ok: false, error: 'falta el markdown: {markdown}' }]);
    const largo = (await pedir('prosa', { markdown: 'x'.repeat(2_000_001) })).respuestas[0];
    assert.equal(largo.ok, false);
    assert.match(largo.error, /demasiado largo/);
}

// 6b. elegido: lo que el lienzo tiene elegido, para el pie de su pestaña; null (o una dirección vacía) lo suelta. Se
//     contesta al tiro; lo que no es una dirección, o lo que la página no pudo (no es la pestaña de un módulo), se dice
{
    let r = await pedir('elegido', { direccion: ' proyecto:productos/radar ', titulo: ' Radar ' });
    assert.equal(r.alServidor, false);
    assert.deepEqual(r.hecho, [['elegido', { direccion: 'proyecto:productos/radar', titulo: 'Radar' }]]);
    assert.deepEqual(r.respuestas, [{ ok: true }]);
    for (const nada of [null, undefined, {}, { direccion: '' }]) {
        r = await pedir('elegido', nada);
        assert.deepEqual(r.hecho, [['elegido', null]], `${JSON.stringify(nada)} suelta lo elegido`);
        assert.deepEqual(r.respuestas, [{ ok: true }]);
    }
    r = await pedir('elegido', { direccion: 'radar' });
    assert.deepEqual(r.hecho, [], 'sin dirección no se pone nada');
    assert.equal(r.respuestas[0].ok, false);
    assert.match(r.respuestas[0].error, /no es una dirección/);
    assert.match((await pedir('elegido', 'radar')).respuestas[0].error, /\{direccion, titulo\?\}/);
    r = await pedir('elegido', { direccion: 'proyecto:x' }, undefined, undefined, undefined, () => 'solo la pestaña de un módulo tiene el pie de lo elegido');
    assert.deepEqual(r.respuestas, [{ ok: false, error: 'solo la pestaña de un módulo tiene el pie de lo elegido' }]);
}

// 6c. enlace: una dirección web, http o https, en otra pestaña del navegador; otra cosa no se abre
{
    let r = await pedir('enlace', { url: 'https://git.example.org/acme/radar' });
    assert.equal(r.alServidor, false);
    assert.deepEqual(r.hecho, [['enlace', 'https://git.example.org/acme/radar']]);
    assert.deepEqual(r.respuestas, [{ ok: true }]);
    for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'no es una url', '']) {
        r = await pedir('enlace', { url });
        assert.deepEqual(r.hecho, [], `${url} no se abre`);
        assert.equal(r.respuestas[0].ok, false);
    }
}

// 7. el panel lo usa: lo local antes de ir al servidor, y abrir es lo que abre un enlace a una dirección
{
    const panel = readFileSync(path.join(dashboard, 'panel.ts'), 'utf8');
    assert.match(panel, /from '\.\/pedidos-locales'/);
    assert.match(panel, /abrir:\s*d\s*=>\s*ui\.abrirDireccion\(d\)/);
    const i = panel.indexOf('atenderLocal(m.accion'), j = panel.indexOf('this.paginas.pedir(');
    assert.ok(i > 0 && j > i, 'lo local se atiende antes de pedírselo al servidor');
    // la instrucción: con el destino pedido o el de la configuración, y de dónde viene lo pone la página
    assert.match(panel, /instruccion:\s*p\s*=>\s*this\.instruccionDeLienzo\(p,/);
    assert.match(panel, /modelo\.instruccionA/);
    assert.match(panel, /origenDe\(llave\)/);
    // opciones: el menú de la casa, y lo que vuelve es el índice
    assert.match(panel, /opciones:\s*async \(p, donde\) => \(await ui\.menu\(p\.opciones\.map\(\(o, i\) => \(\{ \.\.\.o, i \}\)\), donde, p\.titulo\)\)\?\.i/);
    // elegido: solo el lienzo de la pestaña de un módulo, y el pie lo pone su pantalla (bloques.ts); enlace: otra pestaña
    assert.match(panel, /elegido:\s*e\s*=>\s*this\.elegidoDeLienzo\(m\.valor/);
    assert.match(panel, /origen\.startsWith\('bloque:'\)/);
    assert.match(panel, /this\.bloques\.ponerElegido\(/);
    assert.match(panel, /enlace:\s*u\s*=>\s*ui\.abrirExterno\(u\)/);
}

console.log('lienzo: abrir, menu, instruccion, opciones, prosa, editar, elegido y enlace se atienden en la página, sin permiso; lo demás va al servidor');
