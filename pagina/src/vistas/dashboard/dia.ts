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
import type { Trabajo } from '../../componentes/trabajo';
import { modelo } from '../../modelo';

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
    /** las que están en «algún día»: abiertas, sin fecha ni nadie que las mueva; las listas las cuentan al pie */
    algunDia?: cli.JsonFila[];
    /** con un mundo puesto, las de la persona que son de otro: no se muestran, y se cuentan (`delOtroMundo`). Lo pone el Dashboard */
    otroMundo?: cli.JsonFila[];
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

/** Todas las filas de un día: las que piden atención, las próximas, los cierres por confirmar y las de «algún día». */
export const filasDe = (d: Pick<Dia, 'pendientes' | 'proximas' | 'cierres' | 'algunDia'>): cli.JsonFila[] =>
    [...d.pendientes, ...d.proximas ?? [], ...d.cierres ?? [], ...d.algunDia ?? []];

/** Las filas en lo suyo: las que piden atención en `fecha`, las próximas (telar.ordenes.pendientes, `separar`) y los cierres por
 *  confirmar, y las de «algún día» (telar.lista_tareas, `apartar`). Lo que cambió una tarea (se pospuso, se adelantó, se reabrió) la
 *  pasa de un lado al otro. */
export function repartir(filas: cli.JsonFila[], fecha: string): Required<Pick<Dia, 'pendientes' | 'proximas' | 'cierres' | 'algunDia'>> {
    const hoy = fecha || hoyAqui(), espera = (f: cli.JsonFila) => (f.aparece ?? '') > hoy, abiertas = filas.filter(f => !f.cierre && !f.algun_dia);
    return { pendientes: abiertas.filter(f => !espera(f)), proximas: abiertas.filter(espera), cierres: filas.filter(f => f.cierre),
        algunDia: filas.filter(f => f.algun_dia && !f.cierre) };
}

/** El día con lo de un mundo: lo suyo y lo sin clasificar (`seVe`). De lo demás quedan solo las tareas de la persona, en `otroMundo`,
 *  para contarlas (docs/principios.md): lo de otro mundo que no es suyo no se ve ni se cuenta. */
export function soloDelMundo(d: Dia, seVe: (mundo: string | undefined) => boolean): Dia {
    const suyo = (xs: cli.JsonFila[] | undefined) => xs?.filter(f => seVe(f.mundo));
    return { ...d, pendientes: suyo(d.pendientes)!, proximas: suyo(d.proximas), cierres: suyo(d.cierres), algunDia: suyo(d.algunDia), agenda: suyo(d.agenda ?? undefined) ?? null,
        otroMundo: [...d.pendientes, ...d.proximas ?? []].filter(f => !seVe(f.mundo) && !f.hecho && esMia(f)) };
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
    return filasDe(d).some(sale) ? { ...d, pendientes: hechas(d.pendientes), ...d.proximas ? { proximas: hechas(d.proximas) } : {},
        ...d.algunDia ? { algunDia: hechas(d.algunDia) } : {} } : d;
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
    const j = r.datos, todas = filasDe({ pendientes: j.pendientes ?? [], proximas: j.proximas, cierres: j.cierres, algunDia: j.algun_dia });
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
        agenda: j.agenda ?? null, pendientes: j.pendientes ?? [], proximas: j.proximas ?? [], cierres: j.cierres ?? [], algunDia: j.algun_dia ?? [], declarados: j.proveedores?.declarados ?? [],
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
    /** el hilo que la tiene en sus manos y en qué va (telar.trabajos), y si lo hay. La marca `[>]` de una casilla
     *  (`fila.en_curso`) no cuenta: dice que se empezó, no que alguien la trabaje */
    trabajo?: Trabajo;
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
    // lo de un proveedor con pestaña propia (un feed) no es un pendiente: va a su pestaña. Una tarea de la persona va además aquí
    return d.pendientes
        .filter(f => !f.hecho && ((f.pestana ?? '') === pestana || !pestana && esMia(f)))
        .map(f => {
            const cuando = f.cuando ?? '';
            const dias = cuando ? Math.round((Date.parse(cuando.slice(0, 10) + 'T00:00:00') - hoy) / 86400000) : null;
            // la que se mudó sigue en el hilo que la tenía con su id de antes
            const trabajo = [f.direccion, ...(f.antes ?? []).map(x => `tarea:${x}`)].map(x => modelo.trabajoDe(x)).find(x => x), enCurso = !!trabajo;
            // lo que un agente dejó listo para decidir va arriba de todo: es lo más rápido de
            // despachar, y esperando se pudre
            const avance = (f.avance ?? '').split(' ')[0].split(':')[0];
            return {
                fila: f, ref: f.ref || f.id, texto: f.texto, hilo: f.hilo ?? '', cuando, dias, ...trabajo ? { trabajo } : {}, enCurso, avance,
                // la prioridad manda (de a 100.000 días); la fecha solo desempata dentro de ella
                // y antes que todo, las urgentes de la persona (`esUrgenteMia`): ninguna lista las corta ni las deja debajo
                urgencia: esUrgenteMia(f) ? -2e9 + Math.min(f.prioridad ?? 2, URGENTE + 1) * 1e5 + (dias === null ? 5e4 : Math.max(-4e4, Math.min(4e4, dias)))
                    : avance ? -1e9 + (dias ?? 0) / 1000
                    : (f.prioridad ?? 2) * 1e5 + (dias === null ? 5e4 : Math.max(-4e4, Math.min(4e4, dias))) - (enCurso ? 0.5 : 0),
                urgente: avance ? true : dias !== null ? dias <= 7 : enCurso,
            };
        })
        // en una pestaña de proveedor (un feed) manda el orden del proveedor, que sabe cuál va primero
        .sort((a, b) => pestana ? 0 : a.urgencia - b.urgencia || a.ref.localeCompare(b.ref));
}

