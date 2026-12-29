// «proyectos › comercial»: los negocios (las unidades que el modo llama `negocios`, los deals de un pipeline), en
// secciones por cómo van según su documento, con las mismas piezas que la lista de proyectos (proyectos.ts): cada fila un
// ítem y cada etapa una seccion(), en el mismo contenedor (`#proyectos`), así que buscar, ordenar y plegar los hace la
// página igual (vista.ts, `aplicarProyectos`).
//
//   ⌄ EN NEGOCIACIÓN  9
//   ◕  Cliente Uno · Asesoría de datos                      hace 3d    4  ⋯   ← el círculo: hasta dónde llegó
//   ⌄ CON PROPUESTA  11
//   ◑  Cliente Dos · Taller                                  hace 2sem       ← lo que dice su documento, al pasar
//   ⌄ PROSPECTOS  61
//
// La etapa sale del Estado (o la Etapa) de su tabla de campos, como lo lee `telar proyectos`: negociación, propuesta
// (también un borrador), diagnóstico (POC, entendimiento), prospecto (lead), en pausa, perdido (vencido) y ganado; lo que
// no se entiende, al final, con lo que dice. El círculo se llena con lo que avanzó por ese camino; en pausa, un aro tenue;
// perdido, apagado. Un negocio no tiene plazo: al final va cuándo se tocó su carpeta (lo que se enfría se ve) y cuántos
// pendientes tiene.
//
// Lo del final son columnas que se eligen (el ícono «columnas» de la barra, como en los proyectos: columnas-proyecto.ts),
// de su catálogo (`catalogoNegocios`): las de siempre, lo que dice su CRM en las filas de su ficha (el monto y su
// moneda, la etapa, la probabilidad, el dueño, la última actividad, el cierre esperado y, si las trae, el estado en el
// CRM, la organización, cuándo se creó y la razón de pérdida) y lo común. Se guardan en `[dashboard.columnas] comercial`.
//
// Los campos de su perfil que se eligen entre valores (quién escribe su propuesta y cómo va, por ejemplo) filtran y
// agrupan, como en los proyectos (campos-grupo.ts): agrupados por uno, sus secciones son las de ese campo y no las etapas.

import type * as cli from '../../cli';
import { barraBuscar } from '../../componentes/buscador';
import { type CeldasFila, type Columna, SIN_DECLARAR, anchoOrigen, celda as celdaCol, columnaPlazo, comunes, encabezadoColumnas, estiloAntes, filaColumnas, largo, partir } from './columnas-proyecto';
import { type CampoDe, barraFiltros, campoElegido, camposQueFiltran, datosCampos, filtrosDeCampos, gruposPor, seccionDeCampo } from './campos-grupo';
import { diaCorto, hoyIso } from './plazo-proyecto';
import { item, type Pieza } from '../../componentes/item';
import { orden, type OpcionOrden } from '../../componentes/orden';
import { seccion, separador } from '../../componentes/seccion';
import { esc, haceCorto, normalizar } from '../../estilo';
import { I } from '../../web/iconos';
import { COLUMNA_PRIORIDAD, conPrioridad, datosPrioridad, ordenPrioridad, ranuraPrioridad } from './prioridad-unidad';
import { sinCasa } from './unidad';
import { diceHilo, ranuraHilo } from './hilo-unidad';

/** Dónde va un negocio, según lo que dice su documento. */
export type EtapaNegocio = 'negociacion' | 'propuesta' | 'diagnostico' | 'prospecto' | 'pausado' | 'perdido' | 'ganado' | 'otro';

/** Las secciones, en su orden: lo más cerca de cerrarse arriba. Su título y cuánto avanzó (el llenado del círculo). */
export const ETAPAS_NEGOCIO: [EtapaNegocio, string, number][] = [
    ['negociacion', 'en negociación', .75], ['propuesta', 'con propuesta', .5], ['diagnostico', 'en diagnóstico', .25],
    ['prospecto', 'prospectos', 0], ['pausado', 'en pausa', 0], ['perdido', 'perdidos', 0], ['ganado', 'ganados', 1],
    ['otro', 'sin etapa', 0],
];

/** La etapa de un negocio, de su Estado: «Negociación», «Propuesta enviada…», «Borrador de propuesta», «POC»… */
export function etapaNegocio(estado: string | undefined): EtapaNegocio {
    const e = normalizar(estado ?? '');
    if (/ganad|firmad|adjudicad/.test(e)) return 'ganado';
    if (/perdid|vencid|descartad|rechazad/.test(e)) return 'perdido';
    if (/paus|congelad|en espera/.test(e)) return 'pausado';
    if (/negociac/.test(e)) return 'negociacion';
    if (/propuesta|cotizac/.test(e)) return 'propuesta';
    if (/^(poc|piloto)|entendimiento|diagnostico/.test(e)) return 'diagnostico';
    if (/prospect|lead/.test(e)) return 'prospecto';
    return 'otro';
}

