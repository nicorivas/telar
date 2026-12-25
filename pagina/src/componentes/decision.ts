// La decisión: lo que la persona tiene que decidir, venga de donde venga (la propuesta de una tarea, la pregunta de un
// módulo, una concesión, la ventana de un módulo, la pregunta en vivo de un hilo), en una sola forma
// (docs/contratos.md, «telar esperas --json»; docs/propuestas/primitivas-revision.md, paso 1) y contestada con un solo
// verbo (`contestar`). Una tarjeta de decisión (componentes/tarjeta.ts, la que lleva `filas`):
//
//   ┌──────────────────────────────────────────────────────────────────────────────────────────────┐
//   │ ● la pregunta, entera                                                            ✎  ↗       │
//   │   el contexto, en unas líneas                                                               │
//   │   ➜ destraba: qué sigue cuando contestas   ◷ le quedan 2 d   de quién   hace 3 h            │
//   ├──────────────────────────────────────────────────────────────────────────────────────────────┤
//   │ ○ una opción, entera                       ★ recomendada                         contestar  │
//   │ ○ otra opción                                                                    contestar  │
//   │ ✎ [otra respuesta…]                                                                  ⧉  ➤  │
//   └──────────────────────────────────────────────────────────────────────────────────────────────┘
//
// Lo que ofrece cada fila sale de lo que ofrece la ventana «Contestar» (componentes/contestar.ts, `contestable`): las
// opciones, con la recomendada marcada; la de otra respuesta, si se contesta también con texto; y si no se contesta aquí
// (un permiso de herramienta), ir a donde se contesta. Arriba a la derecha, conversarlo con quien preguntó (✎: la
// instrucción, con la decisión como contexto) y abrirla donde vive (↗).
//
// No sabe dónde está: cada vista le dice qué corre un clic en cada parte (`AccionesDecision`; de fábrica, las
// `decision-…`) y le suma lo suyo (Táctica: el peso, por qué está donde está, lo que dejó hecho). La usa Táctica para lo
// que espera a la persona (componentes/tactica.ts, `tarjetaDecision`); su página en /componentes, «decisión».

import type { JsonEspera } from '../cli';
import { I } from '../web/iconos';
import { DESTRUYE } from './boton';
import { contestable, haceCuanto, unClic, type Contestable } from './contestar';
import type { Accion, Pieza } from './item';
import { tarjeta, type FilaTarjeta, type Tarjeta } from './tarjeta';

/** Lo que corre un clic en cada parte de una decisión (`data-accion`): cada vista pone las suyas. */
export interface AccionesDecision {
    /** una opción que se contesta de un clic; su valor, `[dirección, id]` */
    responder: string;
    /** una opción que no se contesta de un clic (una de varias): la abre en «Contestar» con ella elegida */
    opcion: string;
    /** abrir en «Contestar» con el campo de otra respuesta abierto (y lo escrito) */
    otra: string;
    /** mandar lo escrito en el campo de otra respuesta (⏎) */
    escrito: string;
    /** abrirla en «Contestar», con todo a la vista */
    contestar: string;
    /** abrir una dirección donde vive */
    ver: string;
    /** conversarla con quien preguntó; sin ella, no se ofrece */
    conversar?: string;
}

/** Las de fábrica: las de una decisión puesta en cualquier vista que no tiene las suyas. */
export const ACCIONES_DECISION: AccionesDecision = {
    responder: 'decision-responder', opcion: 'decision-opcion', otra: 'decision-otra', escrito: 'decision-escrito',
    contestar: 'decision-contestar', ver: 'decision-ver', conversar: 'decision-conversar',
};

/** La fila de otra respuesta (su campo): así la marca el envío mientras se manda lo escrito. */
export const CAMPO = '\u0000escrita';

