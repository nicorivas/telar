// La franja de avisos: una fila arriba de la barra de hilos, del alto de la barra de la pantalla de al lado (sus líneas
// de abajo calzan), con el estado del sistema y de los hilos: la conexión con telar, una fuente que no se pudo leer, una
// terminal reconectándose, una página o una versión nueva. No el trabajo: lo que espera a la persona tiene su lugar
// (Táctica) y aquí no se repite.
//
//   ┌ franja ─────────────────────────┐
//   │ ⚡ sin conexión con telar  +2  ‹ │   ← lo más grave, en su color y con su ícono; «+N», los demás; ‹ pliega la barra
//   ├─────────────────────────────────┤
//   │ ⌄ DASHBOARD                     │
//
// Tranquila, sin avisos, dice en tenue cuándo se leyó la lista por última vez («al día · 18:42»). Un clic abre la lista
// entera, sin prosa: cada aviso con su cabecera (lo que pasa y desde cuándo), sus datos en filas cortas (componentes/item.ts:
// un ícono y un dato: «2 sugerencias», la máquina, lo que falta; la que lleva a su lugar se aprieta) y, al pie, sus
// botones como los de una ventana (componentes/boton.ts, «la tecla en el pie»: la lista no atiende teclas, así que en su
// lugar va el ícono). Lo que se explica de una fila o de un botón va en su globo. A la derecha, en su celda
// cuadrada, el ‹ que pliega la barra entera (es de la barra, no de una sección: por eso va en su primera fila; en el
// teléfono la barra no se pliega y no está). Con la barra plegada queda solo el ícono del aviso; donde no hay barra a la
// vista (el teléfono viendo un hilo, foco), un punto en el color del aviso junto al botón que la abre (`punto`).
//
// Los niveles, de lo más grave a lo menos, cada uno en su color: sin conexión (rojo, y calla lo que necesita a telar), un
// problema (rojo también: algo que un programa declara mal, `[avisos]`), una falla (cuidado), un aviso (el acento) y una
// nota (tenue: lo que se dice sin pedir nada, como una máquina apagada).
//
// Da HTML, como el resto de la página; un clic lleva `data-accion` (`franja-abrir`, `franja-ir`, `franja-accion`,
// `franja-plegar`) y
// `data-clave` (el aviso) y `data-valor` (la acción), que atiende quien la pone (web/franja.ts; el catálogo, solo dice
// qué haría). Lo que se avisa y cuándo se va lo lleva web/avisos.ts. Cómo se ve: media/css/franja.css.

import { esc } from '../estilo';
import { C, I } from '../web/iconos';
import { pieBotones, type Boton } from './boton';
import { circulo, type Movimiento } from './circulo';
import { item, type Tono } from './item';
import * as S from './senales';

export type Nivel = 'conexion' | 'problema' | 'falla' | 'aviso' | 'nota';

/** Los niveles, de lo más grave a lo menos; su nombre, para el globo y la lista. */
export const NIVELES: readonly { nivel: Nivel; nombre: string }[] = [
    { nivel: 'conexion', nombre: 'sin conexión' },
    { nivel: 'problema', nombre: 'problema' },
    { nivel: 'falla', nombre: 'falla' },
    { nivel: 'aviso', nombre: 'aviso' },
    { nivel: 'nota', nombre: 'nota' },
];

/** Una acción de un aviso (reintentar, recargar, instalar, dar por visto): su botón en el pie, con el ícono de lo que
 *  hace, su color (una tinta de `C`, web/iconos.ts; si no, el acento) y su globo (`ayuda`: lo que se explica de él).
 *  `cierra`: la que saca el aviso de la lista (visto): va al último, como cancelar en una ventana. */
export interface AccionAviso { id: string; texto: string; ayuda?: string; icono?: string; color?: string; cierra?: boolean }

/** Un dato de un aviso: una fila corta de la lista, con su ícono. */
export interface DatoAviso {
    icono: string;
    texto: string;
    /** a la derecha, tenue (desde cuándo espera) */
    meta?: string;
    tono?: Tono;
    /** su globo (si no, el dato entero) */
    ayuda?: string;
    /** un clic en la fila va adonde lleva el aviso: entonces el pie no lo repite */
    ir?: boolean;
}

