// «Se guardó solo en esta máquina»: lo que la persona acaba de hacer en la página (contestar o retirar una decisión, completar,
// posponer o asignar una tarea, comentar, cambiar un campo) quedó escrito y commiteado aquí, y no subió. Sin decirlo, parecía
// hecho y las otras máquinas no lo veían.
//
// El commit va aparte y termina segundos después de la respuesta, que trae su marca (cabecera `X-Telar-Commits`, cli.ts;
// telar.solo_aqui). Aquí se pregunta por las marcas (GET /commits) hasta que terminan, unas pocas veces y cada vez más
// espaciadas. Las que subieron no dicen nada. Las que no, en un aviso abajo a la derecha, donde se confirman las acciones
// (`interfaz.avisar`): el mismo para todas, con qué fue y por qué, en una frase.
//
// Un solo aviso a la vez: varias acciones seguidas que no suben por lo mismo son uno que las cuenta, no una pila. Lo que dura
// lo dicen la franja (web/repos-al-dia.ts, web/campos-subidas.ts) y `telar doctor`.

import * as cli from '../cli';
import * as interfaz from './interfaz';

/** Cuánto se espera antes de cada pregunta (ms). Un commit suele tardar de 2 a 10 s; el de un campo, además, espera a que se
 *  cierre su ventana de deshacer. Después de la última ya no se pregunta. */
export const ESPERAS: readonly number[] = [1500, 2000, 3000, 5000, 8000, 15000, 30000, 60000];
/** cuánto se ve el aviso */
export const SE_VE = 15000;

/** Lo que dice el aviso: qué quedó aquí y por qué. Los que quedaron por lo mismo, juntos. */
export function texto(commits: readonly Pick<cli.JsonCommit, 'que' | 'motivo' | 'repo' | 'una_vez'>[]): string {
    const uno = commits.length === 1;
    const que = uno ? commits[0].que : `${commits.length} cambios`;
    const motivos = [...new Set(commits.map(c => (c.una_vez ? `${c.motivo} (en ${c.repo} se avisa una vez)` : c.motivo)).filter(Boolean))];
    return `${que ? `${que}: ` : ''}se ${uno ? 'guardó' : 'guardaron'} solo en esta máquina`
        + (motivos.length ? `\n${motivos.join('\n')}` : '');
}

/** Los repositorios donde telar no sube al tiro (`una_vez`: uno de equipo) que ya se dijeron en esta visita. Ahí ninguna acción
 *  sube al tiro, y decirlo en cada una cansa: la cuenta la lleva `telar doctor`. */
const dichos = new Set<string>();
function porDecir(c: cli.JsonCommit): boolean {
    if (!c.solo_aqui) return false;
    if (!c.una_vez) return true;
    const nuevo = !dichos.has(c.repo ?? '');
    dichos.add(c.repo ?? '');
    return nuevo;
}

/** las marcas por las que falta saber, y cuántas veces se preguntó por cada una */
const faltan = new Map<string, number>();
let reloj: ReturnType<typeof setTimeout> | undefined;
let visto: { commits: cli.JsonCommit[]; hasta: number; quitar: () => void } | undefined;

function decir(nuevos: cli.JsonCommit[]): void {
    const siguen = visto && visto.hasta > Date.now() ? visto.commits : [];
    visto?.quitar();
    const commits = [...siguen, ...nuevos];
    visto = { commits, hasta: Date.now() + SE_VE, quitar: interfaz.avisar(texto(commits), 'aviso', SE_VE) };
}

async function preguntar(): Promise<void> {
    reloj = undefined;
    const marcas = [...faltan.keys()];
    const r = await cli.commits(marcas);
    const quedaron = r.datos?.commits ?? {};
    for (const m of marcas) {
        const veces = (faltan.get(m) ?? 0) + 1;
        if (quedaron[m] || veces >= ESPERAS.length) faltan.delete(m);
        else faltan.set(m, veces);
    }
    const solos = marcas.map(m => quedaron[m]).filter(c => c && porDecir(c));
    if (solos.length) decir(solos);
    programar();
}

/** La próxima pregunta, a la espera de la marca más nueva: una sola pregunta va por todas. */
function programar(): void {
    if (!faltan.size || reloj) return;
    reloj = setTimeout(() => void preguntar(), ESPERAS[Math.min(...faltan.values())]);
}

/** Seguir los commits que lanza cada pedido de esta página. */
export function vigilar(): void {
    cli.alCommitearse(marcas => {
        for (const m of marcas) faltan.set(m, 0);
        // lo nuevo no espera el turno largo de lo de antes
        clearTimeout(reloj);
        reloj = undefined;
        programar();
    });
}
