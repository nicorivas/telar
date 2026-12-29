// Las columnas de una fila de proyectos: un catálogo que comparten la lista y la tabla extendida (el ▦), y cuáles se ven
// y en qué orden, que elige la persona desde la página (el ícono «columnas» de la barra, PantallaProyectos) y se guarda
// en la configuración (`[dashboard.columnas]`: `proyectos`, la lista; `proyectos_tabla`, la tabla), así que vale en
// cualquier navegador. Un tipo puede tener las suyas (`[dashboard.columnas.tipos.<clave>]`: `listaDeTipo`, `elegidasDe`), que
// en su pestaña pisan las de su forma; sin ellas, las de su forma. Sin elección, las de fábrica: las de siempre. Las otras subvistas, comercial (los negocios) e
// interno (las iniciativas), tienen su catálogo (negocios.ts, iniciativas.ts: lo común de aquí, `comunes`, y lo suyo) y
// su clave (`comercial`, `interno`); se ven como la lista, y de fábrica como siempre.
//
// Lo fijo de una fila no es columna: en la lista, la fase (el círculo), la etapa (su ícono), el cliente y el nombre, lo
// que no cuadra (su ícono) y el ⋯; en la tabla, la fase, el nombre y el ⋯. El nombre tiene su lugar entre las elegidas
// (`nombre`, NOMBRE): las que van antes de él se ven antes del nombre (el código de cada uno, alineado); sin él, el
// nombre va primero. De fábrica, antes del nombre van los campos que su declaración pone ahí (`columna: antes`). El nombre se lleva lo que sobra; cada columna
// mide lo de su valor más largo (el de la declaración de un campo, el de su vocabulario o el más largo que hay, con un
// tope) y lo que no cabe se corta con «…», entero en su globo.
//
// **Qué se cambia en su celda**: toda columna cuyo valor sale del documento de la unidad y es un campo (telar.campos): los
// que declara su perfil (el estado, quién lo lleva, el plazo, cualquier otro; sus `areas` son el campo `area`) y, en una
// iniciativa, los de su ficha. Todas son la misma columna (`columnaCampo`). Es el mismo campo del detalle (web/campos.ts), con el mismo editor, y su ancho
// lleva además el lugar de su marca; vacía, dice qué falta («sin área»). Las demás (lo que dice el gestor de proyectos,
// el calendario, el CRM, o lo que telar cuenta) solo se leen, y su globo dice de dónde salen (`origen`).
//
// Puro: no lee la página ni el estado. Lo usan proyectos.ts (las filas) y su prueba (`npm run prueba:proyectos`).

import * as cli from '../../cli';
import * as CE from '../../componentes/campo-editable';
import { CLAVE_PRIORIDAD } from '../../componentes/prioridad';
import { type ColumnaEncabezado, encabezado } from '../../componentes/encabezado';
import { tintaMundo } from '../../componentes/modos-mundos';
import { esc, haceCorto } from '../../estilo';
import { I } from '../../web/iconos';
import * as mundo from '../../web/mundo';
import { diceHilo, estadoDe } from './hilo-unidad';
import { type Seccion, NOMBRE_SECCION, aManoDesde, cuandoDe, desacuerdo, diaCorto, dicePasadas, hoyIso, porQue, seccionDe } from './plazo-proyecto';

/** Dónde se ve una columna: la lista de proyectos (dos columnas, con el detalle), su tabla extendida (a lo ancho), la
 *  lista de otra subvista: los negocios (comercial) y las iniciativas (interno), que se ven como la lista; o los productos,
 *  en su lista y en su tabla (productos-lista.ts). */
export type VistaColumnas = 'lista' | 'tabla' | 'comercial' | 'interno' | 'productos' | 'productos-tabla';

/** La clave con que se guarda cada vista en `[dashboard.columnas]`. */
export const LISTA_DE: Record<VistaColumnas, string> = { lista: 'proyectos', tabla: 'proyectos_tabla', comercial: 'comercial', interno: 'interno',
    productos: 'productos', 'productos-tabla': 'productos_tabla' };

/** La clave de las columnas propias de un tipo (`[dashboard.columnas.tipos.<clave>]`, su `lista` o su `tabla`), como la
 *  dice `GET /config` y la escribe `PUT /config/columnas`: `tipos.<clave>.lista`. La de la tabla es la de las vistas a lo
 *  ancho; la de la lista, la de todas las demás. */
export const listaDeTipo = (tipo: string, vista: VistaColumnas): string => `tipos.${tipo}.${aLoAncho(vista) ? 'tabla' : 'lista'}`;

/** Las columnas que rigen en una vista: las del tipo, si tiene las suyas; si no, las de su forma; sin ninguna, undefined
 *  (las de fábrica). `propias`: si son las del tipo. */
export function elegidasDe(columnas: Readonly<Record<string, readonly string[]>> | undefined, vista: VistaColumnas, tipo?: string):
    { columnas?: readonly string[]; propias: boolean } {
    const suyas = tipo ? columnas?.[listaDeTipo(tipo, vista)] : undefined;
    return suyas ? { columnas: suyas, propias: true } : { columnas: columnas?.[LISTA_DE[vista]], propias: false };
}

/** Cómo se nombra cada vista en el menú «columnas» («columnas de la lista»). */
export const NOMBRE_VISTA: Record<VistaColumnas, string> = { lista: 'de la lista', tabla: 'de la tabla', comercial: 'de los negocios', interno: 'de las iniciativas',
    productos: 'de los productos', 'productos-tabla': 'de la tabla de productos' };

/** Si una vista es a lo ancho (una tabla extendida): las demás se ven como la lista, cada celda de su ancho. */
export const aLoAncho = (v: VistaColumnas): boolean => v === 'tabla' || v === 'productos-tabla';

