// Si los repositorios que la página lee están al día con los suyos de arriba (telar.repos_al_dia). La página muestra lo
// que hay en el disco de la máquina: si el repositorio de un equipo va atrás de su origen, se mira una copia vieja y
// parece que los cambios no se hicieron. La franja de avisos (web/avisos.ts) lo dice, uno por repositorio: «equipo: 24
// atrás · 3 sin subir» (y «equipo en servidor: …» si es de otra máquina). Al día, nada.
//
// En la lista, de cuándo es lo último de arriba, los títulos de lo que falta y de lo que no subió, y una acción:
//   - solo atrás: «traer» (POST /repos/traer: `git merge --ff-only`, que no toca lo sin commitear; si se pisaría algo,
//     no trae nada y lo dice). Después, el dashboard se relee (`Ganchos.traido`).
//   - divergió (atrás y con commits sin subir), o solo sin subir: el atajo que sincroniza, el mismo de su tecla en el
//     dashboard (`Ganchos.sincronizar`). Traer nunca rebasa.
// Nada se trae ni se sube solo.
//
// `avisosDeRepos` arma los avisos sin DOM ni red (lo prueba `npm run prueba:avisos`); `vigilar` los lee (GET
// /repos/al-dia) al cargar y al volver a la página (pidiendo que traiga lo de arriba si hace rato que no), con cada aviso
// «repos» de `/eventos` y cada minuto si la página se ve.

import * as cli from '../cli';
import * as avisos from './avisos';
import { I } from './iconos';
import * as ui from './ui';

/** Lo que el aviso le pide a la página: encargar el atajo que sincroniza, y releer lo que muestra después de traer. */
export interface Ganchos { sincronizar: (tecla: string) => unknown; traido: () => unknown }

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

/** «“uno”, “dos” y 22 más» */
function titulos(lista: readonly cli.JsonCommitRepo[], total: number): string {
    const l = lista.slice(0, TITULOS).map(c => `«${c.titulo}»`);
    const mas = total - l.length;
    return mas > 0 ? `${l.join(', ')} y ${mas} más` : l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}` : l.join('');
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
        const detalle: string[] = [];
        if (r.atras) {
            const cuando = cuandoFue(r.arriba_cuando, ahora);
            if (cuando) detalle.push(`Lo último de arriba (${r.arriba}) es de ${cuando}.`);
            detalle.push(`${r.atras === 1 ? 'Falta' : 'Faltan'}: ${titulos(r.faltan, r.atras)}.`);
        }
        if (r.sin_subir) detalle.push(`Sin subir: ${titulos(r.propios, r.sin_subir)}.`);
        if (r.falla) {
            const antes = cuandoFue(r.revisado, ahora);
            detalle.push(`No se pudo revisar arriba (${r.falla})${antes ? `: lo de arriba es lo que se sabía ${antes}` : ''}.`);
        }
        const intento = intentos.get(clave);
        if (intento && intento.arriba === r.arriba_commit) detalle.push(`Al traer: ${intento.detalle}.`);
        const lugar = r.maquina ? ` en ${r.maquina}` : '';
        const hacer = divergido
            ? `Tiene commits de aquí y de arriba: juntarlos pide rebasar, y eso no se hace desde aquí. ${atajo ? `«${atajo.nombre}» lo junta y lo sube` : 'Júntalo y súbelo con la sincronización'}.`
            : r.atras
                ? `Traer avanza la rama${lugar} con lo de arriba (git merge --ff-only): lo sin commitear no se toca y, si algo se pisaría, no trae nada y lo dice.`
                : `Lo commiteado${lugar} no está arriba: las otras máquinas no lo ven. ${atajo ? `«${atajo.nombre}» lo sube` : 'La sincronización lo sube'}.`;
        const acciones: NonNullable<avisos.Aviso['acciones']> = [];
        if (r.atras && !divergido && !trayendo.has(clave)) {
            acciones.push({ id: 'traer', texto: 'traer', ayuda: `trae ${r.atras === 1 ? 'el commit' : `los ${r.atras} commits`} de arriba (git merge --ff-only)`, hacer: () => traer(r) });
        }
        if ((divergido || !r.atras) && atajo) {
            acciones.push({ id: 'sincronizar', texto: atajo.nombre, ayuda: `encarga «${atajo.nombre}», como su tecla (${atajo.tecla}) en el dashboard`, hacer: () => sincronizar(atajo.tecla) });
        }
        const desde = Date.parse(r.atras ? r.arriba_cuando : r.propios[0]?.cuando ?? '');
        return {
            clave, nivel: divergido ? 'falla' as const : 'aviso' as const, icono: I.git, conConexion: true,
            cuando: 'hace' as const, desde: Number.isNaN(desde) ? undefined : desde,
            texto: `${nombre}: ${partes.join(' · ')}`,
            detalle: detalle.join(' '), hacer, acciones,
            ...(trayendo.has(clave) ? { curso: 'gira' as const } : {}),
        };
    });
}

// ── en la página ──

let ultimo: cli.JsonReposAlDia | undefined;
let leyendo: Promise<void> | null = null;
const intentos = new Map<string, Intento>();
const trayendo = new Set<string>();
let ganchos: Ganchos = { sincronizar: () => undefined, traido: () => undefined };

function pintar(): void {
    if (!ultimo) return;
    avisos.soloEstos('repos:', avisosDeRepos(ultimo, r => void traer(r), tecla => void ganchos.sincronizar(tecla), intentos, trayendo));
}

/** Leerlos ahora; con `revisar`, pidiendo además que se traiga lo de arriba de los que hace rato no. Sin respuesta de
 *  telar, lo que se sabía sigue (lo dice el aviso de la conexión). */
export function leer(revisar = false): Promise<void> {
    leyendo ??= (async () => {
        try {
            const r = await cli.reposAlDia(revisar);
            if (r.datos) { ultimo = r.datos; pintar(); }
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

/** Al cargar y al volver a la página, pidiendo que traiga lo de arriba; cada minuto mientras se ve, sin pedirlo (el
 *  aviso «repos» de `/eventos` lo trae al tiro cuando llega un fetch). */
export function vigilar(g: Ganchos): void {
    ganchos = g;
    void leer(true);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void leer(true); });
    setInterval(() => { if (!document.hidden) void leer(); }, 60 * 1000);
}
