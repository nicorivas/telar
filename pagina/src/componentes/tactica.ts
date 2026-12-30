// Táctica: la vista de partida, la que contesta «¿qué hago ahora?» (docs/propuestas/orden-por-modos.md, paso 3). Se ve
// en el catálogo (/componentes#tactica) con datos inventados, y en la página como la pestaña «táctica» con lo de
// verdad. Absorbe «ahora» y «te esperan» (que ya se fueron: 3-dic-2026) y el foco de tareas:
//
//   TÁCTICA  12 por decidir                                                   ≡ ↻   ← el único número de la página
//   AHORA                                                                            el bloque en curso: una reunión con su
//   ● Revisión de diseño                                              quedan 45min    ficha, un bloque del plan con su paso,
//     se decide: la paleta del sitio · preparación · 4 personas                       o lo libre y lo que cabe en ello
//   DECIDIR · 14                              1  │ HACER · 5            ← a la izquierda, lo que solo ella puede elegir:
//   ● compromiso  ¿Aceptamos el 12%? · El pedido…  │ pago   La cuota del stand · clave      las tres primeras, una línea
//                                  el colegio hoy  │ firma  La cotización · el colegio      cada una; un clic la abre en
//   ◐ terceros    ¿Sale así la carta? · El boletín │ hoy · hasta 3                          «Contestar» (con su contexto y
//             le escribiste hace 5 min · vence hoy │ ▢ 15:00 Comité · …                     su tarea al lado): desde la
//   ○ criterio    ¿Qué día sale? · El boletín      │   rápida Mandar…                       línea no se contesta. Todas,
//   +11 más en decisiones                          │                                        en la pestaña «decisiones»
//   ▸ 1 para después                               │                                        (decisiones.ts). Arriba, los
//   CONTESTADAS · 2 esperando      pasada 15:00    │                                        hilos detenidos (en vivo, en su
//   ○ El boletín · el lunes 1            11:20 ▷   │                                        tarjeta); al final, lo dejado
//   todo lo demás: 54 tareas · ver todo                                                     para después y lo contestado que
//                                                                                   espera al agente («revisar ya»)
//                                                                                   A la derecha, Hacer: primero las tareas
//                                                                                   que son suyas por un impedimento (un
//                                                                                   pago, una firma…), con él a la vista, y
//                                                                                   después lo de hoy, con su tamaño. Su
//                                                                                   número cuenta lo que lista
//
// El orden de Decidir y de Hacer lo da la urgencia (vistas/dashboard/urgencia.ts), y cada fila dice por qué está donde está
// («espera el colegio», «vence el vie», «venció el 14-nov»): el componente no ordena, solo pone los topes. El color de ese
// porqué lo dicen solo una fecha dura y una persona que espera hoy. Cada decisión dice lo que hay que decidir, y después su
// tarea; su peso (o su urgencia) es el círculo de su primera ranura (alto lleno, medio a medias, bajo un aro). Lo que no
// cabe en un tope queda en «+N más»; el pie lleva a todo lo demás.
//
// Tres disposiciones para elegir (DISPOSICIONES): en columna; con Decidir y Hacer lado a lado donde caben; y con Ahora en
// una franja de una línea. Lo que se ve es de los componentes de siempre: el ítem (cada fila),
// la tarjeta (la ficha de ahora; la de decisión, de un hilo detenido), las señales (los círculos), y la barra de la
// pantalla. Da HTML; los clics llevan `data-accion` (`tactica-…`) y `data-valor`, como las filas del dashboard (las de
// fábrica, `tactica-…`, las atiende quien la usa; una fila puede traer las suyas: la de una tarea, las de su fila de
// siempre). Cómo se ve: media/css/tactica.css. En la página la dibuja vistas/dashboard/tactica.ts, con lo que espera de
// verdad, el día y el plan.

import { esc } from '../estilo';
import * as rutas from '../rutas';
import { I } from '../web/iconos';
import { cajaDe } from '../web/markdown';
import { item, type Accion, type Pieza, type Tono } from './item';
import * as S from './senales';
import { haceTrabajo, piezaTrabajo, senalTrabajo, type Trabajo } from './trabajo';
import type { Barra } from './pantalla';
import { tarjetaDeDecision } from './decision';
import { tarjeta } from './tarjeta';
import type { FilaTarjeta } from './tarjeta';

/** Cómo se reparten los tres bloques. */
export type Disposicion = 'columna' | 'lado' | 'franja';
export const DISPOSICIONES: readonly { clave: Disposicion; nombre: string; que: string }[] = [
    { clave: 'columna', nombre: 'en columna', que: 'Ahora, Decidir y Hacer uno debajo del otro, en todos los anchos' },
    { clave: 'lado', nombre: 'lado a lado', que: 'Ahora arriba, de borde a borde, con su ficha; Decidir y Hacer lado a lado donde caben (en el teléfono, en columna)' },
    { clave: 'franja', nombre: 'Ahora en una franja', que: 'Ahora en una sola línea: qué es, lo que se decide o lo que cabe, y cuánto queda (la ficha se abre con un clic); Decidir y Hacer lado a lado donde caben' },
];

/** Cuántas decisiones se ven en Decidir, y cuántas filas en Hacer de lo que tiene un impedimento y de lo de
 *  hoy; lo demás, en «+N más». Lo urgente se ve siempre, aunque pase del tope. */
export const TOPE_DECIDIR = 3;
export const TOPE_PEDIDAS = 6;
export const TOPE_HACER = 3;

/** Los dos bloques: Decidir, con su tecla (las recorre en «Contestar»), y Hacer. */
export const DECIDIR = { clave: 'decidir', nombre: 'decidir', tecla: '1', que: 'lo que solo tú puedes elegir: cada una detiene una tarea' } as const;
export const HACER = { clave: 'hacer', nombre: 'hacer', que: 'lo que solo tú puedes hacer, con su impedimento, y lo de hoy' } as const;

/** Por qué una fila está donde está (lo da la urgencia: `porque`, vistas/dashboard/urgencia.ts): va al final de la fila. */
export interface Porque { texto: string; tono?: Tono }

/** Algo que un agente espera de la persona: una espera de `telar esperas`. */
export interface Decision {
    /** su dirección (`pregunta:…`, `tarea:T12`, `permiso:Hilo`): lo que abre «Contestar» */
    id: string;
    /** de un hilo detenido, su clase (permiso, pregunta) y su color; en Decidir no va */
    palabra?: string;
    tono?: Tono;
    /** lo que hay que decidir: la pregunta o la propuesta del agente (no el título de la tarea: ese, en `ayuda`); de un
     *  cierre, la tarea */
    titulo: string;
    /** de otra máquina */
    maquina?: string;
    /** cuánto pesa, si el agente lo declaró, y por qué */
    peso?: { nivel: 'alto' | 'medio' | 'bajo'; porque?: string; /** no lo declaró: es la urgencia con que se planteó */ urgencia?: boolean };
    porque?: Porque;
    /** cuánto lleva esperando (de un hilo detenido): «4m» */
    edad?: string;
    /** lo que dice al pasar el mouse: el título, el peso, lo que dejó el agente */
    ayuda?: string;
    /** lo que hay que mirar para decidir (el documento, el borrador, el diff) y dónde se abre cada cosa */
    material?: { nombre: string; direccion: string }[];
    /** por qué es de la persona: «sale a otras personas», «es irreversible»; y en una palabra, para su línea («terceros») */
    motivos?: string[];
    cortos?: string[];
    /** llegó sin el contexto entero (es de antes de que telar lo exigiera): lo dice */
    sinContexto?: boolean;
    /** de un cierre propuesto (de antes): cómo se cierra (hecha, caduca, descartada) y su prueba (lo que dice el agente) */
    como?: string;
    prueba?: string;
    /** de una tarea: lo de su fila de siempre al pasar el mouse (otra fecha), antes de «abrirla donde vive» */
    acciones?: Accion[];