/** El círculo de un negocio: cuánto avanzó por el camino de la venta; en pausa, un aro tenue; perdido, apagado. */
function senal(etapa: EtapaNegocio, ayuda: string): Pieza {
    const lleno = ETAPAS_NEGOCIO.find(([k]) => k === etapa)?.[2] ?? 0;
    const tono = etapa === 'pausado' ? 'tenue' : etapa === 'perdido' ? 'apagado' : etapa === 'ganado' ? 'exito' : undefined;
    return { circulo: { lleno }, ...tono ? { tono } : {}, ayuda };
}

// ───────────────────────── sus columnas ─────────────────────────

/** Lo que se lee de un negocio en las filas de las tablas de su ficha (`filas` de `telar proyectos --json`: la de campos
 *  y la región que deja su CRM), por cada nombre que puede tener la fila (sin tildes ni mayúsculas), el primero que
 *  esté. */
export const FILAS: Record<string, readonly string[]> = {
    monto: ['monto', 'valor'], moneda: ['moneda'], etapa: ['etapa en el crm', 'etapa'], probabilidad: ['probabilidad'],
    dueno: ['dueno', 'dueno comercial', 'responsable'], actividad: ['ultima actividad'],
    cierre: ['cierre esperado', 'fecha de cierre esperada', 'fecha de cierre'],
    crm: ['estado en el crm'], organizacion: ['organizacion'], creado: ['creado'], perdida: ['razon de perdida'],
};

/** Lo que dice la fila de un negocio para una columna (`FILAS`); "" si su ficha no la tiene. */
export const filaNegocio = (p: cli.JsonProyecto, k: string): string => (FILAS[k] ?? []).map(n => p.filas?.[n] ?? '').find(Boolean) ?? '';

/** El monto de un negocio y su moneda, de su fila Monto («4.780 CLF», «UF 990», «$ 12.000.000») y, si la tiene, de su
 *  fila Moneda; sin un número («sin monto cargado»), sin monto. */
export function montoDe(p: cli.JsonProyecto): { monto: string; moneda: string } {
    const m = filaNegocio(p, 'monto');
    const monto = (/\d[\d.,]*/.exec(m)?.[0] ?? '').replace(/[.,]$/, '');
    const moneda = filaNegocio(p, 'moneda') || (monto ? /(?:^|\s)([A-Z]{2,4}|US\$|\$|€)(?=\s|$)/.exec(m.replace(monto, ' '))?.[1] ?? '' : '');
    return { monto, moneda };
}

/** Una fecha de una fila: AAAA-MM-DD, corta («19-nov»); otra cosa, tal cual. */
const fecha = (x: string): string => (/^\d{4}-\d{2}-\d{2}/.test(x) ? diaCorto(x.slice(0, 10)) : x);

/** De dónde sale lo que dice el CRM de un negocio: una fila de su ficha, que escribe el programa que la trae y volvería a
 *  escribir. Quien la lleva a mano la declara como campo en su perfil, y entonces es una columna más que se cambia. */
const deSuCrm = (k: string): string => `lo dice su CRM, en la fila «${FILAS[k][0].replace(/^./, x => x.toUpperCase())}» de su ficha: se cambia allá`;

/** El catálogo de columnas de los negocios (proyectos › comercial), en el orden en que las ofrece el menú: las de
 *  siempre (cuándo se tocó y cuántos pendientes, como antes: `propia`), lo que dice su CRM (las de la región que no
 *  todos traen, solo si alguno las trae) y lo común (el plazo, el hilo, el arquetipo y los campos de su perfil). Los
 *  anchos, de lo más largo que dicen. */
