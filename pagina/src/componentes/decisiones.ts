// La pestaña «decisiones»: lo que espera a la persona y es elegir, entero, una línea cada una (docs/principios.md, §2). Es
// de fábrica. Reemplazó al muro de tarjetas de Decidir en Táctica, que ahora muestra las tres primeras y trae aquí.
//
//   DECISIONES                                                                                                  ↻
//   ▸ 3 por mirar · hipótesis vencidas                                              ← la franja de un módulo: algo que mirar
//   ABIERTAS · 14                                                               1     que no detiene nada, y lleva a su pestaña
//   ● compromiso           ¿Aceptamos el 12%? · El pedido del plan lector       ventas · el colegio espera hoy
//   ◐ terceros·irreversible ¿Sale así la carta? · El boletín    le escribiste al hilo hace 5 min · boletin · vence hoy
//   ○                      ¿Seguimos con la imprenta?                 sin tarea · sin contexto · compras · hace 43 d
//   ▸ 1 para después
//   ▸ 6 cerradas en los últimos 7 días                                              ← plegadas: cómo terminó cada una
//   ● ¿Qué día sale el boletín? · El lunes 1                                        la contestaste · ayer 18:27
//   ◐ ¿Con qué descuento sale? · 8%          contestada en la conversación, la anotó hilo:Faro · mar 10:12
//
// Las líneas son las de Táctica (componentes/tactica.ts, `filaDecision`), en el mismo orden y con las mismas acciones: un
// clic abre «Contestar», y «ya no aplica» la retira sin elegir nada. Una de antes, sin tarea o sin contexto, también está,
// con esa marca. Da HTML; los datos los junta vistas/dashboard/decisiones.ts. Cómo se ve: media/css/tactica.css.

import { esc } from '../estilo';
import { I } from '../web/iconos';
import { item, type Pieza } from './item';
import type { Barra } from './pantalla';
import { DECIDIR, filaDecision, nada, paraDespues, type Clic, type Decision, type ParaDespues } from './tactica';

/** Cómo se cerró una (telar.servicios.decisiones, `Cerrada.como`). */
export type Como = 'contestada' | 'anotada' | 'retirada' | 'vencida';

/** Una que ya no espera. */
export interface Cierre {
    id: string;
    titulo: string;
    como: Como;
    /** quién la cerró («hilo:Faro»), y si fue la persona */
    por: string;
    deElla: boolean;
    /** lo que se eligió o el motivo con que se retiró */
    dicho: string;
    /** «hoy 18:27» */
    cuando: string;
}

/** Lo que un módulo tiene para que la persona mire (`[vistas.x] aparece = "decisiones"`): cuántas, qué son y su pestaña. */
export interface FranjaDeModulo { clave: string; nombre: string; cuantas: number; texto: string; clic?: Clic }

export interface VistaDecisiones {
    abiertas: Decision[];
    despues?: ParaDespues[];
    franjas?: FranjaDeModulo[];
    /** las franjas que no se pudieron leer: el nombre y por qué */
    franjasFallas?: { nombre: string; motivo: string }[];
    /** sin leer todavía, nada; `error`, no se pudieron leer */
    cerradas?: Cierre[] | { error: string };
    /** de cuántos días son las cerradas */
    dias: number;
    /** lo desplegado (`DESPUES`, `CERRADAS`) */
    desplegadas?: readonly string[];
}

/** La clave con que se despliegan las cerradas (`tactica-cuenta`, como lo dejado para después). */
export const CERRADAS = 'cerradas';

/** Cómo se cerró, en una frase: la misma de `telar decisiones cerradas` (telar.decisiones.vista.dice_cierre). */
export function diceCierre(c: Pick<Cierre, 'como' | 'por' | 'deElla'>): string {
    if (c.como === 'anotada') return `contestada en la conversación, la anotó ${c.por}`;
    if (c.como === 'vencida') return 'venció';
    const verbo = c.como === 'contestada' ? 'contest' : 'retir';
    return c.deElla ? `la ${verbo}aste` : `la ${verbo}ó ${c.por || 'alguien'}`;
}

/** Su círculo: contestada, lleno en el de lo hecho; anotada por un agente, a medias en el suyo (registra lo que ella dijo,
 *  no lo aprueba); retirada, lleno y apagado; vencida, un aro (no se eligió nada). */
const CIRCULO: Record<Como, Pieza> = {
    contestada: { circulo: { tam: 'chico' }, tono: 'exito' }, anotada: { circulo: { tam: 'chico', lleno: .5 }, tono: 'agente' },
    retirada: { circulo: { tam: 'chico' }, tono: 'apagado' }, vencida: { circulo: { tam: 'chico', lleno: 0 }, tono: 'tenue' },
};

