// La pantalla de proyectos responde en qué estamos: qué proyectos hay en ejecución y cómo van, cuáles parten pronto, y
// cuántos negocios vienen detrás. A la izquierda, la lista de los proyectos (qué es un proyecto lo dice el modo:
// `proyectos`, los arquetipos del perfil), en secciones por su estado efectivo (en ejecución, por partir, en cierre,
// pausado, terminado, cerrado): el que la persona escribió a mano en su documento (su estado propio, telar.estado_propio:
// manda), o el de su plazo, o el que dice su documento. Si el propio no calza con el de su fuente (el PMO), la fila lo
// marca, tenue, y su globo dice qué dice la fuente; el filtro «no calza con …» deja solo esos, para ir a corregirla.
// Lo que está en su fase de cierre sale de «en ejecución». Cada fila es un ítem (componentes/item.ts) y cada sección una
// seccion(), las piezas de la barra de hilos: cómo va cada uno sale de su plazo (`telar fechas`, clase plazo: el de un
// gestor de proyectos o su cronograma): la fase, de a cuartos, en un círculo (componentes/senales.ts, `fase`), la etapa,
// el fin y lo que no cuadra. Encima, debajo del título, las pestañas de los tipos y la fila de lo que se ve del abierto
// (`cabecera`, que panel.ts pone bajo la barra, también con el gantt abierto): la lista, la tabla extendida (↔: sus columnas
// en palabras) y los módulos que van dentro, y a la derecha agrupar, columnas y filtros. Arriba de la lista, una sola barra,
// como en productos y el tablero: el buscador y, a su derecha, los filtros (los campos de su perfil: el área, el programa,
// quién; «ver cerrados», «no calza con …») y el orden. A la derecha, el elegido: arriba cómo va, y abajo tres pestañas: el resumen (lo que pide atención antes que lo que explica, sacado de los títulos de su
// README: readme.ts), sus pendientes (las viñetas de su documento y las tareas que dicen ser suyas) y su README plegado
// por secciones, que se abren con un clic. Como el calendario, dos columnas; la derecha se cambia sola (un mensaje
// `parcial`), sin repintar la lista, que no debe perder ni el scroll ni lo buscado. Con uno elegido, al pie de la
// pantalla entera, de borde a borde, el pie de lo elegido, el mismo de «tareas» (pie-elegido.ts): lo que se le hace
// (su README, su hilo, consolidar, su ⋯) y la barra de mensaje sobre él. Debajo de los proyectos, aparte, las
// iniciativas (el trabajo propio, sin cliente: las unidades que el modo llama `iniciativas`), por programa
// (iniciativas.ts); el → de su cabecera las deja solas. Arriba se dibuja; abajo, PantallaProyectos, el estado y las
// acciones.

import { barraBuscar } from '../../componentes/buscador';
import { item, type Pieza } from '../../componentes/item';
import { orden, type OpcionOrden } from '../../componentes/orden';
import { tabla as marcoTabla } from '../../componentes/tabla';
import { seccion, separador } from '../../componentes/seccion';
import { C, ETAPA_I, I } from '../../web/iconos';
import { circulo } from '../../componentes/circulo';
import * as S from '../../componentes/senales';
import * as entidades from '../../web/entidades';
import * as listas from '../../web/listas';
import type { Forma, Lista } from '../../web/listas';
import * as modos from '../../web/modos';
import * as mundo from '../../web/mundo';
import * as ui from '../../web/ui';
import type { Opcion } from '../../web/ui';
import * as cli from '../../cli';
import { disco } from '../../disco';
import { esc, haceCorto, limpiarMd, normalizar } from '../../estilo';
import { barra, type VistaDePantalla } from '../../componentes/pantalla';
import { barra as barraMensaje } from '../../web/mensaje';
import type { Casilla } from '../../componentes/casillas';
import { modelo } from '../../modelo';
import * as rutas from '../../rutas';
import { Dia, Pendiente, conLoSalido, esMiNombre, pendientes, proximas, yo } from './dia';
import { catalogoNegocios, htmlNegocios } from './negocios';
import { type ProductosLeidos, htmlProductos, htmlResumenProducto, productosLeidos } from './productos-lista';
import { type Accion, type EnBarra, type Pantalla, type Tablero, abrirEnlace } from './pantalla';
import { elegirDueno } from './tareas';
import { filaTarea } from './fila-tarea';
import { pieElegido } from './pie-elegido';
import * as readme from './readme';
import { sinCasa, unidadDe } from './unidad';
import { pestanas, type PropsPestanas } from '../../componentes/pestanas';
import { enNavegador } from '../../web/memoria';
import * as CE from '../../componentes/campo-editable';
import { type Numeros, type Seguida, atras } from '../../web/cambios';
import * as comun from '../../web/proyectos-lista';
import * as campos from '../../web/campos';
import { type Proximo, type Vocabulario, SIN_VOCABULARIO, cerradaIniciativa, claseDe, comoVaIniciativa, estadoDe, filtrosIniciativas, htmlIniciativas, programas,
    agrupar, catalogoIniciativas, nombresProgramas, vocabularioDe } from './iniciativas';
import { type CeldasFila, type Columna, type FilaColumnas, type VistaColumnas, LISTA_DE, NOMBRE as LUGAR_NOMBRE, NOMBRE_VISTA, catalogo, ordenProximo, celda as celdaCol, deFabrica, grillaTabla, ordenDe, partir,
    camposSuyos, ofrecidas, encabezadoColumnas, estiloAntes } from './columnas-proyecto';
import { type CampoDe, SIN_AGRUPAR, barraFiltros, campoElegido, camposQueFiltran, datosCampos, enFrontmatter, gruposPor, seccionDeCampo } from './campos-grupo';
import { filtrosProyectos } from './filtros-proyecto';
import { type DeUnidades, type Guardado, agrupacion, elegirAgrupacion, elegirEnOrden, guardadoDe, ordenColumnas, ordenFiltros } from './elegir-lista';
import { type Seccion, NOMBRE_SECCION as NOMBRE, SECCIONES, aMano, aManoDesde, cerradoAMano, conEstadoPropio, conPlazoPropio, cuandoDe, desacuerdo, diaCorto, dicePasadas, efectivo, enCierre, esCerrado,
    hoyIso, ordenarSeccion, pasadas, porQue, seccionDe, senalFase } from './plazo-proyecto';
import { conFila, filaDe } from './tabla-proyecto';

// lo del estado efectivo y el plazo vive en plazo-proyecto.ts (puro, con su prueba); lo de siempre, desde aquí
export { type Seccion, SECCIONES, diaCorto, enCierre, esCerrado, seccionDe } from './plazo-proyecto';
export { type CeldasFila } from './columnas-proyecto';
export { filtrosProyectos } from './filtros-proyecto';


/** El color del estado según de qué tipo es: en marcha, por ganar, trabado o terminado. */
function claseEstado(estado: string): string {
    const e = normalizar(estado);
    if (/^(activo|ganado|en curso|en ejecucion)/.test(e)) return 'e-activo';
    if (/^(prospecto|propuesta|negociacion|entendimiento|poc|lead|diagnostico)/.test(e)) return 'e-abierto';
    if (/pausa|vencido|perdido|trabado|bloquead/.test(e)) return 'e-trabado';
    return '';
}

/** El lugar de un estado en el orden por defecto: lo que está en marcha arriba, después lo que se
 *  está ganando (de lo más cerca a lo más lejos), lo trabado, lo cerrado, y lo sin estado al final. */
export function rangoEstado(estado: string): number {
    const e = normalizar(estado);
    if (!e) return 9;
    const orden: [RegExp, number][] = [
        [/^(activo|ganado|en curso|en ejecucion)/, 0], [/^negociacion/, 1], [/^propuesta/, 2],
        [/^(entendimiento|poc|diagnostico)/, 3], [/^(prospecto|lead)/, 4], [/pausa/, 5],
        [/^(vencido|perdido|trabado|bloquead)/, 6], [/^(cerrado|terminado|finalizado)/, 7],
    ];
    return orden.find(([re]) => re.test(e))?.[1] ?? 8;
}

export { esProducto } from '../../web/listas';

/** De qué carpeta de la raíz es una unidad: la primera de su ruta (trabajo, personal, consultoria…). */
export const raizDe = (ruta: string): string => ruta.split('/')[0] || ruta;

/** De qué unidad es una carpeta (unidad.ts): la más honda que la contiene. */
export { unidadDe } from './unidad';

/** El ícono de una etapa (web/iconos.ts, ETAPA_I): por su palabra, con o sin tilde; una que no conoce, el de etapa. */
export function iconoEtapa(etapa: string): string {
    const e = normalizar(etapa);
    const clave = /^prepar/.test(e) ? 'preparacion' : /^inici/.test(e) ? 'inicio' : /^desarroll/.test(e) ? 'desarrollo'
        : enCierre(e) ? 'cierre' : /^(cerrad|hecho|terminad)/.test(e) ? 'cerrado' : '';
    return ETAPA_I[clave] ?? I.etapa;
}

/** Lo que se lee de un proyecto para su fila (la de la lista y la de la tabla): su señal de fase, por qué está en su
 *  sección, su plazo, lo que no cuadra, el cliente y lo que ordena cada columna. */
function deFila(p: cli.JsonProyecto, sec: Seccion, hoy: string) {
    const pl = p.plazo;
    const aviso = pl?.aviso ?? '';
    const pq = porQue(p, sec, hoy);
    const cuando = cuandoDe(sec, pl, aManoDesde(p), hoy);
    // el estado propio que no calza con su fuente: lo que ella dice («el PMO dice: desarrollo, venció el 23-nov»)
    const otro = desacuerdo(p);
    // del aviso, lo que no dice ya el plazo («venció 22-oct» está en su fecha)
    const avisoX = aviso.split(' · ').filter(a => !/^venci/.test(a)).join(' · ');
    // el cliente adelante; lo demás del nombre, después. El de la casa (`internos`) no: va el nombre sin él
    const cliente = p.cliente && !p.interno && p.nombre.startsWith(p.cliente) ? p.cliente : '';
    const fecha = p.modificado ?? '';
    return {
        pl, aviso, avisoX, pq, cuando, cliente, otro,
        /** lo que leen las columnas (columnas-proyecto.ts) */
        col: (pend: number | undefined): FilaColumnas => ({ p, sec, pend, porQue: pq, cuando, avisoX, otro }),
        resto: cliente ? p.nombre.slice(cliente.length).replace(/^\s+/, '') : sinCasa(p),
        ayuda: `${p.ruta}${fecha ? `\nmodificado ${fecha.slice(0, 16).replace('T', ' ')}` : ''}${p.hilo ? `\nhilo: ${p.hilo}${p.vivo ? '' : ' (dormido)'}` : ''}${aviso ? `\n${aviso}` : ''}${otro ? `\n${otro}` : ''}${dicePasadas(p) ? `\n${dicePasadas(p)}` : ''}`,
        // lo que ordena cada columna (vista.ts, `aplicarProyectos`): el nombre, la fase (de 0 a 1), la fecha que se ve,
        // cuántos pendientes; y lo que se busca
        // `grupo`: la sección de un campo, si la lista se agrupa por él; `cerrado`, que se esconde esté donde esté
        datos: (pend: number | undefined, orden: number, grupo = ''): Record<string, string> => ({
            valor: p.ruta, pend: pend ? String(pend) : '',
            texto: normalizar(`${p.nombre} ${p.ruta} ${p.arquetipo} ${NOMBRE[sec]} ${pl?.etapa ?? ''} ${p.estado ?? ''} ${p.area ?? ''}`),
            sec: grupo || sec, ...sec === 'cerrado' ? { cerrado: '1' } : {}, orden: String(orden), nombre: normalizar(p.nombre), fase: typeof pl?.avance === 'number' ? String(pl.avance) : '', plazo: cuando.iso,
            // lo que viene (columnas-proyecto.ts): su día y su hora, para ordenar por esas columnas
            ...p.proximos ? { reunion: ordenProximo(p, 'reunion'), clase: ordenProximo(p, 'clase'), proximo: ordenProximo(p, 'proximo') } : {},
            // el filtro «no calza con …» (vista.ts)
            ...otro ? { desacuerdo: '1' } : {},
        }),
    };
}

/** Una fila de la lista, un ítem (componentes/item.ts): en sus ranuras, la fase (el círculo: cómo va, y por qué está en
 *  su sección) y la etapa (un ícono, qué clase de trabajo; la palabra, al pasar); el cliente adelante y el nombre, que
 *  se lleva lo que sobra; al final, lo que no cuadra, el plazo y cuántos pendientes tiene, que ceden antes que el nombre
 *  cuando la lista se angosta (proyectos.css), y su ⋯, que aparece al pasar el mouse. El estado no va: lo dice la
 *  cabecera de su sección. */
