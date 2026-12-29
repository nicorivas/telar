// El tablero de un tipo de la pantalla de proyectos (una vista de su fila, junto a la lista y la tabla): una columna por
// cada valor de un campo de lista de su perfil (el estado, el área, el estado de la propuesta…; en los negocios, también
// su etapa) y una tarjeta por unidad en la del valor que dice. Qué campo, lo elige la persona (el ícono de la barra) y lo
// recuerda el navegador; de fábrica, el estado, y en los negocios, la etapa.
//
// Arrastrar una tarjeta a otra columna cambia ese campo como su celda (web/campos.ts: el mismo pedido, con su versión, y
// «cambiado · deshacer» al pie). Una que no se cambia no se arrastra, y su globo dice por qué (sale de su carpeta, lo
// manda el PMO, su tipo no lo declara). En una pantalla angosta (el teléfono) las columnas van una debajo de otra y cada
// tarjeta lleva la celda del campo, que abre su menú. Buscar y los filtros de la barra (los mismos de la lista) los aplica
// la página (vista.ts, `aplicarTablero`), con lo que lleva cada tarjeta (`data-texto`, `data-f-<clave>`…). Puro, sin la
// página: lo arma proyectos.ts, y lo prueba npm run prueba:tablero-campo.

import type * as cli from '../../cli';
import { item, type Pieza } from '../../componentes/item';
import { esc, normalizar } from '../../estilo';
import { I } from '../../web/iconos';
import { MUNDO, type CampoDe, camposQueFiltran, valorDeCampo } from './campos-grupo';
import { ETAPAS_NEGOCIO, etapaNegocio } from './negocios';
import { type Seccion, seccionDe, seccionPropia } from './plazo-proyecto';
import { ranuraHilo } from './hilo-unidad';
import { sinCasa } from './unidad';

type Declaraciones = Record<string, Record<string, cli.JsonEditable>>;

/** Una columna: el valor que escribe soltar ahí ("" la deja sin valor), cómo se llama y qué dice al pasar. */
export interface ColumnaTablero { valor: string; nombre: string; ayuda: string }

/** Por qué campo van las columnas de un tablero. */
export interface CampoTablero {
    /** cómo se recuerda: `campo:<clave>`, o `etapa` (la de los negocios) */
    clave: string;
    /** el campo que cambia soltar una tarjeta; "" si ninguno (la etapa de un negocio: la dice su CRM) */
    campo: string;
    nombre: string;
    columnas: ColumnaTablero[];
    /** en qué columna va una unidad, y si va ahí sin decirlo ella (`supuesto`: lo que la pone ahí, «lo dice el PMO») */
    de: (p: cli.JsonProyecto) => { valor: string; supuesto?: string };
    /** por qué ninguna tarjeta se mueve; "" si se mueven las que pueden */
    fijo: string;
}

/** La etapa de un negocio como un campo más del tablero: sale de lo que dice su CRM, y no se cambia aquí. */
export const ETAPA = 'etapa';

/** Las columnas de un campo de lista: sus valores en su orden, los que se usan sin estar entre ellos, y al final la de
 *  las que no dicen nada (su `vacio`). */
function columnasDeLista(lista: readonly cli.JsonProyecto[], [k, e]: CampoDe): ColumnaTablero[] {
    const declarados = (e.valores ?? []).map(o => ({ valor: o.valor, nombre: o.nombre || o.valor, ayuda: `${e.nombre}: ${o.nombre || o.valor}` }));
    const usados = [...new Set(lista.map(p => valorDeCampo(p, [k, e])).filter(Boolean))]
        .filter(v => !declarados.some(d => d.valor === v))
        .map(v => ({ valor: v, nombre: v, ayuda: `${e.nombre}: ${v} (no está entre sus valores)` }));
    const sin = e.vacio || `sin ${e.nombre}`;
    return [...declarados, ...usados, { valor: '', nombre: sin, ayuda: `las que no dicen nada en ${e.nombre}: soltar una aquí lo deja vacío` }];
}

/** La columna de un estado que no se escribió, en una unidad que tiene otra fuente (el PMO: telar.estado_propio): la del
 *  valor de su lista cuya sección es la de la unidad (en ejecución, pausado…). Así el tablero muestra cada proyecto donde
 *  está, y soltarlo en otra escribe su estado a mano. */
