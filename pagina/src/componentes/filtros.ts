// Los filtros: los grupos de opciones que eligen qué filas de una lista se ven (las vencidas, las de un área, las
// mías). Cada opción es una palabra con su cuenta (cuántas filas quedarían si se la eligiera, con lo demás que está
// filtrado), y la que rige va en el acento. Un clic en la que rige la suelta: el grupo vuelve a lo de siempre (su
// `siempre`, o ninguna), como el orden. Todo en una fila, tras el ícono padre (`I.filtro`) que dice «lo que sigue filtra»;
// entre un grupo y otro, más aire que entre sus opciones (un corte quedaba colgando cuando la fila se parte). Si no cabe,
// se parte por grupos: el que no cabe baja entero al renglón siguiente.
//
// Un grupo plegado muestra solo lo que rige (o su nombre, si no rige ninguna) y un ⌄; sus opciones siguen en el HTML,
// escondidas (y con sus cuentas al día), y un clic en él las abre en un menú: quien lo usa lo atiende
// (`data-accion="filtro-abrir"`, con `data-id` el grupo) y lee lo que va en el menú con `leerGrupo`. Plegado va lo que
// se elige una vez y se deja (el área); a la vista, lo que se cambia seguido (el modo).
//
// Una opción puede ser solo un ícono (`icono`, en su tinta: `tinta`) con su cuenta, como los del tablero (✓ 5, ≈ 2, ⊘ 4):
// su palabra va en el globo (y en `data-nombre`, lo que dice el menú de un grupo plegado). Así caben más filtros en la barra del buscador sin
// ocupar otro renglón. Lo que no tiene un ícono obvio va en palabras, o plegado en su grupo (un menú, como el área).
//
// Un grupo de varias (`activas`) deja elegir más de una a la vez: rigen todas las que están en el acento, y un clic prende
// o apaga una sin tocar las demás. Quién lo usa decide qué
// pasa si no queda ninguna; su `siempre` es la opción que las suelta todas («todas»). Plegado, su menú queda abierto mientras
// se eligen (`data-varias`), y en la barra se leen todas las que rigen.
//
// Los que rigen se dicen además en su propio renglón (`filtrosPuestos`): un filtro guardado de otro día escondía tareas sin que se
// notara, porque su único rastro era una palabra en otro color.
//
// Este componente es la marca; lo que hace (esconder filas, recontar, recordar lo elegido) lo atiende la vista que lo
// usa: le llega `data-accion` (`filtro`) con `data-id` (`grupo:clave`), y con `marcarFiltros` y `contarFiltro` pone la
// que rige y las cuentas sin redibujar. Cómo se ve: media/css/filtros.css. Su página, en /componentes: «filtros».

import { esc } from '../estilo';
import { I } from '../web/iconos';

/** Una opción: su clave, su palabra (o un ícono de la letra) y cuántas filas deja. */
export interface OpcionFiltro {
    clave: string;
    nombre: string;
    cuenta?: number;
    /** lo que dice el globo: qué filas deja */
    ayuda?: string;
    /** solo el ícono (web/iconos.ts) en vez de la palabra: la palabra va al globo, delante de la ayuda */
    icono?: string;
    /** la tinta del ícono, un color de la paleta (verde, amarillo, violeta…); sin ella, la de la opción */
    tinta?: string;
    /** el ícono con que va en el menú de un grupo plegado; en la barra sigue siendo su palabra */
    marca?: string;
}

export interface GrupoFiltro {
    clave: string;
    /** cómo se llama el grupo: el globo, y lo que dice plegado cuando no rige ninguna («área») */
    nombre: string;
    opciones: OpcionFiltro[];
    /** la clave que rige ahora, o '' si ninguna */
    activa: string;
    /** un grupo de varias: las que rigen ahora (manda sobre `activa`) */
    activas?: readonly string[];
    /** la que rige si se suelta la activa ('' si ninguna: el grupo no filtra) */
    siempre?: string;
    /** plegado: solo lo que rige, y sus opciones en un menú */
    plegado?: boolean;
}

