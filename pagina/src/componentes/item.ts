// El ítem de una lista: una fila en tres secciones, como el ítem de menú de una barra lateral (el Sidebar de shadcn/ui:
// SidebarMenuButton con su ícono y su texto, SidebarMenuBadge, SidebarMenuAction que aparece al pasar el mouse).
//
//   ┌ inicio ──────┬ texto ───────────────────────┬ fin ──────────────────────────────────┐
//   │ ●  ○  ⇄      │ [prefijo] título [sufijo]    │ [aviso] [meta] [fijas] [│ acciones ⋯] │
//   └──────────────┴──────────────────────────────┴───────────────────────────────────────┘
//
// · inicio: ranuras de íconos de ancho fijo (--item-ranura): el estado, el lugar, la prioridad. Una ranura vacía
//   ocupa su lugar igual, para que los títulos de una lista empiecen todos en la misma columna.
// · texto: el título, que se corta con «…»; antes, un prefijo (el ícono de un agente, «↳» de un hijo); después, un
//   sufijo (◇ público, una cuenta).
// · fin: pegado a la derecha: un aviso (● algo nuevo), la meta (texto tenue: «49m», una tecla), las acciones fijas
//   (▷ abrir, ‹ plegar) y, al pasar el mouse, las demás, que se despliegan desde la derecha y flotan sobre el final sin correrlo,
//   tras un separador tenue; el ⋯ va siempre al último, en el borde. En el celular (.angosto) no hay mouse: el ⋯ se ve
//   siempre y lo demás queda en su menú.
//
// Da HTML, como el resto de la página (la barra compara el que arma con el que tiene, para no redibujar de más). Un
// clic en la fila o en una acción lleva `data-accion` y `data-id`, que atiende quien la pone en la página.
// Cómo se ve: media/css/item.css, sobre los tokens --item-… (tokens.css): sus colores los cambia cada tema
// (temas.css) y sus medidas cada densidad (densidades.css). El catálogo (/componentes) lo muestra en todos sus estados,
// temas y densidades, y su lámina (laminas/item.ts).

import { esc } from '../estilo';
import { circulo, type Circulo } from './circulo';

/** El color de una pieza, por lo que significa (los tokens semánticos): cada tema decide cuál es. */
export type Tono = 'tenue' | 'apagado' | 'acento' | 'titulo' | 'exito' | 'atencion' | 'peligro' | 'remoto' | 'agente'
    | 'trabajando' | 'espera' | 'termino' | 'p0' | 'p1' | 'p2' | 'p3';

/** Una pieza chica: un ícono (de la letra `iconos`, web/iconos.ts), un círculo (componentes/circulo.ts: lo que está en
 *  curso se dice con uno que se mueve en su lugar), un texto, o HTML ya armado (el lienzo de un glifo); con su color y
 *  su ayuda (el `title`). */
export interface Pieza {
    icono?: string;
    circulo?: Circulo;
    texto?: string;
    /** HTML de confianza (lo arma la página, nunca un dato): va tal cual */
    html?: string;
    tono?: Tono;
    ayuda?: string;
    /** en una ranura: su ancho en letras, para un texto (el nombre de una máquina) en vez de un ícono */
    ancho?: number;
    /** lo que hace un clic en ella, en vez del de la fila (la prioridad de un hilo se cambia en su señal): su acción y lo
     *  que lleva. En su ranura, el clic toma todo el alto de la fila (item.css) */
    hace?: { accion: string; id?: string; datos?: Record<string, string> };
}

/** Algo que se hace desde el ítem: su ícono o su palabra, y lo que corre (`data-accion`, `data-id`). */
export interface Accion {
    accion: string;
    id?: string;
    icono?: string;
    texto?: string;
    ayuda: string;
    /** su color quieto (si no, tenue); al pasar el mouse, el del texto */
    tono?: Tono;
    /** borra o cierra: al pasar el mouse, rojo */
    peligro?: boolean;
    /** más `data-*` de quien la usa (el `valor` que lleva la acción en el dashboard) */
    datos?: Record<string, string>;
}

