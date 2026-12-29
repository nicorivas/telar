// Lo que se vende, para filtrar las tareas por producto (25-dic-2026): de cada unidad, los productos que es o que usa. Una
// tarea es de un producto si su proyecto es ese producto o lo nombra en un campo `referencia` de su ficha (`apuntan` de
// `telar productos --json`: lo que lo usa). Se lee una vez y vale cinco minutos, como la lista de los proyectos
// (web/proyectos-lista.ts); sin productos declarados, nada, y el filtro no sale.

import * as cli from '../cli';

const VALE = 5 * 60_000;
let tengo: cli.JsonProducto[] | undefined;
let leidaA = 0;
let leyendo: Promise<void> | undefined;

/** Los productos leídos, en el orden que los da telar; [] si no hay o todavía no se leen. */
export const lista = (): readonly cli.JsonProducto[] => tengo ?? [];

/** Que estén leídos: si no (o se vencieron), los lee y, si cambió algo, llama a `alLlegar`. */
export function asegurar(alLlegar: () => void): void {
    if (leyendo || tengo && Date.now() - leidaA < VALE) return;
    leyendo = cli.productos().then(r => {
        leyendo = undefined;
        leidaA = Date.now();
        const nuevos = Array.isArray(r.datos?.productos) ? r.datos.productos : undefined;
        if (!nuevos) return;
        const antes = huella(tengo ?? []);
        tengo = nuevos;
        if (huella(nuevos) !== antes) alLlegar();
    }, () => { leyendo = undefined; });
}

/** Qué hace cambiar el filtro: cada producto, y lo que lo usa. */
const huella = (xs: readonly cli.JsonProducto[]): string =>
    JSON.stringify(xs.map(x => [x.ruta, x.titulo, Object.values(x.apuntan ?? {}).flat().map(u => u.ruta).sort()]));

/** De cada unidad (su ruta), los productos que es o que usa, en el orden de la lista. */
export function deCadaUnidad(xs: readonly cli.JsonProducto[] = lista()): Map<string, string[]> {
    const m = new Map<string, string[]>();
    const poner = (ruta: string, producto: string) => {
        const ys = m.get(ruta) ?? [];
        if (!ys.includes(producto)) m.set(ruta, [...ys, producto]);
    };
    for (const x of xs) {
        poner(x.ruta, x.ruta);
        for (const u of Object.values(x.apuntan ?? {}).flat()) poner(u.ruta, x.ruta);
    }
    return m;
}

/** Para las pruebas: olvidar lo leído. */
export function olvidar(): void { tengo = undefined; leidaA = 0; leyendo = undefined; }
