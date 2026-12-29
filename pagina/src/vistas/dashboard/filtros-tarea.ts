// Los dos filtros de «tareas» que salen del proyecto de cada una: su área y su estado (24-dic-2026). Puro, sin la página: los
// arma lista-tareas.ts, los aplica vista.ts (`aplicarTareas`), y los prueba npm run prueba:filtro-area-estado.
//
// **El área** es el campo `area` que declara el perfil del proyecto (campos-grupo.ts), con los nombres y el orden de su
// vocabulario; donde ningún perfil lo declara, lo que dice el documento. No es el mundo, que sale de la carpeta.
//
// **El estado** es la sección en que va el proyecto en su página (plazo-proyecto.ts, `seccionDe`), con su mismo nombre. Una
// iniciativa va por la clase de su estado. Un negocio no tiene un estado de proyecto, sino una etapa de venta («prospecto»,
// «negociación»): darlo por «en ejecución» sería inventarlo, y va en «negocio».
//
// **Nada desaparece sin poder pedirse**: una tarea sin proyecto, o de una carpeta que no es de ninguno, va en «sin área» y en
// «sin proyecto»; una de un proyecto que no dice su área, en «sin área»; una de una carpeta que no está en ninguna pestaña de
// proyectos y no dice su estado, en «sin estado». Una tarea no tiene un área propia: el `area:` de los archivos viejos es el
// mundo con su nombre de antes (telar.tipos.tarea), y no cuenta aquí.
//
// **El producto** (25-dic-2026), si hay productos declarados (`.telar/productos.yaml`): el que es su proyecto o el que su
// proyecto usa (lo nombra en un campo `referencia` de su ficha; web/productos-datos.ts). Un proyecto puede usar varios, y
// la tarea está en todos. Las demás, en «sin producto».
//
// Los tres son de varias: dentro de uno rige cualquiera de las elegidas, y entre ellos, todos.

import type * as cli from '../../cli';
import type { GrupoFiltro, OpcionFiltro } from '../../componentes/filtros';
import { ETAPA_I, I } from '../../web/iconos';
import * as listas from '../../web/listas';
import { type CampoDe, SIN, camposQueFiltran, gruposPor, valorDeCampo } from './campos-grupo';
import { estadoDe, vocabularioDe } from './iniciativas';
import { NOMBRE_SECCION, SECCIONES, type Seccion, porQue, seccionDe, seccionPropia } from './plazo-proyecto';

/** Lo que una tarea (o un hueco) lleva de su proyecto para filtrarse: su área y su estado, o `SIN`; y los productos que su
 *  proyecto es o usa (sus rutas; ninguno, []). */
export interface DeProyecto { area: string; estado: string; productos: string[]; /** qué es: un proyecto, un negocio…; sin unidad, nada */ tipo?: string }
export const SIN_PROYECTO: DeProyecto = { area: SIN, estado: SIN, productos: [] };
/** Cómo van los productos en el `data-producto` de una fila: separados por `|`, que no va en una ruta; ninguno, `SIN`. */
export const SEPARA = '|';
export const productosEnFila = (d: DeProyecto): string => (d.productos.length ? d.productos.join(SEPARA) : SIN);

const AREA = 'area';
type Estado = Seccion | 'negocio' | 'nodice' | typeof SIN;

/** El ícono de cada estado en el menú: el de la etapa que le corresponde y, sin una, el de lo que dice. Los que no son un
 *  estado van sin ícono, con su lugar vacío, para que las palabras calcen. */
const MARCA: Partial<Record<Estado, string>> = { curso: ETAPA_I.desarrollo, partir: ETAPA_I.inicio, cierre: ETAPA_I.cierre, pausado: I.pausa,
    terminado: I.hecha, cerrado: ETAPA_I.cerrado, negocio: I.etiqueta, nodice: ' ', [SIN]: ' ' };