    /** detiene una tarea urgente: el tope de Decidir no la corta */
    urgente?: boolean;

    // ── lo de su línea (`filaDecision`: la de Decidir y la de la pestaña «decisiones») ──
    /** la tarea que detiene; sin ella, de dónde es (su cliente, su proyecto) */
    tarea?: { titulo: string; direccion: string };
    donde?: string;
    /** una decisión de antes, que no cuelga de ninguna tarea: lo dice */
    sinTarea?: boolean;
    /** quién la plantea («Faro») */
    de?: string;
    /** la persona le escribió a ese hilo después de que la planteó: «hace 5 min». Es un hecho: no dice que se resolvió */
    escribiste?: string;
    /** se puede decir que ya no aplica (`tactica-no-aplica`) */
    retirable?: boolean;

    // ── lo de su tarjeta (`tarjetaDecision`: la de un hilo detenido) ──
    /** lo que dice el agente además de lo que pide (lo de antes de «falta:»; de un cierre, su prueba): unas líneas */
    contexto?: string;
    /** de dónde viene (la tarea, la pregunta, el hilo): un clic lo abre donde vive */
    fuente?: { texto: string; direccion: string };
    /** desde cuándo espera: «hace 2 d» */
    desde?: string;
    /** la fecha dura, si el porqué no la dice (lo dice una persona que espera): «fecha dura: 19-nov» */
    dura?: string;
    /** las acciones, una fila cada una: un clic contesta (o abre «Contestar» con ella elegida); la última, otra respuesta */
    filas?: FilaTarjeta[];
    /** «leer más»: si está abierto, y lo que dice (la propuesta entera y la ficha de «Contestar»: HTML de confianza) */
    leer?: { abierto: boolean; html?: string };
    /** mandándose (con qué fila) o lo que no salió */
    envio?: Envio;
    /** lo de toda decisión (componentes/decision.ts): qué destraba contestarla y hasta cuándo sirve; conversarla con quien
     *  preguntó, si se conversa */
    destraba?: string;
    vence?: string;
    /** el momento contra el que se mide cuánto le queda (el de la vista que la armó) */
    ahora?: number;
    conversar?: Accion;
}

/** Lo que la persona dejó para después («ahora no» en una tarjeta): no está en Decidir hasta que vuelve (`vuelve`: «mañana
 *  a las 06:00»), o hasta que el agente deje otra cosa. */
export interface ParaDespues { id: string; titulo: string; vuelve: string; maquina?: string; ayuda?: string }

/** La clave con que se despliega «N para después» (como una cuenta: `tactica-cuenta`). */
export const DESPUES = 'despues';

/** Lo que pasa al apretar una fila de una tarjeta: se está mandando (la opción), o no salió (por qué). */
export type Envio = { estado: 'enviando'; fila: string } | { estado: 'falla'; texto: string };

/** Una tarea que contestaste y que espera al agente (`telar esperas`, `contestadas`: sale de su historia, así que
 *  sobrevive a recargar): lo que contestaste y cuándo, y si se la encargaste ya («hazte cargo ya» en «Contestar», o
 *  «revisar ya» aquí). Cuando el agente pasa por ella, sale sola. */
export interface Contestada {
    /** su dirección (`tarea:T512`) */
    id: string;
    /** el de la tarea */
    titulo: string;
    /** lo que contestaste, corto (entero, en el globo) */
    respuesta: string;
    /** cuándo: «18:27», «ayer 18:27», «14-nov» */
    cuando: string;
    /** se le avisó al agente que la atendiera ya: a qué hora (y ya no se le encarga de nuevo) */
    encargada?: string;
    /** «revisar ya» en camino */
    encargando?: boolean;
    /** «revisar ya» no salió: por qué (se puede volver a apretar) */
    fallo?: string;
    /** lo que dice al pasar el mouse: la tarea y lo contestado, enteros */
    ayuda?: string;
}

/** Cuándo pasa el agente por lo contestado (el periódico que lo revisa): lo que dice la cabecera de las contestadas, con
 *  su color si importa (pasando ahora; pausada o sin pasada, un cuidado) y lo demás en su globo. */
export interface Pasada { texto: string; tono?: Tono; ayuda: string }

/** Lo que hace un clic en una fila: su acción y su valor (`data-accion`, `data-valor`). */
export interface Clic { accion: string; valor?: string }

/** Algo que hacer hoy: una reunión o un bloque del plan (con su hora), o una tarea. */
export interface Quehacer {
    tipo: 'reunion' | 'bloque' | 'tarea';
    /** su dirección (`tarea:T40`) o el id del evento */
    id: string;
    titulo: string;
    /** de una reunión o un bloque: cuándo empieza, «15:00» */
    hora?: string;
    /** su proyecto, corto */
    donde?: string;
    /** de una tarea: cuánto toma */
    tamano?: '' | 'rapida' | 'larga';
    /** lo que pide antes, en pocas letras (va al final de la fila): «prepararla», «el foco del día» */
    nota?: string;
    /** de una tarea de la persona, por qué no la hace un agente: su categoría en una palabra («pago») y su detalle */
    impedimento?: { que: string; detalle?: string };
    /** es urgente y de la persona: va primero, y el tope de Hacer no la corta */
    urgente?: boolean;
    /** de una tarea: el hilo que la tiene en sus manos (componentes/trabajo.ts) */
    trabajo?: Trabajo;
    porque?: Porque;
    /** lo que dice al pasar el mouse (si no, el título y la nota) */
    ayuda?: string;
    /** lo que hace un clic en ella, si no es lo de fábrica (`tactica-tarea`, `tactica-evento` con su id) */
    clic?: Clic;
    /** las de su fila de siempre (una tarea: la instrucción, hecha) y su ⋯; sin ellas, «hecha» de fábrica */
    acciones?: Accion[];
    menu?: Accion;
}

/** El bloque en curso. */
export interface Ahora {
    /** en una reunión, en un bloque del plan, libre hasta la próxima reunión, o libre el resto del día */
    tipo: 'reunion' | 'bloque' | 'libre' | 'fin';
    /** la reunión o el bloque */
    titulo?: string;
    /** «11:30–12:30» */
    cuando?: string;
    /** cuánto queda, en minutos: de la reunión, del bloque, o lo libre */
    queda: number;
    /** lo que viene: «15:00 Comité» */
    luego?: string;
    /** su ficha: lo que se decide en la reunión, el paso del bloque */
    que?: string;
    /** sus datos (en el pie de la ficha): la preparación, la minuta anterior, el proyecto, cuántas personas */
    datos?: Pieza[];
    /** lo que se le hace: entrar, ver la preparación */
    acciones?: Accion[];
    /** en lo libre: lo que cabe, ya dicho (`queCabe`) */
    caben?: string;
    /** lo demás del bloque, para desplegar (un clic en la cabecera de Ahora o en su ficha: `tactica-ahora`); sin él, Ahora
     *  no se despliega */
    detalle?: DetalleAhora;
}

