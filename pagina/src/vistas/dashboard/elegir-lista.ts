// Lo que se elige de cada lista de la pantalla de proyectos: qué columnas se ven, por qué campo se agrupa y qué filtros tiene
// su barra. Aquí está qué hay para elegir y qué rige, una vez, para los dos lugares donde se elige: la pantalla (sus íconos
// «agrupar», «columnas» y «filtros», que abren un menú: proyectos.ts) y ⚙ proyectos (config/proyectos.ts). Lo elegido es de
// la forma (dos tipos que se muestran igual lo comparten), salvo las columnas de un tipo que tiene las suyas
// (`tipos.<clave>.lista`): elegirlas en su pestaña se las crea, partiendo de las que se veían. Va en `<raiz>/.telar/dashboard.toml`.

import * as cli from '../../cli';
import { C, I } from '../../web/iconos';
import type { Forma } from '../../web/listas';
import * as modos from '../../web/modos';
import * as ui from '../../web/ui';
import type { Opcion } from '../../web/ui';
import { type FiltroPosible, SIN_AGRUPAR, campoElegido, camposQueFiltran, claveDe, enFrontmatter, filtrosDeCampos, filtrosQueRigen, valorDeCampo } from './campos-grupo';
import { type Columna, type VistaColumnas, LISTA_DE, NOMBRE, NOMBRE_VISTA, catalogo, deFabrica, elegidasDe, listaDeTipo, ofrecidas, ordenDe } from './columnas-proyecto';
import { esMiNombre } from './dia';
import { type Proximo, type Vocabulario, catalogoIniciativas, posiblesIniciativas } from './iniciativas';
import { catalogoNegocios } from './negocios';
import { type ProductosLeidos, catalogoProductos } from './productos-lista';
import { hoyIso, seccionDe } from './plazo-proyecto';
import { posiblesProyectos } from './filtros-proyecto';

/** Lo guardado, como lo da `GET /config`: lista → lo suyo. La que no está, como siempre. */
export interface Guardado { columnas: Record<string, string[]>; agrupar: Record<string, string>; filtros: Record<string, string[]> }
export const guardadoDe = (c?: Partial<Guardado>): Guardado => ({ columnas: c?.columnas ?? {}, agrupar: c?.agrupar ?? {}, filtros: c?.filtros ?? {} });

/** De qué unidades se habla, y lo que hace falta para leerlas. */
export interface DeUnidades {
    unidades: readonly cli.JsonProyecto[];
    /** lo que dice `telar productos` (las columnas de los productos); sin leer, van vacías */
    productos?: ProductosLeidos;
    declaraciones: Record<string, Record<string, cli.JsonEditable>>;
    voc: Vocabulario;
    programas: ReadonlyMap<string, string>;
    proximos?: ReadonlyMap<string, Proximo>;
}

/** El catálogo de columnas de una vista: el de los proyectos, el de los negocios o el de las iniciativas. */
export function catalogoDe(vista: VistaColumnas, d: DeUnidades): Columna<never>[] {
    if (vista === 'comercial') return catalogoNegocios(d.unidades, d.declaraciones);
    if (vista === 'interno') return catalogoIniciativas(d.unidades, modos.campoIniciativas(d.unidades), d);
    if (vista === 'productos' || vista === 'productos-tabla') return catalogoProductos(d.unidades, d.declaraciones, d.productos);
    return catalogo(d.unidades, d.declaraciones);
}

/** Los filtros que puede tener una lista. */
export function posiblesDe(forma: Forma, d: DeUnidades): FiltroPosible[] {
    if (forma === 'negocios' || forma === 'productos') return filtrosDeCampos(d.unidades, d.declaraciones, forma === 'productos');
    if (forma === 'iniciativas') return posiblesIniciativas(d.unidades, modos.campoIniciativas(d.unidades), { ...d, esMia: esMiNombre });
    const hoy = hoyIso();
    return posiblesProyectos(d.unidades, d.declaraciones, d.unidades.filter(p => seccionDe(p, hoy) === 'cerrado').length);
}

// ── una lista en orden: las columnas, los filtros ──

