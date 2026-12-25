// El pie de lo elegido: al pie de la pantalla entera, de borde a borde, dos filas del alto de las barras, cada una con su
// línea arriba: las acciones de lo elegido (componentes/casillas.ts) y la barra de mensaje sobre él (web/mensaje.ts:
// escribirle a su hilo, a otro o a un agente con lo elegido como contexto). Lo ponen «tareas» (lista-tareas.ts: la
// tarea elegida), proyectos (proyectos.ts: el proyecto elegido) y la ficha de una lectura (leer.ts), en el mismo lugar y con
// el mismo alto. Sin nada elegido, no hay pie: ni acciones ni barra. La pestaña de un módulo (bloques.ts) lo pone solo con
// la barra (`pieMensaje`): las acciones de lo elegido son de su lienzo.
//
// Si lo elegido tiene una conversación («conversar» en la barra: web/conversar.ts), el pie lleva además su panel: la
// conversación con el agente sobre lo elegido, como un hilo abierto con lo que se lee arriba. Lo pone la barra de mensaje
// (su hueco, justo antes de ella): aquí no hay que hacer nada. En el teléfono es una hoja sobre lo que se lee, que sale de
// arriba del pie y se abre con el ícono de la barra de mensaje; en el escritorio, arriba de las acciones (dia.css).
//
// Cómo se ve: media/css/dia.css, `.pie-elegido`. Quién lo pega abajo es la pantalla (foco: una columna de la altura
// entera; proyectos: pegado abajo mientras la lista corre).

import { pieBotones, type Boton } from '../../componentes/boton';
import { casillas, type PropsCasillas } from '../../componentes/casillas';

/** El pie, en HTML: las casillas de lo elegido y, debajo, su barra de mensaje (ya dibujada). */
export function pieElegido(acciones: PropsCasillas, mensaje: string): string {
    return `<div class="pie-elegido"><div class="pie-acciones">${casillas(acciones)}</div>${mensaje}</div>`;
}

/** El mismo pie con botones de palabra (una banda de `pieBotones`, que en el teléfono se reparte el ancho) en vez de
 *  casillas. `clase`: la de más del pie (`con-actos`: los actos de una lectura, que en el teléfono van arriba). */
export function pieConBotones(botones: Boton[], mensaje: string, clase = ''): string {
    return `<div class="pie-elegido con-botones${clase ? ` ${clase}` : ''}"><div class="pie-acciones">${pieBotones(botones, { clase: 'pie-botones' })}</div>${mensaje}</div>`;
}

/** El pie solo con la barra de mensaje, sin acciones: el de la pestaña de un módulo (bloques.ts), cuyo lienzo tiene las suyas. */
export function pieMensaje(mensaje: string): string {
    return `<div class="pie-elegido solo-mensaje">${mensaje}</div>`;
}
