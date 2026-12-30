// El estado de una terminal: lo que la página pone sobre la terminal de un hilo cuando no hay terminal que mirar. De fondo,
// una animación del motor (componentes/animacion.ts) que llena el área de la terminal, con la semilla del hilo (sale de su
// nombre: cada uno tiene la suya); encima, una ventana de la casa (componentes/ventana.ts), centrada en horizontal y a un
// tercio del alto, que dice lo que importa primero y el porqué debajo, tenue:
//
//   ⚠ «Faro» no existe                                   el hilo y lo que le pasa: si no cabe, el nombre se corta con «…»
//   se cerró o se descartó: ya no está en la lista       por qué, corto y tenue (sin repetir el nombre)
//   ─────────────────────────── ⏎ retomar  ⎋ siguiente   lo que se puede hacer (la tecla en el pie)
//
// Los estados: dormido (componentes/dormido.ts, con su campo y «despertar») y las fallas de abajo: el hilo no existe, no se
// pudo abrir su terminal, o su máquina no responde. Las piezas comunes (la capa, el fondo, el lugar y el título con el
// nombre que se corta) son de aquí; cómo se ven, media/css/estado-terminal.css. Solo arma HTML: lo pone en la terminal y
// atiende sus botones web/terminal-falla.ts (el dormido, web/dormido.ts); el catálogo (/componentes#dormido) los muestra
// en cada caso.

import { esc } from '../estilo';
import { C, I } from '../web/iconos';
import { pieza, type Tono } from './item';
import { pieVentana, ventana } from './ventana';
import type { Boton } from './boton';

/** La semilla de la animación de un hilo: de su nombre, así cada uno tiene la suya y siempre la misma. */
export function semillaDe(hilo: string): number {
    let h = 2166136261;
    for (const c of hilo) { h ^= c.codePointAt(0)!; h = Math.imul(h, 16777619); }
    return (h >>> 0) % 9973 + 1;
}

/** La primera línea: lo que le pasa al hilo, con su nombre entre comillas. El nombre es lo que se corta con «…» si no cabe
 *  (entero, en el globo); lo de antes («no se pudo abrir»), las comillas y lo de después («duerme») se ven siempre. */
export function tituloHilo(hilo: string, o: { antes?: string; despues?: string }): string {
    return `<span class="estado-nombre-linea" title="${esc(hilo)}">`
        + `${o.antes ? `<span class="estado-antes">${esc(o.antes)} </span>` : ''}<span class="estado-comilla">«</span>`
        + `<span class="estado-nombre">${esc(hilo)}</span><span class="estado-verbo">»${o.despues ? ` ${esc(o.despues)}` : ''}</span></span>`;
}

/** El fondo animado: una animación del motor en panel, con la semilla del hilo (la anima web/animaciones.ts, o el
 *  catálogo con `animarTodas`). `parametros`: los de la animación, como `data-*` (la tinta). */
export function fondoEstado(p: { hilo: string; animacion: string; t?: number; parametros?: Record<string, string> }): string {
    const extra = Object.entries(p.parametros ?? {}).map(([k, v]) => ` data-${esc(k)}="${esc(v)}"`).join('');
    return `<div class="estado-fondo" aria-hidden="true" data-animacion="${esc(p.animacion)}" data-escala="panel"`
        + ` data-semilla="${semillaDe(p.hilo)}"${extra}${p.t !== undefined ? ` data-t="${p.t}"` : ''}></div>`;
}

/** La capa entera: el fondo y, encima, la ventana en su lugar. `clase`: la del estado (`estado-dormido`, `estado-falla`). */
export function capaEstado(p: { clase: string; hilo: string; fondo: string; ventana: string }): string {
    return `<div class="estado-capa ${esc(p.clase)}" data-hilo="${esc(p.hilo)}">${p.fondo}`
        + `<div class="estado-lugar">${p.ventana}</div></div>`;
}

// ── las fallas ──

/** La animación de fondo de una falla: el único lugar donde se elige. Cualquiera de la colección (componentes/animaciones)
 *  sirve; la de una terminal que no está es la del hilo que se corta. */
export const ANIMACION_FALLA = 'cortado';
/** Su tinta (el corte y sus fibras): la de alerta del tema, no la de peligro. Lo que no está no grita. */
export const TINTA_FALLA = 'atencion';

/** Qué le pasa: el hilo no existe (se cerró, se descartó, nunca hubo uno así), su terminal no se pudo abrir (una falla
 *  de aquí o de allá), o su máquina no responde (fuera de línea: web/alcance.ts). */
export type CasoFalla = 'no-existe' | 'no-abre' | 'fuera';

export interface PropsFalla {
    caso: CasoFalla;
    hilo: string;
    /** la segunda línea, tenue: por qué, en pocas palabras (sin el nombre: ya va arriba); de fábrica, la de su caso */
    porque?: string;
    /** está en el archivo (aquí): se ofrece «retomar» */
    retomar?: boolean;
    /** la falla puede ser pasajera: se ofrece «reintentar» */
    reintentar?: boolean;
    /** el hilo al que lleva la salida (el que sigue en la lista); sin él, la salida cierra esta vista */
    siguiente?: string;
    /** fuera: si se ofrece escribirle (su conversación, con la caja: el mensaje espera en el bus) */
    escribirle?: boolean;
    /** fuera: despertarlo al volver ya está en cola (el botón, apagado) */
    enCola?: boolean;
    /** la animación de fondo (de fábrica, ANIMACION_FALLA) */
    animacion?: string;
    /** quieta en ese instante (el catálogo, para fotografiarla) */
    t?: number;
}