function supuestoDeEstado(p: cli.JsonProyecto, e: cli.JsonEditable): { valor: string; supuesto?: string } {
    if (!p.estado_fuente) return { valor: '' };
    const sec: Seccion = seccionDe(p);
    const o = (e.valores ?? []).find(x => seccionPropia({ nombre: x.nombre || x.valor, valor: x.valor, clase: x.clase ?? '' }) === sec);
    if (!o) return { valor: '' };
    const quien = p.estado_fuente.quien || 'su fuente';
    return { valor: o.valor, supuesto: `lo dice ${quien}: no tiene uno a mano` };
}

/** Un campo de lista de su perfil como campo del tablero. Si en ninguna se cambia aquí (sale de su carpeta, de qué
 *  producto es una idea), ninguna tarjeta se mueve, y su globo dice por qué. */
function campoDeLista(lista: readonly cli.JsonProyecto[], campo: CampoDe): CampoTablero {
    const [k, e] = campo;
    const fijo = lista.length && lista.every(p => p.bloqueados?.[k]) ? lista[0].bloqueados![k] : '';
    return {
        clave: `campo:${k}`, campo: k, nombre: e.nombre, columnas: columnasDeLista(lista, campo), fijo,
        de: p => {
            const v = valorDeCampo(p, campo);
            return v || k !== 'estado' ? { valor: v } : supuestoDeEstado(p, e);
        },
    };
}

/** La etapa de los negocios: una columna por etapa que se usa, en su orden (lo más cerca de cerrarse, primero). */
function campoEtapa(lista: readonly cli.JsonProyecto[]): CampoTablero {
    const usadas = new Set(lista.map(p => etapaNegocio(p.estado)));
    return {
        clave: ETAPA, campo: '', nombre: 'etapa', fijo: 'la etapa sale de lo que dice su CRM: se cambia allá',
        columnas: ETAPAS_NEGOCIO.filter(([k]) => usadas.has(k) || !['otro', 'pausado'].includes(k))
            .map(([k, nombre]) => ({ valor: k, nombre, ayuda: `etapa: ${nombre}` })),
        de: p => ({ valor: etapaNegocio(p.estado) }),
    };
}

/** Los campos por los que puede ir el tablero de una lista: los de lista que declara su perfil (el estado primero; no el
 *  mundo, que no se cambia), y en los negocios, antes, su etapa. */
export function camposDeTablero(lista: readonly cli.JsonProyecto[], decl: Declaraciones, negocios = false): CampoTablero[] {
    const deLista = camposQueFiltran(lista, decl, true).filter(([k, e]) => e.tipo === 'lista' && k !== MUNDO && e.en !== '{mundo}');
    return [...negocios ? [campoEtapa(lista)] : [], ...deLista.map(c => campoDeLista(lista, c))];
}

/** El campo del tablero: el elegido, si la lista todavía lo tiene; si no, el primero. */
export const campoDeTableroElegido = (campos: readonly CampoTablero[], elegido = ''): CampoTablero | undefined =>
    campos.find(c => c.clave === elegido) ?? campos[0];

/** Lo que pide el tablero de quien lo pinta: la elegida, lo que lleva cada tarjeta para buscarse y filtrarse (el de la
 *  lista de su forma), si se mueve (por qué no: "" si sí) y su dirección, y la celda del campo (para el teléfono). */
export interface OpcionesTablero {
    sel?: string;
    datos: (p: cli.JsonProyecto, orden: number) => Record<string, string>;
    /** "" si se puede arrastrar; si no, por qué */
    porQueNo: (p: cli.JsonProyecto) => string;
    direccion: (p: cli.JsonProyecto) => string;
    /** la celda del campo (web/campos.ts), que abre su menú; "" si no se cambia */
    celda?: (p: cli.JsonProyecto) => string;
    marca?: (p: cli.JsonProyecto) => Pieza | null;
    /** su prioridad, en la primera ranura (prioridad-unidad.ts, `ranuraPrioridad`) */
    prioridad?: (p: cli.JsonProyecto) => (Pieza | null)[];
    /** lo que va al lado de su nombre (el producto de una idea) */
    sufijo?: (p: cli.JsonProyecto) => Pieza[];
    /** su orden en cada columna; sin esto, por nombre (las ideas: primero lo de más valor y menos esfuerzo) */
    ordenar?: (xs: readonly cli.JsonProyecto[]) => cli.JsonProyecto[];
}

