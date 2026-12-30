// Prueba de que el dashboard no recarga la pestaña de un bloque con lienzo mientras se mira
// (src/vistas/dashboard/bloques.ts, `leer` y `pintar`): el refresco de cada minuto, pasados 5 minutos, no lo relee (su
// lienzo lo tiene al día y manda su aviso); si se relee igual, no se repinta si lo que dibuja no cambió, aunque cambie
// la hora; y ↻ (o r, `leer(true)`) sí lo relee y lo repinta. Un bloque sin lienzo se sigue releyendo. Corre en Node:
// npm run prueba:lienzo-quieto
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const salida = path.join(mkdtempSync(path.join(tmpdir(), 'lienzo-quieto-')), 'bloques.cjs');
await build({ entryPoints: [path.join(aqui, '..', 'src', 'vistas', 'dashboard', 'bloques.ts')], bundle: true,
    platform: 'node', format: 'cjs', outfile: salida, logLevel: 'warning' });
const { PantallaBloques } = require(salida);

// lo que contesta la API por cada bloque, y cuántas veces se le pidió
const paginas = {
    wa: { bloques: [{ lienzo: { html: '<p>chats</p>' } }], aviso: '2 sin leer' },
    correo: { bloques: [{ items: [{ titulo: 'hola' }] }] },
};
const pedidos = { wa: 0, correo: 0 };
globalThis.fetch = async url => {
    const clave = decodeURIComponent(String(url).split('/').pop());
    pedidos[clave]++;
    return { ok: true, status: 200, json: async () => structuredClone(paginas[clave]) };
};

let ahora = 1_000_000_000;
Date.now = () => ahora;
const MIN = 60 * 1000;

// lo mínimo del tablero (pantalla.ts): cuenta cuántas veces se dibujó la pantalla
let pintadas = 0;
const t = {
    pantalla: 'dashboard', teclas: new Map(), tareas: { decididas: new Set() },
    ir(p) { this.pantalla = p; }, pintar() { pintadas++; }, render() { b.pintar(); },
    dia: () => undefined, esDeOtroMundo: () => false, config: () => undefined, atajosEnBarra: () => [],
    paginas: { precargar: async () => undefined, lienzo: x => `<iframe>${x.html}</iframe>` },
};
const b = new PantallaBloques(t);
b.declarados = [{ clave: 'wa', nombre: 'WhatsApp' }, { clave: 'correo', nombre: 'Correo' }];

// se abre WhatsApp: se lee (los dos bloques) y se pinta
await b.abrir('wa');
assert.equal(pedidos.wa, 1, 'al abrirlo se lee');
const tras = pintadas;
assert.ok(tras >= 1);

// 1. pasan 6 minutos: el refresco de cada minuto (panel.ts, actualizar → leer()) no lo relee ni lo repinta
ahora += 6 * MIN;
await b.leer();
assert.equal(pedidos.wa, 1, 'el bloque con lienzo que se ve no se relee de fondo');
assert.equal(pedidos.correo, 2, 'el que no se ve sí');
t.render();
assert.equal(pintadas, tras, 'sin releer, no se repinta (el reloj no rehace el iframe)');

// 2. releído igual (al abrirlo de nuevo pasados 5 min), sin cambios: la hora cambió, lo que dibuja no; no se repinta
ahora += 6 * MIN;
const antes = pintadas;
await b.leer(false, 'wa');
assert.equal(pedidos.wa, 2);
assert.equal(pintadas, antes, 'misma página, otra hora: no se repinta');

// 3. releído con cambios: se repinta
paginas.wa = { bloques: [{ lienzo: { html: '<p>chats nuevos</p>' } }], aviso: '3 sin leer' };
ahora += 6 * MIN;
await b.leer(false, 'wa');
assert.equal(pintadas, antes + 1, 'cambió lo que dibuja: se repinta');
assert.equal(b.aviso('wa'), '3 sin leer');

// 4. ↻ (o r): se relee y se repinta aunque no haya cambiado nada, y aunque no hayan pasado 5 min
const antesR = pintadas;
ahora += 10 * 1000;
await b.leer(true);
assert.equal(pedidos.wa, 4, '↻ lo relee');
assert.ok(pintadas > antesR, '↻ lo repinta');

// 5. el aviso lo sigue mandando el lienzo
assert.equal(b.ponerAviso('wa', '1 sin leer'), true);
assert.equal(b.aviso('wa'), '1 sin leer');

// 6. un bloque sin lienzo que se ve sí se relee pasados 5 minutos, y se repinta (el reloj avanza)
await b.abrir('correo');
const c = pedidos.correo;
ahora += 6 * MIN;
const antesC = pintadas;
await b.leer();
assert.equal(pedidos.correo, c + 1, 'sin lienzo, se relee de fondo');
assert.ok(pintadas > antesC, 'sin lienzo, se repinta');

console.log('lienzo-quieto: ok');