/** Las pospuestas (dicen desde qué día toca, y no ha llegado), la de antes primero. En la lista de tareas van con las demás, en su lugar
 *  y con su día en la fila; donde una vista no las muestra, dice cuántas son. */
export function proximas(d: Dia): Pendiente[] {
    return pendientes({ ...d, pendientes: d.proximas ?? [] }).map(p => ({ ...p, aparece: p.fila.aparece ?? '' }))
        .sort((a, b) => a.aparece.localeCompare(b.aparece) || a.urgencia - b.urgencia);
}

/** **La lista de tareas**: todas las abiertas, también las pospuestas (`p.aparece`). De aquí sale cada vista que lista tareas; la que
 *  deja alguna fuera la cuenta (`cortar`, `diceResto`). Es lo mismo que telar.lista_tareas en Python. */
export const todasDe = (d: Dia): Pendiente[] => [...pendientes(d), ...proximas(d)];
/** Las de «algún día», que las listas cuentan al pie. */
export const deAlgunDia = (d: Dia): Pendiente[] => todasDe({ ...d, pendientes: d.algunDia ?? [], proximas: [] });
/** Con un mundo puesto, las de la persona que son de otro. */
export const delOtroMundo = (d: Dia): Pendiente[] => {
    const { pendientes: ahora, proximas: despues } = repartir(d.otroMundo ?? [], d.fecha);
    return todasDe({ ...d, pendientes: ahora, proximas: despues });
};

/** El orden de la lista: las urgentes de la persona, las vencidas (la más vencida primero), las de hoy y las demás por importancia (la
 *  urgencia de `pendientes`). No cambia la lista que recibe. */
export function ordenDeFabrica(lista: readonly Pendiente[]): Pendiente[] {
    const peso = (p: Pendiente) => (esUrgenteMia(p.fila) ? -1 : p.dias !== null && p.dias < 0 ? 0 : p.dias === 0 ? 1 : 2);
    return [...lista].sort((a, b) => peso(a) - peso(b) || (peso(a) === 0 ? (a.dias ?? 0) - (b.dias ?? 0) : 0) || a.urgencia - b.urgencia || a.ref.localeCompare(b.ref));
}

/** Las primeras `tope`, en el orden en que vienen, y todas las urgentes de la persona; y las que no caben, para decirlas (`diceResto`). */
export function cortar(lista: readonly Pendiente[], tope: number): { vistas: Pendiente[]; resto: Pendiente[] } {
    let quedan = Math.max(tope - lista.filter(p => esUrgenteMia(p.fila)).length, 0);
    const vistas = lista.filter(p => esUrgenteMia(p.fila) || quedan-- > 0);
    return { vistas, resto: lista.filter(p => !vistas.includes(p)) };
}

