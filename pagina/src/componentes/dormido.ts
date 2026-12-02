// El modal de un hilo dormido (telar.dormir): lo que la página pone sobre la terminal de un hilo cuyo agente se cerró por
// estar quieto. De fondo, una animación del motor (componentes/animacion.ts) que llena el área de la terminal, una por
// hilo (su semilla sale de su nombre); encima, una ventana de la casa (componentes/ventana.ts), centrada en horizontal y a
// un tercio del alto, que dice lo que importa primero y lo demás tenue:
//
//   ◌ «Faro» duerme                                      el hilo (el título): si no cabe, el nombre se corta con «…»
//   desde las 10:39 · 30 min sin actividad               desde cuándo y por qué, corto y tenue
//   [ lo que escribas le llega como primer mensaje ]     el campo
//   ─────────────────────────────── ⏎ despertar          la acción (la tecla en el pie)
//
// Nada más: que su conversación se retoma tal cual lo dice el botón, en su ayuda. El de uno que se está yendo a otra
// máquina (telar.mudanza, `cede`) no ofrece despertar: dice adónde va y, debajo, desde cuándo y qué pasa si el traspaso
// falla. Ningún texto se desborda ni se parte en columnas angostas, en ningún ancho (dormido.css). Solo arma HTML: lo pone en la terminal y atiende el campo y el botón web/dormido.ts; el catálogo
// (/componentes#dormido) lo muestra en cada estado. Cómo se ve: media/css/dormido.css.

import { esc } from '../estilo';
import { C } from '../web/iconos';
import { circulo } from './circulo';
import { pieza } from './item';
import * as S from './senales';
import { pieVentana, ventana } from './ventana';

/** La animación de fondo del modal: el único lugar donde se elige. Cualquiera de la colección (componentes/animaciones)
 *  sirve; la del hilo dormido es la que respira lento. */
export const ANIMACION_DORMIDO = 'dormido';

/** Lo que dice telar de uno que duerme (`dormido` de `telar hilos --json`), más cómo va despertarlo desde aquí. */
export interface PropsDormido {
    hilo: string;
    /** desde cuándo, hora local ISO («2026-12-02T10:39:00»); sin ella, no se dice la hora */
    desde?: string;
    /** por qué, como lo dice su ventana: «llevaba 30 min sin actividad», «lo pidieron»; "" si no se sabe. Se muestra
     *  corto: sin el «llevaba» */
    porque?: string;
    /** se está yendo a esta máquina (telar.mudanza): no se despierta aquí */
    cede?: string;
    /** lo escrito en el campo (el catálogo; en la página lo guarda el campo mismo) */
    texto?: string;
    /** despertando: el botón gira y el campo espera */
    despertando?: boolean;
    /** lo que dijo telar al no poder despertarlo: el modal lo dice y se queda */
    error?: string;
    /** la animación de fondo (de fábrica, ANIMACION_DORMIDO) */
    animacion?: string;
    /** quieta en ese instante (el catálogo, para fotografiarla) */
    t?: number;
}

/** La semilla de la animación de un hilo: de su nombre, así cada uno tiene la suya y siempre la misma. */
export function semillaDe(hilo: string): number {
    let h = 2166136261;
    for (const c of hilo) { h ^= c.codePointAt(0)!; h = Math.imul(h, 16777619); }
    return (h >>> 0) % 9973 + 1;
}

/** «10:39» de una hora local ISO; "" si no trae hora. */
export const horaDe = (desde = ''): string => /T(\d\d:\d\d)/.exec(desde)?.[1] ?? '';

/** El texto del campo, mientras está vacío. */
export const PLACEHOLDER = 'lo que escribas le llega como primer mensaje';

/** Por qué duerme, corto: «30 min sin actividad», «lo pidieron». */
export const porqueCorto = (porque = ''): string => porque.trim().replace(/^llevaba\s+/, '');

/** La primera línea: «nombre» y lo que le pasa. El nombre es lo que se corta con «…» si no cabe (entero, en el globo);
 *  las comillas y el verbo se ven siempre. */
export function tituloDormido(hilo: string, verbo: string): string {
    return `<span class="dormido-nombre-linea" title="${esc(hilo)}"><span class="dormido-comilla">«</span>`
        + `<span class="dormido-nombre">${esc(hilo)}</span><span class="dormido-verbo">» ${esc(verbo)}</span></span>`;
}

/** La segunda línea, tenue: desde cuándo y por qué (o qué pasa si el traspaso falla), juntos con «·». */
export function cuandoDormido(p: PropsDormido): string {
    const hora = horaDe(p.desde);
    const porque = p.cede ? 'si el traspaso falla, despierta aquí solo' : porqueCorto(p.porque);
    return [hora ? `desde las ${hora}` : '', porque].filter(Boolean).join(' · ');
}

/** La ventana sola (sin el fondo): lo que va encima de la animación. */
export function ventanaDormido(p: PropsDormido): string {
    const aro = pieza(S.dormido(), 'dormido-aro');
    const cuando = cuandoDormido(p);
    const ayuda = cuando || undefined;
    if (p.cede) {
        return ventana({ clase: 'ventana-dormido yendose', iconos: aro, tituloHtml: tituloDormido(p.hilo, `se está yendo a ${p.cede}`), ayuda });
    }
    const campo = `<textarea class="dormido-texto" rows="2" placeholder="${esc(PLACEHOLDER)}" aria-label="${esc(PLACEHOLDER)}"`
        + `${p.despertando ? ' disabled' : ''}>${esc(p.texto ?? '')}</textarea>`;
    const problema = `<p class="dormido-problema" role="alert"${p.error ? '' : ' hidden'}>${p.error ? `no se pudo despertar: ${esc(p.error)}` : ''}</p>`;
    return ventana({ clase: 'ventana-dormido', iconos: aro, tituloHtml: tituloDormido(p.hilo, 'duerme'), ayuda,
        cuerpo: campo + problema,
        pie: pieVentana([{ texto: p.error ? 'intentar de nuevo' : 'despertar', accion: 'despertar', tecla: '⏎', color: C.hecho,
            ayuda: 'retoma su agente con su conversación, en su misma ventana; lo escrito le llega de primer mensaje',
            ...(p.despertando ? { enCurso: circulo({ mov: 'gira' }) } : {}) }]) });
}

/** El fondo animado: una animación del motor en panel, con la semilla del hilo (la anima web/animaciones.ts, o el
 *  catálogo con `animarTodas`). */
export function fondoDormido(p: Pick<PropsDormido, 'hilo' | 'animacion' | 't'>): string {
    return `<div class="dormido-fondo" aria-hidden="true" data-animacion="${esc(p.animacion ?? ANIMACION_DORMIDO)}" data-escala="panel"`
        + ` data-semilla="${semillaDe(p.hilo)}"${p.t !== undefined ? ` data-t="${p.t}"` : ''}></div>`;
}

/** El modal entero: el fondo animado y, encima, la ventana en su lugar. */
export function modalDormido(p: PropsDormido): string {
    return `<div class="dormido-capa${p.despertando ? ' despertando' : ''}" data-hilo="${esc(p.hilo)}">${fondoDormido(p)}`
        + `<div class="dormido-lugar">${ventanaDormido(p)}</div></div>`;
}
