// El campo editable (/componentes#campo-editable; docs/propuestas/campos-editables.md): un valor de un objeto
// (el estado, el responsable, el plazo de un proyecto) que se cambia donde se ve, en dos formas y con un solo editor.
//
//   detalle (una fila «etiqueta · valor», como los datos del detalle de un proyecto)
//     estado       ◐ en curso                                   ⌄     ← al pasar el mouse o con el foco
//     responsable  Ana                                          ⌄
//     plazo        vie 4 dic · en 8d                            ⌄
//     horas        12 h                                         ✎     ← se escribe aquí mismo
//     cliente      Alero                                        🔒    ← solo lectura: dice por qué
//
//   tabla (la celda de esa columna en la fila)
//     ◐  faro        en curso   Ana     4 dic   12 h   ⋯
//                    ‾‾‾‾‾‾‾‾                         ← la celda elegida (← →), ⏎ abre el mismo editor junto a ella
//
// Lo que se cambia lo declara el tipo de objeto, no cada pantalla (`Campo`: su tipo, sus valores, si se puede dejar
// vacío y por qué no se puede cambiar). El editor sale del tipo: una lista cerrada o una persona, el menú de la casa
// (ui.menu, filas item() con su ícono y su color, la que rige con ✓); una fecha, el mismo menú con las rápidas y lo
// escrito leído como fecha; un texto o un número, aquí mismo. Al elegir se guarda al tiro: el campo dice cómo va
// (guardando, guardado, no se guardó y por qué) y por unos segundos se puede deshacer.
//
// Este archivo no toca el DOM ni escribe nada: arma el HTML, lee lo escrito y mueve la celda elegida (lo prueba
// pruebas/campos.mjs, en Node). Lo de la página (abrir el editor, guardar en telar, deshacer, las teclas) está en
// web/campos.ts; en el catálogo, con iniciativas inventadas y guardar de mentira, en catalogo-campos.ts.
// Cómo se ve: media/css/campo.css, sobre los tokens --campo-… (tokens.css).

import { esc } from '../estilo';
import { I } from '../web/iconos';
import { circulo } from './circulo';
import { item, type Pieza, type Tono } from './item';
import { CLAVE_PRIORIDAD, NINGUNA, nivelDe } from './prioridad';
import { CLASES_ESTADO, ESTADO_INICIATIVA, prioridad, type ClaseEstado } from './senales';

// ── la declaración ──

export type TipoCampo = 'lista' | 'persona' | 'fecha' | 'texto' | 'numero';

/** Un valor posible de una lista cerrada (o una persona): lo que se escribe, lo que se lee y cómo se ve. */
export interface OpcionCampo {
    /** lo que queda escrito en el archivo */
    valor: string;
    /** lo que se lee (sin esto, el valor) */
    nombre?: string;
    /** su señal: un círculo (el estado de una iniciativa) o un ícono, con su color */
    senal?: Pieza;
    /** otras maneras de escribirlo que se leen como este («activo» es «en curso»); al guardar se escribe `valor` */
    sinonimos?: string[];
    /** una línea que lo explica, en el menú */
    ayuda?: string;
    /** por qué no se puede elegir en este objeto: se ve apagado, con esto en vez de su línea */
    apagado?: string;
}

/** Un campo que se puede cambiar: lo declara el tipo de objeto (docs/propuestas/campos-editables.md, «La declaración»). */
export interface Campo {
    /** la clave en el frontmatter: `estado`, `responsable`, `plazo` */
    clave: string;
    /** su etiqueta, en minúscula: «estado» */
    nombre: string;
    /** en qué se busca en su editor, en plural («estados», «personas»): el placeholder del filtro (buscador.ts) */
    plural?: string;
    tipo: TipoCampo;
    /** lista y persona: los valores posibles, en el orden en que se ofrecen */
    opciones?: OpcionCampo[];
    /** cómo se lee sin valor («sin responsable», «sin plazo»). Con esto se puede quitar; sin esto, es obligatorio */
    vacio?: string;
    /** lista corta donde no tener valor es una opción más, con su nombre y su señal («ninguna», en la prioridad): el menú la
     *  ofrece al final en vez de «quitar», marcada si rige, y va sin filtro (son pocas y se ven todas) */
    sinValor?: OpcionCampo;
    /** lista de pocos valores: el menú los muestra todos, sin filtro */
    corta?: boolean;
    /** número: los topes, si va entero y su unidad («h», «%») */
    min?: number;
    max?: number;
    entero?: boolean;
    unidad?: string;
    /** texto, y un valor nuevo de una lista abierta: cuántas letras, como mucho */
    largo?: number;
    /** lista: se puede escribir un valor que no está (el área de un proyecto): sus opciones son las que ya se usan */
    abierta?: boolean;
    /** qué es, en una línea: lo dice su globo, antes de cómo se cambia */
    ayuda?: string;
    /** por qué no se puede cambiar aquí («lo manda el PMO: se cambia allá»): el campo se ve, sin editor */
    soloLectura?: string;
    /** uno en capas: a qué se vuelve al quitar lo dicho a mano (la capa que regiría, y lo que dice) */
    sigue?: { nombre: string; valor: string };
}

/** Una capa de un campo: otro de su objeto, que dice el valor cuando este está vacío. */
export interface Capa { campo: string; nombre: string; valor: string }
/** Lo de un campo en capas en un objeto (telar.capas): lo dicho a mano (`mano`), quién rige (`de`: «mano», la clave de una
 *  capa o "") y cómo se lee (`origen`), sus capas en orden y, si lo dicho a mano difiere de la que regiría, el conflicto:
 *  `actualiza`, la capa que se puede poner al día desde aquí ("" si ninguna). */
export interface Capas {
    mano: string; de: string; origen: string; pila: Capa[];
    conflicto?: Capa & { actualiza: string; a_proposito: boolean };
}
/** La capa que rige sin lo dicho a mano: la primera que dice algo. */
export const capaQueSigue = (cs: Capas): Capa | undefined => cs.pila.find(x => x.valor);
/** El valor que rige: lo dicho a mano, o lo de esa capa. */
export const loQueRige = (cs: Capas): string => cs.mano || capaQueSigue(cs)?.valor || '';
/** Las capas con otro valor a mano, mientras telar contesta: el conflicto lo dice él (sabe si se dejó a propósito). */
export function conMano(cs: Capas, mano: string): Capas {
    const s = capaQueSigue(cs);
    return { mano, de: mano ? 'mano' : s?.campo ?? '', origen: mano ? 'a mano' : s?.nombre ?? '', pila: cs.pila };
}

