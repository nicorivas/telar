// «proyectos › productos»: lo que se vende (las fichas de los productos, de los arquetipos que declara `.telar/productos.yaml`,
// telar.productos), con las mismas piezas que la lista de proyectos (proyectos.ts) y la de negocios (negocios.ts): cada
// fila un ítem y cada grupo una seccion(), en el mismo contenedor (`#proyectos`), así que buscar, ordenar, filtrar y plegar
// los hace la página igual (vista.ts, `aplicarProyectos`). Tiene su tabla a lo ancho (▦), como los proyectos.
//
//   ⌄ SERVICIOS  4
//   ▢  Vigía de mercado          en piloto   2 lo usan   3 ideas   4
//   ⌄ PRODUCTOS  2
//   ▢  Observatorio de entorno   en piloto   3 lo usan   1 idea
//
// De fábrica se agrupa por su tipo de producto (cómo llama cada declaración a lo suyo: «servicios», «productos»), que dice
// cada unidad (`producto`, de `telar proyectos`); también por cualquier campo que la parte, como en los proyectos.
//
// Las columnas son de su catálogo (`catalogoProductos`): los campos de su arquetipo, que se cambian en su celda como en el
// detalle (su estado, quién lo lleva), y lo que dice `telar productos` de cada uno, que se ve y no se cambia aquí: su tipo,
// cuántas unidades lo usan (las que lo nombran en un campo de su ficha), cuántas ideas abiertas tiene su backlog, sus
// repositorios y lo que muestra su declaración (`producto:<clave>`). Se guardan en `[dashboard.columnas] productos` y
// `productos_tabla`.
//
// El detalle de un producto es el de cualquier unidad, con tres secciones más en su resumen (`htmlResumenProducto`): lo
// que lo usa, por arquetipo; sus repositorios, que abren su carpeta (si está en esta máquina) o su página; y sus ideas, por
// estado.

import type * as cli from '../../cli';
import { barraBuscar } from '../../componentes/buscador';
import { item, pieza, type Pieza } from '../../componentes/item';
import { orden, type OpcionOrden } from '../../componentes/orden';
import { seccion, separador } from '../../componentes/seccion';
import { esc, normalizar } from '../../estilo';
import { I } from '../../web/iconos';
import { type CampoDe, barraFiltros, campoElegido, camposQueFiltran, datosCampos, filtrosDeCampos, gruposPor, seccionDeCampo } from './campos-grupo';
import { type CeldasFila, type Columna, type FilaColumnas, type VistaColumnas, celda as celdaCol, columnaDeCampo, comunes,
    encabezadoColumnas, estiloAntes, filaColumnas, grillaTabla, largo, partir } from './columnas-proyecto';
import { hoyIso } from './plazo-proyecto';
import { COLUMNA_PRIORIDAD, conPrioridad, datosPrioridad, ordenPrioridad, ranuraPrioridad } from './prioridad-unidad';
import { sinCasa } from './unidad';
import { diceHilo, ranuraHilo } from './hilo-unidad';

type Declaraciones = Record<string, Record<string, cli.JsonEditable>>;

/** Lo que se sabe de los productos (`GET /productos`): cada uno por su ruta, y de cada tipo (el nombre de su declaración)
 *  los estados de sus ideas y cuáles ya no están abiertos. `falla`: no se pudo leer (las columnas de `telar productos` van
 *  vacías). */
export interface ProductosLeidos {
    de: ReadonlyMap<string, cli.JsonProducto>;
    tipos: ReadonlyMap<string, { estados: string[]; cerradas: ReadonlySet<string> }>;
    falla?: string;
}

/** Lo leído, para las columnas y el detalle. Una idea está abierta si no se descartó ni llegó al final de su tablero (la
 *  última de `tablero`, «lanzada»). */
export function productosLeidos(r: cli.JsonProductos): ProductosLeidos {
    return {
        de: new Map(r.productos.map(p => [p.ruta, p])),
        tipos: new Map(r.declaraciones.map(d => [d.nombre, { estados: d.ideas.estados,
            cerradas: new Set(['descartada', ...d.ideas.tablero.slice(-1)]) }])),
        ...r.fallas.length ? { falla: r.fallas.join('\n') } : {},
    };
}

/** Las ideas abiertas de un producto. */
export const ideasAbiertas = (x: cli.JsonProducto, leidos?: ProductosLeidos): cli.JsonIdeaProducto[] =>
    x.ideas.filter(i => !(leidos?.tipos.get(x.tipo)?.cerradas ?? new Set(['descartada', 'lanzada'])).has(i.estado));

