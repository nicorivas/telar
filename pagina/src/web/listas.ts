// Los tipos de la pantalla de proyectos, cada uno una pestaña: los que la persona declara (⚙ proyectos, telar.listas), con su
// nombre, su ícono y su forma. `telar proyectos --json` los trae (`listas`) y cada unidad dice el suyo (`lista`: el de su
// carpeta, o el que escribió en su documento). En el código se llaman listas: un tipo es un tipo de objeto (telar.tipos).
//
// Sin ninguno declarado vale la forma de antes: los ajustes `proyectos`, `negocios` e `iniciativas` del modo puesto; y sin
// ellos, un solo tipo con todas las unidades. En los dos casos, las fichas de los productos (las unidades que dicen su tipo de
// producto, `producto`: los arquetipos que declara `.telar/productos.yaml`) van aparte, en un tipo «productos», y en ningún
// otro (telar.listas, `derivadas`).

import { I } from './iconos';
import * as modos from './modos';

/** Cómo se muestra un tipo: por estado y plazo, por etapa, por programa, o como lo que se vende. */
export type Forma = 'proyectos' | 'negocios' | 'iniciativas' | 'productos';
export interface Lista { clave: string; nombre: string; icono: string; forma: Forma }
/** Lo que hace falta de una unidad para saber el suyo. */
export interface DeLista { arquetipo: string; lista?: string; producto?: string }

/** El ícono de cada forma, para el tipo que no elige otro (o elige uno que no está). */
const DE_FORMA: Record<Forma, string> = { proyectos: I.tabla, negocios: I.etiqueta, iniciativas: I.casa, productos: I.paquete };
const deFabrica = (forma: Forma): Lista => ({ clave: forma, nombre: forma, icono: '', forma });

let declaradas: readonly Lista[] = [];
/** sin tipos declarados: si alguna unidad es la ficha de un producto (y hay entonces un tipo «productos») */
let conProductos = false;

/** Los declarados, tal como llegaron con los proyectos, y esas unidades (sin ellas, se sigue sabiendo si hay productos). */
export function recibir(ls: readonly Lista[] | undefined, unidades?: readonly DeLista[]): void {
    declaradas = ls ?? [];
    if (unidades) conProductos = unidades.some(esProducto);
}

/** Si la persona declaró sus tipos: solo entonces un tipo puede tener lo suyo (sus columnas), porque sin declarar cada uno es
 *  su forma. */
export const hayDeclaradas = (): boolean => declaradas.length > 0;

/** Los que hay, en el orden de sus pestañas: los declarados o, si no, los que dice el modo puesto, y los productos al final. */
export function todas(): readonly Lista[] {
    if (declaradas.length) return declaradas;
    return (['proyectos', 'negocios', 'iniciativas', 'productos'] as const)
        .filter(f => f === 'proyectos' || (f === 'productos' ? conProductos : modos.tipos(f).length)).map(deFabrica);
}

/** El ícono con ese nombre, como lo dice telar; la tabla de los proyectos si esta página no lo tiene. */
export const iconoDe = (nombre: string): string => iconoDeLista({ icono: nombre, forma: 'proyectos' });

export const iconoDeLista = (l: Pick<Lista, 'icono' | 'forma'>): string =>
    (Object.prototype.hasOwnProperty.call(I, l.icono) ? (I as Record<string, string>)[l.icono] : '') || DE_FORMA[l.forma] || I.tabla;

/** La ficha de un producto (lo que se vende, no un proyecto con cliente): sin tipos declarados va solo en el tipo
 *  «productos», y no se le busca una reunión por su título. Sí sirve para decir de qué es una tarea, así que la lista
 *  completa se guarda igual. */
export const esProducto = (p: DeLista): boolean => !!p.producto;

/** Si una unidad va en ese tipo. Sin declarar puede ir en dos: con un modo que no nombra sus proyectos, los negocios también
 *  están entre ellos, como siempre. */
export function enLista(p: DeLista, clave: string): boolean {
    if (declaradas.length) return !!clave && p.lista === clave;
    if (esProducto(p) || clave === 'productos') return clave === 'productos' && esProducto(p);
    const a = p.arquetipo.toLowerCase();
    if (clave === 'negocios' || clave === 'iniciativas') return modos.tipos(clave).includes(a);
    const tipos = modos.tipos('proyectos');
    return clave === 'proyectos' && (!tipos.length || tipos.includes(a)) && !modos.tipos('iniciativas').includes(a);
}

/** El tipo de una unidad, uno solo (sin declarar: primero iniciativas, después negocios); undefined si no se lista. */
export const listaDe = (p: DeLista): Lista | undefined =>
    (declaradas.length ? todas() : [...todas()].reverse()).find(l => enLista(p, l.clave));