/** Un aviso, como se dibuja. */
export interface AvisoFranja {
    /** único: dos avisos con la misma clave son el mismo, y el nuevo reemplaza al de antes */
    clave: string;
    nivel: Nivel;
    /** qué clase de aviso es (la conexión, una fuente, una versión): un ícono de la letra (web/iconos.ts) */
    icono: string;
    /** lo que pasa, corto: va en la franja */
    texto: string;
    /** lo que se sabe de él que su cabecera no dice, un dato por fila (en la lista) */
    datos?: DatoAviso[];
    /** de dónde sale, en el globo de su cabecera */
    ayuda?: string;
    /** desde cuándo, ya dicho («desde las 18:42», «hace 3 min») */
    cuando?: string;
    /** adónde lleva (el hilo, la pestaña, ⚙ versión), dicho: un clic en el aviso va ahí */
    ir?: string;
    /** el ícono de ese lugar, y lo que se explica de ir ahí (el globo de su botón) */
    irIcono?: string;
    irAyuda?: string;
    acciones?: AccionAviso[];
    /** algo en curso (instalando): en vez del ícono, el círculo de su movimiento */
    curso?: Movimiento;
}

const orden = (n: Nivel) => NIVELES.findIndex(x => x.nivel === n);

/** De lo más grave a lo menos; a igual nivel, como llegaron. */
export function ordenar(avisos: readonly AvisoFranja[]): AvisoFranja[] {
    return avisos.map((a, i) => ({ a, i })).sort((x, y) => orden(x.a.nivel) - orden(y.a.nivel) || x.i - y.i).map(x => x.a);
}

/** Lo que dice la franja: el más grave y cuántos más. */
export function masGrave(avisos: readonly AvisoFranja[]): { aviso?: AvisoFranja; mas: number } {
    const l = ordenar(avisos);
    return { aviso: l[0], mas: Math.max(0, l.length - 1) };
}

export interface Franja {
    avisos: readonly AvisoFranja[];
    /** sin avisos, lo que dice en tenue («al día · 18:42»), y su globo */
    calma?: string;
    calmaAyuda?: string;
    /** la lista desplegada, debajo */
    abierta?: boolean;
    /** la barra plegada: solo el ícono del más grave (la lista se abre igual, más ancha que ella) */
    plegada?: boolean;
    /** con el ‹ que pliega la barra, a la derecha (abierta: plegada, la barra se abre desde su franja angosta) */
    plegable?: boolean;
}

/** El ‹ que pliega la barra: en su celda cuadrada, al final de la franja. */
const plegar = `<a class="franja-plegar" data-accion="franja-plegar" title="plegar la barra de hilos"><span class="i">${I.atras}</span></a>`;

// en su ranura (del ancho de las de la barra, medida en la letra del texto), el ícono o el círculo de lo que está en curso
const icono = (a: AvisoFranja) => `<span class="franja-icono">${a.curso ? circulo({ mov: a.curso }) : `<span class="i">${esc(a.icono)}</span>`}</span>`;
const nombreNivel = (n: Nivel) => NIVELES.find(x => x.nivel === n)?.nombre ?? n;

/** La franja: tranquila, o el aviso más grave con «+N». Con `abierta`, la lista debajo (`lista`). */
export function franja(f: Franja): string {
    const { aviso, mas } = masGrave(f.avisos);
    const plegada = f.plegada ? ' plegada' : '';
    const pliegue = f.plegable && !f.plegada ? plegar : '';
    if (!aviso) {
        return `<div class="franja calma${plegada}"${f.calmaAyuda ? ` title="${esc(f.calmaAyuda)}"` : ''}>`
            + (f.plegada ? '' : `<span class="franja-texto">${esc(f.calma ?? '')}</span>${pliegue}`) + '</div>';
    }
    const ayuda = `${aviso.texto}${aviso.cuando ? ` · ${aviso.cuando}` : ''}${mas ? `\ny ${mas} ${mas === 1 ? 'aviso más' : 'avisos más'}` : ''}\nclic: ${f.abierta ? 'cerrar la lista' : 'qué pasa y qué hacer'}`;
    return `<div class="franja nivel-${aviso.nivel}${plegada}${f.abierta ? ' abierta' : ''}" data-accion="franja-abrir" role="button" aria-expanded="${!!f.abierta}" title="${esc(ayuda)}">`
        + icono(aviso)
        + (f.plegada ? '' : `<span class="franja-texto">${esc(aviso.texto)}</span>${mas ? `<span class="franja-mas">+${mas}</span>` : ''}${pliegue}`)
        + '</div>'
        + (f.abierta ? lista(f.avisos) : '');
}

