// La prioridad de una unidad (un proyecto, un negocio, una iniciativa, un producto) en la pantalla de proyectos: la misma
// señal y el mismo menú que la de un hilo (componentes/prioridad.ts), sobre el campo `prioridad` de su documento
// (telar.campos: de fábrica en toda unidad; un perfil la declara a su manera o la apaga).
//
//   ●  ◔  ⚙  ACME  Faro            → 15-dic   3      en una fila, su primera ranura, antes de lo que dice cómo va
//
// Aquí está lo que comparten las cuatro formas de la lista, el tablero y el detalle: la ranura, lo que ordena la fila y la
// opción del orden. Su columna, su filtro y sus grupos salen solos, como los de cualquier campo (columnas-proyecto.ts,
// campos-grupo.ts). Un clic en la ranura la cambia por la vía de las celdas (web/campos.ts: su versión, el ✓ y deshacer).

import type * as cli from '../../cli';
import { type Campo, desdeEditable, opcionDe } from '../../componentes/campo-editable';
import type { Pieza } from '../../componentes/item';
import type { OpcionOrden } from '../../componentes/orden';
import { CLAVE_PRIORIDAD, type Clic, nivelDe, senal } from '../../componentes/prioridad';
import { I } from '../../web/iconos';
import { camposSuyos } from './columnas-proyecto';

type Declaraciones = Record<string, Record<string, cli.JsonEditable>>;

/** El campo de la prioridad de una unidad, si su arquetipo lo tiene y es una lista cerrada (con otro tipo no hay niveles
 *  que dibujar: es un campo más). */
function campoDe(p: cli.JsonProyecto, decl: Declaraciones = {}): Campo | undefined {
    const e = camposSuyos(p, decl)[CLAVE_PRIORIDAD];
    return e?.tipo === 'lista' && !e.abierta ? desdeEditable(CLAVE_PRIORIDAD, e) : undefined;
}

/** Si alguna de una lista la tiene: sin ninguna (un perfil que la apaga), sus filas no llevan la ranura. */
export const conPrioridad = (lista: readonly cli.JsonProyecto[], decl: Declaraciones = {}): boolean => lista.some(p => !!campoDe(p, decl));

/** La señal de un valor de un campo de prioridad, con lo que hace un clic en ella o por qué no se cambia aquí. */
export function senalDe(c: Campo, valor: string, hace: Clic, porque = ''): Pieza {
    const op = opcionDe(c, valor), valores = (c.opciones ?? []).map(o => o.valor);
    return senal(op ? nivelDe(op.valor, valores) : 0, { ...(op ? { nombre: op.nombre ?? op.valor } : valor ? { nombre: `«${valor}», que no es una de las suyas` } : {}),
        ...(porque ? { porque } : { hace }) });
}

/** La ranura de una fila: `[su señal]`; `[null]`, la vacía de una sin ese campo entre otras que sí; `[]` si ninguna de la
 *  lista lo tiene (`si`, de `conPrioridad`). */
export function ranuraPrioridad(p: cli.JsonProyecto, decl: Declaraciones | undefined, si: boolean): (Pieza | null)[] {
    if (!si) return [];
    const c = campoDe(p, decl);
    return [c ? senalDe(c, p.valores?.[CLAVE_PRIORIDAD] ?? '', { accion: 'proy-prioridad', datos: { valor: p.ruta } }, p.bloqueados?.[CLAVE_PRIORIDAD]) : null];
}

/** Su lugar entre los valores de su lista (1, la primera): lo que la ordena. Sin ninguna, 0. */
export function lugarPrioridad(p: cli.JsonProyecto, decl?: Declaraciones): number {
    const c = campoDe(p, decl), op = c && opcionDe(c, p.valores?.[CLAVE_PRIORIDAD] ?? '');
    return op ? c.opciones!.indexOf(op) + 1 : 0;
}

/** Lo que lleva la fila para ordenarse (`data-prioridad`: vista.ts, `compararProy`; las que no tienen, al final). */
export const datosPrioridad = (p: cli.JsonProyecto, decl?: Declaraciones): Record<string, string> => ({ prioridad: String(lugarPrioridad(p, decl) || '') });

/** El orden por prioridad de una lista, con el ícono de «urgencia» en los hilos; ninguno si nadie la tiene. */
export const ordenPrioridad = (si: boolean): OpcionOrden[] => (si ? [{ clave: CLAVE_PRIORIDAD, icono: I.urgencia, ayuda: 'prioridad: la más alta arriba, las que no tienen al final' }] : []);

/** La clave de su columna, y lo que ordena un clic en su nombre. */
export const COLUMNA_PRIORIDAD = `campo:${CLAVE_PRIORIDAD}`;
