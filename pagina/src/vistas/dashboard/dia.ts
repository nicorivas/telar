// Lo que comparten «tareas» y «hoy»: de dónde salen los datos del día y cómo se dibuja una
// lista de pendientes.
//
// Todo viene de `telar hoy --json`, que junta los pendientes de los documentos con lo que
// digan los proveedores declarados en la configuración (una agenda, un gestor de tareas).
// Ninguno viene de fábrica: sin proveedores declarados no hay agenda, y eso se dice en vez
// de dejar un hueco. La página no sale a la red por su cuenta jamás: todo es la API.
//
// Dos ritmos, como en la terminal: `--local` no consulta a nadie y contesta en lo que tarda
// leer unos archivos; sin `--local` se consulta a los proveedores, que pueden tardar. Lo
// caro se pide cada pocos minutos y lo barato cada vez.
//
// El orden y el filtro pasan en la página (vistas/dashboard/vista.ts): la lista ya está en pantalla, y
// filtrarla ahí es instantáneo mientras que volver a preguntar tarda lo que tarde el proveedor.

import * as cli from '../../cli';
import { esc, limpiarMd, normalizar } from '../../estilo';
import { I } from '../../web/iconos';
import * as avisos from '../../web/avisos';
import { atras, cubre, deAhora, soloDe, ver, type Numeros } from '../../web/cambios';
import * as ui from '../../web/ui';
import type { GrupoFiltro } from '../../componentes/filtros';

// ───────────────────────── los datos ─────────────────────────

export interface Dia {
    ahora: string;
    fecha: string;            // AAAA-MM-DD
    nombreDia: string;        // «viernes»
    semana: number;
    agenda: cli.JsonFila[] | null;   // null: no se consultó, o no hay proveedor
    pendientes: cli.JsonFila[];
    /** las que todavía no toca mostrar (su `aparece` es después de hoy): fuera de `pendientes`, y contadas aparte */
    proximas?: cli.JsonFila[];
    /** las que se cerraron por deducción y nadie ha confirmado: fuera de `pendientes`; las muestra la revisión de «tareas» */
    cierres?: cli.JsonFila[];
    declarados: string[];
    fallas: string[];
    error?: string;
    /** el error es que telar no respondió: lo dice la franja de avisos, no la pantalla */
    sinRespuesta?: boolean;
    /** hasta qué número de las tareas sabe (web/cambios.ts), en esta máquina y en las otras: lo que salió de lo pendiente
     *  después (`salio`) no lo sabe, y `conLoSalido` se lo pone. Sin ellos (un día de mentira), lo salido no se le pone */
    numeros?: Numeros;
}

const VACIO: Dia = {
    ahora: '', fecha: '', nombreDia: '', semana: 0,
    agenda: null, pendientes: [], declarados: [], fallas: [],
};

/** Todas las filas de un día: las que piden atención, las próximas y los cierres por confirmar. */
export const filasDe = (d: Pick<Dia, 'pendientes' | 'proximas' | 'cierres'>): cli.JsonFila[] => [...d.pendientes, ...d.proximas ?? [], ...d.cierres ?? []];

/** Las filas en lo suyo: las que piden atención en `fecha`, las próximas (telar.ordenes.pendientes, `separar`) y los cierres por
 *  confirmar. Lo que cambió una tarea (se pospuso, se adelantó, se reabrió) la pasa de un lado al otro. */
export function repartir(filas: cli.JsonFila[], fecha: string): { pendientes: cli.JsonFila[]; proximas: cli.JsonFila[]; cierres: cli.JsonFila[] } {
    const hoy = fecha || hoyAqui(), espera = (f: cli.JsonFila) => (f.aparece ?? '') > hoy, abiertas = filas.filter(f => !f.cierre);
    return { pendientes: abiertas.filter(f => !espera(f)), proximas: abiertas.filter(espera), cierres: filas.filter(f => f.cierre) };
}

let cache: { dia: Dia; hora: number } | undefined;
/** La agenda cuesta una consulta a la red: se guarda aparte y se reusa entre lecturas locales. */
let agenda: { filas: cli.JsonFila[] | null; hora: number; fecha: string } = { filas: null, hora: 0, fecha: '' };
/** Lo mismo con los pendientes que traen los proveedores (las tareas de un gestor): una
 *  lectura local no los trae, y si se tomara su lista tal cual desaparecerían hasta la
 *  próxima consulta a la red. Los de los documentos sí se releen en cada lectura. */
let deProveedores: cli.JsonFila[] = [];

const CADA_RED = 5 * 60 * 1000;

/** Hasta qué número saben `deProveedores`: los del día que los trajo, y los de cada cambio que se les puso encima. */
let leidos: Numeros = {};

/** Lo que vale: otro objeto si se olvidó lo leído (`olvidarDia`: otro calendario, ↻). Una lectura que empezó con el de
 *  antes no se guarda ni se entrega. Lo que se le hace a una tarea no pasa por aquí: eso va numerado. */
