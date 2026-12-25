// El encabezado de una tabla: la fila de los nombres de sus columnas, alineada con sus celdas. Del alto de las filas con
// línea (--pantalla-barra-alto, como la cabecera de una sección) y con su línea abajo, de borde a borde; en la tinta
// tenue. Cada nombre va en una celda del ancho de su columna, y **el encabezado no la ensancha**: si el nombre no cabe,
// se corta con «…»; si la columna tiene un ícono obvio (tareas, hilo, aviso…), va el ícono en su lugar. El nombre
// entero y lo que dice la columna, en el globo. Donde la columna ordena, un clic en su nombre ordena por ella; la que
// rige va en el color del orden puesto (el de `orden.ts`: --titulo), y otro clic vuelve al orden de siempre (la
// gramática: «todo lo que ordena una lista se rige igual»). Lo que ordena lo hace quien lo pone en la página: el
// encabezado solo lleva `data-orden-<grupo>`.
//
// Dos formas, según cómo se arman las filas de su tabla:
//   · `item`: las filas son ítems (componentes/item.ts), con sus ranuras al inicio, el nombre (y lo que va antes de él)
//     y las columnas al final, en la meta. El encabezado es un ítem más, con sus ranuras vacías, el nombre de la columna
//     del nombre donde empieza el título y los de las demás donde va la meta: calza con cualquier fila de la lista.
//   · `grilla`: las filas comparten una grilla (subgrid); cada nombre es una celda de ella.
//
// Cómo se ve: media/css/encabezado.css. Su página, en /componentes: «encabezado de tabla». Lo usan las cuatro listas de
// proyectos (vistas/dashboard/proyectos.ts, columnas-proyecto.ts).

import { esc } from '../estilo';
import { item } from './item';

/** Una columna, para su encabezado. */
export interface ColumnaEncabezado {
    /** su clave (`data-col`) */
    clave: string;
    /** su nombre, el que se lee arriba (y en el globo, entero) */
    nombre: string;
    /** qué dice la columna: va en el globo, bajo el nombre */
    ayuda?: string;
    /** su ícono obvio (de la letra, web/iconos.ts): va en vez del nombre si no cabe */
    icono?: string;
    /** cuántas letras caben en su ancho: si el nombre tiene más, no cabe. Sin esto, cabe siempre (la que se lleva lo
     *  que sobra, el nombre de la fila) */
    letras?: number;
    /** las clases de su columna, las mismas de sus celdas: así toma su ancho y lo que cede cuando la lista se angosta */
    clases?: string[];
    /** su ancho, si sus celdas lo llevan en línea (`width: 12ch`): el mismo */
    ancho?: string;
    /** en una grilla que corre de lado (componentes/tabla.ts), una de antes del nombre: lo que miden las que van antes que
     *  ella, para quedar fija después de ellas */
    previas?: string;
    /** lo que ordena un clic en su nombre (`data-orden-<grupo>`); sin esto, no ordena */
    orden?: string;
}

export interface PropsEncabezado {
    forma: 'item' | 'grilla';
    /** la columna del nombre de la fila (la que se lleva lo que sobra) */
    titulo: ColumnaEncabezado;
    /** las que van después del nombre: en un ítem, donde va la meta */
    columnas: readonly ColumnaEncabezado[];
    /** las que van antes del nombre (un código): en un ítem, en el prefijo, dentro de un envoltorio (`envoltorioAntes`) */
    antes?: readonly ColumnaEncabezado[];
    /** la clase del envoltorio de las de antes, la misma que lleva en las filas */
    envoltorioAntes?: string;
    /** un ítem: cuántas ranuras tiene al inicio (vacías aquí, para que el nombre empiece donde el de las filas) */
    ranuras?: number;
    /** una grilla: lo que va antes de la primera columna y después de la última (las celdas de su marca y de su ⋯) */
    inicio?: string;
    fin?: string;
    /** el grupo del orden (`data-orden-<grupo>`) y la clave que rige ('' si ninguna: va como la da telar) */
    orden?: { grupo: string; activa: string; ayuda?: Record<string, string> };
    /** más clases de la fila */
    clases?: string[];
}

