// Lo que se dicen la página y un .html dibujado en su iframe para comentarlo (docs/contratos.md, «Los comentarios de un
// archivo», «Un .html»): el iframe está aislado (`sandbox` sin `allow-same-origin`: un origen propio, "null"), así que
// la página no puede tocar su DOM ni él el de ella. `/api/archivos/ver` le inyecta un script chico
// (src/incrustado/comentar-html.ts) que avisa lo que la persona selecciona y dibuja lo que la página le pide marcar, todo
// por `postMessage`. Cada mensaje lleva `telar: MARCA`; la página solo atiende los que vienen de su iframe
// (`event.source`) y con el origen "null", y el script solo los que vienen de `parent`.
//
// Las posiciones (`inicio`, `fin`) son del texto dibujado tal como lo cuenta el navegador (telar.dibujado dice cómo): el
// mismo recorrido que hace el backend con un parser. Pueden no coincidir del todo (los scripts del .html escriben en el
// DOM, los blancos de entre etiquetas): por eso todo viaja también con su cita y su vecindario, que es lo que manda.

import type { CasoDocumento } from '../componentes/estado-documento';

export const MARCA = 'telar-comentar-html';

/** Un mensaje sin su marca (la pone quien lo manda): de cada forma de la unión, por separado. */
export type SinMarca<T> = T extends unknown ? Omit<T, 'telar'> : never;

/** Lo seleccionado en el .html: la cita y su vecindario en el texto dibujado, y dónde se ve (en el iframe). */
export interface SeleccionHtml {
    cita: string; antes: string; despues: string; inicio: number; fin: number;
    caja: { izquierda: number; arriba: number; derecha: number; abajo: number };
}

/** Del iframe a la página. */
export type DelHtml =
    /** el script está listo (al cargar, y de nuevo si el .html se rearma): que le manden las marcas */
    | { telar: typeof MARCA; tipo: 'listo' }
    /** cambió lo seleccionado (sin `seleccion`: no hay nada seleccionado) */
    | { telar: typeof MARCA; tipo: 'seleccion'; seleccion?: SeleccionHtml }
    /** la tecla c con algo seleccionado: comentarlo (va con lo seleccionado: puede llegar antes que su aviso) */
    | { telar: typeof MARCA; tipo: 'comentar'; seleccion: SeleccionHtml }
    /** un clic en un tramo marcado (o en su número): abrir su hilo */
    | { telar: typeof MARCA; tipo: 'abrir'; hilo: string }
    /** el mouse pasó sobre un tramo marcado ('' si salió) */
    | { telar: typeof MARCA; tipo: 'encender'; hilo: string }
    /** una tecla que es de la página y no del .html: ⎋ */
    | { telar: typeof MARCA; tipo: 'tecla'; tecla: 'Escape' }
    /** el .html no llegó, o lo que abrió al navegar (`/api/archivos/ver` contesta, en su lugar, una página que lo dice
     *  así): qué pasó, como el caso de una falla del visor (componentes/estado-documento.ts), la frase, la ruta de lo
     *  que faltó como se pidió ('' el .html mismo) y `navego` si es una página a la que el .html navegó (una API de
     *  antes no manda ni una ni la otra) */
    | { telar: typeof MARCA; tipo: 'falla'; caso: CasoDocumento; error: string; ruta?: string; navego?: boolean };

/** Un tramo que marcar: lo que dice hoy, su vecindario y por dónde estaba (una pista). Un `resuelto` se manda solo mientras
 *  está abierto en la barra. */
export interface MarcaHtml {
    id: string; n: number; estado: 'abierto' | 'resuelto' | 'nuevo';
    texto: string; antes: string; despues: string; inicio: number;
    /** lo que se ve al pasar el mouse */
    ayuda: string;
}

/** Los colores de la página (sus tokens, ya resueltos), para que las marcas se vean como las de un .md. */
export interface ColoresHtml { abierto: string; resuelto: string; nuevo: string }

/** De la página al iframe. */
export type AlHtml =
    /** todas las marcas de nuevo (reemplazan a las de antes), con la del hilo abierto */
    | { telar: typeof MARCA; tipo: 'marcas'; marcas: MarcaHtml[]; activa: string; colores: ColoresHtml }
    /** el hilo abierto ('' ninguno) */
    | { telar: typeof MARCA; tipo: 'activa'; hilo: string }
    /** el hilo encendido desde la barra ('' ninguno) */
    | { telar: typeof MARCA; tipo: 'encender'; hilo: string }
    /** llevar a la vista el tramo de un hilo */
    | { telar: typeof MARCA; tipo: 'ir'; hilo: string }
    /** soltar la selección (ya se tomó para comentarla) */
    | { telar: typeof MARCA; tipo: 'soltar' };

const CAJA = ['izquierda', 'arriba', 'derecha', 'abajo'] as const;
const CASOS: CasoDocumento[] = ['no-existe', 'secreto', 'no-contesta', 'no-se-lee'];
const texto = (x: unknown, tope = 20000): x is string => typeof x === 'string' && x.length <= tope;

/** Si `d` es un mensaje del iframe con la forma que se espera (el .html mismo puede mandar cualquier cosa). */
export function delHtml(d: unknown): DelHtml | undefined {
    if (!d || typeof d !== 'object') return undefined;
    const m = d as Record<string, unknown>;
    if (m.telar !== MARCA) return undefined;
    switch (m.tipo) {
        case 'listo': return m as DelHtml;
        case 'tecla': return m.tecla === 'Escape' ? m as DelHtml : undefined;
        case 'falla': return CASOS.includes(m.caso as CasoDocumento) && texto(m.error, 2000) && (m.ruta === undefined || texto(m.ruta, 4000))
            && (m.navego === undefined || typeof m.navego === 'boolean')
            ? m as DelHtml : undefined;
        case 'abrir': case 'encender': return texto(m.hilo, 200) ? m as DelHtml : undefined;
        case 'comentar':
        case 'seleccion': {
            if (m.seleccion === undefined) return m.tipo === 'seleccion' ? { telar: MARCA, tipo: 'seleccion' } : undefined;
            const s = m.seleccion as Record<string, unknown> | null;
            if (!s || !texto(s.cita) || !texto(s.antes, 400) || !texto(s.despues, 400)) return undefined;
            if (!Number.isFinite(s.inicio) || !Number.isFinite(s.fin)) return undefined;
            const c = s.caja as Record<string, unknown> | null;
            if (!c || !CAJA.every(k => Number.isFinite(c[k]))) return undefined;
            return m as DelHtml;
        }
        default: return undefined;
    }
}
