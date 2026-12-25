// Contestar lo que te espera: la ventana que se abre desde Táctica y desde «decisiones» (docs/propuestas/
// lo-que-espera-a-la-persona.md, paso 2). Una sola para todas las clases de espera, sobre `ventana()`. Una decisión
// va en tres secciones que separa una línea (qué se decide, las opciones, con el fondo de una lista: ahí se elige, y, abajo
// y tenue, lo que no es elegir) y, a la derecha, la tarea que detiene, para recordar sin abrir otra cosa:
//
//   ┌───────────────────────────────────────────────────────────────────────────────────────────────┐
//   │ ¿Dónde sale la reseña de «El libro de la feria»?                                              │  la pregunta, siempre a la vista
//   │ ⌂ boletin  ▭ casa  hace 3 d  ▦ vence 24-nov  ♨ media         │ La tarea que espera            │  los datos: cada uno, su ícono
//   │ La reseña está lista y revisada: 600 palabras y dos fotos…   │ T80 · El boletín de diciembre  │  el contexto
//   │ ➤ sale a otros   ⚖ tu criterio   ▤ la reseña                 │ De qué se trata                │  por qué es suya, y qué mirar
//   ├──────────────────────────────────────────────────────────────┤ El boletín sale el primer…     │
//   │ ○ En el boletín del viernes  ★  ⊗ no se deshace              │ Cómo llegamos aquí             │  una opción: un clic la elige
//   │   le llega a las 340 personas de la lista…                   │ 3-nov   + creada               │  qué cambia
//   │   ♀ la feria fue hace dos semanas y si espera, se enfría     │ 12-nov  ♙ tú                   │  el porqué de la recomendada
//   │ ○ No sale                                                    │ Qué está en juego              │
//   │ ○ Otra cosa…________________________________________________ │ ▦ venció el 20-nov             │  siempre abierto: escribir lo elige
//   ├──────────────────────────────────────────────────────────────┤ Qué hay relacionado            │
//   │ ␡ sin elegir            ○ la resolví…  ○ ya no aplica        │ ▭ proyecto Boletín             │
//   │ ▱ cómo te la planteó    ○ no debiste…  ○ faltó contexto      │                                │
//   ├──────────────────────────────────────────────────────────────┴────────────────────────────────┤
//   │ ◇ conversarlo                                   · registrar     contestar ⏎    cancelar ⎋     │
//   └───────────────────────────────────────────────────────────────────────────────────────────────┘
//
// En una ventana angosta (el teléfono), una sola columna: la tarea es una línea de la primera sección, que se despliega. Van
// las dos en el HTML y la hoja muestra una, según el ancho de la ventana. Una decisión sin tarea (de antes), sin la columna.
//
// La ventana no explica: cada dato, etiqueta o casilla lleva su ícono y pocas palabras, y la frase entera va en su globo
// (`title`, web/globo.ts). Lo que pesa para decidir (el contexto, qué cambia, el porqué, lo que no se deshace) se lee sin
// pasar el mouse: con el dedo no hay globo.
//
// De una tarea que espera por sí misma (un avance, de las de antes), las mismas dos columnas: a la izquierda lo que se pide y
// las opciones; a la derecha, su ficha (componentes/ficha-contestar.ts: de qué se trata, cómo se llegó aquí, qué está en
// juego y qué hay relacionado). En el teléfono, una debajo de la otra: la ficha primero.
//
// De una tarea, en el encabezado, su barra: la misma de su ficha en la vista tareas (vistas/dashboard/barra-tarea.ts), con
// la estrella y compartir delante del título, y al final lo que se le hace con un ícono, menos lo que la ventana ya hace a
// su manera (FUERA_DE_CONTESTAR). Sin teclas: las de la ventana (⏎, ⎋, lo que se escribe) no se pisan. Llega con la
// ficha de su proveedor, después de abrirla.
//
// En el avance de una tarea, debajo y plegado, «para el agente»: una nota para esta tarea (para la próxima revisión, o
// «hazte cargo ya») y cómo trabajar las de este tipo; cada una sale como una línea [respuesta] de la tarea con su marca
// (MARCAS_AGENTE) y dice a qué agente llega (con «hazte cargo ya», además un aviso: web/contestar.ts). Lo que declara el
// agente en su avance (urgencia.ts) cambia lo que se ofrece: de decidir, sus opciones; de aprobar, enviar, «ahora no» y
// «Otra cosa…» (lo que considerar: le llega tal cual, como una indicación); de lo que pide hacer, «Hecho». «Ahora no» no contesta: saca la espera de Táctica hasta mañana (AHORA_NO).
//
// Si el material de una decisión trae algo que se entrega (el borrador de un correo, un texto corto), entre «qué se decide» y las
// opciones va su sección, para leerlo y corregirlo ahí mismo (componentes/entregable.ts).
//
// Un clic elige (el círculo pasa de aro a centro) y el botón de abajo dice lo que va a hacer; ⏎ o el botón lo hace. Es
// puro: da el HTML de un estado (lo elegido, lo escrito, si se está enviando, un aviso). Abrirlo, elegir y mandar lo hace
// web/contestar.ts; sus estilos, media/css/contestar.css.
//
// Por clase (`contestable`):
// - `avance:*` de una tarea: la propuesta del agente; si propone cerrarla, la opción de cerrarla así; y la respuesta
//   escrita (`responder`). A la derecha, su ficha: la tarea entera (llega después de abrirla) y su proyecto.
// - `pregunta` (la pregunta en vivo de un hilo): sus preguntas con sus opciones, y otra respuesta por pregunta; se
//   contesta como en la vista conversación (POST /hilos/responder).
// - `decide` (una decisión de telar, `telar decisiones`): las tres secciones de arriba (`deDecision`). En la última, retirarla
//   sin elegir (`RETIRO`: la resolvió en la conversación, ya no aplica u otro motivo), que dice qué pasó con ella, y lo que
//   la persona dice de cómo se la plantearon (`FEEDBACK`), que sale con la respuesta, o solo. En el pie, si la configuración
//   dice a quién se le pide, «registrar» (con la respuesta, un pedido para que cree su entrada en el registro). Una de antes,
//   sin tarea: lo mismo, con su archivo entre lo que hay que mirar, y dice que llegó sin contexto (`deAntes`).
// - `permiso` sin pregunta: no se contesta aquí (el diálogo es de la terminal): se muestra y se ofrece ir al hilo.

import type { JsonEspera, JsonPagina } from '../cli';
import { esc } from '../estilo';
import { I } from '../web/iconos';
import { circulo } from './circulo';
import { enLinea, parrafos as parrafosEnLinea } from './en-linea';
import { cuantoFalta, type DeTarea, type Ficha, fichaDeLaTarea, fichaDePregunta, fichaDeTarea, fichaHtml, rutaCorta } from './ficha-contestar';
import { pieza, type Pieza } from './item';
import { accionDePantalla } from './pantalla';
import { ventana, type PropsVentana } from './ventana';
import { cancelar, pieBotones, type Boton } from './boton';
import { siNo } from './si-no';
import { entregables, type Entrega } from './entregable';
import { type IconoDeTarea, type IconoDeTitulo, deBarra, deTitulo, iconoDeTitulo } from '../vistas/dashboard/barra-tarea';
import { declaradoDe, formaDe, type Forma } from '../vistas/dashboard/urgencia';

/** De qué clase es lo que se contesta: decide cómo se ve y qué se manda. */
export type ClaseContestar = 'tarea' | 'en-vivo' | 'decide' | 'comun' | 'permiso' | 'otra';

/** Una opción: lo que se manda (`id`), cómo se llama, lo que hará y el verbo del botón cuando está elegida. */
export interface OpcionContestar {
    id: string;
    texto: string;
    /** lo que hará elegirla, o (en la pregunta en vivo) lo que dice de sí misma: una línea tenue, debajo */
    nota?: string;
    /** corre algo además de contestar (una acción de un objeto, cerrar una tarea): la nota lo dice con su ícono */
    efecto?: string;
    recomendada?: boolean;
    /** el botón de abajo, con esta elegida («responder», «cerrarla») */
    verbo: string;
    /** el ícono de lo que hace, antes del nombre */
    icono?: string;
    /** elegirla no se deshace: lo dice su fila, y de un clic pregunta antes */
    irreversible?: boolean;
    /** de la recomendada: por qué */
    porque?: string;
    /** su globo: lo que hace, en una línea */
    ayuda?: string;
}

