// Quién se ve en la barra de hilos y cómo se anida: lo que vistas/hilos.ts decide antes de dibujar, sin tocar la página
// (así se prueba en Node: npm run prueba:barra).
//
// Un hilo va en HILOS si el modo puesto lo deja ver (por sus etiquetas, o las de su padre si no tiene) y el mundo puesto
// también; si no, no se ve, ni se cuenta. El que se está mirando (el mostrado) se ve siempre, y con él su familia: su
// cadena de padres, para que quede anidado bajo ellos y no suelto, y sus descendientes (hijos, nietos). No es otro mundo
// que asoma: es lo que la persona abrió. Sus hermanos, no.
//
// Un agente residente no tiene subhilos (telar.jerarquia): AGENTES es plano, y uno que todavía lo tenga de padre (de antes
// de migrar) va suelto en HILOS, sin traerlo a su familia.
//
// Dentro de cada lista, cada hilo va justo bajo su padre (`anidar`). Los que no son de ninguna unidad van en su propio grupo
// (`apartar`), y los demás dicen de cuál son, salvo que su nombre ya lo diga (`nombraUnidad`).

/** Lo que separa a un agente del resto en el nombre del hilo de una tarea suya («Secretaría › T454 …», telar.hijos). */
export const DE_TAREA = ' › ';

/** El mostrado, sus padres hasta arriba y sus descendientes, según `padres` (nombre → el del que cuelga; "" o ausente, de
 *  ninguno). Sin mostrado, nadie. Un ciclo de padres no la cuelga. */
export function familiaDe(mostrado: string | undefined, padres: ReadonlyMap<string, string>): Set<string> {
    const familia = new Set<string>();
    if (!mostrado) return familia;
    familia.add(mostrado);
    for (let p = padres.get(mostrado) ?? ''; p && !familia.has(p); p = padres.get(p) ?? '') familia.add(p);
    const hijos = new Map<string, string[]>();
    for (const [n, p] of padres) if (p && p !== n) hijos.set(p, [...hijos.get(p) ?? [], n]);
    const cola = [mostrado];
    for (let n = cola.shift(); n !== undefined; n = cola.shift()) {
        for (const x of hijos.get(n) ?? []) if (!familia.has(x)) { familia.add(x); cola.push(x); }
    }
    return familia;
}

/** Las etiquetas con que el modo mira un hilo: las suyas (`propias`, o las que se saben de él); sin ninguna, las de su
 *  padre, y así hacia arriba (hasta ocho pasos). */
export function heredadas(n: string, propias: readonly string[] | undefined, etiquetas: ReadonlyMap<string, readonly string[]>,
    padres: ReadonlyMap<string, string>): readonly string[] {
    let et = propias ?? etiquetas.get(n) ?? [], x = n;
    for (let i = 0; !et.length && i < 8; i++) { x = padres.get(x) ?? ''; if (!x) break; et = etiquetas.get(x) ?? []; }
    return et;
}

/** Lo que hace falta para repartir los hilos. */
export interface Criterio {
    /** el hilo cuya terminal se muestra */
    mostrado?: string;
    /** nombre → el hilo del que cuelga (su `padre`), de esta máquina y de las otras */
    padres: ReadonlyMap<string, string>;
    /** nombre → sus etiquetas propias */
    etiquetas: ReadonlyMap<string, readonly string[]>;
    /** los nombres de los hilos de los agentes residentes: de ellos no cuelga nadie */
    agentes?: readonly string[];
    /** si el modo puesto deja ver estas etiquetas (web/modos.ts, `seVe`) */
    modo: (etiquetas: readonly string[]) => boolean;
    /** si el mundo puesto deja ver este mundo (web/mundo.ts, `seVe`) */
    mundo: (mundo: string | undefined) => boolean;
}

export interface Reparto {
    /** el mostrado y su familia: se ven siempre */
    familia: Set<string>;
    /** si un hilo se ve, con sus etiquetas propias (si no, las que se saben de él) y su mundo */
    seVe(nombre: string, etiquetas?: readonly string[], mundo?: string): boolean;
}

export function repartir(c: Criterio): Reparto {
    // de un agente no cuelga nadie, diga lo que diga su `padre` (sus etiquetas sí se heredan: `c.padres`, abajo)
    const padres = new Map([...c.padres].map(([n, p]) => [n, c.agentes?.includes(p) ? '' : p] as [string, string]));
    const familia = familiaDe(c.mostrado, padres);
    return {
        familia,
        seVe: (n, et, mu) => familia.has(n) || (c.modo(heredadas(n, et, c.etiquetas, c.padres)) && c.mundo(mu)),
    };
}

