// Lo que pide `?abrir=<dirección>` al cargar la página (navegador/app.ts), cuando no se puede abrir tal cual: un hilo archivado, uno
// que ya no está o un agente que se retiró. Un ícono en la pantalla de inicio del teléfono guarda esa dirección por meses, y lo
// que abre puede dejar de existir: se dice qué pasó y queda la vista normal, no un recuadro vacío.
//
// Solo decide (lo prueba `npm run prueba:interlocutor`).

import type { FotoMaquina, HiloAqui } from './donde-vive';

type Partes = { tipo: string; id: string; maquina: string };
type Foto = FotoMaquina & { archivados?: { nombre: string }[] };
/** Qué se dice, y lo que se puede ver igual (`mostrar`): la conversación de uno archivado. */
export interface Falta { dice: string; ver?: string }

/** Si lo que pide la dirección (partida: web/objeto.ts, `partir`) es un hilo archivado, aquí o en otra máquina; undefined si no lo es. */
export function archivado({ tipo, id, maquina }: Partes, aqui: string, hilos: readonly HiloAqui[], otras: readonly Foto[]): Falta | undefined {
    if (tipo !== 'hilo') return undefined;
    const suyo = !maquina || maquina === aqui ? hilos.find(h => h.nombre === id) : undefined;
    if (suyo) return suyo.archivado ? { dice: `«${id}» está archivado`, ver: id } : undefined;
    const alla = otras.filter(m => !maquina || m.nombre === maquina);
    if (alla.some(m => m.hilos.some(h => h.nombre === id))) return undefined;
    const m = alla.find(x => x.archivados?.some(h => h.nombre === id));
    return m && { dice: `«${id}» está archivado en ${m.nombre}`, ver: `rem:${m.nombre}:${id}` };
}

/** Lo que se dice de un hilo o un agente que telar no encuentra (404); undefined para lo demás, cuya vista ya lo dice. */
export function noExiste({ tipo, id, maquina }: Partes): Falta | undefined {
    if (tipo === 'hilo') return { dice: `ya no hay un hilo «${id}»${maquina ? ` en ${maquina}` : ''}: se cerró del todo o cambió de nombre` };
    if (tipo === 'agente') return { dice: `ya no hay un agente «${id}»: se retiró o cambió de nombre` };
    return undefined;
}
