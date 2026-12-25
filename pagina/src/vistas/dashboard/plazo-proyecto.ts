// El estado efectivo de un proyecto y lo que dice su plazo, como los muestra la fila de la pestaña de proyectos
// (proyectos.ts, `filaProyecto`): en qué sección va (en ejecución, por partir, en cierre, pausado, terminado, cerrado),
// de dónde sale eso, el círculo de su fase y la fecha que se ve («→ 22-dic», «venció 8-nov»). El estado propio (el que
// la persona escribió a mano en su documento, telar.estado_propio) manda; lo de su fuente queda en `estado_fuente`, y si
// no calza se dice (`desacuerdo`). Puro, sin la página: lo usa la pestaña de proyectos, y lo prueba npm run
// prueba:proyectos.

import type * as cli from '../../cli';
import type { Pieza } from '../../componentes/item';
import * as S from '../../componentes/senales';
import { normalizar } from '../../estilo';
import { diaCorto } from '../../web/dias';

export { diaCorto };
/** Hoy, en AAAA-MM-DD de esta máquina. */
export const hoyIso = (): string => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Las secciones de la lista, en su orden: una por estado efectivo. Las dos primeras piden atención directa; en
 *  cierre, el proyecto todavía corre pero ya se está entregando y cerrando, y va debajo. */
export type Seccion = 'curso' | 'partir' | 'cierre' | 'pausado' | 'terminado' | 'cerrado';
export const SECCIONES: [Seccion, string][] = [['curso', 'en ejecución'], ['partir', 'por partir'], ['cierre', 'en cierre'],
    ['pausado', 'pausados'], ['terminado', 'terminados'], ['cerrado', 'cerrados']];
/** Cada estado efectivo en singular: la columna estado y el detalle. */
export const NOMBRE_SECCION: Record<Seccion, string> = { curso: 'en ejecución', partir: 'por partir', cierre: 'en cierre', pausado: 'pausado', terminado: 'terminado', cerrado: 'cerrado' };

/** Si la fase de un plazo es la de cierre («cierre», «en cierre», «cerrando»). */
export const enCierre = (etapa: string | undefined): boolean => /^(en )?(cierre|cerrando)/.test(normalizar(etapa ?? ''));

/** Una unidad se da por cerrada por su arquetipo («proyecto cerrado»): se esconde salvo que se pidan. */
export const esCerrado = (p: cli.JsonProyecto): boolean => /cerrad/i.test(p.arquetipo);

/** El estado efectivo que dice el documento (su fila Estado, la que escribe el gestor de proyectos o una persona),
 *  como sección; "" si no dice uno conocido. */
export function efectivo(estado: string): Seccion | '' {
    const e = normalizar(estado);
    if (/^por partir/.test(e)) return 'partir';
    if (/^(activo|en curso|en ejecucion)/.test(e)) return 'curso';
    if (/^(en cierre|cerrando)/.test(e)) return 'cierre';
    if (/^(pausad|en pausa)/.test(e)) return 'pausado';
    if (/^(terminad|entregad)/.test(e)) return 'terminado';
    if (/^(cerrad|perdid|finalizad)/.test(e)) return 'cerrado';
    return '';
}

/** La sección de cada clase de estado (la de un valor de la lista del estado propio, telar.campos): en preparación, por
 *  partir; en curso, en ejecución; en pausa, pausado; terminada, terminado; descartada, cerrado. */
const SECCION_CLASE: Record<string, Seccion> = { idea: 'partir', preparacion: 'partir', curso: 'curso', pausa: 'pausado', terminada: 'terminado', descartada: 'cerrado' };
/** La clase de cada sección: con qué se compara lo que dice la fuente. */
const CLASE_SECCION: Record<Seccion, string> = { partir: 'preparacion', curso: 'curso', cierre: 'curso', pausado: 'pausa', terminado: 'terminada', cerrado: 'terminada' };

/** La sección de un estado propio: la de su clase, afinada por su nombre cuando dice una de la misma clase («cerrado» es
 *  terminada, como «terminado», pero va con los cerrados; «en cierre» va en curso, en su sección). Sin clase, la de su
 *  nombre; si no se entiende, en ejecución. */
