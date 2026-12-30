// Si los repositorios que la página lee están al día con los suyos de arriba (telar.repos_al_dia). La página muestra lo
// que hay en el disco de la máquina: si el repositorio de un equipo va atrás de su origen, se mira una copia vieja y
// parece que los cambios no se hicieron. La franja de avisos (web/avisos.ts) lo dice, uno por repositorio: «equipo: 24
// atrás · 3 sin subir» (y «equipo en servidor: …» si es de otra máquina). Al día, nada.
//
// En la lista, una fila por cada título de lo que falta (↓) y de lo que no subió (↑), lo que no se pudo, y un botón:
//   - solo atrás: «traer» (POST /repos/traer: `git merge --ff-only`, que no toca lo sin commitear; si se pisaría algo,
//     no trae nada y lo dice). Después, el dashboard se relee (`Ganchos.traido`).
//   - divergió (atrás y con commits sin subir), o solo sin subir: el atajo que sincroniza, el mismo que se
//     lanza desde ⌘K (`Ganchos.sincronizar`). Traer nunca rebasa ni junta.
// Solo se trae solo lo que declara `[al_dia] traer`: lo hace telar después de cada fetch, sin página. Si divergió y lo de
// aquí son solo commits automáticos de telar, los junta (un merge, si nada choca) y los sube; nada más se sube solo.
// El aviso dice por qué no pudo (`intento_solo`) y lo último que trajo; cuando trae, el dashboard se relee como con el
// botón, pero nunca debajo de las manos (`Ganchos.ocupada`): espera a la lectura siguiente.
//
// Un repositorio con tareas de esta máquina que quedó muy atrás se avisa además donde se miran las tareas (`copiasViejas`;
// vistas/dashboard/copia-vieja.ts): la franja dice «504 atrás», y no que faltan tareas.
//
// `avisosDeRepos` arma los avisos sin DOM ni red (lo prueba `npm run prueba:avisos`); `vigilar` los lee (GET
// /repos/al-dia) al cargar y al volver a la página (pidiendo que traiga lo de arriba si hace rato que no), con cada aviso
// «repos» de `/eventos` (web/cambios.ts) y cada minuto si la página se ve.

import * as cli from '../cli';
import * as avisos from './avisos';
import { C, I } from './iconos';
import * as cambios from './cambios';
import * as ui from './ui';

/** Lo que el aviso le pide a la página: encargar el atajo que sincroniza, releer lo que muestra después de traer, y si
 *  hay algo a medio escribir que releer sola podría perder. */
export interface Ganchos { sincronizar: (tecla: string) => unknown; traido: () => unknown; ocupada: () => boolean }

/** Lo que pasó la última vez que se trajo un repositorio y no se pudo, mientras lo de arriba siga siendo lo mismo. */
export interface Intento { arriba: string; detalle: string }

/** Cuántos títulos se dicen de cada lista. */
const TITULOS = 4;

export const claveDe = (r: Pick<cli.JsonRepoAlDia, 'maquina' | 'nombre'>) => `repos:${r.maquina}:${r.nombre}`;

/** «hoy a las 11:40», «ayer a las 9:05», «el 24-nov a las 18:30». */
export function cuandoFue(iso: string, ahora = Date.now()): string {
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return '';
    const d = new Date(t), hoy = new Date(ahora);
    const hora = avisos.hora(t);
    if (d.toDateString() === hoy.toDateString()) return `hoy a las ${hora}`;
    if (d.toDateString() === new Date(ahora - 86400000).toDateString()) return `ayer a las ${hora}`;
    const mes = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][d.getMonth()];
    return `el ${d.getDate()}-${mes} a las ${hora}`;
}

/** Los commits de una lista, una fila cada uno, y cuántos más hay. */
function titulos(lista: readonly cli.JsonCommitRepo[], total: number, icono: string, ayuda: string): avisos.DatoAviso[] {
    const l = lista.slice(0, TITULOS).map(c => ({ icono, texto: c.titulo, ayuda: `${c.titulo}\n${ayuda}` }));
    const mas = total - l.length;
    return mas > 0 ? [...l, { icono, texto: l.length ? `${mas} más` : `${mas} ${mas === 1 ? 'commit' : 'commits'}`, ayuda }] : l;
}