/** Qué se dice de una que no cabe, la primera que calza: [una, varias, cuál]. */
const RAZONES: readonly [string, string, (p: Pendiente) => boolean][] = [
    ['pospuesta', 'pospuestas', p => !!p.aparece], ['cierre por confirmar', 'cierres por confirmar', p => !!p.fila.cierre],
    ['fuera de formato', 'fuera de formato', p => !!fueraDe(p.fila)], ['vencida', 'vencidas', p => (p.dias ?? 0) < 0],
    ['sin fecha', 'sin fecha', p => p.dias === null], ['con fecha', 'con fecha', () => true],
];
/** De qué son las que no caben, cada una en una sola razón: «4 pospuestas, 8 sin fecha»; '' si no falta ninguna. */
export function diceResto(resto: readonly Pendiente[]): string {
    const n = RAZONES.map(() => 0);
    for (const p of resto) n[RAZONES.findIndex(r => r[2](p))]++;
    return RAZONES.map(([una, varias], i) => (n[i] ? `${n[i]} ${n[i] === 1 ? una : varias}` : '')).filter(Boolean).join(', ');
}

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

/** Lo que la unidad de una tarea dice de quién la lleva, si hay algo que avisar al asignarla: que su dueño es otro («su negocio:
 *  Ana Pérez»), o que ese responsable tiene un conflicto sin resolver. '' si no, o si la tiene un agente, que trabaja por él. */
export function deSuUnidad(f: { quien_la_tiene?: string; unidad?: cli.JsonDeSuUnidad }): string {
    const u = f.unidad;
    if (!u || f.quien_la_tiene === 'agente' || !(u.difiere || u.conflicto)) return '';
    return `su ${u.arquetipo}: ${u.responsable}${u.conflicto ? ', en conflicto con su otra fuente' : ''}`;
}

/** Cómo queda una tarea al darle ese dueño ('' para quitárselo), mientras telar contesta: sin uno, el responsable de su unidad, si
 *  lo hereda (telar.herencia). */
export function conDueno(f: { quien_la_tiene?: string; unidad?: cli.JsonDeSuUnidad }, dueno: string): { dueno: string; dueno_de: string; unidad?: cli.JsonDeSuUnidad } {
    const u = f.unidad;
    if (!u) return { dueno, dueno_de: '' };
    const hereda = !dueno && f.quien_la_tiene !== 'agente' && f.quien_la_tiene !== 'tercero';
    return { dueno: hereda ? u.responsable : dueno, dueno_de: hereda ? 'unidad' : '',
        unidad: { ...u, difiere: !!dueno && normalizar(dueno) !== normalizar(u.responsable) } };
}

/** ¿Es mía? Lo dice telar (`mia`, telar.mias), que sabe de las decisiones: la que tiene un impedimento que me toca, espera
 *  una decisión mía o es mi trabajo propio en un repositorio donde lo tengo. La que no dice de quién es, la de un agente, la de un tercero o la de otra persona, no; una casilla de un
 *  documento, tampoco. Una próxima lo es si lo será el día que aparezca (`sera_mia`). */
export const esMia = (f: { mia?: boolean; sera_mia?: boolean }): boolean => f.mia === true || f.sera_mia === true;

/** Desde qué prioridad es urgente una tarea de la persona (la más alta es 0): la de telar.mias, `URGENTE`. */
export const URGENTE = 1;
/** Las urgentes de la persona: las suyas de prioridad 0 o 1 y las que esperan una decisión suya. Van primero en todas las listas y
 *  ningún «+N más» las esconde (el mismo criterio que telar.mias, `es_urgente`). No depende de la fecha: la pospuesta lo es también. */
export const esUrgenteMia = (f: { mia?: boolean; sera_mia?: boolean; prioridad?: number | null; decision?: unknown }): boolean =>
    esMia(f) && (!!f.decision || (f.prioridad ?? URGENTE + 1) <= URGENTE);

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