/** Los estados que se eligen, en el orden de las secciones de la página de proyectos, y al final los que no son uno. */
const ESTADOS: readonly [Estado, string, string][] = [
    ...SECCIONES.map(([s]): [Estado, string, string] => [s, NOMBRE_SECCION[s], `las de un proyecto ${NOMBRE_SECCION[s]}`]),
    ['negocio', 'negocio', 'las de un negocio: una venta tiene etapa, y no un estado de proyecto'],
    ['nodice', 'sin estado', 'las de un proyecto que no dice en qué estado está'],
    [SIN, 'sin proyecto', 'las que no son de ningún proyecto'],
];

/** El campo del área de estos proyectos: el que declara su perfil o, si ninguno, uno con lo que dicen sus documentos;
 *  undefined si nadie dice un área. */
export function campoArea(lista: readonly cli.JsonProyecto[], decl: Record<string, Record<string, cli.JsonEditable>> = {}): CampoDe | undefined {
    return camposQueFiltran(lista, decl).find(([k]) => k === AREA)
        ?? (lista.some(p => p.area) ? [AREA, { tipo: 'lista', nombre: 'área', vacio: 'sin área' } as cli.JsonEditable] : undefined);
}

/** El mismo proyecto, con el área de su documento donde su perfil no declara el campo. */
const conArea = (p: cli.JsonProyecto): cli.JsonProyecto => (p.valores?.[AREA] || !p.area ? p : { ...p, valores: { ...p.valores, [AREA]: p.area } });

/** El estado de un proyecto, como lo muestra su página. */
function estadoDeProyecto(p: cli.JsonProyecto, voc: cli.JsonVocabulario | undefined, hoy: string): Estado {
    const forma = listas.listaDe(p)?.forma;
    if (forma === 'negocios') return 'negocio';
    if (forma === 'iniciativas') {
        const { valor, clase } = estadoDe(p, vocabularioDe(voc));
        return clase ? seccionPropia({ valor, nombre: valor, clase }) : 'nodice';
    }
    const sec = seccionDe(p, hoy);
    // en la página de proyectos, uno que no dice nada va en ejecución, y aquí igual; el que no está en ella, no
    return !forma && porQue(p, sec, hoy).supuesto ? 'nodice' : sec;
}

/** Lo que se filtra de un proyecto. `voc`, el vocabulario de los estados de las iniciativas; `productos`, los de cada
 *  unidad (web/productos-datos.ts, `deCadaUnidad`). */
export const deProyecto = (p: cli.JsonProyecto | undefined, area: CampoDe | undefined, voc: cli.JsonVocabulario | undefined, hoy: string,
    productos: ReadonlyMap<string, string[]> = new Map()): DeProyecto => (p
    ? { area: (area && valorDeCampo(conArea(p), area)) || SIN, estado: estadoDeProyecto(p, voc, hoy), productos: productos.get(p.ruta) ?? [], tipo: p.arquetipo } : SIN_PROYECTO);

const cuantas = (xs: readonly DeProyecto[], k: 'area' | 'estado'): Map<string, number> => {
    const m = new Map<string, number>();
    for (const x of xs) m.set(x[k], (m.get(x[k]) ?? 0) + 1);
    return m;
};
/** Cuántas hay de cada producto (una de un proyecto que usa dos, en los dos) y sin ninguno (`SIN`). */
const cuantasPorProducto = (xs: readonly DeProyecto[]): Map<string, number> => {
    const m = new Map<string, number>();
    for (const x of xs) for (const k of x.productos.length ? x.productos : [SIN]) m.set(k, (m.get(k) ?? 0) + 1);
    return m;
};
/** Un grupo de varias, plegado: se elige una vez y se deja. Con una sola opción no hay nada que filtrar. */
const grupo = (clave: string, nombre: string, opciones: OpcionFiltro[]): GrupoFiltro[] =>
    (opciones.length < 2 ? [] : [{ clave, nombre, activa: '', activas: [], plegado: true, opciones }]);

