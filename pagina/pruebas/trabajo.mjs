// Prueba de qué hilo tiene una tarea en sus manos (componentes/trabajo.ts) y de lo que la página sabe de ello (modelo.ts), en
// Node y sin página:
//
// · cada estado dice lo suyo y con el círculo de la fila de ese hilo en la barra; un clic abre el hilo, con su máquina;
// · un hilo de un agente se dice como agente;
// · «terminó: revisa» se apaga al tiro si esta página mostró el hilo después de que terminó, y no si lo mostró antes.
// · la fila lo dice igual en todas las listas (tareas, la de un proyecto, la de un correo, esperando, Táctica): el círculo y las palabras,
//   que abren el hilo; y la marca `[>]` de una casilla, sola, no dice que alguien la trabaje.
// Corre en Node: npm run prueba:trabajo
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'trabajo-')), 't.cjs');
await build({ stdin: { contents: `export * from './src/componentes/trabajo'; export * as S from './src/componentes/senales'; export { Modelo, modelo } from './src/modelo';
    export * as D from './src/vistas/dashboard/dia'; export * as F from './src/vistas/dashboard/fila-tarea'; export * as T from './src/vistas/dashboard/tabla-tareas';
    export { armar, deEnsayo } from './src/vistas/dashboard/tactica'; export { tactica } from './src/componentes/tactica';`,
    resolveDir: path.join(aqui, '..'), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning', loader: { '.css': 'text' } });
const { textoTrabajo, senalTrabajo, piezaTrabajo, S, Modelo, modelo, D, F, T, armar, deEnsayo, tactica } = require(outfile);

const t = (estado, mas = {}) => ({ hilo: 'Faro', maquina: '', cuando: '', estado, por: [], agente: '', ...mas });

assert.deepEqual(['mandada', 'trabaja', 'espera', 'termino', 'fuera'].map(e => textoTrabajo(t(e))),
    ['en camino a Faro', 'en curso en Faro', 'Faro te espera', 'terminó: revisa · Faro', 'Faro, sin conexión']);
for (const [estado, at] of [['trabaja', 'trabajando'], ['espera', 'espera'], ['termino', 'termino']]) {
    assert.deepEqual(senalTrabajo(t(estado)).circulo, S.atencion(at).circulo, `${estado}: el círculo de ese hilo en la barra`);
    assert.equal(piezaTrabajo(t(estado)).tono, S.atencion(at).tono);
}
assert.deepEqual(senalTrabajo(t('espera', { por: ['decision'] })).circulo, S.espera('decision').circulo, 'y con su clase de espera');
assert.deepEqual(piezaTrabajo(t('trabaja')).hace, { accion: 'trabajo-ir', datos: { valor: '|Faro' } });
assert.deepEqual(piezaTrabajo(t('trabaja', { maquina: 'servidor' })).hace.datos, { valor: 'servidor|Faro' });
assert.match(piezaTrabajo(t('espera', { por: ['permiso', 'decision'] })).ayuda, /el hilo «Faro» espera un permiso y una decisión\n/);
assert.match(piezaTrabajo(t('trabaja', { agente: 'oficina', maquina: 'servidor' })).ayuda, /^el agente «Faro», en servidor la está/);

const m = new Modelo();
const hace = s => new Date(Date.now() - s * 1000).toISOString();
m.trabajos = { 'tarea:T1': t('termino', { desde: hace(20) }), 'tarea:T2': t('trabaja', { desde: hace(20) }) };
assert.equal(m.trabajoDe('tarea:T1').estado, 'termino');
assert.equal(m.trabajoDe('tarea:T9'), undefined);
assert.equal(m.trabajoDe(undefined), undefined);
m.ver('Faro');
assert.equal(m.trabajoDe('tarea:T1'), undefined, 'se acaba de mostrar: ya se vio');
assert.equal(m.trabajoDe('tarea:T2').estado, 'trabaja', 'mirarlo no apaga lo que sigue en curso');
m.trabajos = { 'tarea:T1': t('termino', { desde: hace(-5) }) };
assert.equal(m.trabajoDe('tarea:T1').estado, 'termino', 'terminó después de mirarlo');

// en las filas
const hoy = new Date(); const fecha = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
const fila = (id, o = {}) => ({ texto: `la tarea ${id}`, id, ref: id, proveedor: 'tareas', direccion: `tarea:${id}`, ficha: true, hecho: false, en_curso: false,
    mia: true, impedimento: 'firma', origen: '', url: '', hilo: '', ruta: '', proyecto: '', prioridad: 2, cuando: null, ...o });
const dia = fs => ({ ahora: '', fecha, nombreDia: '', semana: 1, agenda: [], declarados: ['tareas'], fallas: [], numeros: {}, ...D.repartir(fs, fecha) });
modelo.trabajos = { 'tarea:T1': t('trabaja'), 'tarea:T2': t('termino', { hilo: 'Molino', maquina: 'servidor', desde: hace(-5) }) };
const d = dia([fila('T1'), fila('T2'), fila('T3', { en_curso: true })]);
const [p1, p2, p3] = ['T1', 'T2', 'T3'].map(id => D.pendientes(d).find(p => p.ref === id));
assert.deepEqual([p1.enCurso, p2.enCurso, p3.enCurso], [true, true, false], 'la marca `[>]` sola no es que alguien la trabaje');
assert.deepEqual([p1, p3].map(p => [p.urgente, F.datosFila(p).encurso]), [[true, '1'], [false, '0']], 'lo urgente y el filtro salen de ahí');
assert.ok(p1.urgencia < p3.urgencia, 'y el orden');
const clics = (html, valor) => html.split(`data-accion="trabajo-ir" data-valor="${valor}"`).length - 1;
const htmlTactica = x => tactica(armar({ dia: x, esperas: [], ahora: Date.now(), pestanas: [] }).tactica);
// la fila de una tabla, con la columna del hilo: «tareas», un proyecto y «esperando»
const enTabla = p => { const f = { p, x: F.piezasTarea(p), dir: T.dirDe(p) }; return T.contenidoFila(f, { conHilo: true, campo: T.celdaQuieta(f) }); };
for (const [donde, html1, html2] of [['fila', F.filaTarea(p1), F.filaTarea(p2)], ['tabla', enTabla(p1), enTabla(p2)], ['táctica', htmlTactica(d), htmlTactica(d)]]) {
    assert.ok(html1.includes('en curso en Faro') && html2.includes('terminó: revisa · Molino'), donde);
    assert.ok(clics(html1, '|Faro') >= 1 && clics(html2, 'servidor|Molino') >= 1, `${donde}: abre el hilo`);
}
assert.ok(!F.filaTarea(p3).includes('trabajo-ir'));
assert.ok(!tactica(deEnsayo(armar({ dia: d, esperas: [], ahora: Date.now(), pestanas: [] }).tactica)).includes('trabajo-ir'), 'en un ensayo, las tareas son de mentira');

console.log('trabajo: bien');
