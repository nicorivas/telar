// El pie de lo elegido: al pie de la pantalla entera, de borde a borde, una fila del alto de las barras con su línea arriba:
// las acciones de lo elegido (componentes/casillas.ts, o botones de palabra). Lo ponen «tareas» (lista-tareas.ts: la tarea
// elegida), proyectos (proyectos.ts: el proyecto elegido) y la ficha de una lectura (leer.ts), en el mismo lugar y con el
// mismo alto. Sin nada elegido, no hay pie. Debajo, pegada, queda la barra de mensaje de la página (web/barra-unica.ts), que
// es una sola, habla de lo elegido y trae su conversación: aquí no hay que hacer nada.
//
// Cómo se ve: media/css/dia.css, `.pie-elegido`. Quién lo pega abajo es la pantalla (foco: una columna de la altura
// entera; proyectos: pegado abajo mientras la lista corre).

import { pieBotones, type Boton } from '../../componentes/boton';
import { casillas, type PropsCasillas } from '../../componentes/casillas';

/** El pie, en HTML: las casillas de lo elegido. */
export function pieElegido(acciones: PropsCasillas): string {
    return `<div class="pie-elegido"><div class="pie-acciones">${casillas(acciones)}</div></div>`;
}

/** El mismo pie con botones de palabra (una banda de `pieBotones`, que en el teléfono se reparte el ancho) en vez de
 *  casillas; sin ninguno, nada. `clase`: la de más del pie (`con-actos`: los actos de una lectura, que en el teléfono van
 *  arriba). */
export function pieConBotones(botones: Boton[], clase = ''): string {
    return botones.length ? `<div class="pie-elegido con-botones${clase ? ` ${clase}` : ''}"><div class="pie-acciones">${pieBotones(botones, { clase: 'pie-botones' })}</div></div>` : '';
}