export function catalogoNegocios(lista: readonly cli.JsonProyecto[], decl: Record<string, Record<string, cli.JsonEditable>> = {}): Columna[] {
    const declaran = (k: string) => lista.some(p => decl[p.arquetipo]?.[k]);
    const valores = (k: string) => lista.map(p => filaNegocio(p, k));
    const hay = (k: string) => valores(k).some(Boolean);
    const personas = ['responsable', 'dueno', 'gestor'].filter(declaran);
    const texto = (clave: string, nombre: string, ayuda: string, min: number, tope: number, ver: (x: string) => string = x => x): Columna => ({
        clave, nombre, ayuda, clase: `${clave}-n`, ancho: largo(valores(clave).map(ver), min, tope),
        celda: f => ({ html: esc(ver(filaNegocio(f.p, clave))) }), origen: () => deSuCrm(clave),
    });
    const montos = lista.map(montoDe);
    return [
        // las de siempre, con su envoltorio de antes: se ven igual
        { clave: 'tocado', nombre: 'tocado', ayuda: 'cuándo se tocó su carpeta: lo que se enfría se ve', clase: 'cuando-p', ancho: 13, propia: true,
          celda: f => {
              const tocado = f.p.modificado ? haceCorto(f.p.modificado) : '';
              return { html: `<span class="cuando-p" title="${esc(f.p.modificado ? `su carpeta se tocó ${f.p.modificado.slice(0, 16).replace('T', ' ')}` : 'sin fecha')}">${esc(tocado ? `hace ${tocado}` : '')}</span>` };
          } },
        { clave: 'pendientes', nombre: 'tareas', ayuda: 'cuántos pendientes: sus tareas y las casillas de su documento', clase: 'tareas-p', ancho: 3, propia: true, icono: I.lista,
          celda: f => ({ html: `<span class="tareas-p" title="pendientes: sus tareas y las casillas de su documento">${f.pend || ''}</span>` }) },
        // lo que dice su CRM, en las filas de su ficha
        { ...texto('etapa', 'etapa', 'la etapa en su CRM (la fila «Etapa» de su ficha)', 5, 24), icono: I.etapa },
        { clave: 'monto', nombre: 'monto', ayuda: 'cuánto vale, sin la moneda (la fila «Monto» de su ficha)', clase: 'monto-n',
          ancho: largo(montos.map(m => m.monto), 5, 14), celda: f => ({ html: esc(montoDe(f.p).monto) }), origen: () => deSuCrm('monto') },
        { clave: 'moneda', nombre: 'moneda', ayuda: 'la moneda de su monto', clase: 'moneda-n',
          ancho: largo(montos.map(m => m.moneda), 3, 6), celda: f => ({ html: esc(montoDe(f.p).moneda) }), origen: () => deSuCrm('monto') },
        texto('probabilidad', 'probabilidad', 'qué tan probable es que se gane, según su CRM', 4, 6, x => (/^\d+$/.test(x.trim()) ? `${x.trim()}%` : x)),
        // quién lo lleva: el campo que declara su perfil (se cambia aquí), o lo que dice su ficha
        { clave: 'dueno', nombre: 'dueño', ayuda: 'quién lo lleva: el campo de su perfil, o la fila «Dueño» de su ficha', clase: 'dueno-n', icono: I.persona,
          ancho: largo(valores('dueno'), 6, 20) + Math.max(0, ...personas.map(k => anchoOrigen(lista, k))), marca: personas.length > 0,
          celda: (f, c) => ({ html: c.responsable?.(f.p) || esc(filaNegocio(f.p, 'dueno')) }), origen: () => SIN_DECLARAR },
        { ...texto('actividad', 'última actividad', 'lo último que se hizo con él, según su CRM', 6, 16, fecha), icono: I.fecha },
        { ...texto('cierre', 'cierre esperado', 'cuándo se espera cerrarlo, según su CRM', 6, 16, fecha), icono: I.fecha },
        ...hay('crm') ? [texto('crm', 'en el CRM', 'si está abierto, ganado o perdido en su CRM', 4, 12)] : [],
        ...hay('organizacion') ? [texto('organizacion', 'organización', 'la organización en su CRM', 6, 24)] : [],
        ...hay('creado') ? [{ ...texto('creado', 'creado', 'cuándo se creó en su CRM', 6, 8, fecha), icono: I.fecha }] : [],
        ...hay('perdida') ? [texto('perdida', 'razón de pérdida', 'por qué se perdió, según su CRM', 6, 28)] : [],
        columnaPlazo(declaran('plazo')),
        ...comunes(lista, decl).filter(c => c.clave !== 'tocado'),
    ];
}

/** Los filtros de los negocios, a la derecha en la barra del buscador, antes del orden: sus campos (campos-grupo.ts). */
export const filtrosNegocios = (lista: readonly cli.JsonProyecto[], decl: Record<string, Record<string, cli.JsonEditable>> = {},
    elegidos?: readonly string[]): string => barraFiltros(filtrosDeCampos(lista, decl), elegidos);

