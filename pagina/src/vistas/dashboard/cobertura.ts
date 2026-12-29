// La cobertura de cada proyecto, en las secciones de «tareas» por proyecto: si lo que está en marcha tiene un paso con fecha,
// y si lo que viene tiene quién lo prepare. Lo que se ve de cada uno: su próxima acción con fecha, sus hitos de los próximos
// días (telar.cobertura), cada uno con la tarea que lo prepara o «sin preparar», y si es un hueco. Puro, sin la página: lo
// dibuja lista-tareas.ts, lo pone en su sección vista.ts (`ponerTareas`), y lo prueba npm run prueba:cobertura.
//
// Un **hueco** es un proyecto activo sin ninguna tarea con fecha de hoy en adelante: nadie dijo qué sigue. Qué proyecto está
// activo lo dice su repositorio; telar no lo deduce de que se mueva o no (`activo`).

import type * as cli from '../../cli';
import { item, type Pieza } from '../../componentes/item';
import { esc, normalizar } from '../../estilo';
import { diaCorto } from '../../web/dias';
import type { Pendiente } from './dia';
import { type DeProyecto, SIN_PROYECTO, productosEnFila } from './filtros-tarea';
import { porQue, seccionDe } from './plazo-proyecto';
import { sinCasa } from './unidad';

/** La próxima acción con fecha de un proyecto: su día (el del plazo, o desde cuándo se muestra si no tiene) y cuál es. */
export interface Proxima { cuando: string; id: string; texto: string; dueno: string }

export interface Cobertura {
    ruta: string; nombre: string; mundo: string;
    activo: boolean;
    /** cuántas tareas abiertas tiene */
    tareas: number;
    proxima?: Proxima;
    /** los hitos que vienen; `tarea`, la dirección de la que lo prepara, o "" */
    hitos: cli.JsonViene[];
}

/** Si un proyecto está activo, porque su repositorio lo dice: su estado propio, el plazo de su gestor de proyectos o la fila
 *  Estado de su documento lo dan en ejecución o en cierre. Uno que no dice nada que se entienda no cuenta: en la lista de
 *  proyectos se da por en ejecución, y sería un hueco que nadie declaró. */
export function activo(p: cli.JsonProyecto, hoy: string): boolean {
    const sec = seccionDe(p, hoy);
    return (sec === 'curso' || sec === 'cierre') && !porQue(p, sec, hoy).supuesto;
}

/** El día de la próxima acción de una tarea; "" si no tiene, o ya pasó. */
const diaDe = (p: Pendiente, hoy: string): string => {
    const vence = p.cuando.slice(0, 10);
    return vence ? (vence >= hoy ? vence : '') : p.aparece ?? '';
};

/** La de cada proyecto que tiene algo que decir: los activos, y los que tienen hitos o una próxima acción. `tareas`, todas, con
 *  las que todavía no se muestran, sean de quien sean: un paso de otra persona también cubre. `de`, de qué proyecto es cada una. */
export function coberturas(proyectos: readonly cli.JsonProyecto[], tareas: readonly Pendiente[], hoy: string,
    de: (p: Pendiente) => string | undefined): Cobertura[] {
    const proximas = new Map<string, Proxima>(), cuantas = new Map<string, number>();
    // lo que prepara una tarea que telar no ve en esta máquina (la carpeta única vive en otra) lo dice su fila
    const preparan = new Map<string, string>();
    for (const p of tareas) {
        for (const id of p.fila.prepara ?? []) if (!preparan.has(id)) preparan.set(id, p.fila.direccion ?? '');
        const ruta = de(p), cuando = diaDe(p, hoy);
        if (ruta) cuantas.set(ruta, (cuantas.get(ruta) ?? 0) + 1);
        if (!ruta || !cuando) continue;
        const ya = proximas.get(ruta);
        if (!ya || cuando < ya.cuando) proximas.set(ruta, { cuando, id: p.fila.id || p.ref, texto: p.texto, dueno: p.fila.dueno ?? '' });
    }
    return proyectos.map(p => ({ ruta: p.ruta, nombre: sinCasa(p), mundo: p.mundo ?? '', activo: activo(p, hoy), tareas: cuantas.get(p.ruta) ?? 0, proxima: proximas.get(p.ruta),
        hitos: (p.vienen ?? []).filter(h => h.inicio >= hoy).map(h => ({ ...h, tarea: h.tarea || preparan.get(h.id) || '' })) }))
        .filter(c => c.activo || c.proxima || c.hitos.length);
}

export const esHueco = (c: Cobertura): boolean => c.activo && !c.proxima;

/** Lo que dice la cabecera de su sección, tras las cuentas: cuándo es lo próximo, o que es un hueco; y cuántos hitos vienen, con
 *  cuántos sin preparar (se ve también con la sección plegada). */
