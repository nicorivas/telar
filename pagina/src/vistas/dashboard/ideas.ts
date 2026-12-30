// Las ideas de los productos: una pestaña más de la pantalla de proyectos, junto a los tipos que declara el perfil, si hay
// productos (`.telar/productos.yaml`). Su lista es el backlog de todos: una sección por estado, en el orden que declaran, y
// en cada una primero lo de más valor y menos esfuerzo; las descartadas, detrás del filtro «ver». Su tablero, el de las
// otras pestañas (tablero-campo.ts): una columna por estado, o por otro campo de lista de las ideas, y arrastrar una
// tarjeta lo cambia. Su detalle: sus campos (que se cambian ahí), su texto, sus tareas y abrir una desde ella.
//
// Cada idea va con la forma de una unidad (`ideasLeidas`: su dirección `idea:<producto>/<id>` como ruta, su título como
// nombre, sus campos como valores, y su producto como un campo más que no se cambia), para que la lista, los filtros, el
// tablero y las celdas (web/campos.ts, con POST /objetos/idea:…/campos) sean los mismos de los otros tipos. Lo que dice
// cada una sale de `GET /productos` (telar productos). Puro: lo arma proyectos.ts y lo prueba npm run prueba:ideas.

import type * as cli from '../../cli';
import { barraBuscar } from '../../componentes/buscador';
import { item, type Pieza } from '../../componentes/item';
import { orden, type OpcionOrden } from '../../componentes/orden';
import { barra } from '../../componentes/pantalla';
import { seccion, separador } from '../../componentes/seccion';
import { esc, normalizar } from '../../estilo';
import * as campos from '../../web/campos';
import * as CE from '../../componentes/campo-editable';
import type { Casilla } from '../../componentes/casillas';
import { C, ETAPA_I, I } from '../../web/iconos';
import { cajaDe, lecturaPuesta } from '../../web/markdown';
import { type CampoDe, type FiltroPosible, barraFiltros, camposQueFiltran, datosCampos, filtrosDeCampos } from './campos-grupo';
import { type CeldasFila, type Columna, celda as celdaCol, columnaDeCampo, encabezadoColumnas, filaColumnas } from './columnas-proyecto';
import { diceAbrir, ranuraHilo } from './hilo-unidad';

type Declaraciones = Record<string, Record<string, cli.JsonEditable>>;

/** La clave de la pestaña de las ideas (la de un tipo es la que declara el perfil: esta no se confunde con ninguna). */
export const IDEAS = '~ideas';

/** El estado que saca una idea de la vista (las demás llegan a su tablero y quedan ahí). */
export const DESCARTADA = 'descartada';

/** Por qué el producto de una idea no se cambia. */
export const NO_SE_MUDA = 'una idea es de su producto: no se muda a otro';

/** El arquetipo con que va una idea de los productos de un tipo: sus campos son los que declara su `productos.yaml`. */
export const arquetipoIdea = (tipo: string): string => `idea:${tipo}`;

/** Lo leído de una idea: ella, su producto y los estados que declara su tipo. */
export interface IdeaLeida { i: cli.JsonIdeaProducto; x: cli.JsonProducto }

/** Las ideas de todos los productos, como unidades, con los campos de cada tipo (`declaraciones`, por su arquetipo). */
export interface IdeasLeidas {
    unidades: cli.JsonProyecto[];
    declaraciones: Declaraciones;
    de: ReadonlyMap<string, IdeaLeida>;
    productos: readonly cli.JsonProducto[];
    /** los estados de todas, en el orden de sus declaraciones (y los que se usan sin estar en ninguna, al final) */
    estados: string[];
    falla?: string;
}

/** Las ideas de `GET /productos` como unidades. Su mundo y su área son los de su producto (`unidades`: la lista de la
 *  pantalla), para que el mundo puesto las filtre como a él. */
