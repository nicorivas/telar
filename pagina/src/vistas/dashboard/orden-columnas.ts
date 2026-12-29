// Ordenar por una columna las filas de una tabla de tareas (tabla-tareas.ts), donde sea que se muestre: la lista de «tareas», el
// detalle de un proyecto y «esperando». Las claves son los `data-*` de una fila (fila-tarea.ts, `datosFila`).

import { VUELVE } from '../../componentes/encabezado';

interface ConDatos { dataset: { readonly [k: string]: string | undefined } }

/** Compara dos filas por la columna `k`; sin columna, o iguales en ella, por su lugar en el orden de fábrica (`orden`). Lo vacío, siempre al final. */
export const compararPor = (k: string) => (a: ConDatos, b: ConDatos): number => {
    const lugar = Number(a.dataset.orden) - Number(b.dataset.orden);
    if (!k) return lugar;
    const x = a.dataset[k] || '', y = b.dataset[k] || '';
    if (x === y) return lugar;
    if (!x || !y) return x ? -1 : 1;
    if (k === 'dias' || k === 'desde') return Number(x) - Number(y);
    // el código, de mayor a menor con los números como números (lo más nuevo arriba)
    if (k === 'ref') return y.localeCompare(x, undefined, { numeric: true });
    return x.localeCompare(y);
};

/** En los encabezados de ese grupo, la columna que ordena. */
export function marcarColumna(raiz: ParentNode, grupo: string, k: string): void {
    for (const s of raiz.querySelectorAll<HTMLElement>(`.encabezado [data-orden-${grupo}]`)) {
        const si = s.getAttribute(`data-orden-${grupo}`) === k;
        s.classList.toggle('si', si);
        s.title = s.title.replace(VUELVE, '') + (si ? VUELVE : '');
    }
}