/** Los grupos «área», «estado» y «producto» de la barra: lo que dicen las tareas y los huecos (`huecos`, que son proyectos
 *  sin una tarea: se pueden pedir, y no se cuentan). `proyectos`, todos: de ellos sale el orden de las áreas; `productos`,
 *  los declarados, en su orden, con su nombre (sin ellos, no hay grupo de producto). */
export function gruposDeProyecto(tareas: readonly DeProyecto[], huecos: readonly DeProyecto[], proyectos: readonly cli.JsonProyecto[],
    area: CampoDe | undefined, productos: readonly { ruta: string; titulo: string }[] = []): GrupoFiltro[] {
    const areas = cuantas(tareas, 'area'), estados = cuantas(tareas, 'estado'), deProducto = cuantasPorProducto(tareas);
    for (const h of huecos) {
        if (!areas.has(h.area)) areas.set(h.area, 0);
        if (!estados.has(h.estado)) estados.set(h.estado, 0);
        for (const k of h.productos.length ? h.productos : [SIN]) if (!deProducto.has(k)) deProducto.set(k, 0);
    }
    const nombre = area?.[1].nombre ?? 'área', sin = area?.[1].vacio || `sin ${nombre}`;
    const conNombre = area ? gruposPor(proyectos.map(conArea), area).filter(g => g.valor !== SIN && areas.has(g.valor)) : [];
    const tipos = new Map<string, number>();
    for (const x of tareas) tipos.set(x.tipo || SIN, (tipos.get(x.tipo || SIN) ?? 0) + 1);
    const icono = (t: string) => { const p = proyectos.find(x => x.arquetipo === t), l = p && listas.listaDe(p); return l ? listas.iconoDeLista(l) : ' '; };
    return [
        // qué es su unidad, con el ícono de la pantalla de proyectos; un clic en la columna «tipo» elige lo mismo
        ...grupo('tipo', 'tipo', [...tipos].sort((a, b) => Number(a[0] === SIN) - Number(b[0] === SIN) || b[1] - a[1]).map(([k, cuenta]) =>
            ({ clave: k, nombre: k === SIN ? 'sin unidad' : k, cuenta, ayuda: k === SIN ? 'las que no son de ninguna unidad' : `las de un ${k}`, marca: k === SIN ? ' ' : icono(k) }))),
        ...grupo('area', nombre, [...conNombre.map(g => ({ clave: g.valor, nombre: g.nombre, cuenta: areas.get(g.valor), ayuda: `las de un proyecto de «${g.nombre}»` })),
            ...areas.has(SIN) ? [{ clave: SIN, nombre: sin, cuenta: areas.get(SIN), ayuda: `las de un proyecto que no dice su ${nombre}, y las que no tienen proyecto` }] : []]),
        ...grupo('estado', 'estado', ESTADOS.filter(([k]) => estados.has(k)).map(([k, n, ayuda]) =>
            ({ clave: k, nombre: n, cuenta: estados.get(k), ayuda, ...MARCA[k] ? { marca: MARCA[k] } : {} }))),
        // los productos que tienen alguna (o un hueco), en su orden; sin ninguno que tenga, no hay grupo
        ...productos.some(x => deProducto.has(x.ruta)) ? grupo('producto', 'producto', [
            ...productos.filter(x => deProducto.has(x.ruta)).map(x => ({ clave: x.ruta, nombre: x.titulo || x.ruta, cuenta: deProducto.get(x.ruta),
                ayuda: `las de «${x.titulo || x.ruta}» y las de lo que lo usa` })),
            ...deProducto.has(SIN) ? [{ clave: SIN, nombre: 'sin producto', cuenta: deProducto.get(SIN), ayuda: 'las de un proyecto que no es un producto ni usa uno, y las que no tienen proyecto' }] : [],
        ]) : [],
    ];
}