/** Cómo está un campo. `hover` y `foco` los pone el CSS solo (aquí, a mano, para mostrarlos en el catálogo). */
export type EstadoCampo = 'quieto' | 'hover' | 'foco' | 'editando' | 'guardando' | 'guardado' | 'error';

/** Lo que pasó al guardar, para la línea de cambio: lo de antes (para deshacer) o el porqué de la falla. */
export interface Cambio {
    antes: string;
    ahora: string;
    /** no se guardó: por qué, en palabras de la persona */
    falla?: string;
    /** de una falla: intentarlo otra vez daría lo mismo (telar dijo que no): no se ofrece «reintentar» */
    definitiva?: boolean;
    /** no se guardó porque otro lo cambió mientras se miraba: lo que dice ahora el archivo, y quién */
    choque?: { valor: string; quien?: string; cuando?: string };
    /** se deshizo: volvió a `antes` (la línea lo dice un momento, sin salidas) */
    deshecho?: boolean;
    /** guardado y commiteado en esta máquina, sin subir: lo sube la próxima sincronización (un repositorio de equipo) */
    local?: boolean;
    /** lo que dijo la orden que lo llevó a su fuente antes de guardarlo (un campo con `al_cambiar`): que allá lo tomó */
    fuente?: string;
    /** lo que pasó con un conflicto (web/campos.ts, `resolver`): se dice tal cual, sin salidas; `mal`, si no se pudo */
    nota?: string;
    mal?: boolean;
}

// ── cómo se lee un valor ──

/** Hoy, para lo relativo de una fecha (la página pone el de verdad; el catálogo, el de su día inventado). */
// el día de aquí, no el de Greenwich: de noche ya sería mañana
const deAqui = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let hoyIso = deAqui(new Date());
export const ponerHoy = (iso: string): void => { hoyIso = iso; };
export const hoy = (): string => hoyIso;

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaUtc = (iso: string): Date => new Date(`${iso}T12:00:00Z`);
const textoIso = (d: Date): string => d.toISOString().slice(0, 10);
export const sumarDias = (iso: string, n: number): string => { const d = fechaUtc(iso); d.setUTCDate(d.getUTCDate() + n); return textoIso(d); };
export const diasEntre = (a: string, b: string): number => Math.round((fechaUtc(b).getTime() - fechaUtc(a).getTime()) / 86400000);
const esIso = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(fechaUtc(s).getTime()) && textoIso(fechaUtc(s)) === s;