export function ideasLeidas(r: cli.JsonProductos, unidades: readonly cli.JsonProyecto[] = []): IdeasLeidas {
    // su producto, un campo de lista con todos (el mismo para todas: filtra y agrupa entre tipos), que no se cambia
    const producto: cli.JsonEditable = { tipo: 'lista', nombre: 'producto', plural: 'productos', vacio: 'sin producto', en: '{producto}',
        valores: r.productos.map(x => ({ valor: x.ruta, nombre: x.titulo })) };
    const declaraciones: Declaraciones = {};
    const estados: string[] = [];
    for (const d of r.declaraciones) {
        const { estado, titulo, ...otros } = d.ideas.editables ?? {};
        declaraciones[arquetipoIdea(d.nombre)] ??= {
            estado: estado ?? { tipo: 'lista', nombre: 'estado', plural: 'estados', valores: d.ideas.estados.map(valor => ({ valor })) },
            titulo: titulo ?? { tipo: 'texto', nombre: 'título' },
            producto, ...otros };
        for (const e of d.ideas.estados) if (!estados.includes(e)) estados.push(e);
    }
    const de = new Map<string, IdeaLeida>();
    const salida: cli.JsonProyecto[] = [];
    const porRuta = new Map(unidades.map(u => [u.ruta, u]));
    for (const x of r.productos) {
        const arquetipo = arquetipoIdea(x.tipo);
        const vacios = Object.fromEntries(Object.keys(declaraciones[arquetipo] ?? {}).map(k => [k, '']));
        const base = porRuta.get(x.ruta);
        for (const i of x.ideas) {
            if (!estados.includes(i.estado)) estados.push(i.estado);
            de.set(i.direccion, { i, x });
            salida.push({ ruta: i.direccion, nombre: i.titulo, arquetipo, modificado: null, hilo: i.hilo ?? '', vivo: i.vivo ?? false, hilo_en: i.hilo_en ?? '', ...i.archivo ? { vinculo: i.archivo } : {}, direccion: i.direccion,
                version: i.version ?? '', mundo: base?.mundo ?? '', ...base?.area ? { area: base.area } : {},
                valores: { ...vacios, ...i.campos, estado: i.estado, titulo: i.titulo, producto: x.ruta },
                bloqueados: { producto: NO_SE_MUDA } } as cli.JsonProyecto);
        }
    }
    return { unidades: salida, declaraciones, de, productos: r.productos, estados, ...r.fallas.length ? { falla: r.fallas.join('\n') } : {} };
}

/** Lo que una idea cambiada pone en lo leído (su estado, su título, un campo), para que su detalle lo diga al tiro. */
export function ponerEnIdea(x: IdeaLeida | undefined, campo: string, valor: string, version?: string): void {
    if (!x) return;
    if (campo === 'estado') x.i.estado = valor;
    else if (campo === 'titulo') x.i.titulo = valor;
    x.i.campos = { ...x.i.campos, [campo]: valor };
    if (version) x.i.version = version;
}

export const descartada = (p: cli.JsonProyecto): boolean => normalizar(p.valores?.estado ?? '') === DESCARTADA;

/** Lo que vale una idea en el backlog, si sus campos se llaman valor y esfuerzo (alto, medio, bajo): más valor y menos
 *  esfuerzo, arriba. Sin ellos, 0: van por nombre. */
const NIVEL: Record<string, number> = { alto: 3, alta: 3, medio: 2, media: 2, bajo: 1, baja: 1 };
export const puntaje = (p: cli.JsonProyecto): number =>
    (NIVEL[normalizar(p.valores?.valor ?? '')] ?? 0) * 2 - (NIVEL[normalizar(p.valores?.esfuerzo ?? '')] ?? 0);

/** El orden del backlog: por puntaje y después por nombre. */
export const enSuOrden = (xs: readonly cli.JsonProyecto[]): cli.JsonProyecto[] =>
    [...xs].sort((a, b) => puntaje(b) - puntaje(a) || normalizar(a.nombre).localeCompare(normalizar(b.nombre)));

/** Los campos que filtran las ideas: su estado, su producto y los de lista o persona que declaran (y el mundo). */
export const filtranIdeas = (ls: IdeasLeidas): CampoDe[] => camposQueFiltran(ls.unidades, ls.declaraciones, true);

/** Lo que lleva una fila o una tarjeta para buscarse, ordenarse y filtrarse (vista.ts): su título, su producto, sus campos y
 *  su texto; cada campo que filtra; y si está descartada (`cerrado`: la esconde «ver»). */
