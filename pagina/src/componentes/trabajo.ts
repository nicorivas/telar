// Qué hilo tiene una tarea en sus manos, para decirlo en su fila (telar.trabajos): el círculo de su estado y el nombre del
// hilo. Una sola pieza para todas las listas: «tareas», táctica, la de un proyecto, la de un correo, el teléfono.
//
//     ◌  en camino a Faro        se le mandó, y su agente todavía no parte
//     ●  en curso en Faro        el hilo trabaja
//     ○  Faro te espera          se detuvo a pedirte algo
//     ◎  terminó: revisa · Faro  dejó una respuesta que no has visto; no se apaga hasta que la veas o cierres la tarea
//     ○  Faro, sin conexión      su máquina está fuera de línea: no se sabe
//
// El estado lo calcula telar de la bandeja de ese hilo (telar.bandeja) y viene con la lista de hilos (`trabajos`), así que
// la fila de la tarea y la del hilo dicen siempre lo mismo. Un clic en la pieza abre el hilo (`trabajo-ir`).

import type { Pieza } from './item';
import * as S from './senales';

export type EstadoTrabajo = 'mandada' | 'trabaja' | 'espera' | 'termino' | 'fuera';

export interface Trabajo {
    hilo: string;
    /** dónde vive, si no es aquí */
    maquina?: string;
    cuando?: string;
    estado: EstadoTrabajo;
    /** qué espera, con `espera`: permiso, pregunta, confiar, decision, espera */
    por?: string[];
    /** desde cuándo está así su agente */
    desde?: string;
    /** la clave del agente residente del que es ese hilo, si es de uno */
    agente?: string;
}

const PIDE: Record<string, string> = { permiso: 'un permiso', pregunta: 'una respuesta', confiar: 'que confíes en una carpeta', decision: 'una decisión' };

/** Lo que dice, en palabras. */
export function textoTrabajo(t: Trabajo): string {
    switch (t.estado) {
        case 'trabaja': return `en curso en ${t.hilo}`;
        case 'espera': return `${t.hilo} te espera`;
        case 'termino': return `terminó: revisa · ${t.hilo}`;
        case 'fuera': return `${t.hilo}, sin conexión`;
        default: return `en camino a ${t.hilo}`;
    }
}

function ayuda(t: Trabajo): string {
    const quien = `${t.agente ? 'el agente' : 'el hilo'} «${t.hilo}»${t.maquina ? `, en ${t.maquina}` : ''}`;
    const pide = (t.por ?? []).map(x => PIDE[x]).filter(Boolean).join(' y ');
    const que = t.estado === 'trabaja' ? `${quien} la está trabajando`
        : t.estado === 'espera' ? `${quien} espera ${pide || 'algo tuyo'}`
        : t.estado === 'termino' ? `${quien} terminó y no has visto su respuesta`
        : t.estado === 'fuera' ? `se le mandó a ${quien}, que está fuera de línea: no se sabe en qué va`
        : `se le mandó a ${quien}, que todavía no parte`;
    return `${que}\nclic: abrir el hilo`;
}

/** El círculo de su estado, para la ranura de la fila: el mismo de la fila de ese hilo en la barra. */
export function senalTrabajo(t: Trabajo): Pieza {
    const a = ayuda(t);
    return t.estado === 'trabaja' ? S.atencion('trabajando', false, a)! : t.estado === 'espera' ? S.espera(S.claseDeEspera(t.por ?? []), false, a)
        : t.estado === 'termino' ? S.atencion('termino', false, a)! : t.estado === 'fuera' ? S.inalcanzable(a) : S.viaja(a);
}

/** Las palabras, que se aprietan: abren el hilo. */
export function piezaTrabajo(t: Trabajo): Pieza {
    const { tono } = senalTrabajo(t);
    return { texto: textoTrabajo(t), tono, ayuda: ayuda(t), hace: haceTrabajo(t) };
}

/** Lo que hace un clic en cualquiera de las dos. */
export const haceTrabajo = (t: Trabajo): NonNullable<Pieza['hace']> => ({ accion: 'trabajo-ir', datos: { valor: `${t.maquina ?? ''}|${t.hilo}` } });