/** «vie 4 dic» (con el año si no es el de hoy). */
export function fechaCorta(iso: string): string {
    const d = fechaUtc(iso);
    const anio = iso.slice(0, 4) === hoyIso.slice(0, 4) ? '' : ` ${iso.slice(0, 4)}`;
    return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]}${anio}`;
}

/** Cuánto falta, corto, y su color: vencida en el de peligro, hoy y mañana en el de cuidado. */
export function relativa(iso: string): { texto: string; tono?: Tono } {
    const n = diasEntre(hoyIso, iso);
    if (n < 0) return { texto: `venció hace ${-n}d`, tono: 'peligro' };
    if (n === 0) return { texto: 'hoy', tono: 'atencion' };
    if (n === 1) return { texto: 'mañana', tono: 'atencion' };
    return { texto: n < 14 ? `en ${n}d` : n < 60 ? `en ${Math.round(n / 7)}sem` : `en ${Math.round(n / 30)}m` };
}

/** La opción de una lista que dice este valor (por su valor, su nombre o un sinónimo, sin mayúsculas ni tildes). */
export function opcionDe(c: Campo, valor: string): OpcionCampo | undefined {
    const n = normal(valor);
    // sin valor, ninguna (una sin nombre propio no dice «»)
    if (!n) return undefined;
    return c.opciones?.find(o => normal(o.valor) === n || normal(o.nombre ?? '') === n || (o.sinonimos ?? []).some(s => normal(s) === n));
}
const normal = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** El valor de un campo, en HTML: su señal y su nombre (lista), el nombre (persona), la fecha y cuánto falta, el número
 *  con su unidad, el texto. Sin valor, lo que dice `vacio`, tenue. Uno fuera de la lista va tal cual, en el color de
 *  cuidado, con su porqué en el globo (como una iniciativa con un estado fuera del vocabulario). */
export function valorHtml(c: Campo, valor: string, o: { celda?: boolean } = {}): string {
    // sin valor, si eso tiene su señal (la prioridad), con ella; en una celda, solo ella
    if (!valor && c.sinValor) return `${senalHtml(c.sinValor.senal)}${o.celda ? '' : `<span class="campo-vacio">${esc(c.vacio ?? '—')}</span>`}`;
    if (!valor) return `<span class="campo-vacio">${esc(c.vacio ?? '—')}</span>`;
    switch (c.tipo) {
        case 'lista': {
            const op = opcionDe(c, valor);
            // en una abierta, todo lo escrito vale
            if (!op && c.abierta) return esc(valor);
            if (!op) return `<span class="tono-atencion" title="${esc(`«${valor}» no es uno de sus valores (${(c.opciones ?? []).map(x => x.nombre ?? x.valor).join(', ')})`)}">${esc(valor)}</span>`;
            // en una celda, sin su señal: la fila ya la lleva en su ranura (el círculo del estado). La de una prioridad, sí:
            // en la tabla la columna es su único lugar
            return `${o.celda && op.senal?.circulo && !c.sinValor ? '' : senalHtml(op.senal)}${esc(op.nombre ?? op.valor)}`;
        }
        case 'persona': {
            const op = opcionDe(c, valor);
            return esc(op?.nombre ?? valor);
        }
        case 'fecha': {
            if (!esIso(valor)) return `<span class="tono-atencion" title="no es una fecha (AAAA-MM-DD)">${esc(valor)}</span>`;
            const r = relativa(valor);
            // en una celda, solo la fecha (lo relativo, en su globo y en su color)
            return o.celda
                ? `<span${r.tono ? ` class="tono-${r.tono}"` : ''} title="${esc(r.texto)}">${esc(fechaCorta(valor).replace(/^\S+ /, ''))}</span>`
                : `${esc(fechaCorta(valor))} <span class="${r.tono ? `tono-${r.tono}` : 'campo-tenue'}">· ${esc(r.texto)}</span>`;
        }
        case 'numero': return `${esc(valor)}${c.unidad ? ` ${esc(c.unidad)}` : ''}`;
        default: return esc(valor);
    }
}

/** El valor en palabras, sin HTML (un menú, un globo, la línea de cambio): el nombre de la opción o de la persona, la
 *  fecha corta y cuánto falta, el número con su unidad; sin valor, lo que dice `vacio`. */
export function valorTexto(c: Campo, valor: string): string {
    if (!valor) return c.vacio ?? '—';
    if (c.tipo === 'lista' || c.tipo === 'persona') return opcionDe(c, valor)?.nombre ?? opcionDe(c, valor)?.valor ?? valor;
    if (c.tipo === 'fecha') return esIso(valor) ? `${fechaCorta(valor)} · ${relativa(valor).texto}` : valor;
    if (c.tipo === 'numero') return `${valor}${c.unidad ? ` ${c.unidad}` : ''}`;
    return valor;
}

/** La señal de una opción, en línea: su círculo o su ícono, en su color. */
export function senalHtml(p: Pieza | undefined): string {
    if (!p) return '';
    const tono = p.tono ? ` tono-${p.tono}` : '';
    if (p.circulo) return `<span class="campo-senal senal${tono}">${circulo(p.circulo)}</span>`;
    if (p.icono) return `<span class="campo-senal${tono}"><span class="i">${p.icono}</span></span>`;
    return '';
}

// ── el campo, en sus dos formas ──

/** Lo que dice el final del campo: la pista de que se cambia (⌄ abre una lista junto a él; ✎ se escribe aquí), cómo va lo
 *  guardado (el círculo que gira, el ✓, el ⚠) o el candado de uno que no se cambia. */
function fin(c: Campo, estado: EstadoCampo, cambio?: Cambio): string {
    if (c.soloLectura) return `<span class="campo-fin campo-candado" title="${esc(c.soloLectura)}"><span class="i">${I.privado}</span></span>`;
    switch (estado) {
        case 'guardando': return `<span class="campo-fin tono-acento" title="guardando…">${circulo({ tam: 'chico', mov: 'gira' })}</span>`;
        case 'guardado': return `<span class="campo-fin campo-hecho tono-exito" title="guardado"><span class="i">${I.hecha}</span></span>`;
        case 'error': return `<span class="campo-fin tono-peligro" title="${esc(cambio?.falla ?? cambio?.nota ?? (cambio?.choque ? 'otro lo cambió mientras lo mirabas' : 'no se guardó'))}"><span class="i">${I.alerta}</span></span>`;
        default: return `<span class="campo-fin campo-pista"><span class="i">${pista(c)}</span></span>`;
    }
}
const pista = (c: Campo): string => (c.tipo === 'texto' || c.tipo === 'numero' ? I.editar : I.abierto);

/** Lo que dice el globo de un campo: qué es y cómo se cambia. */
export function ayudaCampo(c: Campo): string {
    if (c.soloLectura) return `${c.nombre}: ${c.soloLectura}`;
    const como = c.tipo === 'texto' || c.tipo === 'numero' ? 'clic o ⏎ para escribirlo' : 'clic o ⏎ para elegir otro';
    return `${c.nombre}: ${c.ayuda ? `${c.ayuda} · ` : ''}${como}${c.vacio ? ' (se puede quitar)' : ''}`;
}

export interface PropsCampo {
    campo: Campo;
    valor: string;
    estado?: EstadoCampo;
    /** lo que pasó al guardar (guardado, error, deshecho): la línea de cambio lo dice, bajo la fila */
    cambio?: Cambio;
    /** editando un texto o un número: lo escrito hasta ahora, y lo que no está bien de eso */
    escrito?: string;
    problema?: string;
    /** de qué objeto es (su dirección): lo lleva el clic */
    de?: string;
    /** el valor ya dibujado (un dato de su README, con sus enlaces): en vez de `valorHtml`. Solo para uno que no se cambia */
    html?: string;
    /** de uno en capas: de dónde sale su valor (`valor` es el que rige) y su conflicto */
    capas?: Capas;
}

/** De dónde sale el valor de uno en capas, tenue, después de él; "" si nadie dice nada. */
const origenHtml = (cs: Capas | undefined): string => (cs?.origen ? ` <span class="campo-origen">· ${esc(cs.origen)}</span>` : '');

/** Todo lo que dicen sus capas, para su globo: lo dicho a mano y cada una, en orden, con la que rige marcada. */
export function pilaTexto(c: Campo, cs: Capas): string {
    const linea = (nombre: string, valor: string, rige: boolean) => `${nombre}: ${valor ? valorTexto(c, valor) : '—'}${rige ? ' ← rige' : ''}`;
    const x = cs.conflicto;
    return [linea('a mano', cs.mano, cs.de === 'mano'), ...cs.pila.map(p => linea(p.nombre, p.valor, cs.de === p.campo)),
        ...(x ? [x.a_proposito ? 'difieren, a propósito' : 'difieren: se resuelve en su ficha'] : [])].join('\n');
}

/** El conflicto de uno en capas, bajo su fila: qué dice la otra fuente y sus dos salidas (llevar allá lo dicho a mano, o
 *  dejarlo así a propósito); dejado a propósito, tenue, con la de volver a avisar. */
function lineaConflicto(c: Campo, cs: Capas, de?: string): string {
    const x = cs.conflicto;
    if (!x) return '';
    const datos = `data-campo="${esc(c.clave)}"${de ? ` data-de="${esc(de)}"` : ''}`;
    const dice = `${esc(x.nombre)} dice «${esc(valorTexto(c, x.valor))}»`;
    if (x.a_proposito) return `<div class="campo-linea campo-conflicto" ${datos}>a propósito: ${dice} · <a data-accion="campo-avisar" ${datos}>volver a avisar</a></div>`;
    const suya = cs.pila.find(p => p.campo === x.actualiza);
    return `<div class="campo-linea campo-conflicto tono-atencion" role="status" ${datos}><span class="i">${I.alerta}</span> ${dice} · `
        + (suya ? `<a data-accion="campo-actualizar" ${datos} title="${esc(`pone «${valorTexto(c, cs.mano)}» en ${suya.nombre}; pregunta antes`)}">actualizar ${esc(suya.nombre)}</a> · ` : '')
        + `<a data-accion="campo-a-proposito" ${datos} title="no avisa más mientras ninguno de los dos cambie">dejar así, a propósito</a></div>`;
}

/** Lo que lleva el clic de un campo o una celda (`data-valor`): de qué objeto es y cuál, para quien no mira el DOM (el
 *  dashboard manda la acción con su `valor`). */
export const valorClic = (de: string, clave: string): string => JSON.stringify([de, clave]);

/** La entrada de un texto o un número, en su lugar: la línea de abajo en el acento, como un buscador con el foco. */
function entrada(p: PropsCampo): string {
    const c = p.campo;
    const tipo = c.tipo === 'numero' ? ' inputmode="decimal"' : '';
    const v = p.escrito ?? p.valor;
    return `<span class="campo-entrada"><input class="campo-input" value="${esc(v)}" size="${Math.max(4, v.length + 1)}"${tipo}`
        + ` aria-label="${esc(c.nombre)}"${c.largo ? ` maxlength="${c.largo}"` : ''} spellcheck="false">`
        + `${c.unidad ? `<span class="campo-unidad">${esc(c.unidad)}</span>` : ''}</span>`;
}

/** La línea de cambio: lo que pasó con lo último que se cambió y qué se puede hacer. Guardado: «cambiado · deshacer»
 *  (el antes y el después, en el globo); no se guardó: el porqué y, si pudo ser pasajero, «reintentar»; otro lo cambió: lo que dice ahora y
 *  las dos salidas. En el detalle va en la fila misma o justo debajo; en una tabla, al pie (una línea bajo la fila
 *  correría las de abajo mientras se navega). */
export function lineaCambio(c: Campo, cambio: Cambio, o: { de?: string; titulo?: string } = {}): string {
    // sin nada a mano, uno en capas no queda vacío: sigue a la suya
    const nombre = (v: string) => (!v && c.sigue ? `${c.sigue.nombre} (${valorTexto(c, c.sigue.valor)})` : c.tipo === 'fecha' && esIso(v) ? fechaCorta(v) : valorTexto(c, v));
    const de = o.titulo ? `${esc(o.titulo)} · ` : '';
    const datos = `data-campo="${esc(c.clave)}"${o.de ? ` data-de="${esc(o.de)}"` : ''}`;
    if (cambio.nota) {
        return `<div class="campo-linea${cambio.mal ? ' tono-peligro' : ''}" role="${cambio.mal ? 'alert' : 'status'}" ${datos}>`
            + `${cambio.mal ? `<span class="i">${I.alerta}</span> ` : ''}${de}${esc(cambio.nota)}</div>`;
    }
    if (cambio.choque) {
        const quien = [cambio.choque.quien, cambio.choque.cuando].filter(Boolean).join(', ');
        return `<div class="campo-linea tono-atencion" role="status" ${datos}><span class="i">${I.alerta}</span> ${de}${esc(c.nombre)} cambió mientras lo mirabas: `
            + `ahora dice «${esc(nombre(cambio.choque.valor))}»${quien ? ` (${esc(quien)})` : ''} · `
            + `<a data-accion="campo-mio" ${datos}>poner «${esc(nombre(cambio.ahora))}»</a> · <a data-accion="campo-suyo" ${datos}>dejar el suyo</a></div>`;
    }
    if (cambio.deshecho) return `<div class="campo-linea" role="status" ${datos}>${de}deshecho: ${esc(c.nombre)} vuelve a «${esc(nombre(cambio.antes))}»</div>`;
    if (cambio.falla) {
        return `<div class="campo-linea tono-peligro" role="alert" ${datos}><span class="i">${I.alerta}</span> ${de}no se guardó: ${esc(cambio.falla)}`
            + (cambio.definitiva ? '' : ` · <a data-accion="campo-reintentar" ${datos}>reintentar</a>`) + '</div>';
    }
    // en un repositorio de equipo queda commiteado aquí: lo dice, para que nadie lo espere arriba todavía
    const local = cambio.local ? 'se sube con la próxima sincronización · ' : '';
    return `<div class="campo-linea" role="status" ${datos} title="${esc(`${c.nombre}: ${nombre(cambio.antes)} → ${nombre(cambio.ahora)}`
        + (cambio.local ? '\nguardado y commiteado en esta máquina; lo sube la próxima sincronización' : ''))}">`
        + `${de}${o.titulo ? `${esc(c.nombre)}: ${esc(nombre(cambio.ahora))} · ` : cambio.local ? 'guardado solo en esta máquina · ' : 'cambiado · '}${local}`
        // lo que dijo su fuente al tomarlo («en el CRM, deal 4818»): que llegó allá, no solo aquí
        + (cambio.fuente ? `<span class="campo-fuente">${esc(cambio.fuente)}</span> · ` : '')
        + `<a data-accion="campo-deshacer" ${datos} title="vuelve a «${esc(nombre(cambio.antes))}» (⌘Z)">deshacer</a></div>`;
}