const conMayuscula = (t: string): string => t.replace(/^([¿¡«"]*)(\p{Ll})/u, (_, a: string, b: string) => a + b.toUpperCase());

/** Lo escrito y no mandado en el campo de otra respuesta (web/tarjeta-campo.ts), y si se guarda además (lo de verdad). */
export interface Escrito {
    escrito?: (direccion: string) => string | undefined;
    guardar?: boolean;
}

/** Las filas de una decisión, de lo que ofrece «Contestar»: una por opción de su primer bloque, entera, con lo que hará,
 *  la recomendada marcada y su verbo (en el de peligro lo que quita); un clic contesta (`responder`) o, si no se contesta
 *  de un clic (una de varias), la abre en «Contestar» con ella elegida (`opcion`). Al final, la de otra respuesta: un
 *  campo para escribirla ahí (⏎ la manda: `escrito`), con lo escrito y un ícono que la abre en «Contestar» con su campo
 *  abierto (`otra`); sin campo, ir donde se contesta (un permiso, en su hilo) o abrirla en «Contestar». Varias preguntas
 *  (la en vivo), una sola fila: a «Contestar». */
export function filasDecision(c: Contestable, direccion: string, a: AccionesDecision = ACCIONES_DECISION, o: Escrito = {}): FilaTarjeta[] {
    const ventana = (texto: string, nota: string): FilaTarjeta => ({ texto, nota, verbo: 'abrir', icono: I.escribir, accion: a.contestar, valor: direccion,
        ayuda: 'abrirla en «Contestar», con todo a la vista' });
    if (c.bloques.length > 1) return [ventana(`Contestar las ${c.bloques.length} preguntas`, 'una por una, en «Contestar»')];
    const b = c.bloques[0];
    const deUna = unClic(c);
    const filas: FilaTarjeta[] = (b?.opciones ?? []).filter(x => x.id).map(x => ({
        id: x.id, texto: x.texto, nota: x.nota, recomendada: x.recomendada, ...x.irreversible ? { irreversible: true } : {}, verbo: deUna ? x.verbo : 'elegir', ...x.icono ? { icono: x.icono } : {},
        peligro: DESTRUYE.test(x.verbo), accion: deUna ? a.responder : a.opcion, valor: JSON.stringify([direccion, x.id]),
        ayuda: deUna ? `${x.verbo}: «${x.texto}», con este clic` : 'elegirla en «Contestar» (ahí se eligen una o varias)',
    }));
    if (b?.otra) {
        // solo el placeholder: lo que hará lo dice «Contestar» (aquí, debajo del campo, era ruido)
        filas.push({ id: CAMPO, texto: b.otra.placeholder, verbo: b.otra.verbo, icono: I.escribir, accion: a.escrito, valor: direccion,
            ayuda: `${b.otra.verbo} (⏎; ⇧⏎, una línea nueva)`,
            campo: { llave: direccion, escrito: o.escrito?.(direccion), guardar: o.guardar,
                abrir: { accion: a.otra, valor: direccion, ayuda: 'abrirla en «Contestar», con todo a la vista (y lo escrito)' } } });
    } else if (c.ir) {
        filas.push({ texto: conMayuscula(c.ir.texto), nota: c.nota, verbo: 'ir', icono: I.adelante, accion: a.ver, valor: c.ir.direccion, ayuda: c.ir.direccion });
    } else filas.push(ventana('Verla en «Contestar»', c.nota ?? ''));
    return filas;
}

const HORA = 3600_000, DIA = 24 * HORA;

/** Cuánto le queda a una decisión, de su `vence` (una fecha: hasta el fin de ese día; o fecha y hora) a `ahora`: «le
 *  quedan 3 d», «vence mañana», «vence hoy» (a las 18:00, si dice la hora), «le quedan 40 min», «venció hace 2 d». Lo que
 *  apura, en el color de su alerta. Sin `vence` (o ilegible), nada. */
export function queda(vence: string | undefined, ahora = Date.now()): Pieza | undefined {
    if (!vence) return undefined;
    const soloDia = /^\d{4}-\d{2}-\d{2}$/.test(vence);
    const t = Date.parse(soloDia ? `${vence}T23:59:59` : vence);
    if (Number.isNaN(t)) return undefined;
    const ayuda = `vence: ${vence.replace('T', ' ').slice(0, 16)}`;
    const falta = t - ahora;
    const pieza = (texto: string, tono?: Pieza['tono']): Pieza => ({ icono: I.reloj, texto, ...tono ? { tono } : {}, ayuda });
    if (falta < 0) {
        const pasado = -falta;
        return pieza(`venció hace ${pasado < HORA ? `${Math.max(1, Math.round(pasado / 60000))} min` : pasado < DIA ? `${Math.round(pasado / HORA)} h` : `${Math.floor(pasado / DIA)} d`}`, 'peligro');
    }
    if (!soloDia && falta < HORA) return pieza(`le quedan ${Math.max(1, Math.round(falta / 60000))} min`, 'peligro');
    const hoy = new Date(ahora), dia = new Date(t);
    const mismoDia = (x: Date, y: Date) => x.toDateString() === y.toDateString();
    const hora = soloDia ? '' : ` a las ${String(dia.getHours()).padStart(2, '0')}:${String(dia.getMinutes()).padStart(2, '0')}`;
    if (mismoDia(hoy, dia)) return pieza(`vence hoy${hora}`, 'atencion');
    if (mismoDia(new Date(ahora + DIA), dia)) return pieza(`vence mañana${hora}`, 'atencion');
    // los días que faltan, de calendario (del martes al viernes, 3), no de 24 horas
    const medianoche = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const d = Math.round((medianoche(dia) - medianoche(hoy)) / DIA);
    return pieza(d < 14 ? `le quedan ${d} d` : `le quedan ${Math.floor(d / 7)} sem`);
}

/** Lo que destraba contestarla, en el pie: «➜ destraba: …», entero al pasar el mouse. */
export const destraba = (texto: string | undefined): Pieza | undefined =>
    texto ? { icono: I.adelante, texto: `destraba: ${texto}`, ayuda: `al contestarla: ${texto}` } : undefined;

/** Quién pregunta: el agente o el hilo que la dejó, sin su tipo («boletin», «Vitrina»); "" si no se sabe. */
export function quienPregunta(e: JsonEspera): string {
    const c = e.campos ?? {};
    const de = [c.de, c.agente, c.hilo].find(x => typeof x === 'string' && x) as string | undefined;
    if (de) return de.replace(/^(agente|hilo):/, '').replace(/@[\w-]+$/, '');
    const hilo = e.enlaces.find(x => x.startsWith('hilo:'));
    return hilo ? hilo.slice('hilo:'.length).replace(/@[\w-]+$/, '') : '';
}

/** Conversarla con quien preguntó: la instrucción, con la decisión como contexto. Solo si se conversa (no un permiso ni
 *  la pregunta en vivo, que se contestan en su hilo) y la vista lo atiende. */
export function accionConversar(c: Contestable, direccion: string, quien: string, a: AccionesDecision = ACCIONES_DECISION): Accion | undefined {
    return c.conversar && a.conversar ? { accion: a.conversar, datos: { valor: direccion }, icono: I.instruccion, tono: 'agente',
        ayuda: `conversarla${quien ? ` con ${quien}` : ''} antes de decidir: la instrucción, con esta decisión como contexto` } : undefined;
}

/** Una decisión ya armada, como la dibuja su tarjeta: lo que la vista pone (la tarjeta: su inicio, su título, su cuerpo,
 *  sus datos, sus acciones, su «leer más»…) y lo de toda decisión, que va siempre en el mismo lugar: lo que destraba y
 *  cuánto le queda (al final del pie), conversarla y abrirla (al final de las acciones), y las filas para contestarla
 *  (con la que se está mandando y lo que no salió). */
export interface VistaDecision extends Omit<Tarjeta, 'filas' | 'avisoFilas'> {
    filas: FilaTarjeta[];
    destraba?: string;
    vence?: string;
    ahora?: number;
    conversar?: Accion;
    /** abrirla donde vive, o lo que trata */
    ver?: Accion;
    /** la fila que se está mandando (`id` de la opción, o `CAMPO`), y lo que no salió */
    enviando?: string;
    falla?: string;
}

export function tarjetaDeDecision(v: VistaDecision): string {
    const { filas, destraba: d, vence, ahora, conversar, ver, enviando, falla, ...t } = v;
    return tarjeta({
        holgada: true, ...t,
        datos: [...t.datos ?? [], ...[destraba(d), queda(vence, ahora)].filter((x): x is Pieza => !!x)],
        acciones: [...t.acciones ?? [], ...conversar ? [conversar] : [], ...ver ? [ver] : []],
        filas: filas.map(f => ({ ...f, enCurso: enviando !== undefined && f.id === enviando, apagada: enviando !== undefined })),
        ...falla ? { avisoFilas: { tono: 'falla' as const, texto: `No se hizo: ${falla}` } } : {},
    });
}

/** Abrirla donde vive o, si trata de otra cosa (una tarea, un proyecto, un hilo: su `sobre`), abrir eso. */
export function accionVer(e: JsonEspera, a: AccionesDecision = ACCIONES_DECISION): Accion {
    const sobre = e.sobre && e.sobre !== e.direccion ? e.sobre : '';
    return { accion: a.ver, datos: { valor: sobre || e.direccion }, icono: I.ver, ayuda: sobre ? `abrir de qué trata: ${sobre}` : 'abrirla donde vive' };
}

/** La pregunta de una decisión y su contexto. De una tarea, lo que el agente dice que falta («· falta: ¿aceptamos el
 *  12%?») es la pregunta, y lo de antes (sin la fecha del principio) el contexto; sin «falta:», el título de la tarea y su
 *  propuesta. De lo demás, su título y su resumen (si no es lo mismo). */
export function preguntaDe(e: JsonEspera, c: Contestable = contestable(e)): { pregunta: string; contexto?: string } {
    const resumen = (c.resumen ?? '').replace(/\s+/g, ' ').trim();
    if (c.clase === 'tarea') {
        const i = resumen.toLowerCase().lastIndexOf('falta:');
        if (i >= 0) {
            const antes = resumen.slice(0, i).replace(/^\d{1,2}-[a-zé]{3,5}\.?(?: \d{1,2}:\d{2})?:\s*/i, '').replace(/[\s·.;]+$/, '');
            return { pregunta: conMayuscula(resumen.slice(i + 'falta:'.length).trim()) || c.titulo, contexto: antes ? conMayuscula(antes) : undefined };
        }
    }
    return { pregunta: c.titulo, contexto: c.resumen && c.resumen !== c.titulo ? c.resumen : undefined };
}

/** Una decisión en cualquier vista, de su espera: la pregunta, el contexto, quién pregunta y desde cuándo, y lo de toda
 *  decisión (`tarjetaDeDecision`). La vista dice qué corre cada clic (`acciones`) y puede sumarle lo suyo (`extra`). */
export interface OpcionesDecision extends Escrito {
    acciones?: AccionesDecision;
    ahora?: number;
    extra?: Partial<VistaDecision>;
    enviando?: string;
    falla?: string;
    /** lo que ofrece «Contestar», si la vista ya lo armó (con lo que se le sumó al abrirla) */
    contestable?: Contestable;
}

export function decision(e: JsonEspera, o: OpcionesDecision = {}): string {
    const a = o.acciones ?? ACCIONES_DECISION;
    const ahora = o.ahora ?? Date.now();
    const c = o.contestable ?? contestable(e, ahora);
    const quien = quienPregunta(e);
    const desde = haceCuanto(e.desde, ahora);
    const { pregunta, contexto } = preguntaDe(e, c);
    return tarjetaDeDecision({
        titulo: pregunta, cuerpo: contexto,
        datos: [...quien ? [{ texto: e.clase === 'decide' ? `la plantea ${quien}` : `pregunta ${quien}`, ayuda: `quien la dejó: ${quien}` }] : [],
            ...desde ? [{ texto: desde }] : []],
        filas: filasDecision(c, e.direccion, a, o),
        destraba: e.destraba, vence: e.vence, ahora,
        conversar: accionConversar(c, e.direccion, quien, a), ver: accionVer(e, a),
        enviando: o.enviando, falla: o.falla,
        ...o.extra,
    });
}