/** Una fila, un ítem: su prioridad y su círculo, las columnas de antes del nombre (un código, si se eligen), el cliente adelante y el
 *  nombre, y al final las columnas elegidas (de fábrica, cuándo se tocó y cuántos pendientes: ceden antes que el nombre,
 *  como en proyectos: proyectos.css); su ⋯, al pasar el mouse. */
function filaNegocioHtml(p: cli.JsonProyecto, etapa: EtapaNegocio, sel: string, pend: number | undefined, orden: number,
    cols: readonly Columna[], antes: readonly Columna[], celdas: CeldasFila, hoy: string, filtran: readonly CampoDe[] = [], sec = `neg:${etapa}`,
    decl?: Record<string, Record<string, cli.JsonEditable>>, prio = false): string {
    const cliente = p.cliente && !p.interno && p.nombre.startsWith(p.cliente) ? p.cliente : '';
    const resto = cliente ? p.nombre.slice(cliente.length).replace(/^\s+/, '') : sinCasa(p);
    const dice = p.estado_completo || p.estado || 'su documento no dice en qué va';
    const fc = filaColumnas(p, pend, hoy);
    return item({
        clases: ['proy', 'negocio'],
        enlace: { accion: 'proy-sel', datos: { valor: p.ruta } },
        datos: { valor: p.ruta, pend: pend ? String(pend) : '', sec, orden: String(orden),
            nombre: normalizar(p.nombre), plazo: (p.modificado ?? '').slice(0, 16), ...datosPrioridad(p, decl),
            texto: normalizar(`${p.nombre} ${p.ruta} ${p.arquetipo} ${p.estado_completo ?? ''} ${p.area ?? ''}`),
            // lo que dice cada campo que filtra (`data-f-<clave>`: vista.ts, `aplicarProyectos`)
            ...datosCampos(p, filtran) },
        activa: p.ruta === sel,
        apagada: etapa === 'perdido',
        ayuda: `${p.ruta}\n${dice}${p.hilo ? `\nhilo: ${diceHilo(p)}` : ''}`,
        inicio: [...ranuraPrioridad(p, decl, prio), senal(etapa, dice), ranuraHilo(p)],
        prefijo: [...antes.length ? [{ html: `<span class="proy-antes">${antes.map(c => celdaCol(c, fc, celdas, 'comercial', true)).join('')}</span>` }] : [],
            ...cliente ? [{ texto: cliente, ayuda: `cliente: ${cliente}` }] : []],
        ...cliente ? { tituloHtml: `<span class="tono-tenue">${esc(resto)}</span>` } : { titulo: resto },
        ...cols.length ? { meta: { html: cols.map(c => celdaCol(c, fc, celdas, 'comercial')).join('') } } : {},
        menu: { accion: 'proy-menu', icono: I.menu, datos: { valor: p.ruta }, ayuda: 'acciones de este negocio' },
    });
}

/** El orden de la lista de negocios, en la barra del buscador: la prioridad (`ordenPrioridad`), el nombre, cuándo se tocó (lo que se enfría, arriba) y
 *  cuántos pendientes. */
const ORDENES_N: OpcionOrden[] = [
    { clave: 'nombre', icono: I.alfabetico, ayuda: 'nombre, alfabético' },
    { clave: 'plazo', icono: I.fecha, ayuda: 'cuándo se tocó: lo más quieto arriba' },
    { clave: 'pend', icono: I.lista, ayuda: 'pendientes: los que más tienen arriba' },
];

/** Lo que ordena un clic en el encabezado de una columna de los negocios: lo mismo que su orden (`ORDENES_N`): cuándo se
 *  tocó (lo que las filas llevan en `data-plazo`) y cuántos pendientes. */
const ORDEN_COL_N: Record<string, string> = { tocado: 'plazo', pendientes: 'pend', [COLUMNA_PRIORIDAD]: 'prioridad' };
const COMO_ORDENA_N: Record<string, string> = Object.fromEntries([...ordenPrioridad(true), ...ORDENES_N].map(o => [o.clave, o.ayuda]));

/** Lo que pide la lista de negocios para sus columnas: las elegidas (`[dashboard.columnas] comercial`), los campos que
 *  declara cada arquetipo (sus columnas `campo:`) y sus celdas que se cambian (proyectos.ts, `celdas`). */
export interface OpcionesNegocios {
    elegidas?: readonly string[];
    /** por qué campo se agrupan (`[dashboard.agrupar] comercial`); sin él, por su etapa */
    agrupar?: string;
    /** los filtros de su barra (`[dashboard.filtros] comercial`); sin elegir, los que parten la lista */
    filtros?: readonly string[];
    declaraciones?: Record<string, Record<string, cli.JsonEditable>>;
    celdas?: CeldasFila;
}

