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
// Los dos son de varias: dentro de uno rige cualquiera de las elegidas, y entre los dos, ambos.

import type * as cli from '../../cli';
import type { GrupoFiltro, OpcionFiltro } from '../../componentes/filtros';
import { ETAPA_I, I } from '../../web/iconos';
import * as listas from '../../web/listas';
import { type CampoDe, SIN, camposQueFiltran, gruposPor, valorDeCampo } from './campos-grupo';
import { estadoDe, vocabularioDe } from './iniciativas';
import { NOMBRE_SECCION, SECCIONES, type Seccion, porQue, seccionDe, seccionPropia } from './plazo-proyecto';

/** Lo que una tarea (o un hueco) lleva de su proyecto para filtrarse: su área y su estado, o `SIN`. */
export interface DeProyecto { area: string; estado: string }
export const SIN_PROYECTO: DeProyecto = { area: SIN, estado: SIN };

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

/** Lo que se filtra de un proyecto. `voc`, el vocabulario de los estados de las iniciativas. */
export const deProyecto = (p: cli.JsonProyecto | undefined, area: CampoDe | undefined, voc: cli.JsonVocabulario | undefined, hoy: string): DeProyecto => (p
    ? { area: (area && valorDeCampo(conArea(p), area)) || SIN, estado: estadoDeProyecto(p, voc, hoy) } : SIN_PROYECTO);

const cuantas = (xs: readonly DeProyecto[], k: keyof DeProyecto): Map<string, number> => {
    const m = new Map<string, number>();
    for (const x of xs) m.set(x[k], (m.get(x[k]) ?? 0) + 1);
    return m;
};
/** Un grupo de varias, plegado: se elige una vez y se deja. Con una sola opción no hay nada que filtrar. */
const grupo = (clave: string, nombre: string, opciones: OpcionFiltro[]): GrupoFiltro[] =>
    (opciones.length < 2 ? [] : [{ clave, nombre, activa: '', activas: [], plegado: true, opciones }]);

/** Los grupos «área» y «estado» de la barra: lo que dicen las tareas y los huecos (`huecos`, que son proyectos sin una tarea:
 *  se pueden pedir, y no se cuentan). `proyectos`, todos: de ellos sale el orden de las áreas. */
export function gruposDeProyecto(tareas: readonly DeProyecto[], huecos: readonly DeProyecto[], proyectos: readonly cli.JsonProyecto[],
    area: CampoDe | undefined): GrupoFiltro[] {
    const areas = cuantas(tareas, 'area'), estados = cuantas(tareas, 'estado');
    for (const h of huecos) {
        if (!areas.has(h.area)) areas.set(h.area, 0);
        if (!estados.has(h.estado)) estados.set(h.estado, 0);
    }
    const nombre = area?.[1].nombre ?? 'área', sin = area?.[1].vacio || `sin ${nombre}`;
    const conNombre = area ? gruposPor(proyectos.map(conArea), area).filter(g => g.valor !== SIN && areas.has(g.valor)) : [];
    return [
        ...grupo('area', nombre, [...conNombre.map(g => ({ clave: g.valor, nombre: g.nombre, cuenta: areas.get(g.valor), ayuda: `las de un proyecto de «${g.nombre}»` })),
            ...areas.has(SIN) ? [{ clave: SIN, nombre: sin, cuenta: areas.get(SIN), ayuda: `las de un proyecto que no dice su ${nombre}, y las que no tienen proyecto` }] : []]),
        ...grupo('estado', 'estado', ESTADOS.filter(([k]) => estados.has(k)).map(([k, n, ayuda]) =>
            ({ clave: k, nombre: n, cuenta: estados.get(k), ayuda, ...MARCA[k] ? { marca: MARCA[k] } : {} }))),
    ];
}