export function datosIdea(p: cli.JsonProyecto, orden_: number, filtran: readonly CampoDe[], ls: IdeasLeidas, sec = ''): Record<string, string> {
    const x = ls.de.get(p.ruta);
    const n = x?.i.tareas.length ?? 0;
    return { valor: p.ruta, orden: String(orden_), nombre: normalizar(p.nombre), pend: n ? String(n) : '', sec,
        texto: normalizar(`${p.nombre} ${x?.x.titulo ?? ''} ${x?.x.tipo ?? ''} ${Object.entries(p.valores ?? {}).filter(([k]) => k !== 'producto').map(([, v]) => v).join(' ')} ${x?.i.cuerpo ?? ''}`),
        ...datosCampos(p, filtran), ...descartada(p) ? { cerrado: '1' } : {} };
}

/** Su marca, en la ranura: la ampolleta, con su producto en el globo. */
export const marcaIdea = (ls: IdeasLeidas) => (p: cli.JsonProyecto): Pieza =>
    ({ icono: I.razonamiento, tono: 'tenue', ayuda: `una idea de ${ls.de.get(p.ruta)?.x.titulo ?? 'un producto'}` });

/** Su producto, en corto (al lado del título de una tarjeta). */
export const productoDe = (ls: IdeasLeidas, p: cli.JsonProyecto): string => ls.de.get(p.ruta)?.x.titulo ?? '';

/** Las columnas de la lista: cada campo que declaran (no el título, que es la fila): primero los suyos (el valor, el
 *  esfuerzo, quién la lleva), después su producto y su estado (que ya dice su sección, y se cambia ahí); al final, sus
 *  tareas abiertas. */
export function columnasIdeas(ls: IdeasLeidas): Columna[] {
    const todas = [...new Set(Object.values(ls.declaraciones).flatMap(d => Object.keys(d)))];
    const claves = [...todas.filter(k => !['titulo', 'producto', 'estado'].includes(k)), 'producto', 'estado'];
    const cols = claves.flatMap(k => columnaDeCampo(ls.unidades, ls.declaraciones, k) ?? []);
    const tareas = (p: cli.JsonProyecto) => ls.de.get(p.ruta)?.i.tareas ?? [];
    return [...cols, { clave: 'tareas', nombre: 'tareas', icono: I.lista, ayuda: 'cuántas tareas abiertas nacieron de ella', clase: 'tareas-p', ancho: 3, propia: true,
        celda: f => ({ html: `<span class="tareas-p" title="${esc(tareas(f.p).map(t => `${t.id} ${t.titulo}`).join('\n') || 'sin tareas abiertas')}">${tareas(f.p).length || ''}</span>` }) }];
}

/** Los filtros de su barra: los de sus campos y «ver descartadas». */
export function filtrosIdeas(ls: IdeasLeidas): string {
    const n = ls.unidades.filter(descartada).length;
    const ver: FiltroPosible = { clave: 'cerrados', nombre: 'descartadas', ayuda: 'ver también las descartadas', porQueNo: 'ninguna descartada' };
    if (n) ver.grupo = { clave: 'ver', nombre: 'ver', activa: '', activas: [], opciones: [{ clave: 'cerrados', nombre: 'descartadas', cuenta: n,
        icono: ETAPA_I.cerrado, tinta: 'verde', ayuda: 'ver también las descartadas' }] };
    return barraFiltros([...filtrosDeCampos(ls.unidades, ls.declaraciones, true), ver]);
}

const ORDENES: OpcionOrden[] = [{ clave: 'nombre', icono: I.alfabetico, ayuda: 'nombre, alfabético' }, { clave: 'pend', icono: I.lista, ayuda: 'tareas: las que más tienen arriba' }];
const COMO_ORDENA: Record<string, string> = Object.fromEntries(ORDENES.map(o => [o.clave, o.ayuda]));

/** La barra de arriba de la lista y del tablero: el buscador, con los filtros y el orden. */
export const barraIdeas = (ls: IdeasLeidas): string => barraBuscar({ id: 'buscar-p', atajo: '/', placeholder: 'ideas',
    ayuda: `buscar en las ${ls.unidades.length} (su título, su producto, sus campos y su texto) · ⏎ abre la primera · ⎋ borra`,
    cuenta: { id: 'proyectos-cuenta' }, claseBarra: 'proy-herr', herramientas: filtrosIdeas(ls) + orden({ grupo: 'proyectos', accion: 'proy-orden', opciones: ORDENES, activa: '' }) });

