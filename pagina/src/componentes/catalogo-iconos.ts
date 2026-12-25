// El ícono en el catálogo (/componentes#icono): la letra entera, leída de web/iconos.ts (no se escribe aquí ninguna lista
// que pueda quedar atrás), y los dibujos que llevan más de un nombre. La gramática pide «una forma, un significado»: cada
// repetido está declarado abajo, como a propósito (es la misma cosa dicha en dos lugares) o por decidir; uno nuevo sin
// declarar hace fallar pruebas/componentes.mjs.

import { esc } from '../estilo';
import { ATENCION_I, ETAPA_I, I, PRIO_I } from '../web/iconos';

/** Lo que se sabe de un dibujo con varios nombres. */
export interface Repetido { nombres: string[]; decidir: boolean; por: string }

export const REPETIDOS: Repetido[] = [
    { nombres: ['agente', 'terminal'], decidir: true, por: 'un agente y la vista de terminal de un hilo son cosas distintas' },
    { nombres: ['prioridad', 'persona_dot', 'lleno', 'ATENCION_I.trabajando'], decidir: false,
        por: 'el círculo lleno: es la forma; lo que dice lo dan el lugar y la tinta («prioridad» y «persona_dot», además, no se usan)' },
    { nombres: ['vacio', 'PRIO_I.3'], decidir: false, por: 'el aro: prioridad baja' },
    { nombres: ['medio', 'PRIO_I.2'], decidir: false, por: 'el medio círculo: prioridad media' },
    { nombres: ['punto', 'PRIO_I.0'], decidir: false, por: 'el punto: sin prioridad' },
    { nombres: ['renombrar', 'editar'], decidir: false, por: 'el lápiz: renombrar es editar el nombre' },
    { nombres: ['vincular', 'direccion'], decidir: true, por: 'atar un hilo a algo, y la dirección de una cosa' },
    { nombres: ['desvincular', 'desconectado'], decidir: false, por: 'el enchufe suelto, a propósito (web/iconos.ts)' },
    { nombres: ['desarchivar', 'bandeja'], decidir: true, por: 'sacar del archivo, y lo que llega («bandeja» no se usa)' },
    { nombres: ['documento', 'libro'], decidir: true, por: 'un documento, y la lectura de un proyecto' },
    { nombres: ['hecha', 'ATENCION_I.termino'], decidir: false, por: 'la ✓: está hecho' },
    { nombres: ['fecha', 'dia'], decidir: false, por: 'el calendario: una fecha, un día' },
    { nombres: ['abierto', 'bajar'], decidir: false, por: 'la punta hacia abajo: lo plegado se abre, o un lugar más abajo' },
    { nombres: ['externo', 'enlace'], decidir: false, por: 'sale a otra parte' },
    { nombres: ['plegado', 'siguiente'], decidir: false, por: 'el ›: el lugar (una cabecera cerrada, moverse) dice cuál' },
    { nombres: ['apps', 'skill'], decidir: false, por: 'las extensiones, a propósito (web/iconos.ts)' },
    { nombres: ['herramientas', 'ETAPA_I.desarrollo'], decidir: false, por: 'las herramientas' },
    { nombres: ['campana', 'ATENCION_I.espera'], decidir: false, por: 'la campana: algo te llama' },
    { nombres: ['paquete', 'ETAPA_I.cierre'], decidir: true,
        por: 'lo que se vende (la forma productos) y la etapa de cierre (lo que se entrega): uno propio pide rehacer la letra' },
];

/** Todo lo de web/iconos.ts, por dibujo: cada glifo con sus nombres. */
export function porGlifo(): { glifo: string; nombres: string[] }[] {
    const m = new Map<string, string[]>();
    const poner = (nombre: string, glifo: string) => m.set(glifo, [...(m.get(glifo) ?? []), nombre]);
    for (const [n, g] of Object.entries(I)) poner(n, g);
    for (const [tabla, o] of [['PRIO_I', PRIO_I], ['ATENCION_I', ATENCION_I], ['ETAPA_I', ETAPA_I]] as const)
        for (const [n, g] of Object.entries(o)) poner(`${tabla}.${n}`, g);
    return [...m].map(([glifo, nombres]) => ({ glifo, nombres }));
}

const codigo = (g: string): string => g.codePointAt(0)!.toString(16);
const dibujo = (g: string): string => `<span class="cat-icono-celda"><span class="i">${g}</span></span>`;

/** #icono/letra: cada dibujo, una vez, con sus nombres. */
export function seccionLetra(): string {
    const todos = porGlifo();
    return `<section class="cat-iconos"><p class="dim">Un ícono es una acción o el nombre de una cosa, de la letra <code>iconos</code> `
        + `(<code>web/iconos.ts</code>, <code>media/css/iconos.css</code>), en su celda de dos letras. ${todos.length} dibujos. Para sumar `
        + 'uno: su código en <code>web/iconos.ts</code> y <code>python3 scripts/iconos.py</code>.</p><div class="cat-iconos-grilla">'
        + todos.map(({ glifo, nombres }) => `<span title="U+${codigo(glifo)}">${dibujo(glifo)} ${esc(nombres.join(' · '))}</span>`).join('')
        + '</div></section>';
}

/** #icono/repetidos: los que tienen más de un nombre; primero los que están por decidir. */
export function seccionRepetidos(): string {
    const glifo = new Map(porGlifo().flatMap(g => g.nombres.map(n => [n, g.glifo] as const)));
    const filas = [...REPETIDOS].sort((a, b) => Number(b.decidir) - Number(a.decidir))
        .map(r => `<tr><td>${dibujo(glifo.get(r.nombres[0]) ?? '')}</td><td>${esc(r.nombres.join(' · '))}</td>`
            + `<td>${r.decidir ? '<b>por decidir</b>' : '<span class="dim">a propósito</span>'}</td><td class="dim">${esc(r.por)}</td></tr>`).join('');
    return '<section class="cat-iconos"><p class="dim">«Una forma, un significado»: los dibujos que hoy llevan más de un nombre.</p>'
        + `<table class="cat-iconos-tabla"><tbody>${filas}</tbody></table></section>`;
}
