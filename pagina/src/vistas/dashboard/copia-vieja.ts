// El aviso de que esta copia puede mentir: la página muestra las tareas que dicen los archivos de esta máquina, y si el
// repositorio de unas va muy atrás del suyo de arriba, faltan tareas o las que se ven son de antes. La franja lo dice entre
// los demás avisos (web/repos-al-dia.ts); esto lo dice donde se miran las tareas: sobre las filas de la lista (lista-tareas.ts)
// y sobre Decidir y Hacer (tactica.ts), con el botón que lo arregla y, si telar no pudo hacerlo solo, por qué.
//
//   │ ⎇  huerta está 504 commits atrás: pueden faltar tareas · no se juntó solo: choca con lo de aquí        traer │
//
// Cuáles y desde cuándo, `copiasViejas` (web/repos-al-dia.ts). Aquí, solo cómo se ve. Las acciones las atiende la lista de
// tareas (`copia-traer`, `copia-sincronizar`).

import { item } from '../../componentes/item';
import { I } from '../../web/iconos';
import { type CopiaVieja, alCambiar, copias } from '../../web/repos-al-dia';

/** Una fila por repositorio que quedó atrás; nada si todos están al día. */
export const avisoCopiaVieja = (viejas: readonly CopiaVieja[] = copias()): string => viejas.map(v => item({
    clases: ['copia-vieja'], inicio: [{ icono: I.git, tono: 'atencion' }], titulo: v.texto, ayuda: v.ayuda,
    sufijo: v.porque ? [{ texto: `· ${v.porque}`, tono: 'tenue' }] : [],
    ...v.accion ? { fijas: [{ accion: `copia-${v.accion.id}`, datos: { valor: v.clave }, texto: v.accion.texto, tono: 'acento', ayuda: v.accion.ayuda }] } : {},
})).join('');

/** Que se repinte cuando cambia lo que dice el aviso, y no con cada lectura. */
export function alCambiarCopia(f: () => void): void {
    let antes = avisoCopiaVieja();
    alCambiar(() => { const ahora = avisoCopiaVieja(); if (ahora !== antes) { antes = ahora; f(); } });
}