/** Lo que pregunta algo que no se hace sin mirar (sale al mundo, corre algo o no se deshace): la pregunta, lo que pasa
 *  (debajo) y el botón que lo hace. El foco, en «cancelar»; se hace con ⌘⏎ (ui.aviso, `foco`). */
export interface Confirmacion { pregunta: string; detalle: string; boton: string }

/** Un bloque de opciones: una pregunta (la en vivo puede traer varias). Sin enunciado, las opciones de la ventana. */
export interface BloqueContestar {
    enunciado?: string;
    encabezado?: string;
    /** se eligen varias (la pregunta en vivo con `varias`) */
    varias?: boolean;
    opciones: OpcionContestar[];
    /** «Otra cosa…»: texto libre en vez de una opción, en un campo siempre abierto (`nota`, lo que pasa con lo escrito: su
     *  globo). null: este bloque no lo lleva */
    otra: { nombre: string; placeholder: string; nota: string; verbo: string } | null;
}

/** Lo que se contesta, armado de una espera: lo que la ventana muestra y ofrece. */
export interface Contestable {
    clase: ClaseContestar;
    direccion: string;
    titulo: string;
    /** quién, dónde, desde cuándo: una línea tenue bajo el título */
    ayuda: string;
    /** una palabra antes del resumen, en el color de su clase («pregunta», «propone cerrarla: hecha») */
    marca?: string;
    /** el resumen, en texto (párrafos separados por una línea en blanco; `código` y **negrita**) */
    resumen: string;
    /** lo plegado: cada parte con su título */
    detalle: { titulo: string; texto: string }[];
    /** de una tarea o una decisión: lo que hace recordar de qué se trata (va a la derecha) */
    ficha?: Ficha;
    bloques: BloqueContestar[];
    /** abajo a la izquierda: conversarlo (la instrucción con la espera como contexto) o ir al hilo */
    conversar: boolean;
    ir?: { direccion: string; texto: string };
    /** lo que se dice cuando no hay nada que contestar aquí (un permiso de la terminal) */
    nota?: string;
    /** de una tarea: a qué agente le llega lo que se le deja (el que la propuso, si se sabe; si no, el que escribe los
     *  avances, `general`, que dice la configuración y se sabe después de abrir) */
    agente?: { a: string; propuso: boolean; general?: boolean };
    /** de una tarea, cuando llega la ficha de su proveedor: su barra en el encabezado */
    barra?: { titulo: IconoDeTitulo[]; iconos: IconoDeTarea[] };
    /** de la forma común de toda decisión: qué sigue cuando se contesta, y hasta cuándo sirve contestar (componentes/
     *  decision.ts los dice) */
    destraba?: string;
    vence?: string;
    /** de una decisión: por qué es de la persona, qué mirar, y si llegó sin el contexto entero (es de antes de que telar
     *  lo exigiera) */
    motivos?: string[];
    /** lo mismo, como etiquetas: su ícono, dos palabras y la frase en el globo */
    suya?: Pieza[];
    /** quién la plantea, dónde, desde cuándo, hasta cuándo y con qué urgencia: lo de `ayuda`, cada dato con su ícono */
    datos?: Pieza[];
    material?: { nombre: string; direccion: string }[];
    sinContexto?: boolean;
    /** se puede decir cómo la plantearon (FEEDBACK), y lo que ya se dijo */
    feedback?: string[];
    /** se puede retirar sin elegir nada (`retirable`) */
    retirable?: boolean;
}

/** Con qué motivo se retira una decisión sin elegir nada: su clave, cómo se llama (lo que se manda como motivo) y, en el
 *  que se escribe, lo que pide su campo. Los dos primeros son los de telar (telar.decisiones.vista.YA_NO_APLICA). */
export const RETIRO: readonly { que: string; nombre: string; placeholder?: string }[] = [
    { que: 'conversada', nombre: 'la resolví en la conversación' },
    { que: 'no-aplica', nombre: 'ya no aplica' },
    { que: 'otro', nombre: 'otro motivo…', placeholder: 'por qué ya no hace falta elegir' },
];

/** Si una espera se puede retirar desde la página: una decisión de telar (`pregunta:<repo>/<id>`). Lo demás que espera
 *  (un hilo detenido, la propuesta de una tarea, lo de un módulo) termina donde vive. */
export const retirable = (e: Pick<JsonEspera, 'clase' | 'direccion' | 'contestable'>): boolean =>
    e.clase === 'decide' && e.direccion.startsWith('pregunta:') && e.contestable !== false;

/** El motivo elegido para retirarla, tal como se manda; "" si no hay uno (o falta escribirlo). */
export const motivoRetiro = (s: EstadoContestar): string => {
    const x = RETIRO.find(y => y.que === s.retiro?.que);
    return !x ? '' : x.placeholder ? s.retiro!.texto.trim() : x.nombre;
};

/** Por qué una decisión es de la persona, dicho a ella (telar.decisiones.archivo, MOTIVOS): la frase, y su etiqueta. */
const MOTIVO: Record<string, { texto: string; corto: string; icono: string }> = {
    terceros: { texto: 'sale a otras personas', corto: 'sale a otros', icono: I.enviar },
    irreversible: { texto: 'no se deshace', corto: 'no se deshace', icono: I.irreversible },
    compromiso: { texto: 'compromete dinero o tu palabra', corto: 'compromete', icono: I.compromiso },
    ajeno: { texto: 'afecta algo de otra persona', corto: 'toca lo de otro', icono: I.persona },
    criterio: { texto: 'requiere tu criterio', corto: 'tu criterio', icono: I.criterio },
};

/** Lo que la persona puede decir de cómo le plantearon una decisión (telar.decisiones.criterios): su clave, cómo se llama,
 *  y lo que pide el campo (`obligatorio`: sin texto no se manda). */
export const FEEDBACK: readonly { que: string; nombre: string; placeholder: string; obligatorio: boolean }[] = [
    { que: 'no-debiste', nombre: 'no debiste preguntarme', placeholder: 'por qué (si quieres)', obligatorio: false },
    { que: 'falto-contexto', nombre: 'faltó contexto', placeholder: 'qué faltó', obligatorio: true },
    { que: 'otro', nombre: 'otra cosa', placeholder: 'lo que quieras decirle', obligatorio: true },
];

/** Si lo elegido en la fila de feedback está para mandarse. */
export const hayFeedback = (s: EstadoContestar): boolean => {
    const f = FEEDBACK.find(x => x.que === s.feedback?.que);
    return !!f && (!f.obligatorio || !!s.feedback!.texto.trim());
};

/** Lo de la barra de una tarea que en Contestar no va, porque la ventana ya lo hace a su manera:
 *
 *    acción            en Contestar         por qué
 *    la fecha          siempre              (la de la tarea: con una fecha dura, el globo dice que esa no se mueve)
 *    prioridad, quién la hace, esperar a, tamaño, la estrella, compartir      siempre: la ventana no los hace de otra forma
 *    hecha             no al cerrar ni en lo que pide hacer: «Cerrarla» y «Hecho» son sus opciones
 *    descartar         no al cerrar: «Cerrarla» como propone u «Otra cosa…»
 *    la instrucción    nunca: «conversarlo», abajo, la abre con la espera como contexto
 *    la nota           nunca (no es de la barra): «para el agente»
 *
 *  Esperar a, hecha y descartar contestan la propuesta (el modelo la borra): la ventana se cierra con lo hecho. */
export function fueraDeContestar(via: Forma | null, marca: string): Set<string> {
    const cerrar = via === 'cerrar' || marca === 'cerrar';
    return new Set([...cerrar ? ['hecha', 'descartar'] : [], ...via === 'hacer' ? ['hecha'] : []]);
}

