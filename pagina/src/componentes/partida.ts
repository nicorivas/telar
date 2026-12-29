// La pantalla con que parte el teléfono: elegir en qué parte de la vida se entra. Una tarjeta por mundo, que se reparten la
// pantalla: su arte, su nombre en su color, con quién se habla ahí y qué espera a la persona en él. Tocarla abre a su
// interlocutor. La del último mundo lleva el arte entero, y las demás tenue: es solo un acento, siempre se elige.
//
//   ┌──────────────────────────┐
//   │   (el telar tejiendo)    │
//   │ trabajo                  │
//   │ Oficina                  │
//   │ ● 2 respuestas  ⚖ 1      │
//   ├──────────────────────────┤
//   │  (el cielo de noche)     │
//   │ personal                 │
//   │ Hogar                    │
//   │ nada te espera           │
//   ├──────────────────────────┤
//   │ ☰ hilos de personal      │
//   └──────────────────────────┘
//
// Es el único lugar que cuenta lo de todos los mundos a la vez: aquí todavía no se está en ninguno. Da HTML; lo vivo y las
// cuentas son web/partida.ts. Usa las tarjetas de la ventana de mundos (`.mt-…`, media/css/mundos.css).

import { esc } from '../estilo';
import { I } from '../web/iconos';
import { arte, arteDeMundo, cuadro } from './arte';
import { circulo } from './circulo';
import type { Mundo } from './modos-mundos';

/** Lo que espera a la persona en un mundo: respuestas que no ha visto, agentes detenidos preguntándole algo, y decisiones. */
export interface Espera { respuestas: number; preguntas: number; decisiones: number }

export interface TarjetaPartida {
    mundo: Pick<Mundo, 'clave' | 'nombre' | 'color' | 'arte'>;
    /** con quién se habla ahí; "" si el mundo no lo dice (se entra a su lista de hilos) */
    con: string;
    /** undefined mientras no se sabe: no se dice «nada» sin saberlo */
    espera?: Espera;
    /** el último al que se entró */
    ultimo?: boolean;
    /** se tocó y se está abriendo */
    abriendo?: boolean;
}

const cuantas = (n: number, una: string, varias: string) => `${n} ${n === 1 ? una : varias}`;

/** Lo que espera, en palabras (el globo y quien no ve la pantalla). */
export function decirEspera(e: Espera | undefined): string {
    if (!e) return '';
    const l = [e.respuestas && cuantas(e.respuestas, 'respuesta', 'respuestas'), e.preguntas && cuantas(e.preguntas, 'pregunta', 'preguntas'),
        e.decisiones && cuantas(e.decisiones, 'decisión', 'decisiones')].filter(Boolean);
    return l.length ? l.join(', ') : 'nada te espera';
}

function marcas(t: TarjetaPartida): string {
    if (t.abriendo) return `<span class="pt-marca">${circulo({ tam: 'chico', mov: 'gira' })}<span>abriendo</span></span>`;
    const e = t.espera;
    if (!e) return '&nbsp;';
    const una = (clase: string, icono: string, n: number, s: string, p: string) => (n ? `<span class="pt-marca ${clase}">${icono}<span>${cuantas(n, s, p)}</span></span>` : '');
    return una('respuestas', circulo({ tam: 'chico', lleno: 1 }), e.respuestas, 'respuesta', 'respuestas')
        + una('preguntas', circulo({ tam: 'chico', lleno: 0 }), e.preguntas, 'pregunta', 'preguntas')
        + una('decisiones', `<span class="i">${I.criterio}</span>`, e.decisiones, 'decisión', 'decisiones') || '<span class="pt-nada">nada te espera</span>';
}

function tarjeta(t: TarjetaPartida): string {
    const m = t.mundo, a = arte(m.arte ?? '') ?? arteDeMundo(m);
    const dice = [m.nombre, t.con && `hablar con ${t.con}`, decirEspera(t.espera)].filter(Boolean).join(', ');
    return `<button type="button" class="mt-tarjeta${t.ultimo ? ' puesto' : ''}" data-mundo="${esc(m.clave)}" aria-label="${esc(dice)}" style="--mundo-c: var(--${esc(m.color)})">`
        + `<span class="mt-lienzo" aria-hidden="true"><span class="mt-arte" data-arte="${esc(a.clave)}">${esc(cuadro(a, 0))}</span></span>`
        + `<span class="mt-texto"><span class="mt-nombre">${esc(m.nombre)}</span><span class="pt-con">${t.con ? esc(t.con) : 'sus hilos'}</span>`
        + `<span class="pt-marcas">${marcas(t)}</span></span></button>`;
}

/** La pantalla entera: los mundos y, abajo, la lista de hilos, que muestra los del mundo puesto (`lista`, su nombre; "" con ambos).
 *  El punto de los avisos lo pone ahí web/franja.ts: es donde se leen. */
export const partida = (ts: readonly TarjetaPartida[], lista = ''): string =>
    `<div class="pt-mundos" role="group" aria-label="mundos">${ts.map(tarjeta).join('')}</div>`
    + `<button type="button" class="pt-lista" id="partida-lista" data-lista><span class="i">${I.lista}</span><span>${lista ? `hilos de ${esc(lista)}` : 'todos los hilos'}</span></button>`;
