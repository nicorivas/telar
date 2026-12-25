// El hilo que sigue en la barra (src/vistas/hilos.ts): adónde va la página cuando el que se mira deja de estar (se
// descartó desde su fila, o su terminal dice que ya no existe). El de abajo en la lista o, si era el último, el de arriba;
// sin ninguno, nadie (y quien pregunta vuelve al dashboard). Cuenta solo lo que se puede abrir: no los archivados, los
// que se están yendo, los de una máquina apagada ni los que esconde lo buscado.
//
// La fila del que se mira puede haber salido ya de la lista (la lista se releyó antes de preguntar): se usa entonces la
// última foto de la barra en que estaba, y de ella el primero que siga en la de ahora. Solo decide: la barra lee sus
// filas (`filasDe`) y la prueba (pruebas/barra.mjs) las arma de mentira.

import { partirVista } from '../web/donde-vive';

/** Una fila de la barra que lleva a un hilo: lo que la página muestra al pincharla (`clave`: «Faro», o
 *  «rem:servidor:Faro»), el hilo, y si se puede ir a ella. */
export interface FilaVecina { clave: string; hilo: string; usable: boolean }

/** Las filas de hilos de la barra, en su orden: las de aquí (`data-hilo`) y las de otra máquina (`ir-remoto`, con
 *  «máquina|hilo»). */
export function filasDe(raiz: ParentNode): FilaVecina[] {
    const filas: FilaVecina[] = [];
    for (const el of raiz.querySelectorAll<HTMLElement>('.item[data-hilo], .item[data-accion="ir-remoto"]')) {
        let clave: string, hilo: string;
        if (el.dataset.hilo) clave = hilo = el.dataset.hilo;
        else {
            const id = el.dataset.id ?? '', i = id.indexOf('|');
            if (i < 0) continue;
            hilo = id.slice(i + 1); clave = `rem:${id.slice(0, i)}:${hilo}`;
        }
        const usable = !el.hidden && !el.classList.contains('apagada') && !el.classList.contains('saliendo');
        filas.push({ clave, hilo, usable });
    }
    return filas;
}

/** Adónde ir si `que` (lo que se mira) deja de estar: la clave del siguiente en `ahora` (las filas de la barra de ahora),
 *  o el anterior si era el último; undefined si no hay otro. Si su fila ya no está en `ahora`, se busca su lugar en `antes`
 *  (la última foto en que estaba) y se elige ahí, entre los que siguen en la de ahora. */
export function vecinoDe(que: string, ahora: readonly FilaVecina[], antes: readonly FilaVecina[] = []): string | undefined {
    if (!que) return undefined;
    const { hilo } = partirVista(que);
    const es = (f: FilaVecina) => f.clave === que || f.hilo === hilo;
    const buscar = (lista: readonly FilaVecina[], vale: (f: FilaVecina) => boolean) => {
        const i = lista.findIndex(es);
        if (i < 0) return undefined;
        return (lista.slice(i + 1).find(f => !es(f) && vale(f)) ?? lista.slice(0, i).reverse().find(f => !es(f) && vale(f)))?.clave;
    };
    if (ahora.some(es)) return buscar(ahora, f => f.usable);
    const vigentes = new Set(ahora.filter(f => f.usable).map(f => f.clave));
    return buscar(antes, f => vigentes.has(f.clave));
}

/** Adónde va la página después de sacar a `hilo` de la lista (src/web/ordenes.ts, `sacar`), o undefined si se queda
 *  donde está. Solo si al empezar se lo miraba (`mirando`: aquí, «Faro», o por la clave de otra máquina, «rem:servidor:Faro»)
 *  y se lo sigue mirando (`ahora`: no se fue a otra parte mientras tanto). Archivado, a su conversación (con «retomar»);
 *  descartado, al que sigue en la lista (`vecino`) o, sin otro, al dashboard. Antes se comparaba lo mirado con el nombre a
 *  secas, y el que se miraba como «rem:…» se quedaba en su terminal, diciendo que no se pudo abrir. */
export function trasSacar(hilo: string, verbo: 'archivar' | 'cerrar' | 'olvidar', mirando: string, ahora: string, vecino?: string): string | undefined {
    if (!mirando || partirVista(mirando).hilo !== hilo || ahora !== mirando) return undefined;
    return verbo === 'archivar' ? hilo : vecino ?? 'dashboard';
}
