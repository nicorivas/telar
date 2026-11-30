// La izquierda de la cabecera de la página: dónde se está, como una dirección, «‹logo›:0.16.0:laptop:proyectos». Cada
// parte con su clase (marco.css) y los dos puntos, tenues:
//
//   1. el logo de telar (el de la app instalada: docs/marca/hacer_iconos.py, una «t» y un cursor), al alto de la letra y
//      en sus colores; su globo, «telar 0.16.0»;
//   2. la versión de telar que corre (con poco ancho se va con sus dos puntos: queda en el globo del logo);
//   3. la máquina que se mira: la que sirve la página, en violeta, o la de un hilo de otra máquina, en amarillo y con
//      ⇢ («llega reenviado por laptop», en su globo). Se ve siempre;
//   4. la pantalla: lo que se mira (la pestaña del dashboard, un hilo, la configuración…). Si no cabe, se corta con «…».
//
// La página la tiene escrita en src/telar/web/indice.html (es estática: se ve antes de que cargue app.js) y la pone al
// día su script (`window.telar.donde`); el catálogo la arma con `izquierda`. El logo es el mismo en los dos: lo
// comprueba `npm run prueba:pantalla`.

import { esc } from '../estilo';

/** El logo de telar, en línea: la grilla de 10×10 de docs/marca/hacer_iconos.py (la «t» y el cursor), sin el fondo. Sus
 *  colores, los de la marca en el tema (marco.css: `.logo-t`, `.logo-c`). */
export const LOGO_SVG = '<svg class="logo-svg" viewBox="0 0 10 10" aria-hidden="true" shape-rendering="crispEdges">'
    + '<rect class="logo-t" x="2" y="0" width="2" height="10"/><rect class="logo-t" x="0" y="2" width="6" height="2"/>'
    + '<rect class="logo-t" x="4" y="8" width="2" height="2"/><rect class="logo-c" x="7" y="4" width="3" height="6"/></svg>';

/** El ⇢ de una máquina que no es la que sirve la página (web/iconos.ts: adelante). */
export const OTRA = '';

export interface Donde {
    version: string;
    /** la máquina que se mira */
    maquina: string;
    /** si es otra que la que sirve la página (un hilo de otra máquina) */
    otra?: boolean;
    /** lo que se mira; vacío, sin sus dos puntos */
    pantalla: string;
}

/** La izquierda de la cabecera, con las clases de la página (el catálogo; la página tiene la suya en indice.html). */
export function izquierda(d: Donde): string {
    const sep = (extra = '') => `<span class="cab-sep${extra}">:</span>`;
    return `<span class="logo" title="${esc(`telar ${d.version}`)}">${LOGO_SVG}</span>`
        + `${sep(' cab-sep-corre')}<span class="cab-corre">${esc(d.version)}</span>${sep()}`
        + `<b class="cab-aqui${d.otra ? ' otra' : ''}">${d.otra ? `<span class="cab-icono">${OTRA}</span>` : ''}${esc(d.maquina)}</b>`
        + (d.pantalla ? `${sep(' cab-sep-visto')}<span class="cab-visto">${esc(d.pantalla)}</span>` : '');
}
