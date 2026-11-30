// La jornada: el día en una línea, de ahora en adelante. Responde de un vistazo cuánto falta para la próxima reunión y
// cuál es: una barra que va de ahora al fin de la jornada (lo que ya pasó no se dibuja) y una línea de texto, «en 1h 20m
// Revisión de diseño», con el nombre cortado a 20 caracteres («Cierre de la semana…»). Sin horas a la vista ni la
// palabra «libre»: el tiempo, en relativo; la hora y el nombre entero, en el globo del texto. La que viene después de
// la próxima no se nombra (está en la barra, y en su globo).
//
//   ━━━━━━███━━━━━███████━━━━━   en 1h 20m Revisión de diseño
//   ahora     la próxima
//
// Durante una reunión dice cuánto le queda, en su color: «queda 40m Revisión de diseño» (las que se pisan con ella son
// un solo rato ocupado: lo que queda es hasta que terminan todas). Las unidades, como en las columnas de la página
// («49m», «2h»): «25m», «2h 10m».
//
// Cuenta como reunión solo lo que es con otras personas (una cita: `clase: 'reunion'`); un bloque propio o la rutina
// (el almuerzo) se dibujan, más tenues, pero no se nombran. De una cita importa lo que la persona respondió a la
// invitación (`respuesta`, la de `telar hoy`): la rechazada no se dibuja ni cuenta (lo que llega solo para estar al
// tanto, lo rechaza, y no le ocupa el tiempo); la aceptada, la tentativa y la que organiza ella (sin respuesta) son
// reuniones. La que no ha respondido también cuenta (lo sin responder es lo que todavía no mira, no lo que no va a ir),
// pero se dibuja solo con su borde, como la cita sin aceptar del calendario, y el texto lo dice: «en 40m Comité (sin
// responder)». Sin reuniones por delante (ninguna en el día, o ya pasó la última) no dice nada: `leer` da null y
// `jornada` un texto vacío.
//
// Lo que se ve lo decide el ancho que le dan (es un contenedor: jornada.css): con holgura, la barra y el texto entero;
// después, la barra más corta; después, sin el nombre, «en 1h 20m»; después, sin la barra; y al final nada. En la
// cabecera de la página es lo primero que cede (marco.css). Los datos los pone quien la usa (en la página,
// web/jornada.ts, con la agenda de `telar hoy`, y la repinta al cambiar el minuto); el componente no lee nada. En el
// catálogo, /componentes#jornada.
//
// La barra se eligió el 17-nov entre tres (una franja con las horas adentro y una en letras, de terminal):
// docs/propuestas/componentes.md, «El día en una línea». El 27-nov dejó el pasado y la palabra «libre».

import { esc } from '../estilo';

/** De qué es un tramo del día: una reunión (con otras personas), un bloque propio o la rutina. */
export type Clase = 'reunion' | 'bloque' | 'rutina';

/** Lo que la persona respondió a una invitación (el `respuesta` de `telar hoy`); vacío si no aplica: un evento propio,
 *  o uno que organiza ella. */
export type Respuesta = '' | 'aceptada' | 'rechazada' | 'tentativa' | 'sin_responder';

/** Un tramo del día, en minutos desde la medianoche. */
export interface Tramo { inicio: number; fin: number; titulo: string; clase: Clase; respuesta?: Respuesta }

/** Si se dibuja: todo menos lo rechazado. */
export const seDibuja = (t: Tramo): boolean => t.respuesta !== 'rechazada';

/** Si ocupa el tiempo de la persona, y corta lo libre: una reunión que no rechazó (la sin responder, también). */
export const ocupa = (t: Tramo): boolean => t.clase === 'reunion' && t.respuesta !== 'rechazada';

/** Una reunión que todavía no responde: se dibuja con su borde, y el texto lo dice. */
const sinResponder = (t?: Tramo): boolean => t?.clase === 'reunion' && t.respuesta === 'sin_responder';

/** Cómo se dibuja un tramo: su clase, y la reunión sin responder, además, con su marca. */
const comoSeDibuja = (t: Tramo): string => (sinResponder(t) ? 'reunion sin-responder' : t.clase);

export interface Jornada {
    /** la hora de ahora, en minutos desde la medianoche */
    ahora: number;
    /** la jornada, en minutos: su comienzo y su fin. La barra va de ahora a `hasta` (o al fin de la última reunión, si
     *  termina después); `desde` ya no se dibuja (lo que pasó no está) */
    desde: number;
    hasta: number;
    tramos: Tramo[];
}

/** Lo que dice el texto: la próxima reunión, o la de ahora. */
export interface Lectura {
    estado: 'proxima' | 'reunion';
    /** cuánto falta, en minutos: para que empiece la próxima, o para que termine la de ahora (con las que se pisan) */
    dura: number;
    /** la reunión que se nombra: la próxima, o la de ahora */
    tramo: Tramo;
}

/** Menos que esto para la próxima, y se avisa: el color del cuidado. */
export const POCO = 10;

/** Hasta cuántos caracteres del nombre se ven; el resto, en el globo. */
export const LARGO = 20;

