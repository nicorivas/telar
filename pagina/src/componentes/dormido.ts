// El modal de un hilo dormido (telar.dormir): lo que la página pone sobre la terminal de un hilo cuyo agente se cerró por
// estar quieto. Es uno de los estados de una terminal (componentes/estado-terminal.ts: de ahí la capa, el fondo y el título
// con el nombre que se corta; las fallas son los otros). De fondo, una animación del motor (componentes/animacion.ts) que llena el área de la terminal, una por
// hilo (su semilla sale de su nombre); encima, una ventana de la casa (componentes/ventana.ts), centrada en horizontal y a
// un tercio del alto, que dice lo que importa primero y lo demás tenue:
//
//   ◌ «Faro» duerme                                      el hilo (el título): si no cabe, el nombre se corta con «…»
//   desde las 10:39 · 30 min sin actividad               desde cuándo y por qué, corto y tenue
//   ─────────────────────────────── ⏎ despertar          la acción (la tecla en el pie)
//
// Nada más: sin campo para un primer mensaje. Despierta y espera a que le escriban en su terminal; que su conversación se
// retoma tal cual lo dice el botón, en su ayuda. El de uno que se está yendo a otra
// máquina (telar.mudanza, `cede`) no ofrece despertar: dice adónde va y, debajo, desde cuándo y qué pasa si el traspaso
// falla. Ningún texto se desborda ni se parte en columnas angostas, en ningún ancho (estado-terminal.css, dormido.css). Solo arma HTML: lo pone en la terminal y atiende su ⏎ y su botón web/dormido.ts; el catálogo
// (/componentes#dormido) lo muestra en cada estado. Cómo se ve: media/css/dormido.css.

import { esc } from '../estilo';
import { C } from '../web/iconos';
import { circulo } from './circulo';
import { capaEstado, fondoEstado, semillaDe, tituloHilo } from './estado-terminal';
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
    /** despertando: el botón gira */
    despertando?: boolean;
    /** lo que dijo telar al no poder despertarlo: el modal lo dice y se queda */
    error?: string;
    /** la animación de fondo (de fábrica, ANIMACION_DORMIDO) */
    animacion?: string;
    /** quieta en ese instante (el catálogo, para fotografiarla) */
    t?: number;
}

export { semillaDe };

/** «10:39» de una hora local ISO; "" si no trae hora. */
export const horaDe = (desde = ''): string => /T(\d\d:\d\d)/.exec(desde)?.[1] ?? '';

/** Por qué duerme, corto: «30 min sin actividad», «lo pidieron». */
export const porqueCorto = (porque = ''): string => porque.trim().replace(/^llevaba\s+/, '');

/** La primera línea: «nombre» y lo que le pasa. El nombre es lo que se corta con «…» si no cabe (entero, en el globo);
 *  las comillas y el verbo se ven siempre. */
export const tituloDormido = (hilo: string, verbo: string): string => tituloHilo(hilo, { despues: verbo });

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
        return ventana({ clase: 'ventana-estado ventana-dormido yendose largo', iconos: aro, tituloHtml: tituloDormido(p.hilo, `se está yendo a ${p.cede}`), ayuda });
    }
    const problema = p.error ? `<p class="dormido-problema" role="alert">no se pudo despertar: ${esc(p.error)}</p>` : undefined;
    return ventana({ clase: 'ventana-estado ventana-dormido', iconos: aro, tituloHtml: tituloDormido(p.hilo, 'duerme'), ayuda,
        cuerpo: problema,
        pie: pieVentana([{ texto: p.error ? 'intentar de nuevo' : 'despertar', accion: 'despertar', tecla: '⏎', color: C.hecho,
            ayuda: 'retoma su agente con su conversación, en su misma ventana: espera a que le escribas en su terminal',
            ...(p.despertando ? { enCurso: circulo({ mov: 'gira' }) } : {}) }]) });
}

/** El fondo animado: una animación del motor en panel, con la semilla del hilo (la anima web/animaciones.ts, o el
 *  catálogo con `animarTodas`). */
export function fondoDormido(p: Pick<PropsDormido, 'hilo' | 'animacion' | 't'>): string {
    return fondoEstado({ hilo: p.hilo, animacion: p.animacion ?? ANIMACION_DORMIDO, t: p.t });
}

/** El modal entero: el fondo animado y, encima, la ventana en su lugar. */
export function modalDormido(p: PropsDormido): string {
    return capaEstado({ clase: `estado-dormido${p.despertando ? ' despertando' : ''}`, hilo: p.hilo, fondo: fondoDormido(p), ventana: ventanaDormido(p) });
}
