// La lámina de una página del sistema de diseño: el dibujo grande, sus partes arriba y cada pieza nombrada abajo, con lo que
// la pone y para qué está. Una por archivo, con la clave de su página (laminas/<clave>.ts); la traza catalogo.ts y la revisa
// pruebas/sistema.mjs: si el dibujo gana una pieza, la lámina la pide. Cómo se escribe, en docs/diseno.md.

import { esc } from '../../estilo';

export interface Parte {
    /** dónde está en el dibujo (un selector) y, si son varias, cuál (`n`) o todas juntas (`todas`). Sin selector, no se
     *  dibuja (un globo, una regla): va en la lista de abajo */
    selector?: string;
    n?: number;
    todas?: boolean;
    /** de qué punto de la pieza sale su guía, de 0 (la izquierda) a 1; sin esto, del medio */
    en?: number;
    nombre: string;
    /** lo que la pone: la prop, el valor, el token */
    prop: string;
    /** sus tokens, si conviene decirlos */
    token?: string;
    intencion: string;
}

/** Una sección: dónde está (un selector; `todas`, si son varios elementos juntos), su nombre, qué responde y sus piezas. */
export interface Seccion { clave: string; selector: string; todas?: boolean; nombre: string; pregunta: string; intencion: string; partes: Parte[] }

export interface Lamina {
    /** con qué se dibuja, como se escribe: `item()` */
    funcion: string;
    dibujo: () => string;
    secciones: Seccion[];
    /** las secciones van una debajo de otra: su corchete, a la izquierda */
    apiladas?: boolean;
    /** con qué empiezan las clases que son piezas suyas: cada una que aparezca en el dibujo tiene que estar nombrada */
    piezas: string[];
    /** las que empiezan así y no se nombran, porque son de otra página */
    ajenas?: string[];
    /** el ancho del dibujo (CSS); sin esto, 52ch */
    ancho?: string;
    /** cuánto se agranda la letra; sin esto, 1.5 */
    escala?: number;
}

/** Lo que sostiene un dibujo hecho a mano y no es una pieza suya (media/css/catalogo.css): no se nombra. */
export const ARMAZON = ['lm-fila', 'lm-grupo', 'lm-muestra', 'lm-cuadricula', 'lm-regla', 'plano-'];

/** Una lámina que falta: qué piezas tendrá, en una línea. */
export interface PorHacer { falta: string }
export const porHacer = (falta: string): PorHacer => ({ falta });
export const hecha = (l: Lamina | PorHacer | undefined): l is Lamina => !!l && 'dibujo' in l;

/** Una caja de un plano: su clave (el selector es `[data-caja="…"]`), lo que dice adentro y cuántas filas de relleno lleva. */
export interface Caja { clave: string; dice?: string; filas?: number; alto?: string }

/** El plano de una vista: sus conjuntos como rectángulos, sin lo de adentro. `areas` es la de la grilla de CSS
 *  (`"barra barra" "lista elegido"`), con la clave de cada caja; `columnas`, sus anchos. */
export function plano(areas: string, cajas: Caja[], columnas = ''): string {
    return `<div class="plano" style='grid-template-areas: ${areas}${columnas ? `; grid-template-columns: ${columnas}` : ''}'>`
        + cajas.map(c => `<div class="plano-caja" data-caja="${esc(c.clave)}" style="grid-area: ${esc(c.clave)}${c.alto ? `; min-height: ${c.alto}` : ''}">`
            + (c.dice ? `<span class="plano-dice">${esc(c.dice)}</span>` : '')
            + '<span class="plano-fila"></span>'.repeat(c.filas ?? 0) + '</div>').join('')
        + '</div>';
}
/** El selector de una caja del plano. */
export const enPlano = (clave: string): string => `[data-caja="${clave}"]`;
