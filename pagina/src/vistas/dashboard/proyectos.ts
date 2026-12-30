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
// (su README, su hilo, consolidar, su ⋯); y la barra de mensaje de la página habla de él. Debajo de los proyectos, aparte, las
// iniciativas (el trabajo propio, sin cliente: las unidades que el modo llama `iniciativas`), por programa
// (iniciativas.ts); el → de su cabecera las deja solas. Arriba se dibuja; abajo, PantallaProyectos, el estado y las
// acciones.

import { barraBuscar } from '../../componentes/buscador';
import { item, pieza, type Pieza } from '../../componentes/item';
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
import { cajaDe, destinoDe as destinoDeEnlace, dibujar, lecturaPuesta, linea } from '../../web/markdown';
import * as ui from '../../web/ui';
import type { Opcion } from '../../web/ui';
import * as cli from '../../cli';
import { disco } from '../../disco';
import { esc, haceCorto, limpiarMd, normalizar } from '../../estilo';
import { barra, type VistaDePantalla } from '../../componentes/pantalla';
import type { Abierto } from '../../web/barra-unica';
import type { Casilla } from '../../componentes/casillas';
import { modelo } from '../../modelo';
import * as rutas from '../../rutas';
import { Dia, Pendiente, conLoSalido, cortar, deAlgunDia, diceResto, esMia, esMiNombre, pendientes, proximas, repartir, todasDe, yo } from './dia';
import { catalogoNegocios, htmlNegocios } from './negocios';
import { type ProductosLeidos, htmlProductos, htmlResumenProducto, productosLeidos } from './productos-lista';
import { alCambiar as alCambiarPendiente, conLoPendiente, enLaLista } from './optimista';
import { type Accion, type EnBarra, type Pantalla, type Tablero, abrirEnlace } from './pantalla';
import { elegirDueno, rolesLeidos } from './tareas';
import { datosFila, piezasTarea, valorDe } from './fila-tarea';
import { CamposDeTareas } from './campos-tareas';
import * as tablaT from './tabla-tareas';
import { pieElegido } from './pie-elegido';
import * as readme from './readme';
import { sinCasa, unidadDe } from './unidad';
import { diceAbrir, diceHilo, ranuraHilo, seguirHilos } from './hilo-unidad';
import { pestanas, type PropsPestanas } from '../../componentes/pestanas';
import { enNavegador } from '../../web/memoria';
import * as CE from '../../componentes/campo-editable';
import { CLAVE_PRIORIDAD } from '../../componentes/prioridad';
import { type Numeros, type Seguida, atras } from '../../web/cambios';
import * as comun from '../../web/proyectos-lista';
import * as campos from '../../web/campos';
import { type Proximo, type Vocabulario, SIN_VOCABULARIO, cerradaIniciativa, claseDe, comoVaIniciativa, estadoDe, filtrosIniciativas, htmlIniciativas, programas,
    agrupar, catalogoIniciativas, deIniciativa, nombresProgramas, papelDe, vocabularioDe } from './iniciativas';
import { type CeldasFila, type Columna, type FilaColumnas, type VistaColumnas, LISTA_DE, aLoAncho, elegidasDe, NOMBRE as LUGAR_NOMBRE, NOMBRE_VISTA, catalogo, ordenProximo, celda as celdaCol, deFabrica, grillaTabla, ordenDe, partir,
    camposSuyos, ofrecidas, encabezadoColumnas, estiloAntes } from './columnas-proyecto';
import { type CampoDe, SIN_AGRUPAR, barraFiltros, campoElegido, camposQueFiltran, datosCampos, enFrontmatter, gruposPor, seccionDeCampo } from './campos-grupo';
import { filtrosProyectos } from './filtros-proyecto';
import { type DeUnidades, type Guardado, agrupacion, elegirAgrupacion, elegirEnOrden, guardadoDe, ordenColumnas, ordenFiltros } from './elegir-lista';
import { type Seccion, NOMBRE_SECCION as NOMBRE, SECCIONES, aMano, aManoDesde, cerradoAMano, conEstadoPropio, conPlazoPropio, cuandoDe, desacuerdo, diaCorto, dicePasadas, efectivo, enCierre, esCerrado,
    hoyIso, ordenarSeccion, pasadas, porQue, seccionDe, senalFase } from './plazo-proyecto';
import { conFila, filaDe } from './tabla-proyecto';
import { conPrioridad, datosPrioridad, ordenPrioridad, ranuraPrioridad, senalDe } from './prioridad-unidad';
import { type CampoTablero, campoDeTableroElegido, camposDeTablero, htmlTablero } from './tablero-campo';
import { type DetalleIdea, type IdeasLeidas, IDEAS, accionesIdea, barraIdeas, datosIdea, enSuOrden, filtranIdeas, htmlDetalleIdea, htmlListaIdeas, ideasLeidas,
    marcaIdea, ponerEnIdea, productoDe } from './ideas';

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
        ayuda: `${p.ruta}${fecha ? `\nmodificado ${fecha.slice(0, 16).replace('T', ' ')}` : ''}${p.hilo ? `\nhilo: ${diceHilo(p)}` : ''}${aviso ? `\n${aviso}` : ''}${otro ? `\n${otro}` : ''}${dicePasadas(p) ? `\n${dicePasadas(p)}` : ''}`,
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

/** Una fila de la lista, un ítem (componentes/item.ts): en sus ranuras, la prioridad (prioridad-unidad.ts), la fase (el círculo: cómo va, y por qué está en
 *  su sección) y la etapa (un ícono, qué clase de trabajo; la palabra, al pasar); el cliente adelante y el nombre, que
 *  se lleva lo que sobra; al final, lo que no cuadra, el plazo y cuántos pendientes tiene, que ceden antes que el nombre
 *  cuando la lista se angosta (proyectos.css), y su ⋯, que aparece al pasar el mouse. El estado no va: lo dice la
 *  cabecera de su sección. */