/** Un documento que Ahora muestra desplegada (la preparación, lo que dejó la minuta anterior): su ruta, que abre un clic
 *  (`abrir`), y lo que dice, en HTML de confianza (markdown ya dibujado). */
export interface DocAhora { html: string; abrir: Clic }

/** Ahora desplegada: lo que la pestaña «ahora» mostraba del bloque y la ficha no dice (la pestaña se fue el 3-dic-2026).
 *  Se dibuja en este orden, que es el de importancia que tenía allá: en una reunión, la ficha del plan, con quién, la
 *  preparación, la minuta anterior, las tareas del bloque, el proyecto y el foco en una línea; en un bloque estratégico,
 *  el foco entero, las tareas y el proyecto; en el cierre del día, sus resultados. */
export interface DetalleAhora {
    /** en lo libre, el bloque que viene, del que es lo demás: «15:00 Comité · empieza en 45min» */
    viene?: string;
    /** lo que se le hace al que viene (en el que está, van en la ficha): prepararla, entrar (un enlace: `url`) */
    acciones?: { texto: string; clic?: Clic; url?: string; ayuda?: string }[];
    /** de una reunión, la ficha que deja el plan (lo que se decide ya va en la ficha, salvo en la que viene) */
    ficha?: { decidir?: string; resultado?: string; llevar?: string[]; pedir?: string[]; riesgo?: string; nota?: string };
    /** con quiénes (sus nombres) y dónde */
    personas?: string[];
    lugar?: string;
    /** el foco del día: entero en un bloque estratégico; en los demás, una línea al final (`corto`) */
    foco?: { prioridad?: string; bloque?: string; paso?: string; terminado?: string; pregunta?: string; corto?: boolean };
    /** de una reunión: la preparación más reciente y lo que la minuta anterior dejó «para la próxima» */
    preparacion?: DocAhora;
    minuta?: DocAhora;
    /** las tareas que el plan pone en el bloque, como las de Hacer */
    tareas?: Quehacer[];
    /** su proyecto: su nombre (un clic lo abre en proyectos), su «## Estado» (HTML de confianza), sus primeros pendientes y
     *  cuántos tiene */
    proyecto?: { nombre: string; abrir: Clic; estado?: string; pendientes: Quehacer[]; total: number };
    /** de una reunión, por qué no hay proyecto: «no sé de qué proyecto es…» */
    sinProyecto?: string;
    /** del cierre del día: los resultados del plan, con lo que dijo de cada uno la retrospectiva */
    resultados?: { texto: string; como?: string }[];
    /** se está leyendo lo del proyecto (la preparación, la minuta, sus pendientes) */
    cargando?: boolean;
}

/** Cuántos pendientes del proyecto se ven en Ahora desplegada; los demás, en «+N más en proyectos». */
export const TOPE_PENDIENTES_AHORA = 6;

/** Todo lo demás, que no es de ahora: cada fuente con su cuenta (o lo que dice de sí: «3 chats sin leer»), y lleva a
 *  Todo (o a su pestaña: `clic`). Sin cuenta ni texto, va su nombre. */
export interface Resto { clave: string; nombre: string; cuenta?: number; texto?: string; clic?: Clic }

export interface Tactica {
    ahora: Ahora;
    /** lo que la persona tiene que decidir, ya en su orden */
    decidir: Decision[];
    /** las tareas urgentes suyas, y las que lo son por un impedimento (y lo que un agente le dejó preparado, de antes), en su orden: primero
     *  en Hacer */
    pedidas?: Quehacer[];
    /** los hilos detenidos en su turno (un permiso, una pregunta en vivo): arriba de Decidir */
    vivo?: Decision[];
    /** lo desplegado: un bloque entero (`todasDe`), lo de abajo */
    abiertas?: readonly string[];
    /** lo que dejaste para después («ahora no»): al final de Decidir, en una línea que lo despliega */
    despues?: ParaDespues[];
    /** lo que contestaste y espera al agente, lo más reciente primero; cuándo pasa; y quién es (para los globos) */
    contestadas?: Contestada[];
    pasada?: Pasada;
    agente?: string;
    /** lo de hoy, ya en su orden */
    hacer: Quehacer[];
    /** el día no tiene plan: Hacer es solo lo que vence hoy y las reuniones */
    sinPlan?: boolean;
    resto: Resto[];
    disposicion?: Disposicion;
    /** Ahora desplegada (con su `detalle`); en una franja, además, la ficha abierta */
    abierta?: boolean;
}

/** Cuánto toma decidir una espera, en minutos (para decir qué cabe en lo libre). */
export const MIN_POR_DECISION = 2;
/** Cuánto toma una tarea rápida: media hora o menos. */
export const MIN_RAPIDA = 30;

/** Cuántas esperan a la persona: las decisiones y los hilos detenidos. */
export const porDecidir = (ds: readonly Decision[], vivo: readonly Decision[] = []): number => ds.length + vivo.length;

/** «45min», «1h», «1h 20». */
export function minutos(m: number): string {
    const n = Math.max(1, Math.round(m));
    if (n < 60) return `${n}min`;
    const h = Math.floor(n / 60), r = n % 60;
    return r ? `${h}h ${String(r).padStart(2, '0')}` : `${h}h`;
}

/** Lo que cabe en un rato libre, dicho en una línea: primero decidir (lo que se pueda de las `n` que esperan, a
 *  MIN_POR_DECISION cada una) y, con lo que sobre, las tareas rápidas de Hacer, en su orden. Vacío si no cabe nada. */