/** Cuántas unidades usan un producto. */
export const cuantasLoUsan = (x: cli.JsonProducto): number => Object.values(x.apuntan).reduce((n, xs) => n + xs.length, 0);

// ───────────────────────── sus columnas ─────────────────────────

/** De dónde sale lo que dice `telar productos`: no se cambia en la celda. */
const DE_PRODUCTOS = 'lo dice telar productos: se cambia en su ficha o en lo que lo nombra';

/** El catálogo de columnas de los productos, en el orden en que las ofrece el menú: su tipo, su estado (el campo de su
 *  arquetipo, si lo declara), lo que dice `telar productos` (lo usan, ideas, repositorios y lo de su declaración), cuántos
 *  pendientes, y lo común (cuándo se tocó, su hilo, su arquetipo, su mundo, su área y los campos de su perfil). */
export function catalogoProductos(lista: readonly cli.JsonProyecto[], decl: Declaraciones = {}, leidos?: ProductosLeidos): Columna[] {
    const de = (p: cli.JsonProyecto) => leidos?.de.get(p.ruta);
    const sin = leidos?.falla && !leidos.de.size ? `no se pudo leer telar productos: ${leidos.falla}` : '';
    const leyendo = (f: FilaColumnas) => (sin || (leidos ? (de(f.p) ? DE_PRODUCTOS : 'telar productos no lo trae') : 'leyendo telar productos…'));
    const estado = columnaDeCampo(lista, decl, 'estado');
    const claves = [...new Set(lista.flatMap(p => Object.keys(de(p)?.campos ?? {})))];
    const numero = (clave: string, nombre: string, icono: string, ayuda: string, n: (x: cli.JsonProducto) => number, globo: (x: cli.JsonProducto) => string): Columna => ({
        clave, nombre, icono, ayuda, clase: `${clave}-pr`, ancho: Math.max(3, ...lista.map(p => String(de(p) ? n(de(p)!) : '').length)), orden: undefined,
        celda: f => { const x = de(f.p); return x ? { html: n(x) ? String(n(x)) : '', titulo: globo(x) } : { html: '' }; }, origen: leyendo,
    });
    return [
        { clave: 'tipo-producto', nombre: 'tipo', ayuda: 'su tipo de producto: cómo lo llama .telar/productos.yaml', clase: 'tipo-producto-p',
          ancho: largo(lista.map(p => p.producto ?? ''), 4, 16), celda: f => ({ html: esc(f.p.producto ?? '') }),
          origen: () => 'lo dice .telar/productos.yaml, por el arquetipo de su ficha' },
        ...estado ? [estado] : [],
        numero('usan', 'lo usan', I.archivo, 'cuántas unidades lo usan: las que lo nombran en un campo de su ficha', cuantasLoUsan,
            x => Object.entries(x.apuntan).filter(([, xs]) => xs.length).map(([a, xs]) => `${a}: ${xs.map(u => u.nombre).join(', ')}`).join('\n') || 'nada lo usa todavía'),
        numero('ideas', 'ideas', I.razonamiento, 'cuántas ideas abiertas tiene su backlog (sin las lanzadas ni las descartadas)', x => ideasAbiertas(x, leidos).length,
            x => ideasAbiertas(x, leidos).map(i => `${i.estado}: ${i.titulo}`).join('\n') || 'sin ideas abiertas'),
        { clave: 'repositorios', nombre: 'repositorios', icono: I.git, ayuda: 'sus repositorios (el campo repositorios de su ficha)', clase: 'repos-pr',
          ancho: largo(lista.map(p => (de(p)?.repositorios ?? []).map(r => r.nombre).join(', ')), 6, 28),
          celda: f => {
              const rs = de(f.p)?.repositorios ?? [];
              return { html: esc(rs.map(r => r.nombre).join(', ')),
                  titulo: rs.map(r => `${r.nombre}: ${r.montado ? `aquí, en ${r.ruta}` : r.remoto ? `no está en esta máquina (${r.remoto})` : 'sin dirección'}`).join('\n') };
          }, origen: f => (sin || (de(f.p) ? 'lo dice su ficha (repositorios:): se cambia allá' : leyendo(f))) },
        // lo que muestra su declaración (`campos` de .telar/productos.yaml): de su ruta, de su frontmatter
        ...claves.map((k): Columna => ({ clave: `producto:${k}`, nombre: k, ayuda: `«${k}», como lo muestra .telar/productos.yaml`, clase: `producto-p producto-${k.replace(/[^a-z0-9_-]/gi, '')}`,
            ancho: largo(lista.map(p => de(p)?.campos[k] ?? ''), 4, 20), celda: f => ({ html: esc(de(f.p)?.campos[k] ?? '') }),
            origen: f => (sin || (de(f.p) ? `lo calcula .telar/productos.yaml (campos.${k}): se cambia allá, o donde lo lee` : leyendo(f))) })),
        { clave: 'pendientes', nombre: 'tareas', ayuda: 'cuántos pendientes: sus tareas y las casillas de su documento', clase: 'tareas-p', ancho: 3, propia: true, icono: I.lista,
          celda: f => ({ html: `<span class="tareas-p" title="pendientes: sus tareas y las casillas de su documento">${f.pend || ''}</span>` }) },
        ...comunes(lista, decl),
    ];
}