function filaProyecto(p: cli.JsonProyecto, sec: Seccion, sel: string, pend: number | undefined, hoy: string, orden: number,
    cols: readonly Columna[], celdas: CeldasFila = {}, antes: readonly Columna[] = [], filtran: readonly CampoDe[] = [], grupo = '',
    decl?: OpcionesColumnas['declaraciones'], prio = false): string {
    const f = deFila(p, sec, hoy);
    const fc = f.col(pend);
    const senal = senalFase(sec, f.pl, p.estado_completo);
    const fase: Pieza | null = senal ? { ...senal, ayuda: [NOMBRE[sec], senal.ayuda, f.pq.ayuda].filter(Boolean).join('\n') } : null;
    const etapa: Pieza | null = f.pl?.etapa ? { icono: iconoEtapa(f.pl.etapa), tono: 'tenue', ayuda: `etapa: ${f.pl.etapa}` } : null;
    return item({
        clases: ['proy', ...sec === 'cerrado' ? ['cerrado'] : []],
        enlace: { accion: 'proy-sel', datos: { valor: p.ruta } },
        datos: { ...f.datos(pend, orden, grupo), ...datosPrioridad(p, decl), ...datosCampos(p, filtran) },
        activa: p.ruta === sel,
        apagada: sec === 'cerrado',
        ayuda: f.ayuda,
        inicio: [...ranuraPrioridad(p, decl, prio), fase, etapa, ranuraHilo(p)],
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
    cols: readonly Columna[], celdas: CeldasFila = {}, antes: readonly Columna[] = [], filtran: readonly CampoDe[] = [], grupo = '',
    decl?: OpcionesColumnas['declaraciones']): string {
    const f = deFila(p, sec, hoy);
    const senal = senalFase(sec, f.pl, p.estado_completo);
    const marca = senal?.circulo
        ? `<span class="senal${senal.tono ? ` tono-${senal.tono}` : ''}"${senal.ayuda ? ` title="${esc(senal.ayuda)}"` : ''}>${circulo(senal.circulo)}</span>` : '';
    const datos = Object.entries({ ...f.datos(pend, orden, grupo), ...datosPrioridad(p, decl), ...datosCampos(p, filtran) }).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
    const nombre = f.cliente ? `<span class="cliente">${esc(f.cliente)}</span> <span class="resto">${esc(f.resto)}</span>` : esc(f.resto);
    const fc = f.col(pend);
    return `<div class="fila proy tabla-fila${p.ruta === sel ? ' activa' : ''}${sec === 'cerrado' ? ' cerrado' : ''}"${datos} title="${esc(f.ayuda)}">`
        + `<span class="at tabla-marca"><span class="item-ranura">${marca}</span>${pieza(ranuraHilo(p), 'item-ranura')}</span>${antes.map((c, i) => celdaCol(c, fc, celdas, 'tabla', true, antes.slice(0, i))).join('')}<span class="que tabla-nombre"><span class="item-enlace" data-accion="proy-sel" data-valor="${esc(p.ruta)}">${nombre}</span></span>`
        + cols.map(c => celdaCol(c, fc, celdas, 'tabla')).join('')
        + `<span class="menu-fila menu-col tabla-menu" data-accion="proy-menu" data-valor="${esc(p.ruta)}" title="acciones de este proyecto">${I.menu}</span></div>`;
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
    prioridad: ordenPrioridad(true)[0].ayuda,
    proximo: 'lo que viene: lo más cercano arriba', reunion: 'la próxima reunión: la más cercana arriba', clase: 'la próxima clase: la más cercana arriba',
};

/** El orden de la lista (componentes/orden.ts), en la barra del buscador, tras el de la prioridad (`ordenPrioridad`): las mismas columnas que la tabla, cada una un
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
    /** el tipo que se ve: si tiene sus columnas (`tipos.<clave>.lista`), van esas en vez de las de su forma */
    tipo?: string;
}

/** La lista de la izquierda: las herramientas (buscar y el orden), los filtros y las filas, cada
 *  sección (seccion(): en ejecución, por partir…) con su cabecera. Buscar, filtrar, ordenar, plegar una sección y
 *  mostrar los cerrados ocurre en la página (`aplicarProyectos`, vista.ts); elegir una fila pide su detalle. `tabla`: la
 *  tabla extendida, con los nombres de sus columnas y sus filas a lo ancho. */
export function htmlListaProyectos(lista: cli.JsonProyecto[], sel: string, cuentas?: Map<string, number>,
    buscables = lista.length, tabla = false, celdas: CeldasFila = {}, o: OpcionesColumnas = {}): string[] {
    const vista: VistaColumnas = tabla ? 'tabla' : 'lista';
    // las elegidas, partidas por el nombre: las de antes (un código) y las de después
    const { antes, despues: cols } = partir(catalogo(lista, o.declaraciones), vista, elegidasDe(o.elegidas, vista, o.tipo).columnas);
    const filtran = camposQueFiltran(lista, o.declaraciones);
    const campo = campoElegido(o.agrupar?.[LISTA_DE[vista]], lista, o.declaraciones);
    const hoy = hoyIso();
    const prio = conPrioridad(lista, o.declaraciones);
    const por = new Map<Seccion, cli.JsonProyecto[]>(SECCIONES.map(([k]) => [k, []]));
    for (const p of lista) por.get(seccionDe(p, hoy))!.push(p);
    const cerrados = por.get('cerrado')!.length;
    const h: string[] = [barraBuscar({ id: 'buscar-p', atajo: '/', placeholder: buscables > lista.length ? 'proyectos e iniciativas' : 'proyectos',
        ayuda: `buscar en los ${buscables} · ⏎ abre el primero · ⎋ borra`, cuenta: { id: 'proyectos-cuenta' }, claseBarra: 'proy-herr',
        // a la derecha, como en productos y el tablero: los filtros y el orden (si no caben junto a lo escrito, bajan a un
        // segundo renglón de la misma barra: proyectos.css)
        herramientas: filtrosProyectos(lista, o.declaraciones ?? {}, cerrados, o.filtros) + orden({ grupo: 'proyectos', accion: 'proy-orden', opciones: [...ordenPrioridad(prio), ...ORDENES_P], activa: '' }) }),
    // la tabla, su grilla: la de sus columnas (proyectos.css pone el resto)
    `<div id="proyectos"${campo ? ' data-agrupada="1"' : ''}${tabla ? ` style="${[`grid-template-columns: ${grillaTabla(cols, antes)}`, estiloAntes(antes, 'tabla')].filter(Boolean).join('; ')}"` : antes.length ? ` style="${estiloAntes(antes)}"` : ''}>`];
    // los nombres de las columnas (componentes/encabezado.ts), alineados con las filas: el clic en uno que ordena, ordena
    // por esa (la que ordena, en el color del orden puesto); otro clic, o «estado», vuelve al orden de siempre
    h.push(encabezadoColumnas({ vista, antes, despues: cols, ranuras: prio ? 4 : 3, comoOrdena: COMO_ORDENA,
        titulo: { nombre: 'proyecto', ayuda: 'el cliente y el nombre', orden: 'nombre' } }));
    // cada sección con su cabecera adelante, y todas las filas con su lugar de siempre (`data-orden`): ordenadas por una
    // columna, van sueltas, sin secciones
    const fila = (p: cli.JsonProyecto, s: Seccion, n: number, grupo: string) => (tabla ? filaTabla : filaProyecto)(p, s, sel, cuentas?.get(p.ruta), hoy, n, cols, celdas, antes, filtran, grupo, o.declaraciones, prio);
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

/** Las tareas abiertas de un día que son de cada unidad, también las pospuestas: la más honda que contiene la carpeta que dice la tarea.
 *  Sin las casillas de los documentos. */
export function tareasPorUnidad(d: Pick<Dia, 'pendientes' | 'proximas'> | undefined, rutas: string[]): Map<string, cli.JsonFila[]> {
    const m = new Map<string, cli.JsonFila[]>();
    for (const f of [...d?.pendientes ?? [], ...d?.proximas ?? []]) {
        if (!f.proveedor || f.clase === 'evento' || f.hecho || f.pestana && !esMia(f) || !f.proyecto) continue;
        const r = unidadDe(f.proyecto, rutas), suyas = m.get(r);
        if (suyas) suyas.push(f); else if (r) m.set(r, [f]);
    }
    return m;
}

/** Las tareas del detalle, como las muestra la tabla de «tareas» (tabla-tareas.ts). */
const filasDelDetalle = (d: Pick<DetalleProyecto, 'p' | 'pendientes' | 'proximas' | 'algunDia'>): tablaT.FilaTabla[] =>
    [...d.pendientes ?? [], ...d.proximas ?? [], ...d.algunDia ?? []].map(p => ({ p, x: piezasTarea(p), dir: tablaT.dirDe(p), proy: d.p, roles: rolesLeidos(p.fila.proveedor ?? '') }));

/** Unas de ellas en tabla, con las columnas y las celdas de «tareas»: sin el tipo ni la unidad, que son los del proyecto, y sin el código
 *  si ninguna lo tiene (todas casillas de su documento). Junto al nombre, cuándo vence, que es lo que cabe siempre. Miden lo mismo que las demás del detalle. `ordena`: con el encabezado. */
function tablaDetalle(d: DetalleProyecto, ps: readonly Pendiente[], ordena = false): string {
    const todas = filasDelDetalle(d), suyas = new Set(ps), filas = todas.filter(f => suyas.has(f.p));
    const cuales: tablaT.Cuales = { conHilo: todas.some(f => f.p.trabajo), primera: 'vence', sin: ['tipo', 'unidad', ...todas.some(f => f.p.fila.ficha || f.p.fila.proveedor) ? [] : ['ref']] };
    return tablaT.tablaTareas(filas, { cuales, anchos: todas, ...ordena ? { grupo: 'detalle' } : {}, datos: ({ p }, i) => datosFila(p, { orden: i }),
        contenido: f => {
            // en su sección, «algún día» ya está dicho
            const o = { ...cuales, abre: tablaT.abreTarea(f.p) }, x = { ...f, x: { ...f.x, algunDia: undefined } };
            return d.celdas ? d.celdas.contenido(x, o) : tablaT.contenidoFila(x, { ...o, campo: tablaT.celdaQuieta(f) });
        } });
}
const enMarco = (clave: string, filas: string): string => marcoTabla({ clave, forma: 'grilla', filas });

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
    /** lo que hace cambiar una celda de sus tareas (campos-tareas.ts); sin esto, solo se ven */
    celdas?: CamposDeTareas;
    /** las pospuestas, después de las demás: su fila dice desde qué día tocan (dia.ts, `proximas`) */
    proximas?: Pendiente[];
    /** las que están en «algún día»: se cuentan al pie de su pestaña */
    algunDia?: Pendiente[];
    aviso: string;
    readme: ReadmeVisto | null | '';   // null: todavía leyendo; "": no tiene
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

/** Cómo va, la primera fila del cuerpo del detalle, en una línea (entera en su globo): su prioridad (`dir`: su dirección, para
 *  leerla y cambiarla) y el círculo de su fase, en sus ranuras como en la lista, y su estado efectivo (y si es a mano, desde cuándo) y su plazo: la etapa, de cuándo a cuándo,
 *  lo que no cuadra y el enlace a su fuente. De una iniciativa, lo suyo (iniciativas.ts, `comoVaIniciativa`); de un
 *  producto, su estado y su tipo. */
function htmlComoVa(p: cli.JsonProyecto, iniciativa?: { campo: string; voc?: Vocabulario; programas?: ReadonlyMap<string, string> }, dir = ''): string {
    let marca: string, dice: string[];
    if (iniciativa) {
        // el círculo de su estado va con su palabra: es lo que se aprieta para cambiarlo
        [marca, dice] = ['', comoVaIniciativa(p, iniciativa.campo, iniciativa.voc, iniciativa.programas)];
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
    const x = dir ? campos.campoDe(dir, CLAVE_PRIORIDAD) : undefined;
    const prioridad = x?.c.tipo === 'lista' && !x.c.abierta
        ? pieza(senalDe(x.c, x.valor, { accion: 'proy-prioridad-cab', datos: { valor: p.ruta } }, x.c.soloLectura), 'det-va-marca') : '';
    // la segunda ranura va aunque esté vacía, como en su fila: así la prioridad no se lee como la señal del estado. En una
    // iniciativa no hay otra: su estado lleva su círculo, con su palabra
    const segunda = !iniciativa || !prioridad;
    return `<div class="det-va${prioridad && segunda ? ' de-dos' : ''}">${prioridad}${segunda ? `<span class="det-va-marca">${marca}</span>` : ''}<span class="det-va-texto" title="${esc(entero)}">${html}</span></div>`;
}

/** Las pestañas del detalle. Cuál se ve lo recuerda la página (vista.ts, `pd`): al elegir otro proyecto, la misma. */
const PESTANAS = ['resumen', 'pendientes', 'documento'] as const;

/** Un texto del resumen, recortado a unas líneas; «más» lo muestra entero (vista.ts lo muestra solo si no cabe). */
const recorte = (k: string, html: string, base: string): string =>
    `${cajaDe(html, { base, clase: 'recorte', datos: { k } })}<a class="mas" hidden>más</a>`;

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
    // lo próximo: las tres primeras y todas las urgentes de la persona; de las demás, cuántas son y de qué (están en su pestaña)
    const abiertas = [...pend ?? [], ...d.proximas ?? []], { vistas, resto } = cortar(abiertas, 3);
    h.push(seccionResumen('próximos', pend === null ? '<div class="vacio">leyendo…</div>' : !abiertas.length ? '<div class="vacio">nada pendiente</div>'
        : enMarco('det-proximos', tablaDetalle(d, vistas)) + (resto.length ? `<div class="vacio">${resto.length} más: ${esc(diceResto(resto))}</div>` : ''),
        pend && resto.length ? `${vistas.length} de ${abiertas.length}` : ''));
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
    const suyos = dir ? (d.campos ?? []).filter(k => campos.campoDe(dir, k)) : [];
    // una capa no tiene fila propia: la dice el campo de que es (web/campos.ts), en su conflicto y en su globo
    const claves = suyos.filter(k => !campos.campoDe(dir, k)?.e.capa_de);
    // las filas de su tabla de campos que ya son un campo declarado (`{campo:Estado}`) no van dos veces
    // (y un dato de su README que se llama como un campo, «Dueño» y `dueno`, tampoco)
    const enTabla = new Set(suyos.flatMap(k => {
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
        if (/^\d{4}-\d{2}-\d{2}$/.test(x.rige)) return cerradoAMano(p) ? esc(CE.fechaCorta(x.rige)) : undefined;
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

/** La línea de cambio (qué cambió, y deshacer) de una tarea del detalle: arriba, a la vista también donde la lista no se ve. */
const lineaDeTareas = (celdas?: CamposDeTareas): string => (celdas?.tiene(campos.deQuien()) ? campos.linea('celda') : '');

/** Los pendientes: todos, en la tabla de «tareas»: se ordenan por columna (vista.ts, `aplicarDetalle`), se cambian donde se ven y,
 *  si no caben, corren de lado. Las de «algún día», plegadas abajo, con las mismas columnas. (Pedirle a un agente que revise
 *  cuáles ya se hicieron es un ícono de la barra.) */
function htmlPendientes(d: DetalleProyecto): string {
    const h: string[] = ['<div class="det-pane" data-pane="pendientes">'];
    if (d.aviso) h.push(`<div class="vacio falla">${esc(d.aviso)}</div>`);
    if (d.pendientes === null) h.push('<div class="vacio">leyendo…</div>');
    else {
        const abiertas = [...d.pendientes, ...d.proximas ?? []], despues = d.algunDia ?? [];
        if (!abiertas.length) h.push('<div class="vacio">nada pendiente</div>');
        const tablas = (abiertas.length ? tablaDetalle(d, abiertas, true) : '')
            + (despues.length ? `<details class="det-mas" data-k="algun-dia"><summary title="abiertas, sin fecha ni nadie que las mueva">${despues.length} para algún día</summary>`
                + `${tablaDetalle(d, despues)}</details>` : '');
        if (tablas) h.push(enMarco('det-pendientes', tablas));
    }
    h.push('</div>');
    return h.join('');
}

/** El documento: su README entero, con la misma letra que al abrirlo en el visor (web/markdown.ts), también en su modo
 *  lectura si está puesto, para leerlo de corrido. Sin su frontmatter. */
function htmlDocumento(d: DetalleProyecto): string {
    const r = d.readme, base = d.p.ruta;
    const cuerpo = r === null ? '<div class="vacio">leyendo…</div>' : !r ? '<div class="vacio">sin README</div>'
        : r.falla ? `<div class="vacio falla">${esc(r.falla)}</div>`
        : r.todo ? cajaDe(r.todo, { base, clase: 'det-doc', lectura: lecturaPuesta() }) : '<div class="vacio">vacío</div>';
    return `<div class="det-pane" data-pane="documento">${cuerpo}</div>`;
}

/** Lo que se le hace al proyecto elegido, en el pie de la pantalla (pie-elegido.ts, como la tarjeta elegida de
 *  «tareas»): abrir su README; ir a su hilo (o retomarlo, o abrirle uno con el agente); consolidar sus pendientes; y su
 *  ⋯. Cada una en su grupo (un corte entre ellas, como en «tareas»), un ícono en el color de lo que hace con su nombre en el globo; un clic, `proy-pie` con su valor. */
export function accionesProyecto(p: cli.JsonProyecto): Casilla[][] {
    const ir = p.vivo ? 'ir a su hilo' : p.hilo ? 'retomar su hilo' : 'abrir con el agente';
    return [
        [{ valor: 'readme', nombre: 'abrir su README', icono: I.documento, color: C.ir, ayuda: `${p.ruta}/README.md` }],
        [{ valor: 'hilo', nombre: ir, icono: I.agente, color: C.agente, ayuda: diceAbrir(p) }],
        [{ valor: 'consolidar', nombre: 'consolidar sus pendientes', icono: I.consolidar, color: C.hecho,
           ayuda: 'un agente revisa cada uno abierto del README, busca si ya se hizo y marca lo hecho con su prueba (/consolidar)' }],
        [{ valor: 'menu', nombre: 'más', icono: I.menu, color: C.otro, ayuda: 'la carpeta, copiar la ruta, archivar su hilo' }],
    ];
}

/** El pie de la pantalla con un proyecto elegido (pie-elegido.ts, el mismo de «tareas»): sus acciones. Sin
 *  elegido, nada (como «tareas» sin tarjeta). */
export function htmlPieProyecto(d: DetalleProyecto | undefined): string {
    return d ? pieElegido({ grupos: accionesProyecto(d.p), accion: 'proy-pie' }) : '';
}

/** La columna derecha: arriba, quedándose, su barra (componentes/pantalla.ts: el nombre, tal cual y cortado con «…»,
 *  entero en su globo, y su ✕), cómo va en una línea y las pestañas; abajo, la pestaña que se ve: el resumen, los
 *  pendientes o el documento. Lo que se le hace va en el pie de la pantalla (`htmlPieProyecto`). */
export function htmlDetalleProyecto(d: DetalleProyecto | undefined): string {
    // sin elegido, nada: la lista ocupa el ancho entero (proyectos.css, `.proy-dos` sin `.det-cab`)
    if (!d) return '';
    const { p } = d;
    // cuántas hay, con las de «algún día» aparte, que van plegadas abajo: una que pasa ahí sigue contada
    const n = d.pendientes ? d.pendientes.length + (d.proximas?.length ?? 0) : 0, despues = d.pendientes ? d.algunDia?.length ?? 0 : 0;
    const cuenta = [n || '', despues ? `${despues} algún día` : ''].filter(Boolean).join(' · ');
    // en una columna (el teléfono) el detalle es una pantalla propia: «‹» vuelve a la lista (en dos, no se ve: proyectos.css)
    const cab = barra({ volver: { accion: 'proy-volver', icono: I.atras, ayuda: 'volver a la lista (⎋)' },
        nombre: p.nombre, literal: true, ayuda: `${p.nombre}\n${p.ruta}`, acciones: [
        // ✕: lo deja sin elegir y la lista vuelve al ancho entero (en una columna no se ve: ahí está «‹»)
        { accion: 'proy-cerrar', icono: I.cerrar, ayuda: 'cerrar el detalle (⎋)' },
    ] });
    // lo cambiado desde «cómo va» (el círculo del estado de una iniciativa), con su deshacer, justo debajo
    return `<div class="det-cab" data-mismo="${esc(p.ruta)}">${cab}${htmlComoVa(p, d.iniciativa, d.direccion)}${d.direccion ? campos.linea('cab', d.direccion) : ''}`
        // sus pestañas (componentes/pestanas.ts): la abierta la marca la página (vista.ts, `aplicarDetalle`), sin repintar
        + pestanas({ nombre: 'proyecto', activa: '', clases: ['det-pest'],
            pestanas: PESTANAS.map(k => ({ valor: k, nombre: k, datos: { pest: k }, ...(k === 'pendientes' && cuenta ? { cuenta } : {}) })) }) + `<div id="det-linea">${lineaDeTareas(d.celdas)}</div></div>`
        + htmlResumen(d) + htmlPendientes(d) + htmlDocumento(d);
}

/** Adónde lleva un cambio la orden de un campo (`al_cambiar`): el nombre de su programa, sin el intérprete ni su extensión
 *  (`python3 scripts/crm.py etapa {valor}` → «crm»). */
export function destinoDe(orden: readonly string[]): string {
    const programa = orden.find(w => !/^(python3?|node|uv|run|npx|bash|sh|-.*)$/.test(w.split('/').pop() ?? '')) ?? orden[0] ?? '';
    return (programa.split('/').pop() ?? programa).replace(/\.[a-z0-9]+$/i, '') || 'otra fuente';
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
    private get declaraciones(): Record<string, Record<string, cli.JsonEditable>> {
        const a = comun.datos()?.campos ?? {}, b = this.ideas()?.declaraciones;
        if (!b) return a;
        // con los de las ideas (ideas.ts: su arquetipo, `idea:<tipo>`, no es el de ninguna unidad), armados una vez
        if (this.declJuntas?.a !== a || this.declJuntas.b !== b) this.declJuntas = { a, b, decl: { ...a, ...b } };
        return this.declJuntas.decl;
    }
    private declJuntas?: { a: object; b: object; decl: Record<string, Record<string, cli.JsonEditable>> };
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
    /** la tabla extendida (↔, una vista de la barra): en palabras; elegir un proyecto abre su detalle al lado */
    private tabla = false;
    /** el tablero (una vista de la barra, en todos los tipos): una columna por valor de un campo (tablero-campo.ts), y por
     *  qué campo va en cada forma (`campo:estado`, `etapa`), recordados en el navegador */
    private tablero = false;
    private porTablero: Record<string, string> = {};
    /** lo elegido de cada lista (`GET /config`): sus columnas, por qué se agrupa y sus filtros; la que no está, como siempre
     *  (elegir-lista.ts) */
    private guardado: Guardado = guardadoDe();
    /** lo que dice `telar productos` (las columnas de los productos y su detalle): se lee al ver uno, y otra vez al entrar a
     *  la pantalla o al cambiar la lista (`prodsAtras`), con lo de antes a la vista mientras llega */
    private prods?: ProductosLeidos;
    private prodsAtras = true;
    private leyendo?: Promise<void>;
    /** lo que contestó `telar productos`, tal cual: de ahí salen las ideas (la pestaña «ideas», ideas.ts), como unidades,
     *  armadas de nuevo solo si se relee o cambia la lista; y la idea elegida, con su detalle */
    private prodsCrudo?: cli.JsonProductos;
    private ideasArmadas?: { de: cli.JsonProductos; lista: readonly cli.JsonProyecto[] | undefined; leidas: IdeasLeidas };
    private detIdea?: DetalleIdea;

    readonly acciones: Record<string, Accion> = {
        // la pestaña: lo que se veía (el tipo, y en él la lista, la tabla o el módulo)
        'proyectos': () => this.irALoVisto(),
        // un tipo (una pestaña de `cabecera`), por su clave, con la vista que se tenía si va en él; desde otra pantalla (todo),
        // lo abre. O una vista de la fila: la lista, la tabla extendida o un módulo que va dentro (`bloque:gantt`)
        'proy-vista': v => {
            if (!v) return;
            const enIdeas = this.enIdeas();
            if (v === 'lista' || v === 'tabla') { this.tabla = v === 'tabla'; this.tablero = false; this.modulo = ''; }
            else if (v === 'tablero') { this.tablero = true; this.modulo = ''; }
            else if (v.startsWith('bloque:')) this.modulo = v.slice(7);
            else { this.vista = v; if (v === IDEAS) this.modulo = ''; }
            // de las ideas a un tipo (o al revés), sin elegido: no es de los que se ven
            if (enIdeas !== this.enIdeas()) { this.sel = ''; this.det = undefined; this.detIdea = undefined; }
            // la tabla va en los tipos que tienen una, y los módulos en los que se muestran como proyectos: si el que se ve no, el primero
            if (v === 'tabla' && !conTabla(this.visible())) this.vista = this.hay().find(conTabla)?.clave ?? '';
            if (v.startsWith('bloque:') && !this.vaEn(this.visible())) this.vista = this.hay().find(l => this.vaEn(l))?.clave ?? '';
            this.recordarVista();
            return this.irALoVisto();
        },
        'proyecto': v => v && this.abrirProyecto(v),
        // ✕ en la barra del detalle (o ⎋): sin elegido, la lista a todo el ancho
        'proy-cerrar': () => { this.sel = ''; this.det = undefined; this.detIdea = undefined; this.pintar(); },
        // en la lista y en la tabla extendida: su detalle, al lado, sin cambiar lo que se ve a la izquierda
        'proy-sel': v => v && this.ver(v),
        // ir a uno desde otra pantalla: a la subvista donde está
        'proy-ir': v => { if (v) { this.sel = v; this.vista = this.tipoDe(v); this.modulo = ''; this.recordarVista(); return this.abrir(); } },
        // el ícono del hilo de una fila (o de una tarjeta): ir a él, retomarlo o abrirle uno, sin elegirla
        'proy-hilo': v => v && this.abrirProyecto(v),
        'proy-menu': (v, m) => v && entidades.menuDe(`proyecto:${v}`, m.donde),
        'idea-menu': (v, m) => v && entidades.menuDe(v, m.donde),
        // en el tablero: una tarjeta soltada en una columna («<valor>|<dirección>», vista.ts) cambia el campo por el que va;
        // y el ícono de la barra elige ese campo
        'proy-mover': v => v && this.mover(v),
        'proy-tablero-campo': (_v, m) => this.elegirCampoTablero(m.donde),
        // el estado de una iniciativa: el menú de su campo (web/campos.ts), junto a donde se hizo clic; desde la lista, la
        // línea de cambio va al pie, y desde «cómo va» del detalle, debajo de ella
        'ini-estado': (v, m) => v && this.cambiarEstado(v, m.donde, 'celda'),
        'ini-estado-cab': (v, m) => v && this.cambiarEstado(v, m.donde, 'cab'),
        // la prioridad de una unidad, con un clic en su señal (prioridad-unidad.ts): en su fila o su tarjeta, y en «cómo va»
        'proy-prioridad': (v, m) => v && this.cambiarPrioridad(v, m.donde, 'celda'),
        'proy-prioridad-cab': (v, m) => v && this.cambiarPrioridad(v, m.donde, 'cab'),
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
        // una idea (desde el detalle de su producto): en su pestaña, elegida
        'prod-idea': v => v && this.irAIdea(v),
        // en la pestaña de las ideas: una nueva (el ícono de la barra, o «+ idea» en el detalle de un producto, con su ruta),
        // una tarea desde la elegida, abrir lo que nombra (su tarea, la de origen) y lo del pie
        'idea-nueva': (v, m) => this.nuevaIdea(v, m.donde),
        'idea-tarea': v => v && this.tareaDesdeIdea(v),
        'idea-abrir': v => v && abrirEnlace(v),
        'idea-pie': v => {
            const d = this.detIdea;
            if (!d) return;
            if (v === 'archivo') return d.x?.i.archivo ? abrirEnlace(`archivo:${d.x.i.archivo}`) : undefined;
            if (v === 'hilo') return this.abrirProyecto(d.p.ruta);
            if (v === 'tarea') return this.tareaDesdeIdea(d.p.ruta);
            if (v === 'anotar') return this.anotarIdea(d.p.ruta);
        },
        'menu-vineta': (v, m) => v && this.menuVineta(v, m.donde),
    };

    /** las tareas del detalle, y lo que hace cambiar una de sus celdas */
    private readonly tareas = new CamposDeTareas({ usar: () => this.usarCampos(), repintar: () => this.recontar(),
        olvidar: p => this.t.tareas.olvidarFicha(p.fila.proveedor ?? '', p.fila.id || p.ref) });

    constructor(private readonly t: Tablero) {
        // lo que no se pudo hacer con una tarea: su fila vuelve
        alCambiarPendiente(() => { if (this.lista && this.t.pantalla === 'proyectos') this.recontar(); });
        const r = enNavegador.get<{ tipo?: unknown; tabla?: unknown; tablero?: unknown; porTablero?: unknown; modulo?: unknown }>(RECUERDO);
        this.vista = typeof r?.tipo === 'string' ? r.tipo : '';
        this.tabla = r?.tabla === true;
        this.tablero = r?.tablero === true;
        if (r?.porTablero && typeof r.porTablero === 'object') this.porTablero = Object.fromEntries(Object.entries(r.porTablero).filter(([, x]) => typeof x === 'string')) as Record<string, string>;
        this.modulo = typeof r?.modulo === 'string' ? r.modulo : '';
        entidades.registrar('proyecto', ruta => this.accionesDe(ruta));
        comun.usar({ seVe: () => this.seVe(), alCambiar: n => this.llego(n) });
        // con otro mundo puesto, el detalle abierto de uno de otro se cierra: ya no es de lo que se ve (web/mundo.ts)
        mundo.alCambiar(() => {
            const suyo = this.det?.p ?? this.detIdea?.p;
            if (suyo && !mundo.seVe(suyo.mundo)) { this.sel = ''; this.det = undefined; this.detIdea = undefined; }
        });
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
        if (!alDia || this.pendRepoAtras()) { this.pendRepo = undefined; this.pendRepoVieja = false; }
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
     *  iniciativas se repintan, que su próximo paso sale de esas tareas. */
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
        // (una idea elegida no está en la lista: sigue elegida, y su detalle se pone al día al pintar)
        if (!p && !this.sel.startsWith('idea:')) { this.sel = ''; this.det = undefined; }
        if (this.t.pantalla !== 'proyectos') return;
        // el detalle, antes de pintar: si no, la lista se dibuja con el de antes
        if (p && this.det) this.det.p = p;
        this.pintar();
        if (p) void this.ver(p.ruta, cambio(p.ruta) ? 'callado' : false);
    }

    /** El hilo de cada unidad, si está vivo y dónde vive, de la lista de hilos que la página ya sigue (modelo.ts), con la
     *  regla de telar (hilo-unidad.ts): que uno se abra o se cierre no relee nada. Uno que el modelo no tiene (vive en otra
     *  máquina, y aquí no tiene ventana) queda como lo dijo telar, salvo que aquí haya uno vivo. True si algo cambió. */
    private conHilos(): boolean {
        if (!modelo.leido) return false;
        const deLista = seguirHilos(this.lista ?? [], modelo.hilos);
        const deIdeas = seguirHilos(this.ideasArmadas?.leidas.unidades ?? [], modelo.hilos);
        return deLista || deIdeas;
    }

    /** Cambió la lista de hilos: si alguna unidad tiene otro hilo, o el suyo se abrió o se cerró, se ve. */
    alCambiarHilos(): void {
        if (this.conHilos() && this.t.pantalla === 'proyectos') this.repintarLeido(() => false);
    }

    /** Cambió qué hilo tiene alguna tarea (telar.trabajos): sus filas lo dicen. */
    alCambiarTrabajos(): void { if (this.lista && this.t.pantalla === 'proyectos') this.repintarLeido(() => false); }

    /** Llegó el día con tareas nuevas: las cuentas de cada unidad. */
    alCambiarDia(): void { if (this.lista && this.t.pantalla === 'proyectos') this.recontar(); }

    /** Guardar un campo (web/campos.ts), sin que la lista común se relea entre medio. */
    private readonly guardarCampo: campos.Guardar = (...x) => comun.alGuardar(() => cli.cambiarCampo(...x));

    /** Los pendientes de un proyecto: las viñetas de su documento y las tareas de un proveedor que
     *  dicen ser de esa carpeta (o de algo adentro). null mientras se leen los del documento. */
    pendientesDe(ruta: string): ReturnType<typeof pendientes> | null {
        const filas = this.filasPorProyecto();
        return filas && pendientes(this.diaDe(filas.get(ruta) ?? []));
    }

    /** Las pospuestas de un proyecto. */
    proximasDe(ruta: string): Pendiente[] { return proximas(this.diaDe(this.tareasPorProyecto().get(ruta) ?? [])); }

    /** Las de «algún día» de un proyecto. */
    private algunDiaDe(ruta: string): Pendiente[] {
        const rutas = (this.lista ?? []).map(p => p.ruta), d = this.t.dia();
        return d ? deAlgunDia({ ...d, algunDia: d.algunDia?.filter(f => !!f.proyecto && unidadDe(f.proyecto, rutas) === ruta) }) : [];
    }

    /** Unas filas, como un día: las que piden atención y las pospuestas. */
    private diaDe(filas: cli.JsonFila[]): Dia {
        const d = this.t.dia();
        return { ...(d ?? { fecha: '' }), ...repartir(filas, d?.fecha ?? '') } as Dia;
    }

    /** Las filas abiertas de cada proyecto, también las pospuestas: las viñetas de su documento, y cada tarea de un
     *  proveedor en el proyecto más hondo que contiene la carpeta que dice ser suya. */
    private filasPorProyecto(): Map<string, cli.JsonFila[]> | null {
        if (!this.pendRepo) return null;
        const m = new Map<string, cli.JsonFila[]>();
        const sumar = (r: string, f: cli.JsonFila) => { if (r) m.set(r, [...(m.get(r) ?? []), f]); };
        const repo = conLoPendiente(conLoSalido({ fecha: '', pendientes: this.pendRepo, numeros: this.pendRepoDesde } as Dia)).pendientes;
        for (const f of repo) if (!f.proveedor && !f.hecho) sumar(f.ruta, f);
        for (const [r, fs] of this.tareasPorProyecto()) for (const f of fs) sumar(r, f);
        return m;
    }

    /** Las tareas abiertas del día que son de cada proyecto, sin las casillas de los documentos. */
    private tareasPorProyecto(): Map<string, cli.JsonFila[]> {
        return tareasPorUnidad(this.t.dia(), (this.lista ?? []).map(p => p.ruta));
    }

    private cuentasPendientes(): Map<string, number> | undefined {
        const m = this.filasPorProyecto();
        return m ? new Map([...m].map(([r, fs]) => [r, fs.length])) : undefined;
    }

    /** Elegir un proyecto de la lista: su detalle a la derecha, sin repintar la lista. El README se
     *  dibuja con el Markdown de la página (web/ui.ts); `releer` vuelve a leerlo (al cambiar de proyecto), y
     *  `callado`, con el de antes a la vista mientras llega. */
    private async ver(ruta: string, releer: boolean | 'callado' = true): Promise<void> {
        if (ruta.startsWith('idea:')) { this.verIdea(ruta); return; }
        const p = this.lista?.find(x => x.ruta === ruta);
        if (!p || !this.t.panel) return;
        this.sel = ruta;
        const previo = this.det?.p.ruta === ruta ? this.det.readme : null;
        this.det = { p, pendientes: this.pendientesDe(ruta), proximas: this.proximasDe(ruta), algunDia: this.algunDiaDe(ruta), celdas: this.tareas, aviso: this.pendRepoAviso, readme: releer === true ? null : previo,
            direccion: comun.direccionDe(p), campos: Object.keys(this.declaraciones[p.arquetipo] ?? {}),
            ...this.esIniciativa(ruta) ? { iniciativa: { campo: modos.campoIniciativas(this.deForma('iniciativas')), voc: this.vocabulario, programas: this.programas } } : {} };
        this.pintarDetalle();
        if (!releer && previo !== null) return;
        const readme = await this.readmeHtml(ruta);
        if (this.sel !== ruta || !this.det) return;
        this.det.readme = readme;
        this.pintarDetalle();
    }

    private pintarDetalle(): void {
        if (this.enIdeas()) {
            const d = this.detIdea && this.sel === this.detIdea.p.ruta ? this.detIdea : undefined;
            if (d) this.conIdea(d);
            this.t.parcial('proy-det', htmlDetalleIdea(d, seccionResumen));
            this.t.parcial('proy-pie', this.pieIdea(d));
            return;
        }
        this.t.parcial('proy-det', this.htmlDetalle());
        this.t.parcial('proy-pie', htmlPieProyecto(this.det));
    }

    /** El detalle del elegido, con lo que hace falta para que sus tareas se cambien ahí. */
    private htmlDetalle(): string {
        if (this.det) this.conProducto(this.det);
        this.tareas.poner(this.det ? filasDelDetalle(this.det) : []);
        if (this.det) this.usarCampos();
        this.tareas.precargar();
        return htmlDetalleProyecto(this.det);
    }

    /** Lo de un producto en su detalle (lo que lo usa, sus repositorios y sus ideas), de lo que dice `telar productos`: si
     *  no se leyó o quedó atrás, se lee. */
    private conProducto(d: DetalleProyecto): void {
        if (!d.p.producto) { d.producto = undefined; return; }
        this.asegurarProductos();
        d.producto = htmlResumenProducto(d.p, this.prodsDelMundo(), seccionResumen);
    }

    /** Lee `telar productos`, si no se leyó o quedó atrás (uno a la vez), y repinta lo que lo usa: la lista de productos, o
     *  el detalle de uno. Si no contesta, las columnas que salen de ahí van vacías y el detalle lo dice. */
    private asegurarProductos(): void { void this.leerProductos(); }

    /** Lo mismo, para esperarlo (las ideas: después de crear una, se relee y se elige). */
    private leerProductos(): Promise<void> {
        if (this.leyendo) return this.leyendo;
        if (this.prods && !this.prodsAtras) return Promise.resolve();
        this.prodsAtras = false;
        const habia = this.hayIdeas();
        this.leyendo = cli.productos().then(r => {
            this.leyendo = undefined;
            if (r.datos) { this.prods = productosLeidos(r.datos); this.prodsCrudo = r.datos; }
            else if (!this.prods) this.prods = { de: new Map(), tipos: new Map(), falla: cli.motivo(r) || 'sin respuesta' };
            if (this.t.pantalla !== 'proyectos') return;
            // la pestaña de las ideas aparece (o se va) con lo que declara `telar productos`
            if (habia !== this.hayIdeas()) this.t.repintarBarra();
            if (this.enIdeas() || this.visible().forma === 'productos') this.pintar();
            else if (this.det?.p.producto) this.pintarDetalle();
        });
        return this.leyendo;
    }

    // ───────────── las ideas (ideas.ts): una pestaña más, si hay productos que las declaran ─────────────

    /** Las ideas de lo que se leyó de `telar productos`, como unidades; undefined si todavía no se lee. */
    private ideas(): IdeasLeidas | undefined {
        const r = this.prodsCrudo;
        if (!r) return undefined;
        if (this.ideasArmadas?.de !== r || this.ideasArmadas.lista !== this.lista) {
            this.ideasArmadas = { de: r, lista: this.lista, leidas: ideasLeidas(r, this.lista ?? []) };
            if (modelo.leido) seguirHilos(this.ideasArmadas.leidas.unidades, modelo.hilos);
        }
        return this.ideasArmadas.leidas;
    }

    /** El mundo de una unidad por su ruta (undefined si no está en la lista: sin clasificar). */
    private mundoDe(ruta: string): string | undefined { return this.lista?.find(u => u.ruta === ruta)?.mundo; }

    /** Lo que dice `telar productos`, sin las unidades de otro mundo que el puesto entre las que usan cada uno. */
    private prodsDelMundo(): ProductosLeidos | undefined {
        const r = this.prods;
        if (!r || !mundo.filtrando()) return r;
        return { ...r, de: new Map([...r.de].map(([k, x]) => [k, { ...x, apuntan: Object.fromEntries(Object.entries(x.apuntan)
            .map(([a, us]) => [a, us.filter(u => mundo.seVe(this.mundoDe(u.ruta)))])) }])) };
    }

    /** Si hay pestaña de ideas: algún tipo de producto declarado (todos tienen backlog), y no solo productos de otro mundo. */
    private hayIdeas(): boolean {
        const r = this.prodsCrudo;
        return !!r?.declaraciones.length && (!r.productos.length || r.productos.some(x => mundo.seVe(this.mundoDe(x.ruta))));
    }

    /** Si lo que se ve es la pestaña de las ideas. */
    private enIdeas(): boolean { return this.vista === IDEAS && this.hayIdeas(); }

    /** Las ideas que se ven: las de los productos del mundo puesto, en todos los modos. */
    private unidadesIdeas(): cli.JsonProyecto[] { return (this.ideas()?.unidades ?? []).filter(p => mundo.enElPuesto(p.mundo)); }

    /** Lo leído de las ideas, con solo las del mundo puesto: lo que se dibuja (las filas, los filtros y sus cuentas). */
    private ideasQueSeVen(): IdeasLeidas | undefined {
        const ls = this.ideas();
        return ls && { ...ls, unidades: this.unidadesIdeas() };
    }

    /** La pestaña de las ideas: la barra (el buscador, sus filtros y su orden), el backlog o el tablero, y la idea elegida a
     *  la derecha, con sus acciones al pie. En la barra de la pantalla, «+ idea» y, en el tablero, su campo. */
    private pintarIdeas(cargando = ''): void {
        const h: string[] = [];
        const barra: EnBarra = { acciones: [{ accion: 'idea-nueva', icono: I.nuevo, tono: C.hecho, ayuda: 'una idea nueva, en el backlog de un producto' }] };
        this.asegurarProductos();
        const ls = this.ideasQueSeVen();
        if (cargando || !ls) {
            h.push(`<div class="fila dim">${esc(cargando || 'leyendo las ideas…')}</div>`);
            this.t.pintar(h, barra);
            return;
        }
        this.usarCampos();
        const ct = this.enTablero() ? this.campoTablero() : undefined;
        if (ct) barra.acciones!.push({ accion: 'proy-tablero-campo', icono: I.tablero, tono: C.cambiar, ayuda: `el tablero va por ${ct.nombre}: elegir otro campo` });
        if (ls.falla) h.push(`<div class="fila falla" title="${esc(ls.falla)}">telar productos no pudo leer todo: ${esc(ls.falla.split('\n')[0])}</div>`);
        const det = this.detIdea && this.sel === this.detIdea.p.ruta ? this.detIdea : undefined;
        if (det) this.conIdea(det);
        h.push(`<div class="proy-dos${ct ? ' con-tablero' : ''}" data-vista="ideas"><div class="proy-lista">`, barraIdeas(ls),
            ct ? `<div class="tablero-marco" data-tabla="${IDEAS}:tablero">${this.htmlTablero(ct)}</div>`
                : marcoTabla({ clave: IDEAS, forma: 'item', ranuras: 2, filas: htmlListaIdeas(ls, this.sel, this.celdas()) }),
            `<div id="campos-pie">${this.lineaDeLista()}</div>`,
            `</div><div class="proy-divisor"></div><div id="proy-det">${htmlDetalleIdea(det, seccionResumen)}</div></div>`,
            `<div id="proy-pie">${this.pieIdea(det)}</div>`);
        this.t.pintar(h, barra);
    }

    /** Elegir una idea: su detalle a la derecha. */
    private verIdea(dir: string): void {
        const p = this.ideas()?.unidades.find(x => x.ruta === dir);
        if (!p || !this.t.panel) return;
        this.sel = dir;
        this.det = undefined;
        this.detIdea = { p, cuerpo: '', campos: [] };
        this.pintarDetalle();
    }

    /** El detalle de la idea, al día con lo leído (se relee al cambiar algo de afuera): ella, su producto, su texto y sus
     *  campos. */
    private conIdea(d: DetalleIdea): void {
        const ls = this.ideas();
        const p = ls?.unidades.find(x => x.ruta === d.p.ruta) ?? d.p;
        const x = ls?.de.get(p.ruta);
        const cuerpo = x?.i.cuerpo?.trim() ?? '';
        Object.assign(d, { p, x, cuerpo: cuerpo ? dibujar(cuerpo, { sinLineas: true }) : '', campos: Object.keys(this.declaraciones[p.arquetipo] ?? {}) });
    }

    private pieIdea(d: DetalleIdea | undefined): string {
        return d ? pieElegido({ grupos: accionesIdea(d.x, d.p), accion: 'idea-pie' }) : '';
    }

    /** Ir a una idea desde otra parte (el detalle de su producto): su pestaña, y ella elegida. */
    private async irAIdea(dir: string): Promise<void> {
        await this.leerProductos();
        if (!this.hayIdeas()) return;
        this.vista = IDEAS; this.modulo = ''; this.det = undefined; this.recordarVista();
        this.sel = dir;
        this.detIdea = undefined;
        const p = this.ideas()?.unidades.find(x => x.ruta === dir);
        if (p) this.detIdea = { p, cuerpo: '', campos: [] };
        if (this.t.pantalla === 'proyectos') { this.pintar(); this.t.repintarBarra(); } else await this.abrir();
    }

    /** Una idea nueva: de qué producto (si no viene) y su título; va al backlog en su primer estado y queda elegida. */
    private async nuevaIdea(producto = '', donde?: { x: number; y: number }): Promise<void> {
        await this.leerProductos();
        const ls = this.ideas();
        if (!ls?.productos.length) { void ui.aviso('telar: no hay productos a que darle una idea (.telar/productos.yaml)'); return; }
        let ruta = producto;
        if (!ruta) {
            const se = ls.productos.filter(x => mundo.enElPuesto(this.mundoDe(x.ruta)));
            const e = await ui.menu(se.map(x => ({ label: x.titulo, description: x.tipo, ruta: x.ruta })), donde, 'una idea nueva: ¿de qué producto?');
            if (!e) return;
            ruta = e.ruta;
        }
        const x = ls.productos.find(y => y.ruta === ruta);
        const titulo = (await ui.campo({ titulo: `una idea para ${x?.titulo ?? ruta}`, ayuda: 'su título, en una línea: va a su backlog, en su primer estado', valor: '' }))?.trim();
        if (!titulo) return;
        const r = await cli.crearIdea({ producto: ruta, titulo });
        if (!r.datos) { void ui.falla(`telar: ${r.error ?? 'no pude crear la idea'}`); return; }
        void ui.estado(`telar: «${titulo}» está en el backlog de ${x?.titulo ?? ruta}`, 6000);
        this.prodsAtras = true;
        await this.irAIdea(r.datos.direccion);
    }

    /** Una tarea operativa desde una idea (la acción `tarea` de la idea: va al proyecto de su producto, con la idea de
     *  origen), con el título que se escriba; después, la idea la muestra entre sus tareas. */
    private async tareaDesdeIdea(dir: string): Promise<void> {
        const p = this.ideas()?.unidades.find(x => x.ruta === dir);
        if (!p) return;
        const titulo = (await ui.campo({ titulo: `una tarea desde «${p.nombre}»`, ayuda: 'su título: va al proyecto de su producto y dice que nació de esta idea', valor: p.nombre }))?.trim();
        if (!titulo) return;
        const r = await cli.accionObjeto(dir, 'tarea', { titulo });
        if (!r.datos) { void ui.falla(`telar: ${r.error ?? 'no pude abrir la tarea'}`); return; }
        const t = (r.datos.resultado as { tarea?: string } | undefined)?.tarea;
        void ui.estado(`telar: ${t ? `${t}, ` : ''}«${titulo}», desde la idea`, 6000);
        this.prodsAtras = true;
        await this.leerProductos();
    }

    /** Una línea en la historia de una idea. */
    private async anotarIdea(dir: string): Promise<void> {
        const p = this.ideas()?.unidades.find(x => x.ruta === dir);
        if (!p) return;
        const texto = (await ui.campo({ titulo: `anotar en «${p.nombre}»`, ayuda: 'una línea: queda en su historia', valor: '' }))?.trim();
        if (!texto) return;
        const r = await cli.accionObjeto(dir, 'anotar', { texto }, p.version ?? '');
        if (!r.datos) { void ui.falla(`telar: ${r.error ?? 'no pude anotarla'}`); return; }
        this.prodsAtras = true;
        await this.leerProductos();
    }

    /** Si el elegido es de la lista que se ve (o de ninguna): solo entonces se muestra su detalle. */
    private detSeVe(): boolean { return !!this.sel && [this.visible().clave, ''].includes(this.tipoDe(this.sel)); }

    /** El elegido que se ve: de él habla la barra de mensaje, con su dirección (`proyecto:<ruta>`, también un negocio o una
     *  iniciativa): lo escrito va con su contexto (POST /actuar: su nombre, su carpeta, su estado entero, su plazo y su hilo).
     *  En la pestaña de las ideas, la idea elegida, con la suya. */
    abierto(): Abierto | undefined {
        if (this.enIdeas()) {
            const i = this.detIdea && this.sel === this.detIdea.p.ruta ? this.detIdea.p : undefined;
            return i && { llave: i.ruta, direccion: i.ruta, sobre: i.ruta, titulo: i.nombre, clase: 'cosa' };
        }
        const p = this.detSeVe() ? this.det?.p : undefined, direccion = p && comun.direccionDe(p);
        return p && direccion ? { llave: direccion, direccion, sobre: direccion, titulo: sinCasa(p) || p.nombre, clase: 'cosa' } : undefined;
    }

    /** El README de una unidad, partido por secciones y dibujado (verReadme). "" si no tiene. */
    private async readmeHtml(ruta: string): Promise<ReadmeVisto | ''> {
        if (!modelo.raiz || ruta.includes('..')) return '';
        let crudo: string | undefined;
        for (const n of ['README.md', 'readme.md']) { crudo = await disco().leer(rutas.unir(modelo.raiz, ruta, n)); if (crudo !== undefined) break; }
        if (crudo === undefined) return '';
        try {
            return verReadme(crudo.slice(0, 300_000), ui.markdown, linea);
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
            // lo que suma la lista de «tareas»
            ...(enLaLista.mas?.(JSON.stringify([null, ref, ref])) ?? []).map(x => ({ ...x, hacer: async () => { await x.hacer(); } })),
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

    /** Cambiar la prioridad de una unidad: el menú de su campo, junto a su señal (web/campos.ts: su versión, el ✓ y deshacer). */
    private async cambiarPrioridad(ruta: string, donde: { x: number; y: number } | undefined, forma: campos.Forma): Promise<void> {
        const p = this.lista?.find(x => x.ruta === ruta);
        if (!p) return;
        this.usarCampos();
        await campos.editar(comun.direccionDe(p), CLAVE_PRIORIDAD, forma, donde);
    }

    // ── los campos que se cambian (web/campos.ts): esta pantalla es su superficie ──

    /** El campo de su arquetipo que hace de su estado, de quién lo lleva o de su plazo, si declara uno: `estado`; la
     *  primera persona (`responsable`, `dueno` o `gestor`, si están); `plazo`, o la primera fecha. */
    private campoDeRol(p: cli.JsonProyecto, rol: 'estado' | 'responsable' | 'plazo'): string | undefined {
        const decl = camposSuyos(p, this.declaraciones);
        const de = (tipo: string, preferidas: string[]) => preferidas.find(k => decl[k]?.tipo === tipo) ?? Object.keys(decl).find(k => decl[k].tipo === tipo && !decl[k].capa_de);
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
        if (dir.startsWith('idea:')) return this.ideas()?.unidades.find(p => p.ruta === dir);
        return this.lista?.find(p => comun.direccionDe(p) === dir);
    }

    /** Que los campos que se ven sean los de esta pantalla. */
    usarCampos(): void {
        campos.usar(this, { avisar: t => ui.estado(`telar: ${t}`, 6000),
            guardar: (dir, campo, valor, version) => (this.tareas.tiene(dir) ? this.tareas.guardar(dir, campo, valor) : this.guardarCampo(dir, campo, valor, version)),
            resolver: (...x) => comun.alGuardar(() => cli.resolverConflicto(...x)),
            confirmar: async (texto, detalle, si) => await ui.aviso(texto, si, { foco: 'cancelar', detalle }) === si,
            menu: async (c, valor, junto, titulo, yo) => (await import('../../web/campos-menu')).elegirValor(c, valor, junto, titulo, yo) });
    }

    objeto(dir: string): campos.ObjetoCampos | undefined {
        if (this.tareas.tiene(dir)) return this.tareas.objeto(dir);
        const p = this.porDireccion(dir);
        if (!p) return undefined;
        const decl = camposSuyos(p, this.declaraciones);
        if (!Object.keys(decl).length) return undefined;
        const editables = Object.fromEntries(Object.entries(decl).map(([k, e]): [string, cli.JsonEditable] =>
            [k, { ...e, valor: p.valores?.[k] ?? '', ...(p.capas?.[k] ? { capas: p.capas[k] } : {}), ...(p.bloqueados?.[k] ? { solo_lectura: p.bloqueados[k] } : {}) }]));
        return { direccion: dir, titulo: sinCasa(p) || p.nombre, version: p.version ?? '', editables };
    }

    poner(dir: string, campo: string, valor: string, version?: string, capas?: cli.JsonCapas): void {
        const p = this.porDireccion(dir);
        if (!p) return;
        if (capas) {
            p.capas = { ...p.capas, [campo]: capas };
            // resolver un conflicto cambia una capa: es otro campo de la unidad, con su columna
            for (const x of capas.pila) if ((p.valores?.[x.campo] ?? '') !== x.valor) this.poner(dir, x.campo, x.valor);
        }
        // lo que dice su documento: en uno en capas, lo escrito a mano
        const escrito = capas ? capas.mano : valor;
        // una idea: en su unidad y en lo leído (su detalle, su sección del backlog)
        if (dir.startsWith('idea:')) {
            p.valores = { ...p.valores, [campo]: valor };
            if (campo === 'titulo') p.nombre = valor;
            if (version) p.version = version;
            ponerEnIdea(this.ideas()?.de.get(dir), campo, valor, version);
            return;
        }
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
            if (escrito) nuevo[fm] = escrito; else delete nuevo[fm];
            p.frontmatter = nuevo;
            if (fm === 'area') p.area = valor;
        }
        // y lo que se lee de su tabla de campos (la fila Estado: su sección, su círculo y sus filtros), también
        const decl = this.declaraciones[p.arquetipo], fila = filaDe(decl?.[campo]?.en);
        if (fila) conFila(p, fila, escrito, antes, decl, this.lista ?? []);
    }

    /** La línea de cambio al pie de la lista: la de una tarea del detalle va en él. */
    private lineaDeLista(): string { return this.tareas.tiene(campos.deQuien()) ? '' : campos.linea('celda'); }
    repintar(o: { lista: boolean }): void {
        if (this.t.pantalla !== 'proyectos') return;
        // una tarea del detalle: su fila cambia con el día (optimista.ts); lo demás de la pantalla no se toca
        if (this.tareas.tiene(campos.deQuien())) { if (o.lista) this.recontar(); else this.t.parcial('det-linea', lineaDeTareas(this.tareas)); return; }
        if (o.lista) { this.pintar(); return; }
        if (this.det || this.detIdea) this.pintarDetalle();
        this.t.parcial('campos-pie', this.lineaDeLista());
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
              description: diceAbrir(p), hacer: () => this.abrirProyecto(ruta) },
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
        const d = destinoDeEnlace(href, base);
        if (d && 'afuera' in d) { await ui.abrirExterno(d.afuera); return; }
        if (!modelo.raiz || !d) return;
        const destino = d.archivo.startsWith(`${modelo.raiz}/`) ? d.archivo : rutas.unir(modelo.raiz, d.archivo);
        if (!destino.startsWith(modelo.raiz)) return;
        await abrirEnlace(destino);
    }

    /** Los tipos que tienen unidades en el mundo puesto, en su orden: una pestaña cada uno (⚙ proyectos, web/listas.ts). En
     *  todos los modos: en el mundo personal, si solo hay proyectos, es una lista, aunque el trabajo tenga negocios. */
    private hay(): readonly Lista[] {
        return listas.todas().filter(l => (this.lista ?? []).some(p => listas.enLista(p, l.clave) && mundo.enElPuesto(p.mundo)));
    }

    /** El tipo que se ve: el elegido, si tiene unidades en este mundo; si no, el primero que tenga. */
    private visible(): Lista {
        const hay = this.hay();
        return hay.find(l => l.clave === this.vista) ?? hay[0] ?? listas.todas()[0];
    }

    /** Lo que se recuerda en el navegador (RECUERDO): el tipo, la tabla y el módulo. */
    private recordarVista(): void { void enNavegador.update(RECUERDO, { tipo: this.vista, tabla: this.tabla, tablero: this.tablero, porTablero: this.porTablero, modulo: this.modulo }); }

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
        // la pestaña de las ideas, si hay productos: se sabe al leer `telar productos`
        if ((this.lista ?? []).some(p => p.producto)) this.asegurarProductos();
        const ideas = this.hayIdeas() ? [{ valor: IDEAS, nombre: 'ideas', icono: I.razonamiento, ayuda: 'las ideas de los productos: su backlog y su tablero' }] : [];
        const pestanas = (activa: string) => (tipos.length + ideas.length > 1 ? { pestanas: { nombre: 'tipos', accion: 'proy-vista', activa,
            pestanas: [...tipos.map(l => ({ valor: l.clave, nombre: l.nombre, icono: listas.iconoDeLista(l), ayuda: DE_FORMA[l.forma] })), ...ideas] } } : {});
        if (this.enIdeas()) {
            const tablero = this.enTablero(), ct = this.campoTablero();
            return { ...pestanas(IDEAS), vistas: [
                { accion: 'proy-vista', valor: 'lista', nombre: 'lista', icono: I.lista, si: !tablero, ayuda: 'el backlog: por estado, primero lo de más valor y menos esfuerzo' },
                ...ct ? [{ accion: 'proy-vista', valor: 'tablero', nombre: 'tablero', icono: I.tablero, si: tablero,
                    ayuda: `las ideas en un tablero: una columna por cada valor de su ${ct.nombre}; arrastrar una tarjeta lo cambia` }] : [],
            ] };
        }
        const abierto = this.t.pantalla === 'bloque' ? this.t.bloqueAbierto().split(':')[0] : '';
        // un módulo abierto por otro camino (⌘K, su atajo) es lo que se ve: la pestaña «proyectos» vuelve a él
        if (abierto && abierto !== this.modulo) { this.modulo = abierto; this.recordarVista(); }
        const tablero = !abierto && this.enTablero();
        const tabla = !abierto && !tablero && this.enTabla();
        const vistas: VistaDePantalla[] = [{ accion: 'proy-vista', valor: 'lista', nombre: 'lista', icono: I.lista, si: !abierto && !tabla && !tablero,
            ayuda: `${ve.nombre}: ${DE_FORMA[ve.forma]}` }];
        if (conTabla(ve)) vistas.push({ accion: 'proy-vista', valor: 'tabla', nombre: 'tabla', icono: I.ancho, si: tabla,
            ayuda: ve.forma === 'productos' ? 'los productos en una tabla, con todas las columnas' : 'los proyectos en una tabla, con todas las columnas y en palabras' });
        // el tablero, en todo tipo que tenga un campo de lista (o en los negocios, su etapa)
        const ct = this.campoTablero();
        if (ct) vistas.push({ accion: 'proy-vista', valor: 'tablero', nombre: 'tablero', icono: I.tablero, si: tablero,
            ayuda: `${ve.nombre} en un tablero: una columna por cada valor de su ${ct.nombre}; arrastrar una tarjeta lo cambia` });
        // un módulo no declara su ícono: va su nombre
        if (this.vaEn(ve)) for (const b of this.modulos()) vistas.push({ accion: 'proy-vista', valor: `bloque:${b.clave}`, nombre: b.nombre, si: b.clave === abierto });
        return { vistas, ...pestanas(ve.clave) };
    }

    /** Si lo que se ve es la tabla extendida: solo de un tipo que tiene una (los proyectos, los productos). */
    private enTabla(): boolean { return this.tabla && !this.tablero && conTabla(this.visible()); }

    /** Si lo que se ve es el tablero: de un tipo que tiene por qué campo ir. */
    private enTablero(): boolean { return this.tablero && !!this.campoTablero(); }

    /** Los campos por los que puede ir el tablero del tipo que se ve (tablero-campo.ts). */
    private camposTablero(): CampoTablero[] {
        return camposDeTablero(this.unidadesTablero(), this.declaraciones, !this.enIdeas() && this.visible().forma === 'negocios');
    }

    /** Con qué se recuerda el campo del tablero que se ve: su forma, o las ideas. */
    private claveTablero(): string { return this.enIdeas() ? IDEAS : this.visible().forma; }

    /** El campo por el que va el tablero del tipo que se ve: el elegido para su forma, o el primero. */
    private campoTablero(): CampoTablero | undefined {
        return campoDeTableroElegido(this.camposTablero(), this.porTablero[this.claveTablero()]);
    }

    /** Las unidades del tablero: las del tipo que se ve; de las iniciativas, las vivas (como su lista). */
    private unidadesTablero(): cli.JsonProyecto[] {
        if (this.enIdeas()) return this.unidadesIdeas();
        const xs = this.unidades();
        return this.visible().forma === 'iniciativas' ? xs.filter(p => !cerradaIniciativa(p, this.vocabulario)) : xs;
    }

    /** El ícono de la barra en el tablero: por qué campo van sus columnas. */
    private async elegirCampoTablero(donde?: { x: number; y: number }): Promise<void> {
        const cs = this.camposTablero(), ahora = this.campoTablero();
        type Item = Opcion & { clave: string };
        const items: Item[] = cs.map(c => ({ clave: c.clave, label: c.nombre, icono: I.tablero,
            description: c.fijo ? `no se mueve: ${c.fijo}` : `${c.columnas.length} columnas; arrastrar una tarjeta lo cambia`, ...c.clave === ahora?.clave ? { marcada: true } : {} }));
        const e = await ui.menu(items, donde, 'el tablero: una columna por cada valor de');
        if (!e) return;
        this.porTablero = { ...this.porTablero, [this.claveTablero()]: e.clave };
        this.recordarVista();
        if (this.t.pantalla === 'proyectos') { this.pintar(); this.t.repintarBarra(); }
    }

    /** Una tarjeta soltada en una columna del tablero: su campo pasa a lo de esa columna, como si se eligiera en su celda
     *  (web/campos.ts: con su versión, y «cambiado · deshacer» al pie). Soltada en la suya, nada. */
    private async mover(v: string): Promise<void> {
        const i = v.indexOf('|');
        const valor = decodeURIComponent(v.slice(0, i)), dir = v.slice(i + 1);
        const c = this.campoTablero();
        const p = this.porDireccion(dir);
        if (!c?.campo || !p || c.de(p).valor === valor) return;
        this.usarCampos();
        const x = campos.campoDe(dir, c.campo);
        if (!x) { void ui.estado(`telar: «${sinCasa(p)}» no tiene ${c.nombre}: su tipo no lo declara`, 6000); return; }
        if (x.c.soloLectura) { void ui.estado(`telar: ${c.nombre} de «${sinCasa(p)}»: ${x.c.soloLectura}`, 6000); return; }
        // un campo que avisa afuera al cambiar (`al_cambiar`: lo lleva a un CRM) pide confirmar: arrastrar se hace sin querer
        // más fácil que elegir en una celda
        const orden = camposSuyos(p, this.declaraciones)[c.campo]?.al_cambiar;
        if (orden?.length) {
            const a = c.columnas.find(col => col.valor === valor)?.nombre ?? valor;
            const si = await ui.aviso(`¿${c.nombre} de «${sinCasa(p) || p.nombre}» a «${a || 'nada'}»?`, 'cambiar', { foco: 'cancelar',
                detalle: `El cambio sale de telar: va a ${destinoDe(orden)} (al cambiarlo corre ${orden.join(' ')}).` });
            if (si !== 'cambiar') return;
        }
        await campos.guardar(dir, c.campo, valor, 'celda');
    }

    /** Por qué una tarjeta del tablero no se mueve ("" si se mueve): su tipo no declara el campo, o no se cambia aquí. */
    private porQueNoMueve(p: cli.JsonProyecto, campo: string): string {
        const x = campos.campoDe(comun.direccionDe(p), campo);
        return !x ? `su tipo («${p.arquetipo}») no declara ${campo}` : x.c.soloLectura ?? '';
    }

    /** Lo que lleva una tarjeta para buscarse, ordenarse y filtrarse en la página (vista.ts, `aplicarTablero`): lo mismo
     *  que la fila de su lista (el texto, cada campo que filtra, si está cerrada, si no calza con su fuente, mi papel y si
     *  le falta el próximo paso en una iniciativa). */
    private datosTarjeta(): (p: cli.JsonProyecto, orden: number) => Record<string, string> {
        const ls = this.enIdeas() ? this.ideasQueSeVen() : undefined;
        if (ls) { const filtran = filtranIdeas(ls); return (p, orden) => datosIdea(p, orden, filtran, ls); }
        const { forma } = this.visible();
        const lista = this.unidadesTablero();
        const filtran = camposQueFiltran(lista, this.declaraciones, forma === 'productos');
        const cuentas = this.cuentasPendientes();
        const hoy = hoyIso();
        const campoIni = forma === 'iniciativas' ? modos.campoIniciativas(lista) : '';
        const proximos = forma === 'iniciativas' ? this.proximos(lista) : undefined;
        return (p, orden) => {
            const pend = cuentas?.get(p.ruta);
            const d = forma === 'iniciativas' ? deIniciativa(p, campoIni, this.vocabulario) : undefined;
            const prox = proximos?.get(p.ruta);
            const sec = forma === 'proyectos' ? seccionDe(p, hoy) : undefined;
            return {
                valor: p.ruta, orden: String(orden), nombre: normalizar(p.nombre), pend: pend ? String(pend) : '',
                texto: normalizar(`${p.nombre} ${p.ruta} ${p.arquetipo} ${p.estado_completo ?? p.estado ?? ''} ${p.area ?? ''} ${Object.values(p.valores ?? {}).join(' ')}${d ? ` ${d.dueno} ${prox?.texto ?? ''}` : ''}`),
                ...datosPrioridad(p, this.declaraciones), ...datosCampos(p, filtran),
                ...sec === 'cerrado' ? { cerrado: '1' } : {},
                ...forma === 'proyectos' && desacuerdo(p) ? { desacuerdo: '1' } : {},
                ...d ? { papel: papelDe(d.dueno, esMiNombre) } : {},
                ...prox && !prox.texto ? { proximo: 'sin' } : {},
            };
        };
    }

    /** El tablero del tipo que se ve, en lugar de las filas de su lista (la barra del buscador y sus filtros, los mismos). */
    private htmlTablero(c: CampoTablero): string {
        const ls = this.enIdeas() ? this.ideasQueSeVen() : undefined;
        if (ls) {
            return htmlTablero(this.unidadesTablero(), c, { sel: this.sel, datos: this.datosTarjeta(), direccion: p => p.ruta,
                porQueNo: p => (c.campo ? this.porQueNoMueve(p, c.campo) : c.fijo), celda: p => (c.campo ? campos.celda(p.ruta, c.campo) : ''),
                marca: marcaIdea(ls), sufijo: p => [{ texto: productoDe(ls, p), tono: 'tenue' }], ordenar: enSuOrden }, 'ninguna idea todavía');
        }
        const { nombre } = this.visible();
        const unidades = this.unidadesTablero(), prio = conPrioridad(unidades, this.declaraciones);
        return htmlTablero(unidades, c, {
            prioridad: p => ranuraPrioridad(p, this.declaraciones, prio),
            sel: this.sel, datos: this.datosTarjeta(), direccion: p => comun.direccionDe(p),
            porQueNo: p => (c.campo ? this.porQueNoMueve(p, c.campo) : c.fijo),
            celda: p => (c.campo ? campos.celda(comun.direccionDe(p), c.campo) : ''),
            // los productos, con su paquete, como en su lista
            ...this.visible().forma === 'productos' ? { marca: (p: cli.JsonProyecto) => ({ icono: I.paquete, tono: 'tenue' as const, ayuda: p.producto ? `de los ${p.producto}` : 'un producto' }) } : {},
        }, `ningún ${nombre} en este mundo`);
    }

    /** El tipo de una unidad (su clave); "" si no se lista. */
    private tipoDe(ruta: string): string {
        const p = this.lista?.find(x => x.ruta === ruta);
        return (p && listas.listaDe(p)?.clave) ?? '';
    }

    /** El próximo paso de cada iniciativa (iniciativas.ts, `Proximo`): su tarea abierta más urgente, en el orden de la lista
     *  de pendientes (dia.ts); si no tiene ninguna, vacío. undefined mientras no se leen las tareas. */
    private proximos(inis: readonly cli.JsonProyecto[]): Map<string, Proximo> | undefined {
        const d = this.t.dia();
        if (!d || (d.error && !d.pendientes.length)) return undefined;
        const tareas = this.tareasPorProyecto();
        return new Map(inis.map(p => {
            const t = todasDe(this.diaDe(tareas.get(p.ruta) ?? []))[0];
            return [p.ruta, t ? { texto: limpiarMd(t.texto), de: 'tarea' } : { texto: '', de: '' }];
        }));
    }

    /** Todas las filas van a la página de una vez; buscar y ordenar ocurre allá, sin ir y
     *  volver por cada letra. Ver `aplicarProyectos` en vista.ts. */
    pintar(cargando = ''): void {
        if (!this.t.panel) return;
        this.t.teclas.clear();
        if (this.enIdeas()) { this.pintarIdeas(cargando); return; }
        const { forma, clave, nombre } = this.visible();
        const lista = this.unidades();
        const h: string[] = [];
        const barra: EnBarra = {
            ayuda: forma === 'iniciativas' ? textoIniciativas(lista, modos.campoIniciativas(lista), this.vocabulario)
                : this.lista ? textoNegocios(this.lista.filter(p => mundo.enElPuesto(p.mundo))) || undefined : undefined,
        };
        if (this.aviso) h.push(`<div class="fila falla">${esc(this.aviso)}</div>`);
        if (this.fallas.length && forma === 'proyectos') h.push(`<div class="fila falla" title="${esc(this.fallas.join('\n'))}">sin plazos de: ${esc(this.fallas.map(f => f.split(':')[0]).join(', '))}</div>`);
        if (cargando) { h.push(`<div class="fila dim">${esc(cargando)}</div>`); this.t.pintar(h, barra); return; }
        const cuentas = this.cuentasPendientes();
        let izquierda: string[];
        if (forma === 'iniciativas') {
            const inis = lista;
            const campo = modos.campoIniciativas(inis);
            const proximos = this.proximos(inis);
            this.usarCampos();
            const o = { sel: this.sel, cuentas, voc: this.vocabulario, esMia: esMiNombre, celdas: this.celdas(), programas: this.programas,
                elegidas: elegidasDe(this.guardado.columnas, 'interno', this.tipoPropio()).columnas, agrupar: this.guardado.agrupar[LISTA_DE.interno], filtros: this.guardado.filtros[LISTA_DE.interno],
                declaraciones: this.declaraciones, ...proximos ? { proximos } : {} };
            const vivas = htmlIniciativas(inis, campo, o);
            izquierda = [barraBuscar({ id: 'buscar-p', atajo: '/', placeholder: nombre, ayuda: `buscar en las ${inis.length} · ⏎ abre la primera · ⎋ borra`,
                cuenta: { id: 'proyectos-cuenta' }, claseBarra: 'proy-herr', herramientas: filtrosIniciativas(inis, campo, o) }),
                vivas || '<div class="vacio">ninguna iniciativa viva en este mundo</div>'];
        } else if (forma === 'productos') {
            this.usarCampos();
            this.asegurarProductos();
            const vp: VistaColumnas = this.enTabla() ? 'productos-tabla' : 'productos', v = LISTA_DE[vp];
            izquierda = htmlProductos(lista, this.sel, cuentas, { tabla: this.enTabla(), elegidas: elegidasDe(this.guardado.columnas, vp, this.tipoPropio()).columnas, agrupar: this.guardado.agrupar[v],
                filtros: this.guardado.filtros[LISTA_DE.productos], declaraciones: this.declaraciones, celdas: this.celdas(), leidos: this.prodsDelMundo() });
        } else if (forma === 'negocios') {
            this.usarCampos();
            izquierda = htmlNegocios(lista, this.sel, cuentas, { elegidas: elegidasDe(this.guardado.columnas, 'comercial', this.tipoPropio()).columnas, agrupar: this.guardado.agrupar[LISTA_DE.comercial],
                filtros: this.guardado.filtros[LISTA_DE.comercial], declaraciones: this.declaraciones, celdas: this.celdas() });
        } else {
            // los campos de las celdas son de esta pantalla antes de dibujarlas
            this.usarCampos();
            izquierda = htmlListaProyectos(lista, this.sel, cuentas, lista.length, this.enTabla(), this.celdas(),
                { elegidas: this.guardado.columnas, agrupar: this.guardado.agrupar, filtros: this.guardado.filtros[LISTA_DE.lista], declaraciones: this.declaraciones, tipo: this.tipoPropio() });
        }
        // las columnas: cuáles se ven y en qué orden (un menú de la casa), en la lista, en la tabla o en la subvista que se ve
        // y antes, por qué se agrupa; después, qué filtros tiene su barra. Lo mismo está en ⚙ proyectos
        // en el tablero, en vez de agrupar y las columnas, por qué campo van las suyas
        const ct = this.enTablero() ? this.campoTablero() : undefined;
        barra.acciones = [...ct ? [{ accion: 'proy-tablero-campo', icono: I.tablero, tono: C.cambiar, ayuda: `el tablero va por ${ct.nombre}: elegir otro campo` }]
            : [{ accion: 'proy-agrupar', icono: I.agrupar, tono: C.cambiar, ayuda: `agrupar: ${agrupacion(this.vistaColumnas(), this.deLista(), this.guardado).ahora}` },
                { accion: 'proy-columnas', icono: I.columnas, tono: C.cambiar,
                    ayuda: `las columnas ${this.nombreColumnas()}: cuáles se ven y en qué orden` }],
            { accion: 'proy-filtros', icono: I.filtro, tono: C.cambiar, ayuda: 'los filtros de esta lista: cuáles se ven y en qué orden' }];
        const tabla = !ct && this.enTabla();
        // una que no se lista (se llegó a ella desde otra pantalla) muestra su detalle en la que se ve
        const det = this.detSeVe() ? this.det : undefined;
        if (det) this.conProducto(det);
        // entre la lista y el detalle, el divisor: una línea propia, de alto completo (proyectos.css)
        // al pie de la lista, lo último que se cambió en ella (el estado de una iniciativa) y su deshacer (web/campos.ts)
        this.usarCampos();
        // la barra del buscador arriba y, debajo, la lista en su marco (componentes/tabla.ts): si sus columnas no caben junto al
        // detalle, corre de lado
        // en el tablero, sus columnas en lugar de las filas, con la misma barra (el buscador y los filtros); corre de lado
        const [herramientas, ...filas] = izquierda;
        const ranuras = (forma === 'proyectos' ? 3 : 2) + Number(conPrioridad(lista, this.declaraciones));
        h.push(`<div class="proy-dos${tabla ? ' extendida' : ''}${ct ? ' con-tablero' : ''}" data-vista="${forma}"><div class="proy-lista">`, herramientas,
            ct ? `<div class="tablero-marco" data-tabla="${esc(clave)}:tablero">${this.htmlTablero(ct)}</div>`
                : marcoTabla({ clave: `${clave}${tabla ? ':tabla' : ''}`, forma: tabla ? 'grilla' : 'item', ranuras, filas: filas.join('') }),
            `<div id="campos-pie">${this.lineaDeLista()}</div>`,
            `</div><div class="proy-divisor"></div><div id="proy-det">${det ? this.htmlDetalle() : ''}</div></div>`,
            // al pie de la pantalla, de borde a borde: lo que se le hace al elegido (como «tareas»)
            `<div id="proy-pie">${htmlPieProyecto(det)}</div>`);
        this.t.pintar(h, barra);
    }

    /** De qué se elige en la lista que se ve (elegir-lista.ts). */
    private deLista(): DeUnidades {
        return { unidades: this.unidades(), declaraciones: this.declaraciones, voc: this.vocabulario, programas: this.programas, productos: this.prodsDelMundo() };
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
        return elegirEnOrden(() => ordenColumnas(this.vistaColumnas(), this.deLista(), this.guardado, this.tipoPropio()), `columnas ${this.nombreColumnas()}`,
            g => this.usarGuardado(g), donde);
    }

    /** El tipo que se ve, si puede tener sus columnas (hay tipos declarados): elegirlas en su pestaña le crea las suyas,
     *  partiendo de las que se veían (las de su forma), y las demás pestañas de esa forma no cambian. */
    private tipoPropio(): string | undefined { return listas.hayDeclaradas() ? this.visible().clave : undefined; }

    /** Cómo se nombran las columnas que se eligen: «de experimentos», «de la tabla de experimentos»; sin tipos, las de la vista. */
    private nombreColumnas(): string {
        const v = this.vistaColumnas();
        return this.tipoPropio() ? `${aLoAncho(v) ? 'de la tabla ' : ''}de ${this.visible().nombre}` : NOMBRE_VISTA[v];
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

    /** Las unidades de los tipos que se muestran así, en el mundo puesto. */
    private deForma(forma: Forma): cli.JsonProyecto[] {
        return (this.lista ?? []).filter(p => listas.listaDe(p)?.forma === forma && mundo.enElPuesto(p.mundo));
    }

    /** Las unidades del tipo que se ve. Con un mundo puesto, las suyas y las sin clasificar (web/mundo.ts), en todos los
     *  modos: la pantalla entera (las filas, la tabla, el tablero, los filtros y sus cuentas) obedece al mundo como la barra
     *  de hilos, y lo de otro mundo ni se cuenta ni se nombra. */
    private unidades(): cli.JsonProyecto[] {
        const { clave } = this.visible();
        return (this.lista ?? []).filter(p => listas.enLista(p, clave) && mundo.enElPuesto(p.mundo));
    }

    private esIniciativa(ruta: string): boolean {
        const p = this.lista?.find(x => x.ruta === ruta);
        return !!p && listas.listaDe(p)?.forma === 'iniciativas';
    }

    /** las que se están abriendo */
    private readonly abriendo = new Set<string>();

    /** Su hilo: el que está abierto, el cerrado con su última conversación, o uno nuevo con el agente cargando el proyecto;
     *  y el teclado ahí. Lo que se le dice al nuevo lo decide `[agente] proyecto`, no la página. */
    async abrirProyecto(ruta: string): Promise<void> {
        // otro clic mientras se abre no abre dos
        if (this.abriendo.has(ruta)) return;
        this.abriendo.add(ruta);
        const r = await cli.abrirProyecto(ruta).finally(() => this.abriendo.delete(ruta));
        if (!r.datos) {
            void ui.aviso(`telar: ${r.error ?? 'no pude abrir el proyecto'}`);
            return;
        }
        await modelo.sondear();
        const { hilo, maquina } = r.datos;
        // retomado en otra máquina y sin ventana aquí: se lo mira allá
        if (maquina && !modelo.porNombre(hilo)?.vivo) {
            void ui.estado(`telar: «${hilo}» sigue en ${maquina}, donde vive su conversación`, 8000);
            await ui.orden('telar.irRemoto', `${maquina}|${hilo}`);
            return;
        }
        await ui.mostrarTerminal();
    }
}
