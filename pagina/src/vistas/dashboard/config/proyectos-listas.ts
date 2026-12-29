// Lo que muestra cada lista de la pantalla de proyectos (⚙ proyectos › columnas, y › filtros): una sección por lista que se
// usa, y en ella lo que se ve, en su orden, con ✓; lo demás que se ofrece, en «otras», plegado. En las columnas, la primera fila
// es por qué se agrupa. Son las mismas listas y los mismos cambios que los menús de la pantalla (elegir-lista.ts): aquí se ven
// todas juntas, con lo guardado para todas las máquinas (`<raiz>/.telar/dashboard.toml`).
//
// Una lista es de una forma, no de un tipo: dos tipos que se muestran igual la comparten, y por eso su sección los nombra a los
// dos. Salvo en las columnas de un tipo que tiene las suyas (`tipos.<clave>.lista`, las que se le crean al elegirlas en su
// pestaña): ese tiene su propia sección, y la de su forma ya no lo nombra. La tabla a lo ancho tiene sus columnas y su
// agrupación; su barra, la de la lista, así que sus filtros son los mismos.

import * as cli from '../../../cli';
import { item, type Accion } from '../../../componentes/item';
import { Plegado, seccion, secciones, submenu } from '../../../componentes/seccion';
import { siNo } from '../../../componentes/si-no';
import { esc } from '../../../estilo';
import { I } from '../../../web/iconos';
import * as listas from '../../../web/listas';
import { enNavegador } from '../../../web/memoria';
import { type VistaColumnas, aLoAncho, listaDeTipo } from '../columnas-proyecto';
import { type DeUnidades, type Elegible, type EnOrden, type Guardado, agrupacion, conCambio, elegirAgrupacion, guardadoDe, guardarOrden, menuDeUna, ordenColumnas, ordenFiltros } from '../elegir-lista';
import { SIN_VOCABULARIO, nombresProgramas, vocabularioDe } from '../iniciativas';
import { type ProductosLeidos, productosLeidos } from '../productos-lista';
import type { MensajeDia } from '../vista';
import type { FabricaParte } from './proyectos';

/** Las listas que se usan: de cada forma, los tipos que se muestran así y las unidades de esos tipos. `tipo`: la de un tipo con
 *  sus columnas; `clave`, cómo se nombra su sección (la vista, o `<vista>:<tipo>`). */
interface EnUso { forma: listas.Forma; vista: VistaColumnas; nombre: string; unidades: cli.JsonProyecto[]; tipo?: string; clave: string }
const VISTAS: Record<listas.Forma, VistaColumnas[]> = { proyectos: ['lista', 'tabla'], negocios: ['comercial'], iniciativas: ['interno'], productos: ['productos', 'productos-tabla'] };

export function enUso(lista: readonly cli.JsonProyecto[], que: 'columnas' | 'filtros', g?: Guardado): EnUso[] {
    return (['proyectos', 'negocios', 'iniciativas', 'productos'] as const).flatMap(forma => {
        const tipos = listas.todas().filter(t => t.forma === forma && lista.some(p => listas.enLista(p, t.clave)));
        const de = (ts: readonly listas.Lista[]) => lista.filter(p => ts.some(t => listas.enLista(p, t.clave)));
        return VISTAS[forma].slice(0, que === 'filtros' ? 1 : undefined).flatMap((vista): EnUso[] => {
            const ancho = (n: string) => (aLoAncho(vista) ? `${n} · tabla` : n);
            // en las columnas, los tipos que tienen las suyas van aparte (solo con tipos declarados: sin ellos, cada tipo es su forma)
            const propios = que === 'columnas' && g && listas.hayDeclaradas() ? tipos.filter(t => g.columnas[listaDeTipo(t.clave, vista)]) : [];
            const comparten = tipos.filter(t => !propios.includes(t)), unidades = de(comparten);
            return [...unidades.length ? [{ forma, vista, unidades, clave: vista, nombre: ancho(comparten.map(t => t.nombre).join(', ')) }] : [],
                ...propios.map(t => ({ forma, vista, unidades: de([t]), tipo: t.clave, clave: `${vista}:${t.clave}`, nombre: ancho(`${t.nombre} (las suyas)`) }))];
        });
    });
}

