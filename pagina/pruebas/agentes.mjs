// Prueba de la pantalla de agentes (src/vistas/dashboard/agentes.ts): que se entere sola de lo que cambia (web/cambios.ts).
// Un aviso de `encargos` o de `agentes`, de aquí o de otra máquina, la relee una vez; lo que se hace desde ella no provoca
// otra lectura; fuera de la pantalla no se lee, y al volver solo si quedó atrás; si telar no contesta, no se insiste en
// ráfaga; y qué hace cada agente sale de los hilos que la página ya tiene. Corre en Node: npm run prueba:agentes
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const require = createRequire(import.meta.url);
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'agentes-')), 'agentes.cjs');
await build({ stdin: { contents: [
    "export { PantallaAgentes } from './vistas/dashboard/agentes';",
    "export * as CAM from './web/cambios';",
    "export * as ui from './web/ui';",
    "export { modelo } from './modelo';",
    "export { fotos } from './web/dormidos';",
].join('\n'), resolveDir: src, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
const w = new Window({ url: 'http://localhost/' });
for (const k of ['window', 'document', 'localStorage', 'sessionStorage', 'HTMLElement', 'HTMLDialogElement', 'Element', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent']) {
    globalThis[k] ??= k === 'window' ? w : w[k];
}
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const P = require(outfile);
const C = P.CAM;
const tanda = () => new Promise(r => setTimeout(r, C.JUNTAR + 60));

// telar, de mentira: sus números, sus agentes y lo que se le pide
const n = { agentes: 1, encargos: 1, 'encargos@puerto': 1 };
const encargo = (id, estado, o = {}) => ({ id, estado, texto: `lo de ${id}`, de: 'Faro', ...o });
const agente = (nombre, maquina, encargos) => ({ agente: { clave: nombre.toLowerCase(), nombre, presencia: 'a-pedido', hilos: [nombre] }, maquina, aqui: !maquina,
    vivo: true, atencion: 'trabajando', conversacion: null, operando: null, rotacion: '', relevo: null, encargos });
let agentes = [agente('Huerta', '', [encargo('e-00000001', 'pedido')]), agente('Archivo', 'puerto', [encargo('e-00000002', 'corriendo')])];
let pedidos = [], caido = false, alLeer = () => {}, demora = 0;
const avisar = c => C.ver(C.deAviso(`${c}:${n[c]}:a`));
globalThis.fetch = async (url, o = {}) => {
    const ruta = new URL(String(url), 'http://x').pathname.replace('/api', '');
    pedidos.push(`${o.method ?? 'GET'} ${ruta}`);
    if (caido) throw new TypeError('sin red');
    const si = x => {
        const cabecera = Object.entries(n).map(([k, v]) => `${k}=${v}:a`).join(',');
        return new Response(JSON.stringify(x), { headers: { 'Content-Type': 'application/json', 'X-Telar-Cambios': cabecera } });
    };
    if (ruta === '/agentes') { const r = si({ agentes: structuredClone(agentes), problemas: [] }); alLeer(); return r; }
    if (ruta === '/agentes/eliminados') return si({ eliminados: [] });
    if (o.method === 'POST') {
        // cancelar: telar escribe dos veces, y su aviso llega antes que la respuesta
        agentes[0].encargos[0] = encargo('e-00000001', 'cancelado');
        n.encargos += 2; avisar('encargos');
        if (demora) await new Promise(r => setTimeout(r, demora));
        return si({ direccion: 'encargo:e-00000001' });
    }
    return si({});
};
const lecturas = () => pedidos.filter(x => x === 'GET /agentes').length;
let pintado = '', seVe = true;
const t = { pantalla: 'tactica', abrir() {}, ir(x) { this.pantalla = x; }, pintar: h => { pintado = h.join(''); } };
const pantalla = new P.PantallaAgentes(t);
for (const s of pantalla.seguidas(() => seVe)) C.seguir(s);

// 1. al entrar, una lectura; sus propios números no la piden otra vez
avisar('encargos');
await pantalla.abrir();
for (const c of Object.keys(n)) avisar(c);
await tanda();
assert.equal(lecturas(), 1);
assert.ok(pintado.includes('>pedido</a>'));

// 2. un encargo que avanza por fuera: una lectura por tanda, y se ve
pedidos = [];
agentes[0].encargos[0] = encargo('e-00000001', 'corriendo');
for (let i = 0; i < 3; i++) { n.encargos++; avisar('encargos'); }
await tanda();
assert.equal(lecturas(), 1);
assert.ok(!pintado.includes('>pedido</a>'));

// 3. uno que termina en otra máquina, y un agente nuevo
pedidos = [];
agentes[1].encargos[0] = encargo('e-00000002', 'hecho', { resultado: 'quedó ordenado' });
n['encargos@puerto']++; avisar('encargos@puerto');
await tanda();
assert.equal(lecturas(), 1);
assert.ok(pintado.includes('quedó ordenado'));
agentes = [...agentes, agente('Taller', '', [])];
n.agentes++; avisar('agentes');
await tanda();
assert.equal(lecturas(), 2);
assert.ok(pintado.includes('Taller'));
avisar('agentes'); C.ver(C.deAviso('tareas:9:a'));
await tanda();
assert.equal(lecturas(), 2, 'lo que ya se tiene, y lo que no se sigue, no piden nada');

// 4. lo propio: cancelar termina con su lectura, y el aviso de eso no trae otra; tampoco si telar tarda en contestar
for (demora of [0, C.JUNTAR * 2]) {
    pedidos = [];
    agentes[0].encargos[0] = encargo('e-00000001', 'corriendo');
    const va = pantalla.acciones['encargo-cancelar']('encargo:e-00000001|lo suyo');
    await new Promise(r => setTimeout(r, 10));
    const si = w.document.querySelector('[data-accion="b0"]');
    assert.ok(si, 'pregunta antes');
    si.click();
    await va;
    avisar('encargos');
    await tanda();
    assert.equal(pedidos.filter(x => x.startsWith('POST')).length, 1);
    assert.equal(lecturas(), 1, `una lectura, la suya (demora ${demora})`);
    assert.ok(pintado.includes('>cancelado</a>'));
}

// 5. algo cambia mientras se lee: se lee otra vez, y no más
pedidos = [];
let una = true;
alLeer = () => { if (una) { una = false; n.encargos++; avisar('encargos'); } };
n.encargos++; avisar('encargos');
await tanda(); await tanda();
assert.equal(lecturas(), 2);
alLeer = () => {};

// 6. fuera de la vista no se lee: en otra pantalla, o en un hilo. Al volver, si quedó atrás; si no, se ve lo que se tiene
pedidos = [];
t.pantalla = 'tactica';
n.encargos++; avisar('encargos');
await tanda();
assert.equal(lecturas(), 0);
await pantalla.abrir();
await tanda();
assert.equal(lecturas(), 1, 'quedó atrás');
await pantalla.abrir();
await tanda();
assert.equal(lecturas(), 1, 'al día');
seVe = false;
n.agentes++; avisar('agentes');
await tanda();
assert.equal(lecturas(), 1);
seVe = true;
C.revisarTodas();
await tanda();
assert.equal(lecturas(), 2, 'al volver del hilo');

// 7. qué hace cada uno, de los hilos y las fotos: sin pedir nada
pedidos = [];
P.modelo.leido = true;
P.modelo.hilos = [{ nombre: 'Huerta', vivo: true, atencion: 'ninguna' }];
P.fotos.otras = [{ nombre: 'puerto', en_linea: true, hilos: [{ nombre: 'Archivo', vivo: false, atencion: 'ninguna' }] }];
assert.ok(!pintado.includes('quieto') && !pintado.includes('sin sesión'));
pantalla.alCambiarHilos();
assert.ok(pintado.includes('quieto') && pintado.includes('sin sesión'));
pintado = '';
pantalla.alCambiarHilos();
assert.equal(pintado, '', 'lo mismo no repinta');
assert.deepEqual(pedidos, []);

// 8. telar no contesta: una vez, no en ráfaga (las dos colecciones quedaron atrás)
caido = true;
n.agentes++; n.encargos++; avisar('agentes'); avisar('encargos');
await tanda(); await tanda(); await tanda();
assert.ok(lecturas() <= 2, `${lecturas()} lecturas`);
assert.ok(pintado.includes('Huerta'), 'lo que se tenía sigue');

console.log('agentes: ok');
process.exit(0);
