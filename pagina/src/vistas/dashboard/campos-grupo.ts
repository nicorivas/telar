// Filtrar y agrupar una lista de unidades (los proyectos, los negocios, las iniciativas) por cualquier campo que
// declare su perfil y que se elige entre valores: una lista (el área, un estado propio), una persona (quién lo lleva) o
// una referencia (su programa). Nada de esto sabe de un campo en particular: salen de la declaración (telar.campos),
// como sus columnas (columnas-proyecto.ts). A esos se suma el mundo (`campoMundo`), que ningún perfil declara: sale de la
// carpeta de cada una (`[mundos]`, telar.mundos) y filtra, agrupa y se ve en su columna como los demás.
//
// Cuáles se ven en la barra, y en qué orden, lo elige la persona (⚙ proyectos › filtros, o el ícono «filtros» de la
// pantalla: `[dashboard.filtros]`, por lista); sin elegir, todos los que parten la lista. Cada lista dice los que puede
// tener (`FiltroPosible`: los de sus campos, `filtrosDeCampos`, y los suyos) y `barraFiltros` dibuja los elegidos.
//
// Filtrar: un grupo plegado por campo en la barra del buscador (`filtrosDeCampos`, componentes/filtros.ts), con cada
// valor que se usa y «sin …»; la fila lleva lo que dice (`datosCampos`: `data-f-<clave>`), y lo que rige y las cuentas
// los pone la página (vista.ts). Agrupar: las secciones de la lista, una por valor (`gruposPor`), en vez de las de
// siempre; por cuál, lo elige la persona con el ícono «agrupar» de la barra y se guarda como las columnas
// (`[dashboard.agrupar]`). Puro: lo usan las tres listas y lo prueba pruebas/proyectos.mjs.

import type * as cli from '../../cli';
import { filtros, type GrupoFiltro } from '../../componentes/filtros';
import { normalizar } from '../../estilo';
import * as mundo from '../../web/mundo';
import { camposDeclarados } from './columnas-proyecto';

type Declaraciones = Record<string, Record<string, cli.JsonEditable>>;
/** Un campo declarado: su clave y su declaración. */
export type CampoDe = readonly [string, cli.JsonEditable];

/** Lo que dice la clave de una opción para los que no dicen nada en ese campo. */
export const SIN = '-';
/** Cómo se guarda «sin agrupar» en `[dashboard.agrupar]`; un campo, `campo:<clave>`. */
export const SIN_AGRUPAR = 'nada';

/** El tipo que dice el documento de una unidad (telar.listas): un campo más en su detalle y en su columna. */
const TIPO = 'lista';

/** La clave del mundo, en lo guardado y en la fila. Un perfil que declara su propio campo `mundo` manda: es el suyo. */
export const MUNDO = 'mundo';
/** De dónde sale el mundo: de la carpeta, no del documento. Con esto se distingue del campo que declare un perfil. */
const DE_LA_CARPETA = '{mundo}';
const esElMundo = ([, e]: CampoDe): boolean => e.en === DE_LA_CARPETA;

/** El mundo de las unidades como un campo más, en el orden en que se declaran; undefined si ninguna tiene (sin `[mundos]`,
 *  o todas sin clasificar). */
export const campoMundo = (lista: readonly cli.JsonProyecto[]): CampoDe | undefined => (lista.some(p => p.mundo)
    ? [MUNDO, { tipo: 'lista', nombre: 'mundo', vacio: 'sin mundo', en: DE_LA_CARPETA,
        valores: mundo.declarados().map(m => ({ valor: m.clave, nombre: m.nombre })) }] : undefined);

/** Los campos que filtran y agrupan una lista: los que se eligen entre valores (lista, persona o referencia) y el mundo. El
 *  estado y el plazo no: tienen lo suyo (las secciones de siempre, el orden); salvo en una lista sin secciones por estado
 *  (`conEstado`: los productos), donde el estado que declara su arquetipo filtra y agrupa como otro. El tipo tampoco: es la
 *  pestaña. */