/** Los filtros de los productos, en la barra del buscador: sus campos (campos-grupo.ts). */
export const filtrosProductos = (lista: readonly cli.JsonProyecto[], decl: Declaraciones = {}, elegidos?: readonly string[]): string =>
    barraFiltros(filtrosDeCampos(lista, decl, true), elegidos);

/** El orden de la lista, en la barra del buscador: el nombre o cuántos pendientes. */
const ORDENES_PR: OpcionOrden[] = [
    { clave: 'nombre', icono: I.alfabetico, ayuda: 'nombre, alfabético' },
    { clave: 'pend', icono: I.lista, ayuda: 'pendientes: los que más tienen arriba' },
];
const ORDEN_COL_PR: Record<string, string> = { pendientes: 'pend', [COLUMNA_PRIORIDAD]: 'prioridad' };
const COMO_ORDENA_PR: Record<string, string> = Object.fromEntries([...ordenPrioridad(true), ...ORDENES_PR].map(o => [o.clave, o.ayuda]));

/** Su ícono, en la ranura: el paquete, con su tipo en el globo. */
const marca = (p: cli.JsonProyecto): Pieza => ({ icono: I.paquete, tono: 'tenue', ayuda: p.producto ? `de los ${p.producto}` : 'un producto' });

/** Lo que llevan las filas para buscar, ordenar y filtrar en la página (vista.ts, `aplicarProyectos`). */
function datosFila(p: cli.JsonProyecto, pend: number | undefined, orden_: number, sec: string, filtran: readonly CampoDe[], x?: cli.JsonProducto, decl?: Declaraciones): Record<string, string> {
    return { valor: p.ruta, pend: pend ? String(pend) : '', sec, orden: String(orden_), nombre: normalizar(p.nombre),
        texto: normalizar(`${p.nombre} ${p.ruta} ${p.arquetipo} ${p.producto ?? ''} ${p.estado ?? ''} ${p.area ?? ''} ${(x?.repositorios ?? []).map(r => r.nombre).join(' ')}`),
        ...datosPrioridad(p, decl), ...datosCampos(p, filtran) };
}

/** Una fila de la lista: un ítem, con su prioridad, su ícono, el nombre y las columnas elegidas; su ⋯, al pasar el mouse. */
function filaLista(p: cli.JsonProyecto, sel: string, pend: number | undefined, orden_: number, sec: string, cols: readonly Columna[], antes: readonly Columna[],
    celdas: CeldasFila, hoy: string, filtran: readonly CampoDe[], x?: cli.JsonProducto, decl?: Declaraciones, prio = false): string {
    const fc = filaColumnas(p, pend, hoy);
    return item({
        clases: ['proy', 'producto'],
        enlace: { accion: 'proy-sel', datos: { valor: p.ruta } },
        datos: datosFila(p, pend, orden_, sec, filtran, x, decl),
        activa: p.ruta === sel,
        ayuda: `${p.ruta}${p.producto ? `\nde los ${p.producto}` : ''}${p.hilo ? `\nhilo: ${diceHilo(p)}` : ''}`,
        inicio: [...ranuraPrioridad(p, decl, prio), marca(p), ranuraHilo(p)],
        ...antes.length ? { prefijo: [{ html: `<span class="proy-antes">${antes.map(c => celdaCol(c, fc, celdas, 'productos', true)).join('')}</span>` }] } : {},
        titulo: sinCasa(p),
        ...cols.length ? { meta: { html: cols.map(c => celdaCol(c, fc, celdas, 'productos')).join('') } } : {},
        menu: { accion: 'proy-menu', icono: I.menu, datos: { valor: p.ruta }, ayuda: 'acciones de este producto' },
    });
}

