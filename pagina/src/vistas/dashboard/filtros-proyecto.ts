// Los filtros de la lista de proyectos: los de sus campos (campos-grupo.ts) y los dos suyos, los cerrados y los que no calzan
// con su fuente. Aparte de la pantalla, porque ⚙ proyectos también los ofrece (elegir-lista.ts).

import type * as cli from '../../cli';
import { ETAPA_I, I } from '../../web/iconos';
import { type FiltroPosible, barraFiltros, filtrosDeCampos } from './campos-grupo';
import { desacuerdo } from './plazo-proyecto';

/** Cuántas veces está cada texto, sin los vacíos. */
function contar(xs: string[]): Map<string, number> {
    const m = new Map<string, number>();
    for (const x of xs) if (x) m.set(x, (m.get(x) ?? 0) + 1);
    return m;
}

/** Los filtros de la lista, a la derecha en la barra del buscador, antes del orden: los campos que declara su perfil
 *  (campos-grupo.ts: el área, el programa, quién lo lleva), cada uno plegado; después, «ver cerrados», que los muestra (como
 *  las descartadas de productos); y si hay estados a mano que no calzan con su fuente, «no calza con el PMO», que deja solo
 *  esos. Esos dos son un ícono con su cuenta (✓✓ 36, el de comparar 6), con la palabra en su globo, como los del tablero: así
 *  caben más sin otro renglón. Qué rige y cuántas deja cada opción lo pone la página (vista.ts, `aplicarProyectos`). */
export const filtrosProyectos = (lista: readonly cli.JsonProyecto[], decl: Record<string, Record<string, cli.JsonEditable>>, cerrados: number,
    elegidos?: readonly string[]): string => barraFiltros(posiblesProyectos(lista, decl, cerrados), elegidos);

/** Los filtros que puede tener (⚙ proyectos › filtros). */
export function posiblesProyectos(lista: readonly cli.JsonProyecto[], decl: Record<string, Record<string, cli.JsonEditable>>, cerrados: number): FiltroPosible[] {
    // los que tienen estado propio y no calza con su fuente, y quién es ella («el PMO»: la de más)
    const otros = lista.filter(p => desacuerdo(p));
    const quien = [...contar(otros.map(p => p.estado_propio?.fuente || 'su fuente'))].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    // los cerrados, como las descartadas de productos: «ver» también esos. Un ícono con su cuenta, como los filtros del
    // tablero (la palabra, en su globo): el doble visto de la etapa cerrada
    const deCerrados: FiltroPosible = { clave: 'cerrados', nombre: 'cerrados', ayuda: 'ver también los cerrados', porQueNo: 'no hay cerrados' };
    if (cerrados) deCerrados.grupo = { clave: 'ver', nombre: 'ver', activa: '', activas: [], opciones: [{ clave: 'cerrados', nombre: 'cerrados', cuenta: cerrados,
        icono: ETAPA_I.cerrado, tinta: 'verde', ayuda: 'ver también los cerrados' }] };
    // y los que no calzan con su fuente, con el mismo ícono que los marca en su fila
    const noCalzan: FiltroPosible = { clave: 'desacuerdo', nombre: `no calza con ${quien || 'su fuente'}`, ayuda: 'solo los que tienen a mano un estado distinto del que dice su fuente',
        porQueNo: 'todos calzan con su fuente' };
    if (otros.length) noCalzan.grupo = { clave: 'desacuerdo', nombre: `no calza con ${quien}`, activa: '', opciones: [{ clave: 'si', nombre: `no calza con ${quien}`,
        cuenta: otros.length, icono: I.desacuerdo, tinta: 'amarillo',
        ayuda: `solo los que tienen un estado a mano distinto del que dice ${quien}: lo que hay que corregir allá` }] };
    return [...filtrosDeCampos(lista, decl), deCerrados, noCalzan];
}
