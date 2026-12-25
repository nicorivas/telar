// Una sección de la configuración (⚙): una entrada del menú vertical y lo que se ve a su derecha. Cada una vive
// en su archivo de esta carpeta y se nombra en el registro de configuracion.ts: agregar una es escribir su archivo
// y sumarla ahí. Lo que necesita del resto (dibujar, la configuración leída, el día) le llega en el Contexto.

import type * as cli from '../../../cli';
import { esc } from '../../../estilo';
import type { Dia } from '../dia';
import type { EnBarra } from '../pantalla';
import type { Paginas } from '../pagina';
import type { MensajeDia } from '../vista';

/** Lo que la configuración le da a cada sección. */
export interface Contexto {
    /** dibuja la sección: su cuerpo va a la derecha del menú, bajo su título. `barra`: lo suyo en la barra de la pantalla,
     *  si tiene (sus vistas, moverse, volver de una ficha) */
    pintar(cuerpo: string[], barra?: EnBarra): void;
    /** cambia un pedazo sin repintar: lo escrito en un formulario no se pierde */
    parcial(id: string, html: string): void;
    /** las teclas de la sección (⏎, 1, 2…): se vacían al entrar a otra */
    readonly teclas: Map<string, () => unknown>;
    /** si es la que se ve: una lectura que vuelve tarde no pinta encima de otra */
    seVe(clave: string): boolean;
    /** cómo se dibuja una página (la de configuración de un módulo, con su lienzo) */
    readonly paginas: Paginas;
    /** la configuración resuelta (`/config`), leída al entrar a ⚙; y releerla, después de cambiar algo */
    config(): cli.JsonConfig | undefined;
    releerConfig(): Promise<void>;
    /** lo del dashboard que la configuración mira o cambia */
    readonly dashboard: {
        /** el día leído: las fallas de los proveedores, si hay agenda */
        dia(): Dia | undefined;
        /** releerlo (con la red: después de cambiar de dónde sale la agenda) */
        actualizar(conRed: boolean): Promise<void>;
        /** todas sus pestañas, con su clave y su nombre, en el orden de siempre */
        pestanas(): { clave: string; nombre: string }[];
        /** el orden y las ocultas de `[dashboard]`, y ponerlos (lo que guardó `telar config --pestanas`) */
        orden(): { orden: string[]; ocultas: string[] };
        usarOrden(d: { orden: string[]; ocultas: string[] }): void;
    };
}

export interface Seccion {
    /** su llave: la del menú (`data-valor`) y la de `abrir` */
    readonly clave: string;
    readonly nombre: string;
    /** en una línea, qué se configura ahí: va junto al título y al pasar el mouse por el menú */
    readonly ayuda: string;
    /** si va en el menú (los mensajes entre hilos, solo con más de una máquina) */
    visible?(): boolean;
    /** sus pestañas, si tiene: se entra a una con `abrir(clave)`, y el buscador las ofrece (⌘K) */
    partes?(): { clave: string; nombre: string; ayuda: string }[];
    /** al entrar: lee lo que le falte y se dibuja. `sub`, lo de adentro que se pide (`modulos:whatsapp`: su
     *  configuración) */
    abrir(sub?: string): Promise<void>;
    /** se dibuja con lo que ya tiene (el refresco de cada minuto, al volver a ella) */
    pintar(): void;
    /** una acción de su página (`data-accion`): true si era suya */
    accion?(accion: string, valor: string, m: MensajeDia): Promise<boolean>;
    /** otro mensaje de su página (las previas de un formulario): true si era suyo */
    mensaje?(m: MensajeDia): Promise<boolean>;
}

export type FabricaSeccion = (ctx: Contexto) => Seccion;

/** Lo que hay que saber de una sección y no cabe en el globo de una de sus filas: un párrafo tenue, en la columna de los
 *  nombres. HTML de la página (con su `code`, un enlace). */
export const nota = (html: string): string => `<p class="config-nota">${html}</p>`;

/** Lo que no se pudo, en el mismo lugar; nada, si no hay qué decir. */
export const falla = (texto: string): string[] => texto ? [`<p class="config-nota tono-peligro" role="alert">${esc(texto)}</p>`] : [];

/** Mientras se lee por primera vez. */
export const LEYENDO = '<p class="config-nota">leyendo…</p>';