/** Lo que una columna necesita de una fila: el proyecto, su sección, y lo que ya se leyó de él (proyectos.ts, `deFila`). */
export interface FilaColumnas {
    p: cli.JsonProyecto;
    sec: Seccion;
    pend?: number;
    /** por qué está en su sección (el globo de su estado), y si nadie lo confirma (tenue) */
    porQue: { ayuda: string; supuesto?: boolean };
    /** lo que dice la columna del plazo («venció 22-oct», «parte 3-dic») */
    cuando: { texto: string; vencido: boolean; ayuda: string };
    /** lo que no cuadra según su fuente, sin lo que ya dice el plazo; y lo que dice ella si el estado propio no calza */
    avisoX: string;
    otro: string;
}

/** Las celdas que se cambian en una fila (web/campos.ts, `celda`): las da la pantalla, que sabe qué declara cada
 *  arquetipo. Cada una da la celda de esa unidad, o null si no tiene ese campo (y la celda va como siempre): su estado
 *  (`vacio`: lo que se ve sin corrección, el estado efectivo), quién la lleva, su plazo (solo si se cambia aquí: uno
 *  que manda otra fuente va como siempre, con lo que dice de él su fuente) y cualquier campo declarado (`campo:<clave>`). */
export interface CeldasFila {
    estado?: (p: cli.JsonProyecto, vacio: string) => string | null;
    responsable?: (p: cli.JsonProyecto, html?: string) => string | null;
    plazo?: (p: cli.JsonProyecto, texto?: string) => string | null;
    /** `vacio`: lo que se ve sin valor (antes del nombre, nada: la celda en blanco, alineada) */
    campo?: (p: cli.JsonProyecto, clave: string, vacio?: string) => string | null;
}

/** Lo que se ve en una celda: su HTML, su globo (sin él, su texto entero) y sus clases (su tinta). */
export interface Celda { html: string; titulo?: string; clases?: string[] }

/** Una columna del catálogo. `F`, lo que lee de una fila: el de los proyectos, o el de una subvista (con lo suyo). */
export interface Columna<F extends FilaColumnas = FilaColumnas> {
    clave: string;
    /** su nombre: su encabezado y el menú «columnas» */
    nombre: string;
    /** su ícono obvio (web/iconos.ts): va en su encabezado en vez del nombre, si el nombre no cabe en su ancho */
    icono?: string;
    /** qué dice, en el menú */
    ayuda: string;
    /** su ancho en letras: el de su valor más largo, con su tope. Su encabezado no lo agranda: si no cabe, se corta o
     *  va su ícono */
    ancho: number;
    /** sus celdas pueden ser campos que se cambian: su ancho lleva el lugar de la marca (gira, ✓, ⚠) */
    marca?: boolean;
    /** la clase de su celda (la de siempre: `cuando-p`, `tareas-p`…: su CSS y la página la buscan por ella) */
    clase: string;
    /** lo que ordena un clic en su encabezado (`data-orden-p`): las de vista.ts, `COLS_P` */
    orden?: string;
    /** si se ofrece en una sola vista (el aviso, que en la lista ya es un ícono) */
    solo?: VistaColumnas;
    /** de fábrica se ve, antes del nombre (un campo que su declaración pone ahí: `columna: antes`), en los proyectos */
    antes?: boolean;
    /** de fábrica se ve, después del nombre y de las de siempre (`columna: despues`), en toda vista que la tenga */
    despues?: boolean;
    /** su celda trae su propio envoltorio, con su clase y su ancho de siempre (proyectos.css): las de una subvista que ya
     *  estaban antes de poder elegirlas (en comercial, cuándo se tocó; en interno, quién la lleva y su plazo), que así se
     *  ven igual */
    propia?: boolean;
    celda: (f: F, c: CeldasFila, vista: VistaColumnas, antes?: boolean) => Celda;
    /** de dónde sale lo de una celda que no se cambia aquí («lo dice el PMO: se cambia allá»): la última línea de su globo */
    origen?: (f: F) => string;
    /** cómo se llamaba antes en `[dashboard.columnas]`: lo elegido entonces sigue valiendo */
    antesEra?: string;
}

/** El campo que tenía su columna antes de ser un campo: se guarda como `area` (y `campo:area` también vale). */
const AREA = 'area';
/** El campo que, si un perfil lo declara, se ve en la columna de la etapa del plazo: es la misma pregunta. */
const ETAPA = 'etapa';

/** Quién dice el plazo de una unidad (y con él su etapa, su inicio, su avance y lo que no cuadra): «el PMO», o el nombre
 *  de su fuente. */
const quienDice = (p: cli.JsonProyecto): string => p.estado_fuente?.quien || p.plazo?.fuente || 'su fuente de fechas';
/** El origen de lo que sale del plazo de una unidad. */
const deSuPlazo = (f: FilaColumnas): string => (!f.p.plazo ? 'sin plazo: lo dice su fuente de fechas (telar fechas)'
    : f.p.plazo.fuente === 'a mano' ? 'su plazo está escrito a mano: ninguna otra fuente lo dice' : `lo dice ${quienDice(f.p)}: se cambia allá`);
/** El de lo que dice su documento y su perfil no declara como campo. */
export const SIN_DECLARAR = 'su perfil no lo declara como campo: se cambia en su documento';

/** El lugar del nombre entre las elegidas: lo que va antes de él se ve antes del nombre. No es una columna. */
export const NOMBRE = 'nombre';

/** Las de fábrica, las que se veían antes de poder elegirlas (después del nombre): en comercial, cuándo se tocó su
 *  carpeta y cuántos pendientes; en interno, su plazo (si se cambia), quién la lleva y cuántos pendientes. En las tablas,
 *  además, la prioridad en palabras: en las listas ya va en la primera ranura (prioridad-unidad.ts). */