/** (a) En un detalle: una fila «etiqueta · valor» con su final. Es un botón (se llega con ⇥, se abre con ⏎ o espacio);
 *  uno de solo lectura no lo es. Lo guardado o lo que falló dice su línea de cambio debajo. */
export function campoFila(p: PropsCampo): string {
    const c = p.campo, estado = p.estado ?? 'quieto';
    const clases = ['campo', `tipo-${c.tipo}`, c.soloLectura ? 'solo-lectura' : '', estado !== 'quieto' ? estado : ''].filter(Boolean).join(' ');
    const editable = !c.soloLectura;
    const abreLista = c.tipo !== 'texto' && c.tipo !== 'numero';
    const atributos = editable
        ? ` tabindex="0" role="button" data-accion="campo-editar" data-campo="${esc(c.clave)}"${p.de ? ` data-de="${esc(p.de)}" data-valor="${esc(valorClic(p.de, c.clave))}"` : ''}`
            + `${abreLista ? ` aria-haspopup="listbox"${estado === 'editando' ? ' aria-expanded="true"' : ''}` : ''}`
        : ` data-campo="${esc(c.clave)}"${p.de ? ` data-de="${esc(p.de)}"` : ''} aria-readonly="true"`;
    // un valor ya dibujado (un dato del README) puede no caber en la fila: entero, en su globo
    const entero = p.html ? ` title="${esc(p.html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'))}"` : '';
    const valor = estado === 'editando' && !abreLista ? entrada(p) : `<span class="campo-texto"${entero}>${p.html ?? valorHtml(c, p.valor)}</span>${origenHtml(p.capas)}`;
    const problema = p.problema ? `<div class="campo-problema tono-peligro" role="alert">${esc(p.problema)}</div>` : '';
    const linea = (p.cambio ? lineaCambio(c, p.cambio, { de: p.de }) : '') + (p.capas ? lineaConflicto(c, p.capas, p.de) : '');
    return `<div class="${clases}"${atributos} title="${esc(ayudaCampo(c) + (p.capas ? `\n${pilaTexto(c, p.capas)}` : ''))}">`
        + `<span class="campo-etiqueta">${esc(c.nombre)}</span><span class="campo-valor">${valor}</span>${fin(c, estado, p.cambio)}`
        + `${problema}${linea}</div>`;
}