/** Una fila de la tabla a lo ancho: una fila de su grilla, como la de los proyectos (proyectos.ts, `filaTabla`). */
function filaTabla(p: cli.JsonProyecto, sel: string, pend: number | undefined, orden_: number, sec: string, cols: readonly Columna[], antes: readonly Columna[],
    celdas: CeldasFila, hoy: string, filtran: readonly CampoDe[], x?: cli.JsonProducto, decl?: Declaraciones): string {
    const fc = filaColumnas(p, pend, hoy);
    const datos = Object.entries(datosFila(p, pend, orden_, sec, filtran, x, decl)).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
    return `<div class="fila proy tabla-fila producto${p.ruta === sel ? ' activa' : ''}"${datos} title="${esc(p.ruta)}">`
        + `<span class="at tabla-marca">${pieza(marca(p), 'item-ranura')}${pieza(ranuraHilo(p), 'item-ranura')}</span>`
        + antes.map((c, i) => celdaCol(c, fc, celdas, 'productos-tabla', true, antes.slice(0, i))).join('')
        + `<span class="que tabla-nombre"><span class="item-enlace" data-accion="proy-sel" data-valor="${esc(p.ruta)}">${esc(sinCasa(p))}</span></span>`
        + cols.map(c => celdaCol(c, fc, celdas, 'productos-tabla')).join('')
        + `<span class="menu-fila menu-col tabla-menu" data-accion="proy-menu" data-valor="${esc(p.ruta)}" title="acciones de este producto">${I.menu}</span></div>`;
}

/** Lo que pide la lista de productos: las columnas elegidas de su lista y de su tabla, por qué se agrupa, sus filtros, los
 *  campos de cada arquetipo, sus celdas que se cambian y lo que dice `telar productos`. */
export interface OpcionesProductos {
    tabla?: boolean;
    elegidas?: readonly string[];
    agrupar?: string;
    filtros?: readonly string[];
    declaraciones?: Declaraciones;
    celdas?: CeldasFila;
    leidos?: ProductosLeidos;
}

/** La lista (o la tabla) de productos: el buscador con sus filtros y su orden, y una sección por tipo de producto (o por el
 *  campo elegido), cada una con su separador y su cabecera (`prod:<tipo>`, lo que se pliega y se recuerda en la página). */
export function htmlProductos(lista: readonly cli.JsonProyecto[], sel: string, cuentas?: ReadonlyMap<string, number>, o: OpcionesProductos = {}): string[] {
    const vista: VistaColumnas = o.tabla ? 'productos-tabla' : 'productos';
    const { antes, despues: cols } = partir(catalogoProductos(lista, o.declaraciones, o.leidos), vista, o.elegidas);
    // su estado filtra y agrupa: no tiene secciones por estado, como los proyectos
    const filtran = camposQueFiltran(lista, o.declaraciones ?? {}, true);
    const por = campoElegido(o.agrupar, lista, o.declaraciones, true);
    const hoy = hoyIso();
    const prio = conPrioridad(lista, o.declaraciones);
    const estilo = o.tabla ? [`grid-template-columns: ${grillaTabla(cols, antes)}`, estiloAntes(antes, 'tabla')].filter(Boolean).join('; ') : estiloAntes(antes);
    const h: string[] = [barraBuscar({ id: 'buscar-p', atajo: '/', placeholder: 'productos', ayuda: `buscar en los ${lista.length} · ⏎ abre el primero · ⎋ borra`,
        cuenta: { id: 'proyectos-cuenta' }, claseBarra: 'proy-herr',
        herramientas: filtrosProductos(lista, o.declaraciones, o.filtros) + orden({ grupo: 'proyectos', accion: 'proy-orden', opciones: [...ordenPrioridad(prio), ...ORDENES_PR], activa: '' }) }),
    `<div id="proyectos" class="productos"${por ? ' data-agrupada="1"' : ''}${estilo ? ` style="${estilo}"` : ''}>`,
    ...lista.length ? [encabezadoColumnas({ vista, antes, despues: cols, ranuras: prio ? 3 : 2, comoOrdena: COMO_ORDENA_PR, ordenDe: c => ORDEN_COL_PR[c.clave],
        titulo: { nombre: 'producto', ayuda: 'su nombre', orden: 'nombre' } })] : []];
    const enSuOrden = [...lista].sort((a, b) => sinCasa(a).localeCompare(sinCasa(b)));
    // por su tipo, en el orden en que aparecen sus declaraciones (las de `telar productos`), o por el campo elegido
    const tipos = [...new Set([...o.leidos?.tipos.keys() ?? [], ...enSuOrden.map(p => p.producto ?? '')])];
    const secciones = por ? gruposPor(enSuOrden, por).map(g => ({ sec: seccionDeCampo(por, g.valor), titulo: g.nombre, ayuda: `${por[1].nombre}: ${g.nombre}`, filas: g.hijas }))
        : tipos.map(t => ({ sec: `prod:${t}`, titulo: t || 'sin tipo', ayuda: t ? `los ${t}: lo que .telar/productos.yaml llama así` : 'sin tipo de producto', filas: enSuOrden.filter(p => (p.producto ?? '') === t) }));
    const fila = o.tabla ? filaTabla : filaLista;
    let n = 0;
    for (const s of secciones) {
        if (!s.filas.length) continue;
        h.push(separador({ sec: s.sec, orden: String(n++) }));
        h.push(seccion({ clave: s.sec, titulo: s.titulo, cuenta: s.filas.length, ayuda: s.ayuda, abierta: true, accion: 'proy-seccion',
            clases: ['proy-sec-cab'], datos: { sec: s.sec, orden: String(n++) },
            filas: () => s.filas.map(p => fila(p, sel, cuentas?.get(p.ruta), n++, s.sec, cols, antes, o.celdas ?? {}, hoy, filtran, o.leidos?.de.get(p.ruta), o.declaraciones, prio)).join('') }));
    }
    if (!lista.length) h.push('<div class="vacio">ningún producto en este mundo</div>');
    h.push('<div id="proyectos-vacio" class="vacio" hidden></div></div>');
    return h;
}