export const DE_FABRICA: Record<VistaColumnas, readonly string[]> = {
    lista: ['plazo', 'pendientes'],
    tabla: ['campo:prioridad', 'estado', 'responsable', 'etapa', 'inicio', 'plazo', 'proximo', 'area', 'aviso', 'pendientes'],
    comercial: ['tocado', 'pendientes'],
    interno: ['plazo', 'dueno', 'pendientes'],
    productos: ['campo:estado', 'usan', 'ideas', 'pendientes'],
    'productos-tabla': ['campo:prioridad', 'tipo-producto', 'campo:estado', 'campo:responsable', 'usan', 'ideas', 'repositorios', 'pendientes'],
};

/** Lo que leen las columnas de un proyecto (o de un negocio, o de una iniciativa), de lo que ya se sabe de él: su
 *  sección, por qué está ahí, su plazo, lo que no cuadra y el desacuerdo con su fuente. Lo usa la fila de cada subvista. */
export function filaColumnas(p: cli.JsonProyecto, pend: number | undefined, hoy: string, sec: Seccion = seccionDe(p, hoy)): FilaColumnas {
    const avisoX = (p.plazo?.aviso ?? '').split(' · ').filter(a => !/^venci/.test(a)).join(' · ');
    return { p, sec, pend, porQue: porQue(p, sec, hoy), cuando: cuandoDe(sec, p.plazo, aManoDesde(p), hoy), avisoX, otro: desacuerdo(p) };
}

/** El ancho de lo más largo de unos textos, entre un mínimo y un tope. */
export const largo = (xs: Iterable<string>, min: number, tope: number): number => {
    let n = min;
    for (const x of xs) n = Math.max(n, [...x].length);
    return Math.min(n, tope);
};

/** El texto de un HTML, para el globo de una celda que se corta. */
export const texto = (html: string): string => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();

/** Los campos que declaran los arquetipos de unos proyectos, sin el estado ni el plazo (que son columnas propias): su
 *  clave, su declaración (la primera que lo declara) y su ancho, el del valor más largo que puede tener. */
export function camposDeclarados(lista: readonly cli.JsonProyecto[], decl: Record<string, Record<string, cli.JsonEditable>>): [string, CE.Campo, cli.JsonEditable][] {
    const vistos = new Map<string, [string, CE.Campo, cli.JsonEditable]>();
    const arquetipos = [...new Set(lista.map(p => p.arquetipo))];
    for (const a of arquetipos) {
        for (const [k, e] of Object.entries(decl[a] ?? {})) {
            if (k === 'estado' || k === 'plazo' || vistos.has(k)) continue;
            vistos.set(k, [k, CE.desdeEditable(k, e), e]);
        }
    }
    return [...vistos.values()];
}

/** Los campos que declara su arquetipo y que son suyos: si dos perfiles llaman igual a un arquetipo, la declaración trae los
 *  de los dos, y cada unidad dice los suyos (`valores`). */
export const camposSuyos = (p: cli.JsonProyecto, decl: Record<string, Record<string, cli.JsonEditable>>): Record<string, cli.JsonEditable> => {
    const todos = decl[p.arquetipo] ?? {}, v = p.valores;
    return v ? Object.fromEntries(Object.entries(todos).filter(([k]) => k in v)) : todos;
};

/** El lugar del origen de un campo en capas («· a mano»), después de su valor: 0 si ninguno las tiene. Lo largo se corta. */
export const anchoOrigen = (lista: readonly cli.JsonProyecto[], k: string): number =>
    Math.min(Math.max(0, ...lista.map(p => p.capas?.[k]?.origen).map(o => (o ? o.length + 3 : 0))), 12);

/** El catálogo de columnas para unos proyectos (los de la lista: de ellos salen los anchos de lo que no tiene un
 *  vocabulario, y los campos que declaran sus arquetipos), en el orden en que las ofrece el menú. */