export function queCabe(libre: number, n: number, hacer: readonly Quehacer[]): string {
    const cuantas = Math.min(n, Math.floor(libre / MIN_POR_DECISION));
    let sobra = libre - cuantas * MIN_POR_DECISION;
    const partes: string[] = [];
    if (cuantas) partes.push(`${cuantas === n ? (n === 1 ? 'la decisión' : `las ${n} decisiones`) : `${cuantas} de las ${n} decisiones`} (≈${minutos(cuantas * MIN_POR_DECISION)})`);
    for (const t of hacer) {
        if (t.tipo !== 'tarea' || t.tamano !== 'rapida' || sobra < MIN_RAPIDA) continue;
        partes.push(`«${t.titulo}» (rápida)`);
        sobra -= MIN_RAPIDA;
    }
    return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}` : partes[0] ?? '';
}

// ───────────────────────── el dibujo ─────────────────────────

/** La cabecera de un bloque: su nombre y, a la derecha, su tope. */
const cabecera = (nombre: string, tope = ''): string =>
    `<div class="tac-cab"><span class="tac-nombre">${esc(nombre)}</span>${tope ? `<span class="tac-tope">${esc(tope)}</span>` : ''}</div>`;

/** Lo que va al final de una fila: por qué está ahí (en su tono, si lo tiene: una fecha dura, una persona que espera
 *  hoy; si no, el de siempre), y (si un hilo espera) hace cuánto. */
function meta(p?: Porque, edad = ''): Pieza | undefined {
    if (!p) return edad ? { texto: edad } : undefined;
    const porque = `<span class="tac-porque${p.tono ? ` tono-${p.tono}` : ''}">${esc(p.texto)}</span>`;
    return { html: edad && p.tono === 'espera' ? `${porque}<span class="tac-edad"> · ${esc(edad)}</span>` : porque };
}

/** El llenado del círculo de un peso: alto lleno, medio a medias, bajo un aro (como la prioridad: cuánto importa). */
export const LLENO_PESO = { alto: 1, medio: .5, bajo: 0 } as const;

/** El peso de una decisión, en su ranura: un círculo chico en el color del texto (el color es para la urgencia); sin
 *  peso declarado, nada. */
export function piezaPeso(p: Decision['peso']): Pieza | null {
    return p ? { circulo: { tam: 'chico', lleno: LLENO_PESO[p.nivel] }, ayuda: dicePeso(p) } : null;
}
const URGENCIA = { alto: 'alta', medio: 'media', bajo: 'baja' } as const;
/** El peso, dicho: «peso alto: el pedido del año», o «urgencia media» si es la que trae la decisión. */
export const dicePeso = (p: NonNullable<Decision['peso']>): string =>
    (p.urgencia ? `urgencia ${URGENCIA[p.nivel]}` : `peso ${p.nivel}${p.porque ? `: ${p.porque}` : ''}`);

/** Una decisión en una línea, la de Decidir y la de la pestaña «decisiones»: su peso, por qué es suya en una palabra, lo que
 *  hay que decidir y la tarea que detiene; al final, si le falta la tarea o el contexto (una de antes), si ella le escribió
 *  al hilo después de que la planteó, quién la plantea (`conQuien`: en la pestaña, donde cabe) y por qué está donde está.
 *  Un clic la abre en «Contestar»; desde aquí no se contesta: decidir pide verla. Lo que sí se hace desde la línea es decir
 *  que ya no aplica, otra fecha de su tarea y abrirla. Mientras se manda, su círculo gira; si no salió, lo dice. */
export function filaDecision(d: Decision, conQuien = false): string {
    const enviando = d.envio?.estado === 'enviando';
    const falla = d.envio?.estado === 'falla' ? d.envio.texto : '';
    const pieza = (texto: string, clase: string, ayuda = '') => `<span class="${clase}"${ayuda ? ` title="${esc(ayuda)}"` : ''}>${esc(texto)}</span>`;
    const porque = meta(d.porque)?.html ?? '';
    const fin = falla ? [pieza('no salió', 'tac-porque tono-peligro', falla)] : [
        d.sinTarea ? pieza('sin tarea', 'tac-marca', 'es de antes de que telar exigiera una: no cuelga de ninguna') : '',
        d.sinContexto ? pieza('sin contexto', 'tac-marca', 'llegó sin el contexto entero: al abrirla puedes decir qué faltó') : '',
        d.escribiste ? pieza(`le escribiste al hilo ${d.escribiste}`, 'tac-escribiste', `le escribiste a ${d.de || 'quien la plantea'} después de que la planteó. Si ahí la resolviste, dilo: «ya no aplica»`) : '',
        conQuien && d.de ? pieza(d.de, 'tac-de', `la plantea ${d.de}`) : '',
        porque,
    ].filter(Boolean);
    const donde = d.tarea && d.tarea.titulo !== d.titulo ? d.tarea.titulo : d.donde ?? '';
    return item({
        accion: 'tactica-contestar', datos: { valor: d.id }, clases: ['tac-decision'],
        ayuda: [d.titulo, d.motivos?.length ? `es tuya porque: ${d.motivos.join('; ')}` : '', d.peso ? dicePeso(d.peso) : '',
            [d.tarea ? `la tarea: ${d.tarea.titulo}` : '', d.donde ?? '', d.de ? `la plantea ${d.de}` : '', d.maquina ? `en ${d.maquina}` : ''].filter(Boolean).join('\n'), 'clic: abrirla y contestar'].filter(Boolean).join('\n\n'),
        inicio: [enviando ? { circulo: { tam: 'chico', mov: 'gira' }, ayuda: 'mandándolo' } : piezaPeso(d.peso)],
        prefijo: d.cortos?.length ? [{ texto: d.cortos.join(' · '), tono: 'tenue' }] : d.como ? [{ texto: d.como, tono: 'tenue' }] : [],
        titulo: d.titulo,
        sufijo: donde ? [{ texto: `· ${donde}`, tono: 'tenue' }] : [],
        meta: fin.length ? { html: fin.join('<span class="tac-sep"> · </span>') } : undefined,
        acciones: [...d.retirable && !enviando ? [{ accion: 'tactica-no-aplica', datos: { valor: d.id }, icono: I.descartar, ayuda: 'ya no aplica, o ya la resolviste conversando: se retira sin elegir nada, y se le avisa a quien la planteó' }] : [],
            ...d.acciones ?? [],
            ...d.tarea ? [{ accion: 'tactica-ver', datos: { valor: d.tarea.direccion }, icono: I.ver, ayuda: `abrir la tarea: ${d.tarea.direccion}` }]
                : [{ accion: 'tactica-ver', datos: { valor: d.id }, icono: I.ver, ayuda: 'abrirla donde vive' }]],
    });
}

/** La tarjeta de un hilo detenido en su turno (componentes/tarjeta.ts, la de decisión): para contestarle
 *  ahí mismo, sin abrir nada: bloquea ahora, y lo que pide es una sola cosa. Arriba, su peso, lo que hay que decidir entero y su porqué; debajo, el contexto en unas
 *  líneas; en el pie, por qué es suya, el material para mirar, lo que está en juego, de dónde viene y desde cuándo; «leer más» (la propuesta entera
 *  y la ficha de «Contestar»); y la banda: una fila por acción, cada una con la opción entera (un clic contesta, por el
 *  mismo camino que «Contestar»), y al final la de otra respuesta (un campo: se escribe ahí, y ⏎ la manda). Mientras se manda, la fila apretada
 *  gira y las demás esperan; si no salió, lo dice sobre la banda. */
export function tarjetaDecision(d: Decision): string {
    const enlace = (texto: string, direccion: string, ayuda: string, icono = '') =>
        `<a class="tac-enlace" data-accion="tactica-ver" data-valor="${esc(direccion)}" title="${esc(ayuda)}">${icono ? `<span class="i">${icono}</span> ` : ''}${esc(texto)}</a>`;
    const datos: Pieza[] = [
        ...d.sinContexto ? [{ texto: 'llegó sin contexto', tono: 'atencion' as const, ayuda: 'es de antes de que telar exigiera el contexto entero: puedes decir qué faltó en «Contestar»' }] : [],
        ...d.motivos?.length ? [{ icono: I.persona, texto: d.motivos.join(' · '), ayuda: `por qué es tuya: ${d.motivos.join('; ')}` }] : [],
        ...(d.material ?? []).map(m => ({ html: enlace(m.nombre, m.direccion, `lo que hay que mirar: ${m.direccion}`, I.documento) })),
        ...d.peso ? [{ texto: dicePeso(d.peso) }] : [],
        ...d.dura ? [{ texto: d.dura, tono: 'atencion' as const }] : [],
        ...d.fuente ? [{ html: enlace(d.fuente.texto, d.fuente.direccion, `abrirla donde vive: ${d.fuente.direccion}`) }] : [],
        ...d.desde ? [{ texto: d.desde }] : [],
    ];
    // la tarjeta de una decisión (componentes/decision.ts), con lo de Táctica encima: el peso, la máquina, cómo se cierra,
    // lo que dejó hecho, por qué está donde está y «leer más»
    return tarjetaDeDecision({
        clases: ['tac-tarjeta'],
        inicio: [piezaPeso(d.peso), d.maquina ? S.remoto(`en ${d.maquina}`) : null],
        prefijo: d.palabra ? [{ texto: d.palabra, tono: d.tono }] : d.como ? [{ texto: d.como, tono: 'tenue' }] : [],
        titulo: d.titulo,
        acciones: d.acciones ?? [],
        conversar: d.conversar,
        ver: { accion: 'tactica-ver', datos: { valor: d.id }, icono: I.ver, ayuda: 'abrirla donde vive' },
        cuerpo: d.contexto,
        datos,
        destraba: d.destraba, vence: d.vence, ahora: d.ahora,
        meta: meta(d.porque, d.edad),
        leer: { abierto: !!d.leer?.abierto, html: d.leer?.html, accion: 'tactica-leer', valor: d.id },
        filas: d.filas ?? [],
        enviando: d.envio?.estado === 'enviando' ? d.envio.fila : undefined,
        falla: d.envio?.estado === 'falla' ? d.envio.texto : undefined,
    });
}

/** Cuántas contestadas se ven; las demás, al desplegar («+N más»). */
export const TOPE_CONTESTADAS = 5;
/** La clave con que se despliegan las contestadas (como una cuenta: `tactica-cuenta`). */
export const CONTESTADAS = 'contestadas';

/** Una contestada: su estado (un aro violeta: le toca al agente; girando, encargándosela; a medias, encargada; un aro
 *  rojo, no salió), la tarea, lo que contestaste y cuándo (o desde cuándo la tiene el agente). Al final, «revisar ya»:
 *  encargársela ahora al agente que escribe los avances, sin esperar la pasada; encargada (o en camino), apagado y no
 *  la encarga dos veces seguidas. Un clic en la fila la abre donde vive. */
export function filaContestada(c: Contestada, agente = ''): string {
    const quien = agente || 'el agente';
    const puede = !c.encargada && !c.encargando;
    const estado: Pieza = c.encargando ? { circulo: { mov: 'gira' }, tono: 'agente', ayuda: `encargándosela a ${quien}` }
        : c.fallo ? { circulo: { lleno: 0 }, tono: 'peligro', ayuda: `«revisar ya» no salió: ${c.fallo}` }
            : c.encargada ? { circulo: { lleno: .5 }, tono: 'agente', ayuda: `encargada a las ${c.encargada}: ${quien} la tiene` }
                : { circulo: { lleno: 0 }, tono: 'agente', ayuda: 'contestada: le toca al agente' };
    const meta: Pieza = c.encargando ? { texto: 'encargando', tono: 'tenue' }
        : c.fallo ? { texto: 'no salió', tono: 'peligro', ayuda: c.fallo }
            : c.encargada ? { texto: `encargada ${c.encargada}`, tono: 'agente', ayuda: `se la encargaste a ${quien} a las ${c.encargada}` }
                : { texto: c.cuando, ayuda: `la contestaste: ${c.cuando}` };
    return item({
        accion: 'tactica-ver', datos: { valor: c.id }, clases: ['tac-contestada'],
        ayuda: `${c.ayuda ?? `${c.titulo}\n\ncontestaste (${c.cuando}): ${c.respuesta}`}\n\nclic: abrirla`,
        inicio: [estado, null],
        titulo: c.titulo,
        sufijo: c.respuesta ? [{ texto: `· ${c.respuesta}`, tono: 'tenue' }] : [],
        meta,
        fijas: [{ accion: 'tactica-revisar', datos: { valor: c.id }, icono: I.instruccion, tono: puede ? 'agente' : 'tenue',
            ayuda: puede ? `revisar ya: encargársela a ${quien} ahora, sin esperar la próxima pasada${c.fallo ? ' (otra vez: la anterior no salió)' : ''}`
                : c.encargando ? 'encargándosela…' : `ya se la encargaste a las ${c.encargada}: no se encarga dos veces seguidas` }],
    });
}

/** Lo que contestaste y espera al agente: su cabecera (cuántas y, a la derecha, cuándo pasa), y hasta el tope (las
 *  demás, al desplegar). Sin contestadas, nada. */
function contestadas(t: Tactica, abiertas: ReadonlySet<string>): string {
    const cs = t.contestadas ?? [];
    if (!cs.length) return '';
    const abierta = abiertas.has(CONTESTADAS);
    const vistas = abierta ? cs : cs.slice(0, TOPE_CONTESTADAS);
    const p = t.pasada;
    const cab = `<div class="tac-cab tac-contestadas-cab" title="${esc('lo que contestaste y todavía no revisa el agente: sale de cada tarea cuando pasa por ella')}">`
        + `<span class="tac-nombre">contestadas</span><span class="tac-cuantas">· ${cs.length} esperando al agente</span>`
        + `${p ? `<span class="tac-tope tac-pasada${p.tono ? ` tono-${p.tono}` : ''}" title="${esc(p.ayuda)}">${esc(p.texto)}</span>` : ''}</div>`;
    const resto = cs.length - TOPE_CONTESTADAS;
    const pie = resto > 0 ? item({ accion: 'tactica-cuenta', datos: { valor: CONTESTADAS }, clases: ['tac-mas'], inicio: [null],
        titulo: abierta ? 'menos' : `+${resto} más`, ayuda: abierta ? `ver solo las ${TOPE_CONTESTADAS} más recientes` : 'verlas todas' }) : '';
    return `<section class="tac-bloque tac-contestadas">${cab}${vistas.map(c => filaContestada(c, t.agente)).join('')}${pie}</section>`;
}

/** Lo que es un quehacer, en su ranura: una reunión (con otras personas, en el azul de las reuniones), un bloque del plan
 *  (lo propio) o una tarea (nada: es lo de siempre). */
const RANURA: Record<Quehacer['tipo'], Pieza | null> = {
    reunion: { icono: I.persona, tono: 'acento', ayuda: 'una reunión' },
    bloque: { icono: I.foco, tono: 'agente', ayuda: 'un bloque del plan' },
    tarea: null,
};

/** Una fila de Hacer: qué es, su hora si la tiene o su impedimento (la categoría delante, el detalle tras el título), el
 *  título, lo que pide antes, y por qué está ahí. */
export function filaQuehacer(q: Quehacer): string {
    return item({
        accion: q.clic?.accion ?? (q.tipo === 'tarea' ? 'tactica-tarea' : 'tactica-evento'), datos: { valor: q.clic ? q.clic.valor ?? '' : q.id },
        clases: ['tac-quehacer'],
        ayuda: q.ayuda ?? `${q.titulo}${q.nota ? `\n${q.nota}` : ''}`,
        inicio: [q.trabajo ? { ...senalTrabajo(q.trabajo), hace: haceTrabajo(q.trabajo) } : RANURA[q.tipo]],
        debajo: q.trabajo ? piezaTrabajo(q.trabajo) : undefined,
        // la hora de una reunión o un bloque; el impedimento o el tamaño de una tarea, delante: se ve aunque el título se corte
        prefijo: q.impedimento ? [{ texto: q.impedimento.que, tono: 'atencion', ayuda: `por qué no la hace un agente: ${q.impedimento.que}${q.impedimento.detalle ? ` · ${q.impedimento.detalle}` : ''}` }]
            : q.hora ? [{ texto: q.hora, tono: 'acento' }] : q.tamano ? [{ texto: q.tamano === 'rapida' ? 'rápida' : 'larga', tono: 'tenue' }] : [],
        titulo: q.titulo,
        sufijo: q.impedimento?.detalle ? [{ texto: `· ${q.impedimento.detalle}`, tono: 'tenue' }] : q.donde ? [{ texto: `· ${q.donde}`, tono: 'tenue' }] : [],
        meta: q.nota && !q.porque ? { texto: q.nota, tono: 'atencion' } : meta(q.porque),
        acciones: q.acciones ?? (q.tipo === 'tarea' ? [{ accion: 'tactica-hecha', datos: { valor: q.id }, icono: I.hecha, tono: 'exito', ayuda: 'hecha' }] : []),
        menu: q.menu,
    });
}

/** «+N más»: lo que no cabe en el tope, que lleva adonde están todas. */
const mas = (n: number, de: string, que: string, ayuda: string): string => (n > 0
    ? item({ accion: 'tactica-todo', datos: { valor: de }, clases: ['tac-mas'], inicio: [null], titulo: `+${n} más`, sufijo: [{ texto: que, tono: 'tenue' }],
        ayuda })
    : '');

/** Las primeras, hasta el tope, y las urgentes que quedaron más abajo: lo urgente no se esconde en «+N más». */
const hastaElTope = <T extends { urgente?: boolean }>(xs: readonly T[], tope: number): T[] => xs.filter((x, i) => i < tope || x.urgente);

/** Una fila que dice que no hay nada. */
export const nada = (texto: string): string => item({ clases: ['tac-nada'], inicio: [null], titulo: texto, apagada: true });

/** Decidir: los hilos detenidos (en vivo); su cabecera (cuántas y su tecla: un clic o la tecla las recorren en
 *  «Contestar») y las primeras, una línea cada una; las demás, en la pestaña «decisiones»; y al final, lo dejado para
 *  después y lo que contestaste y espera al agente. */
function decidir(t: Tactica): string {
    const abiertas = new Set(t.abiertas ?? []);
    const vivo = t.vivo?.length ? `<section class="tac-bloque tac-vivo">${cabecera('en vivo', 'un hilo espera en su turno')}`
        + `<div class="tac-tarjetas">${t.vivo.map(tarjetaDecision).join('')}</div></section>` : '';
    const n = t.decidir.length;
    const cab = n ? `<div class="tac-cab tac-via-cab" data-accion="tactica-via" data-valor="${DECIDIR.clave}" title="${esc(`${DECIDIR.que}\n\nclic: recorrerlas en «Contestar»`)}">`
        + `<span class="tac-nombre">${DECIDIR.nombre}</span><span class="tac-cuantas">· ${n}</span><span class="tac-tope tac-tecla">${DECIDIR.tecla}</span></div>` : cabecera(DECIDIR.nombre);
    const vistas = hastaElTope(t.decidir, TOPE_DECIDIR);
    const filas = n ? vistas.map(d => filaDecision(d)).join('')
        + mas(n - vistas.length, DECIDIR.clave, 'en decisiones', 'verlas todas, en la pestaña «decisiones»') : nada('nada por decidir');
    const bloque = n || !t.vivo?.length ? `<section class="tac-bloque tac-via tac-via-decidir${n ? '' : ' vacia'}">${cab}${filas}</section>` : '';
    return `<div class="tac-vias">${vivo}${bloque}${paraDespues(t.despues ?? [], abiertas)}${contestadas(t, abiertas)}</div>`;
}

/** Lo que dejaste para después, al final de Decidir: una línea tenue, «N para después», que lo despliega; cada una con
 *  cuándo vuelve y «volver a táctica» (`tactica-volver`: vuelve ya). Un clic en una la contesta ahora. */
export function paraDespues(ds: readonly ParaDespues[], abiertas: ReadonlySet<string>): string {
    if (!ds.length) return '';
    const abierta = abiertas.has(DESPUES);
    const linea = item({ accion: 'tactica-cuenta', datos: { valor: DESPUES }, clases: ['tac-mas', 'tac-despues'],
        inicio: [{ icono: abierta ? I.abierto : I.plegado, tono: 'tenue' }], titulo: `${ds.length} para después`,
        ayuda: `lo que dejaste para después («ahora no»): vuelve solo mañana a primera hora, o antes si el agente deja otra cosa\n\nclic: ${abierta ? 'plegarlo' : 'verlo'}` });
    const filas = abierta ? ds.map(d => item({
        accion: 'tactica-contestar', datos: { valor: d.id }, clases: ['tac-despues-fila'], ayuda: `${d.ayuda ?? d.titulo}\n\nclic: contestarla ahora`,
        inicio: [d.maquina ? S.remoto(`en ${d.maquina}`) : null],
        titulo: d.titulo, meta: { texto: `vuelve ${d.vuelve}`, tono: 'tenue' },
        fijas: [{ accion: 'tactica-volver', datos: { valor: d.id }, texto: 'volver a táctica', ayuda: 'que vuelva ahora' }],
    })).join('') : '';
    return `<section class="tac-bloque tac-despues-bloque">${linea}${filas}</section>`;
}

/** La clave (en `abiertas`) de un bloque con todo a la vista, no solo lo del tope. */
export const todasDe = (bloque: string): string => `todas:${bloque}`;

/** «+N más» que despliega un bloque ahí mismo, y «menos», que lo vuelve a plegar. */
const masAqui = (n: number, bloque: string, todas: boolean, que: string): string => (n > 0
    ? item({ accion: 'tactica-cuenta', datos: { valor: todasDe(bloque) }, clases: ['tac-mas'], inicio: [null],
        titulo: todas ? 'menos' : `+${n}${que ? ` ${que}` : ''} más`, ayuda: todas ? 'ver solo las primeras' : 'verlas todas, aquí' }) : '');

/** Hacer: primero lo urgente de la persona y lo que es suyo por un impedimento (destraba a alguien), con él a la vista; después lo de hoy
 *  (la reunión si hay algo que preparar, el bloque del plan, las tareas), hasta el tope y con su tamaño delante; sin plan,
 *  lo dice. Su número cuenta las dos partes, como el de Decidir: lo que se ve y lo de «+N más». */
function hacer(t: Tactica): string {
    const tu = t.pedidas ?? [];
    const n = tu.length, cortas = hastaElTope(tu, TOPE_PEDIDAS);
    const todas = (t.abiertas ?? []).includes(todasDe(HACER.clave));
    const total = n + t.hacer.length;
    const cab = `<div class="tac-cab" title="${esc(HACER.que)}"><span class="tac-nombre">${HACER.nombre}</span>${total ? `<span class="tac-cuantas">· ${total}</span>` : ''}</div>`;
    const filas = t.hacer.slice(0, TOPE_HACER).map(filaQuehacer);
    const resto = t.hacer.length - filas.length;
    const sinPlan = t.sinPlan ? item({ clases: ['tac-sin-plan'], inicio: [{ icono: I.plan, tono: 'tenue' }],
        titulo: 'sin plan de hoy', sufijo: [{ texto: '· solo lo que vence hoy y las reuniones', tono: 'tenue' }],
        ayuda: 'el día no tiene plan: lo arma la skill de planificación, cada noche' }) : '';
    // lo de hoy, bajo lo que tiene un impedimento: con su propia cabecera de grupo
    const hoy = n && filas.length ? item({ variante: 'submenu', clases: ['tac-hoy'], inicio: [null], titulo: 'hoy',
        sufijo: [{ texto: `· hasta ${TOPE_HACER}`, tono: 'tenue' }] }) : '';
    return `<section class="tac-bloque tac-hacer">${cab}${(todas ? tu : cortas).map(filaQuehacer).join('')}${masAqui(n - cortas.length, HACER.clave, todas, '')}`
        + `${hoy}${filas.length ? filas.join('') : n ? '' : nada('nada que te toque hoy')}${mas(resto, HACER.clave, 'en tareas', 'verlas todas, en la lista de tareas')}${sinPlan}</section>`;
}

/** Lo que dice la línea de ahora (la franja, y el título de la ficha). */
function lineaAhora(a: Ahora): { prefijo: string; titulo: string; meta: string } {
    if (a.tipo === 'reunion' || a.tipo === 'bloque') return { prefijo: a.tipo === 'reunion' ? 'en' : 'bloque', titulo: a.titulo ?? '', meta: `quedan ${minutos(a.queda)}` };
    if (a.tipo === 'fin') return { prefijo: 'libre', titulo: 'el resto del día', meta: minutos(a.queda) };
    return { prefijo: 'libre', titulo: `${minutos(a.queda)}${a.luego ? ` → ${a.luego}` : ''}`, meta: '' };
}

/** El círculo de ahora: lleno en una reunión o un bloque (algo pasa), en su color; lo libre, un aro verde (por usar). */
const circuloAhora = (a: Ahora): Pieza => (a.tipo === 'reunion' ? { circulo: {}, tono: 'acento', ayuda: 'en una reunión' }
    : a.tipo === 'bloque' ? { circulo: {}, tono: 'agente', ayuda: 'en un bloque del plan' }
        : { circulo: { lleno: 0 }, tono: 'exito', ayuda: 'tiempo libre' });

/** Lo que hace un clic en Ahora (su cabecera, su ficha, su franja): desplegarla o plegarla. */
const alternarAhora = (abierta: boolean) => ({ accion: 'tactica-ahora', valor: abierta ? 'cerrar' : 'abrir' });
const AYUDA_ABRIR = 'ver lo demás del bloque: la ficha entera, la preparación, la minuta anterior, el proyecto';

/** La cabecera de Ahora: con algo que desplegar, un botón entero (se llega con Tab y se abre con ⏎) con la flecha de
 *  plegar delante, como la cabecera de una sección; sin nada, la de siempre. */
function cabeceraAhora(a: Ahora, abierta: boolean): string {
    if (!a.detalle) return cabecera('ahora');
    const c = alternarAhora(abierta);
    return `<button type="button" class="tac-cab tac-ahora-cab" data-accion="${c.accion}" data-valor="${c.valor}" aria-expanded="${abierta}" `
        + `title="${esc(abierta ? 'plegar lo demás del bloque' : AYUDA_ABRIR)}"><span class="tac-flecha i">${abierta ? I.abierto : I.plegado}</span>`
        + '<span class="tac-nombre">ahora</span></button>';
}

/** La ficha de ahora, en una tarjeta: la reunión o el bloque con lo que se decide y sus datos; o lo libre y lo que cabe.
 *  Un clic en ella despliega Ahora (o la pliega), si tiene algo que desplegar. */
function ficha(a: Ahora, abierta: boolean): string {
    const l = lineaAhora(a);
    const libre = a.tipo === 'libre' || a.tipo === 'fin';
    const c = a.detalle ? alternarAhora(abierta) : undefined;
    return tarjeta({
        accion: c?.accion, datosHtml: c ? { valor: c.valor } : undefined, clases: ['tac-ficha'],
        ayuda: c ? `clic: ${abierta ? 'plegar lo demás del bloque' : AYUDA_ABRIR}` : undefined,
        inicio: [circuloAhora(a)],
        prefijo: [{ texto: l.prefijo, tono: libre ? 'exito' : a.tipo === 'reunion' ? 'acento' : 'agente' }],
        titulo: l.titulo,
        acciones: a.acciones,
        cuerpoHtml: libre ? (a.caben ? `<span class="tono-exito">caben</span> ${esc(a.caben)}` : esc('no cabe nada de lo que espera'))
            : a.que ? esc(a.que) : '',
        datos: [...a.cuando ? [{ texto: a.cuando }] : [], ...a.datos ?? []],
        meta: libre ? undefined : { texto: l.meta, tono: 'acento' },
    });
}

/** Ahora en una franja: una línea con lo que la cabecera no dice (de una reunión, qué se decide; de lo libre, lo que
 *  cabe), y abierta, la ficha y lo demás del bloque debajo. */
function franja(a: Ahora, abierta: boolean): string {
    const l = lineaAhora(a);
    const libre = a.tipo === 'libre' || a.tipo === 'fin';
    const dice = libre ? (a.caben ? `caben ${a.caben}` : 'no cabe nada de lo que espera') : a.que ?? '';
    const c = alternarAhora(abierta);
    return item({
        accion: 'tactica-franja', datos: { valor: c.valor }, clases: ['tac-franja'], ayuda: abierta ? 'cerrar la ficha' : 'abrir la ficha',
        inicio: [circuloAhora(a)],
        prefijo: [{ texto: l.prefijo, tono: libre ? 'exito' : a.tipo === 'reunion' ? 'acento' : 'agente' }],
        tituloHtml: `${esc(l.titulo)}${dice ? ` <span class="tac-dice">· ${esc(dice)}</span>` : ''}`,
        meta: libre ? undefined : { texto: l.meta, tono: 'acento' },
        fijas: [{ accion: 'tactica-franja', datos: { valor: c.valor }, icono: abierta ? I.abierto : I.plegado, ayuda: abierta ? 'cerrar la ficha' : 'abrir la ficha' }],
    }) + (abierta ? ficha(a, abierta) + (a.detalle ? detalle(a.detalle) : '') : '');
}

/** Una parte de Ahora desplegada: su nombre (tenue, como un dato), lo que abre un clic a su derecha, y lo suyo. */
function parte(nombre: string, cuerpo: string, abrir?: { clic: Clic; texto: string; ayuda: string }, clase = ''): string {
    const enlace = abrir ? `<a class="tac-parte-abrir" data-accion="${esc(abrir.clic.accion)}" data-valor="${esc(abrir.clic.valor ?? '')}" `
        + `title="${esc(abrir.ayuda)}">${esc(abrir.texto)}</a>` : '';
    return `<section class="tac-parte${clase ? ` ${clase}` : ''}"><div class="tac-parte-cab"><span class="tac-parte-nombre">${esc(nombre)}</span>`
        + `${enlace}</div>${cuerpo}</section>`;
}

const lista = (xs: readonly string[]): string => `<ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;