export function camposQueFiltran(lista: readonly cli.JsonProyecto[], decl: Declaraciones = {}, conEstado = false): CampoDe[] {
    const estado = conEstado ? lista.map(p => decl[p.arquetipo]?.estado).find(e => e?.tipo === 'lista') : undefined;
    const cs = [...estado ? [['estado', estado] as CampoDe] : [], ...camposDeclarados(lista, decl)
        .filter(([k, , e]) => k !== TIPO && ['lista', 'persona', 'referencia'].includes(e.tipo)).map(([k, , e]): CampoDe => [k, e])];
    const m = cs.some(([k]) => k === MUNDO) ? undefined : campoMundo(lista);
    return m ? [...cs, m] : cs;
}

/** Cómo se guarda un campo en `[dashboard.agrupar]` y `[dashboard.filtros]`: `campo:<clave>`, o `mundo`. */
export const claveDe = (campo: CampoDe): string => (esElMundo(campo) ? MUNDO : `campo:${campo[0]}`);

/** Lo que dice un campo de una unidad, para juntar las que dicen lo mismo: el valor del vocabulario que dice lo
 *  escrito (su valor, su nombre o un sinónimo, sin tildes ni mayúsculas), o lo escrito sin espacios de más. "" sin
 *  valor. */
export function valorDeCampo(p: cli.JsonProyecto, [k, e]: CampoDe): string {
    const x = ((esElMundo([k, e]) ? p.mundo : p.valores?.[k]) ?? '').replace(/\s+/g, ' ').trim();
    if (!x || e.tipo === 'persona') return x;
    const n = normalizar(x);
    const sin = Object.entries(e.sinonimos ?? {}).find(([de]) => normalizar(de) === n)?.[1];
    const dice = [n, ...sin ? [normalizar(sin)] : []];
    return (e.valores ?? []).find(o => [o.valor, o.nombre ?? ''].some(v => v && dice.includes(normalizar(v))))?.valor ?? x;
}

/** Las unidades por lo que dicen en un campo: cada valor que se usa (en el orden de su vocabulario; las personas,
 *  quien mira primero —`yo`— y después por cuántas) y, al final, las que no dicen nada (`SIN`). */
export function gruposPor(lista: readonly cli.JsonProyecto[], campo: CampoDe): { valor: string; nombre: string; hijas: cli.JsonProyecto[] }[] {
    const [, e] = campo;
    const por = new Map<string, cli.JsonProyecto[]>();
    for (const p of lista) {
        const v = valorDeCampo(p, campo);
        if (!por.has(v)) por.set(v, []);
        por.get(v)!.push(p);
    }
    const lugar = (v: string) => { const i = (e.valores ?? []).findIndex(o => o.valor === v); return i < 0 ? 1e9 : i; };
    const yo = e.tipo === 'persona' && e.yo ? normalizar(e.yo) : '';
    const nombre = (v: string) => `${(e.valores ?? []).find(o => o.valor === v)?.nombre || v}${yo && normalizar(v) === yo ? ' (tú)' : ''}`;
    const con = [...por].filter(([v]) => v).sort((a, b) => (e.tipo === 'persona' ? 0 : lugar(a[0]) - lugar(b[0]))
        || Number(!!yo && normalizar(b[0]) === yo) - Number(!!yo && normalizar(a[0]) === yo) || b[1].length - a[1].length || a[0].localeCompare(b[0]));
    return [...con.map(([v, hijas]) => ({ valor: v, nombre: nombre(v), hijas })),
        ...por.has('') ? [{ valor: SIN, nombre: e.vacio || `sin ${e.nombre}`, hijas: por.get('')! }] : []];
}

/** Un filtro que una lista puede tener en su barra: con qué clave se guarda, cómo se llama y qué deja. `grupo`, el que se
 *  dibuja; sin él, hoy no filtra nada y no se ve aunque esté elegido, y `porQueNo` dice por qué. */
export interface FiltroPosible { clave: string; nombre: string; ayuda: string; grupo?: GrupoFiltro; porQueNo?: string }