// ───────────────────────── su detalle ─────────────────────────

/** Una sección del resumen del detalle (proyectos.ts, `seccionResumen`). */
type SeccionResumen = (titulo: string, cuerpo: string, cuenta?: string) => string;

/** Lo que lo usa: las unidades que lo nombran en un campo de su ficha, por arquetipo, cada una con sus tareas abiertas. Un
 *  clic la abre (`prod-usa`: en su tipo de la pantalla, si se lista; si no, donde vive). */
function htmlUsan(x: cli.JsonProducto, sec: SeccionResumen): string {
    const grupos = Object.entries(x.apuntan).filter(([, xs]) => xs.length);
    const total = cuantasLoUsan(x);
    if (!total) return sec('lo usan', '<div class="vacio">nada lo usa todavía: lo usa una unidad que lo nombra en un campo de su ficha (un servicio, un negocio, un proyecto)</div>');
    const filas = grupos.flatMap(([arq, xs]) => [
        `<h5 class="det-sub" title="${esc(`las de tipo «${arq}» que lo nombran`)}">${esc(arq)} <span class="cuenta">${xs.length}</span></h5>`,
        ...xs.map(u => item({ clases: ['usa-producto'], inicio: [{ icono: I.archivo, tono: 'tenue' }], titulo: u.nombre,
            ...typeof u.tareas === 'number' && u.tareas ? { meta: { html: `<span class="tareas-p">${u.tareas}</span>` } } : {},
            enlace: { accion: 'prod-usa', datos: { valor: u.ruta } },
            ayuda: `${u.nombre}\n${u.ruta}\nlo nombra en «${u.campo}»${typeof u.tareas === 'number' ? `\n${u.tareas || 'sin'} tarea${u.tareas === 1 ? '' : 's'} abierta${u.tareas === 1 ? '' : 's'}` : ''}\nclic: abrirlo` })),
    ]);
    return sec('lo usan', filas.join(''), String(total));
}

/** Sus repositorios: el nombre abre su carpeta en el visor, si está en esta máquina, o si no su página (`prod-repo`); con
 *  los dos, su página también, con ↗. */