function filaProyecto(p: cli.JsonProyecto, sec: Seccion, sel: string, pend: number | undefined, hoy: string, orden: number,
    cols: readonly Columna[], celdas: CeldasFila = {}, antes: readonly Columna[] = [], filtran: readonly CampoDe[] = [], grupo = ''): string {
    const f = deFila(p, sec, hoy);
    const fc = f.col(pend);
    const senal = senalFase(sec, f.pl, p.estado_completo);
    const fase: Pieza | null = senal ? { ...senal, ayuda: [NOMBRE[sec], senal.ayuda, f.pq.ayuda].filter(Boolean).join('\n') } : null;
    const etapa: Pieza | null = f.pl?.etapa ? { icono: iconoEtapa(f.pl.etapa), tono: 'tenue', ayuda: `etapa: ${f.pl.etapa}` } : null;
    return item({
        clases: ['proy', ...sec === 'cerrado' ? ['cerrado'] : []],
        enlace: { accion: 'proy-sel', datos: { valor: p.ruta } },
        datos: { ...f.datos(pend, orden, grupo), ...datosCampos(p, filtran) },
        activa: p.ruta === sel,
        apagada: sec === 'cerrado',
        ayuda: f.ayuda,
        inicio: [fase, etapa],
        // las columnas de antes del nombre (un código), de su ancho para que se alineen; después, el cliente
        prefijo: [...antes.length ? [{ html: `<span class="proy-antes">${antes.map(col => celdaCol(col, fc, celdas, 'lista', true)).join('')}</span>` }] : [],
            ...f.cliente ? [{ texto: f.cliente, ayuda: `cliente: ${f.cliente}` }] : []],
        // con cliente, lo demás del nombre va tenue: lo que distingue a uno de otro es el cliente
        ...f.cliente ? { tituloHtml: `<span class="tono-tenue">${esc(f.resto)}</span>` } : { titulo: f.resto },
        // lo que no cuadra según su fuente, en el de cuidado; si no, que el estado propio no calza con ella, tenue
        aviso: f.avisoX ? { icono: I.alerta, tono: 'atencion', ayuda: [f.avisoX, f.otro].filter(Boolean).join('\n') }
            : f.otro ? { icono: I.desacuerdo, tono: 'tenue', ayuda: f.otro } : undefined,
        // las columnas elegidas (columnas-proyecto.ts; las de fábrica, el plazo y cuántos pendientes), cada una de su ancho
        ...cols.length ? { meta: { html: cols.map(col => celdaCol(col, fc, celdas, 'lista')).join('') } } : {},
        menu: { accion: 'proy-menu', icono: I.menu, datos: { valor: p.ruta }, ayuda: 'acciones de este proyecto' },
    });
}


/** Una fila de la tabla extendida (una vista de la barra): en palabras: la fase, el nombre
 *  (cliente y título), las columnas elegidas (columnas-proyecto.ts; las de fábrica: el estado efectivo, quién lo lleva,
 *  la etapa, cuándo partió, el plazo, el área, lo que no cuadra y cuántos pendientes) y su ⋯. Las columnas, una grilla
 *  que comparten las filas (`grillaTabla`, proyectos.css). Un campo que su arquetipo declara se cambia en su celda con un
 *  clic, o con → y ⏎ desde la fila elegida (vista.ts). */
function filaTabla(p: cli.JsonProyecto, sec: Seccion, sel: string, pend: number | undefined, hoy: string, orden: number,
    cols: readonly Columna[], celdas: CeldasFila = {}, antes: readonly Columna[] = [], filtran: readonly CampoDe[] = [], grupo = ''): string {
    const f = deFila(p, sec, hoy);
    const senal = senalFase(sec, f.pl, p.estado_completo);
    const marca = senal?.circulo
        ? `<span class="senal${senal.tono ? ` tono-${senal.tono}` : ''}"${senal.ayuda ? ` title="${esc(senal.ayuda)}"` : ''}>${circulo(senal.circulo)}</span>` : '';
    const datos = Object.entries({ ...f.datos(pend, orden, grupo), ...datosCampos(p, filtran) }).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
    const nombre = f.cliente ? `<span class="cliente">${esc(f.cliente)}</span> <span class="resto">${esc(f.resto)}</span>` : esc(f.resto);
    const fc = f.col(pend);
    return `<div class="fila proy tabla-fila${p.ruta === sel ? ' activa' : ''}${sec === 'cerrado' ? ' cerrado' : ''}"${datos} title="${esc(f.ayuda)}">`
        + `<span class="at tabla-marca">${marca}</span>${antes.map((c, i) => celdaCol(c, fc, celdas, 'tabla', true, antes.slice(0, i))).join('')}<span class="que tabla-nombre"><span class="item-enlace" data-accion="proy-sel" data-valor="${esc(p.ruta)}">${nombre}</span></span>`
        + cols.map(c => celdaCol(c, fc, celdas, 'tabla')).join('')
        + `<span class="menu-fila menu-col tabla-menu" data-accion="proy-menu" data-valor="${esc(p.ruta)}" title="acciones de este proyecto">${I.menu}</span></div>`;
}

/** La primera casilla abierta (`- [ ]` o `- [>]`) de un documento, fuera de los bloques de código, sin el markdown de
 *  sus marcas; "" si no tiene. */
