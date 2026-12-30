// «Lo hecho»: la línea y su ventana, con lo que los agentes hicieron y la persona no ha visto. Un solo registro, el de las
// pasadas (telar.pasadas, `pasadas = "pulso"`), con dos formas de entrar: una pasada entera (la skill /pulso revisa el
// correo, el WhatsApp y las minutas cada hora y avanza las tareas) y una cosa suelta (`telar hecho`: cualquier hilo, un
// nocturno, un proceso periódico). telar lleva hasta cuál vio la persona.
//
//   ┌ franja ────────────────────────────────────┐
//   │ al día · 13:04                           ‹ │   ← el estado del sistema (componentes/franja.ts)
//   ├────────────────────────────────────────────┤
//   │ ∿  lo hecho · 2 por decidir · 7 sin ver ·  │   ← lo que hay que decidir, cuántas otras cosas sin ver, y de quiénes
//   ├────────────────────────────────────────────┤
//   │ ⌄ DASHBOARD                                │
//
// La ventana se lee por su forma, sin prosa. Una pasada entera va en este orden, y lo que no trae no está:
//
//   ∿ pulso 13:00–13:12
//   decidir   ● terceros ¿Sale así la carta? · El boletín                    vence hoy   ← las decisiones que planteó, con
//             ● ¿Con qué precio? · El de lista                  la contestaste · 13:40     la línea de la pestaña
//   tareas    + tarea:T84 Contestar la cotización                                          «decisiones», como están ahora
//               ✉ correo de Ana                                                          ← nuevas, avanzadas y cerradas,
//             ✓ tarea:T61 La entrega ya salió                                              cada una con su ícono y su causa
//             ↺ 12 vencidas · 3 cerradas · 9 vivas                                       ← el barrido, en números
//             ≡ revisadas hoy: Norte 42 de 120 · Sur 41 de 41                            ← la cobertura al llegar la pasada
//   hecho     ⚡ Pasé el comité al viernes · deshazlo                                     ← lo demás hecho, y los borradores
//   fuentes   ✉ correo 12 · 7 archivados   ✉ whatsapp 3                                  ← la que falló, en su color
//
// Un clic en una decisión la abre en «Contestar», encima. La que no cambió nada es una línea («sin cambios»). Las de antes,
// que contaban lo que hicieron en prosa (`resumen`, `resumenes`) y no traen decisiones, hechos ni barrido, la muestran.
// De cada cosa se dice qué la causó (`por`: «correo de Beto», con el ícono de su fuente y su enlace, si viene). Lo
// que dice cómo se deshace lleva «deshazlo», que se lo pide a quien lo hizo; si no hay a quién pedírselo, dice cómo. Y con
// dónde guardarlo (`feedback`), lo que la persona tiene que decir: «debiste preguntarme», «no hacía falta» (que lo supiera) o
// con sus palabras. Lo que te espera y las vencidas sin propuesta se guardan en la pasada y no se muestran: lo que te
// espera está en Táctica.
//
// Va justo debajo de la franja, quieta como ella. Con algo sin ver, como arriba; con todo visto, tenue y con
// la última («lo hecho 13:00 · visto»), y un clic abre las anteriores: la ventana de las pasadas de un día, vistas o no, la
// más nueva arriba, dibujadas igual (las ya vistas, más tenues), con ‹ › y un selector para pasar a otro día. Abrirla no
// marca nada. El ícono, en el color de los agentes (es trabajo de ellos); lo de una pasada en seco (que solo leyó y dijo lo
// que habría hecho) no se cuenta como hecho: si no hay más, «3 en seco» y el ícono tenue.
// Una fuente que falló se dice en el color de cuidado. Un clic abre la ventana: las pasadas sin ver, la más nueva
// arriba, cada una con su resumen, lo que falló y sus cambios, cada uno con su causa debajo; la que no cambió nada, en una
// línea («sin cambios» y lo que llegó de cada fuente), y no cuenta. Lo que es una dirección (`tarea:T580`) se abre con un
// clic. Al cerrarla, quedan vistas (web/pulso.ts).
//
// Cada cosa trae su mundo (el que resolvió telar: el de su tarea, el que dijo el agente o "" sin clasificar) y cada pasada
// en qué mundos tiene algo sin ver (`sin_ver_en`). Con un mundo puesto, la línea y la ventana muestran solo lo de ese mundo
// y lo sin clasificar (`delMundo`, `paraMundo`): una pasada sin nada de eso no aparece ni cuenta, y las cuentas son las de
// lo que se ve. Con ambos, todo. El resumen de una de antes (sin `resumenes`) puede nombrar lo de cualquier mundo: con un
// mundo puesto, solo si la pasada no trae nada de otro.
//
// Puede haber más de una vista con pasadas: cada una tiene su línea, su ventana y lo visto por su lado. La primera de pulso
// es «lo hecho»; las demás se llaman como su `nombre` (`titulo`). La de un ciclo (`ciclo`, `pasadas = "ciclo"`) es el reporte de
// un proceso nocturno, y su noticia es lo que hay que corregir: su línea dice lo de la última noche, no la suma de varias (son
// los mismos hallazgos cada noche), y en la ventana, debajo de las fuentes, van por carpeta los hallazgos de la validación de las
// tareas y las casillas sin tarea, cada uno con su archivo enlazado:
//
//   ☾  ciclo nocturno · falló correo · 32 por corregir · prueba
//
//   hallazgos ⌄ proyectos/faro  2
//               far-0a35.md  no dice `cierra_cuando`
//   casillas  › proyectos/molino  9                                                       ← plegada: son muchas
//
// Da HTML, como el resto de la página: la línea lleva `data-accion="pulso-abrir"` (la tenue, `pulso-anteriores`; los días
// de las anteriores, `data-pulso-dia`); en la ventana, una dirección
// `data-direccion` y una web `data-web`, que atiende quien la abre. Cómo se ve: media/css/pulso.css.

