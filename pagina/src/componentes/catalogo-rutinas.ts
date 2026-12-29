// «tareas › rutinas» en el catálogo (/componentes#rutinas): la vista de verdad (rutinas.ts, vistas/dashboard/rutinas.ts) con rutinas
// inventadas, como las daría `GET /rutinas` un jueves. Están todos los estados: los que en una casa cualquiera tardan meses en
// juntarse se miran aquí. Lo que se aprieta no hace nada: dice qué haría; plegar y filtrar, sí.

import type { EstadoRutina, JsonPeriodo, JsonRutina, JsonRutinas } from '../cli';
import { esc } from '../estilo';
import { I } from '../web/iconos';
import { barra as barraPantalla } from './pantalla';
import { cuerpo, resumen, type Quien } from './rutinas';

/** El día inventado: jueves 26 de noviembre de 2026, a las 10:30. */
export const HOY = '2026-11-26';
export const AHORA_MIN = 10 * 60 + 30;

const p = (clave: string, nombre: string, toca: string, vence: string, estado: JsonPeriodo['estado'], razon = ''): JsonPeriodo =>
    ({ clave, nombre, toca, vence, estado, hecha: '', ver: '', razon });
const dia = (iso: string, nombre: string, estado: JsonPeriodo['estado'], razon = ''): JsonPeriodo => p(iso, nombre, iso, iso, estado, razon);
const el = (iso: string, nombre: string): JsonRutina['ultima'] => ({ dia: iso, hasta: iso, nombre, ver: 'archivo:x.md' });

type Corta = Pick<JsonRutina, 'nombre' | 'cada_texto' | 'estado'> & Partial<JsonRutina>;
const rutina = (r: Corta, i: number): JsonRutina => ({
    direccion: `rutina:obras/${i}`, repo: 'obras', slug: String(i), version: '', archivo: '', cuerpo: '', cada: '', quien: { tipo: 'yo', nombre: 'tú' },
    prepara: null, prueba: r.prueba_texto ? 'archivo' : '', prueba_texto: '', mundo: '', desde: '', por_que: '', atrasada_tuya: r.estado === 'atrasada' && !r.quien,
    marcable: !r.prueba_texto, edicion: null, ultima: null, atrasos: [], saltada: null, pausada: null, tarea: null, periodos: [], ...r });

const agente = (nombre: string): JsonRutina['quien'] => ({ tipo: 'agente', nombre });
const skill = (nombre: string) => ({ tipo: 'skill', nombre }), periodico = (nombre: string) => ({ tipo: 'periodico', nombre });