/** El porqué de fábrica de cada caso, si no hay uno mejor. */
export const PORQUE: Record<CasoFalla, string> = {
    'no-existe': 'se cerró o se descartó: ya no está en la lista',
    'no-abre': 'su terminal se cerró al abrirse',
    fuera: 'no se sabe de ella: su terminal vuelve cuando vuelva',
};

/** Lo que dijo telar al no poder abrirla, corto y sin el nombre del hilo (va arriba): «no hay un hilo «Faro»» no
 *  dice nada nuevo; «telar: «Faro» no tiene ventana» pasa a «no tiene ventana». */
export function porqueCorto(motivo: string, hilo: string, tope = 160): string {
    let t = motivo.trim().replace(/^telar:\s*/, '');
    if (hilo) {
        // el nombre entre comillas (suelto podría ser una palabra cualquiera), con lo que lo une al resto: «el hilo», «de»,
        // los dos puntos
        const n = `«${hilo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}»`;
        t = t.replace(new RegExp(`^(el hilo\\s+)?${n}\\s*:?\\s*`), '')
            .replace(new RegExp(`\\s*(de |del hilo |el hilo )?${n}`, 'g'), '');
    }
    t = t.replace(/\s+/g, ' ').trim();
    return t.length > tope ? `${t.slice(0, tope - 1).trimEnd()}…` : t;
}

/** Por qué se cerró una terminal: la razón del cierre o, si no trae, la última línea que salió por ella (`cola`). La razón
 *  de un WebSocket lleva 123 bytes: si llegó cortada («…») y esa línea es la misma, va la línea, entera. */
export function motivoDelCierre(razon: string, cola: string): string {
    // eslint-disable-next-line no-control-regex
    const lineas = cola.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    const ultima = (lineas.pop() ?? '').replace(/^telar: /, '');
    const dada = razon.replace(/^telar: /, '');
    const cortada = dada.endsWith('…') && ultima.startsWith(dada.slice(0, -1));
    return (cortada ? ultima : dada || ultima) || 'la terminal se cerró al abrirse';
}

/** Si lo que dijo telar es que el hilo no existe (`telar mirar`: «no hay un hilo «X»»). */
export const diceNoExiste = (motivo: string): boolean => /^(telar:\s*)?(aquí\s+)?no hay un hilo\b/i.test(motivo.trim());

/** El título de cada caso: lo de antes y lo de después del nombre. */
const TITULO: Record<CasoFalla, { antes?: string; despues?: string; icono: string; tono: Tono }> = {
    'no-existe': { despues: 'no existe', icono: I.alerta, tono: 'atencion' },
    'no-abre': { antes: 'no se pudo abrir', icono: I.alerta, tono: 'atencion' },
    fuera: { antes: 'la máquina de', despues: 'no responde', icono: I.remoto, tono: 'remoto' },
};

/** Los botones del pie, según el caso: lo que suele arreglarlo primero (con ⏎), lo demás, y siempre la salida (⎋). */
export function botonesFalla(p: PropsFalla): Boton[] {
    const b: Boton[] = [];
    let primero = true;
    const tecla = () => (primero ? (primero = false, { tecla: '⏎' }) : {});
    if (p.retomar) b.push({ texto: 'retomar', accion: 'retomar', color: C.hecho, icono: I.retomar, ...tecla(),
        ayuda: 'está en el archivo: abre su agente con su conversación' });
    if (p.caso === 'fuera') {
        b.push({ texto: p.enCola ? 'ya en cola' : 'despertar al volver', accion: 'despertar', color: C.hecho, icono: I.retomar,
            ...(p.enCola ? { estado: 'deshabilitado' as const } : tecla()),
            ayuda: p.enCola ? 'ya espera en cola: se despierta cuando vuelva' : 'que se despierte cuando su máquina vuelva (queda en cola aquí)' });
        if (p.escribirle) b.push({ texto: 'escribirle', accion: 'escribirle', color: C.ir, icono: I.conversacion,
            ayuda: 'su conversación, con la caja para escribirle: el mensaje espera en el bus y le llega al volver' });
    }
    if (p.reintentar) b.push({ texto: 'reintentar', accion: 'reintentar', color: C.otro, icono: I.releer, ...tecla(),
        ayuda: 'volver a abrir su terminal' });
    b.push(p.siguiente
        ? { texto: 'siguiente', accion: 'salir', tecla: '⎋', tono: 'callado', ayuda: `ir a «${p.siguiente}», el que sigue en la lista` }
        : { texto: 'cerrar', accion: 'salir', tecla: '⎋', tono: 'callado', ayuda: 'cerrar esta vista y volver al dashboard' });
    return b;
}

/** La ventana de una falla, sola (sin el fondo). */
export function ventanaFalla(p: PropsFalla): string {
    const t = TITULO[p.caso];
    const porque = (p.porque ?? '').trim() || PORQUE[p.caso];
    return ventana({ clase: `ventana-estado ventana-falla caso-${p.caso}${t.antes ? ' largo' : ''}`, iconos: pieza({ icono: t.icono, tono: t.tono }, 'estado-icono'),
        tituloHtml: tituloHilo(p.hilo, t), ayuda: porque, pie: pieVentana(botonesFalla(p)) });
}

/** El modal entero de una falla: el fondo animado y, encima, la ventana en su lugar. */
export function modalFalla(p: PropsFalla): string {
    return capaEstado({ clase: `estado-falla caso-${p.caso}`, hilo: p.hilo,
        fondo: fondoEstado({ hilo: p.hilo, animacion: p.animacion ?? ANIMACION_FALLA, t: p.t,
            parametros: { tinta: p.caso === 'fuera' ? 'remoto' : TINTA_FALLA } }),
        ventana: ventanaFalla(p) });
}
