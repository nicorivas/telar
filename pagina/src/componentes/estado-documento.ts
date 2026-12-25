// El estado de un documento que no se pudo mostrar: lo que pone el visor (web/carpeta.ts) en el lugar del archivo cuando no
// lo hay. Las mismas piezas que el estado de una terminal (componentes/estado-terminal.ts): de fondo, la animación de una
// falla con la semilla de la ruta; encima, una ventana de la casa, centrada en horizontal y a un tercio del alto:
//
//   ⌕ «x.html» no está                                   el archivo y lo que le pasa: si no cabe, el nombre se corta con «…»
//   no existe en servidor ni en laptop                   por qué, corto y tenue
//   servidor:~/telar-entrada/x.html                      la ruta entera, como se pidió: se puede seleccionar y copiar
//   ──────────── ⏎ abrir la carpeta  copiar la ruta  ⎋ cerrar      lo que se puede hacer (la tecla en el pie)
//
// Los casos, uno por cada cosa que puede pasar, cada uno con su ícono y su tinta (nunca por tamaño):
//
// · no-existe   no está donde se pidió, ni en las otras máquinas donde se buscó   ⌕ en la de alerta
// · secreto     una llave (o lo que `[bus] no_leer` no deja leer a otra máquina)   el candado, tenue: no es una falla
// · no-contesta la máquina donde está no responde                                    el de otra parte, como una terminal
// · no-se-lee   otra cosa (un permiso, un hilo sin carpeta)                          ⚠ en la de alerta
// · binario     está, pero no es texto ni un .html: se baja, y si el navegador lo       el del archivo, tenue: no es una
//               muestra solo (una imagen, un PDF), se abre en una pestaña               falla
//
// Lo que se ofrece sale de lo que trae la falla (telar.servicios.documentos, `Falla`): bajarlo y abrirlo en una pestaña si
// se puede (un binario), abrir la carpeta más cercana que sí está, reintentar si la máquina no contestó, copiar la ruta
// siempre, y una salida: volver al anterior (⌫) o cerrar (⎋).
// Solo arma HTML; lo pone y atiende sus botones web/carpeta.ts. Cómo se ve: media/css/estado-terminal.css. El catálogo
// (/componentes#dormido) lo muestra en cada caso y tema.

import { esc } from '../estilo';
import { C, I } from '../web/iconos';
import type { Boton } from './boton';
import { ANIMACION_FALLA, capaEstado, fondoEstado, tituloHilo } from './estado-terminal';
import { pieza, type Tono } from './item';
import { pieVentana, ventana } from './ventana';

export type CasoDocumento = 'no-existe' | 'secreto' | 'no-contesta' | 'no-se-lee' | 'binario';

export interface PropsFallaDocumento {
    caso: CasoDocumento;
    /** la ruta como se pidió (con «máquina:» delante si es de otra): de ella sale el nombre del título */
    ruta: string;
    /** la frase de lo que pasó, tenue (la que da la API); de fábrica, la de su caso */
    porque?: string;
    /** la máquina donde se pidió ("" esta): la del título de una que no contesta */
    maquina?: string;
    /** la carpeta más cercana que sí está, como se vuelve a pedir: se ofrece abrirla */
    carpeta?: string;
    /** se puede bajar entero (un binario): se ofrece, primero */
    bajar?: boolean;
    /** el navegador lo muestra solo (una imagen, un PDF): se ofrece abrirlo en una pestaña */
    pestana?: boolean;
    /** el anterior, si hay a qué volver (su nombre): la salida es volver (⌫) y no cerrar */
    volver?: string;
    /** quieta en ese instante (el catálogo, para fotografiarla) */
    t?: number;
}

/** El porqué de fábrica de cada caso. */
export const PORQUE_DOCUMENTO: Record<CasoDocumento, string> = {
    'no-existe': 'no existe',
    secreto: 'es una llave: no se lee desde la página',
    'no-contesta': 'no responde: su archivo vuelve cuando vuelva',
    'no-se-lee': 'no se pudo leer',
    binario: 'no es texto: se baja entero',
};

/** El título, el ícono y la tinta de cada caso. */
const CASOS: Record<CasoDocumento, { despues: string; icono: string; tono: Tono; tinta: string }> = {
    'no-existe': { despues: 'no está', icono: I.buscar, tono: 'atencion', tinta: 'atencion' },
    secreto: { despues: 'es secreto', icono: I.privado, tono: 'tenue', tinta: 'tenue' },
    'no-contesta': { despues: 'no contesta', icono: I.remoto, tono: 'remoto', tinta: 'remoto' },
    'no-se-lee': { despues: 'no se pudo leer', icono: I.alerta, tono: 'atencion', tinta: 'atencion' },
    binario: { despues: 'no se muestra aquí', icono: I.archivo, tono: 'tenue', tinta: 'tenue' },
};

