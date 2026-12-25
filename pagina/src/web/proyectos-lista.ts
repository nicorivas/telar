// La lista de proyectos de la página: una sola copia para todas las vistas que la muestran (la pantalla de proyectos, todo,
// Táctica y su Ahora, la lista de tareas, la ficha de «Contestar»). Se pide una vez, la sigue web/cambios.ts (los documentos
// de las unidades, los perfiles, los plazos) y, al cambiar, relee solo las unidades que cambiaron y avisa a quien la usa.
//
// Quien la muestra dice cuándo se ve (`usar`) y qué hace cuando cambia; al abrirse la pone al día (`asegurar`), que compara
// números y no pide nada si no quedó atrás. Si ninguna vista que se ve la usa, lo que cambie no se pide. Dos que la piden a
// la vez comparten el pedido. Las unidades son los mismos objetos para todas: un campo guardado en la pantalla de proyectos
// ya está en las demás. Sin DOM: lo prueba `npm run prueba:proyectos-lista`.

import * as cli from '../cli';
import * as listas from './listas';
import { type Cambio, type Numeros, type Seguida, atras, conLoPropio, cubre, deAhora, deTodo, ponerAlDia, revisarTodas } from './cambios';

/** Lo que cambió en la lista. */
export interface Novedad {
    /** las unidades (su ruta) que cambiaron, llegaron o se fueron */
    rutas: ReadonlySet<string>;
    /** se leyó entera: además de las unidades pueden ser otros los campos, los tipos y los programas */
    entera: boolean;
    /** cambió algún documento (y no solo un campo, que escribe telar): sus casillas pueden ser otras */
    documentos: boolean;
}

/** Una vista que muestra la lista. */
export interface Uso {
    /** si se ve ahora: mientras alguna se vea, la lista se sigue */
    seVe: () => boolean;
    /** cambió (se vea o no la vista): repintarse, si se ve */
    alCambiar: (n: Novedad) => void;
}

type Leido = cli.Respuesta<cli.JsonProyectos>;

/** Cuánto vale la lista si ningún número dice que cambió: al abrir una vista que la usa, una más vieja se pide igual. Lo que
 *  nadie numera (un archivo tocado en su carpeta, un plazo de una fuente de afuera) no puede quedar viejo para siempre. */
export const VALE = 5 * 60_000;

let tengo: cli.JsonProyectos | undefined;
/** los números con que se leyó; undefined: no se ha leído (lo que haya es lo recordado de antes de recargar) */
let leido: Numeros | undefined;
let leidaA = 0;
/** lo que se está leyendo ahora: la lista entera, o solo unas unidades */
let entera: Promise<Leido> | undefined;
let parte: Promise<Leido> | undefined;
let poniendo: Promise<Leido | undefined> | undefined;
/** cuántos campos se están guardando ahora, y cuántos se han guardado: lo leído mientras tanto puede no traerlos */
let guardando = 0;
let guardados = 0;
let alTerminar: (() => void)[] = [];
const usos = new Set<Uso>();

/** Todo lo que trajo `GET /proyectos`: es otro objeto cada vez que cambia. undefined: todavía no hay. */
export const datos = (): cli.JsonProyectos | undefined => tengo;
/** Las unidades. */
export const lista = (): cli.JsonProyecto[] | undefined => tengo?.proyectos;
export const direccionDe = (p: cli.JsonProyecto): string => p.direccion || `proyecto:${p.ruta}`;

/** Usar la lista en una vista. Devuelve cómo dejar de usarla. */
export function usar(u: Uso): () => void {
    usos.add(u);
    return () => { usos.delete(u); };
}

const avisar = (n: Novedad): void => { for (const u of [...usos]) u.alCambiar(n); };

/** Lo que se leyó antes de recargar la página, mientras llega lo de ahora: se ve, y se pide igual. */
export function recordar(): void {
    const antes = tengo ? undefined : cli.proyectosRecordados();
    if (!antes) return;
    tengo = antes;
    listas.recibir(antes.listas, antes.proyectos);
}

/** Poner la lista entera, leída con esos números, y avisar qué cambió. */
export function recibir(d: cli.JsonProyectos, numeros: Numeros): void {
    const antes = new Map((tengo?.proyectos ?? []).map(p => [p.ruta, JSON.stringify(p)]));
    const rutas = new Set<string>();
    for (const p of d.proyectos) {
        if (antes.get(p.ruta) !== JSON.stringify(p)) rutas.add(p.ruta);
        antes.delete(p.ruta);
    }
    for (const ruta of antes.keys()) rutas.add(ruta);
    const documentos = !!leido && !cubre(leido, numeros, 'proyectos');
    tengo = d; leido = numeros; leidaA = Date.now();
    listas.recibir(d.listas, d.proyectos);
    avisar({ rutas, entera: true, documentos });
}

/** Leer sin que se cruce con un campo que se guarda: se espera a que termine, y si se guardó otro mientras se leía, se lee de
 *  nuevo, porque lo leído puede no traerlo. */
async function estable(leer: () => Promise<Leido>): Promise<{ r: Leido; numeros: Numeros }> {
    for (;;) {
        while (guardando) await new Promise<void>(listo => alTerminar.push(listo));
        const vez = guardados, antes = deTodo();
        const r = await leer();
        if (!r.datos || vez === guardados) return { r, numeros: r.numeros ?? antes };
    }
}

const COLECCIONES = ['proyectos', 'perfiles', 'fechas'];
const numerosDeAhora = (): string => JSON.stringify(COLECCIONES.map(deAhora));
/** Mientras se lee no se sigue nada (`siSeUsa`): si los números subieron entre medio, al terminar se mira si algo falta. Solo
 *  si subieron: con unos que la lectura no alcanza, se leería sin fin. */
