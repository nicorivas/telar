// La tabla de «tareas»: una fila por tarea y una columna por cada cosa que se sabe de ella, con las piezas de la tabla de
// proyectos: el marco que corre de lado (componentes/tabla.ts), el encabezado que ordena (componentes/encabezado.ts) y las
// celdas que se cambian donde se ven (web/campos.ts).
//
//   ┌ fijo ────────────────────────────┬ corre si no cabe ──────────────────────────────────────┬ fijo ──────┐
//   │ prioridad · hilo  código  nombre │ tipo   unidad   responsable   tamaño   vence   desde  … │ ☆ ⏲ ✓  ⋯ │
//   └──────────────────────────────────┴─────────────────────────────────────────────────────────┴────────────┘
//
// · **Ordenar**: un clic en el nombre de una columna; otro clic vuelve a la importancia (vista.ts, `aplicarTareas`). Reemplaza a los
//   íconos de orden. Lo que parte la lista en secciones es agrupar, que es otra cosa: su selector, en la barra.
// · **Cambiar**: un clic en la celda abre su editor; lo que no se cambia aquí dice por qué. La prioridad, en su círculo, como la de
//   un hilo. El nombre abre el detalle, y se cambia con su lápiz.
// · **Los íconos de una fila** se ven siempre y en el mismo lugar: la estrella, posponer, hecha y el ⋯ con lo demás.
// · Lo que explica por qué una tarea está donde está (algún día, de otro mundo, ¿se cerró?, fuera de formato, por qué subió) va
//   bajo su nombre: solo en la que lo tiene.
//
// En el teléfono no hay columnas: la misma fila en dos renglones, el nombre y debajo lo demás (tabla-tareas.css), y el encabezado
// es una tira de nombres que ordena.
//
// Es la misma en cada lugar que muestra tareas en filas (`tablaTareas`): cada uno dice qué columnas no lleva (`Cuales`). En el
// detalle de un proyecto no van el tipo ni la unidad, que son los de él; «esperando» suma hace cuánto la tiene otro.
//
// Puro: no lee la página ni el estado. La arman lista-tareas.ts, proyectos.ts y esperando.ts; lo que se cambia lo guarda campos-tareas.ts.

import type * as cli from '../../cli';
import type * as CE from '../../componentes/campo-editable';
import { type ColumnaEncabezado, celdaEncabezado, encabezado } from '../../componentes/encabezado';
import { type Accion, type Pieza, accion, pieza } from '../../componentes/item';
import * as S from '../../componentes/senales';
import { esc, limpiarMd } from '../../estilo';
import { I } from '../../web/iconos';
import { diaCorto } from '../../web/dias';
import { iconoDeLista, listaDe } from '../../web/listas';
import { deSuUnidad, esMia, esMiNombre, miNombre, type Pendiente } from './dia';
import { NOMBRE_PRI, sinDueno, valorDe, type piezasTarea } from './fila-tarea';
import { nombreCorto } from './unidad';

/** Lo que una columna necesita de una fila. */
export interface FilaTabla {
    p: Pendiente;
    x: ReturnType<typeof piezasTarea>;
    /** con qué se nombra en los campos (web/campos.ts): su dirección, o la de su proveedor */
    dir: string;
    proy?: cli.JsonProyecto;
    /** es de otro mundo que el puesto */
    deOtroMundo?: boolean;
    /** lo que su proveedor deja cambiar, si ya se sabe (tareas.ts, `rolesLeidos`): solo de una que no es un objeto de telar */
    roles?: ReadonlySet<string>;
    /** se le corrió el plazo en esta visita: sigue donde estaba, y lo dice (lista-tareas.ts, `movidas`) */
    movida?: boolean;
    /** en «esperando»: qué clase es (en el lugar de su estado, si no tiene), desde cuándo la tiene otro, quién la hace si se espera a otro, y lo último que pasó */
    deOtro?: { clase: Pieza; hace: string; desde: string; nota?: Pieza; ultimo?: { texto: string; ayuda: string } };
}