/** La barra de una tarea en Contestar, de la ficha de su proveedor (`ficha_tarea`): sin ella, ninguna. `dura`: la fecha
 *  dura que declaró el agente, para decirla en el globo de la fecha. */
export function barraDeTarea(ficha: JsonPagina | undefined, fuera: ReadonlySet<string>, dura = ''): Contestable['barra'] {
    const acciones = ficha?.acciones ?? [];
    if (!acciones.length) return undefined;
    return {
        titulo: deTitulo(acciones),
        iconos: deBarra(acciones, fuera).map(x => (x.rol === 'fecha' && dura
            ? { ...x, ayuda: `${x.ayuda} la tarea · la fecha dura (${dia(dura)}) es externa: esa no se mueve con esto` } : x)),
    };
}

/** Lo que se contesta a algo por aprobar: enviarlo (lo que le llega al agente, en su historia). Lo escrito en «Otra cosa…»
 *  va tal cual, sin prefijo: lo que tiene que considerar (la skill que lo lee lo toma como una indicación). */
export const APROBAR = { enviar: 'aprobado: envíalo' } as const;
/** «Ahora no», de aprobar: no se contesta (no va a la tarea ni le llega al agente; la propuesta sigue pendiente): la espera
 *  sale de Táctica hasta mañana a primera hora, o hasta que la propuesta cambie (web/contestar.ts, `cli.paraDespues`). */
export const AHORA_NO = 'ahora-no';
/** Lo que se contesta a lo que pide hacer, cuando ya se hizo. */
export const HECHO = 'hecho: ya lo hice';

/** Las marcas con que sale lo que se le deja al agente, al principio de una línea [respuesta] de la tarea (las define el
 *  agente que escribe los avances): una nota para su próxima revisión, una para que se haga cargo ya (además, un mensaje
 *  para que la atienda), y cómo trabajar las de este tipo (va a su regla de oficio). */
export const MARCAS_AGENTE = { revision: 'instrucción', ya: 'prompt', meta: 'meta' } as const;

/** Lo que se le deja al agente desde la ventana (plegado): la nota para esta tarea y cuándo la atiende, y cómo trabajar
 *  las de este tipo. */
export interface ParaElAgente { cuando: 'revision' | 'ya'; nota: string; meta: string; abierto: boolean }

/** Las líneas que salen para el agente, con su marca: la nota (instrucción o prompt) y la meta. Vacías, nada. */
export function lineasAgente(p: ParaElAgente | undefined): string[] {
    if (!p) return [];
    return [p.nota.trim() ? `${MARCAS_AGENTE[p.cuando]}: ${p.nota.trim()}` : '', p.meta.trim() ? `${MARCAS_AGENTE.meta}: ${p.meta.trim()}` : ''].filter(Boolean);
}

/** A quién le llega, dicho con su «a»: el agente que la propuso, o (sin saberlo) el que escribe los avances. */
export const aQuien = (a: Contestable['agente']): string =>
    (a?.a ? `a ${a.a}${a.propuso ? ' (la propuso)' : a.general ? ' (escribe los avances)' : ''}` : 'al agente que escribe los avances');

/** El lugar de una decisión entre las que esperan, en el orden de la pestaña «decisiones». */
export interface EnCola { puesto: number; total: number }

/** Lo que va cambiando mientras está abierta: lo elegido en cada bloque, lo escrito, si se está mandando, un aviso. */
export interface EstadoContestar {
    elegidas: string[][];
    otras: string[];
    /** el campo de «Otra cosa…» que recibe el foco al abrir la ventana (su bloque), o -1: ninguno */
    abierta: number;
    enviando?: boolean;
    aviso?: { texto: string; tono: 'falla' | 'info' };
    /** de una decisión, abierta con las otras que esperan: cuál es y de cuántas (web/contestar.ts, `recorrer`) */
    cola?: EnCola;
    /** lo plegado, abierto */
    detalle?: boolean;
    /** de la ficha: lo del medio de la historia, desplegado */
    historia?: boolean;
    /** de una decisión, en una columna: la ficha de la tarea que detiene, desplegada */
    tarea?: boolean;
    /** una acción de la barra de la tarea, en curso: la barra espera */
    haciendo?: boolean;
    /** lo que se le deja al agente (de una tarea, si quien la abre sabe dejárselo: `Hacer.paraElAgente`) */
    agente?: ParaElAgente;
    /** de una decisión: lo que se dice de cómo la plantearon (`que`: una de FEEDBACK, o "") */
    feedback?: { que: string; texto: string };
    /** de una decisión: retirarla sin elegir (`que`: uno de RETIRO, o ""). Elegido uno, no va ninguna opción */
    retiro?: { que: string; texto: string };
    /** de una decisión, si la configuración dice a quién se le pide su entrada en el registro: a quién, cuándo conviene, y si se pide */
    registrar?: { a: string; ayuda: string; si: boolean };
    /** de una decisión: lo que se entrega de su material, y lo que se va corrigiendo (componentes/entregable.ts) */
    entregas?: Entrega[];
}

export const estadoInicial = (c: Contestable): EstadoContestar => ({
    elegidas: c.bloques.map(() => []), otras: c.bloques.map(() => ''),
    // sin opciones, el texto es la respuesta: el foco va a él
    abierta: c.bloques.findIndex(b => !b.opciones.length && b.otra), detalle: false,
    ...c.feedback ? { feedback: { que: '', texto: '' } } : {}, ...c.retirable ? { retiro: { que: '', texto: '' } } : {},
});

const texto = (v: unknown): string => typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v);
const corto = (d: string): string => {
    const id = d.replace(/^[a-z-]+:/, '').replace(/@[\w-]+$/, '');
    try { return decodeURIComponent(id).split('/').pop() ?? ''; } catch { return id.split('/').pop() ?? ''; }
};

/** «hace 3 d», «hace 12 min», de `desde` a `ahora`; vacío si no se sabe. */
export function haceCuanto(desde: string, ahora = Date.now()): string {
    if (!desde) return '';
    const t = Date.parse(desde.length === 10 ? `${desde}T00:00:00` : desde);
    if (Number.isNaN(t)) return '';
    const min = Math.max(0, Math.round((ahora - t) / 60000));
    if (min < 60) return `hace ${min} min`;
    if (min < 60 * 24) return `hace ${Math.round(min / 60)} h`;
    const d = Math.floor(min / 1440);
    return d < 14 ? `hace ${d} d` : `hace ${Math.floor(d / 7)} sem`;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** `2026-11-24` → «24-nov». */
const dia = (f: string): string => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(f);
    return m ? `${Number(m[3])}-${MESES[Number(m[2]) - 1]}` : f;
};
/** Los datos de una decisión, cada uno con su ícono: quién la plantea, dónde, desde cuándo, hasta cuándo y su urgencia. */
function datosDeDecision(de: string, tipo: string, repo: string, desde: string, vence: string, urgencia: string, ahora: number): Pieza[] {
    const falta = vence ? cuantoFalta(vence, ahora) : '';
    const paso = /^(hace|ayer)/.test(falta), cerca = falta === 'hoy' || falta === 'mañana';
    return [
        ...de ? [{ icono: I.agente, texto: de, ayuda: `la plantea ${tipo === 'hilo' ? 'el hilo' : 'el agente'} ${de}` }] : [],
        ...repo ? [{ icono: I.carpeta, texto: repo, ayuda: `en el repositorio ${repo}` }] : [],
        ...desde ? [{ texto: desde, ayuda: `te la planteó ${desde}` }] : [],
        ...vence ? [{ icono: I.fecha, texto: paso ? `venció ${falta}` : `vence ${cerca ? falta : dia(vence)}`, ...paso || cerca ? { tono: 'atencion' as const } : {},
            ayuda: `${paso ? 'venció' : 'vence'} el ${dia(vence)}${falta && !cerca ? ` (${falta})` : ''}; si vence, no se elige nada: vuelve a quien la planteó` }] : [],
        ...urgencia && urgencia !== 'baja' ? [{ icono: I.urgencia, texto: urgencia, ...urgencia === 'alta' ? { tono: 'atencion' as const } : {}, ayuda: `urgencia ${urgencia}` }] : [],
    ];
}
const linea = (...partes: (string | false | undefined)[]): string => partes.filter(Boolean).join(' · ');
/** quien pregunta, sin su tipo: `agente:biblioteca` → «biblioteca» */
const quien = (de: string): string => de.replace(/^(agente|hilo):/, '');