/** Una cosa que se puede ver o no. `fija`: se mueve y no se quita (el nombre); `nota`: por qué hoy no se ve aunque esté. */
export interface Elegible { clave: string; nombre: string; ayuda: string; fija?: boolean; nota?: string }

/** Lo que se ve de una lista, en su orden, y lo demás que se ofrece. `fabrica`: no se eligió nada; `ajenas`: las guardadas que
 *  estas unidades no tienen (un campo de otro tipo con la misma forma): no se ven, y al guardar se quedan. */
export interface EnOrden {
    que: 'columnas' | 'filtros';
    /** dónde se guarda: la de la forma (`proyectos`) o la del tipo (`tipos.<clave>.lista`) */
    lista: string;
    /** lo que se guarda al volver a las de fábrica: null (borrar la línea) o, en un tipo cuya forma tiene las suyas, las de
     *  fábrica escritas, que si no volvería a las de la forma */
    aFabrica?: string[] | null;
    /** en un tipo con las suyas: las de su forma, que vuelve a ver si las deja (borrar las suyas) */
    compartidas?: string;
    ahora: Elegible[];
    otras: Elegible[];
    fabrica: boolean;
    deFabrica: string;
    ajenas: string[];
}

const ajenasDe = (guardadas: readonly string[] | undefined, hay: readonly { clave: string; antesEra?: string }[]): string[] =>
    (guardadas ?? []).filter(k => k !== NOMBRE && !hay.some(c => c.clave === k || c.antesEra === k));

/** Las columnas de una vista, en su orden. Con `tipo` (la pestaña de un tipo, si hay tipos declarados), las suyas: si no las
 *  tiene, las de su forma, y lo que se elija se guarda como suyo (`tipos.<clave>.lista`); sin `tipo`, las de la forma. */
export function ordenColumnas(vista: VistaColumnas, d: DeUnidades, g: Guardado, tipo?: string): EnOrden {
    const cat = ofrecidas(catalogoDe(vista, d), vista), deForma = g.columnas[LISTA_DE[vista]];
    const { columnas: guardadas, propias } = elegidasDe(g.columnas, vista, tipo);
    const lista = tipo ? listaDeTipo(tipo, vista) : LISTA_DE[vista];
    const ver = (k: string): Elegible => {
        const c = cat.find(x => x.clave === k);
        return c ? { clave: k, nombre: c.nombre, ayuda: c.ayuda } : { clave: NOMBRE, nombre: 'nombre', ayuda: 'fijo: lo de arriba va antes del nombre', fija: true };
    };
    const ahora = ordenDe(cat, vista, guardadas);
    const fabrica = deFabrica(cat, vista);
    return { que: 'columnas', lista, ahora: ahora.map(ver), otras: cat.filter(c => !ahora.includes(c.clave)).map(c => ver(c.clave)), fabrica: !guardadas,
        deFabrica: fabrica.map(k => ver(k).nombre).join(', '),
        // las guardadas que estas unidades no tienen se quedan, pero no las de la forma: esas son de los otros tipos
        ajenas: tipo && !propias ? [] : ajenasDe(guardadas, cat),
        ...tipo && deForma ? { aFabrica: ordenDe(cat, vista) } : {},
        ...propias && deForma ? { compartidas: ordenDe(cat, vista, deForma).map(k => ver(k).nombre).join(', ') } : {} };
}

/** La lista de los filtros de una forma: la tabla extendida tiene la barra de su lista. */
export const LISTA_FILTROS: Record<Forma, string> = { proyectos: LISTA_DE.lista, negocios: LISTA_DE.comercial, iniciativas: LISTA_DE.interno, productos: LISTA_DE.productos };

export function ordenFiltros(forma: Forma, d: DeUnidades, g: Guardado): EnOrden {
    const lista = LISTA_FILTROS[forma], hay = posiblesDe(forma, d), guardados = g.filtros[lista];
    const ver = (f: FiltroPosible): Elegible => ({ clave: f.clave, nombre: f.nombre, ayuda: f.ayuda, ...!f.grupo && f.porQueNo ? { nota: f.porQueNo } : {} });
    const ahora = filtrosQueRigen(hay, guardados);
    return { que: 'filtros', lista, ahora: ahora.map(ver), otras: hay.filter(f => !ahora.includes(f)).map(ver), fabrica: !guardados,
        deFabrica: 'todos los que parten la lista', ajenas: ajenasDe(guardados, hay) };
}