/** La celda de un campo de esa fila (web/campos.ts, `celda`). */
export type CeldaCampo = (campo: string, o?: { html?: string; vacio?: string }) => string;

/** `letras`: cuántas caben a lo más; `mide`: las que lleva en una fila (la columna mide lo que su texto más largo); `fija`: sin el lugar de la marca de un
 *  campo que se cambia. */
interface Columna extends ColumnaEncabezado { letras: number; fija?: boolean; minimo?: number; mide: (f: FilaTabla) => number; celda: (f: FilaTabla, campo: CeldaCampo) => string }

/** Con qué se nombra una fila en los campos. */
export const dirDe = (p: Pendiente): string => p.fila.direccion || `fila:${p.fila.proveedor}:${p.fila.id || p.ref}`;

/** El tipo de una unidad, con el ícono y la palabra de la pantalla de proyectos. */
export const tipoDe = (p: cli.JsonProyecto): { clave: string; icono: string } => {
    const l = listaDe(p);
    return { clave: p.arquetipo, icono: l ? iconoDeLista(l) : I.tabla };
};
/** Las que no son de ninguna unidad. */
export const SIN_UNIDAD = 'sin unidad';

const TAMANOS: [string, string, string][] = [['rapida', 'rápida', 'media hora o menos'], ['larga', 'larga', 'horas o días']];
/** La persona de esta máquina, como una de las que se eligen. */
export const yo = (): string => miNombre().replace(/^./, c => c.toUpperCase());

/** Las unidades que se ofrecen a una tarea. La que vive en la carpeta de lo suyo se muda a la de la elegida: las que no pueden tener
 *  tareas van al final, apagadas y con el porqué. */
function lasUnidades(unidades: readonly cli.JsonProyecto[], enCarpeta: boolean): NonNullable<CE.Editable['valores']> {
    const no = (u: cli.JsonProyecto) => (enCarpeta ? u.sin_tareas ?? '' : '');
    return [...unidades].sort((a, b) => Number(!!no(a)) - Number(!!no(b))).map(u => ({ valor: u.ruta, nombre: nombreCorto(u), ayuda: `${u.arquetipo} · ${u.nombre}`,
        ...no(u) ? { apagado: no(u) } : {} }));
}

/** Los campos de una fila que se cambian en su celda, cada uno con lo que dice ahora; lo que no se cambia aquí, con su porqué.
 *  `opciones`: lo que se ofrece al abrir uno; al dibujar la lista no va (son cientos por fila). */