const CIERRE: Record<string, string> = { hecha: 'hecha', caduca: 'caducó', descartada: 'descartada' };

/** Cómo propone cerrarse una tarea: el `como` de su avance (`cerrar:hecha`), o (si declaró `pide=cerrar` en otra
 *  marca) lo que dice su texto: «como hecha», «como caduca», «como descartada». Vacío si no lo dice. */
export function comoCierre(e: JsonEspera): string {
    const c = texto(e.campos?.como);
    if (c) return c;
    return /\bcomo (hecha|caduca|descartada)\b/i.exec(texto(e.campos?.texto) || e.resumen)?.[1]?.toLowerCase() ?? '';
}

/** Lo que la ventana sumó a una tarea después de abrirla (web/contestar.ts, `completar`): la tarea entera, su proyecto y
 *  las otras del proyecto, o por qué no se pudo leer. Sin nada todavía, la ficha dice que la está leyendo. */
export const deTarea = (c: Record<string, unknown>): DeTarea => ({
    ...c.tarea ? { tarea: c.tarea as DeTarea['tarea'] } : {},
    ...c.proyecto_ficha ? { proyecto: c.proyecto_ficha as DeTarea['proyecto'] } : {},
    ...Array.isArray(c.otras) ? { otras: c.otras as DeTarea['otras'] } : {},
    ...c.tarea_falla ? { falla: texto(c.tarea_falla) } : {},
});

/** Una espera, como se contesta: lo de su clase, y lo de la forma común que toda decisión trae (lo que destraba, cuándo
 *  vence). */
export function contestable(e: JsonEspera, ahora = Date.now()): Contestable {
    const c = contestableDe(e, ahora);
    return { ...c, ...e.destraba ? { destraba: e.destraba } : {}, ...e.vence ? { vence: e.vence } : {} };
}

function contestableDe(e: JsonEspera, ahora: number): Contestable {
    const c = e.campos ?? {};
    const desde = haceCuanto(e.desde, ahora);
    const base = { direccion: e.direccion, titulo: e.titulo || e.direccion, detalle: [] as Contestable['detalle'], conversar: true };
    const hilo = e.enlaces.find(x => x.startsWith('hilo:'));

    if (e.clase.startsWith('avance:')) {
        const marca = e.clase.slice('avance:'.length);
        const como = comoCierre(e);
        // lo que propone, sin lo que declara el agente delante (la vía, el peso…): eso lo dice la ventana a su manera
        const d = declaradoDe(e);
        const via = formaDe(e, d);
        const propuesta = d.resto || e.resumen;
        const cierre: OpcionContestar[] = (marca === 'cerrar' || via === 'cerrar') && CIERRE[como] ? [{
            id: 'cerrar', texto: `Cerrarla: ${CIERRE[como]}`, verbo: 'cerrarla', efecto: `tarea ${como}`,
            nota: `queda ${CIERRE[como]}, como propone, y la propuesta deja de esperarte`,
        }] : [];
        // de decidir, las opciones que declara (lo que se contesta es su texto), sin nota: la misma bajo cada una era ruido; de
        // aprobar, enviar, o «ahora no» (que no contesta: la deja para después)
        const opciones: OpcionContestar[] = [...cierre,
            ...via === 'decidir' ? (d.opciones ?? []).map(o => ({ id: o.texto, texto: o.texto, recomendada: !!o.recomendada, verbo: 'contestar' })) : [],
            ...via === 'hacer' ? [{ id: HECHO, texto: 'Hecho', verbo: 'contestar', nota: 'le dices que ya lo hiciste: lo cierra o sigue con lo que venía' }] : [],
            ...via === 'aprobar' ? [
                { id: APROBAR.enviar, texto: 'Enviar', verbo: 'enviar', nota: 'lo apruebas: el agente lo manda como está' },
                { id: AHORA_NO, texto: 'Ahora no', verbo: 'posponer', icono: I.aplazar, nota: 'sale de táctica hasta mañana; la tarea y la propuesta quedan como están',
                    ayuda: 'ahora no: vuelve a táctica mañana a primera hora, o antes si el agente deja otra cosa. No le llega nada al agente' },
            ] : []];
        const ver = via === 'decidir' ? 'decide' : via === 'aprobar' ? 'aprueba lo que dejó hecho' : via === 'hacer' ? 'hazlo tú'
            : { pregunta: 'pregunta', cerrar: `propone cerrarla: ${CIERRE[como] ?? como}`, preparado: 'dejó preparado', choca: 'choca con otra' }[marca] ?? marca;
        const quien = texto(c.de) || texto(c.agente);
        const aprobar = via === 'aprobar';
        return {
            ...base, clase: 'tarea', marca: ver, resumen: propuesta || '(sin texto)',
            agente: { a: quien.replace(/^(agente|hilo):/, ''), propuso: !!quien },
            ayuda: linea(e.direccion, e.enlaces[0] ? corto(e.enlaces[0]) : '', typeof c.prioridad === 'number' && c.prioridad ? `P${c.prioridad}` : '',
                c.vence ? `vence el ${dia(texto(c.vence))}` : '', desde),
            ficha: fichaDeTarea(e, deTarea(c), ahora),
            barra: barraDeTarea(c.ficha_tarea as JsonPagina | undefined, fueraDeContestar(via, marca), d.dura),
            // el placeholder dice para qué es el campo, en pocas palabras (en la tarjeta de Táctica es todo lo que dice)
            bloques: [{ opciones, otra: aprobar ? {
                nombre: 'Otra cosa…', placeholder: 'considera esto…', verbo: 'contestar',
                nota: 'le llega tal cual en la historia de la tarea, como una indicación; la propuesta deja de esperarte',
            } : {
                nombre: opciones.length ? 'Otra cosa…' : 'tu respuesta',
                placeholder: via === 'decidir' ? 'otra respuesta' : marca === 'pregunta' ? 'lo que le contestas' : 'lo que le dices (sigue abierta)',
                nota: 'queda en la historia de la tarea y la propuesta deja de esperarte; el agente lo ve al volver a ella',
                verbo: 'contestar',
            } }],
        };
    }

    if (e.clase === 'pregunta' && Array.isArray(c.preguntas) && c.preguntas.length && c.pregunta) {
        const preguntas = c.preguntas as { pregunta: string; encabezado?: string; varias?: boolean; opciones?: { etiqueta: string; descripcion?: string }[] }[];
        const varias = preguntas.length > 1;
        return {
            ...base, clase: 'en-vivo', conversar: false,
            titulo: varias ? `«${texto(c.hilo)}» te pregunta ${preguntas.length} cosas` : preguntas[0].pregunta || e.titulo,
            ayuda: linea(`«${texto(c.hilo)}» espera tu respuesta`, desde),
            resumen: texto(c.pide) && texto(c.pide) !== preguntas[0].pregunta ? texto(c.pide) : '',
            ir: hilo ? { direccion: hilo, texto: 'ir al hilo' } : undefined,
            bloques: preguntas.map(q => ({
                enunciado: varias ? q.pregunta : undefined, encabezado: q.encabezado || undefined, varias: !!q.varias,
                opciones: (q.opciones ?? []).map(o => ({ id: o.etiqueta, texto: o.etiqueta, nota: o.descripcion || undefined, verbo: 'contestar' })),
                otra: { nombre: 'Otra respuesta…', placeholder: 'lo que le contestas', nota: 'le llega tal cual, como si la escribieras en su terminal', verbo: 'contestar' },
            })),
        };
    }

    if (e.clase === 'decide') {
        const de = quien(texto(c.de));
        const sec = (c.secciones ?? {}) as Record<string, string>;
        const opciones = (Array.isArray(c.opciones) ? c.opciones : []) as { id: string; texto: string; accion?: string; recomendada?: boolean; no_corre?: string;
            cambia?: string; irreversible?: boolean }[];
        const conTarea = !!(c.tarea as { direccion?: string } | undefined)?.direccion;
        const motivos = (Array.isArray(c.motivos) ? c.motivos : []) as { id: string; texto: string }[];
        const material = (Array.isArray(c.material) ? c.material : []) as { direccion: string; texto?: string }[];
        const porQue = texto(sec.por_que).trim();
        const urg = texto(c.urgencia);
        return {
            ...base, clase: 'decide',
            ayuda: linea(de ? `la plantea ${de}` : '', texto(c.repo), desde, c.vence ? `vence el ${dia(texto(c.vence))}` : '',
                urg && urg !== 'baja' ? `urgencia ${urg}` : ''),
            // con tarea, el contexto va antes que las opciones y la tarea al lado; una de antes, su ficha de siempre
            ...conTarea ? { resumen: declaradoDe(e).resto || e.resumen, ficha: fichaDeLaTarea(e, deTarea({ ...c, tarea: c.tarea_entera }), ahora),
                detalle: sec.detalle?.trim() ? [{ titulo: 'detalle', texto: sec.detalle.trim() }] : [] }
                : { resumen: '', ficha: fichaDePregunta(e, ahora) },
            datos: datosDeDecision(de, texto(c.de).split(':')[0], texto(c.repo), desde, texto(c.vence), urg, ahora),
            motivos: motivos.map(m => MOTIVO[m.id]?.texto ?? m.texto),
            suya: motivos.map(m => ({ icono: MOTIVO[m.id]?.icono ?? I.persona, texto: MOTIVO[m.id]?.corto ?? m.texto, ayuda: `es tuya porque ${MOTIVO[m.id]?.texto ?? m.texto}` })),
            material: material.map(m => ({ nombre: m.texto || (/^https?:/.test(m.direccion) ? m.direccion.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)
                : m.direccion.startsWith('archivo:') ? rutaCorta(m.direccion.slice('archivo:'.length)) : m.direccion), direccion: m.direccion })),
            ...c.sin_contexto ? { sinContexto: true, marca: 'llegó sin el contexto entero' } : {},
            feedback: (Array.isArray(c.feedback) ? c.feedback : []).map(texto),
            ...retirable(e) ? { retirable: true } : {},
            bloques: [{
                opciones: opciones.map(o => ({
                    id: o.id, texto: o.texto, recomendada: !!o.recomendada, verbo: 'contestar',
                    efecto: o.accion && !o.no_corre ? o.accion : undefined,
                    ...o.irreversible ? { irreversible: true } : {}, ...o.recomendada && conTarea && porQue ? { porque: porQue } : {},
                    // solo lo que distingue a cada una (a quién le avisa es igual para todas: lo dice la ayuda)
                    nota: linea(o.cambia, o.accion && !o.no_corre ? `corre ${o.accion}` : '', o.no_corre) || undefined,
                })),
                otra: { nombre: 'Otra cosa…', placeholder: 'otra respuesta', verbo: 'contestar',
                    nota: `ninguna de estas: le llega a ${de || 'quien preguntó'} lo que escribas, y no corre nada` },
            }],
        };
    }

    if (e.clase === 'permiso' || e.clase === 'pregunta') {
        const pide = texto(c.pide);
        return {
            ...base, clase: 'permiso', conversar: false,
            titulo: pide || e.titulo, ayuda: linea(`«${texto(c.hilo) || corto(hilo ?? e.direccion)}» espera en su turno`, e.maquina ? `en ${e.maquina}` : '', desde),
            resumen: '', bloques: [],
            nota: e.maquina
                ? `Es de un hilo de ${e.maquina}: lo que pide se ve y se contesta en su terminal.`
                : 'Un permiso de herramienta se da en la terminal del hilo: desde aquí no se contesta.',
            ir: hilo ? { direccion: hilo, texto: 'ir al hilo' } : undefined,
        };
    }

    // la forma común (lo que un módulo pidió hacer por su página, la ventana de un módulo que pide decidir, la de un módulo
    // que ya la trae): sus opciones con la recomendada y lo que hará cada una, y «Otra cosa…» si se contesta con texto
    if (e.contestable !== false && (e.opciones?.length || e.libre)) {
        return {
            ...base, clase: 'comun', ayuda: linea(e.clase, desde), resumen: e.resumen,
            bloques: [{
                opciones: (e.opciones ?? []).map(o => ({ id: o.id, texto: o.texto, nota: o.nota || undefined,
                    recomendada: o.id === e.recomendada, verbo: 'contestar' })),
                otra: e.libre ? { nombre: e.opciones?.length ? 'Otra cosa…' : 'tu respuesta', placeholder: 'lo que contestas',
                    verbo: 'contestar', nota: 'le llega tal cual a quien preguntó' } : null,
            }],
        };
    }

    // la de un módulo que no es una pregunta: se muestra y se abre donde vive
    return { ...base, clase: 'otra', ayuda: linea(e.clase, desde), resumen: e.resumen, bloques: [], nota: 'Se contesta donde vive: ábrela.',
        ir: { direccion: e.direccion, texto: 'abrirla' } };
}

