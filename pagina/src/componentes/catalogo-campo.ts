// El campo en el catálogo (/componentes#campo): todavía no es un componente. Aquí están las tres formas en que la página
// dibuja hoy un lugar donde se escribe, en cada tema, y dónde está cada una, para elegir de día. Las muestras son dibujos
// quietos (catalogo.css, .cat-campo-…): no cambian nada de la página, y aquí no se escribe.

import { esc } from '../estilo';

export interface Forma { clave: 'abajo' | 'caja' | 'izquierda'; nombre: string; nota: string; lugares: string[] }

export const FORMAS: Forma[] = [
    { clave: 'abajo', nombre: 'línea abajo', nota: 'en la gramática, «aquí se escribe»; la más usada', lugares: [
        'barra de mensaje y notas de un hilo (mensaje.css)', 'contestar a un agente (contestar.css)', 'la conversación de un hilo (conversacion.css)',
        'el campo de una tarjeta (tarjeta.css)', 'las ventanas de los módulos (ventanas.css)', 'el campo de una línea de una ventana (ventana.css, web.css)',
        'el campo editable, al escribir (campo.css)'] },
    { clave: 'caja', nombre: 'caja', nota: 'un marco, que la gramática guarda para lo que se abre aparte', lugares: [
        'el formulario de un periódico, con el foco en ámbar (periodicos.css)', 'escribir un evento del plan, con el foco en ámbar (plan.css)',
        'un comentario (comentarios.css)', 'la nota al compartir (compartir.css)', 'el área larga de una ventana de escribir (ventana.css, web.css)'] },
    { clave: 'izquierda', nombre: 'barra a la izquierda', nota: 'en la gramática, «cuelga de»: el porqué cuelga de su relación', lugares: [
        'el porqué de una relación, en lectura (leer.css)', 'el porqué al vincular (vincular.css)'] },
];

/** Una muestra quieta: `alta`, de varias líneas; `foco`, mientras se escribe. */
export function muestra(forma: Forma['clave'], alta: boolean, foco: boolean): string {
    const texto = alta ? 'revisar antes del viernes<br>y avisar cómo quedó' : 'revisar antes del viernes';
    return `<div class="cat-campo cat-campo-${forma}${foco ? ' foco' : ''}">${texto}</div>`;
}

/** #campo/donde: cada forma y los lugares que la usan. */
export function seccionDonde(): string {
    return '<section><p class="dim">Dónde se dibuja cada forma hoy (hojas de <code>media/css/</code>). Fuera quedan el buscador, que ya es '
        + 'un componente, y los <code>select</code> y deslizadores de ⚙.</p>'
        + FORMAS.map(f => `<h3>${esc(f.nombre)} · ${f.lugares.length}</h3><ul>${f.lugares.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`).join('')
        + '</section>';
}