/** El botón del atajo que sincroniza, sin lo que hace: su nombre sin el símbolo que traiga (aquí va su ícono). */
export const botonSincronizar = (nombre: string) => ({ id: 'sincronizar', texto: nombre.replace(/^[^\p{L}\p{N}]+/u, '') || nombre, icono: I.releer,
    ayuda: `junta lo de aquí con lo de arriba y lo sube: encarga «${nombre}», como en ⌘K` });

/** Si entre dos lecturas telar trajo algo solo (si solo subió, lo que se ve no cambió). Uno que antes no estaba (una máquina que volvió) no cuenta. */
export function trajoSolo(antes: cli.JsonReposAlDia | undefined, ahora: cli.JsonReposAlDia): boolean {
    const de = new Map((antes?.repos ?? []).map(r => [claveDe(r), r.traido_solo?.cuando ?? '']));
    return ahora.repos.some(r => !!r.traido_solo?.llegaron && de.has(claveDe(r)) && de.get(claveDe(r)) !== r.traido_solo.cuando);
}

/** Por qué telar no pudo traerlo o juntarlo solo, en una frase sin punto. */
const porQueNo = (r: cli.JsonRepoAlDia): string => (r.intento_solo?.estado === 'no-subio' ? `No se subió solo: ${r.intento_solo.detalle}`
    : `${r.sin_subir ? 'No se juntó solo' : 'No se trajo solo'}: ${r.intento_solo?.detalle ?? ''}`);

/** Desde cuántos commits atrás se avisa donde se miran las tareas, y desde cuándo si son menos: un día. */
export const MUY_ATRAS = 20;
const UN_DIA = 24 * 60 * 60 * 1000;

/** Un repositorio de tareas de esta máquina que quedó atrás, como lo dice el aviso de la lista. */
export interface CopiaVieja {
    /** la del aviso de la franja (`claveDe`) */
    clave: string;
    texto: string;
    /** por qué telar no lo pudo traer solo, si lo intentó */
    porque?: string;
    ayuda: string;
    /** el botón: traer o, si divergió, el atajo que sincroniza; ninguno mientras se trae */
    accion?: { id: 'traer' | 'sincronizar'; texto: string; ayuda: string };
}

/** Los repositorios con tareas de esta máquina que quedaron tan atrás que las tareas que se ven pueden no ser las de hoy: más de
 *  `MUY_ATRAS` commits, o lo último de arriba es de hace más de un día, o telar no lo pudo traer solo. */
export function copiasViejas(datos: cli.JsonReposAlDia, intentos: ReadonlyMap<string, Intento> = new Map(),
                             trayendo: ReadonlySet<string> = new Set(), ahora = Date.now()): CopiaVieja[] {
    const atajo = datos.sincronizar;
    return datos.repos.filter(r => r.tareas && !r.maquina && r.atras > 0
        && (r.atras > MUY_ATRAS || ahora - Date.parse(r.arriba_cuando) > UN_DIA || !!r.intento_solo)).map(r => {
        const clave = claveDe(r), intento = intentos.get(clave);
        const porque = trayendo.has(clave) ? 'trayendo…' : intento && intento.arriba === r.arriba_commit ? `al traer: ${intento.detalle}`
            // sin lo que ya dice el botón («No toqué nada; esto lo junta la sincronización»)
            : r.intento_solo ? porQueNo(r).replace(/^./, x => x.toLowerCase()).replace(/\. No toqué nada.*$/s, '') : '';
        const cuando = cuandoFue(r.arriba_cuando, ahora);
        const accion: CopiaVieja['accion'] = trayendo.has(clave) ? undefined
            : !r.sin_subir ? { id: 'traer', texto: 'traer', ayuda: `trae ${r.atras === 1 ? 'el commit' : `los ${r.atras} commits`} de arriba (git merge --ff-only)` }
                : atajo ? { id: 'sincronizar', texto: atajo.nombre, ayuda: `tiene commits de aquí sin subir y de arriba: encarga «${atajo.nombre}», como en ⌘K` } : undefined;
        return { clave, texto: `${r.nombre} está ${r.atras === 1 ? '1 commit' : `${r.atras} commits`} atrás: pueden faltar tareas`, ...porque ? { porque } : {}, ...accion ? { accion } : {},
            ayuda: `las tareas de ${r.nombre} que se ven son las de la copia de esta máquina${cuando ? `; lo último de arriba (${r.arriba}) es de ${cuando}` : ''}${porque ? `
${porque}` : ''}` };
    });
}