/** Los datos de un aviso, una fila cada uno: el ícono en la columna del de la cabecera y el texto en la del suyo. */
const filas = (a: AvisoFranja): string => (a.datos ?? []).map(d => item({
    clases: ['franja-dato'], inicio: [{ icono: d.icono, tono: d.tono ?? 'tenue' }], titulo: d.texto,
    meta: d.meta ? { texto: d.meta } : d.ir ? { icono: I.siguiente } : undefined, ayuda: d.ayuda ?? d.texto,
    ...(d.ir ? { accion: 'franja-ir', datos: { clave: a.clave } } : {}),
})).join('');

/** El pie de un aviso, como el de una ventana: lo que hace, adónde lleva (si ninguna fila lo hace) y lo que lo saca. */
function pie(a: AvisoFranja): string {
    const de = (x: AccionAviso): Boton => ({ texto: x.texto, accion: 'franja-accion', valor: x.id, datos: { clave: a.clave },
        icono: x.icono, color: x.color, ayuda: x.ayuda });
    const acciones = a.acciones ?? [];
    const botones: Boton[] = [
        ...acciones.filter(x => !x.cierra).map(de),
        ...(a.ir && !a.datos?.some(d => d.ir) ? [{ texto: a.ir, accion: 'franja-ir', datos: { clave: a.clave }, icono: a.irIcono ?? I.adelante,
            color: C.ir, ayuda: a.irAyuda ?? `ir: ${a.ir}` }] : []),
        ...acciones.filter(x => x.cierra).map(de),
    ];
    return botones.length ? pieBotones(botones) : '';
}

/** La lista entera, de lo más grave a lo menos: cada aviso con su cabecera (su ícono, lo que pasa y desde cuándo; un clic
 *  va a su lugar, si tiene uno), sus datos en filas y su pie. */
export function lista(avisos: readonly AvisoFranja[]): string {
    const cada = ordenar(avisos).map(a => {
        const clave = ` data-clave="${esc(a.clave)}"`;
        const titulo = `${icono(a)}<span class="franja-aviso-texto">${esc(a.texto)}</span>`
            + (a.cuando ? `<span class="franja-cuando">${esc(a.cuando)}</span>` : '');
        const globo = [nombreNivel(a.nivel), a.ayuda, a.ir ? `clic: ${a.ir}` : ''].filter(Boolean).join(' · ');
        return `<div class="franja-aviso nivel-${a.nivel}"${clave}>`
            + (a.ir ? `<a class="franja-aviso-tit" data-accion="franja-ir"${clave} title="${esc(globo)}">${titulo}</a>`
                : `<div class="franja-aviso-tit" title="${esc(globo)}">${titulo}</div>`)
            + filas(a) + pie(a) + '</div>';
    });
    return `<div class="franja-lista" role="dialog" aria-label="avisos">${cada.join('') || '<div class="franja-vacia">sin avisos</div>'}</div>`;
}

/** Donde la franja no se ve (el teléfono viendo un hilo, foco): un punto en el color del aviso más grave (componentes/
 *  senales.ts), para ir dentro del botón que la muestra («‹ hilos», salir de foco). Nada si no hay avisos, o si lo más
 *  grave es una nota (no pide nada). */
export function punto(avisos: readonly AvisoFranja[]): string {
    const { aviso, mas } = masGrave(avisos);
    if (!aviso || aviso.nivel === 'nota') return '';
    return `<span class="franja-punto">${S.enLinea(S.avisoSistema(aviso.nivel, `${aviso.texto}${mas ? ` (y ${mas} más)` : ''}`))}</span>`;
}