import type { JsonCambioPasada, JsonCasillaSuelta, JsonCausa, JsonDecisionPasada, JsonDelDia, JsonHallazgo, JsonMarcaVisto, JsonPasada, JsonSinVer, JsonTareaPasada, JsonVisto } from '../cli';
import { esc } from '../estilo';
import { buscar } from '../web/enlaces';
import { I } from '../web/iconos';
import { boton } from './boton';
import { filaCerrada } from './decisiones';
import { deLineas, escribir } from './direccion';
import { item } from './item';
import { filaDecision } from './tactica';
import { pieVentana, type PropsVentana } from './ventana';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** El día de antes de `dia` (AAAA-MM-DD). */
function anterior(dia: string): string {
    const d = new Date(`${dia}T12:00:00`);
    d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Hoy, como AAAA-MM-DD, en la hora de aquí. */
export function hoyLocal(t = Date.now()): string {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Un día dicho desde `hoy`: «hoy», «ayer», «mañana», «16-nov». */
export function diaCorto(dia: string, hoy: string): string {
    if (dia === hoy) return 'hoy';
    if (dia === anterior(hoy)) return 'ayer';
    if (anterior(dia) === hoy) return 'mañana';
    const mes = MESES[Number(dia.slice(5, 7)) - 1];
    return mes ? `${Number(dia.slice(8, 10))}-${mes}` : dia;
}

/** Cuándo empezó una pasada, dicho desde `hoy`: «13:00», «ayer 23:30», «16-nov 13:00». */
export function cuando(id: string, hoy: string): string {
    const dia = id.slice(0, 10), hm = id.slice(11, 16);
    return dia === hoy ? hm : `${diaCorto(dia, hoy)} ${hm}`;
}

/** Cuándo empezó y terminó: «13:00–13:12»; la de la noche que pasa la medianoche, «ayer 23:30–00:12». */
export function tramo(p: JsonPasada, hoy: string): string {
    const ini = cuando(p.id, hoy);
    const t = typeof p.termino === 'string' ? p.termino : '';
    return /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(t) ? `${ini}–${t.slice(11, 16)}` : ini;
}

const n = (l: unknown[] | undefined) => (Array.isArray(l) ? l.length : 0);
const plural = (k: number, una: string, varias: string) => `${k} ${k === 1 ? una : varias}`;

/** Las fuentes que fallaron (las que traen `error`). */
export const fallas = (p: JsonPasada): string[] => (p.fuentes ?? []).filter(f => f && typeof f.error === 'string' && f.error.trim()).map(f => f.fuente);

/** Cuántas de las decisiones que planteó esperan todavía a la persona. */
export const porDecidir = (p: JsonPasada): number => (p.decisiones ?? []).filter(d => d.espera).length;

/** Cuántas fuentes que fallaron son novedad: en la de un ciclo, las de un mundo que falta ver; en las demás, ninguna. */
const fallasNuevas = (p: JsonPasada): number => (p.esquema !== 'ciclo' ? 0
    : (p.fuentes ?? []).filter(f => f?.error?.trim() && (!Array.isArray(p.sin_ver_en) || p.sin_ver_en.includes(f.mundo ?? ''))).length);

/** Los mundos en que se ve una pasada ("" en todos), como `pasadas._donde_se_ve`: los de lo que cambió; sin cambios, sin
 *  clasificar, salvo la de un ciclo, que es de los de sus fuentes. */
const dondeSeVe = (p: JsonPasada): string[] => (p.mundos_cambios?.length ? p.mundos_cambios : p.esquema === 'ciclo' ? p.mundos ?? [''] : ['']);

/** Cuántas cosas cambió una pasada (o lo que se ve de ella): decisiones, tareas, borradores y lo demás hecho; y en un ciclo, lo
 *  que hay que corregir y las fuentes que fallaron. */
export function cuantas(p: JsonPasada): number {
    const t = p.tareas ?? {};
    return n(p.decisiones) + n(t.nuevas) + n(t.avanzadas) + n(t.cerradas) + n(p.borradores) + n(p.hechos)
        + n(p.validacion_tareas?.hallazgos) + n(p.validacion_tareas?.casillas) + fallasNuevas(p);
}

/** Si se lee por sus partes: trae decisiones, hechos o barrido, aunque estén vacíos. Entonces su prosa no se muestra
 *  (`pasadas.por_partes`). */
export const porPartes = (p: JsonPasada): boolean => Array.isArray(p.decisiones) || Array.isArray(p.hechos) || !!p.barrido;

/** Si una pasada (o lo que se ve de ella) cambió algo. */
export const hayCambios = (p: JsonPasada): boolean => cuantas(p) > 0;

/** Por dónde va una pasada en el registro: cuándo llegó; de un telar que no lo dice, su id. */
export const orden = (p: JsonPasada): string => p.llego ?? p.id;
/** Hasta dónde está visto, en ese mismo orden. */
export const hastaDe = (v: JsonMarcaVisto | undefined): string => v?.hasta ?? v?.id ?? '';

/** Quién hizo lo de una pasada, como se nombra: el hilo, el agente o el proceso; sin decirlo, el nombre del resultado. */
export function quienDe(p: JsonPasada, nombre = 'pulso'): string {
    const q = p.quien ?? '';
    if (p.modo !== 'suelto' || !q) return nombre;
    return q === 'persona' ? 'tú' : q.slice(q.indexOf(':') + 1);
}

/** Lo que cambió en una o varias pasadas, en pocas palabras: lo que hay que decidir, las nuevas, las avanzadas, las cerradas, los borradores y lo
 *  demás hecho; si nada, «sin cambios». */
export function cuentas(...ps: JsonPasada[]): string[] {
    const suma = (de: (p: JsonPasada) => unknown[] | undefined) => ps.reduce((k, p) => k + n(de(p)), 0);
    const dice = (k: number, una: string, varias: string) => (k ? plural(k, una, varias) : '');
    const abiertas = ps.reduce((k, p) => k + porDecidir(p), 0);
    const c = [
        abiertas ? `${abiertas} por decidir` : '', dice(suma(p => p.decisiones) - abiertas, 'decisión que ya no espera', 'decisiones que ya no esperan'),
        dice(suma(p => p.tareas?.nuevas), 'nueva', 'nuevas'), dice(suma(p => p.tareas?.avanzadas), 'avanzada', 'avanzadas'),
        dice(suma(p => p.tareas?.cerradas), 'cerrada', 'cerradas'), dice(suma(p => p.borradores), 'borrador', 'borradores'),
        dice(suma(p => p.hechos), 'cosa hecha', 'cosas hechas'),
        dice(suma(p => p.validacion_tareas?.hallazgos), 'hallazgo', 'hallazgos'),
        dice(suma(p => p.validacion_tareas?.casillas), 'casilla sin tarea', 'casillas sin tarea'),
    ].filter(Boolean);
    return c.length ? c : ['sin cambios'];
}

/** Las marcas de una pasada: seco (solo leyó: lo de adentro es lo que habría hecho), de noche, pedida a mano. */
export function marcas(p: JsonPasada): string[] {
    return [p.seco ? (p.esquema === 'ciclo' ? 'prueba' : 'seco') : '', p.modo === 'noche' ? 'noche' : '', p.pedida ? 'pedida' : ''].filter(Boolean);
}

// ── el mundo ────────────────────────────────────────────────────────────────

/** Si una cosa de ese mundo se ve con `mundo` puesto: lo suyo y lo sin clasificar; con ambos (""), todo (web/mundo.ts). */
export const veo = (de: string | undefined, mundo: string): boolean => !mundo || !de || de === mundo;

/** Si una pasada tiene algo sin ver con `mundo` puesto: de ese mundo o sin clasificar; con ambos, de cualquiera. Sin
 *  `sin_ver_en` (de un telar de antes), sí. */
export function sinVerCon(p: JsonPasada, mundo: string): boolean {
    if (!Array.isArray(p.sin_ver_en)) return true;
    return mundo ? p.sin_ver_en.some(k => veo(k, mundo)) : p.sin_ver_en.length > 0;
}

type ConMundo = { mundo?: string } | null | undefined;
/** Los mundos de las cosas de una pasada, si no los trae (`mundos`): [""] si no tiene ninguna. */
function mundosDe(p: JsonPasada): string[] {
    if (Array.isArray(p.mundos)) return p.mundos;
    const t = p.tareas ?? {};
    const cosas: ConMundo[] = [...(p.fuentes ?? []), ...(t.nuevas ?? []), ...(t.avanzadas ?? []), ...(t.cerradas ?? []),
        ...(p.te_esperan ?? []), ...(p.borradores ?? []), ...(p.hechos ?? []), ...(p.decisiones ?? [])];
    const m = new Set([...cosas.map(x => x?.mundo ?? ''), ...Object.values(p.mundos_vencidas ?? {})]);
    return m.size ? [...m] : [''];
}

/** Lo que se ve de una pasada con `mundo` puesto ("" ambos: entera), como `pasadas.para_mundo`: lo que cambió de ese
 *  mundo y sin clasificar que todavía no se ha visto (`sin_ver_en`: lo de un mundo ya mirado con él, y lo sin clasificar
 *  ya visto con cualquiera, no vuelve), sus fuentes de ese mundo y sin clasificar, y sus resúmenes. Con `resumenes`, los
 *  de los mundos que se ven, y `resumen` (neutro: cuenta la pasada entera) solo con ambos y si nada de ella se vio; sin
 *  él (las de antes), el resumen queda solo si la pasada no trae nada de otro mundo. */
export function paraMundo(p: JsonPasada, mundo: string): JsonPasada {
    const sinVer = Array.isArray(p.sin_ver_en) ? p.sin_ver_en : null;
    if (!mundo && !sinVer) return p;
    const nuevo = (m: string | undefined) => veo(m, mundo) && (!sinVer || sinVer.includes(m ?? ''));
    const filtrar = (ve: (m: string | undefined) => boolean) => <T extends ConMundo>(l: T[] | undefined): T[] | undefined =>
        (Array.isArray(l) ? l.filter(x => !x || typeof x !== 'object' || ve(x.mundo)) : l);
    const solo = filtrar(m => veo(m, mundo)), cambio = filtrar(nuevo);
    const v: JsonPasada = { ...p, fuentes: solo(p.fuentes), te_esperan: solo(p.te_esperan), borradores: cambio(p.borradores), hechos: cambio(p.hechos),
        decisiones: cambio(p.decisiones) };
    if (p.tareas && typeof p.tareas === 'object') {
        v.tareas = { ...p.tareas, nuevas: cambio(p.tareas.nuevas), avanzadas: cambio(p.tareas.avanzadas), cerradas: cambio(p.tareas.cerradas) };
    }
    const val = p.validacion_tareas;
    if (val && typeof val === 'object') {
        v.validacion_tareas = { ...val, hallazgos: cambio(val.hallazgos), casillas: cambio(val.casillas) };
        const cuantos = (x: typeof val) => n(x.hallazgos) + n(x.casillas);
        // su fuente contaba también lo que no se ve
        if (cuantos(val) !== cuantos(v.validacion_tareas)) {
            v.fuentes = v.fuentes?.map(f => (f?.fuente === 'validacion-tareas' ? { ...f, llegaron: cuantos(v.validacion_tareas!), nota: '' } : f));
        }
    }
    const de = p.mundos_vencidas ?? {};
    if (Array.isArray(p.vencidas_sin_propuesta)) v.vencidas_sin_propuesta = p.vencidas_sin_propuesta.filter(d => veo(de[d], mundo));
    if (p.resumenes && typeof p.resumenes === 'object') {
        v.resumenes = Object.fromEntries(Object.entries(p.resumenes).filter(([k]) => nuevo(k)));
        const entera = !sinVer || (p.mundos_cambios ?? []).every(m => sinVer.includes(m));
        if (mundo || !entera) v.resumen = '';
    } else if (mundo && mundosDe(p).some(m => m && m !== mundo)) v.resumen = '';
    return v;
}

/** Lo que se ve con `mundo` puesto ("" ambos) de lo que dio `GET /resultados/<clave>/visto`: las pasadas con algo sin ver
 *  de ese mundo o sin clasificar (las que no cambiaron nada, también), con solo lo que se ve de cada una; cuántas son
 *  (`total`) y cuántas cambiaron algo que se ve (`cambios`: `por_mundo` y `con_cambios` cuentan también las que no
 *  llegaron enteras); y hasta cuál vio (lo de ambos o lo de ese mundo, la más nueva). */
export function delMundo(d: JsonSinVer | undefined, mundo: string): { pasadas: JsonPasada[]; total: number; cambios: number; visto?: JsonMarcaVisto } {
    const todas = d?.pasadas ?? [];
    const pasadas = todas.filter(p => sinVerCon(p, mundo)).map(p => paraMundo(p, mundo));
    const conCambios = pasadas.filter(hayCambios).length;
    const dicho = mundo ? d?.por_mundo?.[mundo] : d?.con_cambios;
    // las que no llegaron enteras (más de 40 sin ver): con un mundo, a lo más esas
    const total = pasadas.length + Math.max((d?.total ?? todas.length) - todas.length, 0);
    const suyo = mundo ? d?.vistos?.[mundo] : undefined;
    const visto = suyo?.id && hastaDe(suyo) > hastaDe(d?.visto) ? suyo : d?.visto;
    return { pasadas, total, cambios: Math.max(typeof dicho === 'number' ? dicho : conCambios, conCambios), visto };
}

/** Lo sin ver después de marcar vistas hasta `id` con `mundo` puesto ("" ambos), sin volver a leer: de las que llegan hasta
 *  esa, lo de ese mundo y lo sin clasificar deja de estar sin ver (con ambos, todo), y las que quedan sin nada se van. Las
 *  cuentas de los otros mundos guardan las que no llegaron enteras. `r`, lo que respondió la API. */
export function conVisto(d: JsonSinVer, id: string, mundo: string, r?: JsonVisto): JsonSinVer {
    const antes = d.pasadas ?? [];
    // «hasta esa» es por cuándo llegó cada una: una pasada larga puede haber empezado antes que otra ya vista
    const marcada = antes.find(p => p.id === id);
    const hasta = marcada ? orden(marcada) : id;
    const pasadas = antes
        .map(p => (orden(p) > hasta ? p : { ...p, sin_ver_en: mundo ? (p.sin_ver_en ?? ['']).filter(k => k && k !== mundo) : [] }))
        .filter(p => (p.sin_ver_en ?? ['']).length > 0);
    // las que cambiaron algo sin ver que se ve con `m` ("" ambos)
    const cuenta = (l: JsonPasada[], m: string) => l.filter(p => hayCambios(p) && sinVerCon(p, m)).length;
    // las de `m` que no llegaron enteras siguen ahí si se marcó con otro mundo; con ese o con ambos, se vieron
    const queda = (antes: number | undefined, m: string) => (mundo && m !== mundo
        ? Math.max((antes ?? 0) - cuenta(d.pasadas ?? [], m) + cuenta(pasadas, m), cuenta(pasadas, m)) : cuenta(pasadas, m));
    const por_mundo = d.por_mundo && Object.fromEntries(Object.entries(d.por_mundo).map(([m, k]) => [m, queda(k, m)]));
    const total = mundo ? Math.max((d.total ?? antes.length) - (antes.length - pasadas.length), pasadas.length) : pasadas.length;
    return { ...d, pasadas, total, con_cambios: queda(d.con_cambios, ''), por_mundo, visto: r?.visto ?? d.visto, vistos: r?.vistos ?? d.vistos };
}

/** La prosa de una pasada de antes (lo que se ve: `paraMundo`): su resumen y el de cada mundo, en su orden. La que se lee
 *  por sus partes, ninguna. */
export function resumenes(p: JsonPasada): { mundo: string; texto: string }[] {
    if (porPartes(p)) return [];
    const r = typeof p.resumen === 'string' && p.resumen.trim() ? [{ mundo: '', texto: p.resumen }] : [];
    for (const [m, t] of Object.entries(p.resumenes && typeof p.resumenes === 'object' ? p.resumenes : {})) {
        if (typeof t === 'string' && t.trim()) r.push({ mundo: m, texto: t });
    }
    return r;
}

export interface Linea {
    /** las sin ver, la más nueva primero (como las da `GET /resultados/<clave>/visto`), ya con lo que se ve (`delMundo`) */
    pasadas: readonly JsonPasada[];
    /** cuántas son sin ver (pueden ser más que las que llegaron enteras) */
    total?: number;
    /** cuántas de ellas cambiaron algo (las que cuentan en la línea) */
    cambios?: number;
    /** cómo se llama el resultado: «pulso», que es quien firma una pasada entera */
    nombre?: string;
    /** cómo se llama lo que muestra; de fábrica, «lo hecho» (el registro) */
    titulo?: string;
    /** si es el reporte de un ciclo: la línea dice lo de la última pasada */
    ciclo?: boolean;
    /** AAAA-MM-DD de hoy, para decir «ayer» */
    hoy: string;
    /** el mundo puesto ("" o nada: ambos): con ambos, el resumen de cada mundo va con su nombre */
    mundo?: string;
    /** la tinta de cada mundo (`trabajo` → `cian`), para su nombre */
    colores?: Readonly<Record<string, string>>;
    /** si hay dónde guardar lo que la persona dice de algo hecho: entonces cada cosa lleva sus botones */
    feedback?: boolean;
    /** lo que pasó con lo ya apretado en una cosa (`claveDe`): «pedido a Faro», en vez de su botón */
    dichos?: ReadonlyMap<string, Dicho>;
}

/** Lo que contestó telar a los botones de una cosa: a «deshazlo» y a los del feedback, cada uno por su lado. Lo que falló
 *  se dice en su color y, si vale la pena insistir (`reintentar`), con sus botones al lado. */
export interface Dicho { deshacer?: Contestado; feedback?: Contestado }
export interface Contestado { texto: string; falla?: boolean; reintentar?: boolean }
/** Una cosa de una pasada, para `dichos`. */
export const claveDe = (id: string, cosa: string): string => `${id} ${cosa}`;
/** Uno de los cambios de una pasada, por su lugar en ella (`cosa`). */
export const cosaDe = (p: JsonPasada, cosa: string): JsonCambioPasada | undefined =>
    [...(p.tareas?.nuevas ?? []), ...(p.tareas?.avanzadas ?? []), ...(p.tareas?.cerradas ?? []), ...(p.borradores ?? []), ...(p.hechos ?? [])]
        .find((x: JsonCambioPasada) => x.cosa === cosa);

/** Lo que se dice al cerrar, según el mundo puesto. */
const alCerrar = (mundo?: string) => (mundo ? `al cerrar, queda visto lo de ${mundo} y lo sin clasificar` : 'al cerrar, quedan vistas');

/** Lo sin ver, contado: cuántas decisiones esperan, cuántas otras cosas se hicieron, cuántas dijo una pasada en seco que haría, y de quiénes son (la última
 *  primero). Con más pasadas que las que llegaron enteras, `mas`: son al menos esas. */
export function contar(l: Pick<Linea, 'pasadas' | 'nombre' | 'cambios'>): { decidir: number; hechas: number; secas: number; quienes: string[]; mas: boolean } {
    const con = l.pasadas.filter(hayCambios);
    const suma = (ps: readonly JsonPasada[]) => ps.reduce((k, p) => k + cuantas(p), 0);
    const reales = con.filter(p => !p.seco);
    const decidir = reales.reduce((k, p) => k + porDecidir(p), 0);
    return {
        decidir, hechas: suma(reales) - decidir, secas: suma(con.filter(p => p.seco)), mas: (l.cambios ?? con.length) > con.length,
        quienes: [...new Set((reales.length ? reales : con).map(p => quienDe(p, l.nombre)))],
    };
}

/** «2 por decidir · 7 cosas · 3 en seco», «más de 40 cosas». */
export function cosas(c: ReturnType<typeof contar>): string {
    const mas = c.mas ? 'más de ' : '';
    return [c.decidir ? `${c.decidir} por decidir` : '', c.hechas ? mas + plural(c.hechas, 'cosa', 'cosas') : '', c.secas ? `${c.secas} en seco` : ''].filter(Boolean).join(' · ');
}

/** «Faro», «Faro y pulso», «Faro, Vigía y 2 más». */
function lista(nombres: string[]): string {
    const ve = nombres.length > 3 ? [...nombres.slice(0, 2), `${nombres.length - 2} más`] : nombres;
    return ve.length > 1 ? `${ve.slice(0, -1).join(', ')} y ${ve[ve.length - 1]}` : ve[0] ?? '';
}

/** Lo que falló en la última pasada que leyó fuentes: si la siguiente ya pudo, no se dice. */
const fallaAhora = (ps: readonly JsonPasada[]): string[] => { const p = ps.find(x => n(x.fuentes)); return p ? fallas(p) : []; };

/** Una pasada en una línea, para la ayuda: cuándo, quién y qué. */
function enUna(p: JsonPasada, l: Linea): string {
    const f = p.esquema === 'ciclo' ? fallas(p) : [];
    const que = f.length && cuantas(p) === fallasNuevas(p) ? `falló ${f.join(', ')}` : p.modo === 'suelto' ? (p.hechos ?? []).map(x => x.linea).join(' · ')
        : [cuentas(p).join(' · '), ...(p.decisiones ?? []).filter(d => d.espera).map(d => d.titulo || d.id), ...resumenes(p).map(r => `${r.mundo && !l.mundo ? `${r.mundo}: ` : ''}${r.texto}`),
            ...f.length ? [`falló ${f.join(', ')}`] : []].join('\n   ');
    return `${cuando(p.id, l.hoy)} ${quienDe(p, l.nombre)}${p.seco ? ` (${p.esquema === 'ciclo' ? 'prueba' : 'seco'})` : ''}: ${que}`;
}

const LO_HECHO = 'lo hecho';

/** Lo de la última pasada de un ciclo, en pocas palabras: lo que hay que corregir y lo demás que hizo. Sin nada, ''. */
const loDelCiclo = (ps: readonly JsonPasada[]): string => (ps[0] && cuantas(ps[0]) > fallasNuevas(ps[0]) ? cuentas(ps[0]).join(' · ') : '');

/** Lo que dice el título o el aviso de un ciclo: lo de la última pasada, y lo que falló. */
export const diceElCiclo = (ps: readonly JsonPasada[]): string => {
    const f = ps[0] ? fallas(ps[0]) : [];
    return [f.length ? `falló ${f.join(', ')}` : '', loDelCiclo(ps)].filter(Boolean).join(' · ') || 'nada que corregir';
};

/** La línea de un ciclo: lo que falló, cuánto hay que corregir (los hallazgos y las casillas, juntos: la fila es corta, y la
 *  ventana y la ayuda los dicen aparte), qué más hizo y si fue una prueba, de la última pasada. */
function lineaCiclo(l: Linea): string {
    const con = l.pasadas.filter(hayCambios);
    if (!con.length) return '';
    const ultima = l.pasadas[0], f = fallas(ultima);
    const corregir = n(ultima.validacion_tareas?.hallazgos) + n(ultima.validacion_tareas?.casillas);
    const otras = cuantas(ultima) - corregir - fallasNuevas(ultima);
    const que = [corregir ? `${corregir} por corregir` : '', otras ? `${otras} sin ver` : ''].filter(Boolean).join(' · ') || (f.length ? '' : 'nada que corregir');
    const titulo = l.titulo ?? LO_HECHO;
    const ayuda = `${titulo}${l.mundo ? ` en ${l.mundo}` : ''}: ${l.pasadas.length > 1 ? 'lo de la última vez' : 'lo que encontró'}`
        + con.slice(0, 5).map(p => `\n${enUna(p, l)}`).join('') + (con.length > 5 ? `\ny ${con.length - 5} más` : '')
        + `\nclic: verlo (${alCerrar(l.mundo)})`;
    return `<div class="pulso-linea ciclo${ultima.seco ? ' seco' : ''}" data-accion="pulso-abrir" role="button" title="${esc(ayuda)}">`
        + `<span class="pulso-icono"><span class="i">${I.luna}</span></span>`
        + `<span class="pulso-texto"><span class="pulso-nombre">${esc(titulo)}</span>`
        + (f.length ? ` · <span class="pulso-falla">falló ${esc(f.join(', '))}</span>` : '')
        + (que ? ` · ${esc(que)}` : '')
        + (ultima.seco ? ' · <span class="pulso-marca">prueba</span>' : '') + '</span></div>';
}

/** La línea: lo que los agentes le plantearon para decidir, cuántas otras cosas hicieron que no ha visto, y quiénes. Una pasada que no cambió nada no
 *  cuenta; sin ninguna con cambios, nada. */
export function linea(l: Linea): string {
    if (l.ciclo) return lineaCiclo(l);
    const con = l.pasadas.filter(hayCambios);
    if (!con.length) return '';
    const c = contar(l);
    const real = c.decidir + c.hechas;
    const f = fallaAhora(l.pasadas);
    const TOPE = 5;
    const ayuda = `lo que hicieron los agentes y no has visto${l.mundo ? ` en ${l.mundo}` : ''}: ${cuentas(...con.filter(p => !p.seco || !real)).join(' · ')}`
        + con.slice(0, TOPE).map(p => `\n${enUna(p, l)}`).join('')
        + (con.length > TOPE ? `\ny ${con.length - TOPE} más` : '')
        + `\nclic: verlo (${alCerrar(l.mundo)})`;
    // la fila es corta: lo seco solo se dice cuando no hay más (la ventana y la ayuda lo dicen siempre)
    const cuanto = [c.decidir ? `${c.decidir} por decidir` : '', c.hechas ? `${c.hechas}${c.mas ? '+' : ''} sin ver` : '', real ? '' : `${c.secas} en seco`].filter(Boolean);
    return `<div class="pulso-linea${real ? '' : ' seco'}" data-accion="pulso-abrir" role="button" title="${esc(ayuda)}">`
        + `<span class="pulso-icono"><span class="i">${I.pulso}</span></span>`
        + `<span class="pulso-texto"><span class="pulso-nombre">${esc(l.titulo ?? LO_HECHO)}</span>`
        + cuanto.map(x => ` · ${esc(x)}`).join('')
        + (f.length ? ` · <span class="pulso-falla">falló ${esc(f.join(', '))}</span>` : '')
        + ` · <span class="pulso-quienes">${esc(lista(c.quienes))}</span>`
        + '</span></div>';
}

/** La línea con todo visto: tenue, con la hora de lo último que hay («lo hecho 13:00 · visto»); un clic abre las
 *  anteriores. Sin nada, nada. */
export function lineaVista(l: { ultima?: string; hoy: string; mundo?: string; titulo?: string; ciclo?: boolean }): string {
    if (!l.ultima) return '';
    const titulo = l.titulo ?? LO_HECHO;
    const ayuda = `todo visto${l.mundo ? ` en ${l.mundo}` : ''} · ${l.titulo ? `${titulo}, la última vez` : 'lo último que hicieron los agentes'}: ${cuando(l.ultima, l.hoy)}`
        + '\nclic: las anteriores, por día (verlas no marca nada)';
    return `<div class="pulso-linea visto" data-accion="pulso-anteriores" role="button" title="${esc(ayuda)}">`
        + `<span class="pulso-icono"><span class="i">${l.ciclo ? I.luna : I.pulso}</span></span>`
        + `<span class="pulso-texto"><span class="pulso-nombre">${esc(`${titulo} ${cuando(l.ultima, l.hoy)}`)}</span> · visto</span>`
        + '</div>';
}

// ── la ventana ──────────────────────────────────────────────────────────────

/** Una dirección de objeto (de un tipo que la página conoce: `tarea:T580`), como enlace; lo demás («HABRIA tarea
 *  nueva», un id que todavía no existe), como texto tenue. Vacío, nada. Con `corto`, una web se dice por su sitio
 *  (`mail.google.com`), y entera al pasar encima. */
export function enlace(id: string, corto = false): string {
    const t = (id ?? '').trim();
    if (!t) return '';
    const h = buscar(t);
    if (h.length === 1 && h[0].i === 0 && h[0].j === t.length) {
        if (h[0].tipo === 'direccion') return `<a class="pulso-dir" data-direccion="${esc(t)}" title="abrir ${esc(t)}">${esc(t)}</a>`;
        if (h[0].tipo === 'web') {
            let sitio = t;
            try { if (corto) sitio = new URL(t).host || t; } catch { /* queda entera */ }
            return `<a class="pulso-dir" data-web="${esc(t)}" title="${corto ? esc(t) : 'abrir en otra pestaña'}">${esc(sitio)}</a>`;
        }
    }
    return `<span class="pulso-id">${esc(t)}</span>`;
}

const fila = (partes: string[], clase = '') => `<div class="pulso-fila${clase ? ` ${clase}` : ''}">${partes.filter(Boolean).join(' ')}</div>`;
const tenue = (t: string) => `<span class="pulso-tenue">${esc(t)}</span>`;

/** El ícono de una fuente (`fuente` de una causa o de las fuentes de la pasada): el correo, el WhatsApp, una minuta, lo
 *  que dijo la persona; otra, un punto. */
export function iconoFuente(fuente: string | undefined): string {
    const f = (fuente ?? '').toLowerCase();
    if (f.startsWith('correo')) return I.correo;
    if (f.startsWith('whatsapp')) return I.conversacion;
    if (f.startsWith('minuta')) return I.documento;
    if (/^(persona|respuesta|dictado)/.test(f)) return I.persona;
    return I.punto;
}

/** Lo que causó un cambio, debajo de él y tenue: el ícono de su fuente, `por` y su enlace (en un borrador, el enlace es el
 *  del borrador: va en su fila). Sin `por` (una pasada de antes de la causa), nada. */
function causa(c: JsonCausa, conEnlace = true): string {
    const por = typeof c.por === 'string' ? c.por.trim() : '';
    if (!por) return '';
    const titulo = typeof c.fuente === 'string' && c.fuente ? ` title="${esc(c.fuente)}"` : '';
    return `<div class="pulso-causa"><span class="i"${titulo}>${iconoFuente(c.fuente)}</span> ${esc(por)}`
        + (conEnlace && typeof c.enlace === 'string' && c.enlace.trim() ? ` ${enlace(c.enlace, true)}` : '') + '</div>';
}

type Opciones = Pick<Linea, 'mundo' | 'colores' | 'nombre' | 'feedback' | 'dichos'>;

/** Lo que la persona puede hacer con una cosa ya hecha, debajo de su causa: pedir que se deshaga, si dice cómo y hay a quién
 *  pedírselo (un hilo o un agente; si no, se dice cómo), y lo que tiene que decir, si hay dónde guardarlo. Los botones
 *  llevan la pasada y su cosa; los atiende web/pulso.ts. Una pasada en seco no hizo nada: sin botones. */
export function acciones(p: JsonPasada, x: JsonCambioPasada, o: Opciones = {}): string {
    if (p.seco || !x.cosa) return '';
    const dicho = o.dichos?.get(claveDe(p.id, x.cosa));
    const datos = (d: Record<string, string>) => ({ ...d, 'pulso-id': p.id, 'pulso-cosa': x.cosa! });
    const como = typeof x.deshacer === 'string' ? x.deshacer.trim() : '';
    const seDijo = (c: Contestado) => `<span class="${c.falla ? 'pulso-falla' : 'pulso-tenue'}">${esc(c.texto)}</span>`;
    const partes: string[] = [];
    if (dicho?.deshacer) partes.push(seDijo(dicho.deshacer));
    if (dicho?.deshacer && !dicho.deshacer.reintentar) { /* ya se pidió, o no hay a quién */ }
    else if (como && /^(hilo|agente):/.test(p.quien ?? '')) {
        partes.push(boton({ texto: 'deshazlo', icono: I.deshacer, datos: datos({ 'pulso-deshacer': '' }),
            ayuda: `se lo pide a ${(p.quien ?? '').replace(/^\w+:/, '')}: ${como}` }));
    } else if (como) partes.push(tenue(`se deshace así: ${como}`));
    if (dicho?.feedback) partes.push(seDijo(dicho.feedback));
    if (o.feedback && (!dicho?.feedback || dicho.feedback.reintentar)) {
        // con el mouse, sus íconos al borde de la cosa, al pasar encima; en el teléfono, su palabra (media/css/pulso.css)
        const dice = (juicio: string, texto: string, simbolo: string, ayuda: string) =>
            boton({ texto, simbolo, corto: texto, tono: 'callado', datos: datos({ 'pulso-feedback': juicio }), ayuda: `${texto}: ${ayuda}` });
        partes.push(`<span class="pulso-dice">${dice('debiste-preguntar', 'debiste preguntarme', I.persona, 'esto lo decidías tú. Queda en los criterios que leen los agentes')
            }${dice('no-hacia-falta', 'no hacía falta', I.silencio, 'no hacía falta que lo supiera, bastaba la historia. Queda en los criterios que leen los agentes')
            }${dice('', 'otra cosa…', I.editar, 'con tus palabras')}</span>`);
    }
    return partes.length ? `<div class="pulso-acciones">${partes.join('')}</div>` : '';
}

/** Qué clase de cambio es, en su ranura: el ícono, su tinta y cómo se llama (al pasar encima). */
interface Clase { icono: string; tono: string; nombre: string }
const NUEVA: Clase = { icono: I.nuevo, tono: 'acento', nombre: 'tarea nueva' };
const AVANZADA: Clase = { icono: I.adelante, tono: 'acento', nombre: 'tarea avanzada' };
const HECHO: Clase = { icono: I.accion, tono: 'agente', nombre: 'hecho' };
const BORRADOR: Clase = { icono: I.borrador, tono: 'agente', nombre: 'borrador: falta que lo mandes' };
const BARRIDO: Clase = { icono: I.reloj, tono: 'tenue', nombre: 'barrido de las tareas vencidas' };
const COBERTURA: Clase = { icono: I.consolidar, tono: 'tenue', nombre: 'cuántas de sus tareas llevaba revisadas cada agente' };
/** Una cerrada: con su visto si se hizo; caduca o descartada, no se hizo. */
const cerrada = (como?: string): Clase => (!como || como === 'hecha' ? { icono: I.hecha, tono: 'exito', nombre: 'tarea cerrada: hecha' }
    : { icono: I.descartar, tono: 'tenue', nombre: `tarea cerrada: ${como}` });

const clase = (c: Clase) => `<span class="pulso-clase tono-${c.tono}" title="${esc(c.nombre)}"><span class="i">${c.icono}</span></span>`;
const cambio = (fila_: string, causa_: string, acciones_ = '', c?: Clase) => (c
    ? `<div class="pulso-cambio con-clase">${clase(c)}<div class="pulso-cambio-texto">${fila_}${causa_}${acciones_}</div></div>`
    : `<div class="pulso-cambio">${fila_}${causa_}${acciones_}</div>`);

function tareas(p: JsonPasada, l: JsonTareaPasada[] | undefined, o: Opciones, c: (t: JsonTareaPasada) => Clase): string {
    // cómo se cerró, escrito solo si no es lo de siempre: un visto ya dice hecha
    return (l ?? []).map(t => cambio(fila([enlace(t.id), t.como && t.como !== 'hecha' ? tenue(t.como) : '', esc(t.linea ?? '')]), causa(t), acciones(p, t, o), c(t))).join('');
}

/** Lo hecho que no es una tarea ni un borrador: qué, y sobre qué objeto. */
const hechos = (p: JsonPasada, o: Opciones, c?: Clase): string =>
    (p.hechos ?? []).map(x => cambio(fila([esc(x.linea ?? ''), enlace(x.id)]), causa(x), acciones(p, x, o), c)).join('');

const borradores = (p: JsonPasada, o: Opciones): string => (p.borradores ?? []).map(b => cambio(
    fila([esc(b.para), b.asunto ? `· ${esc(b.asunto)}` : '', enlace(b.enlace), enlace(b.tarea)]), causa(b, false), acciones(p, b, o), BORRADOR)).join('');

/** El barrido de vencidas, en números: «12 vencidas · 3 cerradas · 9 vivas». */
function numerosDelBarrido(p: JsonPasada): string {
    const b = p.barrido;
    if (!b || !b.revisadas) return '';
    return [plural(b.revisadas, 'vencida', 'vencidas'), b.cerradas ? plural(b.cerradas, 'cerrada', 'cerradas') : '', b.vivas ? plural(b.vivas, 'viva', 'vivas') : ''].filter(Boolean).join(' · ');
}
const barrido = (p: JsonPasada): string => { const t = numerosDelBarrido(p); return t ? cambio(fila([tenue(t)]), '', '', BARRIDO) : ''; };

/** Cuántas de sus tareas llevaba revisadas cada agente al llegar la pasada, en una línea tenue: «revisadas hoy: Norte 42 de 120 · Sur 41
 *  de 41», el que las revisó todas en el tono de lo cumplido. «Hoy» es el día en que se contó (la de anoche, vista hoy, dice «ayer»).
 *  Un clic abre «tareas › barrido» (web/pulso.ts). Sin `cobertura` (las de antes), nada. */
function cobertura(p: JsonPasada, hoy: string, o: Opciones): string {
    const c = p.cobertura;
    if (!c || !Array.isArray(c.duenos) || !c.duenos.length) return '';
    const dia = diaCorto(c.hoy, hoy);
    const duenos = c.duenos.map(d => `<span${d.revisadas >= d.tareas ? ' class="tono-exito"' : ''}>${esc(`${d.dueno || 'sin decir cuál agente'} ${d.revisadas} de ${d.tareas}`)}</span>`).join(' · ');
    const ayuda = ['cuántas de sus tareas llevaba revisadas cada agente cuando llegó esta pasada', o.mundo ? 'cuenta las de todos los mundos' : '',
        c.fallas?.length ? `no se pudo leer todo: ${c.fallas.join(' · ')}` : '', 'clic: tareas › barrido, como va ahora'].filter(Boolean).join('\n');
    return cambio(fila([`<a class="pulso-cobertura" data-pulso-barrido="" title="${esc(ayuda)}">revisadas ${/^\d/.test(dia) ? 'el ' : ''}${esc(dia)}: ${duenos}</a>`]), '', '', COBERTURA);
}

/** Hasta cuándo se contesta, dicho desde hoy: «vence hoy 18:00», «vence el 24-nov». */
function plazo(vence: string | undefined, hoy: string): string {
    if (!vence) return '';
    const d = diaCorto(vence.slice(0, 10), hoy);
    return `${vence.slice(0, 10) < hoy ? 'venció' : 'vence'} ${/^\d/.test(d) ? 'el ' : ''}${d}${d === 'hoy' && vence.length > 10 ? ` ${vence.slice(11, 16)}` : ''}`;
}

/** El círculo de su línea: la urgencia con que se planteó, como en su pestaña. */
const PESO: Record<string, 'alto' | 'medio' | 'bajo' | undefined> = { alta: 'alto', media: 'medio', baja: 'bajo' };

/** Una decisión que planteó la pasada, como está ahora: la que espera, con su línea de siempre (un clic, «Contestar»); la
 *  que ya no, cómo se cerró; la que no se encuentra, su dirección. */
export function decision(d: JsonDecisionPasada, hoy: string): string {
    if (d.cierre) {
        const c = d.cierre;
        return filaCerrada({ id: d.id, titulo: d.titulo || d.id, como: c.como, por: c.por, deElla: c.de_ella, dicho: c.dicho, cuando: c.cuando ? cuando(c.cuando, hoy) : '' });
    }
    if (!d.espera) {
        return item({ accion: 'tactica-ver', datos: { valor: d.id }, clases: ['tac-decision'], inicio: [null], titulo: d.id, apagada: true,
            ayuda: 'telar no encuentra esta decisión en los repositorios de aquí: no sé si te espera' });
    }
    const vence = plazo(d.vence, hoy), peso = PESO[d.urgencia ?? ''];
    return filaDecision({
        id: d.id, titulo: d.titulo || d.id, motivos: d.motivos?.map(m => m.texto), cortos: d.motivos?.map(m => m.id),
        ...d.tarea ? { tarea: { titulo: d.tarea_titulo || d.tarea, direccion: d.tarea } } : {},
        ...peso ? { peso: { nivel: peso, urgencia: true } } : {},
        ...d.de ? { de: d.de.replace(/^(agente|hilo):/, '') } : {}, ...vence ? { porque: { texto: vence } } : {},
    });
}

/** Las decisiones de una pasada: primero las que esperan. */
const decisiones = (p: JsonPasada, hoy: string): string =>
    [...(p.decisiones ?? [])].sort((a, b) => Number(!!b.espera) - Number(!!a.espera)).map(d => decision(d, hoy)).join('');

/** Lo que llegó de cada fuente, en números, con su ícono; la que falló, en su color y con por qué al pasar encima. */
function fuentes(p: JsonPasada): string {
    return (p.fuentes ?? []).filter(f => f && f.fuente).map(f => {
        const error = typeof f.error === 'string' ? f.error.trim() : '';
        const nota = typeof f.nota === 'string' ? f.nota.trim() : '';
        const archivados = Number(f.archivados) || 0;
        const que = error ? `falló ${f.fuente}` : `${f.fuente} ${Number(f.llegaron) || 0}${archivados ? ` · ${archivados} ${archivados === 1 ? 'archivado' : 'archivados'}` : ''}`;
        const ayuda = [error, nota].filter(Boolean).join('\n');
        return `<span class="pulso-fuente${error ? ' pulso-falla' : ''}"${ayuda ? ` title="${esc(ayuda)}"` : ''}><span class="i">${iconoFuente(f.fuente)}</span> ${esc(que)}</span>`;
    }).join(' ');
}

/** Por qué falló cada fuente, escrito: en un ciclo es la noticia, y en un título no se ve. */
const motivos = (p: JsonPasada): string => (p.esquema !== 'ciclo' ? '' : (p.fuentes ?? []).filter(f => f?.error?.trim())
    .map(f => `<div class="pulso-motivo"><span class="pulso-falla">${esc(f.fuente)}</span> ${esc(f.error!.trim())}</div>`).join(''));

/** Hasta cuántas filas de hallazgos (o de casillas) se ven sin abrir su carpeta. */
export const TOPE_ABIERTAS = 6;

/** Unas filas por carpeta, en el orden en que vienen: abiertas las que caben en el tope, plegadas las demás. */
function porCarpeta<T>(lista: T[], carpeta: (x: T) => string, dibujar: (x: T) => string): string {
    const de = new Map<string, T[]>();
    for (const x of lista) { const c = carpeta(x); de.set(c, [...de.get(c) ?? [], x]); }
    let van = 0;
    return [...de].map(([c, xs]) => {
        const abierta = van + xs.length <= TOPE_ABIERTAS;
        if (abierta) van += xs.length;
        return `<details class="pulso-carpeta"${abierta ? ' open' : ''}><summary><span class="pulso-carpeta-nombre">${esc(c || '.')}</span> ${tenue(String(xs.length))}</summary>${xs.map(dibujar).join('')}</details>`;
    }).join('');
}

const nombreDe = (ruta: string): string => ruta.slice(ruta.lastIndexOf('/') + 1);
/** Un archivo como enlace, por su nombre: lo abre en el visor. Con `linea`, la dice y va en su dirección. */
function enlaceArchivo(ruta: string, linea = 0, dice = true): string {
    const dir = deLineas(escribir('archivo', ruta), linea);
    return `<a class="pulso-dir" data-direccion="${esc(dir)}" title="${esc(`abrir ${ruta}`)}">${esc(nombreDe(ruta) + (linea && dice ? `:${linea}` : ''))}</a>`;
}

/** Lo que falta corregir en las tareas, por la carpeta de su proyecto: el archivo, el id si no es el del archivo, y qué. */
const hallazgos = (l: JsonHallazgo[] | undefined): string => porCarpeta(l ?? [],
    // la carpeta de tareas, por la de su proyecto
    h => h.archivo.replace(/\/?[^/]*$/, '').replace(/(^|\/)tareas$/, ''),
    // en un README, la línea la dice el motivo («línea 9: …»)
    h => fila([enlaceArchivo(h.archivo, Number(/^línea (\d+):/.exec(h.motivo)?.[1] ?? 0), false),
        h.id && nombreDe(h.archivo) !== `${h.id}.md` ? tenue(h.id) : '', esc(h.motivo)]));

/** Las casillas abiertas que no enlazan a una tarea, por carpeta: el documento con su línea, y lo que dice. */
const casillas = (l: JsonCasillaSuelta[] | undefined): string =>
    porCarpeta(l ?? [], c => c.carpeta, c => fila([enlaceArchivo(c.archivo, c.linea), esc(c.texto)]));

function grupo(nombre: string, cuerpo: string, mas = '', clase = nombre): string {
    return cuerpo ? `<div class="pulso-grupo ${clase}"><div class="pulso-grupo-nombre">${esc(nombre)}</div><div class="pulso-grupo-filas${mas}">${cuerpo}</div></div>` : '';
}

/** Un resumen: con ambos, el de un mundo con su nombre en su color. */
function resumen(r: { mundo: string; texto: string }, o: Pick<Linea, 'mundo' | 'colores'>): string {
    const color = r.mundo ? o.colores?.[r.mundo] : '';
    const rotulo = r.mundo && !o.mundo
        ? `<span class="pulso-mundo"${color ? ` style="--mundo-c: var(--${esc(color)})"` : ''}>${esc(r.mundo)}</span> ` : '';
    return `<div class="pulso-resumen">${rotulo}${esc(r.texto)}</div>`;
}

/** Quién y cuándo. El nombre de un hilo o un agente lo abre. */
function autor(p: JsonPasada, nombre?: string): string {
    const q = quienDe(p, nombre);
    const m = /^(hilo|agente):(.+)$/s.exec(p.quien ?? '');
    // lo que un id no puede llevar tal cual va escapado (telar.direcciones)
    const dir = m ? `${m[1]}:${m[2].replace(/[%@\s`'"<>()[\]{},;]/g, c => encodeURIComponent(c).replace(/['()]/g, x => `%${x.charCodeAt(0).toString(16).toUpperCase()}`))}` : '';
    return dir ? `<a class="pulso-dir pulso-quien" data-direccion="${esc(dir)}" title="${esc(`abrir ${dir}`)}">${esc(q)}</a>` : `<span class="pulso-quien">${esc(q)}</span>`;
}

const cabecera = (p: JsonPasada, hoy: string, nombre?: string, mas = '') =>
    `<div class="pulso-cab"><span class="pulso-icono"><span class="i">${p.esquema === 'ciclo' ? I.luna : I.pulso}</span></span>${autor(p, nombre)}<span class="pulso-cuando">${esc(tramo(p, hoy))}</span>`
    + marcas(p).map(x => `<span class="pulso-marca">${esc(x)}</span>`).join('') + mas + '</div>';

/** Una pasada (lo que se ve: `paraMundo`). La suelta: quién y cuándo, y lo que hizo. Con cambios: cuándo y sus marcas, y lo que hay que
 *  decidir, las tareas, lo hecho y las fuentes (de una de antes, su prosa arriba). Sin cambios, una línea: cuándo, «sin
 *  cambios», el barrido y lo que llegó de cada fuente (y lo que falló); y debajo, la cobertura. */
export function pasada(p: JsonPasada, hoy: string, o: Opciones & { vista?: boolean } = {}): string {
    const vista = `${p.esquema === 'ciclo' ? ' ciclo' : ''}${o.vista ? ' vista' : ''}`;
    if (p.modo === 'suelto') {
        return `<section class="pulso-pasada suelta${vista}">${cabecera(p, hoy, o.nombre)}<div class="pulso-sueltos">${hechos(p, o)}</div></section>`;
    }
    if (!hayCambios(p)) {
        const llegaron = [numerosDelBarrido(p), ...(p.fuentes ?? []).filter(f => f && f.fuente).map(f => `${f.fuente} ${Number(f.llegaron) || 0}`)].filter(Boolean).join(' · ');
        const f = fallas(p);
        return `<section class="pulso-pasada sin-cambios${p.seco ? ' seco' : ''}${vista}">`
            + cabecera(p, hoy, o.nombre, `<span class="pulso-sin">${p.esquema === 'ciclo' ? 'nada que corregir' : 'sin cambios'}</span>${llegaron ? tenue(llegaron) : ''}`
                + (f.length ? `<span class="pulso-falla">falló ${esc(f.join(', '))}</span>` : ''))
            + cobertura(p, hoy, o) + '</section>';
    }
    const t = p.tareas ?? {};
    return `<section class="pulso-pasada${p.seco ? ' seco' : ''}${vista}">`
        + cabecera(p, hoy, o.nombre)
        + resumenes(p).map(r => resumen(r, o)).join('')
        // `tactica`: las líneas de una decisión se acomodan al ancho como en su pestaña (media/css/tactica.css)
        + grupo('decidir', decisiones(p, hoy), ' tactica')
        + grupo('tareas', tareas(p, t.nuevas, o, () => NUEVA) + tareas(p, t.avanzadas, o, () => AVANZADA) + tareas(p, t.cerradas, o, x => cerrada(x.como)) + barrido(p) + cobertura(p, hoy, o))
        + grupo('hecho', hechos(p, o, HECHO) + borradores(p, o))
        + grupo('fuentes', fuentes(p) + motivos(p))
        + grupo('hallazgos', hallazgos(p.validacion_tareas?.hallazgos))
        + grupo('casillas', casillas(p.validacion_tareas?.casillas), '', 'sueltas')
        + '</section>';
}

export interface Ventana extends Linea {
    /** hasta cuál vio, si alguna */
    visto?: { id?: string };
}

/** La ventana con lo sin ver, lo último arriba (`abrirVentana`, web/ventana.ts). El título cuenta las cosas; con un mundo
 *  puesto, lo dice. */
export function ventanaPulso(v: Ventana): PropsVentana {
    const total = v.total ?? v.pasadas.length;
    const faltan = total - v.pasadas.length;
    const ayuda = [v.visto?.id ? `visto hasta ${cuando(v.visto.id, v.hoy)}` : '', alCerrar(v.mundo),
        faltan > 0 ? `aquí las ${v.pasadas.length} últimas anotaciones de ${total}` : ''].filter(Boolean).join(' · ');
    return {
        lugar: 'centrada', clase: 'pulso',
        titulo: [v.titulo ?? LO_HECHO, v.mundo, v.ciclo ? diceElCiclo(v.pasadas) : cosas(contar(v))].filter(Boolean).join(' · '),
        ayuda,
        cuerpo: v.pasadas.map(p => pasada(p, v.hoy, v)).join('') || '<div class="ventana-vacia">nada sin ver</div>',
        pie: pieVentana([{ texto: 'listo', tecla: '⎋', accion: 'listo', tono: 'callado' }]),
    };
}

// ── las anteriores ──────────────────────────────────────────────────────────

/** Lo que se ve de las pasadas de un día con `mundo` puesto ("" ambos), vistas o no (`GET /resultados/<clave>/pasadas`):
 *  las que cambiaron algo de ese mundo o sin clasificar, y las que no cambiaron nada; de cada una, todo lo de ese mundo y
 *  lo sin clasificar, visto o no (`paraMundo` sin `sin_ver_en`), y si ya se vio todo lo que se ve de ella (`vista`). */
export function delDia(d: JsonDelDia | undefined, mundo: string): { pasada: JsonPasada; vista: boolean }[] {
    return (d?.pasadas ?? [])
        .filter(p => !mundo || dondeSeVe(p).some(k => veo(k, mundo)))
        .map(p => ({ pasada: paraMundo({ ...p, sin_ver_en: undefined }, mundo), vista: !sinVerCon(p, mundo) }));
}

export interface Anteriores {
    /** el día que se muestra (AAAA-MM-DD) y los que hay, el más nuevo primero */
    dia: string;
    dias: readonly string[];
    /** las de ese día, ya con lo que se ve (`delDia`), la más nueva primero */
    pasadas: readonly { pasada: JsonPasada; vista: boolean }[];
    nombre?: string;
    titulo?: string;
    hoy: string;
    mundo?: string;
    colores?: Readonly<Record<string, string>>;
    /** mientras se lee otro día */
    leyendo?: boolean;
    /** lo que no se pudo leer */
    error?: string;
    feedback?: boolean;
    dichos?: ReadonlyMap<string, Dicho>;
}

/** Los días: ‹ (el de antes) y › (el de después), y un selector con todos. Cada uno lleva `data-pulso-dia`. */
function dias(a: Anteriores): string {
    const i = a.dias.indexOf(a.dia);
    const antes = i >= 0 ? a.dias[i + 1] : a.dias[0];
    const despues = i > 0 ? a.dias[i - 1] : '';
    const flecha = (dia: string | undefined, signo: string, que: string) => (dia
        ? `<button type="button" class="pulso-dia-ir" data-pulso-dia="${esc(dia)}" title="${esc(`${que}: ${diaCorto(dia, a.hoy)}`)}">${signo}</button>`
        : `<button type="button" class="pulso-dia-ir" disabled title="${esc(`no hay ${que}`)}">${signo}</button>`);
    const opciones = (a.dias.includes(a.dia) ? a.dias : [a.dia, ...a.dias])
        .map(d => `<option value="${esc(d)}"${d === a.dia ? ' selected' : ''}>${esc(diaCorto(d, a.hoy))}</option>`).join('');
    return `<span class="pulso-dias">${flecha(antes, '‹', 'el día anterior')}`
        + `<select class="pulso-dia" data-pulso-dia="" title="otro día">${opciones}</select>`
        + `${flecha(despues, '›', 'el día siguiente')}</span>`;
}

/** La ventana de las anteriores: las pasadas de un día, la más nueva arriba, dibujadas como las sin ver (`pasada`), las ya
 *  vistas más tenues; arriba a la derecha, los días. Cerrarla no marca nada. */
export function ventanaAnteriores(a: Anteriores): PropsVentana {
    const vistas = a.pasadas.filter(x => x.vista).length;
    const cuantas = a.pasadas.length; // las pasadas enteras y lo suelto
    const ayuda = [cuantas ? plural(cuantas, 'anotación', 'anotaciones') : '', cuantas && vistas < cuantas ? `${cuantas - vistas} sin ver` : '',
        a.mundo ? `lo de ${a.mundo} y lo sin clasificar` : '', 'verlas no marca nada'].filter(Boolean).join(' · ');
    const cuerpo = a.error ? `<div class="ventana-vacia pulso-falla">${esc(a.error)}</div>`
        : a.pasadas.map(x => pasada(x.pasada, a.hoy, { ...a, vista: x.vista })).join('')
            || `<div class="ventana-vacia">${a.leyendo ? 'leyendo…' : 'nada ese día'}</div>`;
    return {
        lugar: 'centrada', clase: `pulso anteriores${a.leyendo ? ' leyendo' : ''}`,
        titulo: `${a.titulo ?? LO_HECHO}${a.mundo ? ` · ${a.mundo}` : ''} · anteriores`,
        ayuda,
        herramientas: a.dias.length || a.dia ? dias(a) : '',
        cuerpo,
        pie: pieVentana([{ texto: 'listo', tecla: '⎋', accion: 'listo', tono: 'callado' }]),
    };
}