export function editablesDe(f: FilaTabla, opciones?: { unidades: readonly cli.JsonProyecto[]; personas: readonly string[] }): Record<string, CE.Editable> {
    const { p, proy } = f, x = p.fila;
    const casilla = !x.ficha && !x.proveedor;
    const nada = x.cierre ? 'se cerró por deducción: reábrela para cambiarla' : '';
    // una casilla vive en su documento: ahí está todo menos quién la hace, que telar sabe escribir
    const suyo = nada || (casilla ? 'es una casilla de un documento: se cambia ahí' : !x.ficha ? 'su proveedor no deja cambiarla' : '');
    const deTelar = suyo || (x.direccion ? '' : 'lo dice su proveedor: se cambia allá');
    // lo que hace su proveedor, por una acción suya: si no la tiene, se dice aquí y no al guardar
    const conRol = (rol: string) => suyo || (!x.direccion && x.ficha && f.roles && !f.roles.has(rol) ? 'su proveedor no deja cambiarlo: se cambia allá' : '');
    const con = (solo: string, e: CE.Editable): CE.Editable => (solo ? { ...e, solo_lectura: solo } : e);
    const unidad = proy?.ruta ?? x.proyecto ?? '';
    const n = x.prioridad ?? null, dueno = x.espera && !x.decision ? x.espera : esMiNombre(x.dueno ?? '') || !x.dueno?.trim() && esMia(x) ? yo() : x.dueno_de === 'unidad' ? '' : x.dueno ?? '';
    return {
        titulo: con(deTelar, { tipo: 'texto', nombre: 'nombre', valor: limpiarMd(p.texto), largo: 200 }),
        prioridad: con(conRol('prioridad'), { tipo: 'lista', nombre: 'prioridad', plural: 'prioridades', corta: true, valor: n === null ? '' : `P${n}`,
            valores: NOMBRE_PRI.map((nombre, i) => ({ valor: `P${i}`, nombre: `P${i} · ${nombre}`, senal: i ? S.prioridad(i) : S.urgente('') })) }),
        unidad: con(deTelar, { tipo: 'lista', nombre: 'unidad', plural: 'unidades', valor: unidad,
            // la que vive en una carpeta siempre está en una: no se le quita la unidad, se muda a otra
            ...x.carpeta ? { ayuda: 'es la de la carpeta donde vive su archivo; elegir otra la muda' } : { vacio: SIN_UNIDAD },
            valores: opciones ? lasUnidades(opciones.unidades, !!x.carpeta)
                : unidad ? [{ valor: unidad, nombre: proy ? nombreCorto(proy) : unidad.split('/').pop() }] : [] }),
        dueno: con(nada || (casilla ? '' : conRol('dueno')), { tipo: 'persona', nombre: 'responsable', plural: 'personas y agentes', vacio: 'sin asignar', valor: dueno,
            valores: [yo(), ...(opciones?.personas ?? []).filter(o => !esMiNombre(o))].map(valor => ({ valor })), yo: yo() }),
        tamano: con(conRol('tamano'), { tipo: 'lista', nombre: 'tamaño', plural: 'tamaños', corta: true, valor: x.tamano ?? '', valores: TAMANOS.map(([valor, nombre, ayuda]) => ({ valor, nombre, ayuda })) }),
        vence: con(conRol('fecha'), { tipo: 'fecha', nombre: 'vence', vacio: 'sin fecha', valor: (p.cuando ?? '').slice(0, 10) }),
        desde: con(deTelar, { tipo: 'fecha', nombre: 'desde', vacio: 'ya', valor: p.aparece ?? '', ayuda: 'desde qué día se hace: hasta entonces está pospuesta' }),
    };
}

const texto = (t: string, tono = '', ayuda = ''): string => `<span${tono ? ` class="tono-${tono}"` : ''}${ayuda ? ` title="${esc(ayuda)}"` : ''}>${esc(t)}</span>`;

/** Cuándo vence, en una palabra o con su día, en el color de lo que falta. */
function vence(p: Pendiente): string | undefined {
    const n = p.dias;
    if (n === null) return undefined;
    const ayuda = n < 0 ? `venció hace ${-n} día${n === -1 ? '' : 's'}` : n === 0 ? 'vence hoy' : n === 1 ? 'vence mañana' : `vence en ${n} días`;
    return texto(n === 0 ? 'hoy' : n === 1 ? 'mañana' : diaCorto(p.cuando.slice(0, 10)), n < 0 ? 'peligro' : n < 2 ? 'atencion' : '', ayuda);
}

/** Quién la hace: el suyo; el heredado, tenue; sin nadie, dicho en el color de cuidado si le falta de verdad. */
function responsable(f: FilaTabla): string {
    const x = f.p.fila, d = x.dueno?.trim() ?? '', otro = deSuUnidad(x);
    const icono = `<span class="i${otro ? ' tono-atencion' : ''}">${I.persona}</span> `;
    if (x.espera && !x.decision) return `${icono}${texto(`espera a ${x.espera}`, 'tenue', d ? `la hace ${d}, y espera a ${x.espera}` : '')}`;
    if (d) return `${icono}${texto(esMiNombre(d) ? 'yo' : d, x.dueno_de ? 'tenue' : '', [`la hace ${d}`, otro].filter(Boolean).join('\n'))}`;
    if (esMia(x)) return `${icono}${texto('yo', 'tenue', 'tuya: algo le impide hacerla a un agente, o espera una decisión tuya')}`;
    return `${icono}${texto('sin asignar', sinDueno(x) || !x.ficha ? 'atencion' : 'tenue', 'no dice quién la hace')}`;
}