const hacer = (accion: string, vista: string, clave: string, icono: string, ayuda: string): Accion => ({ accion, icono, ayuda, datos: { valor: JSON.stringify([vista, clave]) } });

/** Una que se ve o que se ofrece: su ✓, qué es y, si se ve, moverla. */
export function filaElegible(vista: string, x: Elegible, si: boolean, i = 0, n = 0): string {
    const valor = JSON.stringify([vista, x.clave]);
    return item({ ...x.fija ? { tituloHtml: `<span class="config-fijo">${esc(x.nombre)}</span>` }
        : { tituloHtml: siNo({ si, texto: x.nombre, accion: 'lista-cambiar', valor }), accion: 'lista-cambiar', datos: { valor } },
    sufijo: [{ texto: x.nota ? `hoy no se ve: ${x.nota}` : x.ayuda, tono: 'tenue' }], ayuda: x.nota ? `${x.ayuda}\nhoy no se ve: ${x.nota}` : x.ayuda, apagada: !!x.nota,
    ...si ? { acciones: [...i > 0 ? [hacer('lista-subir', vista, x.clave, I.subir, 'un lugar antes')] : [],
        ...i < n - 1 ? [hacer('lista-bajar', vista, x.clave, I.bajar, 'un lugar después')] : []], menu: hacer('lista-menu', vista, x.clave, I.menu, 'moverla o quitarla') } : {} });
}