export function primeraCasilla(md: string): string {
    let codigo = false;
    for (const l of md.split('\n')) {
        if (/^\s*(```|~~~)/.test(l)) { codigo = !codigo; continue; }
        if (codigo) continue;
        const m = /^\s*[-*+]\s+\[[ >]\]\s+(.+)$/.exec(l);
        if (m) return limpiarMd(m[1]).replace(/<!--.*?-->/g, '').trim().slice(0, 300);
    }
    return '';
}

/** Si un tipo tiene su tabla a lo ancho (▦): los que se muestran como proyectos o como productos. */
const conTabla = (l: Lista): boolean => l.forma === 'proyectos' || l.forma === 'productos';

/** Dónde recuerda el navegador lo que se veía en proyectos: el tipo, si la tabla y el módulo (el gantt). */
const RECUERDO = 'telar.proyectos.vista';

/** Lo que se ve en un tipo según su forma (web/listas.ts): lo que dice el globo de su pestaña. */
const DE_FORMA: Record<Forma, string> = {
    proyectos: 'por cómo van, con su plazo',
    negocios: 'los que están por cerrarse, por cómo van según su documento',
    iniciativas: 'el trabajo propio, sin cliente, por grupo',
    productos: 'lo que se vende: lo que lo usa, sus repositorios y sus ideas',
};

/** Cómo ordena un clic en el nombre de una columna de la tabla extendida, por lo que ordena (el `data-` de cada fila; la
 *  columna lo dice en su `orden`: columnas-proyecto.ts). Por estado es el orden de siempre: en secciones, y dentro de
 *  cada una, el suyo (`ordenar`). */
export const COMO_ORDENA: Record<string, string> = {
    nombre: 'nombre, alfabético', estado: 'estado efectivo, en secciones (el orden de siempre)', fase: 'etapa, de la primera a la última',
    plazo: 'la fecha que se ve: lo más antiguo arriba', pend: 'pendientes: los que más tienen arriba',
    proximo: 'lo que viene: lo más cercano arriba', reunion: 'la próxima reunión: la más cercana arriba', clase: 'la próxima clase: la más cercana arriba',
};

/** El orden de la lista (componentes/orden.ts), en la barra del buscador: las mismas columnas que la tabla, cada una un
 *  ícono. Otro clic en la que rige vuelve al orden de siempre, por estado y en secciones. */
const ORDENES_P: OpcionOrden[] = [
    { clave: 'nombre', icono: I.alfabetico, ayuda: 'nombre, alfabético' },
    { clave: 'fase', icono: I.etapa, ayuda: 'etapa, de la primera a la última' },
    { clave: 'plazo', icono: I.fecha, ayuda: 'la fecha que se ve: lo más antiguo arriba' },
    { clave: 'pend', icono: I.lista, ayuda: 'pendientes: los que más tienen arriba' },
];

/** Lo que dice la cabecera de cada sección al pasar el mouse. */
const AYUDA_SECCION: Record<Seccion, string> = {
    curso: 'en ejecución: a mano, por su plazo o por su documento', partir: 'por partir: su plazo empieza más adelante',
    cierre: 'en cierre: su plazo está en la fase de cierre', pausado: 'pausados', terminado: 'terminados: les falta cerrarse',
    cerrado: 'cerrados: se ven con el filtro «cerrados» o buscando',
};

/** Las columnas de la lista y de la tabla: las elegidas (`[dashboard.columnas]`, por su lista: `proyectos`,
 *  `proyectos_tabla`; la que no está, las de fábrica), por qué campo se agrupa cada una (`[dashboard.agrupar]`; la que no está,
 *  por estado) y los campos que declara cada arquetipo (sus columnas `campo:`, y los que filtran y agrupan). */
export interface OpcionesColumnas {
    elegidas?: Record<string, readonly string[]>;
    agrupar?: Record<string, string>;
    /** los filtros de su barra (`[dashboard.filtros] proyectos`); sin elegir, los que parten la lista */
    filtros?: readonly string[];
    declaraciones?: Record<string, Record<string, cli.JsonEditable>>;
}

/** La lista de la izquierda: las herramientas (buscar y el orden), los filtros y las filas, cada
 *  sección (seccion(): en ejecución, por partir…) con su cabecera. Buscar, filtrar, ordenar, plegar una sección y
 *  mostrar los cerrados ocurre en la página (`aplicarProyectos`, vista.ts); elegir una fila pide su detalle. `tabla`: la
 *  tabla extendida, con los nombres de sus columnas y sus filas a lo ancho. */
export function htmlListaProyectos(lista: cli.JsonProyecto[], sel: string, cuentas?: Map<string, number>,
    buscables = lista.length, tabla = false, celdas: CeldasFila = {}, o: OpcionesColumnas = {}): string[] {
    const vista: VistaColumnas = tabla ? 'tabla' : 'lista';
    // las elegidas, partidas por el nombre: las de antes (un código) y las de después
    const { antes, despues: cols } = partir(catalogo(lista, o.declaraciones), vista, o.elegidas?.[LISTA_DE[vista]]);
    const filtran = camposQueFiltran(lista, o.declaraciones);
    const campo = campoElegido(o.agrupar?.[LISTA_DE[vista]], lista, o.declaraciones);
    const hoy = hoyIso();
    const por = new Map<Seccion, cli.JsonProyecto[]>(SECCIONES.map(([k]) => [k, []]));
    for (const p of lista) por.get(seccionDe(p, hoy))!.push(p);
    const cerrados = por.get('cerrado')!.length;
    const h: string[] = [barraBuscar({ id: 'buscar-p', atajo: '/', placeholder: buscables > lista.length ? 'proyectos e iniciativas' : 'proyectos',
        ayuda: `buscar en los ${buscables} · ⏎ abre el primero · ⎋ borra`, cuenta: { id: 'proyectos-cuenta' }, claseBarra: 'proy-herr',
        // a la derecha, como en productos y el tablero: los filtros y el orden (si no caben junto a lo escrito, bajan a un
        // segundo renglón de la misma barra: proyectos.css)
        herramientas: filtrosProyectos(lista, o.declaraciones ?? {}, cerrados, o.filtros) + orden({ grupo: 'proyectos', accion: 'proy-orden', opciones: ORDENES_P, activa: '' }) }),
    // la tabla, su grilla: la de sus columnas (proyectos.css pone el resto)
    `<div id="proyectos"${campo ? ' data-agrupada="1"' : ''}${tabla ? ` style="${[`grid-template-columns: ${grillaTabla(cols, antes)}`, estiloAntes(antes, 'tabla')].filter(Boolean).join('; ')}"` : antes.length ? ` style="${estiloAntes(antes)}"` : ''}>`];
    // los nombres de las columnas (componentes/encabezado.ts), alineados con las filas: el clic en uno que ordena, ordena
    // por esa (la que ordena, en el color del orden puesto); otro clic, o «estado», vuelve al orden de siempre
    h.push(encabezadoColumnas({ vista, antes, despues: cols, ranuras: 2, comoOrdena: COMO_ORDENA,
        titulo: { nombre: 'proyecto', ayuda: 'el cliente y el nombre', orden: 'nombre' } }));
    // cada sección con su cabecera adelante, y todas las filas con su lugar de siempre (`data-orden`): ordenadas por una
    // columna, van sueltas, sin secciones
    const fila = (p: cli.JsonProyecto, s: Seccion, n: number, grupo: string) => (tabla ? filaTabla : filaProyecto)(p, s, sel, cuentas?.get(p.ruta), hoy, n, cols, celdas, antes, filtran, grupo);
    let orden_ = 0;
    // por estado, o por el campo elegido: ahí, dentro de cada grupo, en el orden de siempre (los cerrados, al final)
    const porEstado = SECCIONES.map(([sec, titulo]) => ({ sec: sec as string, titulo, ayuda: AYUDA_SECCION[sec],
        filas: ordenarSeccion(sec, por.get(sec)!, p => p.plazo, p => p.nombre) }));
    const secciones = campo ? gruposPor(porEstado.flatMap(s => s.filas), campo).map(g => ({ sec: seccionDeCampo(campo, g.valor), titulo: g.nombre,
        ayuda: `${campo[1].nombre}: ${g.nombre}`, filas: g.hijas })) : porEstado;
    for (const s of secciones) {
        if (!s.filas.length) continue;
        h.push(separador({ sec: s.sec, orden: String(orden_++) }));
        h.push(seccion({ clave: s.sec, titulo: s.titulo, cuenta: s.filas.length, ayuda: s.ayuda, abierta: true, accion: 'proy-seccion',
            clases: ['proy-sec-cab'], datos: { sec: s.sec, orden: String(orden_++) },
            filas: () => s.filas.map(p => fila(p, seccionDe(p, hoy), orden_++, campo ? s.sec : '')).join('') }));
    }
    h.push('<div id="proyectos-vacio" class="vacio" hidden></div></div>');
    return h;
}

/** Cuántos negocios vienen (las unidades de los tipos que se muestran como negocios), en negociación y con propuesta,
 *  según el estado que dice su documento. "" si ningún tipo es de negocios. */
export function textoNegocios(todas: cli.JsonProyecto[]): string {
    if (!listas.todas().some(l => l.forma === 'negocios')) return '';
    const negocios = todas.filter(p => listas.listaDe(p)?.forma === 'negocios');
    const negociacion = negocios.filter(p => rangoEstado(p.estado ?? '') === 1).length;
    const propuesta = negocios.filter(p => rangoEstado(p.estado ?? '') === 2).length;
    const n = negociacion + propuesta;
    return n ? `se vienen ${n} negocio${n === 1 ? '' : 's'}: ${negociacion} en negociación, ${propuesta} con propuesta` : 'ningún negocio en propuesta ni en negociación';
}

/** Cuántas iniciativas vivas hay, en cuántos grupos y cuántas no van (terminadas o descartadas), para el globo de la
 *  barra: «28 iniciativas en 2 programas · 4 terminadas o descartadas, fuera». */
export function textoIniciativas(inis: readonly cli.JsonProyecto[], campo: string, voc: Vocabulario = SIN_VOCABULARIO): string {
    const vivas = inis.filter(p => !cerradaIniciativa(p, voc));
    const n = vivas.length, fuera = inis.length - n;
    const ps = campo ? programas(agrupar(vivas, campo)) : 0;
    const grupo = campo === 'programa' ? 'programa' : 'grupo';
    return `${n} iniciativa${n === 1 ? '' : 's'}${ps ? ` en ${ps} ${grupo}${ps === 1 ? '' : 's'}` : ''}`
        + `${fuera ? ` · ${fuera} terminada${fuera === 1 ? '' : 's'} o descartada${fuera === 1 ? '' : 's'}, fuera` : ''}`;
}

/** Las filas de pendientes de una lista del detalle: la ranura del código solo si alguna lo tiene (una tarea de un
 *  proveedor); si son todas casillas del documento, sin ella. */
function filasPendientes(ps: readonly Pendiente[]): string[] {
    const sinCodigo = !ps.some(t => !!t.fila.ficha || !!t.fila.proveedor);
    return ps.map(t => filaTarea(t, { sinCodigo }));
}

/** Una sección del README ya dibujada para el detalle: su clave (con ella, la página recuerda si estaba abierta al
 *  repintar), su título, su texto propio en html, lo que se lee de ella plegada, si no tiene contenido propio, qué es
 *  para el resumen (readme.claseDe) y las suyas. */
export interface ParteVista { k: string; titulo: string; html: string; vistazo: string; vacia: boolean; clase: readme.Clase; subs: ParteVista[]; resumen?: string }

/** El README dibujado: su entrada (el título y lo que va antes de la primera sección, el resumen del documento), sus
 *  secciones, los datos de su ficha (campo y valor, en html) y el documento entero, sin su frontmatter (`todo`: la pestaña
 *  «documento»). `falla`: no se pudo leer. */
export interface ReadmeVisto { entrada: ParteVista | null; partes: ParteVista[]; datos: [string, string][]; falla?: string; todo?: string }

export interface DetalleProyecto {
    p: cli.JsonProyecto;
    /** su dirección de objeto, y los campos que se cambian en él (telar.campos, los de su arquetipo), en su orden: los
     *  dibuja web/campos.ts */
    direccion?: string;
    campos?: string[];
    /** es una iniciativa (de los arquetipos que el modo llama así): cómo va lo dice su frontmatter, con este campo de
     *  programa y el vocabulario de sus estados (iniciativas.ts) */
    iniciativa?: { campo: string; voc?: Vocabulario; programas?: ReadonlyMap<string, string> };
    pendientes: Pendiente[] | null;   // null: todavía leyendo
    /** las que todavía no toca mostrar (dia.ts, `proximas`): no cuentan entre los pendientes, y se dice cuántas son */
    proximas?: Pendiente[];
    aviso: string;
    readme: ReadmeVisto | null | '';   // null: todavía leyendo; "": no tiene
    /** la barra de mensaje sobre él (web/mensaje.ts, `barra`: la misma de la tarjeta elegida en «tareas»), ya dibujada:
     *  va en el pie de la pantalla (`htmlPieProyecto`) */
    mensaje?: string;
    /** es la ficha de un producto: lo que lo usa, sus repositorios y sus ideas, ya dibujados (productos-lista.ts,
     *  `htmlResumenProducto`), en su resumen */
    producto?: string;
}

/** Un README, partido (readme.ts) y dibujado con el markdown de la página: `bloque` para un texto, `linea` para el
 *  valor de un dato. */
export function verReadme(texto: string, bloque: (md: string) => string, linea: (md: string) => string): ReadmeVisto {
    const r = readme.partir(texto);
    const vista = (p: readme.Parte, k: string): ParteVista => ({
        k, titulo: p.titulo, html: p.md ? bloque(p.md) : '', vistazo: readme.vistazo(p), vacia: readme.vacia(p),
        clase: readme.claseDe(p), subs: p.subs.map((s, i) => vista(s, `${k}.${i}`)),
        // en el resumen, lo que espera de otros va sin la cita del comienzo si trae algo más: en una plantilla, la
        // ayuda de qué va ahí
        resumen: readme.claseDe(p) === 'abierto' && p.md ? bloque(readme.sinAyuda(p.md)) : undefined,
    });
    const entrada: readme.Parte = { titulo: r.titulo || 'entrada', md: r.intro, subs: [] };
    const ficha = r.partes.find(p => readme.claseDe(p) === 'datos');
    return {
        // la entrada no está nunca vacía: si es solo una cita, la cita es el resumen del documento
        entrada: r.intro ? { ...vista(entrada, 'e'), vacia: false } : null,
        partes: r.partes.map((p, i) => vista(p, String(i))),
        // el estado ya está arriba, en palabras de la página
        datos: ficha ? readme.datos(ficha, ['estado']).map(([k, v]): [string, string] => [esc(k), linea(v)]) : [],
        todo: bloque(texto.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, '')),
    };
}

/** Cómo va, la primera fila del cuerpo del detalle, en una línea (entera en su globo): el círculo de su fase, en su
 *  ranura como en la lista, y su estado efectivo (y si es a mano, desde cuándo) y su plazo: la etapa, de cuándo a cuándo,
 *  lo que no cuadra y el enlace a su fuente. De una iniciativa, lo suyo (iniciativas.ts, `comoVaIniciativa`); de un
 *  producto, su estado y su tipo. */
function htmlComoVa(p: cli.JsonProyecto, iniciativa?: { campo: string; voc?: Vocabulario; programas?: ReadonlyMap<string, string> }): string {
    let marca: string, dice: string[];
    if (iniciativa) {
        const c = comoVaIniciativa(p, iniciativa.campo, iniciativa.voc, iniciativa.programas);
        [marca, dice] = [c.peso, c.partes];
    } else if (p.producto) {
        // un producto no tiene plazo ni fase: su estado (el campo de su arquetipo, o lo que dice su documento) y su tipo
        const estado = p.valores?.estado || p.estado_fuente?.completo || p.estado_completo || '';
        marca = `<span class="i tono-tenue">${I.paquete}</span>`;
        dice = [estado ? `<b>${esc(estado)}</b>` : '<span class="dim">sin estado</span>', `<span class="dim">de los ${esc(p.producto)}</span>`];
    } else {
        const sec = seccionDe(p);
        const mano = aMano(p);
        const otro = desacuerdo(p);
        const pl = p.plazo;
        // el círculo de su sección, como en la lista: pausado o terminado (a mano, también) no dice su fase
        const senal = senalFase(sec, pl, p.estado_completo);
        marca = senal?.circulo ? `<span class="senal${senal.tono ? ` tono-${senal.tono}` : ''}">${circulo(senal.circulo)}</span>` : '';
        dice = [`<b>${esc(NOMBRE[sec])}</b>${mano ? ` <span class="dim">${esc(mano)}</span>` : ''}`];
        // lo que dice su fuente, si no calza: para ir a corregirlo allá
        if (otro) dice.push(`<span class="dim desacuerdo-p"><span class="i">${I.desacuerdo}</span> ${esc(otro)}</span>`);
        if (!pl) dice.push(`<span class="dim">sin plazo${p.estado_completo && !efectivo(p.estado ?? '') ? `; su documento dice «${esc(p.estado_completo)}»` : ''}</span>`);
        else {
            // la etapa, si no la dijo ya lo de su fuente
            if (pl.etapa && !otro) dice.push(esc(pl.etapa));
            dice.push(pl.fin > pl.inicio ? `${esc(diaCorto(pl.inicio))} → ${esc(diaCorto(pl.fin))}` : `desde ${esc(diaCorto(pl.inicio))}`);
            // lo que no cuadra; el plazo de uno terminado a mano ya no vence (y lo que decía, va en lo de su fuente)
            if (pl.aviso) dice.push(`<span class="tono-atencion">${esc(pl.aviso)}</span>`);
            if (pl.enlace) dice.push(`<a data-accion="proy-enlace" data-valor="${esc(pl.enlace)}" title="${esc(pl.enlace)}">${esc(pl.fuente || 'su fuente')}</a>`);
        }
    }
    const html = dice.join(' · ');
    const entero = html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    return `<div class="det-va"><span class="det-va-marca">${marca}</span><span class="det-va-texto" title="${esc(entero)}">${html}</span></div>`;
}

/** Las pestañas del detalle. Cuál se ve lo recuerda la página (vista.ts, `pd`): al elegir otro proyecto, la misma. */
const PESTANAS = ['resumen', 'pendientes', 'documento'] as const;

/** Un texto del resumen, recortado a unas líneas; «más» lo muestra entero (vista.ts lo muestra solo si no cabe). */
const recorte = (k: string, html: string, base: string): string =>
    `<div class="det-md recorte" data-k="${esc(k)}" data-base="${esc(base)}">${html}</div><a class="mas" hidden>más</a>`;

/** Una sección con las suyas, seguida (en el resumen no se pliega). */
const entera = (x: ParteVista): string => (x.resumen ?? x.html) + x.subs.map(s => `<h5>${esc(s.titulo)}</h5>${entera(s)}`).join('');

/** Una sección del resumen, como las de una pantalla (dia.css, `h2.sec`: las de la barra de hilos): una línea arriba, de
 *  borde a borde, y su título en la tinta de las cabeceras, con su cuenta tenue al lado. */
export const seccionResumen = (titulo: string, cuerpo: string, cuenta = ''): string =>
    `<div class="bloque det-r"><h2 class="sec">${esc(titulo)}${cuenta ? ` <span class="cuenta">${esc(cuenta)}</span>` : ''}</h2>${cuerpo}</div>`;

/** Lo que pasó y nadie cerró (telar.sin_cerrar): las tres más recientes, y las demás en «N más». Un clic en una abre dónde
 *  se cierra: su documento, o su página en el gestor de proyectos. telar no la cierra. */
function htmlPasadas(p: cli.JsonProyecto): string {
    const todas = pasadas(p);
    if (!todas.length) return '';
    const filas = todas.map(x => {
        const doc = /^([^:]+\.(?:md|markdown)):\d+$/.exec(x.fuente)?.[1];
        const donde = doc || x.enlace;
        const dias = x.fin > x.inicio ? `${diaCorto(x.inicio)} → ${diaCorto(x.fin)}` : diaCorto(x.fin);
        return item({ clases: ['pasada'], inicio: [null], titulo: x.titulo, meta: { texto: diaCorto(x.fin) },
            ayuda: `${x.titulo}\n${x.clase === 'sesion' ? 'sesión' : x.clase} · ${dias}\n${donde ? `se cierra en ${x.fuente}` : `lo dice ${x.fuente || 'su fuente'}: se cierra allá`}`,
            ...donde ? { enlace: { accion: 'proy-enlace', datos: { valor: donde } } } : {} });
    });
    const mas = filas.slice(3);
    return seccionResumen('pasado sin cerrar', filas.slice(0, 3).join('')
        + (mas.length ? `<details class="det-mas" data-k="pasadas"><summary>${mas.length} más</summary>${mas.join('')}</details>` : ''), String(todas.length));
}

/** El resumen: lo que pide atención antes que lo que explica. Cómo va según su documento, lo próximo, lo que
 *  pasó sin cerrarse, lo que espera de otros, qué es, sus datos y dónde está. Lo que no tiene, no se muestra. */
function htmlResumen(d: DetalleProyecto): string {
    const { p } = d;
    const r = d.readme || undefined;
    const h: string[] = ['<div class="det-pane" data-pane="resumen">'];
    const deClase = (c: readme.Clase) => (r?.partes ?? []).filter(x => x.clase === c && !x.vacia).slice(0, 2);
    for (const x of deClase('estado')) h.push(seccionResumen(x.titulo, recorte(`r${x.k}`, entera(x), p.ruta)));
    const pend = d.pendientes;
    // lo próximo: los tres primeros (todos, en su pestaña, que dice cuántos son)
    h.push(seccionResumen('próximos', pend === null ? '<div class="vacio">leyendo…</div>' : !pend.length
        ? `<div class="vacio">nada pendiente${d.proximas?.length ? ` · ${d.proximas.length} ${d.proximas.length === 1 ? 'próxima' : 'próximas'}, en su pestaña` : ''}</div>`
        : filasPendientes(pend.slice(0, 3)).join(''), pend && pend.length > 3 ? `3 de ${pend.length}` : ''));
    h.push(htmlPasadas(p));
    if (d.producto) h.push(d.producto);
    for (const x of deClase('abierto')) h.push(seccionResumen(x.titulo, recorte(`r${x.k}`, entera(x), p.ruta)));
    if (d.readme === null) h.push(seccionResumen('qué es', '<div class="vacio">leyendo…</div>'));
    else if (r?.falla) h.push(`<div class="vacio falla">${esc(r.falla)}</div>`);
    else if (r?.entrada) h.push(seccionResumen('qué es', recorte('re', r.entrada.html, p.ruta)));
    const datos = htmlDatos(d);
    if (datos) h.push(seccionResumen('datos', datos));
    h.push(`<div class="det-pie">${[(d.campos ?? []).includes('area') ? '' : p.area, p.arquetipo, p.ruta].filter(Boolean).map(x => esc(x ?? '')).join(' · ')}`
        + `${p.modificado ? ` · tocado ${esc(haceCorto(p.modificado))}` : ''}</div></div>`);
    return h.join('');
}

/** «&amp;» → «&»: un texto que ya viene escapado (el campo de un dato del README), para escaparlo una vez al dibujarlo. */
const sinEsc = (h: string): string => h.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/** Los datos del detalle, cada uno un campo (componentes/campo-editable.ts, web/campos.ts): primero los que declara su
 *  arquetipo (su estado, su responsable, su plazo…), que se cambian aquí; después los de su README que no son de esos, y
 *  su plazo si no se declara: se ven, no se cambian, y su globo dice dónde. Los seis primeros a la vista; los demás, en
 *  «N más». "" si no tiene ninguno. */
function htmlDatos(d: DetalleProyecto): string {
    const { p } = d;
    const dir = d.direccion ?? '';
    const claves = dir ? (d.campos ?? []).filter(k => campos.campoDe(dir, k)) : [];
    // las filas de su tabla de campos que ya son un campo declarado (`{campo:Estado}`) no van dos veces
    // (y un dato de su README que se llama como un campo, «Dueño» y `dueno`, tampoco)
    const enTabla = new Set(claves.flatMap(k => {
        const x = campos.campoDe(dir, k);
        return [/^\{campo:(.+)\}$/.exec(x?.e.en ?? '')?.[1] ?? '', k, x?.c.nombre ?? ''].filter(Boolean).map(n => normalizar(n));
    }));
    const soloVer = (clave: string, nombre: string, porque: string, html: string, tipo: CE.TipoCampo = 'texto', valor = '') =>
        CE.campoFila({ campo: { clave, nombre, tipo, soloLectura: porque }, valor, html: html || undefined, de: dir });
    const otras: string[] = [];
    if (!claves.includes('plazo') && p.plazo?.fin) {
        otras.push(soloVer('plazo', 'plazo', `lo dice ${p.plazo.fuente || 'su cronograma'} (telar fechas): se cambia allá`,
            cerradoAMano(p) ? esc(CE.fechaCorta(p.plazo.fin)) : '', 'fecha', p.plazo.fin));
    }
    (d.readme && !d.readme.falla ? d.readme.datos : []).forEach(([k, v], i) => {
        const nombre = sinEsc(k);
        if (enTabla.has(normalizar(nombre)) || (normalizar(nombre) === 'plazo' && !claves.includes('plazo') && p.plazo?.fin)) return;
        otras.push(soloVer(`readme-${i}`, nombre, 'su perfil no lo declara: se cambia en su README', v));
    });
    // una fecha de un terminado o descartado a mano va sin «venció hace 4d»; el plazo propio sin valor dice el de su
    // fuente («el del PMO · lun 23 nov»)
    const comoSeVe = (k: string): string | undefined => {
        const x = campos.campoDe(dir, k);
        if (!x || x.c.tipo !== 'fecha') return undefined;
        if (/^\d{4}-\d{2}-\d{2}$/.test(x.valor)) return cerradoAMano(p) ? esc(CE.fechaCorta(x.valor)) : undefined;
        const pf = k === 'plazo' ? p.plazo_fuente : null;
        return pf?.fin ? `<span class="campo-vacio">${esc(x.c.vacio ?? 'el de su fuente')} · ${esc(CE.fechaCorta(pf.fin))}</span>` : undefined;
    };
    const filas = [...claves.map(k => campos.fila(dir, k, { html: comoSeVe(k) })), ...otras];
    if (!filas.length) return '';
    const vista = filas.slice(0, Math.max(6, claves.length));
    const mas = filas.slice(vista.length);
    return `<div class="det-campos" data-base="${esc(p.ruta)}">${CE.campos(vista)}`
        + (mas.length ? `<details class="det-mas" data-k="datos"><summary>${mas.length} más</summary>${CE.campos(mas)}</details>` : '') + '</div>';
}

/** Los pendientes: todos (pedirle a un agente que revise cuáles ya se hicieron es un ícono de la barra). */
function htmlPendientes(d: DetalleProyecto): string {
    const h: string[] = ['<div class="det-pane" data-pane="pendientes">'];
    if (d.aviso) h.push(`<div class="vacio falla">${esc(d.aviso)}</div>`);
    if (d.pendientes === null) h.push('<div class="vacio">leyendo…</div>');
    else if (!d.pendientes.length) h.push('<div class="vacio">nada pendiente</div>');
    else h.push(...filasPendientes(d.pendientes));
    const prox = d.proximas ?? [];
    if (d.pendientes && prox.length) {
        h.push(`<details class="det-mas" data-k="proximas"><summary title="todavía no toca: cada una aparece sola en su día">${prox.length} ${prox.length === 1 ? 'próxima' : 'próximas'}</summary>`
            + `${filasPendientes(prox).join('')}</details>`);
    }
    h.push('</div>');
    return h.join('');
}

/** El documento: su README entero, con la prosa compartida (media/css/prosa.css, la del visor y la lectura de un hilo: la
 *  decidió la persona el 26-nov), para leerlo de corrido. Sin su frontmatter. */
function htmlDocumento(d: DetalleProyecto): string {
    const r = d.readme, base = d.p.ruta;
    const cuerpo = r === null ? '<div class="vacio">leyendo…</div>' : !r ? '<div class="vacio">sin README</div>'
        : r.falla ? `<div class="vacio falla">${esc(r.falla)}</div>`
        : r.todo ? `<div class="prosa prosa-md det-doc" data-base="${esc(base)}">${r.todo}</div>` : '<div class="vacio">vacío</div>';
    return `<div class="det-pane" data-pane="documento">${cuerpo}</div>`;
}

/** Lo que se le hace al proyecto elegido, en el pie de la pantalla (pie-elegido.ts, como la tarjeta elegida de
 *  «tareas»): abrir su README; ir a su hilo (o retomarlo, o abrirle uno con el agente); consolidar sus pendientes; y su
 *  ⋯. Cada una en su grupo (un corte entre ellas, como en «tareas»), un ícono en el color de lo que hace con su nombre en el globo; un clic, `proy-pie` con su valor. */
export function accionesProyecto(p: cli.JsonProyecto): Casilla[][] {
    const ir = p.vivo ? 'ir a su hilo' : p.hilo ? 'retomar su hilo' : 'abrir con el agente';
    const ayudaIr = p.hilo ? `«${p.hilo}»${p.vivo ? '' : ' (dormido)'}` : 'un hilo nuevo, con el agente cargando el proyecto';
    return [
        [{ valor: 'readme', nombre: 'abrir su README', icono: I.documento, color: C.ir, ayuda: `${p.ruta}/README.md` }],
        [{ valor: 'hilo', nombre: ir, icono: I.agente, color: C.agente, ayuda: ayudaIr }],
        [{ valor: 'consolidar', nombre: 'consolidar sus pendientes', icono: I.consolidar, color: C.hecho,
           ayuda: 'un agente revisa cada uno abierto del README, busca si ya se hizo y marca lo hecho con su prueba (/consolidar)' }],
        [{ valor: 'menu', nombre: 'más', icono: I.menu, color: C.otro, ayuda: 'la carpeta, copiar la ruta, archivar su hilo' }],
    ];
}

/** El pie de la pantalla con un proyecto elegido (pie-elegido.ts, el mismo de «tareas»): sus acciones y la barra de
 *  mensaje sobre él. Sin elegido, nada (como «tareas» sin tarjeta). */
export function htmlPieProyecto(d: DetalleProyecto | undefined): string {
    return d ? pieElegido({ grupos: accionesProyecto(d.p), accion: 'proy-pie' }, d.mensaje ?? '') : '';
}

/** La columna derecha: arriba, quedándose, su barra (componentes/pantalla.ts: el nombre, tal cual y cortado con «…»,
 *  entero en su globo, y su ✕), cómo va en una línea y las pestañas; abajo, la pestaña que se ve: el resumen, los
 *  pendientes o el documento. Lo que se le hace y la barra de mensaje van en el pie de la pantalla (`htmlPieProyecto`). */
export function htmlDetalleProyecto(d: DetalleProyecto | undefined): string {
    // sin elegido, nada: la lista ocupa el ancho entero (proyectos.css, `.proy-dos` sin `.det-cab`)
    if (!d) return '';
    const { p } = d;
    const n = d.pendientes?.length ?? 0;
    // en una columna (el teléfono) el detalle es una pantalla propia: «‹» vuelve a la lista (en dos, no se ve: proyectos.css)
    const cab = barra({ volver: { accion: 'proy-volver', icono: I.atras, ayuda: 'volver a la lista (⎋)' },
        nombre: p.nombre, literal: true, ayuda: `${p.nombre}\n${p.ruta}`, acciones: [
        // ✕: lo deja sin elegir y la lista vuelve al ancho entero (en una columna no se ve: ahí está «‹»)
        { accion: 'proy-cerrar', icono: I.cerrar, ayuda: 'cerrar el detalle (⎋)' },
    ] });
    // lo cambiado desde «cómo va» (el círculo del estado de una iniciativa), con su deshacer, justo debajo
    return `<div class="det-cab" data-mismo="${esc(p.ruta)}">${cab}${htmlComoVa(p, d.iniciativa)}${d.direccion ? campos.linea('cab', d.direccion) : ''}`
        // sus pestañas (componentes/pestanas.ts): la abierta la marca la página (vista.ts, `aplicarDetalle`), sin repintar
        + pestanas({ nombre: 'proyecto', activa: '', clases: ['det-pest'],
            pestanas: PESTANAS.map(k => ({ valor: k, nombre: k, datos: { pest: k }, ...(k === 'pendientes' && n ? { cuenta: n } : {}) })) }) + '</div>'
        + htmlResumen(d) + htmlPendientes(d) + htmlDocumento(d);
}

/** La pestaña de proyectos: la lista, el elegido y su detalle, y las viñetas pendientes de los documentos. Las
 *  otras pantallas le preguntan de qué proyecto es algo y qué tiene pendiente (Ahora de táctica, la columna de «tareas»). */
export class PantallaProyectos implements Pantalla, campos.Superficie {
    readonly pantallas = ['proyectos'] as const;
    /** la lista no cambia con el reloj: repintarla cada minuto solo movería el scroll */
    readonly conReloj = [] as const;
    /** todas las unidades del perfil: las de la lista común de la página (web/proyectos-lista.ts) */
    get lista(): cli.JsonProyecto[] | undefined { return comun.lista(); }
    /** el vocabulario de estados de las iniciativas (`[iniciativas]`): con él, su estado se cambia desde la lista */
    get vocabulario(): Vocabulario { return this.delPerfil().vocabulario; }
    /** los campos que se cambian en las unidades de cada arquetipo (telar.campos, `campos` de `GET /proyectos`) */
    private get declaraciones(): Record<string, Record<string, cli.JsonEditable>> { return comun.datos()?.campos ?? {}; }
    /** los programas (`programas` de `GET /proyectos`): no van en la lista; dan el nombre de los grupos de iniciativas */
    private get programas(): Map<string, string> { return this.delPerfil().programas; }
    /** las fuentes de fechas que no contestaron: sin ellas, esos proyectos van sin plazo */
    private get fallas(): string[] { return comun.datos()?.fallas ?? []; }
    /** lo que se arma una vez de lo leído (`de`) */
    private armado?: { de: cli.JsonProyectos | undefined; vocabulario: Vocabulario; programas: Map<string, string> };
    /** el aviso si la lista no llegó */
    private aviso = '';
    /** cuántas veces se entró a la pantalla: lo que insiste de una entrada de antes, se suelta */
    private vez = 0;
    /** el proyecto elegido en la lista, y lo que se muestra de él a la derecha */
    private sel = '';
    private det?: DetalleProyecto;
    /** las viñetas pendientes de todos los documentos: se leen una vez por entrada a la pantalla */
    private pendRepo?: cli.JsonFila[];
    private pendRepoAviso = '';
    /** de cuándo son (los números de las tareas con que se leyeron, web/cambios.ts): una viñeta tachada después ya no se cuenta mientras se releen */
    private pendRepoDesde: Numeros = {};
    /** cambió un documento con la pantalla fuera de la vista: las viñetas se releen al usarlas */
    private pendRepoVieja = false;
    /** las personas que ofrece el proveedor de tareas como responsables (ver `personasConocidas`) */
    private personas?: string[];
    /** la clave del tipo que se eligió ver (las pestañas de `cabecera`); "" o uno sin unidades en este mundo: el primero.
     *  Con la tabla y el módulo, se recuerda en el navegador (RECUERDO): al recargar, se ve lo mismo */
    private vista = '';
    /** el módulo que va dentro de proyectos (`dentro = "proyectos"`: el gantt) que se eligió en la fila de las vistas; "" si
     *  la lista o la tabla. La pestaña «proyectos» vuelve a él */
    private modulo = '';
    /** la primera casilla abierta del README de cada iniciativa (su próximo paso, si no tiene otro): se leen al ver
     *  un tipo con esa forma, una vez por entrada a la pantalla */
    private casillas = new Map<string, string>();
    /** la tabla extendida (↔, una vista de la barra): en palabras; elegir un proyecto abre su detalle al lado */
    private tabla = false;
    /** lo elegido de cada lista (`GET /config`): sus columnas, por qué se agrupa y sus filtros; la que no está, como siempre
     *  (elegir-lista.ts) */
    private guardado: Guardado = guardadoDe();
    /** lo que dice `telar productos` (las columnas de los productos y su detalle): se lee al ver uno, y otra vez al entrar a
     *  la pantalla o al cambiar la lista (`prodsAtras`), con lo de antes a la vista mientras llega */
    private prods?: ProductosLeidos;
    private prodsAtras = true;
    private leyendoProds = false;

    readonly acciones: Record<string, Accion> = {
        // la pestaña: lo que se veía (el tipo, y en él la lista, la tabla o el módulo)
        'proyectos': () => this.irALoVisto(),
        // un tipo (una pestaña de `cabecera`), por su clave, con la vista que se tenía si va en él; desde otra pantalla (todo),
        // lo abre. O una vista de la fila: la lista, la tabla extendida o un módulo que va dentro (`bloque:gantt`)
        'proy-vista': v => {
            if (!v) return;
            if (v === 'lista' || v === 'tabla') { this.tabla = v === 'tabla'; this.modulo = ''; }
            else if (v.startsWith('bloque:')) this.modulo = v.slice(7);
            else this.vista = v;
            // la tabla va en los tipos que tienen una, y los módulos en los que se muestran como proyectos: si el que se ve no, el primero
            if (v === 'tabla' && !conTabla(this.visible())) this.vista = this.hay().find(conTabla)?.clave ?? '';
            if (v.startsWith('bloque:') && !this.vaEn(this.visible())) this.vista = this.hay().find(l => this.vaEn(l))?.clave ?? '';
            this.recordarVista();
            return this.irALoVisto();
        },
        'proyecto': v => v && this.abrirProyecto(v),
        // ✕ en la barra del detalle (o ⎋): sin elegido, la lista a todo el ancho
        'proy-cerrar': () => { this.sel = ''; this.det = undefined; this.pintar(); },
        // en la lista y en la tabla extendida: su detalle, al lado, sin cambiar lo que se ve a la izquierda
        'proy-sel': v => v && this.ver(v),
        // ir a uno desde otra pantalla: a la subvista donde está
        'proy-ir': v => { if (v) { this.sel = v; this.vista = this.tipoDe(v); this.modulo = ''; this.recordarVista(); return this.abrir(); } },
        'proy-menu': (v, m) => v && entidades.menuDe(`proyecto:${v}`, m.donde),
        // el estado de una iniciativa: el menú de su campo (web/campos.ts), junto a donde se hizo clic; desde la lista, la
        // línea de cambio va al pie, y desde «cómo va» del detalle, debajo de ella
        'ini-estado': (v, m) => v && this.cambiarEstado(v, m.donde, 'celda'),
        'ini-estado-cab': (v, m) => v && this.cambiarEstado(v, m.donde, 'cab'),
        'proy-consolidar': v => v && this.consolidar(v),
        // las acciones del elegido, en el pie de la pantalla (`accionesProyecto`)
        'proy-pie': (v, m) => {
            const ruta = this.det?.p.ruta;
            if (!ruta) return;
            if (v === 'readme') return modelo.raiz && !ruta.includes('..') ? abrirEnlace(rutas.unir(modelo.raiz, ruta, 'README.md')) : undefined;
            if (v === 'hilo') return this.abrirProyecto(ruta);
            if (v === 'consolidar') return this.consolidar(ruta);
            if (v === 'menu') return entidades.menuDe(`proyecto:${ruta}`, m.donde);
        },
        // el ícono «columnas» de la barra: cuáles se ven en la lista (o en la tabla) y en qué orden
        'proy-columnas': (_v, m) => this.elegirColumnas(m.donde),
        // el ícono «agrupar»: por qué campo se parte la lista en secciones
        'proy-agrupar': (_v, m) => this.elegirAgrupar(m.donde),
        // el ícono «filtros»: cuáles tiene la barra de la lista
        'proy-filtros': (_v, m) => this.elegirFiltros(m.donde),
        'proy-enlace': (v, m) => v && this.enlaceReadme(v, String(m.datos ?? '')),
        // en el detalle de un producto: lo que lo usa (en su tipo, si se lista; si no, donde vive), un repositorio (su
        // carpeta en el visor, o su página) y una idea (su archivo)
        'prod-usa': v => {
            if (!v) return;
            if (!this.tipoDe(v)) return abrirEnlace(`proyecto:${v}`);
            this.vista = this.tipoDe(v); this.modulo = ''; this.recordarVista();
            this.pintar();
            return this.ver(v);
        },
        'prod-repo': v => {
            const [abre, donde] = JSON.parse(v || '[]') as string[];
            if (!donde) return;
            if (abre === 'remoto') return ui.abrirExterno(donde);
            return donde.startsWith('/') ? ui.abrirArchivo(donde) : abrirEnlace(`archivo:${donde}`);
        },
        'prod-idea': v => v && abrirEnlace(`archivo:${v}`),
        'menu-vineta': (v, m) => v && this.menuVineta(v, m.donde),
    };

    constructor(private readonly t: Tablero) {
        const r = enNavegador.get<{ tipo?: unknown; tabla?: unknown; modulo?: unknown }>(RECUERDO);
        this.vista = typeof r?.tipo === 'string' ? r.tipo : '';
        this.tabla = r?.tabla === true;
        this.modulo = typeof r?.modulo === 'string' ? r.modulo : '';
        entidades.registrar('proyecto', ruta => this.accionesDe(ruta));
        comun.usar({ seVe: () => this.seVe(), alCambiar: n => this.llego(n) });
        // el modo dice qué son proyectos y negocios: al cambiarlo, la lista se rehace
        modos.alCambiar(() => { if (this.t.pantalla === 'proyectos' && this.lista) this.pintar(); });
        mundo.alCambiar(() => { if (this.t.pantalla === 'proyectos' && this.lista) this.pintar(); });
    }

    private delPerfil(): { vocabulario: Vocabulario; programas: Map<string, string> } {
        const de = comun.datos();
        if (!this.armado || this.armado.de !== de) this.armado = { de, vocabulario: de ? vocabularioDe(de.iniciativas) : SIN_VOCABULARIO, programas: nombresProgramas(de?.programas) };
        return this.armado;
    }

    /** La lista al día, para usarla ahora (web/proyectos-lista.ts): no pide nada si no quedó atrás. */
    async asegurar(): Promise<void> { await comun.asegurar(); }

    /** Si las viñetas que se tienen quedaron atrás: cambió una casilla o un documento. */
    private pendRepoAtras(): boolean { return this.pendRepoVieja || atras(this.pendRepoDesde, 'tareas').includes('tareas'); }

    /** Las viñetas pendientes de los documentos, si todavía no se leyeron o quedaron atrás. */
    async asegurarPendientes(): Promise<void> {
        if (this.pendRepo && !this.pendRepoAtras()) return;
        const r = await cli.pendientesRepo();
        if (r.datos) { this.pendRepo = r.datos.pendientes; this.pendRepoDesde = r.numeros ?? {}; this.pendRepoVieja = false; }
    }

    /** La pantalla de proyectos. Lo que se tiene se ve al tiro; la lista se pide si no hay, si quedó atrás de sus números
     *  o si es de hace rato (`VALE`). */
    async abrir(): Promise<void> {
        this.t.ir('proyectos');
        const vez = ++this.vez;
        this.prodsAtras = true;
        this.aviso = '';
        const alDia = comun.alDia();
        if (!alDia || this.pendRepoAtras()) { this.pendRepo = undefined; this.pendRepoVieja = false; this.casillas.clear(); }
        // recargada (un despliegue): la lista de antes mientras llega la de ahora, en vez de la pantalla vacía
        comun.recordar();
        if (!this.lista) this.pintar('leyendo los proyectos…');
        else this.pintar();
        // los pendientes de los documentos se piden en paralelo: la lista no los espera
        const sigue = () => this.t.pantalla === 'proyectos' && vez === this.vez;
        const repo = this.pendRepo ? undefined : cli.insistir(cli.pendientesRepo, sigue, r => {
            // si telar no respondió, siguen sin leerse («leyendo…», no «nada pendiente»): lo dice la franja, y se insiste
            this.pendRepo = r.datos?.pendientes ?? (r.sinRespuesta ? undefined : []);
            this.pendRepoDesde = r.numeros ?? {};
            this.pendRepoAviso = cli.motivo(r);
            if (this.t.pantalla !== 'proyectos') return;
            this.recontar();
        });
        // las columnas elegidas, por qué se agrupa y sus filtros, de la configuración (la misma en cualquier navegador): si cambiaron, se repinta
        void cli.config().then(c => {
            const g = guardadoDe(c.datos);
            if (!c.datos || JSON.stringify(g) === JSON.stringify(this.guardado)) return;
            this.guardado = g;
            if (this.t.pantalla === 'proyectos' && this.lista) this.pintar();
        });
        if (alDia) {
            if (this.sel) void this.ver(this.sel);
            await repo;
            return;
        }
        // lo que llega lo pinta `llego`; aquí, lo que se dice si no llegó (o que esta vez sí)
        await cli.insistir(async () => await comun.asegurar() ?? { datos: comun.datos() }, sigue, r => {
            const aviso = cli.motivo(r, 'telar proyectos no contestó');
            const otro = aviso !== this.aviso || !r.datos;
            this.aviso = aviso;
            if (otro && this.t.pantalla === 'proyectos') this.pintar(r.sinRespuesta && !this.lista ? 'leyendo los proyectos…' : '');
            if (this.sel && this.det?.p.ruta !== this.sel) void this.ver(this.sel);
        });
        await repo;
    }

    /** Las cuentas de pendientes cambiaron. La lista ya está pintada: solo se le dan, para filtrar «con pendientes»; las
     *  iniciativas se repintan, que su próximo paso sale de esas tareas y casillas. */
    private recontar(): void {
        const cuentas = this.cuentasPendientes();
        if (this.visible().forma === 'iniciativas') this.pintar();
        else if (cuentas) this.t.panel?.cuentasProyectos(Object.fromEntries(cuentas));
        if (this.sel) void this.ver(this.sel, false);
    }

    // ── estar al día (web/cambios.ts) ──

    private seVe(): boolean { return this.t.pantalla === 'proyectos' && !!this.t.panel?.visible; }

    /** Lo que sigue esta pantalla, mientras se ve: las casillas de los documentos. La lista la sigue la común, que avisa
     *  (`llego`); las tareas con archivo llegan con el día (panel.ts, `actualizar`), y los hilos, con el modelo (`conHilos`). */
    seguidas(): Seguida[] {
        return [
            { coleccion: 'tareas', soloAqui: true, leido: () => (this.seVe() && this.pendRepo ? this.pendRepoDesde : undefined), leer: () => this.releerCasillas(),
              // una tarea con archivo no está en las casillas: solo se anota que ya se sabe
              leerSolo: async (c, hasta) => {
                  if (c.some(x => cli.esCasilla(x.direccion ?? ''))) await this.releerCasillas();
                  else this.pendRepoDesde = { ...this.pendRepoDesde, ...hasta };
              } },
        ];
    }

    /** Cambió la lista común. Si cambió un documento (y no un campo, que escribe telar), sus casillas también pueden ser otras. */
    private llego(n: comun.Novedad): void {
        // lo que lo usa y las ideas pueden haber cambiado con cualquier ficha: se relee al volver a mostrarlo
        if (n.entera || n.rutas.size) this.prodsAtras = true;
        if (n.entera && n.documentos) this.casillas.clear(); else for (const ruta of n.rutas) this.casillas.delete(ruta);
        this.conHilos();
        this.repintarLeido(ruta => n.entera || n.rutas.has(ruta));
        if (!n.documentos || !this.pendRepo || !atras(this.pendRepoDesde, 'proyectos').includes('proyectos')) return;
        if (this.t.pantalla === 'proyectos') void this.releerCasillas(); else this.pendRepoVieja = true;
    }

    /** Las casillas de los documentos, otra vez, sin volver a «leyendo…» mientras llegan. */
    private async releerCasillas(): Promise<void> {
        const vez = this.vez;
        const r = await cli.pendientesRepo();
        if (!r.datos || vez !== this.vez) return;
        this.pendRepo = r.datos.pendientes; this.pendRepoDesde = r.numeros ?? {}; this.pendRepoVieja = false; this.pendRepoAviso = '';
        if (this.t.pantalla === 'proyectos') this.recontar();
    }

    /** Llegó lo nuevo: la lista, y el detalle del elegido si sigue ahí (su README, si `cambio` dice que es de los que cambiaron). */
    private repintarLeido(cambio: (ruta: string) => boolean): void {
        const p = this.lista?.find(x => x.ruta === this.sel);
        if (!p) { this.sel = ''; this.det = undefined; }
        if (this.t.pantalla !== 'proyectos') return;
        // el detalle, antes de pintar: si no, la lista se dibuja con el de antes
        if (p && this.det) this.det.p = p;
        this.pintar();
        if (p) void this.ver(p.ruta, cambio(p.ruta) ? 'callado' : false);
    }

    /** El hilo de cada unidad y si está vivo, de la lista de hilos que la página ya sigue (modelo.ts): que uno se abra o se
     *  cierre no relee nada. Uno que el modelo no tiene queda como lo dijo telar. True si algo cambió. */
    private conHilos(): boolean {
        if (!modelo.leido) return false;
        const de = new Map<string, cli.JsonHilo>();
        for (const h of modelo.hilos) if (h.vinculado && h.relativa && (h.vivo || !de.has(h.relativa))) de.set(h.relativa, h);
        let cambio = false;
        for (const p of this.lista ?? []) {
            const suyo = p.hilo ? modelo.porNombre(p.hilo) : undefined, otro = de.get(p.ruta);
            const h = suyo?.relativa === p.ruta && (suyo.vivo || !otro?.vivo) ? suyo : otro;
            if (!h || (h.nombre === p.hilo && h.vivo === p.vivo)) continue;
            p.hilo = h.nombre; p.vivo = h.vivo; cambio = true;
        }
        return cambio;
    }

    /** Cambió la lista de hilos: si alguna unidad tiene otro hilo, o el suyo se abrió o se cerró, se ve. */
    alCambiarHilos(): void {
        if (this.conHilos() && this.t.pantalla === 'proyectos') this.repintarLeido(() => false);
    }

    /** Llegó el día con tareas nuevas: las cuentas de cada unidad. */
    alCambiarDia(): void { if (this.lista && this.pendRepo && this.t.pantalla === 'proyectos') this.recontar(); }

    /** Guardar un campo (web/campos.ts), sin que la lista común se relea entre medio. */
    private readonly guardarCampo: campos.Guardar = (...x) => comun.alGuardar(() => cli.cambiarCampo(...x));

    /** Los pendientes de un proyecto: las viñetas de su documento y las tareas de un proveedor que
     *  dicen ser de esa carpeta (o de algo adentro). null mientras se leen los del documento. */
    pendientesDe(ruta: string): ReturnType<typeof pendientes> | null {
        const filas = this.filasPorProyecto()?.get(ruta);
        if (!filas) return this.pendRepo ? [] : null;
        return pendientes({ ...(this.t.dia() ?? { fecha: '' }), pendientes: filas } as Dia);
    }

    /** Las próximas de un proyecto: las que todavía no toca mostrar. */
    proximasDe(ruta: string): Pendiente[] {
        const d = this.t.dia();
        if (!d?.proximas?.length) return [];
        const rutas = (this.lista ?? []).map(p => p.ruta);
        return proximas({ ...d, proximas: d.proximas.filter(f => f.clase !== 'evento' && !f.pestana && !!f.proyecto && unidadDe(f.proyecto, rutas) === ruta) });
    }

    /** Las filas pendientes de cada proyecto: las viñetas de su documento, y cada tarea de un
     *  proveedor en el proyecto más hondo que contiene la carpeta que dice ser suya. */
    private filasPorProyecto(): Map<string, cli.JsonFila[]> | null {
        if (!this.pendRepo) return null;
        const rutas = (this.lista ?? []).map(p => p.ruta);
        const m = new Map<string, cli.JsonFila[]>();
        const sumar = (r: string, f: cli.JsonFila) => { if (r) m.set(r, [...(m.get(r) ?? []), f]); };
        const repo = conLoSalido({ fecha: '', pendientes: this.pendRepo, numeros: this.pendRepoDesde } as Dia).pendientes;
        for (const f of repo) if (!f.proveedor && !f.hecho) sumar(f.ruta, f);
        for (const f of this.t.dia()?.pendientes ?? []) {
            if (f.proveedor && f.clase !== 'evento' && !f.hecho && !f.pestana && f.proyecto) sumar(unidadDe(f.proyecto, rutas), f);
        }
        return m;
    }

    private cuentasPendientes(): Map<string, number> | undefined {
        const m = this.filasPorProyecto();
        return m ? new Map([...m].map(([r, fs]) => [r, fs.length])) : undefined;
    }

    /** Elegir un proyecto de la lista: su detalle a la derecha, sin repintar la lista. El README se
     *  dibuja con el Markdown de la página (web/ui.ts); `releer` vuelve a leerlo (al cambiar de proyecto), y
     *  `callado`, con el de antes a la vista mientras llega. */
    private async ver(ruta: string, releer: boolean | 'callado' = true): Promise<void> {
        const p = this.lista?.find(x => x.ruta === ruta);
        if (!p || !this.t.panel) return;
        this.sel = ruta;
        const previo = this.det?.p.ruta === ruta ? this.det.readme : null;
        this.det = { p, pendientes: this.pendientesDe(ruta), proximas: this.proximasDe(ruta), aviso: this.pendRepoAviso, readme: releer === true ? null : previo,
            direccion: comun.direccionDe(p), campos: Object.keys(this.declaraciones[p.arquetipo] ?? {}), mensaje: this.mensajeDe(p),
            ...this.esIniciativa(ruta) ? { iniciativa: { campo: modos.campoIniciativas(this.deForma('iniciativas')), voc: this.vocabulario, programas: this.programas } } : {} };
        this.pintarDetalle();
        if (!releer && previo !== null) return;
        const readme = await this.readmeHtml(ruta);
        if (this.sel !== ruta || !this.det) return;
        this.det.readme = readme;
        this.pintarDetalle();
    }

    private pintarDetalle(): void {
        // la barra de mensaje, al día (el destino que eligió, lo último que mandó): la arma web/mensaje.ts por su dirección
        if (this.det) { this.det.mensaje = this.mensajeDe(this.det.p); this.conProducto(this.det); }
        this.t.parcial('proy-det', htmlDetalleProyecto(this.det));
        this.t.parcial('proy-pie', htmlPieProyecto(this.det));
    }

    /** Lo de un producto en su detalle (lo que lo usa, sus repositorios y sus ideas), de lo que dice `telar productos`: si
     *  no se leyó o quedó atrás, se lee. */
    private conProducto(d: DetalleProyecto): void {
        if (!d.p.producto) { d.producto = undefined; return; }
        this.asegurarProductos();
        d.producto = htmlResumenProducto(d.p, this.prods, seccionResumen);
    }

    /** Lee `telar productos`, si no se leyó o quedó atrás (uno a la vez), y repinta lo que lo usa: la lista de productos, o
     *  el detalle de uno. Si no contesta, las columnas que salen de ahí van vacías y el detalle lo dice. */
    private asegurarProductos(): void {
        if (this.leyendoProds || (this.prods && !this.prodsAtras)) return;
        this.leyendoProds = true; this.prodsAtras = false;
        void cli.productos().then(r => {
            this.leyendoProds = false;
            if (r.datos) this.prods = productosLeidos(r.datos);
            else if (!this.prods) this.prods = { de: new Map(), tipos: new Map(), falla: cli.motivo(r) || 'sin respuesta' };
            if (this.t.pantalla !== 'proyectos') return;
            if (this.visible().forma === 'productos') this.pintar();
            else if (this.det?.p.producto) this.pintarDetalle();
        });
    }

    /** La barra de mensaje sobre una unidad (web/mensaje.ts, la misma de la ficha de una tarea): con su dirección
     *  (`proyecto:<ruta>`, también un negocio o una iniciativa), lo escrito va con su contexto (POST /actuar: su nombre,
     *  su carpeta, su estado entero, su plazo y su hilo), a su hilo, a otro, a uno nuevo o a un agente. */
    private mensajeDe(p: cli.JsonProyecto): string {
        return barraMensaje({ direccion: comun.direccionDe(p), sobre: sinCasa(p) || p.nombre });
    }

    /** El README de una unidad, partido por secciones y dibujado (verReadme). "" si no tiene. */
    private async readmeHtml(ruta: string): Promise<ReadmeVisto | ''> {
        if (!modelo.raiz || ruta.includes('..')) return '';
        let crudo: string | undefined;
        for (const n of ['README.md', 'readme.md']) { crudo = await disco().leer(rutas.unir(modelo.raiz, ruta, n)); if (crudo !== undefined) break; }
        if (crudo === undefined) return '';
        try {
            return verReadme(crudo.slice(0, 300_000), ui.markdown, ui.markdownLinea);
        } catch (e) {
            return { entrada: null, partes: [], datos: [], falla: `no pude leer el README: ${String(e)}` };
        }
    }

    /** Las personas para elegir como responsable: las que ofrece el proveedor de tareas (se pide la
     *  ficha de una tarea cualquiera, una vez) y todos los que ya son responsables de algo. */
    private async personasConocidas(): Promise<string[]> {
        if (!this.personas) {
            const unaTarea = this.t.dia()?.pendientes.find(f => f.ficha && f.proveedor);
            const ficha = unaTarea ? await cli.tarea(unaTarea.id || unaTarea.ref, unaTarea.proveedor) : undefined;
            this.personas = ficha?.datos?.acciones?.find(a => a.rol === 'dueno')?.opciones ?? [];
        }
        const vistos = [...(this.t.dia()?.pendientes ?? []), ...(this.pendRepo ?? [])].map(f => f.dueno ?? '').filter(Boolean);
        return [...new Set([...this.personas, ...vistos])].sort((a, b) => a.localeCompare(b));
    }

    /** El ⋯ de una casilla de un documento (un README): llevarla a su hilo, abrirla donde está,
     *  marcarla hecha o decir quién la hace. Lo que cambia el documento cambia esa línea y nada más. */
    private async menuVineta(valor: string, donde?: { x: number; y: number }): Promise<void> {
        const [ref, texto, hilo, dueno] = JSON.parse(valor) as string[];
        type Item = Opcion & { hacer: () => Promise<unknown> };
        const despues = async (r: { datos?: cli.JsonCasilla; error?: string }) => {
            if (!r.datos) { void ui.falla(`telar: ${r.error ?? 'no pude cambiarla'}`); return; }
            void ui.estado(`telar: ${r.datos.relativa}:${r.datos.linea} · ${r.datos.hecho} (sin commitear)`, 6000);
            this.pendRepo = undefined;
            await this.t.actualizar();
            if (this.t.pantalla === 'revisar') this.t.render();
            else if (this.t.pantalla === 'proyectos') await this.abrir();
        };
        const items: Item[] = [
            // a su hilo, a uno nuevo, a otro o a un agente, con una skill o lo que se le pida (web/instruccion.ts)
            { label: 'instrucción…', icono: I.instruccion, color: C.agente, description: hilo ? `a «${hilo}», a uno nuevo o a otro` : 'a su hilo, a uno nuevo o a otro',
              hacer: async () => {
                  const fila = [...(this.t.dia()?.pendientes ?? []), ...(this.pendRepo ?? [])].find(f => f.ref === ref);
                  const { abrir } = await import('../../web/instruccion');
                  await abrir({ direccion: fila?.direccion ?? '', fila: fila ?? { ref, texto, hilo }, titulo: texto });
              } },
            { label: 'Abrir el README en esa línea', icono: I.documento, color: C.ir, hacer: async () => {
                const r = await cli.documentoDeCasilla(ref);
                if (!r.datos) { void ui.falla(`telar: ${r.error ?? 'no la encontré'}`); return; }
                await ui.abrirArchivo(r.datos);
            } },
            { label: 'Marcar hecha', icono: I.hecha, color: C.hecho, description: '[ ] → [x] en el README', hacer: async () => {
                const si = await ui.aviso(`¿Marcar hecha? ${texto.slice(0, 90)}`, 'Marcar hecha');
                if (si === 'Marcar hecha') await despues(await cli.completarCasilla(ref, texto));
            } },
            { label: 'Responsable…', icono: I.persona, color: C.cambiar, description: dueno ? `ahora: ${dueno}` : 'ahora: sin responsable', hacer: async () => {
                const quien = await elegirDueno(texto.slice(0, 80), dueno, await this.personasConocidas(), yo.persona, true);
                if (quien) await despues(await cli.asignarCasilla(ref, texto, quien));
            } },
        ];
        const e = await ui.menu(items, donde, texto.slice(0, 100));
        if (e) await e.hacer();
    }

    /** Cambiar el estado de una iniciativa: el menú de su campo (web/campos.ts), con el vocabulario de `[iniciativas]` y la
     *  de ahora marcada; lo elegido se guarda al tiro en su ficha (`estado:` y `estado_desde:`, con su versión) y se puede
     *  deshacer por unos segundos. Una que manda otra fuente no lo ofrece: lo dice. `forma`: dónde va la línea de cambio
     *  (al pie de la lista, o bajo «cómo va» en el detalle). */
    async cambiarEstado(ruta: string, donde?: { x: number; y: number }, forma: campos.Forma = 'celda'): Promise<void> {
        const p = this.lista?.find(x => x.ruta === ruta);
        if (!p) return;
        this.usarCampos();
        const dir = comun.direccionDe(p);
        if (!campos.campoDe(dir, 'estado')) {
            const e = estadoDe(p, this.vocabulario);
            void ui.estado(e.fuente ? `telar: el estado de «${sinCasa(p)}» lo manda ${e.fuente}: se cambia allá`
                : 'telar: no hay un vocabulario de estados ([iniciativas] estados, en la configuración)', 6000);
            return;
        }
        await campos.editar(dir, 'estado', forma, donde);
    }

    // ── los campos que se cambian (web/campos.ts): esta pantalla es su superficie ──

    /** El campo de su arquetipo que hace de su estado, de quién lo lleva o de su plazo, si declara uno: `estado`; la
     *  primera persona (`responsable`, `dueno` o `gestor`, si están); `plazo`, o la primera fecha. */
    private campoDeRol(p: cli.JsonProyecto, rol: 'estado' | 'responsable' | 'plazo'): string | undefined {
        const decl = camposSuyos(p, this.declaraciones);
        const de = (tipo: string, preferidas: string[]) => preferidas.find(k => decl[k]?.tipo === tipo) ?? Object.keys(decl).find(k => decl[k].tipo === tipo);
        return rol === 'estado' ? (decl.estado ? 'estado' : undefined) : rol === 'plazo' ? de('fecha', ['plazo']) : de('persona', ['responsable', 'dueno', 'gestor']);
    }

    /** Las celdas que se cambian en las filas (web/campos.ts): el estado, quién la lleva y el plazo de cada unidad cuyo
     *  arquetipo los declara. El plazo, solo si se cambia aquí: uno que manda otra fuente (el PMO) va como siempre. */
    celdas(): CeldasFila {
        const de = (p: cli.JsonProyecto, rol: 'estado' | 'responsable' | 'plazo') => {
            const k = this.campoDeRol(p, rol);
            return k ? { dir: comun.direccionDe(p), k } : undefined;
        };
        return {
            estado: (p, vacio) => { const x = de(p, 'estado'); return x ? campos.celda(x.dir, x.k, { vacio }) || null : null; },
            responsable: (p, html) => { const x = de(p, 'responsable'); return x ? campos.celda(x.dir, x.k, html === undefined ? {} : { html }) || null : null; },
            // sin plazo, una raya tenue: «sin plazo» en cada fila sería ruido (su globo dice qué es)
            // con plazo propio (telar.estado_propio), la celda dice lo de la columna («→ 15-dic», «venció 1-dic», «desde
            // 26-nov»: el propio, o el de su fuente), y un clic cambia el propio
            plazo: (p, texto) => {
                const x = de(p, 'plazo');
                if (!x || campos.campoDe(x.dir, x.k)?.c.soloLectura) return null;
                return campos.celda(x.dir, x.k, p.plazo_fuente !== undefined ? { html: texto ? esc(texto) : '<span class="campo-vacio">—</span>' } : { vacio: '—' }) || null;
            },
            // un campo que declara su arquetipo, en su columna (`campo:<clave>`): el mismo del detalle
            // antes del nombre (`vacio`), uno sin valor que no se cambia aquí (su ficha no tiene la fila) va en blanco, sin candado
            campo: (p, k, vacio) => (!camposSuyos(p, this.declaraciones)[k] ? null
                : vacio !== undefined && !p.valores?.[k] && p.bloqueados?.[k] ? ''
                : campos.celda(comun.direccionDe(p), k, vacio === undefined ? {} : { vacio }) || null),
        };
    }

    private porDireccion(dir: string): cli.JsonProyecto | undefined {
        return this.lista?.find(p => comun.direccionDe(p) === dir);
    }

    /** Que los campos que se ven sean los de esta pantalla. */
    usarCampos(): void {
        campos.usar(this, { avisar: t => ui.estado(`telar: ${t}`, 6000), guardar: this.guardarCampo,
            menu: async (c, valor, junto, titulo, yo) => (await import('../../web/campos-menu')).elegirValor(c, valor, junto, titulo, yo) });
    }

    objeto(dir: string): campos.ObjetoCampos | undefined {
        const p = this.porDireccion(dir);
        if (!p) return undefined;
        const decl = camposSuyos(p, this.declaraciones);
        if (!Object.keys(decl).length) return undefined;
        const editables = Object.fromEntries(Object.entries(decl).map(([k, e]): [string, cli.JsonEditable] =>
            [k, { ...e, valor: p.valores?.[k] ?? '', ...(p.bloqueados?.[k] ? { solo_lectura: p.bloqueados[k] } : {}) }]));
        return { direccion: dir, titulo: sinCasa(p) || p.nombre, version: p.version ?? '', editables };
    }

    poner(dir: string, campo: string, valor: string, version?: string): void {
        const p = this.porDireccion(dir);
        if (!p) return;
        const antes = p.valores?.[campo] ?? '';
        p.valores = { ...p.valores, [campo]: valor };
        // su tipo, la excepción al de su carpeta: la unidad cambia de pestaña al tiro
        if (campo === 'lista' && p.lista !== undefined) {
            p.lista_carpeta ??= p.lista;
            p.lista = valor === 'ninguna' ? '' : listas.todas().some(l => l.clave === valor) ? valor : p.lista_carpeta;
        }
        if (version) p.version = version;
        // un valor nuevo de una lista abierta, ya guardado: lo ofrecen también los demás arquetipos que declaran igual ese
        // campo (es el mismo: telar.campos, `con_usados`), sin esperar a releer
        const nuevo = version && valor ? this.declaraciones[p.arquetipo]?.[campo] : undefined;
        if (nuevo?.abierta) {
            const forma = (e: cli.JsonEditable) => JSON.stringify({ ...e, valores: [] });
            const es = forma(nuevo);
            for (const e of Object.values(this.declaraciones).map(d => d[campo])) {
                if (e && forma(e) === es && !(e.valores ?? []).some(v => normalizar(v.valor) === normalizar(valor))) e.valores = [...e.valores ?? [], { valor }];
            }
        }
        // el estado propio (telar.estado_propio) manda en su sección, su círculo, su plazo y sus filtros: al tiro
        if (campo === 'estado' && p.estado_fuente) conEstadoPropio(p, valor, this.declaraciones[p.arquetipo]?.[campo]);
        // y el plazo propio, en su columna, su orden, su «venció» y el detalle
        if (campo === 'plazo' && p.plazo_fuente !== undefined) conPlazoPropio(p, valor);
        // lo que se lee de su frontmatter (el estado de una iniciativa, su círculo y su sección; el área, que filtra) va con
        // lo escrito
        const fm = /^\{frontmatter:([^}]+)\}$/.exec(this.declaraciones[p.arquetipo]?.[campo]?.en ?? '')?.[1];
        if (fm) {
            const nuevo = { ...p.frontmatter };
            if (valor) nuevo[fm] = valor; else delete nuevo[fm];
            p.frontmatter = nuevo;
            if (fm === 'area') p.area = valor;
        }
        // y lo que se lee de su tabla de campos (la fila Estado: su sección, su círculo y sus filtros), también
        const decl = this.declaraciones[p.arquetipo], fila = filaDe(decl?.[campo]?.en);
        if (fila) conFila(p, fila, valor, antes, decl, this.lista ?? []);
    }

    repintar(o: { lista: boolean }): void {
        if (this.t.pantalla !== 'proyectos') return;
        if (o.lista) { this.pintar(); return; }
        if (this.det) this.pintarDetalle();
        this.t.parcial('campos-pie', campos.linea('celda'));
    }

    /** De qué proyecto es un pendiente: la carpeta que dice la tarea, o la del documento de donde salió,
     *  llevada a la unidad más honda que la contiene. */
    deFila(f: cli.JsonFila): cli.JsonProyecto | undefined {
        const carpeta = f.proyecto || f.ruta;
        if (!carpeta || !this.lista) return undefined;
        const ruta = unidadDe(carpeta, this.lista.map(p => p.ruta));
        return this.lista.find(p => p.ruta === ruta);
    }

    /** Pedirle al agente general que consolide los pendientes del README de un proyecto (`/consolidar`):
     *  que marque hecho, con su prueba, lo que ya se hizo. Corre donde vive el agente (el servidor). */
    async consolidar(ruta: string): Promise<void> {
        const general = this.t.general();
        const p = this.lista?.find(x => x.ruta === ruta);
        if (!general) { void ui.aviso('telar: no hay un agente general ([agentes] sin_proyecto) que lo haga'); return; }
        const n = this.pendientesDe(ruta)?.filter(t => !t.fila.proveedor).length;
        const si = await ui.info(
            `¿Consolidar los pendientes de «${p?.nombre ?? ruta}»?`,
            { detalle: `${general.nombre} revisa ${n ?? 'cada'} pendiente${n === 1 ? '' : 's'} abierto${n === 1 ? '' : 's'} del README, busca si ya se hizo y marca lo hecho con su prueba. Lo dudoso te lo pregunta.` },
            'Consolidar');
        if (si !== 'Consolidar') return;
        const r = await ui.progreso({ titulo: `telar: encargándoselo a ${general.nombre}…` },
            () => cli.encargar(general.clave, `/consolidar ${ruta}`));
        if (!r.datos) { void ui.falla(`telar: no llegó a ${general.nombre}: ${r.error ?? 'sin respuesta'}`); return; }
        void ui.estado(`telar: ${general.nombre} consolida ${p?.nombre ?? ruta} (${r.datos.estado ?? ''})`, 8000);
    }

    /** Lo que se puede hacer con un proyecto sin abrirlo: su menú (web/entidades.ts), desde su fila, el Gantt o donde
     *  se lo nombre. */
    private async accionesDe(ruta: string): Promise<{ titulo: string; acciones: entidades.AccionEntidad[] } | undefined> {
        const general = this.t.general();
        const p = await comun.unidad(ruta);
        if (!p) return undefined;
        const carpeta = modelo.raiz ? rutas.unir(modelo.raiz, ruta) : '';
        type Item = Opcion & { hacer: () => Promise<unknown> | unknown };
        const items: Item[] = [
            { label: p.vivo ? 'Ir a su hilo' : p.hilo ? 'Retomar su hilo' : 'Abrir con el agente', icono: I.agente, color: C.agente,
              description: p.hilo ? `«${p.hilo}»` : 'un hilo nuevo cargando el proyecto', hacer: () => this.abrirProyecto(ruta) },
        ];
        if (general) {
            items.push({ label: 'Consolidar sus pendientes', icono: I.consolidar, color: C.hecho, description: `${general.nombre} marca lo hecho con su prueba (/consolidar)`,
                         hacer: () => this.consolidar(ruta) });
            // escribirle a él sobre el proyecto es «instrucción…», arriba en el menú (con su contexto), eligiéndolo
        }
        if (carpeta) {
            items.push(
                { label: 'Abrir el README', icono: I.documento, color: C.ir, description: `${ruta}/README.md`, hacer: () => abrirEnlace(rutas.unir(carpeta, 'README.md')) },
                { label: 'Mostrar la carpeta en el explorador', icono: I.carpeta, color: C.ir, hacer: () => ui.mostrarCarpeta(carpeta) },
            );
        }
        items.push({ label: 'Copiar la ruta', icono: I.copiar, color: C.otro, description: ruta, hacer: async () => {
            await ui.copiar(ruta, `telar: copiado ${ruta}`);
        } });
        if (p.hilo) {
            items.push({ label: 'Archivar su hilo', icono: I.archivar, color: C.quitar, description: `cierra «${p.hilo}» y lo guarda; ${I.retomar} lo retoma`, hacer: async () => {
                const si = await ui.aviso(`¿Archivar «${p.hilo}»? Se cierra su ventana; su conversación queda para retomarla.`, 'Archivar');
                if (si !== 'Archivar') return;
                const r = await cli.hilo('archivar', p.hilo, undefined, ['--cerrar']);
                if (!r.ok) void ui.falla(`telar: ${r.err.trim() || 'no pude archivarlo'}`);
                await this.abrir();
            } });
        }
        return { titulo: p.nombre, acciones: items };
    }

    /** Un enlace del README: una ruta relativa se abre como archivo; una dirección, en el navegador. */
    private async enlaceReadme(href: string, base: string): Promise<void> {
        if (/^[a-z][a-z0-9+.-]*:/i.test(href)) { await ui.abrirExterno(href); return; }
        if (!modelo.raiz || href.startsWith('#')) return;
        const destino = rutas.unir(modelo.raiz, base, decodeURIComponent(href.split('#')[0]));
        if (!destino.startsWith(modelo.raiz)) return;
        await abrirEnlace(destino);
    }

    /** Los tipos que tienen unidades en el mundo puesto, en su orden: una pestaña cada uno (⚙ proyectos, web/listas.ts). Cuenta el
     *  mundo puesto aunque el modo sea todo (donde el mundo ordena y no esconde): en el mundo personal, si solo hay
     *  proyectos, es una lista, aunque todo deje ver los negocios del trabajo. */
    private hay(): readonly Lista[] {
        return listas.todas().filter(l => (this.lista ?? []).some(p => listas.enLista(p, l.clave) && mundo.enElPuesto(p.mundo)));
    }

    /** El tipo que se ve: el elegido, si tiene unidades en este mundo; si no, el primero que tenga. */
    private visible(): Lista {
        const hay = this.hay();
        return hay.find(l => l.clave === this.vista) ?? hay[0] ?? listas.todas()[0];
    }

    /** Lo que se recuerda en el navegador (RECUERDO): el tipo, la tabla y el módulo. */
    private recordarVista(): void { void enNavegador.update(RECUERDO, { tipo: this.vista, tabla: this.tabla, modulo: this.modulo }); }

    /** Los módulos que van dentro de proyectos (`dentro = "proyectos"`: el gantt), los declarados. */
    private modulos(): cli.JsonBloque[] { return (this.t.config?.()?.bloques ?? []).filter(b => b.dentro === 'proyectos'); }

    /** Si la tabla extendida y los módulos van en un tipo: en los que se muestran como proyectos, con su estado y su plazo (el
     *  gantt dibuja los plazos). Si ninguno de los que hay se muestra así, en todos: un módulo no queda sin lugar. */
    private vaEn(l: Lista): boolean {
        const hay = this.hay();
        return l.forma === 'proyectos' || !(hay.length ? hay : [l]).some(x => x.forma === 'proyectos');
    }

    /** Lo que se veía: el módulo elegido, si sigue declarado y va en el tipo que se ve; si no, la pantalla (la lista o la
     *  tabla). */
    private async irALoVisto(): Promise<void> {
        // recién cargada la página, la configuración (que declara los módulos) y la lista (que dice los tipos) pueden no haber
        // llegado: se esperan antes de elegir entre el módulo y la lista
        let declarados = this.modulos();
        if (this.modulo && (!this.lista || !this.t.config?.())) {
            const [c] = await Promise.all([cli.config(), this.asegurar()]);
            declarados = (this.t.config?.() ?? c.datos)?.bloques?.filter(b => b.dentro === 'proyectos') ?? [];
        }
        const m = this.modulo && declarados.some(b => b.clave === this.modulo) && this.vaEn(this.visible()) ? this.modulo : '';
        if (m) { if (!(this.t.pantalla === 'bloque' && this.t.bloqueAbierto().split(':')[0] === m)) await this.t.accion('bloque', m); else this.t.repintarBarra(); return; }
        if (this.t.pantalla === 'proyectos') this.pintar(); else await this.abrir();
    }

    /** Lo que va debajo del título, en la pantalla y en un módulo que va dentro (panel.ts, `pintar`): una pestaña por tipo,
     *  con su ícono y su nombre (con uno solo, ninguna: no hay entre qué elegir), y la fila de las vistas del abierto: la
     *  lista, la tabla extendida y los módulos (los dos, solo en los tipos que se muestran como proyectos), marcada la que
     *  se ve. Las acciones de esa fila las pone quien se ve: agrupar, columnas y filtros la lista; las suyas un módulo. */
    cabecera(): { pestanas?: PropsPestanas; vistas: VistaDePantalla[] } {
        const ve = this.visible();
        const hay = this.hay();
        const tipos = hay.length ? hay : [ve];
        const abierto = this.t.pantalla === 'bloque' ? this.t.bloqueAbierto().split(':')[0] : '';
        // un módulo abierto por otro camino (⌘K, su atajo) es lo que se ve: la pestaña «proyectos» vuelve a él
        if (abierto && abierto !== this.modulo) { this.modulo = abierto; this.recordarVista(); }
        const tabla = !abierto && this.enTabla();
        const vistas: VistaDePantalla[] = [{ accion: 'proy-vista', valor: 'lista', nombre: 'lista', icono: I.lista, si: !abierto && !tabla,
            ayuda: `${ve.nombre}: ${DE_FORMA[ve.forma]}` }];
        if (conTabla(ve)) vistas.push({ accion: 'proy-vista', valor: 'tabla', nombre: 'tabla', icono: I.ancho, si: tabla,
            ayuda: ve.forma === 'productos' ? 'los productos en una tabla, con todas las columnas' : 'los proyectos en una tabla, con todas las columnas y en palabras' });
        // un módulo no declara su ícono: va su nombre
        if (this.vaEn(ve)) for (const b of this.modulos()) vistas.push({ accion: 'proy-vista', valor: `bloque:${b.clave}`, nombre: b.nombre, si: b.clave === abierto });
        return {
            vistas,
            ...tipos.length > 1 ? { pestanas: { nombre: 'tipos', accion: 'proy-vista', activa: ve.clave,
                pestanas: tipos.map(l => ({ valor: l.clave, nombre: l.nombre, icono: listas.iconoDeLista(l), ayuda: DE_FORMA[l.forma] })) } } : {},
        };
    }

    /** Si lo que se ve es la tabla extendida: solo de un tipo que tiene una (los proyectos, los productos). */
    private enTabla(): boolean { return this.tabla && conTabla(this.visible()); }

    /** El tipo de una unidad (su clave); "" si no se lista. */
    private tipoDe(ruta: string): string {
        const p = this.lista?.find(x => x.ruta === ruta);
        return (p && listas.listaDe(p)?.clave) ?? '';
    }

    /** El próximo paso de cada iniciativa (iniciativas.ts, `Proximo`): lo próximo por decidir; si no, su tarea abierta más
     *  urgente; si no, su casilla pendiente más urgente (las de su sección de pendientes) o, si no tiene, la primera
     *  abierta de su README; si no tiene ninguno, vacío. Lo que todavía no se lee (las tareas y casillas, su README)
     *  queda sin decir. */
    private proximos(inis: readonly cli.JsonProyecto[]): Map<string, Proximo> {
        const m = new Map<string, Proximo>();
        for (const p of inis) {
            const dec = (p.frontmatter?.proxima_decision ?? '').trim();
            if (dec) { m.set(p.ruta, { texto: dec, de: 'decisión' }); continue; }
            const ps = this.pendientesDe(p.ruta);
            const t = ps?.find(x => !!x.fila.proveedor) ?? ps?.[0];
            if (t) { m.set(p.ruta, { texto: limpiarMd(t.texto), de: t.fila.proveedor ? 'tarea' : 'casilla' }); continue; }
            const c = this.casillas.get(p.ruta);
            if (ps && c !== undefined) m.set(p.ruta, { texto: c, de: c ? 'casilla' : '' });
        }
        return m;
    }

    /** La primera casilla abierta del README de cada iniciativa que todavía no se leyó; al terminar, si alguna cambió y se
     *  ven, se repinta. */
    private async leerCasillas(inis: readonly cli.JsonProyecto[]): Promise<void> {
        const faltan = inis.filter(p => !this.casillas.has(p.ruta));
        if (!faltan.length || !modelo.raiz) return;
        await Promise.all(faltan.map(async p => {
            const crudo = await disco().leer(rutas.unir(modelo.raiz!, p.ruta, 'README.md')).catch(() => undefined);
            this.casillas.set(p.ruta, crudo === undefined ? '' : primeraCasilla(crudo));
        }));
        if (this.t.pantalla === 'proyectos' && this.visible().forma === 'iniciativas') this.pintar();
    }

    /** Todas las filas van a la página de una vez; buscar y ordenar ocurre allá, sin ir y
     *  volver por cada letra. Ver `aplicarProyectos` en vista.ts. */
    pintar(cargando = ''): void {
        if (!this.t.panel) return;
        this.t.teclas.clear();
        const { forma, clave, nombre } = this.visible();
        const lista = this.unidades();
        const h: string[] = [];
        const barra: EnBarra = {
            ayuda: forma === 'iniciativas' ? textoIniciativas(lista, modos.campoIniciativas(lista), this.vocabulario)
                : this.lista ? textoNegocios(this.lista) || undefined : undefined,
        };
        if (this.aviso) h.push(`<div class="fila falla">${esc(this.aviso)}</div>`);
        if (this.fallas.length && forma === 'proyectos') h.push(`<div class="fila falla" title="${esc(this.fallas.join('\n'))}">sin plazos de: ${esc(this.fallas.map(f => f.split(':')[0]).join(', '))}</div>`);
        if (cargando) { h.push(`<div class="fila dim">${esc(cargando)}</div>`); this.t.pintar(h, barra); return; }
        const cuentas = this.cuentasPendientes();
        let izquierda: string[];
        if (forma === 'iniciativas') {
            const inis = lista;
            const campo = modos.campoIniciativas(inis);
            this.usarCampos();
            const o = { sel: this.sel, cuentas, voc: this.vocabulario, esMia: esMiNombre, celdas: this.celdas(), programas: this.programas,
                elegidas: this.guardado.columnas[LISTA_DE.interno], agrupar: this.guardado.agrupar[LISTA_DE.interno], filtros: this.guardado.filtros[LISTA_DE.interno],
                declaraciones: this.declaraciones, ...this.pendRepo ? { proximos: this.proximos(inis) } : {} };
            void this.leerCasillas(inis);
            const vivas = htmlIniciativas(inis, campo, o);
            izquierda = [barraBuscar({ id: 'buscar-p', atajo: '/', placeholder: nombre, ayuda: `buscar en las ${inis.length} · ⏎ abre la primera · ⎋ borra`,
                cuenta: { id: 'proyectos-cuenta' }, claseBarra: 'proy-herr', herramientas: filtrosIniciativas(inis, campo, o) }),
                vivas || '<div class="vacio">ninguna iniciativa viva en este mundo</div>'];
        } else if (forma === 'productos') {
            this.usarCampos();
            this.asegurarProductos();
            const v = LISTA_DE[this.enTabla() ? 'productos-tabla' : 'productos'];
            izquierda = htmlProductos(lista, this.sel, cuentas, { tabla: this.enTabla(), elegidas: this.guardado.columnas[v], agrupar: this.guardado.agrupar[v],
                filtros: this.guardado.filtros[LISTA_DE.productos], declaraciones: this.declaraciones, celdas: this.celdas(), leidos: this.prods });
        } else if (forma === 'negocios') {
            this.usarCampos();
            izquierda = htmlNegocios(lista, this.sel, cuentas, { elegidas: this.guardado.columnas[LISTA_DE.comercial], agrupar: this.guardado.agrupar[LISTA_DE.comercial],
                filtros: this.guardado.filtros[LISTA_DE.comercial], declaraciones: this.declaraciones, celdas: this.celdas() });
        } else {
            // los campos de las celdas son de esta pantalla antes de dibujarlas
            this.usarCampos();
            izquierda = htmlListaProyectos(lista, this.sel, cuentas, lista.length, this.enTabla(), this.celdas(),
                { elegidas: this.guardado.columnas, agrupar: this.guardado.agrupar, filtros: this.guardado.filtros[LISTA_DE.lista], declaraciones: this.declaraciones });
        }
        // las columnas: cuáles se ven y en qué orden (un menú de la casa), en la lista, en la tabla o en la subvista que se ve
        // y antes, por qué se agrupa; después, qué filtros tiene su barra. Lo mismo está en ⚙ proyectos
        barra.acciones = [{ accion: 'proy-agrupar', icono: I.agrupar, tono: C.cambiar, ayuda: `agrupar: ${agrupacion(this.vistaColumnas(), this.deLista(), this.guardado).ahora}` },
            { accion: 'proy-columnas', icono: I.columnas, tono: C.cambiar,
            ayuda: `las columnas ${NOMBRE_VISTA[this.vistaColumnas()]}: cuáles se ven y en qué orden` },
            { accion: 'proy-filtros', icono: I.filtro, tono: C.cambiar, ayuda: 'los filtros de esta lista: cuáles se ven y en qué orden' }];
        const tabla = this.enTabla();
        // una que no se lista (se llegó a ella desde otra pantalla) muestra su detalle en la que se ve
        const det = this.sel && [clave, ''].includes(this.tipoDe(this.sel)) ? this.det : undefined;
        if (det) this.conProducto(det);
        // entre la lista y el detalle, el divisor: una línea propia, de alto completo (proyectos.css)
        // al pie de la lista, lo último que se cambió en ella (el estado de una iniciativa) y su deshacer (web/campos.ts)
        this.usarCampos();
        // la barra del buscador arriba y, debajo, la lista en su marco (componentes/tabla.ts): si sus columnas no caben junto al
        // detalle, corre de lado
        const [herramientas, ...filas] = izquierda;
        h.push(`<div class="proy-dos${tabla ? ' extendida' : ''}" data-vista="${forma}"><div class="proy-lista">`, herramientas,
            marcoTabla({ clave: `${clave}${tabla ? ':tabla' : ''}`, forma: tabla ? 'grilla' : 'item', ranuras: forma === 'negocios' || forma === 'productos' ? 1 : 2, filas: filas.join('') }),
            `<div id="campos-pie">${campos.linea('celda')}</div>`,
            `</div><div class="proy-divisor"></div><div id="proy-det">${htmlDetalleProyecto(det)}</div></div>`,
            // al pie de la pantalla, de borde a borde: lo que se le hace al elegido y la barra de mensaje (como «tareas»)
            `<div id="proy-pie">${htmlPieProyecto(det)}</div>`);
        this.t.pintar(h, barra);
    }

    /** De qué se elige en la lista que se ve (elegir-lista.ts). */
    private deLista(): DeUnidades {
        return { unidades: this.unidades(), declaraciones: this.declaraciones, voc: this.vocabulario, programas: this.programas, productos: this.prods };
    }

    /** Lo que se acaba de guardar (las columnas, los filtros, por qué se agrupa): se ve al tiro. */
    private usarGuardado(g: Partial<Guardado>): void {
        this.guardado = { ...this.guardado, ...g };
        if (this.t.pantalla === 'proyectos') this.pintar();
    }

    private async elegirAgrupar(donde?: { x: number; y: number }): Promise<void> {
        const vista = this.vistaColumnas();
        const g = await elegirAgrupacion(vista, agrupacion(vista, this.deLista(), this.guardado), donde);
        if (g) this.usarGuardado(g);
    }

    private elegirColumnas(donde?: { x: number; y: number }): Promise<void> {
        return elegirEnOrden(() => ordenColumnas(this.vistaColumnas(), this.deLista(), this.guardado), `columnas ${NOMBRE_VISTA[this.vistaColumnas()]}`,
            g => this.usarGuardado(g), donde);
    }

    private elegirFiltros(donde?: { x: number; y: number }): Promise<void> {
        return elegirEnOrden(() => ordenFiltros(this.visible().forma, this.deLista(), this.guardado), 'filtros de esta lista', g => this.usarGuardado(g), donde);
    }

    /** De qué vista son las columnas que se eligen: las de la forma del tipo que se ve (en proyectos, la lista o la tabla).
     *  Dos tipos con la misma forma las comparten. */
    private vistaColumnas(): VistaColumnas {
        const { forma } = this.visible();
        if (forma === 'productos') return this.tabla ? 'productos-tabla' : 'productos';
        return forma === 'negocios' ? 'comercial' : forma === 'iniciativas' ? 'interno' : this.tabla ? 'tabla' : 'lista';
    }

    /** Las unidades de los tipos que se muestran así, en este mundo. */
    private deForma(forma: Forma): cli.JsonProyecto[] {
        return (this.lista ?? []).filter(p => listas.listaDe(p)?.forma === forma && mundo.seVe(p.mundo));
    }

    /** Las unidades del tipo que se ve. Con un mundo puesto, las suyas y las sin clasificar (web/mundo.ts). */
    private unidades(): cli.JsonProyecto[] {
        const { clave } = this.visible();
        return (this.lista ?? []).filter(p => listas.enLista(p, clave) && mundo.seVe(p.mundo));
    }

    private esIniciativa(ruta: string): boolean {
        const p = this.lista?.find(x => x.ruta === ruta);
        return !!p && listas.listaDe(p)?.forma === 'iniciativas';
    }

    /** Un hilo con el agente cargando el proyecto, o el que ya había; y el teclado ahí. Lo
     *  que se le dice al agente lo decide `[agente] proyecto`, no la página. */
    async abrirProyecto(ruta: string): Promise<void> {
        const r = await cli.abrirProyecto(ruta);
        if (!r.datos) {
            void ui.aviso(`telar: ${r.error ?? 'no pude abrir el proyecto'}`);
            return;
        }
        await modelo.sondear();
        await ui.mostrarTerminal();
    }
}