let vigente = {};

/** La lectura en curso, si la hay: las vistas piden el día por su cuenta, y una consulta a un proveedor no se hace dos
 *  veces porque dos paneles la quisieron a la vez. Sirve si trae lo que se pide (con red, si toca la red): lo que haya
 *  cambiado mientras va se le pone encima al volver (`alDia`). */
let enCurso: { promesa: Promise<Dia>; red: boolean } | undefined;
/** Lo mismo con lo que se le está poniendo encima. */
let poniendo: { promesa?: Promise<Dia> } | undefined;

/** Lo que salió de lo pendiente desde esta página (una tarea marcada hecha, descartada, una viñeta tachada) y que su
 *  proveedor ya confirmó: `proveedor\nid` → los números de las tareas en que salió. Lo leído antes no lo sabe, y lo que
 *  se ve sale de ahí hasta que llega lo nuevo: `conLoSalido`. */
const salidas = new Map<string, Numeros>();
const claveSalida = (proveedor: string, id: string): string => `${proveedor}\n${id}`;

/** Una tarea salió de lo pendiente, y su proveedor ya lo dijo (`marcarHecha`, tareas.ts): mientras llega lo nuevo, lo que
 *  se ve ya no la tiene. Lo que se lea después manda: si la tarea sigue ahí (alguien la reabrió), se ve. `id`: el de su
 *  fila, o su `ref` si no tiene (una viñeta de un documento, sin proveedor). */
export function salio(proveedor: string, id: string): void {
    salidas.set(claveSalida(proveedor, id), numerosDeAhora());
}

/** Los números de las tareas de ahora: lo que se lea desde aquí ya sabe lo que se hizo hasta ahora. */
export const numerosDeAhora = (): Numeros => deAhora('tareas');

/** Si lo leído en `leido` ya trae lo que se hizo en `hecho`. */
export const yaLoTrae = (leido: Numeros, hecho: Numeros): boolean => cubre(leido, hecho, 'tareas');

/** El día con lo que salió después de leerlo (`salio`) ya hecho: lo que se ve (Dashboard.dia) no la vuelve a mostrar
 *  mientras llega lo nuevo. El mismo día si no le falta nada. */
export function conLoSalido(d: Dia): Dia {
    const de = d.numeros;
    if (de === undefined || !salidas.size) return d;
    const sale = (f: cli.JsonFila) => {
        const en = f.hecho ? undefined : salidas.get(claveSalida(f.proveedor ?? '', f.id || f.ref));
        return !!en && !yaLoTrae(de, en);
    };
    const hechas = (filas: cli.JsonFila[]) => filas.map(f => (sale(f) ? { ...f, hecho: true } : f));
    return filasDe(d).some(sale) ? { ...d, pendientes: hechas(d.pendientes), ...d.proximas ? { proximas: hechas(d.proximas) } : {} } : d;
}

/** El proveedor de una tarea por su dirección (`tarea:T84`), de lo que ya se leyó (sin leer de nuevo): el de su fila
 *  del día; si no está, «tareas», el de siempre (como abre su dirección la página: navegador/app.ts). */
export function proveedorDe(direccion: string): string {
    return cache && filasDe(cache.dia).find(f => f.direccion === direccion)?.proveedor || 'tareas';
}

/** Cuándo se consultó por última vez a los proveedores (las tareas, el calendario); 0 si nunca. */
export function leidoProveedores(): number { return agenda.hora; }

