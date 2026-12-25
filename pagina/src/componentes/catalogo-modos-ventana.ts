// La banda de los modos y la ventana de modos en el catálogo (/componentes#modos-ventana): la banda con un modo puesto
// (su ✕) y con todo (sin él), y la ventana en sus estados, en cada tema. Con modos de mentira: nada de lo que se aprieta
// aquí pone un modo, dice qué haría. «probar» abre la ventana de verdad (web/modos-ventana.ts) con esos mismos.

import { esc } from '../estilo';
import { iconoDeModo, modoPuesto, mundoBoton, TECLA_MODOS, type Modo, type Mundo } from './modos-mundos';
import { queHace, tarjetasDeModos, ventanaModos } from './modos-ventana';

/** una muestra del catálogo, con el tema y la densidad de su columna (catalogo.ts, `celda`) */
type Celda<C> = (c: C, html: string, clase?: string) => string;

/** los modos de mentira, como los da la API (sus ajustes ya juntos con los de su base), en el orden de su configuración */
const DE_CONFIG: { clave: string; nombre: string; icono: string; de_fabrica?: boolean; base?: string; valores: Record<string, string> }[] = [
    { clave: 'tactica', nombre: 'táctica', icono: 'correr', valores: { filas: 'tactica, revisar, calendario' } },
    { clave: 'estrategia', nombre: 'estrategia', icono: 'capas', valores: { filas: 'bloque:tablero, proyectos, bloque:registro', avisos: 'urgentes' } },
    { clave: 'entradas', nombre: 'entradas', icono: 'bandeja', base: 'tactica', valores: { filas: 'bloque:whatsapp, pestana:leer', etiquetas: 'personal' } },
    { clave: 'foco', nombre: 'foco', icono: 'foco', de_fabrica: true, valores: {} },
    { clave: 'todo', nombre: 'todo', icono: 'lista', de_fabrica: true, valores: {} },
];
export const MODOS: Modo[] = DE_CONFIG.map((m, i) => ({ clave: m.clave, nombre: m.nombre, icono: iconoDeModo(m.icono),
    que: queHace(m, m.base ? DE_CONFIG.find(x => x.clave === m.base)?.nombre : ''), fabrica: m.de_fabrica, tecla: String(i + 1) }));
const modo = (k: string): Modo => MODOS.find(m => m.clave === k) ?? MODOS[0];
/** un mundo de mentira, para que la banda tenga su derecha */
const TRABAJO: Mundo = { clave: 'trabajo', nombre: 'trabajo', color: 'cian' };

/** La banda como en la página (src/telar/web/indice.html): el modo puesto y su ✕ a la izquierda, el mundo a la derecha. */
function banda(clave: string): string {
    return `<div class="cat-banda-caja"><div class="cab-banda cat-banda"><nav class="modos-fila banda-modos">${modoPuesto(modo(clave), { quitar: clave !== 'todo' })}</nav>`
        + `<span class="banda-mundo">${mundoBoton({ mundo: 'trabajo', por: 'horario' }, [TRABAJO], new Date(2026, 11, 3, 10), 'banda-mundo-boton')}</span></div></div>`;
}

const ESTADOS: { nombre: string; nota: string; html: () => string }[] = [
    { nombre: 'la banda, en táctica', nota: 'solo el puesto, en violeta (un clic abre la ventana), y su ✕: vuelve a todo al tiro', html: () => banda('tactica') },
    { nombre: 'la banda, en todo', nota: 'en todo no hay adónde volver: sin ✕', html: () => banda('todo') },
    { nombre: 'la ventana, quieta', nota: 'táctica puesta: en violeta, con su círculo; el foco parte en ella (⏎ la deja)',
        html: () => ventanaModos(tarjetasDeModos(MODOS, 'tactica'), { estados: { 0: 'foco' } }) },
    { nombre: 'encima de foco', nota: 'el mouse (o el foco) encima: se ilumina en el violeta de un modo, y su ícono también',
        html: () => ventanaModos(tarjetasDeModos(MODOS, 'tactica'), { estados: { 3: 'hover' } }) },
    { nombre: 'en un mundo con dos', nota: 'el mundo puesto tiene solo foco y todo (`[mundos.<n>] modos`): la ventana, solo esos',
        html: () => ventanaModos(tarjetasDeModos(MODOS, 'todo', { solo: ['todo', 'foco'], orden: ['todo', 'foco'] })) },
];

/** «estados»: la banda y la ventana en cada estado, en cada tema elegido; «probar» la abre de verdad. */
export function seccionEstados<C>(columnas: C[], celda: Celda<C>, nombreColumna: (c: C) => string): string {
    const h = ['<section class="cat-mundos">',
        `<p class="dim">El modo en la banda, y la ventana que abren ${TECLA_MODOS}, un clic en él y «cambiar de modo» en ⌘K. El ✕ de la banda vuelve a todo.</p>`,
        '<p><a data-probar-modos>probar</a><span class="dim"> · la abre de verdad con estos modos de mentira: no pone ninguno, dice qué haría</span></p>'];
    for (const e of ESTADOS) {
        h.push(`<h3 class="cat-mundos-estado">${esc(e.nombre)}<span class="dim"> · ${esc(e.nota)}</span></h3><div class="cat-mundos-fila">`);
        for (const c of columnas) h.push(`<div class="cat-mundos-celda"><div class="cat-tema">${esc(nombreColumna(c))}</div>${celda(c, e.html())}</div>`);
        h.push('</div>');
    }
    h.push('</section>');
    return h.join('');
}

/** Un clic en el catálogo que es de esta página: la banda, una fila o un botón de una ventana de muestra dicen qué harían;
 *  «probar» la abre de verdad. Devuelve si lo atendió. */
export function atender(t: HTMLElement, avisar: (texto: string) => void): boolean {
    if (t.closest('[data-probar-modos]')) { void probar(avisar); return true; }
    const enMuestra = (el: Element | null) => !!el?.closest('.muestra');
    const quitar = t.closest<HTMLElement>('.cat-banda [data-accion="modos-todo"]');
    if (enMuestra(quitar)) { avisar('volvería a todo'); return true; }
    const puesto = t.closest<HTMLElement>('.cat-banda [data-accion="modos-ventana"]');
    if (enMuestra(puesto)) { void probar(avisar, puesto!.dataset.id); return true; }
    if (enMuestra(t.closest('.cat-banda .mundo-boton'))) { avisar('abriría la ventana de mundos'); return true; }
    const fila = t.closest<HTMLElement>('.mv-tarjeta');
    if (enMuestra(fila)) { avisar(`pondría ${modo(fila!.dataset.modo ?? '').nombre}`); return true; }
    const b = t.closest<HTMLElement>('.ventana-modos .boton');
    if (enMuestra(b)) { avisar(b!.dataset.accion === 'editar' ? 'iría a ⚙ modos' : 'la cerraría'); return true; }
    return false;
}

/** La ventana de verdad (web/modos-ventana.ts) con los modos de mentira: dice qué se eligió y no lo pone. */
async function probar(avisar: (texto: string) => void, activo = 'tactica'): Promise<void> {
    const W = await import('../web/modos-ventana');
    const r = await W.abrir({ fuente: () => ({ lista: MODOS, activo, solo: null }),
        elegir: k => avisar(`pondría ${modo(k).nombre}`), editar: () => avisar('iría a ⚙ modos') });
    if (!r) avisar('se cerró sin elegir');
}