/** El foco del día: entero (su prioridad y su bloque, el paso, cuándo está terminado y lo que pregunta) o en una línea. */
function focoAhora(f: NonNullable<DetalleAhora['foco']>): string {
    if (f.corto) return parte('foco del día', `<p class="tac-parte-linea">${esc(f.paso ?? f.prioridad ?? '')}</p>`, undefined, 'tac-foco corto');
    return parte('foco del día', (f.prioridad ? `<p class="tac-parte-dim">${esc(f.prioridad)}${f.bloque ? ` · ${esc(f.bloque)}` : ''}</p>` : '')
        + (f.paso ? `<p class="tac-paso">${esc(f.paso)}</p>` : '')
        + (f.terminado ? `<p><span class="tac-parte-dim">terminado si:</span> ${esc(f.terminado)}</p>` : '')
        + (f.pregunta ? `<p class="tac-parte-dim">${esc(f.pregunta)}</p>` : ''), undefined, 'tac-foco');
}

/** La carpeta de un documento que se abre: de ahí salen sus enlaces relativos. */
const carpetaDe = (d: DocAhora): string => rutas.unir(d.abrir?.valor ?? '', '..');

/** Ahora desplegada: lo demás del bloque, en el orden de `DetalleAhora`, donde empieza el título de la ficha. */
export function detalle(d: DetalleAhora): string {
    const h: string[] = [];
    if (d.viene) h.push(`<p class="tac-viene"><span class="tac-parte-dim">lo que viene:</span> ${esc(d.viene)}</p>`);
    if (d.acciones?.length) {
        h.push(`<p class="tac-ahora-acciones">${d.acciones.map(a => `<a ${a.clic ? `data-accion="${esc(a.clic.accion)}" data-valor="${esc(a.clic.valor ?? '')}"`
            : `data-url="${esc(a.url ?? '')}"`}${a.ayuda ? ` title="${esc(a.ayuda)}"` : ''}>${esc(a.texto)}${a.url ? ` <span class="i">${I.externo}</span>` : ''}</a>`).join('')}</p>`);
    }
    const f = d.ficha;
    if (f) {
        const filas = [
            f.decidir ? `<p><span class="tac-parte-dim">se decide:</span> ${esc(f.decidir)}</p>` : '',
            f.resultado ? `<p><span class="tac-parte-dim">resultado buscado:</span> ${esc(f.resultado)}</p>` : '',
            f.llevar?.length ? `<div><span class="tac-parte-dim">llevar</span>${lista(f.llevar)}</div>` : '',
            f.pedir?.length ? `<div><span class="tac-parte-dim">pedir</span>${lista(f.pedir)}</div>` : '',
            f.riesgo ? `<p><span class="tac-parte-dim">riesgo:</span> ${esc(f.riesgo)}</p>` : '',
            f.nota ? `<p class="tac-parte-dim">${esc(f.nota)}</p>` : '',
        ].join('');
        if (filas) h.push(parte('la ficha del plan', filas, undefined, 'tac-ficha-plan'));
    }
    if (d.personas?.length || d.lugar) {
        const MAX = 8;
        const con = d.personas?.length ? `con ${d.personas.slice(0, MAX).join(', ')}${d.personas.length > MAX ? ` y ${d.personas.length - MAX} más` : ''}` : '';
        h.push(`<p class="tac-parte-dim tac-personas">${esc([con, d.lugar ?? ''].filter(Boolean).join(' · '))}</p>`);
    }
    if (d.foco && !d.foco.corto) h.push(focoAhora(d.foco));
    if (d.preparacion) h.push(parte('preparación', cajaDe(d.preparacion.html, { clase: 'tac-doc', base: carpetaDe(d.preparacion) }),
        { clic: d.preparacion.abrir, texto: 'abrir', ayuda: 'abrir la preparación entera' }));
    if (d.minuta) h.push(parte('de la minuta anterior', cajaDe(d.minuta.html, { clase: 'tac-doc', base: carpetaDe(d.minuta) }),
        { clic: d.minuta.abrir, texto: 'abrir', ayuda: 'abrir la minuta anterior' }));
    if (d.tareas?.length) h.push(parte(`tareas del bloque · ${d.tareas.length}`, d.tareas.map(filaQuehacer).join(''), undefined, 'tac-filas'));
    const p = d.proyecto;
    if (p) {
        const mas = p.total - p.pendientes.length;
        h.push(parte(p.nombre, (p.estado ? cajaDe(p.estado, { clase: 'tac-doc tac-estado', base: p.abrir.valor }) : '')
            + (p.pendientes.length ? `<p class="tac-parte-dim">pendientes del proyecto · ${p.total}</p>${p.pendientes.map(filaQuehacer).join('')}` : '')
            + (mas > 0 ? item({ accion: p.abrir.accion, datos: { valor: p.abrir.valor ?? '' }, clases: ['tac-mas'], inicio: [null], titulo: `+${mas} más`,
                sufijo: [{ texto: 'en proyectos', tono: 'tenue' }], ayuda: 'verlos todos, en el proyecto' }) : ''),
        { clic: p.abrir, texto: 'ver en proyectos', ayuda: 'abrir el proyecto en la pestaña de proyectos' }, 'tac-proyecto tac-filas'));
    } else if (d.cargando) h.push('<p class="tac-parte-dim tac-cargando">leyendo el proyecto…</p>');
    else if (d.sinProyecto) h.push(`<p class="tac-parte-dim">${esc(d.sinProyecto)}</p>`);
    if (d.resultados?.length) {
        h.push(parte('los resultados del día', d.resultados.map(r => `<p>${esc(r.texto)}${r.como ? ` <span class="tac-parte-dim">· ${esc(r.como)}</span>` : ''}</p>`).join('')));
    }
    if (d.foco?.corto) h.push(focoAhora(d.foco));
    if (!h.length) h.push('<p class="tac-parte-dim">nada más del bloque: ni ficha, ni tareas, ni proyecto</p>');
    return `<div class="tac-ahora-mas">${h.join('')}</div>`;
}