/** «servidor:» delante de una ruta. */
const MAQUINA = /^[A-Za-z0-9][\w-]*:(?!\/\/)/;

/** El nombre del archivo de una ruta (sin la máquina ni las carpetas). */
export function nombreDeRuta(ruta: string): string {
    const sin = ruta.replace(MAQUINA, '').replace(/\/+$/, '');
    return sin.split('/').pop() || sin || ruta;
}

/** Los botones del pie: lo que suele servir primero (con ⏎), lo demás, y la salida. */
export function botonesFallaDocumento(p: PropsFallaDocumento): Boton[] {
    const b: Boton[] = [];
    let primero = true;
    const tecla = () => (primero ? (primero = false, { tecla: '⏎' }) : {});
    if (p.bajar) b.push({ texto: 'bajar', accion: 'falla-bajar', color: C.ir, icono: I.traer, ...tecla(),
        ayuda: `bajar ${nombreDeRuta(p.ruta)} entero` });
    if (p.pestana) b.push({ texto: 'abrir en una pestaña', accion: 'falla-pestana', color: C.ir, icono: I.externo, ...tecla(),
        ayuda: 'abrirlo en una pestaña del navegador, que lo muestra solo' });
    if (p.caso === 'no-contesta') b.push({ texto: 'reintentar', accion: 'falla-reintentar', color: C.otro, icono: I.releer, ...tecla(),
        ayuda: 'volver a pedirlo' });
    if (p.carpeta) b.push({ texto: 'abrir la carpeta', accion: 'falla-carpeta', color: C.ir, icono: I.carpeta, ...tecla(),
        ayuda: `abrir ${p.carpeta}, la carpeta más cercana que sí está` });
    b.push({ texto: 'copiar la ruta', accion: 'falla-copiar', color: C.otro, icono: I.copiar, ...tecla(),
        ayuda: `copiar ${p.ruta}: para pegarla en una terminal o en un mensaje` });
    b.push(p.volver
        ? { texto: 'volver', accion: 'doc-atras', tecla: '⌫', tono: 'callado', ayuda: `volver a ${p.volver}` }
        : { texto: 'cerrar', accion: 'doc-cerrar', tecla: '⎋', tono: 'callado', ayuda: 'cerrar el visor' });
    return b;
}

/** La ventana de la falla, sola (sin el fondo). */
export function ventanaFallaDocumento(p: PropsFallaDocumento): string {
    const c = CASOS[p.caso];
    // una máquina que no contesta: lo que no responde es ella, y el archivo va en la ruta de abajo
    const quien = p.caso === 'no-contesta' && p.maquina ? p.maquina : nombreDeRuta(p.ruta);
    const porque = (p.porque ?? '').trim() || PORQUE_DOCUMENTO[p.caso];
    return ventana({
        clase: `ventana-estado ventana-falla ventana-falla-documento caso-${p.caso}`,
        iconos: pieza({ icono: c.icono, tono: c.tono }, 'estado-icono'),
        tituloHtml: tituloHilo(quien, { despues: c.despues }),
        ayuda: porque,
        cuerpo: p.ruta ? `<code class="estado-ruta" title="${esc(p.ruta)}">${esc(p.ruta)}</code>` : undefined,
        pie: pieVentana(botonesFallaDocumento(p)),
    });
}

/** La animación y su tinta, para quien la pone en marcha (web/carpeta.ts). */
export const fondoDe = (caso: CasoDocumento): { animacion: string; tinta: string } => ({ animacion: ANIMACION_FALLA, tinta: CASOS[caso].tinta });

/** La falla entera: el fondo animado (con la semilla de la ruta) y, encima, la ventana en su lugar. */
export function capaFallaDocumento(p: PropsFallaDocumento): string {
    return capaEstado({ clase: `estado-falla estado-documento caso-${p.caso}`, hilo: p.ruta,
        fondo: fondoEstado({ hilo: p.ruta, animacion: ANIMACION_FALLA, t: p.t, parametros: { tinta: CASOS[p.caso].tinta } }),
        ventana: ventanaFallaDocumento(p) });
}
