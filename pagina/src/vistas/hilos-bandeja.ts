// La bandeja de la barra de hilos: qué queda a la vista y qué se pliega detrás de un contador. Lo que vistas/hilos.ts
// decide antes de dibujar, sin tocar la página (así se prueba en Node: npm run prueba:barra).
//
// Dónde va cada hilo (espera a la persona, trabaja o está quieto) lo dice telar (telar.bandeja, el campo `bandeja` de cada
// hilo). La página solo le descuenta lo que se acaba de ver en ella (`alDia`), que el servidor sabe unos segundos después.
//
// Un proyecto es una sola fila (`agrupar`): su hilo de proyecto, con los demás de la misma unidad plegados en ella. Los que
// esperan, y el que se mira, salen debajo aunque la fila esté plegada. El grupo entero va donde va el más urgente de los
// suyos (`separar`): a la vista si espera, trabaja, se mira o tuvo actividad hace poco; si no, en «quietos» o, los que no son
// de ninguna unidad, en «sin proyecto». Hace poco: hasta la hora que dice telar (`hasta`, `[hilos] quieto_tras`: 30 minutos
// desde lo último que pasó en él), que la página compara con su reloj (`sigueALaVista`).
//
// Una fila no cambia de lugar porque cambia su estado: entre esperar y trabajar queda donde está, en el orden que se le da a
// `agrupar`, y solo se mueve al entrar o salir de los quietos. Que su agente termine no la mueve: sigue ahí, tenue. Lo que dice el estado es el color (`esTenue`).

import { anidar } from './hilos-familia';

export type EstadoBandeja = 'espera' | 'trabaja' | 'quieto';
/** Por qué espera, como lo dice telar.bandeja: `respuesta` es que terminó y no se ha visto. */
export type PorQue = 'permiso' | 'pregunta' | 'confiar' | 'espera' | 'decision' | 'respuesta' | 'escrito';
/** Una decisión que planteó un hilo y sigue esperando, lo poco que viaja con su bandeja (telar.bandeja.resumen): su dirección,
 *  su título, de qué trata (`sobre`, una dirección que se abre) y cuándo vence (ISO), los dos "" si no dicen. */
export interface DecisionDeHilo { direccion: string; titulo: string; sobre: string; vence: string }
/** `decisiones`, si espera por una; un telar de antes no las manda (se sabe solo que hay alguna). `hasta`: hasta cuándo sigue a
 *  la vista aunque ni espere ni trabaje (ISO con zona); sin él, ya no. */
export interface DeBandeja { estado: EstadoBandeja; por: PorQue[]; decisiones?: DecisionDeHilo[]; hasta?: string }

/** Si uno quieto sigue a la vista: tuvo actividad hace poco. */
export const sigueALaVista = (b: DeBandeja, ahora = Date.now()): boolean => b.estado === 'quieto' && !!b.hasta && Date.parse(b.hasta) > ahora;

/** En cuántos ms se pliega el próximo de estos, para volver a dibujar a esa hora; undefined si ninguno. */
export function proximoQuieto(l: readonly (DeBandeja | null | undefined)[], ahora = Date.now()): number | undefined {
    const faltan = l.map(b => (b?.hasta ? Date.parse(b.hasta) - ahora : NaN)).filter(x => x > 0);
    return faltan.length ? Math.min(...faltan) : undefined;
}

const URGENCIA: Record<EstadoBandeja, number> = { espera: 0, trabaja: 1, quieto: 2 };
/** El más urgente de varios; sin ninguno, quieto. */
export const masUrgente = (estados: readonly EstadoBandeja[]): EstadoBandeja =>
    estados.reduce<EstadoBandeja>((a, b) => (URGENCIA[b] < URGENCIA[a] ? b : a), 'quieto');

/** Dónde va un hilo ahora: lo que dijo telar, sin la respuesta que se acaba de ver aquí (`visto`). De una lista que no lo trae
 *  (la que se recuerda de un telar de antes), por su atención. */
export function alDia(h: { bandeja?: DeBandeja | null; atencion?: string }, visto: boolean): DeBandeja {
    const b: DeBandeja = h.bandeja ?? (h.atencion === 'espera' ? { estado: 'espera', por: ['espera'] }
        : h.atencion === 'termino' && !visto ? { estado: 'espera', por: ['respuesta'] }
        : { estado: h.atencion === 'trabajando' ? 'trabaja' : 'quieto', por: [] });
    if (!visto || !b.por.includes('respuesta')) return b;
    const por = b.por.filter(x => x !== 'respuesta');
    return { estado: por.length ? 'espera' : 'quieto', por, ...b.decisiones ? { decisiones: b.decisiones } : {},
        ...b.hasta ? { hasta: b.hasta } : {} };
}

/** Lo que espera un hilo, en palabras cortas, para su globo (a la vista, la clase la dice su círculo: componentes/senales.ts,
 *  `claseDeEspera`): una por cada cosa de su `por`, en su orden (el de telar.bandeja.POR). De una decisión, su título y, si son
 *  más, «(y N más)» (sin títulos, un telar de antes, «una decisión»); de lo que pide su agente, lo que pide, si se sabe. */