/** Qué se ve de la lista de tareas: las mías (con que abre), las urgentes, las vencidas (las tres, de la persona) o todas. */
export type Ver = 'mias' | 'urgentes' | 'vencidas' | 'todas';
/** Si una fila va en lo que se ve, por sus `data-*` (fila-tarea.ts, `datosFila`). */
export const seVeEn = (f: { mia?: string; urgente?: string; dias?: string }, ver: string): boolean =>
    ver === 'todas' || (ver === 'urgentes' ? f.urgente === '1' : f.mia === '1' && (ver !== 'vencidas' || Number(f.dias || 0) < 0));
/** El primer grupo de los filtros de la lista (componentes/filtros.ts), a la vista. **Reemplaza a nueve** (27-dic-2026): «mías», «las
 *  demás», «mis urgentes», «todas», «por revisar», «vencidas», «deuda», «en curso» y «sin fecha», que se pisaban unos con otros. */
export const grupoVer = (): GrupoFiltro => ({ clave: 'ver', nombre: 'ver', activa: 'mias', siempre: 'mias', opciones: [
    { clave: 'mias', nombre: 'mías', cuenta: 0, ayuda: 'las que solo yo puedo hacer (dicen qué se lo impide a un agente) y las que esperan una decisión mía, también las pospuestas' },
    { clave: 'urgentes', nombre: 'urgentes', cuenta: 0, ayuda: 'las mías de prioridad 0 o 1 y las que esperan una decisión mía. Los otros filtros no cuentan mientras está puesto, y vuelven al soltarlo' },
    { clave: 'vencidas', nombre: 'vencidas', cuenta: 0, ayuda: 'las mías que ya vencieron, la más vencida arriba' },
    { clave: 'todas', nombre: 'todas', cuenta: 0, ayuda: 'también las de un agente, un tercero o el equipo, las que no dicen de quién son y las casillas de los documentos' },
] });

/** El grupo «responsable»: cada uno que tiene alguna, el que más tiene primero; «sin responsable», las que no dicen quién la hace.
 *  Uno o varios. Su clave es el `data-resp` de la fila (`respDe`). */
export function grupoResponsables(filas: readonly { dueno?: string; mia?: boolean; sera_mia?: boolean }[]): GrupoFiltro {
    const por = new Map<string, { nombre: string; cuenta: number }>();
    for (const f of filas) {
        const clave = respDe(f) || '-', x = por.get(clave) ?? { nombre: clave === '-' ? 'sin responsable' : clave === normalizar(miNombre()) ? 'yo' : f.dueno?.trim() ?? '', cuenta: 0 };
        x.cuenta++;
        por.set(clave, x);
    }
    return { clave: 'resp', nombre: 'responsable', activa: '', activas: [], opciones: [...por].sort((a, b) => Number(a[0] === '-') - Number(b[0] === '-') || b[1].cuenta - a[1].cuenta || a[0].localeCompare(b[0]))
        .map(([clave, x]) => ({ clave, ...x, ayuda: clave === '-' ? 'las que no dicen quién las hace' : `las de ${x.nombre}` })) };
}
/** De quién es una fila, para filtrarla y ordenarla: su dueño o, en una mía sin dueño escrito, yo. '' si no se sabe. */
export const respDe = (f: { dueno?: string; mia?: boolean; sera_mia?: boolean }): string => normalizar(esMiNombre(f.dueno ?? '') || !f.dueno?.trim() && esMia(f) ? miNombre() : f.dueno ?? '').trim();

/** La lista vacía de «mías», cuando hay otras: que no se lea como «no hay nada que hacer». Dice quién tiene las demás y las
 *  muestra con un clic. `filtrada`: hay una búsqueda u otro filtro puesto, y las `demas` son las que también calzan. */
export function vaciaDeMias(demas: number, filtrada: boolean): string {
    const una = demas === 1;
    const texto = filtrada ? `ninguna de las tuyas calza; de las demás, ${demas}`
        : `ninguna te espera a ti: ${una ? 'la otra la tiene' : `las otras ${demas} las tienen`} agentes, terceros o el equipo, o ${una ? 'no dice' : 'no dicen'} quién`;
    return `${esc(texto)} ${atajo('', una ? 'verla' : 'verlas', 'ver-demas', '', 'todas, también las que no son tuyas')}`;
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