const FALTAN = [dia('2026-11-13', 'viernes 13 de noviembre', 'falta'), dia('2026-11-20', 'viernes 20 de noviembre', 'falta')];
export const RUTINAS: JsonRutina[] = ([
    { nombre: 'Registro de horas', cada_texto: 'cada viernes', estado: 'atrasada', prepara: skill('horas'), prueba_texto: 'una línea con su fecha en horas.md',
        atrasos: FALTAN, edicion: FALTAN[1], ultima: el('2026-11-06', 'viernes 6 de noviembre') },
    { nombre: 'Diagnóstico del taller', cada_texto: 'cada mes', estado: 'atrasada', quien: { tipo: 'persona', nombre: 'Leo' }, prueba_texto: 'el archivo diagnosticos/{mes}-*.md',
        atrasos: [p('2026-10', 'octubre de 2026', '2026-10-01', '2026-10-31', 'falta')], edicion: p('2026-10', 'octubre de 2026', '2026-10-01', '2026-10-31', 'falta'),
        ultima: { dia: '2026-09-01', hasta: '2026-09-30', nombre: 'septiembre de 2026', ver: 'archivo:x.md' } },
    { nombre: 'Boletín a los vecinos', cada_texto: 'cada dos semanas', estado: 'hoy', prepara: periodico('boletin'), prueba_texto: 'una tarea #boletin cerrada como hecha',
        edicion: dia(HOY, 'jueves 26 de noviembre', 'pendiente'), ultima: el('2026-11-12', 'jueves 12 de noviembre'),
        tarea: { id: 'T412', titulo: 'Enviar el boletín', estado: 'activa', dueno: '', direccion: 'tarea:T412' } },
    { nombre: 'Plan de la semana', cada_texto: 'cada semana', estado: 'semana', prepara: periodico('planear-semana'), prueba_texto: 'lo que deja la vista semana',
        edicion: p('2026-W48', 'semana del 23 de noviembre', '2026-11-23', '2026-11-29', 'pendiente'), ultima: el('2026-11-16', 'lunes 16 de noviembre') },
    { nombre: 'Revisión del método', cada_texto: 'cada mes', estado: 'mes', quien: agente('Norte'), prueba_texto: 'una línea con su fecha en metodo/bitacora.md',
        edicion: p('2026-11', 'noviembre de 2026', '2026-11-01', '2026-11-30', 'pendiente'), ultima: el('2026-10-24', 'sábado 24 de octubre') },
    { nombre: 'Inventario de semillas', cada_texto: 'cada trimestre', estado: 'trimestre', prueba_texto: 'el archivo inventarios/{mes}.csv',
        edicion: p('2026-T4', '4.º trimestre de 2026', '2026-10-01', '2026-12-31', 'pendiente') },
    { nombre: 'Plan del día', cada_texto: 'cada día hábil', estado: 'aldia', prepara: periodico('planear'), prueba_texto: 'el archivo planes/{fecha}*.md',
        edicion: dia('2026-11-27', 'viernes 27 de noviembre', 'futura'), ultima: el(HOY, 'jueves 26 de noviembre') },
    { nombre: 'Mirar el tablero', cada_texto: 'cada lunes', estado: 'aldia', prueba_texto: 'el archivo tablero/{semana}.csv',
        saltada: dia('2026-11-23', 'lunes 23 de noviembre', 'saltada', 'feriado'), edicion: dia('2026-11-30', 'lunes 30 de noviembre', 'futura'),
        ultima: { dia: '2026-11-16', hasta: '2026-11-22', nombre: 'semana del 16 de noviembre', ver: 'archivo:x.csv' } },
    { nombre: 'Mirar la semana entera', cada_texto: 'cada viernes', estado: 'sinprueba', edicion: dia('2026-11-27', 'viernes 27 de noviembre', 'pendiente'), ultima: el('2026-11-20', 'viernes 20 de noviembre') },
    { nombre: 'Reunión del taller', cada_texto: 'cada martes', estado: 'sincomprobar', prueba_texto: 'la minuta en reuniones/', por_que: 'telar todavía no comprueba la minuta de una reunión' },
    { nombre: 'Clase de cerámica', cada_texto: 'cada sábado', estado: 'pausada', prueba_texto: 'el archivo clases/{fecha}.md', pausada: { desde: '2026-11-02', razon: 'vuelve en marzo' },
        ultima: el('2026-10-31', 'sábado 31 de octubre') },
    { nombre: 'Revisión del huerto', cada_texto: 'cada lunes', estado: 'porempezar', prueba_texto: 'el archivo huerto/{fecha}.md', desde: '2026-12-07', edicion: dia('2026-12-07', 'lunes 7 de diciembre', 'futura') },
] satisfies Corta[]).map(rutina);

export const DATOS: JsonRutinas = { hoy: HOY, rutinas: RUTINAS, atrasadas: RUTINAS.filter(r => r.atrasada_tuya).length, cuentas: {},
    declaraciones: [{ repo: 'obras', carpeta: 'rutinas' }], fallas: [] };

/** La barra de la pantalla: tareas, con sus vistas (rutinas, la que se ve) y ↻. */
const barra = (): string => barraPantalla({
    nombre: 'tareas', color: 'cian', ayuda: resumen(DATOS),
    vistas: [{ accion: 'rutinas-vista', valor: 'pendientes', icono: I.lista, nombre: 'pendientes' }, { accion: 'rutinas-vista', valor: 'esperando', icono: I.reloj, nombre: 'esperando' },
        { accion: 'rutinas-vista', valor: 'rutinas', icono: I.repite, nombre: 'rutinas', si: true }],
    acciones: [{ accion: 'rutinas-releer', icono: I.releer, ayuda: 'volver a buscar las pruebas (r)' }],
});

const vueltas = new Set<EstadoRutina>();
let quien: Quien | '' = '';

/** La pantalla entera, con lo plegado y el filtro elegidos. */
export const pantalla = (): string => barra() + cuerpo(DATOS, { quien, abierta: (k, d) => vueltas.has(k as EstadoRutina) !== d });

