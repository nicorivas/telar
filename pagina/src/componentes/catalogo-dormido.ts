// El modal de un hilo dormido en el catálogo (/componentes#dormido): sobre su animación, en cada estado y tema. Con datos
// de mentira: nada despierta a nadie.

import { esc } from '../estilo';
import { ANIMACION_DORMIDO, modalDormido, type PropsDormido } from './dormido';

/** una muestra del catálogo, con el tema y la densidad de su columna (catalogo.ts, `celda`) */
type Celda<C> = (c: C, html: string, clase?: string) => string;

/** Un nombre que no cabe, y uno de 80 caracteres sin espacios (para probar que nada se desborda). */
export const LARGO = 'Informe trimestral de la cooperativa: precios, «ventas por el canal digital» y márgenes del segundo semestre';
export const SIN_ESPACIOS = 'revision-del-presupuesto-anual-con-todas-las-areas-y-sus-proyecciones-trimestral';

const BASE: PropsDormido = { hilo: 'Faro', desde: '2026-12-02T10:39:00', porque: 'llevaba 30 min sin actividad' };

/** Las escenas: [nombre, nota, props]. */
export function escenas(): [string, string, PropsDormido][] {
    return [
        ['sin actividad', 'lo de siempre: el nodo lo durmió por estar quieto; el título dice el hilo y desde cuándo, y lo demás, tenue', BASE],
        ['lo pidieron', '`telar hilo dormir`: la persona (o un agente) lo durmió a mano', { ...BASE, hilo: 'Molino', porque: 'lo pidieron' }],
        ['con algo escrito', 'lo escrito le llega como primer mensaje al despertar (⏎ o el botón; ⇧⏎ es una línea nueva)',
            { ...BASE, texto: 'sigue con lo de ayer: revisa si el proveedor contestó' }],
        ['despertando', 'el botón gira y el campo espera: telar retoma su agente en su misma ventana', { ...BASE, texto: 'sigue con lo de ayer', despertando: true }],
        ['no se pudo', 'lo que dijo telar, en el de peligro; el modal se queda, con lo escrito, y el botón vuelve a intentarlo',
            { ...BASE, texto: 'sigue con lo de ayer', error: '«Faro» no tiene ventana viva en esta máquina' }],
        ['se está yendo', 'una mudanza (telar.mudanza): no se despierta aquí mientras viaja, así que no hay campo ni botón',
            { hilo: 'Faro', desde: BASE.desde, cede: 'servidor' }],
        ['nombre largo', 'el nombre no cabe: se corta con «…» en una sola línea (entero, en el globo) y «duerme» se ve siempre',
            { ...BASE, hilo: LARGO }],
        ['largo y se va', 'lo mismo en una mudanza: se corta el nombre, no adónde va', { hilo: SIN_ESPACIOS, desde: BASE.desde, cede: 'servidor' }],
        ['de antes', 'un registro de un telar de antes, que no anotaba por qué: solo lo que se sabe', { hilo: 'Viejo', desde: '' }],
    ];
}

export function seccionEstados<C>(columnas: C[], celda: Celda<C>, titulos: string, grilla: string): string {
    const h = ['<section>',
        '<p class="dim">Lo que la página pone sobre la terminal de un hilo que duerme (<code>componentes/dormido.ts</code>, '
        + '<code>media/css/dormido.css</code>; lo que hace, <code>web/dormido.ts</code>). De fondo, una animación del motor en panel que llena el '
        + `área (hoy <a href="#animaciones/coleccion/${ANIMACION_DORMIDO}">${ANIMACION_DORMIDO}</a>; se cambia en un solo lugar, `
        + '<code>ANIMACION_DORMIDO</code>), con la semilla del nombre del hilo: cada uno tiene la suya. Encima, una <a href="#ventana">ventana</a> '
        + 'centrada en horizontal y a un tercio del alto (lo que sobra arriba es la mitad de lo que sobra abajo). Despertar es '
        + '<code>POST /despertar</code> con lo escrito de primer mensaje: lo mismo que el ⏎ en su ventana de tmux, que sigue diciendo lo de siempre '
        + 'para quien lo mire fuera de la página. Al despertar, el modal y la animación se van; si falla, lo dice y se queda.</p>',
        `<div class="cat-grilla" style="${grilla}">${titulos}`];
    for (const [nombre, nota, p] of escenas()) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnas) h.push(celda(c, `<div class="cat-dormido">${modalDormido(p)}</div>`));
    }
    h.push('</div></section>');
    return h.join('');
}
