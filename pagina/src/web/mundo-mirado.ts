// Lo que se mira en cada mundo, en este navegador (localStorage, como el modo de cada mundo: web/modos.ts, `porMundo`). Uno
// por mundo, y ambos ("") con lo suyo. navegador/app.ts lo anota cada vez que muestra algo (y al cambiar de pestaña en el
// dashboard), no solo al salir del mundo: así vale aunque el cambio de mundo llegue con la página escondida o el portátil
// dormido. Qué hacer con lo guardado al entrar a un mundo: componentes/mundo-mirado.ts (`alEntrar`).

import { guardable, type Mirado } from '../componentes/mundo-mirado';

const CLAVE = 'telar.mundo.mirado';

function leer(): Record<string, Mirado> {
    try {
        const v = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as unknown;
        if (!v || typeof v !== 'object') return {};
        const out: Record<string, Mirado> = {};
        for (const [k, m] of Object.entries(v as Record<string, Partial<Mirado>>)) {
            if (m && typeof m.que === 'string' && guardable(m.que)) {
                out[k] = { que: m.que, como: String(m.como ?? ''), pestana: String(m.pestana ?? ''), ultimoHilo: String(m.ultimoHilo ?? '') };
            }
        }
        return out;
    } catch { return {}; }
}

let porMundo = leer();
let escrito = JSON.stringify(porMundo);

/** Lo último que se miró en ese mundo ("" ambos), o undefined si nunca se miró nada en él (en este navegador). */
export const de = (mundo: string): Mirado | undefined => porMundo[mundo];

/** Anotar lo que se mira en ese mundo. Lo que no se guarda (el visor, «compartir») deja lo de antes. */
export function anotar(mundo: string, m: Mirado): void {
    if (!guardable(m.que)) return;
    porMundo = { ...porMundo, [mundo]: { que: m.que, como: m.como ?? '', pestana: m.pestana ?? '', ultimoHilo: m.ultimoHilo ?? '' } };
    const json = JSON.stringify(porMundo);
    if (json === escrito) return;
    escrito = json;
    try { localStorage.setItem(CLAVE, json); } catch { /* sin almacén */ }
}

/** Lo de otra pestaña de este navegador: se relee al tiro (cada pestaña anota lo suyo, la última gana). */
window.addEventListener('storage', e => { if (e.key === CLAVE || e.key === null) { porMundo = leer(); escrito = JSON.stringify(porMundo); } });
