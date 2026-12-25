// La tabla que corre de lado: el marco de una lista con columnas (su encabezado, sus secciones y sus filas) cuando no
// todas caben. **Cada columna guarda su ancho**: si el lugar se angosta (se abre un detalle al lado, una ventana chica) no
// se aprietan ni se esconden, la tabla corre. Al correr, lo que dice qué fila es queda fijo a la izquierda (sus ranuras y
// su nombre) y lo que dice qué columna es, arriba (el encabezado); la cabecera de una sección no corre, y el ⋯ de una
// fila aparece en el borde que se ve.
//
// Dos formas, las del encabezado (componentes/encabezado.ts):
//   · `item`: las filas son ítems: queda fijo su inicio y su texto, y corre su final (la meta). `ranuras`, cuántas tienen
//     al inicio: ahí empieza el nombre. Lo que va antes del nombre (un código) va en su texto, fijo con él: su ancho, en
//     `--tabla-antes`, que pone quien arma las filas.
//   · `grilla`: las filas comparten una grilla (subgrid): quedan fijas las celdas que llevan `tabla-marca` (la primera),
//     `tabla-antes` (una de antes del nombre; `--tabla-previas`, lo que miden las anteriores), `tabla-nombre` (el nombre)
//     y `tabla-menu` (el ⋯, a la derecha).
// El nombre mide lo que sobra y, si no sobra, --tabla-nombre (tokens.css): nunca más de la mitad de lo que se ve.
//
// Cómo se ve: media/css/tabla.css. Dónde quedó corrida al repintarse, y la celda elegida con el teclado a la vista:
// web/tabla.ts. Su página, en /componentes: «tabla». La usan las listas de proyectos (vistas/dashboard/proyectos.ts).

import { esc } from '../estilo';

export interface PropsTabla {
    /** cuál es (`data-tabla`): al repintarse, la misma vuelve a donde estaba corrida */
    clave: string;
    forma: 'item' | 'grilla';
    /** cuántas ranuras tienen sus filas al inicio, en la forma ítem */
    ranuras?: number;
    /** el encabezado, las secciones y las filas, en HTML */
    filas: string;
}

/** La tabla, en HTML. */
export function tabla(p: PropsTabla): string {
    return `<div class="tabla tabla-${p.forma}" data-tabla="${esc(p.clave)}"${p.forma === 'item' ? ` style="--tabla-ranuras: ${p.ranuras ?? 0}"` : ''}>`
        + `<div class="tabla-cuerpo">${p.filas}</div></div>`;
}