/** El backlog: una sección por estado, en su orden (cada una con su separador y su cabecera, `idea:<estado>`, que se pliega),
 *  y en cada una sus ideas por puntaje. Las filas, con la forma de las de los otros tipos (`#proyectos > .proy`). */
export function htmlListaIdeas(ls: IdeasLeidas, sel: string, celdas: CeldasFila, unidades: readonly cli.JsonProyecto[] = ls.unidades,
    vacia = 'ninguna idea todavía: «+ idea» (arriba) abre la primera en el backlog de un producto'): string {
    const cols = columnasIdeas(ls);
    const filtran = filtranIdeas(ls);
    const marca = marcaIdea(ls);
    const hoy = new Date().toISOString().slice(0, 10);
    const h: string[] = [`<div id="proyectos" class="ideas">`,
        ...unidades.length ? [encabezadoColumnas({ vista: 'productos', antes: [], despues: cols, ranuras: 2, comoOrdena: COMO_ORDENA, ordenDe: c => (c.clave === 'tareas' ? 'pend' : undefined),
            titulo: { nombre: 'idea', ayuda: 'su título', orden: 'nombre' } })] : []];
    let n = 0;
    const estados = [...ls.estados, ...new Set(unidades.map(p => p.valores?.estado ?? '').filter(e => !ls.estados.includes(e)))];
    for (const e of estados) {
        const xs = enSuOrden(unidades.filter(p => (p.valores?.estado ?? '') === e));
        if (!xs.length) continue;
        const sec = `idea:${e}`;
        h.push(separador({ sec, orden: String(n++) }));
        h.push(seccion({ clave: sec, titulo: e || 'sin estado', cuenta: xs.length, ayuda: `las ideas en «${e}»`, abierta: true, accion: 'proy-seccion',
            clases: ['proy-sec-cab'], datos: { sec, orden: String(n++) },
            filas: () => xs.map(p => item({
                clases: ['proy', 'idea'],
                enlace: { accion: 'proy-sel', datos: { valor: p.ruta } },
                datos: datosIdea(p, n++, filtran, ls, sec),
                activa: p.ruta === sel,
                ayuda: `${p.nombre}\nde ${productoDe(ls, p)}\n${p.ruta}`,
                inicio: [marca(p), ranuraHilo(p)],
                titulo: p.nombre,
                meta: { html: cols.map(c => celdaCol(c, filaColumnas(p, undefined, hoy), celdas, 'productos')).join('') },
                // su menú (y el del clic derecho): las acciones del objeto idea, mover, una tarea, anotar
                menu: { accion: 'idea-menu', icono: I.menu, datos: { valor: p.ruta }, ayuda: 'acciones de esta idea' },
            })).join('') }));
    }
    if (!unidades.length) h.push(`<div class="vacio">${esc(vacia)}</div>`);
    h.push('<div id="proyectos-vacio" class="vacio" hidden></div></div>');
    return h.join('');
}

// ───────────────────────── su detalle ─────────────────────────

/** Una sección del detalle (proyectos.ts, `seccionResumen`). */
type SeccionResumen = (titulo: string, cuerpo: string, cuenta?: string) => string;

/** Lo que pide el detalle de una idea: ella, lo leído de ella (su producto, su texto, sus tareas) y su texto ya
 *  dibujado. */
export interface DetalleIdea {
    p: cli.JsonProyecto;
    x?: IdeaLeida;
    /** su texto, en el markdown de la página */
    cuerpo: string;
    campos: string[];
}

/** La columna derecha con una idea: su barra (su título, ✕), cómo va (su estado y su producto, que abre su ficha) y abajo
 *  sus datos (cada campo que se cambia, y los que solo se ven: cuándo nació, de qué tarea vino), su texto, sus tareas
 *  (una abre su ficha; «una tarea desde esta idea» abre otra) y lo último de su historia. */