export function seccionPropia(ep: Pick<cli.JsonEstadoPropio, 'nombre' | 'valor' | 'clase'>): Seccion {
    const porNombre = efectivo(ep.nombre) || efectivo(ep.valor);
    const porClase = SECCION_CLASE[ep.clase];
    if (!porClase) return porNombre || 'curso';
    return porNombre && CLASE_SECCION[porNombre] === CLASE_SECCION[porClase] ? porNombre : porClase;
}

/** Lo que dice la fila Estado de su documento, sin el estado propio (que la lista lleva en `estado`). */
const deDocumento = (p: cli.JsonProyecto): { estado: string; completo: string } =>
    p.estado_fuente ? { estado: p.estado_fuente.estado, completo: p.estado_fuente.completo } : { estado: p.estado ?? '', completo: p.estado_completo ?? '' };

/** La sección que le da su fuente, sin el estado propio: su plazo, el de su gestor de proyectos (terminado o cancelado,
 *  cerrado; uno que parte después de hoy, por partir; uno en su fase de cierre, en cierre; los demás, en ejecución, diga
 *  lo que diga su fase: la de un gestor se atrasa, y un proyecto que ya se ejecuta puede seguir en preparación). No
 *  depende de que la copia del documento esté al día. Sin plazo, lo que dice la fila Estado de su documento. */
export function seccionFuente(p: cli.JsonProyecto, hoy = hoyIso()): Seccion {
    const pl = p.plazo;
    if (pl) return pl.estado === 'hecho' || pl.estado === 'cancelado' ? 'cerrado' : pl.inicio > hoy ? 'partir' : enCierre(pl.etapa) ? 'cierre' : 'curso';
    return efectivo(deDocumento(p).estado) || 'curso';
}

/** En qué sección va un proyecto, por su estado efectivo: el propio, si su documento lo dice (telar.estado_propio:
 *  manda), y si no el de su fuente (`seccionFuente`). Uno de un arquetipo de cerrados, cerrado. */
export function seccionDe(p: cli.JsonProyecto, hoy = hoyIso()): Seccion {
    if (esCerrado(p)) return 'cerrado';
    if (p.estado_propio) return seccionPropia(p.estado_propio);
    return seccionFuente(p, hoy);
}

/** «el PMO dice: desarrollo, venció el 23-nov» si el estado propio no calza con lo que dice su fuente, «el PMO dice:
 *  23-nov» si el plazo propio no calza con el suyo, y los dos juntos («…; plazo 23-nov»); "" si calza o no hay. Va en el globo de la fila y en el detalle, para ir a corregirlo allá. */
export function desacuerdo(p: cli.JsonProyecto): string {
    const ep = p.estado_propio, pp = p.plazo_propio;
    const partes = [ep && !ep.calza ? ep.dice || 'otra cosa' : '', pp && !pp.calza ? `${ep && !ep.calza ? 'plazo ' : ''}${pp.dice}` : ''].filter(Boolean);
    return partes.length ? `${ep?.fuente || pp?.fuente || 'su fuente'} dice: ${partes.join('; ')}` : '';
}

/** «a mano desde 26-nov: el cliente lo dio por cerrado»: de dónde sale un estado propio, en palabras; "" si no hay. */
export function aMano(p: cli.JsonProyecto): string {
    const ep = p.estado_propio;
    if (!ep) return '';
    return `a mano${ep.desde ? ` desde ${diaCorto(ep.desde)}` : ''}${ep.por ? `: ${ep.por}` : ''}`;
}

/** De dónde sale el estado efectivo de un proyecto, para decirlo al pasar sobre él; y si nadie lo confirma (sin plazo
 *  ni un estado que se entienda: se da por en ejecución). */