/** Qué es la fila: cambia el color del texto (y la cabecera, también el peso). Un **submenú** es una sección dentro de
 *  otra (ARCHIVO dentro de HILOS): su cabecera es una fila más de la lista, con la flecha de plegar en la última ranura
 *  (justo antes de los nombres) y su nombre en la columna de los nombres, en la tinta de las cabeceras, en minúscula y
 *  sin negrita. Sus filas van en la misma grilla que las de la sección. Un solo nivel. */
export type Variante = 'normal' | 'enlace' | 'agente' | 'cabecera' | 'submenu';

export interface Item {
    /** el título, en texto (se escapa); o `tituloHtml`, ya armado */
    titulo?: string;
    tituloHtml?: string;
    prefijo?: Pieza[];
    sufijo?: Pieza[];
    /** una segunda línea, tenue si no dice su tono, bajo el título y en su columna (qué hilo tiene
     *  una tarea): la fila crece */
    debajo?: Pieza;
    /** las ranuras del inicio, en orden; `null` es una vacía (ocupa su lugar) */
    inicio?: (Pieza | null)[];
    /** algo que avisar, o varias cosas */
    aviso?: Pieza | Pieza[];
    meta?: Pieza;
    /** las acciones que se ven siempre, al final */
    fijas?: Accion[];
    /** el ⋯: siempre el último, en el borde derecho; lo único que queda a la vista en el celular */
    menu?: Accion;
    /** las que aparecen al pasar el mouse, antes del ⋯ */
    acciones?: Accion[];

    variante?: Variante;
    activa?: boolean;
    /** sin vida (un hilo cerrado, archivado, un agente sin hilo): el texto tenue */
    apagada?: boolean;
    /** viva, pero no pide nada (un hilo que solo trabaja, en la bandeja): el texto tenue, y todo lo demás igual */
    tenue?: boolean;
    saliendo?: boolean;
    /** cuántos niveles se corre el texto (un hijo bajo su padre), hasta 3 */
    hondo?: number;
    /** se puede arrastrar */
    arrastrable?: boolean;

    /** lo que hace un clic en la fila (las acciones llevan el suyo) */
    accion?: string;
    /** lo que hace un clic en el nombre, cuando la fila no se aprieta: la de una lista con celdas que se cambian, donde un
     *  clic al lado de una no puede abrir otra cosa. El nombre es un enlace: el título y los prefijos que son texto (el
     *  cliente). En vez de `accion`, no además */
    enlace?: { accion: string; datos?: Record<string, string> };
    id?: string;
    /** más `data-*` de quien la usa (`hilo`, `grupo`, `busca`) */
    datos?: Record<string, string>;
    /** la ayuda de toda la fila */
    ayuda?: string;
    /** más clases, de quien la usa (para encontrarla: `remota`, `hijo`) */
    clases?: string[];
    /** el `id` del elemento */
    ancla?: string;
}

const atributo = (nombre: string, valor: string | undefined): string =>
    valor === undefined || valor === '' ? '' : ` ${nombre}="${esc(valor)}"`;

/** Lo de adentro de una pieza: el ícono en su letra, el círculo, el texto escapado, o el HTML tal cual. */
function contenido(p: Pieza): string {
    return (p.icono ? `<span class="i">${p.icono}</span>` : '') + (p.circulo ? circulo(p.circulo) : '') + (p.texto ? esc(p.texto) : '') + (p.html ?? '');
}

/** Una pieza en su span, con la clase de su lugar (`item-ranura`, `item-aviso`…). */
export function pieza(p: Pieza, clase: string): string {
    const clases = [clase, p.tono ? `tono-${p.tono}` : '', p.ancho ? 'ancha' : '', p.hace ? 'cambia' : ''].filter(Boolean).join(' ');
    const hace = p.hace ? ` data-accion="${esc(p.hace.accion)}"${atributo('data-id', p.hace.id)}`
        + Object.entries(p.hace.datos ?? {}).map(([k, v]) => atributo(`data-${k}`, v)).join('') : '';
    return `<span class="${clases}"${hace}${atributo('title', p.ayuda)}${p.ancho ? ` style="width: ${p.ancho}ch"` : ''}>${contenido(p)}</span>`;
}