/** Varias filas, en la grilla que comparten (la etiqueta del ancho de la más larga). */
export const campos = (filas: string[], clase = ''): string => `<div class="campos${clase ? ` ${clase}` : ''}" role="group">${filas.join('')}</div>`;

/** (b) En una tabla: la celda de una columna. Se elige con ← → (o un clic) y ⏎ abre el editor junto a ella; la línea de
 *  cambio no va aquí, sino al pie de la tabla. */
export function campoCelda(p: PropsCampo & { elegida?: boolean }): string {
    const c = p.campo, estado = p.estado ?? 'quieto';
    const abreLista = c.tipo !== 'texto' && c.tipo !== 'numero';
    const clases = ['celda', `col-${c.clave}`, `tipo-${c.tipo}`, c.soloLectura ? 'solo-lectura' : 'editable', estado !== 'quieto' ? estado : '',
        p.elegida ? 'elegida' : ''].filter(Boolean).join(' ');
    const atributos = c.soloLectura ? ` data-campo="${esc(c.clave)}"${p.de ? ` data-de="${esc(p.de)}"` : ''} aria-readonly="true"`
        : ` data-accion="campo-editar" data-campo="${esc(c.clave)}"${p.de ? ` data-de="${esc(p.de)}" data-valor="${esc(valorClic(p.de, c.clave))}"` : ''}`;
    // cortada con «…» si no cabe en su columna: entera en su globo (la del valor; la de la celda dice qué es y cómo se cambia)
    // la de uno en capas, con lo que dice cada una
    const globo = p.capas ? pilaTexto(c, p.capas) : !p.html && p.valor && c.tipo !== 'fecha' ? valorTexto(c, p.valor) : '';
    const entera = globo ? ` title="${esc(globo)}"` : '';
    const valor = estado === 'editando' && !abreLista ? entrada(p)
        : `<span class="campo-texto"${entera}>${p.html ?? valorHtml(c, p.valor, { celda: true })}${origenHtml(p.capas)}</span>`;
    // en la celda, lo que dice cómo va (gira, ✓, ⚠) y el candado de una que no se cambia (al pasar el mouse); la pista, no:
    // la línea de abajo ya dice que se cambia
    // lo escrito que no sirve: su ⚠ aquí, y el porqué en su globo y al pie (web/campos.ts, `linea`)
    const marca = p.problema ? `<span class="campo-fin tono-peligro"><span class="i">${I.alerta}</span></span>`
        : c.soloLectura || estado === 'guardando' || estado === 'guardado' || estado === 'error' ? fin(c, estado, p.cambio)
        : p.capas?.conflicto && !p.capas.conflicto.a_proposito ? `<span class="campo-fin tono-atencion" title="${esc(globo)}"><span class="i">${I.alerta}</span></span>` : '';
    return `<span class="${clases}" role="gridcell"${p.elegida ? ' aria-selected="true"' : ''}${atributos} title="${esc(p.problema ?? ayudaCampo(c))}">${valor}${marca}</span>`;
}

/** El ancho de la columna de un campo en una tabla, en letras: el del valor más largo que puede tener (su nombre, una
 *  opción, una persona, lo que dice vacío, una fecha con año), más el lugar de su marca. Sale de la declaración, no de lo
 *  que hay: así un cambio no corre las columnas. */
export function anchoColumna(c: Campo): number {
    const largos = [c.nombre.length, c.sinValor ? 0 : (c.vacio ?? '').length];
    if (c.tipo === 'lista' || c.tipo === 'persona') largos.push(...(c.opciones ?? []).map(o => (o.nombre ?? o.valor).length + (c.sinValor ? 2 : 0)));
    if (c.tipo === 'fecha') largos.push('15 ene 2027'.length);
    if (c.tipo === 'numero') largos.push(String(c.max ?? 9999).length + 2 + (c.unidad ? c.unidad.length + 1 : 0));
    if (c.tipo === 'texto') largos.push(Math.min(c.largo ?? 30, 30));
    return Math.max(...largos);
}

// ── lo que ofrece el editor ──

/** Una opción del menú del editor, como las pide ui.menu (web/interfaz.ts, `OpcionMenu`), más lo que vuelve. */
export interface OpcionEditor {
    label: string;
    description?: string;
    icono?: string;
    color?: string;
    senal?: string;
    separador?: boolean;
    apagada?: boolean;
    /** la que rige: ✓ en el acento, al final */
    marcada?: boolean;
    /** lo que se escribe al elegirla ('' quita el valor) */
    valor: string;
}

const COLOR: Partial<Record<Tono, string>> = { acento: 'azul', exito: 'verde', atencion: 'amarillo', peligro: 'rojo', trabajando: 'azul', agente: 'violeta', remoto: 'cian' };

/** Las opciones de una lista cerrada o de una persona, para ui.menu: cada valor con su señal y su color, la que rige
 *  marcada (✓) y, si el campo se puede quitar y tiene valor, «quitar» al último, tras un separador; si no tener valor es
 *  una opción más (`sinValor`), esa, siempre. Una persona: «tú»
 *  primero (la que viene con `yo`), después las demás. */