export function porQue(p: cli.JsonProyecto, sec: Seccion, hoy: string): { ayuda: string; supuesto: boolean } {
    if (esCerrado(p)) return { ayuda: `cerrado: su tipo es «${p.arquetipo}»`, supuesto: false };
    if (p.estado_propio) return { ayuda: [aMano(p), desacuerdo(p)].filter(Boolean).join('\n'), supuesto: false };
    const doc = deDocumento(p);
    const ef = efectivo(doc.estado);
    const pl = p.plazo;
    if (pl) {
        const como = pl.estado === 'hecho' || pl.estado === 'cancelado' ? `${pl.estado} en ${pl.fuente || 'su fuente'}`
            : pl.inicio > hoy ? `parte el ${diaCorto(pl.inicio)}`
                : sec === 'cierre' ? `partió el ${diaCorto(pl.inicio)} y está en su fase de cierre` : `partió el ${diaCorto(pl.inicio)}`;
        return { ayuda: `por su plazo (${pl.fuente || 'su fuente'}): ${como}${pl.etapa && sec !== 'cierre' ? `; su fase dice ${pl.etapa}` : ''}`, supuesto: false };
    }
    if (ef) return { ayuda: `sin plazo; su documento dice: ${doc.completo || doc.estado}`, supuesto: false };
    return { ayuda: `sin plazo ni un estado que se entienda${doc.completo ? ` (su documento dice: ${doc.completo})` : ''}: se da por ${NOMBRE_SECCION[sec]}`, supuesto: true };
}

/** Si el estado propio lo cerró (terminado o descartado): su plazo ya no vence. */
export const cerradoAMano = (p: cli.JsonProyecto): boolean => p.estado_propio?.clase === 'terminada' || p.estado_propio?.clase === 'descartada';

/** Lo que pasó y nadie cerró en un proyecto (`telar fechas`); nada si el estado propio lo cerró, aunque todavía no se relea. */
export const pasadas = (p: cli.JsonProyecto): readonly cli.JsonSinCerrar[] => (cerradoAMano(p) ? [] : p.sin_cerrar ?? []);

/** «3 pasadas sin cerrar»; "" si no hay. */
export function dicePasadas(p: cli.JsonProyecto): string {
    const n = pasadas(p).length;
    return n ? `${n} pasada${n === 1 ? '' : 's'} sin cerrar` : '';
}

/** Desde cuándo vale el estado propio (AAAA-MM-DD); "" si no hay o no lo anota. */
export const aManoDesde = (p: cli.JsonProyecto): string => p.estado_propio?.desde ?? '';

/** Lo que la persona acaba de escribir en el estado propio de un proyecto, puesto en él como lo pone telar al leerlo
 *  (telar.estado_propio, `aplicar`), para que la lista, la tabla y el detalle lo muestren al tiro, sin releer: su
 *  `estado_propio` (con su clase, de la lista que declara el campo, y si calza con su fuente), su `estado` y su
 *  `estado_completo`, y el aviso de su plazo (uno terminado o descartado no avisa que venció). Sin valor, vuelve a lo de
 *  su fuente. Solo en una unidad cuyo arquetipo tiene estado propio (trae `estado_fuente`). `hoy`, desde cuándo, si
 *  cambió. */
export function conEstadoPropio(p: cli.JsonProyecto, valor: string, decl: { valores?: cli.JsonValorCampo[]; sinonimos?: Record<string, string> } | undefined,
    hoy = hoyIso()): void {
    const f = p.estado_fuente;
    if (!f) return;
    const n = normalizar(valor);
    const alias = Object.entries(decl?.sinonimos ?? {}).find(([de]) => normalizar(de) === n)?.[1];
    const o = (decl?.valores ?? []).find(v => normalizar(v.valor) === n || normalizar(v.nombre ?? '') === n || (alias !== undefined && normalizar(v.valor) === normalizar(alias)));
    if (!n) {
        p.estado_propio = null;
        p.estado = f.estado; p.estado_completo = f.completo;
        rehacerPlazo(p, hoy);
        return;
    }
    const antes = p.estado_propio;
    const nombre = o ? (o.nombre || o.valor) : valor.trim();
    const clase = o?.clase ?? '';
    const ep: cli.JsonEstadoPropio = {
        valor: o?.valor ?? valor.trim(), nombre, clase,
        desde: antes && normalizar(antes.valor) === normalizar(o?.valor ?? valor) ? antes.desde : hoy,
        por: antes?.por ?? '', calza: !f.clase || !clase || clase === f.clase, fuente: f.quien, dice: f.dice,
    };
    p.estado_propio = ep;
    p.estado = nombre.charAt(0).toUpperCase() + nombre.slice(1);
    p.estado_completo = `${p.estado} · a mano${ep.desde ? ` desde ${ep.desde}` : ''}${ep.por ? `: ${ep.por}` : ''}${ep.calza || !ep.dice ? '' : ` · ${ep.fuente} dice: ${ep.dice}`}`;
    rehacerPlazo(p, hoy);
}