export function catalogo(lista: readonly cli.JsonProyecto[], decl: Record<string, Record<string, cli.JsonEditable>> = {}): Columna[] {
    const declaran = (k: string) => lista.some(p => decl[p.arquetipo]?.[k]);
    const anchoDecl = (k: string) => Math.max(0, ...lista.map(p => decl[p.arquetipo]?.[k]).filter((e): e is cli.JsonEditable => !!e)
        .map(e => CE.anchoColumna(CE.desdeEditable(k, e))));
    const personas = ['responsable', 'dueno', 'gestor'].filter(declaran);
    const cols: Columna[] = [
        { clave: 'estado', nombre: 'estado', ayuda: 'el estado efectivo: a mano, por su plazo o por su documento', clase: 'estado-p', orden: 'estado',
          ancho: Math.max(largo(Object.values(NOMBRE_SECCION), 6, 14), Math.min(anchoDecl('estado'), 16)), marca: declaran('estado'),
          celda: (f, c) => ({ html: c.estado?.(f.p, NOMBRE_SECCION[f.sec]) || esc(NOMBRE_SECCION[f.sec]), titulo: f.porQue.ayuda,
              clases: f.porQue.supuesto ? ['tenue'] : [] }), origen: f => (f.p.plazo ? deSuPlazo(f) : SIN_DECLARAR) },
        { clave: 'responsable', nombre: 'responsable', ayuda: 'quién lo lleva, si su perfil lo declara', clase: 'resp-p', icono: I.persona,
          ancho: Math.min(Math.max(8, ...personas.map(anchoDecl)), 20) + Math.max(0, ...personas.map(k => anchoOrigen(lista, k))), marca: personas.length > 0,
          celda: (f, c) => ({ html: c.responsable?.(f.p) || '' }), origen: () => SIN_DECLARAR },
        columnaEtapa(lista, decl),
        { clave: 'inicio', nombre: 'inicio', ayuda: 'cuándo partió (o parte)', clase: 'inicio-p', ancho: 6, icono: I.fecha,
          celda: f => ({ html: f.p.plazo ? esc(diaCorto(f.p.plazo.inicio)) : '' }), origen: deSuPlazo },
        columnaPlazo(declaran('plazo')),
        ...columnasProximo(lista),
        columnaArea(lista, decl),
        { clave: 'aviso', nombre: 'aviso', ayuda: 'lo que no cuadra: según su fuente, o lo que pasó sin que nadie lo cerrara', clase: 'aviso-p', solo: 'tabla', icono: I.alerta,
          ancho: largo(lista.flatMap(p => [p.plazo?.aviso ?? '', dicePasadas(p)]), 5, 28),
          celda: f => ({
              html: (f.avisoX ? `<span class="tono-atencion">${esc(f.avisoX)}</span>` : '')
                  // el desacuerdo con su fuente: tenue, en una línea, con lo que ella dice (entero, en su globo)
                  + (f.otro ? `<span class="desacuerdo-p tono-tenue" title="${esc(f.otro)}"><span class="i">${I.desacuerdo}</span> ${esc(f.p.estado_propio?.dice || f.otro)}</span>` : '')
                  // lo que pasó sin que nadie lo cerrara: tenue, que casi todos tienen algo; cuáles, en su detalle
                  + (dicePasadas(f.p) ? `<span class="pasadas-p tono-tenue">${f.avisoX || f.otro ? ' · ' : ''}${esc(dicePasadas(f.p))}</span>` : ''),
              titulo: [f.avisoX, f.otro, dicePasadas(f.p)].filter(Boolean).join('\n'),
          }), origen: f => (f.avisoX || f.otro ? 'sale de comparar su documento con su fuente'
              : dicePasadas(f.p) ? 'lo dicen sus fechas (telar fechas): cada una se cierra donde vive' : 'nada que no cuadre') },
        { clave: 'pendientes', nombre: 'tareas', ayuda: 'cuántos pendientes: sus tareas y las casillas de su documento', clase: 'tareas-p', orden: 'pend', ancho: 3, icono: I.lista,
          celda: f => ({ html: f.pend ? String(f.pend) : '', titulo: 'pendientes: sus tareas y las casillas de su documento' }) },
        { clave: 'avance', nombre: 'avance', ayuda: 'cuánto avanzó, según su fuente', clase: 'avance-p', ancho: 4,
          celda: f => ({ html: typeof f.p.plazo?.avance === 'number' ? `${Math.round(f.p.plazo.avance * 100)}%` : '' }), origen: deSuPlazo },
        ...comunes(lista, decl, [ETAPA]).filter(c => c.clave !== AREA),
    ];
    return cols;
}

/** El ícono de lo que viene: una reunión, una clase, o cualquiera de las dos (un día). */
const ICONO_PROXIMO = { reunion: I.llamada, clase: I.libro, proximo: I.fecha };

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** Cuándo viene algo, corto y desde hoy: «hoy 10:30», «mañana 10:30», «jue 4» (esta semana), «en 12d». */
export function cuandoViene(iso: string, hora: string, hoy: string): string {
    const n = Math.round((Date.parse(iso) - Date.parse(hoy)) / 864e5);
    const h = hora ? ` ${hora}` : '';
    if (n <= 0) return `hoy${h}`;
    if (n === 1) return `mañana${h}`;
    if (n < 7) { const d = new Date(`${iso}T12:00:00`); return `${DIAS[d.getDay()]} ${d.getDate()}`; }
    return `en ${n}d`;
}