export function opcionesEditor(c: Campo, valor: string, o: { yo?: string } = {}): OpcionEditor[] {
    const rige = opcionDe(c, valor)?.valor ?? valor;
    const ops = [...c.opciones ?? []];
    if (c.tipo === 'persona' && o.yo) ops.sort((a, b) => Number(b.valor === o.yo) - Number(a.valor === o.yo));
    const xs: OpcionEditor[] = ops.map(op => ({
        label: c.tipo === 'persona' && op.valor === o.yo ? `${op.nombre ?? op.valor} (tú)` : op.nombre ?? op.valor,
        valor: op.valor,
        ...(op.apagado && op.valor !== rige ? { description: `· ${op.apagado}`, apagada: true } : op.ayuda ? { description: op.ayuda } : {}),
        ...(op.senal?.circulo ? { senal: senalHtml(op.senal) } : op.senal?.icono ? { icono: op.senal.icono } : c.tipo === 'persona' ? { icono: I.persona } : {}),
        // el color tiñe la ranura y el nombre (ui.menu): para un ícono; un círculo ya lleva el suyo, y el nombre queda en el del texto
        ...(op.senal?.icono && op.senal.tono && COLOR[op.senal.tono] ? { color: COLOR[op.senal.tono] } : {}),
        ...(op.valor === rige ? { marcada: true } : {}),
    }));
    // las que no se pueden elegir en este objeto van juntas, bajo su nombre: cada una dice solo por qué
    const k = xs.findIndex(x => x.apagada);
    if (k > 0 && xs.slice(k).every(x => x.apagada)) xs.splice(k, 0, { label: 'no se pueden elegir', valor: '', separador: true });
    // uno escrito fuera de la lista: arriba, marcado y apagado, para que se vea qué había (en una abierta, uno más)
    if (valor && !opcionDe(c, valor) && c.abierta) xs.unshift({ label: valor, valor, marcada: true });
    else if (valor && !opcionDe(c, valor) && c.tipo === 'lista') xs.unshift({ label: valor, valor, marcada: true, apagada: true, description: 'fuera de la lista: elige uno de abajo' });
    if (c.sinValor) xs.push({ label: c.sinValor.nombre ?? c.vacio ?? '', valor: '', senal: senalHtml(c.sinValor.senal), ...(valor ? {} : { marcada: true }) });
    else if (c.vacio && valor) xs.push({ label: '', valor: '', separador: true }, quitar(c));
    return xs;
}

/** Quitar el valor: cómo queda. En uno en capas, seguir a la que regiría sin lo dicho a mano. */
const quitar = (c: Campo): OpcionEditor => (c.sigue ? { label: `seguir a ${c.sigue.nombre}`, description: valorTexto(c, c.sigue.valor), valor: '', icono: I.capas }
    : { label: 'quitar', description: `queda ${c.vacio}`, valor: '', icono: I.ninguno, color: 'rojo' });

/** Las rápidas de una fecha, desde hoy: hoy, mañana, el viernes, el lunes, en una semana, fin de mes. Sin repetir día. */
export function rapidasFecha(desde = hoyIso): { nombre: string; valor: string }[] {
    const dia = fechaUtc(desde).getUTCDay();
    const proximo = (d: number) => sumarDias(desde, ((d - dia + 7) % 7) || 7);
    const finDeMes = (() => { const d = fechaUtc(desde); d.setUTCMonth(d.getUTCMonth() + 1, 0); return textoIso(d); })();
    const xs = [
        { nombre: 'hoy', valor: desde }, { nombre: 'mañana', valor: sumarDias(desde, 1) },
        { nombre: 'el viernes', valor: proximo(5) }, { nombre: 'el lunes', valor: proximo(1) },
        { nombre: 'en una semana', valor: sumarDias(desde, 7) }, { nombre: 'fin de mes', valor: finDeMes },
    ];
    return xs.filter((x, i) => xs.findIndex(y => y.valor === x.valor) === i);
}

/** Lo que ofrece el editor de una fecha (el menú de la casa, con lo escrito leído como fecha): sin nada escrito, las
 *  rápidas con su día (la de ahora, marcada) y «quitar» si se puede; con algo escrito, primero la fecha que dice (o por
 *  qué no se entiende) y después las rápidas que calzan con lo escrito. */
export function opcionesFecha(c: Campo, valor: string, escrito = '', desde = hoyIso): { opciones: OpcionEditor[]; problema?: string } {
    const q = normal(escrito);
    const rapidas: OpcionEditor[] = rapidasFecha(desde)
        // una rápida calza si alguna de sus palabras empieza con lo escrito («man»: mañana, no «en una semana»)
        .filter(r => !q || normal(r.nombre).startsWith(q) || normal(r.nombre).split(' ').some(p => p.startsWith(q)))
        .map(r => ({ label: r.nombre, valor: r.valor, description: fechaCorta(r.valor), ...(r.valor === valor ? { marcada: true } : {}) }));
    const sinValor: OpcionEditor[] = c.vacio && valor && !q ? [{ label: '', valor: '', separador: true }, quitar(c)] : [];
    if (!q) return { opciones: [...rapidas, ...sinValor] };
    const leida = leerFecha(escrito, desde);
    if ('problema' in leida) return rapidas.length ? { opciones: rapidas } : { opciones: [], problema: leida.problema };
    const r = relativa(leida.valor);
    const escrita: OpcionEditor = { label: fechaCorta(leida.valor), valor: leida.valor, icono: I.fecha, color: 'azul',
        description: r.texto, ...(leida.valor === valor ? { marcada: true } : {}) };
    return { opciones: [escrita, ...rapidas.filter(x => x.valor !== leida.valor)] };
}

/** Lo escrito en el editor de una fecha, leído como fecha: «2026-12-03», «3 dic», «3/12», «vie», «+2d», «+1s», «hoy»,
 *  «mañana». La fecha (AAAA-MM-DD) o por qué no se entiende. Un día y mes sin año, el próximo que viene. */