/** El aviso de un plazo sin lo que dice que venció: lo demás que no cuadra sigue. */
const sinVencido = (aviso: string): string => aviso.split(' · ').filter(a => a.trim() && !/^venci/i.test(a.trim())).join(' · ');

/** El plazo de un proyecto con lo propio, como lo pone telar (telar.estado_propio, `con_plazo` y `plazo_a_mano`): su fin
 *  es el propio (el de su fuente, en `fin_fuente`); su aviso va sin el «venció» de su fuente si hay plazo propio o un
 *  estado propio cerrado, y con uno propio si el plazo propio ya pasó y nada lo cerró. Sin plazo de su fuente y con uno
 *  propio, uno «a mano», de `desde` (o del mismo día) a su fin. */
export function plazoVisto(base: cli.JsonPlazo | null, fin: string, cerrado: boolean, hoy: string, desde = ''): cli.JsonPlazo | null {
    if (!base && !fin) return null;
    const f: cli.JsonPlazo = base ? { ...base } : { inicio: desde && desde < fin ? desde : fin, fin, estado: 'en-curso', etapa: '', avance: null, aviso: '', fuente: 'a mano', enlace: '' };
    delete f.fin_fuente; delete f.aviso_fuente; delete f.plazo_propio;
    const g: cli.JsonPlazo = { ...f };
    if (fin && fin !== f.fin) { g.fin_fuente = f.fin; g.fin = fin; g.inicio = f.inicio < fin ? f.inicio : fin; }
    const antes = f.aviso ?? '';
    let aviso = fin || cerrado ? sinVencido(antes) : antes;
    if (fin && !cerrado && f.estado !== 'hecho' && f.estado !== 'cancelado' && fin < hoy) aviso = [`venció el ${diaCorto(fin)}`, aviso].filter(Boolean).join(' · ');
    if (aviso !== antes) { g.aviso_fuente = antes; g.aviso = aviso; }
    if (fin) g.plazo_propio = fin;
    return g;
}

/** Vuelve a poner el plazo de un proyecto con lo propio que tiene ahora (su plazo y su estado propios), desde lo que
 *  dice su fuente: `plazo_fuente` si su arquetipo tiene plazo propio; si no, el que trae, sin lo que le puso el estado. */
function rehacerPlazo(p: cli.JsonProyecto, hoy: string): void {
    const pl = p.plazo;
    const base = p.plazo_fuente !== undefined ? p.plazo_fuente
        : pl ? { ...pl, fin: pl.fin_fuente ?? pl.fin, aviso: pl.aviso_fuente ?? pl.aviso ?? '' } : null;
    p.plazo = plazoVisto(base, p.plazo_propio?.fin ?? '', cerradoAMano(p), hoy, p.plazo_propio?.desde ?? '');
}

/** Lo que la persona acaba de escribir en el plazo propio de un proyecto (telar.estado_propio), puesto en él como lo
 *  pone telar: su `plazo_propio` (y si calza con el de su fuente) y su plazo, con su fin y su aviso. Sin valor, vuelve al
 *  de su fuente. Solo en una unidad cuyo arquetipo tiene plazo propio (trae `plazo_fuente`, aunque sea null). */
export function conPlazoPropio(p: cli.JsonProyecto, valor: string, hoy = hoyIso()): void {
    if (p.plazo_fuente === undefined) return;
    const pf = p.plazo_fuente;
    const fin = /^\d{4}-\d{2}-\d{2}$/.test(valor.trim()) ? valor.trim() : '';
    p.plazo_propio = fin ? { fin, desde: p.plazo_propio && p.plazo_propio.fin === fin ? p.plazo_propio.desde : hoy, calza: !pf || pf.fin === fin,
        fuente: p.estado_fuente?.quien || 'su fuente', dice: pf ? diaCorto(pf.fin) : '' } : null;
    rehacerPlazo(p, hoy);
}

