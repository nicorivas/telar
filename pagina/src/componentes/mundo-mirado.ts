// Lo que se mira en cada mundo: al volver a un mundo, la página pasa a lo último que se miraba en él (el hilo, en la vista
// en que estaba; el dashboard, en la pestaña en que estaba), y no se queda en lo que se mira ahora. Cada mundo ("" ambos)
// guarda lo suyo en este navegador, siempre al día (web/mundo-mirado.ts); quien lo aplica es navegador/app.ts. Aquí, la
// cuenta pura de qué mostrar al entrar a un mundo, con su prueba (npm run prueba:mundo-mirado).
//
// · Con algo guardado que todavía se puede mostrar (un hilo abierto, de esa máquina, que se ve en el mundo; el dashboard;
//   la vista de un objeto), eso: le gana al salto a la vista del modo que hace el cambio de modo por mundo.
// · Con algo guardado que ya no se puede mostrar (el hilo se cerró o se archivó, su máquina no está, ya no es de ese
//   mundo), el dashboard en la vista del modo del mundo.
// · Sin nada guardado (la primera vez en ese mundo): si lo que se mira no se ve en el mundo nuevo (un hilo de otro mundo),
//   el dashboard en la vista del modo; si se ve también ahí (sin clasificar, o el mundo nuevo es ambos), se queda.
//
// El último hilo mirado (adonde vuelve poner foco desde el dashboard) también es de cada mundo: el de otro no se hereda.

/** Lo que se mira en un mundo: `que` (como lo nombra navegador/app.ts: `dashboard`, un hilo, `rem:<máquina>:<hilo>`,
 *  `obj:<dirección>`), su vista si es un hilo (`term`, `lectura`, `conv`), su pestaña si es el dashboard, y el último hilo
 *  mirado en ese mundo. */
export interface Mirado { que: string; como?: string; pestana?: string; ultimoHilo?: string }

/** Si algo se puede mostrar ahora: si existe (un hilo abierto, en una máquina que está) y si se ve con el mundo nuevo. */
export interface Estado { existe: boolean; seVe: boolean }

/** Qué hacer al entrar a un mundo: volver a lo guardado, ir al dashboard en la vista del modo, o quedarse; y cuál es el
 *  último hilo mirado en ese mundo ("" ninguno). */
export type AlEntrar = ({ hacer: 'volver'; que: string; como: string; pestana: string } | { hacer: 'modo' } | { hacer: 'quedarse' })
    & { ultimoHilo: string };

/** Lo que nunca se guarda: «compartir» (lo que el teléfono le pasó a la app al abrirla) y el visor (un archivo encima de
 *  lo que se mira, que no es una vista: `arch:`, `doc:`). */
export const guardable = (que: string): boolean => !!que && que !== 'compartir' && !que.startsWith('arch:') && !que.startsWith('doc:');

/** Si `que` es un hilo (de aquí o de otra máquina), no el dashboard ni un objeto. */
export const esHilo = (que: string): boolean => guardable(que) && que !== 'dashboard' && que !== 'config' && !que.startsWith('obj:');

/** Qué mostrar al entrar a un mundo. `guardado`: lo último que se miró en él (undefined la primera vez); `actual`: lo que se
 *  mira ahora (y `ultimoHilo`, el último hilo mirado, del mundo de donde se viene); `estado`: si una cosa se puede mostrar
 *  con el mundo nuevo puesto (el dashboard y los objetos, siempre). */
export function alEntrar(o: { guardado?: Mirado; actual: string; ultimoHilo: string; estado: (que: string) => Estado }): AlEntrar {
    const vale = (que: string | undefined): que is string => {
        if (!que || !guardable(que)) return false;
        if (!esHilo(que)) return true;
        const e = o.estado(que);
        return e.existe && e.seVe;
    };
    const hilo = (que: string | undefined) => (vale(que) && esHilo(que) ? que : '');
    const g = o.guardado;
    if (g?.que) {
        const ultimoHilo = hilo(g.ultimoHilo);
        if (!vale(g.que)) return { hacer: 'modo', ultimoHilo };
        return { hacer: 'volver', que: g.que, como: esHilo(g.que) ? g.como ?? '' : '', pestana: g.que === 'dashboard' ? g.pestana ?? '' : '',
            ultimoHilo: esHilo(g.que) ? g.que : ultimoHilo };
    }
    // la primera vez en este mundo: lo que se mira se queda si también se ve aquí (lo de otro mundo no se hereda)
    const ultimoHilo = hilo(o.ultimoHilo);
    const seVe = !esHilo(o.actual) || o.estado(o.actual).seVe;
    return seVe ? { hacer: 'quedarse', ultimoHilo: esHilo(o.actual) ? o.actual : ultimoHilo } : { hacer: 'modo', ultimoHilo };
}