const parteDeListas = (que: 'columnas' | 'filtros', suya: { icono: string; ayuda: string }): FabricaParte => ctx => {
    let lista: cli.JsonProyecto[] | undefined, deTodos: Omit<DeUnidades, 'unidades'> = { declaraciones: {}, voc: SIN_VOCABULARIO, programas: new Map() };
    let g: Guardado = guardadoDe();
    let error = '';
    const plegado = new Plegado(() => enNavegador, `telar.config.${que}`);

    const recibir = (r: cli.JsonProyectos): void => {
        listas.recibir(r.listas, r.proyectos);
        lista = r.proyectos;
        deTodos = { declaraciones: r.campos ?? {}, voc: vocabularioDe(r.iniciativas), programas: nombresProgramas(r.programas) };
    };
    // lo que dice `telar productos`: las columnas de los productos que salen de ahí (lo que muestra su declaración)
    let prods: ProductosLeidos | undefined;
    const orden = (u: EnUso): EnOrden => { const d = { ...deTodos, productos: prods, unidades: u.unidades }; return que === 'columnas' ? ordenColumnas(u.vista, d, g, u.tipo) : ordenFiltros(u.forma, d, g); };
    const usar = (nuevo: Partial<Guardado> | undefined): void => {
        if (!nuevo) return;
        g = { ...g, ...nuevo };
        if (ctx.seVe(que)) parte.pintar();
    };

    const deLista = (u: EnUso): string => {
        const o = orden(u), masc = que === 'filtros';
        const a = que === 'columnas' ? agrupacion(u.vista, { ...deTodos, productos: prods, unidades: u.unidades }, g) : undefined;
        return seccion({ clave: u.clave, titulo: u.nombre, abierta: plegado.abierta(u.clave, u.vista !== 'tabla'), accion: 'lista-abrir', datos: { valor: u.clave }, cuenta: o.ahora.filter(x => !x.fija && !x.nota).length,
            ayuda: `${masc ? 'los filtros de la barra' : 'las columnas'}: ${u.nombre}`,
            acciones: [...o.fabrica ? [] : [hacer('lista-fabrica', u.clave, '', I.deshacer, masc ? 'volver a los de siempre: todos los que parten la lista' : `volver a las de fábrica: ${o.deFabrica}`)],
                ...o.compartidas ? [hacer('lista-compartidas', u.clave, '', I.deshacer, `dejar las suyas y ver las de su forma: ${o.compartidas}`)] : []],
            filas: () => (a ? item({ inicio: [{ icono: I.agrupar, tono: 'tenue' }], titulo: a.ahora === 'sin agrupar' ? a.ahora : `agrupada ${a.ahora}`, accion: 'lista-agrupar', datos: { valor: u.clave },
                ayuda: `por qué se parte en secciones${a.deSiempre ? ' (como siempre)' : ''}\nclic: elegir otro campo` }) : '')
                + (o.ahora.length ? o.ahora.map((x, i) => filaElegible(u.clave, x, true, i, o.ahora.length)).join('') : item({ inicio: [null], titulo: masc ? 'sin filtros' : 'sin columnas', apagada: true }))
                + (o.otras.length ? submenu({ clave: `${u.clave}:otras`, titulo: masc ? 'otros' : 'otras', cuenta: o.otras.length, ranuras: 1, abierta: plegado.abierta(`${u.clave}:otras`, false),
                    accion: 'lista-abrir', datos: { valor: `${u.clave}:otras` }, ayuda: masc ? 'los que no se ven' : 'las que no se ven',
                    filas: () => o.otras.map(x => filaElegible(u.clave, x, false)).join('') }) : '') });
    };

    const parte = {
        clave: que,
        nombre: que,
        ...suya,
        async abrir(): Promise<void> {
            const antes = lista ? undefined : cli.proyectosRecordados();
            if (antes) recibir(antes);
            g = guardadoDe(ctx.config());
            parte.pintar();
            void cli.productos().then(r => { if (r.datos) { prods = productosLeidos(r.datos); if (ctx.seVe(que)) parte.pintar(); } });
            await cli.insistir(async () => (await Promise.all([cli.proyectos(), ctx.releerConfig()]))[0], () => ctx.seVe(que), r => {
                if (r.datos) recibir(r.datos);
                error = cli.motivo(r);
                g = guardadoDe(ctx.config());
                if (ctx.seVe(que)) parte.pintar();
            });
        },
        pintar(): void {
            const h = error ? [`<div class="fila falla">no se pudieron leer los proyectos: ${esc(error)}</div>`] : [];
            if (!lista) { ctx.pintar(error ? h : ['<div class="vacia">leyendo…</div>']); return; }
            const us = enUso(lista, que, g);
            ctx.pintar([...h, us.length ? secciones(us.map(deLista)) : '<div class="vacia">ningún tipo tiene unidades todavía: ⚙ proyectos › tipos</div>']);
        },
        async accion(nombre: string, valor: string, m?: MensajeDia): Promise<boolean> {
            if (!nombre.startsWith('lista-')) return false;
            if (nombre === 'lista-abrir') { plegado.alternar(valor); parte.pintar(); return true; }
            const [vista, clave] = nombre === 'lista-agrupar' ? [valor, ''] : JSON.parse(valor) as [string, string];
            const u = enUso(lista ?? [], que, g).find(x => x.clave === vista);
            if (!u) return true;
            if (nombre === 'lista-agrupar') { usar(await elegirAgrupacion(u.vista, agrupacion(u.vista, { ...deTodos, productos: prods, unidades: u.unidades }, g), m?.donde)); return true; }
            const o = orden(u);
            const nuevas = nombre === 'lista-compartidas' ? null : nombre === 'lista-fabrica' ? o.aFabrica ?? null : nombre === 'lista-subir' ? conCambio(o, clave, -1) : nombre === 'lista-bajar' ? conCambio(o, clave, 1)
                : nombre === 'lista-menu' ? await menuDeUna(o, clave, m?.donde) : conCambio(o, clave, o.ahora.some(x => x.clave === clave) ? 'sacar' : 'poner');
            if (nuevas !== undefined) usar(await guardarOrden(o, nuevas));
            return true;
        },
    };
    return parte;
};

export const columnasDeProyectos = parteDeListas('columnas', { icono: I.columnas,
    ayuda: 'qué columnas se ven en cada lista, en qué orden y por qué se agrupa; vale en todas tus máquinas' });
export const filtrosDeProyectos = parteDeListas('filtros', { icono: I.filtro,
    ayuda: 'qué filtros tiene la barra de cada lista y en qué orden; vale en todas tus máquinas' });