/** Los avisos de la franja: uno por repositorio que va atrás, divergió o tiene commits sin subir. `traer` y
 *  `sincronizar` hacen lo de sus botones; `intentos`, lo que dijo el último traer que no pudo; `trayendo`, las claves
 *  que se están trayendo ahora (el aviso, con su círculo). */
export function avisosDeRepos(datos: cli.JsonReposAlDia, traer: (r: cli.JsonRepoAlDia) => void,
                              sincronizar: (tecla: string) => void, intentos: ReadonlyMap<string, Intento> = new Map(),
                              trayendo: ReadonlySet<string> = new Set(), ahora = Date.now()): avisos.Aviso[] {
    const atajo = datos.sincronizar;
    return datos.repos.filter(r => r.atras > 0 || r.sin_subir > 0).map(r => {
        const clave = claveDe(r);
        const nombre = r.maquina ? `${r.nombre} en ${r.maquina}` : r.nombre;
        const partes = [r.atras ? `${r.atras} atrás` : '', r.sin_subir ? `${r.sin_subir} sin subir` : ''].filter(Boolean);
        const divergido = r.atras > 0 && r.sin_subir > 0;
        const datos: avisos.DatoAviso[] = [];
        if (r.atras) {
            const cuando = cuandoFue(r.arriba_cuando, ahora);
            datos.push(...titulos(r.faltan, r.atras, I.traer, `falta traerlo de ${r.arriba}${cuando ? `; lo último de arriba es de ${cuando}` : ''}`));
        }
        if (r.sin_subir) datos.push(...titulos(r.propios, r.sin_subir, I.llevar, 'sin subir: las otras máquinas no lo ven'));
        if (r.falla) {
            const antes = cuandoFue(r.revisado, ahora);
            datos.push(...avisos.datoError(`no se pudo revisar arriba: ${r.falla}`, antes && `lo de arriba es lo que se sabía ${antes}`));
        }
        const intento = intentos.get(clave);
        if (intento && intento.arriba === r.arriba_commit) datos.push(...avisos.datoError(`al traer: ${intento.detalle}`));
        else if (r.intento_solo) datos.push(...avisos.datoError(porQueNo(r).replace(/^./, x => x.toLowerCase())));
        if (r.traido_solo) {
            const { llegaron, subidos } = r.traido_solo;
            const hizo = [llegaron ? `trajo ${llegaron}` : '', subidos ? `subió ${subidos}` : ''].filter(Boolean).join(' y ') || 'nada que traer';
            datos.push({ icono: I.releer, texto: `solo: ${hizo}`, meta: cuandoFue(r.traido_solo.cuando, ahora), ayuda: 'lo último que telar trajo o subió solo, en commits' });
        }
        const acciones: NonNullable<avisos.Aviso['acciones']> = [];
        if (r.atras && !divergido && !trayendo.has(clave)) {
            acciones.push({ id: 'traer', texto: 'traer', icono: I.traer, color: C.hecho, ayuda: `trae ${r.atras === 1 ? 'el commit' : `los ${r.atras} commits`} de arriba (git merge --ff-only): lo sin commitear no se toca y, si algo se pisaría, no trae nada y lo dice`, hacer: () => traer(r) });
        }
        if ((divergido || !r.atras) && atajo) {
            acciones.push({ ...botonSincronizar(atajo.nombre), hacer: () => sincronizar(atajo.tecla) });
        }
        const desde = Date.parse(r.atras ? r.arriba_cuando : r.propios[0]?.cuando ?? '');
        return {
            clave, nivel: divergido ? 'falla' as const : 'aviso' as const, icono: I.git, conConexion: true,
            cuando: 'hace' as const, desde: Number.isNaN(desde) ? undefined : desde,
            texto: `${nombre}: ${partes.join(' · ')}`,
            datos, acciones,
            ...(trayendo.has(clave) ? { curso: 'gira' as const } : {}),
        };
    });
}