export function htmlDetalleIdea(d: DetalleIdea | undefined, sec: SeccionResumen): string {
    if (!d) return '';
    const { p, x } = d;
    const dir = p.ruta;
    const cab = barra({ volver: { accion: 'proy-volver', icono: I.atras, ayuda: 'volver a la lista (⎋)' }, nombre: p.nombre, literal: true,
        ayuda: `${p.nombre}\n${dir}`, acciones: [{ accion: 'proy-cerrar', icono: I.cerrar, ayuda: 'cerrar el detalle (⎋)' }] });
    const estado = p.valores?.estado ?? '';
    const prod = x ? ` · de <a data-accion="prod-usa" data-valor="${esc(x.x.ruta)}" title="${esc(`${x.x.titulo}\nclic: abrir su ficha`)}">${esc(x.x.titulo)}</a>`
        + ` <span class="dim">(${esc(x.x.tipo)})</span>` : '';
    const va = `<div class="det-va"><span class="det-va-marca"><span class="i tono-tenue">${I.razonamiento}</span></span>`
        + `<span class="det-va-texto"><b>${esc(estado || 'sin estado')}</b>${prod}</span></div>`;
    const h: string[] = [`<div class="det-cab" data-mismo="${esc(dir)}">${cab}${va}${campos.linea('cab', dir)}</div>`, '<div class="det-pane idea-det">'];
    const claves = d.campos.filter(k => campos.campoDe(dir, k));
    // lo que dice su archivo y no se cambia aquí: cuándo nació y de dónde vino
    const soloVer = Object.entries(x?.i.campos ?? {}).filter(([k, v]) => v && !d.campos.includes(k)).map(([k, v]) => CE.campoFila({ de: dir, valor: v,
        campo: { clave: `archivo-${k}`, nombre: k, tipo: 'texto', soloLectura: 'lo escribe telar en su archivo' },
        ...k === 'origen' && v.startsWith('tarea:') ? { html: `<a data-accion="idea-abrir" data-valor="${esc(v)}" title="clic: abrirla">${esc(v)}</a>` } : {} }));
    if (claves.length || soloVer.length) h.push(sec('datos', `<div class="det-campos" data-base="">${campos.detalle(dir, claves, soloVer)}</div>`));
    h.push(sec('texto', d.cuerpo ? cajaDe(d.cuerpo, { clase: 'det-doc', lectura: lecturaPuesta() }) : '<div class="vacio">sin texto: se escribe en su archivo (abajo, «abrir su archivo»)</div>'));
    const tareas = x?.i.tareas ?? [];
    const filas = tareas.map(t => item({ clases: ['tarea-idea'], inicio: [{ icono: I.lista, tono: 'tenue' }], titulo: t.titulo,
        sufijo: [{ texto: t.id, tono: 'tenue' }], enlace: { accion: 'idea-abrir', datos: { valor: t.direccion || `tarea:${t.id}` } },
        ayuda: `${t.id} · ${t.titulo}\n${t.estado}\nclic: abrirla` }));
    const nueva = item({ clases: ['idea-tarea-nueva'], inicio: [{ icono: I.nuevo, tono: 'tenue' }], titulo: 'una tarea desde esta idea',
        enlace: { accion: 'idea-tarea', datos: { valor: dir } }, ayuda: 'abrir una tarea operativa: va al proyecto de su producto, y dice que nació de esta idea' });
    h.push(sec('tareas', filas.join('') + nueva, tareas.length ? String(tareas.length) : ''));
    if (x?.i.ultima) h.push(`<div class="det-pie" title="lo último de su historia">${esc(x.i.ultima.replace(/^-\s*/, ''))}</div>`);
    h.push('</div>');
    return h.join('');
}

/** Lo que se le hace a la idea elegida, en el pie de la pantalla: abrir su archivo, ir a su hilo, una tarea desde ella y anotar en su
 *  historia. */
export const accionesIdea = (x: IdeaLeida | undefined, p: cli.JsonProyecto): Casilla[][] => [
    ...x?.i.archivo ? [[{ valor: 'archivo', nombre: 'abrir su archivo', icono: I.documento, color: C.ir, ayuda: x.i.archivo }]] : [],
    [{ valor: 'hilo', nombre: p.vivo ? 'ir a su hilo' : p.hilo ? 'retomar su hilo' : 'abrir con el agente', icono: I.agente, color: C.agente,
        ayuda: p.hilo ? diceAbrir(p) : 'un hilo nuevo, en la carpeta de su producto, con el agente cargando la idea y sus tareas' }],
    [{ valor: 'tarea', nombre: 'una tarea desde esta idea', icono: I.nuevo, color: C.hecho, ayuda: 'una tarea operativa, en el proyecto de su producto' }],
    [{ valor: 'anotar', nombre: 'anotar', icono: I.escribir, color: C.cambiar, ayuda: 'una línea en su historia' }],
];