/** El texto de un resumen o un detalle: párrafos con `código`, **negrita** y enlaces (componentes/en-linea.ts: un
 *  [texto](url) o una dirección suelta, en una pestaña nueva). */
export function parrafos(t: string): string {
    return parrafosEnLinea(t);
}

/** Si se va a retirar en vez de contestar: hay un motivo elegido. */
export const retira = (s: EstadoContestar): boolean => !!s.retiro?.que;

/** Lo elegido y lo escrito, ¿alcanzan para contestar? Cada bloque, con una opción o con texto. Con un motivo para no elegir,
 *  no: lo escrito sigue en su campo, pero no es la respuesta. */
export function listo(c: Contestable, s: EstadoContestar): boolean {
    return !retira(s) && c.bloques.length > 0 && c.bloques.every((b, i) => (s.elegidas[i]?.length ?? 0) > 0 || !!s.otras[i]?.trim());
}

/** ¿Hay algo que mandar? Lo contestado, o (de una tarea) solo lo que se le deja al agente, que también es una respuesta, o
 *  (de una decisión) solo cómo la plantearon, que no la contesta. */
export const hayQueMandar = (c: Contestable, s: EstadoContestar): boolean => (retira(s) ? !!motivoRetiro(s) : listo(c, s)) || lineasAgente(s.agente).length > 0 || hayFeedback(s);

/** El verbo del botón de abajo: el de lo elegido (si es uno solo), o «responder»; sin nada elegido y con algo para el
 *  agente, «dejárselo»; con un motivo para no elegir, «retirarla». */
export function verbo(c: Contestable, s: EstadoContestar): string {
    if (retira(s) && motivoRetiro(s)) return 'retirarla';
    if (!listo(c, s) && lineasAgente(s.agente).length) return 'dejárselo';
    if (!listo(c, s) && hayFeedback(s)) return 'decírselo';
    if (c.bloques.length === 1) {
        const b = c.bloques[0];
        if (escrita(b, 0, s) && b.otra) return b.otra.verbo;
        const o = b.opciones.find(x => s.elegidas[0]?.includes(x.id));
        if (o) return o.verbo;
        if (b.opciones.length === 1 && !b.otra) return b.opciones[0].verbo;
        return 'contestar';
    }
    return 'contestar';
}

/** Si lo escrito en «Otra cosa…» es la respuesta (o parte, en una de varias): hay texto y, en una de una sola, ninguna
 *  opción elegida. Elegir una opción no borra lo escrito: queda en su campo, sin su marca. */
const escrita = (b: BloqueContestar, i: number, s: EstadoContestar): boolean =>
    !retira(s) && !!s.otras[i]?.trim() && (!!b.varias || !s.elegidas[i]?.length);

