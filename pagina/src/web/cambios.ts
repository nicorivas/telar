// Los cambios numerados (telar.cambios, docs/contratos.md «Los cambios»), en la página: hasta dónde va cada colección y
// hasta dónde se leyó. Cada colección (`tareas`, `hilos`, `espejos`…) tiene su número en cada máquina, que crece de a uno
// con cada cosa que se escribe; `tareas@puerto` es lo que numeró otra. Se saben por dos caminos: los avisos de `/eventos`
// (todos al conectarse, y después cada uno apenas sube) y la cabecera `X-Telar-Cambios` de lo que contesta la API (en una
// lectura, los de antes de leer; en lo que la página misma hace, los de después).
//
// Quien muestra una colección guarda los números con que la leyó, y `seguir` la vuelve a leer solo si quedó atrás: un
// aviso de algo que ya se tiene no pide nada. Una vista cuyas filas tienen dirección puede leer solo las que cambiaron
// (`leerSolo`; proyectos-lista.ts). Las tareas piden lo que les falta por su cuenta (dia.ts, `GET /cambios?desde=`). Sin DOM al
// cargar: lo prueba `npm run prueba:cambios`.

export interface Numero { n: number; /** cambia si los números empezaron de nuevo */ serie: string }
export type Numeros = Readonly<Record<string, Numero>>;

/** Hasta dónde va cada colección, de lo que se ha oído. */
let visto: Numeros = {};

const esDe = (clave: string, coleccion: string): boolean => clave === coleccion || clave.startsWith(`${coleccion}@`);

/** Los números de ahora de todas: los que tiene, por lo bajo, lo que se lea desde aquí. */
export const deTodo = (): Numeros => visto;
/** Los números de ahora de una colección, en todas las máquinas: lo que se haga hasta aquí ya está en ellos. */
export const deAhora = (coleccion: string): Numeros => soloDe(visto, coleccion);
export const soloDe = (n: Numeros, coleccion: string): Numeros =>
    Object.fromEntries(Object.entries(n).filter(([k]) => esDe(k, coleccion)));

/** Si algo leído en `leido` ya trae lo de `hasta`. Con otra serie no se comparan los números: lo trae si la suya es la
 *  que rige (los números empezaron de nuevo y se releyó después). */
export function cubre(leido: Numeros, hasta: Numeros, coleccion: string): boolean {
    return Object.entries(hasta).every(([k, h]) => {
        if (!esDe(k, coleccion)) return true;
        const a = leido[k];
        if (!a) return false;
        return a.serie === h.serie ? a.n >= h.n : visto[k]?.serie === a.serie;
    });
}

/** Las claves de una colección en que lo leído quedó atrás de lo que se sabe (`tareas`, `tareas@puerto`). */
export const atras = (leido: Numeros, coleccion: string): string[] =>
    Object.keys(visto).filter(k => esDe(k, coleccion) && !cubre(leido, { [k]: visto[k] }, coleccion));

/** Lo que dice una cabecera `X-Telar-Cambios`: `tareas=812:9f2c41ab,tareas@puerto=40:…`. undefined si no vino. */
export function deCabecera(texto: string | null | undefined): Numeros | undefined {
    if (texto === null || texto === undefined) return undefined;
    const r: Record<string, Numero> = {};
    for (const parte of texto.split(',')) {
        const m = /^([^=:,]+)=(\d+):(.+)$/.exec(parte.trim());
        if (m) r[m[1]] = { n: Number(m[2]), serie: m[3] };
    }
    return r;
}

/** Lo que dice un aviso de `/eventos`: `tareas:812:9f2c41ab`. */
export function deAviso(texto: string): Numeros {
    const m = /^([^=:,]+):(\d+):(.+)$/.exec(texto);
    return m ? { [m[1]]: { n: Number(m[2]), serie: m[3] } } : {};
}

/** Anotar números que se oyeron, y avisar a quien sigue sus colecciones. Con la misma serie manda el más alto (una
 *  respuesta lenta puede traer uno de antes); con otra, el que llega. */
export function ver(numeros: Numeros | undefined): void {
    const claves = Object.keys(numeros ?? {});
    if (!numeros || !claves.length) return;
    const nuevo: Record<string, Numero> = { ...visto };
    for (const k of claves) {
        const a = visto[k], b = numeros[k];
        if (!a || a.serie !== b.serie || b.n > a.n) nuevo[k] = b;
    }
    visto = nuevo;
    for (const s of seguidas) if (claves.some(k => esDe(k, s.coleccion))) revisar(s);
}

/** Un cambio de una colección (`GET /cambios?coleccion=`): qué cambió (vacía: no se sabe) y qué le pasó. */
export interface Cambio { direccion?: string; que?: string }