/** Lo que dice el globo del que rige: otro clic vuelve al orden de siempre (quien ordena en la página lo pone y lo
 *  quita, como en el orden: vistas/dashboard/vista.ts). */
export const VUELVE = ' (otra vez: el orden de siempre)';

/** Si el nombre de una columna cabe en su ancho. */
export const cabe = (c: ColumnaEncabezado): boolean => c.letras === undefined || [...c.nombre].length <= c.letras;

/** Lo que dice el globo de un encabezado: su nombre, lo que dice la columna y, si ordena, por qué y cómo se vuelve. */
export function globoEncabezado(c: ColumnaEncabezado, o?: PropsEncabezado['orden']): string {
    const ordena = c.orden && o ? `clic: ordenar por ${o.ayuda?.[c.orden] ?? c.nombre}${c.orden === o.activa ? VUELVE : ''}` : '';
    return [c.nombre, c.ayuda && c.ayuda !== c.nombre ? c.ayuda : '', ordena].filter(Boolean).join('\n');
}

/** El nombre de una columna en su celda: la palabra (que se corta con «…» si no cabe) o, si no cabe y tiene un ícono
 *  obvio, el ícono; con su globo, y su orden si ordena. Con ícono, van los dos (`.enc-nombre`, `.enc-icono`) y se ve uno:
 *  el que dice `cabe` al pintarse, y en la página el que dice su ancho de verdad (`acomodar`). */
export function celdaEncabezado(c: ColumnaEncabezado, o?: PropsEncabezado['orden']): string {
    const icono = !!c.icono && !cabe(c);
    const si = !!c.orden && !!o && c.orden === o.activa;
    const clases = ['enc-celda', ...c.clases ?? [], ...icono ? ['con-icono'] : [], ...c.orden && o ? ['ordena'] : [], ...si ? ['si'] : []];
    return `<span class="${clases.join(' ')}" data-col="${esc(c.clave)}"${c.icono ? ' data-icono="1"' : ''}${c.ancho ? ` style="width: ${esc(c.ancho)}"` : c.previas ? ` style="--tabla-previas: ${esc(c.previas)}"` : ''}`
        + `${c.orden && o ? ` data-orden-${esc(o.grupo)}="${esc(c.orden)}"` : ''} title="${esc(globoEncabezado(c, o))}">`
        + `${c.icono ? `<span class="enc-nombre">${esc(c.nombre)}</span><span class="i enc-icono">${c.icono}</span>` : esc(c.nombre)}</span>`;
}

/** En la página, con todo ya medido: en cada encabezado con ícono, el ícono si su nombre no cabe en el ancho que la
 *  celda tiene de verdad (en una grilla, las columnas se aprietan cuando no caben todas), la palabra si cabe. Lo llama
 *  quien pinta la lista, y otra vez cuando cambia su ancho. */
export function acomodar(raiz: ParentNode): void {
    for (const c of raiz.querySelectorAll<HTMLElement>('.enc-celda[data-icono]')) {
        const n = c.querySelector<HTMLElement>('.enc-nombre');
        if (!n || !c.clientWidth) continue;
        c.classList.toggle('con-icono', n.getBoundingClientRect().width > c.clientWidth + .5);
    }
}

/** El encabezado, en HTML. */
export function encabezado(p: PropsEncabezado): string {
    const celda = (c: ColumnaEncabezado) => celdaEncabezado(c, p.orden);
    const clases = ['encabezado', `encabezado-${p.forma}`, ...p.clases ?? []];
    if (p.forma === 'grilla') {
        return `<div class="${clases.join(' ')}">${p.inicio ?? ''}${(p.antes ?? []).map(celda).join('')}${celda(p.titulo)}`
            + `${p.columnas.map(celda).join('')}${p.fin ?? ''}</div>`;
    }
    const antes = p.antes?.length ? `<span class="${esc(p.envoltorioAntes ?? 'enc-antes')}">${p.antes.map(celda).join('')}</span>` : '';
    return item({
        clases,
        inicio: Array.from({ length: p.ranuras ?? 0 }, () => null),
        ...antes ? { prefijo: [{ html: antes }] } : {},
        tituloHtml: celda(p.titulo),
        ...p.columnas.length ? { meta: { html: p.columnas.map(celda).join('') } } : {},
    });
}