/** Una tarjeta: su prioridad, su marca, su hilo, su nombre y, si su columna la pone ella sola, de dónde sale; en el teléfono, la celda del
 *  campo. Un clic la abre a la derecha; la que se mueve, se arrastra. */
function tarjeta(p: cli.JsonProyecto, c: CampoTablero, orden: number, o: OpcionesTablero): string {
    const { supuesto } = c.de(p);
    const no = c.fijo || o.porQueNo(p);
    const celda = !no && o.celda ? o.celda(p) : '';
    const suf: Pieza[] = [...o.sufijo?.(p) ?? [], ...supuesto ? [{ icono: I.externo, tono: 'tenue' as const, ayuda: supuesto }] : []];
    const ayuda = [p.ruta, supuesto, no ? `no se mueve: ${no}` : `arrastrar a otra columna cambia su ${c.nombre}`].filter(Boolean).join('\n');
    return item({
        clases: ['proy', 'tarjeta-t', ...no ? ['fija'] : []],
        enlace: { accion: 'proy-sel', datos: { valor: p.ruta } },
        datos: { ...o.datos(p, orden), ...no ? {} : { arrastra: o.direccion(p) } },
        activa: p.ruta === o.sel,
        arrastrable: !no,
        ayuda,
        inicio: [...o.prioridad?.(p) ?? [], ...o.marca?.(p) ? [o.marca(p)] : [], ranuraHilo(p)],
        titulo: sinCasa(p) || p.nombre,
        ...suf.length ? { sufijo: suf } : {},
        ...celda ? { meta: { html: `<span class="tarjeta-campo">${celda}</span>` } } : {},
    });
}

/** El tablero: una columna por valor (con su nombre y cuántas lleva), y en cada una sus tarjetas, por nombre (o en el orden
 *  que se pida). Una columna
 *  recibe lo que se suelta (`data-suelta`: su valor, vista.ts) si el campo se cambia. `vacio`, lo que dice sin unidades. */
export function htmlTablero(lista: readonly cli.JsonProyecto[], c: CampoTablero, o: OpcionesTablero, vacio = 'nada en este mundo'): string {
    const enSuOrden = o.ordenar ? o.ordenar(lista) : [...lista].sort((a, b) => normalizar(sinCasa(a) || a.nombre).localeCompare(normalizar(sinCasa(b) || b.nombre)));
    const por = new Map<string, cli.JsonProyecto[]>(c.columnas.map(x => [x.valor, []]));
    for (const p of enSuOrden) {
        const v = c.de(p).valor;
        // un valor que no tiene columna (cambió entre medio): a la de sin valor, que siempre está
        (por.get(v) ?? por.get('') ?? por.set(v, []).get(v)!).push(p);
    }
    let n = 0;
    const cols = c.columnas.filter(x => x.valor || !c.fijo || por.get('')?.length).map(x => {
        const hijas = por.get(x.valor) ?? [];
        const suelta = c.fijo ? '' : ` data-suelta="${esc(encodeURIComponent(x.valor))}" data-accion="proy-mover"`;
        return `<section class="tablero-col${x.valor ? '' : ' sin-valor'}" data-col="${esc(x.valor)}"${suelta}>`
            + `<header class="tablero-cab" title="${esc(x.ayuda)}"><span class="tablero-nombre">${esc(x.nombre)}</span>`
            + `<span class="tablero-cuenta">${hijas.length}</span></header>`
            + `<div class="tablero-cuerpo">${hijas.map(p => tarjeta(p, c, n++, o)).join('')}</div></section>`;
    });
    return `<div id="proyectos" class="tablero" data-campo="${esc(c.campo)}">`
        + (lista.length ? cols.join('') : `<div class="vacio">${esc(vacio)}</div>`)
        + '<div id="proyectos-vacio" class="vacio" hidden></div></div>';
}