export interface Seguida {
    coleccion: string;
    /** solo lo que numera esta máquina: lo que se muestra se lee de archivos de aquí, y lo de otra llega con un pull */
    soloAqui?: boolean;
    /** los números de lo que se muestra; undefined: todavía no se lee, o no se está mostrando (se leerá al mostrarlo) */
    leido: () => Numeros | undefined;
    leer: () => Promise<unknown>;
    /** leer solo lo que cambió, que así queda al día hasta `hasta`. Sin esto, o si no se sabe qué cambió o es mucho
     *  (`TOPE_SOLO`), va `leer`, una vez */
    leerSolo?: (cambios: Cambio[], hasta: Numeros) => Promise<unknown>;
}

/** lo que cambió en una colección (`tareas`, `tareas@puerto`) después de un número: lo pone cli.ts, que es quien pide */
type Preguntar = (clave: string, desde: Numero | undefined) => Promise<{ serie: string; hasta: number; todo: boolean; cambios: Cambio[] } | undefined>;
let preguntar: Preguntar = async () => undefined;
export function preguntarCon(f: Preguntar): void { preguntar = f; }
/** con más cosas que estas, leer la colección entera sale casi lo mismo, y su dirección no cabe en un pedido */
export const TOPE_SOLO = 100;

/** lo que se espera antes de leer: una orden escribe varias cosas seguidas, y va una sola lectura */
export const JUNTAR = 120;
const seguidas = new Set<Seguida>();
const yendo = new Set<Seguida>();
const oculta = (): boolean => typeof document !== 'undefined' && document.hidden;

/** Releer lo que se muestra cuando su número sube, mientras la página se ve; al volver a ella, si quedó atrás. Devuelve
 *  cómo dejar de seguirla. */
export function seguir(s: Seguida): () => void {
    seguidas.add(s);
    return () => seguidas.delete(s);
}

/** Si alguna quedó atrás, se lee (al volver a la página; al mostrar algo que no se seguía). */
export function revisarTodas(): void { for (const s of seguidas) revisar(s); }

const clavesAtras = (s: Seguida, leido: Numeros): string[] => atras(leido, s.coleccion).filter(k => !s.soloAqui || k === s.coleccion);
const faltan = (s: Seguida): Numeros | undefined => {
    const leido = s.leido();
    return leido && clavesAtras(s, leido).length ? leido : undefined;
};

/** Leer lo que le falta a lo que se leyó con `leido`: solo lo que cambió, si se puede decir; si no, entero. */
async function releer(s: Seguida, leido: Numeros): Promise<void> {
    const claves = s.leerSolo ? clavesAtras(s, leido) : [];
    const rs = await Promise.all(claves.map(k => preguntar(k, leido[k])));
    const cambios = new Map(rs.flatMap(r => r?.cambios ?? []).map(c => [c.direccion ?? '', c]));
    if (!rs.length || rs.some(r => !r || r.todo) || cambios.has('') || cambios.size > TOPE_SOLO) { await s.leer(); return; }
    await s.leerSolo!([...cambios.values()], Object.fromEntries(claves.map((k, i) => [k, { n: rs[i]!.hasta, serie: rs[i]!.serie }])));
}

/** Leer ya lo que le falta a algo que se va a usar ahora, sin esperar un aviso. Sin nada que le falte, no pide. */
export async function ponerAlDia(s: Seguida): Promise<void> {
    const leido = faltan(s);
    if (leido) await releer(s, leido);
}

/** Lo leído en `leido`, contando un cambio que la página misma acaba de escribir y que telar confirmó (`despues`, los
 *  números de su respuesta): si la colección subió justo de a uno, es ese, y ya se muestra. Si subió más, alguien
 *  escribió entre medio: queda como estaba, y se relee. */
export function conLoPropio(leido: Numeros, despues: Numeros | undefined, coleccion: string): Numeros {
    const a = leido[coleccion], b = despues?.[coleccion];
    return b && b.n === (a?.n ?? 0) + 1 && (!a || a.serie === b.serie) ? { ...leido, [coleccion]: b } : leido;
}

function revisar(s: Seguida): void {
    if (yendo.has(s) || oculta() || !faltan(s)) return;
    yendo.add(s);
    setTimeout(async () => {
        let antes: Numeros | undefined, sigue = false;
        try {
            if (oculta() || !(antes = faltan(s))) return;
            await releer(s, antes);
            // algo cambió mientras se leía: otra vez. Si la lectura no avanzó (telar no contestó), no se insiste: lo trae
            // el próximo número, o todos los de ahora al volver la conexión
            const despues = faltan(s);
            sigue = !!despues && JSON.stringify(despues) !== JSON.stringify(antes);
        } catch { /* telar no contestó: lo mismo */ } finally {
            yendo.delete(s);
            if (sigue) revisar(s);
        }
    }, JUNTAR);
}

/** Para las pruebas: todo de nuevo. */
export function olvidarTodo(): void { visto = {}; seguidas.clear(); yendo.clear(); }