/** La fecha de hoy aquí (AAAA-MM-DD), para saber si lo guardado es de otro día. */
function hoyAqui(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** El día. `conRed` consulta a los proveedores; sin él se lee solo lo que hay en disco. Si lo que se tiene quedó atrás de
 *  los números de las tareas, se pide solo lo que le falta (`alDia`), tenga la edad que tenga. Lo guardado de otro día no
 *  sirve: pasada la medianoche (o al despertar el laptop) se pide de nuevo, con la agenda. */
export function dia(maxEdad = 45000, conRed = false): Promise<Dia> {
    const hoy = hoyAqui();
    const tocaRed = conRed || Date.now() - agenda.hora > CADA_RED || agenda.fecha !== hoy;
    if (!tocaRed && cache && cache.dia.fecha === hoy) {
        if (atras(leidos, 'tareas').length) return alDia();
        if (Date.now() - cache.hora < maxEdad) return Promise.resolve(cache.dia);
    }
    if (enCurso && (enCurso.red || !tocaRed)) return enCurso.promesa;
    const lectura = { red: tocaRed, promesa: leer(tocaRed, vigente) };
    enCurso = lectura;
    void lectura.promesa.finally(() => { if (enCurso === lectura) enCurso = undefined; });
    return lectura.promesa;
}

async function leer(tocaRed: boolean, de: object): Promise<Dia> {
    const r = await cli.hoy(!tocaRed);
    // se olvidó lo leído mientras se leía (otro calendario): sirve una lectura que empezó después
    if (de !== vigente) return dia(0, true);
    if (!r.datos) {
        // si no se pudo leer, lo de antes sirve solo si es de hoy: el día de ayer mostrado como hoy engaña
        // (la pestaña «ahora», que ya no está, marcaba el último bloque de ayer); mejor decir que no se pudo
        const previo = cache?.dia.fecha === hoyAqui() ? cache.dia : { ...VACIO, fecha: hoyAqui() };
        const d: Dia = { ...previo, error: r.error, sinRespuesta: !!r.sinRespuesta };
        cache = { dia: d, hora: Date.now() };
        return d;
    }
    const j = r.datos, todas = filasDe({ pendientes: j.pendientes ?? [], proximas: j.proximas, cierres: j.cierres });
    if (tocaRed) {
        agenda = { filas: j.agenda ?? null, hora: Date.now(), fecha: j.fecha ?? '' };
        deProveedores = todas.filter(f => f.proveedor);
        leidos = soloDe(r.numeros ?? {}, 'tareas');
        avisarProveedores(j.proveedores?.fallas ?? []);
    }
    // la agenda guardada es de su fecha: en una lectura local de otro día no se mezcla
    const agendaDeHoy = agenda.fecha === (j.fecha ?? '');
    const propios = (j.pendientes ?? []).filter(f => !f.proveedor);
    guardar({
        ahora: j.ahora ?? new Date().toISOString(),
        fecha: j.fecha ?? '',
        nombreDia: j.dia ?? '',
        semana: j.semana ?? 0,
        agenda: tocaRed ? (j.agenda ?? null) : agendaDeHoy ? agenda.filas : null,
        ...repartir(tocaRed || !agendaDeHoy ? todas : [...propios, ...deProveedores], j.fecha ?? ''),
        declarados: j.proveedores?.declarados ?? [],
        fallas: j.proveedores?.fallas ?? [],
        numeros: leidos,
    }, Date.now());
    // algo cambió mientras se leía (una tarea marcada hecha): se le pone encima, y no vuelve
    if (!atras(leidos, 'tareas').length) return cache!.dia;
    // esta lectura ya terminó: lo que falte entero, si falta, es otra
    if (enCurso && enCurso.red === tocaRed) enCurso = undefined;
    return await alDia();
}

function guardar(d: Dia, hora: number): void {
    cache = { dia: d, hora };
    cli.recordar('dia', { cache, agenda, deProveedores });
}

/** El día guardado con lo que le falta de las tareas, pidiendo solo eso (`GET /cambios?desde=`). Si telar no puede decir
 *  qué falta (un número que ya no conoce, un cambio sin dirección), se lee entero, una vez. */
function alDia(): Promise<Dia> {
    if (poniendo?.promesa) return poniendo.promesa;
    const esta: { promesa?: Promise<Dia> } = {};
    poniendo = esta;
    const promesa = (async () => {
        // otra lectura pudo llegar mientras, o más cambios: hasta que no falte nada (a lo más unas veces: lo que siga
        // cambiando avisa de nuevo)
        for (let vez = 0; vez < 4; vez++) {
            const de = cache;
            if (!de) return await dia(0, true);
            const r = await ponerLoNuevo({ ...de.dia, numeros: leidos });
            if (cache !== de) continue;
            // la entera, al volver, puede tener algo que ponerse encima: no espera a esta
            if (r === 'todo') { if (poniendo === esta) poniendo = undefined; return await dia(0, true); }
            if (r.error) return r;
            leidos = r.numeros ?? {};
            deProveedores = filasDe(r).filter(f => f.proveedor);
            guardar(r, de.hora);
            if (!atras(leidos, 'tareas').length) break;
        }
        return cache?.dia ?? await dia(0, true);
    })().finally(() => { if (poniendo === esta) poniendo = undefined; });
    esta.promesa = promesa;
    return promesa;
}

/** Un día con lo que cambió en sus tareas después de sus números; `'todo'` si hay que leerlo entero. Con `error`, el mismo
 *  día (telar no contestó). */
async function ponerLoNuevo(d: Dia): Promise<Dia | 'todo'> {
    const numeros = d.numeros ?? {};
    const claves = atras(numeros, 'tareas');
    const rs = await Promise.all(claves.map(k => cli.tareasCambiadas(k, numeros[k], d.fecha)));
    let nuevo: Dia = { ...d, error: undefined, sinRespuesta: undefined };
    for (const [i, r] of rs.entries()) {
        const j = r.datos;
        if (!j) return { ...d, error: r.error, sinRespuesta: !!r.sinRespuesta };
        // lo que contesta manda, aunque los números hayan empezado de nuevo
        ver({ [claves[i]]: { n: j.hasta, serie: j.serie } });
        if (j.todo) {
            // sin nada que mostrar, es que los números no calzan (el nodo se reinició sin su archivo, o pasó mucho): se dice
            if (!j.cambios.length) ui.estado(`telar: releo las tareas enteras${j.motivo ? ` (${j.motivo})` : ''}`, 6000);
            return 'todo';
        }
        nuevo = conCambios(nuevo, j);
        nuevo.numeros = { ...nuevo.numeros, [claves[i]]: { n: j.hasta, serie: j.serie } };
    }
    return nuevo;
}

/** Las filas del día con lo que cambió: la que cambió queda en su lugar como es ahora, la que ya no es del día se va y la
 *  nueva va al final (el orden lo pone la lista); la que se pospuso pasa a las próximas. Las casillas de documentos, si
 *  vienen, son todas. */
export function conCambios(d: Dia, j: Pick<cli.JsonCambios, 'cambios' | 'filas' | 'casillas'>): Dia {
    const cambiadas = new Set(j.cambios.map(c => c.direccion).filter(Boolean));
    const nuevas = new Map((j.filas ?? []).map(f => [f.direccion, f]));
    const filas: cli.JsonFila[] = [];
    for (const f of filasDe(d)) {
        if (!f.proveedor) { if (!j.casillas) filas.push(f); continue; }
        if (!f.direccion || !cambiadas.has(f.direccion)) { filas.push(f); continue; }
        const ahora = nuevas.get(f.direccion);
        if (ahora) filas.push(ahora);
        nuevas.delete(f.direccion);
    }
    return { ...d, ...repartir([...(j.casillas ?? []), ...filas, ...nuevas.values()], d.fecha) };
}

/** Lo que se sabía del día antes de recargar esta pestaña (cli.recordar: un despliegue la recarga), si es de hoy: el
 *  día, la agenda y las tareas de los proveedores, con la hora en que se leyeron. Así, lo que se ve al volver es lo de
 *  antes, y lo que toca releer se relee igual que sin recargar (lo de disco al rato; la red, a los cinco minutos). */
function retomarRecordado(): void {
    const r = cli.recordado<{ cache?: { dia: Dia; hora: number }; agenda?: typeof agenda; deProveedores?: cli.JsonFila[] }>('dia');
    const v = r?.valor;
    if (!v?.cache?.dia || v.cache.dia.fecha !== hoyAqui()) return;
    cache = v.cache;
    // lo que cambió mientras recargaba lo dicen los números, al conectarse a los avisos
    leidos = v.cache.dia.numeros ?? {};
    if (v.agenda && v.agenda.fecha === hoyAqui()) agenda = v.agenda;
    deProveedores = v.deProveedores ?? [];
}
retomarRecordado();

/** El día que ya se tiene, sin leer nada (el de antes de recargar, o el último leído), si es de hoy: para dibujar algo
 *  mientras llega la lectura. */
export function diaGuardado(): Dia | undefined {
    return cache?.dia.fecha === hoyAqui() ? cache.dia : undefined;
}

/** Los proveedores que no contestaron (el calendario, el correo…), en la franja de avisos (web/avisos.ts): una fuente que
 *  falla. Solo con lo que se les preguntó (una lectura con red): la de disco no los consulta. Los que vuelven a contestar
 *  se van. Antes, «caído · …» arriba de cada pantalla del dashboard. */
function avisarProveedores(fallas: string[]): void {
    const ICONO: Record<string, string> = { calendario: I.fecha, correo: I.correo };
    avisos.soloEstos('fuente:proveedor:', fallas.map(f => {
        const i = f.indexOf(': ');
        const nombre = i > 0 ? f.slice(0, i) : f, motivo = i > 0 ? f.slice(i + 2) : '';
        const calendario = nombre.startsWith('calendario');
        return { clave: `fuente:proveedor:${nombre}`, nivel: 'falla' as const, icono: ICONO[nombre] ?? I.alerta, conConexion: true,
            texto: `no se pudo leer ${calendario ? 'el calendario' : nombre}`,
            detalle: `${nombre}${motivo ? `: ${motivo.replace(/[.]$/, '')}` : ''}.${calendario ? ' La agenda es la de la última vez.' : ' Lo demás del día sí se leyó.'}`,
            hacer: `Se vuelve a pedir solo${calendario ? '; si sigue, revisa de dónde sale la agenda' : ' cada pocos minutos'}.`,
            ir: calendario ? { texto: '⚙ calendario', hacer: () => void ui.orden('telar.pestana', 'config', 'calendario') } : undefined };
    }));
}

/** Otro día (la agenda de esa fecha, para el calendario): se consulta a los proveedores y se guarda unos minutos; si
 *  mientras cambió una tarea, se le pone encima, como al de hoy. */
const otros = new Map<string, { dia: Dia; hora: number }>();
export async function diaDe(fecha: string): Promise<Dia> {
    const guardado = otros.get(fecha);
    if (guardado && Date.now() - guardado.hora < CADA_RED) {
        if (!atras(guardado.dia.numeros ?? {}, 'tareas').length) return guardado.dia;
        const r = await ponerLoNuevo(guardado.dia);
        if (r !== 'todo') {
            if (!r.error) otros.set(fecha, { dia: r, hora: guardado.hora });
            return r;
        }
    }
    const de = vigente;
    const r = await cli.hoy(false, fecha);
    const j = r.datos;
    const d: Dia = j ? {
        ahora: j.ahora ?? new Date().toISOString(), fecha: j.fecha ?? fecha, nombreDia: j.dia ?? '', semana: j.semana ?? 0,
        agenda: j.agenda ?? null, pendientes: j.pendientes ?? [], proximas: j.proximas ?? [], cierres: j.cierres ?? [], declarados: j.proveedores?.declarados ?? [],
        fallas: j.proveedores?.fallas ?? [], numeros: soloDe(r.numeros ?? {}, 'tareas'),
    } : { ...VACIO, fecha, error: r.error, sinRespuesta: !!r.sinRespuesta };
    // lo leído antes de olvidarlo no se guarda: la próxima vez se pide de nuevo
    if (j && de === vigente) otros.set(fecha, { dia: d, hora: Date.now() });
    return d;
}

/** Lo leído ya no sirve, y no hay número que lo diga: otro calendario, ↻, o una acción que falló porque la tarea no es la
 *  que se veía. La próxima lectura va a la red, y la que ya iba se descarta al volver. Lo que se le hace a una tarea por
 *  telar no lo necesita: sube su número, y `dia` pide solo eso. */
export function olvidarDia(): void {
    vigente = {}; enCurso = undefined;
    otros.clear(); cache = undefined; leidos = {}; agenda = { filas: null, hora: 0, fecha: '' }; deProveedores = [];
}

// ───────────────────────── la urgencia ─────────────────────────

export interface Pendiente {
    fila: cli.JsonFila;
    ref: string;
    texto: string;
    hilo: string;
    cuando: string;
    dias: number | null;      // los que faltan; negativo si venció
    enCurso: boolean;
    /** lo que dejó un agente trabajando solo («cerrar», «preparado»…), o "" */
    avance: string;
    urgencia: number;
    urgente: boolean;
    /** es una próxima: el día en que empieza a pedir atención; en las demás, no viene */
    aparece?: string;
}

/** Cuántos días vencida pasa a ser deuda: lo que venció hace más ya no es de esta semana ni de lo urgente del día (va
 *  junto, en el filtro «deuda» de «tareas»), y sigue en «todas» y en «vencidas». Vale para tareas y casillas. */
export const DEUDA_DIAS = 30;
/** Si lo que vence en `dias` (negativo: venció) es deuda. */
export const esDeuda = (dias: number | null): boolean => dias !== null && dias < -DEUDA_DIAS;

/** Lo que está por hacer, lo más urgente arriba.
 *
 *  Primero la prioridad (P0 arriba, P3 abajo; lo que no la dice, como una viñeta de un documento, cuenta como
 *  P2, la de una tarea a la que nadie se la puso) y, a igual prioridad, la fecha: lo vencido primero (días
 *  negativos), después lo que vence pronto, y lo que no tiene fecha al final de su prioridad. Lo que está en
 *  curso se adelanta medio día: ya se empezó, y dejarlo a medias cuesta más que no haberlo empezado. Lo que un
 *  agente dejó listo para decidir va arriba de todo. */
export function pendientes(d: Dia, pestana = ''): Pendiente[] {
    const hoy = Date.parse(`${d.fecha || new Date().toISOString().slice(0, 10)}T00:00:00`);
    // lo de un proveedor con pestaña propia (un feed) no es un pendiente: va a su pestaña
    return d.pendientes
        .filter(f => !f.hecho && (f.pestana ?? '') === pestana)
        .map(f => {
            const cuando = f.cuando ?? '';
            const dias = cuando ? Math.round((Date.parse(cuando.slice(0, 10) + 'T00:00:00') - hoy) / 86400000) : null;
            const enCurso = !!f.en_curso;
            // lo que un agente dejó listo para decidir va arriba de todo: es lo más rápido de
            // despachar, y esperando se pudre
            const avance = (f.avance ?? '').split(' ')[0].split(':')[0];
            return {
                fila: f, ref: f.ref || f.id, texto: f.texto, hilo: f.hilo ?? '', cuando, dias, enCurso, avance,
                // la prioridad manda (de a 100.000 días); la fecha solo desempata dentro de ella
                urgencia: avance ? -1e9 + (dias ?? 0) / 1000
                    : (f.prioridad ?? 2) * 1e5 + (dias === null ? 5e4 : Math.max(-4e4, Math.min(4e4, dias))) - (enCurso ? 0.5 : 0),
                urgente: avance ? true : dias !== null ? dias <= 7 : enCurso,
            };
        })
        // en una pestaña de proveedor (un feed) manda el orden del proveedor, que sabe cuál va primero
        .sort((a, b) => pestana ? 0 : a.urgencia - b.urgencia || a.ref.localeCompare(b.ref));
}

/** Las que todavía no toca mostrar, la que aparece antes primero: no van con las pendientes en ninguna lista de trabajo ni en
 *  sus cuentas; donde faltan se dice cuántas son, y se pueden ver. */
export function proximas(d: Dia): Pendiente[] {
    return pendientes({ ...d, pendientes: d.proximas ?? [] }).map(p => ({ ...p, aparece: p.fila.aparece ?? '' }))
        .sort((a, b) => a.aparece.localeCompare(b.aparece) || a.urgencia - b.urgencia);
}

/** Las pendientes y las próximas: para encontrar una por su id, no para contar. */
export const todasDe = (d: Dia): Pendiente[] => [...pendientes(d), ...proximas(d)];

/** Las que se cerraron por deducción y nadie ha confirmado, la última arriba. Ya no vencen. */
export function cierres(d: Dia): Pendiente[] {
    return pendientes({ ...d, pendientes: (d.cierres ?? []).map(f => ({ ...f, hecho: false, cuando: null })) })
        .sort((a, b) => (b.fila.cierre?.fecha ?? '').localeCompare(a.fila.cierre?.fecha ?? '') || a.ref.localeCompare(b.ref));
}

/** ¿Lo dejó la persona misma? `de` con uno de sus nombres (`esMiNombre`), o «yo». Vacío no: no se sabe quién. */
export const delaPersona = (de: string | undefined): boolean => !!de?.trim() && (normalizar(de) === 'yo' || esMiNombre(de));

/** El orden de una pestaña de lectura (un feed: un proveedor con `vista = "lectura"`): primero lo que se mandó la persona
 *  misma (`de`), después por prioridad (alta, media, baja, sin prioridad) y, dentro de cada una, lo más nuevo arriba
 *  (`fecha`; lo que no la dice, después, en el orden del proveedor). Si ninguna fila dice quién la dejó ni su prioridad,
 *  el orden del proveedor, tal cual. No corta nada: todo lo que el proveedor entrega. */
export function ordenLectura(lista: Pendiente[]): Pendiente[] {
    if (!lista.some(p => !!p.fila.de?.trim() || (p.fila.prioridad !== undefined && p.fila.prioridad !== null))) return lista;
    const clave = (p: Pendiente) => ({
        suya: delaPersona(p.fila.de) ? 0 : 1,
        pri: typeof p.fila.prioridad === 'number' ? p.fila.prioridad : 9,
        fecha: p.fila.fecha ?? '',
    });
    // sort es estable: a igual clave, el orden del proveedor
    return lista.map(p => ({ p, k: clave(p) }))
        .sort((a, b) => a.k.suya - b.k.suya || a.k.pri - b.k.pri
            || (a.k.fecha === b.k.fecha ? 0 : !a.k.fecha ? 1 : !b.k.fecha ? -1 : b.k.fecha.localeCompare(a.k.fecha)))
        .map(x => x.p);
}

// ───────────────────────── el dibujo ─────────────────────────

/** Abre una sección del dashboard: su color, su nombre, una cuenta y, a la derecha, sus
 *  atajos y pistas (html de `atajo`/`pista`). Se cierra con `</section>`. El color va en
 *  `--c`, y lo heredan sus filas y el hover de sus atajos. */
export function seccion(nombre: string, color: string, cuenta = '', derecha = ''): string {
    return `<section class="bloque" style="--c: var(--${color})"><h2 class="sec"><span class="marca"></span>`
        + `${esc(nombre)}${cuenta ? `<span class="cuenta">${esc(cuenta)}</span>` : ''}`
        + `${derecha ? `<span class="acciones">${derecha}</span>` : ''}</h2>`;
}

/** Abre el cuerpo de una pantalla entera: una sección sin cabecera, porque su nombre, lo que resume y sus acciones van
 *  en la barra (componentes/pantalla.ts, la pone el núcleo). La tinta en `--c` la heredan sus filas y el hover de sus
 *  atajos. Se cierra con `</section>`. */
export function cuerpo(color: string): string {
    return `<section class="bloque" style="--c: var(--${color})">`;
}

/** Un atajo: la tecla y lo que hace, clicable. El mismo en todas partes: en la cabecera, en
 *  los títulos de sección, arriba del día y en las pestañas de sección. */
export function atajo(tecla: string, nombre: string, accion: string, valor = '', titulo = ''): string {
    // sin tecla (la suya es de otra cosa): solo con un clic
    return `<a class="atajo" data-accion="${esc(accion)}"${valor ? ` data-valor="${esc(valor)}"` : ''}`
        + `${titulo ? ` title="${esc(titulo)}"` : ''}>${tecla ? `<kbd>${esc(tecla)}</kbd>` : ''}<span>${esc(nombre)}</span></a>`;
}

/** Lo mismo, pero solo dice: una tecla que funciona sin ser un botón (`/`, `1–9`). */
export function pista(tecla: string, nombre: string): string {
    return `<span class="atajo pista"><kbd>${esc(tecla)}</kbd><span>${esc(nombre)}</span></span>`;
}

/** Quién es la persona de esta máquina (`telar config --json`): cómo la nombra una tarea a su nombre. La pone la vista al
 *  leer la configuración. */
export const yo = { persona: '', nombres: [] as string[] };

/** Cómo se nombra la persona de esta máquina en lo que la página les escribe a los agentes y en sus notas: su
 *  primer nombre («Ana», de git o de `[persona] nombre`), o su nombre en el bus con mayúscula. */
export const miNombre = (): string =>
    yo.nombres.find(Boolean)?.split(' ')[0] ?? (yo.persona ? yo.persona[0].toUpperCase() + yo.persona.slice(1) : 'la persona');

/** ¿Es mi nombre? Con uno de los míos: la primera palabra basta («Ana» y «Ana Pérez», «Anabel» con el nombre de git
 *  «Anabel Pérez»), pero entera («Anastasia» no es «Ana»). Vacío, no. Que una tarea lleve mi nombre no la hace mía: `esMia`. */
export function esMiNombre(dueno: string): boolean {
    if (!dueno.trim()) return false;
    const primera = (t: string) => normalizar(t).split(/\s+/)[0] ?? '';
    const d = primera(dueno);
    return [yo.persona, ...yo.nombres].some(n => !!n && primera(n) === d);
}

/** ¿Es mía? Lo dice telar (`mia`, telar.mias), que sabe de las decisiones: la que tiene un impedimento que me toca, espera
 *  una decisión mía o es mi trabajo propio en un repositorio donde lo tengo. La que no dice de quién es, la de un agente, la de un tercero o la de otra persona, no; una casilla de un
 *  documento, tampoco. Una próxima lo es si lo será el día que aparezca (`sera_mia`). */
export const esMia = (f: { mia?: boolean; sera_mia?: boolean }): boolean => f.mia === true || f.sera_mia === true;

/** En qué grupo va una tarea en la lista «por clase», y en ese orden: las de cadencia, sean de quien sean, no se mezclan con lo que
 *  pide la mano; de las demás, las mías, las de un agente, y el resto (de otra persona, esperando a alguien, o que no dice). */
export type Grupo = 'persona' | 'agente' | 'cadencia' | '';
export const grupoDe = (f: { mia?: boolean; sera_mia?: boolean; clase_tarea?: string; quien_la_tiene?: string }): Grupo =>
    (f.clase_tarea === 'cadencia' ? 'cadencia' : esMia(f) ? 'persona' : f.quien_la_tiene === 'agente' ? 'agente' : '');

/** Por qué una fila está fuera de formato, en una frase corta («no dice de quién es», «copia la tarea T620»); '' si lo
 *  cumple. Lo dice telar (`fuera_de_formato`, docs/contratos.md); un telar de antes no lo manda, y entonces una casilla de
 *  un documento sin responsable lo está igual: no dice de quién es. Una tarea (con ficha o de un proveedor) nunca. */
export function fueraDe(f: { dueno?: string; ficha?: boolean; proveedor?: string; fuera_de_formato?: string }): string {
    if (f.ficha || f.proveedor) return '';
    if (f.fuera_de_formato !== undefined) return f.fuera_de_formato;
    return (f.dueno ?? '').trim() ? '' : 'no dice de quién es';
}

/** Lo que una fila lleva para el filtro por responsable, como los `datos` de un ítem (componentes/item.ts): de quién es, si es
 *  mía y si está fuera de formato (`fueraDe`). */
export function duenoDe(f: { dueno?: string; mia?: boolean; sera_mia?: boolean; ficha?: boolean; proveedor?: string; fuera_de_formato?: string }): Record<string, string> {
    return { dueno: f.dueno ?? '', mia: esMia(f) ? '1' : '0', fuera: fueraDe(f) ? '1' : '0' };
}

/** El grupo «responsable» de los filtros de una lista (componentes/filtros.ts): las mías (`esMia`), las demás y las fuera de
 *  formato, cada una con su cuenta. **«las demás» reemplaza a «de otros»** (24-dic-2026): no son solo las de otra persona, sino
 *  todo lo que hoy no me espera (de un agente, de un tercero, del equipo, sin dueño, las casillas). **«fuera de formato»
 *  reemplaza a «sin responsable»** (14-dic-2026): lo que no cumple el formato de una casilla (no dice de quién es, o solo copia
 *  una tarea) no se adivina ni se esconde, y no cuenta en las otras ni en «todas»; se ve solo con su filtro (vista.ts,
 *  `pasaDueno`). Sin «todas»: otro clic en la que rige la suelta. Si todas son mías no hay nada que filtrar: null. */
export function grupoDuenos(filas: { dueno?: string; mia?: boolean; ficha?: boolean; proveedor?: string; fuera_de_formato?: string }[]): GrupoFiltro | null {
    const fuera = filas.filter(f => !!fueraDe(f)).length;
    const demas = filas.filter(f => !fueraDe(f) && !esMia(f)).length;
    if (!demas && !fuera) return null;
    return { clave: 'dueno', nombre: 'responsable', activa: '', opciones: [
        { clave: 'mias', nombre: 'mías', cuenta: filas.length - demas - fuera,
            ayuda: 'las mías: las que solo yo puedo hacer (dicen qué se lo impide a un agente) y las que esperan una decisión mía' },
        { clave: 'otros', nombre: 'las demás', cuenta: demas,
            ayuda: 'las demás: las tiene un agente, un tercero o el equipo, o no dicen quién; también las casillas de los documentos' },
        { clave: 'fuera', nombre: 'fuera de formato', cuenta: fuera,
            ayuda: 'fuera de formato: casillas que no dicen de quién son (ni la línea ni su documento) o que solo copian una '
                + 'tarea. No cuentan en las otras: se corrigen en su documento' },
    ] };
}

/** La lista vacía de «mías», cuando hay otras: que no se lea como «no hay nada que hacer». Dice quién tiene las demás y las
 *  muestra con un clic. `filtrada`: hay una búsqueda u otro filtro puesto, y las `demas` son las que también calzan. */
export function vaciaDeMias(demas: number, filtrada: boolean): string {
    const una = demas === 1;
    const texto = filtrada ? `ninguna de las tuyas calza; de las demás, ${demas}`
        : `ninguna te espera a ti: ${una ? 'la otra la tiene' : `las otras ${demas} las tienen`} agentes, terceros o el equipo, o ${una ? 'no dice' : 'no dicen'} quién`;
    return `${esc(texto)} ${atajo('', una ? 'verla' : 'verlas', 'ver-demas', '', 'las demás, en el filtro «responsable»')}`;
}

/** El interruptor de las próximas en los filtros de una lista: cuántas son, y un clic las suma al final (otro las quita). Sin
 *  ninguna, null. */
export function grupoProximas(cuantas: number): GrupoFiltro | null {
    return cuantas ? { clave: 'ver', nombre: 'ver', activa: '', opciones: [{ clave: 'proximas', nombre: cuantas === 1 ? 'próxima' : 'próximas', cuenta: cuantas,
        ayuda: 'próximas: todavía no toca, porque dicen desde qué día se muestran (`desde`). Ese día aparecen solas; un clic las suma '
            + 'al final de la lista' }] } : null;
}

/** El grupo «clase» de los filtros de una lista de tareas: de qué nacen. Si ninguna es de cadencia no hay nada que separar: null. */
export function grupoClases(clases: string[]): GrupoFiltro | null {
    const cadencia = clases.filter(c => c === 'cadencia').length;
    return cadencia ? { clave: 'clase', nombre: 'clase', activa: '', opciones: [
        { clave: 'contingencia', nombre: 'contingencia', cuenta: clases.length - cadencia, ayuda: 'las de siempre: nacen de algo que pasó' },
        { clave: 'cadencia', nombre: 'cadencia', cuenta: cadencia,
            ayuda: 'las que nacen del ritmo de su proyecto: preparar una sesión, un hito, una entrega' },
    ] } : null;
}

/** La lista vacía, cuando hay próximas que calzan con lo que se busca o se filtra: cuántas, y un clic las muestra. */
export const vaciaConProximas = (n: number): string =>
    `${n === 1 ? 'nada para hoy, y una próxima' : `nada para hoy, y ${n} próximas`} ${atajo('', n === 1 ? 'verla' : 'verlas', 'ver-proximas', '', 'las que todavía no toca')}`;

/** El grupo «mundo» de los filtros de una lista de tareas: cada mundo con su cuenta, el más grande primero. Con uno solo
 *  (o sin `[mundos]`) no hay nada que filtrar: null. El script lo aplica a toda `.tarea` con `data-mundo` de la vista. */
export function grupoMundos(mundos: string[]): GrupoFiltro | null {
    const cuenta = new Map<string, number>();
    for (const m of mundos) if (m) cuenta.set(m, (cuenta.get(m) ?? 0) + 1);
    if (cuenta.size < 2) return null;
    return { clave: 'mundo', nombre: 'mundo', activa: '',
        opciones: [...cuenta].sort((a, b) => b[1] - a[1]).map(([m, n]) => ({ clave: m, nombre: m, cuenta: n, ayuda: `del mundo «${m}»` })) };
}

/** Una fecha relativa en pocas letras: `-39d` vencida, `hoy`, `mañana`, `3d`. */
export function plazo(dias: number | null): string {
    if (dias === null) return '<span></span>';  // la celda va igual: sin ella, lo de al lado se corre
    if (dias < 0) return `<span class="venc">${dias}d</span>`;
    if (dias === 0) return '<span class="pronto">hoy</span>';
    if (dias === 1) return '<span class="pronto">mañana</span>';
    return `<span class="dim">${dias}d</span>`;
}