/** Lo que se usa de un plazo: de cuándo a cuándo (un plazo sin fin conocido llega con el fin igual al inicio), su fase,
 *  cuánto avanzó y lo que no cuadra. */
export interface PlazoVisto { inicio: string; fin: string; etapa?: string; avance?: number | null; aviso?: string; plazo_propio?: string }

/** El círculo de su fase, en la ranura de la fila: pausado, un aro tenue; terminado, lleno; cerrado, lleno y tenue; los
 *  demás, la fase de su plazo de a cuartos (con lo que no cuadra, en el color de cuidado). Sin plazo, ninguno. `estado`,
 *  lo que dice su documento: va al pasar sobre un pausado o un terminado. */
export function senalFase(sec: Seccion, pl: PlazoVisto | null | undefined, estado?: string): Pieza | null {
    const aviso = pl?.aviso ?? '';
    const ayudaFase = pl ? [pl.etapa, aviso].filter(Boolean).join(' · ') : '';
    return sec === 'pausado' ? S.pausado(estado) : sec === 'terminado' ? S.terminado(estado)
        : sec === 'cerrado' ? S.fase(1, '', ayudaFase || undefined)
            : typeof pl?.avance === 'number' ? S.fase(pl.avance, aviso, ayudaFase) : null;
}

/** La fecha que se ve en la columna plazo: desde cuándo está pausado, terminado o cerrado (si es a mano), cuándo parte,
 *  cuándo cerró, o hasta cuándo va (uno terminado ya no vence) («→ 22-dic»; «venció 8-nov», en el color de cuidado, si ya pasó y sigue). `iso`, la que
 *  ordena; `ayuda`, de cuándo a cuándo y lo que no cuadra. */
export function cuandoDe(sec: Seccion, pl: PlazoVisto | null | undefined, desde: string, hoy: string): { texto: string; iso: string; vencido: boolean; ayuda: string } {
    const ayuda = pl ? `${diaCorto(pl.inicio)} → ${diaCorto(pl.fin)}${pl.aviso ? `\n${pl.aviso}` : ''}` : 'sin plazo';
    if ((sec === 'pausado' || sec === 'terminado' || sec === 'cerrado') && desde) return { texto: `desde ${diaCorto(desde)}`, iso: desde, vencido: false, ayuda };
    if (!pl) return { texto: '', iso: '', vencido: false, ayuda };
    if (sec === 'partir') return { texto: `parte ${diaCorto(pl.inicio)}`, iso: pl.inicio, vencido: false, ayuda };
    if (sec === 'cerrado') return { texto: `cerró ${diaCorto(pl.fin)}`, iso: pl.fin, vencido: false, ayuda };
    // terminado: ya no se pasa de su plazo
    if (sec === 'terminado') return { texto: `→ ${diaCorto(pl.fin)}`, iso: pl.fin, vencido: false, ayuda };
    // un plazo sin fin conocido llega con el fin igual al inicio: no se da por vencido. Uno propio es un fin conocido
    const conFin = pl.fin > pl.inicio || !!pl.plazo_propio;
    const vencido = pl.fin < hoy && conFin;
    return { texto: vencido ? `venció ${diaCorto(pl.fin)}` : conFin ? `→ ${diaCorto(pl.fin)}` : `desde ${diaCorto(pl.inicio)}`,
        iso: conFin ? pl.fin : pl.inicio, vencido, ayuda };
}

/** El orden dentro de cada sección: en curso, lo que termina antes primero (lo vencido arriba) y los sin plazo al
 *  final; por partir, lo que parte antes; cerrados, lo último que cerró. Empatados, por nombre. */
export function ordenarSeccion<T>(sec: Seccion, xs: readonly T[], plazo: (x: T) => { inicio: string; fin: string } | null | undefined,
    nombre: (x: T) => string): T[] {
    const clave = (x: T) => { const pl = plazo(x); return !pl ? '9' : sec === 'partir' ? pl.inicio : pl.fin; };
    return [...xs].sort((a, b) => {
        const x = clave(a), y = clave(b);
        if (x !== y) return sec === 'cerrado' ? (x === '9' ? 1 : y === '9' ? -1 : y.localeCompare(x)) : x.localeCompare(y);
        return nombre(a).localeCompare(nombre(b));
    });
}