/** Cómo queda la lista al ponerle una, sacarla o moverla (`a`: un lugar antes, -1, o después, 1). */
export function conCambio(o: EnOrden, clave: string, que: 'poner' | 'sacar' | -1 | 1): string[] {
    const xs = o.ahora.map(x => x.clave), i = xs.indexOf(clave);
    if (que === 'poner') return i < 0 ? [...xs, clave] : xs;
    if (i < 0 || (que === 'sacar' && o.ahora[i].fija)) return xs;
    xs.splice(i, 1);
    if (que !== 'sacar') xs.splice(Math.max(0, i + que), 0, clave);
    return xs;
}

/** Guarda el orden nuevo (null, lo de siempre) y devuelve lo que quedó de todas las listas; undefined si no se pudo (ya se
 *  dijo). El nombre primero es lo de siempre: no se escribe, y una lista de antes sigue igual. */
export async function guardarOrden(o: EnOrden, nuevas: string[] | null): Promise<Partial<Guardado> | undefined> {
    const xs = nuevas && [...(o.que === 'columnas' && nuevas[0] === NOMBRE ? nuevas.slice(1) : nuevas), ...o.ajenas];
    const r = o.que === 'columnas' ? await cli.configColumnas(o.lista, xs) : await cli.configFiltros(o.lista, xs);
    if (r.datos) return r.datos;
    void ui.falla(`telar: no pude guardar ${o.que === 'columnas' ? 'las columnas' : 'los filtros'}: ${r.error ?? 'sin respuesta'}`);
    return undefined;
}

/** El menú de una que se ve: moverla un lugar o sacarla. Devuelve cómo queda la lista; undefined si se cerró. */
export async function menuDeUna(o: EnOrden, clave: string, donde?: { x: number; y: number }): Promise<string[] | undefined> {
    const i = o.ahora.findIndex(x => x.clave === clave), x = o.ahora[i];
    if (!x) return undefined;
    type Mov = Opcion & { que: 'sacar' | -1 | 1 };
    const movs: Mov[] = [
        ...i > 0 ? [{ label: 'un lugar antes', icono: I.subir, color: C.cambiar, que: -1 as const }] : [],
        ...i < o.ahora.length - 1 ? [{ label: 'un lugar después', icono: I.bajar, color: C.cambiar, que: 1 as const }] : [],
        ...x.fija ? [] : [{ label: o.que === 'columnas' ? 'quitarla' : 'quitarlo', icono: I.cerrar, color: C.quitar, que: 'sacar' as const }],
    ];
    const m = await ui.menu(movs, donde, x.nombre);
    return m && conCambio(o, clave, m.que);
}

/** El menú de la pantalla: las que se ven, marcadas y en su orden, y después las demás. Una que no se ve se suma al final;
 *  una que se ve abre lo que se hace con ella (`menuDeUna`); «de fábrica» vuelve a lo de siempre. Cada cambio se guarda al
 *  tiro, `alGuardar` repinta la lista, y el menú vuelve a abrirse donde estaba, hasta ⎋. */