/** Una fila puesta bajo su padre: `hondo`, cuántos niveles cuelga; `padre`, la fila de la que cuelga (si quedó bajo ella). */
export interface Anidada<T> { fila: T; hondo: number; padre?: T }

/** Cada fila justo bajo su padre, sangrada, y entre hermanas en el orden de `filas`: el orden manda solo entre las de
 *  arriba (así un hijo nuevo con prioridad 0 no queda lejos de quien lo abrió). El padre de una fila (`padreDe`) cuenta si
 *  está entre `filas` y no es ella misma; si no, la fila va arriba. Lo que queda en un ciclo de padres va al final,
 *  colgado un nivel. Dos filas con el mismo nombre: la primera. */
export function anidar<T>(filas: readonly T[], nombreDe: (f: T) => string, padreDe: (f: T) => string | undefined): Anidada<T>[] {
    const presentes = new Set(filas.map(nombreDe));
    const padre = (f: T) => { const p = padreDe(f) || ''; return p && p !== nombreDe(f) && presentes.has(p) ? p : ''; };
    const hijos = new Map<string, T[]>();
    for (const f of filas) { const p = padre(f); if (p) hijos.set(p, [...hijos.get(p) ?? [], f]); }
    const puestos = new Set<string>(), salida: Anidada<T>[] = [];
    const poner = (f: T, hondo: number, de?: T) => {
        if (puestos.has(nombreDe(f))) return;
        puestos.add(nombreDe(f));
        salida.push(de ? { fila: f, hondo, padre: de } : { fila: f, hondo });
        for (const x of hijos.get(nombreDe(f)) ?? []) poner(x, hondo + 1, f);
    };
    for (const f of filas) if (!padre(f)) poner(f, 0);
    for (const f of filas) poner(f, 1);
    return salida;
}

/** Los títulos que se repiten entre `visibles`: dos hilos con el mismo título (el de la ficha de su carpeta, «Tienda
 *  del Puerto · …») se confunden, y cada uno va con su propio nombre. */
export function repetidos(visibles: readonly string[]): Set<string> {
    const vistos = new Set<string>(), dobles = new Set<string>();
    for (const v of visibles) (vistos.has(v) ? dobles : vistos).add(v);
    return dobles;
}

/** Las filas que van en «sin proyecto» y las demás, cada una en su orden. Van las que telar dice sueltas (`sinProyecto`,
 *  telar.hilo_proyecto) y, para que queden bajo su padre, las que cuelgan de una de ellas sin ser de una unidad (un hijo
 *  efímero mientras corre, que no cuenta como suelto). */
export function apartar<T>(filas: readonly T[], nombreDe: (f: T) => string, padreDe: (f: T) => string | undefined,
    sinProyecto: (f: T) => boolean, conProyecto: (f: T) => boolean): { de: T[]; sin: T[] } {
    const porNombre = new Map(filas.map(f => [nombreDe(f), f] as const));
    const va = (f: T): boolean => {
        const vistos = new Set<T>();
        for (let x: T | undefined = f; x !== undefined && !vistos.has(x) && !conProyecto(x); x = porNombre.get(padreDe(x) || '')) {
            if (sinProyecto(x)) return true;
            vistos.add(x);
        }
        return false;
    };
    const de: T[] = [], sin: T[] = [];
    for (const f of filas) (va(f) ? sin : de).push(f);
    return { de, sin };
}

/** Un nombre como palabras sueltas, para comparar: sin tildes, mayúsculas ni signos, con un espacio a cada lado. */
const palabras = (t: string): string =>
    ` ${t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** Si el nombre con que se ve un hilo ya dice de qué unidad es: la nombra entera, por su título (lo que sigue al cliente en
 *  «Cliente · título») o por su carpeta, o es una parte de ese título («Faro» en «Faro del norte»). Por palabras enteras. */
export function nombraUnidad(visible: string, unidad: { nombre: string; ruta: string }): boolean {
    const v = palabras(visible);
    if (!v.trim()) return false;
    const titulo = palabras(unidad.nombre.split(' · ').pop() ?? '');
    const suyos = [palabras(unidad.nombre), titulo, palabras(unidad.ruta.split('/').pop()?.replace(/\.md$/, '') ?? '')].filter(x => x.trim());
    return suyos.some(x => v.includes(x)) || titulo.includes(v);
}

/** Las unidades para vincular un hilo, con las de su mundo primero y, entre las de un mismo grupo, en el orden en que vienen. */
export const delMundoPrimero = <T extends { mundo?: string }>(unidades: readonly T[], mundo: string | undefined): T[] =>
    !mundo ? [...unidades] : [...unidades.filter(u => u.mundo === mundo), ...unidades.filter(u => u.mundo !== mundo)];