const marca = (si: boolean): string => `<span class="contestar-marca">${circulo(si ? { figura: 'centro' } : { lleno: 0 })}</span>`;

function opcion(o: OpcionContestar, i: number, elegida: boolean, apagada: boolean): string {
    const nota = o.nota ? `<span class="contestar-nota">${o.efecto ? `<span class="i efecto" title="hace algo además de contestar">${I.accion}</span> ` : ''}${esc(o.nota)}</span>` : '';
    const rec = o.recomendada ? `<span class="i contestar-rec" title="recomendada por quien pregunta" role="img" aria-label="recomendada">${I.estrella}</span>` : '';
    const firme = o.irreversible ? `<span class="contestar-firme" title="elegirla es irreversible: antes de mandarla se te pregunta de nuevo"><span class="i">${I.irreversible}</span> no se deshace</span>` : '';
    const porque = o.porque ? `<span class="contestar-porque"><span class="i" title="por qué la recomienda">${I.razonamiento}</span><span>${enLinea(o.porque.replace(/\s+/g, ' '), false)}</span></span>` : '';
    const icono = o.icono ? `<span class="i contestar-icono">${o.icono}</span>` : '';
    return `<button type="button" class="contestar-op${elegida ? ' si' : ''}${o.recomendada ? ' rec' : ''}" data-bloque="${i}" data-op="${esc(o.id)}" aria-pressed="${elegida}"`
        + `${o.ayuda ? ` title="${esc(o.ayuda)}"` : ''}${apagada ? ' disabled' : ''}>${marca(elegida)}`
        + `<span class="contestar-txt"><span class="contestar-nombre"><span>${icono}${icono ? ' ' : ''}${enLinea(o.texto, false)}</span>${rec}${firme}</span>${nota}${porque}</span></button>`;
}

/** Si se contesta con una sola opción, de un clic (desde su fila en una tarjeta de Táctica): un solo bloque, de una sola.
 *  La pregunta en vivo con varias preguntas, o una de varias, se contesta en la ventana. */
export const unClic = (c: Contestable): boolean => c.bloques.length === 1 && !c.bloques[0].varias;

/** Si contestar con lo elegido no se deshace: también en la ventana se pregunta antes de mandarla. */
export const firme = (c: Contestable, s: EstadoContestar): boolean => {
    const id = listo(c, s) ? eleccion(c, s)[0]?.opciones[0] : undefined;
    return !!id && !!c.bloques[0].opciones.find(o => o.id === id)?.irreversible;
};

/** Lo que pregunta una opción apretada de un clic, sin la ventana (componentes/tactica.ts, la tarjeta de decisión): en la
 *  ventana se elige y después se manda, dos pasos (y solo lo irreversible pregunta además: `firme`); aquí es uno, así que lo
 *  que no se hace sin mirar pregunta antes: enviar lo que dejó hecho un agente (sale al
 *  mundo como está) y una opción de una decisión que corre algo o que no se deshace. Lo
 *  demás (una opción de decidir, cerrar una tarea como propone, «hecho») es contestar, y se deshace contestando de nuevo;
 *  «ahora no» no contesta, y se deshace con «volver a táctica»: no pregunta. */
export function deUnClic(c: Contestable, s: EstadoContestar): Confirmacion[] {
    const elegida = eleccion(c, s)[0]?.opciones[0];
    const o = c.bloques[0]?.opciones.find(x => x.id === elegida);
    if (!o) return [];
    if (c.clase === 'tarea' && o.id === APROBAR.enviar) {
        return [{ pregunta: '¿Lo envías como está?', boton: 'Enviar',
            detalle: `El agente lo manda tal cual («${c.titulo}»). Para que considere algo antes, escríbelo abajo.` }];
    }
    if ((o.efecto || o.irreversible) && c.clase === 'decide') {
        return [{ pregunta: `¿Responder «${o.texto}»?`, boton: 'Responder',
            detalle: [o.irreversible ? 'No se deshace.' : '', o.efecto ? `Además de contestar, corre «${o.efecto}».` : ''].filter(Boolean).join(' ') }];
    }
    return [];
}

/** «Otra cosa…»: un campo siempre abierto, en la fila que sigue a las opciones. Escribir en él lo elige; lo que pasa con lo
 *  escrito, en su globo. Sin opciones, el campo es la respuesta y su texto dice cuál. */
function otra(b: BloqueContestar, i: number, s: EstadoContestar): string {
    if (!b.otra) return '';
    const si = escrita(b, i, s);
    return `<label class="contestar-otra${si ? ' si' : ''}" data-bloque="${i}" title="${esc(b.otra.nota)}">${marca(si)}`
        + `<textarea class="contestar-campo" data-bloque="${i}" rows="1" aria-label="${esc(b.otra.nombre)}" placeholder="${esc(b.opciones.length ? b.otra.nombre : b.otra.placeholder)}"`
        + `${s.enviando ? ' disabled' : ''}>${esc(s.otras[i] ?? '')}</textarea></label>`;
}

/** Lo que pasó al mandar, justo encima del pie: ahí se ve sin importar hasta dónde se haya leído. */
const aviso = (s: EstadoContestar): string =>
    `<p class="contestar-aviso ${s.aviso?.tono ?? 'info'}" role="status"${s.aviso ? '' : ' hidden'}>${esc(s.aviso?.texto ?? '')}</p>`;

/** El pie (componentes/boton.ts, «la tecla en el pie»): conversarlo o ir al hilo a la izquierda; a la derecha, en celdas, el
 *  botón que hace lo elegido (⏎), pasar a la siguiente decisión sin contestar (s), si hay otra, y cancelar (⎋), al último. Junto al botón, «registrar», si se ofrece: va con la respuesta.
 *  Mientras se manda, el círculo que gira en el lugar de la tecla. */
function pie(c: Contestable, s: EstadoContestar): string {
    const izq = [
        c.conversar ? `<a data-contestar="conversar" title="abrir la instrucción con esto como contexto, para hablarlo con un agente"><span class="i">${I.instruccion}</span> conversarlo</a>` : '',
        c.ir ? `<a data-contestar="ir" data-valor="${esc(c.ir.direccion)}" title="${esc(c.ir.direccion)}"><span class="i">${I.adelante}</span> ${esc(c.ir.texto)}</a>` : '',
        s.registrar && c.bloques.length && !retira(s) ? alRegistro(s.registrar, !!s.enviando) : '',
    ].join('');
    const puede = hayQueMandar(c, s) && !s.enviando;
    const botones: Boton[] = c.bloques.length ? [{
        texto: verbo(c, s), datos: { contestar: 'hacer' }, tono: 'accion', tecla: '⏎',
        enCurso: s.enviando ? circulo({ mov: 'gira' }) : undefined, estado: puede || s.enviando ? undefined : 'deshabilitado',
    }] : [];
    // pasar a la siguiente sin contestar esta: solo si hay otra
    if (s.cola && s.cola.total > 1) botones.push({ texto: 'siguiente', simbolo: I.siguiente, tecla: 's', datos: { contestar: 'siguiente' }, tono: 'callado',
        ayuda: 'pasar a la siguiente sin contestar esta: sigue esperándote, con lo que escribiste', estado: s.enviando ? 'deshabilitado' : undefined });
    botones.push({ ...cancelar(c.bloques.length ? 'cancelar' : 'cerrar', null), datos: { contestar: 'cancelar' } });
    return pieBotones(botones, { izq, clase: 'contestar-pie' });
}

/** Si va en dos columnas: con la ficha de su tarea a la derecha. Una decisión de antes, sin tarea, no: lo suyo va en sus
 *  secciones. */
export const enDos = (c: Contestable): boolean => !!c.ficha && (c.clase !== 'decide' || !!c.ficha.tarea);

/** El cuerpo: lo que se pide (la marca y el resumen, lo plegado y los bloques de opciones; de una decisión, sus tres
 *  secciones) y, con ficha, ella a la derecha. */
