// Prueba de los cambios numerados en la página (src/web/cambios.ts; docs/contratos.md, «Los cambios»): qué se sabe de
// `/eventos` y de la cabecera, cuándo lo que se muestra quedó atrás, y que se relea solo entonces: una vez por tanda, no con
// la página escondida (al volver, sí), otra vez si algo cambió mientras se leía, y sin insistir si telar no contesta.
// Corre en Node: npm run prueba:cambios
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'cambios-')), 'cambios.cjs');
await build({ entryPoints: [path.join(src, 'web', 'cambios.ts')], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
const C = require(outfile);
globalThis.document = { hidden: false };
const dormir = ms => new Promise(r => setTimeout(r, ms));
const tanda = () => dormir(C.JUNTAR + 30);

// 1. lo que se oye
assert.deepEqual(C.deAviso('tareas@puerto:40:9f2c'), { 'tareas@puerto': { n: 40, serie: '9f2c' } });
assert.deepEqual(C.deAviso('hilos'), {}, 'un aviso sin número no dice nada');
assert.deepEqual(C.deCabecera('tareas=812:ab, tareas@puerto=40:cd'), { tareas: { n: 812, serie: 'ab' }, 'tareas@puerto': { n: 40, serie: 'cd' } });
assert.deepEqual(C.deCabecera(''), {}, 'nada cambió nunca');
assert.equal(C.deCabecera(null), undefined, 'no lo dijo');

// 2. atrás o no
C.ver({ tareas: { n: 5, serie: 'a' }, 'tareas@puerto': { n: 2, serie: 'p' }, hilos: { n: 9, serie: 'h' } });
C.ver({ tareas: { n: 4, serie: 'a' } });   // una respuesta lenta
assert.deepEqual(C.deAhora('tareas'), { tareas: { n: 5, serie: 'a' }, 'tareas@puerto': { n: 2, serie: 'p' } });
assert.deepEqual(C.atras({ tareas: { n: 5, serie: 'a' } }, 'tareas'), ['tareas@puerto']);
assert.deepEqual(C.atras({ tareas: { n: 6, serie: 'a' }, 'tareas@puerto': { n: 2, serie: 'p' } }, 'tareas'), [], 'leído más nuevo que el aviso');
assert.deepEqual(C.atras({ tareas: { n: 50, serie: 'vieja' }, 'tareas@puerto': { n: 2, serie: 'p' } }, 'tareas'), ['tareas'], 'un número de otra serie');
// lo que se hizo con los números de antes: lo trae lo que se leyó con los de ahora
assert.equal(C.cubre({ tareas: { n: 5, serie: 'a' } }, { tareas: { n: 80, serie: 'vieja' } }, 'tareas'), true);
assert.equal(C.cubre({ tareas: { n: 79, serie: 'vieja' } }, { tareas: { n: 80, serie: 'vieja' } }, 'tareas'), false);

// 3. seguir una colección
{
    C.olvidarTodo();
    let leido, lecturas = 0, alLeer = () => {};
    C.seguir({ coleccion: 'hilos', leido: () => leido, leer: async () => { lecturas++; await alLeer(); } });
    const aviso = n => C.ver(C.deAviso(`hilos:${n}:a`));
    aviso(1);
    await tanda();
    assert.equal(lecturas, 0, 'todavía no se lee: la primera lectura lo trae');
    leido = C.deAhora('hilos');
    aviso(1); C.ver(C.deAviso('tareas:3:a'));
    await tanda();
    assert.equal(lecturas, 0, 'lo que ya se tiene, y lo de otra colección, no piden nada');
    alLeer = () => { leido = C.deAhora('hilos'); };
    aviso(2); aviso(3); aviso(4);
    await tanda();
    assert.equal(lecturas, 1, 'una tanda, una lectura');
    // algo cambia mientras se lee: otra vez
    let una = true;
    alLeer = () => { leido = C.deAhora('hilos'); if (una) { una = false; aviso(6); } };
    aviso(5);
    await tanda(); await tanda();
    assert.equal(lecturas, 3);
    // telar no contesta: no se insiste hasta el próximo aviso
    alLeer = () => {};
    aviso(7);
    await tanda(); await tanda(); await tanda();
    assert.equal(lecturas, 4);
    alLeer = () => { leido = C.deAhora('hilos'); };
    aviso(7);   // volvió la conexión: todos los números de nuevo
    await tanda();
    assert.equal(lecturas, 5);
    // escondida no; al volver, sí
    document.hidden = true;
    aviso(8);
    await tanda();
    assert.equal(lecturas, 5);
    document.hidden = false;
    C.revisarTodas();
    await tanda();
    assert.equal(lecturas, 6);
}

// 4. leer solo lo que cambió (`leerSolo`), y entero cuando no se puede decir qué, o es mucho
{
    C.olvidarTodo();
    let leido = { proyectos: { n: 1, serie: 'a' } }, hay = [], todo = false, contesta = true;
    const preguntas = [], solo = [], enteras = [];
    C.preguntarCon(async (clave, desde) => {
        preguntas.push([clave, desde.n]);
        const hasta = C.deAhora('proyectos').proyectos.n;
        return contesta ? { serie: 'a', hasta, todo, cambios: hay } : undefined;
    });
    C.seguir({ coleccion: 'proyectos', soloAqui: true, leido: () => leido, leer: async () => { enteras.push(1); leido = C.deAhora('proyectos'); },
        leerSolo: async (c, hasta) => { solo.push(c.map(x => x.direccion)); leido = { ...leido, ...hasta }; } });
    const llega = async (n, cs) => { hay = cs.map(direccion => ({ direccion })); C.ver(C.deAviso(`proyectos:${n}:a`)); await tanda(); };
    await llega(3, ['proyecto:a', 'proyecto:b', 'proyecto:a']);
    assert.deepEqual([preguntas, solo, enteras.length], [[['proyectos', 1]], [['proyecto:a', 'proyecto:b']], 0], 'una lectura, cada una una vez');
    assert.equal(leido.proyectos.n, 3);
    await llega(4, ['']);
    assert.deepEqual([solo.length, enteras.length], [1, 1], 'sin dirección: entera');
    todo = true; await llega(5, ['proyecto:a']); todo = false;
    assert.deepEqual([solo.length, enteras.length], [1, 2], 'telar no puede decir qué falta: entera');
    await llega(300, Array.from({ length: C.TOPE_SOLO + 1 }, (_, i) => `proyecto:${i}`));
    assert.deepEqual([solo.length, enteras.length], [1, 3], 'una tanda grande (un git pull): entera, una vez');
    contesta = false; await llega(301, ['proyecto:a']); contesta = true;
    assert.deepEqual([solo.length, enteras.length], [1, 4], 'sin respuesta: entera');
    C.ver(C.deAviso('proyectos@puerto:9:p'));
    await tanda();
    assert.deepEqual([solo.length, enteras.length], [1, 4], '`soloAqui`: lo que numera otra máquina no es de lo que se lee aquí');
    // lo que escribió la misma página
    const L = { proyectos: { n: 5, serie: 'a' }, tareas: { n: 2, serie: 't' } };
    assert.deepEqual(C.conLoPropio(L, { proyectos: { n: 6, serie: 'a' } }, 'proyectos').proyectos.n, 6, 'subió de a uno: es el suyo');
    assert.equal(C.conLoPropio(L, { proyectos: { n: 7, serie: 'a' } }, 'proyectos'), L, 'subió más: alguien escribió entre medio');
    assert.equal(C.conLoPropio(L, { proyectos: { n: 6, serie: 'b' } }, 'proyectos'), L);
    assert.equal(C.conLoPropio({}, { proyectos: { n: 1, serie: 'b' } }, 'proyectos').proyectos.n, 1, 'el primero de todos');
}

console.log('cambios: ok');