// ── en la página ──

let ultimo: cli.JsonReposAlDia | undefined;
let leyendo: Promise<void> | null = null;
const intentos = new Map<string, Intento>();
const trayendo = new Set<string>();
let ganchos: Ganchos = { sincronizar: () => undefined, traido: () => undefined, ocupada: () => false };
/** telar trajo algo solo y el dashboard todavía no se relee */
let porReleer = false;

const oyentes: (() => void)[] = [];
/** Avisar cuando se releyó cómo están los repositorios, o se está trayendo uno. */
export const alCambiar = (f: () => void): void => { oyentes.push(f); };
/** Los de ahora (nada mientras no se han leído). */
export const copias = (): CopiaVieja[] => (ultimo ? copiasViejas(ultimo, intentos, trayendo) : []);
/** El botón de un aviso de la lista: traer ese repositorio, o encargar el atajo que sincroniza. */
export async function traerClave(clave: string): Promise<void> {
    const r = ultimo?.repos.find(x => claveDe(x) === clave);
    if (r && !trayendo.has(clave)) await traer(r);
}
/** El atajo que sincroniza, si la configuración tiene uno y ya se leyó. */
export const atajo = (): cli.JsonReposAlDia['sincronizar'] | undefined => ultimo?.sincronizar;
export function sincronizar(): void { if (ultimo?.sincronizar) void ganchos.sincronizar(ultimo.sincronizar.tecla); }

function pintar(): void {
    if (!ultimo) return;
    for (const f of oyentes) f();
    avisos.soloEstos('repos:', avisosDeRepos(ultimo, r => void traer(r), tecla => void ganchos.sincronizar(tecla), intentos, trayendo));
}

let leido: cambios.Numeros | undefined;

/** Leerlos ahora; con `revisar`, pidiendo además que se traiga lo de arriba de los que hace rato no. Sin respuesta de
 *  telar, lo que se sabía sigue (lo dice el aviso de la conexión). */
export function leer(revisar = false): Promise<void> {
    leyendo ??= (async () => {
        try {
            const r = await cli.reposAlDia(revisar);
            if (r.datos) {
                porReleer ||= trajoSolo(ultimo, r.datos);
                ultimo = r.datos; leido = r.numeros ?? {}; pintar();
                if (porReleer && !ganchos.ocupada()) { porReleer = false; void ganchos.traido(); }
            }
        } finally { leyendo = null; }
    })();
    return leyendo;
}

async function traer(r: cli.JsonRepoAlDia): Promise<void> {
    const clave = claveDe(r);
    const nombre = r.maquina ? `${r.nombre} en ${r.maquina}` : r.nombre;
    trayendo.add(clave);
    pintar();
    try {
        const t = await cli.reposTraer(r.nombre, r.maquina);
        if (t.datos?.estado === 'traido' || t.datos?.estado === 'al-dia') {
            intentos.delete(clave);
            ui.estado(`${nombre}: ${t.datos.estado === 'traido' ? t.datos.detalle : 'ya estaba al día'}`, 6000);
            void ganchos.traido();
        } else {
            const detalle = t.datos?.detalle ?? t.error ?? 'telar no contestó';
            intentos.set(clave, { arriba: r.arriba_commit, detalle });
            ui.estado(`${nombre}: ${detalle}`, 10000);
        }
    } finally {
        trayendo.delete(clave);
        await leer();
    }
}

/** Al cargar y al volver a la página, pidiendo que traiga lo de arriba; y cuando telar trae algo («repos», en
 *  `/eventos`). Deuda: un commit o un push hecho con git, por fuera de telar, no se numera; por eso se relee cada minuto,
 *  mientras se ve, sin pedir que traiga. */
export function vigilar(g: Ganchos): void {
    ganchos = g;
    void leer(true);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void leer(true); });
    cambios.seguir({ coleccion: 'repos', leido: () => leido, leer: () => leer() });
    setInterval(() => { if (!document.hidden) void leer(); }, 60 * 1000);
}