/** Cuántas letras ocupa un HTML de una línea: un ícono ocupa dos. */
const letrasDe = (html = ''): number => [...html.replace(/<span class="i[^"]*">[^<]*<\/span>/g, '··').replace(/<[^>]+>/g, '').replace(/&#?\w+;/g, '·')].length;
const nombreUnidad = (f: FilaTabla): string => (f.proy ? nombreCorto(f.proy) : f.p.fila.proyecto?.replace(/\/+$/, '').split('/').pop() ?? '');

/** Qué columnas lleva: la del hilo va solo si alguna está en uno; `sin`, las que donde se muestra no dicen nada (`ref`, el código);
 *  `primera`, la que va junto al nombre donde no caben todas; `deOtro`, con la de hace cuánto la tiene otro. Ahí el tipo solo se lee. */
export interface Cuales { conHilo: boolean; sin?: readonly string[]; primera?: string; deOtro?: boolean }

/** Las columnas de después del nombre. */
function columnas({ conHilo, sin = [], primera, deOtro }: Cuales): Columna[] {
    const todas: Columna[] = [
        { clave: 'tipo', nombre: 'tipo', ayuda: `qué es la unidad de la tarea${deOtro ? '' : ' · en una fila, un clic deja las de ese tipo'}`, orden: 'tipo', letras: 13, fija: true, mide: ({ proy }) => (proy ? [...tipoDe(proy).clave].length + 3 : SIN_UNIDAD.length),
            celda: ({ proy }) => {
                const t = proy && tipoDe(proy), clave = t?.clave ?? '-';
                const dice = t ? `<span class="i">${t.icono}</span> ${esc(t.clave)}` : SIN_UNIDAD;
                return deOtro ? dice : `<span class="tarea-tipo" data-accion="tareas-tipo" data-id="${esc(`tipo:${clave}`)}" title="${esc(`${t?.clave ?? SIN_UNIDAD}\nclic: dejar solo las de este tipo`)}">${dice}</span>`;
            } },
        { clave: 'unidad', nombre: 'unidad', ayuda: 'el proyecto, el negocio o la iniciativa de la tarea', orden: 'proy', letras: 20, mide: f => [...nombreUnidad(f)].length,
            celda: (f, campo) => campo('unidad', f.proy ? { html: texto(nombreUnidad(f), 'acento', f.proy.nombre) }
                : f.p.fila.proyecto ? { html: texto(nombreUnidad(f), 'tenue', `${f.p.fila.proyecto}: no es una de las unidades`) } : { vacio: '—' }) },
        { clave: 'dueno', nombre: 'responsable', ayuda: 'quién la hace', orden: 'resp', letras: 18, minimo: 13, mide: f => letrasDe(responsable(f)), celda: (f, campo) => campo('dueno', { html: responsable(f) }) },
        { clave: 'tamano', nombre: 'tamaño', ayuda: 'cuánto toma', orden: 'ordtam', letras: 9, mide: f => f.p.fila.tamano?.length ?? 1,
            celda: (f, campo) => campo('tamano', f.p.fila.tamano ? {} : { vacio: '—' }) },
        { clave: 'vence', nombre: 'vence', ayuda: 'cuándo vence', orden: 'dias', letras: 9, mide: f => letrasDe(vence(f.p)),
            celda: (f, campo) => { const h = vence(f.p); return campo('vence', h ? { html: h } : { vacio: '—' }); } },
        ...deOtro ? [{ clave: 'hace', nombre: 'hace', ayuda: 'hace cuánto la tiene otro: desde que se la espera, o desde que la hace', orden: 'hace', letras: 8, fija: true, mide: (f: FilaTabla) => f.deOtro?.hace.length ?? 0,
            celda: (f: FilaTabla) => (f.deOtro?.hace ? texto(f.deOtro.hace, '', f.deOtro.desde) : '—') }] : [],
        { clave: 'desde', nombre: 'desde', ayuda: 'desde qué día se hace: hasta entonces está pospuesta', orden: 'desde', letras: 10, mide: f => (f.p.aparece ? 3 + diaCorto(f.p.aparece).length : 1),
            celda: (f, campo) => campo('desde', f.p.aparece ? { html: `<span class="tono-acento" title="${esc(f.x.aparece?.ayuda ?? '')}"><span class="i">${I.aplazar}</span> ${esc(diaCorto(f.p.aparece))}</span>` } : { vacio: '—' }) },
        ...conHilo ? [{ clave: 'hilo', nombre: 'hilo', ayuda: 'qué hilo la trabaja, y en qué va', orden: 'hilo', letras: 24, fija: true, mide: (f: FilaTabla) => (f.x.trabajo ? letrasDe(pieza(f.x.trabajo, '')) : 0),
            celda: (f: FilaTabla) => (f.x.trabajo ? pieza(f.x.trabajo, 'tarea-hilo') : '') }] : [],
    ];
    return todas.filter(c => !sin.includes(c.clave)).sort((a, b) => Number(b.clave === primera) - Number(a.clave === primera));
}
const conCodigo = (c: Cuales): boolean => !c.sin?.includes('ref');

const CODIGO: ColumnaEncabezado = { clave: 'ref', nombre: 'código', ayuda: 'lo más nuevo arriba', orden: 'ref', letras: 8, clases: ['tarea-codigo', 'tabla-antes'], previas: '0ch' };
const ANCHO_CODIGO = '8ch'; // T1234, far-3f9a

/** Cómo ordena un clic en cada nombre, para su globo; las claves son los `data-*` de una fila (fila-tarea.ts, `datosFila`). */
export const COMO_ORDENA: Record<string, string> = {
    pri: 'prioridad, la más alta arriba', ref: 'código, lo más nuevo arriba', alfa: 'nombre, alfabético', tipo: 'tipo, y las sin unidad al final', proy: 'unidad, alfabético',
    resp: 'responsable', ordtam: 'tamaño: las rápidas arriba', dias: 'cuándo vence: lo más vencido arriba, lo sin fecha al final', desde: 'desde cuándo se hace',
    hace: 'hace cuánto la tiene otro: lo más viejo arriba', hilo: 'el hilo que la trabaja', est: 'estrella: las señaladas arriba',
};

/** Las acciones de una fila, en sus tres lugares fijos: la estrella, posponer y hecha (en un cierre por confirmar: reabrirla y
 *  confirmarlo). Las demás, en el ⋯. */
function lugares(acciones: readonly Accion[]): (Accion | undefined)[] {
    const de = (...ks: string[]) => acciones.find(a => ks.includes(a.accion));
    const cierre = acciones.filter(a => a.accion === 'tareas-soltar');
    return cierre.length ? [undefined, cierre[0], cierre[1]] : [de('estrella-tarea'), de('posponer'), de('hecha-fila', 'hecha-vineta')];
}

/** Lo que va bajo el nombre: por qué la fila está donde está. */
function notas({ p, x, deOtroMundo, movida, deOtro }: FilaTabla): Pieza[] {
    return [...deOtro?.nota ? [deOtro.nota] : [], ...x.prefijo.filter(y => !y.texto?.startsWith('→')), x.clase(true), x.sube, x.secerro, x.algunDia,
        ...deOtroMundo ? [{ texto: `mundo: ${p.fila.mundo}`, tono: 'tenue' as const }] : [],
        ...movida ? [{ texto: 'le corriste el plazo', tono: 'acento' as const, ayuda: 'sigue aquí mientras esta página esté abierta' }] : [],
        x.fuera].filter((y): y is Pieza => !!y);
}

/** La fila de una tarea. `datos`: sus `data-*`, con que la vista la filtra, la agrupa y la ordena; `contenido`, lo que va en ella
 *  (sin él, vacía: se llena después, por-partes.ts). */
export function filaTabla({ p }: FilaTabla, o: { activa?: boolean; arrastra?: boolean; datos: Record<string, string>; contenido?: string }): string {
    return `<div class="tarea tabla-fila${o.activa ? ' activa' : ''}${p.enCurso ? ' encurso' : ''}" ${o.arrastra ? ' draggable="true"' : ''}${Object.entries(o.datos).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}>${o.contenido ?? ''}</div>`;
}

/** Lo que hace un clic en el nombre: su acción, su valor y lo que dice el globo. */
export interface Abre { accion: string; valor: string; ayuda: string }

/** Donde no hay un detalle al lado, lo que hace el nombre de una: con ficha, abrirla; sin ella, llevarla al hilo de su proyecto (o abrir uno). */
export const abreTarea = (p: Pendiente): Abre => (p.fila.ficha
    ? { accion: 'tarea', valor: valorDe(p), ayuda: 'clic: leerla y decidir\n⌘-clic: a su hilo' }
    : { accion: 'pendiente', valor: p.ref, ayuda: `${p.hilo ? `clic: llevarla a «${p.hilo}»` : 'clic: abrir un hilo donde trabajarla'}\n⌘-clic: un hilo nuevo para ella` });

/** Lo que va en ella. `abre`: lo que hace su nombre, si no es elegirla; `escrito`: su nombre, si se está escribiendo. */
export function contenidoFila(f: FilaTabla, o: Cuales & { campo: CeldaCampo; abre?: Abre; escrito?: string }): string {
    const { p, x } = f, valor = x.valor, estado = x.estado ?? f.deOtro?.clase, ultimo = f.deOtro?.ultimo;
    const id = p.fila.ficha || p.fila.proveedor ? p.ref : '';
    const cambia = !p.fila.cierre && !!p.fila.ficha;
    const prioridad = cambia ? { ...x.prioridad, ayuda: `${(x.prioridad.ayuda ?? '').replace('\ncambiarla: ⋯', '')}\nclic: cambiarla`, hace: { accion: 'tareas-prioridad', datos: { valor } } } : x.prioridad;
    const debajo = [...notas(f).map(y => pieza(y, 'tarea-nota')), ...x.porque ? [pieza(x.porque, 'tarea-nota de-revision')] : []].join('');
    const nombre = o.escrito || `<span class="celda tarea-nombre" data-de="${esc(f.dir)}" data-campo="titulo"><span class="item-enlace" data-accion="${o.abre?.accion ?? 'tareas-elegir'}"${o.abre ? ` data-valor="${esc(o.abre.valor)}"` : ''} title="${esc(`${x.texto}\n${o.abre?.ayuda ?? 'clic: su detalle · ⏎: su ficha'}`)}">${esc(x.texto)}</span></span>`
        + (cambia && p.fila.direccion ? accion({ accion: 'tareas-renombrar', icono: I.renombrar, datos: { valor }, ayuda: 'cambiar el nombre' }, 'tarea-lapiz') : '');
    return `<span class="tabla-marca">${pieza(prioridad, 'item-ranura')}${estado ? pieza(estado, 'item-ranura') : '<span class="item-ranura"></span>'}</span>`
        + (conCodigo(o) ? `<span class="tarea-codigo tabla-antes" style="--tabla-previas: 0ch" title="${esc(p.fila.id || p.ref)}">${esc(id)}</span>` : '')
        + `<span class="tabla-nombre"><span class="tarea-titulo">${nombre}</span>${debajo ? `<span class="tarea-notas">${debajo}</span>` : ''}`
        + `${ultimo ? `<span class="tarea-ultimo" title="${esc(ultimo.ayuda)}">↳ ${esc(ultimo.texto)}</span>` : ''}</span>`
        + columnas(o).map(c => `<span class="tarea-col de-${c.clave}">${c.celda(f, o.campo)}</span>`).join('')
        + `<span class="tabla-menu">${lugares(x.acciones).map(a => (a ? accion(a, a.accion === 'estrella-tarea' && p.fila.estrella ? 'puesta' : '') : '<span class="item-accion cuadrada"></span>')).join('')}${accion(x.menu, 'item-menu')}</span>`;
}

/** El encabezado: cada columna con su nombre, y un clic en él ordena por ella (`grupo`: en qué lista). */
export function encabezadoTareas(cuales: Cuales, grupo = 'tareas'): string {
    const orden = { grupo, activa: '', ayuda: COMO_ORDENA };
    const chica = (c: ColumnaEncabezado) => celdaEncabezado({ ...c, letras: 1, clases: ['item-ranura'] }, orden);
    return encabezado({ forma: 'grilla', clases: ['tareas-enc', 'tabla-fila'], orden, antes: conCodigo(cuales) ? [CODIGO] : [], columnas: columnas(cuales).map(({ celda: _, mide: __, fija: ___, minimo: ____, ...c }) => c),
        titulo: { clave: 'nombre', nombre: 'tarea', ayuda: 'su nombre: un clic en él abre el detalle', orden: 'alfa', clases: ['tabla-nombre'] },
        inicio: `<span class="tabla-marca">${chica({ clave: 'prioridad', nombre: 'prioridad', icono: I.urgencia, orden: 'pri' })}<span class="item-ranura"></span></span>`,
        fin: `<span class="tabla-menu">${chica({ clave: 'estrella', nombre: 'estrella', icono: I.sinEstrella, orden: 'est' })}</span>` });
}

/** Una celda que solo se ve, donde no hay quien la cambie (una página que se arma sin la pantalla). */
export const celdaQuieta = (f: FilaTabla): CeldaCampo => (campo, o = {}) => {
    const e = editablesDe(f)[campo];
    return o.html ?? esc(e?.valores?.find(v => v.valor === e.valor)?.nombre ?? (e?.valor || (o.vacio ?? '')));
};

/** Unas tareas en tabla, todas con su contenido: para las pocas de un proyecto. `anchos`: con cuáles se miden las columnas, si las
 *  comparte con otra tabla; `grupo`: el del encabezado que ordena, si lleva uno. */
export function tablaTareas(filas: readonly FilaTabla[], o: { cuales: Cuales; anchos?: readonly FilaTabla[]; grupo?: string; datos: (f: FilaTabla, i: number) => Record<string, string>;
    contenido: (f: FilaTabla) => string }): string {
    return `<div class="tareas-t" style="${grilla(o.anchos ?? filas, o.cuales)}">${o.grupo ? encabezadoTareas(o.cuales, o.grupo) : ''}`
        + `${filas.map((f, i) => filaTabla(f, { datos: o.datos(f, i), contenido: o.contenido(f) })).join('')}</div>`;
}

/** El estilo de la grilla: las columnas que comparten el encabezado y las filas. Cada fila es su propia grilla con esos anchos, sacados aquí
 *  de lo que dicen todas: así el navegador se salta las que no están a la vista (tabla-tareas.css), y no cambian mientras se llenan. */
export const grilla = (filas: readonly FilaTabla[], cuales: Cuales): string => `--tabla-antes: ${conCodigo(cuales) ? `calc(${ANCHO_CODIGO} + var(--entre-celdas))` : '0ch'}; --tareas-columnas: `
    + ['calc(var(--item-pad-x) + 2 * var(--item-ranura))', ...conCodigo(cuales) ? [ANCHO_CODIGO] : [], 'minmax(var(--tabla-nombre), 1fr)',
        ...columnas(cuales).map(c => {
            const n = Math.max([...c.nombre].length, c.minimo ?? 0, Math.min(c.letras, filas.reduce((m, f) => Math.max(m, c.mide(f)), 0)));
            // un pixel de más: un ícono no mide dos letras justas
            return `calc(${n}ch + 1px${c.fija ? '' : ' + var(--celda-marca)'})`;
        }), 'calc(4em * var(--item-alto) + var(--entre-celdas) + var(--item-pad-x))'].join(' ');