const DICE: Record<string, string> = { 'rutina-abrir': 'abriría', 'rutina-ver': 'abriría lo que hay en', 'rutina-menu': 'abriría el menú de', 'rutina-preparar': 'crearía la tarea de la edición de',
    'rutina-saltar': 'saltaría, con su razón, un periodo de', 'rutina-marcar': 'marcaría hecha hoy' };

/** Un clic: una sección se pliega, el filtro rige o se suelta (y se repinta); lo demás dice qué haría. true si era suyo. */
export function atender(t: HTMLElement, avisar: (texto: string) => void, repintar: () => void): boolean {
    if (!t.closest('.cat-rut-pantalla')) return false;
    const op = t.closest<HTMLElement>('.filtros-op[data-accion="rutinas-filtro"]');
    if (op) { const k = (op.dataset.id ?? '').replace(/^quien:/, '') as Quien; quien = quien === k ? '' : k; repintar(); return true; }
    const cab = t.closest<HTMLElement>('.item.cabecera[data-accion="seccion"]');
    if (cab) {
        const k = (cab.dataset.id ?? '') as EstadoRutina;
        if (vueltas.has(k)) vueltas.delete(k); else vueltas.add(k);
        repintar();
        return true;
    }
    const a = t.closest<HTMLElement>('[data-accion^="rutina"]');
    if (!a) return true;
    const v = a.dataset.valor ?? '';
    avisar(DICE[a.dataset.accion ?? ''] ? `${DICE[a.dataset.accion ?? '']} «${RUTINAS.find(r => r.direccion === v)?.nombre ?? v}»` : a.dataset.accion === 'rutinas-vista' ? `iría a tareas › ${v}` : 'volvería a buscar las pruebas');
    return true;
}

// ── las pestañas del catálogo ──

const parrafo = (html: string) => `<p class="dim">${html}</p>`;

/** «el archivo»: cómo es una rutina escrita, tres ejemplos (con prueba de archivo, con una tarea, sin prueba). */
export function seccionArchivo(): string {
    const ej = (ruta: string, txt: string) => `<figure class="cat-tac-fig"><figcaption class="dim">${esc(ruta)}</figcaption><pre class="cat-rut-pre">${esc(txt)}</pre></figure>`;
    return '<section class="cat-tactica">'
        + parrafo('<b>Un archivo por rutina</b>, en la carpeta que cada repositorio declara en <code>.telar/rutinas.yaml</code>: arriba sus campos (una clave '
            + 'por línea), después qué es, en prosa, y su historia, que solo crece por el final. Los campos, las pruebas y la cuenta: '
            + '<code>docs/contratos.md</code>, «telar rutinas».')
        + '<div class="cat-tac-par">'
        + ej('rutinas/plan-del-dia.md', `---
nombre: Plan del día
cada: día hábil
quien: yo
prepara: periodico:planear
prueba: archivo planes/{fecha}*.md
---
El plan de cada día de trabajo: qué hacer y en qué reunión.`)
        + ej('rutinas/boletin.md', `---
nombre: Boletín a los vecinos
cada: 14 días
quien: agente:Norte
prepara: skill:boletin
prueba: tarea #boletin
desde: 2026-10-01
---
La tarea de enviarlo la crea «preparar».`)
        + ej('rutinas/mirar-la-semana.md', `---
nombre: Mirar la semana entera
cada: viernes
quien: yo
---
Qué se cumplió, qué se mueve.

## Historia
- 2026-11-13 [hecha] a mano
- 2026-11-20 [saltada] 2026-11-20 · feriado`)
        + '</div></section>';
}

/** «la vista»: la pantalla en un laptop y en un teléfono, con el tema de la primera columna elegida. */
export function seccionVista(marco: (html: string, px: number) => string): string {
    const fig = (px: number, nombre: string) => `<figure class="cat-tac-fig"><figcaption class="dim">${esc(nombre)} · ${px}px · `
        + `<a href="#rutinas/ver/vista" target="_blank" title="la página entera: abrirla en una ventana de ${px}px de ancho">pantalla completa</a></figcaption>`
        + `${marco(pantalla(), px)}</figure>`;
    return '<section class="cat-tactica">'
        + parrafo('Lo mismo que se ve en <b>tareas › rutinas</b>, con rutinas inventadas y en todos sus estados, el jueves 26-nov. Las secciones se pliegan y el filtro '
            + 'rige; lo demás dice qué haría.')
        + `<div class="cat-tac-par">${fig(1120, 'laptop')}${fig(412, 'teléfono')}</div></section>`;
}