export function accion(a: Accion, clase = ''): string {
    // solo un ícono: su celda es cuadrada, la misma para todos (item.css); con palabra, mide lo que la palabra
    const cuadrada = a.icono && !a.texto ? 'cuadrada' : '';
    const clases = ['item-accion', clase, cuadrada, a.tono ? `tono-${a.tono}` : '', a.peligro ? 'peligro' : ''].filter(Boolean).join(' ');
    const datos = Object.entries(a.datos ?? {}).map(([k, v]) => atributo(`data-${k}`, v)).join('');
    return `<span class="${clases}" data-accion="${esc(a.accion)}"${atributo('data-id', a.id)}${datos}${atributo('title', a.ayuda)}>`
        + `${a.icono ? `<span class="i">${a.icono}</span>` : ''}${a.texto ? esc(a.texto) : ''}</span>`;
}

/** El ítem, en HTML. */
export function item(p: Item): string {
    const clases = ['item', p.variante && p.variante !== 'normal' ? p.variante : '', p.activa ? 'activa' : '', p.debajo ? 'con-debajo' : '',
        p.enlace ? 'con-enlace' : '', p.apagada ? 'apagada' : '', p.tenue ? 'tenue' : '', p.saliendo ? 'saliendo' : '', p.hondo ? `hondo${Math.min(3, p.hondo)}` : '',
        ...(p.clases ?? [])].filter(Boolean).join(' ');
    const datos = Object.entries(p.datos ?? {}).map(([k, v]) => atributo(`data-${k}`, v)).join('');
    const abre = `<div class="${clases}"${atributo('id', p.ancla)}${atributo('data-accion', p.accion)}${atributo('data-id', p.id)}${datos}`
        + `${p.arrastrable ? ' draggable="true"' : ''}${atributo('title', p.ayuda)}>`;

    const inicio = p.inicio?.length
        ? `<span class="item-inicio">${p.inicio.map(r => r ? pieza(r, 'item-ranura') : '<span class="item-ranura"></span>').join('')}</span>` : '';

    const titulo = p.tituloHtml ?? esc(p.titulo ?? '');
    const prefijos = (xs: Pieza[]) => xs.map(x => `${pieza(x, 'item-prefijo')} `).join('');
    const nombre = `<span class="item-titulo">${titulo}</span>`;
    const suyo = (x: Pieza) => !!p.enlace && !!x.texto;
    const texto = '<span class="item-texto">'
        + prefijos((p.prefijo ?? []).filter(x => !suyo(x)))
        + (p.enlace ? `<span class="item-enlace" data-accion="${esc(p.enlace.accion)}"${Object.entries(p.enlace.datos ?? {}).map(([k, v]) => atributo(`data-${k}`, v)).join('')}>`
            + `${prefijos((p.prefijo ?? []).filter(suyo))}${nombre}</span>` : nombre)
        + (p.sufijo ?? []).map(x => ` ${pieza(x, 'item-sufijo')}`).join('')
        + '</span>';

    const flotan = [...(p.acciones ?? []).map(a => accion(a)), ...(p.menu ? [accion(p.menu, 'item-menu')] : [])];
    const fin = [
        ...(p.aviso ? [p.aviso].flat() : []).map(x => pieza(x, 'item-aviso')),
        p.meta ? pieza(p.meta, 'item-meta') : '',
        ...(p.fijas ?? []).map(a => accion(a)),
        flotan.length ? `<span class="item-acciones">${flotan.join('')}</span>` : '',
    ].join('');

    // la línea de abajo, a todo el ancho y en la columna del título: corrida lo que ocupan las ranuras (las anchas, su texto
    // y su aire) y lo que se corre la fila (item.css, `.item-debajo`)
    const anchas = (p.inicio ?? []).filter(r => r?.ancho);
    const debajo = p.debajo ? pieza({ tono: 'tenue', ...p.debajo }, 'item-debajo').replace('<span ', `<span style="--ranuras: ${(p.inicio ?? []).length - anchas.length}; `
        + `--anchas: ${anchas.reduce((n, r) => n + (r?.ancho ?? 0) + 1, 0)}; --hondo: ${Math.min(3, p.hondo ?? 0)}" `) : '';
    return `${abre}${inicio}${texto}${fin ? `<span class="item-fin">${fin}</span>` : ''}${debajo}</div>`;
}
