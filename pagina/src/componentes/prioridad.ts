// La prioridad de una cosa (un hilo, un proyecto, una iniciativa, un producto): tres niveles (alta, media, baja) o ninguno,
// con una sola señal y un solo menú.
//
//   ●  ◐  faro                49m        la señal, en la primera ranura de su fila (senales.ts, `prioridad`): alta llena,
//   ┌──────────────┐                     media a medias, baja un aro; sin prioridad, un punto. Un clic en ella abre el
//   │ ● alta     ✓ │                     menú, junto a ella: las cuatro, cada una con su señal, y la de ahora con ✓
//   │ ◐ media      │
//   │ ○ baja       │                     El menú es el del campo editable (web/campos-menu.ts): la prioridad es una lista
//   │ • ninguna    │                     cerrada cuyo «sin valor» es un nivel más (`sinValor`), no algo que se quita
//   └──────────────┘
//
// Quien la muestra pone dónde se escribe: un hilo, en telar (web/ordenes.ts); una unidad, en su documento (el campo
// `prioridad` de telar.campos: vistas/dashboard/prioridad-unidad.ts). La de una tarea (P0 a P3) es otra: la dice su
// proveedor, y llega a urgente.

import type { Campo, OpcionCampo } from './campo-editable';
import type { Pieza } from './item';
import * as S from './senales';

/** Cuánto importa: 1 alta, 2 media, 3 baja; 0, sin prioridad (los números de un hilo). */
export type Nivel = 0 | 1 | 2 | 3;

/** Las palabras de cada nivel, en su orden: lo que se escribe en un documento y lo que se lee. */
export const NIVELES: readonly { nivel: Nivel; valor: string }[] = [{ nivel: 1, valor: 'alta' }, { nivel: 2, valor: 'media' }, { nivel: 3, valor: 'baja' }];

/** El nivel que dibuja un valor de una lista de prioridades: por su palabra (o su número); en la de un perfil que declara
 *  la suya con otras («urgente», «puede esperar»), por su lugar: la primera como alta, la última como baja, y las de
 *  entre medio como media. */
export function nivelDe(valor: string, valores: readonly string[] = []): Nivel {
    const v = valor.trim().toLowerCase();
    if (!v) return 0;
    const suya = NIVELES.find(n => n.valor === v || String(n.nivel) === v);
    if (suya) return suya.nivel;
    const i = valores.indexOf(valor);
    return i < 0 ? 0 : i === 0 ? 1 : i === valores.length - 1 ? 3 : 2;
}

/** La clave de la prioridad de una unidad: el campo de fábrica (telar.campos, `PRIORIDAD`), o el que un perfil declara con
 *  ella. */
export const CLAVE_PRIORIDAD = 'prioridad';

/** «Ninguna», como un nivel más de la lista: el punto. */
export const NINGUNA: OpcionCampo = { valor: '', nombre: 'ninguna', senal: S.prioridad(0) };

/** La prioridad de un hilo, como el campo que elige el menú: las palabras de los tres niveles, que se leen también por su
 *  número (el que guarda telar). */
export const PRIORIDAD: Campo = {
    clave: CLAVE_PRIORIDAD, nombre: 'prioridad', plural: 'prioridades', tipo: 'lista', vacio: 'sin prioridad', sinValor: NINGUNA,
    // (sin efectos: el lienzo de un módulo no la usa, y así no la carga)
    opciones: /* @__PURE__ */ NIVELES.map(n => ({ valor: n.valor, senal: S.prioridad(n.nivel), sinonimos: [String(n.nivel)] })),
};

/** Lo que hace un clic en la señal: la acción de la página y de quién es (`data-id` en la barra, `data-valor` en el
 *  dashboard). */
export type Clic = NonNullable<Pieza['hace']>;

/** La señal de una prioridad en su ranura. Con `hace`, un clic abre el menú; sin él, solo se ve, y `porque` dice por qué no
 *  se cambia aquí. `tenue`: la de algo archivado. */
export function senal(nivel: Nivel, o: { nombre?: string; hace?: Clic; porque?: string; tenue?: boolean } = {}): Pieza {
    const dice = nivel || o.nombre ? `prioridad ${o.nombre ?? NIVELES[nivel - 1].valor}` : 'sin prioridad';
    return { ...S.prioridad(nivel, o.tenue, `${dice}${o.hace ? ' · clic: cambiarla' : o.porque ? `\n${o.porque}` : ''}`), ...o.hace ? { hace: o.hace } : {} };
}