/** El primer nombre de quien dicta una clase («Ana Pérez» → «Ana»; «—», nadie). */
const primerNombre = (r: string): string => (r.trim().split(/[\s/,(]+/)[0] ?? '').replace(/^[—-]+$/, '');

/** Lo próximo de una unidad para una columna: su próxima reunión, su próxima clase (con quién la dicta), o lo próximo
 *  (la clase si tiene una por venir, una capacitación; si no, la reunión). */
export function proximoDe(p: cli.JsonProyecto, k: 'reunion' | 'clase' | 'proximo'): { x: cli.JsonProximo; clase: boolean } | null {
    const r = p.proximos?.reunion, c = p.proximos?.clase;
    if (k === 'reunion') return r ? { x: r, clase: false } : null;
    if (k === 'clase') return c ? { x: c, clase: true } : null;
    return c ? { x: c, clase: true } : r ? { x: r, clase: false } : null;
}

/** Lo que ordena una de esas columnas (`data-<clave>` de la fila): su día y su hora, lo sin hora al final del día. */
export const ordenProximo = (p: cli.JsonProyecto, k: 'reunion' | 'clase' | 'proximo'): string => {
    const v = proximoDe(p, k);
    return v ? `${v.x.inicio}T${v.x.hora || '99'}` : '';
};

/** El texto de lo próximo («mañana 10:30», «jue 4 · Ana») y su globo (el título, el día y quién). */
function textoProximo(v: { x: cli.JsonProximo; clase: boolean } | null, hoy: string): { texto: string; ayuda: string } {
    if (!v) return { texto: '', ayuda: '' };
    const quien = v.clase ? primerNombre(v.x.responsable) : '';
    return { texto: `${cuandoViene(v.x.inicio, v.x.hora, hoy)}${quien ? ` · ${quien}` : ''}`,
        ayuda: `${v.clase ? 'próxima clase' : 'próxima reunión'}: ${v.x.titulo}\n${diaCorto(v.x.inicio)}${v.x.hora ? ` ${v.x.hora}` : ''}`
            + (primerNombre(v.x.responsable) ? `\n${v.clase ? 'la dicta' : 'quién'}: ${v.x.responsable}` : '') };
}

/** Las columnas de lo que viene: la próxima reunión con el cliente (un día de su cronograma), la próxima clase de una
 *  capacitación y quién la dicta (su calendario de cursos), y las dos en una, lo próximo: la clase si es una capacitación
 *  (tiene una por venir), la reunión si no. Sin nada que venga, vacías. */
export function columnasProximo(lista: readonly cli.JsonProyecto[]): Columna[] {
    const hoy = hoyIso();
    const col = (clave: 'reunion' | 'clase' | 'proximo', nombre: string, ayuda: string): Columna => ({
        clave, nombre, ayuda, clase: `${clave}-p`, orden: clave, icono: ICONO_PROXIMO[clave],
        ancho: largo(lista.map(p => textoProximo(proximoDe(p, clave), hoy).texto), 6, 22),
        celda: f => { const t = textoProximo(proximoDe(f.p, clave), hoy); return { html: esc(t.texto), titulo: t.ayuda }; },
        origen: () => (clave === 'clase' ? 'lo dice su calendario de cursos (telar fechas)' : clave === 'reunion' ? 'lo dice su cronograma (telar fechas)'
            : 'lo dice su cronograma o su calendario de cursos (telar fechas)'),
    });
    return [
        col('proximo', 'próximo', 'lo que viene: en una capacitación, la próxima clase y quién la dicta; si no, la próxima reunión'),
        col('reunion', 'próxima reunión', 'la próxima reunión con el cliente: el próximo día de su cronograma que no está hecho'),
        col('clase', 'próxima clase', 'en una capacitación, la próxima clase (su calendario de cursos) y quién la dicta; sin las canceladas'),
    ];
}

/** El plazo: el fin, lo que venció o cuándo parte. Se cambia en su celda, en toda vista, si su perfil lo declara y no lo
 *  manda otra fuente. `marca`: algún arquetipo de la lista lo declara (su celda lleva su lugar). */
export const columnaPlazo = (marca: boolean): Columna => ({
    clave: 'plazo', nombre: 'plazo', ayuda: 'el fin, lo que venció o cuándo parte', clase: 'cuando-p', orden: 'plazo', ancho: 13, marca, icono: I.fecha,
    celda: (f, c) => ({ html: c.plazo?.(f.p, f.cuando.texto) || esc(f.cuando.texto), titulo: f.cuando.ayuda,
        clases: f.cuando.vencido ? ['tono-atencion'] : [] }),
    origen: f => f.p.bloqueados?.plazo || (f.p.plazo ? deSuPlazo(f) : SIN_DECLARAR),
});

/** El ícono obvio de un campo declarado, por su tipo: el mismo de su editor (componentes/campo-editable.ts). */
const ICONO_TIPO: Partial<Record<CE.Campo['tipo'], string>> = { persona: I.persona, fecha: I.fecha };

/** La columna de un campo declarado, cualquiera: se cambia en su celda, con el editor del detalle. Su ancho, el de lo que
 *  puede decir; en un texto o una lista abierta, que no tienen un vocabulario, el de lo más largo que dicen. */
function columnaCampo(lista: readonly cli.JsonProyecto[], decl: Record<string, Record<string, cli.JsonEditable>>, k: string, c: CE.Campo, e: cli.JsonEditable): Columna {
    const suyas = lista.map(p => decl[p.arquetipo]?.[k]).filter((x): x is cli.JsonEditable => !!x);
    const dicen = lista.map(p => p.valores?.[k] ?? '');
    return {
        clave: `campo:${k}`, nombre: c.nombre, ayuda: `el campo «${c.nombre}» de su perfil: se cambia aquí`, clase: `campo-p campo-${k.replace(/[^a-z0-9_-]/gi, '')}`,
        // una persona o una fecha tienen su ícono obvio; lo demás, si no cabe, se corta
        ...ICONO_TIPO[c.tipo] ? { icono: ICONO_TIPO[c.tipo] } : {},
        // la prioridad ordena, por el lugar de cada nivel (prioridad-unidad.ts, `datosPrioridad`)
        ...k === CLAVE_PRIORIDAD ? { orden: CLAVE_PRIORIDAD } : {},
        ancho: c.tipo === 'texto' ? largo(dicen, 3, 24) : c.abierta ? largo([...dicen, ...suyas.map(x => x.vacio ?? '')], 4, 16)
            : Math.min(Math.max(0, ...suyas.map(x => CE.anchoColumna(CE.desdeEditable(k, x)))), 24) + anchoOrigen(lista, k), marca: true,
        ...e.columna === 'antes' ? { antes: true } : e.columna === 'despues' ? { despues: true } : {},
        celda: (f, cs, _v, antes) => ({ html: (antes ? cs.campo?.(f.p, k, '') : cs.campo?.(f.p, k)) || '' }),
        origen: f => (f.p.bloqueados?.[k] ?? (camposSuyos(f.p, decl)[k] ? '' : `su perfil no declara «${c.nombre}»`)),
    };
}

/** La columna de un campo que declara alguno de sus arquetipos, por su clave (también el estado, que en los proyectos es una
 *  columna propia: en los productos es la de su campo); undefined si ninguno lo declara. */
export function columnaDeCampo(lista: readonly cli.JsonProyecto[], decl: Record<string, Record<string, cli.JsonEditable>>, k: string): Columna | undefined {
    const e = lista.map(p => decl[p.arquetipo]?.[k]).find((x): x is cli.JsonEditable => !!x);
    return e ? columnaCampo(lista, decl, k, CE.desdeEditable(k, e), e) : undefined;
}

/** La del área: la de su campo (las `areas` de un perfil, o el que él declare), con la clave y la clase de siempre. Donde
 *  ningún perfil lo tiene, se lee lo que dice el documento. */
function columnaArea(lista: readonly cli.JsonProyecto[], decl: Record<string, Record<string, cli.JsonEditable>>): Columna {
    const suya = camposDeclarados(lista, decl).find(([k]) => k === AREA);
    const c: Columna = suya ? columnaCampo(lista, decl, ...suya) : { clave: AREA, nombre: 'área', ayuda: 'el área que dice su documento', clase: '',
        ancho: largo(lista.map(p => p.area ?? ''), 4, 16), celda: () => ({ html: '' }) };
    return { ...c, clave: AREA, antesEra: `campo:${AREA}`, clase: 'area-p', celda: (f, cs, v, antes) => ({ html: c.celda(f, cs, v, antes).html || esc(f.p.area ?? '') }),
        origen: f => f.p.bloqueados?.[AREA] ?? SIN_DECLARAR };
}

/** La de la etapa: la que dice su plazo o, en la unidad cuyo perfil declara un campo `etapa`, ese campo, que se cambia en su celda. */
function columnaEtapa(lista: readonly cli.JsonProyecto[], decl: Record<string, Record<string, cli.JsonEditable>>): Columna {
    const ancho = largo(lista.map(p => p.plazo?.etapa ?? ''), 5, 16), deFuente = (f: FilaColumnas): string => esc(f.p.plazo?.etapa ?? '');
    const c: Columna = { clave: ETAPA, nombre: 'etapa', ayuda: 'la etapa que dice su plazo, en palabras', clase: 'etapa', orden: 'fase', icono: I.etapa, ancho,
        celda: f => ({ html: deFuente(f) }), origen: deSuPlazo };
    const suya = camposDeclarados(lista, decl).find(([k]) => k === ETAPA);
    if (!suya) return c;
    const campo = columnaCampo(lista, decl, ...suya), laTiene = (f: FilaColumnas): boolean => !!camposSuyos(f.p, decl)[ETAPA];
    return { ...c, ayuda: 'la etapa: la de su campo, que se cambia aquí, o la que dice su plazo', antesEra: `campo:${ETAPA}`, marca: true, ancho: Math.max(ancho, campo.ancho),
        // se ordena por el avance del plazo: sin ninguno, no hay por qué
        ...lista.some(p => typeof p.plazo?.avance === 'number') ? {} : { orden: undefined },
        ...campo.antes ? { antes: true } : {}, ...campo.despues ? { despues: true } : {},
        celda: (f, cs, v, antes) => (laTiene(f) ? campo.celda(f, cs, v, antes) : { html: deFuente(f) }),
        origen: f => (laTiene(f) ? campo.origen?.(f) ?? '' : deSuPlazo(f)) };
}

/** El mundo de cada una, en su color. */
function columnaMundo(lista: readonly cli.JsonProyecto[]): Columna {
    const de = (p: cli.JsonProyecto) => mundo.declarados().find(m => m.clave === p.mundo);
    return { clave: 'mundo', nombre: 'mundo', ayuda: 'de qué parte de la vida es, por su carpeta (⚙ mundos)', clase: 'mundo-p',
        ancho: largo(lista.map(p => de(p)?.nombre ?? p.mundo ?? ''), 5, 14),
        celda: f => ({ html: f.p.mundo ? `<span class="mundo-nombre"${tintaMundo(de(f.p))}>${esc(de(f.p)?.nombre ?? f.p.mundo)}</span>` : '' }),
        origen: f => (f.p.mundo ? 'lo dice su carpeta: se cambia en ⚙ mundos' : 'su carpeta no es de ningún mundo: se ve en todos (⚙ mundos)') };
}

/** Las columnas que tiene toda subvista: cuándo se tocó, su hilo, su arquetipo, su mundo y cada campo que declara su perfil (menos
 *  los de `sin`: los que la subvista ya muestra a su modo). */
export function comunes(lista: readonly cli.JsonProyecto[], decl: Record<string, Record<string, cli.JsonEditable>> = {},
    sin: readonly string[] = []): Columna[] {
    return [
        { clave: 'tocado', nombre: 'tocado', ayuda: 'cuándo se tocó su carpeta', clase: 'tocado-p', ancho: 4, icono: I.reloj,
          celda: f => ({ html: esc(haceCorto(f.p.modificado)), titulo: f.p.modificado ? `modificado ${f.p.modificado.slice(0, 16).replace('T', ' ')}` : '' }),
          origen: () => 'lo dicen los archivos de su carpeta' },
        { clave: 'hilo', nombre: 'hilo', ayuda: 'su hilo, tenue si no está abierto: el ícono junto al nombre va a él o lo retoma', clase: 'hilo-p', icono: I.terminal, ancho: largo(lista.map(p => p.hilo ?? ''), 4, 24),
          celda: f => ({ html: esc(f.p.hilo ?? ''), titulo: f.p.hilo ? `hilo: ${diceHilo(f.p)}` : '', clases: ['abierto', 'remoto'].includes(estadoDe(f.p)) && f.p.vivo ? [] : ['tenue'] }),
          origen: f => (f.p.hilo ? 'el hilo vinculado a su carpeta' : 'sin un hilo suyo vinculado a su carpeta') },
        { clave: 'tipo', nombre: 'arquetipo', ayuda: 'qué es, según el perfil', clase: 'tipo-p', ancho: largo(lista.map(p => p.arquetipo), 9, 16),
          celda: f => ({ html: esc(f.p.arquetipo) }), origen: () => 'lo dice el perfil, por dónde está su carpeta' },
        // de qué mundo es, en su color: solo si alguna es de uno. Sale de su carpeta, así que no se cambia aquí
        ...lista.some(p => p.mundo) ? [columnaMundo(lista)] : [],
        columnaArea(lista, decl),
        // cada campo que declara el perfil (telar.campos), con su nombre, y que se cambia aquí como en el detalle
        ...camposDeclarados(lista, decl).filter(([k]) => k !== AREA && !sin.includes(k)).map(([k, c, e]) => columnaCampo(lista, decl, k, c, e)),
    ];
}

/** Las de fábrica de una vista, con el lugar del nombre: antes, los campos que su declaración pone ahí; después, las de
 *  siempre y, al final, los campos que su declaración pone después del nombre (`columna: despues`). */
export const deFabrica = <F extends FilaColumnas>(cat: readonly Columna<F>[], vista: VistaColumnas): string[] => {
    const siempre = DE_FABRICA[vista].filter(k => cat.some(c => c.clave === k));
    // en comercial e interno, nada antes del nombre: de fábrica se ven como antes de poder elegirlas
    return [...cat.filter(c => c.antes && (vista === 'lista' || aLoAncho(vista)) && (!c.solo || c.solo === vista)).map(c => c.clave), NOMBRE,
        ...siempre, ...cat.filter(c => c.despues && !siempre.includes(c.clave) && (!c.solo || c.solo === vista)).map(c => c.clave)];
};

/** Lo que se ve en una vista, en orden y con el lugar del nombre (`NOMBRE`): las guardadas (`elegidas`, sin las que este
 *  catálogo no tiene: un campo que ya nadie declara; sin el nombre, va primero), o las de fábrica si no hay. */
export function ordenDe<F extends FilaColumnas>(cat: readonly Columna<F>[], vista: VistaColumnas, elegidas?: readonly string[]): string[] {
    const hay = new Set(cat.filter(c => !c.solo || c.solo === vista).map(c => c.clave));
    const ahora = new Map(cat.filter(c => c.antesEra && !hay.has(c.antesEra)).map(c => [c.antesEra!, c.clave]));
    const xs = [...new Set((elegidas ?? deFabrica(cat, vista)).map(k => ahora.get(k) ?? k))].filter((k, i, todas) => (k === NOMBRE ? todas.indexOf(k) === i : hay.has(k)));
    return xs.includes(NOMBRE) ? xs : [NOMBRE, ...xs];
}

/** Las columnas que se ven en una vista, partidas por el nombre: las de antes y las de después. */
export function partir<F extends FilaColumnas>(cat: readonly Columna<F>[], vista: VistaColumnas, elegidas?: readonly string[]): { antes: Columna<F>[]; despues: Columna<F>[] } {
    const por = new Map(cat.map(c => [c.clave, c]));
    const xs = ordenDe(cat, vista, elegidas);
    const i = xs.indexOf(NOMBRE);
    const de = (ks: string[]) => ks.map(k => por.get(k)).filter((c): c is Columna<F> => !!c);
    return { antes: de(xs.slice(0, i)), despues: de(xs.slice(i + 1)) };
}

/** Las columnas que se ven en una vista, en su orden (las de antes del nombre y las de después). */
export function columnasDe<F extends FilaColumnas>(cat: readonly Columna<F>[], vista: VistaColumnas, elegidas?: readonly string[]): Columna<F>[] {
    const { antes, despues } = partir(cat, vista, elegidas);
    return [...antes, ...despues];
}

/** Las que se ofrecen en una vista (el menú «columnas»). */
export const ofrecidas = <F extends FilaColumnas>(cat: readonly Columna<F>[], vista: VistaColumnas): Columna<F>[] => cat.filter(c => !c.solo || c.solo === vista);

/** Lo que dice el globo de una celda que no se cambia: lo suyo (o su texto entero) y de dónde sale. */
export const globoDe = <F extends FilaColumnas>(c: Columna<F>, f: F, x: Celda): string =>
    [x.titulo ?? texto(x.html), c.origen?.(f) ?? ''].filter(Boolean).join('\n');

/** El ancho de una columna, para el CSS: el de su valor más largo (su nombre no cuenta: el encabezado no la
 *  ensancha), con el lugar de la marca si sus celdas se cambian. */
export function anchoCss<F extends FilaColumnas>(c: Columna<F>): string {
    return c.marca ? `calc(${c.ancho}ch + var(--celda-marca))` : `${c.ancho}ch`;
}

/** Las clases de las celdas de una columna en una vista (sin su tinta, que es de cada valor): las de su encabezado
 *  también, que así toma su ancho y cede con ellas. Una que trae su envoltorio (`propia`), en la lista: su clase de
 *  siempre. */
export function clasesColumna<F extends FilaColumnas>(c: Columna<F>, vista: VistaColumnas, antes = false): string[] {
    // (con `marca`, la suya lleva el lugar de la marca: `con-celda`, proyectos.css)
    if (c.propia && !aLoAncho(vista)) return [c.clase, ...c.marca ? ['con-celda'] : []];
    // en el teléfono, donde la lista no corre de lado, todas ceden antes que el plazo (proyectos.css): `cede`; las de antes
    // del nombre no ceden: se leen con él
    return ['col-p', c.clase, ...antes ? ['antes-p'] : [], ...antes && aLoAncho(vista) ? ['tabla-antes'] : [], ...!aLoAncho(vista) && c.clave !== 'plazo' && !antes ? ['cede'] : []];
}

/** Una celda de una columna en una fila: su clase de siempre, su tinta y su globo (sin uno propio, su texto entero: se
 *  corta con «…» si no cabe). En la lista, con su ancho (la tabla lo pone en su grilla). `previas`: en la tabla, las que van
 *  antes de una de antes del nombre, que dicen desde dónde queda fija al correr. */
export function celda<F extends FilaColumnas>(c: Columna<F>, f: F, cs: CeldasFila, vista: VistaColumnas, antes = false, previas: readonly Columna<F>[] = []): string {
    const x = c.celda(f, cs, vista, antes);
    // una que trae su envoltorio de siempre (su clase y su ancho, proyectos.css), tal cual: se ve como antes
    if (c.propia && !aLoAncho(vista)) return x.html;
    // una celda que se cambia trae su globo (qué es y cómo se cambia): el de la columna no la tapa
    const titulo = /class="celda\b/.test(x.html) ? '' : globoDe(c, f, x);
    const clases = [...clasesColumna(c, vista, antes), ...x.clases ?? []].join(' ');
    const estilo = !aLoAncho(vista) ? `width: ${anchoCss(c)}` : antes ? `--tabla-previas: ${anchoAntes(previas, vista)}` : '';
    return `<span class="${clases}" data-col="${esc(c.clave)}"${estilo ? ` style="${estilo}"` : ''}`
        + `${titulo ? ` title="${esc(titulo)}"` : ''}>${x.html}</span>`;
}

/** La grilla de la tabla: la fase y el nombre, que se lleva lo que sobra, las columnas y el ⋯. Cada columna mide lo de
 *  su valor más largo que hay, con el tope de su ancho (`fit-content`): con todas a su ancho posible, una tabla de diez
 *  columnas no cabía en un laptop y el nombre quedaba en tres líneas. Lo que pasa del tope se corta con «…». Las de antes
 *  del nombre, de su ancho justo: quedan fijas con él al correr, y hay que saber cuánto miden. */
export const grillaTabla = (cols: readonly Columna[], antes: readonly Columna[] = []): string =>
    ['calc(var(--item-pad-x) + var(--tabla-marcas, 1) * var(--item-ranura) + var(--tabla-ranura-de-mas, 0ch))', ...antes.map(anchoCss), 'minmax(var(--tabla-nombre), 1fr)',
        ...cols.map(c => `fit-content(${anchoCss(c)})`), 'calc(var(--item-ranura) + var(--item-pad-x))'].join(' ');

/** Lo que miden juntas las columnas de antes del nombre, para el marco de la lista (`--tabla-antes`, componentes/tabla.ts):
 *  quedan fijas con él. `''` si no hay. */
export const estiloAntes = <F extends FilaColumnas>(antes: readonly Columna<F>[], vista: VistaColumnas = 'lista'): string =>
    (antes.length ? `--tabla-antes: ${anchoAntes(antes, vista)}` : '');
const anchoAntes = <F extends FilaColumnas>(antes: readonly Columna<F>[], vista: VistaColumnas): string =>
    (antes.length ? `calc(${antes.map(c => `${anchoCss(c)} + var(${aLoAncho(vista) ? '--entre-celdas' : '--item-hueco'})`).join(' + ')})` : '0ch');

/** Lo que pide el encabezado de una lista: sus columnas (las de antes del nombre y las de después), el nombre de la
 *  columna del nombre, cuántas ranuras tienen sus filas al inicio y, donde ordena, lo que ordena cada una. */
export interface PropsEncabezadoColumnas<F extends FilaColumnas> {
    vista: VistaColumnas;
    antes: readonly Columna<F>[];
    despues: readonly Columna<F>[];
    /** la columna del nombre: «proyecto», «negocio», «iniciativa» */
    titulo: { nombre: string; ayuda: string; orden?: string };
    /** en la lista, las ranuras de sus filas (la fase y la etapa; el estado de un negocio…) */
    ranuras?: number;
    /** lo que ordena un clic en cada una; sin esto, lo de su catálogo (`orden`). undefined: no ordena */
    ordenDe?: (c: Columna<F>) => string | undefined;
    /** cómo ordena cada clave, para su globo (proyectos.ts, `COMO_ORDENA`); sin esto, ninguna ordena */
    comoOrdena?: Record<string, string>;
}

/** El encabezado de una lista con columnas (componentes/encabezado.ts), alineado con sus celdas: en la lista, un ítem
 *  con las ranuras de sus filas, el nombre de la columna del nombre donde empieza el de ellas y los de las columnas
 *  donde va su meta, cada uno con las clases y el ancho de sus celdas; en la tabla, una fila de su grilla. Lo que no cabe
 *  en su ancho se corta con «…» o va su ícono; entero, en el globo. Donde la columna ordena, un clic ordena por ella
 *  (`data-orden-p`, vista.ts). */
export function encabezadoColumnas<F extends FilaColumnas>(p: PropsEncabezadoColumnas<F>): string {
    const ordenDe = p.ordenDe ?? ((c: Columna<F>) => c.orden);
    const como = p.comoOrdena;
    const ordena = (k: string | undefined) => (k && como?.[k] ? k : undefined);
    const col = (c: Columna<F>, antes = false, previas: readonly Columna<F>[] = []): ColumnaEncabezado => ({
        clave: c.clave, nombre: c.nombre, ayuda: c.ayuda, ...c.icono ? { icono: c.icono } : {},
        // lo que cabe: su ancho y, si lo lleva, el lugar de la marca (una celda cuadrada: dos letras)
        letras: c.ancho + (c.marca || (c.propia && c.clase === 'plazo-i') ? 2 : 0),
        clases: clasesColumna(c, p.vista, antes),
        ...!aLoAncho(p.vista) && !(c.propia) ? { ancho: anchoCss(c) } : {},
        ...aLoAncho(p.vista) && antes ? { previas: anchoAntes(previas, p.vista) } : {},
        ...ordena(ordenDe(c)) ? { orden: ordena(ordenDe(c)) } : {},
    });
    const titulo: ColumnaEncabezado = { clave: NOMBRE, nombre: p.titulo.nombre, ayuda: p.titulo.ayuda, clases: aLoAncho(p.vista) ? ['que', 'tabla-nombre'] : [],
        ...ordena(p.titulo.orden) ? { orden: ordena(p.titulo.orden) } : {} };
    const orden = como ? { grupo: 'p', activa: '', ayuda: como } : undefined;
    return aLoAncho(p.vista)
        ? encabezado({ forma: 'grilla', titulo, antes: p.antes.map((c, i) => col(c, true, p.antes.slice(0, i))), columnas: p.despues.map(c => col(c)), ...orden ? { orden } : {},
            inicio: '<span class="at tabla-marca"></span>', fin: '<span class="menu-col tabla-menu"></span>', clases: ['proy-cols', 'tabla-fila'] })
        : encabezado({ forma: 'item', titulo, antes: p.antes.map(c => col(c, true)), envoltorioAntes: 'proy-antes', columnas: p.despues.map(c => col(c)),
            ranuras: p.ranuras ?? 0, ...orden ? { orden } : {}, clases: ['proy-enc'] });
}