/** Una cerrada: cómo terminó. Un clic la abre donde vive, con su historia. */
export function filaCerrada(c: Cierre): string {
    const como = diceCierre(c);
    return item({
        accion: 'tactica-ver', datos: { valor: c.id }, clases: ['dec-cerrada'],
        ayuda: `${c.titulo}\n\n${como}${c.dicho ? `: ${c.dicho}` : ''}\n${c.cuando}\n\nclic: abrirla`,
        inicio: [{ ...CIRCULO[c.como], ayuda: como }],
        titulo: c.titulo,
        sufijo: c.dicho ? [{ texto: `· ${c.dicho}`, tono: 'tenue' }] : [],
        meta: { html: `<span class="dec-como">${esc(como)}</span>${c.cuando ? `<span class="tac-sep"> · </span><span>${esc(c.cuando)}</span>` : ''}` },
    });
}

/** La franja de un módulo, una línea: cuántas por mirar y qué son. */
function franja(f: FranjaDeModulo): string {
    return item({
        ...f.clic ? { accion: f.clic.accion, datos: { valor: f.clic.valor ?? '' } } : {}, clases: ['dec-franja'],
        ayuda: `${f.nombre}: ${f.cuantas} por mirar${f.texto ? ` (${f.texto})` : ''}\nno detienen ningún trabajo: no son decisiones${f.clic ? '\n\nclic: abrir su pestaña' : ''}`,
        inicio: [{ icono: I.ver, tono: 'tenue' }],
        titulo: `${f.cuantas} por mirar`,
        sufijo: f.texto ? [{ texto: `· ${f.texto}`, tono: 'tenue' }] : [],
        meta: { texto: f.nombre, tono: 'tenue' },
    });
}

function cerradas(v: VistaDecisiones): string {
    if (!v.cerradas) return '';
    if ('error' in v.cerradas) return item({ clases: ['tac-nada'], inicio: [null], titulo: 'no pude leer las cerradas', apagada: true, ayuda: v.cerradas.error });
    const n = v.cerradas.length;
    if (!n) return '';
    const abierta = !!v.desplegadas?.includes(CERRADAS);
    const linea = item({ accion: 'tactica-cuenta', datos: { valor: CERRADAS }, clases: ['tac-mas', 'dec-cerradas'],
        inicio: [{ icono: abierta ? I.abierto : I.plegado, tono: 'tenue' }],
        titulo: `${n} ${n === 1 ? 'cerrada' : 'cerradas'} en los últimos ${v.dias} días`,
        ayuda: `las que dejaron de esperarte, y cómo: contestadas, anotadas desde una conversación, retiradas o vencidas\n\nclic: ${abierta ? 'plegarlas' : 'verlas'}` });
    return `<section class="tac-bloque">${linea}${abierta ? v.cerradas.map(filaCerrada).join('') : ''}</section>`;
}

/** Las abiertas: su cabecera y una línea cada una (`filaDecision`, con quién la plantea). La de la pestaña recorre todas en
 *  «Contestar» desde su cabecera, con su tecla (`recorrer`); la de otra vista que muestra solo algunas (la hoja «decisiones»
 *  de la barra de la derecha, web/decisiones-hilo.ts: las de un hilo), no. */
export function abiertas(lista: readonly Decision[], o: { recorrer?: boolean; vacia?: string } = {}): string {
    const n = lista.length;
    const cab = n && o.recorrer ? `<div class="tac-cab tac-via-cab" data-accion="tactica-via" data-valor="${DECIDIR.clave}" title="clic: recorrerlas en «Contestar», una tras otra">`
        + `<span class="tac-nombre">abiertas</span><span class="tac-cuantas">· ${n}</span><span class="tac-tope tac-tecla">${DECIDIR.tecla}</span></div>`
        : n ? `<div class="tac-cab"><span class="tac-nombre">abiertas</span><span class="tac-cuantas">· ${n}</span></div>`
        : '<div class="tac-cab"><span class="tac-nombre">abiertas</span></div>';
    return `<section class="tac-bloque${n ? '' : ' tac-via vacia'}">${cab}${n ? lista.map(d => filaDecision(d, true)).join('') : nada(o.vacia ?? 'nada por decidir')}</section>`;
}

/** La pestaña, en HTML: el cuerpo de su pantalla (la barra, `barraDecisiones`). */
export function decisiones(v: VistaDecisiones): string {
    const franjas = [...(v.franjas ?? []).map(franja),
        ...(v.franjasFallas ?? []).map(f => item({ clases: ['tac-nada'], inicio: [null], titulo: `no pude leer lo de ${f.nombre}`, apagada: true, ayuda: f.motivo }))].join('');
    return `<div class="tactica dec">${franjas ? `<section class="tac-bloque">${franjas}</section>` : ''}`
        + abiertas(v.abiertas, { recorrer: true })
        + `${paraDespues(v.despues ?? [], new Set(v.desplegadas ?? []))}${cerradas(v)}</div>`;
}

/** La barra de su pantalla. Cuántas hay, en el globo del título: a la vista, lo dice «abiertas». */
export const barraDecisiones = (v: Pick<VistaDecisiones, 'abiertas'>): Barra => ({
    nombre: 'decisiones', color: 'amarillo',
    ayuda: v.abiertas.length ? `${v.abiertas.length} por decidir: cada una detiene un trabajo` : 'nada por decidir',
    acciones: [{ accion: 'decisiones-releer', icono: I.releer, ayuda: 'volver a leer (r)' }],
});