export function queEspera(b: Pick<DeBandeja, 'por' | 'decisiones'>, espera?: { clase?: string; pide?: string } | null): string[] {
    const pide = (espera?.pide ?? '').replace(/\s+/g, ' ').trim();
    const dice = (por: PorQue): string => {
        switch (por) {
            case 'permiso': return pide ? `pide permiso: ${pide}` : 'pide permiso';
            case 'pregunta': return pide ? `pregunta: ${pide}` : 'te pregunta algo';
            case 'confiar': return 'espera que confíes en una carpeta';
            case 'espera': return pide || 'algo que no dijo';
            case 'decision': {
                const d = b.decisiones ?? [];
                return d.length ? `${d[0].titulo}${d.length > 1 ? ` (y ${d.length - 1} más)` : ''}` : 'una decisión';
            }
            case 'respuesta': return 'respuesta sin ver';
            case 'escrito': return 'algo escrito sin mandar';
            default: return '';
        }
    };
    return b.por.map(dice).filter(Boolean);
}

/** Lo que se le pregunta a cada fila. */
export interface Preguntas<T> {
    nombre: (f: T) => string;
    padre: (f: T) => string | undefined;
    /** la ruta de su unidad; "" si de ninguna */
    unidad: (f: T) => string;
    /** si puede ser el hilo de su unidad (telar.hilo_unidad): la fila del proyecto es la suya */
    deUnidad: (f: T) => boolean;
    estado: (f: T) => EstadoBandeja;
    /** el que la persona tiene abierto: no se pliega */
    abierto: (f: T) => boolean;
    /** uno quieto con actividad hace poco (`sigueALaVista`): su grupo no se pliega */
    reciente: (f: T) => boolean;
}

/** Una fila de un grupo, bajo su cabeza. `hondo`: cuánto se corre; `padre`: la fila de la que cuelga de verdad (sin ella, es otro
 *  hilo de la misma unidad, que no lleva «↳»); `aLaVista`: sale aunque la fila del proyecto esté plegada. */
export interface Suya<T> { fila: T; hondo: number; padre?: T; aLaVista: boolean }

export interface Grupo<T> {
    /** con qué se recuerda si está abierto: la unidad o, sin ella, el nombre de su cabeza */
    clave: string;
    cabeza: T;
    suyas: Suya<T>[];
    /** cuántas quedan plegadas en su fila, y el estado más urgente de esas */
    plegadas: number;
    dePlegadas: EstadoBandeja;
    /** el más urgente de todos los suyos */
    estado: EstadoBandeja;
    /** si alguno es el que se mira */
    abierto: boolean;
    /** si alguno tuvo actividad hace poco */
    reciente: boolean;
}

/** Los hilos, un grupo por proyecto, en el orden de su primera fila: cada árbol (un hilo y los que cuelgan de él) y, juntos, los
 *  árboles de la misma unidad. La cabeza es su hilo de proyecto; sin él, el primero, espere o no: si fuera el que espera, la fila
 *  cambiaría de hilo con cada estado. */
export function agrupar<T>(filas: readonly T[], p: Preguntas<T>): Grupo<T>[] {
    type Arbol = { raiz: T; todas: { fila: T; hondo: number; padre?: T }[] };
    const arboles: Arbol[] = [];
    for (const a of anidar(filas, p.nombre, p.padre)) {
        if (!a.hondo || !arboles.length) arboles.push({ raiz: a.fila, todas: [{ fila: a.fila, hondo: 0 }] });
        else arboles[arboles.length - 1].todas.push(a);
    }
    const porClave = new Map<string, Arbol[]>();
    for (const a of arboles) {
        const u = p.unidad(a.raiz), clave = u ? `unidad:${u}` : `hilo:${p.nombre(a.raiz)}`;
        porClave.set(clave, [...porClave.get(clave) ?? [], a]);
    }
    return [...porClave].map(([clave, suyos]) => {
        const primero = suyos.find(a => p.deUnidad(a.raiz)) ?? suyos[0];
        const cabeza = primero.raiz;
        const lista = [...primero.todas.slice(1), ...suyos.filter(a => a !== primero).flatMap(a => a.todas.map(x => ({ ...x, hondo: x.hondo + 1 })))];
        // a la vista, los que esperan y el que se mira; y sus padres, para que el «↳» siga diciendo de quién cuelgan
        const fijas = new Set<T>();
        for (const x of lista) {
            if (p.estado(x.fila) !== 'espera' && !p.abierto(x.fila)) continue;
            for (let y: typeof x | undefined = x; y && !fijas.has(y.fila); y = lista.find(z => z.fila === y!.padre)) fijas.add(y.fila);
        }
        const suyas = lista.map(x => ({ ...x, aLaVista: fijas.has(x.fila) }));
        const dentro = suyas.filter(x => !x.aLaVista).map(x => p.estado(x.fila));
        const todas = [cabeza, ...lista.map(x => x.fila)];
        return { clave, cabeza, suyas, plegadas: dentro.length, dePlegadas: masUrgente(dentro), estado: masUrgente(todas.map(p.estado)),
            abierto: todas.some(p.abierto), reciente: todas.some(p.reciente) };
    });
}

/** Si una fila de la vista va tenue: ni espera ni se mira. Cada una por lo suyo, no por lo de su grupo. */
export const esTenue = (estado: EstadoBandeja, abierto: boolean): boolean => estado !== 'espera' && !abierto;

/** Los grupos, en su lugar de la bandeja, sin cambiar su orden. */
export function separar<T>(grupos: readonly Grupo<T>[], sinProyecto: (cabeza: T) => boolean):
    { vista: Grupo<T>[]; quietos: Grupo<T>[]; sueltos: Grupo<T>[] } {
    const r = { vista: [] as Grupo<T>[], quietos: [] as Grupo<T>[], sueltos: [] as Grupo<T>[] };
    for (const g of grupos) {
        (g.estado !== 'quieto' || g.abierto || g.reciente ? r.vista : sinProyecto(g.cabeza) ? r.sueltos : r.quietos).push(g);
    }
    return r;
}
