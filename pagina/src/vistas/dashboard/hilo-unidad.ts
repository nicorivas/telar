// El hilo de una unidad, como lo elige telar (telar.hilo_unidad): entre los vinculados a su carpeta que pueden ser el suyo
// (`de_unidad`: no los hijos, los de una rama, los efímeros ni los de un agente), el vivo de actividad más reciente; si no
// hay, el cerrado o archivado usado más recientemente que tenga conversación, que es el que se retoma al abrirla. La lista
// de proyectos ya lo trae (`hilo`, `vivo`, `hilo_en`); esto lo sigue con el modelo de los hilos, sin releerla: qué vivos
// hay, y si el que dijo telar se cerró. Cuál de los cerrados es lo sabe telar, que mira si su conversación sigue en disco.

import type { JsonHilo, JsonProyecto } from '../../cli';
import { type DeHilo, estadoHilo, senalHilo } from '../../componentes/ir-hilo';
import type { Pieza } from '../../componentes/item';

/** La máquina donde vive un hilo, si es otra; "" si es de aquí (o si no se sabe cuál). */
export const maquinaDe = (h: Pick<JsonHilo, 'remoto' | 'dueno'>): string => (h.remoto && h.remoto !== '?' ? h.remoto : h.dueno) || '';

/** Cuándo se usó por última vez, para ordenar: lo último que se le pidió o, si no se sabe, su semáforo o cuándo se miró. */
const uso = (h: JsonHilo): number => Date.parse(h.actividad || h.atencion_desde || h.visto || '') || 0;

const puede = (h: JsonHilo): boolean => h.vinculado && !!h.relativa && h.de_unidad !== false;

/** De cada carpeta, el hilo abierto de su unidad. */
export function vivosDeUnidades(hilos: readonly JsonHilo[]): Map<string, JsonHilo> {
    const de = new Map<string, JsonHilo>();
    for (const h of hilos) {
        if (!h.vivo || !puede(h)) continue;
        const otro = de.get(h.relativa);
        if (!otro || (uso(h) !== uso(otro) ? uso(h) > uso(otro) : h.nombre < otro.nombre)) de.set(h.relativa, h);
    }
    return de;
}

/** Si `h`, cerrado, sigue siendo el que se retoma en esa carpeta. */
export const sigueSiendo = (h: JsonHilo | undefined, ruta: string): boolean =>
    !!h && !h.vivo && puede(h) && h.relativa === ruta && !!h.sesiones?.length;

/** Lo de una unidad que dice cuál es su hilo y cómo está. */
type ConHilo = Pick<JsonProyecto, 'hilo' | 'vivo' | 'hilo_en' | 'hilo_dormido' | 'hilo_archivado'>;

/** A qué ruta se vincula el hilo de una unidad: su carpeta, o el archivo de una idea. */
export const rutaDeHilo = (p: Pick<JsonProyecto, 'ruta' | 'vinculo'>): string => p.vinculo ?? p.ruta;

/** El hilo de cada unidad y cómo está, puestos al día con los hilos que la página sigue (modelo.ts), sin releerlas. Uno que
 *  el modelo no tiene (vive en otra máquina, y aquí no tiene ventana) queda como lo dijo telar, salvo que aquí haya uno
 *  vivo. True si algo cambió. */
export function seguirHilos(unidades: readonly JsonProyecto[], hilos: readonly JsonHilo[]): boolean {
    const vivos = vivosDeUnidades(hilos), porNombre = new Map(hilos.map(h => [h.nombre, h]));
    let cambio = false;
    for (const p of unidades) {
        const ruta = rutaDeHilo(p);
        const dicho = p.hilo ? porNombre.get(p.hilo) : undefined;
        const h = vivos.get(ruta) ?? (sigueSiendo(dicho, ruta) ? dicho : undefined);
        if (!h && p.hilo && !dicho) continue;
        const ahora = { hilo: h?.nombre ?? '', vivo: h?.vivo ?? false, hilo_en: h ? maquinaDe(h) : '', hilo_dormido: !!h?.vivo && !!h.dormido, hilo_archivado: !!h && !h.vivo && h.archivado };
        if (ahora.hilo === p.hilo && ahora.vivo === p.vivo && ahora.hilo_en === (p.hilo_en ?? '')
            && ahora.hilo_dormido === !!p.hilo_dormido && ahora.hilo_archivado === !!p.hilo_archivado) continue;
        Object.assign(p, ahora);
        cambio = true;
    }
    return cambio;
}

const deHilo = (p: ConHilo): DeHilo => ({ hilo: p.hilo, vivo: p.vivo, dormido: p.hilo_dormido, archivado: p.hilo_archivado, maquina: p.hilo_en });

/** Cómo está su hilo (componentes/ir-hilo.ts). */
export const estadoDe = (p: ConHilo) => estadoHilo(deHilo(p));

/** Su ícono, la última ranura de su fila en todas las formas: un clic va a su hilo, lo retoma o le abre uno, sin elegirla. */
export const ranuraHilo = (p: ConHilo & Pick<JsonProyecto, 'ruta'>): Pieza => senalHilo(deHilo(p), { accion: 'proy-hilo', datos: { valor: p.ruta } });

/** Su hilo en un globo: su nombre, en qué máquina vive si es otra, y cómo está si no es abierto. "" si no tiene. */
export const diceHilo = (p: ConHilo): string =>
    p.hilo ? `${p.hilo}${p.hilo_en ? `, en ${p.hilo_en}` : ''}${p.vivo ? p.hilo_dormido ? ' (dormido)' : '' : p.hilo_archivado ? ' (archivado)' : ' (cerrado)'}` : '';

/** Lo que hace abrirla, para el globo de la acción: a qué hilo va, o qué se le abre. */
export const diceAbrir = (p: ConHilo): string =>
    !p.hilo ? 'un hilo nuevo, con el agente cargando el proyecto y sus tareas'
        : `«${p.hilo}»${p.hilo_en ? `, en ${p.hilo_en}` : ''}${p.vivo ? '' : ': sigue su última conversación'}`;