function alLeido<T extends Leido | undefined>(leer: () => Promise<T>): Promise<T> {
    const antes = numerosDeAhora();
    return leer().then(r => { if (r?.datos && numerosDeAhora() !== antes) revisarTodas(); return r; });
}

/** La lista entera. Quien la pide mientras ya se está leyendo espera ese mismo pedido. */
export function leer(): Promise<Leido> {
    return entera ??= alLeido(() => (async () => {
        if (parte) await parte;
        const { r, numeros } = await estable(cli.proyectos);
        if (r.datos) recibir(r.datos, numeros);
        return r;
    })().finally(() => { entera = undefined; }));
}

/** Solo las unidades que cambiaron: cada una en su lugar como es ahora, la nueva se agrega y la que ya no está se va. */
async function leerSolo(cambios: Cambio[], hasta: Numeros): Promise<Leido | undefined> {
    while (entera || parte) await (entera ?? parte);
    // otra lectura ya lo trajo
    if (!tengo || !leido || cubre(leido, hasta, 'proyectos')) return undefined;
    parte = alLeido(() => (async () => {
        const dirs = new Set(cambios.map(c => c.direccion ?? ''));
        const { r } = await estable(() => cli.proyectosSolo([...dirs]));
        if (!r.datos || !tengo) return r;
        const nuevas = new Map(r.datos.proyectos.map(p => [direccionDe(p), p]));
        const rutas = new Set(r.datos.proyectos.map(p => p.ruta));
        const proyectos = tengo.proyectos.flatMap(p => {
            const dir = direccionDe(p), ahora = nuevas.get(dir);
            if (!dirs.has(dir)) return [p];
            nuevas.delete(dir); rutas.add(p.ruta);
            return ahora ? [ahora] : [];
        }).concat([...nuevas.values()]);
        tengo = { ...tengo, proyectos, campos: { ...tengo.campos, ...r.datos.campos }, programas: r.datos.programas };
        leido = { ...leido, ...hasta };
        avisar({ rutas, entera: false, documentos: cambios.some(c => c.que === 'documento') });
        return r;
    })().finally(() => { parte = undefined; }));
    return await parte;
}

/** Si no quedó atrás de nada de lo que se sigue, y no es de hace rato. */
export const alDia = (): boolean => !!leido && Date.now() - leidaA < VALE
    && !COLECCIONES.some(c => atras(leido!, c).includes(c));

/** Tenerla al día para usarla ahora: entera si no se ha leído, es de hace rato o cambió algo que es de todas (un perfil, un
 *  plazo); si no, solo las unidades que cambiaron. undefined si no había nada que pedir. */
export function asegurar(): Promise<Leido | undefined> {
    if (entera) return entera;
    if (alDia()) return Promise.resolve(undefined);
    if (!leido || Date.now() - leidaA >= VALE || ['perfiles', 'fechas'].some(c => atras(leido!, c).includes(c))) return leer();
    return poniendo ??= alLeido(() => (async () => {
        let r: Leido | undefined;
        await ponerAlDia({ ...DOCUMENTOS, leido: () => leido, leer: async () => { r = await leer(); },
            leerSolo: async (c, hasta) => { r = await leerSolo(c, hasta); } });
        return r;
    })().finally(() => { poniendo = undefined; }));
}

/** Una unidad, sin hacer esperar: la que se tiene, mientras la lista se pone al día (quien la muestra se entera con `usar`); si
 *  no está, la que llegue. */
export async function unidad(ruta: string): Promise<cli.JsonProyecto | undefined> {
    const suya = () => lista()?.find(p => p.ruta === ruta), poniendose = asegurar();
    if (!suya()) await poniendose;
    return suya();
}

const DOCUMENTOS = { coleccion: 'proyectos', soloAqui: true };
/** Los números de la lista, para seguirla: mientras la use una vista que se ve, y no se esté leyendo ni guardando un campo
 *  (al terminar se mira de nuevo). */
const siSeUsa = (): Numeros | undefined => (entera || parte || poniendo || guardando || ![...usos].some(u => u.seVe()) ? undefined : leido);

/** Lo que se sigue (web/cambios.ts): los documentos de las unidades, de los que relee solo los que cambiaron; y los perfiles
 *  (sus campos, sus tipos) y los plazos, por los que la relee entera. */
export const seguidas = (): Seguida[] => [
    { ...DOCUMENTOS, leido: siSeUsa, leer, leerSolo },
    { coleccion: 'perfiles', leido: siSeUsa, leer },
    { coleccion: 'fechas', soloAqui: true, leido: siSeUsa, leer },
];

/** Guardar un campo de una unidad. Mientras va, no se relee nada: lo que se ve es lo nuevo, y telar puede no tenerlo. Guardado,
 *  la lista ya lo trae: no se relee por lo que la página misma escribió (`conLoPropio`). */
export async function alGuardar<T extends { cambio?: boolean }>(guardar: () => Promise<cli.Respuesta<T>>): Promise<cli.Respuesta<T>> {
    guardando++; guardados++;
    try {
        const r = await guardar();
        if (r.datos?.cambio && leido) leido = conLoPropio(leido, r.numeros, 'proyectos');
        return r;
    } finally {
        if (!--guardando) for (const f of alTerminar.splice(0)) f();
        revisarTodas();
    }
}

/** Para las pruebas: como recién cargada la página. */
export function olvidar(): void {
    tengo = leido = entera = parte = poniendo = undefined;
    leidaA = guardando = guardados = 0; alTerminar = [];
    usos.clear();
}