export function cuerpo(c: Contestable, s: EstadoContestar): string {
    const pedido = c.clase === 'decide' ? deDecision(c, s) : loPedido(c, s);
    if (!c.ficha || !enDos(c)) return pedido;
    return `<div class="contestar-dos"><div class="contestar-pedido">${pedido}</div>${fichaHtml(c.ficha, { historia: !!s.historia })}</div>`;
}

/** La marca de su clase y el resumen. */
const elResumen = (c: Contestable): string => (!c.marca && !c.resumen ? '' : `<div class="contestar-resumen clase-${c.clase}">`
    + (c.marca ? `<span class="contestar-marca-clase">${esc(c.marca)}</span>` : '') + (c.resumen ? parrafos(c.resumen) : '') + '</div>');

/** Lo que se pliega, con la flecha que lo dice. */
const plegable = (clase: string, abierto: boolean, resumen: string, dentro: string): string =>
    `<details class="${clase}"${abierto ? ' open' : ''}><summary><span class="i abierto">${I.abierto}</span><span class="i plegado">${I.plegado}</span> ${resumen}</summary>${dentro}</details>`;

const elDetalle = (c: Contestable, s: EstadoContestar): string => (!c.detalle.length ? '' : plegable('contestar-detalle', !!s.detalle, esc(c.detalle.map(d => d.titulo).join(' · ')),
    c.detalle.map(d => `<div class="contestar-parte"><div class="contestar-parte-titulo">${esc(d.titulo)}</div>${parrafos(d.texto)}</div>`).join('')));

const lasOpciones = (c: Contestable, s: EstadoContestar): string => (c.nota ? `<p class="contestar-aviso info">${esc(c.nota)}</p>` : '')
    + c.bloques.map((b, i) => `<fieldset class="contestar-bloque" data-bloque="${i}">`
        + (b.encabezado || b.enunciado ? `<legend>${b.encabezado ? `<span class="contestar-encabezado">${esc(b.encabezado)}</span> ` : ''}`
            + `${b.enunciado ? `<span class="contestar-enunciado">${esc(b.enunciado)}</span>` : ''}`
            + `${b.varias ? '<span class="contestar-como"> · elige una o varias</span>' : ''}</legend>` : '')
        + b.opciones.map(o => opcion(o, i, !!s.elegidas[i]?.includes(o.id), !!s.enviando)).join('') + otra(b, i, s) + '</fieldset>').join('');

/** Lo que se pide: la marca y el resumen, lo plegado, los bloques de opciones y «para el agente». */
const loPedido = (c: Contestable, s: EstadoContestar): string =>
    [elResumen(c), elDetalle(c, s), lasOpciones(c, s), s.agente ? paraElAgente(c, s.agente, !!s.enviando) : ''].join('');

/** Una decisión de antes de que telar exigiera el contexto (sin tarea): lo que trae en su ficha (lo que lee Táctica), en el lugar
 *  de lo de ahora: el resumen, el detalle, el porqué en la recomendada (o plegado, si no hay una) y su archivo, para mirar. */
function deAntes(c: Contestable): Contestable {
    const f = c.ficha;
    if (!f || f.tarea) return c;
    const porque = f.juego.find(x => x.parrafo)?.parrafo ?? '';
    const enOpcion = !!porque && !!c.bloques[0]?.opciones.some(o => o.recomendada);
    const archivo = f.relacion.find(x => x.enlace?.direccion.startsWith('archivo:'))?.enlace;
    return {
        ...c, resumen: f.trata.texto, detalle: [...porque && !enOpcion ? [{ titulo: 'por qué', texto: porque }] : [], ...f.trata.partes],
        material: [...c.material ?? [], ...archivo ? [{ nombre: archivo.texto, direccion: archivo.direccion }] : []],
        bloques: c.bloques.map(b => ({ ...b, opciones: b.opciones.map(o => (enOpcion && o.recomendada ? { ...o, porque } : o)) })),
    };
}

/** Una decisión: qué se decide, lo que se entrega (si hay), las opciones y lo que no es elegir, cada una en su sección. Si ya no espera
 *  (sin bloques), la última no va: no hay nada que mandar. */
function deDecision(c0: Contestable, s: EstadoContestar): string {
    const c = deAntes(c0);
    const seccion = (clase: string, nombre: string, dentro: string) => `<section class="contestar-seccion ${clase}" aria-label="${nombre}">${dentro}</section>`;
    const entrega = entregables(s.entregas, !!s.enviando || !c.bloques.length);
    const resto = !c.bloques.length ? '' : (s.retiro && c.retirable ? sinElegir(s.retiro, !!s.enviando) : '') + (s.feedback && c.feedback ? comoLaPlanteo(c.feedback, s.feedback, !!s.enviando) : '');
    return seccion('contestar-que', 'qué se decide', [fila('contestar-datos', piezas(c.datos)), elResumen(c), fila('contestar-mira', piezas(c.suya) + loQueMira(c)), elDetalle(c, s), laTarea(c, s)].join(''))
        + (entrega ? seccion('contestar-entregas', 'lo que se entrega', entrega) : '')
        + seccion('contestar-opciones', 'las opciones', lasOpciones(c, s))
        + (resto ? seccion('contestar-resto', 'sin elegir, y cómo te la planteó', resto) : '');
}

/** Datos o etiquetas, cada uno con su ícono y su globo, y la fila en que van. */
const piezas = (xs: readonly Pieza[] | undefined): string => (xs ?? []).map(x => pieza(x, 'contestar-dato')).join('');
const fila = (clase: string, dentro: string): string => (dentro ? `<div class="contestar-fila ${clase}">${dentro}</div>` : '');

/** La tarea que detiene la decisión, en una ventana angosta (en una ancha es la columna de la derecha, y esta no se ve): una
 *  línea que la abre; su ficha (de qué se trata, cómo se llegó aquí…), plegada. */
function laTarea(c: Contestable, s: EstadoContestar): string {
    const { tarea, ...ficha } = c.ficha ?? {} as Ficha;
    if (!tarea) return '';
    return plegable('contestar-tarea-linea', !!s.tarea, `<a class="contestar-enlace" data-contestar="ir" data-valor="${esc(tarea.direccion)}" title="${esc(`la tarea que espera esta decisión: abrirla (${tarea.direccion})`)}">${esc(tarea.texto)}</a>`,
        fichaHtml(ficha, { historia: !!s.historia }));
}

/** De una decisión, el material para mirar: en la fila de por qué es suya, con el color de lo que se abre. */
const loQueMira = (c: Contestable): string => (c.material ?? []).map(m => `<span class="contestar-dato"><span class="i" title="para mirar antes de decidir">${I.documento}</span>${/^https?:/.test(m.direccion)
    ? `<a class="contestar-enlace" href="${esc(m.direccion)}" target="_blank" rel="noopener" title="${esc(m.direccion)}">${esc(m.nombre)}</a>`
    : `<a class="contestar-enlace" data-contestar="ir" data-valor="${esc(m.direccion)}" title="${esc(m.direccion)}">${esc(m.nombre)}</a>`}</span>`).join('');

/** «registrar», junto a «contestar»: con la respuesta sale un pedido a quien lleva el registro, para que cree su entrada.
 *  Cuándo conviene lo dice la configuración, en su globo. */
const alRegistro = (r: NonNullable<EstadoContestar['registrar']>, enviando: boolean): string =>
    `<span class="contestar-registrar${enviando ? ' enviando' : ''}">${siNo({ si: r.si, texto: 'registrar', datos: { registrar: '1' },
        ayuda: `con tu respuesta sale un pedido a ${r.a}, para que cree su entrada en el registro${r.ayuda ? `.\n${r.ayuda}` : ''}` })}</span>`;

/** Una fila de las que no son elegir: su rótulo (lo que pasa, en el globo), las que se eligen, cada una con su círculo, y el
 *  campo de la elegida. */