export async function elegirEnOrden(leer: () => EnOrden, titulo: string, alGuardar: (g: Partial<Guardado>) => void, donde?: { x: number; y: number }): Promise<void> {
    type Item = Opcion & { hacer?: 'sumar' | 'mover' | 'fabrica' | 'compartidas'; clave?: string };
    for (;;) {
        const o = leer(), deCols = o.que === 'columnas';
        const nombreEn = o.ahora.findIndex(x => x.fija);
        const items: Item[] = [
            { label: 'a la vista', separador: true },
            ...o.ahora.map((x, i): Item => ({ label: x.nombre, marcada: true, hacer: 'mover', clave: x.clave,
                description: x.fija ? `${i + 1}ª · ${x.ayuda}` : x.nota ? `hoy no se ve: ${x.nota}`
                    : deCols ? `${i + 1}ª · ${nombreEn > i ? 'antes del nombre · ' : ''}mover o quitar` : `${i + 1}º · mover o quitar` })),
            ...o.otras.length ? [{ label: deCols ? 'otras' : 'otros', separador: true }] : [],
            ...o.otras.map((x): Item => ({ label: x.nombre, description: x.ayuda, hacer: 'sumar', clave: x.clave })),
            { label: '', separador: true },
            { label: deCols ? 'las de fábrica' : 'los de siempre', icono: I.deshacer, color: C.cambiar, hacer: 'fabrica', apagada: o.fabrica,
                description: o.fabrica ? (deCols ? 'son las que se ven' : 'son los que se ven') : o.deFabrica },
            ...o.compartidas ? [{ label: 'las de su forma', icono: I.deshacer, color: C.cambiar, hacer: 'compartidas' as const,
                description: `dejar las suyas y ver las que comparten los tipos que se muestran igual: ${o.compartidas}` }] : [],
        ];
        const e = await ui.menu(items, donde, titulo);
        if (!e?.hacer) return;
        const nuevas = e.hacer === 'compartidas' ? null : e.hacer === 'fabrica' ? o.aFabrica ?? null : e.hacer === 'sumar' ? conCambio(o, e.clave!, 'poner') : await menuDeUna(o, e.clave!, donde);
        if (nuevas === undefined) continue;
        const g = await guardarOrden(o, nuevas);
        if (!g) return;
        alGuardar(g);
    }
}

// ── por qué se agrupa ──

/** Cómo se agrupa una lista: ahora, si no se elige nada (`siempre`) y lo que se ofrece, en palabras. */
export interface Agrupacion { lista: string; ahora: string; siempre: string; deSiempre: boolean; opciones: { label: string; description?: string; por: string | null }[] }

export function agrupacion(vista: VistaColumnas, d: DeUnidades, g: Guardado): Agrupacion {
    const deProductos = vista === 'productos' || vista === 'productos-tabla';
    const lista = LISTA_DE[vista], xs = d.unidades, elegida = g.agrupar[lista], campos = camposQueFiltran(xs, d.declaraciones, deProductos);
    // sin elegir: por estado, por etapa, o como dice el modo (la forma de antes, `agrupar_iniciativas`), con el nombre que le da
    // su perfil a ese campo si lo declara
    const delModo = vista === 'interno' ? modos.campoIniciativas(xs) : '';
    const siempre = vista === 'comercial' ? 'por etapa' : deProductos ? 'por tipo de producto' : vista !== 'interno' ? 'por estado'
        : delModo ? `por ${campos.find(c => enFrontmatter(c) === delModo)?.[1].nombre ?? delModo}` : 'sin agrupar';
    const campo = campoElegido(elegida, xs, d.declaraciones, deProductos);
    const ahora = campo ? `por ${campo[1].nombre}` : elegida === SIN_AGRUPAR && vista === 'interno' ? 'sin agrupar' : siempre;
    return { lista, ahora, siempre, deSiempre: !elegida, opciones: [
        { label: siempre, description: delModo ? `como dice el modo «${modos.puesto().nombre}»` : 'como siempre', por: null },
        ...campos.filter(c => `por ${c[1].nombre}` !== siempre && xs.some(p => valorDeCampo(p, c))).map(c => ({ label: `por ${c[1].nombre}`, por: claveDe(c) })),
        // las iniciativas que el modo agrupa se pueden ver todas juntas; las demás listas, ordenándolas por el nombre
        ...vista === 'interno' && siempre !== 'sin agrupar' ? [{ label: 'sin agrupar', por: SIN_AGRUPAR }] : [],
    ] };
}

/** Elegir por qué se agrupa (un menú de la casa), y guardarlo. Devuelve lo que quedó, o undefined si no cambió. */
export async function elegirAgrupacion(vista: VistaColumnas, a: Agrupacion, donde?: { x: number; y: number }): Promise<Partial<Guardado> | undefined> {
    const e = await ui.menu(a.opciones.map(x => (x.label === a.ahora ? { ...x, marcada: true } : x)), donde, `agrupar ${NOMBRE_VISTA[vista].replace(/^de /, '')}`);
    if (!e || e.label === a.ahora) return undefined;
    const r = await cli.configAgrupar(a.lista, e.por);
    if (!r.datos) void ui.falla(`telar: no pude guardar por qué se agrupa: ${r.error ?? 'sin respuesta'}`);
    return r.datos;
}