/** El pie: todo lo demás, con su cuenta, y ver todo. */
function pie(resto: readonly Resto[]): string {
    const enlaces = resto.filter(r => r.cuenta === undefined || r.cuenta > 0).map(r =>
        `<a data-accion="${esc(r.clic?.accion ?? 'tactica-todo')}" data-valor="${esc(r.clic ? r.clic.valor ?? '' : r.clave)}">`
        + `${esc(r.texto ?? (r.cuenta === undefined ? r.nombre : `${r.cuenta} ${r.nombre}`))}</a>`);
    return `<div class="tac-pie"><span class="tac-pie-que">todo lo demás:</span> ${enlaces.join(' · ')}`
        + `${enlaces.length ? ' · ' : ''}<a class="tac-ver-todo" data-accion="tactica-todo" data-valor="" title="Todo: sin filtros ni topes, con un buscador">ver todo</a></div>`;
}

/** Táctica, en HTML: el cuerpo de su pantalla (la barra, `barraTactica`). */
export function tactica(t: Tactica): string {
    const d = t.disposicion ?? 'lado';
    // desplegada, lo demás del bloque bajo su ficha (una franja abierta, también)
    const abierta = !!t.abierta && !!t.ahora.detalle;
    const ahora = d === 'franja'
        ? `<section class="tac-bloque tac-ahora en-franja">${franja(t.ahora, !!t.abierta)}</section>`
        : `<section class="tac-bloque tac-ahora${abierta ? ' desplegada' : ''}">${cabeceraAhora(t.ahora, abierta)}${ficha(t.ahora, abierta)}`
            + `${abierta ? detalle(t.ahora.detalle!) : ''}</section>`;
    return `<div class="tactica disp-${d}">${ahora}<div class="tac-par">${decidir(t)}${hacer(t)}</div>${pie(t.resto)}</div>`;
}

/** La barra de su pantalla: su nombre y sus acciones. Cuántas decisiones esperan, en el globo del título: a la vista, lo
 *  dice Decidir. */
export function barraTactica(t: Tactica): Barra {
    const n = porDecidir(t.decidir, t.vivo);
    return {
        nombre: 'táctica', color: 'amarillo',
        ayuda: n ? `${n} por decidir, con los hilos detenidos` : 'nada por decidir',
        acciones: [{ accion: 'tactica-todo', valor: '', icono: I.lista, ayuda: 'ver todo: sin filtros ni topes' },
            { accion: 'tactica-releer', icono: I.releer, ayuda: 'volver a leer (r)' }],
    };
}