function filaDeResto(clase: string, dato: string, icono: string, rotulo: string, ayuda: string, xs: readonly { que: string; nombre: string; placeholder?: string }[],
    elegida: { que: string; texto: string }, enviando: boolean, fin = ''): string {
    const x = xs.find(y => y.que === elegida.que);
    return `<div class="contestar-resto-fila ${clase}"><span class="contestar-rotulo" title="${esc(ayuda)}"><span class="i">${icono}</span> ${esc(rotulo)}</span>`
        + `<div class="contestar-cuandos" role="group" aria-label="${esc(rotulo)}">${xs.map(y => `<button type="button" class="contestar-cuando${x === y ? ' si' : ''}" data-${dato}="${y.que}" aria-pressed="${x === y}"${enviando ? ' disabled' : ''}>`
            + `${circulo(x === y ? { figura: 'centro' } : { lleno: 0 })} ${esc(y.nombre)}</button>`).join('')}</div>`
        + (x?.placeholder ? `<textarea class="contestar-agente-campo contestar-${dato}-campo" rows="1" placeholder="${esc(x.placeholder)}"${enviando ? ' disabled' : ''}>${esc(elegida.texto)}</textarea>` : '')
        + `${fin}</div>`;
}

/** Retirarla sin elegir ninguna: por qué (RETIRO); con «otro motivo», su campo. */
const sinElegir = (r: NonNullable<EstadoContestar['retiro']>, enviando: boolean): string => filaDeResto('contestar-retiro', 'retiro', I.descartar, 'sin elegir',
    'por qué no hace falta elegir: se retira a tu nombre, queda en la historia de la tarea y se le avisa a quien la planteó, sin despertarlo', RETIRO, r, enviando);

/** Cómo se la plantearon: lo que la persona le dice a quien la planteó (FEEDBACK); con una elegida, su campo. No contesta la
 *  decisión: sale con la respuesta, o solo. Lo que ya se dijo, debajo. */
const comoLaPlanteo = (dicho: readonly string[], f: NonNullable<EstadoContestar['feedback']>, enviando: boolean): string => filaDeResto('contestar-feedback', 'feedback',
    I.conversacion, 'cómo te la planteó', 'queda en la decisión y en los criterios que lee cada agente desde su próxima sesión; no la contesta', FEEDBACK, f, enviando,
    dicho.length ? `<p class="contestar-nota">ya le dijiste: ${esc(dicho.join(' · '))}</p>` : '');

/** «para el agente», plegado: la nota para esta tarea (para la próxima revisión o «hazte cargo ya») y cómo trabajar las
 *  de este tipo, opcionales; a quién le llegan y cómo salen. */
function paraElAgente(c: Contestable, p: ParaElAgente, enviando: boolean): string {
    const cuando = (k: ParaElAgente['cuando'], nombre: string, ayuda: string) =>
        `<button type="button" class="contestar-cuando${p.cuando === k ? ' si' : ''}" data-agente-cuando="${k}" aria-pressed="${p.cuando === k}" title="${esc(ayuda)}"${enviando ? ' disabled' : ''}>`
        + `${circulo(p.cuando === k ? { figura: 'centro' } : { lleno: 0 })} ${esc(nombre)}</button>`;
    const campo = (k: 'nota' | 'meta', placeholder: string) =>
        `<textarea class="contestar-agente-campo" data-agente="${k}" rows="2" placeholder="${esc(placeholder)}"${enviando ? ' disabled' : ''}>${esc(p[k])}</textarea>`;
    const hay = [p.nota, p.meta].filter(x => x.trim()).length;
    return `<details class="contestar-agente"${p.abierto ? ' open' : ''}><summary><span class="i abierto">${I.abierto}</span><span class="i plegado">${I.plegado}</span> `
        + `para el agente${hay ? ` · ${hay === 1 ? '1 nota' : `${hay} notas`}` : ''}</summary>`
        + `<p class="contestar-nota contestar-a">llega ${esc(aQuien(c.agente))}, con la dirección de la tarea</p>`
        + '<div class="contestar-parte"><div class="contestar-parte-titulo">nota para esta tarea</div>'
        + `<div class="contestar-cuandos">${cuando('revision', 'para la próxima revisión', `queda en la tarea como «${MARCAS_AGENTE.revision}: …»: la lee el agente la próxima vez que la revise`)}`
        + `${cuando('ya', 'hazte cargo ya', `queda en la tarea como «${MARCAS_AGENTE.ya}: …» y le llega un mensaje para que la atienda ahora, con lo que decidiste`)}</div>`
        + campo('nota', 'qué hay que hacer para cumplirla')
        + '</div><div class="contestar-parte"><div class="contestar-parte-titulo">cómo trabajar esto</div>'
        + campo('meta', 'cómo se preparó, qué faltó en el resumen: para que las de este tipo lleguen mejor')
        + `<p class="contestar-nota">va a su oficio, no solo a esta tarea: queda como «${MARCAS_AGENTE.meta}: …»</p></div></details>`;
}

/** La barra de una tarea, en el encabezado: la estrella y compartir delante del título (`iconos`), y lo demás al final
 *  (`herramientas`), con los íconos, los colores y los globos de su ficha en la vista tareas. Un clic lleva
 *  `data-contestar="tarea"` y el número de la acción en su ficha; mientras una corre, la barra espera. */
export function barraHtml(c: Contestable, s: EstadoContestar): Pick<PropsVentana, 'iconos' | 'herramientas'> {
    if (!c.barra) return {};
    const titulo = c.barra.titulo.map(x => iconoDeTitulo(x, 'data-contestar="tarea"')).join('');
    const iconos = c.barra.iconos.map(x => accionDePantalla({ accion: 'tarea', valor: String(x.k), icono: x.icono, tono: x.tono, ayuda: x.ayuda }, 'contestar')).join('');
    const espera = s.haciendo ? ' haciendo' : '';
    return {
        ...titulo ? { iconos: `<span class="contestar-iconos${espera}">${titulo}</span>` } : {},
        ...iconos ? { herramientas: `<span class="contestar-barra${espera}">${iconos}${s.haciendo ? `<span class="contestar-haciendo">${circulo({ mov: 'gira' })}</span>` : ''}</span>` } : {},
    };
}

/** Dónde va, entre las que esperan: «3 de 8», al final de la cabecera, con su explicación en el globo. */
const lugarEnCola = ({ puesto, total }: EnCola): string => `<span class="contestar-cola" title="${total === 1 ? 'la única decisión que te espera'
    : `la ${puesto} de las ${total} decisiones que te esperan, en el orden de la pestaña «decisiones»; al resolverla se abre la siguiente`}">${puesto} de ${total}</span>`;

/** Las props de la ventana (`ventana()`), en un estado. */
export function propsContestar(c: Contestable, s: EstadoContestar = estadoInicial(c)): PropsVentana {
    // de una decisión, su línea de datos va en la primera sección, cada uno con su ícono
    return { lugar: 'centrada', titulo: c.titulo, ...c.clase === 'decide' ? {} : { ayuda: c.ayuda }, ...barraHtml(c, s),
        ...s.cola ? { herramientas: lugarEnCola(s.cola) } : {}, cuerpo: cuerpo(c, s), pie: aviso(s) + pie(c, s),
        clase: `contestar contestar-${c.clase}${enDos(c) ? ' con-ficha' : ''}${s.enviando ? ' enviando' : ''}` };
}

/** La ventana entera, en un estado: lo que va dentro del `<dialog>`. */
export const ventanaContestar = (c: Contestable, s: EstadoContestar = estadoInicial(c)): string => ventana(propsContestar(c, s));

/** Lo que se manda, de lo elegido: por bloque, las opciones elegidas y lo escrito. En una de una sola va lo que tiene la marca:
 *  la opción elegida o, sin ninguna, lo escrito. */
export function eleccion(c: Contestable, s: EstadoContestar): { opciones: string[]; texto: string }[] {
    return c.bloques.map((b, i) => {
        const escrito = (s.otras[i] ?? '').trim();
        const elegidas = s.elegidas[i] ?? [];
        return b.varias ? { opciones: elegidas, texto: escrito } : elegidas.length ? { opciones: elegidas.slice(0, 1), texto: '' } : { opciones: [], texto: escrito };
    });
}
