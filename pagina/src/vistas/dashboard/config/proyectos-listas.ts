// Lo que muestra cada lista de la pantalla de proyectos (⚙ proyectos › columnas, y › filtros): una sección por lista que se
// usa, y en ella lo que se ve, en su orden, con ✓; lo demás que se ofrece, en «otras», plegado. En las columnas, la primera fila
// es por qué se agrupa. Son las mismas listas y los mismos cambios que los menús de la pantalla (elegir-lista.ts): aquí se ven
// todas juntas, con lo guardado para todas las máquinas (`<raiz>/.telar/dashboard.toml`).
//
// Una lista es de una forma, no de un tipo: dos tipos que se muestran igual la comparten, y por eso su sección los nombra a los
// dos. La tabla a lo ancho tiene sus columnas y su agrupación; su barra, la de la lista, así que sus filtros son los mismos.

import * as cli from '../../../cli';
import { item, type Accion } from '../../../componentes/item';
import { Plegado, seccion, secciones, submenu } from '../../../componentes/seccion';
import { siNo } from '../../../componentes/si-no';
import { esc } from '../../../estilo';
import { I } from '../../../web/iconos';
import * as listas from '../../../web/listas';
import { enNavegador } from '../../../web/memoria';
import { type VistaColumnas, aLoAncho } from '../columnas-proyecto';
import { type DeUnidades, type Elegible, type EnOrden, type Guardado, agrupacion, conCambio, elegirAgrupacion, guardadoDe, guardarOrden, menuDeUna, ordenColumnas, ordenFiltros } from '../elegir-lista';
import { SIN_VOCABULARIO, nombresProgramas, vocabularioDe } from '../iniciativas';
import { type ProductosLeidos, productosLeidos } from '../productos-lista';
import type { MensajeDia } from '../vista';
import type { FabricaParte } from './proyectos';

/** Las listas que se usan: de cada forma, los tipos que se muestran así y las unidades de esos tipos. */
interface EnUso { forma: listas.Forma; vista: VistaColumnas; nombre: string; unidades: cli.JsonProyecto[] }
const VISTAS: Record<listas.Forma, VistaColumnas[]> = { proyectos: ['lista', 'tabla'], negocios: ['comercial'], iniciativas: ['interno'], productos: ['productos', 'productos-tabla'] };

export function enUso(lista: readonly cli.JsonProyecto[], que: 'columnas' | 'filtros'): EnUso[] {
    return (['proyectos', 'negocios', 'iniciativas', 'productos'] as const).flatMap(forma => {
        const tipos = listas.todas().filter(t => t.forma === forma);
        const unidades = lista.filter(p => tipos.some(t => listas.enLista(p, t.clave)));
        if (!unidades.length) return [];
        const nombre = tipos.filter(t => unidades.some(p => listas.enLista(p, t.clave))).map(t => t.nombre).join(', ');
        return VISTAS[forma].slice(0, que === 'filtros' ? 1 : undefined).map(vista => ({ forma, vista, unidades, nombre: aLoAncho(vista) ? `${nombre} · tabla` : nombre }));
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
    const orden = (u: EnUso): EnOrden => { const d = { ...deTodos, productos: prods, unidades: u.unidades }; return que === 'columnas' ? ordenColumnas(u.vista, d, g) : ordenFiltros(u.forma, d, g); };
    const usar = (nuevo: Partial<Guardado> | undefined): void => {
        if (!nuevo) return;
        g = { ...g, ...nuevo };
        if (ctx.seVe(que)) parte.pintar();
    };

    const deLista = (u: EnUso): string => {
        const o = orden(u), masc = que === 'filtros';
        const a = que === 'columnas' ? agrupacion(u.vista, { ...deTodos, productos: prods, unidades: u.unidades }, g) : undefined;
        return seccion({ clave: u.vista, titulo: u.nombre, abierta: plegado.abierta(u.vista, u.vista !== 'tabla'), accion: 'lista-abrir', datos: { valor: u.vista }, cuenta: o.ahora.filter(x => !x.fija && !x.nota).length,
            ayuda: `${masc ? 'los filtros de la barra' : 'las columnas'}: ${u.nombre}`,
            acciones: o.fabrica ? [] : [hacer('lista-fabrica', u.vista, '', I.deshacer, masc ? 'volver a los de siempre: todos los que parten la lista' : `volver a las de fábrica: ${o.deFabrica}`)],
            filas: () => (a ? item({ inicio: [{ icono: I.agrupar, tono: 'tenue' }], titulo: a.ahora === 'sin agrupar' ? a.ahora : `agrupada ${a.ahora}`, accion: 'lista-agrupar', datos: { valor: u.vista },
                ayuda: `por qué se parte en secciones${a.deSiempre ? ' (como siempre)' : ''}\nclic: elegir otro campo` }) : '')
                + (o.ahora.length ? o.ahora.map((x, i) => filaElegible(u.vista, x, true, i, o.ahora.length)).join('') : item({ inicio: [null], titulo: masc ? 'sin filtros' : 'sin columnas', apagada: true }))
                + (o.otras.length ? submenu({ clave: `${u.vista}:otras`, titulo: masc ? 'otros' : 'otras', cuenta: o.otras.length, ranuras: 1, abierta: plegado.abierta(`${u.vista}:otras`, false),
                    accion: 'lista-abrir', datos: { valor: `${u.vista}:otras` }, ayuda: masc ? 'los que no se ven' : 'las que no se ven',
                    filas: () => o.otras.map(x => filaElegible(u.vista, x, false)).join('') }) : '') });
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
            const us = enUso(lista, que);
            ctx.pintar([...h, us.length ? secciones(us.map(deLista)) : '<div class="vacia">ningún tipo tiene unidades todavía: ⚙ proyectos › tipos</div>']);
        },
        async accion(nombre: string, valor: string, m?: MensajeDia): Promise<boolean> {
            if (!nombre.startsWith('lista-')) return false;
            if (nombre === 'lista-abrir') { plegado.alternar(valor); parte.pintar(); return true; }
            const [vista, clave] = nombre === 'lista-agrupar' ? [valor, ''] : JSON.parse(valor) as [string, string];
            const u = enUso(lista ?? [], que).find(x => x.vista === vista);
            if (!u) return true;
            if (nombre === 'lista-agrupar') { usar(await elegirAgrupacion(u.vista, agrupacion(u.vista, { ...deTodos, productos: prods, unidades: u.unidades }, g), m?.donde)); return true; }
            const o = orden(u);
            const nuevas = nombre === 'lista-fabrica' ? null : nombre === 'lista-subir' ? conCambio(o, clave, -1) : nombre === 'lista-bajar' ? conCambio(o, clave, 1)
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