function htmlRepos(x: cli.JsonProducto, sec: SeccionResumen): string {
    if (!x.repositorios.length) return '';
    const filas = x.repositorios.map(r => {
        const carpeta = r.montado && !!r.ruta;
        const donde = carpeta ? `aquí, en ${r.ruta}` : r.remoto ? 'no está en esta máquina' : 'sin dirección';
        const abre = carpeta ? { valor: JSON.stringify(['carpeta', r.ruta]), ayuda: 'clic: abrir su carpeta' }
            : r.remoto ? { valor: JSON.stringify(['remoto', r.remoto]), ayuda: 'clic: abrir su página' } : undefined;
        return item({ clases: ['repo-producto'], inicio: [{ icono: I.git, tono: 'tenue' }], titulo: r.nombre,
            sufijo: [{ texto: carpeta ? 'aquí' : r.remoto ? 'no está aquí' : 'sin dirección', tono: 'tenue' }],
            ayuda: [r.nombre, donde, r.remoto, abre?.ayuda].filter(Boolean).join('\n'),
            ...abre ? { enlace: { accion: 'prod-repo', datos: { valor: abre.valor } } } : {},
            ...carpeta && r.remoto ? { acciones: [{ accion: 'prod-repo', icono: I.externo, ayuda: `su página: ${r.remoto}`, datos: { valor: JSON.stringify(['remoto', r.remoto]) } }] } : {} });
    });
    return sec('repositorios', filas.join(''), String(x.repositorios.length));
}

/** «+ idea»: una nueva en su backlog (la pide la pestaña de las ideas, proyectos.ts). */
const nuevaIdea = (x: cli.JsonProducto): string => item({ clases: ['idea-nueva'], inicio: [{ icono: I.nuevo, tono: 'tenue' }], titulo: 'una idea nueva',
    enlace: { accion: 'idea-nueva', datos: { valor: x.ruta } }, ayuda: `una idea nueva en el backlog de ${x.titulo}: su título, y queda en su primer estado` });

/** Sus ideas, por estado (en el orden de su declaración; las descartadas, plegadas al final), y «+ idea». Un clic abre una en
 *  la pestaña de las ideas. */
function htmlIdeas(x: cli.JsonProducto, leidos: ProductosLeidos | undefined, sec: SeccionResumen): string {
    if (!x.ideas.length) return sec('ideas', `<div class="vacio">sin ideas todavía</div>${nuevaIdea(x)}`);
    const estados = leidos?.tipos.get(x.tipo)?.estados ?? [...new Set(x.ideas.map(i => i.estado))];
    const orden_ = [...estados, ...new Set(x.ideas.map(i => i.estado).filter(e => !estados.includes(e)))];
    const fila = (i: cli.JsonIdeaProducto) => item({ clases: ['idea-producto'], inicio: [{ icono: I.razonamiento, tono: 'tenue' }], titulo: i.titulo,
        ...i.tareas.length ? { meta: { html: `<span class="tareas-p">${i.tareas.length}</span>` } } : {},
        enlace: { accion: 'prod-idea', datos: { valor: i.direccion } },
        ayuda: `${i.titulo}\n${i.estado}${i.tareas.length ? `\n${i.tareas.length} tarea${i.tareas.length === 1 ? '' : 's'} abierta${i.tareas.length === 1 ? '' : 's'}` : ''}\nclic: abrirla en las ideas` });
    const h: string[] = [];
    for (const e of orden_) {
        const xs = x.ideas.filter(i => i.estado === e);
        if (!xs.length) continue;
        const cab = `${esc(e)} <span class="cuenta">${xs.length}</span>`;
        h.push(e === 'descartada' ? `<details class="det-mas queda" data-k="ideas-descartadas"><summary>${cab}</summary>${xs.map(fila).join('')}</details>`
            : `<h5 class="det-sub">${cab}</h5>${xs.map(fila).join('')}`);
    }
    const abiertas = ideasAbiertas(x, leidos).length;
    return sec('ideas', h.join('') + nuevaIdea(x), abiertas === x.ideas.length ? String(abiertas) : `${abiertas} de ${x.ideas.length}`);
}

/** Las secciones de un producto en el resumen de su detalle: lo que lo usa, sus repositorios y sus ideas. Mientras se lee
 *  `telar productos`, lo dice. */
export function htmlResumenProducto(p: cli.JsonProyecto, leidos: ProductosLeidos | undefined, sec: SeccionResumen): string {
    if (!leidos) return sec('lo usan', '<div class="vacio">leyendo…</div>');
    const x = leidos.de.get(p.ruta);
    if (!x) return leidos.falla ? `<div class="vacio falla" title="${esc(leidos.falla)}">no se pudo leer lo que lo usa, sus repositorios ni sus ideas</div>` : '';
    return htmlUsan(x, sec) + htmlRepos(x, sec) + htmlIdeas(x, leidos, sec);
}