export interface PropsFiltros {
    grupos: GrupoFiltro[];
    /** la orden de la página que cumple un clic en una opción */
    accion?: string;
    /** los que se tocan poco, detrás de un solo «filtrar» (`data-accion="filtro-mas"`): un clic abre el menú de los grupos, y uno de ellos
     *  el suyo. Lo que rige de ellos se ve en su renglón (`filtrosPuestos`) */
    guardados?: GrupoFiltro[];
    /** clases de la vista, además de `filtros` */
    clase?: string;
}

const opcion = (g: GrupoFiltro, o: OpcionFiltro, accion: string): string => {
    const si = g.activas ? g.activas.includes(o.clave) : o.clave === g.activa;
    const suelta = si && o.clave !== (g.siempre ?? '') ? ' (clic: soltarlo)' : g.activas && !si && o.clave !== (g.siempre ?? '') ? ' (clic: sumarlo)' : '';
    // con ícono, el globo empieza con su palabra («cerrados: ver también los cerrados»)
    const globo = o.icono ? (o.ayuda ? `${o.nombre}: ${o.ayuda}` : o.nombre) : o.ayuda ?? o.nombre;
    const nombre = o.icono
        ? `<span class="filtros-op-nombre i"${o.tinta ? ` style="--filtros-tinta: var(--${esc(o.tinta)})"` : ''}>${o.icono}</span>`
        : `<span class="filtros-op-nombre">${esc(o.nombre)}</span>`;
    return `<button type="button" class="filtros-op${o.icono ? ' con-icono' : ''}${si ? ' si' : ''}${o.cuenta === 0 ? ' cero' : ''}" data-accion="${esc(accion)}"`
        + ` data-id="${esc(`${g.clave}:${o.clave}`)}" aria-pressed="${si}"${o.icono ? ` data-nombre="${esc(o.nombre)}"` : ''}${o.marca ? ` data-marca="${esc(o.marca)}"` : ''} title="${esc(`${globo}${suelta}`)}">`
        + `${nombre}${o.cuenta === undefined ? '' : ` <span class="filtros-cuenta">${o.cuenta}</span>`}</button>`;
};

export function filtros(p: PropsFiltros): string {
    const accion = p.accion ?? 'filtro';
    const grupos = p.grupos.filter(g => g.opciones.length), guardados = (p.guardados ?? []).filter(g => g.opciones.length);
    if (!grupos.length && !guardados.length) return '';
    // el padre va dentro del primer grupo: si la fila se parte, no queda solo en su renglón
    const padre = `<span class="filtros-padre i" title="filtrar la lista">${I.filtro}</span>`;
    const grupo = (g: GrupoFiltro, i: number): string => {
        const ops = (i ? '' : padre) + (g.plegado ? `<span class="filtros-nombre">${esc(g.nombre)}</span>` : '')
            + g.opciones.map(o => opcion(g, o, accion)).join('') + (g.plegado ? `<span class="filtros-abrir i">${I.abierto}</span>` : '');
        if (!g.plegado) return `<span class="filtros-grupo" data-grupo="${esc(g.clave)}">${ops}</span>`;
        return `<span class="filtros-grupo plegado" data-grupo="${esc(g.clave)}" data-accion="filtro-abrir" data-id="${esc(g.clave)}"`
            + `${g.activas ? ' data-varias="1"' : ''} title="${esc(`${g.nombre}: elegir${g.activas ? ' una o varias' : ''}`)}">${ops}</span>`;
    };
    const mas = guardados.length ? `<span class="filtros-mas" data-accion="filtro-mas" role="button" title="${esc(`filtrar por ${guardados.map(g => g.nombre).join(', ')}`)}">`
        + `${grupos.length ? '' : padre}<span class="filtros-nombre">filtrar</span><span class="filtros-abrir i">${I.abierto}</span></span>`
        + `<span class="filtros-guardados" hidden>${guardados.map(g => grupo({ ...g, plegado: true }, 1)).join('')}</span>` : '';
    return `<div class="filtros${p.clase ? ` ${esc(p.clase)}` : ''}">${grupos.map(grupo).join('')}${mas}</div>`;
}