export function enCabecera(c: Cobertura): Pieza[] {
    const x = c.proxima, sin = c.hitos.filter(h => !h.tarea).length, n = c.hitos.length;
    const cuantos = `${n} ${n === 1 ? 'hito' : 'hitos'}`, punto = esHueco(c) || x ? '· ' : '';
    return [
        ...esHueco(c) ? [{ texto: 'hueco', tono: 'atencion' as const, ayuda: 'hueco: está activo y ninguna tarea suya tiene fecha de hoy en adelante' }] : [],
        ...x ? [{ texto: `próxima ${diaCorto(x.cuando)}`, tono: 'tenue' as const, ayuda: `su próxima acción con fecha: ${x.id} · ${x.texto}${x.dueno ? ` → ${x.dueno}` : ''}` }] : [],
        ...n ? [{ texto: `${punto}${cuantos}${sin ? ',' : ''}`, tono: 'tenue' as const, ayuda: `${cuantos} en los próximos 14 días` }] : [],
        ...sin ? [{ texto: `${sin} sin preparar`, tono: 'atencion' as const, ayuda: 'sin una tarea de cadencia que lo nombre en su `sobre`' }] : [],
    ];
}

const CLASES: Readonly<Record<string, string>> = { sesion: 'sesión' };

/** Los hitos que vienen, una fila cada uno, bajo la cabecera de su sección: su día, qué es, y la tarea que lo prepara (un clic la
 *  abre) o «sin preparar». Un clic en su nombre abre dónde está escrito. No es una tarea: no se elige ni se cuenta. */
export function filasHitos(c: Cobertura): string {
    return c.hitos.map(h => {
        const doc = /^([^:]+\.(?:md|markdown)):\d+$/.exec(h.fuente)?.[1];
        const donde = doc || h.enlace;
        const id = h.tarea.replace(/^tarea:/, '');
        const prepara: Pieza = h.tarea
            ? { html: `<span data-accion="tarea" data-valor="${esc(JSON.stringify(['tareas', id, id]))}">${esc(id)}</span>`, tono: 'tenue', ayuda: `la prepara ${h.tarea}\nclic: su ficha` }
            : { texto: 'sin preparar', tono: 'atencion', ayuda: `ninguna tarea de cadencia lo nombra: \`sobre: fecha:${h.id}\`` };
        return item({ clases: ['hito'], inicio: [null, null], titulo: h.titulo, prefijo: [{ texto: diaCorto(h.inicio), tono: 'tenue' }], meta: prepara,
            ayuda: `${h.titulo}\n${CLASES[h.clase] ?? h.clase} · ${diaCorto(h.inicio)}${h.hora ? ` ${h.hora}` : ''}${donde ? `\nestá en ${h.fuente}` : ''}`,
            ...donde ? { enlace: { accion: 'proy-enlace', datos: { valor: donde } } } : {} });
    }).join('');
}

/** Un hueco, en la sección «huecos» de la lista por clase: el proyecto (un clic lo abre) y cuántas tareas tiene, ninguna con fecha.
 *  No es una tarea: no se elige. */
const filaHueco = (c: Cobertura): string => item({ clases: ['hito'], inicio: [null, null], titulo: c.nombre,
    enlace: { accion: 'proy-ir', datos: { valor: c.ruta } }, ayuda: `${c.nombre}\n${c.ruta}\nestá activo y ninguna tarea suya tiene fecha de hoy en adelante`,
    meta: { texto: c.tareas ? `${c.tareas} sin fecha` : 'sin tareas', tono: 'tenue' } });

/** Lo de cada proyecto, para que la vista lo ponga en su sección (vista.ts, `ponerTareas`): un `<template>` por proyecto, con lo
 *  de su cabecera (`data-cabecera`, sus piezas) y adentro sus hitos; y el de un hueco, otro con su fila para la lista por clase. Con lo que la vista filtra en una fila (`data-texto`, `data-mundo`; y su área y su
 *  estado, que da `de`: filtros-tarea.ts). */
export const plantillas = (cs: readonly Cobertura[], de: (ruta: string) => DeProyecto = () => SIN_PROYECTO): string => cs.map(c => ({ c, d: de(c.ruta) })).map(({ c, d }) => `<template class="cobertura" data-clave="${esc(c.ruta)}" data-nombre="${esc(c.nombre)}" data-texto="${esc(normalizar(`${c.nombre} ${c.ruta}`))}" data-mundo="${esc(c.mundo)}" data-tipo="${esc(d.tipo ?? '')}" data-area="${esc(d.area)}" data-estadoproy="${esc(d.estado)}" data-producto="${esc(productosEnFila(d))}"`
    + `${esHueco(c) ? ' data-hueco="1"' : ''} data-cabecera="${esc(JSON.stringify(enCabecera(c)))}">${filasHitos(c)}</template>`
    + (esHueco(c) ? `<template class="hueco" data-nombre="${esc(c.nombre)}" data-texto="${esc(normalizar(`${c.nombre} ${c.ruta}`))}" data-mundo="${esc(c.mundo)}" data-tipo="${esc(d.tipo ?? '')}" data-area="${esc(d.area)}" data-estadoproy="${esc(d.estado)}" data-producto="${esc(productosEnFila(d))}">${filaHueco(c)}</template>` : '')).join('');