/** La lista de negocios: el buscador con su orden y una sección por etapa, cada una con su separador y su cabecera
 *  (`neg:<etapa>`, lo que se pliega y se recuerda en la página). */
export function htmlNegocios(lista: readonly cli.JsonProyecto[], sel: string, cuentas?: ReadonlyMap<string, number>, o: OpcionesNegocios = {}): string[] {
    // las elegidas (`[dashboard.columnas] comercial`; sin elección, las de siempre), partidas por el nombre
    const { antes, despues: cols } = partir(catalogoNegocios(lista, o.declaraciones), 'comercial', o.elegidas);
    const filtran = camposQueFiltran(lista, o.declaraciones ?? {});
    const hoy = hoyIso();
    const prio = conPrioridad(lista, o.declaraciones);
    const por = new Map<EtapaNegocio, cli.JsonProyecto[]>(ETAPAS_NEGOCIO.map(([k]) => [k, []]));
    // lo corto del Estado (lo de antes de la primera coma o el primer punto: «Prospecto · ya hubo propuesta» es un
    // prospecto), y si no dice, lo entero
    for (const p of lista) por.get(etapaNegocio(p.estado || p.estado_completo))!.push(p);
    const por_ = campoElegido(o.agrupar, lista, o.declaraciones);
    const h: string[] = [barraBuscar({ id: 'buscar-p', atajo: '/', placeholder: 'negocios', ayuda: `buscar en los ${lista.length} · ⏎ abre el primero · ⎋ borra`,
        cuenta: { id: 'proyectos-cuenta' }, claseBarra: 'proy-herr',
        herramientas: filtrosNegocios(lista, o.declaraciones, o.filtros) + orden({ grupo: 'proyectos', accion: 'proy-orden', opciones: [...ordenPrioridad(prio), ...ORDENES_N], activa: '' }) }),
    `<div id="proyectos" class="negocios"${por_ ? ' data-agrupada="1"' : ''}${antes.length ? ` style="${estiloAntes(antes)}"` : ''}>`,
    // los nombres de las columnas (componentes/encabezado.ts), alineados con las filas; un clic en el de una que ordena
    // (el nombre, cuándo se tocó, los pendientes) ordena por ella, como su orden de la barra
    ...lista.length ? [encabezadoColumnas({ vista: 'comercial', antes, despues: cols, ranuras: prio ? 3 : 2, comoOrdena: COMO_ORDENA_N, ordenDe: c => ORDEN_COL_N[c.clave],
        titulo: { nombre: 'negocio', ayuda: 'el cliente y el nombre', orden: 'nombre' } })] : []];
    let n = 0;
    const enSuOrden = (xs: readonly cli.JsonProyecto[]) => [...xs].sort((a, b) => (b.modificado ?? '').localeCompare(a.modificado ?? '') || a.nombre.localeCompare(b.nombre));
    // por su etapa, o por el campo elegido: ahí, en cada grupo, en el orden de las etapas
    const porEtapa = ETAPAS_NEGOCIO.map(([etapa, titulo]) => ({ sec: `neg:${etapa}`, titulo, ayuda: `${titulo}: según el Estado de su documento`,
        filas: enSuOrden(por.get(etapa)!).map(p => [p, etapa] as const) }));
    const secciones = por_ ? gruposPor(porEtapa.flatMap(s => s.filas.map(([p]) => p)), por_).map(g => ({ sec: seccionDeCampo(por_, g.valor), titulo: g.nombre,
        ayuda: `${por_[1].nombre}: ${g.nombre}`, filas: g.hijas.map(p => [p, etapaNegocio(p.estado || p.estado_completo)] as const) })) : porEtapa;
    for (const s of secciones) {
        if (!s.filas.length) continue;
        h.push(separador({ sec: s.sec, orden: String(n++) }));
        h.push(seccion({ clave: s.sec, titulo: s.titulo, cuenta: s.filas.length, ayuda: s.ayuda, abierta: true, accion: 'proy-seccion',
            clases: ['proy-sec-cab'], datos: { sec: s.sec, orden: String(n++) },
            filas: () => s.filas.map(([p, etapa]) => filaNegocioHtml(p, etapa, sel, cuentas?.get(p.ruta), n++, cols, antes, o.celdas ?? {}, hoy, filtran, s.sec, o.declaraciones, prio)).join('') }));
    }
    if (!lista.length) h.push('<div class="vacio">ningún negocio en este mundo</div>');
    h.push('<div id="proyectos-vacio" class="vacio" hidden></div></div>');
    return h;
}
