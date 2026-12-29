// El hilo de una cosa (un proyecto, un negocio, una iniciativa, un producto, una idea), en su fila: un ícono que dice cómo
// está y, con un clic, va a él, lo retoma o le abre uno.
//
//   ●  ❯_  Faro            15-dic   3       en la última ranura del inicio, junto al nombre: la primera es de la prioridad
//
// El estado va en el ícono y en su color, nunca en su tamaño: abierto, la terminal en el color del agente; dormido, la luna;
// cerrado, el de retomar; archivado, la caja; en otra máquina, el de lo remoto (en su color si allá está abierto); sin
// hilo, el «+», apagado. Lo que pasa al apretarlo lo dice su globo (`diceIr`).
//
// Aquí no se sabe de proyectos ni de telar: quien lo muestra dice qué hilo es (vistas/dashboard/hilo-unidad.ts) y qué
// corre su clic.

import { I } from '../web/iconos';
import type { Pieza, Tono } from './item';

export type EstadoHilo = 'abierto' | 'dormido' | 'cerrado' | 'archivado' | 'remoto' | 'ninguno';

/** El hilo de una cosa: su nombre ("" si no tiene), si está abierto, si duerme, si está archivado y en qué máquina vive, si
 *  es otra. */
export interface DeHilo { hilo: string; vivo?: boolean; dormido?: boolean; archivado?: boolean; maquina?: string }

export function estadoHilo(h: DeHilo): EstadoHilo {
    if (!h.hilo) return 'ninguno';
    if (h.maquina) return 'remoto';
    if (h.vivo) return h.dormido ? 'dormido' : 'abierto';
    return h.archivado ? 'archivado' : 'cerrado';
}

/** Cómo se ve cada estado. El de otra máquina, cerrado o dormido allá, va tenue (`senalHilo`). */
export const ESTADO_HILO: Record<EstadoHilo, { icono: string; tono: Tono }> = {
    abierto: { icono: I.terminal, tono: 'agente' },
    dormido: { icono: I.luna, tono: 'tenue' },
    cerrado: { icono: I.retomar, tono: 'tenue' },
    archivado: { icono: I.archivar, tono: 'tenue' },
    remoto: { icono: I.remoto, tono: 'remoto' },
    ninguno: { icono: I.nuevo, tono: 'apagado' },
};

/** Lo que hace el clic: «ir a «Faro»», «retomar «Faro» (cerrado)», «retomar «Faro» en servidor», «abrir un hilo nuevo». */
export function diceIr(h: DeHilo): string {
    const donde = h.maquina ? ` en ${h.maquina}` : '';
    if (!h.hilo) return 'abrir un hilo nuevo';
    if (h.vivo) return `ir a «${h.hilo}»${donde}${h.dormido ? ' (dormido)' : ''}`;
    return `retomar «${h.hilo}»${donde || (h.archivado ? ' (archivado)' : ' (cerrado)')}`;
}

/** El ícono, en su ranura. `hace`: lo que corre su clic, en vez del de la fila. */
export function senalHilo(h: DeHilo, hace: NonNullable<Pieza['hace']>): Pieza {
    const estado = estadoHilo(h), { icono, tono } = ESTADO_HILO[estado];
    return { icono, tono: estado === 'remoto' && (!h.vivo || h.dormido) ? 'tenue' : tono, ayuda: diceIr(h), hace };
}