/** Cómo está el día ahora. Null si no hay nada por delante: ninguna reunión, o ya pasó la última. */
export function leer(j: Jornada): Lectura | null {
    // a la misma hora, primero la que respondió: es la que se nombra
    const rs = j.tramos.filter(t => ocupa(t) && t.fin > t.inicio)
        .sort((a, b) => a.inicio - b.inicio || Number(sinResponder(a)) - Number(sinResponder(b)) || a.fin - b.fin);
    const actual = rs.find(r => r.inicio <= j.ahora && j.ahora < r.fin);
    if (actual) {
        // las que se pisan con ella son un solo rato ocupado; la que empieza justo cuando termina, no
        let fin = actual.fin;
        for (const r of rs) if (r.inicio < fin && r.fin > fin) fin = r.fin;
        return { estado: 'reunion', dura: fin - j.ahora, tramo: actual };
    }
    const siguiente = rs.find(r => r.inicio > j.ahora);
    return siguiente ? { estado: 'proxima', dura: siguiente.inicio - j.ahora, tramo: siguiente } : null;
}

/** «25m», «1h», «2h 10m»: cuánto falta, con las unidades de las columnas de la página («49m», «2h»). */
export function duracion(m: number): string {
    const n = Math.max(1, Math.round(m));
    if (n < 60) return `${n}m`;
    const h = Math.floor(n / 60), r = n % 60;
    return r ? `${h}h ${r}m` : `${h}h`;
}

/** «9:00», «13:30». */
export function hora(m: number): string {
    const n = Math.round(m);
    return `${Math.floor(n / 60) % 24}:${String(n % 60).padStart(2, '0')}`;
}

/** Los primeros `LARGO` caracteres de un nombre y «…» si sigue. */
export function corto(t: string, largo = LARGO): string {
    const cs = Array.from(t.trim());
    return cs.length > largo ? `${cs.slice(0, largo).join('').trimEnd()}…` : cs.join('');
}

const sp = (clase: string, html: string) => `<span class="${clase}">${html}</span>`;

/** Lo que se dice de un tramo en el globo, entre paréntesis: lo que es si no es una reunión, y de una reunión, si no
 *  está firme. */
const DE: Partial<Record<Respuesta, string>> = { sin_responder: 'sin responder', tentativa: 'tentativa' };
const nota = (t: Tramo) => (t.clase !== 'reunion' ? ` (${t.clase})` : DE[t.respuesta ?? ''] ? ` (${DE[t.respuesta ?? '']})` : '');

/** Un tramo en un globo: su hora y su nombre entero, «11:30–12:30 Revisión de diseño (tentativa)». */
const enGlobo = (t: Tramo) => `${hora(t.inicio)}–${hora(t.fin)} ${t.titulo}${nota(t)}`;

/** La línea de texto: cada parte con su clase, para que el ancho decida cuáles quedan (jornada.css). En el globo, la
 *  reunión que nombra con su hora y su nombre entero. */
export function texto(l: Lectura): string {
    const nombre = sp('j-luego', ` ${esc(corto(l.tramo.titulo))}${sinResponder(l.tramo) ? sp('j-sin', ' (sin responder)') : ''}`);
    const globo = `${l.estado === 'reunion' ? 'ahora: ' : ''}${enGlobo(l.tramo)}`;
    const dura = l.estado === 'reunion' ? sp('j-dura reunion', duracion(l.dura))
        : sp(`j-dura libre${l.dura < POCO ? ' poco' : ''}`, duracion(l.dura));
    return `<span class="jornada-texto" title="${esc(globo)}">${sp('j-que', l.estado === 'reunion' ? 'queda ' : 'en ')}${dura}${nombre}</span>`;
}

/** Dónde cae un minuto en la barra, que va de `desde` a `hasta`, en %. */
const pct = (desde: number, hasta: number, m: number) => (100 * (Math.min(Math.max(m, desde), hasta) - desde)) / Math.max(1, hasta - desde);
const redondo = (x: number) => Math.round(x * 100) / 100;

/** Lo que dice el globo de la barra: de ahora al fin de la jornada, y cada tramo que se dibuja, con su hora. */
function ayuda(j: Jornada, hasta: number): string {
    const ts = j.tramos.filter(t => seDibuja(t) && t.fin > j.ahora).sort((a, b) => a.inicio - b.inicio);
    return `ahora ${hora(j.ahora)} – ${hora(hasta)}${ts.map(t => `\n${enGlobo(t)}`).join('')}`;
}

/** La barra fina, de ahora al fin de la jornada (o de la última reunión, si termina después): la pista es lo que viene;
 *  las reuniones en su color (la sin responder, solo su borde), lo propio tenue, lo rechazado no está. Lo que ya pasó
 *  no se dibuja, y la que está en curso, desde ahora. */
function barra(j: Jornada): string {
    const desde = j.ahora;
    const hasta = Math.max(j.hasta, ...j.tramos.filter(ocupa).map(t => t.fin));
    const tramos = j.tramos.filter(t => seDibuja(t) && t.fin > desde && t.inicio < hasta).map(t => {
        const x = pct(desde, hasta, t.inicio), w = pct(desde, hasta, t.fin) - x;
        return `<span class="j-tramo ${comoSeDibuja(t)}" style="inset-inline-start: ${redondo(x)}%; inline-size: ${redondo(w)}%"></span>`;
    }).join('');
    return `<span class="jornada-barra" title="${esc(ayuda(j, hasta))}">${tramos}</span>`;
}

/** El día en una línea, en HTML: la barra y el texto. Vacío si no hay nada por delante (ver `leer`). */
export function jornada(j: Jornada): string {
    const l = leer(j);
    if (!l) return '';
    return `<div class="jornada ${l.estado}"><div class="jornada-fila">${barra(j)}${texto(l)}</div></div>`;
}