export function leerFecha(texto: string, desde = hoyIso): { valor: string } | { problema: string } {
    const t = normal(texto);
    const no = { problema: `no entiendo «${texto.trim()}»: escribe 3 dic, 3/12, vie, +2d, +1s o 2026-12-03` };
    if (!t) return no;
    if (t === 'hoy') return { valor: desde };
    if (t === 'manana') return { valor: sumarDias(desde, 1) };
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
    if (m) {
        const iso = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
        return esIso(iso) ? { valor: iso } : { problema: `${texto.trim()} no existe` };
    }
    m = /^\+(\d{1,3})\s*([dsm])$/.exec(t);
    if (m) {
        const n = Number(m[1]);
        if (m[2] === 'd') return { valor: sumarDias(desde, n) };
        if (m[2] === 's') return { valor: sumarDias(desde, 7 * n) };
        const d = fechaUtc(desde); d.setUTCMonth(d.getUTCMonth() + n); return { valor: textoIso(d) };
    }
    const dias = DIAS.map(normal);
    const k = dias.findIndex(d => t === d || (t.length >= 3 && normal(['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][dias.indexOf(d)]).startsWith(t)));
    if (k >= 0) { const dia = fechaUtc(desde).getUTCDay(); return { valor: sumarDias(desde, ((k - dia + 7) % 7) || 7) }; }
    m = /^(\d{1,2})(?:\s*(?:de\s+)?([a-z]+)\.?|\/(\d{1,2}))(?:\s*(?:de\s+|\/)?(\d{4}))?$/.exec(t);
    if (m) {
        const mes = m[3] ? Number(m[3]) - 1 : MESES.map(normal).findIndex(x => m![2].startsWith(x));
        if (mes < 0 || mes > 11) return no;
        const dia = Number(m[1]);
        let anio = m[4] ? Number(m[4]) : Number(desde.slice(0, 4));
        const iso = (a: number) => `${a}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
        if (!esIso(iso(anio))) return { problema: `el ${dia} de ${MESES[mes]} no existe` };
        if (!m[4] && iso(anio) < desde) anio += 1;
        return esIso(iso(anio)) ? { valor: iso(anio) } : { problema: `el ${dia} de ${MESES[mes]} no existe` };
    }
    return no;
}

/** Lo escrito en un texto o un número: el valor que se guarda o lo que no está bien (y no se guarda). */
export function validar(c: Campo, escrito: string): { valor: string } | { problema: string } {
    const t = escrito.trim();
    if (!t) return c.vacio ? { valor: '' } : { problema: `${c.nombre} no puede quedar vacío` };
    if (c.tipo === 'numero') {
        const n = Number(t.replace(',', '.'));
        if (!/^-?\d+([.,]\d+)?$/.test(t) || Number.isNaN(n)) return { problema: `«${t}» no es un número` };
        if (c.entero && !Number.isInteger(n)) return { problema: `${c.nombre} va sin decimales` };
        if (c.min !== undefined && n < c.min) return { problema: `${c.nombre}: no menos de ${c.min}${c.unidad ? ` ${c.unidad}` : ''}` };
        if (c.max !== undefined && n > c.max) return { problema: `${c.nombre}: no más de ${c.max}${c.unidad ? ` ${c.unidad}` : ''}` };
        return { valor: String(n) };
    }
    if (c.tipo === 'texto') {
        if (c.largo && t.length > c.largo) return { problema: `${c.nombre}: hasta ${c.largo} letras (lleva ${t.length})` };
        if (/\n/.test(t)) return { problema: `${c.nombre} va en una línea` };
        return { valor: t };
    }
    return { valor: t };
}

/** Las filas del menú de un editor, como las arma web/interfaz.ts `menu`: cada opción un item() en su `.m-fila` (con
 *  `data-k`, su lugar entre las que se eligen), la elegida con ↑ ↓ (`sel`) en `activa`, la de ahora con ✓; lo que no se
 *  entiende de lo escrito, en rojo. */
export function filasMenu(ops: OpcionEditor[], sel: number, problema?: string): string {
    let k = 0;
    const filas = ops.map(op => {
        if (op.separador) return `<div class="m-sep">${esc(op.label)}</div>`;
        const ranura = op.senal ? { html: op.senal } : op.icono ? { icono: op.icono } : null;
        const n = k++;
        return `<div class="m-fila"${op.color ? ` style="--c: var(--${esc(op.color)})"` : ''}>` + item({
            titulo: op.label, inicio: ranura ? [ranura] : undefined, sufijo: op.description ? [{ texto: op.description }] : undefined,
            activa: n === sel, apagada: op.apagada, datos: { k: String(n) },
            ...(op.apagada && op.description ? { ayuda: op.description } : {}),
            ...(op.marcada ? { meta: { icono: I.hecha, tono: 'acento', ayuda: 'la de ahora' } } : {}),
        }) + '</div>';
    }).join('');
    const p = problema ? `<div class="m-problema" role="alert">${esc(problema)}</div>` : '';
    return filas || p ? filas + p : '<div class="ventana-vacia">nada calza</div>';
}

/** Lo que se ofrece en el editor de una persona con algo escrito: las que calzan y, si lo escrito no es ninguna, ella
 *  misma escrita a mano («otra persona»), primero si nadie calza. Sin nada escrito, todas y, al final, cómo se escribe
 *  otra. */
export function opcionesPersona(c: Campo, valor: string, escrito = '', o: { yo?: string } = {}): OpcionEditor[] {
    const todas = opcionesEditor(c, valor, o);
    const q = normal(escrito);
    if (!q) return [...todas, { label: 'otra persona…', valor: '', apagada: true, icono: I.editar, description: 'escríbela arriba' }];
    const calzan = todas.filter(x => !x.separador && x.valor && normal(`${x.label} ${x.valor}`).includes(q));
    const t = escrito.trim().replace(/\s+/g, ' ');
    const exacta = calzan.some(x => normal(x.valor) === q || normal(x.label.replace(/ \(tú\)$/, '')) === q);
    const otra: OpcionEditor = { label: t, valor: t, icono: I.persona, description: 'otra persona, escrita a mano' };
    return exacta ? calzan : calzan.length ? [...calzan, otra] : [otra];
}

/** Lo que se ofrece en el editor de una lista abierta (el área de un proyecto) con algo escrito: los valores que calzan
 *  y, si lo escrito no es ninguno, él mismo como un valor nuevo, al final: así uno que ya está no nace dos veces. Uno más
 *  largo de lo que cabe dice por qué no. Sin nada escrito, todos y, al final, cómo se escribe otro. */
export function opcionesAbierta(c: Campo, valor: string, escrito = ''): { opciones: OpcionEditor[]; problema?: string } {
    const todas = opcionesEditor(c, valor);
    const t = escrito.trim().replace(/\s+/g, ' ');
    if (!t) return { opciones: [...todas, { label: 'otro valor…', valor: '', apagada: true, icono: I.editar, description: 'escríbelo arriba' }] };
    const calzan = todas.filter(x => !x.separador && x.valor && normal(`${x.label} ${x.valor}`).includes(normal(t)));
    const exacta = opcionDe(c, t)?.valor ?? (normal(valor) === normal(t) ? valor : undefined);
    if (exacta !== undefined) return { opciones: calzan.length ? calzan : todas.filter(x => x.valor === exacta) };
    if (c.largo && t.length > c.largo) return { opciones: calzan, ...(calzan.length ? {} : { problema: `hasta ${c.largo} letras (lleva ${t.length})` }) };
    return { opciones: [...calzan, { label: t, valor: t, icono: I.nuevo, description: 'valor nuevo: no está en la lista' }] };
}

/** Un campo como lo entrega telar (`editables` de un objeto, telar.campos; cli.JsonEditable), en la forma del componente:
 *  cada valor de una lista con la señal de su clase (el círculo de un estado), las personas con su nombre, y una
 *  referencia (un programa) como una lista: se ve su nombre y se guarda su clave. */
export interface Editable {
    /** `referencia` (otra unidad: un programa) es una lista cuyos valores son las unidades a que apunta */
    tipo: TipoCampo | 'referencia'; nombre: string; valor?: string; plural?: string; vacio?: string;
    /** dónde vive (`{frontmatter:dueno}`, `{campo:Estado}`) */
    en?: string;
    /** `ayuda`, una línea que explica ese valor, en el menú; `tinta`, una del tema (`cian`): el valor lleva su muestra */
    valores?: { valor: string; nombre?: string; clase?: string; ayuda?: string; tinta?: string; senal?: Pieza; apagado?: string }[];
    /** una lista de pocos valores: su menú va sin filtro */
    corta?: boolean;
    /** qué es el campo, en una línea: va en su globo */
    ayuda?: string;
    sinonimos?: Record<string, string>;
    yo?: string;
    min?: number; max?: number; entero?: boolean; unidad?: string; largo?: number;
    /** de una lista: se puede escribir un valor que no está */
    abierta?: boolean;
    solo_lectura?: string;
    /** de uno en capas, en un objeto: `valor` es el que rige, y se cambia `capas.mano` */
    capas?: Capas;
    /** de qué campo es una capa: no tiene fila en la ficha (está en la de ese) */
    capa_de?: string;
}
export function desdeEditable(clave: string, e: Editable): Campo {
    const sigue = e.capas && capaQueSigue(e.capas);
    // la prioridad, con la señal de cada nivel: la misma de un hilo (prioridad.ts)
    const deNivel = clave === CLAVE_PRIORIDAD && e.tipo === 'lista' && !e.abierta;
    const niveles = (e.valores ?? []).map(v => v.valor);
    const sinonimosDe = (v: string) => Object.entries(e.sinonimos ?? {}).filter(([, a]) => normal(a) === normal(v)).map(([de]) => de);
    const opciones = (e.valores ?? []).map(v => ({
        valor: v.valor, ...(v.nombre ? { nombre: v.nombre } : {}),
        ...(v.clase && (CLASES_ESTADO as readonly string[]).includes(v.clase) ? { senal: ESTADO_INICIATIVA[v.clase as ClaseEstado] } : {}),
        ...(v.tinta && /^[a-z]+$/.test(v.tinta) ? { senal: { html: `<span style="color: var(--${v.tinta})">■</span>` } } : {}),
        ...(v.senal ? { senal: v.senal } : deNivel ? { senal: prioridad(nivelDe(v.valor, niveles)) } : {}),
        ...(v.ayuda ? { ayuda: v.ayuda } : {}), ...(v.apagado ? { apagado: v.apagado } : {}),
        ...(sinonimosDe(v.valor).length ? { sinonimos: sinonimosDe(v.valor) } : {}),
    }));
    return {
        clave, nombre: e.nombre || clave, tipo: e.tipo === 'referencia' ? 'lista' : e.tipo, ...(e.plural ? { plural: e.plural } : {}),
        ...(opciones.length ? { opciones } : {}), ...(e.vacio ? { vacio: e.vacio, ...(deNivel ? { sinValor: NINGUNA } : {}) } : {}),
        ...(e.min !== undefined ? { min: e.min } : {}), ...(e.max !== undefined ? { max: e.max } : {}),
        ...(e.abierta ? { abierta: true } : {}), ...(e.corta ? { corta: true } : {}),
        ...(e.entero ? { entero: true } : {}), ...(e.unidad ? { unidad: e.unidad } : {}), ...(e.largo ? { largo: e.largo } : {}),
        ...(e.ayuda ? { ayuda: e.ayuda } : {}),
        ...(e.solo_lectura ? { soloLectura: e.solo_lectura } : {}),
        ...(sigue ? { sigue: { nombre: sigue.nombre, valor: sigue.valor } } : {}),
    };
}

// ── el teclado en una tabla ──

/** Dónde está el teclado en una tabla: la fila elegida y, si se entró a ella, la celda (su columna, entre las que se
 *  pueden cambiar). */
export interface Posicion { fila: number; celda: number | null }

/** Lo que hace una tecla en una tabla con sus filas y sus columnas editables: moverse (↑ ↓ entre filas, ← → entre
 *  celdas, Inicio y Fin), abrir el editor de la celda (⏎ o espacio), abrir la fila (⏎ sin celda: su detalle), soltar
 *  la celda (⎋) o nada (una tecla que no es de la tabla sigue de largo: las letras son del dashboard). */
export function teclaTabla(pos: Posicion, tecla: string, filas: number, celdas: number): { pos: Posicion; hacer?: 'editar' | 'abrir' | 'soltar' } | null {
    const { fila, celda } = pos;
    switch (tecla) {
        case 'ArrowDown': return { pos: { fila: Math.min(filas - 1, fila + 1), celda } };
        case 'ArrowUp': return { pos: { fila: Math.max(0, fila - 1), celda } };
        case 'Home': return { pos: { fila: 0, celda } };
        case 'End': return { pos: { fila: filas - 1, celda } };
        case 'ArrowRight': return celdas ? { pos: { fila, celda: celda === null ? 0 : Math.min(celdas - 1, celda + 1) } } : null;
        case 'ArrowLeft': return celda === null ? null : { pos: { fila, celda: celda === 0 ? null : celda - 1 } };
        case 'Enter': case ' ': return celda === null ? (tecla === 'Enter' ? { pos, hacer: 'abrir' } : null) : { pos, hacer: 'editar' };
        case 'Escape': return celda === null ? null : { pos: { fila, celda: null }, hacer: 'soltar' };
        default: return null;
    }
}