/** Los filtros de una lista por sus campos: un grupo plegado por cada uno que la parte (alguna dice algo, y no todas lo
 *  mismo). Plegado, porque se elige una vez y se deja: sin filtrar dice solo de qué campo es («área»), que así caben
 *  varios junto al detalle; filtrando, lo que rige, y elegirlo otra vez lo suelta. El del mundo no está con un mundo
 *  puesto: ya filtró la página entera. */
export function filtrosDeCampos(lista: readonly cli.JsonProyecto[], decl: Declaraciones = {}, conEstado = false): FiltroPosible[] {
    return camposQueFiltran(lista, decl, conEstado).map((campo): FiltroPosible => {
        const [k, e] = campo, gs = gruposPor(lista, campo), deMundo = esElMundo(campo);
        const f = { clave: claveDe(campo), nombre: e.nombre, ayuda: deMundo ? 'de qué parte de la vida es, por su carpeta (⚙ mundos)' : `por el campo «${e.nombre}» de su perfil` };
        if (deMundo && mundo.filtrando()) return { ...f, porQueNo: 'hay un mundo puesto, y ya filtra la página entera' };
        if (gs.length < 2) return { ...f, porQueNo: gs[0]?.valor === SIN || !gs.length ? 'ninguna dice nada ahí' : `todas dicen «${gs[0].nombre}»` };
        return { ...f, grupo: { clave: `campo.${k}`, nombre: e.nombre, activa: '', plegado: true,
            opciones: gs.map(g => ({ clave: g.valor, nombre: g.nombre, cuenta: g.hijas.length,
                ayuda: deMundo ? (g.valor === SIN ? 'los que no son de ningún mundo' : `los de «${g.nombre}»`)
                    : g.valor === SIN ? `los que no dicen nada en ${e.nombre}` : `los que dicen «${g.nombre}» en ${e.nombre}` })) } };
    });
}

/** Los que se ven, en su orden: los elegidos que la lista tiene, o todos si no se eligió. */
export const filtrosQueRigen = (posibles: readonly FiltroPosible[], elegidos?: readonly string[]): FiltroPosible[] =>
    (elegidos ? elegidos.flatMap(k => posibles.find(f => f.clave === k) ?? []) : [...posibles]);

/** La barra de filtros de una lista: de los que puede tener, los elegidos que hoy filtran algo. */
export const barraFiltros = (posibles: readonly FiltroPosible[], elegidos?: readonly string[]): string =>
    filtros({ accion: 'proy-filtro', clase: 'proy-filtros', grupos: filtrosQueRigen(posibles, elegidos).flatMap(f => f.grupo ?? []) });

/** Lo que lleva una fila para filtrarse: `f-<clave>`, lo que dice en cada campo. */
export const datosCampos = (p: cli.JsonProyecto, campos: readonly CampoDe[]): Record<string, string> =>
    Object.fromEntries(campos.map(c => [`f-${c[0]}`, valorDeCampo(p, c)]));

/** El campo por el que se agrupa una lista, de lo guardado (`campo:area`, `mundo`); undefined si no se eligió uno, o si ya
 *  nadie lo declara: entonces va como siempre. */
export const campoElegido = (elegido: string | undefined, lista: readonly cli.JsonProyecto[], decl: Declaraciones = {}, conEstado = false): CampoDe | undefined =>
    elegido ? camposQueFiltran(lista, decl, conEstado).find(c => claveDe(c) === elegido) : undefined;

/** La clave del frontmatter donde vive un campo («{frontmatter:programa}» → «programa»); "" si vive en otra parte. */
export const enFrontmatter = ([, e]: CampoDe): string => /^\{frontmatter:([^}]+)\}$/.exec(e.en ?? '')?.[1] ?? '';

/** La clave de la sección de un valor: lo que se pliega y se recuerda en la página. */
export const seccionDeCampo = ([k]: CampoDe, valor: string): string => `g:${k}:${valor}`;