/** Un filtro que rige, para decirlo aparte: su `grupo:clave` y lo que dice («área: taller»). */
export interface FiltroPuesto { id: string; texto: string }

/** Los filtros que rigen, bajo la fila de los filtros: cada uno en una pastilla con su ✕ (`filtro-quitar`), cuántas `tuyas` esconden y
 *  «quitar filtros» (`filtros-quitar`). `nota`: por qué están, si no los puso ella recién. Sin ninguno, ''. */
export function filtrosPuestos(p: { puestos: readonly FiltroPuesto[]; tuyas: number; nota?: string }): string {
    if (!p.puestos.length) return '';
    return (p.nota ? `<span class="filtros-puestos-nota">${esc(p.nota)}</span>` : '')
        + p.puestos.map(x => `<button type="button" class="filtros-puesto" data-accion="filtro-quitar" data-id="${esc(x.id)}" title="${esc(`quitar «${x.texto}»`)}">`
            + `${esc(x.texto)} <span class="i">${I.cerrar}</span></button>`).join('')
        + (p.tuyas ? `<span class="filtros-puestos-tuyas">${p.tuyas === 1 ? 'esconden 1 tuya' : `esconden ${p.tuyas} tuyas`}</span>` : '')
        + `<button type="button" class="filtros-quitar" data-accion="filtros-quitar" title="ver la lista entera">quitar filtros</button>`;
}

/** Lo que el globo dice que hace un clic, al final: se quita para poner lo de ahora, y no va en un menú. */
const HACE_EL_CLIC = / \(clic: (?:soltarlo|sumarlo)\)$/;

/** Pone la que rige en un grupo (en uno de varias, las que rigen), sin redibujar: la marca, `aria-pressed` y lo que dice su
 *  globo. */
export function marcarFiltros(raiz: ParentNode, grupo: string, activa: string | readonly string[], siempre = ''): void {
    const varias = typeof activa !== 'string';
    for (const b of raiz.querySelectorAll<HTMLElement>(`.filtros-grupo[data-grupo="${CSS.escape(grupo)}"] .filtros-op`)) {
        const k = (b.dataset.id ?? '').slice(grupo.length + 1), si = varias ? activa.includes(k) : k === activa;
        b.classList.toggle('si', si);
        b.setAttribute('aria-pressed', String(si));
        b.title = b.title.replace(HACE_EL_CLIC, '') + (k === siempre ? '' : si ? ' (clic: soltarlo)' : varias ? ' (clic: sumarlo)' : '');
    }
}

/** Lo que dice un grupo ahora (su nombre, sus opciones con la que rige y sus cuentas al día): lo que muestra el menú
 *  de uno plegado. `varias`: se puede elegir más de una. */
export function leerGrupo(g: HTMLElement): { nombre: string; varias: boolean; opciones: { id: string; nombre: string; cuenta?: number; ayuda: string; si: boolean; marca?: string }[] } {
    return {
        varias: !!g.dataset.varias,
        nombre: g.querySelector('.filtros-nombre')?.textContent ?? '',
        opciones: [...g.querySelectorAll<HTMLElement>('.filtros-op')].map(b => {
            const c = b.querySelector('.filtros-cuenta')?.textContent;
            // la de ícono, por su palabra (`data-nombre`): un menú no dibuja el glifo suelto
            return { id: b.dataset.id ?? '', nombre: b.dataset.nombre ?? b.querySelector('.filtros-op-nombre')?.textContent ?? '', cuenta: c ? Number(c) : undefined,
                ayuda: b.title.replace(HACE_EL_CLIC, ''), si: b.classList.contains('si'),
                ...b.dataset.marca ? { marca: b.dataset.marca } : {} };
        }),
    };
}

/** Cambia la cuenta de una opción (lo que dejaría con lo demás que está filtrado); en cero, apagada. */
export function contarFiltro(b: HTMLElement, n: number): void {
    const c = b.querySelector('.filtros-cuenta');
    if (c) c.textContent = String(n);
    b.classList.toggle('cero', n === 0);
}
